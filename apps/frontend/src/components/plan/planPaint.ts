/**
 * 그림 지도 — 상권 그림 자료(`lib/sceneGeo`)를 위에서 본 지도로 그린다(2026-12-24 사용자 요청 「지도 화면도 이정도 퀄리티로」).
 *
 * 3D 도시 모형과 **같은 파일**을 읽는다 — 길 폭 · 건물 외곽 · 횡단보도 자리가 두 화면에서 같다. 네이버 지도 위에는 `planLayer` 가,
 * 네이버 지도를 못 띄운 Proposal 에는 `PlanStill` 이 이 함수로 그린다. React 도 three 도 네이버 SDK 도 모른다(캔버스만 안다).
 *
 * 색의 뜻(→ 「지도 읽는 법」 PlanTools)
 *   흰 면 = 조사한 상가 건물 · 베이지 = 그 밖의 건물 · 파란 변 = 길 쪽 벽 · 빨간 변 = 옆 건물과 붙은 벽 · 노란 점 = 횡단보도.
 *   ⚠ 빈 곳은 여기서 칠하지 않는다. 연두(공실)는 목록의 검색 · 조건을 따라야 해서 각 화면이 이 위에 그린다(MapShell).
 *
 * 좌표: 자료의 북(+)을 아래(+)로 뒤집어 화면과 같은 방향으로 쓴다. 단위는 미터다.
 */
import { pointInRing } from "@/lib/twinGeometry";
import { ROAD_CLASSES, SCENE_FONT, dec, type PackedArea, type PackedLine, type SceneFile } from "@/lib/sceneGeo";

export const PLAN_COLOR = {
  outside: "#cdd3db", road: "#6c737c", land: "#ebe8e2", walk: "#e1ddd5", alley: "#a9adb3",
  park: "#b9cfa5", wood: "#9db28a", pitch: "#c9b28c", water: "#a5c8dc",
  other: "#d8d2c6", flat: "#c9c3b7", otherLine: "#bdb6a8",
  shop: "#ffffff", wall: "#c9ccd1", joined: "#d23c3c", street: "#2f62d9", crossing: "#f5c518",
  /** 네이버 지도 위에 얹을 때의 상가 테두리 — 네이버의 옅은 건물 선보다 한 단계 짙다 */
  shopLine: "#8b95a3",
  /** Platform 에서 물린 건물 — 땅보다 조금 밝은 면과 옅은 선. 네이버 지도의 건물이 땅에서 뜨는 만큼만 뜬다 */
  softShop: "#f8f5f0", softOther: "#f1ede5", softLine: "#d9d3c8",
} as const;

type XY = [number, number];
interface Road { name: string; cls: number; /** 보도를 뺀 차도 폭(m) */ w: number; p: XY[] }
interface Crossing { x: number; y: number; /** 길이 가는 방향(라디안) */ a: number; /** 건너는 길이의 반(m) */ half: number }
export interface PlanModel {
  /** 둥근 그림 범위와 그 네모 [왼쪽, 위, 오른쪽, 아래] */
  edge: Path2D; box: [number, number, number, number];
  land: Path2D; areas: [Path2D, string][];
  others: Path2D; flats: Path2D; shops: Path2D;
  /** 상가 건물의 변 — 보통 · 옆 건물에 붙음 · 길 쪽 */
  wall: Path2D; joined: Path2D; street: Path2D;
  roads: Road[]; crossings: Crossing[];
  lanes: { yellow: Path2D; yellowDash: Path2D; white: Path2D; whiteDash: Path2D };
  /** 그림 범위 안인가(미터) */
  within: (x: number, y: number) => boolean;
  /** 확대마다 한 번 정하는 길 이름 자리 */
  names: Map<string, RoadName[]>;
}
interface RoadName { text: string; x: number; y: number; turn: number; size: number; inside: boolean; /** 글자가 덮는 자리(원점에서의 px) */ spots: { x: number; y: number }[] }

