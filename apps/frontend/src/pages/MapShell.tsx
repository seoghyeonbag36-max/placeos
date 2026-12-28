import { byVacancyFirst } from "@/lib/buildingOrder";
import type { NaverOverlay, NaverListener, NaverBounds, NaverLatLng, NaverMap, NaverMaps } from "@/lib/naverTypes";
// MapShell — 거지맵/직방식 "지도-우선" 풀스크린 Page 레이아웃.
// 네이버 지도를 화면 전체 배경으로 깔고, 검색·레이어토글·범례·리스트를 오버레이로 띄운다.
// 회의 「Page 방향성」 1번(지도 크게) + 3번(4데이터 표현) 구현의 프론트 골격.
//
// 공실 레이어: 백엔드 /heatmap/buildings GeoJSON → naver.maps.Polygon 렌더(백엔드 다운 시 로컬 샘플 폴백).
// 유동인구: 구획 색칠 + 시간 슬라이더. 인구밀도: 구획 색칠. 임대시세: 금액 칩.
//
// 2026-08-01: App.tsx "지도" 탭에 연결(그전까지 라우팅되지 않아 방치돼 있었다).
// 거점은 하드코딩(gangnam-garosugil)이 아니라 **실측 거점 목록에서 고른다** —
// vacancy_source === "gold" 인 거점만 건물 폴리곤이 있고, 합성 거점은 404 라 빈 지도가 된다.
//
// ⚠ 2026-09-05: **지도는 더 이상 이 컴포넌트가 만들지 않는다.** MapHost 가 앱 전체에서
//   하나만 만들어 들고 있고(설계서 §10-1), 여기서는 그 위에 오버레이만 그린다.
//   그전에는 탭을 옮길 때마다 지도가 죽고 다시 태어나 사용자가 맞춘 카메라가 날아갔다.
//   이 컴포넌트의 루트는 이제 MapHost 안을 채우는 절대배치 레이어다(MapShell.css 참조).
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction, type ReactNode } from "react";
import { ExploreStepFooter } from "@/components/ExploreStep";
import StepFlow, { type StepDef } from "@/components/step/StepFlow";
import CandidateCompare from "@/components/CandidateCompare";
import { candidateId, loadCandidates, saveCandidates, type ReviewCandidate } from "@/lib/candidateStore";
import TransitAccessPanel from "@/components/TransitAccessPanel";
import NearbyCompetitionPanel from "@/components/NearbyCompetitionPanel";
import StartupFitPanel from "@/components/StartupFitPanel";
import UseFitPanel, { UseMark } from "@/components/UseFitPanel";
import CostFields from "@/components/CostFields";
import { DensityPanel, HourlyPanel, RentTrendPanel, SelectedTravel } from "@/components/PageLayerPanels";
import { createPageWorkspace, floorOfSpace, type FloorPick, type PageWorkspace, type BuildingSelection, type VacancyFilter } from "@/lib/workspaceState";
import { useRecordCapture } from "@/lib/workspaceRecords";
import DistrictPicker, { CaveatNote } from "@/components/DistrictPicker";
import { useMapHost } from "@/components/mapHostContext";
import ContractCheck from "@/components/ContractCheck";
import { useOverlay } from "@/hooks/useOverlay";
import { useVisits } from "@/hooks/useVisits";
import VisitCheck from "@/components/VisitCheck";
import MapSlot from "@/components/MapSlot";
import { useMapLayout } from "@/components/mapLayoutContext";
import { DEFAULT_ZOOM } from "@/components/MapHost";
import { feedbackPanelOpen, isEditableTarget } from "@/lib/keyboard";
import { getBuildingVacancy, getDensityHeatmap, getFloorVacancies, getFootfallHeatmap, getRentHeatmap, getStartupFit, getUseChecks, listDistricts, recommendIndustry,
  type DensityHeatmap, type DistrictSummary, type FootfallHeatmap, type GeoJSONFC, type IndustryRecommend,
  type FloorVacancyUnit, type IndustryOption, type RentHeatmap, type RentListing, type StartupFitList, type TrdarCell, type UseCheckStatus, type VacClass } from "@/lib/api";
import { go } from "@/flow/route";
import { useLoad } from "@/flow/data";
import { LotClosures } from "@/flow/ClosureCard";
import { RequiredSales } from "@/flow/RequiredSales";
import { REQUIRED_SALES_CITIES } from "@/flow/spaces";
import { bySpot, hasSpot, needM2, spotChecks, spotText, verdictOf, verdictShort, verdictText, type SpotFloor } from "@/flow/spot";
import { loadFlow, losesAnswers, pickedItem, saveFlow, setDistrict } from "@/flow/state";
import { answerText, USE_CHECK_SHORT } from "@/flow/useCheckLabels";
import { kakaoRoadviewUrl } from "@/lib/externalMap";
import { showsDistrictTypes } from "@/lib/siteScope";
import { addStop, removeStop } from "@/lib/journeyState";
import { colors } from "@/design/tokens/colors";
import { findIndustry, topic } from "@/lib/businessProfile";
import { escapeHTML, mapLabelHTML, shortManwon, vacancyDotAnchor, vacancyDotHTML } from "@/design/components/mapMarkerHtml";
import { showListed, useNamesOver, usePlanShown } from "@/components/plan/usePlanMap";
import { pointAt } from "@/components/stage/pointedPlace";
import FloorTable, { MiniFloors } from "@/components/FloorStack";
import { floorCode, floorStates } from "@/components/floorStates";
import { VAC_LOOK, isVacantLook, vacPolygonStyle, type VacKey } from "@/lib/vacancyLook";
import { vacantText } from "@/lib/vacancyLabels";
import { keptWithCosts, needFor, useCosts } from "@/lib/needSales";
import { countStep } from "@/lib/stepCount";
import { visitText } from "@/lib/visits";
import "@/styles/tokens.css";
import "./MapShell.css";

// 층 근거·공실 이력을 끌고 들어오므로 눌렀을 때만 받는다.
const BuildingViewer = lazy(() => import("@/components/BuildingViewer"));
// 3D 트윈 — 대화상자 청크와 three 청크는 눌렀을 때만 받는다(트랙 청크에 들어가면 1.5초 뒤 프리로드된다).
const BuildingTwinDialog = lazy(() => import("@/components/twin/BuildingTwinDialog"));

// 가로수길 코어 (강남구 신사동) — poc-building-vacancy.md §0.5. 거점 목록이 오기 전 초기 중심.
const GAROSU = { lat: 37.5205, lng: 127.023 };
const EMPTY_BUILDINGS: Building[] = [];
const NO_RENT: RentListing[] = [];


type Layer = "footfall" | "vacancy" | "rent" | "density";
type VacStatus = "full" | "partial" | "high" | "empty";

const LAYERS: { key: Layer; label: string }[] = [
  { key: "footfall", label: "유동인구" },
  { key: "vacancy", label: "공실" },
  { key: "rent", label: "임대시세" },
  { key: "density", label: "인구밀도" },
];

// 공실 표현이 갈리는 줌 경계 (2026-09-06 디자이너 피드백 「공실을 red-dot 혹은 핀으로」).
//
// 왜 두 표현인가: 종전에는 줌과 무관하게 **4상태를 전부 폴리곤으로 칠했다.** 거점 하나에
// 건물이 840~1,443동이라 멀리서 보면 화면이 색으로 꽉 차 "어디가 비었나"가 안 읽힌다.
// 멀리서는 **공실의심(empty)만 점으로** 찍어 답을 먼저 주고, 가까이 가면 폴리곤으로
// 건물 형상과 나머지 상태(만실·부분공실·고공실)를 보여준다.
//
// ⚠ 점 표현은 새로 만든 것이 아니라 `PageDashboard.tsx` 에 있던 구현을 옮긴 것이다.
//   그 화면이 `#board` 해시로 밀려나면서 red dot 도 같이 안 보이게 돼 있었다.
// 2026-09-13: **15 → 16.** 이 기능은 있는데 아무도 못 보고 있었다.
// 앱이 여는 기본 줌은 `MapHost.DEFAULT_ZOOM` = 16 이라, 경계가 15 이면 16 > 15 →
// 기본 화면이 **언제나 폴리곤 모드**였다. 즉 점 표현은 사용자가 일부러 축소해야만
// 닿았고, 기본 화면은 여전히 840동이 4색으로 꽉 찬 지도였다 — 위 피드백이 지적한 바로
// 그 화면이다. 경계를 기본 줌까지 끌어올려 **앱을 열면 빈 자리가 먼저 보이게** 한다.
//
// ⚠ 지켜야 하는 관계: PIN_MAX_ZOOM ≥ MapHost.DEFAULT_ZOOM.
//   둘은 다른 파일에 있어 따로 움직이기 쉽다 — 그 단절이 이 버그의 원인이었다.
//   MapShell.test.tsx 가 부등식을 직접 센다.
export const PIN_MAX_ZOOM = 16;   // 이 줌 **이하**면 점, 초과면 폴리곤

// 공실 상태 → 이름 · 기준. 생김새(색 · 윤곽)는 같은 키로 lib/vacancyLook 이 정한다.
// `rule` 은 범례가 말하는 기준이다(화면설계서 2판 §Page 「공실 상태 4단계 정의」).
// 정본은 파이프라인 build_page_master._classify — 점유율 = 영업 확인 호 ÷ 상가 수용 호.
const STATUS: Record<VacStatus, { label: string; rule: string }> = {
  full: { label: "만실", rule: "점유율 90% 이상" },
  partial: { label: "부분공실", rule: "점유율 50% 이상 90% 미만" },
  high: { label: "고공실", rule: "점유율 0% 초과 50% 미만" },
  empty: { label: "공실의심", rule: "영업으로 확인된 호실 0 — 확정 공실이 아니다" },
};

// 공실 3분류 + 자료 없음(서버 `vac_class`). 없으면(샘플 폴백) 위 4상태로 물러난다.
// `자료 없음` 은 근거가 없다는 뜻이다 — 공실 색으로 칠하지 않는다.
const VAC_CLASS: Record<VacClass, { label: string; rule: string }> = {
  confirmed: { label: "공실확정", rule: "자료 대조 결과 영업 흔적이 없는 층이 있음. 현장 미확인" },
  probable: { label: "공실의심", rule: "층을 모르는 점포가 다른 층에 있다면 비는 층이 있음. 확정 아님" },
  full: { label: "만실", rule: "상업 층에서 빈 층이 나오지 않음" },
  unknown: { label: "자료 없음", rule: "대장·점포 근거가 없어 판정하지 않음. 공실이라는 뜻이 아님" },
};
const VAC_CLASS_KEYS = Object.keys(VAC_CLASS) as VacClass[];

interface Building {
  id: string; name: string; status: VacStatus; capacity: number; active: number; industry: string;
  vacClass?: VacClass; roadAddr?: string | null;
  floors?: number;   // 대장 지상 층수 — 층 스택의 높이. capacity(호 수)와 단위가 다르다.
  // 층 실배치 — 층 근거(건축물대장 층별개요 + 상가정보 flrNo)가 있는 건물에만 실린다.
  comFloors?: number[]; occFloors?: number[]; unknownN?: number;
  center: { lat: number; lng: number };
  ring: [number, number][]; // [lng, lat] (GeoJSON 순서)
}

/** 층별 공실 필터(2026-11-10 사용자 요청) — 그 층에 빈 층(확정 · 추정)이 있는 건물만. 근거는 층 매물 목록(`/floor-vacancies`) */
type FloorFilter = "all" | "1" | "2" | "3+";
const FLOOR_FILTERS: { key: Exclude<FloorFilter, "all">; label: string; test: (floor: number) => boolean }[] = [
  { key: "1", label: "1층", test: (f) => f === 1 },
  { key: "2", label: "2층", test: (f) => f === 2 },
  { key: "3+", label: "3층 이상", test: (f) => f >= 3 },
];
/** 창업 가능 · 건물주 등록 거르기(2026-11-25 사용자 요청) — 근거는 `/startup-fit?detail=false`. 건물주 등록은 부를 때마다 서버가 DB 를 다시 읽는다 */
type StartupFilter = "all" | "startup" | "owner";
const STARTUP_FILTERS: { key: Exclude<StartupFilter, "all">; label: string }[] = [
  { key: "startup", label: "창업 여력 있음 · 가능 층" },
  { key: "owner", label: "건물주 등록 층" },
];
/** 거르기 칩의 순서 — 확인할 것이 적은 쪽부터(순위가 아니다) */
const USE_ORDER: UseCheckStatus[] = ["ledger_ok", "needs_check", "use_change_needed", "zoning_prohibited", "missing_inputs"];
/** 건물 id(`{PNU}-{동}`) → 지번(PNU). 층 매물은 지번 단위라 한 지번에 동이 여럿이면 함께 걸린다(어느 동인지 모른다) */
const pnuOf = (id: string) => id.split("-")[0];
const displayOf = (b: Pick<Building, "vacClass" | "status">) => (b.vacClass ? VAC_CLASS[b.vacClass] : STATUS[b.status]);
const lookOf = (b: Pick<Building, "vacClass" | "status">): VacKey => b.vacClass ?? b.status;
/** 필터 값 하나로 3분류·4상태를 다 받는다 — `full` 은 양쪽에 있고 나머지 이름은 겹치지 않는다. */
function matchesStatus(b: Building, f: VacancyFilter): boolean {
  if (f === "all") return true;
  if (f === "confirmed" || f === "probable" || f === "unknown") return b.vacClass === f;
  if (f === "full" && b.vacClass) return b.vacClass === "full";
  return b.status === f;
}

// ── 로컬 폴백 샘플(백엔드 미기동 시). 백엔드 building_vacancy.py 와 동일 건물. ──
const RAW: Array<{ id: string; name: string; lat: number; lng: number; status: VacStatus; capacity: number; active: number; industry: string }> = [
  { id: "b1", name: "가로수길 A빌딩", lat: 37.5219, lng: 127.0222, status: "empty", capacity: 12, active: 1, industry: "의류" },
  { id: "b2", name: "세로수길 B타워", lat: 37.5211, lng: 127.0231, status: "high", capacity: 10, active: 4, industry: "카페" },
  { id: "b3", name: "신사 C스퀘어", lat: 37.5203, lng: 127.0226, status: "partial", capacity: 8, active: 6, industry: "화장품" },
  { id: "b4", name: "가로수 D플라자", lat: 37.5198, lng: 127.0236, status: "full", capacity: 6, active: 6, industry: "F&B" },
  { id: "b5", name: "도산 E빌딩", lat: 37.5226, lng: 127.0238, status: "empty", capacity: 9, active: 0, industry: "편집숍" },
  { id: "b6", name: "신사 F빌딩", lat: 37.519, lng: 127.0221, status: "partial", capacity: 7, active: 5, industry: "뷰티" },
  { id: "b7", name: "가로수 G동", lat: 37.5215, lng: 127.0245, status: "high", capacity: 11, active: 3, industry: "패션" },
  { id: "b8", name: "신사 H타워", lat: 37.5207, lng: 127.0213, status: "full", capacity: 5, active: 5, industry: "오피스" },
];

const D_LAT = 0.00013, D_LNG = 0.00017;
function rect(lat: number, lng: number): [number, number][] {
  return [
    [lng - D_LNG, lat - D_LAT], [lng + D_LNG, lat - D_LAT],
    [lng + D_LNG, lat + D_LAT], [lng - D_LNG, lat + D_LAT], [lng - D_LNG, lat - D_LAT],
  ];
}
const LOCAL_BUILDINGS: Building[] = RAW.map(({ lat, lng, ...b }) => ({
  ...b, center: { lat, lng }, ring: rect(lat, lng),
}));

function fromGeoJSON(fc: GeoJSONFC): Building[] {
  return (fc.features ?? []).map((f) => {
    const ring = f.geometry.coordinates[0] as [number, number][];
    const lats = ring.map((r) => r[1]), lngs = ring.map((r) => r[0]);
    const p = f.properties;
    return {
      id: p.id, name: p.name, status: p.status, capacity: p.capacity, active: p.active,
      industry: p.industry, floors: p.floors, ring, vacClass: p.vac_class, roadAddr: p.road_addr,
      comFloors: p.com_floors ?? undefined, occFloors: p.occ_floors ?? undefined,
      unknownN: p.unknown_n ?? undefined,
      center: { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2 },
    };
  });
}

