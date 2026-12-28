/** 이 기기에서 3D 를 켜도 되는지 · 고른 보기를 기억하는 규칙 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const GPU = "ANGLE (NVIDIA GeForce RTX 3060)";
/** WebGL2 그림판 흉내 — 그래픽 장치 이름과 갖춘 확장만 정한다 */
function device(renderer: string, ext: string[] = ["EXT_color_buffer_float", "WEBGL_debug_renderer_info"], nav: object = {}) {
  const gl = { RENDERER: 1, getParameter: () => renderer, getExtension: (n: string) => (ext.includes(n) ? { UNMASKED_RENDERER_WEBGL: 2 } : null) };
  vi.stubGlobal("WebGL2RenderingContext", class {});
  vi.stubGlobal("navigator", { deviceMemory: 8, ...nav });
  return vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(gl as never);
}
let lib: typeof import("./sceneSupport");
beforeEach(async () => { vi.resetModules(); sessionStorage.clear(); localStorage.clear(); lib = await import("./sceneSupport"); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("sceneSupport", () => {
  it("WebGL2 가 없으면 그림판을 만들어 보지도 않고 물러난다", () => {
    const get = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
    expect(lib.sceneSupport()).toBe("none");
    expect(get).not.toHaveBeenCalled();
  });
  it("그래픽 장치로 그리면 full — 한 번만 잰다", () => {
    const get = device(GPU);
    expect(lib.sceneSupport()).toBe("full");
    lib.sceneSupport();
    expect(get).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("placeos.scene.support")).toBe("full");
  });
  it.each([
    ["소프트웨어로 그리는 기기", "Google SwiftShader", {}],
    ["자료를 아끼는 기기", GPU, { connection: { saveData: true } }],
    ["메모리가 작은 기기", GPU, { deviceMemory: 2 }],
  ])("%s는 weak — 지도로 열고, 사람이 누르면 켠다", (_, renderer, nav) => {
    device(renderer, undefined, nav);
    expect(lib.sceneSupport()).toBe("weak");
  });
  it("빛을 모을 그림판을 못 만드는 기기는 none", () => {
    device(GPU, ["WEBGL_debug_renderer_info"]);
    expect(lib.sceneSupport()).toBe("none");
  });
  it("약한 기기는 화소와 빛 모으는 횟수를 줄인다", () => {
    expect(lib.sceneQuality("weak")).toMatchObject({ small: true, dpr: 1 });
    expect(lib.sceneQuality("weak").samples).toBeLessThan(lib.sceneQuality("full").samples);
  });
});

describe("고른 보기", () => {
  it("고른 적이 없거나 모르는 값이면 null — 기기와 화면이 정한다", () => {
    expect(lib.savedStageView()).toBeNull();
    localStorage.setItem("placeos.stage.view", "street");
    expect(lib.savedStageView()).toBeNull();
  });
  it("바꾸면 보고 있던 자리에 알린다", () => {
    const heard = vi.fn(), stop = lib.watchStageView(heard);
    lib.saveStageView("map");
    expect(lib.savedStageView()).toBe("map");
    stop();
    lib.saveStageView("3d");
    expect(heard).toHaveBeenCalledTimes(1);
  });
  it("저장이 막힌 브라우저에서도 단추는 듣는다", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    lib.saveStageView("3d");
    expect(lib.savedStageView()).toBe("3d");
  });
  it("지도 바탕은 고르기 전에는 이름이 보이는 기본 지도다 — 옛 화면에서 고른 값은 읽지 않고, 모르는 값이면 기본으로 돌아간다", () => {
    localStorage.setItem("placeos.map.base", "naver");
    expect(lib.savedMapBase()).toBe("mixed");
    for (const v of ["plan", "naver", "mixed"] as const) { lib.saveMapBase(v); expect(lib.savedMapBase()).toBe(v); }
    localStorage.setItem("placeos.map.base.2", "없는 바탕");
    expect(lib.savedMapBase()).toBe("mixed");
  });
});
