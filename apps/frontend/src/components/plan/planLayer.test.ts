/** 그림 지도를 네이버 지도에 까는 층 — 언제 보이고, 언제 다시 그리고, 다 걷는가 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installNaverStub, removeNaverStub, type NaverStub } from "@/test/naverStub";
import { sceneFixture } from "@/test/sceneFixture";
import type { NaverMap, NaverMaps } from "@/lib/naverTypes";
import { vacancyMarks } from "@/lib/vacancyMarks";
import { sceneDistrict } from "@/lib/sceneGeo";
import { paintPlan } from "./planPaint";
import { createPlanLayer, PLAN_MIN_ZOOM, VACANT_MIN_ZOOM, type PlanWhat } from "./planLayer";
import { paintPins, paintRange, paintRangeName, paintVacant, vacantPins } from "./vacantPaint";

vi.mock("./planPaint", async (load) => ({ ...(await load<typeof import("./planPaint")>()), paintPlan: vi.fn(), planModel: () => ({ box: [-100, -100, 100, 100] }) }));
vi.mock("./vacantPaint", () => ({ paintPins: vi.fn(), paintRange: vi.fn(), paintRangeName: vi.fn(), paintVacant: vi.fn(), vacantPins: vi.fn() }));
const paint = vi.mocked(paintPlan), file = sceneFixture();
const plan = (over: Partial<PlanWhat> = {}): PlanWhat => ({ file, base: true, marks: null, pins: false, ...over });
/** 두 상가(b1 · b2)에 빈 층이 하나씩 */
const marks = vacancyMarks(sceneDistrict(file, [
  { id: "vu-b1-1", building_id: "b1", n: "가", floor: 1, floor_label: "1층", certainty: "confirmed" },
  { id: "vu-b2-2", building_id: "b2", n: "나", floor: 2, floor_label: "2층", certainty: "probable" },
] as never, "시험"));

let naver: NaverStub, map: NaverMap & { zoom: number; at: [number, number] }, mapPane: HTMLElement, overlays: { drawNow(): void }[];
const onShown = vi.fn(), onVacant = vi.fn();

/** 한 확대 단계에 두 배가 되는 투영. 지도 판의 원점은 (37.52, 127.02) */
const project = (c: { lat(): number; lng(): number }) => {
  const k = 2 ** (map.zoom - 17);
  return { x: (c.lng() - 127.02) * 88_000 * k, y: -(c.lat() - 37.52) * 111_320 * k };
};
beforeEach(() => {
  naver = installNaverStub();
  overlays = [];
  mapPane = document.createElement("div");
  const middle = document.createElement("div"), layer = document.createElement("div");
  middle.append(layer); mapPane.append(middle);
  class OverlayView {
    constructor() { overlays.push({ drawNow: () => (this as unknown as { draw(): void }).draw() }); }
    setMap(m: unknown) {
      const self = this as unknown as { onAdd(): void; draw(): void; onRemove(): void };
      if (m) { self.onAdd(); self.draw(); } else self.onRemove();
    }
    getPanes() { return { overlayLayer: layer }; }
    getProjection() { return { fromCoordToOffset: project }; }
  }
  const maps = window.naver!.maps as unknown as { OverlayView: unknown; LatLng: new (a: number, b: number) => never };
  maps.OverlayView = OverlayView;
  map = Object.assign(new (window.naver!.maps.Map as unknown as new (el: unknown, o: unknown) => NaverMap)(null, { zoom: 17 }), {
    at: [37.52, 127.02] as [number, number], getSize: () => ({ width: 800, height: 600 }), getCenter: () => new maps.LatLng(map.at[0], map.at[1]),
  }) as unknown as typeof map;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as never);
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => { f(); return 0; });
  for (const f of [paintPlan, paintPins, paintRange, paintRangeName, paintVacant]) vi.mocked(f as () => void).mockClear();
  vi.mocked(vacantPins).mockReturnValue([]);
  onShown.mockClear(); onVacant.mockClear();
});
afterEach(removeNaverStub);
const layer = () => createPlanLayer(map, window.naver!.maps as NaverMaps, onShown, onVacant)!;
/** 원점에서 동 · 북으로 잰 자리(m)의 지도 이벤트 */
const at = (x: number, y: number) => ({ coord: new naver.LatLng(37.52 + y / 111_320, 127.02 + x / 88_000) });
const pane = () => mapPane.querySelector<HTMLElement>("[data-plan]");

