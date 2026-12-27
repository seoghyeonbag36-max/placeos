/** PlaceOS 백엔드 API 클라이언트 (골격). */

// 타입만 가져온다(런타임 순환 없음) — 정의는 clientTiming.ts 에 둔다(백엔드 드리프트 테스트가 거기서 읽는다).
import { API_ORIGIN, IS_APP } from "@/app-shell/env";
import type { ClientMetric } from "@/lib/clientTiming";
import type { Notice, NoticeTag } from "@/lib/notices";
import type { SceneFile } from "@/lib/sceneGeo";
import type { QnaAdminList, QnaAdminQuestion, QnaList, QnaQuestion } from "@/lib/qna";
import { clearToken, loadToken } from "@/lib/session";
import { isSiteCity, isSiteRankGroup, isSiteSido } from "@/lib/siteScope";

const BASE = `${API_ORIGIN}/api/v1`;

export type FounderCosts = Record<"deposit" | "premium" | "fitout" | "equipment" | "rent" | "maintenance" | "other_monthly" | "budget", number | null> & { reserve_months: number };
export interface FounderAssessment {
  source: "user_input"; currency: "KRW"; known_initial: number; known_monthly: number;
  required_cash: number | null; budget_remaining: number | null; missing_fields: string[];
  status: "incomplete" | "within_budget" | "over_budget" | "budget_unknown"; note: string;
}
export async function assessFounderCosts(costs: FounderCosts, signal?: AbortSignal): Promise<FounderAssessment> {
  const response = await analysisFetch("/founder/costs", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(costs), signal,
  });
  if (!response.ok) throw new Error("비용을 검토하지 못했습니다. 입력값을 확인하고 다시 시도해 주세요.");
  return response.json();
}

export interface BenchmarkIndustry { key: string; label: string }
export interface BenchmarkPlace {
  id: string; name: string; category: string; address: string; phone: string | null;
  lat: number; lng: number; place_url: string; distance_m: number;
}
export interface BenchmarkPlaces {
  district_id: string; industry_key: string; source: "kakao_local"; scope: "measured_cells";
  queried_at: string; truncated: boolean; note: string; places: BenchmarkPlace[];
}
export const listBenchmarkIndustries = () =>
  getJSON<{ industries: BenchmarkIndustry[] }>("/benchmark/industries").then((r) => r.industries);
export async function getBenchmarkPlaces(district: string, industry: string): Promise<BenchmarkPlaces> {
  const res = await analysisFetch(`/benchmark/places?district_id=${encodeURIComponent(district)}&industry_key=${encodeURIComponent(industry)}`);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail : "점포 검색을 불러오지 못했습니다.");
  }
  return res.json();
}

export interface TravelPoint { lat: number; lng: number }
/** 한 장소에서 공실까지의 TMAP 보행 경로 값. `ok` 가 아니면 수치는 null 이다. */
export interface WalkTime {
  status: "ok" | "not_configured" | "no_route" | "upstream_error" | "quota_exceeded";
  /** tmap_pedestrian = TMAP 보행자 경로 · osrm_foot = OpenStreetMap 보행 경로(FOSSGIS OSRM 도보 서버 · 2026-11-10) */
  source: "tmap_pedestrian" | "osrm_foot";
  duration_seconds: number | null;
  distance_meters: number | null;
}
/** 내린 곳(지하철 출구 · 정류장)에서 건물까지 걷는 길의 한 토막 — OpenStreetMap 보행 경로(2026-12-27) */
export interface WalkStep {
  turn: "start" | "left" | "right" | "straight" | "uturn";
  /** 길 이름 — 이름 없는 길은 빈 문자열 */
  name: string;
  meters: number;
}
export interface AccessPlace {
  kind: "subway" | "bus_stop" | "parking";
  name: string;
  detail: string | null;
  point: TravelPoint;
  /** 공실과의 직선거리(m) — 좌표에서 계산한 값이며 걷는 거리가 아니다. */
  straight_meters: number;
  walk: WalkTime | null;
  /** 지하철만: 도보시간을 잰 출구 번호(OpenStreetMap). 있으면 `straight_meters` 도 그 출구에서 잰 값이다 */
  exit_ref?: string | null;
  /** 걷는 길 요약 — 경로를 못 받으면 빈 배열 */
  guide?: WalkStep[];
  /** 버스만: 정류소 일평균 승차+하차(교통카드 · 지나는 모든 노선 합) */
  daily_riders: number | null;
  route_count: number | null;
  route_numbers?: string[];
  routes_as_of?: string | null;
  source: "kakao_local" | "seoul_open_data";
  place_url: string | null;
}
export interface AccessGroup {
  status: "ok" | "no_results" | "not_configured" | "upstream_error" | "quota_exceeded" | "unavailable";
  radius_meters: number;
  items: AccessPlace[];
}
export interface TransitAccess {
  destination: TravelPoint; queried_at: string;
  subway: AccessGroup; bus_stops: AccessGroup; parking: AccessGroup;
  bus_window: { start: string; end: string; days: number } | null;
}

export async function getTransitAccess(destination: TravelPoint, signal?: AbortSignal): Promise<TransitAccess> {
  const res = await analysisFetch("/travel/access", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ destination }), signal,
  });
  if (!res.ok) throw new Error(`교통 접근성 조회 실패: ${res.status}`);
  return res.json();
}

/**
 * 로그인 세션이 분석 요청 도중 만료·폐기됐다는 신호(2026-09-28 P1). `App` 이 받아 알림을 띄운다.
 * detail 없음 — 받는 쪽은 "세션이 끝났다" 하나만 알면 된다.
 */
export const SESSION_EXPIRED_EVENT = "placeos:session-expired";

/**
 * 분석 API 요청 — 로그인해 있으면 토큰을 싣는다(2026-09-28 P1 · KPI③ 파일럿 사용량).
 *
 * ## 왜 싣나
 * 백엔드 `deps.track_access` → `usage.record_access` 는 **익명 요청을 세지 않는다.** 토큰을
 * `/auth/*` 에만 붙이던 동안은 파일럿이 로그인한 채 화면을 써도 `active_orgs` 가 0 이었다
 * (docs/pilot-outreach-founders-2026-10.md §0 P1).
 *
 * ## 만료 토큰이 지도를 세우지 않게 — 종전에 전역으로 안 붙였던 이유를 여기서 막는다
 * `get_optional_principal` 은 만료·위조 토큰을 익명으로 **강등하지 않고 401 로 거절한다**(키가
 * 죽은 파일럿이 사용량에서 조용히 사라지지 않게 하려는 백엔드 설계라 그대로 둔다). 그래서
 * 토큰을 실은 요청이 401 이면: 토큰을 버리고 · `SESSION_EXPIRED_EVENT` 로 알리고 · **익명으로
 * 한 번 다시 부른다.** 화면은 계속 돌고, 세션이 끝났다는 사실은 알림으로 드러난다.
 * 분석 경로는 공개라 토큰 말고는 401 을 낼 이유가 없다.
 *
 * `X-API-Key` 를 직접 실은 호출에는 토큰을 섞지 않는다 — 그 401 은 키의 실패이지 세션의 실패가 아니다.
 */
