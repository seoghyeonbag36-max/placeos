/**
 * 입장(역할) — 건물주인지 창업자인지(2026-11-30 · 화면설계서 7판 R0).
 *
 * 랜딩 「시작하기」가 연 역할 선택 쪽(`#/role`)에서 한 번 고른다. 이 브라우저에만 남고(계정과 무관 · 개인정보 아님) 서버로 가지 않는다.
 * 쓰는 곳은 둘뿐이다: 로그인한 건물주가 빈 주소로 오면 건물주 화면(`#/owner`)이 첫 화면이 되는 것 · 「역할 바꾸기」가 지금 값을 보이는 것.
 * 모르는 값이 들어 있으면(손으로 고친 저장소) 없는 것으로 본다 — 지어내 채우지 않는다.
 */
export type Role = "owner" | "founder";

export const ROLE_KEY = "placeos.role.v1";

export function loadRole(): Role | null {
  try {
    const raw = window.localStorage.getItem(ROLE_KEY);
    return raw === "owner" || raw === "founder" ? raw : null;
  } catch { return null; }
}

export function saveRole(role: Role): void {
  try { window.localStorage.setItem(ROLE_KEY, role); } catch { /* 저장소가 막혀 있어도 이번 방문은 이어 간다 */ }
}
