/**
 * 창업자 경로(2026-12-22 사용자 지시) — 분야(`#/start`) 다음 일곱 화면:
 *   손님(`#/customer`) → 시간(`#/hours`) → 파는 것(`#/product`) → 가격대(`#/price` · 2026-12-23) → 상권 종류 T1~T10(`#/district-types`)
 *   → 찾는 자리(`#/spot` · 2026-12-24) → 맞춤 상권(`#/matched`) → 고른 상권(3곳까지)으로 지도 탐색(Platform → Page → Proposal).
 *
 * - 2026-12-27: 첫 화면에서 분야와 파는 것만 고르고 맞춤 상권으로 바로 갈 수 있다(「맞는 상권 먼저 보기」). 질문과 그 순서는 그대로다 — 길이 하나 늘었다.
 *   맞춤 상권은 답을 그 자리에서 더하고 바꾸며(순서가 바로 바뀐다), 서울 지도와 비교표를 목록 옆에 둔다.
 * - 가격대는 상권마다 견줄 자료가 있는 품목에만 묻는다(`FounderItem.pay`). 견주는 값은 카드 한 건의 금액이라 1인 객단가라고 적지 않는다.
 * - 빈 답은 조건에서 뺀다. 기본값을 지어내지 않는다 — 답한 조건만 견준다(서버 services/district_match).
 * - 순서는 **고른 조건과 닮은 정도**다. 매출 · 생존으로 검증한 값이 아니라서 합친 점수를 만들지 않고, 조건마다 실제 값을
 *   서울 평균 · 등수와 나란히 둔다(KPI 규칙 — 임계값 단독 금지).
 * - 같은 가게의 **비중**이 높은 곳 / 낮은 곳 가운데 어느 쪽을 먼저 볼지는 창업자가 고른다. 어느 쪽이 나은지 자료로 정할 수 없어서, 두 뜻을
 *   늘 같이 적는다. 가게 수의 순서가 아니다 — 무엇의 비중인지 적고, 가게 수는 줄마다 따로 보인다.
 * - 찾는 자리(층 · 대로변 · 필요 면적 · 월세 상한 · 승강기)는 상권의 순서에 넣지 않는다. 조건에 맞는 빈 층이 몇 곳인지만 줄마다 적는다 —
 *   빈 층 수는 상권의 크기를 다시 재는 값이라, 순서에 넣으면 큰 상권이 앞에 선다. 그 답은 서버로 보내지 않는다.
 * - ⛔ 마지막 버튼은 PPPP 지도 탐색으로 간다 — 이 화면들이 그 세 화면을 대신하지 않는다(PPPP 화면 보존 규칙).
 * → docs/decision-founder-path-2026-12-22.md · docs/decision-founder-spot-conditions-2026-12-24.md · docs/decision-service-report-order-2026-12-26.md
 */
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import DistrictCompareTable from "@/components/DistrictCompare";
import type { DistrictMatch, FounderItem, MatchCondition, MatchDistrict } from "@/lib/api";
import { COMPARE_MAX, compareColumns, type FactRow } from "@/lib/districtCompare";
import { showsDistrictTypes } from "@/lib/siteScope";
import { countStep } from "@/lib/stepCount";
import { useFlow } from "../context";
import { useFlowData, useLoad } from "../data";
import { eun } from "../format";
import { MatchMap, type MatchPlace } from "../MatchMap";
import { comparePath, explorePath, go, type ExploreTrack } from "../route";
import { shareMessage } from "../share";
import { ReceivedLine, ShareLink } from "../ShareLink";
import { countSpots, countText, hasSpot, rentLine, spotText, USE_ORDER, usesText, type SpotCount, type UseCount } from "../spot";
import { SpotFields } from "../SpotFields";
import { emptySpot, emptyTarget, losesAnswers, saveFlow, setDistrict, setFieldFirst, setTarget, type TargetAnswers } from "../state";
import { AGE_OPTIONS, answered, answerTexts, BANDS, closeOptions, fitText, hourText, inOrder, isNear, isOpenIn, ITEM_Q, matchBody, payText, rankText, typeCondition, VISIT_TITLE } from "../target";
import { BottomCTA, CheckTiles, ChoiceList, CloseButton, Details, FlowScreen, IconChevron, LoadError, RowList, SkeletonRows, TextButton, WarnLine } from "../ui";
import { hasRanking, industryOf, PPPP_STEPS, useDistricts, useIndustries, useNeed } from "./common";

/** 분야(첫 화면)가 1번이다 */
const QUESTIONS = ["/start", "/customer", "/hours", "/product", "/price", "/district-types", "/spot"];

/** 이 화면들이 서는 조건 — 분야를 골랐고, 상권 종류가 있는 범위(서울)다. 아니면 그 질문(다른 범위는 종전 상권 순위)으로 보낸다.
 *  `path` 를 주면 몇 번째 질문인지도 적는다(2026-12-27) — 묻지 않고 지나가는 질문은 세지 않는다 */
function useFounderPath(path?: string) {
  const { state, update } = useFlow();
  const list = useIndustries();
  const ok = useNeed(state.goal === "start" && !!state.industryKey && showsDistrictTypes(), showsDistrictTypes() ? "/start" : "/districts");
  const t = state.target;
  const { items, item } = usePicked(ok, t.item);
  const industry = industryOf(state.industryKey, state.customIndustry, list.status === "ready" ? list.data : null);
  // 직접 적은 분야에는 품목 · 가격대를 묻지 않는다. 가격대는 견줄 자료가 있는 품목에만 묻는다 — 품목을 모르는 동안에는 묻는 것으로 센다
  const priced = !t.item || (t.item !== "other" && (items.status !== "ready" || !!item?.pay));
  const asked = QUESTIONS.filter((q) => (q !== "/product" && q !== "/price") || (state.industryKey !== "other" && (q !== "/price" || priced)));
  return {
    ok, state, update, industry, t, item,
    caption: `상권 찾기 · ${industry?.label ?? "…"}${path ? ` · 질문 ${asked.indexOf(path) + 1} / ${asked.length}` : ""}`,
    set: (patch: Partial<TargetAnswers>) => update((s) => setTarget(s, patch)),
  };
}

/** 고른 품목 — 가격대를 물을 수 있는 품목인지 여기서 안다 */
function usePicked(ok: boolean, key: string | null) {
  const data = useFlowData();
  const items = useLoad(ok && key ? "founder-items" : null, data.founderItems);
  return { items, item: items.status === "ready" ? items.data.items.find((i) => i.key === key) ?? null : null };
}

