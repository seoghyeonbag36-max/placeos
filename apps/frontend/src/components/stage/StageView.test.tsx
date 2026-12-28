/** 무대 — 무엇으로 열리고, 못 그릴 때 어디로 물러나는가. 3D 장면과 그림 지도 층은 모의다(픽셀은 실제 화면 확인이 본다) */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MapHostCtx, type MapHostValue } from "@/components/mapHostContext";
import type { OnVacant, PlanWhat } from "@/components/plan/planLayer";
import type { BuildingTwin, FloorVacancyUnit } from "@/lib/api";
import { saveStageView } from "@/lib/sceneSupport";
import { sceneFixture } from "@/test/sceneFixture";
import StageView, { type StageViewProps } from "./StageView";
import { CREDIT } from "./stageText";

const m = vi.hoisted(() => ({ support: vi.fn(), scene: vi.fn(), vacant: vi.fn(), twin: vi.fn(), plan: vi.fn(), split: vi.fn(), listed: vi.fn(), fail: null as null | ((why: "create" | "lost") => void) }));
vi.mock("@/lib/sceneSupport", async (load) => ({ ...(await load<typeof import("@/lib/sceneSupport")>()), sceneSupport: m.support }));
vi.mock("@/lib/sceneGeo", async (load) => ({ ...(await load<typeof import("@/lib/sceneGeo")>()), loadScene: m.scene, loadVacant: m.vacant, loadStageTwin: m.twin }));
vi.mock("@/components/plan/usePlanMap", () => ({ usePlanMap: m.plan, useSplitNames: m.split, useListed: m.listed }));
vi.mock("./StageScene", () => ({ default: ({ twin, name, floor, onFail }: { twin: BuildingTwin | null; name?: string; floor: number | null; onFail: (why: "create" | "lost") => void }) => {
  m.fail = onFail;
  return <p>3D 장면 {name ?? twin?.name ?? "상권"} {floor ?? "-"}</p>;
} }));
vi.mock("@/components/plan/PlanStill", () => ({ PlanStill: ({ twin, name }: { twin: BuildingTwin | null; name?: string }) => <p>물러난 그림 지도 {name ?? twin?.name ?? "상권"}</p> }));
vi.mock("@/components/plan/PickedPlace", () => ({ PickedPlace: ({ twin, name, shown, waiting }: { twin: BuildingTwin | null; name?: string; shown: boolean; waiting: boolean }) =>
  <p>짚은 자리 {name ?? twin?.name ?? "상권"} {shown ? "보임" : "가림"}{waiting && " 받는 중"}</p> }));

const twin = (id: string, name: string) => ({ id, name, floors: [], floors_above: 3, floors_below: 0, ring: [], lat: 37.52, lng: 127.02 }) as unknown as BuildingTwin;
function open(props: Partial<StageViewProps> = {}, host: MapHostValue = { map: null, ready: true, error: null }) {
  const ui = (p: Partial<StageViewProps>) => <MapHostCtx.Provider value={host}>
    <StageView track="page" districtId="demo" buildingId={null} floor={null} prefer="3d" {...props} {...p} /></MapHostCtx.Provider>;
  const r = render(ui({}));
  return { ...r, again: (p: Partial<StageViewProps>) => r.rerender(ui(p)) };
}
const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");
/** 지금 네이버 지도에 얹는 것 — 그림 지도 · 빈 층 */
const over = (): PlanWhat | null => m.plan.mock.calls[m.plan.mock.calls.length - 1][0];
/** 상가 건물을 그리는 자료(네이버 지도 그대로면 null) */
const laid = () => (over() && over()!.base !== "naver" ? over()!.file : null);
/** 이름을 따로 띄워 달라고 했는가 */
const splits = () => m.split.mock.calls[m.split.mock.calls.length - 1][0] as boolean;
/** 지도가 빈 층을 누르거나 마우스를 올렸다고 알린다 */
const point: OnVacant = (...a) => act(() => (m.plan.mock.calls[m.plan.mock.calls.length - 1][1] as OnVacant)(...a));
const unit = (building: string, floor: number, n: string) => ({ id: `vu-${building}-${floor}`, building_id: building, n, floor, floor_label: `${floor}층`, certainty: "confirmed" }) as FloorVacancyUnit;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.stubGlobal("Path2D", class {});
  m.support.mockReturnValue("full");
  m.scene.mockResolvedValue(sceneFixture()); m.vacant.mockResolvedValue([]);
  m.split.mockImplementation((wanted: boolean) => wanted); m.listed.mockReturnValue(null);
  m.twin.mockImplementation(async (_d: string, id: string) => twin(id, id === "b1" ? "보배빌딩" : "자료 밖 건물"));
});

