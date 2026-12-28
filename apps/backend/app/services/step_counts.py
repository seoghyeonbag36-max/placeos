"""단계가 열린 횟수 — 하루 합계만 더한다(보고서 추가 5 · docs/decision-service-report-order-2026-12-26.md).

「누가 봤나」가 아니라 「이 단계가 오늘 몇 번 열렸나」다. 이름은 고정 목록에서만 받고, 이름 말고는 아무것도 받지 않는다.

읽을 때 반드시 아는 것
- **열린 횟수이지 사람 수가 아니다.** 한 사람이 세 번 열면 3이다. 앞 단계보다 많을 수도 있다(중간 주소로 바로 연 경우).
- **브라우저가 스스로 알린 값**이라 부풀릴 수 있다(api/v1/metrics.py §신뢰 경계) — 제품 신호이지 KPI 판정이 아니다.
- 로그인한 사람도 똑같이 센다 — 계정 · 조직과 잇지 않는다. 사용량 계측(track_access) · KPI③ 과도 섞이지 않는다.
"""
from __future__ import annotations

from datetime import timedelta
from typing import Any

from sqlalchemy import inspect, select
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.orm import Session

from app.models.step_count import StepCount
from app.services.notices import today_kst

# 이름은 프런트 lib/stepCount.ts 와 같아야 한다(tests/test_step_counts.py 가 대조) — 갈리면 조용히 버려진다.
STEPS: tuple[str, ...] = (
    # 질문 8
    "q-start", "q-customer", "q-hours", "q-product", "q-price", "q-district-types", "q-spot", "q-matched",
    # Platform 6 · Page 7 · Proposal 12
    "platform-pick", "platform-identity", "platform-audience", "platform-voice", "platform-sites", "platform-done",
    "page-list", "page-floors", "page-fit", "page-access", "page-look", "page-compare", "page-done",
    "proposal-place", "proposal-shop", "proposal-price", "proposal-term", "proposal-run", "proposal-work",
    "proposal-party", "proposal-etc", "proposal-review", "proposal-preview", "proposal-send", "proposal-match",
    # 단계 사이의 움직임 — 보고서 「확인하는 법」이 쓰는 것만
    "start-picked", "start-result", "matched-next", "matched-next-many", "platform-change", "page-fit-next", "page-fit-back",
    "need-filled", "need-kept", "sheet-open", "sheet-print", "contract-open", "contract-check",
    "link-in", "link-change", "owner-home", "owner-login", "owner-sheet",
)
_KNOWN = frozenset(STEPS)
MAX_DAYS = 90
NOTE = ("열린 횟수의 하루 합계입니다 — 사람 수가 아닙니다(한 사람이 여러 번 열면 여러 번 셉니다). "
        "브라우저가 알린 값이라 판정이 아니라 방향을 보는 데 씁니다.")


def add(db: Session, step: str) -> None:
    """그날 그 단계에 1을 더한다. 모르는 이름 · 표나 DB 가 없는 환경은 조용히 버린다 — 세기가 화면을 막지 않는다."""
    if step not in _KNOWN:
        return
    try:
        insert = {"postgresql": postgresql.insert, "sqlite": sqlite.insert}[db.get_bind().dialect.name]
        db.execute(insert(StepCount).values(day=today_kst(), step=step, n=1)
                   .on_conflict_do_update(index_elements=["day", "step"], set_={"n": StepCount.n + 1}))
        db.commit()
    except Exception:      # noqa: BLE001 — 표가 없거나 DB 에 닿지 못한다
        db.rollback()


def summary(db: Session, days: int) -> dict[str, Any]:
    """최근 `days` 일의 날짜 목록과 단계별 횟수(날짜 순서대로). 한 번도 안 열린 단계는 0 으로 채운다."""
    today = today_kst()
    span = [today - timedelta(days=i) for i in range(max(1, min(days, MAX_DAYS)) - 1, -1, -1)]
    ready = inspect(db.connection()).has_table(StepCount.__tablename__)
    got = {(r.day, r.step): r.n for r in db.scalars(select(StepCount).where(StepCount.day >= span[0]))} if ready else {}
    return {"ready": ready, "days": [d.isoformat() for d in span], "note": NOTE,
            "counts": {s: [got.get((d, s), 0) for d in span] for s in STEPS}}
