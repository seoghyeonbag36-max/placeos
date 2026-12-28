"""입점 점검 — 「이 빈 층에 내 업종이 들어갈 수 있나」(대장·토지이음 기준 · 허가 판정 아님).

인계 문서(2026-11-15) 인터페이스 ② 의 안을 따른다. 안과 다른 점은 하나 —
`regulation_status` 에 `zoning_prohibited`(토지이음 행위제한상 그 용도지역에서 금지)를 더했다.
「대장상 용도 변경 필요」와 달리 대장을 고쳐도 풀리지 않는 경우라 따로 둔다.
"""
from typing import Literal

from pydantic import BaseModel, Field

UseCheckStatus = Literal["ledger_ok", "needs_check", "use_change_needed", "zoning_prohibited", "missing_inputs"]
CheckItemStatus = Literal["ok", "check", "blocked", "missing"]


class UseCheckItem(BaseModel):
    item: str
    status: CheckItemStatus
    reason: str
    source: str
    source_date: str | None = None
    estimated: bool = False
    contact: str | None = None      # 물어볼 곳(법적 제한이 걸린 줄만 · 2026-12-24) — 없으면 관할 구청


class UseCheckSource(BaseModel):
    name: str
    url: str


class UseCheck(BaseModel):
    pnu: str
    industry: str
    industry_label: str
    item: str | None = None         # 품목(data/config/founder_items)을 주었을 때만 — 업종이 아니라 이 품목의 기준으로 봤다
    item_label: str | None = None
    act: str | None = Field(description="토지이음 행위명 — 이 업종 · 품목을 어떤 행위로 조회했나. 없으면 그 품목의 행위제한을 받지 않았다")
    regulation_status: UseCheckStatus
    headline: str
    scope: str | None = None        # 이 점검이 무엇을 기준으로 봤고 무엇은 못 보나 — 업종 · 품목마다 다르다. 접지 않고 보인다
    checks: list[UseCheckItem]
    note: str
    sources: list[UseCheckSource]
    permission: None = None  # 허가 여부는 만들지 않는다
    # 건축HUB 실시간 대장 상태(ok · no_key · error …) — ok 가 아니면 Gold 층 대장으로 물러났다. 빈 층은 부르지 않아 None 이다
    ledger_live_status: str | None = None


class UseAnswer(BaseModel):
    status: UseCheckStatus
    asks: int                       # 확인할 것의 수 — `UseCheck.checks` 의 status=check 와 같은 수다


class UseCheckUnit(BaseModel):
    id: str
    building_id: str | None = None
    floor: int
    floor_label: str
    certainty: str                  # confirmed · probable
    area_m2: float | None = None
    purps: str | None = None        # 대장 용도 — 층 하나를 다시 물을 때 이 자리의 행으로 좁히는 값
    answers: dict[str, UseAnswer]   # 업종 key → 답


class UseCheckList(BaseModel):
    """상권의 빈 층을 한 번에 점검한 답 — 층 하나를 `UseCheck` 로 물은 답과 같은 재료 · 같은 규칙이다(2026-12-26)."""

    district_id: str
    industries: dict[str, str]      # 업종 key → 이름
    item: str | None = None
    units: list[UseCheckUnit]
    note: str
