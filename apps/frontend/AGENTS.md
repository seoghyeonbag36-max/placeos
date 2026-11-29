# AGENTS.md — apps/frontend (React + TypeScript + Vite)

> **2026-11-29 사용자 지시** — 레일이 넷이다: Platform · Page · **Proposal**(새 화면 `pages/ProposalConsole` · 트랙 키 `proposal` —
> 입점 희망서를 PlaceOS 에 입력한 값으로 채워 PDF 로 저장 · 매칭 · 계약 현황) · **Plan**(그전 Proposal = 계산 화면 `PostingConsole` · 키 `posting`).
> 화면 보존 규칙과 검증은 이 네 트랙, 기존 지도 진입로, 랜딩의 네 질문에 적용한다. 상권 소개 주 버튼은 「이 상권 네 단계로 따져 보기」이며,
> 위 안내는 「Platform → Page → Proposal → Plan」이다 → docs/decision-proposal-plan-split-2026-11-29.md.
> (이력: 2026-11-25 Program 화면 제거 · 11-29 Program 코드 삭제 — CampaignStudio · components/program · 서버 /program·/marketing.)

루트 [AGENTS.md](../../AGENTS.md) 를 먼저 읽는다. 이 문서는 이 디렉터리에만 더 얹는 규칙이다.

## 구조

```
src/pages/       화면 (PPPP 네 구현 화면: PlatformConsole · MapShell(Page) · PostingConsole · CampaignStudio(Program) — #/explore 레일 ·
                 Landing · PageDashboard(#board) · AdminCoverage(#admin))
src/flow/        질문 흐름(화면설계서 5판 · `#/…`) — 「지도」 진입로는 늘 PPPP 지도 탐색(#/explore)으로 간다
src/components/  공용 컴포넌트 (MapHost · TrackMapFrame · useMapMarkers · BuildingViewer · DistrictPicker)
src/lib/         api.ts(백엔드 호출) · naverMap.ts(지도·거리뷰) · hubBoundary.ts
src/design/      디자인 토큰 + 토큰 기반 컴포넌트
```

## 규칙

- ⛔ **PPPP 화면 보존 규칙(2026-10-21 사용자 확정 — 절대 규칙)** — Platform·Page·Posting·Program 의 구현 화면은 절대 화면에서
  빼지 않는다. `App.tsx` 의 `NAV`(레일 네 트랙)에서 빼거나 숨기지 않고, 흐름의 「지도」 진입로 셋(`flow/ui.tsx` 허브 탭 ·
  `flow/screens/Find.tsx` 상권 소개 「지도에서 자세히」 · `flow/screens/Space.tsx` 빈 자리 목록 「지도」)은 늘 `#/explore` 로 보낸다.
  상권 소개 하단 주 버튼 「이 상권 네 단계로 따져 보기」(버튼 위 「Platform → Page → Posting → Program」)(`Find.tsx` `PPPP_CTA` · 2026-11-01)는 늘 그 상권 · Platform 트랙
  (`explorePath({ track: "platform", district })`)으로 보낸다 — 가드 ⑨ · 실화면 P7.
  흐름 안에 지도를 따로 두어 그 자리를 대신하지 않고, 랜딩의 네 질문(`#how`)을 접지 않는다. 가드 `src/ppppScreens.test.tsx` 를
  지우거나 · `skip` 하거나 · `{ hidden: true }`·기대값 수정으로 통과시키지 않는다 → 루트 CLAUDE.md 같은 이름의 절

- **네 트랙 화면은 전부 지도(MapHost) 위 오버레이다**(2026-09-13). Platform·Posting·Program 은 `TrackMapFrame` 패널 안에 뜨고,
  지도 표식은 `useMapMarkers`/`useFitMap` 으로만 그린다 — 리스너·오버레이를 같은 수명으로 걷는 규칙이 거기 있다

- 함수형 컴포넌트 + 훅. `@/` 경로 별칭을 쓴다
- **API 호출은 `src/lib/api.ts` 로 일원화한다.** 컴포넌트에서 `fetch` 를 직접 부르지 않는다
- 색·간격은 `src/design/tokens` 를 쓴다. 화면마다 값을 새로 적지 않는다
- 성능 목표: 지도 로딩 <3초(지도 탐색·「지도로 보기」) — 「건물 상세」는 발신 코드가 없어 목표가 아니다. 창업자 흐름 화면의 시간을 재려면 `lib/clientTiming` 에 새 이름을 더한다(KPI 정의는 루트 CLAUDE.md §KPI Priorities)

## 지도는 네이버뿐 — 되돌리지 말 것

- 지도·거리뷰 파노라마는 `src/lib/naverMap.ts` 한 곳이다
- 일반 건물 상세는 **2D 층 스택 + 거리뷰**(`components/BuildingViewer.tsx`)다.
- **3D 디지털 트윈은 계획상가(집합건물) 전용 표면이다**(2026-10-27 사용자 결정 · 구현 전) — ① 공실 건물을 실시간으로
  (네이버 지도의 최신성으로 표현이 안 되는 부분) ② 건물별 공실 집계로 실제 지역 공실률 조사 ③ 외부→내부 최적 이동 동선 →
  도시재생. 만들 때 `three` · `@react-three/fiber` 를 **지연 로드 청크**로 들인다(첫 화면 번들에 넣지 않는다).
  → `docs/feature-posting.md` §0-V · 루트 CLAUDE.md §3D 디지털 트윈
- **`mapbox-gl` 재도입 금지** (2026-08-25 커밋 1979bb4 에서 package.json·lock 모두 정리)

## 출처 배지를 지우지 않는다

백엔드가 `vacancy_source` · `inputs_source` 로 값의 출처를 밝히고, 화면은 그걸로 배지를 그린다.
합성값이 실측처럼 보이게 만드는 변경은 이 저장소에서 가장 나쁜 회귀다(루트 §0).

## 통과 조건

```powershell
cd apps/frontend; npm run build    # tsc -b 포함 = 타입체크까지 여기서 난다
cd apps/frontend; npm run lint
cd apps/frontend; npm run test     # vitest — 지도 SDK·fetch 는 전역 목이라 네트워크를 안 탄다
```

`npm run test` 가 보는 것은 **동작** 셋이다(타입·린트가 못 보는 자리):
거점 전환 시 이전 거점의 오버레이·리스너 정리 · 탭이 부르는 API 경로 ·
패널이 데이터 없을 때/있을 때 무엇을 그리는가. 목·픽스처는 `src/test/` 에 있고,
테스트는 대상 옆에 `*.test.tsx` 로 둔다. 실제 지도·실제 백엔드 검증은 `/verify` 몫이다.

`npm run dev` 는 Vite 프록시로 백엔드를 부른다 — 화면이 비면 백엔드가 떠 있는지부터 본다.

흐름(`src/flow/`) · `App.tsx` · 랜딩 · 레일을 건드렸으면 백엔드+Vite 를 띄운 채 실화면 검사도 돌린다(PPPP 화면 보존 규칙 —
jsdom 이 못 보는 CSS 숨김·브라우저 이벤트 순서):

```powershell
$env:PYTHONIOENCODING="utf-8"; py -3.11 ..\..\scripts\pppp_screens_check.py   # 종료코드 0 이어야 한다
```
