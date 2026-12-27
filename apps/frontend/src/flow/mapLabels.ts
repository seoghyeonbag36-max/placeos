/**
 * 맞춤 상권 지도의 이름표 자리 — 번호 원 곁의 네 쪽 가운데, 다른 원 · 먼저 놓은 이름표와 가장 덜 겹치는 쪽에 둔다(같으면 앞의 쪽).
 * 네 쪽이 모두 겹쳐도 이름을 숨기지 않는다 — 지도를 확대하면 벌어진다.
 */
export type Side = "right" | "left" | "top" | "bottom";
export interface LabelPoint { x: number; y: number; name: string }

/** 원의 반지름 · 원과 이름표 사이 · 이름표 높이(px) — flow.css `.fl-mmap` 과 같은 값 */
const R = 12, GAP = 3, H = 20;
const SIDES: Side[] = ["right", "left", "top", "bottom"];
type Box = [number, number, number, number];
/** 두 칸이 겹치는 넓이 */
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** 12px 굵은 글자의 폭 어림 — 한글 한 자 12px, 그 밖 7px, 안쪽 여백 10px */
const widthOf = (name: string) => [...name].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 12 : 7), 10);

/** 앞에 온 이름표부터 자리를 잡는다 */
export function labelSides(points: LabelPoint[]): Side[] {
  const taken: Box[] = points.map(({ x, y }) => [x - R, y - R, x + R, y + R]);
  return points.map(({ x, y, name }) => {
    const w = widthOf(name);
    const box: Record<Side, Box> = {
      right: [x + R + GAP, y - H / 2, x + R + GAP + w, y + H / 2],
      left: [x - R - GAP - w, y - H / 2, x - R - GAP, y + H / 2],
      top: [x - w / 2, y - R - GAP - H, x + w / 2, y - R - GAP],
      bottom: [x - w / 2, y + R + GAP, x + w / 2, y + R + GAP + H],
    };
    const cost = (s: Side) => taken.reduce((sum, b) => sum + overlap(box[s], b), 0);
    const side = SIDES.reduce((best, s) => (cost(s) < cost(best) ? s : best));
    taken.push(box[side]);
    return side;
  });
}
