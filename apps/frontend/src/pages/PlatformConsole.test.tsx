import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import PlatformConsole from "./PlatformConsole";
import type { DistrictMatch, OpeningSite, PlatformProfile } from "@/lib/api";
import { emptyTarget, type TargetAnswers } from "@/flow/state";
import type { AnswerOrder } from "@/flow/useAnswerOrder";
import type { BusinessProfile } from "@/lib/businessProfile";
import { cell, district } from "@/test/fixtures";
import { installFetchStub } from "@/test/fetchStub";
import { goToStep } from "@/test/planSteps";
import { installNaverStub, removeNaverStub, type NaverStub } from "@/test/naverStub";
import { MapHostCtx, type MapHostValue } from "@/components/mapHostContext";

const stage = vi.hoisted(() => ({ vacant: false }));
/** 무대가 빈 층을 그리고 있는가 — 단독 렌더에는 무대가 없다 */
vi.mock("@/components/plan/usePlanMap", () => ({ usePlanShown: () => false, useVacantShown: () => stage.vacant }));

// 테스트 전용 합성 응답이다. TODO: 실제 연동은 getPlatformProfile의 /platform 응답을 사용한다.
const SOURCE = "테스트 fixture · Gold 공실 + GNN 노드 · 출처 원문";
const DISTINCT_NOTE = "테스트 fixture · Top-3 밖 업종은 0으로 보는 근사이며 자리 간 비교용";

function site(n: number, over: Partial<OpeningSite> = {}): OpeningSite {
  return {
    unit_id: `test-unit-${n}`, name: `테스트 자리 ${n}`,
    lat: null, lng: null, area_py: 31.23456, floor: "2층", capacity: 9,
    vacancy_rate: 12.34567, was: "직전 테스트 업종", matched_distance_m: 23.45678,
    recommendations: [{ industry: "카페", score: 0.4567891 }],
    distinct: { industry: "카페", score: 0.4567891, district_mean: 0.4135782, delta_pp: 4.32109 },
    ...over,
  };
}

function profile(id: string, sites: OpeningSite[]): PlatformProfile {
  return {
    district_id: id,
    identity: {
      archetype: null, archetype_rule: "테스트 fixture", categories: { total: 0, groups: [], ungrouped: [] },
      keywords: { words: [], dropped: 0, scanned: 0 }, trends: [], demand: {}, source: "테스트 정체성 출처",
    },
    openings: {
      sites, unit_count: sites.length,
      matched_count: sites.filter((candidate) => candidate.matched_distance_m != null).length,
      match_radius_m: 400, source: SOURCE, distinct_note: DISTINCT_NOTE,
    },
  };
}

function mount(sites = [site(1), site(2), site(3), site(4)]) {
  const api = installFetchStub([
    { match: /\/commercial-districts$/, body: [district("garosugil", { name: "가로수길" }), district("yeonnam", { name: "연남동" })] },
    { match: /\/commercial-districts\/garosugil\/platform$/, body: profile("garosugil", sites) },
    { match: /\/commercial-districts\/yeonnam\/platform$/, body: profile("yeonnam", [site(1, { name: "연남 새 자리" }), site(2)]) },
    { match: /\/commercial-districts\/[^/]+\/sentiment$/, body: [] },
  ]);
  render(<PlatformConsole />);
  return api;
}

async function openCandidates() {
  const title = await screen.findByText("어느 자리에 어떤 업소가 들어오면 좋나");
  const details = title.closest("details")!;
  if (!details.open) fireEvent.click(title.closest("summary")!);
  return screen.getByRole("group", { name: "비교할 자리 선택" });
}

function choose(n: number) {
  fireEvent.click(screen.getByRole("checkbox", { name: `테스트 자리 ${n} (test-unit-${n}) 비교 후보 선택` }));
}

function comparison() {
  return screen.getByRole("region", { name: /가로수길 · 선택한 \d곳 근거 비교/ });
}

function rowValue(region: HTMLElement, name: string) {
  return within(region).getByRole("row", { name: new RegExp(`^${name}`) });
}

describe("PlatformConsole — 선택한 상권 집중", () => {
  it("전체 상권 지도와 접근성 탭을 제거하고 선택한 T유형의 출처를 표시한다", async () => {
    // 테스트용 합성 라벨이다. 실제 분류는 outlines API에서만 받는다.
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil")] },
      { match: /\/commercial-districts\/outlines$/, body: { note: "테스트 분류 출처", hubs: [
        { id: "garosugil", rings: [], holes: [], type_code: "T3", type_name: "테스트 유형", type_is_manual: true },
      ] } },
    ]);
    // 한 페이지씩(2026-11-30 · 6-2): 첫 단계 「어느 상권이 맞을까요?」에 상권 유형 칸이 있다
    window.history.replaceState(null, "", "#/explore?track=platform");
    const { container } = render(<PlatformConsole guided />);
    const region = await screen.findByRole("region", { name: "선택한 상권 유형" });
    await within(region).findByText("T3 · 테스트 유형");
    expect(within(region).getByText("사람이 붙인 분류")).toBeTruthy();
    expect(container.querySelector(".platform-side")).toBeNull();
    expect(screen.queryByRole("button", { name: "접근성과 주변 가게" })).toBeNull();
  });

  it("유형이 없는 상권을 바꿔도 이전 상권의 T유형으로 채우지 않는다", async () => {
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil"), district("yeonnam")] },
      { match: /\/commercial-districts\/outlines$/, body: { note: null, hubs: [
        { id: "garosugil", rings: [], holes: [], type_code: "T3", type_name: "테스트 유형", type_is_manual: false },
      ] } },
    ]);
    const change = vi.fn();
    const { rerender } = render(<PlatformConsole districtId="garosugil" onDistrictChange={change} />);
    await screen.findByText("T3 · 테스트 유형");
    rerender(<PlatformConsole districtId="yeonnam" onDistrictChange={change} />);
    const region = screen.getByRole("region", { name: "선택한 상권 유형" });
    expect(within(region).getByText("이 상권의 유형 라벨이 없습니다.")).toBeTruthy();
    expect(within(region).queryByText(/T3/)).toBeNull();
  });
});

