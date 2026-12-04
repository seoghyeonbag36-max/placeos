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
 * - 표현용 디테일: 층 띠(슬래브 끝선) · 창틀 · 창턱(창과 같은 자리 · 실측 아님). 시안의 판석 외벽 · 가로수 · 옥상 설비는
 *   실측 근거가 없어 옮기지 않았다(합성값을 실측처럼 보이지 않는다).
 * - 보기 편의: 시간 기준 부드러운 이동 · 층 분리(반투명 벽 + 바닥판) · 올려 보기(호버) 강조 · 굵은 선택 윤곽 · 층 라벨 겹침 정리
 *   (건물 옆 · 화면 도구 피하기 · 좁은 화면 약식) · 확대 한계 = 고른 층이 화면에 온전히 남는 선 · 라벨 포함 이미지 저장.
 */
import {
  BackSide, Box3, BoxGeometry, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, EdgesGeometry, ExtrudeGeometry,
  Float32BufferAttribute, Fog, Group, HalfFloatType, HemisphereLight, LineBasicMaterial, LineSegments, Material, MathUtils, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, Object3D, PCFSoftShadowMap, PerspectiveCamera, PMREMGenerator, Ray,
  Raycaster, RepeatWrapping, Scene, Shape, ShapeGeometry, Path, Spherical, SphereGeometry, SRGBColorSpace, Texture, Vector2, Vector3,
  WebGLRenderer, WebGLRenderTarget, type UVGenerator,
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
import { adjacentLevel, boundsOf, explodeOffset, frontRoad, isVacantStatus, nudgeOrbit, nudgeTags, offsetRing, planLayout, ringArea, ringToLocal,
  solarNoon, stackFloors, startCamera, TWIN_STATUS, wallBays, WIN_GLASS_U, WIN_GLASS_V, windowSpans, type Point, type ScreenRect, type WindowSpan } from "@/lib/twinGeometry";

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
  legend: { color: string; text: string }[];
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
  /** 고른 층을 열어 전용면적 비례 개략 칸을 세울지 */
  setPlan(on: boolean): void;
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
  floor: TwinFloor; group: Group; mesh: Mesh; mat: MeshStandardMaterial; cap: MeshStandardMaterial; line: LineBasicMaterial;
  band: Mesh; frames: Group | null; slab: Mesh; slabMat: MeshStandardMaterial; edgesKey: number;
  tag: HTMLButtonElement; tagText: Text; full: string; lw: number; lh: number; compact: boolean | null;
  height: number; baseY: number; offset: number; target: number;
  wantLabel: boolean; pickable: boolean; color: Color;
}

interface ScreenBox { l: number; t: number; r: number; b: number; ctl: boolean }
/** CSS2D 라벨 하나(개략 배치 · 도로 이름) — 크기(px)는 처음 그릴 때 한 번 재고, `dx`·`dy` 는 겹침을 비킨 거리, `off` 는 겹쳐서 숨김. */
interface PlanTag { o: CSS2DObject; w: number; h: number; dx: number; dy: number; off?: boolean }

const GAP = 3.0;
const MAX_POLAR = Math.PI * 0.49;
const MIN_POLAR = 0.12;
const PICK_MIN_OPACITY = 0.5;   // 이보다 투명한 층은 클릭을 통과시킨다(시안 결함: 투명한 위층이 맞던 것) — 층 분리 화면은 예외
const PY = 3.305785;
const INK = new Color("#1C2533");
const EDGE = new Color("#5A6B85");
const NB_WALL = "#E6E3DD";      // 주변 건물 벽 — 밝은 콘크리트 톤(실측 재질 아님 · 한 가지 색)
const NB_ROOF = "#CBC7C0";      // 주변 건물 지붕
const GROUND = "#ECEAE5";       // 지면(보도 블록 톤)
const SKY_TOP = "#B9CEE6";
const HORIZON = "#E8EDF2";      // 하늘 아래끝 = 안개 색 — 지면 끝이 하늘로 녹아든다
const BAND = "#DCD9D3";         // 층 띠(슬래브 끝선) — 표현용
const FRAME = "#4A5159";        // 창틀 — 표현용
const SILL = "#E6E0D5";         // 창턱 — 표현용
const LABELS_ALL_MAX = 24;      // 이보다 높은 건물은 빈 층·선택 층에만 라벨을 단다
const COMPACT_W = 520;          // 이보다 좁은 화면은 층 라벨을 「층 이름」만(상태는 색 점과 aria-label)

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

