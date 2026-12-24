/** 층 이름표의 세로 자리 — 겹치지 않고, 어느 층의 이름인지 헷갈리지 않게 */
import { describe, expect, it } from "vitest";
import { settleRows, type LabelRow } from "./labelRows";

const GAP = 22;
/** 위층부터 `step` px 씩 내려가는 층들 — `rank` 는 위에서 몇째 층인지로 적는다 */
const stack = (n: number, step: number, rank: Record<number, number> = {}): LabelRow[] =>
  Array.from({ length: n }, (_, i) => ({ y: 100 + i * step, rank: rank[i] ?? 1 }));
const gaps = (ys: (number | null)[]) => { const seen = ys.filter((y): y is number => y !== null); return seen.slice(1).map((y, i) => y - seen[i]); };

describe("층 이름표의 세로 자리", () => {
  it("넉넉하면 제자리에 그대로 둔다", () => {
    expect(settleRows(stack(4, 40), GAP)).toEqual([100, 140, 180, 220]);
    expect(settleRows([], GAP)).toEqual([]);
  });
  it("조금 좁으면 층 순서대로 벌려 다 적는다 — 한 줄 넘게 옮기지 않는다", () => {
    const rows = stack(5, 18), ys = settleRows(rows, GAP);
    expect(ys).not.toContain(null);
    for (const d of gaps(ys)) expect(d).toBeGreaterThanOrEqual(GAP - 1e-6);
    ys.forEach((y, i) => expect(Math.abs(y! - rows[i].y)).toBeLessThanOrEqual(GAP));
  });
  it("많이 좁으면 고른 층 · 빈 층부터 남기고, 나머지는 제자리가 빈 것만 적는다", () => {
    const rows = stack(15, 8, { 6: 3, 8: 2, 9: 2 }), ys = settleRows(rows, GAP);
    for (const i of [6, 8, 9]) expect(ys[i]).not.toBeNull();
    expect(ys.filter((y) => y === null).length).toBeGreaterThan(0);
    for (const d of gaps(ys)) expect(d).toBeGreaterThanOrEqual(GAP - 1e-6);
    rows.forEach((r, i) => { if (r.rank === 1 && ys[i] !== null) expect(ys[i]).toBe(r.y); });
  });
  it("고른 층은 언제나 적는다", () => {
    const rows = stack(30, 1, Object.fromEntries(Array.from({ length: 30 }, (_, i) => [i, i === 17 ? 3 : 2])));
    expect(settleRows(rows, GAP)[17]).not.toBeNull();
  });
});
