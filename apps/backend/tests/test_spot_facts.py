"""자리 조건 · 폐업 이력이 읽는 지번 자료(services/spot_facts · founder_spots · 2026-12-24) — 모르는 것을 「없음」으로 바꾸지 않는다."""
from __future__ import annotations

from collections import Counter

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import floor_vacancy, founder_spots, rent_layer, spot_facts

API = TestClient(app)
PNU = "1111011111111110001"
DOC = {"as_of": {"licences": "2026-10-11", "stores": ["2026-08-30", "2026-10-09"]}, "years": 10,
       "kinds": {"cafe": "카페·빵집", "bar": "술집", "pc": "PC방", "gym": "헬스장"},
       "answers": {"cafe": ["cafe"], "cafe-coffee": ["cafe"], "fitness": ["pc", "gym"], "fitness-pc": ["pc"]},
       "big_road_share": {"cafe-coffee": [34, 100]},
       "fields": ["big_road", "elevator", "area_m2", "tobacco_m", "harmful", "closed"],
       "lots": {PNU: [True, None, 900, 40, [], [
           ["20250301", "20230105", "cafe", [1], "커피숍", "가나 커피"], ["20240101", "20200101", "bar", [2], "호프/통닭", "호프"],
           ["20190612", "20120101", "cafe", [], "", "옛 카페"]]]}}


@pytest.fixture
def doc(monkeypatch):
    monkeypatch.setattr(spot_facts, "load", lambda: DOC)


def closures(**params):
    return API.get(f"/api/v1/buildings/{PNU}-1/closures", params=params)


def test_closures_show_my_kind_and_only_count_the_rest(doc):
    j = closures(industry="cafe", item="cafe-coffee").json()
    assert j["kinds"] == ["카페·빵집"] and j["others"] == 1 and j["years"] == 10 and j["as_of"] == "2026-10-11"
    assert [(r["closed"], r["opened"], r["floors"], r["name"]) for r in j["rows"]] == [
        ("2025-03-01", "2023-01-05", [1], "가나 커피"), ("2019-06-12", "2012-01-01", [], "옛 카페")]      # 층을 모르면 빈 목록이다


def test_closures_without_an_industry_give_every_shop(doc):
    """Page 2단계 「이 지번에서 문을 닫은 기록」 — 업종을 가리지 않는다. 「직전」이라는 말은 이 기록에만 쓸 수 있다(2026-12-26)."""
    j = closures().json()
    assert [(r["closed"], r["business"]) for r in j["rows"]] == [("2025-03-01", "커피숍"), ("2024-01-01", "호프/통닭"), ("2019-06-12", "")]
    assert j["others"] == 0 and len(j["kinds"]) == 4
    assert closures(item="cafe-coffee").status_code == 400                                 # 품목은 업종과 함께만 묻는다


def test_closures_say_so_when_there_is_no_data(doc):
    """폐업 자료가 없는 업종은 `kinds` 가 빈다 — 화면이 「폐업 없음」이 아니라 「자료 없음」이라고 적는다. 지번이 없으면 404 다."""
    j = closures(industry="fashion", item="fashion-clothes").json()
    assert j["kinds"] == [] and j["rows"] == [] and j["others"] == 3
    assert closures(industry="fitness", item="fitness-studio").json()["kinds"] == []         # 업종 자료로 대신 답하지 않는다
    assert closures(industry="fitness").json()["kinds"] == ["PC방", "헬스장"]                  # 품목을 모르면 업종으로 본다
    assert API.get("/api/v1/buildings/9999999999999999999-1/closures", params={"industry": "cafe"}).status_code == 404
    assert closures(industry="cafe", item="bar-beer").status_code == closures(industry="spaceship").status_code == 400


def test_vacant_floors_carry_road_and_elevator(doc, monkeypatch):
    unit = {"id": "vfu-1", "n": "가", "lat": 37.5, "lng": 127.0, "floor": 2, "floor_label": "2F", "certainty": "confirmed", "area": 30, "area_m2": 99.0}
    monkeypatch.setattr(floor_vacancy, "load", lambda d: {"units": [{**unit, "pnu": PNU}, {**unit, "id": "vfu-2", "pnu": "x"}]})
    known, unknown = API.get("/api/v1/commercial-districts/garosugil/floor-vacancies").json()["units"]
    assert known["big_road"] is True and known["elevator"] is None
    assert unknown["big_road"] is None and unknown["elevator"] is None


def test_everything_steps_back_to_unknown_without_the_file(monkeypatch, tmp_path):
    monkeypatch.setattr(spot_facts, "_FILE", tmp_path / "none.json")
    assert spot_facts.load() == {} and spot_facts.lot(PNU) is None
    assert closures(industry="cafe").status_code == 404
    assert all(i["big_road_share"] is None for i in API.get("/api/v1/founder/items").json()["items"])
    assert all(u["big_road"] is None for u in API.get("/api/v1/commercial-districts/garosugil/floor-vacancies").json()["units"])


def test_items_say_how_many_stores_stand_on_a_big_road():
    share = {i["key"]: i["big_road_share"] for i in API.get("/api/v1/founder/items").json()["items"]}
    assert all(0 < v < 1 for v in share.values())
    assert share["clinic-dental"] > share["restaurant-korean"] > 0        # 병 · 의원은 큰길에, 음식점은 안쪽에 많다


def test_spots_give_the_same_floors_and_rents_as_the_district_list():
    """맞춤 상권 줄의 수와 그 상권에 들어가 보는 목록이 한 곳도 어긋나지 않는다 — 화면(`flow/spot.ts`)이 쓰는 식으로 층마다 견준다."""
    r = API.get("/api/v1/founder/spots")
    districts = r.json()["districts"]
    assert len(districts) == 96 and len(r.content) < 200_000                # 압축 없이 나간다 — 커지면 묶는 방식을 바꾼다
    for did, d in districts.items():
        if d["rent"] is None:      # 임대 표본이 없는 거점(hakdong · ssangmun)은 월세 목록이 없다(None) — 이웃 값을 빌리지 않는다.
            continue
        table = Counter((band, sure, max(1, round(d["rent"][band] * m2 / 10)), round(d["rent"][band] * 3.3058 / 10, 1), m2)
                        for band, _, _, sure, areas, _ in d["floors"] for m2 in areas)
        listed = Counter((min(x["floor"], 4), x["certainty"] == "confirmed", x["monthly_rent"], x["rent_per_pyeong"], x["area_m2"])
                         for x in (rent_layer.rent_heatmap(did) or {}).get("listings", []))
        assert table == listed, did
    assert {g[1] for d in districts.values() for g in d["floors"]} >= {True, False}


def test_spots_without_rent_statistics_say_so(monkeypatch):
    monkeypatch.setattr(founder_spots.posting_inputs, "for_district", lambda d: None)
    table = founder_spots._table.__wrapped__(None, None)       # 캐시에 이 결과를 남기지 않는다
    assert all(d["rent"] is None and d["floors"] for d in table["districts"].values())
