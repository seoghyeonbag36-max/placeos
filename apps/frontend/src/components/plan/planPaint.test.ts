/** 그림 지도 — 자료를 어느 색의 어느 도형으로 옮기는가. 캔버스는 부른 것만 적는 모형이다 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sceneFixture } from "@/test/sceneFixture";
import { PLAN_COLOR, paintPlan, paintShops, planModel, type PlanView } from "./planPaint";

type Op = [string, ...unknown[]];
class PathLog { ops: Op[] = []; moveTo(x: number, y: number) { this.ops.push(["M", x, y]); } lineTo(x: number, y: number) { this.ops.push(["L", x, y]); } closePath() { this.ops.push(["Z"]); } }
const ops = (p: unknown) => (p as PathLog).ops;
function canvasLog() {
  const log: Op[] = [], state: Record<string, unknown> = {};
  const g = new Proxy(state, {
    get: (_, k: string) => (k === "measureText" ? (t: string) => ({ width: t.length * 12 }) : k in state ? state[k]
      : (...a: unknown[]) => { log.push([k, ...a, { fill: state.fillStyle, stroke: state.strokeStyle }]); }),
    set: (_, k: string, v) => { state[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const of = (name: string) => log.filter((o) => o[0] === name);
  return { g, of, painted: (path: unknown) => { const o = log.find((l) => l[0] === "fill" && l[1] === path); return o?.[o.length - 1] as { fill: string } | undefined; } };
}
const view = (k: number): PlanView => ({ x: -120, y: -120, kx: k, ky: k, w: 240 * k, h: 240 * k, dpr: 1 });

beforeEach(() => { vi.stubGlobal("Path2D", PathLog); });

describe("planModel", () => {
  it("북쪽이 위로 오게 뒤집고, 그림 범위를 미터로 잰다", () => {
    const m = planModel(sceneFixture());
    expect(m.box).toEqual([-100, -100, 100, 100]);
    expect(ops(m.shops)[0]).toEqual(["M", 0, -10]);
    expect(m.within(0, 0)).toBe(true);
    expect(m.within(300, 0)).toBe(false);
  });

  it("벽 글자대로 변을 나눈다 — 2 길 쪽, 0 옆 건물에 붙음, 1 보통", () => {
    const m = planModel(sceneFixture()), lines = (p: unknown) => ops(p).filter((o) => o[0] === "L").length;
    expect([lines(m.street), lines(m.joined), lines(m.wall)]).toEqual([2, 2, 4]);
    expect(ops(m.street).slice(0, 2)).toEqual([["M", 0, -10], ["L", 12, -10]]);
  });

  it("높이를 모르는 주변 건물은 따로 칠한다", () => {
    const m = planModel(sceneFixture()), { g, painted } = canvasLog();
    paintPlan(g, m, view(1));
    expect(ops(m.others)).toHaveLength(5);
    expect(painted(m.others)?.fill).toBe(PLAN_COLOR.other);
    expect(painted(m.flats)?.fill).toBe(PLAN_COLOR.flat);
    expect(painted(m.shops)?.fill).toBe(PLAN_COLOR.shop);
  });
});

describe("paintPlan", () => {
  it("멀리서는 횡단보도를 노란 점으로, 가까이서는 실제 폭의 줄무늬와 차선으로 그린다", () => {
    const far = canvasLog(), near = canvasLog(), m = planModel(sceneFixture());
    paintPlan(far.g, m, view(1));
    paintPlan(near.g, m, view(2.1));
    expect(far.of("arc")).toHaveLength(1);
    expect(near.of("arc")).toHaveLength(0);
    // 반폭 6m — 0.95m 마다 한 줄
    expect(near.of("moveTo").length).toBe(12);
    expect(near.of("stroke").some((o) => o[1] === m.lanes.yellow)).toBe(true);
    expect(far.of("stroke").some((o) => o[1] === m.lanes.yellow)).toBe(false);
  });

  it("길 이름은 그림 범위 안에만 적고, 아주 멀리서는 적지 않는다", () => {
    const m = planModel(sceneFixture()), at = (k: number) => { const c = canvasLog(); paintPlan(c.g, m, view(k)); return c.of("fillText").map((o) => o[1]); };
    expect(at(1)).toEqual(["큰길"]);      // 「샛길」은 동쪽 300m — 범위 밖
    expect(at(0.3)).toEqual([]);
  });

  it("Platform 에서는 건물을 땅보다 조금 밝은 면과 옅은 선으로 물리고, 벽의 파랑 · 빨강을 뺀다(2026-12-25 사용자 요청)", () => {
    const m = planModel(sceneFixture()), full = canvasLog(), soft = canvasLog(), lines = ({ of }: typeof full) => of("stroke").map((o) => (o[o.length - 1] as { stroke: string }).stroke);
    paintPlan(full.g, m, view(1));
    paintPlan(soft.g, m, view(1), undefined, true);
    expect(lines(full)).toEqual(expect.arrayContaining([PLAN_COLOR.street, PLAN_COLOR.joined, PLAN_COLOR.wall]));
    expect(new Set(lines(soft).slice(0, 3))).toEqual(new Set([PLAN_COLOR.softLine]));
    for (const strong of [PLAN_COLOR.street, PLAN_COLOR.joined, PLAN_COLOR.wall, PLAN_COLOR.otherLine]) expect(lines(soft)).not.toContain(strong);
    expect([m.shops, m.others, m.flats].map((p) => soft.painted(p)?.fill)).toEqual([PLAN_COLOR.softShop, PLAN_COLOR.softOther, PLAN_COLOR.softOther]);
  });

  it("범위 밖을 칠하지 않게 둥근 테두리로 자른다", () => {
    const { g, of } = canvasLog(), m = planModel(sceneFixture());
    paintPlan(g, m, view(1));
    expect(of("clip")[0][1]).toBe(m.edge);
  });
});

describe("paintShops — 네이버 지도 위에 얹는 조사한 상가", () => {
  it("상가만 흰 면과 가는 테두리로 그린다 — 도로 · 주변 건물 · 길 이름은 네이버의 것을 비워 둔다", () => {
    const file = sceneFixture(), { g, of, painted } = canvasLog();
    paintShops(g, file, view(1));
    expect(of("fill")).toHaveLength(1); expect(of("stroke")).toHaveLength(1);
    const path = of("fill")[0][1];
    expect(painted(path)?.fill).toBe(PLAN_COLOR.shop);
    expect(ops(path)).toHaveLength(file.B.reduce((n, [line]) => n + line.length / 2 + 1, 0));   // 꼭짓점마다 하나, 닫기 하나
    expect(of("stroke")[0][of("stroke")[0].length - 1]).toMatchObject({ stroke: PLAN_COLOR.shopLine });
    for (const none of ["fillText", "clip", "fillRect"]) expect(of(none)).toEqual([]);
  });

  it("테두리는 멀수록 가늘고 가까워도 1px 을 넘지 않는다", () => {
    const width = (k: number) => { const c = canvasLog(); paintShops(c.g, sceneFixture(), view(k)); return (c.g.lineWidth as number) * k; };
    expect(width(0.2)).toBeLessThan(0.6);
    expect(width(0.2)).toBeLessThan(width(0.6));
    expect(width(5)).toBeCloseTo(1);
  });
});
