"""Q&A 게시판 — 질문은 로그인한 사람, 읽기는 누구나(비밀글은 쓴 사람과 운영자만), 답변은 관리자 · 운영자만
(2026-12-11 · docs/decision-qna-board-2026-12-11.md).

- 순서: 목록은 최근 질문이 위 · 관리자 화면은 답변 대기가 먼저.
- 쓴 사람은 화면에 보이지 않는다 — 「내 질문」 표시 · 비밀글 열람 · 지우기 · 탈퇴 시 파기(remove_for_user)에만 쓴다.
- 한 사람이 하루(한국 날짜)에 올릴 수 있는 질문은 DAILY_MAX 건 — 넘으면 429.
- 답변의 「중개」는 부정문으로만(직거래 연결 규칙 — 공지와 같은 판정 services/notices.brokerage_wording_ok).
  질문은 이용자가 쓰는 글이라 이 검사를 하지 않는다(「중개도 해 주나요?」를 물을 수 있어야 답할 수 있다).
- 표가 없는 DB(배포는 자동, 마이그레이션은 수동): 목록은 빈 목록 + ready=False, 그 밖은 503 「준비 중」.
"""
from __future__ import annotations

from datetime import datetime, time, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy import case, delete, func, inspect, select
from sqlalchemy.orm import Session

from app.models.qna import QnaQuestion
from app.schemas.qna import AnswerIn, QuestionIn
from app.services.notices import BROKERAGE_RULE, KST, brokerage_wording_ok, paragraphs, today_kst

PER_PAGE = 20
DAILY_MAX = 5
# 관리자 화면은 답변 대기를 먼저 세운 뒤 이만큼만 그린다(대기 건수는 따로 전부 센다)
ADMIN_LIMIT = 200

NOT_READY = "Q&A 게시판은 준비 중입니다 — Q&A 표(DB 마이그레이션 f2a3b4c5d6e7)를 먼저 적용해야 합니다"
NOT_FOUND = "그런 질문이 없습니다"
SECRET_ONLY = "비밀글은 쓴 사람만 볼 수 있습니다"
NOT_MINE = "내가 쓴 질문만 지울 수 있습니다"
DAILY_LIMIT = f"질문은 하루 {DAILY_MAX}건까지 올릴 수 있습니다 — 내일 다시 올려 주세요"
LOGIN_FOR_MINE = "내 질문만 보려면 로그인해야 합니다"


def table_ready(db: Session) -> bool:
    return inspect(db.connection()).has_table(QnaQuestion.__tablename__)


def _ready(db: Session) -> None:
    if not table_ready(db):
        raise HTTPException(503, NOT_READY)


def _utc(dt: datetime) -> datetime:
    # SQLite 는 시간대를 저장하지 않는다 — 서버는 늘 UTC 로 쓰므로 시간대가 없으면 UTC 로 읽는다
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _kst_date(dt: datetime | None) -> str | None:
    return None if dt is None else _utc(dt).astimezone(KST).date().isoformat()


def _mine(row: QnaQuestion, viewer_id: str | None) -> bool:
    return viewer_id is not None and row.user_id == viewer_id


def _summary(row: QnaQuestion, viewer_id: str | None) -> dict[str, Any]:
    mine = _mine(row, viewer_id)
    return {"id": row.id, "date": _kst_date(row.created_at),
            "title": None if row.is_secret and not mine else row.title,
            "secret": bool(row.is_secret), "mine": mine, "answered": row.answer is not None}


def _detail(row: QnaQuestion, viewer_id: str | None) -> dict[str, Any]:
    return {"id": row.id, "date": _kst_date(row.created_at), "title": row.title, "body": paragraphs(row.body),
            "secret": bool(row.is_secret), "mine": _mine(row, viewer_id), "answered": row.answer is not None,
            "answer": paragraphs(row.answer or ""), "answer_date": _kst_date(row.answered_at)}


def _admin(row: QnaQuestion) -> dict[str, Any]:
    return {"id": row.id, "date": _kst_date(row.created_at), "title": row.title, "body": paragraphs(row.body),
            "secret": bool(row.is_secret), "answered": row.answer is not None, "answer": row.answer or "",
            "answer_date": _kst_date(row.answered_at)}