/** 답 칸들(…Fields)은 질문 화면과 맞춤 상권의 「답 바꾸기」 칸이 같이 쓴다. `set` 이 다르다 — 질문 화면은 그 뒤 답을 비우고, 맞춤 상권은 순서만 바꾼다 */
interface FieldProps { t: TargetAnswers; set: (patch: Partial<TargetAnswers>) => void }

/* ── 손님 ────────────────────────────────────────────────────────────────── */

function CustomerFields({ t, set }: FieldProps) {
  return (
    <>
      <h2 className="fl-h2">나이</h2>
      <CheckTiles label="나이" options={AGE_OPTIONS} value={t.ages} onChange={(ages) => set({ ages })} />
      <h2 className="fl-h2">성별</h2>
      <ChoiceList tiles="short" label="성별" value={t.gender ?? "any"} onChoose={(g) => set({ gender: g === "any" ? null : g })}
        options={[{ value: "any", title: "상관없어요" }, { value: "female", title: "여성" }, { value: "male", title: "남성" }]} />
      <p className="fl-note">상권을 지나는 사람(유동인구)의 나이 · 성별 구성과 견줘요. 가게에 들어온 손님 자료는 아니에요.</p>
    </>
  );
}

export function Customer() {
  const { ok, t, set, caption } = useFounderPath("/customer");
  if (!ok) return null;
  return (
    <FlowScreen back="/start" right={<CloseButton />} caption={caption} title="어떤 손님이 오면 좋겠어요?"
      sub="나이는 여러 개 골라도 돼요. 비워 두면 그 조건은 빼고 찾아요."
      cta={<BottomCTA primary={{ label: "다음", onClick: () => go("/hours") }} />}>
      <CustomerFields t={t} set={set} />
    </FlowScreen>
  );
}

/* ── 시간 ────────────────────────────────────────────────────────────────── */

const PEAK_MAX = 2;

function HoursFields({ t, set }: FieldProps) {
  // 문을 닫은 시간대가 「가장 바쁠 시간」으로 남지 않게 같이 정리한다
  const setHours = (open: number | null, close: number | null) =>
    set({ open, close, peaks: BANDS.filter((b) => t.peaks.includes(b.value) && isOpenIn(open, close, b)).map((b) => b.value) });
  const chooseOpen = (open: number | null) => {
    const allDay = t.open != null && t.open === t.close;
    // 여는 시각이 닫는 시각과 같아지면 24시간 영업이라는 뜻이 된다 — 고르지 않은 24시간이 되지 않게 비운다
    setHours(open, open == null ? null : allDay ? open : t.close === open ? null : t.close);
  };
  const hour = (text: string) => (text === "" ? null : Number(text));
  return (
    <>
      <div className="fl-hours">
        <label>여는 시각
          <select value={t.open ?? ""} onChange={(e) => chooseOpen(hour(e.target.value))}>
            <option value="">안 정했어요</option>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourText(h)}</option>)}
          </select>
        </label>
        <label>닫는 시각
          <select value={t.close ?? ""} disabled={t.open == null} onChange={(e) => setHours(t.open, hour(e.target.value))}>
            <option value="">{t.open == null ? "여는 시각부터" : "안 정했어요"}</option>
            {t.open != null && closeOptions(t.open).map((o) => <option key={o.value} value={o.value}>{o.title}</option>)}
          </select>
        </label>
      </div>
      <h2 className="fl-h2">가장 바쁠 시간대 · {PEAK_MAX}개까지</h2>
      <CheckTiles label="가장 바쁠 시간대" value={t.peaks} onChange={(peaks) => set({ peaks })}
        options={BANDS.map((b) => ({
          value: b.value, title: b.title, desc: `${b.from}~${b.to}시`,
          disabled: !isOpenIn(t.open, t.close, b) || (t.peaks.length >= PEAK_MAX && !t.peaks.includes(b.value)),
        }))} />
      <p className="fl-note">상권의 시간대별 추정매출(모든 업종)과 견줘요. 서울시가 카드 결제를 바탕으로 추정한 값이에요. 배달 주문은 따로 나뉘어 있지 않아요.</p>
    </>
  );
}

export function Hours() {
  const { ok, state, t, set, caption } = useFounderPath("/hours");
  if (!ok) return null;
  return (
    <FlowScreen back="/customer" right={<CloseButton />} caption={caption} title="언제 문을 열고, 언제 가장 바쁠까요?"
      sub="아직 안 정했으면 비워 두세요. 그 조건은 빼고 찾아요."
      cta={<BottomCTA primary={{ label: "다음", onClick: () => go(state.industryKey === "other" ? "/district-types" : "/product") }} />}>
      <HoursFields t={t} set={set} />
    </FlowScreen>
  );
}

/* ── 파는 것 ─────────────────────────────────────────────────────────────── */

const VISITOR: Record<string, string> = { clinic: "환자가", education: "수강생이" };
const VISITS = [
  { value: "passing" as const, title: VISIT_TITLE.passing, desc: "지나는 사람이 많은 상권을 앞에 놓아요" },
  { value: "destination" as const, title: VISIT_TITLE.destination, desc: "지나는 사람 수는 따지지 않아요" },
];

