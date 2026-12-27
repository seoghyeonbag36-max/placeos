/**
 * 찾는 자리(2026-12-24 사용자 지시) — 층 · 대로변 · 필요 면적 · 월세 상한(2층 이상이면 승강기)을 빈 층과 견준다.
 * 맞춤 상권 · 빈 자리 목록 · 지도 Page · 자리 상세가 모두 이 파일의 판정 하나로 센다 — 화면마다 수가 다르지 않게.
 *
 * - 답한 것만 견준다. 자료가 없으면 「모름」이다 — 「안 맞음」이라고 하지 않고, 「모두 맞음」에도 넣지 않는다.
 * - 합친 점수를 만들지 않는다. 몇 가지가 맞고 무엇이 어긋나는지 그대로 적는다.
 * - 빈 층은 찾는 면적보다 넓을 때가 많다. 버리지 않고 「그만큼만 나눠 쓰면 맞음」으로 따로 센다. 나눌 수 있는지는 건물주에게 물어야 안다.
 * - 월세는 빈 자리 목록과 같은 층별 추정(R-ONE 기준)이다. 대로변인지는 그 추정에 들어 있지 않다.
 * → docs/decision-founder-spot-conditions-2026-12-24.md
 */
import type { SpotDistrict, UseCheckStatus } from "@/lib/api";
import type { SpaceItem } from "./spaces";
import type { AreaBand, SpotAnswers } from "./state";
import { USE_CHECK_SHORT } from "./useCheckLabels";

/** 1평 = 3.3058㎡ — 서버 `services/rent_layer` 와 같은 값이라야 월세가 같다 */
const M2_PER_PY = 3.3058;
export const pyOf = (m2: number) => Math.round(m2 / M2_PER_PY);

export const AREAS: { value: AreaBand; min: number; max: number | null; title: string }[] = [
  { value: "0_10", min: 0, max: 10, title: "10평 미만" }, { value: "10_20", min: 10, max: 20, title: "10~20평" },
  { value: "20_40", min: 20, max: 40, title: "20~40평" }, { value: "40_up", min: 40, max: null, title: "40평 이상" },
];
export const RENT_CAPS = [300, 500, 1000];

const areaOf = (a: SpotAnswers) => AREAS.find((x) => x.value === a.area) ?? null;
const won = (n: number) => n.toLocaleString("ko-KR");

/** 필요 면적의 위쪽 끝(평) — 월세를 견줄 넓이. 「40평 이상」은 아는 쪽인 40평 */
export const needPy = (a: SpotAnswers): number | null => { const b = areaOf(a); return b && (b.max ?? b.min); };
/** 필요 면적(㎡) — 입점 희망서의 두 칸. 끝이 열린 쪽은 비운다 */
export const needM2 = (a: SpotAnswers): { min: number | null; max: number | null } => {
  const b = areaOf(a);
  return { min: b?.min ? Math.round(b.min * M2_PER_PY) : null, max: b?.max ? Math.round(b.max * M2_PER_PY) : null };
};

export const hasSpot = (a: SpotAnswers) => !!(a.floor || a.road || a.area || a.rentCap);

export type SpotKey = "floor" | "elevator" | "road" | "area" | "rent";
/** 조건마다 고른 답의 말 — 답하지 않은 것은 빈 글자 */
export const askedText = (a: SpotAnswers): Record<SpotKey, string> => ({
  floor: a.floor ? (a.floor === "first" ? "1층" : "2층 이상") : "", elevator: a.elevator ? "승강기 필요" : "",
  road: a.road ? (a.road === "big" ? "대로변" : "안쪽 길") : "", area: areaOf(a)?.title ?? "", rent: a.rentCap ? `월 ${won(a.rentCap)}만원까지` : "",
});
/** 고른 답 한 줄 — 「2층 이상 · 승강기 필요 · 대로변 · 10~20평 · 월 500만원까지」. 답한 것이 없으면 빈 글자 */
export const spotText = (a: SpotAnswers) => Object.values(askedText(a)).filter(Boolean).join(" · ");

export interface SpotFloor {
  floor: number;
  /** null = 모름 */
  bigRoad: boolean | null;
  elevator: boolean | null;
  areaM2: number;
  /** 층 전체의 추정 월세(만원) · 평당(만원). null = 임대료 통계가 없는 상권 */
  monthlyRent: number | null;
  rentPerPyeong: number | null;
}
export const floorOf = (s: SpaceItem): SpotFloor => ({
  floor: s.floor, bigRoad: s.unit?.big_road ?? null, elevator: s.unit?.elevator ?? null,
  areaM2: s.areaM2, monthlyRent: s.monthlyRent, rentPerPyeong: s.rentPerPyeong,
});

/** 이 층을 어떻게 쓰나 — 층이 필요한 넓이보다 넓으면 그만큼만(`partPy`). 월세도 쓰는 만큼으로 본다.
 *  「40평 이상」은 더 넓어도 맞다 — 층 전체가 월세 상한을 넘을 때만 40평으로 나눠 본다 */