/** XY 평면 외곽선을 위로 민다. rotateX(-90°) 는 y(북) → -z, 압출 → +y 이고 뒤집힘이 없다. */
function extrude(shape: Shape, height: number): ExtrudeGeometry {
  const g = new ExtrudeGeometry(shape, { depth: Math.max(height, 0.1), bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  return g;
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

/**
 * 창 격자 텍스처 — 흰 바탕(벽·띠) + 회청색 유리 + 가운데 멀리언. 층 색과 곱해져 유리 외벽처럼 보인다.
 * `shop` 은 1층 상점 전면(바닥 가까이까지 내려온 통유리). 표현용 그림이다 — 실측 창호가 아니다.
 * `rough` 는 같은 자리의 거칠기 지도(유리는 매끈 · 벽은 거침) — 환경광이 유리에만 비친다.
 */
function windowTexture(shop: boolean): { map: Texture; rough: Texture } {
  const make = (draw: (ctx: CanvasRenderingContext2D, r: { top: number; bottom: number; left: number; right: number }) => void, srgb: boolean) => {
    const c = document.createElement("canvas");
    c.width = 64; c.height = 64;
    const ctx = c.getContext("2d");
    // 규칙은 lib/twinGeometry 의 WIN_* — 2D 개략 배치도 · 3D 창틀과 같은 자리다. 캔버스 위 = 층 위.
    const [v0, v1] = shop ? WIN_GLASS_V.shop : WIN_GLASS_V.normal;
    const r = { top: Math.round((1 - v1) * 64), bottom: Math.round((1 - v0) * 64), left: Math.round(WIN_GLASS_U[0] * 64), right: Math.round(WIN_GLASS_U[1] * 64) };
    if (ctx) draw(ctx, r);
    const t = new CanvasTexture(c);
    t.wrapS = t.wrapT = RepeatWrapping;
    if (srgb) t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const map = make((ctx, { top, bottom, left, right }) => {
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 64, 64);
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, "#c9d3df"); g.addColorStop(0.55, "#8b98aa"); g.addColorStop(1, "#7d8b9e");
    ctx.fillStyle = g; ctx.fillRect(left, top, right - left, bottom - top);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(31, top, 2, bottom - top);
    if (!shop) { ctx.fillStyle = "#e4e8ee"; ctx.fillRect(left, bottom, right - left, 2); }   // 창턱
  }, true);
  const rough = make((ctx, { top, bottom, left, right }) => {
    ctx.fillStyle = "#d9d9d9"; ctx.fillRect(0, 0, 64, 64);       // 벽 거칠기 ≈ 0.85
    ctx.fillStyle = "#383838"; ctx.fillRect(left, top, right - left, bottom - top);   // 유리 ≈ 0.22
    ctx.fillStyle = "#d9d9d9"; ctx.fillRect(31, top, 2, bottom - top);
  }, false);
  return { map, rough };
}

/**
 * 층 압출 — 옆면 UV 를 「벽을 따라 센 창 칸 수(u) × 층 높이 비율(v)」로 준다. 그래서 텍스처 창이 `windowSpans` 와 같은 자리에 온
 * 칸으로 놓이고(벽 끝에서 잘린 창이 없다), 층마다 위아래로 같은 줄에 선다. 짧은 벽(`wallBays`=0)은 창 없는 벽 띠(u=0.02)다.
 */
function extrudeFloor(shape: Shape, height: number): ExtrudeGeometry {
  const depth = Math.max(height, 0.1);
  const uv: UVGenerator = {
    generateTopUV: (_g, v, a, b, c) => [a, b, c].map((i) => new Vector2(v[i * 3], v[i * 3 + 1])),
    generateSideWallUV: (_g, v, a, b, c, d) => {
      const n = wallBays(Math.hypot(v[b * 3] - v[a * 3], v[b * 3 + 1] - v[a * 3 + 1]));
      const u = (end: boolean) => (n ? (end ? n : 0) : 0.02);
      const h = (i: number) => v[i * 3 + 2] / depth;
      return [new Vector2(u(false), h(a)), new Vector2(u(true), h(b)), new Vector2(u(true), h(c)), new Vector2(u(false), h(d))];
    },
  };
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1, UVGenerator: uv });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** 외곽선 변(a→b)을 따라 놓는 얇은 상자 — 바깥 법선 `nrm` 쪽으로 중심을 `out` m 낸다. 로컬 동·북 m → 장면 (x, y, -북). */
function boxAlong(a: Point, b: Point, y0: number, y1: number, depth: number, out: number, nrm: Point): BufferGeometry | null {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  if (len < 0.02 || y1 - y0 < 0.01) return null;
  const g = new BoxGeometry(len, y1 - y0, depth);
  g.rotateY(Math.atan2(dy, dx));
  g.translate((a[0] + b[0]) / 2 + nrm[0] * out, (y0 + y1) / 2, -((a[1] + b[1]) / 2 + nrm[1] * out));
  return g;
}

/**
 * 창틀 · 창턱(표현용 — 실측 창호 아님). 유리는 외벽 텍스처가 맡고 여기서는 틀만 벽 밖으로 몇 cm 낸다 — 그래서 접촉 그늘과
 * 그림자가 창 둘레에 생긴다. 자리는 `windowSpans`(2D 배치도 창 기호 · 외벽 텍스처와 같은 규칙)다.
 */
function windowFrames(spans: readonly WindowSpan[], ring: readonly Point[], ccw: boolean, hw: number, shop: boolean) {
  const frame: BufferGeometry[] = [], sill: BufferGeometry[] = [];
  const [v0, v1] = shop ? WIN_GLASS_V.shop : WIN_GLASS_V.normal;
  const y0 = hw * v0, y1 = hw * v1, fw = 0.07, fd = 0.09;
  const put = (arr: BufferGeometry[], g: BufferGeometry | null) => { if (g) arr.push(g); };
  for (const w of spans) {
    const p = ring[w.edge], q = ring[(w.edge + 1) % ring.length];
    const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1;
    const nrm: Point = [(ccw ? dy : -dy) / L, (ccw ? -dx : dx) / L];
    const at = (o: Point, s: number): Point => [o[0] + (dx / L) * s, o[1] + (dy / L) * s];
    put(frame, boxAlong(w.a, at(w.a, fw), y0, y1, fd, fd / 2, nrm));
    put(frame, boxAlong(at(w.b, -fw), w.b, y0, y1, fd, fd / 2, nrm));
    put(frame, boxAlong(w.a, w.b, y1 - fw, y1, fd, fd / 2, nrm));
    put(frame, boxAlong(w.a, w.b, y0, y0 + fw, fd, fd / 2, nrm));
    put(frame, boxAlong(at(w.mid, -0.03), at(w.mid, 0.03), y0, y1, fd * 0.8, fd * 0.4, nrm));
    if (!shop) put(sill, boxAlong(at(w.a, -0.08), at(w.b, 0.08), y0 - 0.07, y0, 0.16, 0.08, nrm));
  }
  const merge = (list: BufferGeometry[]) => {
    if (!list.length) return null;
    const g = mergeGeometries(list, false);
    list.forEach((x) => x.dispose());
    return g;
  };
  return { frame: merge(frame), sill: merge(sill) };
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
  const footprint = shapeOf(local);
  const stack = stackFloors(twin.floors, twin.height_m, twin.floors_above);
  const start = startCamera(b, stack.totalAbove);
  const ccw = local.reduce((t, p, i) => { const q = local[(i + 1) % local.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) > 0;
  const Rf = Math.max(4, ...local.map((p) => Math.hypot(p[0], p[1])));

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
  const neighbors = new Group();
  // 불투명 벽 · 지붕(ExtrudeGeometry 그룹 0 = 위·아래 면, 1 = 옆면). 실측 높이를 눌러 줄이지 않고, 대상 건물을 가리는
  // 것만 매 프레임 반투명 재질로 바꿔 비킨다(`updateOccluders`). 반투명이어도 그림자는 그대로 진다 — 건물은 거기 있다.
  const nbSolid = [trackM(new MeshStandardMaterial({ color: NB_ROOF, roughness: 0.95 })), trackM(new MeshStandardMaterial({ color: NB_WALL, roughness: 0.9 }))];
  const nbGhost = [NB_ROOF, NB_WALL].map((c) => trackM(new MeshStandardMaterial({ color: c, roughness: 1, transparent: true, opacity: 0.22, depthWrite: false })));
  const nbLine = trackM(new LineBasicMaterial({ color: "#A39E96", transparent: true, opacity: 0.55 }));
  const occluders: { mesh: Mesh; box: Box3; ghost: boolean }[] = [];
  for (const n of twin.neighbors) {
    const pts = ringToLocal(n.ring, twin.lat, twin.lng);
    if (pts.length < 3) continue;
    const h = n.height_m && n.height_m > 0 ? n.height_m : 0.4;
    const g = track(extrude(shapeOf(pts), h));
    const mesh = new Mesh(g, nbSolid);
    mesh.castShadow = h > 1;
    mesh.receiveShadow = true;
    neighbors.add(mesh);
    neighbors.add(new LineSegments(track(new EdgesGeometry(g, 30)), nbLine));
    contactShadow(pts, neighbors);
    if (h > 1) { g.computeBoundingBox(); occluders.push({ mesh, box: g.boundingBox!.clone(), ghost: false }); }
  }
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

  // ── 층 — 같은 층고는 형상을 공유한다 ─────────────────────────────────────────
  const slab = 0.14;   // 층 사이 틈 — 층 띠(슬래브 끝선)가 채운다
  const floorGeos = new Map<number, ExtrudeGeometry>();
  const floorEdges = new Map<number, EdgesGeometry>();
  const frameGeos = new Map<string, { frame: BufferGeometry | null; sill: BufferGeometry | null }>();
  const floorObjs: FloorObj[] = [];
  const byLv = new Map<number, TwinFloor>(twin.floors.map((f) => [f.lv, f]));
  const pos = local.reduce<Point>((best, p) => (p[0] - p[1] > best[0] - best[1] ? p : best), local[0] ?? [0, 0]);
  const tall = twin.floors.length > LABELS_ALL_MAX;
  const spans = windowSpans(local);
  // 층 띠 — 외곽선을 9cm 밖으로 민 얇은 판. 층 사이 틈을 메우고 층의 경계를 그림자로 읽히게 한다(표현용).
  const bandGeo = track(extrude(shapeOf(offsetRing(local, 0.09)), slab));
  const bandMat = trackM(new MeshStandardMaterial({ color: BAND, roughness: 0.85 }));
  const frameMat = trackM(new MeshStandardMaterial({ color: FRAME, roughness: 0.45, metalness: 0.35 }));
  const sillMat = trackM(new MeshStandardMaterial({ color: SILL, roughness: 0.85 }));
  const slabGeo = track(new ShapeGeometry(footprint));
  slabGeo.rotateX(-Math.PI / 2);
  const winTex = new Map<string, { map: Texture; rough: Texture }>();
  const texOf = (shop: boolean) => {
    const k = shop ? "shop" : "normal";
    let t = winTex.get(k);
    if (!t) { t = windowTexture(shop); winTex.set(k, t); }
    return t;
  };
  const labelLayer = labelRenderer.domElement;
  for (const s of stack.floors) {
    const floor = byLv.get(s.lv)!;
    const key = Math.round(s.height * 100);
    let geo = floorGeos.get(key);
    let edges = floorEdges.get(key);
    if (!geo || !edges) {
      geo = track(extrudeFloor(footprint, s.height - slab));
      edges = track(new EdgesGeometry(geo, 30));
      floorGeos.set(key, geo);
      floorEdges.set(key, edges);
    }
    const color = new Color(TWIN_STATUS[floor.status].color);
    // 그룹 0 = 바닥·천장(층 색), 1 = 옆면(층 색 × 창 텍스처). 지하는 창이 없다.
    const cap = trackM(new MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, fog: false }));
    const tex = s.lv > 0 ? texOf(s.lv === 1) : null;
    const mat = tex
      ? trackM(new MeshStandardMaterial({ color, map: tex.map, roughnessMap: tex.rough, roughness: 1, metalness: 0.05, fog: false }))
      : cap;
    const line = trackM(new LineBasicMaterial({ color: EDGE, transparent: true, opacity: 0.45 }));
    const mesh = new Mesh(geo, [cap, mat]);
    mesh.userData.lv = s.lv;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const group = new Group();
    group.position.y = s.y0;
    group.add(mesh, new LineSegments(edges, line));

    const band = new Mesh(bandGeo, bandMat);
    band.position.y = s.height - slab;
    band.castShadow = true;
    band.receiveShadow = true;
    group.add(band);

    let frames: Group | null = null;
    if (s.lv > 0 && spans.length) {
      const fk = `${key}|${s.lv === 1 ? "shop" : "normal"}`;
      let fg = frameGeos.get(fk);
      if (!fg) {
        fg = windowFrames(spans, local, ccw, s.height - slab, s.lv === 1);
        if (fg.frame) track(fg.frame);
        if (fg.sill) track(fg.sill);
        frameGeos.set(fk, fg);
      }
      frames = new Group();
      for (const [g, m] of [[fg.frame, frameMat], [fg.sill, sillMat]] as const) {
        if (!g) continue;
        const fm = new Mesh(g, m);
        fm.castShadow = true;
        fm.receiveShadow = true;
        frames.add(fm);
      }
      group.add(frames);
    }

    // 층 분리 화면의 바닥판 — 벽을 반투명으로 열었을 때 층 색 바닥이 보이게(다른 화면에서는 숨긴다)
    const slabMat = trackM(new MeshStandardMaterial({ color: color.clone().multiplyScalar(0.92), roughness: 0.9, fog: false, side: DoubleSide }));
    const slabMesh = new Mesh(slabGeo, slabMat);
    slabMesh.position.y = 0.015;
    slabMesh.visible = false;
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    slabMesh.userData.lv = s.lv;
    group.add(slabMesh);

    // 층 라벨 — CSS2D 가 아니라 직접 놓는다(건물 옆으로 · 서로 · 화면 도구와 겹치지 않게 · updateLabels)
    const tag = document.createElement("button");
    tag.type = "button";
    tag.className = "twin3d-label";
    tag.tabIndex = -1;       // 키보드는 엘리베이터 버튼이 맡는다 — 탭 순서가 층 수만큼 늘지 않게
    const full = `${floor.label} · ${TWIN_STATUS[floor.status].label}`;
    const tagText = document.createTextNode(full);
    tag.appendChild(tagText);
    tag.setAttribute("aria-label", full);
    tag.style.setProperty("--dot", TWIN_STATUS[floor.status].color);
    Object.assign(tag.style, { position: "absolute", left: "0", top: "0", zIndex: "1000" });
    tag.hidden = true;
    tag.addEventListener("click", (e) => { e.stopPropagation(); cb.onSelect(s.lv); });
    labelLayer.appendChild(tag);
    scene.add(group);
    floorObjs.push({ floor, group, mesh, mat, cap, line, band, frames, slab: slabMesh, slabMat, edgesKey: key, tag, tagText, full, lw: 0, lh: 0,
      compact: null, height: s.height, baseY: s.y0, offset: 0, target: 0, wantLabel: false, pickable: true, color });
  }
  const topY = () => Math.max(1, ...floorObjs.map((f) => f.baseY + f.target + f.height));

  // 선택 층 굵은 윤곽 — 화면 픽셀 두께 선(LineSegments2). 층고별 윤곽 형상을 한 번씩만 만든다.
  const selLineMat = trackM(new LineMaterial({ color: INK.getHex(), linewidth: 2.5, worldUnits: false }));
  const selGeos = new Map<number, LineSegmentsGeometry>();
  const selLine = new LineSegments2(undefined, selLineMat);
  selLine.visible = false;
  selLine.userData.noAO = true;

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
  let planOn = true;
  let unit: TwinAreaUnit = opts.unit ?? "m2";
  let hoverLv: number | null = null;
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

  /** 모드별 처음 시점 */
  function home() {
    if (mode === "exploded") {
      const h = stack.totalAbove + explodeOffset(twin.floors_above, GAP);
      return { target: new Vector3(0, h * 0.5, 0), dist: Math.max(start.dist, h * 1.9 + Math.max(b.w, b.h)) };
    }
    return { target: new Vector3(...start.target), dist: start.dist };
  }
  /** 고른 층(없으면 건물 전체)의 높이 범위 — 층 분리 애니메이션 중에도 목표 위치 기준 */
  function focusRange() {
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
    const top = Math.max(1, ...floorObjs.map((f) => f.baseY + f.offset + stack.floorH));
    const ys = [Math.min(2, top * 0.2), top * 0.55, top * 0.95];
    for (const o of occluders) {
      let hide = false;
      for (const y of ys) {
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
  function hideTag(f: FloorObj) { if (!f.tag.hidden) f.tag.hidden = true; }
  function updateLabels() {
    const W = el.clientWidth, H = el.clientHeight;
    if (!W || !H) return;
    const compact = W < COMPACT_W;
    const cands: { f: FloorObj; xr: number; xl: number; y: number; pri: number }[] = [];
    for (const f of floorObjs) {
      if (!f.wantLabel) { hideTag(f); continue; }
      if (f.compact !== compact) { f.compact = compact; f.tagText.nodeValue = compact ? f.floor.label : f.full; f.lw = 0; }
      const y0 = f.group.position.y, y1 = y0 + f.height - slab;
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

  // ── 개략 배치 — 고른 층 안에 전유부 호실을 전용면적 비례 칸으로 세운다(2D 개략 배치도와 같은 planLayout) ──────────
  const fmt = (m2: number) => (unit === "py"
    ? `${(m2 / PY).toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}평`
    : `${m2.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}㎡`);
  const front = frontRoad(local, twin.roads, twin.road_check?.found ? twin.road_check.name : null, twin.lat, twin.lng);
  const planUnitMat = trackM(new MeshStandardMaterial({ color: "#EEF0FB", roughness: 0.7, transparent: true, opacity: 0.9, fog: false }));
  const planRestMat = trackM(new MeshStandardMaterial({ color: "#DCE1E8", roughness: 0.9, fog: false }));
  const planCommonMat = trackM(new MeshStandardMaterial({ color: "#94A3B8", roughness: 0.8, transparent: true, opacity: 0.7, fog: false }));
  const planLeaseMat = trackM(new MeshStandardMaterial({ color: "#FFF7ED", roughness: 0.7, transparent: true, opacity: 0.85, fog: false }));
  const planStairMat = trackM(new MeshStandardMaterial({ color: "#E2E8F0", roughness: 0.9, fog: false }));
  const planEvMat = trackM(new MeshStandardMaterial({ color: "#475569", roughness: 0.6, transparent: true, opacity: 0.9, fog: false }));
  const planLeaseVacMat = trackM(new MeshStandardMaterial({ color: "#FDBA74", roughness: 0.7, transparent: true, opacity: 0.75, fog: false }));
  const planLine = trackM(new LineBasicMaterial({ color: "#4F46E5", transparent: true, opacity: 0.85 }));
  // 상가정보 대조(2026-11-09) — 영업 기록 호실은 「영업 확인」 색, 기록 없음은 주황 테두리만(공실 확정처럼 칠하지 않는다)
  const planStoreMat = trackM(new MeshStandardMaterial({ color: "#CDEEDF", roughness: 0.7, transparent: true, opacity: 0.92, fog: false }));
  const planStoreLine = trackM(new LineBasicMaterial({ color: "#22B07D", transparent: true, opacity: 0.95 }));
  const planNoStoreLine = trackM(new LineBasicMaterial({ color: "#F2682C", transparent: true, opacity: 0.95 }));
  // 열린 층의 창 — 벽이 반투명이라 텍스처 창이 안 보인다. 같은 자리(windowSpans)에 유리판과 창틀을 세운다(표현용 · 실측 아님).
  const glassMat = trackM(new MeshStandardMaterial({ color: "#9FB3C8", roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55,
    side: DoubleSide, depthWrite: false, fog: false }));
  const glassFrameMat = trackM(new LineBasicMaterial({ color: "#475569" }));
  let plan: { lv: number; unit: TwinAreaUnit; group: Group; geos: BufferGeometry[]; tags: PlanTag[] } | null = null;
  function clearPlan() {
    if (!plan) return;
    const rm: Object3D[] = [];
    plan.group.traverse((o) => { if (o instanceof CSS2DObject) rm.push(o); });
    rm.forEach((o) => o.removeFromParent());   // CSS2D DOM 도 떼어 낸다
    plan.geos.forEach((g) => g.dispose());
    plan.group.removeFromParent();
    plan = null;
  }
  const planTag = (text: string, cls: string) => {
    const t = document.createElement("div");
    t.className = cls;
    t.textContent = text;
    return new CSS2DObject(t);
  };
  function buildPlan() {
    const want = planOn && selected !== null ? selected : null;
    if (plan && plan.lv === want && plan.unit === unit) return;
    clearPlan();
    shadowDirty = true;
    const f = floorObjs.find((x) => x.floor.lv === want);
    if (!f || want === null) return;
    const group = new Group();
    group.name = "twin-plan";
    const geos: BufferGeometry[] = [];
    const wall = Math.max(0.6, f.height - slab - 0.45);
    const live = twin.ledger_live?.status === "ok" ? twin.ledger_live : null;
    const { pieces, areas } = planLayout(local, f.floor.units ?? [], f.floor.area_m2, {
      front: front?.dir, exclEst: f.floor.excl_est?.m2 ?? null,
      elevators: live?.elevators ? live.elevators.passenger + live.elevators.emergency : 0,
      stairM2: live?.floors?.[String(f.floor.lv)]?.stair_m2 ?? null,
      multiStory: twin.floors_above + twin.floors_below > 1,
    });
    const units = pieces.filter((p) => p.kind === "unit");
    const biggest = (kind: string) => pieces.filter((p) => p.kind === kind).reduce<(typeof pieces)[number] | null>(
      (a, c) => (!a || ringArea(c.poly) > ringArea(a.poly) ? c : a), null);
    const add = (pts: Point[], h: number, mat: MeshStandardMaterial, edges: boolean, line: LineBasicMaterial = planLine) => {
      const g = extrude(shapeOf(pts), h);
      geos.push(g);
      const m = new Mesh(g, mat);
      m.position.y = 0.06;
      m.castShadow = !mat.transparent;
      m.receiveShadow = true;
      group.add(m);
      if (edges) { const e = new EdgesGeometry(g, 30); geos.push(e); const l = new LineSegments(e, line); l.position.y = 0.06; group.add(l); }
    };
    if (!pieces.length) {
      // 전유부도 전용 추정도 없는 층 — 칸을 지어내지 않고 바닥만 깐다
      add(inflate(local, -0.3), 0.12, planRestMat, false);
      const t = planTag(`전용면적 자료 없음 · 층 바닥 ${f.floor.area_m2 != null ? fmt(f.floor.area_m2) : "자료 없음"}`, "twin3d-unit-label is-empty");
      t.position.set(0, wall * 0.5, 0);
      group.add(t);
    }
    const vacant = isVacantStatus(f.floor.status);
    for (const p of pieces) {
      const inset = inflate(p.poly, -0.22);
      if (p.kind === "unit") {
        const u = twin.stores_live ? unitOfPiece(f.floor, p.ho ?? null, p.area) : undefined;
        const st = u ? unitStoreState(u) : null;
        add(inset, wall, st === "store" ? planStoreMat : planUnitMat, true, st === "store" ? planStoreLine : st === "none" ? planNoStoreLine : planLine);
      }
      else if (p.kind === "lease") add(inset, wall * 0.92, vacant ? planLeaseVacMat : planLeaseMat, true);
      else if (p.kind === "common") add(inset, wall * 0.96, planCommonMat, false);
      else if (p.kind === "stair") add(inset, wall * 0.98, planStairMat, true);
      else if (p.kind === "ev") add(inflate(p.poly, -0.12), wall, planEvMat, true);
      else add(inset, 0.12, planRestMat, false);
    }
    // 임대 공간(일반건축물) · 공용 라벨 — 넓이는 대장(층 바닥) · 전용은 추정 · 자리는 개략
    const lease = biggest("lease"), common = biggest("common");
    if (lease) {
      const t = planTag(`임대 공간${vacant ? " · 공실" : ""} · 전용 약 ${fmt(Math.round(areas.excl))}(추정)`, "twin3d-unit-label is-lease");
      t.position.set(lease.at[0], wall + 0.5, -lease.at[1]);
      t.center.set(0.5, 1);
      group.add(t);
    }
    if (common && areas.common > 0) {
      const t = planTag(`공용 ${fmt(Math.round(areas.common))}${areas.stair || areas.elevators ? " · 화장실·복도 등" : ""}`, "twin3d-unit-label is-common");
      t.position.set(common.at[0], wall + 0.5, -common.at[1]);
      t.center.set(0.5, 1);
      group.add(t);
    }
    // 계단 · 승강기 — 승강기 대수는 대장(실측), 계단실 넓이는 층별개요 행이 있을 때만 실측, 자리는 개략
    const stair = biggest("stair"), ev = pieces.find((p) => p.kind === "ev");
    if (stair) {
      const t = planTag(areas.stair?.measured ? `계단 · 계단실 ${fmt(Math.round(areas.stair.m2))}(대장)` : "계단", "twin3d-unit-label is-common");
      t.position.set(stair.at[0], wall + 1.6, -stair.at[1]);
      t.center.set(0.5, 1);
      group.add(t);
    }
    if (ev) {
      const t = planTag(`승강기 ${areas.elevators}대(대장)`, "twin3d-unit-label is-ev");
      t.position.set(ev.at[0], wall + 3.4, -ev.at[1]);
      t.center.set(0.5, 1);
      group.add(t);
    }
    const detail = units.length <= 24;
    // 한 호실이 두 줄에 걸치면 조각이 둘이다 — 호실 수 · 전용 합은 호 단위로 센다
    const byHo = new Map(units.map((p) => [`${p.ho}|${p.area}`, p.area]));
    const unitSum = [...byHo.values()].reduce((t, v) => t + v, 0);
    if (units.length > 24 || (units.length > 1 && unitSum / (f.floor.area_m2 ?? ringArea(local)) < 0.15)) {
      // 호실이 많거나(24 초과) 층 일부의 작은 블록이면 라벨이 겹친다 — 한 장으로 묶는다(호실별 목록은 오른쪽 패널 · 2D 배치도에 있다)
      const cx = units.reduce((t, p) => t + p.at[0], 0) / units.length, cy = units.reduce((t, p) => t + p.at[1], 0) / units.length;
      const t = planTag(`전유부 ${byHo.size}호실 · 전용 ${fmt(unitSum)}`, "twin3d-unit-label");
      t.position.set(cx, wall + 0.5, -cy);
      t.center.set(0.5, 1);
      group.add(t);
    } else units.forEach((p, i) => {
      const ho = p.ho ? (/호$/.test(p.ho) ? p.ho : `${p.ho}호`) : "호수 미상";
      const t = planTag(detail ? `${ho} · 전용 ${fmt(p.area)}` : ho, "twin3d-unit-label");
      t.position.set(p.at[0], wall + 0.5 + (detail && i % 2 ? 1.4 : 0), -p.at[1]);
      t.center.set(0.5, 1);
      group.add(t);
    });
    if (f.floor.lv > 0 && spans.length) {
      const [v0, v1] = f.floor.lv === 1 ? WIN_GLASS_V.shop : WIN_GLASS_V.normal;
      const hw = f.height - slab, y0 = hw * v0, y1 = hw * v1;
      const quad: number[] = [], frame: number[] = [];
      for (const w of spans) {
        // 벽 바깥으로 5cm — 반투명 벽과 겹쳐 깜빡이지 않게
        const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], L = Math.hypot(dx, dy) || 1;
        const ox = ((ccw ? dy : -dy) / L) * 0.05, oy = ((ccw ? -dx : dx) / L) * 0.05;
        const P = (p: Point, y: number) => [p[0] + ox, y, -(p[1] + oy)];
        const [a0, b0, b1, a1] = [P(w.a, y0), P(w.b, y0), P(w.b, y1), P(w.a, y1)];
        const [m0, m1] = [P(w.mid, y0), P(w.mid, y1)];
        quad.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1);
        frame.push(...a0, ...b0, ...b0, ...b1, ...b1, ...a1, ...a1, ...a0, ...m0, ...m1);
      }
      const gq = new BufferGeometry(); gq.setAttribute("position", new Float32BufferAttribute(quad, 3)); gq.computeVertexNormals();
      const gf = new BufferGeometry(); gf.setAttribute("position", new Float32BufferAttribute(frame, 3));
      geos.push(gq, gf);
      group.add(new Mesh(gq, glassMat), new LineSegments(gf, glassFrameMat));
    }
    if (front) {
      const t = planTag(`▼ 전면 · ${front.name}`, "twin3d-front-label");
      t.position.set(front.edge[0] + front.dir[0] * 1.8, 0.3, -(front.edge[1] + front.dir[1] * 1.8));
      group.add(t);
    }
    f.group.add(group);
    // 겹침 정리 순서 — 「▼ 전면」(바닥 자리를 가리키는 화살표)이 먼저 자리를 잡고, 넓이 라벨 → 공용 · 계단 · 승강기 순으로 비킨다
    const tags: PlanTag[] = [];
    group.traverse((o) => { if (o instanceof CSS2DObject) tags.push({ o, w: 0, h: 0, dx: 0, dy: 0 }); });
    const rank = (o: CSS2DObject) => (o.element.classList.contains("twin3d-front-label") ? 0
      : o.element.classList.contains("is-common") || o.element.classList.contains("is-ev") ? 2 : 1);
    tags.sort((a, b) => rank(a.o) - rank(b.o));
    plan = { lv: want, unit, group, geos, tags };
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

  // CSS2DRenderer 는 라벨을 앵커 자리에 놓기만 한다 — 층 라벨 · 화면 도구 다음으로 자리를 정리한다(2026-12-04).
  // ① 개략 배치 라벨: 서로 · 층 라벨 · 화면 도구와 겹치면 위아래(높은 건물은 옆)로 비킨다(nudgeTags). CSS2DRenderer 가 프레임마다
  //    transform 을 다시 쓰므로 비키는 값은 따로 `translate` 속성에 둔다(이미지 저장도 이 자리를 쓴다).
  // ② 도로 이름: 배경 정보라 비키지 않고, 앞의 것들이나 먼저 놓인 도로 이름과 겹치면 숨긴다(주소 도로가 먼저).
  function layoutOverlayTags() {
    if (!el.clientWidth || !el.clientHeight) return;
    const planTags = plan?.tags ?? [];
    if (!planTags.length && !roadTags.length) return;
    const taken: ScreenRect[] = [...(floorRects.length ? floorRects : obstacleRects())];
    const live: PlanTag[] = [], boxes: { l: number; t: number; w: number; h: number }[] = [];
    for (const p of planTags) { const b = tagBox(p); if (b) { live.push(p); boxes.push(b); } }
    const moves = nudgeTags(boxes, taken);
    live.forEach((p, i) => {
      const dx = Math.round(moves[i].dx), dy = Math.round(moves[i].dy), b = boxes[i];
      taken.push({ l: b.l + dx, t: b.t + dy, r: b.l + dx + b.w, b: b.t + dy + b.h });
      if (dx === p.dx && dy === p.dy) return;
      p.dx = dx; p.dy = dy;
      p.o.element.style.translate = dx || dy ? `${dx}px ${dy}px` : "";
    });
    for (const p of roadTags) {
      const b = tagBox(p);
      if (!b) continue;
      const r: ScreenRect = { l: b.l, t: b.t, r: b.l + b.w, b: b.t + b.h };
      const off = taken.some((q) => r.l < q.r && r.r > q.l && r.t < q.b && r.b > q.t);
      if (!off) taken.push(r);
      if (off !== p.off) { p.off = off; p.o.element.style.visibility = off ? "hidden" : ""; }
    }
  }

  function applyHover() {
    for (const f of floorObjs) {
      const on = f.floor.lv === hoverLv && f.floor.lv !== selected;
      for (const m of [f.mat, f.cap]) m.emissive.copy(on ? f.color : INK).multiplyScalar(on ? 0.22 : 0);
    }
    request();
  }

  function applyVisuals(instant = false) {
    const now = instant || reducedMotion();
    const showGroundThin = mode !== "exterior" || (selected !== null && selected < 0);
    groundMat.opacity = showGroundThin && twin.floors_below > 0 ? 0.4 : 1;
    groundMat.depthWrite = groundMat.opacity === 1;
    let selObj: FloorObj | null = null;
    for (const f of floorObjs) {
      const isSel = f.floor.lv === selected;
      if (isSel) selObj = f;
      const vac = isVacantStatus(f.floor.status);
      let wall = 1, cap = 1;
      if (mode === "vacant") wall = cap = vac ? 1 : 0.07;
      // 층 분리 — 벽을 열고(반투명) 천장은 걷어 층 색 바닥판과 안쪽을 보인다
      if (mode === "exploded") { wall = isSel ? 0.42 : 0.3; cap = 0; }
      // 개략 배치를 볼 때 — 고른 층은 열고(반투명), 그 위층은 비쳐 보이게 해 위에서 칸이 보이게 한다(층 분리 때는 위층이 이미 떨어져 있다).
      if (planOn && selected !== null) {
        if (isSel) { wall = Math.min(wall, mode === "exploded" ? 0.2 : 0.12); cap = Math.min(cap, 0.12); }
        else if (mode !== "exploded" && f.floor.lv > selected) { wall = Math.min(wall, 0.25); cap = Math.min(cap, 0.25); }
      }
      if (f.cap === f.mat) fadeTo(f.mat, mode === "exploded" ? wall : Math.min(wall, cap === 0 ? wall : Math.max(cap, wall)), now);
      else { fadeTo(f.mat, wall, now); fadeTo(f.cap, cap, now); }
      const solid = wall >= PICK_MIN_OPACITY;
      f.pickable = mode === "exploded" || solid;
      f.mesh.castShadow = solid;
      f.band.visible = solid;
      if (f.frames) f.frames.visible = solid;
      f.slab.visible = mode === "exploded";
      f.line.color.copy(isSel ? INK : EDGE);
      f.line.opacity = isSel ? 1 : mode === "exploded" ? 0.6 : solid ? 0.45 : 0.25;
      f.target = mode === "exploded" ? explodeOffset(f.floor.lv, GAP) : 0;
      if (now) { f.offset = f.target; f.group.position.y = f.baseY + f.offset; }
      // 키 큰 건물은 층 라벨이 겹친다 — 빈 층·선택 층만. 공실 강조 때는 빈 층만.
      f.wantLabel = labelsOn && (isSel || (mode === "vacant" ? vac : !tall || vac));
      f.tag.classList.toggle("is-selected", isSel);
    }
    // 고른 층 굵은 윤곽
    if (selObj) {
      let g = selGeos.get(selObj.edgesKey);
      if (!g) { g = new LineSegmentsGeometry().fromEdgesGeometry(floorEdges.get(selObj.edgesKey)!); selGeos.set(selObj.edgesKey, g); }
      selLine.geometry = g;
      if (selLine.parent !== selObj.group) selObj.group.add(selLine);
      selLine.visible = true;
    } else { selLine.visible = false; selLine.removeFromParent(); }
    applyHover();
    buildPlan();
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
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const pool: Object3D[] = [];
    for (const f of floorObjs) if (f.pickable) { pool.push(f.mesh); if (f.slab.visible) pool.push(f.slab); }
    const hit = ray.intersectObjects(pool, false)[0];
    return hit ? floorObjs.find((f) => f.mesh === hit.object || f.slab === hit.object) ?? null : null;
  };
  let down: { x: number; y: number } | null = null;
  let hoverRaf = 0;
  let last: { x: number; y: number } | null = null;
  const dom = renderer.domElement;
  const setHover = (lv: number | null) => { if (lv !== hoverLv) { hoverLv = lv; applyHover(); } };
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
    [...(plan?.tags ?? []), ...roadTags].forEach((p) => { p.w = 0; });   // 좁은 화면 CSS 로 글자 크기가 바뀔 수 있다 — 다시 잰다
    request();
  }
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(el);
  // 웹 글꼴이 늦게 들어오면 라벨 폭을 다시 잰다
  void document.fonts?.ready.then(() => {
    floorObjs.forEach((f) => { f.lw = 0; });
    [...(plan?.tags ?? []), ...roadTags].forEach((p) => { p.w = 0; });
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
      if (t.classList.contains("twin3d-label")) {
        g.fillStyle = t.style.getPropertyValue("--dot") || "#888";
        roundRect(g, x + 6 * pr, y + (h - 8 * pr) / 2, 8 * pr, 8 * pr, 2 * pr); g.fill();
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
        g.fillStyle = it.color; roundRect(g, x, y - 5 * pr, 10 * pr, 10 * pr, 2 * pr); g.fill();
        x += 15 * pr;
        g.fillStyle = "#4e5968"; g.fillText(it.text, x, y);
        x += g.measureText(it.text).width + 14 * pr;
      });
    }
    try { return c.toDataURL("image/png"); } catch { return null; }
  }

  return {
    setMode(next) {
      if (next === mode) return;
      mode = next;
      applyVisuals();
      if (next === "exploded") {
        const H = home();
        const dir = camera.position.clone().sub(controls.target).normalize();
        flyTo(H.target.clone().add(dir.multiplyScalar(H.dist)), H.target, 700);
      }
    },
    setNeighbors(on) { neighbors.visible = on; shadowDirty = true; request(); },
    setRoads(on) { roadLayer.group.visible = on; request(); },
    roadStats: roadLayer.stats,
    setLabels(on) { labelsOn = on; applyVisuals(); },
    setPlan(on) { planOn = on; applyVisuals(); },
    selectFloor(lv, focus = false) {
      selected = lv;
      applyVisuals();
      if (focus && lv !== null) focusFloor(lv);
    },
    resetView() {
      const H = home();
      flyTo(H.target.clone().add(startDir.clone().multiplyScalar(H.dist)), H.target, 600);
    },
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
    setAreaUnit(u) { if (u !== unit) { unit = u; buildPlan(); request(); } },
    snapshot,
    shadowNote,
    dispose() {
      roadLayer.dispose();   // 도로 라벨(CSS2D)을 하나씩 떼어 HTML 도 지운다 · 도로 형상·재질 해제
      clearPlan();
      winTex.forEach((t) => { t.map.dispose(); t.rough.dispose(); });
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
