/** 요즘 차 모형 — 승용차, SUV, 1톤 트럭, 택시. 표현용이며 실제 차종이 아니다 */
import { THREE, Geo } from "./core";
type P2 = [number, number];
type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cr = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  nz = (a: V): V => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
const mix = (a: number, b: number, t: number) => a + (b - a) * t,
  ss = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
/** 꺾은선 값 */
const pl = (k: P2[], x: number) => {
  if (x <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (x <= k[i][0]) return mix(k[i - 1][1], k[i][1], (x - k[i - 1][0]) / (k[i][0] - k[i - 1][0]));
  return k[k.length - 1][1];
};
/** 부드러운 꺾은선 값(단조) */
const sp = (k: P2[], x: number) => {
  let i = 1;
  if (x <= k[0][0]) return k[0][1];
  while (i < k.length - 1 && x > k[i][0]) i++;
  if (x >= k[k.length - 1][0]) return k[k.length - 1][1];
  const h = k[i][0] - k[i - 1][0],
    d = (k[i][1] - k[i - 1][1]) / h,
    d0 = i > 1 ? (k[i - 1][1] - k[i - 2][1]) / (k[i - 1][0] - k[i - 2][0]) : d,
    d1 = i + 1 < k.length ? (k[i + 1][1] - k[i][1]) / (k[i + 1][0] - k[i][0]) : d,
    m = (a: number, b: number) => (a * b <= 0 ? 0 : (2 * a * b) / (a + b)),
    m0 = m(d0, d),
    m1 = m(d, d1),
    t = (x - k[i - 1][0]) / h;
  return (
    (2 * t ** 3 - 3 * t * t + 1) * k[i - 1][1] + (t ** 3 - 2 * t * t + t) * h * m0 + (-2 * t ** 3 + 3 * t * t) * k[i][1] + (t ** 3 - t * t) * h * m1
  );
};
/** 단면들을 이어 매끈한 겉면을 만든다. ring[i][j] = [높이, 반폭]. 안쪽에서 보이지 않게 바깥을 향한다 */
function loft(g: Geo, xs: number[], ring: P2[][], paint: (i: number, j: number) => boolean) {
  const n = xs.length,
    m = ring[0].length,
    P = (i: number, j: number): V => [xs[i], ring[i][j][0], ring[i][j][1]];
  const N: V[][] = xs.map(() => ring[0].map(() => [0, 0, 0] as V));
  for (let i = 0; i + 1 < n; i++)
    for (let j = 0; j + 1 < m; j++) {
      const a = P(i, j),
        b = P(i + 1, j),
        c = P(i + 1, j + 1),
        d = P(i, j + 1),
        f = cr(sub(c, a), sub(d, b));
      for (const [p, q] of [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j + 1],
      ])
        for (let k = 0; k < 3; k++) N[p][q][k] += f[k];
    }
  for (let i = 0; i < n; i++) {
    N[i][m - 1][2] = 0;
    for (let j = 0; j < m; j++) N[i][j] = nz(N[i][j]);
  }
  // 앞이 +x, 단면은 아래에서 위로: 겉을 향하는 방향을 맞춘다
  for (let i = 0; i + 1 < n; i++)
    for (let j = 0; j + 1 < m; j++) {
      if (!paint(i, j)) continue;
      for (const s of [1, -1]) {
        const q: [V, V][] = [
            [P(i, j), N[i][j]],
            [P(i + 1, j), N[i + 1][j]],
            [P(i + 1, j + 1), N[i + 1][j + 1]],
            [P(i, j + 1), N[i][j + 1]],
          ],
          f = cr(sub(q[1][0], q[0][0]), sub(q[2][0], q[0][0])),
          g2 = cr(sub(q[2][0], q[0][0]), sub(q[3][0], q[0][0])),
          f1: V = [f[0] + g2[0], f[1] + g2[1], f[2] + g2[2]],
          cx: V = [q[0][0][0] * 0.2, 0.55, 0],
          out = (q[0][0][0] - cx[0]) * f1[0] * 0.4 + (q[0][0][1] + q[2][0][1] - 2 * cx[1]) * f1[1] + (q[0][0][2] + q[2][0][2]) * f1[2] > 0 ? 1 : -1,
          k = q.map(([p, w]) => g.v(p[0], p[1], p[2] * s, w[0] * out, w[1] * out, w[2] * s * out));
        if (out * s > 0) {
          g.tri(k[0], k[1], k[2]);
          g.tri(k[0], k[2], k[3]);
        } else {
          g.tri(k[0], k[2], k[1]);
          g.tri(k[0], k[3], k[2]);
        }
      }
    }
}
const rgb = (g: Geo, r: number, gg: number, b: number, ro: number, lamp = false) => {
  g.B = [0, lamp ? 5 : 0, 0, 0];
  g.A = [r, gg, b, ro];
};
const body = (g: Geo, ro = 0.16) => {
    g.B = [0, 3, 0, 0];
    g.A = [0, 0, 0, ro];
  },
  glass = (g: Geo) => {
    g.B = [0, 4, 0, 0];
    g.A = [0, 0, 0, 0];
  };
