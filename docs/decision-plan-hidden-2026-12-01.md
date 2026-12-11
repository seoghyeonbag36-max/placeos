# Plan — 데이터는 두고 화면에서만 숨긴다 (2026-12-01)

> 사용자(그대로): 「SpaceOS plan 파트 데이터는 없애지말고 화면에만 안보이게 설정 후 html 파일 예시 확인」 → 예시 HTML 을 본 뒤 「배포해줘」
>
> Plan = 레일의 계산 화면(`pages/PostingConsole` · 트랙 키 `posting` · 11-29 「계약 이후」 서비스 · 11-30 지도 없는 단계 페이지)과,
> 11-30 역할 분리로 생긴 건물주 「Plan」 탭(계약한 창업자의 인테리어·시설 사전 안내서 읽기). 이 기록은 둘을 **설정 한 값으로 화면에서만** 숨긴 것이다.

## 설정

`apps/frontend/src/lib/screenFlags.ts`

```ts
export const PLAN_ON_SCREEN: boolean = false;   // true 로 바꾸면 레일 · 랜딩 · 건물주 탭 · 가드가 함께 돌아온다
```

화면 쪽은 이 값만 읽는다 — `visibleTracks()`(레일 · 단계 머리 · 랜딩 · 홈 칩), `screenTrack()`(옛 주소 `track=posting` → Page), 그리고 문구 · 탭 분기.

## 바뀐 자리

| 자리 | 숨기기 전 | 숨긴 동안 |
|---|---|---|
| 레일 · 단계 머리(Platform · Page) | Platform · Page · Proposal · Plan · 「n / 4」 | Platform · Page · Proposal · 「n / 3」 · 「세 단계 진행 순서」 |
| 랜딩 `#how` | 네 가지 질문(4. Plan) | 세 가지 질문 |
| 상권 소개(R2) 하단 주 버튼 | 「이 상권 네 단계로 따져 보기」 · 「Platform → Page → Proposal → Plan」 | 「이 상권 세 단계로 따져 보기」 · 「Platform → Page → Proposal」(행선지 그대로) |
| 홈 지도 미리보기 칩 | 상권 · 빈 자리 · 입점 희망 · 계획 Plan | 상권 · 빈 자리 · 입점 희망 |
| Proposal 끝(「건물주와 어디까지 왔나요?」) | 「계약을 맺었다면 · Plan 으로」 | 없음(`onOpenPlan` 을 넘기지 않음 → `hideCta`) |
| Proposal 입점 희망서 안내 | 「Plan 에서 메뉴 · 고정비를 적으면 …」 · 「(Plan 메뉴 설정에서 가져와요)」 · 「흐름 · Page · Plan 에서 …」 | 숨긴 화면으로 보내는 안내를 내지 않는다. 예전에 저장한 메뉴 설정은 「저장된 메뉴 설정」으로 계속 채운다(범례에는 그 값이 있을 때만) |
| Platform 업종 순위 「이 업종으로 입점 계산 →」 | 있음(Plan 업종칸으로) | 없음(`onTryIndustry` 를 넘기지 않음) |
| 문의함 대화의 문서 칸 | Proposal · Plan(사전 안내서) | 창업자 쪽: Proposal 만(Plan 문서는 표에 그대로) · **건물주 쪽: Proposal · 받은 Plan**(12-11 덧붙임 — 아래) |
| 건물주 탭 | Page · Proposal · Plan | Page · Proposal — `#/owner/plans` 는 `#/owner` 로, `#/owner/plan/<대화 id>` 는 문의함의 그 대화(`#/inquiry/<id>`)로 바꿔 연다(12-11) |
| 「내 사업」 바꿀 업종 안내 · 계정 홈 문구 | 「입점 계산 · 개업 후 Program …」 · 「입점 계산과 홍보 준비」 | 「입점 희망서(Proposal)의 업종이 …」 · 「빈 자리 확인과 입점 희망서까지」(Program 언급은 11-25 이후 낡은 글이라 함께 걷음) |
| Page 층 고르기 표의 이름 | 「비용 확인할 층」 · 「○층 비용 확인」 · 샘플 안내 「입점 계산」 | 「입점 희망서에 넣을 층」 · 「○층 고르기」 · 「입점 검토」(Page 는 11-30 D2 부터 Proposal 로 가므로 켠 상태에서도 맞는 말) |
| 옛 주소 `#/explore?track=posting…` | 계산 화면 | Page(고른 건물 그대로) |

