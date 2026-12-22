import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  BRIEF_ETC_MAX, BRIEF_FREE_NO, BRIEF_FREE_YES, BRIEF_LATE, BRIEF_NOISE, BRIEF_NOTES, BRIEF_OWN, BRIEF_PARTY, BRIEF_PATH, BRIEF_RESTORE,
  BRIEF_TERMS, BRIEF_UTIL, BRIEF_VAT, BRIEF_WORK, briefMissing, emptyBrief, makeBriefPdf, saveBriefPdf,
  type BriefPdf, type BriefValues,
} from "@/lib/briefPdf";
import type { PlanSummary } from "@/lib/planSummary";
import { PLAN_ON_SCREEN } from "@/lib/screenFlags";
import "./BriefForm.css";

/**
 * Proposal 「입점 희망서 작성」(2026-11-29 · 사용자 「방금 만든 html 파일대로 PlaceOS 홈페이지에 배포」).
 *
 * 양식은 사용자가 한/글에서 다듬은 최소 양식(①~⑥)이다. 「입점 희망서 작성」을 누르면 **PlaceOS 에 창업자가 입력한 값**(흐름 답변 ·
 * Plan 메뉴 설정 · 계정)과 **고른 자리의 사실**(Page · 건물주가 올린 매물)로 **빈칸만** 채우고, 칸마다 출처를 붙인다.
 * 채운 값은 고칠 수 있고(고치면 「직접 고침」), 「채운 값 되돌리기」는 고치지 않은 칸만 지운다.
 *
 * ⛔ PlaceOS 가 계산하거나 추정한 값(하루 필요 판매량 · 업종 평균 등)은 **칸에 넣지 않고** 참고로만 보인다 — 조건은 창업자가 정하고
 *    PlaceOS 는 대신 쓰거나 권하지 않는다(L16 · CLAUDE.md 직거래 연결 규칙). 매물에 건물주가 적은 보증금 · 월세도 내 희망 금액 칸에 넣지 않는다.
 * ⛔ 「입점 희망서 PDF 파일 작성」은 이 브라우저에서 PDF 를 만들고 미리 본 뒤 컴퓨터에 저장한다 — PlaceOS 가 건물주에게 대신 보내지 않는다.
 *    PDF 에는 건물주가 볼 칸만 들어간다(출처 표시 · 나만 보는 칸 · 참고 값은 빠진다). 서버로 보내는 것은 없다.
 */

export type BriefSourceKey = "flow" | "page" | "owner" | "plan" | "account";
const BRIEF_SOURCE_LABEL: Record<BriefSourceKey, string> = {
  flow: "흐름 답변", page: "Page · 고른 자리", owner: "Page · 건물주가 적은 값", plan: PLAN_ON_SCREEN ? "Plan · 메뉴 설정" : "저장된 메뉴 설정", account: "계정",
};
/** 자동 기입 후보 — 칸 → 값 · 출처(글 칸만). ProposalConsole 이 PlaceOS 에 입력된 정보로 만든다 */
export type BriefFill = Partial<Record<keyof BriefValues, { value: string; src: BriefSourceKey }>>;

export interface BriefListingFacts {
  deposit: number; rent: number; maintenance: number;
  exhaustOk: boolean | null; waterOk: boolean | null; powerKw: number | null;
}

export interface BriefContext {
  fill: BriefFill;
  /** 계정 이메일 — 「계정 이메일 넣기」를 켤 때만 연락처에 넣는다 */
  accountEmail: string | null;
  /** 고른 자리가 건물주 확인 매물이면 건물주가 적은 조건 · 설비(참고) */
  listing: BriefListingFacts | null;
  /** Plan 메뉴 설정 요약 — 나만 보는 칸 · 참고 값 */
  plan: PlanSummary | null;
}

type PrivateKey = "unitPrice" | "costRate" | "fixed" | "days";
const PRIVATE_LABEL: Record<PrivateKey, [string, string]> = {
  unitPrice: ["객단가", "원"], costRate: ["변동비율(원가율)", "%"], fixed: ["기타 월 고정비", "만 원"], days: ["월 영업일", "일"],
};
const privateFrom = (plan: PlanSummary | null): Record<PrivateKey, string> => ({
  unitPrice: plan?.avgPrice != null ? String(Math.round(plan.avgPrice)) : "",
  costRate: plan?.costRate != null ? String(Math.round(plan.costRate * 1000) / 10) : "",
  fixed: plan?.fixedMonthly != null ? String(Math.round(plan.fixedMonthly)) : "",
  days: plan?.openDays != null ? String(plan.openDays) : "",
});

