/**
 * 3D 트윈 장면 — three 를 import 하는 유일한 곳(동적 import 로만 불린다 · 별도 청크).
 *
 * 그리는 것은 실측뿐이다: 외곽선(V-World)을 층마다 압출하고 층수는 대장을 쓴다. 주변 건물도 실측 외곽선·층수다.
 * 장면은 진북 고정(-z = 북)이다. 렌더는 온디맨드다: 변화가 있을 때만 프레임을 돈다(`data-renders` 로 횟수를 잴 수 있다).
 * 주변 도로(2026-11-06)는 OSM 중심선이다 — 위치는 OSM, 폭·차로·횡단보도는 도로 등급 추정이다(`twinRoads.ts`).
 *
 * 현실감(2026-11-07)은 **표현만** 바꾼다 — 하늘 · 먼 곳 안개 · 햇빛 · 주변 건물 벽/지붕 톤 · 접지 그늘.
 * 주변 건물은 불투명하게 세우고, 카메라와 대상 건물 사이를 가리는 것만 반투명으로 비킨다. 형상·층수·높이는 그대로 실측이다.
 *
 * 2026-11-08 사용자 결정 — ① 대상 건물 외벽에 창문을 그린다. **창 위치·크기는 표현용 그림이고 실측이 아니다**(범례 「창호·내부는
 * 실측 아님」). 층마다 한 줄, 약 3m 간격, 1층은 통유리 상점 전면 · 지하는 창 없음. ② 고른 층을 열어 전유부 호실을 **전용면적
 * 비례 개략 칸**으로 세운다(`planLayout` — 2D 개략 배치도와 같은 칸 · 위치는 실측 아님 · 호실별 공실은 모름). 주소 도로를 찾으면
 * 그쪽에 「▼ 전면」을 단다.
 *
 * 2026-12-04 렌더링 고도화(사용자 「B 로 진행해서 배포」 — 검증한 시안을 운영에 반영) — 층 색(공실 상태)은 그대로 둔다.
 * - 품질 단계: 고품질 = MSAA 4× HDR 버퍼 + GTAO(접촉 그늘) + 4096 그림자, 표준 = 바로 그리기 + 2048 그림자. 자동은 기기를 보고
 *   고르고, 고품질이 느리면(프레임 중앙값 48ms↑) 표준으로 내린다(`onQuality` 로 알린다).
 * - 그림자: **그 날 정오(남중) 해 위치를 위경도 · 날짜로 계산**해 한 방향으로만 그린다(`solarNoon` · 계산값이지 관측이 아니다).
 *   그전 「해 위치를 잰 값이 아니라 그림자를 그리지 않는다」 결정의 조건(docs/research-twin-accuracy-data-2026-11-09.md #14)을 채운 것이다.
 * - 보기 편의: 시간 기준 부드러운 이동 · 올려 보기(호버) 강조 · 굵은 선택 윤곽 · 층 라벨 겹침 정리
 *   (건물 옆 · 화면 도구 피하기 · 좁은 화면 약식) · 확대 한계 = 고른 층이 화면에 온전히 남는 선 · 라벨 포함 이미지 저장.
 *
 * 2026-12-04 시안 외장 반영(사용자 「검증 보고서의 후 화면으로 다시 설정 · 검증 · 배포」) — 그전 줄의 「판석 외벽 · 가로수 · 옥상
 * 설비는 실측 근거가 없어 옮기지 않았다」를 사용자 결정으로 뒤집었다. 대신 **표현용임을 범례 · 저장 이미지 · 한계 목록에 적는다**.
 * 형상(외곽선) · 층수 · 높이 · 층 상태 색은 그대로 실측·판정이다. 디테일 형상은 `twinDetail.ts` 에 있다.
 * - 외벽: 판석 줄눈(범프) 위에 층 상태 색을 옅게 섞는다(`applyTints`) +
 *   층 아래 0.3m 상태 색 띠(고른 층은 더 밝게). 창: 안쪽 유리 · 창틀 · 창대 · 넓은 창 멀리언. 1층 전면: 통유리 · 양여닫이 문 ·
 *   손잡이 · 간판 띠 · 차양(주소 도로 쪽 · 도로를 모르면 가장 긴 변).
 * - 옥상: 판석 파라펫 · 두겁 · 코어 옥탑 · 실외기. 가로수: 주소 도로 보도(건물 앞은 비움). 주변 건물: 창 무늬 + 톤 6가지.
 * - 층 분리: 외벽 반투명 + 층 바닥(상태 색) · 개략 내부(계단 · 승강기 · 칸막이 · 출입구) · 전면 띠 · 라벨에 전용.
 * - 개략 배치(기본 꺼짐 · `setPlan`): 고른 층만 1.55m 에서 잘라 본다 — 위층은 감추고 아래층은 흐리게. 칸 넓이·자리는
 *   `planLayout`(2D 배치도와 같은 칸), 출입구·자리는 개략이다.
 *
 * 2026-12-24 색 결정(docs/decision-track-vacancy-colors-2026-12-24.md) — 색이 있는 층은 빈 층뿐이다. 확정은 꽉 찬 연두, 추정(공실의심)은
 * 같은 연두 빗금(띠 · 바닥 · 「공실만 강조」의 벽), 나머지 층은 무채색이다. 생김새는 지도 · 범례와 한 벌(`lib/vacancyLook`).
 */
import {
  BackSide, Box3, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, EdgesGeometry, Float32BufferAttribute, Fog, Group, HalfFloatType,
  HemisphereLight, InstancedMesh, LineBasicMaterial, LineSegments, Material, MathUtils, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  NeutralToneMapping, Object3D, PCFSoftShadowMap, PerspectiveCamera, PMREMGenerator, Quaternion, Ray, Raycaster, Scene, Shape, ShapeGeometry,
  Path, Spherical, SphereGeometry, SRGBColorSpace, Texture, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { BuildingTwin, TwinFloor } from "@/lib/api";
import { createRoadLayer, type RoadLayerStats } from "./twinRoads";
import { unitOfPiece, unitStoreState } from "@/lib/twinStores";
import { drawVacSwatch, vacBackground, VAC_LOOK, type VacKey } from "@/lib/vacancyLook";
import { colors } from "@/design/tokens/colors";
import { adjacentLevel, areaSummary, boundsOf, ccwRing, explodeOffset, frontEdgeIndex, frontRoad, isVacantStatus, M_PER_LAT, nudgeOrbit, nudgeTags,
  offsetRing, planLayout, ringArea, ringToLocal, roofUnitSpots, solarNoon, stackFloors, startCamera, treeSpots, TWIN_STATUS, unitKey, windowSpans,
  type PlanPiece, type Point, type ScreenRect, type TreeRoad } from "@/lib/twinGeometry";
import { capGeo, DETAIL, facadeTexture, hatchTexture, insideParts, merged, PARAPET_H, prism, ringCap, rng, roofParts, stoneTexture,
  storefrontParts, treeGeometries, windowParts } from "./twinDetail";

export type TwinMode = "exterior" | "exploded" | "vacant";
export type TwinQualityMode = "auto" | "high" | "standard";
export type TwinAreaUnit = "m2" | "py";

export interface TwinQualityInfo {
  mode: TwinQualityMode;
  level: "high" | "standard";
  /** 이 기기가 고품질(HDR 버퍼 + MSAA)을 그릴 수 있는가 */
  supportsHigh: boolean;
  /** 자동이 느려서 표준으로 내렸으면 "slow" */
  reason: "slow" | null;
}

export interface TwinSnapshotOptions {
  /** 그림 아래에 적을 줄 — 첫 줄은 굵게(건물 이름) */
  footer: string[];
  legend: { color: string; text: string; vac?: VacKey }[];
}

export interface TwinSceneCallbacks {
  /** 장면에서 층을 고름(클릭·라벨·PageUp/Down). null 이면 맨 위·아래에 닿은 것이다. */
  onSelect: (lv: number) => void;
  onEdge?: (dir: 1 | -1) => void;
  onHover?: (hit: { floor: TwinFloor; x: number; y: number } | null) => void;
  /** 카메라 방위(도). 나침반 바늘 회전값이다. */
  onAzimuth?: (deg: number) => void;
  onContextLost?: () => void;
  /** 렌더 품질이 바뀜 — 자동이 느린 기기에서 표준으로 내린 것도 여기로 온다(reason: "slow") */
  onQuality?: (q: TwinQualityInfo) => void;
  /** 확대·축소 한계에 닿았는지(버튼 잠금용) */
  onZoom?: (z: { atMin: boolean; atMax: boolean }) => void;
  /** 확대 한계에서 더 당기려 함 — 「고른 층이 화면에 다 보이는 곳까지만 확대」 안내용 */
  onZoomLimit?: () => void;
}

export interface TwinSceneHandle {
  setMode(mode: TwinMode): void;
  setNeighbors(on: boolean): void;
  /** 주변 도로 층 켜고 끄기 */
  setRoads(on: boolean): void;
  /** 그린 도로 구간 · 교차로 · 횡단보도 · 이름 라벨 수 */
  roadStats: RoadLayerStats;
  setLabels(on: boolean): void;
  /** 개략 배치(내부 3D) — 고른 층만 잘라 보기. 켜면 위층은 감추고 아래층은 흐리게 */
  setPlan(on: boolean): void;
  /** 가로수(표현용) 켜고 끄기 */
  setTrees(on: boolean): void;
  /** 심은 가로수 수(0 이면 범례에서 뺀다) */
  readonly trees: number;
  selectFloor(lv: number | null, focus?: boolean): void;
  resetView(): void;
  handleKey(key: string): boolean;
  zoomIn(): void;
  zoomOut(): void;
  setQuality(mode: TwinQualityMode): void;
  quality(): TwinQualityInfo;
  /** 층 라벨이 피해 갈 화면 도구(층 버튼 · 도구 막대 · 범례 등) */
  setObstacles(els: readonly (Element | null | undefined)[]): void;
  /** 개략 배치 라벨의 면적 단위 */
  setAreaUnit(unit: TwinAreaUnit): void;
  /** 라벨까지 넣은 지금 화면(PNG data URL). 그리지 못하면 null */
  snapshot(o: TwinSnapshotOptions): string | null;
  /** 그림자 근거 — 계산한 정오 해 위치. 해가 너무 낮아 그림자를 그리지 않으면 null */
  readonly shadowNote: string | null;
  dispose(): void;
}

interface FloorObj {
  floor: TwinFloor; group: Group;
  /** 판석 외벽(0.3m ~ 층고) · 아래 상태 색 띠 · 「공실만 강조」 때 빈 층 뚜껑 */
  walls: Mesh; wallMat: MeshStandardMaterial; band: Mesh; bandMat: MeshStandardMaterial; cap: Mesh; capMat: MeshStandardMaterial;
  /** 창 유리 · 1층 상가 유리 · 창틀·창대·문틀(표현용) */
  glass: Mesh | null; store: Mesh | null; frames: Mesh | null;
  /** 층 분리 때 가는 윤곽선 · 층 바닥과 개략 내부(처음 층 분리할 때 만든다) */
  line: LineSegments; edgesKey: number; content: Group | null; pickFloor: Mesh | null;
  tag: HTMLButtonElement; tagText: Text; text: string; lw: number; lh: number;
  height: number; baseY: number; offset: number; target: number;
  wantLabel: boolean; pickable: boolean; color: Color;
  /** 추정 층이면 외벽 빗금 — 「공실만 강조」 때만 판석 대신 입힌다 */
  wallHatch: Texture | null;
}

interface ScreenBox { l: number; t: number; r: number; b: number; ctl: boolean }
/**
 * CSS2D 라벨 하나(개략 배치 · 도로 이름) — 크기(px)는 처음 그릴 때 한 번 재고(개략 배치 라벨은 글마다 `sizes`),
 * `dx`·`dy` 는 겹침을 비킨 거리, `off` 는 겹쳐서 숨김.
 */
interface PlanTag { o: CSS2DObject; w: number; h: number; dx: number; dy: number; off?: boolean; sizes?: Map<string, { w: number; h: number }> }

const GAP = 4.0;
const MAX_POLAR = Math.PI * 0.49;
const MIN_POLAR = 0.12;
const PICK_MIN_OPACITY = 0.5;   // 이보다 투명한 층은 클릭을 통과시킨다(시안 결함: 투명한 위층이 맞던 것) — 층 분리 화면은 예외
const PY = 3.305785;
const SEL = colors.action.base;   // 고른 층 윤곽(숲색) — 화면 픽셀 2.6px
const EDGE_SPLIT = "#98A2AD";   // 층 분리 때 다른 층 윤곽
const GROUND = "#ECEAE5";       // 지면(보도 블록 톤)
const SKY_TOP = "#B9CEE6";
const HORIZON = "#E8EDF2";      // 하늘 아래끝 = 안개 색 — 지면 끝이 하늘로 녹아든다
const BAND_H = 0.3;             // 층 아래 상태 색 띠 높이
const CUT = 1.55;               // 개략 배치(내부 3D) 외벽을 자르는 높이
// 환경광 세기 보정 — 장면 환경광을 0.28 로 낮춰 두어(층 색이 범례와 같게) 재질별 반사 세기는 시안 값 ÷ 0.28 로 준다
const ENV = 1 / 0.28;
const LABELS_ALL_MAX = 24;      // 이보다 높은 건물은 빈 층·선택 층에만 라벨을 단다
const COMPACT_W = 520;          // 이보다 좁은 화면은 층 라벨을 「층 이름」만(상태는 색 점과 aria-label)

/** 라벨 앞 네모(::before) — 범례 견본과 같은 채움 · 빗금 · 윤곽. `data-look` 은 이미지 저장이 읽는다 */
const markDot = (tag: HTMLElement, vac: VacKey) => {
  tag.dataset.look = vac;
  tag.style.setProperty("--dot", vacBackground(VAC_LOOK[vac]));
  tag.style.setProperty("--dot-line", VAC_LOOK[vac].line);
  tag.style.setProperty("--dot-style", VAC_LOOK[vac].dashed ? "dashed" : "solid");
};
const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** 60fps 한 프레임 비율 f 를 실제 경과 시간에 맞춘다(느린 기기에서도 같은 시간 안에 도착) */
const ease = (f: number, dt: number) => 1 - Math.pow(1 - f, dt * 60);
const easeInOut = (s: number) => (s < 0.5 ? 4 * s * s * s : 1 - Math.pow(-2 * s + 2, 3) / 2);

function shapeOf(pts: Point[]): Shape {
  const s = new Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
}

/** 외곽선을 무게중심에서 바깥으로 약 `grow` m 넓힌다(접지 그늘용 근사 — 오목한 곳은 대충 맞는다). */
function inflate(pts: Point[], grow: number): Point[] {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.map(([x, y]) => {
    const d = Math.hypot(x - cx, y - cy) || 1;
    return [x + ((x - cx) / d) * grow, y + ((y - cy) / d) * grow] as Point;
  });
}

/** 하늘 돔 — 위(천정)는 옅은 파랑, 지평선부터 아래는 안개 색. 돔 v 0.5 가 지평선이다. */
function skyTexture(): Texture {
  const c = document.createElement("canvas");
  c.width = 2; c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, SKY_TOP); g.addColorStop(0.3, SKY_TOP); g.addColorStop(0.49, HORIZON); g.addColorStop(1, HORIZON);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 2, 256);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export interface TwinSceneOptions {
  /** 처음 품질(사용자가 고른 값 · 없으면 자동) — 고품질 버퍼를 괜히 만들지 않게 만들 때 넘긴다 */
  quality?: TwinQualityMode;
  /** 개략 배치 라벨의 처음 면적 단위 */
  unit?: TwinAreaUnit;
}

