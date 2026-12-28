/**
 * 가리키는 곳을 화면의 그 자리에 둔 채 확대 · 축소하려면 보는 점을 어디로 옮기나
 * (2026-12-27 · 휠로 확대하면 늘 화면 가운데만 커졌다 — 사용자 「상권 내 어디서든 확대」).
 *
 * 카메라는 보는 점에서 거리 d 만큼 떨어져 같은 각도로 본다. 거리를 k 배 하면서 보는 점도 가리킨 땅의 점 p 쪽으로 같은 비로 옮기면,
 * 카메라가 p 를 중심으로 k 배 움직인 것이 되어 p 는 화면에서 움직이지 않는다.
 * 보는 점은 받침 `box`([x0, y0, x1, y1] · 화면의 z = -y) 밖으로 내보내지 않는다. 이미 밖이면(첫 구도) 튀지 않게 그 자리까지는 둔다.
 */
export function anchoredTarget(at: { x: number; z: number }, p: { x: number; z: number }, k: number, box: ArrayLike<number>) {
  const keep = (v: number, now: number, lo: number, hi: number) => Math.min(Math.max(v, Math.min(lo, now)), Math.max(hi, now));
  return {
    x: keep(p.x + (at.x - p.x) * k, at.x, box[0], box[2]),
    z: keep(p.z + (at.z - p.z) * k, at.z, -box[3], -box[1]),
  };
}
