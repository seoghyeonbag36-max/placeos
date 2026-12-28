// PlaceOS 디자인 토큰 — 색상 (단일 출처)
// 네이버 호환: green은 네이버 연동 맥락에만, brand(teal)는 PlaceOS 고유 기능.
export const colors = {
  naver: { green: "#03C75A", greenPressed: "#02B350", greenSoft: "#E6F8EE" },
  brand: { primary: "#0EA5B7", primaryPressed: "#0B8294", soft: "#E6F7F9" },
  // PPPP 트랙 색 (2026-12-24 사용자 결정 — docs/decision-track-vacancy-colors-2026-12-24.md) —
  // 파랑 · 노랑 · 장미. 공실이 연두 하나만 쓰면서 비운 자리다(종전 넷은 242~332도 한 구간에 몰려 서로 닮았다).
  //   base 글자 · 링크 · 가는 선 / pressed 누를 때 / mark 면(레일 표시 · 진행 막대 · 패널 위 띠) / tint 고른 단추 바탕 / soft 옅은 바탕
  // base 는 surface(#FFFFFF) · bg(#F2F4F6) · 자기 soft 위에서, 숲색(action)은 tint · mark 위에서 AA 4.5:1 을 넘는다.
  // ⚠ mark · tint 는 글자색으로 쓰지 않는다(흰 바탕 대비 부족). 값은 styles/tokens.css · design/tokens/tokens.json 과 같아야 한다(trackColors.test.ts).
  track: {
    platform: { base: "#1B71BC", pressed: "#165A96", mark: "#5DAAF5", tint: "#B8DAFE", soft: "#EFF6FF" },
    page:     { base: "#8A6200", pressed: "#6E4E00", mark: "#E6A92F", tint: "#FDDB98", soft: "#FFF7E8" },
    // 레일 키 posting 의 이름은 Plan 이다(지금은 감춘 화면 — lib/screenFlags). base · pressed · soft 는 종전 값 그대로
    posting:  { base: "#A23C9F", pressed: "#863284", mark: "#D18CCF", tint: "#F0C4EE", soft: "#FBF0FB" },
    program:  { base: "#B62B5C", pressed: "#95224A", mark: "#EE7E9A", tint: "#FFC1CE", soft: "#FEF2F4" },
    // Proposal(입점 희망서 · 2026-11-29) — 화면이 빠진 Program 과 같은 값
    proposal: { base: "#B62B5C", pressed: "#95224A", mark: "#EE7E9A", tint: "#FFC1CE", soft: "#FEF2F4" },
  },
  // 숲색 = 브랜드 — 로고 · 앞으로 가는 단추(「다음」 · 「3D 트윈으로 보기」, 어느 트랙에서나 같다) · PlaceOS 가 채워 준 칸(soft · line)(2026-12-24)
  action: { base: "#1D3B31", pressed: "#2A5245", soft: "#E4EEE8", line: "#C5D8CD" },
  // 실측 출처(R-ONE·대장) 색 — 출처 배지 (2026-09-13, 화면설계서 2판 §토큰). 추정 금액에는 쓰지 않는다(2026-12-24)
  source: { real: { base: "#0F7A55", soft: "#E3F5EE", line: "#B7E3D2" } },
  ink: "#1C2533",
  muted: "#6B7280",
  line: "#E3E9F2",
  surface: "#FFFFFF",
  bg: "#F4F7FB",
  // UI 보조 색 (2026-09-28 · 2차 hex 이관) — styles/tokens.css 의 같은 블록과 1:1.
  // pages/*.css 에 흩어져 있던 값을 그대로 이름만 붙였다(반올림·통합 없음).
  // ⚠ ui.danger 는 semantic.danger(#E03E36 · 증감·경고)와 다른 계열 — 오류 박스·문구용.
  ui: {
    textSecondary: "#5A6B85",
    textSubtle: "#626D7D",
    surfaceSunken: "#F1F4F8",
    surfaceSubtle: "#FAFBFC",
    navy: "#3A5A98",
    onAccent: "#FFFFFF",
    danger: { soft: "#FEF2F2", line: "#FECACA", text: "#B91C1C", ink: "#7F1D1D" },
    warn: { soft: "#FFF6EF", line: "#F5CFB0", ink: "#6E3410" },
    caution: { soft: "#FFF2E8", line: "#F5CFB0", ink: "#9A4A0A" },
    note: { soft: "#F4F5F1", line: "#D3D8CF", ink: "#56625C" },
    // 3차 이관 — inkAlt·lineAlt 는 대시보드 계열의 지역 ink/line(전역 ink·line 과 값이 다르다)
    inkAlt: "#1F2937",
    lineAlt: "#E5E7EB",
    textTertiary: "#626D7D",
    surfaceMuted: "#F6F7F9",
    blue: "#1B71BC",
  },
  // 공실 상태 색 (2026-12-24) — 건물 한 동 · 층 하나가 비었는지. 색이 있는 것은 빈 곳뿐이고 나머지는 무채색이다.
  // 확정은 꽉 찬 연두, 추정(probable)은 같은 연두 빗금(지도 면에는 빗금을 못 넣어 옅은 연두 + 점선). 연두는 글자색으로 쓰지 않는다.
  vacancyState: {
    confirmed: "#BCE04F", probable: "#E3F2BC", probableLine: "#66763A", line: "#16271D",
    partial: "#DDE6C2", high: "#D2E693", // 3분류가 없는 옛 자료의 부분공실 · 고공실 — 회색에서 연두로 가는 중간
    occupied: "#C3CCC2", occupiedLine: "#98A598",
    hold: "#F4F5F1", // 판정 보류 — occupiedLine 빗금을 얹는다
    noncom: "#DCE3EA", noncomLine: "#B4C0CC",
    unknown: "#FFFFFF", unknownLine: "#AEB8AE",
  },
  // 공실 비율 색 (낮음→높음 · 2026-12-24) — 상권 · 격자의 %. 상태가 아니라 많고 적음이라 한 색을 옅고 짙게 쓴다.
  vacancy: ["#EAF4CE", "#D0E889", "#A6C936", "#6F8F1E", "#3B4D0E"],
  semantic: { success: "#22B07D", warning: "#EFA50F", danger: "#E03E36", info: "#0EA5B7" },
} as const;
export type Colors = typeof colors;
// 트랙 키 — 레일 순서는 Platform → Page → Proposal → Plan(키 posting · 2026-11-29). program 은 화면이 빠졌지만 색 이름은 남았다.
export type TrackKey = keyof typeof colors.track;
