/**
 * 찾는 자리(2026-12-24)를 답한 창업자의 빈 자리 목록(R3) · 자리 상세(R4) — 순서 · 견주기 · 입점 점검 · 폐업 이력. 값은 합성이다.
 * 판정 자체는 spot.test.ts, 질문 화면과 맞춤 상권은 founderPath.test.tsx, 지도 Page 는 pages/MapShell.test.tsx 가 본다.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FloorVacancyUnit, UseCheck } from "@/lib/api";
import { installFetchStub, type FetchStub, type Route } from "@/test/fetchStub";
import { district, rentHeatmap, rentListing } from "@/test/fixtures";
import FlowApp from "./FlowApp";
import { clearFlow, emptySpot, FLOW_KEY, loadFlow, type SpotAnswers } from "./state";

const scope = vi.hoisted(() => ({ seoul: true }));
vi.mock("@/lib/siteScope", async (orig) => ({ ...(await orig<typeof import("@/lib/siteScope")>()), showsDistrictTypes: () => scope.seoul, isSiteCity: () => true }));
vi.mock("@/lib/naverMap", () => ({ loadNaverMaps: () => Promise.reject(new Error("테스트에는 지도가 없다")), describeNaverMapError: String }));

const PY = 3.3058;
const INDUSTRIES = [{ key: "cafe", label: "카페·디저트", input: "카페", model_label: "카페", fit_unavailable_reason: null }];
/** 1층 15평 412만원(승강기 모름) · 2층 60평 900만원(승강기 있음) · 3층 15평 200만원(승강기 없음 · 길 모름) */
const PLACES = [
  { b: "B1", floor: 1, py: 15, rent: 412, per: 27.5, bigRoad: true, elevator: null }, { b: "B2", floor: 2, py: 60, rent: 900, per: 15, bigRoad: false, elevator: true },
  { b: "B3", floor: 3, py: 15, rent: 200, per: 13.3, bigRoad: null, elevator: false },
];
const m2 = (py: number) => Math.round(py * PY * 10) / 10;
const unit = (p: (typeof PLACES)[number]): FloorVacancyUnit => ({
  id: `vfu-${p.b}-${p.floor}`, building_id: p.b, bldgs_on_pnu: 1, n: `${p.b} 건물`, lat: 37.54, lng: 127.05, floor: p.floor, floor_label: `${p.floor}F`, certainty: "confirmed",
  area: p.py, area_m2: m2(p.py), purps: "일반음식점", bld_floors: 5, com_floors: [1, 2, 3], occ_floors: [], unknown_n: 0, was: "카페", big_road: p.bigRoad, elevator: p.elevator,
  fit: { basis: "purps_floor", n: 312, top: [], note: "관측" },
});
const USE_CHECK: UseCheck = {
  pnu: "B2", industry: "cafe", industry_label: "카페·디저트", act: "휴게음식점", regulation_status: "needs_check", headline: "확인 필요 — 소방 완비증명(소방서)",
  checks: [{ item: "소방 완비증명", status: "check", reason: "2층 100㎡ 이상", source: "다중이용업소법", source_date: null, estimated: false, contact: "소방서" }],
  note: "허가 판정이 아닙니다.", sources: [], permission: null, ledger_live_status: "ok", item: "cafe-coffee", item_label: "커피·음료", scope: null,
};

function stub(extra: Route[] = []): FetchStub {
  return installFetchStub([
    ...extra,
    { match: /\/ai\/industries$/, body: { industries: INDUSTRIES } },
    { match: /\/commercial-districts$/, body: [district("seongsu", { name: "성수동 카페거리", gu: "성동구" })] },
    { match: /\/seongsu\/floor-vacancies\?limit=2000$/, body: { district_id: "seongsu", total: 3, counts: { confirmed: 3, probable: 0 }, counts_all: { units: 3 }, by_floor: { "1": 1, "2": 1, "3": 1 }, units: PLACES.map(unit) } },
    { match: /\/heatmap\/rent\?district=seongsu$/, body: rentHeatmap("seongsu", PLACES.map((p, i) => rentListing(p.b, i,
      { id: `vfu-${p.b}-${p.floor}`, name: `${p.b} 건물`, floor: p.floor, floor_label: `${p.floor}F`, area_py: p.py, area_m2: m2(p.py), monthly_rent: p.rent, rent_per_pyeong: p.per }))) },
    { match: /\/seongsu\/postings$/, body: [] },
    { match: /\/buildings\/B2\/use-check\?/, body: USE_CHECK },
    { match: /\/buildings\/B2\/closures\?/, body: { as_of: "2026-10-11", years: 10, kinds: ["카페·빵집"], others: 1,
      rows: [{ closed: "2025-03-01", opened: "2023-01-05", floors: [2], business: "커피숍", name: "가나 커피" }] } },
  ]);
}

