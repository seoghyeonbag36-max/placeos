import InteriorPlanner from "@/components/InteriorPlanner";
import { useRecordCapture } from "@/lib/workspaceRecords";
import { useEffect, useMemo, useRef, useState } from "react";
import type { BuildingSelection, ProgramHandoff } from "@/lib/workspaceState";
import MenuPlanner from "@/components/MenuPlanner";
import PlanShare from "@/components/posting/PlanShare";
import { usePlanSummary } from "@/hooks/usePlanSummary";
import { emptyInteriorState, type InteriorPlanState } from "@/lib/planNotice";
import type { PlanSummary } from "@/lib/planSummary";
import { floorFromUnitId, splitSpaceLabel } from "@/lib/proposalPlace";
import {
  BASIS_LABEL, TIER_UNAVAILABLE_LABEL, tierAvailable, getPostings, getBuildingTwin, listDistricts, simulateRevenue,
} from "@/lib/api";
import type {
  DistrictSummary, Posting, SavedResult, SimulateResult, TierScenario,
} from "@/lib/api";
import { Button } from "@/design/components/Button";
import { Card } from "@/design/components/Card";
import { mapLabelHTML, shortManwon } from "@/design/components/mapMarkerHtml";
import { colors } from "@/design/tokens/colors";
import SavedResults, { SaveResultButton } from "@/components/SavedResults";
import Verdict, { type Ground } from "@/components/Verdict";
import { IndustryEconomicsResult } from "@/components/IndustryDetailFields";
import { useFitMap, useMapMarkers, type MapMarkerItem } from "@/components/useMapMarkers";
import "./PostingConsole.css";
import StepFlow, { type StepDef } from "@/components/step/StepFlow";

/**
 * Plan 콘솔 — **계약을 맺은 뒤**, 그 자리를 어떻게 꾸미고 얼마가 드는지 정하고 건물주에게 알리는 화면.
 *
 * 2026-11-30 사용자 승인(화면설계서 6판 6-1): 지도 위 패널 + 쪽 목록이 아니라 **지도 없이 한 페이지에 한 질문**씩 넘어간다(components/step/StepFlow · 11단계).
 * 2026-11-29 사용자 지시로 이 화면의 뜻이 바뀌었다: 그전에는 계약 **전에** 「이 자리에 들어가면 얼마가 남나」를 계산하는 화면이었다.
 * 지금은 Proposal(입점 희망서)로 건물주와 계약 이야기를 마친 뒤의 서비스다.
 *   쪽 순서: 상권 맞춤 인테리어 → 메뉴 설정 → 시뮬레이션 결과(계약 때 상의한 권리금 등을 넣는다) → 비용 비교 및 결정 → 건물주 공유
 *   · 주변 업종 지도 · 찾아오는 길은 Page(건물 상세)로 옮겼다 — 자리를 고르기 전에 보는 것이라서.
 *   · 위험 확인 쪽과 왼쪽 입력 칸(자리 · 업종 · 비용 조건)은 뺐다. 권리금처럼 계약 때 정한 값은 「시뮬레이션 결과」 쪽 입력 칸으로 옮겼다.
 *   · 결정한 인테리어 · 시설 이동 · 공사는 「건물주 공유」에서 PDF 안내서로 만들어 건물주가 미리 알게 한다(창업자가 직접 건넨다).
 * → docs/decision-plan-after-contract-2026-11-29.md
 *
 * 백엔드 `POST /ai/simulate-revenue`(services/posting)는 2026-07-18 부터 있었다. 이 화면이 여는 것 둘:
 *   ① **권리금(prem) 입력 계약** — 공개 통계가 없고 임대인·기존 임차인과의 협상값이라
 *      그 자리에 들어갈 기업만 안다. 입력란이 없어 지금까지 늘 `absent`(0 전제)로만
 *      계산돼 왔다. 계약은 입력란이 있어야 성립한다.
 *   ② **외부 AI 창업 코파일럿 어댑터** — `POSTING_COPILOT_URL` 이 채워지면 같은 화면이
 *      코파일럿 결과를 그린다. `source`/`source_note` 가 어느 쪽이 돌았는지 밝힌다.
 *
 * 화면 원칙:
 *   · 비용 기준(`basis`)과 입력 출처(`inputs_source`)를 결과 옆에 같이 싣는다 —
 *     실측 임대료와 시드 프록시가 같은 숫자처럼 보이면 안 된다.
 *   · `viable === false` 는 "모른다"가 아니라 "회수가 안 된다"다. 셋 다 안 되면
 *     `unviable_note` 를 그대로 보여주고 추천을 만들지 않는다.
 */

const DEFAULT_DISTRICT = "garosugil";

const TIER_LABEL: Record<string, { name: string; sub: string }> = {
  premium: { name: "고급화", sub: "객단가 높이고 회전 낮게" },
  value: { name: "가성비", sub: "객단가 낮추고 회전 높게" },
  factory: { name: "기능중심", sub: "면적·인력 최소로" },
};

const won = (v: number) => `${Math.round(v).toLocaleString()}만원`;
const n0 = (v: number) => Math.round(v).toLocaleString("ko-KR");
/** 권리금·업종을 바꾼 뒤 이 시간만큼 입력이 멈추면 다시 계산한다(2026-11-07 「계산 결과가 바로 나오게」). */
const AUTO_RUN_MS = 600;
/** 이 화면에서 빠진 쪽 — 그 쪽을 연 채 저장된 초안은 첫 화면(상권 맞춤 인테리어)으로 연다.
 *  「report」·「result」 2026-11-07 · 「program」 11-10 「비용 비교 및 결정」 안으로 합침 · 「match」·「submit」 11-29 새 Proposal 화면으로 옮김 ·
 *  「nearby」(주변 업종 지도) · 「access」(찾아오는 길) 11-29 Page 로 옮김 · 「risk」(위험 확인) 11-29 뺌 */
const RETIRED_PAGES = new Set(["report", "program", "match", "submit", "nearby", "access", "risk"]);

/** 단계(= 질문) 순서 — 2026-11-30 한 페이지씩. 저장한 초안의 옛 쪽 이름(interior · input · share)은 가까운 단계로 옮겨 연다 */
const STEP_IDS = ["place", "mood", "twin", "scope", "menu", "ops", "prem", "result", "decide", "facility", "notice"] as const;
type StepId = (typeof STEP_IDS)[number];
const LEGACY_PAGE: Record<string, StepId> = { interior: "mood", input: "result", share: "facility" };
const initialStep = (page?: string): StepId => {
  if (!page || RETIRED_PAGES.has(page)) return "place";
  return LEGACY_PAGE[page] ?? ((STEP_IDS as readonly string[]).includes(page) ? (page as StepId) : "place");
};

