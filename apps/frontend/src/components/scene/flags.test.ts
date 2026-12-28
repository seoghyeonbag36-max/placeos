/** 상권 3D 의 빈 층 딱지 — 무엇을 적고, 어느 지붕에 세우고, 겹치면 어떻게 하는가 */
import { describe, expect, it } from "vitest";
import { dotRadius, type VacancyMark } from "@/lib/vacancyMarks";
import { flagStep, headRadius, NAMES_FROM, POLES, raiseFlags, vacancyFlags } from "./flags";

const at = (k: number, x: number, y: number, levels = [1], sure = true): VacancyMark => ({ id: `b${k}`, k, x, y, ring: [[x - 5, y - 5], [x + 5, y - 5], [x + 5, y + 5], [x - 5, y + 5]], levels, guess: sure ? [] : levels, sure });

describe("빈 층 딱지", () => {
  it("멀리서는 가까운 건물끼리 묶어 빈 층 수를, 다가가면 건물마다 층을 적는다", () => {
    const marks = [at(0, 0, 0, [1, 2]), at(1, 12, 0, [3]), at(2, 900, 0, [1, 2, 3, 4], false)];
    const far = vacancyFlags(marks, () => 10, 0.7, 45);
    expect(far.map((f) => [f.text, f.near, f.sure, f.marks.length])).toEqual([["3", false, true, 2], ["4", false, false, 1]]);
    const near = vacancyFlags(marks, () => 10, NAMES_FROM, 45);
    expect(near.map((f) => [f.text, f.guess, f.near, f.sure])).toEqual([["1·2층", "", true, true], ["3층", "", true, true], ["", "1~4층 추정", true, false]]);
  });
  it("다가가면 확정 층과 추정 층을 나눠 적는다. 멀리서 세는 수에는 둘 다 든다", () => {
    const mixed: VacancyMark = { ...at(0, 0, 0, [1, 2, 3, 9]), guess: [1, 2] };
    expect(vacancyFlags([mixed], () => 10, NAMES_FROM, 45)).toMatchObject([{ text: "3·9층", guess: "1·2층 추정", sure: true }]);
    expect(vacancyFlags([mixed], () => 10, 0.7, 45)).toMatchObject([{ text: "4", guess: "", sure: true }]);
  });
  it("숫자는 묶음 한가운데 둘레의 빈 건물 가운데 가장 높은 지붕 위에 선다 — 앞 건물에 덜 가린다", () => {
    const roofs = [9, 30, 80], marks = [at(0, 0, 0), at(1, 6, 0), at(2, 96, 0)];
    const flags = vacancyFlags(marks, (m) => roofs[m.k], 0.7, 45);
    // 셋이 한 묶음이다. 2번이 가장 높아도 가운데에서 멀면 그 위에 서지 않는다
    expect(flags.map((f) => [f.text, f.foot])).toEqual([["3", [6, 0, 30]]]);
  });
  it("건물 모양 자료가 없는 점도 숫자에 더하고, 점 위에 설 때는 점을 덮지 않게 점의 크기만큼 올려 세운다", () => {
    const dot: VacancyMark = { id: "none", k: -1, x: 8, y: 0, ring: [], levels: [2, 3], guess: [], sure: true }, roof = (m: VacancyMark) => (m.k < 0 ? 20 : 9);
    expect(vacancyFlags([at(0, 0, 0), dot], roof, 0.7, 45)).toMatchObject([{ text: "3", foot: [8, 0, 20], up: headRadius(0.7) }]);
    expect(vacancyFlags([at(0, 0, 0), dot], roof, NAMES_FROM, 45)).toMatchObject([{ text: "1층", up: 0 }, { text: "2·3층", foot: [8, 0, 20], up: headRadius(NAMES_FROM) }]);
  });
  it("모형이 작게 보이면 점도 작다 — 휴대폰의 처음 화면에서 점만 커 보이지 않게. 다가가면 지도의 점과 같다", () => {
    expect(headRadius(0.25)).toBeLessThan(dotRadius(0.25) * 0.7);
    expect(headRadius(0.25)).toBeGreaterThan(2);
    for (const scale of [1, NAMES_FROM, 6]) expect(headRadius(scale)).toBe(dotRadius(scale));
  });
  it("휴대폰에서는 더 촘촘히 묶는다", () => {
    const marks = Array.from({ length: 12 }, (_, i) => at(i, i * 45, 0));
    expect(vacancyFlags(marks, () => 10, 0.5, 45, true).length).toBeGreaterThan(vacancyFlags(marks, () => 10, 0.5, 45).length);
  });
  it("조금 확대하거나 기울여도 묶음은 그대로다 — 한 단계를 넘어야 다시 묶는다", () => {
    expect(flagStep(1, 44).key).toBe(flagStep(1.1, 46).key);
    expect(flagStep(1, 44).key).not.toBe(flagStep(1.5, 44).key);
    expect(flagStep(1, 25).key).not.toBe(flagStep(1, 80).key);
    expect(flagStep(NAMES_FROM, 44).key).not.toBe(flagStep(NAMES_FROM - 0.01, 44).key);
    // 건물마다 층을 적을 때는 기울기와 상관없다
    expect(flagStep(3, 25).key).toBe(flagStep(3, 80).key);
  });
});

describe("깃대 세우기", () => {
  const spot = (x: number, y: number) => ({ x, y, w: 24, h: 20 });
  it("떨어져 있으면 짧게, 겹치면 뒤에 온 것을 높인다. 화면 밖은 세우지 않는다", () => {
    expect(raiseFlags([spot(100, 100), null, spot(300, 100), spot(104, 92)], [])).toEqual([POLES[0], -1, POLES[0], POLES[1]]);
  });
  it("길 이름을 비켜 선다. 비킬 자리가 없으면 이름을 덮더라도 선다", () => {
    expect(raiseFlags([spot(100, 100)], [{ x: 90, y: 74, w: 20, h: 14 }])).toEqual([POLES[1]]);
    expect(raiseFlags([spot(100, 100)], [{ x: 0, y: 0, w: 200, h: 200 }])).toEqual([POLES[0]]);
  });
  it("길 이름 바로 위에 설 때는 이름을 덮지 않고 깃대만 지나게 높인다", () => {
    expect(raiseFlags([spot(100, 100)], [{ x: 90, y: 76, w: 20, h: 24 }])).toEqual([POLES[1]]);
  });
  it("어느 길이로도 다른 딱지와 겹치면 세우지 않는다", () => {
    expect(raiseFlags(Array.from({ length: 5 }, () => spot(100, 100)), [])).toEqual([POLES[0], POLES[2], -1, -1, -1]);
  });
});
