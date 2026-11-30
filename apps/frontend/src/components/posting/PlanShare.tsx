import { useEffect, useRef, useState, type ReactNode } from "react";
import { PdfPreview } from "@/components/proposal/BriefForm";
import { makeFormPdf, saveBriefPdf, type BriefPdf } from "@/lib/briefPdf";
import {
  NOTICE_ETC_MAX, NOTICE_MOVES_MAX, NOTICE_NOTES, NOTICE_RESTORE, NOTICE_SUBTITLE, NOTICE_TITLE, NOTICE_UTIL, NOTICE_WORK,
  emptyNotice, noticeHasContent, noticePdfModel, noticePdfName, type InteriorPlanState, type NoticeValues,
} from "@/lib/planNotice";
import { usePlanSummary } from "@/hooks/usePlanSummary";
import PlanUpload from "@/components/posting/PlanUpload";
import { noticeDocPayload } from "@/lib/docPayload";
import "@/components/proposal/BriefForm.css";

/**
 * Plan 「건물주 공유」(2026-11-29 사용자 지시) — 계약한 자리에 하려는 **인테리어 · 시설 이동 · 공사**를 건물주가 미리 알도록
 * 건네는 사전 안내서. 상권 맞춤 인테리어 · 메뉴 설정에서 정한 것을 가져와 PDF 로 만들고, 건물주에게는 창업자가 직접 건넨다(PlaceOS 는 대신 보내지 않는다).
 * 양식 틀 · PDF 길은 Proposal 입점 희망서와 같다(lib/briefPdf · components/proposal/BriefForm 의 미리보기).
 * 건물주가 볼 칸만 넣는다 — 초기 투자 · 월 순익 · 회수기간 · 객단가 · 원가율 · 고정비는 나만 보는 값이라 들어가지 않는다.
 */
