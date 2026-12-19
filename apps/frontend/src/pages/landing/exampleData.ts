/**
 * 랜딩의 예시 데이터 — 화면을 설명하려고 만든 **합성 수치**다(실측 아님 · 2026-12-19).
 *
 * 참고 페이지(사용자가 「그대로」 옮기라고 한 시안)의 시드 기반 예시 데이터를 같은 식 그대로 옮겼다 —
 * 같은 구·업종이면 늘 같은 값이 나온다(mulberry32). 구별 기준치(GU_BASE)도 그 시안의 값이다.
 * ⚠ 이 값을 사실처럼 적지 않는다. 그리는 곳마다 「예시 데이터」를 함께 적고 그 영역에 `data-example` 을 단다 —
 *   pages/Landing.test.tsx 가 그 표시를 잠근다. 앱(지도 탐색 · 흐름)은 이 모듈을 쓰지 않는다.
 */

export type MarketStats = {
  floatingPop: number;
  popDensity: number;
  vacancyRate: number;
  totalStores: number;
  openRate: number;
  closeRate: number;
  avgOpMonths: number;
  revenueIdx: number;
  survivalRate3y: number;
  rentPer33: number;
};

export type MetricKey = keyof MarketStats;

/** 서울 25개 구 — 이름순(지도 그리는 순서 · 고르기 목록 순서). dongCount 는 시안의 행정동 수로, 예시 값을 동 단위로 나눌 때만 쓴다 */
export const SEOUL_GU: ReadonlyArray<{ code: string; name: string; dongCount: number }> = [
  { code: "11680", name: "강남구", dongCount: 21 },
  { code: "11740", name: "강동구", dongCount: 20 },
  { code: "11305", name: "강북구", dongCount: 13 },
  { code: "11500", name: "강서구", dongCount: 21 },
  { code: "11620", name: "관악구", dongCount: 15 },
  { code: "11215", name: "광진구", dongCount: 15 },
  { code: "11530", name: "구로구", dongCount: 16 },
  { code: "11545", name: "금천구", dongCount: 10 },
  { code: "11350", name: "노원구", dongCount: 19 },
  { code: "11320", name: "도봉구", dongCount: 14 },
  { code: "11230", name: "동대문구", dongCount: 14 },
  { code: "11590", name: "동작구", dongCount: 16 },
  { code: "11440", name: "마포구", dongCount: 16 },
  { code: "11410", name: "서대문구", dongCount: 14 },
  { code: "11650", name: "서초구", dongCount: 18 },
  { code: "11200", name: "성동구", dongCount: 16 },
  { code: "11290", name: "성북구", dongCount: 20 },
  { code: "11710", name: "송파구", dongCount: 26 },
  { code: "11470", name: "양천구", dongCount: 18 },
  { code: "11560", name: "영등포구", dongCount: 20 },
  { code: "11170", name: "용산구", dongCount: 16 },
  { code: "11380", name: "은평구", dongCount: 16 },
  { code: "11110", name: "종로구", dongCount: 17 },
  { code: "11140", name: "중구", dongCount: 13 },
  { code: "11260", name: "중랑구", dongCount: 16 },
];

/** 서울의 구 수(행정구역 사실) — 예시 지도의 제목·순위 문구가 쓴다 */
export const GU_COUNT = SEOUL_GU.length;

// ── 시드 기반 PRNG (mulberry32) — 같은 구/동/업종 조합은 항상 같은 값 ──
function hashSeed(str: string): number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rngFor = (...parts: string[]) => mulberry32(hashSeed(parts.join("|")));

