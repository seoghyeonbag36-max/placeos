import { useEffect, useState } from "react";
import { listNotices } from "@/lib/api";
import { PRIVACY_POLICY_PATH } from "@/lib/privacyPolicy";
import { formatNoticeDate, sortedNotices, type Notice } from "@/lib/notices";
import { QNA_HASH } from "@/lib/qna";
import "./Landing.css";

/**
 * 공지사항(2026-12-11 사용자 지시 「고객센터란 옆에 공지사항란 설정」) — 랜딩 머리 「고객센터」 옆에서 연다.
 * 고객센터(Help)와 같은 껍데기다. 로그인과 상관없이 같은 화면이고 계정 토큰을 싣지 않는다(App.tsx · api.listNotices).
 * 목록은 서버에서 온다(GET /api/v1/notices) — 쓰기는 관리자 · 운영자만(#admin 공지 칸 · 같은 날 사용자 지시).
 * 고정 공지가 먼저, 그다음 최근 순 · 가장 최근 공지 하나만 펼쳐 둔다.
 */
export default function Notices() {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  // 불러오기 차례 — 「다시 불러오기」가 올린다. 「불러오는 중」은 이 차례의 응답이 아직 없다는 뜻으로 파생한다.
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; items?: Notice[] } | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    listNotices(ctl.signal).then(
      (res) => setResult({ attempt, items: sortedNotices(res.items) }),
      () => { if (!ctl.signal.aborted) setResult({ attempt }); },
    );
    return () => ctl.abort();
  }, [attempt]);

  const loading = result?.attempt !== attempt;
  const list = loading ? null : result?.items ?? null;
  const openId = list && (list.find((n) => !n.pinned) ?? list[0])?.id;
  return (
    <div className="lp">
      <header className="lp-bar">
        <div className="lp-wrap lp-bar-row">
          <a className="lp-logo" href="#" aria-label="PlaceOS 처음으로">
            <span className="lp-logo-mark" aria-hidden>P</span><span>PlaceOS</span>
          </a>
          <nav className="lp-bar-actions" aria-label="이용 안내">
            <a className="lp-textlink" href="#help">고객센터</a>
            <a className="lp-textlink" href={QNA_HASH}>Q&amp;A</a>
            <a className="lp-textlink" href="#">처음으로</a>
          </nav>
        </div>
      </header>
      <main className="lp-wrap lp-help">
        <h1>공지사항</h1>
        <p className="lp-sub">PlaceOS 의 바뀐 점과 안내를 알려 드립니다. 제목을 누르면 내용을 볼 수 있습니다.</p>
        {loading ? (
          <p className="lp-sub" role="status">공지를 불러오는 중입니다…</p>
        ) : !list ? (
          <div className="lp-notice-error" role="alert">
            <p>공지를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.</p>
            <button type="button" className="lp-notice-retry" onClick={() => setAttempt((n) => n + 1)}>다시 불러오기</button>
          </div>
        ) : list.length ? (
          <ul className="lp-notice-list" aria-label="공지 목록">
            {list.map((n) => (
              <li key={n.id}>
                <details open={n.id === openId}>
                  <summary>
                    <span className="lp-notice-meta">
                      {n.pinned && <span className="lp-notice-pin">고정</span>}
                      <span className="lp-notice-tag">{n.tag}</span>
                      <time dateTime={n.date}>{formatNoticeDate(n.date)}</time>
                    </span>
                    <span className="lp-notice-title">{n.title}</span>
                  </summary>
                  <div className="lp-notice-body">{n.body.map((p, i) => <p key={i}>{p}</p>)}</div>
                </details>
              </li>
            ))}
          </ul>
        ) : <p className="lp-sub">아직 올라온 공지가 없습니다.</p>}
        <p className="lp-notice-help">찾는 내용이 없으면 <a href="#help">고객센터</a>에서 자주 묻는 것을 보거나 <a href={QNA_HASH}>Q&amp;A 게시판</a>에 물어 주세요.</p>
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
