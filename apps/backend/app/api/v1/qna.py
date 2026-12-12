"""Q&A 게시판 API(2026-12-11 사용자 지시 「고객센터에 문의하기를 '이메일로 문의하기' 말고 Q&A 게시판에 문의하기로」).

라우터를 둘로 나눈다(api/v1/router.py):
- `router`(`/qna`) — 읽기는 누구나 · 로그인 없이(로그인했으면 「내 질문」과 내 비밀글이 보인다).
  질문 쓰기 · 내 질문 지우기는 로그인한 사람만. 분석 사용이 아니라 사용량 계측(_tracked)을 걸지 않는다.
- `admin_router`(`/admin/qna`) — 전체 목록(비밀글 포함) · 답변 달기/고치기 · 지우기. 관리자 · 운영자만
  (`ADMIN_TOKEN` + `X-Admin-Token`). `/admin/*` 아래라 tests/test_admin_guard.py 가 헤더 없음 · 오답 · 미설정에서
  403 인지 함께 본다(fail-closed).
"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.v1.admin import require_admin
from app.core.db import get_db
from app.core.security import CurrentUser, Principal, get_current_user, get_optional_principal
from app.schemas.qna import AdminQuestion, AdminQuestionList, AnswerIn, QuestionDetail, QuestionIn, QuestionList
from app.services import qna as service

router = APIRouter()
admin_router = APIRouter()


def _viewer_id(principal: Principal | None = Depends(get_optional_principal)) -> str | None:
    """로그인했으면 그 사람 id, 아니면 None. 잘못된 토큰은 401 이다(조용히 익명으로 내리지 않는다 —
    화면은 401 이면 토큰을 지우고 다시 읽는다). 조직 API 키에는 사람이 없어 익명과 같다."""
    return principal.user.id if principal is not None and principal.user is not None else None


@router.get("", response_model=QuestionList)
def listing(page: int = Query(1, ge=1, le=10_000), mine: bool = False,
            viewer: str | None = Depends(_viewer_id), db: Session = Depends(get_db)) -> dict[str, Any]:
    return service.list_questions(db, viewer, page, mine)


@router.get("/{question_id}", response_model=QuestionDetail)
def detail(question_id: str, viewer: str | None = Depends(_viewer_id),
           db: Session = Depends(get_db)) -> dict[str, Any]:
    return service.get_question(db, question_id, viewer)


@router.post("", response_model=QuestionDetail, status_code=201)
def ask(body: QuestionIn, current: CurrentUser = Depends(get_current_user),
        db: Session = Depends(get_db)) -> dict[str, Any]:
    return service.create(db, current.user.id, body)


@router.delete("/{question_id}", status_code=204)
def remove(question_id: str, current: CurrentUser = Depends(get_current_user),
           db: Session = Depends(get_db)) -> Response:
    service.delete_own(db, question_id, current.user.id)
    return Response(status_code=204)


@admin_router.get("", response_model=AdminQuestionList, dependencies=[Depends(require_admin)])
def admin_listing(db: Session = Depends(get_db)) -> dict[str, Any]:
    return service.admin_list(db)


@admin_router.put("/{question_id}/answer", response_model=AdminQuestion, dependencies=[Depends(require_admin)])
def admin_answer(question_id: str, body: AnswerIn, db: Session = Depends(get_db)) -> dict[str, Any]:
    return service.answer(db, question_id, body)


@admin_router.delete("/{question_id}", status_code=204, dependencies=[Depends(require_admin)])
def admin_delete(question_id: str, db: Session = Depends(get_db)) -> Response:
    service.admin_delete(db, question_id)
    return Response(status_code=204)
