/** 입점 점검 다섯 갈래의 화면 이름 — 「입점 가능」「허가됨」이라 쓰지 않는다(UseCheckCard.test 가 지킨다). */
import type { UseAnswer, UseCheckStatus } from "@/lib/api";

export const USE_CHECK_LABEL: Record<UseCheckStatus, string> = {
  ledger_ok: "대장상 가능",
  needs_check: "확인 필요",
  use_change_needed: "대장상 용도 변경 필요",
  zoning_prohibited: "용도지역상 금지",
  missing_inputs: "자료 부족",
};

/** 좁은 칸(목록 줄 · 거르기 칩 · 12업종 표)의 말과 기호 — 색만으로 가르지 않는다(2026-12-26) */
export const USE_CHECK_SHORT: Record<UseCheckStatus, string> = { ...USE_CHECK_LABEL, use_change_needed: "용도 변경 필요" };
export const USE_CHECK_MARK: Record<UseCheckStatus, string> = {
  ledger_ok: "✓", needs_check: "?", use_change_needed: "!", zoning_prohibited: "✕", missing_inputs: "–",
};
/** 「확인 필요 3가지」 — 3단계의 점검 카드가 말하는 가짓수와 같다 */
export const answerText = ({ status, asks }: UseAnswer): string =>
  USE_CHECK_SHORT[status] + (status === "needs_check" && asks ? ` ${asks}가지` : "");