async function analysisFetch(path: string, init: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal } = {}): Promise<Response> {
  const url = `${BASE}${path}`;
  const token = loadToken();
  const hasApiKey = Object.keys(init.headers ?? {}).some((h) => h.toLowerCase() === "x-api-key");
  if (!token || hasApiKey) return fetch(url, init);

  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  if (res.status !== 401) return res;
  // 동시에 나간 여러 요청이 함께 401 을 받아도 알림은 한 번만 — 먼저 도착한 쪽이 치운다
  if (loadToken() === token) {
    clearToken();
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
  return fetch(url, init);
}

export interface Health {
  status: string;
  version: string;
}

export async function getHealth(): Promise<Health> {
  const res = await fetch(`${API_ORIGIN}/health`);
  if (!res.ok) throw new Error("health check failed");
  return res.json();
}

export interface BuildingHistoryRow {
  start_date: string | null; end_date: string | null; industry_type?: string | null;
  business_name?: string | null; source?: string | null; closure_reason_summary?: string | null;
}
export interface BuildingHistory {
  building_id: string;
  /** localdata = 지번에 동 하나 · localdata_lot = 지번 단위(이 건물의 것이라 말할 수 없다) · none */
  history_source: "localdata" | "localdata_lot" | "none" | string;
  lot_buildings: number | null;
  history: BuildingHistoryRow[];
}
export async function getBuildingHistory(buildingId: string): Promise<BuildingHistory> {
  const res = await analysisFetch(`/buildings/${encodeURIComponent(buildingId)}/history`);
  if (!res.ok) throw new Error("failed to load history");
  return res.json();
}

/* ===== 거점(commercial district) API =====
 * 백엔드(app/api/v1)가 단일 소스로 제공하는 서울 54 Page 거점 데이터.
 * 공실 수치는 Gold 실측 우선(13거점) · 나머지는 합성 폴백 — vacancy_source 로 구분한다.
 * 감성·입점 유닛·행사는 아직 시드(app/data/seoul_pages.py).
 */

/** 공실 수치의 출처 — 합성값을 실측처럼 표시하지 않기 위한 구분자 */
export type VacancySource = "gold" | "synthetic";
async function getJSON<T>(path: string): Promise<T> {
  const res = await analysisFetch(path);
  if (!res.ok) throw new Error(`API ${path} failed: ${res.status}`);
  return res.json() as Promise<T>;
}

/** 거점 요약 — GET /commercial-districts (backend DistrictSummary 스키마) */
export interface DistrictSummary {
  id: string; name: string; gu: string; type: string;
  /** 도시 슬러그(seoul/goyang/paju) — 54거점이 전부 서울이던 동안은 암묵이었다.
   *  경기 거점이 같은 목록에 섞이면 화면이 이 값으로 가른다. */
  city: string;
  /** 화면 표기(서울/고양/파주) */
  city_name: string;
  /** 시드 없이 Gold 만으로 서는 거점(경기). 감성·예측 축이 null 이어도 정상이다. */
  measured_only?: boolean;
  /** 예외 표시 — 비어 있지 않으면 이 거점의 수치를 다른 거점과 직접 비교하면 안 된다.
   *  (예: 일산 라페스타·웨스턴돔 — 계획상가 밀집으로 공실 분모가 재고 일부만 덮는다) */
  caveat?: string;
  center: [number, number]; note: string; rec_top: string;
  sentiment: number | null; reviews: number | null; risk_zones: number | null;
  /** 거점 대표 공실률(%). **null 이 두 가지 뜻을 갖지 않게** `vacancy_withheld` 와 함께 읽는다:
   *    withheld=false + null → 재지 않았다
   *    withheld=true  + null → 쟀지만 거점을 대표하지 못해 **내렸다**(계획상가 밀집) */
  vacancy_rate: number | null;
  vacancy_withheld?: boolean;
  /** 대표 집계의 분모가 이 거점 상업 재고에서 차지하는 비율(%) — 호실 기준.
   *  `precision_pct`(지번 기준)와 다른 것을 잰다. 낮을수록 대표값을 믿을 이유가 준다. */
  inventory_coverage_pct?: number | null;
  /** 빈 층 수 — 화면이 적는 「빈 자리 수」는 이것 하나다(층 목록 · 상권 소개 · 비교와 같은 값). 층 자료가 없는 상권은 null */
  vacant_floors?: { confirmed: number; probable: number } | null;
  /** 빈 **호실** — 공실률의 분자라 단위가 다르다. 자리 수로 보이지 않는다 */
  vacant_units: number; cell_count: number; store_count: number;
  tier_mix: { premium: number; value: number; factory: number };
  /** 공실 수치 출처. "gold"면 실측 건물 집계, "synthetic"이면 합성 그리드 */
  vacancy_source: VacancySource;
  /** Gold 경로에서만 — 집계에 쓰인 땅(지번) 수(건물 동수가 아니다) / 마스터 전체 대비 비율(%) */
  building_count: number | null;
  precision_pct: number | null;
  /** 앵커 — 거점별 R-ONE 중대형상가 공실률(최신 분기). */
  anchor_pct: number | null;
  /** @deprecated 주 지표(거점 전체·호실) − 앵커. 모집단이 달라 격차가 아니다 — aligned_gap_pp 를 읽는다. */
  anchor_gap_pp: number | null;
  /** R-ONE 정렬 대조(2026-09-28, docs/finding-anchor-gap-2026-09.md §4-2).
   *  대조 지표 = rone_aligned.mid 대표값(R-ONE 과 같은 모집단·면적 기준) · 불확실 구간 = 층 밴드
   *  · 정렬 격차 = 대조 지표 − 앵커. 대조 지표가 없거나 대표값을 내린 거점은 null.
   *  화면은 이것만 읽는다(components/AlignedAnchor). */
  aligned_vacancy_pct: number | null;
  aligned_floor_hi_pct: number | null;
  aligned_floor_lo_pct: number | null;
  aligned_gap_pp: number | null;
  /** Platform·LSTM 다음 분기 예측 — forecast 미배포 시 null */
  predicted_rate: number | null;
  predicted_delta: number | null;
  predicted_direction: "up" | "down" | null;
}

/** 거점 안의 **행정동 단위 실측 구역**(2026-09-05 부터).
 *
 *  종전에는 손으로 적은 감성 구역이었다(54거점 × 6구역 = 324개). 지금은
 *  `gold/{거점}/district_zones.json` 에서 오고 값의 성격이 둘로 갈린다:
 *
 *  - **실측**: `stores`·`buildings`·`capacity`·`active`·`vacancyRate`.
 *    공실률은 거점 대표값과 같은 규칙으로 세므로 합계가 맞는다.
 *  - **미측정**: `s`·`d`·`r` 은 **null**, `f` 는 빈 배열이다. 0 으로 그리면
 *    "쟀더니 0" 으로 읽힌다 — 좌표를 가진 점포 리뷰 채널이 없어 못 잰 것이다.
 *    ⚠ 공실률을 감성 자리에 옮겨 그리지 말 것(docs/feature-platform.md §0-K).
 */
export interface Zone {
  id: string; n: string; grp: string; lat: number; lng: number;
  stores: number | null; buildings: number | null;
  capacity: number | null; active: number | null; vacancy_rate: number | null;
  s: number | null; d: number | null; r: number | null; f: [string, string, string][];
}

/** 거점 전체 원천 데이터 — GET /commercial-districts/{id} */
export interface DistrictDetail {
  id: string; name: string; sub: string; gu: string; type: string;
  center: [number, number]; zoom: number;
  poi: [number, number, string, string][];
  zones: Zone[];
  units: PostingUnit[];
  events: MarketingEvent[];
  insta: string[];
}

export interface TierScenario {
  tier: string; name: string; sub: string;
  /** false 면 실측 재료가 없어 **계산하지 않은** tier 다(2026-10-28 사용자 결정 (b)) — 숫자가 전부 null 이고
   *  `unavailable_reason` 이 이유를 밝힌다. 화면은 「자료 부족」으로 그린다(종전에는 손으로 적은 계수로 채웠다).
   *  외부 코파일럿 응답에는 없을 수 있어 없으면 true 로 읽는다(`tierAvailable`). */
  available?: boolean;
  unavailable_reason?: string | null;
  invest_mn: number | null; month_cost: number | null; month_rev: number | null; month_net: number | null;
  roi_months: number | null; recommended: boolean;
  /** 월 순익이 0 이하면 false — 회수기간이 정의되지 않는다. 자료 부족 tier 도 false 다.
   *  "모른다"와 "안 된다"는 다른 정보다. 화면이 둘 다 "—"로 뭉개면 안 된다. */
  viable: boolean;
  /** 이 회수기간이 **어떤 비용까지** 넣고 계산됐는지. 자료 부족 tier 는 null.
   *  "kosis-opex+measured-revenue" = KOSIS 영업비용률 + 거점별 실측 평당매출(2026-08-23~) */
  basis: string | null;
}

/** 이 tier 를 계산했는가 — 자료 부족(`available: false`)이면 숫자를 읽지 않는다. */
export function tierAvailable(s: TierScenario | undefined | null): s is TierScenario & {
  invest_mn: number; month_cost: number; month_rev: number; month_net: number; roi_months: number;
} {
  return !!s && s.available !== false && s.roi_months != null && s.month_net != null;
}

/** 자료 부족 tier 의 짧은 표시 — 사유는 title·보조 문장으로 붙인다. */
export const TIER_UNAVAILABLE_LABEL = "자료 부족";

/** basis 문자열 → 화면에 붙일 짧은 배지 라벨. 모르는 값은 그대로 노출한다. */
export const BASIS_LABEL: Record<string, string> = {
  "kosis-opex+measured-revenue": "KOSIS 실측비용",
  // 서빙은 2026-10-28 부터 이 계수 폴백을 내지 않는다((b)). 그 전에 **저장해 둔 결과**에만 남아 있어 라벨을 둔다
  "rent+fitout": "비용 일부 미반영(10-28 이전 계산)",
};

/** 입력 필드별 출처 — 프록시를 실측으로 오독하지 않기 위한 구분자.
 *  "rone" R-ONE 임대료 · "flpop+seed" 유동인구+거점 내 서열 · "seed" 손으로 적은 프록시 */
export type PostingInputSource = Record<"area" | "rent" | "prem" | "foot", string> & {
  /** 층 근거 — "flr_ouln"(층별개요 면적 비중 실측) / "assumed_1f"(폴백, 임대료 상한).
   *  rent 출처("rone")와 **다른 축**이다. 한 라벨에 뭉치면 상한과 하한이 같은
   *  이름으로 나간다 → docs/feature-posting.md §0-L */
  floor?: string;
};

export interface PostingUnit {
  id: string; n: string; grp: string; lat: number; lng: number;
  area: number; rent: number; prem: number; floor: string; was: string;
  foot: string;
  /** 시드에만 있던 서술 필드 — 실 인벤토리(건축물대장 실측)에는 없다(2026-08-24 배선) */
  rec?: string | null; persona?: string | null; note?: string | null;
  /** rent·foot 은 실데이터, area 는 대장, prem 은 입력 계약(없으면 "absent") */
  inputs_source?: PostingInputSource | null;
}

/** 공실 유닛 + 3-Tier 시나리오 — GET /commercial-districts/{id}/postings */
export interface Posting extends PostingUnit {
  scenarios: Record<string, TierScenario>;
  /** 이 자리에서 본전 시점을 답하지 않는 사유(2026-10-27 · 매출 재료가 없는 고양·파주). 있으면 `scenarios` 는
   *  계수 폴백이라 회수기간을 머리 값으로 쓰지 않는다. null 이면 답할 수 있다 */
  payback_unavailable_reason?: string | null;
}

/** 상권 행사. 실데이터(서울 문화행사)와 시드가 같은 타입으로 흐른다.
 *  시드에만 있던 k2(효과 지표)·roles·ha 는 근거가 없어 실데이터로 승계하지 않았다. */
export interface MarketingEvent {
  id: string; n: string; lat: number; lng: number; ic: string; when: string;
  /** 시드 전용 — 실데이터에서는 null */
  k2?: string | null; desc?: string | null; roles?: string[] | null; ha?: string | null;
  /** 실데이터 전용 — 시드에서는 null */
  category?: string | null; place?: string | null; org?: string | null;
  fee?: string | null; target?: string | null; link?: string | null;
  distance_m?: number | null;
  /** 원천(2026-11-07) — "seoul-culture"(서울 문화행사) | "culture-portal"(문화포털) | "tourapi"(관광공사 축제) */
  src?: string | null;
}

/** 100m 그리드 공실 셀 — lat/lng 는 셀 남서(SW) 모서리, dlat/dlng 는 셀 크기 */
export interface HeatCell {
  i: number; j: number; lat: number; lng: number;
  c_lat: number; c_lng: number; v: number; stores: number; vac_n: number;
  dlat: number; dlng: number;
  /** Gold 경로에서만 — 셀의 총 호실 수(공실률 분모)와 집계된 건물 수 */
  capacity?: number | null; buildings?: number | null;
}

/** 거점 공실 히트맵 — GET /heatmap/vacancy?district={id} */
export interface VacancyHeatmap {
  district_id: string; resolution_m: number;
  cells: HeatCell[]; sum_stores: number; sum_vac: number;
  /** 거점 평균 — DistrictSummary.vacancy_rate 와 같은 값·같은 null 규칙.
   *  셀(`cells`)은 내려가지 않는다: 내린 것은 셀이 아니라 거점 하나로 뭉친 대표값이다. */
  avg_vacancy: number | null;
  vacancy_withheld?: boolean;
  inventory_coverage_pct?: number | null;
  /** 공실 수치 출처 — "gold"면 실측 건물 집계, "synthetic"이면 합성 그리드 */
  vacancy_source: VacancySource;
  /** Gold 경로에서만 — 총 호실 수, 집계 건물 수, 마스터 전체 건물 수, 정밀 표본 비율(%),
   *  집합건물로 제외된 건물 수(분자 미매칭이라 대표 집계에서 뺀다) */
  capacity: number | null; buildings: number | null;
  buildings_total: number | null; precision_pct: number | null;
  excluded_mall: number | null;
  /** 앵커 · 정렬 대조 — DistrictSummary 와 동일 의미. anchor_gap_pp 는 deprecated */
  anchor_pct: number | null;
  /** @deprecated aligned_gap_pp 를 읽는다 */
  anchor_gap_pp: number | null;
  /** R-ONE 정렬 대조(2026-09-28, docs/finding-anchor-gap-2026-09.md §4-2).
   *  대조 지표 = rone_aligned.mid 대표값(R-ONE 과 같은 모집단·면적 기준) · 불확실 구간 = 층 밴드
   *  · 정렬 격차 = 대조 지표 − 앵커. 대조 지표가 없거나 대표값을 내린 거점은 null.
   *  화면은 이것만 읽는다(components/AlignedAnchor). */
  aligned_vacancy_pct: number | null;
  aligned_floor_hi_pct: number | null;
  aligned_floor_lo_pct: number | null;
  aligned_gap_pp: number | null;
  /** Platform·LSTM 다음 분기 예측 (거점 단위) — forecast 미배포 시 null */
  predicted_rate: number | null;
  predicted_delta: number | null;
  predicted_direction: "up" | "down" | null;
}

/** 층 단위 공실 매물 하나의 **추정 월임대료**.
 *  월임대료(만원) = R-ONE(천원/㎡·월) × 그 층 대장 면적(㎡) × 층 계수 ÷ 10 — Posting `rent` 와 같은 식.
 *  ⚠ 호가·실거래가가 아니다. 보증금·권리금·관리비가 빠져 있고, 한 층에 호실이 여럿이면 층 전체 금액이다. */
export interface RentListing {
  id: string;
  building_id?: string | null;
  name: string;
  lat: number; lng: number;
  floor: number; floor_label: string;
  /** "confirmed" 비었음이 확정 · "probable" 층 미상 점포가 다른 층이면 빈다 */
  certainty: "confirmed" | "probable";
  area_py: number; area_m2: number;
  factor: number;
  /** 만원/평·월 */
  rent_per_pyeong: number;
  /** 만원/월 */
  monthly_rent: number;
}

/** 임대시세 레이어 — 2026-09-13 격자(cells) 대신 **층별 평당 표 + 매물별 금액**을 준다. */
export interface RentHeatmap {
  district: string;
  /** "rone-shared" = 단독 표본이 없어 인접·포괄 상권 값을 빌렸다 */
  rent_source: "rone" | "rone-shared";
  quarter?: string | null;
  unit: "만원/평";
  monthly_unit: "만원/월";
  base_rent_per_m2_krw_thousand: number;
  /** 1층 기준 만원/평·월 */
  base_rent_per_pyeong: number;
  floors: Array<{ floor: string; factor: number; rent_per_pyeong: number }>;
  listings: RentListing[];
  listing_count: number;
  monthly_min: number | null;
  monthly_max: number | null;
  basis: string;
  excludes: string[];
  note: string;
}

/** 상권 목록 원본 — 동시에 부른 호출은 한 요청을 나눠 쓰고, 끝나면 놓는다(목록을 붙잡아 두지 않는다) */
let districtsPending: Promise<DistrictSummary[]> | null = null;
function allDistricts(): Promise<DistrictSummary[]> {
  districtsPending ??= getJSON<DistrictSummary[]>("/commercial-districts").finally(() => { districtsPending = null; });
  return districtsPending;
}

/** 서빙 상권 요약(감성·공실·리뷰·Tier) — **사이트 범위(서울)만** 돌려준다(2026-11-10 사용자 결정 · `lib/siteScope`).
 *  서울 밖 상권도 백엔드는 그대로 서빙하고 데이터도 그대로다 — 화면에 오는 이 길목에서만 거른다 */
export const listDistricts = () => allDistricts().then((all) => all.filter((d) => isSiteCity(d.city)));

/** 사이트 범위 밖 상권 id — 업종 순위 · 외곽선처럼 도시를 싣지 않은 응답을 거르는 데 쓴다.
 *  목록을 못 읽으면 null — 부른 쪽이 응답 안의 단서(순위 묶음)로만 거른다 */
const outsideSiteIds = (): Promise<Set<string> | null> =>
  allDistricts().then((all) => new Set(all.filter((d) => !isSiteCity(d.city)).map((d) => d.id)), () => null);
/** 거점 전체 원천 데이터(zones/units/events/poi/grid) */
export const getDistrict = (id: string) => getJSON<DistrictDetail>(`/commercial-districts/${id}`);
/** 거점 감성 구역(Platform) */
export const getSentiment = (id: string) => getJSON<Zone[]>(`/commercial-districts/${id}/sentiment`);
/** 거점 100m 공실 히트맵(Page) */
export const getVacancyHeatmap = (id: string) => getJSON<VacancyHeatmap>(`/heatmap/vacancy?district=${id}`);
/** 거점 임대시세(Page) — 층별 평당 표 + 층 단위 매물의 추정 월임대료 */
export const getRentHeatmap = (id: string) => getJSON<RentHeatmap>(`/heatmap/rent?district=${id}`);
/** 유동·밀도 레이어의 셀 (공실·임대와 같은 100m 격자) */
export interface TrdarCell {
  i: number; j: number;
  lat: number; lng: number; c_lat: number; c_lng: number;
  dlat: number; dlng: number;
  v: number;
  /** 이 셀이 값을 가져온 상권 이름 — 상권 경로에서만 채워진다 */
  trdar?: string;
  /** 이 셀이 값을 가져온 집계구 코드 — 집계구 경로에서만 채워진다 */
  oa?: string;
}

/**
 * 시간대별 유동인구 레이어(Page).
 *
 * ⚠ `resolution` 은 값이 **어느 구획의 집계**인지를 뜻한다. 어느 쪽이든 셀 값은 그
 * 셀의 실측이 아니다 — 범례에 반드시 함께 노출한다.
 * - `jipgyegu` : 집계구(거점당 중앙 26곳, 면적 중앙 약 22,000㎡). 2026-08-26 부터 기본.
 * - `trdar`    : 상권(거점당 1~9곳·중앙 3). 집계구 산출물이 없을 때의 폴백.
 * 2026-08-23 이전에는 이 레이어가 `Math.random()` 이었다.
 */
export interface FootfallHeatmap {
  district: string;
  footfall_source: "flpop_jipgyegu" | "trdar";
  resolution: "jipgyegu" | "trdar";
  /** 집계구 경로에서 쓴 집계구 수. 상권 경로에서는 없다. */
  oa_count?: number;
  /** 상권 경로에서 쓴 상권 수. 집계구 경로에서는 0 이다(‘없다’가 아니라 ‘안 썼다’). */
  trdar_count: number;
  hour: number;
  band: string;
  band_label: string;
  /**
   * 2026-08-24: **시간 축**은 생활인구(행정동 x 24시간)로 갈아끼웠다.
   * `resolution`/`footfall_source` 는 여전히 공간 해상도(상권)를 뜻하고 바뀌지 않는다.
   * - `jipgyegu_hourly` : 공간·시간이 **한 표**에서 나온다. 구성비 곱셈이 없다
   *   (`share_basis: null`). 거점 내부에서 시각에 따라 셀 서열이 바뀐다.
   * - `adong_hourly` : 24시간 눈금. `daytype` 으로 평일/주말이 갈린다.
   * - `trdar_band`   : 산출물이 그 거점을 못 담을 때의 종전 6구간 폴백.
   * `share_basis` 가 다른 두 응답의 셀 값은 **눈금이 달라 직접 비교할 수 없다**.
   */
  time_source?: "jipgyegu_hourly" | "adong_hourly" | "trdar_band";
  daytype?: "weekday" | "weekend";
  share_basis?: "hour24" | "band6" | null;
  hour_share?: number | null;
  unit: string;
  min: number; max: number;
  note: string;
  cells: TrdarCell[];
}

/** 상권 밀도 레이어(Page). `metric="flpop"` 은 **유동인구** 밀도다(상주인구 아님). */
export interface DensityHeatmap {
  district: string;
  density_source: "flpop_jipgyegu" | "trdar";
  resolution: "jipgyegu" | "trdar";
  oa_count?: number;
  trdar_count: number;
  metric: "flpop" | "stor";
  /**
   * ⚠ **분자의 정의**가 경로마다 다르다 — 안 보고 값을 나란히 놓으면 안 된다.
   * - `flpop_mean24_per_1k_m2` : 집계구 24시간 평균 생활인구 ÷ 폴리곤 면적
   * - 없음(상권 경로)          : 일 총량 기준 `flpop_per_1k_m2`
   * 점포 밀도(`stor`)는 집계구 원천이 없어 **항상 상권**이다.
   */
  density_basis?: "flpop_mean24_per_1k_m2";
  unit: string;
  label: string;
  min: number; max: number;
  note: string;
  cells: TrdarCell[];
}

/** 거점 시간대별 유동인구 레이어(Page) — hour 0~23 */
export const getFootfallHeatmap = (
  id: string, hour: number, daytype: "weekday" | "weekend" = "weekday",
) =>
  getJSON<FootfallHeatmap>(
    `/heatmap/footfall?district=${id}&hour=${hour}&daytype=${daytype}`);
/** 거점 상권 밀도 레이어(Page) */
export const getDensityHeatmap = (id: string, metric: "flpop" | "stor" = "flpop") =>
  getJSON<DensityHeatmap>(`/heatmap/density?district=${id}&metric=${metric}`);
/** 건물 단위 공실 GeoJSON(FeatureCollection) — Page 공실 폴리곤 레이어 */
export const getBuildingVacancy = (district: string) =>
  getJSON<GeoJSONFC>(`/heatmap/buildings?district=${district}`);

/** 건물 공실 GeoJSON 최소 타입 */
export interface BuildingProps {
  /** 공실 3분류 + 자료 없음(서버 계산). 샘플 폴백에는 없으니 없으면 `status` 로 물러난다. */
  vac_class?: VacClass;
  /** 대장 도로명 주소. 지번에 대장 자료가 없으면 null */
  road_addr?: string | null;
  id: string; name: string; status: "full" | "partial" | "high" | "empty";
  capacity: number; active: number; industry: string; vacancy_rate: number;
  /** 건축물대장 지상 층수(V-World). 0 또는 누락 가능 — 2D 층 스택의 실제 높이 근거.
   *  capacity(호 수)와 단위가 다르므로 층 수가 필요한 곳에서 capacity 를 대신 쓰지 말 것. */
  floors?: number;
  /** 건물 높이(m). 미사용 시 무시 가능. */
  height?: number;
  /** 상업 용도 층 번호 — 공실률의 분모가 되는 층. 층 근거(건축물대장 층별개요)가
   *  있는 건물에만 실린다. 없으면 `BuildingViewer` 가 '아래부터 채우기' 근사로 폴백한다. */
  com_floors?: number[] | null;
  /** 점포(상가정보 flrNo)·인허가로 **확인된** 영업 층 번호 — 분자의 하한. */
  occ_floors?: number[] | null;
  /** 층 미상 점포로 빈 상업층에 배정된 층 수(상한 − 하한). 층 스택의 '불확실'(판정 보류 · 회색 빗금) 층. */
  unknown_n?: number | null;
}
export interface GeoJSONFC {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    geometry: { type: "Polygon"; coordinates: number[][][] };
    properties: BuildingProps;
  }>;
}
/** 거점 공실 유닛 + 3-Tier 시나리오(Posting) */
export const getPostings = (id: string) => getJSON<Posting[]>(`/commercial-districts/${id}/postings`);

/* ===== 층 단위 공실 매물 목록(Page) — GET /commercial-districts/{id}/floor-vacancies ===== */

/** 매물 하나 = (지번, 층).
 *  ⚠ `Posting`(건물 단위 유닛 + 3-Tier 시나리오)과 **다른 것을 센다**. 여기는 목록이라
 *     임대료·ROI 가 없고, 일부 층만 빈 건물(`partial`)이 들어온다. 층으로 쪼갠 표본을
 *     ROI 계산에 쓰면 프리미엄 트립와이어가 부호를 넘는다 → feature-posting.md §0-Q·§0-T */
/** 같은 조건(대장 용도·층)의 자리에서 **실제 영업 중인** 업종 분포.
 *  ⚠ 추천이 아니라 관측이다 — 그 자리에서 잘 된다는 뜻이 아니고(매출·생존 미고려),
 *     GNN 업종 추천(`recommendIndustry`)과도 다른 축이다(저쪽은 좌표 기준 · 서빙 어휘 라벨 — 어휘는 산출물이 정한다). */
/* ⚠ 2026-10-13: 이 이름은 종전에 `IndustryFit` 이었다 — 아래 업종 순위 응답(`IndustryFit`)과 이름이 같아 TypeScript 가
 *  두 인터페이스를 **합쳐** 버렸다(선언 병합). 층 관측 표에 순위 응답 필드가 전부 필수로 붙어 있었다. 이름을 갈랐다. */
export interface SiteIndustryFit {
  /** "purps_floor" 용도+층 관측 · "floor" 용도 표본이 얇아 층만 본 폴백 */
  basis: "purps_floor" | "floor" | string;
  n: number;
  top: Array<{ industry: string; share: number; n: number }>;
  note: string;
}

export interface FloorVacancyUnit {
  id: string;
  building_id?: string | null;
  pnu?: string | null;
  /** 한 지번에 접힌 동 수. 2 이상이면 **어느 동인지는 모른다**(층 근거가 지번 단위). */
  bldgs_on_pnu: number;
  n: string; lat: number; lng: number;
  floor: number; floor_label: string;
  /** "confirmed" 비었음이 확정 · "probable" 층 미상 점포가 다른 층이면 빈다.
   *  둘을 같은 모양으로 그리면 추정이 실측처럼 읽힌다 — 반드시 구분할 것. */
  certainty: "confirmed" | "probable";
  /** 평 — 그 **층의** 건축물대장 실측이다(균등분할이 아니라 층마다 다르다). */
  area: number; area_m2: number;
  /** 대장이 그 층에 허용한 용도. 업종 후보를 거르는 근거이지 현재 영업 업종이 아니다. */
  purps: string;
  bld_status?: string | null;
  bld_floors: number;
  bld_vacancy_rate?: number | null;
  com_floors: number[]; occ_floors: number[]; unknown_n: number;
  was: string;
  /** 근거가 없으면 **없다**. 빈 배열이 아니라 부재로 온다 —
   *  빈 목록을 주면 "이 자리에 들어갈 업종이 없다"로 읽힌다. */
  fit?: SiteIndustryFit | null;
  /** 필지가 대로변에 닿았나 · 건물에 승용 승강기가 있나(2026-12-24 · 서울만). null = 모름 — 「없음」이 아니다 */
  big_road?: boolean | null;
  elevator?: boolean | null;
}

export interface FloorVacancyList {
  district_id: string;
  /** 필터 적용 **뒤** 유닛 수 */
  total: number;
  counts: { confirmed: number; probable: number };
  /** 필터 **전** 거점 전체 — 목록이 잘린 것인지 원래 없는 것인지 가르는 분모 */
  counts_all: { units?: number; confirmed?: number; probable?: number; buildings?: number };
  by_floor: Record<string, number>;
  built_at?: string | null;
  source?: string | null;
  note?: string | null;
  /** 적합도 표 자체의 근거·한계(조인율 약 30% 등) */
  fit_meta?: { built_at?: string; note?: string; min_sample?: number;
    stats?: Record<string, number> } | null;
  units: FloorVacancyUnit[];
}

/** 층 단위 공실 매물 목록. 404 = 이 거점에 층 산출물이 없다(거점을 모른다가 아니다). */
export const getFloorVacancies = (
  id: string,
  opt: { certainty?: "confirmed" | "probable"; floor?: number; minArea?: number; maxArea?: number; limit?: number } = {},
) => {
  const q = new URLSearchParams();
  if (opt.certainty) q.set("certainty", opt.certainty);
  if (opt.floor != null) q.set("floor", String(opt.floor));
  if (opt.minArea != null) q.set("min_area", String(opt.minArea));
  if (opt.maxArea != null) q.set("max_area", String(opt.maxArea));
  q.set("limit", String(opt.limit ?? 300));
  return getJSON<FloorVacancyList>(`/commercial-districts/${id}/floor-vacancies?${q}`);
};

/* ===== 빈 층 창업 가능 등급 · 건물주 등록(Page) — GET /commercial-districts/{id}/startup-fit (2026-11-25) =====
 * 등급은 **허가 판정이 아니다** — 대장 · 토지이음 기재(입점 점검 규칙 · 일반 창업 6업종)와 Posting 3-Tier 1층 기준 추정
 * (R-ONE 임대료 × 층 계수 · 실제 호가 아님)이고, 기준선은 서울 같은 가격대 평균 영업이익률(KOSIS)이다.
 * 건물주 등록은 요청마다 게시 중 · 소유자 확인 매물(L3)을 건물 ID + 층으로 맞춘다.
 * ⚠ `owner_status` 가 "ready" 가 아니면 `owner` 가 비어 있어도 「등록 없음」이 아니다 — `owner_note` 를 그대로 보인다. */
