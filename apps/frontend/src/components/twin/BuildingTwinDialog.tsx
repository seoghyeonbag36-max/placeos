/**
 * 건물 3D 트윈 대화상자(Case 2). 이 파일은 three 를 import 하지 않는다 — 장면은 `openTwinScene` 이 동적으로 불러온다.
 * WebGL 이 안 되면 2D 층 스택으로 내려가고 목록·층 버튼·선택 층 패널은 그대로 산다.
 *
 * 2026-12-24 화질(사용자 「이 퀄리티로 다시 적용」) — 장면만 무대와 같은 엔진(`SceneTwin`)으로 바꿨다. 도구 · 단축키 · 패널은 그대로다.
 * 상권 그림 자료에 없는 건물이거나 엔진을 못 만드는 기기는 종전 장면(`TwinScene`)이 맡는다. 출처와 「표현용」 글은 그린 장면을 따라간다(`NOTES`).
 *
 * 2026-12-04 화면 고도화(사용자 「B 로 진행해서 배포」 — 검증한 시안을 운영에 반영) — **더하기만 했다**(기존 칸 · 버튼 · 문구 그대로):
 * 머리 핵심 요약(빈 층 · 공실 전용 합계 · 월 임대 합계 · 판정 기준일) · ㎡/평 전환 · 왼쪽 「층별 현황」 · 3D 화면 도구(전체 화면 ·
 * 이미지 저장 · 단축키 안내 · 확대/축소 · 화질) · 알림. 시안의 「개선/현재」 비교와 변경 사항 목록은 옮기지 않았다(시안 전용).
 *
 * 2026-12-04 시안 「후」 반영(사용자 「이걸 참고해서 … 3D 트윈으로 보기로 설정 후 검증해서 배포」) — 기능은 빼지 않고 자리만 옮겼다:
 * 도구 막대 = 보기 방식 · 「개략 배치」 · 「표시」(주변 건물 · 가로수 · 층 라벨 · 렌더링 품질), 시점 초기화는 오른쪽 레일(집 단추).
 * 개략 배치는 처음엔 꺼 두고(외관이 첫 화면), 켜면 가운데에 「내부 3D / 평면 2D」. 층 위 마우스 = 세 줄 요약, 오른쪽 패널 = 통계 타일.
 * 단축키 1·2·3·I·D·↑↓←→·+−·R·F·S·U·N·T·L·?. 창호 · 외장 · 옥상 설비 · 가로수 · 내부 배치 · 출입구는 「표현용 · 실측 아님」으로 적는다.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FloorStack } from "@/components/BuildingViewer";
import EvidenceBadge, { type Evidence } from "@/components/EvidenceBadge";
import type { ViewerBuilding } from "@/components/buildingFloors";
import { getBuildingTwin, type BuildingTwin, type TwinFloor } from "@/lib/api";
import { kakaoRoadviewUrl } from "@/lib/externalMap";
import { addStop, hasStop, removeStop } from "@/lib/journeyState";
import { isEditableTarget } from "@/lib/keyboard";
import { ledgerNote } from "@/lib/twinLedger";
import { ENERGY_LINKS, jibunLabel, jibunOfBuilding } from "@/lib/twinEnergy";
import { STORE_STATE_LABEL, storesNote, unitStoreState } from "@/lib/twinStores";
import { areaSummary, entryText, frontRoad, isVacantStatus, ringToLocal, TWIN_STATUS } from "@/lib/twinGeometry";
import type { VacKey } from "@/lib/vacancyLook";
import { colors } from "@/design/tokens/colors";
import OwnerFloorPlan from "./OwnerFloorPlan";
import { FloorPlanViewer, type PlanViewerApi } from "./FloorPlan";
import { usePlanOverlays, type PlanOverlays } from "./planOverlays";
import { useRecordCapture } from "@/lib/workspaceRecords";
import HistoryTimeline from "./HistoryTimeline";
import RoadCheckSection from "./RoadCheckSection";
import EnergySection from "./EnergySection";
import { openTwinScene } from "./openTwinScene";
import type { TwinAreaUnit, TwinMode, TwinQualityInfo, TwinQualityMode, TwinSceneHandle } from "./TwinScene";
import type { RoadLayerStats } from "./twinRoads";
import "./BuildingTwinDialog.css";

const MODES: { key: TwinMode; label: string; file: string; kbd: string }[] = [
  { key: "exterior", label: "외관", file: "외관", kbd: "1" }, { key: "exploded", label: "층 분리", file: "층분리", kbd: "2" },
  { key: "vacant", label: "공실만 강조", file: "공실만강조", kbd: "3" },
];
const QUALITIES: { key: TwinQualityMode; label: string }[] = [
  { key: "auto", label: "자동" }, { key: "high", label: "고품질" }, { key: "standard", label: "표준" },
];
const LEGEND = ["vacant_confirmed", "vacant_probable", "occupied", "uncertain", "noncom", "unknown"] as const;
const PY = 3.305785;
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]';
const UNIT_KEY = "placeos.twin.unit";
const QUALITY_KEY = "placeos.twin.quality";
/** 그린 장면마다 다른 글 — 종전 장면(classic)은 건물 둘레의 도로만, 새 장면(city)은 상권 전체를 그린다 */
const NOTES = {
  classic: {
    osm: "도로: © OpenStreetMap 기여자 (ODbL) · 폭은 추정",
    shape: "형상: V-World 외곽선 · 층수: 대장 · 창호·외장·옥상 설비는 표현용",
    decor: "창호·외장·옥상 설비·가로수·내부 배치·출입구는 표현용이고 실측이 아닙니다.",
    split: "층 분리: 외벽 반투명 · 층 바닥과 개략 내부 · 출입구·자리는 개략, 실측 도면 아님",
    inside: "내부 · 위층은 감추고 아래층은 흐리게",
    trees: "가로수", neighbors: "공실 층을 가리면 그 건물만 투명",
    quality: "고품질: 접촉 그늘(AO) · MSAA 4× · 4096 그림자. 자동은 휴대폰 · 느린 기기에서 표준으로 낮춥니다.",
    zoom: " 확대는 고른 층이 화면에 다 보이는 곳까지만 됩니다.",
  },
  city: {
    osm: "도로·공원·주변 건물: © OpenStreetMap 기여자(ODbL) · East Asian Buildings(CC BY 4.0) · Overture Maps · 길 폭은 추정",
    shape: "형상: V-World 외곽선 · 층수: 대장 · 창호·외장·간판·옥상 설비는 표현용",
    decor: "창호·외장·간판·옥상 설비·차선·횡단보도·나무·차·사람·내부 배치·출입구는 표현용이고 실측이 아닙니다.",
    split: "층 분리: 벽을 잘라 층 바닥과 개략 내부를 보임 · 출입구·자리는 개략, 실측 도면 아님",
    inside: "내부 · 위층은 감춤",
    trees: "나무·차·사람", neighbors: "고른 건물을 가리는 건물은 낮게 잘라 보임",
    quality: "고품질은 그늘과 가장자리를 더 곱게 그립니다. 자동은 휴대폰 · 느린 기기에서 표준으로 낮춥니다.",
    zoom: "",
  },
};
const PLAN_NOTE = "임대 공간·공용 넓이는 대장 기준 · 출입구·자리는 개략 · 실측 도면 아님";
/** 범례 색 — 3D(twinDetail DETAIL · 내부 재질)와 같은 색 */
const KEY = { common: "#E3E6EA", stair: "#CDD2D8", ev: "#8F99A4", front: "#2F6FED", window: "#9CC3E4", entry: "#0B7A87", tree: "#7A9780", unit: colors.track.page.soft };

const asOf = (t: BuildingTwin) => (t.built_at ? t.built_at.slice(0, 10) : null);
const ymd = (d: string | null) => (d && d.length >= 8 ? `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6, 8)}` : d);
const manwon = (v: number) => `${v.toLocaleString("ko-KR")}만원`;
/** 브라우저 저장소 — 못 읽거나 못 써도(사생활 보호 창 등) 화면은 그대로 간다 */
const readPref = (k: string) => { try { return window.localStorage.getItem(k); } catch { return null; } };
const writePref = (k: string, v: string) => { try { window.localStorage.setItem(k, v); } catch { /* 저장 못 해도 화면은 그대로 */ } };
const m2Text = (v: number) => `${v.toLocaleString("ko-KR")}㎡`;
const pyText = (v: number) => `${(v / PY).toFixed(1)}평`;
/** 고른 단위가 앞(굵게), 다른 단위는 보조 */
const areaMain = (v: number, u: TwinAreaUnit) => (u === "py" ? pyText(v) : m2Text(v));
const areaSub = (v: number, u: TwinAreaUnit) => (u === "py" ? m2Text(v) : pyText(v));
const rangeText = (lo: number, hi: number, u: TwinAreaUnit) => (u === "py"
  ? `${(lo / PY).toFixed(1)}~${(hi / PY).toFixed(1)}평`
  : `${lo.toLocaleString("ko-KR")}~${hi.toLocaleString("ko-KR")}㎡`);
const today = () => {
  const d = new Date(), p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const safeName = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, "_");
