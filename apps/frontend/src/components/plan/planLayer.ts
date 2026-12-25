/**
 * 우리 그림을 네이버 지도에 깐다(2026-12-24) — 타일 위, 마커 · 다각형 아래. 지도의 주인은 그대로 네이버 지도(MapHost)다:
 * 끌기 · 확대 · 마커 · 레이어 · 네이버 로고가 하나도 바뀌지 않는다. 그림이 없거나 SDK 가 직접 그리기를 못 하면 타일이 그대로 보인다.
 *
 * 무엇을 까는가(`PlanWhat.base`)
 *   mixed  네이버 지도에 조사한 상가를 얹고, 네이버의 이름(`splitNames`)은 그 위에 남긴다. 세 장으로 나눠 이름 층의 아래와 위에 낀다 —
 *          아래에 흰 상가 · 실측 범위 · 빈 건물의 흰 면, 위에 연두(곱하기)와 숫자. Platform · Proposal(`soft`)에서는 흰 상가를 얹지 않는다 —
 *          빈 층이 없는 건물은 네이버가 그린 그대로 옅게 보인다.
 *   plan   상권 그림 지도 한 장이 타일을 덮는다.
 *   naver  네이버 지도 그대로. 빈 층만 얹는다.
 *
 * 언제 그리나
 *   끌기 — 화면보다 넓게 그려 두고(`MARGIN`) 지도 판과 함께 밀린다. 그려 둔 자리를 벗어날 때만 다시 그린다.
 *   칸 크기 — 창 · 패널 폭 · 휴대폰 시트가 바뀌면 SDK 가 지도 판의 원점을 옮긴다. 그려 둔 자리 안이어도 다시 그린다(`fits`).
 *   확대 — SDK 는 확대하는 0.3초 동안 오버레이를 감춘다. 그러면 그림이 깜빡여 타일이 비치므로, 그림은 오버레이 칸이 아니라 지도 판에
 *          직접 달고 확대하는 동안 CSS 로 늘려 둔다. 끝나면(`draw`) 새 배율로 다시 그린다.
 *
 * Platform · Proposal 은 빈 층도 여기서 그린다(`marks`). 마커로 세우면 확대할 때마다 수백 개를 지웠다 세우느라 번쩍이고, 숫자가 건물보다
 * 한 박자 늦게 따라온다. 누르기 · 마우스 올리기는 지도 이벤트에서 자리를 되짚는다.
 */
import { M_PER_LAT } from "@/lib/twinGeometry";
import type { NaverListener, NaverMap, NaverMaps, NaverOverlayView, NaverPoint } from "@/lib/naverTypes";
import type { MapBase } from "@/lib/sceneSupport";
import type { SceneFile } from "@/lib/sceneGeo";
import { SOFT_LOOK, VAC_LOOK } from "@/lib/vacancyLook";
import type { VacancyMark } from "@/lib/vacancyMarks";
import { COUNTS_TO, vacantAt } from "@/lib/vacancyPins";
import { PLAN_COLOR, paintPlan, paintShops, planModel, type PlanView } from "./planPaint";
import { paintPins, paintRange, paintRangeName, paintVacant, rangeSpot, vacantBox, vacantPins } from "./vacantPaint";

