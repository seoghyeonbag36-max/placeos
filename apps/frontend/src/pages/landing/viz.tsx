/** 랜딩의 그림 넷 — 서울 구 지도 · 층 막대 · 추이선 · 누적 손익(참고 시안의 그림 그대로 · 2026-12-19) */
import { memo, useId, useMemo } from "react";
import { CHOROPLETH, buildSeoulGeometry, getBreaks } from "./geo";
import { useElementWidth } from "./hooks";
import { formatManwon } from "./format";

const classIndex = (value: number, breaks: number[]) => {
  let index = 0;
  while (index < breaks.length && value >= breaks[index]) index++;
  return index;
};

type SeoulMapProps = {
  values: Record<string, number>;
  selectedCode?: string;
  /** true 면 구를 키보드 · 포인터로 고를 수 있다 */
  interactive?: boolean;
  onSelect?: (code: string) => void;
  onHover?: (code: string | null) => void;
  showLabels?: boolean;
  lowerIsBetter?: boolean;
  title: string;
  width?: number;
};

const SeoulMapBase = ({ values, selectedCode, interactive = false, onSelect, onHover, showLabels = false, lowerIsBetter = false, title, width = 640 }: SeoulMapProps) => {
  const geometry = useMemo(() => buildSeoulGeometry(width, 6), [width]);
  const breaks = useMemo(() => getBreaks(Object.values(values)), [values]);
  // 면의 실제 명도 단계 — 어두운 면(3·4단계) 위 이름은 밝은 글자로
  const toneIndex = (value: number) => {
    const rank = classIndex(value, breaks);
    return lowerIsBetter ? CHOROPLETH.length - 1 - rank : rank;
  };
  const selected = geometry.shapes.find((shape) => shape.code === selectedCode);
  const [wrapRef, renderedWidth] = useElementWidth<HTMLDivElement>(width);
  // 글자는 화면 픽셀 기준 11px 로 두고, 좁은 화면에서는 고른 구 이름만 남긴다
  const labelSize = 11 * (width / renderedWidth);
  const roomForAllLabels = renderedWidth >= 400;

  return (
    <div ref={wrapRef}>
      <svg viewBox={`0 0 ${geometry.width} ${geometry.height.toFixed(0)}`} className="lh-map" role={interactive ? "group" : "img"} aria-label={title}>
        {geometry.shapes.map((shape) => {
          const isSelected = shape.code === selectedCode;
          return (
            <path
              key={shape.code}
              d={shape.d}
              className={`lh-gu${interactive ? " is-interactive" : ""}`}
              fill={isSelected ? "#C9F36A" : CHOROPLETH[toneIndex(values[shape.code] ?? 0)]}
              stroke="#F7F8F4"
              strokeWidth={1.2}
              strokeLinejoin="round"
              tabIndex={interactive ? 0 : undefined}
              role={interactive ? "button" : undefined}
              aria-pressed={interactive ? isSelected : undefined}
              aria-label={interactive ? shape.name : undefined}
              onClick={interactive ? () => onSelect?.(shape.code) : undefined}
              onKeyDown={interactive ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect?.(shape.code);
                }
              } : undefined}
              onPointerEnter={interactive ? () => onHover?.(shape.code) : undefined}
              onPointerLeave={interactive ? () => onHover?.(null) : undefined}
              onFocus={interactive ? () => onHover?.(shape.code) : undefined}
              onBlur={interactive ? () => onHover?.(null) : undefined}
            />
          );
        })}
        {selected && <path d={selected.d} fill="none" stroke="#17231F" strokeWidth={1.6} pointerEvents="none" />}
        {showLabels && geometry.shapes
          .filter((shape) => roomForAllLabels || shape.code === selectedCode)
          .map((shape) => (
            <text
              key={`label-${shape.code}`}
              x={shape.centroid[0]}
              y={shape.centroid[1]}
              textAnchor="middle"
              dominantBaseline="middle"
              pointerEvents="none"
              className="lh-map-label"
              style={{ fontSize: labelSize, fontWeight: shape.code === selectedCode ? 700 : 400 }}
              fill={shape.code === selectedCode || toneIndex(values[shape.code] ?? 0) < 3 ? "#17231F" : "#F7F8F4"}
            >
              {shape.name.replace(/구$/, "")}
            </text>
          ))}
      </svg>
    </div>
  );
};

export const SeoulMap = memo(SeoulMapBase);

export type FloorState = "open" | "vacant" | "estimated" | "other";

/** 층 막대 — 영업 중 · 빈 층 · 빈 층 추정(빗금). 이름이 앱의 flow/screens/Space FloorStack 과 겹치지 않게 FloorBars 다 */
export const FloorBars = ({ floors }: { floors: Array<{ label: string; state: FloorState; tenant?: string }> }) => (
  <ol className="lh-floors" aria-label="층별 점포 현황">
    {floors.map((floor) => (
      <li key={floor.label} className={`lh-floor is-${floor.state}`}>
        <span className="lh-floor-label">{floor.label}</span>
        <span className="lh-floor-tenant">{floor.tenant}</span>
      </li>
    ))}
  </ol>
);