/** 구별 기준치 — 시안의 합성 베이스라인(실측 아님) */
const GU_BASE: Record<string, MarketStats> = {
  "11680": { floatingPop: 187400, popDensity: 18500, vacancyRate: 12.4, totalStores: 22310, openRate: 3.2, closeRate: 2.1, avgOpMonths: 38, revenueIdx: 168, survivalRate3y: 54.2, rentPer33: 18.5 },
  "11740": { floatingPop: 94200, popDensity: 14200, vacancyRate: 10.8, totalStores: 10540, openRate: 2.8, closeRate: 2.4, avgOpMonths: 42, revenueIdx: 112, survivalRate3y: 56.8, rentPer33: 9.2 },
  "11305": { floatingPop: 61800, popDensity: 16100, vacancyRate: 17.3, totalStores: 7820, openRate: 2.1, closeRate: 3.1, avgOpMonths: 28, revenueIdx: 78, survivalRate3y: 44.1, rentPer33: 5.8 },
  "11500": { floatingPop: 103500, popDensity: 12400, vacancyRate: 14.2, totalStores: 13900, openRate: 3.4, closeRate: 2.7, avgOpMonths: 35, revenueIdx: 101, survivalRate3y: 51.3, rentPer33: 8.1 },
  "11620": { floatingPop: 98700, popDensity: 24300, vacancyRate: 15.8, totalStores: 11200, openRate: 3.8, closeRate: 3.2, avgOpMonths: 30, revenueIdx: 89, survivalRate3y: 47.9, rentPer33: 7.4 },
  "11215": { floatingPop: 78900, popDensity: 19800, vacancyRate: 11.5, totalStores: 9640, openRate: 3.1, closeRate: 2.3, avgOpMonths: 36, revenueIdx: 107, survivalRate3y: 53.6, rentPer33: 9.8 },
  "11530": { floatingPop: 82100, popDensity: 17200, vacancyRate: 16.1, totalStores: 9880, openRate: 2.9, closeRate: 2.9, avgOpMonths: 33, revenueIdx: 88, survivalRate3y: 48.4, rentPer33: 6.9 },
  "11545": { floatingPop: 54300, popDensity: 21600, vacancyRate: 13.9, totalStores: 6120, openRate: 4.1, closeRate: 2.6, avgOpMonths: 27, revenueIdx: 95, survivalRate3y: 49.2, rentPer33: 7.2 },
  "11350": { floatingPop: 112300, popDensity: 20100, vacancyRate: 13.7, totalStores: 14500, openRate: 2.6, closeRate: 2.8, avgOpMonths: 40, revenueIdx: 93, survivalRate3y: 50.1, rentPer33: 7.6 },
  "11320": { floatingPop: 69400, popDensity: 22300, vacancyRate: 15.2, totalStores: 8200, openRate: 2.4, closeRate: 3.0, avgOpMonths: 37, revenueIdx: 81, survivalRate3y: 46.3, rentPer33: 5.9 },
  "11230": { floatingPop: 88600, popDensity: 25900, vacancyRate: 14.6, totalStores: 10900, openRate: 3.3, closeRate: 2.8, avgOpMonths: 34, revenueIdx: 98, survivalRate3y: 50.7, rentPer33: 8.8 },
  "11590": { floatingPop: 91200, popDensity: 23400, vacancyRate: 13.1, totalStores: 10100, openRate: 3.0, closeRate: 2.5, avgOpMonths: 39, revenueIdx: 104, survivalRate3y: 52.4, rentPer33: 8.3 },
  "11440": { floatingPop: 142800, popDensity: 22100, vacancyRate: 11.9, totalStores: 17400, openRate: 4.2, closeRate: 2.2, avgOpMonths: 32, revenueIdx: 139, survivalRate3y: 55.1, rentPer33: 13.6 },
  "11410": { floatingPop: 79300, popDensity: 18800, vacancyRate: 14.8, totalStores: 9300, openRate: 2.7, closeRate: 2.9, avgOpMonths: 36, revenueIdx: 92, survivalRate3y: 49.8, rentPer33: 8.1 },
  "11650": { floatingPop: 158700, popDensity: 15600, vacancyRate: 10.3, totalStores: 19800, openRate: 3.5, closeRate: 1.9, avgOpMonths: 43, revenueIdx: 155, survivalRate3y: 57.3, rentPer33: 16.2 },
  "11200": { floatingPop: 104600, popDensity: 20700, vacancyRate: 11.7, totalStores: 12300, openRate: 3.8, closeRate: 2.0, avgOpMonths: 38, revenueIdx: 128, survivalRate3y: 54.8, rentPer33: 11.4 },
  "11290": { floatingPop: 86400, popDensity: 19300, vacancyRate: 13.4, totalStores: 10200, openRate: 2.8, closeRate: 2.7, avgOpMonths: 37, revenueIdx: 91, survivalRate3y: 50.3, rentPer33: 7.8 },
  "11710": { floatingPop: 163200, popDensity: 21800, vacancyRate: 11.2, totalStores: 20100, openRate: 3.6, closeRate: 2.0, avgOpMonths: 41, revenueIdx: 147, survivalRate3y: 55.9, rentPer33: 14.8 },
  "11470": { floatingPop: 97800, popDensity: 18400, vacancyRate: 12.8, totalStores: 11700, openRate: 2.9, closeRate: 2.4, avgOpMonths: 40, revenueIdx: 106, survivalRate3y: 52.1, rentPer33: 9.4 },
  "11560": { floatingPop: 134500, popDensity: 17900, vacancyRate: 13.5, totalStores: 16200, openRate: 3.7, closeRate: 2.3, avgOpMonths: 36, revenueIdx: 131, survivalRate3y: 53.4, rentPer33: 12.1 },
  "11170": { floatingPop: 118900, popDensity: 13200, vacancyRate: 12.0, totalStores: 13800, openRate: 4.0, closeRate: 2.1, avgOpMonths: 37, revenueIdx: 143, survivalRate3y: 55.6, rentPer33: 13.9 },
  "11380": { floatingPop: 88100, popDensity: 15700, vacancyRate: 14.5, totalStores: 10400, openRate: 2.7, closeRate: 2.8, avgOpMonths: 36, revenueIdx: 87, survivalRate3y: 48.7, rentPer33: 6.7 },
  "11110": { floatingPop: 128400, popDensity: 10800, vacancyRate: 13.8, totalStores: 14900, openRate: 3.1, closeRate: 2.6, avgOpMonths: 44, revenueIdx: 125, survivalRate3y: 52.9, rentPer33: 12.8 },
  "11140": { floatingPop: 212000, popDensity: 11200, vacancyRate: 14.1, totalStores: 16700, openRate: 3.3, closeRate: 2.5, avgOpMonths: 45, revenueIdx: 162, survivalRate3y: 53.7, rentPer33: 17.2 },
  "11260": { floatingPop: 73600, popDensity: 21400, vacancyRate: 15.9, totalStores: 8700, openRate: 2.5, closeRate: 3.1, avgOpMonths: 33, revenueIdx: 82, survivalRate3y: 46.8, rentPer33: 6.2 },
};

