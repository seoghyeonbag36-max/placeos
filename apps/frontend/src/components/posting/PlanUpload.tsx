import { useState } from "react";
import { getDirectInbox, putDirectDocument, withdrawDirectDocument, type DirectApiError } from "@/lib/api";
import { useSessionToken } from "@/hooks/useSessionToken";
import { useLoad } from "@/flow/data";
import type { DocPayload } from "@/lib/docPayload";
import "@/components/proposal/BriefForm.css";

/**
 * Plan 「건물주에게 올리기」(2026-11-30 · 화면설계서 7판 §3-2) — 계약한 자리의 건물주에게 인테리어·시설 사전 안내서를 PlaceOS 로 올린다.
 *
 * 올릴 수 있는 곳은 **문의함에서 「계약했어요」로 표시한 대화**뿐이다(서버도 같이 막는다 — Plan 은 계약 이후 서비스). 건물주는 건물주 화면의
 * Plan 탭에서 읽고 「읽었어요」를 누른다(알림을 받았다는 표시이지 공사 승인이 아니다). 다시 올리면 덮어쓴다 · 거둘 수 있다.
 * ⛔ 양식이 이미 지킨 규칙 그대로 — 나만 보는 값(초기 투자 · 월 순익 · 회수기간 · 객단가 · 원가율 · 고정비)은 건물주에게 가지 않는다 · 수수료 없음.
 */
export default function PlanUpload({ payload, ready }: { payload: DocPayload; ready: boolean }) {
  const token = useSessionToken();
  const [refresh, setRefresh] = useState(0);
  const inbox = useLoad(token ? `plan-upload:${token}:${refresh}` : null, () => getDirectInbox(token!));
  const [picked, setPicked] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!token) {
    return <p className="bf-status" aria-label="건물주에게 올리기">로그인하면 계약한 건물주에게 PlaceOS 로 올릴 수 있어요. <a href="#/me">로그인하러 가기</a> — 이 화면을 벗어나니 먼저 PDF 로 저장해 두세요.</p>;
  }
  if (inbox.status === "loading") return <p className="bf-status" role="status">계약한 대화를 찾는 중…</p>;
  if (inbox.status === "error") return <p className="bf-status" role="alert">건물주에게 올리는 기능을 지금 쓸 수 없어요. PDF 로 직접 건네 주세요.</p>;
  const rows = inbox.data.as_founder.filter((r) => r.outcome === "contracted");
  if (rows.length === 0) {
    return <div className="bf-cta" aria-label="건물주에게 올리기">
      <p className="bf-legend"><b>계약했다고 표시한 문의가 아직 없어요.</b> 건물주와 계약을 맺었다면 <a href="#/inbox">문의함</a>의 그 대화에서 「계약했어요」를 눌러 주세요 —
        그러면 여기서 건물주에게 올릴 수 있어요. 건물주가 PlaceOS 에 올린 매물이 아니면 위 PDF 를 직접 건네 주세요.</p>
    </div>;
  }
  const current = rows.find((r) => r.id === picked) ?? rows[0];
  const posted = current.documents?.plan ?? null;
  async function upload() {
    setBusy(true); setMsg(null);
    try {
      await putDirectDocument(token!, current.id, "plan", payload);
      setMsg({ ok: true, text: "올렸어요 — 건물주가 Plan 탭에서 읽어요." });
      setRefresh((n) => n + 1);
    } catch (e) {
      const err = e as DirectApiError;
      setMsg({ ok: false, text: err.status === 503 ? "건물주에게 올리는 기능을 준비하고 있어요. 지금은 PDF 로 직접 건네 주세요." : (err.detail ?? "올리지 못했어요. 잠시 뒤 다시 시도해 주세요.") });
    } finally { setBusy(false); }
  }
  async function withdraw() {
    setBusy(true); setMsg(null);
    try { await withdrawDirectDocument(token!, current.id, "plan"); setMsg({ ok: true, text: "건물주에게 올린 Plan 을 거뒀어요." }); setRefresh((n) => n + 1); }
    catch (e) { setMsg({ ok: false, text: (e as DirectApiError).detail ?? "거두지 못했어요." }); }
    finally { setBusy(false); }
  }
  return <div className="bf-cta" aria-label="건물주에게 올리기">
    <p className="bf-legend"><b>PlaceOS 로 건물주에게 올리기</b> — 계약했다고 표시한 대화에 올려요. 건물주는 건물주 화면의 Plan 탭에서 읽고 「읽었어요」를 눌러요
      (알림을 받았다는 표시이고 공사 승인이 아니에요 · 공사 범위 · 원상복구 · 비용 부담은 계약서 특약으로 정해요).</p>
    {rows.length > 1 && <label className="bf-line">올릴 곳
      <select className="bf-in w-l" aria-label="올릴 대화" value={current.id} onChange={(e) => setPicked(e.target.value)}>
        {rows.map((r) => <option key={r.id} value={r.id}>{r.listing_title || "계약한 자리"}</option>)}
      </select></label>}
    {rows.length === 1 && <p className="bf-legend">올릴 곳 — <b>{current.listing_title || "계약한 자리"}</b></p>}
    {posted && <p className="bf-status" role="status">이미 올렸어요 · 건물주가 {posted.seen ? "읽었어요" : "아직 안 읽었어요"}. 다시 올리면 덮어쓰고 건물주는 안 읽음으로 돌아가요.</p>}
    <div className="bf-actions">
      <span className={"bf-left" + (ready ? " is-done" : "")} role="status">{ready ? <b>건물주에게 올릴 수 있어요</b> : <>건물 · 주소와 인테리어 · 시설 내용이 있어야 올릴 수 있어요</>}</span>
      {posted && <button type="button" className="bf-btn is-ghost" disabled={busy} onClick={withdraw}>올린 Plan 거두기</button>}
      <button type="button" className="bf-btn is-strong" disabled={!ready || busy} onClick={upload}>{busy ? "올리는 중…" : posted ? "고쳐서 다시 올리기" : "건물주에게 올리기"}</button>
    </div>
    {msg && <p className="bf-status" role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
  </div>;
}
