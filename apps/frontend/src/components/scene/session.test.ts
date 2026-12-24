/** 그림판 하나를 여러 자리가 돌려 쓰는 규칙 — 엔진은 모의다(three 는 jsdom 에서 못 돈다) */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const made = vi.hoisted(() => ({ create: vi.fn(), engines: [] as { mount: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }[] }));
vi.mock("./engine", () => ({ createEngine: made.create }));

const borrower = () => ({ host: document.createElement("div"), events: {} as never, onGain: vi.fn(), onLose: vi.fn(), onFail: vi.fn() });
let borrowScene: typeof import("./session").borrowScene;

beforeEach(async () => {
  vi.resetModules();
  made.engines.length = 0;
  made.create.mockReset().mockImplementation(() => { const e = { mount: vi.fn(), dispose: vi.fn() }; made.engines.push(e); return e; });
  ({ borrowScene } = await import("./session"));
});
afterEach(() => { vi.useRealTimers(); });

describe("borrowScene", () => {
  it("창이 빌리면 무대는 놓고, 창을 닫으면 무대로 돌아온다 — 그림판은 하나다", async () => {
    const stage = borrower(), dialog = borrower();
    borrowScene(stage);
    await vi.waitFor(() => expect(stage.onGain).toHaveBeenCalledTimes(1));
    const giveBack = borrowScene(dialog);
    expect(stage.onLose).toHaveBeenCalledTimes(1);
    expect(dialog.onGain).toHaveBeenCalledTimes(1);
    giveBack();
    expect(stage.onGain).toHaveBeenCalledTimes(2);
    expect(made.create).toHaveBeenCalledTimes(1);
    expect(made.engines[0].mount.mock.calls.map((c) => c[0])).toEqual([stage.host, dialog.host, stage.host]);
  });

  it("아무도 안 쓰면 잠시 뒤 지운다. 그 안에 다시 빌리면 남긴다", async () => {
    const a = borrower();
    const back = borrowScene(a);
    await vi.waitFor(() => expect(a.onGain).toHaveBeenCalled());
    vi.useFakeTimers();
    back();
    vi.advanceTimersByTime(5_000);
    const b = borrower(), again = borrowScene(b);
    expect(b.onGain).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(made.engines[0].dispose).not.toHaveBeenCalled();
    again();
    vi.advanceTimersByTime(20_000);
    expect(made.engines[0].dispose).toHaveBeenCalledTimes(1);
  });

  it("못 만들면 빌린 자리 모두에게 알린다", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    made.create.mockImplementation(() => { throw new Error("no webgl"); });
    const a = borrower(), b = borrower();
    borrowScene(a); borrowScene(b);
    await vi.waitFor(() => expect(a.onFail).toHaveBeenCalledWith("create"));
    expect(b.onFail).toHaveBeenCalledWith("create");
    expect(a.onGain).not.toHaveBeenCalled();
  });
});