export type StartupGrade = "A1" | "A2" | "B" | "C";
export interface StartupReason {
  code: string;
  /** hard = 어려움으로 보낸 사유 · soft = 조건부로 보낸 사유 · ok = 열림 · info = 참고(등급 불변) */
  tone: "hard" | "soft" | "ok" | "info";
  text: string;
}
export interface OwnerListingBrief {
  id: string; title?: string; unit_label?: string; area_m2?: number | null;
  deal_type?: string | null; deposit_manwon?: number | null; monthly_rent_manwon?: number | null;
}
export interface StartupFitUnit {
  id: string; building_id?: string | null; pnu?: string | null; n?: string;
  floor: number; floor_label: string; certainty: "confirmed" | "probable";
  area_m2?: number | null; purps?: string;
  grade: StartupGrade; grade_label?: string;
  reasons: StartupReason[];
  open_industries: { key: string; label: string }[];
  best_tier?: string | null;
  /** 1층 기준 순익률(월 순익 ÷ 매출) — 「여력 있음」이면 서울 평균을 넘긴 그 가격대 */
  best_margin_1f?: number | null;
  seoul_avg?: number | null;
  owner: OwnerListingBrief[];
}
export interface StartupFitList {
  district_id: string;
  computed_at: string;
  owner_status: "ready" | "not_ready" | "unavailable";
  owner_note: string;
  counts: Record<StartupGrade, number>;
  owner_floors: number;
  note: string;
  units: StartupFitUnit[];
}
/** 빈 층의 창업 가능 등급 + 건물주 등록. `buildingId` 로 건물 하나만, `detail: false` 는 목록 거르기용(이유 없음) */
export const getStartupFit = (id: string, opt: { buildingId?: string; detail?: boolean } = {}) => {
  const q = new URLSearchParams();
  if (opt.buildingId) q.set("building_id", opt.buildingId);
  if (opt.detail === false) q.set("detail", "false");
  const qs = q.toString();
  return getJSON<StartupFitList>(`/commercial-districts/${id}/startup-fit${qs ? `?${qs}` : ""}`);
};
async function postJSON<T>(
  path: string,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<T> {
  const res = await analysisFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${path} failed: ${res.status}`);
  return res.json() as Promise<T>;
}

/** 입점 시뮬레이션 결과 — 코파일럿·폴백이 같은 스키마로 흐른다. */
export interface SimulateResult {
  district_id: string; unit_id: string; industry_type: string | null;
  scenarios: Record<string, TierScenario>;
  /** "copilot" | "fallback-3tier" */
  source: string;
  /** 폴백으로 떨어진 **이유**. 코파일럿 미설정이면 null(폴백이 정상 동작이다),
   *  설정돼 있는데 실패했으면 사유가 온다. 둘을 섞으면 코파일럿이 죽어도 모른다. */
  source_note: string | null;
  /** 입력 필드별 출처. prem 이 "absent" 면 권리금 0 은 관측이 아니라 **전제**다. */
  inputs_source: PostingInputSource | null;
  inputs_quarter: string | null;
  /** 세 전략 모두 회수 불가일 때만 채워진다 — "추천이 없다"와 "회수가 안 된다"는 다르다. */
  unviable_note: string | null;
  calculation_status?: "calculated" | "needs_inputs" | "unavailable";
  unavailable_reason?: string | null;
  economics?: IndustryEconomics | null;
  resolved_inputs?: { area_py: number; rent_manwon: number; floor: string } | null;
}

/** 입점 시뮬레이션(Posting) — 외부 AI 창업 코파일럿 어댑터 경유(미설정 시 3-Tier 폴백).
 *  `prem`(권리금, 만원)은 **입력 계약**이다 — 공개 통계가 없어 그 자리에 들어갈 기업만 안다.
 *  안 보내면 0 을 전제로 계산하고 `inputs_source.prem === "absent"` 가 그 사실을 밝힌다. */
export const simulateRevenue = (req: {
  district_id: string; unit_id?: string; industry_type?: string;
  strategy?: string; prem?: number;
  industry_detail_key?: string; operating_inputs?: Record<string, number>;
  /** 사용자가 계약서·도면으로 넣은 내부면적(평). `inputs_source.area === "user_input"` 으로 돌아온다. */
  area_py_override?: number;
}) => postJSON<SimulateResult>("/ai/simulate-revenue", req);

export interface OperatingField {
  key: string; label: string; unit: string; min: number; max: number;
}
export interface IndustryDetail {
  key: string; parent: string; label: string; family: string; evidence_needed: string;
  fields: OperatingField[]; recommendation_available: boolean; recommendation_reason: string;
  benchmark?: {
    values: Record<string, { value: number; original_value: number; table: string; page: number; conversion: string }>;
    source: { title: string; url: string; survey_year: number; published_on: string; geography: string;
      category: string; sample_n: number; category_match: "broader_category" | "exact_category" } | null;
    note: string; unavailable: Record<string, string>;
  };
}
export interface IndustryEconomics {
  detail_key: string; label: string; status: "calculated" | "needs_inputs";
  required_inputs: OperatingField[]; input_fields: OperatingField[]; assumptions: Record<string, number>; provenance: Record<string, string>;
  source: string; note: string; formula?: string;
  monthly_revenue: number | null; monthly_cost: number | null; monthly_surplus: number | null;
  break_even_revenue: number | null; payback_months: number | null; payback_unavailable_reason?: string | null;
}
export interface IndustryCompetition {
  district_id: string; detail_key: string; count: number | null; unavailable_reason: string | null;
  coverage: { collected_on: string; sample_n: number; radius_m: number; source: string;
    invalid_n: number; duplicate_n: number; conflicting_ids_n: number; floor_known_n: number; building_known_n: number } | null;
  note: string | null; source_url: string | null;
}
export const listIndustryDetails = () => getJSON<{ details: IndustryDetail[] }>("/ai/industry-details").then((r) => r.details);

/* ===== Proposal 「메뉴 설정」 업종 기준값 — GET /ai/menu-benchmarks (2026-11-26) =====
 * 출처가 있는 값만 온다 — 농식품부 2025 외식업체 경영실태 조사(전국 · 업종별 · 운영형태별) + KOSIS 서비스업조사(서울 2024 · seoul_* 키).
 * ⚠ 보고서는 업종 × 운영형태 교차를 공표하지 않는다 — 개인사업/가맹점 비교(`ownership`)는 외식업 전체 값이다. */
export interface MenuBenchmarkValue {
  key: "open_days" | "open_hours" | "avg_ticket" | "food_cost_rate" | "sales_month" | "labor_month" | "rent_month" | "owner_pay_month"
    | "invest_total" | "invest_kitchen" | "invest_hall" | "invest_interior" | "seoul_sales_month" | "seoul_labor_month" | "seoul_rent_month"
    | "seoul_profit_rate" | string;
  label: string; value: number; raw: number | null; unit: "만원" | "원" | "일" | "시간" | "%" | string;
  source: string; detail: string; conversion: string;
}
/** 업종별 대표메뉴 평균 가격(보고서 표 68~86). `n` 은 그 메뉴를 대표메뉴로 꼽은 응답 수 — 판매 비중이 아니다 */
export interface MenuBenchmarkMenus {
  table: number; page: number; title: string; total: { n: number; price: number };
  items: { name: string; n: number; price: number }[];
  /** 그 업종의 식재료비 ÷ 매출액(%) — 메뉴 원가 추정에 쓴다 */
  cost_rate: { value: number; detail: string };
  note: string;
}
/** 표 105 품목별 식재료비 비중(%) — 큰 순(2026-11-27 「식재료비」 칸의 참고값) */
export interface MenuFoodMix { table: number; page: number; title: string; n: number; items: { label: string; value: number }[]; note: string }
export interface MenuBenchmarkCategory {
  key: string; label: string; values: MenuBenchmarkValue[]; menus: MenuBenchmarkMenus | null; food_mix?: MenuFoodMix | null;
  missing: { key: string; label: string; reason: string }[]; notes: string[];
}
export interface MenuOwnershipGroup {
  key: "independent" | "franchise"; label: string; detail: string; n: number; values: MenuBenchmarkValue[]; food_mix?: MenuFoodMix | null;
}
export interface MenuBenchmarks {
  categories: MenuBenchmarkCategory[];
  ownership: { available: boolean; scope: string; note: string; groups: MenuOwnershipGroup[] };
  sources: Record<string, { title: string; org: string; url: string; geography: string; period: string; population: string }>;
  note: string;
}
export const getMenuBenchmarks = () => getJSON<MenuBenchmarks>("/ai/menu-benchmarks");
export const getIndustryCompetition = (district: string, detail: string) =>
  getJSON<IndustryCompetition>(`/ai/industry-competition?district_id=${encodeURIComponent(district)}&detail_key=${encodeURIComponent(detail)}`);

/* ===== Platform 정체성·자리 제안 — GET /commercial-districts/{id}/platform ===== */

/** 업종 군(카카오 플레이스 라벨을 묶은 것). members 로 근거 라벨을 펼쳐 볼 수 있다. */
export interface CategoryGroup {
  group: string; n: number; share: number;
  members: { label: string; n: number }[];
}

/** 검색 트렌드 한 계열. direction 은 최근 3개월 vs 직전 3개월(±5% 보합)로 **계산된** 값이다. */
export interface TrendSeries {
  keyword: string; prior: number; recent: number; change_pct: number;
  direction: "up" | "down" | "flat";
  points: { period: string; value: number }[];
}

/** TRDAR 수요신호 — 누가·언제 오는가. 값이 없는 거점은 필드가 비어 온다. */
export interface DemandSignal {
  bands?: { band: string; label: string; flpop: number; selng: number | null; gap: number | null }[];
  peak_band?: string | null;
  gap_band?: string | null;
  ages?: { band: string; share: number }[];
  female_share?: number; weekend_flpop?: number; weekend_selng?: number;
  store_count?: number; franchise_share?: number;
  open_rate?: number; close_rate?: number; trdar_n?: number;
}

/** "이 상권은 어떤 플랫폼인가" — 감성은 여기 없다(전부 시드라 근거로 쓰지 않는다). */
export interface PlatformIdentity {
  archetype: string | null;
  /** 유형 라벨을 만든 규칙 그대로. 화면에 같이 적어 판정을 감사할 수 있게 한다. */
  archetype_rule: string;
  categories: { groups: CategoryGroup[]; ungrouped: { label: string; n: number }[]; total: number };
  /** 표시용 불용어를 걸렀으면 dropped 로 몇 개인지 밝힌다(조용히 지우지 않는다) */
  keywords: { words: { word: string; n: number }[]; dropped: number; scanned: number };
  trends: TrendSeries[];
  demand: DemandSignal;
  collected?: {
    online: { items: { channel: string; title: string; link: string; published_at: string | null; query: string }[];
      sample_count: number; collected_at: string | null; note: string };
    consumption: { districts: { code: string; name: string; quarter: string; total_won: number | null }[];
      source: string; note: string };
  } | null;
  /** 인스타그램 해시태그(2026-11-22 · 공식 Graph API) — 수집 전이면 status "pending", Gold 가 없으면 null/없음 */
  instagram?: InstagramTag | null;
  source: string;
}

/** 인스타그램 해시태그 집계 — 거점마다 대표 해시태그 하나. **집계만** 온다(계정·본문·링크 없음).
 *  공식 API 는 해시태그의 전체 게시물 수를 주지 않는다 — `recent_24h` 는 최근 24시간 표본 수다(`recent_capped` 면 「이상」). */
export interface InstagramTag {
  hashtag: string;
  status: "collected" | "pending" | "no_hashtag" | "error";
  connected: boolean; source: string; built_at: string | null; window: string;
  stale_after_days: number | null; api_version: string | null;
  /** 같은 해시태그를 함께 쓰는 거점(slug) — 같은 값이 그 거점에도 실린다 */
  shared_with: string[];
  collected_at?: string | null;
  recent_24h?: number; recent_capped?: boolean;
  top_n?: number; top_likes_median?: number | null; top_likes_hidden?: number; top_comments_median?: number | null;
  media_mix?: Record<string, number>;
  co_tags?: { tag: string; n: number }[];
  sample_posts?: number;
  refresh_error?: number | null;
}

/** "어느 자리에 어떤 업소가 들어오면 좋은가" — 자리는 실측 공실 유닛이다.
 *  ⚠ `was`(건물 대표 업종 — 직전 업종이 아니다)는 상가정보 분류, `recommendations`는 GNN 7군이라 **눈금이 다르다**.
 *     둘을 자동으로 비교해 "업종 전환"이라고 판정하지 말 것. */
export interface OpeningSite {
  unit_id: string; name: string;
  lat: number | null; lng: number | null;
  area_py: number | null; floor: string | null;
  capacity: number | null; vacancy_rate: number | null;
  was: string | null;
  recommendations: IndustryRec[];
  matched_distance_m: number | null;
  /** 이 자리에서 **상권 평균 대비** 가장 두드러지는 업종.
   *  GNN Top-1 은 상권 사전확률에 눌려 거의 모든 자리가 같은 답을 낸다 — 평균을 빼야
   *  자리별 신호가 남는다. 노드 Top-3 밖 업종을 0 으로 보는 근사라 **자리 간 비교용**이다. */
  distinct: { industry: string; score: number; district_mean: number; delta_pp: number } | null;
  /** `/site-ranking` 으로 받은 자리에만 — 선택 업종 자리 점수와 같은 좌표의 층 매물 */
  selected?: SiteSelectedScore | null;
  floor_units?: RankedFloorUnit[];
}

export interface PlatformProfile {
  district_id: string;
  identity: PlatformIdentity | null;
  openings: {
    sites: OpeningSite[]; unit_count: number; matched_count: number;
    match_radius_m: number; source: string; distinct_note?: string;
  };
}

/** Platform 정체성 + 자리 제안. 산출물이 없는 거점은 404. */
export const getPlatformProfile = (id: string) =>
  getJSON<PlatformProfile>(`/commercial-districts/${id}/platform`);

/* ===== LSTM 공실 예측(Platform 5-1) — POST /ai/predict-vacancy ===== */

/** 재귀 예측 1분기. h2 부터는 외생 피처를 마지막 관측값으로 고정한 근사다. */
export interface ForecastHorizon {
  quarter: string; forecast_vac_proxy: number; delta: number; direction: "up" | "down";
}

/** 공실 예측 응답.
 *  ⚠ 단위는 **공실률(%)이 아니라 vac_proxy(공실 프록시)** 다 — R-ONE 실측은 피처로 들어간다.
 *     화면에 %로 쓰려면 `delta` 를 현재 공실률에 가산하는 근사만 허용된다
 *     (백엔드 services/districts._predicted 와 같은 식).
 *  ⚠ `model === "lstm-stub"` 은 Gold 미적재 폴백이다(HTTP 200). 실측처럼 그리면 안 된다. */
export interface VacancyForecast {
  district_id: string;
  model: string;
  forecast_vac_proxy: number;
  last_vac_proxy: number;
  delta: number;
  direction: "up" | "down";
  last_quarter: string;
  forecast_quarter?: string;
  n_quarters: number;
  horizons: ForecastHorizon[];
  horizon_quarters: number;
  trained_at: string | null;
  /** 산출물의 홀드아웃 지표 원본. ⚠ 이 값만으로 "잘 맞는다"를 말하지 않는다 —
   *  베이스라인 대비 판정은 `skill` 을 읽는다(KPI 규칙 1·2). */
  metrics: Record<string, number> | null;
  /** 베이스라인 대비 판정 — 산출물이 없으면 null(화면은 문구를 숨긴다) */
  skill: ForecastSkill | null;
  /** 이 거점의 홀드아웃 1점 — 전체 MAE 뒤에 거점 오차를 숨기지 않기 위해 붙는다 */
  district_holdout?: { pred: number; actual: number; prev: number; direction_hit: boolean };
  /** 지상검증 실측 앵커 (보유 거점에만 — 현재 garosugil) */
  ground_anchor?: {
    estimated_vacancy_pct: number; vacancy_band_pct: [number, number] | null;
    anchor_street_pct: number | null; buildings_used: number | null;
    as_of: string; source: string;
  };
}

/** 판정 어휘 — scripts/kpi_baseline 의 세 갈래(+확정 전·표본 없음). 통과는 `실력` 하나뿐 */
export type SkillVerdict = "실력" | "구분불가" | "열위" | "확인대기" | "검정불가";

/** LSTM 이 무정보 베이스라인을 이기는가 — 백엔드 services/forecast_skill 이 kpi_baseline 과
 *  같은 코드로 낸다. 화면은 성능 숫자를 **박지 않고** 이것만 읽는다.
 *  `verdict` = 전체 holdout 의 참고 판정 · `gate_verdict` = confirm_after 이후 분기로만 낸 판정.
 *  구간(`*_ci95*`) 없이 판정을 적지 않는다(KPI 규칙 2). */
export interface ForecastSkill {
  n: number; n_hubs: number; n_forecast_hubs: number;
  confirm_after: string | null; n_fresh: number | null;
  /** 2026-09-30 개정 — `strongest_of_two`(두 무정보 규칙 중 강한 쪽) ·
   *  `legacy_no_clim`(거점 평균이 없는 산출물 — 종전 기준). 옛 응답에는 없다 */
  baseline_basis?: "strongest_of_two" | "legacy_no_clim";
  /** 오차 축 — 베이스라인: 지속성(다음 분기 = 직전 분기값)·거점 평균 중 강한 쪽 */
  error: {
    model_mae: number; persistence_mae: number;
    /** 판정에 쓴 기준 — "지속성" | "거점 평균". 없으면 지속성(옛 응답) */
    baseline_label?: string; baseline_mae?: number;
    /** 1 − 모델/기준. 음수면 기준보다 못하다 */
    mae_skill: number; mae_skill_ci95: [number, number];
    verdict: SkillVerdict; gate_verdict: SkillVerdict;
  };
  /** 방향 축 — 베이스라인: 무정보 상수(항상 하락/상승 중 holdout 에서 더 잘 맞는 쪽)와
   *  '평균 쪽'(거점 평균 방향) 중 강한 쪽. `baseline_label` 이 어느 쪽인지 말한다 */
  direction: {
    model_acc: number; baseline_acc: number; baseline_label: string;
    skill_pp: number; skill_ci95_pp: [number, number]; mcnemar_p: number;
    verdict: SkillVerdict; gate_verdict: SkillVerdict;
  };
}

/** 판정만 — 예측 본문 없이 판정 문구가 필요한 화면(거점 보드)용 */
export const getForecastSkill = () =>
  getJSON<{ skill: ForecastSkill | null }>("/ai/forecast-skill").then((r) => r.skill);

/** LSTM 공실 예측 — horizon_months 는 백엔드에서 분기로 환산된다(올림, 1~4 클램프).
 *  ⚠ 미지원 거점은 404 — 호출부에서 잡아 빈 상태로 둔다. */
export const predictVacancy = (district_id: string, horizon_months = 3) =>
  postJSON<VacancyForecast>("/ai/predict-vacancy", { district_id, horizon_months });

/* ===== GNN 업종 추천(Platform 5-2) — POST /ai/recommend-industry ===== */

/** 추천 1건. score 는 그 자리에서 해당 업종일 확률(0~1) */
export interface IndustryRec { industry: string; score: number; }

/** 업종 추천 응답.
 *  ⚠ `model === "gnn-stub"` 은 Gold 미적재 폴백이다(HTTP 200 으로 온다).
 *     실측 추천처럼 그리면 안 된다 — 호출부에서 반드시 구분할 것. */
export interface IndustryRecommend {
  district_id: string;
  model: string;
  /** 학습 지표. test_top3 만 보면 과대평가된다 — baseline_district_prior_top3 와
   *  함께 봐야 한다(거점 사전확률 대비 lift 가 실제 기여분). */
  metrics: Record<string, number> | null;
  /** "node" = 최근접 점포 자리 기준 · "district" = 거점 전체 노드 평균 */
  scope: "node" | "district";
  matched_node_id?: string;
  matched_distance_m?: number;
  recommendations: IndustryRec[];
  building_id?: string | null;
}

/** GNN 업종 추천 — 좌표를 주면 최근접 노드(400m 내), 없으면 거점 평균.
 *  ⚠ 백엔드 필드는 `lon` 이다(프론트 Building.center 는 `lng`). 이름이 달라
 *     그대로 넘기면 조용히 거점 평균으로 떨어진다.
 *  ⚠ 400m 안에 그래프 노드가 없으면 404 — 호출부에서 잡아 빈 상태로 둔다. */
export const recommendIndustry = (req: {
  district_id: string; lat?: number; lon?: number; building_id?: string;
}) => postJSON<IndustryRecommend>("/ai/recommend-industry", req);

/* ===== 내 업종으로 본 상권(화면설계서 3판) — GET /ai/industries · /ai/industry-fit · /ai/district-industries ===== */

/** 「내 사업」이 고르는 업종 12종 중 하나. `key` 는 브라우저에 저장되는 안정 식별자다.
 *  `input` 은 Posting 업종칸·Program 카테고리칸에 채우는 말, `model_label` 은 GNN 라벨(없으면 적합도 없음).
 *  ⚠ `model_label` 이 있어도 서빙 어휘(산출물이 정한다)에 없으면 적합도가 없다 — 그때는
 *     `fit_unavailable_reason` 에 사유가 온다. 적합도를 낼 수 있으면 null. */
export interface IndustryOption {
  key: string; label: string; input: string; model_label: string | null;
  fit_unavailable_reason?: string | null;
}

export const listIndustries = () => getJSON<{ industries: IndustryOption[] }>("/ai/industries");

/* ===== 창업자 조건 → 상권 종류 → 맞춤 상권(2026-12-22) — GET /founder/items · POST /founder/district-match ===== */

export type AgeBand = "10" | "20" | "30" | "40" | "50" | "60";
export type TimeBand = "00_06" | "06_11" | "11_14" | "14_17" | "17_21" | "21_24";
/** 손님이 어떻게 오나 — 지나가다(유동인구를 본다) · 일부러(보지 않는다) */
export type Visit = "passing" | "destination";
/** 「손님이 한 번에 얼마쯤 낼까요?」의 선택지(2026-12-23) — 서울시 업종의 상권별 건당 결제액을 네 칸으로 나눈 것. 칸은 min 이상 max 미만(원), 끝 칸은 한쪽이 없다 */
export interface FounderPay {
  industry: string;
  /** 그 업종 가게 중 이 품목의 몫(%) — 거의 그 품목뿐인 업종이면 null */
  share: number | null;
  /** 값이 있는 상권 수 */
  n: number;
  bands: { min: number | null; max: number | null; hubs: number }[];
}
export interface FounderItem {
  key: string; industry: string; label: string; hint: string;
  stores: number; floor_known: number; first_floor_share: number | null;
  /** 도로 접면을 아는 같은 품목 가게 가운데 대로변 필지에 있는 몫(2026-12-24) */
  big_road_share?: number | null;
  /** 미리 고른 답 — 1층에 몰린 품목이면 passing. 검증한 값이 아니라 첫 값이다(창업자가 바꾼다) */
  visit: Visit;
  /** false = 가게가 적어 상권 순서에는 쓰지 않는다(개수만 보인다) */
  ranked: boolean;
  /** null = 견줄 자료가 없는 품목 — 가격대를 묻지 않는다 */
  pay: FounderPay | null;
}
export interface FounderItems { items: FounderItem[]; n: number; as_of: string[]; note: string; source: string }
export const getFounderItems = () => getJSON<FounderItems>("/founder/items");

/** 「어떤 자리를 찾으세요?」(2026-12-24) — 상권마다 빈 층을 묶은 표. 답은 서버로 보내지 않고 화면이 이 표로 센다(`flow/spot.ts`) */
export interface SpotDistrict {
  /** 층 묶음(지하 · 1층 · 2층 · 3층 · 4층 이상)마다 ㎡당 추정 월세(천원). null = 임대료 통계가 없는 상권 */
  rent: number[] | null;
  /** [층 묶음 0~4, 대로변, 승강기, 확정, 그 층들의 면적(㎡), 내 업종의 용도 점검] — 대로변 · 승강기의 null 은 모름이다.
   *  마지막 칸은 업종을 물었을 때만 있다(`GET …/use-checks` 와 같은 판정) */
  floors: [number, boolean | null, boolean | null, boolean, number[], (UseCheckStatus | null)?][];
}
export interface FounderSpots { districts: Record<string, SpotDistrict> }
/** 업종 · 품목을 주면 층마다 그 업종의 용도 점검 갈래가 붙는다. 찾는 자리의 답은 보내지 않는다 */
export function getFounderSpots(industry: string | null = null, item: string | null = null): Promise<FounderSpots> {
  const q = new URLSearchParams();
  if (industry) q.set("industry", industry);
  if (industry && item) q.set("item", item);
  const qs = q.toString();
  return getJSON<FounderSpots>(`/founder/spots${qs ? `?${qs}` : ""}`);
}

/** 빈 칸(빈 배열 · null)은 조건에서 빠진다 */
export interface DistrictMatchBody {
  ages: AgeBand[]; gender: "female" | "male" | null; open_hour: number | null; close_hour: number | null;
  peaks: TimeBand[]; item: string | null; visit: Visit | null; item_order: "many" | "few";
  /** 가격대를 골랐을 때만 싣는다 */
  pay_min?: number | null; pay_max?: number | null;
}
export interface MatchCondition {
  key: string; label: string; unit: "pct" | "ratio" | "won"; want: "high" | "low" | "near"; mean: number;
  /** false = 상권 종류끼리 차이가 거의 없어 종류 순서에는 쓰지 않았다(상권 순서에는 쓴다) */
  splits_types: boolean;
  /** near(가격대)만 — 고른 범위(min 이상 max 미만)와, 그 범위에 든 서울 상권의 비율(%). 종류의 값은 금액 평균이 아니라 이 비율이다 */
  band: [number | null, number | null] | null; near_pct: number | null;
}
export interface MatchType { code: string; name: string; values: Record<string, number>; district_ids: string[] }
export interface MatchDistrict {
  id: string; name: string; gu: string; type_code: string; type_name: string; type_is_manual: boolean;
  values: Record<string, number>; ranks: Record<string, number>;
  item_stores: number | null; rent_1f_per_pyeong: number | null; rent_shared: boolean;
}
/** ⚠ 순서는 「고른 조건과 닮은 정도」다 — 매출·생존이 아니고, 합친 점수는 응답에 없다(조건마다의 값·평균·등수만) */
export interface DistrictMatch {
  n: number; conditions: MatchCondition[]; types: MatchType[]; districts: MatchDistrict[]; note: string; source: string;
}
export const matchDistricts = (body: DistrictMatchBody) => postJSON<DistrictMatch>("/founder/district-match", body);

/** 입점 점검 — 「이 층에 내 업종이 들어갈 수 있나」(2026-11-15 · services/use_check).
 *  대장 용도코드(별표1 호) × 필지 용도지역 × 토지이음 행위제한. **허가 판정이 아니다** — `permission` 은 늘 null. */
export type UseCheckStatus = "ledger_ok" | "needs_check" | "use_change_needed" | "zoning_prohibited" | "missing_inputs";
export interface UseCheckItem {
  item: string; status: "ok" | "check" | "blocked" | "missing"; reason: string;
  source: string; source_date: string | null; estimated: boolean;
  /** 확인할 것이면 물어볼 곳 — 관할 구청 · 교육지원청 · 소방서(2026-12-24) */
  contact?: string | null;
}
export interface UseCheck {
  /** `act` = 견준 건축법 분류. null = 이 품목은 행위제한 자료를 받은 적이 없다 */
  pnu: string; industry: string; industry_label: string; act: string | null;
  regulation_status: UseCheckStatus; headline: string; checks: UseCheckItem[];
  note: string; sources: { name: string; url: string }[]; permission: null; ledger_live_status?: string | null;
  /** 품목으로 물었으면 그 이름(2026-12-24) · 업종이나 품목마다 따로 알아야 할 한 마디 */
  item?: string | null; item_label?: string | null; scope?: string | null;
}
/** `item` · `useM2`(쓰려는 면적의 위쪽 끝)를 주면 품목의 용도 · 법적 제한으로 본다(2026-12-24) */
export const getUseCheck = (
  buildingId: string, districtId: string, floor: number, industry: string, areaM2?: number | null, purps?: string | null,
  item?: string | null, useM2?: number | null,
) => {
  const q = new URLSearchParams({ district: districtId, floor: String(floor), industry });
  if (areaM2 != null && areaM2 > 0) q.set("area_m2", String(areaM2));
  // 층에 대장 행이 여럿일 때 이 자리의 행으로 좁힌다(사무소 행이 그 층 용도로 잡히지 않게)
  if (purps) q.set("purps", purps);
  if (item) q.set("item", item);
  if (useM2 != null) q.set("use_m2", String(useM2));
  return getJSON<UseCheck>(`/buildings/${encodeURIComponent(buildingId)}/use-check?${q}`);
};

/** 상권(또는 그 안 건물 하나)의 빈 층을 한 번에 점검한 답(2026-12-26) — 층 하나를 `getUseCheck` 로 물은 답과 같은 재료 · 같은 규칙이다 */
export interface UseAnswer { status: UseCheckStatus; /** 확인할 것의 수 */ asks: number }
export interface UseCheckUnit {
  id: string; building_id: string | null; floor: number; floor_label: string; certainty: "confirmed" | "probable"; area_m2: number | null; purps: string | null;
  /** 업종 key → 답 */
  answers: Record<string, UseAnswer>;
}
export interface UseCheckList { district_id: string; industries: Record<string, string>; item: string | null; units: UseCheckUnit[]; note: string }
/** `industry` 를 비우면 12업종 전부 — 그때는 `buildingId` 가 있어야 한다. `item` 은 그 품목이 든 업종에만 쓰인다 */
export const getUseChecks = (districtId: string, ask: { industry?: string | null; item?: string | null; useM2?: number | null; buildingId?: string | null }) =>
  getJSON<UseCheckList>(`/commercial-districts/${encodeURIComponent(districtId)}/use-checks${query({
    industry: ask.industry, item: ask.item, use_m2: ask.useM2, building_id: ask.buildingId })}`);

/** 이 지번에서 최근 `years` 년에 닫은 가게(2026-12-24 · 지방행정 인허가). 닫은 이유는 자료에 없다 — 폐업은 실패와 같지 않다. 404 = 이 지번의 자료가 없다 */
export interface BuildingClosures {
  as_of: string; years: number;
  /** 내 업종으로 센 묶음 이름. 비었으면 **폐업 자료가 없는 업종**이다(「폐업 없음」이 아니다) */
  kinds: string[];
  /** `floors` 가 비었으면 층을 모르는 것이다(지하는 음수) */
  rows: { closed: string; opened: string; floors: number[]; business: string; name: string }[];
  /** 같은 지번에서 닫은 다른 업종 가게 수 */
  others: number;
}
/** `industry` 를 비우면 업종을 가리지 않고 전부(2026-12-26) */
export const getBuildingClosures = (buildingId: string, industry?: string | null, item?: string | null) =>
  getJSON<BuildingClosures>(`/buildings/${encodeURIComponent(buildingId)}/closures${query({ industry, item: item ?? undefined })}`);

/** 업종 하나로 본 상권 한 줄. 공실률은 싣지 않는다 — 상권 목록(`listDistricts`)에서 합친다.
 *  ⚠ `fit` 은 매출·생존이 아니라 "비슷한 입지에 그 업종이 모여 있는 정도"(GNN 상권 평균)이고,
 *     Top-3 근사라 절대값은 낮다 — **순위로만** 읽는다. */
export interface IndustryFitRow {
  district_id: string; name: string | null; gu: string | null;
  /** 순위는 **묶음마다 따로** 1 부터 센다 — 묶음 = 잣대(모델) × 시도(2026-10-27 잣대별 · 2026-11-01 시도별:
   *  서울 = 수요 블록판, 경기 · 광주 = 공통 피처판을 시도마다 나눴다). 잣대가 다르면 점수를, 묶음이 다르면 순위를 견주지 않는다 */
  fit: number | null; fit_rank: number | null;
  /** 이 줄이 든 묶음의 열쇠(`RankGroup.key`) — 같은 잣대의 두 묶음(경기 · 광주)은 잣대로는 못 가른다 */
  fit_model?: string | null; rank_group?: string | null; rank_group_name?: string | null; rank_n?: number | null;
  same_n: number | null; sample_n: number | null; same_share: number | null;
  rent_1f_per_pyeong: number | null; rent_shared: boolean;
}

/** 순위 묶음 하나 — 한 잣대(모델)로 매긴 한 시도의 상권들. `key` 가 없으면 옛 응답(잣대마다 한 묶음)이다 */
export interface RankGroup { key?: string; fit_model: string; name: string; ranked_n: number; mean_fit: number }

export interface IndustryFit {
  ranking_scopes?: { region: string; name: string; scope: "served_hubs"; region_census: false;
    public_n: number; ranked_n: number; unranked_n: number; public_cities: string[];
    ranked_cities: string[]; unranked_ids: string[] }[];
  industry: IndustryOption;
  /** 서빙 모델 어휘 안 업종인가. false 면 순위·적합도가 전부 null 이다(가나다순) */
  model_covered: boolean;
  /** model_covered=false 인 사유(모델 라벨 없음 / 서빙 어휘 밖 / 산출물 없음). true 면 null */
  fit_unavailable_reason?: string | null;
  /** 서울(기본 잣대) 묶음 평균 — 다른 묶음 평균은 `rank_groups[].mean_fit` */
  seoul_fit: number | null;
  ranked_n: number;
  /** 서울 묶음이 먼저다. 없으면(옛 응답) 한 묶음으로 읽는다 */
  rank_groups?: RankGroup[];
  districts: IndustryFitRow[];
  source: string; note: string;
}

/** 업종 순위 — 사이트 범위(서울) 묶음 · 줄만 남긴다(`scopeIndustryFit`). 순위는 묶음마다 1 부터라 거른 뒤에도 그대로 맞다 */
export const getIndustryFit = (key: string) =>
  Promise.all([getJSON<IndustryFit>(`/ai/industry-fit?industry=${encodeURIComponent(key)}`), outsideSiteIds()])
    .then(([fit, outside]) => scopeIndustryFit(fit, outside));

/** 업종 순위 응답을 사이트 범위로 줄인다(2026-11-10 · `lib/siteScope`). 줄에는 도시가 없어 두 단서로 가른다 —
 *  ① 순위 묶음 열쇠(`잣대/시도`) ② 범위 밖 상권 id(`outside` · 순위가 없는 줄은 이것만 가른다). 값은 고치지 않는다 */
export function scopeIndustryFit(fit: IndustryFit, outside: Set<string> | null): IndustryFit {
  const inSite = (r: IndustryFitRow) => !outside?.has(r.district_id)
    && (r.rank_group || r.rank_group_name ? isSiteRankGroup(r.rank_group, r.rank_group_name) : true);
  const districts = fit.districts.filter(inSite);
  return {
    ...fit,
    ranking_scopes: fit.ranking_scopes?.filter((s) => isSiteSido(s.region)),
    rank_groups: fit.rank_groups?.filter((g) => isSiteRankGroup(g.key, g.name)),
    ranked_n: districts.filter((r) => r.fit_rank != null).length,
    districts,
  };
}

/* ===== 상권 흐름(파주-고양-서울) — GET /corridors/{id} (2026-10-26) =====
 *
 * 원천은 서울시×KT 수도권 생활이동 — **출발→도착 집계**다. 한 사람의 동선이 아니다.
 * 서울 마디는 거점(행정동), 파주·고양 마디는 시군구다(`kind`) — 같은 시군구의 거점은 같은 흐름 값을 쓴다.
 * 공실률은 싣지 않는다(상권 목록에서 합친다). 「방문」= 기타·쇼핑·관광·병원 — 「기타」를 쇼핑이라 부르지 않는다. */
export type CorridorSegmentKey = "paju" | "goyang" | "seoul";
export interface CorridorSegment { key: CorridorSegmentKey; name: string }
export interface CorridorPeriod { days: string[]; n_days: number; weekday: number; weekend: number }
export interface CorridorLink {
  from: CorridorSegmentKey; to: CorridorSegmentKey; per_day: number;
  avg_min: number | null; avg_km: number | null;
  purpose_group_share: Record<string, number>; arr_hour_share: number[]; peak_hours: number[];
}
export interface CorridorPair {
  from: string; to: string; per_day: number;
  visit_per_day: number; work_per_day: number; home_per_day: number;
  purpose_group_share: Record<string, number>; peak_hours: number[]; avg_min: number | null;
}
export interface CorridorHub {
  id: string; name: string; rent_1f_per_pyeong: number | null; rent_shared: boolean;
  fit: number | null; fit_rank: number | null; rank_group_name?: string | null; rank_n?: number | null;
}
export type CorridorRoleKind = "출근형" | "주거형" | "방문형" | "혼합";
export interface CorridorNode {
  id: string; kind: "hub" | "sgg"; segment: CorridorSegmentKey; name: string; hubs: CorridorHub[];
  arrivals_per_day: number; from_gyeonggi_per_day: number; corridor_rank: number | null; on_corridor: boolean;
  role: { kind: CorridorRoleKind; deviation_pp?: Record<string, number> | null; median_share?: Record<string, number> | null; margin_pp?: number | null };
  inflow_share?: Record<string, number> | null;
  purpose_group_share?: Record<string, number> | null;
  arr_hour_share?: number[] | null;
  peak_hours?: number[] | null;
  external_share?: number | null;
  top_destinations?: CorridorPair[] | null;
  top_origins?: CorridorPair[] | null;
}
export type CorridorSynergyKind = "visit_link" | "commute" | "inbound" | "local_belt";
export interface CorridorSynergy extends CorridorPair {
  kind: CorridorSynergyKind; node: string; basis: string; value: number;
  back_per_day?: number | null; per_day_both?: number | null;
}
export interface Corridor {
  id: string; name: string; note: string; segments: CorridorSegment[]; period: CorridorPeriod;
  source: string; dataset: string; resolution: Record<string, string>; caveats: string[];
  links: CorridorLink[]; nodes: CorridorNode[]; hub_nodes: Record<string, string>;
  pairs: CorridorPair[]; synergies: CorridorSynergy[];
  /** 역할 여백(role_margin_pp) · 짝 최소 하루 이동(pair_min_per_day) · 서울 끝 수(seoul_ends) — 계수다 */
  params: Record<string, number>;
  industry?: IndustryOption | null; rank_groups?: RankGroup[] | null;
}

/** 지금 서빙하는 흐름 — 하나다(파주-고양-서울). 늘면 목록(`GET /corridors`)에서 고른다 */
export const CORRIDOR_ID = "paju-goyang-seoul";

export const getCorridor = (id: string, industry?: string | null) =>
  getJSON<Corridor>(`/corridors/${encodeURIComponent(id)}${industry ? `?industry=${encodeURIComponent(industry)}` : ""}`);

/** 한 상권 안 업종 순위 한 줄(업종 바꾸기). */
export interface DistrictIndustryRow extends IndustryOption {
  fit: number | null; fit_rank: number | null; same_n: number | null; same_share: number | null;
}

export interface DistrictIndustries {
  district_id: string; rows: DistrictIndustryRow[]; sample_n: number | null; source: string; note: string;
}

export const getDistrictIndustries = (districtId: string) =>
  getJSON<DistrictIndustries>(`/ai/district-industries/${encodeURIComponent(districtId)}`);

/* ===== 계정 — 가입·로그인·조직 API 키 (2026-09-23 B9) =====
 * 계약의 정본은 백엔드다: app/api/v1/auth.py · app/schemas/auth.py. 필드를 여기서 짓지 않는다.
 * 가입은 곧 **조직 생성**이다(개인 계정 없음) — 가입한 사람이 그 조직의 admin 이 된다.
 *
 * ⚠ 계정 함수는 토큰을 **인자로** 받는다. 공개 분석 API(getJSON·postJSON)는 2026-09-28 부터
 *   세션 토큰을 스스로 싣는데(P1 — 파일럿 사용량), 그 경로는 `analysisFetch` 한 곳뿐이고 401 이면
 *   익명으로 물러난다. security.get_optional_principal 은 만료 토큰을 **401 로 거절**하므로, 이
 *   물러남 없이 토큰을 붙이면 토큰이 만료되는 순간 지도·네 트랙이 전부 401 로 선다.
 * ⚠ 비밀번호는 JSON 본문으로만 보낸다(경로·쿼리스트링 금지). 이 파일은 요청·응답을 로그로 남기지 않는다.
 */

/** 계정 API 실패 — 화면이 상태 코드로 문구를 고른다. `status` 0 은 서버에 닿지 못한 경우다. */
export class ApiError extends Error {
  readonly status: number;
  /** 백엔드 HTTPException 의 detail 문자열. 422(검증 실패)는 배열이라 null 이 된다 */
  readonly detail: string | null;
  constructor(status: number, detail: string | null, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

/** POST /auth/signup · /auth/login 응답(TokenResponse) */
export interface AuthToken { access_token: string; token_type: string }
/** GET /auth/me 응답(MeResponse). role 은 멤버십 역할 — 가입자는 "admin" */
export interface AuthMe { user_id: string; email: string; org: { id: string; name: string }; role: string }
/** 목록·폐기 응답(ApiKeyOut). **원문 키가 없다** — 발급 응답에만 한 번 실린다 */
export interface ApiKeyInfo { id: string; name: string; created_at: string; revoked_at: string | null }
/** 발급 응답(ApiKeyCreatedResponse). `key` 는 이 응답에서만 볼 수 있고 서버에도 남지 않는다 */
export interface ApiKeyCreated extends ApiKeyInfo { key: string }

/** 계정층 요청 — 토큰을 **인자로** 받아 싣고, 실패를 `ApiError` 로 던진다(401 에 물러나지 않는다).
 *  `adminToken` 은 관리자 · 운영자 쓰기(`/admin/*` · `X-Admin-Token`)에만 싣는다 — 계정 토큰과 따로다. 204 는 본문 없이 끝난다. */
async function accountRequest<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  opt: { body?: unknown; token?: string; adminToken?: string; signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (opt.body !== undefined) headers["Content-Type"] = "application/json";
  if (opt.token) headers.Authorization = `Bearer ${opt.token}`;
  if (opt.adminToken) headers["X-Admin-Token"] = opt.adminToken;
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method, headers, body: opt.body === undefined ? undefined : JSON.stringify(opt.body),
      ...(opt.signal ? { signal: opt.signal } : {}),
    });
  } catch {
    throw new ApiError(0, null, `API ${path} unreachable`);
  }
  if (!res.ok) {
    let detail: string | null = null;
    try {
      const j = (await res.json()) as { detail?: unknown };
      if (typeof j?.detail === "string") detail = j.detail;
    } catch { /* 본문이 JSON 이 아니면 상태 코드만으로 문구를 고른다 */ }
    throw new ApiError(res.status, detail, `API ${path} failed: ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const authRequest = <T>(method: "GET" | "POST" | "DELETE", path: string, opt: { body?: unknown; token?: string } = {}) =>
  accountRequest<T>(method, `/auth${path}`, opt);

/** 조직 가입 — 201 · 409(이미 가입된 이메일) · 422(검증: 비밀번호 8~200자 · 조직명 1~200자) */
export const signup = (req: { org_name: string; email: string; password: string }) =>
  authRequest<AuthToken>("POST", "/signup", { body: req });
/** 로그인 — 200 · 401(이메일 또는 비밀번호 불일치) */
export const login = (req: { email: string; password: string }) =>
  authRequest<AuthToken>("POST", "/login", { body: req });
/** 토큰의 주인 — 401 이면 토큰이 만료됐거나 계정이 없다 */
export const getMe = (token: string) => authRequest<AuthMe>("GET", "/me", { token });
/** 조직 키 목록(폐기분 포함 — 언제까지 유효했는지가 감사 정보다) */
export const listApiKeys = (token: string) => authRequest<ApiKeyInfo[]>("GET", "/api-keys", { token });
/** 키 발급 — 조직 관리자만(403). 원문은 응답에 한 번만 실린다 */
export const createApiKey = (token: string, name: string) =>
  authRequest<ApiKeyCreated>("POST", "/api-keys", { token, body: { name } });
/** 키 폐기 — 조직 관리자만(403) · 404(없는 키) */
export const revokeApiKey = (token: string, keyId: string) =>
  authRequest<ApiKeyInfo>("DELETE", `/api-keys/${encodeURIComponent(keyId)}`, { token });

/* ===== 구글 로그인 · 탈퇴 (2026-10-05) =====
 * 정본: app/api/v1/auth.py · docs/decision-lightweight-first-2026-10-05.md §1·§2.
 * 비밀번호를 우리가 받지 않는 로그인과, 받은 정보를 바로 지우는 탈퇴다.
 */

/** 화면이 그릴 로그인 수단(AuthProviders). `google_client_id` 가 null 이면 구글 버튼을 그리지 않는다 */
export interface AuthProviders { google_client_id: string | null; naver_enabled?: boolean; kakao_enabled?: boolean }
export type SocialProvider = "naver" | "kakao";
export interface SocialLoginStart { authorization_url: string; state: string; verifier: string }
export const startSocialLogin = (provider: SocialProvider, orgName?: string) =>
  authRequest<SocialLoginStart>("POST", `/social/${provider}/start`, { body: { org_name: orgName?.trim() || undefined } });
export const completeSocialLogin = (provider: SocialProvider, req: { code: string; state: string; verifier: string; org_name?: string }) =>
  authRequest<AuthToken>("POST", `/social/${provider}/callback`, { body: req });
export const getAuthProviders = () => authRequest<AuthProviders>("GET", "/providers");
/** 구글 ID 토큰으로 로그인 — 201(처음이라 가입) · 200 · 401(확인 실패) · 404(구글 로그인 꺼짐) · 503(구글 공개키 못 받음) */
export const loginWithGoogle = (req: { credential: string; org_name?: string }) =>
  authRequest<AuthToken>("POST", "/google", { body: req });
/** 회원 탈퇴 — 내 정보와 혼자 쓰던 조직(키·피드백 포함)을 바로 지운다 · 401(세션 만료) */
export const deleteAccount = (token: string) => authRequest<{ ok: boolean }>("DELETE", "/me", { token });

/* ===== 파일럿 피드백 — KPI③ NPS · 유료 전환 의향 (2026-09-28 P2) =====
 * 계약의 정본: app/schemas/feedback.py · app/api/v1/feedback.py. **인증 필수**(익명 401) —
 * 공개 데모 만족도가 B2B PMF 로 둔갑하지 않게 백엔드가 막는다. 같은 조직이 다시 내면 덮어쓰지
 * 않고 쌓이며, 지표는 조직당 최신 1건으로 센다(services/pmf).
 */

/** 돈을 낼 **의향**(계약이 아니다) — 백엔드 Literal 과 같은 세 값 */
export type WouldPay = "yes" | "maybe" | "no";
/** POST /feedback 본문(FeedbackIn). nps_score 0~10 · comment 최대 2000자 */
export interface FeedbackInput { nps_score: number; would_pay: WouldPay; comment?: string }
/** POST /feedback 응답(FeedbackOut) */
export interface FeedbackSaved { id: string; org_id: string; nps_score: number; would_pay: WouldPay; created_at: string }

/** 피드백 1건 저장 — 201 · 401(세션 만료) · 422(범위 밖) */
export const submitFeedback = (token: string, body: FeedbackInput) =>
  accountRequest<FeedbackSaved>("POST", "/feedback", { token, body });

/* ===== 계측 비콘 · 관리자 커버리지 (2026-09-28 api.ts 일원화) =====
 * 둘 다 원래 호출부(lib/clientTiming.ts · pages/AdminCoverage.tsx)에서 fetch 를 직접 불렀다.
 * 동작은 그대로 옮겼다 — 경로·헤더·keepalive·실패 처리 모두 같다.
 */


/**
 * 화면 계측 비콘 — POST /metrics/client. **절대 throw 하지 않고 기다리지 않는다.**
 * `keepalive` 가 없으면 탭을 닫는 순간 비콘이 날아간다. 계측 실패는 화면과 무관하다.
 */
export function sendClientMetric(metric: ClientMetric, ms: number): void {
  if (IS_APP) return;      // 앱(포트폴리오)의 사용은 KPI② 표본이 아니다
  try {
    void fetch(`${BASE}/metrics/client`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ metric, ms: Math.round(ms) }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* fetch 자체가 없어도 조용히 물러난다 */
  }
}

/** 단계가 한 번 열렸다 — POST /metrics/step(`lib/stepCount`). 이름은 **본문**에만 싣는다(주소는 접속 기록에 남는다).
 *  계정 토큰을 붙이지 않고, 결과를 기다리지도 않는다. */
export function sendStepCount(step: string): void {
  if (IS_APP) return;      // 위와 같다
  try {
    void fetch(`${BASE}/metrics/step`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ step }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* fetch 자체가 없어도 조용히 물러난다 */
  }
}

/** GET /admin/steps — 단계가 열린 횟수의 하루 합계(사람 수가 아니다). `ready: false` 면 표(DB 마이그레이션)가 아직 없다 */
export interface AdminSteps { ready: boolean; days: string[]; counts: Record<string, number[]>; note: string }

/* ── 방문자 현장 확인(2026-12-27 · 보고서 추가 1) — 빈 층을 가 본 사람이 셋 중 하나를 누른 수. 확정 · 추정과 따로 보인다 ── */
export type Seen = "empty" | "open" | "unsure";
/** 답 → 몇 명 · 마지막 달(「2026-12」) */
export type VisitCounts = Partial<Record<Seen, { n: number; last: string }>>;
/** 층 번호 → 답 */
export type VisitFloors = Record<string, VisitCounts>;
/** 계정 토큰을 싣지 않는다 — 누가 눌렀는지 서버가 알 까닭이 없다 */
async function visits<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}/visits${path}`, init);
  if (!res.ok) throw new Error(`API /visits failed: ${res.status}`);
  return res.json() as Promise<T>;
}
/** `ready: false` 면 표(DB 마이그레이션)가 아직 없다 — 화면은 묻지 않는다 */
export const getVisits = (buildingId: string) => visits<{ ready: boolean; floors: VisitFloors }>(`/${encodeURIComponent(buildingId)}`);
/** 누른 자리는 **본문**에만 싣는다(주소는 접속 기록에 남는다). `was` = 이 브라우저가 앞에 누른 답 — 서버가 옮겨 센다 */
export const sendVisit = (body: { district_id: string; building_id: string; floor: number; seen: Seen; was?: { seen: Seen; month: string } }) =>
  visits<{ month: string; floors: VisitFloors }>("", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** GET /admin/visits — 상권마다 확인이 붙은 빈 층 수와 「영업 중이었어요」가 눌린 층. 맞은 비율이 아니다(`note`) */
export interface AdminVisits {
  ready: boolean; note: string;
  districts: ({ id: string; name: string; vacant: number | null; checked: number;
    wrong: ({ pnu: string; floor: number; name: string | null; certainty: "confirmed" | "probable" | null } & VisitCounts)[] } & Record<Seen, number>)[];
}

/** 관리자 커버리지 — 거점 한 줄 */
export interface AdminCoverageHub {
  slug: string;
  hub_name: string;
  tier: string;
  built_at: string;
  shown: number;
  excluded_unknown: number;
  excluded_non_commercial: number;
  coverage_pct: number | null;
  /** @deprecated coverage.json 의 옛 대표값(집합건물 호실 포함) — 공개 화면의 어느 수와도 다르다. 화면은 읽지 않는다 */
  reference_vacancy_pct: number | null;
  /** 공개 화면과 같은 수(2026-09-28) — 거점 전체 공실률 · 대표값 미제공 여부 · 대조 지표(R-ONE 정렬).
   *  서빙 보류 거점은 null / false */
  vacancy_rate: number | null;
  vacancy_withheld: boolean;
  aligned_vacancy_pct: number | null;
  /** 공개 API 가 내는 거점인가(2026-09-28). false = 산출물만 있는 서빙 보류 거점 */
  served: boolean;
}
/** GET /admin/coverage 응답. `totals` 는 **서빙 거점만** 합산한다 — 보류 거점은 `held` */
export interface AdminCoverage {
  hubs: AdminCoverageHub[];
  totals: {
    hubs: number; shown: number; excluded_unknown: number;
    excluded_non_commercial: number; coverage_pct: number | null;
  };
  held: { hubs: number; slugs: string[] };
}

/**
 * 관리자 GET — `X-Admin-Token` 을 싣는다. 실패는 `ApiError` 로 던진다:
 * 403(토큰 불일치·서버 ADMIN_TOKEN 미설정) · 그 밖 상태 · 0(서버에 못 닿음).
 */
async function adminGet<T>(path: string, adminToken: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { headers: { "X-Admin-Token": adminToken } });
  } catch {
    throw new ApiError(0, null, `API ${path} unreachable`);
  }
  if (!res.ok) throw new ApiError(res.status, null, `API ${path} failed: ${res.status}`);
  return res.json() as Promise<T>;
}

