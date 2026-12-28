"""단계가 열린 횟수의 하루 합계 — docs/decision-service-report-order-2026-12-26.md(추가 5).

한 줄 = (한국 날짜 · 단계 이름 · 횟수). 누가 열었는지, 어떤 상권 · 건물이었는지, 적은 내용, IP · 기기 · 시각은 담을 칸이 없다.

⚠ 표는 프로덕션(Neon)에 배포와 따로 수동으로 올린다(migrations/versions/a3b4c5d6e7f8_step_counts.py — 사용자가 그 턴에 명시할 때만).
   표가 아직 없는 DB 에서도 앱은 선다 — 세기는 조용히 버리고 관리자 화면은 「준비 중」이다.
"""
from datetime import date

from sqlalchemy import Date, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class StepCount(Base):
    __tablename__ = "step_counts"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    step: Mapped[str] = mapped_column(String(32), primary_key=True)
    n: Mapped[int] = mapped_column(Integer)
