/**
 * 답이 담긴 링크(2026-12-27 · docs/decision-service-report-order-2026-12-26.md 추가 4) — `#/matched?a=1~icafe~a20.30~…~z` · `#/space/<자리>?a=…`
 *
 * - 주소의 # 뒤라 서버로 가지 않는다. 서버에 저장하는 것도 없다.
 * - **고른 답만** 담는다. 직접 적은 글(업종 · 품목 이름) · 금액 · 이름 · 연락처 · 지금 가게의 상권은 담지 않는다. 글을 담으면 남이 만든 링크가
 *   우리 화면에 아무 말이나 띄울 수 있다. 상권 · 품목의 이름은 받는 쪽이 id 로 찾는다.
 * - 옛 링크를 읽는 규칙: 맨 앞이 판 번호, 그 뒤는 조각마다 첫 글자가 이름이다. 모르는 조각은 버리고 없는 조각은 안 정한 것으로 읽는다 —
 *   새 조각을 더해도 옛 링크가 열린다. 있던 글자의 뜻을 바꿀 때만 판을 올리고, 앞 판을 읽는 길은 남긴다.
 *   끝 표시가 없으면 잘린 링크다. 일부만 읽어 보낸 사람과 다른 결과를 보이지 않는다.
 */
import type { DistrictSummary, FounderItem, IndustryOption } from "@/lib/api";
import { spotText } from "./spot";
import { emptyCosts, emptyFlow, parseSpot, parseTarget, type FlowState, type SpotAnswers, type TargetAnswers } from "./state";
import { answered } from "./target";

const VERSION = "1", END = "z";

/** 답을 링크의 `a` 로. 자리 상세만 보는 상권(`d`)을 함께 담는다 — 자리는 그 상권의 목록에서 찾는다 */
export function shareText(s: FlowState, districtId: string | null = null): string {
  const { target: t, spot } = s;
  const list = (v: string[] | null) => (v?.length ? v.join(".") : null);
  const pair = (a: number | null, b: number | null) => (a == null && b == null ? null : `${a ?? ""}.${b ?? ""}`);
  const parts: [string, string | number | null][] = [
    ["i", s.goal === "pivot" ? s.targetIndustryKey : s.industryKey], ["p", t.item === "other" ? null : t.item],
    ["a", list(t.ages)], ["g", t.gender], ["h", pair(t.open, t.close)], ["k", list(t.peaks)], ["v", t.visit],
    ["w", t.pay && pair(t.pay.min, t.pay.max)], ["o", t.itemOrder === "few" ? "few" : null],
    ["t", list(t.types)], ["c", list(t.picks.map((p) => p.id))],
    ["f", spot.floor], ["r", spot.road], ["s", spot.area], ["m", spot.rentCap], ["e", spot.elevator ? "1" : null],
    ["d", districtId],
  ];
  return [VERSION, ...parts.filter(([, v]) => v != null).map(([k, v]) => k + v), END].join("~");
}

export interface SharedAnswers { industryKey: string | null; districtId: string | null; target: TargetAnswers; spot: SpotAnswers }

/** 링크의 `a` 를 답으로. 못 읽는 판이거나 잘렸으면 null. 값은 저장된 답과 같은 검사를 거친다(state.ts) */
export function readShared(text: string): SharedAnswers | null {
  const [version, ...parts] = text.split("~");
  if (version !== VERSION || parts.pop() !== END) return null;
  const got = new Map(parts.map((p): [string, string] => [p.slice(0, 1), p.slice(1)]));
  const list = (k: string) => got.get(k)?.split(".") ?? [];
  const [open, close] = list("h").map((v) => (v ? Number(v) : null));
  const [min, max] = list("w").map((v) => (v ? Number(v) : null));
  const types = list("t").filter((v) => /^T\d+$/.test(v));
  return {
    industryKey: got.get("i") || null, districtId: got.get("d") || null,
    target: parseTarget({
      ages: list("a"), gender: got.get("g"), open, close, peaks: list("k"), item: got.get("p"), visit: got.get("v"), pay: { min, max },
      itemOrder: got.get("o"), types: types.length ? types : null, picks: list("c").map((id) => ({ id, name: id })),
    }),
    spot: parseSpot({ floor: got.get("f"), road: got.get("r"), area: got.get("s"), rentCap: Number(got.get("m")), elevator: got.has("e") }),
  };
}

