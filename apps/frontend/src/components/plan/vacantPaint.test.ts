/** 지도 위의 빈 층 — 건물 면과 점, 숫자를 무슨 색으로 어떤 차례로 그리는가. 네이버의 이름 아래와 위로 나눠 그릴 때 무엇이 어디로 가는가 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SOFT_LOOK, VAC_LOOK } from "@/lib/vacancyLook";
import { dotRadius, type VacancyMark } from "@/lib/vacancyMarks";
import type { Pin } from "@/lib/vacancyPins";
import { sceneFixture } from "@/test/sceneFixture";
import { paintPins, paintVacant, rangeSpot, vacantBox, type Pass } from "./vacantPaint";

/** 어떤 길을 그렸는지 남기는 Path2D — jsdom 에는 없다 */
class FakePath { log: (string | number)[][] = []; moveTo(x: number, y: number) { this.log.push(["m", x, y]); } lineTo(x: number, y: number) { this.log.push(["l", x, y]); } closePath() {} arc(x: number, y: number, r: number) { this.log.push(["arc", x, y, r]); } }
const house = (sure: boolean): VacancyMark => ({ id: "b1", k: 0, x: 5, y: 5, ring: [[0, 0], [10, 0], [10, 10], [0, 10]], levels: [1], guess: sure ? [] : [1], sure });
const dot = (id: string, x: number, y: number, sure = true): VacancyMark => ({ id, k: -1, x, y, ring: [], levels: [2], guess: sure ? [] : [2], sure });

function paint(marks: VacancyMark[], kx = 2, pass?: Pass, look?: typeof SOFT_LOOK) {
  const did: { how: "fill" | "stroke"; style: unknown; width: number; path: FakePath }[] = [];
  const g = {
    fillStyle: "" as unknown, strokeStyle: "" as unknown, lineWidth: 0, lineJoin: "", save() {}, restore() {}, setTransform() {}, createPattern: () => null,
    fill(path: FakePath) { did.push({ how: "fill", style: g.fillStyle, width: 0, path }); }, stroke(path: FakePath) { did.push({ how: "stroke", style: g.strokeStyle, width: g.lineWidth, path }); },
  };
  paintVacant(g as never, marks, { x: 0, y: 0, kx, ky: kx, w: 100, h: 100, dpr: 1 }, pass, look);
  return did.filter((d) => d.path.log.length);
}
const arcs = (did: ReturnType<typeof paint>) => did.filter((d) => d.path.log.some((l) => l[0] === "arc"));