/** 글 칸(문자열 값)만 — 입력란이 쓰는 칸 */
type TextKey = { [K in keyof BriefValues]: BriefValues[K] extends string ? K : never }[keyof BriefValues];

const n0 = (n: number) => Math.round(n).toLocaleString("ko-KR");
const isBlank = (v: unknown) => (Array.isArray(v) ? v.length === 0 : typeof v === "string" ? !v.trim() : !v);

/** 한 페이지씩 보일 때(2026-11-30 · 지도 없는 단계 화면) 지금 단계가 보이는 부분 — 안 주면 양식 한 장 전체(종전) */
export type BriefPart = "place" | "shop" | "price" | "term" | "run" | "work" | "party" | "etc" | "review" | "preview";

/** 필수 칸 → 그 칸을 묻는 단계(「이대로 만들까요?」에서 빈 칸을 눌러 돌아간다) */
const REQUIRED_PART: Partial<Record<keyof BriefValues, BriefPart>> = {
  building: "place", floor: "place", industry: "shop", deposit: "price", rent: "price", term: "term", year: "term", month: "term", party: "party", path: "party",
};
const REQUIRED_LABEL: Partial<Record<keyof BriefValues, string>> = {
  building: "건물·주소", floor: "층", industry: "업종", deposit: "보증금", rent: "월세", term: "계약 기간", year: "입주 희망 연", month: "입주 희망 월", party: "계약 주체", path: "계약 방법",
};

