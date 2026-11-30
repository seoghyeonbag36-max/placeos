"""건물주에게 전하는 문서 — 입점 희망서(Proposal) · 계약 뒤 사전 안내서(Plan) (2026-11-30 · docs/decision-role-split-owner-founder-2026-11-30.md).

models/direct.py 와 칼럼·인덱스·FK·고유 제약이 정확히 같아야 한다(tests/test_migration.py 의 alembic check).
⚠ 프로덕션(Neon)에는 배포와 따로 수동으로 올린다 — 사용자가 그 턴에 명시할 때만. c9d0e1f2a3b4(층 배치도 사진) 다음이다.
   표가 아직 없는 DB 에서도 앱은 선다 — 문서 칸만 「준비 중」(503)이고 문의·방문·조건 제안은 그대로다(services/direct_documents.table_ready).
"""
from alembic import op
import sqlalchemy as sa

revision = "d0e1f2a3b4c5"
down_revision = "c9d0e1f2a3b4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "direct_documents",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("inquiry_id", sa.String(32), sa.ForeignKey("direct_inquiries.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("inquiry_id", "kind", name="uq_direct_documents_inquiry_kind"),
    )
    op.create_index("ix_direct_documents_inquiry_id", "direct_documents", ["inquiry_id"])


def downgrade() -> None:
    op.drop_index("ix_direct_documents_inquiry_id", table_name="direct_documents")
    op.drop_table("direct_documents")
