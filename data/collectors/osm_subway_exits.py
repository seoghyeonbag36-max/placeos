"""[Page] 지하철 출구 좌표 수집기 — 「역에서 내려 어느 출구로 나와 걷나」의 원천(2026-12-27).

OpenStreetMap `railway=subway_entrance` 를 Overpass 로 한 번에 받는다(국내 전체). 출구 번호(ref)가 있는 것만 둔다.
© OpenStreetMap 기여자 · ODbL — 화면이 출처를 단다(TransitAccessPanel).

산출물: `data/gold/page_subway_exits.json` — 서빙(`app/services/subway_exits.py`)이 정적으로 읽는다.
Bronze: `data/bronze/osm_subway_exits/<오늘>/overpass.json`

실행: python -m data.collectors.osm_subway_exits
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone

try:
    import requests
except ImportError:  # pragma: no cover
    requests = None

from data.collectors.common import GOLD, save_json

URL = "https://overpass-api.de/api/interpreter"
# 남한을 덮는 상자(남 · 서 · 북 · 동). 평양(39.0N) · 후쿠오카(130.4E)는 밖이다
BBOX = "33.0,124.5,38.7,130.0"
QUERY = f'[out:json][timeout:90];node["railway"="subway_entrance"]({BBOX});out;'
GOLD_NAME = "page_subway_exits.json"
# 「3」 「10-1」 「A」 — 이름이나 설명이 번호 칸에 든 것은 버린다
_REF = re.compile(r"^[0-9A-Z][0-9A-Z-]{0,4}$")


def exits_of(elements: list[dict]) -> list[list]:
    """Overpass 노드 → [위도, 경도, 출구 번호]. 번호가 없거나 모양이 다르면 버린다."""
    out = []
    for node in elements:
        ref = str(node.get("tags", {}).get("ref", "")).strip().upper()
        if _REF.match(ref):
            out.append([round(float(node["lat"]), 6), round(float(node["lon"]), 6), ref])
    out.sort()
    return out


def collect() -> dict:
    if requests is None:
        raise RuntimeError("requests 가 필요하다")
    res = requests.post(URL, data={"data": QUERY}, headers={"User-Agent": "subway-exit-collector/1.0"}, timeout=120)
    res.raise_for_status()
    elements = res.json()["elements"]
    exits = exits_of(elements)
    if len(exits) < 500:   # 국내 지하철 출구는 수천 곳이다 — 잘린 응답으로 덮어쓰지 않는다
        raise RuntimeError(f"출구가 {len(exits)}곳뿐이다(노드 {len(elements)}) — 저장하지 않는다")
    gold = {
        "version": 1,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "OpenStreetMap railway=subway_entrance (Overpass)",
        "license": "ODbL 1.0 © OpenStreetMap contributors",
        "fields": ["lat", "lng", "ref"],
        "exits": exits,
    }
    GOLD.mkdir(parents=True, exist_ok=True)
    path = GOLD / GOLD_NAME
    path.write_text(json.dumps(gold, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    stats = {"nodes": len(elements), "exits": len(exits), "kb": round(path.stat().st_size / 1024)}
    print(f"[gold] {path.name} {stats}")
    save_json(elements, "osm_subway_exits", "overpass.json")
    return stats


if __name__ == "__main__":
    collect()