/** 관리자 커버리지 — GET /admin/coverage + `X-Admin-Token`. */
export function getAdminCoverage(adminToken: string): Promise<AdminCoverage> {
  return adminGet<AdminCoverage>("/admin/coverage", adminToken);
}

/**
 * KPI③ 표본에서 뺀 내부·테스트 조직(2026-09-28 · 백엔드 `services/kpi_scope`).
 * 규칙은 이름 접두사 `[내부]` ∪ 환경변수 `KPI_EXCLUDE_ORG_IDS`. 조직은 이름과 id 앞 8자만 온다.
 */
export interface KpiExclusion {
  /** 이 표본에서 실제로 뺀 조직 수 */
  excluded_orgs: number;
  excluded: { id_prefix: string; name: string; reasons: ("name_prefix" | "env")[] }[];
  exclusion_rules: {
    name_prefix: string;
    env_var: string;
    env_ids_configured: number;
    /** 환경변수에 적혔는데 DB 에 없는 id(앞 8자) — 오타 신호 */
    env_ids_unmatched: string[];
  };
}

/** GET /admin/usage — 파일럿 활성도. `by_org` 는 전체 id 키라 화면은 `orgs` 만 읽는다 */
export interface AdminUsage extends KpiExclusion {
  window_days: number;
  active_orgs: number;
  total_accesses: number;
  excluded_accesses: number;
  by_org: Record<string, number>;
  orgs: { id_prefix: string; name: string; accesses: number }[];
}

