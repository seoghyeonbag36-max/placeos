# PPPP 화면 보존 규칙 — 네 구현 화면은 절대 화면에서 제외하지 않는다 (2026-10-21)

> **규칙(사용자 확정 2026-10-21): Platform · Page · Posting · Program 의 구현 화면은 절대 화면에서 제외하지 않는다.**
>
> 계기: 2026-10-21 사용자가 프로덕션 화면(`placeos.co.kr/#/spaces/map`)에서 「Platform/Page/Posting/Program 이 모두
> 사라졌다」며 이전 버전으로 복구하고 이 문장을 규칙으로 고정하라고 했다. 이 문서는 무엇이 언제 어떻게 사라졌는지,
> 무엇을 되돌리고 무엇을 남겼는지, 규칙을 어디에 어떻게 고정했는지를 적는다. 근거는 git 기록과 그날 돌린 테스트다.

## 0. 한눈에

| | 내용 |
|---|---|
| 증상 | 흐름(5판)에서 「지도」를 누르면 흐름 안 지도(빈 자리 핀 + 목록)만 뜨고, 좌측 레일(Platform·Page·Posting·Program)이 없다. 랜딩에서도 네 이름이 첫 화면에 없다 |
| 원인 ① | **10-18 PR #141**(52db1f1 · `fix/guided-space-map-continuity`) — 흐름의 「지도」 진입로 셋을 `#/explore` 에서 흐름 안 지도(`#/spaces/map`)로 돌렸다. 네 화면으로 가는 UI 길이 **0** 이 됐다 |
| 원인 ② | **10-17 691c7fd**(`fix/landing-feedback-20261017`) — 랜딩의 PPPP 네 질문 절을 접힌 `<details>`(「기능 자세히 보기」) 안에 넣었다 |
| 근본 원인 | 설계서 5판 §10 **C2**(「흐름에서 고른 상권을 이어받는다」)가 구현되지 않아 `#/explore` 가 늘 가로수길·Platform 으로 열렸다. PR #141 은 그 불편을 PPPP 화면이 아니라 **진입로를 돌려서** 풀었다 |
| 잠복 결함 | 복구 중 실화면에서 발견 — 흐름을 주소로 바로 열면(새로고침 · 로그인 사용자의 첫 화면) 허브 탭 「지도」가 `#/explore` → `#/home` 으로 **튕겼다**(5판부터). 흐름 앱이 `#/explore` 를 「모르는 주소」로 보고 되감았다 → §2 |
| 복구 | 진입로 셋을 `#/explore` 로 되돌리고, 흐름 안 지도를 걷고, 랜딩 절을 펼쳤다. C2 를 구현해 우회할 이유를 없앴고, 튕김을 고쳤다 |
| 고정 | CLAUDE.md · AGENTS.md(루트·프론트) · 스킬 7개 · 설계서 5판 §10 · 코드 주석 + **가드 테스트**(빨개지면 CI 가 배포를 막는다) + **실화면 검사** `scripts/pppp_screens_check.py`(jsdom 이 못 보는 것) |

## 1. 무엇이 언제 사라졌나

| 날짜 | 커밋 | 변화 | PPPP 네 화면으로 가는 UI 길 |
|---|---|---|---|
| 09-13 ~ 10-12 | — | 로그인 첫 화면이 PPPP 레일(설계서 3·4판) | 늘 보인다 |
| 10-13 | PR #130 · ccfa437 (5판) | 첫 화면이 질문 흐름. PPPP 는 「지도 탐색」(`#/explore`) — 허브 탭 「지도」 · R2 상권 소개 「지도에서 자세히」 · R3 빈 자리 목록 「지도」 | 3곳 |
| 10-17 | 691c7fd | 랜딩 「네 가지 질문이 한 줄로 이어집니다」 절을 「기능 자세히 보기」 `<details>` 안으로. 테스트는 `{ hidden: true }` 로 바뀌었다 | 3곳(랜딩 소개는 접힘) |
| 10-18 | PR #141 · 52db1f1 · 71a106e · ef0701d | 세 진입로를 흐름 안 지도로 — 탭은 상권을 골랐으면 `#/spaces/map`, 아니면 `#/district-search`. R2 는 「지도에서 자리 보기」, R3 는 「지도/목록」 토글 | **0곳** — 주소창에 `#/explore` 를 쳐야만 열렸다 |
| 10-21 | 이 변경 | 복구 + 규칙 고정 | 3곳 + 가드 |

