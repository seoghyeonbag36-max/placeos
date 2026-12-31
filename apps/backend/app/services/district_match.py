"""창업자 조건 → 상권 종류(T1~T10) → 맞춤 상권 — `POST /founder/district-match`(2026-12-22 창업자 경로).

창업자가 고른 손님 · 시간 · 파는 것을 서울 상권마다 같은 자료로 재고 **서울 평균과 나란히** 낸다.

## 순서의 뜻
조건마다 서울 상권 가운데 몇 번째로 닮았는지 매기고 그 평균이 앞선 순서다. 가중치는 모두 같다 — 달리 둘 근거가 없다.
매출 · 생존으로 검증한 값이 아니라 「고른 조건과 닮은 정도」라서, 합친 점수는 내보내지 않고 조건마다 실제 값 · 평균 · 등수만 낸다.

## 종류로 안 갈리는 조건
상권 종류를 무작위로 붙여도 나오는 만큼만 갈리는 조건은 종류 순서에 넣지 않는다(`_ETA2_NULL99`). 여성 비중 · 10대 · 중식 가게 비중이
그렇다. 상권을 고를 때는 쓴다 — 상권끼리는 차이가 있다.

## 가격대(2026-12-23)
다른 조건은 「높을수록」이나 「낮을수록」인데 가격대는 **고른 범위에 가까울수록**이다. 범위 안은 모두 1등이고, 밖은 몇 원 떨어졌는지로 줄 세운다.
견주는 값은 서울시 업종의 건당 결제액이다(`data/pipelines/build_founder_pay.py`). 견줄 자료가 없는 품목에는 묻지 않는다(`items()` 의 `pay` 가 없다).

유형은 서울 81곳에만 있다(`data/config/hub_types.py` — 사람이 붙인 라벨 54 · 원본의 데이터 분류 27). 서울 밖은 지어내지 않는다.
"""
from __future__ import annotations

import importlib.util
import json
from collections.abc import Callable
from functools import lru_cache
from pathlib import Path

from app.schemas.founder import DistrictMatchIn
from app.services import business_fit, footfall_layer, hub_outlines, marketing, posting_inputs, spot_facts
from app.services import districts as districts_svc

ROOT = Path(__file__).resolve().parents[4]
_COUNTS = ROOT / "data" / "gold" / "platform_founder_items.json"
_PAY = ROOT / "data" / "gold" / "platform_founder_pay.json"

# 종류(10) · 상권(96)에서 라벨을 무작위로 섞었을 때 η²(종류가 설명하는 몫)의 99% 상한 — 자유도는 상권 수를 따르므로(81곳 F(9, 71) · 96곳 F(9, 86)) 상권이 늘면 다시 낸다.
# 임계값을 고른 것이 아니라 무정보 기준에서 유도했다(KPI 규칙 1). tests/test_district_match.py 가 실제 자료를 섞어 확인한다.
_ETA2_NULL99 = 0.22   # 2026-12-31 상권 96곳에서 다시 낸 값(테스트가 같은 방식으로 재계산해 본다 · 81곳에서는 0.25)
# 상권마다 평균 5곳은 있어야 비중을 견준다 — 기대 개수 5 미만은 비율을 비교하지 않는 통상 규칙(카이제곱 검정의 Cochran 규칙)
_MIN_STORES_PER_HUB = 5
# 층이 적힌 가게의 이 몫 이상이 1층이면 「지나가다 들러요」를 미리 골라 둔다. 기획이 정한 첫 값이고 창업자가 바꾼다 — 검증한 선이 아니다
_PASSING_FIRST_FLOOR = 0.75
# 서울시 업종 가게의 이 몫(%) 이상이 그 품목이면 업종의 금액을 품목의 금액으로 읽는다. 못 미치면 화면이 그 몫을 적는다. 역시 기획이 정한 선이다
_MOSTLY_ITEM = 80

