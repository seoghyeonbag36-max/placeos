"""법정동 코드(10자리) → 동 이름 표 — 건물 마스터에 있는 코드만 담는다.

지번 이름(「창천동 29-88」)의 동을 정하는 근거다. 원천은 건축물대장 대지위치(platPlc)이고,
대장에 없는 코드는 상가정보 지번주소(lnoAdr)로 채운다. `build_page_master` 는 코드 뒤 5자리로만
동 이름을 붙여 구가 다르면 섞이고(「구로동」이 관악구에), 「세종로」처럼 동·가·리로 끝나지 않는 이름은 놓친다.

산출: apps/backend/app/data/bdong_names.json (서빙이 읽는다 — services/building_name.py)
실행: python -m data.pipelines.build_bdong_names      # bronze 대장 · 점포 원본이 있는 곳에서
"""
from __future__ import annotations

import collections
import json
import re
from pathlib import Path

from data.collectors.common import BRONZE, GOLD

OUT = Path(__file__).resolve().parents[2] / "apps" / "backend" / "app" / "data" / "bdong_names.json"
_LEDGER = re.compile(r'"platPlc":\s*"([^"]*)",\s*"sigunguCd":\s*"(\d{5})",\s*"bjdongCd":\s*"(\d{5})"')
_DONG = re.compile(r"(\S+)\s+(?:산\s*)?\d+(?:-\d+)?(?:번지)?\s*(?:외\s*\S*)?$")   # 「… 적선동 80번지」 의 적선동

# 옛 코드라 대장 · 점포의 지번주소에 없는 것. 4122033029 = 평택 고덕 — 이 코드로 건물관리번호가 시작하는
# 점포 277곳의 지번주소가 모두 「고덕동」이다(2026-12-25 상가정보 확인).
_MANUAL = {"4122033029": "고덕동"}


def _dong(address: str) -> str | None:
    m = _DONG.search(address.strip())
    return m[1] if m and re.fullmatch(r"[가-힣0-9]+(?:동|가|리|로)", m[1]) else None


def _latest(pattern: str) -> list[Path]:
    out = []
    for hub in BRONZE.iterdir():
        hits = sorted(hub.glob(f"*/{pattern}"))
        if hits:
            out.append(hits[-1])
    return out


def main() -> None:
    codes = set()
    for path in GOLD.glob("*/page_building_master.geojson"):
        for f in json.loads(path.read_text(encoding="utf-8"))["features"]:
            pnu = str((f.get("properties") or {}).get("pnu") or "")
            if len(pnu) == 19:
                codes.add(pnu[:10])

    ledger: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    for path in _latest("bldg_ledger_raw.json") + _latest("bldg_flr_raw.json"):
        for address, sgg, bjd in _LEDGER.findall(path.read_text(encoding="utf-8", errors="replace")):
            if sgg + bjd in codes and (name := _dong(address)):
                ledger[sgg + bjd][name] += 1

    stores: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    for path in _latest("stores_raw.json"):
        doc = json.loads(path.read_text(encoding="utf-8"))
        for s in doc if isinstance(doc, list) else doc.get("items") or []:
            code = str(s.get("lnoCd") or "")[:10]
            if code in codes and code not in ledger and (name := _dong(str(s.get("lnoAdr") or ""))):
                stores[code][name] += 1

    table = dict(_MANUAL)
    for source in (stores, ledger):   # 뒤가 이긴다 — 대장이 우선
        table.update({code: c.most_common(1)[0][0] for code, c in source.items()})
    table = {code: table[code] for code in sorted(table) if code in codes}
    OUT.write_text(json.dumps(table, ensure_ascii=False, indent=0) + "\n", encoding="utf-8", newline="\n")
    print(f"codes {len(codes)} · named {len(table)} (ledger {len(ledger)} · stores {len(stores)}) · missing {sorted(codes - set(table))}")


if __name__ == "__main__":
    main()
