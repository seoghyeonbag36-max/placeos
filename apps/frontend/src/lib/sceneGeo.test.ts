/** 상권 그림 자료 읽기 — 3D 와 지도가 같이 쓰는 규칙 */
import { describe, expect, it } from "vitest";
import type { BuildingTwin, FloorVacancyUnit } from "@/lib/api";
import { sceneFixture } from "@/test/sceneFixture";
import { dec, firstFloor, ringM2, roadOfAddress, sceneBuilding, sceneDistrict, sceneIndex, splitStep, splitTilt, toLatLng, toLocal, unitsByBuilding, vacantBuildings, vacantDots, WALL_CUT } from "./sceneGeo";

const unit = (building_id: string, floor: number, certainty: "confirmed" | "probable", bld_floors = 3) =>
  ({ building_id, floor, certainty, bld_floors, area_m2: 80, purps: "소매점" }) as unknown as FloorVacancyUnit;
const twin = (over: Partial<BuildingTwin> = {}): BuildingTwin => ({
  id: "b1", name: "보배빌딩", road_addr: "서울 강남구 큰길 1", lat: 37.52, lng: 127.02,
  ring: [[37.52, 127.02], [37.52, 127.0201], [37.5201, 127.0201], [37.5201, 127.02], [37.52, 127.02]],
  floors_above: 3, floors_below: 1, height_m: null, approval_date: "20180131", neighbors: [], sources: [], notes: [],
  floors: [{ lv: 2, status: "occupied", area_m2: 100, purps: "음식점", units: null }, { lv: 1, status: "vacant_confirmed", area_m2: 120, purps: null, units: null }],
  ...over,
}) as unknown as BuildingTwin;

describe("좌표", () => {
  it("0.1m 차이 정수를 미터로 풀고, 위경도와 오간다", () => {
    expect(dec([10, 20, 5, -5])).toEqual([[1, 2], [1.5, 1.5]]);
    const o = [37.52, 127.02] as const, [lat, lng] = toLatLng(o, 120, -45), [x, y] = toLocal(o, lat, lng);
    expect(x).toBeCloseTo(120, 6); expect(y).toBeCloseTo(-45, 6);
    expect(ringM2([[0, 0], [10, 0], [10, 5], [0, 5]])).toBe(50);
  });
});

describe("빈 층을 도시 모형에 옮기기", () => {
  it("건물별로 모으고, 같은 층이 두 번 오면 확정을 남기고, 그림 자료에 없는 건물은 뺀다", () => {
    const got = vacantBuildings(sceneFixture(), [unit("b2", 1, "probable"), unit("b1", 2, "probable"), unit("b1", 2, "confirmed"), unit("b1", 5, "probable"), unit("none", 1, "confirmed")]);
    expect(got.map((b) => b.k)).toEqual([0, 1]);
    expect(got[0].floors.map((f) => [f.lv, f.st])).toEqual([[2, 0], [5, 1]]);
    expect(got[0].above).toBe(5);     // 대장 층수(3)보다 높은 빈 층이 있으면 그만큼 세운다
  });
  it("그림 자료에 없는 건물의 빈 층은 자리와 층만 따로 모은다 — 지도와 3D 가 점으로 찍는다", () => {
    const [lat, lng] = toLatLng([37.52, 127.02], 30, -20), at = (u: FloorVacancyUnit) => ({ ...u, lat, lng });
    const units = [at(unit("none", 4, "probable")), unit("b1", 1, "confirmed"), at(unit("none", 1, "probable")), at(unit("none", 1, "confirmed"))];
    const [dot, ...rest] = vacantDots(sceneFixture(), units);
    expect(rest).toEqual([]);
    expect(dot).toMatchObject({ id: "none", above: 4 });
    expect(dot.floors.map((f) => [f.lv, f.st])).toEqual([[4, 1], [1, 0]]);
    expect(dot.x).toBeCloseTo(30, 6); expect(dot.y).toBeCloseTo(-20, 6);
  });
  it("자리를 모르거나 어느 건물인지 모르면 찍지 않는다. 같은 자료면 늘 같은 차례다", () => {
    const at = (u: FloorVacancyUnit) => ({ ...u, lat: 37.52, lng: 127.02 });
    expect(vacantDots(sceneFixture(), [unit("none", 1, "confirmed"), at({ ...unit("none", 1, "confirmed"), building_id: null })])).toEqual([]);
    const two = [at(unit("n2", 1, "confirmed")), at(unit("n1", 1, "confirmed"))];
    expect(vacantDots(sceneFixture(), two).map((d) => d.id)).toEqual(["n1", "n2"]);
    expect(vacantDots(sceneFixture(), [...two].reverse()).map((d) => d.id)).toEqual(["n1", "n2"]);
  });
  it("말풍선이 쓰는 목록은 건물 id 로 찾는다 — 그림 자료에 없는 건물도 나온다", () => {
    const units = [unit("b1", 1, "confirmed"), unit("none", 2, "confirmed"), unit("b1", 3, "probable")], by = unitsByBuilding(units);
    expect([...by.keys()]).toEqual(["b1", "none"]);
    expect(by.get("b1")).toEqual([units[0], units[2]]);
  });
  it("같은 자료면 같은 객체를 준다 — 3D 가 도시를 다시 짓지 않게", () => {
    const file = sceneFixture(), units = [unit("b1", 1, "confirmed")];
    expect(sceneDistrict(file, units, "가")).toBe(sceneDistrict(file, units, "나"));
    expect(sceneDistrict(file, [...units], "가")).not.toBe(sceneDistrict(file, units, "가"));
  });
});

