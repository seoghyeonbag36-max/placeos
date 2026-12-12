"""Q&A 게시판 표 — 질문은 로그인한 사람, 답변은 관리자 · 운영자만(2026-12-11 · docs/decision-qna-board-2026-12-11.md).

models/qna.py 와 칼럼이 정확히 같아야 한다(tests/test_migration.py 의 alembic check).
⚠ 프로덕션(Neon)에는 배포와 따로 수동으로 올린다 — 사용자가 그 턴에 명시할 때만. e1f2a3b4c5d6(공지사항) 다음이다.
   표가 아직 없는 DB 에서도 앱은 선다 — 목록은 빈 목록 + ready=false, 쓰기는 503 「준비 중」(services/qna.table_ready).
"""
from alembic import op
import sqlalchemy as sa

revision = "f2a3b4c5d6e7"
down_revision = "e1f2a3b4c5d6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "qna_questions",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("user_id", sa.String(32), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(100), nullable=False),
        sa.Column("body", sa.String(2000), nullable=False),
        sa.Column("is_secret", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("answer", sa.String(2000), nullable=True),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_qna_questions_user_id", "qna_questions", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_qna_questions_user_id", table_name="qna_questions")
    op.drop_table("qna_questions")
