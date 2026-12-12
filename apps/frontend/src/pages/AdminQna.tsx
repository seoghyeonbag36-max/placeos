import { useEffect, useState } from "react";
import { ApiError, answerQna, deleteQnaAdmin, listQnaAdmin } from "@/lib/api";
import { formatNoticeDate } from "@/lib/notices";
import { QNA_ANSWER_MAX, QNA_HASH, answerWordingProblem, type QnaAdminList, type QnaAdminQuestion } from "@/lib/qna";
import type { Kpi3Request } from "./AdminKpi3";

/**
 * Q&A 칸(2026-12-11 사용자 지시 「고객센터에 문의하기를 … Q&A 게시판에 문의하기로」) — 관리자 콘솔(#admin)에만 있다.
 * 질문은 로그인한 이용자가 게시판(#qna)에 쓰고, 답변 달기 · 고치기 · 질문 지우기는 위에서 넣은 관리자 토큰(X-Admin-Token)으로
 * 서버(/admin/qna · require_admin)가 본다 — 공개 화면에는 답하는 길이 없다. 비밀글도 여기서는 본문까지 보인다.
 * 쓴 사람(계정)은 여기에도 보이지 않는다 — 답은 게시판에 단다. 답변의 「중개」는 부정문으로만(lib/qna.answerWordingProblem · 서버도 본다).
 * Q&A 표가 없는 DB(마이그레이션 f2a3b4c5d6e7 은 수동)면 마이그레이션이 먼저라고 적는다.
 */

/** 다른 칸(KPI② · KPI③)처럼 칸 이름을 앞에 붙인다 — 같은 토큰으로 칸마다 부르므로, 서버가 안 닿으면 칸마다 같은 말이 겹친다 */
function failureMessage(err: unknown, fallback: string): string {
  return `Q&A — ${failureText(err, fallback)}`;
}

function failureText(err: unknown, fallback: string): string {
  const status = err instanceof ApiError ? err.status : 0;
  const detail = err instanceof ApiError ? err.detail : null;
  if (status === 403) return "토큰이 올바르지 않거나 서버에 ADMIN_TOKEN 이 설정되지 않았습니다.";
  // 틀린 토큰이 쌓이면 서버가 15분 동안 맞는 토큰도 막는다(services/rate_limit) — 위 조회 칸과 같은 문구
  if (status === 429) return "토큰 시도가 너무 많아 잠시 막혔습니다. 15분 뒤 다시 시도해 주세요.";
  if (status === 503) return detail ?? "Q&A 게시판은 준비 중입니다 — Q&A 표(DB 마이그레이션)를 먼저 적용해야 합니다.";
  if (status === 404) return "그 질문은 이미 지워졌습니다. 목록을 다시 불러왔습니다.";
  // 422: 「중개」 규칙은 detail 문자열 · 칸 검증(pydantic)은 배열이라 null
  if (status === 422) return detail ?? `답변을 확인해 주세요 — ${QNA_ANSWER_MAX}자까지 쓸 수 있습니다.`;
  if (status === 0) return "서버에 연결하지 못했습니다.";
  return `${fallback} (${status})`;
}

