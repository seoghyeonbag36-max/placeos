/**
 * 랜딩 안의 쪽 앵커(절 id) — App.tsx 의 LANDING_HASHES 가 이 목록으로 「로그인했어도 랜딩」을 정한다(2026-12-11 · 12-19 시안 반영으로 늘었다).
 * 여기에 없는 해시는 로그인한 사람에게 지도 작업 화면을 연다 — 절을 더하면 여기에도 더한다(Landing.test 가 문서의 쪽 링크와 대조한다).
 * main 은 「본문으로 건너뛰기」의 도착점이다.
 */
export const LANDING_ANCHORS = ["main", "service", "explore", "cost", "feasibility", "data", "process", "how", "owners", "limits"] as const;

/** 머리 · 바닥의 절 메뉴 여섯(시안 그대로) — 순서가 화면 순서다. id 는 위 LANDING_ANCHORS 안에 있어야 한다 */
export const NAV_ITEMS = [
  { id: "service", label: "서비스" },
  { id: "explore", label: "상권 탐색" },
  { id: "cost", label: "입점 비용" },
  { id: "feasibility", label: "사업성 검증" },
  { id: "data", label: "데이터" },
  { id: "process", label: "이용 방법" },
] as const satisfies ReadonlyArray<{ id: (typeof LANDING_ANCHORS)[number]; label: string }>;
