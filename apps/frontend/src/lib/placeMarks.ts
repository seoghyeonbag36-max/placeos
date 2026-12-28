/**
 * 자리마다 이 브라우저에만 남기는 표시 둘(2026-12-26 서비스 보고서 추가 1 · 3) — 서버로 보내지 않는다.
 *
 * - `contractMarks` 「계약하기 전에 확인할 것」에서 표시한 항목. 서류를 떼고 구청 · 건물주에게 묻는 일은 며칠에 걸친다.
 * - `visitMarks` 「직접 가 보셨나요?」에 누른 답과 달 — 같은 층을 두 번 세지 않는다(서버는 합계만 알아 누가 눌렀는지 모른다).
 * 「처음부터」 · 로그아웃 · 계정 바꾸기는 흐름의 답과 같이 지운다(공용 PC).
 */
function marks(key: string) {
  const read = (): Record<string, unknown> => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(key) ?? "{}");
      return saved && typeof saved === "object" && !Array.isArray(saved) ? saved as Record<string, unknown> : {};
    } catch { return {}; }
  };
  return {
    load(place: string): string[] {
      const list = read()[place];
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
    },
    save(place: string, list: string[]): void {
      try { window.localStorage.setItem(key, JSON.stringify({ ...read(), [place]: list })); } catch { /* 저장소가 막혀 있어도 이번 화면은 이어 간다 */ }
    },
    clear(): void {
      try { window.localStorage.removeItem(key); } catch { /* 지울 것이 없다 */ }
    },
  };
}

/** 자리 = `건물 id:층`(고르지 않았으면 빈 글자) → 표시한 항목 */
export const contractMarks = marks("placeos.contract.v1");
/** 자리 = 빈 층 id(`vfu-지번-층`) → [답, 「2026-12」] */
export const visitMarks = marks("placeos.visits.v1");
export function clearPlaceMarks(): void { contractMarks.clear(); visitMarks.clear(); }
