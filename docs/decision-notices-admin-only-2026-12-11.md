# 결정 — 공지사항은 관리자 · 운영자만 쓴다 (2026-12-11)

> 사용자 지시: 「공지사항은 홈페이지 관리자, 운영자만 작성 가능하게끔 설정해서 배포」
> (같은 날 앞선 지시 「고객센터란 옆에 공지사항란 설정」 → PR #305 · 공개 화면 `#notice`)

## 1. 무엇이 바뀌었나

| | 그전(PR #305) | 지금 |
|---|---|---|
| 공지가 있는 곳 | 프론트 정적 목록 `lib/notices.ts` | DB 표 `notices`(마이그레이션 `e1f2a3b4c5d6`) |
| 누가 쓰나 | 코드를 고쳐 배포하는 사람(관리자 · 운영자가 직접 못 씀) | **관리자 · 운영자만** — 관리자 콘솔 `#admin` 의 「공지사항」 칸 |
| 읽기 | 같은 정적 목록 | `GET /api/v1/notices` — 누구나 · 로그인 없이 · 계정 토큰 안 실음 · 사용량 계측 없음 |
| 쓰기 · 고치기 · 지우기 | — | `POST /api/v1/admin/notices` · `PATCH ·DELETE /api/v1/admin/notices/{id}` — `require_admin` |

공개 화면 `#notice` 의 모양 · 순서(고정 → 최근) · 펼침(가장 최근 하나) · 머리 · 꼬리말 링크는 그대로다.
공개 화면에는 쓰는 길(입력 칸 · 수정 · 삭제)이 없다 — `pages/Notices.test.tsx` 가 본다.

## 2. 「관리자 · 운영자」를 무엇으로 읽었나

- **`ADMIN_TOKEN` 을 아는 사람**이다. 관리자 콘솔(`#admin`)이 이미 운영 도구(KPI② · KPI③ · 방문자 의견 처리)로 쓰는 같은 열쇠다.
  서버는 `X-Admin-Token` 을 `hmac.compare_digest` 로 대조하고, 서버에 값이 없으면 전부 403(fail-closed), 틀린 토큰이 쌓이면 15분 잠근다.
  `/admin/*` 아래라 `tests/test_admin_guard.py` 가 새 세 경로(POST · PATCH · DELETE)도 헤더 없음 · 오답 · 미설정 403 으로 함께 본다.
- 계정의 조직 역할 `admin` 은 **쓰지 않았다** — 가입하면 누구나 자기 조직의 `admin` 이라 「누구나 쓸 수 있음」과 같아진다.
- 운영자 계정 · 역할 표를 새로 만들지 않았다(가벼운 대안 먼저 · 2026-10-05). 운영자가 여럿이 되어 **누가 썼는지** 남겨야 하면 그때 계정 역할을 더한다.

## 3. 규칙 (서버 · 관리자 칸이 보는 것)

- **올린 날은 서버가 정한다**(한국 날짜 · `timezone(+9)`) — 보내는 칸에 날짜가 없고(보내면 422), 고쳐도 그대로다. 지난 일을 그날 날짜로 거슬러 올리지 않는다.
- **「중개」는 부정문으로만**(직거래 연결 규칙) — 서버가 저장할 때 문장마다(`. ! ? 。 줄바꿈`) 「않 · 아니 · 아닙」이 같은 문장에 있는지 본다(422). 관리자 칸도 보내기 전에 같은 규칙으로 막는다.
- **Plan 을 화면에서 숨긴 동안 공지에 Plan 을 쓰지 않는다**(2026-12-01 결정) — 관리자 칸이 막는다(서버는 화면 설정 `PLAN_ON_SCREEN` 을 모른다).
- 분류 `안내 · 업데이트 · 점검` · 제목 80자 · 본문 2000자(줄을 바꾸면 문단) · 빈 칸 · 모르는 칸은 422.
- **개인정보를 받지 않는다**(쓴 운영자 · 읽는 사람을 남기지 않음). 처리방침(`public/privacy.html`)에는 그 사실 한 문장 · 변경 이력 · 시행일 2026-12-11 만 더했다 —
  새 표마다 처리방침을 다시 읽게 하는 가드(`tests/test_privacy_policy_page.py`)가 표 `notices` 를 잡았다. `PrivacyNote` · `delete_account` 는 바꾸지 않았다(받는 항목이 늘지 않음).
- 사실만 쓴다(배포된 변경 · 이미 공개한 약속) — 사람 몫이라 관리자 칸 안내 문구로만 적었다.

## 4. ⚠ 프로덕션 마이그레이션은 수동이다

배포(코드)는 main 머지로 자동이지만 Neon 마이그레이션은 사람이 돌린다(deploy-cloud-run.md 「마이그레이션 두 건이 프로덕션에 닿은 적이 없었다」).
**사용자가 그 턴에 명시할 때만** 한다(CLAUDE.md §에이전트 운영 규칙 1).

- **적용 전**: 읽기는 서버의 기본 공지 3건(`source: "seed"` — PR #305 의 정적 공지와 같은 글자 · 같은 순서라 공개 화면은 그대로) ·
  쓰기 · 고치기 · 지우기는 503 「공지 쓰기는 준비 중입니다 — 공지 표(DB 마이그레이션 e1f2a3b4c5d6)를 먼저 적용해야 합니다」 ·
  관리자 칸은 입력을 막고 같은 안내를 적는다.
- **적용**: Neon SQL Editor(프로덕션 브랜치)에서 먼저 `SELECT version_num FROM alembic_version;`
  - `d0e1f2a3b4c5` 이면 → `alembic upgrade d0e1f2a3b4c5:e1f2a3b4c5d6 --sql` 로 뽑은 SQL(표 `notices` 하나 + 기본 공지 3건)
  - `c9d0e1f2a3b4` 이면 → `alembic upgrade c9d0e1f2a3b4:e1f2a3b4c5d6 --sql`(11-30 `direct_documents` 도 같이 — 그전엔 문의함 문서 칸이 「준비 중」이었다)
  - 그 밖의 값이면 `<그 값>:e1f2a3b4c5d6` 으로 뽑는다. 뽑는 법은 deploy-cloud-run.md 의 오프라인 모드(`DATABASE_URL=postgresql://offline:offline@localhost/offline`)
  - 출력은 `BEGIN; … COMMIT;` 한 트랜잭션이다. 끝나고 같은 SELECT 로 `e1f2a3b4c5d6` 을 확인한다.
- **적용 뒤**: `GET /api/v1/notices` 의 `source` 가 `db` · 관리자 칸이 열린다. 마이그레이션이 처음 넣는 3건은 기본 공지와 같은 id · 글자 · 순서라
  공개 화면이 바뀌지 않는다(`tests/test_notices.py::test_seed_matches_the_rows_the_migration_inserts` 가 대조).

## 5. 가드

- `apps/backend/tests/test_notices.py` — 공개 읽기 · 관리자 토큰만 쓰기(헤더 없음 · 오답 · 계정 Bearer · 미설정 403 · 공개 경로 POST 405) · 순서 · 날짜 고정 · 422 · 「중개」 · 표 없음(seed · 503) · 시드 = 마이그레이션
- `apps/backend/tests/test_admin_guard.py`(자동 포함) · `test_migration.py`(`alembic check` — 모델 ↔ 마이그레이션)
- `apps/frontend/src/pages/AdminNotices.test.tsx` — 토큰 전엔 칸 없음 · POST/PATCH/DELETE 에 `X-Admin-Token` · 삭제 확인 · 문구 규칙 · 서버 거절 문구 · seed 막음 · 콘솔 내비
- `apps/frontend/src/pages/Notices.test.tsx` — 공개 화면은 GET 만 · 토큰 없음 · 쓰는 길 없음 · 불러오기 실패 → 다시 불러오기

## 6. 하지 않은 것 (필요하면 지시)

- 공지 알림(메일 · 푸시) · 예약 게시 · 첨부 · 작성자 기록 · 고친 이력 — 없다.
- DB 에 닿지 못하면 공개 화면은 「공지를 불러오지 못했습니다 · 다시 불러오기」다(기본 공지로 바꿔치기하지 않는다 — 새 공지를 감추고 옛 공지를 최신처럼 보이게 되므로).
