/**
 * 이 기기에서 새 3D 무대를 켜도 되는지 — 한 번 재서 이 탭 동안 기억한다(2026-12-24).
 *
 * - `full`  그래픽 장치로 그린다. 무대가 3D 로 열린다.
 * - `weak`  그릴 수는 있지만 느리거나 자료를 아껴야 하는 기기(소프트웨어 WebGL · 데이터 절약 · 메모리 4GB 미만).
 *           무대는 지도로 열리고, 사람이 「3D」를 누르면 가볍게 그린다.
 * - `none`  WebGL2 가 없다. 3D 단추를 보이지 않고 지도만 쓴다.
 *
 * ⚠ three 를 import 하지 않는다 — 지도만 쓰는 사람이 3D 청크를 받지 않게.
 */
export type SceneSupport = "full" | "weak" | "none";
const KEY = "placeos.scene.support";
const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render|software/i;

/** 무대 위에서 보는 것 */
export type StageView = "3d" | "map";
const VIEW_KEY = "placeos.stage.view";

const session = {
  get: (k: string) => { try { return window.sessionStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { window.sessionStorage.setItem(k, v); } catch { /* 저장 못 해도 다시 재면 된다 */ } },
};

let known: SceneSupport | null = null;
export function sceneSupport(): SceneSupport {
  if (known) return known;
  // jsdom · 옛 브라우저 — getContext 를 부르지 않고 물러난다
  if (typeof window === "undefined" || typeof WebGL2RenderingContext === "undefined") return "none";
  const kept = session.get(KEY);
  if (kept === "full" || kept === "weak" || kept === "none") return (known = kept);
  known = probe();
  session.set(KEY, known);
  return known;
}

function probe(): SceneSupport {
  let gl: WebGL2RenderingContext | null;
  try { gl = document.createElement("canvas").getContext("webgl2"); } catch { gl = null; }
  if (!gl) return "none";
  try {
    // 엔진은 반정밀 실수 그림판에 빛을 모은다 — 그게 없으면 못 그린다
    if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return "none";
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    return SOFTWARE.test(name) || nav.connection?.saveData || (nav.deviceMemory ?? 8) < 4 ? "weak" : "full";
  } finally {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

/** 사람이 고른 보기 — 고른 적이 없으면 null(그때는 기기와 화면이 정한다). 무대의 「지도 | 3D」와 Page 의 레이어 단추가 같이 쓴다 */
let unsaved: StageView | null = null;   // 저장이 막힌 브라우저에서도 이 탭 동안은 지킨다
const watchers = new Set<() => void>();
export function savedStageView(): StageView | null {
  if (unsaved) return unsaved;
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    return v === "3d" || v === "map" ? v : null;
  } catch { return null; }
}
export function saveStageView(v: StageView): void {
  try { window.localStorage.setItem(VIEW_KEY, v); unsaved = null; } catch { unsaved = v; }
  watchers.forEach((f) => f());
}
export function watchStageView(f: () => void): () => void {
  watchers.add(f);
  return () => { watchers.delete(f); };
}

/**
 * 지도 바탕
 *   `mixed` 네이버 지도에 조사한 상가와 빈 층을 끼우고 이름을 맨 위에 얹은 지도(기본 · 2026-12-25)
 *   `plan`  상권 그림 자료로 그린 지도 · `naver` 네이버 지도 그대로
 */
export type MapBase = "mixed" | "plan" | "naver";
/** 옛 열쇠(`placeos.map.base`)는 읽지 않는다 — 기본이 그림 지도이던 때 고른 값이라, 그대로 두면 새 기본 지도를 못 본다 */
const BASE_KEY = "placeos.map.base.2";
export function savedMapBase(): MapBase {
  try {
    const v = window.localStorage.getItem(BASE_KEY);
    return v === "plan" || v === "naver" ? v : "mixed";
  } catch { return "mixed"; }
}
export function saveMapBase(v: MapBase): void {
  try { window.localStorage.setItem(BASE_KEY, v); } catch { /* 저장 못 해도 이번 화면은 바뀐다 */ }
}

/** 화질 — 작은 화면이나 약한 기기는 모형과 빛 모으는 횟수를 줄인다 */
export function sceneQuality(support: SceneSupport): { small: boolean; samples: number; dpr: number } {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const small = support !== "full" || Math.min(window.innerWidth, window.innerHeight) < 760 || (nav.deviceMemory ?? 8) <= 4;
  return { small, samples: support !== "full" ? 24 : small ? 56 : 128, dpr: Math.min(window.devicePixelRatio || 1, support !== "full" ? 1 : small ? 1.6 : 2) };
}
