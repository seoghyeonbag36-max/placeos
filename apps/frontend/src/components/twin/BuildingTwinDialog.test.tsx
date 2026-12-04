/** 트윈 대화상자 — 장면은 모의(three 는 jsdom 에서 못 돈다). 3D 실패 폴백 · 표기 · 층 선택 · dispose 를 본다. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import BuildingTwinDialog from "@/components/twin/BuildingTwinDialog";
import { installFetchStub } from "@/test/fetchStub";
import type { BuildingTwin } from "@/lib/api";
import { JOURNEY_KEY, loadJourney } from "@/lib/journeyState";

const handle = { setMode: vi.fn(), setNeighbors: vi.fn(), setRoads: vi.fn(), roadStats: { segments: 42, junctions: 7, crosswalks: 12, names: 9 }, setLabels: vi.fn(), setPlan: vi.fn(), selectFloor: vi.fn(), resetView: vi.fn(), handleKey: vi.fn(() => true), dispose: vi.fn(),
  // 2026-12-04 렌더링 · 화면 고도화
  zoomIn: vi.fn(), zoomOut: vi.fn(), setQuality: vi.fn(), setObstacles: vi.fn(), setAreaUnit: vi.fn(),
  // 2026-12-04 시안 「후」 — 가로수(표현용)
  setTrees: vi.fn(), trees: 37,
  quality: vi.fn(() => ({ mode: "auto", level: "high", supportsHigh: true, reason: null })),
  snapshot: vi.fn((o: { footer: string[]; legend: { color: string; text: string }[] }) => (o ? "data:image/png;base64,AAAA" : null)),
  shadowNote: "그림자: 12월 4일 정오 해 위치(위경도·날짜로 계산 · 해 높이 29°)" };
const scene = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("three", () => { throw new Error("three 를 불러오면 안 된다"); });
vi.mock("@/components/twin/TwinScene", () => ({ createTwinScene: scene.create }));

const TWIN: BuildingTwin = {
  id: "b1", name: "보배빌딩", road_addr: "서울 강남구 테스트로 1", lat: 37.52, lng: 127.02,
  ring: [[37.52, 127.02], [37.52, 127.0202], [37.5202, 127.0202], [37.5202, 127.02], [37.52, 127.02]],
  floors_above: 3, floors_below: 1, floors_conflict: false, height_m: null, height_source: "estimated",
  approval_date: "20180131", built_at: "2026-10-11T04:50:31+00:00", vac_class: "confirmed", representative_industry: "음식", lot_buildings: 1,
  sources: [], neighbors: [],
  floors: [
    { lv: 3, label: "3F", status: "noncom", rule_kind: "noncom", area_m2: 100, area_source: "대장 층별개요", purps: "사무소", rent_est_manwon: null, rent_per_pyeong: null, unit_id: null, units: null },
    { lv: 2, label: "2F", status: "occupied", rule_kind: "occupied", area_m2: 100, area_source: "대장 층별개요", purps: "음식점", rent_est_manwon: null, rent_per_pyeong: null, unit_id: null, units: [{ ho: "201", area_m2: 40, purps: "음식점" }] },
    { lv: 1, label: "1F", status: "vacant_confirmed", rule_kind: "vacant", area_m2: 120, area_source: "대장 층별개요", purps: "소매점", rent_est_manwon: 900, rent_per_pyeong: 25, unit_id: "vfu-1", units: null },
    { lv: -1, label: "B1", status: "unknown", rule_kind: null, area_m2: null, area_source: null, purps: null, rent_est_manwon: null, rent_per_pyeong: null, unit_id: null, units: null },
  ],
  vacancy_stats: [{ basis: "floors_confirmed", label: "층 수 · 확정만", vacant: 1, total: 2, rate_pct: 50, note: "" }],
  range: { min: 50, max: 50 },
  history: { source: "localdata", lot_buildings: 1, items_total: 1, items: [{ start: "20200101", end: "20240101", industry: "카페", name: "옛집" }], summary: null },
  notes: ["현장 미확인"],
};

const FALLBACK = { name: "보배빌딩", capacity: 2, active: 1, statusColor: "red", comFloors: [1, 2], occFloors: [2], floors: 3 };

function mount(body: BuildingTwin | null = TWIN, extra: Partial<React.ComponentProps<typeof BuildingTwinDialog>> = {}) {
  installFetchStub(body ? [{ match: /\/api\/v1\/buildings\/b1\/twin/, body }] : []);
  return render(<BuildingTwinDialog buildingId="b1" districtId="garosugil" fallback={FALLBACK} onClose={vi.fn()} {...extra} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  scene.create.mockReturnValue(handle);
  localStorage.removeItem(JOURNEY_KEY);
  localStorage.removeItem("placeos.twin.unit");
  localStorage.removeItem("placeos.twin.quality");
});
afterEach(cleanup);

describe("BuildingTwinDialog", () => {
  it("빈 층을 먼저 고르고 근거·추정·실측 아님을 적는다", async () => {
    mount();
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    expect(screen.getByText(/상가정보 점포 대조 · 현장 미확인 · 기준일 2026-10-11/)).toBeTruthy();
    expect(screen.getByText(/층 전체 금액 · 호가 아님/)).toBeTruthy();
    expect(screen.getByText("형상: V-World 외곽선 · 층수: 대장 · 창호·외장·옥상 설비는 표현용")).toBeTruthy();
    expect(screen.getByText(/직전 업종이 아닙니다/)).toBeTruthy();
    expect(screen.getByRole("region", { name: "공실률 기준별 표" })).toBeTruthy();
    await waitFor(() => expect(scene.create).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(handle.selectFloor).toHaveBeenCalledWith(1));
  });

  it("모드·층 버튼·키보드가 장면으로 간다", async () => {
    mount();
    await waitFor(() => expect(scene.create).toHaveBeenCalled());
    await waitFor(() => expect(handle.selectFloor).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "공실만 강조" }));
    expect(handle.setMode).toHaveBeenLastCalledWith("vacant");
    const elev = screen.getByRole("group", { name: "층 이동" });
    fireEvent.click(within(elev).getByRole("button", { name: "B1 자료 없음" }));
    expect(handle.selectFloor).toHaveBeenLastCalledWith(-1, true);
    expect(screen.getByRole("heading", { name: "B1 · 자료 없음" })).toBeTruthy();
    fireEvent.keyDown(screen.getByTestId("twin-canvas"), { key: "ArrowLeft" });
    expect(handle.handleKey).toHaveBeenCalledWith("ArrowLeft");
  });

  it("닫히면 장면을 해제한다", async () => {
    const { unmount } = mount();
    await waitFor(() => expect(scene.create).toHaveBeenCalled());
    await waitFor(() => expect(handle.selectFloor).toHaveBeenCalled());
    unmount();
    expect(handle.dispose).toHaveBeenCalledTimes(1);
  });

  it("WebGL 이 없으면 2D 층 스택으로 내려가고 패널은 산다", async () => {
    scene.create.mockImplementation(() => { throw new Error("no webgl"); });
    mount();
    await screen.findByText(/3D 를 그릴 수 없어 2D 층 목록/);
    expect(document.querySelector(".fstack")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "1F · 공실확정" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("group", { name: "층 이동" })).getByRole("button", { name: "2F 영업 확인" }));
    expect(screen.getByRole("heading", { name: "2F · 영업 확인" })).toBeTruthy();
  });

  it("트윈 자료가 없으면(404) 자료 없음과 2D 를 보여 주고 장면을 안 만든다", async () => {
    mount(null);
    await screen.findByText(/트윈 자료가 없습니다/);
    expect(scene.create).not.toHaveBeenCalled();
    expect(document.querySelector(".fstack")).toBeTruthy();
  });

  it("답사 목록에 담으면 그 층이 journey 에 들어가고, 입점 희망서 쓰기는 층을 넘긴다", async () => {
    const onReview = vi.fn();
    mount(TWIN, { onReview });
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    fireEvent.click(screen.getByRole("button", { name: "답사 목록에 담기" }));
    expect(loadJourney().stops[0]).toMatchObject({ buildingId: "b1", floorLabel: "1F", floorUnitId: "vfu-1", vacClass: "confirmed", monthlyRentEst: 900 });
    fireEvent.click(screen.getByRole("button", { name: /입점 희망서 쓰기/ }));
    expect(onReview.mock.calls[0][0].unit_id).toBe("vfu-1");
  });

  it("도면 올리기는 서버로 보내지 않고 사용자 제공으로 표시한다", async () => {
    const created = vi.fn(() => "blob:x");
    URL.createObjectURL = created;
    URL.revokeObjectURL = vi.fn();
    const stub = installFetchStub([{ match: /\/api\/v1\/buildings\/b1\/twin/, body: TWIN }]);
    render(<BuildingTwinDialog buildingId="b1" districtId="garosugil" fallback={FALLBACK} onClose={vi.fn()} />);
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    const before = stub.calls?.length;
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "plan.png", { type: "image/png" })] } });
    expect(created).toHaveBeenCalled();
    expect(await screen.findByText(/사용자 제공 · plan.png/)).toBeTruthy();
    expect(stub.calls?.length).toBe(before);
  });

  it("전유부 호실이 있는 층은 개략 표기를 달고 호실 표를 낸다", async () => {
    mount();
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    fireEvent.click(within(screen.getByRole("group", { name: "층 이동" })).getByRole("button", { name: "2F 영업 확인" }));
    expect(screen.getByText("호실 크기는 전용면적 비례 · 실측 도면 아님")).toBeTruthy();
    expect(screen.getByText("전유부 호실 1개", { exact: false })).toBeTruthy();
  });

  it("도로 · 위치 확인 — 주소 도로 판정 · 켜고 끄기 · 카카오 링크 · OSM 출처", async () => {
    mount({
      ...TWIN,
      roads: [{ n: "테스트로", c: "minor", w: 8, sw: 1.2, ow: 0, line: [[37.52, 127.0198], [37.5203, 127.0198]] }],
      roads_source: { by: "© OpenStreetMap 기여자", license: "ODbL", license_url: "https://www.openstreetmap.org/copyright", via: "OpenFreeMap 벡터 타일", radius_m: 300 },
      road_check: { name: "테스트로", gap_m: 0.4, ok: true, found: true }, roads_error: null,
    });
    const sec = await screen.findByRole("region", { name: "도로 · 위치 확인" });
    await waitFor(() => expect(handle.setRoads).toHaveBeenCalledWith(true));
    expect(within(sec).getByText("✓ 건물 바로 앞")).toBeTruthy();
    expect(within(sec).getByText(/42구간 · 교차로 7곳 · 횡단보도 12곳/)).toBeTruthy();
    expect(within(sec).getByText(/© OpenStreetMap 기여자/)).toBeTruthy();
    expect(screen.getByText("도로: © OpenStreetMap 기여자 (ODbL) · 폭은 추정")).toBeTruthy();
    expect((within(sec).getByRole("link", { name: /카카오맵에서 위치 비교/ }) as HTMLAnchorElement).href).toContain("map.kakao.com/link/map/");
    fireEvent.click(within(sec).getByRole("checkbox", { name: /3D에 도로 표시/ }));
    expect(handle.setRoads).toHaveBeenLastCalledWith(false);
  });

  it("도로를 못 받으면 자료 없음이고 트윈은 그대로다", async () => {
    mount({ ...TWIN, roads: [], roads_source: { by: "© OpenStreetMap 기여자", license: "ODbL", license_url: "https://www.openstreetmap.org/copyright", via: "OpenFreeMap 벡터 타일", radius_m: 300 }, road_check: null, roads_error: "OSError" });
    const sec = await screen.findByRole("region", { name: "도로 · 위치 확인" });
    expect(within(sec).getByText(/도로 형상을 불러오지 못했습니다/)).toBeTruthy();
    expect(within(sec).queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("heading", { name: "1F · 공실확정" })).toBeTruthy();
  });

  it("전용면적과 층 바닥면적을 따로 적는다 — 전유부가 없으면 전용면적은 자료 없음", async () => {
    mount();
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    const box = await screen.findByRole("status", { name: "1F 면적" });
    expect(within(box).getByText("전용면적")).toBeTruthy();
    expect(within(box).getByText("자료 없음")).toBeTruthy();
    expect(within(box).getByText("120㎡")).toBeTruthy();
    expect(screen.getByText(/전유부가 없는 층\(일반건축물\)/)).toBeTruthy();
    fireEvent.click(within(screen.getByRole("group", { name: "층 이동" })).getByRole("button", { name: "2F 영업 확인" }));
    const box2 = screen.getByRole("status", { name: "2F 면적" });
    expect(within(box2).getByText("40㎡")).toBeTruthy();          // 전유부 201호 전용 40㎡
    expect(within(box2).getByText("전유부 1호실")).toBeTruthy();
  });

  it("개략 배치 켜고 끄기가 장면으로 간다 — 처음엔 꺼 두고(외관이 첫 화면) 켜면 보기 방식 단추를 감춘다", async () => {
    mount();
    await waitFor(() => expect(handle.setPlan).toHaveBeenCalledWith(false));
    expect(handle.setPlan).not.toHaveBeenCalledWith(true);
    const plan = screen.getByRole("button", { name: "개략 배치" });
    expect(plan.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(plan);
    expect(handle.setPlan).toHaveBeenLastCalledWith(true);
    expect(plan.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("group", { name: "보기 모드" })).toBeNull();
    expect(screen.getByText("1F 내부 · 위층은 감추고 아래층은 흐리게 · 출입구·자리는 개략")).toBeTruthy();
    expect(within(screen.getByRole("status", { name: "1F 면적" })).getByText("도로 쪽 출입구에서 바로 진입")).toBeTruthy();
    fireEvent.click(plan);
    expect(handle.setPlan).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("group", { name: "보기 모드" })).toBeTruthy();
  });

  it("개략 배치도에 창을 표시한다 — 지상층만 · 표현용 표기", async () => {
    mount();
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    expect(document.querySelectorAll(".twin3d-plan-window").length).toBeGreaterThan(0);
    expect(screen.getByText(/표현용 그림입니다\(실측 창호 아님\)/)).toBeTruthy();
    fireEvent.click(within(screen.getByRole("group", { name: "층 이동" })).getByRole("button", { name: "B1 자료 없음" }));
    expect(document.querySelectorAll(".twin3d-plan-window").length).toBe(0);
  });

  it("공용면적이 있으면 계약면적 · 전용률을 따로 보이고, 없으면 그 줄을 내지 않는다", async () => {
    const withPub: BuildingTwin = { ...TWIN, floors: TWIN.floors.map((f) => f.lv === 2 ? { ...f, units: [{ ho: "201", area_m2: 40, purps: "음식점", pub_m2: 10 }] } : f) };
    mount(withPub);
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    expect(screen.queryByText("계약면적")).toBeNull();          // 1F 은 전유부가 없다
    fireEvent.click(within(screen.getByRole("group", { name: "층 이동" })).getByRole("button", { name: "2F 영업 확인" }));
    const box = screen.getByRole("status", { name: "2F 면적" });
    expect(within(box).getByText("50㎡")).toBeTruthy();           // 계약 = 전용 40 + 공용 10
    expect(within(box).getByText("전용률 80%")).toBeTruthy();
    expect(screen.getByText(/전용 \+ 공용 10㎡ · 전용률 80% · 전유공용면적/)).toBeTruthy();
  });

  it("일반건축물 층은 전용면적 추정을 「추정」과 근거와 함께 보인다", async () => {
    const est = { m2: 95.6, low: 85.3, high: 101.8, ratio: 0.797, basis: "집합건물 상업층 33개 지번(3개 거점)의 대장 전유면적 ÷ 층 바닥면적 중앙값 79.7% · 가운데 절반 71~85% — 일반건축물 실측 아님" };
    mount({ ...TWIN, floors: TWIN.floors.map((f) => f.lv === 1 ? { ...f, excl_est: est } : f) });
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    const box = screen.getByRole("status", { name: "1F 면적" });
    expect(within(box).getByText("약 95.6㎡")).toBeTruthy();
    expect(within(box).getByText("추정 85.3~101.8㎡")).toBeTruthy();
    expect(screen.getByText(/층 바닥면적 × 79\.7%로 추정했습니다/)).toBeTruthy();
    expect(screen.getByText(/일반건축물 실측 아님/)).toBeTruthy();
  });

  it("일반건축물 층 개략 배치도 — 임대 공간 · 공용 · 공실 빗금 · 「전용 + 공용 = 층 바닥」", async () => {
    const est = { m2: 96, low: 85, high: 102, ratio: 0.8, basis: "근거 — 일반건축물 실측 아님" };
    mount({ ...TWIN, floors: TWIN.floors.map((f) => f.lv === 1 ? { ...f, excl_est: est } : f) });
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    expect(document.querySelector(".twin3d-plan-lease")).toBeTruthy();
    expect(document.querySelector(".twin3d-plan-common")).toBeTruthy();
    expect(screen.getByText("임대 공간 · 공실")).toBeTruthy();
    const sum = document.querySelector(".twin3d-plan-sum")!.textContent!;
    expect(sum).toContain("전용 96㎡");
    expect(sum).toContain("공용 24㎡");
    expect(sum).toContain("층 바닥 120㎡");
    // 2026-11-09 — 계단을 공용에서 따로 그린다(2층 이상 건물)
    expect(screen.getByLabelText("배치도 범례").textContent).toContain("공용(화장실·복도 등)");
    expect(screen.getByLabelText("배치도 범례").textContent).toContain("계단");
  });

  it("대장 실시간 조회가 되면 승강기 · 층별 용도 · 배치도 계단·승강기를 보이고, 안 되면 사유를 적는다", async () => {
    const est = { m2: 96, low: 85, high: 102, ratio: 0.8, basis: "근거" };
    const ledger_live = { status: "ok", source: "대장", elevators: { passenger: 1, emergency: 1 }, fields_missing: false, title: null,
      floors: { "1": { parts: [{ purps: "제1종근린생활시설", etc: "소매점", area_m2: 100 }, { purps: "제1종근린생활시설", etc: "계단실", area_m2: 12 }], stair_m2: 12, ev_m2: null } } };
    mount({ ...TWIN, ledger_live, floors: TWIN.floors.map((f) => f.lv === 1 ? { ...f, excl_est: est } : f) });
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    expect(screen.getAllByText(/승용 1 · 비상용 1대/).length).toBe(2);     // 건물 정보 · 배치도 안내
    expect(screen.getByText("대장 층별 용도")).toBeTruthy();
    expect(screen.getByText(/계단실/, { selector: "span" })).toBeTruthy();
    expect(document.querySelectorAll(".twin3d-plan-ev").length).toBe(2);
    expect(document.querySelector(".twin3d-plan-stair")).toBeTruthy();
    expect(screen.getByLabelText("배치도 범례").textContent).toContain("승강기(대장 대수)");
  });

  it("대장 조회가 거절되면 승강기는 그리지 않고 사유를 적는다", async () => {
    const est = { m2: 96, low: 85, high: 102, ratio: 0.8, basis: "근거" };
    mount({ ...TWIN, ledger_live: { status: "refused", source: "대장", error: "SERVICE_KEY_IS_NOT_REGISTERED_ERROR", elevators: null, fields_missing: false, title: null, floors: null },
      floors: TWIN.floors.map((f) => f.lv === 1 ? { ...f, excl_est: est } : f) });
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    expect(document.querySelectorAll(".twin3d-plan-ev").length).toBe(0);
    expect(screen.getAllByText(/조회를 거절해 표시하지 않음\(SERVICE_KEY_IS_NOT_REGISTERED_ERROR\)/).length).toBeGreaterThan(0);
  });

  it("상가정보 호수 대조 — 영업 기록 · 기록 없음(공실 가능) · 대조 불가를 표 · 배치도에 나눠 적는다", async () => {
    const stores_live = { status: "ok", source: "상가정보", live_status: "ok", has_ho: true, n_stores: 2, n_with_ho: 1,
      units_total: 3, units_matched: 1, units_unchecked: 0 };
    const units = [
      { ho: "201", area_m2: 40, purps: "음식점", store: { name: "카페A", ind: "카페" }, store_checked: true },
      { ho: "202", area_m2: 30, purps: "음식점", store: null, store_checked: true },
      { ho: "203", area_m2: 20, purps: "음식점", store: null, store_checked: false },
    ];
    mount({ ...TWIN, stores_live, floors: TWIN.floors.map((f) => f.lv === 2 ? { ...f, units, stores: [{ name: "카페A", ind: "카페", ho: "201" }] } : f) });
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    fireEvent.click(within(screen.getByRole("group", { name: "층 이동" })).getByRole("button", { name: "2F 영업 확인" }));
    expect(screen.getByRole("columnheader", { name: "상가정보" })).toBeTruthy();
    expect(screen.getByText("상가정보 영업 기록 1호", { exact: false })).toBeTruthy();
    expect(screen.getByText("기록 없음")).toBeTruthy();
    expect(document.querySelectorAll(".twin3d-store.is-unknown").length).toBe(1);
    expect(document.querySelector(".twin3d-units .twin3d-note")?.textContent).toContain("공실 가능성이지 확인된 공실이 아닙니다");   // 확인된 공실이라 하지 않는다
    expect(document.querySelectorAll(".twin3d-plan-cell.is-store").length).toBeGreaterThan(0);
    expect(document.querySelectorAll(".twin3d-plan-cell.is-none").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("배치도 범례").textContent).toContain("상가정보 기록 없음(공실 가능)");
    expect(screen.getByText("상가정보 점포")).toBeTruthy();
  });

  it("상가정보 점포에 호수가 하나도 없으면 열을 달지 않고 그 사유를 적는다", async () => {
    const stores_live = { status: "ok", source: "상가정보", live_status: "ok", has_ho: true, n_stores: 12, n_with_ho: 0,
      units_total: 1, units_matched: 0, units_unchecked: 1 };
    mount({ ...TWIN, stores_live, floors: TWIN.floors.map((f) => f.lv === 2 ? { ...f, units: [{ ho: "201", area_m2: 40, purps: "음식점", store: null, store_checked: false }],
      stores: [{ name: "카페A", ind: "카페", ho: null }] } : f) });
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    fireEvent.click(within(screen.getByRole("group", { name: "층 이동" })).getByRole("button", { name: "2F 영업 확인" }));
    expect(screen.queryByRole("columnheader", { name: "상가정보" })).toBeNull();
    expect(screen.getAllByText(/점포 12곳 모두 호수가 비어 있어 호실별로 맞추지 못했습니다/).length).toBeGreaterThan(0);
    expect(screen.getByText("상가정보 점포")).toBeTruthy();                        // 층 점포 목록은 그대로
  });

  it("건물 정보에 가스 · 전기 사용량(공공데이터포털) 링크와 찾을 지번을 단다", async () => {
    mount();
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    const gas = screen.getByRole("link", { name: /가스 사용량\(지번별 · 월별\)/ });
    expect(gas.getAttribute("href")).toBe("https://www.data.go.kr/data/15054213/fileData.do");
    expect(gas.getAttribute("target")).toBe("_blank");
    expect(screen.getByRole("link", { name: /^전기/ }).getAttribute("href")).toBe("https://www.data.go.kr/data/15054214/fileData.do");
    expect(screen.getByText(/집합건물은 지번 합계라 호실을 가를 수 없습니다/)).toBeTruthy();
    // 월별 값은 따로 부른다 — 옛 서버(404)면 자료 없음, 트윈은 그대로
    const sec = screen.getByRole("region", { name: "월별 가스 사용량" });
    expect(await within(sec).findByText(/가스 사용량 조회가 안 됐습니다/)).toBeTruthy();
  });

  it("상가정보 대조 응답이 없으면(옛 응답) 상가정보 열을 내지 않는다", async () => {
    mount();
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    fireEvent.click(within(screen.getByRole("group", { name: "층 이동" })).getByRole("button", { name: "2F 영업 확인" }));
    expect(screen.queryByRole("columnheader", { name: "상가정보" })).toBeNull();
    expect(screen.getByText("호실별 공실은 모릅니다. 대장의 호수·면적·용도입니다.")).toBeTruthy();
  });
  it("머리 핵심 요약 — 빈 층 · 월 임대 합계(추정 · 호가 아님) · 판정 기준일", async () => {
    mount();
    const kpis = await screen.findByLabelText("핵심 요약");
    expect(within(kpis).getByText("1개")).toBeTruthy();
    expect(within(kpis).getByText("약 900만원")).toBeTruthy();
    expect(within(kpis).getByText("빈 층 합계 · 호가 아님")).toBeTruthy();
    expect(within(kpis).getByText("2026-10-11")).toBeTruthy();
    expect(within(kpis).getAllByText("추정").length).toBeGreaterThan(0);        // 근거 등급
  });

  it("㎡/평 전환이 면적 상자 · 장면 라벨 단위를 바꾸고 기억한다", async () => {
    mount();
    await screen.findByRole("heading", { name: "1F · 공실확정" });
    await waitFor(() => expect(scene.create).toHaveBeenCalled());
    expect(scene.create.mock.calls[0][3]).toEqual({ quality: "auto", unit: "m2" });
    fireEvent.click(within(screen.getByRole("group", { name: "면적 단위" })).getByRole("button", { name: "평" }));
    expect(within(screen.getByRole("status", { name: "1F 면적" })).getByText("36.3평")).toBeTruthy();
    expect(handle.setAreaUnit).toHaveBeenLastCalledWith("py");
    expect(localStorage.getItem("placeos.twin.unit")).toBe("py");
  });

  it("층별 현황 — 위층부터 모든 층 · 누르면 장면에서 고른다", async () => {
    mount();
    const sec = await screen.findByRole("region", { name: "층별 현황" });
    const rows = within(sec).getAllByRole("button");
    expect(rows.map((b) => b.querySelector(".twin3d-fs-lv")?.textContent)).toEqual(["3F", "2F", "1F", "B1"]);
    expect(rows[2].textContent).toContain("월 900만원");
    await waitFor(() => expect(handle.selectFloor).toHaveBeenCalled());
    fireEvent.click(rows[1]);
    expect(handle.selectFloor).toHaveBeenLastCalledWith(2, true);
    expect(screen.getByRole("heading", { name: "2F · 영업 확인" })).toBeTruthy();
  });

  it("화면 도구 — 확대·축소 · 화질 · 단축키 안내, Esc 는 안내 창부터 닫고 대화상자 Esc 로 새지 않는다", async () => {
    const winKey = vi.fn();
    window.addEventListener("keydown", winKey);
    mount();
    await waitFor(() => expect(scene.create).toHaveBeenCalled());
    await waitFor(() => expect(handle.selectFloor).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "확대" }));
    expect(handle.zoomIn).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "축소" }));
    expect(handle.zoomOut).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /^표시/ }));
    fireEvent.click(within(screen.getByRole("group", { name: "품질 고르기" })).getByRole("button", { name: "표준" }));
    expect(handle.setQuality).toHaveBeenLastCalledWith("standard");
    expect(localStorage.getItem("placeos.twin.quality")).toBe("standard");
    const help = screen.getByRole("button", { name: "단축키" });
    fireEvent.click(help);
    expect(screen.getByRole("group", { name: "단축키 안내" })).toBeTruthy();
    fireEvent.keyDown(help, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "단축키 안내" })).toBeNull();
    expect(winKey).not.toHaveBeenCalled();
    window.removeEventListener("keydown", winKey);
  });

  it("전체 화면(F) — 브라우저 전체 화면이 없으면 대화상자 안에서 최대화하고 Esc 로 돌아온다", async () => {
    const winKey = vi.fn();
    window.addEventListener("keydown", winKey);
    mount();
    await waitFor(() => expect(scene.create).toHaveBeenCalled());
    const canvas = screen.getByTestId("twin-canvas");
    fireEvent.keyDown(canvas, { key: "ㄹ", code: "KeyF" });          // 한글 자판이어도 물리 키로
    expect(canvas.parentElement?.classList.contains("is-max")).toBe(true);
    expect(screen.getByRole("button", { name: "전체 화면 끝내기" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(canvas.parentElement?.classList.contains("is-max")).toBe(false);
    expect(winKey.mock.calls.filter(([e]) => (e as KeyboardEvent).key === "Escape")).toHaveLength(0);   // 대화상자(MapShell 의 Esc)는 그대로
    window.removeEventListener("keydown", winKey);
  });

  it("이미지 저장 — 출처 · 실측 아님 · 범례 줄을 넣어 내려받는다(S 키도 같다)", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    mount();
    await waitFor(() => expect(scene.create).toHaveBeenCalled());
    await waitFor(() => expect(handle.selectFloor).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "이미지 저장" }));
    const opts = handle.snapshot.mock.calls[0][0];
    expect(opts.footer[0]).toBe("보배빌딩 · 서울 강남구 테스트로 1");
    expect(opts.footer.join("\n")).toContain("창호·외장·옥상 설비·가로수·내부 배치·출입구는 표현용이고 실측이 아닙니다.");
    expect(opts.footer.join("\n")).toContain("정오 해 위치");
    expect(opts.legend.map((l) => l.text)).toContain("공실확정");
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".twin3d-toast")?.textContent).toMatch(/이미지를 저장했습니다/);
    fireEvent.keyDown(screen.getByTestId("twin-canvas"), { key: "s", code: "KeyS" });
    expect(handle.snapshot).toHaveBeenCalledTimes(2);
    click.mockRestore();
  });

  it("그림자 근거(계산한 정오 해 위치)를 범례에 적고, 느려서 화질을 낮추거나 확대 한계에 닿으면 알린다", async () => {
    mount();
    await waitFor(() => expect(scene.create).toHaveBeenCalled());
    expect(await screen.findByText(/그림자: 12월 4일 정오 해 위치\(위경도·날짜로 계산/)).toBeTruthy();
    const cb = scene.create.mock.calls[0][2];
    act(() => cb.onQuality({ mode: "auto", level: "standard", supportsHigh: true, reason: "slow" }));
    expect(document.querySelector(".twin3d-toast")?.textContent).toMatch(/화면이 느려 표준 품질로 바꿨어요\. 「표시」에서 고품질로 되돌릴 수 있어요/);
    act(() => cb.onZoom({ atMin: true, atMax: false }));
    expect(screen.getByRole("button", { name: "확대" }).getAttribute("aria-disabled")).toBe("true");
    act(() => cb.onZoomLimit());
    expect(document.querySelector(".twin3d-toast")?.textContent).toMatch(/고른 층이 화면에 다 보이는 곳까지만 확대됩니다/);
  });
  // ── 2026-12-04 시안 「후」 반영 ─────────────────────────────────────────────
  it("「표시」 — 주변 건물 · 가로수(표현용) · 층 라벨을 switch 로 켜고 끄고 풀이를 단다(단축키 N · T · L)", async () => {
    mount();
    await waitFor(() => expect(handle.setTrees).toHaveBeenCalledWith(true));
    fireEvent.click(screen.getByRole("button", { name: "표시" }));
    const pop = screen.getByRole("group", { name: "표시 옵션" });
    const trees = await within(pop).findByRole("switch", { name: "가로수(표현용)" });
    expect(trees.getAttribute("aria-checked")).toBe("true");
    expect(document.getElementById(trees.getAttribute("aria-describedby") ?? "")?.textContent).toBe("주소 도로 보도 · 건물 앞은 비움");
    fireEvent.click(trees);
    expect(handle.setTrees).toHaveBeenLastCalledWith(false);
    expect(trees.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(within(pop).getByRole("switch", { name: "주변 건물" }));
    expect(handle.setNeighbors).toHaveBeenLastCalledWith(false);
    expect(within(pop).getByText(/고품질: 접촉 그늘\(AO\) · MSAA 4× · 4096 그림자/)).toBeTruthy();
    const canvas = screen.getByTestId("twin-canvas");
    fireEvent.keyDown(canvas, { key: "n", code: "KeyN" });
    expect(handle.setNeighbors).toHaveBeenLastCalledWith(true);
    fireEvent.keyDown(canvas, { key: "l", code: "KeyL" });
    expect(handle.setLabels).toHaveBeenLastCalledWith(false);
    fireEvent.keyDown(canvas, { key: "t", code: "KeyT" });
    expect(handle.setTrees).toHaveBeenLastCalledWith(true);
  });

  it("평면 2D — 가운데에 크게(확대 · 맞춤), 오른쪽 배치도는 안내로 바뀌고 R · + · D 가 평면에 간다", async () => {
    mount();
    await waitFor(() => expect(scene.create).toHaveBeenCalled());
    await waitFor(() => expect(handle.selectFloor).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "평면 2D로 보기" }));
    expect(handle.setPlan).toHaveBeenLastCalledWith(true);
    const canvas = screen.getByTestId("twin-canvas");
    const view = canvas.parentElement!;
    expect(view.classList.contains("is-2d")).toBe(true);
    expect(screen.getByRole("heading", { name: /^1F 개략 배치도/ })).toBeTruthy();
    expect(screen.getByText(/개략 배치도는 가운데 「평면 2D」에 크게 열려 있습니다/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "시점 초기화" })).toBeNull();
    expect(screen.queryByRole("group", { name: "확대 · 축소" })).toBeNull();
    expect(screen.getByRole("button", { name: "SVG 저장" })).toBeTruthy();
    const zoom = screen.getByRole("group", { name: "평면 확대 · 축소" });
    expect(within(zoom).getByText("100%")).toBeTruthy();
    fireEvent.click(within(zoom).getByRole("button", { name: "평면 확대" }));
    expect(within(zoom).getByText("140%")).toBeTruthy();
    fireEvent.keyDown(canvas, { key: "r", code: "KeyR" });
    expect(within(zoom).getByText("100%")).toBeTruthy();
    expect(handle.resetView).not.toHaveBeenCalled();
    fireEvent.keyDown(canvas, { key: "+", code: "Equal" });
    expect(within(zoom).getByText("140%")).toBeTruthy();
    expect(handle.zoomIn).not.toHaveBeenCalled();
    fireEvent.keyDown(canvas, { key: "d", code: "KeyD" });
    expect(view.classList.contains("is-2d")).toBe(false);
    expect(screen.getByRole("button", { name: "내부 3D" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "시점 초기화" })).toBeTruthy();
  });

  it("평면 2D 머리글 — 한 호실이 두 조각으로 잘려도 호실 수는 호실 8개(조각 9개를 세던 것 · 운영 지하주차장 1층)", async () => {
    // 12 × 30m 판에 호실 8개 — 이 모양에서는 한 호실이 두 줄에 걸쳐 조각이 9개가 된다(twinGeometry 테스트와 같은 판)
    const lat0 = 37.52, lng0 = 127.02, dLat = 30 / 111320, dLng = 12 / (111320 * Math.cos((lat0 * Math.PI) / 180));
    const ring: [number, number][] = [[lat0, lng0], [lat0, lng0 + dLng], [lat0 + dLat, lng0 + dLng], [lat0 + dLat, lng0], [lat0, lng0]];
    const units = Array.from({ length: 8 }, (_, i) => ({ ho: `${101 + i}`, area_m2: i === 7 ? 41 : 40.7, purps: "소매점" }));
    mount({ ...TWIN, ring, floors: TWIN.floors.map((f) => (f.lv === 1 ? { ...f, area_m2: 360, units } : f)) });
    await waitFor(() => expect(scene.create).toHaveBeenCalled());
    await waitFor(() => expect(handle.selectFloor).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "평면 2D로 보기" }));
    const head = screen.getByRole("heading", { name: /^1F 개략 배치도/ });
    expect(head.textContent).toContain("호실 8개");
    expect(head.textContent).not.toContain("호실 9개");
  });

  it("평면 2D — 가로 400px 아래면 축척을 아래 왼쪽으로(is-narrow · 확대 단추와 안 겹침) · 막대는 화면 폭 안", async () => {
    const RO = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    const zero = { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return (this instanceof SVGSVGElement ? { ...zero, right: 260, bottom: 180, width: 260, height: 180 } : zero) as DOMRect;
    });
    try {
      mount();
      await waitFor(() => expect(scene.create).toHaveBeenCalled());
      await waitFor(() => expect(handle.selectFloor).toHaveBeenCalled());
      fireEvent.click(screen.getByRole("button", { name: "평면 2D로 보기" }));
      await waitFor(() => expect(document.querySelector(".twin3d-p2")?.classList.contains("is-narrow")).toBe(true));
      const bar = document.querySelector<HTMLElement>(".twin3d-p2-scale i");
      expect(bar).toBeTruthy();
      expect(parseInt(bar!.style.width, 10)).toBeLessThanOrEqual(120);
    } finally {
      rect.mockRestore();
      globalThis.ResizeObserver = RO;
    }
  });

  it("단축키 — 1·2·3 보기 방식(개략 배치에서 나온다) · I 개략 배치 · ↑↓ 층(Shift 는 기울이기) · ? 안내 · 입력칸에서는 안 먹는다", async () => {
    mount();
    await waitFor(() => expect(scene.create).toHaveBeenCalled());
    await waitFor(() => expect(handle.selectFloor).toHaveBeenCalled());
    const canvas = screen.getByTestId("twin-canvas");
    fireEvent.keyDown(canvas, { key: "2", code: "Digit2" });
    expect(handle.setMode).toHaveBeenLastCalledWith("exploded");
    fireEvent.keyDown(canvas, { key: "i", code: "KeyI" });
    expect(handle.setPlan).toHaveBeenLastCalledWith(true);
    fireEvent.keyDown(canvas, { key: "3", code: "Digit3" });
    expect(handle.setMode).toHaveBeenLastCalledWith("vacant");
    expect(handle.setPlan).toHaveBeenLastCalledWith(false);
    fireEvent.keyDown(canvas, { key: "ArrowUp" });
    expect(handle.handleKey).toHaveBeenLastCalledWith("PageUp");
    fireEvent.keyDown(canvas, { key: "ArrowDown", shiftKey: true });
    expect(handle.handleKey).toHaveBeenLastCalledWith("ArrowDown");
    fireEvent.keyDown(canvas, { key: "?" });
    expect(screen.getByRole("group", { name: "단축키 안내" })).toBeTruthy();
    handle.setMode.mockClear();
    fireEvent.keyDown(document.querySelector('input[type="file"]')!, { key: "1", code: "Digit1" });
    expect(handle.setMode).not.toHaveBeenCalled();
  });

  it("층 위 마우스 — 세 줄 요약(층 · 상태 / 넓이 · 월 임대 추정 / 클릭 · 더블클릭 안내)", async () => {
    mount();
    await waitFor(() => expect(scene.create).toHaveBeenCalled());
    await waitFor(() => expect(handle.selectFloor).toHaveBeenCalled());
    const cb = scene.create.mock.calls[0][2];
    const tip = document.querySelector(".twin3d-tip") as HTMLElement;
    act(() => cb.onHover({ floor: TWIN.floors.find((f) => f.lv === 1)!, x: 40, y: 50 }));
    expect(tip.hidden).toBe(false);
    expect([...tip.children].map((c) => c.textContent)).toEqual(["1F · 공실확정", "바닥 120㎡ · 월 900만원 추정", "더블클릭: 이 층으로 가까이"]);
    act(() => cb.onHover({ floor: TWIN.floors[0], x: 40, y: 50 }));
    expect([...tip.children].map((c) => c.textContent)).toEqual(["3F · 비상업", "바닥 100㎡", "클릭: 선택 · 더블클릭: 가까이"]);
    act(() => cb.onHover(null));
    expect(tip.hidden).toBe(true);
  });

  it("머리 요약 풀이 · 통계 타일 · 진입(개략) · 이미지 파일 이름", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    mount();
    const kpis = await screen.findByLabelText("핵심 요약");
    expect(within(kpis).getByText("지상 3개 층 중 · 지하 1개 층은 자료 없음")).toBeTruthy();
    expect(within(kpis).getByText("상가정보 점포 대조 · 현장 미확인")).toBeTruthy();
    expect(screen.getByText("도로 쪽 출입구에서 바로 진입")).toBeTruthy();
    expect(screen.getByText("바닥 평당 25만원")).toBeTruthy();
    await waitFor(() => expect(handle.selectFloor).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "이미지 저장" }));
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe("PlaceOS_보배빌딩_1F_외관.png");
    click.mockRestore();
  });
});