interface PostingConsoleProps {
  onResultChange?: (handoff: ProgramHandoff | undefined) => void;
  drafts?: Map<string, PostingDraft>;
  draftKey?: string;
  selection?: BuildingSelection & { requestId: number };
  /** 네 트랙이 공유하는 상권(App). 주면 제어 모드 — 상권을 바꾸면 `onDistrictChange` 로 올린다.
   *  안 주면 종전대로 화면이 스스로 상권을 든다(단독 렌더·테스트). */
  districtId?: string;
  onDistrictChange?: (id: string) => void;
  /** 「내 사업」 업종의 입력어(화면설계서 3판). 업종칸의 기본값이다 — 상권·자리를 바꾸면 빈칸이 아니라 이 값으로 돌아간다. */
  defaultIndustry?: string;
  /** Platform 업종 바꾸기 표 「이 업종으로 입점 계산 →」. 있으면 `defaultIndustry` 보다 앞선다. */
  industryRequest?: { input: string; requestId: number };
}
interface Calculation {
  result: SimulateResult;
  input: { district_id: string; unit_id: string; industry_type?: string; strategy?: string; prem?: number;
    industry_detail_key?: string; operating_inputs?: Record<string, number>; area_py_override?: number };
}

/** 계정·작업공간 수명을 넘기지 않는 입력 초안. 출처와 서버 계산 결과를 그대로 보관한다. */
export interface PostingDraft {
  unitId: string;
  industry: string;
  prem: string;
  calculation: Calculation | null;
  previous: Calculation | null;
  page: string;
}

export default function PostingConsole({ selection, districtId, onDistrictChange, onResultChange, defaultIndustry, industryRequest, drafts }: PostingConsoleProps = {}) {
  const draftKey = `${districtId ?? DEFAULT_DISTRICT}|${selection ? `${selection.districtId}:${selection.buildingId}:${selection.unitId ?? ""}:${selection.requestId}` : "direct"}|${industryRequest?.requestId ?? 0}|${defaultIndustry ?? ""}`;
  return <PostingSession key={draftKey} drafts={drafts} draftKey={draftKey}
    selection={selection} districtId={districtId} onDistrictChange={onDistrictChange} onResultChange={onResultChange}
    defaultIndustry={defaultIndustry} industryRequest={industryRequest} />;
}

