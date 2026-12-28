/**
 * 상권 3D 위의 빈 층 딱지 — 멀리서는 가까운 건물끼리 묶은 빈 층 수, 다가가면 건물마다 층(2026-12-24).
 *
 * 숫자는 지도의 딱지(lib/vacancyPins)와 같은 약속이고 같은 묶기(`groupMarks`)를 쓴다. 층은 3D 에만 적는다. 자리도 다르다 — 지도는 빈 건물 옆으로 비켜 서지만,
 * 3D 는 지붕 위에 깃대를 세워 올린다. 그래야 정작 가리키는 건물을 덮지 않고, 돌려도 어느 건물의 숫자인지 헷갈리지 않는다.
 */
import { dotRadius, floorWords, groupMarks, isDot, type VacancyMark } from "@/lib/vacancyMarks";

export interface Flag {
  kind: "flag";
  /** 건물 한 채의 층인가. 아니면 묶음의 빈 층 수다 */
  near: boolean;
  /** 숫자, 또는 확정 층(없으면 빈 글) */
  text: string;
  /** 추정 층 — 「1·2층 추정」. 숫자이거나 추정 층이 없으면 빈 글 */
  guess: string;
  sure: boolean;
  marks: readonly VacancyMark[];
  /** 깃대가 서는 자리 — 동 · 북 · 지붕 높이(m) */
  foot: readonly [number, number, number];
  /** 그 자리에서 깃대가 시작하는 높이(px) — 점 위에 서면 점의 반지름이다. 숫자가 점을 가르지 않게 */
  up: number;
}

/** 이 배율(px/m)부터 건물마다 층을 적는다 */
export const NAMES_FROM = 2.4;
/** 점(건물 모양 자료가 없는 곳)의 머리 — 지도의 점과 같은 크기지만, 모형이 작게 보이면(휴대폰의 처음 화면) 그만큼 줄인다. 셰이더(marks)도 이 값을 읽는다 */
export const FAR = { base: 0.4, grow: 0.85, min: 0.55 } as const;
export const headRadius = (scale: number): number => dotRadius(scale) * Math.max(FAR.min, Math.min(1, FAR.base + scale * FAR.grow));
/**
 * 묶음 숫자 사이(px) — 기울여 보면 앞뒤가 눌려 보이는 만큼 더 넓게 묶는다. 휴대폰은 모형이 작아 더 촘촘히 세운다.
 * 81개 상권의 처음 화면에서 재어 골랐다: 이 폭과 아래 깃대 길이면 자리가 없어 빠지는 숫자가 하나도 없다(2026-12-24).
 */
const REACH = 74, REACH_SMALL = 56;

/** 배율은 √2배, 기울기는 1/4 씩 끊어 읽는다 — 확대하고 기울이는 동안 묶음이 매 순간 바뀌지 않게. 처음 각도(44°)는 한 칸의 가운데에 든다 */
export function flagStep(scale: number, tilt: number): { key: string; scale: number; lean: number } {
  const zoom = Math.round(Math.log2(Math.max(scale, 1e-3)) * 2), lean = Math.max(2, Math.round(Math.sin((tilt * Math.PI) / 180) * 4));
  return { key: `${zoom}/${scale >= NAMES_FROM ? "names" : lean}`, scale: 2 ** (zoom / 2), lean: lean / 4 };
}

/** `roof` 는 그 건물의 지붕 높이(m). 점이면 점의 머리가 선 높이다 */
export function vacancyFlags(marks: readonly VacancyMark[], roof: (m: VacancyMark) => number, scale: number, tilt: number, small = false): Flag[] {
  const step = flagStep(scale, tilt), stand = (m: VacancyMark) => ({ foot: [m.x, m.y, roof(m)] as const, up: isDot(m) ? headRadius(scale) : 0 });
  if (scale >= NAMES_FROM) return marks.map((m) => ({ kind: "flag", near: true, ...floorWords(m), sure: m.sure, marks: [m], ...stand(m) }));
  const reach = (small ? REACH_SMALL : REACH) / (step.scale * Math.sqrt(step.lean));
  return groupMarks(marks, reach)
    .sort((a, b) => Number(b.sure) - Number(a.sure) || b.floors - a.floors)
    .map((g) => {
      // 묶음 한가운데 둘레에서 가장 높은 빈 건물 위에 세운다 — 앞 건물에 덜 가리고, 빈 땅이나 남의 지붕을 가리키지 않는다
      const away = (m: VacancyMark) => Math.hypot(m.x - g.x, m.y - g.y), near = Math.min(...g.marks.map(away)) + reach * 0.2;
      const at = g.marks.filter((m) => away(m) <= near).reduce((a, b) => (roof(b) > roof(a) ? b : a));
      return { kind: "flag", near: false, text: String(g.floors), guess: "", sure: g.sure, marks: g.marks, ...stand(at) };
    });
}

/** 깃대 길이(px) — 앞의 것과 겹치면 높여 본다 */
export const POLES = [9, 27, 45, 63];
interface Spot { x: number; y: number; w: number; h: number }
const hit = (a: Spot, b: Spot, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
/**
 * 겹치지 않게 세운다 — 앞에 온 것이 먼저다. `taken` 은 길 이름이 덮는 자리다.
 * 길 이름을 덮지 않는 길이를 먼저 찾고, 그 가운데서도 깃대가 이름을 가로지르지 않는 쪽 · 짧은 쪽을 쓴다.
 * 어느 길이로도 다른 딱지와 겹치면 세우지 않는다(−1) — 건물의 연두는 그대로 있다.
 */
export function raiseFlags(flags: readonly (Spot | null)[], taken: readonly Spot[]): number[] {
  const boxes: Spot[] = [];
  return flags.map((f) => {
    let best = -1, least = Infinity, at: Spot | null = null;
    if (f) for (const pole of POLES) {
      const box = { x: f.x - f.w / 2, y: f.y - pole - f.h, w: f.w, h: f.h }, stem = { x: f.x - 1, y: f.y - pole, w: 2, h: pole };
      if (boxes.some((o) => hit(box, o, 2))) continue;
      const cost = taken.some((o) => hit(box, o)) ? 2 : taken.some((o) => hit(stem, o)) ? 1 : 0;
      if (cost < least) { least = cost; best = pole; at = box; }
    }
    if (at) boxes.push(at);
    return best;
  });
}
