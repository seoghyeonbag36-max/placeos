import { useEffect, useState, type FormEvent } from "react";
import { ApiError, askQna, deleteMyQnaQuestion, getQnaQuestion, listQna } from "@/lib/api";
import { PRIVACY_POLICY_PATH } from "@/lib/privacyPolicy";
import { NOTICE_HASH, formatNoticeDate } from "@/lib/notices";
import {
  QNA_BODY_MAX, QNA_DAILY_MAX, QNA_FALLBACK_EMAIL, QNA_HASH, QNA_NEW_HASH, QNA_TITLE_MAX,
  qnaQuestionHash, qnaRoute, rememberQnaReturn, type QnaList, type QnaQuestion,
} from "@/lib/qna";
import { clearToken } from "@/lib/session";
import "./Landing.css";

/**
 * Q&A 게시판(2026-12-11 사용자 지시 「고객센터에 문의하기를 '이메일로 문의하기' 말고 Q&A 게시판에 문의하기로 변경 후
 * 맨 처음화면 공지사항란 옆에 Q&A 게시판」) — 고객센터 · 공지사항과 같은 껍데기다.
 *
 * - `#qna` 목록(누구나) · `#qna/new` 질문 쓰기(로그인한 사람 — 아니면 「로그인하고 질문하기」 뒤 이 화면으로 돌아온다)
 *   · `#qna/<id>` 질문 하나(비밀글은 쓴 사람만 · 운영자 답변).
 * - 쓴 사람은 보이지 않는다 — 내 글에만 「내 질문」. 답변은 관리자 · 운영자만(#admin 「Q&A」 칸).
 * - 토큰을 실은 요청이 401 이면 토큰을 지운다(App 이 로그아웃 상태로 다시 그리고, 여기는 익명으로 다시 읽는다).
 * - 게시판 표가 아직 없으면(프로덕션 마이그레이션은 수동) 「준비 중 · 그동안은 이메일로」 — 문의가 끊기지 않게.
 */
export default function Qna({ token, hash }: { token: string | null; hash: string }) {
  const route = qnaRoute(hash) ?? { view: "list" as const };
  useEffect(() => { window.scrollTo(0, 0); }, [hash]);
  return (
    <div className="lp">
      <header className="lp-bar">
        <div className="lp-wrap lp-bar-row">
          <a className="lp-logo" href="#" aria-label="PlaceOS 처음으로">
            <span className="lp-logo-mark" aria-hidden>P</span><span>PlaceOS</span>
          </a>
          <nav className="lp-bar-actions" aria-label="이용 안내">
            <a className="lp-textlink" href="#help">고객센터</a>
            <a className="lp-textlink" href={NOTICE_HASH}>공지사항</a>
            <a className="lp-textlink" href="#">처음으로</a>
          </nav>
        </div>
      </header>
      <main className="lp-wrap lp-help lp-qna">
        {route.view === "list" ? <QnaBoard token={token} />
          : route.view === "new" ? <QnaWrite token={token} />
            : <QnaDetail key={route.id} id={route.id} token={token} />}
      </main>
      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-row">
          <p>PlaceOS <span className="lp-foot-status">시범 운영 중</span></p>
          <a href={PRIVACY_POLICY_PATH} target="_blank" rel="noopener noreferrer">개인정보 처리방침</a>
        </div>
      </footer>
    </div>
  );
}

/** 질문을 올리거나 지운 뒤 다음 화면에 한 번 보일 알림 — 주소에 싣지 않는다(새로고침하면 사라져야 한다) */
let flash: string | null = null;

/** 알림을 한 번 읽는다. 읽기는 초기값에서, 지우기는 효과에서 — StrictMode 가 초기값을 두 번 불러도 같은 값을 본다 */
function useFlash(): string | null {
  const [message] = useState(() => flash);
  useEffect(() => { flash = null; }, []);
  return message;
}

/** 토큰을 실은 요청이 401 이면 그 토큰은 못 쓴다(만료 · 로그아웃 · 탈퇴) — 지우면 App 이 로그아웃 상태로 다시 그린다 */
function dropTokenOn401(err: unknown, token: string | null): boolean {
  if (token && err instanceof ApiError && err.status === 401) { clearToken(); return true; }
  return false;
}

function NotReady() {
  return (
    <div className="lp-notice-error" role="status">
      <p>Q&amp;A 게시판은 준비 중입니다. 그동안은 이메일로 문의해 주시면 답장을 드립니다.</p>
      <a className="lp-notice-retry" href={`mailto:${QNA_FALLBACK_EMAIL}`}>이메일로 문의하기</a>
    </div>
  );
}