/** 이보다 멀리서는 그림이 손톱만 하다 — 네이버 타일로 자리를 찾는다. 빈 층은 그때도 범위선과 숫자를 남긴다(`VACANT_MIN_ZOOM` 까지) */
export const PLAN_MIN_ZOOM = 15, VACANT_MIN_ZOOM = 12;
/** 화면 밖으로 더 그려 두는 몫(화면 크기의 비율) */
const MARGIN = 0.5;
/** 캔버스 하나의 픽셀 한도 — 넘으면 여유부터 줄인다(휴대폰 메모리). 세 장으로 나눌 때는 한 장을 더 작게 잡는다 */
const MAX_PIXELS = 12e6, SPLIT_PIXELS = 8e6;
/** 쌓는 차례 — SDK 는 타일을 1, 이름 층을 90, 마커 · 다각형을 100 에 둔다(2026-12-25 확인) */
const GROUND_Z = 50, INK_Z = 92, WORDS_Z = 95;
/** 연두와 숫자 캔버스는 빈 층이 있는 데까지만 잡는다. 그 둘레로 더 두는 폭(px) — 테두리와 점, 옆으로 비켜 선 숫자가 비어져 나온다 */
const INK_PAD = 16, WORDS_PAD = 64;
/** 숫자를 적지 않는 배율에서는 「실측 범위」 이름 하나가 들어갈 만큼만 잡는다 — 이름의 자리(왼쪽 아래)에서 잰 네모(px) */
const TAG = { left: 4, up: 26, w: 92, h: 30 };
const ZOOM_MS = 290;
/** 누른 뒤 이만큼(ms) 안에 같은 자리(px)로 온 마우스는 그 누름의 메아리로 본다 */
const ECHO_MS = 500, ECHO_PX = 6;
/** 그림 밖의 타일을 덮는 안개 — 강 · 역 · 큰길이 어렴풋이 비쳐 상권이 어디쯤인지 안다. 상권에서 멀리 벗어나면 걷는다 */
const FOG = ".86", FOG_KEEP = 0.12;

