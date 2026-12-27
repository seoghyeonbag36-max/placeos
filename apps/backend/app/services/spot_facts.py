"""빈 층 지번의 자리 정보 — `gold/page_spot_facts.json` 한 벌(2026-12-24 · 만드는 쪽 `data/pipelines/build_spot_facts.py`).

대로변인가 · 승강기가 있나 · 연면적 · 담배소매인까지 거리 · 같은 건물의 유해업소 · 폐업 이력. 서울 빈 층이 있는 지번만 있다.
파일이나 지번이 없으면 None 이다 — 「없음」이 아니라 「모름」이고, 읽는 쪽은 그렇게 적는다.
"""
from __future__ import annotations

import json
from pathlib import Path

_FILE = Path(__file__).resolve().parents[4] / "data" / "gold" / "page_spot_facts.json"
_cache: dict = {}


def load() -> dict:
    """파일 통째로(mtime 캐시 — `floor_vacancy.load` 와 같은 방식). 없거나 깨졌으면 빈 dict."""
    try:
        mtime = _FILE.stat().st_mtime
        if _cache.get("mtime") != mtime:
            _cache.update(data=json.loads(_FILE.read_text(encoding="utf-8")), mtime=mtime)
    except (OSError, ValueError):
        return {}
    return _cache["data"]


def lot(pnu: str | None, doc: dict | None = None) -> dict | None:
    """그 지번의 자리 정보. 칸의 뜻은 `build_spot_facts` 머리말에 있다.

    여러 지번을 볼 때는 `load()` 를 한 번만 불러 `doc` 으로 넘긴다 — 지번마다 파일 시각을 다시 보면 목록 하나에 0.1초가 든다."""
    doc = load() if doc is None else doc
    row = (doc.get("lots") or {}).get(pnu)
    return dict(zip(doc["fields"], row)) if row else None


def closures(pnu: str, key: str | None = None) -> dict | None:
    """그 지번에서 닫은 가게 — `key`(품목 또는 업종)의 묶음은 줄마다, 나머지는 수만. `key` 를 비우면 업종을 가리지 않고 전부. 지번이 없으면 None.

    `kinds` 가 비면 이 업종의 폐업 자료가 없는 것이다. 「폐업 없음」이 아니다."""
    doc = load()
    here = lot(pnu, doc)
    if here is None:
        return None
    kinds = doc["answers"].get(key, []) if key else list(doc["kinds"])
    day = lambda d: f"{d[:4]}-{d[4:6]}-{d[6:]}"
    rows = [{"closed": day(end), "opened": day(start), "floors": floors, "business": business, "name": name}
            for end, start, kind, floors, business, name in here["closed"] if not key or kind in kinds]
    return {"as_of": doc["as_of"]["licences"], "years": doc["years"], "kinds": [doc["kinds"][k] for k in kinds], "rows": rows,
            "others": len(here["closed"]) - len(rows)}
