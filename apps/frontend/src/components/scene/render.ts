/** 빛, 하늘빛 가림 부피, 누적 렌더, 화면 합성 */
import { THREE, U, LIB } from "./core";
const { Vector3, Vector4, Color } = THREE;
const RAD = Math.PI / 180;
/** 해 높이에 따른 빛 — 계산한 해 위치에 맞춰 쓰는 표현용 값 */
const T = [-14, -5, 1.5, 11, 30, 62];
const SUN_E = [0, 0, 1.5, 3.7, 4.7, 5.0],
  SUN_C = [
    [1, 0.4, 0.2],
    [1, 0.42, 0.2],
    [1, 0.58, 0.33],
    [1, 0.85, 0.68],
    [1, 0.945, 0.87],
    [1, 0.96, 0.9],
  ];
const ZEN = [
    [0.012, 0.017, 0.036],
    [0.05, 0.072, 0.16],
    [0.15, 0.2, 0.34],
    [0.2, 0.29, 0.47],
    [0.2, 0.33, 0.55],
    [0.19, 0.34, 0.6],
  ],
  HOR = [
    [0.03, 0.034, 0.05],
    [0.3, 0.22, 0.235],
    [0.72, 0.53, 0.4],
    [0.8, 0.74, 0.66],
    [0.76, 0.81, 0.84],
    [0.74, 0.81, 0.87],
  ];
const EXPO = [1.9, 1.7, 1.3, 1.12, 1.02, 0.98],
  NIGHT = [1, 0.92, 0.5, 0.08, 0, 0];
const at = (a: any[], e: number) => {
  let i = 0;
  while (i < T.length - 2 && e > T[i + 1]) i++;
  const k = Math.max(0, Math.min(1, (e - T[i]) / (T[i + 1] - T[i])));
  const p = a[i],
    q = a[i + 1];
  return Array.isArray(p) ? p.map((v: number, j: number) => v + (q[j] - v) * k) : p + (q - p) * k;
};
const hal = (i: number, b: number) => {
  let f = 1,
    r = 0;
  i++;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};
const VS = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";

