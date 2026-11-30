import { useState } from "react";
import { createDirectInquiry, getDirectInbox, putDirectDocument, type DirectApiError, type DirectListingCard } from "@/lib/api";
import { briefMissing, type BriefValues } from "@/lib/briefPdf";
import { briefDocPayload } from "@/lib/docPayload";
import { useSessionToken } from "@/hooks/useSessionToken";
import { DIRECT_NOTICE_FALLBACK } from "@/components/direct/DirectNotice";
import "./BriefForm.css";

/**
 * Proposal 「건물주에게 바로 전할까요?」(2026-11-30 · 화면설계서 7판 §3-1) — 입점 희망서를 PDF 로 직접 건네는 길 **옆에** PlaceOS 안에서 바로 전하는 길을 더한다.
 *
 * 누르면: 그 건물주 확인 매물로 문의 한 건을 열고(이미 연 대화가 있으면 그대로) 그 대화에 입점 희망서(양식에서 **채운 칸만**)를 올린다.
 * 건물주는 자기 건물에 온 것을 건물주 Proposal 탭에서 읽는다. 고쳐서 다시 전하면 덮어쓴다.
 * ⛔ PlaceOS 는 값을 채우거나 권하지 않고(칸은 창업자가 적은 것 그대로) 수수료도 받지 않는다 · 건물주 확인 매물이 아니면 보낼 곳이 없다 —
 *    그 사실만 말하고 PDF 길로 돌려보낸다(없는 건물주를 만들어 보내지 않는다).
 */
const MESSAGE = "입점 희망서(Proposal)를 전해요. 읽어 보시고 문의함으로 답 주세요.";

export default function ProposalSend({ values, listing, onGoForm }: {
  values: BriefValues;
  /** 고른 층의 건물주 확인 매물 — 없으면 null */
  listing: DirectListingCard | null;
  onGoForm?: () => void;
}) {
  const token = useSessionToken();
  const [state, setState] = useState<{ kind: "idle" | "busy" | "done" | "error"; text?: string; inquiryId?: string }>({ kind: "idle" });
  const missing = briefMissing(values);

  async function send() {
    if (!token || !listing) return;
    setState({ kind: "busy" });
    try {
      const inbox = await getDirectInbox(token);
      const mine = inbox.as_founder.filter((r) => r.listing_id === listing.id);
      const live = mine.find((r) => r.status !== "closed") ?? mine.find((r) => r.outcome !== "not_contracted");
      const id = live?.id ?? (await createDirectInquiry(token, listing.id, { kind: "question", body: MESSAGE })).id;
      await putDirectDocument(token, id, "proposal", briefDocPayload(values));
      setState({ kind: "done", inquiryId: id });
    } catch (e) {
      const err = e as DirectApiError;
      setState({ kind: "error", text: err.status === 503 ? "건물주에게 전하는 기능을 준비하고 있어요. 지금은 PDF 로 직접 건네 주세요." : (err.detail ?? "전하지 못했어요. 잠시 뒤 다시 시도해 주세요.") });
    }
  }

  if (!listing) {
    return <div className="bf" aria-label="건물주에게 전하기">
      <p className="bf-legend"><b>이 자리는 건물주가 PlaceOS 에 올린 매물이 아니에요.</b> PlaceOS 안에서 보낼 곳이 없어서, 앞 단계에서 저장한 PDF 를 건물주에게 메일 · 인쇄로 직접 건네 주세요.
        건물주가 PlaceOS 에 빈 층을 올리면 여기서 바로 전할 수 있어요.</p>
    </div>;
  }
  const price = listing.monthly_rent_manwon > 0 ? `월세 ${listing.monthly_rent_manwon.toLocaleString("ko-KR")}만원` : "";
  return <div className="bf" aria-label="건물주에게 전하기">
    <p className="bf-legend">받는 곳 — <b>{listing.title}</b>{price ? ` · ${price}` : ""} <small>(건물주가 올린 값)</small></p>
    <p className="bf-legend">건물주가 보는 것: 앞 단계에서 <b>채운 칸만</b> 그대로 가요. 나만 보는 값(객단가 · 원가율 · 고정비)과 PlaceOS 가 계산한 값은 들어 있지 않아요.
      건물주는 건물주 화면의 Proposal 탭에서 읽고, 대화는 문의함으로 이어져요. 고쳐서 다시 전하면 덮어써요.</p>
    {!token && <p className="bf-status" role="status">로그인하면 PlaceOS 안에서 바로 전할 수 있어요. <a href="#/me">로그인하러 가기</a> — 이 화면을 벗어나니 먼저 PDF 로 저장해 두세요.</p>}
    {token && missing.length > 0 && <p className="bf-status" role="status">필수 칸이 {missing.length}개 비어 있어요. <button type="button" className="bf-btn is-ghost" onClick={onGoForm}>← 희망서로 돌아가기</button></p>}
    <div className="bf-actions">
      <span className={"bf-left" + (token && missing.length === 0 ? " is-done" : "")} role="status">{state.kind === "done"
        ? <b>전했어요 — 건물주가 Proposal 탭에서 읽어요</b>
        : token && missing.length === 0 ? <>건물주에게 바로 전할 수 있어요</> : <>로그인과 필수 칸이 있어야 전할 수 있어요</>}</span>
      <button type="button" className="bf-btn is-strong" disabled={!token || missing.length > 0 || state.kind === "busy"} onClick={send}>
        {state.kind === "busy" ? "전하는 중…" : state.kind === "done" ? "고쳐서 다시 전하기" : "건물주에게 전하기"}</button>
    </div>
    {state.kind === "done" && state.inquiryId && <p className="bf-status" role="status"><a href={`#/inquiry/${encodeURIComponent(state.inquiryId)}`}>문의함에서 대화 보기 →</a></p>}
    {state.kind === "error" && <p className="bf-status" role="alert">{state.text}</p>}
    <p className="bf-status">{DIRECT_NOTICE_FALLBACK}</p>
  </div>;
}