function PostingSession({ selection, districtId: sharedDistrict, onDistrictChange, onResultChange, defaultIndustry, industryRequest, drafts, draftKey = "direct" }: PostingConsoleProps) {
  const [draft] = useState(() => drafts?.get(draftKey));
  // 첫 화면은 「상권 맞춤 인테리어」(2026-11-29 사용자 지시 — Plan 은 계약 이후의 서비스: 인테리어 → 메뉴 설정 → 시뮬레이션 결과 → 비용 비교 및 결정 → 건물주 공유).
  // 이 화면은 레일 이름 **Plan** 이고 「매칭 · 계약 현황」·「입점 희망서 제출」은 새 Proposal 화면으로 옮겼다. Page 에서 「이 자리 비용 확인」으로 넘어와도
  // 첫 화면은 같다 — 자리는 인계된 자리(selection)로 이미 정해져 있고, 시뮬레이션 결과 쪽에서 계약 조건을 넣어 계산한다.
  // 저장된 초안이 이미 없어진 쪽(RETIRED_PAGES)을 열고 있었으면 첫 화면으로 연다.
  const [page, setPage] = useState<StepId>(() => initialStep(draft?.page));
  const top = useRef<HTMLDivElement>(null);
  const restored = useRef(!!draft?.calculation);
  const [districts, setDistricts] = useState<DistrictSummary[]>([]);
  const [ownDistrict, setOwnDistrict] = useState(selection?.districtId ?? sharedDistrict ?? DEFAULT_DISTRICT);
  const controlled = sharedDistrict !== undefined && onDistrictChange !== undefined;
  const districtId = controlled ? sharedDistrict : ownDistrict;
  const setDistrictId = (id: string) => (controlled ? onDistrictChange(id) : setOwnDistrict(id));
  const [units, setUnits] = useState<Posting[]>([]);
  // 자리 목록이 **도착한** 상권. 0곳과 불러오는 중을 가르는 데 쓴다(화면설계서 2판 상태표) —
  // 종전에는 0곳인 상권에서 결론이 영원히 "불러오는 중이다"로 남았다.
  const [unitsFor, setUnitsFor] = useState<string | null>(null);
  const [unitId, setUnitId] = useState<string>(draft?.unitId ?? "");
  // 업종칸의 기본값(화면설계서 3판 Posting 구성요소 2) — Platform 인계 업종 → 「내 사업」 입력어 → 빈칸.
  const baseIndustry = industryRequest?.input ?? defaultIndustry ?? "";
  const baseSource = industryRequest ? "Platform 에서 고른 업종으로 채웠습니다" : defaultIndustry ? "내 사업 기준으로 채웠습니다" : "";
  const [industry, setIndustry] = useState(draft?.industry ?? baseIndustry);
  const [prem, setPrem] = useState(draft?.prem ?? "");
  // 상권 맞춤 인테리어에서 정한 것(전략 · 키워드 · 배치 · 공사 범위) — 시뮬레이션 결과의 「바탕」 · 건물주 공유가 읽는다
  const [interior, setInterior] = useState<InteriorPlanState>(emptyInteriorState);
  const plan = usePlanSummary();

  const [calculation, setCalculation] = useState<Calculation | null>(draft?.calculation ?? null);
  const [previous, setPrevious] = useState<Calculation | null>(draft?.previous ?? null);
  const lastCalculation = useRef<Calculation | null>(draft?.calculation ?? null);
  const requestSerial = useRef(0);
  const [handoffNote, setHandoffNote] = useState("");
  // 저장한 결과 목록을 다시 받게 하는 신호(「결과 저장」 성공 때 올린다)
  const [savedTick, setSavedTick] = useState(0);
  const result = calculation?.result ?? null;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    drafts?.set(draftKey, { unitId, industry, prem, calculation, previous, page });
  }, [drafts, draftKey, unitId, industry, prem, calculation, previous, page]);

  const unit = useMemo(() => units.find((u) => u.id === unitId), [units, unitId]);
  const resolved = calculation?.result.resolved_inputs;
  const effectiveUnit = unit && resolved
    ? { ...unit, area: resolved.area_py, rent: resolved.rent_manwon,
      inputs_source: calculation.result.inputs_source ?? unit.inputs_source } : unit;
  const [inventoryScope, setInventoryScope] = useState({ districtId, selection });
  if (inventoryScope.districtId !== districtId || inventoryScope.selection !== selection) {
    setInventoryScope({ districtId, selection });
    setUnits([]); setUnitsFor(null); setUnitId(""); setErr(null);
    setCalculation(null); setPrevious(null); setBusy(false);
  }

  // 화면 머리(결론 1줄 + 근거 3줄). 계산 결과가 바뀔 때만 다시 짠다.
  const head = useMemo(() => postingHeadline({
    districtName: districts.find((d) => d.id === districtId)?.name ?? districtId,
    unit, unitCount: units.length, unitsLoaded: unitsFor === districtId, result, premInput: prem,
  }), [districts, districtId, unit, units.length, unitsFor, result, prem]);

  useEffect(() => {
    let live = true;
    listDistricts()
      .then((all) => {
        if (!live) return;
        setDistricts(all);
        // 지금 상권이 목록에 없으면 첫 거점으로 떨어진다. 제어 모드면 공유 상권을 기준으로 본다.
        if (!selection && all.length && !all.some((d) => d.id === districtId)) setDistrictId(all[0].id);
      })
      .catch((e) => live && setErr(String(e)));
    return () => { live = false; };
    // 목록은 마운트(또는 인계 선택이 바뀔 때) 한 번만 부른다 — 상권 전환마다 다시 부르지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection]);

  useEffect(() => () => { requestSerial.current += 1; }, []);

  // 입력을 바꾸면 잠시 뒤 스스로 다시 계산한다 — 결과는 입력 바로 아래에 있다(2026-11-07).
  // 타이머는 최신 run 을 ref 로 부른다(닫힌 state 를 읽지 않게). 버튼으로 계산하거나 자리를 바꾸면 대기 중인 자동 계산은 걷는다.
  const autoTimer = useRef<number | undefined>(undefined);
  const runRef = useRef<(opts?: { quiet?: boolean }) => Promise<void>>(async () => {});
  useEffect(() => { runRef.current = run; });
  useEffect(() => () => window.clearTimeout(autoTimer.current), []);
  function cancelAutoRun() {
    window.clearTimeout(autoTimer.current);
    autoTimer.current = undefined;
  }
  function scheduleRun() {
    cancelAutoRun();
    autoTimer.current = window.setTimeout(() => { autoTimer.current = undefined; void runRef.current({ quiet: true }); }, AUTO_RUN_MS);
  }

  function clearCalculation() {
    cancelAutoRun();
    requestSerial.current += 1;
    setCalculation(null); setPrevious(null); setBusy(false);
    lastCalculation.current = null;
  }

  function chooseUnit(id: string) {
    clearCalculation(); setErr(null);
    setIndustry(baseIndustry); setPrem(""); setUnitId(id);
    setHandoffNote("");
  }

  // 자리 목록 — 실측 공실 인벤토리(services/vacant_inventory)에서 온다
  useEffect(() => {
    let live = true;
    lastCalculation.current = draft?.calculation ?? null; requestSerial.current += 1;
    getPostings(districtId)
      .then(async (p) => {
        if (selection?.unitId && districtId === selection.districtId) {
          const twin = await getBuildingTwin(selection.buildingId, districtId);
          if (!live) return;
          const floor = twin?.floors.find((f) => f.unit_id === selection.unitId);
          if (floor && floor.area_m2 != null && floor.area_m2 > 0 && floor.rent_est_manwon != null) {
            const selectedFloor: Posting = {
              id: selection.unitId, n: `${selection.buildingName} ${floor.label}`, grp: "층 매물",
              lat: twin!.lat, lng: twin!.lng, area: Math.round(floor.area_m2 / 3.305785 * 10) / 10, rent: floor.rent_est_manwon,
              prem: 0, floor: floor.label, was: "", foot: "", scenarios: {},
              inputs_source: { area: floor.area_source ?? "대장 층별개요", rent: "rone", prem: "absent", foot: "none" },
            };
            p = [selectedFloor, ...p.filter((u) => u.id !== selectedFloor.id)];
          }
        }
        if (!live) return;
        setUnits(p);
        setUnitsFor(districtId);
        if (selection && districtId === selection.districtId) {
          // build_vacant_units.py의 id=f"vu-{p.get('id')}" 계약을 응답 목록에서 검증한다.
          // 이름·좌표로 추측하거나 층 표본을 ROI 유닛으로 바꾸지 않는다.
          const match = p.find((u) => u.id === (selection.unitId ?? `vu-${selection.buildingId}`));
          const restoredUnit = draft && p.find((u) => u.id === draft.unitId);
          setUnitId(restoredUnit?.id ?? match?.id ?? "");
          setHandoffNote(match ? `${selection.buildingName}의 입점 계산 유닛을 확인했습니다.`
            : `${selection.buildingName}과 일치하는 입점 계산 유닛이 없습니다. 계산할 자리를 직접 선택해 주세요.`);
        } else setUnitId(draft && p.some((u) => u.id === draft.unitId) ? draft.unitId : p[0]?.id ?? "");
        if (draft && !p.some((u) => u.id === draft.unitId)) {
          restored.current = false;
          lastCalculation.current = null;
          setCalculation(null); setPrevious(null); setPage("place");
        }
      })
      .catch((e) => { if (live) setErr(String(e)); });
    return () => { live = false; };
  }, [districtId, selection, draft]);

  // 자리가 정해지면 우선 **입력 없이** 한 번 돌려 빈 화면을 만들지 않는다.
  // 이때 prem 은 보내지 않으므로 결과가 `absent`(0 전제)로 온다 — 그 사실은 화면이 밝힌다.
  useEffect(() => {
    if (!unitId || unitsFor !== districtId) return;
    if (restored.current) { restored.current = false; return; }
    run({ quiet: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitId, unitsFor]);

  async function run(opts: { quiet?: boolean } = {}) {
    if (!unit || !unitId) return;
    cancelAutoRun();
    const serial = ++requestSerial.current;
    setBusy(true);
    if (!opts.quiet) setErr(null);
    try {
      const parsed = prem.trim() === "" ? undefined : Math.max(0, Number(prem));
      const input: Calculation["input"] = {
        district_id: districtId,
        unit_id: unitId,
        industry_type: industry.trim() || undefined,
        prem: Number.isFinite(parsed as number) ? (parsed as number) : undefined,
      };
      const r = await simulateRevenue(input);
      if (serial !== requestSerial.current) return;
      // 서버가 유닛을 찾지 못하면 첫 유닛으로 폴백할 수 있어 응답도 대조한다.
      if (r.district_id !== input.district_id || r.unit_id !== input.unit_id) throw new Error("선택한 자리와 계산 응답이 일치하지 않습니다.");
      const before = lastCalculation.current;
      const sameScope = before && before.input.district_id === input.district_id && before.input.unit_id === input.unit_id
        && before.input.industry_type === input.industry_type && before.input.strategy === input.strategy
        && before.input.prem !== input.prem && before.result.source === r.source && before.result.inputs_quarter === r.inputs_quarter
        && Object.entries(r.scenarios).every(([key, tier]) => before.result.scenarios[key]?.basis === tier.basis);
      setPrevious(sameScope ? before : null);
      const next = { result: r, input };
      lastCalculation.current = next;
      setCalculation(next);
      // 결과는 입력 화면 바로 아래에 그린다 — 다른 탭으로 옮기지 않는다(2026-11-07).
    } catch (e) {
      if (serial !== requestSerial.current) return;
      setErr(String(e));
      setCalculation(null); setPrevious(null); lastCalculation.current = null;
    } finally {
      if (serial === requestSerial.current) setBusy(false);
    }
  }

  // ── 지도 (2026-09-13 「네 트랙 모두 지도 전체화면」) ─────────────────────────
  // 계산할 수 있는 자리를 지도에 **월임대료 칩**으로 건다. 칩을 누르면 「시뮬레이션 결과」의 자리 목록에서 고른 것과 똑같이 동작한다.
  // 금액은 목록의 `unit.rent`(R-ONE × 면적 × 층 계수) 그대로다 — 지도에서 따로 계산하지 않는다.
  const markers = useMemo<MapMarkerItem[]>(() => units.map((u) => ({
    id: u.id, lat: u.lat, lng: u.lng, zIndex: u.id === unitId ? 200 : 70,
    html: mapLabelHTML({
      text: `월 ${shortManwon(u.rent)}`, sub: `${u.area}평`,
      color: colors.track.posting.base, active: u.id === unitId,
    }),
  })), [units, unitId]);
  useMapMarkers(markers, chooseUnit);
  const hubCenter = districts.find((d) => d.id === districtId)?.center;
  useFitMap(districtId, units, hubCenter ? { lat: hubCenter[0], lng: hubCenter[1] } : null);

  const changedInput = calculation && (calculation.input.industry_type !== (industry.trim() || undefined)
    || calculation.input.prem !== (prem.trim() === "" ? undefined : Number(prem))
    || calculation.input.area_py_override !== undefined);
  const postingResult: ProgramHandoff | undefined = effectiveUnit ? {
    buildingId: selection && (effectiveUnit.id === selection.unitId || effectiveUnit.id === `vu-${selection.buildingId}`)
      ? selection.buildingId : effectiveUnit.id.startsWith("vu-") ? effectiveUnit.id.slice(3) : undefined,
    districtId, districtName: districts.find(d => d.id === districtId)?.name,
    unitId: effectiveUnit.id, unitName: effectiveUnit.n, lat: effectiveUnit.lat, lng: effectiveUnit.lng,
    area: effectiveUnit.area, floor: effectiveUnit.floor, rent: effectiveUnit.rent,
    industry: industry.trim() || null, strategy: null, inputsSource: effectiveUnit.inputs_source,
    calculation: calculation && !changedInput ? { input: calculation.input, result: calculation.result } : undefined,
  } : undefined;
  const resultSnapshot = JSON.stringify(postingResult);
  useRecordCapture("posting", postingResult ?? null);
  useEffect(() => {
    onResultChange?.(resultSnapshot ? JSON.parse(resultSnapshot) as ProgramHandoff : undefined);
  }, [onResultChange, resultSnapshot]);
  const tiers = result ? Object.entries(result.scenarios) : [];

  // 「건물주 공유」가 미리 채울 건물 · 층 — 모르면 빈칸(지어내지 않는다)
  const split = effectiveUnit ? splitSpaceLabel(effectiveUnit.n) : { building: "", floor: "" };
  const shareFloor = floorFromUnitId(unitId) || split.floor;
  const sharePlace = effectiveUnit ? (shareFloor ? split.building : effectiveUnit.n) : "";

  // 「건물주 공유」 PDF 의 머리(건물 · 층)는 인계된 자리에서 미리 채운다 — 모르면 빈칸
  const interiorPart = page === "mood" || page === "twin" || page === "scope" ? page : "mood";
  const have = !!unitId && units.length > 0;
  const steps: StepDef[] = [
    { id: "place", body: "setup", title: "계약하신 자리가 맞나요?", hint: "꾸미기 → 메뉴 → 계산 → 결정 → 건물주에게 알리기 순서로 이어져요. 자리와 업종을 확인해 주세요.",
      ready: have, reason: "계약한 자리를 골라 주세요" },
    { id: "mood", body: "interior", title: "어떤 분위기로 꾸밀까요?", hint: "키워드를 누르면 가구가 알아서 다시 놓여요. 가격대 방향도 골라 주세요." },
    { id: "twin", body: "interior", title: "가구를 직접 놓아 보세요", hint: "평면과 3D 로 끌어 옮길 수 있어요. 규칙으로 놓은 개략안이라 실측 도면은 아니에요.", wide: true },
    { id: "scope", body: "interior", title: "공사는 어디까지 하세요?", hint: "건물주에게 알릴 내용에도 들어가요. 모르면 비워 두세요." },
    { id: "menu", body: "menu", title: "어떤 메뉴를 파세요?", hint: "대표 메뉴의 판매가와 원가를 넣어요. 업종 평균은 참고로만 — 누를 때만 빈칸에 들어가요.", wide: true },
    { id: "ops", body: "menu", title: "하루 장사는 어떻게 되나요?", hint: "장비와 영업 조건, 고정비를 알려 주세요. 하루 몇 개를 팔아야 본전인지 계산해요.", wide: true },
    { id: "prem", body: "prem", title: "계약 때 건물주와 상의한 게 있나요?", hint: "권리금처럼 정한 금액이 있으면 넣어 주세요. 비우면 0원으로 가정해요.", cta: "계산해 보기" },
    { id: "result", body: "result", title: "세 가지 방법으로 계산했어요", hint: "인테리어와 메뉴에서 정한 것을 바탕으로, 상권 평균으로 본 추정이에요.", wide: true },
    { id: "decide", body: "decide", title: "어느 쪽으로 정할까요?", hint: "결론을 보고 계산을 저장해 나란히 비교한 뒤 정하세요.", cta: "정했어요 · 건물주에게 알리기" },
    { id: "facility", body: "share", title: "건물 안에서 옮기거나 바꾸는 게 있나요?", hint: "건물주가 미리 알 수 있게 필요한 설비와 공사를 표시해 주세요. 앞에서 정한 것은 함께 들어가요.", cta: "다음 · 안내서 만들기" },
    { id: "notice", body: "share", title: "건물주가 미리 알도록 건네세요", hint: "인테리어·시설 사전 안내서예요. PDF 로 만들어 직접 건네요 — PlaceOS 는 대신 보내지 않고, 내 계산 값은 들어가지 않아요.", hideCta: true },
  ];
  // 계산 단계로 들어가는 순간 최신 입력으로 다시 계산한다 — 권리금을 막 고치고 넘어가도 낡은 결과를 보이지 않는다
  function goStep(id: string) {
    if (id === "result") { cancelAutoRun(); if (!calculation || changedInput) void run({ quiet: true }); }
    setPage(id as StepId);
  }
  const bodies = {
    setup: <form className="panel posting-contract" onSubmit={(e) => { e.preventDefault(); goStep("mood"); }}>
      <label className="field">
        <span className="flabel">계약한 자리 <em>건물 단위 {units.length}곳</em></span>
        <select value={unitId} onChange={(e) => chooseUnit(e.target.value)} disabled={!units.length}>
          {!unitId && <option value="">계산할 자리를 선택하세요</option>}
          {units.map((u) => (
            <option key={u.id} value={u.id}>{u.n} · {u.area}평 · {u.floor}</option>
          ))}
        </select>
        {unit && <span className="fhint">임대료 {won(unit.rent)}/월 · 건물 대표 업종 {unit.was || "미상"}{unit.foot ? ` · 유동 ${unit.foot}` : ""}</span>}
      </label>
      <label className="field">
        <span className="flabel">업종</span>
        <input value={industry} onChange={(e) => { setIndustry(e.target.value); clearCalculation(); scheduleRun(); }} placeholder="예: 카페 (비우면 자리 기본값)" />
        {baseIndustry && industry === baseIndustry && <span className="fhint">{baseSource} — 바꿀 수 있습니다</span>}
      </label>
    </form>,
    interior: <InteriorPlanner key={`${districtId}:${unitId}`} part={interiorPart} handoff={postingResult} district={districtId} industry={industry} onState={setInterior} />,
    menu: <MenuPlanner part={page === "ops" ? "ops" : "menu"} rent={effectiveUnit?.rent ?? null} rentSource={effectiveUnit?.inputs_source?.rent ?? null} scenarios={result?.scenarios ?? null}
      industry={industry} place={effectiveUnit ? `${effectiveUnit.n} ${effectiveUnit.floor}`.trim() : null} />,
    prem: <form className="panel posting-contract" onSubmit={(e) => { e.preventDefault(); goStep("result"); }}>
      <label className="field">
        <span className="flabel">권리금 <em>계약 때 정한 값 · 직접 입력</em></span>
        <input value={prem} inputMode="numeric"
          onChange={(e) => { setPrem(e.target.value.replace(/[^\d]/g, "")); scheduleRun(); }}
          placeholder="만원 — 비우면 0 전제" />
        <span className="fhint">건물주 · 기존 임차인과 협의한 금액을 입력하세요. 비워 두면 <b>0원으로 가정</b>해 계산합니다.</span>
      </label>
    </form>,
    result: <>
      <SimulationBasis interior={interior} plan={plan} prem={prem} onGo={(to) => goStep(to === "interior" ? "mood" : "menu")} />
      <div className="results-actions"><Button type="button" className="run" disabled={busy || !unitId} onClick={() => run()}>{busy ? "계산 중…" : "시뮬레이션"}</Button>
        <span className="fhint">권리금 · 업종을 바꾸면 바로 다시 계산합니다.</span></div>
        <div className="results">
          <div className="posting-result-heading"><h2>세 가격대의 비용과 회수기간</h2><p>처음 필요한 돈 · 매달 나가는 돈 · 투자 회수까지</p></div>
          {result?.unavailable_reason && <p role="status">{result.unavailable_reason}</p>}
          {!result && !busy && <div className="empty">자리를 고르면 계산한다.</div>}
          {result && result.calculation_status !== "unavailable" && (
            <>
              {calculation && <div className="posting-input-summary">
                계산에 사용한 입력: {calculation.input.industry_type || "자리 기본 업종"} · 권리금 {calculation.input.prem === undefined ? "미입력 · 0 전제" : won(calculation.input.prem)} · {TIER_LABEL[calculation.input.strategy ?? ""]?.name ?? "세 전략 비교"}
                {changedInput && <strong role="status">입력이 변경되었습니다. 곧 다시 계산합니다.</strong>}
              </div>}
              <div className="rhead">
                <div className="rtitle">
                  {unit?.n ?? result.unit_id}
                  {result.industry_type && <span className="rind">{result.industry_type}</span>}
                </div>
                <div className="rbadges">
                  {/* 코파일럿이 돌았는지 폴백인지 — 안 붙였다와 붙였는데 실패했다를 섞지 않는다 */}
                  <span className={"badge " + (result.source === "copilot" ? "is-copilot" : "is-fallback")}>
                    {result.source === "copilot" ? "AI 분석" : "기본 계산"}
                  </span>
                  {result.inputs_quarter && <span className="badge is-q">{result.inputs_quarter} 기준</span>}
                </div>
              </div>

              {result.source_note && (
                <div className="note is-warn">
                  AI 분석을 완료하지 못해 기본 계산 결과를 표시합니다.
                </div>
              )}

              {result.inputs_source && (
                <div className="inputs">
                  {(["area", "rent", "prem", "foot"] as const).map((k) => (
                    <span key={k} className={"isrc " + srcClass(result.inputs_source![k])}>
                      {{ area: "면적", rent: "임대료", prem: "권리금", foot: "유동" }[k]}
                      <i>{srcLabel(result.inputs_source![k])}</i>
                    </span>
                  ))}
                  {result.inputs_source.floor && (
                    <span className={"isrc " + srcClass(result.inputs_source.floor)}>
                      층<i>{result.inputs_source.floor === "flr_ouln" ? "층별개요 실측" : "1층 가정(상한)"}</i>
                    </span>
                  )}
                </div>
              )}

              {result.unviable_note && <div className="note is-bad">{result.unviable_note}</div>}

              <div className="tiers">
                {tiers.map(([key, s]) => (
                  <TierCard key={key} tierKey={key} s={s} before={previous?.result.scenarios[key]}
                    mine={!!interior.strategy && TIER_LABEL[key]?.name === interior.strategy} />
                ))}
              </div>
              {previous && calculation && <p className="posting-comparison-note">직전 계산 대비 · 동일 자리·업종·전략·기준분기 · 권리금 {previous.input.prem === undefined ? "미입력(0 전제)" : won(previous.input.prem)} → {calculation.input.prem === undefined ? "미입력(0 전제)" : won(calculation.input.prem)}. 차이는 두 서버 계산 결과를 비교한 값입니다.</p>}

              <div className="rsrc">
                매출·순익·회수기간은 입력 조건에 따른 추정입니다. 실제 계약 금액과 운영 조건에 따라 달라질 수 있습니다.
              </div>
            </>
          )}
        </div>
    </>,
    decide: <div className="pstep">
          <Verdict
            eyebrow="PlaceOS · Plan" conversion="PRICE ▶ PLAN"
            question="계약한 이 자리, 어떤 비용과 전략으로 열까요?"
            verdict={head.verdict} grounds={head.grounds.slice(0, 3).map(({ label, value }) => ({ label, value }))}
          />
          {/* 결과 저장(2026-10-06) — 새로고침하면 사라지던 계산을 본인 계정에 남긴다. 고른 것만 남긴다. 2026-11-10 이 쪽으로 옮겼다 */}
          {result && result.calculation_status !== "unavailable" && <SaveResultButton disabled={busy || !calculation || !!changedInput} onSaved={() => setSavedTick((n) => n + 1)}
            build={() => calculation && {
              kind: "posting",
              title: `${districts.find((d) => d.id === calculation.input.district_id)?.name ?? calculation.input.district_id}`
                + ` · ${unit?.n ?? calculation.result.unit_id} · ${calculation.result.industry_type || calculation.input.industry_type || "자리 기본 업종"}`,
              districtId: calculation.input.district_id,
              payload: { input: calculation.input, result: calculation.result, unitName: unit?.n ?? null, handoff: postingResult },
            }} />}
          <SavedResults kind="posting" refreshKey={savedTick} render={(it) => <SavedPostingView item={it} />} />
        </div>,
    share: <PlanShare key={`${districtId}:${unitId}`} part={page === "notice" ? "notice" : "facility"} place={sharePlace} floor={shareFloor} interior={interior}
      onGo={(to) => goStep(to === "interior" ? "mood" : "menu")} />,
  };

  return (
    <div className="postconsole" ref={top}><div className="wrap">
      {err && (
        <div className="err">
          <strong>계산에 실패했습니다.</strong>
          <div className="errdetail">{err.includes("선택한 자리와 계산 응답이 일치하지 않습니다.")
            ? "선택한 자리와 계산 응답이 일치하지 않습니다. 자리를 다시 선택해 주세요."
            : "입력 조건을 확인하고 잠시 후 다시 시도해 주세요."}</div>
        </div>
      )}

      {/* Page 에서 넘어온 자리를 확인했는지 · 못 찾았는지 — 어느 쪽에 있든 보이게 쪽 목록 위에 둔다(그전에는 왼쪽 입력 칸에 있었다) */}
      {handoffNote && <div className="posting-handoff" role="status">{handoffNote}</div>}

      <StepFlow track="posting" label="입점 계산" steps={steps} bodies={bodies} activeId={page} onChange={goStep}
        onDone={undefined} />
    </div></div>
  );
}

/** 「시뮬레이션 결과」 맨 위 — 이 계산이 무엇을 바탕으로 했는지(앞 단계에서 정한 것 · 계약 조건). 아직 안 정했으면 그 쪽으로 가는 길을 준다 */
function SimulationBasis({ interior, plan, prem, onGo }: {
  interior: InteriorPlanState; plan: PlanSummary | null; prem: string; onGo: (page: "interior" | "menu") => void;
}) {
  const go = (page: "interior" | "menu", label: string) => <button type="button" className="posting-basis-go" onClick={() => onGo(page)}>{label}</button>;
  return <section className="posting-basis" aria-label="이 시뮬레이션의 바탕">
    <h3>이 시뮬레이션의 바탕</h3>
    <ul>
      <li><b>상권 맞춤 인테리어</b>
        <span>{interior.strategy
          ? <>가격대 방향 <b>{interior.strategy}</b> · 공간 키워드 {interior.keywords.length}개 · 공사 범위 {interior.scope || "미정"}</>
          : "아직 정하지 않았어요"}</span>
        {go("interior", "인테리어 보기")}</li>
      <li><b>메뉴 설정</b>
        <span>{plan?.avgPrice != null
          ? <>평균 객단가 {n0(plan.avgPrice)}원{plan.requiredDaily != null && <> · 이 조건으로 하루 <b>{n0(plan.requiredDaily)}개</b> 팔면 본전</>}</>
          : "아직 적지 않았어요"}</span>
        {go("menu", "메뉴 설정 보기")}</li>
      <li><b>계약 조건</b>
        <span>권리금 {prem.trim() ? <b>{Number(prem).toLocaleString("ko-KR")}만원</b> : "미입력 · 0 전제"}</span></li>
    </ul>
    <p>세 가격대 가운데 인테리어에서 고른 방향에는 표시가 붙어요. 비용과 회수기간은 상권 평균을 바탕으로 한 추정이고, 메뉴 설정의 본전 판매량과는 「메뉴 설정」 쪽 표에서 견줘 볼 수 있어요.</p>
  </section>;
}

/** 저장한 Posting 결과 — 읽기 전용(components/SavedResults 머리말). 저장 당시의 입력과 세 가격대를 그대로 그린다. */
function SavedPostingView({ item }: { item: SavedResult }) {
  const saved = item.payload as Partial<Calculation> & { unitName?: string | null; handoff?: ProgramHandoff };
  const r = saved.result;
  if (r?.economics) return <div className="saved-posting"><IndustryEconomicsResult result={r.economics} /></div>;
  if (!r?.scenarios) return <p className="saved-note">이 결과는 다시 그릴 수 없는 형식입니다.</p>;
  // 10-28 이전에 저장한 결과에는 손 계수(rent+fitout)로 계산한 전략이 있다 — 지금 서빙은 그 값을 내지 않는다((b)).
  // 숫자는 저장한 그대로 다시 그리되, 그 사실을 맨 위에 밝힌다(안 밝히면 거둔 값이 실측처럼 다시 읽힌다).
  const legacy = Object.values(r.scenarios).some((s) => s.basis === "rent+fitout");
  return (
    <div className="saved-posting">
      {legacy && (
        <p className="saved-note">
          ⚠ {BASIS_LABEL["rent+fitout"]} — 원가·인건비가 빠진 손 계수로 계산한 결과라 마진이 크고 회수기간이 실제보다 짧게 나온다.
          지금은 실측 재료가 없는 전략을 계산하지 않는다 — 같은 자리를 다시 계산해 볼 것.
        </p>
      )}
      <div className="posting-input-summary">
        계산에 사용한 입력: {saved.input?.industry_type || "자리 기본 업종"} · 권리금 {saved.input?.prem === undefined ? "미입력 · 0 전제" : won(saved.input.prem)}
        {" · "}{TIER_LABEL[saved.input?.strategy ?? ""]?.name ?? "세 전략 비교"}{r.inputs_quarter ? ` · ${r.inputs_quarter} 기준` : ""}
      </div>
      <div className="tiers">
        {Object.entries(r.scenarios).map(([key, s]) => <TierCard key={key} tierKey={key} s={s} />)}
      </div>
    </div>
  );
}

function TierCard({ tierKey, s, before, mine = false }: { tierKey: string; s: TierScenario; before?: TierScenario; mine?: boolean }) {
  const meta = TIER_LABEL[tierKey] ?? { name: s.name ?? tierKey, sub: s.sub ?? "" };
  // 실측 재료가 없어 계산하지 않은 전략 — 「모른다」다. 숫자를 지어내지 않고 이유를 싣는다(2026-10-28 (b))
  if (!tierAvailable(s)) {
    return (
      <Card className="tier dead">
        <div className="thd"><span className="tname">{meta.name}</span></div>
        <div className="tsub">{meta.sub}</div>
        <div className="trow big"><span>{TIER_UNAVAILABLE_LABEL}</span></div>
        <div className="tier-difference">{s.unavailable_reason ?? "실측 자료가 없어 계산하지 않았어요."}</div>
      </Card>
    );
  }
  const prev = tierAvailable(before) ? before : undefined;
  return (
    <Card className={"tier" + (s.recommended ? " rec" : "") + (s.viable ? "" : " dead")}>
      <div className="thd">
        <span className="tname">{meta.name}</span>
        {s.recommended && <span className="trec">추천</span>}
        {mine && <span className="trec tmine">내 인테리어 방향</span>}
      </div>
      <div className="tsub">{meta.sub}</div>

      {/* ⚠ invest_mn 은 **백만원** 단위다(백엔드 services/districts: inv × 100 ÷ net = roi_months). 2026-10-13 까지 이 칸이
          만원으로 찍혀 초기 투자가 100배 작게 보였다 — 화면설계서 5판 §12 U8. #board(PageDashboard)는 「백만」으로 맞게 찍는다 */}
      <div className="trow"><span>초기 투자</span><span>{won(s.invest_mn * 100)}</span></div>
      <div className="trow"><span>월 비용</span><span>{won(s.month_cost)}</span></div>
      <div className="trow"><span>월 매출</span><span>{won(s.month_rev)}</span></div>
      <div className="trow big">
        <span>월 순익</span>
        <span className={s.month_net > 0 ? "pos" : "neg"}>{won(s.month_net)}</span>
      </div>
      <div className="trow">
        <span>회수기간</span>
        {/* "모른다"와 "안 된다"는 다른 정보다 — 순익이 0 이하면 회수기간이 정의되지 않는다 */}
        <span>{s.viable ? `${s.roi_months}개월` : "회수 불가"}</span>
      </div>
      {prev && <div className="tier-difference" aria-label={`${meta.name} 직전 계산과 비교`}>
        <b>직전 계산 대비</b>
        <span>초기 투자 {difference((s.invest_mn - prev.invest_mn) * 100, "만원")}</span>
        <span>월 순익 {difference(s.month_net - prev.month_net, "만원")}</span>
        <span>회수기간 {s.viable && prev.viable
          ? difference(s.roi_months - prev.roi_months, "개월") : `${prev.viable ? `${prev.roi_months}개월` : "회수 불가"} → ${s.viable ? `${s.roi_months}개월` : "회수 불가"}`}</span>
      </div>}
    </Card>
  );
}

function difference(value: number, unit: string): string {
  return `${value > 0 ? "+" : ""}${Number(value.toFixed(2)).toLocaleString()}${unit}`;
}

/** 입력 출처 라벨 — 프록시를 실측으로 오독하지 않게 한다. 모르는 값은 그대로 노출한다. */
/* ───────────────── 결론 1줄 + 근거 3줄 (2026-09-13) ─────────────────
 *
 * 이 화면이 답한 것과 그 답을 세운 값. Platform·Program 의 `headline()` 과 같은 자리다.
 *
 * 상태가 셋이고 **셋을 섞지 않는다**:
 *   ① 아직 자리를 안 골랐다      → 무엇을 고르면 무엇이 나오는지 말한다
 *   ② 골라서 계산했고 회수된다   → 어느 전략이 몇 개월인지 말한다
 *   ③ 계산했는데 셋 다 회수 불가 → **"추천이 없다"가 아니라 "회수가 안 된다"** 고 말한다
 *
 * ⚠ 권리금이 `absent`(입력 없음)면 결론에 그 사실을 싣는다. 0 을 전제로 낸 회수기간을
 *   실측처럼 읽으면 그 숫자가 곧 거짓말이 된다 — 이 화면 주석 §화면 원칙과 같은 규칙이다.
 */
function postingHeadline({ districtName, unit, unitCount, unitsLoaded, result, premInput }: {
  districtName: string;
  unit?: Posting;
  unitCount: number;
  unitsLoaded: boolean;
  result: SimulateResult | null;
  premInput: string;
}): { verdict: React.ReactNode; grounds: Ground[]; sources: React.ReactNode[] } {
  const sources: React.ReactNode[] = [
    "임대료 R-ONE 실측", "면적 건축물대장", "영업비용률 KOSIS", "권리금 기업 입력",
  ];

  // ① 아직 계산 전.
  if (!result) {
    return {
      verdict: unitCount
        ? <>{districtName}에서 계산할 수 있는 자리는 건물 단위로 <b>{unitCount.toLocaleString()}곳</b>이다. 자리와 업종을 고르면 세 가격대의 회수기간을 낸다.</>
        : unitsLoaded
          ? <>{districtName}에는 계산할 자리가 없다.</>
          : <>{districtName}의 공실 자리를 불러오는 중이다.</>,
      grounds: [
        { label: "고를 수 있는 자리", value: unitCount ? `${unitCount.toLocaleString()}곳` : unitsLoaded ? "0곳" : "불러오는 중", source: "절반 넘게 빈 건물(건축물대장) · 빈 층 수와 다르다" },
        { label: "비교하는 가격대", value: "고급화 · 가성비 · 기능중심 3전략" },
        { label: "권리금", value: premInput ? `${Number(premInput).toLocaleString()}만원 입력됨` : "미입력 — 0 을 전제로 계산한다", source: "공개 통계 없음 · 기업 입력 계약" },
      ],
      sources,
    };
  }

  // ⚠ 전략 이름은 `TIER_LABEL[key]` 로 읽는다. `scenario.name` 은 백엔드가 원시 키
  //   ("value")를 주기도 해서 그대로 쓰면 화면 나머지(TierCard)와 다른 이름이 뜬다.
  const entries = Object.entries(result.scenarios);
  if (result.economics || result.calculation_status === "unavailable") {
    return {
      verdict: result.economics?.status === "calculated" ? `${result.economics.label} 운영 조건으로 계산했습니다.` : result.unavailable_reason ?? "운영 조건 입력이 필요합니다.",
      grounds: [{ label: "계산 근거", value: result.economics ? "사용자 입력 시나리오" : "업종별 근거 입력 필요", source: "입지 추천·매출 예측과 별도" }],
      sources: ["사용자 입력 운영 조건 · 조건부 계산"],
    };
  }
  const label = (key: string, s: TierScenario) => TIER_LABEL[key]?.name ?? s.name;
  // 자료 부족 전략(실측 재료 없음 · 2026-10-28 (b))은 숫자가 없어 판정에서 뺀다 — 「모른다」지 「안 된다」가 아니다
  const computed = entries.flatMap(([k, t]) => (tierAvailable(t) ? [[k, t] as const] : []));
  const missing = entries.filter(([, t]) => !tierAvailable(t)).map(([k, t]) => label(k, t));
  const viable = computed.filter(([, t]) => t.viable);
  // 추천 전략이 회수 불가일 수는 없지만, 백엔드가 recommended 를 안 준 경우를 대비해
  // **회수되는 것 중 가장 빠른 것**으로 떨어진다. 없는 값을 지어내지 않는다.
  const best = viable.find(([, t]) => t.recommended)
    ?? [...viable].sort((a, b) => a[1].roi_months - b[1].roi_months)[0];
  const where = unit?.n ?? result.unit_id;
  const premAbsent = result.inputs_source?.prem === "absent";
  const basisKey = computed[0]?.[1].basis;
  const basis = basisKey ? (BASIS_LABEL[basisKey] ?? basisKey) : "미상";
  const missingNote = missing.length ? `${missing.join("·")}은 ${TIER_UNAVAILABLE_LABEL}이라 계산하지 않았다` : undefined;

  // ⓪ 계산한 전략이 하나도 없다 — 「모른다」다. ③ 의 「회수되지 않는다」로 떨어지면 계산하지 않은 것을 안 된다고 말한다
  //    (서버는 자료 부족 전략만 고른 요청에 계산 불가로 답하지만, 다른 공급자·저장 결과가 이 모양일 수 있다 — 10-28 리뷰).
  if (!computed.length) {
    const why = entries.find(([, t]) => t.unavailable_reason)?.[1].unavailable_reason;
    return {
      verdict: <><b>{where}</b>는 고른 전략을 계산하지 않았다 — {why ?? "실측 자료가 없다"}.</>,
      grounds: [{ label: "계산한 전략", value: "없음", source: missingNote }],
      sources,
    };
  }

  // ③ 계산한 전략이 모두 회수 불가 — 이것도 답이다. 비워 두면 "계산이 안 됐다"로 읽힌다.
  if (!best) {
    return {
      verdict: <><b>{where}</b>는 {missing.length ? "계산한 전략 모두" : "세 전략 모두"} 회수되지 않는다.{result.unviable_note ? ` ${result.unviable_note}` : ""}</>,
      grounds: [
        { label: "회수되는 전략", value: `없음 (${computed.length}전략 중 0)`, source: missingNote ?? `비용 기준 ${basis}` },
        { label: "월 임대료", value: unit ? won(unit.rent) : "미상", source: "R-ONE 실측" },
        { label: "권리금", value: premAbsent ? "미입력 — 0 전제" : "기업 입력 반영", source: premAbsent ? "이 값을 넣으면 회수기간이 더 늘어난다" : undefined },
      ],
      sources,
    };
  }

  // ② 회수된다.
  const [bestKey, bestTier] = best;
  const bestName = label(bestKey, bestTier);
  return {
    verdict: (
      <>
        <b>{where}</b>는 <b>{bestName}</b> 전략으로 <b>{bestTier.roi_months}개월</b>에 회수가 예상됩니다
        {premAbsent && <> — 단 <b>권리금 0 을 전제</b>로 한 값이다</>}.
      </>
    ),
    grounds: [
      {
        label: "가장 빠른 회수",
        value: `${bestName} · ${bestTier.roi_months}개월 (월 순익 ${won(bestTier.month_net)})`,
        source: `비용 기준 ${basis}`,
      },
      {
        label: "회수되는 전략",
        value: `${computed.length}전략 중 ${viable.length}개`,
        source: [viable.length < computed.length ? `${computed.length - viable.length}개는 월 순익이 0 이하다` : "", missingNote ?? ""]
          .filter(Boolean).join(" · ") || undefined,
      },
      {
        label: "권리금",
        value: premAbsent ? "미입력 — 0 을 전제로 계산" : "기업 입력 반영",
        source: premAbsent ? "공개 통계가 없어 그 자리에 들어갈 기업만 안다" : "입력 계약",
      },
      // 네 줄째부터는 Verdict 가 접는다 — 규칙이 세 줄이지 값이 셋인 것은 아니다.
      {
        label: "계산 경로",
        value: result.source === "copilot" ? "외부 AI 창업 코파일럿" : "내부 3-Tier 폴백",
        source: result.source_note ?? undefined,
      },
    ],
    sources,
  };
}

function srcLabel(v: string | undefined): string {
  return ({
    rone: "실측", flpop: "실측", "flpop+seed": "실측+예시",
    "flpop+jipgyegu": "실측",
    seed: "예시", absent: "전제(0)", contract: "직접 입력", user_input: "사용자 입력", none: "자료 없음(보정 안 함)",
    bldg: "실측", "gold-ledger": "실측", "bldg+split": "실측 면적·분할 추정",
  } as Record<string, string>)[v ?? ""] ?? (v ?? "미상");
}
/** 실측(초록) / 프록시(회색 점선) / 전제(노랑 점선). 모르는 값은 프록시로 눕힌다 —
 *  라벨을 모르는 것을 실측으로 올리면 그게 곧 출처 왜곡이다. */
function srcClass(v: string | undefined): string {
  if (["contract", "rone", "flpop", "flpop+jipgyegu", "bldg", "gold-ledger", "flr_ouln"].includes(v ?? "")) {
    return "is-real";
  }
  if (v === "absent") return "is-absent";
  return "is-proxy";
}