export function usageOf(a: SpotAnswers, f: SpotFloor): { partPy: number | null; rent: number | null } {
  const whole = { partPy: null, rent: f.monthlyRent };
  const b = areaOf(a);
  const need = needPy(a);
  if (!b || need == null || pyOf(f.areaM2) <= need) return whole;
  if (b.max == null && !(a.rentCap != null && f.monthlyRent != null && f.monthlyRent > a.rentCap)) return whole;
  return { partPy: need, rent: f.rentPerPyeong == null ? null : Math.round(f.rentPerPyeong * need) };
}

/** part = 나눠 쓰면 맞음(면적만) · unknown = 자료 없음 */
export interface SpotCheck { key: SpotKey; status: "yes" | "part" | "no" | "unknown" }

/** 답한 조건마다 하나씩 */
export function spotChecks(a: SpotAnswers, f: SpotFloor): SpotCheck[] {
  const is = (v: boolean | null): SpotCheck["status"] => (v == null ? "unknown" : v ? "yes" : "no");
  const out: SpotCheck[] = [];
  const u = usageOf(a, f);
  const b = areaOf(a);
  if (a.floor) out.push({ key: "floor", status: is(a.floor === "first" ? f.floor === 1 : f.floor >= 2) });
  if (a.elevator) out.push({ key: "elevator", status: is(f.elevator) });
  if (a.road) out.push({ key: "road", status: is(f.bigRoad == null ? null : f.bigRoad === (a.road === "big")) });
  if (b) out.push({ key: "area", status: u.partPy != null ? "part" : pyOf(f.areaM2) >= b.min ? "yes" : "no" });
  if (a.rentCap != null) out.push({ key: "rent", status: is(u.rent == null ? null : u.rent <= a.rentCap) });
  return out;
}

/** all = 모두 맞음 · part = 그만큼만 나눠 쓰면 모두 맞음 · some = 안 맞거나 모르는 조건이 있음 */
export type SpotVerdict = "all" | "part" | "some";
export const verdictOf = (checks: SpotCheck[]): SpotVerdict =>
  checks.some((c) => c.status === "no" || c.status === "unknown") ? "some" : checks.some((c) => c.status === "part") ? "part" : "all";

/** 맞는 조건 수 — 나눠 쓰면 맞는 면적도 맞는 것으로 센다 */
export const matchCount = (checks: SpotCheck[]) => checks.filter((c) => c.status === "yes" || c.status === "part").length;

/** 맞는 조건이 많은 순 → 나누지 않아도 되는 층 먼저 → 월세 낮은 순 */
export const bySpot = (a: SpotAnswers) => (x: SpotFloor, y: SpotFloor): number => {
  const [cx, cy] = [spotChecks(a, x), spotChecks(a, y)];
  const divided = (c: SpotCheck[]) => (c.some((v) => v.status === "part") ? 1 : 0);
  return matchCount(cy) - matchCount(cx) || divided(cx) - divided(cy) || (x.monthlyRent ?? 1e9) - (y.monthlyRent ?? 1e9);
};

/** 좁은 칸의 한 마디 — 「모두 맞음」 · 「나눠 쓰면 맞음」 · 「4개 중 3개 맞음」 */
export function verdictShort(checks: SpotCheck[]): string {
  const verdict = verdictOf(checks);
  return verdict === "all" ? "모두 맞음" : verdict === "part" ? "나눠 쓰면 맞음" : `${checks.length}개 중 ${matchCount(checks)}개 맞음`;
}

const MISS: Record<SpotKey, (a: SpotAnswers) => string> = {
  floor: (a) => (a.floor === "first" ? "1층 아님" : "2층 이상 아님"), elevator: () => "승강기 없음",
  road: (a) => (a.road === "big" ? "대로변 아님" : "안쪽 길 아님"), area: () => "면적 작음", rent: () => "월세 상한 넘음",
};
const UNKNOWN: Record<SpotKey, string> = { floor: "층 모름", elevator: "승강기 모름", road: "대로변인지 모름", area: "면적 모름", rent: "월세 모름" };

/** 목록의 한 마디 — 「내 조건 4개 모두 맞음」 · 「20평만 나눠 쓰면 맞음」 · 「4개 중 3개 맞음(20평만 쓸 때) · 대로변 아님」 */
export function verdictText(a: SpotAnswers, f: SpotFloor): string {
  const checks = spotChecks(a, f);
  const verdict = verdictOf(checks);
  if (verdict === "all") return checks.length === 1 ? "내 조건과 맞음" : `내 조건 ${checks.length}개 모두 맞음`;
  if (verdict === "part") return `${needPy(a)}평만 나눠 쓰면 맞음`;
  const divided = checks.some((c) => c.status === "part") ? `(${needPy(a)}평만 쓸 때)` : "";
  const off = checks.filter((c) => c.status === "no" || c.status === "unknown").map((c) => (c.status === "no" ? MISS[c.key](a) : UNKNOWN[c.key]));
  return [checks.length > 1 && `${checks.length}개 중 ${matchCount(checks)}개 맞음${divided}`, ...off].filter(Boolean).join(" · ");
}

