"""단계가 열린 횟수의 하루 합계 표(2026-12-26 · docs/decision-service-report-order-2026-12-26.md 추가 5).

models/step_count.py 와 칼럼이 정확히 같아야 한다(tests/test_migration.py 의 alembic check).
⚠ 프로덕션(Neon)에는 배포와 따로 수동으로 올린다 — 사용자가 그 턴에 명시할 때만. f2a3b4c5d6e7(Q&A 게시판) 다음이다.
   표가 아직 없는 DB 에서도 앱은 선다 — 세기는 조용히 버린다(services/step_counts.add).
"""
from alembic import op
import sqlalchemy as sa

revision = "a3b4c5d6e7f8"
down_revision = "f2a3b4c5d6e7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "step_counts",
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("step", sa.String(32), primary_key=True),
        sa.Column("n", sa.Integer(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("step_counts")
