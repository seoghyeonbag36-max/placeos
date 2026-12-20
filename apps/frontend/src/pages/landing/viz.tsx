/** 랜딩의 그림 둘 — 서울 구 지도 · 층 막대(참고 시안의 그림 그대로 · 2026-12-19).
 *  시안의 추이선은 12-19, 누적 손익 그림은 12-20 에 뺐다(앱이 주지 않는 지표 · 화면에서 숨긴 옛 Posting 계산 — 사용자 지시) */
import { memo, useMemo } from "react";
import { CHOROPLETH, buildSeoulGeometry, getBreaks } from "./geo";
import { useElementWidth } from "./hooks";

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
