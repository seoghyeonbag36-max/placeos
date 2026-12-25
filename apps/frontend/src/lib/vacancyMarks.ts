/**
 * 빈 층이 **어디에 · 어디까지** 있는가 — Platform 의 지도와 3D 가 같은 값으로 표시한다(2026-12-24 사용자 요청).
 *
 *   자리   빈 층이 있는 건물의 외곽선. 지도는 면을, 3D 는 벽 띠와 지붕을 칠한다.
 *          건물 모양 자료가 없으면 점으로 찍는다(`isDot` · 2026-12-25 사용자 요청) — 그래야 목록의 빈 층이 하나도 빠지지 않는다.
 *   숫자   그 둘레의 빈 층 수. 가까운 건물끼리 묶는다. 다가가면 3D 는 건물마다 층을 적고, 지도는 적지 않는다(2026-12-25 사용자 요청).
 *   층     확정 층과 추정 층을 나눠 적는다(`floorWords` · 2026-12-25 사용자 요청) — 섞인 건물이 셋 중 하나라, 한데 적으면 추정이 확정처럼 읽힌다.
 *
 * 화면을 모르는 순수 함수만 둔다. 출처는 층 공실 목록(`loadVacant`) 하나다 — 층을 모르는 「공실 의심」 건물은 여기 없다(Page 지도에만 있다).
 * 좌표는 3D 와 같은 미터(동 · 북)다. 지도는 북을 뒤집어 쓴다(components/plan).
 */
import { dec, type SceneDistrict, type SceneFloor } from "@/lib/sceneGeo";

type XY = [number, number];
export interface VacancyMark {
  /** 건물 id */
  id: string;
  /** 그림 자료에서의 자리. 건물 모양 자료가 없으면 −1 이고 `ring` 이 빈다 — 점으로 찍는다(`isDot`) */
  k: number;
  /** 건물 한가운데(m) */
  x: number; y: number;
  ring: XY[];
  /** 빈 층 — 아래에서 위로 */
  levels: number[];
  /** 그 가운데 추정인 층. 나머지는 확정이다 */
  guess: number[];
  /** 한 층이라도 확정인가. 아니면 모두 추정이다 */
  sure: boolean;
}
export interface VacancyGroup { x: number; y: number; marks: VacancyMark[]; floors: number; sure: boolean }

/** 건물 모양 자료가 없어 점으로 찍는 건물인가 */
export const isDot = (m: Pick<VacancyMark, "k">): boolean => m.k < 0;
/** 점의 크기 — 반지름(px) = `base` + 배율(px/m) × `grow`, `min` ~ `max`. 멀리서도 보이고, 다가가도 건물처럼 커지지 않는다. 3D 셰이더(scene/marks)도 이 값을 읽는다 */
export const DOT = { base: 3.4, grow: 1.9, min: 4, max: 8 } as const;
export const dotRadius = (scale: number): number => Math.max(DOT.min, Math.min(DOT.max, DOT.base + scale * DOT.grow));

const marksOf = new WeakMap<SceneDistrict, VacancyMark[]>();
export function vacancyMarks(scene: SceneDistrict): VacancyMark[] {
  let out = marksOf.get(scene);
  if (!out) {
    const read = (floors: readonly SceneFloor[]) => {
      const up = [...floors].sort((a, b) => a.lv - b.lv);
      return { levels: up.map((f) => f.lv), guess: up.filter((f) => f.st !== 0).map((f) => f.lv), sure: up.some((f) => f.st === 0) };
    };
    out = scene.vac.map(({ k, floors }): VacancyMark => {
      const ring = dec(scene.file.B[k][0]), [x, y] = middle(ring);
      return { id: scene.file.ids[k], k, x, y, ring, ...read(floors) };
    });
    // 점은 뒤에 둔다 — 지도가 이 차례로 그려, 이웃 건물 위에 겹쳐도 점이 보인다
    out.push(...scene.dots.map(({ id, x, y, floors }): VacancyMark => ({ id, k: -1, x, y, ring: [], ...read(floors) })));
    marksOf.set(scene, out);
  }
  return out;
}

