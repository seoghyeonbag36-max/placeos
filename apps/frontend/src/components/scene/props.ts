/** 가로수, 자동차, 사람, 전봇대, 가로등 — 모두 표현용. 자리는 길과 외곽선에서 정한다 */
import { THREE, mat, rng, U, Geo, VD, VD_F, VV } from "./core";
import { pointInRing } from "@/lib/twinGeometry";
import { CARS, PAINT, carFar } from "./cars";
type V = [number, number, number];
const PSURF = /* glsl */ `float k=vB.y;
 if(k<.5){alb=vA.xyz;ro=vA.w;}
 else if(k<1.5){float v=vB.x;vec3 g=mix(uLeafA,uLeafB,v);alb=g*(.72+.5*vA.x);ro=.8;spec=.03;vec3 L=uSun;float bk=pow(max(dot(-wV,L)*.5+.5,0.),3.)*max(0.,-dot(wN,L)*.6+.4);thin=1.;em=g*vec3(1.1,1.25,.5)*uSunC*bk*.10*clamp(volS(vWP).x*.16,0.,1.);aoS=.62+.55*vA.y;}
 else if(k<2.5){alb=mix(vec3(.25,.20,.16),vec3(.36,.31,.26),vn(vWP.xy*vec2(9.,2.)+vWP.z*7.));ro=.95;}
 else if(k<3.5){vec3 tc=vec3(.8);\n#ifdef USE_COLOR\ntc=vColor;\n#endif\nalb=tc;ro=vA.w;spec=.06;}
 else if(k<4.5){alb=vec3(.02,.024,.028);ro=.08;spec=.08;}
 else if(k<5.5){alb=vA.xyz;ro=.3;em=vA.xyz*uNight*4.;}
 alb=mix(k>.5&&k<1.5?mix(uClay*.92,vec3(.42,.56,.34),.55):uClay*.97,alb,uReal);ro=mix(.95,ro,uReal);em*=uReal;`;