export function Product() {
  const { ok, state, update, t, set, caption } = useFounderPath("/product");
  const data = useFlowData();
  // 분야를 직접 적은 사람은 파는 것도 이미 적었다 — 셀 수 있는 품목이 없다
  const listed = useNeed(!ok || state.industryKey !== "other", "/district-types");
  const items = useLoad(ok && listed ? "founder-items" : null, data.founderItems);
  if (!ok || !listed) return null;
  const field = state.industryKey!;
  const mine = items.status === "ready" ? items.data.items.filter((i) => i.industry === field) : [];
  const picked = mine.find((i) => i.key === t.item) ?? null;
  const first = picked?.first_floor_share == null ? null : Math.round(picked.first_floor_share * 100);
  // 첫 화면에서 품목만 고르고 온 사람에게는 오는 방법을 물은 적이 없다 — 여기서 골라 두고, 「다음」을 누르면 답이 된다
  const visit = t.visit ?? picked?.visit ?? null;
  // 골라 둔 것을 그대로 받는 것은 답을 바꾼 것이 아니다 — 앞서 고른 종류 · 상권 · 자리를 비우지 않는다
  const answerVisit = (v: TargetAnswers["visit"]) => (v === visit ? update((s) => ({ ...s, target: { ...s.target, visit } })) : set({ visit: v }));
  // 「목록에 없어요」도 답이다. 목록을 못 받았으면 막지 않는다 — 품목 없이도 종류는 볼 수 있다
  const wait = !t.item && items.status !== "error";
  // 목록을 받는 동안에는 가격대를 묻는 품목인지 모른다 — 물을 것이 없으면 가격대 화면이 지나가게 하므로 그리로 보낸다
  const asksPay = !!picked?.pay || (items.status === "loading" && t.item !== "other");
  const choose = (key: string) => {
    if (key === t.item) return;
    const item = mine.find((i) => i.key === key);
    set({ item: key, itemLabel: item?.label ?? null, visit: item?.visit ?? null, pay: null });
  };
  return (
    <FlowScreen back="/hours" right={<CloseButton />} caption={caption} title={ITEM_Q[field] ?? "무엇을 파세요?"}
      sub="주력 하나만 골라 주세요. 상권마다 같은 가게가 얼마나 있는지 세어 봐요."
      cta={<BottomCTA primary={{ label: wait ? "하나를 골라 주세요" : asksPay ? "다음" : "상권 종류 보기", disabled: wait,
        onClick: () => { answerVisit(visit); go(asksPay ? "/price" : "/district-types"); } }} />}>
      {items.status === "loading" && <SkeletonRows n={3} label="품목을 불러오는 중" />}
      {items.status === "error" && <LoadError what="품목" error={items.error} onRetry={items.retry} />}
      {items.status === "ready" && (
        <ChoiceList tiles label="파는 것" value={t.item} onChoose={choose}
          options={[...mine.map((i) => ({ value: i.key, title: i.label, desc: i.hint || undefined })), { value: "other", title: "목록에 없어요" }]} />
      )}
      {t.item === "other" && (
        <label className="fl-textfield">
          <span className="sr-only">파는 것 직접 적기</span>
          <input maxLength={40} value={t.itemLabel ?? ""} placeholder="예: 수제 향초 (안 적어도 돼요)" onChange={(e) => set({ itemLabel: e.target.value || null })} />
        </label>
      )}
      {items.status === "ready" && t.item && (
        <>
          <h2 className="fl-h2">{VISITOR[field] ?? "손님이"} 주로 어떻게 올까요?</h2>
          {picked && (
            <p className="fl-note">
              서울 상권 {items.data.n}곳에 {eun(picked.label)} {picked.stores.toLocaleString("ko-KR")}곳 있어요.
              {!picked.ranked && " 가게가 적어 상권 순서에는 쓰지 않아요. 상권마다 몇 곳인지만 보여 드려요."}
              {first != null && (picked.visit === "passing" ? ` 층이 적힌 가게의 ${first}%가 1층이에요.` : ` 층이 적힌 가게의 ${100 - first}%가 1층 밖에 있어요.`)}
              {first != null && visit === picked.visit && ` 그래서 「${VISIT_TITLE[picked.visit]}」로 골라 뒀어요. 다르면 바꿔 주세요.`}
            </p>
          )}
          <ChoiceList label="오는 방법" value={visit} onChoose={answerVisit} options={VISITS} />
        </>
      )}
    </FlowScreen>
  );
}

/* ── 가격대 ──────────────────────────────────────────────────────────────── */

function PayFields({ t, set, item, pay }: FieldProps & { item: FounderItem; pay: NonNullable<FounderItem["pay"]> }) {
  const at = pay.bands.findIndex((b) => b.min === t.pay?.min && b.max === t.pay?.max);
  return (
    <>
      <ChoiceList label="가격대" value={at >= 0 ? String(at) : t.pay ? null : "any"}
        onChoose={(v) => { const b = pay.bands[Number(v)]; set({ pay: b ? { min: b.min, max: b.max } : null }); }}
        options={[...pay.bands.map((b, i) => ({ value: String(i), title: payText(b), aside: `상권 ${b.hubs}곳` })),
          { value: "any", title: "아직 모르겠어요", desc: "이 조건은 빼고 찾아요" }]} />
      <p className="fl-note">
        서울시가 추정한 상권별 「{pay.industry}」 매출을 결제 건수로 나눈 값(최근 네 분기)과 견줘요. 오른쪽은 이 값이 그 가격대에 드는 상권 수예요(모두 {pay.n}곳).
        카드 결제를 바탕으로 추정했고 법인카드도 들어 있어요.
        {pay.share != null && ` 서울시의 「${pay.industry}」 업종에는 다른 가게도 섞여 있어요. ${eun(item.label)} 그중 ${pay.share}%예요.`}
      </p>
    </>
  );
}

const PAY_NOTE = "카드로 한 번 결제하는 금액이에요. 여럿이 함께 내면 합친 금액이에요.";

export function Price() {
  const { ok, state, t, set, caption } = useFounderPath("/price");
  const { items, item } = usePicked(ok, t.item);
  const pay = item?.pay ?? null;
  // 품목을 고르기 전이면 그 질문부터 · 견줄 자료가 없는 품목이면 묻지 않고 지나간다
  const asked = useNeed(!ok || (!!t.item && (items.status !== "ready" || !!pay)), t.item ? "/district-types" : "/product");
  if (!ok || !asked) return null;
  return (
    <FlowScreen back="/product" right={<CloseButton />} caption={caption} title={`${VISITOR[state.industryKey!] ?? "손님이"} 한 번에 얼마쯤 낼까요?`}
      sub={PAY_NOTE}
      cta={<BottomCTA primary={{ label: "상권 종류 보기", onClick: () => go("/district-types") }} />}>
      {items.status === "loading" && <SkeletonRows n={5} label="가격대를 불러오는 중" />}
      {items.status === "error" && <LoadError what="가격대 목록" error={items.error} onRetry={items.retry} />}
      {item && pay && <PayFields t={t} set={set} item={item} pay={pay} />}
    </FlowScreen>
  );
}

/* ── 상권 종류 · 맞춤 상권이 같이 쓰는 조각 ───────────────────────────────── */

function useMatch(ok: boolean, t: TargetAnswers) {
  const data = useFlowData();
  const body = matchBody(t);
  const res = useLoad(ok ? `match:${JSON.stringify(body)}` : null, () => data.districtMatch(body));
  // 「낮은 곳부터」로 바꾸는 동안 앞 목록을 그대로 둔다 — 목록을 비우면 누른 버튼까지 사라져 포커스를 잃는다
  const [last, setLast] = useState<DistrictMatch | null>(null);
  if (res.status === "ready" && res.data !== last) setLast(res.data);
  return { ...res, m: res.status === "ready" ? res.data : res.status === "loading" ? last : null };
}

/** 고른 종류 — 아직 손대지 않았으면 조건과 가장 닮은 셋(종류를 가르는 조건이 하나도 없으면 없다)과, 종류를 묻기 전에 고른 후보가 든 종류.
 *  후보의 종류를 빼 두면 「계속」을 누를 때 그 후보가 말없이 사라진다 */
