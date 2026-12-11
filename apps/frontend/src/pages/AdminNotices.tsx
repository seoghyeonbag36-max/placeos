import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, createNotice, deleteNotice, listNotices, updateNotice, type NoticeListResponse } from "@/lib/api";
import {
  NOTICE_BODY_MAX, NOTICE_HASH, NOTICE_TAGS, NOTICE_TITLE_MAX,
  formatNoticeDate, noticeWordingProblem, sortedNotices, type Notice, type NoticeTag,
} from "@/lib/notices";
import type { Kpi3Request } from "./AdminKpi3";

/**
 * 공지사항 칸(2026-12-11 사용자 지시 「공지사항은 홈페이지 관리자, 운영자만 작성 가능하게끔」) — 관리자 콘솔(#admin)에만 있다.
 * 쓰기 · 고치기 · 지우기는 위에서 넣은 관리자 토큰(X-Admin-Token)을 싣고, 서버(/admin/notices · require_admin)가 본다 —
 * 공개 화면(#notice)에는 쓰는 길이 없다. 목록은 공개 경로(GET /notices)와 같은 것을 읽는다.
 * 공지 표가 없는 DB(source "seed" · 마이그레이션 e1f2a3b4c5d6 은 수동)면 쓰기를 막고 마이그레이션이 먼저라고 적는다.
 * 적는 규칙(「중개」는 부정문만 · Plan 숨김 동안 Plan 금지)은 저장 전에 lib/notices.noticeWordingProblem 이 본다 — 「중개」는 서버도 본다.
 */

interface Draft { tag: NoticeTag; title: string; body: string; pinned: boolean }
const EMPTY: Draft = { tag: "안내", title: "", body: "", pinned: false };

function failureMessage(err: unknown): string {
  const status = err instanceof ApiError ? err.status : 0;
  const detail = err instanceof ApiError ? err.detail : null;
  if (status === 403) return "토큰이 올바르지 않거나 서버에 ADMIN_TOKEN 이 설정되지 않았습니다.";
  // 틀린 토큰이 쌓이면 서버가 15분 동안 맞는 토큰도 막는다(services/rate_limit) — 위 조회 칸과 같은 문구
  if (status === 429) return "토큰 시도가 너무 많아 잠시 막혔습니다. 15분 뒤 다시 시도해 주세요.";
  if (status === 503) return detail ?? "공지 쓰기는 준비 중입니다 — 공지 표(DB 마이그레이션)를 먼저 적용해야 합니다.";
  if (status === 404) return "그 공지는 이미 지워졌습니다. 목록을 다시 불러왔습니다.";
  // 422: 「중개」 규칙은 detail 문자열 · 칸 검증(pydantic)은 배열이라 null
  if (status === 422) return detail ?? `입력을 확인해 주세요 — 분류 · 제목(${NOTICE_TITLE_MAX}자까지) · 본문(${NOTICE_BODY_MAX}자까지)이 필요합니다.`;
  if (status === 0) return "서버에 연결하지 못했습니다.";
  return `공지 저장 실패 (${status})`;
}

