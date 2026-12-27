/** 거점 공실률 라벨 — docs/finding-anchor-gap-2026-09.md §4-2 의 표(2026-09-28).
 *  주 지표와 대조 지표는 서로 다른 수라 같은 "공실률" 이름을 붙이지 않는다. 새 라벨을 짓지 않는다.
 *  「실측」은 2026-12-26 에 「대장」으로 — 현장에서 확인한 값으로 읽혔다(docs/decision-service-report-order-2026-12-26.md). */
export const VACANCY_LABEL = {
  primary: "거점 전체 공실률 (대장·호실 기준)",
  contrast: "중대형 상가 공실률 (R-ONE 정렬)",
  anchor: "R-ONE 중대형 (최신 분기)",
  gap: "정렬 격차",
  band: "불확실 구간",
} as const;

/** 빈 자리 수는 어느 화면에서나 「빈 층」 하나로 센다(2026-12-26). 호실(공실률의 분자)과 건물 단위 자리(업종 추천 · 본전 계산의 표본)는
 *  단위가 달라 계산 설명 안에만 적는다. 「실측」이라 적지 않는다 — 현장에서 확인한 수가 아니다. */
export interface VacantFloors { confirmed: number; probable: number }
const ko = (n: number) => n.toLocaleString("ko-KR");
export const vacantTotal = (v: VacantFloors) => v.confirmed + v.probable;
/** 층 목록 응답(`/floor-vacancies`)의 그 상권 전체 빈 층 수 — 상권 목록의 `vacant_floors` 와 같은 값 */
export const floorCounts = (f: { counts: VacantFloors; counts_all: Partial<VacantFloors> }): VacantFloors =>
  ({ confirmed: f.counts_all.confirmed ?? f.counts.confirmed, probable: f.counts_all.probable ?? f.counts.probable });
/** 「확정 107, 추정 18」 — 없는 쪽은 적지 않는다 */
export const vacantSplit = (v: VacantFloors) =>
  [v.confirmed ? `확정 ${ko(v.confirmed)}` : null, v.probable ? `추정 ${ko(v.probable)}` : null].filter(Boolean).join(", ");
/** 「빈 층 125곳(확정 107, 추정 18)」 */
export const vacantText = (v: VacantFloors) => `빈 층 ${ko(vacantTotal(v))}곳${vacantTotal(v) ? `(${vacantSplit(v)})` : ""}`;
export const VACANT_NOTE = "빈 층은 건축물대장과 상가정보로 센 수예요. 현장에서 확인한 것은 아니에요. "
  + "확정은 층마다 가게를 견줘 비어 있는 층, 추정은 층을 모르는 가게가 있어 비었을 수 있는 층이에요.";

export const signed = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;

/** 불확실 구간 — hi 는 낙관(상한 점유 → 낮은 공실), lo 는 비관. 작은 쪽부터 적는다. */
export function bandText(hi: number | null, lo: number | null): string | null {
  if (hi == null || lo == null) return null;
  return `${Math.min(hi, lo).toFixed(1)}~${Math.max(hi, lo).toFixed(1)}%`;
}

