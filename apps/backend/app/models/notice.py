"""공지사항 — 2026-12-11 사용자 지시 「공지사항은 홈페이지 관리자, 운영자만 작성 가능하게끔」.

읽기는 누구나(`GET /api/v1/notices`), 쓰기 · 고치기 · 지우기는 관리자 · 운영자만(`/api/v1/admin/notices` · `ADMIN_TOKEN`).
받는 개인정보가 없다 — 작성자도 남기지 않는다(관리자 토큰은 사람을 가리지 않는다).

⚠ 표는 프로덕션(Neon)에 배포와 따로 수동으로 올린다(migrations/versions/e1f2a3b4c5d6_notices.py — 사용자가 그 턴에 명시할 때만).
   표가 아직 없는 DB 에서도 앱은 선다 — 읽기는 기본 공지(services/notices.SEED), 쓰기는 503 「준비 중」.
"""
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.models.auth import _now, _uuid


class Notice(Base):
    __tablename__ = "notices"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=_uuid)
    # 안내 · 업데이트 · 점검(schemas/notice.NoticeTag)
    tag: Mapped[str] = mapped_column(String(10))
    title: Mapped[str] = mapped_column(String(80))
    # 문단은 줄바꿈으로 나눈다 — 화면은 줄마다 한 문단으로 그린다(HTML 을 받지 않는다)
    body: Mapped[str] = mapped_column(String(2000))
    pinned: Mapped[bool] = mapped_column(Boolean, default=False)
    # 올린 날(한국 날짜) — 서버가 정한다. 지난 일을 그날 날짜로 거슬러 올리지 않는다(고쳐도 그대로)
    posted_on: Mapped[date] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
