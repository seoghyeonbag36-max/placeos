/**
 * Proposal 에서 네이버 지도를 못 띄웠을 때 대신 서는 지도 — 상권 그림 지도에 고른 자리를 짚는다(2026-12-24).
 * 2026-12-25 부터 Proposal 도 Platform · Page 와 같은 지도를 쓴다(`PickedPlace`). 이것은 SDK 를 못 받았을 때만 나와, 화면이 빈 칸으로 남지 않게 한다.
 * 끌어서 옮기고 휠 · 두 손가락 · 단추로 확대한다.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent } from "react";
import type { BuildingTwin } from "@/lib/api";
import { dec, firstFloor, sceneBuilding, type SceneFile } from "@/lib/sceneGeo";
import { VAC_LOOK } from "@/lib/vacancyLook";
import { CREDIT, floorText } from "@/components/stage/stageText";
import { paintPlan, planModel } from "./planPaint";

/** 고른 건물이 있으면 그 둘레 약 400m 를 보인다(1m = 2.1px — 네이버 지도 18) */
const CLOSE_UP = 2.1, MAX_K = 6;
interface Camera { x: number; y: number; k: number }

export function PlanStill({ file, twin, name, floor }: { file: SceneFile; twin: BuildingTwin | null; name?: string; floor: number | null }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), tag = useRef<HTMLDivElement>(null);
  const cam = useRef<Camera | null>(null), raf = useRef(0);
  const at = useRef(new Map<number, { x: number; y: number }>());
  const model = useMemo(() => planModel(file), [file]);
  const k = twin ? sceneBuilding(file, twin)?.k ?? -1 : -1;
  const place = useMemo(() => {
    if (k < 0) return null;
    const ring = dec(file.B[k][0]).map(([x, y]): [number, number] => [x, -y]), xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    return { ring, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, top: Math.min(...ys) };
  }, [file, k]);
  const level = twin?.floors.find((f) => f.lv === floor) ?? (twin ? firstFloor(twin.floors) : null);
  const vacant = level?.status === "vacant_confirmed" ? "confirmed" : level?.status === "vacant_probable" ? "probable" : null;

  const home = (): Camera => {
    const w = box.current?.clientWidth || 1, h = box.current?.clientHeight || 1;
    if (place) return { x: place.x, y: place.y, k: CLOSE_UP };
    const [x0, y0, x1, y1] = model.box;
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, k: Math.min(w / (x1 - x0), h / (y1 - y0)) * 0.94 };
  };
  const draw = () => {
    const host = box.current, el = canvas.current, g = el?.getContext("2d");
    if (!host || !el || !g || !host.clientWidth || !host.clientHeight) return;
    const w = host.clientWidth, h = host.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); }
    const c = (cam.current ??= home()), left = c.x - w / 2 / c.k, top = c.y - h / 2 / c.k;
    paintPlan(g, model, { x: left, y: top, kx: c.k, ky: c.k, w, h, dpr });
    if (place) {
      g.setTransform(c.k * dpr, 0, 0, c.k * dpr, -left * c.k * dpr, -top * c.k * dpr);
      g.beginPath();
      place.ring.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fillStyle = vacant ? VAC_LOOK[vacant].fill : "#ffffff";
      g.fill();
      g.strokeStyle = "#16271d";
      g.lineWidth = 3 / c.k;
      g.setLineDash(vacant === "probable" ? [6 / c.k, 4 / c.k] : []);
      g.stroke();
      g.setLineDash([]);
      if (tag.current) tag.current.style.transform = `translate(${(place.x - left) * c.k}px,${(place.top - top) * c.k}px) translate(-50%,-100%)`;
    }
  };
  const drawRef = useRef(draw);
  useLayoutEffect(() => { drawRef.current = draw; });
  const paint = () => { if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; drawRef.current(); }); };
  const move = (to: Partial<Camera>) => {
    const [x0, y0, x1, y1] = model.box, c = { ...(cam.current ?? home()), ...to };
    cam.current = { x: Math.max(x0, Math.min(x1, c.x)), y: Math.max(y0, Math.min(y1, c.y)), k: c.k };
    paint();
  };
  /** 화면의 (px, py) 를 붙잡고 확대한다 — 자리를 주지 않으면 가운데 */
  const zoom = (by: number, px?: number, py?: number) => {
    const c = cam.current ?? home(), host = box.current;
    if (!host) return;
    const least = Math.min(home().k, host.clientWidth / (model.box[2] - model.box[0]), host.clientHeight / (model.box[3] - model.box[1])) * 0.8;
    const next = Math.max(least, Math.min(MAX_K, c.k * by)), dx = (px ?? host.clientWidth / 2) - host.clientWidth / 2, dy = (py ?? host.clientHeight / 2) - host.clientHeight / 2;
    move({ k: next, x: c.x + dx / c.k - dx / next, y: c.y + dy / c.k - dy / next });
  };
  const zoomRef = useRef(zoom);
  useLayoutEffect(() => { zoomRef.current = zoom; });

  // 상권이나 건물이 바뀌면 그 자리로 간다. 층만 바뀌면 보던 자리에서 색만 바꾼다
  useLayoutEffect(() => { cam.current = null; drawRef.current(); }, [file, k]);
  useLayoutEffect(() => { drawRef.current(); }, [vacant]);
  useEffect(() => {
    const host = box.current;
    if (!host) return;
    // React 의 onWheel 은 passive 라 페이지 스크롤을 막지 못한다
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = host.getBoundingClientRect();
      zoomRef.current(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) / 240), e.clientX - r.left, e.clientY - r.top);
    };
    host.addEventListener("wheel", wheel, { passive: false });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => drawRef.current());
    ro?.observe(host);
    void document.fonts?.ready.then(() => drawRef.current());
    return () => { host.removeEventListener("wheel", wheel); ro?.disconnect(); cancelAnimationFrame(raf.current); raf.current = 0; };
  }, []);

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("button")) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    at.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const had = at.current.get(e.pointerId), c = cam.current;
    if (!had || !c) return;
    const now = { x: e.clientX, y: e.clientY }, other = [...at.current].find(([id]) => id !== e.pointerId)?.[1];
    at.current.set(e.pointerId, now);
    if (!other) { move({ x: c.x - (now.x - had.x) / c.k, y: c.y - (now.y - had.y) / c.k }); return; }
    const r = e.currentTarget.getBoundingClientRect(), span = (p: { x: number; y: number }) => Math.hypot(p.x - other.x, p.y - other.y);
    zoom(span(now) / Math.max(1, span(had)), (now.x + other.x) / 2 - r.left, (now.y + other.y) / 2 - r.top);
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => { at.current.delete(e.pointerId); };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const c = cam.current ?? home(), step = 60 / c.k;
    const go: Record<string, () => void> = {
      ArrowLeft: () => move({ x: c.x - step }), ArrowRight: () => move({ x: c.x + step }), ArrowUp: () => move({ y: c.y - step }), ArrowDown: () => move({ y: c.y + step }),
      "+": () => zoom(1.3), "=": () => zoom(1.3), "-": () => zoom(1 / 1.3),
    };
    if (go[e.key] && e.target === e.currentTarget) { e.preventDefault(); go[e.key](); }
  };
  return (
    <div ref={box} className="plan-still" tabIndex={0} role="application"
      aria-label={`${name ?? twin?.name ?? "고른 자리"} 둘레 지도. 끌거나 방향키로 옮기고 +, − 로 확대해요.`}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey}>
      <canvas ref={canvas} aria-hidden="true" />
      {place && twin && <div ref={tag} className={`sl-building${vacant ? " is-vacant" : ""}`}>
        <b>{name ?? twin.name ?? "고른 건물"}</b>{level && <span>{floorText(level.lv, level.status)}</span>}
      </div>}
      <div className="stage-nav" role="group" aria-label="지도 확대">
        <button type="button" aria-label="확대" onClick={() => zoom(1.4)}>+</button>
        <button type="button" aria-label="축소" onClick={() => zoom(1 / 1.4)}>−</button>
        <button type="button" className="is-home" onClick={() => { cam.current = null; paint(); }}>처음</button>
      </div>
      <p className="stage-credit">{CREDIT}</p>
    </div>
  );
}
