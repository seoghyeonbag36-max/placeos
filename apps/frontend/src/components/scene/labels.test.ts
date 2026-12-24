/** 3D 위 이름표 — 무엇을 적고 어디에 두는가. 엔진은 좌표만 돌려주는 모의다 */
import { describe, expect, it } from "vitest";
import type { Engine } from "./engine";
import { drawLabels, placeLabels, roadLabels, sizeLabels, type SceneLabel } from "./labels";

/** 화면 좌표 = (x, -y - 높이) — 위에서 내려다본 셈이다 */
const engine = (over: object = {}) => ({
  view: "bld", mode: "out", lv: 1, apart: 0, cur: { az: 180 },
  project: (x: number, y: number, h: number) => ({ x, y: -y - h, ok: true }),
  step: () => 4,
  hero: { mid: [50, -80], H: 20, front: [0, -1], ring: [[40, -90], [60, -90], [60, -70], [40, -70]], floors: [{ lv: 1, h: 3, y0: 0, grp: { position: { y: 0 } } }] },
  city: { roads: [{ n: "큰길", w: 20, p: [[0, 0], [10, 0], [110, 0]] }, { n: "큰길", w: 20, p: [[0, 5], [20, 5]] }, { n: "", w: 30, p: [[0, 0], [500, 0]] }, { n: "샛길", w: 5, p: [[0, 9], [50, 9]] }] },
  ...over,
}) as unknown as Engine;
const layer = (e: Engine, items: SceneLabel[], top?: number, bottom?: number) => {
  const box = document.createElement("div");
  drawLabels(box, items);
  placeLabels(e, box, items, top, bottom);
  return [...box.children] as HTMLElement[];
};
const place: SceneLabel = { kind: "building", title: "<b>보배</b>빌딩", sub: "2층, 빈 층", vacant: true };

describe("길 이름", () => {
  it("같은 이름은 넓고 긴 토막 하나에만, 이름 없는 길은 적지 않는다 — 자리는 그 길의 가운데 토막이다", () => {
    expect(roadLabels(engine(), 5)).toEqual([
      { kind: "road", text: "큰길", a: [10, 0], b: [110, 0] }, { kind: "road", text: "샛길", a: [0, 9], b: [50, 9] },
    ]);
    expect(roadLabels(engine(), 1)).toHaveLength(1);
  });
  it("비스듬한 길에서도 글자 한가운데가 길 위에 선다 — 가운데로 옮긴 다음에 돌린다", () => {
    const [n] = layer(engine({ view: "city" }), [{ kind: "road", text: "비탈길", a: [0, 0], b: [100, -100] }]);
    expect(n.style.transform.replace(/\s/g, "")).toBe("translate(50px,49px)translate(-50%,-50%)rotate(45deg)");
  });
  it("상권을 볼 때만 보이고, 먼저 적은 이름과 붙으면 적지 않는다", () => {
    const items = roadLabels(engine(), 5);
    expect(layer(engine({ view: "city" }), items).map((n) => n.style.visibility)).toEqual(["", "hidden"]);
    expect(layer(engine(), items).every((n) => n.style.visibility === "hidden")).toBe(true);
  });
});

describe("고른 건물", () => {
  it("대장에서 온 이름은 글로만 넣는다", () => {
    const [n] = layer(engine(), [place]);
    expect(n.querySelector("b")!.textContent).toBe("<b>보배</b>빌딩");
    expect(n.className).toBe("sl-building is-vacant");
  });
  it("위쪽 단추 아래에 머물고, 실내와 눈높이에서는 걷는다", () => {
    expect(layer(engine(), [place])[0].style.transform).toContain("translate(50px,57.4px)");
    expect(layer(engine(), [place], 120)[0].style.transform).toContain("translate(50px,120px)");
    expect(layer(engine({ mode: "in" }), [place])[0].style.visibility).toBe("hidden");
    expect(layer(engine({ mode: "eye" }), [place])[0].style.visibility).toBe("hidden");
  });
  it("층 이름은 층을 벌렸을 때만, 치수는 실내에서만 보인다", () => {
    const floor: SceneLabel = { kind: "floor", lv: 1, text: "1F", vacant: false, chosen: true };
    const sizes = sizeLabels(engine());
    expect(sizes.map((s) => s.kind === "size" && s.text)).toEqual(["20.0m", "20.0m"]);
    expect(layer(engine(), [floor, ...sizes]).map((n) => n.style.visibility)).toEqual(["hidden", "hidden", "hidden"]);
    expect(layer(engine({ mode: "apart", apart: 1 }), [floor])[0].style.visibility).toBe("");
    expect(layer(engine({ mode: "in" }), sizes)[0].style.width).toBe("20px");
  });
  it("층이 글보다 촘촘하게 보이면 층 이름이 겹치지 않는다 — 고른 층과 빈 층은 남는다", () => {
    const lvs = Array.from({ length: 14 }, (_, i) => 14 - i), base = engine().hero!;
    const tall = { ...base, floors: lvs.map((lv) => ({ lv, h: 4, y0: 0, grp: { position: { y: lv * 6 } } })) };
    const items = lvs.map((lv): SceneLabel => ({ kind: "floor", lv, text: `${lv}F`, vacant: lv === 6 || lv === 5, chosen: lv === 8 }));
    const seen = layer(engine({ mode: "apart", apart: 1, hero: tall }), items).filter((n) => n.style.visibility !== "hidden");
    expect(seen.map((n) => n.textContent)).toEqual(expect.arrayContaining(["8F", "6F", "5F"]));
    const ys = seen.map((n) => Number(/,(-?[\d.]+)px/.exec(n.style.transform)![1]));
    ys.slice(1).forEach((y, i) => expect(y - ys[i]).toBeGreaterThanOrEqual(20));
  });
  it("아래 단추에 걸리는 층 이름은 적지 않는다 — 고른 층과 빈 층은 적는다", () => {
    const base = engine().hero!, at = (lv: number) => ({ lv, h: 4, y0: 0, grp: { position: { y: lv * 30 } } });
    const low = engine({ mode: "apart", apart: 1, hero: { ...base, floors: [at(2), at(1)] } });
    const items = (vacant: boolean): SceneLabel[] => [2, 1].map((lv) => ({ kind: "floor", lv, text: `${lv}F`, vacant: vacant && lv === 1, chosen: lv === 2 }));
    const y1 = 70 - 30 - 1.3, shown = (v: boolean, bottom?: number) => layer(low, items(v), 0, bottom).map((n) => n.style.visibility);
    expect(shown(false)).toEqual(["", ""]);
    expect(shown(false, y1 + 5)).toEqual(["", "hidden"]);
    expect(shown(true, y1 + 5)).toEqual(["", ""]);
  });
  it("층을 벌렸는데 위가 좁으면 건물 이름표를 걷는다 — 위층을 덮는다", () => {
    const apart = { mode: "apart", apart: 1 };
    expect(layer(engine(apart), [place])[0].style.visibility).toBe("");
    expect(layer(engine(apart), [place], 90)[0].style.visibility).toBe("");
    expect(layer(engine(apart), [place], 120)[0].style.visibility).toBe("hidden");
  });
});
