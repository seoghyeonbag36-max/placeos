"""건물 관련 Pydantic 스키마."""
from pydantic import BaseModel


class HistoryItem(BaseModel):
    start_date: str
    end_date: str | None = None
    industry_type: str
    business_name: str
    source: str | None = None
    closure_reason_summary: str | None = None


class BuildingHistory(BaseModel):
    building_id: str
    # "localdata"(이 건물의 이력) / "localdata_lot"(지번 단위 — 같은 대지의 여러 동이 공유) / "none"
    history_source: str = "none"
    # 같은 지번을 공유하는 동 수. 2 이상이면 이력을 이 건물의 것이라고 말할 수 없다.
    lot_buildings: int | None = None
    history: list[HistoryItem]


class Closure(BaseModel):
    closed: str
    opened: str
    floors: list[int]               # 인허가 주소에 적힌 층(지하는 음수). 비었으면 층을 모르는 것이다
    business: str                   # 업태 — 비어 있을 수 있다
    name: str


class BuildingClosures(BaseModel):
    """이 지번에서 최근 `years` 년에 닫은 가게 가운데 내 업종(2026-12-24 · services/spot_facts). 업종을 묻지 않으면 전부다(2026-12-26).
    닫은 이유는 자료에 없다 — 폐업은 실패와 같지 않다."""
    as_of: str
    years: int
    kinds: list[str]                # 내 업종으로 센 묶음 이름. 비었으면 폐업 자료가 없는 업종이다(「폐업 없음」이 아니다)
    rows: list[Closure]
    others: int                     # 같은 지번에서 닫은 다른 업종 가게 수
