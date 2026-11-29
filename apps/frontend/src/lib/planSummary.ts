/**
 * Plan(「메뉴 설정」)에 창업자가 적은 값의 요약 — Proposal 「입점 희망서 작성」이 빈칸을 채울 때 읽는다(2026-11-29).
 *
 * - 이 브라우저 탭 동안만 둔다(sessionStorage). 서버로 보내지 않는다 — 메뉴 · 객단가 · 고정비는 창업자 본인의 계산 재료다.
 * - Plan 화면을 떠나면 메뉴 설정 칸이 사라져도(트랙을 바꾸면 화면이 내려간다) 여기 남은 요약으로 Proposal 이 채운다.
 * - `requiredDaily` · `industryFoodRate` 는 PlaceOS 가 계산하거나 출처에서 옮긴 값이다 — 희망서 칸에 넣지 않고 참고로만 보인다(L16).
 */
export interface PlanSummary {
  v: 1;
  /** 개인사업 · 가맹점 */
  ownership: "independent" | "franchise";
  /** 이름을 적은 메뉴만(적은 순서) */
  menuNames: string[];
  /** 월 영업일 · 하루 영업 시간 — 적지 않았으면 null */
  openDays: number | null;
  hoursPerDay: number | null;
  /** 메뉴 비중으로 본 객단가(원) · 원가율(0~1) — 판매가 · 원가를 적은 메뉴가 있을 때만 */
  avgPrice: number | null;
  costRate: number | null;
  /** 인건비 + 관리비·공과금 + 기타(만원 · 가맹점이면 광고분담금 포함) — 세 칸을 다 채웠을 때만. 월세 · 장비 감가상각은 빼고 */
  fixedMonthly: number | null;
  /** 장비 이름 */
  equipment: string[];
  /** Plan 이 계산한 자리의 하루 필요 판매량 — 참고만(L16) */
  requiredDaily: number | null;
  /** 그 계산을 한 자리(「○○빌딩 1F」) — Proposal 의 자리와 다를 수 있어 참고 줄에 같이 적는다. 모르면 null */
  place: string | null;
  /** 업종 평균 식재료비 비율(% · 농식품부 2025) — 참고만 */
  industryFoodRate: number | null;
  updatedAt: number;
}

export const PLAN_SUMMARY_KEY = "placeos.planSummary.v1";

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim()) : []);

let memory: PlanSummary | null = null;

/** 저장(이 탭 동안만). 저장소를 못 쓰면 메모리에만 둔다 — 실패로 화면을 멈추지 않는다 */
export function savePlanSummary(s: Omit<PlanSummary, "v" | "updatedAt">): void {
  const value: PlanSummary = { ...s, v: 1, updatedAt: Date.now() };
  memory = value;
  try { window.sessionStorage.setItem(PLAN_SUMMARY_KEY, JSON.stringify(value)); } catch { /* 사생활 보호 모드 등 — 메모리 값으로 충분하다 */ }
  // 같은 탭의 다른 쪽(Plan 「건물주 공유」)이 메뉴를 고치는 대로 따라오게 알린다 — sessionStorage 의 storage 이벤트는 다른 탭에만 간다
  try { window.dispatchEvent(new Event(PLAN_SUMMARY_EVENT)); } catch { /* 이벤트를 못 보내도 저장은 됐다 */ }
}

/** 메뉴 설정 요약이 바뀔 때 같은 탭에서 올리는 이벤트(2026-11-29) */
export const PLAN_SUMMARY_EVENT = "placeos:planSummary";

/** 읽기. 모양이 깨진 칸은 비운다(한 칸 때문에 전부 잃지 않게) */
export function loadPlanSummary(): PlanSummary | null {
  let raw: string | null;
  try { raw = window.sessionStorage.getItem(PLAN_SUMMARY_KEY); } catch { return memory; }
  if (!raw) return memory;
  try {
    const v = JSON.parse(raw) as Partial<PlanSummary>;
    if (!v || v.v !== 1) return memory;
    return {
      v: 1,
      ownership: v.ownership === "franchise" ? "franchise" : "independent",
      menuNames: strs(v.menuNames),
      openDays: num(v.openDays), hoursPerDay: num(v.hoursPerDay),
      avgPrice: num(v.avgPrice), costRate: num(v.costRate) != null && (v.costRate as number) <= 1 ? (v.costRate as number) : null,
      fixedMonthly: num(v.fixedMonthly),
      equipment: strs(v.equipment),
      requiredDaily: num(v.requiredDaily), industryFoodRate: num(v.industryFoodRate),
      place: typeof v.place === "string" && v.place.trim() ? v.place.trim() : null,
      updatedAt: num(v.updatedAt) ?? 0,
    };
  } catch { return memory; }
}

export function clearPlanSummary(): void {
  memory = null;
  try { window.sessionStorage.removeItem(PLAN_SUMMARY_KEY); } catch { /* 없음 */ }
}
