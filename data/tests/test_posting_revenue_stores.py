"""점포당 월매출(`platform_posting_revenue.json`) — 매출을 나누는 점포 수에 가맹점이 들어가는가(2026-12-27).

상권분석 점포 자료의 `STOR_CO` 는 **가맹점을 뺀** 수이고 추정매출은 가맹점 매출까지 합친 값이다. `STOR_CO` 로 나누면
가맹점이 많은 업종일수록 한 가게 매출이 부푼다(고치기 전 치킨 2.8배 · 패스트푸드 2.1배).
"""
from __future__ import annotations

import json

import pytest

from data.pipelines import build_posting_revenue as b

CHICKEN = "CS100007"


def _stor(trdar: str, own: int, franchise: int) -> dict:
    return {"STDR_YYQU_CD": "20262", "TRDAR_CD": trdar, "SVC_INDUTY_CD": CHICKEN,
            "STOR_CO": own, "FRC_STOR_CO": franchise, "SIMILR_INDUTY_STOR_CO": own + franchise}


def _selng(trdar: str, stores: int, manwon_per_month: int) -> dict:
    """가게 `stores` 곳이 한 달에 `manwon_per_month` 만원씩 석 달 판 매출(원)."""
    return {"STDR_YYQU_CD": "20262", "TRDAR_CD": trdar, "SVC_INDUTY_CD": CHICKEN,
            "THSMON_SELNG_AMT": stores * manwon_per_month * 3 * 10000}


@pytest.fixture
def per_store(monkeypatch):
    def run(cells: dict[str, tuple[int, int]]) -> dict[str, tuple[float, float]]:
        raw = {"stor": [_stor(t, own, frc) for t, (own, frc) in cells.items()],
               "selng": [_selng(t, own + frc, 1000) for t, (own, frc) in cells.items()]}
        monkeypatch.setattr(b, "_latest", raw.__getitem__)
        _, rows = b._per_store_rows("20262")
        return {trdar: (round(v, 6), n) for trdar, _, v, n in rows}
    return run


def test_franchise_stores_are_counted(per_store):
    """한 달 1,000만원씩 파는 20곳 — 가맹점이 몇 곳이든 한 가게 매출은 1,000만원이다."""
    cells = {"none": (20, 0), "mostly": (5, 15), "all": (0, 20)}
    assert per_store(cells) == {t: (1000.0, 20.0) for t in cells}


def test_minimum_sample_counts_every_store(per_store):
    """점포 5곳 기준도 가맹점까지 센 수로 본다."""
    assert set(per_store({"five": (4, 1), "four": (2, 2)})) == {"five"}


def test_shipped_file_was_built_with_the_same_store_count():
    """식만 고치고 산출물을 다시 만들지 않으면 서빙은 옛 값을 낸다."""
    assert json.loads(b._OUT.read_text(encoding="utf-8"))["store_field"] == b._STORE_FIELD
