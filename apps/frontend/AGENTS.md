# AGENTS.md — apps/frontend (React + TypeScript + Vite)

> **2026-11-29 사용자 지시** — 레일이 넷이다: Platform · Page · **Proposal**(새 화면 `pages/ProposalConsole` · 트랙 키 `proposal` —
> 입점 희망서를 PlaceOS 에 입력한 값으로 채워 PDF 로 저장 · 매칭 · 계약 현황) · **Plan**(그전 Proposal = 계산 화면 `PostingConsole` · 키 `posting`).
> 화면 보존 규칙과 검증은 이 네 트랙, 기존 지도 진입로, 랜딩의 네 질문에 적용한다. 상권 소개 주 버튼은 「이 상권 네 단계로 따져 보기」이며,
> 위 안내는 「Platform → Page → Proposal → Plan」이다 → docs/decision-proposal-plan-split-2026-11-29.md.
> **2026-12-24 사용자 승인(「예시 그대로」)** — 좌측 레일을 없애고 트랙을 **왼쪽 패널 위쪽 탭**(`App.tsx` `nav.dock`)으로 옮겼다. 오른쪽은 화면 높이 전체가 무대다(그림 지도 · 3D).
> 패널을 접어도 · 휴대폰 시트를 내려도 탭은 남는다 → docs/decision-panel-tabs-stage-2026-12-24.md.
> (이력: 2026-11-25 Program 화면 제거 · 11-29 Program 코드 삭제 — CampaignStudio · components/program · 서버 /program·/marketing.)

루트 [AGENTS.md](../../AGENTS.md) 를 먼저 읽는다. 이 문서는 이 디렉터리에만 더 얹는 규칙이다.

## 구조

```
src/pages/       화면 (PPPP 네 구현 화면: PlatformConsole · MapShell(Page) · ProposalConsole · PostingConsole(Plan · 화면에서 숨김) — #/explore 메뉴 탭 ·
                 Landing · PageDashboard(#board) · AdminCoverage(#admin))
src/flow/        질문 흐름(화면설계서 5판 · `#/…`) — 「지도」 진입로는 늘 PPPP 지도 탐색(#/explore)으로 간다
src/components/  공용 컴포넌트 (MapHost · TrackMapFrame · useMapMarkers · BuildingViewer · DistrictPicker)
  stage/         오른쪽 무대 — 「지도 | 3D」를 고르고, 못 그리면 지도로 물러난다
  scene/         3D 엔진(three · 지연 로드) — 무대와 「3D 트윈으로 보기」 창이 그림판 하나를 돌려 쓴다(session.ts)
  plan/          네이버 지도에 끼우는 우리 그림(planLayer — 조사한 상가 · 빈 층 · 실측 범위)과 상권 그림 지도(planPaint). Proposal 이 짚는 자리(PickedPlace)와 네이버 지도를 못 띄웠을 때의 그림(PlanStill)도 여기다. scene/ 과 같은 자료(lib/sceneGeo.ts)를 읽는다
src/lib/         api.ts(백엔드 호출) · naverMap.ts(지도·거리뷰) · hubBoundary.ts
src/design/      디자인 토큰 + 토큰 기반 컴포넌트
```

## 규칙

- ⛔ **PPPP 화면 보존 규칙(2026-10-21 사용자 확정 — 절대 규칙)** — Platform·Page·Proposal·Plan(Posting) 의 구현 화면은 절대 화면에서
  빼지 않는다(Plan 은 `lib/screenFlags` 설정으로만 숨긴다). `App.tsx` 의 `NAV`(왼쪽 패널 위쪽 탭 · 네 트랙)에서 빼거나 숨기지 않고, 흐름의 「지도」 진입로 셋(`flow/ui.tsx` 허브 탭 ·
  `flow/screens/Find.tsx` 상권 소개 「지도에서 자세히」 · `flow/screens/Space.tsx` 빈 자리 목록 「지도」)은 늘 `#/explore` 로 보낸다.
  상권 소개 하단 주 버튼 「이 상권 네 단계로 따져 보기」(버튼 위 「Platform → Page → Posting → Program」)(`Find.tsx` `PPPP_CTA` · 2026-11-01)는 늘 그 상권 · Platform 트랙
  (`explorePath({ track: "platform", district })`)으로 보낸다 — 가드 ⑨ · 실화면 P7.
  흐름 안에 지도를 따로 두어 그 자리를 대신하지 않고, 랜딩의 네 질문(`#how`)을 접지 않는다. 가드 `src/ppppScreens.test.tsx` 를
  지우거나 · `skip` 하거나 · `{ hidden: true }`·기대값 수정으로 통과시키지 않는다 → 루트 CLAUDE.md 같은 이름의 절

