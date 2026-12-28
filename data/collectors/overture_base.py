"""[공통] 화면 그림(3D · 지도)의 바탕이 될 공개 지도 자료를 받는다 — 도로 · 건물 · 공원 · 물.

원천: Overture Maps 공개 파일(S3 · 키 없음). 도로 · 공원 · 물 = © OpenStreetMap 기여자(ODbL),
건물 = OpenStreetMap(ODbL) 과 East Asian Buildings(CC BY 4.0).

파일 하나가 수백 MB 라 통째로 받지 않는다. 꼬리의 목차(footer)를 먼저 읽고, 서울 상권에 걸치는 묶음(row group)만
범위 요청으로 받아 `data/bronze/overture/{판}/{종류}.parquet` 에 둔다(bronze 는 git 밖이다). 이미 있으면 건너뛴다.

실행: python -m data.collectors.overture_base            # 다섯 종류 전부
      python -m data.collectors.overture_base --only buildings --force

⚠ `pyarrow` 가 있어야 한다(pip install pyarrow). CI `data` 잡은 설치하지 않으므로 여기서만 지연 임포트한다.
"""
from __future__ import annotations

import argparse
import io
import re
import struct
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, NamedTuple

from data.collectors.common import BRONZE

BASE = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/"
RELEASE = "2026-12-16.0"
OUT_DIR = BRONZE / "overture" / RELEASE
#: 서울 81거점의 건물이 놓인 범위(서 · 남 · 동 · 북) + 약 900m
SEOUL_BBOX = (126.824, 37.451, 127.155, 37.674)


class Layer(NamedTuple):
    path: str                 # theme=…/type=…
    columns: tuple[str, ...]  # 받을 열 — 건물 이름은 받지 않는다(사람 이름이 섞여 있고 그림에 쓰지 않는다)


LAYERS: dict[str, Layer] = {
    "roads": Layer("theme=transportation/type=segment",
                   ("geometry", "bbox", "subtype", "class", "subclass", "names", "access_restrictions", "road_flags")),
    "buildings": Layer("theme=buildings/type=building",
                       ("geometry", "bbox", "height", "num_floors", "class", "subtype", "is_underground")),
    "land_use": Layer("theme=base/type=land_use", ("geometry", "bbox", "subtype", "class")),
    "land": Layer("theme=base/type=land", ("geometry", "bbox", "subtype", "class")),
    "water": Layer("theme=base/type=water", ("geometry", "bbox", "subtype", "class")),
}
BBox = tuple[float, float, float, float]


def http_range(url: str, start: int, end: int, tries: int = 5) -> bytes:
    """[start, end] 바이트. 끊기면 잠깐 쉬고 다시 받는다."""
    last: Exception | None = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"Range": f"bytes={start}-{end}"})
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001 — 네트워크 오류는 종류를 가리지 않고 다시 받는다
            last = e
            time.sleep(1 + i)
    raise RuntimeError(f"받지 못했다: {url} [{start}-{end}]") from last


def list_objects(prefix: str) -> list[tuple[str, int]]:
    """(키, 크기) 목록 — S3 목록은 1000개씩 나눠 온다."""
    out: list[tuple[str, int]] = []
    token = ""
    while True:
        url = f"{BASE}?list-type=2&prefix={urllib.parse.quote(prefix)}"
        if token:
            url += "&continuation-token=" + urllib.parse.quote(token, safe="")
        with urllib.request.urlopen(url, timeout=60) as r:
            xml = r.read().decode()
        out += [(k, int(n)) for k, n in re.findall(r"<Key>(.*?)</Key>.*?<Size>(\d+)</Size>", xml, re.S)]
        m = re.search(r"<NextContinuationToken>(.*?)</NextContinuationToken>", xml)
        if not m:
            return out
        token = m.group(1)


class RangeFile(io.RawIOBase):
    """원격 파일을 읽기 전용 파일처럼 — pyarrow 가 찾아 읽는 만큼만 받는다."""

    def __init__(self, url: str, size: int) -> None:
        super().__init__()
        self._url, self._size, self._pos = url, size, 0

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def tell(self) -> int:
        return self._pos

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        base = {io.SEEK_SET: 0, io.SEEK_CUR: self._pos, io.SEEK_END: self._size}[whence]
        self._pos = max(0, base + offset)
        return self._pos

    def read(self, size: int = -1) -> bytes:
        end = self._size if size is None or size < 0 else min(self._size, self._pos + size)
        if end <= self._pos:
            return b""
        data = http_range(self._url, self._pos, end - 1)
        self._pos += len(data)
        return data