/** 옆면 따라 붙는 얇은 네모(앞뒤 x, 아래위 y, 반폭 z는 함수) */
const patch = (g: Geo, x0: number, x1: number, y0: number, y1: number, z: (x: number, y: number) => number, e = 0.004, both = true) => {
  for (const s of both ? [1, -1] : [1]) {
    const q = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ].map(([x, y]) => [x, y, (z(x, y) + e) * s] as V);
    const n: V = nz([0, 0.08, s]),
      k = q.map((p) => g.v(p[0], p[1], p[2], ...n));
    if (x1 > x0 === s > 0) {
      g.tri(k[0], k[1], k[2]);
      g.tri(k[0], k[2], k[3]);
    } else {
      g.tri(k[0], k[2], k[1]);
      g.tri(k[0], k[3], k[2]);
    }
  }
};
/** 바퀴: 타이어, 림, 다섯 갈래 살 */
function wheel(g: Geo, cx: number, r: number, zi: number, zo: number, m = 22) {
  for (const s of [1, -1])
    for (let i = 0; i < m; i++) {
      const p = (i / m) * Math.PI * 2,
        q = ((i + 1) / m) * Math.PI * 2,
        P = (t: number, rr: number, z: number): V => [cx + Math.cos(t) * rr, r + Math.sin(t) * rr, z * s],
        Q = (a: V[], n: V) => {
          const k = a.map((v) => g.v(v[0], v[1], v[2], ...n)),
            f = cr(sub(a[1], a[0]), sub(a[2], a[0]));
          if (f[0] * n[0] + f[1] * n[1] + f[2] * n[2] > 0) {
            g.tri(k[0], k[1], k[2]);
            g.tri(k[0], k[2], k[3]);
          } else {
            g.tri(k[0], k[2], k[1]);
            g.tri(k[0], k[3], k[2]);
          }
        },
        c: V = [Math.cos((p + q) / 2), Math.sin((p + q) / 2), 0];
      rgb(g, 0.028, 0.028, 0.03, 0.92);
      Q([P(p, r, zi), P(q, r, zi), P(q, r, zo - 0.02), P(p, r, zo - 0.02)], c);
      Q([P(p, r, zo - 0.02), P(q, r, zo - 0.02), P(q, r * 0.93, zo), P(p, r * 0.93, zo)], nz([c[0], c[1], s]));
      Q([P(p, r * 0.93, zo), P(q, r * 0.93, zo), P(q, r * 0.68, zo - 0.004), P(p, r * 0.68, zo - 0.004)], [0, 0, s]);
      rgb(g, 0.55, 0.56, 0.58, 0.28);
      Q([P(p, r * 0.68, zo - 0.006), P(q, r * 0.68, zo - 0.006), P(q, r * 0.62, zo - 0.012), P(p, r * 0.62, zo - 0.012)], [0, 0, s]);
      rgb(g, 0.025, 0.025, 0.028, 0.8);
      Q([P(p, r * 0.62, zo - 0.05), P(q, r * 0.62, zo - 0.05), P(q, 0, zo - 0.05), P(p, 0, zo - 0.05)], [0, 0, s]);
    }
  for (const s of [1, -1])
    for (let i = 0; i < 5; i++) {
      const t = (i / 5) * Math.PI * 2 + 0.3,
        d = [Math.cos(t), Math.sin(t)],
        n = [-d[1], d[0]],
        q = [
          [0.05, -0.05],
          [r * 0.64, -0.028],
          [r * 0.64, 0.028],
          [0.05, 0.05],
        ].map(([u, w]) => [cx + d[0] * u + n[0] * w, r + d[1] * u + n[1] * w, (zo - 0.016) * s] as V);
      rgb(g, 0.58, 0.59, 0.61, 0.28);
      const k = q.map((v) => g.v(v[0], v[1], v[2], 0, 0, s));
      if (s > 0) {
        g.tri(k[0], k[1], k[2]);
        g.tri(k[0], k[2], k[3]);
      } else {
        g.tri(k[0], k[2], k[1]);
        g.tri(k[0], k[3], k[2]);
      }
    }
}
interface Spec {
  L: number;
  W: number;
  H: number;
  f: number;
  r: number;
  R: number;
  lo: number;
  top: P2[];
  plan: P2[];
  roof: P2[];
  belt: P2[];
  in: number;
  ws: number;
  rg: number;
  b: number[];
}
const SPEC: Spec[] = [
  // 승용차
  {
    L: 4.9,
    W: 0.93,
    H: 1.45,
    f: 0.94,
    r: 1.12,
    R: 0.335,
    lo: 0.2,
    top: [
      [0, 0.56],
      [0.012, 0.66],
      [0.04, 0.735],
      [0.1, 0.82],
      [0.2, 0.895],
      [0.27, 0.94],
      [0.5, 0.965],
      [0.8, 1.0],
      [0.9, 1.03],
      [0.965, 1.035],
      [0.988, 0.98],
      [1, 0.82],
    ],
    plan: [
      [0, 0.66],
      [0.01, 0.75],
      [0.035, 0.86],
      [0.08, 0.94],
      [0.16, 0.985],
      [0.3, 1],
      [0.75, 1],
      [0.9, 0.965],
      [0.97, 0.89],
      [0.992, 0.8],
      [1, 0.74],
    ],
    roof: [
      [0.24, 0],
      [0.3, 0.2],
      [0.36, 0.37],
      [0.42, 0.465],
      [0.48, 0.5],
      [0.56, 0.51],
      [0.64, 0.49],
      [0.72, 0.42],
      [0.8, 0.3],
      [0.87, 0.16],
      [0.925, 0],
    ],
    belt: [
      [0.2, 0.9],
      [0.5, 0.93],
      [0.9, 0.95],
    ],
    in: 0.29,
    ws: 0.415,
    rg: 0.69,
    b: [0.525, 0.715],
  },
  // SUV
  {
    L: 4.66,
    W: 0.935,
    H: 1.67,
    f: 0.92,
    r: 0.98,
    R: 0.355,
    lo: 0.25,
    top: [
      [0, 0.62],
      [0.012, 0.78],
      [0.035, 0.87],
      [0.1, 0.955],
      [0.2, 1.0],
      [0.26, 1.03],
      [0.5, 1.045],
      [0.85, 1.09],
      [0.95, 1.1],
      [0.985, 1.05],
      [1, 0.8],
    ],
    plan: [
      [0, 0.72],
      [0.01, 0.8],
      [0.03, 0.885],
      [0.08, 0.955],
      [0.16, 0.99],
      [0.3, 1],
      [0.8, 1],
      [0.93, 0.97],
      [0.98, 0.9],
      [1, 0.8],
    ],
    roof: [
      [0.22, 0],
      [0.28, 0.22],
      [0.34, 0.42],
      [0.4, 0.545],
      [0.47, 0.6],
      [0.58, 0.62],
      [0.7, 0.612],
      [0.82, 0.575],
      [0.89, 0.52],
      [0.94, 0.36],
      [0.978, 0],
    ],
    belt: [
      [0.2, 0.98],
      [0.5, 1.0],
      [0.9, 1.05],
    ],
    in: 0.25,
    ws: 0.4,
    rg: 0.87,
    b: [0.5, 0.73],
  },
];
function sedan(k: number, lamp: boolean) {
  const S = SPEC[k],
    g = new Geo(),
    { L, W, H, f, r: rr, R, lo } = S,
    X = (s: number) => (0.5 - s) * L,
    cf = L / 2 - f,
    cb = -L / 2 + rr,
    A = R + 0.055,
    n = 64;
  // 몸통
  const st = [...Array(n + 1)]
    .map((_, i) => {
      const t = i / n;
      return t < 0.15 ? t * t * 2.2 + t * 0.3 : t > 0.87 ? 1 - ((1 - t) ** 2 * 3.6 + (1 - t) * 0.22) : mix(0.0945, 0.9105, (t - 0.15) / 0.72);
    })
    .sort((a, b) => a - b);
  st[0] = 0;
  st[n] = 1;
  // 바퀴 자리 가장자리를 단면에 넣는다
  const xs = [
      ...new Set(
        [...st.map(X), cf + A, cf - A, cf, cb + A, cb - A, cb, ...[-0.86, -0.5, 0.5, 0.86].flatMap((q) => [cf + A * q, cb + A * q])].map(
          (x) => +x.toFixed(3),
        ),
      ),
    ].sort((a, b) => b - a),
    sOf = (x: number) => 0.5 - x / L;
  const arch = (x: number) => {
    let y = 0;
    for (const c of [cf, cb]) {
      const d = Math.abs(x - c);
      if (d < A) y = Math.max(y, R + Math.sqrt(A * A - d * d));
    }
    return y;
  };
  const wOf = (s: number) => W * sp(S.plan, s),
    topOf = (s: number) => sp(S.top, s),
    beltW = 0.885;
  const zAt = (x: number, y: number) => {
    const s = sOf(x),
      w = wOf(s),
      t = topOf(s),
      h = t - lo,
      u = (y - lo) / h;
    return (
      w *
      pl(
        [
          [0, 0.955],
          [0.12, 0.985],
          [0.42, 1],
          [0.7, 0.985],
          [0.9, 0.95],
          [1, beltW],
        ],
        u,
      )
    );
  };
  const ring = xs.map((x) => {
    const s = sOf(x),
      w = wOf(s),
      t = topOf(s),
      nose = Math.max(ss(0.03, 0, s), ss(0.975, 1, s)),
      b = Math.max(lo + nose * 0.1, arch(x)),
      h = t - b,
      q = (u: number): P2 => {
        const y = b + h * u;
        return [y, zAt(x, Math.min(y, t - 0.001))];
      };
    return [
      q(0),
      q(0.14),
      q(0.34),
      q(0.56),
      q(0.76),
      q(0.9),
      [t - 0.012, w * (beltW - 0.015)],
      [t + 0.004 + 0.012 * (1 - nose), w * (beltW - 0.1)],
      [t + 0.022 * (1 - nose) + 0.004, w * 0.42],
      [t + 0.028 * (1 - nose) + 0.004, 0],
    ] as P2[];
  });
  body(g);
  loft(g, xs, ring, () => true);
  // 앞뒤 얼굴 막기
  for (const [i, d] of [
    [0, 1],
    [xs.length - 1, -1],
  ]) {
    const q = ring[i];
    for (let j = 0; j + 1 < q.length; j++) {
      const a: V[] = [
          [xs[i], q[j][0], q[j][1]],
          [xs[i], q[j + 1][0], q[j + 1][1]],
          [xs[i], q[j + 1][0], -q[j + 1][1]],
          [xs[i], q[j][0], -q[j][1]],
        ],
        k2 = a.map((v) => g.v(v[0], v[1], v[2], d, 0, 0));
      if (d < 0) {
        g.tri(k2[0], k2[1], k2[2]);
        g.tri(k2[0], k2[2], k2[3]);
      } else {
        g.tri(k2[0], k2[2], k2[1]);
        g.tri(k2[0], k2[3], k2[2]);
      }
    }
  }
  // 유리와 지붕: 옆 유리 위의 가는 띠가 앞 기둥, 지붕 옆선, 뒤 기둥이 된다
  const r0 = S.roof[0][0],
    r1 = S.roof[S.roof.length - 1][0],
    cs = [...Array(37)].map((_, i) => mix(r0, r1, i / 36)),
    cx = cs.map(X),
    wt = 0.69;
  const can = cs.map((s) => {
    const h = Math.max(0.001, sp(S.roof, s)),
      b = topOf(s) - 0.02,
      w = wOf(s) * beltW * 0.985,
      hm = H - 0.03 - b,
      k2 = Math.min(1, h / 0.12),
      t = w * mix(1, wt / beltW, Math.min(1, h / hm)),
      y = b + 0.02 + h;
    return [
      [b, w],
      [b + (y - b) * 0.5, mix(w, t, 0.42)],
      [y - 0.062 * k2, t + 0.022 * k2],
      [y - 0.014 * k2, t - 0.012],
      [y + 0.008 * k2, t - 0.075],
      [y + 0.03 * k2, t * 0.5],
      [y + 0.036 * k2, 0],
    ] as P2[];
  });
  glass(g);
  loft(g, cx, can, (i, j) => j < 2 || (j > 2 && (cs[i] < S.ws - 0.004 || cs[i] >= S.rg)));
  body(g);
  loft(g, cx, can, (i, j) => j === 2 || (j > 2 && cs[i] >= S.ws - 0.004 && cs[i] < S.rg));
  // 옆 유리 기둥, 창틀 아랫선
  const canZ = (x: number, y: number) => {
    const s = sOf(x),
      i = Math.max(0, Math.min(cs.length - 2, Math.floor(((s - r0) / (r1 - r0)) * 36))),
      q = can[i],
      t = q.findIndex((p) => p[0] > y);
    if (t <= 0) return q[0][1];
    return mix(q[t - 1][1], q[t][1], (y - q[t - 1][0]) / (q[t][0] - q[t - 1][0]));
  };
  rgb(g, 0.02, 0.02, 0.022, 0.35);
  for (const s of S.b) {
    const x = X(s),
      y1 = topOf(s) + sp(S.roof, s) - 0.07,
      y0 = topOf(s),
      ym = (y0 + y1) / 2;
    patch(g, x + 0.035, x - 0.035, y0, ym, canZ, 0.006);
    patch(g, x + 0.035, x - 0.035, ym, y1, canZ, 0.006);
  }
  // 문 이음선과 손잡이, 아랫단
  rgb(g, 0.015, 0.015, 0.017, 0.7);
  for (const s of [S.in + 0.035, S.b[0] + 0.002, S.b[1] + (k ? 0.02 : 0.03)]) {
    const x = X(s),
      t = topOf(s) - 0.03;
    for (const [a, b] of [
      [lo + 0.1, 0.52],
      [0.52, 0.74],
      [0.74, t],
    ])
      patch(g, x + 0.006, x - 0.006, a, b, zAt, 0.0025);
  }
  const arcs = [cf - A - 0.02, cb + A + 0.02];
  patch(g, arcs[0], arcs[1], lo - 0.005, lo + 0.085, zAt, 0.004);
  body(g, 0.25);
  for (const s of [S.b[0] - 0.045, S.b[1] - 0.03]) {
    const x = X(s),
      y = topOf(s) - 0.13;
    for (const q of [1, -1]) g.box(x, (zAt(x, y) + 0.012) * q, 0.2, 0.026, y - 0.016, y + 0.016);
  }
  // 바퀴 자리 검은 테와 바퀴
  for (const c of [cf, cb]) {
    rgb(g, 0.02, 0.02, 0.022, 0.85);
    const m = 14;
    for (const s of [1, -1])
      for (let i = 0; i < m; i++) {
        const p0 = (Math.PI * i) / m,
          p1 = (Math.PI * (i + 1)) / m,
          Q = (p: number, a: number): V => {
            const x = c + Math.cos(p) * a,
              y = R + Math.sin(p) * a;
            return [x, y, (zAt(x, Math.min(y, topOf(sOf(x)) - 0.02)) + 0.003) * s];
          },
          q = [Q(p0, A - 0.004), Q(p0, A + (k ? 0.045 : 0.012)), Q(p1, A + (k ? 0.045 : 0.012)), Q(p1, A - 0.004)],
          kk = q.map((v) => g.v(v[0], v[1], v[2], 0, 0, s));
        if (s > 0) {
          g.tri(kk[0], kk[1], kk[2]);
          g.tri(kk[0], kk[2], kk[3]);
        } else {
          g.tri(kk[0], kk[2], kk[1]);
          g.tri(kk[0], kk[3], kk[2]);
        }
      }
    wheel(g, c, R, W * 0.72, zAt(c, 0.6) - 0.012);
  }
  rgb(g, 0.012, 0.012, 0.013, 0.95);
  g.box(0, 0, L * 0.86, W * 1.62, lo - 0.02, 0.66);
  // 앞: 등, 흡기구, 번호판 / 뒤: 이어진 등
  const face = (y0: number, y1: number, z0: number, z1: number, front: boolean, e: number) => {
      const nv = Math.max(1, Math.round((y1 - y0) / 0.035));
      for (let v = 0; v < nv; v++) face1(mix(y0, y1, v / nv), mix(y0, y1, (v + 1) / nv), z0, z1, front, e + 0.006);
    },
    face1 = (y0: number, y1: number, z0: number, z1: number, front: boolean, e: number) => {
      const sx = (y: number, z: number) => {
          let lo2 = 0,
            hi = 0.2;
          const at = (s: number) => {
            const x = X(front ? s : 1 - s),
              t = topOf(front ? s : 1 - s);
            return y < t - 0.01 && Math.abs(z) <= zAt(x, y);
          };
          for (let i = 0; i < 16; i++) {
            const m = (lo2 + hi) / 2;
            if (at(m)) hi = m;
            else lo2 = m;
          }
          return X(front ? hi : 1 - hi) + (front ? e : -e);
        },
        m = Math.max(3, Math.round((z1 - z0) / 0.11));
      for (let i = 0; i < m; i++) {
        const a = mix(z0, z1, i / m),
          b = mix(z0, z1, (i + 1) / m),
          q: V[] = [
            [sx(y0, a), y0, a],
            [sx(y0, b), y0, b],
            [sx(y1, b), y1, b],
            [sx(y1, a), y1, a],
          ],
          n = nz([front ? 1 : -1, 0.1, (a + b) * 0.5]),
          kk = q.map((v) => g.v(v[0], v[1], v[2], ...n)),
          c = cr(sub(q[1], q[0]), sub(q[2], q[0]));
        if (c[0] * n[0] + c[2] * n[2] > 0) {
          g.tri(kk[0], kk[1], kk[2]);
          g.tri(kk[0], kk[2], kk[3]);
        } else {
          g.tri(kk[0], kk[2], kk[1]);
          g.tri(kk[0], kk[3], kk[2]);
        }
      }
    };
  const hy = k ? 0.74 : 0.655,
    w9 = W * 0.86;
  rgb(g, 0.02, 0.021, 0.023, 0.4);
  face(k ? 0.5 : 0.42, k ? 0.7 : 0.57, -W * 0.56, W * 0.56, true, 0.006);
  face(0.27, 0.36, -W * 0.6, W * 0.6, true, 0.006);
  rgb(g, 0.92, 0.94, 0.98, 1, true);
  face(hy, hy + 0.032, -w9, -W * 0.3, true, 0.008);
  face(hy, hy + 0.032, W * 0.3, w9, true, 0.008);
  rgb(g, 0.7, 0.71, 0.72, 0.25);
  face(hy - 0.085, hy - 0.012, -w9, -W * 0.56, true, 0.007);
  face(hy - 0.085, hy - 0.012, W * 0.56, w9, true, 0.007);
  const ry = k ? 0.9 : 0.84;
  rgb(g, 0.42, 0.018, 0.02, 1, true);
  face(ry, ry + 0.05, -w9, w9, false, 0.008);
  face(ry - 0.06, ry, -w9, -W * 0.62, false, 0.008);
  face(ry - 0.06, ry, W * 0.62, w9, false, 0.008);
  rgb(g, 0.02, 0.021, 0.023, 0.5);
  face(0.27, 0.4, -W * 0.66, W * 0.66, false, 0.006);
  rgb(g, 0.86, 0.86, 0.84, 0.6);
  face(k ? 0.56 : 0.6, k ? 0.67 : 0.71, -0.26, 0.26, false, 0.008);
  face(0.44, 0.54, -0.26, 0.26, true, 0.012);
  // 거울
  for (const s of [1, -1]) {
    const x = X(S.in + 0.055),
      y = topOf(S.in + 0.055) + 0.07;
    body(g);
    const z = W * 0.985 * s;
    g.box(x, z, 0.1, 0.2, y - 0.055, y + 0.075);
    rgb(g, 0.02, 0.02, 0.02, 0.6);
    g.box(x - 0.01, z - 0.06 * s, 0.05, 0.14, y - 0.09, y - 0.055);
  }
  if (k) {
    rgb(g, 0.05, 0.05, 0.055, 0.4);
    for (const s of [1, -1]) g.box(X(0.62), W * 0.6 * s, L * 0.4, 0.03, H - 0.035, H + 0.01);
  }
  if (lamp) {
    rgb(g, 0.95, 0.9, 0.74, 1, true);
    g.box(X(0.5), 0, 0.16, 0.42, H + 0.02, H + 0.13);
  }
  return g.build();
}
/** 1톤 트럭: 엔진 위 운전석과 낮은 짐칸 */
function truck() {
  const g = new Geo(),
    L = 5.1,
    W = 0.87,
    X = (s: number) => (0.5 - s) * L,
    S = [0, 0.004, 0.012, 0.03, 0.06, 0.09, 0.13, 0.18, 0.24, 0.3, 0.318],
    top = (s: number) =>
      sp(
        [
          [0, 0.94],
          [0.012, 1.03],
          [0.03, 1.08],
          [0.32, 1.12],
        ],
        s,
      ),
    w = (s: number) =>
      W *
      sp(
        [
          [0, 0.84],
          [0.012, 0.92],
          [0.05, 0.985],
          [0.12, 1],
          [0.32, 1],
        ],
        s,
      ),
    xs = S.map(X),
    cf = X(0.13),
    A = 0.4,
    R = 0.33;
  const arch = (x: number) => (Math.abs(x - cf) < A ? R + Math.sqrt(A * A - (x - cf) ** 2) : 0);
  const more = [...xs, ...[-1, -0.8, -0.4, 0, 0.4, 0.8, 1].map((q) => cf + A * q)].sort((a, b) => b - a),
    ring = more.map((x) => {
      const s = 0.5 - x / L,
        t = top(s),
        b = Math.max(0.34, arch(x)),
        h = t - b,
        q = (u: number, k: number): P2 => [b + h * u, w(s) * k];
      return [q(0, 0.97), q(0.2, 1), q(0.6, 1), q(0.9, 0.985), q(1, 0.955)] as P2[];
    });
  body(g, 0.24);
  loft(g, more, ring, () => true);
  const f0 = ring[0],
    fx = more[0];
  const kq = [
    [fx, f0[0][0], f0[0][1]],
    [fx, f0[4][0], f0[4][1]],
    [fx, f0[4][0], -f0[4][1]],
    [fx, f0[0][0], -f0[0][1]],
  ].map((v) => g.v(v[0], v[1], v[2], 1, 0, 0));
  g.tri(kq[0], kq[2], kq[1]);
  g.tri(kq[0], kq[3], kq[2]);
  const cs = [0.012, 0.03, 0.05, 0.075, 0.1, 0.13, 0.18, 0.24, 0.29, 0.316],
    can = cs.map((s) => {
      const h = sp(
          [
            [0.012, 0.002],
            [0.05, 0.33],
            [0.09, 0.64],
            [0.12, 0.78],
            [0.2, 0.82],
            [0.29, 0.82],
            [0.316, 0.8],
          ],
          s,
        ),
        b = top(s) - 0.02,
        y = b + h,
        k = Math.min(1, h / 0.15),
        t = w(s) * mix(0.955, 0.86, Math.min(1, h / 0.8));
      return [
        [b, w(s) * 0.955],
        [b + (y - b) * 0.5, mix(w(s) * 0.955, t, 0.5)],
        [y - 0.09 * k, t + 0.012 * k],
        [y - 0.02 * k, t - 0.015],
        [y + 0.02 * k, t * 0.6],
        [y + 0.03 * k, 0],
      ] as P2[];
    }),
    cx = cs.map(X);
  glass(g);
  loft(g, cx, can, (i, j) => (j < 2 && cs[i] < 0.235) || (j > 2 && cs[i] < 0.095));
  body(g, 0.24);
  loft(g, cx, can, (i, j) => (j < 2 && cs[i] >= 0.235) || j === 2 || (j > 2 && cs[i] >= 0.095));
  const bx = X(0.318),
    bh = top(0.318) + 0.78;
  for (const [y0, y1] of [
    [0.4, 1.1],
    [1.1, bh],
  ]) {
    const z = y0 < 1 ? W * 0.97 : W * 0.86,
      z2 = y0 < 1 ? W * 0.955 : W * 0.84,
      k = [
        [bx, y0, z],
        [bx, y0, -z],
        [bx, y1, -z2],
        [bx, y1, z2],
      ].map((v) => g.v(v[0], v[1], v[2], -1, 0, 0));
    g.tri(k[0], k[2], k[1]);
    g.tri(k[0], k[3], k[2]);
  }
  glass(g);
  {
    const k = [
      [bx - 0.004, 1.3, 0.55],
      [bx - 0.004, 1.3, -0.55],
      [bx - 0.004, 1.72, -0.5],
      [bx - 0.004, 1.72, 0.5],
    ].map((v) => g.v(v[0], v[1], v[2], -1, 0, 0));
    g.tri(k[0], k[2], k[1]);
    g.tri(k[0], k[3], k[2]);
  }
  // 짐칸
  const b0 = X(0.338),
    b1 = X(1),
    bc = (b0 + b1) / 2,
    bl = b0 - b1;
  rgb(g, 0.3, 0.31, 0.31, 0.7);
  g.box(bc, 0, bl, W * 1.98, 0.74, 0.82, [1, 0], true);
  body(g, 0.3);
  for (const s of [1, -1]) g.box(bc, W * 0.985 * s, bl, 0.035, 0.8, 1.16, [1, 0], true);
  for (const x of [b0 - 0.02, b1 + 0.02]) g.box(x, 0, 0.035, W * 1.98, 0.8, 1.16, [1, 0], true);
  rgb(g, 0.12, 0.12, 0.125, 0.8);
  for (let i = 1; i < 4; i++) for (const s of [1, -1]) g.box(b0 - (bl * i) / 4, W * 1.005 * s, 0.04, 0.02, 0.78, 1.15);
  g.box(b0 + 0.05, 0, 0.05, W * 1.8, 0.8, 1.75);
  rgb(g, 0.02, 0.02, 0.022, 0.9);
  g.box(bc, 0, bl * 0.98, 0.7, 0.42, 0.74);
  g.box(X(0.16), 0, 1.5, W * 1.6, 0.34, 0.85);
  wheel(g, cf, R, W * 0.7, W * 0.975);
  wheel(g, X(0.79), 0.29, W * 0.5, W * 0.955);
  rgb(g, 0.02, 0.02, 0.022, 0.5);
  g.box(X(-0.004), 0, 0.03, W * 1.3, 0.42, 0.56);
  rgb(g, 0.92, 0.92, 0.88, 1, true);
  for (const s of [1, -1]) g.box(X(0.003), W * 0.7 * s, 0.06, 0.26, 0.68, 0.82);
  rgb(g, 0.86, 0.86, 0.84, 0.6);
  g.box(X(-0.008), 0, 0.02, 0.5, 0.44, 0.54);
  rgb(g, 0.42, 0.02, 0.02, 1, true);
  for (const s of [1, -1]) g.box(X(1.002), W * 0.8 * s, 0.03, 0.26, 0.62, 0.7);
  rgb(g, 0.86, 0.86, 0.84, 0.6);
  g.box(X(1.003), 0, 0.02, 0.5, 0.58, 0.7);
  body(g, 0.3);
  for (const s of [1, -1]) {
    rgb(g, 0.02, 0.02, 0.02, 0.6);
    g.box(X(0.055), W * 1.12 * s, 0.06, 0.16, 1.22, 1.5);
    g.box(X(0.06), W * 1.02 * s, 0.03, 0.12, 1.42, 1.45);
  }
  return g.build();
}
export const CARS = [() => sedan(0, false), () => sedan(1, false), truck, () => sedan(0, true)];
/** 흰, 검정, 회색, 은색, 짙은 파랑, 짙은 빨강, 짙은 녹색, 트럭 파랑, 서울 택시 주황 */
export const PAINT = [
  [0.7, 0.7, 0.69],
  [0.62, 0.62, 0.6],
  [0.022, 0.022, 0.026],
  [0.03, 0.03, 0.036],
  [0.17, 0.175, 0.185],
  [0.4, 0.41, 0.42],
  [0.03, 0.06, 0.14],
  [0.28, 0.035, 0.04],
  [0.1, 0.13, 0.11],
  [0.06, 0.17, 0.42],
  [0.72, 0.23, 0.035],
];
/** 멀리서 보는 차 */
export const carFar = () => {
  const g = new Geo();
  g.B = [0, 3, 0, 0];
  g.A = [0, 0, 0, 0.3];
  g.box(0, 0, 4.7, 1.8, 0.22, 0.9);
  g.B = [0, 4, 0, 0];
  const q = (x0: number, x1: number, x2: number, x3: number, y0: number, y1: number, w0: number, w1: number) => {
    for (const s of [1, -1]) {
      const k = [
        [x0, y0, w0 * s],
        [x3, y0, w0 * s],
        [x2, y1, w1 * s],
        [x1, y1, w1 * s],
      ].map((v) => g.v(v[0], v[1], v[2], 0, 0.3, s));
      if (s < 0) {
        g.tri(k[0], k[1], k[2]);
        g.tri(k[0], k[2], k[3]);
      } else {
        g.tri(k[0], k[2], k[1]);
        g.tri(k[0], k[3], k[2]);
      }
    }
    for (const [a, b, n] of [
      [x0, x1, 0.7],
      [x3, x2, -0.7],
    ]) {
      const k = [
        [a, y0, w0],
        [a, y0, -w0],
        [b, y1, -w1],
        [b, y1, w1],
      ].map((v) => g.v(v[0], v[1], v[2], n, 0.7, 0));
      if (n > 0) {
        g.tri(k[0], k[1], k[2]);
        g.tri(k[0], k[2], k[3]);
      } else {
        g.tri(k[0], k[2], k[1]);
        g.tri(k[0], k[3], k[2]);
      }
    }
  };
  q(1.15, 0.4, -1.2, -1.95, 0.9, 1.42, 0.8, 0.64);
  g.B = [0, 3, 0, 0];
  g.box(-0.4, 0, 1.55, 1.26, 1.42, 1.455);
  return g.build();
};
void THREE;
