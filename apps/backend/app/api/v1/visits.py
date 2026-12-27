"""방문자 현장 확인(2026-12-27 · 보고서 추가 1) — 읽기 · 누르기. 로그인이 필요 없고, 토큰이 와도 읽지 않는다(누가 눌렀는지 남기지 않는다).

⚠ 누른 자리를 **주소에 싣지 않는다**(본문으로만). 주소는 호스팅의 접속 기록(IP · 시각)에 남아 「누가 어디를 가 봤나」가 거기서 이어진다.
"""
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.services import visit_checks

router = APIRouter()

Seen = Literal["empty", "open", "unsure"]


class Pressed(BaseModel):
    """앞에 누른 답과 달 — 그 브라우저가 스스로 기억한 값이다."""
    model_config = ConfigDict(extra="forbid")

    seen: Seen
    month: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")


class VisitIn(BaseModel):
    """어느 층이 어땠나뿐이다 — 이름 · 글 · 사진 · 위치 · 기기를 실을 칸을 만들지 않는다(다른 칸이 오면 422)."""
    model_config = ConfigDict(extra="forbid")

    district_id: str = Field(min_length=1, max_length=64)
    building_id: str = Field(min_length=1, max_length=64)
    floor: int = Field(ge=-20, le=200)
    seen: Seen
    was: Pressed | None = None


@router.get("/{building_id}")
def visits(building_id: str, db: Session = Depends(get_db)) -> dict:
    """그 건물의 층마다 방문자가 누른 수. 표가 없는 DB 는 `ready: false` — 화면은 묻지 않는다."""
    ready = visit_checks.table_ready(db)
    return {"ready": ready, "floors": visit_checks.of_building(db, building_id) if ready else {}}


@router.post("")
def press(body: VisitIn, db: Session = Depends(get_db)) -> dict:
    """한 번 눌렀다 — 화면에 보이는 빈 층만 받는다. 고쳐 누르면 앞의 것을 뺀다."""
    if not visit_checks.table_ready(db):
        raise HTTPException(status_code=503, detail="현장 확인을 준비하고 있어요")
    if visit_checks.vacant_unit(body.district_id, body.building_id, body.floor) is None:
        raise HTTPException(status_code=404, detail="지금 빈 층 목록에 없는 층이에요")
    month = visit_checks.add(db, district_id=body.district_id, building_id=body.building_id, floor=body.floor, seen=body.seen,
                             was=(body.was.seen, body.was.month) if body.was else None)
    return {"ready": True, "month": month, "floors": visit_checks.of_building(db, body.building_id)}
