/**
 * 건물을 층으로 보이는 두 모양(2026-12-24 「예시 그대로」) — 목록 줄의 작은 층 더미와, 고른 건물의 층 표.
 * 층마다의 상태를 정하는 규칙은 floorStates.ts 다.
 */
import { Fragment, memo } from "react";
import type { RentListing } from "@/lib/api";
import { floorRows, type Floors } from "./floorStates";
import "./FloorStack.css";

const H = 40, SLOTS = 14;
/** 목록 줄의 층 더미 — `code` 는 1층부터 v(빈 층) · p(추정) · 점(그 밖). 14층이 넘으면 이웃 층을 묶되 빈 층을 남긴다 */
export const MiniFloors = memo(function MiniFloors({ code, below = "", some = "" }: {
  code: string; below?: string;
  /** 빈 층이 있는데 어느 층인지 모르는 건물 — 층마다 칠하지 않고 전체를 옅게 둔다 */
  some?: "" | "v" | "p";
}) {
  const n = Math.min(code.length, SLOTS) || 1, pitch = Math.min(5.5, (H - below.length * 4) / n), bar = Math.max(1.5, pitch - 1.5);
  const slots = Array.from({ length: n }, (_, i) => {
    const part = code.slice(Math.floor((i * code.length) / n), Math.floor(((i + 1) * code.length) / n) || 1);
    return part.includes("v") ? "v" : part.includes("p") ? "p" : ".";
  });
  const base = H - below.length * 4, path = (k: string) => slots.map((s, i) => (s === k ? `M.5 ${(base - i * pitch - bar).toFixed(1)}h23v${bar.toFixed(1)}h-23z` : "")).join("")
    + [...below].map((s, i) => (s === k ? `M.5 ${base + 1.5 + i * 4}h23v2.5h-23z` : "")).join("");
  return <svg className={"minifl" + (some ? ` is-some-${some}` : "")} viewBox={`0 0 24 ${H}`} width="24" height={H} aria-hidden="true" focusable="false">
    <path className="mf-o" d={path(".")} />
    <path className="mf-p" d={path("p")} />
    <path className="mf-v" d={path("v")} />
    {below && <path className="mf-g" d={`M0 ${base + .2}h24`} />}
  </svg>;
});
const ko = (v: number) => v.toLocaleString("ko-KR");
/** 고른 건물의 층 표 — 빈 층(연두)에만 고르기 · 금액 · 저장이 있다. 금액은 추정이다(표 머리와 아래 안내가 말한다) */
export default function FloorTable({ name, building, listings, chosenId, looked, disabled, isSaved, saveFull, onChoose, onSave, fit, note }: {
  name: string; building: Floors; listings: readonly RentListing[];
  chosenId: string | null;
  /** 오른쪽 3D 에서 보고 있는 층(빈 층이 아닐 수 있다) */
  looked: number | null;
  disabled: boolean;
  isSaved: (x: RentListing) => boolean; saveFull: boolean;
  onChoose: (x: RentListing) => void; onSave: (x: RentListing) => void;
  /** 찾는 자리와 견준 한 줄(창업자 흐름 · 2026-12-24) — 없으면 아무것도 안 그린다 */
  fit?: (x: RentListing) => string | null;
  /** 그 층 바로 아래 한 줄 — 방문자 확인(2026-12-27). 확정 · 추정 표시는 그대로 두고 따로 적는다 */
  note?: (x: RentListing) => string;
}) {
  return <table className="floor-table">
    <caption className="sr-only">{name} 층별 상태</caption>
    <thead><tr><th><span className="sr-only">입점 희망서에 넣을 층</span></th><th>층</th><th>면적</th><th>월 임대료</th><th><span className="sr-only">후보</span></th></tr></thead>
    <tbody>{floorRows(building, listings, looked).map(({ key, label, ground, listing: x, text, look }) => {
      const below = x && note?.(x);
      return x ? <Fragment key={key}><tr className={"is-vacant" + (x.certainty === "probable" ? " is-probable" : "") + (chosenId === x.id ? " is-chosen" : "") + (ground && !below ? " is-ground" : "")} onClick={() => { if (!disabled) onChoose(x); }}>
        <td><input type="radio" name={`floor-${x.building_id}`} checked={chosenId === x.id} disabled={disabled} aria-label={`${label} 고르기`} onChange={() => onChoose(x)} /></td>
        <th scope="row">{label}{fit && fit(x) && <small className="ft-fit">{fit(x)}</small>}</th>
        <td className="ft-area"><span className="num">{ko(x.area_py)}평</span>{x.certainty === "probable" && <i title="층 미상 점포가 다른 층에 있으면 빈다">빈 층 추정</i>}<small className="num">평당 {ko(x.rent_per_pyeong)}만</small></td>
        <td className="num"><b>{ko(x.monthly_rent)}만원</b></td>
        <td><button type="button" aria-label={`${name} ${label} 후보 ${isSaved(x) ? "해제" : "저장"}`} aria-pressed={isSaved(x)} disabled={disabled || (saveFull && !isSaved(x))}
          onClick={(e) => { e.stopPropagation(); onSave(x); }}>{isSaved(x) ? "저장됨" : "층 저장"}</button></td>
      </tr>{below && <tr className={"is-note" + (ground ? " is-ground" : "")}><td /><td colSpan={4}>{below}</td></tr>}</Fragment>
      : <tr key={key} className={"is-quiet" + (look ? " is-looked" : "") + (ground ? " is-ground" : "")}><td /><th scope="row">{label}</th><td colSpan={3}>{text}</td></tr>;
    })}</tbody>
  </table>;
}
