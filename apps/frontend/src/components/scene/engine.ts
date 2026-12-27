/** 도시 모형 하나로 세 화면을 보여 주는 장면 */
import { createRenderer, tableMat } from "./render";
import { buildCity, type City } from "./city";
import { buildHero, floorFrame, heroMat, glassMat, heroDepth, setCutY, setPop, setTint, CUT, frontOf, type Hero } from "./hero";
import { buildProps, type Props, LEAF, Glow, glowMat } from "./props";
import { THREE, U } from "./core";
import { pointInRing } from "@/lib/twinGeometry";
import { anchoredTarget } from "./anchorZoom";
import { SCENE_FONT, splitStep, splitTilt, UNKNOWN_FLOOR, type SceneBuilding, type SceneDistrict } from "@/lib/sceneGeo";
const V3 = THREE.Vector3,
  RAD = Math.PI / 180,
  cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)),
  mix = (a: number, b: number, k: number) => a + (b - a) * k,
  ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
export type Mode = "out" | "apart" | "in" | "eye";
export interface View {
  x: number;
  y: number;
  z: number;
  d: number;
  az: number;
  el: number;
  fov: number;
}
/** 태양 위치(고도, 방위) — 위경도와 한국 시각으로 계산 */
export function solar(lat: number, lng: number, doy: number, hour: number) {
  const g = ((2 * Math.PI) / 365) * (doy - 1 + (hour - 12) / 24),
    eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g)),
    de =
      0.006918 -
      0.399912 * Math.cos(g) +
      0.070257 * Math.sin(g) -
      0.006758 * Math.cos(2 * g) +
      0.000907 * Math.sin(2 * g) -
      0.002697 * Math.cos(3 * g) +
      0.00148 * Math.sin(3 * g);
  const tst = hour * 60 + eq + 4 * lng - 540,
    ha = (tst / 4 - 180) * RAD,
    la = lat * RAD,
    s = Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(ha),
    el = Math.asin(cl(s, -1, 1));
  let az = Math.acos(cl((Math.sin(de) - s * Math.sin(la)) / (Math.cos(el) * Math.cos(la)), -1, 1));
  if (ha > 0) az = 2 * Math.PI - az;
  return { el: el / RAD, az: az / RAD };
}
/** 화면의 한 점이 가리키는 것 — `k` 상가 건물(없으면 -1), `lv` 고른 건물이면 그 층 */
export interface Hit {
  k: number;
  lv: number | null;
}
/** 장면이 부르는 것들. 화면이 바뀌면(도시 → 건물) 통째로 갈아 끼운다 */
export interface EngineEvents {
  pick?: (h: Hit, twice: boolean) => void;
  /** 가리키는 건물이 없으면 null. 마우스가 그림판을 떠나면 (null, 0, 0) */
  hover?: (h: Hit | null, x: number, y: number) => void;
  /** 눌렀다 뗀 자리(px). true 를 돌려주면 그 위에 얹은 것(빈 층 수)이 받은 것이다 — 건물은 고르지 않는다 */
  tap?: (x: number, y: number) => boolean;
  frame?: () => void;
  lost?: () => void;
  slow?: () => void;
}
export type Engine = ReturnType<typeof createEngine>;
/** 같은 상권은 늘 같은 모습(나무 · 차 · 사람 자리)이 되게 */
const seedOf = (id: string) => [...id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 9973, 7);
export function createEngine(host: HTMLElement, o: { page: string; samples?: number; dpr?: number; small?: boolean }) {
  let el = host,
    on: EngineEvents = {},
    /** 화살표 키로 돌리기 — 층 이동에 화살표를 쓰는 화면은 끈다 */
    keys = true;
  const r = createRenderer(el, { samples: o.samples ?? 112 }),
    { R, scene, cam, st } = r,
    tBox = { value: new THREE.Vector4() },
    table = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), tableMat(tBox));
  table.position.y = -16;
  table.renderOrder = -5;
  scene.add(table);
  const setPage = (c: string) => {
    r.comp.uniforms.page.value.set(c).convertLinearToSRGB();
  };
  setPage(o.page);
  const mats = { body: heroMat(), glass: glassMat(), depth: heroDepth() };
  let hub: SceneDistrict = null as any,
    city: City = null as any,
    props: Props = null as any,
    hero: Hero | null = null,
    heroK = -1,
    /** 지금 세운 건물의 자료 — 같은 건물이라도 자료가 바뀌면(대장 실시간을 받으면) 다시 세운다 */
    heroB: SceneBuilding | null = null,
    mode: Mode = "out",
    lv = 1,
    view: "city" | "bld" = "city",
    dead = false,
    dirty = true,
    last = 0,
    raf = 0,
    plain = false,
    day = 265,
    hour = 15,
    cutKs: number[] = [];
  /** 건물마다 둘레 원(가운데와 반지름) */
  let BC: number[][] = [];
  const cur: View = { x: 0, y: 0, z: 0, d: 1500, az: 200, el: 40, fov: 26 },
    vel = { az: 0, el: 0 };
  const idle: (() => void)[] = [];
  let fly: any = null,
    real = 0,
    sky = 0,
    pr = Math.min(o.dpr ?? devicePixelRatio, 2),
    slow = 0,
    aspect = 1.6,
    night = 0,
    warmed = false,
    auto = true,
    nearOn = true,
    treesOn = true,
    markOn = true;
  const wake = () => {
      if (!raf && !dead) raf = requestAnimationFrame(tick);
    },
    touch = () => {
      dirty = true;
      wake();
    };
  /** 위아래로 단추가 가리는 폭(px) — 구도를 남은 자리 가운데로 옮긴다. 휴대폰처럼 무대가 낮을 때 쓴다 */
  let over = [0, 0];
  const free = () => Math.max(0.45, 1 - (over[0] + over[1]) / Math.max(1, el.clientHeight));
  const put = () => {
    const a = cur.az * RAD,
      e = cur.el * RAD;
    cam.fov = cur.fov;
    cam.aspect = aspect;
    if (over[0] !== over[1] && el.clientHeight) cam.setViewOffset(el.clientWidth, el.clientHeight, 0, (over[1] - over[0]) / 2, el.clientWidth, el.clientHeight);
    else cam.clearViewOffset();
    cam.near = Math.max(0.2, cur.d * 0.03);
    cam.far = cur.d + 4000;
    cam.position.set(
      cur.x + Math.sin(a) * Math.cos(e) * cur.d,
      Math.max(0.6, cur.y + Math.sin(e) * cur.d),
      cur.z - Math.cos(a) * Math.cos(e) * cur.d,
    );
    cam.lookAt(cur.x, cur.y, cur.z);
    st.fdist = cur.d;
    // 먹선(scene/marks)의 굵기와, 숨은 선의 토막 — 확대해도 미끄러지지 않게 두 배씩 바뀐다
    U.uPx.value = (2 * Math.tan((cur.fov * RAD) / 2)) / Math.max(1, el.clientHeight);
    U.uDash.value = 2 ** Math.round(Math.log2(15 * U.uPx.value * cur.d));
    st.lens = view === "city" ? cur.d * 0.0022 : mode === "eye" ? 0.012 : cur.d * 0.0009;
    cam.updateMatrixWorld();
  };
  const look = () => {
    expose();
    setTint(view === "bld" ? mix(0.16, 1, cl((cur.d - 12) / 26, 0, 1)) : 1);
    st.expo = baseExpo() * exK * 0.97;
    U.uReal.value = real;
    U.uClay.value.setRGB(0.93, 0.925, 0.9);
    st.dk = mix(0.62, 1, real);
    st.sky = sky;
    U.uFogD.value = mix(0, mode === "eye" ? 0.0022 : 0.0015, sky);
    U.uEdge.value = sky;
    if (city) city.marks.visible = Math.max(real, sky) < 0.999;
  };
  let exK = 1;
  const sunNow = () => {
    const s = solar(hub.file.o[0], hub.file.o[1], day, hour);
    if (Math.abs(s.el - st.el) + Math.abs(s.az - st.az) > 0.02 || st.n < 0) r.setSun(s.el, s.az);
    night = U.uNight.value;
    return s;
  };
  const expose = () => {
    // 정면이 그늘이면 조금 더 밝게 찍는다
    let k = mix(0.72, 1, real);
    if (hero && view === "bld") {
      const lit = Math.max(0, hero.front[0] * U.uSun.value.x - hero.front[1] * U.uSun.value.z);
      k *= (mode === "eye" ? 1.34 : 1.18) - (mode === "eye" ? 0.34 : 0.18) * Math.min(1, lit * 2.2);
    }
    exK = k;
  };
  function focusShadow(f: THREE.Vector3, rad: number) {
    st.focus.copy(f);
    st.rad = rad;
    U.uFoc.value.set(f.x, f.z, rad, 0);
    r.dirtyShadow();
  }
  const cityC = () => [(city.box[0] + city.box[2]) / 2, (city.box[1] + city.box[3]) / 2],
    cityR = () => Math.hypot(city.box[2] - city.box[0], city.box[3] - city.box[1]) / 2;
  /** 받침 네 귀퉁이가 화면에 꽉 차는 거리와 중심을 찾는다 */
  const homeView = (): View => {
    // 가로로 넓은지는 단추가 가리고 남은 자리로 본다 — 휴대폰 무대는 거의 네모지만 남는 자리는 가로로 길다
    const P = city.plate,
      wide = aspect / free() >= 1.2,
      f = 22,
      az = wide ? 199 : 188,
      e2 = wide ? 44 : 58,
      c = [(P[0] + P[2]) / 2, (P[1] + P[3]) / 2];
    let d = 2000,
      x = c[0],
      z = -c[1];
    const ca = new THREE.PerspectiveCamera(f, aspect, 1, 9000),
      q = new V3();
    for (let i = 0; i < 14; i++) {
      const a = az * RAD,
        e = e2 * RAD;
      ca.position.set(x + Math.sin(a) * Math.cos(e) * d, Math.sin(e) * d, z - Math.cos(a) * Math.cos(e) * d);
      ca.lookAt(x, 0, z);
      ca.updateMatrixWorld();
      let a0 = 9,
        a1 = -9,
        b0 = 9,
        b1 = -9;
      for (const [X, Y] of [
        [P[0], P[1]],
        [P[2], P[1]],
        [P[2], P[3]],
        [P[0], P[3]],
      ])
        for (const h of [-16, 34]) {
          q.set(X, h, -Y).project(ca);
          a0 = Math.min(a0, q.x);
          a1 = Math.max(a1, q.x);
          b0 = Math.min(b0, q.y);
          b1 = Math.max(b1, q.y);
        }
      const s = Math.max((a1 - a0) / 1.86, (b1 - b0) / (1.8 * free()));
      d *= mix(1, s, 0.8);
      const mx = (a0 + a1) / 2,
        my = (b0 + b1) / 2,
        hh = d * Math.tan((f * RAD) / 2),
        wx = mx * hh * aspect,
        wy = (my * hh) / Math.sin(e);
      x += -Math.cos(a) * wx * 0.8 - Math.sin(a) * wy * 0.8;
      z += -Math.sin(a) * wx * 0.8 + Math.cos(a) * wy * 0.8;
    }
    return { x, y: 0, z, d, az, el: e2, fov: f };
  };
  /** 카메라와 건물 사이를 막는 건물 번호 */
  function blockers(P: number[], targets: number[][], only?: number[], self = false) {
    const out = new Set<number>();
    const full = city.full,
      hs = city.fullH;
    for (let j = 0, J = only ? only.length : full.length; j < J; j++) {
      const k = only ? only[j] : j;
      if (k === heroK && !self) continue;
      const q = full[k],
        h = k === heroK && mode === "apart" ? hero!.floors.length * step() : hs[k],
        c = BC[k];
      for (const T of targets) {
        const dx = T[0] - P[0],
          dy = T[1] - P[1],
          L2 = dx * dx + dy * dy,
          t0 = cl(((c[0] - P[0]) * dx + (c[1] - P[1]) * dy) / L2, 0, 1);
        if (Math.hypot(P[0] + dx * t0 - c[0], P[1] + dy * t0 - c[1]) > c[2] + 1) continue;
        let hit = pointInRing(q as any, [P[0], P[1]] as any) && P[2] < h + 1;
        for (let i = 0; i < q.length && !hit; i++) {
          const a = q[i],
            b = q[(i + 1) % q.length],
            ex = b[0] - a[0],
            ey = b[1] - a[1],
            de = dx * ey - dy * ex;
          if (Math.abs(de) < 1e-9) continue;
          const t = ((a[0] - P[0]) * ey - (a[1] - P[1]) * ex) / de,
            u = ((a[0] - P[0]) * dy - (a[1] - P[1]) * dx) / de;
          if (t > 0 && t < 1 && u >= 0 && u <= 1 && P[2] + (T[2] - P[2]) * t < h) hit = true;
        }
        if (hit) {
          out.add(k);
          break;
        }
      }
    }
    return [...out];
  }
  /** 화면 아래쪽을 앞 건물이 덮는 몫(0~1) — 큰 지붕이 앞을 차지해 길이 안 보이는 자리를 피한다 */
  function crowd(v: View): number {
    const P = camP(v),
      e = v.el * RAD,
      a = v.az * RAD,
      t = Math.tan((v.fov * RAD) / 2),
      F = [-Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), -Math.sin(e)],
      S = [-Math.cos(a), Math.sin(a)],
      up = [-Math.sin(a) * Math.sin(e), -Math.cos(a) * Math.sin(e), Math.cos(e)],
      front: number[] = [];
    // 카메라와 고른 건물 사이에 있는 것만
    BC.forEach((c, k) => {
      if (k !== heroK && (c[0] - P[0]) * F[0] + (c[1] - P[1]) * F[1] + (0 - P[2]) * F[2] - c[2] < v.d * 0.92 && Math.hypot(c[0] - v.x, c[1] + v.z) < v.d + c[2]) front.push(k);
    });
    let hit = 0;
    const X = [-0.85, -0.5, -0.17, 0.17, 0.5, 0.85],
      Y = [-0.9, -0.62, -0.34];
    for (const y of Y)
      for (const x of X) {
        const D = [F[0] + S[0] * x * t * aspect + up[0] * y * t, F[1] + S[1] * x * t * aspect + up[1] * y * t, F[2] + up[2] * y * t],
          far = v.d * 0.9;
        if (
          front.some((k) => {
            const q = city.full[k],
              h = city.fullH[k],
              roof = (P[2] - h) / -D[2];
            if (roof > 0 && roof < far && pointInRing(q as any, [P[0] + D[0] * roof, P[1] + D[1] * roof] as any)) return true;
            for (let i = 0; i < q.length; i++) {
              const g = q[i],
                b = q[(i + 1) % q.length],
                ex = b[0] - g[0],
                ey = b[1] - g[1],
                de = D[0] * ey - D[1] * ex;
              if (Math.abs(de) < 1e-9) continue;
              const w = ((g[0] - P[0]) * ey - (g[1] - P[1]) * ex) / de,
                u = ((g[0] - P[0]) * D[1] - (g[1] - P[1]) * D[0]) / de,
                z = P[2] + D[2] * w;
              if (w > 0 && w < far && u >= 0 && u <= 1 && z > 0 && z < h) return true;
            }
            return false;
          })
        )
          hit++;
      }
    return hit / (X.length * Y.length);
  }
  const aim = (): number[][] => {
    if (!hero) return [];
    const lw = mode === "in" ? 0.5 : 0.85;
    const H = mode === "in" ? hero.floors.find((f) => f.lv === lv)!.y0 + 2 : hero.H,
      y0 = mode === "in" ? hero.floors.find((f) => f.lv === lv)!.y0 : 1,
      o2: number[][] = [],
      f = hero.front,
      m = hero.mid;
    for (const [k, y] of [
      [0, y0],
      [0, H * 0.6],
      [0, H],
    ])
      o2.push(
        [m[0], m[1], y],
        [m[0] + f[0] * hero.radius * 0.7 - f[1] * hero.radius * lw + k, m[1] + f[1] * hero.radius * 0.7 + f[0] * hero.radius * lw, y],
        [m[0] + f[0] * hero.radius * 0.7 + f[1] * hero.radius * lw, m[1] + f[1] * hero.radius * 0.7 - f[0] * hero.radius * lw, y],
      );
    if (mode !== "in")
      for (const s of [-1, 1]) {
        const w = hero.radius + 5,
          g = hero.radius + 3;
        o2.push([m[0] + f[0] * g - f[1] * w * s, m[1] + f[1] * g + f[0] * w * s, 0.5]);
      }
    return o2;
  };
  /** 카메라에서 보이는 벽 위의 점들 */
  const facePts = (P: number[], H: number, y0 = 0): number[][] => {
    const o2: number[][] = [];
    if (!hero) return o2;
    for (const E of hero.edges) {
      if (E.L < 1.2 || E.n[0] * (P[0] - (E.a[0] + E.b[0]) / 2) + E.n[1] * (P[1] - (E.a[1] + E.b[1]) / 2) <= 0) continue;
      const m = E.L > 5 ? [0.08, 0.36, 0.64, 0.92] : [0.2, 0.8];
      for (const u of m)
        for (const y of [0.12, 0.5, 0.92]) o2.push([mix(E.a[0], E.b[0], u) + E.n[0] * 0.2, mix(E.a[1], E.b[1], u) + E.n[1] * 0.2, y0 + H * y]);
    }
    return o2;
  };
  /** 치울 건물과, 치우고도 가려지는 몫 */
  function clearing(v: View, m: Mode): { ks: number[]; hid: number } {
    const P = camP(v),
      fl = hero!.floors.find((q) => q.lv === lv),
      pts = facePts(P, m === "in" ? 1.6 : m === "apart" ? hero!.floors.length * step() : hero!.H, m === "in" ? fl!.y0 : 0),
      any = blockers(P, pts),
      ks = new Set(blockers(P, aim()));
    let left = any.filter((k) => !ks.has(k));
    const n = Math.max(1, pts.length);
    left.filter((k) => pts.filter((p) => blockers(P, [p], [k]).length).length / n > 0.24).forEach((k) => ks.add(k));
    left = left.filter((k) => !ks.has(k));
    return { ks: [...ks], hid: left.length ? pts.filter((p) => blockers(P, [p], left).length).length / n : 0 };
  }
  const camP = (v: View) => [
    v.x + Math.sin(v.az * RAD) * Math.cos(v.el * RAD) * v.d,
    -v.z + Math.cos(v.az * RAD) * Math.cos(v.el * RAD) * v.d,
    v.y + Math.sin(v.el * RAD) * v.d,
  ];
  function recut(v: View | null = null) {
    const ks =
      view === "bld" && hero
        ? mode === "eye"
          ? blockers(camP(v || cur), [
              [...hero.shop, 1.2],
              [...hero.shop, 3],
            ])
          : clearing(v || cur, mode).ks
        : [];
    if (ks.sort().join() !== cutKs.join()) {
      cutKs = ks;
      city.setCut(ks, mode === "eye");
      vacs();
      r.dirtyShadow();
      touch();
    }
  }
  /** 빈 층 띠: 고른 건물은 제 띠를 따로 갖고, 앞을 가려 치운 건물은 띠도 함께 치운다 */
  function vacs() {
    const b = plain && nearOn && (mode === "out" || mode === "eye");
    city.setVac((q) => (b || q !== heroK) && !cutKs.includes(q) && (nearOn || view === "city"), b ? heroB : null);
  }
  /** 정면이 잘 보이고 가리는 건물이 적은 자리를 고른다 */
  function bldView(m: Mode): View {
    const h = hero!,
      c = h.mid,
      faz = Math.atan2(h.front[0], h.front[1]) / RAD,
      f = m === "in" ? 24 : 27,
      fl = h.floors.find((q) => q.lv === lv);
    if (m === "eye") {
      const n = h.front,
        s = [h.shop[0] - n[0] * 1.5, h.shop[1] - n[1] * 1.5],
        tx = [-n[1], n[0]];
      let best: any = null;
      for (const side of [-0.55, 0.55, -0.25, 0.25, 0, -0.95, 0.95, -1.5, 1.5]) {
        const d = [n[0] + tx[0] * side, n[1] + tx[1] * side],
          L = Math.hypot(d[0], d[1]);
        let q = 3;
        while (q < 17 && !city.blocked(s[0] + (d[0] / L) * (q + 0.7), s[1] + (d[1] / L) * (q + 0.7), 0.5)) q += 0.5;
        const sc = Math.min(q, 13) - Math.abs(Math.abs(side) - 0.4) * 2.6;
        if (!best || sc > best.sc) best = { sc, q: Math.min(q, 14), d: [d[0] / L, d[1] / L] };
      }
      if (best.q < 6) best.q = 8;
      const y = 2.6,
        eye = 1.62,
        dd = best.q;
      return {
        x: s[0],
        y,
        z: -s[1],
        d: Math.hypot(dd, eye - y),
        az: Math.atan2(best.d[0], best.d[1]) / RAD,
        el: Math.atan2(eye - y, dd) / RAD,
        fov: cl((2 * Math.atan(5.2 / dd)) / RAD, 42, 66),
      };
    }
    const Ht = m === "apart" ? h.floors.length * step() + 1 : m === "in" ? 3 : h.H,
      cy = m === "in" ? fl!.y0 + 0.4 : Ht * 0.46,
      w = h.radius * 2,
      el0 = m === "in" ? 56 : m === "apart" ? splitTilt(h.area, step()) : cl(24 - h.H * 0.12, 13, 22),
      hh = Ht * Math.cos(el0 * RAD) + w * Math.sin(el0 * RAD),
      pad = m === "in" ? 1.0 : m === "apart" ? 1.3 : aspect < 1.1 ? 1.45 : 1.62,
      d =
        Math.max((hh * pad) / free() ** 0.7 / (2 * Math.tan((f * RAD) / 2)), (w * (m === "in" ? 1.08 : 1.75)) / (2 * Math.tan((f * RAD) / 2) * aspect)) +
        w * (m === "in" ? 0.2 : 0.4);
    let best: any = null;
    for (const da of [32, -32, 22, -22, 44, -44, 10, 60, -60])
      for (const e of m === "out" ? [el0, el0 + 7, el0 + 14] : [el0]) {
        const v = { x: c[0], y: cy, z: -c[1], d, az: faz + da, el: e, fov: f },
          q = clearing(v, m),
          ks = q.ks,
          near = ks.reduce((s, k) => s + (k < city.nB ? 1.3 : 1), 0),
          sun = Math.cos((v.az - st.az) * RAD),
          bk = back(c, v.az),
          sc =
            (m === "in" ? 0 : -1.5 * (1 - Math.min(bk, 240) / 240)) -
            (m === "out" ? crowd(v) * 4 : 0) -
            near * 1.5 -
            q.hid * 6 -
            Math.abs(Math.abs(da) - 32) * 0.03 -
            (e - el0) * 0.06 +
            sun * 0.5;
        if (!best || sc > best.sc) best = { sc, v };
      }
    return best.v;
  }
  /** 건물 뒤로 도시가 얼마나 이어지는지(m). 자료 끝이 보이는 방향을 피한다 */
  const back = (c: number[], az: number) => {
    const dx = -Math.sin(az * RAD),
      dy = -Math.cos(az * RAD),
      B = city.box;
    return Math.min(dx > 0 ? (B[2] - c[0]) / dx : dx < 0 ? (B[0] - c[0]) / dx : 1e9, dy > 0 ? (B[3] - c[1]) / dy : dy < 0 ? (B[1] - c[1]) / dy : 1e9);
  };
  const step = () => splitStep(hero?.area ?? 150, hero?.floors.length ?? 5);
  let apK = 0;
  const bodyIn = heroMat(false),
    glassIn = glassMat(false);
  /** 보기 방식에 맞춰 층을 켜고 끈다. 실내 보기에서는 고른 층만 자른다 */
  function dress() {
    if (!hero) return;
    const ap = mode === "apart",
      inn = mode === "in",
      cutOn = ap || inn;
    setCutY(cutOn ? CUT : 1e6);
    setPop(ap ? 1 : 0);
    hero.roof.visible = !cutOn;
    props?.wires(!cutOn);
    hero.floors.forEach((f, i) => {
      const on = ap || (inn && f.lv === lv);
      // 벌려 놓은 층은 서로 그림자를 드리우지 않는다 — 아래층이 어두워 읽히지 않는다. 땅에는 맨 아래층만
      f.body.castShadow = !ap || i === 0;
      // 지하층은 층별 보기나 그 층의 실내에서만 — 겉모습에서는 땅속이라 보이지 않는다
      f.grp.visible = ap || (inn ? (lv < 0 ? f.lv === lv : f.lv > 0 && f.lv <= lv) : f.lv > 0);
      if (f.ceil) f.ceil.visible = !on;
      if (f.poche) f.poche.visible = on;
      f.body.material = on ? mats.body : bodyIn;
      if (f.glass) f.glass.material = on ? mats.glass : glassIn;
      f.body.customDepthMaterial = on ? mats.depth : undefined;
    });
    mark();
  }
  /** 고른 층 테두리 — 겉모습과 층별 보기에서만. 실내와 눈높이에서는 그 층이 곧 화면이다 */
  let frame: ReturnType<typeof floorFrame> | null = null,
    marked = "";
  /** 자료만 볼 때는 고른 건물의 층이 숨는다 — 테두리는 여기에 단다 */
  const holder = new THREE.Group();
  scene.add(holder);
  function mark() {
    const f = hero && markOn && (mode === "out" || mode === "apart") ? hero.floors.find((q) => q.lv === lv && (lv > 0 || mode === "apart")) : null,
      away = !!hero && !hero.group.visible,
      ap = mode === "apart",
      key = f ? `${heroK}/${lv}/${away}/${ap}` : "";
    if (key !== marked) {
      frame?.dispose();
      // 층별 보기는 자른 벽 높이까지, 멀리서 보는 만큼 굵게 두른다
      frame = f ? floorFrame(hero!.ring, ap ? CUT : f.h, ap ? Math.max(0.16, hero!.floors.length * step() * 0.005) : undefined) : null;
      if (frame) (away ? holder : f!.grp).add(frame.low, frame.high);
      if (f) holder.position.y = f.y0;
      marked = key;
    }
  }
  /** 건물에 없는 층을 달라고 하면 1층을 보여 준다 */
  const floorOf = (n: number) => (hero?.floors.some((f) => f.lv === n) ? n : 1);
  const cubeT = new THREE.WebGLCubeRenderTarget(o.small ? 64 : 160, { type: THREE.HalfFloatType, generateMipmaps: false }),
    cube = new THREE.CubeCamera(0.5, 900, cubeT),
    pmg = new THREE.PMREMGenerator(R);
  let envT: any = null;
  /** 가게 앞에서 본 거리를 유리 반사로 쓴다 */
  function mirror() {
    if (!hero || mode === "in" || mode === "apart") return;
    look();   // 막 내려온 때라 앞 장면(상권의 흰 모형 · 연두)이 유리에 찍히지 않게 먼저 거리의 모습으로 맞춘다
    const g = hero,
      vis = g.group.visible;
    g.group.visible = false;
    const s = U.uAmb.value;
    U.uAmb.value = 1;
    r.dif.intensity = 0;
    scene.background = null;
    cube.position.set(g.mid[0] + g.front[0] * (g.radius + 1), Math.min(5, g.H * 0.4), -(g.mid[1] + g.front[1] * (g.radius + 1)));
    sk.visible = true;
    sk.position.copy(cube.position);
    cube.update(R, scene);
    sk.visible = false;
    g.group.visible = vis;
    U.uAmb.value = s;
    const t = pmg.fromCubemap(cubeT.texture);
    mats.glass.envMap = glassIn.envMap = t.texture;
    mats.glass.needsUpdate = glassIn.needsUpdate = true;
    envT?.dispose();
    envT = t;
    st.n = 0;
    touch();
  }
  const sk = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), r.skyM);
  sk.visible = false;
  sk.frustumCulled = false;
  scene.add(sk);
  const gMat = glowMat();
  const VOLN = o.small ? 24 : 36;
  function start(to: View, ms: number, f: any = {}) {
    const from = { ...cur };
    let da = (to.az - from.az) % 360;
    if (da > 180) da -= 360;
    if (da < -180) da += 360;
    vel.az = vel.el = 0;
    if (ms <= 0) {
      Object.assign(cur, to);
      f.at?.(1, 1);
      f.mid?.();
      f.end?.();
      fly = null;
      touch();
      return;
    }
    fly = { from, to, da, ms, t0: 0, midDone: false, ...f };
    touch();
  }
  /** 받침의 상권 이름 — 글꼴이 늦게 오면 받은 뒤 한 번 더 새긴다 */
  function rename(name: string) {
    const c = city,
      put = () => {
        if (dead || city !== c) return;
        c.rename(name);
        touch();
      };
    if (name) document.fonts?.load(`700 20px ${SCENE_FONT}`, name).then(put, put);
  }
  function setHub(d: SceneDistrict, anim = false) {
    hub = d;
    if (city) {
      scene.remove(city.group, props.all);
      city.dispose();
      props.dispose();
    }
    if (hero) {
      scene.remove(hero.group);
      hero.dispose();
      hero = null;
      heroK = -1;
    }
    cutKs = [];
    city = buildCity(hub);
    BC = city.full.map((q: number[][]) => {
      let a = 1e9,
        b = 1e9,
        c = -1e9,
        d = -1e9;
      q.forEach((p) => {
        a = Math.min(a, p[0]);
        b = Math.min(b, p[1]);
        c = Math.max(c, p[0]);
        d = Math.max(d, p[1]);
      });
      return [(a + c) / 2, (b + d) / 2, Math.hypot(c - a, d - b) / 2];
    });
    props = buildProps(city, seedOf(d.file.id));
    scene.add(city.group, props.all);
    rename(d.name);
    season();
    tBox.value.set(city.plate[0], -city.plate[3], city.plate[2], -city.plate[1]);
    U.uBox.value.set(city.box[0], -city.box[3], city.box[2], -city.box[1]);
    U.uSpan.value = city.mask;
    U.uSpanB.value.set(city.box[0], -city.box[3], 1 / (city.box[2] - city.box[0]), 1 / (city.box[3] - city.box[1]));
    const c = cityC();
    view = "city";
    real = sky = 0;
    sunNow();
    r.bake("hub", [city.box[0], -city.box[3], city.box[2], -city.box[1]], 256, 12, 3.6, 4, VOLN);
    r.useVol("hub");
    focusShadow(new V3(c[0], 0, -c[1]), cityR() + 30);
    size();
    const h = homeView();
    if (anim) {
      Object.assign(cur, h, { az: h.az - 26, d: h.d * 1.12 });
      start(h, 1400);
    } else {
      Object.assign(cur, h);
      touch();
    }
    massing();
  }
  function toCity(anim = true) {
    if (view === "city" && !fly) {
      start(homeView(), anim ? 900 : 0);
      return;
    }
    const r0 = real,
      s0 = sky;
    view = "city";
    mode = "out";
    cutKs = [];
    city.setCut([]);
    start(homeView(), anim ? 1500 : 0, {
      at: (k: number) => {
        real = r0 * (1 - cl(k * 1.7, 0, 1));
        sky = s0 * (1 - cl(k * 1.5, 0, 1));
      },
      mid: () => {
        const c = cityC();
        focusShadow(new V3(c[0], 0, -c[1]), cityR() + 30);
        r.useVol("hub");
        city.hide(-1);
        city.setVac(() => true);
        if (hero) {
          scene.remove(hero.group);
          hero.dispose();
          hero = null;
          heroK = -1;
        }
        props.focus(0, 0, 0);
        season();
      },
    });
  }
  /** 건물로 내려간다 */
  function open(e: SceneBuilding, level: number, anim = true) {
    const k = e.k,
      same = heroB === e && heroK === k && view === "bld";
    lv = level;
    if (same) {
      if (mode === "in") setMode("in", level, anim);
      else {
        mark();
        touch();
      }
      return;
    }
    if (hero) {
      scene.remove(hero.group);
      hero.dispose();
      hero = null;
    }
    cutKs = [];
    city.setCut([]);
    heroK = k;
    mode = "out";
    city.hide(k);
    hero = buildHero(city, e, mats);
    heroB = e;
    marked = "";
    lv = floorOf(level);
    apK = 0;
    dress();
    {
      const gl = new Glow(),
        v1 = e.floors.find((q) => q.lv === 1)?.st ?? UNKNOWN_FLOOR;
      hero.edges.forEach((E: any) => {
        if (E.k === 2 && E.L > 1.7) gl.front(E.a, E.b, E.n, 6.5, v1 <= 1 ? [0.36, 0.42, 0.13] : [0.42, 0.31, 0.17]);
      });
      if (gl.p.length) hero.group.add(gl.mesh(gMat));
    }
    scene.add(hero.group);
    massing();
    props.focus(hero.mid[0], hero.mid[1], o.small ? 60 : 95, hero.shop);
    season();
    const f = new V3(hero.mid[0], hero.H * 0.4, -hero.mid[1]),
      rad = Math.max(118, hero.H * 1.3 + 60);
    r.bake("near", [f.x - 100, f.z - 100, f.x + 100, f.z + 100], 256, 12, Math.max(3.2, (hero.H * 1.15) / 12), 4, VOLN);
    r.dirtyShadow();
    const far = view === "city",
      to = bldView("out"),
      r0 = real,
      s0 = sky;
    view = "bld";
    const land = () => {
      focusShadow(f, rad);
      r.useVol("near");
    };
    if (!far) land();
    start(to, anim ? (far ? 2300 : 1300) : 0, {
      at: (q: number) => {
        real = plain ? 0 : Math.max(r0, cl(q * 2.2 - 0.25, 0, 1));
        sky = Math.max(s0, cl(q * 2.4 - 0.7, 0, 1));
      },
      mid: () => {
        if (far) land();
      },
      end: () => {
        recut();
        mirror();
      },
    });
    if (!anim) {
      real = plain ? 0 : 1;
      sky = 1;
    }
  }
  function setMode(m: Mode, level = lv, anim = true) {
    if (!hero) return;
    const was = mode;
    // 층별 보기에서 층만 바꾸면 테두리만 옮긴다 — 돌려 둔 시점을 처음 자리로 되돌리지 않는다
    if (m === was && m !== "in") {
      lv = floorOf(level);
      mark();
      touch();
      return;
    }
    mode = m;
    lv = floorOf(level);
    const a0 = apK,
      a1 = m === "apart" ? 1 : 0,
      s = step();
    if (m !== "apart" && was === "apart") {
      hero.apart(0, s);
      apK = 0;
    }
    dress();
    massing();
    if (m === "apart") hero.apart(0, s);
    cutKs = [-1];
    const to = bldView(m);
    recut(to);
    r.dirtyShadow();
    start(to, anim ? 900 : 0, {
      at: (q: number) => {
        if (m === "apart") {
          apK = mix(a0, a1, q);
          hero!.apart(apK, s);
          r.dirtyShadow();
        }
      },
      end: () => {
        recut();
        r.dirtyShadow();
      },
    });
  }
  /** 고른 층 쪽으로 — 보는 방향은 그대로 두고 그 층 높이로 옮긴다. `close` 면 그 층이 화면에 찰 만큼 다가간다 */
  function near(level: number, close = false) {
    if (!hero || view !== "bld" || mode === "in" || mode === "eye") return;
    if (fly) {
      // 층을 벌리는 중이면 끝난 뒤에 간다 — 여기서 갈아 끼우면 벌리다 만다
      const end = fly.end;
      fly.end = () => {
        end?.();
        near(level, close);
      };
      return;
    }
    const f = hero.floors.find((q) => q.lv === level);
    if (!f || (level < 0 && mode !== "apart")) return;
    const y = f.grp.position.y + f.h / 2,
      w = hero.radius * 2,
      home = bldView(mode),
      d = (w * 1.25) / (2 * Math.tan((cur.fov * RAD) / 2) * Math.min(1, aspect)) + w * 0.5;
    start(
      { ...cur, x: hero.mid[0], z: -hero.mid[1], y: close ? y : mix(home.y, y, 0.5), d: close ? d : Math.min(cur.d, Math.max(d * 1.25, home.d * 0.85)) },
      700,
      { end: recut },
    );
  }
  const season = () => {
    const w = day < 75 || day > 335;
    props?.season(w ? "bare" : "leaf");
    const a = day > 290 && day <= 335;
    LEAF.uLeafA.value.setRGB(...((a ? [0.42, 0.25, 0.03] : day < 120 ? [0.17, 0.27, 0.07] : [0.1, 0.19, 0.045]) as [number, number, number]));
    LEAF.uLeafB.value.setRGB(...((a ? [0.55, 0.36, 0.05] : day < 120 ? [0.27, 0.38, 0.11] : [0.19, 0.29, 0.07]) as [number, number, number]));
  };
  function setTime(d: number, h: number) {
    day = d;
    hour = h;
    if (!hub) return;
    season();
    sunNow();
    r.dirtyShadow();
    touch();
    clearTimeout(mt);
    mt = setTimeout(() => {
      if (view === "bld" && !fly) {
        r.realtime();
        mirror();
      }
    }, 260);
  }
  let mt: any = 0;
  /** 자료만 볼 때는 고른 건물도 외곽선과 높이, 빈 층만 남긴다 */
  function massing() {
    const n = nearOn || view === "city";
    city.solid.visible = city.cut.visible = n;
    props.all.visible = !plain && treesOn;
    if (!hero) return;
    const b = plain && n && (mode === "out" || mode === "eye");
    hero.group.visible = !b;
    city.hide(b ? -1 : heroK);
    vacs();
    mark();
  }
  function setPlain(v: boolean) {
    plain = v;
    U.uDet.value = v ? 0 : 1;
    if (view === "bld") real = v ? 0 : 1;
    massing();
    r.dirtyShadow();
    touch();
  }
  /** 가게 앞에 해가 드는 시각(분 단위, 10분 간격) */
  function sunHours(d: number, e?: SceneBuilding) {
    let p = hero?.shop,
      f = hero?.front,
      me = heroK;
    if (e) {
      const q = frontOf(city, e.k, e.road, e.front);
      f = q.dir;
      me = e.k;
      p = [q.mid[0] + f[0] * 1.5, q.mid[1] + f[1] * 1.5];
    }
    if (!p || !f) return { min: 0, at: [] as number[] };
    const at: number[] = [];
    for (let m = 300; m <= 1200; m += 10) {
      const s = solar(hub.file.o[0], hub.file.o[1], d, m / 60);
      if (s.el < 2) continue;
      const x = Math.sin(s.az * RAD),
        y = Math.cos(s.az * RAD);
      if (x * f[0] + y * f[1] < 0.03) continue;
      const tn = Math.tan(s.el * RAD),
        far = Math.min(520, 90 / tn);
      let hit = false;
      for (let k = 0; k < city.full.length && !hit; k++) {
        const q = city.full[k],
          h = city.fullH[k];
        if (k === me) continue;
        const c = BC[k],
          u = (c[0] - p[0]) * x + (c[1] - p[1]) * y;
        if (u < -c[2] || u > far + c[2] || Math.abs((c[0] - p[0]) * y - (c[1] - p[1]) * x) > c[2] + 1) continue;
        for (let i = 0; i < q.length; i++) {
          const a = q[i],
            b = q[(i + 1) % q.length],
            ex = b[0] - a[0],
            ey = b[1] - a[1],
            de = x * ey - y * ex;
          if (Math.abs(de) < 1e-9) continue;
          const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / de,
            w = ((a[0] - p[0]) * y - (a[1] - p[1]) * x) / de;
          if (t > 0.05 && w >= 0 && w <= 1 && 1.2 + t * tn < h) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) at.push(m);
    }
    return { min: at.length * 10, at };
  }
  /** 태양에서 벽의 한 점이 보이는가 */
  function clear(p: number[], y: number, x: number, z: number, tn: number, me: number) {
    const far = Math.min(420, 90 / tn);
    for (let k = 0; k < city.full.length; k++) {
      if (k === me) continue;
      const q = city.full[k],
        h = city.fullH[k],
        c = BC[k],
        u = (c[0] - p[0]) * x + (c[1] - p[1]) * z;
      if (u < -c[2] || u > far + c[2] || Math.abs((c[0] - p[0]) * z - (c[1] - p[1]) * x) > c[2] + 1) continue;
      for (let i = 0; i < q.length; i++) {
        const a = q[i],
          b = q[(i + 1) % q.length],
          ex = b[0] - a[0],
          ey = b[1] - a[1],
          de = x * ey - z * ex;
        if (Math.abs(de) < 1e-9) continue;
        const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / de,
          w = ((a[0] - p[0]) * z - (a[1] - p[1]) * x) / de;
        if (t > 0.05 && w >= 0 && w <= 1 && y + t * tn < h) return false;
      }
    }
    return true;
  }
  /** 자른 층의 바닥에 해가 가장 넓게 드는 시각 */
  function floorHour(e: SceneBuilding, level: number, d = day) {
    const k = e.k,
      r = city.rings[k],
      fa = e.above,
      y = ((city.fullH[k] || 12) / fa) * (level - 1) + 1.4,
      c = r.reduce((s: number[], p: number[]) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]),
      P = [c, ...r.map((p: number[]) => [mix(c[0], p[0], 0.6), mix(c[1], p[1], 0.6)])];
    let best = 13,
      bs = -9;
    for (let h = 9; h <= 16; h += 0.5) {
      const s = solar(hub.file.o[0], hub.file.o[1], d, h);
      if (s.el < 12) continue;
      const x = Math.sin(s.az * RAD),
        z = Math.cos(s.az * RAD),
        tn = Math.tan(s.el * RAD),
        sc = P.filter((p) => clear(p, y, x, z, tn, k)).length / P.length - Math.abs(h - 13.5) * 0.03;
      if (sc > bs) {
        bs = sc;
        best = h;
      }
    }
    return best;
  }
  /** 정면이나 옆면에 해가 가장 잘 드는 시각을 고른다 */
  function bestHour(e: SceneBuilding, d = day) {
    const k = e.k,
      q = frontOf(city, k, e.road, e.front),
      f = q.dir,
      r = city.rings[k],
      H = city.fullH[k] || 12,
      c = r.reduce((s: number[], p: number[]) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]),
      R = Math.max(...r.map((p: number[]) => Math.hypot(p[0] - c[0], p[1] - c[1])));
    let best = 13,
      bs = -9;
    for (let h = 8; h <= 17; h += 0.5) {
      const s = solar(hub.file.o[0], hub.file.o[1], d, h);
      if (s.el < 9) continue;
      const x = Math.sin(s.az * RAD),
        z = Math.cos(s.az * RAD),
        tn = Math.tan(s.el * RAD);
      let sc = -Math.abs(h - 13) * 0.012;
      [
        [f[0], f[1], 1],
        [-f[1], f[0], 0.6],
        [f[1], -f[0], 0.6],
      ].forEach(([nx, nz, w]) => {
        const dn = x * nx + z * nz;
        if (dn < 0.06) return;
        let vis = 0;
        for (const y of [2, H * 0.55, H - 0.6]) if (clear([c[0] + nx * R * 0.8, c[1] + nz * R * 0.8], y, x, z, tn, k)) vis++;
        sc += (w * Math.sqrt(dn) * vis) / 3;
      });
      if (sc > bs) {
        bs = sc;
        best = h;
      }
    }
    return best;
  }
  function size() {
    const w = el.clientWidth,
      h = el.clientHeight;
    if (!w || !h) return;
    aspect = w / h;
    if (r.size(w, h, pr)) touch();
  }
  /** 창 크기가 바뀌면 지금 보기의 구도를 다시 잡는다. 날아가는 중이면 도착점만 고친다 */
  const ro = new ResizeObserver(() => {
    const a = aspect;
    size();
    if (Math.abs(a - aspect) >= 0.02) reframe();
  });
  function reframe() {
    if (!hub) return;
    const to = view === "city" ? homeView() : hero ? bldView(mode) : { ...cur };
    if (fly) {
      fly.to = to;
      let da = (to.az - fly.from.az) % 360;
      if (da > 180) da -= 360;
      if (da < -180) da += 360;
      fly.da = da;
      touch();
    } else {
      start(to, 0);
      if (view === "bld") recut();
    }
  }
  ro.observe(el);
  function draw() {
    put();
    look();
    r.realtime();
    r.present();
  }
  const baseExpo = () => {
    const e = st.el,
      T = [-14, -5, 1.5, 11, 30, 62],
      E = [1.9, 1.75, 1.25, 1.0, 0.94, 0.9];
    let i = 0;
    while (i < 4 && e > T[i + 1]) i++;
    return mix(E[i], E[i + 1], cl((e - T[i]) / (T[i + 1] - T[i]), 0, 1));
  };
  function tick(t: number) {
    raf = 0;
    if (dead) return;
    const dt = Math.min(60, t - last || 16);
    last = t;
    let move = dirty;
    dirty = false;
    if (fly) {
      fly.t0 ||= t;
      const k = cl((t - fly.t0) / fly.ms, 0, 1),
        q = ease(k),
        a = fly.from,
        b = fly.to;
      cur.d = Math.exp(mix(Math.log(a.d), Math.log(b.d), q));
      const qp = a.d / b.d > 4 || b.d / a.d > 4 ? cl(q * 1.18, 0, 1) : q;
      cur.x = mix(a.x, b.x, qp);
      cur.y = mix(a.y, b.y, qp);
      cur.z = mix(a.z, b.z, qp);
      cur.az = a.az + fly.da * q;
      cur.el = mix(a.el, b.el, q);
      cur.fov = mix(a.fov, b.fov, q);
      fly.at?.(q, k);
      if (k > 0.5 && !fly.midDone) {
        fly.midDone = true;
        fly.mid?.();
      }
      if (k >= 1) {
        const f = fly;
        fly = null;
        if (!f.midDone) f.mid?.();
        f.end?.();
      }
      move = true;
    } else if (Math.abs(vel.az) + Math.abs(vel.el) > 0.02 && !drag) {
      cur.az += vel.az;
      cur.el = cl(cur.el + vel.el, lim().e0, lim().e1);
      vel.az *= 0.9;
      vel.el *= 0.9;
      move = true;
      if (Math.abs(vel.az) + Math.abs(vel.el) <= 0.02) recut();
    }
    if (move) {
      st.n = 0;
      settle = t;
      draw();
      on.frame?.();
      if (dt > 42) {
        if (auto && ++slow > 14 && pr > 0.75) {
          pr = Math.max(0.75, pr * 0.8);
          slow = 0;
          size();
          on.slow?.();
        }
      } else slow = Math.max(0, slow - 1);
      wake();
      return;
    }
    if (t - settle < 90) {
      wake();
      return;
    }
    if (st.n < st.max) {
      put();
      look();
      const t1 = performance.now();
      do {
        r.sample();
      } while (st.n < st.max && st.n < 4 && performance.now() - t1 < 8);
      r.present();
      wake();
      if (st.n >= st.max) {
        idle.splice(0).forEach((f) => f());
      }
      return;
    }
    if (!warmed && view === "city" && hub?.vac.length) {
      warmed = true;
      setTimeout(() => {
        if (dead || view !== "city") return;
        const h = buildHero(city, hub.vac[0], mats),
          g = new THREE.Group();
        g.add(h.group, props.probe());
        r.warm(g).then(() => h.dispose());
      }, 60);
    }
    idle.splice(0).forEach((f) => f());
  }
  let settle = 0;
  // ── 손으로 움직이기 ──
  const lim = () =>
    view === "city"
      ? { e0: 18, e1: 88, d0: 160, d1: homeView().d * 1.35 }
      : mode === "eye"
        ? { e0: -14, e1: 12, d0: cur.d, d1: cur.d }
        : { e0: 5, e1: 86, d0: 14, d1: Math.max(320, (hero?.H ?? 0) * 6) };
  let drag: any = null,
    tap = { t: 0, x: 0, y: 0 };
  const pts = new Map<number, number[]>(),
    C = R.domElement;
  C.tabIndex = 0;
  C.setAttribute("role", "application");
  const pan = (dx: number, dy: number) => {
    const s = (2 * cur.d * Math.tan((cur.fov * RAD) / 2)) / el.clientHeight,
      a = cur.az * RAD,
      ce = Math.max(0.35, Math.sin(cur.el * RAD));
    cur.x += (-Math.cos(a) * -dx - (Math.sin(a) * dy) / ce) * s * -1 * -1;
    cur.z += (-Math.sin(a) * -dx * -1 * -1 + (Math.cos(a) * dy) / ce) * s * -1 * -1;
    const B = city.box;
    cur.x = cl(cur.x, B[0], B[2]);
    cur.z = cl(cur.z, -B[3], -B[1]);
  };
  const zoom = (f: number) => {
    const l = lim();
    if (mode === "eye" && view === "bld") {
      cur.fov = cl(cur.fov * f, 24, 74);
    } else cur.d = cl(cur.d * f, l.d0, l.d1);
    touch();
  };
  const ev: [string, any, any?][] = [
    [
      "pointerdown",
      (e: PointerEvent) => {
        C.setPointerCapture(e.pointerId);
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, pan: e.button === 2 || e.shiftKey, moved: false };
        if (fly && !fly.hold) {
          const f = fly;
          if (!f.midDone) f.mid?.();
          if (f.at) f.at(1, 1);
          f.end?.();
          if (f.at || f.mid) Object.assign(cur, f.to);
          fly = null;
        }
        vel.az = vel.el = 0;
      },
    ],
    [
      "pointermove",
      (e: PointerEvent) => {
        if (!drag || !pts.has(e.pointerId)) {
          hover(e);
          return;
        }
        const p = pts.get(e.pointerId)!,
          dx = e.clientX - p[0],
          dy = e.clientY - p[1];
        if (pts.size === 2) {
          const [a, b] = [...pts.values()],
            d0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
          pts.set(e.pointerId, [e.clientX, e.clientY]);
          const [c, d] = [...pts.values()];
          zoomAt(d0 / Math.max(10, Math.hypot(c[0] - d[0], c[1] - d[1])), (c[0] + d[0]) / 2, (c[1] + d[1]) / 2);
          pan(dx / 2, dy / 2);
          drag.moved = true;
          touch();
          return;
        }
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 4) {
          if (!drag.moved) on.hover?.(null, 0, 0);
          drag.moved = true;
        }
        if (!drag.moved) return;
        if (drag.pan) pan(dx, dy);
        else {
          const l = lim(),
            k = mode === "eye" && view === "bld" ? -0.12 : 0.26;
          vel.az = dx * k * (mode === "eye" && view === "bld" ? -1 : 1);
          vel.el = dy * k * 0.75;
          cur.az += vel.az;
          cur.el = cl(cur.el + vel.el, l.e0, l.e1);
        }
        touch();
      },
    ],
    [
      "pointerup",
      (e: PointerEvent) => {
        pts.delete(e.pointerId);
        const b = C.getBoundingClientRect();
        if (drag && !drag.moved && !pts.size && !on.tap?.(e.clientX - b.left, e.clientY - b.top)) {
          const h = pick(e),
            t = performance.now(),
            twice = t - tap.t < 380 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8;
          tap = { t: twice ? 0 : t, x: e.clientX, y: e.clientY };
          if (h.k >= 0) on.pick?.(h, twice);
        }
        if (!pts.size) {
          const d = drag;
          drag = null;
          if (d?.moved) {
            recut();
            touch();
          }
        }
      },
    ],
    [
      "pointercancel",
      (e: PointerEvent) => {
        pts.delete(e.pointerId);
        if (!pts.size) drag = null;
      },
    ],
    ["pointerleave", () => on.hover?.(null, 0, 0)],
    [
      "wheel",
      (e: WheelEvent) => {
        e.preventDefault();
        zoomAt(Math.exp(cl(e.deltaY, -120, 120) * 0.0016), e.clientX, e.clientY);
        clearTimeout(wt);
        wt = setTimeout(recut, 180);
      },
      { passive: false },
    ],
    ["contextmenu", (e: Event) => e.preventDefault()],
    [
      "keydown",
      (e: KeyboardEvent) => {
        if (!keys || !city) return;
        const l = lim(),
          k = e.key;
        if (k === "ArrowLeft") cur.az -= 12;
        else if (k === "ArrowRight") cur.az += 12;
        else if (k === "ArrowUp") cur.el = cl(cur.el + 6, l.e0, l.e1);
        else if (k === "ArrowDown") cur.el = cl(cur.el - 6, l.e0, l.e1);
        else if (k === "+" || k === "=") zoom(0.85);
        else if (k === "-") zoom(1.18);
        else return;
        e.preventDefault();
        recut();
        touch();
      },
    ],
  ];
  let wt: any = 0;
  ev.forEach(([n, f, p]) => C.addEventListener(n, f, p));
  const ray = new THREE.Raycaster(),
    pt = new THREE.Vector2();
  /** 화면의 한 점으로 쏘는 광선 */
  function rayAt(clientX: number, clientY: number) {
    const b = C.getBoundingClientRect();
    pt.set(((clientX - b.left) / b.width) * 2 - 1, (-(clientY - b.top) / b.height) * 2 + 1);
    put();
    cam.updateProjectionMatrix();
    ray.setFromCamera(pt, cam);
    return ray.ray;
  }
  /** 휠 · 두 손가락 확대 — 상권 전경에서는 가리키는 곳을 향해. 건물 화면과 ± 단추 · 키는 종전대로 가운데를 향한다 */
  function zoomAt(f: number, clientX: number, clientY: number) {
    if (view !== "city") return zoom(f);
    const l = lim(),
      to = cl(cur.d * f, l.d0, l.d1);
    if (to === cur.d) return;
    const { origin: O, direction: v } = rayAt(clientX, clientY),
      t = (cur.y - O.y) / v.y;
    // 하늘 · 지평선 가까이를 가리키면 멀리 튄다 — 그때는 가운데를 향한다
    if (t > 0 && t < cur.d * 4) Object.assign(cur, anchoredTarget(cur, { x: O.x + v.x * t, z: O.z + v.z * t }, to / cur.d, city.box));
    cur.d = to;
    touch();
  }
  /** 화면의 한 점이 가리키는 상가 건물 */
  function pick(e: { clientX: number; clientY: number }): Hit {
    const { origin: O, direction: d } = rayAt(e.clientX, e.clientY);
    let bt = 1e9,
      bk = -1;
    // 층을 벌리거나 실내를 볼 때는 고른 건물이 제 높이로 서 있지 않다 — 층마다 따로 맞춰 본다
    if (hero && view === "bld" && (mode === "apart" || mode === "in")) {
      const f = pickFloor(O, d);
      if (f) return { k: heroK, lv: f };
    }
    for (let k = 0; k < city.full.length; k++) {
      if (cutKs.includes(k) || (k === heroK && mode === "in")) continue;
      const q = city.full[k],
        h = city.fullH[k] + (city.nB > k ? 0.6 : 0),
        tt = (h - O.y) / d.y,
        hx = O.x + d.x * tt,
        hy = -(O.z + d.z * tt);
      if (tt > 0 && tt < bt && pointInRing(q as any, [hx, hy] as any)) {
        bt = tt;
        bk = k;
      }
      const dx = d.x,
        dy = -d.z,
        c = BC[k],
        px = c[0] - O.x,
        py = c[1] + O.z,
        L = Math.hypot(dx, dy) || 1e-6;
      if (Math.abs(px * dy - py * dx) / L > c[2] + 1) continue;
      for (let i = 0; i < q.length; i++) {
        const a = q[i],
          z = q[(i + 1) % q.length],
          ex = z[0] - a[0],
          ey = z[1] - a[1],
          de = dx * ey - dy * ex;
        if (Math.abs(de) < 1e-9) continue;
        const t = ((a[0] - O.x) * ey - (a[1] + O.z) * ex) / de,
          u = ((a[0] - O.x) * dy - (a[1] + O.z) * dx) / de,
          y = O.y + d.y * t;
        if (t > 0 && t < bt && u >= 0 && u <= 1 && y >= 0 && y <= h) {
          bt = t;
          bk = k;
        }
      }
    }
    if (bk >= city.nB) bk = -1;
    if (bk < 0 || bk !== heroK || !hero) return { k: bk, lv: null };
    const y = O.y + d.y * bt,
      top = hero.floors[hero.floors.length - 1].lv;
    return { k: bk, lv: cl(Math.floor(y / hero.fh) + 1, 1, top) };
  }
  /** 벌린 층이나 자른 층에서 빛줄기가 처음 닿는 층 */
  function pickFloor(O: THREE.Vector3, d: THREE.Vector3) {
    let best = 1e9,
      lvl = 0;
    const q = hero!.ring;
    for (const f of hero!.floors) {
      if (!f.grp.visible) continue;
      const y0 = f.grp.position.y,
        y1 = y0 + (mode === "in" && f.lv !== lv ? f.h : CUT),
        lay = (y0 - O.y) / d.y;
      if (lay > 0 && lay < best && pointInRing(q as any, [O.x + d.x * lay, -(O.z + d.z * lay)] as any)) {
        best = lay;
        lvl = f.lv;
      }
      for (let i = 0; i < q.length; i++) {
        const a = q[i],
          z = q[(i + 1) % q.length],
          ex = z[0] - a[0],
          ey = z[1] - a[1],
          de = d.x * ey + d.z * ex;
        if (Math.abs(de) < 1e-9) continue;
        const t = ((a[0] - O.x) * ey - (a[1] + O.z) * ex) / de,
          u = ((a[0] - O.x) * -d.z - (a[1] + O.z) * d.x) / de,
          y = O.y + d.y * t;
        if (t > 0 && t < best && u >= 0 && u <= 1 && y >= y0 && y <= y1) {
          best = t;
          lvl = f.lv;
        }
      }
    }
    return lvl;
  }
  const hover = (e: PointerEvent) => {
    if (e.pointerType === "touch" || fly || !city) return;
    const h = pick(e);
    // 커서를 먼저 정한다 — 빌린 자리가 고른 건물에만 손가락을 띄우고 싶으면 hover 에서 고친다
    C.style.cursor = h.k >= 0 ? "pointer" : "grab";
    const b = C.getBoundingClientRect();
    on.hover?.(h.k >= 0 ? h : null, e.clientX - b.left, e.clientY - b.top);
  };
  /** 고도 m 자리(동, 북)를 화면 좌표로 */
  const v3 = new V3();
  const project = (x: number, y: number, h: number) => {
    v3.set(x, h, -y).project(cam);
    return {
      x: ((v3.x + 1) / 2) * el.clientWidth,
      y: ((1 - v3.y) / 2) * el.clientHeight,
      ok: v3.z < 1 && v3.z > -1 && Math.abs(v3.x) < 1.02 && Math.abs(v3.y) < 1.02,
      /** 화면 밖이어도 카메라 앞에는 있다 */
      ahead: v3.z < 1 && v3.z > -1,
    };
  };
  R.domElement.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    if (!dead) on.lost?.();
  });
  return {
    /** 그림판을 다른 자리로 옮긴다 — 화면(도시 · 건물 · 층)이 바뀌어도 WebGL 과 모형을 다시 만들지 않는다 */
    mount(to: HTMLElement, ev: EngineEvents, useKeys = true) {
      on = ev;
      keys = useKeys;
      if (to !== el || C.parentElement !== to) {
        ro.unobserve(el);
        el = to;
        to.appendChild(C);
        ro.observe(to);
      }
      // 키를 받지 않는 자리에서는 초점도 받지 않는다 — 눌렀을 때 초점이 감싼 자리로 간다
      if (useKeys) C.tabIndex = 0;
      else C.removeAttribute("tabindex");
      const a = aspect;
      size();
      if (Math.abs(a - aspect) >= 0.02) reframe();
      touch();
    },
    /** 위 · 아래에서 단추가 가리는 폭(px) */
    inset(top: number, bottom: number) {
      if (over[0] === top && over[1] === bottom) return;
      over = [top, bottom];
      reframe();
    },
    canvas: C,
    setPage: (c: string) => {
      setPage(c);
      touch();
    },
    setHub,
    rename: (name: string) => {
      city?.rename(name);
      rename(name);
    },
    toCity,
    open,
    near,
    setMode,
    setTime,
    bestHour,
    floorHour,
    get day() {
      return day;
    },
    get hour() {
      return hour;
    },
    setPlain,
    sunHours,
    project,
    zoom: (f: number) => {
      zoom(f);
      recut();
    },
    home: () => start(view === "city" ? homeView() : bldView(mode), 700, { end: recut }),
    /** 상권의 한 자리(동, 북)로 다가간다 — 보는 방향은 그대로 두고 1m 가 `px` 만큼 보이게 */
    closeIn: (x: number, y: number, px: number, anim = true) => {
      if (view !== "city") return;
      const l = lim();
      start({ ...cur, x, y: 0, z: -y, d: cl(1 / (px * U.uPx.value), l.d0, l.d1) }, anim ? 800 : 0);
    },
    /** 보는 자리에서 1m 가 몇 px 인가 */
    get scale() {
      return 1 / (U.uPx.value * cur.d);
    },
    get view() {
      return view;
    },
    get district() {
      return hub;
    },
    get heroK() {
      return heroK;
    },
    get building() {
      return view === "bld" ? heroB : null;
    },
    /** 돌리기 · 기울이기(도) */
    turn(az: number, tilt = 0) {
      const l = lim();
      cur.az += az;
      cur.el = cl(cur.el + tilt, l.e0, l.e1);
      recut();
      touch();
    },
    /** 확대 · 축소 한계에 닿았는가 */
    get reach() {
      const l = lim();
      return { near: cur.d <= l.d0 * 1.01, far: cur.d >= l.d1 * 0.99 };
    },
    /** 카메라에서 그 점이 건물에 가리지 않고 보이는가 */
    sees: (x: number, y: number, h: number) => blockers(camP(cur), [[x, y, h]], undefined, mode === "out" || mode === "apart").every((k) => cutKs.includes(k)),
    /** 실내와 층별 보기에서 벽을 자르는 높이(m) */
    cutAt: CUT,
    /** 화질 — auto 면 느릴 때 스스로 해상도를 낮춘다 */
    quality(ratio: number, samples: number, selfTune: boolean) {
      auto = selfTune;
      pr = Math.min(ratio, 2);
      slow = 0;
      st.max = samples;
      st.n = 0;
      size();
      touch();
    },
    /** 고른 층 테두리 */
    marks(v: boolean) {
      markOn = v;
      mark();
      touch();
    },
    /** 주변 건물 · 나무와 거리 물건을 켜고 끈다(고른 건물은 그대로) */
    show(near: boolean, trees: boolean) {
      nearOn = near;
      treesOn = trees;
      massing();
      r.dirtyShadow();
      touch();
    },
    /** 길을 켜고 끈다 — 끄면 차도 · 보도 · 노면 표시가 땅과 같아진다 */
    roads(v: boolean) {
      U.uRoad.value = v ? 1 : 0;
      touch();
    },
    get mode() {
      return mode;
    },
    get lv() {
      return lv;
    },
    get hero() {
      return hero;
    },
    get city() {
      return city;
    },
    get props() {
      return props;
    },
    get cur() {
      return cur;
    },
    get busy() {
      return !!fly || dirty || st.n < st.max;
    },
    get cut() {
      return cutKs;
    },
    get night() {
      return night;
    },
    get apart() {
      return apK;
    },
    step,
    st,
    r,
    touch,
    set max(n: number) {
      st.max = n;
      st.n = Math.min(st.n, n);
      touch();
    },
    ready: () =>
      new Promise<void>((q) => {
        if (!fly && !dirty && st.n >= st.max) q();
        else {
          idle.push(q);
          wake();
        }
      }),
    /** 지금 화면을 그림판에 다시 올린다 — 바로 이어서 `canvas` 를 베껴 갈 때 */
    present() {
      put();
      look();
      r.present();
    },
    north: () => -cur.az + 180,
    /** 북쪽을 위로 */
    faceNorth: () => start({ ...cur, az: 180 }, 500, { end: recut }),
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      city?.dispose();
      props?.dispose();
      hero?.dispose();
      r.dispose();
    },
  };
}
