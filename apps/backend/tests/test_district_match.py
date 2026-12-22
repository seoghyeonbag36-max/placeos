"""창업자 조건 → 상권 종류 → 맞춤 상권 — `/founder/items` · `/founder/district-match`(2026-12-22 창업자 경로)."""
import random
from decimal import Decimal
from itertools import combinations

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.schemas.founder import DistrictMatchIn
from app.services import business_fit
from app.services import district_match as dm

client = TestClient(app)
URL = "/api/v1/founder/district-match"
TYPES = [f"T{i}" for i in range(1, 11)]


def _match(**body) -> dict:
    response = client.post(URL, json=body)
    assert response.status_code == 200, response.text
    return response.json()


def _by_id(doc: dict) -> dict[str, dict]:
    return {d["id"]: d for d in doc["districts"]}


# ── 품목 ────────────────────────────────────────────────────────────────────
def test_items_cover_every_industry_and_say_where_the_stores_are():
    doc = client.get("/api/v1/founder/items").json()
    assert doc["n"] == 81
    assert {i["industry"] for i in doc["items"]} == {i["key"] for i in business_fit.INDUSTRIES}
    coffee = next(i for i in doc["items"] if i["key"] == "cafe-coffee")
    assert coffee["stores"] > coffee["floor_known"] > 0         # 층이 안 적힌 가게가 있다 — 몫은 적힌 것만으로 낸다
    for item in doc["items"]:
        assert item["visit"] == ("passing" if item["first_floor_share"] >= 0.75 else "destination")
        in_hubs = sum(h["items"].get(item["key"], 0) for h in dm._counts()["hubs"].values())
        assert item["ranked"] == (in_hubs >= 5 * doc["n"])
        # 구역이 겹친 상권의 같은 가게는 합계에서 한 번만 센다 — 상권별 수를 더한 값을 「서울 상권 81곳에 N곳」이라 말하면 부풀린다
        assert 0 < item["stores"] < in_hubs


def test_unknown_item_is_refused_not_ignored():
    assert client.post(URL, json={"item": "cafe-nothing"}).status_code == 404


@pytest.mark.parametrize("body", [
    {"open_hour": 24}, {"open_hour": "9"}, {"ages": ["70"]}, {"peaks": ["11_14", "14_17", "17_21"]}, {"visit": "maybe"}, {"busy_days": "weekday"},
])
def test_match_rejects_answers_it_cannot_measure(body):
    assert client.post(URL, json=body).status_code == 422


# ── 조건이 없을 때 · 있을 때 ─────────────────────────────────────────────────
def test_without_answers_nothing_is_ranked():
    doc = _match()
    assert doc["conditions"] == []
    assert [t["code"] for t in doc["types"]] == TYPES
    assert all(d["values"] == {} and d["ranks"] == {} for d in doc["districts"])


def test_every_district_sits_in_exactly_one_type():
    doc = _match(ages=["20"], item="cafe-coffee")
    ids = [i for t in doc["types"] for i in t["district_ids"]]
    assert len(ids) == len(set(ids)) == doc["n"] == len(doc["districts"])
    assert sorted(t["code"] for t in doc["types"]) == sorted(TYPES)


def test_order_is_the_plain_average_of_the_ranks_shown():
    """화면에 보이는 등수만으로 순서를 다시 만들 수 있어야 한다 — 숨은 가중치가 없다."""
    doc = _match(ages=["20", "30"], open_hour=11, close_hour=22, peaks=["17_21"], item="cafe-coffee", visit="passing")
    keys = [c["key"] for c in doc["conditions"]]
    assert keys == ["age", "hours", "peak", "item", "density"]
    means = [sum(d["ranks"][k] for k in keys) / len(keys) for d in doc["districts"]]
    assert means == sorted(means)
    # 합친 점수는 내보내지 않는다 — 검증한 값이 아니라 「고른 조건과 닮은 정도」다
    assert not {"score", "fit", "closeness"} & set(doc["districts"][0])


def test_equal_shares_get_the_same_rank():
    """나이 몫을 더하며 생긴 소수 오차(25.15 ↔ 25.150000000000002)가 같은 값의 등수를 가르지 않는다 — 고를 수 있는 나이 묶음 62가지 전부."""
    rows = dm._table()
    for n in range(1, len(dm._AGE_KEY)):
        for ages in combinations(dm._AGE_KEY, n):
            exact = {r["id"]: sum(Decimal(str(r["demand"][dm._AGE_KEY[a]])) for a in ages) for r in rows}
            got = dm.match(DistrictMatchIn(ages=list(ages)))
            assert {d["id"]: d["ranks"]["age"] for d in got["districts"]} == {
                i: 1 + sum(other > v for other in exact.values()) for i, v in exact.items()}, ages


def test_each_value_sits_next_to_the_seoul_average():
    doc = _match(ages=["20"])
    age, rows = doc["conditions"][0], doc["districts"]
    assert age["mean"] == pytest.approx(sum(d["values"]["age"] for d in rows) / len(rows), abs=0.01)
    assert rows[0]["ranks"]["age"] == 1 and rows[0]["values"]["age"] == max(d["values"]["age"] for d in rows)
    assert doc["types"][0]["code"] == "T6"      # 20대가 가장 많은 종류는 대학가다