const DEFAULT_BASE: MarketStats = {
  floatingPop: 100000, popDensity: 18000, vacancyRate: 14.0, totalStores: 12000,
  openRate: 3.0, closeRate: 2.5, avgOpMonths: 36, revenueIdx: 100, survivalRate3y: 51.0, rentPer33: 9.0,
};

/** 업종별 보정 계수 — 시안 값 중 이 페이지가 쓰는 업종만(ALL · 음식점 · 카페 · 미용 · 편의점 · 의료) */
const INDUSTRY_FACTOR: Record<string, Partial<Record<MetricKey, number>>> = {
  ALL: {},
  F45: { closeRate: 1.35, openRate: 1.15, rentPer33: 1.05, survivalRate3y: 0.92, avgOpMonths: 0.85 },
  I56: { openRate: 1.4, closeRate: 1.1, rentPer33: 0.95 },
  S96: { rentPer33: 0.9, survivalRate3y: 1.05, avgOpMonths: 1.1 },
  G4711: { closeRate: 0.7, survivalRate3y: 1.3, avgOpMonths: 1.4 },
  Q86: { closeRate: 0.5, survivalRate3y: 1.45, avgOpMonths: 1.6, revenueIdx: 1.1 },
};

const RATE_LIKE: ReadonlySet<MetricKey> = new Set<MetricKey>(["vacancyRate", "openRate", "closeRate", "survivalRate3y", "revenueIdx", "avgOpMonths", "rentPer33", "popDensity"]);

const dongCountOf = (guCode: string): number => SEOUL_GU.find((g) => g.code === guCode)?.dongCount ?? 5;

/** 구 → 동 단위로 나눈다: 누적형 지표는 동 수로 나누고, 모든 지표에 ±15% 를 시드로 준다(시안 식 그대로) */
function scaleToDong(value: number, guCode: string, dongCode: string, key: MetricKey): number {
  const variance = 0.85 + rngFor(guCode, dongCode, key)() * 0.3;
  return RATE_LIKE.has(key) ? value * variance : (value / dongCountOf(guCode)) * variance;
}