PR #141 의 설명은 「홈에서 선택한 빈 자리를 지도에서 열 때 상권 분석 초기 화면으로 이동하던 흐름을 수정합니다」였다 —
**맞는 불편이었다.** 원인은 `lib/workspaceState.ts` 의 `createPageWorkspace()` 가 상권을 늘 `garosugil` 로 시작하는 것이었고,
설계서 5판 §10 은 이미 C2 로 그 반대를 정해 두었다. 고칠 자리는 `#/explore` 였는데, 진입로를 돌려서 풀면서 네 화면으로 가는
길이 함께 사라졌다. PR 의 검증란은 「실제 네이버 지도와 실서버를 연결한 브라우저 화면 검증은 아직 진행하지 않았습니다」였고,
테스트 333건이 초록이었지만 **「PPPP 화면에 갈 수 있는가」를 묻는 테스트가 없었다.**

## 2. 되돌린 것 · 남긴 것 · 더한 것

### 되돌린 것

| 자리 | 10-18 ~ 10-20 | 10-21 |
|---|---|---|
| `flow/ui.tsx` 허브 탭 「지도」 | 상권 있으면 `#/spaces/map`, 없으면 `#/district-search` | `#/explore` |
| `flow/screens/Find.tsx` R2 상권 소개 | 「지도에서 자리 보기」 → `/spaces/map` | 「지도에서 자세히」 → `/explore` |
| `flow/screens/Space.tsx` R3 우상단 | 「지도」⇄「목록」 토글(`/spaces/map`) | 「지도」 → `/explore` |
| `flow/screens/Space.tsx` R4 자리 상세 | 「이 자리 지도에서 보기」(`/space/…/map`) | 걷음 — 작은 지도·카카오맵 링크·거리뷰는 그대로 |
| `flow/SpaceMap.tsx` · 라우트 `spaces-map`·`space-map` · `flow.css` 의 `.fl-map-*` | 있음 | 삭제 |
| `pages/Landing.tsx` `#how` | 접힌 `<details>` | 펼친 절(10-16 문구 그대로) |

옛 주소(`#/spaces/map` · `#/space/…/map`)는 이제 모르는 흐름 주소라 홈(`#/home`)으로 간다. 홈의 「지도」 탭이 PPPP 화면이다.

### 남긴 것 — PR #141 중 PPPP 와 무관한 개선

- 목록 조건(1층 · 확정만 · 본전 계산 가능 · 정렬 · 더 보기)을 흐름 상태(`spaceBrowse`)에 둔다 — 자리 상세에 다녀와도 유지된다
- 뒤로 가기 때 목록 스크롤 복원(`flowScroll`). 흐름 안 지도 패널용 `flowPanelScroll` 은 그 지도와 함께 걷었다
- 상권 소개 → 빈 자리 목록으로 바로, 월세 상한은 목록의 칩에서
- 흐름 답을 렌더 중 updater 가 아니라 effect 에서 저장(ef0701d — 앞 답이 최신 선택을 덮던 결함)
- 자리 상세의 「후보에 저장했어요 · 다른 자리 보기 · 이 자리 비용 검토」

### 더한 것 — 설계서 5판 §10 C2

`App.tsx` 의 `WorkspaceApp` 이 처음 열릴 때 흐름의 `districtId` 로 상권을 정한다. 흐름의 상권 목록도 같은
`vacancy_source === "gold"` 거점이고, 목록에 없는 id 면 `MapShell`·`PlatformConsole` 이 첫 거점으로 물러난다(기존 동작).
첫 화면이 Platform 인 것(09-26 결정)은 그대로다.

아직 안 되는 것: 고른 **자리(건물)** 까지 Page 에서 선택된 채 여는 것. 흐름 상태에는 `vfu-…` 자리 id 만 있고 건물 id 가
따로 없다. 필요해지면 **PPPP 화면 쪽에서** 푼다 — 진입로를 돌리지 않는다.

