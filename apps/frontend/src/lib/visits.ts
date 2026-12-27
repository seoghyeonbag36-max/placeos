import type { Seen, VisitFloors } from "@/lib/api";

/** 방문자 현장 확인의 말(2026-12-27 · 보고서 추가 1) — 누르는 말과, 다음 사람에게 보이는 말 */
export const SEEN: readonly [Seen, string, string][] = [
  ["empty", "비어 있었어요", "비어 있었음"], ["open", "영업 중이었어요", "영업 중이었음"], ["unsure", "모르겠어요", "모르겠음"],
];
const month = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;

/** 「비어 있었음 2명, 마지막 2026년 12월」. 갈린 답은 갈린 채로 적는다 — 많은 쪽만 적으면 우리가 판정한 것이 된다 */
export function visitText(floor: VisitFloors[string] | undefined): string {
  return SEEN.flatMap(([key, , short]) => { const got = floor?.[key]; return got ? [`${short} ${got.n}명, 마지막 ${month(got.last)}`] : []; }).join(" · ");
}
