/**
 * 창업자 경로(2026-12-22)의 답 — 화면에 쓰는 말과 서버에 보내는 모양.
 * 손님 · 시간 · 파는 것 · 가격대 → 상권 종류(T1~T10) → 맞춤 상권 → docs/decision-founder-path-2026-12-22.md
 */
import type { AgeBand, DistrictMatch, DistrictMatchBody, MatchCondition, MatchDistrict, TimeBand, Visit } from "@/lib/api";
import type { TargetAnswers } from "./state";

export const AGE_OPTIONS: { value: AgeBand; title: string }[] = [
  { value: "10", title: "10대" }, { value: "20", title: "20대" }, { value: "30", title: "30대" },
  { value: "40", title: "40대" }, { value: "50", title: "50대" }, { value: "60", title: "60대 이상" },
];

/** 서울시 상권분석 추정매출의 여섯 시간대 — 이보다 잘게는 자료가 없다 */
export const BANDS: { value: TimeBand; from: number; to: number; title: string }[] = [
  { value: "00_06", from: 0, to: 6, title: "새벽" }, { value: "06_11", from: 6, to: 11, title: "아침" },
  { value: "11_14", from: 11, to: 14, title: "점심" }, { value: "14_17", from: 14, to: 17, title: "오후" },
  { value: "17_21", from: 17, to: 21, title: "저녁" }, { value: "21_24", from: 21, to: 24, title: "밤" },
];

export const VISIT_TITLE: Record<Visit, string> = { passing: "지나가다 들러요", destination: "일부러 찾아와요" };

/** 파는 것을 묻는 말 — 분야마다 다르다. 첫 화면(`#/start`)과 질문 화면(`#/product`)이 같이 쓴다 */
export const ITEM_Q: Record<string, string> = {
  beauty: "어떤 서비스를 하세요?", clinic: "어떤 진료를 보세요?", education: "무엇을 가르치세요?",
  fitness: "어떤 운동 · 여가 공간인가요?", lodging: "어떤 숙소인가요?", culture: "어떤 공간 · 가게인가요?",
};

/** 0 → 「밤 12시」 · 11 → 「오전 11시」 · 22 → 「오후 10시」 */
export function hourText(h: number): string {
  if (h === 0) return "밤 12시";
  if (h === 12) return "낮 12시";
  return h < 6 ? `새벽 ${h}시` : h < 12 ? `오전 ${h}시` : `오후 ${h - 12}시`;
}

/** 닫는 시각의 선택지 — 여는 시각 다음 시간부터 24시간 뒤(같은 시각 = 24시간 영업)까지 */
export const closeOptions = (open: number): { value: number; title: string }[] =>
  Array.from({ length: 24 }, (_, i) => {
    const at = open + 1 + i;
    const h = at % 24;
    return { value: h, title: h === open ? "24시간 영업" : `${at > 24 ? "다음 날 " : ""}${hourText(h)}` };
  });

/** 그 시간대에 문을 열고 있나 — 시각을 다 고르지 않았으면 전부 열려 있는 것으로 본다 */
export function isOpenIn(open: number | null, close: number | null, band: { from: number; to: number }): boolean {
  if (open == null || close == null || open === close) return true;
  const spans = open < close ? [[open, close]] : [[open, 24], [0, close]];
  return spans.some(([a, b]) => Math.min(b, band.to) > Math.max(a, band.from));
}

export const matchBody = (t: TargetAnswers): DistrictMatchBody => ({
  ages: t.ages, gender: t.gender, open_hour: t.open, close_hour: t.close, peaks: t.peaks,
  item: t.item === "other" ? null : t.item, visit: t.visit, item_order: t.itemOrder,
  // 고르지 않은 가격대는 칸째 뺀다 — 서버는 모르는 칸을 거절하므로, 배포 중 옛 서버가 섞이면 null 만 실어도 422 다
  ...(t.pay && { pay_min: t.pay.min, pay_max: t.pay.max }),
});

