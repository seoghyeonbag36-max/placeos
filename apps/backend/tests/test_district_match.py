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
    assert doc["n"] == 96  # 서울 서빙 96곳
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
    {"item": "cafe-coffee", "pay_min": 8000, "pay_max": 8000}, {"pay_min": 0}, {"pay_max": "8000"},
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
    doc = _match(ages=["20", "30"], open_hour=11, close_hour=22, peaks=["17_21"], item="cafe-coffee", pay_min=6500, pay_max=8000, visit="passing")
    keys = [c["key"] for c in doc["conditions"]]
    assert keys == ["age", "hours", "peak", "item", "pay", "density"]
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


# ── 가격대(2026-12-23) ──────────────────────────────────────────────────────
def test_price_is_asked_only_where_it_can_be_compared():
    items = {i["key"]: i for i in client.get("/api/v1/founder/items").json()["items"]}
    assert items["cafe-coffee"]["pay"]["industry"] == "커피·음료" and items["cafe-coffee"]["pay"]["share"] is None
    for item in items.values():
        if item["pay"] is None:
            continue
        bands = item["pay"]["bands"]
        # 네 칸이 빈틈도 겹침도 없이 이어지고, 칸의 상권 수를 더하면 값이 있는 상권 전부다
        assert len(bands) == 4 and bands[0]["min"] is None and bands[-1]["max"] is None
        assert [b["max"] for b in bands[:-1]] == [b["min"] for b in bands[1:]]
        assert sum(b["hubs"] for b in bands) == item["pay"]["n"]
    # 서울시가 따로 재지 않는 품목은 더 넓은 업종으로 견주므로 그 업종에서 차지하는 몫을 준다 — 고기집만의 금액으로 읽히지 않게
    assert (items["restaurant-meat"]["pay"]["industry"], items["restaurant-meat"]["pay"]["share"]) == ("한식음식점", 22)
    # 값이 있는 상권이 적은 업종(여관) · 이름이 품목을 담지 않는 업종(당구장에 든 볼링장) · 넷으로 갈리는 품목에는 묻지 않는다
    assert [items[k]["pay"] for k in ("lodging-motel", "fitness-ball", "convenience-fresh")] == [None] * 3


def test_price_ranks_districts_by_how_far_they_are_from_the_band():
    doc = _match(item="cafe-coffee", pay_min=6500, pay_max=8000)
    pay = next(c for c in doc["conditions"] if c["key"] == "pay")
    assert (pay["label"], pay["unit"], pay["want"], pay["band"]) == ("커피·음료 건당 결제액", "won", "near", [6500, 8000])
    amount = {d["id"]: d["values"]["pay"] for d in doc["districts"]}
    inside = {i for i, v in amount.items() if 6500 <= v < 8000}
    ranks = {d["id"]: d["ranks"]["pay"] for d in doc["districts"]}
    assert 0 < len(inside) < doc["n"] and {ranks[i] for i in inside} == {1}         # 범위 안은 모두 같다
    outside = sorted(set(amount) - inside, key=ranks.get)
    gaps = [6500 - amount[i] if amount[i] < 6500 else amount[i] - 8000 for i in outside]
    assert gaps == sorted(gaps) and ranks[outside[0]] == len(inside) + 1
    # 종류의 값은 금액 평균이 아니라 범위에 든 상권의 비율이다
    assert pay["near_pct"] == pytest.approx(100 * len(inside) / doc["n"], abs=0.01)
    for kind in doc["types"]:
        assert kind["values"]["pay"] == pytest.approx(100 * len(inside & set(kind["district_ids"])) / len(kind["district_ids"]), abs=0.01)
    assert "1인 금액이 아니에요" in doc["note"] and "1인 금액" not in _match(item="cafe-coffee")["note"]


def test_the_upper_edge_belongs_to_the_next_band():
    assert [dm._away(v, 6500, 8000) for v in (6400, 6500, 7900, 8000, 8100)] == [100, 0, 0, 1, 101]
    assert (dm._away(5000, None, 6500), dm._away(12000, 9500, None)) == (0, 0)


