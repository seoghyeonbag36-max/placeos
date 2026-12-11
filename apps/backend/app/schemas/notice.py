"""공지사항 입력 · 응답 계약(2026-12-11). 쓰기는 관리자 · 운영자만 — api/v1/notices.admin_router."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

NoticeTag = Literal["안내", "업데이트", "점검"]
TITLE_MAX = 80
BODY_MAX = 2000


def _trimmed(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    if not value:
        raise ValueError("비어 있을 수 없습니다")
    return value


class NoticeIn(BaseModel):
    """새 공지. 올린 날은 서버가 정한다 — 모르는 칸(date 등)을 보내면 422(받은 척하지 않는다)."""
    model_config = ConfigDict(extra="forbid")

    tag: NoticeTag
    title: str = Field(min_length=1, max_length=TITLE_MAX)
    body: str = Field(min_length=1, max_length=BODY_MAX)
    pinned: bool = False

    _trim = field_validator("title", "body")(_trimmed)


class NoticePatch(BaseModel):
    """고칠 칸만. 올린 날은 바뀌지 않는다."""
    model_config = ConfigDict(extra="forbid")

    tag: NoticeTag | None = None
    title: str | None = Field(default=None, min_length=1, max_length=TITLE_MAX)
    body: str | None = Field(default=None, min_length=1, max_length=BODY_MAX)
    pinned: bool | None = None

    _trim = field_validator("title", "body")(_trimmed)


class NoticeOut(BaseModel):
    id: str
    date: str          # 올린 날 YYYY-MM-DD(한국 날짜)
    tag: NoticeTag
    title: str
    body: list[str]    # 문단
    pinned: bool


class NoticeList(BaseModel):
    items: list[NoticeOut]
    # db = 공지 표에서 · seed = 표가 아직 없는 DB 라 기본 공지(쓰기는 503 「준비 중」)
    source: Literal["db", "seed"]
