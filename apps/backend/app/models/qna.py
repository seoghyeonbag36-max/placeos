"""Q&A 게시판 — 2026-12-11 사용자 지시 「고객센터에 문의하기를 '이메일로 문의하기' 말고 Q&A 게시판에 문의하기로」.

질문은 로그인한 사람이 쓰고(`POST /api/v1/qna`), 읽기는 누구나다(`GET /api/v1/qna` · 비밀글은 쓴 사람과 운영자만).
답변은 관리자 · 운영자만 단다(`/api/v1/admin/qna` · `ADMIN_TOKEN`) — 답변을 쓴 운영자는 남기지 않는다.
쓴 사람(user_id)은 화면에 보이지 않는다 — 「내 질문」 표시 · 비밀글 열람 · 지우기 · 탈퇴 시 파기에만 쓴다.

⚠ 표는 프로덕션(Neon)에 배포와 따로 수동으로 올린다(migrations/versions/f2a3b4c5d6e7_qna_questions.py — 사용자가 그 턴에 명시할 때만).
   표가 아직 없는 DB 에서도 앱은 선다 — 목록은 빈 목록과 ready=false(화면은 「준비 중 · 그동안은 이메일로」), 쓰기는 503 「준비 중」.
"""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.auth import _now, _uuid


class QnaQuestion(Base):
    __tablename__ = "qna_questions"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    # 쓴 계정 — 화면에는 보이지 않는다(「내 질문」 · 비밀글 열람 · 지우기 · 탈퇴 시 파기에만)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(100))
    # 문단은 줄바꿈으로 나눈다 — 화면은 줄마다 한 문단으로 그린다(HTML 을 받지 않는다)
    body: Mapped[str] = mapped_column(String(2000))
    # 비밀글 — 쓴 사람과 운영자만 본다(목록에는 「비밀글입니다」만)
    is_secret: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    # 운영자 답변(관리자 토큰) — 없으면 「답변 대기」. 고치면 답변 시각도 바뀐다
    answer: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
