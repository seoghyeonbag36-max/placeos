/**
 * 흐름(화면설계서 5판 · 2026-10-12) — 사용자가 고른 답 한 벌.
 *
 * ## 왜 따로 두나
 * 5판은 「한 화면 한 질문」이라 답이 화면 24개에 흩어진다. 화면끼리 props 로 넘기면 새로고침·
 * 뒤로가기·주소 직접 열기에서 앞 답이 사라진다. 그래서 답은 **고르는 순간 여기에 쓰고**(§2-3),
 * 화면은 여기서 읽는다.
 *
 * ## 저장
 * 이 브라우저의 localStorage 한 키. 로그인 없이 끝까지 가는 흐름이라(C5) 서버에 먼저 쓰지 않는다.
 * 로그인하면 목적·업종·상권만 계정의 「내 사업」(/auth/workspace)으로 옮긴다(FlowApp).
 * 저장이 막혀도(사생활 보호 창) 이번 방문 동안은 메모리 값으로 돈다.
 *
 * ## 답을 바꾸면 그 뒤만 비운다(§2-3)
 * 업종을 바꾸면 상권·자리·비용을, 상권을 바꾸면 자리·비용을 비운다. 앞 답은 남긴다 —
 * `setGoal` · `setIndustry` · `setDistrict` · `setSpace` 가 그 규칙의 유일한 자리다.
 *
 * 2026-11-22: ④ 「작게 확인」의 답(검증 방식 mode · 아이템 item · 기간 runDays · 검증 예산 testBudget)을 걷었다 — Program 이
 * 「개업 후 계약을 맺은 공실에 대한 네트워킹·오프라인 마케팅」으로 좁혀져 그 질문 화면이 없다. 옛 저장값의 그 칸은 읽지 않고 버린다.
 */
import type { AgeBand, TimeBand, Visit } from "@/lib/api";
import type { BusinessGoal, BusinessState } from "@/lib/businessProfile";
import { COMPARE_MAX } from "@/lib/districtCompare";
import { isSiteRegion } from "@/lib/siteScope";

/** 권리금 답 — 없음(0, 관측) · 모름(null, 0 전제) · 금액(만원) */
export type PremiumAnswer = { kind: "none" } | { kind: "unknown" } | { kind: "amount"; manwon: number };

/** 예산 점검 입력 — 만원. null = 미확인(모름), 0 = 확인된 무료 */
export interface CostAnswers {
  budget: number | null;
  deposit: number | null;
  rent: number | null;
  maintenance: number | null;
  premium: number | null;
  fitout: number | null;
  equipment: number | null;
  /** 그 밖의 월 고정비(통신·보험·렌탈) — 서버가 이 칸이 비면 총액을 내지 않는다 */
  otherMonthly: number | null;
  reserveMonths: number;
  /** 건물주 확인 매물의 조건을 옮겨 적은 금액이면 그 매물의 상권(2026-12-22 · 상권을 적지 않은 매물은 "unknown"). 없으면 흐름에서 고른 자리에서 들은 금액이다 */
  listingDistrictId: string | null;
}

/** 목록과 지도는 같은 검색 조건을 쓴다. 상권을 바꾸면 초기화한다. */
export interface SpaceBrowse {
  first: boolean;
  confirmed: boolean;
  calcOnly: boolean;
  savedOnly: boolean;
  /** fit = 찾는 자리와 맞는 순(2026-12-24). 찾는 자리를 답하지 않았으면 월세 낮은 순으로 읽는다 */
  sort: "fit" | "rent" | "area" | "floor";
  shown: number;
}
export const emptySpaceBrowse = (): SpaceBrowse => ({ first: false, confirmed: false, calcOnly: false, savedOnly: false, sort: "fit", shown: 24 });

/** 고른 자리의 건물·좌표(2026-10-24). 홈이 지도 탐색을 그 건물로 열고(Page 의 선택 건물), 지도 미리보기에 핀을 꽂는다.
 *  자리 id(`vfu-{지번}-{층}`)에는 건물 id 가 없다 — 한 지번에 건물이 여럿일 수 있어서다. 그래서 고르는 순간 같이 적는다. */
