/** 지도 위의 빈 층 — 건물 면과, 건물 모양 자료가 없는 점을 무슨 색으로 어떤 차례로 그리는가 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VAC_LOOK } from "@/lib/vacancyLook";
import { dotRadius, type VacancyMark } from "@/lib/vacancyMarks";
import { paintVacant } from "./vacantPaint";

/** 어떤 길을 그렸는지 남기는 Path2D — jsdom 에는 없다 */
class FakePath { log: (string | number)[][] = []; moveTo(x: number, y: number) { this.log.push(["m", x, y]); } lineTo(x: number, y: number) { this.log.push(["l", x, y]); } closePath() {} arc(x: number, y: number, r: number) { this.log.push(["arc", x, y, r]); } }
const house = (sure: boolean): VacancyMark => ({ id: "b1", k: 0, x: 5, y: 5, ring: [[0, 0], [10, 0], [10, 10], [0, 10]], levels: [1], sure });
const dot = (id: string, x: number, y: number, sure = true): VacancyMark => ({ id, k: -1, x, y, ring: [], levels: [2], sure });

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