/** GET /admin/pmf — NPS · 유료 전환 의향. n=0 이면 수치 필드가 null 이거나 빠진다 */
export interface AdminPmf extends KpiExclusion {
  n_orgs: number;
  nps: number | null;
  would_pay_pct: number | null;
  promoters?: number;
  passives?: number;
  detractors?: number;
  would_pay_yes?: number;
  nps_target: number;
  pay_target_pct: number;
  min_responses: number;
  verdict: "표본부족" | "충족" | "미달";
  one_response_swing_nps?: number;
  note: string;
}

/**
 * GET /admin/pilot-w4 — 4주 무료가 끝난 조직의 W4 판정(2026-09-28 사전등록).
 * 규칙 원문: docs/pilot-outreach-founders-2026-10.md §W4 판정 규칙. n 이 모자라면 수치 필드가 null 이거나 빠진다
 */
export interface AdminPilotW4 extends KpiExclusion {
  verdict: "표본부족" | "판정보류" | "충족" | "미달";
  rules: {
    pilot_days: number;
    min_active_weeks: number;
    min_response_rate_pct: number;
    min_responses: number;
    nps_target: number;
    pay_target_pct: number;
    source: string;
  };
  orgs_in_progress: number;
  orgs_ended_inactive: number;
  orgs_ended_active: number;
  responded: number;
  response_rate_pct: number | null;
  nps: number | null;
  would_pay_pct?: number;
  would_pay_maybe_pct?: number;
  one_response_swing_nps?: number;
  orgs: {
    id_prefix: string;
    name: string;
    signup_at: string;
    w4_end: string;
    status: "진행중" | "활성" | "비활성";
    /** 접근이 있었던 주차(1~4) */
    active_weeks: number[];
    responded: boolean;
  }[];
  note: string;
}

/** KPI③ 사용량 — GET /admin/usage + `X-Admin-Token`. */
export function getAdminUsage(adminToken: string, days = 30): Promise<AdminUsage> {
  return adminGet<AdminUsage>(`/admin/usage?days=${days}`, adminToken);
}

/** 단계가 열린 횟수 — GET /admin/steps + `X-Admin-Token`. */
export function getAdminSteps(adminToken: string, days = 14): Promise<AdminSteps> {
  return adminGet<AdminSteps>(`/admin/steps?days=${days}`, adminToken);
}

/** 방문자 현장 확인 — GET /admin/visits + `X-Admin-Token`. */
export const getAdminVisits = (adminToken: string) => adminGet<AdminVisits>("/admin/visits", adminToken);

/** KPI③ PMF — GET /admin/pmf + `X-Admin-Token`. */
export function getAdminPmf(adminToken: string): Promise<AdminPmf> {
  return adminGet<AdminPmf>("/admin/pmf", adminToken);
}

/** KPI③ W4 판정 — GET /admin/pilot-w4 + `X-Admin-Token`. */
export function getAdminPilotW4(adminToken: string): Promise<AdminPilotW4> {
  return adminGet<AdminPilotW4>("/admin/pilot-w4", adminToken);
}

/** GET /admin/latency 의 경로 한 줄. `source: "client"` 는 브라우저 **자가보고**(초 단위 · 목표 3초) —
 *  서버 실측(목표 200ms)과 등급이 달라 `target_ms` 가 경로마다 따로 온다. */
export interface AdminLatencyRoute {
  route: string;
  source: "server" | "client";
  n: number;
  p50_ms: number;
  p95_ms: number;
  p99_ms: number;
  max_ms: number;
  target_ms: number;
  verdict: "표본부족" | "충족" | "미달";
}

/** GET /admin/latency — KPI② 의 유일한 관측 지점. 값은 **프로세스 로컬 표본**(`scope`)이다.
 *  `overall` 은 서버 경로만 센다(client 표본은 섞이지 않는다). */
export interface AdminLatency {
  target_ms: number;
  client_target_ms: number;
  min_samples: number;
  window_per_route: number;
  scope: "process";
  note: string;
  overall: { n: number; p50_ms: number; p95_ms: number; verdict: "표본부족" | "충족" | "미달" };
  routes: AdminLatencyRoute[];
}

/** KPI② 응답시간 — GET /admin/latency + `X-Admin-Token`. */
export function getAdminLatency(adminToken: string): Promise<AdminLatency> {
  return adminGet<AdminLatency>("/admin/latency", adminToken);
}


/** 개인 사업 정보는 인증된 요청만 보낸다. */
export const getBusinessWorkspace = (token: string) =>
  authRequest<import("./businessProfile").BusinessState>("GET", "/workspace", { token });
