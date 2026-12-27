"""창업 품목 표(`config/founder_items`)와 그 집계 Gold(`platform_founder_items.json`)의 정합."""
from __future__ import annotations

import gzip
import json
from collections import Counter

from data.collectors.common import GOLD
from data.config.founder_items import ITEMS
from data.config.hub_types import HUB_TYPES
from data.config.store_industries import INDUSTRY_LABELS, industry_of
from data.pipelines import build_founder_items
from data.pipelines.build_founder_items import OUT, build

CODES = [code for item in ITEMS for code in item["codes"]]


def test_every_industry_has_items_to_choose():
    per = Counter(item["industry"] for item in ITEMS)
    assert set(per) == set(INDUSTRY_LABELS)
    assert min(per.values()) >= 3           # 하나 · 둘뿐이면 물을 까닭이 없다


def test_a_store_is_counted_under_one_item_only():
    assert len({item["key"] for item in ITEMS}) == len(ITEMS)
    assert [c for c, n in Counter(CODES).items() if n > 1] == []
    # 집계는 코드 앞부분이 같은지로 센다 — 한 코드가 다른 코드의 앞부분이면 두 품목에 걸린다
    assert [(a, b) for a in CODES for b in CODES if a != b and b.startswith(a)] == []


def test_items_agree_with_the_industry_table_other_screens_use():
    """주변 가게(`nearby_stores`)가 카페로 세는 가게를 여기서 음식점으로 세면 화면끼리 숫자가 어긋난다."""
    clash = [(item["key"], c, industry_of(c)) for item in ITEMS for c in item["codes"] if industry_of(c) not in (None, item["industry"])]
    assert clash == []


def test_gold_matches_the_stores_it_was_counted_from():
    """상가정보를 새로 받으면(`stores_lite`) 품목 집계도 다시 만들어야 한다: python -m data.pipelines.build_founder_items"""
    shipped = json.loads((GOLD / OUT.name).read_text(encoding="utf-8"))
    assert shipped == build()
    assert set(shipped["hubs"]) == set(HUB_TYPES)
    assert [k for k, v in shipped["items"].items() if not v["stores"]] == []    # 없는 코드를 적으면 0 으로 드러난다


def test_a_store_in_overlapping_districts_is_counted_once_in_the_total(tmp_path, monkeypatch):
    """강남 · 테헤란로처럼 구역이 겹치면 같은 가게가 두 상권에 실린다 — 상권별로는 각각 세고, 합계는 한 번만 센다."""
    shared, other = ["겹친 카페", None, "I212", "I21201", 37.5, 127.0, 1, "1"], ["다른 카페", None, "I212", "I21201", 37.5, 127.0, 2, "1"]
    fields = ["name", "brand", "mcls", "scls", "lat", "lng", "floor", "lno"]
    for slug, rows in (("a", [shared, other]), ("b", [shared])):
        (tmp_path / slug).mkdir()
        with gzip.open(tmp_path / slug / "stores_lite.json.gz", "wt", encoding="utf-8") as fh:
            json.dump({"fields": fields, "rows": rows, "n": len(rows), "as_of": "2026-08-30"}, fh)
    monkeypatch.setattr(build_founder_items, "GOLD", tmp_path)
    monkeypatch.setattr(build_founder_items, "HUB_TYPES", {"a": "T1", "b": "T1"})
    doc = build()
    assert [doc["hubs"][s]["items"]["cafe-coffee"] for s in ("a", "b")] == [2, 1]
    assert doc["items"]["cafe-coffee"] == {"stores": 2, "floors": {"first": 1, "upper": 1, "basement": 0, "unknown": 0}}