export function createTwinScene(el: HTMLElement, twin: BuildingTwin, cb: TwinSceneCallbacks, opts: TwinSceneOptions = {}): TwinSceneHandle {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" });   // WebGL 이 없으면 여기서 던진다 → 호출자가 2D 로 내려간다
  const maxPR = () => Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(maxPR());
  renderer.toneMapping = NeutralToneMapping;   // 색을 거의 그대로 두는 톤매핑 — 층 색(공실 상태)이 범례와 같아야 한다
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;       // 그림자는 장면이 바뀔 때만 다시 굽는다(해 위치는 고정)
  el.appendChild(renderer.domElement);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "none";

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = "twin3d-labels";
  el.appendChild(labelRenderer.domElement);

  const scene = new Scene();
  const geos = new Set<BufferGeometry>();
  const mats = new Set<Material>();
  const track = <G extends BufferGeometry>(g: G) => { geos.add(g); return g; };
  const trackM = <M extends Material>(m: M) => { mats.add(m); return m; };

  const local = ringToLocal(twin.ring, twin.lat, twin.lng);
  const b = boundsOf(local);
  const stack = stackFloors(twin.floors, twin.height_m, twin.floors_above);
  const start = startCamera(b, stack.totalAbove);
  const Rf = Math.max(4, ...local.map((p) => Math.hypot(p[0], p[1])));
  const ring = ccwRing(local);   // 외장 디테일(창 · 상가 전면 · 띠)은 반시계 외곽선 기준
  let unit: TwinAreaUnit = opts.unit ?? "m2";
  const fmt = (m2: number) => (unit === "py"
    ? `${(m2 / PY).toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}평`
    : `${m2.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}㎡`);
  const front = frontRoad(local, twin.roads, twin.road_check?.found ? twin.road_check.name : null, twin.lat, twin.lng);
  const live = twin.ledger_live?.status === "ok" ? twin.ledger_live : null;
  /** 층 개략 배치 — 2D 배치도 · 층 분리 내부 · 개략 배치(내부 3D) · 옥탑이 같은 칸을 쓴다 */
  const layoutOf = (fl: TwinFloor) => planLayout(local, fl.units ?? [], fl.area_m2, {
    front: front?.dir, exclEst: fl.excl_est?.m2 ?? null,
    elevators: live?.elevators ? live.elevators.passenger + live.elevators.emergency : 0,
    stairM2: live?.floors?.[String(fl.lv)]?.stair_m2 ?? null,
    multiStory: twin.floors_above + twin.floors_below > 1, ground: fl.lv === 1,
  });

  // ── 하늘 · 빛 ─────────────────────────────────────────────────────────────
  // 하늘은 배경 판이 아니라 돔이다 — 안개 · 톤매핑을 지면과 똑같이 받아 지평선에 이음매가 없고, 접촉 그늘(GTAO) 법선 패스에서 뺀다.
  const R = Math.max(420, start.dist * 2);
  const sky = skyTexture();
  const dome = new Mesh(track(new SphereGeometry(Math.min(3600, Math.max(1500, R * 3)), 32, 16)),
    trackM(new MeshBasicMaterial({ map: sky, side: BackSide, fog: false, depthWrite: false })));
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  dome.userData.noAO = true;
  scene.add(dome);
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envTex = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  scene.environment = envTex;
  scene.environmentIntensity = 0.28;
  scene.add(new HemisphereLight(0xe4eeff, 0xd6cdbf, 0.95));
  // 해 — 그 날 정오(남중) 위치를 계산한다(실측 아님). 그림자도 이 방향 하나뿐이다.
  const noon = solarNoon(twin.lat, new Date());
  const sunOn = noon.elevation > 3;
  const sun = new DirectionalLight(0xfff3e2, 2.3);
  const sunEl = MathUtils.degToRad(clamp(noon.elevation, 3, 89)), sunAz = MathUtils.degToRad(noon.azimuth);
  const sunDir = new Vector3(Math.sin(sunAz) * Math.cos(sunEl), Math.sin(sunEl), -Math.cos(sunAz) * Math.cos(sunEl));
  const shadowL = clamp(Math.max(b.w, b.h) * 2 + stack.totalAbove * 2.2, 90, 260);
  sun.position.copy(sunDir).multiplyScalar(shadowL * 2 + stack.totalAbove);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = sunOn;
  Object.assign(sun.shadow.camera, { left: -shadowL, right: shadowL, top: shadowL, bottom: -shadowL, near: 1, far: shadowL * 4 + stack.totalAbove * 2 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const now0 = new Date();
  const shadowNote = sunOn
    ? `그림자: ${now0.getMonth() + 1}월 ${now0.getDate()}일 정오 해 위치(위경도·날짜로 계산 · 해 높이 ${Math.round(noon.elevation)}°)`
    : null;

  // ── 지면 — 지하가 있으면 외곽선 자리를 뚫어 위에서 들여다보이게 한다 ─────────
  const groundShape = new Shape();
  groundShape.moveTo(-R, -R); groundShape.lineTo(R, -R); groundShape.lineTo(R, R); groundShape.lineTo(-R, R); groundShape.closePath();
  if (twin.floors_below > 0) {
    const hole = new Path();
    local.forEach(([x, y], i) => (i ? hole.lineTo(x, y) : hole.moveTo(x, y)));
    hole.closePath();
    groundShape.holes.push(hole);
  }
  const groundGeo = track(new ShapeGeometry(groundShape));
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = trackM(new MeshStandardMaterial({ color: GROUND, transparent: true, opacity: 1, side: DoubleSide, roughness: 1, depthWrite: true }));
  const ground = new Mesh(groundGeo, groundMat);
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);
  // 먼 곳 안개 — 지면 끝이 잘린 판처럼 보이지 않게. 대상 건물(층 재질)은 fog:false 라 멀리서도 색이 그대로다.
  scene.fog = new Fog(HORIZON, Math.max(160, start.dist * 1.4), R * 0.92);

  // 접지 그늘 — 외곽선을 조금씩 넓힌 옅은 판 두 겹(표준 품질용 · 고품질은 GTAO 가 대신한다). 해 위치와 무관한 부드러운 그늘이다.
  const aoMats = [0.11, 0.05].map((o) => trackM(new MeshBasicMaterial({ color: 0x1c2533, transparent: true, opacity: o, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -0.5 })));
  const decals: Mesh[] = [];
  const contactShadow = (pts: Point[], parent: Object3D) => {
    [0.9, 2.2].forEach((grow, i) => {
      const g = track(new ShapeGeometry(shapeOf(inflate(pts, grow))));
      g.rotateX(-Math.PI / 2);
      const m = new Mesh(g, aoMats[i]);
      m.position.y = -0.012 + i * 0.001;
      m.renderOrder = -1;
      m.userData.noAO = true;
      decals.push(m);
      parent.add(m);
    });
  };
  contactShadow(local, scene);

  // ── 주변 건물 — 실측 외곽선·층수. 층수를 모르면 납작한 발자국만(높이를 지어내지 않는다) ──
  // 벽의 창 무늬 · 건물마다 다른 톤(6가지)은 표현용이다. 불투명하게 세우고, 대상 건물을 가리는 것만 매 프레임 반투명으로 비킨다
  // (`updateOccluders`) · 개략 배치(내부 3D) 때는 모두 반투명. 반투명이어도 그림자는 그대로 진다 — 건물은 거기 있다.
  const neighbors = new Group();
  const facade = facadeTexture();
  // 재질 묶음 0 = 지붕(톤 × 0.78), 1 = 벽(톤 × 창 무늬) — 톤은 정점 색이라 건물이 많아도 재질은 둘이다
  const nbSolid = [trackM(new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, envMapIntensity: 0.25 * ENV })),
    trackM(new MeshStandardMaterial({ vertexColors: true, map: facade, roughness: 0.85, envMapIntensity: 0.35 * ENV }))];
  const nbGhostMat = trackM(new MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: true, opacity: 0.22, depthWrite: false }));
  const nbGhost = [nbGhostMat, nbGhostMat];
  const occluders: { mesh: Mesh; box: Box3 | null; ghost: boolean }[] = [];
  const nbRings: Point[][] = [];
  twin.neighbors.forEach((n, i) => {
    const pts = ringToLocal(n.ring, twin.lat, twin.lng);
    if (pts.length < 3) return;
    nbRings.push(pts);
    const h = n.height_m && n.height_m > 0 ? n.height_m : 0.4;
    const tint = new Color(DETAIL.neighborTints[i % DETAIL.neighborTints.length]);
    const parts = [capGeo(pts, h, tint.clone().multiplyScalar(0.78)), prism(pts, 0, h, tint, 32, 26.4)];
    const g = track(mergeGeometries(parts, true));
    parts.forEach((x) => x.dispose());
    const mesh = new Mesh(g, nbSolid);
    mesh.castShadow = h > 1;
    mesh.receiveShadow = true;
    neighbors.add(mesh);
    contactShadow(pts, neighbors);
    g.computeBoundingBox();
    occluders.push({ mesh, box: h > 1 ? g.boundingBox!.clone() : null, ghost: false });
  });
  scene.add(neighbors);

  // ── 주변 도로 — OSM 중심선(위치) · 폭은 등급 추정. 이름 라벨은 CSS2D 다 ──────────
  const roadTags: PlanTag[] = [];
  const roadLayer = createRoadLayer(twin.roads ?? [], twin.lat, twin.lng, {
    addressRoad: twin.road_check?.name,
    makeLabel: (text, kind) => {
      const tagEl = document.createElement("div");
      tagEl.className = kind === "address" ? "twin3d-road-label is-address" : "twin3d-road-label";
      tagEl.textContent = text;
      const o = new CSS2DObject(tagEl);
      roadTags.push({ o, w: 0, h: 0, dx: 0, dy: 0, off: false });
      return o;
    },
  });
  // 겹치면 숨기는 순서 — 주소 도로 이름이 먼저 자리를 잡는다(나머지는 가까운 도로 순서 그대로)
  roadTags.sort((a, b) => Number(b.o.element.classList.contains("is-address")) - Number(a.o.element.classList.contains("is-address")));
  roadLayer.group.traverse((o) => { if (o instanceof Mesh) o.receiveShadow = true; });
  scene.add(roadLayer.group);

  // ── 대상 건물 — 층마다 판석 외벽(상태 색을 옅게) + 아래 0.3m 상태 색 띠 + 창(표현용). 같은 층고는 형상을 공유한다 ──────
  const stone = stoneTexture();
  const STONE = new Color(DETAIL.stone);
  // 1층 상가 전면 변 — 주소 도로 쪽(도로를 모르면 가장 긴 변: 표현용 자리이고 「▼ 전면」은 달지 않는다)
  const storeEdge = frontEdgeIndex(ring, front?.dir);
  const spans = windowSpans(ring);
  const wallGeos = new Map<number, BufferGeometry>(), edgeGeos = new Map<number, EdgesGeometry>(), capGeos = new Map<number, BufferGeometry>();
  const winGeos = new Map<string, { glass: BufferGeometry | null; store: BufferGeometry | null; frame: BufferGeometry | null }>();
  const geoOf = <G extends BufferGeometry>(m: Map<number, G>, k: number, make: () => G) => { let g = m.get(k); if (!g) { g = track(make()); m.set(k, g); } return g; };
  const bandRing = offsetRing(ring, 0.12);
  const bandSide = prism(bandRing, 0, BAND_H, undefined, 1.2, 1.2);
  bandSide.deleteAttribute("color");
  const bandGeo = track(merged([bandSide, ringCap(bandRing, ring, BAND_H)]) ?? new BufferGeometry());
  const glassMat = trackM(new MeshStandardMaterial({ color: DETAIL.glass, roughness: 0.08, metalness: 0.7, envMapIntensity: 1.5 * ENV, fog: false }));
  const storeGlassMat = trackM(new MeshStandardMaterial({ color: DETAIL.store, roughness: 0.05, metalness: 0.45, envMapIntensity: 1.6 * ENV, fog: false }));
  const frameMat = trackM(new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25, envMapIntensity: 0.6 * ENV, fog: false }));
  const edgeMat = trackM(new LineBasicMaterial({ color: EDGE_SPLIT }));
  const floorObjs: FloorObj[] = [];
  const byLv = new Map<number, TwinFloor>(twin.floors.map((f) => [f.lv, f]));
  const pos = local.reduce<Point>((best, p) => (p[0] - p[1] > best[0] - best[1] ? p : best), local[0] ?? [0, 0]);
  const tall = twin.floors.length > LABELS_ALL_MAX;
  // 빗금 무늬 — 상태마다 한 장(띠 · 바닥 · 벽이 UV 크기만 달리해 같이 쓴다)
  const hatchTexs = new Map<VacKey, Texture>();
  const hatchOf = (vac: VacKey): Texture | null => {
    const { fill, stripe } = VAC_LOOK[vac];
    if (!stripe) return null;
    let t = hatchTexs.get(vac);
    if (!t) { t = hatchTexture(fill, stripe); hatchTexs.set(vac, t); }
    return t;
  };
  const labelLayer = labelRenderer.domElement;
  for (const s of stack.floors) {
    const floor = byLv.get(s.lv)!;
    const key = Math.round(s.height * 100), h = s.height;
    const wallsGeo = geoOf(wallGeos, key, () => prism(ring, BAND_H, h, undefined, 2.4, 2.4));
    const edges = geoOf(edgeGeos, key, () => { const full = prism(ring, 0, h); const e = new EdgesGeometry(full, 30); full.dispose(); return e; });
    const capG = geoOf(capGeos, key, () => capGeo(ring, h - 0.002));
    const { vac } = TWIN_STATUS[floor.status], look = VAC_LOOK[vac], hatch = hatchOf(vac);
    const color = new Color(look.fill);
    const wallMat = trackM(new MeshStandardMaterial({ color: STONE.clone().lerp(color, 0.2), map: stone.map, bumpMap: stone.bump, bumpScale: 1.2,
      roughness: 0.82, envMapIntensity: 0.45 * ENV, fog: false }));
    // 상태 띠 — 추정은 빗금(확정처럼 꽉 채우지 않는다)
    const bandMat = trackM(new MeshStandardMaterial(hatch
      ? { map: hatch, roughness: 0.5, emissive: "#ffffff", emissiveMap: hatch, emissiveIntensity: 0.12, fog: false }
      : { color, roughness: 0.5, emissive: color, emissiveIntensity: 0.12, fog: false }));
    const capMat = trackM(new MeshStandardMaterial({ color: wallMat.color.clone(), roughness: 0.85, fog: false }));
    const group = new Group();
    group.position.y = s.y0;
    const walls = new Mesh(wallsGeo, wallMat), band = new Mesh(bandGeo, bandMat), cap = new Mesh(capG, capMat);
    cap.visible = false;
    for (const m of [walls, band, cap]) { m.castShadow = true; m.receiveShadow = true; m.userData.lv = s.lv; group.add(m); }
    let glass: Mesh | null = null, store: Mesh | null = null, frames: Mesh | null = null;
    if (s.lv > 0) {
      const ground = s.lv === 1, wk = `${key}|${ground ? "g" : "u"}`;
      let w = winGeos.get(wk);
      if (!w) {
        const wp = windowParts(spans, h, ground ? storeEdge : null);
        const sp = ground ? storefrontParts(ring, storeEdge, h) : { glass: [], frame: [] };
        w = { glass: merged(wp.glass), store: merged(sp.glass), frame: merged([...wp.frame, ...sp.frame]) };
        [w.glass, w.store, w.frame].forEach((g) => { if (g) track(g); });
        winGeos.set(wk, w);
      }
      const mk = (g: BufferGeometry | null, m: Material) => {
        if (!g) return null;
        const x = new Mesh(g, m);
        x.castShadow = true; x.receiveShadow = true;
        group.add(x);
        return x;
      };
      glass = mk(w.glass, glassMat); store = mk(w.store, storeGlassMat); frames = mk(w.frame, frameMat);
    }
    const line = new LineSegments(edges, edgeMat);
    line.visible = false;
    group.add(line);

    // 층 라벨 — CSS2D 가 아니라 직접 놓는다(건물 옆으로 · 서로 · 화면 도구와 겹치지 않게 · updateLabels)
    const tag = document.createElement("button");
    tag.type = "button";
    tag.className = "twin3d-label";
    tag.tabIndex = -1;       // 키보드는 엘리베이터 버튼이 맡는다 — 탭 순서가 층 수만큼 늘지 않게
    const full = `${floor.label} · ${TWIN_STATUS[floor.status].label}`;
    const tagText = document.createTextNode(full);
    tag.appendChild(tagText);
    tag.setAttribute("aria-label", full);
    markDot(tag, vac);
    Object.assign(tag.style, { position: "absolute", left: "0", top: "0", zIndex: "1000" });
    tag.hidden = true;
    tag.addEventListener("click", (e) => { e.stopPropagation(); cb.onSelect(s.lv); });
    labelLayer.appendChild(tag);
    scene.add(group);
    floorObjs.push({ floor, group, walls, wallMat, band, bandMat, cap, capMat, glass, store, frames, line, edgesKey: key, content: null, pickFloor: null,
      tag, tagText, text: full, lw: 0, lh: 0, height: h, baseY: s.y0, offset: 0, target: 0, wantLabel: false, pickable: true, color,
      wallHatch: isVacantStatus(floor.status) ? hatch : null });
  }

  // ── 지붕(표현용) — 맨 위 지상층 위: 판석 파라펫 · 두겁 · 코어 옥탑(개략 배치의 공용 블록 자리) · 실외기 ───────────
  const roof = new Group();
  const roofPick: Mesh[] = [];   // 지붕을 누르면 맨 위층을 고른다(옥상 바닥 · 파라펫 · 옥탑)
  const topFloor = floorObjs.filter((f) => f.floor.lv > 0).sort((a, c) => c.floor.lv - a.floor.lv)[0] ?? null;
  let roofTop = 0;
  if (topFloor) {
    const lay = layoutOf(topFloor.floor);
    const rp = roofParts(ring, lay.core, roofUnitSpots(ring, lay), lay.angle);
    const roofMat = trackM(new MeshStandardMaterial({ color: DETAIL.roof, roughness: 0.92, fog: false }));
    const add = (g: BufferGeometry | null, m: Material, cast = true) => {
      if (!g) return;
      const x = new Mesh(track(g), m);
      x.castShadow = cast; x.receiveShadow = true;
      x.userData.lv = topFloor.floor.lv;
      roof.add(x);
      roofPick.push(x);
    };
    add(rp.floor, roofMat, false);
    add(rp.paraOut, trackM(new MeshStandardMaterial({ color: DETAIL.parapet, roughness: 0.85, map: stone.map, bumpMap: stone.bump, bumpScale: 1.2,
      envMapIntensity: 0.45 * ENV, fog: false })));
    add(rp.paraIn, trackM(new MeshStandardMaterial({ color: DETAIL.parapetIn, roughness: 0.9, side: DoubleSide, fog: false })));
    add(rp.cope, trackM(new MeshStandardMaterial({ color: DETAIL.coping, roughness: 0.6, metalness: 0.2, fog: false })));
    add(rp.penthouse, trackM(new MeshStandardMaterial({ color: DETAIL.penthouse, roughness: 0.85, fog: false })));
    add(rp.penthouseTop, roofMat);
    add(rp.ac, trackM(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15, fog: false })));
    roofTop = rp.penthouse ? 2.6 : PARAPET_H + 0.06;
    scene.add(roof);
  }
  const syncRoof = () => { if (topFloor) roof.position.y = topFloor.group.position.y + topFloor.height; };
  syncRoof();
  const topY = () => {
    const sel = inside();
    if (sel) return sel.baseY + CUT + 0.9;
    return Math.max(1, ...floorObjs.map((f) => f.baseY + f.target + f.height)) + (mode === "exploded" ? 0 : roofTop);
  };

  // ── 가로수(표현용 · 실측 아님) — 주소 도로 양쪽 보도 7.5m 간격, 대상 건물 앞은 비운다. 인스턴싱 한 번에 그린다 ─────────
  const trees = new Group();
  const treeMeshes: InstancedMesh[] = [];
  {
    const k = Math.cos((twin.lat * Math.PI) / 180);
    const roadsL: TreeRoad[] = (twin.roads ?? []).map((r) => ({ n: r.n, w: r.w, sw: r.sw,
      line: r.line.map(([la, lo]) => [(lo - twin.lng) * M_PER_LAT * k, (la - twin.lat) * M_PER_LAT] as Point) }));
    const fe: [Point, Point] | null = front ? [ring[storeEdge], ring[(storeEdge + 1) % ring.length]] : null;
    const spots = treeSpots(roadsL, twin.road_check?.found ? twin.road_check.name : null, fe, [local, ...nbRings]);
    if (spots.length) {
      const tg = treeGeometries();
      const tI = new InstancedMesh(track(tg.trunk), trackM(new MeshStandardMaterial({ color: DETAIL.trunk, roughness: 0.95 })), spots.length);
      const cI = new InstancedMesh(track(tg.crown), trackM(new MeshStandardMaterial({ color: "#ffffff", roughness: 0.92, flatShading: true })), spots.length);
      const m4 = new Matrix4(), q = new Quaternion(), sc = new Vector3(), ps = new Vector3(), col = new Color(), c2 = new Color(DETAIL.crownB);
      const r = rng(11), up = new Vector3(0, 1, 0);
      spots.forEach(([x, y], i) => {
        const sz = 0.85 + r() * 0.3;
        q.setFromAxisAngle(up, r() * Math.PI * 2); sc.set(sz, sz * (0.9 + r() * 0.2), sz); ps.set(x, 0, -y);
        m4.compose(ps, q, sc); tI.setMatrixAt(i, m4); cI.setMatrixAt(i, m4); cI.setColorAt(i, col.set(DETAIL.crownA).lerp(c2, r()));
      });
      for (const m of [tI, cI]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; trees.add(m); treeMeshes.push(m); }
    }
    scene.add(trees);
  }
  const treeCount = treeMeshes.length ? treeMeshes[0].count : 0;

  // 고른 층 굵은 윤곽 — 화면 픽셀 두께 선(LineSegments2 · 숲색). 층고별 윤곽 형상을 한 번씩만 만든다.
  const selLineMat = trackM(new LineMaterial({ color: new Color(SEL).getHex(), linewidth: 2.6, worldUnits: false }));
  const selGeos = new Map<number, LineSegmentsGeometry>();
  const selLine = new LineSegments2(undefined, selLineMat);
  selLine.visible = false;
  selLine.renderOrder = 5;
  selLine.userData.noAO = true;
  selLine.raycast = () => {};

  // ── 카메라 ────────────────────────────────────────────────────────────────
  const camera = new PerspectiveCamera(38, 1, 0.5, 4000);
  camera.position.set(...start.position);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...start.target);
  controls.enableDamping = !reducedMotion();
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = MAX_POLAR;
  controls.minDistance = 12;
  controls.maxDistance = Math.max(420, start.dist * 3);
  const startDir = new Vector3(...start.position).sub(new Vector3(...start.target)).normalize();

  let mode: TwinMode = "exterior";
  let selected: number | null = null;
  let labelsOn = true;
  let planOn = false;      // 개략 배치(내부 3D) — 기본 꺼짐. 가운데 위 「개략 배치」로 켠다
  let roadsOn = true;
  let treesOn = true;
  let hoverLv: number | null = null;
  /** 개략 배치(내부 3D)로 들여다보는 층 — 켜져 있고 고른 층이 있을 때만 */
  const inside = (): FloorObj | null => (planOn && selected !== null ? floorObjs.find((f) => f.floor.lv === selected) ?? null : null);
  let raf = 0;
  let renders = 0;
  let disposed = false;
  let shadowDirty = true;
  let chained = false;
  let lastNow = 0;
  let obstacles: Element[] = [];

  const request = () => { if (!raf && !disposed) raf = requestAnimationFrame(tick); };

  // ── 품질 — 고품질 = MSAA 4× HDR 버퍼 + GTAO(접촉 그늘) + 4096 그림자 · 표준 = 바로 그리기 + 2048 그림자 ──────────
  const Q: { mode: TwinQualityMode; level: "high" | "standard"; reason: "slow" | null; composer: EffectComposer | null; gtao: GTAOPass | null; rt: WebGLRenderTarget | null } =
    { mode: opts.quality ?? "auto", level: "standard", reason: null, composer: null, gtao: null, rt: null };
  const supportsHigh = () => renderer.capabilities.isWebGL2
    && (renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float"));
  function autoLevel(): "high" | "standard" {
    const coarse = !!window.matchMedia?.("(pointer: coarse)").matches;
    const small = Math.min(window.screen?.width || 1e4, window.screen?.height || 1e4) < 600;
    return !coarse && !small && (navigator.hardwareConcurrency || 4) >= 4 && supportsHigh() ? "high" : "standard";
  }
  function buildComposer() {
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight), pr = renderer.getPixelRatio();
    const rt = new WebGLRenderTarget(w * pr, h * pr, { type: HalfFloatType, samples: 4 });
    const composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    composer.addPass(new RenderPass(scene, camera));
    const gtao = new GTAOPass(scene, camera, w, h);
    gtao.updateGtaoMaterial({ radius: 6, distanceExponent: 1.2, thickness: 6, scale: 1.4, samples: 16, distanceFallOff: 1.0, screenSpaceRadius: false });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    gtao.blendIntensity = 1.0;
    // AO 는 CSS 픽셀 해상도로 계산한다(고해상도 화면에서 4배 절약)
    const baseSetSize = GTAOPass.prototype.setSize;
    gtao.setSize = (W: number, H: number) => {
      const p = renderer.getPixelRatio();
      baseSetSize.call(gtao, Math.max(1, Math.round(W / p)), Math.max(1, Math.round(H / p)));
    };
    // 반투명(유리 · 비켜 선 주변 건물 · 열린 층)과 선 · 하늘 돔 · 바닥 그늘 판은 AO 깊이에서 뺀다 — 뒤 건물에 엉뚱한 그늘이 지지 않게.
    const vis = new Map<Object3D, boolean>();
    const hiddenMats: Material[] = [];
    gtao.overrideVisibility = () => {
      scene.traverse((o) => {
        vis.set(o, o.visible);
        const any = o as Object3D & { isLine?: boolean; isPoints?: boolean; isLineSegments2?: boolean; isMesh?: boolean; material?: Material | Material[] };
        if (any.isPoints || any.isLine || any.isLineSegments2 || o.userData.noAO) { o.visible = false; return; }
        if (!any.isMesh || !any.material) return;
        const list = Array.isArray(any.material) ? any.material : [any.material];
        const see = (m: Material) => m.transparent && m.opacity < 0.999;
        if (list.length > 1) list.forEach((m) => { if (m.visible && see(m)) { m.visible = false; hiddenMats.push(m); } });
        else if (see(list[0])) o.visible = false;
      });
    };
    gtao.restoreVisibility = () => {
      vis.forEach((v, o) => { o.visible = v; });
      vis.clear();
      hiddenMats.forEach((m) => { m.visible = true; });
      hiddenMats.length = 0;
    };
    gtao.setSize(w * pr, h * pr);
    composer.addPass(gtao);
    composer.addPass(new OutputPass());
    Q.composer = composer; Q.gtao = gtao; Q.rt = rt;
  }
  function info(): TwinQualityInfo { return { mode: Q.mode, level: Q.level, supportsHigh: supportsHigh(), reason: Q.reason }; }
  function applyQuality(level: "high" | "standard", reason: "slow" | null = null) {
    Q.level = level === "high" && supportsHigh() ? "high" : "standard";
    Q.reason = reason;
    if (Q.level === "high" && !Q.composer) {
      try { buildComposer(); } catch { Q.level = "standard"; Q.composer = null; }
    }
    const ms = Q.level === "high" ? 4096 : 2048;
    if (sun.shadow.mapSize.x !== ms) {
      sun.shadow.mapSize.set(ms, ms);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    decals.forEach((d) => { d.visible = Q.level !== "high"; });   // 고품질은 GTAO 가 접촉 그늘을 맡는다
    el.dataset.quality = Q.level;
    perf.length = 0; warm = 3;
    shadowDirty = true;
    resize();
    cb.onQuality?.(info());
  }
  // 자동일 때만: 앞 프레임에 이어 그린 프레임의 간격을 잰다(가만히 있다가 움직인 틈 · 셰이더 준비하는 첫 3프레임은 뺀다).
  // 중앙값이 48ms(약 20fps)를 넘으면 표준으로 내린다. 150ms(약 7fps)를 넘을 만큼 느리면 8프레임만 보고 바로 내린다.
  const perf: number[] = [];
  let warm = 3, lastRenderAt = 0;
  function perfSample(now: number, consecutive: boolean) {
    if (Q.mode === "auto" && Q.level === "high" && consecutive && lastRenderAt && now - lastRenderAt < 2000) {
      if (warm > 0) warm -= 1;
      else {
        perf.push(now - lastRenderAt);
        if (perf.length > 30) perf.shift();
        const s = [...perf].sort((x, y) => x - y), med = s[s.length >> 1];
        if ((perf.length >= 24 && med > 48) || (perf.length >= 8 && med > 150)) applyQuality("standard", "slow");
      }
    }
    lastRenderAt = now;
  }

  // ── 시점 — 기준점은 직선, 카메라는 기준점 둘레 구면으로 보간해 건물을 뚫고 지나가지 않게 ──────────────
  let tween: { t0: number; ms: number; q0: Vector3; q1: Vector3; r0: number; r1: number; th0: number; dth: number; ph0: number; ph1: number } | null = null;
  let zoomGoal: number | null = null;
  const zl = { min: 12, max: Math.max(420, start.dist * 3), atMin: false, atMax: false };
  const panOff = new Vector3(), lastT = new Vector3();
  let hasLastT = false;
  const sph0 = new Spherical(), sph1 = new Spherical();
  const vD = new Vector3(), vW = new Vector3(), vT = new Vector3(), vQ = new Vector3();
  const vU = new Vector3(), vR = new Vector3(), vUp = new Vector3();

  function flyTo(toP: Vector3, toT: Vector3, ms: number) {
    zoomGoal = null;
    const damp = controls.enableDamping;
    controls.enableDamping = false; controls.update(); controls.enableDamping = damp;   // 남은 관성 정리
    if (ms <= 0 || reducedMotion()) {
      tween = null;
      camera.position.copy(toP);
      controls.target.copy(toT);
      panOff.set(0, 0, 0); hasLastT = false;
      request();
      return;
    }
    sph0.setFromVector3(vD.copy(camera.position).sub(controls.target));
    sph1.setFromVector3(vW.copy(toP).sub(toT));
    const dth = Math.atan2(Math.sin(sph1.theta - sph0.theta), Math.cos(sph1.theta - sph0.theta));
    tween = { t0: performance.now(), ms, q0: controls.target.clone(), q1: toT.clone(), r0: Math.max(0.5, sph0.radius), r1: Math.max(0.5, sph1.radius),
      th0: sph0.theta, dth, ph0: sph0.phi, ph1: sph1.phi };
    request();
  }
  function stepTween(now: number) {
    if (!tween) return false;
    const s = clamp((now - tween.t0) / tween.ms, 0, 1), k = easeInOut(s);
    controls.target.lerpVectors(tween.q0, tween.q1, k);
    sph0.set(Math.exp(Math.log(tween.r0) + (Math.log(tween.r1) - Math.log(tween.r0)) * k), tween.ph0 + (tween.ph1 - tween.ph0) * k, tween.th0 + tween.dth * k);
    camera.position.setFromSpherical(sph0).add(controls.target);
    camera.lookAt(controls.target);
    if (s >= 1) { tween = null; panOff.set(0, 0, 0); hasLastT = false; }
    return true;
  }

  /** 개략 배치(내부 3D) 처음 방향 — 도로 쪽에서 비스듬히(방위 −0.5rad · 앙각 0.84rad) 내려다본다. 도로를 모르면 처음 시점 방위 */
  const insideDir = (() => {
    const elv = 0.84;
    let hx = startDir.x, hz = startDir.z;
    if (front) {
      const a = -0.5, fx = front.dir[0], fz = -front.dir[1];
      hx = fx * Math.cos(a) + fz * Math.sin(a); hz = -fx * Math.sin(a) + fz * Math.cos(a);
    }
    const l = Math.hypot(hx, hz) || 1;
    return new Vector3((hx / l) * Math.cos(elv), Math.sin(elv), (hz / l) * Math.cos(elv));
  })();
  /** 모드별 처음 시점(기준점 · 거리 · 방향) */
  function home() {
    const sel = inside();
    if (sel) return { target: new Vector3(0, sel.baseY + 0.6, 0), dist: Math.max(b.w, b.h, 8) * 2.15 + 10, dir: insideDir };
    if (mode === "exploded") {
      const h = stack.totalAbove + explodeOffset(twin.floors_above, GAP);
      return { target: new Vector3(0, h * 0.5, 0), dist: Math.max(start.dist, h * 1.9 + Math.max(b.w, b.h)), dir: startDir };
    }
    return { target: new Vector3(...start.target), dist: start.dist, dir: startDir };
  }
  /** 고른 층(없으면 건물 전체)의 높이 범위 — 층 분리 애니메이션 중에도 목표 위치 기준 · 개략 배치는 잘라 본 높이까지 */
  function focusRange() {
    const sel = inside();
    if (sel) return { y: sel.baseY + 0.6, lo: sel.baseY - 0.3, hi: sel.baseY + CUT + 0.9 };
    const f = selected === null ? null : floorObjs.find((x) => x.floor.lv === selected);
    if (!f) return { y: home().target.y, lo: Math.min(0, ...floorObjs.map((x) => x.baseY)), hi: topY() };
    const y0 = f.baseY + f.target;
    return { y: y0 + f.height / 2, lo: y0, hi: y0 + f.height };
  }
  /** 보는 방향 u(기준점→카메라)에서 범위 F 의 둘레가 화면 가운데(가장자리 도구를 피해 가로 80% · 세로 76%) 안에 드는 가장 가까운 거리 */
  function fitDist(F: { lo: number; hi: number }, T: Vector3, u: Vector3, right: Vector3, up: Vector3) {
    const tv = Math.tan(MathUtils.degToRad(camera.fov / 2)) * 0.76, th = Math.tan(MathUtils.degToRad(camera.fov / 2)) * camera.aspect * 0.8;
    let d = 0;
    for (const p of local) for (const y of [F.lo, F.hi]) {
      vQ.set(p[0] - T.x, y - T.y, -p[1] - T.z);
      const need = vQ.dot(u) + Math.max(Math.abs(vQ.dot(right)) / th, Math.abs(vQ.dot(up)) / tv);
      if (need > d) d = need;
    }
    return d;
  }
  /** 기준점에서 카메라 쪽으로 나가는 선이 건물 덩어리(여유 1.5m)를 벗어나는 거리 — 이보다 가까우면 카메라가 건물 속이다 */
  function exitDist(T: Vector3, u: Vector3) {
    const m = 1.5;
    const lim: [number, number, number, number][] = [[u.x, T.x, b.minX - m, b.maxX + m], [u.z, T.z, -b.maxY - m, -b.minY + m]];
    let t = Infinity;
    for (const [du, t0, lo, hi] of lim) {
      if (du > 1e-6) t = Math.min(t, (hi - t0) / du);
      else if (du < -1e-6) t = Math.min(t, (lo - t0) / du);
    }
    if (u.y > 1e-6) t = Math.min(t, (topY() + m - T.y) / u.y);
    return Number.isFinite(t) ? Math.max(0, t) + 0.5 : 0;
  }
  function viewBasis() {
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    vU.set(e[8], e[9], e[10]).normalize(); vR.set(e[0], e[1], e[2]).normalize(); vUp.set(e[4], e[5], e[6]).normalize();
  }
  /** 이 방향에서 고른 층이 화면에 온전히 남는 가장 가까운 거리(확대 한계) */
  function needDist(F: { y: number; lo: number; hi: number }) {
    viewBasis();
    vT.set(0, F.y, 0);
    return Math.max(fitDist(F, vT, vU, vR, vUp), exitDist(vT, vU), 8);
  }
  /**
   * 확대 한계 · 기준점 — 고른 층이 화면에 온전히 남는 선까지만 확대한다(그보다 가까우면 층이 잘리고 벽·바닥이 화면을 가린다).
   * 가까이 갈수록 기준점이 고른 층 가운데로 모이고(멀면 처음 시점 기준점), 사용자가 옮긴 만큼(panOff)은 그 범위 안에서 남는다.
   */
  function constrain(dt: number) {
    const H = home(), F = focusRange();
    const need = needDist(F);
    const dist = camera.position.distanceTo(controls.target);
    zl.min = need;
    zl.max = Math.max(420, H.dist * 3, need * 1.6);
    controls.minDistance = dist < need ? dist + (need - dist) * 0.25 : need;
    controls.maxDistance = zl.max;
    const s = clamp((dist - need) / Math.max(0.5, H.dist - need), 0, 1), k = s * s * (3 - 2 * s);
    if (hasLastT) panOff.add(vD.copy(controls.target).sub(lastT));
    panOff.clampLength(0, Rf * 1.2 * k);
    vW.set(0, F.y + (H.target.y - F.y) * k, 0).add(panOff);
    vD.copy(vW).sub(controls.target);
    let moved = false;
    if (vD.lengthSq() > 1e-6) {
      vD.multiplyScalar(ease(0.25, dt));
      controls.target.add(vD);
      camera.position.add(vD);
      moved = true;
    }
    lastT.copy(controls.target); hasLastT = true;
    if (zoomGoal != null) {
      const g = clamp(zoomGoal, need, zl.max), nd = dist + (g - dist) * ease(0.22, dt);
      vD.copy(camera.position).sub(controls.target).setLength(nd);
      camera.position.copy(controls.target).add(vD);
      if (Math.abs(nd - g) < 0.05) zoomGoal = null;
      moved = true;
    }
    return moved;
  }
  function zoomBy(f: number) {
    tween = null;
    const d = camera.position.distanceTo(controls.target);
    if (f < 1 && zl.atMin) { cb.onZoomLimit?.(); return; }
    zoomGoal = clamp(d * f, zl.min, zl.max);
    request();
  }
  function zoomState() {
    const d = camera.position.distanceTo(controls.target), atMin = d <= zl.min * 1.015, atMax = d >= zl.max * 0.985;
    if (atMin !== zl.atMin || atMax !== zl.atMax) {
      zl.atMin = atMin; zl.atMax = atMax;
      el.dataset.zoom = atMin ? "min" : atMax ? "max" : "";
      cb.onZoom?.({ atMin, atMax });
    }
  }

  // ── 층 위치 · 투명도 — 목표로 부드럽게(프레임 시간 기준) ─────────────────────
  const fading = new Map<MeshStandardMaterial, number>();
  function setOpacity(m: MeshStandardMaterial, op: number) {
    m.opacity = op;
    const see = op < 0.999;
    if (m.transparent !== see) { m.transparent = see; m.needsUpdate = true; }   // 불투명일 때만 접촉 그늘(AO) 깊이에 든다
    m.depthWrite = op >= PICK_MIN_OPACITY;
  }
  function fadeTo(m: MeshStandardMaterial, goal: number, instant: boolean) {
    if (instant || Math.abs(m.opacity - goal) < 0.004) { setOpacity(m, goal); fading.delete(m); } else fading.set(m, goal);
  }
  function stepFloors(dt: number) {
    let any = false;
    const k = 1 - Math.exp(-dt * 9);
    for (const f of floorObjs) {
      const d = f.target - f.offset;
      if (Math.abs(d) > 0.003) { f.offset += d * k; any = true; } else if (d !== 0) { f.offset = f.target; any = true; }
      f.group.position.y = f.baseY + f.offset;
    }
    syncRoof();
    fading.forEach((goal, m) => {
      const d = goal - m.opacity;
      if (Math.abs(d) < 0.004) { setOpacity(m, goal); fading.delete(m); } else setOpacity(m, m.opacity + d * Math.min(1, k * 1.3));
      any = true;
    });
    if (any) shadowDirty = true;
    return any;
  }

  // ── 그리기 ───────────────────────────────────────────────────────────────
  function renderNow() {
    if (shadowDirty) { renderer.shadowMap.needsUpdate = sunOn; shadowDirty = false; }
    if (Q.level === "high" && Q.composer) Q.composer.render(); else renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
    layoutOverlayTags();
    renders += 1;
    el.dataset.renders = String(renders);
  }

  function tick(now: number) {
    raf = 0;
    const consecutive = chained;
    chained = false;
    const dt = clamp(lastNow ? (now - lastNow) / 1000 : 1 / 60, 0.001, 0.05);
    lastNow = now;
    let busy = false;
    if (stepTween(now)) busy = true;
    if (stepFloors(dt)) busy = true;
    if (!tween) {
      if (constrain(dt)) busy = true;
      if (controls.update()) busy = true;
    }
    camera.updateMatrixWorld();
    updateOccluders();
    updateLabels();
    renderNow();
    zoomState();
    cb.onAzimuth?.((controls.getAzimuthalAngle() * 180) / Math.PI);
    perfSample(now, consecutive);
    if (busy && !disposed) { chained = true; request(); } else lastNow = 0;
  }

  // 카메라 → 대상 건물(아래·가운데·위 세 점) 시선을 가리는 주변 건물만 반투명으로. 60동 × 3선이라 프레임마다 돌려도 가볍다.
  const sight = new Ray();
  const probe = new Vector3();
  const hitAt = new Vector3();
  function updateOccluders() {
    if (!occluders.length || !neighbors.visible) return;
    const all = inside() !== null;   // 개략 배치 — 층 안을 내려다보므로 주변 건물은 모두 비킨다
    const top = Math.max(1, ...floorObjs.map((f) => f.baseY + f.offset + stack.floorH));
    const ys = [Math.min(2, top * 0.2), top * 0.55, top * 0.95];
    for (const o of occluders) {
      let hide = all;
      if (!hide && o.box) for (const y of ys) {
        probe.set(0, y, 0);
        sight.origin.copy(camera.position);
        sight.direction.copy(probe).sub(camera.position);
        const reach = sight.direction.length();
        sight.direction.normalize();
        if (sight.intersectBox(o.box, hitAt) && hitAt.distanceTo(camera.position) < reach - 0.5) { hide = true; break; }
      }
      if (hide !== o.ghost) { o.ghost = hide; o.mesh.material = hide ? nbGhost : nbSolid; }
    }
  }

  // ── 층 라벨 — 그 층 외곽선의 화면상 가장 오른쪽 점보다 오른쪽에 놓아 건물을 덮지 않고, 중요한 라벨부터 자리를 잡는다 ──────
  const vP = new Vector3();
  let floorRects: ScreenBox[] = [];   // 마지막으로 자리 잡은 층 라벨 + 화면 도구 — 개략 배치 라벨이 피한다
  function obstacleRects(): ScreenBox[] {
    if (!obstacles.length) return [];
    const cr = el.getBoundingClientRect(), out: ScreenBox[] = [];
    for (const o of obstacles) {
      if ((o as HTMLElement).hidden || !o.isConnected || !o.getClientRects().length) continue;
      const r = o.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      out.push({ l: r.left - cr.left, t: r.top - cr.top, r: r.right - cr.left, b: r.bottom - cr.top, ctl: true });
    }
    return out;
  }
  /** 층 분리 라벨의 전용 — 전유부 합(실측) 또는 추정(「약」). 단위 · 길이별로 한 번만 센다 */
  const exclCache = new Map<string, string | null>();
  function exclText(fl: TwinFloor, short: boolean): string | null {
    const k = `${fl.lv}|${unit}|${short ? 1 : 0}`;
    if (exclCache.has(k)) return exclCache.get(k) ?? null;
    const s = areaSummary(fl.units), e = fl.excl_est?.m2 ?? 0;
    const v = s.n > 0 && s.excl > 0 ? (short ? fmt(Math.round(s.excl)) : `전용 ${fmt(Math.round(s.excl))}`)
      : e > 0 ? (short ? `약 ${fmt(Math.round(e))}` : `전용 약 ${fmt(Math.round(e))}`) : null;
    exclCache.set(k, v);
    return v;
  }
  /** 층 라벨 — 「4F · 공실확정」(층 분리는 「· 전용 약 129㎡」를 붙인다). 좁은 화면은 층 이름(+ 전용)만 — 상태는 색 점 · aria-label */
  function labelText(f: FloorObj, compact: boolean) {
    const ex = mode === "exploded" ? exclText(f.floor, compact) : null;
    if (compact) return ex ? `${f.floor.label} · ${ex}` : f.floor.label;
    return `${f.floor.label} · ${TWIN_STATUS[f.floor.status].label}${ex ? ` · ${ex}` : ""}`;
  }
  function hideTag(f: FloorObj) { if (!f.tag.hidden) f.tag.hidden = true; }
  function updateLabels() {
    const W = el.clientWidth, H = el.clientHeight;
    if (!W || !H) return;
    const compact = W < COMPACT_W;
    const cands: { f: FloorObj; xr: number; xl: number; y: number; pri: number }[] = [];
    for (const f of floorObjs) {
      if (!f.wantLabel) { hideTag(f); continue; }
      const text = labelText(f, compact);
      if (text !== f.text) {
        f.text = text; f.tagText.nodeValue = text; f.lw = 0;
        f.tag.setAttribute("aria-label", compact ? labelText(f, false) : text);
      }
      const y0 = f.group.position.y, y1 = y0 + f.height;
      let mx = -Infinity, mn = Infinity;
      for (const p of local) for (const y of [y0, y1]) {
        vP.set(p[0], y, -p[1]).project(camera);
        if (vP.z < 1) { const sx = (vP.x * 0.5 + 0.5) * W; mx = Math.max(mx, sx); mn = Math.min(mn, sx); }
      }
      vP.set(pos[0], (y0 + y1) / 2, -pos[1]).project(camera);
      if (vP.z >= 1 || !Number.isFinite(mx)) { hideTag(f); continue; }
      const ax = (vP.x * 0.5 + 0.5) * W, ay = (-vP.y * 0.5 + 0.5) * H;
      if (ay < -12 || ay > H + 12) { hideTag(f); continue; }
      const isSel = f.floor.lv === selected;
      cands.push({ f, xr: Math.max(ax, mx) + 6, xl: mn - 6, y: ay, pri: isSel ? 3 : isVacantStatus(f.floor.status) ? 2 : 1 });
    }
    cands.sort((p, q) => q.pri - p.pri || q.f.floor.lv - p.f.floor.lv);
    const placed = cands.length ? obstacleRects() : [];
    for (const c of cands) {
      const t = c.f.tag;
      if (!c.f.lw) { t.hidden = false; c.f.lw = t.offsetWidth; c.f.lh = t.offsetHeight; }
      const lw = c.f.lw, lh = c.f.lh;
      const y0 = clamp(c.y - lh / 2, 4, Math.max(4, H - lh - 4));
      const fit = (x: number) => clamp(x, 4, Math.max(4, W - lw - 4));
      const hitAt = (x: number) => placed.find((p) => x < p.r + 3 && x + lw + 3 > p.l && y0 < p.b + 2 && y0 + lh + 2 > p.t);
      let x0 = fit(c.xr);
      let hit = hitAt(x0);
      // 화면 도구에 걸리면 그 도구 왼쪽으로 한 번 비켜 본다(층 높이는 그대로라 어느 층인지 헷갈리지 않는다)
      if (hit && hit.ctl) { const x1 = hit.l - lw - 4; if (x1 >= 4 && !hitAt(x1)) { x0 = x1; hit = undefined; } }
      // 고른 층은 건물 왼쪽에라도 단다
      if (hit && c.pri === 3) { const x2 = fit(c.xl - lw); if (!hitAt(x2)) { x0 = x2; hit = undefined; } }
      if (hit) { hideTag(c.f); continue; }
      placed.push({ l: x0, t: y0, r: x0 + lw, b: y0 + lh, ctl: false });
      if (t.hidden) t.hidden = false;
      t.style.transform = `translate(${x0.toFixed(1)}px, ${y0.toFixed(1)}px)`;
    }
    floorRects = placed;
  }

  // ── 층 안(개략 — 실측 아님) ───────────────────────────────────────────────
  // 층 분리: 층마다 바닥(빈 층은 상태 색 · 빗금) · 계단 · 승강기 · 칸막이 · 출입구 · 전면 띠(처음 층 분리할 때 만든다).
  // 개략 배치(내부 3D): 고른 층만 1.55m 에서 잘라 보고, 위층은 감추고 아래층은 흐린 덩어리로 둔다. 칸 넓이·자리는 planLayout
  // (2D 개략 배치도와 같은 칸). 상가정보 「영업 기록」 호실은 바닥을 영업 확인 색으로, 「기록 없음」은 먹색 테두리만(공실처럼 칠하지 않는다).
  const inMat = {
    core: trackM(new MeshStandardMaterial({ color: DETAIL.coreFloor, roughness: 0.9, fog: false })),
    ev: trackM(new MeshStandardMaterial({ color: DETAIL.ev, roughness: 0.6, metalness: 0.2, fog: false })),
    solid: trackM(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, fog: false })),
    slab: trackM(new MeshStandardMaterial({ color: DETAIL.slab, roughness: 0.95, side: DoubleSide, fog: false })),
    front: trackM(new MeshStandardMaterial({ color: DETAIL.front, roughness: 0.6, emissive: DETAIL.front, emissiveIntensity: 0.25, fog: false })),
    entry: trackM(new MeshStandardMaterial({ color: DETAIL.entry, roughness: 0.6, emissive: DETAIL.entry, emissiveIntensity: 0.35, fog: false })),
    glass: trackM(new MeshStandardMaterial({ color: "#9cc3e4", roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.38, depthWrite: false, fog: false })),
    store: trackM(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, fog: false })),
    ghost: trackM(new MeshStandardMaterial({ color: "#ffffff", roughness: 1, transparent: true, opacity: 0.22, depthWrite: false, fog: false })),
    noStore: trackM(new LineBasicMaterial({ color: VAC_LOOK.confirmed.line })),
  };
  const floorMats = new Map<VacKey, MeshStandardMaterial>();
  /** 임대 공간 바닥 — 빈 층은 상태의 생김새 그대로(확정 꽉 찬 연두 · 추정 빗금), 나머지는 밝은 바닥에 상태 색을 조금 섞는다 */
  const floorMatOf = (fl: TwinFloor) => {
    const { vac } = TWIN_STATUS[fl.status];
    let m = floorMats.get(vac);
    if (!m) {
      const map = isVacantStatus(fl.status) ? hatchOf(vac) : null;
      const color = new Color(VAC_LOOK[vac].fill);
      m = trackM(new MeshStandardMaterial(map ? { map, roughness: 0.9, fog: false }
        : { color: isVacantStatus(fl.status) ? color : new Color(DETAIL.floor).lerp(color, 0.35), roughness: 0.9, fog: false }));
      floorMats.set(vac, m);
    }
    return m;
  };
  const storeStateOf = (fl: TwinFloor, p: PlanPiece) => {
    if (!twin.stores_live || p.kind !== "unit") return null;
    const u = unitOfPiece(fl, p.ho ?? null, p.area);
    return u ? unitStoreState(u) : null;
  };
  /** 층 안 형상(층 바닥 = 0) — 층 분리(cut = null)와 개략 배치(cut = CUT)가 같은 칸을 쓴다 */
  function insideGroup(f: FloorObj, cut: number | null) {
    const fl = f.floor, lay = layoutOf(fl);
    const parts = insideParts({
      ring, pieces: lay.pieces, core: lay.core, entries: lay.entries, angle: lay.angle, frontTop: lay.frontTop,
      front: lay.frontEdge, floorH: f.height, cut, spans, storeEdge: fl.lv === 1 ? storeEdge : null, below: fl.lv < 0,
      storeUnits: lay.pieces.filter((p) => storeStateOf(fl, p) === "store"),
    });
    const group = new Group();
    const geos: BufferGeometry[] = [];
    const add = (g: BufferGeometry | null, m: Material, cast = true) => {
      if (!g) return null;
      geos.push(g);
      const x = new Mesh(g, m);
      x.castShadow = cast; x.receiveShadow = true;
      x.userData.lv = fl.lv;
      group.add(x);
      return x;
    };
    const hatch = add(parts.hatch, floorMatOf(fl), false);
    add(parts.coreFloor, inMat.core, false);
    add(parts.stores, inMat.store, false);
    add(parts.slab, inMat.slab);
    add(parts.solid, inMat.solid);
    add(parts.ev, inMat.ev);
    add(parts.front, inMat.front, false);
    add(parts.arrows, inMat.entry, false);
    add(parts.glass, inMat.glass, false);
    const none = lay.pieces.filter((p) => storeStateOf(fl, p) === "none");
    if (none.length) {
      const v: number[] = [];
      for (const p of none) p.poly.forEach((a, i) => { const q = p.poly[(i + 1) % p.poly.length]; v.push(a[0], 0.03, -a[1], q[0], 0.03, -q[1]); });
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(v, 3));
      geos.push(g);
      group.add(new LineSegments(g, inMat.noStore));
    }
    return { group, geos, hatch, lay };
  }
  // 층 분리 — 층 바닥판(아래에서 봐도 막힌 판) + 층 안. 처음 층 분리할 때 층마다 한 번 만든다(그 뒤로는 켜고 끄기만).
  let slabUnderGeo: BufferGeometry | null = null;
  function ensureContent(f: FloorObj) {
    if (f.content) return;
    const { group, geos: gs, hatch } = insideGroup(f, null);
    gs.forEach((g) => track(g));
    group.position.y = BAND_H;
    slabUnderGeo ??= track(capGeo(ring, 0.002));
    const under = new Mesh(slabUnderGeo, inMat.slab);
    under.castShadow = true; under.receiveShadow = true;
    under.userData.lv = f.floor.lv;
    const content = new Group();
    content.add(under, group);
    content.visible = false;
    f.group.add(content);
    f.content = content;
    f.pickFloor = hatch;
  }

  // 개략 배치(내부 3D) — 고른 층 하나. 라벨은 CSS2D(좁은 화면은 data-short 로 짧게 · layoutOverlayTags)
  let inner: { lv: number; unit: TwinAreaUnit; group: Group; geos: BufferGeometry[]; tags: PlanTag[] } | null = null;
  function clearInterior() {
    if (!inner) return;
    const rm: Object3D[] = [];
    inner.group.traverse((o) => { if (o instanceof CSS2DObject) rm.push(o); });
    rm.forEach((o) => o.removeFromParent());   // CSS2D DOM 도 떼어 낸다
    inner.geos.forEach((g) => g.dispose());
    inner.group.removeFromParent();
    inner = null;
  }
  /** `opt` — 자리가 없으면 숨겨도 되는 라벨(계단 · 승강기 · 호실: 3D 모양 · 범례 · 오른쪽 패널에 같은 정보) */
  const planTag = (full: string, short: string, cls: string, opt = false) => {
    const t = document.createElement("div");
    t.className = cls;
    t.textContent = full;
    t.dataset.full = full;
    t.dataset.short = short;
    if (opt) t.dataset.opt = "1";
    return new CSS2DObject(t);
  };
  function buildInterior() {
    const f = inside();
    const want = f ? f.floor.lv : null;
    if (inner && inner.lv === want && inner.unit === unit) return;
    clearInterior();
    shadowDirty = true;
    if (!f || want === null) return;
    const root = new Group();
    root.name = "twin-inside";
    const geos: BufferGeometry[] = [];
    // 아래층 — 흐린 덩어리(고른 층 바닥판 아래까지). 위층은 그리지 않는다.
    if (f.floor.lv > 1 && f.baseY - 0.3 > 0.1) {
      const g = prism(ring, 0, f.baseY - 0.3);
      g.deleteAttribute("color");
      geos.push(g);
      const m = new Mesh(g, inMat.ghost);
      m.userData.noAO = true;
      root.add(m);
    }
    const { group, geos: gs, lay } = insideGroup(f, CUT);
    geos.push(...gs);
    // 1층은 도로 · 보도 면(0.04~0.11m — twinRoads) 위로 올린다 — 도로 폭 추정이 건물에 걸치면 바닥 절반이 보도에 덮여 일부만 빈 층처럼 보였다
    group.position.y = f.baseY + (f.floor.lv === 1 ? 0.12 : 0);
    root.add(group);

    const fl = f.floor, y = f.baseY, { pieces, areas, entries } = lay;
    const put = (o: CSS2DObject, x: number, yy: number, n: number, cy = 1) => { o.position.set(x, yy, -n); o.center.set(0.5, cy); root.add(o); };
    const biggest = (kind: PlanPiece["kind"]) => pieces.filter((p) => p.kind === kind)
      .reduce<PlanPiece | null>((a, c) => (!a || ringArea(c.poly) > ringArea(a.poly) ? c : a), null);
    const vacant = isVacantStatus(fl.status);
    if (!pieces.length) {
      // 전유부도 전용 추정도 없는 층 — 칸을 지어내지 않는다
      put(planTag(`전용면적 자료 없음 · 층 바닥 ${fl.area_m2 != null ? fmt(fl.area_m2) : "자료 없음"}`, "전용면적 자료 없음", "twin3d-unit-label is-empty"), 0, y + 0.8, 0);
    }
    // 임대 공간(일반건축물) · 공용 — 넓이는 대장(층 바닥) · 전용은 추정 · 자리는 개략
    const lease = biggest("lease"), common = biggest("common");
    if (lease) {
      const ex = fmt(Math.round(areas.excl));
      const t = planTag(`임대 공간${vacant ? " · 공실" : ""} · 전용 약 ${ex}(추정)`, `임대${vacant ? " · 공실" : ""} · ${ex}`, "twin3d-unit-label is-lease");
      markDot(t.element, TWIN_STATUS[fl.status].vac);
      put(t, lease.at[0], y + 0.4, lease.at[1]);
    }
    if (common && areas.common > 0) {
      const c = fmt(Math.round(areas.common)), about = areas.exclEstimated ? "약 " : "";
      put(planTag(`공용 ${about}${c}${areas.stair || areas.elevators ? " · 화장실·복도 등" : ""}`, `공용 ${c}`, "twin3d-unit-label is-common"),
        common.at[0], y + 0.4, common.at[1]);
    }
    // 계단 · 승강기 — 승강기 대수는 대장(실측), 계단실 넓이는 층별개요 행이 있을 때만 실측, 자리는 개략
    const stair = biggest("stair"), ev = pieces.find((p) => p.kind === "ev");
    if (stair) put(planTag(areas.stair?.measured ? `계단 · 계단실 ${fmt(Math.round(areas.stair.m2))}(대장)` : "계단", "계단", "twin3d-unit-label is-common", true),
      stair.at[0], y + 2.0, stair.at[1]);
    if (ev) put(planTag(`승강기 ${areas.elevators}대(대장)`, "EV", "twin3d-unit-label is-ev", true), ev.at[0], y + CUT + 1.3, ev.at[1]);
    // 전유부 호실 — 많거나(24 초과) 층 일부의 작은 블록이면 한 장으로 묶는다(호실별 목록은 오른쪽 패널 · 2D 배치도)
    const units = pieces.filter((p) => p.kind === "unit");
    const detail = units.length <= 24;
    const byHo = new Map(units.map((p) => [unitKey(p), p.area]));   // 한 호실이 두 줄에 걸치면 조각이 둘이다
    const unitSum = [...byHo.values()].reduce((t, v) => t + v, 0);
    if (units.length > 24 || (units.length > 1 && unitSum / (fl.area_m2 ?? ringArea(local)) < 0.15)) {
      const cx = units.reduce((t, p) => t + p.at[0], 0) / units.length, cy = units.reduce((t, p) => t + p.at[1], 0) / units.length;
      put(planTag(`전유부 ${byHo.size}호실 · 전용 ${fmt(unitSum)}`, `${byHo.size}호실`, "twin3d-unit-label"), cx, y + 0.5, cy);
    } else [...units.reduce((m, p) => {
      // 한 호실이 두 줄에 걸쳐 조각이 둘이면 큰 조각에만 라벨 하나(같은 라벨 두 개가 자리를 먹어 다른 호실 라벨이 숨지 않게)
      const k = unitKey(p), q = m.get(k);
      if (!q || ringArea(p.poly) > ringArea(q.poly)) m.set(k, p);
      return m;
    }, new Map<string, PlanPiece>()).values()].forEach((p, i) => {
      const ho = p.ho ? (/호$/.test(p.ho) ? p.ho : `${p.ho}호`) : "호수 미상";
      put(planTag(detail ? `${ho} · 전용 ${fmt(p.area)}` : ho, ho, "twin3d-unit-label", true), p.at[0], y + 0.5 + (detail && i % 2 ? 1.4 : 0), p.at[1]);
    });
    // 출입구(개략) — 1층 주 출입구는 전면 도로에서, 그 밖의 층은 공용 블록(계단·승강기 홀)에서 임대 공간으로
    for (const e of entries) {
      if (e.kind === "main") {
        put(planTag(`→ 주 출입구 · 전면 ${front?.name ?? "도로"}에서 바로 진입`, "→ 주 출입구", "twin3d-unit-label is-entry"),
          e.at[0] - e.dir[0] * 2.2, y + 0.6, e.at[1] - e.dir[1] * 2.2);
      } else {
        const how = fl.lv > 1 ? (areas.elevators ? "계단·승강기 홀에서 진입" : "계단 홀에서 진입") : "공용 계단에서 진입";
        put(planTag(`→ 출입문 · ${how}`, "→ 출입문", "twin3d-unit-label is-entry"), e.at[0] + e.dir[0] * 3.4, y + 0.6, e.at[1] + e.dir[1] * 3.4);
      }
    }
    if (front && !entries.some((e) => e.kind === "main")) {
      put(planTag(`▼ 전면 · ${front.name}`, "▼ 전면", "twin3d-front-label"), front.edge[0] + front.dir[0] * 1.8, y + 0.3, front.edge[1] + front.dir[1] * 1.8, 0.5);
    }
    scene.add(root);
    // 겹침 정리 순서 — 전면 · 출입구(바닥 자리를 가리키는 화살표)가 먼저 자리를 잡고, 넓이 라벨 → 공용 · 계단 · 승강기 순으로 비킨다
    const tags: PlanTag[] = [];
    root.traverse((o) => { if (o instanceof CSS2DObject) tags.push({ o, w: 0, h: 0, dx: 0, dy: 0 }); });
    const has = (o: CSS2DObject, c: string) => o.element.classList.contains(c);
    const rank = (o: CSS2DObject) => (has(o, "twin3d-front-label") || has(o, "is-entry") ? 0 : has(o, "is-common") || has(o, "is-ev") ? 2 : 1);
    tags.sort((a, c) => rank(a.o) - rank(c.o));
    inner = { lv: want, unit, group: root, geos, tags };
  }

  // CSS2D 라벨의 화면 상자 — 앵커를 투영해 잰다(크기만 처음 한 번 DOM 에서). 숨겨졌거나 아직 붙지 않았으면 null.
  function tagBox(p: PlanTag) {
    const e = p.o.element;
    if (e.style.display === "none" || !e.isConnected) return null;
    if (!p.w) { p.w = e.offsetWidth; p.h = e.offsetHeight; }
    if (!p.w) return null;
    vP.setFromMatrixPosition(p.o.matrixWorld).project(camera);
    const x = (vP.x * 0.5 + 0.5) * el.clientWidth, y = (-vP.y * 0.5 + 0.5) * el.clientHeight;
    return { l: x - p.o.center.x * p.w, t: y - p.o.center.y * p.h, w: p.w, h: p.h };
  }

  /** 개략 배치 라벨 글 하나의 크기(px) — 글마다 처음 한 번만 DOM 에서 잰다(잴 때만 글을 잠깐 바꾼다) */
  function tagSize(p: PlanTag, text: string) {
    const sizes = (p.sizes ??= new Map());
    const memo = sizes.get(text);
    if (memo) return memo;
    const e = p.o.element;
    if (!e.offsetWidth) return { w: 0, h: 0 };   // 아직 안 그려짐 — 글을 바꿔 가며 재지 않는다
    const cur = e.textContent;
    e.textContent = text;
    const s = { w: e.offsetWidth, h: e.offsetHeight };
    e.textContent = cur;
    if (s.w) sizes.set(text, s);
    return s;
  }

  // CSS2DRenderer 는 라벨을 앵커 자리에 놓기만 한다 — 층 라벨 · 화면 도구 다음으로 자리를 정리한다(2026-12-04).
  // ① 개략 배치 라벨: 순서(전면 · 출입구 → 넓이 · 호실 → 공용 · 계단 · 승강기)대로, 서로 · 층 라벨 · 화면 도구와 겹치면 위아래(높은 건물은 옆)로
  //    비킨다(nudgeTags). 긴 글로 자리가 없으면 짧은 글(data-short — 좁은 화면은 처음부터 짧은 글)로, 그래도 없으면
  //    계단 · 승강기 · 호실(data-opt)은 숨기고 전면 · 출입구 · 넓이 · 공용은 겹친 채 둔다. 시점을 바꿔 자리가 나면 다시 보인다.
  //    CSS2DRenderer 가 프레임마다 transform 을 다시 쓰므로 비키는 값은 따로 `translate` 속성에 둔다(이미지 저장도 이 자리를 쓴다).
  // ② 도로 이름: 배경 정보라 비키지 않고, 앞의 것들이나 먼저 놓인 도로 이름과 겹치면 숨긴다(주소 도로가 먼저).
  function layoutOverlayTags() {
    if (!el.clientWidth || !el.clientHeight) return;
    const planTags = inner?.tags ?? [];
    if (!planTags.length && !roadTags.length) return;
    const compact = el.clientWidth < COMPACT_W;
    const taken: ScreenRect[] = [...(floorRects.length ? floorRects : obstacleRects())];
    const clash = (r: ScreenRect) => taken.some((q) => r.l < q.r && r.r > q.l && r.t < q.b && r.b > q.t);
    type Pick = { text: string; r: ScreenRect; dx: number; dy: number };
    for (const p of planTags) {
      const e = p.o.element;
      if (e.style.display === "none" || !e.isConnected) continue;
      vP.setFromMatrixPosition(p.o.matrixWorld).project(camera);
      const x = (vP.x * 0.5 + 0.5) * el.clientWidth, y = (-vP.y * 0.5 + 0.5) * el.clientHeight;
      const full = e.dataset.full ?? "", short = e.dataset.short || full;
      let first: Pick | null = null, fit: Pick | null = null;
      for (const text of compact || short === full ? [short] : [full, short]) {
        const sz = tagSize(p, text);
        if (!sz.w) continue;
        const b = { l: x - p.o.center.x * sz.w, t: y - p.o.center.y * sz.h, w: sz.w, h: sz.h };
        const [m] = nudgeTags([b], taken);
        const dx = Math.round(m.dx), dy = Math.round(m.dy);
        const c: Pick = { text, r: { l: b.l + dx, t: b.t + dy, r: b.l + dx + b.w, b: b.t + dy + b.h }, dx, dy };
        first ??= c;
        if (!clash(c.r)) { fit = c; break; }
      }
      if (!first) continue;   // 아직 크기를 못 잼(붙기 전)
      const use = fit ?? first, hide = !fit && e.dataset.opt === "1";
      if (!hide) taken.push(use.r);
      if (e.textContent !== use.text) e.textContent = use.text;
      if (hide !== !!p.off) { p.off = hide; e.style.visibility = hide ? "hidden" : ""; }
      if (use.dx !== p.dx || use.dy !== p.dy) {
        p.dx = use.dx; p.dy = use.dy;
        e.style.translate = use.dx || use.dy ? `${use.dx}px ${use.dy}px` : "";
      }
    }
    for (const p of roadTags) {
      const b = tagBox(p);
      if (!b) continue;
      const r: ScreenRect = { l: b.l, t: b.t, r: b.l + b.w, b: b.t + b.h };
      const off = taken.some((q) => r.l < q.r && r.r > q.l && r.t < q.b && r.b > q.t);
      if (!off) taken.push(r);
      if (off !== p.off) { p.off = off; p.o.element.style.visibility = off ? "hidden" : ""; }
    }
  }

  /** 외벽 톤 — 판석에 층 상태 색을 섞는 비율. 빈 층은 다른 층보다 진하고 「공실만 강조」에서 가장 진하다(추정 층은 그때 벽도 빗금) · 띠 밝기 */
  function applyTints() {
    for (const f of floorObjs) {
      const isSel = f.floor.lv === selected, hov = f.floor.lv === hoverLv && !isSel, vac = isVacantStatus(f.floor.status);
      const only = mode === "vacant" && vac;
      const k = only ? 0.88 : vac ? (isSel ? 0.66 : hov ? 0.58 : 0.48) : isSel ? 0.42 : hov ? 0.33 : 0.2;
      f.wallMat.color.copy(STONE).lerp(f.color, k);
      f.capMat.color.copy(f.wallMat.color);
      if (f.wallHatch) {
        f.wallMat.map = only ? f.wallHatch : stone.map;
        if (only) f.wallMat.color.setScalar(0.94);
      }
      f.bandMat.emissiveIntensity = isSel ? 0.35 : hov ? 0.3 : 0.12;
    }
    request();
  }

  function applyVisuals(instant = false) {
    const now = instant || reducedMotion();
    const sel = inside();
    const split = mode === "exploded" && !sel;
    const under = !!sel && sel.floor.lv < 0;   // 지하층 안을 볼 때는 지면 · 도로를 걷는다
    const showGroundThin = !sel && (mode !== "exterior" || (selected !== null && selected < 0));
    groundMat.opacity = showGroundThin && twin.floors_below > 0 ? 0.4 : 1;
    groundMat.depthWrite = groundMat.opacity === 1;
    ground.visible = !under;
    roadLayer.group.visible = roadsOn && !under;
    trees.visible = treesOn && roadsOn && !sel;
    // 지붕 — 층 분리 · 개략 배치 때는 걷고, 「공실만 강조」에서 맨 위층이 비켜 서면(공실 아님) 같이 걷는다
    roof.visible = !!topFloor && !sel && !split && !(mode === "vacant" && !isVacantStatus(topFloor.floor.status));
    let selObj: FloorObj | null = null;
    for (const f of floorObjs) {
      const isSel = f.floor.lv === selected;
      if (isSel) selObj = f;
      const vac = isVacantStatus(f.floor.status);
      const ghost = mode === "vacant" && !vac;
      // 층 분리 — 외벽을 반투명으로 열어 층 바닥과 층 안(개략)을 보인다
      const op = ghost ? 0.18 : split ? (isSel ? 0.3 : 0.17) : 1;
      fadeTo(f.wallMat, op, now);
      const see = op < 0.999;
      f.group.visible = !sel;
      f.walls.castShadow = !see;
      f.band.visible = !ghost;
      for (const m of [f.glass, f.store, f.frames]) if (m) m.visible = !see;
      f.cap.visible = mode === "vacant" && vac;
      if (split) ensureContent(f);
      if (f.content) f.content.visible = split;
      f.line.visible = split && !isSel;
      f.pickable = !sel && (split || !ghost);
      f.target = mode === "exploded" ? explodeOffset(f.floor.lv, GAP) : 0;
      if (now) { f.offset = f.target; f.group.position.y = f.baseY + f.offset; }
      // 키 큰 건물은 층 라벨이 겹친다 — 빈 층·선택 층만. 공실 강조 때는 빈 층만. 개략 배치 때는 층 라벨 대신 칸 라벨.
      f.wantLabel = labelsOn && !sel && (isSel || (mode === "vacant" ? vac : !tall || vac));
      f.tag.classList.toggle("is-selected", isSel);
    }
    if (now) syncRoof();
    // 고른 층 굵은 윤곽(개략 배치 때는 잘라 본 벽이 대신한다)
    if (selObj && !sel) {
      let g = selGeos.get(selObj.edgesKey);
      if (!g) { g = new LineSegmentsGeometry().fromEdgesGeometry(edgeGeos.get(selObj.edgesKey)!); selGeos.set(selObj.edgesKey, g); }
      selLine.geometry = g;
      if (selLine.parent !== selObj.group) selObj.group.add(selLine);
      selLine.visible = true;
    } else { selLine.visible = false; selLine.removeFromParent(); }
    applyTints();
    buildInterior();
    shadowDirty = true;
    request();
  }

  const floorCenter = (lv: number) => {
    const f = floorObjs.find((x) => x.floor.lv === lv);
    return f ? f.baseY + f.target + (f.height / 2) : start.target[1];
  };

  /** 고른 층으로 — 지금 보는 방향 그대로, 확대 한계와 처음 시점 사이에서 기준점이 흐르지 않을 자리로 간다 */
  function focusFloor(lv: number, closeUp = false) {
    const F = focusRange(), H = home();
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (dir.y < 0.25) dir.setY(0.35).normalize();
    const need = needDist(F);
    const cur = camera.position.distanceTo(controls.target);
    const dist = closeUp ? need * 1.12 : clamp(Math.min(cur, 90), need * 1.2, Math.max(need * 1.2, H.dist));
    const s = clamp((dist - need) / Math.max(0.5, H.dist - need), 0, 1), k = s * s * (3 - 2 * s);
    const toT = new Vector3(0, floorCenter(lv) + (H.target.y - floorCenter(lv)) * k, 0);
    flyTo(toT.clone().add(dir.multiplyScalar(dist)), toT, closeUp ? 700 : 600);
  }

  // ── 포인터 — 투명한 층은 맞지 않는다(층 분리 화면은 예외) · 호버 레이캐스트는 프레임당 한 번 ─────────
  const ray = new Raycaster();
  const ndc = new Vector2();
  const pick = (cx: number, cy: number): FloorObj | null => {
    if (inside()) return null;   // 개략 배치 — 층은 층 버튼 · 목록으로 바꾼다
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const pool: Object3D[] = [];
    for (const f of floorObjs) if (f.pickable) {
      pool.push(f.walls);
      if (f.band.visible) pool.push(f.band);
      if (f.cap.visible) pool.push(f.cap);
      if (f.pickFloor && f.content?.visible) pool.push(f.pickFloor);
    }
    if (roof.visible && topFloor?.pickable) pool.push(...roofPick);
    const lv = ray.intersectObjects(pool, false)[0]?.object.userData.lv;
    return typeof lv === "number" ? floorObjs.find((f) => f.floor.lv === lv) ?? null : null;
  };
  let down: { x: number; y: number } | null = null;
  let hoverRaf = 0;
  let last: { x: number; y: number } | null = null;
  const dom = renderer.domElement;
  const setHover = (lv: number | null) => { if (lv !== hoverLv) { hoverLv = lv; applyTints(); } };
  const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
  const onUp = (e: PointerEvent) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 5) return;
    const f = pick(e.clientX, e.clientY);
    if (f) cb.onSelect(f.floor.lv);
  };
  const onDbl = (e: MouseEvent) => {
    const f = pick(e.clientX, e.clientY);
    if (!f) return;
    cb.onSelect(f.floor.lv);
    focusFloor(f.floor.lv, true);
  };
  const onMove = (e: PointerEvent) => {
    last = { x: e.clientX, y: e.clientY };
    if (hoverRaf || e.buttons) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0;
      if (!last) return;
      const f = e.pointerType === "mouse" ? pick(last.x, last.y) : null;
      const r = dom.getBoundingClientRect();
      dom.style.cursor = f ? "pointer" : "grab";
      setHover(f ? f.floor.lv : null);
      cb.onHover?.(f ? { floor: f.floor, x: last.x - r.left, y: last.y - r.top } : null);
    });
  };
  const onLeave = () => { last = null; setHover(null); cb.onHover?.(null); };
  const onLost = (e: Event) => { e.preventDefault(); cb.onContextLost?.(); };
  const onWheel = (e: WheelEvent) => { tween = null; zoomGoal = null; if (e.deltaY < 0 && zl.atMin) cb.onZoomLimit?.(); };
  const onStart = () => { tween = null; zoomGoal = null; };
  dom.addEventListener("pointerdown", onDown);
  dom.addEventListener("pointerup", onUp);
  dom.addEventListener("pointermove", onMove);
  dom.addEventListener("pointerleave", onLeave);
  dom.addEventListener("dblclick", onDbl);
  dom.addEventListener("wheel", onWheel, { passive: true });
  dom.addEventListener("webglcontextlost", onLost);
  controls.addEventListener("change", request);
  controls.addEventListener("start", onStart);

  function resize() {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    const pr = maxPR();
    if (renderer.getPixelRatio() !== pr) renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    dom.style.width = `${w}px`;
    dom.style.height = `${h}px`;
    labelRenderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (Q.composer) { Q.composer.setPixelRatio(pr); Q.composer.setSize(w, h); }
    selLineMat.resolution.set(w, h);
    [...(inner?.tags ?? []), ...roadTags].forEach((p) => { p.w = 0; });   // 좁은 화면 CSS 로 글자 크기가 바뀔 수 있다 — 다시 잰다
    request();
  }
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(el);
  // 웹 글꼴이 늦게 들어오면 라벨 폭을 다시 잰다
  void document.fonts?.ready.then(() => {
    floorObjs.forEach((f) => { f.lw = 0; });
    [...(inner?.tags ?? []), ...roadTags].forEach((p) => { p.w = 0; });
    request();
  });
  applyQuality(Q.mode === "auto" ? autoLevel() : Q.mode);
  applyVisuals(true);

  const levels = twin.floors.map((f) => f.lv);
  const spherical = new Spherical();

  // ── 이미지 저장 — 그림 + 라벨(DOM) + 아래 출처·범례 줄 ─────────────────────────
  const roundRect = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  };
  function snapshot(o: TwinSnapshotOptions): string | null {
    tween = null;
    camera.updateMatrixWorld();
    updateLabels();
    renderNow();
    const src = renderer.domElement, W = src.width, H = src.height, cw = el.clientWidth || 1, pr = W / cw;
    const lines = o.footer, legend = o.legend;
    const footH = Math.round((22 + lines.length * 20 + (legend.length ? 26 : 0)) * pr);
    const c = document.createElement("canvas");
    c.width = W; c.height = H + footH;
    const g = c.getContext("2d");
    if (!g) return null;
    g.drawImage(src, 0, 0);
    const cr = el.getBoundingClientRect();
    const tags = [...labelLayer.querySelectorAll<HTMLElement>(".twin3d-label, .twin3d-unit-label, .twin3d-front-label, .twin3d-road-label")];
    for (const t of tags) {
      if (t.hidden || t.style.display === "none" || t.style.visibility === "hidden" || !t.getClientRects().length) continue;
      const r = t.getBoundingClientRect();
      if (r.right < cr.left || r.left > cr.right || r.bottom < cr.top || r.top > cr.bottom) continue;
      const cs = getComputedStyle(t), x = (r.left - cr.left) * pr, y = (r.top - cr.top) * pr, w = r.width * pr, h = r.height * pr;
      const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 6, r.height / 2) * pr;
      roundRect(g, x, y, w, h, rad);
      g.fillStyle = cs.backgroundColor; g.fill();
      if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none") { g.lineWidth = parseFloat(cs.borderTopWidth) * pr; g.strokeStyle = cs.borderTopColor; g.stroke(); }
      if (t.classList.contains("twin3d-label") || t.classList.contains("is-lease")) {
        drawVacSwatch(g, VAC_LOOK[(t.dataset.look ?? "unknown") as VacKey], x + 6 * pr, y + (h - 9 * pr) / 2, 9 * pr);
      }
      const node = [...t.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue?.trim());
      if (!node) continue;
      const range = document.createRange(); range.selectNodeContents(node);
      const tr = range.getBoundingClientRect();
      g.font = `${cs.fontWeight} ${parseFloat(cs.fontSize) * pr}px ${cs.fontFamily}`;
      g.fillStyle = cs.color; g.textBaseline = "middle";
      g.fillText(node.nodeValue ?? "", (tr.left - cr.left) * pr, (tr.top - cr.top + tr.height / 2) * pr);
    }
    g.fillStyle = "#ffffff"; g.fillRect(0, H, W, footH);
    g.fillStyle = "#e5e8eb"; g.fillRect(0, H, W, pr);
    const font = '"Pretendard", -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
    let y = H + 18 * pr;
    lines.forEach((t, i) => {
      g.font = `${i === 0 ? 700 : 500} ${(i === 0 ? 14 : 12) * pr}px ${font}`;
      g.fillStyle = i === 0 ? "#191f28" : "#4e5968"; g.textBaseline = "middle";
      g.fillText(t, 14 * pr, y);
      y += 20 * pr;
    });
    if (legend.length) {
      let x = 14 * pr;
      g.font = `500 ${12 * pr}px ${font}`; g.textBaseline = "middle";
      legend.forEach((it) => {
        if (it.vac) drawVacSwatch(g, VAC_LOOK[it.vac], x, y - 5 * pr, 10 * pr);
        else { g.fillStyle = it.color; roundRect(g, x, y - 5 * pr, 10 * pr, 10 * pr, 2 * pr); g.fill(); }
        x += 15 * pr;
        g.fillStyle = "#4e5968"; g.fillText(it.text, x, y);
        x += g.measureText(it.text).width + 14 * pr;
      });
    }
    try { return c.toDataURL("image/png"); } catch { return null; }
  }

  function resetView() {
    const H = home();
    flyTo(H.target.clone().add(H.dir.clone().multiplyScalar(H.dist)), H.target, 600);
  }

  return {
    setMode(next) {
      if (next === mode) return;
      const was = mode;
      mode = next;
      applyVisuals();
      // 층 분리로 들어가거나 나올 때 — 보는 방향은 그대로, 기준점·거리는 그 모드의 처음 시점으로
      if (!inside() && (next === "exploded" || was === "exploded")) {
        const H = home();
        const dir = camera.position.clone().sub(controls.target).normalize();
        flyTo(H.target.clone().add(dir.multiplyScalar(H.dist)), H.target, 700);
      }
    },
    setNeighbors(on) { neighbors.visible = on; shadowDirty = true; request(); },
    setRoads(on) { roadsOn = on; applyVisuals(); },
    roadStats: roadLayer.stats,
    setLabels(on) { labelsOn = on; applyVisuals(); },
    setPlan(on) {
      if (on === planOn) return;
      const was = inside();
      planOn = on;
      applyVisuals();
      if (inside() !== was) resetView();
    },
    setTrees(on) { treesOn = on; applyVisuals(); },
    trees: treeCount,
    selectFloor(lv, focus = false) {
      const was = inside();
      selected = lv;
      applyVisuals();
      const now = inside();
      if (now !== was) { resetView(); return; }   // 개략 배치 중 다른 층 — 그 층 안을 처음 시점으로
      if (focus && lv !== null && !now) focusFloor(lv);
    },
    resetView,
    handleKey(key) {
      if (key === "Home") { this.resetView(); return true; }
      if (key === "PageUp" || key === "PageDown") {
        const dir = key === "PageUp" ? 1 : -1;
        const next = adjacentLevel(levels, selected, dir);
        if (next === null) cb.onEdge?.(dir); else cb.onSelect(next);
        return true;
      }
      if (key === "+" || key === "=") { zoomBy(0.8); return true; }
      if (key === "-" || key === "_") { zoomBy(1.25); return true; }
      spherical.setFromVector3(camera.position.clone().sub(controls.target));
      const next = nudgeOrbit({ azimuth: spherical.theta, polar: spherical.phi, radius: spherical.radius }, key,
        { minPolar: MIN_POLAR, maxPolar: MAX_POLAR, minRadius: controls.minDistance, maxRadius: controls.maxDistance });
      if (!next) return false;
      spherical.set(next.radius, next.polar, next.azimuth);
      flyTo(new Vector3().setFromSpherical(spherical).add(controls.target), controls.target.clone(), 260);
      return true;
    },
    zoomIn() { zoomBy(0.72); },
    zoomOut() { zoomBy(1.38); },
    setQuality(m) {
      Q.mode = m;
      applyQuality(m === "auto" ? autoLevel() : m);
    },
    quality: info,
    setObstacles(els) {
      const next = els.filter((x): x is Element => !!x);
      if (next.length === obstacles.length && next.every((x, i) => x === obstacles[i])) return;
      obstacles = next;
      request();
    },
    setAreaUnit(u) { if (u !== unit) { unit = u; buildInterior(); request(); } },
    snapshot,
    shadowNote,
    dispose() {
      roadLayer.dispose();   // 도로 라벨(CSS2D)을 하나씩 떼어 HTML 도 지운다 · 도로 형상·재질 해제
      clearInterior();
      stone.map.dispose(); stone.bump.dispose(); facade.dispose();
      hatchTexs.forEach((t) => t.dispose());
      treeMeshes.forEach((m) => m.dispose());
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      if (hoverRaf) cancelAnimationFrame(hoverRaf);
      ro?.disconnect();
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointerup", onUp);
      dom.removeEventListener("pointermove", onMove);
      dom.removeEventListener("pointerleave", onLeave);
      dom.removeEventListener("dblclick", onDbl);
      dom.removeEventListener("wheel", onWheel);
      dom.removeEventListener("webglcontextlost", onLost);
      controls.removeEventListener("change", request);
      controls.removeEventListener("start", onStart);
      controls.dispose();
      // CSS2DObject 는 removed 이벤트로만 자기 DOM 을 뗀다 — 장면을 비워 둔다.
      const rm: Object3D[] = [];
      scene.traverse((o) => { if (o instanceof CSS2DObject) rm.push(o); });
      rm.forEach((o) => o.removeFromParent());
      floorObjs.forEach((f) => f.tag.remove());
      selGeos.forEach((g) => g.dispose());
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      sky.dispose();
      envTex.dispose();
      if (Q.composer) { Q.gtao?.dispose(); Q.composer.dispose(); Q.rt?.dispose(); }
      sun.shadow.map?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      dom.remove();
      labelRenderer.domElement.remove();
    },
  };
}