/** 링크의 답으로 채운 새 흐름. 이름은 목록에서 찾고 목록에 없는 id 는 버린다. 업종(자리 링크면 상권)을 모르면 null — 같은 화면을 보일 수 없다 */
export function fromShared(a: SharedAnswers, place: "matched" | "space",
  known: { industries: IndustryOption[]; items: FounderItem[]; districts: DistrictSummary[] }): FlowState | null {
  const { industryKey } = a;
  const named = (id: string | null) => known.districts.find((d) => d.id === id);
  if (industryKey && industryKey !== "other" && !known.industries.some((i) => i.key === industryKey)) return null;
  if (place === "matched" ? !industryKey : !named(a.districtId)) return null;
  const item = known.items.find((i) => i.key === a.target.item && i.industry === industryKey);
  const s: FlowState = {
    ...emptyFlow(), goal: industryKey ? "start" : null, industryKey, customIndustry: industryKey === "other" ? "직접 적은 업종" : null,
    districtId: place === "space" ? a.districtId : null,
    target: {
      ...a.target, item: item?.key ?? null, itemLabel: item?.label ?? null, pay: item?.pay ? a.target.pay : null,
      picks: a.target.picks.flatMap(({ id }) => { const d = named(id); return d ? [{ id, name: d.name }] : []; }),
    },
    spot: a.spot,
  };
  return { ...s, link: shareText(s, s.districtId) };
}

/** 조각을 빼고 견준다 — c 고른 후보 · d 보는 상권 */
const without = (text: string, keys: string) => text.split("~").filter((p) => !keys.includes(p.slice(0, 1))).join("~");

/** 링크가 여는 화면이 이미 이 답인가 — 보낸 사람이 제 링크를 눌렀거나, 받은 답을 막 옮겼다 */
export const isSameAsLink = (s: FlowState, link: FlowState) =>
  without(shareText(s), "d") === without(link.link!, "d") && (!link.districtId || s.districtId === link.districtId);

/** 링크로 받은 뒤 답을 바꿨나 — 후보를 고르거나 상권을 옮긴 것은 답이 아니다 */
export const changedSinceLink = (s: FlowState) => !!s.link && without(shareText(s), "cd") !== without(s.link, "cd");

/** 앞서 받은 링크 그대로인가 — 비워도 잃는 것이 없다 */
export const isAsReceived = (s: FlowState) =>
  !!s.link && without(shareText(s), "d") === without(s.link, "d") && !s.premium && !s.tier && JSON.stringify(s.costs) === JSON.stringify(emptyCosts());

/** 고른 조건 한 줄 — 「20·30대, 오전 9시~오후 9시, 1층, 월 500만원까지」 */
export const conditionsText = (s: FlowState): string =>
  [...Object.values(answered(s.target)), spotText(s.spot)].filter(Boolean).join(" · ").replace(/ · /g, ", ");

/** 붙여 넣을 글 — 링크만 보내면 메신저가 답을 보여 주지 못한다(# 뒤는 서버가 읽을 수 없다). 그래서 무엇인지와 조건을 함께 담는다 */
export function shareMessage(head: (string | null)[], s: FlowState, path: string, districtId: string | null = null): string {
  const conditions = conditionsText(s);
  return [...head, conditions && `찾은 조건: ${conditions}`,
    `${window.location.origin}${window.location.pathname}#${path}?a=${shareText(s, districtId)}`].filter(Boolean).join("\n");
}