export default function PlanShare({ place, floor, interior, onGo, part }: {
  /** 한 페이지씩 보일 때(2026-11-30) 지금 단계가 보이는 부분 — 「facility」 = 건물 안에서 옮기거나 바꾸는 것 · 일정 · 원상복구 / 「notice」 = 안내서 요약 · PDF. 안 주면 한 장 전체(종전) */
  part?: "facility" | "notice";
  /** 고른 자리의 건물 이름 · 층(모르면 빈 문자열 — 지어내 채우지 않는다) */
  place: string; floor: string;
  interior: InteriorPlanState;
  /** 다른 쪽으로(「상권 맞춤 인테리어」 · 「메뉴 설정」) — 거기서 정한 값을 고친다 */
  onGo?: (pageId: "interior" | "menu") => void;
}) {
  const at = (p: "facility" | "notice") => part === undefined || part === p;
  const [over, setOver] = useState<Partial<NoticeValues>>({});
  const v: NoticeValues = { ...emptyNotice(), building: place, floor, ...over };
  const set = <K extends keyof NoticeValues>(k: K, value: NoticeValues[K]) => setOver((cur) => ({ ...cur, [k]: value }));
  const toggle = (k: "util" | "work", label: string) => set(k, v[k].includes(label) ? v[k].filter((x) => x !== label) : [...v[k], label]);

  // 메뉴 설정이 바뀌면 따라온다 — 이 쪽을 연 채로 메뉴 쪽에 갔다 와도 최신 이름 · 장비를 쓴다
  const plan = usePlanSummary();
  const menu = { menuNames: plan?.menuNames ?? [], equipment: plan?.equipment ?? [], ownership: plan ? plan.ownership : null };

  const [busy, setBusy] = useState(false);
  const [pdf, setPdf] = useState<(BriefPdf & { url: string; pageUrls: string[] }) | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const makeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => () => { if (pdf) { URL.revokeObjectURL(pdf.url); pdf.pageUrls.forEach((u) => URL.revokeObjectURL(u)); } }, [pdf]);

  const hasPlace = !!v.building.trim();
  const hasContent = noticeHasContent(v, interior);
  const ready = hasPlace && hasContent;

  async function createPdf() {
    setBusy(true); setStatus(null);
    try {
      const date = new Date();
      const made = await makeFormPdf(noticePdfModel(v, interior, menu), noticePdfName(v, date), NOTICE_TITLE,
        { date, signer: v.signer, title: NOTICE_TITLE, subtitle: NOTICE_SUBTITLE, notes: NOTICE_NOTES, ownerAck: true });
      setPdf({ ...made, url: URL.createObjectURL(made.blob), pageUrls: made.pages.map((p) => URL.createObjectURL(p)) });
    } catch (e) {
      setStatus(`PDF 를 만들지 못했어요 — ${e instanceof Error ? e.message : "다시 시도해 주세요"}`);
    } finally { setBusy(false); }
  }
  async function save() {
    if (!pdf) return;
    const how = await saveBriefPdf(pdf);
    if (how === "cancelled") { setStatus("저장 창을 닫았어요 — 저장하지 않았어요."); return; }
    setStatus(how === "picked" ? `컴퓨터에 저장했어요 — ${pdf.name}` : `내려받기 폴더에 저장했어요 — ${pdf.name}`);
  }

  const row = (label: string, body: ReactNode) => <div className="bf-row"><div className="bf-lab">{label}</div><div className="bf-val">{body}</div></div>;
  const check = (k: "util" | "work", value: string) => <label className={"bf-opt" + (v[k].includes(value) ? " is-on" : "")}>
    <input type="checkbox" checked={v[k].includes(value)} onChange={() => toggle(k, value)} />{value}</label>;
  const go = (id: "interior" | "menu", label: string) => onGo && <button type="button" className="bf-btn is-ghost" onClick={() => onGo(id)}>{label}</button>;

  return <div className={"bf" + (part ? " is-step" : "")} aria-label="건물주 공유">
    {at("notice") && <div className="bf-cta">
      <p className="bf-legend">앞 단계에서 정한 인테리어 · 시설 · 장비를 건물주가 <b>미리 알도록</b> 건네는 안내서예요 — 건물 안에서 옮기거나 바꾸는 시설과 공사 일정을 건물주도 알고 있어야 해서요.
        PDF 로 만들어 미리 본 뒤 저장해, 건물주에게 메일 · 인쇄로 직접 건네세요. PlaceOS 는 대신 보내지 않고 수수료도 없어요.</p>
      <p className="bf-legend">건물주에게는 인테리어 · 시설 · 장비만 가요 — <b>초기 투자 · 월 순익 · 회수기간 · 객단가 · 원가율 · 고정비는 나만 보는 값이라 들어가지 않아요.</b></p>
    </div>}

    {at("notice") && <section className="bf-sec" aria-label="① 계약한 자리">
      <div className="bf-sec-head">① 계약한 자리 <span>어느 공실에서 하는 공사인지 바로 알 수 있게 적어요</span></div>
      {row("건물·주소", <input type="text" className="bf-in w-l" aria-label="건물·주소" placeholder="건물 이름 · 주소" value={v.building} onChange={(e) => set("building", e.target.value)} />)}
      {row("층·호실", <div className="bf-line">
        <input type="text" className="bf-in w-xs" aria-label="층" placeholder="층" value={v.floor} onChange={(e) => set("floor", e.target.value)} />층
        <input type="text" className="bf-in w-xs" aria-label="호실" placeholder="호" value={v.unit} onChange={(e) => set("unit", e.target.value)} />호</div>)}
    </section>}

    {at("notice") && <section className="bf-sec" aria-label="② 인테리어 계획">
      <div className="bf-sec-head">② 인테리어 계획 <span>「상권 맞춤 인테리어」에서 정한 값이에요</span></div>
      {row("업종·방향", <p className="bf-ref">업종 <b>{interior.industry.trim() || "미정"}</b> · 가격대 방향 <b>{interior.strategy || "미정"}</b> · 디자인 방향 <b>{interior.direction || "미정"}</b></p>)}
      {row("공간 구성", <p className="bf-ref">{interior.keywords.length ? interior.keywords.map((k) => `#${k}`).join(" ") : "아직 정하지 않았어요"}</p>)}
      {row("배치 요약", <p className="bf-ref">{interior.layout.length ? interior.layout.join(" / ") : "3D 배치를 아직 만들지 않았어요"}</p>)}
      {row("공사 범위", <p className="bf-ref">{interior.scope || "미정"} · 기존 내부 화장실 {interior.reuse || "미확인"}</p>)}
      {row("보존할 구조·제약", <p className="bf-ref">{interior.constraints.trim() || "적지 않았어요"}</p>)}
      <div className="bf-etc">{go("interior", "← 상권 맞춤 인테리어에서 고치기")}</div>
    </section>}

    {at("facility") && <section className="bf-sec" aria-label="③ 시설 이동·변경">
      <div className="bf-sec-head">③ 시설 이동·변경 <span>건물에 손대는 범위예요 — 하는 것만 표시해요</span>
        {!part && <span className="bf-hright">공사 약 <input type="text" inputMode="numeric" className="bf-in w-xs" aria-label="공사 기간(주)" placeholder="주" value={v.weeks}
          onChange={(e) => set("weeks", e.target.value.replace(/[^\d]/g, ""))} /> 주</span>}</div>
      {row("필요 설비", <div className="bf-line">{NOTICE_UTIL.map((x) => <span key={x}>{check("util", x)}</span>)}</div>)}
      {row("공사·간판", <div className="bf-line">{NOTICE_WORK.map((x) => <span key={x}>{check("work", x)}</span>)}</div>)}
      {part && row("공사 기간", <div className="bf-line">약 <input type="text" inputMode="numeric" className="bf-in w-xs" aria-label="공사 기간(주)" placeholder="주" value={v.weeks}
        onChange={(e) => set("weeks", e.target.value.replace(/[^\d]/g, ""))} /> 주</div>)}
      {row("옮기거나 바꾸는 시설", <>
        <textarea className="bf-in" rows={3} maxLength={NOTICE_MOVES_MAX} aria-label="옮기거나 바꾸는 시설" value={v.moves} onChange={(e) => set("moves", e.target.value)}
          placeholder="예: 칸막이 철거 · 화장실 위치 이동 · 주방 바닥 방수 · 출입문 위치 변경" />
        <p className="bf-count">{v.moves.length} / {NOTICE_MOVES_MAX}자</p></>)}
    </section>}

    {at("notice") && <section className="bf-sec" aria-label="④ 들여놓는 것">
      <div className="bf-sec-head">④ 들여놓는 것 <span>「메뉴 설정」에서 적은 이름이에요 — 매출 · 비용은 넣지 않아요</span></div>
      {row("주로 파는 것", <p className="bf-ref">{menu.menuNames.length ? menu.menuNames.slice(0, 4).join(" · ") : "아직 적지 않았어요"}</p>)}
      {row("운영 형태", <p className="bf-ref">{menu.ownership ? (menu.ownership === "franchise" ? "가맹점" : "개인 매장") : "아직 정하지 않았어요"}</p>)}
      {row("들여놓는 장비", <p className="bf-ref">{menu.equipment.length ? menu.equipment.slice(0, 8).join(" · ") : "아직 적지 않았어요"}</p>)}
      <div className="bf-etc">{go("menu", "← 메뉴 설정에서 고치기")}</div>
    </section>}

    {at("facility") && <section className="bf-sec" aria-label="⑤ 일정·원상복구">
      <div className="bf-sec-head">⑤ 일정·원상복구 <span>건물주와 계약서 특약으로 정해요</span></div>
      {row("공사 시작 희망", <input type="text" className="bf-in w-l" aria-label="공사 시작 희망" placeholder="예: 2027년 1월 첫째 주" value={v.start} onChange={(e) => set("start", e.target.value)} />)}
      {row("원상복구", <div className="bf-line">{NOTICE_RESTORE.map((x) => <label key={x} className={"bf-opt" + (v.restore === x ? " is-on" : "")}>
        <input type="radio" name="plan-share-restore" checked={v.restore === x} onChange={() => set("restore", x)} />{x}</label>)}</div>)}
    </section>}

    {at("notice") && <section className="bf-sec" aria-label="⑥ 기타 사항">
      <div className="bf-sec-head">⑥ 기타 사항 <span>건물주에게 더 알리고 싶은 것</span></div>
      <div className="bf-etc">
        <textarea value={v.etc} maxLength={NOTICE_ETC_MAX} aria-label="기타 사항" onChange={(e) => set("etc", e.target.value)}
          placeholder="예: 공사 전에 현장을 같이 보고 싶어요 · 소음이 나는 공사는 평일 낮에만 할게요" />
        <p className="bf-count">{v.etc.length} / {NOTICE_ETC_MAX}자</p>
      </div>
      {row("작성자", <input type="text" className="bf-in w-m" aria-label="작성자" placeholder="이름" value={v.signer} onChange={(e) => set("signer", e.target.value)} />)}
    </section>}

    {at("notice") && <ul className="bf-notes" aria-label="확인해 주세요">{NOTICE_NOTES.map((t) => <li key={t}>{t}</li>)}</ul>}

    {at("notice") && <div className="bf-actions">
      <span className={"bf-left" + (ready ? " is-done" : "")} role="status">{!hasPlace
        ? <>건물 · 주소를 적어야 PDF 로 만들 수 있어요</>
        : !hasContent ? <>인테리어 키워드 · 3D 배치나 시설 · 공사 항목이 하나는 있어야 해요</>
          : <><b>건물주에게 알릴 내용이 준비됐어요</b> — PDF 로 만들어 미리 보세요</>}</span>
      <button ref={makeBtn} type="button" className="bf-btn is-strong" disabled={!ready || busy} onClick={createPdf}>
        {busy ? "PDF 만드는 중…" : "건물주 공유 PDF 파일 작성"}</button>
    </div>}
    {status && <p className="bf-status" role="status">{status}</p>}

    {at("notice") && <PlanUpload payload={noticeDocPayload(v, interior, menu)} ready={ready} />}

    {pdf && <PdfPreview pdf={pdf} note={status} returnFocus={makeBtn} onClose={() => setPdf(null)} onSave={save}
      title="건물주 공유 PDF 미리보기" altPrefix="인테리어·시설 사전 안내서"
      foot="건물주가 볼 내용만 들어가요 — 초기 투자 · 월 순익 · 회수기간 · 객단가 · 원가율 · 고정비는 빠져요. 맨 아래 「건물주 확인」 칸은 읽었다는 표시예요." />}
  </div>;
}
