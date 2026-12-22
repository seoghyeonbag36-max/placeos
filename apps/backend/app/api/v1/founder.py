"""창업 준비 API — 후보 비용 검토 · 창업자 조건으로 상권 고르기."""
from fastapi import APIRouter, HTTPException
from app.schemas.founder import CandidateCosts, CostAssessment, DistrictMatchIn, DistrictMatchOut, FounderItems
from app.services import district_match
from app.services.founder import assess_costs

router = APIRouter()


@router.post("/costs", response_model=CostAssessment)
def costs(body: CandidateCosts) -> CostAssessment:
    return assess_costs(body)


@router.get("/items", response_model=FounderItems)
def items() -> dict:
    """「무엇을 파나요」 — 분야별 품목과 서울 상권 81곳의 가게 수."""
    return district_match.items()


@router.post("/district-match", response_model=DistrictMatchOut)
def match_districts(body: DistrictMatchIn) -> dict:
    """손님 · 시간 · 파는 것 → 닮은 상권 종류(T1~T10)와 상권. 매출 · 생존 예측이 아니다."""
    if body.item and not district_match.known_item(body.item):
        raise HTTPException(status_code=404, detail="모르는 품목입니다")
    return district_match.match(body)
