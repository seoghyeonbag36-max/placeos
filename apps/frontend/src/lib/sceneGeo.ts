/**
 * 상권 그림 자료(`GET /commercial-districts/{id}/scene`)를 읽는 한 곳 — **3D 트윈과 지도가 같은 자료로 그린다**(2026-12-24).
 * 파일 모양과 한계는 `data/pipelines/build_scene_geo.py` 머리말에 있다.
 *
 * ⚠ three 를 import 하지 않는다 — 지도 화면이 3D 청크를 끌어오지 않게(3D 는 `components/scene/engine.ts` 부터다).
 * 좌표: 원점 `o` 에서 x = 동(+), y = 북(+), 0.1m 정수이고 앞 점과의 차이로 적혀 있다. `dec` 가 미터로 푼다.
 */
import { getBuildingTwin, getDistrictScene, getFloorVacancies, type BuildingTwin, type FloorVacancyUnit, type TwinFloorStatus } from "@/lib/api";
import { frontRoad, M_PER_LAT, ringToLocal } from "@/lib/twinGeometry";

/** 0.1m 정수 · 앞 점과의 차이로 적은 점 줄 */
export type PackedLine = number[];
/** [바깥 테두리, 구멍…] */
export type PackedArea = PackedLine[];
/** [이름 자리, 등급 자리(ROAD_CLASSES), 폭×10, 한쪽 보도×10, 방향(0 양방향 · 1/2 상하행이 나뉜 한쪽 · 3 일방), 선] */
export type PackedRoad = [name: number, cls: number, width: number, walk: number, dir: number, line: PackedLine];

export interface SceneFile {
  v: number; id: string; release: string; built_at: string;
  /** 원점 [위도, 경도] */
  o: [number, number];
  names: string[];
  /** 상가 건물 id — `B` 와 같은 차례 */
  ids: string[];
  /** 상가 건물 [외곽선, 높이×10, 벽 글자(변마다 0 옆 건물에 붙음 · 1 보통 · 2 길 쪽)] */
  B: [PackedLine, number, string][];
  /** 상가가 아닌 주변 건물 [외곽선, 높이×10(모르면 0)] */
  X: [PackedLine, number][];
  /** 차도를 뺀 땅 · 골목 · 보도 */
  P: PackedArea[]; A: PackedArea[]; W: PackedArea[];
  park: PackedArea[]; wood: PackedArea[]; pitch: PackedArea[]; water: PackedArea[];
  tree: [number, number][];
  /** 네모 땅 · 둥근 그림 범위 · 실측 범위 */
  G: PackedLine; edge: PackedLine[]; H: PackedLine[];
  rd: PackedRoad[];
  /** 가운데 선이 이어지는 구간 [길, 시작×10, 끝×10] */
  mk: [number, number, number][];
  /** 횡단보도 [x×10, y×10, 각도, 반폭×10] */
  cx: [number, number, number, number][];
}
/** 그림 위에 새기는 글(캔버스) — 화면 글꼴과 같다(styles/tokens.css) */
export const SCENE_FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
export const ROAD_CLASSES = ["trunk", "primary", "secondary", "tertiary", "minor", "service", "pedestrian"] as const;

/** 점 줄 풀기 — 0.1m 차이 정수 → [x, y] 미터 */
export function dec(a: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  let x = 0, y = 0;
  for (let i = 0; i + 1 < a.length; i += 2) { x += a[i]; y += a[i + 1]; out.push([x / 10, y / 10]); }
  return out;
}

export const toLatLng = (o: readonly [number, number], x: number, y: number): [number, number] =>
  [o[0] + y / M_PER_LAT, o[1] + x / (M_PER_LAT * Math.cos((o[0] * Math.PI) / 180))];
export const toLocal = (o: readonly [number, number], lat: number, lng: number): [number, number] =>
  [(lng - o[1]) * M_PER_LAT * Math.cos((o[0] * Math.PI) / 180), (lat - o[0]) * M_PER_LAT];

/** 3D 가 그릴 층 — `st` 는 FLOOR_STATES 의 자리, `units` 는 전유부 호실, `excl` 은 전유부가 없을 때 전용면적 추정, `stair` 는 계단실 넓이 */
export interface SceneFloor {
  lv: number; st: number; area: number | null; purps: string;
  units: { ho: string | null; area_m2: number | null }[]; excl: number | null; stair?: number | null;
}
/** 3D 가 그릴 건물 한 채 — `k` 는 `B` 의 자리 */
export interface SceneBuilding {
  k: number; above: number; below: number;
  /** 서버가 아는 높이(m). 그림 자료에 높이가 있으면 그쪽을 쓴다 */
  h: number | null;
  year: number;
  /** 주소 도로 이름과 그쪽 방향(동 · 북 단위 벡터) — 정면을 고르는 데 쓴다. 평면 2D 와 같은 쪽이 앞이 되게 */
  road: string | null; front: [number, number] | null;
  /** 승강기 대수(대장) */
  lifts: number;
  floors: SceneFloor[];
}
/** 빈 층이 있는데 건물 모양 자료가 없는 건물 — 외곽선이 없거나 1㎡ 남짓이라 그림 자료에 빠져 있다(2026-12-25 기준 서울 57동 · 125개 층).
 *  자리와 층만 아니까 지도와 3D 가 점으로 찍는다. x · y 는 원점에서 동 · 북(m) */
