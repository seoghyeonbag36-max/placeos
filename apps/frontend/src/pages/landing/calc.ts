/**
 * 랜딩의 입점 비용 · 사업성 계산기 — 화면과 분리한 순수 함수(참고 시안의 식 그대로 · 2026-12-19).
 * 금액 단위는 모두 「만원」(객단가만 「원」). 세금 · 감가상각 · 대출 이자는 넣지 않은 단순 추정이다 — 화면이 그 말을 함께 적는다.
 */

export type CostInputs = {
  areaPyeong: number;
  deposit: number;
  monthlyRent: number;
  maintenance: number;
  premium: number;
  interiorPerPyeong: number;
  equipment: number;
  reserveMonths: number;
};

export type CostKind = "recoverable" | "uncertain" | "sunk";

export type CostItem = { key: string; label: string; amount: number; kind: CostKind; note: string };

export type CostResult = {
  items: CostItem[];
  total: number;
  monthlyFixed: number;
  /** 돌려받는 보증금을 뺀, 영업으로 회수해야 하는 금액 */
  investmentToRecover: number;
  rentPerPyeong: number;
};

const nonNegative = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0);

export const computeCost = (raw: CostInputs): CostResult => {
  const input = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, nonNegative(value)])) as CostInputs;
  const monthlyFixed = input.monthlyRent + input.maintenance;
  const items: CostItem[] = [
    { key: "deposit", label: "보증금", amount: input.deposit, kind: "recoverable", note: "계약이 끝나면 돌려받는 돈" },
    { key: "premium", label: "권리금", amount: input.premium, kind: "uncertain", note: "다음 임차인에게 받을 수도, 못 받을 수도 있음" },
    { key: "interior", label: "인테리어", amount: input.areaPyeong * input.interiorPerPyeong, kind: "sunk", note: `${input.areaPyeong}평 × 평당 ${input.interiorPerPyeong}만원` },
    { key: "equipment", label: "설비·집기", amount: input.equipment, kind: "sunk", note: "주방·냉난방·가구 등" },
    { key: "reserve", label: "운영 예비비", amount: monthlyFixed * input.reserveMonths, kind: "sunk", note: `월 고정비 ${input.reserveMonths}개월분` },
  ];
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  return {
    items,
    total,
    monthlyFixed,
    investmentToRecover: total - input.deposit,
    rentPerPyeong: input.areaPyeong > 0 ? input.monthlyRent / input.areaPyeong : 0,
  };
};

export type FeasibilityInputs = {
  ticketWon: number;
  dailyCustomers: number;
  daysPerMonth: number;
  costRatePct: number;
  laborPerMonth: number;
  otherPerMonth: number;
};

export type FeasibilityResult = {
  monthlyRevenue: number;
  operatingProfit: number;
  breakEvenRevenue: number;
  breakEvenDailyCustomers: number;
  /** 흑자가 아니면 null */
  paybackMonths: number | null;
  cumulative: number[];
};

export const HORIZON_MONTHS = 36;

export const computeFeasibility = (input: FeasibilityInputs, monthlyFixed: number, investmentToRecover: number): FeasibilityResult => {
  const marginRate = Math.max(0, 1 - input.costRatePct / 100);
  const monthlyRevenue = (input.ticketWon * input.dailyCustomers * input.daysPerMonth) / 10000;
  const fixedCosts = input.laborPerMonth + input.otherPerMonth + monthlyFixed;
  const operatingProfit = monthlyRevenue * marginRate - fixedCosts;
  const breakEvenRevenue = marginRate > 0 ? fixedCosts / marginRate : Number.POSITIVE_INFINITY;
  const revenuePerCustomerDay = (input.ticketWon * input.daysPerMonth) / 10000;
  const breakEvenDailyCustomers = revenuePerCustomerDay > 0 ? breakEvenRevenue / revenuePerCustomerDay : Number.POSITIVE_INFINITY;
  const paybackMonths = operatingProfit > 0 ? investmentToRecover / operatingProfit : null;
  const cumulative = Array.from({ length: HORIZON_MONTHS + 1 }, (_, month) => -investmentToRecover + operatingProfit * month);
  return { monthlyRevenue, operatingProfit, breakEvenRevenue, breakEvenDailyCustomers, paybackMonths, cumulative };
};

/** 예시 조건 셋 — 시안 값 그대로(카페 15평이 첫 화면) */
export const COST_PRESETS: ReadonlyArray<{ id: string; label: string; inputs: CostInputs }> = [
  { id: "cafe", label: "카페 15평", inputs: { areaPyeong: 15, deposit: 3000, monthlyRent: 260, maintenance: 25, premium: 4000, interiorPerPyeong: 220, equipment: 2500, reserveMonths: 6 } },
  { id: "restaurant", label: "한식당 25평", inputs: { areaPyeong: 25, deposit: 5000, monthlyRent: 380, maintenance: 40, premium: 6000, interiorPerPyeong: 180, equipment: 3500, reserveMonths: 6 } },
  { id: "salon", label: "미용실 12평", inputs: { areaPyeong: 12, deposit: 2000, monthlyRent: 170, maintenance: 18, premium: 1500, interiorPerPyeong: 200, equipment: 1800, reserveMonths: 4 } },
];

export const DEFAULT_FEASIBILITY: FeasibilityInputs = {
  ticketWon: 7500,
  dailyCustomers: 160,
  daysPerMonth: 28,
  costRatePct: 32,
  laborPerMonth: 650,
  otherPerMonth: 120,
};
