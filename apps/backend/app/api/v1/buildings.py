"""건물 관련 엔드포인트 — 공실 히스토리."""
import asyncio

from fastapi import APIRouter, HTTPException, Query
from starlette.concurrency import run_in_threadpool

from app.schemas.building import BuildingClosures, BuildingHistory
from app.schemas.candidate_review import CandidateReview
from app.services import candidate_review, use_check
from app.schemas.renewal import BuildingTwin
from app.services import building_energy_live, building_floors, building_ledger_live, building_twin, spot_facts, store_units, twin_roads
from app.services.building_history import get_history

router = APIRouter()


@router.get("/{building_id}/candidate-review", response_model=CandidateReview)
async def get_candidate_review(
    building_id: str,
    district: str = Query(..., min_length=1, max_length=40),
    unit_id: str | None = Query(None, max_length=120),
    industry: str | None = Query(None, max_length=20, description="내 업종(services/business_fit key) — 주면 층 입점 점검"),
    item: str | None = Query(None, max_length=40, description="품목(GET /founder/items 의 key) — 자리 상세의 점검과 같은 답이 나오게 같이 넘긴다"),
    use_m2: float | None = Query(None, gt=0, le=100_000, description="쓰려는 면적의 위쪽 끝"),
) -> CandidateReview:
    """선택한 자리의 공적 자료. 입점 허가 판정이나 사용자 확인 완료를 생성하지 않는다."""
    if industry is not None and industry not in use_check.INDUSTRY_ACTS:
        raise HTTPException(status_code=400, detail=f"unknown industry: {industry}")
    if item and not (industry and use_check.catalog_item(industry, item)):
        raise HTTPException(status_code=400, detail=f"unknown item: {item}")
    result = await run_in_threadpool(candidate_review.review, district, building_id, unit_id, industry, item, use_m2)
    if result is None:
        raise HTTPException(status_code=404, detail="선택한 건물·층을 현재 자료에서 확인할 수 없습니다")
    return result


@router.get("/{building_id}/history", response_model=BuildingHistory)
async def get_building_history(building_id: str) -> BuildingHistory:
    """Return LocalData licensing history for a building."""
    if not building_id:
        raise HTTPException(status_code=404, detail="Building not found")
    history, history_source, lot_buildings = get_history(building_id)
    return BuildingHistory(
        building_id=building_id,
        history_source=history_source,
        lot_buildings=lot_buildings,
        history=history,
    )


@router.get("/{building_id}/closures", response_model=BuildingClosures)
def get_building_closures(
    building_id: str,
    industry: str | None = Query(None, min_length=1, max_length=20, description="비우면 업종을 가리지 않고 전부(2026-12-26 · Page 2단계)"),
    item: str | None = Query(None, max_length=40, description="품목(GET /founder/items 의 key)"),
) -> dict:
    """이 지번에서 닫은 가게 — 내 업종은 줄마다, 나머지는 수만. 서울 빈 층이 있는 지번만 있다."""
    if (industry and industry not in use_check.INDUSTRY_ACTS) or (item and not (industry and use_check.catalog_item(industry, item))):
        raise HTTPException(status_code=400, detail=f"unknown industry or item: {industry} {item or ''}")
    out = spot_facts.closures(building_floors.pnu_of(building_id), item or industry)
    if out is None:
        raise HTTPException(status_code=404, detail="이 지번의 폐업 자료가 없습니다")
    return out


@router.get("/{building_id}/twin", response_model=BuildingTwin)
async def get_building_twin(
    building_id: str,
    district: str = Query(..., min_length=1, max_length=40),
    live: bool = Query(True, description="false 면 Gold 만 읽는다 — 도로 타일 · 대장 실시간 · 상가정보를 부르지 않는다"),
) -> dict:
    """3D 트윈 입력 — 실측 외곽선 · 층별 상태(`/floor-vacancies` 와 같은 근거) · 주변 건물 · 기준별 공실률
    · 주변 실제 도로(OSM · 폭은 추정). 도로를 못 받아도 트윈은 그대로 나간다(`roads_error`).

    `live=false`(2026-12-24)는 화면 오른쪽 무대가 쓴다 — 건물을 고를 때마다 부르는 자리라 바깥 API 를 부르지 않는다
    (건축HUB · 도로 타일의 하루 한도와 1~8초 기다림). 트윈 창은 지금처럼 전부 받는다."""
    out = building_twin.twin(district, building_id)
    if out is None:
        raise HTTPException(status_code=404, detail=f"unknown building: {building_id}")
    if not live:
        return out
    # 도로 타일 · 대장 실시간 조회는 블로킹 네트워크 호출 — 스레드풀에서 동시에 부른다(느린 쪽만큼만 기다린다).
    pnu = building_floors.pnu_of(out.get("id") or building_id)
    roads, ledger, stores = await asyncio.gather(
        run_in_threadpool(twin_roads.roads_for_twin, out["lat"], out["lng"], out.get("ring"), out.get("road_addr")),
        run_in_threadpool(building_ledger_live.ledger, pnu),
        run_in_threadpool(store_units.stores_for, district, pnu, out["lat"], out["lng"], out.get("ring")),
    )
    out.update(roads)
    out["ledger_live"] = ledger
    # 상가정보 점포를 층 · 호실에 단다(호실 대조는 호수가 있을 때만 — 실시간 또는 재빌드한 Gold)
    out["stores_live"] = store_units.annotate(out["floors"], stores)
    return out


@router.get("/{building_id}/energy")
async def get_building_energy(
    building_id: str,
    kind: str = Query("gas", pattern="^(gas|electricity)$"),
) -> dict:
    """그 건물 지번의 월별 가스(또는 전기) 사용량 — 건축HUB 건물에너지정보 실시간(2026-11-09).

    트윈과 따로 부른다 — 한 달씩 물으면 최대 18콜이라 트윈 창이 그만큼 기다리지 않게 한다. 늘 200 이고,
    활용신청 전 · 키 없음 · 원천 장애는 `status` 와 `error` 로 밝힌다(`services/building_energy_live`)."""
    return await run_in_threadpool(building_energy_live.energy, building_floors.pnu_of(building_id), kind)


@router.get("/{building_id}/model")
async def get_building_model(building_id: str) -> dict[str, str]:
    """glTF 경로를 만들어 돌려주는 **stub** — 지금은 부르는 곳이 없다.

    프론트도 테스트도 부르지 않고, `/static/models/*.glb` 는 **한 번도 존재한 적이 없다**(경로를
    문자열로 조립해 돌려줄 뿐 파일 유무를 확인하지 않는다).

    2026-10-27 사용자 결정으로 계획상가(집합건물)는 3D 디지털 트윈이 맡는다(CLAUDE.md §3D 디지털 트윈 ·
    docs/feature-posting.md §0-V). 그 형상 원천이 정해지면 이 자리를 실제 파일·형상으로 채우거나 바꾼다 —
    그 전에는 화면이 이 경로를 실측 모델로 읽게 하지 말 것.
    """
    return {"building_id": building_id, "model_url": f"/static/models/{building_id}.glb"}
