"""공실 인근 교통 접근성 계약 — 제공사 값·공공데이터와 계산·추정을 구분한다.

도보시간은 TMAP 보행자 경로의 값이다. 실패하면 null 과 이유(status)만 남기고
직선거리·보행속도로 시간을 채우지 않는다.
"""
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator


class TravelPoint(BaseModel):
    lat: float = Field(ge=-90, le=90, allow_inf_nan=False, strict=True)
    lng: float = Field(ge=-180, le=180, allow_inf_nan=False, strict=True)


class TravelRequest(BaseModel):
    origin: TravelPoint
    destination: TravelPoint


class TravelResult(BaseModel):
    """제공사가 계산한 예상시간. `ok` 가 아니면 수치는 모두 null 이다."""
    mode: Literal["driving", "transit"]
    provider: Literal["kakao_mobility", "odsay"]
    status: Literal["ok", "not_configured", "no_route", "unsupported_route", "upstream_error", "quota_exceeded"]
    source: Literal["provider_estimate"] = "provider_estimate"
    # 차량은 현재 출발 기준, ODsay 도시내 경로는 시간표 기반이라 실시간 도착 보장이 아니다.
    time_basis: Literal["current_departure", "standard_route"]
    duration_seconds: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    distance_meters: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    fare_won: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    transfers: int | None = Field(default=None, ge=0)
    walk_seconds: float | None = Field(default=None, ge=0, allow_inf_nan=False)

    @model_validator(mode="after")
    def validate_status(self) -> "TravelResult":
        if self.status == "ok" and self.duration_seconds is None:
            raise ValueError("성공 응답에는 제공사 소요시간이 필요합니다.")
        if self.status != "ok" and any(value is not None for value in (
            self.duration_seconds, self.distance_meters, self.fare_won,
            self.transfers, self.walk_seconds,
        )):
            raise ValueError("실패 응답에 교통 수치를 채울 수 없습니다.")
        return self


class TravelResponse(BaseModel):
    origin: TravelPoint
    destination: TravelPoint
    queried_at: datetime
    results: list[TravelResult]


class AddressSearchRequest(BaseModel):
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=200)]


class AddressCandidate(BaseModel):
    address: str = Field(min_length=1)
    point: TravelPoint
    source: Literal["kakao_local"] = "kakao_local"


class AddressSearchResponse(BaseModel):
    status: Literal["ok", "no_results", "not_configured", "upstream_error", "quota_exceeded"]
    candidates: list[AddressCandidate] = Field(default_factory=list)


class AccessRequest(BaseModel):
    destination: TravelPoint


class WalkTime(BaseModel):
    """한 장소에서 공실까지의 보행 경로 값. `ok` 가 아니면 수치는 모두 null 이다."""
    status: Literal["ok", "not_configured", "no_route", "upstream_error", "quota_exceeded"]
    # tmap_pedestrian = TMAP 보행자 경로(키가 있을 때) · osrm_foot = OpenStreetMap 보행 경로(FOSSGIS OSRM 도보 서버 · 2026-11-10)
    source: Literal["tmap_pedestrian", "osrm_foot"] = "tmap_pedestrian"
    duration_seconds: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    distance_meters: float | None = Field(default=None, ge=0, allow_inf_nan=False)

    @model_validator(mode="after")
    def validate_status(self) -> "WalkTime":
        if self.status == "ok" and self.duration_seconds is None:
            raise ValueError("성공 응답에는 제공사 도보시간이 필요합니다.")
        if self.status != "ok" and (self.duration_seconds is not None or self.distance_meters is not None):
            raise ValueError("실패 응답에 도보 수치를 채울 수 없습니다.")
        return self


class WalkStep(BaseModel):
    """걸어오는 길의 한 토막 — 어느 쪽으로 꺾어 어느 길을 몇 m(OpenStreetMap 보행 경로)."""
    turn: Literal["start", "left", "right", "straight", "uturn"]
    name: str = ""          # 길 이름. 이름 없는 보행로는 빈 글
    meters: float = Field(ge=0, allow_inf_nan=False)


class AccessPlace(BaseModel):
    kind: Literal["subway", "bus_stop", "parking"]
    name: str = Field(min_length=1)
    # 지하철: 노선 목록 · 버스: 정류소 번호 없이 이용량 설명 · 주차장: 주소
    detail: str | None = None
    point: TravelPoint
    # 공실 좌표와 이 장소 좌표 사이 직선거리(m). 제공사 값이 아니라 좌표에서 계산한다. 지하철은 출구를 골랐으면 그 출구부터.
    straight_meters: float = Field(ge=0, allow_inf_nan=False)
    # 지하철·버스만. 주차장은 도보시간을 묻지 않는다.
    walk: WalkTime | None = None
    # 지하철만: 도보시간을 잰 출구 번호(2026-12-27). 출구 자료가 없는 역은 null 이고 역 대표 좌표 기준이다.
    exit_ref: str | None = None
    # 지하철·버스만: 내린 뒤 걸어오는 길. 경로를 못 받으면 빈 목록이다(도보시간과 따로 실패한다).
    guide: list[WalkStep] = Field(default_factory=list)
    # 버스만: 정류소 일평균 승차+하차 인원(교통카드 · 모든 노선 합)과 지나는 노선 수.
    daily_riders: int | None = Field(default=None, ge=0)
    route_count: int | None = Field(default=None, ge=0)
    route_numbers: list[str] = Field(default_factory=list)
    routes_as_of: str | None = None
    source: Literal["kakao_local", "seoul_open_data"]
    place_url: str | None = None


class AccessGroup(BaseModel):
    """한 종류(지하철·버스·주차장)의 결과. 한 종류가 실패해도 다른 종류를 숨기지 않는다."""
    status: Literal["ok", "no_results", "not_configured", "upstream_error", "quota_exceeded", "unavailable"]
    radius_meters: int
    items: list[AccessPlace] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_items(self) -> "AccessGroup":
        if self.status != "ok" and self.items:
            raise ValueError("실패·빈 결과에 항목을 채울 수 없습니다.")
        return self


class AccessResponse(BaseModel):
    destination: TravelPoint
    queried_at: datetime
    subway: AccessGroup
    bus_stops: AccessGroup
    parking: AccessGroup
    # 버스 이용량 산출 기간(없으면 null). 화면이 기준 시점을 밝히는 데 쓴다.
    bus_window: dict[str, str | int] | None = None
