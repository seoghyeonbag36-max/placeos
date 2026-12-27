/** 지도 칩 — 겹치면 점으로 줄이고, 자리가 나면 다시 편다(2026-12-24). 투영은 「1도 = 배율 × 1000px」로 흉내낸다 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { MapHostCtx } from "@/components/mapHostContext";
import { installNaverStub, removeNaverStub, type NaverStub } from "@/test/naverStub";
import { fitInView, useMapMarkers, type MapMarkerItem } from "./useMapMarkers";

let stub: NaverStub, scale = 1000;
const item = (id: string, lng: number, zIndex = 70, over: Partial<MapMarkerItem> = {}): MapMarkerItem =>
  ({ id, lat: 37, lng, zIndex, html: `<b>칩 ${id}</b>`, dot: `<i>점 ${id}</i>`, size: [80, 30], ...over });
const Markers = ({ items, onClick }: { items: MapMarkerItem[]; onClick?: (id: string) => void }) => { useMapMarkers(items, onClick); return null; };
const shown = () => stub.live().map((o) => (o.options.icon as { content: string }).content.replace(/<[^>]+>/g, ""));

function mount(items: MapMarkerItem[], onClick?: (id: string) => void) {
  const naver = window.naver!, map = new naver.maps.Map(document.createElement("div"), {});
  Object.assign(map, { getProjection: () => ({ fromCoordToOffset: (p: { lat(): number; lng(): number }) => ({ x: p.lng() * scale, y: -p.lat() * scale }) }) });
  const r = render(<MapHostCtx.Provider value={{ map: map as never, ready: true, error: null }}><Markers items={items} onClick={onClick} /></MapHostCtx.Provider>);
  return { map, ...r };
}

beforeEach(() => { stub = installNaverStub(); scale = 1000; });
afterEach(() => { cleanup(); removeNaverStub(); });

describe("useMapMarkers — 겹치는 칩", () => {
  it("앞에 세울 것부터 자리를 주고 나머지는 점이 된다. 확대해 자리가 나면 모두 칩으로 돌아온다", () => {
    const { map, unmount } = mount([item("a", 127), item("b", 127.03, 200), item("c", 127.2)]);
    expect(shown()).toEqual(["점 a", "칩 b", "칩 c"]);
    expect(stub.live()[0].options.zIndex).toBe(60);
    scale = 4000;
    act(() => stub.emit(map, "zoom_changed"));
    expect(shown()).toEqual(["칩 a", "칩 b", "칩 c"]);
    expect(stub.live()[0].options.zIndex).toBe(70);
    unmount();
    expect(stub.live()).toHaveLength(0); expect(stub.liveListeners()).toHaveLength(0);
  });

  it("점도 눌린다. 줄일 점을 주지 않은 칩은 겹쳐도 그대로 둔다", () => {
    const onClick = vi.fn();
    mount([item("a", 127), item("b", 127.01, 200), item("c", 127.02, 70, { dot: undefined })], onClick);
    expect(shown()).toEqual(["점 a", "칩 b", "칩 c"]);
    stub.emit(stub.live()[0], "click");
    expect(onClick).toHaveBeenCalledWith("a");
  });
});

it("fitInView — 정한 배율보다 멀어지지 않는다", () => {
  const map = new window.naver!.maps.Map(document.createElement("div"), {}), at = stub.map()!;
  at.zoom = 14;
  fitInView(map as never, window.naver as never, { getCenter: () => null } as never, { top: 0, right: 0, bottom: 0, left: 0 }, 15);
  expect(at.zoom).toBe(15);
  at.zoom = 17;
  fitInView(map as never, window.naver as never, { getCenter: () => null } as never, { top: 0, right: 0, bottom: 0, left: 0 }, 15);
  expect(at.zoom).toBe(17);
});
