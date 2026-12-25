/**
 * 지도 위 빈 층 숫자의 자리(2026-12-24). 가까운 건물끼리 묶어 빈 층 수를 적고, 건물 하나하나가 보일 만큼 다가가면 적지 않는다.
 *
 * 다가갔을 때 건물마다 붙던 층 글자(「3층」 · 「1·2층 추정」)는 없앴다(2026-12-25 사용자 요청) — 그 자리에 가게 · 아파트 이름이 보인다.
 * 몇 층인지는 마우스를 올리면 뜨는 말풍선과, 누르면 열리는 Page 에 있다. 3D 의 딱지(components/scene/flags)는 그대로다.
 *
 * 숫자가 정작 빈 건물(연두)을 덮으면 어디인지 알 수 없다 — 둘레에서 연두 · 길 이름 · 다른 숫자를 가장 덜 가리는 자리를 고른다.
 * 점(건물 모양 자료가 없는 곳)은 작아서 조금만 덮여도 사라진다 — 그 위에는 아무것도 적지 않는다.
 * 화면이 아니라 상권 전체에서 정하므로 끌어도 숫자가 뛰지 않는다. 좌표는 그림 자료의 원점에서 잰 px(동 · 남)다.
 */
import { pointInRing } from "@/lib/twinGeometry";
import { dotRadius, groupMarks, isDot, type VacancyMark } from "@/lib/vacancyMarks";

/** 한 묶음의 빈 층 수 */
export interface Pin {
  x: number; y: number; w: number; h: number;
  text: string;
  /** 글자 크기(px) */
  size: number;
  /** 한 층이라도 확정인가. 아니면 모두 추정이다 */
  sure: boolean;
  marks: readonly VacancyMark[];
}
interface Box { x: number; y: number; w: number; h: number }

/** 이 배율(px/m)부터는 숫자를 적지 않는다 — 네이버 지도 17. 건물이 한 채씩 보인다 */
export const COUNTS_TO = 0.8;
/** 묶음 숫자 사이(px) */
const REACH = 62;
/** 글자 크기(px) — 빈 층이 많이 모인 곳일수록 크다 */
const countSize = (floors: number) => Math.min(16, 11.6 + Math.sqrt(floors) * 0.66);

const over = (a: Box, b: Box, gap = 0) => {
  const w = Math.min(a.x + a.w, b.x + b.w + gap) - Math.max(a.x, b.x - gap), h = Math.min(a.y + a.h, b.y + b.h + gap) - Math.max(a.y, b.y - gap);
  return w > 0 && h > 0 ? w * h : 0;
};
const spanOf = (m: VacancyMark, k: number): Box => {
  if (isDot(m)) { const r = dotRadius(k); return { x: m.x * k - r, y: -m.y * k - r, w: r * 2, h: r * 2 }; }
  const xs = m.ring.map((p) => p[0]), ys = m.ring.map((p) => p[1]), x = Math.min(...xs) * k, y = -Math.max(...ys) * k;
  return { x, y, w: Math.max(...xs) * k - x, h: -Math.min(...ys) * k - y };
};

/** `measure` 는 글자 폭(px), `names` 는 길 이름이 덮는 자리 */
export function layoutPins(marks: readonly VacancyMark[], k: number, measure: (text: string, size: number) => number, names: readonly { x: number; y: number }[] = []): Pin[] {
  if (k >= COUNTS_TO) return [];
  const spans = marks.map((m) => spanOf(m, k)), spanAt = new Map(marks.map((m, i) => [m, spans[i]]));
  const dots = spans.filter((_, i) => isDot(marks[i])), words = names.map((n) => ({ x: n.x - 8, y: n.y - 8, w: 16, h: 16 })), out: Pin[] = [];
  const free = (box: Box) => !out.some((p) => over(box, p, 3)) && !dots.some((r) => over(box, r, 1));
  const groups = groupMarks(marks, REACH / k).sort((a, b) => Number(b.sure) - Number(a.sure) || b.floors - a.floors);
  for (const { x, y, floors, sure, marks: held } of groups) {
    const text = String(floors), size = countSize(floors), h = Math.round(size + 9.5), w = Math.max(h + 3, measure(text, size) + size);
    const own = held.map((m) => spanAt.get(m)!), ground = own.reduce((s, r) => s + r.w * r.h, 0) || 1;
    let best: { box: Box; cost: number } | null = null;
    for (const [dx, dy] of around(w, h)) {
      const box = { x: x * k + dx, y: -y * k + dy, w, h };
      if (!free(box)) continue;
      const hides = spans.reduce((s, r) => s + over(box, r, 1), 0) / (w * h), covers = words.reduce((s, r) => s + over(box, r), 0) / (w * h);
      // 묶음에 든 건물이 얼마나 가려지는가 — 외딴 한 채면 숫자 하나에 통째로 묻힌다
      const buries = own.reduce((s, r) => s + over(box, r, 1), 0) / ground;
      const cost = hides * 1.2 + covers + buries + Math.hypot(dx + w / 2, dy + h / 2) / 70;
      if (!best || cost < best.cost) best = { box, cost };
    }
    if (best) out.push({ ...best.box, text, size, sure, marks: held });
  }
  return out;
}
/** 묶음 한가운데와 그 둘레 */
const around = (w: number, h: number): [number, number][] => {
  const spots: [number, number][] = [[-w / 2, -h / 2]];
  for (const r of [9, 18, 27, 36]) for (let i = 0; i < 12; i++) spots.push([Math.cos((i * Math.PI) / 6) * r - w / 2, Math.sin((i * Math.PI) / 6) * r - h / 2]);
  return spots;
};

/** 누르거나 마우스를 올린 자리에 있는 것 — 딱지가 먼저, 다음은 점과 건물 면(작게 보일 때는 둘레 `slack` px 까지). 좌표는 원점에서의 px */
export function vacantAt(marks: readonly VacancyMark[], pins: readonly Pin[], k: number, x: number, y: number, slack = 3): { pin: Pin | null; marks: readonly VacancyMark[] } | null {
  const pin = pins.find((p) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h);
  if (pin) return { pin, marks: pin.marks };
  const mx = x / k, my = -y / k;
  let best: VacancyMark | null = null, d = slack / k;
  // 점은 건물 위에 겹쳐 그린다 — 보이는 쪽을 먼저, 붙어 선 점끼리는 가까운 쪽을 찾는다
  for (const m of marks) if (isDot(m)) {
    const e = Math.hypot(mx - m.x, my - m.y) - dotRadius(k) / k;
    if (e < d) { d = e; best = m; }
  }
  if (best && d <= 0) return { pin: null, marks: [best] };
  for (const m of marks) {
    if (pointInRing(m.ring, [mx, my])) return { pin: null, marks: [m] };
    m.ring.forEach((a, i) => {
      const b = m.ring[(i + 1) % m.ring.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((mx - a[0]) * dx + (my - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const e = Math.hypot(mx - a[0] - t * dx, my - a[1] - t * dy);
      if (e < d) { d = e; best = m; }
    });
  }
  return best ? { pin: null, marks: [best] } : null;
}
