/**
 * 3D 장면 위 이름표 — 길 이름 · 빈 층 딱지 · 고른 건물 · 층 이름 · 실내 치수(2026-12-24).
 *
 * 카메라가 움직이는 동안 매 프레임 자리만 옮긴다(`placeLabels`). React 상태로 두면 돌릴 때마다 화면을 다시 그리게 된다.
 * 무대(StageScene)와 「3D 트윈으로 보기」 창이 같이 쓴다. 글자는 textContent 로만 넣는다 — 건물 이름은 대장에서 온 남의 글이다.
 */
import { settleRows } from "@/lib/labelRows";
import { isDot, vacancyMarks, type VacancyMark } from "@/lib/vacancyMarks";
import type { Engine } from "./engine";
import { headRadius, raiseFlags, vacancyFlags, type Flag } from "./flags";

type Point = readonly number[];
export type SceneLabel =
  | { kind: "road"; text: string; a: Point; b: Point }
  | { kind: "building"; title: string; sub: string; vacant: boolean }
  | { kind: "floor"; lv: number; text: string; vacant: boolean; chosen: boolean }
  | { kind: "size"; ends: (engine: Engine) => [Point, Point]; text: string }
  | Flag;

/** 길 이름 — 같은 이름은 넓고 긴 토막 하나에만 적는다 */
export function roadLabels(engine: Engine, count: number): SceneLabel[] {
  const seen = new Set<string>();
  return engine.city.roads
    .filter((r) => r.n && r.p.length > 1)
    .map((r) => ({ r, len: r.p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - r.p[i - 1][0], q[1] - r.p[i - 1][1]) : 0), 0) }))
    .sort((x, y) => y.r.w * y.len - x.r.w * x.len)
    .filter(({ r }) => !seen.has(r.n) && !!seen.add(r.n))
    .slice(0, count)
    .map(({ r, len }) => {
      let left = len / 2, i = 1;
      for (; i < r.p.length - 1; i++) {
        const d = Math.hypot(r.p[i][0] - r.p[i - 1][0], r.p[i][1] - r.p[i - 1][1]);
        if (left < d) break;
        left -= d;
      }
      return { kind: "road", text: r.n, a: r.p[i - 1], b: r.p[i] };
    });
}

/** 상권을 볼 때의 이름표 — 길 이름을 먼저 두고 빈 층 딱지가 비켜 선다. 배율이 한 단계 바뀌면(`flagStep`) 다시 만든다. `small` 은 휴대폰 */
export const cityLabels = (engine: Engine, small: boolean): SceneLabel[] => [
  ...roadLabels(engine, small ? 3 : 5),
  ...vacancyFlags(vacancyMarks(engine.district), engine.city.roof, engine.scale, engine.cur.el, small),
];

/** 고른 건물의 앞면 가로와 옆면 세로 — 바닥에서 1.5m 떨어진 치수선 */
export function sizeLabels(engine: Engine): SceneLabel[] {
  const hero = engine.hero;
  if (!hero) return [];
  const f = hero.front, t = [-f[1], f[0]];
  const along = hero.ring.map((p) => p[0] * t[0] + p[1] * t[1]), out = hero.ring.map((p) => p[0] * f[0] + p[1] * f[1]);
  const t0 = Math.min(...along), t1 = Math.max(...along), n0 = Math.min(...out), n1 = Math.max(...out);
  const at = (u: number, v: number): Point => [t[0] * u + f[0] * v, t[1] * u + f[1] * v];
  /** 카메라가 있는 쪽 옆면 */
  const near = (e: Engine) => {
    const a = (e.cur.az * Math.PI) / 180;
    return Math.sin(a) * t[0] + Math.cos(a) * t[1] > 0 ? t1 + 1.5 : t0 - 1.5;
  };
  return [
    { kind: "size", text: `${(t1 - t0).toFixed(1)}m`, ends: () => [at(t0, n1 + 1.5), at(t1, n1 + 1.5)] },
    { kind: "size", text: `${(n1 - n0).toFixed(1)}m`, ends: (e) => [at(near(e), n0), at(near(e), n1)] },
  ];
}

const el = (cls: string, ...kids: (Node | string)[]) => {
  const d = document.createElement("div");
  d.className = cls;
  d.append(...kids);
  return d;
};
const inline = (tag: "b" | "i" | "span", text: string) => {
  const s = document.createElement(tag);
  s.textContent = text;
  return s;
};

export function drawLabels(layer: HTMLElement, items: readonly SceneLabel[]): void {
  layer.replaceChildren(...items.map((it) => {
    if (it.kind === "road") return el("sl-road", it.text);
    if (it.kind === "size") return el("sl-size", inline("span", it.text));
    if (it.kind === "flag") return el(`sl-flag${it.near ? " is-near" : ""}${it.sure ? "" : " is-guess"}`, ...(it.text ? [inline("b", it.text)] : []), ...(it.guess ? [inline("i", it.guess)] : []));
    if (it.kind === "floor") return el(`sl-floor${it.vacant ? " is-vacant" : ""}${it.chosen ? " is-chosen" : ""}`, it.text);
    return el(`sl-building${it.vacant ? " is-vacant" : ""}`, inline("b", it.title), ...(it.sub ? [inline("span", it.sub)] : []));
  }));
}

