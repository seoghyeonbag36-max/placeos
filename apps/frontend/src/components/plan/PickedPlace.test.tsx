/** 희망서를 쓰는 자리 짚기 — 무엇을 두르고, 카메라를 언제 옮기고, 떠날 때 무엇을 돌려놓는가 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MapHostCtx } from "@/components/mapHostContext";
import type { BuildingTwin } from "@/lib/api";
import { installNaverStub, removeNaverStub, type NaverStub, type StubMap } from "@/test/naverStub";
import { sceneFixture } from "@/test/sceneFixture";
import { PickedPlace } from "./PickedPlace";

const file = sceneFixture();
const level = (lv: number, status: string) => ({ lv, status });
const twin = (over: object = {}) => ({ id: "b1", name: "보배빌딩", lat: 37.52, lng: 127.02, ring: [], floors: [level(2, "vacant_probable"), level(1, "vacant_confirmed")], floors_above: 2, floors_below: 0, ...over }) as unknown as BuildingTwin;
/** 한 변이 `m` 미터인 네모 외곽선([위도, 경도]) */
const square = (m: number) => { const a = m / 111_320, b = m / 88_300; return [[37.52, 127.02], [37.52, 127.02 + b], [37.52 + a, 127.02 + b], [37.52 + a, 127.02]]; };

let naver: NaverStub, map: StubMap, el: HTMLElement;
beforeEach(() => {
  naver = installNaverStub();
  el = document.createElement("div");
  document.body.append(el);
  const maps = window.naver!.maps as unknown as { Map: new (el: HTMLElement, o: object) => StubMap };
  map = Object.assign(new maps.Map(el, { zoom: 16 }), { getElement: () => el, getSize: () => ({ width: 800, height: 600 }) });
});
afterEach(() => { cleanup(); el.remove(); removeNaverStub(); });

type Props = Parameters<typeof PickedPlace>[0];
const open = (first: Partial<Props> = {}) => {
  const b1 = twin();   // 앱처럼 같은 건물은 같은 객체다 — 새 객체면 테두리를 다시 두른다
  const ui = (p: Partial<Props>) => <MapHostCtx.Provider value={{ map, ready: true, error: null } as never}><PickedPlace file={file} twin={b1} floor={1} shown waiting={false} {...first} {...p} /></MapHostCtx.Provider>;
  const r = render(ui({}));
  return { ...r, again: (p: Partial<Props>) => r.rerender(ui(p)) };
};
const kinds = () => naver.live().map((o) => o.kind);
const shape = () => naver.live().find((o) => o.kind !== "Marker")!;
const label = () => { const d = document.createElement("div"); d.innerHTML = (naver.live().find((o) => o.kind === "Marker")!.options.icon as { content: string }).content; return d.firstElementChild!; };
const centers = () => map.moves.map((m) => { const c = m.arg as { lat(): number; lng(): number }; return [m.kind, +c.lat().toFixed(5), +c.lng().toFixed(5)]; });