# ── 조건마다의 뜻 ───────────────────────────────────────────────────────────
def test_hours_split_the_sales_bands_by_time():
    row = {"demand": {"selng_tmzon_00_06": 6, "selng_tmzon_06_11": 10, "selng_tmzon_11_14": 20,
                      "selng_tmzon_14_17": 14, "selng_tmzon_17_21": 40, "selng_tmzon_21_24": 10}}
    assert dm._hours_share(11, 21)(row) == pytest.approx(74)
    assert dm._hours_share(18, 2)(row) == pytest.approx(40 * 3 / 4 + 10 + 6 * 2 / 6)       # 자정을 넘긴다
    assert dm._hours_share(9, 0)(row) == pytest.approx(10 * 2 / 5 + 20 + 14 + 40 + 10)      # 자정에 닫는다


@pytest.mark.parametrize("body", [
    {"ages": ["10", "20", "30", "40", "50", "60"]},     # 누구나
    {"open_hour": 7, "close_hour": 7},                   # 24시간
    {"open_hour": 7},                                    # 닫는 시각을 안 골랐다
])
def test_answers_that_fit_every_district_do_not_rank(body):
    assert _match(**body)["conditions"] == []


def test_labels_say_share_and_estimate():
    """비중을 가게 수로, 추정을 실측으로 읽히게 두지 않는다 — 커피 가게가 가장 많은 상권이 비중으로는 첫째가 아니다(2026-12-22 검토)."""
    doc = _match(open_hour=11, close_hour=22, peaks=["17_21"], item="cafe-coffee")
    assert [c["label"] for c in doc["conditions"]] == ["여는 시간 추정매출", "저녁 추정매출", "커피·음료 가게 비중"]
    assert max(doc["districts"], key=lambda d: d["item_stores"])["ranks"]["item"] > 1
    assert "모든 사업체(사무실 포함)" in doc["note"] and "추정한 값" in doc["note"] and "추정매출" in doc["source"]


def test_low_share_first_is_the_reverse_of_high():
    many, few = _match(item="cafe-coffee"), _match(item="cafe-coffee", item_order="few")
    assert (many["conditions"][0]["want"], few["conditions"][0]["want"]) == ("high", "low")
    top_many, top_few = many["districts"][0], few["districts"][0]
    assert top_many["values"]["item"] == max(d["values"]["item"] for d in many["districts"])
    assert top_few["values"]["item"] == min(d["values"]["item"] for d in few["districts"])
    assert _by_id(many)[top_few["id"]]["ranks"]["item"] > many["n"] / 2


def test_an_item_with_too_few_stores_is_shown_but_not_ranked():
    doc = _match(ages=["30"], item="clinic-eye")
    assert [c["key"] for c in doc["conditions"]] == ["age"]
    assert {d["id"]: d["item_stores"] for d in doc["districts"]} == {
        slug: h["items"].get("clinic-eye", 0) for slug, h in dm._counts()["hubs"].items()}


def test_gender_men_is_the_complement_of_women():
    women, men = _by_id(_match(gender="female")), _by_id(_match(gender="male"))
    assert all(women[i]["values"]["gender"] + men[i]["values"]["gender"] == pytest.approx(100, abs=0.02) for i in women)


def test_a_district_without_data_never_comes_first(monkeypatch):
    first = _match(ages=["20"])["districts"][0]["id"]
    rows = [{**r, "demand": {}} if r["id"] == first else r for r in dm._table()]
    monkeypatch.setattr(dm, "_table", lambda: rows)
    doc = dm.match(DistrictMatchIn(ages=["20"]))
    assert doc["districts"][-1]["id"] == first
    assert "age" not in doc["districts"][-1]["values"]


# ── 종류가 갈리는지 ─────────────────────────────────────────────────────────
def test_type_threshold_is_what_random_labels_reach():
    """`_ETA2_NULL99` 는 고른 숫자가 아니다 — 상권 종류를 무작위로 섞었을 때 1%만 넘는 값이어야 한다."""
    rows, rng = dm._table(), random.Random(20261222)
    labels = [r["type_code"] for r in rows]
    null = []
    for key in ("agrde_20", "agrde_50", "selng_tmzon_17_21", "fml_share"):
        for _ in range(1500):
            rng.shuffle(labels)
            groups: dict[str, list[float]] = {}
            for label, row in zip(labels, rows):
                groups.setdefault(label, []).append(row["demand"][key])
            null.append(dm._eta2(list(groups.values())))
    null.sort()
    assert null[int(len(null) * 0.99)] == pytest.approx(dm._ETA2_NULL99, abs=0.03)


def test_conditions_that_do_not_split_types_do_not_order_them():
    doc = _match(gender="female")
    assert doc["conditions"][0]["splits_types"] is False
    assert [t["code"] for t in doc["types"]] == TYPES                       # 종류 순서는 그대로
    assert doc["districts"][0]["ranks"]["gender"] == 1                      # 상권 순서에는 쓴다
