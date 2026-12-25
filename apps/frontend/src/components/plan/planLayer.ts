/**
 * 그림 지도를 네이버 지도 **바탕**으로 깐다(2026-12-24) — 타일 위, 마커 · 다각형 아래. 지도의 주인은 그대로 네이버 지도(MapHost)다:
 * 끌기 · 확대 · 마커 · 레이어 · 네이버 로고가 하나도 바뀌지 않는다. 그림이 없거나 SDK 가 직접 그리기를 못 하면 타일이 그대로 보인다.
 *
 * 언제 그리나
 *   끌기 — 화면보다 넓게 그려 두고(`MARGIN`) 지도 판과 함께 밀린다. 그려 둔 자리를 벗어날 때만 다시 그린다.
 *   확대 — SDK 는 확대하는 0.3초 동안 오버레이를 감춘다. 그러면 그림이 깜빡여 타일이 비치므로, 그림은 오버레이 칸이 아니라 지도 판에
 *          직접 달고 확대하는 동안 CSS 로 늘려 둔다. 끝나면(`draw`) 새 배율로 다시 그린다.
 *
 * Platform 은 빈 층도 이 캔버스에 같이 그린다(`marks`) — 바탕이 네이버 지도면 그림 없이 빈 층만 얹는다. 마커로 세우면 확대할 때마다
 * 수백 개를 지웠다 세우느라 번쩍이고, 숫자가 건물보다 한 박자 늦게 따라온다. 누르기 · 마우스 올리기는 지도 이벤트에서 자리를 되짚는다.
 */
import { M_PER_LAT } from "@/lib/twinGeometry";
import type { NaverListener, NaverMap, NaverMaps, NaverOverlayView, NaverPoint } from "@/lib/naverTypes";
import type { SceneFile } from "@/lib/sceneGeo";
import type { VacancyMark } from "@/lib/vacancyMarks";
import { vacantAt } from "@/lib/vacancyPins";
import { PLAN_COLOR, paintPlan, planModel } from "./planPaint";
import { paintPins, paintRange, paintRangeName, paintVacant, vacantPins } from "./vacantPaint";

/** 이보다 멀리서는 그림이 손톱만 하다 — 네이버 타일로 자리를 찾는다. 빈 층은 그때도 범위선과 숫자를 남긴다(`VACANT_MIN_ZOOM` 까지) */
export const PLAN_MIN_ZOOM = 15, VACANT_MIN_ZOOM = 12;
/** 화면 밖으로 더 그려 두는 몫(화면 크기의 비율) */
const MARGIN = 0.5;
/** 캔버스 하나의 픽셀 한도 — 넘으면 여유부터 줄인다(휴대폰 메모리) */
const MAX_PIXELS = 12e6;
const ZOOM_MS = 290;
/** 누른 뒤 이만큼(ms) 안에 같은 자리(px)로 온 마우스는 그 누름의 메아리로 본다 */
const ECHO_MS = 500, ECHO_PX = 6;
/** 그림 밖의 타일을 덮는 안개 — 강 · 역 · 큰길이 어렴풋이 비쳐 상권이 어디쯤인지 안다. 상권에서 멀리 벗어나면 걷는다 */
const FOG = ".86", FOG_KEEP = 0.12;

export interface PlanWhat {
  file: SceneFile;
  /** 그림 지도를 바탕으로 깐다. 아니면 네이버 타일이 바탕이다 */
  base: boolean;
  /** 빈 층이 있는 건물과 실측 범위를 얹는다. null 이면 얹지 않는다 */
  marks: readonly VacancyMark[] | null;
  /** 빈 층 숫자 · 층 이름도 적는다 */
  pins: boolean;
}
/** 빈 층을 누르거나(`tapped`) 마우스를 올렸다. 자리에 아무것도 없으면 `marks` 가 빈다. x · y 는 지도 왼쪽 위에서의 px */
export type OnVacant = (marks: readonly VacancyMark[], x: number, y: number, tapped: boolean) => void;