export default function AdminQna({ request }: { request: Kpi3Request | null }) {
  const [board, setBoard] = useState<QnaAdminList | null>(null);
  const [loadError, setLoadError] = useState("");
  // 답하고 지운 뒤 목록을 다시 부른다
  const [version, setVersion] = useState(0);
  const [waitingOnly, setWaitingOnly] = useState(false);
  // 질문마다 고치는 중인 답변 — 없으면 저장된 답변(원문)을 보인다
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!request) return;
    let alive = true;
    listQnaAdmin(request.token).then(
      (res) => { if (alive) { setBoard(res); setLoadError(""); } },
      (err: unknown) => { if (alive) { setBoard(null); setLoadError(failureMessage(err, "목록을 불러오지 못했습니다")); } },
    );
    return () => { alive = false; };
  }, [request, version]);

  const draftOf = (q: QnaAdminQuestion) => drafts[q.id] ?? q.answer;
  const forget = (id: string) => setDrafts((d) => {
    const next = { ...d };
    delete next[id];
    return next;
  });

  async function save(q: QnaAdminQuestion) {
    if (!request || pending) return;
    const text = draftOf(q).trim();
    if (!text) { setMessage({ kind: "error", text: "답변을 적어 주세요." }); return; }
    const problem = answerWordingProblem(text);
    if (problem) { setMessage({ kind: "error", text: problem }); return; }
    setPending(q.id);
    try {
      await answerQna(request.token, q.id, text);
      setMessage({ kind: "ok", text: q.answered ? "답변을 고쳤습니다." : "답변을 올렸습니다 — Q&A 게시판에 바로 보입니다." });
      forget(q.id);
      setVersion((v) => v + 1);
    } catch (err) {
      setMessage({ kind: "error", text: failureMessage(err, "답변 저장 실패") });
      if (err instanceof ApiError && err.status === 404) { forget(q.id); setVersion((v) => v + 1); }
    } finally {
      setPending(null);
    }
  }

  async function remove(q: QnaAdminQuestion) {
    if (!request || pending) return;
    if (!window.confirm(`「${q.title}」 질문을 지울까요? 달린 답변도 함께 지워지고 되돌릴 수 없습니다.`)) return;
    setPending(q.id);
    try {
      await deleteQnaAdmin(request.token, q.id);
      setMessage({ kind: "ok", text: "질문을 지웠습니다." });
      forget(q.id);
      setVersion((v) => v + 1);
    } catch (err) {
      setMessage({ kind: "error", text: failureMessage(err, "질문 삭제 실패") });
      if (err instanceof ApiError && err.status === 404) setVersion((v) => v + 1);
    } finally {
      setPending(null);
    }
  }

  const items = board ? board.items.filter((q) => !waitingOnly || !q.answered) : [];
  return (
    <section id="admin-qna" className="admin-kpi3 admin-notice" aria-label="Q&A">
      <h2 className="admin-kpi3-title">Q&amp;A</h2>
      <p className="admin-cov-note">
        로그인한 이용자가 <a href={QNA_HASH} target="_blank" rel="noopener noreferrer">Q&amp;A 게시판</a>에 올린 질문입니다(비밀글 포함 · 쓴 사람은 여기에도 보이지 않습니다).
        답변은 관리자 · 운영자만 달 수 있고, 달면 게시판에 바로 실립니다 — 비밀글의 답변은 쓴 사람만 봅니다.
      </p>
      {!request && <p>관리자 토큰을 입력한 뒤 조회해 주세요.</p>}
      {request && (
        <>
          {loadError && <p className="admin-kpi3-error" role="alert">{loadError}</p>}
          {board && !board.ready && (
            <p className="admin-kpi3-error">
              Q&amp;A 표(DB 마이그레이션 f2a3b4c5d6e7)를 적용하기 전입니다 — 게시판은 「준비 중 · 그동안은 이메일로」를 보이고
              질문 · 답변이 「준비 중」으로 막힙니다.
            </p>
          )}
          {message && (
            <p className={message.kind === "error" ? "admin-kpi3-error" : "admin-notice-ok"} role={message.kind === "error" ? "alert" : "status"}>
              {message.text}
            </p>
          )}
          {board?.ready && (
            <>
              <div className="admin-qna-head">
                <h3 className="admin-notice-sub">질문 {board.total}건 · 답변 대기 {board.waiting}건</h3>
                <label className="admin-qna-check">
                  <input type="checkbox" checked={waitingOnly} onChange={(e) => setWaitingOnly(e.target.checked)} />
                  답변 대기만
                </label>
              </div>
              {items.length === 0 ? <p>{waitingOnly ? "답변을 기다리는 질문이 없습니다." : "아직 올라온 질문이 없습니다."}</p> : (
                <ul className="admin-qna-list" aria-label="올라온 질문">
                  {items.map((q) => {
                    const draft = draftOf(q);
                    return (
                      <li key={q.id}>
                        <p className="admin-kpi3-meta">
                          {q.answered ? `답변 완료${q.answer_date ? `(${formatNoticeDate(q.answer_date)})` : ""}` : "답변 대기"}
                          {q.secret ? " · 비밀글" : ""} · {formatNoticeDate(q.date)} 질문
                        </p>
                        <p className="admin-notice-title">{q.title}</p>
                        <div className="admin-qna-body">{q.body.map((p, i) => <p key={i}>{p}</p>)}</div>
                        <label className="admin-qna-answer">
                          {q.answered ? "답변(고치면 바뀝니다)" : "답변"}
                          <textarea rows={4} value={draft} maxLength={QNA_ANSWER_MAX} disabled={!!pending} aria-label={`답변: ${q.title}`}
                            onChange={(e) => { const v = e.target.value; setDrafts((d) => ({ ...d, [q.id]: v })); }} />
                          <span className="admin-notice-count">{draft.length}/{QNA_ANSWER_MAX}자 · 줄을 바꾸면 문단이 나뉩니다 · 「중개」는 「중개를 하지 않습니다」처럼 부정문으로만</span>
                        </label>
                        <div className="admin-notice-actions">
                          <button type="button" className="is-primary" disabled={!!pending || !draft.trim() || draft.trim() === q.answer}
                            aria-label={`${q.answered ? "답변 고치기" : "답변 올리기"}: ${q.title}`} onClick={() => void save(q)}>
                            {pending === q.id ? "저장 중…" : q.answered ? "고친 답변 저장" : "답변 올리기"}
                          </button>
                          <button type="button" disabled={!!pending} aria-label={`질문 삭제: ${q.title}`} onClick={() => void remove(q)}>질문 삭제</button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
