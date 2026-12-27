"""방문자 현장 확인의 달마다 합계 — docs/decision-service-report-order-2026-12-26.md(추가 1).

한 줄 = (지번 · 층 · 본 상태 · 달 · 횟수). 누가 눌렀는지, 위치, 기기, IP, 날짜 · 시각은 담을 칸이 없다.
`district_id` 는 그 층을 어느 상권 화면에서 처음 눌렀는지다 — 운영자가 상권별로 볼 때만 쓴다(구역이 겹쳐도 한 층은 한 상권에서만 센다).

⚠ 표는 프로덕션(Neon)에 배포와 따로 수동으로 올린다(migrations/versions/b4c5d6e7f8a9_visit_checks.py — 사용자가 그 턴에 명시할 때만).
   표가 아직 없는 DB 에서는 화면이 묻지 않는다(GET 이 `ready: false`).
"""
from sqlalchemy import Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class VisitCheck(Base):
    __tablename__ = "visit_checks"

    pnu: Mapped[str] = mapped_column(String(24), primary_key=True)
    floor: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    seen: Mapped[str] = mapped_column(String(8), primary_key=True)
    month: Mapped[str] = mapped_column(String(7), primary_key=True)
    district_id: Mapped[str] = mapped_column(String(64))
    n: Mapped[int] = mapped_column(Integer)