export function createRenderer(el: HTMLElement, o: { pr?: number; samples?: number }) {
  const R = new THREE.WebGLRenderer({ antialias: false, alpha: false, stencil: false, powerPreference: "high-performance" });
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFSoftShadowMap;
  R.shadowMap.autoUpdate = false;
  R.toneMapping = THREE.NoToneMapping;
  R.outputColorSpace = THREE.LinearSRGBColorSpace;
  R.autoClear = false;
  R.setClearColor(0, 0);
  R.info.autoReset = false;
  el.appendChild(R.domElement);
  Object.assign(R.domElement.style, { display: "block", touchAction: "none", width: "100%", height: "100%" });
  const f32 = !!R.extensions.get("EXT_color_buffer_float");
  R.extensions.get("OES_texture_float_linear");
  R.extensions.get("EXT_float_blend");
  const scene = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(32, 1, 1, 4000);
  const sun = new THREE.DirectionalLight(0xffffff, 1),
    dif = new THREE.DirectionalLight(0xffffff, 0);
  for (const [l, s] of [
    [sun, 4096],
    [dif, 1536],
  ] as [THREE.DirectionalLight, number][]) {
    l.castShadow = true;
    l.shadow.mapSize.set(s, s);
    l.shadow.bias = -0.0005;
    l.shadow.normalBias = 0.05;
    l.shadow.autoUpdate = false;
    scene.add(l, l.target);
  }
  // ── 하늘 ──
  const skyM = new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 d;${LIB}void main(){vec3 n=normalize(d);vec3 c=skyCol(n);if(n.y>0.){vec2 q=n.xz/(n.y+.18);float f=smoothstep(.5,.78,fbm(q*1.3+3.));c=mix(c,uHor*1.18,f*.42*smoothstep(0.,.25,n.y));}else c=mix(uHor*.8,uGndC*.32+uHor*.05,smoothstep(0.,-.18,n.y));gl_FragColor=vec4(min(c,vec3(9.)),1.);}`,
  });
  const skyS = new THREE.Scene();
  skyS.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), skyM));
  const pm = new THREE.PMREMGenerator(R);
  let env: THREE.WebGLRenderTarget | null = null;
  const refreshEnv = () => {
    const e = pm.fromScene(skyS, 0, 0.1, 100);
    scene.environment = e.texture;
    env?.dispose();
    env = e;
  };
  // ── 하늘빛 가림 부피 ──
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)),
    qs = new THREE.Scene(),
    qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false;
  qs.add(quad);
  const pass = (m: THREE.Material, t: THREE.WebGLRenderTarget | null) => {
    quad.material = m;
    R.setRenderTarget(t);
    R.render(qs, qc);
  };
  const ft = {
      type: f32 ? THREE.FloatType : THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
    } as any,
    hf = { ...ft, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const volM = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms: {
      tD: { value: null },
      m: { value: new THREE.Matrix4() },
      d: { value: new Vector3() },
      w: { value: 0 },
      A: { value: new Vector4() },
      B: { value: new Vector4() },
      C: { value: new Vector4() },
      j: { value: new Vector3() },
    },
    vertexShader: VS,
    fragmentShader: `#include <packing>\nvarying vec2 vUv;uniform sampler2D tD;uniform mat4 m;uniform vec3 d,j;uniform float w;uniform vec4 A,B,C;void main(){vec2 px=vUv/C.yz;vec2 t=floor(px/C.x);vec2 u=(px-t*C.x-.5)/(C.x-1.);float l=t.y*B.z+t.x;vec3 p=vec3(A.x+u.x/A.z,(l+.5)/B.y,A.y+u.y/A.w)+j;vec4 s=m*vec4(p,1.);vec3 q=s.xyz/s.w;float v=1.;if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.&&q.z<1.){v=step(q.z-.0008,unpackRGBAToDepth(texture2D(tD,q.xy)));}gl_FragColor=vec4(v,v*d)*w;}`,
  });
  const dilM = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { t: { value: null }, C: { value: new Vector4() } },
    vertexShader: VS,
    fragmentShader: `varying vec2 vUv;uniform sampler2D t;uniform vec4 C;void main(){vec4 c=texture2D(t,vUv);if(c.x>.12){gl_FragColor=c;return;}vec2 px=vUv/C.yz,b=floor(px/C.x)*C.x;vec4 s=vec4(0.);float n=0.;for(int i=-1;i<2;i++)for(int k=-1;k<2;k++){vec2 q=clamp(px+vec2(i,k),b+.5,b+C.x-.5);vec4 z=texture2D(t,q*C.yz);if(z.x>.12){s+=z;n+=1.;}}gl_FragColor=n>0.?s/n:c;}`,
  });
  const nul = new THREE.WebGLRenderTarget(1, 1),
    nc = new THREE.PerspectiveCamera(1, 1, 0.1, 1);
  nc.position.set(0, 9e4, 0);
  nc.lookAt(0, 1e5, 1);
  nc.updateMatrixWorld();
  type Vol = { rt: THREE.WebGLRenderTarget; A: THREE.Vector4; B: THREE.Vector4; C: THREE.Vector4 };
  const vols: Record<string, Vol> = {};
  const setDir = (l: THREE.DirectionalLight, d: THREE.Vector3, f: THREE.Vector3, r: number) => {
    l.target.position.copy(f);
    l.position.copy(f).addScaledVector(d, r * 2.2 + 60);
    l.target.updateMatrixWorld();
    l.updateMatrixWorld();
    const c = l.shadow.camera;
    if (c.right !== r) {
      c.left = c.bottom = -r;
      c.right = c.top = r;
      c.near = 1;
      c.far = r * 4.4 + 140;
      c.updateProjectionMatrix();
    }
  };
  function bake(key: string, box: number[], res: number, layers: number, lh: number, tx: number, n: number) {
    const ty = Math.ceil(layers / tx),
      sx = box[2] - box[0],
      sz = box[3] - box[1],
      mk = () => new THREE.WebGLRenderTarget(res * tx, res * ty, hf);
    const A = new Vector4(box[0], box[1], 1 / sx, 1 / sz),
      B = new Vector4(layers, 1 / lh, tx, ty),
      C = new Vector4(res, 1 / (res * tx), 1 / (res * ty), (Math.max(sx, sz) / res) * 0.9);
    let a = mk(),
      b = mk();
    R.setRenderTarget(a);
    R.clear();
    const f = new Vector3((box[0] + box[2]) / 2, 8, (box[1] + box[3]) / 2),
      rr = Math.hypot(sx, sz) / 2 + 20,
      d = new Vector3();
    volM.uniforms.A.value = A;
    volM.uniforms.B.value = B;
    volM.uniforms.C.value = C;
    for (let i = 0; i < n; i++) {
      const y = (i + 0.5) / n,
        ph = i * 2.399963,
        s = Math.sqrt(1 - y * y);
      d.set(Math.cos(ph) * s, Math.max(y, 0.02), Math.sin(ph) * s).normalize();
      setDir(dif, d, f, rr);
      dif.shadow.needsUpdate = true;
      sun.shadow.needsUpdate = false;
      R.shadowMap.needsUpdate = true;
      R.setRenderTarget(nul);
      R.render(scene, nc);
      volM.uniforms.tD.value = dif.shadow.map!.texture;
      volM.uniforms.m.value.copy(dif.shadow.matrix);
      volM.uniforms.d.value.copy(d);
      volM.uniforms.w.value = (2 * Math.PI) / n;
      volM.uniforms.j.value.set(((hal(i, 2) - 0.5) * sx) / res, (hal(i, 3) - 0.5) * lh, ((hal(i, 5) - 0.5) * sz) / res);
      pass(volM, a);
    }
    for (let i = 0; i < 6; i++) {
      dilM.uniforms.t.value = a.texture;
      dilM.uniforms.C.value = C;
      pass(dilM, b);
      [a, b] = [b, a];
    }
    b.dispose();
    vols[key]?.rt.dispose();
    vols[key] = { rt: a, A, B, C };
  }
  const useVol = (k: string) => {
    const v = vols[k];
    if (!v) return;
    U.uVol.value = v.rt.texture;
    U.uVolA.value = v.A;
    U.uVolB.value = v.B;
    U.uVolC.value = v.C;
  };
  // ── 합성 ──
  const comp = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      ...U,
      tR: { value: null },
      tA: { value: null },
      tB: { value: null },
      mixA: { value: 0 },
      ex: { value: 0.97 },
      page: { value: new Color("#f3f3ee") },
      sky: { value: 0 },
      iv: { value: new THREE.Matrix4() },
      cp: { value: new Vector3() },
      vig: { value: 0.12 },
      blm: { value: 0.05 },
      sat: { value: 1.12 },
      con: { value: 1.14 },
      seed: { value: 0 },
      tm: { value: 1 },
    },
    vertexShader: VS,
    fragmentShader: `
varying vec2 vUv;${LIB}uniform sampler2D tR,tA,tB;uniform float mixA,ex,sky,tm,vig,blm,sat,con,seed;uniform vec3 page,cp;uniform mat4 iv;
vec3 agx(vec3 v){const mat3 m=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);v=m*max(v,vec3(1e-6));v=(clamp(log2(v),-12.47393,4.026069)+12.47393)/16.5;vec3 x2=v*v,x4=x2*x2;v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;
 float l=dot(v,vec3(.2126,.7152,.0722));v=pow(max(v,vec3(0.)),vec3(con));v=l*0.+dot(v,vec3(.2126,.7152,.0722))+sat*(v-dot(v,vec3(.2126,.7152,.0722)));
 const mat3 i=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);return clamp(i*v,0.,1.);}
vec3 neu(vec3 c){float l0=dot(c,vec3(.2126,.7152,.0722));c=max(l0+(c-l0)*sat,vec3(0.));float x=min(c.r,min(c.g,c.b)),o=x<.08?x-6.25*x*x:.04;c-=o*.6;c=pow(max(c,vec3(0.))/.42,vec3(con))*.42;float p=max(c.r,max(c.g,c.b));const float s=.62,d=.38;if(p>s){float n=1.-d*d/(p+d-s);c*=n/p;float g=1.-1./(.22*(p-n)+1.);c=mix(c,vec3(n),g);}return pow(clamp(c,0.,1.),vec3(1./2.2));}
vec3 tone(vec3 c){return tm>.5?neu(c):agx(c);}
void main(){vec4 r=texture2D(tR,vUv),a=texture2D(tA,vUv),c=mix(r,a,mixA);vec4 w=iv*vec4(vUv*2.-1.,1.,1.);vec3 d=normalize(w.xyz/w.w-cp);vec3 s=skyCol(d);if(d.y>0.){vec2 q=d.xz/(d.y+.18);s=mix(s,uHor*1.18,smoothstep(.5,.78,fbm(q*1.3+3.))*.42*smoothstep(0.,.25,d.y));}s=mix(s,uFogC,smoothstep(.10,-.01,d.y));
 vec3 h=c.rgb+max(0.,1.-c.a)*s*step(.001,sky);h+=texture2D(tB,vUv).rgb*blm;vec3 o=tone(h*ex);
 float al=clamp(c.a,-.2,1.);vec3 pg=page*(1.-max(al,0.));vec3 op=c.a>.999?o:mix(page*(1.-clamp(c.a,0.,1.)),tone(c.rgb/max(c.a,1e-3)*ex),step(.001,dot(c.rgb,vec3(1.)))*clamp(c.a,0.,1.));
 if(sky<.999){vec3 pp=dot(c.rgb,vec3(1.))<1e-5?page*(1.-clamp(c.a,-.04,1.)):mix(page,o,clamp(c.a,0.,1.));o=mix(pp,o,sky);}
 vec2 v=vUv-.5;o*=1.-vig*sky*smoothstep(.18,.85,dot(v,v)*2.2);o+=(h12(gl_FragCoord.xy+seed*61.)-.5)/255.;gl_FragColor=vec4(o,1.);}`,
  });
  const brM = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { t: { value: null }, d: { value: new THREE.Vector2() }, th: { value: 1 } },
    vertexShader: VS,
    fragmentShader:
      "varying vec2 vUv;uniform sampler2D t;uniform vec2 d;uniform float th;void main(){vec3 s=vec3(0.);float w=0.;for(int i=-6;i<7;i++){float g=exp(-float(i*i)/14.);vec3 c=min(texture2D(t,vUv+d*float(i)).rgb,vec3(12.));if(th>0.)c*=smoothstep(th,th*2.2,max(c.r,max(c.g,c.b)));s+=c*g;w+=g;}gl_FragColor=vec4(s/w,1.);}",
  });
  const accM = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { a: { value: null }, b: { value: null }, k: { value: 1 } },
    vertexShader: VS,
    fragmentShader:
      "varying vec2 vUv;uniform sampler2D a,b;uniform float k;void main(){vec4 n=texture2D(b,vUv);n.rgb=min(n.rgb,vec3(14.));gl_FragColor=mix(texture2D(a,vUv),n,k);}",
  });
  let W = 2,
    H = 2,
    pr = 1,
    rt: any,
    rs: any,
    acc: any[] = [],
    bl: any[] = [];
  function size(w: number, h: number, p: number) {
    if (w === W && h === H && p === pr && rt) return false;
    W = w;
    H = h;
    pr = p;
    R.setPixelRatio(p);
    R.setSize(w, h, false);
    const x = Math.max(1, Math.round(w * p)),
      y = Math.max(1, Math.round(h * p));
    [rt, rs, ...acc, ...bl].forEach((t) => t?.dispose());
    rt = new THREE.WebGLRenderTarget(x, y, { type: THREE.HalfFloatType, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    rs = new THREE.WebGLRenderTarget(x, y, { type: THREE.HalfFloatType, samples: 0, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    acc = [0, 1].map(() => new THREE.WebGLRenderTarget(x, y, { ...ft, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
    if (f32 && !R.extensions.get("OES_texture_float_linear"))
      acc.forEach((a) => {
        a.texture.minFilter = a.texture.magFilter = THREE.NearestFilter;
      });
    bl = [0, 1].map(() => new THREE.WebGLRenderTarget(Math.max(1, x >> 2), Math.max(1, y >> 2), hf));
    return true;
  }
  const st = {
    n: 0,
    el: 40,
    az: 180,
    focus: new Vector3(),
    rad: 200,
    sunDir: new Vector3(0, 1, 0),
    expo: 1,
    sky: 0,
    lens: 0,
    fdist: 100,
    max: o.samples ?? 128,
    soft: 1.1,
    wb: 0.3,
    amb: 2.2,
    dk: 1,
  };
  const avg = new Color();
  /** 벽을 비추는 하늘빛 — 보이는 하늘보다 푸른 기를 덜고 조금 밝게(카메라 흰색 맞춤) */
  const skyJS = (y: number) => {
    const k = Math.pow(Math.max(y, 0), 0.45),
      h = U.uHor.value,
      z = U.uZen.value,
      c = [h.r + (z.r - h.r) * k, h.g + (z.g - h.g) * k, h.b + (z.b - h.b) * k],
      l = c[0] * 0.25 + c[1] * 0.6 + c[2] * 0.15;
    const nb = U.uNight.value,
      wb = st.wb + (0.9 - st.wb) * nb,
      am = st.amb * (1 - 0.42 * nb);
    return c.map((v) => (l + (v - l) * wb) * am);
  };
  function setSun(elv: number, azi: number) {
    st.el = elv;
    st.az = azi;
    const e = Math.max(elv, 0.5) * RAD,
      a = azi * RAD;
    st.sunDir.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    U.uSun.value.set(Math.sin(a) * Math.cos(elv * RAD), Math.sin(elv * RAD), -Math.cos(a) * Math.cos(elv * RAD)).normalize();
    const E = at(SUN_E, elv) as number,
      c = at(SUN_C, elv) as number[],
      z = at(ZEN, elv) as number[],
      h = at(HOR, elv) as number[];
    sun.color.setRGB(c[0], c[1], c[2]);
    sun.intensity = E;
    U.uSunC.value.setRGB(c[0] * E, c[1] * E, c[2] * E);
    U.uZen.value.setRGB(z[0], z[1], z[2]);
    U.uHor.value.setRGB(h[0], h[1], h[2]);
    U.uGlow.value.setRGB(c[0], c[1], c[2]).multiplyScalar(E * 0.16);
    U.uFogC.value.setRGB(h[0] * 0.92, h[1] * 0.92, h[2] * 0.92);
    U.uNight.value = at(NIGHT, elv);
    st.expo = at(EXPO, elv) as number;
    avg.setRGB(0, 0, 0);
    for (let i = 0; i < 32; i++) {
      const y = (i + 0.5) / 32,
        s = skyJS(y);
      avg.r += (s[0] * 2 * y) / 32;
      avg.g += (s[1] * 2 * y) / 32;
      avg.b += (s[2] * 2 * y) / 32;
    }
    U.uSkyC.value.copy(avg);
    const et = E * Math.max(0, Math.sin(elv * RAD));
    U.uGndC.value.setRGB((et * c[0] + Math.PI * avg.r) * 0.125, (et * c[1] + Math.PI * avg.g) * 0.118, (et * c[2] + Math.PI * avg.b) * 0.108);
    refreshEnv();
    st.n = 0;
    shadowDirty = true;
  }
  let shadowDirty = true;
  const J = new THREE.Matrix4(),
    P0 = new Vector3(),
    X = new Vector3(),
    Y = new Vector3(),
    D = new Vector3(),
    D2 = new Vector3();
  const draw = (t: any) => {
    R.setRenderTarget(t);
    R.clear();
    R.render(scene, cam);
  };
  function realtime() {
    if (shadowDirty) {
      setDir(sun, st.sunDir, st.focus, st.rad);
      sun.shadow.needsUpdate = true;
      dif.shadow.needsUpdate = !dif.shadow.map;
      R.shadowMap.needsUpdate = true;
      shadowDirty = false;
    }
    dif.intensity = 0;
    U.uAmb.value = st.dk;
    cam.updateProjectionMatrix();   // 무대가 옮겨 둔 중심(engine.inset)은 그대로 둔다 — 지우면 모형이 남은 자리 가운데에서 벗어난다
    cam.updateMatrixWorld();
    draw(rt);
    R.shadowMap.needsUpdate = false;
  }
  function sample() {
    const i = st.n,
      w = W * pr,
      h = H * pr,
      th = Math.sqrt(hal(i, 5)) * st.soft * RAD,
      ph = hal(i, 7) * 6.28318;
    X.set(st.sunDir.z, 0, -st.sunDir.x).normalize();
    Y.crossVectors(st.sunDir, X);
    D.copy(st.sunDir)
      .addScaledVector(X, Math.cos(ph) * th)
      .addScaledVector(Y, Math.sin(ph) * th)
      .normalize();
    setDir(sun, D, st.focus, st.rad);
    // 하늘 표본: 반은 고르게, 반은 위쪽에 많이
    const u = hal(i, 2),
      v = hal(i, 3) * 6.28318,
      y = Math.max(0.03, i % 2 ? u : Math.sqrt(u)),
      s = Math.sqrt(1 - y * y),
      pdf = 0.5 / 6.28318 + (0.5 * y) / Math.PI,
      L = skyJS(y);
    D2.set(Math.cos(v) * s, y, Math.sin(v) * s);
    setDir(dif, D2, st.focus, st.rad);
    dif.color.setRGB(L[0] / pdf, L[1] / pdf, L[2] / pdf);
    dif.intensity = st.dk;
    sun.shadow.needsUpdate = dif.shadow.needsUpdate = true;
    R.shadowMap.needsUpdate = true;
    U.uAmb.value = 0;
    cam.updateProjectionMatrix();
    J.copy(cam.projectionMatrix);
    P0.copy(cam.position);
    const jx = (hal(i, 11) + hal(i, 13) - 1) * 0.75,
      jy = (hal(i, 17) + hal(i, 19) - 1) * 0.75,
      e = cam.projectionMatrix.elements;
    e[8] += (jx * 2) / w;
    e[9] += (jy * 2) / h;
    if (st.lens > 0) {
      const r = Math.sqrt(hal(i, 23)) * st.lens,
        q = hal(i, 29) * 6.28318,
        lx = Math.cos(q) * r,
        ly = Math.sin(q) * r;
      cam.updateMatrixWorld();
      const m = cam.matrixWorld.elements;
      cam.position.x += m[0] * lx + m[4] * ly;
      cam.position.y += m[1] * lx + m[5] * ly;
      cam.position.z += m[2] * lx + m[6] * ly;
      e[8] -= (e[0] * lx) / st.fdist;
      e[9] -= (e[5] * ly) / st.fdist;
    }
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld();
    draw(rs);
    cam.position.copy(P0);
    cam.projectionMatrix.copy(J);
    cam.projectionMatrixInverse.copy(J).invert();
    cam.updateMatrixWorld();
    accM.uniforms.a.value = acc[1].texture;
    accM.uniforms.b.value = rs.texture;
    accM.uniforms.k.value = 1 / (i + 1);
    pass(accM, acc[0]);
    acc.reverse();
    st.n++;
    shadowDirty = true;
  }
  const present = () => {
    const k = Math.max(0, Math.min(1, (st.n - 5) / 26)),
      src = k > 0.5 ? acc[1] : rt;
    comp.uniforms.mixA.value = k * k * (3 - 2 * k);
    comp.uniforms.tR.value = rt.texture;
    comp.uniforms.tA.value = acc[1].texture;
    if (comp.uniforms.blm.value > 0) {
      brM.uniforms.t.value = src.texture;
      brM.uniforms.th.value = 1.5 / st.expo;
      brM.uniforms.d.value.set(3 / (W * pr), 0);
      pass(brM, bl[0]);
      brM.uniforms.t.value = bl[0].texture;
      brM.uniforms.th.value = 0;
      brM.uniforms.d.value.set(0, 5 / (H * pr));
      pass(brM, bl[1]);
      brM.uniforms.t.value = bl[1].texture;
      brM.uniforms.d.value.set(7 / (W * pr), 0);
      pass(brM, bl[0]);
      comp.uniforms.tB.value = bl[0].texture;
    }
    comp.uniforms.ex.value = st.expo;
    comp.uniforms.sky.value = st.sky;
    comp.uniforms.iv.value.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse);
    comp.uniforms.cp.value.copy(cam.position);
    comp.uniforms.seed.value = st.n % 7;
    pass(comp, null);
  };
  /** 아직 화면에 없는 것의 재질을 미리 준비한다. 실제로 그릴 때와 같은 대상에 맞춰야 다시 만들지 않는다 */
  const warm = async (g: THREE.Object3D) => {
    R.setRenderTarget(rt);
    try {
      const q = R.extensions.has("KHR_parallel_shader_compile") ? (R as any).compileAsync(g, cam, scene) : (R as any).compile(g, cam, scene);
      R.setRenderTarget(null);
      await q;
    } catch {
      R.setRenderTarget(null);
    }
  };
  return {
    warm,
    R,
    scene,
    cam,
    sun,
    dif,
    st,
    skyM,
    size,
    setSun,
    realtime,
    sample,
    present,
    bake,
    useVol,
    comp,
    refreshEnv,
    get dims() {
      return { W, H, pr };
    },
    dirtyShadow: () => {
      shadowDirty = true;
    },
    dispose() {
      [rt, rs, ...acc, ...bl, ...Object.values(vols).map((v) => v.rt), env].forEach((t: any) => t?.dispose());
      pm.dispose();
      R.dispose();
      R.domElement.remove();
    },
  };
}
/** 모형 아래 책상: 받침 둘레의 그늘만 화면 바탕색 위에 얹는다 */
export const tableMat = (box: { value: any }) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.ZeroFactor,
    uniforms: { ...U, uBox: box },
    vertexShader: "varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}",
    fragmentShader:
      "varying vec3 w;uniform vec4 uBox;uniform vec3 uSun;uniform float uReal,uNight;float bx(vec2 p,float r){vec2 c=(uBox.xy+uBox.zw)*.5,h=(uBox.zw-uBox.xy)*.5,d=abs(p-c)-h;return length(max(d,0.))+min(max(d.x,d.y),0.);}void main(){float s=bx(w.xz,0.);vec2 o=uSun.xz/max(uSun.y,.28)*16.;float q=bx(w.xz+o,0.);float a=.34*exp(-max(s,0.)/9.)+.16*exp(-max(s,0.)/70.)+.30*(1.-uNight)*smoothstep(7.,-7.,q);gl_FragColor=vec4(0.,0.,0.,clamp(a,0.,.8)*(1.-uReal));}",
  });