const flip = (line: PackedLine): XY[] => dec(line).map(([x, y]) => [x, -y]);
function ring(to: Path2D, line: PackedLine): void {
  flip(line).forEach(([x, y], i) => (i ? to.lineTo(x, y) : to.moveTo(x, y)));
  to.closePath();
}
const areaPath = (areas: readonly PackedArea[]): Path2D => {
  const path = new Path2D();
  for (const area of areas) for (const line of area) ring(path, line);
  return path;
};

const shopPaths = new WeakMap<SceneFile, Path2D>();
/** 조사한 상가 건물의 외곽선 — 네이버 지도가 바탕일 때는 그림 전체를 짓지 않고 이것만 쓴다 */
function shopPath(file: SceneFile): Path2D {
  let path = shopPaths.get(file);
  if (!path) {
    path = new Path2D();
    for (const [line] of file.B) ring(path, line);
    shopPaths.set(file, path);
  }
  return path;
}

const models = new WeakMap<SceneFile, PlanModel>();
export function planModel(file: SceneFile): PlanModel {
  let m = models.get(file);
  if (!m) models.set(file, (m = build(file)));
  return m;
}

function build(file: SceneFile): PlanModel {
  const edge = new Path2D(), box: PlanModel["box"] = [Infinity, Infinity, -Infinity, -Infinity], outline = file.edge.map(flip);
  for (const line of file.edge) ring(edge, line);
  for (const line of outline) {
    for (const [x, y] of line) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
  }
  const others = new Path2D(), flats = new Path2D(), shops = shopPath(file);
  for (const [line, h] of file.X) ring(h ? others : flats, line);
  const sides = { "0": new Path2D(), "1": new Path2D(), "2": new Path2D() } as Record<string, Path2D>;
  for (const [line, , walls] of file.B) {
    const p = flip(line);
    p.forEach((a, i) => { const b = p[(i + 1) % p.length], side = sides[walls[i]] ?? sides["1"]; side.moveTo(...a); side.lineTo(...b); });
  }
  const roads = file.rd.map(([name, cls, w, walk, , line]): Road => ({ name: file.names[name] ?? "", cls, w: (w - 2 * walk) / 10, p: flip(line) }));
  return {
    edge, box, within: (x, y) => outline.some((line) => pointInRing(line, [x, y])), land: areaPath(file.P),
    areas: [[areaPath(file.park), PLAN_COLOR.park], [areaPath(file.wood), PLAN_COLOR.wood], [areaPath(file.pitch), PLAN_COLOR.pitch],
      [areaPath(file.water), PLAN_COLOR.water], [areaPath(file.W), PLAN_COLOR.walk], [areaPath(file.A), PLAN_COLOR.alley]],
    others, flats, shops, wall: sides["1"], joined: sides["0"], street: sides["2"], roads,
    crossings: file.cx.map(([x, y, deg, half]) => ({ x: x / 10, y: -y / 10, a: (-deg * Math.PI) / 180, half: half / 10 })),
    lanes: laneLines(file, roads), names: new Map(),
  };
}

