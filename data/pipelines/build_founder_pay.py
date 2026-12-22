"""[Platform] 서울 상권별 · 업종별 건당 결제액 — gold/platform_founder_pay.json.

창업자 경로(2026-12-22)의 「손님이 한 번에 얼마쯤 낼까요?」(2026-12-23 사용자 지시)가 고르는 가격대와, 맞춤 상권
(`services/district_match`)이 그 가격대에 가까운 상권을 찾는 자료다. 어느 품목이 어느 업종을 쓰는지는 `data/config/founder_items.py` 의 `seoul`.

건당 결제액 = 서울시 추정매출(서울 열린데이터광장 OA-15572 · 상권 × 업종 × 분기)의 매출 금액 ÷ 매출 건수, 최근 네 분기 합. 100원 단위로 맞춘다.
⚠ **결제 한 건의 금액이지 1인 금액이 아니다**(여럿이 함께 내면 합친 금액) · 카드 결제를 바탕으로 추정한 값이고 법인카드가 들어 있다
  (자료 설명: 「분기당 매출 금액은 개인 매출액과 법인 매출액의 합산값」).

- 네 분기에 결제가 `MIN_PAYMENTS` 건은 있어야 그 상권의 값으로 쓴다.
- 값이 있는 상권이 `MIN_HUBS` 에 못 미치는 업종은 싣지 않는다 — 자료가 없는 상권은 맨 뒤로 가므로, 빈 곳이 많으면 가격이 아니라 자료가 있는지를
  줄 세우게 된다(2026-12-23: 여관 · 귀금속 · 의료기기 · 핸드폰 등 11개 업종이 빠졌다). 그 품목에는 가격대를 묻지 않는다.

원천은 bronze(278MB)라 새 클론에서는 다시 만들 수 없다.
실행: python -m data.pipelines.build_founder_pay      (저장소 루트에서 · 1분 안쪽. worktree 면 PLACEOS_BRONZE_ROOT 로 원천 위치를 준다)
"""
from __future__ import annotations

import json
import math
import statistics
from collections import Counter
from collections.abc import Iterable, Iterator
from pathlib import Path

from data.collectors.common import GOLD, latest_bronze
from data.config.founder_items import ITEMS
from data.config.hub_types import HUB_TYPES
from data.config.platform_districts import SLUG

OUT = GOLD / "platform_founder_pay.json"
RAW = "seoul_trdar_selng.json"
SOURCE = "서울시 상권분석서비스(추정매출-상권) — 업종별 매출 금액 ÷ 매출 건수"

QUARTERS = 4            # 계절이 한 바퀴 도는 네 분기
MIN_PAYMENTS = 100      # 결제마다 금액이 평균만큼 흩어져도 평균의 표준오차가 10% 안이다(1 ÷ √100)
MIN_HUBS = 0.7          # 기획이 정한 선 — 상권 열에 일곱


def _rows(path: Path) -> Iterator[dict]:
    """한 행씩 읽는다 — 통째로 열면 메모리를 1GB 넘게 쓴다. `common.save_json`(indent=2)이 쓴 모양이라 「  }」 로 시작하는 줄이 한 행의 끝이다."""
    row: list[str] = []
    with path.open(encoding="utf-8") as fh:
        for line in fh:
            if line.startswith("  }"):
                yield json.loads("".join(row) + "}")
                row = []
            elif line.startswith("  "):
                row.append(line)


def _edges(values: Iterable[int]) -> list[int]:
    """가격대 네 칸의 경계 셋 — 상권 값의 사분위수를 어림한 금액. 눈금은 1 · 5 × 10ᵏ 가운데 사분위 범위의 4분의 1을 넘지 않는 가장 큰 것이다.
    눈금을 값의 자릿수로만 잡으면 제과점의 둘째 칸에 4곳만 남는다. 이렇게 하면 가장 작은 칸에도 상권의 14%가 든다(노래방 1만원 미만 11곳)."""
    q = statistics.quantiles(values, n=4, method="inclusive")
    room = (q[2] - q[0]) / 4
    unit = 10 ** math.floor(math.log10(room))
    step = 5 * unit if room >= 5 * unit else unit
    return [math.floor(x / step + 0.5) * step for x in q]


def build(rows: Iterable[dict]) -> dict:
    used = {item["seoul"][0] for item in ITEMS if item["seoul"]}
    won: Counter = Counter()
    payments: Counter = Counter()
    names: dict[str, str] = {}
    for r in rows:
        code, slug = r["SVC_INDUTY_CD"], r["district_id"]
        if code in used and slug in HUB_TYPES:
            key = (code, slug, r["STDR_YYQU_CD"])
            won[key] += float(r["THSMON_SELNG_AMT"] or 0)
            payments[key] += float(r["THSMON_SELNG_CO"] or 0)
            names[code] = r["SVC_INDUTY_CD_NM"].replace("-", "·")
    quarters = sorted({q for *_, q in payments})[-QUARTERS:]
    industries: dict[str, dict] = {}
    for code in sorted(names):
        hubs: dict[str, int] = {}
        for slug in sorted(HUB_TYPES):
            amount, n = (sum(c[(code, slug, q)] for q in quarters) for c in (won, payments))
            if n >= MIN_PAYMENTS:
                hubs[slug] = round(amount / n / 100) * 100
        if len(hubs) >= MIN_HUBS * len(HUB_TYPES):
            industries[code] = {"name": names[code], "edges": _edges(hubs.values()), "hubs": hubs}
        else:
            print(f"  자료가 {len(hubs)}곳뿐이라 뺌 — {code} {names[code]}")
    return {"source": SOURCE, "quarters": quarters, "industries": industries}


if __name__ == "__main__":
    raw = latest_bronze(SLUG, RAW)
    if raw is None:
        raise SystemExit(f"원천이 없습니다: bronze/{SLUG}/*/{RAW} — worktree 면 PLACEOS_BRONZE_ROOT 를 준다")
    out = build(_rows(raw))
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[founder-pay] {raw.parent.name} 수집분 · {out['quarters'][0]}~{out['quarters'][-1]} · 업종 {len(out['industries'])}개 → {OUT.name}")
    for code, it in out["industries"].items():
        bands = Counter(sum(v >= e for e in it["edges"]) for v in it["hubs"].values())
        print(f"  {code} {it['name']}: 상권 {len(it['hubs'])}곳 · 경계 {it['edges']} · 칸마다 {[bands[i] for i in range(4)]}")
