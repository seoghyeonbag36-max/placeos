"""한 상권의 빈 자리 수는 어느 화면에서나 같다(2026-12-26).

서울숲의 빈 자리가 Platform 목록에서 116(호실), 상권 소개에서 125(층), 업종 추천 칸에서 12(건물)로 보이던 것을 「빈 층」 하나로 맞췄다.
화면이 읽는 응답마다 서울 81곳의 수를 견준다. 하나라도 갈리면 여기서 걸린다.
"""
from __future__ import annotations

from collections import Counter

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import districts, floor_vacancy, founder_spots, hub_outlines

V1 = "/api/v1"
client = TestClient(app)
SEOUL = [p["id"] for p in districts.PAGES if hub_outlines.type_of(p["id"])["type_code"]]


@pytest.fixture(scope="module")
def listed() -> dict[str, dict]:
    return {d["id"]: d["vacant_floors"] for d in client.get(f"{V1}/commercial-districts").json()}


def test_every_screen_counts_the_same_vacant_floors(listed):
    """상권 목록 · 상권 소개와 비교 · 빈 자리 목록 · 업종 점검 · 월세 · 찾는 자리 표 — 확정과 추정이 모두 같다."""
    spots, total = founder_spots.table()["districts"], Counter()
    for slug in SEOUL:
        base = f"{V1}/commercial-districts/{slug}"
        page = client.get(f"{base}/floor-vacancies", params={"limit": 1}).json()
        want = listed[slug]
        assert page["counts_all"] | want == page["counts_all"], slug
        assert page["counts_all"]["units"] == page["total"] == sum(want.values()), slug
        rent = client.get(f"{V1}/heatmap/rent", params={"district": slug}).json().get("listings")   # 임대 표본이 없는 거점(hakdong · ssangmun)은 월세 목록이 없다(None) — 이웃 값을 빌리지 않는다.
        for name, rows in {
            "업종 점검": client.get(f"{base}/use-checks", params={"industry": "cafe"}).json()["units"],
            **({"월세": rent} if rent is not None else {}),
        }.items():
            seen = Counter(r["certainty"] for r in rows)
            assert {k: seen[k] for k in want} == want, (slug, name)
        sure, guess = (sum(len(areas) for *_, ok, areas, _ in spots[slug]["floors"] if ok is flag) for flag in (True, False))
        assert {"confirmed": sure, "probable": guess} == want, slug
        total.update(want)
    assert len(SEOUL) == 96 and total["confirmed"] > 10_000 and total["probable"] > 1_000


def test_the_count_is_floors_not_rooms(listed):
    """공실률의 분자(빈 호실)와 다른 수다 — 둘을 같은 칸에 적지 않는다."""
    rows = {d["id"]: d for d in client.get(f"{V1}/commercial-districts").json()}
    assert sum(sum(listed[s].values()) != rows[s]["vacant_units"] for s in SEOUL) > 70


def test_a_district_without_the_floor_file_has_no_count(monkeypatch, tmp_path):
    """층 자료가 없으면 0 이 아니라 None. 나중에 생기면 다음 요청에 선다."""
    floor_vacancy.clear_cache()
    monkeypatch.setattr(floor_vacancy, "path", lambda slug: tmp_path / f"{slug}.json")
    assert floor_vacancy.counts("seoulsup") is None
    (tmp_path / "seoulsup.json").write_text('{"counts": {"units": 3, "confirmed": 2, "probable": 1, "buildings": 2}, "units": []}', encoding="utf-8")
    assert floor_vacancy.counts("seoulsup") == {"confirmed": 2, "probable": 1}
    (tmp_path / "broken.json").write_text("{", encoding="utf-8")
    assert floor_vacancy.counts("broken") is None
    floor_vacancy.clear_cache()
