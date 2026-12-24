/** 공용 유니폼, 셰이더 조각, 재질 만들기 */
import * as THREE from "three";
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  C3 = (h: any) => new THREE.Color(h);
export const U: Record<string, { value: any }> = {
  uReal: { value: 1 },
  uAmb: { value: 1 },
  uNight: { value: 0 },
  uFogD: { value: 0 },
  uFogC: { value: C3("#dfe6ea") },
  uDet: { value: 1 },
  /** 0 이면 차도 · 보도 · 노면 표시를 땅과 같게 칠한다 */
  uRoad: { value: 1 },
  uSun: { value: V3(0.4, 0.7, 0.5) },
  uSunC: { value: C3("#ffffff") },
  uSkyC: { value: C3("#ffffff") },
  uGndC: { value: C3("#000000") },
  uZen: { value: C3("#5f8fc4") },
  uHor: { value: C3("#dfe8ee") },
  uGlow: { value: C3("#ffe9c8") },
  uClay: { value: C3("#e9e7e1") },
  uVac: { value: C3("#bce04f") },
  uVacI: { value: 1 },
  uVol: { value: null },
  uVolA: { value: new THREE.Vector4() },
  uVolB: { value: new THREE.Vector4(1, 1, 1, 1) },
  uVolC: { value: new THREE.Vector4(1, 1, 1, 1) },
  uFoc: { value: new THREE.Vector4(0, 0, 1e6, 0) },
  uBox: { value: new THREE.Vector4(-1e6, -1e6, 1e6, 1e6) },
  uEdge: { value: 0 },
  /** 거리 1m 앞에서 화면 1px 의 크기(m) — 먹선을 늘 같은 굵기로 긋는다 */
  uPx: { value: 0.0004 },
  /** 건물 뒤로 숨은 선의 토막 길이(m) */
  uDash: { value: 16 },
  /** 실측 범위 — 안은 흰색, 밖은 검은색. 상권을 볼 때 그 밖을 옅게 눌러 어디까지 조사했는지 보인다(지도의 덮개와 같은 뜻) */
  uSpan: { value: null },
  uSpanB: { value: new THREE.Vector4(0, 0, 1, 1) },
};
{
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  U.uSpan.value = t;
}
/** 실측 범위 밖에 곱하는 색 — 모형은 그대로 읽히고, 범위 안의 흰 종이가 떠 보일 만큼만 누른다 */
const OUTSIDE = "vec3(.735,.76,.74)";
export const LIB = /* glsl */ `
#define OUTSIDE ${OUTSIDE}
uniform float uReal,uAmb,uNight,uFogD,uDet,uRoad,uVacI; uniform vec3 uFogC,uSun,uSunC,uSkyC,uGndC,uZen,uHor,uGlow,uClay,uVac; uniform sampler2D uVol,uSpan; uniform vec4 uVolA,uVolB,uVolC,uFoc,uBox,uSpanB;uniform float uEdge;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h32(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.1;a*=.5;}return s;}
vec4 volS(vec3 p){vec2 q=clamp((p.xz-uVolA.xy)*uVolA.zw,0.,1.);float l=clamp(p.y*uVolB.y-.5,0.,uVolB.x-1.),a=floor(l),b=min(a+1.,uVolB.x-1.);vec2 u=q*(uVolC.x-1.)+.5;
 vec2 s=vec2(mod(a,uVolB.z),floor(a/uVolB.z)),t=vec2(mod(b,uVolB.z),floor(b/uVolB.z));return mix(texture2D(uVol,(s*uVolC.x+u)*uVolC.yz),texture2D(uVol,(t*uVolC.x+u)*uVolC.yz),l-a);}
vec3 skyCol(vec3 d){float y=max(d.y,0.),m=max(dot(d,uSun),0.);vec3 c=mix(uHor,uZen,pow(y,.45));c+=uGlow*(pow(m,5.)*.16+pow(m,48.)*.5+pow(m,900.)*4.)*smoothstep(-.12,.05,uSun.y);return c;}
/* 가까이에서만 보이는 무늬를 멀리서 고르게 흐리기 */
float per(float x,float p,float a,float b,float w){w=max(w,1e-4);float A=(x-w*.5)/p,B=(x+w*.5)/p;vec2 q=vec2(floor(A)*(b-a)+clamp(fract(A)-a,0.,b-a),floor(B)*(b-a)+clamp(fract(B)-a,0.,b-a));return clamp((q.y-q.x)/(B-A),0.,1.);}
`;
/** 재질 겉면을 정하는 조각 이름 → GLSL. `surf()`는 alb, ro, me, em, spec, bump(접선 기울기)를 채운다 */
export interface MatOpt {
  lib?: string;
  vert?: string;
  vdecl?: string;
  fdecl?: string;
  surf?: string;
  depthPack?: boolean;
  params?: any;
  uniforms?: Record<string, { value: any }>;
  glass?: boolean;
  flatEnv?: number;
  noFlip?: boolean;
  trans?: string;
}
export function mat(o: MatOpt): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, ...(o.params || {}) });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vWP;\n${o.vdecl || ""}`)
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>\n{vec4 q=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nq=instanceMatrix*q;\n#endif\nvWP=(modelMatrix*q).xyz;}\n${o.vert || ""}`,
      );
    let f = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vWP;\n${LIB}\n${o.fdecl || ""}\n${o.lib || ""}`);
    // 겉면 계산은 노멀을 구한 뒤에 하고, 색·거칠기를 덮어쓴다
    f = f.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      vec3 wN=inverseTransformDirection(normal,viewMatrix),wV=normalize(cameraPosition-vWP);
      vec3 alb=diffuseColor.rgb,em=totalEmissiveRadiance,bump=vec3(0.);float ro=roughnessFactor,me=metalnessFactor,spec=.04,aoS=1.,sunS=1.,gA=1.,thin=0.;
      ${o.surf || ""}
      if(dot(bump,bump)>0.){wN=normalize(wN+bump);normal=normalize((viewMatrix*vec4(wN,0.)).xyz);}
      diffuseColor.rgb=alb;roughnessFactor=clamp(ro,.04,1.);metalnessFactor=me;totalEmissiveRadiance=em;`,
    );
    f = f.replace(
      "#include <lights_physical_fragment>",
      `#include <lights_physical_fragment>\nmaterial.specularColor=mix(vec3(spec),diffuseColor.rgb,metalnessFactor);`,
    );
    if (o.noFlip)
      f = f.replace("#include <normal_fragment_begin>", "float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;");
    f = f.replace(
      "#include <lights_fragment_maps>",
      `
      vec4 vs=volS(vWP+wN*uVolC.w);float vE=max(0.,vs.x*.25+dot(vs.yzw,wN)*.5);
      irradiance+=(uAmb*uSkyC*vE+uGndC*(.62-.38*wN.y)*clamp(vs.x*.16,0.,1.))*aoS;
      #if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
      {vec3 rV=reflect(-wV,wN);float so=clamp((vs.x*.25+dot(vs.yzw,rV)*.5)*.42,0.,1.);radiance+=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness)*mix(so*so,1.,${(o.flatEnv ?? 0).toFixed(2)});}
      #endif`,
    );
    // 햇빛 가림(창 안쪽 등)과 잎처럼 얇은 것의 투과
    f = f.replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
      reflectedLight.directDiffuse*=sunS;reflectedLight.directSpecular*=sunS;`,
    );
    f = f
      .replace(
        "#include <opaque_fragment>",
        `
      ${o.glass ? "" : "{vec2 eb=min(vWP.xz-uBox.xy,uBox.zw-vWP.xz);float fg=1.-exp(-uFogD*uFogD*dot(vWP-cameraPosition,vWP-cameraPosition));fg=max(fg,uEdge*smoothstep(110.,0.,min(eb.x,eb.y))*smoothstep(60.,200.,distance(vWP.xz,uFoc.xy)));outgoingLight=mix(outgoingLight,uFogC,fg);if(uEdge<1.)outgoingLight*=mix(vec3(1.),OUTSIDE,(1.-uEdge)*(1.-texture2D(uSpan,(vWP.xz-uSpanB.xy)*uSpanB.zw).r));}"}
      #include <opaque_fragment>
      ${o.glass ? "gl_FragColor=vec4(outgoingLight,gA);" : ""}`,
      )
      .replace("#include <tonemapping_fragment>", "")
      .replace("#include <colorspace_fragment>", "")
      .replace("#include <fog_fragment>", "")
      .replace("#include <premultiplied_alpha_fragment>", "");
    s.fragmentShader = f;
  };
  const key = JSON.stringify([o.lib, o.vert, o.vdecl, o.fdecl, o.surf, o.glass, o.flatEnv, o.noFlip]);
  m.customProgramCacheKey = () => key;
  return m;
}
export const rng = (s: number) => () => {
  s |= 0;
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** 여러 도형을 한 덩어리로 쌓는 그릇. a4/b4는 셰이더용 값 */
export class Geo {
  p: number[] = [];
  n: number[] = [];
  a: number[] = [];
  b: number[] = [];
  c: number[] = [];
  ix: number[] = [];
  A: number[] = [0, 0, 0, 0];
  B: number[] = [0, 0, 0, 0];
  C: number[] = [1, 1, 1];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u?: number, w?: number) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.a.push(u ?? this.A[0], w ?? this.A[1], this.A[2], this.A[3]);
    this.b.push(...this.B);
    this.c.push(...this.C);
    return this.p.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) {
    this.ix.push(a, b, c);
  }
  /** 꼭짓점 넷(반시계) */
  quad(P: number[][], N: number[], uv?: number[][]) {
    const k = P.map((q, i) => this.v(q[0], q[1], q[2], N[0], N[1], N[2], uv?.[i][0], uv?.[i][1]));
    this.ix.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  /** 상자: 가운데 바닥 x,z · 크기 · y0~y1 · 방향 t(가로축 단위벡터 x,z) */
  box(cx: number, cz: number, w: number, d: number, y0: number, y1: number, t: number[] = [1, 0], bottom = false) {
    const [tx, tz] = t,
      n = [-tz, tx],
      q = (i: number, j: number, y: number) => [cx + (tx * i * w) / 2 + (n[0] * j * d) / 2, y, cz + (tz * i * w) / 2 + (n[1] * j * d) / 2];
    const s: [number, number, number, number, number, number][] = [
      [-1, 1, 1, 1, n[0], n[1]],
      [1, 1, 1, -1, tx, tz],
      [1, -1, -1, -1, -n[0], -n[1]],
      [-1, -1, -1, 1, -tx, -tz],
    ];
    for (const [a, b, c, e, nx, nz] of s) this.quad([q(a, b, y0), q(c, e, y0), q(c, e, y1), q(a, b, y1)], [nx, 0, nz]);
    this.quad([q(-1, 1, y1), q(1, 1, y1), q(1, -1, y1), q(-1, -1, y1)], [0, 1, 0]);
    if (bottom) this.quad([q(-1, -1, y0), q(1, -1, y0), q(1, 1, y0), q(-1, 1, y0)], [0, -1, 0]);
  }
  /** 다각형 판(구멍 있음), 위를 보게. pts는 [동,북] */
  flat(outer: number[][], holes: number[][][], y: number, up = 1) {
    const o = outer.map((p) => new THREE.Vector2(p[0], p[1])),
      H = holes.map((h) => h.map((p) => new THREE.Vector2(p[0], p[1])));
    if (THREE.ShapeUtils.isClockWise(o)) o.reverse();
    H.forEach((h) => {
      if (!THREE.ShapeUtils.isClockWise(h)) h.reverse();
    });
    const f = THREE.ShapeUtils.triangulateShape(o, H),
      all = [...o, ...H.flat()],
      b0 = this.p.length / 3;
    all.forEach((q) => this.v(q.x, y, -q.y, 0, up, 0));
    f.forEach((t) => (up > 0 ? this.tri(b0 + t[0], b0 + t[1], b0 + t[2]) : this.tri(b0 + t[0], b0 + t[2], b0 + t[1])));
  }
  get empty() {
    return !this.ix.length;
  }
  build(col = false) {
    const g = new THREE.BufferGeometry(),
      F = (a: number[], k: number) => new THREE.BufferAttribute(new Float32Array(a), k);
    g.setAttribute("position", F(this.p, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(this.n.map((v) => Math.round(v * 127))), 3, true));
    g.setAttribute("aA", F(this.a, 4));
    g.setAttribute("aB", F(this.b, 4));
    if (col) g.setAttribute("color", F(this.c, 3));
    g.setIndex(new THREE.BufferAttribute(this.p.length / 3 > 65535 ? new Uint32Array(this.ix) : new Uint16Array(this.ix), 1));
    return g;
  }
}
export const VD = "attribute vec4 aA,aB;varying vec4 vA;flat varying vec4 vB;",
  VD_F = "varying vec4 vA;flat varying vec4 vB;",
  VV = "vA=aA;vB=aB;";
export const sarea = (r: number[][]) => {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i],
      q = r[(i + 1) % r.length];
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
};
export { THREE };
export { dec } from "@/lib/sceneGeo";