const SUGGESTED = 3;
const typesOf = (t: TargetAnswers, m: DistrictMatch): string[] => {
  if (t.types) return t.types;
  const near = m.conditions.some((c) => c.splits_types) ? SUGGESTED : 0;
  return m.types.filter((x, i) => i < near || t.picks.some((p) => x.district_ids.includes(p.id))).map((x) => x.code);
};

/** 조건마다 실제 값 · 서울 평균(종류) 또는 등수(상권). 평균보다 고른 쪽에 가까우면 진하게 */
function FitCells({ id, conditions, values, ranks, n }: {
  id: string; conditions: MatchCondition[]; values: Record<string, number>; ranks?: Record<string, number>; n: number;
}) {
  return (
    <span id={id} className="fl-fits">
      {conditions.map((c) => {
        const v: number | undefined = values[c.key];
        return (
          <span key={c.key} className={"fl-fit" + (v != null && isNear(c, v) ? " is-near" : "")}>
            <span>{c.label}</span>
            <b>{v == null ? "자료 없음" : fitText(c, v)}</b>
            <span>{!ranks ? `평균 ${fitText(c, c.mean)}` : ranks[c.key] ? rankText(c, v!, ranks[c.key], n) : ""}</span>
          </span>
        );
      })}
    </span>
  );
}

/** 여러 개 고르는 목록 한 줄 — 이름과 근거(조건 값)를 한 버튼에. 읽기 프로그램은 이름을 먼저, 근거를 설명으로 듣는다 */
function MatchRow({ id: rowId, on, disabled, seen, title, no, meta, children, cells, action, onToggle, onHot }: {
  id?: string; on: boolean; disabled?: boolean; title: string;
  /** 지도에서 누른 상권 */
  seen?: boolean;
  /** 목록의 순번 — 지도의 번호와 같다. 순서를 매기지 않은 목록에는 없다 */
  no?: number | null;
  meta: string; children?: ReactNode; cells: Omit<Parameters<typeof FitCells>[0], "id">;
  action?: ReactNode; onToggle: () => void;
  /** 가리키거나 초점을 둔 줄 — 지도가 그 상권의 이름을 띄운다 */
  onHot?: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <li className={"fl-row fl-match" + (seen ? " is-seen" : "")} data-district-row={rowId} onMouseEnter={() => onHot?.(true)} onMouseLeave={() => onHot?.(false)}
      onFocus={() => onHot?.(true)} onBlur={() => onHot?.(false)}>
      <button type="button" className="fl-row-btn" role="checkbox" aria-checked={on} aria-labelledby={`${id}t`} aria-describedby={`${id}n ${id}m ${id}f`}
        disabled={disabled} onClick={onToggle}>
        <span className={"fl-pick" + (on ? " is-on" : "")} aria-hidden="true">{on ? "✓" : ""}</span>
        <span className="fl-row-main">
          <span className="fl-match-head">
            {no != null && <span id={`${id}n`} className="fl-match-no">{no}<span className="sr-only">번째</span></span>}
            <span id={`${id}t`} className="fl-row-title">{title}</span>
          </span>
          <span id={`${id}m`} className="fl-row-meta">{meta}{children}</span>
          <FitCells id={`${id}f`} {...cells} />
        </span>
      </button>
      {action && <span className="fl-row-action">{action}</span>}
    </li>
  );
}

/** 같은 가게의 비중이 높은 곳 · 낮은 곳 — 어느 쪽을 먼저 볼지는 창업자가 고른다. 가게가 적어 견주지 못한 품목이면 그렇게 말한다 */
function ItemOrder({ m, t, short, onChange }: {
  m: DistrictMatch; t: TargetAnswers; onChange: (order: TargetAnswers["itemOrder"]) => void;
  /** 비중의 뜻은 줄이고 두 쪽의 뜻만 — 맞춤 상권은 아래 「어떻게 견줬나요?」가 비중의 뜻을 말한다 */
  short?: boolean;
}) {
  if (!t.item || t.item === "other") return null;
  if (!m.conditions.some((c) => c.key === "item")) return <p className="fl-note">{eun(t.itemLabel ?? "고른 품목")} 가게가 적어 순서에 쓰지 않았어요.</p>;
  return (
    <>
      <div className="fl-chips" role="group" aria-label="같은 가게 비중이 높은 곳과 낮은 곳 중 먼저 볼 쪽">
        {([["many", "같은 가게 비중 높은 곳부터"], ["few", "낮은 곳부터"]] as const).map(([value, text]) => (
          <button key={value} type="button" className={"fl-chip" + (t.itemOrder === value ? " is-on" : "")} aria-pressed={t.itemOrder === value}
            onClick={() => onChange(value)}>{text}</button>
        ))}
      </div>
      <p className="fl-note">
        {!short && "비중은 상권의 모든 사업체(사무실 포함) 가운데 같은 가게의 몫이라, 사무실이 많은 상권은 가게가 많아도 낮게 나와요. "}
        높으면 찾는 사람이 많거나 경쟁이 센 것일 수 있고, 낮으면 빈틈이거나 찾는 사람이 적은 것일 수 있어요.
      </p>
    </>
  );
}

/** 순서를 매기지 않은 목록에는 순서의 설명을 달지 않는다 */
function Basis({ m, ordered }: { m: DistrictMatch; ordered: boolean }) {
  const manual = m.districts.filter((d) => d.type_is_manual).length;
  return (
    <Details summary={ordered ? "어떻게 견줬나요?" : "상권 종류는 어떻게 나눴나요?"}>
      {ordered && <p className="fl-note">{m.note}</p>}
      <p className="fl-note">상권 종류는 2026-10-09 서울 상권 분류표예요. 사람이 붙인 곳 {manual}곳, 데이터로 나눈 곳 {m.n - manual}곳이에요.</p>
      <p className="fl-note mono">{m.source}</p>
    </Details>
  );
}

/* ── 상권 종류(T1~T10) ────────────────────────────────────────────────────── */