- **Platform · Page 는 지도(MapHost) 옆 왼쪽 패널에 선다**(Platform 은 `TrackMapFrame` · Page 는 `MapShell`). Proposal 은 왼쪽 양식(`.steppage`) + 오른쪽 무대(`StageView`)이고,
  무대의 지도는 같은 지도(MapHost)를 패널 없이(`bare`) 쓴다 — 3D 로만 보는 동안에는 SDK 를 받지 않는다(`idle` · 2026-12-25). Plan 에서만 숨긴다. 지도 표식은 `useMapMarkers`/`useFitMap` 으로만 그린다 — 리스너·오버레이를 같은 수명으로 걷는 규칙이 거기 있다

- 함수형 컴포넌트 + 훅. `@/` 경로 별칭을 쓴다
- **API 호출은 `src/lib/api.ts` 로 일원화한다.** 컴포넌트에서 `fetch` 를 직접 부르지 않는다
- 색·간격은 `src/design/tokens` 를 쓴다. 화면마다 값을 새로 적지 않는다
- 성능 목표: 지도 로딩 <3초(지도 탐색·「지도로 보기」) — 「건물 상세」는 발신 코드가 없어 목표가 아니다. 창업자 흐름 화면의 시간을 재려면 `lib/clientTiming` 에 새 이름을 더한다(KPI 정의는 루트 CLAUDE.md §KPI Priorities)

## 지도는 네이버뿐 — 되돌리지 말 것

- 지도·거리뷰 파노라마는 `src/lib/naverMap.ts` 한 곳이다
- 지도의 기본 바탕은 네이버 타일을 바탕과 이름 두 장으로 나눠 그 사이에 우리 그림을 끼운 것이다(`components/plan/splitNames.ts` · 2026-12-25). **레이어와 지도 유형은 지도의 `init` 뒤에만 건드린다**(`lib/mapInit.ts` 의 `onInit`) — 그전에 건드리면 가끔 화면이 통째로 빈다 → `docs/decision-platform-map-names-2026-12-25.md`
- **Platform 의 2D 지도는 건물이 옅다**(`PlanWhat.soft` · 2026-12-25 사용자 지시) — 기본 지도에 흰 상가를 얹지 않고 네이버가 그린 건물을 그대로 두며, 빈 건물은 `lib/vacancyLook.ts` 의 `SOFT_LOOK`(10% 옅게)으로 칠한다. Page 와 3D 는 `VAC_LOOK` 그대로다. 같은 문서 §4
- 일반 건물 상세는 **2D 층 스택 + 거리뷰**(`components/BuildingViewer.tsx`)다.
- **3D 는 `three` 0.170.0 을 직접 쓰고 지연 로드 청크로만 들인다**(첫 화면 번들에 넣지 않는다 · 2026-11-02 창 · 2026-12-24 무대). 새 엔진(`components/scene`) → 종전 `TwinScene`
  → 2D 층 목록(창) 또는 지도(무대) 순서로 물러난다. 자료에 없는 모습(창 · 외벽 · 간판 · 옥상 · 나무 · 차 · 사람 · 차선 · 횡단보도 · 실내)은 늘 「표현용 · 실측 아님」이라고 적는다.
- 계획상가(집합건물)의 ① 실시간 공실 ② 건물별 공실 집계 ③ 외부→내부 최적 동선(2026-10-27 사용자 결정)은 **구현 전**이다 → `docs/feature-posting.md` §0-V · 루트 CLAUDE.md §3D 디지털 트윈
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

흐름(`src/flow/`) · `App.tsx` · 랜딩 · 메뉴를 건드렸으면 백엔드+Vite 를 띄운 채 실화면 검사도 돌린다(PPPP 화면 보존 규칙 —
jsdom 이 못 보는 CSS 숨김·브라우저 이벤트 순서):

```powershell
$env:PYTHONIOENCODING="utf-8"; py -3.11 ..\..\scripts\pppp_screens_check.py   # 종료코드 0 이어야 한다
```
