/** 「3D 트윈으로 보기」 창의 이름표 — 두 장면이 같은 글을 붙인다 */
import { describe, expect, it } from "vitest";
import type { TwinFloor } from "@/lib/api";
import { planLayout, type Point } from "@/lib/twinGeometry";
import { floorLabel, planLabels, settleFloorTags, type FloorTagAt } from "./twinLabels";

const floor = (over: Partial<TwinFloor> = {}): TwinFloor => ({
  lv: 4, label: "4F", status: "vacant_confirmed", rule_kind: "vacant", area_m2: 200, area_source: null, purps: null,
  rent_est_manwon: null, rent_per_pyeong: null, unit_id: null, units: null, ...over,
});
const est = { m2: 129.4, low: 110, high: 150, ratio: 0.65, basis: "추정" };
const ring: Point[] = [[0, 0], [20, 0], [20, 10], [0, 10]];
const input = { unit: "m2" as const, cut: 2, plate: 200, mid: [10, 5] as Point, front: null };
const texts = (fl: TwinFloor, opts = {}, more = {}) => planLabels(fl, planLayout(ring, fl.units ?? [], fl.area_m2, opts), { ...input, ...more }).map((l) => l.full);

describe("층 라벨의 글", () => {
  it("전유부 합은 그대로, 추정은 「약」을 붙인다", () => {
    const measured = floor({ units: [{ ho: "401", area_m2: 80, purps: null }, { ho: "402", area_m2: 40, purps: null }] });
    expect(floorLabel(measured, "m2", true, false)).toBe("4F · 공실확정 · 전용 120㎡");
    expect(floorLabel(floor({ excl_est: est }), "m2", true, false)).toBe("4F · 공실확정 · 전용 약 129㎡");
    expect(floorLabel(floor({ excl_est: est }), "py", true, false)).toBe("4F · 공실확정 · 전용 약 39.0평");
  });
  it("층을 벌리지 않았거나 자료가 없으면 넓이를 적지 않고, 좁은 화면은 층 이름만 적는다", () => {
    expect(floorLabel(floor({ excl_est: est }), "m2", false, false)).toBe("4F · 공실확정");
    expect(floorLabel(floor(), "m2", true, false)).toBe("4F · 공실확정");
    expect(floorLabel(floor({ excl_est: est }), "m2", false, true)).toBe("4F");
  });
});

describe("층 라벨의 자리", () => {
  const tag = (lv: number, rank: number, y: number): FloorTagAt => {
    const el = document.createElement("div");
    return { tag: { el, w: 60, h: 20 }, lv, right: 300, left: 100, y, rank };
  };
  const top = (c: FloorTagAt) => Number(/, (-?[\d.]+)px/.exec(c.tag.el.style.transform)?.[1]);
  /** 위층부터 `step` px 씩 내려가는 층들 — 고른 층은 3, 빈 층은 2 */
  const stack = (n: number, step: number, rank: Record<number, number>) =>
    Array.from({ length: n }, (_, i) => tag(n - i, rank[n - i] ?? 1, 100 + i * step));
  it("위에서 내려다봐 한 층이 라벨보다 낮으면 위아래로 벌려 모든 층을 보인다", () => {
    const list = stack(5, 18, { 5: 3, 2: 2, 1: 2 });
    settleFloorTags(list, [], 500, 400);
    expect(list.map((t) => t.tag.el.hidden)).toEqual([false, false, false, false, false]);
    const ys = list.map(top);
    ys.slice(1).forEach((y, i) => expect(y - ys[i]).toBeGreaterThanOrEqual(22));          // 겹치지 않고 층 순서도 그대로
    list.forEach((t, i) => expect(Math.abs(ys[i] + 10 - t.y)).toBeLessThanOrEqual(23));   // 제 층에서 한 줄 넘게 벗어나지 않는다
  });
  it("벌려도 좁으면 고른 층 · 빈 층부터 남긴다", () => {
    const list = stack(12, 6, { 9: 3, 8: 2, 1: 2 });
    settleFloorTags(list, [], 500, 400);
    const seen = list.filter((t) => !t.tag.el.hidden).map((t) => t.lv);
    expect(seen).toEqual(expect.arrayContaining([9, 8, 1]));
    expect(seen.length).toBeLessThan(12);
    const ys = list.filter((t) => !t.tag.el.hidden).map(top);
    ys.slice(1).forEach((y, i) => expect(y - ys[i]).toBeGreaterThanOrEqual(22));
  });
  it("층 사이가 넉넉하면 제 층 높이에 그대로 둔다", () => {
    const list = stack(4, 40, { 2: 3 });
    settleFloorTags(list, [], 500, 400);
    expect(list.map(top)).toEqual([90, 130, 170, 210]);
  });
  it("고른 층은 오른쪽이 막히면 건물 왼쪽에라도 단다", () => {
    const [chosen, other] = [tag(4, 3, 100), tag(3, 1, 100)], wall = { l: 0, t: 90, r: 500, b: 110, ctl: false };
    settleFloorTags([chosen], [{ ...wall, l: 280 }], 500, 400);
    expect(chosen.tag.el.style.transform).toBe("translate(40.0px, 90.0px)");
    settleFloorTags([other], [{ ...wall, l: 280 }], 500, 400);
    expect(other.tag.el.hidden).toBe(true);
  });
});

describe("층 안의 글", () => {
  it("전용면적 자료가 없으면 칸을 지어내지 않고 없다고 적는다", () => {
    expect(texts(floor())).toEqual(["전용면적 자료 없음 · 층 바닥 200㎡"]);
  });
  it("추정한 넓이에는 추정이라고, 모르는 앞면은 적지 않는다", () => {
    const t = texts(floor({ excl_est: est }), { lease: { excl: 129.4 } }).join("\n");
    expect(t).not.toContain("전면");
    const seen = texts(floor({ excl_est: est }), {}, { front: { name: "시험로", dir: [0, -1], edge: [10, 0] } }).join("\n");
    expect(seen).toContain("시험로");
  });
});
