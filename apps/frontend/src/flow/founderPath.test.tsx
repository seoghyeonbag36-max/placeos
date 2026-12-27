/**
 * 창업자 경로(2026-12-22 사용자 지시) — 분야 → 손님 · 시간 · 파는 것 · 가격대(12-23) → 상권 종류(T1~T10) → 찾는 자리(12-24) → 맞춤 상권 → PPPP 지도 탐색.
 * 상권 이름 · 숫자는 테스트 전용 합성값이다. 순서 계산은 서버 몫이라 apps/backend/tests/test_district_match.py 가 본다.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DistrictMatch, DistrictMatchBody, FounderItems, FounderPay, FounderSpots, MatchCondition, SpotDistrict } from "@/lib/api";
import { installFetchStub, type ApiCall, type FetchStub, type Route } from "@/test/fetchStub";
import { district } from "@/test/fixtures";
import { installNaverStub, removeNaverStub } from "@/test/naverStub";
import FlowApp from "./FlowApp";
import { clearFlow, emptySpot, emptyTarget, FLOW_KEY, loadFlow, setStartupDistrict, type SpotAnswers, type TargetAnswers } from "./state";
import { answerTexts, closeOptions, fitText, isOpenIn, matchBody, payText } from "./target";

/** 지도는 켠 테스트에서만 뜬다(맞춤 상권 지도) */
const sdk = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/naverMap", () => ({ loadNaverMaps: () => (sdk.on ? Promise.resolve() : Promise.reject(new Error("테스트에는 지도가 없다"))), describeNaverMapError: String }));

const INDUSTRIES = [
  { key: "cafe", label: "카페·디저트", input: "카페", model_label: "카페", fit_unavailable_reason: null },
  { key: "bar", label: "술집", input: "주점", model_label: null, fit_unavailable_reason: "추천 모델이 다루지 않는 업종" },
];
const pay = (industry: string, share: number | null, edges: number[], hubs: number[]): FounderPay => ({
  industry, share, n: hubs.reduce((a, b) => a + b), bands: hubs.map((h, i) => ({ min: edges[i - 1] ?? null, max: edges[i] ?? null, hubs: h })),
});
const ITEMS: FounderItems = {
  n: 81, as_of: ["2026-06"], note: "", source: "",
  items: [
    { key: "cafe-coffee", industry: "cafe", label: "커피·음료", hint: "카페 · 테이크아웃", stores: 5120, floor_known: 4000, first_floor_share: 0.78, big_road_share: 0.34, visit: "passing", ranked: true,
      pay: pay("커피·음료", null, [6500, 8000, 9500], [16, 24, 22, 19]) },
    { key: "cafe-bakery", industry: "cafe", label: "빵·베이커리", hint: "", stores: 900, floor_known: 600, first_floor_share: 0.61, visit: "destination", ranked: true,
      pay: pay("제과점", 66, [9500, 10500, 12000], [18, 17, 23, 19]) },
    { key: "cafe-icecream", industry: "cafe", label: "아이스크림·빙수", hint: "", stores: 201, floor_known: 150, first_floor_share: 0.9, visit: "passing", ranked: false, pay: null },
    { key: "bar-pub", industry: "bar", label: "호프·맥주", hint: "", stores: 2400, floor_known: 2000, first_floor_share: 0.5, visit: "destination", ranked: true, pay: null },
  ],
};
/** 종류마다 상권 둘(T5 만 넷) — 이름 뒤 숫자가 그 종류 안 순서다 */
const TYPE_ORDER = ["T6", "T5", "T9", "T7", "T10", "T1", "T2", "T3", "T4", "T8"];
const PLACES = TYPE_ORDER.flatMap((code) => Array.from({ length: code === "T5" ? 4 : 2 }, (_, i) => ({ id: `${code.toLowerCase()}-${i + 1}`, name: `${code} 상권${i + 1}`, code })));

function matchReply(body: DistrictMatchBody): DistrictMatch {
  const conditions: MatchCondition[] = [];
  const add = (key: string, label: string, over: Partial<MatchCondition> = {}) =>
    conditions.push({ key, label, unit: "pct", want: "high", mean: 20, splits_types: true, band: null, near_pct: null, ...over });
  if (body.ages.length) add("age", `${body.ages.join("·")}대 유동인구`);
  if (body.gender) add("gender", "여성 유동인구", { splits_types: false });
  if (body.open_hour != null && body.close_hour != null) add("hours", "여는 시간 추정매출");
  if (body.peaks.length) add("peak", "17~21시 추정매출");
  if (body.item && body.item !== "cafe-icecream") add("item", "커피·음료 가게 비중", { want: body.item_order === "few" ? "low" : "high" });
  if (body.pay_min != null || body.pay_max != null) add("pay", "커피·음료 건당 결제액", { unit: "won", want: "near", mean: 8100, band: [body.pay_min ?? null, body.pay_max ?? null], near_pct: 29.63 });
  if (body.visit === "passing") add("density", "면적당 유동인구", { unit: "ratio", mean: 1 });
  const codes = conditions.some((c) => c.splits_types) ? TYPE_ORDER : [...TYPE_ORDER].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  // 가격대는 종류에서는 고른 범위에 든 상권의 비율, 상권에서는 금액이다(7,500원부터 100원씩)
  const values = (rank: number, won: boolean) => Object.fromEntries(conditions.map((c) =>
    [c.key, c.unit === "ratio" ? 2 - rank / 11 : c.unit === "won" ? (won ? 7500 + 100 * rank : 50 - 5 * rank) : 31 - rank]));
  return {
    n: 81, conditions, note: "조건마다 닮은 순서", source: "자료 출처",
    types: codes.map((code, i) => ({ code, name: `${code} 종류`, values: values(i, false), district_ids: PLACES.filter((p) => p.code === code).map((p) => p.id) })),
    districts: PLACES.map((p, i) => ({
      id: p.id, name: p.name, gu: "성동구", type_code: p.code, type_name: `${p.code} 종류`, type_is_manual: i % 2 === 0,
      values: values(i, true), ranks: Object.fromEntries(conditions.map((c) => [c.key, i + 1])),
      item_stores: body.item ? 100 - i : null, rent_1f_per_pyeong: i === 1 ? null : 21.5, rent_shared: i === 0,
    })),
  };
}

/** 상권마다 묶은 빈 층 — 월세는 1층 ㎡당 3만원(15평이면 월 약 149만원)이다. 상권마다 다르게 두고, 나머지 상권은 2층뿐이다 */
const PY = 3.3058;
const RENT = [15, 30, 20, 18, 17];
const SPOTS: Record<string, SpotDistrict> = {
  "t6-1": { rent: RENT, floors: [[1, true, true, true, [15 * PY]], [1, true, true, false, [16 * PY]], [1, true, null, true, [60 * PY]]] },
  "t6-2": { rent: RENT, floors: [[1, true, true, true, [60 * PY]]] },
  "t5-1": { rent: RENT, floors: [[1, false, true, true, [15 * PY]]] },
  "t5-2": { rent: null, floors: [[1, true, true, true, [15 * PY]]] },
};
const spotReply: FounderSpots = { districts: Object.fromEntries(PLACES.map((p) => [p.id, SPOTS[p.id] ?? { rent: RENT, floors: [[2, true, true, true, [15 * PY]]] }])) };

function stub(extra: Route[] = []): FetchStub {
  return installFetchStub([
    ...extra,
    { match: /\/ai\/industries$/, body: { industries: INDUSTRIES } },
    { match: /\/founder\/items$/, body: ITEMS },
    { match: /\/founder\/spots(\?|$)/, body: spotReply },
    { match: /\/founder\/district-match$/, body: (_m: RegExpExecArray, call: ApiCall) => matchReply(call.body as DistrictMatchBody) },
    { match: /\/commercial-districts$/, body: [] },
  ]);
}

const h1 = () => screen.getByRole("heading", { level: 1 });
const title = (name: string) => screen.findByRole("heading", { level: 1, name });
const cta = () => document.querySelector<HTMLButtonElement>(".fl-cta .fl-btn-strong")!;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const check = (name: string) => screen.getByRole("checkbox", { name });
const answer = (question: string, name: string) => within(screen.getByRole("radiogroup", { name: question })).getByRole("radio", { name });
const checked = (el: HTMLElement) => el.getAttribute("aria-checked") === "true";
const checkedNames = (list: string) => within(screen.getByRole("list", { name: list })).getAllByRole("checkbox").filter(checked).map((el) => el.querySelector(".fl-row-title")!.textContent);
const saved = () => loadFlow();
const lastBody = (api: FetchStub) => api.matching(/\/founder\/district-match$/).slice(-1)[0].body as DistrictMatchBody;

/** 분야까지 고른 창업자가 그 화면을 연다 */
function openAt(path: string, target: Partial<TargetAnswers> = {}, over: Record<string, unknown> = {}) {
  window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", target: { ...emptyTarget(), ...target }, ...over }));
  window.history.replaceState(null, "", `/#${path}`);
  return render(<FlowApp token={null} />);
}
const ANSWERED: Partial<TargetAnswers> = { ages: ["20"], item: "cafe-coffee", itemLabel: "커피·음료", visit: "passing" };

afterEach(() => { window.sessionStorage.clear(); });

