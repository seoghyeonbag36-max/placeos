"""[공통] 상권 그림 자료 — gold/{slug}/scene_geo.json.gz. 3D 트윈과 지도가 **같은 파일**로 그린다.

상가 건물(`page_building_master.geojson` 의 외곽선 · 높이)에 공개 지도(Overture · `data.collectors.overture_base`)의 길 · 주변 건물 ·
공원 · 물을 맞춰, 차도 · 골목 · 보도를 **면**으로 만든다. 길이 건물을 덮지 않고, 교차로가 이어지고, 벽마다 길 쪽인지 옆집에
붙었는지를 안다.

실행: python -m data.collectors.overture_base          # 먼저 — 서울 자료 받기(약 1분 · 55MB · bronze)
      python -m data.pipelines.build_scene_geo          # 서울 서빙 거점 전부(4 프로세스로 몇 분)
      python -m data.pipelines.build_scene_geo --only sharosugil --only seongsu

## 이 값이 아닌 것
- **길 폭은 실측이 아니다.** 도로 등급으로 어림한 폭을 위로 두고, 양쪽 건물까지 잰 거리로 좁힌 값이다.
- 차선 · 횡단보도 자리는 교차로 모양으로 정한 것이다. 나무 점 가운데 일부만 원자료에 있다.
- 상가가 아닌 주변 건물은 높이를 모르는 것이 많다(0 으로 둔다 — 화면이 「높이 모름」으로 그린다).
- `edge` 는 공식 상권 경계가 아니다. 조사한 건물을 30m 넓혀 둥글린 그림 범위다.

## 파일 모양 (판 1) — 좌표는 원점 `o` 에서 동 · 북으로 0.1m 정수, 앞 점과의 차이로 적는다
    {v, id, release, built_at, o:[lat,lng], names:[길 이름], ids:[상가 건물 id],
     B:[[외곽선, 높이×10, 벽 글자]…]      벽 글자 = 변마다 0 옆 건물에 붙음 · 1 보통 · 2 길 쪽. `ids` 와 같은 차례
     X:[[외곽선, 높이×10]…]               상가가 아닌 주변 건물(높이를 모르면 0)
     P, A, W                              차도를 뺀 땅 · 골목 · 보도     [[바깥 테두리, 구멍…]…]
     park, wood, pitch, water             공원 · 숲 · 운동장 · 물        〃
     tree:[[x,y]…]  G:네모 땅  edge:[둥근 범위…]  H:[실측 범위…]
     rd:[[이름, 등급, 폭×10, 한쪽 보도×10, 방향, 선]…]   등급 = CLASSES 차례 · 방향 0 양방향 · 1/2 상하행이 나뉜 한쪽 · 3 일방
     mk:[[길, 시작×10, 끝×10]…]           가운데 선이 이어지는 구간
     cx:[[x,y,각도,반폭×10]…]}            횡단보도
"""
from __future__ import annotations

import argparse
import collections
import gzip
import json
import math
import sys
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from datetime import date
from pathlib import Path
from typing import Any, Iterable, NamedTuple, Sequence

import numpy as np
import shapely
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.geometry.base import BaseGeometry
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely.strtree import STRtree

from data.collectors.common import GOLD
from data.collectors.overture_base import OUT_DIR as OVERTURE, RELEASE

OUT = "scene_geo.json.gz"
VERSION = 1
M = 111_320.0
FLOOR_M = 3.3
CLASSES = ("trunk", "primary", "secondary", "tertiary", "minor", "service", "pedestrian")
#: Overture 도로 등급 → 우리 등급. 없는 것(보행로 · 계단 · 자전거길)은 면으로 만들지 않는다
ROAD_CLASS = {"trunk": "trunk", "primary": "primary", "secondary": "secondary", "tertiary": "tertiary", "residential": "minor",
              "living_street": "minor", "unclassified": "minor", "service": "service", "pedestrian": "pedestrian"}
BIG = ("trunk", "primary", "secondary", "tertiary")
SKIP_SUBCLASS = ("parking_aisle", "driveway")
GREEN = {"wood": "wood", "forest": "wood", "park": "park", "grass": "park", "garden": "park", "grassland": "park", "flowerbed": "park",
         "heath": "park", "pitch": "pitch", "track": "pitch", "stadium": "pitch", "playground": "pitch"}
#: 땅에 그릴 물 — 지하 수조 · 수영장 · 폭포 같은 것은 뺀다
WATER = ("river", "stream", "water", "pond", "lake", "reservoir", "canal", "basin")

XY = tuple[float, float]
EMPTY = Polygon()


