/**
 * 상권을 볼 때 모형 위에 긋는 먹선 — 빈 층이 있는 건물의 지붕 테두리와 실측 범위(2026-12-24 사용자 요청 「조금 더 구분되고 선명하게」).
 *
 * 지도(components/plan/vacantPaint)와 같은 약속이다: 먹색 테두리 = 빈 층이 확인된 건물, 올리브색 = 추정뿐인 건물, 굵은 먹선 = 실측 범위.
 * 선은 화면에서 늘 같은 굵기다 — 꼭짓점 셰이더가 거리만큼 넓힌다. 아주 멀면 연두를 덮지 않게 가늘어지고, 다가가면 지붕 테두리가 난간 폭만큼 굵어진다. 건물로 내려가면(uEdge · uReal) 가늘어지다 사라진다.
 * 앞 건물에 가린 지붕과 범위선은 제도에서 쓰는 대로 끊어진 선으로 비친다 — 뒤에 빈 층이 있다는 것을 놓치지 않게.
 * 건물 모양 자료가 없는 곳에는 테두리 대신 점을 세운다(2026-12-25 사용자 요청) — 그 자리에서 곧게 선 대 끝에 카메라를 보는 동그라미. 가리면 역시 비친다.
 */
import { DOT, isDot, type VacancyMark } from "@/lib/vacancyMarks";
import { Geo, mat, THREE, VD, VD_F, VV } from "./core";
import { FAR } from "./flags";

type Ring = readonly (readonly number[])[];
/** 선 굵기(px) — 범위선은 흰 테를 포함한 폭이다 */
const RIM = 2.1, RIM_GUESS = 1.6, RANGE = 5.6;
const SURE = 0, GUESS = 1, SPAN = 2, ROOF = 3, HEAD = 4, HEAD_GUESS = 5, STEM = 6, STEM_GUESS = 7;
/** 점 — 먹색 테두리와 그 밖의 종이색 둘레, 대의 굵기(px). 동그라미는 `SIDES` 각형이다 */
const DOT_RIM = 1.7, DOT_HALO = 1.5, DOT_STEM = 1.6, SIDES = 28;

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

/** 점 하나. 꼭짓점은 모두 그 자리에 두고 셰이더가 화면에서 벌린다 — A = (가운데에서 벌릴 쪽. 대는 위 끝이면 둘째가 1) · B = (선 자리부터의 길이 m, 무엇) */
function pin(geo: Geo, m: VacancyMark, foot: number, top: number): void {
  const at = (cx: number, cy: number, y: number, kind: number) => {
    geo.A = [cx, cy, 0, 0];
    geo.B = [y - foot, kind, 0, 0];
    return geo.v(m.x, y, -m.y, 0, 1, 0);
  };
  const stem = m.sure ? STEM : STEM_GUESS, head = m.sure ? HEAD : HEAD_GUESS;
  const [a, b, c, d] = [at(-1, 0, foot, stem), at(1, 0, foot, stem), at(1, 1, top, stem), at(-1, 1, top, stem)];
  geo.tri(a, b, c);
  geo.tri(a, c, d);
  const mid = at(0, 0, top, head), rim = Array.from({ length: SIDES }, (_, i) => at(Math.cos((i * 2 * Math.PI) / SIDES), Math.sin((i * 2 * Math.PI) / SIDES), top, head));
  rim.forEach((p, i) => geo.tri(mid, p, rim[(i + 1) % SIDES]));
}

