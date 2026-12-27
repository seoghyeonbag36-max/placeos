/**
 * ② 빈 자리(PAGE) — 화면설계서 5판 §5-2: Q5 월세 상한 · R3 빈 자리 목록 · R4 자리 상세.
 *
 * 자리 하나 = (건물, 층). 세 응답을 같은 id 로 묶는다:
 *   임대시세 `listings[]`(vfu-… · 추정 월세) ⨝ 층 공실 `units[]`(vfu-… · 건물 대표 업종·층 근거·관측 업종)
 *   본전 계산 가능 = 그 건물의 회수기간 유닛(`"vu-" + building_id`)이 postings 에 있다.
 * 층으로 쪼갠 자리로 회수기간을 내지 않는다(feature-posting §0-Q) — 계산은 건물 단위 유닛으로만.
 *
 * 찾는 자리(2026-12-24 · 층 · 대로변 · 필요 면적 · 월세 상한 · 승강기)를 답했으면 목록은 맞는 순으로 서고, 자리 상세는 조건마다 견준다.
 * 거르지 않는다 — 조건을 모두 걸면 한 곳도 남지 않는 상권이 많다. → docs/decision-founder-spot-conditions-2026-12-24.md
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { recommendIndustry } from "@/lib/api";
import { kakaoMapUrl } from "@/lib/externalMap";
import { showsDistrictTypes } from "@/lib/siteScope";
import type { VacKey } from "@/lib/vacancyLook";
import { useFlow, useResume, useSaved } from "../context";
import { MiniMap } from "../MiniMap";
import { httpStatus, useFlowData, useLoad } from "../data";
import { floorText, operatingText, REQUIRED_SALES_CITIES, useSpaces, type SpaceItem } from "../spaces";
import { eun } from "../format";
import { go, replace } from "../route";
import { shareMessage } from "../share";
import { ReceivedLine, ShareLink } from "../ShareLink";
import { askedText, bySpot, countFloors, countText, floorOf, hasSpot, needM2, spotChecks, usageOf, verdictOf, verdictText, type SpotKey } from "../spot";
import { SpotChip } from "../SpotFields";
import { pickedItem, setSpace, type SpaceAt, type SpaceBrowse } from "../state";
import {
  Badge, BottomCTA, ChoiceList, Details, FlowScreen, LoadError, ResultView, SaveHeart, Sheet,
  SkeletonRows, TextButton, WarnLine,
} from "../ui";
import { districtById, hasRanking, useDistricts, useDistrictName, useNeed, useSpaceBudget, useWorkIndustry } from "./common";
import { ClosureCard } from "../ClosureCard";
import { RequiredSales } from "../RequiredSales";
import { UseCheckCard } from "../UseCheckCard";
import { BuildingDirectCard, DirectSupplyCard } from "./Direct";

const BuildingViewer = lazy(() => import("@/components/BuildingViewer"));

/** 고른 자리의 건물·좌표 — 홈이 지도 탐색을 그 건물로 연다(state.SpaceAt) */
const spaceAt = (s: SpaceItem): SpaceAt => ({ buildingId: s.buildingId, name: s.name, lat: s.lat, lng: s.lng });

/* ── 층 그림 — 썸네일 자리에 데이터인 그림(§5-2 R3) ──────────────────────── */

const MAX_FLOORS = 8;

