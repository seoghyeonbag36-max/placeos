/** 우리 그림을 네이버 지도에 까는 층 — 언제 보이고, 언제 다시 그리고, 무엇을 네이버의 이름 아래와 위에 두고, 다 걷는가 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installNaverStub, removeNaverStub, type NaverStub } from "@/test/naverStub";
import { sceneFixture } from "@/test/sceneFixture";
import type { NaverMap, NaverMaps } from "@/lib/naverTypes";
import { SOFT_LOOK, VAC_LOOK } from "@/lib/vacancyLook";
import { vacancyMarks } from "@/lib/vacancyMarks";
import { sceneDistrict } from "@/lib/sceneGeo";
import { paintPlan, paintShops } from "./planPaint";
import { createPlanLayer, PLAN_MIN_ZOOM, VACANT_MIN_ZOOM, type PlanWhat } from "./planLayer";
import { paintPins, paintRange, paintRangeName, paintVacant, rangeSpot, vacantBox, vacantPins } from "./vacantPaint";

vi.mock("./planPaint", async (load) => ({ ...(await load<typeof import("./planPaint")>()), paintPlan: vi.fn(), paintShops: vi.fn(), planModel: () => ({ box: [-100, -100, 100, 100] }) }));
vi.mock("./vacantPaint", () => ({ paintPins: vi.fn(), paintRange: vi.fn(), paintRangeName: vi.fn(), paintVacant: vi.fn(), vacantPins: vi.fn(), rangeSpot: vi.fn(), vacantBox: vi.fn() }));
const paint = vi.mocked(paintPlan), file = sceneFixture();
const plan = (over: Partial<PlanWhat> = {}): PlanWhat => ({ file, base: "plan", marks: null, range: !!over.marks, pins: false, soft: false, ...over });
/** 두 상가(b1 · b2)에 빈 층이 하나씩 */
const marks = vacancyMarks(sceneDistrict(file, [
  { id: "vu-b1-1", building_id: "b1", n: "가", floor: 1, floor_label: "1층", certainty: "confirmed" },
  { id: "vu-b2-2", building_id: "b2", n: "나", floor: 2, floor_label: "2층", certainty: "probable" },
] as never, "시험"));

let naver: NaverStub, map: NaverMap & { zoom: number; at: [number, number] }, mapPane: HTMLElement, overlays: { drawNow(): void }[];
const onShown = vi.fn(), onVacant = vi.fn();

