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
