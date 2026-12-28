/** 3D 위 이름표 — 무엇을 적고 어디에 두는가. 엔진은 좌표만 돌려주는 모의다 */
import { describe, expect, it } from "vitest";
import type { Engine } from "./engine";
import type { FloorVacancyUnit } from "@/lib/api";
import { sceneDistrict } from "@/lib/sceneGeo";
import { dotRadius, vacancyMarks, type VacancyMark } from "@/lib/vacancyMarks";
import { sceneFixture } from "@/test/sceneFixture";
import { POLES } from "./flags";
import { cityLabels, dotAt, drawLabels, flagAt, placeLabels, roadLabels, sizeLabels, type SceneLabel } from "./labels";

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

describe("빈 층 딱지", () => {
  const mark = (k: number): VacancyMark => ({ id: `b${k}`, k, x: 0, y: 0, ring: [], levels: [1], guess: [], sure: true });
  const flag = (x: number, y: number, over: object = {}): SceneLabel => ({ kind: "flag", near: false, text: "12", guess: "", sure: true, marks: [mark(1)], foot: [x, -y, 0], up: 0, ...over });
  const roof = (m: VacancyMark) => [13.2, 6.6][m.k] ?? 20;
  /** 발치에서 딱지 아래 끝까지 — 깃대 길이와 같다 */
  const poleOf = (n: HTMLElement) => n.style.getPropertyValue("--pole");

  it("길 이름 다음에, 상권 자료의 빈 층을 그 건물 지붕 높이에 — 멀리서는 묶어 세고 다가가면 층을 적는다", () => {
    const unit = (building: string, floor: number) => ({ id: `vu-${building}-${floor}`, building_id: building, n: building, floor, floor_label: `${floor}층`, certainty: "confirmed" }) as FloorVacancyUnit;
    const district = sceneDistrict(sceneFixture(), [unit("b1", 1), unit("b1", 2), unit("b2", 3)], "시험");
    const at = (scale: number) => cityLabels(engine({ city: { roads: [], roof }, district, scale, cur: { az: 180, el: 45 } }), false);
    expect(at(0.7)).toMatchObject([{ kind: "flag", text: "3", near: false, foot: [6, 15, 13.2] }]);
    expect(at(4)).toMatchObject([{ text: "1·2층", near: true, foot: [6, 15, 13.2] }, { text: "3층", near: true, foot: [17, 15, 6.6] }]);
    const roads = cityLabels(engine({ city: { ...(engine().city as object), roof }, district, scale: 0.7, cur: { az: 180, el: 45 } }), false);
    expect(roads.map((l) => l.kind)).toEqual(["road", "road", "flag"]);
  });
  it("숫자와 층, 확인과 추정이 다른 모양이다. 상권을 볼 때만 선다", () => {
    const items = [flag(100, 100), flag(300, 100, { near: true, text: "", guess: "1·2층 추정", sure: false })];
    const nodes = layer(engine({ view: "city" }), items);
    expect(nodes.map((n) => [n.className, n.textContent, n.style.visibility])).toEqual([["sl-flag", "12", ""], ["sl-flag is-near is-guess", "1·2층 추정", ""]]);
    expect(layer(engine(), items).every((n) => n.style.visibility === "hidden")).toBe(true);
  });
  it("한 건물의 확정 층과 추정 층은 서로 다른 칸에 적는다", () => {
    const [n] = layer(engine({ view: "city" }), [flag(100, 100, { near: true, text: "3·9층", guess: "1·2층 추정" })]);
    expect([...n.children].map((c) => [c.tagName, c.textContent])).toEqual([["B", "3·9층"], ["I", "1·2층 추정"]]);
  });
  it("지붕 위에 깃대를 세워 올린다. 겹치면 뒤에 온 것이 높이 서고, 긴 깃대는 남의 숫자 뒤로 지나간다", () => {
    const [a, b] = layer(engine({ view: "city" }), [flag(100, 100), flag(104, 92)]);
    expect([poleOf(a), poleOf(b)]).toEqual([`${POLES[0]}px`, `${POLES[1]}px`]);
    expect(a.style.transform.replace(/\s/g, "")).toBe(`translate(100px,${100 - POLES[0]}px)translate(-50%,-100%)`);
    expect(Number(a.style.zIndex)).toBeGreaterThan(Number(b.style.zIndex));
  });
  it("깃대는 아래에 선 딱지의 글자를 가르지 않는다 — 아래 딱지의 깃대가 더 길어도 뒤로 지나간다", () => {
    const [, below, above] = layer(engine({ view: "city" }), [flag(100, 140), flag(110, 141), flag(104, 100)]);
    expect([poleOf(below), poleOf(above)]).toEqual([`${POLES[2]}px`, `${POLES[1]}px`]);
    expect(Number(below.style.zIndex)).toBeGreaterThan(Number(above.style.zIndex));
  });
  it("점 위에 설 때는 점의 크기만큼 더 올라간다 — 깃대가 점 위에서 시작한다", () => {
    const [n] = layer(engine({ view: "city" }), [flag(100, 100, { up: 6 })]);
    expect(poleOf(n)).toBe(`${POLES[0]}px`);
    expect(n.style.transform.replace(/\s/g, "")).toBe(`translate(100px,${100 - 6 - POLES[0]}px)translate(-50%,-100%)`);
  });
  it("앞 건물의 딱지가 뒤에 선 점을 덮으면 깃대를 높여 비킨다 — 제 점은 비킬 일이 없다", () => {
    const dot: VacancyMark = { id: "none", k: -1, x: 109, y: -82, ring: [], levels: [1], guess: [], sure: true };
    const city = (marks: VacancyMark[]) => layer(engine({ view: "city", scale: 1, city: { roads: [], roof: () => 0 } }), [flag(100, 100), flag(400, 100, { marks })]).map(poleOf);
    expect(city([mark(2)])).toEqual([`${POLES[0]}px`, `${POLES[0]}px`]);
    expect(city([dot])).toEqual([`${POLES[1]}px`, `${POLES[0]}px`]);
    const [own] = layer(engine({ view: "city", scale: 1, city: { roads: [], roof: () => 0 } }), [flag(109, 82, { marks: [dot], up: dotRadius(1) })]);
    expect(poleOf(own)).toBe(`${POLES[0]}px`);
  });
  it("건물마다 층을 적을 때는 앞에 선 건물부터 자리를 준다", () => {
    const [back, front] = layer(engine({ view: "city" }), [flag(100, 100, { near: true }), flag(100, 108, { near: true })]);
    expect(poleOf(front)).toBe(`${POLES[0]}px`);
    expect(poleOf(back)).not.toBe(poleOf(front));
  });
  it("누른 자리의 딱지를 찾는다 — 걷은 딱지와 다른 이름표는 건너뛴다", () => {
    const items: SceneLabel[] = [{ kind: "road", text: "큰길", a: [0, 0], b: [1, 0] }, flag(100, 100), flag(100, 100)];
    const box = document.createElement("div");
    drawLabels(box, items);
    const at = (n: Element, x: number, y: number) => { n.getBoundingClientRect = () => ({ left: x, right: x + 24, top: y, bottom: y + 20 }) as DOMRect; };
    [...box.children].forEach((n) => at(n, 50, 40));
    (box.children[2] as HTMLElement).style.visibility = "hidden";
    expect(flagAt(box, items, 60, 50)).toBe(items[1]);
    expect(flagAt(box, items, 80, 50)).toBeNull();
    expect(flagAt(box, items, 80, 50, 8)).toBe(items[1]);
  });
});