function LoadFailed({ what, retry }: { what: string; retry: () => void }) {
  return (
    <div className="lp-notice-error" role="alert">
      <p>{what}을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.</p>
      <button type="button" className="lp-notice-retry" onClick={retry}>다시 불러오기</button>
    </div>
  );
}

function Badges({ answered, secret, mine, date }: { answered: boolean; secret: boolean; mine: boolean; date: string }) {
  return (
    <span className="lp-notice-meta">
      <span className={answered ? "lp-qna-status is-done" : "lp-qna-status"}>{answered ? "답변 완료" : "답변 대기"}</span>
      {secret && <span className="lp-notice-tag">비밀글</span>}
      {mine && <span className="lp-notice-tag">내 질문</span>}
      <time dateTime={date}>{formatNoticeDate(date)}</time>
    </span>
  );
}

function QnaBoard({ token }: { token: string | null }) {
  const [page, setPage] = useState(1);
  const [mineOnly, setMineOnly] = useState(false);
  const mine = mineOnly && !!token;
  const [attempt, setAttempt] = useState(0);
  const done = useFlash();
  // 이 차례(불러오기 · 쪽 · 내 질문만 · 계정)의 응답 — 「불러오는 중」은 이 차례의 응답이 아직 없다는 뜻으로 파생한다
  const key = `${attempt}|${page}|${mine}|${token ?? ""}`;
  const [result, setResult] = useState<{ key: string; list?: QnaList } | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    const at = `${attempt}|${page}|${mine}|${token ?? ""}`;
    listQna({ token, page, mine, signal: ctl.signal }).then(
      (list) => setResult({ key: at, list }),
      (err: unknown) => {
        if (ctl.signal.aborted || dropTokenOn401(err, token)) return;
        setResult({ key: at });
      },
    );
    return () => ctl.abort();
  }, [attempt, page, mine, token]);

  const loading = result?.key !== key;
  const list = loading ? null : result?.list ?? null;
  const pages = list ? Math.max(1, Math.ceil(list.total / list.per_page)) : 1;
  const ready = list?.ready !== false;
  return (
    <>
      <h1>Q&amp;A 게시판</h1>
      <p className="lp-sub">PlaceOS 를 쓰다 궁금한 점을 남기면 운영자가 이 게시판에서 답합니다. 비밀글은 쓴 사람과 운영자만 봅니다.</p>
      {done && <p className="lp-qna-done" role="status">{done}</p>}
      {ready && (
        <div className="lp-qna-tools">
          <a className="lp-btn lp-btn-primary lp-btn-sm" href={QNA_NEW_HASH}>질문하기</a>
          {token && (
            <label className="lp-qna-check">
              <input type="checkbox" checked={mineOnly} onChange={(e) => { setMineOnly(e.target.checked); setPage(1); }} />
              내 질문만
            </label>
          )}
        </div>
      )}
      {loading ? (
        <p className="lp-sub lp-qna-gap" role="status">질문을 불러오는 중입니다…</p>
      ) : !list ? (
        <LoadFailed what="질문 목록" retry={() => setAttempt((n) => n + 1)} />
      ) : !list.ready ? (
        <NotReady />
      ) : list.items.length ? (
        <>
          <ul className="lp-qna-list" aria-label="질문 목록">
            {list.items.map((q) => {
              const inner = <>
                <Badges answered={q.answered} secret={q.secret} mine={q.mine} date={q.date} />
                <span className="lp-notice-title">{q.title ?? "비밀글입니다"}</span>
              </>;
              return (
                <li key={q.id}>
                  {q.title === null
                    ? <div className="lp-qna-row is-locked">{inner}</div>
                    : <a className="lp-qna-row" href={qnaQuestionHash(q.id)}>{inner}</a>}
                </li>
              );
            })}
          </ul>
          {pages > 1 && (
            <nav className="lp-qna-pager" aria-label="쪽 넘기기">
              <button type="button" className="lp-notice-retry" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>이전 쪽</button>
              <span>{list.page} / {pages}</span>
              <button type="button" className="lp-notice-retry" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>다음 쪽</button>
            </nav>
          )}
        </>
      ) : (
        <p className="lp-sub lp-qna-gap">{mine ? "아직 쓴 질문이 없습니다." : "아직 올라온 질문이 없습니다. 첫 질문을 남겨 보세요."}</p>
      )}
      <p className="lp-notice-help">자주 묻는 것은 <a href="#help">고객센터</a>에, 바뀐 점과 점검 안내는 <a href={NOTICE_HASH}>공지사항</a>에 있습니다.</p>
    </>
  );
}

