import { useId, type ReactNode } from "react";
import { SITE_SCOPE_KEY } from "@/lib/siteScope";

export const Arrow = ({ direction = "right" }: { direction?: "right" | "down" }) => (
  <svg className="lh-btn-arrow" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={direction === "down" ? { rotate: "90deg" } : undefined}>
    <path d="M2 8h11M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
  </svg>
);

/** 절 머리의 작은 글씨 — 번호(01…)는 장식이라 읽기 도구에서 숨기고 data-deco 로 표시한다(Landing.test 의 숫자 그물이 장식을 뺀다) */
export const Eyebrow = ({ index, children, tone = "dark" }: { index?: string; children: ReactNode; tone?: "dark" | "light" }) => (
  <p className={`lh-label lh-eyebrow${tone === "light" ? " is-light" : ""}`}>
    {index && <span className="lh-eyebrow-index" data-deco aria-hidden="true">{index}</span>}
    {index && <span className="lh-eyebrow-rule" aria-hidden="true" />}
    <span>{children}</span>
  </p>
);

/** 심볼: 층을 쌓은 건물 단면 — 가운데 한 층(라임)이 「찾은 자리」(시안 그대로) */
export const LogoMark = ({ size = 28 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" className="lh-logo-mark">
    <rect width="28" height="28" rx="6" fill="#1D3B31" />
    <rect x="7" y="6.5" width="14" height="3" rx="0.5" fill="#F7F8F4" opacity="0.55" />
    <rect x="7" y="12.5" width="14" height="3" rx="0.5" fill="#C9F36A" />
    <rect x="7" y="18.5" width="14" height="3" rx="0.5" fill="#F7F8F4" opacity="0.55" />
  </svg>
);

/** 광주 전용 범위(lib/siteScope)는 그전 랜딩처럼 「PlaceOS 광주」로 적는다 */
export const Logo = ({ tone = "dark" }: { tone?: "dark" | "light" }) => (
  <span className={`lh-logo${tone === "light" ? " is-light" : ""}`}>
    <LogoMark />
    <span className="lh-logo-word">{SITE_SCOPE_KEY === "gwangju" ? "PlaceOS 광주" : "PlaceOS"}</span>
  </span>
);

type NumberFieldProps = {
  label: string;
  unit: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
};

export const NumberField = ({ label, unit, value, onChange, min = 0, max, step = 1 }: NumberFieldProps) => {
  const id = useId();
  return (
    <div className="lh-field">
      <label htmlFor={id} className="lh-field-label">{label}</label>
      <div className="lh-field-box">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={step}
          value={Number.isFinite(value) ? value : ""}
          onChange={(event) => {
            const next = event.target.valueAsNumber;
            onChange(Number.isFinite(next) ? Math.max(min, max !== undefined ? Math.min(max, next) : next) : 0);
          }}
        />
        <span className="lh-field-unit">{unit}</span>
      </div>
    </div>
  );
};
