"""빈 층 지번의 자리 정보 Gold(`page_spot_facts.json`) — 창업자 경로의 자리 조건 · 자리 상세의 폐업 이력과 법적 제한(2026-12-24)."""
from __future__ import annotations

import json

import pytest

from data.collectors.common import GOLD
from data.config.founder_items import ITEMS
from data.config.hub_types import HUB_TYPES
from data.pipelines.build_spot_facts import FIELDS, HARMFUL, KINDS, OUT, building_of, floors_in, kind_of, one_store, read_titles


@pytest.mark.parametrize(("address", "floors"), [
    ("서울특별시 강남구 언주로 720 (논현동,지상1,2층)", [1, 2]),
    ("서울특별시 종로구 대명길 40, 3층 (명륜4가)", [3]),           # 40 은 건물 번호다
    ("서울특별시 종로구 동숭동 1-5, 3층", [3]),
    ("서울특별시 종로구 대학로8가길 2, 1층", [1]),                 # 2층으로 읽으면 다른 층의 폐업이 「이 층」이 된다
    ("서울특별시 중구 퇴계로 지하 100 (명동, 지하1층)", [-1]),
    ("서울특별시 마포구 와우산로 5 가동 2층", [2]),
    ("서울특별시 중구 명동2가 3-1 1~3층", [1, 2, 3]),
    ("서울특별시 강남구 역삼동 823-1 지하1층,1층", [-1, 1]),
    ("서울특별시 강남구 역삼동 823-1 풍림빌딩 301호", []),          # 호수로 층을 짐작하지 않는다
])
def test_floor_is_read_only_where_the_address_says_so(address, floors):
    assert floors_in(address) == floors


def test_floor_falls_back_to_the_other_address():
    assert floors_in("서울특별시 종로구 대명길 40", "서울특별시 종로구 명륜4가 40 2층") == [2]


def test_business_type_wins_over_the_licence_service():
    assert kind_of("일반음식점", "호프/통닭") == "bar" and kind_of("일반음식점", "까페") == "cafe"
    assert kind_of("노래연습장업", "") == "karaoke" and kind_of("약국", "") == "pharmacy"
    assert kind_of("즉석판매제조가공업", "즉석판매제조가공업") is None and kind_of("숙박업", "") is None     # 어느 품목인지 · 닫은 곳인지 알 수 없다
    assert {kind_of(s, b) for s, b in (("휴게음식점", "편의점"), ("안전상비의약품판매", ""))} == {"convenience"}


def test_one_convenience_store_with_two_licences_is_counted_once():
    food, medicine = ["20200101", "20150101", "convenience", [], "편의점", "가"], ["20190601", "20160101", "convenience", [1], "", "가"]
    assert one_store([food, medicine]) == [["20200101", "20150101", "convenience", [1], "편의점", "가"]]
    assert one_store([food, [None, "20160101", "convenience", [], "", "가"]])[0][0] is None          # 하나라도 영업 중이면 닫은 것이 아니다
    assert len(one_store([food, ["20240101", "20210101", "convenience", [], "편의점", "나"]])) == 2      # 겹치지 않으면 다른 가게다


def test_building_facts_are_unknown_when_a_lot_has_several_buildings():
    one = {"mainAtchGbCdNm": "주건축물", "rideUseElvtCnt": 1, "totArea": 1507.34}
    shed = {"mainAtchGbCdNm": "부속건축물", "rideUseElvtCnt": 0, "totArea": 20}
    other = {"mainAtchGbCdNm": "주건축물", "rideUseElvtCnt": 0, "totArea": 300}
    assert building_of([one, shed]) == (True, 1507)
    assert building_of([one, other]) == (None, None)
    assert building_of([other, {**other, "totArea": 900}]) == (False, None)