export interface SpaceAt { buildingId: string | null; name: string; lat: number; lng: number }

/** 창업자 경로(2026-12-22)의 답 — 손님 · 시간 · 파는 것 · 가격대와, 그 답으로 고른 상권 종류 · 상권. 빈 답은 조건에서 뺀다 */
export interface TargetAnswers {
  ages: AgeBand[];
  gender: "female" | "male" | null;
  /** 여는 · 닫는 시각(0~23). 닫는 시각이 여는 시각보다 이르면 다음 날이고, 같으면 24시간이다 */
  open: number | null;
  close: number | null;
  /** 가장 바쁠 시간대 — 2개까지 */
  peaks: TimeBand[];
  /** `GET /founder/items` 의 key. 목록에 없으면 "other" */
  item: string | null;
  /** 고른 품목 이름 또는 직접 적은 말 */
  itemLabel: string | null;
  visit: Visit | null;
  /** 손님이 한 번에 내는 금액(원 · min 이상 max 미만). null = 안 정했다. 선택지가 품목마다 달라서 품목을 바꾸면 비운다 */
  pay: { min: number | null; max: number | null } | null;
  /** 같은 가게의 비중이 높은 곳부터 · 낮은 곳부터 */
  itemOrder: "many" | "few";
  /** 고른 상권 종류(T1~T10). null = 아직 손대지 않았다 — 상권 종류 화면은 닮은 순서 위의 셋을 골라 두고, 맞춤 상권은 종류로 거르지 않는다(2026-12-27) */
  types: string[] | null;
  /** 맞춤 상권에서 고른 후보 — 고른 순서대로 3곳까지. 지도 탐색이 이 이름으로 후보를 오간다 */
  picks: { id: string; name: string }[];
}

/** 필요 면적(평) — 앞 이상 뒤 이하 */
export type AreaBand = "0_10" | "10_20" | "20_40" | "40_up";
/** 찾는 자리(2026-12-24) — 상권 종류 다음에 묻는다. null · false = 안 정했다. 상권의 순서에도, 서버로 보내는 조건에도 쓰지 않는다 —
 *  빈 층과 견주기만 한다(flow/spot.ts). 그래서 바꿔도 고른 종류 · 후보 · 자리를 비우지 않는다 */
export interface SpotAnswers {
  floor: "first" | "upper" | null;
  road: "big" | "inner" | null;
  area: AreaBand | null;
  /** 만원. 빈 자리 목록을 거르는 월세(`FlowState.rentCap`)와 다른 답이다 — 이 답으로는 거르지 않는다 */
  rentCap: number | null;
  /** 승강기가 꼭 있어야 하나 — 2층 이상을 고른 사람에게만 묻는다 */
  elevator: boolean;
}

export interface FlowState {
  v: 1;
  /** 상권부터 고르는 길(「마음에 둔 상권이 이미 있어요」)로 왔나 */
  startupOrder?: "region" | null;
  startupRegion?: string | null;
  goal: BusinessGoal | null;
  /** `GET /ai/industries` 의 key. 바꾸기면 **지금** 업종 */
  industryKey: string | null;
  /** 기타 — 직접 적은 업종 */
  customIndustry: string | null;
  /** 바꾸기·옮기기의 지금 가게 상권 */
  homeDistrictId: string | null;
  /** 바꾸기: 바꿔 볼 업종 */
  targetIndustryKey: string | null;
  /** 보는 상권 */
  districtId: string | null;
  target: TargetAnswers;
  spot: SpotAnswers;
  /** 월세 상한(만원) — null = 다 보기 */
  rentCap: number | null;
  rentCapAnswered: boolean;
  spaceBrowse: SpaceBrowse;
  /** 고른 빈 자리(층) — `vfu-…` */
  spaceId: string | null;
  /** 홈에 보일 그 자리 이름(「성수빌딩 1층」) */
  spaceLabel: string | null;
  /** 그 자리의 건물·좌표 — 이 칸 없이 저장된 옛 답이면 null(자리 상세를 다시 열면 채워진다) */
  spaceAt: SpaceAt | null;
  premium: PremiumAnswer | null;
  /** R5 에서 고른 가격대(premium/value/factory) */
  tier: string | null;
  costs: CostAnswers;
  /** 마지막으로 연 흐름 주소 — 홈의 「이어서」 */
  lastPath: string | null;
  /** 받은 링크로 채운 답이면 그 링크의 `a`(share.ts). 답을 하나라도 바꾸면 비운다 — 그때부터 내 답이다 */
  link: string | null;
}