describe("서버 트윈 → 3D 건물", () => {
  it("층 상태와 연도를 옮기고, 모르는 것은 비워 둔다", () => {
    const b = sceneBuilding(sceneFixture(), twin())!;
    expect(b).toMatchObject({ k: 0, above: 3, below: 1, h: null, year: 2018, road: "큰길", lifts: 0 });
    expect(b.floors.map((f) => [f.lv, f.st, f.purps])).toEqual([[2, 2, "음식점"], [1, 0, ""]]);
  });
  it("그림 자료에 없는 건물이면 null — 종전 3D 화면으로 물러난다", () => {
    expect(sceneBuilding(sceneFixture(), twin({ id: "b9" }))).toBeNull();
    expect([sceneIndex(sceneFixture(), "b2"), sceneIndex(sceneFixture(), "b9"), sceneIndex(sceneFixture(), null)]).toEqual([1, -1, -1]);
  });
  it("도로 대조를 받지 않은 응답은 주소에서 길 이름을 읽는다", () => {
    expect(roadOfAddress("서울특별시 강남구 압구정로10길 21")).toBe("압구정로10길");
    expect(roadOfAddress("서울특별시 중구 퇴계로 지하 12")).toBe("퇴계로");
    expect(roadOfAddress("서울 강남구 신사동 535-14")).toBeNull();
    expect(roadOfAddress(null)).toBeNull();
  });
});

describe("층을 띄우는 높이", () => {
  it("넓은 건물일수록 더 띄운다 — 자른 벽 위로 아래층 바닥이 보이게", () => {
    const [small, wide, mall] = [splitStep(105, 6), splitStep(404, 6), splitStep(5000, 6)];
    expect(small).toBeGreaterThan(3.2);
    expect(wide).toBeGreaterThan(small + 1);
    expect(mall).toBe(9);
  });
  it("층이 많으면 한 화면에 들게 줄이되, 벽보다 낮아지지 않는다", () => {
    expect(splitStep(370, 15) * 15).toBeLessThanOrEqual(70);
    expect(splitStep(370, 15)).toBeGreaterThan(4);
    for (const n of [20, 40, 80]) expect(splitStep(370, n)).toBeGreaterThanOrEqual(WALL_CUT + 1.2);
  });
  it("넓은 바닥은 낮게 내려다본다 — 위층이 아래층을 가리지 않게, 20~33도 안에서", () => {
    const tilt = (area: number, floors: number) => splitTilt(area, splitStep(area, floors));
    expect(tilt(105, 6)).toBeGreaterThan(tilt(404, 6));
    for (const a of [20, 105, 370, 5000]) for (const n of [2, 6, 15, 40]) {
      expect(tilt(a, n)).toBeGreaterThanOrEqual(20);
      expect(tilt(a, n)).toBeLessThanOrEqual(33);
    }
  });
});

describe("처음 보여 줄 층", () => {
  const f = (lv: number, status: string) => ({ lv, status }) as never as { lv: number; status: "occupied" };
  it("확정 공실, 추정 공실, 1층, 맨 위 순서다", () => {
    expect(firstFloor([f(3, "vacant_probable"), f(2, "vacant_confirmed"), f(1, "occupied")])?.lv).toBe(2);
    expect(firstFloor([f(3, "vacant_probable"), f(1, "occupied")])?.lv).toBe(3);
    expect(firstFloor([f(3, "occupied"), f(1, "occupied")])?.lv).toBe(1);
    expect(firstFloor([f(4, "occupied"), f(2, "occupied")])?.lv).toBe(4);
    expect(firstFloor([])).toBeNull();
  });
});