/** 넓이로 잰 한가운데 — 점이 몰린 모서리로 쏠리지 않는다 */
function middle(ring: readonly XY[]): XY {
  let a = 0, x = 0, y = 0;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], c = p[0] * q[1] - q[0] * p[1];
    a += c; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c;
  });
  if (Math.abs(a) > 1e-6) return [x / (3 * a), y / (3 * a)];
  return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
}

/**
 * 가까운 건물끼리 묶는다 — 묶음의 한가운데끼리 `reach`(m) 이상 떨어진다. 빈 층이 몰린 곳부터 자리를 잡고,
 * 나머지는 가장 가까운 묶음에 든다. 같은 자료 · 같은 `reach` 면 늘 같은 묶음이다(돌리거나 끌어도 숫자가 바뀌지 않게).
 */
export function groupMarks(marks: readonly VacancyMark[], reach: number): VacancyGroup[] {
  const near = (m: VacancyMark) => marks.reduce((s, q) => s + (Math.hypot(q.x - m.x, q.y - m.y) < reach / 2 ? q.levels.length : 0), 0);
  const order = marks.map((m) => ({ m, w: near(m) })).sort((a, b) => b.w - a.w || a.m.k - b.m.k);
  let seeds: { x: number; y: number }[] = [];
  for (const { m } of order) if (seeds.every((s) => Math.hypot(s.x - m.x, s.y - m.y) >= reach)) seeds.push(m);
  let groups: VacancyGroup[] = [];
  for (let turn = 0; turn < 3; turn++) {
    const held = seeds.map(() => [] as VacancyMark[]);
    for (const m of marks) {
      let best = 0, d = Infinity;
      seeds.forEach((s, i) => { const e = Math.hypot(s.x - m.x, s.y - m.y); if (e < d) { d = e; best = i; } });
      held[best].push(m);
    }
    groups = join(held.filter((h) => h.length).map(gather), reach);
    seeds = groups;
  }
  return groups;
}
function gather(marks: VacancyMark[]): VacancyGroup {
  const floors = marks.reduce((s, m) => s + m.levels.length, 0), at = (of: (m: VacancyMark) => number) => marks.reduce((s, m) => s + of(m) * m.levels.length, 0) / floors;
  return { x: at((m) => m.x), y: at((m) => m.y), marks, floors, sure: marks.some((m) => m.sure) };
}
/** 옮겨 앉다가 너무 붙은 묶음은 합친다 */
function join(groups: VacancyGroup[], reach: number): VacancyGroup[] {
  const out: VacancyGroup[] = [];
  for (const g of [...groups].sort((a, b) => b.floors - a.floors)) {
    const i = out.findIndex((o) => Math.hypot(o.x - g.x, o.y - g.y) < reach * 0.8);
    if (i < 0) out.push(g); else out[i] = gather([...out[i].marks, ...g.marks]);
  }
  return out;
}

/** 빈 층을 짧게 — 「1·2층」, 셋부터 이어지면 「1~4층」, 띄엄띄엄 넷이 넘으면 「5개 층」. 지하가 섞이면 「B1·1층」, 지하뿐이면 「지하 1층」 */
export function levelsText(levels: readonly number[]): string {
  const sorted = [...new Set(levels)].sort((a, b) => a - b), name = (lv: number) => (lv < 0 ? `B${-lv}` : `${lv}`);
  if (sorted.length === 1 && sorted[0] < 0) return `지하 ${-sorted[0]}층`;
  const runs: number[][] = [];
  for (const lv of sorted) {
    const last = runs[runs.length - 1];
    if (last && lv - last[last.length - 1] === 1) last.push(lv); else runs.push([lv]);
  }
  if (runs.length > 3) return `${sorted.length}개 층`;
  return `${runs.map((r) => (r.length > 2 ? `${name(r[0])}~${name(r[r.length - 1])}` : r.map(name).join("·"))).join("·")}층`;
}

/** 건물 한 채에 적는 층 — 확정은 「3·9층」, 추정은 「1·2층 추정」. 없는 쪽은 빈 글이다. 말투는 Page 의 건물 목록과 같다 */
export function floorWords({ levels, guess }: Pick<VacancyMark, "levels" | "guess">): { text: string; guess: string } {
  const sure = levels.filter((lv) => !guess.includes(lv));
  return { text: sure.length ? levelsText(sure) : "", guess: guess.length ? `${levelsText(guess)} 추정` : "" };
}
