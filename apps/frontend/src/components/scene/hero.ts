/** 고른 건물 하나를 창틀, 유리, 실내까지 입체로 만든다. 외곽선·높이·층수는 자료 값, 외벽·창·가구·설비는 표현용 */
import { THREE, mat, Geo, VD, VD_F, VV, rng, sarea } from "./core";
import { WALLS, styleOf } from "./city";
import { offsetRing, planLayout, pointInRing, type Point } from "@/lib/twinGeometry";
import { UNKNOWN_FLOOR, WALL_CUT, type SceneBuilding, type SceneFloor } from "@/lib/sceneGeo";
const HU: Record<string, { value: any }> = {
  uEd: { value: Array.from({ length: 40 }, () => new THREE.Vector4()) },
  uEw: { value: new Float32Array(40) },
  uEn: { value: 0 },
  uCut: { value: 1e6 },
  uTint: { value: 1 },
  uPop: { value: 0 },
};
export const CUT = WALL_CUT;
const PC = CUT + 0.003;
/** 멀리서는 빈 층 안쪽을 라임으로 밝히고, 가까이 서면 보통 불빛으로 돌린다 */
export const setTint = (v: number) => {
  HU.uTint.value = v;
};
/** 층별 보기에서 빈 층 바닥을 연두로 칠하는 세기 */
export const setPop = (v: number) => {
  HU.uPop.value = v;
};
export const setCutY = (v: number) => {
  HU.uCut.value = v + 0.0035;
};
const HLIB =
  WALLS +
  /* glsl */ `
uniform vec4 uEd[40];uniform float uEw[40];uniform int uEn;uniform float uTint;uniform float uPop;
float dayl(vec3 p){float s=0.;for(int i=0;i<40;i++){if(i>=uEn)break;vec4 e=uEd[i];vec2 a=e.xy-p.xz,b=e.zw-p.xz,d=e.zw-e.xy;float an=acos(clamp(dot(a,b)/max(length(a)*length(b),1e-4),-1.,1.));s+=an*.3183*exp(-abs(a.x*d.y-a.y*d.x)/max(length(d),.01)*.24)*uEw[i];}return min(s,1.);}
vec3 lampOf(float k){return k<.5?vec3(0.):k<1.5?vec3(1.,.80,.57):k<2.5?vec3(.90,.96,1.):vec3(.74,1.,.16);}
`;
/* vB: x 씨앗, y 종류, z 전등(0 끔 1 전구색 2 주광색 3 라임 = 빈 층, 3.5 = 빈 층 추정), w 외벽 양식 또는 천장 높이 */
const HSURF = /* glsl */ `
 if(vLY>uCut)discard;float ty=vB.y,sd=vB.x;vec2 fw=max(fwidth(vA.xy),vec2(1e-4));float cl=.96;
 if(ty<.5){vec2 bm=vec2(0.);vec3 T=normalize(cross(vec3(0,1,0),wN)+vec3(1e-5,0,0));int st=int(vB.w+.5);alb=wallTex(st,vA.xy,fw,sd,wallCol(st,sd),ro,bm);
   float dt=.94+.12*fbm(vA.xy*vec2(.4,.18)+sd*30.);dt*=1.-.18*exp(-vA.y*1.8);dt*=1.-.07*smoothstep(.55,.9,vn(vec2(vA.x*2.9+sd*9.,vA.y*.25)))*smoothstep(0.,2.,vA.w-vA.y);alb*=dt;bump=(T*bm.x+vec3(0,1,0)*bm.y)*uReal;}
 else if(ty<1.5){alb=vA.xyz;ro=vA.w;float g=vn(vWP.xz*7.+vWP.y*5.);alb*=.95+.1*g;}
 else if(ty<2.5){alb=vA.xyz;ro=vA.w;spec=.35;alb*=.96+.08*vn(vWP.xz*21.);}
 else if(ty<3.5){vec2 p=vWP.xz;float n=fbm(p*.55+sd*40.),h=h11(sd*77.1);alb=h<.45?mix(vec3(.27,.40,.33),vec3(.38,.48,.41),n):h<.8?vec3(.53,.53,.51):vec3(.64,.63,.60);alb*=.86+.26*n;float pd=smoothstep(.62,.74,fbm(p*.6+sd*17.));alb*=1.-.3*pd;ro=mix(.9,.45,pd);alb*=1.-.12*(1.-smoothstep(.0,.05,abs(fract(p.x/1.1)-.5)))*(1.-smoothstep(.05,.3,max(fw.x,fw.y)));alb*=.97+.06*h12(floor(p*60.));}
 else if(ty<8.5){ /* 실내 */
   float lk=vB.z,lm=lk>2.5?mix(.60,2.0,uNight):lk>.5?mix(.62,1.9,uNight):0.;vec3 lc=lampOf(lk);if(lk>2.5)lc=mix(vec3(1.,.94,.80),lc,uTint);float hy=clamp((vB.w-vWP.y)*.33,0.,1.);
   if(ty<4.5){float k=vA.w;vec2 p=vA.xy;if(k<.5){alb=vec3(.50,.49,.47)*(.86+.28*fbm(p*.9+sd*8.));alb*=1.-.25*smoothstep(.6,.75,fbm(p*.5+3.));ro=.75;}
     else if(k<1.5){vec2 q=p/vec2(1.5,.16);float r=floor(q.y);q.x+=h11(r+sd*9.)*3.;vec2 g=fract(q);float j=max(1.-smoothstep(.0,.008+fw.x,g.x),1.-smoothstep(.0,.05+fw.y*4.,g.y));alb=mix(vec3(.52,.36,.22),vec3(.66,.49,.32),h12(vec2(floor(q.x),r)+sd*7.));alb*=.9+.2*vn(p*vec2(3.,40.));alb*=1.-.4*j*(1.-smoothstep(.02,.1,fw.x));ro=.42;}
     else if(k<2.5){vec2 g=fract(p/.6);float j=1.-smoothstep(.0,.012+fw.x*1.5,min(min(g.x,1.-g.x),min(g.y,1.-g.y)));alb=vec3(.72,.70,.66)*(.95+.1*h12(floor(p/.6)));alb*=1.-.25*j;ro=.3;}
     else{alb=mix(vec3(.30,.32,.34),vec3(.36,.38,.40),mod(floor(p.x/.5)+floor(p.y/.5),2.))*(.94+.12*h12(floor(p*30.)));ro=.98;}}
   else if(ty<5.5){alb=vec3(.80,.78,.74)*(.96+.06*vn(vA.xy*3.));if(vA.w<.5)alb=vec3(.60,.585,.565)*(.88+.22*fbm(vA.xy*1.3+sd*9.));alb*=1.-.5*step(vA.y,.1);ro=.95;}
   else if(ty<6.5){vec2 g=abs(fract(vA.xy/vec2(2.4,1.8))-.5);float s=lk>2.5?step(g.x,.31)*step(g.y,.055):lk>1.5?step(g.x,.25)*step(g.y,.17):step(length(g*vec2(2.4,1.8)),.10);alb=vec3(.80);em=lc*lm*s*(lk>1.5?3.2:7.);ro=.95;if(vA.w<.5&&lk>2.5)alb=vec3(.52,.51,.49);}
   else{alb=vA.xyz;ro=vA.w;}
   float op=step(uCut,1e5),dl=mix(dayl(vWP),.92,op),up=ty>5.5&&ty<6.5?.45:1.;lm*=mix(1.,lk>2.5?mix(.42,.8,uNight):.8,op);if(lk>2.5&&ty<4.5){alb=mix(alb,vec3(.545,.54,.505)*(.93+.14*fbm(vA.xy*.8+sd*5.)),op*.85);vec2 gq=vA.xy,g1=abs(fract(gq)-.5),g5=abs(fract(gq/5.)-.5);float l1=1.-smoothstep(.006,.006+fw.x*1.3,.5-max(g1.x,g1.y)),l5=1.-smoothstep(.0035,.0035+fw.x*.3,.5-max(g5.x,g5.y));alb*=1.-op*(.26*l1*(1.-smoothstep(.12,.4,fw.x))+.30*l5);float ht=lk>3.25?smoothstep(.46,.54+fw.x,abs(fract((gq.x+gq.y)*.4)-.5)*2.):1.;alb=mix(alb,uVac*(.80+.20*(1.-l5)),uPop*.72*ht);}vec3 amb=uSkyC*dl*(uAmb*.40+.06)*up+uSunC*uSun.y*dl*.045+lc*lm*(.46+.30*hy*max(wN.y,0.)+.12*(1.-hy))*(.85+.15*sin(vWP.x*2.6)*sin(vWP.z*3.4));
   em+=alb*amb;aoS=0.;cl=.93;}
 else if(ty<9.5){float fr=fract((vA.x+vA.y)*1.05),hat=vA.w>.5?smoothstep(.48,.52+fw.x*2.,abs(fr-.5)*2.):1.;alb=mix(vec3(.62,.61,.58),uVac,hat)*.85;em=uVac*.40*hat*uVacI;ro=.5;cl=1.;}
 else if(ty<10.5){alb=vA.xyz;ro=.5;em=alb*(uNight*1.7+.02);}
 else if(ty<11.5){alb=vec3(.36,.35,.34)*(.9+.2*vn(vWP.xz*9.));ro=.95;}
 else{alb=vec3(.012,.036,.022);ro=.8;}
 if(ty>11.5){}else if(ty<4.||ty>9.5){alb=mix(uClay*cl,alb,uReal);ro=mix(.92,ro,uReal);em*=uReal;}else if(ty<8.5){alb=mix(uClay*.9,alb,uReal);}`;
