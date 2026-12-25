/** 빈 층의 자리 · 묶음 · 층 이름 — 지도와 3D 가 같은 값을 쓴다 */
import { describe, expect, it } from "vitest";
import type { FloorVacancyUnit } from "@/lib/api";
import { sceneDistrict } from "@/lib/sceneGeo";
import { box, sceneFixture } from "@/test/sceneFixture";
import { groupMarks, levelsText, vacancyMarks, type VacancyMark } from "./vacancyMarks";

const unit = (building: string, floor: number, certainty: "confirmed" | "probable" = "confirmed") =>
  ({ id: `vu-${building}-${floor}`, building_id: building, n: building, floor, floor_label: `${floor}층`, certainty }) as FloorVacancyUnit;
const mark = (k: number, x: number, y: number, levels = [1], sure = true): VacancyMark => ({ k, x, y, ring: [[x - 5, y - 5], [x + 5, y - 5], [x + 5, y + 5], [x - 5, y + 5]], levels, sure });

describe("vacancyMarks", () => {
  it("빈 층이 있는 건물만, 넓이 한가운데와 아래에서 위로 선 층을 준다", () => {
    const file = sceneFixture({ B: [[[...box(0, 10, 12, 10).slice(0, 4), 0, 50, 0, 50, -120, 0], 132, "20111"], [box(12, 10, 10, 10), 0, "2110"]] });
    const marks = vacancyMarks(sceneDistrict(file, [unit("b1", 3), unit("b1", 1, "probable")], "시험"));
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ k: 0, levels: [1, 3], sure: true });
    // 동쪽 변에 점이 하나 더 있어도 가운데가 그쪽으로 쏠리지 않는다
    expect(marks[0].x).toBeCloseTo(6); expect(marks[0].y).toBeCloseTo(15);
  });

  it("모두 추정이면 확정으로 치지 않는다", () => {
    expect(vacancyMarks(sceneDistrict(sceneFixture(), [unit("b2", 2, "probable")], "시험"))[0]).toMatchObject({ k: 1, levels: [2], sure: false });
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