export function DistrictTypes() {
  const { ok, state, update, industry, t, item, caption } = useFounderPath("/district-types");
  const { m, ...res } = useMatch(ok, t);
  const [expanded, setExpanded] = useState(false);
  if (!ok) return null;
  // 가격대를 안 정한 사람에게도 그 질문으로 가는 길을 보인다 — 이 질문이 생기기 전에 답한 사람은 물어본 적이 없다
  const priced = !!t.pay || !!item?.pay;
  const back = state.industryKey === "other" ? "/hours" : priced ? "/price" : "/product";
  const answers = answerTexts(t);
  const chips = [["/customer", "손님", answers.who], ["/hours", "시간", answers.when],
    ...(state.industryKey === "other" ? [] : [["/product", "파는 것", answers.what]]), ...(priced ? [["/price", "가격대", answers.pay]] : [])];
  const splitting = m?.conditions.filter((c) => c.splits_types).map(typeCondition) ?? [];
  const flat = m?.conditions.filter((c) => !c.splits_types) ?? [];
  const selected = m ? typesOf(t, m) : [];
  // 종류를 빼면 그 종류에서 고른 후보만 같이 뺀다 — 남은 종류의 후보도, 따져 보던 상권의 자리 · 금액도 그대로 둔다
  const setTypes = (types: string[]) => update((s) => ({ ...s, target: { ...s.target, types,
    picks: s.target.picks.filter((p) => m!.districts.some((d) => d.id === p.id && types.includes(d.type_code))) } }));
  // 종류를 가르는 조건이 하나도 없으면 닮은 순서가 없다 — 열 가지를 다 보인다(앞의 셋만 보이면 순서가 있는 것처럼 읽힌다).
  // 받는 동안에는 순서가 있는 쪽 제목으로 둔다 — 거의 늘 그쪽이라 제목이 바뀌며 깜빡이지 않는다
  const unordered = m != null && !splitting.length;
  const top = m?.types.slice(0, SUGGESTED) ?? [];
  // 앞의 셋 밖에서 고른 종류가 있으면 늘 편다 — 고른 것이 안 보이는 채로 남지 않게
  const behind = selected.some((code) => !top.some((x) => x.code === code));
  const all = expanded || unordered || behind;
  const nameOf = new Map(m?.districts.map((d) => [d.id, d.name]));
  return (
    <FlowScreen wide back={back} right={<CloseButton />} caption={caption}
      title={unordered ? "어떤 종류의 상권을 볼까요?" : "고른 조건과 닮은 상권 종류예요"}
      sub={unordered ? `서울 상권 ${m.n}곳을 열 가지 종류로 나눴어요. 볼 종류를 골라 주세요.`
        : "장사가 잘되는 순서가 아니라 조건과 닮은 순서예요. 볼 종류를 골라 주세요."}
      cta={<BottomCTA primary={{ label: selected.length ? `고른 종류 ${selected.length}가지로 계속` : "종류를 골라 주세요", disabled: !selected.length, onClick: () => { setTypes(selected); go("/spot"); } }} />}>
      <div className="fl-answers" role="group" aria-label="고른 답 바꾸기">
        {chips.map(([path, what, text]) => (
          <button key={path} type="button" className="fl-chip" aria-label={`${what} 바꾸기: ${text}`} onClick={() => go(path)}>{text}<IconChevron /></button>
        ))}
      </div>
      {m && <ItemOrder m={m} t={t} onChange={(itemOrder) => update((s) => ({ ...s, target: { ...s.target, itemOrder } }))} />}
      {res.status === "loading" && !m && <SkeletonRows n={3} label="상권 종류를 견주는 중" />}
      {res.status === "error" && <LoadError what="상권 종류 목록" error={res.error} onRetry={res.retry}
        other={{ label: "다른 상권 직접 고르기", onClick: () => go("/district-search") }} />}
      {m && (
        <>
          <RowList label="상권 종류">
            {(all ? m.types : top).map((x) => (
              <MatchRow key={x.code} title={x.name} on={selected.includes(x.code)}
                meta={`${x.code} · ${x.district_ids.length}곳 · ${x.district_ids.slice(0, 3).map((id) => nameOf.get(id)).join(", ")}${x.district_ids.length > 3 ? " 등" : ""}`}
                cells={{ conditions: splitting, values: x.values, n: m.n }}
                onToggle={() => {
                  setExpanded(all);      // 펴진 목록에서 빼도 접지 않는다 — 접으면 누른 줄이 사라져 초점을 잃는다
                  setTypes(selected.includes(x.code) ? selected.filter((c) => c !== x.code) : [...selected, x.code]);
                }} />
            ))}
          </RowList>
          {!unordered && !behind && (
            <TextButton onClick={() => setExpanded(!all)}>{all ? `앞의 ${SUGGESTED}가지만 보기` : `상권 종류 ${m.types.length}가지 모두 보기`}</TextButton>
          )}
          {flat.length > 0 && (
            <p className="fl-note">{eun(flat.map((c) => c.label).join(" · "))} 종류끼리 차이가 거의 없어 {unordered ? "종류에는 순서를 매기지" : "이 순서에 넣지"} 않았어요. 다음 화면에서 상권을 고를 때 써요.</p>
          )}
          <div className="fl-actions">
            {/* 「마음에 둔 상권이 이미 있어요」를 눌렀다가 뒤로 돌아온 사람에게도 상권 고르기가 아니라 순위를 연다 */}
            {hasRanking(industry) && <TextButton onClick={() => { update(setFieldFirst); go("/districts"); }}>업종 순위로 보기</TextButton>}
            <TextButton onClick={() => go("/district-search")}>다른 상권 직접 고르기</TextButton>
          </div>
          <Basis m={m} ordered={!unordered} />
        </>
      )}
    </FlowScreen>
  );
}

/* ── 찾는 자리(2026-12-24) ────────────────────────────────────────────────── */

export function Spot() {
  const { ok, caption } = useFounderPath("/spot");
  if (!ok) return null;
  return (
    <FlowScreen back="/district-types" right={<CloseButton />} caption={caption} title="어떤 자리를 찾으세요?"
      sub="아직 안 정했으면 그대로 두세요. 답한 것만 빈 층과 견줘요."
      cta={<BottomCTA primary={{ label: "맞춤 상권 보기", onClick: () => go("/matched") }} />}>
      <SpotFields />
    </FlowScreen>
  );
}

/* ── 맞춤 상권 ────────────────────────────────────────────────────────────── */

/** 처음에는 앞의 다섯, 한 번 펴면 열다섯, 다시 펴면 전부 */
const FIRST = 5, MORE = 15;
const num = (n: number) => n.toLocaleString("ko-KR");

/** 목록 옆에 지도 · 비교표를 둘 폭이 안 되나 — flow.css `.is-split` 과 같은 경계 */
const NARROW = "(max-width: 1023px)";
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => window.matchMedia?.(NARROW).matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.(NARROW);
    const change = () => setNarrow(query.matches);
    query?.addEventListener("change", change);
    return () => query?.removeEventListener("change", change);
  }, []);
  return narrow;
}

/** 좁은 화면에서 접어 두는 칸 — 펼 때만 그린다(지도 SDK 를 미리 받지 않는다) */
function Fold({ summary, children }: { summary: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="fl-details" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="fl-fold">{summary}<IconChevron /></summary>
      {open && <div className="fl-details-body">{children}</div>}
    </details>
  );
}