export interface PlanLayer {
  /** 그릴 것을 바꾼다. null 이면 걷는다 */
  show(what: PlanWhat | null): void;
  dispose(): void;
}

interface Rect { x: number; y: number; w: number; h: number }
/** 지도 이벤트의 자리는 좌표(`coord`)로만 읽는다 — `offset` 은 지도를 끈 만큼 어긋난 값이 온다(2026-12-24 확인) */
interface MapEvent { coord?: { lat(): number; lng(): number }; /** 지도 왼쪽 위에서 잰 화면 자리(px) */ offset?: { x: number; y: number } }

/** SDK 에 직접 그리기(OverlayView)가 없으면 null. `onShown` 은 그림(`base`) · 빈 층(`vacant`)이 보이는지가 바뀔 때만 부른다 */
export function createPlanLayer(map: NaverMap, maps: NaverMaps, onShown: (base: boolean, vacant: boolean) => void, onVacant?: OnVacant): PlanLayer | null {
  const Base = maps.OverlayView;
  if (!Base) return null;
  const pane = document.createElement("div"), cover = document.createElement("div"), canvas = document.createElement("canvas");
  pane.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;z-index:50;pointer-events:none";
  pane.dataset.plan = "";
  cover.style.cssText = `position:absolute;left:-30000px;top:-30000px;width:60000px;height:60000px;background:${PLAN_COLOR.outside};opacity:${FOG};transition:opacity .25s`;
  canvas.style.cssText = "position:absolute;transform-origin:0 0";
  pane.append(cover, canvas);
  const g = canvas.getContext("2d");
  if (!g) return null;

  let what: PlanWhat | null = null, raf = 0;
  /** 지금 보이는 것 */
  const shown = { base: false, vacant: false };
  let drawn: { what: PlanWhat; zoom: number; rect: Rect } | null = null;
  /** 마지막으로 휠 · 두 번 누르기를 한 자리(지도 판 좌표) — 확대가 그 자리를 붙잡고 커진다 */
  let grip: { at: number; x: number; y: number } | null = null;

  class Plan extends Base {
    onAdd() {
      const layer = this.getPanes().overlayLayer;
      (layer.parentElement?.parentElement ?? layer).append(pane);
    }
    draw() { render(); }
    onRemove() { pane.remove(); }
  }
  const overlay: NaverOverlayView = new Plan();

  const setShown = (base: boolean, vacant: boolean) => {
    pane.style.display = base || vacant ? "" : "none";
    if (base === shown.base && vacant === shown.vacant) return;
    Object.assign(shown, { base, vacant });
    onShown(base, vacant);
  };
  const seen = (): { rect: Rect; at: (lat: number, lng: number) => NaverPoint } | null => {
    const proj = overlay.getProjection?.(), size = map.getSize?.();
    if (!proj || !size?.width || !size.height) return null;
    const c = proj.fromCoordToOffset(map.getCenter());
    return { rect: { x: c.x - size.width / 2, y: c.y - size.height / 2, w: size.width, h: size.height },
      at: (lat, lng) => proj.fromCoordToOffset(new maps.LatLng(lat, lng)) };
  };
  type Seen = NonNullable<ReturnType<typeof seen>>;
  /** 원점과 1m 의 px — 원점과 동 · 북 1km 점 셋으로 잰다(가로와 세로 배율이 0.3% 쯤 다르다) */
  const scaleOf = (f: SceneFile, { at }: Seen) => {
    const [lat, lng] = f.o, o = at(lat, lng);
    return { x: o.x, y: o.y, kx: (at(lat, lng + 1000 / (M_PER_LAT * Math.cos((lat * Math.PI) / 180))).x - o.x) / 1000, ky: (o.y - at(lat + 1000 / M_PER_LAT, lng).y) / 1000 };
  };
  const fog = (s: Seen) => {
    if (!what || !shown.base) { cover.style.opacity = "0"; return; }
    const { x, y, kx, ky } = scaleOf(what.file, s), [x0, y0, x1, y1] = planModel(what.file).box, v = s.rect;
    const w = Math.min(v.x + v.w, x + x1 * kx) - Math.max(v.x, x + x0 * kx), h = Math.min(v.y + v.h, y + y1 * ky) - Math.max(v.y, y + y0 * ky);
    const share = (Math.max(0, w) * Math.max(0, h)) / Math.min(v.w * v.h, (x1 - x0) * kx * (y1 - y0) * ky);
    cover.style.opacity = share < FOG_KEEP ? "0" : FOG;
  };
  const inside = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

  function render() {
    const zoom = map.getZoom(), near = zoom >= PLAN_MIN_ZOOM, base = near && !!what?.base, vacant = zoom >= VACANT_MIN_ZOOM && !!what?.marks;
    if (!what || !(base || vacant)) { setShown(false, false); return; }
    const s = seen();
    if (!s) return;
    Object.assign(canvas.style, { transition: "none", transform: "" });
    setShown(base, vacant);
    fog(s);
    if (drawn?.what === what && drawn.zoom === zoom && inside(s.rect, drawn.rect)) return;
    const { rect } = s, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const spare = Math.max(0, Math.min(MARGIN, (Math.sqrt(MAX_PIXELS / (rect.w * rect.h * dpr * dpr)) - 1) / 2));
    const area: Rect = { x: Math.floor(rect.x - rect.w * spare), y: Math.floor(rect.y - rect.h * spare),
      w: Math.ceil(rect.w * (1 + 2 * spare)), h: Math.ceil(rect.h * (1 + 2 * spare)) };
    const { file, marks, pins } = what, { x, y, kx, ky } = scaleOf(file, s);
    if (!(kx > 0) || !(ky > 0)) return;
    const W = Math.round(area.w * dpr), H = Math.round(area.h * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    Object.assign(canvas.style, { left: `${area.x}px`, top: `${area.y}px`, width: `${area.w}px`, height: `${area.h}px` });
    const v = { x: (area.x - x) / kx, y: (area.y - y) / ky, kx, ky, w: area.w, h: area.h, dpr };
    const over = vacant ? () => { paintRange(g!, file, v, base); if (near) paintVacant(g!, marks!, v); } : undefined;
    if (base) paintPlan(g!, planModel(file), v, over);
    else { g!.setTransform(1, 0, 0, 1, 0, 0); g!.clearRect(0, 0, W, H); over?.(); }
    if (vacant) { if (near) paintRangeName(g!, file, v); if (pins) paintPins(g!, vacantPins(g!, file, marks!, v, base), v); }
    drawn = { what, zoom, rect: area };
  }
  /** 끄는 동안 — 그려 둔 자리를 벗어났을 때만 한 프레임에 한 번 */
  const follow = () => {
    if (!(shown.base || shown.vacant) || raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const s = seen();
      if (!s || !drawn || drawn.zoom !== map.getZoom()) return;
      if (inside(s.rect, drawn.rect)) fog(s); else render();
    });
  };
  const stretch = (scale: number, x: number, y: number, ms: number) => {
    if (!(shown.base || shown.vacant) || !drawn || !(scale > 0)) return;
    canvas.style.transformOrigin = `${x - drawn.rect.x}px ${y - drawn.rect.y}px`;
    canvas.style.transition = ms ? `transform ${ms}ms ease-out` : "none";
    canvas.style.transform = `scale(${scale})`;
  };
  const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  // ── 빈 층 가리키기 ── 마우스를 올리면 말풍선, 누르면 그 건물. 아무것도 없는 자리를 옮겨 다니는 동안에는 알리지 않는다
  const cursor = map.getCursor?.() ?? "auto";
  let pointing = false;
  const point = (e: MapEvent | undefined, tapped: boolean) => {
    const marks = shown.vacant ? what?.marks : null, s = marks && e?.coord ? seen() : null;
    let hit: readonly VacancyMark[] = [], left = 0, top = 0;
    if (s && marks && what) {
      const at = s.at(e!.coord!.lat(), e!.coord!.lng()), { x, y, kx, ky } = scaleOf(what.file, s);
      const pins = what.pins ? vacantPins(g, what.file, marks, { kx, ky }, shown.base) : [];
      hit = vacantAt(map.getZoom() >= PLAN_MIN_ZOOM ? marks : [], pins, kx, at.x - x, ((at.y - y) * kx) / ky)?.marks ?? [];
      left = at.x - s.rect.x; top = at.y - s.rect.y;
    }
    if (tapped) { if (hit.length) onVacant?.(hit, left, top, true); return; }
    if (!hit.length && !pointing) return;
    if (pointing !== !!hit.length) { pointing = !!hit.length; map.setCursor?.(pointing ? "pointer" : cursor); }
    onVacant?.(hit, left, top, false);
  };
  /** 손가락으로 한 번 누르면 SDK 가 두 번 알린다 — 터치 하나, 브라우저가 뒤이어 흉내 낸 마우스 하나.
   *  숫자를 눌러 지도가 다가간 뒤라 두 번째는 그 자리에 새로 놓인 건물을 누른 셈이 된다. 버린다 */
  let struck: { at: number; x: number; y: number } | null = null;
  const echo = (o: MapEvent["offset"]) => !!o && !!struck && performance.now() - struck.at < ECHO_MS && Math.hypot(o.x - struck.x, o.y - struck.y) < ECHO_PX;
  const press = (e?: MapEvent) => {
    if (echo(e?.offset)) return;
    point(e, true);
    struck = e?.offset ? { at: performance.now(), x: e.offset.x, y: e.offset.y } : null;
  };

  const el = (map as NaverMap & { getElement?: () => HTMLElement }).getElement?.();
  const hold = (e: MouseEvent) => {
    const s = seen(), box = el?.getBoundingClientRect();
    if (s && box) grip = { at: performance.now(), x: s.rect.x + e.clientX - box.left, y: s.rect.y + e.clientY - box.top };
  };
  el?.addEventListener("wheel", hold, { capture: true, passive: true });
  el?.addEventListener("dblclick", hold, true);

  const listeners: NaverListener[] = [
    maps.Event.addListener(map, "bounds_changed", follow),
    maps.Event.addListener(map, "size_changed", () => render()),
    // `_dstScale` 은 SDK 안쪽 값이다 — 없으면 늘리지 않고 끝난 뒤 새로 그린다
    maps.Event.addListener(map, "zoomstart", (e?: { _dstScale?: unknown }) => {
      const scale = e?._dstScale, s = seen();
      if (typeof scale !== "number" || !s) return;
      const g0 = grip && performance.now() - grip.at < 400 ? grip : { x: s.rect.x + s.rect.w / 2, y: s.rect.y + s.rect.h / 2 };
      stretch(scale, g0.x, g0.y, still() ? 0 : ZOOM_MS);
    }),
    maps.Event.addListener(map, "pinch", (e?: MapEvent & { pointerEvent?: { scale?: number } }) => {
      const at = e?.coord && seen()?.at(e.coord.lat(), e.coord.lng()), scale = e?.pointerEvent?.scale;
      if (at && scale) stretch(scale, at.x, at.y, 0);
    }),
    ...(onVacant ? [
      maps.Event.addListener(map, "click", press),
      maps.Event.addListener(map, "mousemove", (e?: MapEvent) => { if (!echo(e?.offset)) point(e, false); }),
      maps.Event.addListener(map, "mouseout", () => point(undefined, false)),
    ] : []),
  ];
  overlay.setMap(map);

  return {
    show(next) {
      if (next && what && next.file === what.file && next.base === what.base && next.marks === what.marks && next.pins === what.pins) return;
      what = next;
      render();
    },
    dispose() {
      cancelAnimationFrame(raf);
      point(undefined, false);
      listeners.forEach((l) => maps.Event.removeListener(l));
      el?.removeEventListener("wheel", hold, true);
      el?.removeEventListener("dblclick", hold, true);
      setShown(false, false);
      overlay.setMap(null);
      canvas.width = canvas.height = 0;     // iOS 는 떼어 낸 캔버스의 메모리를 늦게 놓는다
    },
  };
}