def footer(key: str, size: int) -> Any:
    """parquet 목차(FileMetaData)만."""
    import pyarrow.parquet as pq

    url, guess = BASE + key, min(size, 900_000)
    tail = http_range(url, size - guess, size - 1)
    length = struct.unpack("<I", tail[-8:-4])[0]
    if length + 8 > len(tail):
        tail = http_range(url, size - length - 8, size - 1)
    return pq.ParquetFile(io.BytesIO(b"PAR1" + tail[-length - 8:])).metadata


def overlaps(a: BBox, b: BBox) -> bool:
    return a[0] <= b[2] and a[2] >= b[0] and a[1] <= b[3] and a[3] >= b[1]


def groups_in(meta: Any, bbox: BBox) -> list[int]:
    """bbox 에 걸치는 묶음 번호 — 묶음마다 적힌 최소 · 최대 좌표로 가른다."""
    first = meta.row_group(0)
    col = {first.column(j).path_in_schema[5:]: j for j in range(first.num_columns)
           if first.column(j).path_in_schema.startswith("bbox.")}
    hit: list[int] = []
    for g in range(meta.num_row_groups):
        s = {n: meta.row_group(g).column(j).statistics for n, j in col.items()}
        if overlaps((s["xmin"].min, s["ymin"].min, s["xmax"].max, s["ymax"].max), bbox):
            hit.append(g)
    return hit


def fetch(name: str, bbox: BBox = SEOUL_BBOX, out_dir: Path = OUT_DIR, force: bool = False, workers: int = 6) -> Path:
    import pyarrow as pa
    import pyarrow.compute as pc
    import pyarrow.parquet as pq

    layer, dst = LAYERS[name], out_dir / f"{name}.parquet"
    if dst.exists() and not force:
        print(f"[bronze] 있음 — 건너뜀: {dst}")
        return dst
    t0 = time.time()
    objects = list_objects(f"release/{RELEASE}/{layer.path}/")
    with ThreadPoolExecutor(12) as ex:
        metas = list(ex.map(lambda o: groups_in(footer(*o), bbox), objects))
    jobs = [(key, size, g) for (key, size), gs in zip(objects, metas) for g in gs]
    print(f"[{name}] 파일 {len(objects)}개 가운데 묶음 {len(jobs)}개가 서울에 걸친다 ({time.time() - t0:.0f}s)", flush=True)

    def read(job: tuple[str, int, int]) -> Any:
        key, size, g = job
        f = pq.ParquetFile(RangeFile(BASE + key, size), pre_buffer=True)
        cols = [c for c in layer.columns if c in f.schema_arrow.names]
        t = f.read_row_group(g, columns=cols)
        box = {k: pc.struct_field(t["bbox"], k) for k in ("xmin", "ymin", "xmax", "ymax")}
        keep = pc.and_(pc.and_(pc.less_equal(box["xmin"], bbox[2]), pc.greater_equal(box["xmax"], bbox[0])),
                       pc.and_(pc.less_equal(box["ymin"], bbox[3]), pc.greater_equal(box["ymax"], bbox[1])))
        return t.filter(keep)

    with ThreadPoolExecutor(workers) as ex:
        tables = [t for t in ex.map(read, jobs) if t.num_rows]
    table = pa.concat_tables(tables, promote_options="default")
    out_dir.mkdir(parents=True, exist_ok=True)
    pq.write_table(table, dst, compression="zstd")
    print(f"[bronze] {dst} ({table.num_rows}행 · {dst.stat().st_size / 1e6:.1f}MB · {time.time() - t0:.0f}s)", flush=True)
    return dst


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", choices=sorted(LAYERS), action="append", help="이 종류만(여러 번 쓸 수 있다)")
    ap.add_argument("--force", action="store_true", help="있어도 다시 받는다")
    a = ap.parse_args()
    for name in a.only or LAYERS:
        fetch(name, force=a.force)


if __name__ == "__main__":
    main()
