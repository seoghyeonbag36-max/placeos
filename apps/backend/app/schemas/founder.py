"""창업 후보 비용 계약. 미입력은 0원이 아닌 미확인이다."""
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

Money = Annotated[int, Field(ge=0, le=1_000_000_000_000, strict=True)]


class CandidateCosts(BaseModel):
    model_config = ConfigDict(extra="forbid")
    deposit: Money | None = None
    premium: Money | None = None
    fitout: Money | None = None
    equipment: Money | None = None
    rent: Money | None = None
    maintenance: Money | None = None
    other_monthly: Money | None = None
    reserve_months: Annotated[int, Field(ge=0, le=36, strict=True)] = 3
    budget: Money | None = None


class CostAssessment(BaseModel):
    source: Literal["user_input"] = "user_input"
    currency: Literal["KRW"] = "KRW"
    known_initial: int
    known_monthly: int
    required_cash: int | None
    budget_remaining: int | None
    missing_fields: list[str]
    status: Literal["incomplete", "within_budget", "over_budget", "budget_unknown"]
    note: str


# ── 창업자 조건 → 상권 종류 → 맞춤 상권(2026-12-22 · docs/decision-founder-path-2026-12-22.md) ─────────────
AgeBand = Literal["10", "20", "30", "40", "50", "60"]
TimeBand = Literal["00_06", "06_11", "11_14", "14_17", "17_21", "21_24"]
Visit = Literal["passing", "destination"]
Hour = Annotated[int, Field(ge=0, le=23, strict=True)]


class FounderItem(BaseModel):
    key: str
    industry: str               # `GET /ai/industries` 의 key
    label: str
    hint: str
    stores: int                 # 서울 상권 81곳의 같은 품목 가게 수(구역이 겹친 상권의 같은 가게는 한 번만)
    floor_known: int            # 그중 층이 적힌 가게 수
    first_floor_share: float | None
    visit: Visit                # 「손님이 어떻게 오나요」의 미리 고른 답 — 1층에 몰린 품목이면 passing
    ranked: bool                # False = 가게가 적어 상권 순서에는 쓰지 않는다(개수만 보인다)


class FounderItems(BaseModel):
    items: list[FounderItem]
    n: int                      # 가게를 센 상권 수
    as_of: list[str]
    note: str
    source: str


class DistrictMatchIn(BaseModel):
    """창업자가 고른 손님 · 시간 · 파는 것. 빈 칸은 조건에서 뺀다 — 기본값을 지어내지 않는다."""
    model_config = ConfigDict(extra="forbid")
    ages: Annotated[list[AgeBand], Field(max_length=6)] = []
    gender: Literal["female", "male"] | None = None
    # 여는 · 닫는 시각(0~23). 닫는 시각이 여는 시각보다 이르면 다음 날이고, 같으면 24시간이다
    open_hour: Hour | None = None
    close_hour: Hour | None = None
    peaks: Annotated[list[TimeBand], Field(max_length=2)] = []
    item: Annotated[str, Field(max_length=40)] | None = None
    visit: Visit | None = None
    # 같은 품목 가게의 비중이 높은 곳부터(many) · 낮은 곳부터(few) — 어느 쪽이 나은지는 자료로 정할 수 없어 창업자가 고른다
    item_order: Literal["many", "few"] = "many"


class MatchCondition(BaseModel):
    key: str
    label: str
    unit: Literal["pct", "ratio"]
    want: Literal["high", "low"]
    mean: float                 # 서울 상권 평균 — 값은 늘 이것과 나란히 읽는다
    splits_types: bool          # False = 상권 종류끼리는 차이가 거의 없어 종류 순서에 넣지 않았다


class MatchType(BaseModel):
    code: str
    name: str
    values: dict[str, float]    # 조건 key → 그 종류에 든 상권들의 평균
    district_ids: list[str]     # 조건과 닮은 순서


class MatchDistrict(BaseModel):
    id: str
    name: str
    gu: str
    type_code: str
    type_name: str
    type_is_manual: bool
    values: dict[str, float]
    ranks: dict[str, int]       # 조건 key → 서울 상권 중 몇 번째로 닮았나(1 = 가장 닮음 · want 방향)
    item_stores: int | None     # 같은 품목 가게 수(품목을 골랐을 때만)
    rent_1f_per_pyeong: float | None
    rent_shared: bool           # 가까운 상권의 임대료 통계를 빌려 쓴 값


class DistrictMatchOut(BaseModel):
    n: int                      # 견준 상권 수(유형이 있는 서울 서빙 상권)
    conditions: list[MatchCondition]    # 비었으면 고른 조건이 없어 순서를 매기지 않은 것이다
    types: list[MatchType]
    districts: list[MatchDistrict]
    note: str
    source: str
