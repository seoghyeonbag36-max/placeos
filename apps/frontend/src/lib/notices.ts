/**
 * 공지사항 목록 — 2026-12-11 사용자 지시 「고객센터란 옆에 공지사항란 설정」.
 * 랜딩 머리의 「고객센터」 옆 「공지사항」(NOTICE_HASH)이 이 목록을 읽는다(`pages/Notices`).
 *
 * 가벼운 대안 먼저(2026-10-05): 서버 · DB · 관리자 화면 없이 이 파일 하나가 단일 출처다 —
 * 공지를 더하려면 NOTICES 맨 위에 한 건을 적고 배포한다. 받는 개인정보가 없는 읽기 전용 목록이다.
 *
 * 적는 규칙
 * - 사실만 쓴다: 배포된 변경 · 이미 공개한 약속(랜딩 · 고객센터 · 처리방침에 있는 말)만. 날짜 약속 · 수치 약속을 새로 만들지 않는다.
 * - date 는 공지를 올린 날이다(YYYY-MM-DD) — 지난 일을 그날 날짜로 거슬러 올리지 않는다.
 * - 「중개」는 부정문으로만 쓴다(직거래 연결 규칙).
 * - Plan 을 화면에서 숨긴 동안(`screenFlags.PLAN_ON_SCREEN = false`) 공지에 Plan 을 쓰지 않는다(2026-12-01 결정).
 * 마지막 두 규칙은 가드가 본다 — pages/Notices.test.tsx
 */

export const NOTICE_HASH = "#notice";

export type NoticeTag = "안내" | "업데이트" | "점검";

export interface Notice {
  id: string;
  /** 올린 날(YYYY-MM-DD) */
  date: string;
  tag: NoticeTag;
  title: string;
  /** 문단 */
  body: string[];
  /** 맨 위에 고정 */
  pinned?: boolean;
}

export const NOTICES: readonly Notice[] = [
  {
    id: "pilot-terms",
    date: "2026-12-11",
    tag: "안내",
    pinned: true,
    title: "시범 운영 중입니다 — 결제 없이 쓰고, 수수료를 받지 않습니다",
    body: [
      "지금은 시범 운영 중이라 결제 없이 쓸 수 있습니다. 요금은 아직 정해지지 않았고, 정해지기 전에는 결제를 요구하지 않습니다.",
      "PlaceOS 는 부동산 중개를 하지 않으며 중개보수 · 성사 수수료를 받지 않습니다. 계약은 건물주와 창업자가 직접 합니다.",
    ],
  },
  {
    id: "landing-signed-in",
    date: "2026-12-11",
    tag: "업데이트",
    title: "로그인해도 첫 화면이 같습니다",
    body: [
      "구글 · 네이버 · 카카오 어느 계정으로 로그인해도 첫 화면은 로그인 전과 같은 소개 화면입니다.",
      "로그인하면 위쪽 「로그인」 자리에 「내 정보」가, 「이미 계정이 있어요」 자리에 「이어서 하기」가 보입니다. 「이어서 하기」를 누르면 하던 곳으로 갑니다 — 건물주로 시작했다면 「내 건물」, 그 밖에는 홈입니다.",
    ],
  },
  {
    id: "notice-open",
    date: "2026-12-11",
    tag: "안내",
    title: "공지사항을 엽니다",
    body: [
      "PlaceOS 의 바뀐 점과 점검 안내를 이곳에 올립니다.",
      "궁금한 점은 고객센터의 자주 묻는 것을 보거나 이메일로 문의해 주세요.",
    ],
  },
];

/** 고정 공지가 먼저, 그다음 올린 날이 최근인 순서 — 같은 날이면 이 파일에 적은 순서(위가 먼저)를 지킨다. */
export function sortedNotices(list: readonly Notice[] = NOTICES): Notice[] {
  return list
    .map((n, i) => ({ n, i }))
    .sort((a, b) => Number(!!b.n.pinned) - Number(!!a.n.pinned) || b.n.date.localeCompare(a.n.date) || a.i - b.i)
    .map(({ n }) => n);
}

/** 2026-12-11 → 2026.12.11 */
export function formatNoticeDate(date: string): string {
  return date.split("-").join(".");
}