export function FloorStack({ item, siblings, big }: { item: SpaceItem; siblings: SpaceItem[]; big?: boolean }) {
  const u = item.unit;
  const total = Math.max(1, u?.bld_floors ?? Math.max(item.floor, 1));
  const vacant = new Map<number, "confirmed" | "probable">();
  for (const s of siblings) if (s.buildingId && s.buildingId === item.buildingId) vacant.set(s.floor, s.certainty);
  vacant.set(item.floor, item.certainty);
  const occ = new Set(u?.occ_floors ?? []);
  const com = new Set(u?.com_floors ?? []);
  const top = Math.min(total, Math.max(MAX_FLOORS, item.floor));
  const bottom = Math.max(1, top - MAX_FLOORS + 1);
  const floors = Array.from({ length: top - bottom + 1 }, (_, i) => top - i);
  const kind = (f: number): VacKey => vacant.get(f) ?? (occ.has(f) ? "full" : com.has(f) ? "unknown" : "noncom");
  const named = (want: "confirmed" | "probable") => [...vacant].filter(([f, c]) => f >= 1 && c === want).map(([f]) => f).sort((a, b) => a - b).map((f) => `${f}층`).join("·");
  const sure = named("confirmed"), guess = named("probable");
  const label = `${total}층 건물 · 빈 층 ${sure || (guess ? "" : "없음")}${guess && `${sure && " · "}${guess} 추정`}${occ.size ? ` · 영업 중 ${occ.size}개 층` : ""}`;
  return (
    <div className={"fl-stack" + (big ? " is-big" : "")} role="img" aria-label={label}>
      {top < total && <span className="fl-stack-more">+{total - top}층</span>}
      {floors.map((f) => (
        <span key={f} data-vac={kind(f)} className={`fl-stack-floor${f === item.floor ? " is-here" : ""}`}>{big ? `${f}층` : ""}</span>
      ))}
      {item.floor < 1 && <span className="fl-stack-basement">{floorText(item.floor)}</span>}
    </div>
  );
}

export const StackLegend = () => (
  <p className="fl-legend" aria-hidden="true">
    <span><i data-vac="confirmed" />빈 층</span><span><i data-vac="probable" />빈 층 추정</span>
    <span><i data-vac="full" />영업 중</span><span><i data-vac="noncom" />상가 아님</span><span><i data-vac="unknown" />미상</span>
  </p>
);

/* ── Q5 월세 상한 ─────────────────────────────────────────────────────────── */

const CAPS: { value: string; cap: number | null; title: string }[] = [
  { value: "300", cap: 300, title: "300만원까지" },
  { value: "500", cap: 500, title: "500만원까지" },
  { value: "1000", cap: 1000, title: "1,000만원까지" },
  { value: "all", cap: null, title: "아직 몰라요 · 다 볼게요" },
];

export function RentCapChoices({ counts, value, onChoose }: { counts: ((cap: number | null) => number) | null; value: string | null; onChoose: (cap: number | null) => void }) {
  return <ChoiceList label="월세 상한" value={value}
    options={CAPS.map((c) => ({ value: c.value, title: c.title, aside: counts ? `${counts(c.cap)}곳` : undefined }))}
    onChoose={(v) => onChoose(CAPS.find((c) => c.value === v)!.cap)} />;
}

export function RentCap() {
  const { state, update } = useFlow();
  const data = useFlowData();
  const id = state.districtId;
  const ok = useNeed(!!id, "/district-search");
  const rent = useLoad(id ? `rent:${id}` : null, () => data.rent(id!));
  const name = useDistrictName(id);
  const noRent = rent.status === "error" && httpStatus(rent.error) === 404;
  // 찾는 자리에서 이미 답했다 — 또 묻지 않는다. 그 답으로 거르지도 않는다(넓은 층을 나눠 쓰는 자리가 목록에서 사라진다)
  const answered = ok && showsDistrictTypes() && state.spot.rentCap != null;
  // 임대료 통계가 없는 상권 — 이 질문을 건너뛰고 월세 없이 목록으로(§5-2 Q5)
  const skip = noRent || answered;
  useEffect(() => {
    if (!skip) return;
    update((s) => ({ ...s, rentCap: noRent ? null : s.rentCap, rentCapAnswered: true }));
    replace("/spaces");
  }, [skip, noRent, update]);
  if (!ok || skip) return null;
  const choose = (cap: number | null) => {
    update((s) => ({ ...s, rentCap: cap, rentCapAnswered: true }));
    if (id) data.prefetch(() => data.floorUnits(id), () => data.postings(id));
    go("/spaces");
  };
  const counts = rent.status === "ready" ? (cap: number | null) => rent.data.listings.filter((l) => cap == null || l.monthly_rent <= cap).length : null;
  const current = state.rentCapAnswered ? (state.rentCap == null ? "all" : String(state.rentCap)) : null;
  return (
    <FlowScreen back={id ? `/district/${encodeURIComponent(id)}` : "/districts"} caption={`빈 자리 · ${name ?? "상권"}`}
      title="월세는 얼마까지 생각하세요?" sub="보증금·권리금·관리비는 빼고, 추정 월세로 걸러 드려요.">
      {rent.status === "loading" && <SkeletonRows n={4} />}
      {rent.status === "error" && !noRent && <LoadError what="월세 자료" error={rent.error} onRetry={rent.retry} />}
      {rent.status === "ready" && <RentCapChoices counts={counts} value={current} onChoose={choose} />}
    </FlowScreen>
  );
}