BANDS = (("00_06", 0, 6, "새벽"), ("06_11", 6, 11, "아침"), ("11_14", 11, 14, "점심"), ("14_17", 14, 17, "오후"), ("17_21", 17, 21, "저녁"),
         ("21_24", 21, 24, "밤"))
_AGE_KEY = {"10": "agrde_10", "20": "agrde_20", "30": "agrde_30", "40": "agrde_40", "50": "agrde_50", "60": "agrde_60_above"}

NOTE = ("조건마다 서울 상권 가운데 몇 번째로 닮았는지 매기고, 그 평균이 앞선 순서로 놓았어요. 매출이나 생존으로 검증한 순위가 아니에요. "
        "유동인구와 추정매출은 그 상권 전체(모든 업종)의 구성비예요. 추정매출은 서울시가 카드 결제를 바탕으로 추정한 값이고, 배달 주문은 따로 "
        "나뉘어 있지 않아요. 같은 가게 비중은 상권의 모든 사업체(사무실 포함) 가운데 그 품목 가게의 몫이라 가게 수의 순서와 달라요.")
PAY_NOTE = (" 건당 결제액은 서울시가 추정한 업종 매출을 결제 건수로 나눈 최근 네 분기 값이에요. 여럿이 함께 내면 합친 금액이고 법인카드도 들어 있어 "
            "1인 금액이 아니에요. 고른 가격대에 든 상권은 모두 1등으로 보고 나머지는 가까운 순으로 놓았고, 결제가 적어 금액을 낼 수 없는 상권은 맨 뒤로 봤어요.")
SOURCE = ("서울시 상권분석(유동인구 · 추정매출 구성비 · 업종별 건당 결제액) · 소상공인 상가정보(품목별 가게 수 · 모든 사업체 수) · R-ONE 소규모상가 1층 임대료 · "
          "상권 유형 = 2026-10-09 서울 81개 상권 분류표")

Value = Callable[[dict], float | None]


@lru_cache(maxsize=1)
def _catalog() -> dict[str, dict]:
    spec = importlib.util.spec_from_file_location("placeos_founder_items", ROOT / "data/config/founder_items.py")
    if spec is None or spec.loader is None:
        raise RuntimeError("창업 품목 표를 찾을 수 없습니다")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return {item["key"]: item for item in module.ITEMS}


