"""Platform 「점포」·「프랜차이즈」 — 가맹점을 넣은 점포 수(2026-12-28).

`trdar_demand.parquet` 의 `stor_co` 는 **가맹점을 뺀** 수이고, `stor_frc_share` 는 가맹 ÷ 가맹 제외다
(가맹 ÷ 전체가 아니다). 그래서 상권 점포 수는 `stor_co × (1 + stor_frc_share)`, 가맹 비율은
`share ÷ (1 + share)` 로 풀어야 한다. 옛 `_fold` 는 두 칸을 그대로 합치고 평균해
「점포 2,074 · 프랜차이즈 8.6%」를 보였다(가로수길 3,343 · 6.8%, 가맹 포함 값은 3,571 · 6.3%).
"""
from __future__ import annotations

import csv

import pytest

from data.pipelines import build_program_demand as b


def _area(stor: float, share: float | None, flpop: float = 1.0) -> dict:
    """TRDAR 상권 한 곳. 매출 칸은 비운다 — 이 테스트는 점포·가맹 칸만 본다."""
    return {"flpop_tot": flpop, "stor_co": stor, "stor_frc_share": share}


def test_stores_include_franchise():
    """가맹 제외 10곳 · 가맹 ÷ 가맹 제외 0.25 → 가맹 포함 12.5곳 · 가맹 20%."""
    m = b._fold([_area(10, 0.25)])
    assert m["stor_co"] == pytest.approx(12.5)
    assert m["frc_share"] == pytest.approx(20.0)


def test_areas_add_up_and_franchise_share_is_flpop_weighted():
    """A 는 12.5곳·가맹 20%(유동 3) · B 는 4곳·가맹 0%(유동 1) → 16.5곳 · 가맹 15%."""
    m = b._fold([_area(10, 0.25, flpop=3.0), _area(4, 0.0, flpop=1.0)])
    assert m["stor_co"] == pytest.approx(16.5)
    assert m["frc_share"] == pytest.approx(15.0)


def test_area_without_stores_leaves_share_alone():
    """점포가 없어 가맹 비율이 결측인 상권은 가중평균에 끼지 않는다(0% 로 세지 않는다)."""
    m = b._fold([_area(0, None, flpop=5.0), _area(10, 0.25)])
    assert m["stor_co"] == pytest.approx(12.5)
    assert m["frc_share"] == pytest.approx(20.0)


def test_shipped_csv_matches_current_fold():
    """출하된 가로수길 CSV 가 지금 코드로 접은 값과 같다 — 원천 파케이가 없으면 건너뛴다."""
    records = b._load()
    if not records:
        pytest.skip("trdar_demand.parquet 또는 pandas 없음")
    want = b._fold([r for r in records if r.get("district_id") == "garosugil"])
    path = b.GOLD / "garosugil" / "program_content_context.csv"
    with path.open(encoding="utf-8-sig", newline="") as f:
        got = {r["key"]: float(r["value"]) for r in csv.DictReader(f) if r["kind"] == "demand"}
    for key in ("stor_co", "frc_share"):
        assert got[key] == pytest.approx(round(want[key], 2), abs=0.01)