/** 맞춤 상권의 목록 — 상권 종류를 골랐으면 그 종류만. 지도 · Platform 첫 단계의 번호도 이 목록의 자리다 */
export const inOrder = (m: DistrictMatch, types: string[] | null): MatchDistrict[] =>
  (types?.length ? m.districts.filter((d) => types.includes(d.type_code)) : m.districts);

const won = (n: number) => Math.round(n).toLocaleString("ko-KR");
/** 「6,500원 미만」 · 「6,500~8,000원」 · 「9,500원 이상」 */
export const payText = ({ min, max }: NonNullable<TargetAnswers["pay"]>): string =>
  min == null ? `${won(max!)}원 미만` : max == null ? `${won(min)}원 이상` : `${won(min)}~${won(max)}원`;

/** 답한 것만 말로 — 안 정한 것은 빈 글자다(맞춤 상권의 칩은 그 자리에 「+ 손님」을 둔다) */
export function answered(t: TargetAnswers): { who: string; when: string; visit: string; pay: string } {
  const young = t.ages.filter((a) => a !== "60");
  const ages = t.ages.length === AGE_OPTIONS.length ? "모든 나이"
    : [young.length ? `${young.join("·")}대` : "", t.ages.includes("60") ? "60대 이상" : ""].filter(Boolean).join("·");
  const gender = t.gender === "female" ? "여성" : t.gender === "male" ? "남성" : "";
  const hours = t.open == null || t.close == null ? ""
    : t.open === t.close ? "24시간" : `${hourText(t.open)}~${hourText(t.close)}`;
  const busy = BANDS.filter((b) => t.peaks.includes(b.value)).map((b) => b.title).join("·");
  return {
    who: [ages, gender].filter(Boolean).join(" · "), when: [hours, busy && `${busy}에 바빠요`].filter(Boolean).join(" · "),
    visit: t.visit ? VISIT_TITLE[t.visit] : "", pay: t.pay ? `한 번에 ${payText(t.pay)}` : "",
  };
}

/** 고른 답 한 줄씩 — 상권 종류 화면이 보여 주고, 누르면 그 질문으로 돌아간다 */
export function answerTexts(t: TargetAnswers): { who: string; when: string; what: string; pay: string } {
  const a = answered(t);
  return {
    who: a.who || "손님은 안 정했어요", when: a.when || "시간은 안 정했어요",
    what: [t.itemLabel, a.visit].filter(Boolean).join(" · ") || "파는 것은 안 정했어요", pay: a.pay || "가격대는 안 정했어요",
  };
}

/** 35.49 → 「35.5%」 · 1.27 → 「1.3배」 · 7900 → 「7,900원」. 평균이 1% 도 안 되는 비중은 한 자리 더 보인다(0.32% 와 0.36% 가 같아 보이지 않게) */
export function fitText(c: MatchCondition, value: number): string {
  if (c.unit === "won") return `${won(value)}원`;
  const digits = c.unit === "pct" && c.mean < 1 ? 2 : 1;
  return `${value.toFixed(digits)}${c.unit === "pct" ? "%" : "배"}`;
}

/** 서울 평균보다 고른 쪽에 가까운가 — 가격대는 고른 범위에 드나 */
export function isNear(c: MatchCondition, value: number): boolean {
  if (c.band) return value >= (c.band[0] ?? 0) && value < (c.band[1] ?? Infinity);
  return c.want === "low" ? value < c.mean : value > c.mean;
}

/** 상권의 등수 한 마디. 고른 가격대에 든 상권은 모두 1등이라 등수 대신 그렇게 말한다 */
export function rankText(c: MatchCondition, value: number, rank: number, n: number): string {
  if (c.band && isNear(c, value)) return "고른 가격대 안";
  return `${n}곳 중 ${{ high: "", low: "낮은 순 ", near: "가까운 순 " }[c.want]}${rank}번째`;
}

/** 종류를 견줄 때의 조건. 가격대는 금액 평균이 아니라 고른 가격대에 든 상권의 비율로 본다(까닭은 services/district_match) */
export const typeCondition = (c: MatchCondition): MatchCondition =>
  (c.near_pct == null ? c : { ...c, label: "고른 가격대인 상권", unit: "pct", want: "high", mean: c.near_pct, band: null });
