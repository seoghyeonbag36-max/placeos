/**
 * 그림 지도 · 빈 층을 깔고 걷는 훅 — 다른 화면(MapShell · PlatformConsole)이 「여기서 그린다」를 언제 듣는지 지킨다(2026-12-24).
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapHostCtx } from "@/components/mapHostContext";
import type { PlanWhat } from "./planLayer";
import { usePlanMap, usePlanShown, useVacantShown } from "./usePlanMap";

const m = vi.hoisted(() => ({ laid: undefined as ((base: boolean, vacant: boolean) => void) | undefined, show: vi.fn(), dispose: vi.fn(), create: vi.fn() }));
vi.mock("./planLayer", () => ({ createPlanLayer: (...a: unknown[]) => { m.create(...a); m.laid = a[2] as typeof m.laid; return { show: m.show, dispose: () => { m.dispose(); m.laid?.(false, false); } }; } }));

const MAP = {};   // 앱처럼 지도는 하나다 — 그릴 때마다 새로 만들면 훅이 걷고 다시 깐다
const WHAT = { file: {}, base: true, marks: [], pins: true } as unknown as PlanWhat;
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