/** 차선 — 가운데 노란 선 · 차로를 나누는 흰 점선. 3D 노면 표시(city.ts)와 같은 규칙이다 */
function laneLines(file: SceneFile, roads: readonly Road[]): PlanModel["lanes"] {
  const out = { yellow: new Path2D(), yellowDash: new Path2D(), white: new Path2D(), whiteDash: new Path2D() };
  /** 길을 따라 s0~s1 구간을 옆으로 off 만큼 비킨 선(자료 방향의 왼쪽이 +) */
  const along = (to: Path2D, p: readonly XY[], s0: number, s1: number, off: number) => {
    let s = 0, open = false;
    for (let i = 0; i + 1 < p.length; i++) {
      const [ax, ay] = p[i], dx = p[i + 1][0] - ax, dy = p[i + 1][1] - ay, L = Math.hypot(dx, dy);
      if (L < 1e-3) continue;
      const u0 = Math.max(s0, s) - s, u1 = Math.min(s1, s + L) - s, ox = (dy / L) * off, oy = (-dx / L) * off;
      if (u1 - u0 > 0.02) {
        const x = ax + (dx / L) * u0 + ox, y = ay + (dy / L) * u0 + oy;
        if (open) to.lineTo(x, y); else to.moveTo(x, y);
        to.lineTo(ax + (dx / L) * u1 + ox, ay + (dy / L) * u1 + oy);
        open = true;
      }
      s += L;
    }
  };
  for (const [i, from, to] of file.mk) {
    const { p, w } = roads[i], dir = file.rd[i][4], half = w / 2, s0 = from / 10, s1 = to / 10;
    if (!dir) {
      if (w >= 12) for (const off of [-0.2, 0.2]) along(out.yellow, p, s0, s1, off);
      else along(w < 7 ? out.yellowDash : out.yellow, p, s0, s1, 0);
      for (let k = 1, n = Math.floor(half / 3.1); k < n; k++) for (const side of [1, -1]) along(out.whiteDash, p, s0, s1, (side * k * half) / n);
    } else {
      for (let k = 1, n = Math.max(1, Math.round(w / 3.3)); k < n; k++) along(out.whiteDash, p, s0, s1, -half + (k * w) / n);
      if (dir < 3) along(out.yellow, p, s0, s1, (dir === 1 ? 1 : -1) * (half - 0.02));
    }
    if (w >= 7) for (const side of [1, -1]) {
      if ((dir === 1 && side > 0) || (dir === 2 && side < 0)) continue;
      along(file.rd[i][3] > 20 ? out.white : out.yellow, p, s0, s1, side * (half - 0.45));
    }
  }
  return out;
}

/** 캔버스에 놓을 자리 — 왼쪽 위 모서리의 미터 좌표(동 · 남)와 1m 의 화면 px. 네이버 지도는 가로와 세로 배율이 0.3% 쯤 다르다 */
export interface PlanView { x: number; y: number; kx: number; ky: number; w: number; h: number; dpr: number }

/** 이 배율(px/m)부터 길 이름을 적는다 */
const NAMED = 0.4;
/** 이 배율(px/m)부터 노란 점 대신 얼룩말 무늬와 차선을 그린다 — 네이버 지도 18 */
const CLOSE = 1.6;

/**
 * `over` 는 그림 위 · 길 이름 아래에 얹는 것(빈 층). `soft` 는 Platform — 건물을 네이버 지도처럼 옅게 칠하고 벽의 파랑 · 빨강을 뺀다
 * (2026-12-25 사용자 요청). 그대로면 정작 찾는 연두가 그 사이에 묻힌다. 횡단보도 점도 조금 물린다.
 */
export function paintPlan(g: CanvasRenderingContext2D, m: PlanModel, v: PlanView, over?: () => void, soft = false): void {
  const k = v.kx, line = (px: number) => px / k, edge = soft ? PLAN_COLOR.softLine : PLAN_COLOR.otherLine;
  const metres = () => g.setTransform(v.kx * v.dpr, 0, 0, v.ky * v.dpr, -v.x * v.kx * v.dpr, -v.y * v.ky * v.dpr);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, v.w * v.dpr, v.h * v.dpr);
  g.save();
  metres();
  g.fillStyle = PLAN_COLOR.road;
  g.fill(m.edge);
  g.clip(m.edge);
  const fill = (path: Path2D, color: string) => { g.fillStyle = color; g.fill(path, "evenodd"); };
  const stroke = (path: Path2D, color: string, px: number) => { g.strokeStyle = color; g.lineWidth = line(px); g.stroke(path); };
  g.lineJoin = "round";
  fill(m.land, PLAN_COLOR.land);
  for (const [path, color] of m.areas) fill(path, color);
  if (k >= CLOSE) paintMarks(g, m);
  g.lineCap = "round";
  // 건물끼리 닿은 자리가 비지 않게 nonzero 로 채운다(외곽선에는 구멍이 없다)
  const block = (path: Path2D, color: string) => { g.fillStyle = color; g.fill(path); };
  block(m.others, soft ? PLAN_COLOR.softOther : PLAN_COLOR.other);
  block(m.flats, soft ? PLAN_COLOR.softOther : PLAN_COLOR.flat);
  if (k > 0.4) { stroke(m.others, edge, 0.8); stroke(m.flats, edge, 0.8); }
  block(m.shops, soft ? PLAN_COLOR.softShop : PLAN_COLOR.shop);
  if (soft) stroke(m.shops, edge, Math.min(1, 0.45 + k * 0.65));
  else {
    const wide = Math.max(0.9, Math.min(3.2, 1.05 + k * 0.62));
    stroke(m.wall, PLAN_COLOR.wall, Math.min(1.2, wide));
    stroke(m.joined, PLAN_COLOR.joined, wide * 0.85);
    stroke(m.street, PLAN_COLOR.street, wide);
  }
  if (k < CLOSE) {
    const r = line(Math.max(1.3, 1.5 + k * 1.3) * (soft ? 0.8 : 1));
    g.globalAlpha = soft ? 0.7 : 1;
    g.fillStyle = PLAN_COLOR.crossing;
    g.beginPath();
    for (const c of m.crossings) { g.moveTo(c.x + r, c.y); g.arc(c.x, c.y, r, 0, Math.PI * 2); }
    g.fill();
  }
  g.restore();
  over?.();
  paintNames(g, m, v);
}

