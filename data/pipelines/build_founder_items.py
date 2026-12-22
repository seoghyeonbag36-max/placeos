"""[Platform] 창업자가 파는 품목 → 서울 상권별 같은 품목 점포 수 — gold/platform_founder_items.json.

창업자 경로(2026-12-22)의 「무엇을 파나요」가 고르는 품목(`data/config/founder_items.py`)을 상가정보 소분류로 센다.
맞춤 상권(`services/district_match`)이 「이 품목 점포 비중」과 「서울에서 주로 몇 층에 있나」에 쓴다.

⚠ 상권 구역은 서로 겹친다(충무로 · 을지로, 강남 · 테헤란로 등). 상권별 수(`hubs`)는 그 상권에 든 가게를 다 세지만, 품목 합계(`items`)는
같은 가게를 한 번만 센다 — 상권별 수를 그냥 더하면 커피·음료가 10,728곳이 아니라 13,063곳이 된다(2026-12-22 실측).

입력은 이미 추적되는 Gold(`gold/{거점}/stores_lite.json.gz` — 소상공인 상가정보)라 bronze 없이 새 클론에서도 다시 만든다.
거점은 상권 유형(T1~T10)이 있는 서울 81곳뿐이다 — 유형이 없는 곳은 이 경로가 다루지 않는다.

실행: python -m data.pipelines.build_founder_items      (저장소 루트에서 · 몇 초)
"""
from __future__ import annotations

import gzip
import json
from collections import Counter

from data.collectors.common import GOLD
from data.config.founder_items import ITEMS
from data.config.hub_types import HUB_TYPES

OUT = GOLD / "platform_founder_items.json"
# stores_lite 의 지하 표시 — 층 번호 없는 지하는 -99(build_stores_lite.BASEMENT_UNKNOWN), 나머지 지하는 음수다.
SOURCE = "소상공인시장진흥공단 상가(상권)정보 — gold/{거점}/stores_lite.json.gz 의 소분류 코드"


def _item_of(code: str) -> str | None:
    return next((i["key"] for i in ITEMS if code.startswith(tuple(i["codes"]))), None) if code else None


def build() -> dict:
    hubs: dict[str, dict] = {}
    everywhere: Counter = Counter()     # 81곳을 합친 서로 다른 가게 — (품목, 층, 가게 줄) → 줄 수
    dates: set[str] = set()
    memo: dict[str, str | None] = {}
    for slug in sorted(HUB_TYPES):
        with gzip.open(GOLD / slug / "stores_lite.json.gz", "rt", encoding="utf-8") as fh:
            doc = json.load(fh)
        scls, floor = doc["fields"].index("scls"), doc["fields"].index("floor")
        here: Counter = Counter()
        for row in doc["rows"]:
            code = str(row[scls] or "")
            if code not in memo:
                memo[code] = _item_of(code)
            if memo[code]:
                here[(memo[code], row[floor], *row)] += 1
        everywhere |= here              # 합집합(큰 쪽) — 두 상권에 똑같이 실린 가게는 한 번만 남는다
        counts: Counter = Counter()
        for (key, *_), n in here.items():
            counts[key] += n
        hubs[slug] = {"stores": doc["n"], "items": {i["key"]: counts[i["key"]] for i in ITEMS if counts[i["key"]]}}
        dates.add(doc["as_of"])
    floors: dict[str, Counter] = {i["key"]: Counter() for i in ITEMS}
    for (key, f, *_), n in everywhere.items():
        floors[key]["unknown" if f is None else "basement" if f < 0 else "first" if f <= 1 else "upper"] += n
    return {
        "source": SOURCE,
        "as_of": [min(dates), max(dates)],
        "note": "점포 수는 상가정보에 실린 가게 분류를 센 값이다. 파는 물건 하나하나가 아니고, 많다고 잘된다는 뜻도 아니다.",
        "items": {i["key"]: {"stores": floors[i["key"]].total(),
                             "floors": {k: floors[i["key"]][k] for k in ("first", "upper", "basement", "unknown")}}
                  for i in ITEMS},
        "hubs": hubs,
    }


if __name__ == "__main__":
    out = build()
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[founder-items] {len(out['hubs'])}곳 · 품목 {len(out['items'])} · 상가정보 {out['as_of'][0]}~{out['as_of'][1]} → {OUT.name}")
    for key, it in sorted(out["items"].items(), key=lambda kv: kv[1]["stores"]):
        if it["stores"] < 200:
            print(f"  ⚠ 점포 {it['stores']}곳뿐 — {key}")