def _get(db: Session, question_id: str) -> QnaQuestion:
    row = db.get(QnaQuestion, question_id)
    if row is None:
        raise HTTPException(404, NOT_FOUND)
    return row


def list_questions(db: Session, viewer_id: str | None, page: int = 1, only_mine: bool = False) -> dict[str, Any]:
    if only_mine and viewer_id is None:
        raise HTTPException(401, LOGIN_FOR_MINE)
    if not table_ready(db):
        return {"items": [], "ready": False, "total": 0, "page": page, "per_page": PER_PAGE}
    where = [QnaQuestion.user_id == viewer_id] if only_mine else []
    total = db.execute(select(func.count()).select_from(QnaQuestion).where(*where)).scalar_one()
    rows = db.execute(select(QnaQuestion).where(*where)
                      .order_by(QnaQuestion.created_at.desc(), QnaQuestion.id)
                      .offset((page - 1) * PER_PAGE).limit(PER_PAGE)).scalars().all()
    return {"items": [_summary(r, viewer_id) for r in rows], "ready": True,
            "total": total, "page": page, "per_page": PER_PAGE}


def get_question(db: Session, question_id: str, viewer_id: str | None) -> dict[str, Any]:
    _ready(db)
    row = _get(db, question_id)
    if row.is_secret and not _mine(row, viewer_id):
        raise HTTPException(403, SECRET_ONLY)
    return _detail(row, viewer_id)


def create(db: Session, user_id: str, data: QuestionIn) -> dict[str, Any]:
    _ready(db)
    start = datetime.combine(today_kst(), time.min, tzinfo=KST).astimezone(timezone.utc)
    today = db.execute(select(func.count()).select_from(QnaQuestion)
                       .where(QnaQuestion.user_id == user_id, QnaQuestion.created_at >= start)).scalar_one()
    if today >= DAILY_MAX:
        raise HTTPException(429, DAILY_LIMIT)
    row = QnaQuestion(user_id=user_id, title=data.title, body=data.body, is_secret=data.secret,
                      created_at=datetime.now(timezone.utc))
    db.add(row)
    db.commit()
    db.refresh(row)
    return _detail(row, user_id)


def delete_own(db: Session, question_id: str, user_id: str) -> None:
    _ready(db)
    row = _get(db, question_id)
    if row.user_id != user_id:
        raise HTTPException(403, NOT_MINE)
    db.delete(row)
    db.commit()


def remove_for_user(db: Session, user_id: str) -> None:
    """탈퇴 — 그 사람이 쓴 질문과 거기 달린 답변을 지운다(커밋은 부르는 쪽 · auth_service.delete_account)."""
    if table_ready(db):
        db.execute(delete(QnaQuestion).where(QnaQuestion.user_id == user_id))


def admin_list(db: Session) -> dict[str, Any]:
    if not table_ready(db):
        return {"items": [], "ready": False, "waiting": 0, "total": 0}
    waiting = db.execute(select(func.count()).select_from(QnaQuestion)
                         .where(QnaQuestion.answer.is_(None))).scalar_one()
    total = db.execute(select(func.count()).select_from(QnaQuestion)).scalar_one()
    rows = db.execute(select(QnaQuestion)
                      .order_by(case((QnaQuestion.answer.is_(None), 0), else_=1),
                                QnaQuestion.created_at.desc(), QnaQuestion.id)
                      .limit(ADMIN_LIMIT)).scalars().all()
    return {"items": [_admin(r) for r in rows], "ready": True, "waiting": waiting, "total": total}


def answer(db: Session, question_id: str, data: AnswerIn) -> dict[str, Any]:
    _ready(db)
    row = _get(db, question_id)
    if not brokerage_wording_ok(data.answer):
        raise HTTPException(422, BROKERAGE_RULE)
    row.answer = data.answer
    row.answered_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(row)
    return _admin(row)


def admin_delete(db: Session, question_id: str) -> None:
    _ready(db)
    row = _get(db, question_id)
    db.delete(row)
    db.commit()
