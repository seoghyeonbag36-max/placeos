/**
 * 테스트 전용 — Plan 을 화면에 **켠** lib/screenFlags(2026-12-01). Plan 은 화면에서만 숨겼고 코드는 남아 있으므로,
 * 계산 화면(PostingConsole) · Proposal → Plan · Posting 주소 · Platform → Plan 업종 인계 같은 숨긴 화면의 코드를 이 설정으로 계속 검증한다.
 *
 * 쓰는 법(파일 맨 위 — vi.mock 은 끌어올려진다):
 *   vi.mock("@/lib/screenFlags", async () => (await import("@/test/planOnScreen")).planOnScreen);
 */
import type * as ScreenFlags from "@/lib/screenFlags";

export const planOnScreen: typeof ScreenFlags = {
  PLAN_ON_SCREEN: true,
  visibleTracks: <T extends { track: string }>(items: readonly T[]): T[] => [...items],
  screenTrack: (track) => track,
  stepCountWord: (n) => ({ 3: "세", 4: "네" } as Record<number, string>)[n] ?? String(n),
};
