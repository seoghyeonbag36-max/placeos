/**
 * 건물 3D 트윈 대화상자(Case 2). 이 파일은 three 를 import 하지 않는다 — 장면은 `TwinScene` 을 동적으로 불러온다.
 * WebGL 이 안 되면 2D 층 스택으로 내려가고 목록·층 버튼·선택 층 패널은 그대로 산다.
 *
 * 2026-12-04 화면 고도화(사용자 「B 로 진행해서 배포」 — 검증한 시안을 운영에 반영) — **더하기만 했다**(기존 칸 · 버튼 · 문구 그대로):
 * 머리 핵심 요약(빈 층 · 공실 전용 합계 · 월 임대 합계 · 판정 기준일) · ㎡/평 전환 · 왼쪽 「층별 현황」 · 3D 화면 도구(전체 화면 ·
 * 이미지 저장 · 단축키 안내 · 확대/축소 · 화질) · 알림. 시안의 「개선/현재」 비교와 변경 사항 목록은 옮기지 않았다(시안 전용).
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FloorStack } from "@/components/BuildingViewer";
import EvidenceBadge from "@/components/EvidenceBadge";
import type { ViewerBuilding } from "@/components/buildingFloors";
import { getBuildingTwin, type BuildingTwin, type TwinFloor } from "@/lib/api";
import { kakaoRoadviewUrl } from "@/lib/externalMap";
import { addStop, hasStop, removeStop } from "@/lib/journeyState";
import { isEditableTarget } from "@/lib/keyboard";
import { ledgerNote } from "@/lib/twinLedger";
import { ENERGY_LINKS, jibunLabel, jibunOfBuilding } from "@/lib/twinEnergy";
import { STORE_STATE_LABEL, storesNote, unitStoreState } from "@/lib/twinStores";
import { areaSummary, isVacantStatus, TWIN_STATUS } from "@/lib/twinGeometry";
import OwnerFloorPlan from "./OwnerFloorPlan";
import { useRecordCapture } from "@/lib/workspaceRecords";
import HistoryTimeline from "./HistoryTimeline";
import RoadCheckSection from "./RoadCheckSection";
import EnergySection from "./EnergySection";
import type { TwinAreaUnit, TwinMode, TwinQualityInfo, TwinQualityMode, TwinSceneHandle } from "./TwinScene";
import type { RoadLayerStats } from "./twinRoads";
import "./BuildingTwinDialog.css";

const MODES: { key: TwinMode; label: string }[] = [
  { key: "exterior", label: "외관" }, { key: "exploded", label: "층 분리" }, { key: "vacant", label: "공실만 강조" },
];
const QUALITIES: { key: TwinQualityMode; label: string }[] = [
  { key: "auto", label: "자동" }, { key: "high", label: "고품질" }, { key: "standard", label: "표준" },
];
const LEGEND = ["vacant_confirmed", "vacant_probable", "occupied", "uncertain", "noncom", "unknown"] as const;
const PY = 3.305785;
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]';
const UNIT_KEY = "placeos.twin.unit";
const QUALITY_KEY = "placeos.twin.quality";
const OSM_NOTE = "도로: © OpenStreetMap 기여자 (ODbL) · 폭은 추정";
const SHAPE_NOTE = "형상: V-World 외곽선 · 층수: 대장 · 창호·내부는 실측 아님";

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
/** IME(한글 자판)가 켜져 있어도 같은 키로 — 글자 키는 물리 키(code)로 본다 */
const keyOf = (e: React.KeyboardEvent) => (/^Key[A-Z]$/.test(e.code ?? "") ? e.code.slice(3) : e.key.length === 1 ? e.key.toUpperCase() : e.key);

export interface BuildingTwinDialogProps {
  buildingId: string; districtId: string; districtName?: string;
  /** WebGL 실패 때 그릴 2D 층 스택 입력 */
  fallback: ViewerBuilding;
  onClose: () => void;
  onReview?: (floor: TwinFloor | null, twin: BuildingTwin) => void;
  /** 거리뷰·층별 화면을 열 수 있으면 넘긴다. 없으면 카카오 로드뷰 링크로 길을 남긴다. */
  onOpenStreet?: () => void;
}

