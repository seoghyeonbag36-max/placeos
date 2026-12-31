"""상권의 빈 층을 한 번에 점검한 답(`GET /commercial-districts/{id}/use-checks`)이 층 하나를 물은 답과 같은가(2026-12-26).

목록이 「내 조건에 맞음」이라 한 층을 건물 3단계가 다른 잣대로 뒤집던 것을 고친 자리다. 두 답이 갈리면 여기서 걸린다.
"""
from __future__ import annotations

from collections import Counter

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import building_ledger_live, district_match, districts, floor_vacancy, hub_outlines, rent_layer, use_check

HUB = "seoulsup"
SEOUL = [p["id"] for p in districts.PAGES if hub_outlines.type_of(p["id"])["type_code"]]


@pytest.fixture()
def client(monkeypatch):
    def no_live(pnu):
        raise AssertionError(f"빈 층은 실시간 대장을 부르지 않는다: {pnu}")
    monkeypatch.setattr(building_ledger_live, "ledger", no_live)
    return TestClient(app)


def one(client, district: str, unit: dict, industry: str, **ask) -> dict:
    r = client.get(f"/api/v1/buildings/{unit['building_id']}/use-check",
                   params={"district": district, "floor": unit["floor"], "industry": industry, "area_m2": unit["area_m2"], "purps": unit["purps"], **ask})
    assert r.status_code == 200, r.text
    j = r.json()
    return {"status": j["regulation_status"], "asks": sum(c["status"] == "check" for c in j["checks"])}


def test_list_and_detail_agree_on_every_matching_floor(client):
    """보고서가 센 조건(커피 · 1층 · 10~20평 · 월 500만원까지)에 맞는 서울 빈 층 전부에서 목록의 답 = 자리 상세의 답."""
    ask, seen = {"item": "cafe-coffee", "use_m2": 66}, 0
    for slug in SEOUL:
        listed = (rent_layer.rent_heatmap(slug) or {}).get("listings", [])   # 임대 표본이 없는 거점(hakdong · ssangmun)은 월세 목록이 없다(None) — 이웃 값을 빌리지 않는다. 모르는 임대료는 500만 이하로 세지 않는다
        rent = {x["id"]: x["monthly_rent"] for x in listed}
        spots = [u for u in floor_vacancy.load(slug)["units"] if u["floor"] == 1 and 10 <= u["area"] <= 20 and rent.get(u["id"], 9e9) <= 500]
        bulk = {u["id"]: u["answers"]["cafe"] for u in client.get(f"/api/v1/commercial-districts/{slug}/use-checks", params={"industry": "cafe", **ask}).json()["units"]}
        for u in spots:
            assert bulk[u["id"]] == one(client, slug, u, "cafe", **ask), (slug, u["id"])
        seen += len(spots)
    assert seen > 300        # 조건에 맞는 층이 사라지면 이 시험이 조용히 빈다


def test_building_answers_every_industry_like_the_single_check(client):
    units = floor_vacancy.load(HUB)["units"][:6]
    for u in units:
        rows = client.get(f"/api/v1/commercial-districts/{HUB}/use-checks", params={"building_id": u["building_id"], "item": "cafe-coffee", "use_m2": 66}).json()
        mine = next(r for r in rows["units"] if r["id"] == u["id"])
        assert list(rows["industries"]) == list(use_check.INDUSTRY_ACTS) and set(mine["answers"]) == set(use_check.INDUSTRY_ACTS)
        assert {r["building_id"] for r in rows["units"]} == {u["building_id"]}
        assert (mine["area_m2"], mine["purps"]) == (u["area_m2"], u["purps"])       # 3단계가 층 하나를 다시 물을 때 이 둘을 그대로 보낸다
        for key, got in mine["answers"].items():
            assert got == one(client, HUB, u, key, use_m2=66, **({"item": "cafe-coffee"} if key == "cafe" else {})), key


