/**
 * MapShell(「Page」 탭) 회귀 그물.
 *
 * 이 화면은 지도 위에 4개 레이어(공실·유동인구·임대시세·인구밀도)를 갈아끼운다. 지도는
 * MapHost 소유라 탭을 옮겨도 죽지 않는다 — 그래서 **걷는 쪽을 빠뜨리면 아무도 모른다.**
 * 이전 거점의 건물 폴리곤 840~1,443개가 새 거점 위에 그대로 남아도 지도는 잘 그려진다.
 *
 * 보는 것 셋:
 *   1. 거점 전환 시 이전 거점의 오버레이·줌 리스너가 걷히는가
 *   2. 레이어별로 부르는 API 경로가 기대와 맞는가 — 보고 있지도 않은 레이어를 미리 부르지 않는가
 *   3. 사이드패널이 실측일 때 / 백엔드가 없을 때 각각 무엇을 그리는가
 */
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import MapShell, { PIN_MAX_ZOOM } from "@/pages/MapShell";
import { byVacancyFirst } from "@/lib/buildingOrder";
import { DEFAULT_ZOOM } from "@/components/MapHost";
import { installFetchStub, type FetchStub, type Route } from "@/test/fetchStub";
import { installNaverStub, removeNaverStub, type NaverStub } from "@/test/naverStub";
import { renderOnMap } from "@/test/renderMap";
import { goToStep, stepTitle } from "@/test/planSteps";

// 한 페이지씩(2026-11-30 · 6-2) 단계 제목 — 건물을 고르면 「빈 층」으로 넘어가고, 나머지는 「다음」으로 간다
const STEP = { list: "어느 건물을 볼까요?", floors: "이 건물의 어느 층이 비었어요?", look: "눈으로 확인해 볼까요?", compare: "후보를 나란히 볼까요?", done: "이 자리로 정할까요?" } as const;
import { buildings, district, rentHeatmap, rentListing } from "@/test/fixtures";
import type { IndustryOption, RentHeatmap } from "@/lib/api";
import { useListed } from "@/components/plan/usePlanMap";
import { usePointed } from "@/components/stage/pointedPlace";
import { createPageWorkspace } from "@/lib/workspaceState";
import { FLOW_KEY, loadFlow } from "@/flow/state";
import { clearCosts } from "@/lib/needSales";
import { clearPlaceMarks, contractMarks, visitMarks } from "@/lib/placeMarks";

vi.mock("@/lib/naverMap", () => ({
  loadNaverMaps: () => Promise.resolve(),
  describeNaverMapError: (e: unknown) => String(e),
}));
/** 무대가 상가 건물을 그리는가 · 네이버의 이름이 그 위에 따로 떠 있는가 — 이 화면은 듣기만 한다 */
const stage = vi.hoisted(() => ({ shown: false, over: false }));
vi.mock("@/components/plan/usePlanMap", async (load) => ({
  ...(await load<typeof import("@/components/plan/usePlanMap")>()), usePlanShown: () => stage.shown, useNamesOver: () => stage.over,
}));

const HUBS = [
  district("garosugil", { name: "가로수길" }),
  district("yeonnam", { name: "연남동", gu: "마포구" }),
  // 합성 거점은 건물 폴리곤이 없다 — 이 화면의 목록에 들어오면 안 된다.
  district("synthetic-hub", { name: "합성거점", vacancy_source: "synthetic" }),
];

const GAROSU_BUILDINGS = buildings([
  { id: "g1", name: "가로수 A", status: "empty" },
  { id: "g2", name: "가로수 B", status: "full" },
  { id: "g3", name: "가로수 C", status: "high" },
]);
const YEONNAM_BUILDINGS = buildings([
  { id: "y1", name: "연남 A", status: "empty" },
  { id: "y2", name: "연남 B", status: "partial" },
]);

let naver: NaverStub;
let api: FetchStub;

function mountClassified() {
  const fc = buildings([
    { id: "c0", name: "근거없음", status: "empty" }, { id: "c1", name: "확정", status: "partial" },
    { id: "c2", name: "의심", status: "high" }, { id: "c3", name: "만실", status: "full" },
  ]);
  const cls = ["unknown", "confirmed", "probable", "full"] as const;
  fc.features.forEach((f, i) => { f.properties.vac_class = cls[i]; });
  api = installFetchStub([
    { match: /\/api\/v1\/commercial-districts$/, body: HUBS },
    { match: /\/api\/v1\/heatmap\/rent\?district=/, body: rentHeatmap("garosugil") },
    { match: /\/api\/v1\/heatmap\/buildings\?district=/, body: fc },
  ]);
  openAtList();
  renderOnMap(<MapShell />);
}

/** 한 페이지씩(2026-11-30 · 6-2): 첫 단계 「어느 건물을 볼까요?」에 조건 · 목록이 같이 있다. 건물을 고르면 「빈 층」 단계로 넘어간다 */
function openAtList() { window.history.replaceState(null, "", "#/explore?track=page"); }

/** `withBuildings: false` 면 /heatmap/buildings 가 404 → 화면이 로컬 샘플로 폴백한다. */
function mount(opts: { withBuildings?: boolean; onShowMap?: () => void; rent?: RentHeatmap; floorVac?: unknown; startupFit?: unknown; footCells?: unknown[]; workspace?: ReturnType<typeof createPageWorkspace>; onReview?: (selection: { districtId: string; buildingId: string; buildingName: string }) => void; more?: Route[]; industries?: IndustryOption[]; workKey?: string } = {}) {
  const routes: Route[] = [
    ...(opts.more ?? []),
    ...(opts.floorVac ? [{ match: /\/api\/v1\/commercial-districts\/garosugil\/floor-vacancies\?/, body: opts.floorVac }] : []),
    ...(opts.startupFit ? [{ match: /\/api\/v1\/commercial-districts\/garosugil\/startup-fit\?detail=false$/, body: opts.startupFit }] : []),
    { match: /\/api\/v1\/commercial-districts$/, body: HUBS },
    { match: /\/api\/v1\/heatmap\/rent\?district=/, body: opts.rent ?? rentHeatmap("garosugil") },
    {
      match: /\/api\/v1\/heatmap\/footfall\?/,
      body: {
        district: "garosugil", footfall_source: "flpop_jipgyegu", resolution: "jipgyegu",
        oa_count: 26, trdar_count: 0, hour: 18, band: "x", band_label: "18시",
        time_source: "jipgyegu_hourly", daytype: "weekday", share_basis: "hour24",
        hour_share: 0.05, unit: "명", min: 94.2, max: 10820.5, note: "", cells: opts.footCells ?? [],
      },
    },
  ];
  if (opts.withBuildings !== false) {
    routes.push(
      { match: /\/api\/v1\/heatmap\/buildings\?district=garosugil/, body: GAROSU_BUILDINGS },
      { match: /\/api\/v1\/heatmap\/buildings\?district=yeonnam/, body: YEONNAM_BUILDINGS },
    );
  }
  api = installFetchStub(routes);
  openAtList();
  return renderOnMap(<MapShell onReview={opts.onReview} onShowMap={opts.onShowMap} industries={opts.industries} workKey={opts.workKey} {...(opts.workspace && { workspace: opts.workspace, onWorkspaceChange: () => {} })} />);
}

beforeEach(() => { naver = installNaverStub(); stage.shown = stage.over = false; });
// ⚠ 순서가 중요하다 — 남아 있던 패시브 이펙트를 cleanup 으로 먼저 흘려보낸 **뒤에** SDK 를
//   걷는다. 반대로 하면 언마운트 도중 화면 코드가 `window.naver` 를 못 찾고 죽는다.
afterEach(() => { cleanup(); removeNaverStub(); window.history.replaceState(null, "", "#/explore?track=page"); });

const hubSelect = () => screen.getByRole("combobox", { name: "상권 선택" });

/** 목록이 설 때까지 — 상권 목록이 와서 지도가 자리를 옮기고 임대료가 온 뒤에 선다. 느린 화면에서는 머리글 · 지도 도형이 먼저다 */
const listShown = () => waitFor(() => expect(document.querySelector(".sp-list")?.getAttribute("aria-busy")).toBe("false"));

/**
 * **폴리곤 모드로 들어간다** — 건물마다 도형이 하나씩 필요한 테스트용.
 *
 * 2026-09-13 부터 앱 기본 줌(DEFAULT_ZOOM=16)은 **점 모드**다(PIN_MAX_ZOOM=16 이하).
 * 그전에는 경계가 15 라 기본 화면이 폴리곤이었고 테스트도 그냥 마운트만 하면 됐다.
 * 이제는 확대해야 한다 — 안 그러면 공실의심(empty)만 그려져 수가 안 맞는다.
 */
async function polygonMode() {
  await waitFor(() => expect(naver.map()).not.toBeNull());
  const map = naver.map()!;
  map.setZoom(PIN_MAX_ZOOM + 1);
  naver.emit(map, "zoom_changed");
}

describe("MapShell — 한 페이지씩(2026-11-30 · 화면설계서 6판 6-2)", () => {
  const TITLES = [STEP.list, STEP.floors, "이 층에 내 업종이 들어갈 수 있어요?", "어떻게 오고, 주변엔 뭐가 있어요?", STEP.look, STEP.compare, STEP.done];

  it("일곱 단계가 이 순서로 이어지고, 건물을 고르기 전에는 「이 건물 보기」가 잠긴다 — 건물을 고르면 「빈 층」으로 넘어간다", async () => {
    mount();
    await screen.findByRole("button", { name: "가로수 A 후보 저장" });
    expect(screen.getByRole("heading", { level: 2, name: TITLES[0] })).toBeTruthy();
    expect(screen.getByText("1 / 7")).toBeTruthy();
    // 조건(상권 · 검색 · 공실 상태 · 층)과 목록은 한 단계다 — 조건을 바꾸면 목록 · 지도가 바로 따라간다
    expect(screen.getByRole("combobox", { name: "공실 상태 필터" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "건물 검색" })).toBeTruthy();
    expect((document.querySelector(".stepflow-next") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("건물을 골라 주세요")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^가로수 A 카페/ }));
    expect(await screen.findByRole("heading", { level: 2, name: TITLES[1] })).toBeTruthy();
    for (let i = 2; i < TITLES.length; i++) {
      await goToStep(TITLES[i]);
      expect(screen.getByText(`${i + 1} / 7`)).toBeTruthy();
    }
  });

  it("「← 건물 목록」으로 선택을 풀면 건물 고르기로 돌아오고, 고르기 전의 상세 단계는 건물부터 고르라고 말한다", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /^가로수 A 카페/ }));
    await screen.findByRole("heading", { level: 2, name: STEP.floors });
    fireEvent.click(screen.getByRole("button", { name: "← 건물 목록" }));
    expect(await screen.findByRole("heading", { level: 2, name: STEP.list })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^가로수 A 카페/ }).getAttribute("aria-pressed")).toBe("false");
  });

  it("건물을 고른 채로 건너오면 목록을 받는 동안 건물부터 고르라고 하지 않는다 — Platform 의 지도 · 3D 에서 건물을 눌렀을 때", async () => {
    let arrive!: (list: unknown) => void;
    api = installFetchStub([
      { match: /\/api\/v1\/commercial-districts$/, body: HUBS },
      { match: /\/api\/v1\/heatmap\/buildings\?district=/, body: () => new Promise((done) => { arrive = done; }) },
    ]);
    window.history.replaceState(null, "", "#/explore?track=page&district=garosugil&step=2");
    renderOnMap(<MapShell workspace={{ ...createPageWorkspace(), selectedId: "g1" }} onWorkspaceChange={() => {}} />);
    expect(await screen.findByText("고른 건물을 불러오는 중이에요.")).toBeTruthy();
    expect(screen.queryByText(/먼저 건물을 골라 주세요/)).toBeNull();
    arrive(GAROSU_BUILDINGS);
    expect(await screen.findByRole("button", { name: "← 건물 목록" })).toBeTruthy();
    expect(screen.queryByText("고른 건물을 불러오는 중이에요.")).toBeNull();
  });

  it("한 페이지씩 화면은 지도를 가운데 두고 단계 패널 한 칸만 오른쪽에 세운다 — 왼쪽 칸은 비어 지도가 그 폭을 쓴다", async () => {
    mount();
    await screen.findByRole("button", { name: "가로수 A 후보 저장" });
    expect(document.querySelector(".maphost")!.className).toMatch(/mh-no-left/);
    expect(document.querySelector(".mh-right .stepflow")).not.toBeNull();
    expect(document.querySelector(".mh-left")!.childElementCount).toBe(0);
  });

  it("건물을 고르면(지도 핀 · 목록) 접혀 있던 휴대폰 시트가 반으로 올라온다 — 이미 반 · 전체면 그대로", async () => {
    mount();
    await screen.findByRole("button", { name: "가로수 A 후보 저장" });
    const grab = () => screen.getByRole("button", { name: /시트 높이 바꾸기/ });
    const sheet = () => [...document.querySelector(".maphost")!.classList].find((c) => c.startsWith("is-sheet-"));
    fireEvent.click(grab()); fireEvent.click(grab());       // 반 → 전체 → 접힘
    expect(sheet()).toBe("is-sheet-peek");
    fireEvent.click(screen.getByRole("button", { name: /^가로수 A 카페/ }));
    await waitFor(() => expect(sheet()).toBe("is-sheet-half"));
  });

  it("주 버튼은 입점 희망서(Proposal)로 잇는다 — 샘플 자료는 잠그고 이유를 말한다(D2)", async () => {
    const review = vi.fn();
    mount({ onReview: review });
    fireEvent.click(await screen.findByRole("button", { name: /^가로수 A 카페/ }));
    await goToStep(STEP.done);
    const cta = screen.getByRole("button", { name: "이 자리로 입점 희망서 쓰기" }) as HTMLButtonElement;
    expect(cta.disabled).toBe(false);
    expect(screen.queryByRole("button", { name: /비용 확인/ })).toBeNull();
    fireEvent.click(cta);
    expect(review).toHaveBeenCalledWith({ districtId: "garosugil", buildingId: "g1", buildingName: "가로수 A" });
  });
});

