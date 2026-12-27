/**
 * 찾는 자리의 답(2026-12-24) — 질문 화면(`#/spot`)과 빈 자리 목록 · 자리 상세의 칩(`SpotChip`)이 같은 질문을 쓴다. 고르는 즉시 저장한다.
 * 안 정했으면 그대로 둔다 — 답한 것만 빈 층과 견준다(`flow/spot.ts`).
 */
import { useState } from "react";
import { useFlow } from "./context";
import { useFlowData, useLoad } from "./data";
import { AREAS, RENT_CAPS, spotText } from "./spot";
import { pickedItem, setSpot, type AreaBand, type SpotAnswers } from "./state";
import { ChoiceList, IconChevron, Sheet } from "./ui";

const pct = (share: number) => Math.round(share * 100);

export function SpotFields() {
  const { state, update } = useFlow();
  const data = useFlowData();
  const a = state.spot;
  const key = pickedItem(state);
  const items = useLoad(key && "founder-items", data.founderItems);
  const item = items.status === "ready" ? items.data.items.find((i) => i.key === key) : undefined;
  const set = (patch: Partial<SpotAnswers>) => update((s) => setSpot(s, patch));
  return (
    <>
      <h2 className="fl-h2">층</h2>
      <ChoiceList tiles="short" label="층" value={a.floor ?? "any"} onChoose={(v) => set({ floor: v === "any" ? null : v })}
        options={[{ value: "any", title: "상관없어요" }, { value: "first", title: "1층" }, { value: "upper", title: "2층 이상" }]} />
      {item?.first_floor_share != null && <p className="fl-note">층이 적힌 {item.label} 가게의 {pct(item.first_floor_share)}%가 1층이에요.</p>}
      {a.floor === "upper" && (
        <>
          <h2 className="fl-h2">승강기</h2>
          <ChoiceList tiles="short" label="승강기" value={a.elevator ? "need" : "any"} onChoose={(v) => set({ elevator: v === "need" })}
            options={[{ value: "any", title: "상관없어요" }, { value: "need", title: "꼭 있어야 해요" }]} />
        </>
      )}
      <h2 className="fl-h2">대로변</h2>
      <ChoiceList tiles="short" label="대로변" value={a.road ?? "any"} onChoose={(v) => set({ road: v === "any" ? null : v })}
        options={[{ value: "any", title: "상관없어요" }, { value: "big", title: "대로변" }, { value: "inner", title: "안쪽 길" }]} />
      <p className="fl-note">
        대로변은 땅이 큰길(광대로)에 닿은 곳이에요. 가게 문이 큰길 쪽인지는 자료로 알 수 없어요.
        {item?.big_road_share != null && ` 서울 상권의 ${item.label} 가게는 ${pct(item.big_road_share)}%가 대로변에 있어요.`}
      </p>
      <h2 className="fl-h2">필요 면적</h2>
      <ChoiceList tiles="short" label="필요 면적" value={a.area ?? "any"} onChoose={(v) => set({ area: v === "any" ? null : v })}
        options={[{ value: "any" as AreaBand | "any", title: "아직 몰라요" }, ...AREAS.map((x) => ({ value: x.value, title: x.title }))]} />
      <p className="fl-note">빈 층이 더 넓으면 그만큼만 나눠 쓰는 자리로 따로 세요. 나눌 수 있는지는 건물주에게 물어봐야 해요.</p>
      <h2 className="fl-h2">월세 상한</h2>
      <ChoiceList tiles="short" label="월세 상한" value={String(a.rentCap ?? "any")} onChoose={(v) => set({ rentCap: v === "any" ? null : Number(v) })}
        options={[{ value: "any", title: "아직 몰라요" }, ...RENT_CAPS.map((n) => ({ value: String(n), title: `${n.toLocaleString("ko-KR")}만원까지` }))]} />
      <p className="fl-note">보증금 · 권리금 · 관리비를 뺀 추정 월세와 견줘요. 이 추정에는 대로변인지가 들어 있지 않아, 큰길 자리는 실제로 더 비쌀 수 있어요.</p>
    </>
  );
}

/** 지금 답을 보이고, 누르면 시트에서 고친다 */
export function SpotChip() {
  const text = spotText(useFlow().state.spot);
  const [open, setOpen] = useState(false);
  return (
    <div className="fl-answers">
      <button type="button" className="fl-chip" aria-haspopup="dialog" aria-label={text ? `찾는 자리 바꾸기: ${text}` : undefined} onClick={() => setOpen(true)}>
        {text || "찾는 자리 정하기"}<IconChevron />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="어떤 자리를 찾으세요?"><SpotFields /></Sheet>
    </div>
  );
}