describe("건물 모양 자료가 없는 점", () => {
  const unit = (building: string, lng: number) => ({ id: `vu-${building}`, building_id: building, n: building, floor: 1, floor_label: "1층", certainty: "confirmed", lat: 37.52, lng }) as FloorVacancyUnit;
  const district = sceneDistrict(sceneFixture(), [unit("b1", 127.02), unit("none", 127.02), unit("far", 127.03)], "시험"), [, far, none] = vacancyMarks(district);
  const city = (over: object = {}) => engine({ view: "city", scale: 1, district, city: { roads: [], roof: () => 20 }, ...over });
  it("눌러야 할 자리는 점이 보이는 자리다 — 머리 높이에서, 보이는 크기에 여유를 더해", () => {
    const r = dotRadius(1);     // 점은 원점에 있고 머리는 20m 위라 화면의 (0, −20)에 보인다
    expect(dotAt(city(), 0, -20)).toBe(none);
    expect(dotAt(city(), r + 1, -20)).toBe(none);
    expect(dotAt(city(), r + 6, -20)).toBeNull();
    expect(dotAt(city(), r + 6, -20, 8)).toBe(none);
    expect(dotAt(city(), 0, 0)).toBeNull();
    expect(dotAt(city(), Math.round(far.x), -20)).toBe(far);
  });
  it("모양이 있는 건물은 여기서 찾지 않고, 화면 밖의 점은 눌리지 않는다", () => {
    const b1 = vacancyMarks(district)[0];
    expect(dotAt(city(), b1.x, -b1.y - 20)).toBeNull();
    expect(dotAt(city({ project: () => ({ x: 0, y: -20, ok: false }) }), 0, -20)).toBeNull();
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