/* ── R3 빈 자리 목록 ─────────────────────────────────────────────────────── */

type SortKey = SpaceBrowse["sort"];
const PAGE = 24;

export function Spaces() {
  const { state, update, savedSpaces, toggleSaveSpace } = useFlowSaved();
  const id = state.districtId;
  const ok = useNeed(!!id, "/district-search");
  const spaces = useSpaces(id);
  const name = useDistrictName(id);
  const { first, confirmed, calcOnly, sort, shown } = state.spaceBrowse;
  const browse = (patch: Partial<SpaceBrowse>) => update((s) => ({ ...s, spaceBrowse: { ...s.spaceBrowse, shown: PAGE, ...patch } }));
  const setFirst = (value: boolean) => browse({ first: value });
  const setConfirmed = (value: boolean) => browse({ confirmed: value });
  const setCalcOnly = (value: boolean) => browse({ calcOnly: value });
  const setSort = (value: SortKey) => browse({ sort: value });
  const setShown = (value: number) => browse({ shown: value });
  const [capSheet, setCapSheet] = useState(false);
  const work = useWorkIndustry();
  if (!ok) return null;
  const cap = state.rentCap;
  const back = `/district/${encodeURIComponent(id!)}`;
  const caption = `빈 자리 · ${name ?? "상권"}${work ? ` · ${work.label}` : ""}`;
  if (spaces.status === "loading") return <FlowScreen wide back={back} caption={caption} title="빈 자리를 세고 있어요"><SkeletonRows n={4} label="빈 자리를 불러오는 중" /></FlowScreen>;
  if (spaces.status === "error") return <FlowScreen wide back={back} caption={caption} title="빈 자리를 불러오지 못했어요"><LoadError what="빈 자리" error={spaces.error} onRetry={spaces.retry} /></FlowScreen>;
  const all = spaces.data.items;
  const filtered = all.filter((s) => (cap == null || (s.monthlyRent != null && s.monthlyRent <= cap))
    && (!first || s.floor === 1) && (!confirmed || s.certainty === "confirmed") && (!calcOnly || s.calculable));
  const spot = state.spot;
  const asks = showsDistrictTypes() && hasSpot(spot);
  const by = sort === "fit" && !asks ? "rent" : sort;
  const fit = bySpot(spot);
  const sorted = [...filtered].sort((a, b) => by === "fit" ? fit(floorOf(a), floorOf(b)) : by === "area" ? b.areaPy - a.areaPy
    : by === "floor" ? (a.floor === 1 ? 0 : 1) - (b.floor === 1 ? 0 : 1) || (a.monthlyRent ?? 1e9) - (b.monthlyRent ?? 1e9)
      : (a.monthlyRent ?? 1e9) - (b.monthlyRent ?? 1e9));
  const title = all.length === 0 ? "이 상권은 층 단위 빈 자리 자료가 아직 없어요"
    : `${cap != null ? `월 ${cap.toLocaleString("ko-KR")}만원까지인 ` : ""}빈 자리가 ${filtered.length.toLocaleString("ko-KR")}곳 있어요`;
  const open = (s: SpaceItem) => { update((st) => setSpace(st, s.id, `${s.name} ${floorText(s.floor)}`, spaceAt(s))); go(`/space/${encodeURIComponent(s.id)}`); };
  return (
    // 「지도」 = PPPP 지도 탐색(#/explore). 흐름 안 지도로 돌리지 않는다(2026-10-21 PPPP 화면 보존 규칙)
    <FlowScreen wide back={back} caption={caption} titleLive title={title}
      right={<button type="button" className="fl-textbtn" onClick={() => go("/explore")}>지도</button>}>
      {/* 직거래(2026-11-18) — 건물주가 직접 올린 확인 매물로 가는 카드를 **더한다**. 아래 추정 빈 층 목록·「지도」 진입로는 그대로 */}
      <DirectSupplyCard districtId={id!} />
      {all.length > 0 && <>
        {showsDistrictTypes() && <SpotChip />}
        <div className="fl-chips" role="group" aria-label="걸러 보기">
          {spaces.data.hasRent && (
            <button type="button" className={"fl-chip" + (cap != null ? " is-on" : "")} aria-haspopup="dialog" onClick={() => setCapSheet(true)}>
              {cap != null ? `${cap.toLocaleString("ko-KR")}만원까지` : "월세 전체"} ▾
            </button>
          )}
          <button type="button" className={"fl-chip" + (first ? " is-on" : "")} aria-pressed={first} onClick={() => setFirst(!first)}>1층</button>
          <button type="button" className={"fl-chip" + (confirmed ? " is-on" : "")} aria-pressed={confirmed} onClick={() => setConfirmed(!confirmed)}>확정만</button>
          <button type="button" className={"fl-chip" + (calcOnly ? " is-on" : "")} aria-pressed={calcOnly} onClick={() => setCalcOnly(!calcOnly)}>본전 계산 가능</button>
        </div>
        <label className="fl-sort">
          <span className="sr-only">정렬</span>
          <select value={by} onChange={(e) => setSort(e.target.value as SortKey)}>
            {asks && <option value="fit">찾는 자리와 맞는 순</option>}
            <option value="rent">월세 낮은 순</option><option value="area">넓은 순</option><option value="floor">1층 먼저</option>
          </select>
        </label>
        {asks && filtered.length > 0 && (
          <p className="fl-note" role="status">
            {countText(countFloors(spot, spaces.data.hasRent, filtered.map((s) => [floorOf(s), s.certainty === "confirmed"] as const)))}. 맞지 않는 자리도 빼지 않고 같이 보여 드려요.
          </p>
        )}
      </>}
      {all.length > 0 && filtered.length === 0 && (
        <ResultView title="조건에 맞는 빈 자리가 없어요" body="조건을 풀면 더 볼 수 있어요."
          action={{ label: "월세 조건 풀기", onClick: () => { update((s) => ({ ...s, rentCap: null })); setFirst(false); setConfirmed(false); setCalcOnly(false); } }} />
      )}
      {all.length === 0 && (
        <ResultView title="빈 층 목록을 만들 자료가 없어요" body="이 상권은 건축물대장 층 자료가 아직 들어오지 않았어요."
          action={{ label: "다른 상권 고르기", onClick: () => go("/district-search") }} />
      )}
      <ul className="fl-cards" aria-label="빈 자리">
        {sorted.slice(0, shown).map((s) => {
          const f = floorOf(s);
          return <li key={s.id} className="fl-card">
            <button type="button" className="fl-card-btn" onClick={() => open(s)}>
              <span className="fl-card-thumb"><FloorStack item={s} siblings={all} /><span className="fl-card-floor">{floorText(s.floor)}</span></span>
              <span className="fl-card-title">{s.name}</span>
              <span className="fl-card-price">{s.monthlyRent != null ? `월 ${s.monthlyRent.toLocaleString("ko-KR")}만원 추정` : "월세 통계 없음"}</span>
              <span className="fl-card-sub">{s.areaPy}평{s.unit && ` · ${operatingText(s.unit)}`}</span>
              {asks && <span className={"fl-card-fit" + (verdictOf(spotChecks(spot, f)) === "all" ? " is-all" : "")}>{verdictText(spot, f)}</span>}
              <span className="fl-card-badges">
                {s.certainty === "confirmed" ? <Badge tone="real">확정</Badge> : <Badge tone="est">추정</Badge>}
                {s.calculable && <Badge tone="primary">본전 계산</Badge>}
              </span>
            </button>
            <SaveHeart saved={savedSpaces.has(s.id)} label={`${s.name} ${floorText(s.floor)} 후보로 저장`} onClick={() => toggleSaveSpace(s, null)} />
          </li>;
        })}
      </ul>
      {sorted.length > shown && <button type="button" className="fl-more" onClick={() => setShown(shown + PAGE)}>더 보기 ({(sorted.length - shown).toLocaleString("ko-KR")}곳 남음)</button>}
      {all.length > 0 && <p className="fl-source">건축물대장·상가정보로 센 빈 층이에요. 실제 매물인지는 현장에서 꼭 확인해요.{spaces.data.quarter ? ` · 월세 R-ONE ${spaces.data.quarter} 기준 추정` : ""}</p>}
      <Sheet open={capSheet} onClose={() => setCapSheet(false)} title="월세는 얼마까지 생각하세요?">
        <RentCapChoices value={cap == null ? "all" : String(cap)}
          counts={(c) => all.filter((s) => c == null || (s.monthlyRent != null && s.monthlyRent <= c)).length}
          onChoose={(c) => { update((s) => ({ ...s, rentCap: c, rentCapAnswered: true })); setCapSheet(false); setShown(PAGE); }} />
      </Sheet>
    </FlowScreen>
  );
}