describe("PlatformConsole — 지도 카메라", () => {
  afterEach(() => { delete (window as unknown as { naver?: unknown }).naver; });
  it("실측 범위를 받지 못해도 지도는 고른 상권으로 간다 — 종전에는 처음 자리에 남았다(2026-12-24)", async () => {
    class LatLng { constructor(readonly at: number, readonly to: number) {} }
    (window as unknown as { naver: unknown }).naver = { maps: { LatLng, Event: { addListener: () => ({}), removeListener: () => {} } } };
    const setCenter = vi.fn();
    const host = { map: { setCenter }, ready: true, error: null } as unknown as MapHostValue;
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil"), district("yeonnam", { center: [37.56, 126.92] })] },
      { match: /\/platform$/, body: profile("yeonnam", []) },
    ]);
    render(<MapHostCtx.Provider value={host}><PlatformConsole districtId="yeonnam" /></MapHostCtx.Provider>);
    await waitFor(() => expect(setCenter).toHaveBeenCalledTimes(1));
    expect(setCenter.mock.calls[0][0]).toMatchObject({ at: 37.56, to: 126.92 });
  });
});

describe("PlatformConsole — 지도의 실측 범위선과 업종 칩(2026-12-24)", () => {
  let naver: NaverStub, host: MapHostValue;
  beforeEach(() => {
    naver = installNaverStub();
    host = { map: new (window.naver!.maps.Map as unknown as new (el: unknown, o: unknown) => MapHostValue["map"])(null, { zoom: 16 }), ready: true, error: null };
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil")] },
      { match: /\/commercial-districts\/outlines$/, body: { note: null, hubs: [] } },
      { match: /\/heatmap\/vacancy/, body: { cells: [cell(0, 0), cell(0, 1)] } },
      { match: /\/platform$/, body: profile("garosugil", [site(1, { lat: 37.52, lng: 127.02 }), site(2, { lat: 37.53, lng: 127.03 })]) },
    ]);
  });
  afterEach(() => { stage.vacant = false; removeNaverStub(); });
  const open = () => render(<MapHostCtx.Provider value={host}><PlatformConsole guided onNext={() => {}} /></MapHostCtx.Provider>);
  const live = (kind: string) => naver.live().filter((o) => o.kind === kind).length;

  it("무대가 빈 층을 그리면 같은 선을 두 번 긋지 않고, 칩은 업종을 견주는 단계에서만 선다. 카메라는 그대로 맞춘다", async () => {
    stage.vacant = true;
    open();
    await waitFor(() => expect(naver.map()!.moves.some((m) => m.kind === "fitBounds")).toBe(true));
    expect(live("Polygon")).toBe(0);
    expect(live("Marker")).toBe(0);
    await goToStep("어울리는 업종과 근거는요?");
    await waitFor(() => expect(live("Marker")).toBe(2));
    expect(live("Polygon")).toBe(0);
  });

  it("무대가 못 그리면 점선과 칩이 처음부터 선다 — 빈 자리를 알 길이 그것뿐이다", async () => {
    open();
    await waitFor(() => expect(live("Polygon")).toBe(1));
    await waitFor(() => expect(live("Marker")).toBe(2));
  });
});