/** 용도 점검 갈래마다 몇 곳 */
export type UseCount = Partial<Record<UseCheckStatus, number>>;
export interface SpotCount {
  all: number; confirmed: number; part: number;
  /** 모두 맞는 층을 내 업종의 용도 점검으로 나눈 수 — 업종을 묻지 않은 표면 없다 */
  uses?: UseCount;
}
/** 서버가 묶어 준 표(`GET /founder/spots`)의 층 하나 — 월세 식은 빈 자리 목록의 서버 계산과 같다 */
function* floorsOf(d: SpotDistrict): Generator<[SpotFloor, boolean, UseCheckStatus | null]> {
  for (const [band, bigRoad, elevator, confirmed, areas, use] of d.floors) {
    const perM2 = d.rent?.[band] ?? null;
    for (const areaM2 of areas) {
      yield [{ floor: band || -1, bigRoad, elevator, areaM2, monthlyRent: perM2 == null ? null : Math.max(1, Math.round((perM2 * areaM2) / 10)),
        rentPerPyeong: perM2 == null ? null : Math.round(perM2 * M2_PER_PY) / 10 }, confirmed, use ?? null];
    }
  }
}
/** 조건에 모두 맞는 빈 층 수(그중 확정) · 나눠 쓰면 더 맞는 층 수. 월세 상한을 물었는데 임대료 통계가 없으면 null — 세지 못한 것이지 0곳이 아니다 */
export function countFloors(a: SpotAnswers, hasRent: boolean, floors: Iterable<readonly [SpotFloor, boolean, (UseCheckStatus | null)?]>): SpotCount | null {
  if (a.rentCap != null && !hasRent) return null;
  const n: SpotCount = { all: 0, confirmed: 0, part: 0 };
  for (const [floor, confirmed, use] of floors) {
    const verdict = verdictOf(spotChecks(a, floor));
    if (verdict === "all") {
      n.all += 1;
      if (confirmed) n.confirmed += 1;
      if (use) n.uses = { ...n.uses, [use]: (n.uses?.[use] ?? 0) + 1 };
    }
    if (verdict === "part") n.part += 1;
  }
  return n;
}

export const countSpots = (a: SpotAnswers, d: SpotDistrict) => countFloors(a, !!d.rent, floorsOf(d));

/** 용도 점검 갈래를 보이는 순서 — 가능에 가까운 쪽부터 */
export const USE_ORDER: UseCheckStatus[] = ["ledger_ok", "needs_check", "use_change_needed", "zoning_prohibited", "missing_inputs"];
/** 「확인 필요 12 · 용도 변경 필요 3」 */
export const usesText = (uses: UseCount): string =>
  USE_ORDER.filter((s) => uses[s]).map((s) => `${USE_CHECK_SHORT[s]} ${won(uses[s]!)}`).join(" · ");

/** `asked` = 찾는 자리를 하나라도 답했나. 답이 없으면 그 상권의 빈 층 전부다 */
export function countText(n: SpotCount | null, asked = true): string {
  if (!n) return "월세 통계가 없어 찾는 자리와 맞는 빈 층을 세지 못했어요";
  if (!asked) return n.all ? `빈 층 ${won(n.all)}곳(확정 ${won(n.confirmed)}곳)` : "빈 층 없음";
  if (n.all) return `찾는 자리와 맞는 빈 층 ${won(n.all)}곳(확정 ${won(n.confirmed)}곳)${n.part ? ` · 나눠 쓰면 ${won(n.part)}곳 더` : ""}`;
  return n.part ? `찾는 자리와 맞는 빈 층은 없고, 나눠 쓰면 ${won(n.part)}곳` : "찾는 자리와 맞는 빈 층 없음";
}

/** 그 상권에서 필요한 넓이만큼 빌리면 — 「20평이면 1층 월 약 340만원 추정 · 상한 안」. 2층 이상을 찾으면 2층 값으로 본다 */
export function rentLine(a: SpotAnswers, d: SpotDistrict): string | null {
  const need = needPy(a);
  const band = a.floor === "upper" ? 2 : 1;
  const perM2 = d.rent?.[band];
  if (need == null || perM2 == null) return null;
  const rent = Math.round((Math.round(perM2 * M2_PER_PY) / 10) * need);
  return `${need}평이면 ${band}층 월 약 ${won(rent)}만원 추정${a.rentCap == null ? "" : rent <= a.rentCap ? " · 상한 안" : " · 상한 넘음"}`;
}