export function getMarketStats(guCode: string, dongCode: string, industryCode: string): MarketStats {
  const base = GU_BASE[guCode] ?? DEFAULT_BASE;
  const factor = INDUSTRY_FACTOR[industryCode] ?? {};
  const result = {} as MarketStats;
  for (const key of Object.keys(base) as MetricKey[]) {
    result[key] = scaleToDong(base[key], guCode, dongCode, key) * (factor[key] ?? 1);
  }
  return result;
}

export type TrendPoint = { quarter: string; value: number; predicted: boolean };

const quarterLabel = (d: Date): string => `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;

/** 분기별 12분기 시계열 + 다음 분기 예측 한 점. 마지막 관측치는 getMarketStats() 값과 같다.
 *  시안은 「+1개월 예측」이었다 — PlaceOS 의 공실 예측은 분기 단위라(PlatformConsole · predictVacancy) 다음 분기로 옮겼다. 값의 식은 그대로다. */
export function getMetricTrend(guCode: string, dongCode: string, industryCode: string, metric: MetricKey, quarters = 12): TrendPoint[] {
  const current = getMarketStats(guCode, dongCode, industryCode)[metric];
  const rng = rngFor(guCode, dongCode, industryCode, metric, "trend");
  const driftDirection = rng() > 0.5 ? 1 : -1;
  const driftPct = (rng() * 0.18 + 0.04) * driftDirection;
  const seasonAmp = current * (0.03 + rng() * 0.05);
  const noiseAmp = current * 0.015;

  const now = new Date();
  const start = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
  const points: TrendPoint[] = [];
  for (let i = quarters - 1; i >= 0; i--) {
    const d = new Date(start.getFullYear(), start.getMonth() - i * 3, 1);
    const progress = (quarters - 1 - i) / (quarters - 1);
    const trendBase = current * (1 - driftPct * (1 - progress));
    const seasonal = Math.sin((quarters - 1 - i) / 2) * seasonAmp;
    const noise = (rng() - 0.5) * 2 * noiseAmp;
    points.push({ quarter: quarterLabel(d), value: Math.round((trendBase + seasonal + noise) * 100) / 100, predicted: false });
  }
  points[points.length - 1] = { ...points[points.length - 1], value: Math.round(current * 100) / 100 };
  const next = new Date(start.getFullYear(), start.getMonth() + 3, 1);
  points.push({ quarter: quarterLabel(next), value: Math.round((current + current * (driftPct / quarters) * 0.7) * 100) / 100, predicted: true });
  return points;
}

/** 최근 두 관측 분기를 견줘 상승 · 하락 · 유지 */
export function getMetricQoQTrend(guCode: string, dongCode: string, industryCode: string, metric: MetricKey): "up" | "down" | "neutral" {
  const observed = getMetricTrend(guCode, dongCode, industryCode, metric).filter((p) => !p.predicted);
  const last = observed[observed.length - 1].value;
  const prev = observed[observed.length - 2].value;
  if (prev === 0) return "neutral";
  const change = (last - prev) / Math.abs(prev);
  if (Math.abs(change) < 0.005) return "neutral";
  return change > 0 ? "up" : "down";
}

/** 구 단위 지표 — 시안과 같이 동 코드 없이(빈 문자열) 부른다 */
export const guStats = (guCode: string): MarketStats => getMarketStats(guCode, "", "ALL");

export const metricByGu = (key: MetricKey): Record<string, number> =>
  Object.fromEntries(SEOUL_GU.map((gu) => [gu.code, guStats(gu.code)[key]]));

export const rankOf = (key: MetricKey, guCode: string, lowerIsBetter = false): number => {
  const values = SEOUL_GU.map((gu) => ({ code: gu.code, value: guStats(gu.code)[key] }));
  values.sort((a, b) => (lowerIsBetter ? a.value - b.value : b.value - a.value));
  return values.findIndex((item) => item.code === guCode) + 1;
};

export const guName = (code: string): string => SEOUL_GU.find((gu) => gu.code === code)?.name ?? "";