export default function AdminNotices({ request }: { request: Kpi3Request | null }) {
  const [list, setList] = useState<NoticeListResponse | null>(null);
  const [loadError, setLoadError] = useState("");
  // 쓰고 고치고 지운 뒤 목록을 다시 부른다
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState<Notice | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!request) return;
    let alive = true;
    listNotices().then(
      (res) => { if (alive) { setList(res); setLoadError(""); } },
      () => { if (alive) { setList(null); setLoadError("공지 목록을 불러오지 못했습니다."); } },
    );
    return () => { alive = false; };
  }, [request, version]);

  const seed = list?.source === "seed";
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const reset = () => { setEditing(null); setDraft(EMPTY); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!request || pending) return;
    const title = draft.title.trim();
    const body = draft.body.trim();
    if (!title || !body) { setMessage({ kind: "error", text: "제목과 본문을 적어 주세요." }); return; }
    const problem = noticeWordingProblem(title, body);
    if (problem) { setMessage({ kind: "error", text: problem }); return; }
    setPending(true);
    try {
      const input = { tag: draft.tag, title, body, pinned: draft.pinned };
      if (editing) await updateNotice(request.token, editing.id, input);
      else await createNotice(request.token, input);
      setMessage({ kind: "ok", text: editing ? "공지를 고쳤습니다." : "공지를 올렸습니다 — 공지사항 화면에 바로 보입니다." });
      reset();
      setVersion((v) => v + 1);
    } catch (err) {
      setMessage({ kind: "error", text: failureMessage(err) });
      if (err instanceof ApiError && err.status === 404) { reset(); setVersion((v) => v + 1); }
    } finally {
      setPending(false);
    }
  }

  async function remove(n: Notice) {
    if (!request || pending) return;
    if (!window.confirm(`「${n.title}」 공지를 지울까요? 지우면 되돌릴 수 없습니다.`)) return;
    setPending(true);
    try {
      await deleteNotice(request.token, n.id);
      setMessage({ kind: "ok", text: "공지를 지웠습니다." });
      if (editing?.id === n.id) reset();
      setVersion((v) => v + 1);
    } catch (err) {
      setMessage({ kind: "error", text: failureMessage(err) });
      if (err instanceof ApiError && err.status === 404) setVersion((v) => v + 1);
    } finally {
      setPending(false);
    }
  }

  function startEdit(n: Notice) {
    setEditing(n);
    setDraft({ tag: n.tag, title: n.title, body: n.body.join("\n"), pinned: !!n.pinned });
    setMessage(null);
    formRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  const items = list ? sortedNotices(list.items) : [];
  return (
    <section id="admin-notices" className="admin-kpi3 admin-notice" aria-label="공지사항">
      <h2 className="admin-kpi3-title">공지사항</h2>
      <p className="admin-cov-note">
        공지는 관리자 · 운영자만 쓰고 고치고 지울 수 있습니다(위의 관리자 토큰). 올린 공지는 누구나 보는{" "}
        <a href={NOTICE_HASH} target="_blank" rel="noopener noreferrer">공지사항</a> 화면에 바로 실립니다.
      </p>
      {!request && <p>관리자 토큰을 입력한 뒤 조회해 주세요.</p>}
      {request && (
        <>
          {loadError && <p className="admin-kpi3-error" role="alert">{loadError}</p>}
          {seed && (
            <p className="admin-kpi3-error">
              지금 보이는 공지는 서버의 기본 공지입니다 — 공지 표(DB 마이그레이션 e1f2a3b4c5d6)를 적용하기 전에는
              쓰기 · 고치기 · 지우기가 「준비 중」으로 막힙니다.
            </p>
          )}
          {message && (
            <p className={message.kind === "error" ? "admin-kpi3-error" : "admin-notice-ok"} role={message.kind === "error" ? "alert" : "status"}>
              {message.text}
            </p>
          )}

          <form ref={formRef} className="admin-notice-form" onSubmit={submit} aria-label={editing ? "공지 고치기" : "새 공지 쓰기"}>
            <fieldset disabled={!list || seed || pending}>
              <legend>{editing ? `공지 고치기 — ${formatNoticeDate(editing.date)}에 올린 공지` : "새 공지 쓰기"}</legend>
              <label>
                분류
                <select value={draft.tag} onChange={(e) => set("tag", e.target.value as NoticeTag)}>
                  {NOTICE_TAGS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <label>
                제목
                <input type="text" value={draft.title} maxLength={NOTICE_TITLE_MAX} onChange={(e) => set("title", e.target.value)} />
                <span className="admin-notice-count">{draft.title.length}/{NOTICE_TITLE_MAX}자</span>
              </label>
              <label>
                본문
                <textarea rows={6} value={draft.body} maxLength={NOTICE_BODY_MAX} onChange={(e) => set("body", e.target.value)} />
                <span className="admin-notice-count">{draft.body.length}/{NOTICE_BODY_MAX}자 · 줄을 바꾸면 문단이 나뉩니다</span>
              </label>
              <label className="admin-notice-check">
                <input type="checkbox" checked={draft.pinned} onChange={(e) => set("pinned", e.target.checked)} />
                맨 위에 고정
              </label>
              <p className="admin-notice-rule">
                올린 날은 서버가 정합니다(한국 날짜 · 고쳐도 바뀌지 않음). 사실만 적고, 「중개」는 「중개를 하지 않습니다」처럼 부정문으로만 씁니다.
              </p>
              <div className="admin-notice-actions">
                <button type="submit" className="is-primary">{pending ? "저장 중…" : editing ? "고친 내용 저장" : "공지 올리기"}</button>
                {editing && <button type="button" onClick={reset}>고치기 취소</button>}
              </div>
            </fieldset>
          </form>

          {list && (
            <>
              <h3 className="admin-notice-sub">올라온 공지 {items.length}건</h3>
              {items.length === 0 ? <p>아직 올라온 공지가 없습니다.</p> : (
                <ul className="admin-notice-list" aria-label="올라온 공지">
                  {items.map((n) => (
                    <li key={n.id}>
                      <div>
                        <p className="admin-notice-title">{n.title}</p>
                        <p className="admin-kpi3-meta">{n.pinned ? "고정 · " : ""}{n.tag} · {formatNoticeDate(n.date)}</p>
                      </div>
                      <div className="admin-notice-actions">
                        <button type="button" aria-label={`수정: ${n.title}`} disabled={seed || pending} onClick={() => startEdit(n)}>수정</button>
                        <button type="button" aria-label={`삭제: ${n.title}`} disabled={seed || pending} onClick={() => void remove(n)}>삭제</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