def test_a_district_without_price_data_is_placed_as_last():
    doc = _match(item="beauty-nail", pay_min=60000, pay_max=80000)
    keys = [c["key"] for c in doc["conditions"]]
    missing = [d for d in doc["districts"] if "pay" not in d["values"]]
    assert keys == ["item", "pay"] and 0 < len(missing) < doc["n"] and all("pay" not in d["ranks"] for d in missing)
    means = [sum(d["ranks"].get(k, doc["n"]) for k in keys) for d in doc["districts"]]
    assert means == sorted(means)
    # 비율에서도 든 것으로 세지 않는다 — 빼고 나누면 두 곳 중 한 곳만 잰 종류가 「100%」로 보인다
    inside = {d["id"] for d in doc["districts"] if 60000 <= d["values"].get("pay", 0) < 80000}
    assert next(c for c in doc["conditions"] if c["key"] == "pay")["near_pct"] == pytest.approx(100 * len(inside) / doc["n"], abs=0.01)
    for kind in doc["types"]:
        assert kind["values"].get("pay", 0) == pytest.approx(100 * len(inside & set(kind["district_ids"])) / len(kind["district_ids"]), abs=0.01)


def test_a_type_without_any_price_data_says_so(monkeypatch):
    """잰 상권이 하나도 없는 종류를 「0%」로 적으면 재고 나서 없다고 말하는 것이 된다(네일숍 · 예술학원 등에 실제로 있다)."""
    pay, gone = dm._pay_of("cafe-coffee"), {r["id"] for r in dm._table() if r["type_code"] == "T3"}
    monkeypatch.setattr(dm, "_pay_of", lambda _: {**pay, "hubs": {i: v for i, v in pay["hubs"].items() if i not in gone}})
    kinds = {k["code"]: k["values"] for k in _match(item="cafe-coffee", pay_min=6500, pay_max=8000)["types"]}
    assert [code for code, got in kinds.items() if "pay" not in got] == ["T3"]


def test_price_does_not_rank_where_it_was_not_asked_or_fits_everywhere():
    assert [c["key"] for c in _match(item="lodging-motel", pay_min=50000)["conditions"]] == ["item"]
    assert _match(pay_min=6500)["conditions"] == []
    assert [c["key"] for c in _match(item="cafe-coffee", pay_min=100)["conditions"]] == ["item"]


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


def test_random_labels_rarely_pass_for_price_bands_too():
    """가격대는 거리가 길게 늘어지고 값이 없는 상권도 있다 — 그래도 섞은 라벨이 통과하는 몫은 1% 안팎이어야 한다."""
    rows, rng = dm._table(), random.Random(20261223)
    labels, passed, tries = [r["type_code"] for r in rows], 0, 0
    for item in ("cafe-coffee", "beauty-nail", "fashion-cosmetics"):            # 값이 있는 상권 81 · 59 · 72곳
        for band in dm._pay_question(item)["bands"]:
            doc = dm.match(DistrictMatchIn(item=item, pay_min=band["min"], pay_max=band["max"]))
            ranks = {d["id"]: d["ranks"]["pay"] for d in doc["districts"] if "pay" in d["ranks"]}
            for _ in range(250):
                rng.shuffle(labels)
                shuffled: dict[str, list[str]] = {}
                for label, row in zip(labels, rows):
                    shuffled.setdefault(label, []).append(row["id"])
                passed, tries = passed + dm._splits_types(ranks, shuffled), tries + 1
    assert passed / tries < 0.02


def test_price_splits_types_by_the_ranks_shown():
    """종류가 갈리는지는 등수로 잰다. 떨어진 거리나 금액으로 재면 갈린다는 칸이 42 → 54 · 68칸으로 늘고, 섞은 라벨도 더 자주 통과한다(120칸 · 2026-12-23)."""
    by_type: dict[str, list[str]] = {}
    for row in dm._table():
        by_type.setdefault(row["type_code"], []).append(row["id"])
    for item in {i["pay"]["industry"]: i for i in dm.items()["items"] if i["pay"]}.values():       # 업종마다 품목 하나
        for band in item["pay"]["bands"]:
            doc = dm.match(DistrictMatchIn(item=item["key"], pay_min=band["min"], pay_max=band["max"]))
            ranks = {d["id"]: d["ranks"]["pay"] for d in doc["districts"] if "pay" in d["ranks"]}
            pay = next(c for c in doc["conditions"] if c["key"] == "pay")
            assert pay["splits_types"] == dm._splits_types(ranks, by_type), (item["key"], band)


def test_conditions_that_do_not_split_types_do_not_order_them():
    doc = _match(gender="female")
    assert doc["conditions"][0]["splits_types"] is False
    assert [t["code"] for t in doc["types"]] == TYPES                       # 종류 순서는 그대로
    assert doc["districts"][0]["ranks"]["gender"] == 1                      # 상권 순서에는 쓴다