### 고친 잠복 결함 — 허브 탭 「지도」가 홈으로 튕김(5판부터)

복구한 뒤 실제 브라우저(Playwright)로 재 보니, 흐름을 **주소로 바로 열었을 때** 허브 탭 「지도」를 누르면
`#/home → #/explore → #/home` 으로 되돌아왔다(데스크톱·휴대폰 모두). `history` 호출에 스택을 걸어 잡은 경로:

1. 탭은 `<a href="#/explore">` 라 **브라우저가** hashchange 를 낸다. 브라우저는 리스너 하나가 끝날 때마다 마이크로태스크를
   돌리고, React 는 hashchange 를 동기(discrete) 우선순위로 처리한다 → 리스너마다 렌더가 따로 커밋된다
2. 흐름을 주소로 바로 열면 흐름 앱(자식)의 리스너가 App(부모)보다 **먼저** 등록된다(effect 는 자식부터)
3. 그래서 흐름 앱이 먼저 `#/explore` 를 보고, 「모르는 흐름 주소 → 홈」 이펙트(`flow/FlowApp.tsx`)로 `#/home` 으로 되감았다.
   App 의 리스너는 그 뒤에 `#/home` 만 봤다

R2·R3 버튼은 `go()` 가 JS 안에서 이벤트를 쏘아 두 갱신이 한 번에 묶였기 때문에 멀쩡했고, 랜딩 → 「시작하기」로 들어온
경우도 App 리스너가 먼저라 멀쩡했다. **로그인 사용자의 첫 화면(흐름 홈)과 새로고침에서만** 터지는 결함이라 테스트(jsdom 은
리스너 사이에 마이크로태스크를 돌리지 않는다)와 같은 페이지 안에서 옮겨 다니는 실화면 검사 모두를 빠져나갔다.

고침: 흐름 앱은 **자기 주소만** 되감는다 — `unknown = !route && (isFlowHash(hash) || (!!token && (hash === "" || hash === "#")))`.
`#/explore`(지도 탐색)·흐름 밖 해시(`#login` · `#admin` …)·로그인 전 빈 해시(랜딩)는 App 이 가른다. 같은 계열로, 주소로 바로
연 흐름에서 브라우저 뒤로가기로 랜딩(빈 해시)에 돌아가지 못하던 경우도 함께 풀린다.

## 3. 규칙

**Platform · Page · Posting · Program 의 구현 화면은 절대 화면에서 제외하지 않는다.**

- **구현 화면** = 지도 탐색(`#/explore` · `App.tsx` 의 `WorkspaceApp`)의 네 트랙 — Platform `PlatformConsole` ·
  Page `MapShell` · Posting `PostingConsole` · Program `CampaignStudio`. 좌측 레일에 PPPP 순서로 늘 넷이 있고, 로그인 없이도 열린다.
- **「제외」로 보는 것 — 전부 금지**
  1. 화면이나 레일 버튼을 지우거나 숨김(조건부 렌더 · `hidden` · 접힌 `<details>` 포함)
  2. 진입로를 다른 곳으로 돌림 — 허브 탭 「지도」 · R2 「지도에서 자세히」 · R3 「지도」는 늘 `#/explore` ·
     R2 하단 주 버튼 「이 상권 네 단계로 따져 보기」(버튼 위 「Platform → Page → Posting → Program」)는 늘 그 상권 · Platform 트랙(§7 · 2026-11-01)
  3. 다른 화면(흐름 안 지도 등)으로 갈아끼움
  4. 랜딩의 PPPP 네 질문(`#how`)을 빼거나 접음
  5. 로그인을 요구해 막음
- 새 화면이 같은 질문에 더 잘 답하더라도 **더하지, 대신하지 않는다.** 흐름 안에 지도·목록을 더 두는 것은 괜찮다 —
  단 PPPP 화면으로 가는 길과 그 이름(「지도」)을 가져가지 않는다.
- 진입로가 불편하면(예: 상권이 안 이어짐) 진입로를 돌리지 말고 **PPPP 화면 쪽을 고친다.** §2 의 C2 가 그 예다.

## 4. 고정 장치