/** 딱지의 크기는 한 번만 잰다 — 매 프레임 재면 화면을 거듭 다시 놓게 된다 */
const sizes = new WeakMap<HTMLElement, { w: number; h: number }>();
function sizeOf(node: HTMLElement): { w: number; h: number } {
  let s = sizes.get(node);
  if (!s) sizes.set(node, (s = { w: node.offsetWidth || 24, h: node.offsetHeight || 18 }));
  return s;
}

/** 그 자리(그림판에서 잰 px)에 서 있는 빈 층 딱지. `slack` 은 손가락으로 누를 때 넓혀 주는 폭 */
export function flagAt(layer: HTMLElement, items: readonly SceneLabel[], x: number, y: number, slack = 2): Flag | null {
  const box = layer.getBoundingClientRect(), nodes = layer.children as HTMLCollectionOf<HTMLElement>;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i], node = nodes[i];
    if (it.kind !== "flag" || !node || node.style.visibility === "hidden") continue;
    const r = node.getBoundingClientRect(), dx = x + box.left, dy = y + box.top;
    if (dx >= r.left - slack && dx <= r.right + slack && dy >= r.top - slack && dy <= r.bottom + slack) return it;
  }
  return null;
}

/** 그 자리에 선 점(건물 모양 자료가 없는 빈 건물). 앞 건물에 가려 비쳐 보이는 점도 찾는다 */
export function dotAt(engine: Engine, x: number, y: number, slack = 2): VacancyMark | null {
  let best: VacancyMark | null = null, least = headRadius(engine.scale) + slack;
  for (const m of vacancyMarks(engine.district)) {
    if (!isDot(m)) continue;
    const p = engine.project(m.x, m.y, engine.city.roof(m)), d = Math.hypot(p.x - x, p.y - y);
    if (p.ok && d <= least) { least = d; best = m; }
  }
  return best;
}

/** 층 이름 한 줄(px) — 글 20px(stage.css `.sl-floor`)에 사이 2px */
const FLOOR_ROW = 22;

