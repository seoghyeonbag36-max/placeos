"""건물주에게 전하는 문서 — 입점 희망서(Proposal) · 계약 뒤 인테리어·시설 사전 안내서(Plan) (2026-11-30).

화면설계서 7판: 창업자가 **PlaceOS 안에서** 만든 문서를 그 대화의 건물주에게 올리고, 건물주는 자기 건물에 온 것을 Proposal · Plan 탭에서 읽는다
(→ docs/decision-role-split-owner-founder-2026-11-30.md). 11-29 까지는 PDF 로 만들어 창업자가 직접 건넸다 — 그 길(PDF)도 그대로 있다.

- 문서는 **문의(대화) 한 건**에 딸린다. 건물주가 볼 수 있는 것은 그 대화의 문서뿐이다(`_participant` — 참여자만).
- 서버는 양식을 해석하지 않는다 — 브라우저가 칸마다 짠 줄(제목 · 칸 이름 · 값)의 **모양과 크기**만 본다. 나만 보는 값(투자 · 순익 ·
  객단가)과 PlaceOS 계산·추정 값은 양식(lib/briefPdf · lib/planNotice)에서 이미 빠져 있다(L16).
- plan 은 그 대화가 「계약했어요」(`outcome == contracted`)로 끝난 뒤에만 올린다 — Plan 은 계약 이후 서비스다(11-29).
  proposal 은 「계약하지 않았어요」로 끝난 대화에는 올리지 않는다.
- ⛔ 수수료 칸 없음(L1) · PlaceOS 는 문서를 고치거나 권하지 않는다(L2) · 표(`direct_documents`)가 없는 DB 에서도 문의 기능은 그대로 서고
  문서 칸만 「준비 중」(503)이다(배포는 자동 · 마이그레이션은 수동).
"""
from __future__ import annotations

from typing import Any

from sqlalchemy import inspect, select
from sqlalchemy import delete as sa_delete
from sqlalchemy.orm import Session

from app.models.direct import DirectDocument, DirectInquiry
from app.services.direct_listings import DirectError, _now, aware

KINDS = ("proposal", "plan")
KIND_LABELS = {"proposal": "입점 희망서(Proposal)", "plan": "인테리어·시설 사전 안내서(Plan)"}
MAX_CHARS = 12_000
NOT_READY = "문서 전하기 기능을 준비하고 있어요(데이터베이스 표가 아직 없습니다)."


def table_ready(db: Session) -> bool:
    return inspect(db.connection()).has_table(DirectDocument.__tablename__)


def _out(doc: DirectDocument) -> dict[str, Any]:
    return {
        "kind": doc.kind, "kind_label": KIND_LABELS.get(doc.kind, doc.kind),
        "title": doc.payload.get("title", ""), "sections": doc.payload.get("sections", []),
        "seen": doc.seen_at is not None, "seen_at": aware(doc.seen_at).isoformat() if doc.seen_at else None,
        "updated_at": aware(doc.updated_at).isoformat(),
    }


def _row(db: Session, inquiry_id: str, kind: str) -> DirectDocument | None:
    return db.execute(select(DirectDocument).where(DirectDocument.inquiry_id == inquiry_id,
                                                  DirectDocument.kind == kind)).scalars().first()


def _kind(kind: str) -> str:
    if kind not in KINDS:
        raise DirectError(404, "그런 문서가 없어요")
    return kind


def _size(payload: dict[str, Any]) -> int:
    total = len(payload.get("title", ""))
    for section in payload.get("sections", []):
        total += len(section.get("title", "")) + len(section.get("sub", ""))
        total += sum(len(r["label"]) + len(r["value"]) for r in section.get("rows", []))
    return total


def for_thread(db: Session, inquiry: DirectInquiry) -> dict[str, Any]:
    """대화 화면에 싣는 문서 — 종류마다 있으면 그 내용 · 없으면 None. 표가 없는 DB 에서는 빈 칸으로 선다."""
    if not table_ready(db):
        return {k: None for k in KINDS}
    docs = {d.kind: _out(d) for d in db.execute(select(DirectDocument)
                                                .where(DirectDocument.inquiry_id == inquiry.id)).scalars()}
    return {k: docs.get(k) for k in KINDS}


def flags(db: Session, inquiry_id: str) -> dict[str, dict[str, Any] | None]:
    """문의함 한 줄에 붙이는 요약 — 내용은 싣지 않는다."""
    if not table_ready(db):
        return {k: None for k in KINDS}
    docs = {d.kind: d for d in db.execute(select(DirectDocument).where(DirectDocument.inquiry_id == inquiry_id)).scalars()}
    return {k: ({"seen": docs[k].seen_at is not None, "updated_at": aware(docs[k].updated_at).isoformat()} if k in docs else None)
            for k in KINDS}


def put(db: Session, inquiry: DirectInquiry, role: str, kind: str, payload: dict[str, Any]) -> dict[str, Any]:
    kind = _kind(kind)
    if role != "founder":
        raise DirectError(403, "문서는 창업자가 올려요")
    if not table_ready(db):
        raise DirectError(503, NOT_READY)
    if kind == "plan" and inquiry.outcome != "contracted":
        raise DirectError(409, "계약했다고 표시한 대화에만 Plan 을 올릴 수 있어요. 문의함에서 「계약했어요」를 먼저 눌러 주세요")
    if kind == "proposal" and inquiry.outcome == "not_contracted":
        raise DirectError(409, "계약하지 않기로 한 대화에는 입점 희망서를 올릴 수 없어요")
    if _size(payload) > MAX_CHARS:
        raise DirectError(422, "문서가 너무 길어요")
    doc = _row(db, inquiry.id, kind)
    if doc is None:
        doc = DirectDocument(inquiry_id=inquiry.id, kind=kind, payload=payload)
        db.add(doc)
    else:
        doc.payload = payload
        doc.seen_at = None            # 고쳐 올렸으니 건물주가 다시 읽는다
        doc.updated_at = _now()
    inquiry.updated_at = _now()
    db.commit()
    db.refresh(doc)
    return _out(doc)


def mark_seen(db: Session, inquiry: DirectInquiry, role: str, kind: str) -> dict[str, Any]:
    kind = _kind(kind)
    if role != "owner":
        raise DirectError(403, "읽었다는 표시는 건물주가 해요")
    if not table_ready(db):
        raise DirectError(503, NOT_READY)
    doc = _row(db, inquiry.id, kind)
    if doc is None:
        raise DirectError(404, "아직 올라온 문서가 없어요")
    if doc.seen_at is None:
        doc.seen_at = _now()
        db.commit()
        db.refresh(doc)
    return _out(doc)


def remove(db: Session, inquiry: DirectInquiry, role: str, kind: str) -> None:
    kind = _kind(kind)
    if role != "founder":
        raise DirectError(403, "문서는 올린 창업자만 거둘 수 있어요")
    if not table_ready(db):
        raise DirectError(503, NOT_READY)
    db.execute(sa_delete(DirectDocument).where(DirectDocument.inquiry_id == inquiry.id, DirectDocument.kind == kind))
    db.commit()


def remove_for_inquiries(db: Session, inquiry_ids: list[str]) -> None:
    """대화를 지울 때(매물 삭제 · 탈퇴) 문서를 먼저 지운다 — 표가 없는 DB 에서도 깨지지 않게 표 존재를 본다."""
    if inquiry_ids and table_ready(db):
        db.execute(sa_delete(DirectDocument).where(DirectDocument.inquiry_id.in_(inquiry_ids)))
