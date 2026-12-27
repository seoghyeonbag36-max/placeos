"""지하철 출구 좌표 — Gold `page_subway_exits.json`(OpenStreetMap · ODbL · `data.collectors.osm_subway_exits`).

파일이 없거나 깨졌으면 빈 목록이다 — 도보시간은 역 대표 좌표 기준으로 남고 출구 번호만 붙지 않는다.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from app.services.bus_stops import haversine_m

_SRC = Path(__file__).resolve().parents[4] / "data" / "gold" / "page_subway_exits.json"


@lru_cache(maxsize=1)
def _load() -> tuple[tuple[float, float, str], ...]:
    try:
        body = json.loads(_SRC.read_text(encoding="utf-8"))
        return tuple((float(lat), float(lng), str(ref)) for lat, lng, ref in body["exits"])
    except (OSError, ValueError, KeyError, TypeError):
        return ()


def around(lat: float, lng: float, radius_m: float) -> list[tuple[float, float, str]]:
    """그 자리에서 radius_m 안의 출구 [(위도, 경도, 번호)]."""
    # 위도 0.01° ≈ 1.1km — 상자로 먼저 거른 뒤에 거리를 잰다
    box = radius_m / 80_000
    return [e for e in _load()
            if abs(e[0] - lat) <= box and abs(e[1] - lng) <= box and haversine_m(lat, lng, e[0], e[1]) <= radius_m]