/** `top` · `bottom` 은 위아래 단추 사이(px) — 건물 이름표는 `top` 아래에 머물고, `bottom` 에 걸리는 층 이름은 적지 않는다(고른 층 · 빈 층은 적는다) */
export function placeLabels(engine: Engine, layer: HTMLElement, items: readonly SceneLabel[], top = 0, bottom = Infinity): void {
  const nodes = layer.children as HTMLCollectionOf<HTMLElement>, { hero, mode, view } = engine;
  const roads: { x: number; y: number }[] = [], words: { x: number; y: number; w: number; h: number }[] = [], floors = floorSpots();
  items.forEach((it, i) => {
    const node = nodes[i];
    if (!node || it.kind === "flag") return;
    const move = transformOf(it);
    node.style.visibility = move ? "" : "hidden";
    if (move) Object.assign(node.style, move);
  });
  // 길 이름의 자리를 다 정한 뒤에 한꺼번에 세운다
  setFlags();

  /** 층을 벌렸을 때 층 이름의 자리 — 화면에서 왼쪽 모서리 옆. 층이 글보다 낮게 보이면 위아래로 벌리고, 모자라면 고른 층 · 빈 층부터 적는다 */
  function floorSpots(): Map<SceneLabel, { x: number; y: number }> {
    if (!hero || view !== "bld" || mode !== "apart" || engine.apart <= 0.6) return new Map();
    const seen = items.flatMap((it) => {
      const floor = it.kind === "floor" ? hero.floors.find((f) => f.lv === it.lv) : null;
      if (it.kind !== "floor" || !floor) return [];
      // 뒤로 물러난 모서리보다 앞에 보이는 모서리를 먼저 친다(아래로 1px 이면 왼쪽으로 0.6px)
      const y = floor.grp.position.y + Math.min(1.3, floor.h / 2);
      let best = { x: Infinity, y: 0, ok: false };
      for (const p of hero.ring) { const q = engine.project(p[0], p[1], y); if (q.x - q.y * 0.6 < best.x - best.y * 0.6) best = q; }
      const rank = it.chosen ? 3 : it.vacant ? 2 : 1;
      return best.ok && (rank > 1 || best.y + FLOOR_ROW / 2 <= bottom) ? [{ it, x: best.x, y: best.y, rank }] : [];
    });
    const rows = settleRows(seen, FLOOR_ROW);
    return new Map(seen.flatMap(({ it, x }, i) => { const y = rows[i]; return y === null ? [] : [[it, { x, y }] as const]; }));
  }

  function setFlags(): void {
    const all = items.flatMap((it, i) => (it.kind === "flag" && nodes[i] ? [{ it, node: nodes[i], p: lift(engine.project(...it.foot), it.up) }] : []));
    // 층을 적을 때는 앞에 선 건물부터 자리를 준다
    if (all[0]?.it.near) all.sort((a, b) => b.p.y - a.p.y);
    // 점은 작아서 딱지에 덮이면 사라진다 — 길 이름처럼 비켜 선다
    const r = headRadius(engine.scale) - 1, dots = view === "city" ? all.flatMap(({ it }) => it.marks.filter(isDot)).map((m) => engine.project(m.x, m.y, engine.city.roof(m))) : [];
    const poles = raiseFlags(all.map(({ node, p }) => (view === "city" && p.ok ? { x: p.x, y: p.y, ...sizeOf(node) } : null)),
      [...words, ...dots.filter((p) => p.ok).map((p) => ({ x: p.x - r, y: p.y - r, w: r * 2, h: r * 2 }))]);
    all.forEach(({ node, p }, i) => {
      node.style.visibility = poles[i] < 0 ? "hidden" : "";
      if (poles[i] < 0) return;
      node.style.transform = `translate(${p.x}px,${p.y - poles[i]}px) translate(-50%,-100%)`;
      node.style.setProperty("--pole", `${poles[i]}px`);
      // 깃대는 제 딱지보다 아래에 선 딱지만 지난다 — 아래에 선 것을 앞에 두면 글자가 갈리지 않는다
      node.style.zIndex = String(Math.max(0, Math.round(p.y - poles[i])));
    });
  }

  function lift<P extends { y: number }>(p: P, up: number): P { return up ? { ...p, y: p.y - up } : p; }

  function transformOf(it: SceneLabel): Partial<CSSStyleDeclaration> | null {
    if (it.kind === "road") {
      if (view !== "city") return null;
      const m = engine.project((it.a[0] + it.b[0]) / 2, (it.a[1] + it.b[1]) / 2, 1);
      // 멀리서 보면 길이 겹친다 — 먼저 적은(더 큰) 길 이름과 붙으면 적지 않는다
      if (!m.ok || roads.some((r) => Math.hypot(r.x - m.x, r.y - m.y) < 58)) return null;
      roads.push(m);
      const a = engine.project(it.a[0], it.a[1], 1), b = engine.project(it.b[0], it.b[1], 1);
      let turn = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      if (turn > 90) turn -= 180;
      if (turn < -90) turn += 180;
      // 글자가 덮는 자리 — 기울어 있어 글자 수만큼 작은 네모로 나눠 둔다
      for (let i = 0; i < it.text.length; i++) {
        const u = (i - (it.text.length - 1) / 2) * 12, r = (turn * Math.PI) / 180;
        words.push({ x: m.x + Math.cos(r) * u - 7, y: m.y + Math.sin(r) * u - 7, w: 14, h: 14 });
      }
      // 가운데를 길 위에 놓은 뒤에 돌린다 — 먼저 돌리면 기운 만큼 길에서 벗어난다(돌리는 축은 글자 한가운데다)
      return { transform: `translate(${m.x}px,${m.y}px) translate(-50%,-50%) rotate(${turn}deg)` };
    }
    if (!hero || view !== "bld") return null;
    if (it.kind === "building") {
      if (mode === "eye" || mode === "in") return null;
      const p = engine.project(hero.mid[0], hero.mid[1], mode === "apart" ? hero.floors.length * engine.step() + 2.5 : hero.H + 2.6);
      // 층을 벌리면 위가 좁은 화면(휴대폰)에서는 이름표가 위층을 덮는다 — 이름은 패널에 있으니 걷는다
      if (mode === "apart" && top - p.y > 24) return null;
      return p.ok || p.y < 0 ? { transform: `translate(${p.x}px,${Math.max(p.y, top)}px) translate(-50%,-100%)` } : null;
    }
    if (it.kind === "floor") {
      const p = floors.get(it);
      return p ? { transform: `translate(${p.x - 10}px,${p.y}px) translate(-100%,-50%)` } : null;
    }
    if (it.kind !== "size") return null;
    const y = mode === "in" ? hero.floors.find((f) => f.lv === engine.lv)?.y0 : undefined;
    if (y === undefined) return null;
    const [p, q] = it.ends(engine);
    let a = engine.project(p[0], p[1], y), b = engine.project(q[0], q[1], y);
    if (a.x > b.x) [a, b] = [b, a];
    return { width: `${Math.hypot(b.x - a.x, b.y - a.y)}px`, transform: `translate(${a.x}px,${a.y}px) rotate(${Math.atan2(b.y - a.y, b.x - a.x)}rad)` };
  }
}