# ── 좌표 · 부호화 ─────────────────────────────────────────────────────────
class Frame(NamedTuple):
    """상권 원점에서 동 · 북 미터."""

    lat: float
    lng: float

    @property
    def kx(self) -> float:
        return M * math.cos(math.radians(self.lat))

    def xy(self, lat: float, lng: float) -> XY:
        return (lng - self.lng) * self.kx, (lat - self.lat) * M

    def geom(self, g: BaseGeometry) -> BaseGeometry:
        """[경도, 위도] 도형을 미터로."""
        return shapely.transform(g, lambda a: np.column_stack(((a[:, 0] - self.lng) * self.kx, (a[:, 1] - self.lat) * M)))

    def lnglat_box(self, b: Sequence[float], pad: float) -> tuple[float, float, float, float]:
        return (self.lng + (b[0] - pad) / self.kx, self.lat + (b[1] - pad) / M, self.lng + (b[2] + pad) / self.kx, self.lat + (b[3] + pad) / M)


def encode(points: Iterable[Sequence[float]], closed: bool = True) -> list[int]:
    """[(x, y) m…] → 0.1m 정수의 차이값 목록. 닫힌 선이면 마지막 점(첫 점과 같음)을 뺀다."""
    pts: list[tuple[int, int]] = []
    for p in points:
        q = (round(p[0] * 10), round(p[1] * 10))
        if not pts or pts[-1] != q:
            pts.append(q)
    if closed and len(pts) > 1 and pts[0] == pts[-1]:
        pts.pop()
    out = [pts[0][0], pts[0][1]]
    for a, b in zip(pts, pts[1:]):
        out += [b[0] - a[0], b[1] - a[1]]
    return out


def decode(a: Sequence[int]) -> list[XY]:
    x = y = 0
    out: list[XY] = []
    for i in range(0, len(a), 2):
        x += a[i]
        y += a[i + 1]
        out.append((x / 10, y / 10))
    return out


def polygons(g: BaseGeometry) -> list[Polygon]:
    if g.is_empty:
        return []
    if g.geom_type == "Polygon":
        return [g]  # type: ignore[list-item]
    return [p for p in getattr(g, "geoms", []) if p.geom_type == "Polygon" and not p.is_empty]


def areas(g: BaseGeometry, tol: float = .18, min_area: float = 2.) -> list[list[list[int]]]:
    """면 → [[바깥 테두리, 구멍…]…]. 아주 작은 조각과 구멍은 버린다."""
    out = []
    for p in polygons(g.simplify(tol)):
        if p.area < min_area:
            continue
        out.append([encode(p.exterior.coords)] + [encode(i.coords) for i in p.interiors if Polygon(i).area > 1.5])
    return out


def closing(g: BaseGeometry, r: float) -> BaseGeometry:
    """r 만큼 부풀렸다 줄인다 — 좁은 틈과 오목한 모서리가 이어진다(교차로 모퉁이)."""
    return g.buffer(r, quad_segs=5).buffer(-r, quad_segs=5)


class Tiles:
    """큰 면을 100m 칸으로 잘라 둔다 — 건물 하나와 견줄 때 상권 전체 도형을 다 보지 않게."""

    def __init__(self, g: BaseGeometry, step: float = 100.) -> None:
        parts: list[BaseGeometry] = []
        if not g.is_empty:
            x0, y0, x1, y1 = g.bounds
            cells = [box(x, y, x + step, y + step) for x in np.arange(x0, x1, step) for y in np.arange(y0, y1, step)]
            shapely.prepare(g)
            parts = [p for p in shapely.intersection(g, cells) if not p.is_empty]
        self.parts = parts
        self.tree = STRtree(parts)

    def near(self, g: BaseGeometry, pad: float = 0.) -> list[BaseGeometry]:
        return [self.parts[j] for j in self.tree.query(box(*g.bounds).buffer(pad) if pad else g)]

    def overlap(self, g: BaseGeometry) -> float:
        return sum(p.intersection(g).area for p in self.near(g))

    def within(self, g: BaseGeometry, d: float) -> bool:
        return any(p.distance(g) < d for p in self.near(g, d))


def clean_ring(ring: Sequence[XY]) -> list[XY]:
    """반시계 방향으로 돌리고, 한 줄로 선 점과 12cm 보다 짧은 변을 정리한다."""
    p = list(ring)
    if not Polygon(p).exterior.is_ccw:
        p = p[::-1]
    out: list[XY] = []
    for i, c in enumerate(p):
        a, b = p[i - 1], p[(i + 1) % len(p)]
        cross = (c[0] - a[0]) * (b[1] - c[1]) - (c[1] - a[1]) * (b[0] - c[0])
        length = math.dist(a, c) * math.dist(c, b)
        if math.dist(a, c) < .12:
            continue
        if length > 0 and abs(cross) / length < .02 and (c[0] - a[0]) * (b[0] - c[0]) + (c[1] - a[1]) * (b[1] - c[1]) > 0:
            continue
        out.append(c)
    return out if len(out) > 2 else p


