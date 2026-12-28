/**
 * 「이 월세면 하루 몇 건을 팔아야 하나」 — 내가 아는 숫자 네 칸과 그 계산(2026-12-27 · docs/decision-service-report-order-2026-12-26.md 개선 3).
 *
 * Page 목록의 줄 · Page 7단계 · 자리 상세가 같은 네 칸을 쓴다: 한 번 적으면 어느 층을 보든 붙는다. 식은 `menuPlan.menuBep` 그대로다
 * (한 달 본전 매출 = (월세 + 기타 고정비) ÷ (1 − 재료비·수수료 비율)). 매출 추정은 쓰지 않는다.
 *
 * - **기본값을 만들지 않는다** — 네 칸이 다 차야 답한다. 「예시 숫자 넣기」는 누른 사람에게만 들어간다(업종 평균이 아니다).
 * - 적은 숫자는 이 창이 열려 있는 동안만 들고 있다. 저장하지 않고 서버 · 링크 · 입점 희망서 어디에도 싣지 않는다.
 */
import { useSyncExternalStore } from "react";
import { menuBep } from "@/lib/menuPlan";
import { countStep } from "@/lib/stepCount";

export interface Costs { price: string; variable: string; fixed: string; days: string }

const EMPTY: Costs = { price: "", variable: "", fixed: "", days: "" };
const SAMPLE: Costs = { price: "6,500", variable: "35", fixed: "300", days: "26" };

let costs = EMPTY;
/** 채웠다 · 그 뒤 저장하거나 희망서로 갔다 — 네 칸을 한 번 채울 때마다 한 번씩만 센다. 예시 숫자는 세지 않는다 */
let counted = { filled: false, kept: false };
const heard = new Set<() => void>();
const put = (next: Costs) => { costs = next; heard.forEach((tell) => tell()); };
const listen = (tell: () => void) => { heard.add(tell); return () => { heard.delete(tell); }; };

export const useCosts = (): Costs => useSyncExternalStore(listen, () => costs);

const digits = (text: string) => text.replace(/[^\d]/g, "").slice(0, 9);
/** 비율에는 소수점 하나를 받는다 — 숫자만 남기면 35.5 가 355 가 된다 */
const percent = (text: string) => text.replace(/[^\d.]/g, "").replace(/^([^.]*\.[^.]*)\..*$/, "$1").slice(0, 5);

export function typeCost(key: keyof Costs, text: string): void {
  const n = digits(text);
  put({ ...costs, [key]: key === "variable" ? percent(text) : n && Number(n).toLocaleString("ko-KR") });
  if (costsFilled(costs) && !counted.filled) { counted.filled = true; countStep("need-filled"); }
}
export const sampleCosts = (): void => put(SAMPLE);
export function clearCosts(): void { counted = { filled: false, kept: false }; put(EMPTY); }
/** 계산한 뒤 후보로 저장하거나 희망서로 갔다 */
export function keptWithCosts(): void {
  if (counted.filled && !counted.kept) { counted.kept = true; countStep("need-kept"); }
}

export const costsFilled = (c: Costs): boolean => Object.values(c).every((text) => text !== "");
const num = (text: string) => Number(text.replace(/,/g, ""));

/** 이 월세(만원)의 한 달 본전 매출(만원)과 하루 필요 판매량. 네 칸이 다 차지 않았거나 범위를 벗어나면 null */
export const needFor = (c: Costs, rentMan: number) => (costsFilled(c)
  ? menuBep({ rent: rentMan, otherFixed: num(c.fixed), avgPrice: num(c.price), costRate: num(c.variable) / 100, days: num(c.days) }) : null);
