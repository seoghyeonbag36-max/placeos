"""창업 준비 API — 후보 비용 검토 · 창업자 조건으로 상권 고르기."""
from fastapi import APIRouter, HTTPException
from app.schemas.founder import CandidateCosts, CostAssessment, DistrictMatchIn, DistrictMatchOut, FounderItems, FounderSpots
from app.services import district_match, founder_spots
from app.services.founder import assess_costs

router = APIRouter()


@router.post("/costs", response_model=CostAssessment)
def costs(body: CandidateCosts) -> CostAssessment:
    return assess_costs(body)


@router.get("/items", response_model=FounderItems)
def items() -> dict:
    """「무엇을 파나요」 — 분야별 품목과 서울 상권 81곳의 가게 수."""
    return district_match.items()


@router.get("/spots", response_model=FounderSpots)
def spots() -> dict:
    """「어떤 자리를 찾으세요?」 — 서울 상권 81곳의 빈 층을 층 · 대로변 · 승강기 · 확정 여부로 묶은 표. 세는 것은 화면이 한다."""
    return founder_spots.table()


@router.post("/district-match", response_model=DistrictMatchOut)
def match_districts(body: DistrictMatchIn) -> dict:
    """손님 · 시간 · 파는 것 → 닮은 상권 종류(T1~T10)와 상권. 매출 · 생존 예측이 아니다."""
    if body.item and not district_match.known_item(body.item):
        raise HTTPException(status_code=404, detail="모르는 품목입니다")
    return district_match.match(body)