# ── 입력 ─────────────────────────────────────────────────────────────────
class Shop(NamedTuple):
    """상가 건물 하나 — 이름은 읽지 않는다(그림에 쓰지 않고, 사람 이름이 섞여 있다)."""

    id: str
    ring: list[XY]     # [(lat, lng)…]
    height: float      # m · 모르면 0


def shops_of(slug: str, gold: Path = GOLD) -> list[Shop]:
    doc = json.loads((gold / slug / "page_building_master.geojson").read_text(encoding="utf-8"))
    out: list[Shop] = []
    seen: set[str] = set()
    for f in doc["features"]:
        p, ring = f["properties"], (f["geometry"]["coordinates"] or [[]])[0]
        bid = str(p.get("id") or "")
        if len(ring) < 4 or bid in seen:
            continue
        seen.add(bid)
        pts = [(round(c[1], 6), round(c[0], 6)) for c in ring]
        if pts[0] == pts[-1]:
            pts.pop()
        height = float(p.get("height") or 0) or round(int(p.get("floors") or 0) * FLOOR_M, 1)
        out.append(Shop(bid, pts, height))
    return out


def outline_of(slug: str, gold: Path = GOLD) -> list[list[XY]]:
    """`build_hub_outlines` 의 실측 범위 바깥 테두리."""
    hubs = json.loads((gold / "platform_hub_outlines.json").read_text(encoding="utf-8"))["hubs"]
    return [[(q[0], q[1]) for q in piece["outer"]] for piece in hubs.get(slug, {}).get("pieces", [])]


class Base:
    """bronze 의 공개 지도 — 상권 범위만 꺼내 준다."""

    def __init__(self, root: Path = OVERTURE) -> None:
        import pyarrow.compute as pc
        import pyarrow.parquet as pq

        self.tables: dict[str, Any] = {}
        self.boxes: dict[str, np.ndarray] = {}
        for name in ("roads", "buildings", "land_use", "land", "water"):
            t = pq.read_table(root / f"{name}.parquet")
            self.boxes[name] = np.column_stack([pc.struct_field(t["bbox"], k).to_numpy() for k in ("xmin", "ymin", "xmax", "ymax")])
            self.tables[name] = t.drop_columns(["bbox"])

    def rows(self, name: str, b: Sequence[float]) -> list[dict]:
        q = self.boxes[name]
        hit = np.nonzero((q[:, 0] <= b[2]) & (q[:, 2] >= b[0]) & (q[:, 1] <= b[3]) & (q[:, 3] >= b[1]))[0]
        return self.tables[name].take(hit).to_pylist()


# ── 길 ───────────────────────────────────────────────────────────────────
class Road:
    """길 한 줄. `w` = 보도까지 전체 폭, `sw` = 한쪽 보도 폭(0 이면 차도 · 보도 구분이 없는 골목)."""

    __slots__ = ("name", "cls", "oneway", "w", "sw", "line", "joints", "pair")

    def __init__(self, name: str, cls: str, oneway: bool, w: float, sw: float, line: LineString, joints: Sequence[XY] = ()) -> None:
        self.name, self.cls, self.oneway, self.w, self.sw, self.line = name, cls, oneway, w, sw, line
        # 원자료의 점 전부. 곧은 길을 펴면(`_simplify`) 다른 길과 만나는 점까지 사라져 네거리를 못 알아본다
        self.joints: Sequence[XY] = joints or list(line.coords)
        self.pair = 0    # 상하행이 나뉜 길의 한쪽이면 1(왼쪽에 짝) · -1(오른쪽에 짝)

    @property
    def big(self) -> bool:
        return self.sw > 0

    @property
    def half(self) -> float:
        """차도 반폭."""
        return self.w / 2 - self.sw


def join_lines(rows: list[dict]) -> list[dict]:
    """이름 · 등급 · 방향이 같고 끝이 이어진 구간을 한 줄로. 한 점에 같은 길이 셋 이상 모이면(갈림길) 잇지 않는다."""
    groups: dict[tuple, list[int]] = collections.defaultdict(list)
    for i, r in enumerate(rows):
        groups[(r["n"], r["c"], r["ow"])].append(i)
    out: list[dict] = []
    for (_, _, oneway), members in groups.items():
        ends: dict[XY, list[tuple[int, int]]] = collections.defaultdict(list)
        for i in members:
            ends[rows[i]["p"][0]].append((i, 0))
            ends[rows[i]["p"][-1]].append((i, 1))
        link: dict[tuple[int, int], tuple[int, int]] = {}
        for at in ends.values():
            if len(at) == 2 and at[0][0] != at[1][0] and not (oneway and at[0][1] == at[1][1]):
                link[at[0]], link[at[1]] = at[1], at[0]
        used: set[int] = set()
        for i in members:
            if i in used:
                continue
            cur, end, seen = i, 0, {i}
            while (cur, end) in link and link[(cur, end)][0] not in seen:
                cur, other = link[(cur, end)]
                seen.add(cur)
                end = 1 - other
            pts: list[XY] = []
            while True:
                used.add(cur)
                p = rows[cur]["p"] if end == 0 else rows[cur]["p"][::-1]
                pts += p[1:] if pts else p
                nxt = link.get((cur, 1 - end))
                if nxt is None or nxt[0] in used:
                    break
                cur, end = nxt
            out.append(dict(rows[i], p=pts))
    return out