Page 의 주 버튼 「이 자리로 입점 희망서 쓰기」→ Proposal 은 11-30 D2 그대로다(이번에 바꾸지 않음).

## 지우지 않은 것(「데이터는 없애지 말고」)

- 코드: `pages/PostingConsole` 과 하위(인테리어 · 메뉴 설정 · 시뮬레이션 · 결정 · `components/posting/PlanShare` · `lib/planNotice` …), 건물주 `OwnerPlans` · `OwnerPlan` —
  레일 항목(`NAV`) · 랜딩 항목(`STEPS`) · 칩 항목(`TRACK_CHIPS`) · 건물주 탭 항목(`TABS`)도 배열에 그대로 있다.
- 서버: `/ai/simulate-revenue` · `/ai/menu-benchmarks` · `/direct` 문서 API 와 테스트.
- DB: 문서 표 `direct_documents` 의 Plan 문서(화면에만 안 보인다).
- 이 브라우저의 저장값: 계산 초안 · 저장한 계산(`kind: posting`) · 메뉴 설정 요약(`lib/planSummary` — Proposal 이 계속 읽는다). Gold 는 건드리지 않았다.

## 함께 정리한 것 — 11-29 Plan 재구성의 중복 구현은 버렸다

같은 11-29 지시(인테리어 · 메뉴 → 시뮬레이션 → 결정 → 건물주 공유 · 주변 업종 지도는 Page 로)를 이 세션이 따로 구현한 브랜치(`feat/plan-interior-menu-owner-share-20261129`)가 있었는데,
main 에는 다른 세션의 구현(#293 · docs/decision-plan-after-contract-2026-11-29.md)이 이미 머지 · 배포돼 있었다. 겹치는 쪽은 **main 의 구현을 그대로 두고** 이 브랜치의 것은 싣지 않았다 —
Plan 은 어차피 숨기고, 이미 승인 · 배포된 쪽을 갈아엎을 이유가 없다. 그 브랜치에만 있던 것(계약 월세 · 관리비 · 면적을 서버 계산에 넣는 칸 등)은 Plan 을 다시 켤 때 다시 정한다.

## 지킨 규칙

- **PPPP 화면 보존 규칙** — 사용자 명시 지시로 정한 **예외 하나**다. 같은 변경에서 루트 CLAUDE.md 절 · AGENTS.md · 가드 · 결정 문서
  (`decision-pppp-screens-always-on-2026-10-21.md §9`)를 고쳤다. 진입로 셋과 R2 주 버튼의 행선지는 그대로다. 이 값 말고 다른 방법으로 Plan 을 숨기거나
  다른 트랙을 줄이면 여전히 위반이다.
- **직거래 규칙** — 바뀐 것 없음(Proposal 은 그대로 · 수수료 없음). 받는 개인정보도 늘지 않았다.

## 가드 · 검증

- `src/ppppScreens.test.tsx` — 기대 레일 = 「네 트랙 − 설정으로 숨긴 Plan」(셋 중 하나라도 빠지면 실패) · 「옛 주소 track=posting 은 Page 구현 화면」.
- `src/ppppScreens.planOn.test.tsx`(짝 가드) — 설정을 켜면 넷 · Plan 이 자기 구현 모듈 · 랜딩 넷 · 「네 단계」 · 건물주 세 탭 · 실제 `PostingConsole` 모듈이 남아 있다.
- `src/planHidden.test.tsx` — 실제 App · 흐름: 레일 셋 · Page 머리 「2 / 3」 · Platform/Proposal 에 Plan 입구를 넘기지 않음 · 옛 주소 → Page · `#/owner/plans` → `#/owner`.
- Plan 코드 자체는 `App.test.tsx` · `BusinessFlow.test.tsx` · `exploreDeepLink.test.tsx` 가 설정을 켠 채(`@/test/planOnScreen`) 계속 검증한다.
- 실화면 `scripts/pppp_screens_check.py` — 같은 설정 파일을 읽어 기대값을 정하고, 숨긴 동안 P1b(옛 주소 → Page)를 더 잰다.

## 정하지 않은 것

- 다시 켤 때(또는 코드를 지울 때) — 사용자 결정. 켜려면 `PLAN_ON_SCREEN = true` 한 줄.
- ~~숨긴 동안 건물주가 이미 받은 Plan 문서를 볼 길~~ → **2026-12-11 정함: 문의함에서만 보인다**(아래 덧붙임).
- 숨긴 동안 창업자가 이미 건물주에게 올린 Plan 문서를 보거나 거둘 길 — 지금은 화면에 없다(표에는 그대로 · 건물주에게는 보인다). 필요하면 창업자 쪽 문의함 대화에도 보일지 정한다.
- Proposal 의 「저장된 메뉴 설정」 — 예전에 Plan 에서 저장한 값이 있는 사람에게만 보인다. 오래 숨길 거라면 그 칸을 걷을지 정한다.

## 덧붙임 — 건물주가 받은 Plan 문서는 문의함에서만 (2026-12-11)

> 사용자(그대로): 「건물주가 받은 plan 문서는 문서함에만 보이게 설정」 — 코드 · 문서 어디에도 「문서함」이라는 화면은 없어,
> 위 「정하지 않은 것」의 「문의함에서만 보이게 할지」에 대한 답으로 읽었다(문서함 = 문의함 · `#/inbox`).

| 자리 | 12-01 숨긴 동안 | 12-11 부터(설정은 여전히 `PLAN_ON_SCREEN = false`) |
|---|---|---|
| 문의함 「받은 문의(건물주)」 줄 | 「Plan 도착」 표시 없음 | 계약한 창업자가 올린 Plan 이 있으면 줄 제목 옆에 「Plan 도착 · 안 읽음 / 읽음」 |
| 문의 대화(건물주) 문서 칸 | Proposal 만 | Proposal · **「계약한 창업자의 Plan(인테리어·시설 사전 안내서)」** — 내용 · 「읽었어요」(서버에 읽음 표시) · 「공사 승인이 아니에요」 안내 |
| 건물주 「Plan」 탭 · 목록 `#/owner/plans` | 없음 → `#/owner` | 그대로(없음 → `#/owner`) |
| 한 건 주소 `#/owner/plan/<대화 id>` | `#/owner` | **문의함의 그 대화** `#/inquiry/<id>` |
| 창업자 쪽(보낸 문의 줄 · 대화의 Plan 칸 · 「건물주에게 올리기」) | 없음 | 그대로 없음 |

- 서버 · 표는 그대로다 — 문서는 그 문의의 참여자에게만 보이고(`services/direct_documents`), Plan 은 「계약했다고 표시한 대화」에만 올라간다.
  문의함 줄의 도착 · 읽음은 서버가 이미 주던 `documents.plan`(`{seen, updated_at}`)을 그린 것이다. 받는 개인정보 · 계측 · 과금은 늘지 않았다.
- PPPP 화면 보존 규칙 — 레일 · 진입로 · 랜딩 질문 · 건물주 탭은 바뀌지 않았다(Plan 숨김 설정 그대로). 바뀐 것은 문의함 화면 안의 문서 칸뿐이다.
- 가드 · 테스트: `flow/role.test.tsx`(건물주 대화의 받은 Plan · 읽었어요 · 창업자 쪽 없음 · 문의함 줄 배지) · `planHidden.test.tsx`(`#/owner/plan/I1` → `#/inquiry/I1`).