describe("MapShell — 후보 탐색과 비교", () => {
  beforeEach(() => {
    // jsdom에는 dialog의 top-layer 구현이 없다. 열림 상태만 재현한다.
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
  });

  it("후보와 메모가 화면 재방문 후에도 복원되고 인쇄 자료에 출처가 표시된다", async () => {
    const first = mount();
    fireEvent.click(await screen.findByRole("button", { name: "가로수 A 후보 저장" }));
    fireEvent.click(screen.getByRole("button", { name: "후보 비교" }));
    fireEvent.change(screen.getByRole("textbox", { name: "가로수 A 선택 이유" }), { target: { value: "답사 후 동선 확인" } });
    first.unmount();
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "후보 비교" }));
    expect((screen.getByRole("textbox", { name: "가로수 A 선택 이유" }) as HTMLTextAreaElement).value).toBe("답사 후 동선 확인");
    const printable = document.querySelector(".candidate-print")!;
    expect(printable.textContent).toContain("원천 기준일: 확인되지 않음");
    expect(printable.textContent).toContain("사용자 직접 입력");
    expect(printable.textContent).toContain("건물 공실 API");
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "검토 자료 인쇄 / PDF 저장" }));
    expect(print).toHaveBeenCalledOnce();
  });

  it("같은 건물의 층 두 개를 별도 후보로 저장한다", async () => {
    mount({ rent: rentHeatmap("garosugil", [
      rentListing("g1", 1, { id: "f1", floor: 1, floor_label: "1F" }),
      rentListing("g1", 2, { id: "f2", floor: 2, floor_label: "2F" }),
    ]) });
    fireEvent.click((await screen.findByText("가로수 A")).closest("button")!);
    fireEvent.click(await screen.findByRole("button", { name: "가로수 A 1F 후보 저장" }));
    fireEvent.click(screen.getByRole("button", { name: "가로수 A 2F 후보 저장" }));
    await goToStep(STEP.compare);
    fireEvent.click(screen.getByRole("button", { name: "후보 비교" }));
    expect(screen.getByRole("columnheader", { name: "가로수 A · 1F" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "가로수 A · 2F" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "후보 비교 닫기" }));
    // 「저장한 후보만」 거르기는 건물 목록 단계에 있다
    while (!screen.queryByRole("heading", { level: 2, name: STEP.list })) fireEvent.click(screen.getByRole("button", { name: "이전 단계" }));
    fireEvent.click(screen.getByRole("button", { name: "저장한 후보 2" }));
    expect(screen.getAllByText("가로수 A").length).toBeGreaterThan(0);
    expect(screen.queryByText("가로수 B")).toBeNull();
  });

  it("검색과 상태 조건이 목록과 지도에 함께 적용되고 초기화된다", async () => {
    mount();
    await polygonMode();
    await waitFor(() => expect(naver.live()).toHaveLength(3));
    await listShown();
    fireEvent.change(screen.getByRole("combobox", { name: "공실 상태 필터" }), { target: { value: "empty" } });
    expect(screen.queryByText("가로수 B")).toBeNull();
    await waitFor(() => expect(naver.live()).toHaveLength(1));
    fireEvent.change(screen.getByRole("textbox", { name: "건물 검색" }), { target: { value: "찾을 수 없는 건물" } });
    expect(screen.getByText("조건에 맞는 건물이 없습니다")).toBeTruthy();
    await waitFor(() => expect(naver.live()).toHaveLength(0));
    fireEvent.click(screen.getByRole("button", { name: "조건 초기화" }));
    await waitFor(() => expect(naver.live()).toHaveLength(3));
  });

  it("후보 저장·비교가 동일한 건물과 출처를 유지하며 메모를 편집한다", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "가로수 A 후보 저장" }));
    fireEvent.click(screen.getByRole("button", { name: "가로수 C 후보 저장" }));
    fireEvent.click(screen.getByRole("button", { name: "후보 비교" }));
    const dialog = within(screen.getByRole("dialog", { name: "가로수길에서 고른 자리" }));
    expect(dialog.getByRole("columnheader", { name: "가로수 A" })).toBeTruthy();
    expect(dialog.queryByRole("columnheader", { name: "가로수 B" })).toBeNull();
    expect(dialog.getByText(/건축물대장과 상가정보로 본 공실 추정/)).toBeTruthy();
    fireEvent.change(dialog.getByRole("textbox", { name: "가로수 A 선택 이유" }), { target: { value: "입구 동선 답사" } });
    fireEvent.click(dialog.getByRole("button", { name: "후보 비교 닫기" }));
    fireEvent.click(screen.getByRole("button", { name: "후보 비교" }));
    expect((screen.getByRole("textbox", { name: "가로수 A 선택 이유" }) as HTMLTextAreaElement).value).toBe("입구 동선 답사");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "가로수 A 후보 해제" }));
    expect(within(screen.getByRole("dialog")).queryByRole("columnheader", { name: "가로수 A" })).toBeNull();
  });

  it("거점별 후보를 섞지 않고 원래 거점으로 돌아오면 저장 상태를 복원한다", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "가로수 A 후보 저장" }));
    fireEvent.change(hubSelect(), { target: { value: "yeonnam" } });
    await screen.findByText("연남 A");
    expect(screen.getByText("저장한 후보 0/3")).toBeTruthy();
    fireEvent.change(hubSelect(), { target: { value: "garosugil" } });
    expect(await screen.findByRole("button", { name: "가로수 A 후보 해제" })).toBeTruthy();
  });

  it("입점 검토에는 건물 식별자만 넘기고 샘플 자료는 넘기지 않는다", async () => {
    const review = vi.fn();
    const view = mount({ onReview: review });
    fireEvent.click(await screen.findByRole("button", { name: /^가로수 A 카페/ }));
    await goToStep(STEP.done);
    fireEvent.click(screen.getByRole("button", { name: "이 자리로 입점 희망서 쓰기" }));
    expect(review).toHaveBeenCalledWith({ districtId: "garosugil", buildingId: "g1", buildingName: "가로수 A" });
    view.unmount();
    mount({ withBuildings: false, onReview: review });
    // 샘플 자료는 후보 저장도 잠겨 있다(목록 카드의 저장 버튼)
    expect((await screen.findByRole("button", { name: "가로수길 A빌딩 후보 저장" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(await screen.findByRole("button", { name: /^가로수길 A빌딩 의류/ }));
    await goToStep(STEP.done);
    // 샘플 자료는 입점 희망서로 이어갈 수 없다 — 버튼이 잠기고 이유를 말한다
    expect((screen.getByRole("button", { name: "이 자리로 입점 희망서 쓰기" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("샘플 자료는 입점 희망서로 이어갈 수 없어요")).toBeTruthy();
    expect(review).toHaveBeenCalledTimes(1);
  });
});

describe("MapShell — API 경로", () => {
  it("마운트하면 목록·건물·임대만 부른다 — 보고 있지 않은 레이어는 부르지 않는다", async () => {
    mount();

    await waitFor(() =>
      expect(api.count(/\/heatmap\/buildings\?district=garosugil$/)).toBe(1));
    expect(api.count(/commercial-districts$/)).toBe(1);
    expect(api.count(/\/heatmap\/rent\?district=garosugil$/)).toBe(1);
    // 유동·밀도는 그 레이어를 눌렀을 때만 — 거점 전환마다 3번씩 부를 이유가 없다.
    expect(api.count(/\/heatmap\/footfall/)).toBe(0);
    expect(api.count(/\/heatmap\/density/)).toBe(0);
  });

  it("24시간 곡선·임대 추이는 그 레이어를 눌러야 부르고, 평일·주말이 질의를 바꾼다", async () => {
    mount();
    await waitFor(() => expect(api.count(/\/heatmap\/buildings/)).toBe(1));
    expect(api.count(/hourly-profile/)).toBe(0);
    expect(api.count(/rent-history/)).toBe(0);
    const layers = screen.getByRole("group", { name: "지도 데이터 레이어" });
    fireEvent.click(within(layers).getByRole("button", { name: "유동인구" }));
    await waitFor(() => expect(api.count(/hourly-profile\?district=garosugil&daytype=weekday/)).toBe(1));
    fireEvent.click(screen.getByRole("button", { name: "주말" }));
    await waitFor(() => expect(api.count(/hourly-profile\?district=garosugil&daytype=weekend/)).toBe(1));
    await waitFor(() => expect(api.count(/\/heatmap\/footfall\?.*daytype=weekend/)).toBe(1));
    // 라우트 없음 = 404 = 서울 밖 — 칸을 지우지 않고 사유를 적는다.
    expect(await screen.findByText("서울만 제공")).toBeTruthy();
    fireEvent.click(within(layers).getByRole("button", { name: "임대시세" }));
    await waitFor(() => expect(api.count(/rent-history/)).toBe(1));
  });

  it("3D 를 보는 동안 레이어 단추를 누르면 지도로 돌아가 그 자료를 보인다", async () => {
    const onShowMap = vi.fn();
    mount({ onShowMap });
    const layers = await screen.findByRole("group", { name: "지도 데이터 레이어" });
    fireEvent.click(within(layers).getByRole("button", { name: "유동인구" }));
    expect(onShowMap).toHaveBeenCalledTimes(1);
    expect(within(layers).getByRole("button", { name: "유동인구" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("3분류가 오면 필터·범례·점이 3분류를 따르고, 자료 없음은 공실 점으로 찍지 않는다", async () => {
    mountClassified();
    await screen.findByRole("option", { name: "공실확정" });
    const options = within(screen.getByRole("combobox", { name: "공실 상태 필터" })).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["전체 상태", "공실확정", "공실의심", "만실", "자료 없음"]);
    await waitFor(() => expect(naver.live().filter((m) => m.kind === "Marker")).toHaveLength(2));
    // 근거 없는 건물은 status 가 empty 라도 목록 맨 뒤다.
    await listShown();
    const names = screen.getAllByRole("button", { pressed: false }).map((b) => b.querySelector(".b-name")?.textContent).filter(Boolean);
    expect(names).toEqual(["확정", "의심", "만실", "근거없음"]);
    fireEvent.change(screen.getByRole("combobox", { name: "공실 상태 필터" }), { target: { value: "unknown" } });
    expect(await screen.findByText("1", { selector: "strong" })).toBeTruthy();
  });

  it("3D 트윈은 건물 상세에서 눌러야 받는다 — 첫 렌더에 트윈 fetch 가 없다", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /^가로수 A 카페/, pressed: false }));
    await goToStep(STEP.look);
    // 2026-12-24 · 25 사용자 요청으로 바꾼 단추 이름 둘 — 여는 곳은 그대로다(3D 대화상자 · 카카오맵 거리뷰 새 창)
    expect(await screen.findByRole("button", { name: "공실에 관한 정보 보기" })).toBeTruthy();
    const street = screen.getByRole("link", { name: /^거리뷰 · 주변 교통정보 보기/ });
    expect(street.getAttribute("href")).toContain("map.kakao.com");
    expect(street.getAttribute("target")).toBe("_blank");
    expect(api.count(/\/twin/)).toBe(0);
  });

  it("유동인구 레이어를 눌러야 그때 시간대 질의가 나간다", async () => {
    mount();
    await waitFor(() => expect(api.count(/\/heatmap\/buildings/)).toBe(1));

    fireEvent.click(screen.getByRole("button", { name: "유동인구" }));

    await waitFor(() => expect(api.count(/\/heatmap\/footfall/)).toBe(1));
    // 슬라이더 기본값 18시가 **실제 질의에 들어간다**(2026-08-23 이전엔 장식이었다).
    expect(api.matching(/\/heatmap\/footfall/)[0].url)
      .toBe("/api/v1/heatmap/footfall?district=garosugil&hour=18&daytype=weekday");
  });

  it("유동인구는 구획마다 한 색의 단계로 칠하고, 눈금 양 끝에 사람 수를 적는다 — 유난히 큰 구획 하나가 나머지를 한 색으로 뭉개지 않는다(2026-12-24)", async () => {
    const cell = (j: number, v: number) => ({ i: 0, j, lat: 37.51, lng: 127.01 + j * 0.001, c_lat: 37.5105, c_lng: 127.0105 + j * 0.001, dlat: 0.0009, dlng: 0.001, v });
    mount({ footCells: [cell(0, 94.2), cell(1, 416), cell(2, 416), cell(3, 900), cell(4, 2100), cell(5, 10820.5)] });
    fireEvent.click(await screen.findByRole("button", { name: "유동인구" }));
    await waitFor(() => expect(naver.live().filter((o) => o.kind === "Polygon")).toHaveLength(6));
    const colors = naver.live().filter((o) => o.kind === "Polygon").map((o) => o.options.fillColor);
    expect(colors[1]).toBe(colors[2]);                 // 값이 같으면 색도 같다
    expect(new Set(colors).size).toBe(5);              // 서로 다른 값 다섯은 서로 다른 색 다섯이다
    const key = document.querySelector(".legend .heat-key")!;
    expect(key.textContent).toBe("94명10,821명");
    expect(key.querySelectorAll("i")).toHaveLength(5);
  });

  it("실측(gold) 거점만 고를 수 있다 — 합성 거점은 건물 폴리곤이 없어 빈 지도가 된다", async () => {
    mount();
    await waitFor(() => expect(api.count(/\/heatmap\/buildings/)).toBe(1));
    await listShown();

    const options = Array.from(hubSelect().querySelectorAll("option")).map((o) => o.value);
    expect(options).toEqual(["garosugil", "yeonnam"]);
  });
});

/**
 * 임대시세 = **금액** (2026-09-13).
 * 종전에는 100m 격자를 초록 5단계로 칠했다 — "진한 곳이 비싸다"만 있고 "얼마냐"가 없었다.
 * 이 그물이 잡는 회귀: 금액 칩 대신 색 칸(Polygon)이 돌아오는 것, 층별 표·건물 상세에서
 * 금액이 사라지는 것, 추정(probable) 공실이 확정과 같은 모양으로 그려지는 것.
 */
describe("MapShell — 임대시세는 금액으로 말한다", () => {
  const RENT = rentHeatmap("garosugil", [
    rentListing("g1", 0, { monthly_rent: 740 }),
    rentListing("g3", 2, { id: "vfu-g3-2", floor: 2, floor_label: "2F", monthly_rent: 333, rent_per_pyeong: 11.1, certainty: "probable" }),
  ]);
  const chips = () => naver.live().filter((o) => o.kind === "Marker")
    .map((o) => String((o.options.icon as { content?: string } | undefined)?.content ?? ""));

  it("격자를 칠하지 않고 층별 평당 표와 금액 칩을 건다", async () => {
    mount({ rent: RENT });
    await screen.findByText("가로수 A");
    fireEvent.click(screen.getByRole("button", { name: "임대시세" }));

    // 패널의 첫 답 — 층마다 평당 월 얼마.
    const table = await screen.findByLabelText("층별 평당 월 임대료");
    expect(within(table).getByText("24.7만")).toBeTruthy();
    expect(within(table).getByText("11.1만")).toBeTruthy();
    expect(table.textContent).toContain("보증금·권리금·관리비 제외");

    // 기본 줌(점 모드 축척)에서는 묶음 칩 하나 — 두 매물의 금액 범위와 개수를 글자로 말한다.
    await waitFor(() => expect(chips()).toHaveLength(1));
    expect(chips()[0]).toContain("월 333만~740만");
    expect(chips()[0]).toContain("2곳");
    // 색 칸(격자)은 한 장도 없다.
    expect(naver.live().filter((o) => o.kind === "Polygon")).toHaveLength(0);
  });

  it("확대하면 건물마다 가장 싼 빈 층 금액을 걸고, 추정 공실은 점선이다", async () => {
    mount({ rent: RENT });
    await screen.findByText("가로수 A");
    fireEvent.click(screen.getByRole("button", { name: "임대시세" }));
    await polygonMode();

    await waitFor(() => expect(chips()).toHaveLength(2));
    const g1 = chips().find((c) => c.includes("월 740만"))!;
    const g3 = chips().find((c) => c.includes("월 333만"))!;
    expect(g1).toContain("solid");
    expect(g3).toContain("dashed");
    // 목록 줄에도 같은 금액이 붙는다 — 지도와 목록이 다른 숫자를 말하면 둘 다 못 믿는다.
    expect([...document.querySelectorAll(".b-rent")].map((el) => el.textContent)).toEqual(["740만원 1F 월세 추정", "333만원 2F 월세 추정"]);
  });

  it("건물을 고르면 층마다 월 임대료를 표로 보여주고, 레이어는 임대시세에 머문다", async () => {
    mount({ rent: RENT });
    await screen.findByText("가로수 C");
    fireEvent.click(screen.getByRole("button", { name: "임대시세" }));
    fireEvent.click(screen.getByRole("button", { name: /^가로수 C 카페/ }));

    expect(await screen.findByText("빈 층 임대료", { exact: false, selector: ".b-rec-h" })).toBeTruthy();
    // 목록 줄에도 "333만원"이 있으므로 상세 표 안에서만 찾는다.
    const row = within(screen.getByRole("table")).getByText("333만원").closest("tr")!;
    expect(row.className).toContain("is-probable");
    expect(within(row).getByText(/추정/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "임대시세" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("빈 층 임대료 표에서 층을 고르면 입점 검토가 그 층 매물로 넘어간다(2026-11-10 · 12-01 층 고르기 이름은 「고르기」 — 비용 계산(Plan)은 화면에서 숨김)", async () => {
    const review = vi.fn();
    mount({ rent: RENT, onReview: review });
    await screen.findByText("가로수 C");
    fireEvent.click(screen.getByRole("button", { name: /^가로수 C 카페/ }));
    expect(await screen.findByText(/고르지 않으면 건물 기준입니다/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "2F 고르기" }));
    expect((screen.getByRole("radio", { name: "2F 고르기" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/로 이어갑니다/).textContent).toContain("2F");
    await goToStep(STEP.done);
    expect(document.querySelector(".b-seat")!.textContent).toMatch(/^자리가로수 C 2F, .*월세 추정/);
    fireEvent.click(screen.getByRole("button", { name: "이 자리로 입점 희망서 쓰기" }));
    expect(review).toHaveBeenLastCalledWith({ districtId: "garosugil", buildingId: "g3", buildingName: "가로수 C", unitId: "vfu-g3-2" });
    // 층 선택을 풀면 종전대로 건물 기준 — 「빈 층」 단계로 돌아가 풀고 다시 이어간다
    fireEvent.click(screen.getByRole("button", { name: "이전 단계" }));
    fireEvent.click(screen.getByRole("button", { name: "이전 단계" }));
    fireEvent.click(screen.getByRole("button", { name: "이전 단계" }));
    fireEvent.click(screen.getByRole("button", { name: "이전 단계" }));
    fireEvent.click(screen.getByRole("button", { name: "이전 단계" }));
    expect(screen.getByRole("heading", { level: 2, name: STEP.floors })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "층 선택 해제" }));
    await goToStep(STEP.done);
    fireEvent.click(screen.getByRole("button", { name: "이 자리로 입점 희망서 쓰기" }));
    expect(review).toHaveBeenLastCalledWith({ districtId: "garosugil", buildingId: "g3", buildingName: "가로수 C" });
  });

  // 층 매물 목록(테스트 전용 합성) — g1: 1층 빈 층 · g3: 2층 · 4층(추정). g2 는 빈 층 없음
  const floorUnit = (pnu: string, floor: number, certainty: "confirmed" | "probable" = "confirmed") => ({
    id: `vfu-${pnu}-${floor}`, building_id: pnu, pnu, bldgs_on_pnu: 1, n: pnu, lat: 37.52, lng: 127.02, floor, floor_label: `${floor}F`,
    certainty, area: 30, area_m2: 99, purps: "제1종근린생활시설", bld_floors: 5, com_floors: [], occ_floors: [], unknown_n: 0, was: "" });
  const FLOOR_VAC = { district_id: "garosugil", total: 3, counts: { confirmed: 2, probable: 1 }, counts_all: {}, by_floor: { 1: 1, 2: 1, 4: 1 },
    units: [floorUnit("g1", 1), floorUnit("g3", 2), floorUnit("g3", 4, "probable")] };

  it("층별 필터 — 고른 층에 빈 층이 있는 건물만 목록 · 지도에 남고, 처음 고를 때만 층 목록을 부른다(2026-11-10)", async () => {
    mount({ floorVac: FLOOR_VAC });
    await screen.findByText("가로수 A");
    expect(api.count(/floor-vacancies/)).toBe(0);                    // 첫 화면은 부르지 않는다
    const floorSelect = screen.getByRole("combobox", { name: "층별 공실 필터" });
    fireEvent.change(floorSelect, { target: { value: "1" } });
    await waitFor(() => expect(screen.queryByRole("button", { name: /^가로수 C 카페/ })).toBeNull());
    expect(screen.getByRole("button", { name: /^가로수 A 카페/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^가로수 B 카페/ })).toBeNull();
    expect(screen.getByText(/1층에 빈 층\(확정 · 추정\)이 있는 건물만/)).toBeTruthy();
    // 고른 뒤에는 층마다 건물 수가 붙는다
    expect([...floorSelect.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["전체 층", "1층 · 1동", "2층 · 1동", "3층 이상 · 1동"]);
    fireEvent.change(floorSelect, { target: { value: "3+" } });
    await waitFor(() => expect(screen.queryByRole("button", { name: /^가로수 A 카페/ })).toBeNull());
    const c = screen.getByRole("button", { name: /^가로수 C 카페/ });
    expect(c.querySelector(".b-floors")!.textContent).toBe("빈 층 2F · 4F 추정");
    expect(c.querySelector(".b-floors b")!.textContent).toBe("4F");      // 맞는 층은 굵게
    expect(api.count(/floor-vacancies/)).toBe(1);                    // 한 번만 부른다
    fireEvent.click(screen.getByRole("button", { name: "조건 초기화" }));
    expect((floorSelect as HTMLSelectElement).value).toBe("all");
    expect(await screen.findByRole("button", { name: /^가로수 B 카페/ })).toBeTruthy();
  });

  // 창업 가능 · 건물주 등록(테스트 전용 합성) — g1: 2층 창업 여력 있음(ready 면 건물주 등록 1건) · g3: 1층 어려움. g2 는 빈 층 없음
  const startupUnit = (pnu: string, floor: number, grade: "A1" | "A2" | "B" | "C", owner: { id: string }[] = []) => ({
    id: `vfu-${pnu}-${floor}`, building_id: pnu, pnu, floor, floor_label: `${floor}F`, certainty: "confirmed", grade,
    reasons: [], open_industries: [], owner });
  const startupFit = (status: "ready" | "not_ready") => ({
    district_id: "garosugil", computed_at: "2026-11-25T00:00:00+00:00", owner_status: status,
    owner_note: status === "ready" ? "게시 중이고 소유자 확인을 마친 건물주 매물만 셉니다." : "건물주 직거래 기능을 준비하고 있어요(0 건이 아닙니다).",
    counts: { A1: 1, A2: 0, B: 0, C: 1 }, owner_floors: status === "ready" ? 1 : 0, note: "허가 판정이 아니에요.",
    units: [startupUnit("g1", 2, "A1", status === "ready" ? [{ id: "L-1" }] : []), startupUnit("g3", 1, "C")] });

  it("창업 · 건물주 거르기 — 창업 가능 층이 있는 건물만 남고, 건물주 등록을 확인할 수 없으면 거르지 않는다 · 처음 고를 때만 부른다(2026-11-25)", async () => {
    mount({ startupFit: startupFit("not_ready") });
    await screen.findByText("가로수 A");
    expect(api.count(/startup-fit/)).toBe(0);                                  // 첫 화면은 부르지 않는다
    const sel = screen.getByRole("combobox", { name: "창업 가능 · 건물주 등록 필터" });
    fireEvent.change(sel, { target: { value: "startup" } });
    await waitFor(() => expect(screen.queryByRole("button", { name: /^가로수 C 카페/ })).toBeNull());
    expect(screen.getByRole("button", { name: /^가로수 A 카페/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^가로수 B 카페/ })).toBeNull();
    expect(screen.getByText(/창업 여력 있음 · 가능 층이 있는 건물만/)).toBeTruthy();
    fireEvent.change(sel, { target: { value: "owner" } });                     // 모르는 것을 없다고 세지 않는다
    expect(await screen.findByRole("button", { name: /^가로수 B 카페/ })).toBeTruthy();
    expect(screen.getByText(/건물주 등록을 아직 확인할 수 없어 거르지 않았습니다/)).toBeTruthy();
    expect(api.count(/startup-fit\?detail=false/)).toBe(1);                   // 한 번만 부른다
  });

  it("건물주 등록 거르기 — 확인 매물(게시 중)이 있는 층의 건물만 남긴다(2026-11-25)", async () => {
    mount({ startupFit: startupFit("ready") });
    await screen.findByText("가로수 A");
    fireEvent.change(screen.getByRole("combobox", { name: "창업 가능 · 건물주 등록 필터" }), { target: { value: "owner" } });
    await waitFor(() => expect(screen.queryByRole("button", { name: /^가로수 C 카페/ })).toBeNull());
    expect(screen.getByRole("button", { name: /^가로수 A 카페/ })).toBeTruthy();
    expect(screen.getByText(/건물주가 직접 올린 확인 매물\(게시 중\)이 있는 층의 건물만/)).toBeTruthy();
  });

  it("층별 공실 자료가 없는 상권은 층으로 거르지 않고 그렇다고 말한다", async () => {
    mount();
    await screen.findByText("가로수 A");
    fireEvent.change(screen.getByRole("combobox", { name: "층별 공실 필터" }), { target: { value: "2" } });
    expect(await screen.findByText("이 상권은 층별 공실 자료가 없어 층으로 거르지 않았습니다.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^가로수 B 카페/ })).toBeTruthy();
  });

  it("R-ONE 이 없는 거점은 금액을 지어내지 않고 없다고 말한다", async () => {
    installFetchStub([{ match: /\/api\/v1\/commercial-districts$/, body: HUBS },
      { match: /\/api\/v1\/heatmap\/buildings\?district=garosugil/, body: GAROSU_BUILDINGS }]);
    renderOnMap(<MapShell />);
    await screen.findByText("가로수 A");
    fireEvent.click(screen.getByRole("button", { name: "임대시세" }));
    expect(await screen.findByText(/이 상권의 임대료 정보가 없습니다/)).toBeTruthy();
    expect(screen.queryByLabelText("층별 평당 월 임대료")).toBeNull();
    expect(chips()).toHaveLength(0);
  });
});

/**
 * 화면설계서 2판 §Page 통과 조건 — PG-02(범례 기준) · PG-05(입력칸 Esc) · PG-07(선택 → 카메라·강조) ·
 * 인계받은 건물이 목록에 없을 때.
 */
/** 창업자가 흐름(`#/spot`)에서 답한 층 · 대로변 · 필요 면적 · 월세 상한 · 승강기(2026-12-24) — 거르지 않고 맞는 층이 있는 건물부터 세운다 */
describe("MapShell — 찾는 자리", () => {
  const PY = 3.3058;
  const row = (id: string, n: number, floor: number, py: number, over: Partial<RentHeatmap["listings"][number]> = {}) => rentListing(id, n, {
    id: `vfu-${id}-${floor}`, floor, floor_label: `${floor}F`, area_py: py, area_m2: py * PY, rent_per_pyeong: 20, monthly_rent: py * 20, ...over });
  // 가로수 A(완전 공실)는 2층뿐, 가로수 C 는 1층 15평 · 2층 60평, 가로수 B(만실)는 빈 층이 없다
  const RENT = rentHeatmap("garosugil", [row("g1", 0, 2, 15), row("g3", 2, 1, 15), row("g3", 2, 2, 60)]);
  const unit = (id: string, floor: number, big_road: boolean | null, elevator: boolean | null) => ({
    id: `vfu-${id}-${floor}`, building_id: id, pnu: id, bldgs_on_pnu: 1, n: id, lat: 37.52, lng: 127.02, floor, floor_label: `${floor}F`,
    certainty: "confirmed", area: 15, area_m2: 49.6, purps: "소매점", bld_floors: 5, com_floors: [], occ_floors: [], unknown_n: 0, was: "", big_road, elevator });
  const FLOORS = { district_id: "garosugil", total: 3, counts: { confirmed: 3, probable: 0 }, counts_all: {}, by_floor: { 1: 1, 2: 2 },
    units: [unit("g1", 2, true, null), unit("g3", 1, true, true), unit("g3", 2, false, true)] };
  const answer = (spot: object, over: object = {}) => window.localStorage.setItem(FLOW_KEY,
    JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", districtId: "garosugil", spot, ...over }));
  const names = () => [...document.querySelectorAll(".building-card .b-name")].map((el) => el.textContent);
  const building = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name} 카페`) });

  it("맞는 빈 층이 있는 건물부터 세우고, 줄마다 가장 잘 맞는 층과 어긋나는 것을 적는다 — 맞지 않는 건물도 남는다", async () => {
    answer({ floor: "first", area: "10_20", rentCap: 400 });
    mount({ rent: RENT, floorVac: FLOORS });
    await screen.findByText(/맞는 건물부터/);
    expect(document.querySelector(".b-ask")!.textContent).toContain("찾는 자리 1층 · 10~20평 · 월 400만원까지");
    expect(document.querySelector(".sp-count")!.textContent).toBe("1동에 내 조건과 맞는 빈 층이 있어요 상가 건물 3동, 맞는 건물부터");      // 거르지 않았다 — 건수 줄에서 말한다
    expect(names()).toEqual(["가로수 C", "가로수 A", "가로수 B"]);
    expect(building("가로수 C").textContent).toMatch(/1F, 15평.*내 조건 3개 모두 맞음/);
    expect(building("가로수 A").textContent).toMatch(/2F, 15평.*3개 중 2개 맞음 · 1층 아님/);
    expect(building("가로수 B").textContent).not.toMatch(/맞음/);
    expect(api.count(/floor-vacancies/)).toBe(0);      // 대로변 · 승강기를 묻지 않았으면 층 매물을 더 받지 않는다
  });

  it("대로변 · 승강기를 답했을 때만 층 매물을 받아 견준다 — 모르는 것은 모른다고 적는다", async () => {
    answer({ floor: "upper", road: "big", elevator: true });
    mount({ rent: RENT, floorVac: FLOORS });
    await waitFor(() => expect(building("가로수 A").textContent).toMatch(/2F, 15평.*3개 중 2개 맞음 · 승강기 모름/));
    expect(building("가로수 C").textContent).toContain("3개 중 2개 맞음");
    expect(api.count(/floor-vacancies/)).toBe(1);
  });

  it("층을 고르면 견준 결과를 말하고, 자리 상세로 이어진다 — 흐름이 보던 상권이 달라도 이 자리가 열리게 맞춘다", async () => {
    answer({ floor: "first", area: "10_20" }, { districtId: "seongsu", costs: { deposit: 3000 } });
    mount({ rent: RENT });
    fireEvent.click(await screen.findByRole("button", { name: /^가로수 C 카페/ }));
    await waitFor(() => expect(document.querySelectorAll(".floor-table .ft-fit")).toHaveLength(2));
    expect([...document.querySelectorAll(".floor-table .ft-fit")].map((el) => el.textContent)).toEqual(["2개 중 1개 맞음", "모두 맞음"]);   // 표는 높은 층부터 선다
    expect(screen.queryByRole("button", { name: /자리 상세 보기/ })).toBeNull();
    // 띠는 목록에서는 상권의 빈 층 수, 건물을 고른 뒤에는 그 건물과 층이다
    const band = () => document.querySelector(".sp-head")!.textContent;
    expect(band()).toContain("가로수 C");
    expect(band()).not.toContain("빈 층");
    fireEvent.click(screen.getByRole("radio", { name: "2F 고르기" }));
    expect(band()).toContain("가로수 C2F, 60평");
    expect(screen.getByText(/찾는 자리와 견주면/).textContent).toContain("찾는 자리와 견주면: 2개 중 1개 맞음(20평만 쓸 때) · 1층 아님.");
    expect(screen.getByText(/다른 상권에서 고른 자리와 적어 둔 금액은 비워집니다/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "2F 자리 상세 보기" }));
    expect(window.location.hash).toBe("#/space/vfu-g3-2");
    expect(loadFlow()).toMatchObject({ districtId: "garosugil", costs: { deposit: null }, spot: { floor: "first", area: "10_20" } });
  });

  it("자리 상세를 보고 돌아오면 그 층이 골라져 있다 — 다른 건물에서 고른 층은 쓰지 않는다", async () => {
    answer({}, { spaceId: "vfu-g3-2" });
    const view = mount({ rent: RENT, workspace: { ...createPageWorkspace(), selectedId: "g3" } });
    expect((await screen.findByRole("radio", { name: "2F 고르기" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByText(/비워집니다/)).toBeNull();       // 같은 상권이면 지울 것이 없다
    view.unmount();
    mount({ rent: RENT, workspace: { ...createPageWorkspace(), selectedId: "g1" } });
    expect((await screen.findByRole("radio", { name: "2F 고르기" }) as HTMLInputElement).checked).toBe(false);
  });

  it("답하지 않은 사람에게는 종전 순서다 — 견주는 말도, 더 받는 자료도 없다", async () => {
    answer({});
    mount({ rent: RENT, floorVac: FLOORS });
    await screen.findByRole("button", { name: /^가로수 A 카페/ });
    expect(building("가로수 C").textContent).toMatch(/1F, 15평.*다른 빈 층: 2F 1,200만원.*300만원 1F 월세 추정/);      // 조건이 없으면 가장 싼 층이다
    expect(names()).toEqual(["가로수 A", "가로수 C", "가로수 B"]);
    expect(document.querySelector(".sp-count")!.textContent).toBe("2동에 빈 층이 있어요 상가 건물 3동");
    expect(document.body.textContent).not.toMatch(/개 맞음|맞는 건물부터/);
    fireEvent.click(screen.getByRole("button", { name: "찾는 자리 정하기" }));
    expect(window.location.hash).toBe("#/spot");
    expect(api.count(/floor-vacancies/)).toBe(0);
  });

  it("임대료 자료가 없는 상권은 견주지 못했다고 말하고 종전 순서로 세운다", async () => {
    answer({ floor: "first" });
    installFetchStub([
      { match: /\/api\/v1\/commercial-districts$/, body: HUBS }, { match: /\/api\/v1\/heatmap\/buildings\?district=garosugil/, body: GAROSU_BUILDINGS },
    ]);
    openAtList();
    renderOnMap(<MapShell />);
    expect(await screen.findByText(/이 상권은 층별 임대료가 없어 찾는 자리와 견주지 못했습니다/)).toBeTruthy();
    expect(names()).toEqual(["가로수 A", "가로수 C", "가로수 B"]);
  });

  it("「찾는 자리 바꾸기」는 새 가게를 준비하는 사람에게만 질문 화면을 연다", async () => {
    answer({ floor: "first" }, { goal: "move" });
    const view = mount({ rent: RENT });
    await screen.findByText(/맞는 건물부터/);
    expect(screen.queryByRole("button", { name: "찾는 자리 바꾸기" })).toBeNull();
    view.unmount();
    answer({ floor: "first" });
    mount({ rent: RENT });
    fireEvent.click(await screen.findByRole("button", { name: "찾는 자리 바꾸기" }));
    expect(window.location.hash).toBe("#/spot");
  });
});

/**
 * 서비스 비교 보고서 수정 1 · 2 · 3(2026-12-26) — 목록 한 줄의 답(층 · 월세 · 업종)이 건물을 고른 뒤의 답과 같아야 한다.
 * 그전에는 목록이 「내 조건에 모두 맞음」이라 한 건물을 3단계가 여러 업종을 합친 등급으로 뒤집었고, 큰 월세는 다른 층의 값이었다.
 */
describe("MapShell — 목록의 답과 단계의 답이 같다", () => {
  const INDUSTRIES = [["cafe", "카페·디저트"], ["restaurant", "음식점"], ["beauty", "미용·네일"]].map(([key, label]) => ({ key, label, input: label, model_label: null })) as unknown as IndustryOption[];
  const names = () => [...document.querySelectorAll(".building-card .b-name")].map((el) => el.textContent);
  const row = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name} 카페`) });
  // 가로수 C 의 가장 싼 층은 3층이지만 찾는 것은 1층이다
  const RENT = rentHeatmap("garosugil", [
    rentListing("g1", 0, { area_py: 12, area_m2: 39.7, monthly_rent: 240 }),
    rentListing("g3", 2, { area_py: 10, area_m2: 33.1, monthly_rent: 220, certainty: "probable" }),
    rentListing("g3", 2, { id: "vfu-g3-3", floor: 3, floor_label: "3F", area_py: 8, area_m2: 26.4, monthly_rent: 78 }),
  ]);
  const ANSWERS: Record<string, Record<string, { status: string; asks: number }>> = {
    "vfu-g1-1": { cafe: { status: "use_change_needed", asks: 1 }, restaurant: { status: "use_change_needed", asks: 1 }, beauty: { status: "ledger_ok", asks: 0 } },
    "vfu-g3-1": { cafe: { status: "needs_check", asks: 3 }, restaurant: { status: "use_change_needed", asks: 2 }, beauty: { status: "needs_check", asks: 1 } },
    "vfu-g3-3": { cafe: { status: "needs_check", asks: 2 }, restaurant: { status: "missing_inputs", asks: 0 }, beauty: { status: "needs_check", asks: 1 } },
  };
  const LABEL = Object.fromEntries(INDUSTRIES.map((i) => [i.key, i.label]));
  /** 서버처럼 답한다 — 업종을 주면 그 업종만, 건물을 주면 그 건물의 층만 */
  const uses: Route = { match: /\/commercial-districts\/garosugil\/use-checks\?(.*)$/, body: (m: RegExpExecArray) => {
    const q = new URLSearchParams(m[1]), only = q.get("industry"), b = q.get("building_id");
    return { district_id: "garosugil", industries: only ? { [only]: LABEL[only] } : LABEL, item: q.get("item"), note: "",
      units: RENT.listings.filter((x) => !b || x.building_id === b).map((x) => ({ id: x.id, building_id: x.building_id, floor: x.floor, floor_label: x.floor_label, certainty: x.certainty,
        area_m2: x.area_m2, purps: "소매점", answers: only ? { [only]: ANSWERS[x.id][only] } : ANSWERS[x.id] })) };
  } };
  /** 층 하나를 물은 답 — 확인할 것의 수가 일괄 점검의 수와 같다 */
  const single: Route = { match: /\/buildings\/([^/]+)\/use-check\?(.*)$/, body: (m: RegExpExecArray) => {
    const q = new URLSearchParams(m[2]), got = ANSWERS[`vfu-${m[1]}-${q.get("floor")}`][q.get("industry")!];
    return { pnu: m[1], industry: q.get("industry"), industry_label: "", act: null, regulation_status: got.status, headline: "머리말", scope: null, note: "", sources: [], permission: null, ledger_live_status: null,
      checks: Array.from({ length: got.asks }, (_, i) => ({ item: `확인 ${i + 1}`, status: "check", reason: "까닭", source: "대장", source_date: null, estimated: false })) };
  } };
  const answer = (over: object = {}) => window.localStorage.setItem(FLOW_KEY, JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", districtId: "garosugil",
    target: { item: "cafe-coffee", itemLabel: "커피·음료" }, spot: { floor: "first", area: "10_20", rentCap: 500 }, ...over }));
  const open = (over: Parameters<typeof mount>[0] = {}) => mount({ rent: RENT, industries: INDUSTRIES, more: [uses, single], ...over });

  it("큰 월세 · 층 · 면적은 내 조건과 맞는 층의 값이고, 2단계 표의 그 층 값과 같다 — 더 싼 다른 층은 작게 적는다(수정 3)", async () => {
    answer();
    open();
    await waitFor(() => expect(row("가로수 C").textContent).toContain("확인 필요 3가지"));
    const c = row("가로수 C");
    expect(c.querySelector(".b-rent")!.textContent).toBe("220만원 1F 월세 추정");
    expect(c.querySelector(".b-top")!.textContent).toBe("1F (추정), 10평");
    expect(c.querySelector(".b-others")!.textContent).toBe("다른 빈 층: 3F 78만원");
    expect(screen.getByText("월세는 호가가 아닌 추정이에요")).toBeTruthy();
    fireEvent.click(c);
    const first = (await screen.findByRole("radio", { name: "1F 고르기" })).closest("tr")!;
    expect(first.textContent).toContain("220만원");
    expect(first.textContent).toContain("10평");
  });

  it("목록 한 줄의 답이 3단계의 첫 답과 같고, 업종마다의 표도 같은 답이다 — 품목과 쓰는 면적을 그대로 묻는다(수정 1 · 2)", async () => {
    answer();
    open();
    await waitFor(() => expect(row("가로수 C").textContent).toContain("카페·디저트 용도 확인 필요 3가지"));
    expect(api.matching(/use-checks\?/)[0].url).toMatch(/industry=cafe&item=cafe-coffee&use_m2=66$/);
    fireEvent.click(row("가로수 C"));
    await goToStep("이 층에 내 업종이 들어갈 수 있어요?");
    const mine = await screen.findByRole("region", { name: "내 업종으로 본 답" });
    const lead = await waitFor(() => { const el = mine.querySelector(".fl-usecheck-status")!; expect(el).toBeTruthy(); return el; });
    expect(lead.textContent).toBe("카페·디저트(커피·음료) 확인 필요");
    expect(mine.querySelectorAll(".fl-usecheck > .fl-facts > li")).toHaveLength(3);                // 목록이 말한 3가지
    expect(api.matching(/\/buildings\/g3\/use-check\?/)[0].url).toMatch(/floor=1&industry=cafe&area_m2=33.1.*item=cafe-coffee&use_m2=66/);
    const table = within(within(mine).getByRole("table"));
    expect(table.getAllByRole("row").map((r) => r.textContent)).toEqual(["카페·디저트확인 필요 3가지?", "음식점용도 변경 필요!", "미용·네일확인 필요 1가지?"]);
    // 등급은 지우지 않고 접어 둔다 — 첫 답이 아니다
    expect(mine.compareDocumentPosition(document.querySelector(".b-startup")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 표에서 업종을 누르면 위 답이 그 업종으로 바뀌고, 다른 층을 누르면 그 층의 답이다. 다른 업종에는 품목을 묻지 않는다
    fireEvent.click(table.getByRole("button", { name: "음식점" }));
    await waitFor(() => expect(mine.querySelector(".fl-usecheck-status")?.textContent).toBe("음식점 대장상 용도 변경 필요"));
    expect(api.matching(/industry=restaurant/).every((c) => !/item=/.test(c.url))).toBe(true);
    fireEvent.click(within(mine).getByRole("button", { name: "3F" }));
    await waitFor(() => expect(mine.querySelector(".fl-usecheck-status")?.textContent).toBe("음식점 자료 부족"));
  });

  it("3단계에서 다음으로 갔는지 목록으로 돌아갔는지 하루 합계로 센다 — 건물은 싣지 않는다(추가 5)", async () => {
    answer();
    open();
    const moves = () => api.matching(/\/metrics\/step$/).map((c) => (c.body as { step: string }).step).filter((s) => s.startsWith("page-fit"));
    await waitFor(() => expect(row("가로수 C").textContent).toContain("확인 필요 3가지"));
    fireEvent.click(row("가로수 C"));
    await goToStep("이 층에 내 업종이 들어갈 수 있어요?");
    fireEvent.click(document.querySelector<HTMLButtonElement>(".stepflow-next")!);
    expect(moves()).toEqual(["page-fit", "page-fit-next"]);
    fireEvent.click(screen.getByRole("button", { name: /^3단계 .*로 돌아가기$/ }));
    fireEvent.click(screen.getByRole("button", { name: /^1단계 .*로 돌아가기$/ }));
    expect(moves()).toEqual(["page-fit", "page-fit-next", "page-fit", "page-fit-back"]);
    expect(api.matching(/\/metrics\/step$/).every((c) => Object.keys(c.body as object).join() === "step")).toBe(true);
  });

  it("2단계는 이 건물에서 영업 중인 업종과 이 지번에서 문을 닫은 기록을 나눠 적는다(수정 4)", async () => {
    answer();
    const closures: Route = { match: /\/buildings\/g3\/closures$/, body: { as_of: "2026-10-11", years: 10, kinds: [], others: 0, rows: [{ closed: "2020-11-30", opened: "2020-07-02", floors: [1, 2], business: "커피숍", name: "합성 가게" }] } };
    open({ more: [uses, single, closures] });
    await waitFor(() => expect(row("가로수 C").textContent).toContain("확인 필요 3가지"));
    fireEvent.click(row("가로수 C"));
    expect(await screen.findByRole("heading", { name: "이 건물에서 영업 중인 업종" })).toBeTruthy();
    expect(document.querySelector(".b-operating")!.textContent).toBe("카페 (건물에서 가장 많은 업종이에요)");
    expect(await screen.findByRole("heading", { name: "이 지번에서 문을 닫은 기록 1건" })).toBeTruthy();
    expect(screen.getByText("커피숍").closest("li")!.textContent).toBe("2020.07~2020.11커피숍, 1~2층");
  });

  it("2단계에서 층을 고르면 직접 가 봤는지 묻고, 누른 답은 확정 · 추정 표시와 따로 그 층 아래에 붙는다(추가 1)", async () => {
    answer();
    const now = { n: 2, last: "2026-12" };
    const visits: Route[] = [{ match: /\/api\/v1\/visits\/g3$/, body: { ready: true, floors: { 1: { empty: now } } } },
      { match: /\/api\/v1\/visits$/, body: { ready: true, month: "2026-12", floors: { 1: { empty: now }, 3: { open: { n: 1, last: "2026-12" } } } } }];
    open({ more: [uses, single, ...visits] });
    await waitFor(() => expect(row("가로수 C").textContent).toContain("확인 필요 3가지"));
    fireEvent.click(row("가로수 C"));
    const notes = () => [...document.querySelectorAll(".floor-table .is-note")].map((tr) => [tr.previousElementSibling!.querySelector("input")!.getAttribute("aria-label"), tr.textContent]);
    await waitFor(() => expect(notes()).toEqual([["1F 고르기", "방문자 확인: 비어 있었음 2명, 마지막 2026년 12월"]]));
    const ask = () => screen.queryByRole("group", { name: "현장에서 본 상태" });
    expect(ask()).toBeNull();                                                    // 층을 고르기 전에는 묻지 않는다
    fireEvent.click(screen.getByRole("radio", { name: "3F 고르기" }));
    expect(screen.getByRole("heading", { name: "3층에 직접 가 보셨나요?" })).toBeTruthy();
    fireEvent.click(within(ask()!).getByRole("button", { name: "영업 중이었어요" }));
    await waitFor(() => expect(notes()[0]).toEqual(["3F 고르기", "방문자 확인: 영업 중이었음 1명, 마지막 2026년 12월"]));
    expect(api.matching(/\/visits$/).map((c) => c.body)).toEqual([{ district_id: "garosugil", building_id: "g3", floor: 3, seen: "open" }]);
    // 1층은 여전히 「빈 층 추정」, 3층은 여전히 확정(추정 표시 없음)이다
    expect([...document.querySelectorAll(".floor-table .is-vacant")].map((tr) => tr.className.includes("is-probable"))).toEqual([false, true]);
    expect(visitMarks.load("vfu-g3-3")).toEqual(["open", "2026-12"]);
    clearPlaceMarks();
  });

  it("방문자 확인을 받을 표가 아직 없거나 못 받으면 묻지 않는다 — 나머지는 그대로 선다", async () => {
    answer();
    open({ more: [uses, single, { match: /\/api\/v1\/visits\/g3$/, body: { ready: false, floors: {} } }] });
    await waitFor(() => expect(row("가로수 C").textContent).toContain("확인 필요 3가지"));
    fireEvent.click(row("가로수 C"));
    fireEvent.click(await screen.findByRole("radio", { name: "3F 고르기" }));
    await waitFor(() => expect(api.count(/\/visits\/g3$/)).toBe(1));
    expect(screen.queryByRole("group", { name: "현장에서 본 상태" })).toBeNull();
    expect(document.querySelector(".floor-table .is-note")).toBeNull();
    await goToStep(STEP.done);
    expect(api.count(/\/visits\/g3$/)).toBe(1);
  });

  it("업종의 답으로 거르면 목록과 지도가 같은 건물만 남긴다 — 칩의 수가 남는 줄의 수다. 업종을 바꾸면 풀린다", async () => {
    answer();
    open();
    const chips = () => [...screen.getByRole("group", { name: /용도로 거르기/ }).querySelectorAll("button")].map((el) => el.textContent);
    await waitFor(() => expect(chips()).toEqual(["전체 2", "확인 필요 1", "용도 변경 필요 1"]));
    fireEvent.click(screen.getByRole("button", { name: "확인 필요 1" }));
    await waitFor(() => expect(names()).toEqual(["가로수 C"]));
    await polygonMode();
    await waitFor(() => expect(naver.live().filter((o) => o.kind === "Polygon")).toHaveLength(1));
    fireEvent.change(screen.getByRole("combobox", { name: "업종" }), { target: { value: "beauty" } });
    await waitFor(() => expect(chips()).toEqual(["전체 2", "대장상 가능 1", "확인 필요 1"]));
    expect(names()).toHaveLength(3);
    expect(row("가로수 A").textContent).toContain("미용·네일 용도 대장상 가능");
    expect(loadFlow().industryKey).toBe("cafe");      // 보는 업종만 바뀐다 — 흐름의 답은 그대로다
  });

  it("네 칸을 적으면 줄마다 그 층의 하루 필요 판매량이 붙고, 7단계는 같은 숫자로 그 층과 다른 층을 견준다(개선 3)", async () => {
    clearCosts();
    answer();
    const onReview = vi.fn();
    open({ onReview });
    await waitFor(() => expect(row("가로수 C").textContent).toContain("확인 필요 3가지"));
    expect(document.body.textContent).not.toContain("본전까지");
    fireEvent.click(screen.getByRole("button", { name: "하루 판매량도 보기" }));
    fireEvent.click(within(screen.getByRole("region", { name: "하루 필요 판매량" })).getByRole("button", { name: "예시 숫자 넣기" }));
    expect(row("가로수 C").textContent).toContain("본전까지 하루 48건 팔아야 해요");          // 1층 220만원
    expect(row("가로수 A").textContent).toContain("하루 50건");                             // 1층 240만원
    expect(row("가로수 B").textContent).not.toContain("본전까지");                          // 빈 층이 없는 건물
    fireEvent.click(screen.getByRole("button", { name: "계산 칸 접기" }));                    // 칸만 접고 답은 남긴다
    expect(row("가로수 C").textContent).toContain("하루 48건");
    fireEvent.click(row("가로수 C"));
    await goToStep(STEP.done);
    const seat = () => [...document.querySelectorAll(".b-seat > div")].map((el) => el.textContent);
    expect(seat()).toEqual(["자리가로수 C 1F, 10평 (추정 빈 층)", "월세 추정220만원", "카페·디저트 용도확인 필요 3가지", "내 조건내 조건 3개 모두 맞음"]);
    const calc = within(screen.getByRole("region", { name: "요구 판매량" }));
    expect(calc.getByLabelText("요구 판매량 결과").textContent).toContain("48건");
    expect(calc.getByText(/같은 건물 3F/).closest("p")!.textContent).toBe("같은 건물 3F(월 78만원)이라면 하루 35건이에요.");
    // 층을 고르지 않고 왔으면 그렇게 말하고, 여기서 정할 수 있다
    fireEvent.click(screen.getByRole("button", { name: "1F로 정하기" }));
    expect(screen.queryByText(/층을 고르지 않아/)).toBeNull();
    fireEvent.click(document.querySelector<HTMLButtonElement>(".stepflow-next")!);
    expect(onReview).toHaveBeenCalledWith({ districtId: "garosugil", buildingId: "g3", buildingName: "가로수 C", unitId: "vfu-g3-1" });
    clearCosts();
  });

  it("7단계에서 계약 전 확인을 연다 — 그 층의 대장 용도 · 월세 추정 · 업종의 답이 이어지고, 닫으면 그 단계 그대로다(추가 3)", async () => {
    answer();
    open();
    await waitFor(() => expect(row("가로수 C").textContent).toContain("확인 필요 3가지"));
    fireEvent.click(row("가로수 C"));
    await goToStep(STEP.done);
    fireEvent.click(screen.getByRole("button", { name: "계약 전 확인 열기" }));
    const box = () => screen.queryByRole("dialog", { name: "계약하기 전에 확인할 것" });
    expect(box()!.textContent).toContain("가로수 C 1F, 카페·디저트.");
    expect(box()!.textContent).toContain("이 층 대장 용도: 소매점");
    expect(box()!.textContent).toContain("PlaceOS 점검 결과는 「확인 필요 3가지」예요.");
    expect((within(box()!).getByRole("textbox", { name: "월세(만원)" }) as HTMLInputElement).value).toBe("");      // 추정을 저절로 넣지 않는다
    fireEvent.click(within(box()!).getByRole("button", { name: "추정 월세 220만원으로 보기" }));
    fireEvent.click(within(box()!).getByRole("checkbox", { name: /^건축물대장/ }));
    expect(contractMarks.load("g3:1")).toEqual(["ledger"]);
    expect(api.matching(/\/metrics\/step$/).map((c) => (c.body as { step: string }).step).filter((s) => s.startsWith("contract"))).toEqual(["contract-open", "contract-check"]);
    fireEvent.click(within(box()!).getByRole("button", { name: "닫기" }));
    await waitFor(() => expect(box()).toBeNull());
    expect(stepTitle()).toBe(STEP.done);
    // Esc 는 가장 위의 한 겹(창)만 닫는다 — 뒤의 건물 선택까지 풀지 않는다. 창은 브라우저가 cancel 로 닫는다
    fireEvent.click(screen.getByRole("button", { name: "계약 전 확인 열기" }));
    fireEvent.keyDown(box()!, { key: "Escape" });
    expect(stepTitle()).toBe(STEP.done);
    fireEvent(box()!, new Event("cancel", { cancelable: true }));
    await waitFor(() => expect(box()).toBeNull());
    expect(stepTitle()).toBe(STEP.done);
    clearPlaceMarks();
  });

  it("업종을 모르면 묻지 않고 고르라고 한다 — 직접 적은 업종도 마찬가지다. 「내 사업」의 업종이 있으면 그것으로 연다", async () => {
    answer({ industryKey: "other", customIndustry: "캠핑용품", target: {} });
    const view = open();
    const select = () => screen.getByRole("combobox", { name: "업종" }) as HTMLSelectElement;
    await screen.findByText(/맞는 건물부터/);
    expect(select().value).toBe("");
    expect(api.count(/use-checks/)).toBe(0);
    expect(row("가로수 C").textContent).not.toMatch(/용도/);
    view.unmount();
    window.localStorage.removeItem(FLOW_KEY);
    open({ workKey: "restaurant" });
    await waitFor(() => expect(row("가로수 A").textContent).toContain("음식점 용도 용도 변경 필요"));
    expect(select().value).toBe("restaurant");
  });

  it("업종의 답을 못 받으면 지어내지 않는다 — 줄에서 빼고 나머지는 그대로 보인다", async () => {
    answer();
    open({ more: [] });
    await screen.findByText(/맞는 건물부터/);
    await waitFor(() => expect(row("가로수 C").textContent).not.toMatch(/용도/));
    expect(screen.queryByRole("group", { name: /용도로 거르기/ })).toBeNull();
    expect(row("가로수 C").textContent).toContain("내 조건 3개 모두 맞음");
  });
});

describe("MapShell — 화면설계서 2판", () => {
  it("PG-02 범례 칩이 공실 상태의 점유율 기준을 말한다", async () => {
    mount();
    await polygonMode();
    await waitFor(() => expect(naver.live()).toHaveLength(3));
    const full = screen.getByTitle("만실 — 점유율 90% 이상");
    expect(full.textContent).toContain("점유율 90% 이상");   // 스크린리더용 글자
    expect(screen.getByTitle(/^공실의심 — 영업으로 확인된 호실 0/)).toBeTruthy();
  });

  it("PG-05 검색칸에서 Esc 를 눌러도 상세가 닫히지 않고, 검색칸 밖에서는 한 겹 닫힌다", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /^가로수 A 카페/ }));
    expect(screen.getByRole("button", { name: "← 건물 목록" })).toBeTruthy();
    // 검색칸은 목록 단계에 있다 — 건물을 고른 채 거기로 돌아가도 선택은 남는다
    fireEvent.click(screen.getByRole("button", { name: "이전 단계" }));
    const search = screen.getByRole("textbox", { name: "건물 검색" });
    search.focus();
    fireEvent.keyDown(search, { key: "Escape" });
    expect(screen.getByRole("button", { name: /^가로수 A 카페/ }).getAttribute("aria-pressed")).toBe("true");
    // 검색칸 밖의 Esc 는 한 겹 닫는다 — 선택을 풀고 건물 고르기에 머문다
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.getByRole("button", { name: /^가로수 A 카페/ }).getAttribute("aria-pressed")).toBe("false"));
    expect(screen.getByRole("heading", { level: 2, name: STEP.list })).toBeTruthy();
  });

  it("PG-07 고른 건물은 호버를 떼도 강조가 남고, 도형을 다시 만들어도 강조가 다시 입혀진다", async () => {
    mount();
    await polygonMode();
    await waitFor(() => expect(naver.live()).toHaveLength(3));
    const row = await screen.findByRole("button", { name: /^가로수 A 카페/ });
    fireEvent.mouseEnter(row);
    fireEvent.click(row);
    fireEvent.mouseLeave(row);
    const g1 = () => naver.live().filter((o) => o.kind === "Polygon")[0];
    await waitFor(() => expect(g1().options.strokeWeight).toBe(4));
    expect(naver.map()!.moves.some((m) => m.kind === "morph")).toBe(true);

    // 조건을 바꿔 도형을 새로 만들어도(1동만 남김) 고른 건물 강조가 유지된다 — 조건은 목록 단계에 있다.
    fireEvent.click(screen.getByRole("button", { name: "이전 단계" }));
    fireEvent.change(screen.getByRole("combobox", { name: "공실 상태 필터" }), { target: { value: "empty" } });
    await waitFor(() => expect(naver.live().filter((o) => o.kind === "Polygon")).toHaveLength(1));
    expect(g1().options.strokeWeight).toBe(4);
  });

  const tags = () => naver.live().map((o) => (o.options.icon as { content?: string } | undefined)?.content ?? "").filter((html) => html.includes("picked-tag"));

  it("건물을 고르면 그 둘레로 다가가 이름표를 세운다 — 「전체 보기」는 상권, 「고른 건물로」는 다시 건물, 목록으로 돌아오면 보던 자리다(2026-12-26)", async () => {
    mount();
    const row = await screen.findByRole("button", { name: /^가로수 A 카페/ });
    const map = naver.map()!;
    map.setZoom(15);                                       // 창업자가 넓혀 둔 배율
    expect(screen.queryByRole("group", { name: "지도에서 볼 곳" })).toBeNull();
    fireEvent.click(row);
    await screen.findByRole("heading", { level: 2, name: STEP.floors });
    expect(map.moves.slice(-1)[0].kind).toBe("morph");          // 미끄러지듯
    expect(map.zoom).toBeGreaterThan(PIN_MAX_ZOOM);        // 점이 아니라 건물 모양이 보이는 배율
    expect(tags()).toHaveLength(1);
    expect(tags()[0]).toContain("가로수 A");

    const look = within(screen.getByRole("group", { name: "지도에서 볼 곳" }));
    fireEvent.click(look.getByRole("button", { name: "전체 보기" }));
    expect(map.zoom).toBe(DEFAULT_ZOOM);
    fireEvent.click(look.getByRole("button", { name: "고른 건물로" }));
    expect(map.zoom).toBeGreaterThan(PIN_MAX_ZOOM);

    fireEvent.click(screen.getByRole("button", { name: "이전 단계" }));
    await screen.findByRole("heading", { level: 2, name: STEP.list });
    expect(map.zoom).toBe(15);
    expect(map.moves.slice(-1)[0].kind).toBe("setCenter");
    expect(tags()).toEqual([]);
  });

  it("움직임을 줄인 기기에서는 미끄러지지 않고 바로 옮긴다", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduced-motion"), media: query, addEventListener() {}, removeEventListener() {} }));
    try {
      mount();
      fireEvent.click(await screen.findByRole("button", { name: /^가로수 A 카페/ }));
      await screen.findByRole("heading", { level: 2, name: STEP.floors });
      expect(naver.map()!.zoom).toBeGreaterThan(PIN_MAX_ZOOM);
      expect(naver.map()!.moves.some((m) => m.kind === "morph")).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });

  it("지도를 고른 상권으로 옮기기 전에는 목록을 그리지 않는다 — 옛 자리 범위로 걸러 「0동」이 잠깐 보이지 않는다(2026-12-27)", async () => {
    let arrive!: (hubs: unknown) => void;
    mount({ more: [{ match: /\/api\/v1\/commercial-districts$/, body: () => new Promise((done) => { arrive = done; }) }] });
    await waitFor(() => expect(naver.map()).not.toBeNull());
    const map = naver.map()!;
    map.bounds = new naver.LatLngBounds(new naver.LatLng(35.0, 125.0), new naver.LatLng(35.1, 125.1));   // 지도는 아직 다른 동네다
    naver.emit(map, "idle");
    await waitFor(() => expect(api.count(/heatmap\/buildings/)).toBe(1));
    await waitFor(() => expect(api.count(/heatmap\/rent/)).toBe(1));
    await new Promise((done) => setTimeout(done, 30));
    expect(document.querySelector(".sp-list")!.getAttribute("aria-busy")).toBe("true");
    expect(document.querySelector(".sp-count")!.textContent).not.toContain("0동");
    map.setCenter = (at) => { map.moves.push({ kind: "setCenter", arg: at }); map.bounds = null; };
    arrive(HUBS);
    expect(await screen.findByRole("button", { name: /^가로수 A 카페/ })).toBeTruthy();
  });

  it("인계받은 건물이 이 상권 목록에 없으면 찾지 못했다고 말하고, 닫기로 선택을 푼다", async () => {
    installFetchStub([
      { match: /\/api\/v1\/commercial-districts$/, body: HUBS },
      { match: /\/api\/v1\/heatmap\/buildings\?district=garosugil/, body: GAROSU_BUILDINGS },
    ]);
    const change = vi.fn();
    renderOnMap(<MapShell workspace={{ ...createPageWorkspace(), selectedId: "no-such-building" }} onWorkspaceChange={change} />);
    expect(await screen.findByText("선택한 건물을 이 상권 건물 목록에서 찾지 못했습니다.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(change).toHaveBeenCalled();
  });
});

describe("MapShell — 거점 전환 시 정리", () => {
  it("거점을 바꾸면 이전 거점 건물 폴리곤이 전부 걷히고 새 거점만 남는다", async () => {
    mount();
    await polygonMode();
    await waitFor(() => expect(naver.live().length).toBe(3));   // 가로수길 3동
    await listShown();                                          // 그 전에는 상권 선택이 잠겨 있다
    const before = naver.live();

    fireEvent.change(hubSelect(), { target: { value: "yeonnam" } });

    await waitFor(() =>
      expect(api.count(/\/heatmap\/buildings\?district=yeonnam$/)).toBe(1));
    await waitFor(() => expect(naver.live().length).toBe(2));   // 연남동 2동
    expect(before.every((o) => o.map === null)).toBe(true);
    expect(naver.live().every((o) => o.kind === "Polygon")).toBe(true);
  });

  it("줌을 당기면 공실의심만 점으로 바뀐다 — 줌 리스너가 실제로 걸려 있다", async () => {
    mount();
    await polygonMode();
    await waitFor(() => expect(naver.live().length).toBe(3));

    const map = naver.map()!;
    map.setZoom(PIN_MAX_ZOOM);              // 경계 **이하** = 먼 축척
    naver.emit(map, "zoom_changed");

    // 840~1,443동을 전부 칠하면 "어디가 비었나"가 색에 묻힌다 → empty 한 동만 점으로.
    await waitFor(() => expect(naver.live().length).toBe(1));
    expect(naver.live()[0].kind).toBe("Marker");
  });

  /* 2026-09-13: 이 테스트가 이번 변경의 **본체**다.
     점 모드는 2026-09-06 부터 구현돼 있었지만 경계가 15 이고 앱 기본 줌이 16 이라
     **기본 화면에서는 한 번도 보인 적이 없다** — 사용자가 일부러 축소해야만 닿았고,
     열자마자 보이는 것은 840동이 4색으로 꽉 찬 지도였다(디자이너 피드백이 지적한 화면).
     경계를 16 으로 올려 기본 화면이 "어디가 비었나"에 먼저 답하게 했다.
     여기가 무너지면 그 회귀가 조용히 돌아온 것이다. */
  it("앱 기본 줌에서는 공실의심만 점으로 찍는다 — 열자마자 빈 자리가 보인다", async () => {
    mount();

    // 확대하지 않는다. MapHost 가 세운 그대로 = 사용자가 앱을 열었을 때의 화면.
    await waitFor(() => expect(naver.live().length).toBeGreaterThan(0));
    expect(naver.map()!.getZoom()).toBe(DEFAULT_ZOOM);

    // 3동 중 empty 는 g1 하나뿐이다(가로수 A). 만실·고공실은 이 축척에서 그리지 않는다.
    await waitFor(() => expect(naver.live().length).toBe(1));
    expect(naver.live()[0].kind).toBe("Marker");

    // 지도에 안 그렸다고 목록에서 빼지는 않는다 — 둘은 다른 질문에 답한다.
    await listShown();
    expect(screen.getByText("가로수 B")).toBeTruthy();
    expect(screen.getByText("가로수 C")).toBeTruthy();
  });

  /* 이 부등식이 이번 버그의 재발 방지선이다. 두 값은 다른 파일에 있어 따로 움직이기
     쉽고(MapHost 의 지도 옵션 vs MapShell 의 표현 경계), 어긋나도 화면은 멀쩡해 보인다. */
  it("점 모드 경계는 앱 기본 줌을 포함한다 (PIN_MAX_ZOOM ≥ DEFAULT_ZOOM)", () => {
    expect(PIN_MAX_ZOOM).toBeGreaterThanOrEqual(DEFAULT_ZOOM);
  });

  it("언마운트하면 오버레이도 지도 리스너도 남지 않는다", async () => {
    const view = mount();
    await polygonMode();
    await waitFor(() => expect(naver.live().length).toBe(3));
    expect(naver.liveListeners().length).toBeGreaterThan(0);

    view.unmount();

    // 지도는 MapHost 소유라 계속 살아 있다 — 그래서 걷는 것이 이 탭의 책임이다.
    expect(naver.live()).toEqual([]);
    // **지도 자체에 건** 리스너가 관건이다. 지도는 탭보다 오래 사니, 여기 남으면
    // 죽은 컴포넌트의 setState 가 다음 탭에서 계속 불린다.
    // (걷힌 폴리곤에 붙어 있던 click 리스너는 오버레이와 함께 버려지므로 세지 않는다.)
    const onMap = naver.liveListeners().filter((l) => l.target === naver.map());
    expect(onMap).toEqual([]);
  });
});

describe("MapShell — 가까이서 보는 빈 건물", () => {
  /** 무대에 넘긴 빈 건물 — 무대(StageView)는 이 테스트에 없다 */
  function Handed() { return <output aria-label="무대에 넘긴 건물">{useListed()?.map((b) => `${b.id} ${b.sure ? "확정" : "추정"}`).join(", ") ?? "없음"}</output>; }
  const handed = () => screen.getByLabelText("무대에 넘긴 건물").textContent;
  const shapes = (kind: string) => naver.live().filter((o) => o.kind === kind);
  /** 확정 · 추정 · 만실이 한 동씩, 그리고 자리만 아는 확정 건물(0.4m 네모) */
  async function near(over: Partial<typeof stage> = {}) {
    Object.assign(stage, over);
    const fc = buildings([{ id: "c1", name: "확정", status: "partial" }, { id: "c2", name: "의심", status: "high" }, { id: "c3", name: "만실", status: "full" }, { id: "c4", name: "자리만", status: "partial" }]);
    fc.features.forEach((f, i) => { f.properties.vac_class = (["confirmed", "probable", "full", "confirmed"] as const)[i]; });
    const [x, y] = fc.features[3].geometry.coordinates[0][0], e = 0.4 / 88_300, n = 0.4 / 111_000;
    fc.features[3].geometry.coordinates = [[[x, y], [x + e, y], [x + e, y + n], [x, y + n], [x, y]]];
    installFetchStub([{ match: /\/api\/v1\/commercial-districts$/, body: HUBS }, { match: /\/api\/v1\/heatmap\/rent\?district=/, body: rentHeatmap("garosugil") }, { match: /\/api\/v1\/heatmap\/buildings\?district=/, body: fc }]);
    openAtList();
    const view = renderOnMap(<><MapShell /><Handed /></>);
    await polygonMode();
    await waitFor(() => expect(naver.live()).toHaveLength(4));
    return view;
  }

  it("자리만 아는 빈 건물은 까만 티끌 대신 점으로 두고, 누르면 그 건물이 열린다", async () => {
    await near();
    expect(shapes("Polygon")).toHaveLength(3);
    const [dot] = shapes("Marker");
    naver.emit(dot, "click");
    expect(await screen.findByRole("heading", { level: 2, name: STEP.floors })).toBeTruthy();
    expect(screen.getAllByText("자리만").length).toBeGreaterThan(0);
  });

  it("네이버의 이름이 위에 떠 있으면 빈 건물의 면을 무대에 넘기고, 여기 도형은 비워 누르기와 강조만 한다 — 가게 이름을 덮지 않는다", async () => {
    const view = await near({ shown: true, over: true });
    expect(handed()).toBe("c1 확정, c2 추정");       // 자리만 아는 건물은 점으로 남는다
    const [sure, guess] = shapes("Polygon");
    for (const p of shapes("Polygon")) expect(p.options).toMatchObject({ fillOpacity: 0.001, strokeOpacity: 0 });
    naver.emit(guess, "mouseover");
    await waitFor(() => expect(guess.options).toMatchObject({ strokeOpacity: 1, strokeWeight: 4, strokeStyle: "shortdash", fillOpacity: 0.001 }));
    naver.emit(guess, "mouseout");
    await waitFor(() => expect(guess.options.strokeOpacity).toBe(0));
    naver.emit(sure, "mouseover");
    await waitFor(() => expect(sure.options).toMatchObject({ strokeOpacity: 1, strokeStyle: "solid" }));
    // 목록의 조건을 바꾸면 넘긴 것도 따라 바뀐다
    fireEvent.change(screen.getByRole("combobox", { name: "공실 상태 필터" }), { target: { value: "probable" } });
    await waitFor(() => expect(handed()).toBe("c2 추정"));
    view.unmount();
  });

  it("그림 지도나 네이버 지도 그대로일 때는 여기서 빈 건물을 칠하고 아무것도 넘기지 않는다. 멀리서도 넘기지 않는다", async () => {
    await near({ shown: true, over: false });
    expect(handed()).toBe("없음");
    expect(shapes("Polygon").map((p) => p.options.fillOpacity)).toEqual([1, 1, 0.001]);
    cleanup();
    await near({ shown: true, over: true });
    const map = naver.map()!;
    map.setZoom(PIN_MAX_ZOOM); naver.emit(map, "zoom_changed");
    await waitFor(() => expect(handed()).toBe("없음"));
    expect(shapes("Polygon")).toHaveLength(0);
    expect(shapes("Marker")).toHaveLength(3);         // 멀리서는 빈 건물을 모두 점으로
  });
});

describe("MapShell — 사이드패널", () => {
  it("실측이 오면 건물 목록과 '실측' 표시를 그린다", async () => {
    mount();

    expect(await screen.findByText("빈 층 39곳(확정 30, 추정 9)")).toBeTruthy();
    await listShown();
    expect(screen.getByText("가로수 A")).toBeTruthy();
    expect(screen.getByText("가로수 C")).toBeTruthy();
    // 공실률 숫자는 Platform 소개에만 표시한다.
    // 주 지표는 §4-2 라벨로 적는다(2026-09-28) — 대조 지표와 같은 "공실률" 이름을 쓰지 않는다.
    expect(screen.queryByText(/거점 전체 공실률/)).toBeNull();
    // Page에서는 비율을 반복하지 않고 실측 출처를 유지한다.
    expect(screen.queryByText(/정렬 격차/)).toBeNull();
    expect(screen.queryByText(/\+2\.4%p/)).toBeNull();
  });

  it("목록은 빈 건물부터 선다 — 지도의 빈 건물 점과 목록 첫 줄이 같은 답을 말한다", async () => {
    // API 순서는 g1(공실의심) · g2(만실) · g3(고공실)다. 종전에는 그대로 그려 만실이 둘째 줄에 섰다.
    mount();
    await screen.findByText("가로수 C");
    const names = screen.getAllByText(/^가로수 [ABC]$/).map((el) => el.textContent);
    expect(names).toEqual(["가로수 A", "가로수 C", "가로수 B"]);
  });

  it("같은 상태 안에서는 공실률 → 빈 호 수 → 이름 순이고, 수용 0호가 정렬을 흔들지 않는다", () => {
    const rows = [
      { name: "다", status: "high" as const, capacity: 10, active: 4 },   // 60%
      { name: "가", status: "high" as const, capacity: 3, active: 1 },    // 67%
      { name: "나", status: "full" as const, capacity: 0, active: 0 },    // 분모 없음
      { name: "라", status: "high" as const, capacity: 20, active: 8 },   // 60% · 빈 12호
      { name: "마", status: "empty" as const, capacity: 2, active: 0 },
    ];
    expect([...rows].sort(byVacancyFirst).map((r) => r.name)).toEqual(["마", "가", "라", "다", "나"]);
  });

  it("백엔드에 건물 산출물이 없으면 로컬 샘플로 폴백하고 '샘플(추정)'이라고 밝힌다", async () => {
    mount({ withBuildings: false });

    // 합성·샘플을 실측처럼 보이게 하지 않는 것이 이 저장소의 제1원칙이다(AGENTS.md §0).
    expect(await screen.findByText("샘플 자료")).toBeTruthy();
    await listShown();
    expect(screen.getByText("가로수길 A빌딩")).toBeTruthy();
    expect(screen.queryByText("가로수 A")).toBeNull();
  });
});

/**
 * 레퍼런스 이식분(design/references/INDEX.md §2-3 Zillow·Redfin · §1-1 호갱노노)의 회귀 그물.
 *
 * 이 둘은 **조용히 비싸지는** 기능이라 눈으로 보면 멀쩡한데 성능이 죽는다:
 *   - 호버 강조를 오버레이 렌더 useEffect 의 deps 로 넣으면 마우스가 한 칸 움직일 때마다
 *     폴리곤 1,443개를 부수고 다시 만든다. 화면은 똑같이 보인다.
 *   - 뷰포트 필터를 오버레이까지 걸면 지도를 조금만 밀어도 전부 다시 그린다.
 * 그래서 "무엇이 보이나"만 보지 않고 **오버레이를 몇 개 다시 만들었나**를 같이 센다.
 */
describe("MapShell — 지도 ↔ 목록 동기화", () => {
  /** ⚠ `naver.overlays` 는 **걷힌 것도 들고 있다**(걷혔는지를 봐야 하므로).
   *  화면이 점 모드 → 폴리곤 모드로 한 번 갈아타는 동안 죽은 폴리곤이 앞에 쌓이는데,
   *  그걸 집으면 리스너가 이미 떨어져 있어 mouseover 를 쏴도 아무 일이 없다.
   *  **지금 지도에 붙어 있는 것만** 본다. */
  const polygons = () => naver.live().filter((o) => o.kind === "Polygon");

  it("목록을 가리키면 그 건물 도형만 강조하고, 도형을 다시 만들지 않는다", async () => {
    mount();
    await polygonMode();
    await waitFor(() => expect(naver.live()).toHaveLength(3));
    const made = naver.overlays.length;
    // 건물은 filtered 순서대로 그려진다 — g1·g2·g3.
    const [pg1, pg2] = polygons();
    // 호버 전 채움색을 받아 둔다. 아래에서 **이 값이 그대로인지**를 본다.
    const baseFill = pg1.options.fillColor;

    fireEvent.mouseEnter(await screen.findByRole("button", { name: /^가로수 A 카페/ }));

    // 강조는 **제자리에서** 일어난다. 새 오버레이가 생겼다면 렌더 경로를 탄 것이다.
    expect(naver.overlays.length).toBe(made);
    expect(pg1.setOptionsCalls.length).toBe(1);
    expect(pg1.options.strokeWeight).toBe(4);
    expect(pg1.options.zIndex).toBe(200);
    // 채움색은 공실 상태를 뜻한다 — 호버가 건드리면 화면이 거짓말을 한다.
    expect(pg1.options.fillColor).toBe(baseFill);
    // 가리키지 않은 건물은 손대지 않는다.
    expect(pg2.setOptionsCalls.length).toBe(0);

    fireEvent.mouseLeave(screen.getByRole("button", { name: /^가로수 A 카페/ }));
    expect(pg1.options.strokeWeight).toBe(2);
    expect(pg1.options.zIndex).toBe(50);
    expect(naver.overlays.length).toBe(made);
  });

  /** 오른쪽 화면에 넘긴 자리 — 지도의 마커 · 3D 의 표시는 StageView 가 그린다(이 테스트에는 없다) */
  function Pointed() { const p = usePointed(); return <output aria-label="가리킨 건물">{p ? `${p.id} ${p.name} ${p.lat},${p.lng}` : "없음"}</output>; }

  it("목록을 가리키면 누르기 전에 그 건물의 자리를 오른쪽 화면에 넘기고, 떼면 지운다", async () => {
    mount();
    render(<Pointed />);
    const shown = () => screen.getByLabelText("가리킨 건물").textContent;
    const row = await screen.findByRole("button", { name: /^가로수 A 카페/ });
    expect(shown()).toBe("없음");
    fireEvent.mouseEnter(row);
    expect(shown()).toMatch(/^g1 가로수 A 3\d\.\d+,12\d\.\d+$/);
    fireEvent.mouseLeave(row);
    expect(shown()).toBe("없음");
    // 키보드로 옮겨 가도 같다
    fireEvent.focus(row);
    expect(shown()).toMatch(/^g1 /);
    // 누르면 다음 단계로 가며 목록이 걷힌다 — mouseleave 가 오지 않아도 남기지 않는다
    fireEvent.click(row);
    await waitFor(() => expect(shown()).toBe("없음"));
  });

  it("지도 도형 위의 커서는 넘기지 않는다 — 이미 그 자리를 보고 있다", async () => {
    mount();
    render(<Pointed />);
    await polygonMode();
    await waitFor(() => expect(naver.live()).toHaveLength(3));
    naver.emit(polygons()[0], "mouseover");
    expect((await screen.findByText("가로수 A")).closest(".building-card")?.className).toContain("is-hot");
    expect(screen.getByLabelText("가리킨 건물").textContent).toBe("없음");
  });

  it("지도 쪽에서 가리켜도 목록의 같은 줄이 뜬다 — 왕복이 닫힌다", async () => {
    mount();
    await polygonMode();
    await waitFor(() => expect(naver.live()).toHaveLength(3));
    const [pg1] = polygons();

    naver.emit(pg1, "mouseover");

    const row = (await screen.findByText("가로수 A")).closest(".building-card");
    expect(row?.className).toContain("is-hot");

    naver.emit(pg1, "mouseout");
    expect((await screen.findByText("가로수 A")).closest(".building-card")?.className).not.toContain("is-hot");
  });

  it("지도를 움직이면 목록이 화면 범위로 좁혀지고, 「거점 전체」로 되돌릴 수 있다", async () => {
    mount();
    await polygonMode();
    await waitFor(() => expect(naver.live()).toHaveLength(3));
    expect(await screen.findByText("가로수 C")).toBeTruthy();
    const made = naver.overlays.length;

    // g1 만 담는 범위. fixtures 의 건물은 (37.52, 127.02)에서 0.0002 씩 어긋나 있다.
    const map = naver.map()!;
    map.bounds = new naver.LatLngBounds(new naver.LatLng(37.5199, 127.0199), new naver.LatLng(37.5201, 127.0201));
    naver.emit(map, "idle");

    await waitFor(() => expect(screen.queryByText("가로수 C")).toBeNull());
    expect(screen.getByText("가로수 A")).toBeTruthy();
    // 분모를 같이 말한다 — 상권 전체 3동 중 화면 안 1동. 거른 것이 없으면 「조건에 맞는」이라고 하지 않는다(내 조건과 헷갈린다)
    expect(document.querySelector(".sp-count")!.textContent).toMatch(/상권 전체 3동/);
    // ⚠ 좁히는 건 **목록뿐이다.** 지도 도형까지 걸러 다시 그리면 이 수가 늘어난다.
    expect(naver.overlays.length).toBe(made);

    fireEvent.click(screen.getByRole("button", { name: "지도 범위만" }));
    expect(await screen.findByText("가로수 C")).toBeTruthy();
    expect(naver.overlays.length).toBe(made);
  });

  it("범위 밖이라 비었을 때와 조건이 안 맞아 비었을 때를 다르게 말한다", async () => {
    mount();
    await polygonMode();
    await waitFor(() => expect(naver.live()).toHaveLength(3));

    const map = naver.map()!;
    // 건물이 하나도 없는 바다 한가운데.
    map.bounds = new naver.LatLngBounds(new naver.LatLng(35.0, 125.0), new naver.LatLng(35.1, 125.1));
    naver.emit(map, "idle");

    // 필터를 지우라고 하면 안 된다 — 멀쩡한 조건을 지우게 된다.
    expect(await screen.findByText("이 화면 범위에는 없습니다")).toBeTruthy();
    expect(screen.queryByText("조건에 맞는 건물이 없습니다")).toBeNull();

    fireEvent.change(screen.getByRole("textbox", { name: "건물 검색" }), { target: { value: "찾을 수 없는 건물" } });
    expect(await screen.findByText("조건에 맞는 건물이 없습니다")).toBeTruthy();
  });
});