def _twin_roads() -> Any:
    """폭 표는 백엔드 것을 그대로 쓴다 — 도로 이름 · 등급별 추정 폭이 두 곳에서 갈라지지 않게."""
    backend = str(Path(__file__).resolve().parents[2] / "apps" / "backend")
    if backend not in sys.path:
        sys.path.insert(0, backend)
    from app.services import twin_roads

    return twin_roads


def raw_roads(rows: list[dict]) -> list[dict]:
    """Overture 도로 행 → {n, c, ow, p:[(lng, lat)…]}. 땅 밑 · 주차장 통로는 뺀다."""
    out = []
    for r in rows:
        cls = ROAD_CLASS.get(r["class"] or "")
        flags = {z for q in r["road_flags"] or [] for z in q["values"] or []}
        if r["subtype"] != "road" or not cls or "is_tunnel" in flags or r["subclass"] in SKIP_SUBCLASS:
            continue
        oneway = any(a.get("access_type") == "denied" and (a.get("when") or {}).get("heading") == "backward"
                     and not (a.get("when") or {}).get("mode") for a in r["access_restrictions"] or [])
        names = r["names"] or {}
        name = dict(names.get("common") or []).get("ko") or names.get("primary") or ""
        pts = [(round(x, 6), round(y, 6)) for x, y in shapely.from_wkb(r["geometry"]).coords]
        out.append({"n": name, "c": cls, "ow": int(oneway), "p": pts})
    return out


def roads_of(rows: list[dict], frame: Frame, ground: BaseGeometry) -> list[Road]:
    tr = _twin_roads()
    out: list[Road] = []
    for r in join_lines(raw_roads(rows)):
        w, sw = tr.WIDTH_OVERRIDES.get(r["n"], tr.CLASS_WIDTH[r["c"]])
        if r["ow"] and r["c"] in BIG:
            w, sw = round(w * .5 + 1), min(sw, 3)       # 상하행이 나뉜 길의 한쪽
        pts = [frame.xy(lat, lng) for lng, lat in r["p"]]
        line = LineString(tr._simplify(pts, .3) if len(pts) > 2 else pts)
        if line.length < 2 or not line.intersects(ground):
            continue
        cut = line.intersection(ground)
        for s in ([cut] if cut.geom_type == "LineString" else [g for g in cut.geoms if g.geom_type == "LineString"]):
            if s.length > 2:
                out.append(Road(r["n"], r["c"], bool(r["ow"]), w, sw, s, [p for p in pts if s.distance(Point(p)) < .5]))
    return out


