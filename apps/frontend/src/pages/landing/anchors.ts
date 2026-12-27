/**
 * 랜딩 안의 쪽 앵커(절 id) — App.tsx 의 LANDING_HASHES 가 이 목록으로 「로그인했어도 랜딩」을 정한다(2026-12-11 · 12-19 시안 반영으로 늘었다).
 * 여기에 없는 해시는 로그인한 사람에게 지도 작업 화면을 연다 — 절을 더하면 여기에도 더한다(Landing.test 가 문서의 쪽 링크와 대조한다).
 * main 은 「본문으로 건너뛰기」의 도착점이다.
 * 2026-12-20: 시안의 #cost(입점 비용 계산) · #feasibility(사업성 검증)는 화면에서 숨긴 옛 Posting 계산이라 뺐고,
 * 그 자리에 지금 제공하는 #vacancy(빈 자리 확인 · Page) · #proposal(입점 희망서 · Proposal)을 넣었다(사용자 지시).
 * 같은 날 뒤: #service(01 서비스 · 세 질문)는 #how(PPPP 질문 · 보존 규칙)와 같은 세 질문이라 절째 지웠다(사용자 지시 「둘 중 하나를 지워」).
 */
export const LANDING_ANCHORS = ["main", "explore", "vacancy", "proposal", "data", "process", "how", "owners", "limits"] as const;

/** 머리 · 바닥의 절 메뉴 다섯 — 순서가 화면 순서다. id 는 위 LANDING_ANCHORS 안에 있어야 한다 */
export const NAV_ITEMS = [
  { id: "explore", label: "상권 탐색" },
  { id: "vacancy", label: "빈 자리" },
  { id: "proposal", label: "입점 희망서" },
  { id: "data", label: "데이터" },
  { id: "process", label: "이용 방법" },
] as const satisfies ReadonlyArray<{ id: (typeof LANDING_ANCHORS)[number]; label: string }>;