| 층 | 위치 | 하는 일 |
|---|---|---|
| 가드 테스트(CI) | `apps/frontend/src/ppppScreens.test.tsx` · 9건 | ① 로그인 없이 레일 네 트랙·PPPP 순서 ② 네 버튼이 각자 **자기 구현 모듈**을 그림(네 모듈을 표식으로 대신 그려 배선을 본다 — 같은 이름표의 빈 대체 화면이 걸린다) ③ 허브 탭(홈·내 정보 × 상권 고름/안 고름) href ④ R2 클릭 → 레일·Platform ⑤ R3 클릭 → 레일·Platform ⑥ 흐름 앱이 `#/explore` 를 되감지 않음 ⑦ C2 상권 이어받기(Platform·Page 가 받은 상권) ⑧ 랜딩 네 질문이 접힌 `<details>` 밖 ⑨ (11-01) R2 하단 주 버튼 → 그 상권 · Platform 트랙 · 레일 넷 |
| 배포 차단 | `.github/workflows/deploy.yml`(`workflow_run`) | CI 가 전부 초록일 때만 Cloud Run 으로 나간다 — 가드가 빨개지면 그 커밋은 프로덕션에 못 나간다 |
| 실화면 검사(/verify) | `scripts/pppp_screens_check.py` | jsdom 이 원리상 못 보는 **CSS 숨김**과 **브라우저가 낸 이벤트 순서**를 실제 브라우저로 잰다 — P1 레일이 보임 · P2 네 화면이 보임 · P3 진입로 넷을 **새 페이지로 주소를 바로 연 뒤** 눌러 2.5초 뒤에도 `#/explore` · P4 C2 · P5 랜딩 · P6 홈의 새 입구(10-24) · P7 R2 하단 주 버튼(11-01 · 데스크톱·휴대폰 · 320px 글자 한 줄 · 글자 150%/125% 에서 하단 영역이 본문을 가리지 않음). 흐름 · App · 랜딩 · 레일을 건드린 변경은 /verify 에서 돌린다 |
| 지침 | 루트 `CLAUDE.md` 「PPPP 화면 보존 규칙」 · `AGENTS.md`(머리말 · §4 Codex 담당 밖) · `apps/frontend/AGENTS.md` · 스킬 `design`·`frontend-dev`·`platform`·`page`·`posting`·`program`·`verify`(실화면 검사 절차) · 설계서 5판 §10 | 사람과 에이전트(Claude Code · Codex)가 읽는 규칙 |
| 코드 주석 | `App.tsx`(NAV · EXPLORE_HASH · 상권 이어받기) · `flow/ui.tsx`(TABS) · `flow/route.ts` · `flow/FlowApp.tsx` · R2·R3 버튼 · `Landing.tsx`(머리말 규칙 5 · `#how`) | 고치려는 자리에서 바로 보이게 |
| 메모리 | Claude Code 프로젝트 메모리(feedback) | 다음 세션이 같은 실수를 하지 않게 |

⚠ **가드를 지우거나 · `skip` 하거나 · `{ hidden: true }` 로 숨김을 통과시키거나 · 기대값을 새 화면에 맞춰 바꾸는 것도 위반이다.**
10-17 에 테스트가 숨김을 허용하도록 바뀌며 통과한 일이 있었다. jsdom 은 접힌 `<details>` 의 내용을 숨김으로 치지 않아
역할 검색만으로는 접힘을 못 잡는다 — 가드는 `closest("details:not([open])")` 로 직접 본다(10-21 실측).

## 5. 검증 (2026-10-21 · worktree `feat/restore-pppp-screens-20261021`)

- **가드가 회귀를 잡는가** — 가드를 먼저 쓰고 고치기 전 코드에 돌렸다: 아직 고치지 않았던 C2·랜딩 두 건이 실패했다.
  고친 뒤 돌연변이를 넣어 다시 봤다: 흐름 앱 되감기 옛 판정 → ⑥·FlowApp 「주소 다툼」 실패 · Program 을 같은 이름표의
  「준비 중」으로 갈아끼움 → ② 실패. 실화면 검사도 옛 판정에서 P3a·P3b 가 실패했다(종료코드 1)