export default function BriefForm({ context, onSaved, part, onValues, onPdfMade, onGoPart }: {
  context: BriefContext; onSaved?: (name: string) => void;
  part?: BriefPart;
  /** 칸 값이 바뀔 때마다 부모에게(단계의 「다음」 가능 여부를 부모가 가른다) */
  onValues?: (v: BriefValues) => void;
  /** PDF 를 만든 직후(미리보기 단계로 넘긴다) */
  onPdfMade?: () => void;
  /** 「이대로 만들까요?」의 빈 칸 → 그 칸을 묻는 단계로 */
  onGoPart?: (part: BriefPart) => void;
}) {
  const uid = useId();
  const at = (...parts: BriefPart[]) => part === undefined || parts.includes(part);
  const [v, setV] = useState<BriefValues>(emptyBrief);
  /** 자동으로 채운 칸 → 출처 · 넣은 값(고치지 않았으면 되돌릴 수 있다) */
  const [filled, setFilled] = useState<Partial<Record<keyof BriefValues, { src: BriefSourceKey; value: string }>>>({});
  const [edited, setEdited] = useState<Set<keyof BriefValues>>(() => new Set());
  const [priv, setPriv] = useState<Record<PrivateKey, string>>({ unitPrice: "", costRate: "", fixed: "", days: "" });
  const [privFilled, setPrivFilled] = useState<Set<PrivateKey>>(() => new Set());
  const [useAccount, setUseAccount] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [marked, setMarked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pdf, setPdf] = useState<(BriefPdf & { url: string; pageUrls: string[] }) | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const makeBtn = useRef<HTMLButtonElement>(null);
  const missing = briefMissing(v);
  useEffect(() => { onValues?.(v); }, [onValues, v]);

  // 미리보기를 닫거나 새로 만들면 그림 주소를 놓는다(메모리)
  useEffect(() => () => { if (pdf) { URL.revokeObjectURL(pdf.url); pdf.pageUrls.forEach((u) => URL.revokeObjectURL(u)); } }, [pdf]);

  const set = <K extends keyof BriefValues>(k: K, value: BriefValues[K]) => {
    setV((cur) => ({ ...cur, [k]: value }));
    const f = filled[k];
    if (f && String(value) !== f.value) {
      setFilled((cur) => { const next = { ...cur }; delete next[k]; return next; });
      setEdited((cur) => new Set(cur).add(k));
    }
  };
  const toggleIn = (k: "noise" | "util" | "work", label: string) =>
    set(k, v[k].includes(label) ? v[k].filter((x) => x !== label) : [...v[k], label]);

  function autofill() {
    const next = { ...v };
    const newly: typeof filled = {};
    let skipped = 0;
    for (const [key, f] of Object.entries(context.fill) as [keyof BriefValues, { value: string; src: BriefSourceKey }][]) {
      if (!f || !f.value.trim()) continue;
      if (!isBlank(next[key])) { skipped += 1; continue; }
      (next as unknown as Record<string, unknown>)[key] = f.value;
      newly[key] = { src: f.src, value: f.value };
    }
    const fromPlan = privateFrom(context.plan);
    const nextPriv = { ...priv };
    const privNew = new Set(privFilled);
    (Object.keys(fromPlan) as PrivateKey[]).forEach((k) => { if (!nextPriv[k].trim() && fromPlan[k]) { nextPriv[k] = fromPlan[k]; privNew.add(k); } });
    setV(next);
    setFilled((cur) => ({ ...cur, ...newly }));
    setPriv(nextPriv);
    setPrivFilled(privNew);
    setMarked(true);
    const bySrc = new Map<BriefSourceKey, number>();
    Object.values(newly).forEach((f) => f && bySrc.set(f.src, (bySrc.get(f.src) ?? 0) + 1));
    const n = Object.keys(newly).length;
    const parts = [...bySrc].map(([s, c]) => `${BRIEF_SOURCE_LABEL[s]} ${c}`).join(" · ");
    setSummary(n
      ? `${n}칸을 PlaceOS 에 입력한 정보로 채웠어요(${parts})${skipped ? ` · 이미 적은 ${skipped}칸은 그대로 뒀어요` : ""}. 나머지는 직접 골라 주세요.`
      : skipped ? `채울 수 있는 칸은 이미 적혀 있어요(${skipped}칸 그대로). 나머지는 직접 골라 주세요.`
        : `아직 PlaceOS 에 입력한 정보가 없어요 — 흐름 · Page${PLAN_ON_SCREEN ? " · Plan" : ""} 에서 고르거나 적은 값이 있으면 여기에 채워져요. 지금은 직접 적어 주세요.`);
  }

  function undoFill() {
    const next = { ...v };
    (Object.entries(filled) as [keyof BriefValues, { value: string }][]).forEach(([k, f]) => {
      if (String(next[k]) === f.value) (next as unknown as Record<string, unknown>)[k] = "";
    });
    if (useAccount && next.contact === context.accountEmail) next.contact = "";
    const fromPlan = privateFrom(context.plan);
    const nextPriv = { ...priv };
    privFilled.forEach((k) => { if (nextPriv[k] === fromPlan[k]) nextPriv[k] = ""; });
    setV(next); setFilled({}); setPriv(nextPriv); setPrivFilled(new Set()); setUseAccount(false); setSummary(null); setMarked(false);
  }

  function toggleAccount(on: boolean) {
    setUseAccount(on);
    if (!context.accountEmail) return;
    if (on && !v.contact.trim()) {
      setV((cur) => ({ ...cur, contact: context.accountEmail! }));
      setFilled((cur) => ({ ...cur, contact: { src: "account", value: context.accountEmail! } }));
    } else if (!on && filled.contact?.src === "account" && v.contact === filled.contact.value) {
      setV((cur) => ({ ...cur, contact: "" }));
      setFilled((cur) => { const next = { ...cur }; delete next.contact; return next; });
    }
  }

  async function createPdf() {
    setBusy(true); setStatus(null);
    try {
      const made = await makeBriefPdf(v);
      setPdf({ ...made, url: URL.createObjectURL(made.blob), pageUrls: made.pages.map((p) => URL.createObjectURL(p)) });
      onPdfMade?.();
    } catch (err) {
      setStatus(`PDF 를 만들지 못했어요 — ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!pdf) return;
    const how = await saveBriefPdf(pdf);
    if (how === "cancelled") return;
    setStatus(how === "picked" ? `컴퓨터에 저장했어요 — ${pdf.name}` : `내려받기 폴더에 저장했어요 — ${pdf.name}`);
    onSaved?.(pdf.name);
  }

  /** 칸 이름표 · 출처 칩 */
  const chips = (...keys: (keyof BriefValues)[]): ReactNode => {
    const srcs = [...new Set(keys.map((k) => filled[k]?.src).filter(Boolean) as BriefSourceKey[])];
    const fixed = keys.some((k) => edited.has(k) && !filled[k]);
    if (!srcs.length && !fixed) return null;
    return <span className="bf-src">{srcs.map((s) => <span key={s} className={`bf-chip is-${s}`}>{BRIEF_SOURCE_LABEL[s]}</span>)}
      {fixed && <span className="bf-chip is-self">직접 고침</span>}</span>;
  };
  const cls = (k: keyof BriefValues) => (filled[k] ? "is-filled" : "");
  const row = (label: string, keys: (keyof BriefValues)[], body: ReactNode, opt: { req?: boolean; refNote?: ReactNode } = {}) => {
    const miss = marked && opt.req && keys.some((k) => missing.includes(k));
    return <div className={"bf-row" + (miss ? " is-missing" : "")}>
      <div className="bf-lab">{opt.req && <span className="bf-req" title="PDF 로 만들려면 필요" aria-hidden="true" />}{label}</div>
      <div className="bf-val">{body}{opt.refNote && <p className="bf-ref">{opt.refNote}</p>}{chips(...keys)}</div>
    </div>;
  };
  const text = (k: TextKey, label: string, opt: { w?: "xs" | "s" | "m" | "l"; ph?: string; num?: boolean } = {}) =>
    <input type="text" inputMode={opt.num ? "numeric" : undefined} className={`bf-in w-${opt.w ?? "m"} ${cls(k)}`} aria-label={label}
      placeholder={opt.ph} value={v[k]} onChange={(e) => set(k, e.target.value)} />;
  const radio = (k: "vat" | "term" | "free" | "own" | "restore" | "party" | "path", label: string, value: string) =>
    <label className={"bf-opt" + (v[k] === value ? ` is-on ${cls(k)}` : "")}>
      <input type="radio" name={`${uid}-${k}`} checked={v[k] === value} onChange={() => set(k, value)} />{label}</label>;
  const check = (k: "noise" | "util" | "work", value: string) =>
    <label className={"bf-opt" + (v[k].includes(value) ? " is-on" : "")}>
      <input type="checkbox" checked={v[k].includes(value)} onChange={() => toggleIn(k, value)} />{value}</label>;
  const L = context.listing;
  const P = context.plan;

  return <div className={"bf" + (part ? " is-step" : "")}>
    {at("place") && <div className="bf-cta">
      <div className="bf-cta-row">
        <button type="button" className="bf-btn is-strong" onClick={autofill}>
          {summary ? "빈칸 다시 채우기" : "입점 희망서 작성 — PlaceOS 에 입력한 정보로 채우기"}</button>
        {summary && <button type="button" className="bf-btn is-ghost" onClick={undoFill}>채운 값 되돌리기</button>}
      </div>
      {/* Plan 을 화면에서 숨긴 동안(lib/screenFlags)은 저장된 메뉴 설정이 있을 때만 그 출처를 범례에 단다 — 새로 만들 곳이 화면에 없다 */}
      <p className="bf-legend">출처: {(["flow", "page", ...(PLAN_ON_SCREEN || P ? ["plan"] : []), "account"] as BriefSourceKey[]).map((s) =>
        <span key={s} className={`bf-chip is-${s}`}>{BRIEF_SOURCE_LABEL[s]}</span>)}<span className="bf-chip is-self">직접</span>
        <span> · 빈칸만 채우고, 이미 적은 칸은 건드리지 않아요</span></p>
      {summary && <p className="bf-summary" role="status">✓ {summary}</p>}
    </div>}

    {at("place") && <section className="bf-sec" aria-label="① 계약하고 싶은 자리">
      <header>① 계약하고 싶은 자리 <span>건물주가 어느 공실인지 바로 알 수 있게 적어요</span></header>
      {at("place") && row("건물·주소", ["building"], text("building", "건물·주소", { w: "l", ph: "건물 이름 · 주소" }), { req: true })}
      {at("place") && row("층·호실·면적", ["floor", "unit", "area"], <div className="bf-line">
        {text("floor", "층", { w: "xs", ph: "층" })}층 {text("unit", "호실", { w: "xs", ph: "호" })}호 · 전용 {text("area", "전용 면적", { w: "xs", ph: "㎡", num: true })}㎡</div>, { req: true })}
    </section>}

    {at("price", "term") && <section className="bf-sec" aria-label="② 희망 임대 조건">
      <header>② 희망 임대 조건 <span>창업자가 바라는 조건이에요 — 최종 조건은 건물주와 함께 정해요</span></header>
      {at("price") && row("보증금·월세", ["deposit", "rent"], <div className="bf-line">
        보증금 {text("deposit", "보증금(만 원)", { w: "s", ph: "만 원", num: true })}만 원 · 월세 {text("rent", "월세(만 원)", { w: "s", ph: "만 원", num: true })}만 원</div>,
      { req: true, refNote: L ? <>이 매물(건물주가 적은 값): 보증금 <b>{n0(L.deposit)}만</b> · 월세 <b>{n0(L.rent)}만</b> — 내 희망 금액 칸에 저절로 넣지 않아요</> : undefined })}
      {at("price") && row("관리비·부가세", ["maint", "vat"], <div className="bf-line">
        관리비 {text("maint", "관리비(만 원)", { w: "s", ph: "만 원", num: true })}만 원 · 부가세(월세) {BRIEF_VAT.map((x) => <span key={x}>{radio("vat", x, x)}</span>)}</div>)}
      {at("term") && row("계약 기간", ["term"], <div className="bf-line">{BRIEF_TERMS.map((x) => <span key={x}>{radio("term", x, x)}</span>)}</div>, { req: true })}
      {at("term") && row("입주 희망일", ["year", "month", "day"], <div className="bf-line">
        {text("year", "입주 희망 연도", { w: "s", ph: "년", num: true })}년 {text("month", "입주 희망 월", { w: "xs", ph: "월", num: true })}월 {text("day", "입주 희망 일", { w: "xs", ph: "일", num: true })}일부터
        · 영업 시작 희망 {text("bizMonth", "영업 시작 희망 월", { w: "xs", ph: "월", num: true })}월 {text("bizDay", "영업 시작 희망 일", { w: "xs", ph: "일", num: true })}일</div>, { req: true })}
      {at("term") && row("무상 임대", ["free", "freeMonths"], <div className="bf-line">
        {radio("free", BRIEF_FREE_YES, BRIEF_FREE_YES)}{text("freeMonths", "무상 임대 개월", { w: "xs", ph: "개월", num: true })}개월 협의를 원해요 {radio("free", BRIEF_FREE_NO, BRIEF_FREE_NO)}</div>)}
    </section>}

    {at("shop", "run") && <section className="bf-sec" aria-label="③ 들어올 가게">
      <header>③ 들어올 가게 <span>건물 용도와 이웃 입점사에 맞는지 보는 정보예요</span></header>
      {at("shop") && row("업종", ["industry", "sells"], <div className="bf-line">
        {text("industry", "업종", { w: "m", ph: "업종" })} 주로 파는 것 {text("sells", "주로 파는 것", { w: "l", ph: "대표 메뉴 · 상품" })}</div>, { req: true })}
      {at("shop") && row("운영 형태", ["own", "brand"], <div className="bf-line">
        {BRIEF_OWN.map((x) => <span key={x}>{radio("own", x, x)}</span>)} 브랜드 {text("brand", "브랜드", { w: "m", ph: "가맹점이면" })}</div>)}
      {at("run") && row("영업 시간", ["open", "close", "off"], <div className="bf-line">
        {text("open", "영업 시작 시", { w: "xs", ph: "시", num: true })}시 ~ {text("close", "영업 끝 시", { w: "xs", ph: "시", num: true })}시 · 쉬는 날 {text("off", "쉬는 날", { w: "s", ph: "예: 월요일" })}
        <label className={"bf-opt" + (v.late ? " is-on" : "")}><input type="checkbox" checked={v.late} onChange={(e) => set("late", e.target.checked)} />{BRIEF_LATE}</label></div>,
      { refNote: P && (P.hoursPerDay != null || P.openDays != null) ? <>{PLAN_ON_SCREEN ? "Plan 에 적은 값" : "저장된 메뉴 설정"}: {P.hoursPerDay != null && <>하루 <b>{P.hoursPerDay}시간</b></>}{P.hoursPerDay != null && P.openDays != null && " · "}{P.openDays != null && <>월 <b>{P.openDays}일</b></>}{!context.fill.open && " — 몇 시부터인지는 적은 적이 없어 비워 둬요"}</> : undefined })}
      {at("run") && row("냄새·소음", ["noise"], <div className="bf-line">{BRIEF_NOISE.map((x) => <span key={x}>{check("noise", x)}</span>)}</div>)}
      {at("run") && row("신고·허가", ["permit"], text("permit", "필요한 신고·허가", { w: "l", ph: "예: 휴게음식점 영업신고 · 학원 등록" }))}
    </section>}

    {at("work") && <section className="bf-sec" aria-label="④ 설비·공사">
      <header>④ 설비·공사 <span>건물에 손대는 범위예요 — 필요한 것만 표시해요</span>
        {!part && <span className="bf-hright">공사 약 {text("weeks", "공사 기간(주)", { w: "xs", ph: "주", num: true })} 주</span>}</header>
      {at("work") && row("필요 설비", ["util"], <div className="bf-line">{BRIEF_UTIL.map((x) => <span key={x}>{check("util", x)}</span>)}</div>,
        { refNote: L || P?.equipment.length ? <>{L && <>이 자리 설비(건물주가 적은 것): <b>{[L.exhaustOk == null ? "배기 모름" : L.exhaustOk ? "배기 가능" : "배기 불가",
          L.waterOk == null ? "급수 모름" : L.waterOk ? "급수 있음" : "급수 없음", L.powerKw != null ? `전력 ${L.powerKw}kW` : "전력 모름"].join(" · ")}</b></>}
          {L && P?.equipment.length ? " · " : ""}{P?.equipment.length ? <>내 장비({PLAN_ON_SCREEN ? "Plan" : "저장된 메뉴 설정"}): {P.equipment.join(" · ")}</> : null} — 무엇이 필요한지는 직접 골라요</> : undefined })}
      {at("work") && row("공사·간판", ["work"], <div className="bf-line">{BRIEF_WORK.map((x) => <span key={x}>{check("work", x)}</span>)}</div>)}
      {part && row("공사 기간", ["weeks"], <div className="bf-line">약 {text("weeks", "공사 기간(주)", { w: "xs", ph: "주", num: true })} 주</div>)}
      {at("work") && row("원상복구", ["restore"], <div className="bf-line">{BRIEF_RESTORE.map((x) => <span key={x}>{radio("restore", x, x)}</span>)}</div>)}
    </section>}

    {at("party") && <section className="bf-sec" aria-label="⑤ 계약하는 사람">
      <header>⑤ 계약하는 사람 <span>연락과 계약서 작성에 필요한 최소한의 정보예요</span></header>
      {at("party") && row("계약 주체", ["party", "company"], <div className="bf-line">
        {BRIEF_PARTY.map((x) => <span key={x}>{radio("party", x, x)}</span>)} 상호 {text("company", "상호", { w: "s", ph: "있으면" })}</div>, { req: true })}
      {at("party") && row("이름·연락처", ["name", "contact"], <>
        {context.accountEmail && <div className="bf-line"><label className={"bf-opt" + (useAccount ? " is-on" : "")}>
          <input type="checkbox" checked={useAccount} onChange={(e) => toggleAccount(e.target.checked)} />계정 이메일 넣기</label></div>}
        <div className="bf-line">{text("name", "이름", { w: "m", ph: "이름" })} {text("contact", "연락처", { w: "l", ph: "전화 · 이메일 중 하나" })}</div></>,
      { refNote: "적지 않으면 PDF 에 손으로 쓸 빈칸으로 남아요. 이 칸은 PDF 를 건네는 건물주에게만 보여요." })}
      {at("party") && row("계약 방법", ["path"], <div className="bf-line">{BRIEF_PATH.map((x) => <span key={x}>{radio("path", x, x)}</span>)}</div>, { req: true })}
    </section>}

    {at("etc") && <section className="bf-sec" aria-label="⑥ 기타 사항">
      <header>⑥ 기타 사항</header>
      <div className="bf-etc">
        <textarea rows={3} maxLength={BRIEF_ETC_MAX} aria-label="기타 사항" value={v.etc} onChange={(e) => set("etc", e.target.value)}
          placeholder="건물주에게 더 전하고 싶은 것 — 예: 공사 전에 현장을 같이 보고 싶어요 · 간판 위치는 협의하고 싶어요" />
        <p className="bf-count">{v.etc.length} / {BRIEF_ETC_MAX}자</p>
      </div>
    </section>}

    {part === "review" && <ReviewList v={v} missing={missing} onGo={onGoPart} />}

    {at("review") && <section className="bf-box is-private" aria-label="나만 보는 칸">
      <h4>나만 보는 칸 — PDF 에 넣지 않아요</h4>
      <p>이 자리 조건으로 하루 몇 개를 팔아야 본전인지 따져 보는 재료예요{PLAN_ON_SCREEN ? "(Plan 메뉴 설정에서 가져와요)" : "(저장된 메뉴 설정이 있으면 가져오고, 없으면 직접 적어요)"}.</p>
      <div className="bf-grid2">{(Object.keys(PRIVATE_LABEL) as PrivateKey[]).map((k) => <label key={k}>
        <span>{PRIVATE_LABEL[k][0]}</span>
        <span className="bf-line"><input type="text" inputMode="numeric" className={`bf-in w-s${privFilled.has(k) ? " is-filled" : ""}`} aria-label={PRIVATE_LABEL[k][0]}
          value={priv[k]} onChange={(e) => { const x = e.target.value; setPriv((cur) => ({ ...cur, [k]: x })); setPrivFilled((cur) => { const n = new Set(cur); n.delete(k); return n; }); }} />{PRIVATE_LABEL[k][1]}</span>
        {privFilled.has(k) && <span className="bf-src"><span className="bf-chip is-plan">{BRIEF_SOURCE_LABEL.plan}</span></span>}
      </label>)}</div>
    </section>}

    {at("review") && <section className="bf-box is-l16" aria-label="자동으로 넣지 않는 값">
      <h4>자동으로 넣지 않는 값 — 참고만</h4>
      {P && (P.requiredDaily != null || P.industryFoodRate != null) ? <ul>
        {P.requiredDaily != null && <li><span>하루 필요 판매량({PLAN_ON_SCREEN ? `Plan · ${P.place ?? "Plan 에서 계산한 자리"}` : `저장된 계산 · ${P.place ?? "계산한 자리"}`} 조건)</span><b>{n0(P.requiredDaily)}개</b></li>}
        {P.industryFoodRate != null && <li><span>업종 평균 식재료비 비율(농식품부 2025)</span><b>{P.industryFoodRate}%</b></li>}
      </ul> : PLAN_ON_SCREEN ? <p>Plan 에서 메뉴 · 고정비를 적으면 하루 필요 판매량 같은 계산 값이 여기에 참고로 보여요.</p> : null}
      <p>PlaceOS 가 계산하거나 추정한 값이라 희망서 칸에 넣지 않아요. 조건은 창업자가 정하고, PlaceOS 는 대신 쓰거나 권하지 않아요.</p>
    </section>}

    {at("review") && <ul className="bf-notes" aria-label="확인해 주세요">{BRIEF_NOTES.map((t) => <li key={t}>{t}</li>)}</ul>}

    {at("review") && <div className="bf-actions">
      <span className={"bf-left" + (missing.length ? "" : " is-done")} role="status">{missing.length
        ? <>PDF 로 만들려면 필수 <b>{missing.length}칸</b>이 더 필요해요</>
        : <><b>필수 칸을 다 채웠어요</b> — PDF 로 만들어 미리 보세요</>}</span>
      <button ref={makeBtn} type="button" className="bf-btn is-strong" disabled={missing.length > 0 || busy} onClick={createPdf}>
        {busy ? "PDF 만드는 중…" : "입점 희망서 PDF 파일 작성"}</button>
    </div>}
    {part === "preview" && <InlinePreview pdf={pdf} status={status} onSave={save} onBack={() => onGoPart?.("review")} />}
    {status && part !== "preview" && <p className="bf-status" role="status">{status}</p>}

    {pdf && !part && <PdfPreview pdf={pdf} note={status} returnFocus={makeBtn} onClose={() => setPdf(null)} onSave={save} />}
  </div>;
}

/** 「이대로 만들까요?」 — 필수 칸 요약. 빈 칸은 눌러서 그 칸을 묻는 단계로 돌아간다 */
function ReviewList({ v, missing, onGo }: { v: BriefValues; missing: (keyof BriefValues)[]; onGo?: (part: BriefPart) => void }) {
  const keys = Object.keys(REQUIRED_LABEL) as (keyof BriefValues)[];
  const show = (k: keyof BriefValues) => { const x = v[k]; return Array.isArray(x) ? x.join(" · ") : String(x ?? "").trim(); };
  return <ul className="bf-review" aria-label="필수 칸 요약">{keys.map((k) => {
    const empty = missing.includes(k);
    return <li key={k} className={empty ? "is-missing" : ""}>
      <span>{REQUIRED_LABEL[k]}</span>
      {empty
        ? <button type="button" onClick={() => onGo?.(REQUIRED_PART[k]!)}>비어 있어요 · 적으러 가기</button>
        : <b>{show(k)}</b>}
    </li>;
  })}</ul>;
}

/** PDF 쪽 미리보기 — 단계 화면에서는 대화상자 대신 한 페이지로 보인다(2026-11-30) */
function InlinePreview({ pdf, status, onSave, onBack }: { pdf: (BriefPdf & { url: string; pageUrls: string[] }) | null; status: string | null; onSave: () => void; onBack: () => void }) {
  if (!pdf) return <p className="bf-status" role="status">아직 PDF 를 만들지 않았어요. <button type="button" className="bf-btn is-ghost" onClick={onBack}>← 이대로 만들까요?로</button></p>;
  const kb = Math.max(1, Math.round(pdf.blob.size / 1024));
  return <div className="bf-inline-preview">
    <p className="bf-status">{pdf.name} · {pdf.pages.length}쪽 · {kb.toLocaleString("ko-KR")} KB</p>
    <div className="bf-pages" aria-label="PDF 쪽 미리보기">{pdf.pageUrls.map((u, i) => <img key={u} src={u} alt={`입점 희망서 ${i + 1}쪽`} />)}</div>
    <p className="bf-dlg-note">건물주에게 보이는 내용만 들어가요 — 출처 표시 · 나만 보는 칸 · 참고 값은 빠져요.</p>
    <div className="bf-actions">
      <button type="button" className="bf-btn" onClick={() => window.open(pdf.url, "_blank", "noopener")}>새 탭에서 PDF 열기</button>
      <button type="button" className="bf-btn is-strong" onClick={onSave}>컴퓨터에 저장 (PDF)</button>
    </div>
    {status && <p className="bf-dlg-note" role="status">{status}</p>}
  </div>;
}

/** PDF 미리보기 — Plan 「건물주 공유」(components/posting/PlanShare)도 문구만 바꿔 같은 틀을 쓴다 */
export function PdfPreview({ pdf, note, returnFocus, onClose, onSave, title = "입점 희망서 PDF 미리보기", altPrefix = "입점 희망서",
  foot = "건물주에게 보이는 내용만 들어가요 — 출처 표시 · 나만 보는 칸 · 참고 값은 빠져요." }: {
  pdf: BriefPdf & { url: string; pageUrls: string[] }; note: string | null;
  title?: string; altPrefix?: string; foot?: string;
  /** 닫으면 초점을 돌려줄 곳 — 만드는 동안 버튼이 잠겨(disabled) 열릴 때의 activeElement 는 믿을 수 없다 */
  returnFocus?: RefObject<HTMLElement | null>;
  onClose: () => void; onSave: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  // 네이티브 <dialog> + showModal(CandidateCompare · AccountDialog 와 같다) — 초점이 안에 갇히고 Esc 는 cancel 로 온다.
  // ⚠ div 로 그렸을 때는 Esc 하나에 미리보기와 뒤의 Proposal 패널이 같이 닫혔다 — 지도 탐색 패널(TrackMapFrame)은
  //   `dialog[open]` 이 있을 때만 Esc 를 양보한다(2026-11-29 실화면). 닫으면 「PDF 파일 작성」 버튼으로 초점을 돌려준다.
  useEffect(() => {
    const node = dialog.current;
    const back = returnFocus?.current ?? null;   // BriefForm 의 같은 버튼 노드 — 열릴 때 잡아 둔다
    if (node && !node.open) {
      if (typeof node.showModal === "function") node.showModal();
      else node.setAttribute("open", "");
    }
    close.current?.focus();
    return () => {
      if (node?.open && typeof node.close === "function") node.close();
      back?.focus?.();
    };
  }, [returnFocus]);
  const kb = Math.max(1, Math.round(pdf.blob.size / 1024));
  return <dialog ref={dialog} className="bf-dlg" aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose(); }}>
    <div className="bf-dlg-head">
      <div><h3 id={titleId}>{title}</h3>
        <p>{pdf.name} · {pdf.pages.length}쪽 · {kb.toLocaleString("ko-KR")} KB</p></div>
      <button ref={close} type="button" className="bf-btn is-ghost" onClick={onClose}>닫기 · 고치기</button>
    </div>
    <div className="bf-pages" aria-label="PDF 쪽 미리보기">{pdf.pageUrls.map((u, i) => <img key={u} src={u} alt={`${altPrefix} ${i + 1}쪽`} />)}</div>
    <div className="bf-dlg-foot">
      <span>{foot}</span>
      <button type="button" className="bf-btn" onClick={() => window.open(pdf.url, "_blank", "noopener")}>새 탭에서 PDF 열기</button>
      <button type="button" className="bf-btn is-strong" onClick={onSave}>컴퓨터에 저장 (PDF)</button>
    </div>
    {note && <p className="bf-dlg-note" role="status">{note}</p>}
  </dialog>;
}
