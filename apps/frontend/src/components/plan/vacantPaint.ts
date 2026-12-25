/**
 * 지도 위의 빈 층 — 빈 층이 있는 건물의 면과 실측 범위선(2026-12-24 사용자 요청 「공실 위치 및 범위를 더 구분되고 선명하게」).
 *
 * 그림 지도 위에도 네이버 지도 위에도 같은 모양으로 그린다. 숫자와 층 이름의 자리는 lib/vacancyPins 가 정한다.
 *   꽉 찬 연두 + 먹색 테두리   빈 층이 확인된 건물
 *   연두 빗금 + 올리브색 테두리  추정뿐인 건물
 *   같은 색의 동그란 점          건물 모양 자료가 없는 건물. 크기는 화면에서 정한다(lib/vacancyMarks `dotRadius`)
 *   먹색 굵은 선               실측 범위(빈 층을 조사한 곳). 그 밖은 옅게 덮는다
 */
import { VAC_LOOK } from "@/lib/vacancyLook";
import { SCENE_FONT, dec, type PackedLine, type SceneFile } from "@/lib/sceneGeo";
import { dotRadius, isDot, type VacancyMark } from "@/lib/vacancyMarks";
import { FLOORS_GAP, FLOORS_PAD, layoutPins, type Pin } from "@/lib/vacancyPins";
import { nameSpots, PLAN_COLOR, planModel, type PlanView } from "./planPaint";

const INK = VAC_LOOK.confirmed.line;
/** 멀리서 봐도 건물 한 채가 점으로 읽히는 가장 작은 크기(px) — 모자라면 그만큼 바깥으로 키운다 */
const SEEN = 7.5;

const flip = (line: PackedLine): [number, number][] => dec(line).map(([x, y]) => [x, -y]);
const trace = (to: Path2D, ring: readonly (readonly [number, number])[]) => {
  ring.forEach(([x, y], i) => (i ? to.lineTo(x, y) : to.moveTo(x, y)));
  to.closePath();
};

interface Shapes { sure: Path2D; guess: Path2D; /** 건물 크기의 가운데값(m) — 멀리서 얼마나 키울지 정한다 */ size: number }
const shapesOf = new WeakMap<readonly VacancyMark[], Shapes>();
function shapes(marks: readonly VacancyMark[]): Shapes {
  let s = shapesOf.get(marks);
  if (!s) {
    s = { sure: new Path2D(), guess: new Path2D(), size: 0 };
    const sizes: number[] = [];
    for (const m of marks) if (!isDot(m)) {
      trace(m.sure ? s.sure : s.guess, m.ring.map(([x, y]) => [x, -y] as const));
      const xs = m.ring.map((p) => p[0]), ys = m.ring.map((p) => p[1]);
      sizes.push(Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)));
    }
    s.size = sizes.sort((a, b) => a - b)[sizes.length >> 1] ?? 0;
    shapesOf.set(marks, s);
  }
  return s;
}

const metres = (g: CanvasRenderingContext2D, v: PlanView) => g.setTransform(v.kx * v.dpr, 0, 0, v.ky * v.dpr, -v.x * v.kx * v.dpr, -v.y * v.ky * v.dpr);

/** 실측 범위와 그 밖을 덮는 옅은 막. `plan` 은 그림 지도 — 그림 가장자리 안만 덮는다(그 밖은 지도 층의 안개가 이미 덮는다) */
export function paintRange(g: CanvasRenderingContext2D, file: SceneFile, v: PlanView, plan: boolean): void {
  const line = new Path2D(), out = new Path2D(), x1 = v.x + v.w / v.kx, y1 = v.y + v.h / v.ky;
  for (const r of file.H.map(flip)) { trace(line, r); trace(out, r); }
  trace(out, [[v.x, v.y], [x1, v.y], [x1, y1], [v.x, y1]]);
  g.save();
  metres(g, v);
  g.save();
  if (plan) g.clip(planModel(file).edge);
  g.globalAlpha = plan ? 0.62 : 0.42;
  g.fillStyle = plan ? PLAN_COLOR.outside : "#fff";
  g.fill(out, "evenodd");
  g.restore();
  g.lineJoin = "round";
  g.strokeStyle = "rgba(255,255,255,.92)";
  const wide = Math.min(2.4, 1.5 + v.kx * 1.2);
  g.lineWidth = (wide + 3) / v.kx;
  g.stroke(line);
  g.strokeStyle = INK;
  g.lineWidth = wide / v.kx;
  g.stroke(line);
  g.restore();
}