/** IME(한글 자판)가 켜져 있어도 같은 키로 — 글자 키는 물리 키(code)로 본다 */
const keyOf = (e: React.KeyboardEvent) => (/^Key[A-Z]$/.test(e.code ?? "") ? e.code.slice(3) : e.key.length === 1 ? e.key.toUpperCase() : e.key);
const rentShown = (f: TwinFloor) => isVacantStatus(f.status) || f.status === "uncertain";
/** 층 한 줄 요약 — 층 위 말풍선 · 음성 안내. 전용(실측 · 추정) → 없으면 층 바닥, 빈 층이면 월 임대 추정 */
function floorSummary(f: TwinFloor, u: TwinAreaUnit) {
  const ex = areaSummary(f.units).excl;
  const area = ex > 0 ? `전용 ${areaMain(ex, u)}` : f.excl_est ? `전용 약 ${areaMain(f.excl_est.m2, u)} 추정`
    : f.area_m2 ? `바닥 ${areaMain(f.area_m2, u)}` : "면적 자료 없음";
  return `${area}${rentShown(f) && f.rent_est_manwon != null ? ` · 월 ${manwon(f.rent_est_manwon)} 추정` : ""}`;
}
const elevatorsOf = (t: BuildingTwin) => (t.ledger_live?.status === "ok" && t.ledger_live.elevators
  ? t.ledger_live.elevators.passenger + t.ledger_live.elevators.emergency : 0);

export interface BuildingTwinDialogProps {
  buildingId: string; districtId: string; districtName?: string;
  /** WebGL 실패 때 그릴 2D 층 스택 입력 */
  fallback: ViewerBuilding;
  onClose: () => void;
  onReview?: (floor: TwinFloor | null, twin: BuildingTwin) => void;
  /** 거리뷰·층별 화면을 열 수 있으면 넘긴다. 없으면 카카오 로드뷰 링크로 길을 남긴다. */
  onOpenStreet?: () => void;
}

type PlanView = "3d" | "2d";
type Front = ReturnType<typeof frontRoad>;

/** 오른쪽 패널 통계 타일 — 값은 크게, 근거 등급은 이름 옆, 보조 두 줄 */
function Tile({ label, badge, value, subs }: { label: string; badge?: Evidence; value: React.ReactNode; subs: React.ReactNode[] }) {
  return (
    <div className="twin3d-tile">
      <dt>{label}{badge && <> <EvidenceBadge kind={badge} /></>}</dt>
      <dd><b className="num">{value}</b>{subs.filter(Boolean).map((s, i) => <small key={i}>{s}</small>)}</dd>
    </div>
  );
}