export interface SceneDot { id: string; x: number; y: number; above: number; floors: SceneFloor[] }
export interface SceneDistrict { name: string; file: SceneFile; vac: SceneBuilding[]; dots: SceneDot[] }

/** 층 상태의 차례 — 앞의 둘(0 확정 · 1 추정)만 빈 층으로 칠한다 */
export const FLOOR_STATES: readonly TwinFloorStatus[] = ["vacant_confirmed", "vacant_probable", "occupied", "uncertain", "noncom", "unknown"];
export const UNKNOWN_FLOOR = FLOOR_STATES.length - 1;

const indexOf = new WeakMap<SceneFile, Map<string, number>>();
/** 건물 id → `B` 의 자리. 그림 자료에 없는 건물(외곽선이 없거나 1㎡ 아래)이면 -1 */
export function sceneIndex(file: SceneFile, id: string | null | undefined): number {
  let map = indexOf.get(file);
  if (!map) indexOf.set(file, (map = new Map(file.ids.map((v, i) => [v, i]))));
  return id ? map.get(id) ?? -1 : -1;
}

/** 「서울특별시 강남구 압구정로10길 21」 → 「압구정로10길」 — 도로 대조를 받지 않은 응답(`live=false`)에서 정면을 고를 때 */
export const roadOfAddress = (address: string | null | undefined): string | null =>
  / ([^\s]*[가-힣0-9](?:대로|로|길))\s*(?:지하\s*)?\d/.exec(` ${address ?? ""}`)?.[1] ?? null;

const buildingOf = new WeakMap<BuildingTwin, SceneBuilding | null>();
/** 서버 트윈 응답 → 3D 건물. 그림 자료에 없는 건물이면 null(그때는 종전 3D 화면으로 그린다).
 *  같은 응답이면 늘 같은 객체다 — 화면(Page → Proposal)이 바뀌어도 엔진이 건물을 다시 세우지 않게 */
export function sceneBuilding(file: SceneFile, twin: BuildingTwin): SceneBuilding | null {
  let b = buildingOf.get(twin);
  if (b === undefined) buildingOf.set(twin, (b = readBuilding(file, twin)));
  return b;
}
function readBuilding(file: SceneFile, twin: BuildingTwin): SceneBuilding | null {
  const k = sceneIndex(file, twin.id);
  if (k < 0) return null;
  const live = twin.ledger_live?.status === "ok" ? twin.ledger_live : null;
  const road = twin.road_check ? (twin.road_check.found ? twin.road_check.name : null) : roadOfAddress(twin.road_addr);
  return {
    k, above: Math.max(1, twin.floors_above), below: Math.max(0, twin.floors_below), h: twin.height_m,
    year: twin.approval_date ? Number(twin.approval_date.slice(0, 4)) || 0 : 0, road,
    front: frontRoad(ringToLocal(twin.ring, twin.lat, twin.lng), twin.roads, road, twin.lat, twin.lng)?.dir ?? null,
    lifts: live?.elevators ? live.elevators.passenger + live.elevators.emergency : 0,
    floors: twin.floors.map((f) => ({
      lv: f.lv, st: FLOOR_STATES.indexOf(f.status), area: f.area_m2, purps: f.purps ?? "",
      units: f.units ?? [], excl: f.excl_est?.m2 ?? null, stair: live?.floors?.[String(f.lv)]?.stair_m2 ?? null,
    })),
  };
}

/** 처음 보여 줄 층 — 확정 공실, 추정 공실, 1층, 맨 위 순서 */
export const firstFloor = <T extends { lv: number; status: TwinFloorStatus }>(floors: readonly T[]): T | null =>
  floors.find((f) => f.status === "vacant_confirmed") ?? floors.find((f) => f.status === "vacant_probable")
    ?? floors.find((f) => f.lv === 1) ?? floors[0] ?? null;

/** 「층별」 · 「실내」에서 벽을 자르는 높이(m) */
export const WALL_CUT = 1.4;
/**
 * 「층별」에서 한 층을 띄우는 높이(m) — 자른 벽 위로 아래층 바닥이 보일 만큼. 바닥(`area`, ㎡)이 넓을수록 더 띄우고,
 * 층이 많으면 한 화면에 들게 줄인다(모두 합쳐 70m 안팎). 아무리 많아도 벽 위로 1.2m 는 남긴다.
 */
export const splitStep = (area: number, floors: number): number =>
  Math.max(WALL_CUT + 1.2, Math.min(9, WALL_CUT + Math.sqrt(area) * 0.2, 70 / Math.max(1, floors)));

/** 층별 보기를 내려다보는 각도(도) — 넓은 바닥일수록 위층이 아래층을 더 가리므로 낮게 본다 */
export const splitTilt = (area: number, step: number): number =>
  Math.max(20, Math.min(33, (Math.atan((step * 1.5) / Math.sqrt(Math.max(1, area))) * 180) / Math.PI));

