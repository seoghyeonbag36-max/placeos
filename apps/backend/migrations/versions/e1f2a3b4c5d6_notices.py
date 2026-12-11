"""공지사항 표 — 쓰기는 관리자 · 운영자만(2026-12-11 · docs/decision-notices-admin-only-2026-12-11.md).

models/notice.py 와 칼럼이 정확히 같아야 한다(tests/test_migration.py 의 alembic check).
처음 세 건(이미 화면에 있던 공지)을 같이 넣는다 — services/notices.SEED 와 같은 id · 글자다(tests/test_notices.py 가 대조).
⚠ 프로덕션(Neon)에는 배포와 따로 수동으로 올린다 — 사용자가 그 턴에 명시할 때만. d0e1f2a3b4c5(건물주에게 전하는 문서) 다음이다.
   표가 아직 없는 DB 에서도 앱은 선다 — 읽기는 기본 공지(SEED), 쓰기는 503 「준비 중」(services/notices.table_ready).
"""
from datetime import date, datetime, timezone

from alembic import op
import sqlalchemy as sa

revision = "e1f2a3b4c5d6"
down_revision = "d0e1f2a3b4c5"
branch_labels = None
depends_on = None

_SEED = [
    # 같은 날이면 나중에 만든 것이 위다 — 공지사항을 엽니다 → 로그인해도 첫 화면이 같습니다 → (고정) 시범 운영
    {"id": "notice-open", "tag": "안내", "pinned": False,
     "title": "공지사항을 엽니다",
     "body": "PlaceOS 의 바뀐 점과 점검 안내를 이곳에 올립니다.\n"
             "궁금한 점은 고객센터의 자주 묻는 것을 보거나 이메일로 문의해 주세요.",
     "at": datetime(2026, 12, 11, 6, 0, 0, tzinfo=timezone.utc)},
    {"id": "landing-signed-in", "tag": "업데이트", "pinned": False,
     "title": "로그인해도 첫 화면이 같습니다",
     "body": "구글 · 네이버 · 카카오 어느 계정으로 로그인해도 첫 화면은 로그인 전과 같은 소개 화면입니다.\n"
             "로그인하면 위쪽 「로그인」 자리에 「내 정보」가, 「이미 계정이 있어요」 자리에 「이어서 하기」가 보입니다. "
             "「이어서 하기」를 누르면 하던 곳으로 갑니다 — 건물주로 시작했다면 「내 건물」, 그 밖에는 홈입니다.",
     "at": datetime(2026, 12, 11, 6, 0, 1, tzinfo=timezone.utc)},
    {"id": "pilot-terms", "tag": "안내", "pinned": True,
     "title": "시범 운영 중입니다 — 결제 없이 쓰고, 수수료를 받지 않습니다",
     "body": "지금은 시범 운영 중이라 결제 없이 쓸 수 있습니다. 요금은 아직 정해지지 않았고, 정해지기 전에는 결제를 요구하지 않습니다.\n"
             "PlaceOS 는 부동산 중개를 하지 않으며 중개보수 · 성사 수수료를 받지 않습니다. 계약은 건물주와 창업자가 직접 합니다.",
     "at": datetime(2026, 12, 11, 6, 0, 2, tzinfo=timezone.utc)},
]


def upgrade() -> None:
    notices = op.create_table(
        "notices",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("tag", sa.String(10), nullable=False),
        sa.Column("title", sa.String(80), nullable=False),
        sa.Column("body", sa.String(2000), nullable=False),
        sa.Column("pinned", sa.Boolean(), nullable=False),
        sa.Column("posted_on", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.bulk_insert(notices, [
        {"id": s["id"], "tag": s["tag"], "title": s["title"], "body": s["body"], "pinned": s["pinned"],
         "posted_on": date(2026, 12, 11), "created_at": s["at"], "updated_at": s["at"]}
        for s in _SEED
    ])


def downgrade() -> None:
    op.drop_table("notices")