describe("무대가 처음 보여 주는 것", () => {
  it("기기가 되면 화면이 고른 대로 열고, 사람이 누른 쪽을 다음에도 지킨다", async () => {
    open({ track: "platform" });
    expect(await screen.findByText("3D 장면 상권 -")).toBeTruthy();
    expect(laid()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "지도" }));
    expect(pressed("지도")).toBe("true");
    expect(laid()).toMatchObject({ id: "demo" });
    expect(localStorage.getItem("placeos.stage.view")).toBe("map");
  });

  it("무대 밖에서 지도로 돌릴 수 있고(Page 의 레이어 단추), 지금 보기를 셸에 알린다", async () => {
    const onView = vi.fn();
    open({ onView });
    await screen.findByText("3D 장면 상권 -");
    expect(onView).toHaveBeenLastCalledWith("3d");
    act(() => saveStageView("map"));
    expect(pressed("지도")).toBe("true");
    expect(onView).toHaveBeenLastCalledWith("map");
  });

  it("느린 기기는 지도로 열고, 누르면 3D 를 켠다", async () => {
    m.support.mockReturnValue("weak");
    open();
    await waitFor(() => expect(laid()).toMatchObject({ id: "demo" }));
    expect(screen.queryByText(/3D 장면/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    expect(await screen.findByText("3D 장면 상권 -")).toBeTruthy();
  });

  it("3D 를 못 그리는 기기에는 3D 단추가 없고, 그림 지도는 그대로 깐다", async () => {
    m.support.mockReturnValue("none");
    open();
    await waitFor(() => expect(laid()).toMatchObject({ id: "demo" }));
    expect(screen.queryByRole("button", { name: "3D" })).toBeNull();
    expect(m.vacant).not.toHaveBeenCalled();
  });

  it("지도가 서기 전에는 3D 를 짓지 않는다", async () => {
    vi.useFakeTimers();
    open({ track: "platform" }, { map: null, ready: false, error: null });
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(screen.queryByText(/3D 장면/)).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(screen.getByText("3D 장면 상권 -")).toBeTruthy();
    vi.useRealTimers();
  });
});

