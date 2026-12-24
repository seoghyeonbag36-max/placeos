/**
 * R4 자리 상세 — 같은 업종 폐업 이력(2026-12-24 사용자 지시 · `GET /buildings/{id}/closures`).
 *
 * 사실만 적는다. 폐업은 실패와 같지 않고 닫은 이유는 자료에 없으므로, 점수나 「피할 자리」 같은 판정을 만들지 않는다.
 * 인허가 기록은 지번 단위라 같은 땅의 다른 건물일 수 있다. 주소에 층이 적힌 것만 「이 층」인지 가른다.
 * 폐업 기록을 모으지 않은 업종(`kinds` 가 빔)과 지번 자료가 없는 곳(404)은 「폐업 없음」이 아니라 「자료 없음」이다.
 */
import type { BuildingClosures } from "@/lib/api";
import { httpStatus, useFlowData, useLoad } from "./data";
import { floorText } from "./spaces";
import { Badge, Details, TextButton } from "./ui";

const SHOWN = 5;
const month = (date: string) => date.slice(0, 7).replace("-", ".");

function Rows({ rows, floor }: { rows: BuildingClosures["rows"]; floor: number }) {
  return (
    <ul className="fl-facts">
      {rows.map((r, i) => (
        <li key={i}>
          <b>{r.name || "이름 없음"}</b>{r.business && ` ${r.business}`}{" "}
          <span className="fl-muted">{month(r.opened)} ~ {month(r.closed)} · {r.floors.length ? r.floors.map(floorText).join(" · ") : "층 모름"}</span>
          {r.floors.includes(floor) && <> <Badge tone="obs">이 층</Badge></>}
        </li>
      ))}
    </ul>
  );
}

export function ClosureCard({ buildingId, floor, industry, item }: { buildingId: string; floor: number; industry: string; item: string | null }) {
  const data = useFlowData();
  const load = useLoad(`closures:${buildingId}:${item ?? industry}`, () => data.closures(buildingId, industry, item));
  if (load.status === "loading") return <p className="fl-note" role="status">인허가 기록에서 폐업한 가게를 찾는 중…</p>;
  if (load.status === "error") {
    return httpStatus(load.error) === 404
      ? <p className="fl-note">이 지번의 폐업 기록 자료가 없어요. 폐업이 없었다는 뜻은 아니에요.</p>
      : <p className="fl-note">폐업 기록을 불러오지 못했어요. <TextButton onClick={load.retry}>다시 시도</TextButton></p>;
  }
  const { as_of, years, kinds, rows, others } = load.data;
  if (!kinds.length) return <p className="fl-note">이 업종은 폐업 기록 자료가 없어요. 폐업이 없었다는 뜻은 아니에요.</p>;
  const here = rows.filter((r) => r.floors.includes(floor));
  const unknown = rows.filter((r) => !r.floors.length).length;
  const sorted = [...here, ...rows.filter((r) => !here.includes(r))];
  const what = kinds.join(" · ");
  return (
    <section className="fl-usecheck" aria-label="같은 업종 폐업 이력">
      <p className="fl-usecheck-head">
        {rows.length ? `최근 ${years}년 동안 이 지번에서 ${what} ${rows.length}곳이 문을 닫았어요.` : `최근 ${years}년 동안 이 지번에서 문을 닫은 ${what} 기록이 없어요.`}
      </p>
      {rows.length > 0 && <>
        <p className="fl-note">이 층 {here.length}곳 · 다른 층 {rows.length - here.length - unknown}곳 · 층 모름 {unknown}곳</p>
        <Rows rows={sorted.slice(0, SHOWN)} floor={floor} />
        {sorted.length > SHOWN && <Details summary={`나머지 ${sorted.length - SHOWN}곳 보기`}><Rows rows={sorted.slice(SHOWN)} floor={floor} /></Details>}
      </>}
      {others > 0 && <p className="fl-note">같은 지번에서 다른 업종은 {others}곳이 문을 닫았어요.</p>}
      <p className="fl-note">폐업이 실패라는 뜻은 아니에요. 닫은 이유는 자료에 없어요. 지번 단위 기록이라 같은 땅의 다른 건물일 수도 있어요.</p>
      <p className="fl-source">지방행정 인허가정보 · {as_of} 기준</p>
    </section>
  );
}
