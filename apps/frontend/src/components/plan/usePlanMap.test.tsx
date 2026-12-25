/**
 * 그림 지도 · 빈 층을 깔고 걷는 훅 — 다른 화면(MapShell · PlatformConsole)이 「여기서 그린다」를 언제 듣는지 지킨다(2026-12-24).
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapHostCtx } from "@/components/mapHostContext";
import type { PlanWhat } from "./planLayer";
import { showListed, useListed, useNamesOver, usePlanMap, usePlanShown, useSplitNames, useVacantShown } from "./usePlanMap";

const m = vi.hoisted(() => ({ laid: undefined as ((base: boolean, vacant: boolean) => void) | undefined, show: vi.fn(), dispose: vi.fn(), create: vi.fn(), split: vi.fn(), undo: vi.fn() }));
vi.mock("./planLayer", () => ({ createPlanLayer: (...a: unknown[]) => { m.create(...a); m.laid = a[2] as typeof m.laid; return { show: m.show, dispose: () => { m.dispose(); m.laid?.(false, false); } }; } }));

vi.mock("./splitNames", () => ({ splitNames: m.split }));

const MAP = {};   // 앱처럼 지도는 하나다 — 그릴 때마다 새로 만들면 훅이 걷고 다시 깐다
const WHAT = { file: {}, base: "plan", marks: [], range: true, pins: true } as unknown as PlanWhat;
function Laid({ what, coming }: { what: PlanWhat | null; coming?: boolean }) { usePlanMap(what, undefined, coming); return null; }
function Heard() { return <p>{`바탕 ${usePlanShown()} 빈 층 ${useVacantShown()}`}</p>; }
const page = (what: PlanWhat | null, coming = false, ready = true) => (
  <MapHostCtx.Provider value={{ map: MAP, ready, error: null } as never}><Laid what={what} coming={coming} /><Heard /></MapHostCtx.Provider>
);

describe("usePlanMap", () => {
  beforeEach(() => { Object.values(m).forEach((f) => { if (f && "mockClear" in f) f.mockClear(); }); (window as unknown as { naver: unknown }).naver = { maps: {} }; });
  afterEach(() => { cleanup(); delete (window as unknown as { naver?: unknown }).naver; });

  it("자료를 받는 동안에도 「빈 층은 여기서 그린다」고 알리고, 못 받으면 거둔다", () => {
    const r = render(page(null, true));
    expect(screen.getByText("바탕 false 빈 층 true")).toBeTruthy();
    r.rerender(page(null, false));
    expect(screen.getByText("바탕 false 빈 층 false")).toBeTruthy();
    expect(m.create).not.toHaveBeenCalled();
  });

  it("받는 중에서 그린 것으로 넘어가는 사이에 끊기지 않는다", () => {
    const r = render(page(WHAT, true));
    act(() => m.laid!(true, true));
    r.rerender(page(WHAT, false));
    expect(screen.getByText("바탕 true 빈 층 true")).toBeTruthy();
    expect(m.create).toHaveBeenCalledTimes(1);
  });

  it("건물을 옅게 그릴지만 바뀌어도 다시 그린다", () => {
    const r = render(page(WHAT)), pale = { ...WHAT, soft: true };
    r.rerender(page(pale));
    expect(m.show).toHaveBeenLastCalledWith(pale);
  });

  it("지도가 준비되기 전에는 깔지 않고, 화면을 떠나면 걷고 알린다", () => {
    const r = render(page(WHAT, false, false));
    expect(m.create).not.toHaveBeenCalled();
    r.rerender(page(WHAT));
    expect(m.show).toHaveBeenLastCalledWith(WHAT);
    act(() => m.laid!(true, false));
    expect(screen.getByText("바탕 true 빈 층 false")).toBeTruthy();
    r.rerender(page(null));
    expect(m.dispose).toHaveBeenCalledTimes(1);
    expect(screen.getByText("바탕 false 빈 층 false")).toBeTruthy();
  });
});

describe("useSplitNames — 네이버의 이름을 따로 띄우기", () => {
  let ready: (() => void)[];
  const removeListener = vi.fn();
  function Split({ wanted }: { wanted: boolean }) { useSplitNames(wanted); usePlanMap(WHAT); return null; }
  function Names() { return <p>{`이름 위 ${useNamesOver()} 넘긴 건물 ${useListed()?.length ?? "없음"}`}</p>; }
  const view = (wanted: boolean, map = {}) => <MapHostCtx.Provider value={{ map, ready: true, error: null } as never}><Split wanted={wanted} /><Names /></MapHostCtx.Provider>;
  beforeEach(() => {
    ready = []; vi.clearAllMocks();
    m.split.mockReturnValue(m.undo);
    (window as unknown as { naver: unknown }).naver = { maps: { Event: { addListener: (_: object, type: string, f: () => void) => { if (type === "init") ready.push(f); return f; }, removeListener } } };
  });
  afterEach(() => { cleanup(); delete (window as unknown as { naver?: unknown }).naver; });

  it("지도가 다 준비된 뒤에만 나눈다 — 그전에 건드리면 화면이 통째로 빈다. 상가를 여기서 그릴 때만 「이름이 위」다", () => {
    const map = {}, r = render(view(true, map));
    expect(m.split).not.toHaveBeenCalled();
    act(() => ready.forEach((f) => f()));
    expect(m.split).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/이름 위 false/)).toBeTruthy();
    act(() => m.laid!(true, false));
    expect(screen.getByText(/이름 위 true/)).toBeTruthy();
    r.rerender(view(false, map));
    expect(m.undo).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/이름 위 false/)).toBeTruthy();
  });

  it("준비되기 전에 떠나면 나누지 않고 듣기도 그만둔다", () => {
    render(view(true)).unmount();
    expect(removeListener).toHaveBeenCalledWith(ready[0]);
    expect(m.split).not.toHaveBeenCalled(); expect(m.undo).not.toHaveBeenCalled();
  });

  it("SDK 가 나누지 못하면 보통 네이버 지도로 남는다", () => {
    m.split.mockReturnValue(undefined);
    render(view(true));
    act(() => { ready.forEach((f) => f()); m.laid!(true, false); });
    expect(screen.getByText(/이름 위 false/)).toBeTruthy();
  });

  it("Page 가 고른 빈 건물을 무대에 넘기고 거둔다", () => {
    render(view(true));
    act(() => showListed([{ id: "b1", ring: [], sure: true }]));
    expect(screen.getByText(/넘긴 건물 1/)).toBeTruthy();
    act(() => showListed(null));
    expect(screen.getByText(/넘긴 건물 없음/)).toBeTruthy();
  });
});
