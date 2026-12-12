/**
 * Q&A 게시판(2026-12-11 사용자 지시 「고객센터에 문의하기를 '이메일로 문의하기' 말고 Q&A 게시판에 문의하기로 변경 후
 * 맨 처음화면 공지사항란 옆에 Q&A 게시판 나오도록」) — 주소 · 글자 한도 · 응답 모양 · 로그인 뒤 돌아오기.
 *
 * - 읽기는 누구나 · 질문은 로그인한 사람 · 답변은 관리자 · 운영자만(#admin 「Q&A」 칸 · ADMIN_TOKEN).
 * - 쓴 사람은 화면에 보이지 않는다 — 내 글에만 「내 질문」 표시. 비밀글은 쓴 사람과 운영자만 본다.
 * - 서버: api/v1/qna.py · services/qna.py → docs/decision-qna-board-2026-12-11.md
 */
import { forgetResume } from "@/flow/context";
import { brokerageWordingOk } from "@/lib/notices";

export const QNA_HASH = "#qna";
export const QNA_NEW_HASH = "#qna/new";
export const qnaQuestionHash = (id: string) => `${QNA_HASH}/${encodeURIComponent(id)}`;

/** 서버 schemas/qna · services/qna 와 같은 한도 */
export const QNA_TITLE_MAX = 100;
export const QNA_BODY_MAX = 2000;
export const QNA_ANSWER_MAX = 2000;
export const QNA_DAILY_MAX = 5;

/** 게시판 표가 생기기 전(프로덕션 마이그레이션은 수동) 문의가 끊기지 않게 — 그동안만 보이는 이메일(종전 「이메일로 문의하기」와 같은 주소) */
export const QNA_FALLBACK_EMAIL = "seoghyeonbag36@gmail.com";

export type QnaRoute = { view: "list" } | { view: "new" } | { view: "question"; id: string };

/** `#qna` 목록 · `#qna/new` 질문 쓰기 · `#qna/<id>` 질문 하나. Q&A 주소가 아니면 null(알 수 없는 꼬리는 목록으로). */
export function qnaRoute(hash: string): QnaRoute | null {
  if (hash === QNA_HASH) return { view: "list" };
  if (!hash.startsWith(`${QNA_HASH}/`)) return null;
  const rest = hash.slice(QNA_HASH.length + 1);
  if (rest === "new") return { view: "new" };
  return /^[A-Za-z0-9_-]{1,64}$/.test(rest) ? { view: "question", id: rest } : { view: "list" };
}

export const isQnaHash = (hash: string) => qnaRoute(hash) !== null;

export interface QnaSummary {
  id: string;
  /** 올린 날(YYYY-MM-DD · 한국 날짜) */
  date: string;
  /** 비밀글이고 내 글이 아니면 null — 화면은 「비밀글입니다」 */
  title: string | null;
  secret: boolean;
  mine: boolean;
  answered: boolean;
}

export interface QnaList {
  items: QnaSummary[];
  /** false = 게시판 표(DB 마이그레이션 f2a3b4c5d6e7)가 아직 없다 — 「준비 중 · 그동안은 이메일로」 */
  ready: boolean;
  total: number;
  page: number;
  per_page: number;
}

export interface QnaQuestion {
  id: string;
  date: string;
  title: string;
  /** 문단 */
  body: string[];
  secret: boolean;
  mine: boolean;
  answered: boolean;
  /** 운영자 답변 문단 — 빈 목록이면 아직 답변이 없다 */
  answer: string[];
  answer_date: string | null;
}

/** 관리자 화면 한 줄 — 비밀글도 본문까지, 답변은 고치기 좋게 원문 그대로 */
export interface QnaAdminQuestion {
  id: string;
  date: string;
  title: string;
  body: string[];
  secret: boolean;
  answered: boolean;
  answer: string;
  answer_date: string | null;
}

export interface QnaAdminList {
  /** 답변 대기가 먼저, 그 안에서 최근 것이 위 */
  items: QnaAdminQuestion[];
  ready: boolean;
  waiting: number;
  total: number;
}

export const QNA_ANSWER_RULE_MESSAGE = "「중개」는 「중개를 하지 않습니다」처럼 부정문으로만 쓸 수 있습니다(직거래 연결 규칙).";

/** 답변 저장 전 문구 검사(서버도 같은 판정 · 질문은 이용자 글이라 보지 않는다) — 걸리면 이유 한 줄, 아니면 null */
export function answerWordingProblem(text: string): string | null {
  return brokerageWordingOk(text) ? null : QNA_ANSWER_RULE_MESSAGE;
}

/* ── 로그인하고 돌아오기 ─────────────────────────────────────────────────────
 * 질문 쓰기는 로그인한 사람만이다. 「로그인하고 질문하기」를 누르면 돌아올 주소를 탭 저장소에 남기고 #login 으로 간다 —
 * 이메일 · 구글은 같은 페이지에서(pages/Home), 네이버 · 카카오는 페이지를 떠났다 돌아와서(pages/SocialCallback) 이 주소로 돌아온다.
 * 가장 나중에 누른 로그인이 이긴다 — 흐름(5판)이 남긴 할 일(flow/context.rememberResume)은 여기서 지운다. */

const RETURN_KEY = "placeos.qna.return.v1";
/** 이보다 오래된 돌아오기는 버린다 — 어제 누른 「로그인하고 질문하기」가 오늘 로그인을 가로채면 안 된다 */
const RETURN_TTL_MS = 15 * 60 * 1000;

export function rememberQnaReturn(hash: string = QNA_NEW_HASH): void {
  forgetResume();
  try {
    window.sessionStorage.setItem(RETURN_KEY, JSON.stringify({ hash, at: Date.now() }));
  } catch { /* 탭 저장소가 막혀 있으면 로그인 뒤 첫 화면에서 Q&A 를 다시 누르면 된다 */ }
}

/** 남긴 돌아오기를 꺼낸다(한 번만 — 꺼내면 지운다). Q&A 주소가 아니거나 오래됐으면 null */
export function takeQnaReturn(): string | null {
  try {
    const raw = window.sessionStorage.getItem(RETURN_KEY);
    window.sessionStorage.removeItem(RETURN_KEY);
    const v = raw ? JSON.parse(raw) : null;
    if (!v || typeof v.hash !== "string" || typeof v.at !== "number" || Date.now() - v.at > RETURN_TTL_MS) return null;
    return isQnaHash(v.hash) ? v.hash : null;
  } catch {
    return null;
  }
}
