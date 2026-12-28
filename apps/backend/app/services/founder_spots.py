"""자리 조건에 맞는 빈 층이 상권마다 몇 곳인가 — `GET /founder/spots`(2026-12-24 창업자 경로 「어떤 자리를 찾으세요?」).

층 · 대로변 · 필요 면적 · 월세 상한 · 승강기의 답은 이 서버로 오지 않는다. 화면이 이 표로 직접 센다(`flow/spot.ts`). 그래서 빈 층을 층 묶음 ·
대로변 · 승강기 · 확정 여부가 같은 것끼리 묶고 층 면적만 늘어놓는다. 상권의 순서에는 쓰지 않는다 — 빈 층 수는 큰 상권을 다시 재는 값이다
(docs/finding-founder-spot-questions-2026-12-24.md §4).

`industry` 를 주면 층마다 「내 업종이 들어갈 수 있나」의 갈래도 같이 묶는다(2026-12-26) — 맞춤 상권의 줄과 비교표가 맞는 빈 층을 갈래별로 센다.
갈래는 Page 목록과 같은 함수(`use_check.answers`)의 답이다. 이것도 순서에는 쓰지 않는다.

면적과 임대료를 반올림하지 않고 ㎡ 로 주는 까닭: 화면이 빈 자리 목록과 **같은 식**(`rent_layer._monthly` · `_per_pyeong`)으로 월세를 낸다. 평으로
반올림해 주면 상한 300만원 근처에서 빈 층 69곳(0.5%)의 판정이 뒤집혀, 상권마다 한 곳꼴로 이 표로 센 수와 목록의 수가 달라진다(2026-12-24 실측).
"""
from __future__ import annotations

from collections import defaultdict
from functools import lru_cache

from app.services import district_match, floor_vacancy, posting_inputs, rent_layer, spot_facts, use_check


def table(industry: str | None = None, item: str | None = None) -> dict:
    # 품목마다 따로 기억하지 않는다 — 답이 업종 기준과 다를 수 있는 품목만 가른다
    return _table(industry, item if item in use_check.ITEM_KEYS else None)


@lru_cache(maxsize=16)
def _table(industry: str | None, item: str | None) -> dict:
    districts, spots = {}, spot_facts.load()
    for row in district_match._table():
        groups: dict[tuple, list[float]] = defaultdict(list)
        units = (floor_vacancy.load(row["id"]) or {}).get("units") or []
        uses = [a["answers"][industry]["status"] for a in use_check.answers(row["id"], industry=industry, item=item) or []] if industry else [None] * len(units)
        for u, use in zip(units, uses, strict=True):
            lot = spot_facts.lot(u.get("pnu"), spots) or {}
            groups[max(0, min(u["floor"], 4)), lot.get("big_road"), lot.get("elevator"), u["certainty"] == "confirmed", use].append(u["area_m2"])
        per_m2 = (posting_inputs.for_district(row["id"]) or {}).get("rent_per_m2_krw_thousand")
        rent = [round(per_m2 * posting_inputs.floor_factor(f), 4) for f in rent_layer._FLOOR_ROWS] if per_m2 else None
        districts[row["id"]] = {"rent": rent, "floors": [[*key[:4], sorted(areas), key[4]] for key, areas in groups.items()]}
    return {"districts": districts}