describe("물러나기", () => {
  it("그림 자료가 없는 상권은 네이버 지도만 남긴다 — 단추도 없다", async () => {
    m.scene.mockResolvedValue(null);
    open();
    await waitFor(() => expect(screen.queryByRole("button", { name: "3D" })).toBeNull());
    expect(screen.queryByRole("button", { name: "그림 지도" })).toBeNull();
    expect(laid()).toBeNull();
  });

  it("3D 자료에 없는 건물이면 지도로 보여 주고 그렇다고 적는다", async () => {
    const { again } = open({ buildingId: "b1", floor: 2 });
    expect(await screen.findByText("3D 장면 보배빌딩 2")).toBeTruthy();
    again({ buildingId: "b9", floor: null });
    expect(await screen.findByText("이 건물은 3D 자료가 없어 지도로 보여 드려요.")).toBeTruthy();
    expect(pressed("지도")).toBe("true");
  });

  it("건물을 바꿔 받는 동안에는 앞 장면을 그대로 둔다", async () => {
    const { again } = open({ buildingId: "b1" });
    await screen.findByText("3D 장면 보배빌딩 -");
    m.twin.mockReturnValue(new Promise(() => {}));
    again({ buildingId: "b2" });
    expect(screen.getByText("3D 장면 보배빌딩 -")).toBeTruthy();
  });

  it("그리다 멈추면 지도로 바꾸고, 다시 누르면 켠다. 아예 못 만들면 단추를 걷는다", async () => {
    open();
    await screen.findByText("3D 장면 상권 -");
    act(() => m.fail!("lost"));
    expect(screen.getByText(/3D 화면이 멈춰 지도로 바꿨어요/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    expect(screen.getByText("3D 장면 상권 -")).toBeTruthy();
    act(() => m.fail!("create"));
    expect(screen.queryByRole("button", { name: "3D" })).toBeNull();
  });
});

describe("그림 지도와 네이버 지도", () => {
  it("네이버 지도를 못 띄우면 색 풀이와 바탕 고르기를 걷고, 3D 는 그대로 고를 수 있다", async () => {
    saveStageView("map");
    open({}, { map: null, ready: false, error: "지도 SDK 를 받지 못했습니다" });
    expect(await screen.findByRole("button", { name: "3D" })).toBeTruthy();
    await waitFor(() => expect(m.scene).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "그림 지도" })).toBeNull();
    expect(screen.queryByRole("list", { name: "지도 색" })).toBeNull();
    expect(screen.queryByText(CREDIT)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    expect(await screen.findByText("3D 장면 상권 -")).toBeTruthy();
  });

  it("처음에는 네이버의 이름이 보이는 기본 지도다. 바탕을 바꾸면 고른 것을 기억하고, 그림 지도의 출처는 늘 적는다", async () => {
    open({ prefer: "map" });
    await waitFor(() => expect(over()).toMatchObject({ base: "mixed", marks: null, range: false, pins: false }));
    expect(pressed("기본 지도")).toBe("true");
    expect(screen.queryByRole("list", { name: "지도 색" })).toBeNull();        // 견본이 흰 네모 하나뿐이면 빈 체크박스로 보인다
    expect(screen.queryByText(CREDIT)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "그림 지도" }));
    expect(over()).toMatchObject({ base: "plan" });
    expect(splits()).toBe(false);
    expect(screen.getByRole("list", { name: "지도 색" }).textContent).toBe("조사한 상가길 쪽 벽옆 건물과 붙은 벽그 밖의 건물횡단보도 추정");
    expect(screen.getByText(CREDIT)).toBeTruthy();   // 「읽는 법」을 열지 않아도 — 자료 이용 조건이다
    expect(localStorage.getItem("placeos.map.base.2")).toBe("plan");
    fireEvent.click(screen.getByRole("button", { name: "네이버 지도" }));
    expect(over()).toBeNull();
    expect(screen.queryByRole("list", { name: "지도 색" })).toBeNull();
    expect(screen.queryByText(CREDIT)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "기본 지도" }));
    expect(over()).toMatchObject({ base: "mixed" });
    expect(localStorage.getItem("placeos.map.base.2")).toBe("mixed");
  });

  it("기본이 그림 지도이던 때 고른 바탕은 이어받지 않는다 — 새 기본 지도를 못 보게 된다", async () => {
    localStorage.setItem("placeos.map.base", "naver");
    open({ prefer: "map" });
    await waitFor(() => expect(over()).toMatchObject({ base: "mixed" }));
  });

  it("이름을 따로 띄우지 못하면 흰 상가를 얹지 않는다 — 네이버의 이름을 덮는다. 네이버 지도 그대로에 빈 층만 얹는다", async () => {
    m.split.mockReturnValue(false);
    m.vacant.mockResolvedValue([unit("b1", 1, "가빌딩")]);
    open({ track: "platform", prefer: "map" });
    await waitFor(() => expect(over()?.marks).toHaveLength(1));
    expect(splits()).toBe(true);
    expect(over()).toMatchObject({ base: "naver", range: true, pins: true });
    expect(pressed("기본 지도")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "읽는 법" }));
    expect(screen.getByRole("region", { name: "지도 읽는 법" }).textContent).not.toContain("흰 건물");
  });

  it("지도를 처음 볼 때 이름을 띄우고, 3D 를 오가거나 희망서로 넘어가도 그대로 둔다 — 타일을 다시 받지 않는다. 자료 없는 상권에서는 하지 않는다", async () => {
    const r = open();
    await screen.findByText("3D 장면 상권 -");
    expect(splits()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "지도" }));
    expect(splits()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    expect(splits()).toBe(true);
    r.again({ track: "proposal" });
    expect(splits()).toBe(true);
    r.unmount();
    m.scene.mockResolvedValue(null);
    open({ prefer: "map" });
    await waitFor(() => expect(splits()).toBe(false));
  });

  it("Page 의 빈 건물은 목록이 넘긴 대로 이름 아래에 칠한다 — 숫자와 실측 범위는 없고, 누르기는 목록의 도형이 맡는다", async () => {
    m.listed.mockReturnValue([{ id: "b1", ring: [[127.02, 37.52], [127.0201, 37.52], [127.0201, 37.5201]], sure: false }]);
    open({ prefer: "map" });
    await waitFor(() => expect(over()?.marks).toHaveLength(1));
    const [mark] = over()!.marks!;
    expect(mark).toMatchObject({ id: "b1", sure: false, k: 0 });
    expect(mark.ring).toHaveLength(3);
    // [경도, 위도] 를 상권 원점에서 잰 미터로 옮긴다 — 동쪽으로 약 9m, 북쪽으로 약 11m
    expect(mark.ring[1][0] - mark.ring[0][0]).toBeCloseTo(8.8, 0); expect(mark.ring[2][1] - mark.ring[1][1]).toBeCloseTo(11.1, 0);
    expect(over()).toMatchObject({ base: "mixed", range: false, pins: false, soft: false });      // 옅게 물리는 것은 Platform · Proposal 이다
    expect(m.plan.mock.calls[m.plan.mock.calls.length - 1][1]).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "그림 지도" }));
    expect(over()!.marks).toBeNull();
  });

  it("이름표는 패널이 부르는 이름을 쓴다 — 목록은 지번, 3D 는 대장 이름이라 같은 건물이 둘로 보였다", async () => {
    const onNamed = vi.fn(), r = open({ track: "proposal", buildingId: "b1", buildingName: "신사동 1-1", onNamed });
    await screen.findByText("3D 장면 신사동 1-1 -");
    expect(onNamed).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "지도" }));
    expect(screen.getByText("짚은 자리 신사동 1-1 보임")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "3D" }));
    // 다음 건물을 받는 동안에는 앞 건물이 서 있다 — 새 이름을 앞 건물에 붙이지 않는다
    m.twin.mockReturnValue(new Promise(() => {}));
    r.again({ track: "proposal", buildingId: "b2", buildingName: "신사동 2-2", onNamed });
    expect(screen.getByText("3D 장면 신사동 1-1 -")).toBeTruthy();
    expect(screen.getByText("짚은 자리 신사동 1-1 가림 받는 중")).toBeTruthy();
  });
});

