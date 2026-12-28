"""서버 메모리 상한 — 거점별 캐시가 거점 수만큼 쌓이지 않는다(2026-12-27 · Cloud Run 1GiB 초과).

근거와 측정값: docs/finding-cloud-run-memory-2026-12-27.md
"""
from __future__ import annotations

import json
import os
import time

from app.services import building_history, building_vacancy, districts, industry_recommend


def _slugs(pattern: str, count: int) -> list[str]:
    found = sorted(p.parent.name for p in building_vacancy._GOLD_DIR.glob(f"*/{pattern}"))
    assert len(found) >= count, f"{pattern} 가 {len(found)}곳뿐이다"
    return found[:count]


def test_master_cache_holds_only_recent_districts():
    for slug in _slugs("page_building_master.geojson", building_vacancy._LRU + 5):
        assert building_vacancy.building_vacancy_geojson(slug)["features"]
    assert building_vacancy._read_gold.cache_info().currsize <= building_vacancy._LRU
    assert building_vacancy._enrich.cache_info().currsize <= building_vacancy._LRU


def test_second_district_list_reads_no_master(monkeypatch):
    """상권 목록은 가동 확인이 몇십 초마다 부른다 — 부를 때마다 마스터를 다시 읽으면 상한이 곧 느림이 된다."""
    first = districts.list_summaries()

    def refuse(path, mtime):
        raise AssertionError(f"마스터를 다시 읽었다: {path}")

    monkeypatch.setattr(building_vacancy, "_read_gold", refuse)
    assert districts.list_summaries() == first


def test_history_keeps_only_recent_files_and_answers_from_the_first_one():
    building_history._read.cache_clear()
    for slug in _slugs("building_history.json", building_history._LRU + 5):
        path = building_history._GOLD_DIR / slug / "building_history.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        building_id, pnu = next((b, p) for b, p in data["buildings"].items() if data["lots"].get(p))
        rows, source, lot_buildings = building_history.get_history(building_id)
        assert rows and source in ("localdata", "localdata_lot") and lot_buildings >= 1
    assert building_history._read.cache_info().currsize <= building_history._LRU


def test_unknown_building_opens_no_history_file():
    building_history.get_history("nope")                      # 색인을 세운다
    before = building_history._read.cache_info().misses
    assert building_history.get_history("9999999999999999999-1") == ([], "none", None)
    assert building_history._read.cache_info().misses == before


def test_recommend_file_is_read_again_only_when_it_changes(tmp_path, monkeypatch):
    path = tmp_path / "platform_industry_recommend.json"
    path.write_text(json.dumps({"districts": {}, "model": "a"}), encoding="utf-8")
    monkeypatch.setattr(industry_recommend, "_RECOMMEND_JSON", path)
    first = industry_recommend._load()

    real = time.monotonic
    monkeypatch.setattr(time, "monotonic", lambda: real() + 10_000)   # 시간이 지나도 다시 읽지 않는다
    assert industry_recommend._load() is first

    path.write_text(json.dumps({"districts": {}, "model": "b"}), encoding="utf-8")
    stamp = path.stat().st_mtime + 5
    os.utime(path, (stamp, stamp))
    assert industry_recommend._load()["model"] == "b"