export const FLOW_KEY = "placeos.flow.v1";

export const emptyCosts = (): CostAnswers => ({
  budget: null, deposit: null, rent: null, maintenance: null, premium: null, fitout: null, equipment: null, otherMonthly: null,
  reserveMonths: 3, listingDistrictId: null,
});

const AGES: readonly AgeBand[] = ["10", "20", "30", "40", "50", "60"];
const TIME_BANDS: readonly TimeBand[] = ["00_06", "06_11", "11_14", "14_17", "17_21", "21_24"];

export const emptyTarget = (): TargetAnswers => ({
  ages: [], gender: null, open: null, close: null, peaks: [], item: null, itemLabel: null, visit: null, pay: null, itemOrder: "many", types: null, picks: [],
});

export const emptySpot = (): SpotAnswers => ({ floor: null, road: null, area: null, rentCap: null, elevator: false });

export const emptyFlow = (): FlowState => ({
  v: 1, startupOrder: null, startupRegion: null, goal: null, industryKey: null, customIndustry: null, homeDistrictId: null, targetIndustryKey: null,
  districtId: null, target: emptyTarget(), spot: emptySpot(), rentCap: null, rentCapAnswered: false, spaceId: null, spaceLabel: null, spaceAt: null, premium: null, tier: null,
  costs: emptyCosts(), spaceBrowse: emptySpaceBrowse(), lastPath: null, link: null,
});

/** 아직 아무 답도 없나 — 마지막 주소는 답이 아니다 */
export const isBlank = (s: FlowState) => JSON.stringify({ ...s, lastPath: null }) === JSON.stringify(emptyFlow());

let memory: FlowState | null = null;

const isGoal = (v: unknown): v is BusinessGoal => v === "start" || v === "pivot" || v === "move";
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const coord = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const parseAt = (v: unknown): SpaceAt | null => {
  const at = v as Partial<SpaceAt> | null | undefined;
  return at && coord(at.lat) && coord(at.lng) ? { buildingId: str(at.buildingId), name: str(at.name) ?? "", lat: at.lat, lng: at.lng } : null;
};

const hour = (v: unknown): number | null => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 23 ? (v as number) : null);
/** 서버가 받는 범위(1원 ~ 1억 원 · schemas/founder `Won`) 밖이면 버린다 — 그대로 보내면 거절당해 상권 종류를 볼 수 없다 */
const won = (v: unknown): number | null => (Number.isInteger(v) && (v as number) > 0 && (v as number) <= 100_000_000 ? (v as number) : null);
function parsePay(raw: Partial<NonNullable<TargetAnswers["pay"]>> | null | undefined): TargetAnswers["pay"] {
  const min = won(raw?.min), max = won(raw?.max);
  return (min ?? 0) < (max ?? Infinity) && (min ?? max) != null ? { min, max } : null;
}
export function parseTarget(raw: unknown): TargetAnswers {
  const v = (raw ?? {}) as Partial<TargetAnswers>;
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  return {
    ages: AGES.filter((a) => list(v.ages).includes(a)),
    gender: v.gender === "female" || v.gender === "male" ? v.gender : null,
    open: hour(v.open), close: hour(v.close),
    peaks: TIME_BANDS.filter((b) => list(v.peaks).includes(b)).slice(0, 2),
    item: str(v.item), itemLabel: str(v.itemLabel),
    visit: v.visit === "passing" || v.visit === "destination" ? v.visit : null,
    pay: parsePay(v.pay),
    itemOrder: v.itemOrder === "few" ? "few" : "many",
    types: Array.isArray(v.types) ? v.types.filter((t) => str(t)) : null,
    picks: (list(v.picks) as TargetAnswers["picks"]).filter((p) => str(p?.id) && str(p?.name)).map(({ id, name }) => ({ id, name })).slice(0, COMPARE_MAX),
  };
}

