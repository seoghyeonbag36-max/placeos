import type { ExploreTrack } from "@/flow/route";

/**
 * 화면 표시 설정 — 2026-12-01 사용자 지시 「SpaceOS plan 파트 데이터는 없애지말고 화면에만 안보이게 설정」.
 *
 * `PLAN_ON_SCREEN = false` 이면 Plan(계약 이후 계산 화면 · 트랙 키 `posting` · pages/PostingConsole)을 **화면에서만** 숨긴다:
 *   창업자 — 레일 · 단계 머리 · 랜딩 질문 · 홈 칩 · 상권 소개 문구 · Platform 「이 업종으로 입점 계산」 · Proposal 끝 「계약을 맺었다면 · Plan 으로」 ·
 *            입점 희망서의 Plan 안내 · 문의함의 (창업자 쪽) Plan 문서 칸 / 건물주 — 「Plan」 탭(계약한 창업자의 사전 안내서)과 그 주소.
 *   옛 주소 `track=posting` 은 Page 로, 건물주 `#/owner/plans` 는 건물주 첫 탭으로, `#/owner/plan/<대화 id>` 는 문의함의 그 대화로 연다.
 *   2026-12-11 사용자 지시 「건물주가 받은 plan 문서는 문서함(문의함)에만 보이게」: 건물주가 받은 Plan 문서는 숨긴 동안에도
 *   **문의함에서만** 보인다 — 받은 문의 줄의 「Plan 도착 · 안 읽음/읽음」 · 그 대화의 문서 칸과 「읽었어요」(flow/screens/Inbox).
 * 지우지 않는 것: PostingConsole · PlanShare 등 코드 · 서버 API(/ai/simulate-revenue · /ai/menu-benchmarks · /direct 문서) ·
 *   문서 표(direct_documents)의 Plan 문서 · 이 브라우저에 저장된 계산 초안 · 저장한 계산 · 메뉴 설정 요약(lib/planSummary — Proposal 이 계속 읽는다) · Gold.
 * 다시 켜려면 이 값을 `true` 로 바꾼다 — 레일 · 랜딩 · 건물주 탭 · 가드(src/ppppScreens.test.tsx)가 함께 돌아온다.
 * ⛔ PPPP 화면 보존 규칙의 예외는 이 한 값뿐이다 → CLAUDE.md · docs/decision-plan-hidden-2026-12-01.md
 */
export const PLAN_ON_SCREEN: boolean = false;

/** 화면에 보이는 트랙만(순서 그대로) — Plan 을 숨긴 동안 `posting` 을 뺀다 */
export function visibleTracks<T extends { track: string }>(items: readonly T[]): T[] {
  return items.filter((item) => PLAN_ON_SCREEN || item.track !== "posting");
}

/** 주소의 트랙 → 화면에서 열 트랙. Plan 을 숨긴 동안 `posting` 은 Page(고른 건물 그대로)로 연다 */
export function screenTrack(track: ExploreTrack): ExploreTrack {
  return track === "posting" && !PLAN_ON_SCREEN ? "page" : track;
}

/** 단계 수를 한글로(「세 단계」 · 「네 단계」) */
export const stepCountWord = (n: number): string => ({ 3: "세", 4: "네" } as Record<number, string>)[n] ?? String(n);