// 유동·밀도 레이어는 TRDAR 상권 실측(services/footfall_layer)에서 온다.
// 2026-08-23 이전에는 여기서 `Math.random()` 으로 점 120개를 만들어 그렸고, 시간
// 슬라이더는 그 난수를 건드리지도 않아 **장식**이었다. 지금은 hour 가 API 질의에 들어간다.
// "상권단위" 배지 — 값이 **격자 실측이 아니라** 상권 집계라는 표시다. R-ONE 배지와
// 같은 역할: 화면에서 출처와 해상도를 숨기지 않는다.
const TRDAR_BADGE: React.CSSProperties = {
  color: "#3730a3", background: "#eef2ff", border: "1px solid #c7d2fe",
  borderRadius: 5, padding: "1px 5px", fontSize: "var(--fs-caption)", fontWeight: 700,
};
const DENSITY_COLORS = ["#EEF2FF", "#C7D2FE", "#A5B4FC", "#818CF8", "#4F46E5"];
const FOOTFALL_COLORS = ["#FFE3B3", "#FFC566", "#F59A2E", "#D96B0F", "#A34205"];
/** 구획 한두 곳이 유난히 커서 값으로 똑같이 나누면 나머지가 모두 한 색이 된다 — 작은 곳부터 줄 세워 단계마다 같은 수로 나눈다 */
function rankColor(values: number[], ramp: string[]) {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  return (v: number) => ramp[Math.floor((sorted.indexOf(v) / sorted.length) * ramp.length)];
}
const cellRing = (maps: NaverMaps, c: Pick<TrdarCell, "lat" | "lng" | "dlat" | "dlng">) =>
  [[0, 0], [0, 1], [1, 1], [1, 0]].map(([y, x]) => new maps.LatLng(c.lat + y * c.dlat, c.lng + x * c.dlng));
/** 색 눈금 — 양 끝이 얼마인지 적는다 */
const HeatKey = ({ colors, min, max, unit = "" }: { colors: string[]; min: number; max: number; unit?: string }) => {
  const say = (v: number) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString("ko-KR") + unit;
  return <span className="heat-key"><span className="num">{say(min)}</span>{colors.map((c) => <i key={c} style={{ background: c }} />)}<span className="num">{say(max)}</span></span>;
};
function rampColor(v: number, min: number, max: number, ramp: string[]) {
  const span = Math.max(1e-9, max - min);
  const idx = Math.max(0, Math.min(ramp.length - 1, Math.floor(((v - min) / span) * ramp.length)));
  return ramp[idx];
}

// ── 임대시세 = **금액** (2026-09-13) ─────────────────────────────────────────────
// 종전에는 100m 격자를 초록 5단계로 칠했다. 사용자는 "진한 곳이 비싸다"만 알 수 있었고
// "그래서 얼마냐"는 답이 화면 어디에도 없었다. 게다가 R-ONE 임대료는 **상권 단위 값 하나**라
// 셀마다 달라 보이던 차이는 공간 구조가 아니었다(services/rent_layer 독스트링).
// 이제 값이 실제로 갈리는 축(층·면적)으로 내려가 **빈 층마다 월 얼마인지**를 글자로 건다.
//
// 멀리서(점 모드와 같은 줌 경계)는 칩이 서로를 덮으므로 반경 ~160m 묶음(묶음 사이 ~320m)으로
// "월 N만~M만 · K곳", 가까이서는 건물마다 "월 N만"(그 건물 빈 층 중 가장 싼 층)을 건다.
// 2026-09-13 실화면 확인에서 두 번 고쳤다:
//   ① 처음 잡은 ~160m **격자 칸**은 z16 에서 칩 간격(약 84px)이 칩 폭(약 140px)보다 좁아 칩끼리 겹쳤다.
//   ② 칸을 넓혀도 격자는 **칸 경계**에서 50m 떨어진 두 매물을 다른 묶음으로 갈라, 붙은 칩 한 쌍이 남았다.
//   그래서 격자를 버리고 거리로 묶는다 — 기존 묶음의 첫 매물에서 반경 안이면 그 묶음에 넣는다.
const RENT_CLUSTER_RADIUS_M = 160;
const metersBetween = (aLat: number, aLng: number, bLat: number, bLng: number) =>
  Math.hypot((aLat - bLat) * 111_000, (aLng - bLng) * 88_300);   // 서울 위도 기준 근사
/** 건물 모양 자료가 없는 건물인가 — 자리만 아는 건물은 0.4m 네모나 지름 1m 동그라미로 온다. 그림 자료(data/pipelines/build_scene_geo.py)도 1㎡ 아래는 버린다 */
const isSpeck = (ring: Building["ring"]): boolean => {
  const twice = ring.reduce((sum, [x, y], i) => {
    const [nx, ny] = ring[(i + 1) % ring.length], [ox, oy] = ring[0];
    return sum + ((x - ox) * (ny - oy) - (nx - ox) * (y - oy)) * 111_000 * 88_300;
  }, 0);
  return Math.abs(twice) / 2 < 1;
};
const RENT_CHIP_COLOR = colors.action.base;   // 금액은 추정이다 — 실측 출처 초록을 쓰면 「실측」으로 읽힌다(2026-12-24)

/** 층 라벨 정렬 키 — B1 < 1F < 2F … */
const floorOrder = (label: string) => (label.startsWith("B") ? -Number(label.slice(1)) || -1 : parseInt(label, 10) || 0);

/** 「서울특별시 강남구 가로수길 25 (신사동)」 → 「가로수길 25」 — 목록 줄에만 쓴다. 온전한 주소는 고른 건물에 있다 */
const shortRoad = (address?: string | null) => (address ? / ([^\s]+(?:대로|로|길)\s*(?:지하\s*)?\d[\d-]*)/.exec(` ${address}`)?.[1] ?? address : null);

/** 분기 코드(20262) → "26년 2분기" */
const quarterText = (q?: string | null) => (q && q.length >= 5 ? `${q.slice(2, 4)}년 ${q.slice(4)}분기` : "기준 분기 미상");

/** 고른 건물 둘레(2026-12-26) — 지도 가로에 이만큼(m)이 들어오는 배율로 다가간다. 그전에는 상권 전체(약 1.9km)를 본 채 가운데로만 옮겼다 */
const NEAR_M = 230;
/** 배율 0 에서 1px 이 덮는 거리(m) — 배율이 하나 오를 때마다 절반이 된다 */
const metersPerPx = (lat: number) => 156_543 * Math.cos((lat * Math.PI) / 180);
const nearZoom = (map: NaverMap, lat: number): number =>
  Math.max(PIN_MAX_ZOOM + 1, Math.round(Math.log2((metersPerPx(lat) * (map.getSize?.().width || 1000)) / NEAR_M)));
/** 건물 위에 이름표가 선다 — 건물은 가운데보다 이만큼(px) 아래에 둔다. 휴대폰에서는 위 단추 두 줄에 이름표가 가리지 않는다 */
const TAG_ROOM = 60;
const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** 목록 한 줄의 높이 — 줄 수로 미리 잡는다(화면 밖의 줄은 이 값으로 자리만 차지한다) */
const rowHeight = (lines: number) => ({ "--b-row": `${19 + lines * 19}px` }) as CSSProperties;

const Heart = () => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.2a4.4 4.4 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20z" /></svg>;

interface MapShellProps {
  stepHeader?: ReactNode;
  onPreviousStep?: () => void;
  workspace?: PageWorkspace;
  onWorkspaceChange?: Dispatch<SetStateAction<PageWorkspace>>;
  onReview?: (selection: BuildingSelection) => void;
  /** 「내 사업」 업종(화면설계서 3판 PG-10). 서빙 모델 어휘 안이면 건물 상세 업종 추천에서 표시한다. */
  myIndustry?: IndustryOption | null;
  /** 업종 12가지와 「내 사업」의 해 볼 업종 — 목록과 3단계가 이 업종으로 답한다(2026-12-26) */
  industries?: readonly IndustryOption[] | null;
  workKey?: string | null;
  /** 지금 상권 · 고른 건물의 이름을 셸에 알린다 — 도크의 「Platform」 · 「Page」 탭 아래 작은 글(2026-12-24) */
  onNamed?: (kind: "district" | "building", id: string, name: string) => void;
  /** 고른 층 — 「빈 층 임대료」 표와 오른쪽 3D 가 같이 쓴다(셸이 들고 있다 · 2026-12-24). 안 주면 이 화면만의 상태다 */
  floorPick?: FloorPick | null;
  onFloorPick?: (pick: FloorPick | null) => void;
  /** 무대가 3D 를 보이는 동안에만 온다 — 레이어(공실 · 유동인구 · 임대시세 · 인구밀도)는 지도 위의 자료라, 누르면 지도로 돌아가 보여 준다(2026-12-24) */
  onShowMap?: () => void;
}