describe("Proposal 지도 — Platform · Page 와 같은 지도에 희망서를 쓰는 자리를 짚는다(2026-12-25 사용자 요청)", () => {
  beforeEach(() => { m.vacant.mockResolvedValue([unit("b1", 1, "보배빌딩"), unit("b1", 2, "보배빌딩"), unit("b2", 3, "나빌딩")]); });

  it("Platform 과 같은 빈 층 · 숫자 · 실측 범위를 옅은 건물 위에 얹고, 바탕도 셋 가운데 고른다. 3D 는 지도를 기다리지 않는다", async () => {
    const onNamed = vi.fn();
    open({ track: "proposal", buildingId: "b1", onNamed }, { map: null, ready: false, error: null });
    await screen.findByText("3D 장면 보배빌딩 -");
    expect(onNamed).toHaveBeenCalledWith("building", "b1", "보배빌딩");
    expect(over()).toBeNull(); expect(splits()).toBe(false);
    expect(screen.getByText("짚은 자리 보배빌딩 가림")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "지도" }));
    expect(screen.getByText("짚은 자리 보배빌딩 보임")).toBeTruthy();
    expect(over()).toMatchObject({ base: "mixed", range: true, pins: true, soft: true });
    expect(over()!.marks).toHaveLength(2);
    expect(splits()).toBe(true);
    expect(screen.getByRole("list", { name: "지도 색" }).textContent).toBe("희망서를 쓰는 자리빈 층이 있는 건물빈 층이 추정뿐인 건물12그 둘레의 빈 층 수실측 범위");
    fireEvent.click(screen.getByRole("button", { name: "그림 지도" }));
    expect(over()).toMatchObject({ base: "plan", soft: true });
    expect(screen.getByText(CREDIT)).toBeTruthy();
  });

  it("고른 건물이 없으면 상권 전체를 보이고, 없는 자리를 풀이하지 않는다", async () => {
    open({ track: "proposal", prefer: "map" });
    await waitFor(() => expect(over()?.marks).toHaveLength(2));
    expect(screen.getByText("짚은 자리 상권 보임")).toBeTruthy();
    expect(screen.getByRole("list", { name: "지도 색" }).textContent).not.toContain("희망서를 쓰는 자리");
  });

  it("건물을 눌러도 자리를 바꾸지 않는다 — 몇 층이 비었는지 띄우고, 지도를 다시 만지면 걷는다. 숫자를 누르면 다가간다", async () => {
    const el = document.createElement("div"), map = { getElement: () => el, getZoom: () => 16, setZoom: vi.fn(), setCenter: vi.fn() };
    vi.stubGlobal("naver", { maps: { LatLng: class { constructor(public a: number, public b: number) {} } } });
    const onPick = vi.fn(), { container } = open({ track: "proposal", buildingId: "b1", prefer: "map", onPick }, { map, ready: true, error: null } as never);
    await waitFor(() => expect(over()?.marks).toHaveLength(2));
    const marks = over()!.marks!, tip = container.querySelector<HTMLElement>(".stage-tip")!;
    point([marks[1]], 100, 100, true);
    expect(tip.hidden).toBe(false);
    expect(tip.textContent).toBe("나빌딩3층 비어 있음");
    fireEvent(el, new Event("pointerdown"));
    expect(tip.hidden).toBe(true);
    point(marks, 100, 100, true);
    expect(tip.hidden).toBe(true);
    expect(map.setZoom).toHaveBeenCalledExactlyOnceWith(17);
    expect(onPick).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("네이버 지도를 못 띄우면 상권 그림 지도로 물러나고, 고를 수 없는 바탕은 걷는다", async () => {
    saveStageView("map");
    open({ track: "proposal", buildingId: "b1" }, { map: null, ready: false, error: "지도 SDK 를 받지 못했습니다" });
    expect(await screen.findByText("물러난 그림 지도 보배빌딩")).toBeTruthy();
    expect(screen.queryByText(/짚은 자리/)).toBeNull();
    expect(screen.queryByRole("group", { name: "지도 바탕" })).toBeNull();
  });
});