describe("창업자 경로 — 끝에서 끝까지", { timeout: 30000 }, () => {
  it("분야 → 손님 → 시간 → 파는 것 → 가격대 → 상권 종류 → 찾는 자리 → 맞춤 상권 → Platform. 로그인을 묻지 않고, 답한 것만 서버에 보낸다", async () => {
    const api = stub();
    window.history.replaceState(null, "", "/#/start");
    render(<FlowApp token={null} />);
    await title("어떤 분야로 창업하세요?");
    fireEvent.click(await screen.findByRole("radio", { name: /카페·디저트/ }));
    fireEvent.click(button("다음 질문도 답하기"));

    await title("어떤 손님이 오면 좋겠어요?");
    fireEvent.click(check("20대"));
    fireEvent.click(check("30대"));
    fireEvent.click(screen.getByRole("radio", { name: "여성" }));
    fireEvent.click(cta());

    await title("언제 문을 열고, 언제 가장 바쁠까요?");
    fireEvent.change(screen.getByRole("combobox", { name: "여는 시각" }), { target: { value: "11" } });
    fireEvent.change(screen.getByRole("combobox", { name: "닫는 시각" }), { target: { value: "22" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /저녁/ }));
    fireEvent.click(cta());

    await title("무엇을 파세요?");
    expect(cta().disabled).toBe(true);
    expect(cta().textContent).toBe("하나를 골라 주세요");
    fireEvent.click(await screen.findByRole("radio", { name: /커피·음료/ }));
    // 1층에 몰린 품목이라 「지나가다 들러요」가 골라져 있고, 근거(가게 수 · 1층 비중)를 같이 말한다
    expect(checked(screen.getByRole("radio", { name: /지나가다 들러요/ }))).toBe(true);
    expect(screen.getByText(/서울 상권 81곳에 커피·음료는 5,120곳 있어요. 층이 적힌 가게의 78%가 1층이에요./)).toBeTruthy();
    expect(cta().textContent).toBe("다음");
    fireEvent.click(cta());

    await title("손님이 한 번에 얼마쯤 낼까요?");
    fireEvent.click(await screen.findByRole("radio", { name: /^6,500~8,000원/ }));
    fireEvent.click(cta());

    await title("고른 조건과 닮은 상권 종류예요");
    expect(checkedNames("상권 종류")).toEqual(["T6 종류", "T5 종류", "T9 종류"]);
    expect(cta().textContent).toBe("고른 종류 3가지로 계속");
    const conditions = { ages: ["20", "30"], gender: "female", open_hour: 11, close_hour: 22, peaks: ["17_21"],
      item: "cafe-coffee", visit: "passing", item_order: "many", pay_min: 6500, pay_max: 8000 };
    expect(lastBody(api)).toEqual(conditions);
    fireEvent.click(cta());

    await title("어떤 자리를 찾으세요?");
    expect(api.count(/\/founder\/spots/)).toBe(0);               // 맞춤 상권을 열기 전에는 받지 않는다
    fireEvent.click(answer("층", "1층"));
    fireEvent.click(answer("대로변", "대로변"));
    fireEvent.click(answer("필요 면적", "10~20평"));
    fireEvent.click(answer("월세 상한", "300만원까지"));
    fireEvent.click(cta());

    await title("어느 상권부터 살펴볼까요?");
    await waitFor(() => expect(check("T6 상권1").textContent).toContain("찾는 자리와 맞는 빈 층 2곳(확정 1곳) · 나눠 쓰면 1곳 더"));
    // 찾는 자리는 서버로 보내지 않는다 — 상권의 순서에도 쓰지 않는다. 빈 층 표에는 업종 · 품목만 붙는다(용도 점검)
    expect(api.matching(/\/founder\/district-match$/).every((c) => JSON.stringify(c.body) === JSON.stringify(lastBody(api)))).toBe(true);
    expect(lastBody(api)).toEqual(conditions);
    expect(api.matching(/\/founder\/spots/)).toMatchObject([{ method: "GET", url: expect.stringMatching(/\/founder\/spots\?industry=cafe&item=cafe-coffee$/) }]);
    expect(cta().disabled).toBe(true);
    fireEvent.click(check("T5 상권1"));
    fireEvent.click(check("T6 상권2"));
    expect(cta().textContent).toBe("고른 2곳 살펴보기");
    expect(screen.getByText("Platform → Page → Proposal")).toBeTruthy();
    fireEvent.click(cta());
    // 먼저 고른 상권의 Platform 부터 — 지도 탐색이 저장한 후보를 읽어 나머지로 오간다
    expect(window.location.hash).toBe("#/explore?track=platform&district=t5-1");
    expect(saved()).toMatchObject({ districtId: "t5-1", target: { types: ["T6", "T5", "T9"],
      picks: [{ id: "t5-1", name: "T5 상권1" }, { id: "t6-2", name: "T6 상권2" }] } });
    expect(api.count(/\/auth\//)).toBe(0);
  });

  it("질문 화면은 제목 하나 · 물음표 · 강한 버튼 하나다(설계서 F-02) — 뒤로는 앞 질문이다", async () => {
    stub();
    // 맞춤 상권은 상권 종류를 고르고 왔으면 그다음 질문(찾는 자리)이, 첫 화면에서 바로 왔으면 첫 화면이 앞이다
    const before: [string, string, string[] | null][] = [["/customer", "#/start", null], ["/hours", "#/customer", null], ["/product", "#/hours", null], ["/price", "#/product", null],
      ["/spot", "#/district-types", null], ["/matched", "#/spot", ["T6"]], ["/matched", "#/start", null]];
    for (const [path, prev, types] of before) {
      const { unmount } = openAt(path, { ...ANSWERED, types });
      await waitFor(() => expect(h1().textContent).toMatch(/\?$/));
      expect(document.querySelectorAll(".fl-btn-strong")).toHaveLength(1);
      fireEvent.click(button("뒤로"));
      expect(window.location.hash).toBe(prev);
      unmount();
    }
  });

  it("앞 답 없이 주소를 바로 열면 빈 화면이 아니라 그 앞 질문이 열린다 — 새 화면도, 종전 화면도(12-22 실화면에서 찾은 결함)", async () => {
    stub();
    // 테스트 준비(setup.ts)가 주소를 비우며 낸 신호가 늦게 온다. 그 신호가 화면을 살려 결함을 가리지 않게 먼저 흘려보낸다
    await new Promise((r) => setTimeout(r, 0));
    const first = "어떤 분야로 창업하세요?";
    for (const [path, want] of [["/customer", first], ["/hours", first], ["/product", first], ["/price", first], ["/district-types", first], ["/spot", first], ["/matched", first],
      ["/industry", first], ["/rent-cap", "어느 상권을 볼까요?"]]) {
      const { unmount } = openAt(path, {}, { industryKey: null });
      await title(want);
      unmount();
    }
  });
});

describe("이 답에서 나오지 않은 것은 지우지 않는다(2026-12-23 검토에서 찾은 결함)", () => {
  /** 이 질문들이 생기기 전에 저장한 사람 — 상권 · 자리 · 금액이 있고 손님 · 시간 · 후보는 없다 */
  const WORK = { districtId: "seongsu", spaceId: "vfu-B1-1", spaceLabel: "B1 건물 1층", rentCap: 300, premium: { kind: "none" }, costs: { budget: 5000, deposit: 3000 } };

  it("전에 고른 상권의 자리 · 금액은 새 질문에 처음 답해도 그대로다 — 후보에서 고른 상권이 아니다", () => {
    stub();
    openAt("/customer", {}, WORK);
    fireEvent.click(check("20대"));
    expect(saved()).toMatchObject({ ...WORK, target: { ages: ["20"] } });
  });

  it("상권부터 고르던 사람이 첫 질문에서 같은 분야를 누르면 그대로 이어 가고, 다른 분야면 그 뒤만 비운다 — 예산은 남는다", async () => {
    stub();
    const first = openAt("/start", {}, { ...WORK, startupOrder: "region" });
    const cafe = await screen.findByRole("radio", { name: /카페·디저트/ });
    expect(checked(cafe)).toBe(true);
    fireEvent.click(cafe);
    expect(saved()).toMatchObject({ ...WORK, startupOrder: null, industryKey: "cafe" });
    fireEvent.click(button("다음 질문도 답하기"));
    await title("어떤 손님이 오면 좋겠어요?");
    expect(saved()).toMatchObject({ ...WORK, startupOrder: null, industryKey: "cafe" });
    first.unmount();
    openAt("/start", {}, { ...WORK, startupOrder: "region" });
    fireEvent.click(await screen.findByRole("radio", { name: /술집/ }));
    expect(saved()).toMatchObject({ startupOrder: null, industryKey: "bar", districtId: null, spaceId: null, costs: { budget: 5000, deposit: null } });
  });

  it("「마음에 둔 상권이 이미 있어요」는 누르기만 해서는 답을 지우지 않는다 — 다른 상권을 고르면 그때 업종부터 다시 묻는다", async () => {
    stub();
    const target = { ...ANSWERED, types: ["T6"], picks: [{ id: "t6-1", name: "T6 상권1" }] };
    openAt("/start", target, WORK);
    fireEvent.click(await screen.findByRole("button", { name: "마음에 둔 상권이 이미 있어요" }));
    expect(window.location.hash).toBe("#/districts");
    expect(saved()).toMatchObject({ ...WORK, startupOrder: "region", industryKey: "cafe", target });
    expect(setStartupDistrict(saved(), "garosugil")).toMatchObject({ districtId: "garosugil", spaceId: null, industryKey: null, target: emptyTarget(),
      costs: { budget: 5000, deposit: null } });
  });

  it("그 링크를 눌렀다가 뒤로 돌아온 사람에게도 「업종 순위로 보기」는 순위를 연다 — 상권 고르기가 열리면 한 번 눌러 답이 모두 지워진다", async () => {
    const api = stub();
    openAt("/district-types", ANSWERED, { ...WORK, startupOrder: "region" });
    fireEvent.click(await screen.findByRole("button", { name: "업종 순위로 보기" }));
    expect(window.location.hash).toBe("#/districts");
    await waitFor(() => expect(api.count(/\/ai\/industry-fit\?industry=cafe$/)).toBe(1));
    expect(h1().textContent).not.toContain("어느 상권에서 창업하시나요");
    expect(saved()).toMatchObject({ ...WORK, startupOrder: null, industryKey: "cafe", target: ANSWERED });
  });
});

describe("손님 · 시간", () => {
  it("나이는 누른 순서가 아니라 선택지 순서로 담는다 — 「30·20대」로 적혔다가 새로고침 뒤 「20·30대」가 되지 않는다", () => {
    stub();
    openAt("/customer");
    fireEvent.click(check("30대"));
    fireEvent.click(check("20대"));
    expect(JSON.parse(window.localStorage.getItem(FLOW_KEY)!).target.ages).toEqual(["20", "30"]);
  });

  it("시간대별 매출은 추정한 값이라고 말한다", async () => {
    stub();
    openAt("/hours");
    await title("언제 문을 열고, 언제 가장 바쁠까요?");
    expect(screen.getByText(/시간대별 추정매출\(모든 업종\)과 견줘요. 서울시가 카드 결제를 바탕으로 추정한 값이에요/)).toBeTruthy();
  });

  it("비워 두고 넘어가면 그 조건은 보내지 않는다 — 기본값을 지어내지 않는다", () => {
    expect(matchBody(emptyTarget())).toEqual({ ages: [], gender: null, open_hour: null, close_hour: null, peaks: [], item: null, visit: null, item_order: "many" });
    // 직접 적은 품목은 셀 수 있는 가게가 없다 — 서버에 보내지 않는다
    expect(matchBody({ ...emptyTarget(), item: "other", itemLabel: "수제 향초" }).item).toBeNull();
  });

  it("문을 닫은 시간대는 고를 수 없고, 영업 시간을 바꾸면 닫힌 시간대가 답에서 빠진다", async () => {
    stub();
    openAt("/hours", { peaks: ["06_11", "17_21"] });
    expect((screen.getByRole("combobox", { name: "닫는 시각" }) as HTMLSelectElement).disabled).toBe(true);
    // 두 개를 골랐으면 나머지는 잠긴다
    expect((screen.getByRole("checkbox", { name: /점심/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole("combobox", { name: "여는 시각" }), { target: { value: "17" } });
    expect(saved().target.peaks).toEqual(["06_11", "17_21"]);     // 닫는 시각을 정하기 전에는 거르지 않는다
    fireEvent.change(screen.getByRole("combobox", { name: "닫는 시각" }), { target: { value: "2" } });
    expect(saved().target).toMatchObject({ open: 17, close: 2, peaks: ["17_21"] });
    expect((screen.getByRole("checkbox", { name: /아침/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("checkbox", { name: /새벽/ }) as HTMLButtonElement).disabled).toBe(false);   // 자정을 넘긴다
  });

  it("여는 시각을 닫는 시각과 같게 바꿔도 고르지 않은 24시간 영업이 되지 않는다", async () => {
    stub();
    openAt("/hours", { open: 9, close: 18 });
    fireEvent.change(screen.getByRole("combobox", { name: "여는 시각" }), { target: { value: "18" } });
    expect(saved().target).toMatchObject({ open: 18, close: null });
    // 24시간을 고른 사람은 여는 시각을 바꿔도 24시간이다
    fireEvent.change(screen.getByRole("combobox", { name: "닫는 시각" }), { target: { value: "18" } });
    fireEvent.change(screen.getByRole("combobox", { name: "여는 시각" }), { target: { value: "7" } });
    expect(saved().target).toMatchObject({ open: 7, close: 7 });
  });

  it("닫는 시각의 선택지는 여는 시각 다음부터 하루 뒤까지다", () => {
    const options = closeOptions(18);
    expect(options).toHaveLength(24);
    expect(options[0]).toEqual({ value: 19, title: "오후 7시" });
    expect(options.find((o) => o.value === 0)!.title).toBe("밤 12시");
    expect(options.find((o) => o.value === 2)!.title).toBe("다음 날 새벽 2시");
    expect(options[23]).toEqual({ value: 18, title: "24시간 영업" });
    expect(isOpenIn(18, 2, { from: 0, to: 6 })).toBe(true);
    expect(isOpenIn(18, 2, { from: 6, to: 11 })).toBe(false);
    expect(isOpenIn(9, 0, { from: 21, to: 24 })).toBe(true);      // 자정에 닫는다
    expect(isOpenIn(9, 0, { from: 0, to: 6 })).toBe(false);
  });
});

describe("파는 것", () => {
  it("고른 분야의 품목만 묻고, 「목록에 없어요」도 답이다", async () => {
    stub();
    openAt("/product");
    await screen.findByRole("radio", { name: /커피·음료/ });
    expect(screen.queryByRole("radio", { name: /호프/ })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "목록에 없어요" }));
    expect(cta().disabled).toBe(false);
    fireEvent.change(screen.getByRole("textbox", { name: "파는 것 직접 적기" }), { target: { value: "수제 향초" } });
    expect(saved().target).toMatchObject({ item: "other", itemLabel: "수제 향초", visit: null });
  });

  it("오는 방법을 미리 골라 둔 까닭은 그 답과 같은 쪽을 가리킨다 — 1층이 61%인 품목은 1층 밖의 39%를 말한다", async () => {
    stub();
    openAt("/product");
    fireEvent.click(await screen.findByRole("radio", { name: /빵·베이커리/ }));
    expect(checked(screen.getByRole("radio", { name: /일부러 찾아와요/ }))).toBe(true);
    expect(screen.getByText(/층이 적힌 가게의 39%가 1층 밖에 있어요. 그래서 「일부러 찾아와요」로 골라 뒀어요/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /커피·음료/ }));
    expect(screen.getByText(/층이 적힌 가게의 78%가 1층이에요. 그래서 「지나가다 들러요」로 골라 뒀어요/)).toBeTruthy();
  });

  it("골라 둔 「오는 방법」을 그대로 받는 것은 답을 바꾼 것이 아니다 — 앞서 고른 종류 · 상권 · 자리가 남고, 다른 방법을 고르면 비운다", async () => {
    // 첫 화면에서 분야와 품목만 고르고 온 사람에게는 오는 방법을 물은 적이 없다(visit: null)
    const mine = { ...ANSWERED, visit: null, types: ["T6"], picks: [{ id: "t6-1", name: "T6 상권1" }] };
    const kept = { districtId: "t6-1", spaceId: "vfu-B1-1", target: { visit: "passing", types: ["T6"], picks: [{ id: "t6-1" }] } };
    stub();
    const passing = () => screen.getByRole("radio", { name: /지나가다 들러요/ });
    for (const accept of [cta, passing]) {
      openAt("/product", mine, { districtId: "t6-1", spaceId: "vfu-B1-1" });
      await waitFor(() => expect(checked(passing())).toBe(true));
      fireEvent.click(accept());
      expect(saved()).toMatchObject(kept);
      cleanup();
    }
    openAt("/product", mine, { districtId: "t6-1", spaceId: "vfu-B1-1" });
    fireEvent.click(await screen.findByRole("radio", { name: /일부러 찾아와요/ }));
    expect(saved()).toMatchObject({ districtId: null, spaceId: null, target: { visit: "destination", types: null, picks: [] } });
  });

  it("가게가 적어 견주지 못하는 품목은 고를 때도, 견준 화면에서도 그렇게 말한다 — 말없이 빼지 않는다", async () => {
    stub();
    openAt("/product");
    fireEvent.click(await screen.findByRole("radio", { name: /커피·음료/ }));
    expect(screen.queryByText(/가게가 적어/)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /아이스크림·빙수/ }));
    expect(screen.getByText(/가게가 적어 상권 순서에는 쓰지 않아요/)).toBeTruthy();
    for (const [path, list] of [["/district-types", "상권 종류"], ["/matched", "맞춤 상권"]]) {
      cleanup();
      openAt(path, { ages: ["20"], item: "cafe-icecream", itemLabel: "아이스크림·빙수", visit: "destination" });
      await screen.findByRole("list", { name: list });
      expect(screen.getByText("아이스크림·빙수는 가게가 적어 순서에 쓰지 않았어요.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /비중 높은 곳부터/ })).toBeNull();
    }
  });

  it("품목 목록을 못 받아도 막지 않는다", async () => {
    stub([{ match: /\/founder\/items$/, status: 500 }]);
    openAt("/product");
    await screen.findByRole("heading", { name: "품목을 불러오지 못했어요" });
    expect(cta().disabled).toBe(false);
  });

  it("분야를 직접 적은 사람은 파는 것을 다시 묻지 않는다 — 시간 다음이 상권 종류다", async () => {
    stub();
    openAt("/hours", {}, { industryKey: "other", customIndustry: "도자기 공방" });
    fireEvent.click(cta());
    await title("어떤 종류의 상권을 볼까요?");
    // 견줄 조건이 없으면 닮은 순서도 없다 — 열 가지를 다 보이고 미리 고르지 않는다
    expect(within(screen.getByRole("list", { name: "상권 종류" })).getAllByRole("checkbox")).toHaveLength(10);
    expect(checkedNames("상권 종류")).toEqual([]);
    expect(cta().disabled).toBe(true);
    expect(cta().textContent).toBe("종류를 골라 주세요");
    fireEvent.click(button("뒤로"));      // 흐름 안에서 연 화면이라 브라우저 뒤로가기다(늦게 온다)
    await waitFor(() => expect(window.location.hash).toBe("#/hours"));
  });
});

describe("가격대(2026-12-23)", () => {
  const PRICED: Partial<TargetAnswers> = { ...ANSWERED, pay: { min: 6500, max: 8000 } };

  it("칸마다 상권 수를 보이고, 무엇의 금액인지 말한다. 안 고르면 「아직 모르겠어요」다 — 막지 않는다", async () => {
    stub();
    openAt("/price", ANSWERED);
    const unknown = await screen.findByRole("radio", { name: /아직 모르겠어요/ });
    expect(screen.getAllByRole("radio").map((el) => el.textContent)).toEqual(["6,500원 미만상권 16곳", "6,500~8,000원상권 24곳", "8,000~9,500원상권 22곳",
      "9,500원 이상상권 19곳", "아직 모르겠어요이 조건은 빼고 찾아요"]);
    expect(checked(unknown)).toBe(true);
    expect(cta().disabled).toBe(false);
    expect(screen.getByText("카드로 한 번 결제하는 금액이에요. 여럿이 함께 내면 합친 금액이에요.")).toBeTruthy();
    expect(screen.getByText(/상권별 「커피·음료」 매출을 결제 건수로 나눈 값\(최근 네 분기\)과 견줘요. 오른쪽은 이 값이 그 가격대에 드는 상권 수예요\(모두 81곳\)/).textContent)
      .not.toContain("다른 가게도 섞여");
    fireEvent.click(screen.getByRole("radio", { name: /^9,500원 이상/ }));
    expect(saved().target.pay).toEqual({ min: 9500, max: null });
    fireEvent.click(unknown);
    expect(saved().target.pay).toBeNull();
  });

  it("가격대를 바꾸면 앞의 답으로 고른 종류와 후보를 비운다. 같은 가격대를 다시 누르면 그대로다", async () => {
    stub();
    openAt("/price", { ...PRICED, types: ["T6"], picks: [{ id: "t6-1", name: "T6 상권1" }] });
    fireEvent.click(await screen.findByRole("radio", { name: /^6,500~8,000원/ }));
    expect(saved().target).toMatchObject({ types: ["T6"], picks: [{ id: "t6-1" }] });
    fireEvent.click(screen.getByRole("radio", { name: /^9,500원 이상/ }));
    expect(saved().target).toMatchObject({ pay: { min: 9500, max: null }, types: null, picks: [] });
  });

  it("더 넓은 업종으로 견주는 품목은 그 업종에서 차지하는 몫을 말한다 — 그 품목만의 금액으로 읽히지 않게", async () => {
    stub();
    openAt("/price", { item: "cafe-bakery", itemLabel: "빵·베이커리" });
    expect(await screen.findByText(/서울시의 「제과점」 업종에는 다른 가게도 섞여 있어요. 빵·베이커리는 그중 66%예요/)).toBeTruthy();
  });

  it("견줄 자료가 없는 품목에는 묻지 않는다 — 파는 것 다음이 상권 종류고, 주소로 열어도 지나간다", async () => {
    stub();
    openAt("/product", { item: "cafe-icecream", itemLabel: "아이스크림·빙수", visit: "passing" });
    await screen.findByRole("radio", { name: /아이스크림·빙수/ });
    expect(cta().textContent).toBe("상권 종류 보기");
    fireEvent.click(cta());
    expect(window.location.hash).toBe("#/district-types");
    await screen.findByRole("list", { name: "상권 종류" });
    expect(screen.queryByRole("button", { name: /^가격대 바꾸기/ })).toBeNull();
    cleanup();
    openAt("/price", { item: "cafe-icecream", itemLabel: "아이스크림·빙수", visit: "passing" });
    await title("고른 조건과 닮은 상권 종류예요");
    cleanup();
    openAt("/price");
    await title("무엇을 파세요?");
  });

  it("품목 목록을 받는 동안 눌러도 가격대를 건너뛰지 않는다 — 물을 것이 없는 품목이면 그 화면이 지나간다", async () => {
    for (const [item, next] of [["cafe-coffee", "손님이 한 번에 얼마쯤 낼까요?"], ["cafe-icecream", "고른 조건과 닮은 상권 종류예요"]]) {
      let arrive = (_: FounderItems) => {};
      stub([{ match: /\/founder\/items$/, body: () => new Promise<FounderItems>((r) => { arrive = r; }) }]);
      openAt("/product", { ...ANSWERED, item });
      await title("무엇을 파세요?");
      expect(cta().textContent).toBe("다음");
      fireEvent.click(cta());
      expect(window.location.hash).toBe("#/price");
      arrive(ITEMS);
      await title(next);
      if (item === "cafe-coffee") await screen.findByRole("radio", { name: /^9,500원 이상/ });
      cleanup();
    }
  });

  it("품목을 바꾸면 비운다 — 선택지가 품목마다 다르다. 같은 품목을 다시 누르면 그대로다", async () => {
    stub();
    openAt("/product", PRICED);
    fireEvent.click(await screen.findByRole("radio", { name: /커피·음료/ }));
    expect(saved().target.pay).toEqual(PRICED.pay);
    fireEvent.click(screen.getByRole("radio", { name: /빵·베이커리/ }));
    expect(saved().target).toMatchObject({ item: "cafe-bakery", pay: null });
  });

  it("종류는 고른 가격대에 든 상권의 비율로, 상권은 금액과 「고른 가격대 안」 · 가까운 순으로 견준다", async () => {
    stub();
    openAt("/district-types", PRICED);
    const row = await screen.findByRole("checkbox", { name: "T6 종류" });
    expect(row.textContent).toContain("고른 가격대인 상권50.0%평균 29.6%");
    expect(row.textContent).not.toContain("원");
    fireEvent.click(button("가격대 바꾸기: 한 번에 6,500~8,000원"));
    expect(window.location.hash).toBe("#/price");
    expect(checked(await screen.findByRole("radio", { name: /^6,500~8,000원/ }))).toBe(true);
    cleanup();
    openAt("/matched", { ...PRICED, types: ["T6", "T5"] });
    const inside = await screen.findByRole("checkbox", { name: "T6 상권1" });
    fireEvent.click(button("6곳 모두 보기"));
    const fit = (el: HTMLElement) => [...el.querySelectorAll(".fl-fit")].find((x) => x.textContent!.startsWith("커피·음료 건당 결제액"))!;
    expect(fit(inside).textContent).toBe("커피·음료 건당 결제액7,500원고른 가격대 안");
    expect(fit(inside).className).toContain("is-near");
    // 위쪽 경계(8,000원)는 다음 칸의 시작이다 — 서울 평균(8,100원)보다 낮아도 고른 가격대가 아니다
    expect(fit(check("T5 상권4")).textContent).toBe("커피·음료 건당 결제액8,000원81곳 중 가까운 순 6번째");
    expect(fit(check("T5 상권4")).className).not.toContain("is-near");
  });

  it("이 질문이 생기기 전에 답한 사람에게도 그 질문으로 가는 길이 보인다 — 뒤로도 그 질문이다", async () => {
    stub();
    openAt("/district-types", ANSWERED);
    fireEvent.click(await screen.findByRole("button", { name: "가격대 바꾸기: 가격대는 안 정했어요" }));
    expect(window.location.hash).toBe("#/price");
    for (const [item, prev] of [["cafe-coffee", "#/price"], ["cafe-icecream", "#/product"]]) {
      cleanup();
      openAt("/district-types", { ...ANSWERED, item });
      await screen.findByRole("list", { name: "상권 종류" });
      fireEvent.click(button("뒤로"));
      expect(window.location.hash).toBe(prev);
    }
  });

  it("가격대 목록을 못 받아도 막지 않는다", async () => {
    stub([{ match: /\/founder\/items$/, status: 500 }]);
    openAt("/price", ANSWERED);
    await screen.findByRole("heading", { name: "가격대 목록을 불러오지 못했어요" });
    expect(cta().disabled).toBe(false);
  });
});

describe("상권 종류", () => {
  it("값마다 서울 평균을 나란히 적고, 순서의 뜻(잘되는 순서가 아니다)을 말한다. 종류를 가르지 않는 조건은 빼고 알린다", async () => {
    stub();
    openAt("/district-types", { ...ANSWERED, gender: "female" });
    await title("고른 조건과 닮은 상권 종류예요");
    expect(screen.getByText(/장사가 잘되는 순서가 아니라 조건과 닮은 순서예요/)).toBeTruthy();
    const first = check("T6 종류");
    expect(first.textContent).toContain("20대 유동인구31.0%평균 20.0%");
    expect(first.textContent).not.toContain("여성 유동인구");
    expect(screen.getByText(/여성 유동인구는 종류끼리 차이가 거의 없어 이 순서에 넣지 않았어요/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/추천 상권|유망|적합도/);
  });

  it("순서를 매기지 않은 목록에는 순서를 설명하지 않는다 — 조건이 없거나, 고른 조건이 종류를 가르지 않을 때", async () => {
    stub();
    const cases: [string, Partial<TargetAnswers>, string, boolean][] = [
      ["/district-types", ANSWERED, "상권 종류", true], ["/district-types", {}, "상권 종류", false], ["/district-types", { gender: "female" }, "상권 종류", false],
      ["/matched", { gender: "female", types: ["T6"] }, "맞춤 상권", true], ["/matched", { types: ["T6"] }, "맞춤 상권", false],
    ];
    for (const [path, target, list, ordered] of cases) {
      cleanup();
      openAt(path, target);
      await screen.findByRole("list", { name: list });
      expect(!!screen.queryByText("조건마다 닮은 순서"), `${path} ${JSON.stringify(target)}`).toBe(ordered);
      expect(screen.queryByText(/이 순서에 넣지 않았어요/)).toBeNull();
    }
    cleanup();
    openAt("/district-types", { gender: "female" });
    expect(await screen.findByText(/여성 유동인구는 종류끼리 차이가 거의 없어 종류에는 순서를 매기지 않았어요/)).toBeTruthy();
  });

  it("받는 동안에도 같은 제목이다 — 결과가 오면서 제목이 바뀌어 깜빡이지 않는다", async () => {
    let arrive!: () => void;
    stub([{ match: /\/founder\/district-match$/, body: (_m: RegExpExecArray, call: ApiCall) =>
      new Promise((done) => { arrive = () => done(matchReply(call.body as DistrictMatchBody)); }) }]);
    openAt("/district-types", ANSWERED);
    await screen.findByRole("status", { name: "상권 종류를 견주는 중" });
    expect(h1().textContent).toBe("고른 조건과 닮은 상권 종류예요");
    arrive();
    await screen.findByRole("list", { name: "상권 종류" });
    expect(h1().textContent).toBe("고른 조건과 닮은 상권 종류예요");
  });

  it("종류를 빼면 그 종류에서 고른 후보만 빠진다 — 그 상권에서 고른 자리는 지우지 않는다", async () => {
    stub();
    openAt("/district-types", { ...ANSWERED, types: ["T6", "T5"], picks: [{ id: "t6-1", name: "T6 상권1" }, { id: "t5-1", name: "T5 상권1" }] }, { districtId: "t6-1", spaceId: "vfu-B1-1" });
    fireEvent.click(await screen.findByRole("checkbox", { name: "T6 종류" }));
    expect(saved()).toMatchObject({ districtId: "t6-1", spaceId: "vfu-B1-1", target: { types: ["T5"], picks: [{ id: "t5-1", name: "T5 상권1" }] } });
    // 종류를 더할 때는 후보를 건드리지 않는다
    fireEvent.click(button("상권 종류 10가지 모두 보기"));
    fireEvent.click(check("T7 종류"));
    expect(saved().target).toMatchObject({ types: ["T5", "T7"], picks: [{ id: "t5-1", name: "T5 상권1" }] });
  });

  it("종류를 묻기 전에 고른 후보가 앞의 셋 밖에 있으면 그 종류도 골라 둔다 — 「계속」을 눌렀다고 후보가 말없이 빠지지 않게", async () => {
    stub();
    const picks = [{ id: "t6-1", name: "T6 상권1" }, { id: "t7-1", name: "T7 상권1" }];
    openAt("/district-types", { ...ANSWERED, picks });
    await screen.findByRole("list", { name: "상권 종류" });
    expect(checkedNames("상권 종류")).toEqual(["T6 종류", "T5 종류", "T9 종류", "T7 종류"]);
    fireEvent.click(cta());
    expect(saved().target).toMatchObject({ types: ["T6", "T5", "T9", "T7"], picks });
  });

  it("펴고 접는 단추가 눌러도 그 자리에 있고, 앞의 셋 밖에서 고른 종류를 빼도 목록이 접히지 않는다 — 초점을 잃지 않게", async () => {
    stub();
    const rows = () => within(screen.getByRole("list", { name: "상권 종류" })).getAllByRole("checkbox").length;
    const first = openAt("/district-types", ANSWERED);
    const fold = await screen.findByRole("button", { name: "상권 종류 10가지 모두 보기" });
    fold.focus();
    fireEvent.click(fold);
    expect(rows()).toBe(10);
    expect(document.activeElement?.textContent).toBe("앞의 3가지만 보기");
    fireEvent.click(document.activeElement!);
    expect(rows()).toBe(3);
    first.unmount();
    // 앞의 셋 밖(T7)을 골라 둔 채 돌아왔다 — 고른 것이 안 보이지 않게 펴 두고, 접는 단추는 주지 않는다
    openAt("/district-types", { ...ANSWERED, types: ["T6", "T7"] });
    const t7 = await screen.findByRole("checkbox", { name: "T7 종류" });
    expect(screen.queryByRole("button", { name: /가지만 보기|모두 보기/ })).toBeNull();
    t7.focus();
    fireEvent.click(t7);
    expect(checkedNames("상권 종류")).toEqual(["T6 종류"]);
    expect(rows()).toBe(10);
    expect(document.activeElement).toBe(t7);
  });

  it("비중 낮은 곳부터로 바꾸면 다시 견주되, 누른 버튼과 목록이 사라지지 않는다", async () => {
    const api = stub();
    openAt("/district-types", ANSWERED);
    const few = await screen.findByRole("button", { name: "낮은 곳부터" });
    // 가게 수가 아니라 비중의 순서다 — 무엇의 비중인지 적는다
    expect(button("같은 가게 비중 높은 곳부터").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/상권의 모든 사업체\(사무실 포함\) 가운데/)).toBeTruthy();
    // 어느 쪽이 낫다고 말하지 않는다 — 두 뜻을 같이 적는다
    expect(screen.getByText(/높으면 찾는 사람이 많거나 경쟁이 센 것일 수 있고, 낮으면 빈틈이거나 찾는 사람이 적은 것일 수 있어요/)).toBeTruthy();
    few.focus();
    fireEvent.click(few);
    expect(screen.getByRole("list", { name: "상권 종류" })).toBeTruthy();
    await waitFor(() => expect(lastBody(api).item_order).toBe("few"));
    await waitFor(() => expect(few.getAttribute("aria-pressed")).toBe("true"));
    expect(document.activeElement).toBe(few);
  });

  it("앞 답을 바꾸면 그 답으로 고른 종류 · 후보와 상권이 비워진다(설계서 F-05)", async () => {
    stub();
    openAt("/district-types", { ...ANSWERED, types: ["T6"], picks: [{ id: "t6-1", name: "T6 상권1" }] }, { districtId: "t6-1", spaceId: "vfu-B1-1" });
    fireEvent.click(await screen.findByRole("button", { name: "손님 바꾸기: 20대" }));
    await title("어떤 손님이 오면 좋겠어요?");
    fireEvent.click(check("50대"));
    expect(saved()).toMatchObject({ districtId: null, spaceId: null, target: { ages: ["20", "50"], item: "cafe-coffee", types: null, picks: [] } });
  });

  it("견주지 못하면 다시 시도 · 상권 직접 고르기를 준다", async () => {
    stub([{ match: /\/founder\/district-match$/, status: 500 }]);
    openAt("/district-types", ANSWERED);
    await screen.findByRole("heading", { name: "상권 종류 목록을 불러오지 못했어요" });
    fireEvent.click(button("다른 상권 직접 고르기"));
    expect(window.location.hash).toBe("#/district-search");
  });
});

describe("찾는 자리(2026-12-24)", () => {
  const WANT: SpotAnswers = { floor: "first", road: "big", area: "10_20", rentCap: 300, elevator: false };
  const MATCHED: Partial<TargetAnswers> = { ...ANSWERED, types: ["T6", "T5"] };

  it("층 · 대로변 · 필요 면적 · 월세 상한을 묻고 고르는 즉시 저장한다. 안 정해도 막지 않는다", async () => {
    stub();
    openAt("/spot", ANSWERED);
    await title("어떤 자리를 찾으세요?");
    for (const [question, name] of [["층", "상관없어요"], ["대로변", "상관없어요"], ["필요 면적", "아직 몰라요"], ["월세 상한", "아직 몰라요"]]) {
      expect(checked(answer(question, name)), question).toBe(true);
    }
    expect(cta().disabled).toBe(false);
    for (const [question, name] of [["층", "1층"], ["대로변", "대로변"], ["필요 면적", "10~20평"], ["월세 상한", "300만원까지"]]) fireEvent.click(answer(question, name));
    expect(saved().spot).toEqual(WANT);
    fireEvent.click(answer("대로변", "상관없어요"));
    expect(saved().spot).toEqual({ ...WANT, road: null });
  });

  it("승강기는 2층 이상을 고른 사람에게만 묻고, 층을 바꾸면 그 답을 비운다 — 묻지 않는 답이 조건으로 남지 않게", async () => {
    stub();
    openAt("/spot", ANSWERED);
    await title("어떤 자리를 찾으세요?");
    expect(screen.queryByRole("radiogroup", { name: "승강기" })).toBeNull();
    fireEvent.click(answer("층", "2층 이상"));
    fireEvent.click(answer("승강기", "꼭 있어야 해요"));
    expect(saved().spot).toEqual({ ...emptySpot(), floor: "upper", elevator: true });
    fireEvent.click(answer("층", "1층"));
    expect(screen.queryByRole("radiogroup", { name: "승강기" })).toBeNull();
    expect(saved().spot).toEqual({ ...emptySpot(), floor: "first" });
  });

  it("품목의 실측 비중을 곁에 적고, 자료로 알 수 없는 것도 말한다. 층을 미리 골라 두지 않는다", async () => {
    stub();
    openAt("/spot", ANSWERED);
    expect(await screen.findByText("층이 적힌 커피·음료 가게의 78%가 1층이에요.")).toBeTruthy();
    expect(screen.getByText(/가게 문이 큰길 쪽인지는 자료로 알 수 없어요. 서울 상권의 커피·음료 가게는 34%가 대로변에 있어요./)).toBeTruthy();
    expect(screen.getByText(/나눌 수 있는지는 건물주에게 물어봐야 해요/)).toBeTruthy();
    expect(screen.getByText(/이 추정에는 대로변인지가 들어 있지 않아/)).toBeTruthy();
    expect(saved().spot).toEqual(emptySpot());
  });

  it("맞춤 상권의 순서는 그대로 두고, 줄마다 맞는 빈 층 수와 그 넓이의 추정 월세를 적는다", async () => {
    stub();
    const order = () => within(screen.getByRole("list", { name: "맞춤 상권" })).getAllByRole("checkbox").map((el) => el.querySelector(".fl-row-title")!.textContent);
    openAt("/matched", MATCHED);
    await screen.findByRole("list", { name: "맞춤 상권" });
    const before = order();
    cleanup();
    openAt("/matched", MATCHED, { spot: WANT });
    const status = await screen.findByText(/맞는 빈 층이 있는 상권은/);
    expect(status.getAttribute("role")).toBe("status");
    // T6 상권1 만 그대로 맞고, T6 상권2 는 나눠 쓰면 맞는다. 월세 통계가 없는 T5 상권2 는 어느 쪽에도 세지 않는다
    expect(status.textContent).toContain("6곳 중 1곳이에요. 필요한 만큼만 나눠 쓰는 자리까지 세면 2곳이에요.");
    expect(status.textContent).toContain("상권의 순서에는 쓰지 않아요.");
    expect(screen.getByText(/빈 층은 건축물대장 · 상가정보로 센 것이라 매물이 아닐 수 있어요.*허가 판정이 아니에요/)).toBeTruthy();
    expect(order()).toEqual(before);
    expect(check("T6 상권1").textContent).toContain("20평이면 1층 월 약 198만원 추정 · 상한 안");
    expect(check("T6 상권2").textContent).toContain("찾는 자리와 맞는 빈 층은 없고, 나눠 쓰면 1곳");
    expect(check("T5 상권1").textContent).toContain("찾는 자리와 맞는 빈 층 없음");
    expect(check("T5 상권2").textContent).toContain("월세 통계가 없어 찾는 자리와 맞는 빈 층을 세지 못했어요");
    // 답은 그 자리에서 고친다 — 화면을 옮기지 않는다
    fireEvent.click(button("찾는 자리 바꾸기: 1층 · 대로변 · 10~20평 · 월 300만원까지"));
    expect(window.location.hash).toBe("#/matched");
    fireEvent.click(answer("대로변", "안쪽 길"));
    await waitFor(() => expect(check("T5 상권1").textContent).toContain("찾는 자리와 맞는 빈 층 1곳(확정 1곳)"));
    expect(order()).toEqual(before);
  });

  it("맞는 상권이 하나도 없으면 그렇다고 말하고 상권을 숨기지 않는다", async () => {
    stub();
    openAt("/matched", { ...ANSWERED, types: ["T9"] }, { spot: WANT });
    expect(await screen.findByText(/고른 종류의 상권 2곳에는 찾는 자리와 맞는 빈 층이 없어요. 조건을 하나 풀어 보세요/)).toBeTruthy();
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  });

  it("안 정한 사람에게는 맞는지 세지 않고 빈 층이 몇 곳인지만 적는다 — 그 자리에서 정할 수 있다", async () => {
    stub();
    openAt("/matched", MATCHED);
    await waitFor(() => expect(check("T6 상권1").textContent).toContain("빈 층 3곳(확정 2곳)"));
    expect(document.body.textContent).not.toContain("맞는 빈 층");
    fireEvent.click(button("찾는 자리 넣기"));
    expect(window.location.hash).toBe("#/matched");
    expect(within(screen.getByRole("region", { name: "찾는 자리 고치기" })).getByRole("radiogroup", { name: "층" })).toBeTruthy();
  });

  it("표를 못 받아도 상권은 고를 수 있고, 다시 시도를 준다", async () => {
    let down = true;
    stub([{ match: /\/founder\/spots(\?|$)/, status: () => (down ? 500 : 200), body: spotReply }]);
    openAt("/matched", MATCHED, { spot: WANT });
    const retry = await screen.findByRole("button", { name: "다시 시도" });
    expect((await screen.findByRole("checkbox", { name: "T6 상권1" }) as HTMLButtonElement).disabled).toBe(false);
    expect(document.body.textContent).not.toMatch(/맞는 빈 층 없음|세는 중/);
    down = false;
    fireEvent.click(retry);
    expect(await screen.findByText(/맞는 빈 층이 있는 상권은/)).toBeTruthy();
  });

  it("답을 바꿔도 고른 종류 · 후보 · 자리 · 금액은 그대로다 — 이 답에서 나온 것이 아니다. 업종을 바꾸면 이 답도 비운다", async () => {
    stub();
    const work = { districtId: "t6-1", spaceId: "vfu-B1-1", spaceLabel: "B1 건물 1층", costs: { deposit: 3000 } };
    const target = { ...MATCHED, picks: [{ id: "t6-1", name: "T6 상권1" }] };
    openAt("/spot", target, work);
    await title("어떤 자리를 찾으세요?");
    fireEvent.click(answer("층", "1층"));
    expect(saved()).toMatchObject({ ...work, target, spot: { floor: "first" } });
    cleanup();
    openAt("/start", target, { ...work, spot: WANT });
    fireEvent.click(await screen.findByRole("radio", { name: /술집/ }));
    expect(saved().spot).toEqual(emptySpot());
  });

  it("저장값이 깨졌으면 그 칸만 비운다 — 이 질문이 생기기 전의 저장값도 열린다", () => {
    const spotOf = (spot: unknown) => { window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, spot })); return loadFlow().spot; };
    expect(spotOf({ floor: "roof", road: "big", area: "10", rentCap: "300", elevator: "yes" })).toEqual({ ...emptySpot(), road: "big" });
    expect(spotOf({ floor: "first", elevator: true, rentCap: 0 })).toEqual({ ...emptySpot(), floor: "first" });      // 승강기는 2층 이상에서만 남는다
    expect(spotOf({ floor: "upper", elevator: true, area: "40_up", rentCap: 500 })).toEqual({ floor: "upper", road: null, area: "40_up", rentCap: 500, elevator: true });
    expect([undefined, null, "1층", []].map(spotOf)).toEqual(Array.from({ length: 4 }, emptySpot));
  });
});

describe("맞춤 상권", () => {
  it("고른 종류의 상권만 보이고 세 곳까지 고른다 — 등수 · 가게 수 · 월세를 같이 적는다", async () => {
    stub();
    openAt("/matched", { ...ANSWERED, types: ["T6", "T5"] });
    await title("어느 상권부터 살펴볼까요?");
    const rows = () => within(screen.getByRole("list", { name: "맞춤 상권" })).getAllByRole("checkbox");
    await waitFor(() => expect(rows()).toHaveLength(5));          // 앞의 5곳
    fireEvent.click(button("6곳 모두 보기"));
    expect(rows()).toHaveLength(6);
    expect(rows()[0].textContent).toContain("커피·음료 100곳 · 1층 평당 월세 21.5만원*");
    expect(rows()[0].textContent).toContain("81곳 중 1번째");
    expect(rows()[1].textContent).toContain("월세 통계 없음");
    for (const name of ["T6 상권1", "T6 상권2", "T5 상권1"]) fireEvent.click(check(name));
    expect((check("T5 상권2") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/3곳을 골랐어요/).getAttribute("role")).toBe("status");
    fireEvent.click(check("T6 상권1"));
    expect((check("T5 상권2") as HTMLButtonElement).disabled).toBe(false);
    // 고르는 동안에는 보는 상권이 없다 — 버튼을 눌러 연 상권이 「보는 상권」이 되어 홈 · 지도 탭이 그리로 이어진다
    expect(saved()).toMatchObject({ districtId: null, target: { picks: [{ id: "t6-2" }, { id: "t5-1" }] } });
    fireEvent.click(cta());
    expect(window.location.hash).toBe("#/explore?track=platform&district=t6-2");
    expect(saved()).toMatchObject({ districtId: "t6-2", target: { picks: [{ id: "t6-2" }, { id: "t5-1" }] } });
  });

  it("Page · Proposal 로 바로 갈 수도, 나란히 견줄 수도, 상권 소개를 볼 수도 있다", async () => {
    stub();
    const picks = [{ id: "t6-1", name: "T6 상권1" }, { id: "t5-1", name: "T5 상권1" }];
    const to: Record<string, string> = {
      "빈 자리(Page)부터 보기": "#/explore?track=page&district=t6-1", "입점 희망서(Proposal)부터 쓰기": "#/explore?track=proposal&district=t6-1",
      "고른 상권 나란히 비교하기": "#/compare/t6-1,t5-1", "T5 상권1 상권 소개": "#/district/t5-1",
    };
    for (const [name, hash] of Object.entries(to)) {
      const { unmount } = openAt("/matched", { ...ANSWERED, types: ["T6", "T5"], picks }, { districtId: "t6-1" });
      fireEvent.click(await screen.findByRole("button", { name }));
      expect(window.location.hash).toBe(hash);
      unmount();
    }
  });

  it("후보를 더하거나 빼도 따져 보던 상권의 자리 · 금액은 그대로다 — 그 상권이 후보면 거기부터 열고, 아니면 지우지 않은 채 첫 후보를 연다", async () => {
    stub();
    const picks = [{ id: "t6-1", name: "T6 상권1" }, { id: "t5-1", name: "T5 상권1" }];
    const work = { districtId: "t5-1", spaceId: "vfu-B1-1", spaceLabel: "B1 건물 1층", costs: { deposit: 3000 } };
    const reopen = async () => { cleanup(); openAt("/matched", { ...ANSWERED, types: ["T6", "T5"], picks }, work); await screen.findByRole("checkbox", { name: "T5 상권1" }); };
    await reopen();
    fireEvent.click(check("T6 상권2"));
    expect(saved()).toMatchObject({ ...work, target: { picks: [...picks, { id: "t6-2" }] } });
    fireEvent.click(cta());
    expect(window.location.hash).toBe("#/explore?track=platform&district=t5-1");
    await reopen();
    fireEvent.click(check("T5 상권1"));
    expect(saved()).toMatchObject({ ...work, target: { picks: [{ id: "t6-1" }] } });
    fireEvent.click(cta());
    expect(window.location.hash).toBe("#/explore?track=platform&district=t6-1");
    expect(saved()).toMatchObject(work);
  });

  it("후보가 아닌 상권의 소개만 읽고 와도, 연 후보가 보는 상권이 된다 — 홈 · 지도 탭이 읽기만 한 상권으로 가지 않는다", async () => {
    stub();
    openAt("/matched", { ...ANSWERED, types: ["T6", "T5"], picks: [{ id: "t6-1", name: "T6 상권1" }, { id: "t5-1", name: "T5 상권1" }] }, { districtId: "t5-2" });
    await screen.findByRole("checkbox", { name: "T6 상권1" });
    fireEvent.click(button("빈 자리(Page)부터 보기"));
    expect(window.location.hash).toBe("#/explore?track=page&district=t6-1");
    expect(saved().districtId).toBe("t6-1");
  });

  it("앞의 다섯 곳 밖에서 고른 상권은 접어도 보인다 — 거기서 빼도 그 줄이 사라지지 않는다", async () => {
    stub();
    openAt("/matched", { ...ANSWERED, types: ["T6", "T5", "T9"], picks: [{ id: "t9-1", name: "T9 상권1" }] }, { districtId: "t9-1" });
    const names = () => within(screen.getByRole("list", { name: "맞춤 상권" })).getAllByRole("checkbox").map((el) => el.querySelector(".fl-row-title")!.textContent);
    const row = await screen.findByRole("checkbox", { name: "T9 상권1" });
    expect(names()).toEqual(["T6 상권1", "T6 상권2", "T5 상권1", "T5 상권2", "T5 상권3", "T9 상권1"]);
    row.focus();
    fireEvent.click(row);
    expect(document.activeElement).toBe(row);
    expect(names()).toHaveLength(6);                              // 뺀 그 줄만 남겨 둔다 — 전부 펴면 누른 줄이 멀리 밀린다
    fireEvent.click(button("8곳 모두 보기"));
    expect(names()).toHaveLength(8);
    fireEvent.click(button("앞의 5곳과 고른 곳만 보기"));
    expect(names()).toHaveLength(5);
  });

  it("종류를 묻지 않았으면 서울 상권을 전부 견준다 — 상권을 골라도 고르지 않은 종류를 굳히지 않고, 순서를 뒤집어도 고른 상권이 남는다", async () => {
    stub();
    openAt("/matched", ANSWERED);
    fireEvent.click(await screen.findByRole("checkbox", { name: "T6 상권1" }));
    expect(saved().target).toMatchObject({ types: null, picks: [{ id: "t6-1", name: "T6 상권1" }] });
    fireEvent.click(button("낮은 곳부터"));
    fireEvent.click(await screen.findByRole("button", { name: "15곳까지 보기" }));
    fireEvent.click(button("22곳 모두 보기"));
    expect(within(screen.getByRole("list", { name: "맞춤 상권" })).getAllByRole("checkbox")).toHaveLength(22);
    expect(checkedNames("맞춤 상권")).toEqual(["T6 상권1"]);
    fireEvent.click(button("상권 종류로 좁혀 보기"));
    expect(window.location.hash).toBe("#/district-types");
  });

  it("종류를 하나도 고르지 않았으면 종류부터 고른다", async () => {
    stub();
    openAt("/matched", { ...ANSWERED, types: [] });
    await title("고른 조건과 닮은 상권 종류예요");
  });
});

describe("답이 담긴 링크(2026-12-27 · 보고서 추가 4)", { timeout: 20000 }, () => {
  const NAMED: Route = { match: /\/commercial-districts$/, body: PLACES.map((p) => district(p.id, { name: p.name, gu: "성동구" })) };
  const LINK = "1~icafe~pcafe-coffee~a20.30~h9.21~vpassing~tT5.T6~ct5-1~ffirst~m500~z";
  const steps = (api: FetchStub) => api.matching(/\/metrics\/step$/).map((c) => (c.body as { step: string }).step).filter((s) => s.startsWith("link-"));
  const openLink = (text = LINK, token: string | null = null) => {
    window.history.replaceState(null, "", `/#/matched?a=${text}`);
    return render(<FlowApp token={token} />);
  };
  const copied = () => {
    const writeText = vi.fn((text: string) => Promise.resolve(void text));
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText } });
    return () => writeText.mock.calls.slice(-1)[0][0];
  };
  beforeEach(() => { clearFlow(); });
  afterEach(() => { Reflect.deleteProperty(window.navigator, "clipboard"); });

  it("처음 온 사람이 질문 없이 같은 화면에서 시작하고, 바꾸면 바로 다시 견준다", async () => {
    const api = stub([NAMED]);
    openLink();
    await screen.findByRole("list", { name: "맞춤 상권" });
    expect(window.location.hash).toBe("#/matched");                      // 새로고침해도 바꾼 답이 링크의 답으로 돌아가지 않게 주소에서 뗀다
    expect(lastBody(api)).toEqual(matchBody({ ...emptyTarget(), ages: ["20", "30"], open: 9, close: 21, item: "cafe-coffee", visit: "passing" }));
    expect(saved()).toMatchObject({ goal: "start", industryKey: "cafe", districtId: null, link: LINK, spot: { floor: "first", rentCap: 500 },
      target: { itemLabel: "커피·음료", types: ["T5", "T6"], picks: [{ id: "t5-1", name: "T5 상권1" }] } });
    expect(checkedNames("맞춤 상권")).toEqual(["T5 상권1"]);
    expect(screen.getByText("받은 링크의 답으로 열었어요. 여기서 바꿔도 보낸 분의 화면은 그대로예요.")).toBeTruthy();
    // 후보를 고르는 것은 답을 바꾼 것이 아니다
    fireEvent.click(check("T6 상권1"));
    expect(steps(api)).toEqual(["link-in"]);
    fireEvent.click(button("찾는 자리 바꾸기: 1층 · 월 500만원까지"));
    fireEvent.click(answer("월세 상한", "300만원까지"));
    expect(saved()).toMatchObject({ link: null, spot: { rentCap: 300 } });
    fireEvent.click(answer("월세 상한", "1,000만원까지"));
    expect(steps(api)).toEqual(["link-in", "link-change"]);               // 여러 번 바꿔도 한 번이다
    expect(api.matching(/\?a=|link/).length).toBe(0);                     // 답은 서버로 가지 않는다
  });

  it("이 브라우저에 다른 답이 있으면 먼저 묻는다 — 말없이 지우지 않는다", async () => {
    const mine = { goal: "start", industryKey: "bar", districtId: "t9-1", target: { ...emptyTarget(), ages: ["50"] }, costs: { rent: 220 } };
    window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, ...mine }));
    stub([NAMED]);
    openLink();
    await title("받은 링크의 답으로 볼까요?");
    expect([...document.querySelectorAll(".fl-two dd")].map((el) => el.textContent)).toEqual([
      "카페·디저트, 커피·음료, 20·30대, 오전 9시~오후 9시, 지나가다 들러요, 1층, 월 500만원까지", "술집, 50대"]);
    expect(saved()).toMatchObject(mine);
    fireEvent.click(button("내 답 그대로 두기"));
    await title("어느 상권부터 살펴볼까요?");
    expect(window.location.hash).toBe("#/matched");
    expect(saved()).toMatchObject({ ...mine, link: null });
    expect(screen.queryByText(/받은 링크의 답으로 열었어요/)).toBeNull();

    cleanup();
    openLink();
    await title("받은 링크의 답으로 볼까요?");
    fireEvent.click(button("링크의 답으로 보기"));
    await screen.findByRole("list", { name: "맞춤 상권" });
    expect(saved()).toMatchObject({ industryKey: "cafe", districtId: null, costs: { rent: null }, link: LINK });
  });

  it("업종을 바꾸려던 사람이 「내 답 그대로 두기」를 누르면 제 화면으로 돌아간다 — 새 가게의 첫 질문으로 튕기지 않는다", async () => {
    const mine = { goal: "pivot", industryKey: "bar", targetIndustryKey: "cafe", homeDistrictId: "t9-1" };
    window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, ...mine }));
    stub([NAMED]);
    openLink();
    await title("받은 링크의 답으로 볼까요?");
    fireEvent.click(button("내 답 그대로 두기"));
    await waitFor(() => expect(window.location.hash).toBe("#/home"));
    expect(saved()).toMatchObject(mine);
  });

  it("받은 그대로 둔 사람이 다음 링크를 열면 묻지 않는다. 제 링크를 연 사람의 답은 건드리지 않는다", async () => {
    stub([NAMED]);
    openLink();
    await screen.findByRole("list", { name: "맞춤 상권" });
    cleanup();
    openLink(LINK.replace("m500", "m300").replace("ct5-1", "ct5-1.t6-1"));
    await screen.findByRole("list", { name: "맞춤 상권" });
    expect(saved()).toMatchObject({ spot: { rentCap: 300 }, target: { picks: [{ id: "t5-1" }, { id: "t6-1" }] } });

    cleanup();
    const mine = { goal: "start", industryKey: "other", customIndustry: "수제 향초 공방", districtId: "t5-1", target: { ...emptyTarget(), ages: ["20"] }, costs: { rent: 220 } };
    window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, ...mine }));
    openLink("1~iother~a20~z");
    await screen.findByRole("list", { name: "맞춤 상권" });
    expect(saved()).toMatchObject({ ...mine, link: null });
  });

  it("잘렸거나 모르는 링크는 그렇다고 말한다 — 일부만 읽어 다른 결과를 보이지 않는다", async () => {
    for (const bad of [LINK.slice(0, -8), "2~icafe~z", "1~inowhere~z"]) {
      const api = stub([NAMED]);
      openLink(bad);
      await title("링크를 읽지 못했어요");
      expect([loadFlow().industryKey, steps(api)]).toEqual([null, []]);
      fireEvent.click(button("직접 찾아보기"));
      await title("어떤 분야로 창업하세요?");
      cleanup();
      clearFlow();
    }
  });

  it("목록을 못 받았으면 다시 시도를 준다", async () => {
    let down = true;
    stub([{ match: /\/ai\/industries$/, status: () => (down ? 500 : 200), body: { industries: INDUSTRIES } }, NAMED]);
    openLink();
    await title("링크를 열지 못했어요");
    down = false;
    fireEvent.click(button("다시 시도"));
    await screen.findByRole("list", { name: "맞춤 상권" });
  });

  it("받은 답 그대로 로그인하면 계정의 「내 사업」을 덮지 않는다. 답을 바꾼 뒤에는 옮긴다", async () => {
    const api = stub([NAMED]);
    const app = openLink();
    await screen.findByRole("list", { name: "맞춤 상권" });
    app.rerender(<FlowApp token="t1" />);
    await waitFor(() => expect(api.count(/\/auth\//)).toBeGreaterThan(0));
    const put = () => api.matching(/\/auth\/workspace$/).filter((c) => c.method !== "GET");
    expect(put()).toEqual([]);
    cleanup();
    clearFlow();
    const again = openLink();
    await screen.findByRole("list", { name: "맞춤 상권" });
    fireEvent.click(button("답 비우기"));
    again.rerender(<FlowApp token="t2" />);
    await waitFor(() => expect(put()).toHaveLength(1));
  });

  it("「링크 복사」는 무엇인지와 조건, 링크를 함께 복사한다. 그 링크로 같은 답이 열린다", async () => {
    stub([NAMED]);
    const text = copied();
    openAt("/matched", { ...ANSWERED, picks: [{ id: "t5-1", name: "T5 상권1" }] }, { spot: { ...emptySpot(), floor: "first" }, costs: { rent: 220 } });
    await screen.findByRole("list", { name: "맞춤 상권" });
    fireEvent.click(button("링크 복사"));
    const link = `${window.location.origin}/#/matched?a=1~icafe~pcafe-coffee~a20~vpassing~ct5-1~ffirst~z`;
    expect(await screen.findByText("링크를 복사했어요. 고른 답만 담았어요.")).toBeTruthy();
    expect(text().split("\n")).toEqual(["맞춤 상권 · 카페·디저트, 커피·음료", "고른 상권: T5 상권1", "찾은 조건: 20대, 지나가다 들러요, 1층", link]);
    fireEvent.click(button("내용 보기"));
    expect(within(screen.getByRole("dialog", { name: "복사한 내용" })).getByRole<HTMLTextAreaElement>("textbox").value).toBe(text());
  });

  it("복사가 막힌 브라우저에서는 손으로 복사할 글을 보인다", async () => {
    stub([NAMED]);
    openAt("/matched", ANSWERED);
    await screen.findByRole("list", { name: "맞춤 상권" });
    fireEvent.click(button("링크 복사"));
    const box = await screen.findByRole("dialog", { name: "아래 글을 복사해 주세요" });
    expect(within(box).getByRole<HTMLTextAreaElement>("textbox").value).toContain("#/matched?a=1~icafe~pcafe-coffee~a20~vpassing~z");
  });
});

describe("두 가지만 고르고 결과 먼저(2026-12-27 · 보고서 개선 1)", () => {
  const COFFEE: Partial<TargetAnswers> = { item: "cafe-coffee", itemLabel: "커피·음료" };
  const steps = (api: FetchStub) => api.matching(/\/metrics\/step$/).map((c) => (c.body as { step: string }).step).filter((s) => !s.startsWith("q-"));

  it("첫 화면에서 세 번 누르면 맞춤 상권이다 — 서울 상권을 전부 견주고, 묻지 않은 답을 지어내지 않는다", async () => {
    const api = stub();
    openAt("/start", {}, { goal: null, industryKey: null });
    fireEvent.click(await screen.findByRole("radio", { name: /카페·디저트/ }));
    expect(window.location.hash).toBe("#/start");                  // 같은 화면 아래에서 파는 것을 묻는다
    expect([cta().textContent, cta().disabled]).toEqual(["파는 것을 골라 주세요", true]);
    fireEvent.click(await screen.findByRole("radio", { name: "커피·음료" }));
    expect(screen.getByText("서울 상권 81곳에 커피·음료는 5,120곳 있어요.")).toBeTruthy();
    fireEvent.click(button("맞는 상권 먼저 보기"));
    await title("어느 상권부터 살펴볼까요?");
    await screen.findByRole("list", { name: "맞춤 상권" });
    expect(lastBody(api)).toEqual({ ...matchBody(emptyTarget()), item: "cafe-coffee" });
    expect(saved().target).toMatchObject({ visit: null, pay: null, types: null });
    expect(document.body.textContent).toContain("「커피·음료 가게 비중」 하나만 보고 놓은 순서예요. 답을 더하면 순서가 바로 바뀌어요. 장사가 잘되는 순서는 아니에요.");
    // 두 번 더 — 상권 하나를 고르고 지도로
    fireEvent.click(check("T6 상권1"));
    fireEvent.click(cta());
    expect(window.location.hash).toBe("#/explore?track=platform&district=t6-1");
    expect(steps(api)).toEqual(["start-picked", "start-result", "matched-next"]);
  });

  it("품목 목록을 못 받아도 막지 않고, 다른 분야로 바꾸면 앞 품목은 비운다", async () => {
    stub([{ match: /\/founder\/items$/, status: 500 }]);
    openAt("/start", COFFEE);
    expect(await screen.findByText(/품목을 불러오지 못했어요/)).toBeTruthy();
    expect(cta().textContent).toBe("맞는 상권 먼저 보기");
    expect(cta().disabled).toBe(false);
    fireEvent.click(screen.getByRole("radio", { name: /술집/ }));
    expect(saved()).toMatchObject({ industryKey: "bar", target: { item: null, itemLabel: null } });
  });

  it("결과 화면에서 답을 더하고 바꾸면 순서를 바로 다시 견준다 — 고른 후보와 따져 보던 상권은 그대로다", async () => {
    const api = stub();
    const work = { districtId: "t5-1", spaceId: "vfu-B1-1", spaceLabel: "B1 건물 1층", costs: { deposit: 3000 } };
    const picks = [{ id: "t5-1", name: "T5 상권1" }];
    openAt("/matched", { ...COFFEE, picks }, work);
    await screen.findByRole("list", { name: "맞춤 상권" });
    fireEvent.click(button("손님 넣기"));
    const box = screen.getByRole("region", { name: "손님 고치기" });
    fireEvent.click(within(box).getByRole("checkbox", { name: "20대" }));
    await waitFor(() => expect(lastBody(api)).toMatchObject({ ages: ["20"], item: "cafe-coffee" }));
    expect(await screen.findByText(/답 2가지와 닮은 순서예요/)).toBeTruthy();
    expect(within(box).getByRole("status").textContent).toBe("지금 맨 앞: T6 상권1");
    expect(window.location.hash).toBe("#/matched");
    expect(saved()).toMatchObject({ ...work, target: { ages: ["20"], picks } });
    // 접으면 연 칩으로 초점이 돌아간다
    fireEvent.click(within(box).getByRole("button", { name: "접기" }));
    expect(screen.queryByRole("region", { name: "손님 고치기" })).toBeNull();
    expect(document.activeElement).toBe(button("손님 바꾸기: 20대"));
    fireEvent.click(button("가격대 넣기"));
    fireEvent.click(screen.getByRole("radio", { name: /^6,500~8,000원/ }));
    await waitFor(() => expect(lastBody(api)).toMatchObject({ pay_min: 6500, pay_max: 8000 }));
    fireEvent.click(button("답 비우기"));
    expect(saved()).toMatchObject({ ...work, target: { ...emptyTarget(), ...COFFEE, picks } });
    expect(await screen.findByText(/「커피·음료 가게 비중」 하나만 보고 놓은 순서예요/)).toBeTruthy();
  });

  it("견줄 답이 하나도 없으면 순번을 달지 않고, 잘되는 순서도 아니라고 말한다", async () => {
    stub();
    openAt("/matched", { item: "other", itemLabel: "수제 향초" });
    await screen.findByRole("list", { name: "맞춤 상권" });
    expect(screen.getByText(/아직 순서를 정할 답이 없어 이름순으로 놓았어요/)).toBeTruthy();
    expect(document.querySelector(".fl-match-no")).toBeNull();
    cleanup();
    openAt("/matched", COFFEE);
    await screen.findByRole("list", { name: "맞춤 상권" });
    expect([...document.querySelectorAll(".fl-match-no")].map((el) => el.textContent)).toEqual(["1번째", "2번째", "3번째", "4번째", "5번째"]);
  });

  it("질문 번호는 실제로 묻는 질문만 센다", async () => {
    stub();
    const cases: [string, Partial<TargetAnswers>, Record<string, unknown>, string][] = [
      ["/customer", ANSWERED, {}, "상권 찾기 · 카페·디저트 · 질문 2 / 7"],
      ["/district-types", { ...ANSWERED, item: "cafe-icecream" }, {}, "상권 찾기 · 카페·디저트 · 질문 5 / 6"],      // 가격대를 묻지 않는 품목
      ["/hours", {}, { industryKey: "other", customIndustry: "도자기 공방" }, "상권 찾기 · 도자기 공방 · 질문 3 / 5"],
    ];
    for (const [path, target, over, want] of cases) {
      openAt(path, target, over);
      await waitFor(() => expect(document.body.textContent).toContain(want));
      cleanup();
    }
  });

  it("품목만 고르고 온 사람에게는 오는 방법을 물은 적이 없다 — 파는 것 질문에서 골라 두고, 「다음」을 눌러야 답이 된다", async () => {
    stub();
    openAt("/product", COFFEE);
    expect(checked(await screen.findByRole("radio", { name: /지나가다 들러요/ }))).toBe(true);
    expect(saved().target.visit).toBeNull();
    fireEvent.click(cta());
    expect(window.location.hash).toBe("#/price");
    expect(saved().target.visit).toBe("passing");
  });
});

describe("맞춤 상권 — 지도 · 용도 · 나란히 비교(2026-12-27 · 보고서 개선 2)", () => {
  it("줄마다 그 상권의 빈 층에 내 업종이 되는지 적는다 — 직접 적은 업종은 점검할 수 없어 묻지 않는다", async () => {
    const floors: SpotDistrict["floors"] = [[1, true, true, true, [15 * PY, 16 * PY], "needs_check"], [2, true, true, false, [15 * PY], "use_change_needed"], [2, true, true, true, [60 * PY], "missing_inputs"]];
    const api = stub([{ match: /\/founder\/spots(\?|$)/, body: { districts: { ...spotReply.districts, "t6-1": { rent: RENT, floors } } } }]);
    openAt("/matched", ANSWERED);
    await waitFor(() => expect(check("T6 상권1").textContent).toContain("카페·디저트 용도: 확인 필요 2 · 용도 변경 필요 1 · 자료 부족 1"));
    expect(document.body.textContent).not.toMatch(/입점 가능|허가됨/);
    cleanup();
    openAt("/matched", {}, { industryKey: "other", customIndustry: "도자기 공방" });
    await screen.findByRole("list", { name: "맞춤 상권" });
    expect(api.matching(/\/founder\/spots/).slice(-1)[0].url).toMatch(/\/founder\/spots$/);
  });

  it("두 곳부터 같은 줄로 놓는다 — 밑줄은 고른 조건의 줄에서 서울 순서가 앞선 칸뿐이고, 합친 점수는 없다", async () => {
    stub();
    openAt("/matched", { ...ANSWERED, picks: [{ id: "t5-1", name: "T5 상권1" }] });
    expect(await screen.findByText("목록에서 두 곳 이상 고르면 여기에서 바로 비교해요. 지금 1곳 골랐어요.")).toBeTruthy();
    fireEvent.click(check("T6 상권1"));
    const table = screen.getByRole("table", { name: "고른 상권 2곳 나란히 비교" });
    await waitFor(() => expect(table.textContent).toContain("빈 층"));
    const row = (name: string) => within(table).getByRole("rowheader", { name }).closest("tr")!;
    // 조건 셋(손님 · 같은 가게 비중 · 오는 방법)에만 밑줄 — 월세 · 빈 층에는 이긴 쪽이 없다
    expect(table.querySelectorAll(".is-best")).toHaveLength(3);
    const best = row("20대 유동인구").querySelectorAll("td");
    expect(best[1].querySelector(".is-best")).toBeTruthy();       // 열은 고른 차례다 — T6 상권1 이 둘째 칸
    expect(best[0].querySelector(".is-best")).toBeNull();
    expect(row("1층 평당 월세 추정").querySelector(".is-best")).toBeNull();
    expect(screen.getByText("밑줄은 그 줄에서 서울 순서가 가장 앞선 곳이에요. 합쳐서 매긴 점수는 없어요.")).toBeTruthy();
  });

  it("지도의 점을 누르면 목록의 그 줄로 간다 — 접혀 있던 상권이면 그 줄만 편다. 줄을 가리키면 지도의 점이 두드러진다", async () => {
    sdk.on = true;
    const naver = installNaverStub();
    try {
      stub([{ match: /\/commercial-districts$/, body: PLACES.map((p, i) => district(p.id, { name: p.name, center: [37.5 + i / 100, 127] })) }]);
      openAt("/matched", ANSWERED);
      await screen.findByRole("list", { name: "맞춤 상권" });
      await waitFor(() => expect(naver.live()).toHaveLength(PLACES.length));
      const html = (at: number) => (naver.live()[at].options.icon as { content: string }).content;
      expect(html(0)).toContain("<b>1</b>");
      expect(html(0)).toContain("T6 상권1");
      expect(html(9)).not.toContain(PLACES[9].name);              // 앞의 다섯 밖은 이름 없는 점이다
      naver.emit(naver.live()[9], "click");
      const row = await screen.findByRole("checkbox", { name: PLACES[9].name });
      await waitFor(() => expect(document.activeElement).toBe(row));
      expect(within(screen.getByRole("list", { name: "맞춤 상권" })).getAllByRole("checkbox")).toHaveLength(6);
      await waitFor(() => expect(html(9)).toContain(PLACES[9].name));
      fireEvent.mouseEnter(check("T6 상권2").closest("li")!);
      await waitFor(() => expect(html(1)).toContain("is-hot"));
      expect(naver.map()!.moves.filter((m) => m.kind === "fitBounds")).toHaveLength(1);      // 고르고 가리키는 동안 지도가 튀지 않는다
    } finally {
      cleanup();
      sdk.on = false;
      removeNaverStub();
    }
  });
});

describe("답을 말로 옮기기 · 저장", () => {
  it("비운 답은 비웠다고 말한다", () => {
    expect(answerTexts(emptyTarget())).toEqual({ who: "손님은 안 정했어요", when: "시간은 안 정했어요", what: "파는 것은 안 정했어요", pay: "가격대는 안 정했어요" });
    expect(answerTexts({ ...emptyTarget(), ages: ["20", "30", "60"], gender: "female", open: 18, close: 2, peaks: ["17_21", "21_24"], itemLabel: "호프·맥주", visit: "destination", pay: { min: 43000, max: 53000 } }))
      .toEqual({ who: "20·30대·60대 이상 · 여성", when: "오후 6시~새벽 2시 · 저녁·밤에 바빠요", what: "호프·맥주 · 일부러 찾아와요", pay: "한 번에 43,000~53,000원" });
    expect([payText({ min: null, max: 6500 }), payText({ min: 9500, max: null })]).toEqual(["6,500원 미만", "9,500원 이상"]);
  });

  it("평균이 1%도 안 되는 비중은 한 자리 더 보인다", () => {
    const c: MatchCondition = { key: "item", label: "", unit: "pct", want: "high", mean: 0.34, splits_types: true, band: null, near_pct: null };
    expect([fitText(c, 0.32), fitText({ ...c, mean: 12 }, 12.34), fitText({ ...c, unit: "ratio", mean: 1 }, 1.27)]).toEqual(["0.32%", "12.3%", "1.3배"]);
  });

  it("저장값이 깨졌으면 그 칸만 비운다", () => {
    window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", target: {
      ages: ["20", "70", 30], gender: "x", open: 25, close: 9, peaks: ["17_21", "21_24", "06_11"], item: "cafe-coffee", itemOrder: "none", types: "T1", pay: { min: 8000, max: 6500 },
      picks: [{ id: "a", name: "가" }, { id: "b" }, null, { id: "c", name: "다", extra: 1 }, { id: "d", name: "라" }, { id: "e", name: "마" }],
    } }));
    expect(loadFlow().target).toEqual({ ages: ["20"], gender: null, open: null, close: 9, peaks: ["06_11", "17_21"], item: "cafe-coffee", itemLabel: null,
      visit: null, pay: null, itemOrder: "many", types: null, picks: [{ id: "a", name: "가" }, { id: "c", name: "다" }, { id: "d", name: "라" }] });
    const payOf = (pay: unknown) => { window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, target: { pay } })); return loadFlow().target.pay; };
    // 마지막 값은 서버가 받는 1억 원을 넘는다 — 보내면 거절당한다
    expect([{ min: 6500, max: 8000 }, { max: 6500 }, { min: 9500, max: "x" }, { min: 0 }, {}, "6500", null, { min: 100_000_001 }].map(payOf))
      .toEqual([{ min: 6500, max: 8000 }, { min: null, max: 6500 }, { min: 9500, max: null }, null, null, null, null, null]);
    // 12-22 이전 저장값에는 이 칸이 없다
    window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe" }));
    expect(loadFlow().target).toEqual(emptyTarget());
  });
});
