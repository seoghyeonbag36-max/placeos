"""공지사항 API(2026-12-11 사용자 지시 「공지사항은 홈페이지 관리자, 운영자만 작성 가능하게끔」).

라우터를 둘로 나눈다(api/v1/router.py):
- `router`(`/notices`) — 읽기. 누구나 · 로그인 없이. 분석 사용이 아니라 사용량 계측(_tracked)을 걸지 않는다.
- `admin_router`(`/admin/notices`) — 쓰기 · 고치기 · 지우기. 관리자 · 운영자만(`ADMIN_TOKEN` + `X-Admin-Token`).
  `/admin/*` 아래라 tests/test_admin_guard.py 가 헤더 없음 · 오답 · 미설정에서 403 인지 함께 본다(fail-closed).
"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.v1.admin import require_admin
from app.core.db import get_db
from app.schemas.notice import NoticeIn, NoticeList, NoticeOut, NoticePatch
from app.services import notices as service

router = APIRouter()
admin_router = APIRouter()


@router.get("", response_model=NoticeList)
def listing(db: Session = Depends(get_db)) -> dict[str, Any]:
    return service.list_notices(db)


@admin_router.post("", response_model=NoticeOut, status_code=201, dependencies=[Depends(require_admin)])
def create(body: NoticeIn, db: Session = Depends(get_db)) -> dict[str, Any]:
    return service.create(db, body)


@admin_router.patch("/{notice_id}", response_model=NoticeOut, dependencies=[Depends(require_admin)])
def update(notice_id: str, body: NoticePatch, db: Session = Depends(get_db)) -> dict[str, Any]:
    return service.update(db, notice_id, body)


@admin_router.delete("/{notice_id}", status_code=204, dependencies=[Depends(require_admin)])
def delete(notice_id: str, db: Session = Depends(get_db)) -> Response:
    service.delete(db, notice_id)
    return Response(status_code=204)