/* ── R4 자리 상세 ────────────────────────────────────────────────────────── */

/** 네이버 지도 — 질문 화면에는 깔지 않는다(F-13). 실패하면 회색 칸 + 카카오맵 링크(길이 끊기지 않게) */
function SpaceMap({ lat, lng, name }: { lat: number; lng: number; name: string }) {
  return (
    <MiniMap center={{ lat, lng }} pins={[{ lat, lng, mine: true }]} label={`${name} 위치 지도`}>
      <a className="fl-link fl-minimap-link" href={kakaoMapUrl({ lat, lng }, name)} target="_blank" rel="noopener noreferrer">카카오맵에서 보기</a>
    </MiniMap>
  );
}

const CHECK_TEXT = { yes: "맞음", part: "나눠 쓰면 맞음", no: "안 맞음", unknown: "자료 없음" } as const;

/** 찾는 자리와 이 층 — 답한 조건마다 맞는지와 실제 값을 나란히 둔다. 층이 필요한 넓이보다 크면 그만큼의 월세와 층 전체 월세를 같이 보인다 */
function SpotMatch({ item }: { item: SpaceItem }) {
  const a = useFlow().state.spot;
  const f = floorOf(item);
  const { partPy, rent } = usageOf(a, f);
  const won = (n: number) => `월 약 ${n.toLocaleString("ko-KR")}만원`;
  const asked = askedText(a);
  const fact: Record<SpotKey, string> = {
    floor: `이 자리는 ${floorText(f.floor)}이에요`,
    elevator: f.elevator == null ? "건축물대장만으로는 알 수 없어요" : `건축물대장에 승강기가 ${f.elevator ? "있어요" : "없어요"}`,
    road: f.bigRoad == null ? "땅이 어느 길에 닿았는지 자료가 없어요" : f.bigRoad ? "큰길(광대로)에 닿은 땅이에요. 월세 추정에는 들어 있지 않아요" : "큰길(광대로)에 닿지 않은 땅이에요",
    area: `이 층은 ${item.areaPy}평(${item.areaM2}㎡)이에요`,
    rent: rent == null ? "임대료 통계가 없는 상권이에요" : `${partPy ? `${partPy}평이면` : "층 전체"} ${won(rent)} 추정`,
  };
  return (
    <>
      <dl className="fl-facts-list">
        {spotChecks(a, f).map((c) => (
          <div key={c.key}><dt>{asked[c.key]}</dt><dd>{CHECK_TEXT[c.status]}<span className="fl-dd-sub">{fact[c.key]}</span></dd></div>
        ))}
      </dl>
      {partPy && (
        <p className="fl-note">
          {rent != null && item.monthlyRent != null && `${partPy}평만 쓰면 ${won(rent)}, 층 전체는 ${won(item.monthlyRent)}으로 추정해요. `}
          나눠 쓸 수 있는지는 건물주에게 물어봐야 해요.
        </p>
      )}
    </>
  );
}

