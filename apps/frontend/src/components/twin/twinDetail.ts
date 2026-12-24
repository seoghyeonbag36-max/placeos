/**
 * 3D 트윈 외장·내부 디테일(2026-12-04 · 사용자 「검증 보고서의 후 화면으로 운영 반영」) — `TwinScene` 만 부른다(three 청크 안).
 *
 * **모두 표현용이다(실측 아님)**: 판석 줄눈 · 창틀 · 창대 · 멀리언 · 1층 상가 전면(유리 · 양여닫이 문 · 손잡이 · 간판 띠 · 차양) ·
 * 옥상 파라펫 · 두겁 · 코어 옥탑 · 실외기 · 가로수 · 주변 건물 창 무늬 · 개략 내부(계단 · 승강기 · 칸막이 · 출입구).
 * 범례 · 저장 이미지 · 「이 화면의 한계」가 그렇게 적는다. 실측은 외곽선(V-World) · 층수(대장) · 높이뿐이다.
 *
 * 좌표: 로컬 [동 x, 북 y] m → 장면 (x, 높이, −y). 외벽 디테일은 반시계 외곽선(`ccwRing` — 바깥 = 진행 방향 오른쪽)을 전제로 한다.
 */
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry, NoColorSpace, Path,
  RepeatWrapping, Shape, ShapeGeometry, SRGBColorSpace, type Texture,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { colors } from "@/design/tokens/colors";
import { boundsOf, offsetRing, pointInRing, windowBand, type PlanEntry, type PlanPiece, type Point, type WindowSpan } from "@/lib/twinGeometry";

const WHITE = new Color("#ffffff");
/** 가로수(crown*)는 푸른 기가 도는 초록이다 — 누런 초록이면 그늘진 연두(빈 층)와 섞인다(색차 9.7 → 20 · 2026-12-24) */
export const DETAIL = {
  stone: "#ebe6dd", frame: "#4a5159", sill: "#e6e0d5", fascia: "#3f454c", canopy: "#383e45", handle: "#c7ccd1",
  glass: "#33424f", store: "#4d6476", entry: "#0B7A87", front: "#2F6FED",
  coreFloor: "#e3e6ea", ev: "#8f99a4", step: "#cdd2d8", stepTop: "#d8dce1", slab: "#b9b4ab", floor: "#fbf7f3",
  partition: "#f1efea", cutWall: "#f3f0ea", doorFrame: "#3a3f45", doorLeaf: "#a9c3d6",
  roof: "#cbc6bd", parapet: "#e4ded4", parapetIn: "#d9d3c9", coping: "#b9b3a8", penthouse: "#d8d2c8",
  acBody: "#e9ebec", acPad: "#c4bfb6", acFan: "#4f565d", trunk: "#6f5d4c", crownA: "#64836c", crownB: "#90aa93",
  neighborTints: ["#d9d4cb", "#cfcac1", "#dedad3", "#c8c6c2", "#d6d0c4", "#cdd1d5"],
} as const;
const C = (hex: string) => new Color(hex);

/** 결정적 난수(같은 건물은 언제나 같은 그림) */
export function rng(seed: number) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

function canvasTex(size: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true): Texture {
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const g = c.getContext("2d");
  if (g) draw(g);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  return t;
}