- **정적 검증** — 프론트 `npm run build` ✓(테스트 파일까지 tsc) · `npm run lint` ✓ · `vitest` **43파일 341건 통과** ·
  백엔드 `pytest` 632 통과(7 skip) · `data/tests` 730 통과(1 skip) · torch 2.13.0
- **부하 안정성** — 첫 판 가드는 실제 네 청크를 열어 무거웠다. 테스트를 두 벌 동시에 돌린 부하에서 기존 테스트 2~3건이
  기본 1초 대기로 깨졌다(같은 부하에서 origin/main 은 333건 × 2벌 통과). 가드를 표식(목) 방식으로 바꾼 뒤 같은 부하에서
  341건 × 2벌 통과 — 가드 파일은 8건에 1초 안팎이다. ⚠ 조건마다 표본이 둘이라 원인을 단정하지는 않는다
- **실화면** — 로컬 백엔드 + Vite + Playwright, 사용자 스크린샷과 같은 상황(불광 · 약국 · 빈 자리 109곳):
  `scripts/pppp_screens_check.py --district bulgwang` **11/11 통과**, 콘솔 에러 0 · API 5xx 0. 지도 칸은 worktree 에
  지도 키(.env)가 없어 「지도를 불러오지 못했습니다」로 섰다(이 변경과 무관)

## 6. 바꾸고 싶을 때

- 이 규칙을 바꾸는 것은 **사용자만** 한다. 승인을 받으면 CLAUDE.md 절 · 가드 · 이 문서를 **같은 PR** 에서 고친다.
- Codex(`chore/*`·`fix/*`)는 이 영역을 손대지 않고 보고한다(AGENTS.md §4).

## 7. 2026-11-01 — 입구 하나를 더 잠근다(R2 하단 주 버튼)

사용자 지시: 「상권 소개(R2) 다음은 『빈 자리 보기』가 아니라 Platform-Page-Posting-Program 으로 바로 넘어가게, 워딩도 그에 맞게」.

- R2 하단 주 버튼 「빈 자리 보기」(→ 흐름의 빈 자리 목록 R3) → **「Platform·Page·Posting·Program 보기」**(첫 판 · 같은 날 문구 A 「이 상권 네 단계로 따져 보기」로 — 아래 「글자」)(→ `#/explore?track=platform&district={그 상권}`).
  지도 탐색은 10-24 부터 트랙·상권을 쿼리로 받는다(`flow/route.explorePath` — 홈 지도 미리보기 칩과 같은 길). 그래서 백엔드 응답은 바꿀 것이 없다.
- 이 규칙의 「더하지, 대신하지 않는다」와 어긋나지 않는다 — 대신한 것은 흐름 화면(R3)으로 가는 길이고, PPPP 로 가는 길은 늘었다.
  R3 는 홈의 「빈 자리」 단계(→ 월세 상한 → R3)와 비용 화면의 「다른 빈 자리」로 그대로 열린다.
- 텍스트 버튼 「지도에서 자세히」는 그대로 둔다(같은 네 화면 · 진입로 규칙 ②) — 지우면 입구가 하나 줄어든다.
- 글자(첫 판): 가운뎃점을 붙여 쓴다. 띄어 쓰면 308px 로 360px 휴대폰의 버튼 안 폭(288px)을 넘어 「보기」가 다음 줄로 접혔다(Pretendard 17px 실측).
  붙여 쓰면 285px — 320px 폭(248px)에서만 두 줄이 된다.
- **글자(같은 날 사용자 결정 · 안 A)**: 영어 이름만 늘어놓은 첫 판이 안내로 읽히지 않아 **「이 상권 네 단계로 따져 보기」**(181px · 320px 폰도 한 줄)로
  바꾸고, 「네 단계」의 이름은 버튼 위 한 줄 **「Platform → Page → Posting → Program」**(253px)으로 보인다. 이동 목적지는 그대로다.
- 가드: `ppppScreens.test.tsx` ⑨ · 실화면 P7 · `FlowApp.test` 「상권 소개의 주 버튼은 PPPP 네 화면…」. 결정 기록 →
  docs/decision-region-rank-groups-r2-pppp-2026-11-01.md

## 8. 2026-11-29 — 레일이 다시 넷(Proposal 신설 · 계산 화면은 Plan)