const AREA_BANDS: readonly AreaBand[] = ["0_10", "10_20", "20_40", "40_up"];
export function parseSpot(raw: unknown): SpotAnswers {
  const v = (raw ?? {}) as Partial<SpotAnswers>;
  const floor = v.floor === "first" || v.floor === "upper" ? v.floor : null;
  return {
    floor, road: v.road === "big" || v.road === "inner" ? v.road : null,
    area: AREA_BANDS.find((b) => b === v.area) ?? null, rentCap: num(v.rentCap) || null,
    elevator: floor === "upper" && v.elevator === true,
  };
}

/** 저장된 값을 읽는다. 모양이 깨진 칸은 버리고 나머지는 살린다 — 한 칸 때문에 전부 잃지 않게. */
export function loadFlow(): FlowState {
  let raw: string | null;
  try { raw = window.localStorage.getItem(FLOW_KEY); } catch { return memory ?? emptyFlow(); }
  if (!raw) return memory ?? emptyFlow();
  try {
    const v = JSON.parse(raw);
    const base = emptyFlow();
    const c = v?.costs ?? {};
    const premium = v?.premium;
    return {
      ...base,
      startupOrder: v?.startupOrder === "region" ? "region" : null,
      // 보이는 지역만 되살린다 — 서울만 보일 때(2026-11-10) 전에 고른 「경기」 등은 비운다(lib/siteScope)
      startupRegion: isSiteRegion(v?.startupRegion) ? v.startupRegion : null,
      goal: isGoal(v?.goal) ? v.goal : null,
      industryKey: str(v?.industryKey),
      customIndustry: str(v?.customIndustry),
      homeDistrictId: str(v?.homeDistrictId),
      targetIndustryKey: str(v?.targetIndustryKey),
      districtId: str(v?.districtId),
      target: parseTarget(v?.target),
      spot: parseSpot(v?.spot),
      rentCap: num(v?.rentCap),
      rentCapAnswered: v?.rentCapAnswered === true,
      spaceBrowse: {
        first: v?.spaceBrowse?.first === true, confirmed: v?.spaceBrowse?.confirmed === true,
        calcOnly: v?.spaceBrowse?.calcOnly === true, savedOnly: v?.spaceBrowse?.savedOnly === true,
        sort: ["rent", "area", "floor"].includes(v?.spaceBrowse?.sort) ? v.spaceBrowse.sort : "fit",
        shown: Math.max(24, Math.min(2000, Math.floor(num(v?.spaceBrowse?.shown) ?? 24))),
      },
      spaceId: str(v?.spaceId),
      spaceLabel: str(v?.spaceLabel),
      spaceAt: str(v?.spaceId) ? parseAt(v?.spaceAt) : null,
      premium: premium?.kind === "none" || premium?.kind === "unknown" ? { kind: premium.kind }
        : premium?.kind === "amount" && num(premium.manwon) != null ? { kind: "amount", manwon: premium.manwon } : null,
      tier: str(v?.tier),
      costs: {
        budget: num(c.budget), deposit: num(c.deposit), rent: num(c.rent), maintenance: num(c.maintenance),
        premium: num(c.premium), fitout: num(c.fitout), equipment: num(c.equipment), otherMonthly: num(c.otherMonthly),
        reserveMonths: num(c.reserveMonths) ?? 3, listingDistrictId: str(c.listingDistrictId),
      },
      // 옛 답의 mode · item · runDays · testBudget(④ 작게 확인 · 11-22 제외)은 읽지 않는다
      lastPath: str(v?.lastPath), link: str(v?.link),
    };
  } catch {
    return emptyFlow();
  }
}

export function saveFlow(state: FlowState): void {
  memory = state;
  try { window.localStorage.setItem(FLOW_KEY, JSON.stringify(state)); } catch { /* 메모리 값으로 돈다 */ }
}

export function clearFlow(): void {
  memory = null;
  try { window.localStorage.removeItem(FLOW_KEY); } catch { /* 지울 것이 없다 */ }
}

/* ── 답 바꾸기 — 그 뒤만 비운다(§2-3) ─────────────────────────────────────── */