/** 2층 이상 · 승강기 · 10~20평 · 월 500만원까지 — B2 는 나눠 쓰면 맞고, B3 는 승강기가 없고, B1 은 1층이다 */
const WANT: SpotAnswers = { ...emptySpot(), floor: "upper", elevator: true, area: "10_20", rentCap: 500 };
function openAt(path: string, over: Record<string, unknown> = {}) {
  window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", districtId: "seongsu", ...over }));
  window.history.replaceState(null, "", `/#${path}`);
  return render(<FlowApp token={null} />);
}
const cards = () => within(screen.getByRole("list", { name: "빈 자리" })).getAllByRole("listitem");
const names = () => cards().map((el) => el.querySelector(".fl-card-title")!.textContent);
const sort = () => screen.getByRole("combobox", { name: "정렬" }) as HTMLSelectElement;

beforeEach(() => {
  scope.seoul = true;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { window.sessionStorage.clear(); });

describe("빈 자리 목록", { timeout: 20000 }, () => {
  it("맞는 순으로 놓고 자리마다 무엇이 맞고 어긋나는지 적는다 — 맞지 않는 자리도 빼지 않는다", async () => {
    stub();
    openAt("/spaces", { spot: WANT });
    await screen.findByRole("heading", { level: 1, name: "빈 자리가 3곳 있어요" });
    expect(names()).toEqual(["B2 건물", "B3 건물", "B1 건물"]);
    expect(cards().map((el) => el.querySelector(".fl-card-fit")!.textContent)).toEqual(
      ["20평만 나눠 쓰면 맞음", "4개 중 3개 맞음 · 승강기 없음", "4개 중 2개 맞음 · 2층 이상 아님 · 승강기 모름"]);
    expect(screen.getByText("찾는 자리와 맞는 빈 층은 없고, 나눠 쓰면 1곳. 맞지 않는 자리도 빼지 않고 같이 보여 드려요.").getAttribute("role")).toBe("status");
    expect(sort().value).toBe("fit");
    fireEvent.change(sort(), { target: { value: "rent" } });
    expect(names()).toEqual(["B3 건물", "B1 건물", "B2 건물"]);
  });

  it("목록에서 답을 바꾸면 그 순서로 다시 놓는다 — 앞서 고른 정렬이 남아 답이 안 먹은 것처럼 보이지 않게", async () => {
    stub();
    openAt("/spaces", { spot: WANT });
    await screen.findByRole("heading", { level: 1, name: "빈 자리가 3곳 있어요" });
    fireEvent.change(sort(), { target: { value: "area" } });
    fireEvent.click(screen.getByRole("button", { name: "찾는 자리 바꾸기: 2층 이상 · 승강기 필요 · 10~20평 · 월 500만원까지" }));
    const sheet = await screen.findByRole("dialog", { name: "어떤 자리를 찾으세요?" });
    fireEvent.click(within(within(sheet).getByRole("radiogroup", { name: "층" })).getByRole("radio", { name: "1층" }));
    expect(loadFlow().spot).toEqual({ ...WANT, floor: "first", elevator: false });
    expect(sort().value).toBe("fit");
    expect(names()[0]).toBe("B1 건물");
    expect(cards()[0].querySelector(".fl-card-fit.is-all")!.textContent).toBe("내 조건 3개 모두 맞음");
  });

  it("안 정한 사람에게는 종전 목록이다 — 월세 낮은 순이고, 견주는 말이 없다", async () => {
    stub();
    openAt("/spaces");
    await screen.findByRole("heading", { level: 1, name: "빈 자리가 3곳 있어요" });
    expect(names()).toEqual(["B3 건물", "B1 건물", "B2 건물"]);
    expect([sort().value, [...sort().options].map((o) => o.value)]).toEqual(["rent", ["rent", "area", "floor"]]);
    expect(document.body.textContent).not.toMatch(/맞는 빈 층|개 맞음|모두 맞음/);
    expect(screen.getByRole("button", { name: "찾는 자리 정하기" })).toBeTruthy();
  });

  it("월세 상한을 이미 답했으면 「월세는 얼마까지」를 또 묻지 않고, 그 답으로 거르지도 않는다 — 넓은 층을 나눠 쓰는 자리가 사라진다", async () => {
    stub();
    openAt("/rent-cap", { spot: { ...emptySpot(), rentCap: 300 } });
    await screen.findByRole("heading", { level: 1, name: "빈 자리가 3곳 있어요" });
    expect(window.location.hash).toBe("#/spaces");
    expect(loadFlow()).toMatchObject({ rentCap: null, rentCapAnswered: true, spot: { rentCap: 300 } });
    cleanup();
    openAt("/rent-cap", { spot: { ...emptySpot(), floor: "first" } });
    expect(await screen.findByRole("heading", { level: 1, name: "월세는 얼마까지 생각하세요?" })).toBeTruthy();
  });

  it("상권 종류가 없는 범위(서울 밖)에는 묻지도 견주지도 않는다", async () => {
    scope.seoul = false;
    stub();
    openAt("/spaces", { spot: WANT });
    await screen.findByRole("heading", { level: 1, name: "빈 자리가 3곳 있어요" });
    expect(names()).toEqual(["B3 건물", "B1 건물", "B2 건물"]);
    expect(screen.queryByRole("button", { name: /찾는 자리/ })).toBeNull();
    cleanup();
    openAt("/space/vfu-B2-2", { spot: WANT });
    await screen.findByRole("heading", { level: 1, name: "B2 건물 2층" });
    expect(screen.queryByRole("heading", { name: "찾는 자리와 맞나요?" })).toBeNull();
  });
});

describe("자리 상세", { timeout: 20000 }, () => {
  const facts = () => [...document.querySelectorAll(".fl-facts-list > div")].map((el) => [el.querySelector("dt")!.textContent, el.querySelector("dd")!.firstChild!.textContent, el.querySelector(".fl-dd-sub")!.textContent]);

  it("답한 조건마다 맞는지와 실제 값을 나란히 두고, 넓은 층은 필요한 만큼의 월세와 층 전체 월세를 같이 보인다", async () => {
    stub();
    openAt("/space/vfu-B2-2", { spot: { ...WANT, road: "big" } });
    await screen.findByRole("heading", { level: 2, name: "찾는 자리와 맞나요?" });
    expect(facts()).toEqual([
      ["2층 이상", "맞음", "이 자리는 2층이에요"], ["승강기 필요", "맞음", "건축물대장에 승강기가 있어요"], ["대로변", "안 맞음", "큰길(광대로)에 닿지 않은 땅이에요"],
      ["10~20평", "나눠 쓰면 맞음", "이 층은 60평(198.3㎡)이에요"], ["월 500만원까지", "맞음", "20평이면 월 약 300만원 추정"],
    ]);
    expect(screen.getByText("20평만 쓰면 월 약 300만원, 층 전체는 월 약 900만원으로 추정해요. 나눠 쓸 수 있는지는 건물주에게 물어봐야 해요.")).toBeTruthy();
  });

  it("모르는 것은 자료 없음이다 — 맞지 않다고 하지 않는다", async () => {
    stub();
    openAt("/space/vfu-B3-3", { spot: { ...emptySpot(), road: "inner" } });
    await screen.findByRole("heading", { level: 2, name: "찾는 자리와 맞나요?" });
    expect(facts()).toEqual([["안쪽 길", "자료 없음", "땅이 어느 길에 닿았는지 자료가 없어요"]]);
    cleanup();
    openAt("/space/vfu-B1-1", { spot: WANT });
    await screen.findByRole("heading", { level: 2, name: "찾는 자리와 맞나요?" });
    expect(facts()[1]).toEqual(["승강기 필요", "자료 없음", "건축물대장만으로는 알 수 없어요"]);
  });

  it("안 정했으면 여기서 정할 수 있고, 답하면 바로 견준다", async () => {
    stub();
    openAt("/space/vfu-B2-2");
    expect(await screen.findByText(/정하면 이 자리와 하나씩 견줘 드려요/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "찾는 자리 정하기" }));
    fireEvent.click(within(await screen.findByRole("radiogroup", { name: "층" })).getByRole("radio", { name: "2층 이상" }));
    expect(facts()).toEqual([["2층 이상", "맞음", "이 자리는 2층이에요"]]);
  });

  it("입점 점검은 고른 품목과 필요 면적으로 묻고, 같은 업종 폐업 이력을 그 아래에 둔다", async () => {
    const api = stub();
    openAt("/space/vfu-B2-2", { spot: WANT, target: { item: "cafe-coffee", itemLabel: "커피·음료" } });
    expect(await screen.findByText("물어볼 곳: 소방서")).toBeTruthy();
    expect(await screen.findByText("최근 10년 동안 이 지번에서 카페·빵집 1곳이 문을 닫았어요.")).toBeTruthy();
    const h2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    const at = h2.indexOf("이 층에 카페·디저트(커피·음료), 들어갈 수 있나요?");
    expect(h2.slice(at, at + 2)).toEqual(["이 층에 카페·디저트(커피·음료), 들어갈 수 있나요?", "같은 업종 폐업 이력"]);
    const [check] = api.matching(/\/use-check\?/);
    for (const q of ["industry=cafe", "item=cafe-coffee", "use_m2=66", "floor=2", "area_m2=198.3"]) expect(check.url).toContain(q);
    expect(api.matching(/\/closures\?/).map((c) => c.url)).toEqual([expect.stringMatching(/industry=cafe&item=cafe-coffee$/)]);
  });

  it("「링크 복사」는 면적 · 추정 월세 · 용도 답을 함께 적고, 받은 사람은 질문 없이 같은 자리를 연다", async () => {
    stub();
    const writeText = vi.fn((text: string) => Promise.resolve(void text));
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText } });
    openAt("/space/vfu-B2-2", { spot: WANT, target: { item: "cafe-coffee", itemLabel: "커피·음료" }, costs: { rent: 300 } });
    await screen.findByText("물어볼 곳: 소방서");
    fireEvent.click(screen.getByRole("button", { name: "링크 복사" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const lines = writeText.mock.calls[0][0].split("\n");
    expect(lines).toEqual(["B2 건물 2층 · 성수동 카페거리", "60평, 월 900만원 추정. 카페·디저트(커피·음료) 용도 확인 필요 1가지",
      "찾은 조건: 2층 이상, 승강기 필요, 10~20평, 월 500만원까지", `${window.location.origin}/#/space/vfu-B2-2?a=1~icafe~pcafe-coffee~fupper~s10_20~m500~e1~dseongsu~z`]);
    Reflect.deleteProperty(window.navigator, "clipboard");

    cleanup();
    clearFlow();
    stub([{ match: /\/founder\/items$/, body: { items: [{ key: "cafe-coffee", industry: "cafe", label: "커피·음료", pay: null }], n: 81, as_of: [], note: "", source: "" } }]);
    window.history.replaceState(null, "", `/${new URL(lines[3]).hash}`);
    render(<FlowApp token={null} />);
    await screen.findByRole("heading", { level: 1, name: "B2 건물 2층" });
    expect(window.location.hash).toBe("#/space/vfu-B2-2");
    expect(screen.getByText(/^받은 링크의 답으로 열었어요/)).toBeTruthy();
    expect(facts()[2]).toEqual(["10~20평", "나눠 쓰면 맞음", "이 층은 60평(198.3㎡)이에요"]);
    await waitFor(() => expect(loadFlow()).toMatchObject({ districtId: "seongsu", spaceId: "vfu-B2-2", costs: { rent: null }, target: { itemLabel: "커피·음료" } }));
  });

  it("「내 답 그대로 두기」는 고른 자리와 적은 금액을 지우지 않는다 — 링크가 다른 자리면 열지 않고, 잃을 것이 없을 때만 그 자리를 연다", async () => {
    const link = "/space/vfu-B2-2?a=1~icafe~a20~dseongsu~z", ages = { target: { ages: ["50"] } };
    const keep = async () => {
      await screen.findByRole("heading", { level: 1, name: "받은 링크의 답으로 볼까요?" });
      fireEvent.click(screen.getByRole("button", { name: "내 답 그대로 두기" }));
    };
    const mine = { ...ages, spaceId: "vfu-B3-3", spaceLabel: "B3 건물 3층", premium: { kind: "none" }, costs: { rent: 180 } };
    stub();
    openAt(link, mine);
    await keep();
    await waitFor(() => expect(window.location.hash).toBe("#/home"));
    expect(loadFlow()).toMatchObject(mine);
    cleanup();
    openAt(link, { ...mine, spaceId: "vfu-B2-2", spaceLabel: "B2 건물 2층" });      // 이미 그 자리다
    await keep();
    await screen.findByRole("heading", { level: 1, name: "B2 건물 2층" });
    expect(loadFlow()).toMatchObject({ ...ages, spaceId: "vfu-B2-2", costs: { rent: 180 } });
    cleanup();
    openAt(link, ages);
    await keep();
    await screen.findByRole("heading", { level: 1, name: "B2 건물 2층" });
    expect(window.location.hash).toBe("#/space/vfu-B2-2");
  });

  it("품목을 직접 적었으면 업종으로 묻는다 — 서버가 모르는 품목을 보내지 않는다", async () => {
    const api = stub();
    openAt("/space/vfu-B2-2", { target: { item: "other", itemLabel: "수제 향초" } });
    await screen.findByRole("heading", { level: 2, name: "이 층에 카페·디저트, 들어갈 수 있나요?" });
    await waitFor(() => expect(api.count(/\/closures\?/)).toBe(1));
    expect(api.matching(/\/(use-check|closures)\?/).every((c) => !/item=|use_m2=/.test(c.url))).toBe(true);
  });
});