def test_matched_districts_count_uses_the_same_way(client):
    """맞춤 상권의 줄 · 비교표가 세는 갈래(`/founder/spots`)와 그 상권 목록의 답이 층 수까지 같다. 업종을 안 주면 갈래가 없다."""
    assert {g[5] for d in client.get("/api/v1/founder/spots").json()["districts"].values() for g in d["floors"]} == {None}
    for ask in ({"industry": "cafe", "item": "cafe-coffee"}, {"industry": "fitness", "item": "fitness-karaoke"}, {"industry": "fitness"},
                {"industry": "convenience", "item": "convenience-store"}):
        r = client.get("/api/v1/founder/spots", params=ask)
        assert len(r.content) < 260_000
        for slug in SEOUL[::9]:
            table = Counter((use, sure, m2) for *_, sure, areas, use in r.json()["districts"][slug]["floors"] for m2 in areas)
            rows = client.get(f"/api/v1/commercial-districts/{slug}/use-checks", params=ask).json()["units"]
            assert table == Counter((u["answers"][ask["industry"]]["status"], u["certainty"] == "confirmed", u["area_m2"]) for u in rows), (slug, ask)
    for bad in ({"industry": "space"}, {"industry": "bar", "item": "cafe-coffee"}, {"item": "cafe-coffee"}):
        assert client.get("/api/v1/founder/spots", params=bad).status_code == 400, bad


def test_items_outside_the_list_answer_like_their_industry():
    """맞춤 상권의 표는 `ITEM_KEYS` 밖의 품목을 업종의 답으로 센다. 품목으로 가르는 규칙을 더하고 그 목록에 안 넣으면 여기서 걸린다."""
    others = [(i["industry"], key) for key, i in district_match._catalog().items() if key not in use_check.ITEM_KEYS]
    assert len(others) > 30
    for slug in SEOUL[::20]:
        base = {industry: use_check.answers(slug, industry=industry) for industry in {industry for industry, _ in others}}
        for industry, key in others:
            assert use_check.answers(slug, industry=industry, item=key) == base[industry], (slug, key)


def test_vacant_floor_uses_the_collected_code_and_says_when():
    u = next(u for u in floor_vacancy.load(HUB)["units"] if u["purps"])
    parts, basis = use_check.vacant_parts(u["pnu"], u["floor"], u["purps"])
    assert parts[0]["purps"] == u["purps"] and use_check.ho_of(parts[0]["code"]) and basis.endswith("수집")
    assert use_check.vacant_parts(u["pnu"], u["floor"], "다른 용도") is None      # 자리의 용도와 다르면 실시간 대장으로 간다
    assert use_check.vacant_parts(u["pnu"], 99, u["purps"]) is None
    assert use_check.vacant_parts("9" * 19, 1, "소매점") is None


def test_missing_table_falls_back_and_is_not_remembered(monkeypatch, tmp_path):
    use_check.clear_cache()
    monkeypatch.setattr(use_check, "_INPUTS", tmp_path / "page_use_check_inputs.json")
    u = floor_vacancy.load(HUB)["units"][0]
    assert use_check.vacant_parts(u["pnu"], u["floor"], u["purps"]) is None
    monkeypatch.undo()
    assert use_check.vacant_parts(u["pnu"], u["floor"], u["purps"]) is not None


def test_rejects_unknown_inputs(client):
    base = f"/api/v1/commercial-districts/{HUB}/use-checks"
    assert client.get(base).status_code == 422                                              # 상권 전체 × 12업종은 받지 않는다
    assert client.get(base, params={"industry": "spaceship"}).status_code == 400
    assert client.get(base, params={"industry": "cafe", "item": "bar-beer"}).status_code == 400
    assert client.get(base, params={"building_id": "x", "item": "nope"}).status_code == 400
    assert client.get(base, params={"building_id": "x"}).json()["units"] == []
    assert client.get("/api/v1/commercial-districts/nowhere/use-checks", params={"industry": "cafe"}).status_code == 404
