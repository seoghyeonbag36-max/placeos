/**
 * 공지사항 — 2026-12-11 사용자 지시 「고객센터란 옆에 공지사항란 설정」 → 같은 날 「공지사항은 홈페이지 관리자, 운영자만 작성 가능하게끔」.
 *
 * - 읽기: 랜딩 머리 「고객센터」 옆 「공지사항」(NOTICE_HASH) → `pages/Notices` 가 서버 목록(GET /api/v1/notices)을 읽는다 — 누구나 · 로그인 없이.
 * - 쓰기 · 고치기 · 지우기: 관리자 콘솔(#admin)의 공지 칸(`pages/AdminNotices`)에서만. 서버가 관리자 토큰(X-Admin-Token · ADMIN_TOKEN)을 본다.
 * - 공지 표가 아직 없는 DB(마이그레이션 e1f2a3b4c5d6 은 수동)에서는 서버가 기본 공지 세 건을 주고(source "seed") 쓰기는 「준비 중」(503)이다.
 * → docs/decision-notices-admin-only-2026-12-11.md
 *
 * 적는 규칙(관리자 칸이 저장 전에 `noticeWordingProblem` 으로 본다 · 「중개」 규칙은 서버도 본다)
 * - 사실만 쓴다: 배포된 변경 · 이미 공개한 약속(랜딩 · 고객센터 · 처리방침에 있는 말)만. 날짜 약속 · 수치 약속을 새로 만들지 않는다.
 * - 올린 날은 서버가 정한다(한국 날짜 · 고쳐도 그대로) — 지난 일을 그날 날짜로 거슬러 올리지 않는다.
 * - 「중개」는 부정문으로만 쓴다(직거래 연결 규칙).
 * - Plan 을 화면에서 숨긴 동안(`screenFlags.PLAN_ON_SCREEN = false`) 공지에 Plan 을 쓰지 않는다(2026-12-01 결정).
 */
import { PLAN_ON_SCREEN } from "@/lib/screenFlags";

export const NOTICE_HASH = "#notice";

export const NOTICE_TAGS = ["안내", "업데이트", "점검"] as const;
export type NoticeTag = (typeof NOTICE_TAGS)[number];
/** 서버 schemas/notice 와 같은 한도 */
export const NOTICE_TITLE_MAX = 80;
export const NOTICE_BODY_MAX = 2000;

export interface Notice {
  id: string;
  /** 올린 날(YYYY-MM-DD · 한국 날짜) */
  date: string;
  tag: NoticeTag;
  title: string;
  /** 문단 */
  body: string[];
  /** 맨 위에 고정 */
  pinned?: boolean;
}

/** 고정 공지가 먼저, 그다음 올린 날이 최근인 순서 — 같은 날이면 받은 순서(서버: 나중에 올린 것이 위)를 지킨다. */
export function sortedNotices(list: readonly Notice[]): Notice[] {
  return list
    .map((n, i) => ({ n, i }))
    .sort((a, b) => Number(!!b.n.pinned) - Number(!!a.n.pinned) || b.n.date.localeCompare(a.n.date) || a.i - b.i)
    .map(({ n }) => n);
}

/** 2026-12-11 → 2026.12.11 */
export function formatNoticeDate(date: string): string {
  return date.split("-").join(".");
}

// 서버 services/notices.brokerage_wording_ok 와 같은 규칙 — 「중개」가 든 문장마다 같은 문장에 부정 표현이 있어야 한다.
const SENTENCE = /[.!?。\n]+/;
const NEGATION = ["않", "아니", "아닙"];
const PLAN_WORD = /\bplan\b|플랜/i;

export const BROKERAGE_RULE_MESSAGE = "「중개」는 「중개를 하지 않습니다」처럼 부정문으로만 쓸 수 있습니다(직거래 연결 규칙).";
export const PLAN_HIDDEN_MESSAGE = "Plan 을 화면에서 숨긴 동안에는 공지에 Plan 을 쓰지 않습니다(2026-12-01 결정).";

/** 「중개」가 든 문장마다 부정 표현이 있나 — 공지와 Q&A 답변(lib/qna)이 같이 쓴다(서버도 같은 판정). */
export function brokerageWordingOk(text: string): boolean {
  return !text.split(SENTENCE).some((s) => s.includes("중개") && !NEGATION.some((n) => s.includes(n)));
}

/** 저장 전 문구 검사 — 걸리면 그 이유 한 줄, 아니면 null. */
export function noticeWordingProblem(...texts: string[]): string | null {
  for (const text of texts) {
    if (!brokerageWordingOk(text)) return BROKERAGE_RULE_MESSAGE;
    if (!PLAN_ON_SCREEN && PLAN_WORD.test(text)) return PLAN_HIDDEN_MESSAGE;
  }
  return null;
}