const LV = "varying float vLY;",
  LF = "varying float vLY;uniform float uCut;";
const NOCUT = { uCut: { value: 1e6 } };
export const heroMat = (cut = true) =>
  mat({
    lib: HLIB,
    vdecl: VD + LV,
    fdecl: VD_F + LF,
    vert: VV + "vLY=position.y;",
    surf: HSURF,
    uniforms: cut ? HU : { ...HU, ...NOCUT },
    params: { side: THREE.DoubleSide },
  });
/** 자른 모형의 그림자 */
export const heroDepth = () => {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uCut = HU.uCut;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vLY;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLY=position.y;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + LF)
      .replace("void main() {", "void main() {\nif(vLY>uCut)discard;");
  };
  return m;
};
export const glassMat = (cut = true) =>
  mat({
    vdecl: VD + LV,
    fdecl: VD_F + LF,
    vert: VV + "vLY=position.y;",
    uniforms: cut ? HU : { ...HU, ...NOCUT },
    glass: true,
    flatEnv: 0.85,
    params: { transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.FrontSide, roughness: 0.05 },
    surf: `if(vLY>uCut)discard;vec3 wb=(h32(vA.zw*7.1)-.5)*.035;bump=vec3(wb.x,wb.y,wb.z)+vec3(vn(vWP.xy*.7+vA.z*9.)-.5,vn(vWP.zy*.8)-.5,vn(vWP.yx*.6+4.)-.5)*.02;alb=vec3(0.);ro=.05;spec=.075;float cf=1.-max(dot(wN,wV),0.);float F=.075+.925*pow(cf,5.);gA=mix(.55,mix(.20,.36,vB.x)+(1.-.28)*F,uReal);em=mix(uClay*.32,vec3(.012,.018,.016)*uSkyC,uReal);`,
  });
export interface Floor3 {
  lv: number;
  y0: number;
  h: number;
  grp: any;
  body: any;
  glass: any;
  ceil: any;
  poche: any;
  status: number;
  poly: number[][];
  plan: any;
  lime: any;
}
export interface Hero {
  group: any;
  floors: Floor3[];
  roof: any;
  H: number;
  fh: number;
  ring: number[][];
  front: number[];
  mid: number[];
  style: number;
  shop: number[];
  edges: any[];
  radius: number;
  /** 건물 바닥 넓이(㎡) */
  area: number;
  dispose(): void;
  apart(k: number, step: number): void;
  tris: number;
}
const inkM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.03, 0.018), side: THREE.DoubleSide }),
  chalkM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 1.15, 1.1), side: THREE.DoubleSide });
