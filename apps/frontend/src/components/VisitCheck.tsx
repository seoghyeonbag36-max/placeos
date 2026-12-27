import { useState } from "react";
import { sendVisit, type Seen, type VisitFloors } from "@/lib/api";
import { visitMarks } from "@/lib/placeMarks";
import { SEEN } from "@/lib/visits";
import { floorText } from "@/flow/spaces";
import "./VisitCheck.css";

/** 지금이 몇 월인가 — 서버와 같이 서울 시각으로 본다 */
const thisMonth = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }).slice(0, 7);

/**
 * 빈 층에 직접 가 본 사람이 셋 중 하나만 누른다(2026-12-27 · 보고서 추가 1 → docs/decision-service-report-order-2026-12-26.md).
 *
 * ⛔ 이름 · 글 · 사진 · 위치를 받지 않는다 — 사진에는 얼굴 · 간판 · 위치가 함께 담긴다.
 * ⛔ 확정 · 추정 표시를 바꾸지 않는다. 「방문자 확인」으로 따로 적는다(FloorTable 의 `note`).
 * 한 브라우저는 한 층에 한 명이다 — 다른 답을 누르거나 다른 달에 다시 가 보면 앞의 것을 옮겨 센다.
 */
export default function VisitCheck({ id, districtId, buildingId, floor, onSaved }: {
  /** 빈 층 id(`vfu-지번-층`) */
  id: string; districtId: string; buildingId: string; floor: number;
  onSaved: (floors: VisitFloors) => void;
}) {
  const [mine, setMine] = useState(() => visitMarks.load(id));
  const [state, setState] = useState<"" | "busy" | "failed">("");
  const press = async (seen: Seen) => {
    const [was, month] = mine;
    if (state === "busy" || (was === seen && month === thisMonth())) return;
    setState("busy");
    try {
      const got = await sendVisit({ district_id: districtId, building_id: buildingId, floor, seen, ...(was && month ? { was: { seen: was as Seen, month } } : {}) });
      visitMarks.save(id, [seen, got.month]);
      setMine([seen, got.month]);
      setState("");
      onSaved(got.floors);
    } catch { setState("failed"); }
  };
  return <section className="visit">
    <h3 className="uf-h">{floorText(floor)}에 직접 가 보셨나요?</h3>
    <div className="visit-seg" role="group" aria-label="현장에서 본 상태">
      {SEEN.map(([key, label]) => <button key={key} type="button" aria-pressed={mine[0] === key} onClick={() => void press(key)}>{label}</button>)}
    </div>
    <p className="fl-note" role="status">{state === "failed" ? "남기지 못했어요. 잠시 뒤 다시 눌러 주세요."
      : mine[0] ? "남겼어요. 확정·추정 표시는 그대로 두고 「방문자 확인」에 따로 적어요. 잘못 눌렀으면 다른 것을 누르면 바뀌어요."
      : "이름이나 사진 없이 세 가지 중 하나만 남겨요."}</p>
  </section>;
}