describe("PlatformConsole — 한 페이지씩(2026-11-30 · 화면설계서 6판 6-2)", () => {
  const TITLES = ["어느 상권이 맞을까요?", "이 상권은 어떤 곳이에요?", "누가, 언제 오나요?", "밖에서는 뭐라고 불리나요?",
    "어울리는 업종과 근거는요?", "이 상권에서 빈 자리를 찾아볼까요?"];
  afterEach(() => { window.history.replaceState(null, "", "#/explore?track=platform"); });

  it("여섯 단계가 이 순서로 이어지고(첫 화면이 내 업종 기준 상권 순위), 마지막 「빈 자리 찾기」가 Page 로 잇는다", async () => {
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil")] },
      { match: /\/commercial-districts\/outlines$/, body: { note: null, hubs: [] } },
    ]);
    window.history.replaceState(null, "", "#/explore?track=platform");
    const onNext = vi.fn();
    render(<PlatformConsole guided onNext={onNext} />);
    expect(screen.getByRole("heading", { level: 2, name: TITLES[0] })).toBeTruthy();
    expect(screen.getByRole("list", { name: "상권 살펴보기 진행" }).querySelectorAll("li").length).toBe(TITLES.length);
    for (let i = 1; i < TITLES.length; i++) {
      await goToStep(TITLES[i]);
      expect(screen.getByText(`${i + 1} / 6`)).toBeTruthy();
    }
    expect(document.querySelector(".stepflow-next")!.textContent).toBe("빈 자리 찾기");
    fireEvent.click(screen.getByRole("button", { name: "빈 자리 찾기" }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("상권 목록과 업종 순위를 한 번씩만 부른다 — 화면의 두 곳이 같은 답을 나눠 쓴다(2026-12-27)", async () => {
    const api = installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil", { name: "가로수길" })] },
      { match: /\/commercial-districts\/outlines$/, body: { note: null, hubs: [] } },
      { match: /\/ai\/industry-fit\?industry=cafe/, body: { industry: { key: "cafe", label: "카페·디저트", input: "카페", model_label: "카페" }, model_covered: true, seoul_fit: 0.2, ranked_n: 1, source: "합성", note: "합성",
        districts: [{ district_id: "garosugil", name: "가로수길", gu: "강남구", fit: 0.31, fit_rank: 1, same_n: null, same_share: null, sample_n: null, rent_1f_per_pyeong: null, rent_shared: true }] } },
    ]);
    window.history.replaceState(null, "", "#/explore?track=platform");
    render(<PlatformConsole guided industries={[{ key: "cafe", label: "카페·디저트", input: "카페", model_label: "카페" }]} business={{ goal: "start", industryKey: "cafe" } as BusinessProfile} />);
    expect(await screen.findByRole("table")).toBeTruthy();
    await waitFor(() => expect(api.count(/industry-fit/)).toBe(1));
    await new Promise((done) => setTimeout(done, 30));
    expect([api.count(/\/commercial-districts$/), api.count(/industry-fit/)]).toEqual([1, 1]);
  });

  it("1단계에서 사람이 상권을 바꾼 것만 센다 — 목록에 없는 상권을 바로잡는 자동 이동은 세지 않는다(추가 5)", async () => {
    const api = installFetchStub([
      { match: /\/commercial-districts$/, body: [district("yeonnam", { name: "연남동" }), district("seongsu", { name: "성수동" })] },
      { match: /\/commercial-districts\/outlines$/, body: { note: null, hubs: [] } },
    ]);
    window.history.replaceState(null, "", "#/explore?track=platform");
    render(<PlatformConsole guided />);                                     // 기본 상권(가로수길)이 목록에 없어 첫 상권으로 옮겨진다
    const pick = await screen.findByRole("button", { name: /성수동/ });
    const changed = () => api.matching(/\/metrics\/step$/).filter((c) => (c.body as { step: string }).step === "platform-change").length;
    expect(changed()).toBe(0);
    fireEvent.click(pick);
    expect(changed()).toBe(1);
  });

  it("한 단계에는 그 단계의 것만 보인다 — 누가 · 언제는 방문 고객 · 업종 구성, 밖에서는 언급 · 트렌드(뒤섞이지 않는다)", async () => {
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil")] },
      { match: /\/commercial-districts\/outlines$/, body: { note: null, hubs: [] } },
    ]);
    window.history.replaceState(null, "", "#/explore?track=platform");
    render(<PlatformConsole guided />);
    await goToStep(TITLES[2]);
    expect(screen.queryByRole("heading", { name: /밖에서 뭐라고 불리나/ })).toBeNull();
    await goToStep(TITLES[3]);
    expect(screen.queryByRole("heading", { name: /무엇이 모여 있나/ })).toBeNull();
  });
});