describe("PickedPlace", () => {
  it("칠한 빈 건물과 같은 외곽선에 테두리를 두르고, 이름과 층을 적은 이름표를 세우고, 그 자리로 다가간다", () => {
    open();
    expect(kinds()).toEqual(["Polygon", "Marker"]);
    // 자료의 b1 은 원점에서 북쪽 10m, 가로 12m · 세로 10m 다
    const paths = (shape().options.paths as { lat(): number; lng(): number }[]).map((p) => [Math.round((p.lat() - 37.52) * 111_320), Math.round((p.lng() - 127.02) * 88_300)]);
    expect(paths).toEqual([[10, 0], [10, 12], [20, 12], [20, 0]]);
    expect(shape().options).toMatchObject({ strokeStyle: "solid", fillOpacity: 0, clickable: false });
    expect(label().textContent).toBe("보배빌딩1층, 빈 층");
    expect(label().classList.contains("is-vacant")).toBe(true);
    expect(map.zoom).toBe(18);
    expect(centers()).toEqual([["setCenter", expect.closeTo(37.52 + 15 / 111_320, 5), expect.closeTo(127.02 + 6 / 88_300, 5)]]);
  });

  it("추정뿐인 층이면 점선이다. 층만 바꾸면 이름표만 바뀌고 카메라는 그대로다", () => {
    const { again } = open();
    map.zoom = 15;
    again({ floor: 2 });
    expect(shape().options.strokeStyle).toBe("shortdash");
    expect(label().textContent).toBe("보배빌딩2층, 빈 층 추정");
    expect(kinds()).toEqual(["Polygon", "Marker"]);
    expect([map.zoom, map.moves.length]).toEqual([15, 1]);
  });

  it("패널이 부르는 이름을 쓰고, 이름에 든 기호는 글자로만 보인다", () => {
    open({ name: "<img src=x> A&B" });
    expect(label().querySelector("img")).toBeNull();
    expect(label().querySelector("b")!.textContent).toBe("<img src=x> A&B");
  });

  it("모양 자료가 없거나 외곽선이 1㎡ 도 안 되는 건물은 둘레에 동그라미를 두른다", () => {
    const { again } = open({ twin: twin({ id: "none", ring: square(0.4) }) });
    expect(kinds()).toEqual(["Circle", "Marker"]);
    expect(shape().options.radius).toBe(9);
    again({ twin: twin({ id: "empty", ring: [] }) });
    expect(kinds()).toEqual(["Circle", "Marker"]);
    // 그림 자료에 없어도 제 외곽선이 있으면 그것을 쓴다
    again({ twin: twin({ id: "outside", ring: square(20) }) });
    expect(kinds()).toEqual(["Polygon", "Marker"]);
  });

  it("시장처럼 큰 건물은 테두리가 화면에 들 때까지 물러난다", () => {
    open({ twin: twin({ id: "market", ring: square(400) }) });
    expect(map.zoom).toBe(16);
  });

  it("고른 건물이 없으면 상권 전체를 보인다. 건물 자료를 받는 동안에는 옮기지 않는다", () => {
    const { again } = open({ twin: null, waiting: true });
    expect(map.moves).toHaveLength(0);
    again({ waiting: false });
    expect(map.moves.map((m) => m.kind)).toEqual(["fitBounds"]);
    expect(naver.live()).toHaveLength(0);
  });

  it("3D 로만 보는 동안에는 지도를 건드리지 않고, 지도를 본 뒤 3D 를 오가면 옮겨 둔 자리를 지킨다", () => {
    const { again } = open({ shown: false });
    expect([naver.overlays.length, map.moves.length]).toEqual([0, 0]);
    expect(screen.queryByRole("group", { name: "지도 확대" })).toBeNull();
    again({ shown: true });
    expect(map.moves).toHaveLength(1);
    map.zoom = 15;
    again({ shown: false });
    expect(screen.queryByRole("group", { name: "지도 확대" })).toBeNull();
    again({ shown: true });
    expect([map.zoom, map.moves.length, naver.overlays.length]).toEqual([15, 1, 2]);
  });

  it("떠날 때 걷고, 들어오기 전에 보던 자리로 돌려놓는다. 지도째 걷혔으면(상권을 바꿨다) 건드리지 않는다", () => {
    const r = open();
    r.unmount();
    expect(naver.live()).toHaveLength(0);
    expect(map.zoom).toBe(16);
    expect(centers()[map.moves.length - 1]).toEqual(["setCenter", 37.5205, 127.023]);
    const again = open(), moves = map.moves.length;
    el.remove();
    again.unmount();
    expect([map.zoom, map.moves.length]).toEqual([18, moves]);
  });

  it("단추로 확대하고 줄이고, 「처음」을 누르면 그 자리로 돌아온다", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "축소" }));
    fireEvent.click(screen.getByRole("button", { name: "축소" }));
    expect(map.zoom).toBe(16);
    fireEvent.click(screen.getByRole("button", { name: "확대" }));
    expect(map.zoom).toBe(17);
    fireEvent.click(screen.getByRole("button", { name: "처음" }));
    expect([map.zoom, map.moves.length]).toEqual([18, 2]);
  });

  it("지도가 서기 전에는 아무것도 하지 않는다", () => {
    render(<MapHostCtx.Provider value={{ map: null, ready: false, error: null }}><PickedPlace file={file} twin={twin()} floor={1} shown waiting={false} /></MapHostCtx.Provider>);
    expect(naver.overlays).toHaveLength(0);
    expect(screen.queryByRole("group", { name: "지도 확대" })).toBeNull();
  });
});