describe("createPlanLayer", () => {
  it("SDK 가 직접 그리기를 못 하면 아무것도 하지 않는다 — 네이버 타일이 그대로 남는다", () => {
    delete (window.naver!.maps as unknown as { OverlayView?: unknown }).OverlayView;
    expect(createPlanLayer(map, window.naver!.maps as NaverMaps, onShown)).toBeNull();
    expect(naver.liveListeners()).toHaveLength(0);
  });

  it("타일 위 · 마커 아래에 깔고, 누르기는 지도에 넘긴다", () => {
    layer().show(plan());
    expect(pane()!.style.zIndex).toBe("50");
    expect(pane()!.style.pointerEvents).toBe("none");
    expect(paint).toHaveBeenCalledTimes(1);
    const { kx, ky, w, h } = paint.mock.calls[0][2];
    expect(kx).toBeCloseTo(1, 1); expect(ky).toBeCloseTo(1, 2);
    expect([w, h]).toEqual([1600, 1200]);       // 화면보다 사방 절반씩 넓게
    expect(onShown).toHaveBeenLastCalledWith(true, false);
  });

  it("멀리 줄이면 걷고, 다시 다가가면 새 배율로 그린다", () => {
    layer().show(plan());
    map.zoom = PLAN_MIN_ZOOM - 1; overlays[0].drawNow();
    expect(pane()!.style.display).toBe("none");
    expect(onShown).toHaveBeenLastCalledWith(false, false);
    map.zoom = PLAN_MIN_ZOOM; overlays[0].drawNow();
    expect(onShown).toHaveBeenLastCalledWith(true, false);
    expect(paint).toHaveBeenCalledTimes(2);
    expect(paint.mock.calls[1][2].kx).toBeCloseTo(0.25, 2);
  });

  it("끄는 동안에는 그려 둔 자리를 벗어날 때만 다시 그리고, 상권에서 멀어지면 안개를 걷는다", () => {
    layer().show(plan());
    map.at = [37.52, 127.0205]; naver.emit(map, "bounds_changed");
    expect(paint).toHaveBeenCalledTimes(1);
    const cover = pane()!.firstElementChild as HTMLElement;
    expect(cover.style.opacity).toBe("0.86");
    map.at = [37.52, 127.03]; naver.emit(map, "bounds_changed");
    expect(paint).toHaveBeenCalledTimes(2);
    expect(cover.style.opacity).toBe("0");
  });

  it("확대하는 동안 그림을 늘려 두고, 끝나면 되돌려 새로 그린다", () => {
    layer().show(plan());
    const canvas = pane()!.querySelector("canvas")!;
    naver.emit(map, "zoomstart", { _dstScale: 2 });
    expect(canvas.style.transform).toBe("scale(2)");
    map.zoom = 18; overlays[0].drawNow();
    expect(canvas.style.transform).toBe("");
    expect(paint).toHaveBeenCalledTimes(2);
  });

  it("두 손가락으로 벌리는 만큼 따라 늘린다", () => {
    layer().show(plan());
    // SDK 의 `offset` 은 지도를 끈 만큼 어긋난다 — 좌표로 붙잡는다
    naver.emit(map, "pinch", { pointerEvent: { scale: 1.4 }, offset: { x: 9, y: 9 }, ...at(100, 50) });
    const { transform, transformOrigin } = pane()!.querySelector("canvas")!.style;
    expect(transform).toBe("scale(1.4)");
    expect(transformOrigin.match(/[\d.]+/g)!.map(Number).map(Math.round)).toEqual([900, 550]);
  });

  it("빈 층을 얹으면 실측 범위 · 건물 · 이름 · 숫자를 그린다. 길 이름보다 먼저 그려 이름을 덮지 않는다", () => {
    layer().show(plan({ marks, pins: true }));
    expect(onShown).toHaveBeenLastCalledWith(true, true);
    expect(paintVacant).not.toHaveBeenCalled();          // 그림을 그리다가 길 이름 앞에서 부른다
    (paint.mock.calls[0][3] as () => void)();
    expect(vi.mocked(paintRange).mock.calls[0][3]).toBe(true);
    expect(vi.mocked(paintVacant).mock.calls[0][1]).toBe(marks);
    expect(paintRangeName).toHaveBeenCalledTimes(1);
    expect(paintPins).toHaveBeenCalledTimes(1);
  });

  it("네이버 지도가 바탕이면 그림은 깔지 않고 빈 층만 얹는다. 업종 칩이 서는 단계에는 숫자를 적지 않는다", () => {
    const g = { setTransform: vi.fn(), clearRect: vi.fn() };
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(g as never);
    layer().show(plan({ base: false, marks }));
    expect(onShown).toHaveBeenLastCalledWith(false, true);
    expect(paint).not.toHaveBeenCalled();
    expect((pane()!.firstElementChild as HTMLElement).style.opacity).toBe("0");
    expect(g.clearRect).toHaveBeenCalled();
    expect(paintVacant).toHaveBeenCalledTimes(1);
    expect(paintPins).not.toHaveBeenCalled();
  });

  it("그림을 걷는 배율에서도 실측 범위와 숫자는 남는다 — 건물은 점보다 작아 그리지 않는다", () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({ setTransform: vi.fn(), clearRect: vi.fn() } as never);
    map.zoom = PLAN_MIN_ZOOM - 1;
    layer().show(plan({ marks, pins: true }));
    expect(onShown).toHaveBeenLastCalledWith(false, true);
    expect(paintRange).toHaveBeenCalledTimes(1);
    expect(paintPins).toHaveBeenCalledTimes(1);
    expect(paintVacant).not.toHaveBeenCalled();
    map.zoom = VACANT_MIN_ZOOM - 1; overlays[0].drawNow();
    expect(onShown).toHaveBeenLastCalledWith(false, false);
  });

  it("빈 층에 마우스를 올리면 그 건물을, 벗어나면 없다고 한 번만 알린다", () => {
    const setCursor = vi.fn();
    Object.assign(map, { setCursor });
    layer().show(plan({ marks, pins: true }));
    naver.emit(map, "mousemove", at(6, 15));             // b1 한가운데
    expect(onVacant).toHaveBeenLastCalledWith([marks[0]], expect.closeTo(406, 0), expect.closeTo(285, 0), false);
    expect(setCursor).toHaveBeenLastCalledWith("pointer");
    naver.emit(map, "mousemove", at(-60, -60));
    expect(onVacant).toHaveBeenLastCalledWith([], expect.any(Number), expect.any(Number), false);
    expect(setCursor).toHaveBeenLastCalledWith("auto");
    naver.emit(map, "mousemove", at(-61, -61));
    expect(onVacant).toHaveBeenCalledTimes(2);
  });

  it("누르면 숫자가 먼저, 다음이 건물이다. 빈 자리를 누른 것은 알리지 않는다", () => {
    vi.mocked(vacantPins).mockReturnValue([{ kind: "count", x: -10, y: -40, w: 30, h: 23, text: "2", guess: "", size: 12, sure: true, marks }]);
    layer().show(plan({ marks, pins: true }));
    naver.emit(map, "click", at(0, 30));                 // 숫자 위
    expect(onVacant).toHaveBeenLastCalledWith(marks, expect.any(Number), expect.any(Number), true);
    naver.emit(map, "click", at(17, 12));                // b2, 숫자 밖
    expect(onVacant).toHaveBeenLastCalledWith([marks[1]], expect.any(Number), expect.any(Number), true);
    naver.emit(map, "click", at(-60, -60));
    expect(onVacant).toHaveBeenCalledTimes(2);
  });

  it("손가락으로 한 번 누르면 한 번만 알린다 — 뒤따라온 흉내 낸 마우스가 다가간 자리의 건물을 누르지 않는다", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000), finger = { x: 400, y: 270 };
    vi.mocked(vacantPins).mockReturnValue([{ kind: "count", x: -10, y: -40, w: 30, h: 23, text: "2", guess: "", size: 12, sure: true, marks }]);
    layer().show(plan({ marks, pins: true }));
    naver.emit(map, "click", { ...at(0, 30), offset: finger });
    expect(onVacant).toHaveBeenCalledTimes(1);
    vi.mocked(vacantPins).mockReturnValue([]);           // 다가가서 숫자는 걷히고, 손가락 밑에 b1 이 왔다
    now.mockReturnValue(1040);
    naver.emit(map, "mousemove", { ...at(6, 15), offset: finger });
    naver.emit(map, "click", { ...at(6, 15), offset: finger });
    expect(onVacant).toHaveBeenCalledTimes(1);
    naver.emit(map, "click", { ...at(6, 15), offset: { x: 430, y: 270 } });   // 다른 자리를 이어서 눌렀다
    expect(onVacant).toHaveBeenLastCalledWith([marks[0]], expect.any(Number), expect.any(Number), true);
    now.mockReturnValue(2000);
    naver.emit(map, "click", { ...at(6, 15), offset: { x: 430, y: 270 } });   // 같은 자리를 다시 눌렀다
    expect(onVacant).toHaveBeenCalledTimes(3);
    now.mockRestore();
  });

  it("걷으면 그림도 리스너도 남기지 않는다", () => {
    const l = layer();
    l.show(plan());
    l.dispose();
    expect(pane()).toBeNull();
    expect(naver.liveListeners()).toHaveLength(0);
    expect(onShown).toHaveBeenLastCalledWith(false, false);
  });
});
