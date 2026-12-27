"""방문자 현장 확인의 달마다 합계 표(2026-12-27 · docs/decision-service-report-order-2026-12-26.md 추가 1).

models/visit_check.py 와 칼럼이 정확히 같아야 한다(tests/test_migration.py 의 alembic check).
⚠ 프로덕션(Neon)에는 배포와 따로 수동으로 올린다 — 사용자가 그 턴에 명시할 때만. a3b4c5d6e7f8(단계 횟수) 다음이다.
   표가 아직 없는 DB 에서도 앱은 선다 — Page 2단계가 묻지 않을 뿐이다(services/visit_checks).
"""
from alembic import op
import sqlalchemy as sa

revision = "b4c5d6e7f8a9"
down_revision = "a3b4c5d6e7f8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "visit_checks",
        sa.Column("pnu", sa.String(24), primary_key=True),
        sa.Column("floor", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column("seen", sa.String(8), primary_key=True),
        sa.Column("month", sa.String(7), primary_key=True),
        sa.Column("district_id", sa.String(64), nullable=False),
        sa.Column("n", sa.Integer(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("visit_checks")