function FloorDetail({ twin, floor, districtId, onReview, onOpenStreet, unit, front, overlays, plan, onOpenPlan, showPlanLinks }: {
  twin: BuildingTwin; floor: TwinFloor; unit: TwinAreaUnit; front: Front; overlays: PlanOverlays;
  /** 지금 가운데에 열린 개략 배치(없으면 null) */
  plan: PlanView | null; onOpenPlan: (v: PlanView) => void; showPlanLinks: boolean;
} & Pick<BuildingTwinDialogProps, "districtId" | "onReview" | "onOpenStreet">) {
  const stopKey = { buildingId: twin.id ?? "", floorUnitId: floor.unit_id ?? undefined };
  const [, refreshSaved] = useState(0);
  const saved = hasStop(stopKey);
  const meta = TWIN_STATUS[floor.status];
  const areas = areaSummary(floor.units);
  const ledgerFloor = twin.ledger_live?.status === "ok" ? twin.ledger_live.floors?.[String(floor.lv)] ?? null : null;
  const unitArea = areas.excl;
  // 상가정보 대조(2026-11-09) — 응답에 stores_live 가 있을 때만 열을 단다(옛 응답 · 대조 전에는 없다)
  const storesLive = twin.stores_live ?? null;
  // 호수가 있는 점포가 하나도 없으면 열을 달지 않는다 — 전부 「—」인 열은 정보가 없다(2026-11-09 프로덕션: 15개 건물 1,803곳 호수 0)
  const storeCol = !!storesLive && storesLive.has_ho && storesLive.n_with_ho > 0;
  const floorStores = floor.stores ?? [];
  const nMatched = (floor.units ?? []).filter((u) => u.store).length;
  const est = unitArea > 0 ? null : floor.excl_est ?? null;
  // 층고 = 높이 ÷ 지상 층수 — 높이가 실측(V-World)일 때만. 층수 × 3.3m 추정 높이로 나누면 3.3m 가 되돌아올 뿐이라 계산하지 않는다
  const storyH = floor.lv > 0 && twin.height_source === "vworld" && twin.height_m != null && twin.floors_above > 0
    ? Math.round((twin.height_m / twin.floors_above) * 10) / 10 : null;
  const toggleStop = () => {
    if (saved) removeStop(stopKey);
    else addStop({
      buildingId: twin.id ?? "", districtId, name: twin.name ?? twin.id ?? "건물", lat: twin.lat, lng: twin.lng,
      address: twin.road_addr ?? undefined, floorLabel: floor.label, floorUnitId: floor.unit_id ?? undefined,
      area_m2: floor.area_m2 ?? undefined, monthlyRentEst: floor.rent_est_manwon ?? undefined,
      vacClass: floor.status === "vacant_confirmed" ? "confirmed" : floor.status === "vacant_probable" ? "probable"
        : floor.status === "occupied" ? "full" : "unknown",
      addedFrom: "page",
    });
    refreshSaved((version) => version + 1);
  };
  return (
    <div className="twin3d-floor">
      <div className="twin3d-floor-head">
        <h3>{floor.label}<span className="sr-only"> · </span><span className={`twin3d-chip is-${floor.status}`}><i data-vac={meta.vac} aria-hidden="true" />{meta.label}</span></h3>
      </div>
      <div className="twin3d-rule">
        <p className="twin3d-note">{meta.rule}</p>
        <p className="twin3d-note">근거: 상가정보 점포 대조 · 현장 미확인{asOf(twin) ? ` · 기준일 ${asOf(twin)}` : ""}</p>
      </div>
      {/* 전용면적과 층 바닥면적은 따로 적는다(2026-11-08) — 전용면적은 전유부(전유) 값뿐이고 지어내지 않는다 */}
      <dl className="twin3d-tiles">
        {unitArea > 0
          ? <Tile label="전용면적" badge="실측" value={areaMain(unitArea, unit)} subs={[areaSub(unitArea, unit), `전유부 ${floor.units?.length ?? 0}호실 합`]} />
          : est
            ? <Tile label="전용면적" badge="추정" value={`약 ${areaMain(est.m2, unit)}`} subs={[`약 ${areaSub(est.m2, unit)}`, `범위 ${rangeText(est.low, est.high, unit)}`]} />
            : <Tile label="전용면적" value={<span className="value-absent">자료 없음</span>} subs={["전유부가 없는 층(일반건축물)이라 대장에 전용면적이 없습니다"]} />}
        {rentShown(floor)
          ? floor.rent_est_manwon != null
            ? <Tile label="월 임대" badge="추정" value={manwon(floor.rent_est_manwon)}
                subs={[floor.rent_per_pyeong != null ? `바닥 평당 ${manwon(floor.rent_per_pyeong)}` : null, "층 전체 금액 · 호가 아님"]} />
            : <Tile label="월 임대" value={<span className="value-absent">자료 없음</span>} subs={["추정 근거 없음"]} />
          : <Tile label="월 임대" value="—" subs={["빈 층 · 판정 보류 층만 추정합니다"]} />}
        {floor.area_m2
          ? <Tile label="층 바닥면적" badge="실측" value={areaMain(floor.area_m2, unit)} subs={[areaSub(floor.area_m2, unit), `${floor.area_source ?? "대장 층별개요"} · 공용 포함`]} />
          : <Tile label="층 바닥면적" value={<span className="value-absent">자료 없음</span>} subs={["대장 층별개요에 이 층 면적이 없습니다"]} />}
        {storyH != null
          ? <Tile label="층고" badge="계산" value={`약 ${storyH}m`} subs={[`높이 ${twin.height_m}m`, `÷ 지상 ${twin.floors_above}층`]} />
          : <Tile label="층고" value={<span className="value-absent">자료 없음</span>} subs={[floor.lv < 0 ? "지하층 높이는 자료가 없습니다" : "높이 실측(V-World)이 없어 계산하지 않습니다"]} />}
      </dl>
      <dl className="twin3d-dl">
        {est && <>
          <dt>전용 추정법</dt>
          <dd>층 바닥면적 × {(est.ratio * 100).toFixed(1)}% <EvidenceBadge kind="추정" />
            <small> 일반건축물이라 대장에 전용면적이 없어 층 바닥면적 × {(est.ratio * 100).toFixed(1)}%로 추정했습니다. 근거: {est.basis}</small></dd>
        </>}
        {areas.contract != null && <>
          <dt>계약면적</dt>
          <dd><b className="num">{areaMain(areas.contract, unit)}</b> ({areaSub(areas.contract, unit)}) <EvidenceBadge kind="계산" />
            <small> 전용 + 공용 {areaMain(areas.pub, unit)} · 전용률 {areas.ratio}%{areas.nPub < areas.n ? ` · ${areas.nPub}/${areas.n}호실 기준` : ""} · 전유공용면적</small></dd>
        </>}
        <dt>용도</dt>
        <dd>{floor.purps ?? <span className="value-absent">자료 없음</span>}</dd>
        {ledgerFloor && ledgerFloor.parts.length > 0 && <>
          <dt>대장 층별 용도</dt>
          <dd>{ledgerFloor.parts.slice(0, 6).map((p, i) => (
            <span key={i}>{i ? " · " : ""}{p.etc ?? p.purps ?? "용도 미상"} <span className="num">{p.area_m2.toLocaleString("ko-KR")}㎡</span></span>
          ))}{ledgerFloor.parts.length > 6 ? ` 외 ${ledgerFloor.parts.length - 6}행` : ""} <EvidenceBadge kind="실측" /><small> 건축물대장 층별개요(실시간)</small></dd>
        </>}
        <dt>진입</dt>
        <dd>{entryText(floor.lv, front?.name, elevatorsOf(twin))}<small> 개략 · 현장 확인 필요</small></dd>
        {storesLive && <>
          <dt>상가정보 점포</dt>
          <dd>{floorStores.length > 0
            ? <>{floorStores.slice(0, 6).map((s, i) => (
                <span key={i}>{i ? " · " : ""}{s.name}{s.ind ? <small> {s.ind}</small> : null}{s.ho ? <small> {s.ho}</small> : null}</span>
              ))}{floorStores.length > 6 ? ` 외 ${floorStores.length - 6}곳` : ""}<small> {storesLive.status === "ok" ? "상가정보(실시간)" : "상가정보 스냅샷"} · 현장 미확인</small></>
            : <><span className="value-absent">이 층 기록 없음</span><small> 층을 적지 않은 점포는 여기 안 보입니다</small></>}</dd>
        </>}
        <dt>건물 대표 업종</dt>
        <dd>{twin.representative_industry ?? <span className="value-absent">자료 없음</span>}<small> 직전 업종이 아닙니다</small></dd>
      </dl>
      {floor.units && floor.units.length > 0 && (
        <details className="twin3d-units" open={floor.units.length <= 8}>
          <summary>전유부 호실 {floor.units.length}개 <EvidenceBadge kind="실측" />{storeCol && nMatched > 0 ? <> · 상가정보 영업 기록 {nMatched}호</> : null}</summary>
          <p className="twin3d-note">{storeCol
            ? <>호수·면적·용도는 대장입니다. 상가정보 열은 점포를 같은 층 · 같은 호로 맞춘 결과입니다 — 「기록 없음」은 공실 <b>가능성</b>이지 확인된 공실이 아닙니다(현장 미확인). {storesNote(twin)}</>
            : <>호실별 공실은 모릅니다. 대장의 호수·면적·용도입니다.{storesLive ? <> {storesNote(twin)}</> : null}</>}</p>
          <table>
            <thead><tr><th scope="col">호</th><th scope="col">전용</th>{areas.nPub > 0 && <><th scope="col">공용</th><th scope="col">전용률</th></>}<th scope="col">용도</th>{storeCol && <th scope="col">상가정보</th>}</tr></thead>
            <tbody>
              {floor.units.map((u, i) => (
                <tr key={`${u.ho ?? ""}-${i}`}>
                  <td>{u.ho ?? "미상"}</td>
                  <td className="num">{u.area_m2 != null ? `${u.area_m2.toLocaleString("ko-KR")}㎡` : "—"}</td>
                  {areas.nPub > 0 && <>
                    <td className="num">{u.pub_m2 ? `${u.pub_m2.toLocaleString("ko-KR")}㎡` : "—"}</td>
                    <td className="num">{u.pub_m2 && u.area_m2 ? `${Math.round((u.area_m2 / (u.area_m2 + u.pub_m2)) * 100)}%` : "—"}</td>
                  </>}
                  <td>{u.purps ?? "—"}</td>
                  {storeCol && <td className={`twin3d-store is-${unitStoreState(u)}`}>{u.store
                    ? <>{u.store.name}{u.store.ind ? <small> {u.store.ind}</small> : null}</>
                    : unitStoreState(u) === "none" ? "기록 없음" : <span title={STORE_STATE_LABEL.unknown}>—</span>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      {showPlanLinks && (
        <div className="twin3d-planlinks" role="group" aria-label="개략 배치 크게 보기">
          <button type="button" className="twin3d-btn" aria-pressed={plan === "3d"} onClick={() => onOpenPlan("3d")}>내부 3D로 보기</button>
          <button type="button" className="twin3d-btn" aria-pressed={plan === "2d"} onClick={() => onOpenPlan("2d")}>평면 2D로 보기</button>
        </div>
      )}
      <OwnerFloorPlan twin={twin} floor={floor} overlays={overlays} planElsewhere={plan === "2d"} />
      <section className="twin3d-sec" aria-label="지번 이력">
        <h4>지번 이력 연대표</h4>
        <HistoryTimeline items={twin.history.items} total={twin.history.items_total} lotBuildings={twin.history.lot_buildings} />
      </section>
      <div className="twin3d-cta">
        {onOpenStreet
          ? <button type="button" className="twin3d-btn" onClick={onOpenStreet}>거리뷰 · 층별 보기</button>
          : <a className="twin3d-btn" href={kakaoRoadviewUrl({ lat: twin.lat, lng: twin.lng })} target="_blank" rel="noopener noreferrer">거리뷰 보기(카카오맵)<span className="sr-only">(새 창)</span></a>}
        {onReview && <button type="button" className="twin3d-btn is-strong" onClick={() => onReview(floor, twin)}>이 자리로 입점 희망서 쓰기</button>}
        <button type="button" className="twin3d-btn" aria-pressed={saved} onClick={toggleStop}>{saved ? "✓ 답사 목록에 담음" : "답사 목록에 담기"}</button>
      </div>
    </div>
  );
}

/** 3D 화면 위 — 고른 층의 전용면적을 층 바닥면적과 따로 보인다(2026-11-08). 개략 배치(내부 3D)에서는 진입 줄을 더한다. */
function FloorAreaBox({ floor, unit, boxRef, entry }: { floor: TwinFloor; unit: TwinAreaUnit; boxRef?: React.Ref<HTMLDivElement>; entry?: string }) {
  const a = areaSummary(floor.units);
  const excl = a.excl;
  return (
    <div className="twin3d-area" role="status" aria-label={`${floor.label} 면적`} ref={boxRef}>
      <b><span className="twin3d-badge" data-vac={TWIN_STATUS[floor.status].vac} aria-hidden /> {floor.label} · {TWIN_STATUS[floor.status].label}</b>
      <dl>
        <dt>전용면적</dt>
        <dd>{excl > 0
          ? <><b className="num">{areaMain(excl, unit)}</b> · {areaSub(excl, unit)} <small>전유부 {a.n}호실</small></>
          : floor.excl_est
            ? <><b className="num">약 {areaMain(floor.excl_est.m2, unit)}</b> · {areaSub(floor.excl_est.m2, unit)} <small>추정 {rangeText(floor.excl_est.low, floor.excl_est.high, unit)}</small></>
            : <><span className="value-absent">자료 없음</span> <small>전유부 없음</small></>}</dd>
        {a.contract != null && <>
          <dt>계약면적</dt>
          <dd><span className="num">{areaMain(a.contract, unit)}</span> <small>전용률 {a.ratio}%</small></dd>
        </>}
        <dt>층 바닥면적</dt>
        <dd>{floor.area_m2 ? <><span className="num">{areaMain(floor.area_m2, unit)}</span> <small>공용 포함</small></> : <span className="value-absent">자료 없음</span>}</dd>
        {rentShown(floor) && floor.rent_est_manwon != null && <>
          <dt>월 임대</dt>
          <dd><span className="num">{manwon(floor.rent_est_manwon)}</span> <small>추정</small></dd>
        </>}
        {entry && <>
          <dt>진입</dt>
          <dd>{entry}</dd>
        </>}
      </dl>
    </div>
  );
}

/** 머리 핵심 요약 — 빈 층 · 공실 전용 합계 · 월 임대 합계 · 판정 기준일. 근거 등급을 칸마다 단다. */
function TwinKpis({ twin, unit }: { twin: BuildingTwin; unit: TwinAreaUnit }) {
  const vac = twin.floors.filter((f) => isVacantStatus(f.status));
  let m2 = 0, nEst = 0, nMeas = 0, missArea = 0, rent = 0, nRent = 0;
  for (const f of vac) {
    const ex = areaSummary(f.units).excl;
    if (ex > 0) { m2 += ex; nMeas += 1; }
    else if (f.excl_est) { m2 += f.excl_est.m2; nEst += 1; }
    else missArea += 1;
    if (f.rent_est_manwon != null) { rent += f.rent_est_manwon; nRent += 1; }
  }
  m2 = Math.round(m2 * 10) / 10;
  const day = asOf(twin);
  const above = twin.floors.filter((f) => f.lv > 0).length;
  const below = twin.floors.filter((f) => f.lv < 0);
  const belowUnknown = below.filter((f) => f.status === "unknown").length;
  const scope = twin.floors.length === 0 ? `지상 ${twin.floors_above}층 · 층별 자료 없음`
    : below.length === 0 ? `지상 ${above}개 층 중`
      : belowUnknown === below.length ? `지상 ${above}개 층 중 · 지하 ${below.length}개 층은 자료 없음`
        : `지상 ${above}개 · 지하 ${below.length}개 층 중`;
  const how = nEst && nMeas ? "전유부 + 층 바닥면적 × 전용률" : nEst ? "층 바닥면적 × 전용률" : "전유부 합";
  return (
    <dl className="twin3d-kpis" aria-label="핵심 요약">
      <div className="twin3d-kpi">
        <dt>빈 층</dt>
        <dd><b className={vac.length ? "is-vac" : undefined}>{vac.length ? `${vac.length}개` : twin.vac_class === "unknown" ? "판정 안 함" : "없음"}</b>
          <small>{scope}</small></dd>
      </div>
      {vac.length > 0 && (
        <div className="twin3d-kpi">
          <dt>공실 전용 합계 <EvidenceBadge kind={nEst ? "추정" : "실측"} /></dt>
          <dd>{m2 > 0
            ? <><b className="num">{nEst ? "약 " : ""}{areaMain(m2, unit)}</b><small>{nEst ? "약 " : ""}{areaSub(m2, unit)} · {how}{missArea ? ` · ${missArea}개 층 자료 없음` : ""}</small></>
            : <><b><span className="value-absent">자료 없음</span></b><small>전유부 · 추정 근거 없음</small></>}</dd>
        </div>
      )}
      {vac.length > 0 && (
        <div className="twin3d-kpi">
          <dt>월 임대 합계 <EvidenceBadge kind="추정" /></dt>
          <dd>{nRent > 0
            ? <><b className="num">약 {manwon(rent)}</b><small>빈 층{nRent < vac.length ? ` ${nRent}개` : ""} 합계 · 호가 아님</small></>
            : <><b><span className="value-absent">자료 없음</span></b><small>추정 근거 없음</small></>}</dd>
        </div>
      )}
      <div className="twin3d-kpi">
        <dt>판정 기준일</dt>
        <dd><b className="num">{day ?? <span className="value-absent">자료 없음</span>}</b><small>상가정보 점포 대조 · 현장 미확인</small></dd>
      </div>
    </dl>
  );
}

/** 왼쪽 「층별 현황」 — 건물 단면처럼 위층부터. 막대 길이 = 층 바닥면적(대장), 빈 층은 연두(추정이면 빗금). 누르면 3D 에서 고른다. */
function FloorStatusStack({ floors, selectedLv, unit, onPick }: { floors: readonly TwinFloor[]; selectedLv: number | null; unit: TwinAreaUnit; onPick: (lv: number) => void }) {
  const sorted = [...floors].sort((a, b) => b.lv - a.lv);
  const maxA = Math.max(1, ...floors.map((f) => f.area_m2 ?? 0));
  return (
    <ol className="twin3d-fstack">
      {sorted.map((f, i) => {
        const meta = TWIN_STATUS[f.status];
        const ex = areaSummary(f.units).excl;
        const exTxt = ex > 0 ? `전용 ${areaMain(ex, unit)}` : f.excl_est ? `전용 약 ${areaMain(f.excl_est.m2, unit)}` : null;
        const floorTxt = f.area_m2 ? `바닥 ${areaMain(f.area_m2, unit)}` : null;
        const showRent = rentShown(f) && f.rent_est_manwon != null;
        const below = f.lv < 1 && i > 0 && sorted[i - 1].lv >= 1;
        return (
          <li key={f.lv} className={below ? "is-below" : undefined}>
            <button type="button" aria-pressed={f.lv === selectedLv} onClick={() => onPick(f.lv)}>
              <span className="twin3d-fs-lv">{f.label}</span>
              <span className="twin3d-fs-bar" aria-hidden>
                <i data-vac={meta.vac} style={{ width: `${f.area_m2 ? Math.max(6, Math.round((100 * f.area_m2) / maxA)) : 0}%` }} />
              </span>
              <span className="twin3d-fs-rent">{showRent ? <>월 {manwon(f.rent_est_manwon!)}<small> 추정</small></> : null}</span>
              <span className="twin3d-fs-meta"><b>{meta.label}</b>
                {exTxt || floorTxt ? <>{exTxt && <span>{exTxt}</span>}{floorTxt && <span>{floorTxt}</span>}</> : <span>면적 자료 없음</span>}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** 「표시」 창의 켜고 끄기 한 줄 — 이름은 단추 안, 풀이는 단추 밖(이름이 길어지지 않게) */
function SwitchRow({ on, onToggle, label, sub, kbd, disabled }: { on: boolean; onToggle: () => void; label: string; sub: string; kbd: string; disabled?: boolean }) {
  const id = useId();
  return (
    <li className="twin3d-switch-row">
      <button type="button" role="switch" aria-checked={on} aria-describedby={id} disabled={disabled} className="twin3d-switch" onClick={onToggle} title={`${label} (${kbd})`}>
        <span>{label}</span><span className="twin3d-switch-track" aria-hidden><i /></span>
      </button>
      <small id={id}>{sub}</small>
    </li>
  );
}

const Icon = ({ d }: { d: string }) => (
  <svg className="twin3d-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={d} /></svg>
);

export default function BuildingTwinDialog(props: BuildingTwinDialogProps) {
  return <BuildingTwinContent key={`${props.districtId}:${props.buildingId}`} {...props} />;
}

/** 범례 한 칸 — 공실 상태면 `vac`(칠은 tokens.css [data-vac]), 그 밖의 기호는 `cls` · `color` */
interface LegendItem { text: string; color: string; vac?: VacKey; cls?: string; title?: string }

function BuildingTwinContent({ buildingId, districtId, districtName, fallback, onClose, onReview, onOpenStreet }: BuildingTwinDialogProps) {
  const [twin, setTwin] = useState<BuildingTwin | null | undefined>(undefined);
  const [selectedLv, setSelectedLv] = useState<number | null>(null);
  const [mode, setMode] = useState<TwinMode>("exterior");
  const [neighbors, setNeighbors] = useState(true);
  const [labels, setLabels] = useState(true);
  const [roadsOn, setRoadsOn] = useState(true);
  const [treesOn, setTreesOn] = useState(true);
  const [treeCount, setTreeCount] = useState(0);
  /** 새 장면(SceneTwin)으로 그렸는가 — 출처와 「표현용」 글이 따라간다 */
  const [city, setCity] = useState(false);
  // 개략 배치는 처음엔 끈다 — 첫 화면은 외관(시안 「후」). 켜면 고른 층 「내부 3D」, 또는 「평면 2D」
  const [planOn, setPlanOn] = useState(false);
  const [planView, setPlanView] = useState<PlanView>("3d");
  const [roadStats, setRoadStats] = useState<RoadLayerStats | null>(null);
  const [flat, setFlat] = useState(false);   // WebGL 실패 → 2D
  const [live, setLive] = useState("");
  const [unit, setUnit] = useState<TwinAreaUnit>(() => (readPref(UNIT_KEY) === "py" ? "py" : "m2"));
  const [qualityMode, setQualityMode] = useState<TwinQualityMode>(() => {
    const q = readPref(QUALITY_KEY);
    return q === "high" || q === "standard" ? q : "auto";
  });
  const [quality, setQuality] = useState<TwinQualityInfo | null>(null);
  const [zoom, setZoom] = useState({ atMin: false, atMax: false });
  const [pop, setPop] = useState<null | "show" | "help">(null);
  const [legendOpen, setLegendOpen] = useState(false);
  const [maxed, setMaxed] = useState<null | "native" | "css">(null);
  const [toast, setToast] = useState<string | null>(null);
  const [shadowNote, setShadowNote] = useState<string | null>(null);
  const overlays = usePlanOverlays();
  const planApi = useRef<PlanViewerApi | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<TwinSceneHandle | null>(null);
  const needleRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tipA = useRef<HTMLElement>(null);
  const tipB = useRef<HTMLSpanElement>(null);
  const tipC = useRef<HTMLElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const elevRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  const compassRef = useRef<HTMLDivElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const showBtnRef = useRef<HTMLButtonElement>(null);
  const helpBtnRef = useRef<HTMLButtonElement>(null);
  const showWrapRef = useRef<HTMLDivElement>(null);
  const showPopRef = useRef<HTMLDivElement>(null);
  const helpWrapRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const lastLimitAt = useRef(0);
  const fsExitAt = useRef(0);
  const showPopId = useId();
  const helpPopId = useId();
  const legendId = useId();

  const showToast = useCallback((text: string, ms?: number) => {
    window.clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = window.setTimeout(() => setToast(null), ms ?? Math.max(2600, text.length * 90));
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  useEffect(() => {
    const ctrl = new AbortController();
    getBuildingTwin(buildingId, districtId, ctrl.signal)
      .then((t) => {
        if (ctrl.signal.aborted) return;
        setTwin(t);
        const first = t?.floors.find((f) => f.status === "vacant_confirmed") ?? t?.floors.find((f) => f.status === "vacant_probable")
          ?? t?.floors.find((f) => f.lv === 1) ?? t?.floors[0];
        setSelectedLv(first ? first.lv : null);
      })
      .catch(() => { if (!ctrl.signal.aborted) setTwin(null); });
    return () => ctrl.abort();
  }, [buildingId, districtId]);

  // 대화상자 — 초점을 안에 가두고 닫으면 돌려준다.
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => prev?.focus?.();
  }, []);
  const onTrapTab = (e: React.KeyboardEvent) => {
    // 전체 화면(브라우저 · 대화상자 안 최대화)일 때는 3D 화면 안에서만 돈다 — 뒤에 가려진 패널로 초점이 새지 않게
    const root = maxed ? viewRef.current : boxRef.current;
    if (e.key !== "Tab" || !root) return;
    const nodes = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null || n === document.activeElement);
    if (!nodes.length) return;
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const closePop = (refocus: boolean) => {
    const which = pop;
    setPop(null);
    if (refocus) (which === "show" ? showBtnRef : helpBtnRef).current?.focus();
  };
  // 「표시」 창은 단추 바로 밑 — 도구 줄(가운데 정렬 · 줄바꿈)에서 단추 자리를 재서 놓고, 도구 줄 밖으로는 나가지 않게
  useLayoutEffect(() => {
    if (pop !== "show") return;
    const place = () => {
      const el = showPopRef.current, btn = showBtnRef.current, tools = toolsRef.current;
      if (!el || !btn || !tools) return;
      const tr = tools.getBoundingClientRect(), br = btn.getBoundingClientRect();
      const left = Math.max(0, Math.min(br.left + br.width / 2 - el.offsetWidth / 2 - tr.left, tr.width - el.offsetWidth));
      el.style.left = `${Math.round(left)}px`;
      el.style.top = `${Math.round(br.bottom - tr.top + 6)}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [pop, planOn, mode]);
  // 안내 창 밖을 누르면 닫는다
  useEffect(() => {
    if (!pop) return;
    const onDown = (e: PointerEvent) => {
      const wrap = pop === "show" ? showWrapRef.current : helpWrapRef.current;
      if (wrap && !wrap.contains(e.target as Node)) setPop(null);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [pop]);

  const floorByLv = useMemo(() => new Map(twin?.floors.map((f) => [f.lv, f]) ?? []), [twin]);
  const selected = selectedLv !== null ? floorByLv.get(selectedLv) ?? null : null;
  const front = useMemo(() => (twin ? frontRoad(ringToLocal(twin.ring, twin.lat, twin.lng), twin.roads,
    twin.road_check?.found ? twin.road_check.name : null, twin.lat, twin.lng) : null), [twin]);
  useRecordCapture("pageFloor", selected ? {
    districtId, buildingId, label: selected.label, area: selected.area_m2, areaSource: selected.area_source,
    status: TWIN_STATUS[selected.status].label, unitId: selected.unit_id,
  } : null);
  const select = (lv: number, focus = true) => {
    setSelectedLv(lv);
    const f = floorByLv.get(lv);
    if (f) setLive(`${f.label} 선택. ${TWIN_STATUS[f.status].label}, ${floorSummary(f, unit)}`);
    handleRef.current?.selectFloor(lv, focus);
  };
  const selectRef = useRef(select);
  const selectedLvRef = useRef(selectedLv);
  const modeRef = useRef(mode);
  const neighborsRef = useRef(neighbors);
  const labelsRef = useRef(labels);
  const roadsOnRef = useRef(roadsOn);
  const treesOnRef = useRef(treesOn);
  const planOnRef = useRef(planOn);
  const unitRef = useRef(unit);
  const qualityModeRef = useRef(qualityMode);
  const districtNameRef = useRef(districtName);
  useEffect(() => {
    selectRef.current = select;
    selectedLvRef.current = selectedLv;
    modeRef.current = mode;
    neighborsRef.current = neighbors;
    labelsRef.current = labels;
    roadsOnRef.current = roadsOn;
    treesOnRef.current = treesOn;
    planOnRef.current = planOn;
    unitRef.current = unit;
    qualityModeRef.current = qualityMode;
    districtNameRef.current = districtName;
  });

  // 장면 — 응답이 오면 한 번 만들고, 언마운트 때 전부 해제한다. 3D 코드는 여기서만 받는다.
  useEffect(() => {
    if (!twin || flat || !hostRef.current || twin.ring.length < 3) return;
    const gone = new AbortController(), alive = () => !gone.signal.aborted;
    const host = hostRef.current;
    openTwinScene(host, twin, { id: districtId, name: districtNameRef.current ?? "" }, {
      onSelect: (lv) => selectRef.current(lv, false),
      onEdge: (dir) => setLive(dir > 0 ? "맨 위층입니다" : "맨 아래층입니다"),
      // 층 위 마우스 — 세 줄 요약(층 · 상태 / 전용 · 월 임대 / 클릭 · 더블클릭 안내). 3D 화면 밖으로 나가지 않게 붙인다
      onHover: (hit) => {
        const tip = tipRef.current;
        if (!tip) return;
        if (!hit) { tip.hidden = true; return; }
        const f = hit.floor;
        if (tipA.current) tipA.current.textContent = `${f.label} · ${TWIN_STATUS[f.status].label}`;
        if (tipB.current) tipB.current.textContent = floorSummary(f, unitRef.current);
        if (tipC.current) tipC.current.textContent = f.lv === selectedLvRef.current ? "더블클릭: 이 층으로 가까이" : "클릭: 선택 · 더블클릭: 가까이";
        tip.hidden = false;
        const vw = viewRef.current?.clientWidth ?? 0, vh = viewRef.current?.clientHeight ?? 0;
        let x = hit.x + 14, y = hit.y + 16;
        if (vw && x + tip.offsetWidth > vw - 8) x = Math.max(8, hit.x - tip.offsetWidth - 12);
        if (vh && y + tip.offsetHeight > vh - 8) y = Math.max(8, hit.y - tip.offsetHeight - 12);
        tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      },
      onAzimuth: (deg) => { if (needleRef.current) needleRef.current.style.transform = `rotate(${deg}deg)`; },
      onContextLost: () => { if (alive()) setFlat(true); },
      onQuality: (q) => {
        if (!alive()) return;
        setQuality(q);
        if (q.reason === "slow") showToast("화면이 느려 표준 품질로 바꿨어요. 「표시」에서 고품질로 되돌릴 수 있어요.", 5200);
      },
      onShadow: (note) => { if (alive()) setShadowNote(note); },
      onZoom: (z) => { if (alive()) setZoom(z); },
      onZoomLimit: () => {
        const now = Date.now();
        if (now - lastLimitAt.current < 3000) return;
        lastLimitAt.current = now;
        showToast("고른 층이 화면에 다 보이는 곳까지만 확대됩니다.");
      },
    }, {
      quality: qualityModeRef.current, unit: unitRef.current,
      cover: () => [(toolsRef.current?.offsetTop ?? 0) + (toolsRef.current?.offsetHeight ?? 0), legendRef.current?.offsetHeight ?? 0],
    }, gone.signal).then((handle) => {
      if (!handle) return;
      handleRef.current = handle;
      host.dataset.ready = "1";
      handle.selectFloor(selectedLvRef.current);
      handle.setMode(modeRef.current);
      handle.setNeighbors(neighborsRef.current);
      handle.setLabels(labelsRef.current);
      handle.setRoads(roadsOnRef.current);
      handle.setTrees(treesOnRef.current);
      handle.setPlan(planOnRef.current);
      setCity(!!handle.city);
      setRoadStats(handle.roadStats);
      setTreeCount(handle.trees);
      setQuality(handle.quality());
      setShadowNote(handle.shadowNote);
    }).catch(() => { if (alive()) setFlat(true); });
    return () => {
      gone.abort();
      handleRef.current?.dispose();
      handleRef.current = null;
      setRoadStats(null);
      setShadowNote(null);
      delete host.dataset.ready;
    };
  }, [twin, flat, districtId, showToast]);
  useEffect(() => { handleRef.current?.setMode(mode); }, [mode]);
  useEffect(() => { handleRef.current?.setNeighbors(neighbors); }, [neighbors]);
  useEffect(() => { handleRef.current?.setLabels(labels); }, [labels]);
  useEffect(() => { handleRef.current?.setRoads(roadsOn); }, [roadsOn]);
  useEffect(() => { handleRef.current?.setTrees(treesOn); }, [treesOn]);
  useEffect(() => { handleRef.current?.setPlan(planOn); }, [planOn]);
  useEffect(() => { handleRef.current?.setAreaUnit(unit); }, [unit]);
  // 층 라벨이 화면 도구를 덮지 않게 — 도구 · 층 버튼 · 면적 상자 · 범례 등을 장애물로 넘긴다(바뀐 게 없으면 장면이 무시한다).
  // 개략 배치 줄은 가로로 길어 통째로 넘기면 라벨 자리를 다 막는다 — 안의 단추 · 설명만 넘긴다
  useEffect(() => {
    const tools = Array.from(toolsRef.current?.children ?? []).flatMap((c) => (c.classList.contains("twin3d-intbar") ? Array.from(c.children) : [c]));
    handleRef.current?.setObstacles([...tools, railRef.current, elevRef.current, areaRef.current,
      zoomRef.current, compassRef.current, legendRef.current, hintRef.current]);
  });
  // 도구 줄 · 범례 높이를 CSS 변수로 — 층 버튼 · 레일 · 면적 상자 · 알림이 줄바꿈된 도구 · 범례와 겹치지 않게
  useEffect(() => {
    const view = viewRef.current, tools = toolsRef.current, legend = legendRef.current;
    if (!view || !tools || !legend || typeof ResizeObserver === "undefined") return;
    const put = () => {
      view.style.setProperty("--tools-b", `${Math.round(tools.offsetTop + tools.offsetHeight)}px`);
      view.style.setProperty("--legend-h", `${Math.round(legend.offsetHeight)}px`);
    };
    put();
    const ro = new ResizeObserver(put);
    ro.observe(tools);
    ro.observe(legend);
    return () => ro.disconnect();
  }, [twin, flat]);

  // ── 전체 화면 — 브라우저 전체 화면(3D 화면만)을 먼저, 안 되면(아이폰 등) 대화상자 안에서 최대화 ─────────
  const maxedRef = useRef(maxed);
  useEffect(() => { maxedRef.current = maxed; });
  const toggleFull = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    if (document.fullscreenElement === v) { void document.exitFullscreen?.()?.catch(() => undefined); return; }
    if (maxedRef.current === "css") { setMaxed(null); return; }
    if (typeof v.requestFullscreen === "function" && document.fullscreenEnabled !== false) {
      v.requestFullscreen().then(() => setMaxed("native"), () => setMaxed("css"));
    } else setMaxed("css");
  }, []);
  useEffect(() => {
    const onChange = () => {
      if (document.fullscreenElement && document.fullscreenElement === viewRef.current) setMaxed("native");
      else { fsExitAt.current = Date.now(); setMaxed((m) => (m === "native" ? null : m)); }
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement?.classList.contains("twin3d-view")) void document.exitFullscreen?.()?.catch(() => undefined);
    };
  }, []);

  const title = twin?.name ?? fallback.name;
  const plan2d = !flat && planOn && planView === "2d" && !!selected;
  const nEv = twin ? elevatorsOf(twin) : 0;
  const roadName = twin?.road_check?.found ? twin.road_check.name : null;
  const vacantFloors = twin?.floors.filter((f) => isVacantStatus(f.status)) ?? [];
  const hasFloorBasis = !!twin?.floors.some((f) => f.status !== "unknown");
  const energyJibun = jibunOfBuilding(twin?.id ?? buildingId);
  const qualityNow = quality ? (quality.level === "high" ? "고품질" : "표준") : null;
  const notes = NOTES[city ? "city" : "classic"];
  const viewFile = planOn ? (planView === "2d" ? "평면2D" : "내부3D") : MODES.find((m) => m.key === mode)!.file;

  // ── 범례 — 외관 · 공실만 강조 = 상태 색, 층 분리 = 상태 + 개략 칸, 개략 배치(내부 3D · 평면 2D) = 칸 기호 ─────────
  const statusItems: LegendItem[] = LEGEND.map((k) => ({ text: TWIN_STATUS[k].label, color: TWIN_STATUS[k].color, vac: TWIN_STATUS[k].vac, title: TWIN_STATUS[k].rule }));
  const planItems = (f: TwinFloor | null): LegendItem[] => {
    const vac = !!f && isVacantStatus(f.status);
    const multi = !!twin && twin.floors_above + twin.floors_below > 1;
    return [
      f && (f.units?.length ?? 0) > 0 ? { text: "호실(전용)", color: KEY.unit, cls: "k-unit" }
        : { text: "임대 공간(전용 추정)", ...(vac ? { color: TWIN_STATUS[f!.status].color, vac: TWIN_STATUS[f!.status].vac } : { color: KEY.unit, cls: "k-lease" }) },
      { text: "공용(화장실·복도 등)", color: KEY.common, cls: "k-common" },
      ...(multi ? [{ text: "계단", color: KEY.stair, cls: "k-stair" }] : []),
      ...(nEv > 0 ? [{ text: "승강기(대장 대수)", color: KEY.ev, cls: "k-ev" }] : []),
      ...(front ? [{ text: "전면(도로 쪽)", color: KEY.front, cls: "k-front" }] : []),
      ...(!f || f.lv > 0 ? [{ text: "창(표현용)", color: KEY.window, cls: "k-window" }] : []),
      ...(!f || f.lv !== 1 || front ? [{ text: "출입구(개략)", color: KEY.entry, cls: "k-entry" }] : []),
    ];
  };
  const treeItems: LegendItem[] = !flat && treeCount > 0 && treesOn && (roadsOn || city) && !planOn && !(city && mode === "vacant") ? [{ text: `${notes.trees}(표현용)`, color: KEY.tree, cls: "k-tree" }] : [];
  const legendKind = flat ? "status" : planOn && selected ? "plan" : mode === "exploded" ? "split" : "status";
  const legendItems: LegendItem[] = legendKind === "plan" ? planItems(selected)
    : legendKind === "split" ? [...statusItems, ...planItems(null).filter((i) => i.cls !== "k-window"), ...treeItems]
      : [...statusItems, ...treeItems];
  const legendNote = legendKind === "plan" ? PLAN_NOTE : legendKind === "split" ? notes.split : notes.shape;

  /** 새 장면은 도로를 꺼도 주변 건물 · 공원이 OSM 이다 */
  const drawsOsm = city || (roadsOn && (twin?.roads?.length ?? 0) > 0);

  // ── 이미지 저장 — 지금 화면 + 라벨 + 아래 줄(건물 · 형상 근거 · 표현용 · 그림자 근거 · 도로 출처 · 날짜) + 범례 ─────────
  const saveImage = () => {
    if (plan2d) { planApi.current?.save("png"); return; }
    const h = handleRef.current;
    if (!h || !twin) return;
    const day = today();
    const footer = [
      [title, twin.road_addr].filter(Boolean).join(" · "),
      `${notes.shape}${asOf(twin) ? ` · 공실 판정 기준일 ${asOf(twin)}` : ""} · 현장 미확인`,
      notes.decor,
      ...(shadowNote ? [shadowNote] : []),
      ...(drawsOsm ? [notes.osm] : []),
      `PlaceOS 3D 트윈 · ${selected ? `${selected.label} · ` : ""}${viewFile} · ${day} 저장`,
    ];
    const url = h.snapshot({ footer, legend: legendItems.map((i) => ({ color: i.color, text: i.text, vac: i.vac })) });
    if (!url) { showToast("이 기기에서는 이미지를 만들지 못했습니다."); return; }
    const a = document.createElement("a");
    a.href = url;
    a.download = `PlaceOS_${safeName(title ?? "건물")}_${selected?.label ?? "건물"}_${viewFile}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast("이미지를 저장했습니다. 라벨 · 범례 · 출처가 함께 들어갑니다.");
    setLive("이미지를 저장했습니다");
  };
  const pickUnit = (u: TwinAreaUnit) => { setUnit(u); writePref(UNIT_KEY, u); };
  const pickQuality = (m: TwinQualityMode) => {
    setQualityMode(m);
    writePref(QUALITY_KEY, m);
    handleRef.current?.setQuality(m);
  };
  const pickMode = (m: TwinMode) => {
    setMode(m);
    if (planOn) setPlanOn(false);   // 보기 방식을 고르면 개략 배치에서 나온다(개략 배치는 보기 방식 위에 겹친다)
  };
  const openPlan = (v: PlanView) => { setPlanView(v); setPlanOn(true); setLive(v === "2d" ? "평면 2D" : "내부 3D"); };
  const togglePlan = () => { const on = !planOn; setPlanOn(on); setLive(on ? `개략 배치 켬 · ${planView === "2d" ? "평면 2D" : "내부 3D"}` : "개략 배치 끔"); };
  const say = (what: string, on: boolean) => setLive(`${what} ${on ? "켬" : "끔"}`);
  const resetView = () => { if (plan2d) planApi.current?.fit(); else handleRef.current?.resetView(); };

  // 단축키 — 글자 · 숫자 키는 대화상자 어디서나(입력칸 · 보조키 제외), 화살표 · PageUp/Down · Home 은 3D 화면에 초점이 있을 때만.
  // ↑↓ = 위층 · 아래층(Shift 를 같이 누르면 기울이기), ←→ = 돌리기. 평면 2D 에서는 + − R 이 평면에 간다.
  const onShortcut = (e: React.KeyboardEvent) => {
    if (!twin || e.altKey || e.ctrlKey || e.metaKey || isEditableTarget(e.target)) return;
    const k = keyOf(e);
    if (k === "U") { e.preventDefault(); pickUnit(unit === "m2" ? "py" : "m2"); setLive(unit === "m2" ? "평으로 보기" : "제곱미터로 보기"); return; }
    if (flat) return;
    const onCanvas = e.target === hostRef.current;
    const run = (fn: () => void) => { e.preventDefault(); fn(); };
    const hasFloors = twin.floors.length > 0;
    switch (k) {
      case "1": case "2": case "3": return run(() => pickMode(MODES[Number(k) - 1].key));
      case "I": if (hasFloors) run(togglePlan); return;
      case "D": if (hasFloors) run(() => (planOn && planView === "2d" ? openPlan("3d") : openPlan("2d"))); return;
      case "R": return run(resetView);
      case "F": return run(toggleFull);
      case "S": return run(saveImage);
      case "N": return run(() => { setNeighbors((v) => !v); say("주변 건물", !neighbors); });
      case "T": if (treeCount > 0) run(() => { setTreesOn((v) => !v); say(notes.trees, !treesOn); }); return;
      case "L": return run(() => { setLabels((v) => !v); say("층 라벨", !labels); });
      case "?": return run(() => setPop((p) => (p === "help" ? null : "help")));
      default: break;
    }
    if (e.key === "+" || e.key === "=" || e.key === "-" || e.key === "_") {
      const zin = e.key === "+" || e.key === "=";
      if (plan2d) return run(() => planApi.current?.zoom(zin ? 1.4 : 1 / 1.4));
      if (!onCanvas) return run(() => (zin ? handleRef.current?.zoomIn() : handleRef.current?.zoomOut()));
    }
    if (!onCanvas) return;
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.shiftKey) {
      e.preventDefault();
      handleRef.current?.handleKey(e.key === "ArrowUp" ? "PageUp" : "PageDown");
      return;
    }
    if (handleRef.current?.handleKey(e.key)) e.preventDefault();
  };
  // Esc 는 한 겹씩 — 안내 창 → 대화상자 안 최대화 → (MapShell 이) 대화상자. 브라우저 전체 화면은 브라우저가 Esc 로 끝낸다 —
  // 그 Esc 가 페이지로 와도 대화상자까지 닫지 않게 막는다(전체 화면 중 · 막 끝낸 직후).
  const onBoxKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      if (isEditableTarget(e.target)) return;
      if (pop) { e.stopPropagation(); closePop(true); return; }
      if (maxed === "css") { e.stopPropagation(); setMaxed(null); return; }
      if (document.fullscreenElement || Date.now() - fsExitAt.current < 500) { e.stopPropagation(); return; }
      return;
    }
    if (e.key === "Tab") { onTrapTab(e); return; }
    onShortcut(e);
  };

  return createPortal(
    <div className="twin3d-modal" onClick={onClose}>
      <div className="twin3d-box" role="dialog" aria-modal="true" aria-label={`${title} 3D 트윈`} ref={boxRef}
        onClick={(e) => e.stopPropagation()} onKeyDown={onBoxKey}>
        <div className="twin3d-head">
          <div className="twin3d-title">
            <h2>{title}</h2>
            <p>{[twin?.road_addr, districtName].filter(Boolean).join(" · ")}</p>
          </div>
          {twin && <TwinKpis twin={twin} unit={unit} />}
          <div className="twin3d-head-tools">
            {twin && (
              <div className="twin3d-seg twin3d-unit" role="group" aria-label="면적 단위">
                <button type="button" aria-pressed={unit === "m2"} onClick={() => pickUnit("m2")}>㎡</button>
                <button type="button" aria-pressed={unit === "py"} onClick={() => pickUnit("py")}>평</button>
              </div>
            )}
            <button type="button" ref={closeRef} className="twin3d-close" aria-label="3D 트윈 닫기" onClick={onClose}>✕</button>
          </div>
        </div>
        {twin === undefined && <div className="twin3d-status" role="status">트윈 자료를 불러오는 중…</div>}
        {twin === null && (
          <div className="twin3d-status" role="status">
            <span className="value-absent">자료 없음</span> — 이 건물의 트윈 자료가 없습니다. 2D 층 근거로 보여 드립니다.
            <div className="twin3d-flat"><FloorStack b={fallback} /></div>
          </div>
        )}
        {twin && (
          <div className="twin3d-grid">
            <aside className="twin3d-left" aria-label="층별 현황과 건물 정보">
              {/* 층별 현황 — 빈 층 목록을 겸한다(빈 층은 연두, 추정이면 빗금 · 월 임대 추정, 누르면 3D 에서 고른다) */}
              <section className="twin3d-sec" aria-label="층별 현황">
                <h3 className="twin3d-sec-head">
                  <span>층별 현황</span>
                  {vacantFloors.length > 0 && <span className="twin3d-count">빈 층 {vacantFloors.length}</span>}
                  <small>누르면 3D에서 선택</small>
                </h3>
                {vacantFloors.length === 0 && (
                  <p className="twin3d-note twin3d-fs-none">{twin.vac_class === "unknown" ? "근거가 없어 판정하지 않은 건물입니다. 비었다는 뜻이 아닙니다."
                    : !hasFloorBasis ? "호실·점포 수로는 빈 곳이 있어 보이지만 층 근거가 없어 어느 층인지 판정하지 못했습니다. 집합건물에서 흔합니다."
                      : "매물 목록에 오른 빈 층이 없습니다."}</p>
                )}
                <FloorStatusStack floors={twin.floors} selectedLv={selectedLv} unit={unit} onPick={(lv) => select(lv)} />
                {twin.floors.length > 0 && <p className="twin3d-note twin3d-fs-key">막대 길이 = 층 바닥면적(대장) · 연두 = 빈 층(빗금은 추정) · 금액은 월 임대 추정</p>}
              </section>
              <section className="twin3d-sec">
                <h3>건물 정보</h3>
                <dl className="twin3d-dl">
                  <dt>층수</dt>
                  <dd>지상 {twin.floors_above}층{twin.floors_below ? ` · 지하 ${twin.floors_below}층` : ""} <EvidenceBadge kind="실측" />
                    {twin.floors_conflict && <small> 층수 원천이 서로 달라 큰 값으로 그렸습니다</small>}</dd>
                  <dt>높이</dt>
                  <dd>{twin.height_m != null ? `${twin.height_m}m` : <span className="value-absent">자료 없음</span>} <EvidenceBadge kind={twin.height_source === "vworld" ? "실측" : "추정"} />
                    <small>{twin.height_source === "vworld" ? " V-World" : " 층수 × 3.3m"}</small></dd>
                  <dt>사용승인</dt>
                  <dd>{ymd(twin.approval_date) ?? <span className="value-absent">자료 없음</span>}</dd>
                  <dt>승강기</dt>
                  <dd>{twin.ledger_live?.status === "ok" && twin.ledger_live.elevators
                    ? <>승용 {twin.ledger_live.elevators.passenger} · 비상용 {twin.ledger_live.elevators.emergency}대 <EvidenceBadge kind="실측" /><small> 건축물대장 표제부(실시간){(twin.ledger_live.title?.n_titles ?? 0) > 1 ? " · 같은 지번 주건축물 기준" : ""}</small></>
                    : <><span className="value-absent">자료 없음</span><small> {ledgerNote(twin.ledger_live)}</small></>}</dd>
                  {twin.road_check?.found && <>
                    <dt>도로</dt>
                    <dd>{twin.road_check.name} {twin.road_check.ok ? "바로 앞" : "— 멀리 떨어짐(좌표 · 주소 확인)"}
                      <small> 건물에서 도로 가장자리까지 {twin.road_check.gap_m}m · OSM</small></dd>
                  </>}
                  {twin.lot_buildings && twin.lot_buildings > 1 ? <><dt>같은 지번</dt><dd>건물 {twin.lot_buildings}동</dd></> : null}
                  {/* 건물 에너지(2026-11-09) — 값은 싣지 않고 공공데이터포털 링크와 찾을 지번만. 월 사용량 0 · 급감은 공실에 가까운 신호다 */}
                  <dt>에너지 사용량</dt>
                  <dd>
                    <a href={ENERGY_LINKS.gas} target="_blank" rel="noopener noreferrer">가스 사용량(지번별 · 월별) ↗<span className="sr-only">(새 창)</span></a>{" · "}
                    <a href={ENERGY_LINKS.electricity} target="_blank" rel="noopener noreferrer">전기 ↗<span className="sr-only">(새 창)</span></a>
                    <small> 국토교통부 건물에너지 · 공공데이터포털 파일(전국 내려받기). 이 건물 월별 값은 아래 「월별 가스 사용량」(실시간)
                      {energyJibun ? <> · 이 건물 지번: <span className="num">{jibunLabel(energyJibun)}</span></> : null}.
                      {" "}단독주택 · 200세대 미만 공동주택은 없고, 집합건물은 지번 합계라 호실을 가를 수 없습니다.</small>
                  </dd>
                </dl>
              </section>
              <details className="twin3d-notes">
                <summary>이 화면의 한계</summary>
                <ul>{[...twin.notes, notes.decor].map((n) => <li key={n}>{n}</li>)}</ul>
              </details>
              <section className="twin3d-sec" aria-label="월별 가스 사용량">
                <h3>월별 가스 사용량</h3>
                <EnergySection buildingId={twin.id ?? buildingId} />
              </section>
              <RoadCheckSection name={title ?? "건물"} lat={twin.lat} lng={twin.lng} check={twin.road_check} source={twin.roads_source}
                roadCount={twin.roads?.length ?? 0} stats={flat ? null : roadStats} sceneOff={flat}
                roadsOn={roadsOn} onToggle={setRoadsOn} error={twin.roads_error} />
              <section className="twin3d-sec" aria-label="공실률 기준별 표">
                <h3>공실률은 기준마다 다릅니다</h3>
                {twin.range.min === null
                  ? <p className="twin3d-note"><span className="value-absent">자료 없음</span> — 상업층 판정 근거가 없습니다.</p>
                  : <>
                      <p className="twin3d-range num">{twin.range.min === twin.range.max ? `${twin.range.min}%` : `${twin.range.min}% ~ ${twin.range.max}%`} <EvidenceBadge kind="계산" /></p>
                      <table className="twin3d-stats">
                        <thead><tr><th scope="col">기준</th><th scope="col">공실/전체</th><th scope="col">공실률</th></tr></thead>
                        <tbody>
                          {twin.vacancy_stats.map((s) => (
                            <tr key={s.basis} title={s.note}>
                              <th scope="row">{s.label}</th>
                              <td className="num">{s.vacant.toLocaleString("ko-KR")}/{s.total.toLocaleString("ko-KR")}</td>
                              <td className="num">{s.rate_pct != null ? `${s.rate_pct}%` : "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p className="twin3d-note">판정 스냅샷{asOf(twin) ? ` · 기준일 ${asOf(twin)}` : ""}. 현장 라벨이 없어 정확도는 검정하지 못했습니다.</p>
                    </>}
              </section>
            </aside>

            <div className={`twin3d-view${maxed === "css" ? " is-max" : ""}${plan2d ? " is-2d" : ""}${planOn ? " is-plan" : ""}`} ref={viewRef}>
              {!flat
                ? <div className="twin3d-canvas" ref={hostRef} tabIndex={0} data-testid="twin-canvas"
                    role="application"
                    aria-label={`${title} 3D 장면. 좌우 화살표로 돌리고 위아래 화살표로 층을 옮깁니다(Shift 와 같이 누르면 기울이기). 플러스·마이너스로 확대, Home 이나 R 로 처음 시점. 1·2·3 보기 방식, I 개략 배치, D 평면 2D, F 전체 화면, S 이미지 저장, 물음표로 단축키를 봅니다.`} />
                : (
                  <div className="twin3d-flat" role="status">
                    <p className="twin3d-note">이 기기에서는 3D 를 그릴 수 없어 2D 층 목록으로 보여 드립니다.</p>
                    <FloorStack b={fallback} />
                  </div>
                )}
              {!flat && (
                <div className="twin3d-tip" ref={tipRef} hidden>
                  <b ref={tipA} /><span ref={tipB} /><small ref={tipC} />
                </div>
              )}
              {plan2d && selected && (
                <div className="twin3d-plan2d">
                  <FloorPlanViewer key={selected.lv} twin={twin} floor={selected} overlays={overlays} apiRef={planApi} onNotice={showToast} />
                </div>
              )}
              {!flat && !planOn && mode === "vacant" && vacantFloors.length === 0 && <div className="twin3d-hint" ref={hintRef} role="status">빈 층으로 판정된 층이 없습니다{hasFloorBasis ? "" : " — 층 근거가 없습니다"}.</div>}
              {!flat && (
                <div className="twin3d-tools" ref={toolsRef}>
                  {!planOn && (
                    <div className="twin3d-seg" role="group" aria-label="보기 모드">
                      {MODES.map((m) => <button key={m.key} type="button" aria-pressed={mode === m.key} title={`${m.label} (${m.kbd})`} onClick={() => pickMode(m.key)}>{m.label}</button>)}
                    </div>
                  )}
                  <button type="button" className="twin3d-tbtn is-plan" aria-pressed={planOn} title={twin.floors.length ? "개략 배치 (I)" : "층 자료가 없어 개략 배치를 그릴 수 없습니다"}
                    disabled={!twin.floors.length} onClick={togglePlan}>
                    <Icon d="M4 5h16v14H4zM4 12h8M12 5v14" /><span>개략 배치</span>
                  </button>
                  <div className="twin3d-popwrap" ref={showWrapRef}>
                    <button type="button" className="twin3d-tbtn" ref={showBtnRef} aria-expanded={pop === "show"} aria-controls={showPopId}
                      onClick={() => setPop((p) => (p === "show" ? null : "show"))}>
                      <Icon d="M12 4l8 4-8 4-8-4 8-4zM4 12l8 4 8-4M4 16l8 4 8-4" /><span>표시</span>
                    </button>
                    <div className="twin3d-pop is-show" id={showPopId} ref={showPopRef} role="group" aria-label="표시 옵션" hidden={pop !== "show"}>
                      <h3>표시</h3>
                      <ul className="twin3d-switches">
                        <SwitchRow on={neighbors} onToggle={() => setNeighbors((v) => !v)} label="주변 건물" sub={notes.neighbors} kbd="N" />
                        {treeCount > 0 && (
                          <SwitchRow on={treesOn} onToggle={() => setTreesOn((v) => !v)} label={`${notes.trees}(표현용)`} kbd="T"
                            sub={city ? "자리와 모양은 그린 것" : roadsOn ? `${roadName ?? "주소 도로"} 보도 · 건물 앞은 비움` : "3D 도로를 끄면 가로수도 숨습니다"} />
                        )}
                        <SwitchRow on={labels} onToggle={() => setLabels((v) => !v)} label="층 라벨" sub="층 이름 · 상태(좁은 화면은 층 이름만)" kbd="L" />
                      </ul>
                      <h3>렌더링 품질</h3>
                      <div className="twin3d-seg" role="group" aria-label="품질 고르기">
                        {QUALITIES.map((q) => (
                          <button key={q.key} type="button" aria-pressed={qualityMode === q.key} onClick={() => pickQuality(q.key)}>{q.label}</button>
                        ))}
                      </div>
                      <p className="twin3d-note">지금: {qualityNow ?? "—"} · {qualityMode === "auto" ? `자동${quality?.reason === "slow" ? "(느려서 낮춤)" : ""}` : "직접 고름"}
                        {quality && !quality.supportsHigh ? " · 이 기기는 고품질을 그릴 수 없어 표준으로 그립니다" : ""}</p>
                      <p className="twin3d-note">{notes.quality}</p>
                    </div>
                  </div>
                  {planOn && selected && (
                    <div className="twin3d-intbar">
                      <div className="twin3d-seg is-int" role="group" aria-label="개략 배치 보기 방식">
                        <button type="button" aria-pressed={planView === "3d"} onClick={() => openPlan("3d")}>내부 3D</button>
                        <button type="button" aria-pressed={planView === "2d"} onClick={() => openPlan("2d")}>평면 2D</button>
                      </div>
                      <p className="twin3d-intcap">{selected.label} {planView === "3d" ? notes.inside : `평면 · ${front ? "도로 쪽이 아래" : "위쪽이 북"}`} · 출입구·자리는 개략</p>
                    </div>
                  )}
                </div>
              )}
              {!flat && (
                <div className="twin3d-rail" role="group" aria-label="화면 도구" ref={railRef}>
                  <button type="button" aria-label={maxed ? "전체 화면 끝내기" : "전체 화면"} title="전체 화면 (F)" aria-pressed={!!maxed} onClick={toggleFull}>
                    <Icon d={maxed ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} />
                  </button>
                  <button type="button" aria-label="이미지 저장" title={plan2d ? "평면 PNG 저장 (S)" : "이미지 저장 (S)"} onClick={saveImage}>
                    <Icon d="M12 4v11M7 10l5 5 5-5M5 19h14" />
                  </button>
                  {!plan2d && (
                    <button type="button" aria-label="시점 초기화" title="시점 초기화 (R)" onClick={resetView}>
                      <Icon d="M4 11l8-7 8 7M6 10v10h12V10" />
                    </button>
                  )}
                  <div className="twin3d-popwrap" ref={helpWrapRef}>
                    <button type="button" ref={helpBtnRef} aria-label="단축키" title="단축키 (?)" aria-expanded={pop === "help"} aria-controls={helpPopId}
                      onClick={() => setPop((p) => (p === "help" ? null : "help"))}>
                      <Icon d="M5 7h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM7 11h.01M11 11h.01M15 11h.01M8 14h8" />
                    </button>
                    <div className="twin3d-pop is-help" id={helpPopId} role="group" aria-label="단축키 안내" hidden={pop !== "help"}>
                      <h3>조작 · 단축키</h3>
                      <dl className="twin3d-keys">
                        <dt>끌기</dt><dd>돌리기 · 오른쪽 끌기(두 손가락)는 옮기기</dd>
                        <dt>휠 · 집기</dt><dd>확대 · 축소</dd>
                        <dt>더블클릭</dt><dd>그 층으로 가까이</dd>
                        <dt><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></dt><dd>외관 · 층 분리 · 공실만 강조</dd>
                        <dt><kbd>I</kbd> <kbd>D</kbd></dt><dd>개략 배치(내부 3D) · 평면 2D</dd>
                        <dt><kbd>↑</kbd> <kbd>↓</kbd></dt><dd>위층 · 아래층(PageUp · PageDown 도)</dd>
                        <dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>돌리기 · <kbd>Shift</kbd>+<kbd>↑</kbd><kbd>↓</kbd> 기울이기</dd>
                        <dt><kbd>+</kbd> <kbd>−</kbd></dt><dd>확대 · 축소(평면 2D 에서는 평면)</dd>
                        <dt><kbd>Home</kbd> <kbd>R</kbd></dt><dd>처음 시점(평면 2D 에서는 맞춤)</dd>
                        <dt><kbd>F</kbd> <kbd>S</kbd></dt><dd>전체 화면 · 이미지 저장</dd>
                        <dt><kbd>U</kbd></dt><dd>㎡ · 평 바꾸기</dd>
                        <dt><kbd>N</kbd> <kbd>T</kbd> <kbd>L</kbd></dt><dd>주변 건물 · {notes.trees} · 층 라벨</dd>
                        <dt><kbd>?</kbd></dt><dd>이 안내</dd>
                        <dt><kbd>Esc</kbd></dt><dd>안내 · 전체 화면 닫기 → 창 닫기</dd>
                      </dl>
                      <p className="twin3d-note">층을 더블클릭하면 그 층으로 가까이 갑니다. 층 위에 마우스를 올리면 요약이 보입니다.</p>
                      <p className="twin3d-note">화살표 키는 3D 화면을 한 번 누른 뒤 씁니다. 글자 키는 입력칸 밖이면 어디서나 됩니다.{notes.zoom}</p>
                    </div>
                  </div>
                </div>
              )}
              <div className="twin3d-elev" role="group" aria-label="층 이동" ref={elevRef}>
                {twin.floors.map((f) => (
                  <button key={f.lv} type="button" aria-pressed={f.lv === selectedLv} aria-label={`${f.label} ${TWIN_STATUS[f.status].label}`} onClick={() => select(f.lv)}>
                    <span className="twin3d-badge" data-vac={TWIN_STATUS[f.status].vac} aria-hidden />{f.label}
                  </button>
                ))}
              </div>
              {!flat && !plan2d && selected && (
                <FloorAreaBox floor={selected} unit={unit} boxRef={areaRef} entry={planOn ? entryText(selected.lv, front?.name, nEv) : undefined} />
              )}
              {!flat && !plan2d && (
                <div className="twin3d-zoom" role="group" aria-label="확대 · 축소" ref={zoomRef}>
                  <button type="button" aria-label="확대" title="확대 (+)" aria-disabled={zoom.atMin} onClick={() => handleRef.current?.zoomIn()}>
                    <Icon d="M12 5v14M5 12h14" />
                  </button>
                  <button type="button" aria-label="축소" title="축소 (−)" aria-disabled={zoom.atMax} onClick={() => { if (!zoom.atMax) handleRef.current?.zoomOut(); }}>
                    <Icon d="M5 12h14" />
                  </button>
                </div>
              )}
              {!flat && !plan2d && <div className="twin3d-compass" title="위쪽 바늘이 진북입니다" aria-hidden ref={compassRef}><span ref={needleRef}><i>N</i></span></div>}
              <div className={`twin3d-legend${legendOpen ? " is-open" : ""}`} ref={legendRef}>
                <button type="button" className="twin3d-legend-btn" aria-expanded={legendOpen} aria-controls={legendId} onClick={() => setLegendOpen((v) => !v)}>범례</button>
                <div className="twin3d-legend-body" id={legendId}>
                  {legendItems.map((it) => (
                    <span key={it.text} title={it.title}><i className={it.cls} data-vac={it.vac} style={{ "--k": it.color } as React.CSSProperties} />{it.text}</span>
                  ))}
                  <em>{legendNote}</em>
                  {!flat && legendKind !== "plan" && (city || (twin.roads?.length ?? 0) > 0) && <em className="twin3d-osm">{notes.osm}</em>}
                  {!flat && legendKind !== "plan" && shadowNote && <em className="twin3d-sun">{shadowNote}</em>}
                </div>
              </div>
              {!flat && <div className={`twin3d-toast${toast ? " is-on" : ""}`} role="status" aria-live="polite">{toast ?? ""}</div>}
              <div className="sr-only" aria-live="polite">{live}</div>
            </div>

            <aside className="twin3d-right" aria-label="선택한 층">
              {selected
                ? <FloorDetail twin={twin} floor={selected} districtId={districtId} onReview={onReview} onOpenStreet={onOpenStreet} unit={unit}
                    front={front} overlays={overlays} plan={planOn && !flat ? planView : null} onOpenPlan={openPlan} showPlanLinks={!flat} />
                : <p className="twin3d-note">층을 고르세요.</p>}
            </aside>

            {/* 캔버스 대체 표 — 스크린리더는 층 상태를 여기서 읽는다 */}
            <table className="sr-only">
              <caption>층별 상태</caption>
              <thead><tr><th>층</th><th>상태</th><th>면적</th></tr></thead>
              <tbody>{twin.floors.map((f) => <tr key={f.lv}><td>{f.label}</td><td>{TWIN_STATUS[f.status].label}</td><td>{f.area_m2 != null ? `${f.area_m2}㎡` : "자료 없음"}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