function FloorDetail({ twin, floor, districtId, onReview, onOpenStreet, unit }: { twin: BuildingTwin; floor: TwinFloor; unit: TwinAreaUnit } & Pick<BuildingTwinDialogProps, "districtId" | "onReview" | "onOpenStreet">) {
  const stopKey = { buildingId: twin.id ?? "", floorUnitId: floor.unit_id ?? undefined };
  const [, refreshSaved] = useState(0);
  const saved = hasStop(stopKey);
  const meta = TWIN_STATUS[floor.status];
  const vacant = isVacantStatus(floor.status);
  const areas = areaSummary(floor.units);
  const ledgerFloor = twin.ledger_live?.status === "ok" ? twin.ledger_live.floors?.[String(floor.lv)] ?? null : null;
  const unitArea = areas.excl;
  // 상가정보 대조(2026-11-09) — 응답에 stores_live 가 있을 때만 열을 단다(옛 응답 · 대조 전에는 없다)
  const storesLive = twin.stores_live ?? null;
  // 호수가 있는 점포가 하나도 없으면 열을 달지 않는다 — 전부 「—」인 열은 정보가 없다(2026-11-09 프로덕션: 15개 건물 1,803곳 호수 0)
  const storeCol = !!storesLive && storesLive.has_ho && storesLive.n_with_ho > 0;
  const floorStores = floor.stores ?? [];
  const nMatched = (floor.units ?? []).filter((u) => u.store).length;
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
        <span className="twin3d-badge" style={{ background: meta.color }} aria-hidden />
        <h3>{floor.label} · {meta.label}</h3>
      </div>
      <p className="twin3d-note">{meta.rule}</p>
      <p className="twin3d-note">근거: 상가정보 점포 대조 · 현장 미확인{asOf(twin) ? ` · 기준일 ${asOf(twin)}` : ""}</p>
      <dl className="twin3d-dl">
        {/* 전용면적과 층 바닥면적은 따로 적는다(2026-11-08) — 전용면적은 전유부(전유) 값뿐이고 지어내지 않는다 */}
        <dt>전용면적</dt>
        <dd>{unitArea > 0
          ? <><b className="num">{areaMain(unitArea, unit)}</b> ({areaSub(unitArea, unit)}) <EvidenceBadge kind="실측" /><small> 전유부 {floor.units?.length ?? 0}호실 합</small></>
          : floor.excl_est
            ? <><b className="num">약 {areaMain(floor.excl_est.m2, unit)}</b> ({areaSub(floor.excl_est.m2, unit)} · {rangeText(floor.excl_est.low, floor.excl_est.high, unit)}) <EvidenceBadge kind="추정" />
                <small> 일반건축물이라 대장에 전용면적이 없어 층 바닥면적 × {(floor.excl_est.ratio * 100).toFixed(1)}%로 추정했습니다. 근거: {floor.excl_est.basis}</small></>
            : <><span className="value-absent">자료 없음</span><small> 전유부가 없는 층(일반건축물)이라 대장에 전용면적이 없습니다</small></>}</dd>
        {areas.contract != null && <>
          <dt>계약면적</dt>
          <dd><b className="num">{areaMain(areas.contract, unit)}</b> ({areaSub(areas.contract, unit)}) <EvidenceBadge kind="계산" />
            <small> 전용 + 공용 {areaMain(areas.pub, unit)} · 전용률 {areas.ratio}%{areas.nPub < areas.n ? ` · ${areas.nPub}/${areas.n}호실 기준` : ""} · 전유공용면적</small></dd>
        </>}
        <dt>층 바닥면적</dt>
        <dd>{floor.area_m2
          ? <><b className="num">{areaMain(floor.area_m2, unit)}</b> ({areaSub(floor.area_m2, unit)}) <EvidenceBadge kind="실측" /><small> {floor.area_source ?? "대장 층별개요"} · 계단·화장실 등 공용 포함</small></>
          : <span className="value-absent">자료 없음</span>}</dd>
        <dt>용도</dt>
        <dd>{floor.purps ?? <span className="value-absent">자료 없음</span>}</dd>
        {ledgerFloor && ledgerFloor.parts.length > 0 && <>
          <dt>대장 층별 용도</dt>
          <dd>{ledgerFloor.parts.slice(0, 6).map((p, i) => (
            <span key={i}>{i ? " · " : ""}{p.etc ?? p.purps ?? "용도 미상"} <span className="num">{p.area_m2.toLocaleString("ko-KR")}㎡</span></span>
          ))}{ledgerFloor.parts.length > 6 ? ` 외 ${ledgerFloor.parts.length - 6}행` : ""} <EvidenceBadge kind="실측" /><small> 건축물대장 층별개요(실시간)</small></dd>
        </>}
        {(vacant || floor.status === "uncertain") && <>
          <dt>월 임대 추정</dt>
          <dd>{floor.rent_est_manwon != null
            ? <><b className="num">{manwon(floor.rent_est_manwon)}</b> <EvidenceBadge kind="추정" /><small> 층 전체 금액 · 호가 아님</small></>
            : <span className="value-absent">자료 없음</span>}</dd>
          <dt>평당 월</dt>
          <dd>{floor.rent_per_pyeong != null
            ? <><b className="num">{manwon(floor.rent_per_pyeong)}</b> <EvidenceBadge kind="추정" /></>
            : <span className="value-absent">자료 없음</span>}</dd>
        </>}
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
      <OwnerFloorPlan twin={twin} floor={floor} />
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

/** 3D 화면 위 — 고른 층의 전용면적을 층 바닥면적과 따로 보인다(2026-11-08). */
function FloorAreaBox({ floor, unit, boxRef }: { floor: TwinFloor; unit: TwinAreaUnit; boxRef?: React.Ref<HTMLDivElement> }) {
  const a = areaSummary(floor.units);
  const excl = a.excl;
  return (
    <div className="twin3d-area" role="status" aria-label={`${floor.label} 면적`} ref={boxRef}>
      <b><span className="twin3d-badge" style={{ background: TWIN_STATUS[floor.status].color }} aria-hidden /> {floor.label} · {TWIN_STATUS[floor.status].label}</b>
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
      </dl>
    </div>
  );
}

/** 머리 핵심 요약 — 빈 층 · 공실 전용 합계 · 월 임대 합계 · 판정 기준일. 근거 등급을 칸마다 단다. */
function TwinKpis({ twin, unit }: { twin: BuildingTwin; unit: TwinAreaUnit }) {
  const vac = twin.floors.filter((f) => isVacantStatus(f.status));
  let m2 = 0, est = false, missArea = 0, rent = 0, nRent = 0;
  for (const f of vac) {
    const ex = areaSummary(f.units).excl;
    if (ex > 0) m2 += ex;
    else if (f.excl_est) { m2 += f.excl_est.m2; est = true; }
    else missArea += 1;
    if (f.rent_est_manwon != null) { rent += f.rent_est_manwon; nRent += 1; }
  }
  m2 = Math.round(m2 * 10) / 10;
  const day = asOf(twin);
  return (
    <dl className="twin3d-kpis" aria-label="핵심 요약">
      <div className="twin3d-kpi">
        <dt>빈 층</dt>
        <dd><b className={vac.length ? "is-vac" : undefined}>{vac.length ? `${vac.length}개` : twin.vac_class === "unknown" ? "판정 안 함" : "없음"}</b>
          <small>지상 {twin.floors_above}층{twin.floors_below ? ` · 지하 ${twin.floors_below}층` : ""} 중</small></dd>
      </div>
      {vac.length > 0 && (
        <div className="twin3d-kpi">
          <dt>공실 전용 합계 <EvidenceBadge kind={est ? "추정" : "실측"} /></dt>
          <dd>{m2 > 0
            ? <><b className="num">{est ? "약 " : ""}{areaMain(m2, unit)}</b><small>{areaSub(m2, unit)}{missArea ? ` · ${missArea}개 층 자료 없음` : ""}</small></>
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
        <dd><b className="num">{day ?? <span className="value-absent">자료 없음</span>}</b><small>현장 미확인</small></dd>
      </div>
    </dl>
  );
}

/** 왼쪽 「층별 현황」 — 건물 단면처럼 위층부터. 막대 길이 = 층 바닥면적(대장), 빈 층은 빗금. 누르면 3D 에서 고른다. */
function FloorStatusStack({ floors, selectedLv, unit, onPick }: { floors: readonly TwinFloor[]; selectedLv: number | null; unit: TwinAreaUnit; onPick: (lv: number) => void }) {
  const sorted = [...floors].sort((a, b) => b.lv - a.lv);
  const maxA = Math.max(1, ...floors.map((f) => f.area_m2 ?? 0));
  return (
    <ol className="twin3d-fstack">
      {sorted.map((f, i) => {
        const meta = TWIN_STATUS[f.status];
        const vac = isVacantStatus(f.status);
        const ex = areaSummary(f.units).excl;
        const areaTxt = ex > 0 ? `전용 ${areaMain(ex, unit)}` : f.excl_est ? `전용 약 ${areaMain(f.excl_est.m2, unit)}`
          : f.area_m2 ? `바닥 ${areaMain(f.area_m2, unit)}` : "면적 자료 없음";
        const showRent = (vac || f.status === "uncertain") && f.rent_est_manwon != null;
        const below = f.lv < 1 && i > 0 && sorted[i - 1].lv >= 1;
        return (
          <li key={f.lv} className={below ? "is-below" : undefined}>
            <button type="button" aria-pressed={f.lv === selectedLv} onClick={() => onPick(f.lv)}>
              <span className="twin3d-fs-lv">{f.label}</span>
              <span className="twin3d-fs-bar" aria-hidden>
                <i className={vac ? "is-vacant" : undefined}
                  style={{ width: `${f.area_m2 ? Math.max(6, Math.round((100 * f.area_m2) / maxA)) : 0}%`, backgroundColor: meta.color }} />
              </span>
              <span className="twin3d-fs-rent">{showRent ? <>월 {manwon(f.rent_est_manwon!)}<small> 추정</small></> : null}</span>
              <span className="twin3d-fs-meta"><b>{meta.label}</b><span>{areaTxt}</span></span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

const Icon = ({ d }: { d: string }) => (
  <svg className="twin3d-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={d} /></svg>
);

export default function BuildingTwinDialog(props: BuildingTwinDialogProps) {
  return <BuildingTwinContent key={`${props.districtId}:${props.buildingId}`} {...props} />;
}

function BuildingTwinContent({ buildingId, districtId, districtName, fallback, onClose, onReview, onOpenStreet }: BuildingTwinDialogProps) {
  const [twin, setTwin] = useState<BuildingTwin | null | undefined>(undefined);
  const [selectedLv, setSelectedLv] = useState<number | null>(null);
  const [mode, setMode] = useState<TwinMode>("exterior");
  const [neighbors, setNeighbors] = useState(true);
  const [labels, setLabels] = useState(true);
  const [roadsOn, setRoadsOn] = useState(true);
  const [planOn, setPlanOn] = useState(true);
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
  const [pop, setPop] = useState<null | "quality" | "help">(null);
  const [maxed, setMaxed] = useState<null | "native" | "css">(null);
  const [toast, setToast] = useState<string | null>(null);
  const [shadowNote, setShadowNote] = useState<string | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<TwinSceneHandle | null>(null);
  const needleRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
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
  const qualityBtnRef = useRef<HTMLButtonElement>(null);
  const helpBtnRef = useRef<HTMLButtonElement>(null);
  const qualityWrapRef = useRef<HTMLDivElement>(null);
  const helpWrapRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const lastLimitAt = useRef(0);
  const fsExitAt = useRef(0);
  const qualityPopId = useId();
  const helpPopId = useId();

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
    if (refocus) (which === "quality" ? qualityBtnRef : helpBtnRef).current?.focus();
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
    onTrapTab(e);
  };
  // 안내 창 밖을 누르면 닫는다
  useEffect(() => {
    if (!pop) return;
    const onDown = (e: PointerEvent) => {
      const wrap = pop === "quality" ? qualityWrapRef.current : helpWrapRef.current;
      if (wrap && !wrap.contains(e.target as Node)) setPop(null);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [pop]);

  const floorByLv = useMemo(() => new Map(twin?.floors.map((f) => [f.lv, f]) ?? []), [twin]);
  const selected = selectedLv !== null ? floorByLv.get(selectedLv) ?? null : null;
  useRecordCapture("pageFloor", selected ? {
    districtId, buildingId, label: selected.label, area: selected.area_m2, areaSource: selected.area_source,
    status: TWIN_STATUS[selected.status].label, unitId: selected.unit_id,
  } : null);
  const select = (lv: number, focus = true) => {
    setSelectedLv(lv);
    const f = floorByLv.get(lv);
    if (f) setLive(`${f.label} ${TWIN_STATUS[f.status].label}`);
    handleRef.current?.selectFloor(lv, focus);
  };
  const selectRef = useRef(select);
  const selectedLvRef = useRef(selectedLv);
  const modeRef = useRef(mode);
  const neighborsRef = useRef(neighbors);
  const labelsRef = useRef(labels);
  const roadsOnRef = useRef(roadsOn);
  const planOnRef = useRef(planOn);
  const unitRef = useRef(unit);
  const qualityModeRef = useRef(qualityMode);
  useEffect(() => {
    selectRef.current = select;
    selectedLvRef.current = selectedLv;
    modeRef.current = mode;
    neighborsRef.current = neighbors;
    labelsRef.current = labels;
    roadsOnRef.current = roadsOn;
    planOnRef.current = planOn;
    unitRef.current = unit;
    qualityModeRef.current = qualityMode;
  });

  // 장면 — 응답이 오면 한 번 만들고, 언마운트 때 전부 해제한다. 3D 코드는 여기서만 받는다.
  useEffect(() => {
    if (!twin || flat || !hostRef.current || twin.ring.length < 3) return;
    let alive = true;
    const host = hostRef.current;
    import("./TwinScene").then(({ createTwinScene }) => {
      if (!alive) return;
      try {
        const handle = createTwinScene(host, twin, {
          onSelect: (lv) => selectRef.current(lv, false),
          onEdge: (dir) => setLive(dir > 0 ? "맨 위층입니다" : "맨 아래층입니다"),
          onHover: (hit) => {
            const tip = tipRef.current;
            if (!tip) return;
            if (!hit) { tip.hidden = true; return; }
            tip.hidden = false;
            tip.textContent = `${hit.floor.label} · ${TWIN_STATUS[hit.floor.status].label}${hit.floor.area_m2 ? ` · ${areaMain(hit.floor.area_m2, unitRef.current)}` : ""}`;
            tip.style.transform = `translate(${hit.x + 12}px, ${hit.y + 12}px)`;
          },
          onAzimuth: (deg) => { if (needleRef.current) needleRef.current.style.transform = `rotate(${deg}deg)`; },
          onContextLost: () => { if (alive) setFlat(true); },
          onQuality: (q) => {
            if (!alive) return;
            setQuality(q);
            if (q.reason === "slow") showToast("화면이 느려 표준 화질로 바꿨습니다. 「화질」에서 고품질로 되돌릴 수 있습니다.", 5200);
          },
          onZoom: (z) => { if (alive) setZoom(z); },
          onZoomLimit: () => {
            const now = Date.now();
            if (now - lastLimitAt.current < 3000) return;
            lastLimitAt.current = now;
            showToast("고른 층이 화면에 다 보이는 곳까지만 확대됩니다.");
          },
        }, { quality: qualityModeRef.current, unit: unitRef.current });
        handleRef.current = handle;
        host.dataset.ready = "1";
        handle.selectFloor(selectedLvRef.current);
        handle.setMode(modeRef.current);
        handle.setNeighbors(neighborsRef.current);
        handle.setLabels(labelsRef.current);
        handle.setRoads(roadsOnRef.current);
        handle.setPlan(planOnRef.current);
        setRoadStats(handle.roadStats);
        setQuality(handle.quality());
        setShadowNote(handle.shadowNote);
      } catch {
        setFlat(true);
      }
    }).catch(() => { if (alive) setFlat(true); });
    return () => {
      alive = false;
      handleRef.current?.dispose();
      handleRef.current = null;
      setRoadStats(null);
      setShadowNote(null);
      delete host.dataset.ready;
    };
  }, [twin, flat, showToast]);
  useEffect(() => { handleRef.current?.setMode(mode); }, [mode]);
  useEffect(() => { handleRef.current?.setNeighbors(neighbors); }, [neighbors]);
  useEffect(() => { handleRef.current?.setLabels(labels); }, [labels]);
  useEffect(() => { handleRef.current?.setRoads(roadsOn); }, [roadsOn]);
  useEffect(() => { handleRef.current?.setPlan(planOn); }, [planOn]);
  useEffect(() => { handleRef.current?.setAreaUnit(unit); }, [unit]);
  // 층 라벨이 화면 도구를 덮지 않게 — 도구 · 층 버튼 · 면적 상자 · 범례 등을 장애물로 넘긴다(바뀐 게 없으면 장면이 무시한다)
  useEffect(() => {
    handleRef.current?.setObstacles([...Array.from(toolsRef.current?.children ?? []), railRef.current, elevRef.current, areaRef.current,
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
  // ── 이미지 저장 — 지금 화면 + 라벨 + 아래 줄(건물 · 형상 근거 · 그림자 근거 · 도로 출처 · 날짜) + 범례 ─────────
  const saveImage = () => {
    const h = handleRef.current;
    if (!h || !twin) return;
    const day = today();
    const footer = [
      [title, twin.road_addr].filter(Boolean).join(" · "),
      `${SHAPE_NOTE}${asOf(twin) ? ` · 공실 판정 기준일 ${asOf(twin)}` : ""} · 현장 미확인`,
      ...(shadowNote ? [shadowNote] : []),
      ...(roadsOn && (twin.roads?.length ?? 0) > 0 ? [OSM_NOTE] : []),
      `PlaceOS 3D 트윈 · ${day} 저장`,
    ];
    const url = h.snapshot({ footer, legend: LEGEND.map((k) => ({ color: TWIN_STATUS[k].color, text: TWIN_STATUS[k].label })) });
    if (!url) { showToast("이 기기에서는 이미지를 만들지 못했습니다."); return; }
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(title ?? "건물").replace(/[\\/:*?"<>|\s]+/g, "_")}_3D트윈_${day}.png`;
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

  // 3D 화면 키 — 글자 단축키(F · S · R · ?)는 3D 화면 안에 초점이 있을 때만(입력칸 제외). 나머지는 캔버스에 초점이 있을 때 장면으로.
  const onViewKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || isEditableTarget(e.target)) return;
    const k = keyOf(e);
    if (k === "F") { e.preventDefault(); toggleFull(); return; }
    if (k === "S") { e.preventDefault(); saveImage(); return; }
    if (k === "R") { e.preventDefault(); handleRef.current?.resetView(); return; }
    if (e.key === "?") { e.preventDefault(); setPop((p) => (p === "help" ? null : "help")); return; }
    if (e.target === hostRef.current && handleRef.current?.handleKey(e.key)) e.preventDefault();
  };

  const vacantFloors = twin?.floors.filter((f) => isVacantStatus(f.status)) ?? [];
  const hasFloorBasis = !!twin?.floors.some((f) => f.status !== "unknown");
  const energyJibun = jibunOfBuilding(twin?.id ?? buildingId);
  const qualityNow = quality ? (quality.level === "high" ? "고품질" : "표준") : null;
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
            <aside className="twin3d-left" aria-label="빈 층과 건물 정보">
              <section className="twin3d-sec">
                <h3>빈 층 {vacantFloors.length}개</h3>
                {vacantFloors.length === 0
                  ? <p className="twin3d-note">{twin.vac_class === "unknown" ? "근거가 없어 판정하지 않은 건물입니다. 비었다는 뜻이 아닙니다."
                    : !hasFloorBasis ? "호실·점포 수로는 빈 곳이 있어 보이지만 층 근거가 없어 어느 층인지 판정하지 못했습니다. 집합건물에서 흔합니다."
                      : "매물 목록에 오른 빈 층이 없습니다."}</p>
                  : (
                    <ul className="twin3d-vac">
                      {vacantFloors.map((f) => (
                        <li key={f.lv}>
                          <button type="button" aria-pressed={f.lv === selectedLv} onClick={() => select(f.lv)}>
                            <span className="twin3d-badge" style={{ background: TWIN_STATUS[f.status].color }} aria-hidden />
                            <b>{f.label}</b> <span>{TWIN_STATUS[f.status].label}</span>
                            <small>{f.area_m2 ? `${areaMain(f.area_m2, unit)} (${areaSub(f.area_m2, unit)})` : "면적 자료 없음"}{f.rent_est_manwon != null ? ` · 월 ${manwon(f.rent_est_manwon)} 추정` : ""}</small>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
              </section>
              <section className="twin3d-sec" aria-label="층별 현황">
                <h3 className="twin3d-sec-head">층별 현황 <small>누르면 3D 에서 고릅니다 · 막대 = 층 바닥면적</small></h3>
                <FloorStatusStack floors={twin.floors} selectedLv={selectedLv} unit={unit} onPick={(lv) => select(lv)} />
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

            <div className={`twin3d-view${maxed === "css" ? " is-max" : ""}`} ref={viewRef} onKeyDown={onViewKey}>
              {!flat
                ? <div className="twin3d-canvas" ref={hostRef} tabIndex={0} data-testid="twin-canvas"
                    role="application"
                    aria-label={`${title} 3D 장면. 화살표 키로 돌리고 플러스·마이너스로 확대, PageUp·PageDown 으로 층을 옮기고 Home 이나 R 로 처음 시점으로 돌아갑니다. F 전체 화면, S 이미지 저장, 물음표로 단축키를 봅니다.`} />
                : (
                  <div className="twin3d-flat" role="status">
                    <p className="twin3d-note">이 기기에서는 3D 를 그릴 수 없어 2D 층 목록으로 보여 드립니다.</p>
                    <FloorStack b={fallback} />
                  </div>
                )}
              {!flat && <div className="twin3d-tip" ref={tipRef} hidden />}
              {!flat && mode === "vacant" && vacantFloors.length === 0 && <div className="twin3d-hint" ref={hintRef} role="status">빈 층으로 판정된 층이 없습니다{hasFloorBasis ? "" : " — 층 근거가 없습니다"}.</div>}
              {!flat && (
                <div className="twin3d-tools" ref={toolsRef}>
                  <div className="twin3d-seg" role="group" aria-label="보기 모드">
                    {MODES.map((m) => <button key={m.key} type="button" aria-pressed={mode === m.key} onClick={() => setMode(m.key)}>{m.label}</button>)}
                  </div>
                  <div className="twin3d-seg" role="group" aria-label="장면 표시">
                    <button type="button" aria-pressed={neighbors} onClick={() => setNeighbors((v) => !v)}>주변 건물</button>
                    <button type="button" aria-pressed={labels} onClick={() => setLabels((v) => !v)}>층 라벨</button>
                    <button type="button" aria-pressed={planOn} onClick={() => setPlanOn((v) => !v)}>개략 배치</button>
                    <button type="button" onClick={() => handleRef.current?.resetView()}>시점 초기화</button>
                  </div>
                  <div className="twin3d-popwrap" ref={qualityWrapRef}>
                    <button type="button" className="twin3d-tbtn" ref={qualityBtnRef} aria-expanded={pop === "quality"} aria-controls={qualityPopId}
                      onClick={() => setPop((p) => (p === "quality" ? null : "quality"))}>
                      화질{qualityNow ? <small> {qualityMode === "auto" ? `자동 · ${qualityNow}` : qualityNow}</small> : null}
                    </button>
                    <div className="twin3d-pop is-quality" id={qualityPopId} role="group" aria-label="렌더링 화질" hidden={pop !== "quality"}>
                      <h3>렌더링 화질</h3>
                      <div className="twin3d-seg" role="group" aria-label="화질 고르기">
                        {QUALITIES.map((q) => (
                          <button key={q.key} type="button" aria-pressed={qualityMode === q.key} onClick={() => pickQuality(q.key)}>{q.label}</button>
                        ))}
                      </div>
                      <p className="twin3d-note">지금 {qualityNow ?? "—"}{quality?.reason === "slow" ? " · 화면이 느려 자동으로 낮췄습니다" : ""}
                        {quality && !quality.supportsHigh ? " · 이 기기는 고품질을 그릴 수 없어 표준으로 그립니다" : ""}</p>
                      <p className="twin3d-note">고품질 = 접촉 그늘(AO) · 계단 현상 줄임(MSAA 4×) · 정밀 그림자. 자동은 휴대폰 · 느린 기기에서 표준으로 낮춥니다.</p>
                    </div>
                  </div>
                </div>
              )}
              {!flat && (
                <div className="twin3d-rail" role="group" aria-label="화면 도구" ref={railRef}>
                  <button type="button" aria-label={maxed ? "전체 화면 끝내기" : "전체 화면"} title="전체 화면 (F)" aria-pressed={!!maxed} onClick={toggleFull}>
                    <Icon d={maxed ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} />
                  </button>
                  <button type="button" aria-label="이미지 저장" title="이미지 저장 (S)" onClick={saveImage}>
                    <Icon d="M12 4v11M7 10l5 5 5-5M5 19h14" />
                  </button>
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
                        <dt><kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd></dt><dd>시점 돌리기</dd>
                        <dt><kbd>+</kbd> <kbd>−</kbd></dt><dd>확대 · 축소</dd>
                        <dt><kbd>PageUp</kbd> <kbd>PageDown</kbd></dt><dd>위층 · 아래층</dd>
                        <dt><kbd>Home</kbd> <kbd>R</kbd></dt><dd>처음 시점</dd>
                        <dt><kbd>F</kbd></dt><dd>전체 화면</dd>
                        <dt><kbd>S</kbd></dt><dd>이미지 저장</dd>
                        <dt><kbd>?</kbd></dt><dd>이 안내</dd>
                        <dt><kbd>Esc</kbd></dt><dd>안내 · 전체 화면 닫기 → 창 닫기</dd>
                      </dl>
                      <p className="twin3d-note">키는 3D 화면을 한 번 누른 뒤 씁니다. 확대는 고른 층이 화면에 다 보이는 곳까지만 됩니다.</p>
                    </div>
                  </div>
                </div>
              )}
              <div className="twin3d-elev" role="group" aria-label="층 이동" ref={elevRef}>
                {twin.floors.map((f) => (
                  <button key={f.lv} type="button" aria-pressed={f.lv === selectedLv} aria-label={`${f.label} ${TWIN_STATUS[f.status].label}`} onClick={() => select(f.lv)}>
                    <span className="twin3d-badge" style={{ background: TWIN_STATUS[f.status].color }} aria-hidden />{f.label}
                  </button>
                ))}
              </div>
              {!flat && selected && <FloorAreaBox floor={selected} unit={unit} boxRef={areaRef} />}
              {!flat && (
                <div className="twin3d-zoom" role="group" aria-label="확대 · 축소" ref={zoomRef}>
                  <button type="button" aria-label="확대" title="확대 (+)" aria-disabled={zoom.atMin} onClick={() => handleRef.current?.zoomIn()}>
                    <Icon d="M12 5v14M5 12h14" />
                  </button>
                  <button type="button" aria-label="축소" title="축소 (−)" aria-disabled={zoom.atMax} onClick={() => { if (!zoom.atMax) handleRef.current?.zoomOut(); }}>
                    <Icon d="M5 12h14" />
                  </button>
                </div>
              )}
              {!flat && <div className="twin3d-compass" title="위쪽 바늘이 진북입니다" aria-hidden ref={compassRef}><span ref={needleRef}><i>N</i></span></div>}
              <div className="twin3d-legend" ref={legendRef}>
                {LEGEND.map((k) => <span key={k} title={TWIN_STATUS[k].rule}><i style={{ background: TWIN_STATUS[k].color }} />{TWIN_STATUS[k].label}</span>)}
                <em>{SHAPE_NOTE}</em>
                {!flat && (twin.roads?.length ?? 0) > 0 && <em className="twin3d-osm">{OSM_NOTE}</em>}
                {!flat && shadowNote && <em className="twin3d-sun">{shadowNote}</em>}
              </div>
              {!flat && <div className={`twin3d-toast${toast ? " is-on" : ""}`} role="status" aria-live="polite">{toast ?? ""}</div>}
              <div className="sr-only" aria-live="polite">{live}</div>
            </div>

            <aside className="twin3d-right" aria-label="선택한 층">
              {selected
                ? <FloorDetail twin={twin} floor={selected} districtId={districtId} onReview={onReview} onOpenStreet={onOpenStreet} unit={unit} />
                : <p className="twin3d-note">층을 고르세요.</p>}
              {twin.notes.length > 0 && (
                <details className="twin3d-notes">
                  <summary>이 화면의 한계</summary>
                  <ul>{twin.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                </details>
              )}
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