const EDITS = { who: "손님", when: "영업 시간", visit: "오는 방법", pay: "가격대", spot: "찾는 자리" };
type Edit = keyof typeof EDITS;

/** 고른 답 — 누르면 그 자리에서 고친다. 고치는 즉시 순서가 바뀌고, 고른 후보는 그대로다(앞 질문으로 돌아가 고치면 비워진다) */
function Answers({ trade, item, first }: { trade: string; item: FounderItem | null; first: string | null }) {
  const { state, update } = useFlow();
  const { target: t, spot } = state;
  const id = useId();
  const [edit, setEdit] = useState<Edit | null>(null);
  const refine = (patch: Partial<TargetAnswers>) => update((s) => ({ ...s, target: { ...s.target, ...patch } }));
  const text: Record<Edit, string> = { ...answered(t), spot: spotText(spot) };
  const shown = (Object.keys(EDITS) as Edit[]).filter((k) => k !== "pay" || t.pay || item?.pay);
  const goods = [trade, t.itemLabel].filter(Boolean).join(", ");
  return (
    <>
      <div className="fl-answers" role="group" aria-label="고른 답 바꾸기">
        <button type="button" className="fl-chip" aria-label={`업종 바꾸기: ${goods}`} onClick={() => go("/start")}>{goods}<IconChevron /></button>
        {shown.map((k) => (
          <button key={k} id={`${id}${k}`} type="button" className={"fl-chip" + (text[k] ? "" : " is-empty")} aria-expanded={edit === k} aria-controls={edit === k ? `${id}edit` : undefined}
            aria-label={text[k] ? `${EDITS[k]} 바꾸기: ${text[k]}` : `${EDITS[k]} 넣기`} onClick={() => setEdit(edit === k ? null : k)}>
            {text[k] || `+ ${EDITS[k]}`}<IconChevron />
          </button>
        ))}
        {t.types && <button type="button" className="fl-chip" aria-label={`상권 종류 바꾸기: ${t.types.length}가지`} onClick={() => go("/district-types")}>상권 종류 {t.types.length}가지<IconChevron /></button>}
        {(t.types || Object.values(text).some(Boolean)) && (
          <button type="button" className="fl-textbtn" onClick={() => {
            setEdit(null);
            update((s) => ({ ...s, spot: emptySpot(), target: { ...emptyTarget(), item: t.item, itemLabel: t.itemLabel, picks: t.picks } }));
          }}>답 비우기</button>
        )}
      </div>
      {edit && (
        <section id={`${id}edit`} className="fl-edit" aria-label={`${EDITS[edit]} 고치기`}>
          {edit === "who" && <CustomerFields t={t} set={refine} />}
          {edit === "when" && <HoursFields t={t} set={refine} />}
          {edit === "visit" && (
            <>
              <h2 className="fl-h2">{VISITOR[state.industryKey!] ?? "손님이"} 주로 어떻게 올까요?</h2>
              <ChoiceList label="오는 방법" value={t.visit ?? "any"} onChoose={(v) => refine({ visit: v === "any" ? null : v })}
                options={[...VISITS, { value: "any" as const, title: "안 정했어요", desc: "이 조건은 빼고 찾아요" }]} />
            </>
          )}
          {edit === "pay" && item?.pay && (
            <>
              <h2 className="fl-h2">{VISITOR[state.industryKey!] ?? "손님이"} 한 번에 얼마쯤 낼까요?</h2>
              <p className="fl-note">{PAY_NOTE}</p>
              <PayFields t={t} set={refine} item={item} pay={item.pay} />
            </>
          )}
          {edit === "spot" && <SpotFields />}
          <div className="fl-edit-end">
            {first && edit !== "spot" && <p className="fl-note" role="status">지금 맨 앞: <b>{first}</b></p>}
            <TextButton onClick={() => { document.getElementById(`${id}${edit}`)?.focus(); setEdit(null); }}>접기</TextButton>
          </div>
        </section>
      )}
    </>
  );
}

/** 한 줄의 빈 층 — 몇 곳인지와, 그 층들에 내 업종이 되는지. 막대는 그 말의 그림이다(목록에서 가장 많은 상권이 끝까지 찬다) */
function VacantLines({ count, asks, max, trade }: { count: SpotCount | null; asks: boolean; max: number; trade: string }) {
  const uses: UseCount | undefined = count?.uses;
  return (
    <>
      <span className="fl-match-vacant">{countText(count, asks)}</span>
      {count && uses && (
        <>
          <span className="fl-usebar" aria-hidden="true" style={{ width: `${(100 * count.all) / max}%` }}>
            {USE_ORDER.filter((s) => uses[s]).map((s) => <i key={s} className={`is-${s}`} style={{ flexGrow: uses[s] }} />)}
          </span>
          <span>{trade} 용도: {usesText(uses)}</span>
        </>
      )}
    </>
  );
}

/** 목록의 상권이 서울 어디쯤인가. 순서가 있으면 앞의 다섯과 고른 곳에 번호와 이름을 단다 */
function WhereMap({ list, ordered, picks, hotId, onSelect }: {
  list: MatchDistrict[]; ordered: boolean; picks: TargetAnswers["picks"]; hotId: string | null; onSelect: (id: string) => void;
}) {
  const ds = useDistricts();
  const at = new Map(ds.status === "ready" ? ds.data.map((d) => [d.id, d.center]) : []);
  const places = list.map((d, i) => ({ id: d.id, name: d.name, at: at.get(d.id), no: ordered ? i + 1 : null, named: ordered && i < FIRST, picked: picks.some((p) => p.id === d.id) }));
  return <MatchMap places={places.filter((p): p is MatchPlace => !!p.at)} hotId={hotId} onSelect={onSelect} />;
}