const clearSpaceOn = (s: FlowState): FlowState => ({
  ...s, spaceId: null, spaceLabel: null, spaceAt: null, premium: null, tier: null, costs: { ...emptyCosts(), budget: s.costs.budget },
});
const clearDistrictOn = (s: FlowState): FlowState => ({ ...clearSpaceOn(s), districtId: null, rentCap: null, rentCapAnswered: false, spaceBrowse: emptySpaceBrowse() });

export function setGoal(s: FlowState, goal: BusinessGoal): FlowState {
  if (s.goal === goal) return s;
  return clearDistrictOn({ ...s, goal, startupOrder: null, startupRegion: null, industryKey: null, customIndustry: null, homeDistrictId: null, targetIndustryKey: null,
    target: emptyTarget(), spot: emptySpot() });
}

/** 「마음에 둔 상권이 이미 있어요」 — 상권부터 고르는 길. 새 가게를 준비하던 사람의 답은 들어서기만 해서는 지우지 않는다. 다른 상권을 고르면 그 뒤가 비워진다(setStartupDistrict) */
export const setRegionFirst = (s: FlowState): FlowState => (s.startupOrder === "region" ? s : { ...setGoal(s, "start"), startupOrder: "region" });

/** 창업자 경로의 첫 답(2026-12-22) — 분야부터 고르는 새 가게. 상권부터 고르던 사람이 같은 분야를 누르면 고른 상권 · 자리 · 금액으로 이어 가고,
 *  다른 분야를 누르면 그 뒤가 비워진다(setIndustry) */
export function setFieldFirst(s: FlowState): FlowState {
  const start = setGoal(s, "start");
  return start.startupOrder ? { ...start, startupOrder: null, startupRegion: null } : start;
}

export function setIndustry(s: FlowState, industryKey: string, customIndustry: string | null = null): FlowState {
  if (s.industryKey === industryKey && s.customIndustry === customIndustry) return s;
  const keepHome = s.goal !== "start";
  const next = clearDistrictOn({ ...s, industryKey, customIndustry, targetIndustryKey: null, target: emptyTarget(), spot: emptySpot(),
    homeDistrictId: keepHome ? s.homeDistrictId : null });
  // 상권별 창업은 상권을 업종보다 먼저 고른다. 업종을 바꿔도 앞 답인 상권은 유지한다.
  return s.goal === "start" && s.startupOrder === "region" ? { ...next, districtId: s.districtId } : next;
}

/** 손님 · 시간 · 파는 것 · 가격대. 답이 바뀌면 그 답으로 고른 종류 · 후보를 비운다. 보던 상권과 그 뒤(자리 · 비용)는 그 상권이 후보였을 때만 비운다 —
 *  이 질문들이 생기기 전에, 또는 직접 고른 상권은 이 답에서 나온 것이 아니다 */
export function setTarget(s: FlowState, patch: Partial<TargetAnswers>): FlowState {
  const target = { ...s.target, ...patch };
  if (JSON.stringify(target) === JSON.stringify(s.target)) return s;
  const next = { ...s, target: { ...target, types: null, picks: [] } };
  return s.target.picks.some((p) => p.id === s.districtId) ? clearDistrictOn(next) : next;
}

/** 찾는 자리. 답하면 빈 자리 목록도 그 순서로 연다 — 앞서 고른 정렬이 남아 답이 안 먹은 것처럼 보이지 않게 */
export function setSpot(s: FlowState, patch: Partial<SpotAnswers>): FlowState {
  const spot = { ...s.spot, ...patch };
  if (spot.floor !== "upper") spot.elevator = false;      // 묻지 않는 답이 남아 조건으로 세지 않게
  return { ...s, spot, spaceBrowse: { ...s.spaceBrowse, sort: "fit", shown: emptySpaceBrowse().shown } };
}

/** 고른 품목의 key. 목록에 없어 직접 적은 것은 서버가 모르므로 null */
export const pickedItem = (s: FlowState): string | null => (s.target.item === "other" ? null : s.target.item);

/** 상권별 창업의 앞 답인 상권을 바꾸면 업종부터 다시 고른다. */
export function setStartupDistrict(s: FlowState, id: string): FlowState {
  if (s.districtId === id) return s;
  return { ...setDistrict(s, id), industryKey: null, customIndustry: null, targetIndustryKey: null, target: emptyTarget(), spot: emptySpot() };
}