export default function MapShell({ workspace: externalWorkspace, onWorkspaceChange, onReview, myIndustry, industries, workKey, stepHeader, onPreviousStep, onNamed, floorPick: sharedFloor, onFloorPick, onShowMap }: MapShellProps = {}) {
  const [localWorkspace, setLocalWorkspace] = useState(createPageWorkspace);
  const workspace = externalWorkspace ?? localWorkspace;
  const setWorkspace = onWorkspaceChange ?? setLocalWorkspace;
  const { districtId, query: q } = workspace;
  const setQ = (query: string) => setWorkspace((w) => ({ ...w, query }));
  const setDistrictId = (id: string) => {
    setWorkspace((w) => ({ ...w, districtId: id, query: "", status: "all", selectedId: null }));
    setCompareOpen(false);
    setTwinOpen(false);
    setTwin3dOpen(false);
  };
  // 지도는 MapHost 소유다 — 여기서는 빌려 쓰기만 한다.
  const { map, ready } = useMapHost();
  const overlaysRef = useRef<NaverOverlay[]>([]);
  // 오버레이에 붙인 이벤트 핸들. **오버레이와 같은 수명**이라 같은 자리에서 걷는다.
  // `setMap(null)` 은 지도에서 떼기만 하고 리스너 등록은 건드리지 않으므로, 핸들을
  // 받아 두지 않으면 뗄 방법 자체가 없다 — 거점을 바꿀 때마다 등록이 그대로 남는다
  // (2026-09-08 계측: 10회 전환에 addListener 1,710 / removeListener 0).
  // 짝의 본보기는 아래 zoom_changed 리스너다.
  const listenersRef = useRef<NaverListener[]>([]);
  const [layer, setLayer] = useState<Layer>("vacancy");
  // 좌측 목록 패널을 접었는가(2026-09-12 「지도 전체화면」).
  // 패널은 360px 불투명 카드라 1440px 화면에서 지도의 4분의 1을 덮는다. 지우지는
  // 않는다 — 후보 저장·비교가 여기 있다. 대신 **접을 수 있게** 해서, 지도만 보고
  // 싶을 때 화면 전체를 지도에 내준다. 기본은 종전대로 펼친 상태다.
  const [panelOpen, setPanelOpen] = useState(true);
  // 칸 배치(2026-11-08) — 지도 셸 안이면 목록·상세를 지도 위 패널이 아니라 좌우 칸에 꽂는다(아래 return).
  // 접기(‹ · Esc)는 좌우 칸을 함께 걷고 지도를 넓힌다. 이 화면을 떠나면 펴진 배치로 돌려놓는다.
  const layout = useMapLayout();
  const inSlots = layout !== null;
  const setLayoutCollapsed = layout?.setCollapsed;
  const raiseSheet = layout?.raiseSheet;
  useEffect(() => { setLayoutCollapsed?.(!panelOpen); }, [setLayoutCollapsed, panelOpen]);
  useEffect(() => () => setLayoutCollapsed?.(false), [setLayoutCollapsed]);
  const detailRef = useRef<HTMLDivElement>(null);
  const [inventory, setInventory] = useState<{ districtId: string; buildings: Building[]; source: "api" | "local" } | null>(null);
  // 불러오는 중 이전 거점의 건물·출처를 새 거점 이름으로 보여주지 않는다.
  const currentInventory = inventory?.districtId === districtId ? inventory : null;
  const buildings = currentInventory?.buildings ?? EMPTY_BUILDINGS;
  const src = currentInventory?.source ?? "local";
  const [rentHm, setRentHm] = useState<RentHeatmap | null>(null);
  // 임대료 요청이 실패(404 = R-ONE 없음)한 거점. "불러오는 중"과 "없다"를 섞지 않는다.
  const [rentMissingFor, setRentMissingFor] = useState<string | null>(null);
  const [rentDone, setRentDone] = useState<string | null>(null);      // 임대료 요청이 끝난 거점(받았든 없든)
  // 다른 거점의 금액을 새 거점 이름 아래 잠깐이라도 보여주지 않는다.
  const currentRent = rentHm?.district === districtId ? rentHm : null;
  // 건물 id → 그 건물의 빈 층 금액(층 순). 목록·상세·지도 칩이 같은 표를 읽는다.
  const rentByBuilding = useMemo(() => {
    const m = new Map<string, RentListing[]>();
    for (const x of currentRent?.listings ?? []) {
      if (!x.building_id) continue;
      m.set(x.building_id, [...(m.get(x.building_id) ?? []), x]);
    }
    for (const rows of m.values()) rows.sort((a, b) => floorOrder(a.floor_label) - floorOrder(b.floor_label));
    return m;
  }, [currentRent]);
  const [footHm, setFootHm] = useState<FootfallHeatmap | null>(null);
  const [densHm, setDensHm] = useState<DensityHeatmap | null>(null);
  const selected = buildings.find((b) => b.id === workspace.selectedId) ?? null;
  // 찾는 자리(2026-12-24) — 창업자가 흐름에서 답한 층 · 대로변 · 필요 면적 · 월세 상한 · 승강기. 거르지 않고 맞는 층이 있는 건물부터 세운다
  const [flow] = useState(loadFlow);
  const spotAsked = showsDistrictTypes() && hasSpot(flow.spot);
  const spotOn = spotAsked && src === "api";
  // 보는 업종(2026-12-26) — 목록 한 줄과 3단계가 같은 업종 · 같은 규칙으로 답한다. 여기서 바꿔도 「내 사업」과 흐름의 답은 그대로다
  const [pickedTrade, setPickedTrade] = useState<string | null>(null);
  const flowTrade = flow.goal === "pivot" ? flow.targetIndustryKey : flow.industryKey;
  const ownTrade = workKey ?? flowTrade;
  const trade = pickedTrade ?? (ownTrade === "other" ? null : ownTrade);
  const tradeItem = trade && trade === flowTrade ? pickedItem(flow) : null;      // 품목은 그 품목이 든 업종에서만 묻는다
  const useM2 = needM2(flow.spot).max;
  const uses = useLoad(trade ? `uses:${districtId}:${trade}:${tradeItem ?? ""}:${useM2 ?? ""}` : null,
    () => getUseChecks(districtId, { industry: trade, item: tradeItem, useM2 }));
  const usesData = uses.status === "ready" ? uses.data : null;
  /** 빈 층 매물 id → 보는 업종의 답 */
  const answers = useMemo(() => new Map((usesData?.units ?? []).map((u) => [u.id, Object.values(u.answers)[0]])), [usesData]);
  const tradeName = trade && (findIndustry(industries ? [...industries] : null, trade)?.label ?? usesData?.industries[trade] ?? "내 업종");
  // 답으로 거르기 — 업종이나 상권을 바꾸면 풀린다
  const [useFilter, setUseFilter] = useState<{ of: string; status: UseCheckStatus } | null>(null);
  const useStatus = useFilter?.of === `${districtId}:${trade}` && usesData ? useFilter.status : null;
  // 「이 자리 비용 확인」 · 「입점 검토」로 넘길 빈 층(2026-11-10 사용자 요청) — 고른 건물의 「빈 층 임대료」 표에서 고른다.
  // 층 매물 id(`vfu-`)를 넘기면 Posting 이 그 층의 대장 면적 · 층 임대료로 계산한다. 다른 건물을 고르면 풀린다
  // 자리 상세(흐름)를 보고 돌아오면 그 건물 · 그 층을 다시 고른 채로 연다(2026-12-24)
  const [ownFloor, setOwnFloor] = useState<FloorPick | null>(() => floorOfSpace(flow.spaceId, workspace.selectedId));
  const floorPick = onFloorPick ? sharedFloor ?? null : ownFloor;
  const setFloorPick = onFloorPick ?? setOwnFloor;
  // 지도의 핀 · 목록에서 건물을 고르면 휴대폰 시트가 접혀 있어도 반으로 올라와 그 답이 보인다(2026-11-30)
  useEffect(() => { if (workspace.selectedId) raiseSheet?.(); }, [workspace.selectedId, raiseSheet]);
  // ── 한 페이지씩(2026-11-30 · 화면설계서 6판 6-2 · 사용자 승인) — 지도 무대 위 패널 하나가 질문을 차례로 묻는다(칸 배치일 때) ──
  // 건물을 골랐으면(목록 · 지도 점 · 다른 트랙에서 넘어옴) 「빈 층」 단계로, 건물 선택이 풀리면 「건물 고르기」로 돌아온다.
  const [step, setStep] = useState<string>(() => (workspace.selectedId ? "floors" : "list"));
  const [stepSel, setStepSel] = useState(workspace.selectedId);
  if (stepSel !== workspace.selectedId) {
    setStepSel(workspace.selectedId);
    if (workspace.selectedId && step === "list") setStep("floors");
    else if (!workspace.selectedId && step !== "list") setStep("list");
  }
  // 넘겨받은 건물이 이 상권 목록에 없으면(목록을 받은 뒤) 건물 고르기로 돌아와 그 사실을 보인다(handoff-miss)
  if (step !== "list" && workspace.selectedId && currentInventory && src === "api" && !selected) setStep("list");
  // 3단계(업종이 되는지)에서 다음으로 갔는지 · 목록으로 돌아갔는지 — 하루 합계만 센다(lib/stepCount)
  const stepWas = useRef(step);
  useEffect(() => {
    if (stepWas.current === "fit" && step === "access") countStep("page-fit-next");
    if (stepWas.current === "fit" && step === "list") countStep("page-fit-back");
    stepWas.current = step;
  }, [step]);
  const selectedRent = (selected && rentByBuilding.get(selected.id)) || NO_RENT;
  const chosenFloor = selected && floorPick?.buildingId === selected.id
    ? selectedRent.find((x) => floorOrder(x.floor_label) === floorPick.lv) ?? null : null;
  // 좁은 화면(<1200px)에서는 칸이 지도 위 패널 하나에 쌓여 상세가 목록 아래에 선다 — 건물을 고르면 상세로 내려 준다
  const selectedId = selected?.id ?? null;
  // 방문자 현장 확인(2026-12-27 · 보고서 추가 1) — 2단계를 열 때만 받는다. 못 받았거나 표가 없으면 묻지 않는다
  const visits = useVisits(step === "floors" && src === "api" ? selectedId : null);
  useEffect(() => {
    if (!inSlots || !selectedId || !window.matchMedia?.("(max-width: 1199px)")?.matches) return;
    const el = detailRef.current;
    if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [inSlots, selectedId]);
  const [rec, setRec] = useState<IndustryRecommend | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  // 하루 필요 판매량 — 네 칸은 목록 · 7단계 · 자리 상세가 함께 쓴다(lib/needSales)
  const costs = useCosts();
  const [costOpen, setCostOpen] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [floorFilter, setFloorFilter] = useState<FloorFilter>("all");
  // 층 매물 목록 — 층별 필터를 처음 고를 때 한 번 부른다(Page 첫 화면 호출을 늘리지 않는다). 404 면 그 상권에 층 산출물이 없다
  const [floorVac, setFloorVac] = useState<{ districtId: string; byPnu: Map<string, FloorVacancyUnit[]> | null } | null>(null);
  const [startupFilter, setStartupFilter] = useState<StartupFilter>("all");
  // 빈 층 창업 등급 · 건물주 등록 — 이 거르기를 처음 고를 때 부른다(Page 첫 화면 호출을 늘리지 않는다). 404 면 그 상권에 층 산출물이 없다
  const [startupIdx, setStartupIdx] = useState<{ districtId: string; data: StartupFitList | null } | null>(null);
  const [hour, setHour] = useState(18);
  const [daytype, setDaytype] = useState<"weekday" | "weekend">("weekday");
  const [twinOpen, setTwinOpen] = useState(false);
  const [twin3dOpen, setTwin3dOpen] = useState(false);
  const [densCell, setDensCell] = useState<TrdarCell | null>(null);
  // 줌 자체가 아니라 **모드**를 담는다. 줌 값을 state 에 두면 휠을 굴릴 때마다
  // 리렌더가 나고 오버레이 840개를 매 틱 다시 그린다. 불리언이라 전환은 두 번뿐이다.
  //
  // 초기값을 **기본 줌에서 끌어온다**(2026-09-13). 그전에는 무조건 false 로 시작했는데,
  // 기본 줌이 점 모드가 된 뒤로는 그게 거점을 열 때마다 폴리곤 840~1,443개를 만들었다가
  // 곧바로 버리고 점으로 다시 그리는 낭비였다(아래 sync 가 한 틱 뒤에 바로잡는다).
  // 지도가 아직 없을 때의 추정이고, 지도가 서면 실제 줌으로 덮인다.
  const [pinMode, setPinMode] = useState(DEFAULT_ZOOM <= PIN_MAX_ZOOM);

  // ── R1 지도 ↔ 목록 호버 동기화 (2026-09-13) ────────────────────────────────
  // 목록 1,443줄 중 "지금 보는 그거"가 지도 어디인지를 눈이 못 찾는다. Zillow·Redfin 이
  // 호버 동기화로 그 탐색을 통째로 없앤다 → design/references/INDEX.md §2-3.
  // ⚠ hoveredId 를 오버레이 렌더 useEffect 의 deps 에 넣으면 **마우스가 움직일 때마다
  //   폴리곤 1,443개를 부수고 다시 만든다.** 그래서 오버레이는 건드리지 않고, id→도형
  //   지도를 따로 들고 있다가 **바뀐 둘만** setOptions 로 제자리에서 고친다.
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  // 목록에서 가리킨(커서 · 키보드 초점) 건물 — 오른쪽 화면이 누르기 전에 그 자리를 짚는다(2026-12-27 사용자 요청).
  // hoveredId 와 따로 둔다: 지도 도형 위의 커서는 이미 그 자리를 보고 있다.
  const [pointedId, setPointedId] = useState<string | null>(null);
  // 목록이 걷히면 mouseleave · blur 가 오지 않는다 — 단계를 떠나거나 패널을 접으면 지운다
  const listOpen = panelOpen && (!inSlots || step === "list");
  if (pointedId && !listOpen) setPointedId(null);
  // 이전 거점 데이터와 걷힌 도형의 호버를 새 화면에 남기지 않는다.
  const [heatmapDistrict, setHeatmapDistrict] = useState(districtId);
  if (heatmapDistrict !== districtId) {
    setHeatmapDistrict(districtId);
    setRentHm(null); setRentMissingFor(null); setFootHm(null); setDensHm(null); setDensCell(null);
  }
  const [recommendationScope, setRecommendationScope] = useState({ selected, districtId, src });
  if (recommendationScope.selected !== selected || recommendationScope.districtId !== districtId || recommendationScope.src !== src) {
    setRecommendationScope({ selected, districtId, src });
    setRec(null);
  }
  const [hoverScope, setHoverScope] = useState({ districtId, layer, pinMode });
  if (hoverScope.districtId !== districtId || hoverScope.layer !== layer || hoverScope.pinMode !== pinMode) {
    setHoverScope({ districtId, layer, pinMode });
    setHoveredId(null);
  }
  // id → { 도형, 평상시 옵션, 강조 옵션 }. 렌더 useEffect 가 채우고 호버 useEffect 가 읽는다.
  const shapesRef = useRef<Map<string, { ov: NaverOverlay; base: Record<string, unknown>; hot: Record<string, unknown> }>>(new Map());

  // ── R2 뷰포트 동기화 (2026-09-13) ──────────────────────────────────────────
  // 화면 밖 매물은 사용자에게 존재하지 않는다. 목록과 지도가 서로 다른 걸 보고 있으면
  // 둘 다 못 믿게 된다 → design/references/INDEX.md §1-1(호갱노노) · §2-3(Zillow).
  // bounds 가 null 이면 **거르지 않는다** — SDK 는 지도가 붙기 전 null 을 주는데,
  // 범위를 모르는 채 거르면 목록이 통째로 빈다.
  const [bounds, setBounds] = useState<NaverBounds | null>(null);
  const [viewportOnly, setViewportOnly] = useState(true);
  // 지도를 옮겨 놓은 상권 — 옮기기 전의 범위(처음 자리 · 앞 상권)로 거르면 「0동」이 잠깐 보였다가 목록이 다시 찬다
  const [movedTo, setMovedTo] = useState<string | null>(null);
  // 건물 폴리곤이 있는 거점만 고른다 — vacancy_source === "gold" 가 곧 "Gold 마스터 보유"다.
  // 합성 거점을 열면 /heatmap/buildings 가 404 라 빈 지도가 된다.
  const [hubs, setHubs] = useState<DistrictSummary[]>([]);
  const [hubListStatus, setHubListStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [candidateState, setCandidateState] = useState(loadCandidates);
  const candidates = useMemo(() => candidateState.items.filter(c => c.districtId === districtId), [candidateState.items, districtId]);
  const savedIds = useMemo(() => candidates.filter(c => c.kind === "building").map(c => c.buildingId), [candidates]);
  const candidateBuildingIds = useMemo(() => candidates.map(c => c.buildingId), [candidates]);
  const updateCandidates = (items: ReviewCandidate[]) => {
    const error = saveCandidates(items);
    setCandidateState({ items, error });
  };
  const saved = src === "api" ? buildings.filter((b) => savedIds.includes(b.id)) : [];
  useRecordCapture("page", src === "api" && selected ? {
    districtId, buildingId: selected.id, name: selected.name, address: selected.roadAddr ?? null,
    status: selected.vacClass ? VAC_CLASS[selected.vacClass].label : STATUS[selected.status].label,
    capacity: selected.capacity, active: selected.active, floors: selected.floors ?? null,
    candidates: saved.map(b => ({ id: b.id, name: b.name, note: candidates.find(c => c.kind === "building" && c.buildingId === b.id)?.note ?? "" })),
  } : null);
  const hasClass = useMemo(() => buildings.some((b) => b.vacClass), [buildings]);
  const floorOn = floorFilter !== "all" && src === "api";
  const currentFloorVac = floorVac?.districtId === districtId ? floorVac : null;
  // 대로변 · 승강기는 층 매물에만 있다 — 그 답이 있을 때만 받는다
  const spotNeedsUnits = spotAsked && (!!flow.spot.road || flow.spot.elevator);
  const unitsOn = floorOn || spotNeedsUnits;
  useEffect(() => {
    if (!unitsOn || currentFloorVac) return;
    let alive = true;
    getFloorVacancies(districtId, { limit: 2000 })
      .then((list) => {
        if (!alive) return;
        const byPnu = new Map<string, FloorVacancyUnit[]>();
        for (const u of list.units) {
          const key = u.pnu ?? (u.building_id ? pnuOf(u.building_id) : null);
          if (key) byPnu.set(key, [...(byPnu.get(key) ?? []), u]);
        }
        for (const rows of byPnu.values()) rows.sort((a, b) => a.floor - b.floor);
        setFloorVac({ districtId, byPnu });
      })
      .catch(() => { if (alive) setFloorVac({ districtId, byPnu: null }); });
    return () => { alive = false; };
  }, [unitsOn, currentFloorVac, districtId]);
  const spotReady = spotOn && !!currentRent && (!spotNeedsUnits || !!currentFloorVac);
  /** 빈 층 매물 id → 찾는 자리와 견줄 값 */
  const spotFloors = useMemo(() => {
    const units = new Map([...(currentFloorVac?.byPnu?.values() ?? [])].flat().map((u) => [u.id, u]));
    return new Map<string, SpotFloor>((spotReady ? currentRent!.listings : []).map((x) => [x.id, {
      floor: x.floor, bigRoad: units.get(x.id)?.big_road ?? null, elevator: units.get(x.id)?.elevator ?? null,
      areaM2: x.area_m2, monthlyRent: x.monthly_rent, rentPerPyeong: x.rent_per_pyeong,
    }]));
  }, [spotReady, currentRent, currentFloorVac]);
  /** 건물 id → 목록 한 줄이 말하는 층(2026-12-26) — 찾는 자리와 가장 잘 맞는 층이고, 답한 조건이 없으면 가장 싼 층이다.
   *  큰 월세 · 내 조건 · 업종의 답이 모두 이 층의 값이다. 층 조건을 걸었으면 그 층들 안에서 고른다 */
  const topFloor = useMemo(() => {
    const m = new Map<string, RentListing>();
    if (spotOn && !spotReady) return m;
    const better = bySpot(flow.spot);
    const test = floorOn ? FLOOR_FILTERS.find((f) => f.key === floorFilter)!.test : null;
    for (const [bid, rows] of rentByBuilding) {
      const asked = test ? rows.filter((x) => test(x.floor)) : rows;
      m.set(bid, [...(asked.length ? asked : rows)].sort((a, b) => (spotOn ? better(spotFloors.get(a.id)!, spotFloors.get(b.id)!) : 0) || a.monthly_rent - b.monthly_rent)[0]);
    }
    return m;
  }, [flow, rentByBuilding, spotFloors, spotOn, spotReady, floorOn, floorFilter]);
  /** 거르기 칩과 건수가 세는 건물 — 그 층이 내 조건과 모두 맞는 건물, 답한 조건이 없으면 빈 층이 있는 건물 */
  const fits = useCallback((b: Building) => {
    const top = topFloor.get(b.id);
    return !!top && (!spotOn || verdictOf(spotChecks(flow.spot, spotFloors.get(top.id)!)) === "all");
  }, [topFloor, spotOn, flow, spotFloors]);
  const statusOf = useCallback((b: Building) => answers.get(topFloor.get(b.id)?.id ?? "")?.status, [answers, topFloor]);
  // 견줄 자료가 다 온 뒤에 줄을 세운다 — 먼저 그리면 월세가 붙으며 줄이 커지고 순서가 바뀌어 화면이 밀린다(2026-12-26)
  const mapPlaced = !ready || movedTo === districtId || (hubListStatus !== "loading" && !hubs.some((h) => h.id === districtId));
  const listReady = !!currentInventory && mapPlaced && (src !== "api" || (rentDone === districtId && (!spotNeedsUnits || !!currentFloorVac)));
  // 층 자료가 아직 없거나(불러오는 중) 이 상권에 없으면 층으로 거르지 않는다 — 그 사실은 필터 아래 한 줄이 말한다
  const floorMatch = useCallback((b: Building, key: FloorFilter): boolean => {
    if (key === "all" || src !== "api" || !currentFloorVac?.byPnu) return true;
    const test = FLOOR_FILTERS.find((f) => f.key === key)!.test;
    return (currentFloorVac.byPnu.get(pnuOf(b.id)) ?? []).some((u) => test(u.floor));
  }, [src, currentFloorVac]);
  const startupOn = startupFilter !== "all" && src === "api";
  const currentStartup = startupIdx?.districtId === districtId ? startupIdx : null;
  useEffect(() => {
    if (!startupOn || currentStartup) return;
    let alive = true;
    getStartupFit(districtId, { detail: false })
      .then((data) => { if (alive) setStartupIdx({ districtId, data }); })
      .catch(() => { if (alive) setStartupIdx({ districtId, data: null }); });
    return () => { alive = false; };
  }, [startupOn, currentStartup, districtId]);
  const startupByPnu = useMemo(() => {
    const m = new Map<string, { startup: boolean; owner: boolean }>();
    for (const u of currentStartup?.data?.units ?? []) {
      const key = u.pnu ?? (u.building_id ? pnuOf(u.building_id) : null);
      if (!key) continue;
      const cur = m.get(key) ?? { startup: false, owner: false };
      m.set(key, { startup: cur.startup || u.grade === "A1" || u.grade === "A2", owner: cur.owner || u.owner.length > 0 });
    }
    return m;
  }, [currentStartup]);
  // 자료가 없거나(불러오는 중 · 이 상권에 없음) 건물주 등록을 아직 확인할 수 없으면 거르지 않는다 — 모르는 것을 없다고 세지 않는다
  const startupMatch = useCallback((b: Building, key: StartupFilter): boolean => {
    if (key === "all" || src !== "api" || !currentStartup?.data) return true;
    if (key === "owner" && currentStartup.data.owner_status !== "ready") return true;
    const hit = startupByPnu.get(pnuOf(b.id));
    return !!hit && (key === "startup" ? hit.startup : hit.owner);
  }, [src, currentStartup, startupByPnu]);
  const pool = useMemo(() => buildings.filter((b) => (!q.trim() || b.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())
      || !!b.roadAddr?.includes(q.trim()))
    && matchesStatus(b, workspace.status)
    && floorMatch(b, floorFilter)
    && startupMatch(b, startupFilter)
    && (!savedOnly || candidateBuildingIds.includes(b.id))), [buildings, q, workspace.status, savedOnly, candidateBuildingIds, floorFilter, floorMatch,
    startupFilter, startupMatch]);
  const filtered = useMemo(() => (useStatus ? pool.filter((b) => fits(b) && statusOf(b) === useStatus) : pool), [pool, useStatus, fits, statusOf]);

  // 목록에 실제로 그리는 것. **지도 오버레이는 filtered 를 그대로 쓴다** — 뷰포트로
  // 오버레이까지 거르면 지도를 조금 움직일 때마다 폴리곤을 전부 다시 만들게 되고,
  // 어차피 화면 밖 도형은 보이지 않으므로 얻는 것도 없다. 좁히는 건 목록뿐이다.
  //
  // 목록은 **빈 건물부터** 선다(2026-09-13). 종전에는 API 순서 그대로라 가로수길 첫 줄이
  // 「신사동 516-14 · 만실 0%」였다 — 지도는 기본 줌에서 공실의심만 점으로 찍는데
  // 목록 맨 위는 만실이라, 둘이 서로 다른 답을 말했다. 화면설계서 2판 Page 와이어프레임의
  // 순서(공실의심 100% → 고공실 67% → 만실 0%)를 따른다. 정렬은 목록에만 — 오버레이 순서는 그대로.
  // 찾는 자리를 답한 창업자에게는 맞는 빈 층이 있는 건물이 먼저다(2026-12-24). 견줄 층이 없는 건물은 그 뒤에 종전 순서로 선다.
  const inView = useCallback((all: Building[]) => {
    const naver = window.naver;
    return !viewportOnly || !bounds?.hasLatLng || !naver ? all
      : all.filter((b) => bounds.hasLatLng(new naver.maps.LatLng(b.center.lat, b.center.lng)));
  }, [viewportOnly, bounds]);
  const listed = useMemo(() => {
    const better = bySpot(flow.spot);
    const of = (b: Building) => (spotOn && topFloor.has(b.id) ? spotFloors.get(topFloor.get(b.id)!.id) : undefined);
    return [...inView(filtered)].sort((a, b) => {
      const [x, y] = [of(a), of(b)];
      return (x && y ? better(x, y) : Number(!x) - Number(!y)) || byVacancyFirst(a, b);
    });
  }, [filtered, inView, flow, spotOn, topFloor, spotFloors]);
  const pointed = listOpen ? listed.find((b) => b.id === pointedId) ?? null : null;
  const pointedFar = pointed && selected && pointed.id !== selected.id
    ? Math.max(10, Math.round(metersBetween(selected.center.lat, selected.center.lng, pointed.center.lat, pointed.center.lng) / 10) * 10) : null;
  const pointedNote = pointed ? [shortRoad(pointed.roadAddr), pointedFar != null && `고른 건물에서 약 ${pointedFar.toLocaleString("ko-KR")}m`].filter(Boolean).join(" · ") : "";
  useEffect(() => {
    pointAt(pointed ? { id: pointed.id, name: pointed.name, note: pointedNote, lat: pointed.center.lat, lng: pointed.center.lng } : null);
    return () => pointAt(null);
  }, [pointed, pointedNote]);
  /** 건수 줄과 거르기 칩이 세는 건물 — 지금 화면 안에서 */
  const fitting = useMemo(() => inView(pool).filter(fits), [inView, pool, fits]);
  // 뷰포트가 실제로 목록을 줄이고 있는가 — "N동 중 M동" 안내를 켤지 정한다.
  const clipped = listed.length !== filtered.length;

  const hub = useMemo(() => hubs.find((h) => h.id === districtId), [hubs, districtId]);
  const needOn = src === "api" && !!hub && REQUIRED_SALES_CITIES.includes(hub.city);
  useEffect(() => { if (hub) onNamed?.("district", hub.id, hub.name); }, [hub, onNamed]);
  useEffect(() => { if (selected) onNamed?.("building", selected.id, selected.name); }, [selected, onNamed]);
  const center = hub ? { lat: hub.center[0], lng: hub.center[1] } : GAROSU;

  // 실측 거점 목록
  useEffect(() => {
    let alive = true;
    listDistricts()
      .then((all) => {
        if (!alive) return;
        const gold = all.filter((d) => d.vacancy_source === "gold");
        setHubs(gold);
        setHubListStatus("ready");
        // 기본 거점이 아직 Gold 가 아니면 첫 실측 거점으로 떨어진다
        if (gold.length) setWorkspace((w) => gold.some((d) => d.id === w.districtId)
          ? w : { ...w, districtId: gold[0].id, query: "", status: "all", selectedId: null });
      })
      .catch(() => { if (alive) setHubListStatus("failed"); });
    return () => { alive = false; };
  }, [setWorkspace]);

  // 건물 공실 데이터: 백엔드 /heatmap/buildings → 실패 시 로컬 샘플
  useEffect(() => {
    let alive = true;
    getBuildingVacancy(districtId)
      .then((fc) => { if (alive) setInventory({ districtId, buildings: fromGeoJSON(fc), source: "api" }); })
      .catch(() => { if (alive) setInventory({ districtId, buildings: LOCAL_BUILDINGS, source: "local" }); });
    return () => { alive = false; };
  }, [districtId]);

  useEffect(() => {
    let alive = true;
    getRentHeatmap(districtId)
      .then((hm) => { if (alive) { setRentHm(hm); setRentDone(districtId); } })
      .catch(() => { if (alive) { setRentHm(null); setRentMissingFor(districtId); setRentDone(districtId); } });
    return () => { alive = false; };
  }, [districtId]);

  // 유동 레이어는 **hour 에도 의존한다** — 슬라이더가 실제 질의를 바꾼다.
  // 레이어를 보고 있지 않을 때는 부르지 않는다(거점 전환마다 3번 호출할 이유가 없다).
  useEffect(() => {
    if (layer !== "footfall") return;
    let alive = true;
    getFootfallHeatmap(districtId, hour, daytype)
      .then((hm) => { if (alive) setFootHm(hm); })
      .catch(() => { if (alive) setFootHm(null); });
    return () => { alive = false; };
  }, [districtId, hour, daytype, layer]);

  useEffect(() => {
    if (layer !== "density") return;
    let alive = true;
    getDensityHeatmap(districtId)
      .then((hm) => { if (alive) setDensHm(hm); })
      .catch(() => { if (alive) setDensHm(null); });
    return () => { alive = false; };
  }, [districtId, layer]);

  // 선택 건물의 GNN 업종 추천 (Platform 5-2)
  // 그래프 노드는 카카오 점포 자리라 건물 대장 키와 join 되지 않는다 → **좌표**로 묻는다.
  // src === "local" 은 백엔드 미기동 폴백이라 샘플 좌표다. 그걸로 추천을 물으면
  // 실제와 무관한 답이 붙으므로 아예 건너뛴다.
  useEffect(() => {
    if (!selected || src !== "api") return;
    let alive = true;
    recommendIndustry({
      district_id: districtId,
      lat: selected.center.lat,
      lon: selected.center.lng,   // 백엔드 필드명은 lon 이다
      building_id: selected.id,
    })
      .then((r) => { if (alive) setRec(r); })
      .catch(() => { if (alive) setRec(null); });  // 404 = 400m 안에 노드 없음
    return () => { alive = false; };
  }, [selected, districtId, src]);

  // 거점이 바뀌면 지도도 그 거점으로 옮긴다.
  // 단 **이미 고른 건물이 있으면 그 건물로** — 다른 트랙에서 건물을 넘겨받았을 때(Platform
  // 「Page에서 이 건물 보기」) 거점 목록이 건물보다 늦게 오면 거점 중심이 건물 이동을 덮어쓴다.
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const centerLat = center.lat;
  const centerLng = center.lng;
  useEffect(() => {
    if (!ready || !hub || !map) return;
    const naver = window.naver;
    if (!naver?.maps) return;
    const target = selectedRef.current?.center ?? { lat: centerLat, lng: centerLng };
    map.setCenter(new naver.maps.LatLng(target.lat, target.lng));
    // 지도가 막 만들어졌을 때 옮기면 `idle` 이 오지 않을 때가 있다 — 그러면 목록이 옛 자리(강남) 범위로 걸러져
    // 지도에는 점이 있는데 「0동 · 이 화면 범위에는 없습니다」로 남았다(2026-12-24 실사이트에서도 확인). 옮긴 자리에서 바로 받는다.
    setBounds(map.getBounds?.() ?? null);
    setMovedTo(hub.id);
  }, [ready, map, hub, centerLat, centerLng]);

  // 건물을 보는 단계(2~7단계)에서는 카메라가 그 건물 둘레로 다가간다(2026-12-26 · 그전에는 배율 그대로 가운데로만 옮겼다).
  // 목록으로 돌아오거나 이 화면을 떠나면 다가가기 전에 보던 자리로 돌려놓는다 — 다가간 채면 「지도 범위만」인 목록에 몇 동만 남는다.
  const near = step === "list" ? null : selected;
  const nearId = near?.id ?? null;
  const nearRef = useRef(near);
  nearRef.current = near;
  /** 카메라를 옮긴다 — `glide` 면 미끄러지듯. 움직임을 줄인 기기는 바로 바꾼다 */
  const moveTo = useCallback((lat: number, lng: number, zoom: number, glide: boolean) => {
    const naver = window.naver;
    if (!map || !naver?.maps) return;
    const at = new naver.maps.LatLng(lat, lng);
    if (glide && map.morph && !still()) { map.morph(at, zoom); return; }
    map.setZoom(zoom);
    map.setCenter(at);
  }, [map]);
  const comeNear = useCallback((b: Building, glide: boolean) => {
    if (!map) return;
    const { lat, lng } = b.center, zoom = nearZoom(map, lat);
    moveTo(lat + (TAG_ROOM * metersPerPx(lat)) / 2 ** zoom / 111_320, lng, zoom, glide);
  }, [map, moveTo]);
  const before = useRef<{ districtId: string; zoom: number; center: NaverLatLng } | null>(null);
  // 건물을 고른 채 이 화면이 열렸으면(주소 · 다른 화면에서 넘어옴) 미끄러지지 않고 그 자리에서 시작한다
  const arrived = useRef(workspace.selectedId);
  useEffect(() => {
    if (!ready || !map || !mapPlaced) return;
    const b = nearRef.current;
    if (b) {
      before.current ??= { districtId, zoom: map.getZoom(), center: map.getCenter() };
      comeNear(b, arrived.current !== b.id);
      arrived.current = null;
      return;
    }
    const was = before.current;
    before.current = null;
    if (!was) return;
    map.setZoom(was.zoom);
    if (was.districtId === districtId) map.setCenter(was.center);
  }, [ready, map, mapPlaced, nearId, districtId, comeNear]);
  useEffect(() => () => {
    const was = before.current;
    if (!map || !was || map.getElement?.().isConnected === false) return;
    map.setZoom(was.zoom);
    map.setCenter(was.center);
    before.current = null;
  }, [map]);

  // 보는 층 — 고른 층, 없으면 목록이 말한 층. 3단계에서 층을 누르면 2단계에서 고른 것과 같다
  const seenFloor = chosenFloor ?? (selected && topFloor.get(selected.id)) ?? null;
  // 고른 건물의 이름표 — 다가간 지도에서 어느 건물인지 짚는다. 임대시세 레이어에서는 그 건물의 금액 칩이 같은 일을 한다
  const tagHTML = near && layer !== "rent" ? `<div class="picked-tag sl-building"><b>${escapeHTML(near.name)}</b>${
    seenFloor ? `<span>${seenFloor.floor_label} 월 ${seenFloor.monthly_rent.toLocaleString("ko-KR")}만원 추정</span>` : ""}</div>` : null;
  useEffect(() => {
    const naver = window.naver, b = nearRef.current;
    if (!ready || !map || !naver?.maps || !tagHTML || !b) return;
    const top = Math.max(b.center.lat, ...b.ring.map(([, lat]) => lat));
    const tag = new naver.maps.Marker({ map, position: new naver.maps.LatLng(top, b.center.lng), clickable: false, zIndex: 300,
      icon: { content: tagHTML, anchor: new naver.maps.Point(0, 0) } });
    return () => tag.setMap(null);
  }, [ready, map, tagHTML, nearId]);

  // 줌 → 표현 모드. 지도는 MapHost 소유라 여기서 만들지 않으므로 리스너만 붙였다 뗀다.
  // 초기값을 한 번 읽어 두지 않으면 사용자가 줌을 건드리기 전까지 모드가 틀린 채로 그려진다.
  useEffect(() => {
    if (!ready || !map) return;
    const naver = window.naver;
    if (!naver?.maps) return;
    const sync = () => setPinMode(map.getZoom() <= PIN_MAX_ZOOM);
    // 카메라가 멈출 때마다 현재 화면 범위를 받는다(R2). `idle` 은 이동·줌이 **끝난 뒤**
    // 한 번 오므로, 드래그 중 매 프레임 목록을 다시 거르지 않는다.
    // 건물 하나로 다가가 있는 동안의 범위는 받지 않는다 — 목록으로 돌아오면 떠날 때의 목록이 그대로 있다
    const syncBounds = () => { if (!nearRef.current) setBounds(map.getBounds?.() ?? null); };
    sync();
    syncBounds();
    const h = naver.maps.Event.addListener(map, "zoom_changed", sync);
    const hb = naver.maps.Event.addListener(map, "idle", syncBounds);
    return () => { naver.maps.Event.removeListener(h); naver.maps.Event.removeListener(hb); };
  }, [ready, map]);

  const clearOverlays = () => {
    const naver = window.naver;
    // 리스너를 **먼저** 뗀다 — 오버레이 참조를 버린 뒤에는 짝을 찾을 자리가 없다.
    listenersRef.current.forEach((h) => naver?.maps?.Event?.removeListener(h));
    listenersRef.current = [];
    overlaysRef.current.forEach((o) => o.setMap?.(null));
    overlaysRef.current = [];
    // 호버 색인도 같이 비운다 — 걷힌 도형을 가리키고 있으면 다음 호버가
    // 지도에 없는 오버레이에 setOptions 를 건다(조용히 아무 일도 안 일어난다).
    shapesRef.current.clear();
  };

  // 이 탭을 떠날 때 Page 레이어를 걷는다 — 지도는 계속 살아 있으므로, 안 걷으면
  // 거점 탭으로 옮겨도 건물 폴리곤이 그대로 남는다.
  useEffect(() => clearOverlays, []);

  // 건물을 고른다 — 카메라는 위 이펙트가 옮긴다. 이미 고른 건물을 다시 누르면 목록에서는 다음 단계로, 그 밖에서는 그 자리로 다시 다가간다
  const focus = (b: Building) => {
    if (b.id === workspace.selectedId) { if (step === "list") setStep("floors"); else comeNear(b, true); return; }
    setWorkspace((w) => ({ ...w, selectedId: b.id }));
  };

  // 바탕이 그림 지도면 빈 곳이 아닌 건물은 칠하지 않는다 — 점 모드(멀리)에서는 원래 그리지 않으므로 바탕이 바뀌어도 다시 그릴 것이 없다
  const planShown = usePlanShown();
  const onPlan = planShown && !pinMode;
  // 네이버의 이름이 따로 떠 있으면 빈 건물의 면도 무대에 맡긴다 — 다각형은 이름 위에만 그려져 가게 이름을 덮는다. 다각형은 누르기와 강조만 한다
  const under = useNamesOver() && onPlan;
  useEffect(() => {
    if (!under || layer !== "vacancy") return;
    showListed(filtered.flatMap((b) => { const look = lookOf(b); return isVacantLook(look) && !isSpeck(b.ring) ? [{ id: b.id, ring: b.ring, sure: look !== "probable" }] : []; }));
    return () => showListed(null);
  }, [under, layer, filtered]);
  // 레이어 전환/데이터 변경 → 오버레이 다시 그림 (form follows data)
  useEffect(() => {
    if (!ready || !map) return;
    const naver = window.naver;
    if (!naver?.maps) return;
    clearOverlays();

    const size = 13, anchor = vacancyDotAnchor(size);
    /** 빈 건물 하나를 점으로 — 멀리서 볼 때 모두, 가까이서는 건물 모양 자료가 없는 것만 */
    const addDot = (b: Building) => {
      const icon = (hot: boolean) => ({
        content: vacancyDotHTML(VAC_LOOK[lookOf(b)], size, hot),
        anchor: new naver.maps.Point(anchor, anchor),
      });
      const dot = new naver.maps.Marker({
        map, position: new naver.maps.LatLng(b.center.lat, b.center.lng), zIndex: 60,
        icon: icon(false),
      });
      listenersRef.current.push(naver.maps.Event.addListener(dot, "click", () => focus(b)));
      // 지도 → 목록 방향(R1). 점 위에 마우스를 올리면 목록의 같은 줄이 뜬다.
      listenersRef.current.push(naver.maps.Event.addListener(dot, "mouseover", () => setHoveredId(b.id)));
      listenersRef.current.push(naver.maps.Event.addListener(dot, "mouseout", () => setHoveredId((h) => (h === b.id ? null : h))));
      shapesRef.current.set(b.id, {
        ov: dot,
        base: { icon: icon(false), zIndex: 60 },
        hot: { icon: icon(true), zIndex: 200 },
      });
      overlaysRef.current.push(dot);
    };
    if (layer === "vacancy" && pinMode) {
      // 멀리서 볼 때: **공실확정·공실의심만**(3분류가 없으면 공실의심 empty 만) 점으로. 나머지는 숨긴다 —
      // 이 축척에서 답해야 하는 질문은 "어디가 비었나" 하나이고, 840~1,443동을 전부
      // 칠하면 그 답이 색에 묻힌다. 점 클릭은 폴리곤과 같은 상세를 연다.
      filtered.forEach((b) => { if (isVacantLook(lookOf(b))) addDot(b); });
    } else if (layer === "vacancy") {
      // 가까이서 볼 때: 건물 footprint 폴리곤을 상태의 생김새로 채움 + 클릭 상세.
      // 여기서는 4상태를 다 그린다 — 건물 형상이 보이는 축척이라 색이 서로를 덮지 않는다.
      filtered.forEach((b) => {
        const look = lookOf(b);
        // 자리만 아는 빈 건물을 외곽선대로 칠하면 까만 티끌로만 보이고 누르기도 어렵다 — 여기서도 점으로 둔다(2026-12-25)
        if (isVacantLook(look) && isSpeck(b.ring)) { addDot(b); return; }
        // 평상시 / 강조 옵션을 **여기서 한 번** 짜 둔다. 호버 useEffect 는 이 둘을
        // 바꿔 끼우기만 한다 — 그래야 마우스가 움직여도 도형을 다시 만들지 않는다.
        const base = { ...vacPolygonStyle(look, onPlan, under), zIndex: 50 };
        // 강조는 **색을 바꾸지 않는다** — 색은 공실 상태를 뜻하므로 건드리면 거짓말이 된다.
        // 대신 먹색 외곽선을 두껍게 올려 위로 띄운다. 점선(추정)은 점선 그대로다 — 가리켰다고 확정이 되지 않는다.
        const hot = {
          ...base, fillOpacity: onPlan ? base.fillOpacity : 1, strokeOpacity: 1,
          strokeColor: colors.action.base, strokeWeight: 4, zIndex: 200,
        };
        const poly = new naver.maps.Polygon({
          map, paths: b.ring.map(([lng, lat]) => new naver.maps.LatLng(lat, lng)),
          ...base, clickable: true,
        });
        listenersRef.current.push(naver.maps.Event.addListener(poly, "click", () => focus(b)));
        listenersRef.current.push(naver.maps.Event.addListener(poly, "mouseover", () => setHoveredId(b.id)));
        listenersRef.current.push(naver.maps.Event.addListener(poly, "mouseout", () => setHoveredId((h) => (h === b.id ? null : h))));
        shapesRef.current.set(b.id, { ov: poly, base, hot });
        overlaysRef.current.push(poly);
      });
    } else if (layer === "footfall" && footHm) {
      // 유동인구: 격자 칸마다 그 칸이 든 구획의 값으로 칠한다. 이웃 칸이 같은 값이면 한 덩어리로 보이는데, 그게 실제 해상도다 — 매끄럽게 보이려고 번지게 하지 않는다.
      // 2026-12-24: 네이버 HeatMap 은 타일 칸에 그려져 그림 지도 뒤로 숨는다. 색도 무지개라 많고 적음이 읽히지 않아 한 색의 단계로 바꿨다.
      const colorOf = rankColor(footHm.cells.map((c) => c.v), FOOTFALL_COLORS);
      footHm.cells.forEach((cell) => overlaysRef.current.push(new naver.maps.Polygon({
        map, paths: cellRing(naver.maps, cell), fillColor: colorOf(cell.v), fillOpacity: 0.55, strokeWeight: 0, strokeOpacity: 0, clickable: false,
      })));
    } else if (layer === "density" && densHm) {
      densHm.cells.forEach((cell) => {
        const color = rampColor(cell.v, densHm.min, densHm.max, DENSITY_COLORS);
        const poly = new naver.maps.Polygon({
          map, paths: cellRing(naver.maps, cell), fillColor: color, fillOpacity: 0.5,
          strokeColor: color, strokeWeight: 1, strokeOpacity: 0.8, clickable: true,
        });
        listenersRef.current.push(naver.maps.Event.addListener(poly, "click", () => setDensCell(cell)));
        overlaysRef.current.push(poly);
      });
    }
    // 임대시세(rent)는 아래 전용 이펙트가 그린다 — 선택한 건물 칩을 강조하려면 selectedId 에
    // 반응해야 하는데, 그걸 이 이펙트 deps 에 넣으면 공실 폴리곤 1,443개를 선택마다 다시 만든다.

    // 새로 만든 도형에 **지금의 강조**(호버·선택)를 다시 입힌다. 강조 이펙트는 id 가 바뀔 때만
    // 돌므로, 조건을 바꿔 도형이 다시 만들어지면 선택한 건물의 강조가 조용히 사라진다.
    prevHotRef.current = new Set();
    applyHot(hotIds());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer, pinMode, onPlan, under, ready, map, filtered, footHm, densHm, center.lat, center.lng]);

  // ── 임대시세 칩 ──────────────────────────────────────────────────────────────
  const rentOverlaysRef = useRef<{ ov: NaverOverlay[]; ls: NaverListener[] }>({ ov: [], ls: [] });
  useEffect(() => {
    const naver = window.naver;
    const clear = () => {
      rentOverlaysRef.current.ls.forEach((h) => naver?.maps?.Event?.removeListener(h));
      rentOverlaysRef.current.ov.forEach((o) => o.setMap?.(null));
      rentOverlaysRef.current = { ov: [], ls: [] };
    };
    clear();
    if (!ready || !map || !naver?.maps || layer !== "rent" || !currentRent) return clear;
    // 목록 조건(검색·상태·저장 후보)을 칩에도 같이 건다 — 목록과 지도가 다른 걸 보면 둘 다 못 믿는다.
    const visible = new Set(filtered.map((b) => b.id));
    const shown = currentRent.listings.filter((x) => !x.building_id || visible.has(x.building_id));
    const add = (lat: number, lng: number, html: string, z: number, onClick: () => void) => {
      const m = new naver.maps.Marker({
        map, position: new naver.maps.LatLng(lat, lng), zIndex: z,
        icon: { content: html, anchor: new naver.maps.Point(0, 0) },
      });
      rentOverlaysRef.current.ls.push(naver.maps.Event.addListener(m, "click", onClick));
      rentOverlaysRef.current.ov.push(m);
    };

    if (pinMode) {
      // 멀리서: 묶음. 한 묶음에 한 곳뿐이면 그 금액을 그대로 쓴다.
      const seeds: Array<{ lat: number; lng: number; items: RentListing[] }> = [];
      for (const x of shown) {
        const home = seeds.find((g) => metersBetween(g.lat, g.lng, x.lat, x.lng) <= RENT_CLUSTER_RADIUS_M);
        if (home) home.items.push(x); else seeds.push({ lat: x.lat, lng: x.lng, items: [x] });
      }
      for (const { items: g } of seeds) {
        const vals = g.map((x) => x.monthly_rent);
        const lo = Math.min(...vals), hi = Math.max(...vals);
        const lat = g.reduce((s, x) => s + x.lat, 0) / g.length;
        const lng = g.reduce((s, x) => s + x.lng, 0) / g.length;
        const html = mapLabelHTML({
          text: lo === hi ? `월 ${shortManwon(lo)}` : `월 ${shortManwon(lo)}~${shortManwon(hi)}`,
          sub: g.length > 1 ? `${g.length}곳` : g[0].floor_label,
          color: RENT_CHIP_COLOR, dashed: g.every((x) => x.certainty === "probable"),
        });
        add(lat, lng, html, 80, () => {
          // 묶음을 누르면 건물 칩이 보이는 줌으로 들어간다. 줌 리스너가 모드를 바꾼다.
          map.setZoom?.(PIN_MAX_ZOOM + 1);
          map.panTo?.(new naver.maps.LatLng(lat, lng));
        });
      }
    } else {
      // 가까이서: 건물마다 하나. 목록 한 줄과 같은 층의 금액이다 — 찾는 자리와 맞는 층, 답한 조건이 없으면 가장 싼 층("여기 들어가려면 최소 얼마").
      for (const [bid, rows] of rentByBuilding) {
        const top = topFloor.get(bid);
        if (!top || !visible.has(bid)) continue;
        const selectedHere = workspace.selectedId === bid;
        const html = mapLabelHTML({
          text: `월 ${shortManwon(top.monthly_rent)}${rows.length > 1 && !spotOn ? "~" : ""}`,
          sub: rows.length > 1 ? `${spotOn ? `${top.floor_label}, ` : ""}빈 층 ${rows.length}` : `${top.floor_label} ${top.area_py}평`,
          color: RENT_CHIP_COLOR, active: selectedHere,
          dashed: rows.every((x) => x.certainty === "probable"),
        });
        const b = buildings.find((item) => item.id === bid);
        add(top.lat, top.lng, html, selectedHere ? 200 : 80, () => { if (b) focus(b); });
      }
    }
    return clear;
    // focus 는 렌더마다 새로 만들어지지만 map·setWorkspace 만 쓰므로 deps 에서 뺀다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, map, layer, pinMode, currentRent, rentByBuilding, topFloor, spotOn, filtered, buildings, workspace.selectedId]);

  // ── R1 호버 강조를 **제자리에서** 적용 ──────────────────────────────────────
  // 오버레이 렌더 useEffect 와 일부러 분리돼 있다. hoveredId 를 저쪽 deps 에 넣으면
  // 마우스가 한 칸 움직일 때마다 도형 1,443개를 부수고 다시 만든다. 여기서는 **직전
  // 것과 지금 것 둘만** setOptions 로 고친다 — 지도는 다시 그려지지 않는다.
  // 2026-09-13: 호버뿐 아니라 **선택한 건물**도 같은 강조를 받는다(화면설계서 2판 §Page 상태표
  // 「건물 선택됨 — 도형 강조」). 둘을 한 집합으로 다룬다 — 따로 고치면 호버를 뗄 때 선택 강조까지 벗긴다.
  const prevHotRef = useRef<Set<string>>(new Set());
  const hotIdsRef = useRef<Set<string>>(new Set());
  hotIdsRef.current = new Set([hoveredId, workspace.selectedId].filter((x): x is string => !!x));
  const hotIds = () => hotIdsRef.current;
  function applyHot(want: Set<string>) {
    const shapes = shapesRef.current;
    for (const id of prevHotRef.current) {
      if (!want.has(id)) shapes.get(id)?.ov.setOptions?.(shapes.get(id)!.base);
    }
    for (const id of want) {
      if (!prevHotRef.current.has(id)) shapes.get(id)?.ov.setOptions?.(shapes.get(id)!.hot);
    }
    prevHotRef.current = new Set(want);
  }
  useEffect(() => {
    applyHot(hotIds());
  }, [hoveredId, workspace.selectedId]);

  // ── Esc 로 한 겹씩 되돌아간다 (R5) ──────────────────────────────────────────
  // 이 화면은 층이 넷이다(층스택 모달 → 후보 비교 → 건물 상세 → 목록 패널). 그전에는
  // 각 층마다 닫는 버튼을 눈으로 찾아 눌러야 했다. **가장 위의 한 겹만** 닫는다 —
  // 한 번에 다 닫으면 사용자가 쌓아 둔 맥락이 통째로 날아간다.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 입력칸(검색 등)에서 누른 Esc 는 아무것도 닫지 않는다 — 네 화면 공통 규칙(lib/keyboard).
      if (e.key !== "Escape" || isEditableTarget(e.target) || feedbackPanelOpen()) return;
      if (twin3dOpen) { setTwin3dOpen(false); return; }
      if (twinOpen) { setTwinOpen(false); return; }
      if (compareOpen) { setCompareOpen(false); return; }
      if (document.querySelector("dialog[open]")) return;      // 그 밖의 창(계약 전 확인)은 브라우저가 닫는다
      if (workspace.selectedId) { setWorkspace((w) => ({ ...w, selectedId: null })); return; }
      if (panelOpen) { setPanelOpen(false); setLayoutCollapsed?.(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [twin3dOpen, twinOpen, compareOpen, workspace.selectedId, panelOpen, setWorkspace, setLayoutCollapsed]);

  // Platform 「이 상권 공실 3D로 보기」 — 목록 맨 위(빈 건물 먼저) 건물의 트윈을 연다. 빈 건물이 없으면 목록에 머문다.
  const wantsTwin = !!workspace.openTwin;
  useEffect(() => {
    if (!wantsTwin || !currentInventory) return;
    const target = src === "api"
      ? (selected ?? [...currentInventory.buildings].sort(byVacancyFirst).find((b) => b.vacClass === "confirmed" || b.vacClass === "probable"))
      : null;
    setWorkspace((w) => ({ ...w, openTwin: false, selectedId: target?.id ?? w.selectedId }));
    if (target) setTwin3dOpen(true);
  }, [wantsTwin, currentInventory, src, selected, setWorkspace]);

  // 후보는 저장 당시 자료와 함께 브라우저에 남긴다. 건물 후보는 기존 답사 목록에도 연결한다.
  const removeCandidate = (id: string) => {
    const c = candidateState.items.find(x => x.id === id);
    if (c?.kind === "building") removeStop({ buildingId: c.buildingId });
    updateCandidates(candidateState.items.filter(x => x.id !== id));
  };
  const toggleSaved = (id: string, floor?: RentListing) => {
    const key = candidateId(districtId, id, floor?.id);
    if (candidateState.items.some(c => c.id === key)) { removeCandidate(key); return; }
    const b = buildings.find(x => x.id === id);
    if (!b || src !== "api" || candidates.length >= 3) return;
    const c: ReviewCandidate = {
      id: key, districtId, buildingId: id, unitId: floor?.id,
      kind: floor ? "floor" : "building", name: floor ? `${b.name} · ${floor.floor_label}` : b.name,
      statusLabel: floor ? (floor.certainty === "confirmed" ? "자료 대조상 공실 · 현장 미확인" : "추정 공실 · 현장 미확인") : displayOf(b).label,
      industry: b.industry, capacity: floor ? null : b.capacity, active: floor ? null : b.active,
      floors: floor ? undefined : b.floors, floorLabel: floor?.floor_label, areaM2: floor?.area_m2,
      monthlyRent: floor?.monthly_rent, source: floor ? "층별 공실·임대시세 API · 건축물대장과 점포 자료 대조" : "건물 공실 API · 건축물대장과 점포 자료 대조",
      sourceDate: null, rentSource: floor ? currentRent?.basis : undefined, rentDate: floor ? currentRent?.quarter : undefined,
      savedAt: new Date().toISOString(), note: "",
    };
    updateCandidates([...candidateState.items, c]);
    keptWithCosts();
    if (!floor) addStop({ buildingId: id, districtId, name: b.name, lat: b.center.lat, lng: b.center.lng,
      addedFrom: "page", address: b.roadAddr ?? undefined, vacClass: b.vacClass });
  };
  /** 자리 상세는 흐름이 보는 상권의 자리만 연다 — 지도에서 상권을 바꿨으면 흐름도 그 상권으로 맞춘다 */
  const openSpace = (unitId: string) => {
    saveFlow(setDistrict(loadFlow(), districtId));
    go(`/space/${encodeURIComponent(unitId)}`);
  };
  const review = (b: Building) => {
    if (src !== "api") return;
    setCompareOpen(false);
    const floor = chosenFloor && selected?.id === b.id ? chosenFloor : null;
    keptWithCosts();
    onReview?.({ districtId, buildingId: b.id, buildingName: b.name, ...(floor ? { unitId: floor.id } : {}) });
  };

  // ── 화면 조각 — 단독 렌더(지도 위 한 패널)와 칸 배치(2026-11-08 · 왼쪽 목록 | 지도 | 오른쪽 상세)가 같이 쓴다 ──
  const districtTools = <>
            <DistrictPicker className="hub-select" districts={hubs}
              ariaLabel="상권 선택"
              emptyLabel={hubListStatus === "loading" ? "선택한 상권 확인 중…" : hubListStatus === "failed" ? "상권 목록 조회 실패" : "상권 목록 없음"}
              value={districtId} onChange={setDistrictId} />
            <CaveatNote district={hubs.find((h) => h.id === districtId)} />
        <input className="search" aria-label="건물 검색" placeholder="건물 이름, 도로명" value={q} onChange={(e) => setQ(e.target.value)} />
  </>;
  const layerSeg = (
        <div className="seg" role="group" aria-label="지도 데이터 레이어">
          {LAYERS.map((l) => (
            <button key={l.key} aria-pressed={layer === l.key} className={layer === l.key ? "active" : ""} onClick={() => { setLayer(l.key); onShowMap?.(); }}>{l.label}</button>
          ))}
        </div>
  );
  const spHead = (
        <div className="sp-head">
          <button className="sp-collapse" onClick={() => { setPanelOpen(false); setLayoutCollapsed?.(true); }}
            aria-expanded aria-controls="page-side-panel" aria-label="건물 목록 접기"
            title="목록을 접고 지도를 넓게 본다">‹</button>
          {/* PPPP: Product ▶ Page — 이 platform 안에 어떤 page 가 놓일 자리인지를 본다.
              가격대 판단은 Posting(Price ▶ Posting) 의 몫이라 여기서 답하지 않는다. */}
          <div className="sp-track">PRODUCT ▶ PAGE</div>
          {/* 목록에서는 상권의 빈 층 수를, 건물을 고른 뒤에는 그 건물과 층을 적는다(2026-12-26) */}
          {inSlots && step !== "list" && selected ? <>
            <div className="sp-title">{selected.name}</div>
            {chosenFloor && <div className="sp-sub">{chosenFloor.floor_label}, {chosenFloor.area_py.toLocaleString("ko-KR")}평</div>}
          </> : <>
            <div className="sp-title">{hub?.name ?? "가로수길"}</div>
            <div className="sp-sub">{!currentInventory ? "건물 불러오는 중…" : src !== "api" ? "샘플 자료" : hub?.vacant_floors ? vacantText(hub.vacant_floors) : hub?.gu}</div>
          </>}
        </div>
  );
  const layerPanels = <>
        {layer === "footfall" && <HourlyPanel districtId={districtId} daytype={daytype} hour={hour} />}
        {layer === "density" && densHm && <DensityPanel hm={densHm} cell={densCell} />}
        {/* 임대시세 레이어의 첫 답 — "이 상권, 층마다 평당 월 얼마인가". 격자 색이 아니라 숫자다. */}
        {layer === "rent" && currentRent && (
          <div className="rent-summary" aria-label="층별 평당 월 임대료">
            <div className="rent-summary-head">
              <strong>층별 평당 월 임대료</strong>
              <span>{currentRent.rent_source === "rone-shared" ? "인접 상권 기준 · " : ""}추정 · {quarterText(currentRent.quarter)}</span>
            </div>
            <div className="rent-floors">
              {currentRent.floors.map((f) => (
                <div key={f.floor} className="rent-floor">
                  <span>{f.floor === "4F+" ? "4층+" : f.floor === "B1" ? "지하1" : `${parseInt(f.floor, 10)}층`}</span>
                  <b className="num">{f.rent_per_pyeong.toLocaleString("ko-KR")}만</b>
                </div>
              ))}
            </div>
            <p className="rent-summary-foot">
              빈 층 매물 <b className="num">{currentRent.listing_count.toLocaleString("ko-KR")}</b>곳
              {currentRent.monthly_min != null && currentRent.monthly_max != null && (
                <> · 월 <b className="num">{currentRent.monthly_min.toLocaleString("ko-KR")}~{currentRent.monthly_max.toLocaleString("ko-KR")}만원</b></>
              )}
              {" · "}{currentRent.excludes.join("·")} 제외 · 호가가 아닌 추정 · 층 계수는 추정
            </p>
          </div>
        )}
        {layer === "rent" && <RentTrendPanel districtId={districtId} />}
  </>;
  const buildingFilters = <>
        <div className="building-filters">
          <select aria-label="공실 상태 필터" value={workspace.status}
            onChange={(e) => setWorkspace((w) => ({ ...w, status: e.target.value as VacancyFilter }))}>
            <option value="all">전체 상태</option>
            {hasClass
              ? VAC_CLASS_KEYS.map((key) => <option key={key} value={key}>{VAC_CLASS[key].label}</option>)
              : (Object.keys(STATUS) as VacStatus[]).map((key) => <option key={key} value={key}>{STATUS[key].label}</option>)}
          </select>
          <select aria-label="층별 공실 필터" value={floorFilter} disabled={src !== "api"}
            title={src !== "api" ? "샘플 자료에는 층별 공실이 없습니다" : "그 층에 빈 층이 있는 건물만 보입니다"}
            onChange={(e) => setFloorFilter(e.target.value as FloorFilter)}>
            <option value="all">전체 층</option>
            {FLOOR_FILTERS.map((f) => <option key={f.key} value={f.key}>
              {f.label}{currentFloorVac?.byPnu ? ` · ${buildings.filter((b) => floorMatch(b, f.key)).length.toLocaleString("ko-KR")}동` : ""}
            </option>)}
          </select>
          <select aria-label="창업 가능 · 건물주 등록 필터" value={startupFilter} disabled={src !== "api"}
            title={src !== "api" ? "샘플 자료에는 창업 가능 등급이 없습니다" : "빈 층의 창업 가능 등급 · 건물주 등록으로 거릅니다(허가 판정 아님)"}
            onChange={(e) => setStartupFilter(e.target.value as StartupFilter)}>
            <option value="all">창업 · 건물주 전체</option>
            {STARTUP_FILTERS.map((f) => <option key={f.key} value={f.key}>
              {f.label}{currentStartup?.data && (f.key === "startup" || currentStartup.data.owner_status === "ready")
                ? ` · ${buildings.filter((b) => startupMatch(b, f.key)).length.toLocaleString("ko-KR")}동` : ""}
            </option>)}
          </select>
          {floorOn && <p className="floor-filter-note" role="status">
            {!currentFloorVac ? "층별 공실을 불러오는 중…"
              : !currentFloorVac.byPnu ? "이 상권은 층별 공실 자료가 없어 층으로 거르지 않았습니다."
              : `${FLOOR_FILTERS.find((f) => f.key === floorFilter)!.label}에 빈 층(확정 · 추정)이 있는 건물만 보입니다 · 같은 지번의 건물은 함께 보입니다.`}
          </p>}
          {startupOn && <p className="startup-filter-note" role="status">
            {!currentStartup ? "창업 가능 등급 · 건물주 등록을 확인하는 중…"
              : !currentStartup.data ? "이 상권은 층 단위 자료가 없어 창업 가능 등급으로 거르지 않았습니다."
              : startupFilter === "owner" && currentStartup.data.owner_status !== "ready" ? `건물주 등록을 아직 확인할 수 없어 거르지 않았습니다 — ${currentStartup.data.owner_note}`
              : startupFilter === "owner" ? "건물주가 직접 올린 확인 매물(게시 중)이 있는 층의 건물만 보입니다 · 같은 지번의 건물은 함께 보입니다."
              : "창업 여력 있음 · 가능 층이 있는 건물만 보입니다(허가 판정 아님) · 같은 지번의 건물은 함께 보입니다."}
          </p>}
        </div>
  </>;
  /** 보는 업종 — 목록과 3단계가 같은 값을 쓴다 */
  const tradeSelect = industries?.length ? <label className="b-trade">업종
            <select value={trade ?? ""} onChange={(e) => setPickedTrade(e.target.value || null)}>
              {!trade && <option value="">고르기</option>}
              {industries.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
            </select></label> : null;
  const canAskSpot = showsDistrictTypes() && flow.goal === "start" && !!flow.industryKey;
  const ko = (n: number) => n.toLocaleString("ko-KR");
  const narrowed = !!(q || workspace.status !== "all" || savedOnly || floorFilter !== "all" || startupFilter !== "all" || useStatus);
  const ofAll = clipped ? ` / ${narrowed ? "조건에 맞는" : "상권 전체"} ${ko(filtered.length)}동` : "";   // 동 수는 지도에 그린 상가 건물이다(Platform 의 「공실률 계산에 쓴 땅」과 다른 수)
  const buildingItems = <>
        {(spotAsked || canAskSpot || tradeSelect) && <div className="b-ask">
          {(spotAsked || canAskSpot) && <p>찾는 자리 <b>{spotAsked ? spotText(flow.spot) : "아직 안 정함"}</b>
            {canAskSpot && <>{" "}<button type="button" className="b-floor-clear" aria-label={spotAsked ? "찾는 자리 바꾸기" : "찾는 자리 정하기"} onClick={() => go("/spot")}>{spotAsked ? "바꾸기" : "정하기"}</button></>}</p>}
          {tradeSelect}
        </div>}
        {/* 건수를 **먼저 수로** 말한다 — 네모가 "이 조건의 매물 N건"을 먼저 답하는 것과
            같은 자리다(design/references/INDEX.md §1-4). 뷰포트가 목록을 실제로 줄이고
            있을 때만 분모를 같이 보인다. 2026-12-26 부터 앞 수는 목록의 줄 수가 아니라 내 조건과 맞는(없으면 빈 층이 있는) 건물 수다. */}
        <div className="b-listhead">
          <p className="sp-count" aria-live="polite">{!listReady ? currentInventory && spotAsked && "찾는 자리와 맞는 빈 층을 찾는 중…"
            : topFloor.size > 0 ? <>
              {fitting.length > 0 ? <><strong className="num">{ko(fitting.length)}동</strong>에 {spotOn ? "내 조건과 맞는 빈 층이" : "빈 층이"} 있어요</>
                : <>{spotOn ? "내 조건과 모두 맞는 빈 층은" : "빈 층이 나온 건물은"} {clipped ? "이 화면에" : "여기에"} 없어요</>}
              {" "}<span className="sp-count-of">상가 건물 {ko(listed.length)}동{ofAll}{spotOn && !useStatus && ", 맞는 건물부터"}</span>
            </> : <>
              <strong className="num">{ko(listed.length)}</strong>동{ofAll && <span className="sp-count-of">{ofAll}</span>}
              {" "}{spotOn && rentMissingFor === districtId && <span className="sp-count-of">이 상권은 층별 임대료가 없어 찾는 자리와 견주지 못했습니다</span>}
            </>}
          </p>
          <div className="b-toggles">
            <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly((value) => !value)}>저장한 후보 {candidates.length}</button>
            {/* 뷰포트 동기화 스위치(R2). 켜 두는 것이 기본이다 — 화면 밖 매물은 사용자에게
                존재하지 않으므로, 지도를 옮겼는데 목록이 그대로면 둘 다 못 믿게 된다.
                끌 수는 있어야 한다: 거점 전체 건수를 세야 할 때가 있다. */}
            <button type="button" aria-pressed={viewportOnly} onClick={() => setViewportOnly((v) => !v)}
              title="지도를 움직이면 목록이 화면에 보이는 범위로 좁혀집니다">
              {viewportOnly ? "지도 범위만" : "거점 전체"}
            </button>
            {narrowed && <button type="button" onClick={() => {
              setWorkspace((w) => ({ ...w, query: "", status: "all" })); setSavedOnly(false); setFloorFilter("all"); setStartupFilter("all"); setUseFilter(null);
            }}>조건 초기화</button>}
          </div>
        </div>
        {/* 업종의 답으로 거르기 — 세는 것은 위 건수와 같은 건물이다. 목록과 답을 받는 동안에도 자리를 잡아 둔다 */}
        {trade && uses.status !== "error" && (!listReady || topFloor.size > 0) && <div className="b-uses" role="group" aria-label={`${tradeName} 용도로 거르기`}>
          {listReady && <button type="button" className="chip-btn" aria-pressed={!useStatus} onClick={() => setUseFilter(null)}>전체 {ko(fitting.length)}</button>}
          {listReady && usesData && USE_ORDER.map((s) => ({ s, n: fitting.filter((b) => statusOf(b) === s).length })).filter(({ s, n }) => n > 0 || s === useStatus)
            .map(({ s, n }) => <button key={s} type="button" className="chip-btn" aria-pressed={useStatus === s} onClick={() => setUseFilter({ of: `${districtId}:${trade}`, status: s })}>
              {USE_CHECK_SHORT[s]} {ko(n)}</button>)}
        </div>}
        {/* 다른 트랙에서 넘겨받은 건물이 이 상권 목록에 없을 때(화면설계서 2판 인계 표 — Platform → Page).
            조용히 아무것도 안 열면 버튼이 고장 난 것처럼 읽힌다. 목록은 그대로 두고 사실만 적는다. */}
        {workspace.selectedId && currentInventory && src === "api" && !selected && (
          <p className="handoff-miss" role="status">
            선택한 건물을 이 상권 건물 목록에서 찾지 못했습니다.
            <button type="button" onClick={() => setWorkspace((w) => ({ ...w, selectedId: null }))}>닫기</button>
          </p>
        )}
        {(!listReady || (currentRent && listed.length > 0)) && <div className="b-listnote">
          {listReady && needOn && topFloor.size > 0 && <button type="button" className="chip-btn" aria-expanded={costOpen} aria-controls="page-costs"
            onClick={() => setCostOpen((v) => !v)}>{costOpen ? "계산 칸 접기" : "하루 판매량도 보기"}</button>}
          <p>월세는 호가가 아닌 추정이에요</p>
        </div>}
        {costOpen && needOn && <section id="page-costs" className="b-costs" aria-label="하루 필요 판매량">
          <p>내 숫자를 넣으면 층마다 하루 필요 판매량이 붙어요</p>
          <CostFields />
        </section>}
        <div className="sp-list" aria-label="건물 목록" aria-busy={!listReady}>
          {/* 로딩 중에는 **최종 레이아웃의 회색 골격**을 세운다(R5). 그전에는 빈 패널이라
              "불러오는 중"과 "이 거점엔 건물이 없다"가 화면에서 구분되지 않았다
              → design/references/INDEX.md §2-5(Linear·Stripe). */}
          {!listReady && Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="building-card b-skeleton" style={rowHeight(4 + Number(spotAsked) + Number(!!trade))} aria-hidden>
              <span className="skeleton sk-floors" />
              <span className="sk-lines">
                <span className="skeleton sk-line sk-line-name" />
                <span className="skeleton sk-line" />
              </span>
              <span className="skeleton sk-vac" />
            </div>
          ))}
          {listReady && listed.length === 0 && <div className="building-empty">
            {/* 세 가지 빈 상태를 섞지 않는다: 자료가 없다 / 조건이 안 맞는다 /
                **조건엔 맞는데 지금 화면 밖이다.** 셋째를 둘째로 적으면 사용자가
                멀쩡한 필터를 지우게 된다. */}
            <strong>
              {buildings.length === 0 ? "제공된 건물이 없습니다"
                : filtered.length > 0 ? "이 화면 범위에는 없습니다"
                : "조건에 맞는 건물이 없습니다"}
            </strong>
            <p>
              {buildings.length === 0 ? "다른 상권을 선택해 주세요."
                : filtered.length > 0 ? `조건에 맞는 ${filtered.length.toLocaleString("ko-KR")}동이 화면 밖에 있습니다. 지도를 줄이거나 「거점 전체」로 바꿔 보세요.`
                : "검색어·공실 상태·층별 조건을 바꾸거나 저장한 후보 조건을 해제해 주세요."}
            </p>
          </div>}
          {listReady && listed.map((b) => {
            const rows = rentByBuilding.get(b.id) ?? NO_RENT, saved = savedIds.includes(b.id), look = lookOf(b);
            const top = topFloor.get(b.id), spot = top && spotFloors.get(top.id), answer = top && answers.get(top.id), others = rows.filter((x) => x !== top);
            const useLine = !!top && (!!answer || (!!trade && uses.status === "loading"));
            const need = needOn && top ? needFor(costs, top.monthly_rent) : null;
            const units = floorOn ? currentFloorVac?.byPnu?.get(pnuOf(b.id)) : undefined;
            const open = look === "confirmed" || look === "probable" || look === "empty";
            const meta = [shortRoad(b.roadAddr), b.industry?.trim() || "업종 미상", b.floors ? `지상 ${b.floors}층` : null].filter(Boolean).join(", ");
            return (
            <div key={b.id} className={"building-card" + (hoveredId === b.id ? " is-hot" : "")} style={rowHeight(3 + Number(!!spot) + Number(useLine) + Number(!!need) + Number(!!top && others.length > 0))}>
            <button
              className={"b-item" + (selected?.id === b.id ? " active" : "")}
              aria-pressed={selected?.id === b.id}
              /* 임대시세를 보다가 건물을 누르면 레이어를 유지한다 — 금액을 보려고 누른 것이다. */
              onClick={() => { if (layer !== "vacancy" && layer !== "rent") setLayer("vacancy"); focus(b); }}
              /* 목록 → 지도 방향(R1). 포커스도 같이 받는다 — 마우스가 없는 사용자에게도
                 Tab 이동만으로 지도의 해당 도형이 뜬다. */
              onMouseEnter={() => { setHoveredId(b.id); setPointedId(b.id); }}
              onMouseLeave={() => { setHoveredId((h) => (h === b.id ? null : h)); setPointedId((p) => (p === b.id ? null : p)); }}
              onFocus={() => { setHoveredId(b.id); setPointedId(b.id); }}
              onBlur={() => { setHoveredId((h) => (h === b.id ? null : h)); setPointedId((p) => (p === b.id ? null : p)); }}
            >
              <MiniFloors code={floorCode(floorStates(b, rows))} below={floorCode(rows.filter((x) => x.floor < 0).map((x) => x.certainty))}
                some={open && !rows.length ? (look === "confirmed" ? "v" : "p") : ""} />
              <span className="b-text">
                <span className="b-name">{b.name}</span>{" "}
                <span className="b-meta" title={`수용 ${b.capacity}호, 영업 ${b.active}호`}>{meta}</span>{" "}
                {top ? <>
                  <span className="b-top">{top.floor_label}{top.certainty === "probable" && " (추정)"}, {ko(top.area_py)}평</span>{" "}
                  {spot && <span className="b-line"><UseMark status={verdictOf(spotChecks(flow.spot, spot)) === "all" ? "ledger_ok" : "missing_inputs"} />{verdictText(flow.spot, spot)}</span>}{" "}
                  {useLine && <span className="b-line">{answer ? <><UseMark status={answer.status} /><span>{tradeName} 용도 <b>{answerText(answer)}</b></span></> : `${tradeName} 용도 확인 중…`}</span>}{" "}
                  {need && <span className="b-line"><i className="um is-need" aria-hidden="true">₩</i><span>본전까지 <b>하루 {ko(need.dailySales)}건</b> 팔아야 해요</span></span>}{" "}
                  {others.length > 0 && <span className="b-others">다른 빈 층: {others.slice(0, 3).map((x) => `${x.floor_label} ${ko(x.monthly_rent)}만원${x.certainty === "probable" ? " (추정)" : ""}`).join(", ")}
                    {others.length > 3 && ` 외 ${others.length - 3}곳`}</span>}
                </> : <span className="b-state" data-open={open || undefined}><b>{displayOf(b).label}</b>{" "}
                  {/* 금액이 붙은 빈 층이 없는 건물 — 층 조건을 걸었으면 그 근거(지번의 층 매물)를 적는다 */}
                  {!!units?.length && <span className="b-floors">빈 층 {units.map((u, i) => (
                    <span key={u.id}>{i > 0 && " · "}{FLOOR_FILTERS.find((f) => f.key === floorFilter)!.test(u.floor) ? <b>{u.floor_label}</b> : u.floor_label}{u.certainty === "probable" && <i> 추정</i>}</span>
                  ))}</span>}
                </span>}
                {/* 내 업종 점수는 건물 상세를 열 때 받는다(첫 렌더 fetch 불변). */}
                {selected?.id === b.id && rec && rec.model !== "gnn-stub" && myIndustry?.model_label && !myIndustry.fit_unavailable_reason && (() => {
                  const mine = rec.recommendations.find((r) => r.industry === myIndustry.model_label);
                  return <span className="b-mine">{topic(myIndustry.input)} {mine ? <b className="num">{Math.round(mine.score * 100)}%</b> : "추천 3위 밖"} · 성공 확률 아님</span>;
                })()}
              </span>
              {top && <span className="b-rent"><span className="num">{ko(top.monthly_rent)}<small>만원</small></span>{" "}<small>{top.floor_label} 월세 추정</small></span>}
            </button>
            <button className="save-candidate" type="button" aria-label={`${b.name} 후보 ${saved ? "해제" : "저장"}`} title={saved ? "저장한 후보" : "후보로 저장"}
              aria-pressed={saved} disabled={src !== "api" || (!saved && candidates.length >= 3)}
              onClick={() => toggleSaved(b.id)}><Heart /></button>
            {src === "api" && <button type="button" className="b-open3d" aria-label={`${b.name} 3D 트윈으로 보기`} title="3D 트윈으로 보기"
              onClick={() => { focus(b); setTwin3dOpen(true); }}>3D</button>}
            </div>
            );
          })}
        </div>

  </>;
  // 건물 상세 조각 — 종전 한 덩어리(단독 렌더)와 한 페이지씩(지도 무대 위 패널 · 2026-11-30 화면설계서 6판 6-2)이 같이 쓴다
  const detailHead = selected ? <>
            <button className="building-back" type="button" onClick={() => setWorkspace((w) => ({ ...w, selectedId: null }))}>← 건물 목록</button>
            <div className="b-name">{selected.name}</div>
            {selected.roadAddr && <div className="b-road">{selected.roadAddr}</div>}
  </> : null;
  const detailFacts = selected ? <>
            <div className="row"><span>상태</span><span title={displayOf(selected).rule}>{displayOf(selected).label}</span></div>
            <div className="row"><span>상가 수용 / 영업</span><span>{selected.capacity}호 / {selected.active}호</span></div>
            <div className="row"><span>건물 대표 업종</span><span>{selected.industry || "미상"}</span></div>
  </> : null;
  const detailAccess = selected ? <>
            {src === "api" && <SelectedTravel key={selected.id} target={selected.center} name={selected.name} />}
            {src === "api" && <TransitAccessPanel key={`${districtId}:${selected.id}:${selected.center.lat}:${selected.center.lng}`}
              destination={selected.center} destinationName={selected.name} />}
            {/* 주변 업종 지도 — 2026-11-29 사용자 지시로 Plan 에서 옮겨 왔다(찾아오는 길은 위 패널이 이미 있다) */}
            {src === "api" && <NearbyCompetitionPanel key={`${districtId}:${selected.id}:nearby`} districtId={districtId}
              lat={selected.center.lat} lng={selected.center.lng} industry={myIndustry?.input ?? ""} />}

  </> : null;
  const detailFloors = selected ? <>
            {/* 이 건물의 빈 층이 **각각 월 얼마인가** — 임대시세 레이어의 답이 건물 단위로 내려온 자리.
                층이 없으면(빈 층 없음 · R-ONE 미제공) 그 사실을 적는다 — 0 원처럼 비워 두지 않는다. */}
              <div className="b-rentbox">
                <div className="b-rec-h">빈 층 임대료<span className="b-rent-badge">추정</span></div>
                {(selected.floors || selectedRent.length > 0) && <FloorTable name={selected.name} building={selected} listings={selectedRent}
                  chosenId={chosenFloor?.id ?? null} looked={floorPick?.buildingId === selected.id ? floorPick.lv : null} disabled={src !== "api"}
                  isSaved={(x) => candidates.some((c) => c.id === candidateId(districtId, selected.id, x.id))} saveFull={candidates.length >= 3}
                  fit={spotOn && spotReady ? (x) => (spotFloors.has(x.id) ? verdictShort(spotChecks(flow.spot, spotFloors.get(x.id)!)) : null) : undefined}
                  note={(x) => { const text = visitText(visits.floors?.[x.floor]); return text && `방문자 확인: ${text}`; }}
                  onChoose={(x) => setFloorPick({ buildingId: selected.id, lv: floorOrder(x.floor_label) })} onSave={(x) => toggleSaved(selected.id, x)} />}
                {selectedRent.length === 0 && <div className="b-rec-note">{currentRent ? "이 건물에는 금액을 붙일 빈 층 매물이 없다."
                  : rentMissingFor === districtId ? "이 상권은 임대료 자료가 없다." : "빈 층 임대료를 불러오는 중…"}</div>}
                {selectedRent.length > 0 && (
                  <div className="b-floor-pick" role="status">
                    {chosenFloor
                      ? <>「이 자리로 입점 희망서 쓰기」는 <b>{chosenFloor.floor_label}</b>(월 {chosenFloor.monthly_rent.toLocaleString("ko-KR")}만원 · {chosenFloor.area_py.toLocaleString("ko-KR")}평)로 이어갑니다.
                        {" "}<button type="button" className="b-floor-clear" onClick={() => setFloorPick(null)}>층 선택 해제</button></>
                      : "빈 층을 고르면 「이 자리로 입점 희망서 쓰기」가 그 층으로 이어갑니다. 고르지 않으면 건물 기준입니다."}
                    {chosenFloor && spotFloors.has(chosenFloor.id) && <> 찾는 자리와 견주면: {verdictText(flow.spot, spotFloors.get(chosenFloor.id)!)}.</>}
                  </div>
                )}
                {chosenFloor && <>
                  <button type="button" className="b-twin" onClick={() => openSpace(chosenFloor.id)}>{chosenFloor.floor_label} 자리 상세 보기</button>
                  <div className="b-rec-note">
                    내 업종이 들어갈 수 있는지, 같은 업종 폐업 이력, 찾는 자리와의 비교를 봅니다.
                    {losesAnswers(flow, districtId) && " 다른 상권에서 고른 자리와 적어 둔 금액은 비워집니다."}
                  </div>
                </>}
                {currentRent && selectedRent.length > 0 && <div className="b-rec-note">
                  실제 호가와 다를 수 있습니다. {currentRent.excludes.join("·")} 제외 · 한 층에 호실이 여럿이면 층 전체 금액입니다.
                </div>}
              </div>
              {/* 지금 영업 중인 업종과 문 닫은 기록을 나눠 적는다(2026-12-26 · 그전에는 앞의 것을 「직전」이라고 적은 화면이 있었다) */}
              <h3 className="uf-h">이 건물에서 영업 중인 업종</h3>
              <p className="b-operating">{selected.active ? <>{selected.industry?.trim() || "업종 미상"}{" "}
                <span>{selected.unknownN ? `(층을 모르는 가게 ${selected.unknownN}곳이 있어요. 추정 빈 층에서 영업 중일 수도 있어요)` : "(건물에서 가장 많은 업종이에요)"}</span></>
                : "영업 중인 가게 기록이 없어요."}</p>
              {src === "api" && <LotClosures key={selected.id} buildingId={selected.id} />}
              {chosenFloor && visits.floors && <VisitCheck key={chosenFloor.id} id={chosenFloor.id} districtId={districtId} buildingId={selected.id} floor={chosenFloor.floor} onSaved={visits.put} />}

  </> : null;
  const detailFit = selected ? <>
            {/* 첫 답은 내 업종이다(2026-12-26) — 자리 상세와 같은 두 카드, 목록과 같은 답 */}
            {src === "api" && <UseFitPanel districtId={districtId} buildingId={selected.id} listings={selectedRent} atId={seenFloor?.id ?? null}
              onFloor={(lv) => setFloorPick({ buildingId: selected.id, lv })} trade={trade}
              what={tradeName && tradeItem && flow.target.itemLabel ? `${tradeName}(${flow.target.itemLabel})` : tradeName} item={tradeItem} useM2={useM2}
              tradeSelect={tradeSelect} onTrade={setPickedTrade} />}
            {/* 빈 층마다 건물주 등록 · 창업 가능 등급(접어 둔다 · 2026-11-25) — 열 때마다 서버가 건물주 등록을 다시 읽는다 */}
            {src === "api" && <StartupFitPanel key={`${districtId}:${selected.id}`} districtId={districtId} buildingId={selected.id} />}

            {/* GNN 업종 추천 — 스텁(Gold 미적재)·빈 추천은 그리지 않는다.
                합성값을 실측처럼 보이게 하지 않는 vacancy_source 규칙과 같은 원칙이다. */}
            {rec && rec.model !== "gnn-stub" && rec.recommendations.length > 0 && (
              <div className="b-rec">
                <div className="b-rec-h">
                  이 자리 업종 추천<span className="b-rec-badge">AI 추천</span>
                </div>
                {rec.recommendations.map((r) => {
                  const mine = !!myIndustry?.model_label && r.industry === myIndustry.model_label;
                  return (
                    <div className={"row" + (mine ? " is-mine" : "")} key={r.industry}>
                      <span>{r.industry}{mine && <em className="b-rec-mine">내 업종</em>}</span>
                      <span>{Math.round(r.score * 100)}%</span>
                    </div>
                  );
                })}
                {myIndustry?.model_label && !myIndustry.fit_unavailable_reason && !rec.recommendations.some((r) => r.industry === myIndustry.model_label) && (
                  <div className="b-rec-note">{topic(myIndustry.input)} 이 자리 추천 3위 밖</div>
                )}
                <div className="b-rec-note">
                  {rec.scope === "node"
                    ? `가장 가까운 점포 자리 기준 · ${Math.round(rec.matched_distance_m ?? 0)}m`
                    : "이 자리의 정보가 부족해 상권 전체 기준으로 추천합니다"}
                  {" · "}추천 점수는 성공 확률이 아닙니다.
                </div>
              </div>
            )}

  </> : null;
  const detailLook = selected ? <>
            {src === "api" && <button className="b-twin b-twin-3d" onClick={() => setTwin3dOpen(true)}>공실에 관한 정보 보기</button>}
            {/* 「층·호실 상세 · 개략 배치도 · 점포 이력 열기」는 지웠다(2026-11-09 사용자 요청) — 같은 층·호실 · 개략 배치도 · 점포 이력은
                위 「공실에 관한 정보 보기」가 여는 3D 대화상자(BuildingTwinDialog)에 그대로 있다.
                단추 이름 둘은 2026-12-24 사용자 요청으로 바꿨다(종전 「3D 트윈으로 보기」 · 「거리뷰 · 층별 보기」) — 여는 곳은 그대로다 */}
            {src === "api" && <a className="b-twin" href={kakaoRoadviewUrl(selected.center)} target="_blank" rel="noopener noreferrer">거리뷰 · 주변 교통정보 보기<span className="sr-only">(새 창)</span></a>}
            <button className="b-twin" onClick={() => setTwinOpen(true)}>층별 공실 · 공실 이력 보기</button>
            <button className="save-candidate detail-save" type="button" aria-pressed={savedIds.includes(selected.id)}
              disabled={src !== "api" || (!savedIds.includes(selected.id) && candidates.length >= 3)}
              onClick={() => toggleSaved(selected.id)}>{savedIds.includes(selected.id) ? "✓ 후보 저장됨" : "+ 이 건물 후보 저장"}</button>
  </> : null;
  const detailReview = selected ? <>
            {onReview && <button className="building-review" disabled={src !== "api"} onClick={() => review(selected)}>
              {chosenFloor ? `${chosenFloor.floor_label}로 입점 검토 →` : "이 건물로 입점 검토 →"}</button>}
            {src !== "api" && <p className="building-hint">샘플 자료는 후보 저장과 입점 검토에 사용할 수 없습니다.</p>}
  </> : null;
  const detail = selected ? (
          <div className="b-detail" ref={detailRef}>
            {detailHead}{detailFacts}{detailAccess}{detailFloors}{detailFit}{detailLook}{detailReview}
          </div>
  ) : null;
  const tray = (
        <div className="candidate-tray">
          {candidateState.error && <p role="alert">{candidateState.error}</p>}
          <div><strong>저장한 후보 {candidates.length}/3</strong><span>현재 상권 · 이 브라우저에 저장</span></div>
          <button type="button" disabled={candidates.length === 0} onClick={() => setCompareOpen(true)}>후보 비교</button>
        </div>
  );
  const buildingList = <>{buildingFilters}{buildingItems}</>;
  const footer = <>
        {onPreviousStep && <ExploreStepFooter onPrevious={onPreviousStep}
          onNext={() => { if (selected) review(selected); }}
          nextLabel={chosenFloor ? `이 자리로 입점 희망서 쓰기 · ${chosenFloor.floor_label}` : "이 자리로 입점 희망서 쓰기"}
          disabled={!selected || src !== "api" || !currentInventory} />}
  </>;

  // 지도 위 아래쪽 — 시간 막대(유동인구 레이어만) · 범례. 칸 배치에서는 한 묶음에 쌓고 단독 렌더는 예전 자리(아래 return)
  const timeBar = layer === "footfall" ? (
        <div className="overlay time-bar">
          <span className="t">{String(hour).padStart(2, "0")}:00</span>
          <input type="range" min={0} max={23} value={hour} aria-label="유동인구 시각" onChange={(e) => setHour(+e.target.value)} />
          <span className="daytype" role="group" aria-label="평일 주말">
            <button type="button" aria-pressed={daytype === "weekday"} onClick={() => setDaytype("weekday")}>평일</button>
            <button type="button" aria-pressed={daytype === "weekend"} onClick={() => setDaytype("weekend")}>주말</button>
          </span>
        </div>
  ) : null;
  /* 범례 */
  const legend = (
      <div className="overlay legend">
        {/* 범례는 **지금 화면에 그려진 것만** 말한다. 점 모드에서 만실·부분공실 칩을
            띄우면 "그 색도 어딘가 있다"는 거짓말이 된다(줌을 당겨야 나온다). */}
        {layer === "vacancy" && hasClass && (pinMode || onPlan ? (["confirmed", "probable"] as VacClass[]) : VAC_CLASS_KEYS).map((k) => (
          <span key={k} className="chip" title={`${VAC_CLASS[k].label} — ${VAC_CLASS[k].rule}`}>
            <span className={"sw" + (pinMode ? " dot" : "")} data-vac={k} />
            {VAC_CLASS[k].label}
            <span className="sr-only"> — {VAC_CLASS[k].rule}</span>
          </span>
        ))}
        {layer === "vacancy" && !hasClass && (pinMode ? ["empty"] : (Object.keys(STATUS) as VacStatus[])).map((k) => (
          <span key={k} className="chip" title={`${STATUS[k as VacStatus].label} — ${STATUS[k as VacStatus].rule}`}>
            <span className={"sw" + (pinMode ? " dot" : "")} data-vac={k} />
            {STATUS[k as VacStatus].label}
            <span className="sr-only"> — {STATUS[k as VacStatus].rule}</span>
          </span>
        ))}
        {layer === "vacancy" && pinMode && (
          <span className="note">{hasClass ? <>현장 미확인<span className="note-more"> · 빈 층이 나온 건물만 표시 · 확대하면 건물별 상태</span></> : "공실의심만 표시 · 확대하면 건물별 상태"}</span>
        )}
        {layer === "vacancy" && hasClass && onPlan && <span className="note">현장 미확인<span className="note-more"> · 흰 건물은 빈 층이 안 나왔거나 자료가 없는 상가</span></span>}
        {layer === "footfall" && (
          <span className="note">
            {footHm
              ? <>
                  <span className="note-more">유동인구 · {footHm.time_source === "trdar_band"
                    ? footHm.band_label
                    : `${String(footHm.hour).padStart(2, "0")}시 (${footHm.daytype === "weekend" ? "주말" : "평일"})`}
                  {" · "}</span>
                  {footHm.resolution === "jipgyegu"
                    ? `집계구 ${footHm.oa_count ?? 0}곳`
                    : `상권 ${footHm.trdar_count}곳`}{" "}
                  {/* 공간 눈금 — 어느 구획의 집계인지 밝힌다. 둘 다 격자 실측은 아니다. 휴대폰에서는 앞의 「집계구 N곳」이 그 말을 한다 */}
                  <span className="note-more"><span style={TRDAR_BADGE}>
                    {footHm.resolution === "jipgyegu" ? "집계구 단위" : "상권 단위"}
                  </span>{" "}</span>
                </>
              : "유동인구 · 불러오는 중"}
          </span>
        )}
        {layer === "rent" && (
          <span className="note">
            {currentRent
              ? <>
                  칩 = 빈 층 월 임대료(추정) · 1층 평당 <b className="num">{currentRent.base_rent_per_pyeong.toLocaleString("ko-KR")}만원</b>
                  {" · "}{pinMode ? "묶음 — 누르면 건물별" : spotOn ? "건물별 찾는 자리와 맞는 층" : "건물별 가장 싼 빈 층"} · 점선 = 추정 공실{" "}
                  <span className="src-badge-real">
                    {currentRent.rent_source === "rone-shared" ? "인접 상권 기준 · " : ""}추정 {quarterText(currentRent.quarter)}
                  </span>
                </>
              : rentMissingFor === districtId ? "임대시세 · 이 상권의 임대료 정보가 없습니다" : "임대시세 · 불러오는 중"}
          </span>
        )}
        {layer === "footfall" && footHm && <HeatKey colors={FOOTFALL_COLORS} min={footHm.min} max={footHm.max} unit="명" />}
        {layer === "density" && densHm && <HeatKey colors={DENSITY_COLORS} min={densHm.min} max={densHm.max} />}
        {layer === "density" && (
          <span className="note">
            {densHm
              ? <>
                  {densHm.label} · {densHm.unit} · {densHm.resolution === "jipgyegu"
                    ? `집계구 ${densHm.oa_count ?? 0}곳`
                    : `상권 ${densHm.trdar_count}곳`}{" "}
                  <span style={TRDAR_BADGE}>
                    {densHm.resolution === "jipgyegu" ? "집계구 단위" : "상권 단위"}
                  </span>
                </>
              : "밀도 · 불러오는 중"}
          </span>
        )}
      </div>
  );

  const reviewReady = src === "api" && !!currentInventory && !!selected;
  const contract = useOverlay();      // 계약하기 전에 확인할 것(2026-12-27)
  const seenAnswer = seenFloor && answers.get(seenFloor.id), seenSpot = seenFloor && spotFloors.get(seenFloor.id);
  const pageSteps: StepDef[] = [
    // 조건(상권 · 검색 · 공실 상태 · 층)과 목록은 **한 단계**다 — 조건을 바꾸면 목록 · 지도가 바로 따라가므로 갈라 두면 조건을 만질 때마다 돌아와야 한다(설계서 6판 G1 · G2 를 합침)
    { id: "list", body: "list", title: "어느 건물을 볼까요?", hint: "목록이나 지도의 점을 눌러 건물을 골라요.",
      ready: !!selected, reason: "건물을 골라 주세요", cta: "이 건물 보기",
      secondary: onPreviousStep ? { label: "← 상권(Platform)으로", onClick: onPreviousStep } : undefined },
    { id: "floors", body: "floors", title: "이 건물의 어느 층이 비었어요?", hint: "빈 층 임대료는 호가가 아닌 추정이에요. 층을 고르면 그 층으로 이어져요." },
    { id: "fit", body: "fit", title: "이 층에 내 업종이 들어갈 수 있어요?", hint: "허가 판정이 아니에요. 건축물 용도와 행위제한으로 본 거예요." },
    { id: "access", body: "access", title: "어떻게 오고, 주변엔 뭐가 있어요?", hint: "지하철 · 버스 도보 시간과 주변 같은 업종이에요. 「조회」를 눌러야 점포를 찾아요." },
    { id: "look", body: "look", title: "눈으로 확인해 볼까요?", hint: "공실 정보 · 거리뷰 · 층별 공실 이력을 열어 볼 수 있어요.", optional: true },
    { id: "compare", body: "compare", title: "후보를 나란히 볼까요?", hint: "저장한 후보를 최대 3곳까지 나란히 비교해요.", optional: true },
    { id: "done", body: "done", title: "이 자리로 정할까요?", cta: "이 자리로 입점 희망서 쓰기", ready: reviewReady,
      reason: src !== "api" ? "샘플 자료는 입점 희망서로 이어갈 수 없어요" : "건물을 먼저 골라 주세요",
      hint: selected ? `${selected.name}${chosenFloor ? ` · ${chosenFloor.floor_label}` : ""}` : undefined },
  ];
  // 건물을 고른 채로 건너오면(Platform 의 지도 · 3D 에서 누름, 주소로 열기) 목록을 받는 동안에는 고르라고 하지 않는다(2026-12-25)
  const needBuilding = <p className="page-step-empty" role="note">{!currentInventory && workspace.selectedId ? "고른 건물을 불러오는 중이에요."
    : "먼저 건물을 골라 주세요. 목록이나 지도의 점을 누르면 이어서 볼 수 있어요."}</p>;
  const asDetail = (node: ReactNode) => (selected ? <div className="b-detail">{node}</div> : needBuilding);
  const pageBodies = {
    list: <><div className="b-find">{districtTools}</div>{buildingFilters}{buildingItems}{tray}{layerPanels}
      <p className="page-step-tip">마음에 들면 ♡ 로 후보에 저장해요(상권마다 3곳까지). 공실 · 임대시세 · 유동인구 · 인구밀도는 지도 위에서 바꿔요.</p></>,
    floors: asDetail(<>{detailHead}
      {src === "api" && <button type="button" className="b-head3d" onClick={() => setTwin3dOpen(true)}>3D 트윈으로 보기</button>}
      {detailFloors}{detailFacts}</>),
    fit: asDetail(detailFit),
    access: asDetail(detailAccess),
    look: asDetail(detailLook),
    compare: <>{tray}{candidates.length < 2 && <p className="page-step-empty" role="note">후보를 2곳 이상 저장하면 나란히 비교할 수 있어요.</p>}</>,
    done: <div className="page-step-done">
      {selected ? <>
        <h3 className="uf-h">고른 자리</h3>
        <dl className="b-seat">
          <div><dt>자리</dt><dd>{selected.name}{seenFloor && ` ${seenFloor.floor_label}, ${ko(seenFloor.area_py)}평${seenFloor.certainty === "probable" ? " (추정 빈 층)" : ""}`}</dd></div>
          {seenFloor && <div><dt>월세 추정</dt><dd>{ko(seenFloor.monthly_rent)}만원</dd></div>}
          {seenAnswer && <div><dt>{tradeName} 용도</dt><dd>{answerText(seenAnswer)}</dd></div>}
          {spotOn && seenSpot && <div><dt>내 조건</dt><dd>{verdictText(flow.spot, seenSpot)}</dd></div>}
        </dl>
        {!chosenFloor && <p className="b-rec-note">{seenFloor
          ? <>층을 고르지 않아 {seenFloor.floor_label} 값을 보여 드려요. 희망서에는 건물만 적혀요. <button type="button" className="b-floor-clear"
              onClick={() => setFloorPick({ buildingId: selected.id, lv: floorOrder(seenFloor.floor_label) })}>{seenFloor.floor_label}로 정하기</button></>
          : "금액을 붙일 빈 층이 없는 건물이라 희망서에는 건물만 적혀요."}</p>}
        {needOn && seenFloor && <>
          <h3 className="uf-h">이 월세면 하루 몇 건을 팔아야 하나</h3>
          <RequiredSales key={seenFloor.id} rentMan={seenFloor.monthly_rent} rentIsShared={currentRent?.rent_source === "rone-shared"}
            others={selectedRent.filter((x) => x !== seenFloor).map((x) => ({ label: x.floor_label, rentMan: x.monthly_rent }))} />
        </>}
        <h3 className="uf-h">계약하기 전에</h3>
        <p className="b-contract">서류, 건물주에게 물어볼 것, 보증금 보호 범위를 한 장에서 확인해요.
          <button type="button" className="chip-btn" onClick={() => { countStep("contract-open"); contract.show(); }}>계약 전 확인 열기</button></p>
      </> : needBuilding}
      {src !== "api" && <p className="building-hint">샘플 자료는 후보 저장과 입점 희망서에 사용할 수 없습니다.</p>}
    </div>,
  };

  return (
    <div className={"mapshell" + (inSlots ? " is-slotted" : "")}>
      {/* 지도 캔버스와 인증 실패 안내는 MapHost 가 그린다 — 여기는 오버레이만. */}

      {/* 상단: 거점 선택 + 검색 + 레이어 토글. 칸 배치에서는 상권 선택·검색이 왼쪽 목록 칸 머리로 가고 지도 위에는 레이어만 남는다 */}
      <div className="overlay overlay-top">
        {!inSlots && districtTools}
        {layerSeg}
      </div>

      {/* 고른 건물 둘레로 ↔ 상권 전체로(2026-12-26). 3D 를 보는 동안에는 무대가 제 단추를 갖는다 */}
      {near && ready && !onShowMap && <div className="overlay map-near" role="group" aria-label="지도에서 볼 곳">
        <button type="button" onClick={() => comeNear(near, true)}>고른 건물로</button>
        <button type="button" onClick={() => moveTo(center.lat, center.lng, DEFAULT_ZOOM, true)}>전체 보기</button>
      </div>}

      {/* 접었을 때만 뜨는 펴기 버튼 — 접힌 패널이 어디로 갔는지 화면에 남긴다. */}
      {!panelOpen && (
        <button className="overlay panel-reopen" onClick={() => { setPanelOpen(true); setLayoutCollapsed?.(false); }}
          aria-expanded={false} aria-controls="page-side-panel">
          ☰ 건물 목록
        </button>
      )}

      {inSlots ? <>
        {/* 칸 배치(2026-11-08) — 2026-12-24 부터 칸은 왼쪽 패널 하나다: 질문 띠(상권 · 동 수 · 질문) / 본문 / 아래 단추.
            세 단계 설명(stepHeader)은 본문 맨 끝이다. 접기(‹ · Esc)는 패널을 걷고 무대를 넓힌다(MapHost is-collapsed). */}
        <MapSlot name="right" className="mapshell mapshell-slot page-steps" track="page">
          <section id="page-side-panel" hidden={!panelOpen} className="side-panel page-detail-panel page-steps-panel" aria-label="건물 찾기">
            <div className="page-panel-scroll">
              <StepFlow track="page" label="빈 자리 찾기" variant="sheet" steps={pageSteps} bodies={pageBodies} activeId={step} onChange={setStep}
                onDone={() => { if (selected) review(selected); }} lead={spHead} after={stepHeader} />
            </div>
          </section>
        </MapSlot>
      </> : (
      /* 좌측 리스트 패널 (모바일: 하단 시트) — 단독 렌더(지도 셸 밖) */
      <div id="page-side-panel" hidden={!panelOpen}
        className={"overlay side-panel" + (selected ? " has-selection" : "")}>
        {stepHeader}
        <div className="page-panel-scroll">
        {spHead}
        {layerPanels}
        {buildingList}
        {detail}
        {tray}
        </div>
        {footer}
      </div>
      )}

      {compareOpen && <CandidateCompare districtName={hub?.name ?? districtId} candidates={candidates}
        error={candidateState.error}
        availableIds={src === "api" ? buildings.map(b => b.id) : []}
        onNote={(id, value) => updateCandidates(candidateState.items.map(c => c.id === id ? { ...c, note: value } : c))}
        onRecord={(id, patch) => setCandidateState(previous => {
          const items = previous.items.map(c => c.id === id ? { ...c, ...patch } : c);
          return { items, error: saveCandidates(items) };
        })}
        onRemove={removeCandidate} onClose={() => setCompareOpen(false)}
        onReview={onReview && src === "api" ? (id) => {
          const c = candidates.find(item => item.id === id);
          if (!c || !buildings.some(b => b.id === c.buildingId)) return;
          setCompareOpen(false);
          onReview({ districtId, buildingId: c.buildingId, buildingName: c.name, ...(c.unitId ? { unitId: c.unitId } : {}) });
        } : undefined} />}

      {/* 유동인구 레이어 전용 시간 슬라이더 = 흐름 축 */}
      {/* 칸 배치(2026-11-08)에서는 지도 칸이 좁아 가운데 시간 막대와 왼쪽 범례가 겹쳤다(범례가 막대를 덮어 시각을 못 바꿨다) —
          아래 한 묶음에 차례로 쌓는다(.overlay-bottom). 단독 렌더는 예전 자리 그대로다 */}
      {inSlots ? <div className="overlay overlay-bottom">{timeBar}{legend}</div> : <>{timeBar}{legend}</>}

      {/* 건물 상세 — 2D 층 근거 + 공실 이력(일반 건물). 계획상가는 3D 디지털 트윈이 맡는다(2026-10-27 결정 · 구현 전) */}
      {twinOpen && selected && (
        <div className="twin-modal" onClick={() => setTwinOpen(false)}>
          <div className="twin-box" onClick={(e) => e.stopPropagation()}>
            <div className="twin-head">
              <span>{selected.name} · 층별 공실 · 공실 이력</span>
              <button onClick={() => setTwinOpen(false)}>✕</button>
            </div>
            <div className="twin-canvas">
              <Suspense fallback={<div className="twin-load">불러오는 중…</div>}>
                <BuildingViewer b={{
                  name: selected.name, capacity: selected.capacity, active: selected.active,
                  floors: selected.floors, center: selected.center,
                  comFloors: selected.comFloors, occFloors: selected.occFloors, vacantConfirmed: selected.vacClass === "confirmed",
                  unknownN: selected.unknownN, buildingId: src === "api" ? selected.id : undefined,
                }} />
              </Suspense>
            </div>
          </div>
        </div>
      )}
      {contract.open && selected && <ContractCheck trade={tradeName} tradeKey={trade} onClose={contract.hide}
        place={{ key: seenFloor ? `${selected.id}:${floorOrder(seenFloor.floor_label)}` : selected.id, name: selected.name, floor: seenFloor?.floor_label,
          use: seenFloor && usesData?.units.find((u) => u.id === seenFloor.id)?.purps, rentEst: seenFloor?.monthly_rent, answer: seenAnswer ? answerText(seenAnswer) : null }} />}
      {twin3dOpen && selected && src === "api" && (
        <Suspense fallback={<div className="twin-modal"><div className="twin-load" role="status">3D 트윈 불러오는 중…</div></div>}>
          <BuildingTwinDialog key={`${districtId}:${selected.id}`} buildingId={selected.id} districtId={districtId} districtName={hub?.name}
            onClose={() => setTwin3dOpen(false)}
            fallback={{ name: selected.name, capacity: selected.capacity, active: selected.active, floors: selected.floors,
              center: selected.center,
              comFloors: selected.comFloors, occFloors: selected.occFloors, vacantConfirmed: selected.vacClass === "confirmed", unknownN: selected.unknownN }}
            onReview={onReview ? (floor, twin) => {
              setTwin3dOpen(false);
              onReview({ districtId, buildingId: selected.id, buildingName: twin.name ?? selected.name,
                ...(floor?.unit_id ? { unitId: floor.unit_id } : {}) });
            } : undefined} />
        </Suspense>
      )}
    </div>
  );
}
