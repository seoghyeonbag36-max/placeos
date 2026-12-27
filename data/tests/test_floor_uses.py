"""빈 층의 대장 용도코드 Gold(`page_floor_uses.json`) — 상권 목록 · 건물 3단계 · 자리 상세의 업종 점검이 같이 읽는다(2026-12-26)."""
from __future__ import annotations

import json

from data.collectors.common import GOLD
from data.config.hub_types import HUB_TYPES
from data.pipelines.build_floor_uses import OUT, code_of


def test_code_comes_from_the_widest_row_with_the_same_use():
    rows = [{"flrGbCdNm": "지상", "flrNo": 1, "mainPurpsCdNm": "소매점", "mainPurpsCd": "03001", "area": 20},
            {"flrGbCdNm": "지상", "flrNo": 1, "mainPurpsCdNm": "사무소", "mainPurpsCd": "14204", "area": 300},
            {"flrGbCdNm": "지하", "flrNo": 1, "mainPurpsCdNm": "소매점", "mainPurpsCd": "07999", "area": 900},
            {"flrGbCdNm": "지상", "flrNo": 2, "mainPurpsCdNm": "휴게음식점", "mainPurpsCd": "03002", "area": 30},
            {"flrGbCdNm": "지상", "flrNo": 2, "mainPurpsCdNm": "휴게음식점", "mainPurpsCd": "04002", "area": 90}]
    assert code_of(rows, 1, "소매점") == "03001"          # 더 넓은 사무소 · 지하층을 이 층의 용도로 읽지 않는다
    assert code_of(rows, 2, "휴게음식점") == "04002"      # 이름이 같아도 1종 · 2종이 갈린다 — 넓은 쪽
    assert code_of(rows, 3, "소매점") is None


def test_shipped_file_covers_every_vacant_floor():
    """빈 층을 다시 만들면(`build_vacant_floor_units`) 이것도 다시 만든다: python -m data.pipelines.build_floor_uses

    한 층이라도 빠지면 그 층은 목록에서 「자료 부족」, 자리 상세에서는 실시간 답이 나와 둘이 갈린다."""
    doc = json.loads(OUT.read_text(encoding="utf-8"))
    missing = [(slug, u["id"]) for slug in HUB_TYPES
               for u in json.loads((GOLD / slug / "vacant_floor_units.json").read_text(encoding="utf-8"))["units"]
               if u["purps"].strip() not in [doc["names"][c] for c in (doc["lots"].get(u["pnu"]) or [0, {}])[1].get(str(u["floor"]), [])]]
    assert not missing, missing[:5]
    assert all(len(code) == 5 for code in doc["names"])
