"""창업 후보 비용 계약. 미입력은 0원이 아닌 미확인이다."""
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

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
Won = Annotated[int, Field(gt=0, le=100_000_000, strict=True)]


class PayBand(BaseModel):
    """min 이상 max 미만(원). 끝 칸은 한쪽이 없다."""
    min: int | None
    max: int | None
    hubs: int                   # 건당 결제액이 이 칸에 드는 서울 상권 수


class FounderPay(BaseModel):
    """「손님이 한 번에 얼마쯤 낼까요」의 선택지 — 서울시 업종의 상권별 건당 결제액을 네 칸으로 나눈 것(2026-12-23)."""
    industry: str               # 견주는 서울시 업종 이름
    share: int | None           # 그 업종 가게 중 이 품목의 몫(%) — 거의 그 품목뿐인 업종이면 없다
    n: int                      # 값이 있는 상권 수
    bands: list[PayBand]


class FounderItem(BaseModel):
    key: str
    industry: str               # `GET /ai/industries` 의 key
    label: str
    hint: str
    stores: int                 # 서울 상권 81곳의 같은 품목 가게 수(구역이 겹친 상권의 같은 가게는 한 번만)
    floor_known: int            # 그중 층이 적힌 가게 수
    first_floor_share: float | None
    big_road_share: float | None    # 도로 접면을 아는 같은 품목 가게 가운데 대로변 필지에 있는 몫(2026-12-24)
    visit: Visit                # 「손님이 어떻게 오나요」의 미리 고른 답 — 1층에 몰린 품목이면 passing
    ranked: bool                # False = 가게가 적어 상권 순서에는 쓰지 않는다(개수만 보인다)
    pay: FounderPay | None      # 없으면 견줄 자료가 없는 품목이다 — 가격대를 묻지 않는다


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
    # 손님이 한 번에 내는 금액 — 견줄 자료가 없는 품목이면(`FounderItem.pay` 가 없다) 쓰지 않는다
    pay_min: Won | None = None
    pay_max: Won | None = None

    @model_validator(mode="after")
    def _pay_in_order(self) -> "DistrictMatchIn":
        if self.pay_min is not None and self.pay_max is not None and self.pay_min >= self.pay_max:
            raise ValueError("pay_min 은 pay_max 보다 작아야 합니다")
        return self


class SpotDistrict(BaseModel):
    rent: list[float] | None    # 층 묶음(지하 · 1층 · 2층 · 3층 · 4층 이상)마다 ㎡당 추정 월세(천원). 임대료 통계가 없는 상권은 None
    # (층 묶음 0~4, 대로변, 승강기, 확정, 그 층들의 면적(㎡), 내 업종 용도 점검의 갈래) — 대로변 · 승강기의 None 은 모름,
    # 갈래의 None 은 업종을 주지 않고 물은 것이다
    floors: list[tuple[int, bool | None, bool | None, bool, list[float], str | None]]


class FounderSpots(BaseModel):
    """자리 조건에 맞는 빈 층을 화면이 직접 세는 표(2026-12-24) — 층 · 면적 · 월세 상한 같은 답은 서버로 오지 않는다."""
    districts: dict[str, SpotDistrict]


class MatchCondition(BaseModel):
    key: str
    label: str
    unit: Literal["pct", "ratio", "won"]
    want: Literal["high", "low", "near"]
    mean: float                 # 서울 상권 평균 — 값은 늘 이것과 나란히 읽는다
    splits_types: bool          # False = 상권 종류끼리는 차이가 거의 없어 종류 순서에 넣지 않았다
    # near(가격대) 만 — 고른 범위와, 그 범위에 든 서울 상권의 비율(% · 금액이 없는 상권도 분모에 든다). 종류의 값은 금액 평균이 아니라 이 비율이다
    band: tuple[int | None, int | None] | None = None
    near_pct: float | None = None


class MatchType(BaseModel):
    code: str
    name: str
    values: dict[str, float]    # 조건 key → 그 종류에 든 상권들의 평균(near 는 고른 범위에 든 상권의 비율 %)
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