사용자 지시: 「기존 proposal을 plan으로 변경하고 page랑 plan 사이 proposal을 새로 추가」(예시 HTML) → 「방금 만든 html 파일대로 PlaceOS 홈페이지에 배포해줘」.

- 11-25 에 Program 을 뺀 뒤 세 트랙(Platform · Page · Proposal)이던 레일이 **넷**이 됐다 — Platform · Page · **Proposal**(새 화면 `ProposalConsole` · 트랙 키 `proposal` ·
  입점 희망서 PDF · 매칭 · 계약 현황) · **Plan**(그전 Proposal = 계산 화면 `PostingConsole` · 트랙 키 `posting` 그대로 · 레일 이름만 바뀜).
- 「제외」는 없다 — 그전 세 구현 화면은 그대로 서고, 화면 하나를 **더했다**. 진입로 셋은 그대로 `#/explore`, R2 주 버튼은 그대로 그 상권 · Platform.
  글자만 「이 상권 네 단계로 따져 보기」 · 버튼 위 「Platform → Page → Proposal → Plan」(11-01 의 「Platform → Page → Posting → Program」 253px 과 길이가 비슷하다 —
  320px 휴대폰 한 줄은 실화면 P7 이 잰다). 랜딩 `#how` 는 네 질문.
- 예시 HTML 에서 지운 지도는 **앱에서는 그대로** 둔다 — 그 지시는 예시 파일에 대한 것이었고, 지도 탐색의 지도를 빼면 이 규칙에 걸린다.
- 같은 PR 에서 고친 것: 루트 CLAUDE.md 절 · AGENTS.md · 가드 `ppppScreens.test.tsx`(네 트랙 · 네 구현 모듈 표식 · 랜딩 네 질문) · 실화면 검사(`TRACKS` · `PANELS` · `R2_CTA` · `R2_STEPS` · P5) ·
  이 절. 결정 기록 → docs/decision-proposal-plan-split-2026-11-29.md

## 9. 2026-12-01 — Plan 은 설정 한 값으로 화면에서만 숨긴다(예외 하나)

사용자 지시: 「SpaceOS plan 파트 데이터는 없애지말고 화면에만 안보이게 설정 후 html 파일 예시 확인」 → 「배포해줘」.

- **예외는 하나** — Plan(계약 이후 계산 화면 `PostingConsole` · 트랙 키 `posting`)만 `apps/frontend/src/lib/screenFlags.ts` 의 `PLAN_ON_SCREEN = false` 로 화면에서 숨긴다
  (건물주 「Plan」 탭 · 문의함의 Plan 문서 칸도 같은 값). 숨긴 동안 레일 · 랜딩 `#how` 는 셋(Platform · Page · Proposal), R2 주 버튼은 「이 상권 세 단계로 따져 보기」 ·
  버튼 위 「Platform → Page → Proposal」. 진입로 셋(허브 탭 · R2 「지도에서 자세히」 · R3 「지도」)과 R2 주 버튼의 행선지는 그대로다.
- **지우지 않는다** — 코드 · 서버 API · 문서 표 · 저장값 · Gold 가 그대로라 `true` 로 바꾸면 넷 · 건물주 세 탭으로 돌아온다. 이 값 말고 다른 방법(조건부 렌더 · CSS · 배열에서 빼기)으로
  Plan 을 숨기거나, 다른 트랙을 줄이는 것은 여전히 이 규칙 위반이다.
- 가드: `ppppScreens.test.tsx` 의 기대 레일은 「네 트랙 − 설정으로 숨긴 Plan」이다(셋 중 하나라도 빠지면 실패) + 「옛 주소 track=posting 은 Page 구현 화면」.
  짝 가드 `ppppScreens.planOn.test.tsx` 가 설정을 켜면 넷 · 건물주 세 탭 · Plan 이 자기 구현 모듈을 그린다 · 실제 `PostingConsole` 모듈이 남아 있음을 잠근다.
  실화면 검사 `pppp_screens_check.py` 는 같은 설정 파일을 읽어 기대값을 정하고, 숨긴 동안 P1b(옛 주소 → Page)를 더 잰다.
- 결정 기록 → docs/decision-plan-hidden-2026-12-01.md