describe("Platform 지도의 빈 층", () => {
  const list = () => screen.getByRole("list", { name: "지도 색" }).textContent;
  beforeEach(() => { m.vacant.mockResolvedValue([unit("b1", 1, "가빌딩"), unit("b1", 2, "가빌딩"), unit("b2", 3, "나빌딩")]); });

  it("건물 모양 자료가 없는 건물은 점으로 얹고 그 뜻을 풀어 적는다. 점을 누르면 그 건물이 열린다", async () => {
    m.vacant.mockResolvedValue([unit("b1", 1, "보배빌딩"), { ...unit("none", 2, "모양없는빌딩"), lat: 37.52, lng: 127.02 }]);
    const onPick = vi.fn(), { container } = open({ track: "platform", prefer: "map", onPick });
    await waitFor(() => expect(over()?.marks).toHaveLength(2));
    expect(list()).toBe("빈 층이 있는 건물빈 층이 추정뿐인 건물모양 자료가 없는 건물12그 둘레의 빈 층 수실측 범위");
    fireEvent.click(screen.getByRole("button", { name: "읽는 법" }));
    expect(screen.getByRole("region", { name: "지도 읽는 법" }).textContent).toContain("동그란 점은 빈 층이 있는데 건물 모양 자료가 없는 곳이에요");
    const dot = over()!.marks![1];
    point([dot], 100, 100, false);
    expect(container.querySelector(".stage-tip")!.textContent).toBe("모양없는빌딩2층 비어 있음");
    point([dot], 100, 100, true);
    expect(onPick).toHaveBeenCalledWith("none");
  });

  it("바탕이 무엇이든 빈 층이 있는 건물과 숫자를 얹고, 풀이를 늘 적는다", async () => {
    open({ track: "platform", prefer: "map" });
    await waitFor(() => expect(over()?.marks).toHaveLength(2));
    expect(over()).toMatchObject({ base: "mixed", range: true, pins: true, soft: true });
    expect(list()).toBe("빈 층이 있는 건물빈 층이 추정뿐인 건물12그 둘레의 빈 층 수실측 범위");
    fireEvent.click(screen.getByRole("button", { name: "읽는 법" }));
    expect(screen.getByRole("region", { name: "지도 읽는 법" }).textContent).toContain("상권의 경계는 아니에요");
    fireEvent.click(screen.getByRole("button", { name: "네이버 지도" }));
    expect(over()).toMatchObject({ base: "naver", range: true, pins: true });
    expect(over()!.marks).toHaveLength(2);
    expect(list()).toContain("빈 층이 있는 건물");
  });

  it("Page 지도에는 얹지 않는다 — 검색 · 조건을 따르는 제 목록이 그린다", async () => {
    open({ track: "page", prefer: "map" });
    await waitFor(() => expect(laid()).toBeTruthy());
    await waitFor(() => expect(m.vacant).toHaveBeenCalled());
    expect(over()!.marks).toBeNull();
    expect(m.plan.mock.calls[m.plan.mock.calls.length - 1][1]).toBeUndefined();
  });

  it("3D 를 못 그리는 기기에서도 빈 층은 보인다. 자료를 받는 동안에는 온다고 알린다", async () => {
    m.support.mockReturnValue("none");
    let send = (_: FloorVacancyUnit[]) => {};
    m.vacant.mockReturnValue(new Promise((ok) => { send = ok; }));
    open({ track: "platform" });
    const coming = () => m.plan.mock.calls[m.plan.mock.calls.length - 1][2];
    await waitFor(() => expect(laid()).toBeTruthy());
    expect(coming()).toBe(true);
    await act(async () => send([unit("b1", 1, "가빌딩")]));
    expect(over()!.marks).toHaveLength(1);
    expect(coming()).toBe(false);
  });

  it("올리면 어느 건물 몇 층인지, 숫자면 몇 곳 몇 동인지 적고, 건물을 누르면 그 건물로 간다", async () => {
    const onPick = vi.fn();
    const { container } = open({ track: "platform", prefer: "map", onPick });
    await waitFor(() => expect(over()?.marks).toHaveLength(2));
    const marks = over()!.marks!, tip = container.querySelector<HTMLElement>(".stage-tip")!;
    point([marks[0]], 100, 100, false);
    expect(tip.hidden).toBe(false);
    expect(tip.textContent).toBe("가빌딩1층, 2층 비어 있음");
    point(marks, 100, 100, false);
    expect(tip.textContent).toBe("빈 층 3곳건물 2동, 누르면 가까이 봐요");
    point([], 0, 0, false);
    expect(tip.hidden).toBe(true);
    point([marks[1]], 100, 100, true);
    expect(onPick).toHaveBeenCalledExactlyOnceWith("b2");
  });

  it("업종 칩을 고르는 단계에는 숫자를 비우고, 옆 건물을 잘못 눌러도 화면을 옮기지 않는다", async () => {
    const onPick = vi.fn();
    open({ track: "platform", prefer: "map", chips: true, onPick });
    await waitFor(() => expect(over()?.marks).toHaveLength(2));
    expect(over()!.pins).toBe(false);
    expect(list()).toBe("빈 층이 있는 건물빈 층이 추정뿐인 건물실측 범위");
    expect(screen.getByLabelText("지도 읽는 법").textContent).toContain("숫자 자리에 업종 칩이 서요");
    point([over()!.marks![0]], 100, 100, true);
    expect(onPick).not.toHaveBeenCalled();
  });
});
