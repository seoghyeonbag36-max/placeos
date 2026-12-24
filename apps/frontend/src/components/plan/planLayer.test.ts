/** 그림 지도를 네이버 지도에 까는 층 — 언제 보이고, 언제 다시 그리고, 다 걷는가 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installNaverStub, removeNaverStub, type NaverStub } from "@/test/naverStub";
import { sceneFixture } from "@/test/sceneFixture";
import type { NaverMap, NaverMaps } from "@/lib/naverTypes";
import { paintPlan } from "./planPaint";
import { createPlanLayer, PLAN_MIN_ZOOM } from "./planLayer";

vi.mock("./planPaint", async (load) => ({ ...(await load<typeof import("./planPaint")>()), paintPlan: vi.fn(), planModel: () => ({ box: [-100, -100, 100, 100] }) }));
const paint = vi.mocked(paintPlan);

let naver: NaverStub, map: NaverMap & { zoom: number; at: [number, number] }, mapPane: HTMLElement, overlays: { drawNow(): void }[];
const onShown = vi.fn();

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
  paint.mockClear(); onShown.mockClear();
});
afterEach(removeNaverStub);
const layer = () => createPlanLayer(map, window.naver!.maps as NaverMaps, onShown)!;
const pane = () => mapPane.querySelector<HTMLElement>("[data-plan]");

describe("createPlanLayer", () => {
  it("SDK 가 직접 그리기를 못 하면 아무것도 하지 않는다 — 네이버 타일이 그대로 남는다", () => {
    delete (window.naver!.maps as unknown as { OverlayView?: unknown }).OverlayView;
    expect(createPlanLayer(map, window.naver!.maps as NaverMaps, onShown)).toBeNull();
    expect(naver.liveListeners()).toHaveLength(0);
  });

  it("타일 위 · 마커 아래에 깔고, 누르기는 지도에 넘긴다", () => {
    layer().show(sceneFixture());
    expect(pane()!.style.zIndex).toBe("50");
    expect(pane()!.style.pointerEvents).toBe("none");
    expect(paint).toHaveBeenCalledTimes(1);
    const { kx, ky, w, h } = paint.mock.calls[0][2];
    expect(kx).toBeCloseTo(1, 1); expect(ky).toBeCloseTo(1, 2);
    expect([w, h]).toEqual([1600, 1200]);       // 화면보다 사방 절반씩 넓게
    expect(onShown).toHaveBeenLastCalledWith(true);
  });

  it("멀리 줄이면 걷고, 다시 다가가면 새 배율로 그린다", () => {
    layer().show(sceneFixture());
    map.zoom = PLAN_MIN_ZOOM - 1; overlays[0].drawNow();
    expect(pane()!.style.display).toBe("none");
    expect(onShown).toHaveBeenLastCalledWith(false);
    map.zoom = PLAN_MIN_ZOOM; overlays[0].drawNow();
    expect(onShown).toHaveBeenLastCalledWith(true);
    expect(paint).toHaveBeenCalledTimes(2);
    expect(paint.mock.calls[1][2].kx).toBeCloseTo(0.25, 2);
  });

  it("끄는 동안에는 그려 둔 자리를 벗어날 때만 다시 그리고, 상권에서 멀어지면 안개를 걷는다", () => {
    layer().show(sceneFixture());
    map.at = [37.52, 127.0205]; naver.emit(map, "bounds_changed");
    expect(paint).toHaveBeenCalledTimes(1);
    const cover = pane()!.firstElementChild as HTMLElement;
    expect(cover.style.opacity).toBe("0.86");
    map.at = [37.52, 127.03]; naver.emit(map, "bounds_changed");
    expect(paint).toHaveBeenCalledTimes(2);
    expect(cover.style.opacity).toBe("0");
  });

  it("확대하는 동안 그림을 늘려 두고, 끝나면 되돌려 새로 그린다", () => {
    layer().show(sceneFixture());
    const canvas = pane()!.querySelector("canvas")!;
    naver.emit(map, "zoomstart", { _dstScale: 2 });
    expect(canvas.style.transform).toBe("scale(2)");
    map.zoom = 18; overlays[0].drawNow();
    expect(canvas.style.transform).toBe("");
    expect(paint).toHaveBeenCalledTimes(2);
  });

  it("두 손가락으로 벌리는 만큼 따라 늘린다", () => {
    layer().show(sceneFixture());
    naver.emit(map, "pinch", { pointerEvent: { scale: 1.4 }, offset: { x: 400, y: 300 } });
    const { transform, transformOrigin } = pane()!.querySelector("canvas")!.style;
    expect(transform).toBe("scale(1.4)");
    expect(transformOrigin).toBe("800px 600px");
  });

  it("걷으면 그림도 리스너도 남기지 않는다", () => {
    const l = layer();
    l.show(sceneFixture());
    l.dispose();
    expect(pane()).toBeNull();
    expect(naver.liveListeners()).toHaveLength(0);
    expect(onShown).toHaveBeenLastCalledWith(false);
  });
});
