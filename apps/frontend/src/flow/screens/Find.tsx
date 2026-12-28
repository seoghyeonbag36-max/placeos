/**
 * ① 상권 찾기(PLATFORM) — 2026-12-22 부터 창업자의 첫 질문은 **분야**다(Start → 손님 · 시간 · 파는 것 → 상권 종류 → 맞춤 상권은 screens/Match).
 * 화면설계서 5판 §5-1: Q2 업종(바꾸기 · 옮기기 · 상권부터 고르기) · Q2-1 직접 적기 · Q3 지금 상권 ·
 * R1 상권 순위(+ 비교 모드 → R1-c 상권 나란히 보기 · screens/Compare) · R1-p 업종 순위(바꾸기) · Q-p 무엇부터 ·
 * Q4 상권 직접 고르기 · R2 상권 소개.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { BusinessGoal } from "@/lib/businessProfile";
import { CORRIDOR_ID, type DistrictSummary, type IndustryFitRow, type IndustryOption } from "@/lib/api";
import { COMPARE_MAX } from "@/lib/districtCompare";
import { fitGroups, rankText } from "@/lib/fitGroups";
import { groupName, groupOf, siteRankGroups } from "@/lib/districtMapModel";
import { SITE_DEFAULT_REGION, SITE_LABEL, SITE_SCOPE_KEY, showsCrossRegion, showsDistrictTypes } from "@/lib/siteScope";
import { distinctDistrictColors } from "@/lib/districtColors";
import { countStep } from "@/lib/stepCount";
import { DistrictMap } from "../DistrictMap";
import { useFlow } from "../context";
import { httpStatus, useFlowData, useLoad } from "../data";
import { eun, iga, ro } from "../format";
import { comparePath, corridorPath, explorePath, go, replace } from "../route";
import { setDistrict, setFieldFirst, setGoal, setHomeDistrict, setIndustry, setRegionFirst, setStartupDistrict, setTarget } from "../state";
import { ITEM_Q, matchBody } from "../target";
import {
  Badge, BottomCTA, ChoiceList, CloseButton, Details, FlowScreen, IconChevron, LoadError, ResultView, Row, RowList, Sheet,
  SkeletonRows, TextButton, WarnLine,
} from "../ui";
import {
  GOAL_LABEL, PPPP_STEPS, districtById, hasRanking, industryOf, matches, useDistrictName, useDistricts,
  useIndustries, useNeed,
} from "./common";
import IndustryIcon from "@/components/IndustryIcons";
import { PLAN_ON_SCREEN } from "@/lib/screenFlags";
import { floorCounts, vacantText } from "@/lib/vacancyLabels";

/* ── 분야 — 창업자의 첫 질문 ─────────────────────────────────────────────── */

/** 업종 타일 — 이름 위에 그림. 끝에 「기타 · 직접 적기」 */
const industryTiles = (list: IndustryOption[], desc?: (o: IndustryOption) => string | undefined) => [
  ...list.map((o) => ({ value: o.key, title: <><span className="fl-tile-icon"><IndustryIcon industryKey={o.key} /></span>{o.label}</>, desc: desc?.(o) })),
  { value: "other", title: <><span className="fl-tile-icon"><IndustryIcon industryKey="other" /></span>기타 · 직접 적기</> },
];

const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** 2026-12-22 사용자 지시 「창업자는 우선 창업하는 분야 선택」 — 그전 두 질문(어떤 준비를 하고 계세요? · 무엇부터 정해 볼까요?)을 대신한다.
 *  업종 바꾸기 · 상권 옮기기 · 상권부터 고르기는 아래 링크로 남긴다. 상권 종류가 없는 범위(서울 밖)는 종전 상권 순위로 간다.
 *  2026-12-27: 분야를 고르면 파는 것을 바로 아래에서 묻고, 그 둘만으로 맞춤 상권을 먼저 볼 수 있다. 「다음 질문도 답하기」가 종전 길이다 */
export function Start() {
  const { state, update, token, openLogin } = useFlow();
  const data = useFlowData();
  const list = useIndustries();
  const short = showsDistrictTypes();
  const items = useLoad(short ? "founder-items" : null, data.founderItems);
  const t = state.target;
  const field = short && state.goal === "start" && state.industryKey !== "other" ? state.industryKey : null;
  const mine = items.status === "ready" ? items.data.items.filter((i) => i.industry === field) : [];
  const picked = mine.find((i) => i.key === t.item) ?? null;
  const [touched, setTouched] = useState(false);
  const below = useRef<HTMLElement>(null);
  // 분야를 고르면 아래에 생긴 질문이 하단 버튼에 가리지 않게 올린다 — 고르기 전에는 움직이지 않는다
  useEffect(() => {
    if (touched) below.current?.scrollIntoView?.({ block: "nearest", behavior: still() ? "auto" : "smooth" });
  }, [touched, field, items.status, t.item]);
  const choose = (key: string) => {
    if (short && !touched) countStep("start-picked");
    setTouched(true);
    update((s) => (key === "other" ? setFieldFirst(s) : setIndustry(setFieldFirst(s), key)));
    if (key === "other" || !short) go(key === "other" ? "/industry/other" : "/districts");
  };
  const chooseItem = (key: string) => {
    if (key === t.item) return;
    // 오는 방법 · 가격대는 품목마다 답이 다르다 — 묻지 않은 답을 채우지 않고 비운다
    const patch = { item: key, itemLabel: mine.find((i) => i.key === key)?.label ?? null, visit: null, pay: null };
    update((s) => setTarget(s, patch));
    data.prefetch(() => data.districtMatch(matchBody({ ...t, ...patch })), () => data.founderSpots(field, key === "other" ? null : key));
  };
  // 상권부터 고르던 사람이 같은 분야로 이어 가도 여기서부터는 분야부터 고르는 길이다
  const next = (path: string) => { update(setFieldFirst); go(path); };
  const wait = !t.item && items.status !== "error";
  const already = (goal: BusinessGoal) => { update((s) => setGoal(s, goal)); go("/industry"); };
  return (
    <FlowScreen back={null}
      right={token ? <CloseButton /> : <button type="button" className="fl-textbtn" onClick={openLogin}>로그인</button>}
      title="어떤 분야로 창업하세요?"
      sub={short ? "분야와 파는 것만 고르면 맞는 상권을 바로 볼 수 있어요. 손님과 시간은 결과를 보면서 넣어도 돼요." : "분야를 고른 다음 상권을 골라요."}
      cta={field && (
        <BottomCTA stack primary={{ label: wait ? "파는 것을 골라 주세요" : "맞는 상권 먼저 보기", disabled: wait, onClick: () => { countStep("start-result"); next("/matched"); } }}
          secondary={{ label: "다음 질문도 답하기", onClick: () => next("/customer") }} />
      )}>
      {list.status === "loading" && <SkeletonRows n={4} label="분야를 불러오는 중" />}
      {list.status === "error" && <LoadError what="분야 목록" error={list.error} onRetry={list.retry} />}
      {list.status === "ready" && (
        <div className={short ? "fl-fields" : undefined}>
          <ChoiceList tiles label="창업 분야" value={state.goal === "start" ? state.industryKey : null}
            options={industryTiles(list.data)} onChoose={choose} />
        </div>
      )}
      {field && list.status === "ready" && (
        <section ref={below} className="fl-below" aria-label="파는 것">
          <h2 className="fl-h2">{ITEM_Q[field] ?? "무엇을 파세요?"}</h2>
          {items.status === "loading" && <SkeletonRows n={1} label="품목을 불러오는 중" />}
          {items.status === "error" && <p className="fl-note">품목을 불러오지 못했어요. <TextButton onClick={items.retry}>다시 시도</TextButton></p>}
          {items.status === "ready" && (
            <ChoiceList tiles="chip" label="파는 것" value={t.item} onChoose={chooseItem}
              options={[...mine.map((i) => ({ value: i.key, title: i.label })), { value: "other", title: "목록에 없어요" }]} />
          )}
          {items.status === "ready" && picked && (
            <p className="fl-note">
              서울 상권 {items.data.n}곳에 {eun(picked.label)} {picked.stores.toLocaleString("ko-KR")}곳 있어요.
              {!picked.ranked && " 가게가 적어 상권 순서에는 쓰지 않아요."}
            </p>
          )}
        </section>
      )}
      <div className="fl-actions">
        <TextButton onClick={() => { update(setRegionFirst); go("/districts"); }}>마음에 둔 상권이 이미 있어요</TextButton>
        <TextButton onClick={() => already("pivot")}>지금 가게 업종을 바꿔요</TextButton>
        <TextButton onClick={() => already("move")}>하던 장사를 다른 동네로 옮겨요</TextButton>
      </div>
      <p className="fl-foot">로그인 없이 끝까지 볼 수 있어요. 저장할 때만 로그인해요.</p>
      {/* 2026-11-28: 시작 질문은 창업자 세 가지뿐이라 건물주가 들어올 문이 없었다. 창업자 흐름은 그대로 두고 조용한 링크만 더한다. */}
      <p className="fl-foot"><TextButton onClick={() => go("/owner")}>건물주이신가요? 빈 자리 올리기</TextButton></p>
      {/* 2026-11-30(7판 R0): 이 질문 앞에 입장 선택이 생겼다 — 잘못 들어왔으면 거기로 돌아간다 */}
      <p className="fl-foot"><TextButton onClick={() => go("/role")}>입장 바꾸기</TextButton></p>
    </FlowScreen>
  );
}

