/** 하루 필요 판매량의 네 칸(`lib/needSales`) — Page 목록 · Page 7단계 · 자리 상세가 같은 칸을 쓴다 */
import { clearCosts, sampleCosts, typeCost, useCosts, type Costs } from "@/lib/needSales";
import "./CostFields.css";

const FIELDS: readonly (readonly [keyof Costs, string])[] = [
  ["price", "판매 1건당 평균 금액(원)"], ["variable", "매출 대비 재료비·수수료(%)"],
  ["fixed", "월 기타 고정비(만원, 월세 제외)"], ["days", "한 달 영업일(일)"],
];

export default function CostFields() {
  const costs = useCosts();
  return (
    <div className="cf">
      <div className="cf-grid">
        {FIELDS.map(([key, label]) => <label key={key}>{label}
          <input inputMode={key === "variable" ? "decimal" : "numeric"} autoComplete="off" value={costs[key]} onChange={(e) => typeCost(key, e.target.value)} />
        </label>)}
      </div>
      <div className="cf-acts">
        <button type="button" onClick={sampleCosts}>예시 숫자 넣기</button>
        {Object.values(costs).some(Boolean) && <button type="button" onClick={clearCosts}>비우기</button>}
      </div>
      <details className="cf-help">
        <summary>무엇을 넣나요?</summary>
        <p>재료비·수수료는 판 만큼 나가는 돈이에요(재료, 포장, 카드와 배달 수수료). 기타 고정비는 덜 팔려도 나가는 돈이에요(인건비, 관리비, 공과금). 없으면 0을 넣어요.
          적은 숫자는 이 창에서만 쓰고 저장하거나 보내지 않아요.</p>
      </details>
    </div>
  );
}