/** 고른 상권을 같은 줄로 놓는다. 고른 조건의 줄에서만 서울 순서가 앞선 칸에 밑줄을 긋는다 — 합친 점수는 없다 */
function PickTable({ m, cols, counts, failed, asks, trade }: {
  m: DistrictMatch; cols: MatchDistrict[]; counts: Map<string, SpotCount | null> | null; failed: boolean; asks: boolean; trade: string | null;
}) {
  const ds = useDistricts();
  if (cols.length < 2) return <p className="fl-note fl-wait">목록에서 두 곳 이상 고르면 여기에서 바로 비교해요. 지금 {cols.length}곳 골랐어요.</p>;
  const info = ds.status === "ready" ? compareColumns(cols.map((d) => d.id), ds.data) : [];
  const columns = cols.map((d) => info.find((c) => c.id === d.id) ?? { id: d.id, name: d.name, gu: d.gu, caveat: null });
  const vacant = (ready: (n: SpotCount) => FactRow["cells"][number]): FactRow["cells"] => cols.map((d) => {
    const n = counts?.get(d.id);
    return n ? ready(n) : failed ? { state: "error", text: "불러오지 못했어요" } : counts ? { state: "missing", text: "세지 못했어요" } : { state: "loading" };
  });
  const rows: FactRow[] = [
    ...m.conditions.map((c): FactRow => {
      const ranks = cols.map((d) => d.ranks[c.key]).filter((r) => r != null);
      const best = new Set(ranks).size > 1 ? Math.min(...ranks) : null;
      return { key: c.key, label: c.label, cells: cols.map((d) => {
        const v: number | undefined = d.values[c.key], rank: number | undefined = d.ranks[c.key];
        return v == null ? { state: "missing", text: "자료 없음" }
          : { state: "ready", text: fitText(c, v), sub: rank ? rankText(c, v, rank, m.n) : undefined, best: best != null && rank === best };
      }) };
    }),
    { key: "rent", label: "1층 평당 월세", source: "est", cells: cols.map((d) => (d.rent_1f_per_pyeong == null ? { state: "missing", text: "통계 없음" }
      : { state: "ready", text: `${d.rent_1f_per_pyeong}만원`, sub: d.rent_shared ? "가까운 상권 통계를 빌렸어요" : undefined })) },
    { key: "vacant", label: asks ? "찾는 자리와 맞는 빈 층" : "빈 층", source: "real", cells: vacant((n) => ({
      state: "ready", text: `${num(n.all)}곳`, sub: [`확정 ${num(n.confirmed)}곳`, n.part > 0 && `나눠 쓰면 ${num(n.part)}곳 더`].filter(Boolean).join(" · ") })) },
    ...(trade ? [{ key: "uses", label: `${trade} 용도`, cells: vacant((n) => (n.uses ? { state: "ready", text: usesText(n.uses) } : { state: "missing", text: "맞는 빈 층 없음" })) }] : []),
  ];
  return (
    <>
      <DistrictCompareTable columns={columns} rows={rows} caption={`고른 상권 ${cols.length}곳 나란히 비교`} />
      {rows.some((r) => r.cells.some((c) => c.best)) && <p className="fl-note">밑줄은 그 줄에서 서울 순서가 가장 앞선 곳이에요. 합쳐서 매긴 점수는 없어요.</p>}
      {columns.filter((c) => c.caveat).map((c) => <WarnLine key={c.id}>{c.name}: {c.caveat}</WarnLine>)}
    </>
  );
}

