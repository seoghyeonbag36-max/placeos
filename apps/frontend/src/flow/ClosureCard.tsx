/**
 * R4 자리 상세 — 같은 업종 폐업 이력(2026-12-24 사용자 지시 · `GET /buildings/{id}/closures`).
 *
 * 사실만 적는다. 폐업은 실패와 같지 않고 닫은 이유는 자료에 없으므로, 점수나 「피할 자리」 같은 판정을 만들지 않는다.
 * 인허가 기록은 지번 단위라 같은 땅의 다른 건물일 수 있다. 주소에 층이 적힌 것만 「이 층」인지 가른다.
 * 폐업 기록을 모으지 않은 업종(`kinds` 가 빔)과 지번 자료가 없는 곳(404)은 「폐업 없음」이 아니라 「자료 없음」이다.
 */
import { useContext } from "react";
import { getBuildingClosures, type BuildingClosures } from "@/lib/api";
import { FlowDataContext, httpStatus, useLoad } from "./data";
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

/** 이어진 층은 묶는다 — [-1, 1, 2, 3] → 「지하 1층, 1~3층」 */
function floorSpan(floors: number[]) {
  const spans: [number, number][] = [];
  for (const f of [...floors].sort((a, b) => a - b)) {
    const last = spans[spans.length - 1];
    if (last && last[0] > 0 && f === last[1] + 1) last[1] = f; else spans.push([f, f]);
  }
  return spans.map(([a, b]) => (a === b ? floorText(a) : `${a}~${b}층`)).join(", ");
}

/** 원천(`page_spot_facts.json`)이 담은 업태 — 옷가게 · 학원처럼 여기 없는 업종의 폐업은 셀 수 없다 */
const LICENSED_ONLY = "음식점, 미용실, 병·의원, 헬스장처럼 인허가 자료가 있는 업종만 세요.";

/** Page 2단계 — 이 지번에서 문을 닫은 가게 전부(2026-12-26 · 업종을 가리지 않는다). 「이 건물에서 영업 중인 업종」과 섞지 않는다:
 *  「직전」은 이 기록에만 쓸 수 있는 말이고, 층까지 아는 기록은 열에 하나쯤이라 어느 층의 앞 가게인지는 말하지 않는다. */
export function LotClosures({ buildingId }: { buildingId: string }) {
  const load = useLoad(`closures:${buildingId}`, () => getBuildingClosures(buildingId));
  const rows = load.status === "ready" ? load.data.rows : [];
  const list = (part: BuildingClosures["rows"]) => <ul className="lot-closures">{part.map((r, i) => (
    <li key={i}><span className="num">{month(r.opened)}~{month(r.closed)}</span><span><b>{r.business || "업태 기록 없음"}</b>, {r.floors.length ? floorSpan(r.floors) : "층 기록 없음"}</span></li>
  ))}</ul>;
  return (
    <section aria-label="이 지번에서 문을 닫은 기록">
      <h3 className="uf-h">이 지번에서 문을 닫은 기록{rows.length > 0 && ` ${rows.length}건`}</h3>
      {load.status === "loading" ? <p className="fl-note" role="status">인허가 기록에서 폐업한 가게를 찾는 중…</p>
        : load.status === "error" ? httpStatus(load.error) === 404
          ? <p className="fl-note">이 지번의 폐업 기록 자료가 없어요. 폐업이 없었다는 뜻은 아니에요.</p>
          : <p className="fl-note">폐업 기록을 불러오지 못했어요. <TextButton onClick={load.retry}>다시 시도</TextButton></p>
        : !rows.length ? <p className="fl-note">최근 {load.data.years}년 안에 문을 닫은 기록이 이 지번에는 없어요. {LICENSED_ONLY}</p> : <>
          {list(rows.slice(0, SHOWN))}
          {rows.length > SHOWN && <Details summary={`나머지 ${rows.length - SHOWN}건 보기`}>{list(rows.slice(SHOWN))}</Details>}
          <p className="fl-note">폐업이 실패라는 뜻은 아니에요. 닫은 이유는 자료에 없어요. 지번 단위 기록이라 같은 땅의 다른 건물일 수도 있어요. {LICENSED_ONLY}</p>
          <p className="fl-source">지방행정 인허가정보 · {load.data.as_of} 기준</p>
        </>}
    </section>
  );
}

export function ClosureCard({ buildingId, floor, industry, item }: { buildingId: string; floor: number; industry: string; item: string | null }) {
  // 흐름 밖(지도 Page 3단계 · 2026-12-26)에는 흐름의 캐시가 없다 — 그때는 바로 부른다
  const data = useContext(FlowDataContext);
  const load = useLoad(`closures:${buildingId}:${item ?? industry}`,
    () => (data ? data.closures(buildingId, industry, item) : getBuildingClosures(buildingId, industry, item)));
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