export function setHomeDistrict(s: FlowState, id: string): FlowState {
  if (s.homeDistrictId === id) return s;
  // 옮기기·바꾸기는 지금 상권이 순위의 기준이다 — 보는 상권 뒤를 비운다
  return clearDistrictOn({ ...s, homeDistrictId: id });
}

export function setDistrict(s: FlowState, id: string): FlowState {
  if (s.districtId === id) return s;
  return { ...clearDistrictOn(s), districtId: id };
}

/** 자리에 딸린 답이 있는가 — 상권이나 자리를 바꾸면 setDistrict · setSpace 가 자리·권리금·가격대·금액(예산 빼고)을 비운다(§2-3) */
export function hasSpaceAnswers(s: FlowState): boolean {
  const c = s.costs;
  return !!s.spaceId || !!s.premium || !!s.tier
    || [c.deposit, c.rent, c.maintenance, c.premium, c.fitout, c.equipment, c.otherMonthly].some((v) => v != null);
}

/** 상권을 바꾸면 비워지는 답이 있는가 */
export const losesAnswers = (s: FlowState, to: string): boolean => s.districtId !== to && hasSpaceAnswers(s);

/** 고른 자리의 금액을 적으러 간다 — 남아 있는 금액이 건물주 확인 매물에서 옮겨 온 것이면 이 자리 것이 아니라서 비우고 새로 묻는다 */
export function startSpaceCosts(s: FlowState): FlowState {
  if (!s.costs.listingDistrictId) return s;
  return { ...s, costs: { ...s.costs, deposit: null, rent: null, maintenance: null, premium: null, listingDistrictId: null } };
}

const sameAt = (a: SpaceAt | null, b: SpaceAt | null) =>
  a === b || (!!a && !!b && a.buildingId === b.buildingId && a.name === b.name && a.lat === b.lat && a.lng === b.lng);

export function setSpace(s: FlowState, spaceId: string, label: string | null = null, at: SpaceAt | null = null): FlowState {
  if (s.spaceId === spaceId) {
    // 같은 자리 — 이름표·위치만 채운다(옛 답에 없던 위치를 자리 상세가 채운다). 바뀐 것이 없으면 같은 객체(다시 그리지 않게)
    const nextLabel = label && s.spaceLabel !== label ? label : s.spaceLabel;
    const nextAt = at && !sameAt(s.spaceAt, at) ? at : s.spaceAt;
    return nextLabel === s.spaceLabel && nextAt === s.spaceAt ? s : { ...s, spaceLabel: nextLabel, spaceAt: nextAt };
  }
  return { ...clearSpaceOn(s), spaceId, spaceLabel: label, spaceAt: at };
}

/** 흐름 답 → 계정의 「내 사업」. 목적·업종이 없으면 옮길 것이 없다 */
export function flowToBusiness(s: FlowState): BusinessState {
  if (!s.goal || !s.industryKey) return { status: "unset" };
  if (s.goal !== "start" && !s.homeDistrictId) return { status: "unset" };
  return {
    status: "set",
    profile: {
      goal: s.goal, industryKey: s.industryKey,
      homeDistrictId: s.goal === "start" ? null : s.homeDistrictId,
      ...(s.goal === "pivot" ? { targetIndustryKey: s.targetIndustryKey } : {}),
      ...(s.industryKey === "other" && s.customIndustry ? { customIndustry: s.customIndustry } : {}),
    },
  };
}

/** 계정의 「내 사업」 → 흐름(흐름이 비어 있을 때만 쓴다 — 로그인한 사람이 다른 기기에서 이어 갈 때) */
export function businessToFlow(b: BusinessState, base: FlowState = emptyFlow()): FlowState {
  if (b.status !== "set") return base;
  const p = b.profile;
  return {
    ...base, goal: p.goal, industryKey: p.industryKey, customIndustry: p.customIndustry ?? null,
    homeDistrictId: p.homeDistrictId, targetIndustryKey: p.targetIndustryKey ?? null,
    districtId: p.goal === "start" ? null : p.homeDistrictId,
  };
}