/** 고른 층의 테두리 — 먹색 띠 가운데 흰 줄이라 어떤 벽 위에서도 보인다. `low` 는 바닥 쪽, `high` 는 천장 쪽과 모서리 */
/** `w` = 줄 굵기(m) */
export function floorFrame(ring: number[][], h: number, w = 0.13) {
  const n = ring.length,
    E = ring.map((a, i) => {
      const b = ring[(i + 1) % n],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return { a, L, t: [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n: [(b[1] - a[1]) / L, -(b[0] - a[0]) / L] };
    });
  const strip = (m: THREE.Material, dd: number, parts: number[][], post: number) => {
    const p: number[] = [],
      quad = (e: (typeof E)[0], u0: number, u1: number, y0: number, y1: number) => {
        const q = (u: number, y: number) => [e.a[0] + e.t[0] * u + e.n[0] * dd, y, -(e.a[1] + e.t[1] * u + e.n[1] * dd)];
        p.push(...q(u0, y0), ...q(u1, y0), ...q(u1, y1), ...q(u0, y0), ...q(u1, y1), ...q(u0, y1));
      };
    E.forEach((e, i) => {
      const w = E[(i + n - 1) % n],
        x = E[(i + 1) % n],
        c0 = w.t[0] * e.t[1] - w.t[1] * e.t[0] > 0.3,
        c1 = e.t[0] * x.t[1] - e.t[1] * x.t[0] > 0.3;
      for (const [y0, y1] of parts) quad(e, c0 ? -dd : 0, e.L + (c1 ? dd : 0), y0, y1);
      if (post) {
        if (c0) quad(e, -dd, -dd + post, 0, h);
        if (c1) quad(e, e.L + dd - post, e.L + dd, 0, h);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    return new THREE.Mesh(g, m);
  };
  const low = new THREE.Group(),
    high = new THREE.Group();
  low.add(strip(inkM, 0.17, [[0, w]], 0), strip(chalkM, 0.178, [[w * 0.35, w * 0.65]], 0));
  high.add(strip(inkM, 0.17, [[h - w, h]], w), strip(chalkM, 0.178, [[h - w * 0.65, h - w * 0.35]], 0));
  return {
    low,
    high,
    dispose() {
      [low, high].forEach((g) => {
        g.removeFromParent();
        g.children.forEach((m) => (m as THREE.Mesh).geometry.dispose());
      });
    },
  };
}
/** 전면(주소 도로 쪽) 벽과 방향. `dir` = 화면 쪽에서 이미 정한 길 방향 — 있으면 평면도와 같은 쪽을 고른다 */
export function frontOf(city: any, k: number, name?: string | null, dir?: readonly number[] | null) {
  const r = city.rings[k],
    code = city.codes[k],
    n = r.length;
  let best = -1,
    bs = -1e9;
  const rd = city.roads.filter((q: any) => q.n && q.n === name);
  for (let i = 0; i < n; i++) {
    const a = r[i],
      b = r[(i + 1) % n],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1.2) continue;
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      nx = (b[1] - a[1]) / L,
      ny = -(b[0] - a[0]) / L;
    let d = 60,
      fc = 0;
    for (const q of rd.length ? rd : city.roads)
      for (let j = 0; j + 1 < q.p.length; j++) {
        const p = q.p[j],
          e = q.p[j + 1],
          dx = e[0] - p[0],
          dy = e[1] - p[1],
          t = Math.max(0, Math.min(1, ((m[0] - p[0]) * dx + (m[1] - p[1]) * dy) / (dx * dx + dy * dy || 1))),
          vx = p[0] + dx * t - m[0],
          vy = p[1] + dy * t - m[1],
          D = Math.hypot(vx, vy);
        if (D < d) {
          d = D;
          fc = (vx * nx + vy * ny) / (D || 1);
        }
      }
    const s = (code[i] === "2" ? 6 : code[i] === "0" ? -30 : 0) + fc * 12 - d * 0.55 + Math.min(L, 14) * 0.5 + (dir ? (nx * dir[0] + ny * dir[1]) * 24 : 0);
    if (s > bs) {
      bs = s;
      best = i;
    }
  }
  const a = r[best],
    b = r[(best + 1) % n],
    L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { edge: best, dir: [(b[1] - a[1]) / L, -(b[0] - a[0]) / L], mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], L };
}
export function buildHero(city: any, t: SceneBuilding, mats: { body: any; glass: any; depth?: any }): Hero {
  const k = t.k,
    r: number[][] = city.rings[k],
    code: string = city.codes[k],
    n = r.length,
    known = city.g.B[k][1] > 0,
    fa = Math.max(1, t.above),
    H: number = known ? city.hs[k] : t.h || fa * 3.3,
    fh = H / fa,
    seed = rng(k * 7919 + 13)(),
    R = rng(k * 31 + 7),
    area = Math.abs(sarea(r)),
    yr = t.year,
    st = styleOf(seed, H, yr, area);
  const fr = frontOf(city, k, t.road, t.front),
    inner = offsetRing(r as any, -0.24) as any as number[][],
    tower = fa > 9;
  const ed = r.map((a, i) => {
    const b = r[(i + 1) % n],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-3;
    return { a, b, L, t: [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n: [(b[1] - a[1]) / L, -(b[0] - a[0]) / L], k: +code[i] };
  });
  if (ed[fr.edge] && ed[fr.edge].k === 0) ed[fr.edge].k = 1;
  ed[fr.edge].k = 2;
  const h11 = (p: number) => {
    const f = (x: number) => x - Math.floor(x);
    p = f(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return f(p);
  };
  const W = (E: any, u: number, y: number, d = 0) => [E.a[0] + E.t[0] * u + E.n[0] * d, y, -(E.a[1] + E.t[1] * u + E.n[1] * d)];
  const N = (E: any, s = 1) => [E.n[0] * s, 0, -E.n[1] * s];
  const bays = (E: any, gf: boolean) => {
    let tb = [3, 3.2, 2.9, 2.6, 1.55, 3.5][st],
      rw = [0.54, 0.74, 0.6, 0.95, 0.95, 0.82][st],
      y0 = [0.95, 0.85, 0.95, 0.8, 0.12, 0.45][st],
      y1 = [2.4, 2.65, 2.45, 2.65, fh - 0.12, 2.75][st];
    rw *= 0.92 + 0.12 * h11(seed * 41.3);
    y1 = Math.min(y1, fh - 0.35 + (st === 4 ? 0.25 : 0));
    if (E.k < 2 && st !== 4) rw *= 0.72;
    if (gf) {
      tb = 3.7;
      rw = 0.94;
      y0 = 0.12;
      y1 = Math.max(2.1, fh - 0.92);
    }
    if (E.k < 1 || E.L < 1.7) return [];
    const m = 0.42,
      nb = Math.max(1, Math.floor((E.L - 2 * m) / tb + 0.4)),
      bw = (E.L - 2 * m) / nb;
    return Array.from({ length: nb }, (_, i) => ({
      u0: m + bw * (i + (1 - rw) / 2),
      u1: m + bw * (i + (1 + rw) / 2),
      y0,
      y1,
      c: m + bw * (i + 0.5),
      bw,
    }));
  };
  const group = new THREE.Group(),
    floors: Floor3[] = [];
  let tris = 0;
  const FC = st === 0 || st === 2 ? (h11(seed * 8.3) > 0.45 ? [0.78, 0.78, 0.76] : [0.16, 0.13, 0.11]) : [0.11, 0.115, 0.12];
  const solid = (g: Geo, c: number[], ro = 0.6, ty = 1) => {
    g.A = [c[0], c[1], c[2], ro];
    g.B = [seed, ty, 0, 0];
  };
  /** 벽에 붙는 상자: u0~u1, y0~y1, 깊이 d0(안)~d1(밖) */
  const slab = (g: Geo, E: any, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number) => {
    g.quad([W(E, u0, y0, d1), W(E, u1, y0, d1), W(E, u1, y1, d1), W(E, u0, y1, d1)], N(E));
    const T = [E.t[0], 0, -E.t[1]],
      M = [-T[0], 0, -T[2]];
    g.quad([W(E, u1, y0, d1), W(E, u1, y0, d0), W(E, u1, y1, d0), W(E, u1, y1, d1)], T);
    g.quad([W(E, u0, y0, d0), W(E, u0, y0, d1), W(E, u0, y1, d1), W(E, u0, y1, d0)], M);
    g.quad([W(E, u0, y1, d1), W(E, u1, y1, d1), W(E, u1, y1, d0), W(E, u0, y1, d0)], [0, 1, 0]);
    g.quad([W(E, u0, y0, d0), W(E, u1, y0, d0), W(E, u1, y0, d1), W(E, u0, y0, d1)], [0, -1, 0]);
  };
  const use = (s: string) =>
    /음식|카페|주점|제과/.test(s) ? 1 : /사무|업무|학원|교육|의원|병원/.test(s) ? 2 : /주택|주거|숙박|고시/.test(s) ? 3 : 0;
  // 지하층은 땅속이라 겉모습에서는 숨기고, 층별·실내에서만 땅 위로 올려 보인다
  const all = [...Array.from({ length: t.below }, (_, i) => i - t.below), ...Array.from({ length: fa }, (_, i) => i + 1)];
  for (const lv of all) {
    const f: SceneFloor = t.floors.find((q) => q.lv === lv) || { lv, st: UNKNOWN_FLOOR, area: null, excl: null, purps: "", units: [] },
      Y = lv > 0 ? (lv - 1) * fh : 0,
      gf = lv === 1,
      vacant = f.st <= 1,
      us = use(f.purps),
      ws = lv < 0 ? 5 : st,
      g = new Geo(),
      gl = new Geo(),
      ce = new Geo(),
      lm = new Geo(),
      po = new Geo(),
      cy = fh - 0.3,
      lamp = vacant ? 3 + f.st * 0.5 : f.st === 2 || lv < 0 ? (us === 2 ? 2 : 1) : R() < 0.45 ? (R() < 0.5 ? 1 : 2) : 0;
    const inn = (ty: number, A: number[]) => {
      g.A = A;
      g.B = [seed, ty, lamp, Y + cy];
    };
    ed.forEach((E, ei) => {
      const shopE = gf && E.k === 2,
        bs = lv < 0 ? [] : bays(E, shopE),
        wall = (u0: number, u1: number, a: number, b: number) => {
          if (u1 - u0 < 0.01 || b - a < 0.01) return;
          u0 -= 0.004;
          u1 += 0.004;
          a -= 0.004;
          b += 0.004;
          g.B = [seed, 0, 0, ws];
          g.A = [0, 0, E.L, H];
          g.quad([W(E, u0, a), W(E, u1, a), W(E, u1, b), W(E, u0, b)], N(E), [
            [u0, Y + a],
            [u1, Y + a],
            [u1, Y + b],
            [u0, Y + b],
          ]);
        };
      const inw = (u0: number, u1: number, a: number, b: number) => {
        if (u1 - u0 < 0.01 || b - a < 0.01) return;
        inn(5, [0, 0, 0, vacant ? 0 : 1]);
        g.quad([W(E, u1, a, -0.24), W(E, u0, a, -0.24), W(E, u0, b, -0.24), W(E, u1, b, -0.24)], N(E, -1), [
          [u1, a],
          [u0, a],
          [u0, b],
          [u1, b],
        ]);
      };
      po.B = [seed, 12, 0, 0];
      po.A = [0, 0, 0, 0];
      const pch = (u0: number, u1: number) => {
        if (u1 - u0 > 0.02)
          po.quad([W(E, u0, PC, 0), W(E, u1, PC, 0), W(E, Math.min(u1, E.L), PC, -0.24), W(E, Math.max(u0, 0), PC, -0.24)], [0, 1, 0]);
      };
      {
        let q = 0;
        for (const w of bs)
          if (w.y0 < CUT && w.y1 > CUT) {
            pch(q, w.u0);
            q = w.u1;
          }
        pch(q, E.L);
      }
      if (!bs.length) {
        wall(0, E.L, 0, fh);
        inw(0.24, E.L - 0.24, 0.02, cy);
        return;
      }
      const a = bs[0].y0,
        b = bs[0].y1;
      wall(0, E.L, 0, a);
      wall(0, E.L, b, fh);
      inw(0.24, E.L - 0.24, 0.02, a);
      inw(0.24, E.L - 0.24, b, cy);
      let p = 0;
      [...bs, null].forEach((w) => {
        const q = w ? w.u0 : E.L;
        wall(p, q, a, b);
        inw(Math.max(p, 0.24), Math.min(q, E.L - 0.24), a, b);
        if (w) p = w.u1;
      });
      const mainDoor = shopE && ei === fr.edge ? Math.floor(bs.length / 2) : -1;
      bs.forEach((w, wi) => {
        const RV = shopE ? 0.3 : 0.17,
          T = [E.t[0], 0, -E.t[1]],
          M = [-T[0], 0, -T[2]];
        const y00 = w.y0;
        // 창 옆면·윗면·아랫면
        if (st === 0 || st === 1) solid(g, st === 0 ? [0.5, 0.48, 0.45] : [0.6, 0.57, 0.52], 0.8);
        else {
          g.B = [seed, 0, 0, st];
          g.A = [0, 0, E.L, H];
        }
        const uv = [
          [0, Y],
          [RV, Y],
          [RV, Y + 1],
          [0, Y + 1],
        ];
        g.quad([W(E, w.u0, y00), W(E, w.u0, y00, -RV - 0.07), W(E, w.u0, b, -RV - 0.07), W(E, w.u0, b)], T, st === 0 || st === 1 ? undefined : uv);
        g.quad([W(E, w.u1, y00, -RV - 0.07), W(E, w.u1, y00), W(E, w.u1, b), W(E, w.u1, b, -RV - 0.07)], M, st === 0 || st === 1 ? undefined : uv);
        g.quad(
          [W(E, w.u0, b, -RV - 0.07), W(E, w.u1, b, -RV - 0.07), W(E, w.u1, b), W(E, w.u0, b)],
          [0, -1, 0],
          st === 0 || st === 1 ? undefined : uv,
        );
        if (!shopE) {
          solid(g, [0.64, 0.62, 0.58], 0.8);
          slab(g, E, w.u0 - 0.05, w.u1 + 0.05, y00 - 0.07, y00, -RV, 0.045);
        } else {
          solid(g, [0.3, 0.3, 0.3], 0.6);
          g.quad([W(E, w.u0, y00, 0), W(E, w.u1, y00, 0), W(E, w.u1, y00, -RV - 0.07), W(E, w.u0, y00, -RV - 0.07)], [0, 1, 0]);
        }
        // 틀
        const fr2 = 0.055,
          F = shopE ? [0.1, 0.105, 0.11] : FC,
          d0 = -RV - 0.06,
          d1 = -RV + 0.015,
          z = -RV - 0.02,
          wd = w.u1 - w.u0,
          door = wi === mainDoor;
        solid(g, F, 0.42, 2);
        const fbx = (u0: number, u1: number, a0: number, b0: number) => slab(g, E, u0, u1, a0, b0, d0, d1);
        fbx(w.u0, w.u0 + fr2, y00, b);
        fbx(w.u1 - fr2, w.u1, y00, b);
        fbx(w.u0 + fr2, w.u1 - fr2, b - fr2, b);
        fbx(w.u0 + fr2, w.u1 - fr2, y00, y00 + fr2);
        const cols: number[] = shopE
          ? wd > 2.4
            ? [w.u0 + wd * 0.33, w.u0 + wd * 0.67]
            : wd > 1.3
              ? [w.u0 + wd / 2]
              : []
          : st === 4
            ? []
            : wd > 1
              ? wd > 2.6
                ? [w.u0 + wd / 3, w.u0 + (2 * wd) / 3]
                : [w.u0 + wd / 2]
              : [];
        cols.forEach((u) => fbx(u - 0.027, u + 0.027, y00 + fr2, b - fr2));
        const tr = shopE ? 2.2 : st === 1 || st === 3 || st === 5 ? y00 + 0.62 * (b - y00) : 0;
        if (tr && tr < b - 0.25 && !tower) fbx(w.u0 + fr2, w.u1 - fr2, tr - 0.024, tr + 0.024);
        if (door) {
          solid(g, [0.62, 0.62, 0.6], 0.3, 2);
          const cu = (w.u0 + w.u1) / 2;
          slab(g, E, cu - 0.12, cu - 0.085, 0.8, 1.5, z + 0.03, z + 0.09);
          slab(g, E, cu + 0.085, cu + 0.12, 0.8, 1.5, z + 0.03, z + 0.09);
        }
        // 유리
        const us2 = [w.u0 + fr2, ...cols, w.u1 - fr2];
        for (let q = 0; q + 1 < us2.length; q++) {
          gl.B = [vacant ? 0 : R(), 0, 0, 0];
          gl.A = [0, 0, R(), R()];
          gl.quad([W(E, us2[q], y00 + fr2, z), W(E, us2[q + 1], y00 + fr2, z), W(E, us2[q + 1], b - fr2, z), W(E, us2[q], b - fr2, z)], N(E));
        }
        // 블라인드·커튼
        if (!vacant && !shopE && R() < (us === 3 ? 0.75 : 0.5)) {
          const hb = (us === 3 ? 0.35 + R() * 0.65 : 0.2 + R() * 0.6) * (b - y00),
            c = us === 3 ? [0.74, 0.69, 0.6] : [0.78, 0.78, 0.76];
          g.A = [c[0], c[1], c[2], 0.95];
          g.B = [seed, 7, lamp, Y + cy];
          if (us === 3 && R() < 0.6) {
            const q = wd * (0.16 + R() * 0.2);
            slab(g, E, w.u0, w.u0 + q, y00, b, -RV - 0.2, -RV - 0.15);
            slab(g, E, w.u1 - q, w.u1, y00, b, -RV - 0.2, -RV - 0.15);
          } else slab(g, E, w.u0 + 0.03, w.u1 - 0.03, b - hb, b, -RV - 0.14, -RV - 0.12);
        }
        // 임대 안내
        if (vacant && E.k === 2 && wi === (mainDoor >= 0 ? (mainDoor + 1) % bs.length : Math.floor(bs.length / 2)) && wd > 1.1) {
          lm.A = [0, 0, 0, 0];
          lm.B = [0, 1, 0, 0];
          const cu = (w.u0 + w.u1) / 2 + (shopE ? wd * 0.0 : 0),
            hw = Math.min(0.62, wd * 0.3),
            my = shopE ? 1.35 : (y00 + b) / 2,
            hh = hw * 0.62;
          lm.quad(
            [
              W(E, cu - hw, my - hh, z + 0.012),
              W(E, cu + hw, my - hh, z + 0.012),
              W(E, cu + hw, my + hh, z + 0.012),
              W(E, cu - hw, my + hh, z + 0.012),
            ],
            N(E),
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
            ],
          );
        }
      });
      // 1층 간판과 차양
      if (shopE) {
        const sy0 = Math.max(b + 0.1, fh - 0.8),
          sy1 = fh - 0.12,
          pal = [
            [0.8, 0.78, 0.73],
            [0.12, 0.13, 0.14],
            [0.46, 0.18, 0.14],
            [0.16, 0.25, 0.36],
            [0.2, 0.29, 0.24],
            [0.6, 0.49, 0.31],
          ];
        if (sy1 - sy0 > 0.3)
          bs.forEach((w) => {
            if (vacant) {
              solid(g, [0.55, 0.55, 0.53], 0.7);
              slab(g, E, w.u0, w.u1, sy0, sy1, 0, 0.07);
              return;
            }
            const c = pal[Math.floor(R() * pal.length)];
            g.A = [...c, 1];
            g.B = [seed, 10, 0, 0];
            slab(g, E, w.u0 + 0.02, w.u1 - 0.02, sy0, sy1, 0, 0.16);
            const tc = c[0] > 0.7 ? [0.12, 0.12, 0.12] : [0.92, 0.91, 0.88];
            g.A = [...tc, 1];
            const u = w.u0 + 0.26,
              my = (sy0 + sy1) / 2,
              ml = Math.max(0.3, (w.u1 - u - 0.6) * (0.42 + R() * 0.4));
            slab(g, E, u, u + 0.24, my - 0.12, my + 0.12, 0.16, 0.185);
            slab(g, E, u + 0.38, u + 0.38 + ml, my - 0.045, my + 0.045, 0.16, 0.185);
            if (R() < 0.4) {
              solid(g, c[0] > 0.7 ? [0.72, 0.7, 0.65] : c, 0.95);
              const v0 = sy0 - 0.06,
                dp = 1.05,
                p4 = [W(E, w.u0, v0, 0.05), W(E, w.u1, v0, 0.05), W(E, w.u1, v0 - 0.42, dp), W(E, w.u0, v0 - 0.42, dp)];
              g.quad([p4[3], p4[2], p4[1], p4[0]], [E.n[0] * 0.37, 0.93, -E.n[1] * 0.37]);
              slab(g, E, w.u0, w.u1, v0 - 0.6, v0 - 0.42, dp - 0.02, dp);
            }
          });
      }
      // 층 사이 띠, 모서리 돌림
      if (st === 1 && lv > 1) {
        solid(g, [0.52, 0.5, 0.46], 0.8);
        slab(g, E, 0, E.L, -0.05, 0.09, 0, 0.035);
      }
      if (st === 0 && lv > 1) {
        solid(g, [0.62, 0.59, 0.54], 0.85);
        slab(g, E, 0, E.L, -0.06, 0.1, 0, 0.03);
      }
      if (st === 4 || st === 3) {
        solid(g, [0.2, 0.21, 0.22], 0.4, 2);
        slab(g, E, 0, E.L, -0.05, 0.07, 0, 0.06);
      }
      if (gf) {
        solid(g, [0.33, 0.33, 0.33], 0.85);
        slab(g, E, 0, E.L, 0, 0.1, 0, 0.05);
      }
      // 벽걸이 실외기
      if (lv > 1 && E.k === 1 && E.L > 4 && R() < 0.7 && !tower) {
        const u = 0.5 + R() * (E.L - 1.6);
        solid(g, [0.8, 0.8, 0.78], 0.5);
        slab(g, E, u, u + 0.82, 0.12, 0.72, 0.08, 0.4);
        solid(g, [0.14, 0.15, 0.16], 0.6);
        slab(g, E, u + 0.2, u + 0.66, 0.2, 0.64, 0.4, 0.41);
        solid(g, [0.6, 0.6, 0.6], 0.5, 2);
        slab(g, E, u, u + 0.82, 0.06, 0.11, 0, 0.42);
      }
      // 빈 층 띠
      if (vacant) {
        lm.A = [0, 0, 0, f.st];
        lm.B = [seed, 9, 0, 0];
        const dd = 0.075;
        const uvq = (u0: number, u1: number, a0: number, b0: number, nr: number[], P: number[][]) => {
          lm.quad(P, nr, [
            [u0, a0],
            [u1, a0],
            [u1, b0],
            [u0, b0],
          ]);
        };
        const cut = 0.24;
        for (const [p0, p1] of [[-0.02, cut]]) {
          uvq(-dd, E.L + dd, p0, p1, N(E), [W(E, -dd, p0, dd), W(E, E.L + dd, p0, dd), W(E, E.L + dd, p1, dd), W(E, -dd, p1, dd)]);
          uvq(-dd, E.L + dd, 0, dd, [0, 1, 0], [W(E, -dd, p1, dd), W(E, E.L + dd, p1, dd), W(E, E.L + dd, p1, 0), W(E, -dd, p1, 0)]);
          uvq(-dd, E.L + dd, 0, dd, [0, -1, 0], [W(E, -dd, p0, 0), W(E, E.L + dd, p0, 0), W(E, E.L + dd, p0, dd), W(E, -dd, p0, dd)]);
        }
      }
    });
    // 바닥판(두께 0.28)과 천장
    const plan: any = planLayout(r as any as Point[], f.units, f.area || area, {
        front: (t.front ?? fr.dir) as any,
        exclEst: f.excl ?? (vacant && !f.units.length ? (f.area || area) * 0.75 : null),
        ground: gf,
        elevators: t.lifts,
        stairM2: f.stair ?? null,
        multiStory: all.length > 1,
      } as any),
      ang = plan.angle,
      ca = Math.cos(ang),
      sa = Math.sin(ang),
      ax = (p: number[]) => [p[0] * ca + p[1] * sa, -p[0] * sa + p[1] * ca];
    const plate = (q: Geo, y: number, up: number, ty: number, fin: number) => {
      q.B = [seed, ty, lamp, Y + cy];
      const o2 = sarea(inner) > 0 ? inner : inner.slice().reverse(),
        sh = o2.map((p) => new THREE.Vector2(p[0], p[1])),
        tr = THREE.ShapeUtils.triangulateShape(sh, []),
        b0 = q.p.length / 3;
      q.A = [0, 0, 0, fin];
      o2.forEach((p) => {
        const w = ax(p);
        q.v(p[0], y, -p[1], 0, up, 0, w[0], w[1]);
      });
      tr.forEach((c) => (up > 0 ? q.tri(b0 + c[0], b0 + c[1], b0 + c[2]) : q.tri(b0 + c[0], b0 + c[2], b0 + c[1])));
    };
    plate(g, 0.02, 1, 4, vacant ? 0 : us === 2 ? 3 : us === 3 ? 1 : us === 1 ? 1 : 2);
    plate(ce, cy, -1, 6, vacant ? 0 : 1);
    g.B = [seed, 11, 0, 0];
    g.A = [0, 0, 0, 0];
    if (lv !== 1) g.flat(r, [], -0.02, -1);
    // 칸막이: 공용·계단·승강기
    const edgeOn = (p: number[], q: number[]) => {
      const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      return ed.some((E) => {
        const u = (m[0] - E.a[0]) * E.t[0] + (m[1] - E.a[1]) * E.t[1],
          d = Math.abs((m[0] - E.a[0]) * E.n[0] + (m[1] - E.a[1]) * E.n[1]);
        return u > -0.2 && u < E.L + 0.2 && d < 0.35;
      });
    };
    const seen = new Set<string>();
    plan.pieces.forEach((pc: any) => {
      if (pc.kind === "lease") return;
      pc.poly.forEach((p: number[], i: number) => {
        const q = pc.poly[(i + 1) % pc.poly.length],
          L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (L < 0.3 || edgeOn(p, q)) return;
        const ky = [(p[0] + q[0]).toFixed(0), (p[1] + q[1]).toFixed(0)].join();
        if (seen.has(ky)) return;
        seen.add(ky);
        g.A = [0.78, 0.765, 0.73, 0.95];
        g.B = [seed, 7, lamp, Y + cy];
        g.box((p[0] + q[0]) / 2, -(p[1] + q[1]) / 2, L, 0.12, 0.02, cy, [(q[0] - p[0]) / L, -(q[1] - p[1]) / L]);
        po.B = [seed, 12, 0, 0];
        {
          const tx = (q[0] - p[0]) / L,
            ty = (q[1] - p[1]) / L,
            c = (a: number[], s: number) => [a[0] - ty * s * 0.06, PC, -(a[1] + tx * s * 0.06)];
          po.quad([c(p, -1), c(q, -1), c(q, 1), c(p, 1)], [0, 1, 0]);
        }
        if (L > 1.6 && (pc.kind === "common" || pc.kind === "stair")) {
          g.A = [0.35, 0.31, 0.27, 0.5];
          g.box((p[0] + q[0]) / 2, -(p[1] + q[1]) / 2, 0.95, 0.17, 0.02, 2.1, [(q[0] - p[0]) / L, -(q[1] - p[1]) / L]);
        }
      });
      if (pc.kind === "stair") {
        const c = pc.at,
          w = Math.min(pc.w, pc.h) * 0.8,
          l = Math.max(pc.w, pc.h) * 0.85,
          horiz = pc.w > pc.h,
          tx = horiz ? [ca, sa] : [-sa, ca],
          ns = 9;
        g.A = [0.6, 0.59, 0.57, 0.9];
        for (let i = 0; i < ns; i++) {
          const u = -l / 2 + (l * (i + 0.5)) / ns;
          g.box(c[0] + tx[0] * u, -(c[1] + tx[1] * u), l / ns, w, 0.02, 0.02 + (((cy - 0.1) * (i + 1)) / ns) * 0.5, [tx[0], -tx[1]]);
        }
      }
    });
    // 가구(표현용)
    const lease = plan.pieces.find((p: any) => p.kind === "lease"),
      poly = (lease?.poly as number[][]) || inner,
      okp = (x: number, y: number, m: number) =>
        [
          [m, m],
          [-m, m],
          [m, -m],
          [-m, -m],
        ].every((d) => {
          const q = [x + d[0], y + d[1]] as any;
          return pointInRing(poly as any, q) && pointInRing(inner as any, q);
        }) && !plan.pieces.some((p: any) => p !== lease && p.kind !== "unit" && pointInRing(p.poly, [x, y] as any));
    const ext =
        us === 1 ? [-1.1, 1.1, -0.5, 0.5] : us === 2 ? [-0.8, 0.8, -1.0, 0.45] : us === 3 ? [-1.05, 1.05, -1.35, 0.55] : [-0.85, 0.85, -0.5, 0.5],
      fit = (x: number, y: number) => {
        for (const i of [0, 0.5, 1])
          for (const j of [0, 0.5, 1]) {
            const dx = ext[0] + (ext[1] - ext[0]) * i,
              dy = ext[2] + (ext[3] - ext[2]) * j,
              q = [x + dx * ca - dy * sa, y + dx * sa + dy * ca] as any;
            if (
              !pointInRing(poly as any, q) ||
              !pointInRing(inner as any, q) ||
              plan.pieces.some((p: any) => p !== lease && p.kind !== "unit" && pointInRing(p.poly, q))
            )
              return false;
          }
        return true;
      };
    const T0 = [ca, -sa],
      bx = (x: number, y: number, w: number, d: number, a: number, b: number, c: number[], ro = 0.7) => {
        g.A = [c[0], c[1], c[2], ro];
        g.B = [seed, 7, lamp, Y + cy];
        g.box(x, -y, w, d, a, b, T0);
      };
    if (!vacant && !tower && lv <= 8) {
      const q = poly.map(ax),
        x0 = Math.min(...q.map((p) => p[0])),
        x1 = Math.max(...q.map((p) => p[0])),
        yy0 = Math.min(...q.map((p) => p[1])),
        y1 = Math.max(...q.map((p) => p[1])),
        step = us === 1 ? [1.9, 1.7] : us === 2 ? [2.2, 1.9] : us === 3 ? [3.4, 3] : [2.4, 1.9];
      let cnt = 0;
      for (let x = x0 + 1; x < x1 - 0.6 && cnt < 70; x += step[0])
        for (let y = yy0 + 1; y < y1 - 0.6; y += step[1]) {
          const wx = x * ca - y * sa,
            wy = x * sa + y * ca,
            off = (dx: number, dy: number) => [wx + dx * ca - dy * sa, wy + dx * sa + dy * ca];
          if (!fit(wx, wy) || R() < 0.14) continue;
          cnt++;
          if (us === 1) {
            bx(wx, wy, 0.7, 0.7, 0.72, 0.76, [0.46, 0.32, 0.2], 0.4);
            bx(wx, wy, 0.07, 0.07, 0.02, 0.72, [0.12, 0.12, 0.12]);
            for (const s of [-1, 1]) {
              const p = off(s * 0.62, 0);
              bx(p[0], p[1], 0.4, 0.4, 0.42, 0.46, [0.2, 0.17, 0.14]);
              const b2 = off(s * 0.81, 0);
              bx(b2[0], b2[1], 0.04, 0.4, 0.46, 0.85, [0.2, 0.17, 0.14]);
            }
          } else if (us === 2) {
            bx(wx, wy, 1.4, 0.7, 0.71, 0.74, [0.82, 0.8, 0.76], 0.5);
            bx(wx, wy, 1.3, 0.04, 0.02, 0.7, [0.7, 0.7, 0.7]);
            const m = off(0, 0.2);
            bx(m[0], m[1], 0.56, 0.05, 0.85, 1.2, [0.05, 0.05, 0.06], 0.3);
            const c = off(0, -0.62);
            bx(c[0], c[1], 0.46, 0.46, 0.42, 0.5, [0.16, 0.18, 0.21]);
            const c2 = off(0, -0.84);
            bx(c2[0], c2[1], 0.44, 0.06, 0.5, 1.02, [0.16, 0.18, 0.21]);
          } else if (us === 3) {
            bx(wx, wy, 1.9, 0.85, 0.02, 0.42, [0.52, 0.5, 0.46]);
            const b2 = off(0, 0.36);
            bx(b2[0], b2[1], 1.9, 0.18, 0.42, 0.82, [0.48, 0.46, 0.42]);
            const q2 = off(0, -1);
            bx(q2[0], q2[1], 1, 0.5, 0.02, 0.36, [0.42, 0.3, 0.2]);
          } else {
            const c = [
              [0.62, 0.55, 0.45],
              [0.72, 0.7, 0.66],
              [0.3, 0.27, 0.24],
            ][Math.floor(R() * 3)];
            bx(wx, wy, 1.5, 0.75, 0.02, 0.82, c, 0.6);
            for (let i = 0; i < 4; i++) {
              const p = off(-0.5 + i * 0.33, R() * 0.2 - 0.1),
                v = R();
              bx(p[0], p[1], 0.2, 0.26, 0.82, 0.92 + R() * 0.24, [0.3 + v * 0.45, 0.28 + R() * 0.4, 0.26 + R() * 0.4]);
            }
          }
        }
    }
    if (vacant) {
      // 빈 층: 사다리와 자재 몇 개
      const c = lease?.at || [inner.reduce((s, p) => s + p[0], 0) / inner.length, inner.reduce((s, p) => s + p[1], 0) / inner.length];
      if (okp(c[0], c[1], 0.8)) {
        bx(c[0] + 0.6, c[1] + 0.3, 0.9, 0.5, 0.02, 0.28, [0.62, 0.52, 0.38]);
        bx(c[0] - 0.5, c[1] - 0.4, 0.34, 0.34, 0.02, 0.36, [0.8, 0.8, 0.78]);
      }
    }
    const grp = new THREE.Group(),
      mk = (q: Geo, m: any, sh: boolean) => {
        if (q.empty) return null;
        tris += q.ix.length / 3;
        const x = new THREE.Mesh(q.build(), m);
        x.castShadow = sh;
        x.receiveShadow = true;
        x.userData.lv = lv;
        if (sh && mats.depth) x.customDepthMaterial = mats.depth;
        grp.add(x);
        return x;
      };
    const body = mk(g, mats.body, true),
      glass = mk(gl, mats.glass, false),
      ceil = mk(ce, mats.body, true);
    if (glass) glass.renderOrder = 3;
    const bA = new Geo(),
      sA = new Geo();
    if (vacant) {
      // 띠와 안내판을 나눈다
      const src = lm,
        put = (d: Geo, i: number) => {
          const v = src.ix[i],
            k3 = v * 3,
            k4 = v * 4;
          d.ix.push(d.p.length / 3);
          d.p.push(src.p[k3], src.p[k3 + 1], src.p[k3 + 2]);
          d.n.push(src.n[k3], src.n[k3 + 1], src.n[k3 + 2]);
          d.a.push(...src.a.slice(k4, k4 + 4));
          d.b.push(...src.b.slice(k4, k4 + 4));
          d.c.push(1, 1, 1);
        };
      for (let i = 0; i < src.ix.length; i++) put(src.b[src.ix[i] * 4 + 1] > 5 ? bA : sA, i);
    }
    const poche = mk(po, mats.body, false);
    if (poche) poche.visible = false;
    const lime = vacant ? mk(bA, mats.body, false) : null;
    if (vacant && !sA.empty) {
      const s = mk(sA, signMat(), false);
      s!.renderOrder = 2;
    }
    grp.position.y = Y;
    group.add(grp);
    floors.push({ lv, y0: Y, h: fh, grp, body, glass, ceil, poche, status: f.st, poly, plan, lime });
  }
  // ── 옥상 ──
  const g = new Geo(),
    pr = 1.05,
    cap = offsetRing(r as any, 0.05) as any as number[][],
    capI = offsetRing(r as any, -0.3) as any as number[][];
  g.B = [seed, 3, 0, 0];
  g.flat(inner, [], 0.02);
  g.B = [seed, 11, 0, 0];
  g.flat(r, [], -0.02, -1);
  ed.forEach((E, i) => {
    const j = (i + 1) % n;
    g.B = [seed, 0, 0, st];
    g.A = [0, 0, E.L, H];
    g.quad([W(E, 0, 0), W(E, E.L, 0), W(E, E.L, pr), W(E, 0, pr)], N(E), [
      [0, H],
      [E.L, H],
      [E.L, H + pr],
      [0, H + pr],
    ]);
    solid(g, [0.6, 0.59, 0.56], 0.9);
    const a = inner[i],
      b = inner[j];
    g.quad(
      [
        [b[0], 0, -b[1]],
        [a[0], 0, -a[1]],
        [a[0], pr, -a[1]],
        [b[0], pr, -b[1]],
      ],
      N(E, -1),
    );
    solid(g, st === 0 ? [0.66, 0.63, 0.58] : [0.5, 0.5, 0.49], 0.5, st === 0 ? 1 : 2);
    const A = cap[i],
      B = cap[j],
      C = capI[i],
      D = capI[j];
    g.quad(
      [
        [A[0], pr + 0.07, -A[1]],
        [B[0], pr + 0.07, -B[1]],
        [D[0], pr + 0.07, -D[1]],
        [C[0], pr + 0.07, -C[1]],
      ],
      [0, 1, 0],
    );
    g.quad(
      [
        [A[0], pr, -A[1]],
        [B[0], pr, -B[1]],
        [B[0], pr + 0.07, -B[1]],
        [A[0], pr + 0.07, -A[1]],
      ],
      N(E),
    );
    g.quad(
      [
        [D[0], pr, -D[1]],
        [C[0], pr, -C[1]],
        [C[0], pr + 0.07, -C[1]],
        [D[0], pr + 0.07, -D[1]],
      ],
      N(E, -1),
    );
  });
  const P0: any = floors.find((f) => f.lv === 1)!.plan,
    ca = Math.cos(P0.angle),
    sa = Math.sin(P0.angle),
    T0 = [ca, -sa],
    bb = [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))],
    used: number[][] = [];
  const spot = (hw: number, hd: number) => {
    for (let q = 0; q < 40; q++) {
      const x = bb[0] + (bb[2] - bb[0]) * R(),
        y = bb[1] + (bb[3] - bb[1]) * R();
      if (
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
          [0, 0],
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ].every((d) => pointInRing(inner as any, [x + (d[0] * hw * ca - d[1] * hd * sa), y + (d[0] * hw * sa + d[1] * hd * ca)] as any)) &&
        used.every((u) => Math.hypot(u[0] - x, u[1] - y) > u[2] + Math.hypot(hw, hd))
      ) {
        used.push([x, y, Math.hypot(hw, hd)]);
        return [x, y];
      }
    }
    return null;
  };
  const B = (x: number, y: number, w: number, d: number, a: number, b: number, c: number[], ro = 0.7, ty = 1, dx = 0, dy = 0) => {
    solid(g, c, ro, ty);
    g.box(x + dx * ca - dy * sa, -(y + dx * sa + dy * ca), w, d, a, b, T0, true);
  };
  const cy = (x: number, y: number, rad: number, a: number, b: number, c: number[], ro = 0.5, ty = 1) => {
    solid(g, c, ro, ty);
    const m = 18;
    for (let i = 0; i < m; i++) {
      const p = (i / m) * 6.2832,
        q = ((i + 1) / m) * 6.2832,
        A = [x + Math.cos(p) * rad, y + Math.sin(p) * rad],
        D = [x + Math.cos(q) * rad, y + Math.sin(q) * rad],
        k3 = g.p.length / 3;
      g.v(A[0], a, -A[1], Math.cos(p), 0, -Math.sin(p));
      g.v(D[0], a, -D[1], Math.cos(q), 0, -Math.sin(q));
      g.v(D[0], b, -D[1], Math.cos(q), 0, -Math.sin(q));
      g.v(A[0], b, -A[1], Math.cos(p), 0, -Math.sin(p));
      g.tri(k3, k3 + 1, k3 + 2);
      g.tri(k3, k3 + 2, k3 + 3);
      g.quad(
        [
          [A[0], b, -A[1]],
          [D[0], b, -D[1]],
          [x, b + rad * 0.12, -y],
          [x, b + rad * 0.12, -y],
        ],
        [0, 1, 0],
      );
    }
  };
  const ph: any = area > 55 ? spot(1.9, 1.5) : null;
  if (ph) {
    const c = st === 0 ? [0.5, 0.33, 0.26] : [0.66, 0.65, 0.61];
    B(ph[0], ph[1], 3.4, 2.7, 0, 2.55, c, 0.9);
    B(ph[0], ph[1], 3.8, 3.1, 2.55, 2.72, [0.5, 0.5, 0.48], 0.9);
    B(ph[0], ph[1], 0.95, 0.06, 0.02, 2.05, [0.3, 0.33, 0.35], 0.5, 2, 0.6, -1.36);
    B(ph[0], ph[1], 0.7, 0.05, 1.3, 1.9, [0.12, 0.14, 0.16], 0.2, 2, -0.7, -1.36);
    B(ph[0], ph[1], 1.3, 0.7, 2.15, 2.22, [0.5, 0.5, 0.48], 0.9, 1, 0.6, -1.7);
  }
  const nac = Math.min(6, 2 + Math.floor(area / 60)),
    ac = spot(0.55 * nac, 0.6);
  if (ac)
    for (let i = 0; i < nac; i++) {
      const dx = (i - (nac - 1) / 2) * 1.08;
      B(ac[0], ac[1], 0.94, 0.38, 0.16, 1.02, [0.8, 0.8, 0.78], 0.45, 1, dx);
      B(ac[0], ac[1], 0.62, 0.02, 0.28, 0.9, [0.1, 0.11, 0.12], 0.6, 1, dx - 0.1, -0.2);
      for (const s of [-0.36, 0.36]) B(ac[0], ac[1], 0.06, 0.44, 0.02, 0.16, [0.35, 0.35, 0.35], 0.6, 2, dx + s);
      B(ac[0], ac[1], 0.06, 0.8, 0.05, 0.11, [0.86, 0.86, 0.84], 0.7, 1, dx + 0.4, 0.55);
    }
  const tk = area > 90 && R() < 0.75 ? spot(1, 1) : null;
  if (tk) {
    B(tk[0], tk[1], 1.7, 1.7, 0.02, 0.4, [0.55, 0.55, 0.53], 0.9);
    cy(tk[0], tk[1], 0.78, 0.4, 2.0, R() < 0.6 ? [0.7, 0.6, 0.26] : [0.3, 0.44, 0.58]);
  }
  for (let i = 0; i < 2; i++) {
    const v = spot(0.35, 0.35);
    if (v) {
      cy(v[0], v[1], 0.16, 0.02, 0.62, [0.62, 0.62, 0.6], 0.35, 2);
      cy(v[0], v[1], 0.25, 0.62, 0.78, [0.66, 0.66, 0.64], 0.35, 2);
    }
  }
  const pl = area > 80 ? spot(1.3, 0.45) : null;
  if (pl) {
    B(pl[0], pl[1], 2.4, 0.7, 0.02, 0.42, [0.46, 0.33, 0.24], 0.9);
    B(pl[0], pl[1], 2.24, 0.54, 0.42, 0.62, [0.17, 0.26, 0.1], 1);
  }
  // 난간, 피뢰침, 홈통
  if (!tower)
    ed.forEach((E) => {
      if (E.L < 1) return;
      solid(g, [0.55, 0.55, 0.54], 0.35, 2);
      for (const y of [1.3, 1.52]) slab(g, E, 0.12, E.L - 0.12, y, y + 0.035, -0.17, -0.135);
      for (let u = 0.12; u <= E.L - 0.1; u += Math.max(1.1, (E.L - 0.24) / Math.max(1, Math.round((E.L - 0.24) / 1.4))))
        slab(g, E, u - 0.018, u + 0.018, 1.1, 1.55, -0.17, -0.135);
    });
  if (ph) {
    cy(ph[0] + 1.2 * ca, ph[1] + 1.2 * sa, 0.025, 2.7, 5.2, [0.6, 0.6, 0.6], 0.3, 2);
  }
  const side = ed.findIndex((E, i) => i !== fr.edge && E.k > 0 && E.L > 2);
  if (side >= 0) {
    const E = ed[side],
      q = W(E, 0.18, 0, 0.09);
    cy(q[0], -q[2], 0.05, -H, 0.9, [0.62, 0.62, 0.6], 0.4, 2);
  }
  const rm = new THREE.Mesh(g.build(), mats.body);
  rm.castShadow = rm.receiveShadow = true;
  rm.position.y = H;
  rm.userData.lv = 0;
  const roof = new THREE.Group();
  roof.add(rm);
  group.add(roof);
  tris += g.ix.length / 3;
  // 창이 있는 벽 → 실내 채광 계산용
  let m = 0;
  ed.forEach((E) => {
    if (E.k > 0 && E.L > 1.7 && m < 40) {
      HU.uEd.value[m].set(E.a[0], -E.a[1], E.b[0], -E.b[1]);
      HU.uEw.value[m] = [0.54, 0.74, 0.6, 0.95, 0.95, 0.82][st] * (E.k < 2 ? 0.7 : 1);
      m++;
    }
  });
  HU.uEn.value = m;
  const cx = (bb[0] + bb[2]) / 2,
    cyy = (bb[1] + bb[3]) / 2;
  return {
    group,
    floors,
    roof,
    H,
    fh,
    ring: r,
    front: fr.dir,
    mid: [cx, cyy],
    style: st,
    shop: [fr.mid[0] + fr.dir[0] * 1.5, fr.mid[1] + fr.dir[1] * 1.5],
    edges: ed,
    radius: Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2,
    area,
    tris,
    /** 층 벌리기: k = 0 이면 원래 높이, 1 이면 맨 아래층(지하 포함)부터 q m 간격 */
    apart(k, q) {
      floors.forEach((f, i) => {
        f.grp.position.y = f.y0 + (i * q - f.y0) * k;
      });
    },
    dispose() {
      group.traverse((x: any) => x.geometry?.dispose?.());
    },
  };
}
let SM: any = null;
/** 빈 층 창의 임대 안내 */
function signMat() {
  if (SM) return SM;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 318;
  const x = c.getContext("2d")!;
  x.fillStyle = "#f7f7f2";
  x.fillRect(0, 0, 512, 318);
  x.fillStyle = "#16321f";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = "800 190px Pretendard, sans-serif";
  x.fillText("임대", 256, 148);
  x.fillRect(96, 262, 320, 12);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const u = { tS: { value: t } };
  SM = mat({
    lib: "uniform sampler2D tS;",
    vdecl: VD,
    fdecl: VD_F,
    vert: VV,
    uniforms: u,
    surf: "vec4 sx=texture2D(tS,vA.xy);alb=pow(sx.rgb,vec3(2.2))*.9;em=alb*.25;ro=.8;",
  });
  return SM;
}
