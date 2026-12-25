/** 지도 위 빈 층 숫자 — 겹치지 않고, 정작 빈 건물을 덮지 않고, 다가가면 걷히고, 누른 자리를 맞게 찾는가 */
import { describe, expect, it } from "vitest";
import { dotRadius, type VacancyMark } from "./vacancyMarks";
import { COUNTS_TO, layoutPins, vacantAt, type Pin } from "./vacancyPins";

const mark = (k: number, x: number, y: number, size = 10, levels = [1], sure = true): VacancyMark =>
  ({ id: `b${k}`, k, x, y, ring: [[x - size / 2, y - size / 2], [x + size / 2, y - size / 2], [x + size / 2, y + size / 2], [x - size / 2, y + size / 2]], levels, guess: sure ? [] : levels, sure });
/** 건물 모양 자료가 없는 건물 */
const dot = (x: number, y: number, levels = [1]): VacancyMark => ({ id: `none${x}`, k: -1, x, y, ring: [], levels, guess: [], sure: true });
const measure = (text: string, size: number) => text.length * size * 0.6;
const meet = (a: Pin, b: Pin) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const covers = (p: Pin, m: VacancyMark, k: number) => p.x < (m.x + 5) * k && (m.x - 5) * k < p.x + p.w && p.y < -(m.y - 5) * k && -(m.y + 5) * k < p.y + p.h;
const town = Array.from({ length: 80 }, (_, i) => mark(i, (i * 53) % 500, (i * 97) % 420, 10, [1, 2].slice(0, 1 + (i % 2))));

describe("layoutPins", () => {
  it("멀리서는 둘레의 빈 층을 더해 적고, 딱지끼리 겹치지 않는다. 빠지는 층이 없다", () => {
    const pins = layoutPins(town, 0.5, measure);
    expect(pins.length).toBeGreaterThan(5);
    expect(pins.reduce((s, p) => s + Number(p.text), 0)).toBe(town.reduce((s, m) => s + m.levels.length, 0));
    pins.forEach((a, i) => pins.slice(i + 1).forEach((b) => expect(meet(a, b)).toBe(false)));
  });

  it("건물이 한 채씩 보이는 배율부터는 아무것도 적지 않는다 — 층 글자는 말풍선과 Page 에 있다(2026-12-25 사용자 요청)", () => {
    expect(layoutPins(town, COUNTS_TO - 0.01, measure).length).toBeGreaterThan(5);
    for (const k of [COUNTS_TO, 1, 2, 5]) expect(layoutPins([...town, dot(20, 0, [1, 3])], k, measure)).toEqual([]);
  });

  it("확정과 추정을 가리지 않고 다 센다. 모두 추정인 묶음만 추정이라고 알린다", () => {
    const mixed: VacancyMark = { ...mark(0, 0, 0, 10, [1, 2, 3, 9]), guess: [1, 2] };
    expect(layoutPins([mixed], 0.5, measure)).toMatchObject([{ text: "4", sure: true }]);
    expect(layoutPins([mark(0, 0, 0, 10, [2], false)], 0.5, measure)).toMatchObject([{ text: "1", sure: false }]);
  });

  it("빈 층이 많이 모인 곳의 숫자가 더 크다", () => {
    const [many, few] = layoutPins([mark(0, 0, 0, 10, [1, 2, 3, 4, 5, 6, 7, 8, 9]), mark(1, 400, 0)], 0.5, measure);
    expect([many.text, few.text]).toEqual(["9", "1"]);
    expect(many.size).toBeGreaterThan(few.size); expect(many.h).toBeGreaterThan(few.h);
  });

  it("건물 모양 자료가 없는 점도 숫자에 더한다", () => {
    expect(layoutPins([mark(0, 0, 0), dot(20, 0, [1, 3])], 0.5, measure).map((p) => p.text)).toEqual(["3"]);
  });

  it("어느 딱지도 점을 덮지 않는다 — 점은 작아서 조금만 덮여도 사라진다", () => {
    const clear = (p: Pin, m: VacancyMark, k: number) => {
      const dx = m.x * k - Math.max(p.x, Math.min(m.x * k, p.x + p.w)), dy = -m.y * k - Math.max(p.y, Math.min(-m.y * k, p.y + p.h));
      return Math.hypot(dx, dy) >= dotRadius(k);
    };
    const dots = [dot(52, 40), dot(137, 201), dot(290, 118), dot(333, 260), dot(418, 77)];
    for (const k of [0.4, 0.5, 0.65, COUNTS_TO - 0.01]) {
      const pins = layoutPins([...town, ...dots], k, measure);
      expect(pins.length).toBeGreaterThan(5);
      for (const d of dots) expect(pins.filter((p) => !clear(p, d, k))).toEqual([]);
    }
  });

  it("숫자는 빈 건물과 길 이름을 비켜 선다", () => {
    const lone = [mark(0, 0, 0)], free = layoutPins(lone, 0.5, measure)[0];
    expect(covers(free, lone[0], 0.5)).toBe(false);
    const named = layoutPins(lone, 0.5, measure, [{ x: free.x + free.w / 2, y: free.y + free.h / 2 }])[0];
    expect([named.x, named.y]).not.toEqual([free.x, free.y]);
  });
});

describe("vacantAt", () => {
  const marks = [mark(0, 0, 0), mark(1, 40, 0)], pin: Pin = { x: 60, y: -10, w: 30, h: 20, text: "2", size: 12, sure: true, marks };
  it("딱지 → 건물 면 → 아주 가까운 건물 차례로 찾는다", () => {
    expect(vacantAt(marks, [pin], 2, 75, 0)).toEqual({ pin, marks });       // b 의 면 위에 딱지가 얹혀 있다
    expect(vacantAt(marks, [], 2, 75, 0)?.marks).toEqual([marks[1]]);
    expect(vacantAt(marks, [], 2, 12, 0)?.marks).toEqual([marks[0]]);        // 면에서 2px 밖
    expect(vacantAt(marks, [], 2, 30, 0)).toBeNull();
  });
  it("점은 보이는 크기만큼 눌리고, 건물 면 위에 겹쳐 찍힌 점이 먼저다", () => {
    const over = [mark(0, 0, 0), dot(3, 0), dot(60, 0)], r = dotRadius(2);
    expect(vacantAt(over, [], 2, 6, 0)?.marks).toEqual([over[1]]);
    expect(vacantAt(over, [], 2, -9, 0)?.marks).toEqual([over[0]]);
    expect(vacantAt(over, [], 2, 120 + r + 2, 0)?.marks).toEqual([over[2]]);   // 둘레 3px 까지
    expect(vacantAt(over, [], 2, 120 + r + 5, 0)).toBeNull();
    // 붙어 선 두 점은 누른 자리에서 가까운 쪽 — 겹쳐 보여도 둘 다 고를 수 있다
    const twins = [dot(0, 0), dot(3, 0)];
    expect(vacantAt(twins, [], 1, 1, 0)?.marks).toEqual([twins[0]]);
    expect(vacantAt(twins, [], 1, 2, 0)?.marks).toEqual([twins[1]]);
  });
});
