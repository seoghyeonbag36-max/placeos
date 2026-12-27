/** 빈 층의 자리 · 묶음 · 층 이름 — 지도와 3D 가 같은 값을 쓴다 */
import { describe, expect, it } from "vitest";
import type { FloorVacancyUnit } from "@/lib/api";
import { sceneDistrict } from "@/lib/sceneGeo";
import { box, sceneFixture } from "@/test/sceneFixture";
import { dotRadius, floorWords, groupMarks, isDot, levelsText, vacancyMarks, type VacancyMark } from "./vacancyMarks";

const unit = (building: string, floor: number, certainty: "confirmed" | "probable" = "confirmed") =>
  ({ id: `vu-${building}-${floor}`, building_id: building, n: building, floor, floor_label: `${floor}층`, certainty }) as FloorVacancyUnit;
const mark = (k: number, x: number, y: number, levels = [1], sure = true): VacancyMark => ({ id: `b${k}`, k, x, y, ring: [[x - 5, y - 5], [x + 5, y - 5], [x + 5, y + 5], [x - 5, y + 5]], levels, guess: sure ? [] : levels, sure });

describe("vacancyMarks", () => {
  it("빈 층이 있는 건물만, 넓이 한가운데와 아래에서 위로 선 층을 준다", () => {
    const file = sceneFixture({ B: [[[...box(0, 10, 12, 10).slice(0, 4), 0, 50, 0, 50, -120, 0], 132, "20111"], [box(12, 10, 10, 10), 0, "2110"]] });
    const marks = vacancyMarks(sceneDistrict(file, [unit("b1", 3), unit("b1", 1, "probable")], "시험"));
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ id: "b1", k: 0, levels: [1, 3], guess: [1], sure: true });
    expect(isDot(marks[0])).toBe(false);
    // 동쪽 변에 점이 하나 더 있어도 가운데가 그쪽으로 쏠리지 않는다
    expect(marks[0].x).toBeCloseTo(6); expect(marks[0].y).toBeCloseTo(15);
  });

  it("모두 추정이면 확정으로 치지 않는다", () => {
    expect(vacancyMarks(sceneDistrict(sceneFixture(), [unit("b2", 2, "probable")], "시험"))[0]).toMatchObject({ k: 1, levels: [2], guess: [2], sure: false });
  });

  it("같은 층이 확정과 추정으로 두 번 오면 확정 한 번이다", () => {
    for (const units of [[unit("b1", 3), unit("b1", 3, "probable")], [unit("b1", 3, "probable"), unit("b1", 3)]])
      expect(vacancyMarks(sceneDistrict(sceneFixture(), units, "시험"))[0]).toMatchObject({ levels: [3], guess: [], sure: true });
  });
});

describe("건물 모양 자료가 없는 건물", () => {
  const away = (building: string, floor: number, certainty: "confirmed" | "probable" = "confirmed") => ({ ...unit(building, floor, certainty), lat: 37.52, lng: 127.02 });
  it("점으로 남아, 목록의 빈 층이 하나도 빠지지 않는다", () => {
    const units = [unit("b1", 1), away("none", 3), away("none", 1, "probable"), unit("b2", 2)];
    const marks = vacancyMarks(sceneDistrict(sceneFixture(), units, "시험")), dot = marks.find(isDot)!;
    expect(dot).toMatchObject({ id: "none", levels: [1, 3], guess: [1], sure: true, ring: [] });
    expect([dot.x, dot.y]).toEqual([0, 0]);
    expect(groupMarks(marks, 500).reduce((s, g) => s + g.floors, 0)).toBe(units.length);
  });
  it("모두 추정이면 점도 추정이다", () => {
    expect(vacancyMarks(sceneDistrict(sceneFixture(), [away("none", 2, "probable")], "시험"))).toMatchObject([{ id: "none", sure: false }]);
  });
  it("멀리서도 보이고, 다가가도 건물처럼 커지지 않는다", () => {
    const at = [0.26, 0.53, 1.06, 2.1, 4.2, 20].map(dotRadius);
    expect(at[0]).toBeGreaterThanOrEqual(4);
    expect(at[5]).toBeLessThanOrEqual(9);
    at.slice(1).forEach((r, i) => expect(r).toBeGreaterThanOrEqual(at[i]));
  });
});

describe("groupMarks", () => {
  const scattered = Array.from({ length: 60 }, (_, i) => mark(i, (i * 37) % 400, (i * 91) % 300, Array.from({ length: 1 + (i % 4) }, (_, n) => n + 1), i % 5 > 0));
  const floors = (of: readonly VacancyMark[]) => of.reduce((s, m) => s + m.levels.length, 0);

  it("한 층도 빠뜨리거나 두 번 세지 않는다", () => {
    for (const reach of [20, 80, 200, 900]) {
      const groups = groupMarks(scattered, reach);
      expect(groups.reduce((s, g) => s + g.floors, 0)).toBe(floors(scattered));
      expect(new Set(groups.flatMap((g) => g.marks.map((m) => m.k))).size).toBe(scattered.length);
      expect(groups.every((g) => g.floors === floors(g.marks))).toBe(true);
    }
  });

  it("묶음끼리는 떨어져 있고, 넓게 묶을수록 수가 준다. 같은 값이면 늘 같은 묶음이다", () => {
    const groups = groupMarks(scattered, 80);
    for (const a of groups) for (const b of groups) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(80 * 0.8);
    expect(groupMarks(scattered, 200).length).toBeLessThan(groups.length);
    expect(groupMarks([...scattered], 80)).toEqual(groups);
  });

  it("추정뿐인 묶음만 확정이 아니다. 빈 층이 없으면 묶음도 없다", () => {
    expect(groupMarks([mark(0, 0, 0, [1], false), mark(1, 5, 0, [2], false)], 50)[0]).toMatchObject({ floors: 2, sure: false });
    expect(groupMarks([mark(0, 0, 0, [1], false), mark(1, 5, 0, [2])], 50)[0].sure).toBe(true);
    expect(groupMarks([], 50)).toEqual([]);
  });
});

describe("levelsText", () => {
  it.each([
    [[1], "1층"], [[2, 1], "1·2층"], [[1, 2, 3], "1~3층"], [[1, 2, 3, 5], "1~3·5층"], [[-1], "지하 1층"], [[-1, 1], "B1·1층"],
    [[2, 4, 6], "2·4·6층"], [[1, 3, 5, 7], "4개 층"], [[3, 3], "3층"],
  ])("%j → %s", (levels, text) => { expect(levelsText(levels)).toBe(text); });
});

describe("floorWords", () => {
  it.each([
    [[1, 2, 3, 9], [1, 2], "3·9층", "1·2층 추정"], [[1, 3], [], "1·3층", ""], [[2], [2], "", "2층 추정"],
    [[-1, 1, 2, 3], [-1], "1~3층", "지하 1층 추정"], [[1, 3, 5, 7, 9], [9], "4개 층", "9층 추정"],
  ])("빈 층 %j 가운데 추정 %j → 「%s」 「%s」", (levels, guess, text, maybe) => {
    expect(floorWords({ levels, guess })).toEqual({ text, guess: maybe });
  });
});
