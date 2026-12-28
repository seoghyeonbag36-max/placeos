import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import DistrictPicker, { CaveatNote, MeasuredValue } from "@/components/DistrictPicker";
import PlatformComparison from "@/components/PlatformComparison";
import DistrictCompareDialog from "@/components/DistrictCompareDialog";
import { COMPARE_MAX } from "@/lib/districtCompare";
import DistrictBrief from "@/components/DistrictBrief";
import { loadJourney } from "@/lib/journeyState";
import Verdict, { Fold, type Ground } from "@/components/Verdict";
import {
  getHubOutlines, getIndustryFit, getPlatformProfile, getSentiment, getSiteRanking, getVacancyHeatmap, listDistricts,
  listIndustries, predictVacancy, recommendIndustry,
} from "@/lib/api";
import type {
  DistrictSummary, HubOutlines, IndustryFit, IndustryOption, IndustryRecommend, OpeningSite, PlatformProfile,
  SiteRanking, VacancyForecast, Zone,
} from "@/lib/api";
import { Button } from "@/design/components/Button";
import { Card } from "@/design/components/Card";
import { mapDotHTML, mapLabelHTML, mapLabelSize } from "@/design/components/mapMarkerHtml";
import AnswerOrderCard from "@/components/AnswerOrderCard";
import IndustryFitCard from "@/components/IndustryFitCard";
import DistrictRankList, { RankFacts, RankSkeleton, RankSourceNote, rankItem, type RankFact } from "@/components/DistrictRankList";
import { iga } from "@/flow/format";
import type { AnswerOrder } from "@/flow/useAnswerOrder";
import { findIndustry, workIndustryKey, type BusinessProfile } from "@/lib/businessProfile";
import { lstmPromoted } from "@/lib/forecastSkill";
import { colors } from "@/design/tokens/colors";
import { useMapHost } from "@/components/mapHostContext";
import { usePlanShown, useVacantShown } from "@/components/plan/usePlanMap";
import { PLAN_MIN_ZOOM } from "@/components/plan/planLayer";
import type { NaverOverlay } from "@/lib/naverTypes";
import { fitInView, useFitMap, useMapMarkers, type MapMarkerItem } from "@/components/useMapMarkers";
import { boundaryBadge, computeHubBoundary, EMPTY_BOUNDARY, type HubBoundary } from "@/lib/hubBoundary";
import type { BuildingSelection } from "@/lib/workspaceState";
import { VACANCY_LABEL, vacantText, type VacantFloors } from "@/lib/vacancyLabels";
import "./PlatformConsole.css";
import ConsolePages from "@/components/ConsolePages";
import StepFlow, { type StepDef } from "@/components/step/StepFlow";
import { useMapLayout } from "@/components/mapLayoutContext";
import { useRecordCapture } from "@/lib/workspaceRecords";
import InstagramPanel from "@/components/InstagramPanel";
import { instagramSearchNote } from "@/lib/instagram";
import { countStep } from "@/lib/stepCount";

/**
 * 고객용 상권 분석 — 상권 요약, 공간 후보, 공실 전망과 추천 업종을 보여준다.
 * 내부 파일 경로·모델 검증 지표는 표시하지 않는다. 실측·합성 구분과 추천의 한계는 유지한다.
 * 공실률은 소개 요약에 한 번만 표시하고, 전망은 기존 신뢰성 게이트를 유지한다.
 */

const DEFAULT_DISTRICT = "garosugil";
const QUARTERS = [1, 2, 3, 4];
const SITES_PAGE = 9;
/** 묶음 임대 중앙값을 얻을 때 쓰는 업종 — `/ai/industry-fit` 은 어느 업종이든 줄마다 같은 임대를 싣는다 */
const RENT_ONLY_INDUSTRY = "cafe";

/** 업종 군 색 — 순위 순서대로 집는다(군 이름에 색을 고정하면 거점마다 범례가 뒤바뀐다).
 *  많은 군일수록 짙은 Platform 파랑 한 계열이다 — 열 가지 색을 쓰면 그 안의 노랑 · 붉은색 · 초록이
 *  Page · Proposal · 실측 표시와 헷갈린다(2026-12-24). 미분류만 파랑이 아닌 회색. */
const GROUP_COLORS = [
  "#165A96", "#1B71BC", "#3F8EDB", "#5DAAF5", "#87C0F9",
  "#A3CFFB", "#B8DAFE", "#C8E2FE", "#D6E9FE", "#E1EFFF",
];
const UNGROUPED_COLOR = "#D5D9D2";