export const LEAF = { uLeafA: { value: new THREE.Color(0.1, 0.19, 0.045) }, uLeafB: { value: new THREE.Color(0.19, 0.29, 0.07) } };
const pmat = () => {
  const m = mat({
    lib: "uniform vec3 uLeafA,uLeafB;",
    vdecl: VD,
    fdecl: VD_F,
    vert: VV,
    surf: PSURF,
    uniforms: LEAF,
    params: { side: THREE.DoubleSide },
  });
  return m;
};
const nz = (a: V): V => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  cr = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const tube = (g: Geo, a: V, b: V, r0: number, r1: number, m = 6) => {
  const d = nz([b[0] - a[0], b[1] - a[1], b[2] - a[2]]),
    u = nz(cr(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
    w = cr(d, u),
    k0 = g.p.length / 3;
  for (let i = 0; i <= m; i++) {
    const p = (i / m) * Math.PI * 2,
      n: V = [u[0] * Math.cos(p) + w[0] * Math.sin(p), u[1] * Math.cos(p) + w[1] * Math.sin(p), u[2] * Math.cos(p) + w[2] * Math.sin(p)];
    g.v(a[0] + n[0] * r0, a[1] + n[1] * r0, a[2] + n[2] * r0, ...n);
    g.v(b[0] + n[0] * r1, b[1] + n[1] * r1, b[2] + n[2] * r1, ...n);
    if (i) {
      const k = k0 + i * 2;
      g.tri(k - 2, k, k + 1);
      g.tri(k - 2, k + 1, k - 1);
    }
  }
};
/** 잎을 하나하나 단 나무. 높이 약 8 m */
function tree(seed: number, leaves: number) {
  const R = rng(seed),
    wood = new Geo(),
    lf = new Geo(),
    tips: V[] = [];
  wood.B = [0, 2, 0, 0];
  wood.A = [0, 0, 0, 0];
  const grow = (p: V, d: V, len: number, r: number, lv: number) => {
    const q: V = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len];
    tube(wood, p, q, r, r * 0.68, lv < 2 ? 7 : 4);
    if (lv > 0) {
      tips.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]);
    }
    if (lv >= 4) {
      tips.push(q, q);
      return;
    }
    const n = lv === 0 ? 5 : lv === 1 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + R() * 1.3 + lv,
        t = 0.42 + R() * 0.42 + (lv === 0 ? -0.05 : 0.08),
        u = nz(cr(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
        w = cr(d, u);
      const e = nz([
        d[0] * Math.cos(t) + (u[0] * Math.cos(a) + w[0] * Math.sin(a)) * Math.sin(t),
        d[1] * Math.cos(t) + (u[1] * Math.cos(a) + w[1] * Math.sin(a)) * Math.sin(t) + 0.1,
        d[2] * Math.cos(t) + (u[2] * Math.cos(a) + w[2] * Math.sin(a)) * Math.sin(t),
      ]);
      grow(q, e, len * (0.62 + R() * 0.16) * (lv === 0 ? 0.72 : 1), r * 0.6, lv + 1);
    }
  };
  grow([0, -0.1, 0], nz([(R() - 0.5) * 0.06, 1, (R() - 0.5) * 0.06]), 2.7, 0.13, 0);
  const c: V = [0, 5.2, 0];
  for (let i = 0; i < leaves; i++) {
    const t = tips[Math.floor(R() * tips.length)],
      s = 0.42,
      p: V = [t[0] + (R() + R() - 1) * s * 1.5, t[1] + (R() + R() - 1) * s * 1.3, t[2] + (R() + R() - 1) * s * 1.5],
      rn = nz([p[0] - c[0], (p[1] - c[1]) * 0.9, p[2] - c[2]]),
      a: V = nz([R() - 0.5, R() - 0.65, R() - 0.5]),
      b = nz(cr(a, nz([R() - 0.5, R() + 0.2, R() - 0.5]))),
      L = 0.09 + R() * 0.09,
      w = L * 0.62,
      nn = nz([rn[0] * 1.2 + (R() - 0.5) * 0.9, rn[1] * 1.1 + 0.25 + (R() - 0.5) * 0.9, rn[2] * 1.2 + (R() - 0.5) * 0.9]),
      dep = Math.min(1, Math.hypot(p[0], p[1] - c[1], p[2]) / 2.9);
    lf.A = [R(), dep, 0, 0];
    lf.B = [R(), 1, 0, 0];
    const q = (x: number, y: number) => [p[0] + a[0] * x * L + b[0] * y * w, p[1] + a[1] * x * L + b[1] * y * w, p[2] + a[2] * x * L + b[2] * y * w];
    const k = lf.p.length / 3;
    for (const [x, y] of [
      [-1, 0],
      [0.1, 0.8],
      [1, 0],
      [0.1, -0.8],
    ]) {
      const z = q(x, y);
      lf.v(z[0], z[1], z[2], nn[0], nn[1], nn[2]);
    }
    lf.tri(k, k + 1, k + 2);
    lf.tri(k, k + 2, k + 3);
  }
  return { wood: wood.build(), leaf: lf.build() };
}
/** 멀리서 보는 나무: 울퉁불퉁한 공 몇 개 */
function blob(seed: number) {
  const g = new Geo(),
    R = rng(seed);
  g.B = [0, 2, 0, 0];
  tube(g, [0, 0, 0], [0, 2.6, 0], 0.16, 0.12, 5);
  for (let i = 0; i < 2; i++) {
    const c: V = i ? [Math.cos(i * 2.1) * 1.15, 4.1 + R() * 1.6, Math.sin(i * 2.1) * 1.15] : [0, 5.1, 0],
      s = i ? 1.5 + R() * 0.4 : 2.1,
      I = new THREE.IcosahedronGeometry(1, 1),
      p = I.getAttribute("position");
    g.B = [R(), 1, 0, 0];
    for (let q = 0; q < p.count; q += 3) {
      const k = g.p.length / 3;
      const vs: V[] = [];
      for (let j = 0; j < 3; j++) {
        const x = p.getX(q + j),
          y = p.getY(q + j),
          z = p.getZ(q + j),
          n = 0.86 + 0.24 * Math.sin(x * 5.1 + seed) * Math.sin(y * 4.7 + i) * Math.sin(z * 5.7 + 2) + 0.1 * Math.sin(x * 13 + y * 11 + z * 17);
        vs.push([c[0] + x * s * n, c[1] + y * s * 0.88 * n, c[2] + z * s * n]);
        g.A = [0.5 + 0.5 * y, 0.45 + 0.55 * Math.max(0, y * 0.6 + 0.4), 0, 0];
        g.v(...vs[j], x, y, z);
      }
      g.tri(k, k + 1, k + 2);
    }
  }
  return g.build();
}
/** 걷는 사람 모형 */
function person(seed: number) {
  const g = new Geo(),
    R = rng(seed),
    top = [
      [0.16, 0.18, 0.21],
      [0.62, 0.6, 0.56],
      [0.36, 0.2, 0.17],
      [0.2, 0.27, 0.33],
      [0.5, 0.44, 0.34],
      [0.78, 0.77, 0.74],
    ][Math.floor(R() * 6)],
    bot = [
      [0.1, 0.11, 0.14],
      [0.2, 0.22, 0.28],
      [0.42, 0.38, 0.32],
      [0.13, 0.13, 0.13],
    ][Math.floor(R() * 4)],
    sk = [0.62, 0.45, 0.36],
    h = 0.97 + R() * 0.07,
    st = 0.16 + R() * 0.16;
  const T = (a: V, b: V, r0: number, r1: number, c: number[], m = 7) => {
    g.A = [c[0], c[1], c[2], 0.9];
    g.B = [0, 0, 0, 0];
    tube(g, [a[0] * h, a[1] * h, a[2] * h], [b[0] * h, b[1] * h, b[2] * h], r0, r1, m);
  };
  T([0.08, 0.08, st], [0.07, 0.48, st * 0.2], 0.055, 0.07, bot);
  T([0.07, 0.48, st * 0.2], [0.07, 0.92, 0], 0.07, 0.1, bot);
  T([-0.08, 0.1, -st], [-0.07, 0.5, -st * 0.1], 0.055, 0.07, bot);
  T([-0.07, 0.5, -st * 0.1], [-0.07, 0.92, 0], 0.07, 0.1, bot);
  T([0.08, 0.05, st + 0.09], [0.08, 0.06, st - 0.09], 0.05, 0.05, [0.08, 0.08, 0.08]);
  T([-0.08, 0.05, -st + 0.09], [-0.08, 0.06, -st - 0.07], 0.05, 0.05, [0.08, 0.08, 0.08]);
  T([0, 0.86, 0], [0, 1.12, 0], 0.165, 0.155, top, 9);
  T([0, 1.12, 0], [0, 1.4, 0.01], 0.155, 0.185, top, 9);
  T([0, 1.4, 0.01], [0, 1.47, 0.01], 0.185, 0.07, top, 9);
  T([0.2, 1.38, 0], [0.25, 1.1, -st * 0.5], 0.055, 0.048, top);
  T([0.25, 1.1, -st * 0.5], [0.24, 0.86, -st * 0.2], 0.045, 0.035, top);
  T([-0.2, 1.38, 0], [-0.25, 1.1, st * 0.5], 0.055, 0.048, top);
  T([-0.25, 1.1, st * 0.5], [-0.24, 0.86, st * 0.7], 0.045, 0.035, top);
  T([0, 1.45, 0.01], [0, 1.55, 0.02], 0.05, 0.05, sk);
  T([0, 1.52, 0.02], [0, 1.6, 0.025], 0.06, 0.095, sk, 9);
  T([0, 1.6, 0.025], [0, 1.68, 0.02], 0.095, 0.1, [0.08, 0.06, 0.05], 9);
  T([0, 1.68, 0.02], [0, 1.76, 0.01], 0.1, 0.03, [0.08, 0.06, 0.05], 9);
  if (R() < 0.5) {
    g.A = [
      ...[
        [0.12, 0.12, 0.13],
        [0.45, 0.32, 0.2],
        [0.6, 0.58, 0.52],
      ][Math.floor(R() * 3)],
      0.8,
    ];
    g.box(-0.3 * h, 0, 0.1, 0.26, 0.72 * h, 1.0 * h);
  }
  return g.build();
}
const inst = (geo: THREE.BufferGeometry, m: any, at: number[][], col?: (i: number) => number[]) => {
  const q = new THREE.InstancedMesh(geo, m, at.length),
    M = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    Y = new THREE.Vector3(0, 1, 0),
    S = new THREE.Vector3(),
    P = new THREE.Vector3();
  at.forEach(([x, y, z, r, s, sy], i) => {
    q.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromAxisAngle(Y, r), S.set(s, sy ?? s, s)));
    if (col) {
      const c = col(i);
      q.setColorAt(i, new THREE.Color(c[0], c[1], c[2]));
    }
  });
  q.castShadow = q.receiveShadow = true;
  q.computeBoundingSphere();
  return q;
};
/** 화면 밖 것은 건너뛰도록 150 m 칸마다 묶는다 */
const cells = (geo: any, m: any, at: number[][], col?: (a: number[]) => number[]) => {
  const by = new Map<string, number[][]>(),
    g = new THREE.Group();
  at.forEach((a) => {
    const k = Math.floor(a[0] / 150) + "," + Math.floor(a[2] / 150);
    (by.get(k) || by.set(k, []).get(k)!).push(a);
  });
  by.forEach((v) => g.add(inst(geo, m, v, col ? (i) => col(v[i]) : undefined)));
  return g;
};
const wipe = (g: any) => g.children.forEach((c: any) => c.dispose?.());
export interface Props {
  probe(): any;
  count: any;
  wires(v: boolean): void;
  near: any;
  far: any;
  leaf: any[];
  all: any;
  season(v: "leaf" | "bare"): void;
  focus(x: number, y: number, r: number, clr?: number[]): void;
  dispose(): void;
}
/** 저녁에 바닥으로 번지는 불빛: 가로등 둥근 빛과 가게 앞 빛 */
export const glowMat = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms: U,
    vertexShader:
      "attribute vec4 g;attribute vec2 q;varying vec4 vg;varying vec2 vq;void main(){vg=g;vq=q;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:
      "varying vec4 vg;varying vec2 vq;uniform float uNight,uReal;void main(){float a;if(vg.w<.5)a=pow(max(0.,1.-length(vq)),1.9);else if(vg.w<1.5)a=smoothstep(1.,.72,abs(vq.x))*pow(max(0.,1.-vq.y),2.3)*smoothstep(-.02,.06,vq.y);else{float s=abs(vq.x),k=(s-.22)/(.1+.42*vq.y);a=exp(-k*k)*(1.-smoothstep(.7,1.,s))*smoothstep(0.,.2,vq.y)*pow(max(0.,1.-vq.y),1.7);}gl_FragColor=vec4(vg.rgb*a*uNight*uReal,0.);}",
  });
