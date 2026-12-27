# 랜딩 다음 화면에 참고 시안 UX/UI 적용 (2026-12-21)

사용자 지시: 「홈페이지 이후의 페이지도 참고한 HTML에 적용한 UX/UI 디자인 적용해줘」

## 1. 질문과 답 (2026-12-20 · 사용자)

- **범위** — 「흐름·계정 화면만」. 지도 탐색(Platform · Page · Proposal) · 관리자 · 보드는 그대로 둔다.
- **색** — 「시안 팔레트로 바꾸고 트랙 색은 유지」. 숲색 주색 · 종이색 바탕 · 웜 그레이 선 · 라임은 면 전용. 트랙 색(`--track-*`)과 네이버 · 카카오 로그인 색은 바꾸지 않는다.

## 2. 무엇을 했나

- `apps/frontend/src/styles/refTheme.css` 를 새로 두었다. `.ref-theme` 아래에서만 토큰을 다시 가리킨다.
  - 주색 · 글자 · 선 · 바탕 · 회색 10단 → 랜딩(`pages/landing/landing.css` 의 `.lh`)과 같은 값.
  - 모서리 → 버튼 6px · 카드 10px.
  - 선택 카드 · 타일 → 흰 바탕에 얇은 선. 고른 상태의 두꺼운 주색 선은 그대로.
  - 상단 막대(`.fl-bar`) → 종이색 바탕 + 선 하나.
  - 눈썹 라벨(`.acct-eyebrow`) → 고정폭 · 12px · 자간 넓힘 (시안 `.lh-label` 과 같은 꼴).
- 붙인 곳 세 군데: 흐름 루트(`.flow.ref-theme`) · 계정 창(`.acct-dialog.ref-theme`) · 홈(`.acct.home.ref-theme`). 전역 토큰(`tokens.css :root`)은 건드리지 않았다.
- `main.tsx` 가 `refTheme.css` 를 `tokens.css` 다음에 싣는다.

## 3. 확인한 것

- 가드 `src/styles/refTheme.test.ts`: 테마가 `:root`·`html`·`body` 를 덮지 않는지, 세 곳에만 붙는지, `main.tsx` 가 싣는지.
- `npm run build`(tsc + vite) 통과 · eslint 0 · 전체 vitest 115 파일 944 테스트 통과.
- 실화면 PPPP 검사(`scripts/pppp_screens_check.py --district bulgwang`) 22 통과 · 0 실패 · 콘솔 에러 0 · API 5xx 0.
- 로컬 실화면(1440 · 390) 역할 선택 · 창업자 시작 · 로그인 · 홈을 전후로 찍어 비교했다.

## 4. 남긴 것 (이번 턴 밖)

- 흐름 안 **머리**는 시안의 머리(로고 · 메뉴 · 계정 링크)처럼 바꾸지 않았다. 메뉴 항목을 정하는 일이라 따로 정한다.
- 휴대폰 하단 탭(홈 · 지도 · 내 정보)은 앱 셸의 것이라 손대지 않았다.
- IBM Plex Mono 는 받지 않는다(글꼴 파일은 `styles/tokens.css` 의 Pretendard 셋뿐). 눈썹 라벨은 시스템 고정폭으로 내려간다 — 랜딩과 같은 처리다.
- 관리자 · 보드 · 지도 화면은 범위 밖이다. 같은 방식으로 `ref-theme` 을 더할 수 있지만 PPPP 지도 화면에 붙이려면 사용자 결정이 먼저다.
  (→ §5 에서 Platform · Page · Proposal 은 사용자 결정으로 들어갔다. 관리자 · 보드는 여전히 범위 밖이다.)

## 5. 범위 확장 — Platform · Page · Proposal (2026-12-21 · 사용자)

사용자 지시: 「UX/UI 디자인 적용 범위를 Platform, Page, Proposal까지 적용해줘.」 — §1 의 「흐름·계정만」을 이 세 트랙에 대해 **뒤집었다**(새 결정). §4 의 「사용자 결정이 먼저다」에 대한 답이다.