export function SpaceDetail({ id }: { id: string }) {
  const { state, update, token, savedSpaces, toggleSaveSpace } = useFlowSaved();
  const toBudget = useSpaceBudget();
  const did = state.districtId;
  const ok = useNeed(!!did, "/district-search");
  const spaces = useSpaces(did);
  const name = useDistrictName(did);
  const districts = useDistricts();
  const city = districts.status === "ready" ? districtById(districts.data, did)?.city ?? null : null;
  const work = useWorkIndustry();
  const [viewer, setViewer] = useState(false);
  const [use, setUse] = useState<string | null>(null);      // 용도 점검의 답 — 「링크 복사」가 적는다
  const [received] = useState(state.link !== null);
  const item = spaces.status === "ready" ? spaces.data.items.find((s) => s.id === id) ?? null : null;
  const canRank = hasRanking(work) && !!item;
  const rec = useLoad(canRank && item && did ? `rec:${item.id}` : null,
    () => recommendIndustry({ district_id: did!, lat: item!.lat, lon: item!.lng }));
  const label = item ? `${item.name} ${floorText(item.floor)}` : null;
  useEffect(() => { if (item && label) update((s) => setSpace(s, item.id, label, spaceAt(item))); }, [item, label, update]);
  useResumeSave(item, () => item && toggleSaveSpace(item, true, null));
  if (!ok) return null;
  const caption = `${name ?? "상권"}${item ? ` · ${floorText(item.floor)} · ${item.areaPy}평(${item.areaM2}㎡)` : ""}`;
  if (spaces.status === "loading") return <FlowScreen back="/spaces" caption={caption} title="자리를 불러오고 있어요"><SkeletonRows n={4} /></FlowScreen>;
  if (spaces.status === "error") return <FlowScreen back="/spaces" caption={caption} title="자리를 불러오지 못했어요"><LoadError what="자리" error={spaces.error} onRetry={spaces.retry} /></FlowScreen>;
  if (!item) {
    return <FlowScreen back="/spaces" title="이 자리를 찾지 못했어요">
      <ResultView title="목록에서 사라진 자리예요" body="자료가 새로 들어오면서 빠졌을 수 있어요." action={{ label: "빈 자리 보기", onClick: () => go("/spaces") }} />
    </FlowScreen>;
  }
  const saved = savedSpaces.has(item.id);
  const custom = state.industryKey === "other" && state.goal !== "pivot";
  const calculable = item.calculable && !custom && !!work;
  const recRank = rec.status === "ready" && work?.model_label
    ? rec.data.recommendations.findIndex((r) => r.industry === work.model_label) : -1;
  const fit = item.unit?.fit;
  // 품목을 골랐으면 점검 · 폐업 이력을 품목으로 본다 — 「카페(커피·음료)」
  const picked = pickedItem(state);
  const what = work && (picked && state.target.itemLabel ? `${work.label}(${state.target.itemLabel})` : work.label);
  const size = `${item.areaPy}평${item.monthlyRent != null ? `, 월 ${item.monthlyRent.toLocaleString("ko-KR")}만원 추정` : ""}`;
  const message = () => shareMessage([[label, name].filter(Boolean).join(" · "),
    [size, item.certainty !== "confirmed" && "비어 있는지는 추정", use && `${what} 용도 ${use}`].filter(Boolean).join(". ")], state, `/space/${encodeURIComponent(item.id)}`, did);
  return (
    <FlowScreen back="/spaces" caption={caption} title={`${item.name} ${floorText(item.floor)}`} banner={received && <ReceivedLine />}
      right={<><ShareLink message={message} /><SaveHeart saved={saved} onClick={() => toggleSaveSpace(item, !saved, "save-space")} /></>}
      cta={calculable
        ? <BottomCTA primary={{ label: "몇 달이면 본전인지 보기", onClick: () => go("/premium") }}
            secondary={{ label: saved ? "저장됨" : "저장", onClick: () => toggleSaveSpace(item, !saved, "save-space") }} />
        : <BottomCTA note={custom ? "직접 적은 업종은 본전 시점을 계산하지 않아요."
            : (spaces.status === "ready" ? spaces.data.noCalcReason : null) ?? "본전 시점은 건물 단위 자리만 계산해요."}
            primary={{ label: saved ? "후보에 저장했어요" : "후보로 저장하기", onClick: () => toggleSaveSpace(item, true, "save-space"), disabled: saved }} />}>
      <SpaceMap lat={item.lat} lng={item.lng} name={item.name} />
      {item.buildingId && <BuildingDirectCard buildingId={item.buildingId} />}
      <dl className="fl-keys">
        <div><dt>월세 추정</dt><dd>{item.monthlyRent != null ? `${item.monthlyRent.toLocaleString("ko-KR")}만원` : "통계 없음"}</dd></div>
        <div><dt>평당</dt><dd>{item.rentPerPyeong != null ? `${item.rentPerPyeong}만원` : "—"}</dd></div>
        <div><dt>빈 자리</dt><dd>{item.certainty === "confirmed" ? "확정" : "추정"}</dd></div>
      </dl>
      <WarnLine>호가가 아닌 추정이에요. 보증금·권리금·관리비는 빠져 있어요.</WarnLine>
      {saved && <div className="fl-actions" role="status">후보에 저장했어요.
        <TextButton onClick={() => go("/spaces")}>다른 자리 보기</TextButton>
        <TextButton onClick={() => (calculable ? go("/premium") : toBudget())}>이 자리 비용 검토</TextButton>
      </div>}
      {!calculable && <div className="fl-actions"><TextButton onClick={toBudget}>현장 금액으로 예산 점검</TextButton></div>}
      {city && REQUIRED_SALES_CITIES.includes(city) && item.monthlyRent != null && spaces.status === "ready" && <>
        <h2 className="fl-h2">이 월세면 하루 몇 건을 팔아야 하나요?</h2>
        <RequiredSales key={item.id} rentMan={item.monthlyRent} rentIsShared={spaces.data.rentShared} />
      </>}
      {showsDistrictTypes() && <>
        <h2 className="fl-h2">찾는 자리와 맞나요?</h2>
        {hasSpot(state.spot) ? <SpotMatch item={item} /> : <p className="fl-note">층 · 대로변 · 필요 면적 · 월세 상한을 정하면 이 자리와 하나씩 견줘 드려요.</p>}
        <SpotChip />
      </>}
      <h2 className="fl-h2">이 건물의 층</h2>
      <div className="fl-stack-row">
        <FloorStack big item={item} siblings={spaces.status === "ready" ? spaces.data.items : []} />
        <div>
          <StackLegend />
          <TextButton onClick={() => setViewer(true)}>거리뷰 · 층별 보기</TextButton>
        </div>
      </div>
      <h2 className="fl-h2">이 자리와 업종</h2>
      <ul className="fl-facts">
        {fit && fit.top.length > 0
          ? <li>같은 조건의 자리에서 영업 중: {fit.top.slice(0, 3).map((t) => `${t.industry} ${Math.round(t.share * 100)}%`).join(" · ")} <span className="fl-muted">(표본 {fit.n.toLocaleString("ko-KR")}곳 · 관측이에요)</span></li>
          : <li>이 자리의 영업 업종 관측 자료가 없어요.</li>}
        {work && (canRank
          ? <li>{rec.status === "loading" ? "추천 순위를 보는 중…" : rec.status === "error" ? "이 자리 근처에는 추천 모델 자료가 없어요."
              : recRank >= 0 ? `${eun(work.label)} 이 자리 추천 ${recRank + 1}위예요.` : `${eun(work.label)} 이 자리 추천 3위 밖이에요.`}</li>
          : <li>{eun(work.label)} 추천 모델이 다루지 않는 업종이라 자리 추천 순위가 없어요.</li>)}
      </ul>
      <h2 className="fl-h2">{work && work.key !== "other" ? `이 층에 ${what}, 들어갈 수 있나요?` : "이 층에 내 업종이 들어갈 수 있나요?"}</h2>
      {work && work.key !== "other" && item.buildingId
        ? <UseCheckCard buildingId={item.buildingId} districtId={did!} floor={item.floor} areaM2={item.areaM2} purps={item.unit?.purps ?? null} industryKey={work.key}
            item={picked} useM2={needM2(state.spot).max} onAnswer={setUse} />
        : <p className="fl-note">{!work ? "업종을 정하면 건축물대장·토지이음 기준으로 점검해 드려요."
            : work.key === "other" ? "직접 적은 업종은 건축물대장·토지이음 점검을 하지 않아요."
            : "이 자리는 건물을 특정하지 못해 점검하지 않았어요."}</p>}
      {work && work.key !== "other" && item.buildingId && <>
        <h2 className="fl-h2">같은 업종 폐업 이력</h2>
        <ClosureCard buildingId={item.buildingId} floor={item.floor} industry={work.key} item={picked} />
      </>}
      <Details summary="근거 더 보기">
        <ul className="fl-facts">
          {item.unit?.purps && <li>건축물대장 용도: {item.unit.purps}</li>}
          <li>{item.certainty === "confirmed" ? "이 층이 비었다는 것이 대장·상가정보로 확인됐어요." : "층을 모르는 점포가 다른 층이면 비어 있는 자리예요(추정)."}</li>
          {item.unit && item.unit.bldgs_on_pnu > 1 && <li>한 지번에 건물이 {item.unit.bldgs_on_pnu}동이라 어느 동인지는 몰라요.</li>}
          {fit?.note && <li>{fit.note.replace(/\*\*/g, "")}</li>}
          {spaces.status === "ready" && spaces.data.rentNote && <li>{spaces.data.rentNote}</li>}
        </ul>
      </Details>
      <p className="fl-source">위치 {item.lat.toFixed(5)}, {item.lng.toFixed(5)} · <a href={kakaoMapUrl({ lat: item.lat, lng: item.lng }, item.name)} target="_blank" rel="noopener noreferrer">카카오맵</a></p>
      {!token && <p className="fl-foot">♡ 를 누르면 로그인 뒤 후보로 모아 둘 수 있어요.</p>}
      <Sheet open={viewer} onClose={() => setViewer(false)} title={`${item.name} · 거리뷰와 층`}>
        <Suspense fallback={<SkeletonRows n={3} />}>
          {viewer && <BuildingViewer b={{
            name: item.name, buildingId: item.buildingId, capacity: item.unit?.com_floors.length ?? 1, active: item.unit?.occ_floors.length ?? 0,
            floors: item.unit?.bld_floors, vacantConfirmed: item.certainty === "confirmed", center: { lat: item.lat, lng: item.lng },
            comFloors: item.unit?.com_floors, occFloors: item.unit?.occ_floors, unknownN: item.unit?.unknown_n,
          }} />}
        </Suspense>
      </Sheet>
    </FlowScreen>
  );
}

/* ── 저장 상태를 읽는 훅 — FlowApp 이 들고 있다 ─────────────────────────── */

function useFlowSaved() {
  const flow = useFlow();
  const saved = useSaved();
  return { ...flow, ...saved };
}

/** 소셜 로그인으로 페이지를 떠났다 돌아왔을 때 — R4 의 저장을 이어서 한다 */
function useResumeSave(item: SpaceItem | null, run: () => void) {
  useResume("save-space", !!item, run);
}
