"""Q&A 게시판 입력 · 응답 계약(2026-12-11). 질문은 로그인한 사람 · 답변은 관리자 · 운영자만 — api/v1/qna."""
from pydantic import BaseModel, ConfigDict, Field, field_validator

TITLE_MAX = 100
BODY_MAX = 2000
ANSWER_MAX = 2000


def _trimmed(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("비어 있을 수 없습니다")
    return value


class QuestionIn(BaseModel):
    """새 질문. 쓴 계정과 올린 시각은 서버가 정한다 — 모르는 칸을 보내면 422(받은 척하지 않는다)."""
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1, max_length=TITLE_MAX)
    body: str = Field(min_length=1, max_length=BODY_MAX)
    secret: bool = False

    _trim = field_validator("title", "body")(_trimmed)


class AnswerIn(BaseModel):
    """운영자 답변 — 처음 달 때와 고칠 때 같은 모양이다."""
    model_config = ConfigDict(extra="forbid")

    answer: str = Field(min_length=1, max_length=ANSWER_MAX)

    _trim = field_validator("answer")(_trimmed)


class QuestionSummary(BaseModel):
    id: str
    date: str                  # 올린 날 YYYY-MM-DD(한국 날짜)
    title: str | None          # 비밀글이고 내 글이 아니면 None(화면은 「비밀글입니다」)
    secret: bool
    mine: bool                 # 로그인한 사람이 쓴 글인가
    answered: bool


class QuestionList(BaseModel):
    items: list[QuestionSummary]
    # False = 표가 아직 없는 DB(배포는 자동, 마이그레이션은 수동) — 화면은 「준비 중 · 그동안은 이메일로」
    ready: bool
    total: int
    page: int
    per_page: int


class QuestionDetail(BaseModel):
    id: str
    date: str
    title: str
    body: list[str]            # 문단
    secret: bool
    mine: bool
    answered: bool
    answer: list[str]          # 운영자 답변 문단 — 빈 목록이면 아직 답변이 없다
    answer_date: str | None


class AdminQuestion(BaseModel):
    """관리자 화면 한 줄 — 비밀글도 본문까지 보이고, 답변은 고치기 좋게 원문 그대로 준다."""
    id: str
    date: str
    title: str
    body: list[str]
    secret: bool
    answered: bool
    answer: str                # 답변 원문(없으면 "")
    answer_date: str | None


class AdminQuestionList(BaseModel):
    items: list[AdminQuestion]  # 답변 대기가 먼저, 그 안에서 최근 것이 위
    ready: bool
    waiting: int                # 답변 대기 건수(목록이 잘려도 전체를 센다)
    total: int
