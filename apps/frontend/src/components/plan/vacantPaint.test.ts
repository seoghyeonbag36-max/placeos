/** 지도 위의 빈 층 — 건물 면과, 건물 모양 자료가 없는 점을 무슨 색으로 어떤 차례로 그리는가 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VAC_LOOK } from "@/lib/vacancyLook";
import { dotRadius, type VacancyMark } from "@/lib/vacancyMarks";
import type { Pin } from "@/lib/vacancyPins";
import { paintPins, paintVacant } from "./vacantPaint";

/** 어떤 길을 그렸는지 남기는 Path2D — jsdom 에는 없다 */
class FakePath { log: (string | number)[][] = []; moveTo(x: number, y: number) { this.log.push(["m", x, y]); } lineTo(x: number, y: number) { this.log.push(["l", x, y]); } closePath() {} arc(x: number, y: number, r: number) { this.log.push(["arc", x, y, r]); } }
const house = (sure: boolean): VacancyMark => ({ id: "b1", k: 0, x: 5, y: 5, ring: [[0, 0], [10, 0], [10, 10], [0, 10]], levels: [1], guess: sure ? [] : [1], sure });
const dot = (id: string, x: number, y: number, sure = true): VacancyMark => ({ id, k: -1, x, y, ring: [], levels: [2], guess: sure ? [] : [2], sure });

function paint(marks: VacancyMark[], kx = 2) {
  const did: { how: "fill" | "stroke"; style: unknown; width: number; path: FakePath }[] = [];
  const g = {
    fillStyle: "" as unknown, strokeStyle: "" as unknown, lineWidth: 0, lineJoin: "", save() {}, restore() {}, setTransform() {}, createPattern: () => null,
    fill(path: FakePath) { did.push({ how: "fill", style: g.fillStyle, width: 0, path }); }, stroke(path: FakePath) { did.push({ how: "stroke", style: g.strokeStyle, width: g.lineWidth, path }); },
  };
  paintVacant(g as never, marks, { x: 0, y: 0, kx, ky: kx, w: 100, h: 100, dpr: 1 });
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
});

describe("paintPins — 층 글자", () => {
  /** 적은 글마다 굵기 · 색 · 한가운데 x, 그리고 그은 점선 */
  function words(pin: Partial<Pin>) {
    const did: { text: string; bold: boolean; color: unknown; x: number }[] = [], dashed: number[] = [];
    let dash: number[] = [], line = 0;
    const g = {
      font: "", fillStyle: "" as unknown, strokeStyle: "" as unknown, lineWidth: 0, textAlign: "", textBaseline: "",
      save() {}, restore() {}, setTransform() {}, beginPath() { line = NaN; }, roundRect() {}, fill() {}, setLineDash(d: number[]) { dash = d; },
      moveTo(x: number) { line = x; }, lineTo() {}, stroke() { if (dash.length && Number.isFinite(line)) dashed.push(line); },
      measureText: (t: string) => ({ width: t.length * 7 }),
      fillText(text: string, x: number) { did.push({ text, bold: g.font.startsWith("700"), color: g.fillStyle, x }); },
    };
    paintPins(g as never, [{ kind: "floors", x: 0, y: 0, w: 100, h: 17, text: "", guess: "", size: 11.5, sure: true, marks: [], ...pin }], { x: 0, y: 0, kx: 1, ky: 1, w: 400, h: 400, dpr: 1 });
    return { did, dashed };
  }
  it("확정 층은 굵은 먹색, 추정 층은 옅은 올리브색으로 — 둘 사이를 점선으로 가른다", () => {
    const { did, dashed } = words({ text: "3·9층", guess: "1·2층 추정" });
    expect(did.map((d) => [d.text, d.bold])).toEqual([["3·9층", true], ["1·2층 추정", false]]);
    expect(did[0].color).toBe(VAC_LOOK.confirmed.line);
    expect(did[1].color).not.toBe(did[0].color);
    expect(dashed).toHaveLength(1);
    // 금은 확정 글의 끝과 추정 글의 시작 사이에 있다
    expect(dashed[0]).toBeGreaterThan(did[0].x + (4 * 7) / 2);
    expect(dashed[0]).toBeLessThan(did[1].x - (7 * 7) / 2);
  });
  it("한쪽뿐이면 가르지 않는다. 추정뿐인 건물도 「추정」이라고 적는다", () => {
    expect(words({ text: "3층" })).toMatchObject({ did: [{ text: "3층", bold: true, x: 50 }], dashed: [] });
    expect(words({ guess: "2층 추정", sure: false })).toMatchObject({ did: [{ text: "2층 추정", bold: false, x: 50 }], dashed: [] });
  });
});
