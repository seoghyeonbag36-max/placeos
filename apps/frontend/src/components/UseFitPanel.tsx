/**
 * Page 3단계 「이 층에 내 업종이 들어갈 수 있어요?」의 첫 답(2026-12-26 · 서비스 비교 보고서 수정 2).
 *
 * 그전에는 여섯 업종의 용도와 외식업 평균 손익을 합친 「창업 가능 등급」이 이 질문의 답이었다 — 업종에 따라 답이 갈리는 층이 많아 내 업종의 답이 아니다.
 * 자리 상세에 있던 두 카드(`UseCheckCard` · `ClosureCard`)를 그대로 쓴다. 목록 한 줄과 12업종 표(`GET …/use-checks`)도 같은 규칙이라
 * 세 곳의 답이 같다. 등급(`StartupFitPanel`)은 지우지 않고 아래에 접어 둔다. → docs/decision-service-report-order-2026-12-26.md
 */
import type { ReactNode } from "react";
import { getUseChecks, type RentListing, type UseCheckStatus } from "@/lib/api";
import { ClosureCard } from "@/flow/ClosureCard";
import { useLoad } from "@/flow/data";
import { TextButton } from "@/flow/ui";
import { UseCheckCard } from "@/flow/UseCheckCard";
import { answerText, USE_CHECK_MARK } from "@/flow/useCheckLabels";
import "./UseFitPanel.css";

/** 점검 결과의 기호 — 말 옆에 붙인다(낭독기에는 말만 읽힌다) */
export const UseMark = ({ status }: { status: UseCheckStatus }) => <i className={`um is-${status}`} aria-hidden="true">{USE_CHECK_MARK[status]}</i>;

export default function UseFitPanel({ districtId, buildingId, listings, atId, onFloor, trade, what, item, useM2, tradeSelect, onTrade }: {
  districtId: string; buildingId: string;
  /** 이 건물의 빈 층 매물(월세 통계가 없는 상권이면 빈다) · 지금 보는 층 */
  listings: readonly RentListing[]; atId: string | null; onFloor: (floor: number) => void;
  /** 보는 업종(12업종의 key) · 그 이름(품목까지) — 아직 고르지 않았으면 null */
  trade: string | null; what: string | null; item: string | null; useM2: number | null;
  tradeSelect: ReactNode; onTrade: (key: string) => void;
}) {
  const all = useLoad(`uses:${districtId}:${buildingId}:${item ?? ""}:${useM2 ?? ""}`, () => getUseChecks(districtId, { buildingId, item, useM2 }));
  const units = all.status === "ready" ? all.data.units : null;
  const floors = listings.length ? listings : units ?? [];
  const at = floors.find((x) => x.id === atId) ?? floors[0];
  if (!at) return <p className="fl-note">{all.status === "loading" ? "빈 층을 찾는 중…" : "이 건물에는 점검할 빈 층이 없어요."}</p>;
  const unit = units?.find((u) => u.id === at.id);
  return (
    <section className="usefit" aria-label="내 업종으로 본 답">
      <div className="uf-head">
        <div className="uf-floors" role="group" aria-label="볼 층">
          {floors.map((x) => <button key={x.id} type="button" className="chip-btn" aria-pressed={x.id === at.id} onClick={() => onFloor(x.floor)}>
            {x.floor_label}{x.certainty === "probable" && " (추정)"}</button>)}
        </div>
        {tradeSelect}
      </div>
      {!trade ? <p className="fl-note">업종을 고르면 이 층에 들어갈 수 있는지와 구청에 물어볼 것을 보여 드려요.</p>
        : all.status === "loading" ? <p className="fl-note" role="status">건축물대장과 토지이음 자료를 맞춰 보는 중…</p>
        : <UseCheckCard what={what} buildingId={buildingId} districtId={districtId} floor={at.floor} areaM2={at.area_m2}
            purps={unit?.purps ?? null} industryKey={trade} item={item} useM2={useM2} />}
      {trade && <>
        <h3 className="uf-h">같은 업종이 이 지번에서 문 닫은 기록</h3>
        <ClosureCard buildingId={buildingId} floor={at.floor} industry={trade} item={item} />
      </>}
      {all.status === "error" ? <p className="fl-note">업종마다의 답을 불러오지 못했어요. <TextButton onClick={all.retry}>다시 시도</TextButton></p>
        : all.status === "ready" && unit && <>
          <h3 className="uf-h">{trade ? "다른 업종이라면" : "업종마다 이 층의 답"}</h3>
          <table className="uf-table">
            <caption className="sr-only">{at.floor_label}에 업종마다 들어갈 수 있는지. 업종을 누르면 이유를 봅니다</caption>
            <tbody>{Object.entries(all.data.industries).map(([key, label]) => <tr key={key} className={key === trade ? "is-on" : undefined}>
              <th scope="row"><button type="button" aria-pressed={key === trade} onClick={() => onTrade(key)}>{label}</button></th>
              <td>{answerText(unit.answers[key])}<UseMark status={unit.answers[key].status} /></td>
            </tr>)}</tbody>
          </table>
        </>}
    </section>
  );
}
