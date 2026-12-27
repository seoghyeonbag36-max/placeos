"""업종별 건당 결제액 Gold(`platform_founder_pay.json`) — 창업자 경로의 「손님이 한 번에 얼마쯤 낼까요?」(2026-12-23)."""
from __future__ import annotations

import json
from collections import Counter

from data.config.founder_items import ITEMS
from data.config.hub_types import HUB_TYPES
from data.pipelines.build_founder_pay import MIN_HUBS, MIN_PAYMENTS, OUT, _edges, _rows, build

HUBS = sorted(HUB_TYPES)
MAPPED = [item for item in ITEMS if item["seoul"]]


def _row(slug: str, quarter: str, won: float, payments: float, code: str = "CS100010", name: str = "커피-음료") -> dict:
    return {"SVC_INDUTY_CD": code, "SVC_INDUTY_CD_NM": name, "district_id": slug, "STDR_YYQU_CD": quarter,
            "THSMON_SELNG_AMT": won, "THSMON_SELNG_CO": payments}


def _coffee(hubs: list[str], payments: int = MIN_PAYMENTS) -> list[dict]:
    """상권마다 5,000원부터 100원씩 비싸지는 커피 — 한 분기에 몰아 적는다."""
    return [_row(slug, "20262", (5000 + 100 * i) * payments, payments) for i, slug in enumerate(hubs)]


def test_amount_is_total_won_over_total_payments_of_the_last_four_quarters():
    first, rest = HUBS[0], _coffee(HUBS[1:])
    rows = rest + [
        _row(first, "20252", 9e9, 100),                                                 # 다섯 분기 전 — 쓰지 않는다
        _row(first, "20253", 4_000_000, 1000), _row(first, "20254", 400_000, 100),
        # 한 상권에 구역이 둘이면 합쳐서 나눈다 — 구역 평균의 평균(7,000원)이 아니다
        _row(first, "20261", 4_000_000, 1000), _row(first, "20261", 1_000_000, 100),
        _row("nowhere", "20262", 9e9, 100), *({**r, "SVC_INDUTY_CD": "CS999999"} for r in _coffee(HUBS)),      # 모르는 상권 · 품목이 쓰지 않는 업종
    ]
    out = build(rows)
    assert out["quarters"] == ["20253", "20254", "20261", "20262"]
    coffee = out["industries"]["CS100010"]
    assert coffee["name"] == "커피·음료" and coffee["hubs"][first] == 4300              # 9,400,000원 ÷ 2,200건 = 4,273원 → 100원 단위
    assert set(out["industries"]) == {"CS100010"} and "nowhere" not in coffee["hubs"]


def test_thin_data_is_left_out():
    enough = round(MIN_HUBS * len(HUBS) + 0.5)
    few = [_row(slug, "20262", 9e9, MIN_PAYMENTS - 1) for slug in HUBS[enough:]]
    assert set(build(_coffee(HUBS[:enough]) + few)["industries"]["CS100010"]["hubs"]) == set(HUBS[:enough])      # 결제가 모자란 상권을 뺀다
    assert build(_coffee(HUBS[:enough - 1]) + few)["industries"] == {}                                          # 상권이 모자란 업종을 뺀다


def test_band_edges_are_quartiles_on_a_step_fine_enough():
    """눈금이 사분위 범위의 4분의 1보다 굵으면 칸 하나가 거의 빈다."""
    assert _edges(range(5000, 13001, 100)) == [7000, 9000, 11000]
    assert _edges(range(9000, 11401, 30)) == [9600, 10200, 10800]      # 500원 눈금이면 9,500 · 10,000 · 11,000


def test_raw_file_is_read_row_by_row(tmp_path):
    """`common.save_json` 이 쓰는 모양(indent=2)을 한 행씩 읽는다 — 값 안의 중괄호 · 줄바꿈에 끊기지 않는다."""
    rows = [{"a": 1, "b": "가}\n  }"}, {"a": 2, "b": ["나", {"c": None}]}]
    path = tmp_path / "raw.json"
    path.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    assert list(_rows(path)) == rows


def test_items_point_at_an_industry_that_holds_them():
    assert [(i["key"], i["seoul"]) for i in MAPPED if i["seoul"][1] < 80] == []
    shares: Counter = Counter()
    for item in MAPPED:
        shares[item["seoul"][0]] += item["seoul"][2]
    assert [c for c, total in shares.items() if total > 101] == []       # 한 업종을 나눠 가진 품목의 몫은 합쳐 100% 를 넘지 않는다(어림 1%)


def test_shipped_file_can_answer_the_question():
    shipped = json.loads(OUT.read_text(encoding="utf-8"))
    assert len(shipped["quarters"]) == 4
    assert set(shipped["industries"]) <= {item["seoul"][0] for item in MAPPED}
    for code, it in shipped["industries"].items():
        values = list(it["hubs"].values())
        assert set(it["hubs"]) <= set(HUBS) and len(values) >= MIN_HUBS * len(HUBS), code
        assert all(v > 0 and v % 100 == 0 for v in values), code
        assert it["edges"] == sorted(set(it["edges"])) and len(it["edges"]) == 3, code
        bands = Counter(sum(v >= e for e in it["edges"]) for v in values)
        assert min(bands[i] for i in range(4)) >= 0.1 * len(values), code       # 고를 수 있는데 상권이 거의 없는 칸을 만들지 않는다
