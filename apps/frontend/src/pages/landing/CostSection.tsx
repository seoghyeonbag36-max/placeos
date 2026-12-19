import type { CSSProperties } from "react";
import { Arrow, Eyebrow, NumberField } from "./ui";
import { formatManwon, splitManwon } from "./format";
import { COST_PRESETS, type CostInputs, type CostItem, type CostKind, type CostResult } from "./calc";

const KIND_META: Record<CostKind, { label: string; swatch: string }> = {
  recoverable: { label: "돌려받는 돈", swatch: "is-recoverable" },
  uncertain: { label: "회수 불확실", swatch: "is-uncertain" },
  sunk: { label: "사라지는 돈", swatch: "is-sunk" },
};

const SUNK_TONES = ["#1D3B31", "#3D6656", "#6E9283"];

const segmentStyle = (item: CostItem, sunkIndex: number): CSSProperties => {
  if (item.kind === "recoverable") return { background: "#C9F36A" };
  if (item.kind === "uncertain") return {};
  return { background: SUNK_TONES[sunkIndex % SUNK_TONES.length] };
};

/** 03 입점 비용 계산 — 시안 그대로. 절 전체가 예시 조건으로 돌리는 계산기라 data-example 이다(「추정」을 화면에 적는다) */
export const CostSection = ({ inputs, onChange, result }: { inputs: CostInputs; onChange: (next: CostInputs) => void; result: CostResult }) => {
  const set = (key: keyof CostInputs) => (value: number) => onChange({ ...inputs, [key]: value });
  const activePreset = COST_PRESETS.find((preset) => (Object.keys(preset.inputs) as Array<keyof CostInputs>).every((key) => preset.inputs[key] === inputs[key]));
  const totals = (["recoverable", "uncertain", "sunk"] as CostKind[]).map((kind) => ({
    kind,
    amount: result.items.filter((item) => item.kind === kind).reduce((sum, item) => sum + item.amount, 0),
  }));
  let sunkCounter = 0;

  return (
    <section id="cost" aria-labelledby="cost-title" className="lh-section lh-bg-surface lh-border-y" data-example>
      <div className="lh-container">
        <div className="lh-grid lh-head">
          <div className="lh-head-title is-half">
            <Eyebrow index="03">입점 비용 계산</Eyebrow>
            <h2 id="cost-title" className="lh-h2 lh-reveal">
              총액보다 먼저{" "}
              <br />
              구성을 봅니다
            </h2>
          </div>
          <div className="lh-head-lead is-cost">
            <p className="lh-lead lh-reveal">
              같은 1억이라도 보증금이 절반이면 계약이 끝날 때 돌아옵니다. 돌려받는 돈, 회수가 불확실한 돈, 쓰고 나면 사라지는 돈을 나눠 계산합니다.
            </p>
          </div>
        </div>

        <div className="lh-grid lh-calc-grid">
          <form className="lh-calc-form" aria-label="입점 비용 입력" onSubmit={(event) => event.preventDefault()}>
            <fieldset className="lh-presets">
              <legend className="lh-label lh-muted">예시 조건 불러오기</legend>
              <div>
                {COST_PRESETS.map((preset) => (
                  <button key={preset.id} type="button" aria-pressed={activePreset?.id === preset.id} onClick={() => onChange(preset.inputs)} className="lh-focus lh-preset">
                    {preset.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="lh-fields">
              <NumberField label="전용면적" unit="평" value={inputs.areaPyeong} onChange={set("areaPyeong")} max={500} />
              <NumberField label="보증금" unit="만원" value={inputs.deposit} onChange={set("deposit")} step={100} max={1_000_000} />
              <NumberField label="월 임대료" unit="만원" value={inputs.monthlyRent} onChange={set("monthlyRent")} step={10} max={100_000} />
              <NumberField label="월 관리비" unit="만원" value={inputs.maintenance} onChange={set("maintenance")} max={10_000} />
              <NumberField label="권리금" unit="만원" value={inputs.premium} onChange={set("premium")} step={100} max={1_000_000} />
              <NumberField label="평당 인테리어" unit="만원" value={inputs.interiorPerPyeong} onChange={set("interiorPerPyeong")} step={10} max={5_000} />
              <NumberField label="설비·집기" unit="만원" value={inputs.equipment} onChange={set("equipment")} step={100} max={1_000_000} />
              <NumberField label="운영 예비비" unit="개월" value={inputs.reserveMonths} onChange={set("reserveMonths")} max={24} />
            </div>
          </form>

          <div className="lh-calc-result">
            <p className="lh-label lh-muted">초기 입점 비용 · 추정</p>
            {/* 숫자를 고칠 때 낭독기가 읽는 곳은 총액 한 줄 — 결과 칸 전체(표 포함)를 알림 영역으로 두면 한 칸 고칠 때마다 표를 다 읽는다 */}
            <p className="lh-cost-total" aria-live="polite" aria-atomic="true">
              {splitManwon(result.total).map((part) => (
                <span key={part.unit}>
                  <span className="lh-num lh-cost-total-value">{part.value}</span>
                  <span className="lh-cost-total-unit">{part.unit}</span>
                </span>
              ))}
            </p>

            <div className="lh-cost-bar" role="img" aria-label="비용 구성 비율 막대">
              {result.total > 0 && result.items.filter((item) => item.amount > 0).map((item) => (
                <span
                  key={item.key}
                  className={item.kind === "uncertain" ? "lh-cost-hatch" : undefined}
                  style={{ ...segmentStyle(item, item.kind === "sunk" ? sunkCounter++ : 0), flexGrow: item.amount, flexBasis: 0 }}
                  title={`${item.label} ${formatManwon(item.amount)}`}
                />
              ))}
            </div>

            <dl className="lh-cost-kinds">
              {totals.map((total) => (
                <div key={total.kind}>
                  <dt><span className={`lh-swatch ${KIND_META[total.kind].swatch}`} aria-hidden="true" />{KIND_META[total.kind].label}</dt>
                  <dd className="lh-num">{formatManwon(total.amount)}</dd>
                </div>
              ))}
            </dl>

            <table className="lh-cost-table">
              <caption className="lh-sr-only">항목별 입점 비용</caption>
              <thead>
                <tr>
                  <th scope="col" className="lh-label">항목</th>
                  <th scope="col" className="lh-label lh-sm-cell">성격</th>
                  <th scope="col" className="lh-label is-right">금액</th>
                  <th scope="col" className="lh-label is-right is-share">비중</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((item) => (
                  <tr key={item.key}>
                    <th scope="row">
                      {item.label}
                      <span>{item.note}</span>
                    </th>
                    <td className="lh-sm-cell lh-cost-kind">{KIND_META[item.kind].label}</td>
                    <td className="lh-num is-right lh-cost-amount">{formatManwon(item.amount)}</td>
                    <td className="lh-num is-right lh-muted">{result.total > 0 ? Math.round((item.amount / result.total) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="lh-cost-cells">
              {[
                { label: "월 고정비", value: formatManwon(result.monthlyFixed), note: "임대료 + 관리비" },
                { label: "평당 월 임대료", value: `${result.rentPerPyeong.toFixed(1)}만원`, note: "상권 시세와 비교할 값" },
                { label: "영업으로 회수할 돈", value: formatManwon(result.investmentToRecover), note: "보증금을 뺀 금액" },
              ].map((cell, index) => (
                <div key={cell.label} className={index === 2 ? "is-tint" : undefined}>
                  <p className="lh-cost-cell-label">{cell.label}</p>
                  <p className="lh-num lh-cost-cell-value">{cell.value}</p>
                  <p className="lh-cost-cell-note">{cell.note}</p>
                </div>
              ))}
            </div>
            <a href="#feasibility" className="lh-focus lh-text-cta">
              <span className="lh-link-quiet">이 금액으로 사업성 검증하기</span>
              <Arrow direction="down" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
};