export interface PlanWhat {
  file: SceneFile;
  /** `mixed` 는 이름 층이 따로 떠 있을 때만 쓴다(`splitNames`) — 아니면 흰 상가가 네이버의 이름을 덮는다 */
  base: MapBase;
  /** 빈 층이 있는 건물을 얹는다. null 이면 얹지 않는다 */
  marks: readonly VacancyMark[] | null;
  /** 실측 범위도 그린다 */
  range: boolean;
  /** 빈 층 숫자도 적는다 */
  pins: boolean;
  /** Platform · Proposal — 빈 층이 없는 건물은 네이버 지도만큼 옅게, 빈 건물은 10% 옅게(2026-12-25 사용자 요청) */
  soft: boolean;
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

/** 캔버스 한 장. `rect` 는 지도 판에서 그려 둔 자리(px) */
interface Sheet { pane: HTMLDivElement; canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; rect: Rect }
function sheet(name: string, z: number, blend = ""): Sheet | null {
  const pane = document.createElement("div"), canvas = document.createElement("canvas"), g = canvas.getContext("2d");
  if (!g) return null;
  pane.style.cssText = `position:absolute;left:0;top:0;width:0;height:0;z-index:${z};pointer-events:none`;
  if (blend) pane.style.mixBlendMode = blend;
  pane.dataset.plan = name;
  canvas.style.cssText = "position:absolute;transform-origin:0 0";
  canvas.width = canvas.height = 0;
  pane.append(canvas);
  return { pane, canvas, g, rect: { x: 0, y: 0, w: 0, h: 0 } };
}

/** SDK 에 직접 그리기(OverlayView)가 없으면 null. `onShown` 은 그림(`base` — 상가 건물을 여기서 그린다) · 빈 층(`vacant`)이 보이는지가 바뀔 때만 부른다 */
export function createPlanLayer(map: NaverMap, maps: NaverMaps, onShown: (base: boolean, vacant: boolean) => void, onVacant?: OnVacant): PlanLayer | null {
  const Base = maps.OverlayView;
  if (!Base) return null;
  const ground = sheet("ground", GROUND_Z), ink = sheet("ink", INK_Z, "multiply"), words = sheet("words", WORDS_Z);
  if (!ground || !ink || !words) return null;
  const sheets = [ground, ink, words], cover = document.createElement("div");
  cover.style.cssText = `position:absolute;left:-30000px;top:-30000px;width:60000px;height:60000px;background:${PLAN_COLOR.outside};opacity:${FOG};transition:opacity .25s`;
  ground.pane.prepend(cover);

  let what: PlanWhat | null = null, raf = 0;
  /** 지금 보이는 것 */
  const shown = { base: false, vacant: false };
  let drawn: { what: PlanWhat; zoom: number; rect: Rect; o: { x: number; y: number } } | null = null;
  /** 마지막으로 휠 · 두 번 누르기를 한 자리(지도 판 좌표) — 확대가 그 자리를 붙잡고 커진다 */
  let grip: { at: number; x: number; y: number } | null = null;

  class Plan extends Base {
    onAdd() {
      const layer = this.getPanes().overlayLayer;
      (layer.parentElement?.parentElement ?? layer).append(...sheets.map((s) => s.pane));
    }
    draw() { render(); }
    onRemove() { sheets.forEach((s) => s.pane.remove()); }
  }
  const overlay: NaverOverlayView = new Plan();

  const setShown = (base: boolean, vacant: boolean) => {
    const over = vacant && what?.base === "mixed";
    ground.pane.style.display = base || vacant ? "" : "none";
    ink.pane.style.display = over && map.getZoom() >= PLAN_MIN_ZOOM ? "" : "none";
    words.pane.style.display = over ? "" : "none";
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
  type Scale = ReturnType<typeof scaleOf>;
  /** 길 이름까지 우리가 그렸는가 — 숫자가 그 이름을 비켜 선다 */
  const lined = () => shown.base && what?.base === "plan";
  const fog = (s: Seen) => {
    if (!what || !lined()) { cover.style.opacity = "0"; return; }
    const { x, y, kx, ky } = scaleOf(what.file, s), [x0, y0, x1, y1] = planModel(what.file).box, v = s.rect;
    const w = Math.min(v.x + v.w, x + x1 * kx) - Math.max(v.x, x + x0 * kx), h = Math.min(v.y + v.h, y + y1 * ky) - Math.max(v.y, y + y0 * ky);
    const share = (Math.max(0, w) * Math.max(0, h)) / Math.min(v.w * v.h, (x1 - x0) * kx * (y1 - y0) * ky);
    cover.style.opacity = share < FOG_KEEP ? "0" : FOG;
  };
  const inside = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  /** 그려 둔 것이 그대로 맞는가. 지도 칸의 크기가 바뀌면 SDK 가 판의 원점을 옮겨 같은 곳의 px 가 달라진다 — 다시 그리지 않으면 빈 층이 100px 넘게
   *  밀려 다른 건물 위에 선다(2026-12-25 확인: 패널을 접거나 창 크기를 바꿨을 때) */
  const fits = (s: Seen, o: Scale) => !!drawn && drawn.what === what && drawn.zoom === map.getZoom() && Math.abs(drawn.o.x - o.x) < 0.5 && Math.abs(drawn.o.y - o.y) < 0.5 && inside(s.rect, drawn.rect);
  /** 캔버스를 `rect` 에 놓고 비운 뒤, 거기에 그릴 때의 자리를 준다 */
  const lay = (s: Sheet, rect: Rect, o: Scale, dpr: number): PlanView => {
    const { canvas, g } = s, W = Math.round(rect.w * dpr), H = Math.round(rect.h * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    Object.assign(canvas.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
    s.rect = rect;
    return { x: (rect.x - o.x) / o.kx, y: (rect.y - o.y) / o.ky, kx: o.kx, ky: o.ky, w: rect.w, h: rect.h, dpr };
  };
  /** `area` 가운데 빈 층이 있는 데까지만 */
  const cut = (area: Rect, w: PlanWhat, o: Scale, pad: number): Rect => {
    const [x0, y0, x1, y1] = vacantBox(w.file, w.marks!), left = Math.max(area.x, Math.floor(o.x + x0 * o.kx - pad)), top = Math.max(area.y, Math.floor(o.y + y0 * o.ky - pad));
    return { x: left, y: top, w: Math.max(0, Math.min(area.x + area.w, Math.ceil(o.x + x1 * o.kx + pad)) - left), h: Math.max(0, Math.min(area.y + area.h, Math.ceil(o.y + y1 * o.ky + pad)) - top) };
  };

  function render() {
    const zoom = map.getZoom(), near = zoom >= PLAN_MIN_ZOOM, base = near && !!what && what.base !== "naver", vacant = zoom >= VACANT_MIN_ZOOM && !!what?.marks;
    if (!what || !(base || vacant)) { setShown(false, false); return; }
    const s = seen();
    if (!s) return;
    for (const { canvas } of sheets) Object.assign(canvas.style, { transition: "none", transform: "" });
    setShown(base, vacant);
    fog(s);
    const { file, marks, range, pins } = what, { rect } = s, o = scaleOf(file, s);
    if (fits(s, o)) return;
    const split = what.base === "mixed", look = what.soft ? SOFT_LOOK : VAC_LOOK, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!(o.kx > 0) || !(o.ky > 0)) return;
    const spare = Math.max(0, Math.min(MARGIN, (Math.sqrt((split ? SPLIT_PIXELS : MAX_PIXELS) / (rect.w * rect.h * dpr * dpr)) - 1) / 2));
    const area: Rect = { x: Math.floor(rect.x - rect.w * spare), y: Math.floor(rect.y - rect.h * spare),
      w: Math.ceil(rect.w * (1 + 2 * spare)), h: Math.ceil(rect.h * (1 + 2 * spare)) };
    const v = lay(ground!, area, o, dpr), { g } = ground!, spot = near && range ? rangeSpot(file) : null, counts = pins && o.kx < COUNTS_TO;
    const write = ({ g }: Sheet, v: PlanView) => {
      if (spot) paintRangeName(g, spot, v);
      if (counts) paintPins(g, vacantPins(g, file, marks!, v, lined()), v);
    };
    if (split) {
      if (near && !what.soft) paintShops(g, file, v);
      if (vacant) {
        if (range) paintRange(g, file, v, false);
        if (near) {
          paintVacant(g, marks!, v, "body", look);
          paintVacant(ink!.g, marks!, lay(ink!, cut(area, what, o, INK_PAD), o, dpr), "ink", look);
        }
        const box = counts ? cut(area, what, o, WORDS_PAD) : { x: Math.round(o.x + (spot?.x ?? 0) * o.kx) - TAG.left, y: Math.round(o.y + (spot?.y ?? 0) * o.ky) - TAG.up, w: spot ? TAG.w : 0, h: spot ? TAG.h : 0 };
        write(words!, lay(words!, box, o, dpr));
      }
    } else {
      const over = vacant ? () => { if (range) paintRange(g, file, v, base); if (near) paintVacant(g, marks!, v, "all", look); } : undefined;
      if (base) paintPlan(g, planModel(file), v, over, what.soft); else over?.();
      if (vacant) write(ground!, v);
      for (const { canvas } of [ink!, words!]) if (canvas.width) canvas.width = canvas.height = 0;
    }
    drawn = { what, zoom, rect: area, o };
  }
  /** 끄거나 지도 칸이 바뀌는 동안 — 그려 둔 것이 맞지 않을 때만 한 프레임에 한 번 */
  const follow = () => {
    if (!(shown.base || shown.vacant) || raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const s = seen();
      if (!s || !what || !drawn || drawn.zoom !== map.getZoom()) return;
      if (fits(s, scaleOf(what.file, s))) fog(s); else render();
    });
  };
  const stretch = (scale: number, x: number, y: number, ms: number) => {
    if (!(shown.base || shown.vacant) || !drawn || !(scale > 0)) return;
    for (const { canvas, rect } of sheets) {
      Object.assign(canvas.style, { transformOrigin: `${x - rect.x}px ${y - rect.y}px`, transition: ms ? `transform ${ms}ms ease-out` : "none", transform: `scale(${scale})` });
    }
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
      const pins = what.pins ? vacantPins(ground.g, what.file, marks, { kx, ky }, lined()) : [];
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
      if (next && what && next.file === what.file && next.base === what.base && next.marks === what.marks && next.range === what.range && next.pins === what.pins && next.soft === what.soft) return;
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
      for (const { canvas } of sheets) canvas.width = canvas.height = 0;     // iOS 는 떼어 낸 캔버스의 메모리를 늦게 놓는다
    },
  };
}