/** 분기 코드(20262) → 사람이 읽는 표기(26년 2분기) */
function quarterLabel(q?: string): string {
  if (!q || q.length < 5) return q ?? "—";
  return `${q.slice(2, 4)}년 ${q.slice(4)}분기`;
}
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const signed = (v: number, digits = 3) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(digits)}`;

/** 값들을 ` · ` 로 잇는다 — 구분자를 한 곳에서만 정한다 */
function joinDot(parts: ReactNode[]): ReactNode {
  return parts.map((p, i) => <span key={i}>{i > 0 ? " · " : null}{p}</span>);
}

/** 공실률(%) 환산 — 예측의 단위가 아니라 delta 를 현재 공실률에 가산한 **근사**다.
 *  백엔드 services/districts._predicted 와 같은 식이라 거점 대시보드 값과 어긋나지 않는다.
 *  대표 공실률이 없는 거점(미측정 · 대표값 미제공)은 기준선이 없어 환산이 성립하지
 *  않는다 — 0 을 기준으로 더하면 없는 기준선을 지어내게 되므로 null 을 낸다. */
function approxVacancyPct(fc: VacancyForecast | null, hub?: DistrictSummary): number | null {
  const base = hub?.vacancy_rate ?? null;
  if (!fc || base === null || !Number.isFinite(base)) return null;
  return Math.max(0, Math.min(100, base + fc.delta));
}

/** 하루 가운데 매출이 가장 큰 때 — 서울 상권분석 시간대별 매출 비중(하루 합 100%). 원천이 없으면 적지 않는다 */
function busiestFact(prof: PlatformProfile | null): RankFact | null {
  const bands = (prof?.identity?.demand.bands ?? []).filter((b) => b.selng != null);
  if (!bands.length) return null;
  const top = bands.reduce((a, b) => (b.selng! > a.selng! ? b : a));
  return { label: "매출이 가장 큰 때", value: top.label, note: `하루 매출의 ${Math.round(top.selng!)}%` };
}

const dirMark = (d: string) => (d === "up" ? "▲" : d === "down" ? "▼" : "—");

export default function PlatformConsole({ districtId: sharedDistrict, onDistrictChange, onOpenInPage,
  business = null, industries = null, answers = null, onOpenBusiness, onTryIndustry, onOpenPage, onNext, onNamed, onStep, after, guided = false }: {
  guided?: boolean;
  /** 흐름의 답으로 세운 상권 순서(맞춤 상권에서 본 그 순서). 있으면 첫 단계의 목록이 이것이고, 모델의 순서는 아래에 접는다(2026-12-27) */
  answers?: AnswerOrder | null;
  /** 지금 단계를 셸에 알린다 — 자리 비교(sites)는 지도 위 칩으로 고르므로 무대가 지도로 열린다(2026-12-24) */
  onStep?: (step: string) => void;
  /** 지금 상권의 이름을 셸에 알린다 — 「Platform」 탭 아래 작은 글(2026-12-24) */
  onNamed?: (kind: "district" | "building", id: string, name: string) => void;
  /** 한 페이지씩(guided) 본문 맨 끝에 설 설명 — 세 단계가 어떻게 이어지는지(ExploreStepHeader) */
  after?: ReactNode;
  /** 네 트랙이 공유하는 상권(App). 주면 제어 모드, 안 주면 화면이 스스로 든다(단독 렌더·테스트). */
  districtId?: string;
  onDistrictChange?: (id: string) => void;
  /** Platform → Page 인계(화면설계서 2판). 주면 자리 카드에 「Page에서 이 건물 보기 →」가 뜬다. */
  onOpenInPage?: (selection: BuildingSelection) => void;
  /** 「내 사업」(화면설계서 3판). 있으면 패널 맨 위에 「내 업종으로 본 상권」을 세운다. */
  business?: BusinessProfile | null;
  industries?: IndustryOption[] | null;
  /** 「내 사업」이 없을 때 한 줄 안내의 「내 사업 설정」. 없으면(단독 렌더) 안내를 그리지 않는다. */
  onOpenBusiness?: () => void;
  /** 업종 바꾸기 표 「이 업종으로 입점 계산 →」 → Posting 업종칸(인계 표 Platform → Posting). */
  onTryIndustry?: (input: string) => void;
  /** 상세 카드 「이 상권 공실 3D로 보기 → Page」. 상권은 네 트랙이 공유하니 트랙만 옮긴다. */
  onOpenPage?: () => void;
  /** 한 페이지씩(guided) 마지막 단계 「빈 자리 찾기」 — Platform → Page(2026-11-30) */
  onNext?: () => void;
} = {}) {
  const [sheetStep, setSheetStep] = useState("pick");
  useEffect(() => { onStep?.(sheetStep); }, [onStep, sheetStep]);
  const [districts, setDistricts] = useState<DistrictSummary[]>([]);
  const [districtsLoaded, setDistrictsLoaded] = useState(false);
  const [ownDistrict, setOwnDistrict] = useState(sharedDistrict ?? DEFAULT_DISTRICT);
  const controlled = sharedDistrict !== undefined && onDistrictChange !== undefined;
  const districtId = controlled ? sharedDistrict : ownDistrict;
  const setDistrictId = (id: string) => (controlled ? onDistrictChange(id) : setOwnDistrict(id));
  // 1단계에서 사람이 고른 것만 센다 — 목록에 없는 상권을 바로잡는 자동 호출(아래)이나, 이미 골라 온 상권끼리 오가는 것은 바꾼 것이 아니다
  const chooseDistrict = (id: string) => {
    if (id !== districtId && !answers?.target.picks.some((p) => p.id === id)) countStep("platform-change");
    setDistrictId(id);
  };
  // 자리 비교 후보 — 지도 칩과 목록 체크박스가 **같은 상태**를 본다(그래서 여기로 올렸다).
  // 상권이 바뀌면 비운다: 다른 상권의 자리를 비교 후보로 남기지 않는다.
  const [selectedSiteIds, setSelectedSiteIds] = useState<string[]>([]);
  // 지도의 자리 칩을 누르면 휴대폰 시트가 접혀 있어도 반으로 올라온다(2026-11-30)
  const raiseSheet = useMapLayout()?.raiseSheet;
  const toggleSite = (id: string) => { raiseSheet?.(); setSelectedSiteIds((ids) => ids.includes(id)
    ? ids.filter((selected) => selected !== id)
    : ids.length < 3 ? [...ids, id] : ids); };
  // 상권 비교(2026-10-24) — 상권을 바꿔 가며 2~3곳을 담고 나란히 본다(흐름 R1-c 와 같은 줄). 위 자리 비교와 달리
  // 상권을 바꿔도 남는다 — 상권을 바꾸는 것이 곧 담는 방법이다. 새로고침하면 비워진다(Page 후보 비교와 같다).
  const [districtPicks, setDistrictPicks] = useState<string[]>([]);
  const [comparingDistricts, setComparingDistricts] = useState(false);
  const [quarters, setQuarters] = useState(1);
  const [listErr, setListErr] = useState<string | null>(null);

  const [prof, setProf] = useState<PlatformProfile | null>(null);
  const [profErr, setProfErr] = useState<string | null>(null);
  const [fc, setFc] = useState<VacancyForecast | null>(null);
  const [fcErr, setFcErr] = useState<string | null>(null);
  const [rec, setRec] = useState<IndustryRecommend | null>(null);
  const [recErr, setRecErr] = useState<string | null>(null);
  const [zones, setZones] = useState<Zone[] | null>(null);
  // 새 상권을 그리기 전에 이전 상권의 응답·비교 후보를 함께 비운다.
  const [previousDistrict, setPreviousDistrict] = useState(districtId);
  if (previousDistrict !== districtId) {
    setPreviousDistrict(districtId);
    setSelectedSiteIds([]);
    setProf(null); setProfErr(null); setRec(null); setRecErr(null); setZones(null);
  }
  const [forecastScope, setForecastScope] = useState({ districtId, quarters });
  if (forecastScope.districtId !== districtId || forecastScope.quarters !== quarters) {
    setForecastScope({ districtId, quarters });
    setFc(null); setFcErr(null);
  }

  const hub = useMemo(
    () => districts.find((d) => d.id === districtId),
    [districts, districtId],
  );
  useEffect(() => { if (hub) onNamed?.("district", hub.id, hub.name); }, [hub, onNamed]);

  useEffect(() => {
    let live = true;
    listDistricts()
      .then((all) => {
        if (!live) return;
        setDistricts(all);
        setDistrictsLoaded(true);
        if (all.length && !all.some((d) => d.id === districtId)) setDistrictId(all[0].id);
      })
      .catch((e) => live && setListErr(String(e)));
    return () => { live = false; };
    // 목록은 마운트 때 한 번만 — 상권 전환마다 다시 부르지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 정체성 + 자리 제안 — 이 화면의 본론
  useEffect(() => {
    let live = true;
    getPlatformProfile(districtId)
      .then((p) => { if (live) setProf(p); })
      .catch((e) => { if (live) setProfErr(String(e)); });
    return () => { live = false; };
  }, [districtId]);

  // 예측: 분기 선택이 실제 질의를 바꾼다(백엔드가 개월→분기로 환산한다).
  useEffect(() => {
    let live = true;
    predictVacancy(districtId, quarters * 3)
      .then((r) => { if (live) setFc(r); })
      .catch((e) => { if (live) setFcErr(String(e)); });
    return () => { live = false; };
  }, [districtId, quarters]);

  // 거점 단위 추천(좌표 없이) — 자리 단위는 위 openings 가 자리마다 따로 물어 온다.
  useEffect(() => {
    let live = true;
    recommendIndustry({ district_id: districtId })
      .then((r) => { if (live) setRec(r); })
      .catch((e) => { if (live) setRecErr(String(e)); });
    return () => { live = false; };
  }, [districtId]);

  useEffect(() => {
    let live = true;
    getSentiment(districtId)
      .then((z) => { if (live) setZones(z); })
      .catch(() => { if (live) setZones([]); });
    return () => { live = false; };
  }, [districtId]);

  const head = useMemo(
    () => headline({ hub, districtId, prof, profErr, fc, rec, zones }),
    [hub, districtId, prof, profErr, fc, rec, zones],
  );

  // 창업·옮기기이고 내 업종이 서빙 모델 어휘 안이면 자리를 **내 업종 점수 순**으로 세우고 칩도 그 점수를 말한다
  // (화면설계서 3판 「자리 칩 · 자리 카드 — 내 업종이 있을 때」). 바꾸기·어휘 밖이면 2판 규칙 그대로.
  // 상권 지도에서 고른 업종이 「내 사업」보다 앞선다(이 화면 안에서 바꿔 보는 값). 저장은 이 브라우저 journey 뿐이다.
  const [pickedIndustry] = useState<string | null>(() => loadJourney().industryKey ?? null);
  const [ownIndustries, setOwnIndustries] = useState<IndustryOption[] | null>(null);
  const industryList = industries ?? ownIndustries;
  useEffect(() => {
    if (industries) return;
    let live = true;
    listIndustries().then((r) => { if (live) setOwnIndustries(r.industries); }).catch(() => { /* 선택지 없이 목록은 돈다 */ });
    return () => { live = false; };
  }, [industries]);
  const rankKey = pickedIndustry ?? workIndustryKey(business);
  const rankIndustry = findIndustry(industryList, rankKey);
  const myIndustry = pickedIndustry ? rankIndustry : findIndustry(industryList, business?.industryKey);
  // 서빙 어휘 밖(fit_unavailable_reason)이면 모델 라벨이 있어도 점수가 없다 — 모델 라벨이 없는 업종과 똑같이 둔다.
  const mySite = (pickedIndustry || business?.goal !== "pivot") && myIndustry?.model_label && !myIndustry.fit_unavailable_reason
    ? { label: myIndustry.model_label, input: myIndustry.input } : null;

  // 상권 지도 · 상세 카드 재료 — 패널이 처음 그려질 때 한 번씩이다.
  const [outlines, setOutlines] = useState<HubOutlines | null>(null);
  const [outlineErr, setOutlineErr] = useState(false);
  useEffect(() => {
    let live = true;
    getHubOutlines().then((o) => { if (live) { setOutlines(o); setOutlineErr(o === null); } })
      .catch(() => { if (live) setOutlineErr(true); });
    return () => { live = false; };
  }, []);
  const fitKey = rankKey ?? RENT_ONLY_INDUSTRY;
  const [fitGot, setFitGot] = useState<{ key: string; fit: IndustryFit | null } | null>(null);
  useEffect(() => {
    let live = true;
    getIndustryFit(fitKey).then((f) => { if (live) setFitGot({ key: fitKey, fit: f }); }).catch(() => { if (live) setFitGot({ key: fitKey, fit: null }); });
    return () => { live = false; };
  }, [fitKey]);
  const fit = fitGot?.fit ?? null;
  const [ranking, setRanking] = useState<{ key: string; r: SiteRanking | null } | null>(null);
  useEffect(() => {
    if (!rankKey) return;
    let live = true;
    const key = `${districtId}:${rankKey}`;
    getSiteRanking(districtId, rankKey).then((r) => { if (live) setRanking({ key, r }); })
      .catch(() => { if (live) setRanking({ key, r: null }); });
    return () => { live = false; };
  }, [districtId, rankKey]);
  const rankingHere = rankKey && ranking?.key === `${districtId}:${rankKey}` ? ranking.r : null;
  const openingsHere = useMemo(() => {
    if (prof?.district_id !== districtId) return null;
    // 서버가 선택 업종 점수 순으로 세운 자리(값 없는 자리는 뒤로). 모델 밖 업종이면 점수가 없으니 원래 순서다.
    if (rankingHere?.model_covered && rankingHere.sites.length) {
      const sites = rankingHere.sites.filter((s) => s.unit_id && s.name)
        .map((s) => ({ ...s, unit_id: s.unit_id as string, name: s.name as string }));
      return { ...prof.openings, sites };
    }
    if (!mySite) return prof.openings;
    const score = (site: OpeningSite) => site.recommendations.find((r) => r.industry === mySite.label)?.score ?? -1;
    // 안정 정렬 — 점수가 같으면(둘 다 3위 밖 등) 원래 순서(상권 평균 대비 두드러진 자리부터)를 지킨다.
    const sites = prof.openings.sites.map((site, i) => ({ site, i }))
      .sort((a, b) => score(b.site) - score(a.site) || a.i - b.i).map((x) => x.site);
    return { ...prof.openings, sites };
    // mySite 는 렌더마다 새 객체라 값으로 비교한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prof, districtId, mySite?.label, rankingHere]);
  const sitesHere = openingsHere?.sites ?? null;
  useRecordCapture("platform", hub && (prof?.district_id === districtId || rec?.district_id === districtId || profErr || recErr) ? {
    districtId, districtName: hub.name, industry: myIndustry?.label ?? null,
    archetype: prof?.district_id === districtId ? prof.identity?.archetype ?? null : null,
    archetypeRule: prof?.district_id === districtId ? prof.identity?.archetype_rule ?? null : null,
    source: prof?.district_id === districtId ? prof.identity?.source ?? null : null,
    recommendations: rec?.district_id === districtId && rec.model !== "gnn-stub" ? rec.recommendations : [],
    recommendationSource: rec?.district_id === districtId ? rec.model : null,
    candidates: selectedSiteIds.flatMap(id => { const site = sitesHere?.find(s => s.unit_id === id); return site ? [{ id, name: site.name }] : []; }),
  } : null);
  const boundary = usePlatformMap({ districtId, sites: sitesHere, selectedIds: selectedSiteIds, onToggle: toggleSite, mySite, center: hub?.center,
    comparing: !guided || sheetStep === "sites" });
  // 상권 비교의 업종 — 해 볼 업종(바꾸기면 바꿀 업종). 추천 모델 밖이면 입지 점수 줄을 빼고 그렇다고 적는다
  const workInd = findIndustry(industries, workIndustryKey(business));
  const compareIndustry = workInd?.model_label && !workInd.fit_unavailable_reason ? { key: workInd.key, label: workInd.label } : null;
  const pickedHere = districtPicks.includes(districtId);
  const togglePick = () => setDistrictPicks((ids) => (ids.includes(districtId) ? ids.filter((x) => x !== districtId)
    : ids.length < COMPARE_MAX ? [...ids, districtId] : ids));
  const pickNames = districtPicks.map((id) => districts.find((d) => d.id === id)?.name ?? id);
  // 선택한 상권의 기존 T분류만 표시한다. 분류가 없으면 추정하지 않는다.
  const selectedType = outlines?.hubs.find((o) => o.id === districtId);

  // ── 화면 조각 — 종전(한 화면에 쪽 목록 · 단독 렌더)과 한 페이지씩(지도 무대 위 패널 · 2026-11-30 화면설계서 6판 6-2)이 같이 쓴다 ──
  const busiest = busiestFact(prof?.district_id === districtId ? prof : null);
  // 업종을 아직 정하지 않았거나 순위를 낼 수 없는 업종(직접 입력)이면 순위 대신 빈 층 · 월세로 견주는 목록을 세운다(2026-12-24)
  const unranked = guided && (!business || business.industryKey === "other");
  // 흐름에서 답하고 온 사람에게는 그 답의 순서가 먼저다. 못 받았거나 견줄 조건이 없으면 종전 화면이다
  const order = guided && answers && answers.match !== null && answers.match?.conditions.length !== 0 ? answers : null;
  const field = findIndustry(industryList, business?.industryKey);
  const modelled = !!field?.model_label && !field.fit_unavailable_reason;
  const topGroup = prof?.district_id === districtId ? prof.identity?.categories.groups[0] : undefined;
  const modelBody = <>
      <IndustryFitCard business={business} industries={industries} districtId={districtId} districts={districts} extraFact={busiest}
        given={{ key: fitKey, fit: fitGot?.key === fitKey ? fitGot.fit : undefined }}
        onDistrictChange={chooseDistrict} onOpenBusiness={onOpenBusiness} onTryIndustry={onTryIndustry} />
      {unranked && !districts.length && !districtsLoaded && !listErr && <div className="fitcard is-list"><RankSkeleton>상권을 불러오는 중…</RankSkeleton></div>}
      {unranked && districts.length > 0 && <section className="fitcard is-list" aria-label="상권 목록">
        <DistrictRankList ranked={false} caption="상권 목록 · 빈 층이 많은 곳부터" currentId={districtId} onPick={chooseDistrict}
          items={districts.map((d) => rankItem(d.id, d, fit?.districts.find((r) => r.district_id === d.id)))}
          more={hub && <RankFacts facts={[
            { label: "공실률 계산에 쓴 땅", value: hub.building_count != null ? `지번 ${hub.building_count.toLocaleString()}곳` : "미제공" },
            ...(topGroup ? [{ label: "가장 많은 업종", value: topGroup.group, note: pct(topGroup.share) }] : []),
            ...(busiest ? [busiest] : []),
          ]} />} />
        <RankSourceNote shared={!!fit?.districts.some((r) => r.rent_shared)} />
      </section>}
  </>;
  const pickBody = <>
      {order ? <AnswerOrderCard order={order} districts={districts} loading={!districtsLoaded && !listErr} currentId={districtId} onPick={chooseDistrict}>
        <details className="fit-other">
          <summary>다른 기준으로 보기{(field || business?.industryKey === "other") && `: ${modelled ? `비슷한 입지에 ${iga(field!.label)} 많은 순` : "빈 층이 많은 순"}`}</summary>
          <p className="fit-note">내 답은 쓰지 않아서 위 순서와 달라요.</p>
          {modelBody}
        </details>
      </AnswerOrderCard> : modelBody}

      {listErr && (
        <div className="err">
          <strong>거점 목록을 불러오지 못했습니다.</strong>
          <div className="errdetail">잠시 후 다시 시도해 주세요.</div>
        </div>
      )}

      <div className="picker">
        <label className="pk">
          <span>상권</span>
          <DistrictPicker districts={districts} value={districtId}
            emptyLabel={listErr ? "상권 목록 조회 실패" : districtsLoaded ? "상권 목록 없음" : "선택한 상권 확인 중…"}
            onChange={chooseDistrict} suffix={(d) => d.gu} />
        </label>
        {hub && (
          <div className="chips">
            <span className="chip">{hub.type}</span>
            <span className="chip">
              {VACANCY_LABEL.primary}{" "}
              <MeasuredValue value={hub.vacancy_rate} unit="%"
                absent={hub.vacancy_withheld ? "대표값 미제공" : "자료 없음"} />
              {hub.vacancy_source !== "gold" && <i className="src is-syn">합성</i>}
            </span>
            {hub.building_count != null && (
              <span className="chip">공실률 계산에 쓴 땅(지번) {hub.building_count.toLocaleString()}곳</span>
            )}
            {/* 지도에 그린 선이 무엇인지 — 상권 경계가 아니라 **잰 범위**다(hubBoundary). */}
            {boundary && <span className="chip" title="지도에 그린 선은 공실률 분모에 들어간 100m 격자의 외곽선이다. 상권 경계가 아니다.">
              지도 선: {boundaryBadge(boundary)}
            </span>}
          </div>
        )}
        <div className="dcmp-tray" role="group" aria-label="상권 비교">
          <button type="button" className="dcmp-btn" aria-pressed={pickedHere}
            disabled={!pickedHere && districtPicks.length >= COMPARE_MAX} onClick={togglePick}>
            {pickedHere ? "✓ 상권 비교에 담음" : "+ 상권 비교에 담기"}
          </button>
          {districtPicks.length > 0 && <>
            <span className="dcmp-tray-names">{pickNames.join(" · ")} ({districtPicks.length}/{COMPARE_MAX})
              {districtPicks.length < 2 ? " — 상권을 바꿔 한 곳 더 담아 주세요" : ""}</span>
            <button type="button" className="dcmp-btn is-strong" disabled={districtPicks.length < 2}
              onClick={() => setComparingDistricts(true)}>상권 비교</button>
            <button type="button" className="dcmp-btn" onClick={() => setDistrictPicks([])}>비우기</button>
          </>}
        </div>
      </div>
      <section className="selected-type" aria-label="선택한 상권 유형">
        <strong>{hub?.name ?? "선택한 상권"} · 상권 유형</strong>
        <p>{selectedType?.type_code
          ? `${selectedType.type_code} · ${selectedType.type_name ?? "유형명 없음"}`
          : outlineErr ? "상권 유형을 불러오지 못했습니다."
            : !outlines ? "상권 유형 확인 중…" : "이 상권의 유형 라벨이 없습니다."}</p>
        {selectedType?.type_code && <small>{selectedType.type_is_manual ? "사람이 붙인 분류" : "원본 데이터 분류"}</small>}
      </section>
      {comparingDistricts && (
        <DistrictCompareDialog ids={districtPicks} districts={districts} industry={compareIndustry}
          unrankedIndustry={workInd && !compareIndustry ? workInd.label : null}
          onOpenDistrict={(id) => { setComparingDistricts(false); chooseDistrict(id); }}
          onClose={() => setComparingDistricts(false)} />
      )}

  </>;
  const identityBody = <>
      <Verdict
        eyebrow="PlaceOS · Platform" conversion="PLACE ▶ PLATFORM"
        question="이 상권은 어떤 곳인가요?"
        verdict={head.verdict} grounds={head.grounds.slice(0, 3).map(({ label, value }) => ({ label, value }))}
      />
      {hub && <DistrictBrief hub={hub} districts={districts} outline={outlines?.hubs.find((o) => o.id === districtId)}
        identity={prof?.district_id === districtId ? prof.identity : null} fitForRent={fit}
        picked={pickedHere} pickDisabled={!pickedHere && districtPicks.length >= COMPARE_MAX} onTogglePick={togglePick}
        onOpenPage={onOpenPage} />}
  </>;
  const profStatus = <>
      {profErr && (
        <div className="err">
          <strong>상권 분석 정보를 제공할 수 없습니다.</strong>
          {/* 404 는 고장이 아니라 **아직 수집하지 않았다**는 뜻이다(경기 거점은 Platform
              트랙이 미착수다). 원시 에러 문자열을 사용자에게 보이면 고장처럼 읽히므로
              404 만 사람 말로 바꾸고, 그 외(5xx·네트워크)는 원문을 남겨 진단을 돕는다. */}
          <div className="errdetail">
            {/404/.test(profErr)
              ? "이 상권의 분석 정보가 아직 준비되지 않았습니다."
              : "잠시 후 다시 시도해 주세요."}
          </div>
        </div>
      )}
      {!profErr && !prof && <div className="loading">상권 정체성 불러오는 중…</div>}
  </>;
  const keywordNode = <>
      {prof?.district_id === districtId && prof.identity && (
        <KeywordSearchSection words={prof.identity.keywords.words.map((w) => w.word)} districtName={hub?.name ?? districtId}
          instagramNote={instagramSearchNote(prof.identity.instagram)} />
      )}
  </>;
  const openingsNode = <>
      {openingsHere && (
        <OpeningsSection key={districtId} openings={openingsHere} districtName={hub?.name ?? districtId} mySite={mySite} vacant={hub?.vacant_floors ?? null}
          selectedIds={selectedSiteIds} onToggle={toggleSite} onClear={() => setSelectedSiteIds([])}
          selectedLabel={rankingHere?.model_covered ? rankIndustry?.label ?? null : null}
          rankNote={rankingHere && !rankingHere.model_covered
            ? `${rankIndustry?.label ?? "이 업종"} 자리 점수 없음 — ${rankingHere.unavailable_reason ?? "추천 모델이 다루지 않는 업종"}. 자리는 상권 평균과 가장 다른 순서입니다.`
            : rankingHere?.model_covered ? rankingHere.note : null}
          onOpenInPage={onOpenInPage ? (site) => onOpenInPage(siteToBuilding(districtId, site)) : undefined} />
      )}

  </>;
  const foldNode = <>
      {/* 근거 — 위 두 답을 만든 모델의 성능과 한계. 지표가 아니라 **답**이 먼저 오도록 접어 둔다 */}
      <Fold title="공실 전망과 추천 업종"
        summary={modelFoldSummary(fc, rec)}>
        <div className="cols">
          <ForecastCard fc={fc} err={fcErr} quarters={quarters} onQuarters={setQuarters} />
          <RecommendCard rec={rec} err={recErr} />
        </div>
      </Fold>

  </>;
  const sentimentNode = <>
      <SentimentSection zones={zones} hub={hub} />
  </>;
  const evidenceBody = <>
    {profStatus}
      {prof?.identity && <IdentitySection ident={prof.identity} hub={hub} />}
    {keywordNode}
    {openingsNode}
    {foldNode}
    {sentimentNode}
  </>;

  if (guided) {
    // 한 페이지에 한 질문(2026-11-30 · 화면설계서 6판 6-2 · 사용자 승인) — 지도는 무대로 남고 패널 하나가 질문을 차례로 묻는다
    const bizLabel = findIndustry(industryList, workIndustryKey(business))?.label ?? null;
    const bizLine = <div className="platstep-biz"><p>내 업종 <b>{bizLabel ?? "아직 정하지 않았어요"}</b></p>
      {onOpenBusiness && <button type="button" className="platstep-btn" onClick={onOpenBusiness}>{bizLabel ? "업종 바꾸기" : "내 사업 정하기"}</button>}</div>;
    const sheetSteps: StepDef[] = [
      // 업종(내 사업)은 이 단계 맨 위 한 줄로 둔다 — 순위 카드가 이미 그 업종 기준이라 따로 한 단계로 물을 것이 없고, 첫 답(업종 기준 상권 순위)이 한 번 덜 눌러서 나온다(5판 §2)
      { id: "pick", body: "pick", title: "어느 상권이 맞을까요?", hint: order
        ? `${order.target.picks.length ? "내가 고른 상권부터 보여 드려요." : "내 답과 닮은 순서로 세웠어요."} 다른 기준은 아래에 접어 뒀어요.`
        : business
        ? "내 업종 기준으로 세웠어요. 2~3곳을 담아 나란히 볼 수도 있어요."
        : "빈 층과 월세로 견줘 보세요. 2~3곳을 담아 나란히 볼 수도 있어요." },
      { id: "identity", body: "identity", title: "이 상권은 어떤 곳이에요?", hint: "상권의 성격과 지금 현황이에요." },
      { id: "audience", body: "audience", title: "누가, 언제 오나요?", hint: "업종 구성과 방문 고객 · 시간대예요." },
      { id: "voice", body: "voice", title: "밖에서는 뭐라고 불리나요?", hint: "블로그 · 카페글 · 뉴스 언급과 검색 트렌드예요. 긍정 · 부정 평가는 아니에요." },
      { id: "sites", body: "sites", title: "어울리는 업종과 근거는요?", hint: "자리별 추천과 분석의 근거 · 한계예요. 추천 점수는 성공 확률이 아니에요." },
      { id: "done", body: "done", title: "이 상권에서 빈 자리를 찾아볼까요?", hint: head.verdict, cta: "빈 자리 찾기", hideCta: !onNext },
    ];
    const sheetBodies = {
      pick: <>{bizLabel && bizLine}{pickBody}</>,
      identity: identityBody,
      audience: <>{profStatus}{prof?.identity && <IdentitySection ident={prof.identity} hub={hub} part="audience" />}</>,
      voice: <>{profStatus}{prof?.identity && <IdentitySection ident={prof.identity} hub={hub} part="voice" />}
{keywordNode}</>,
      sites: <>{openingsNode}{foldNode}{sentimentNode}</>,
      done: <p className="platstep-done">{head.verdict}</p>,
    };
    return <div className="platconsole is-guided"><div className="wrap">
      <StepFlow track="platform" label="상권 살펴보기" variant="sheet" steps={sheetSteps} bodies={sheetBodies} activeId={sheetStep} onChange={setSheetStep} onDone={onNext} after={after} />
    </div></div>;
  }

  return (
    <div className="platconsole"><div className="wrap">
      <ConsolePages enabled={guided} label="상권 살펴보기" pages={[
        { id: "summary", label: "상권 요약", description: "내 업종과 상권의 특징을 먼저 확인하세요.", content: <>
        {pickBody}
        </> },
        { id: "identity", label: "상권 특징", description: "상권의 특징과 지금 현황을 확인하세요.", content: <>
        {identityBody}
        </> },
        { id: "evidence", label: "추천과 상세 근거", description: "자리별 추천과 분석의 근거·한계를 살펴보세요.", content: <>
        {evidenceBody}
        </> },
      ]} />
    </div></div>
  );
}

/* ───────────────── 지도 (2026-09-13) ───────────────── */

const NO_POINTS: Array<{ lat: number; lng: number }> = [], NO_MARKERS: MapMarkerItem[] = [];

/**
 * Platform 이 지도에 그리는 두 가지 — "이 상권은 어디까지인가" 와 "그 안 어느 자리에 무엇이".
 *
 *   ① **실측 범위 선** — 종전 「거점」 탭(HubExplorer)이 그리던 것을 이어받았다. 뜻은 상권
 *      경계가 아니라 "공실률 분모에 들어간 100m 격자의 외곽선"이다(lib/hubBoundary). 칩이
 *      그 사실을 말한다. 조각은 조각대로 그린다 — 감싸 덮으면 안 잰 곳을 잰 것처럼 보인다.
 *   ② **자리 칩** — 실측 공실 자리마다 **상권 평균 대비 가장 두드러지는 업종**(distinct).
 *      없으면 GNN Top-1, 그것도 없으면 "추천 없음". 칩을 누르면 비교 후보에 넣고 뺀다 —
 *      목록 체크박스와 같은 상태다.
 *
 * 무대(StageView)가 빈 층과 실측 범위를 그리는 동안(`useVacantShown` · 2026-12-24)에는 ①을 맡기고, ②는 업종을 견주는 단계에서만 세운다 —
 * 칩 수십 개가 덮으면 정작 어느 건물이 비었는지 보이지 않는다. 무대가 못 그리면(그림 자료 없는 상권 등) 둘 다 종전대로 선다.
 *
 * 지도가 없으면(단독 렌더·테스트) 경계 요청도 보내지 않는다 — 그릴 곳이 없는 값을 받지 않는다.
 * 경계를 돌려준다(패널 칩이 배지를 쓴다). 지도가 없으면 null.
 */
function usePlatformMap({ districtId, sites, selectedIds, onToggle, mySite, center, comparing }: {
  districtId: string; sites: OpeningSite[] | null;
  selectedIds: string[]; onToggle: (id: string) => void;
  mySite: { label: string; input: string } | null;
  /** 상권 중심 — 실측 범위를 받기 전과 못 받았을 때의 카메라 */
  center?: [number, number];
  /** 자리마다의 업종을 견주는 단계인가 */
  comparing: boolean;
}): HubBoundary | null {
  const { map, ready } = useMapHost();
  const [boundary, setBoundary] = useState<{ id: string; b: HubBoundary } | null>(null);

  useEffect(() => {
    if (!ready || !map) return;
    let live = true;
    getVacancyHeatmap(districtId)
      .then((hm) => { if (live) setBoundary({ id: districtId, b: computeHubBoundary(hm.cells) }); })
      .catch(() => { if (live) setBoundary({ id: districtId, b: EMPTY_BOUNDARY }); });
    return () => { live = false; };
  }, [ready, map, districtId]);

  const current = boundary?.id === districtId ? boundary.b : null;

  // 실측 범위가 늦거나 오지 않아도 고른 상권을 보인다 — 종전에는 지도가 처음 자리(가로수길)에 남았다(2026-12-24)
  useFitMap(current?.bbox ? null : districtId, NO_POINTS, center ? { lat: center[0], lng: center[1] } : null);

  const planShown = usePlanShown(), vacantShown = useVacantShown();
  // 카메라는 거점 center 가 아니라 경계 bbox 에 맞춘다 — center 는
  // 수집 원점이라 실측 범위와 어긋날 수 있다(HubExplorer 에서 옮겨 온 규칙).
  useEffect(() => {
    const naver = window.naver;
    if (!ready || !map || !naver?.maps || !current?.bbox) return;
    const { south, west, north, east } = current.bbox;
    fitInView(map, naver,
      new naver.maps.LatLngBounds(new naver.maps.LatLng(south, west), new naver.maps.LatLng(north, east)), undefined, PLAN_MIN_ZOOM);
  }, [ready, map, current]);
  const lines = useRef<NaverOverlay[]>([]);
  useEffect(() => {
    const naver = window.naver;
    if (!ready || !map || !naver?.maps || !current || vacantShown) return;
    const polys = current.pieces.map((piece) => {
      const toPath = (ring: Array<[number, number]>) => ring.map(([lat, lng]) => new naver.maps.LatLng(lat, lng));
      const solo = piece.cells <= 1;
      return new naver.maps.Polygon({
        map, paths: [toPath(piece.outer), ...piece.holes.map(toPath)],
        strokeColor: colors.track.platform.base, strokeWeight: solo ? 1 : 2.5,
        strokeOpacity: solo ? 0.7 : 0.95, strokeStyle: "shortdash",
        fillColor: colors.track.platform.base, fillOpacity: solo ? 0 : 0.07,
        clickable: false,
      });
    });
    lines.current = polys;
    return () => { lines.current = []; polys.forEach((p) => p.setMap?.(null)); };
  }, [ready, map, current, vacantShown]);
  // 그림 지도 위에서는 선만 남긴다 — 옅은 파란 면이 덮이면 길 쪽 파란 변과 섞인다. 카메라는 건드리지 않는다
  useEffect(() => {
    if (!planShown) return;
    const drawn = lines.current;
    drawn.forEach((p) => p.setOptions?.({ fillOpacity: 0 }));
    return () => { if (lines.current === drawn) drawn.forEach((p, i) => p.setOptions?.({ fillOpacity: (current?.pieces[i]?.cells ?? 0) <= 1 ? 0 : 0.07 })); };
  }, [planShown, vacantShown, current, ready, map]);

  const siteLabel = mySite?.label;
  const siteInput = mySite?.input;
  const markers = useMemo<MapMarkerItem[]>(() => (sites ?? [])
    .filter((s) => s.lat != null && s.lng != null)
    .map((s) => {
      const on = selectedIds.includes(s.unit_id);
      const sub = s.area_py != null ? `${s.area_py}평` : undefined;
      if (siteLabel) {
        // 3판 — 내 업종 점수. 그 자리 상위 3에 없으면 점선 "3위 밖"(0% 로 그리지 않는다).
        const mine = s.recommendations.find((r) => r.industry === siteLabel);
        const text = mine ? `${siteInput} ${Math.round(mine.score * 100)}%` : `${siteInput} 3위 밖`;
        return {
          id: s.unit_id, lat: s.lat as number, lng: s.lng as number, zIndex: on ? 200 : mine ? 90 : 70,
          html: mapLabelHTML({ text, sub, color: colors.track.platform.base, active: on, dashed: !mine }),
          dot: mapDotHTML({ text, sub, color: colors.track.platform.base }), size: mapLabelSize(text, sub),
        };
      }
      const top = s.distinct?.industry ?? s.recommendations[0]?.industry ?? null, text = top ?? "추천 없음";
      return {
        id: s.unit_id, lat: s.lat as number, lng: s.lng as number, zIndex: on ? 200 : 70,
        html: mapLabelHTML({ text, sub, color: colors.track.platform.base, active: on, dashed: top == null }),
        dot: mapDotHTML({ text, sub, color: colors.track.platform.base }), size: mapLabelSize(text, sub),
      };
    }), [sites, selectedIds, siteLabel, siteInput]);
  useMapMarkers(vacantShown && !comparing ? NO_MARKERS : markers, onToggle);

  return ready && map ? current : null;
}

/* ───────────────── 결론 1줄 + 근거 3줄 ───────────────── */

/**
 * 이 화면이 답한 것과 그 답을 세운 값.
 *
 * 근거의 순서는 정체성의 정의 그대로다 — 무엇이 모여 있고(①), 누가·언제 오고(②),
 * 밖에서 뭐라고 불리며(③), 어디로 가고 있나(④). 규칙이 세 줄이라 ④는 접힌다.
 * 값이 없으면 지어내지 않고 **없다고 적는다** — 빈 칸은 0 과 구분되지 않는다.
 */
function headline({ hub, districtId, prof, profErr, fc, rec, zones }: {
  hub?: DistrictSummary; districtId: string;
  prof: PlatformProfile | null; profErr: string | null;
  fc: VacancyForecast | null; rec: IndustryRecommend | null; zones: Zone[] | null;
}): { verdict: ReactNode; grounds: Ground[]; sources: ReactNode[] } {
  const name = hub?.name ?? districtId;
  const ident = prof?.identity ?? null;
  const groups = ident?.categories.groups ?? [];
  const total = ident?.categories.total ?? 0;
  const d = ident?.demand ?? {};

  /* ── 결론 한 문장 ── */
  let verdict: ReactNode;
  if (profErr) {
    verdict = <>{name} — <span className="value-absent">Platform 산출물이 없어 유형을 판정하지 않는다.</span></>;
  } else if (!ident) {
    verdict = <>{name} — <span className="value-absent">상권 정체성을 불러오는 중이다.</span></>;
  } else if (!ident.archetype || groups.length === 0) {
    verdict = <>{name} — <span className="value-absent">업종 근거가 없어 유형을 판정하지 않는다.</span></>;
  } else {
    verdict = (
      <>
        {name}은 <b>「{ident.archetype}」</b> 상권입니다.
      </>
    );
  }

  /* ── 근거 ── */
  const grounds: Ground[] = [];

  // ① 무엇이 모여 있나
  grounds.push({
    label: "무엇이 모여 있나",
    value: groups.length
      ? joinDot([
        ...groups.slice(0, 3).map((g) => <><b>{g.group}</b> {pct(g.share)} ({g.n.toLocaleString()}곳)</>),
        <>총 {total.toLocaleString()}곳 / {groups.length}군</>,
      ])
      : <span className="value-absent">업종 라벨 없음</span>,
    source: ident?.archetype_rule,
  });

  // ② 누가 · 언제 오나
  const peak = d.bands?.find((b) => b.band === d.peak_band);
  const gap = d.bands?.find((b) => b.band === d.gap_band);
  const topAge = [...(d.ages ?? [])].sort((a, b) => b.share - a.share)[0];
  const demandParts: ReactNode[] = [];
  if (peak) demandParts.push(<><b>{peak.label}</b> 유동 최다</>);
  if (gap) demandParts.push(<><b>{gap.label}</b> 빈틈</>);
  if (topAge) demandParts.push(<>{topAge.band} {topAge.share.toFixed(1)}%</>);
  if (d.female_share != null) demandParts.push(<>여성 {d.female_share.toFixed(1)}%</>);
  if (d.weekend_flpop != null) demandParts.push(<>주말 유동 {d.weekend_flpop.toFixed(1)}%</>);
  if (d.store_count != null) demandParts.push(<>점포 {Math.round(d.store_count).toLocaleString()}곳</>);
  grounds.push({
    label: "누가 · 언제 오나",
    value: demandParts.length ? joinDot(demandParts) : <span className="value-absent">TRDAR 수요신호 없음</span>,
    source: `서울 상권분석 TRDAR 상권 단위${d.trdar_n ? ` · TRDAR 상권 ${d.trdar_n}개` : ""}`
      + " · 빈틈은 유동 대비 매출이 가장 낮은 구간(0~6시 제외)",
  });

  // ③ 밖에서 뭐라고 불리나
  const words = ident?.keywords.words ?? [];
  const trends = ident?.trends ?? [];
  const repParts: ReactNode[] = words.slice(0, 3).map((w) => <>「{w.word}」 {w.n}회</>);
  if (trends[0]) {
    const t = trends[0];
    repParts.push(
      <>검색 「{t.keyword}」 <b className={`tr-${t.direction}`}>{dirMark(t.direction)} {t.change_pct > 0 ? "+" : ""}{t.change_pct}%</b></>,
    );
  }
  // 인스타그램(2026-11-22) — 공식 API 로 모은 거점만. 수집 전이면 결론 줄에 아무것도 더하지 않는다(지어내지 않는다)
  const ig = ident?.instagram?.status === "collected" ? ident.instagram : null;
  if (ig) {
    repParts.push(<>인스타 #{ig.hashtag} 최근 24시간 <b>{(ig.recent_24h ?? 0).toLocaleString("ko-KR")}건{ig.recent_capped ? " 이상" : ""}</b>
      {ig.collected_at ? <small> ({ig.collected_at.slice(0, 10)} 수집 기준)</small> : null}</>);
  }
  grounds.push({
    label: "밖에서 뭐라고 불리나",
    value: repParts.length ? joinDot(repParts) : <span className="value-absent">블로그 언급 없음</span>,
    source: ident
      ? `네이버 블로그 언급 빈도 — 토큰 ${ident.keywords.scanned}개 중 일반어 ${ident.keywords.dropped}개 표시 제외`
        + `(감성이 아니라 빈도다) · 트렌드 ${trends.length}계열은 네이버 데이터랩 최근 3개월 대 직전 3개월`
        + (ig ? ` · 인스타그램 공식 API #${ig.hashtag} ${ig.collected_at?.slice(0, 10) ?? ""} 수집(최근 24시간 표본)` : "")
      : undefined,
  });

  // ④ 어디로 가고 있나 — 네 줄째라 접힌다. 규칙이 세 줄이지 값이 셋인 것은 아니다.
  if (fc && fc.model !== "lstm-stub") {
    const approx = approxVacancyPct(fc, hub);
    grounds.push({
      label: "어디로 가고 있나",
      value: (
        <>
          공실 프록시 <b>{fc.last_vac_proxy.toFixed(3)}</b> → <b>{fc.forecast_vac_proxy.toFixed(3)}</b>
          {" "}({signed(fc.delta)})
          {approx != null && hub?.vacancy_rate != null && (
            <> · 공실률 환산 {hub.vacancy_rate.toFixed(1)}% → {approx.toFixed(1)}%</>
          )}
          {approx == null && hub?.vacancy_withheld && (
            <> · <span className="value-absent">대표 공실률을 내린 거점이라 % 환산 없음</span></>
          )}
        </>
      ),
      source: `LSTM ${fc.model} · ${quarterLabel(fc.last_quarter)} 관측 → `
        + `${quarterLabel(fc.forecast_quarter ?? fc.horizons[fc.horizon_quarters - 1]?.quarter)} 예측`
        + " · 단위는 vac_proxy 다(%는 delta 를 현재 공실률에 더한 근사)",
    });
  }

  /* ── 출처 — 아래가 전부 접혀도 남는다 ── */
  const sources: ReactNode[] = [];
  if (ident) sources.push(ident.source);
  if (prof?.openings) sources.push(prof.openings.source);
  if (fc && fc.model !== "lstm-stub") {
    sources.push(`LSTM ${fc.model}${fc.trained_at ? ` · 학습 ${fc.trained_at.slice(0, 10)}` : ""}`);
  }
  if (fc?.ground_anchor) {
    const a = fc.ground_anchor;
    sources.push(
      `${VACANCY_LABEL.anchor}${a.anchor_street_pct != null ? ` ${a.anchor_street_pct.toFixed(1)}%` : ""}`
      + ` · ${VACANCY_LABEL.contrast} ${a.estimated_vacancy_pct?.toFixed(1)}%`
      + `${a.buildings_used ? ` (${a.buildings_used.toLocaleString()}동)` : ""} · ${a.source} ${a.as_of}`,
    );
  }
  if (rec && rec.model !== "gnn-stub") {
    sources.push(`GNN ${rec.model}${rec.metrics?.nodes ? ` · 노드 ${rec.metrics.nodes.toLocaleString()}개` : ""}`);
  }
  if (hub) {
    sources.push(`거점 공실 ${hub.vacancy_source === "gold" ? "건축물대장 · 상가정보 대조" : "합성 그리드"}`);
  }
  if (zones?.length) sources.push(`행정동 구역 ${zones.length}개`);

  return { verdict, grounds, sources };
}