describe("PlatformConsole — 흐름의 답이 먼저다(2026-12-27 · 수정 6)", () => {
  // 전부 합성 값이다 — 상권 d1~d7 이 내 답의 순서 그대로 서고, 모델은 그 거꾸로 매긴다
  const IDS = ["d1", "d2", "d3", "d4", "d5", "d6", "d7"];
  const cond = (key: string, label: string) => ({ key, label, unit: "pct" as const, want: "high" as const, mean: 30, splits_types: true, band: null, near_pct: null });
  const match = (over: Partial<DistrictMatch> = {}): DistrictMatch => ({
    n: 7, conditions: [cond("age", "20·30대 유동인구"), cond("item", "커피·음료 가게 비중")], types: [], note: "합성", source: "합성",
    districts: IDS.map((id, i) => ({ id, name: `상권 ${id}`, gu: "시험구", type_code: i % 2 ? "T5" : "T6", type_name: i % 2 ? "골목" : "대학가", type_is_manual: true,
      values: { age: 50 - i, item: 5 }, ranks: { age: i + 1, item: 7 - i }, item_stores: null, rent_1f_per_pyeong: 10 + i, rent_shared: false })), ...over });
  const order = (target: Partial<TargetAnswers> = {}, over: Partial<AnswerOrder> = {}): AnswerOrder =>
    ({ target: { ...emptyTarget(), ages: ["20", "30"], item: "cafe-coffee", ...target }, same: true, match: match(), ...over });
  const picks = (...ids: string[]) => ids.map((id) => ({ id, name: `상권 ${id}` }));
  const FIELDS = [{ key: "cafe", label: "카페·디저트", input: "카페", model_label: "카페" }, { key: "bar", label: "술집", input: "주점", model_label: null, fit_unavailable_reason: "추천 모델이 다루지 않는 업종" }];
  function show(answers: AnswerOrder | null, { districtId = "d4", industryKey = "cafe" } = {}) {
    const api = installFetchStub([
      { match: /\/commercial-districts$/, body: IDS.map((id) => district(id, { name: `상권 ${id}`, gu: "시험구", vacant_floors: { confirmed: 10, probable: 2 } })) },
      { match: /\/commercial-districts\/outlines$/, body: { note: null, hubs: [] } },
      { match: /\/ai\/industry-fit\?industry=cafe/, body: { industry: FIELDS[0], model_covered: true, seoul_fit: 0.2, ranked_n: 7, source: "합성", note: "합성",
        districts: [...IDS].reverse().map((id, i) => ({ district_id: id, name: `상권 ${id}`, gu: "시험구", fit: 0.4 - i / 100, fit_rank: i + 1, same_n: null, same_share: null, sample_n: null, rent_1f_per_pyeong: null, rent_shared: false })) } },
    ]);
    window.history.replaceState(null, "", "#/explore?track=platform");
    const onDistrictChange = vi.fn();
    render(<PlatformConsole guided districtId={districtId} onDistrictChange={onDistrictChange} industries={FIELDS} answers={answers}
      business={{ goal: "start", industryKey } as BusinessProfile} />);
    return { api, onDistrictChange };
  }
  const mine = () => screen.findByRole("region", { name: "내 답과 닮은 순서" });
  const names = (el: HTMLElement) => within(within(el).getAllByRole("table")[0]).getAllByRole("rowheader").map((r) => r.querySelector("b")!.textContent);
  const ranks = (el: HTMLElement) => [...within(el).getAllByRole("table")[0].querySelectorAll(".rl-rank")].map((td) => td.textContent);
  const other = () => document.querySelector<HTMLDetailsElement>(".fit-other")!;
  afterEach(() => { window.history.replaceState(null, "", "#/explore?track=platform"); });

  it("고른 상권이 맨 위에 서고, 번호는 앞 화면에서 본 그대로다. 모델의 순서는 제 이름으로 접혀 있다", async () => {
    show(order({ picks: picks("d4", "d2") }));
    const list = await mine();
    expect(names(list)).toEqual(["상권 d2", "상권 d4", "상권 d1", "상권 d3", "상권 d5"]);
    expect(ranks(list)).toEqual(["2", "4", "1", "3", "5"]);
    expect(within(list).getByText("앞 화면에서 본 순서 그대로예요. 답 2가지로 7곳을 견줬어요. 장사가 잘되는 순서는 아니에요.")).toBeTruthy();
    expect(screen.getByText("내가 고른 상권부터 보여 드려요. 다른 기준은 아래에 접어 뒀어요.")).toBeTruthy();
    const rowOf = (name: string) => within(within(list).getAllByRole("table")[0]).getByText(name).closest("tr")!;
    const row = rowOf("상권 d4");
    expect(row.textContent).toContain("시험구, 내가 고른 곳");
    expect(row.textContent).toContain("12확정 10");
    expect(rowOf("상권 d1").textContent).toContain("시험구, 대학가");
    // 왜 네 번째인지 — 답마다의 값과 등수
    expect(row.nextElementSibling!.textContent).toBe("20·30대 유동인구47.0% 7곳 중 4번째커피·음료 가게 비중5.0% 7곳 중 4번째");
    expect(other().open).toBe(false);
    expect(other().querySelector("summary")!.textContent).toBe("다른 기준으로 보기: 비슷한 입지에 카페·디저트가 많은 순");
    await waitFor(() => expect([...other().querySelectorAll(".rl-title b")].map((b) => b.textContent)).toEqual(["상권 d7", "상권 d6", "상권 d5", "상권 d4", "상권 d3"]));
    expect(within(other()).getByText("내 답은 쓰지 않아서 위 순서와 달라요.")).toBeTruthy();
  });

  it("모델이 다루지 않는 업종도 순서가 나온다 — 접힌 목록은 빈 층이 많은 순이다", async () => {
    show(order({ item: null }, { match: match({ conditions: [cond("age", "20·30대 유동인구")] }) }), { industryKey: "bar", districtId: "d1" });
    const list = await mine();
    expect(names(list)).toEqual(["상권 d1", "상권 d2", "상권 d3", "상권 d4", "상권 d5"]);
    expect(within(list).getByText("답 하나로 7곳을 견줬어요. 장사가 잘되는 순서는 아니에요.")).toBeTruthy();      // 고른 상권이 없으면 앞 화면을 본 사람이 아닐 수 있다
    expect(screen.getByText("내 답과 닮은 순서로 세웠어요. 다른 기준은 아래에 접어 뒀어요.")).toBeTruthy();
    expect(other().querySelector("summary")!.textContent).toBe("다른 기준으로 보기: 빈 층이 많은 순");
  });

  it("상권 종류를 골랐으면 그 종류만 센다 — 맞춤 상권의 번호와 같다. 그 밖의 상권을 보고 있으면 번호 없이 선다", async () => {
    show(order({ types: ["T6"], picks: picks("d3") }), { districtId: "d2" });
    const list = await mine();
    expect(names(list)).toEqual(["상권 d3", "상권 d1", "상권 d5", "상권 d7", "상권 d2"]);
    expect(ranks(list)).toEqual(["2", "1", "3", "4", "—"]);
    expect(within(list).getByText(/답 2가지로 고른 종류의 상권 4곳을 견줬어요/)).toBeTruthy();
  });

  it("업종을 바꿔 답이 달라졌으면 앞 화면 그대로라고 말하지 않는다. 받는 동안에는 목록 자리를 잡아 둔다", async () => {
    show(order({ picks: picks("d4") }, { same: false }));
    expect(within(await mine()).queryByText(/앞 화면에서 본/)).toBeNull();
    cleanup();
    show(order({ picks: picks("d4") }, { match: undefined }));
    expect(screen.getByText("내 답과 상권을 견주는 중…").closest("[role=status]")).toBeTruthy();
    expect(other().open).toBe(false);
  });

  it("답의 순서를 못 받았거나, 견줄 조건이 없거나, 답하지 않고 왔으면 종전 화면이다 — 접지 않는다", async () => {
    for (const answers of [order({}, { match: null }), order({}, { match: match({ conditions: [] }) }), null]) {
      show(answers);
      await screen.findByRole("table", { name: /카페·디저트 기준/ });
      expect(other()).toBeNull();
      expect(screen.queryByRole("heading", { name: "내 답과 닮은 순서" })).toBeNull();
      expect(screen.getByText(/내 업종 기준으로 세웠어요/)).toBeTruthy();
      cleanup();
    }
  });

  it("골라 온 상권끼리 오가는 것은 상권을 다시 바꾼 것으로 세지 않는다", async () => {
    const { api, onDistrictChange } = show(order({ picks: picks("d4", "d2") }));
    const list = await mine();
    const changed = () => api.matching(/\/metrics\/step$/).filter((c) => (c.body as { step: string }).step === "platform-change").length;
    fireEvent.click(within(list).getByRole("button", { name: "상권 d2 상권 보기" }));
    expect(onDistrictChange).toHaveBeenLastCalledWith("d2");
    expect(changed()).toBe(0);
    fireEvent.click(within(list).getByRole("button", { name: "상권 d1 상권 보기" }));
    expect(onDistrictChange).toHaveBeenLastCalledWith("d1");
    expect(changed()).toBe(1);
  });
});