/** 범위선 왼쪽 위에 다는 이름 — 가장 위쪽 가로 변의 왼쪽 끝 */
export function paintRangeName(g: CanvasRenderingContext2D, file: SceneFile, v: PlanView): void {
  let best: { x: number; y: number; len: number } | null = null;
  for (const r of file.H.map(flip)) r.forEach((a, i) => {
    const b = r[(i + 1) % r.length], len = Math.abs(b[0] - a[0]);
    if (Math.abs(b[1] - a[1]) > 3 || len < 60) return;
    const y = (a[1] + b[1]) / 2;
    if (!best || y < best.y - 1) best = { x: Math.min(a[0], b[0]), y, len };
  });
  if (!best) return;
  const text = "실측 범위", { x, y } = best as { x: number; y: number };
  g.save();
  g.setTransform(v.dpr, 0, 0, v.dpr, (x - v.x) * v.kx * v.dpr, (y - v.y) * v.ky * v.dpr);
  g.font = `600 12px ${SCENE_FONT}`;
  const w = g.measureText(text).width + 14;
  g.fillStyle = INK;
  g.beginPath();
  g.roundRect(-1.1, -21, w, 21, [4, 4, 0, 0]);
  g.fill();
  g.fillStyle = "#fff";
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillText(text, 6, -10);
  g.restore();
}

let hatch: { key: string; pattern: CanvasPattern | null } | null = null;
function stripes(g: CanvasRenderingContext2D, dpr: number): CanvasPattern | string {
  const look = VAC_LOOK.probable, key = `${dpr}`;
  if (hatch?.key !== key) {
    const c = document.createElement("canvas"), n = Math.round(6 * dpr), t = c.getContext("2d");
    c.width = c.height = n;
    if (t) {
      t.fillStyle = "#f7faea"; t.fillRect(0, 0, n, n);
      t.strokeStyle = look.stripe!; t.lineWidth = n * 0.42;
      for (const d of [-n, 0, n]) { t.beginPath(); t.moveTo(d - 2, n + 2); t.lineTo(d + n + 2, -2); t.stroke(); }
    }
    hatch = { key, pattern: g.createPattern(c, "repeat") };
  }
  return hatch.pattern ?? look.fill;
}

/** 건물 모양 자료가 없는 건물 — 화면에서 같은 크기로 보이게 `r`(m)을 배율마다 다시 잰다 */
const dots = (marks: readonly VacancyMark[], sure: boolean, r: number): Path2D => {
  const p = new Path2D();
  for (const m of marks) if (isDot(m) && m.sure === sure) { p.moveTo(m.x + r, -m.y); p.arc(m.x, -m.y, r, 0, Math.PI * 2); }
  return p;
};

/** 빈 층이 있는 건물 — 흰 둘레 → 먹색 테두리 → 연두 면 차례로 겹쳐, 어떤 바탕에서도 같은 세기로 보인다. 점은 그 위에 같은 차례로 한 번 더 */
export function paintVacant(g: CanvasRenderingContext2D, marks: readonly VacancyMark[], v: PlanView): void {
  const s = shapes(marks), k = v.kx, px = (n: number) => n / k;
  const rim = Math.min(2.2, 0.75 + k * 0.7), halo = Math.min(3, 0.85 + k * 0.9);
  g.save();
  metres(g, v);
  g.lineJoin = "round";
  const pattern = stripes(g, v.dpr);
  if (typeof pattern !== "string") pattern.setTransform(new DOMMatrix().scale(1 / (k * v.dpr), 1 / (v.ky * v.dpr)));
  const ring = (path: Path2D, color: string, out: number) => { g.strokeStyle = color; g.lineWidth = px(out * 2); g.stroke(path); };
  /** `grow` 는 멀리서 바깥으로 키우는 폭(px) */
  const draw = (sure: Path2D, guess: Path2D, grow: number) => {
    const fill = (path: Path2D, style: string | CanvasPattern) => {
      if (grow > 0) { g.strokeStyle = style; g.lineWidth = px(grow * 2); g.stroke(path); }
      g.fillStyle = style;
      g.fill(path);
    };
    for (const path of [sure, guess]) ring(path, "#fff", grow + rim + halo);
    ring(guess, VAC_LOOK.probable.line, grow + rim);
    ring(sure, INK, grow + rim);
    fill(guess, pattern);
    fill(sure, VAC_LOOK.confirmed.fill);
    // 벽을 맞댄 두 건물이 한 채로 보이지 않게
    g.strokeStyle = INK;
    g.lineWidth = px(Math.min(1.2, 0.5 + k * 0.35));
    g.stroke(sure);
  };
  draw(s.sure, s.guess, Math.max(0, Math.min(2.4, (SEEN - s.size * k) / 2)));
  if (marks.some(isDot)) { const r = px(dotRadius(k)); draw(dots(marks, true, r), dots(marks, false, r), 0); }
  g.restore();
}