export class Glow {
  p: number[] = [];
  g: number[] = [];
  q: number[] = [];
  ix: number[] = [];
  quad(P: number[][], Q: number[][], c: number[]) {
    const k = this.p.length / 3;
    P.forEach((v, i) => {
      this.p.push(v[0], v[1], v[2]);
      this.q.push(Q[i][0], Q[i][1]);
      this.g.push(...c);
    });
    this.ix.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  disc(x: number, z: number, r: number, c: number[]) {
    this.quad(
      [
        [x - r, 0.05, z - r],
        [x + r, 0.05, z - r],
        [x + r, 0.05, z + r],
        [x - r, 0.05, z + r],
      ],
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ],
      [...c, 0],
    );
  }
  /** 가게 앞: 벽선 a→b에서 바깥으로 d m */
  front(a: number[], b: number[], n: number[], d: number, c: number[], w = 0.9, kind = 1) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
      A = [a[0] - t[0] * w, a[1] - t[1] * w],
      B = [b[0] + t[0] * w, b[1] + t[1] * w];
    this.quad(
      [
        [A[0], 0.06, -A[1]],
        [B[0], 0.06, -B[1]],
        [B[0] + n[0] * d, 0.06, -(B[1] + n[1] * d)],
        [A[0] + n[0] * d, 0.06, -(A[1] + n[1] * d)],
      ],
      [
        [-1, 0],
        [1, 0],
        [1, 1],
        [-1, 1],
      ],
      [...c, kind],
    );
  }
  mesh(m: any) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("g", new THREE.Float32BufferAttribute(this.g, 4));
    g.setAttribute("q", new THREE.Float32BufferAttribute(this.q, 2));
    g.setIndex(this.ix);
    const x = new THREE.Mesh(g, m);
    x.renderOrder = 6;
    x.frustumCulled = false;
    return x;
  }
}
export function buildProps(city: any, seed = 1): Props {
  const gm = glowMat();
  const m = pmat(),
    R = rng(seed * 977 + 3),
    all = new THREE.Group(),
    near = new THREE.Group(),
    far = new THREE.Group();
  all.add(near, far);
  const trees: number[][] = [];
  const x0 = city.box[0],
    y0 = city.box[1],
    x1 = city.box[2],
    y1 = city.box[3],
    inG = (x: number, y: number, k = 2) => x > x0 + k && x < x1 - k && y > y0 + k && y < y1 - k;
  const lane = (r: any) => r.w / 2 - r.sw;
  const onRoad = (x: number, y: number, me: any, pad: number) =>
    city.roads.some((r: any) => {
      if (r === me) return false;
      const h = lane(r) + pad;
      for (let i = 0; i + 1 < r.p.length; i++) {
        const a = r.p[i],
          b = r.p[i + 1];
        if (Math.min(a[0], b[0]) - h > x || Math.max(a[0], b[0]) + h < x || Math.min(a[1], b[1]) - h > y || Math.max(a[1], b[1]) + h < y) continue;
        const dx = b[0] - a[0],
          dy = b[1] - a[1],
          t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < h) return true;
      }
      return false;
    });
  const walk = (r: any, step: number, f: (x: number, y: number, dx: number, dy: number, s: number) => void, s0 = step * 0.6) => {
    let s = 0,
      nx = s0;
    for (let i = 0; i + 1 < r.p.length; i++) {
      const a = r.p[i],
        b = r.p[i + 1],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-3) continue;
      while (nx <= s + L) {
        const t = (nx - s) / L;
        f(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / L, (b[1] - a[1]) / L, nx);
        nx += step;
      }
      s += L;
    }
  };
  // 큰길 가로수
  city.roads.forEach((r: any) => {
    if (r.sw < 2 || r.c > 3) return;
    for (const sg of [1, -1])
      walk(r, 8.5, (x, y, dx, dy) => {
        const o = lane(r) + 1.05,
          px = x - dy * sg * o,
          py = y + dx * sg * o;
        if (!inG(px, py) || city.blocked(px, py, 1.3) || onRoad(px, py, r, 0.8) || R() < 0.12) return;
        trees.push([px, 0, -py, R() * 6.28, 0.72 + R() * 0.22]);
      });
  });
  // 숲과 공원
  const fill = (rings: number[][][], every: number, max: number, s0: number) =>
    rings.forEach((q) => {
      const xs = q.map((p) => p[0]),
        ys = q.map((p) => p[1]),
        a = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        n = Math.min(max, Math.round(((a[2] - a[0]) * (a[3] - a[1])) / every));
      for (let i = 0; i < n; i++) {
        const x = a[0] + (a[2] - a[0]) * R(),
          y = a[1] + (a[3] - a[1]) * R();
        if (pointInRing(q as any, [x, y] as any) && inG(x, y, 3) && !city.blocked(x, y, 2.4) && !onRoad(x, y, null, 1))
          trees.push([x, -0.1, -y, R() * 6.28, s0 + R() * 0.55]);
      }
    });
  fill(city.green.wood, 62, 1500, 0.85);
  fill(city.green.park, 210, 300, 0.65);
  if (trees.length > 2300) trees.length = 2300;
  (city.g.tree || []).forEach((t: number[]) => trees.push([t[0] / 10, 0, -t[1] / 10, R() * 6, 0.8]));
  // 집 사이 빈터의 작은 나무
  for (let i = 0; i < 500; i++) {
    const x = x0 + (x1 - x0) * R(),
      y = y0 + (y1 - y0) * R();
    if (!inG(x, y, 4) || city.blocked(x, y, 1.6) || onRoad(x, y, null, 1.6)) continue;
    trees.push([x, 0, -y, R() * 6, 0.32 + R() * 0.3]);
  }
  const bl = blob(5),
    T3 = [tree(11, 4600), tree(29, 4600)];
  let wires: any = null;
  let ft: any = null,
    nt: any[] = [],
    leafOn = true;
  const leaf: any[] = [];
  // 자동차
  const cars: number[][][] = [[], [], [], []],
    CW = [0, 0, 0, 1, 1, 2, 2, 3, 4, 4, 4, 5, 5, 6, 6, 7, 8],
    TW = [9, 9, 9, 0, 0, 5];
  /** 큰길에는 승용차와 SUV, 택시가, 골목에는 1톤 트럭이 더 섞인다 */
  const PB = (city.g.P as any[]).map((p: any) => {
      const q = p.map((r: number[]) => {
          let x = 0,
            y = 0;
          const o: number[][] = [];
          for (let i = 0; i < r.length; i += 2) {
            x += r[i];
            y += r[i + 1];
            o.push([x / 10, y / 10]);
          }
          return o;
        }),
        xs = q[0].map((v: number[]) => v[0]),
        ys = q[0].map((v: number[]) => v[1]);
      return { q, b: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    }),
    low = (x: number, y: number) =>
      !PB.some(
        ({ q, b }) =>
          x > b[0] &&
          x < b[2] &&
          y > b[1] &&
          y < b[3] &&
          pointInRing(q[0] as any, [x, y] as any) &&
          !q.slice(1).some((h: any) => pointInRing(h, [x, y] as any)),
      );
  const kind = (alley: boolean) => {
      const q = R(),
        k = q < 0.37 ? 0 : q < 0.76 ? 1 : q < (alley ? 1 : 0.92) ? 2 : 3;
      return [k, k === 3 ? 10 : k === 2 ? TW[Math.floor(R() * TW.length)] : CW[Math.floor(R() * CW.length)]];
    },
    park = (alley: boolean, a: number[]) => {
      const [k, c] = kind(alley),
        e = [Math.cos(a[3]) * 1.7, -Math.sin(a[3]) * 1.7],
        f = [1, -1].map((s) => low(a[0] + e[0] * s, -a[2] + e[1] * s));
      if (f[0] !== f[1]) return;
      a[1] = f[0] ? -0.14 : 0.025;
      cars[k].push([...a, 1, 1, c]);
    };
  city.roads.forEach((r: any) => {
    const cw = lane(r);
    if (r.c > 5 || cw < 2.2) return;
    const big = cw > 5;
    for (const sg of [1, -1]) {
      if (r.ow && sg < 0) continue;
      const one = r.ow && cw > 2.8,
        nl = one ? Math.max(1, Math.round((cw * 2) / 3.3)) : Math.max(1, Math.floor(cw / 3.2));
      for (let k = 0; k < (big || one ? nl : 1); k++)
        walk(
          r,
          big ? 13 : 21,
          (x, y, dx, dy) => {
            const j = (R() - 0.5) * 5,
              o = one ? -cw + ((k + 0.5) * 2 * cw) / nl : big ? ((k + 0.5) * cw) / nl : r.ow ? 0.4 : cw - 1.15;
            if (R() < (big ? 0.62 : 0.55)) return;
            const px = x + dx * j - dy * -sg * o,
              py = y + dy * j + dx * -sg * o;
            if (!inG(px, py, 4) || onRoad(px, py, r, 1.5) || city.blocked(px, py, 1.1)) return;
            park(false, [px, -0.14, -py, Math.atan2(dy * sg, dx * sg)]);
          },
          5 + R() * 9,
        );
    }
  });
  // 골목 주차
  city.roads.forEach((r: any) => {
    if (r.c < 4 || r.c > 5 || lane(r) < 1.6) return;
    walk(
      r,
      17,
      (x, y, dx, dy) => {
        if (R() < 0.6) return;
        const sg = R() < 0.5 ? 1 : -1,
          o = lane(r) + 0.35,
          px = x - dy * sg * o,
          py = y + dx * sg * o;
        if (
          !inG(px, py, 4) ||
          onRoad(px, py, r, 1) ||
          city.blocked(px, py, 0.95) ||
          city.blocked(px + dx * 2.2, py + dy * 2.2, 0.9) ||
          city.blocked(px - dx * 2.2, py - dy * 2.2, 0.9)
        )
          return;
        park(true, [px, 0.02, -py, Math.atan2(dy, dx) + (R() < 0.5 ? Math.PI : 0)]);
      },
      6,
    );
  });
  const cl = carFar(),
    cc = (a: number[]) => PAINT[a[6]];
  let fc: any = null;
  // 가까운 것: 사람, 가로등, 전봇대
  let nr: any[] = [];
  const focus = (cx: number, cy: number, rad: number, clr: number[] = [1e9, 0]) => {
    nr.forEach((o) => {
      near.remove(o);
      if (!o.userData.keep) o.geometry.dispose();
      o.dispose?.();
    });
    nr = [];
    nt = [];
    leaf.length = 0;
    for (const q of [ft, fc])
      if (q) {
        far.remove(q);
        wipe(q);
      }
    const isN = (t: number[]) => rad > 0 && Math.hypot(t[0] - cx, -t[2] - cy) < rad,
      nA = trees
        .filter((t) => isN(t) && Math.hypot(t[0] - clr[0], -t[2] - clr[1]) > 7.5)
        .sort((a, b) => Math.hypot(a[0] - cx, -a[2] - cy) - Math.hypot(b[0] - cx, -b[2] - cy))
        .slice(0, 46),
      st = new Set(nA),
      fA = trees.filter((t) => !st.has(t) && Math.hypot(t[0] - clr[0], -t[2] - clr[1]) > 7.5);
    ft = cells(bl, m, fA);
    ft.visible = leafOn;
    far.add(ft);
    fc = cells(
      cl,
      m,
      cars.flat().filter((t) => !isN(t)),
      cc,
    );
    far.add(fc);
    const put = (o: any, keep = false) => {
      o.userData.keep = keep;
      near.add(o);
      nr.push(o);
      return o;
    };
    T3.forEach((t, k) => {
      const a = nA.filter((_, i) => i % 2 === k);
      if (!a.length) return;
      nt.push(put(inst(t.wood, m, a), true));
      const l = put(inst(t.leaf, m, a), true);
      l.visible = leafOn;
      leaf.push(l);
    });
    if (rad > 0) {
      cars.forEach((a, k) => {
        const q = a.filter(isN);
        if (q.length)
          put(
            inst((CG[k] ||= CARS[k]()), m, q, (i) => cc(q[i])),
            true,
          );
      });
      const g = new Geo(),
        Q = rng(Math.floor(cx * 7 + cy * 13) | 1),
        pp: number[][][] = [[], [], [], [], [], []],
        poles: number[][] = [],
        gw = new Glow();
      city.roads.forEach((r: any) => {
        const cw = lane(r),
          al = r.sw < 0.5;
        walk(
          r,
          al ? 4.6 : 3.1,
          (x, y, dx, dy) => {
            if (Math.hypot(x - cx, y - cy) > rad * 0.8 || (r.c === 5 && Q() < 0.6)) return;
            if (Q() < (al ? 0.42 : 0.3)) return;
            const sg = Q() < 0.5 ? 1 : -1,
              o = al ? Q() * cw * 0.85 : cw + 0.9 + Q() * Math.max(0.4, r.sw - 1),
              px = x - dy * sg * o,
              py = y + dx * sg * o;
            if (city.blocked(px, py, 0.45) || (!al && onRoad(px, py, r, 0.3)) || !inG(px, py)) return;
            pp[Math.floor(Q() * 6)].push([px, al ? 0.02 : 0.03, -py, Math.atan2(dx, -dy) + (Q() < 0.5 ? Math.PI : 0) + (Q() - 0.5) * 0.5, 1]);
          },
          1 + Q() * 3,
        );
        // 전봇대(좁은 길)와 가로등(큰길)
        if (al || r.c >= 4) {
          let last: number[] | null = null;
          walk(
            r,
            27,
            (x, y, dx, dy) => {
              if (Math.hypot(x - cx, y - cy) > rad * 1.1) {
                last = null;
                return;
              }
              const o = cw + 0.3,
                c = [1, -1]
                  .map((s) => [x - dy * s * o, y + dx * s * o])
                  .find((p) => !city.blocked(p[0], p[1], 0.32) && !onRoad(p[0], p[1], r, 0.2) && inG(p[0], p[1]));
              if (!c || poles.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < 16)) return;
              poles.push([...c]);
              const P: V = [c[0], 0, -c[1]];
              g.B = [0, 0, 0, 0];
              g.A = [0.52, 0.51, 0.49, 0.95];
              tube(g, P, [P[0], 9.4, P[2]], 0.17, 0.11, 9);
              g.A = [0.42, 0.42, 0.42, 0.6];
              const t = [-dy, -dx];
              g.box(P[0], P[2], 1.9, 0.09, 8.75, 8.84, t, true);
              g.box(P[0], P[2], 1.3, 0.08, 7.95, 8.03, t, true);
              if (Q() < 0.55) {
                g.A = [0.6, 0.6, 0.59, 0.7];
                for (const s of [-0.42, 0.42])
                  tube(g, [P[0] + t[0] * s, 6.6, P[2] + t[1] * s], [P[0] + t[0] * s, 7.5, P[2] + t[1] * s], 0.24, 0.24, 9);
              }
              g.A = [0.07, 0.07, 0.07, 0.9];
              if (last)
                for (const [oo, yy, sag] of [
                  [-0.85, 8.9, 0.5],
                  [0, 8.95, 0.45],
                  [0.85, 8.9, 0.55],
                  [0.4, 8.05, 0.65],
                  [0.1, 6.3, 0.55],
                ]) {
                  const a: V = [last[0] + last[2] * oo, yy, last[1] + last[3] * oo],
                    b: V = [P[0] + t[0] * oo, yy, P[2] + t[1] * oo];
                  let q = a;
                  for (let i = 1; i <= 7; i++) {
                    const k = i / 7,
                      z: V = [a[0] + (b[0] - a[0]) * k, yy - sag * 4 * k * (1 - k), a[2] + (b[2] - a[2]) * k];
                    tube(g, q, z, yy < 7 ? 0.017 : 0.01, yy < 7 ? 0.017 : 0.01, 3);
                    q = z;
                  }
                }
              last = [P[0], P[2], t[0], t[1]];
            },
            9,
          );
        } else
          for (const s of [1, -1])
            walk(
              r,
              30,
              (x, y, dx, dy) => {
                if (Math.hypot(x - cx, y - cy) > rad * 1.3) return;
                const o = cw + 0.55,
                  px = x - dy * s * o,
                  py = y + dx * s * o;
                if (city.blocked(px, py, 0.4) || onRoad(px, py, r, 0.3) || !inG(px, py) || Math.hypot(px - clr[0], py - clr[1]) < 6) return;
                const P: V = [px, 0, -py],
                  t = [dy * s, dx * s];
                g.B = [0, 0, 0, 0];
                g.A = [0.24, 0.27, 0.27, 0.5];
                tube(g, P, [px, 8.4, -py], 0.1, 0.06, 8);
                tube(g, [px, 8.35, -py], [px + t[0] * 2.1, 8.9, -py + t[1] * 2.1], 0.05, 0.04, 6);
                g.box(px + t[0] * 2.4, -py + t[1] * 2.4, 0.9, 0.26, 8.84, 8.94, t, true);
                g.B = [0, 5, 0, 0];
                g.A = [1, 0.86, 0.62, 1];
                g.box(px + t[0] * 2.4, -py + t[1] * 2.4, 0.7, 0.2, 8.8, 8.835, t, true);
                gw.disc(px + t[0] * 2.4, -py + t[1] * 2.4, 11, [0.62, 0.47, 0.27]);
              },
              15,
            );
      });
      pp.forEach((a, i) => {
        if (a.length) put(inst((PG[i] ||= person(i * 71 + 5)), m, a), true);
      });
      if (!g.empty) {
        const x = new THREE.Mesh(g.build(), m);
        x.castShadow = x.receiveShadow = true;
        put(x);
        wires = x;
      }
      // 불 켜진 가게 앞
      for (let k = 0; k < city.nB; k++) {
        const r = city.rings[k],
          cd = city.codes[k],
          c0 = r[0];
        if (Math.hypot(c0[0] - cx, c0[1] - cy) > rad * 1.15) continue;
        for (let i = 0; i < r.length; i++) {
          if (cd[i] !== "2") continue;
          const a = r[i],
            b = r[(i + 1) % r.length],
            L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (L < 2 || Math.hypot((a[0] + b[0]) / 2 - clr[0], (a[1] + b[1]) / 2 - clr[1]) < 4) continue;
          gw.front(a, b, [(b[1] - a[1]) / L, -(b[0] - a[0]) / L], 5.5, [0.4, 0.29, 0.16]);
        }
      }
      // 달리는 차의 앞 불빛과 뒤 불빛
      cars
        .flat()
        .filter((a) => a[1] < 0 && isN(a))
        .forEach((a) => {
          const c = Math.cos(a[3]),
            q = Math.sin(a[3]),
            x = a[0],
            y = -a[2],
            P = (f: number, s: number) => [x + c * f - q * s, y + q * f + c * s];
          gw.front(P(2.3, -0.75), P(2.3, 0.75), [c, q], 12, [0.3, 0.295, 0.265], 2.2, 2);
          gw.front(P(-2.35, 0.5), P(-2.35, -0.5), [-c, -q], 2.4, [0.13, 0.012, 0.009], 1.4, 2);
        });
      if (gw.p.length) put(gw.mesh(gm));
    }
  };
  const count = { trees: trees.length, cars: cars.flat().length };
  focus(0, 0, 0);
  const probe = () => {
    const g = new THREE.Group(),
      b = new THREE.BoxGeometry(1, 1, 1);
    g.add(new THREE.Mesh(b, m), new THREE.Mesh(b, gm));
    return g;
  };
  return {
    probe,
    count,
    wires: (v: boolean) => {
      if (wires) wires.visible = v;
    },
    near,
    far,
    all,
    leaf,
    focus,
    season(v) {
      leafOn = v === "leaf";
      leaf.forEach((l) => (l.visible = leafOn));
      if (ft) ft.visible = leafOn;
    },
    dispose() {
      all.traverse((o: any) => {
        o.geometry?.dispose?.();
        o.dispose?.();
      });
      m.dispose();
    },
  };
}
const PG: any[] = [],
  CG: any[] = [];
