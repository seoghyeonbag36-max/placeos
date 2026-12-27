"""건물 영업이력 서비스 — Gold LocalData 산출물(`building_history.json`) 서빙.

산출물 스키마는 **지번 단위**다(`lot-history/1`, data/pipelines/build_building_history.py).
인허가 주소가 가리키는 것이 지번이지 동이 아니라서, 한 지번에 여러 동이 올라가 있으면
"어느 동의 업소였는지"는 원천에 없다.

그래서 이 서비스는 이력을 돌려줄 때 **그 지번을 몇 개 동이 공유하는지**(`lot_buildings`)를
함께 내려보내고, 출처를 두 값으로 가른다:

    localdata      지번에 동이 하나뿐 — 이력이 곧 그 건물의 이력이다
    localdata_lot  동이 여럿 — **지번 단위** 이력이다. 이 건물의 것이라고 말할 수 없다

화면이 이 구분을 지우면 "이 건물에 344개 업소가 있었다"(가락시장 실제 사례)가 된다.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

_GOLD_DIR = Path(__file__).resolve().parents[4] / "data" / "gold"
# 이력 파일을 230곳 다 들면 280MB 라 최근 것만 든다(2026-12-27 · Cloud Run 메모리 1GiB 초과)
_LRU = 16


@lru_cache(maxsize=_LRU)
def _read(path: Path, mtime: float) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"))
    lot_counts: dict[str, int] = {}
    for pnu in (data.get("buildings") or {}).values():
        lot_counts[pnu] = lot_counts.get(pnu, 0) + 1
    return {"data": data, "lot_counts": lot_counts}


def _load_history(path: Path) -> dict:
    """산출물 로드 + 지번별 동 수 파생. mtime 이 바뀌면 다시 읽는다."""
    return _read(path, path.stat().st_mtime)


@lru_cache(maxsize=1)
def _where(files: tuple[tuple[Path, float], ...]) -> dict[str, Path]:
    """건물 id → 그 건물의 이력이 있는 첫 파일. 파일 내용은 남기지 않는다 — 건물 하나를 찾자고 전 파일을 들고 있지 않는다."""
    where: dict[str, Path] = {}
    for path, _ in files:
        data = json.loads(path.read_text(encoding="utf-8"))
        lots = data.get("lots") or {}
        for building_id, pnu in (data.get("buildings") or {}).items():
            if building_id not in where and pnu and lots.get(pnu):
                where[building_id] = path
    return where


def get_history(building_id: str) -> tuple[list[dict], str, int | None]:
    """(history, history_source, lot_buildings) 반환.

    lot_buildings 는 같은 지번을 공유하는 동 수. 이력이 없으면 None.
    """
    if not building_id:
        return [], "none", None

    files = tuple((p, p.stat().st_mtime) for p in _GOLD_DIR.glob("*/building_history.json"))
    path = _where(files).get(building_id)
    if path is None:
        return [], "none", None
    hit = _load_history(path)
    pnu = hit["data"]["buildings"][building_id]
    n = hit["lot_counts"].get(pnu, 1)
    return hit["data"]["lots"][pnu], ("localdata" if n <= 1 else "localdata_lot"), n