export const saveBusinessWorkspace = (token: string, body: import("./businessProfile").BusinessState) =>
  authRequest<import("./businessProfile").BusinessState>("POST", "/workspace", { token, body });
export const logoutSession = (token: string) => authRequest<{ ok: boolean }>("POST", "/logout", { token });

/* ===== 저장한 결과 (2026-10-06) =====
 * Posting 계산·Program 생성 결과를 사용자가 「결과 저장」으로 남긴다. 정본은 백엔드
 * app/api/v1/auth.py(/auth/results) · app/schemas/auth.py(SavedResultIn/Out). 서버는 payload 를 해석하지
 * 않는다 — 화면이 다시 그릴 입력·결과를 그대로 보관만 한다(사용자당 최대 30건 · 한 건 64KB). */
export type SavedResultKind = "posting" | "program" | "space";
export interface SavedResultInput {
  kind: SavedResultKind;
  title: string;
  districtId?: string | null;
  payload: Record<string, unknown>;
}
export interface SavedResult extends SavedResultInput { id: string; createdAt: string; }

export const listSavedResults = (token: string) => authRequest<SavedResult[]>("GET", "/results", { token });
export const saveResult = (token: string, body: SavedResultInput) =>
  authRequest<SavedResult>("POST", "/results", { token, body });
export const deleteSavedResult = (token: string, id: string) =>
  authRequest<{ ok: boolean }>("DELETE", `/results/${encodeURIComponent(id)}`, { token });


/** 방문자 직접 제출 의견. 익명 접수이며 파일럿 NPS와 별도다.
 *  입장(role)과 선택 응답(answers)은 스스로 고른 값이라 확인되지 않는다 — 창업자 수로 세지 않는다(2026-10-25). */
export type VisitorFeedbackCategory = "review" | "bug" | "suggestion";
export type VisitorFeedbackRole = "start" | "owner" | "dev" | "design" | "other";
export interface VisitorFeedbackInput { role: VisitorFeedbackRole; category: VisitorFeedbackCategory; message: string; page: string; answers?: Record<string, string>; contact?: string }
export const submitVisitorFeedback = (body: VisitorFeedbackInput) =>
  accountRequest<{ id: string; created_at: string }>("POST", "/visitor-feedback", { body });

/** role·answers 는 2026-10-25 이전 의견에서 null 이다. */
export interface VisitorFeedbackRecord { id: string; role: string | null; category: string; message: string; answers: Record<string, string> | null; page: string; contact: string | null; status: string; notification_status: string; created_at: string }
export async function visitorFeedbackAdmin(token: string, id?: string, status?: string, offset = 0, role?: VisitorFeedbackRole): Promise<VisitorFeedbackRecord[]> {
  const query = new URLSearchParams({ offset: String(offset), ...(role ? { role } : {}) });
  const res = await fetch(`${BASE}/visitor-feedback${id ? `/${id}` : `?${query}`}`, {
    method: id ? "PATCH" : "GET",
    headers: { "X-Admin-Token": token, ...(id ? { "Content-Type": "application/json" } : {}) },
    ...(id ? { body: JSON.stringify({ status }) } : {}),
  });
  if (!res.ok) throw new ApiError(res.status, null, "방문자 의견 관리 요청 실패");
  const data = await res.json() as VisitorFeedbackRecord | VisitorFeedbackRecord[];
  return Array.isArray(data) ? data : [data];
}

/* ===== 공지사항(2026-12-11) — 읽기는 누구나, 쓰기 · 고치기 · 지우기는 관리자 · 운영자만 ===== */

/** GET /notices — 로그인 없이 · 계정 토큰을 싣지 않는다(분석 사용이 아니라 계측도 없다).
 *  `source` "seed" = 공지 표(DB 마이그레이션 e1f2a3b4c5d6)가 아직 없어 서버가 기본 공지를 준 상태 — 그동안 쓰기는 503 「준비 중」. */
export interface NoticeListResponse { items: Notice[]; source: "db" | "seed" }
/** 관리자 쓰기 입력 — 본문은 줄을 바꾸면 문단이 나뉜다. 올린 날은 서버가 정한다(한국 날짜 · 고쳐도 그대로). */
export interface NoticeInput { tag: NoticeTag; title: string; body: string; pinned: boolean }

export const listNotices = (signal?: AbortSignal) =>
  accountRequest<NoticeListResponse>("GET", "/notices", { signal });
/** 403 토큰 불일치 · 422 입력(「중개」는 부정문만 — detail 문자열) · 429 토큰 시도 과다 · 503 공지 표 없음(「준비 중」) */
export const createNotice = (adminToken: string, body: NoticeInput) =>
  accountRequest<Notice>("POST", "/admin/notices", { adminToken, body });
export const updateNotice = (adminToken: string, id: string, body: Partial<NoticeInput>) =>
  accountRequest<Notice>("PATCH", `/admin/notices/${encodeURIComponent(id)}`, { adminToken, body });
export const deleteNotice = (adminToken: string, id: string) =>
  accountRequest<void>("DELETE", `/admin/notices/${encodeURIComponent(id)}`, { adminToken });

/* ===== Q&A 게시판(2026-12-11) — 읽기는 누구나, 질문은 로그인한 사람, 답변은 관리자 · 운영자만 ===== */

/** GET /qna — 로그인 없이 읽는다. 토큰을 실으면 「내 질문」 표시와 내 비밀글 제목이 온다(잘못된 토큰은 401 — 화면이 토큰을 지우고 다시 읽는다).
 *  `ready` false = 게시판 표(DB 마이그레이션 f2a3b4c5d6e7)가 아직 없다 — 그동안 쓰기는 503 「준비 중」. 분석 사용이 아니라 계측도 없다. */
export const listQna = (opt: { token?: string | null; page?: number; mine?: boolean; signal?: AbortSignal } = {}) => {
  const q = new URLSearchParams();
  if (opt.page && opt.page > 1) q.set("page", String(opt.page));
  if (opt.mine) q.set("mine", "true");
  const qs = q.toString();
  return accountRequest<QnaList>("GET", `/qna${qs ? `?${qs}` : ""}`, { token: opt.token ?? undefined, signal: opt.signal });
};
/** 질문 하나 — 403 남의 비밀글 · 404 없음 · 503 준비 중 */
export const getQnaQuestion = (id: string, token?: string | null, signal?: AbortSignal) =>
  accountRequest<QnaQuestion>("GET", `/qna/${encodeURIComponent(id)}`, { token: token ?? undefined, signal });
/** 질문 쓰기(로그인) — 401 로그인 끝남 · 422 입력 · 429 하루 한도 · 503 준비 중 */
export const askQna = (token: string, body: { title: string; body: string; secret: boolean }) =>
  accountRequest<QnaQuestion>("POST", "/qna", { token, body });
/** 내 질문 지우기 — 403 남의 글 · 404 없음 */
export const deleteMyQnaQuestion = (token: string, id: string) =>
  accountRequest<void>("DELETE", `/qna/${encodeURIComponent(id)}`, { token });
/** 관리자 — 전체 목록(비밀글 포함 · 답변 대기가 먼저). 403 토큰 불일치 · 429 토큰 시도 과다 */
export const listQnaAdmin = (adminToken: string, signal?: AbortSignal) =>
  accountRequest<QnaAdminList>("GET", "/admin/qna", { adminToken, signal });
/** 관리자 — 답변 달기 · 고치기. 422 「중개」는 부정문만(detail 문자열) · 404 없음 · 503 준비 중 */
export const answerQna = (adminToken: string, id: string, answer: string) =>
  accountRequest<QnaAdminQuestion>("PUT", `/admin/qna/${encodeURIComponent(id)}/answer`, { adminToken, body: { answer } });
/** 관리자 — 질문 지우기(관계없는 글 · 개인정보가 담긴 글) */
export const deleteQnaAdmin = (adminToken: string, id: string) =>
  accountRequest<void>("DELETE", `/admin/qna/${encodeURIComponent(id)}`, { adminToken });

/* ===== 2026-11 리뉴얼 새 경로 ===== */

export type VacClass = "confirmed" | "probable" | "full" | "unknown";