/** 외벽 마감(표현용) — 1.2 × 0.6m 판석을 엇갈려 붙인 줄눈. 2.4m 마다 반복. bump 는 줄눈만 검게(오목). */
export function stoneTexture(): { map: Texture; bump: Texture } {
  const W = 512, rows = 4, cols = 2, rh = W / rows, cw = W / cols;
  const draw = (bump: boolean) => (g: CanvasRenderingContext2D) => {
    const r = rng(7);
    g.fillStyle = bump ? "#ffffff" : "#f1ede6"; g.fillRect(0, 0, W, W);
    if (!bump) for (let y = 0; y < rows; y++) {
      const off = ((y % 2) * cw) / 2;
      for (let x = -1; x <= cols; x++) { g.fillStyle = `hsl(36, 14%, ${(88.5 + r() * 5).toFixed(1)}%)`; g.fillRect(x * cw + off + 2, y * rh + 2, cw - 4, rh - 4); }
    }
    g.strokeStyle = bump ? "#000000" : "#cbc3b6"; g.lineWidth = bump ? 6 : 3.5;
    for (let y = 0; y <= rows; y++) { g.beginPath(); g.moveTo(0, y * rh); g.lineTo(W, y * rh); g.stroke(); }
    for (let y = 0; y < rows; y++) {
      const off = ((y % 2) * cw) / 2;
      for (let x = 0; x <= cols; x++) { g.beginPath(); g.moveTo(x * cw + off, y * rh); g.lineTo(x * cw + off, (y + 1) * rh); g.stroke(); }
    }
    if (!bump) for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(80,70,60,${(0.025 + r() * 0.045).toFixed(3)})`; g.fillRect(r() * W, r() * W, 1.6, 1.6); }
  };
  return { map: canvasTex(W, draw(false)), bump: canvasTex(W, draw(true), false) };
}

/** 주변 건물 창 무늬(표현용) — 4m 칸 × 3.3m 층. 바탕은 흰색이라 건물마다 칠한 톤(정점 색)과 곱해진다. */
export function facadeTexture(): Texture {
  return canvasTex(512, (g) => {
    const W = 512, bays = 8, fl = 8, bw = W / bays, fh = W / fl;
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, W, W);
    for (let j = 0; j < fl; j++) for (let i = 0; i < bays; i++) {
      const x = i * bw, y = j * fh;
      g.fillStyle = "#5d6a76"; g.fillRect(x + bw * 0.14, y + fh * 0.22, bw * 0.72, fh * 0.52);
      g.fillStyle = "rgba(255,255,255,0.2)"; g.fillRect(x + bw * 0.14, y + fh * 0.22, bw * 0.72, fh * 0.1);
      g.fillStyle = "rgba(0,0,0,0.07)"; g.fillRect(x, y + fh - 3, bw, 3);
    }
  });
}

/** 45도 빗금 — 추정(공실의심) · 판정 보류 층의 바닥 · 띠 · 벽. 한 장에 네 줄이라 이어 붙여도 어긋나지 않는다(크기는 UV 가 정한다). */
export function hatchTexture(fill: string, stripe: string): Texture {
  return canvasTex(512, (g) => {
    const W = 512;
    g.fillStyle = fill; g.fillRect(0, 0, W, W);
    g.strokeStyle = stripe; g.lineWidth = 45;
    for (let k = -W; k <= W; k += W / 4) { g.beginPath(); g.moveTo(k - 40, W + 40); g.lineTo(k + W + 40, -40); g.stroke(); }
  });
}

/** 외곽선 둘레 벽(옆면만) — UV 는 둘레 길이(m) / tileW × 높이(m) / tileH 라 판석·창 무늬가 늘어나지 않는다 */
export class Walls {
  private p: number[] = []; private n: number[] = []; private u: number[] = []; private c: number[] = []; private i: number[] = [];
  prism(ring: readonly Point[], y0: number, y1: number, col: Color = WHITE, tileW = 8, tileH = 3.3) {
    let area = 0;
    for (let k = 0; k < ring.length; k++) { const a = ring[k], b = ring[(k + 1) % ring.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const sgn = area >= 0 ? 1 : -1;
    let s = 0;
    for (let k = 0; k < ring.length; k++) {
      const [x0, n0] = ring[k], [x1, n1] = ring[(k + 1) % ring.length];
      const dx = x1 - x0, dn = n1 - n0, len = Math.hypot(dx, dn);
      if (len < 1e-6) continue;
      const ox = (sgn * dn) / len, oy = (-sgn * dx) / len;      // 바깥 법선(로컬) → 장면 (ox, 0, −oy)
      const b = this.p.length / 3;
      this.p.push(x0, y0, -n0, x1, y0, -n1, x1, y1, -n1, x0, y1, -n0);
      for (let q = 0; q < 4; q++) { this.n.push(ox, 0, -oy); this.c.push(col.r, col.g, col.b); }
      this.u.push(s / tileW, y0 / tileH, (s + len) / tileW, y0 / tileH, (s + len) / tileW, y1 / tileH, s / tileW, y1 / tileH);
      if (sgn > 0) this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); else this.i.push(b, b + 2, b + 1, b, b + 3, b + 2);
      s += len;
    }
    return this;
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new Float32BufferAttribute(this.n, 3));
    g.setAttribute("uv", new Float32BufferAttribute(this.u, 2));
    g.setAttribute("color", new Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}
export const prism = (ring: readonly Point[], y0: number, y1: number, col?: Color, tileW?: number, tileH?: number) =>
  new Walls().prism(ring, y0, y1, col, tileW, tileH).geometry();

/** 정점 색 — 색이 다른 조각을 한 번에 그리려고(그리기 호출 1회) */
export function paint<G extends BufferGeometry>(g: G, col: Color): G {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  g.setAttribute("color", new Float32BufferAttribute(a, 3));
  return g;
}

/** 위를 보는 판(외곽선 모양) — 높이 y */
export function capGeo(ring: readonly Point[], y: number, col?: Color): BufferGeometry {
  const s = new Shape();
  ring.forEach(([x, n], i) => (i ? s.lineTo(x, n) : s.moveTo(x, n)));
  s.closePath();
  const g = new ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return col ? paint(g, col) : g;
}

/** 고리 판(바깥 외곽선 − 안 외곽선) — 두겁 윗면 */
export function ringCap(outer: readonly Point[], inner: readonly Point[], y: number): BufferGeometry {
  const s = new Shape();
  outer.forEach(([x, n], i) => (i ? s.lineTo(x, n) : s.moveTo(x, n)));
  s.closePath();
  const h = new Path();
  inner.forEach(([x, n], i) => (i ? h.lineTo(x, n) : h.moveTo(x, n)));
  h.closePath();
  s.holes.push(h);
  const g = new ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

/** 선분 a→b 를 따라 놓는 상자. 가운데를 `off`(로컬 m 벡터)만큼 옮긴다. */
export function segBox(a: Point, b: Point, y0: number, y1: number, thick: number, off: Point = [0, 0], col?: Color): BufferGeometry | null {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  if (len < 0.02 || y1 - y0 < 0.01) return null;
  const g = new BoxGeometry(len, y1 - y0, thick);
  g.rotateY(Math.atan2(dy, dx));
  g.translate((a[0] + b[0]) / 2 + off[0], (y0 + y1) / 2, -((a[1] + b[1]) / 2 + off[1]));
  return col ? paint(g, col) : g;
}
/** 반시계 외곽선 변 a→b 를 따라 놓는 상자 — 가운데를 바깥으로 `out` m(음수는 안쪽) */
export function edgeBox(a: Point, b: Point, y0: number, y1: number, thick: number, out: number, col?: Color) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
  return segBox(a, b, y0, y1, thick, [(dy / len) * out, (-dx / len) * out], col);
}

/** 여러 조각을 하나로(입력은 버린다). 없으면 null */
export function merged(list: (BufferGeometry | null | undefined)[]): BufferGeometry | null {
  const xs = list.filter((g): g is BufferGeometry => !!g);
  if (!xs.length) return null;
  const g = mergeGeometries(xs, false);
  xs.forEach((x) => x.dispose());
  return g;
}

const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/**
 * 창(표현용) — 유리는 틀 면보다 안쪽, 알루미늄 틀 네 변, 넓은 창(1.6m 초과)은 가운데 멀리언, 돌 창대.
 * 자리는 `windowSpans`(2D 배치도 창 기호와 같은 규칙)다. `skipEdge` 변(1층 상가 전면)은 비운다.
 */
export function windowParts(spans: readonly WindowSpan[], floorH: number, skipEdge: number | null) {
  const glass: (BufferGeometry | null)[] = [], frame: (BufferGeometry | null)[] = [];
  const FR = C(DETAIL.frame), SL = C(DETAIL.sill);
  const fw = 0.075, fd = 0.13;
  const [y0, y1] = windowBand(floorH);
  for (const w of spans) {
    if (w.edge === skipEdge) continue;
    const ex = w.b[0] - w.a[0], ey = w.b[1] - w.a[1], L = Math.hypot(ex, ey);
    if (L < 0.3) continue;
    const along = (p: Point, d: number): Point => [p[0] + (ex / L) * d, p[1] + (ey / L) * d];
    glass.push(edgeBox(w.a, w.b, y0, y1, 0.03, 0.035));
    frame.push(edgeBox(w.a, along(w.a, fw), y0, y1, fd, fd / 2, FR));
    frame.push(edgeBox(along(w.b, -fw), w.b, y0, y1, fd, fd / 2, FR));
    frame.push(edgeBox(w.a, w.b, y1 - fw, y1, fd, fd / 2, FR));
    frame.push(edgeBox(w.a, w.b, y0, y0 + fw, fd, fd / 2, FR));
    if (L > 1.6) frame.push(edgeBox(along(w.mid, -0.03), along(w.mid, 0.03), y0, y1, 0.1, 0.05, FR));
    frame.push(edgeBox(along(w.a, -0.09), along(w.b, 0.09), y0 - 0.075, y0, 0.2, 0.1, SL));
  }
  return { glass, frame };
}

/**
 * 1층 상가 전면(표현용) — 통유리 + 멀리언 · 문 높이 가로대, 가운데 양여닫이 문(문틀 · 손잡이), 출입구 차양, 간판 자리(빈 띠).
 * 반시계 외곽선의 `fe` 번째 변. 주소 도로를 모르면 호출자가 가장 긴 변을 넘긴다(표현용 자리).
 */
export function storefrontParts(ring: readonly Point[], fe: number, floorH: number) {
  const a = ring[fe], b = ring[(fe + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const glass: (BufferGeometry | null)[] = [], frame: (BufferGeometry | null)[] = [];
  if (len < 1.5) return { glass, frame };
  const FR = C(DETAIL.frame), HD = C(DETAIL.handle), FA = C(DETAIL.fascia), CA = C(DETAIL.canopy);
  const at = (t: number) => lerp(a, b, t), dt = (m: number) => m / len;
  // 층고가 3.9m 보다 낮으면 위 칸(간판 띠 · 차양)을 비례로 낮춘다 — 위층 벽을 뚫지 않게
  const k = Math.min(1, Math.max(0.6, (floorH - 0.05) / 3.9));
  const t0 = 0.04, t1 = 0.96, yb = 0.3, yh = 3.05 * k, yt = 2.45 * k, fd = 0.14, fw = 0.08;
  const dw = Math.min(1.8, len * 0.3), d0 = 0.5 - dw / 2 / len, d1 = 0.5 + dw / 2 / len;
  glass.push(edgeBox(at(t0), at(t1), yb, yh, 0.03, 0.035));
  frame.push(edgeBox(at(t0), at(t1), yb, yb + 0.1, fd, fd / 2, FR));
  frame.push(edgeBox(at(t0), at(t1), yh - fw, yh, fd, fd / 2, FR));
  frame.push(edgeBox(at(t0), at(t1), yt, yt + 0.07, fd, fd / 2, FR));
  const n = Math.max(2, Math.round(((t1 - t0) * len) / 1.5));
  for (let k = 0; k <= n; k++) {
    const t = t0 + ((t1 - t0) * k) / n;
    if (t > d0 - dt(0.3) && t < d1 + dt(0.3)) continue;
    frame.push(edgeBox(at(t - dt(fw / 2)), at(t + dt(fw / 2)), yb, yh, fd, fd / 2, FR));
  }
  for (const t of [d0, d1]) frame.push(edgeBox(at(t - dt(0.06)), at(t + dt(0.06)), yb, yh, 0.2, 0.1, FR));
  frame.push(edgeBox(at(0.5 - dt(0.025)), at(0.5 + dt(0.025)), yb, yt, 0.1, 0.05, FR));
  for (const s of [-1, 1]) { const t = 0.5 + dt(0.13 * s); frame.push(edgeBox(at(t - dt(0.016)), at(t + dt(0.016)), 0.95, 1.8, 0.05, 0.17, HD)); }
  frame.push(edgeBox(at(0.012), at(0.988), 3.2 * k, 3.85 * k, 0.24, 0.12, FA));
  frame.push(edgeBox(at(d0 - dt(0.5)), at(d1 + dt(0.5)), 2.98 * k, 3.1 * k, 1.15, 0.575, CA));
  return { glass, frame };
}

export const PARAPET_H = 0.95;
/** 지붕(표현용) — 외벽과 같은 판석 파라펫 + 돌림 두겁 + 코어 옥탑(2.6m) + 실외기. 위치는 맨 위층 위(0 = 옥상 바닥). */
export function roofParts(ring: readonly Point[], core: readonly Point[] | null, acSpots: readonly Point[], acAngle: number) {
  const inner = offsetRing(ring, -0.24), cope = offsetRing(ring, 0.05), PH = PARAPET_H;
  const acParts: BufferGeometry[] = [];
  const body = C(DETAIL.acBody), pad = C(DETAIL.acPad), fan = C(DETAIL.acFan);
  const ca = Math.cos(acAngle), sa = Math.sin(acAngle);
  const box = (c: Point, hu: number, hv: number): Point[] => [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]]
    .map(([u, v]) => [c[0] + u * ca - v * sa, c[1] + u * sa + v * ca] as Point);
  for (const c of acSpots) {
    const padR = box(c, 0.72, 0.54), bodyR = box(c, 0.6, 0.42);
    acParts.push(prism(padR, 0, 0.12, pad), capGeo(padR, 0.12, pad), prism(bodyR, 0.12, 1.02, body), capGeo(bodyR, 1.02, body));
    const f = new CylinderGeometry(0.29, 0.29, 0.05, 20);
    f.translate(c[0] + ca * 0.18, 1.045, -(c[1] + sa * 0.18));
    acParts.push(paint(f, fan));
  }
  return {
    floor: capGeo(ring, 0.01),
    paraOut: prism(ring, 0, PH, WHITE, 2.4, 2.4),
    paraIn: prism(inner, 0, PH),
    cope: merged([ringCap(cope, inner, PH + 0.06), (() => { const g = prism(cope, PH - 0.05, PH + 0.06); g.deleteAttribute("color"); return g; })()]),
    penthouse: core && core.length >= 3 ? prism(core, 0, 2.6) : null,
    penthouseTop: core && core.length >= 3 ? capGeo(core, 2.6) : null,
    ac: merged(acParts),
  };
}

/** 가로수 한 그루(표현용) — 줄기 · 수관. 인스턴싱으로 한 번에 그린다. */
export function treeGeometries() {
  const trunk = new CylinderGeometry(0.11, 0.16, 2.6, 7);
  trunk.translate(0, 1.3, 0);
  const crown = new IcosahedronGeometry(1, 1);
  crown.scale(1.6, 2.3, 1.6);
  crown.translate(0, 4.3, 0);
  return { trunk, crown };
}

/** 선분을 외곽선 안쪽 구간들로 자른다(오목한 외곽선에서 칸막이가 벽 밖으로 삐져나가지 않게) */
export function clipSegment(ring: readonly Point[], a: Point, b: Point): [Point, Point][] {
  const ts = [0, 1];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], ex = q[0] - p[0], ey = q[1] - p[1];
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / den, u = ((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / den;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
  }
  ts.sort((x, y) => x - y);
  const out: [Point, Point][] = [];
  for (let k = 0; k + 1 < ts.length; k++) {
    if (ts[k + 1] - ts[k] < 1e-6) continue;
    if (pointInRing(ring, lerp(a, b, (ts[k] + ts[k + 1]) / 2))) out.push([lerp(a, b, ts[k]), lerp(a, b, ts[k + 1])]);
  }
  return out;
}

function arrowPoly(o: Point, d: Point, len: number, sw = 0.16, hw = 0.46, hl = 0.6): Point[] {
  const p: Point = [-d[1], d[0]], tip: Point = [o[0] + d[0] * len, o[1] + d[1] * len], nb: Point = [tip[0] - d[0] * hl, tip[1] - d[1] * hl];
  const add = (q: Point, k: number): Point => [q[0] + p[0] * k, q[1] + p[1] * k];
  return [add(o, sw), add(nb, sw), add(nb, hw), tip, add(nb, -hw), add(nb, -sw), add(o, -sw)];
}

/** 출입구(개략): 바닥 화살표(밖 → 안) · 문틀 기둥 · 안쪽으로 열린 문짝 */
function entryParts(entries: readonly PlanEntry[], h: number) {
  const arrows: BufferGeometry[] = [], parts: (BufferGeometry | null)[] = [];
  const FR = C(DETAIL.doorFrame), LF = C(DETAIL.doorLeaf);
  for (const e of entries) {
    const main = e.kind === "main";
    const back = main ? 1.6 : 0.9, fwd = main ? 3.0 : 2.4;
    const o: Point = [e.at[0] - e.dir[0] * back, e.at[1] - e.dir[1] * back];
    arrows.push(capGeo(arrowPoly(o, e.dir, back + fwd), 0.075));
    const ed: Point = [(e.b[0] - e.a[0]) / e.width, (e.b[1] - e.a[1]) / e.width];
    const ins = main ? 0.11 : 0, thick = main ? 0.28 : 0.18;
    for (const q of [e.a, e.b]) {
      parts.push(segBox([q[0] - ed[0] * 0.06, q[1] - ed[1] * 0.06], [q[0] + ed[0] * 0.06, q[1] + ed[1] * 0.06], 0, h, thick, [e.dir[0] * ins, e.dir[1] * ins], FR));
    }
    const lw = e.leaves === 2 ? e.width / 2 : e.width;
    const hinges: [Point, number][] = e.leaves === 2 ? [[e.a, 1], [e.b, -1]] : [[e.a, 1]];
    for (const [q, sg] of hinges) {
      const hp: Point = [q[0] + e.dir[0] * ins + ed[0] * 0.06 * sg, q[1] + e.dir[1] * ins + ed[1] * 0.06 * sg];
      const ang = 1.15, c0: Point = [ed[0] * sg, ed[1] * sg];
      const dd: Point = [c0[0] * Math.cos(ang) + e.dir[0] * Math.sin(ang), c0[1] * Math.cos(ang) + e.dir[1] * Math.sin(ang)];
      parts.push(segBox(hp, [hp[0] + dd[0] * (lw - 0.06), hp[1] + dd[1] * (lw - 0.06)], 0, Math.min(h, 2.1), 0.05, [0, 0], LF));
    }
  }
  return { arrows, parts };
}

export interface InsideInput {
  /** 반시계 외곽선 */
  ring: readonly Point[];
  pieces: readonly PlanPiece[];
  core: readonly Point[] | null;
  entries: readonly PlanEntry[];
  /** planLayout 축 — 계단 디딤판 방향 */
  angle: number; frontTop: boolean;
  /** 전면 변(도로를 알 때만) */
  front: readonly [Point, Point] | null;
  floorH: number;
  /** 내부 3D(잘라 보기)면 외벽을 이 높이에서 자른다 · 층 분리면 null */
  cut: number | null;
  /** 잘라 보기 외벽의 창 자리 · 1층 상가 전면 변 */
  spans: readonly WindowSpan[];
  storeEdge: number | null;
  /** 지하 — 창이 없다 */
  below: boolean;
  /** 상가정보 「영업 기록」 호실 조각 — 바닥을 영업 확인 색으로 */
  storeUnits: readonly PlanPiece[];
}

/**
 * 층 안(개략 — 실측 아님): 임대 공간 바닥(빗금) · 공용 블록 바닥 · 계단 디딤판 · 승강기 · 칸막이(문 자리 비움) · 출입구 ·
 * 전면 띠 · (잘라 보기면) 창턱 아래 막힌 벽 + 창 · 바닥판. 칸 넓이 · 자리는 `planLayout`(2D 배치도와 같은 칸)이다.
 */
export function insideParts(o: InsideInput) {
  const c = Math.cos(o.angle), s = Math.sin(o.angle);
  const toAxis = ([x, y]: Point): Point => [x * c + y * s, -x * s + y * c];
  const fromAxis = ([x, y]: Point): Point => [x * c - y * s, x * s + y * c];
  const interior = o.cut != null;
  const part = interior ? (o.cut as number) : 1.3;
  const solid: (BufferGeometry | null)[] = [];
  const glass: (BufferGeometry | null)[] = [];

  const hatch = capGeo(o.ring, interior ? 0.005 : 0.004);
  const uv = hatch.attributes.uv, pos = hatch.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * 0.35, pos.getZ(i) * 0.35);

  const coreFloor = o.core && o.core.length >= 3 ? capGeo(o.core, 0.02) : null;
  const stores = merged(o.storeUnits.map((p) => capGeo(p.poly, 0.012, C(colors.vacancyState.occupied))));

  // 계단 — 공용 블록 뒤에서 앞으로 10단(디딤판 높이 0.17m)
  const step = C(DETAIL.step), stepTop = C(DETAIL.stepTop);
  for (const st of o.pieces.filter((p) => p.kind === "stair")) {
    const ax = st.poly.map(toAxis), bb = boundsOf(ax), n = 10, run = bb.h / n;
    for (let k = 0; k < n; k++) {
      const v0 = o.frontTop ? bb.minY + k * run : bb.maxY - (k + 1) * run;
      const slab: Point[] = [[bb.minX - 0.01, v0], [bb.maxX + 0.01, v0], [bb.maxX + 0.01, v0 + run], [bb.minX - 0.01, v0 + run]];
      const cutP = clipConvexLocal(ax, slab);
      if (cutP.length < 3) continue;
      const rr = cutP.map(fromAxis), hk = 0.17 * (k + 1);
      solid.push(prism(rr, 0.02, hk, step), capGeo(rr, hk, stepTop));
    }
  }
  // 승강기
  const evH = interior ? (o.cut as number) + 0.9 : o.floorH - 0.38;
  const evList: BufferGeometry[] = [];
  for (const e of o.pieces.filter((p) => p.kind === "ev")) {
    const g = prism(e.poly, 0.02, evH); g.deleteAttribute("color");
    evList.push(g, capGeo(e.poly, evH));
  }
  // 칸막이 — 공용 블록 오른쪽 · 앞면(출입문 자리 비움) · 계단 옆. 외곽선 안쪽 구간만.
  const pc = C(DETAIL.partition);
  const segs: [Point, Point][] = [];
  if (o.core && o.core.length >= 3) {
    const cb = boundsOf(o.core.map(toAxis));
    const fy = o.frontTop ? cb.maxY : cb.minY;
    segs.push([[cb.maxX, cb.minY], [cb.maxX, cb.maxY]]);
    const door = o.entries.find((e) => e.kind === "unit");
    if (door) {
      const da = toAxis(door.a)[0], db = toAxis(door.b)[0];
      segs.push([[cb.minX, fy], [Math.min(da, db), fy]], [[Math.max(da, db), fy], [cb.maxX, fy]]);
    } else segs.push([[cb.minX, fy], [cb.maxX, fy]]);
    const stair = o.pieces.filter((p) => p.kind === "stair");
    if (stair.length) {
      const sb = boundsOf(stair.flatMap((p) => p.poly.map(toAxis)));
      if (sb.maxX < cb.maxX - 0.1) segs.push([[sb.maxX, sb.minY], [sb.maxX, sb.maxY]]);
    }
  }
  // 호실(집합건물) 칸막이 — 외곽선 위가 아닌 칸 경계만
  for (const u of o.pieces.filter((p) => p.kind === "unit")) {
    u.poly.forEach((p, i) => {
      const q = u.poly[(i + 1) % u.poly.length];
      const m = lerp(p, q, 0.5);
      if (Math.abs(ringEdgeDist(o.ring, m)) < 0.06) return;
      segs.push([toAxis(p), toAxis(q)]);
    });
  }
  const seen = new Set<string>();
  for (const [a, b] of segs) {
    const key = [a, b].map((p) => p.map((v) => v.toFixed(2)).join(",")).sort().join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    for (const [p, q] of clipSegment(o.ring, fromAxis(a), fromAxis(b))) solid.push(segBox(p, q, 0, part, 0.12, [0, 0], pc));
  }
  const ent = entryParts(o.entries, part);
  solid.push(...ent.parts);

  // 전면 띠 — 층 분리는 안쪽, 잘라 보기는 바깥(보도 쪽)
  let front: BufferGeometry | null = null;
  if (o.front) {
    const [fa, fb] = o.front;
    // frontEdge 는 원래 외곽선 방향 — 바깥 법선을 도로 쪽으로 맞춘다
    const dx = fb[0] - fa[0], dy = fb[1] - fa[1], L = Math.hypot(dx, dy) || 1;
    const nx = dy / L, ny = -dx / L;
    const sign = pointInRing(o.ring, [(fa[0] + fb[0]) / 2 + nx * 0.5, (fa[1] + fb[1]) / 2 + ny * 0.5]) ? -1 : 1;
    const off = interior ? 0.35 : -0.3;
    front = segBox(fa, fb, 0, interior ? 0.06 : 0.05, interior ? 0.45 : 0.35, [nx * sign * off, ny * sign * off]);
  }

  // 잘라 보기 외벽 — 창턱 아래는 막고, 창턱 ~ 잘린 높이는 창과 벽을 번갈아. 주 출입구 자리는 비운다.
  let slab: BufferGeometry | null = null;
  if (interior) {
    const cut = o.cut as number, wc = C(DETAIL.cutWall);
    const main = o.entries.find((e) => e.kind === "main");
    o.ring.forEach((a, i) => {
      const b = o.ring[(i + 1) % o.ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-3) return;
      const tOf = (p: Point) => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len);
      let ws: { t0: number; t1: number; open?: boolean; store?: boolean }[] = [];
      if (!o.below) {
        if (i === o.storeEdge) ws.push({ t0: 0.04, t1: 0.96, store: true });
        else ws = o.spans.filter((w) => w.edge === i).map((w) => ({ t0: tOf(w.a), t1: tOf(w.b) }));
      }
      if (main && ringEdgeDist([a, b], main.at, true) < 0.05) {
        const m0 = Math.min(tOf(main.a), tOf(main.b)), m1 = Math.max(tOf(main.a), tOf(main.b));
        const out: typeof ws = [];
        for (const w of ws) {
          if (w.t1 <= m0 || w.t0 >= m1) out.push(w);
          else { if (w.t0 < m0) out.push({ ...w, t1: m0 }); if (w.t1 > m1) out.push({ ...w, t0: m1 }); }
        }
        out.push({ t0: m0, t1: m1, open: true });
        ws = out;
      }
      ws.sort((x, y) => x.t0 - y.t0);
      const sill = ws.some((w) => w.store) ? 0.08 : ws.length ? 0.9 : cut;
      solid.push(edgeBox(a, b, 0, sill, 0.22, -0.11, wc));
      let t = 0;
      for (const w of ws) {
        solid.push(edgeBox(lerp(a, b, t), lerp(a, b, w.t0), sill, cut, 0.22, -0.11, wc));
        if (!w.open) glass.push(edgeBox(lerp(a, b, w.t0), lerp(a, b, w.t1), sill, cut, 0.05, -0.11));
        t = w.t1;
      }
      if (ws.length) solid.push(edgeBox(lerp(a, b, t), b, sill, cut, 0.22, -0.11, wc));
    });
    slab = prism(o.ring, -0.3, 0); slab.deleteAttribute("color");
  }
  return {
    hatch, coreFloor, stores, front, slab,
    solid: merged(solid), ev: merged(evList), arrows: merged(ent.arrows), glass: merged(glass),
  };
}

/** 볼록 다각형(사각형)으로 자르기 — twinGeometry.clipToConvex 와 같다(의존을 줄이려고 축 좌표용으로 둔다) */
function clipConvexLocal(subject: readonly Point[], clip: readonly Point[]): Point[] {
  let out: Point[] = [...subject];
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length];
    const side = (p: Point) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const src = out;
    out = [];
    src.forEach((p, k) => {
      const q = src[(k + 1) % src.length], dp = side(p), dq = side(q);
      if (dp >= -1e-9) { out.push(p); if (dq < -1e-9) out.push(lerp(p, q, dp / (dp - dq))); } else if (dq >= -1e-9) out.push(lerp(p, q, dp / (dp - dq)));
    });
  }
  return out;
}

/** 점에서 외곽선 변까지 가장 가까운 거리(부호 없음). `open` 이면 닫지 않은 선(변 하나) */
function ringEdgeDist(ring: readonly Point[], p: Point, open = false): number {
  let d = Infinity;
  const n = open ? ring.length - 1 : ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L));
    d = Math.min(d, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t));
  }
  return d;
}