describe("PlatformConsole — 동일 상권 후보 비교", () => {
  it("고객 요약에서 내부 출처와 모델 지표를 생략하고, 공실률은 대장 기준이라고 적는다", async () => {
    mount();
    await screen.findByText("상권 특성 자세히 보기");
    const header = screen.getByRole("banner");
    expect(header.querySelector(".vsrc")).toBeNull();
    expect(header.querySelector(".gs")).toBeNull();
    expect(header.querySelector(".vnote")).toBeNull();
    expect(header.textContent).not.toMatch(/Gold|LSTM|GNN|\/api|vac_proxy/);
    expect(screen.getAllByText(/거점 전체 공실률 \(대장·호실 기준\)/).length).toBeGreaterThan(0);
    expect(screen.queryByText("실측", { selector: ".src" })).toBeNull();
    expect(screen.queryByText("모델 근거")).toBeNull();
  });

  it("신뢰성 게이트를 통과하지 않은 예측을 고객 전망으로 올리지 않는다", async () => {
    // 테스트 전용 응답이다. TODO: 실제 연동은 predictVacancy의 skill 판정을 따른다.
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil", { vacancy_rate: 12.3 })] },
      { match: /\/garosugil\/platform$/, body: profile("garosugil", []) },
      { match: /\/garosugil\/sentiment$/, body: [] },
      { match: /\/ai\/predict-vacancy/, body: {
        model: "lstm-test", last_vac_proxy: 1.234, forecast_vac_proxy: 9.876, delta: 8.642,
        last_quarter: "20262", forecast_quarter: "20263", horizon_quarters: 1,
        horizons: [{ quarter: "20263", forecast_vac_proxy: 9.876 }], skill: null,
      } },
    ]);
    render(<PlatformConsole />);
    const title = await screen.findByText("공실 전망과 추천 업종");
    fireEvent.click(title.closest("summary")!);
    await screen.findByText("현재값 기준");
    const forecast = screen.getByText("공실 전망").closest("section")!;
    expect(forecast.textContent).not.toContain("12.3");
    expect(screen.getAllByText("12.3%")).toHaveLength(1);
    expect(forecast.textContent).toContain("미래 변화가 없다는 뜻은 아닙니다");
    expect(document.body.textContent).not.toContain("9.876");
  });

  it("2곳부터 비교할 수 있고 최대 3곳을 고르며 해제하면 다른 후보를 선택할 수 있다", async () => {
    mount();
    const group = await openCandidates();
    expect((screen.getByRole("button", { name: "선택한 0곳 비교" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(group).getAllByRole("checkbox").every((box) => !(box as HTMLInputElement).checked)).toBe(true);

    choose(1);
    expect((screen.getByRole("button", { name: "선택한 1곳 비교" }) as HTMLButtonElement).disabled).toBe(true);
    choose(2);
    expect((screen.getByRole("button", { name: "선택한 2곳 비교" }) as HTMLButtonElement).disabled).toBe(false);
    choose(3);
    const fourth = within(group).getByRole("checkbox", { name: /테스트 자리 4/ }) as HTMLInputElement;
    expect(fourth.disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toBe("비교 후보 3/3곳");
    expect(screen.getByText(/최대 3곳을 선택했습니다/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "테스트 자리 2 (test-unit-2) 비교에서 제외" }));
    expect(fourth.disabled).toBe(false);
    fireEvent.click(fourth);
    fireEvent.click(screen.getByRole("button", { name: "선택한 3곳 비교" }));
    const table = within(comparison()).getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "비교 항목", "테스트 자리 1test-unit-1", "테스트 자리 3test-unit-3", "테스트 자리 4test-unit-4",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "선택 초기화" }));
    expect(screen.queryByRole("region", { name: /근거 비교/ })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("비교 후보 0/3곳");
    expect(fourth.checked).toBe(false);
  });

  it("거점이 바뀌면 비교 후보·비교 결과·더보기 범위가 초기화된다", async () => {
    const api = mount(Array.from({ length: 10 }, (_, i) => site(i + 1)));
    await openCandidates();
    choose(1);
    fireEvent.click(screen.getByRole("button", { name: "자리 1곳 더 보기" }));
    choose(10);
    fireEvent.click(screen.getByRole("button", { name: "선택한 2곳 비교" }));
    expect(comparison()).toBeTruthy();

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "yeonnam" } });
    await screen.findByText("연남동의 자리 비교");
    await openCandidates();
    expect(screen.getByRole("status").textContent).toBe("비교 후보 0/3곳");
    expect(screen.queryByRole("region", { name: /가로수길 · 선택한/ })).toBeNull();
    expect((screen.getByRole("checkbox", { name: /연남 새 자리/ }) as HTMLInputElement).checked).toBe(false);
    expect(api.count(/\/yeonnam\/platform$/)).toBe(1);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "garosugil" } });
    await screen.findByText("가로수길의 자리 비교");
    await openCandidates();
    expect(screen.queryByRole("checkbox", { name: /테스트 자리 10/ })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("비교 후보 0/3곳");
  });

  it("출처·근사 주석·원값 정밀도·단위를 유지하고 미제공 값과 0을 구분한다", async () => {
    mount([
      site(1),
      site(2, {
        area_py: 0, capacity: 0, floor: null, vacancy_rate: 0, matched_distance_m: 0,
        recommendations: [{ industry: "카페", score: 0 }],
        distinct: { industry: "카페", score: 0, district_mean: 0, delta_pp: 0 },
      }),
      site(3, {
        area_py: null, capacity: null, floor: null, vacancy_rate: null, matched_distance_m: null,
        recommendations: [], distinct: null, was: null,
      }),
    ]);
    await openCandidates();
    choose(1); choose(2); choose(3);
    fireEvent.click(screen.getByRole("button", { name: "선택한 3곳 비교" }));
    const region = comparison();
    expect(within(region).getByText(SOURCE, { exact: false })).toBeTruthy();
    expect(within(region).getByText(DISTINCT_NOTE)).toBeTruthy();
    expect(within(rowValue(region, "면적")).getAllByRole("cell").map((cell) => cell.textContent))
      .toEqual(["31.23456평", "0평", "미제공"]);
    expect(within(region).queryByText("공실률")).toBeNull();
    expect(within(region).queryByText("12.34567%")).toBeNull();
    expect(within(rowValue(region, "추천 노드까지 거리")).getAllByRole("cell").map((cell) => cell.textContent))
      .toEqual(["23.45678m", "0m", "매칭 거리 미제공"]);
    expect(within(rowValue(region, "GNN 추천 점수")).getAllByRole("cell").map((cell) => cell.textContent))
      .toEqual(["카페 0.4567891", "카페 0", "추천 없음"]);
    expect(within(rowValue(region, "상권 평균 대비 차이")).getAllByRole("cell").map((cell) => cell.textContent))
      .toEqual(["+4.32109p", "0p", "차이 미제공"]);
    // 미제공 자리에 가짜 막대를 만들지 않고 0은 실제로 폭 0인 값으로 남긴다.
    const bars = region.querySelectorAll("rect.platform-comparison-bar");
    expect(bars.length).toBe(2);
    expect(bars[1].getAttribute("width")).toBe("0");
  });

  it("음수 차이는 공통 기준선 왼쪽에 그리고 성공 확률로 환산하지 않는다", async () => {
    mount([site(1), site(2, { distinct: { industry: "소매", score: 0.2, district_mean: 0.22, delta_pp: -2 } })]);
    await openCandidates();
    choose(1); choose(2);
    fireEvent.click(screen.getByRole("button", { name: "선택한 2곳 비교" }));
    const region = comparison();
    const bars = region.querySelectorAll("rect.platform-comparison-bar");
    expect(bars[0].getAttribute("x")).toBe("200");
    expect(Number(bars[1].getAttribute("x"))).toBeLessThan(200);
    expect(Number(bars[1].getAttribute("x")) + Number(bars[1].getAttribute("width"))).toBeCloseTo(200);
    expect(within(rowValue(region, "상권 평균 대비 차이")).getByText("-2p")).toBeTruthy();
    expect(within(region).getByText(/GNN 점수는 입점 성공 확률이 아닙니다/)).toBeTruthy();
  });

  it("모든 차이가 미제공이면 비교표를 유지하고 차트를 지어내지 않는다", async () => {
    mount([site(1, { distinct: null }), site(2, { distinct: null })]);
    await openCandidates();
    choose(1); choose(2);
    fireEvent.click(screen.getByRole("button", { name: "선택한 2곳 비교" }));
    const region = comparison();
    expect(within(region).getByText("차이 비교에 필요한 값이 없습니다.")).toBeTruthy();
    expect(within(region).getByRole("table")).toBeTruthy();
    expect(region.querySelector("svg")).toBeNull();
    expect(within(region).getByText(DISTINCT_NOTE)).toBeTruthy();
  });

  it("Page 인계 버튼은 vu- 규약 자리에만 뜨고, 건물 id 는 규약에서 뗀 값만 넘긴다", async () => {
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil", { name: "가로수길" })] },
      { match: /\/commercial-districts\/garosugil\/platform$/, body: profile("garosugil", [
        site(1, { unit_id: "vu-11680-1", name: "규약 자리" }), site(2),
      ]) },
      { match: /\/commercial-districts\/[^/]+\/sentiment$/, body: [] },
    ]);
    const open = vi.fn();
    render(<PlatformConsole onOpenInPage={open} />);
    await openCandidates();
    expect(screen.queryByRole("button", { name: "테스트 자리 2 Page에서 이 건물 보기" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "규약 자리 Page에서 이 건물 보기" }));
    expect(open).toHaveBeenCalledWith({ districtId: "garosugil", buildingId: "11680-1", buildingName: "규약 자리" });
  });

  it("업종 추천 칸은 건물 단위라고 밝히고 빈 층 수를 곁에 적는다. 계산한 자리가 없으면 선택 UI나 비교값을 만들지 않는다", async () => {
    mount([]);
    const title = await screen.findByText("어느 자리에 어떤 업소가 들어오면 좋나");
    fireEvent.click(title.closest("summary")!);
    expect(title.closest("summary")!.textContent).not.toMatch(/\d+곳/);
    expect(screen.getByText(/절반 넘게 빈 건물 0동만 골라 건물 단위로 계산해요/).textContent).toContain("빈 층 39곳(확정 30, 추정 9)과는 세는 단위가 달라요");
    expect(screen.getByText("이 상권에는 업종 추천을 계산할 만큼 빈 건물이 없어요.")).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("region", { name: "현재 비교 후보" })).toBeNull();
  });
});