/** 숫자 · 층 이름의 자리 — 배율마다 한 번 정한다. 누른 자리를 찾는 쪽(planLayer)도 같은 것을 읽는다 */
const pinsOf = new WeakMap<readonly VacancyMark[], Map<string, Pin[]>>();
export function vacantPins(g: CanvasRenderingContext2D, file: SceneFile, marks: readonly VacancyMark[], v: Pick<PlanView, "kx" | "ky">, named: boolean): Pin[] {
  let had = pinsOf.get(marks);
  if (!had) pinsOf.set(marks, (had = new Map()));
  const key = `${v.kx.toFixed(3)}${named}`;
  let pins = had.get(key);
  if (!pins) {
    const names = named ? nameSpots(g, planModel(file), v.kx, v.ky) : [];
    g.save();
    pins = layoutPins(marks, v.kx, (text, size) => { g.font = `700 ${size}px ${SCENE_FONT}`; return g.measureText(text).width; }, names);
    g.restore();
    if (had.size > 6) had.clear();
    had.set(key, pins);
  }
  return pins;
}

/** 묶음의 빈 층 수는 먹색 딱지에 연두 글자, 건물마다의 층은 종이색 딱지에 먹색 글자 — 둘을 섞어 읽지 않게. 추정뿐이면 점선을 두른다.
 *  한 건물에 확정 층과 추정 층이 섞이면 점선 하나로 가르고, 추정 쪽은 올리브색으로 옅게 적는다 — 3D 의 층 딱지(stage.css .sl-flag.is-near)와 같다 */
export function paintPins(g: CanvasRenderingContext2D, pins: readonly Pin[], v: PlanView): void {
  g.save();
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const p of pins) {
    const x = p.x - v.x * v.kx, y = p.y - v.y * v.ky, count = p.kind === "count", dark = count && p.sure;
    if (x > v.w || y > v.h || x + p.w < 0 || y + p.h < 0) continue;
    g.setTransform(v.dpr, 0, 0, v.dpr, x * v.dpr, y * v.dpr);
    const box = (out: number, r: number) => { g.beginPath(); g.roundRect(-out, -out, p.w + out * 2, p.h + out * 2, r + out); };
    box(count ? 1.5 : 0.9, 4);
    g.fillStyle = count ? "#fff" : "rgba(22,39,29,.42)";
    g.fill();
    box(0, 4);
    g.fillStyle = dark ? INK : PAPER;
    g.fill();
    if (!p.sure) { g.setLineDash([3, 2]); g.lineWidth = 1.3; g.strokeStyle = VAC_LOOK.probable.line; g.stroke(); g.setLineDash([]); }
    const mid = p.h / 2 + 0.8, bold = `700 ${p.size}px ${SCENE_FONT}`, light = `600 ${p.size}px ${SCENE_FONT}`;
    const write = (text: string, x: number, font: string, color: string) => { g.font = font; g.fillStyle = color; g.fillText(text, x, mid); };
    if (!p.guess) write(p.text, p.w / 2, bold, dark ? PIN_TEXT : INK);
    else if (!p.text) write(p.guess, p.w / 2, light, GUESS_TEXT);
    else {
      g.font = bold;
      const first = g.measureText(p.text).width, cut = FLOORS_PAD + first + FLOORS_GAP / 2;
      write(p.text, FLOORS_PAD + first / 2, bold, INK);
      write(p.guess, (cut + FLOORS_GAP / 2 + p.w - FLOORS_PAD) / 2, light, GUESS_TEXT);
      g.setLineDash([2, 2]); g.lineWidth = 1; g.strokeStyle = VAC_LOOK.probable.line;
      g.beginPath(); g.moveTo(cut, 2.5); g.lineTo(cut, p.h - 2.5); g.stroke();
      g.setLineDash([]);
    }
  }
  g.restore();
}
/** 먹색 위의 연두 글자 — 3D 이름표(.sl-building.is-vacant)와 같은 색. 종이색도 3D 층 이름표(.sl-floor)와 같다. 추정 층의 글자는 3D 층 딱지(.sl-flag i)와 같다 */
const PIN_TEXT = "#d6f27a", PAPER = "#fcfcf9", GUESS_TEXT = "#55642f";
