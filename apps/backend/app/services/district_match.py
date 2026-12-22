"""창업자 조건 → 상권 종류(T1~T10) → 맞춤 상권 — `POST /founder/district-match`(2026-12-22 창업자 경로).

창업자가 고른 손님 · 시간 · 파는 것을 서울 상권마다 같은 자료로 재고 **서울 평균과 나란히** 낸다.

## 순서의 뜻
조건마다 서울 상권 가운데 몇 번째로 닮았는지 매기고 그 평균이 앞선 순서다. 가중치는 모두 같다 — 달리 둘 근거가 없다.
매출 · 생존으로 검증한 값이 아니라 「고른 조건과 닮은 정도」라서, 합친 점수는 내보내지 않고 조건마다 실제 값 · 평균 · 등수만 낸다.

## 종류로 안 갈리는 조건
상권 종류를 무작위로 붙여도 나오는 만큼만 갈리는 조건은 종류 순서에 넣지 않는다(`_ETA2_NULL99`). 여성 비중 · 10대 · 중식 가게 비중이
그렇다. 상권을 고를 때는 쓴다 — 상권끼리는 차이가 있다.

유형은 서울 81곳에만 있다(`data/config/hub_types.py` — 사람이 붙인 라벨 54 · 원본의 데이터 분류 27). 서울 밖은 지어내지 않는다.
"""
from __future__ import annotations

import importlib.util
import json
from collections.abc import Callable
from functools import lru_cache
from pathlib import Path

from app.schemas.founder import DistrictMatchIn
from app.services import business_fit, footfall_layer, hub_outlines, marketing, posting_inputs
from app.services import districts as districts_svc

ROOT = Path(__file__).resolve().parents[4]
_COUNTS = ROOT / "data" / "gold" / "platform_founder_items.json"

# 종류(10) · 상권(81)에서 라벨을 무작위로 섞었을 때 η²(종류가 설명하는 몫)의 99% 상한 — F(9, 71) 의 99% 점 2.66 에서 나온다.
# 임계값을 고른 것이 아니라 무정보 기준에서 유도했다(KPI 규칙 1). tests/test_district_match.py 가 실제 자료를 섞어 확인한다.
_ETA2_NULL99 = 0.25
# 상권마다 평균 5곳은 있어야 비중을 견준다 — 기대 개수 5 미만은 비율을 비교하지 않는 통상 규칙(카이제곱 검정의 Cochran 규칙)
_MIN_STORES_PER_HUB = 5
# 층이 적힌 가게의 이 몫 이상이 1층이면 「지나가다 들러요」를 미리 골라 둔다. 기획이 정한 첫 값이고 창업자가 바꾼다 — 검증한 선이 아니다
_PASSING_FIRST_FLOOR = 0.75

BANDS = (("00_06", 0, 6, "새벽"), ("06_11", 6, 11, "아침"), ("11_14", 11, 14, "점심"), ("14_17", 14, 17, "오후"), ("17_21", 17, 21, "저녁"),
         ("21_24", 21, 24, "밤"))
_AGE_KEY = {"10": "agrde_10", "20": "agrde_20", "30": "agrde_30", "40": "agrde_40", "50": "agrde_50", "60": "agrde_60_above"}

NOTE = ("조건마다 서울 상권 가운데 몇 번째로 닮았는지 매기고, 그 평균이 앞선 순서로 놓았어요. 매출이나 생존으로 검증한 순위가 아니에요. "
        "유동인구와 추정매출은 그 상권 전체(모든 업종)의 구성비예요. 추정매출은 서울시가 카드 결제를 바탕으로 추정한 값이고, 배달 주문은 따로 "
        "나뉘어 있지 않아요. 같은 가게 비중은 상권의 모든 사업체(사무실 포함) 가운데 그 품목 가게의 몫이라 가게 수의 순서와 달라요.")
SOURCE = ("서울시 상권분석(유동인구 · 추정매출 구성비) · 소상공인 상가정보(품목별 가게 수 · 모든 사업체 수) · R-ONE 소규모상가 1층 임대료 · "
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


def known_item(key: str) -> bool:
    return key in _catalog()


def _ranked(key: str) -> bool:
    # 상권별 수의 합으로 잰다 — 품목 합계(`items`)는 구역이 겹친 가게를 한 번만 세서 「상권마다 평균 몇 곳」이 아니다
    hubs = _counts()["hubs"].values()
    return sum(h["items"].get(key, 0) for h in hubs) >= _MIN_STORES_PER_HUB * len(hubs)


def items() -> dict:
    """「무엇을 파나요」의 선택지 — 분야별 품목과, 그 품목 가게가 서울 상권에서 주로 몇 층에 있는지."""
    doc = _counts()
    out = []
    for key, item in _catalog().items():
        stat = doc["items"][key]
        known = sum(stat["floors"][k] for k in ("first", "upper", "basement"))
        share = stat["floors"]["first"] / known if known else None
        out.append({**{k: item[k] for k in ("key", "industry", "label", "hint")}, "stores": stat["stores"], "floor_known": known,
                    "first_floor_share": None if share is None else round(share, 2),
                    "visit": "passing" if (share or 0) >= _PASSING_FIRST_FLOOR else "destination", "ranked": _ranked(key)})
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

    def add(key: str, label: str, value: Value, unit: str = "pct", want: str = "high") -> None:
        out.append(({"key": key, "label": label, "unit": unit, "want": want}, value))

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


def match(body: DistrictMatchIn) -> dict:
    rows = _table()
    by_type: dict[str, list[str]] = {code: [] for code in hub_outlines._types().TYPE_NAMES}
    for row in rows:
        by_type[row["type_code"]].append(row["id"])
    conditions: list[dict] = []
    values: dict[str, dict[str, float]] = {}
    ranks: dict[str, dict[str, int]] = {}
    for meta, fn in _conditions(body):
        # 비중을 더하며 생긴 소수 오차(25.15 ↔ 25.150000000000002)가 같은 값의 등수를 가르지 않게 맞춘다
        got = {row["id"]: round(v, 6) for row in rows if (v := fn(row)) is not None}
        if not got or max(got.values()) - min(got.values()) < 1e-9:
            continue
        key, sign = meta["key"], 1 if meta["want"] == "high" else -1
        values[key] = got
        ranks[key] = {did: 1 + sum(sign * other > sign * v for other in got.values()) for did, v in got.items()}
        eta2 = _eta2([[got[i] for i in ids if i in got] for ids in by_type.values()])
        conditions.append({**meta, "mean": round(sum(got.values()) / len(got), 2), "splits_types": eta2 >= _ETA2_NULL99})

    def closeness(did: str, keys: list[str]) -> float:
        """등수 평균 — 작을수록 닮았다. 자료가 없는 조건은 꼴찌로 본다(빈 칸이 앞서게 두지 않는다)."""
        return sum(ranks[k].get(did, len(rows)) for k in keys) / len(keys) if keys else 0.0

    every, splitting = [c["key"] for c in conditions], [c["key"] for c in conditions if c["splits_types"]]
    ordered = sorted(rows, key=lambda r: (closeness(r["id"], every), r["name"]))
    position = {r["id"]: i for i, r in enumerate(ordered)}

    def type_values(ids: list[str]) -> dict[str, float]:
        inside = {key: [got[i] for i in ids if i in got] for key, got in values.items()}
        return {key: round(sum(v) / len(v), 2) for key, v in inside.items() if v}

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
        "note": NOTE, "source": SOURCE,
    }
