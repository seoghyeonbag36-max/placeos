"""상권 그림 자료(`{거점}/scene_geo.json.gz`) — 지도와 3D 트윈이 그리는 길 · 건물 외곽선 · 공원 · 물.

만드는 곳은 `data.pipelines.build_scene_geo`(파일 모양도 거기 적혀 있다)이고, 여기는 압축된 바이트를 그대로 내보낸다.
풀어서 다시 만들면 거점 하나에 수백 ms 가 들어 API 응답 기준(p95 200ms)을 넘는다.

⚠ 공실 상태는 이 파일에 없다. 그림(외곽선)과 판정(`/heatmap/buildings`)을 건물 id 로 잇는 일은 화면이 한다.
"""
from __future__ import annotations

import hashlib
from functools import lru_cache
from pathlib import Path
from typing import NamedTuple

from app.services import vacant_inventory

_GOLD_DIR = Path(__file__).resolve().parents[4] / "data" / "gold"
_LRU = 16    # 거점 하나가 250KB 이하라 열여섯 곳을 들고 있어도 4MB 안쪽이다


class Scene(NamedTuple):
    gz: bytes
    etag: str


@lru_cache(maxsize=_LRU)
def _read(slug: str, mtime: float) -> Scene:
    raw = (_GOLD_DIR / slug / "scene_geo.json.gz").read_bytes()
    return Scene(raw, f'W/"{hashlib.sha1(raw).hexdigest()[:20]}"')


def load(district_id: str | None) -> Scene | None:
    """거점의 그림 자료. 파일이 없으면 None(서울 밖 거점 · 새 거점 — 화면은 네이버 바탕 지도로 그린다)."""
    slug = vacant_inventory.slug_of(district_id)
    if slug is None:
        return None
    try:
        return _read(slug, (_GOLD_DIR / slug / "scene_geo.json.gz").stat().st_mtime)
    except OSError:
        return None