beforeEach(() => { vi.stubGlobal("Path2D", FakePath); vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("paintVacant", () => {
  it("모양 자료가 없는 건물은 제자리에 점으로 — 빈 건물과 같은 연두와 먹색 테두리다", () => {
    const did = arcs(paint([dot("n1", 30, 40)])), lime = did.find((d) => d.how === "fill")!;
    expect(lime.style).toBe(VAC_LOOK.confirmed.fill);
    // 남쪽이 아래(+)인 미터 좌표, 화면에서 정한 크기
    expect(lime.path.log.filter((l) => l[0] === "arc")).toEqual([["arc", 30, -40, dotRadius(2) / 2]]);
    expect(did.filter((d) => d.how === "stroke").map((d) => d.style)).toEqual(expect.arrayContaining(["#fff", VAC_LOOK.confirmed.line]));
  });
  it("추정뿐인 점은 올리브색 테두리다", () => {
    const did = arcs(paint([dot("n1", 30, 40, false)]));
    expect(did.map((d) => d.style)).toContain(VAC_LOOK.probable.line);
    expect(did.map((d) => d.style)).not.toContain(VAC_LOOK.confirmed.line);
  });
  it("점은 건물 면을 다 그린 뒤에 얹는다. 점이 없으면 아무것도 더 그리지 않는다", () => {
    const did = paint([dot("n1", 5, 5), house(true)]), at = did.map((d) => d.path.log.some((l) => l[0] === "arc"));
    expect(at.indexOf(true)).toBeGreaterThan(at.lastIndexOf(false));
    expect(arcs(paint([house(true), house(false)]))).toEqual([]);
  });
  it("이름 아래와 위로 나누면 아래에는 흰색만, 위에는 흰색 없이 색만 간다 — 위는 곱해 겹치므로 흰색이 있으면 헛일이다", () => {
    const marks = [house(true), house(false), dot("n1", 30, 40)], styles = (pass?: Pass) => new Set(paint(marks, 2, pass).map((d) => d.style));
    expect(styles("body")).toEqual(new Set(["#fff"]));
    expect(styles("ink").has("#fff")).toBe(false);
    expect([...styles("body"), ...styles("ink")].sort()).toEqual([...styles()].sort());
    // 건물을 멀리서 키우는 폭도 같다 — 아래의 흰 면이 위의 테두리 안에 숨는다
    const widest = (pass: Pass) => Math.max(...paint(marks, 0.4, pass).filter((d) => d.style !== "#fff" || pass === "body").map((d) => d.width));
    expect(widest("body")).toBeGreaterThan(widest("ink"));
  });
});

describe("Platform 의 빈 건물은 10% 옅다(2026-12-25 사용자 요청)", () => {
  it("면과 테두리에 흰색을 10% 섞은 색이다", () => {
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), pale = (hex: string) => rgb(hex).map((c) => Math.round(c * 0.9 + 25.5));
    expect([SOFT_LOOK.confirmed.fill, SOFT_LOOK.confirmed.line, SOFT_LOOK.probable.stripe!, SOFT_LOOK.probable.line].map(rgb))
      .toEqual([VAC_LOOK.confirmed.fill, VAC_LOOK.confirmed.line, VAC_LOOK.probable.stripe!, VAC_LOOK.probable.line].map(pale));
    expect([SOFT_LOOK.confirmed.dashed, SOFT_LOOK.probable.dashed]).toEqual([undefined, true]);
  });
  it("넘긴 색으로만 칠한다 — 면 · 테두리 · 점 어디에도 짙은 색이 남지 않는다", () => {
    const styles = paint([house(true), house(false), dot("n1", 30, 40), dot("n2", 60, 40, false)], 2, "all", SOFT_LOOK).map((d) => d.style);
    expect(new Set(styles)).toEqual(new Set(["#fff", SOFT_LOOK.confirmed.fill, SOFT_LOOK.confirmed.line, SOFT_LOOK.probable.fill, SOFT_LOOK.probable.line]));
  });
});

describe("paintPins — 묶음의 빈 층 수", () => {
  function plates(pin: Partial<Pin>) {
    const did = { fills: [] as unknown[], texts: [] as { text: string; color: unknown; x: number; y: number }[], dashed: 0 };
    let dash: number[] = [], boxed = false;
    const g = {
      font: "", fillStyle: "" as unknown, strokeStyle: "" as unknown, lineWidth: 0, textAlign: "", textBaseline: "",
      save() {}, restore() {}, setTransform() {}, beginPath() { boxed = false; }, roundRect() { boxed = true; }, setLineDash(d: number[]) { dash = d; },
      fill() { if (boxed) did.fills.push(g.fillStyle); }, stroke() { if (dash.length) did.dashed++; },
      fillText(text: string, x: number, y: number) { did.texts.push({ text, color: g.fillStyle, x, y }); },
    };
    paintPins(g as never, [{ x: 10, y: 10, w: 40, h: 24, text: "12", size: 13, sure: true, marks: [], ...pin }], { x: 0, y: 0, kx: 1, ky: 1, w: 400, h: 400, dpr: 1 });
    return did;
  }
  it("확정이 있으면 흰 둘레의 먹색 딱지 한가운데에 적는다", () => {
    const { fills, texts, dashed } = plates({});
    expect(fills).toEqual(["#fff", VAC_LOOK.confirmed.line]);
    expect(texts).toEqual([{ text: "12", color: expect.any(String), x: 20, y: expect.closeTo(12.8, 1) }]);
    expect(texts[0].color).not.toBe(VAC_LOOK.confirmed.line);
    expect(dashed).toBe(0);
  });
  it("모두 추정이면 종이색 딱지에 먹색 글자로 적고 점선을 두른다", () => {
    const { fills, texts, dashed } = plates({ sure: false });
    expect(fills[1]).not.toBe(VAC_LOOK.confirmed.line);
    expect(texts[0].color).toBe(VAC_LOOK.confirmed.line);
    expect(dashed).toBe(1);
  });
  it("화면 밖의 딱지는 그리지 않는다", () => {
    expect(plates({ x: 500 }).texts).toEqual([]);
    expect(plates({ x: -60 }).texts).toEqual([]);
  });
});

describe("캔버스를 어디까지 잡는가", () => {
  it("빈 건물과 점, 실측 범위가 다 드는 네모다 — 남쪽이 아래(+)다", () => {
    const file = { ...sceneFixture(), H: [] };
    expect(vacantBox(file, [house(true), dot("n1", 30, 40)]).map((v) => v + 0)).toEqual([0, -40, 30, 0]);
    expect(vacantBox(sceneFixture(), [house(true)])).toEqual([-80, -80, 80, 80]);
  });
  it("「실측 범위」 이름은 가장 위쪽 긴 가로 변의 왼쪽 끝에 단다. 범위가 없으면 달지 않는다", () => {
    // 0.1m 정수의 차이값 — (-50, -50) → (50, -50) → (50, 60) → (-50, 60)
    const file = { ...sceneFixture(), H: [[-500, -500, 1000, 0, 0, 1100, -1000, 0]] };
    expect(rangeSpot(file)).toMatchObject({ x: -50, y: -60 });
    expect(rangeSpot({ ...file, H: [] })).toBeNull();
  });
});