describe("PlatformConsole — 상권 ↔ 상권 비교(2026-10-24)", () => {
  it("상권을 바꿔 가며 2곳을 담으면 나란히 본다 — 없는 값은 없다고, 열의 「이 상권 보기」는 그 상권으로 옮긴다", async () => {
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil", { name: "가로수길" }), district("yeonnam", { name: "연남동", gu: "마포구" })] },
      { match: /\/commercial-districts\/garosugil\/platform$/, body: profile("garosugil", [site(1)]) },
      { match: /\/commercial-districts\/yeonnam\/platform$/, body: profile("yeonnam", [site(2)]) },
      { match: /\/commercial-districts\/garosugil\/floor-vacancies\?limit=1$/, body: { district_id: "garosugil", total: 90, counts: { confirmed: 90, probable: 0 }, counts_all: { units: 90 }, by_floor: { "1": 9 }, units: [] } },
      { match: /\/commercial-districts\/[^/]+\/sentiment$/, body: [] },
    ]);
    render(<PlatformConsole />);
    const tray = await screen.findByRole("group", { name: "상권 비교" });
    fireEvent.click(within(tray).getByRole("button", { name: "+ 상권 비교에 담기" }));
    expect(within(tray).getByRole("button", { name: "✓ 상권 비교에 담음" }).getAttribute("aria-pressed")).toBe("true");
    expect((within(tray).getByRole("button", { name: "상권 비교" }) as HTMLButtonElement).disabled).toBe(true);
    expect(tray.textContent).toContain("상권을 바꿔 한 곳 더 담아 주세요");
    // 상권을 바꿔도 담은 것은 남는다(자리 비교와 다르다)
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "yeonnam" } });
    fireEvent.click(await within(tray).findByRole("button", { name: "+ 상권 비교에 담기" }));
    fireEvent.click(within(tray).getByRole("button", { name: "상권 비교" }));
    const dialog = await screen.findByRole("dialog", { name: "상권 2곳 나란히" });
    const table = within(dialog).getByRole("table", { name: "상권 2곳 나란히 보기" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["가로수길강남구", "연남동마포구"]);
    const cells = async (label: string) => {
      const th = within(table).getByRole("rowheader", { name: new RegExp(`^${label}`) });
      await waitFor(() => expect(th.closest("tr")!.querySelector('[role="status"]')).toBeNull());
      return Array.from(th.closest("tr")!.querySelectorAll("td")).map((td) => td.textContent);
    };
    expect(await cells("상권 유형")).toEqual(["유형 미정", "유형 미정"]);      // archetype null — 지어내지 않는다
    expect(await cells("빈 층")).toEqual(["90곳확정 90 · 1층 9곳", "층 자료 없음"]);
    expect(await cells("1층 월세")).toEqual(["통계 없음", "통계 없음"]);
    // 내 업종이 없으면 입지 점수 줄이 없다
    expect(within(table).queryByRole("rowheader", { name: /입지 점수/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "가로수길 상권 보기" }));
    expect(screen.queryByRole("dialog", { name: "상권 2곳 나란히" })).toBeNull();
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("garosugil");
  });
});

