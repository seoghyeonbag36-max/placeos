/** 상권 모형 위의 먹선 — 선을 어느 쪽으로 넓히고, 무엇을 긋고, 실측 범위를 어떻게 칠하는가 */
import { describe, expect, it, vi } from "vitest";
import type { VacancyMark } from "@/lib/vacancyMarks";
import { buildMarks, miters, rangeMask } from "./marks";

const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
const mark = (k: number, sure: boolean): VacancyMark => ({ id: `b${k}`, k, x: 5, y: 5, ring: square as [number, number][], levels: [1], guess: sure ? [] : [1], sure });

describe("miters", () => {
  it("모서리는 두 변을 함께 1만큼 밀어낸다 — 선 굵기가 모서리에서도 같다", () => {
    const m = miters(square);
    expect(m.map((v) => v.map((n) => Math.round(n * 100) / 100 + 0))).toEqual([[-1, -1], [1, -1], [1, 1], [-1, 1]]);
  });
  it("아주 뾰족한 모서리에서도 선이 길게 튀어나오지 않는다", () => {
    const spike = miters([[0, 0], [100, 1], [100, -1]]);
    spike.forEach((v) => expect(Math.hypot(v[0], v[1])).toBeLessThan(5));
  });
  it("점이 겹쳐도 셀 수 없는 값이 나오지 않는다", () => {
    miters([[0, 0], [0, 0], [10, 0], [10, 10]]).flat().forEach((n) => expect(Number.isFinite(n)).toBe(true));
  });
});

describe("buildMarks", () => {
  it("보이는 선과, 앞 건물에 가린 선을 따로 만든다 — 가린 쪽은 뒤에 있을 때만 비친다", () => {
    const g = buildMarks([mark(0, true), mark(1, false)], [square], () => 12);
    expect(g.children).toHaveLength(2);
    const [seen, hidden] = g.children as unknown as { geometry: { attributes: { position: { array: ArrayLike<number>; count: number } } }; material: { transparent: boolean; depthWrite: boolean } }[];
    expect(seen.material.transparent).toBe(false);
    expect(hidden.material).toMatchObject({ transparent: true, depthWrite: false });
    const heights = (m: typeof seen) => new Set(Array.from({ length: m.geometry.attributes.position.count }, (_, i) => Math.round(m.geometry.attributes.position.array[i * 3 + 1] * 10) / 10));
    // 지붕(12m)과 땅 위(실측 범위)에만 긋는다
    expect([...heights(seen)].sort((a, b) => a - b)).toEqual([0.5, 12]);
  });
  it("건물 모양 자료가 없는 곳에는 테두리 대신 점을 세운다 — 선 자리에서 머리까지 대가 서고, 가리면 비친다", () => {
    const dot: VacancyMark = { id: "none", k: -1, x: 30, y: -20, ring: [], levels: [1], guess: [], sure: true };
    const g = buildMarks([dot], [], () => 16.5, () => 4);
    expect(g.children).toHaveLength(2);
    for (const c of g.children) {
      const { array, count } = (c as unknown as { geometry: { attributes: { position: { array: ArrayLike<number>; count: number } } } }).geometry.attributes.position;
      const at = Array.from({ length: count }, (_, i) => [array[i * 3], array[i * 3 + 1], array[i * 3 + 2]]);
      // 크기는 셰이더가 화면에서 정한다 — 꼭짓점은 모두 그 자리에 모여 있다
      expect(at.every(([x, , z]) => x === 30 && z === 20)).toBe(true);
      expect([...new Set(at.map(([, y]) => y))].sort((a, b) => a - b)).toEqual([4, 16.5]);
    }
  });
  it("빈 층도 범위도 없으면 그을 것이 없다", () => {
    const g = buildMarks([], [], () => 0);
    g.children.forEach((c) => expect((c as unknown as { geometry: { attributes: { position: { count: number } } } }).geometry.attributes.position.count).toBe(0));
  });
});

describe("rangeMask", () => {
  function paint(range: number[][][]) {
    const base: string[] = [];
    const g = { fillStyle: "", fillRect: vi.fn(() => { base.push(g.fillStyle); }), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), fill: vi.fn(() => { base.push(g.fillStyle); }) };
    const made = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(g as never);
    const t = rangeMask(range, [-10, -10, 30, 10]);
    made.mockRestore();
    return { g, t, base };
  }
  it("범위 밖은 검고 안은 희다. 범위를 모르는 상권은 어디도 누르지 않는다", () => {
    expect(paint([square]).base).toEqual(["#000", "#fff"]);
    expect(paint([]).base[0]).toBe("#fff");
  });
  it("상권 그림의 크기에 맞춰 범위 안만 희게 칠한다. 북쪽이 위다", () => {
    const { g, t } = paint([square]);
    expect([(t.image as HTMLCanvasElement).width, (t.image as HTMLCanvasElement).height]).toEqual([1024, 512]);
    // 북서쪽 모서리(0, 10)는 그림의 맨 윗줄에 온다
    expect(g.moveTo).toHaveBeenCalledWith(256, 256);
    expect(g.lineTo.mock.calls).toEqual([[512, 256], [512, 0], [256, 0]]);
    expect(g.fill).toHaveBeenCalledWith("evenodd");
  });
});
