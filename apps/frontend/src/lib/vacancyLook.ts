/**
 * 공실 상태의 생김새 — CSS 를 못 쓰는 곳(네이버 지도 면 · 점, 3D 장면, 저장 이미지)이 읽는다.
 * DOM 견본(범례 · 목록 점 · 층 막대)은 `data-vac="키"` 를 달면 styles/tokens.css 가 같은 토큰으로 칠한다.
 *
 * 색이 있는 것은 빈 곳뿐이다 — 확정은 꽉 찬 연두, 추정은 같은 연두 빗금, 나머지는 무채색(2026-12-24 결정).
 * 네이버 지도의 면에는 빗금을 넣을 수 없어 추정은 옅은 연두 + 올리브색 점선으로 그린다.
 * 추정 윤곽까지 먹색이면 확정과 같은 세기로 보여 「확실히 빈 곳」이 묻힌다(2026-12-24 다듬기).
 */
import { colors } from "@/design/tokens/colors";

/** confirmed · probable · full · unknown = 서버 3분류 + 자료 없음, partial · high · empty = 3분류가 없는 옛 자료, hold · noncom = 층에만 있는 상태 */
export type VacKey = "confirmed" | "probable" | "full" | "unknown" | "partial" | "high" | "empty" | "hold" | "noncom";

export interface VacLook {
  fill: string;
  line: string;
  /** 추정 · 자료 없음 — 확정과 같은 실선으로 그리면 실측처럼 읽힌다 */
  dashed?: boolean;
  /** 빗금 줄 색 — 빗금을 그릴 수 있는 곳(3D · 저장 이미지 · 평면도)만 쓴다 */
  stripe?: string;
}

const s = colors.vacancyState;
export const VAC_LOOK: Record<VacKey, VacLook> = {
  confirmed: { fill: s.confirmed, line: s.line },
  probable: { fill: s.probable, line: s.probableLine, dashed: true, stripe: s.confirmed },
  empty: { fill: s.confirmed, line: s.line, dashed: true },
  high: { fill: s.high, line: s.occupiedLine },
  partial: { fill: s.partial, line: s.occupiedLine },
  full: { fill: s.occupied, line: s.occupiedLine },
  hold: { fill: s.hold, line: s.occupiedLine, stripe: s.occupiedLine },
  noncom: { fill: s.noncom, line: s.noncomLine },
  unknown: { fill: s.unknown, line: s.unknownLine, dashed: true },
};

/** 3D 라벨처럼 `data-vac` 을 못 다는 자리(::before)의 배경 — 추정이면 빗금째 */
export const vacBackground = ({ fill, stripe }: VacLook) =>
  stripe ? `repeating-linear-gradient(135deg, ${stripe} 0 2px, ${fill} 2px 4px)` : fill;

/** 저장 이미지(캔버스)의 견본 네모 — 화면의 `[data-vac]` 과 같은 채움 · 빗금 · 윤곽 */
export function drawVacSwatch(g: CanvasRenderingContext2D, { fill, line, dashed, stripe }: VacLook, x: number, y: number, size: number) {
  const lw = size / 8;
  g.save();
  g.beginPath(); g.rect(x, y, size, size);
  g.fillStyle = fill; g.fill();
  if (stripe) {
    g.clip();
    g.strokeStyle = stripe; g.lineWidth = size / 5;
    for (let k = -size; k < size; k += size / 2.2) { g.beginPath(); g.moveTo(x + k, y + size); g.lineTo(x + k + size, y); g.stroke(); }
  }
  g.restore();
  g.save();
  g.strokeStyle = line; g.lineWidth = lw;
  if (dashed) g.setLineDash([lw * 1.8, lw * 1.2]);
  g.strokeRect(x + lw / 2, y + lw / 2, size - lw, size - lw);
  g.restore();
}

/** 네이버 지도 다각형 옵션 — 빈 건물(확정 · 추정)만 꽉 채우고 굵은 윤곽을 두른다. 나머지는 지도가 비쳐 보이게 옅다.
 *  `onPlan` = 바탕이 그림 지도일 때. 나머지 건물은 그림에 이미 흰 면과 파란 · 빨간 변으로 있어 칠하지 않는다(누를 수는 있게 남긴다) */
export function vacPolygonStyle(key: VacKey, onPlan = false) {
  const { fill, line, dashed } = VAC_LOOK[key];
  const vacant = key === "confirmed" || key === "probable" || key === "empty";
  if (onPlan && (key === "full" || key === "unknown")) return { fillColor: fill, fillOpacity: 0.001, strokeColor: line, strokeWeight: 1, strokeOpacity: 0, strokeStyle: "solid" };
  return {
    fillColor: fill, fillOpacity: vacant ? 1 : key === "unknown" ? 0.55 : 0.75,
    strokeColor: line, strokeWeight: vacant ? 2 : 1, strokeOpacity: 1,
    strokeStyle: dashed && vacant ? "shortdash" : "solid",
  };
}