const f = (n: number) => n.toFixed(3);
/** 띠는 땅과 나란히, 점은 화면과 나란히 벌린다. 점의 머리는 제 반지름만큼 앞에 있는 셈 쳐서, 딛고 선 지붕에 반쯤 묻히지 않는다. 대는 동그라미 아래 끝에서 멈춘다 */
const PUSH = /* glsl */ `vL=vec3(aA.z,aB.x,0.);
{vec4 eye=viewMatrix*vec4(vWP,1.);float z=max(1.,-eye.z),live=1.-max(uReal,uEdge),one=uPx*z;
if(aB.y<3.5){float k=clamp((aB.y<1.5?.25:.5)+.65/one,.4,1.),w=aA.w*k*.5*one;if(aB.y<1.5)w=max(w,.2);vWP.xz+=aA.xy*aA.z*w*live;gl_Position=projectionMatrix*viewMatrix*vec4(vWP,1.);}
else{float r=clamp(${f(DOT.base)}+${f(DOT.grow)}/one,${f(DOT.min)},${f(DOT.max)}),wide=r+${f(DOT_RIM + DOT_HALO)};one*=clamp(${f(FAR.base)}+${f(FAR.grow)}/one,${f(FAR.min)},1.);
if(aB.y<5.5){vL=vec3(aA.xy*wide,r);eye.xy+=vL.xy*one*live;gl_Position=projectionMatrix*eye;vec4 q=projectionMatrix*(eye+vec4(0.,0.,(r+3.)*one,0.));gl_Position.z=q.z/q.w*gl_Position.w;}
else{if(aA.y>.5){vec4 ft=viewMatrix*vec4(vWP.x,vWP.y-aB.x,vWP.z,1.);float t=clamp(1.-wide*one/max(eye.y-ft.y,.001),0.,1.);eye=mix(ft,eye,t);vL.y*=t;}
eye.x+=aA.x*${f(DOT_STEM / 2)}*one*live;gl_Position=projectionMatrix*eye;}}}`;
/** 범위선은 가운데가 먹, 양옆이 종이색이다. 밤에는 가운데가 종이색으로 밝아진다 — 먹은 어두운 모형에 묻힌다 */
const INK = /* glsl */ `float s=abs(vL.x),aa=fwidth(vL.x),side=smoothstep(.52-aa,.52+aa,s),d=length(vL.xy)-vL.z,da=fwidth(d)*.7;vec3 ink=vec3(.0080,.0203,.0123),olive=vec3(.133,.181,.042);
alb=vB.y<.5?ink:vB.y<1.5?olive:vB.y<2.5?mix(ink,uClay,side):uVac*.8;ro=1.;spec=.0;
if(vB.y>1.5&&vB.y<2.5)em=uClay*(1.-side)*uNight*.42;
if(vB.y>5.5)alb=vB.y<6.5?ink:olive;
else if(vB.y>3.5){vec3 c=vB.y<4.5?uVac*.98:mix(uVac*.98,uClay,step(.5,fract((vL.x+vL.y)/5.)));
c=mix(mix(c,vB.y<4.5?ink:olive,smoothstep(-da,da,d)),uClay,smoothstep(-da,da,d-${f(DOT_RIM)}));alb=c*.82;em=c*.42*uVacI;}`;
const inkMat = (hidden: boolean) => mat({
  vdecl: VD + "varying vec3 vL;uniform float uPx,uReal,uEdge;", fdecl: VD_F + "varying vec3 vL;uniform float uDash;", vert: VV + PUSH,
  surf: INK + (hidden ? `if(vB.y>1.5&&vB.y<2.5&&s>.52)discard;float cut=.5*step(fract(vL.y/uDash),.56);gA=(vB.y<2.5?cut:vB.y<3.5?.4:vB.y<5.5?.66:cut)*(1.-max(uReal,uEdge));if(vB.y>2.5&&vB.y<3.5)em=uVac*.35;` : ""),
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

/** `top` 은 테두리를 긋는 높이 — 점이면 머리가 서는 높이(m), `foot` 은 점이 딛고 선 높이(m) */
export function buildMarks(marks: readonly VacancyMark[], range: readonly Ring[], top: (m: VacancyMark) => number, foot: (m: VacancyMark) => number = () => 0): THREE.Group {
  const seen = new Geo(), hidden = new Geo(), out = new THREE.Group();
  for (const m of marks) {
    if (isDot(m)) { for (const geo of [seen, hidden]) pin(geo, m, foot(m), top(m)); continue; }
    for (const geo of [seen, hidden]) ribbon(geo, m.ring, top(m), m.sure ? RIM : RIM_GUESS, m.sure ? SURE : GUESS);
    hidden.A = [0, 0, 0, 0];
    hidden.B = [0, ROOF, 0, 0];
    hidden.flat(m.ring as number[][], [], top(m) - 0.02);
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
