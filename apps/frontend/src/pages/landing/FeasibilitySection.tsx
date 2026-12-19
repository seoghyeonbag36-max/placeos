import { useId, type CSSProperties } from "react";
import { Eyebrow } from "./ui";
import { PaybackChart } from "./viz";
import { formatManwon, formatNumber, formatWon } from "./format";
import type { CostResult, FeasibilityInputs, FeasibilityResult } from "./calc";

type SliderSpec = { key: keyof FeasibilityInputs; label: string; min: number; max: number; step: number; display: (value: number) => string };

const SLIDERS: SliderSpec[] = [
  { key: "ticketWon", label: "객단가", min: 3000, max: 60000, step: 500, display: formatWon },
  { key: "dailyCustomers", label: "하루 평균 손님", min: 10, max: 600, step: 5, display: (v) => `${formatNumber(v)}명` },
  { key: "daysPerMonth", label: "월 영업일", min: 15, max: 31, step: 1, display: (v) => `${v}일` },
  { key: "costRatePct", label: "원가율", min: 10, max: 70, step: 1, display: (v) => `${v}%` },
  { key: "laborPerMonth", label: "월 인건비", min: 0, max: 3000, step: 10, display: formatManwon },
  { key: "otherPerMonth", label: "기타 운영비", min: 0, max: 1000, step: 10, display: formatManwon },
];

const Slider = ({ spec, value, onChange }: { spec: SliderSpec; value: number; onChange: (v: number) => void }) => {
  const id = useId();
  const fill = ((value - spec.min) / (spec.max - spec.min)) * 100;
  return (
    <div>
      <div className="lh-slider-head">
        <label htmlFor={id}>{spec.label}</label>
        <output htmlFor={id} className="lh-num">{spec.display(value)}</output>
      </div>
      <input
        id={id}
        type="range"
        className="lh-range"
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={value}
        aria-valuetext={spec.display(value)}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        style={{ "--lh-fill": `${fill}%` } as CSSProperties}
      />
    </div>
  );
};

/** 04 사업성 검증 — 시안 그대로. 03 의 월 고정비 · 회수할 돈을 그대로 받는다. 절 전체가 가정으로 돌리는 추정이라 data-example 이다 */
export const FeasibilitySection = ({ inputs, onChange, result, cost }: {
  inputs: FeasibilityInputs; onChange: (next: FeasibilityInputs) => void; result: FeasibilityResult; cost: CostResult;
}) => {
  const profitable = result.operatingProfit > 0;
  const shortfall = Math.max(0, Math.ceil(result.breakEvenDailyCustomers - inputs.dailyCustomers));
  const verdict = !profitable
    ? `지금 가정으로는 매달 ${formatManwon(-result.operatingProfit)} 적자입니다. 손익분기까지 하루 ${formatNumber(shortfall)}명이 더 필요합니다.`
    : result.paybackMonths !== null && result.paybackMonths <= 36
      ? `지금 가정이면 약 ${Math.ceil(result.paybackMonths)}개월 차에 초기 투자금을 회수합니다.`
      : `흑자지만 36개월 안에는 초기 투자금을 회수하지 못합니다. 약 ${Math.ceil(result.paybackMonths ?? 0)}개월이 걸립니다.`;
  const stats = [
    { label: "월 매출", value: formatManwon(result.monthlyRevenue), tone: "" },
    { label: "월 영업이익", value: formatManwon(result.operatingProfit), tone: profitable ? " is-good" : " is-bad" },
    { label: "손익분기 매출", value: Number.isFinite(result.breakEvenRevenue) ? formatManwon(result.breakEvenRevenue) : "—", tone: "" },
    { label: "손익분기 손님", value: Number.isFinite(result.breakEvenDailyCustomers) ? `하루 ${formatNumber(Math.ceil(result.breakEvenDailyCustomers))}명` : "—", tone: "" },
  ];

  return (
    <section id="feasibility" aria-labelledby="feasibility-title" className="lh-section lh-on-dark lh-feasibility" data-example>
      <div className="lh-container">
        <div className="lh-grid lh-head">
          <div className="lh-head-title is-wide">
            <Eyebrow index="04" tone="light">사업성 검증</Eyebrow>
            <h2 id="feasibility-title" className="lh-h2 lh-reveal">
              하루에 몇 명이 와야{" "}
              <br />
              버틸 수 있을까요
            </h2>
          </div>
          <p className="lh-lead lh-reveal lh-head-lead lh-feasibility-lead">
            위에서 계산한 월 고정비 <b>{formatManwon(cost.monthlyFixed)}</b>와 회수할 돈 <b>{formatManwon(cost.investmentToRecover)}</b>이 그대로 이어집니다. 객단가와 손님 수를 움직여 손익분기점을 찾아 보세요.
          </p>
        </div>

        <div className="lh-grid lh-calc-grid">
          <form className="lh-sliders" aria-label="사업성 가정 입력" onSubmit={(e) => e.preventDefault()}>
            {SLIDERS.map((spec) => (
              <Slider key={spec.key} spec={spec} value={inputs[spec.key]} onChange={(v) => onChange({ ...inputs, [spec.key]: v })} />
            ))}
            <p className="lh-sliders-note">
              세금, 감가상각, 대출 이자, 카드 수수료는 넣지 않은 단순 추정입니다. 실제 계약 전에는 세무 전문가와 함께 다시 확인하세요.
            </p>
          </form>

          <div className="lh-calc-result">
            {/* 슬라이더를 움직일 때 낭독기가 읽는 곳은 판정 한 줄 — 결과 칸 전체를 알림 영역으로 두면 숫자 넷과 그림까지 매번 읽는다 */}
            <p className={`lh-statement lh-verdict${profitable ? "" : " is-bad"}`} aria-live="polite">{verdict}</p>

            <dl className="lh-feasibility-stats">
              {stats.map((stat, index) => (
                <div key={stat.label} className={`is-${index}`}>
                  <dt>{stat.label}</dt>
                  <dd className={`lh-num${stat.tone}`}>{stat.value}</dd>
                </div>
              ))}
            </dl>

            <figure className="lh-payback-card">
              <figcaption>
                <span className="lh-label">누적 손익 · 36개월</span>
                <span className="lh-payback-legend">
                  <span><span className="is-line" />누적 손익</span>
                  <span><span className="is-base" />회수 기준선</span>
                </span>
              </figcaption>
              <PaybackChart cumulative={result.cumulative} paybackMonths={result.paybackMonths} />
            </figure>
          </div>
        </div>
      </div>
    </section>
  );
};