/** 「어느 지역에서 창업하시나요?」 단계는 뺐다(2026-11-11 사용자 결정 — 사이트가 서울만 보여 고를 지역이 하나다 · lib/siteScope).
 *  옛 주소(#/startup-region)로 오면 다음 단계로 넘긴다 */
export function StartupRegion() {
  const { state } = useFlow();
  const to = state.goal === "start" && (state.startupOrder === "region" || state.industryKey) ? "/districts" : "/start";
  // 주소만 바꾸고 그 화면을 바로 그린다 — 주소로 바로 열면 화면 전환 신호가 흐름의 귀보다 먼저 나가 빈 화면에 멈출 수 있다
  useEffect(() => { replace(to); }, [to]);
  return to === "/districts" ? <Districts /> : <Start />;
}

/** 보이는 지역이 하나면 그 이름(「서울」) — 상권 고르기 제목과 목록 범위에 쓴다 */
function onlySiteRegion(): string | null {
  const groups = siteRankGroups();
  return groups.length === 1 ? groups[0].name : null;
}

export function StartupDistrict() {
  const { state, update } = useFlow();
  const ok = useNeed(state.goal === "start" && state.startupOrder === "region", "/start");
  if (!ok) return null;
  // 지역을 따로 묻지 않는다(2026-11-11) — 보이는 지역이 하나면 그 지역, 아니면 전에 고른 지역(없으면 보이는 상권 전부)
  const region = onlySiteRegion() ?? state.startupRegion ?? null;
  // 2026-11-08: 목록 옆에 그 지역 상권 지도를 깐다 — 상권마다 다른 색으로 구역을 칠한다(서울 81곳 81색 · DistrictMap)
  return <FlowScreen mapWide back="/start" caption={`상권별 창업${region ? ` · ${region}` : ""}`}
    title={region ? `${region}의 어느 상권에서 창업하시나요?` : "어느 상권에서 창업하시나요?"}
    sub="공개된 상권 중 한 곳을 고른 다음 업종을 선택해요. 지도에서 색칠된 구역을 눌러도 돼요.">
    <DistrictMapPicker region={region} emptyHint="다른 검색어를 입력해 주세요." onPick={(d) => {
      update((s) => setStartupDistrict(s, d.id));
      go("/industry");
    }} />
  </FlowScreen>;
}

/** 상권 고르기 목록 + 지도(2026-11-08) — 줄의 점과 지도 구역이 같은 색이다. 줄을 누르면 바로 다음 질문, 지도 구역을 누르면
 *  아래 카드에서 한 번 더 확인한다(지도를 끌다 잘못 눌러 넘어가지 않게). 줄에 마우스 · 포커스를 두면 지도 구역이 강조된다. */