function QnaWrite({ token }: { token: string | null }) {
  // 게시판 표가 있는지 먼저 본다(고객센터의 「Q&A 게시판에 문의하기」가 곧장 여기로 온다) — 모르는 동안은 있다고 보고 그린다
  const [ready, setReady] = useState(true);
  useEffect(() => {
    const ctl = new AbortController();
    listQna({ signal: ctl.signal }).then((l) => setReady(l.ready), () => { /* 올릴 때 다시 안다 */ });
    return () => ctl.abort();
  }, []);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [secret, setSecret] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const back = <p className="lp-qna-back"><a href={QNA_HASH}>← 질문 목록</a></p>;
  if (!ready) return <>{back}<h1>질문하기</h1><NotReady /></>;
  if (!token) {
    return (
      <>
        {back}
        <h1>질문하기</h1>
        <p className="lp-sub">질문은 로그인한 뒤에 쓸 수 있습니다. 답변이 달리면 이 게시판의 「내 질문만」에서 바로 찾을 수 있습니다.</p>
        <div className="lp-cta-row">
          <a className="lp-btn lp-btn-primary" href="#login" onClick={() => rememberQnaReturn(QNA_NEW_HASH)}>로그인하고 질문하기</a>
          <a className="lp-btn lp-btn-ghost" href="#signup" onClick={() => rememberQnaReturn(QNA_NEW_HASH)}>처음이라면 가입하기</a>
        </div>
      </>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const made = await askQna(token, { title: title.trim(), body: body.trim(), secret });
      flash = "질문을 올렸습니다. 운영자가 답하면 이 자리와 목록에 보입니다.";
      window.location.hash = qnaQuestionHash(made.id);
    } catch (err) {
      if (dropTokenOn401(err, token)) return;           // 로그인 화면(위 분기)으로 바뀐다
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 503) setReady(false);
      else if (status === 429) setError((err as ApiError).detail ?? `질문은 하루 ${QNA_DAILY_MAX}건까지 올릴 수 있습니다.`);
      else if (status === 422) setError(`제목(${QNA_TITLE_MAX}자까지)과 내용(${QNA_BODY_MAX}자까지)을 확인해 주세요.`);
      else if (status === 0) setError("서버에 닿지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
      else setError(`질문을 올리지 못했습니다 (${status}).`);
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      {back}
      <h1>질문하기</h1>
      <p className="lp-sub">운영자가 확인하고 이 게시판에서 답합니다. 비밀글로 쓰면 나와 운영자만 봅니다.</p>
      <form className="lp-qna-form" aria-label="질문 쓰기" onSubmit={submit}>
        <fieldset disabled={pending}>
          {/* 글자 수는 라벨 밖 설명으로 — 안에 두면 칸 이름이 「제목0/100」으로 읽힌다 */}
          <div className="lp-qna-field">
            <label htmlFor="qna-title">제목</label>
            <input id="qna-title" value={title} maxLength={QNA_TITLE_MAX} required aria-describedby="qna-title-count"
              onChange={(e) => setTitle(e.target.value)} />
            <span id="qna-title-count" className="lp-qna-count">{title.length}/{QNA_TITLE_MAX}자</span>
          </div>
          <div className="lp-qna-field">
            <label htmlFor="qna-body">내용</label>
            <textarea id="qna-body" value={body} rows={8} maxLength={QNA_BODY_MAX} required aria-describedby="qna-body-count"
              onChange={(e) => setBody(e.target.value)} />
            <span id="qna-body-count" className="lp-qna-count">{body.length}/{QNA_BODY_MAX}자 · 줄을 바꾸면 문단이 나뉩니다</span>
          </div>
          <label className="lp-qna-check">
            <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
            비밀글로 쓰기 — 나와 운영자만 봅니다
          </label>
          <ul className="lp-qna-rules">
            <li>연락처 · 주소 · 계좌번호 같은 개인정보는 적지 마세요. 쓴 사람의 이메일은 게시판에 보이지 않습니다.</li>
            <li>매물 광고나 관계없는 글은 운영자가 지울 수 있습니다.</li>
            <li>한 사람이 하루 {QNA_DAILY_MAX}건까지 쓸 수 있고, 쓴 질문은 언제든 직접 지울 수 있습니다.</li>
          </ul>
          {error && <p className="lp-qna-error" role="alert">{error}</p>}
          <div className="lp-cta-row">
            <button type="submit" className="lp-btn lp-btn-primary" disabled={!title.trim() || !body.trim()}>
              {pending ? "올리는 중…" : "질문 올리기"}
            </button>
            <a className="lp-btn lp-btn-ghost" href={QNA_HASH}>취소</a>
          </div>
        </fieldset>
      </form>
    </>
  );
}

function QnaDetail({ id, token }: { id: string; token: string | null }) {
  const [attempt, setAttempt] = useState(0);
  const done = useFlash();
  const key = `${attempt}|${token ?? ""}`;
  const [result, setResult] = useState<{ key: string; question?: QnaQuestion; status?: number } | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    const at = `${attempt}|${token ?? ""}`;
    getQnaQuestion(id, token, ctl.signal).then(
      (question) => setResult({ key: at, question }),
      (err: unknown) => {
        if (ctl.signal.aborted || dropTokenOn401(err, token)) return;
        setResult({ key: at, status: err instanceof ApiError ? err.status : 0 });
      },
    );
    return () => ctl.abort();
  }, [attempt, id, token]);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const back = <p className="lp-qna-back"><a href={QNA_HASH}>← 질문 목록</a></p>;
  if (result?.key !== key) return <>{back}<p className="lp-sub" role="status">질문을 불러오는 중입니다…</p></>;
  const q = result.question;
  if (!q) {
    if (result.status === 503) return <>{back}<h1>Q&amp;A 게시판</h1><NotReady /></>;
    if (result.status === 403) {
      return (
        <>
          {back}
          <h1>비밀글입니다</h1>
          <p className="lp-sub">비밀글은 쓴 사람과 운영자만 볼 수 있습니다.</p>
          {!token && (
            <div className="lp-cta-row">
              <a className="lp-btn lp-btn-primary" href="#login" onClick={() => rememberQnaReturn(qnaQuestionHash(id))}>내가 쓴 글이면 로그인하기</a>
            </div>
          )}
        </>
      );
    }
    if (result.status === 404) return <>{back}<h1>질문을 찾을 수 없습니다</h1><p className="lp-sub">지워졌거나 주소가 바뀐 질문입니다.</p></>;
    return <>{back}<LoadFailed what="질문" retry={() => setAttempt((n) => n + 1)} /></>;
  }

  const remove = async () => {
    if (!token || !window.confirm("이 질문을 지울까요? 달린 답변도 함께 지워지고 되돌릴 수 없습니다.")) return;
    setRemoving(true);
    setRemoveError(null);
    try {
      await deleteMyQnaQuestion(token, q.id);
      flash = "질문을 지웠습니다.";
      window.location.hash = QNA_HASH;
    } catch (err) {
      if (dropTokenOn401(err, token)) return;
      setRemoving(false);
      setRemoveError(err instanceof ApiError && err.status === 404 ? "이미 지워진 질문입니다." : "질문을 지우지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    }
  };
  return (
    <>
      {back}
      {done && <p className="lp-qna-done" role="status">{done}</p>}
      <article className="lp-qna-article" aria-labelledby="qna-question-title">
        <Badges answered={q.answered} secret={q.secret} mine={q.mine} date={q.date} />
        <h1 id="qna-question-title">{q.title}</h1>
        <div className="lp-notice-body">{q.body.map((p, i) => <p key={i}>{p}</p>)}</div>
        <section className="lp-qna-answer" aria-label="운영자 답변">
          {q.answered ? (
            <>
              <h2>운영자 답변</h2>
              {q.answer_date && <time dateTime={q.answer_date}>{formatNoticeDate(q.answer_date)}</time>}
              <div className="lp-notice-body">{q.answer.map((p, i) => <p key={i}>{p}</p>)}</div>
            </>
          ) : <p>아직 답변이 없습니다. 운영자가 확인하고 이 자리에 답합니다.</p>}
        </section>
        {q.mine && (
          <div className="lp-qna-own">
            <button type="button" className="lp-notice-retry" disabled={removing} onClick={remove}>{removing ? "지우는 중…" : "질문 지우기"}</button>
            {removeError && <p className="lp-qna-error" role="alert">{removeError}</p>}
          </div>
        )}
      </article>
    </>
  );
}