export function Matched() {
  const { ok, state, update, industry, t, item } = useFounderPath();
  const data = useFlowData();
  const { m, ...res } = useMatch(ok, t);
  const chosen = useNeed(!ok || t.types === null || t.types.length > 0, "/district-types");
  const narrow = useNarrow();
  // 직접 적은 업종 · 품목은 용도를 점검할 수 없다 — 빈 층 수만 받는다
  const field = state.industryKey === "other" ? null : state.industryKey;
  const goods = field && t.item !== "other" ? t.item : null;
  const spots = useLoad(ok ? `founder-spots:${field ?? ""}:${goods ?? ""}` : null, () => data.founderSpots(field, goods));
  const table = spots.status === "ready" ? spots.data.districts : null;
  const counts = useMemo(() => table && new Map(Object.entries(table).map(([id, d]) => [id, countSpots(state.spot, d)])), [table, state.spot]);
  const list = useMemo(() => (m ? inOrder(m, t.types) : []), [m, t.types]);
  const [limit, setLimit] = useState(FIRST);
  const [kept, setKept] = useState<string[]>([]);        // 접힌 자리에 있어도 남겨 두는 줄 — 지도에서 눌렀거나, 골랐다가 뺀 곳
  const [seen, setSeen] = useState<{ id: string } | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [received] = useState(state.link !== null);
  // 지도에서 누른 상권의 줄로 간다
  useEffect(() => {
    const row = seen && document.querySelector<HTMLElement>(`[data-district-row="${seen.id}"] [role=checkbox]`);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView?.({ block: "center" });
  }, [seen]);
  if (!ok || !chosen) return null;

  const asks = hasSpot(state.spot);
  const picks = t.picks.filter((p) => list.some((d) => d.id === p.id));
  const isPicked = (id: string) => picks.some((p) => p.id === id);
  const full = picks.length >= COMPARE_MAX;
  const shown = list.filter((d, i) => i < limit || isPicked(d.id) || kept.includes(d.id));      // 접어도 고른 곳은 보인다
  const next = limit < MORE && list.length > MORE ? MORE : list.length;
  // 따져 보던 상권이 후보에 있으면 그 상권부터 연다. 연 상권이 「보는 상권」이 되어 홈 · 지도 탭이 그리로 이어진다 — 다만 보던 상권에 고른
  // 자리 · 적은 금액이 있으면 그대로 둔다(바꾸면 그 답이 비워진다)
  const open = (track: ExploreTrack) => {
    const { id } = picks.find((p) => p.id === state.districtId) ?? picks[0];
    // 지도로 가면 흐름 화면이 바로 사라져 update 로는 저장되지 않는다
    if (!losesAnswers(state, id)) saveFlow(setDistrict(state, id));
    countStep("matched-next");
    if (picks.length > 1) countStep("matched-next-many");
    go(explorePath({ track, district: id }));
  };
  const answers = m?.conditions.length ?? 0;
  const ordered = answers > 0;
  const trade = industry?.label ?? "…";
  const label = t.itemLabel && t.item !== "other" ? t.itemLabel : null;
  const vacant = (id: string) => counts?.get(id) ?? null;
  const known = list.flatMap((d) => vacant(d.id) ?? []);
  const max = Math.max(1, ...known.map((n) => n.all));
  const some = known.filter((n) => n.all).length;
  const divided = known.filter((n) => n.all || n.part).length;
  const among = t.types ? `고른 종류의 상권 ${list.length}곳` : `서울 상권 ${list.length}곳`;
  const map = <WhereMap list={list} ordered={ordered} picks={t.picks} hotId={hot ?? seen?.id ?? null}
    onSelect={(id) => { setKept((v) => [...v, id]); setSeen({ id }); }} />;
  const message = () => shareMessage([[`맞춤 상권 · ${trade}`, label].filter(Boolean).join(", "), picks.length ? `고른 상권: ${picks.map((p) => p.name).join(", ")}` : null], state, "/matched");
  const compare = m && <PickTable m={m} cols={picks.map((p) => list.find((d) => d.id === p.id)!)} counts={counts} failed={spots.status === "error"} asks={asks} trade={field && trade} />;
  return (
    <FlowScreen wide back={t.types ? "/spot" : "/start"} caption={`맞춤 상권 · ${trade}`}
      right={<><ShareLink message={message} /><CloseButton /></>} banner={received && <ReceivedLine />}
      title="어느 상권부터 살펴볼까요?"
      sub={!m ? "고른 답과 서울 상권을 견주고 있어요." : [
        t.types && `${among}이에요.`,
        answers > 1 ? `답 ${answers}가지와 닮은 순서예요. 장사가 잘되는 순서는 아니에요.`
          : ordered ? `「${m.conditions[0].label}」 하나만 보고 놓은 순서예요. 답을 더하면 순서가 바로 바뀌어요. 장사가 잘되는 순서는 아니에요.`
            : "아직 순서를 정할 답이 없어 이름순으로 놓았어요. 아래에서 하나만 골라 보세요.",
        `${COMPARE_MAX}곳까지 골라 주세요.`].filter(Boolean).join(" ")}
      cta={<BottomCTA note={PPPP_STEPS}
        primary={{ label: picks.length ? `고른 ${picks.length}곳 살펴보기` : "상권을 골라 주세요", disabled: !picks.length, onClick: () => open("platform") }} />}
      aside={!narrow && res.status !== "error" && (
        <>
          <h2 className="fl-h2">서울에서 어디쯤인가요</h2>
          {map}
          <h2 className="fl-h2">나란히 비교</h2>
          {compare}
        </>
      )}>
      <Answers trade={trade} item={item} first={ordered ? list[0]?.name ?? null : null} />
      {res.status === "loading" && !m && <SkeletonRows n={5} label="상권을 견주는 중" />}
      {res.status === "error" && <LoadError what="맞춤 상권" error={res.error} onRetry={res.retry}
        other={{ label: "다른 상권 직접 고르기", onClick: () => go("/district-search") }} />}
      {m && (
        <>
          <ItemOrder short m={m} t={t} onChange={(itemOrder) => update((s) => ({ ...s, target: { ...s.target, itemOrder } }))} />
          {spots.status === "error" && <p className="fl-note">{asks ? "찾는 자리와 맞는 빈 층" : "빈 층"}을 세지 못했어요. <TextButton onClick={spots.retry}>다시 시도</TextButton></p>}
          {asks && counts && (
            <p className="fl-note" role="status">
              {divided ? `찾는 자리와 맞는 빈 층이 있는 상권은 ${list.length}곳 중 ${some}곳이에요.${divided > some ? ` 필요한 만큼만 나눠 쓰는 자리까지 세면 ${divided}곳이에요.` : ""}`
                : `${among}에는 찾는 자리와 맞는 빈 층이 없어요. 조건을 하나 풀어 보세요.`}
              {" "}상권의 순서에는 쓰지 않아요.
            </p>
          )}
          {narrow && <Fold summary="서울 지도에서 보기">{map}</Fold>}
          <RowList label="맞춤 상권">
            {shown.map((d) => {
              const on = isPicked(d.id);
              const rent = asks && table?.[d.id] ? rentLine(state.spot, table[d.id]) : null;
              return (
                <MatchRow key={d.id} id={d.id} title={d.name} on={on} disabled={full && !on} no={ordered ? list.indexOf(d) + 1 : null} seen={seen?.id === d.id}
                  meta={`${d.gu} · ${d.type_name}`} cells={{ conditions: m.conditions, values: d.values, ranks: d.ranks, n: m.n }}
                  action={<button type="button" className="fl-textbtn" aria-label={`${d.name} 상권 소개`} onClick={() => go(`/district/${encodeURIComponent(d.id)}`)}>소개</button>}
                  onHot={(v) => setHot(v ? d.id : null)}
                  onToggle={() => {
                    if (on) setKept((v) => [...v, d.id]);      // 접힌 자리에서 빼도 누른 줄이 사라지지 않게 — 사라지면 초점을 잃는다
                    update((s) => ({ ...s, target: { ...s.target, picks: on ? picks.filter((p) => p.id !== d.id) : [...picks, { id: d.id, name: d.name }] } }));
                  }}>
                  {counts ? <VacantLines count={vacant(d.id)} asks={asks} max={max} trade={trade} />
                    : spots.status === "loading" && <span className="fl-match-vacant">{asks ? "찾는 자리와 맞는 빈 층" : "빈 층"}을 세는 중</span>}
                  {rent && <span>{rent}</span>}
                  <span>{[label && d.item_stores != null && `${label} ${num(d.item_stores)}곳`,
                    d.rent_1f_per_pyeong != null ? `1층 평당 월세 ${d.rent_1f_per_pyeong}만원${d.rent_shared ? "*" : ""}` : "월세 통계 없음"].filter(Boolean).join(" · ")}</span>
                </MatchRow>
              );
            })}
          </RowList>
          {shown.length < list.length ? <TextButton onClick={() => setLimit(next)}>{next < list.length ? `${next}곳까지 보기` : `${list.length}곳 모두 보기`}</TextButton>
            : limit > FIRST && list.length > FIRST && <TextButton onClick={() => { setLimit(FIRST); setKept([]); setSeen(null); }}>앞의 {FIRST}곳과 고른 곳만 보기</TextButton>}
          {full && <p className="fl-note" role="status">{COMPARE_MAX}곳을 골랐어요. 다른 상권을 담으려면 하나를 빼 주세요.</p>}
          {list.some((d) => d.rent_shared) && <p className="fl-note">* 가까운 상권의 임대료 통계를 빌려 쓴 값이에요.</p>}
          <p className="fl-note">빈 층은 건축물대장 · 상가정보로 센 것이라 매물이 아닐 수 있어요. 용도는 대장과 지역 규제로 본 것이고 허가 판정이 아니에요.</p>
          {narrow && <Fold summary={`나란히 비교 · ${picks.length}곳 골랐어요`}>{compare}</Fold>}
          <div className="fl-actions">
            {picks.length > 1 && <TextButton onClick={() => go(comparePath(picks.map((p) => p.id)))}>고른 상권 나란히 비교하기</TextButton>}
            {picks.length > 0 && <TextButton onClick={() => open("page")}>빈 자리(Page)부터 보기</TextButton>}
            {picks.length > 0 && <TextButton onClick={() => open("proposal")}>입점 희망서(Proposal)부터 쓰기</TextButton>}
            {!t.types && <TextButton onClick={() => go("/district-types")}>상권 종류로 좁혀 보기</TextButton>}
            <TextButton onClick={() => go("/district-search")}>다른 상권 직접 고르기</TextButton>
          </div>
          <Basis m={m} ordered={ordered} />
        </>
      )}
    </FlowScreen>
  );
}