function DistrictMapPicker({ region, onPick, emptyHint }: { region: string | null; onPick: (d: DistrictSummary) => void; emptyHint: string }) {
  const ds = useDistricts();
  const data = useFlowData();
  const outlines = useLoad("outlines", data.outlines);
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  // 메모 키는 응답 배열 자체다 — useLoad 는 렌더마다 새 상자({...결과, retry})를 돌려줘서, 상자를 키로 쓰면 색 · 설명 Map 이 매번
  // 새로 생기고 지도가 구역을 다시 그리며 카메라를 지역 전체로 되돌린다(2026-11-08 리뷰 — 확대해 둔 지도가 가리킬 때마다 튀었다)
  const all = ds.status === "ready" ? ds.data : null;
  const regional = useMemo(() => (all
    ? all.filter((d) => !region || groupName(groupOf(d)) === region).sort((a, b) => a.name.localeCompare(b.name, "ko"))
    : []), [all, region]);
  const colors = useMemo(() => distinctDistrictColors(regional), [regional]);
  const shown = useMemo(() => regional.filter((d) => matches(d, q)), [regional, q]);
  const matchIds = useMemo(() => new Set(shown.map((d) => d.id)), [shown]);
  const outlineHubs = outlines.status === "ready" ? outlines.data?.hubs ?? null : null;
  // 상권 유형 라벨(2026-10-09 서울 상권 유형 분류표 · 외곽선 응답의 type_name) — 색과 함께 짧은 설명으로 보인다.
  // 2026-11-08 사용자 결정: **서울만** 보인다. 경기 · 광주 · 전주는 placeos.co.kr 반영 확인 뒤 따로 지시한다(그때까지 설명 없음).
  const typeLabels = useMemo(() => {
    const out = new Map<string, { name: string; manual: boolean }>();
    const byId = new Map((outlineHubs ?? []).map((o) => [o.id, o]));
    for (const d of regional) {
      const o = byId.get(d.id);
      if (groupOf(d) === "seoul" && o?.type_name) out.set(d.id, { name: o.type_name, manual: o.type_is_manual });
    }
    return out;
  }, [outlineHubs, regional]);
  const descriptions = useMemo(() => new Map([...typeLabels].map(([id, t]) => [id, t.name])), [typeLabels]);
  // 지도에서 고른 상권을 목록에서도 보이게 — **목록 칸 안에서만** 그 줄까지 내린다. 좁은 화면(≤900px)은 목록이 문서 흐름이라
  // (스스로 스크롤하지 않는다) 내리지 않는다 — scrollIntoView 는 문서까지 굴려 지도와 「이 상권으로 계속」 카드를 화면 밖으로 밀어냈다
  useEffect(() => {
    if (!selectedId) return;
    const row = Array.from(document.querySelectorAll<HTMLElement>("[data-district-row]"))
      .find((el) => el.dataset.districtRow === selectedId);
    const list = row?.closest<HTMLElement>(".fl-dmap-list");
    if (!row || !list || getComputedStyle(list).overflowY === "visible" || typeof list.scrollTo !== "function") return;
    const top = row.offsetTop, bottom = top + row.offsetHeight;
    if (top < list.scrollTop || bottom > list.scrollTop + list.clientHeight) {
      list.scrollTo({ top: Math.max(0, top - list.clientHeight / 3), behavior: "smooth" });
    }
  }, [selectedId]);
  if (ds.status === "loading") return <SkeletonRows n={6} label="상권 목록을 불러오는 중" />;
  if (ds.status === "error") return <LoadError what="상권 목록" error={ds.error} onRetry={ds.retry} />;
  const selected = regional.find((d) => d.id === selectedId) ?? null;
  const selectedType = selected ? typeLabels.get(selected.id) ?? null : null;
  const manualN = [...typeLabels.values()].filter((t) => t.manual).length;
  const typeTitle = (t: { manual: boolean }) => (t.manual ? "상권 유형: 사람이 붙인 라벨(2026-10-09 분류표)" : "상권 유형: 원본 데이터 분류(2026-10-09 분류표)");
  return (
    <div className="fl-dmap">
      <div className="fl-dmap-side">
        <label className="fl-search">
          <span className="sr-only">동네 이름으로 찾기</span>
          <input type="search" value={q} placeholder="동네 이름으로 찾기" onChange={(e) => setQ(e.target.value)} />
        </label>
        <p className="fl-dmap-count">{region ?? "공개"} 상권 {regional.length}곳{q ? ` · 찾은 상권 ${shown.length}곳` : ""} · 점 색 = 지도 구역 색</p>
        {typeLabels.size > 0 && (
          <p className="fl-dmap-count">설명 = 상권 유형(2026-10-09 서울 분류표 · 사람이 붙인 라벨 {manualN}곳 · 원본 데이터 분류 {typeLabels.size - manualN}곳)</p>
        )}
        {shown.some((d) => d.caveat) && (
          <p className="fl-foot">* 공실률 비교 시 주의가 필요한 상권이에요. 자세한 이유는 상권 상세에서 확인해 주세요.</p>
        )}
        {shown.length === 0 ? (
          <p className="fl-empty">{region ? `${region}에서 조건에 맞는 공개 상권이 없어요.` : "찾는 상권이 없어요."} {emptyHint}</p>
        ) : (
          <ul className="fl-rows fl-dmap-list" aria-label="상권">
            {shown.map((d) => (
              <li key={d.id} data-district-row={d.id}
                className={"fl-row" + (d.id === selectedId ? " is-picked" : "") + (d.id === hoverId ? " is-hot" : "")}>
                <button type="button" className="fl-row-btn" onClick={() => onPick(d)}
                  onMouseEnter={() => setHoverId(d.id)} onMouseLeave={() => setHoverId((h) => (h === d.id ? null : h))}
                  onFocus={() => setHoverId(d.id)} onBlur={() => setHoverId((h) => (h === d.id ? null : h))}>
                  <i className="fl-dmap-dot" style={{ background: colors.get(d.id) }} aria-hidden="true" />
                  <span className="fl-row-main">
                    <span className="fl-row-title">{d.name}{d.caveat ? <span className="fl-caveat-mark" title={d.caveat}>*</span> : null}</span>
                    <span className="fl-row-meta">
                      {typeLabels.has(d.id) && (
                        <span className="fl-dmap-type" style={{ "--c": colors.get(d.id) } as CSSProperties}
                          title={typeTitle(typeLabels.get(d.id)!)}>{typeLabels.get(d.id)!.name}</span>
                      )}
                      {`${d.gu}${d.vacancy_rate != null ? ` · 공실률 ${d.vacancy_rate}%` : ""}`}
                    </span>
                  </span>
                  <span className="fl-row-chev"><IconChevron /></span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <DistrictMap districts={regional} matchIds={matchIds} outlines={outlineHubs} colors={colors} descriptions={descriptions}
        selectedId={selectedId} hoverId={hoverId} onSelect={setSelectedId} onHover={setHoverId}
        label={`${region ?? "공개"} 상권 지도, 상권마다 다른 색`}>
        {selected && (
          <div className="fl-dmap-card" role="group" aria-label="지도에서 고른 상권">
            <i className="fl-dmap-dot" style={{ background: colors.get(selected.id) }} aria-hidden="true" />
            <span className="fl-dmap-card-main">
              <b>{selected.name}</b>
              <span>{selectedType ? `${selectedType.name} · ` : ""}{selected.gu}{selected.vacancy_rate != null ? ` · 공실률 ${selected.vacancy_rate}%` : ""}{selected.caveat ? " · 비교 시 주의" : ""}</span>
            </span>
            <button type="button" className="fl-dmap-go" onClick={() => onPick(selected)}>이 상권으로 계속</button>
            <button type="button" className="fl-dmap-x" aria-label="고른 상권 닫기" onClick={() => setSelectedId(null)}>✕</button>
          </div>
        )}
        {(outlines.status === "error" || (outlines.status === "ready" && !outlineHubs)) && (
          <p className="fl-dmap-note" role="note">구역 외곽선을 불러오지 못해 상권 중심에 원으로 표시했어요.</p>
        )}
      </DistrictMap>
    </div>
  );
}

/* ── Q2 업종 — 바꾸기 · 옮기기 · 상권부터 고르기(새 가게의 분야는 첫 화면 Start 가 묻는다) ─────────── */

const INDUSTRY_Q: Record<BusinessGoal, string> = {
  start: "어떤 가게를 여시나요?", move: "어떤 가게를 하고 계세요?", pivot: "지금은 어떤 가게인가요?",
};

export function Industry() {
  const { state, update } = useFlow();
  const data = useFlowData();
  const list = useIndustries();
  const regionFirst = state.goal === "start" && state.startupOrder === "region";
  const ok = useNeed(!!state.goal && (state.goal !== "start" || regionFirst), "/start");
  const districtOk = useNeed(!regionFirst || !!state.districtId, "/districts");
  if (!ok || !districtOk || !state.goal) return null;
  const goal = state.goal;
  const next = (key: string) => {
    if (key === "other") { go("/industry/other"); return; }
    update((s) => setIndustry(s, key));
    data.prefetch(data.districts);
    go(regionFirst ? `/district/${encodeURIComponent(state.districtId!)}` : "/home-district");
  };
  return (
    <FlowScreen back={regionFirst ? "/districts" : "/start"} caption={`상권 찾기 · ${GOAL_LABEL[goal]}`} title={INDUSTRY_Q[goal]}
      sub={regionFirst ? "고른 상권에서 시작할 업종을 선택해요. 다음으로 이 상권의 결과를 보여 드려요." : goal === "pivot" ? "지금 업종을 기준으로 이 상권에 맞는 업종을 견줘 드려요." : "업종에 맞는 상권부터 보여 드려요."}>
      {list.status === "loading" && <SkeletonRows n={4} label="업종 목록을 불러오는 중" />}
      {list.status === "error" && <LoadError what="업종 목록" error={list.error} onRetry={list.retry}
        other={{ label: regionFirst ? "상권 다시 고르기" : "상권부터 고르기", onClick: () => go(regionFirst ? "/districts" : "/district-search") }} />}
      {list.status === "ready" && (
        <ChoiceList tiles label="업종" value={state.industryKey} onChoose={next}
          options={industryTiles(list.data, (o) => (goal === "move" && !hasRanking(o) ? "상권은 직접 골라요" : undefined))} />
      )}
    </FlowScreen>
  );
}

/* ── Q2-1 업종 직접 적기 ──────────────────────────────────────────────────── */

export function IndustryOther() {
  const { state, update } = useFlow();
  const [text, setText] = useState(state.industryKey === "other" ? state.customIndustry ?? "" : "");
  const ok = useNeed(!!state.goal, "/start");
  const regionFirst = state.goal === "start" && state.startupOrder === "region";
  const districtOk = useNeed(!regionFirst || !!state.districtId, "/districts");
  if (!ok || !districtOk || !state.goal) return null;
  const goal = state.goal;
  const value = text.trim();
  const submit = () => {
    if (!value) return;
    update((s) => setIndustry(s, "other", value.slice(0, 120)));
    go(regionFirst ? `/district/${encodeURIComponent(state.districtId!)}` : goal !== "start" ? "/home-district"
      : showsDistrictTypes() ? "/customer" : "/districts");
  };
  return (
    <FlowScreen back={goal === "start" && !regionFirst ? "/start" : "/industry"} caption={`상권 찾기 · ${GOAL_LABEL[goal]}`} title="어떤 가게인지 적어 주세요"
      sub="적은 업종은 순위·본전 계산 없이 빈 자리와 월세까지 볼 수 있어요."
      cta={<BottomCTA primary={{ label: "다음", onClick: submit, disabled: !value }} />}>
      <label className="fl-textfield">
        <span className="sr-only">업종</span>
        <input autoFocus maxLength={120} value={text} placeholder="예: 도자기 공방" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }} />
      </label>
    </FlowScreen>
  );
}

/** 서빙 도시 이름 — 「서울·고양·파주」. 2026-10-26 까지는 「서울」 하나라 문구에 박혀 있었다 */
const CITY_ORDER = ["서울", "고양", "파주"];
function cityNames(list: DistrictSummary[]): string {
  const names = [...new Set(list.map((d) => d.city_name).filter(Boolean))];
  names.sort((a, b) => (CITY_ORDER.indexOf(a) + 1 || 99) - (CITY_ORDER.indexOf(b) + 1 || 99));
  return names.join("·") || SITE_LABEL;
}

/* ── 상권 고르기 목록 — Q3 · Q4 가 같이 쓴다 ─────────────────────────────── */

function DistrictPickList({ onPick, emptyHint, region }: { region?: string | null; onPick: (d: DistrictSummary) => void; emptyHint: string }) {
  const ds = useDistricts();
  const [q, setQ] = useState("");
  if (ds.status === "loading") return <SkeletonRows n={6} label="상권 목록을 불러오는 중" />;
  if (ds.status === "error") return <LoadError what="상권 목록" error={ds.error} onRetry={ds.retry} />;
  const shown = ds.data.filter((d) => (!region || groupName(groupOf(d)) === region) && matches(d, q)).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return (
    <>
      <label className="fl-search">
        <span className="sr-only">동네 이름으로 찾기</span>
        <input type="search" value={q} placeholder="동네 이름으로 찾기" onChange={(e) => setQ(e.target.value)} />
      </label>
      {shown.some((d) => d.caveat) && (
        <p className="fl-foot">* 공실률 비교 시 주의가 필요한 상권이에요. 자세한 이유는 상권 상세에서 확인해 주세요.</p>
      )}
      {shown.length === 0 ? (
        <p className="fl-empty">{region ? `${region}에서 조건에 맞는 공개 상권이 없어요.` : `찾는 상권이 없어요. 지금은 ${cityNames(ds.data)} ${ds.data.length}개 상권이 있어요.`} {emptyHint}</p>
      ) : (
        <RowList label="상권">
          {shown.map((d) => (
            <Row key={d.id} title={<>{d.name}{d.caveat ? <span className="fl-caveat-mark" title={d.caveat}>*</span> : null}</>}
              meta={`${d.gu}${d.vacancy_rate != null ? ` · 공실률 ${d.vacancy_rate}%` : ""}`} onClick={() => onPick(d)} />
          ))}
        </RowList>
      )}
    </>
  );
}

/* ── Q3 지금 가게 상권(바꾸기·옮기기) ─────────────────────────────────────── */

export function HomeDistrict() {
  const { state, update } = useFlow();
  const data = useFlowData();
  const list = useIndustries();
  const ok = useNeed(!!state.goal && state.goal !== "start" && !!state.industryKey, state.goal ? "/industry" : "/start");
  if (!ok) return null;
  const ind = industryOf(state.industryKey, state.customIndustry, list.status === "ready" ? list.data : null);
  return (
    <FlowScreen back="/industry" caption={`상권 찾기 · ${ind?.label ?? GOAL_LABEL[state.goal!]}`} title="지금 가게는 어느 상권에 있나요?">
      <DistrictPickList emptyHint="가까운 상권을 골라 주세요." onPick={(d) => {
        update((s) => setHomeDistrict(s, d.id));
        if (state.goal === "pivot") {
          data.prefetch(() => data.districtIndustries(d.id));
          go("/industries");
        } else {
          if (hasRanking(ind)) data.prefetch(() => data.industryFit(state.industryKey!));
          go("/districts");
        }
      }} />
    </FlowScreen>
  );
}

/* ── R1 상권 순위 ────────────────────────────────────────────────────────── */

/** 순위 한 줄 — 오른쪽 빈 1층 수는 그 상권 층 산출물에서 센다(상위 5곳만 요청) */
function RankLine({ row, onPick, pinned, rankLabel }: { row: IndustryFitRow; onPick: () => void; pinned?: boolean; rankLabel?: string }) {
  const data = useFlowData();
  const floors = useLoad(`fs:${row.district_id}`, () => data.floorSummary(row.district_id));
  const vacant1f = floors.status === "ready" ? floors.data.by_floor["1"] ?? 0 : null;
  return (
    <Row pinned={pinned} rank={rankLabel ?? row.fit_rank ?? "–"} onClick={onPick}
      title={row.name ?? row.district_id} meta={row.gu ?? undefined}
      right={<>
        <b>{floors.status === "loading" ? "빈 1층 …" : floors.status === "error" ? (httpStatus(floors.error) === 404 ? "층 자료 없음" : "빈 1층 ?") : `빈 1층 ${vacant1f}곳`}</b>
        <span>{row.rent_1f_per_pyeong != null ? `1층 평당 ${row.rent_1f_per_pyeong}만원${row.rent_shared ? "*" : ""}` : "월세 통계 없음"}</span>
      </>} />
  );
}

/** 나란히 볼 상권 고르기 한 줄(R1 비교 모드) — 누르면 담고 뺀다. 순위는 그대로 읽어 준다 */
function PickLine({ row, on, disabled, pinned, onToggle }: { row: IndustryFitRow; on: boolean; disabled: boolean; pinned?: boolean; onToggle: () => void }) {
  return (
    <li className={"fl-row" + (pinned ? " is-pinned" : "")}>
      <button type="button" className="fl-row-btn" role="checkbox" aria-checked={on} disabled={disabled} onClick={onToggle}>
        <span className={"fl-pick" + (on ? " is-on" : "")} aria-hidden="true">{on ? "✓" : ""}</span>
        <span className="fl-row-main">
          <span className="fl-row-title">{row.name ?? row.district_id}</span>
          <span className="fl-row-meta">{[pinned ? "지금 내 상권" : null, rankText(row, true), row.gu].filter(Boolean).join(" · ")}</span>
        </span>
      </button>
    </li>
  );
}

/** 상권별 창업은 같은 상권 목록 주소에서 업종보다 먼저 상권을 고른다. */
export function Districts() {
  const { state } = useFlow();
  return state.goal === "start" && state.startupOrder === "region" ? <StartupDistrict /> : <DistrictRankings />;
}

function DistrictRankings() {
  const { state, update } = useFlow();
  const data = useFlowData();
  const list = useIndustries();
  const ok = useNeed(!!state.goal && !!state.industryKey && (state.goal === "start" || !!state.homeDistrictId),
    !state.goal || (state.goal === "start" && !state.industryKey) ? "/start" : !state.industryKey ? "/industry" : "/home-district");
  // 새 가게는 분야부터 골라 상권 종류까지 본 뒤 「업종 순위로 보기」로 온다. 상권 종류가 없는 범위는 분야 다음이 이 화면이다
  const backTo = state.goal !== "start" ? "/home-district" : showsDistrictTypes() ? "/district-types" : "/start";
  const ind = industryOf(state.industryKey, state.customIndustry, list.status === "ready" ? list.data : null);
  const ranked = hasRanking(ind);
  const fit = useLoad(ok && ranked && ind ? `fit:${ind.key}` : null, () => data.industryFit(ind!.key));
  const publicDistricts = useLoad(ok ? "districts" : null, data.districts);
  const [region, setRegion] = useState<string | null>(state.goal === "start" ? state.startupRegion ?? null : null);
  const [why, setWhy] = useState(false);
  const [expandedRegion, setExpandedRegion] = useState<string | null>(null);
  // 비교 모드(2026-10-24 · R1-c) — 행을 누르면 R2 로 가는 대신 나란히 볼 상권에 담는다. 「그만두기」로 원래 목록에 돌아온다
  const [picked, setPicked] = useState<string[] | null>(null);
  if (!ok) return null;
  const caption = `상권 찾기 · ${ind?.label ?? "…"}`;
  const pick = (id: string) => {
    update((s) => setDistrict(s, id));
    data.prefetch(() => data.platform(id), () => data.rent(id), () => data.floorSummary(id));
    go(`/district/${encodeURIComponent(id)}`);
  };
  if (list.status === "loading" || (ranked && fit.status === "loading")) {
    return <FlowScreen back={backTo} right={<CloseButton />} caption={caption}
      title="상권 순위를 세고 있어요"><SkeletonRows n={5} label="상권 순위를 불러오는 중" /></FlowScreen>;
  }
  if (list.status === "error") {
    return <FlowScreen back={backTo} caption={caption} title="업종 정보를 불러오지 못했어요">
      <LoadError what="업종 목록" error={list.error} onRetry={list.retry} />
    </FlowScreen>;
  }
  // 모델 밖 업종 — 같은 주소, 다른 결론(가까운 업종 점수로 채우지 않는다)
  if (!ranked || (fit.status === "ready" && (!fit.data.model_covered || fit.data.ranked_n === 0))) {
    return (
      <FlowScreen back={backTo} right={<CloseButton />} caption={caption}
        title={ind ? `${eun(ind.label)} 상권 순위를 아직 못 드려요` : "상권 순위를 아직 못 드려요"}
        sub="상권을 직접 고르면 빈 자리와 월세는 볼 수 있어요."
        cta={<BottomCTA primary={{ label: "상권 직접 고르기", onClick: () => go("/district-search") }} />}>
        <p className="fl-note">{(fit.status === "ready" ? fit.data.fit_unavailable_reason : null)
          ?? ind?.fit_unavailable_reason ?? "이 업종의 상권 순위를 계산할 자료가 아직 없어요."}</p>
      </FlowScreen>
    );
  }
  if (fit.status === "error") {
    return <FlowScreen back={backTo} right={<CloseButton />} caption={caption} title="상권 순위를 불러오지 못했어요">
      <LoadError what="상권 순위" error={fit.error} onRetry={fit.retry} other={{ label: "상권 직접 고르기", onClick: () => go("/district-search") }} />
    </FlowScreen>;
  }
  if (fit.status !== "ready" || !ind) return null;
  // 순위는 묶음(잣대 × 시도)마다 따로다(2026-10-27 · 11-01) — 서울 · 경기 · 광주를 한 줄에 섞지 않고 묶음별 목록으로 세운다
  const groups = fitGroups(fit.data);
  // 순위 모델이 없는 지역도 공개 상권은 보여 준다. 점수·순위를 대신 만들지 않는다.
  const known = publicDistricts.status === "ready" ? publicDistricts.data : [];
  const regionOf = (r: IndustryFitRow | undefined) => {
    if (!r) return SITE_DEFAULT_REGION;
    const d = known.find((d) => d.id === r.district_id);
    return d ? groupName(groupOf(d)) : r.rank_group_name === "서울" ? "서울"
      : r.rank_group_name === "광주" ? "광주" : r.rank_group_name === "전주" || r.gu === "전주" ? "전주" : "경기";
  };
  const activeRegion = region ?? (state.goal === "move"
    ? regionOf(fit.data.districts.find((r) => r.district_id === state.homeDistrictId) ?? fit.data.districts[0]) : SITE_DEFAULT_REGION);
  const regionalTops = groups.map((g) => ({ g, top: g.rows.filter((r) => regionOf(r) === activeRegion)
    .slice(0, expandedRegion === activeRegion ? undefined : 5) }))
    .filter(({ top }) => top.length > 0);
  const unranked = fit.data.districts.filter((r) => r.fit_rank == null && regionOf(r) === activeRegion);
  const scope = fit.data.ranking_scopes?.find((s) => s.name === activeRegion);
  const regionalCount = groups.reduce((n, g) => n + g.rows.filter((r) => regionOf(r) === activeRegion).length, 0);
  const regionPicker = <div className="fl-region-picker" role="group" aria-label="상권 지역 선택">
    {siteRankGroups().map(({ name }) => <button key={name} type="button" aria-pressed={activeRegion === name}
      onClick={() => { setRegion(name); if (state.goal === "start") update((s) => ({ ...s, startupRegion: name })); }}>{name}</button>)}
  </div>;
  const multi = groups.length > 1;
  const rows = groups.flatMap((g) => g.rows);
  const home = state.goal === "move" ? rows.find((r) => r.district_id === state.homeDistrictId) : undefined;
  const homeGroup = home ? groups.find((g) => g.rows.includes(home)) : undefined;
  // 옮기기는 지금 상권이 든 묶음을 먼저 보인다
  const tops = (homeGroup ? [homeGroup, ...groups.filter((g) => g !== homeGroup)] : groups).map((g) => ({ g, top: g.rows.slice(0, 5) }));
  const top = tops.flatMap((t) => t.top);
  const homeInTop = !!home && top.includes(home);
  const lead = homeGroup?.rows[0];
  const diff = home && lead && home.fit != null && lead.fit != null ? Math.round((lead.fit - home.fit) * 100) : null;
  // 순위는 묶음마다 따로지만, 점수를 견줄 수 있는지는 잣대(모델)가 가른다 — 경기 · 광주는 같은 잣대라 점수는 견줄 수 있다(11-01)
  const firstModel = groups[0]?.model;
  const firstNames = groups.filter((g) => g.model === firstModel).map((g) => g.name).join(" · ");
  const otherNames = groups.filter((g) => g.model !== firstModel).map((g) => g.name).join(" · ");
  const splitNames = [...new Set(groups.map((g) => g.model))]
    .map((m) => groups.filter((g) => g.model === m).map((g) => g.name)).filter((ns) => ns.length > 1).map((ns) => ns.join(" · "));
  const rulerShort = multi ? `순위는 ${groups.map((g) => g.name).join(" · ")} 묶음마다 따로 매겨요`
    + (otherNames ? `. ${firstNames} 점수와 ${otherNames} 점수는 잣대가 달라 견주지 마세요.` : ".") : null;
  const rulerWhy = multi ? [
    otherNames ? `${eun(firstNames)} 서울시 상권분석 수요 자료까지 넣은 모델로, ${eun(otherNames)} 그 자료 없이 매긴 모델로 점수를 냈어요. `
      + "잣대가 다른 점수를 한 줄에 세우면 순위가 모델 차이를 섞어서 따로 세워요." : null,
    ...splitNames.map((ns) => `${eun(ns)} 같은 모델이라 점수는 견줄 수 있지만, 순위는 지역마다 따로 세워요.`),
  ].filter(Boolean).join(" ") : null;
  if (picked) {
    const toggle = (id: string) => setPicked((p) => (!p ? p : p.includes(id) ? p.filter((x) => x !== id)
      : p.length < COMPARE_MAX ? [...p, id] : p));
    const full = picked.length >= COMPARE_MAX;
    const line = (r: IndustryFitRow, pinned?: boolean) => (
      <PickLine key={r.district_id} row={r} pinned={pinned} on={picked.includes(r.district_id)}
        disabled={full && !picked.includes(r.district_id)} onToggle={() => toggle(r.district_id)} />
    );
    return (
      <FlowScreen wide back={backTo} right={<CloseButton />} caption={caption}
        title="나란히 볼 상권을 골라 주세요" sub={`${COMPARE_MAX}곳까지 고르면 입지 점수·빈 층·월세를 같은 줄로 놓아 드려요.`}
        cta={<BottomCTA
          primary={{ label: picked.length >= 2 ? `${picked.length}곳 나란히 보기` : `${2 - picked.length}곳 더 골라 주세요`,
            disabled: picked.length < 2, onClick: () => go(comparePath(picked)) }}
          secondary={{ label: "그만두기", onClick: () => setPicked(null) }} />}>
        {regionPicker}
        <RowList label="나란히 볼 상권">
          {home && !homeInTop && line(home, true)}
          {regionalTops.flatMap(({ top }) => top).concat(unranked).map((r) => line(r, r.district_id === home?.district_id))}
        </RowList>
        {full && <p className="fl-note" role="status">{COMPARE_MAX}곳까지 나란히 볼 수 있어요. 다른 상권을 담으려면 하나를 빼 주세요.</p>}
        {rulerShort && <p className="fl-note">{rulerShort}</p>}
      </FlowScreen>
    );
  }
  return (
    <FlowScreen wide back={backTo} right={<CloseButton />} caption={caption}
      title={regionalTops.length ? `${ind.label} 입지 점수가 높은 상권이에요` : `${activeRegion}에서 살펴볼 상권이에요`}
      sub={regionalTops.length ? `비슷한 자리에 ${iga(ind.label)} 얼마나 들어서 있는지로 매긴 순위예요. 매출 순위는 아니에요.`
        : "입지 점수를 계산할 모델 자료가 없어 순위 없이 보여 드려요. 빈 자리와 월세는 확인할 수 있어요."}>
      {regionPicker}
      {scope && SITE_SCOPE_KEY === "seoul" && <p className="fl-note" role="status">
        {activeRegion} 공개 상권 {scope.public_n}곳 중 {scope.ranked_n}곳을 비교했어요.
        {scope.unranked_n > 0 && ` ${scope.unranked_n}곳은 모델 자료가 없어 순위를 제공하지 않아요.`}
        {scope.ranked_cities.length > 0 && ` 비교 지역: ${scope.ranked_cities.join(" · ")}.`}
        {" 지역 전체 상권의 전수 순위는 아니에요."}
      </p>}
      {/* 일부 도시만 보이는 범위(고양·파주 전용 · 2026-11-23)는 순위가 지역 전체 안에서 매겨진다는 점을 밝힌다 — 보이는 곳만 세면 순위 숫자와 안 맞는다 */}
      {scope && SITE_SCOPE_KEY !== "seoul" && <p className="fl-note" role="status">
        {SITE_LABEL} 상권 {regionalCount}곳을 보여 드려요. 순위는 {activeRegion} 공개 상권 {scope.ranked_n}곳 안에서 매긴 거라 번호가 건너뛸 수 있어요.
        {" 지역 전체 상권의 전수 순위는 아니에요."}
      </p>}
      {regionalTops.map(({ g, top: groupTop }) => (
        <section key={g.key || "all"} aria-label={multi ? `${g.name} 상권` : undefined}>
          {multi && <h2 className="fl-h2">{g.name}</h2>}
          <RowList label={`${multi ? `${g.name} ` : ""}${ind.label} 상권 순위`}>
            {home && homeGroup === g && !groupTop.includes(home) && (
              <RankLine row={home} pinned rankLabel={`${home.fit_rank}`} onPick={() => pick(home.district_id)} />
            )}
            {groupTop.map((r) => <RankLine key={r.district_id} row={r} onPick={() => pick(r.district_id)} />)}
          </RowList>
        </section>
      ))}
      {regionalCount > 5 && <TextButton onClick={() => setExpandedRegion(expandedRegion === activeRegion ? null : activeRegion)}>
        {expandedRegion === activeRegion ? "상위 5곳만 보기" : `${activeRegion} 순위 ${regionalCount}곳 모두 보기`}
      </TextButton>}
      {unranked.length > 0 && <section aria-label={`${activeRegion} 공개 상권`}>
        <h2 className="fl-h2">{activeRegion} · 입지 순위 미제공</h2>
        <RowList label={`${activeRegion} 공개 상권`}>
          {unranked.map((r) => <RankLine key={r.district_id} row={r} onPick={() => pick(r.district_id)} />)}
        </RowList>
      </section>}
      {!regionalTops.length && !unranked.length && <p className="fl-note" role="status">
        {publicDistricts.status === "loading" ? "지역별 상권을 불러오는 중이에요." : "이 지역에 공개된 상권 자료가 없어요."}
      </p>}
      {rulerShort && <p className="fl-note">{rulerShort}</p>}
      {home && (
        <p className="fl-note">{homeInTop ? `지금 내 상권 ${home.name}은 ${rankText(home, multi)}예요.`
          : `지금 내 상권 ${home.name}은 ${rankText(home, multi)}예요${diff != null && diff > 0 ? `. ${multi && homeGroup ? `${homeGroup.name} ` : ""}1위보다 ${diff}점 낮아요` : ""}.`}</p>
      )}
      {rows.some((r) => r.rent_shared) && <p className="fl-note">* 가까운 상권의 임대료 통계를 빌려 쓴 값이에요.</p>}
      <div className="fl-actions">
        {/* 옮기기는 지금 상권을 먼저 담아 둔다 — 견줄 기준이 지금 상권이다 */}
        <TextButton onClick={() => setPicked(home ? [home.district_id] : [])}>상권 나란히 비교하기</TextButton>
        <TextButton onClick={() => setWhy(true)}>왜 이 순서인가요?</TextButton>
        <TextButton onClick={() => go("/district-search")}>다른 상권 직접 고르기</TextButton>
        {/* 상권 흐름(2026-10-26) — 순위를 대신하지 않고 옆에 더한다. 파주 · 고양을 잇는 화면이라 서울만 보일 때는 닫는다(2026-11-10) */}
        {showsCrossRegion() && <TextButton onClick={() => go(corridorPath(CORRIDOR_ID))}>파주 → 고양 → 서울 손님 흐름 보기</TextButton>}
      </div>
      <Sheet open={why} onClose={() => setWhy(false)} title="왜 이 순서인가요?">
        <p>입지 점수는 비슷한 자리에 {ind.label} 가게가 이미 얼마나 모여 있는지를 추천 모델이 배운 값이에요(×100). 매출이나 생존율이 아니에요.</p>
        <ul className="fl-facts">
          {/* 묶음마다 평균과 순위 수를 따로 — 묶음 없는 옛 응답이면 seoul_fit(서울 평균) 하나. 같은 잣대의 묶음이 둘이라 열쇠는 묶음 열쇠다 */}
          {fit.data.rank_groups?.length
            ? fit.data.rank_groups.map((g) => <li key={g.key ?? g.fit_model}>{g.name} 평균 입지 점수 {Math.round(g.mean_fit * 100)}점 · 순위를 매긴 상권 {g.ranked_n}곳</li>)
            : <>
              {fit.data.seoul_fit != null && <li>서울 평균 입지 점수 {Math.round(fit.data.seoul_fit * 100)}점</li>}
              <li>순위를 매긴 상권 {fit.data.ranked_n}곳</li>
            </>}
          {top[0]?.same_n != null && top[0]?.sample_n != null && <li>{multi ? `${tops[0].g.name} ` : ""}1위 상권 표본 {top[0].sample_n}곳 중 같은 업종 {top[0].same_n}곳</li>}
        </ul>
        {rulerWhy && <p className="fl-note">{rulerWhy}</p>}
        <p className="fl-note">{fit.data.note}</p>
        <p className="fl-note mono">{fit.data.source}</p>
      </Sheet>
    </FlowScreen>
  );
}

/* ── R1-p 업종 순위(바꾸기) ───────────────────────────────────────────────── */

export function Industries() {
  const { state, update } = useFlow();
  const data = useFlowData();
  const list = useIndustries();
  const home = state.homeDistrictId;
  const ok = useNeed(state.goal === "pivot" && !!state.industryKey && !!home, state.goal === "pivot" ? "/home-district" : "/start");
  const rows = useLoad(ok && home ? `di:${home}` : null, () => data.districtIndustries(home!));
  const homeName = useDistrictName(home);
  if (!ok) return null;
  const now = industryOf(state.industryKey, state.customIndustry, list.status === "ready" ? list.data : null);
  const pickTarget = (key: string) => {
    update((s) => ({ ...s, targetIndustryKey: key }));
    go("/pivot-next");
  };
  const caption = `업종 바꾸기 · ${homeName ?? "지금 상권"}`;
  if (rows.status === "loading") return <FlowScreen back="/home-district" right={<CloseButton />} caption={caption} title="업종 순위를 세고 있어요"><SkeletonRows n={5} /></FlowScreen>;
  // 이 상권에 업종 순위가 없으면 — 같은 화면에서 업종을 직접 고른다(한 화면 한 질문)
  if (rows.status === "error") {
    if (httpStatus(rows.error) !== 404) return <FlowScreen back="/home-district" right={<CloseButton />} caption={caption} title="업종 순위를 불러오지 못했어요"><LoadError what="업종 순위" error={rows.error} onRetry={rows.retry} /></FlowScreen>;
    return (
      <FlowScreen back="/home-district" right={<CloseButton />} caption={caption} title="어떤 업종으로 바꿔 볼까요?"
        sub="이 상권은 업종 순위가 아직 없어요. 바꿔 볼 업종을 직접 골라 주세요.">
        {list.status === "ready" && <ChoiceList tiles label="바꿔 볼 업종" value={state.targetIndustryKey} onChoose={pickTarget}
          options={list.data.filter((o) => o.key !== state.industryKey).map((o) => ({
            value: o.key, title: <><span className="fl-tile-icon"><IndustryIcon industryKey={o.key} /></span>{o.label}</>,
          }))} />}
      </FlowScreen>
    );
  }
  const ranked = rows.data.rows.filter((r) => r.fit_rank != null).sort((a, b) => a.fit_rank! - b.fit_rank!);
  const unranked = rows.data.rows.filter((r) => r.fit_rank == null);
  const mine = rows.data.rows.find((r) => r.key === state.industryKey);
  return (
    <FlowScreen wide back="/home-district" right={<CloseButton />} caption={caption}
      title={`${homeName ? `${homeName}에서` : "이 상권에서"} 입지 점수가 높은 업종이에요`}
      sub={mine?.fit_rank != null && now ? `지금 업종 ${eun(now.label)} ${mine.fit_rank}위예요.` : "지금 업종은 순위를 내지 않는 업종이에요."}>
      <RowList label="업종 순위">
        {[...ranked, ...unranked].map((r) => {
          const isMine = r.key === state.industryKey;
          return (
            <Row key={r.key} pinned={isMine} current={isMine} rank={r.fit_rank ?? "–"}
              title={<>{r.label}{isMine && <> <Badge tone="primary">지금</Badge></>}</>}
              meta={r.same_share != null ? `${r.fit_rank == null ? "순위 없이 " : ""}같은 업종 ${Math.round(r.same_share * 100)}%` : undefined}
              onClick={isMine ? undefined : () => pickTarget(r.key)} />
          );
        })}
      </RowList>
      <Details><p className="fl-note">{rows.data.note}</p><p className="fl-note mono">{rows.data.source}</p></Details>
    </FlowScreen>
  );
}

/* ── Q-p 무엇부터(바꾸기) ─────────────────────────────────────────────────── */

export function PivotNext() {
  const { state, update } = useFlow();
  const list = useIndustries();
  const ok = useNeed(state.goal === "pivot" && !!state.targetIndustryKey && !!state.homeDistrictId, "/industries");
  if (!ok) return null;
  const target = industryOf(state.targetIndustryKey, null, list.status === "ready" ? list.data : null);
  const label = target?.label ?? "새 업종";
  return (
    <FlowScreen back="/industries" caption={`업종 바꾸기 · ${ro(label)}`} title={`${ro(label)} 바꾼다면, 무엇부터 해 볼까요?`}>
      <ChoiceList label="먼저 할 일" value={null} options={[
        { value: "spaces", title: "이 상권 빈 자리도 볼게요", desc: "옮겨서 하는 경우와 견줘 봐요" },
      ]} onChoose={() => {
        update((s) => setDistrict(s, s.homeDistrictId!)); go("/rent-cap");
      }} />
      <p className="fl-foot">지금 가게 자리로 본전을 계산하는 기능은 아직 없어요.</p>
    </FlowScreen>
  );
}

/* ── Q4 상권 직접 고르기 ──────────────────────────────────────────────────── */

export function DistrictSearch() {
  const { state, update } = useFlow();
  const data = useFlowData();
  const list = useIndustries();
  const ind = industryOf(state.industryKey, state.customIndustry, list.status === "ready" ? list.data : null);
  return (
    <FlowScreen back="/districts" right={<CloseButton />} caption={`상권 찾기${ind ? ` · ${ind.label}` : ""}`} title="어느 상권을 볼까요?">
      <DistrictPickList region={state.goal === "start" ? state.startupRegion : null} emptyHint="가까운 상권을 골라 주세요." onPick={(d) => {
        update((s) => setDistrict(s, d.id));
        data.prefetch(() => data.platform(d.id), () => data.rent(d.id), () => data.floorSummary(d.id));
        go(`/district/${encodeURIComponent(d.id)}`);
      }} />
    </FlowScreen>
  );
}

/* ── R2 상권 소개 ────────────────────────────────────────────────────────── */

/** archetype 「카페 중심형」 「음식·카페 복합형」 → 문장 속 말 */
const archetypePhrase = (a: string) => a.replace(/중심형$/, "중심").replace(/복합형$/, "복합");

/** R2 하단 주 버튼 — PPPP 세 구현 화면으로 바로 간다(2026-11-01 사용자 결정 · 종전 「빈 자리 보기」).
 *  문구는 같은 날 사용자가 고른 안 A — 창업자의 말(「따져 보기」)로 쓰고, 「세 단계」가 무엇인지는 버튼 위 한 줄(PPPP_STEPS)이 밝힌다.
 *  181px 이라 320px 폰(버튼 안 폭 248px)에서도 한 줄이다(Pretendard 17px 실측). 앞서 쓴 「Platform·Page·Posting·Program 보기」(285px)는
 *  320px 에서 「보기」가 다음 줄로 접혔고, 영어 이름만 늘어놓아 안내로 읽히지 않았다 */
const PPPP_CTA = PLAN_ON_SCREEN ? "이 상권 네 단계로 따져 보기" : "이 상권 세 단계로 따져 보기";

export function District({ id }: { id: string }) {
  const { state, update } = useFlow();
  const data = useFlowData();
  const ds = useDistricts();
  const platform = useLoad(`plat:${id}`, () => data.platform(id));
  const rent = useLoad(`rent:${id}`, () => data.rent(id));
  const floors = useLoad(`fs:${id}`, () => data.floorSummary(id));
  // 주소로 바로 열었으면 보는 상권을 이 상권으로(뒤 답을 비우는 규칙은 setDistrict 가 지킨다)
  useEffect(() => { if (state.districtId !== id) update((s) => setDistrict(s, id)); }, [id, state.districtId, update]);
  const d = ds.status === "ready" ? districtById(ds.data, id) : null;
  if (ds.status === "ready" && !d) {
    return <FlowScreen back="/district-search" right={<CloseButton />} title="이 상권을 찾지 못했어요">
      <ResultView title="지금 서비스하는 상권이 아니에요" body="목록에서 다시 골라 주세요." action={{ label: "상권 고르기", onClick: () => go("/district-search") }} />
    </FlowScreen>;
  }
  const name = d?.name ?? "이 상권";
  const identity = platform.status === "ready" ? platform.data.identity : null;
  const groups = identity?.categories.groups ?? [];
  const demand = identity?.demand;
  const peak = demand?.bands?.find((b) => b.band === demand.peak_band)?.label;
  // gap_band 는 「한산한 때」가 아니라 유동 대비 매출이 가장 빈 시간대다(services/marketing._gap_band) — 2026-10-24 까지
  // 「한산한 때」로 적어, 붐비는 때와 같은 시간대가 「한산한 때」로도 찍혔다(안암·고려대 6~11시 실측)
  const gap = demand?.bands?.find((b) => b.band === demand.gap_band)?.label;
  const title = identity?.archetype ? `${eun(name)} ${archetypePhrase(identity.archetype)} 상권이에요` : `${name}을 한눈에 볼게요`;
  const loading = platform.status === "loading" || rent.status === "loading" || floors.status === "loading" || ds.status === "loading";
  // 하단 주 버튼은 PPPP 세 구현 화면(지도 탐색)으로 바로 간다 — 2026-11-01 사용자 결정. 그전에는 「빈 자리 보기」 → R3 였다.
  // 이 상권 · Platform 트랙으로 연다(홈 지도 미리보기 칩과 같은 길). 흐름의 빈 자리 목록(R3)은 홈의 「빈 자리」 단계가 그대로 연다.
  // ⛔ 이 버튼도 PPPP 화면 입구다 — 다른 곳으로 돌리지 않는다(PPPP 화면 보존 규칙 · 가드 src/ppppScreens.test.tsx).
  const openPppp = () => go(explorePath({ track: "platform", district: id }));
  return (
    <FlowScreen back={state.goal === "start" && state.startupOrder === "region" ? (state.industryKey === "other" ? "/industry/other" : "/industry") : "/districts"} right={<CloseButton />} caption={`상권${d ? ` · ${d.gu}` : ""}`} title={loading ? `${name}을 살펴보고 있어요` : title}
      cta={<BottomCTA note={PPPP_STEPS} primary={{ label: PPPP_CTA, onClick: openPppp }} />}>
      {d?.caveat && <WarnLine>{d.caveat}</WarnLine>}
      {loading ? <SkeletonRows n={4} label="상권 소개를 불러오는 중" /> : (
        <dl className="fl-facts-list">
          <div><dt>무엇이 모여 있나요</dt><dd>{groups.length ? groups.slice(0, 2).map((g) => `${g.group} ${Math.round(g.share * 100)}%`).join(" · ") : "업종 구성 자료가 없어요"}</dd></div>
          <div><dt>언제 붐비나요</dt><dd>{peak ? <>{peak}{gap && <span className="fl-dd-sub">사람에 비해 매출이 적은 때 {gap}</span>}</> : "시간대 자료가 없어요"}</dd></div>
          <div><dt>1층 월세는</dt><dd>{rent.status === "ready"
            ? <>평당 {rent.data.base_rent_per_pyeong}만원 <Badge tone="est">추정</Badge>{rent.data.rent_source === "rone-shared" && <span className="fl-dd-sub">가까운 상권 통계를 빌렸어요</span>}</>
            : "이 상권은 임대료 통계가 없어요"}</dd></div>
          <div><dt>빈 자리는</dt><dd>{floors.status === "ready"
            ? <>{vacantText(floorCounts(floors.data))} · 1층 {floors.data.by_floor["1"] ?? 0}곳<span className="fl-dd-sub">건축물대장과 상가정보로 센 수예요. 현장에서 확인한 것은 아니에요</span></>
            : "층 단위 자료가 아직 없어요"}</dd></div>
        </dl>
      )}
      {/* 서울시 상권분석(시간대·유동)은 서울 거점에만 선다 — 고양·파주 상권에는 그 출처를 적지 않는다 */}
      <p className="fl-source">카카오 플레이스{d?.city === "seoul" || !d ? " · 서울시 상권분석" : ""}{rent.status === "ready" && rent.data.quarter ? ` · R-ONE ${rent.data.quarter}` : " · R-ONE"} · 건축물대장</p>
      {identity?.archetype_rule && <Details><p className="fl-note">상권 유형은 이렇게 정했어요: {identity.archetype_rule}</p></Details>}
      {/* PPPP 지도 탐색으로 — 다른 곳으로 돌리지 않는다(2026-10-21 PPPP 화면 보존 규칙) */}
      <div className="fl-actions">
        <TextButton onClick={() => go("/explore")}>지도에서 자세히</TextButton>
        {showsCrossRegion() && (d?.city === "paju" || d?.city === "goyang") && (
          <TextButton onClick={() => go(corridorPath(CORRIDOR_ID))}>파주·고양·서울 손님 흐름에서 보기</TextButton>
        )}
      </div>
    </FlowScreen>
  );
}