/** 404 를 정상 상태(null)로 받는 조회 — 서울 전용 소스·없는 산출물은 오류가 아니다. */
async function getOptional<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  const res = await analysisFetch(path, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${path} failed: ${res.status}`);
  return res.json() as Promise<T>;
}

function query(params: Record<string, string | number | boolean | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== "") q.set(k, String(v));
  const text = q.toString();
  return text ? `?${text}` : "";
}

export interface HubOutline {
  id: string;
  /** 조각마다 바깥 고리 [[lat, lng], …] — 공식 상권 경계가 아니라 실측이 닿은 범위 */
  rings: [number, number][][];
  holes: [number, number][][];
  type_code: string | null; type_name: string | null;
  /** 사람이 붙인 라벨인가. false 는 원본의 데이터 분류이거나 유형 없음(서울 밖) */
  type_is_manual: boolean;
}
export interface HubOutlines { note: string | null; hubs: HubOutline[] }
/** 상권 그림 자료 — 길 · 건물 · 공원 · 물의 면(3D 트윈과 지도가 같이 쓴다 · 2026-12-24). 부르는 곳은 `lib/sceneGeo.loadScene` 하나다. 404 = 자료 없음 */
export const getDistrictScene = (id: string, signal?: AbortSignal) =>
  getOptional<SceneFile>(`/commercial-districts/${encodeURIComponent(id)}/scene`, signal);

/** 상권 외곽선 — 사이트 범위(서울) 상권만(2026-11-10 · `lib/siteScope`) */
export const getHubOutlines = (signal?: AbortSignal) =>
  Promise.all([getOptional<HubOutlines>("/commercial-districts/outlines", signal), outsideSiteIds()])
    .then(([o, outside]) => (o && outside ? { ...o, hubs: o.hubs.filter((h) => !outside.has(h.id)) } : o));

/**
 * 광주·전주 **조사 위치** — 정식 상권도 서빙 거점도 아니다(2026-11-09 결정 · docs/decision-research-locations-layer-2026-11-09.md).
 * 일반음식점 인허가 주소에서 찾은 700m 조사 원이고 서로 겹친다. 관측값만 있고 공실률·순위·임대료가 없다.
 */
export type ResearchGroup = "gwangju" | "jeonju";
export interface ResearchLocation {
  id: string; label: string; name: string; region: string; group: ResearchGroup;
  lat: number; lng: number; radius_m: number;
  /** 700m 반경 상가정보 점포 — 이웃 조사 위치와 반경이 겹쳐 합산하지 않는다 */
  stores: number | null; buildings: number | null;
  stores_per_building: number | null; top10_building_pct: number | null; density_verdict: string | null;
  /** 점포가 확인된 지번의 대장 관측 — 공실·수용량이 아니다 */
  ledger: {
    pnus: number; pnus_with_commercial_floor: number; pnus_with_expos: number;
    commercial_expos_units: number; pnus_without_ledger: number;
  };
  top_categories: { name: string; count: number }[];
  nearest_hub: string | null; nearest_hub_m: number | null;
}
export interface ResearchLocations {
  note: string | null; source: string | null; built_at: string | null;
  counts: Record<string, number>; locations: ResearchLocation[];
}
export const getResearchLocations = (group: ResearchGroup, signal?: AbortSignal) =>
  getOptional<ResearchLocations>(`/commercial-districts/research-locations${query({ group })}`, signal);

export interface RentHistory {
  district_id: string; quarters: string[];
  /** 1층 기준 · 만원/평·월. 값이 없는 분기는 null */
  rent_per_pyeong_manwon: (number | null)[];
  rent_available: boolean;
  floor_factor: Record<string, number>;
  vacancy_mid_pct: (number | null)[]; vacancy_small_pct: (number | null)[];
  source: "rone" | "rone-shared" | string; source_name: string | null; shared_from: string | null; note: string | null;
}
export const getRentHistory = (id: string, signal?: AbortSignal) =>
  getOptional<RentHistory>(`/commercial-districts/${encodeURIComponent(id)}/rent-history`, signal);

export interface SiteSelectedScore {
  industry: string; label: string | null; score: number | null; rank_note: string | null;
  district_mean: number | null; delta_pp: number | null;
}
export interface RankedFloorUnit {
  id: string; floor_label: string | null; certainty: "confirmed" | "probable" | string | null;
  area: number | null; area_m2: number | null; purps: string | null;
}
export interface RankedSite {
  unit_id: string | null; name: string | null; lat: number | null; lng: number | null;
  area_py: number | null; floor: string | null; capacity: number | null; vacancy_rate: number | null;
  /** ⚠ 직전 업종이 아니다 — 건물 현재 대표 업종 */
  was: string | null;
  recommendations: { industry: string; score: number }[];
  matched_distance_m: number | null;
  distinct: { industry: string; score: number; district_mean: number; delta_pp: number } | null;
  selected: SiteSelectedScore | null;
  floor_units: RankedFloorUnit[];
}
export interface SiteRanking {
  district_id: string; industry: string | null; model_covered: boolean; unavailable_reason: string | null;
  sites: RankedSite[]; unit_count: number; matched_count: number; match_radius_m: number; note: string;
}
export const getSiteRanking = (id: string, industry?: string | null, signal?: AbortSignal) =>
  getOptional<SiteRanking>(`/commercial-districts/${encodeURIComponent(id)}/site-ranking${query({ industry })}`, signal);

export interface HourPoint { hour: number; value: number | null; share: number | null }
export interface HourlyProfile {
  district: string; daytype: "weekday" | "weekend"; hours: HourPoint[]; peak: HourPoint;
  source: string; unit: string; sample_days: number | null; as_of: string | null; note: string | null;
}
/** 서울 전용 — 서울 밖은 null */
export const getHourlyProfile = (district: string, daytype: "weekday" | "weekend" = "weekday", signal?: AbortSignal) =>
  getOptional<HourlyProfile>(`/heatmap/hourly-profile${query({ district, daytype })}`, signal);

export type TwinFloorStatus = "vacant_confirmed" | "vacant_probable" | "occupied" | "uncertain" | "noncom" | "unknown";
export interface TwinFloor {
  /** 지하는 음수 */
  lv: number; label: string; status: TwinFloorStatus;
  /** `placeFloors` 규칙값. vacant·uncertain 인데 status 가 uncertain 이면 규칙상 비었지만 매물 목록에 없는 층이다 */
  rule_kind: "occupied" | "uncertain" | "vacant" | "noncom" | null;
  area_m2: number | null; area_source: string | null; purps: string | null;
  /** 층 전체 월임대 추정(만원) · 평당(만원). 호가가 아니다 */
  rent_est_manwon: number | null; rent_per_pyeong: number | null;
  /** 전유부가 없는 층(일반건축물)의 전용면적 추정 — 층 바닥면적 × 상업층 전용률. 실측 아님(2026-11-08) */
  excl_est?: { m2: number; low: number; high: number; ratio: number; basis: string } | null;
  /** 층 매물 `vfu-` */
  unit_id: string | null;
  /** 전유부 호실 — area_m2 = 전용면적, pub_m2 = 그 호의 공용면적 합(Gold 재빌드 전에는 없다 · 2026-11-08) */
  units: TwinUnit[] | null;
  /** 상가정보 이 층 점포(2026-11-09) — 옛 응답에는 없다 */
  stores?: TwinStoreRef[] | null;
}
export interface TwinStoreRef { name: string; ind: string | null; ho?: string | null }
export interface TwinUnit {
  ho: string | null; area_m2: number | null; purps: string | null; pub_m2?: number | null;
  /** 같은 층 · 같은 호의 상가정보 점포(2026-11-09). store_checked=false 면 대조하지 못한 것(「없다」가 아니다) */
  store?: { name: string; ind: string | null } | null;
  store_checked?: boolean;
}
export interface TwinVacancyStat {
  basis: string; label: string; vacant: number; total: number; rate_pct: number | null; note: string;
}
/** 트윈 주변 도로 한 구간(OSM · 폭은 도로 등급 추정) — 서버 services/twin_roads.py */
export interface TwinRoad { n: string; c: string; w: number; sw: number; ow: number; line: [number, number][] }
/** 도로명주소의 도로가 건물 바로 앞인지(외곽선 → 도로 가장자리 거리 12m 이내면 ok) */
export interface TwinRoadCheck { name: string | null; gap_m: number | null; ok: boolean; found: boolean }
export interface TwinRoadsSource { by: string; license: string; license_url: string; via: string; radius_m: number }
export interface BuildingTwin {
  id: string | null; name: string | null; road_addr: string | null; lat: number; lng: number;
  ring: [number, number][];
  floors_above: number; floors_below: number; floors_conflict: boolean;
  height_m: number | null; height_source: "vworld" | "estimated";
  approval_date: string | null; built_at: string | null;
  vac_class: VacClass;
  /** 건물 현재 대표 업종(직전 업종이 아니다) */
  representative_industry: string | null;
  lot_buildings: number | null;
  sources: string[];
  floors: TwinFloor[];
  neighbors: { id: string | null; ring: [number, number][]; floors: number; height_m: number | null;
    height_source: "vworld" | "estimated" | null; vac_class: VacClass }[];
  vacancy_stats: TwinVacancyStat[];
  range: { min: number | null; max: number | null };
  history: {
    source: string; lot_buildings: number | null; items_total: number;
    items: { start: string | null; end: string | null; industry: string | null; name: string | null }[];
    summary: { total: number; closed: number; last_closed: string | null; note: string } | null;
  };
  notes: string[];
  /** 주변 실제 도로(2026-11-06). 타일을 못 받으면 [] + roads_error — 옛 응답에는 없다 */
  roads?: TwinRoad[];
  roads_source?: TwinRoadsSource | null;
  road_check?: TwinRoadCheck | null;
  roads_error?: string | null;
  /** 건축물대장 실시간 조회(2026-11-09) — 승강기 대수 · 층별개요 용도별 행. 실패하면 status 에 사유 */
  ledger_live?: TwinLedgerLive | null;
  /** 상가정보 점포 ↔ 호실 대조 요약(2026-11-09) */
  stores_live?: TwinStoresLive | null;
}
export interface TwinStoresLive {
  /** ok = 실시간 조회 · gold = 스냅샷(stores_lite) · none = 자료 없음 */
  status: "ok" | "gold" | "none" | string;
  source: string | null; live_status?: string | null; error?: string | null; as_of?: string | null;
  has_ho: boolean; n_stores: number; n_with_ho: number;
  units_total: number; units_matched: number; units_unchecked: number;
}
export interface TwinLedgerFloor {
  // code = 대장 용도코드(앞 두 자리 = 건축법 시행령 별표1 호 · 2026-11-15 추가 — 입점 점검이 읽는다)
  parts: { purps: string | null; etc: string | null; area_m2: number; code?: string | null }[];
  stair_m2: number | null; ev_m2: number | null;
}
export interface TwinLedgerLive {
  status: "ok" | "no_key" | "no_pnu" | "refused" | "error" | "backoff" | string;
  source: string; error?: string | null;
  elevators: { passenger: number; emergency: number } | null;
  fields_missing: boolean;
  title: { dong: string | null; grnd: number | null; ugrnd: number | null; height_m: number | null; tot_area_m2: number | null; strct: string | null; n_titles: number } | null;
  /** 키 = 층 번호(지하 음수) 문자열 */
  floors: Record<string, TwinLedgerFloor> | null;
}

/** 공적 조회 자료. 사용자 확인 상태나 입점 허가 판정은 포함하지 않는다. */
export interface CandidateReviewEvidence {
  building_id: string;
  unit_id: string | null;
  pnu: string;
  queried_at: string;
  source_date: string | null;
  ledger_status: string;
  ledger_note: string;
  facts: Array<{ label: string; value: string; scope: string }>;
  /** 업종 없이 조회하거나 층·대장을 후보에 잇지 못하면 missing_inputs. 업종을 보내면 입점 점검의 다섯 갈래(2026-11-15) */
  regulation_status: UseCheckStatus;
  regulation_note: string;
  sources: Array<{ name: string; url: string }>;
  permission: null;
  industry?: string | null;
  /** 입점 점검 결과 — 허가 판정이 아니다 */
  use_check?: UseCheck | null;
}
export const getCandidateReview = (buildingId: string, district: string, unitId?: string, signal?: AbortSignal, industry?: string, item?: string, useM2?: number) =>
  getOptional<CandidateReviewEvidence>(`/buildings/${encodeURIComponent(buildingId)}/candidate-review${query({ district, unit_id: unitId, industry, item, use_m2: useM2 })}`, signal);
/** 건물 지번 월별 가스 · 전기 사용량 — 건축HUB 건물에너지정보 실시간(서버 services/building_energy_live · 2026-11-09) */
export interface BuildingEnergy {
  /** ok · refused(활용신청 전 · 키 거절 등) · no_key · no_pnu(산 지번 등) · backoff · error */
  status: "ok" | "refused" | "no_key" | "no_pnu" | "backoff" | "error" | string;
  kind: "gas" | "electricity"; source: string; apply_url: string; error?: string | null;
  /** 값이 있는 달만(지번 합계) — 빠진 달은 「자료 없음」이지 0 이 아니다 */
  months: { ym: string; qty: number; n: number }[];
  /** 응답에 단위 필드가 있을 때만 */
  unit: string | null;
  /** 물은 기간 [가장 이른 달, 가장 늦은 달](YYYYMM) */
  window: [string, string] | null;
  fields: string[]; query?: "all" | "monthly";
}
export const getBuildingEnergy = (buildingId: string, kind: "gas" | "electricity" = "gas", signal?: AbortSignal) =>
  getOptional<BuildingEnergy>(`/buildings/${encodeURIComponent(buildingId)}/energy${query({ kind })}`, signal);
/** `live=false` 면 Gold 만 읽는다 — 도로 타일 · 대장 실시간 · 상가정보를 부르지 않는다(무대 3D · Page 층 목록 · 2026-12-24) */
export const getBuildingTwin = (buildingId: string, district: string, signal?: AbortSignal, live = true) =>
  getOptional<BuildingTwin>(`/buildings/${encodeURIComponent(buildingId)}/twin${query({ district, ...(live ? {} : { live: "false" }) })}`, signal);

export interface InteriorImage {
  source: "ai_generated"; image_data_url: string; model: string; note: string;
  /** 하루 생성 한도와 이 생성까지 센 뒤 남은 횟수(services/interior_quota · 2026-11-07). 옛 서버는 싣지 않는다 */
  daily_limit?: number | null; remaining_today?: number | null;
}
/** GET /ai/interior-preview/quota — 오늘(한국 시간) 남은 이미지 생성 횟수. enabled=false 면 서버에 생성이 설정되지 않았다. */
export interface InteriorQuota { enabled: boolean; limit: number; used: number; remaining: number; resets_at: string }
export const getInteriorQuota = (token: string, signal?: AbortSignal) =>
  accountRequest<InteriorQuota>("GET", "/ai/interior-preview/quota", { token, signal });
export async function generateInterior(token: string, body: {
  district: string; industry: string; style: string; strategy: "고급화" | "가성비" | "기능중심";
  area_py?: number; constraints: string; links: string[]; consent: true;
  references: { kind: "plan" | "photo"; mime: string; data: string }[];
}, timeoutMs = INTERIOR_TIMEOUT_MS): Promise<InteriorImage> {
  // 서버는 공급자를 50초에 끊고, Firebase Hosting 은 60초에 504 를 낸다 — 그보다 조금 길게 기다린다.
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await accountRequest<InteriorImage>("POST", "/ai/interior-preview", { token, body, signal: ctrl.signal });
  } catch (err) {
    if (ctrl.signal.aborted) throw new ApiError(504, null, "API /ai/interior-preview timed out");
    // 이 호출의 401 은 우리 로그인 토큰의 실패다(서버는 공급자 키 거부를 503 으로 바꾼다).
    // 만료 토큰을 남기면 다시 로그인할 때까지 같은 실패가 반복된다 — analysisFetch 와 같이 치운다.
    if (err instanceof ApiError && err.status === 401 && loadToken() === token) {
      clearToken();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

/** 인테리어 이미지 요청 시간 제한 — Hosting 60초 + 응답 여유 */
export const INTERIOR_TIMEOUT_MS = 70_000;

/** 인테리어 이미지 실패 → 사용자 문구. 서버 detail(한국어)이 있으면 함께 보인다. */
export function interiorErrorMessage(err: unknown): string {
  const status = err instanceof ApiError ? err.status : -1;
  const detail = err instanceof ApiError ? err.detail : null;
  const base: Record<number, string> = {
    0: "서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요.",
    401: "로그인이 만료되었습니다. 다시 로그인한 뒤 시도하세요.",
    403: "이미지 공급자가 이 기능 사용을 허용하지 않았습니다(공급자 권한). 운영자 확인이 필요합니다.",
    413: "첨부 이미지 용량이 너무 큽니다. 첨부를 줄이거나 더 작은 이미지로 다시 시도하세요.",
    422: "입력이나 첨부 이미지를 처리하지 못했습니다. 내용을 확인하고 다시 시도하세요.",
    429: "요청이 몰려 있습니다. 잠시 뒤 다시 시도하세요.",
    502: "이미지 공급자가 응답하지 않았습니다. 잠시 뒤 다시 시도하세요.",
    503: "지금은 이미지 생성을 쓸 수 없습니다(서버 설정 또는 공급자 상태).",
    504: "이미지 생성이 60초를 넘어 중단됐습니다. 첨부를 줄이거나 다시 시도하세요.",
  };
  // 429 는 둘이다 — 오늘 생성 한도(하루 5회 · 2026-11-07)와 공급자 혼잡. 서버 문구가 어느 쪽인지 정확히 말하므로
  // 문구가 있으면 그것을 그대로 싣는다(「요청이 몰려 있습니다」를 한도 소진에 붙이면 잠시 뒤 다시 누르게 된다).
  const head = status === 429 && detail ? detail : base[status] ?? "이미지를 생성하지 못했습니다. 잠시 뒤 다시 시도하세요.";
  // 401 은 서버 문구("인증 토큰이…")보다 할 일이 분명한 화면 문구만 보인다.
  const tail = detail && status !== 401 && detail !== head ? ` (${detail})` : "";
  return `${head}${tail} 지시문은 저장할 수 있습니다.`;
}

export interface RelationCounts { same: number; same_chain: number; similar: number; colocated: number; other: number; total: number }
export type StoreRelation = "same" | "similar" | "colocated" | "other";
export interface NearbyStore {
  name: string | null; brand: string | null; is_chain: boolean; cat: string | null; relation: StoreRelation;
  lat: number; lng: number;
  /** 지하 음수 · -99 = 지하(층 번호 없음) · null = 층 미상 */
  floor: number | null; floor_label: string | null;
  distance_m: number; same_building: boolean;
}
export interface NearbyStores {
  center: { lat: number; lng: number }; radius: number; basis: "직선"; floor_weighted: boolean;
  edge_truncated: boolean; store_as_of: string | null;
  counts: RelationCounts;
  floor_split: { basement: number; f1: number; f2: number; f3p: number; unknown: number };
  by_radius: Record<"50" | "100", RelationCounts>;
  nearest_same: { name: string | null; distance_m: number; floor: number | null } | null;
  chains: { brand: string; n: number }[];
  relative: {
    percentile: number | null; band: "여유 쪽" | "중간" | "붐비는 쪽" | null;
    /** 참고 지수 — 매출·성과로 검증된 값이 아니다 */
    index: number | null; compared_sites: number; note: string;
  };
  stores: NearbyStore[];
  relations: { same: string[]; similar: string[]; colocated: { name: string | null; lift: number | null }[] };
  notes: string[];
}
export const getNearbyStores = (id: string, params: {
  lat: number; lng: number; radius?: number; industry?: string | null; detail_key?: string | null;
  floor?: boolean; building_id?: string | null;
}, signal?: AbortSignal) =>
  getOptional<NearbyStores>(`/commercial-districts/${encodeURIComponent(id)}/nearby-stores${query(params)}`, signal);

export type TravelStatus = "ok" | "not_configured" | "no_route" | "unsupported_route" | "upstream_error" | "quota_exceeded";
export interface TravelResult {
  mode: "driving" | "transit"; provider: "kakao_mobility" | "odsay"; status: TravelStatus;
  source: "provider_estimate"; time_basis: "current_departure" | "standard_route";
  duration_seconds: number | null; distance_meters: number | null; fare_won: number | null;
  transfers: number | null; walk_seconds: number | null;
}
export interface TravelTimes { origin: TravelPoint; destination: TravelPoint; queried_at: string; results: TravelResult[] }
export async function getTravelTimes(origin: TravelPoint, destination: TravelPoint, signal?: AbortSignal): Promise<TravelTimes> {
  const res = await analysisFetch("/travel/times", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ origin, destination }), signal,
  });
  if (!res.ok) throw new Error(`소요시간 조회 실패: ${res.status}`);
  return res.json();
}
export interface AddressCandidate { address: string; point: TravelPoint; source: "kakao_local" }
export interface AddressSearch {
  status: "ok" | "no_results" | "not_configured" | "upstream_error" | "quota_exceeded";
  candidates: AddressCandidate[];
}
/** 주소 검색 — 주소가 접근 로그에 남지 않게 본문으로 보낸다. */
export async function searchTravelAddresses(queryText: string, signal?: AbortSignal): Promise<AddressSearch> {
  const res = await analysisFetch("/travel/addresses", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: queryText }), signal,
  });
  if (!res.ok) throw new Error(`주소 검색 실패: ${res.status}`);
  return res.json();
}

/** 리포트 칸 — 비는 칸은 status "unavailable" + note(사유) · data null */
export interface ReportSection<T = Record<string, unknown>> {
  status: "ok" | "unavailable"; source: string | null; as_of: string | null; note: string | null; data: T | null;
}
export interface DistrictReport {
  district_id: string; selected_industry: string | null; unit_id: string | null; building_id: string | null;
  overview: ReportSection; industry: ReportSection; population: ReportSection; sales: ReportSection;
  openclose: ReportSection; vacancy: ReportSection; rent: ReportSection; site: ReportSection;
  competition: ReportSection; posting: ReportSection; events: ReportSection;
}
export const getDistrictReport = (id: string, params: {
  industry?: string | null; unit_id?: string | null; building_id?: string | null;
} = {}, signal?: AbortSignal) =>
  getOptional<DistrictReport>(`/commercial-districts/${encodeURIComponent(id)}/report${query(params)}`, signal);


/* ===== 직거래 연결 층 (2026-11-18 · docs/decision-owner-direct-matching-2026-11-18.md) =====
 * 건물주가 직접 올린 빈 자리(소유자 확인 뒤 게시) · 문의/방문 예약 · 정액 상품.
 * ⛔ PlaceOS 는 중개하지 않는다 — 성사·중개 수수료가 없고, 문의는 당사자끼리 주고받는다.
 * 공개 열람은 analysisFetch(로그인해 있으면 토큰을 실어 내 매물이면 소유자 화면을 받는다) · 쓰기는 토큰을 인자로 받는다. */

export type DirectDealType = "lease" | "lease_popup" | "popup";
export type DirectRelation = "owner" | "agent" | "manager";
export interface DirectFlags { upper_floor: boolean; basement: boolean; long_vacancy: boolean; vacant_months: number | null; popup_ok: boolean }
export interface DirectListingCard {
  id: string; title: string; district_id: string | null; building_id: string | null; address: string;
  lat: number | null; lng: number | null; floor: number; unit_label: string; area_m2: number; use_type: string; ledger_use: string;
  deal_type: DirectDealType; deal_label: string; deposit_manwon: number; monthly_rent_manwon: number; maintenance_manwon: number;
  rent_free_months: number; min_term_months: number | null; available_from: string | null; vacant_since: string | null;
  popup_min_days: number | null; popup_max_days: number | null; popup_daily_manwon: number | null;
  preferred_industries: string[]; excluded_industries: string[]; description: string; poster_relation: string; poster_label: string;
  /** 설비(2026-11-21) — null 은 건물주가 적지 않은 것(모름). 「없음」(false)과 다르다 */
  facilities?: { exhaust_ok: boolean | null; power_kw: number | null; water_ok: boolean | null };
  /** 소유자 확인을 거친 매물인가 — 공개 응답은 늘 true(확인 전에는 공개되지 않는다) */
  verified: boolean;
  /** 상단 노출(정액 광고) 중 — 화면은 「광고」를 붙인다 */
  is_ad: boolean;
  flags: DirectFlags; published_at: string | null;
  effective_monthly_rent_manwon?: number;
  /** 창업자 업종을 주면 「이 자리의 이유」 — 점수가 아니라 문장 */
  reasons?: string[];
  /** 건물주가 올린 이 층의 실제 배치도 사진(2026-11-22) — 없으면 null · 응답에 칸이 없는 옛 서버면 undefined */
  floor_plan?: DirectFloorPlanMeta | null;
}
/** 층 배치도 사진 메타 — `url` 은 같은 출처의 이미지 주소다(v 는 바꿔 올렸을 때 캐시를 깨는 값). 사진이 실제와 같다는 보증은 아니다(`notice`). */
export interface DirectFloorPlanMeta { url: string; width: number; height: number; size_bytes: number; updated_at: string | null; notice: string }
export interface DirectTerms {
  listing_id: string; deposit_manwon: number; monthly_rent_manwon: number; maintenance_manwon: number; rent_free_months: number;
  term_months: number; term_assumed: boolean; effective_monthly_rent_manwon: number; monthly_occupancy_manwon: number;
  first_year_cash_manwon: number; rent_per_m2_thousand: number | null; rent_per_pyeong_manwon: number | null;
  rone: { rent_per_m2_thousand: number | null; quarter: string | null; ratio: number | null; note: string };
  peers: { n: number; median_rent_per_m2_thousand: number | null; band: string; note: string };
  popup: { daily_manwon: number; min_days: number | null; max_days: number | null; min_total_manwon: number | null } | null;
  notes: string[];
}
export interface DirectVerificationInfo { status: "pending" | "verified" | "rejected"; relation: string; registry_masked: string; reviewer_note: string; created_at: string }
export interface DirectOwnerListing extends DirectListingCard {
  status: string; status_label: string; missing: string[]; promoted_until: string | null; verification: DirectVerificationInfo | null;
}
export interface DirectListingDetail extends DirectListingCard {
  mine: boolean; notice: string; terms: DirectTerms; reasons: string[];
  status?: string; status_label?: string; missing?: string[]; promoted_until?: string | null; verification?: DirectVerificationInfo | null;
}
export interface DirectMeta {
  use_types: string[]; deal_types: { key: DirectDealType; label: string }[]; relations: { key: DirectRelation; label: string }[];
  ledger_uses: string[]; industries: { key: string; label: string }[]; report_reasons: string[]; long_vacancy_months: number;
  required: Record<string, string>; notice: string;
  /** 2026-11-21 — 입점 희망서 선택지 · 문의 종류 · 계약 진행 방법 */
  brief?: DirectBriefMeta;
  inquiry_kinds?: { key: string; label: string }[];
  contract_paths?: { key: DirectContractPath; label: string }[];
}
export interface DirectProduct {
  key: string; side: "owner" | "founder"; kind: "free" | "ad" | "report" | "subscription"; title: string; unit: string;
  /** null = 가격 확정 전 */
  price_krw: number | null; available: boolean; desc: string;
}
export interface DirectProducts { products: DirectProduct[]; payment: string; notice: string }
export type DirectInquiryKind = "question" | "visit" | "offer" | "popup" | "invite";
export interface DirectInquirySummary {
  id: string; role: "owner" | "founder"; kind: DirectInquiryKind; status: "open" | "scheduled" | "closed";
  listing_id: string; listing_title: string; confirmed_slot: string | null; outcome: string; last_message: string; updated_at: string;
  /** 2026-11-21 — 화면 이름 · 대화를 연 쪽(founder 문의 / owner 희망서를 보고 보낸 제안) · 마지막 조건 제안 상태 */
  kind_label?: string; initiated_by?: "founder" | "owner"; latest_offer_status?: DirectOfferStatus | null;
  /** 2026-11-30 — 창업자가 이 대화에 올린 Proposal · Plan 이 있나(건물주는 읽었나) — 내용은 싣지 않는다 */
  documents?: Partial<Record<DirectDocumentKind, { seen: boolean; updated_at: string } | null>>;
}
export type DirectDocumentKind = "proposal" | "plan";
export interface DirectDocumentRow { label: string; value: string }
export interface DirectDocumentSection { title: string; sub: string; rows: DirectDocumentRow[] }
/** 창업자가 대화에 올린 문서(입점 희망서 · 계약 뒤 사전 안내서) — 그 대화의 두 사람만 본다 */
export interface DirectDocument {
  kind: DirectDocumentKind; kind_label: string; title: string; sections: DirectDocumentSection[];
  seen: boolean; seen_at: string | null; updated_at: string;
}
export interface DirectMessageItem { id: string; mine: boolean; from: "owner" | "founder"; body: string; created_at: string }
export type DirectOfferStatus = "proposed" | "accepted" | "declined" | "withdrawn" | "superseded";
export type DirectContractPath = "direct" | "broker";
/** 창업자가 적은 조건 제안서(lease) · 팝업·단기 신청(popup) — PlaceOS 는 값을 권하지 않는다. 「받음」은 계약이 아니다 */
export interface DirectOffer {
  id: string; kind: "lease" | "popup"; status: DirectOfferStatus; status_label: string;
  rent_manwon: number | null; deposit_manwon: number | null; rent_free_months: number | null; term_months: number | null;
  start_date: string | null; popup_days: number | null; popup_daily_manwon: number | null; popup_total_manwon: number | null;
  created_at: string; decided_at: string | null;
}
export interface DirectOfferInput {
  rent_manwon?: number | null; deposit_manwon?: number | null; rent_free_months?: number | null; term_months?: number | null;
  start_date?: string | null; popup_days?: number | null; popup_daily_manwon?: number | null;
}
export interface DirectThread extends DirectInquirySummary {
  visit_slots: string[]; industry_key: string; messages: DirectMessageItem[]; notice: string;
  offers?: DirectOffer[]; listing_deal_type?: DirectDealType | null;
  contract_path?: DirectContractPath | ""; contract_path_label?: string; contract_guide?: string[];
  brokers?: { name?: string; office?: string; registration_no?: string; contact_url?: string }[]; brokers_note?: string;
  /** 건물주에게만 — 그 창업자의 희망서 ①(보이는 중일 때) · ②(창업자가 열어 줬을 때) */
  brief?: DirectBriefForOwner | null;
  /** 창업자에게만 — 내 희망서가 있나 · 이 건물주에게 ②를 열었나 */
  has_brief?: boolean; brief_disclosed?: boolean;
  /** 2026-11-30 — 창업자가 올린 Proposal · Plan(없으면 null · 표가 없는 DB 에서도 null) */
  document_bodies?: Partial<Record<DirectDocumentKind, DirectDocument | null>>;
}
export interface DirectInbox { as_owner: DirectInquirySummary[]; as_founder: DirectInquirySummary[]; notice: string }
export interface DirectTradeoff {
  monthly_rent_manwon: number; cut_pct: number; vacancy_months: number; loss_if_cut_12m_manwon: number; loss_if_vacant_manwon: number;
  cheaper: "cut" | "vacant" | "same"; note: string;
}
export interface DirectObserved { basis: string; n: number; top: { industry: string; share: number; n?: number }[]; note: string }
export interface DirectSignals {
  observed: DirectObserved | null;
  model: { top: { industry: string; score?: number }[]; caveat: string };
  demand: { window_days: number; min_n: number; rows: { industry_key: string; label: string; founders: number | null; suppressed: boolean }[]; note: string };
  preferences: { preferred: string[]; excluded: string[] };
  /** 2026-11-21 — 이 상권을 희망한 입점 희망서 묶음(n≥3 만 숫자) */
  briefs?: DirectDemand | null;
}
export interface DirectDiagnosis {
  listing_id: string; full: boolean; locked_note: string | null;
  preview: {
    flags: DirectFlags; terms: DirectTerms; tradeoff: DirectTradeoff; observed_top: { industry: string; share: number; n?: number }[];
    observed_note: string | null; forecast: { forecast_quarter?: string; direction?: string; delta?: number; caveat: string } | null;
    suggestions: string[];
    /** 2026-11-21 — 이 상권을 희망한 입점 희망서 묶음(n≥3 만 숫자) · 계정 경로라 KPI③ 계측에 섞이지 않는다 */
    brief_demand?: DirectDemand | null;
  };
  detail: {
    signals: DirectSignals;
    nearby_vacant: { radius_m: number; n: number; previous_uses: { label: string; n: number }[]; note: string } | null;
    history: { events: Record<string, unknown>[]; source: string; since_year: number | null } | null;
  } | null;
}
export interface DirectPurchase {
  id: string; product: string; title: string; target_id: string; status: "requested" | "paid" | "fulfilled" | "cancelled";
  amount_krw: number | null; created_at: string; decided_at: string | null;
}
export interface DirectPurchaseResult extends DirectPurchase { instructions: { bank_account: string | null; message: string; payment: string } }
export interface DirectListingInput {
  district_id?: string | null; building_id?: string | null; address?: string; lat?: number | null; lng?: number | null; floor?: number;
  unit_label?: string; area_m2?: number; use_type?: string; ledger_use?: string; deal_type?: DirectDealType;
  deposit_manwon?: number; monthly_rent_manwon?: number; maintenance_manwon?: number; rent_free_months?: number;
  min_term_months?: number | null; available_from?: string | null; vacant_since?: string | null;
  popup_min_days?: number | null; popup_max_days?: number | null; popup_daily_manwon?: number | null;
  preferred_industries?: string[]; excluded_industries?: string[]; description?: string;
  exhaust_ok?: boolean | null; power_kw?: number | null; water_ok?: boolean | null;
}
export interface DirectVerificationInput { relation: DirectRelation; registry_number: string; owner_name: string; delegation_note?: string }

/** 직거래 쓰기 실패 — 필수 정보 누락(422)이면 `missing` 에 빠진 칸의 키가 온다 */
export class DirectApiError extends ApiError {
  readonly missing: string[];
  constructor(status: number, detail: string | null, message: string, missing: string[] = []) {
    super(status, detail, message);
    this.name = "DirectApiError";
    this.missing = missing;
  }
}

async function directRequest<T>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, token: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(`${BASE}/direct${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new DirectApiError(0, null, `API /direct${path} unreachable`);
  }
  if (!res.ok) {
    let detail: string | null = null;
    let missing: string[] = [];
    try {
      const j = (await res.json()) as { detail?: unknown };
      if (typeof j?.detail === "string") detail = j.detail;
      else if (j?.detail && typeof j.detail === "object" && "message" in j.detail) {
        const d = j.detail as { message?: unknown; missing?: unknown };
        detail = typeof d.message === "string" ? d.message : null;
        missing = Array.isArray(d.missing) ? d.missing.filter((m): m is string => typeof m === "string") : [];
      }
    } catch { /* 본문이 JSON 이 아니면 상태 코드만으로 문구를 고른다 */ }
    throw new DirectApiError(res.status, detail, `API /direct${path} failed: ${res.status}`, missing);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const directQuery = (q: Record<string, string | number | boolean | null | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== null && v !== undefined && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

/* 공개(로그인 없이) */
export const getDirectMeta = () => getJSON<DirectMeta>("/direct/meta");
export const getDirectProducts = () => getJSON<DirectProducts>("/direct/products");
export const listDirectListings = (q: {
  district_id?: string | null; building_id?: string | null; floor_band?: "first" | "upper" | "basement" | null;
  popup?: boolean | null; long_vacancy?: boolean | null; max_rent?: number | null; industry?: string | null;
} = {}) => getJSON<{ items: DirectListingCard[]; n: number; notice: string }>(`/direct/listings${directQuery(q)}`);
export const getDirectListing = (id: string, industry?: string | null) =>
  getJSON<DirectListingDetail>(`/direct/listings/${encodeURIComponent(id)}${directQuery({ industry })}`);

/* 계정(토큰 필요) */
export const createDirectListing = (token: string, body: DirectListingInput) => directRequest<DirectOwnerListing>("POST", "/listings", token, body);
export const updateDirectListing = (token: string, id: string, body: DirectListingInput) =>
  directRequest<DirectOwnerListing>("PATCH", `/listings/${encodeURIComponent(id)}`, token, body);
export const submitDirectListing = (token: string, id: string, body: DirectVerificationInput) =>
  directRequest<DirectOwnerListing>("POST", `/listings/${encodeURIComponent(id)}/submit`, token, body);
export const setDirectListingStatus = (token: string, id: string, action: "pause" | "resume" | "close") =>
  directRequest<DirectOwnerListing>("POST", `/listings/${encodeURIComponent(id)}/status`, token, { action });
export const deleteDirectListing = (token: string, id: string) => directRequest<void>("DELETE", `/listings/${encodeURIComponent(id)}`, token);
/** 내 매물(층)의 실제 배치도 사진을 올리거나 바꾼다 — 서버가 촬영 위치·기기 정보를 떼고 저장한다. */
export const putDirectFloorPlan = (token: string, id: string, body: { mime: "image/jpeg" | "image/png"; data: string }) =>
  directRequest<DirectFloorPlanMeta>("PUT", `/listings/${encodeURIComponent(id)}/floor-plan`, token, body);
export const deleteDirectFloorPlan = (token: string, id: string) =>
  directRequest<void>("DELETE", `/listings/${encodeURIComponent(id)}/floor-plan`, token);
/** 게시 전 내 사진 미리보기 — `<img>` 는 로그인 헤더를 못 보내서 받아 와 object URL 로 만든다(호출한 쪽이 revoke 한다).
 *  `planUrl` 은 서버가 준 `floor_plan.url`(바꿔 올리면 `?v=` 가 바뀐다) — 그 주소를 캐시 없이 받는다(바꾼 직후 옛 사진이 보이지 않게 · 11-22 리뷰 반영).
 *  토큰을 실으므로 우리 API 의 배치도 주소가 아니면 부르지 않는다. */
export async function fetchMyFloorPlanUrl(token: string, planUrl: string): Promise<string | null> {
  if (!planUrl.startsWith("/api/v1/direct/listings/") || !/\/floor-plan(\?|$)/.test(planUrl)) return null;
  try {
    const res = await fetch(`${API_ORIGIN}${planUrl}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    return res.ok ? URL.createObjectURL(await res.blob()) : null;
  } catch { return null; }
}
export const myDirectListings = (token: string) => directRequest<{ items: DirectOwnerListing[]; notice: string }>("GET", "/me/listings", token);
export const getDirectDiagnosis = (token: string, id: string, q: { cut_pct?: number; vacancy_months?: number } = {}) =>
  directRequest<DirectDiagnosis>("GET", `/listings/${encodeURIComponent(id)}/diagnosis${directQuery(q)}`, token);
export const createDirectInquiry = (token: string, id: string, body: {
  kind: "question" | "visit" | "offer" | "popup"; body: string; visit_slots?: string[]; industry_key?: string; offer?: DirectOfferInput;
}) => directRequest<DirectThread>("POST", `/listings/${encodeURIComponent(id)}/inquiries`, token, body);
export const reportDirectListing = (token: string, id: string, body: { reason: string; detail?: string }) =>
  directRequest<{ ok: boolean; auto_hidden: boolean }>("POST", `/listings/${encodeURIComponent(id)}/report`, token, body);
export const getDirectInbox = (token: string) => directRequest<DirectInbox>("GET", "/inbox", token);
export const getDirectThread = (token: string, id: string) => directRequest<DirectThread>("GET", `/inquiries/${encodeURIComponent(id)}`, token);
export const sendDirectMessage = (token: string, id: string, body: string) =>
  directRequest<DirectThread>("POST", `/inquiries/${encodeURIComponent(id)}/messages`, token, { body });
export const directVisit = (token: string, id: string, body: { action: "propose" | "confirm" | "cancel"; slots?: string[]; slot?: string }) =>
  directRequest<DirectThread>("POST", `/inquiries/${encodeURIComponent(id)}/visit`, token, body);
export const directOutcome = (token: string, id: string, outcome: "contracted" | "not_contracted") =>
  directRequest<DirectThread>("POST", `/inquiries/${encodeURIComponent(id)}/outcome`, token, { outcome });
/** 창업자 → 이 대화의 건물주 문서. plan 은 「계약했어요」로 끝난 대화에만(서버가 막는다). 다시 올리면 덮어쓴다 */
export const putDirectDocument = (token: string, inquiryId: string, kind: DirectDocumentKind, doc: { title: string; sections: DirectDocumentSection[] }) =>
  directRequest<DirectDocument>("PUT", `/inquiries/${encodeURIComponent(inquiryId)}/documents/${kind}`, token, doc);
/** 건물주가 「읽었어요」 */
export const seeDirectDocument = (token: string, inquiryId: string, kind: DirectDocumentKind) =>
  directRequest<DirectDocument>("POST", `/inquiries/${encodeURIComponent(inquiryId)}/documents/${kind}/seen`, token);
export const withdrawDirectDocument = (token: string, inquiryId: string, kind: DirectDocumentKind) =>
  directRequest<void>("DELETE", `/inquiries/${encodeURIComponent(inquiryId)}/documents/${kind}`, token);
export const requestDirectPurchase = (token: string, body: { product: string; target_id: string; depositor_name: string }) =>
  directRequest<DirectPurchaseResult>("POST", "/purchases", token, body);
export const myDirectPurchases = (token: string) => directRequest<{ items: DirectPurchase[]; payment: string }>("GET", "/me/purchases", token);

/* ===== 입점 희망서 · 조건 제안서 (2026-11-21 · docs/decision-founder-brief-2026-11-21.md) =====
 * 단계별 공개: ① 공개(희망 상권에 확인 매물이 있는 건물주 · 이름·이메일 없음) · ② 동의 공개(창업자가 대화 중 직접 연 건물주) ·
 * ③ 비공개(본인 계산 — 객단가 등). ⛔ 신용 점수·등급·순위는 없다 — 「확인한 것 / 창업자가 적은 것」만 보인다. */

export type DirectFloorBand = "first" | "upper" | "basement";
export type DirectBusinessStage = "pre" | "registered" | "operating";
export interface DirectBriefMeta {
  floor_bands: { key: DirectFloorBand; label: string }[]; business_stages: { key: DirectBusinessStage; label: string }[];
  required: Record<string, string>; private_labels: Record<string, string>; ttl_days: number; max_districts: number; trust_note: string;
}
export interface DirectTrust { checked: string[]; self_declared: string[]; note: string }
/** ① 공개 칸 */
export interface DirectBriefPublic {
  id: string; code: string; industry_key: string; industry_label: string; area_min_m2: number | null; area_max_m2: number | null;
  floor_bands: DirectFloorBand[]; floor_labels: string[]; needs_exhaust: boolean; needs_water: boolean; power_kw_min: number | null;
  rent_cap_manwon: number | null; deposit_cap_manwon: number | null; desired_start: string | null;
  districts: { id: string; name: string }[]; popup_first: boolean; accept_invites: boolean; updated_at: string | null;
}
/** ② 동의 공개 칸 */
export interface DirectBriefConsent {
  summary: string; business_stage: DirectBusinessStage | ""; business_stage_label: string;
  funding_total_manwon: number | null; funding_own_manwon: number | null;
}
/** ③ 비공개 칸 — 본인에게만 */
export interface DirectBriefPrivate {
  unit_price_won: number | null; variable_cost_pct: number | null; other_fixed_manwon: number | null; open_days: number | null;
  target_daily_units: number | null;
}
export interface DirectBriefSelf extends DirectBriefPublic, DirectBriefConsent {
  desired_start_date: string | null; private: DirectBriefPrivate; status: "draft" | "active" | "paused" | "closed"; status_label: string;
  missing: string[]; visible: boolean; expired: boolean; expires_at: string | null; disclosed_n: number; trust: DirectTrust; notice: string;
  /** ② 를 열어 준 건물주 — 신원 대신 두 사람이 이야기한 매물 이름. 대화가 없어도 여기서 거둔다 */
  disclosures: { id: string; created_at: string; listings: string[]; open_threads: number }[];
}
export interface DirectBriefResponse { brief: DirectBriefSelf | null; meta: DirectBriefMeta; notice: string }
export interface DirectBriefInput {
  industry_key?: string | null; area_min_m2?: number | null; area_max_m2?: number | null; floor_bands?: DirectFloorBand[] | null;
  needs_exhaust?: boolean | null; needs_water?: boolean | null; power_kw_min?: number | null; rent_cap_manwon?: number | null;
  deposit_cap_manwon?: number | null; desired_start?: string | null; district_ids?: string[] | null; popup_first?: boolean | null;
  accept_invites?: boolean | null; summary?: string | null; business_stage?: DirectBusinessStage | "" | null;
  funding_total_manwon?: number | null; funding_own_manwon?: number | null; unit_price_won?: number | null;
  variable_cost_pct?: number | null; other_fixed_manwon?: number | null; open_days?: number | null; target_daily_units?: number | null;
}
export type DirectFitStatus = "ok" | "gap" | "unknown" | "info";
export interface DirectFitRow { key: string; label: string; status: DirectFitStatus; text: string }
export interface DirectRequiredSales {
  status: "calculated" | "needs_inputs" | "not_calculable"; missing?: string[]; labels?: string[]; note: string;
  basis?: "lease" | "popup"; daily_units?: number; monthly_revenue_manwon?: number | null; daily_revenue_manwon?: number;
  formula?: string; target_daily_units?: number; target_text?: string;
}
/** 조건표 — 점수가 아니라 조건마다 견준 표. required_sales 는 창업자 본인에게만 온다 */
export interface DirectFit {
  listing_id: string; brief_id: string; rows: DirectFitRow[]; counts: { ok: number; gap: number; unknown: number }; note: string;
  required_sales?: DirectRequiredSales;
}
export interface DirectOwnerBriefListing { listing_id: string; title: string; floor_text: string; fit: DirectFit; open_thread_id: string | null }
export interface DirectOwnerBriefItem extends DirectBriefPublic { trust: DirectTrust; my_listings: DirectOwnerBriefListing[] }
export interface DirectOwnerBriefList {
  items: DirectOwnerBriefItem[]; n: number; districts: { id: string; name: string }[]; order_note: string; trust_note: string; notice: string;
}
export interface DirectOwnerBriefDetail extends DirectOwnerBriefItem { disclosed: boolean; consent: DirectBriefConsent | null; can_invite: boolean; notice: string }
export interface DirectBriefForOwner extends DirectBriefPublic { trust: DirectTrust; disclosed: boolean; consent: DirectBriefConsent | null }
/** 묶음 수요 — n≥3 만 숫자(그 아래는 null), 3명 미만 업종은 이름도 없다 */
export interface DirectDemand {
  district_id: string; district_name: string; min_n: number; total: number | null; suppressed: boolean;
  by_industry: { industry_key: string; label: string; founders: number }[]; by_floor_band: { band: DirectFloorBand; label: string; founders: number }[];
  popup_first: number | null; rent_cap_median_manwon: number | null; deposit_cap_median_manwon: number | null; note: string; notice: string;
  /** 예산 상한 중앙값을 실었나 — 그 상권에 소유자 확인 매물이 있는 건물주 경로(공실 진단)에서만 true */
  caps_shown?: boolean;
}

/* 공개 */
export const getDirectDemand = (districtId: string) => getJSON<DirectDemand>(`/direct/demand${directQuery({ district_id: districtId })}`);

/* 계정 — 창업자 본인 */
export const getMyBrief = (token: string) => directRequest<DirectBriefResponse>("GET", "/me/brief", token);
export const saveMyBrief = (token: string, body: DirectBriefInput) => directRequest<DirectBriefResponse>("PATCH", "/me/brief", token, body);
export const setMyBriefStatus = (token: string, action: "activate" | "pause" | "close") =>
  directRequest<DirectBriefResponse>("POST", "/me/brief/status", token, { action });
export const deleteMyBrief = (token: string) => directRequest<void>("DELETE", "/me/brief", token);
export const revokeBriefDisclosure = (token: string, disclosureId: string) =>
  directRequest<DirectBriefResponse>("DELETE", `/me/brief/disclosures/${encodeURIComponent(disclosureId)}`, token);
export const getMyBriefFit = (token: string, listingId: string) =>
  directRequest<DirectFit & { notice: string }>("GET", `/me/brief/fit/${encodeURIComponent(listingId)}`, token);

/* 계정 — 건물주가 보는 희망서 */
export const listOwnerBriefs = (token: string, q: { district_id?: string | null; industry?: string | null; popup_first?: boolean | null } = {}) =>
  directRequest<DirectOwnerBriefList>("GET", `/me/owner/briefs${directQuery(q)}`, token);
export const getOwnerBrief = (token: string, id: string) =>
  directRequest<DirectOwnerBriefDetail>("GET", `/me/owner/briefs/${encodeURIComponent(id)}`, token);
export const inviteFromBrief = (token: string, briefId: string, body: { listing_id: string; body: string }) =>
  directRequest<DirectThread>("POST", `/me/owner/briefs/${encodeURIComponent(briefId)}/invite`, token, body);

/* 계정 — 대화 안의 조건 제안 · 계약 진행 방법 · 희망서 ② 공개 */
export const proposeDirectOffer = (token: string, inquiryId: string, body: { kind: "lease" | "popup"; offer: DirectOfferInput }) =>
  directRequest<DirectThread>("POST", `/inquiries/${encodeURIComponent(inquiryId)}/offers`, token, body);
export const decideDirectOffer = (token: string, inquiryId: string, offerId: string, action: "accept" | "decline" | "withdraw") =>
  directRequest<DirectThread>("POST", `/inquiries/${encodeURIComponent(inquiryId)}/offers/${encodeURIComponent(offerId)}`, token, { action });
export const setDirectContractPath = (token: string, inquiryId: string, path: DirectContractPath) =>
  directRequest<DirectThread>("POST", `/inquiries/${encodeURIComponent(inquiryId)}/contract-path`, token, { path });
export const setBriefDisclosure = (token: string, inquiryId: string, open: boolean) =>
  directRequest<DirectThread>(open ? "POST" : "DELETE", `/inquiries/${encodeURIComponent(inquiryId)}/disclose`, token);