@lru_cache(maxsize=1)
def _counts() -> dict:
    return json.loads(_COUNTS.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def _pay_table() -> dict[str, dict]:
    return json.loads(_PAY.read_text(encoding="utf-8"))["industries"]


def _pay_of(item: str | None) -> dict | None:
    """그 품목을 견주는 서울시 업종의 상권별 건당 결제액. 맞는 업종이 없거나 값이 있는 상권이 적으면 None — 가격대를 묻지도 쓰지도 않는다."""
    seoul = _catalog()[item]["seoul"] if item else None
    return _pay_table().get(seoul[0]) if seoul else None


def _away(won: float, low: int | None, high: int | None) -> float:
    """고른 가격대에서 몇 원 떨어졌나 — 안이면 0. 위쪽 경계는 다음 칸의 시작이라 안이 아니다(그래서 1원을 더한다)."""
    if low is not None and won < low:
        return low - won
    return won - high + 1 if high is not None and won >= high else 0


def _pay_question(item: str) -> dict | None:
    pay = _pay_of(item)
    if pay is None:
        return None
    edges, mine = pay["edges"], _catalog()[item]["seoul"][2]
    return {"industry": pay["name"], "share": mine if mine < _MOSTLY_ITEM else None, "n": len(pay["hubs"]),
            "bands": [{"min": low, "max": high, "hubs": sum(not _away(v, low, high) for v in pay["hubs"].values())}
                      for low, high in zip([None, *edges], [*edges, None])]}


def known_item(key: str) -> bool:
    return key in _catalog()


def _ranked(key: str) -> bool:
    # 상권별 수의 합으로 잰다 — 품목 합계(`items`)는 구역이 겹친 가게를 한 번만 세서 「상권마다 평균 몇 곳」이 아니다
    hubs = _counts()["hubs"].values()
    return sum(h["items"].get(key, 0) for h in hubs) >= _MIN_STORES_PER_HUB * len(hubs)


def items() -> dict:
    """「무엇을 파나요」의 선택지 — 분야별 품목과, 그 품목 가게가 서울 상권에서 주로 몇 층 · 어느 길에 있는지."""
    doc, roads = _counts(), spot_facts.load().get("big_road_share") or {}
    out = []
    for key, item in _catalog().items():
        stat = doc["items"][key]
        known = sum(stat["floors"][k] for k in ("first", "upper", "basement"))
        share = stat["floors"]["first"] / known if known else None
        out.append({**{k: item[k] for k in ("key", "industry", "label", "hint")}, "stores": stat["stores"], "floor_known": known,
                    "first_floor_share": None if share is None else round(share, 2),
                    "big_road_share": round(roads[key][0] / roads[key][1], 2) if key in roads else None,
                    "visit": "passing" if (round(share, 2) if share is not None else 0) >= _PASSING_FIRST_FLOOR else "destination", "ranked": _ranked(key),
                    "pay": _pay_question(key)})
    return {"items": out, "n": len(doc["hubs"]), "as_of": doc["as_of"], "note": doc["note"], "source": doc["source"]}


@lru_cache(maxsize=1)
def _table() -> list[dict]:
    """서울 상권마다 조건을 재는 재료 한 벌. 유형이 없는 상권(서울 밖)은 넣지 않는다."""
    counts, foot = _counts()["hubs"], footfall_layer._load().get("districts") or {}
    rows = []
    for page in districts_svc.PAGES:
        kind = hub_outlines.type_of(page["id"])
        if not kind["type_code"]:
            continue
        areas = foot.get(page["id"]) or []
        m2 = sum(a["area_m2"] for a in areas)
        rows.append({
            "id": page["id"], "name": page["name"], "gu": page["gu"], **kind,
            "demand": {k: v for kd, k, v in marketing.context_rows(page["id"]) or [] if kd == "demand"},
            "density": sum(a["flpop_tot"] for a in areas) / m2 if m2 else None,
            "stores": counts.get(page["id"]),
            "rent": business_fit._rent_1f(page["id"]), "rent_shared": posting_inputs.is_shared_rone(page["id"]),
        })
    return rows


def _sum_of(keys: list[str]) -> Value:
    def value(row: dict) -> float | None:
        got = [row["demand"].get(k) for k in keys]
        return None if None in got else sum(got)
    return value


def _hours_share(open_hour: int, close_hour: int) -> Value:
    """여는 동안 드는 추정매출 비중(%). 구간 중간에서 열고 닫으면 그 구간은 시간에 비례해 나눈다."""
    spans = [(open_hour, close_hour)] if open_hour < close_hour else [(open_hour, 24), (0, close_hour)]
    weight = {f"selng_tmzon_{key}": sum(max(0, min(hi, b) - max(lo, a)) for a, b in spans) / (hi - lo) for key, lo, hi, _ in BANDS}

    def value(row: dict) -> float | None:
        if any(k not in row["demand"] for k in weight):
            return None
        return sum(row["demand"][k] * w for k, w in weight.items())
    return value


def _ages_label(ages: list[str]) -> str:
    """「20·30대」 · 「50대·60대 이상」"""
    young = [a for a in ages if a != "60"]
    return "·".join((["·".join(young) + "대"] if young else []) + (["60대 이상"] if "60" in ages else []))


def _conditions(body: DistrictMatchIn) -> list[tuple[dict, Value]]:
    out: list[tuple[dict, Value]] = []

    def add(key: str, label: str, value: Value, unit: str = "pct", want: str = "high", band: tuple[int | None, int | None] | None = None) -> None:
        out.append(({"key": key, "label": label, "unit": unit, "want": want, "band": band}, value))

    ages = [a for a in _AGE_KEY if a in body.ages]
    if ages and len(ages) < len(_AGE_KEY):      # 여섯을 다 고르면 「누구나」다 — 어느 상권이나 100%
        add("age", f"{_ages_label(ages)} 유동인구", _sum_of([_AGE_KEY[a] for a in ages]))
    women = _sum_of(["fml_share"])
    if body.gender == "female":
        add("gender", "여성 유동인구", women)
    elif body.gender == "male":
        add("gender", "남성 유동인구", lambda row: None if (w := women(row)) is None else 100 - w)
    if body.open_hour is not None and body.close_hour is not None and body.open_hour != body.close_hour:
        add("hours", "여는 시간 추정매출", _hours_share(body.open_hour, body.close_hour))
    peaks = [(key, name) for key, _, _, name in BANDS if key in body.peaks]
    if peaks:
        add("peak", f"{'·'.join(name for _, name in peaks)} 추정매출", _sum_of([f"selng_tmzon_{key}" for key, _ in peaks]))
    if body.item and _ranked(body.item):
        add("item", f"{_catalog()[body.item]['label']} 가게 비중",
            lambda row: row["stores"]["items"].get(body.item, 0) / row["stores"]["stores"] * 100 if row["stores"] else None,
            want="low" if body.item_order == "few" else "high")
    pay = _pay_of(body.item)
    if pay and (body.pay_min or body.pay_max):
        add("pay", f"{pay['name']} 건당 결제액", lambda row: pay["hubs"].get(row["id"]), unit="won", want="near", band=(body.pay_min, body.pay_max))
    if body.visit == "passing":
        known = [r["density"] for r in _table() if r["density"] is not None]
        mean = sum(known) / len(known)
        add("density", "면적당 유동인구", lambda row: None if row["density"] is None else row["density"] / mean, unit="ratio")
    return out


def _eta2(groups: list[list[float]]) -> float:
    """묶음이 설명하는 몫(묶음 사이 흩어짐 / 전체 흩어짐)."""
    flat = [v for g in groups for v in g]
    mean = sum(flat) / len(flat)
    total = sum((v - mean) ** 2 for v in flat)
    between = sum(len(g) * (sum(g) / len(g) - mean) ** 2 for g in groups if g)
    return between / total if total else 0.0


def _splits_types(spread: dict[str, float], by_type: dict[str, list[str]]) -> bool:
    """종류끼리 갈리나 — 종류를 무작위로 섞으면 1%만 넘는 선보다 더 갈리는지 본다. 값이 없는 상권이 있으면 무작위로 나오는 몫이 그만큼 커져
    선도 올린다((상권 수 − 1) × η² 의 99% 점은 상권 수와 거의 무관하다)."""
    eta2 = _eta2([[spread[i] for i in ids if i in spread] for ids in by_type.values()])
    return eta2 >= _ETA2_NULL99 * (sum(map(len, by_type.values())) - 1) / (len(spread) - 1)


def match(body: DistrictMatchIn) -> dict:
    rows = _table()
    by_type: dict[str, list[str]] = {code: [] for code in hub_outlines._types().TYPE_NAMES}
    for row in rows:
        by_type[row["type_code"]].append(row["id"])
    conditions: list[dict] = []
    values: dict[str, dict[str, float]] = {}
    for_types: dict[str, dict[str, float]] = {}      # 종류의 값은 이것의 평균이다
    ranks: dict[str, dict[str, int]] = {}
    for meta, fn in _conditions(body):
        # 비중을 더하며 생긴 소수 오차(25.15 ↔ 25.150000000000002)가 같은 값의 등수를 가르지 않게 맞춘다
        got = {row["id"]: round(v, 6) for row in rows if (v := fn(row)) is not None}
        key, near = meta["key"], meta["want"] == "near"
        # 고른 쪽에서 먼 정도 — 작을수록 닮았다
        far = {did: _away(v, *meta["band"]) if near else v if meta["want"] == "low" else -v for did, v in got.items()}
        if not far or max(far.values()) - min(far.values()) < 1e-9:
            continue
        values[key] = got
        ranks[key] = {did: 1 + sum(other < f for other in far.values()) for did, f in far.items()}
        # 가격대는 금액 평균이 아니라 고른 범위에 든 상권의 비율로 종류를 견준다 — 평균은 비싼 상권 하나에 끌려가 가장 닮은 종류가 범위 밖으로 보인다
        # (2026-12-23 실측: 닮은 순서 앞의 세 종류가 고른 쪽으로 읽히는 몫이 평균이면 58%, 비율이면 93%). 금액이 없는 상권은 든 것으로 세지 않는다 —
        # 빼고 나누면 두 곳 중 한 곳만 잰 종류가 100%로 보인다. 순서도 그 상권을 맨 뒤로 본다
        for_types[key] = {row["id"]: 100.0 if far.get(row["id"]) == 0 else 0.0 for row in rows} if near else got
        conditions.append({**meta, "mean": round(sum(got.values()) / len(got), 2),
                           "near_pct": round(sum(for_types[key].values()) / len(rows), 2) if near else None,
                           # 가격대에서 떨어진 거리는 한쪽으로 길게 늘어져 무작위로 섞어도 선을 자주 넘는다 — 순서에 쓰는 등수로 잰다
                           "splits_types": _splits_types(ranks[key] if near else got, by_type)})

    def closeness(did: str, keys: list[str]) -> float:
        """등수 평균 — 작을수록 닮았다. 자료가 없는 조건은 꼴찌로 본다(빈 칸이 앞서게 두지 않는다)."""
        return sum(ranks[k].get(did, len(rows)) for k in keys) / len(keys) if keys else 0.0

    every, splitting = [c["key"] for c in conditions], [c["key"] for c in conditions if c["splits_types"]]
    ordered = sorted(rows, key=lambda r: (closeness(r["id"], every), r["name"]))
    position = {r["id"]: i for i, r in enumerate(ordered)}

    def type_values(ids: list[str]) -> dict[str, float]:
        """종류에 든 상권들의 평균. 잰 상권이 하나도 없는 종류는 값을 내지 않는다 — 화면이 「자료 없음」이라 적는다(0% 가 아니다)."""
        inside = {key: [got[i] for i in ids if i in got] for key, got in for_types.items() if any(i in values[key] for i in ids)}
        return {key: round(sum(v) / len(v), 2) for key, v in inside.items()}

    # 정렬은 안정적이라 갈리는 조건이 없으면 T1~T10 순서 그대로다
    codes = sorted((c for c, ids in by_type.items() if ids),
                   key=lambda c: sum(closeness(i, splitting) for i in by_type[c]) / len(by_type[c]))
    return {
        "n": len(rows), "conditions": conditions,
        "types": [{"code": c, "name": hub_outlines._types().TYPE_NAMES[c], "values": type_values(by_type[c]),
                   "district_ids": sorted(by_type[c], key=position.__getitem__)} for c in codes],
        "districts": [{
            **{k: r[k] for k in ("id", "name", "gu", "type_code", "type_name", "type_is_manual", "rent_shared")},
            "values": {k: round(got[r["id"]], 2) for k, got in values.items() if r["id"] in got},
            "ranks": {k: got[r["id"]] for k, got in ranks.items() if r["id"] in got},
            "item_stores": r["stores"]["items"].get(body.item, 0) if body.item and r["stores"] else None,
            "rent_1f_per_pyeong": r["rent"],
        } for r in ordered],
        "note": NOTE + (PAY_NOTE if "pay" in values else ""), "source": SOURCE,
    }