/** 네이버 지도 위에 얹는 조사한 상가 — 흰 면과 가는 테두리만(2026-12-25). 파란 · 빨간 변은 네이버의 도로 · 가게 색과 섞여 뜻이 읽히지 않아 넣지 않는다 */
export function paintShops(g: CanvasRenderingContext2D, file: SceneFile, v: PlanView): void {
  const path = shopPath(file);
  g.save();
  g.setTransform(v.kx * v.dpr, 0, 0, v.ky * v.dpr, -v.x * v.kx * v.dpr, -v.y * v.ky * v.dpr);
  g.fillStyle = PLAN_COLOR.shop;
  g.fill(path);
  g.lineJoin = "round";
  g.strokeStyle = PLAN_COLOR.shopLine;
  g.lineWidth = Math.min(1, 0.45 + v.kx * 0.65) / v.kx;
  g.stroke(path);
  g.restore();
}

/** 길 이름이 덮는 자리 — 빈 층 숫자가 비켜 선다(원점에서의 px) */
export const nameSpots = (g: CanvasRenderingContext2D, m: PlanModel, kx: number, ky: number) => (kx < NAMED ? [] : roadNames(g, m, kx, ky).flatMap((n) => n.spots));

/** 가까이서만 — 차선과 횡단보도. 실제 폭(m)으로 그린다 */
function paintMarks(g: CanvasRenderingContext2D, m: PlanModel): void {
  g.lineCap = "butt";
  g.lineWidth = 0.16;
  g.strokeStyle = "#e3b43c";
  g.stroke(m.lanes.yellow);
  g.setLineDash([3, 3]);
  g.stroke(m.lanes.yellowDash);
  g.strokeStyle = "rgba(255,255,255,.72)";
  g.stroke(m.lanes.whiteDash);
  g.setLineDash([]);
  g.stroke(m.lanes.white);
  g.strokeStyle = "#f6f4ee";
  g.lineWidth = 0.46;
  g.beginPath();
  for (const c of m.crossings) {
    const dx = Math.cos(c.a), dy = Math.sin(c.a);
    for (let o = -c.half + 0.5; o < c.half - 0.3; o += 0.95) {
      const x = c.x - dy * o, y = c.y + dx * o;
      g.moveTo(x - dx * 1.9, y - dy * 1.9);
      g.lineTo(x + dx * 1.9, y + dy * 1.9);
    }
  }
  g.stroke();
}

const PEDESTRIAN = ROAD_CLASSES.indexOf("pedestrian"), SERVICE = ROAD_CLASSES.indexOf("service"), MINOR = ROAD_CLASSES.indexOf("minor");
/** 길에서 꺾임이 15° 안쪽인 가장 긴 토막 — 그 위에 이름을 눕힌다 */
function straightRun(p: readonly XY[], kx: number, ky: number): { a: XY; b: XY; len: number } | null {
  let best: { a: XY; b: XY; len: number } | null = null;
  for (let i = 0; i + 1 < p.length; i++) {
    const first = Math.atan2((p[i + 1][1] - p[i][1]) * ky, (p[i + 1][0] - p[i][0]) * kx);
    let j = i + 1;
    for (; j + 1 < p.length; j++) {
      const turn = Math.atan2((p[j + 1][1] - p[j][1]) * ky, (p[j + 1][0] - p[j][0]) * kx) - first;
      if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 0.13) break;
    }
    const len = Math.hypot((p[j][0] - p[i][0]) * kx, (p[j][1] - p[i][1]) * ky);
    if (!best || len > best.len) best = { a: p[i], b: p[j], len };
  }
  return best;
}