/** 「모델 근거」가 접힌 채로도 무엇이 들어 있는지 — 두 모델의 대표 수치 한 줄. */
function modelFoldSummary(fc: VacancyForecast | null, rec: IndustryRecommend | null): ReactNode {
  const parts: ReactNode[] = [];
  if (fc && fc.model !== "lstm-stub") parts.push(lstmPromoted(fc.skill) ? "공간 변화 전망" : "전망 검증 중");
  if (rec && rec.model !== "gnn-stub" && rec.recommendations.length) {
    parts.push(<>추천 1위 <b>{rec.recommendations[0].industry}</b> {pct(rec.recommendations[0].score)}</>);
  }
  return parts.length ? joinDot(parts) : "전망과 추천 정보 확인";
}

/* ───────────────── ① 이 상권은 어떤 플랫폼인가 (원자료) ───────────────── */

/** 한 페이지씩 보일 때(2026-11-30) 지금 단계가 보이는 부분 — 「audience」 = 유형 · 지표 · 업종 구성 · 누가 · 언제 / 「voice」 = 밖에서 뭐라고 불리나. 안 주면 한 장 전체(종전) */
type IdentityPart = "audience" | "voice";
function IdentitySection({ ident, hub, part }: { ident: NonNullable<PlatformProfile["identity"]>; hub?: DistrictSummary; part?: IdentityPart }) {
  const { categories: cats, keywords, trends, demand } = ident;
  const total = cats.total || 1;
  const ungroupedN = cats.ungrouped.reduce((s, u) => s + u.n, 0);
  const maxKw = keywords.words[0]?.n ?? 1;
  const bands = demand.bands ?? [];
  const maxBand = Math.max(...bands.map((b) => Math.max(b.flpop, b.selng ?? 0)), 1);
  const maxAge = Math.max(...(demand.ages ?? []).map((a) => a.share), 1);

  return (
    <Fold title="상권 특성 자세히 보기" open={part ? true : undefined}
      summary={<>업종 {cats.total.toLocaleString()}곳 / {cats.groups.length}군 · 시간대 {bands.length}구간
        · 키워드 {keywords.words.length}개 · 트렌드 {trends.length}계열</>}>
      {part !== "voice" && <div className="herotop">
        <div>
          <div className="herolabel">이 상권의 유형</div>
          <div className="heroarch">{ident.archetype ?? "판정할 업종 근거가 없다"}</div>
        </div>
        {hub && (
          <div className="herokpis">
            {demand.store_count != null && (
              <div className="kpi"><div className="l">점포</div><div className="v">{Math.round(demand.store_count).toLocaleString()}<small>곳</small></div></div>
            )}
            {demand.franchise_share != null && (
              <div className="kpi"><div className="l">프랜차이즈</div><div className="v">{demand.franchise_share.toFixed(1)}<small>%</small></div></div>
            )}
            {demand.open_rate != null && demand.close_rate != null && (
              <div className="kpi">
                <div className="l">개업 / 폐업률</div>
                <div className="v">{demand.open_rate.toFixed(1)}<small>/ {demand.close_rate.toFixed(1)}%</small></div>
              </div>
            )}
          </div>
        )}
      </div>}

      <div className="herogrid">
        {/* 무엇이 모여 있나 */}
        {part !== "voice" && <div className="panel">
          <h3>무엇이 모여 있나<small>업종 구성 {cats.total.toLocaleString()}곳</small></h3>
          <div className="stack">
            {cats.groups.map((g, i) => (
              <i key={g.group} style={{ width: `${(g.n / total) * 100}%`, background: GROUP_COLORS[i % GROUP_COLORS.length] }}
                 title={`${g.group} ${g.n}곳 (${pct(g.share)})`} />
            ))}
            {ungroupedN > 0 && (
              <i style={{ width: `${(ungroupedN / total) * 100}%`, background: UNGROUPED_COLOR }} title={`미분류 ${ungroupedN}곳`} />
            )}
          </div>
          <div className="glegend">
            {cats.groups.map((g, i) => (
              <details key={g.group} className="gitem">
                <summary>
                  <i style={{ background: GROUP_COLORS[i % GROUP_COLORS.length] }} />
                  <b>{g.group}</b>
                  <span>{g.n}곳 · {pct(g.share)}</span>
                </summary>
                {/* 묶음이 근거를 가리지 않게 — 어떤 라벨이 이 군에 들어갔는지 펼쳐 본다 */}
                <div className="gmembers">
                  {g.members.map((m) => <span key={m.label} className="kw">{m.label} {m.n}</span>)}
                </div>
              </details>
            ))}
            {ungroupedN > 0 && (
              <details className="gitem">
                <summary>
                  <i style={{ background: UNGROUPED_COLOR }} />
                  <b>미분류</b>
                  <span>{ungroupedN}곳 · {pct(ungroupedN / total)}</span>
                </summary>
                <div className="gmembers">
                  {cats.ungrouped.map((m) => <span key={m.label} className="kw">{m.label} {m.n}</span>)}
                </div>
                <div className="pnote">
                  업종을 확인할 수 없는 점포입니다.
                </div>
              </details>
            )}
          </div>
        </div>}

        {/* 누가·언제 오나 */}
        {part !== "voice" && <div className="panel">
          <h3>누가 · 언제 오나<small>방문 고객과 시간대</small></h3>
          {demand.ages && demand.ages.length > 0 && (
            <div className="ages">
              {demand.ages.map((a) => (
                <div key={a.band} className="agecol">
                  <div className="agebarwrap">
                    <i style={{ height: `${(a.share / maxAge) * 100}%` }} />
                  </div>
                  <div className="agev">{a.share.toFixed(0)}</div>
                  <div className="agel">{a.band}</div>
                </div>
              ))}
            </div>
          )}
          <div className="minirow">
            {demand.female_share != null && <span className="chip">여성 {demand.female_share.toFixed(1)}%</span>}
            {demand.weekend_flpop != null && <span className="chip">주말 유동 {demand.weekend_flpop.toFixed(1)}%</span>}
            {demand.weekend_selng != null && <span className="chip">주말 매출 {demand.weekend_selng.toFixed(1)}%</span>}
          </div>

          {bands.length > 0 && (
            <>
              <div className="bandhd">시간대 · 유동 대비 매출</div>
              {bands.map((b) => (
                <div key={b.band} className={`bandrow${b.band === demand.peak_band ? " peak" : ""}${b.band === demand.gap_band ? " gap" : ""}`}>
                  <span className="bl">{b.label}</span>
                  <span className="bbar">
                    <i className="f" style={{ width: `${(b.flpop / maxBand) * 100}%` }} />
                    <i className="s" style={{ width: `${((b.selng ?? 0) / maxBand) * 100}%` }} />
                  </span>
                  <span className="bv">
                    {b.band === demand.peak_band ? "최다" : b.band === demand.gap_band ? "빈틈" : ""}
                  </span>
                </div>
              ))}
              <div className="pnote">
                위 막대 = 유동인구 비중, 아래 = 매출 비중. <b>빈틈</b>은 유동 대비 매출이 가장
                낮은 구간(0~6시는 가게가 닫혀 있어 제외)이라, 이 상권이 사람은 있는데
                돈이 안 도는 시간이다.
              </div>
            </>
          )}
        </div>}

        {/* 밖에서 뭐라고 불리나 */}
        {part !== "audience" && <div className="panel">
          <h3>밖에서 뭐라고 불리나<small>블로그 언급 · 검색 트렌드 · 인스타그램</small></h3>
          <div className="kwcloud">
            {keywords.words.map((w) => (
              <span key={w.word} className="kwc"
                style={{ fontSize: `${12 + (w.n / maxKw) * 7}px` }}>
                {w.word}<i>{w.n}</i>
              </span>
            ))}
          </div>
          <div className="pnote">
            자주 언급되는 단어입니다. 긍정·부정 평가를 뜻하지 않습니다.
          </div>

          {/* 2026-11-28 사용자 지시: 공식 API 연결 전(connected=false)이면 인스타그램 카드를 그리지 않는다 — 수치가 없는 빈 카드였다.
              연결된 뒤(수집됨·대기·실패)에는 그대로 그린다. */}
          {ident.instagram?.connected && <InstagramPanel data={ident.instagram} />}
          {ident.collected && <CollectedSection data={ident.collected} />}
          {trends.length > 0 && (
            <div className="trends">
              {trends.map((t) => (
                <div key={t.keyword} className="trend">
                  <div className="trhd">
                    <b>{t.keyword}</b>
                    <span className={`trdir ${t.direction}`}>
                      {t.direction === "up" ? "▲ 상승" : t.direction === "down" ? "▼ 하락" : "— 보합"}
                      {" "}{t.change_pct > 0 ? "+" : ""}{t.change_pct}%
                    </span>
                  </div>
                  <Spark points={t.points.map((p) => p.value)} direction={t.direction} />
                  <div className="trmeta">
                    직전 3개월 {t.prior} → 최근 3개월 {t.recent}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>}
      </div>

    </Fold>
  );
}

/** 단어마다 외부 검색 링크 — 수치를 만들지 않고 원문으로 내보낸다. */
function KeywordSearchSection({ words, districtName, instagramNote }: { words: string[]; districtName: string; instagramNote: string | null }) {
  const q = (word: string) => encodeURIComponent(`${districtName} ${word}`);
  const shown = words.slice(0, 10);
  return (
    <Fold title="이 상권 검색어로 직접 찾아보기" summary={shown.length ? `단어 ${shown.length}개 · 네이버 · 인스타 링크` : "수집된 단어 없음"}>
      <p className="pnote">자주 쓰인 단어입니다. 어떤 단어가 알고리즘에 유리한지는 측정하지 않았습니다.
        광고 글이 섞여 있을 수 있으니 원문을 읽어 보세요. {instagramNote}</p>
      {shown.length === 0 && <div className="empty">이 상권에서 수집된 단어가 없습니다.</div>}
      <ul className="kwlinks">{shown.map((word) => (
        <li key={word}>
          <b>{word}</b>
          <span>
            <a href={`https://search.naver.com/search.naver?where=blog&query=${q(word)}`} target="_blank" rel="noopener noreferrer">네이버 블로그</a>
            <a href={`https://search.naver.com/search.naver?where=news&query=${q(word)}`} target="_blank" rel="noopener noreferrer">뉴스</a>
            <a href={`https://search.naver.com/search.naver?where=article&query=${q(word)}`} target="_blank" rel="noopener noreferrer">카페</a>
            <a href={`https://www.instagram.com/explore/tags/${encodeURIComponent(word.replace(/\s+/g, ""))}/`} target="_blank" rel="noopener noreferrer">인스타 태그</a>
          </span>
        </li>
      ))}</ul>
    </Fold>
  );
}

/** 수집 원문 링크와 행정동 소비를 공간 단위와 함께 표시한다. */
export function CollectedSection({ data }: { data: NonNullable<NonNullable<PlatformProfile["identity"]>["collected"]> }) {
  const channels: Record<string, string> = { blog: "블로그", cafearticle: "카페글", news: "뉴스" };
  return <div className="panel">
    <h3>이 상권의 온라인 이야기<small>네이버 검색 표본</small></h3>
    <p className="pnote">{data.online.note} 수집일 {data.online.collected_at?.slice(0, 10) ?? "미확인"} · 중복 제외 표본 {data.online.sample_count}건</p>
    {data.online.items.length === 0 ? <p>수집된 검색 콘텐츠가 없습니다.</p> : data.online.items.map(item =>
      <p key={item.link}><small>{channels[item.channel] ?? item.channel} · {item.published_at ?? "작성일 미제공"}</small><br />
        <a href={item.link} target="_blank" rel="noopener noreferrer">{item.title || "원문 보기"}</a><br />
        <small>검색어: {item.query}</small></p>)}
    <h3>주변 행정동 소비<small>주변 점포가 속한 행정동 전체</small></h3>
    <p className="pnote">{data.consumption.note}</p>
    {data.consumption.districts.length === 0 ? <p>코드가 일치하는 행정동 소비 자료가 없습니다.</p> :
      data.consumption.districts.map(d => <p key={d.code}>{d.name} · {d.quarter.slice(0, 4)}년 {d.quarter.slice(4)}분기 ·
        {d.total_won == null ? " 금액 미제공" : ` ${(d.total_won / 100000000).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}억 원`}</p>)}
    <p className="pnote">{data.consumption.source}</p>
  </div>;
}

/** 검색 트렌드 스파크라인 — 값의 절대 눈금이 아니라 흐름을 보여주는 용도다. */
function Spark({ points, direction }: { points: number[]; direction: string }) {
  if (points.length < 2) return null;
  const w = 100, h = 28;
  const min = Math.min(...points), max = Math.max(...points);
  const span = Math.max(1e-9, max - min);
  const d = points
    .map((v, i) => `${(i / (points.length - 1)) * w},${h - ((v - min) / span) * (h - 4) - 2}`)
    .join(" ");
  const color = direction === "up" ? "#E03E36" : direction === "down" ? colors.track.platform.base : colors.ui.textTertiary;
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <polyline points={d} fill="none" stroke={color} strokeWidth="1.6"
        strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* ───────────────── ② 어느 자리에 어떤 업소가 ───────────────── */

function OpeningsSection({ openings, districtName, vacant, selectedIds, onToggle: toggleSite, onClear, onOpenInPage, mySite,
  selectedLabel, rankNote, benchmarkNearby }: {
  openings: PlatformProfile["openings"]; districtName: string;
  /** 이 상권의 빈 층 수 — 이 칸의 자리(건물 단위)와 다른 수라 곁에 밝힌다 */
  vacant: VacantFloors | null;
  selectedLabel?: string | null; rankNote?: string | null;
  benchmarkNearby?: { radiusM: number; count: (site: OpeningSite) => number } | null;
  /** 3판 — 창업·옮기기 · 서빙 어휘(산출물 기준) 안 업종이면 자리가 이 업종 점수 순으로 온다 */
  mySite?: { label: string; input: string } | null;
  onOpenInPage?: (site: OpeningSite) => void;
  /** 비교 후보 — 지도 칩과 공유하므로 상위(PlatformConsole)가 든다 */
  selectedIds: string[]; onToggle: (id: string) => void; onClear: () => void;
}) {
  const [shown, setShown] = useState(SITES_PAGE);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const comparisonId = useId();
  const selectionHintId = useId();
  const sites = openings.sites;
  const selectedSites = selectedIds.flatMap((id) => sites.filter((site) => site.unit_id === id));
  const canCompare = selectedSites.length >= 2;
  // 한 번 고르면 펼친 채로 둔다 — 마지막 후보를 해제했다고 사용자 손 밑에서 접히면 안 된다.
  const [pinnedOpen, setPinnedOpen] = useState(false);
  if (selectedIds.length > 0 && !pinnedOpen) setPinnedOpen(true);
  // 한 지번에 자리가 여럿이면 이름이 똑같이 찍힌다(신사동 552-19 가 3곳). 좌표가 다른
  // 별개의 자리인데 화면에서는 중복 버그처럼 보이므로, 겹칠 때만 유닛 번호를 붙인다.
  const dupNames = useMemo(() => {
    const seen = new Map<string, number>();
    sites.forEach((s) => seen.set(s.name, (seen.get(s.name) ?? 0) + 1));
    return seen;
  }, [sites]);

  return (
    // 지도 칩으로 후보를 고르면 이 접힌 자리를 편다 — 고른 결과가 접힌 채 안 보이면
    // 칩을 눌러도 아무 일이 안 일어난 것처럼 읽힌다.
    <Fold title="어느 자리에 어떤 업소가 들어오면 좋나" badge="건물 단위" open={pinnedOpen || undefined}
      summary={mySite ? <><b>{mySite.input}</b> 점수 높은 자리부터</> : "상권 평균과 가장 다른 자리부터"}>

      <p className="pnote" role="note">업종 추천은 절반 넘게 빈 건물 {openings.unit_count}동만 골라 건물 단위로 계산해요(추천이 붙은 건물 {openings.matched_count}동).
        {vacant && ` 이 상권의 ${vacantText(vacant)}과는 세는 단위가 달라요.`}</p>
      {rankNote && <p className="pnote" role="note">{rankNote}</p>}
      {sites.length === 0 && <div className="loading">이 상권에는 업종 추천을 계산할 만큼 빈 건물이 없어요.</div>}

      {sites.length > 0 && (
        <>
          <section className="site-selection" aria-label="현재 비교 후보">
            <div className="site-selection-head">
              <div>
                <h3>{districtName}의 자리 비교</h3>
                <p>추천 매칭 반경 {openings.match_radius_m}m</p>
              </div>
              <span className="site-selection-count" role="status" aria-live="polite">
                비교 후보 {selectedSites.length}/3곳
              </span>
            </div>
            <p id={selectionHintId}>
              {selectedSites.length === 3
                ? "최대 3곳을 선택했습니다. 다른 자리를 고르려면 선택한 후보를 해제하세요."
                : "아래에서 2~3곳을 선택해 면적·층·추천 근거를 나란히 확인하세요."}
            </p>
            {selectedSites.length > 0 && (
              <ul className="site-selection-list">
                {selectedSites.map((site) => (
                  <li key={site.unit_id}>
                    <span>{site.name}<small>{site.unit_id}</small></span>
                    <button type="button" onClick={() => toggleSite(site.unit_id)}
                      aria-label={`${site.name} (${site.unit_id}) 비교에서 제외`}>해제</button>
                  </li>
                ))}
              </ul>
            )}
            <div className="site-selection-actions">
              <Button type="button" disabled={!canCompare} aria-controls={comparisonId}
                aria-expanded={canCompare && comparisonOpen}
                onClick={() => setComparisonOpen((open) => !open)}>
                {canCompare && comparisonOpen ? "비교 접기" : `선택한 ${selectedSites.length}곳 비교`}
              </Button>
              {selectedSites.length > 0 && (
                <Button type="button" variant="ghost" onClick={() => {
                  onClear(); setComparisonOpen(false);
                }}>선택 초기화</Button>
              )}
            </div>
          </section>
          <div id={comparisonId}>
            {canCompare && comparisonOpen && (
              <PlatformComparison sites={selectedSites} districtName={districtName}
                source={openings.source} distinctNote={openings.distinct_note}
                selectedLabel={selectedLabel} benchmarkNearby={benchmarkNearby} />
            )}
          </div>
          <fieldset className="site-candidates" aria-describedby={selectionHintId}>
            <legend>비교할 자리 선택</legend>
            <div className="sites">
              {sites.slice(0, shown).map((s) => (
                <SiteCard key={s.unit_id} site={s}
                  seq={(dupNames.get(s.name) ?? 0) > 1 ? s.unit_id.split("-").pop() ?? null : null}
                  selected={selectedIds.includes(s.unit_id)}
                  disabled={selectedIds.length >= 3 && !selectedIds.includes(s.unit_id)}
                  onToggle={() => toggleSite(s.unit_id)}
                  onOpenInPage={onOpenInPage && s.unit_id.startsWith(UNIT_PREFIX) ? () => onOpenInPage(s) : undefined} />
              ))}
            </div>
          </fieldset>
        </>
      )}

      {sites.length > shown && (
        <Button variant="ghost" className="more" onClick={() => setShown((n) => n + SITES_PAGE)}>
          자리 {sites.length - shown}곳 더 보기
        </Button>
      )}

      <div className="sitesrc">
        추천 점수는 입점 성공 확률이 아닙니다. 건물 대표 업종은 그 건물의 현재 업종이지 직전 입점 업종이 아닙니다.
      </div>
    </Fold>
  );
}

/** 자리 id 규약 — build_vacant_units.py 가 `vu-{건물 id}` 로 만든다. Posting 인계와 같은 계약이다. */
const UNIT_PREFIX = "vu-";

/** 자리 → Page 건물 선택. 건물 id 는 규약에서 뗀 값만 쓴다(이름·좌표로 추측하지 않는다). */
function siteToBuilding(districtId: string, site: OpeningSite): BuildingSelection {
  return { districtId, buildingId: site.unit_id.slice(UNIT_PREFIX.length), buildingName: site.name };
}

function SiteCard({ site, seq, selected, disabled, onToggle, onOpenInPage }: {
  site: OpeningSite; seq: string | null;
  selected: boolean; disabled: boolean; onToggle: () => void;
  onOpenInPage?: () => void;
}) {
  const max = site.recommendations[0]?.score ?? 1;
  return (
    <Card className={`site${selected ? " is-selected" : ""}`}>
      <label className="site-select">
        <input type="checkbox" checked={selected} disabled={disabled} onChange={onToggle}
          aria-label={`${site.name} (${site.unit_id}) 비교 후보 선택`} />
        <span>{selected ? "비교 후보에 추가됨" : "비교 후보로 선택"}</span>
      </label>
      <div className="sitehd">
        <span className="sname" title={site.name}>
          {site.name}{seq && <em> · 자리 {seq}</em>}
        </span>
        {site.matched_distance_m != null && (
          <span className="sdist" title="공실 자리에서 추천 그래프 노드까지 거리">{site.matched_distance_m}m</span>
        )}
      </div>
      <div className="smeta">
        {site.area_py != null ? `${site.area_py}평` : "면적 미제공"}
        {` · ${site.floor || "층 미제공"}`}
        {site.capacity != null && ` · ${site.capacity}호`}

      </div>

      {site.recommendations.length > 0 ? (
        <div className="srecs">
          {site.recommendations.map((r, i) => (
            <div key={r.industry} className={`srec${i === 0 ? " top" : ""}`}>
              <span className="ri">{r.industry}</span>
              <span className="rb"><i style={{ width: `${(r.score / max) * 100}%` }} /></span>
              <span className="rs">{pct(r.score)}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="snorec">
          이 자리의 추천 정보가 없습니다.
        </div>
      )}

      {/* 이 자리만의 신호 — 상권 평균을 뺀 값. 없으면 그리지 않는다(0 을 신호처럼 보이게 하지 않는다) */}
      {site.distinct && (
        <div className="sdistinct">
          상권 평균 대비 <b>{site.distinct.industry}</b>
          <span>{site.distinct.delta_pp > 0 ? "+" : ""}{site.distinct.delta_pp}p</span>
        </div>
      )}

      {site.selected && (
        <div className="sdistinct">
          {site.selected.label ?? site.selected.industry}{" "}
          {site.selected.score != null
            ? <>자리 점수 <b>{pct(site.selected.score)}</b>
              {site.selected.district_mean != null && <> · 상권 평균 {pct(site.selected.district_mean)}</>}
              {site.selected.delta_pp != null && <span>{site.selected.delta_pp > 0 ? "+" : ""}{site.selected.delta_pp}p</span>}</>
            : <span className="value-absent">{site.selected.rank_note ?? "상위 3개 밖"}</span>}
        </div>
      )}
      {site.floor_units && site.floor_units.length > 0 && (
        <div className="swas">이 건물 빈 층 후보 <b>{site.floor_units.map((u) => `${u.floor_label ?? "층 미상"}${u.certainty === "probable" ? " 추정" : ""}`).slice(0, 4).join(" · ")}</b>
          {site.floor_units.length > 4 && ` 외 ${site.floor_units.length - 4}`}</div>
      )}
      {site.was && <div className="swas">건물 대표 업종 <b>{site.was}</b></div>}
      {onOpenInPage && (
        <button type="button" className="site-open-page" onClick={onOpenInPage}
          aria-label={`${site.name} Page에서 이 건물 보기`}>Page에서 이 건물 보기 →</button>
      )}
    </Card>
  );
}

/* ───────────────── 근거 ①: LSTM 공실 예측 ───────────────── */

function ForecastCard({ fc, err, quarters, onQuarters }: {
  fc: VacancyForecast | null; err: string | null;
  quarters: number; onQuarters: (q: number) => void;
}) {
  const stub = fc?.model === "lstm-stub";
  const promoted = lstmPromoted(fc?.skill ?? null);
  return (
    <section className="card">
      <div className="chead"><h2>공실 전망 <span className="badge is-warn">{promoted ? "추정" : "현재값 기준"}</span></h2></div>
      {err && <div className="empty">이 상권의 전망 정보를 제공할 수 없습니다.</div>}
      {!err && !fc && <div className="empty">전망 불러오는 중…</div>}
      {stub && <div className="empty">예시 데이터입니다. 실제 상권 전망으로 사용할 수 없습니다.</div>}
      {fc && !stub && <>
        {promoted && <div className="seg" role="group" aria-label="전망 기간">
          {QUARTERS.map((q) => <button key={q} aria-pressed={quarters === q} className={quarters === q ? "on" : ""} onClick={() => onQuarters(q)}>+{q}분기</button>)}
        </div>}
        <p className="recnote">{promoted
          ? "공간 변화 전망은 모델 근거를 참고하세요. 입점 판단은 개별 자리 조건으로 비교하세요."
          : "예측의 신뢰성을 확인 중입니다. 미래 변화가 없다는 뜻은 아닙니다."}</p>
      </>}
    </section>
  );
}

function RecommendCard({ rec, err }: { rec: IndustryRecommend | null; err: string | null }) {
  const stub = rec?.model === "gnn-stub";
  const max = rec?.recommendations.length ? rec.recommendations[0].score : 1;
  return (
    <section className="card">
      <div className="chead"><h2>추천 업종 <span className="badge is-model">AI 추천</span></h2></div>
      {err && <div className="empty">이 상권의 추천 정보를 제공할 수 없습니다.</div>}
      {!err && !rec && <div className="empty">추천 불러오는 중…</div>}
      {stub && <div className="empty">예시 데이터입니다. 실제 입점 판단에 사용할 수 없습니다.</div>}
      {rec && !stub && rec.recommendations.length === 0 && <div className="empty">이 상권의 추천 정보가 없습니다.</div>}
      {rec && !stub && rec.recommendations.length > 0 && <>
        <div className="recs">{rec.recommendations.map((r, i) => (
          <div key={r.industry} className={`recrow${i === 0 ? " top" : ""}`}>
            <span className="rank">{i + 1}</span><span className="rind">{r.industry}</span>
            <span className="rbar"><i style={{ width: `${(r.score / max) * 100}%` }} /></span><span className="rsc">{pct(r.score)}</span>
          </div>
        ))}</div>
        <p className="recnote">상권 전체의 추천 점수이며 입점 성공 확률이 아닙니다. 개별 공간의 추천은 자리 목록에서 확인하세요.</p>
      </>}
    </section>
  );
}

/* ───────────────── 감성 (시드) ───────────────── */

function SentimentSection({ zones, hub }: { zones: Zone[] | null; hub?: DistrictSummary }) {
  return (
    <Fold title="동네별 공간 현황" badge="행정동 단위"
      summary={zones === null ? "구역 불러오는 중…" : `행정동 ${zones.length}개`}>
      <div className="zonenote">행정동별 점포·건물 수를 비교하세요.</div>
      {hub && <CaveatNote district={hub} />}
      {!zones && <div className="empty">구역 불러오는 중…</div>}
      {zones && zones.length === 0 && (
        <div className="empty">이 상권의 동네별 정보가 아직 없습니다.</div>
      )}
      {zones && zones.length === 1 && (
        <div className="zonesum">이 거점은 <b>행정동 하나</b> 안에 있다 — 구역이 거점 전체와 같다.</div>
      )}
      <div className="zones">
        {(zones ?? []).map((z) => (
          <div key={z.id} className="zone">
            <div className="zhead">
              <span className="zname">{z.n}</span>
            </div>
            <div className="zmeta">
              {z.grp} · 점포 {z.stores?.toLocaleString() ?? "—"} · 건물 {z.buildings ?? "—"}동
              {z.capacity !== null && ` · 상업 ${z.capacity.toLocaleString()}호`}
            </div>
            {/* 감성이 들어오면 그때 그린다. 지금은 없다는 사실을 그린다 — 빈 칸으로 두면
                "0 인가 없는 건가"를 화면이 말해 주지 않는다. */}
            <div className="zsent">
              {z.s === null
                ? <span className="value-absent">감성 실측 없음</span>
                : <>감성 {z.s.toFixed(1)}
                    {z.d !== null && <> · {z.d >= 0 ? "▲" : "▼"}{Math.abs(z.d).toFixed(1)}</>}</>}
            </div>
            {z.f.length > 0 && (
              <div className="zkw">
                {z.f.map(([label, delta], i) => <span key={i} className="kw">{label} {delta}</span>)}
              </div>
            )}
          </div>
        ))}
      </div>
    </Fold>
  );
}
