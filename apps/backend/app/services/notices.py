"""공지사항 — 읽기는 누구나, 쓰기는 관리자 · 운영자만(2026-12-11 · docs/decision-notices-admin-only-2026-12-11.md).

- 순서: 고정 → 올린 날 최근 → 같은 날이면 나중에 올린 것이 위.
- 올린 날(posted_on)은 서버가 한국 날짜로 정한다 — 지난 일을 그날 날짜로 거슬러 올리지 않는다(고쳐도 그대로).
- 「중개」는 부정문으로만(직거래 연결 규칙 — 공인중개사법) — 공지는 사람이 쓰는 공개 문구라 저장할 때 서버가 본다.
- 표가 없는 DB(배포는 자동, 마이그레이션은 수동): 읽기는 SEED, 쓰기는 503 「준비 중」. SEED 는 마이그레이션이
  처음 넣는 세 건과 같다(tests/test_notices.py 가 대조) — 표가 생겨도 화면이 바뀌지 않는다.
"""
from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from app.models.notice import Notice
from app.schemas.notice import NoticeIn, NoticePatch

# 「오늘」은 한국 날짜다(services/direct_connect 와 같은 이유 — 서머타임이 없어 고정 +9)
KST = timezone(timedelta(hours=9))

NOT_READY = "공지 쓰기는 준비 중입니다 — 공지 표(DB 마이그레이션 e1f2a3b4c5d6)를 먼저 적용해야 합니다"
NOT_FOUND = "그런 공지가 없습니다"
BROKERAGE_RULE = ("「중개」는 「중개를 하지 않습니다」처럼 부정문으로만 쓸 수 있습니다 — "
                  "PlaceOS 는 중개를 하지 않습니다(직거래 연결 규칙)")

# 마이그레이션 e1f2a3b4c5d6 이 처음 넣는 세 건과 같아야 한다(같은 id · 글자 · 순서).
SEED: tuple[dict[str, Any], ...] = (
    {
        "id": "pilot-terms", "date": "2026-12-11", "tag": "안내", "pinned": True,
        "title": "시범 운영 중입니다 — 결제 없이 쓰고, 수수료를 받지 않습니다",
        "body": [
            "지금은 시범 운영 중이라 결제 없이 쓸 수 있습니다. 요금은 아직 정해지지 않았고, 정해지기 전에는 결제를 요구하지 않습니다.",
            "PlaceOS 는 부동산 중개를 하지 않으며 중개보수 · 성사 수수료를 받지 않습니다. 계약은 건물주와 창업자가 직접 합니다.",
        ],
    },
    {
        "id": "landing-signed-in", "date": "2026-12-11", "tag": "업데이트", "pinned": False,
        "title": "로그인해도 첫 화면이 같습니다",
        "body": [
            "구글 · 네이버 · 카카오 어느 계정으로 로그인해도 첫 화면은 로그인 전과 같은 소개 화면입니다.",
            "로그인하면 위쪽 「로그인」 자리에 「내 정보」가, 「이미 계정이 있어요」 자리에 「이어서 하기」가 보입니다. "
            "「이어서 하기」를 누르면 하던 곳으로 갑니다 — 건물주로 시작했다면 「내 건물」, 그 밖에는 홈입니다.",
        ],
    },
    {
        "id": "notice-open", "date": "2026-12-11", "tag": "안내", "pinned": False,
        "title": "공지사항을 엽니다",
        "body": [
            "PlaceOS 의 바뀐 점과 점검 안내를 이곳에 올립니다.",
            "궁금한 점은 고객센터의 자주 묻는 것을 보거나 이메일로 문의해 주세요.",
        ],
    },
)

_SENTENCE = re.compile(r"[.!?。\n]+")
_NEGATION = ("않", "아니", "아닙")


def brokerage_wording_ok(text: str) -> bool:
    """「중개」가 든 문장마다 부정 표현(않 · 아니 · 아닙)이 같은 문장에 있어야 한다."""
    return all(any(n in s for n in _NEGATION) for s in _SENTENCE.split(text) if "중개" in s)


def today_kst() -> date:
    return datetime.now(KST).date()


def table_ready(db: Session) -> bool:
    return inspect(db.connection()).has_table(Notice.__tablename__)


def paragraphs(body: str) -> list[str]:
    return [line.strip() for line in body.splitlines() if line.strip()]


def _out(row: Notice) -> dict[str, Any]:
    return {"id": row.id, "date": row.posted_on.isoformat(), "tag": row.tag, "title": row.title,
            "body": paragraphs(row.body), "pinned": bool(row.pinned)}


def list_notices(db: Session) -> dict[str, Any]:
    if not table_ready(db):
        return {"items": [dict(n) for n in SEED], "source": "seed"}
    rows = db.execute(select(Notice).order_by(Notice.pinned.desc(), Notice.posted_on.desc(),
                                              Notice.created_at.desc(), Notice.id)).scalars().all()
    return {"items": [_out(r) for r in rows], "source": "db"}


def _ready(db: Session) -> None:
    if not table_ready(db):
        raise HTTPException(503, NOT_READY)


def _check_wording(*texts: str | None) -> None:
    for text in texts:
        if text and not brokerage_wording_ok(text):
            raise HTTPException(422, BROKERAGE_RULE)


def create(db: Session, data: NoticeIn) -> dict[str, Any]:
    _ready(db)
    _check_wording(data.title, data.body)
    now = datetime.now(timezone.utc)
    row = Notice(tag=data.tag, title=data.title, body=data.body, pinned=data.pinned,
                 posted_on=today_kst(), created_at=now, updated_at=now)
    db.add(row)
    db.commit()
    db.refresh(row)
    return _out(row)


def update(db: Session, notice_id: str, data: NoticePatch) -> dict[str, Any]:
    _ready(db)
    row = db.get(Notice, notice_id)
    if row is None:
        raise HTTPException(404, NOT_FOUND)
    _check_wording(data.title, data.body)
    for field in ("tag", "title", "body", "pinned"):
        value = getattr(data, field)
        if value is not None:
            setattr(row, field, value)
    row.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(row)
    return _out(row)


def delete(db: Session, notice_id: str) -> None:
    _ready(db)
    row = db.get(Notice, notice_id)
    if row is None:
        raise HTTPException(404, NOT_FOUND)
    db.delete(row)
    db.commit()