def _median(a: list[float]) -> float:
    return sorted(a)[len(a) // 2]


def fit_widths(roads: list[Road], obstacles: list[Polygon]) -> None:
    """큰길 폭 맞추기 — 등급으로 어림한 폭을 위로 두고, 양쪽 건물까지 잰 거리(가운데 값)와 마주 보는 차로까지 거리로 좁힌다."""
    tree = STRtree(obstacles)
    twins = [r for r in roads if r.oneway and r.big and r.cls not in ("service", "pedestrian")]
    twin_tree = STRtree([r.line for r in twins])
    for r in roads:
        if not r.big or r.cls in ("service", "pedestrian"):
            continue
        line, est = r.line, r.half
        free: dict[int, list[float]] = {1: [], -1: []}      # 건물까지
        across: dict[int, list[float]] = {1: [], -1: []}    # 나란한 반대편 차로까지
        n = 0
        for i in range(int(line.length // 6) + 1):
            t = min(i * 6 + 1, line.length / 2 if line.length < 2 else line.length - .6)
            p, a, b = line.interpolate(t), line.interpolate(max(0, t - .6)), line.interpolate(min(line.length, t + .6))
            ux, uy = b.x - a.x, b.y - a.y
            m = math.hypot(ux, uy)
            if m < 1e-6:
                continue
            ux, uy, n = ux / m, uy / m, n + 1
            for side in (1, -1):
                ray = LineString([(p.x, p.y), (p.x - uy * side * 40, p.y + ux * side * 40)])
                hits = tree.query(ray, predicate="intersects")
                free[side].append(min((obstacles[j].intersection(ray).distance(p) for j in hits), default=40.))
                if not r.oneway:
                    continue
                gaps = []
                for j in twin_tree.query(ray, predicate="intersects"):
                    o = twins[j]
                    if o is r:
                        continue
                    g = o.line.intersection(ray).centroid
                    u = o.line.project(g)
                    c1, c2 = o.line.interpolate(max(0, u - .6)), o.line.interpolate(min(o.line.length, u + .6))
                    ln = c1.distance(c2) or 1
                    if abs(((c2.x - c1.x) * ux + (c2.y - c1.y) * uy) / ln) > .9 and g.distance(p) > 2.5:
                        gaps.append(g.distance(p))
                if gaps:
                    across[side].append(min(gaps))
        if n < 2:
            continue
        wide_walk = r.sw >= 2.5
        walk, low = (3.2, 2.9) if wide_walk else (1.6, 2.3)
        half = min(est, max(low, min(_median(free[1]), _median(free[-1])) - walk))
        if r.oneway:
            side = max((1, -1), key=lambda q: len(across[q]))
            if len(across[side]) >= .5 * n:
                to_middle = _median(across[side]) / 2 - .2
                median_strip = to_middle > 8.7                  # 가운데가 넓게 비었다(중앙 녹지 · 버스 차로)
                half = max(low, min(est if median_strip else max(est, to_middle), to_middle, max(low, _median(free[-side]) - walk)))
                r.pair = 0 if median_strip else side
        r.w = 2 * (half + r.sw)


class Streets(NamedTuple):
    car: BaseGeometry      # 차도
    alley: BaseGeometry    # 골목
    walk: BaseGeometry     # 보도


def _carriageway(roads: list[Road], lots: BaseGeometry, gap: float, narrow: float, corner: float) -> tuple[BaseGeometry, BaseGeometry]:
    """(차도 면, 건물 앞에서 물린 자리). `gap` = 외곽선에서 띄울 폭, `narrow` = 이보다 좁게 남은 틈은 차도로 치지 않는다."""
    if not roads:
        return EMPTY, EMPTY
    full = closing(unary_union([r.line.buffer(r.half, cap_style="round", quad_segs=4) for r in roads]), corner)
    car = full.difference(lots.buffer(gap, join_style="mitre")).buffer(-narrow).buffer(narrow, quad_segs=5).intersection(full)
    return car, full.difference(car)


def street_areas(roads: list[Road], shops: list[Polygon], ground: BaseGeometry) -> Streets:
    """길 줄 → 면. 보도가 넓은 큰길은 건물 앞에 걸을 자리를 남기고, 좁은 길은 끊기지 않게 벽 가까이까지 둔다
    (폭이 추정이라 외곽선과 닿는 곳이 있다)."""
    big, small = [r for r in roads if r.big], [r for r in roads if not r.big]
    lots = unary_union(shops)
    wide, back = _carriageway([r for r in big if r.sw >= 2.5], lots, 1.9, 2.4, 4.)
    side, squeezed = _carriageway([r for r in big if r.sw < 2.5], lots, .5, 1.2, 3.)
    car = closing(unary_union([wide, side]), 2.5).difference(unary_union([back, lots.buffer(.5, join_style="mitre")]))
    # 벽 사이가 좁아 차도로 치지 않은 자리는 골목으로 잇는다 — 길이 점선처럼 끊기지 않게
    lanes = [r.line.buffer(r.w / 2, quad_segs=3) for r in small if r.cls != "pedestrian"] + polygons(squeezed)
    alley = closing(unary_union(lanes), 1.6).difference(car) if lanes else EMPTY
    walk = closing(unary_union([r.line.buffer(r.w / 2, quad_segs=4) for r in big]
                               + [r.line.buffer(r.w / 2, quad_segs=3) for r in small if r.cls == "pedestrian"]
                               + [back]), 3.).difference(car).difference(alley)
    solid = unary_union([b.buffer(.05) for b in shops])
    return Streets(car.intersection(ground), alley.difference(solid).intersection(ground), walk.difference(solid).intersection(ground))


# ── 주변 건물 ─────────────────────────────────────────────────────────────
class Around(NamedTuple):
    shape: Polygon
    height: float


def buildings_in(rows: list[dict], frame: Frame, ground: BaseGeometry) -> list[Around]:
    """땅 안에 다 들어오는 공개 자료 건물(지붕만 있는 것 · 지하 · 18㎡ 미만 제외). 높이를 모르면 0."""
    shapely.prepare(ground)
    out: list[Around] = []
    for r in rows:
        if r["class"] == "roof" or r["is_underground"]:
            continue
        g = frame.geom(shapely.from_wkb(r["geometry"]))
        height = r["height"] or (r["num_floors"] * FLOOR_M if r["num_floors"] else 0.)
        for p in polygons(g):
            q = Polygon(p.exterior).buffer(0)
            if q.geom_type == "Polygon" and q.area >= 18 and ground.contains(q):
                out.append(Around(q, float(height)))  # type: ignore[arg-type]
    return out


def fill_heights(shops: list[Shop], shapes: list[Polygon], around: list[Around]) -> list[float]:
    """높이를 모르는 상가 건물 — 60% 넘게 겹치는 공개 자료 건물의 높이를 쓴다. 그래도 모르면 0."""
    tree = STRtree([a.shape for a in around])
    out = []
    for shop, b in zip(shops, shapes):
        h = shop.height
        if not h:
            h = next((around[j].height for j in tree.query(b)
                      if around[j].height and around[j].shape.intersection(b).area > .6 * max(b.area, 1)), 0.)
        out.append(h)
    return out


def keep_around(around: list[Around], shops: list[Polygon], car: BaseGeometry) -> list[Around]:
    """상가 외곽선과 겹치는 몫을 잘라 내고, 대부분이 겹치거나 차도 위에 선 것 · 서로 겹친 것을 버린다."""
    padded = [b.buffer(.5) for b in shops]
    shop_tree, road = STRtree(padded), Tiles(car)
    kept: list[Around] = []
    for a in sorted(around, key=lambda z: -z.shape.area):
        near = [padded[j] for j in shop_tree.query(a.shape, predicate="intersects")]
        q = a.shape.difference(unary_union(near)) if near else a.shape
        part = max(polygons(q), key=lambda g: g.area, default=None)
        if part is None or part.area < 18 or part.area < .45 * a.shape.area or road.overlap(part) > .35 * part.area:
            continue
        kept.append(Around(part, a.height))
    tree, drop = STRtree([a.shape for a in kept]), set()
    for i, a in enumerate(kept):
        if i in drop:
            continue
        for j in tree.query(a.shape, predicate="intersects"):
            if j > i and j not in drop and kept[j].shape.intersection(a.shape).area > .3 * kept[j].shape.area:
                drop.add(int(j))
    return [a for i, a in enumerate(kept) if i not in drop]


def give_way(streets: Streets, around: list[Around]) -> Streets:
    """주변 건물에 바짝 붙은 차도를 60cm 물리고, 골목 · 보도에서 건물 자리를 뺀다."""
    car, alley, walk = streets
    road = Tiles(car)
    close = [a.shape for a in around if road.within(a.shape, .6)]
    if close:
        back = car.difference(unary_union(close).buffer(.6, join_style="mitre")).buffer(-1.1).buffer(1.1, quad_segs=4).intersection(car)
        walk, car = unary_union([walk, car.difference(back)]), back
    solid = unary_union([a.shape.buffer(.25) for a in around])
    return Streets(car, alley.difference(solid), walk.difference(solid))


# ── 공원 · 물 ─────────────────────────────────────────────────────────────
def green_and_water(base: list[dict], frame: Frame, ground: BaseGeometry, taken: BaseGeometry) -> tuple[dict[str, BaseGeometry], list[XY]]:
    """숲 · 공원 · 운동장 · 물(겹치면 물 → 운동장 → 숲 → 공원 차례로 이긴다)과 나무 자리."""
    parts: dict[str, list[BaseGeometry]] = {"wood": [], "park": [], "pitch": [], "water": []}
    trees: list[XY] = []
    for r in base:
        g, cls = frame.geom(shapely.from_wkb(r["geometry"])), r["class"]
        if not g.intersects(ground):
            continue
        if g.geom_type == "Point":
            if cls == "tree":
                trees.append((g.x, g.y))
        elif g.geom_type in ("LineString", "MultiLineString"):
            if cls == "tree_row":
                trees += [(q.x, q.y) for q in (g.interpolate(i * 7) for i in range(int(g.length // 7) + 1))]
            elif cls in ("river", "stream"):
                parts["water"].append(g.buffer(3.5 if cls == "stream" else 7))
        else:
            kind = GREEN.get(cls or "") or ("water" if r["layer"] == "water" and cls in WATER else None)
            if kind:
                parts[kind].append(g.buffer(0))
    out: dict[str, BaseGeometry] = {}
    for kind in ("water", "pitch", "wood", "park"):
        g = unary_union(parts[kind]).intersection(ground).difference(taken) if parts[kind] else EMPTY
        out[kind] = g
        taken = unary_union([taken, g]) if not g.is_empty else taken
    solid = Tiles(taken.difference(unary_union([out["park"], out["wood"]])))
    shapely.prepare(ground)
    return out, [t for t in trees if ground.contains(Point(t)) and not solid.within(Point(t), .01)]


# ── 차선 · 횡단보도 · 벽 ───────────────────────────────────────────────────
class Marks(NamedTuple):
    lanes: list[list[int]]
    crossings: list[list[int]]


def markings(roads: list[Road]) -> Marks:
    lines = [r.line for r in roads]
    tree = STRtree(lines)
    nodes: dict[tuple[int, int], tuple[Point, set[int]]] = {}
    for i, r in enumerate(roads):
        for x, y in r.joints:
            p = Point(x, y)
            for j in tree.query(p.buffer(1.2)):
                if j != i and lines[j].distance(p) < 1:
                    nodes.setdefault((round(x / 1.5), round(y / 1.5)), (p, set()))[1].update((i, int(j)))
    gaps: dict[int, list[tuple[float, float]]] = collections.defaultdict(list)
    found: list[tuple[Point, Point, float]] = []
    for p, ids in nodes.values():
        at = [(i, lines[i].project(p)) for i in ids]
        arms = sum((s > 1.5) + (s < lines[i].length - 1.5) for i, s in at)
        if arms < 3:
            continue
        for i, s in at:
            r, others = roads[i], [roads[j] for j in ids if j != i]
            clear = max(o.w / 2 for o in others) + 1.5
            gaps[i].append((s - clear, s + clear))
            if r.half * 2 < 6.5 or r.cls == "service" or all(o.cls in ("service", "pedestrian") for o in others):
                continue
            for q in (s - clear - 2, s + clear + 2):
                if 3 < q < lines[i].length - 3:
                    found.append((lines[i].interpolate(q - .5), lines[i].interpolate(q + .5), r.half))
    lanes: list[list[int]] = []
    for i, r in enumerate(roads):
        if r.cls in ("pedestrian", "service") or r.half * 2 < 5.5:
            continue
        s = 0.
        for a, b in [*sorted(gaps[i]), (lines[i].length, 1e9)]:
            if a - s > 4:
                lanes.append([i, round(s * 10), round(a * 10)])
            s = max(s, b)
    crossings: list[list[int]] = []
    placed: list[XY] = []
    for a, b, half in found:
        mid = ((a.x + b.x) / 2, (a.y + b.y) / 2)
        if any(math.dist(mid, u) < 5 for u in placed):
            continue
        placed.append(mid)
        crossings.append([round(mid[0] * 10), round(mid[1] * 10), round(math.degrees(math.atan2(b.y - a.y, b.x - a.x))), round(half * 10)])
    return Marks(lanes, crossings)


def wall_codes(rings: list[list[XY]], shapes: list[Polygon], heights: list[float], streets: BaseGeometry) -> list[str]:
    """변마다 0 옆 건물에 붙음 · 1 보통 · 2 길 쪽(6.5m 안에 다른 건물 없이 길이 있다)."""
    tree, road = STRtree(shapes), STRtree(Tiles(streets).parts)
    out = []
    for k, ring in enumerate(rings):
        code = ""
        for a, b in zip(ring, ring[1:] + ring[:1]):
            length = math.dist(a, b)
            if length < .2:
                code += "0"
                continue
            nx, ny = (b[1] - a[1]) / length, -(b[0] - a[0]) / length
            mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            touch = LineString([(mx + nx * .15, my + ny * .15), (mx + nx * .9, my + ny * .9)])
            if any(j != k and heights[j] > 2 for j in tree.query(touch, predicate="intersects")):
                code += "0"
                continue
            ahead = LineString([(mx + nx * .1, my + ny * .1), (mx + nx * 6.5, my + ny * 6.5)])
            blocked = any(j != k for j in tree.query(ahead, predicate="intersects"))
            code += "2" if not blocked and len(road.query(ahead, predicate="intersects")) else "1"
        out.append(code)
    return out


# ── 상권 하나 ─────────────────────────────────────────────────────────────
def build(slug: str, base: Any, gold: Path = GOLD, built_at: str | None = None) -> dict:
    shops = shops_of(slug, gold)
    centers = [(sum(p[0] for p in s.ring) / len(s.ring), sum(p[1] for p in s.ring) / len(s.ring)) for s in shops]
    frame = Frame(round(sum(c[0] for c in centers) / len(centers), 5), round(sum(c[1] for c in centers) / len(centers), 5))
    # 저장 단위(0.1m)로 먼저 맞춘다 — 나중에 반올림하다 점이 겹치면 벽 글자와 변의 수가 어긋난다
    rings = [clean_ring([(round(x, 1), round(y, 1)) for x, y in (frame.xy(*p) for p in s.ring)]) for s in shops]
    shapes = [Polygon(r).buffer(0) for r in rings]
    hub = unary_union([Polygon([frame.xy(*q) for q in r]).buffer(0) for r in outline_of(slug, gold)])

    edge = closing(unary_union([hub.buffer(30)] + [b.buffer(26) for b in shapes]), 60).buffer(6).simplify(1.2)
    # 상권이 여러 조각이면(반포 · 잠실) 조각을 모두 담는 네모를 땅으로 쓴다 — 큰 조각만 남기면 건물이 통째로 빠진다
    ground = box(*edge.bounds)
    # 1㎡ 가 안 되는 외곽선은 대장 폴리곤의 자투리라 건물로 그리지 않는다
    keep = [i for i, b in enumerate(shapes) if b.area >= 1 and ground.contains(b)]
    shops, rings, shapes = ([a[i] for i in keep] for a in (shops, rings, shapes))
    window = frame.lnglat_box(ground.bounds, 20)

    roads = roads_of(base.rows("roads", window), frame, ground)
    around = buildings_in(base.rows("buildings", window), frame, ground)
    fit_widths(roads, shapes + [a.shape for a in around])
    streets = street_areas(roads, shapes, ground)
    heights = fill_heights(shops, shapes, around)
    around = keep_around(around, shapes, streets.car)
    streets = give_way(streets, around)
    solid = unary_union([b.buffer(.5) for b in shapes] + [a.shape.buffer(.25) for a in around])
    all_streets = unary_union(streets)
    layers = [dict(r, layer=name) for name in ("land_use", "water", "land") for r in base.rows(name, window)]
    green, trees = green_and_water(layers, frame, ground, unary_union([all_streets.buffer(.4), solid]))
    marks = markings(roads)
    names = sorted({r.name for r in roads})
    direction = {1: 1, -1: 2, 0: 3}
    return {
        "v": VERSION, "id": slug, "release": RELEASE, "built_at": built_at or date.today().isoformat(),
        "o": [frame.lat, frame.lng], "names": names, "ids": [s.id for s in shops],
        "B": [[encode(r), round(h * 10), c] for r, h, c in zip(rings, heights, wall_codes(rings, shapes, heights, all_streets))],
        "X": [[encode(orient(a.shape.simplify(.35)).exterior.coords), round(a.height * 10)] for a in around],
        "P": areas(ground.difference(streets.car), .15), "A": areas(streets.alley), "W": areas(streets.walk),
        "park": areas(green["park"], .5, 20), "wood": areas(green["wood"], .5, 20),
        "pitch": areas(green["pitch"], .4, 40), "water": areas(green["water"], .5, 20),
        "tree": [[round(x * 10), round(y * 10)] for x, y in trees],
        "G": encode(ground.exterior.coords), "edge": [encode(p.exterior.coords) for p in polygons(edge)],
        "H": [encode(p.exterior.coords) for p in polygons(hub.simplify(1.))],
        "rd": [[names.index(r.name), CLASSES.index(r.cls), round(r.w * 10), round(r.sw * 10),
                direction[r.pair] if r.oneway else 0, encode(r.line.coords, closed=False)] for r in roads],
        "mk": marks.lanes, "cx": marks.crossings,
    }


def write(doc: dict, gold: Path = GOLD) -> Path:
    path = gold / doc["id"] / OUT
    raw = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    path.write_bytes(gzip.compress(raw, 9, mtime=0))     # mtime=0 — 같은 입력이면 같은 바이트(git 에 헛변경이 없게)
    return path


_BASE: Base | None = None


def _load() -> None:
    global _BASE
    _BASE = Base()


def _one(slug: str) -> tuple[str, int, str]:
    t0 = time.time()
    doc = build(slug, _BASE)
    path = write(doc)
    known = sum(1 for b in doc["B"] if b[1])
    return slug, path.stat().st_size, (f"상가 {len(doc['B'])}동(높이 {known}) · 주변 {len(doc['X'])}동 · 길 {len(doc['rd'])}줄 · "
                                       f"횡단보도 {len(doc['cx'])} · {time.time() - t0:.0f}s")


def seoul_hubs() -> list[str]:
    """화면이 여는 거점(서울 · `lib/siteScope.ts`) 가운데 건물 자료가 있는 곳."""
    from data.config.page_hubs import ACTIVE_HUBS

    return [slug for slug, h in ACTIVE_HUBS.items() if getattr(h, "city", "seoul") == "seoul" and (GOLD / slug / "page_building_master.geojson").exists()]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", action="append", help="이 거점만(여러 번 쓸 수 있다)")
    ap.add_argument("--workers", type=int, default=4)
    a = ap.parse_args()
    slugs, total, failed = a.only or seoul_hubs(), 0, []
    with ProcessPoolExecutor(a.workers, initializer=_load) as ex:
        jobs = {ex.submit(_one, s): s for s in slugs}
        for i, job in enumerate(as_completed(jobs), 1):
            try:
                slug, size, note = job.result()
            except Exception as e:  # noqa: BLE001 — 한 거점이 실패해도 나머지는 만들고, 끝에 알린다
                failed.append(jobs[job])
                print(f"[{i}/{len(slugs)}] ✗ {jobs[job]}: {e!r}", flush=True)
                continue
            total += size
            print(f"[{i}/{len(slugs)}] {slug} {size / 1e3:.0f}KB · {note}", flush=True)
    print(f"[gold] {len(slugs) - len(failed)}거점 · 합계 {total / 1e6:.1f}MB")
    if failed:
        raise SystemExit(f"실패: {', '.join(failed)}")


if __name__ == "__main__":
    main()