- **붙인 곳 둘** — `components/MapHost.tsx` 의 `.maphost`(Platform · Page 는 둘 다 이 안에 선다) · `pages/ProposalConsole.tsx` 의 `.proposal-console`.
- **그대로 둔 것** — 레일(`.rail`) · 지도 캔버스 · 공실 · 출처 색(`--source-*`, 공실 축) · 트랙 색(`--track-*`) · 네이버 · 카카오 색 · 전역 토큰(`tokens.css :root`).
- **추가 규칙** — `.ref-theme .side-panel` · `.ref-theme .trackmap-panel` 의 모서리를 시안 10px 로. 위치 · 크기 · 접기 동작은 그대로다.
- **가드** — `styles/refTheme.test.ts`: 세 붙임 지점을 확인하고, 레일에는 붙이지 않는다는 검사를 더했다.
- **남긴 것** — 레일과 지도 캔버스는 시안 색으로 바뀌지 않는다(셸 공용 · 지도 데이터 색). 트랙 색 버튼(「다음」 · 「입점 희망서 작성」)은 트랙 색 그대로다(§1 「트랙 색 유지」가 여전히 유효). 관리자 · 보드는 그대로다.
- **2026-12-24 추가** — 색 결정(→ docs/decision-track-vacancy-colors-2026-12-24.md)이 트랙 색 · 레일 · 단추 색을 새로 정했다. 3D 창(`.twin3d-box`)과 의견창(`.visitor-feedback`)도 클래스 없이 이 파일의 **색 이름만** 같이 받는다(모서리 · 그림자는 창의 것).

### 확인한 것 (2026-12-21 · 로컬 · 프로덕션 전)

- `npm run lint`(eslint 전체) 종료 0 · 출력 없음.
- `npm run build` 통과 · 전체 vitest 115 파일 945 테스트 통과(이전 944 + 레일 검사 1).
- PPPP 실화면 검사 `scripts/pppp_screens_check.py --district garosugil` 22 통과 · 0 실패 · API 5xx 0. 콘솔 에러 41건은 `/api/v1/heatmap/rent` · `/api/v1/commercial-districts/outlines` 의 404 다 — 이 워크트리에 그 데이터 파일이 없어서 나며, 이 변경과 무관하다.
- 실화면 전후 비교(1440×900, 지도 키 없음 → 지도 칸은 두 경우 모두 「지도를 불러오지 못했습니다」): 차이는 주색 칩 · 버튼 모서리 · 종이색 바탕 · 패널 선이다.
- 백엔드 pytest 전체 실행: 714 통과 · 305 실패 · 33 건너뜀 · 수집 오류 2. 실패는 전부 워크트리에 없는 데이터 파일을 읽는 테스트다(`assert 404 == 200` · `exists()` 거짓 · `unavailable`). 이 변경은 백엔드 파일을 건드리지 않으므로 판정은 CI(전체 데이터가 있는 체크아웃)에 맡긴다.
- `data/tests` 실행: 220 통과 · 734 실패 · 오류 60. 실패는 워크트리에 없는 `data/collectors` · `data/pipelines` · `ml` 모듈과 나머지 거점의 Gold 파일 때문이다(`No module named`, `assert None is not None`). 이 변경은 `data/` · `ml/` 을 건드리지 않으므로 판정은 CI 에 맡긴다.

### 남긴 것

- 레일과 지도 캔버스는 시안 색으로 바뀌지 않는다. 바꾸려면 사용자 결정이 먼저다.
  → 2026-12-24 사용자 결정으로 레일 · 지도 · 트랙 색을 바꿨다(docs/decision-track-vacancy-colors-2026-12-24.md). §1 의 「트랙 색은 유지」도 그때까지의 결정이다.
- 관리자 · 보드는 범위 밖이다.