/** 길 이름 자리 — 화면이 아니라 상권 전체에서 정한다. 끌어서 옮겨도 이름이 뛰지 않는다 */
function roadNames(g: CanvasRenderingContext2D, m: PlanModel, kx: number, ky: number): RoadName[] {
  const key = kx.toFixed(3), had = m.names.get(key);
  if (had) return had;
  const out: RoadName[] = [], dots: { x: number; y: number; text: string }[] = [];
  const order = m.roads.filter((r) => r.name && (kx >= 0.9 || r.cls < MINOR) && (kx >= 1.9 || (r.cls !== SERVICE && r.cls !== PEDESTRIAN)))
    .map((r) => ({ r, run: straightRun(r.p, kx, ky) })).filter((q) => q.run)
    .sort((a, b) => a.r.cls - b.r.cls || b.run!.len - a.run!.len);
  for (const { r, run } of order) {
    const wide = r.w * kx, inside = wide >= 15 && r.cls < SERVICE, size = inside ? Math.min(14, Math.max(11.5, wide * 0.5)) : 11.5;
    g.font = `${inside ? 600 : 500} ${size}px ${SCENE_FONT}`;
    const long = g.measureText(r.name).width, { a, b, len } = run!;
    if (len < long + 12) continue;
    let turn = Math.atan2((b[1] - a[1]) * ky, (b[0] - a[0]) * kx);
    if (turn > Math.PI / 2) turn -= Math.PI; else if (turn <= -Math.PI / 2) turn += Math.PI;
    const n = Math.max(1, Math.floor(len / 460));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = (a[0] + (b[0] - a[0]) * t) * kx, y = (a[1] + (b[1] - a[1]) * t) * ky;
      const spots: { x: number; y: number }[] = [];
      for (let s = -long / 2; s <= long / 2 + 1; s += Math.max(9, long / 8)) spots.push({ x: x + Math.cos(turn) * s, y: y + Math.sin(turn) * s });
      if (!spots.every((s) => m.within(s.x / kx, s.y / ky))) continue;     // 그림 밖으로 나간 길에는 적지 않는다
      if (dots.some((d) => (d.text === r.name && Math.hypot(d.x - x, d.y - y) < 300) || spots.some((s) => Math.hypot(d.x - s.x, d.y - s.y) < 17))) continue;
      for (const s of spots) dots.push({ ...s, text: r.name });
      out.push({ text: r.name, x: x / kx, y: y / ky, turn, size, inside, spots });
    }
  }
  if (m.names.size > 8) m.names.clear();
  m.names.set(key, out);
  return out;
}

function paintNames(g: CanvasRenderingContext2D, m: PlanModel, v: PlanView): void {
  if (v.kx < NAMED) return;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  for (const n of roadNames(g, m, v.kx, v.ky)) {
    const x = (n.x - v.x) * v.kx, y = (n.y - v.y) * v.ky;
    if (x < -90 || y < -90 || x > v.w + 90 || y > v.h + 90) continue;
    g.setTransform(v.dpr, 0, 0, v.dpr, x * v.dpr, y * v.dpr);
    g.rotate(n.turn);
    g.font = `${n.inside ? 600 : 500} ${n.size}px ${SCENE_FONT}`;
    if (n.inside) g.fillStyle = "#f7f6f2";
    else { g.strokeStyle = "rgba(240,237,231,.92)"; g.lineWidth = 3.4; g.strokeText(n.text, 0, 0.5); g.fillStyle = "#3d474f"; }
    g.fillText(n.text, 0, 0.5);
  }
}