export const Sparkline = ({ values, width = 240, height = 64, stroke = "#1D3B31", label, predictedFrom }: {
  values: number[]; width?: number; height?: number; stroke?: string; label: string; predictedFrom?: number;
}) => {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 4;
  const points = values.map((value, index) => [
    pad + (index / (values.length - 1)) * (width - pad * 2),
    pad + (1 - (value - min) / span) * (height - pad * 2),
  ]);
  const toPath = (pts: number[][]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const split = predictedFrom ?? values.length;
  const solid = points.slice(0, split);
  const dashed = points.slice(Math.max(0, split - 1));
  const last = points[points.length - 1];
  const area = `${toPath(solid)}L${solid[solid.length - 1][0]},${height}L${solid[0][0]},${height}Z`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="lh-spark" role="img" aria-label={label}>
      <path d={area} fill={stroke} opacity={0.07} />
      <path d={toPath(solid)} fill="none" stroke={stroke} strokeWidth={1.6} strokeLinejoin="round" />
      {dashed.length > 1 && <path d={toPath(dashed)} fill="none" stroke={stroke} strokeWidth={1.6} strokeDasharray="3 3" />}
      <circle cx={last[0]} cy={last[1]} r={3.2} fill="#C9F36A" stroke={stroke} strokeWidth={1.4} />
    </svg>
  );
};

const PAD = { top: 24, right: 16, bottom: 36, left: 52 };

const niceStep = (span: number) => {
  const raw = span / 4;
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
};

const AXIS_TEXT = { fontSize: 11, fontFamily: "var(--lh-font-mono)" } as const;

export const PaybackChart = ({ cumulative, paybackMonths }: { cumulative: number[]; paybackMonths: number | null }) => {
  // 실제 렌더 폭을 viewBox 로 써서 축 글자가 늘 11px 로 보이게 한다
  const [wrapRef, W] = useElementWidth<HTMLDivElement>(720);
  const clipId = useId().replace(/:/g, "");
  const H = Math.round(Math.min(320, Math.max(220, W * 0.46)));
  const narrow = W < 480;
  const months = cumulative.length - 1;
  const minV = Math.min(0, ...cumulative);
  const maxV = Math.max(0, ...cumulative);
  const step = niceStep(maxV - minV || 1);
  const lo = Math.floor(minV / step) * step;
  const hi = Math.ceil(maxV / step) * step || step;
  const x = (m: number) => PAD.left + (m / months) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-6; v += step) ticks.push(v);
  const line = cumulative.map((v, m) => `${m ? "L" : "M"}${x(m).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const area = `${line}L${x(months)},${y(0)}L${x(0)},${y(0)}Z`;
  const payback = paybackMonths !== null && paybackMonths <= months ? paybackMonths : null;

  return (
    <div ref={wrapRef}>
      <svg viewBox={`0 0 ${W} ${H}`} className="lh-payback" role="img"
        aria-label={payback !== null ? `누적 손익 그래프. 약 ${Math.ceil(payback)}개월 차에 초기 투자금을 회수합니다.` : "누적 손익 그래프. 36개월 안에 초기 투자금을 회수하지 못합니다."}>
        <defs>
          <clipPath id={`${clipId}-above`}><rect x={0} y={0} width={W} height={y(0)} /></clipPath>
          <clipPath id={`${clipId}-below`}><rect x={0} y={y(0)} width={W} height={H} /></clipPath>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="rgb(255 255 255 / 0.09)" />
            <text x={PAD.left - 10} y={y(t)} textAnchor="end" dominantBaseline="middle" fill="rgb(255 255 255 / 0.5)" style={AXIS_TEXT}>
              {t === 0 ? "0" : `${(t / 10000).toFixed(Math.abs(step) < 10000 ? 1 : 0)}억`}
            </text>
          </g>
        ))}
        {(narrow ? [0, 12, 24, 36] : [0, 6, 12, 18, 24, 30, 36]).filter((m) => m <= months).map((m) => (
          <text key={m} x={x(m)} y={H - 12} textAnchor="middle" fill="rgb(255 255 255 / 0.5)" style={AXIS_TEXT}>
            {m === 0 ? "개업" : `${m}M`}
          </text>
        ))}
        <path d={area} fill="#C9F36A" opacity={0.16} clipPath={`url(#${clipId}-above)`} />
        <path d={area} fill="#FFFFFF" opacity={0.06} clipPath={`url(#${clipId}-below)`} />
        <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} stroke="rgb(255 255 255 / 0.55)" />
        <path d={line} fill="none" stroke="#C9F36A" strokeWidth={2.4} strokeLinejoin="round" />
        {payback !== null && (
          <g>
            <line x1={x(payback)} x2={x(payback)} y1={PAD.top} y2={y(0)} stroke="#C9F36A" strokeDasharray="3 4" />
            <circle cx={x(payback)} cy={y(0)} r={6} fill="#C9F36A" stroke="#1D3B31" strokeWidth={2} />
            <text x={Math.min(x(payback) + 10, W - 96)} y={PAD.top + 10} fill="#C9F36A" style={{ fontSize: 12, fontFamily: "var(--lh-font-mono)", fontWeight: 400 }}>
              회수 {Math.ceil(payback)}개월
            </text>
          </g>
        )}
        <text x={x(0) + 8} y={y(cumulative[0]) + 18} fill="rgb(255 255 255 / 0.6)" style={{ fontSize: 11 }}>
          {formatManwon(cumulative[0])}
        </text>
      </svg>
    </div>
  );
};