@pytest.mark.parametrize("newline", ["\n", "\r\n"])
def test_titles_are_read_without_loading_the_unit_rows(tmp_path, newline):
    lot = {"sigunguCd": "11680", "bjdongCd": "10700", "platGbCd": "0", "bun": "0511", "ji": "0001"}
    doc = {"1168010700105110001": {"expos": [{"title": "가"}], "title": [{**lot, "totArea": 10}]},
           "1168010700105120000": {"expos": [], "title": []},
           "1168010700105130000": {"expos": [], "title": [{**lot, "bun": "0513", "ji": "0000", "totArea": 20}]}}
    path = tmp_path / "bldg_ledger_raw.json"
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8", newline=newline)
    assert {p: [r["totArea"] for r in rows] for p, rows in read_titles(path, set(doc)).items()} == {
        "1168010700105110001": [10], "1168010700105130000": [20]}
    assert set(read_titles(path, {"1168010700105130000"})) == {"1168010700105130000"}


def test_shipped_file_covers_the_vacant_floors_it_is_read_for():
    """빈 층을 다시 만들면(`build_vacant_floor_units`) 이것도 다시 만든다: python -m data.pipelines.build_spot_facts"""
    doc = json.loads(OUT.read_text(encoding="utf-8"))
    lots = {u["pnu"] for slug in HUB_TYPES
            for u in json.loads((GOLD / slug / "vacant_floor_units.json").read_text(encoding="utf-8"))["units"]}
    assert len(lots & set(doc["lots"])) >= 0.95 * len(lots)
    rows = [dict(zip(doc["fields"], row, strict=True)) for row in doc["lots"].values()]
    assert doc["fields"] == FIELDS
    for key in ("big_road", "elevator"):
        assert {r[key] for r in rows} <= {True, False, None}
        assert sum(r[key] is None for r in rows) < 0.02 * len(rows), key
        assert 0.1 < sum(bool(r[key]) for r in rows) / len(rows) < 0.6, key         # 한쪽으로 다 쏠리면 읽는 칸이 바뀐 것이다
    assert all(r["tobacco_m"] >= 0 for r in rows)
    assert {key for r in rows for key, _ in r["harmful"]} <= set(HARMFUL)


def test_shipped_closures_are_dated_and_inside_the_window():
    doc = json.loads(OUT.read_text(encoding="utf-8"))
    # 인허가 수집일은 거점마다 다르다(licences 는 가장 이른 날 2026-10-11, 새로 받은 거점은 12-30). 창은 가장 이른 인허가 날에서
    # YEARS 년 전 ~ 가장 늦은 대장 날 — 닫은 날은 자기 거점의 수집일 안에 있다. 한쪽 끝을 min 으로만 자르면 최신 거점의 폐업이 빠진다.
    last = max(doc["as_of"]["ledger"]).replace("-", "")
    first = str(int(doc["as_of"]["licences"][:4]) - doc["years"]) + doc["as_of"]["licences"][4:].replace("-", "")
    closed = [c for row in doc["lots"].values() for c in row[FIELDS.index("closed")]]
    assert closed and all(first <= end <= last and start <= end for end, start, *_ in closed)
    assert {kind for _, _, kind, *_ in closed} == set(KINDS)                         # 비는 묶음이 있으면 업종 이름이 바뀐 것이다


def test_items_without_closure_data_are_not_answered():
    """옷 · 학원 · 숙박처럼 자료가 없는 품목은 `answers` 에 없다 — 화면이 「폐업 없음」이 아니라 「자료 없음」이라고 적는다."""
    doc = json.loads(OUT.read_text(encoding="utf-8"))
    items = {i["key"]: i["industry"] for i in ITEMS}
    assert set(doc["answers"]) <= set(items) | set(items.values())
    assert {k for kinds in doc["answers"].values() for k in kinds} == set(KINDS) == set(doc["kinds"])
    for key in ("fashion", "fashion-clothes", "education", "education-academic", "lodging-motel", "culture-book", "pharmacy-health", "beauty-body"):
        assert key not in doc["answers"], key
    assert doc["answers"]["restaurant-chicken"] == ["restaurant"] and doc["answers"]["pharmacy-drug"] == ["pharmacy"]
    assert set(doc["big_road_share"]) == set(items) and all(0 <= a <= b and b for a, b in doc["big_road_share"].values())
