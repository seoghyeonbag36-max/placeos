/**
 * 「이 월세면 하루 몇 건을 팔아야 하나」 — 요구 판매량(2026-11-23 고양·파주 · 2026-12-27 서울의 모든 빈 층으로).
 *
 * 본전 시점(몇 달이면 본전)은 매출 자료가 있는 건물 단위 자리만 답한다. 요구 판매량은 **월세 + 내가 아는 비용**만으로 서고
 * 매출 추정이 필요 없어 월세 추정이 있는 빈 층이면 어디서나 답한다. 네 칸과 식은 `lib/needSales` 하나다(Page 7단계도 이 카드를 쓴다).
 *
 * 결과는 「필요한 양」이지 「이 상권에서 팔릴 양」이 아니다 — 화면이 그 구분을 밝힌다.
 */
import { useState } from "react";
import CostFields from "@/components/CostFields";
import { costsFilled, needFor, useCosts } from "@/lib/needSales";

const ko = (n: number) => Math.round(n).toLocaleString("ko-KR");

export function RequiredSales({ rentMan, rentIsShared, others = [] }: {
  /** 이 층의 월세 추정(만원) */
  rentMan: number; rentIsShared: boolean;
  /** 같은 건물의 다른 빈 층 — 층마다 얼마나 달라지는지 견준다 */
  others?: readonly { label: string; rentMan: number }[];
}) {
  const costs = useCosts();
  const [told, setTold] = useState("");
  const need = needFor(costs, told ? Number(told) : rentMan);
  return (
    <section className="need-sales" aria-label="요구 판매량">
      <CostFields />
      <div role="status">
        {need ? <>
          <dl className="need-result" aria-label="요구 판매량 결과">
            <div><dt>하루에 팔아야 하는 양</dt><dd>{ko(need.dailySales)}건</dd></div>
            <div><dt>한 달 본전 매출</dt><dd>{ko(need.breakEvenRevenue)}만원</dd></div>
          </dl>
          {others.length > 0 && <p className="need-others">{others.map((x, i) => <span key={x.label}>{i > 0 && ", "}같은 건물 {x.label}(월 {ko(x.rentMan)}만원)이라면 하루 <b>{ko(needFor(costs, x.rentMan)!.dailySales)}건</b></span>)}이에요.</p>}
        </> : <p className="need-wait">{costsFilled(costs) ? "넣은 숫자를 확인해 주세요. 건당 금액은 0보다 크고, 재료비·수수료는 100% 미만, 영업일은 1~31일이에요."
          : "네 칸을 모두 넣으면 계산해요. 기본값은 만들지 않아요."}</p>}
      </div>
      {need && <p className="need-heard"><label>건물주에게 들은 월세가 있으면 <input inputMode="numeric" autoComplete="off" value={told} aria-label="건물주에게 들은 월세(만원)"
        onChange={(e) => setTold(e.target.value.replace(/[^\d]/g, "").slice(0, 6))} />만원으로 다시 계산해요</label></p>}
      <p className="need-note">필요한 양이에요. 이 상권에서 실제로 팔릴 양이 아니에요. 월세 {ko(rentMan)}만원은 {rentIsShared ? "인접 상권의 임대 통계를 함께 쓴 " : ""}추정이고, 보증금 · 권리금 · 인테리어 비용을 되찾는 몫은 들어 있지 않아요.</p>
    </section>
  );
}
