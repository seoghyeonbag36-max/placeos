/** 지도 위 빈 층 숫자 · 층 이름 — 겹치지 않고, 정작 빈 건물을 덮지 않고, 누른 자리를 맞게 찾는가 */
import { describe, expect, it } from "vitest";
import type { VacancyMark } from "./vacancyMarks";
import { FLOORS_FROM, layoutPins, vacantAt, type Pin } from "./vacancyPins";

const mark = (k: number, x: number, y: number, size = 10, levels = [1], sure = true): VacancyMark =>
  ({ k, x, y, ring: [[x - size / 2, y - size / 2], [x + size / 2, y - size / 2], [x + size / 2, y + size / 2], [x - size / 2, y + size / 2]], levels, sure });
const measure = (text: string, size: number) => text.length * size * 0.6;
const meet = (a: Pin, b: Pin) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const covers = (p: Pin, m: VacancyMark, k: number) => p.x < (m.x + 5) * k && (m.x - 5) * k < p.x + p.w && p.y < -(m.y - 5) * k && -(m.y + 5) * k < p.y + p.h;
const town = Array.from({ length: 80 }, (_, i) => mark(i, (i * 53) % 500, (i * 97) % 420, 10, [1, 2].slice(0, 1 + (i % 2))));

describe("layoutPins", () => {
  it("멀리서는 둘레의 빈 층을 더해 적고, 딱지끼리 겹치지 않는다. 빠지는 층이 없다", () => {
    const pins = layoutPins(town, 0.5, measure);
    expect(pins.every((p) => p.kind === "count")).toBe(true);
    expect(pins.reduce((s, p) => s + Number(p.text), 0)).toBe(town.reduce((s, m) => s + m.levels.length, 0));
    pins.forEach((a, i) => pins.slice(i + 1).forEach((b) => expect(meet(a, b)).toBe(false)));
  });

  it("다가가면 건물마다 층을 적는다 — 겹치거나 이웃한 빈 건물을 덮을 자리면 적지 않는다", () => {
    const pins = layoutPins(town, FLOORS_FROM, measure);
    expect(pins.length).toBeGreaterThan(town.length / 2);
    for (const p of pins) {
      expect(p).toMatchObject({ kind: "floors", text: p.marks[0].levels.length > 1 ? "1·2층" : "1층" });
      expect(p.marks).toHaveLength(1);
    }
    pins.forEach((a, i) => pins.slice(i + 1).forEach((b) => expect(meet(a, b)).toBe(false)));
  });

  it("면 안에 다 들어가는 큰 건물은 면 안에 적는다", () => {
    const [pin] = layoutPins([mark(0, 50, 50, 60)], 2, measure);
    expect(pin.x).toBeGreaterThan(20 * 2); expect(pin.x + pin.w).toBeLessThan(80 * 2);
    expect(pin.y).toBeGreaterThan(-80 * 2); expect(pin.y + pin.h).toBeLessThan(-20 * 2);
  });

  it("빈 층이 많이 모인 곳의 숫자가 더 크다", () => {
    const [many, few] = layoutPins([mark(0, 0, 0, 10, [1, 2, 3, 4, 5, 6, 7, 8, 9]), mark(1, 400, 0)], 0.5, measure);
    expect([many.text, few.text]).toEqual(["9", "1"]);
    expect(many.size).toBeGreaterThan(few.size); expect(many.h).toBeGreaterThan(few.h);
  });

  it("숫자는 빈 건물과 길 이름을 비켜 선다", () => {
    const lone = [mark(0, 0, 0)], free = layoutPins(lone, 0.5, measure)[0];
    expect(covers(free, lone[0], 0.5)).toBe(false);
    const named = layoutPins(lone, 0.5, measure, [{ x: free.x + free.w / 2, y: free.y + free.h / 2 }])[0];
    expect([named.x, named.y]).not.toEqual([free.x, free.y]);
  });
});

describe("vacantAt", () => {
  const marks = [mark(0, 0, 0), mark(1, 40, 0)], pin: Pin = { kind: "count", x: 60, y: -10, w: 30, h: 20, text: "2", size: 12, sure: true, marks };
  it("딱지 → 건물 면 → 아주 가까운 건물 차례로 찾는다", () => {
    expect(vacantAt(marks, [pin], 2, 75, 0)).toEqual({ pin, marks });       // b 의 면 위에 딱지가 얹혀 있다
    expect(vacantAt(marks, [], 2, 75, 0)?.marks).toEqual([marks[1]]);
    expect(vacantAt(marks, [], 2, 12, 0)?.marks).toEqual([marks[0]]);        // 면에서 2px 밖
    expect(vacantAt(marks, [], 2, 30, 0)).toBeNull();
  });
});
