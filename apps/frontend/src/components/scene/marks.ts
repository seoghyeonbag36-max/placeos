/**
 * 상권을 볼 때 모형 위에 긋는 먹선 — 빈 층이 있는 건물의 지붕 테두리와 실측 범위(2026-12-24 사용자 요청 「조금 더 구분되고 선명하게」).
 *
 * 지도(components/plan/vacantPaint)와 같은 약속이다: 먹색 테두리 = 빈 층이 확인된 건물, 올리브색 = 추정뿐인 건물, 굵은 먹선 = 실측 범위.
 * 선은 화면에서 늘 같은 굵기다 — 꼭짓점 셰이더가 거리만큼 넓힌다. 아주 멀면 연두를 덮지 않게 가늘어지고, 다가가면 지붕 테두리가 난간 폭만큼 굵어진다. 건물로 내려가면(uEdge · uReal) 가늘어지다 사라진다.
 * 앞 건물에 가린 지붕과 범위선은 제도에서 쓰는 대로 끊어진 선으로 비친다 — 뒤에 빈 층이 있다는 것을 놓치지 않게.
 */
import type { VacancyMark } from "@/lib/vacancyMarks";
import { Geo, mat, THREE, VD, VD_F, VV } from "./core";

type Ring = readonly (readonly number[])[];
/** 선 굵기(px) — 범위선은 흰 테를 포함한 폭이다 */
const RIM = 2.1, RIM_GUESS = 1.6, RANGE = 5.6;
const SURE = 0, GUESS = 1, SPAN = 2, ROOF = 3;

/** 꼭짓점마다 두 변을 함께 밀어내는 벡터 — 모서리에서 선이 끊기지 않는다. 뾰족하면 2.4배에서 멈춘다 */
export function miters(ring: Ring): [number, number][] {
  const n = ring.length, normal = ring.map((a, i) => {
    const b = ring[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
  });
  return ring.map((_, i) => {
    const p = normal[(i + n - 1) % n], q = normal[i], k = Math.max(0.42, 1 + p[0] * q[0] + p[1] * q[1]);
    return [(p[0] + q[0]) / k, (p[1] + q[1]) / k];
  });
}

/** 고리 하나를 띠로. A = (미는 벡터 동 · 남, 어느 쪽, 굵기 px) · B = (시작부터의 길이 m, 무엇) */
function ribbon(geo: Geo, ring: Ring, y: number, px: number, kind: number): void {
  const m = miters(ring), n = ring.length;
  let along = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, len = Math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]);
    const at = (k: number, side: number, u: number) => {
      geo.A = [m[k][0], -m[k][1], side, px];
      geo.B = [u, kind, 0, 0];
      return geo.v(ring[k][0], y, -ring[k][1], 0, 1, 0);
    };
    const [a, b, c, d] = [at(i, 1, along), at(j, 1, along + len), at(j, -1, along + len), at(i, -1, along)];
    geo.tri(a, b, c);
    geo.tri(a, c, d);
    along += len;
  }
}

const PUSH = /* glsl */ `vL=vec2(aA.z,aB.x);
{float z=max(1.,-(viewMatrix*vec4(vWP,1.)).z),k=clamp((aB.y<1.5?.25:.5)+.65/(uPx*z),.4,1.),w=aA.w*k*.5*uPx*z;if(aB.y<1.5)w=max(w,.2);vWP.xz+=aA.xy*aA.z*w*(1.-max(uReal,uEdge));gl_Position=projectionMatrix*viewMatrix*vec4(vWP,1.);}`;
/** 범위선은 가운데가 먹, 양옆이 종이색이다. 밤에는 가운데가 종이색으로 밝아진다 — 먹은 어두운 모형에 묻힌다 */
const INK = /* glsl */ `float s=abs(vL.x),aa=fwidth(vL.x),side=smoothstep(.52-aa,.52+aa,s);vec3 ink=vec3(.0080,.0203,.0123);
alb=vB.y<.5?ink:vB.y<1.5?vec3(.133,.181,.042):vB.y<2.5?mix(ink,uClay,side):uVac*.8;ro=1.;spec=.0;
if(vB.y>1.5&&vB.y<2.5)em=uClay*(1.-side)*uNight*.42;`;
const inkMat = (hidden: boolean) => mat({
  vdecl: VD + "varying vec2 vL;uniform float uPx,uReal,uEdge;", fdecl: VD_F + "varying vec2 vL;uniform float uDash;", vert: VV + PUSH,
  surf: INK + (hidden ? "if(vB.y>1.5&&vB.y<2.5&&s>.52)discard;gA=(vB.y>2.5?.4:.5*step(fract(vL.y/uDash),.56))*(1.-max(uReal,uEdge));if(vB.y>2.5)em=uVac*.35;" : ""),
  params: { side: THREE.DoubleSide, ...(hidden ? { transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth } : {}) },
  glass: hidden,
});

/** 실측 범위를 흰색으로 칠한 그림 — `box` 는 [서, 남, 동, 북](m). 재질이 읽어 그 밖을 옅게 누른다(core `uSpan`) */
export function rangeMask(range: readonly Ring[], box: readonly number[]): THREE.CanvasTexture {
  const w = box[2] - box[0], h = box[3] - box[1], k = 1024 / Math.max(w, h), c = document.createElement("canvas"), g = c.getContext("2d");
  c.width = Math.ceil(w * k);
  c.height = Math.ceil(h * k);
  if (g) {
    g.fillStyle = range.length ? "#000" : "#fff";   // 범위를 모르면 누르지 않는다
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#fff";
    g.beginPath();
    for (const r of range) { r.forEach((p, i) => { const x = (p[0] - box[0]) * k, y = (box[3] - p[1]) * k; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); }
    g.fill("evenodd");
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  return t;
}

/** `top` 은 그 건물의 지붕 위 높이(m) */
export function buildMarks(marks: readonly VacancyMark[], range: readonly Ring[], top: (k: number) => number): THREE.Group {
  const seen = new Geo(), hidden = new Geo(), out = new THREE.Group();
  for (const m of marks) {
    for (const geo of [seen, hidden]) ribbon(geo, m.ring, top(m.k), m.sure ? RIM : RIM_GUESS, m.sure ? SURE : GUESS);
    hidden.A = [0, 0, 0, 0];
    hidden.B = [0, ROOF, 0, 0];
    hidden.flat(m.ring as number[][], [], top(m.k) - 0.02);
  }
  for (const r of range) for (const geo of [seen, hidden]) ribbon(geo, r, 0.5, RANGE, SPAN);
  for (const [geo, behind] of [[seen, false], [hidden, true]] as const) {
    if (geo.empty) continue;
    const mesh = new THREE.Mesh(geo.build(), inkMat(behind));
    mesh.frustumCulled = false;
    mesh.receiveShadow = !behind;
    mesh.renderOrder = behind ? 4 : 0;
    out.add(mesh);
  }
  return out;
}