/** 한 확대 단계에 두 배가 되는 투영. 지도 판의 원점은 (37.52, 127.02) — SDK 는 지도 칸의 크기가 바뀌면 이 원점을 옮긴다(`origin`) */
let origin: [number, number];
const project = (c: { lat(): number; lng(): number }) => {
  const k = 2 ** (map.zoom - 17);
  return { x: (c.lng() - 127.02) * 88_000 * k + origin[0], y: -(c.lat() - 37.52) * 111_320 * k + origin[1] };
};
beforeEach(() => {
  naver = installNaverStub();
  overlays = []; origin = [0, 0];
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
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ setTransform: vi.fn(), clearRect: vi.fn() } as never);
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => { f(); return 0; });
  for (const f of [paintPlan, paintShops, paintPins, paintRange, paintRangeName, paintVacant]) vi.mocked(f as () => void).mockClear();
  vi.mocked(vacantPins).mockReturnValue([]); vi.mocked(rangeSpot).mockReturnValue({ x: -40, y: -50 }); vi.mocked(vacantBox).mockReturnValue([-40, -50, 40, 50]);
  onShown.mockClear(); onVacant.mockClear();
});
afterEach(removeNaverStub);
const layer = () => createPlanLayer(map, window.naver!.maps as NaverMaps, onShown, onVacant)!;
/** 원점에서 동 · 북으로 잰 자리(m)의 지도 이벤트 */
const at = (x: number, y: number) => ({ coord: new naver.LatLng(37.52 + y / 111_320, 127.02 + x / 88_000) });
const pane = (name = "ground") => mapPane.querySelector<HTMLElement>(`[data-plan="${name}"]`);
/** 캔버스가 놓인 자리와 크기(px) */
const sheet = (name: string) => { const c = pane(name)!.querySelector("canvas")!; return { x: parseFloat(c.style.left), y: parseFloat(c.style.top), w: c.width, h: c.height }; };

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

  it("지도 칸의 크기가 바뀌어 원점이 옮겨지면 그려 둔 자리 안이어도 다시 그린다 — 그대로 두면 빈 층이 옆 건물 위에 선다", () => {
    layer().show(plan({ base: "mixed", marks }));
    const before = [sheet("ground").x, sheet("ink").x];
    Object.assign(map, { getSize: () => ({ width: 600, height: 600 }) });
    origin = [100, 0]; naver.emit(map, "bounds_changed");
    expect(paintShops).toHaveBeenCalledTimes(2);
    expect(sheet("ink").x - before[1]).toBeCloseTo(100, 0);      // 빈 층은 원점을 따라간다
    expect(sheet("ground").x - before[0]).toBeCloseTo(300, 0);   // 바탕은 좁아진 칸에 맞춰 다시 잡는다(왼쪽 여백도 100px 줄어든다)
    naver.emit(map, "bounds_changed"); overlays[0].drawNow();
    expect(paintShops).toHaveBeenCalledTimes(2);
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
    map.zoom = 16;
    layer().show(plan({ marks, pins: true }));
    expect(onShown).toHaveBeenLastCalledWith(true, true);
    expect(paintVacant).not.toHaveBeenCalled();          // 그림을 그리다가 길 이름 앞에서 부른다
    (paint.mock.calls[0][3] as () => void)();
    expect(vi.mocked(paintRange).mock.calls[0][3]).toBe(true);
    expect(vi.mocked(paintVacant).mock.calls[0][1]).toBe(marks);
    expect(paintRangeName).toHaveBeenCalledTimes(1);
    expect(paintPins).toHaveBeenCalledTimes(1);
    // 한 장에 다 그린다 — 이름 위에 낄 캔버스는 잡지 않는다
    expect(pane("ink")!.style.display).toBe("none"); expect(sheet("ink").w).toBe(0);
  });

  it("건물이 한 채씩 보이는 배율부터는 지도에 숫자도 층도 적지 않는다(2026-12-25 사용자 요청)", () => {
    for (const base of ["mixed", "naver", "plan"] as const) {
      map.zoom = 17;
      const l = layer();
      l.show(plan({ base, marks, pins: true }));
      expect(paintPins, base).not.toHaveBeenCalled();
      map.zoom = 16; overlays[overlays.length - 1].drawNow();
      expect(paintPins, base).toHaveBeenCalledTimes(1);
      l.dispose(); vi.mocked(paintPins).mockClear();
    }
  });

  it("네이버 지도가 바탕이면 그림은 깔지 않고 빈 층만 얹는다. 업종 칩이 서는 단계에는 숫자를 적지 않는다", () => {
    map.zoom = 16;
    layer().show(plan({ base: "naver", marks }));
    expect(onShown).toHaveBeenLastCalledWith(false, true);
    expect(paint).not.toHaveBeenCalled();
    expect((pane()!.firstElementChild as HTMLElement).style.opacity).toBe("0");
    expect(paintVacant).toHaveBeenCalledTimes(1);
    expect(paintPins).not.toHaveBeenCalled();
  });

  it("어느 바탕에서든 Platform 의 빈 건물은 10% 옅은 색이고, 그림 지도에는 건물을 옅게 그리라고 넘긴다", () => {
    for (const soft of [true, false]) {
      paint.mockClear(); vi.mocked(paintVacant).mockClear();
      const l = layer();
      l.show(plan({ base: "naver", marks, soft }));
      l.show(plan({ base: "plan", marks, soft }));
      expect(paint.mock.calls[0][4]).toBe(soft);
      (paint.mock.calls[0][3] as () => void)();
      expect(vi.mocked(paintVacant).mock.calls.map((c) => c[4])).toEqual(soft ? [SOFT_LOOK, SOFT_LOOK] : [VAC_LOOK, VAC_LOOK]);
      l.dispose();
    }
  });

  it("옅게 물릴지만 달라져도 다시 그린다 — Page 와 Proposal 을 오갈 때", () => {
    const l = layer();
    l.show(plan({ marks, soft: true }));
    l.show(plan({ marks, soft: true }));
    expect(paint).toHaveBeenCalledTimes(1);
    l.show(plan({ marks, soft: false }));
    expect(paint).toHaveBeenCalledTimes(2);
  });

  it("그림을 걷는 배율에서도 실측 범위와 숫자는 남는다 — 건물은 점보다 작아 그리지 않는다", () => {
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
    vi.mocked(vacantPins).mockReturnValue([{ x: -10, y: -40, w: 30, h: 23, text: "2", size: 12, sure: true, marks }]);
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
    vi.mocked(vacantPins).mockReturnValue([{ x: -10, y: -40, w: 30, h: 23, text: "2", size: 12, sure: true, marks }]);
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

  describe("네이버의 이름이 따로 떠 있을 때(mixed)", () => {
    it("흰 상가와 흰 면은 이름 아래에, 연두는 이름 위에 곱해 얹는다 — 이름도 건물도 끊기지 않는다", () => {
      layer().show(plan({ base: "mixed", marks, pins: true }));
      expect([..."ground ink words".split(" ")].map((n) => [n, pane(n)!.style.zIndex, pane(n)!.style.pointerEvents])).toEqual([["ground", "50", "none"], ["ink", "92", "none"], ["words", "95", "none"]]);
      expect(pane("ink")!.style.mixBlendMode).toBe("multiply");
      expect(paint).not.toHaveBeenCalled();
      expect(paintShops).toHaveBeenCalledTimes(1);
      expect(vi.mocked(paintRange).mock.calls[0][3]).toBe(false);
      expect(vi.mocked(paintVacant).mock.calls.map((c) => c[3])).toEqual(["body", "ink"]);
      expect((pane()!.firstElementChild as HTMLElement).style.opacity).toBe("0");      // 네이버 타일을 덮는 안개는 없다
      expect(onShown).toHaveBeenLastCalledWith(true, true);
    });

    it("연두와 숫자 캔버스는 빈 층이 있는 데까지만 잡는다 — 자리는 바탕 캔버스와 어긋나지 않는다", () => {
      layer().show(plan({ base: "mixed", marks, pins: true }));
      const ground = sheet("ground"), ink = sheet("ink"), tag = sheet("words");
      expect(ink.w).toBeLessThan(ground.w / 5); expect(ink.h).toBeLessThan(ground.h / 5);
      // 빈 층의 네모(±40 · ±50 m) 둘레로 조금 더 — 배율은 1 px/m
      expect(ink.x).toBeLessThan(-40); expect(ink.x + ink.w).toBeGreaterThan(40);
      expect(ink.y).toBeLessThan(-50); expect(ink.y + ink.h).toBeGreaterThan(50);
      // 그릴 때 넘기는 왼쪽 위(m)가 캔버스 자리와 같아야 건물이 제자리에 앉는다
      const [, , view] = vi.mocked(paintVacant).mock.calls[1];
      expect(view.x * view.kx).toBeCloseTo(ink.x, 0); expect(view.y * view.ky).toBeCloseTo(ink.y, 0);
      // 숫자가 없는 배율에서는 「실측 범위」 이름 하나 크기다
      expect(tag.w).toBeLessThan(120); expect(tag.h).toBeLessThan(40);
      map.zoom = 16; overlays[0].drawNow();
      expect(sheet("words").w).toBeGreaterThan(tag.w);
    });

    it("Page 에서는 실측 범위와 숫자 없이 목록이 고른 건물만 칠한다. 아무것도 고르지 않으면 흰 상가만 남는다", () => {
      const l = layer();
      l.show(plan({ base: "mixed", marks, range: false }));
      expect(paintRange).not.toHaveBeenCalled(); expect(paintRangeName).not.toHaveBeenCalled();
      expect(paintVacant).toHaveBeenCalledTimes(2);
      expect(sheet("words").w).toBe(0);
      l.show(plan({ base: "mixed" }));
      expect(onShown).toHaveBeenLastCalledWith(true, false);
      expect(pane("ink")!.style.display).toBe("none"); expect(pane("words")!.style.display).toBe("none");
      expect(paintShops).toHaveBeenCalledTimes(2);
    });

    it("Platform 에서는 흰 상가를 얹지 않는다 — 빈 층이 없는 건물은 네이버가 그린 그대로 옅다(2026-12-25 사용자 요청)", () => {
      layer().show(plan({ base: "mixed", marks, soft: true }));
      expect(paintShops).not.toHaveBeenCalled();
      expect(vi.mocked(paintVacant).mock.calls.map((c) => [c[3], c[4]])).toEqual([["body", SOFT_LOOK], ["ink", SOFT_LOOK]]);
      expect(onShown).toHaveBeenLastCalledWith(true, true);
    });

    it("확대하는 동안 세 장을 같은 자리를 붙잡고 함께 늘린다", () => {
      layer().show(plan({ base: "mixed", marks, pins: true }));
      naver.emit(map, "zoomstart", { _dstScale: 2 });
      const held = ["ground", "ink", "words"].map((n) => { const s = pane(n)!.querySelector("canvas")!.style, [ox, oy] = s.transformOrigin.match(/-?[\d.]+/g)!.map(Number), at = sheet(n); return [s.transform, Math.round(ox + at.x), Math.round(oy + at.y)]; });
      expect(held).toEqual([["scale(2)", 0, 0], ["scale(2)", 0, 0], ["scale(2)", 0, 0]]);
    });

    it("다른 바탕으로 바꾸면 이름 위의 두 장을 비우고 걷는다", () => {
      const l = layer();
      l.show(plan({ base: "mixed", marks, pins: true }));
      l.show(plan({ base: "naver", marks, pins: true }));
      for (const n of ["ink", "words"]) { expect(pane(n)!.style.display).toBe("none"); expect(sheet(n).w).toBe(0); }
      expect(vi.mocked(paintVacant).mock.lastCall![3]).toBe("all");
    });
  });

  it("걷으면 그림도 리스너도 남기지 않는다", () => {
    const l = layer();
    l.show(plan());
    l.dispose();
    expect(mapPane.querySelector("[data-plan]")).toBeNull();
    expect(naver.liveListeners()).toHaveLength(0);
    expect(onShown).toHaveBeenLastCalledWith(false, false);
  });
});
