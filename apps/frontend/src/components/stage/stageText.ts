/** 무대에 적는 짧은 글 — 층 이름 · 시각 · 빈 층 요약 · 말풍선 자리(2026-12-24) */
import type { FloorVacancyUnit, TwinFloorStatus } from "@/lib/api";
import type { VacancyMark } from "@/lib/vacancyMarks";

export const SEASONS = [{ label: "봄가을", day: 80 }, { label: "여름", day: 172 }, { label: "겨울", day: 355 }] as const;

/** 지도와 3D 의 자료 출처 — 이용 조건(ODbL)이라 그림을 보이는 동안 늘 적는다 */
export const CREDIT = "© OpenStreetMap 기여자 · Overture Maps";

export const floorName = (lv: number) => (lv < 0 ? `지하 ${-lv}층` : `${lv}층`);

const STATUS_TEXT: Record<TwinFloorStatus, string> = {
  vacant_confirmed: "빈 층", vacant_probable: "빈 층 추정", occupied: "영업 중", uncertain: "판정 보류", noncom: "상가 아님", unknown: "자료 없음",
};
export const floorText = (lv: number, status: TwinFloorStatus) => `${floorName(lv)}, ${STATUS_TEXT[status]}`;

/** 15.25 → 「오후 3시 15분」 */
export function clockText(h: number): string {
  const H = Math.floor(h + 1e-6), m = Math.round((h - H) * 60);
  return `${H < 12 ? "오전" : "오후"} ${H % 12 || 12}시${m ? ` ${m}분` : ""}`;
}

/** 「1층, 3층 비어 있음(추정)」 — 확정이 하나라도 있으면 (추정)을 붙이지 않고, 넷이 넘으면 층수로 줄인다 */
export function vacantText(units: readonly Pick<FloorVacancyUnit, "floor" | "certainty">[]): string {
  const levels = [...new Set(units.map((u) => u.floor))].sort((a, b) => a - b);
  const guess = units.every((u) => u.certainty !== "confirmed") ? "(추정)" : "";
  return `${levels.length > 4 ? `${levels.length}개 층` : levels.map(floorName).join(", ")} 비어 있음${guess}`;
}

/** 빈 층을 가리킬 때의 말 — 숫자 딱지면 묶음의 빈 층 수, 건물이면 이름과 층. 지도와 3D 가 같이 쓴다 */
export function vacancyTip(marks: readonly VacancyMark[], units: readonly FloorVacancyUnit[] | undefined): [title: string, text: string] {
  if (marks.length > 1) return [`빈 층 ${marks.reduce((n, m) => n + m.levels.length, 0)}곳`, `건물 ${marks.length}동, 누르면 가까이 봐요`];
  return [units?.[0]?.n ?? "", vacantText(units ?? [])];
}

/** 말풍선에 적는다 — 건물 이름은 대장에서 온 남의 글이라 글로만 넣는다 */
export function writeTip(tip: HTMLElement, [title, text]: readonly [string, string]): void {
  const b = document.createElement("b"), s = document.createElement("span");
  b.textContent = title;
  s.textContent = text;
  tip.replaceChildren(b, s);
}

/** 말풍선을 가리킨 자리 오른쪽 아래에 — 무대 밖으로 나가지 않게 */
export function placeTip(tip: HTMLElement, host: HTMLElement, x: number, y: number): void {
  const inside = (v: number, size: number, room: number) => Math.max(8, Math.min(v, room - size - 8));
  tip.style.transform = `translate(${inside(x + 14, tip.offsetWidth, host.clientWidth)}px,${inside(y + 16, tip.offsetHeight, host.clientHeight)}px)`;
}
