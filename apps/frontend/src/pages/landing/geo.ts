import { GU_POLYGONS, type LL } from "./seoulBoundaries";
import { SEOUL_GU } from "./exampleData";

export type GuShape = { code: string; name: string; d: string; centroid: [number, number] };

export type SeoulGeometry = { width: number; height: number; shapes: GuShape[] };

const polygonCentroid = (points: Array<[number, number]>): [number, number] => {
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[(i + 1) % points.length];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (area === 0) return points[0];
  return [cx / (3 * area), cy / (3 * area)];
};

/** 위경도 → SVG 좌표. 서울 규모에선 위도 보정만 한 등장방형 투영으로 충분하다(시안 그대로). */
export const buildSeoulGeometry = (width: number, padding = 0): SeoulGeometry => {
  const all = Object.values(GU_POLYGONS).flat();
  const lats = all.map(([lat]) => lat);
  const lngs = all.map(([, lng]) => lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const kx = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
  const scale = (width - padding * 2) / ((maxLng - minLng) * kx);
  const height = (maxLat - minLat) * scale + padding * 2;
  const project = ([lat, lng]: LL): [number, number] => [padding + (lng - minLng) * kx * scale, padding + (maxLat - lat) * scale];

  const shapes = SEOUL_GU.flatMap((gu) => {
    const polygon = GU_POLYGONS[gu.code];
    if (!polygon) return [];
    const points = polygon.map(project);
    const d = `M${points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L")}Z`;
    return [{ code: gu.code, name: gu.name, d, centroid: polygonCentroid(points) }];
  });
  return { width, height, shapes };
};

/** 구 지도의 다섯 단계 색(옅음 → 짙음 · 시안 그대로) */
export const CHOROPLETH = ["#E4EADF", "#C2D2BF", "#93B09B", "#5E8673", "#2C5345"] as const;

const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

/** 5분위 경계값 넷 — 지도 색과 범례가 같은 경계를 쓴다 */
export const getBreaks = (values: number[]): number[] => {
  const sorted = [...values].sort((a, b) => a - b);
  return [0.2, 0.4, 0.6, 0.8].map((q) => quantile(sorted, q));
};