describe("PlatformConsole — 내 업종 자리 순서(site-ranking)", () => {
  const ranked = (n: number, score: number | null) => site(n, {
    selected: { industry: "cafe", label: "카페·디저트", score, rank_note: score == null ? "상위 3개 밖" : "이 자리 업종 1위", district_mean: 0.2, delta_pp: score == null ? null : 5 },
    floor_units: n === 2 ? [{ id: "vfu-1", floor_label: "2F", certainty: "confirmed", area: 10, area_m2: 33, purps: null }, { id: "vfu-2", floor_label: "1F", certainty: "probable", area: 10, area_m2: 33, purps: null }] : [],
  });
  function mountRanked(body: unknown) {
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil", { name: "가로수길" })] },
      { match: /\/garosugil\/platform$/, body: profile("garosugil", [site(1), site(2)]) },
      { match: /\/garosugil\/site-ranking/, body },
      { match: /\/garosugil\/sentiment$/, body: [] },
    ]);
    const key = (body as { model_covered: boolean }).model_covered ? "cafe" : "beauty";
    const option = key === "cafe" ? { key, label: "카페·디저트", input: "카페", model_label: "카페" }
      : { key, label: "미용·네일", input: "미용실", model_label: null, fit_unavailable_reason: "추천 모델이 다루지 않는 업종" };
    render(<PlatformConsole industries={[option]} business={{ goal: "start", industryKey: key } as BusinessProfile} />);
  }

  it("서버 순서대로 세우고 점수 없는 자리는 상위 3개 밖이라 적으며 비교표에 선택 업종 줄이 더해진다", async () => {
    mountRanked({ district_id: "garosugil", industry: "cafe", model_covered: true, unavailable_reason: null,
      sites: [ranked(2, 0.3), ranked(1, null)], unit_count: 2, matched_count: 2, match_radius_m: 400, note: "자리 간 비교용" });
    expect((await screen.findByText("이 건물 빈 층 후보", { exact: false })).textContent).toBe("이 건물 빈 층 후보 2F · 1F 추정");   // 추정 층은 추정이라고 적는다
    const names = [...document.querySelectorAll(".site .sname")].map((n) => n.textContent);
    expect(names).toEqual(["테스트 자리 2", "테스트 자리 1"]);
    expect(screen.getByText("상위 3개 밖")).toBeTruthy();
    choose(1); choose(2);
    fireEvent.click(screen.getByRole("button", { name: "선택한 2곳 비교" }));
    expect(rowValue(comparison(), "카페·디저트 자리 점수").textContent).toContain("0.3");
    expect(rowValue(comparison(), "건물 대표 업종").textContent).toContain("직전 테스트 업종");
    expect(within(comparison()).queryByRole("row", { name: /^직전 업종/ })).toBeNull();
  });

  it("모델 밖 업종은 자리 점수를 짓지 않고 사유를 적으며 원래 순서를 지킨다", async () => {
    mountRanked({ district_id: "garosugil", industry: "beauty", model_covered: false, unavailable_reason: "추천 모델이 다루지 않는 업종",
      sites: [ranked(2, null), ranked(1, null)], unit_count: 2, matched_count: 2, match_radius_m: 400, note: "" });
    await screen.findByText(/미용·네일 자리 점수 없음 — 추천 모델이 다루지 않는 업종/);
    expect([...document.querySelectorAll(".site .sname")].map((n) => n.textContent)).toEqual(["테스트 자리 1", "테스트 자리 2"]);
  });

  it("상세 카드 상권 비교 담기는 기존 트레이와 같은 상태다 · 검색어 링크는 측정하지 않았다고 밝힌다", async () => {
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil", { name: "가로수길" })] },
      { match: /\/garosugil\/platform$/, body: { ...profile("garosugil", []), identity: { ...profile("garosugil", []).identity!, keywords: { words: [{ word: "맛집", n: 3 }], dropped: 0, scanned: 3 } } } },
    ]);
    render(<PlatformConsole />);
    fireEvent.click(await screen.findByRole("button", { name: "+ 이 상권 비교에 담기" }));
    const tray = screen.getByRole("group", { name: "상권 비교" });
    expect(within(tray).getByRole("button", { name: "✓ 상권 비교에 담음" })).toBeTruthy();
    expect(await screen.findByText(/어떤 단어가 알고리즘에 유리한지는 측정하지 않았습니다/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "인스타 태그" }).getAttribute("href")).toContain("/explore/tags/");
    expect(screen.getByRole("link", { name: "네이버 블로그" }).getAttribute("href")).toContain(encodeURIComponent("가로수길 맛집"));
    expect(screen.queryByText(/연결 전이라/)).toBeNull();   // 인스타 칸이 없거나 연결 전 — 「연결 전」 안내를 하지 않는다(11-28 사용자 지시)
  });

  it("인스타그램(2026-11-22) — 수집된 상권만 결론 줄에 최근 24시간 표본을 더하고, 수집 전이면 아무것도 더하지 않는다", async () => {
    const ig = { hashtag: "가로수길", connected: true, source: "합성 인스타 출처", built_at: "2026-11-22T00:00:00+00:00", window: "최근 24시간",
      stale_after_days: 30, api_version: "v27.0", shared_with: [] };
    const withIg = (instagram: object) => ({ ...profile("garosugil", []), identity: { ...profile("garosugil", []).identity!,
      keywords: { words: [{ word: "맛집", n: 3 }], dropped: 0, scanned: 3 }, instagram } });
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil", { name: "가로수길" })] },
      { match: /\/garosugil\/platform$/, body: withIg({ ...ig, status: "collected", collected_at: "2026-11-21T00:00:00+00:00",
        recent_24h: 200, recent_capped: true, top_n: 50, top_likes_median: 10, top_likes_hidden: 0, top_comments_median: 1,
        media_mix: { IMAGE: 1 }, co_tags: [] }) },
    ]);
    const view = render(<PlatformConsole />);
    expect(await screen.findByText(/인스타 #가로수길 최근 24시간/)).toBeTruthy();
    expect(document.body.textContent).toContain("200건 이상");
    expect(screen.getByText(/인스타그램 수치는 「상권 특성 자세히 보기」의 인스타그램 칸에 있어요/)).toBeTruthy();
    view.unmount();
    cleanup();
    installFetchStub([
      { match: /\/commercial-districts$/, body: [district("garosugil", { name: "가로수길" })] },
      { match: /\/garosugil\/platform$/, body: withIg({ ...ig, connected: false, status: "pending" }) },
    ]);
    render(<PlatformConsole />);
    expect(await screen.findByRole("link", { name: "인스타 태그" })).toBeTruthy();       // 화면이 그려진 뒤에 본다(검색어 링크 칸)
    expect(screen.queryByText(/연결 전이라/)).toBeNull();                                // 연결 전 — 카드에도 검색어 칸에도 「연결 전」 안내가 없다(11-28)
    expect(screen.queryByText(/인스타 #가로수길 최근 24시간/)).toBeNull();               // 수집 전 — 결론 줄에 지어 넣지 않는다
    expect(screen.queryByRole("region", { name: "인스타그램" })).toBeNull();            // 연결 전 — 빈 인스타그램 카드를 그리지 않는다(11-28)
  });
});
