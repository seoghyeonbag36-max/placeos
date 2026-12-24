/**
 * 층마다의 상태(2026-12-24) — 목록 줄의 층 더미와 고른 건물의 층 표가 같이 쓴다.
 *
 * 이미 받은 자료로만 정한다(새 요청 없음): 빈 층은 층 매물(확정 · 추정), 나머지는 `placeFloors` 규칙값이다.
 * 규칙으로는 비었는데 매물 목록에 없는 층은 「판정 보류」다 — 오른쪽 3D(`/twin` 의 status)와 같은 읽기.
 */
import type { RentListing } from "@/lib/api";
import { placeFloors, type ViewerBuilding } from "./buildingFloors";

export type FloorState = "confirmed" | "probable" | "occupied" | "uncertain" | "noncom" | "unknown";
const QUIET_TEXT: Record<Exclude<FloorState, "confirmed" | "probable">, string> = {
  occupied: "영업 중", uncertain: "판정 보류", noncom: "상가 아님", unknown: "자료 없음",
};
export type Floors = Pick<ViewerBuilding, "floors" | "comFloors" | "occFloors" | "unknownN">;
type Vacant = Pick<RentListing, "floor" | "certainty">;

/** 1층부터 맨 위까지의 상태. 층수를 모르면(0) 빈 층이 있는 층까지만 */
export function floorStates(b: Floors, vacant: readonly Vacant[]): FloorState[] {
  const top = Math.max(b.floors ?? 0, ...vacant.map((v) => v.floor), 0);
  const kinds = placeFloors({ name: "", capacity: 0, active: 0, ...b }, Math.max(1, top));
  return Array.from({ length: top }, (_, i) => {
    const hit = vacant.find((v) => v.floor === i + 1), kind = kinds?.[i];
    return hit ? hit.certainty : kind === "vacant" ? "uncertain" : kind ?? "unknown";
  });
}

const INK = { confirmed: "v", probable: "p" } as Record<string, string>;
/** 층 상태 → `MiniFloors` 의 글자 줄 */
export const floorCode = (states: readonly FloorState[]) => states.map((s) => INK[s] ?? ".").join("");

export type Row = { key: string; label: string; ground?: boolean; listing?: RentListing; text?: string; look?: boolean };
/** 맨 위층부터 세운 줄. 층이 많은 건물은 빈 층이 아닌 이웃 층을 한 줄로 묶는다 */
export function floorRows(b: Floors, listings: readonly RentListing[], looked: number | null): Row[] {
  const states = floorStates(b, listings), rows: Row[] = [], fold = states.length > 9;
  const at = (lv: number) => listings.filter((x) => x.floor === lv);
  const vacantRow = (x: RentListing): Row => ({ key: x.id, label: x.floor_label, listing: x });
  for (let i = states.length - 1; i >= 0; i--) {
    const here = at(i + 1);
    if (here.length) { rows.push(...here.map(vacantRow)); continue; }
    let j = i;
    while (j > 0 && !at(j).length) j--;
    if (!fold || i - j < 2) { rows.push({ key: `f${i + 1}`, label: `${i + 1}F`, text: QUIET_TEXT[states[i] as "unknown"], look: looked === i + 1 }); continue; }
    const count = new Map<string, number>();
    for (let k = j; k <= i; k++) { const t = QUIET_TEXT[states[k] as "unknown"]; count.set(t, (count.get(t) ?? 0) + 1); }
    rows.push({ key: `f${j + 1}`, label: `${j + 1}~${i + 1}F`, look: looked != null && looked > j && looked <= i + 1,
      text: [...count].map(([t, c]) => (count.size > 1 ? `${t} ${c}개 층` : t)).join(", ") });
    i = j;
  }
  if (rows.length) rows[rows.length - 1].ground = true;
  return [...rows, ...listings.filter((x) => x.floor < 0).sort((p, q) => q.floor - p.floor).map(vacantRow)];
}