/** 빈 층 매물 목록 → 도시 모형에 칠할 건물. 확정이 추정보다 앞이라 같은 층이 두 번 오면 확정을 남긴다 */
export function vacantBuildings(file: SceneFile, units: readonly FloorVacancyUnit[]): SceneBuilding[] {
  const by = new Map<number, SceneBuilding>();
  for (const u of units) {
    const k = sceneIndex(file, u.building_id);
    if (k < 0) continue;
    let b = by.get(k);
    if (!b) by.set(k, (b = { k, above: Math.max(1, u.bld_floors), below: 0, h: null, year: 0, road: null, front: null, lifts: 0, floors: [] }));
    addFloor(b, u);
  }
  return [...by.values()].sort((a, b) => a.k - b.k);
}
/** 그 목록에서 그림 자료에 없는 건물만 — 도시 모형에 칠할 벽이 없으니 점으로 찍는다 */
export function vacantDots(file: SceneFile, units: readonly FloorVacancyUnit[]): SceneDot[] {
  const by = new Map<string, SceneDot>();
  for (const u of units) {
    const id = u.building_id;
    if (!id || sceneIndex(file, id) >= 0 || !Number.isFinite(u.lat) || !Number.isFinite(u.lng)) continue;
    let b = by.get(id);
    if (!b) {
      const [x, y] = toLocal(file.o, u.lat, u.lng);
      by.set(id, (b = { id, x, y, above: Math.max(1, u.bld_floors), floors: [] }));
    }
    addFloor(b, u);
  }
  return [...by.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}
function addFloor(b: Pick<SceneBuilding, "above" | "floors">, u: FloorVacancyUnit): void {
  b.above = Math.max(b.above, u.floor);
  const st = u.certainty === "confirmed" ? 0 : 1, had = b.floors.find((f) => f.lv === u.floor);
  if (had) had.st = Math.min(had.st, st);
  else b.floors.push({ lv: u.floor, st, area: u.area_m2, purps: u.purps ?? "", units: [], excl: null });
}

/** 빈 층 매물을 건물마다 모은다(건물 id) — 말풍선이 이름과 층을 적는다 */
export function unitsByBuilding(units: readonly FloorVacancyUnit[]): Map<string, FloorVacancyUnit[]> {
  const by = new Map<string, FloorVacancyUnit[]>();
  for (const u of units) if (u.building_id) by.set(u.building_id, [...(by.get(u.building_id) ?? []), u]);
  return by;
}

/** 넓이의 두 배(부호 있음 · 시계 반대면 +) */
const area2 = (r: readonly (readonly [number, number])[]) =>
  r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
export const ringM2 = (r: readonly (readonly [number, number])[]) => Math.abs(area2(r)) / 2;

/** 최근 `keep` 개만 기억하는 받기 — 실패는 기억하지 않는다(다시 부르면 다시 받는다) */
function remember<T>(keep: number, get: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const cache = new Map<string, Promise<T>>();
  return (key) => {
    const hit = cache.get(key);
    if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
    const p = get(key);
    p.catch(() => { if (cache.get(key) === p) cache.delete(key); });
    cache.set(key, p);
    while (cache.size > keep) cache.delete(cache.keys().next().value!);
    return p;
  };
}

/** 상권 그림 자료 — 한 번 받은 것은 이 탭에서 다시 받지 않는다(최근 4곳). 자료가 없는 상권이면 null */
export const loadScene = remember(4, (districtId) => getDistrictScene(districtId).then((f) => (f && f.v === 1 ? f : null)));

/** 상권의 빈 층 목록 — 무대의 연두 층과 말풍선이 쓴다. 층 산출물이 없는 상권(404)이면 빈 목록 */
export const loadVacant = remember(4, (districtId) => getFloorVacancies(districtId, { limit: 2000 }).then((r) => r.units).catch((e: unknown) => {
  if (e instanceof Error && / 404\b/.test(e.message)) return [] as FloorVacancyUnit[];
  throw e;
}));

const twinOf = remember(24, (key) => {
  const [district, building] = key.split("\n");
  return getBuildingTwin(building, district, undefined, false);
});
/** 건물 한 채의 층(Gold 만 — 바깥 API 를 부르지 않는다). 무대 3D 와 Page 의 층 목록이 같이 쓴다 */
export const loadStageTwin = (districtId: string, buildingId: string) => twinOf(`${districtId}\n${buildingId}`);

const districts = new WeakMap<SceneFile, { units: readonly FloorVacancyUnit[]; scene: SceneDistrict }>();
/** 같은 상권 · 같은 빈 층 목록이면 늘 같은 객체를 준다 — 엔진이 도시를 다시 짓지 않게 */
export function sceneDistrict(file: SceneFile, units: readonly FloorVacancyUnit[], name: string): SceneDistrict {
  const had = districts.get(file);
  if (had?.units === units) return had.scene;
  const scene = { name, file, vac: vacantBuildings(file, units), dots: vacantDots(file, units) };
  districts.set(file, { units, scene });
  return scene;
}
