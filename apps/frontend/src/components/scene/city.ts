/** 거점 하나를 도시 모형으로 — 상가 건물, 주변 건물, 땅, 길, 노면 표시 */
import { SCENE_FONT, type SceneBuilding, type SceneDistrict } from "@/lib/sceneGeo";
import { THREE, mat, Geo, VD, VD_F, VV, dec, rng, U, sarea } from "./core";
import { offsetRing, ringArea, pointInRing } from "@/lib/twinGeometry";
import { isDot, vacancyMarks, type VacancyMark } from "@/lib/vacancyMarks";
import { buildMarks, rangeMask } from "./marks";
export const WALLS = /* glsl */ `
/* 벽 무늬: 0 벽돌 1 석재 2 도장 3 금속 4 유리 5 콘크리트 */
vec3 wallTex(int st,vec2 p,vec2 fw,float sd,vec3 base,inout float ro,inout vec2 bm){
 float f=max(fw.x,fw.y);vec3 c=base;
 if(st==0){vec2 q=p/vec2(.215,.072);float r=floor(q.y);q.x+=.5*mod(r,2.);vec2 id=floor(q),g=fract(q);float nr=1.-smoothstep(.012,.04,f);
  float m=max(1.-smoothstep(.03,.06,min(g.x,1.-g.x)),1.-smoothstep(.08,.16,min(g.y,1.-g.y)));vec3 v=h32(id+floor(sd*91.));
  c*=mix(1.,.74+.5*v.x,nr);c=mix(c,c*vec3(1.08,.96,.9),v.y*.5*nr);c=mix(c,vec3(.56,.53,.49)*.9,m*nr*.85);c*=mix(.93,1.,nr);ro=.9;bm+=vec2(g.x<.5?-1.:1.,g.y<.5?-1.:1.)*m*nr*.12;}
 else if(st==1){vec2 q=p/vec2(.9,.6);float r=floor(q.y);q.x+=.5*mod(r,2.);vec2 id=floor(q),g=fract(q)*vec2(.9,.6),e=min(g,vec2(.9,.6)-g);float nr=1.-smoothstep(.02,.09,f),j=(1.-smoothstep(.004,.004+max(.006,f),min(e.x,e.y)))*nr;
  c*=.95+.1*h12(id+floor(sd*77.));c*=1.+(.06*(vn(p*38.)-.5)+.05*(vn(p*9.)-.5))*(1.-smoothstep(.01,.06,f));c*=1.-.5*j;ro=.62+.2*vn(p*7.);bm+=(h32(id).xy-.5)*.014*nr;}
 else if(st==2){c*=.96+.08*vn(p*vec2(.7,.35)+sd*50.);c*=1.+.06*(vn(p*42.)-.5)*(1.-smoothstep(.01,.05,f));ro=.94;}
 else if(st==3){float g=fract(p.x/.45),w=fw.x/.45;float j=1.-smoothstep(.03,.03+max(w,.02),min(g,1.-g));c*=1.-.35*j*(1.-smoothstep(.1,.4,w));c*=.96+.08*h11(floor(p.x/.45)+sd*31.);ro=.42;bm.x+=(g<.5?-1.:1.)*j*.2;}
 else if(st==4){ro=.35;}
 else {vec2 q=p/vec2(1.8,.9);vec2 id=floor(q),g=fract(q)*vec2(1.8,.9),e=min(g,vec2(1.8,.9)-g);float nr=1.-smoothstep(.02,.09,f);c*=.93+.14*h12(id+sd*19.);c*=.94+.12*fbm(p*1.7+sd*9.);c*=1.-.4*(1.-smoothstep(.004,.004+max(.008,f),min(e.x,e.y)))*nr;vec2 h=abs(abs(g-vec2(.9,.45))-vec2(.6,.24));c*=1.-.45*(1.-smoothstep(.014,.024,length(h)))*nr;ro=.86;}
 return c;}
/* 간판에는 글자를 지어 넣지 않는다. 둥근 표시 하나와 막대 하나만 둔다 (p: 판 왼쪽 아래에서 잰 m, s: 판 크기) */
float mark(vec2 p,vec2 s,float h,vec2 w){float a=max(w.x,w.y),r=s.y*.23,cx=s.y*.62,x0=cx+r+.16,x1=x0+max(.2,(s.x-x0-.35)*(.42+.46*fract(h*17.3)));vec2 q=abs(p-vec2(cx,s.y*.5)),b=abs(p-vec2((x0+x1)*.5,s.y*.5))-vec2((x1-x0)*.5,s.y*.085);
 float d=fract(h*7.7)<.5?length(q)-r:max(q.x,q.y)-r*.88;return clamp(2.-smoothstep(-a*.5,a*.5,d)-smoothstep(-a*.5,a*.5,max(b.x,b.y)),0.,1.)*(1.-smoothstep(.10,.32,a));}
vec3 wallCol(int st,float sd){float h=h11(sd*531.7);
 if(st==0)return mix(mix(vec3(.50,.27,.20),vec3(.42,.21,.16),h),vec3(.62,.47,.36),step(.72,h)*.8);
 if(st==1)return mix(mix(vec3(.72,.67,.59),vec3(.62,.60,.57),h),vec3(.52,.47,.42),step(.8,h));
 if(st==2)return mix(mix(vec3(.82,.79,.73),vec3(.74,.74,.72),h),vec3(.68,.62,.52),step(.7,h));
 if(st==3)return mix(vec3(.33,.35,.37),vec3(.62,.64,.65),step(.45,h));
 if(st==4)return mix(vec3(.30,.35,.38),vec3(.42,.47,.48),h);
 return mix(vec3(.60,.59,.57),vec3(.52,.51,.49),h);}
/* 창 안 들여다보기: q 유리 위 위치, V 접선공간 시선, rm 방 너비 */
vec3 room(vec2 q,vec3 V,float rm,float x,float fh,float sd,float lit,vec3 lampC,float bare){
 vec2 sl=-V.xy/V.z;float r0=floor(x/rm),xl=r0*rm-x,D=4.5+3.*h11(sd*7.+r0);float tx=(sl.x>0.?(rm+xl):xl)/(abs(sl.x)<1e-3?(sl.x>0.?1e-3:-1e-3):sl.x);
 float ty=(sl.y>0.?(fh-.32-q.y):(.03-q.y))/(abs(sl.y)<1e-3?(sl.y>0.?1e-3:-1e-3):sl.y);float t=min(D,min(tx,ty));vec3 c;vec2 pz=vec2(q.x+x*0.+sl.x*t,t);
 float hh=h11(sd*13.+r0*3.7);vec3 wall=mix(vec3(.74,.71,.66),vec3(.55,.5,.44),hh);
 if(t==ty)c=sl.y>0.?vec3(.8,.79,.76):mix(vec3(.42,.32,.23),vec3(.5,.49,.47),step(.5,hh));else c=wall*(t==D?.95:.8);
 vec2 hp=vec2(q.x+sl.x*t,q.y+sl.y*t);
 if(bare<.5&&t==D&&hp.y<fh*.72)c=mix(c,h32(vec2(floor(hp.x/.5)+sd*71.,floor(hp.y/.42)))*.55+.1,.55);
 float fall=exp(-t*.34);vec3 L=uSkyC*.33*fall+lampC*lit*(.32+.5*exp(-max(0.,fh-.4-hp.y)*.5));
 if(t==ty&&sl.y>0.){float s=step(abs(fract(pz.y/1.6)-.5),.12)*step(abs(fract((q.x+sl.x*t)/1.5)-.5),.36);return c*L+lampC*lit*s*2.6;}
 return c*L;}
`;
/** 빈 층이 있는 건물의 바탕에 곱하는 색 — 빈 층 띠(#BCE04F)보다 옅어야 어느 층인지 읽힌다 */
const TINT = "const vec3 VAC_ON=vec3(.80,.95,.44),VAC_MAY=vec3(.90,.96,.72);\n";
const FAC = /* glsl */ `
 float cls=floor(vB.y*.1),kd=vB.y-cls*10.;float sd=vB.x;
 /* 빈 층이 있는 건물 — 상권을 볼 때만 통째로 옅은 연두다(1 확정 · 2 추정뿐) */
 float va=floor(vB.w*.1+.01);vec3 tint=va<.5?vec3(1.):mix(vec3(1.),va<1.5?VAC_ON:VAC_MAY,1.-uEdge);
 if(cls>7.5){ if(cls>8.5){ /* 지붕 */
   vec2 p=vWP.xz;float h=h11(sd*77.1),n=fbm(p*.35+sd*40.),g=vn(p*3.1);vec3 c=kd>.5?vec3(.60,.585,.56):h<.42?mix(vec3(.30,.42,.35),vec3(.42,.50,.44),n):h<.72?vec3(.52,.52,.50):h<.9?vec3(.66,.65,.62):vec3(.40,.39,.38);
   c*=.84+.3*n;c*=.95+.1*g;c=mix(c,c*.62,smoothstep(.66,.8,fbm(p*.9+sd*11.))*.5);ro=.92;alb=mix(uClay*tint*(kd>.5?.93:1.)*(vB.z>.5?vec3(.795,.805,.80):vec3(1.)),c,uReal);
  } else {alb=mix(uClay*tint*(vB.z>.5?.78:.96),vA.rgb,uReal);ro=.7;} }
 else{
  vec3 T=normalize(cross(vec3(0,1,0),wN));vec3 Vt=vec3(dot(wV,T),wV.y,max(dot(wV,wN),.04)),St=vec3(dot(uSun,T),uSun.y,dot(uSun,wN));
  vec2 p=vA.xy,fw=max(fwidth(p),vec2(1e-4));float L=vA.z,H=vA.w,fh=vB.z;int st=int(vB.w-va*10.+.5);
  vec3 base=wallCol(st,sd);vec2 bm=vec2(0.);float wr=.9;vec3 c=wallTex(st,p,fw,sd,base,wr,bm);
  float NF=max(1.,floor(H/fh+.5)),fi=clamp(floor(p.y/fh),0.,NF-1.),y=p.y-fi*fh;bool gf=fi<.5&&kd>1.5&&cls<.5;
  float tb=st==0?3.:st==1?3.2:st==2?2.9:st==3?2.6:st==4?1.55:3.5,rw=st==0?.54:st==1?.74:st==2?.6:st==3?.95:st==4?.95:.82,y0=st==0?.95:st==1?.85:st==2?.95:st==3?.8:st==4?.12:.45,y1=st==0?2.4:st==1?2.65:st==2?2.45:st==3?2.65:st==4?fh-.12:2.75;
  rw*=.92+.12*h11(sd*41.3);y1=min(y1,fh-.35+(st==4?.25:0.));if(kd<1.5&&st!=4){rw*=.72;}
  if(cls>.5&&st!=4){tb=mix(2.7,3.5,h11(sd*23.));rw=kd>1.5?.60:.40;y0=.95;y1=2.3;}
  if(gf){tb=3.7;rw=.94;y0=.12;y1=fh-.92;}
  float e=.42,nb=max(1.,floor((L-2.*e)/tb+.4)),bw=(L-2.*e)/nb,bx=(p.x-e)/bw,bi=floor(bx),x=(bx-bi)*bw,x0=bw*(1.-rw)*.5,x1=bw-x0;
  bool dr=cls>.5&&kd>1.5&&fi<.5&&abs(bi-floor(nb*h11(sd*19.)))<.5;if(dr){y0=.06;y1=2.25;x0=max(x0,bw*.5-.85);x1=bw-x0;}
  float ok=L>1.7&&kd>.5&&cls<1.5&&bx>0.&&bx<nb&&p.y<H-.02?1.:0.;
  float win=ok*per(p.x-e,bw,x0/bw,x1/bw,fw.x)*(gf||fi<.5&&kd>1.5?smoothstep(-fw.y,fw.y,min(y-y0,y1-y)):per(p.y,fh,y0/fh,y1/fh,fw.y));
  if(cls>.5&&uReal<1.)win*=uReal;
  /* 때와 빗물 자국 */
  float dt=.93+.12*fbm(p*vec2(.35,.16)+sd*30.);dt*=1.-.16*exp(-p.y*1.6)-.05*smoothstep(.55,.9,vn(vec2(p.x*2.7+sd*9.,p.y*.22)));c*=mix(1.,dt,1.);
  vec3 gl=vec3(.055,.065,.07);float ge=win,id=h12(vec2(bi+fi*37.,sd*911.));vec3 ex=vec3(0.);float nr=(1.-smoothstep(.05,.2,max(fw.x,fw.y)))*uDet;
  float lit=gf?step(.18,id):step(mix(.72,.45,uNight),id);vec3 lp=(gf||fract(id*7.)>.45?vec3(1.,.80,.56):vec3(.88,.95,1.))*mix(gf?.85:.42,gf?2.3:1.35,uNight);
  if(win>.004&&nr>.01){
   float R=gf?.3:.17;vec2 q=vec2(x,y)-Vt.xy/Vt.z*R;float ox=max(x0-q.x,q.x-x1),ob=y0-q.y,ot=q.y-y1,mo=max(ox,max(ob,ot));
   vec3 g2;float ge2;
   if(mo>0.){float s=ob==mo?1.02:ot==mo?.34:.66;g2=c*s;ge2=0.;ex=vec3(0.);}
   else{float df=min(min(q.x-x0,x1-q.x),min(q.y-y0,y1-q.y)),md=gf?abs(abs(q.x-(x0+x1)*.5)-(x1-x0)*.17):abs(q.x-(x0+x1)*.5),ff=.055,tr=gf?abs(q.y-2.15):st==4?1.:abs(q.y-(y0+.62*(y1-y0)));
    float fr=max(1.-smoothstep(ff,ff+max(.012,fw.x),df),1.-smoothstep(.026,.026+max(.01,fw.x),min(md,st==0||st==2?tr+(gf?0.:9.):tr)));
    vec3 fc=st==0||st==2?mix(vec3(.16,.13,.11),vec3(.78,.78,.76),step(.45,h11(sd*8.3))):vec3(.12,.13,.14);
    float bh=gf?0.:step(.5,h12(vec2(bi*3.1+fi*11.,sd*77.)))*h12(vec2(bi+3.,fi+sd*61.)),bl=smoothstep(-.01,.01,q.y-(y1-bh*(y1-y0)));
    vec3 rmC=room(q,Vt,gf?bw:bw*2.,p.x-e,fh,sd+fi*3.3,lit,lp,0.);vec3 bc=mix(vec3(.62,.58,.52),vec3(.74,.73,.70),h11(sd*3.))*(uSkyC*.2+lp*lit*.5*uNight+uSunC*max(St.z,0.)*.055)*(.94+.06*step(.5,fract(q.y*22.)));
    ex=mix(rmC,bc,bl)*.62*(1.-fr);g2=mix(vec3(.02),fc,fr);ge2=1.-fr;
    vec2 sq=q+St.xy/max(St.z,.05)*R;}
   gl=mix(gl,g2,nr);ge=win*mix(1.,ge2,nr);ex*=nr;
  }
  ex+=(1.-nr)*(lp*lit*(gf?.20:.10+.25*uNight)+uSkyC*.012)*uDet;
  /* 창턱, 홈통, 실외기, 위층 간판 */
  if(cls<.5&&ok>.5&&st!=4&&nr>.02){float sl=smoothstep(-fw.y,fw.y,min(y-(y0-.09),y0-y))*smoothstep(-fw.x,fw.x,min(x-(x0-.06),x1+.06-x))*(gf?0.:1.);c=mix(c,vec3(.66,.64,.60),sl*.8*nr);c*=1.-.35*nr*(gf?0.:1.)*smoothstep(-fw.y,fw.y,min(y-(y0-.2),y0-.09-y))*smoothstep(-fw.x,fw.x,min(x-(x0-.06),x1+.06-x));
   float ph=h11(sd*61.7);if(ph>.45){float px=ph>.72?.24:L-.24,pd=abs(p.x-px);c=mix(c,vec3(.60,.60,.58)*(.7+.5*smoothstep(.05,-.05,p.x-px)),(1.-smoothstep(.045,.045+fw.x,pd))*nr);c*=1.-.3*(1.-smoothstep(.0,.05,abs(p.x-px-.09)))*nr;}
   if(kd<1.5&&fi>.5){float a=h12(vec2(bi*5.1+fi*17.,sd*401.));if(a<.16){vec2 q=vec2(x-(x1+.03),y-.18),h=vec2(.74,.56);if(x0>.5&&q.x<x0*2.){float b=smoothstep(-fw.x,fw.x,min(min(q.x,h.x-q.x),min(q.y,h.y-q.y)));float g=smoothstep(.0,.03,length(q-vec2(.44,.28))-.21);c=mix(c*(1.-.3*smoothstep(-.3,.0,min(min(q.x+.0,h.x+.2-q.x),min(q.y+.25,h.y-q.y)))),mix(vec3(.12),vec3(.76,.76,.74),g),b);wr=mix(wr,.5,b);win*=1.-b;}}}
   if(kd>1.5&&fi>.5&&fi<4.5&&cls<.5){float s0=y1+.10,s1=min(fh-.04,y1+.74),gp=floor(bi/2.),a=h12(vec2(gp*3.7+fi*29.,sd*503.));if(a<.44&&s1-s0>.3){float gx=mod(bi,2.)*bw+x,gw=min(2.,nb-gp*2.)*bw,b=smoothstep(-fw.y,fw.y,min(y-s0,s1-y))*smoothstep(-fw.x,fw.x,min(gx-.25,gw-.25-gx));float h=a/.44;vec3 sc=h<.22?vec3(.74,.73,.70):h<.38?vec3(.10,.11,.13):h<.5?vec3(.42,.15,.12):h<.64?vec3(.13,.23,.35):h<.8?vec3(.17,.28,.22):vec3(.58,.47,.28);float tx=mark(vec2(gx-.25,y-s0),vec2(gw-.5,s1-s0),h12(vec2(gp*7.,fi+sd*97.)),fw);vec3 q=mix(sc,h<.22?vec3(.1):vec3(.88),tx*.85);c=mix(c,q,b);c*=1.-.35*smoothstep(-.12,0.,y-s0)*step(y,s0)*step(.25,gx)*step(gx,gw-.25);wr=mix(wr,.5,b);ex+=q*b*uNight*1.1;}}}
  /* 간판 띠 */
  if(gf){float sy0=fh-.82,sy1=fh-.14,sb=smoothstep(-fw.y,fw.y,min(y-sy0,sy1-y))*step(.35,h12(vec2(floor(bx),sd*33.))+.2)*ok;float si=floor(bx/1.),h=h12(vec2(si,sd*271.));
   vec3 sc=h<.2?vec3(.75,.73,.68):h<.36?vec3(.13,.14,.15):h<.5?vec3(.50,.16,.12):h<.62?vec3(.14,.25,.38):h<.76?vec3(.20,.30,.24):h<.9?vec3(.62,.50,.30):vec3(.36,.26,.20);
   float tx=mark(vec2(x-.12*bw,y-sy0),vec2(bw*.8,sy1-sy0),h12(vec2(si*7.,sd*57.)),fw);vec3 tc=h<.2?vec3(.12):vec3(.9);
   c=mix(c,mix(sc,tc,tx*.85),sb);wr=mix(wr,.5,sb);ex+=mix(sc,tc,tx)*sb*uNight*1.4;}
  c=mix(c,gl,win);
  /* 흰 모형: 층 선만 남긴다 */
  float ln=(1.-smoothstep(.05,.05+max(fw.y,.02),abs(p.y-floor(p.y/fh+.5)*fh)))*step(.6,p.y)*step(p.y,H-.6)*(1.-smoothstep(.25,1.2,fw.y));vec3 cl=uClay*tint*(cls<.5||cls>1.5?vec3(1.-.13*ln-.05*win*uDet):vec3(.795,.805,.80));
  alb=mix(cl,c,uReal);ro=mix(.92,mix(wr,.07,ge),uReal);spec=mix(.04,.085,ge*uReal);em=ex*uReal*win+ (gf?ex*uReal*(1.-win):vec3(0.));
  bm*=(1.-win);vec2 wb=(h32(vec2(bi+fi*13.,sd*17.)).xy-.5)*.022*ge;bump=(T*(bm.x+wb.x)+vec3(0,1,0)*(bm.y+wb.y))*uReal;
 }`;
/** 자료만 보기: 난간을 접고 옥상 설비를 뺀다 */
const PLN =
  "if(uDet<.5){if(aB.y>79.5&&aB.y<89.5)gl_Position=vec4(0.,0.,-9.,1.);else if(transformed.y>aA.w+.01){vWP.y=aA.w;gl_Position=projectionMatrix*viewMatrix*vec4(vWP,1.);}}";
const plainDepth = () => {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s: any) => {
    s.uniforms.uDet = U.uDet;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aA,aB;uniform float uDet;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nif(uDet<.5&&!(aB.y>79.5&&aB.y<89.5))transformed.y=min(transformed.y,aA.w);")
      .replace("#include <project_vertex>", "#include <project_vertex>\nif(uDet<.5&&aB.y>79.5&&aB.y<89.5)gl_Position=vec4(0.,0.,-9.,1.);");
  };
  return m;
};
export const facadeMat = (ghost = false) => {
  const m = mat({
    lib: WALLS + TINT,
    vdecl: VD + "uniform float uDet;",
    fdecl: VD_F,
    vert: VV + PLN,
    surf: FAC + (ghost ? "\nem*=.2;" : ""),
    params: ghost ? { transparent: true, depthWrite: false } : {},
    glass: ghost,
  });
  if (ghost) {
    const f = m.onBeforeCompile;
    m.onBeforeCompile = (s: any, r: any) => {
      f(s, r);
      s.fragmentShader = s.fragmentShader.replace(
        "gl_FragColor=vec4(outgoingLight,gA);",
        "gl_FragColor=vec4(outgoingLight,.10+.22*pow(1.-abs(dot(wN,wV)),2.));",
      );
    };
    m.customProgramCacheKey = () => "ghost";
  }
  return m;
};
const GND = /* glsl */ `
 vec2 p=vWP.xz;float k=vB.y;if(uRoad<.5){if(k>9.5&&k<11.5)discard;if(k>.5&&k<3.5)k=0.;}float n=fbm(p*.11),f=max(fwidth(p.x),fwidth(p.y)),nr=1.-smoothstep(.03,.12,f),mid=1.-smoothstep(.25,.9,f);vec3 c;vec3 cl=uClay;
 if(k<.5){c=mix(vec3(.515,.50,.475),vec3(.47,.46,.44),n);vec2 q=p/1.5,g=abs(fract(q)-.5);float j=1.-smoothstep(.0,.012+f*.6,.5-max(g.x,g.y));c*=1.-.12*j*mid;c*=.96+.08*vn(p*2.3);c*=.97+.06*h12(floor(q))*mid;c=mix(c,c*.88,smoothstep(.55,.8,fbm(p*.23+9.))*.4);ro=.95;cl*=.955;}
 else if(k<1.5){vec2 q=p/vec2(.3,.3);vec2 id=floor(q),g=fract(q),e=min(g,1.-g);float j=(1.-smoothstep(.03,.07,min(e.x,e.y)))*nr;c=mix(vec3(.61,.57,.52),vec3(.55,.54,.52),n);c*=mix(1.,.9+.2*h12(id),nr);c*=1.-.35*j;c*=.95+.1*vn(p*1.1);ro=.92;cl*=.985;}
 else if(k<2.5){c=vec3(.235,.238,.24)*(.88+.3*n);c*=mix(1.,.86+.28*h12(floor(p*46.)),nr*.8);c=mix(c,c*.78,smoothstep(.56,.62,fbm(p*.42+3.))*.55);c=mix(c,c*1.28,smoothstep(.6,.66,vn(p*.21+40.))*.35);ro=.93;cl=uClay*vec3(.70,.715,.71);}
 else if(k<3.5){c=vec3(.165,.17,.175)*(.9+.24*n);c*=mix(1.,.84+.32*h12(floor(p*46.)),nr*.8);c=mix(c,c*.8,smoothstep(.6,.64,fbm(p*.27+13.))*.5);c=mix(c,c*1.2,smoothstep(.63,.68,vn(p*.17))*.3);float ck=abs(vn(p*.9)-.5);c*=1.-.14*(1.-smoothstep(.0,.010,ck))*nr*step(.66,vn(p*.13));ro=.9;cl=uClay*vec3(.56,.585,.58);}
 else if(k<4.5){float g=fbm(p*1.3);c=mix(vec3(.20,.27,.11),vec3(.33,.37,.18),g)*(.85+.3*vn(p*5.));ro=.98;cl=mix(uClay,vec3(.62,.70,.55),.55);}
 else if(k<5.5){float g=fbm(p*.8);c=mix(vec3(.15,.19,.09),vec3(.24,.25,.14),g);ro=1.;cl=mix(uClay,vec3(.55,.65,.50),.65);}
 else if(k<6.5){c=mix(vec3(.52,.40,.27),vec3(.60,.48,.34),n);ro=.98;cl=mix(uClay,vec3(.78,.70,.58),.5);}
 else if(k<7.5){c=vec3(.10,.17,.19);ro=.08;spec=.05;bump=vec3(vn(p*1.7)-.5,0.,vn(p*1.7+30.)-.5)*.05;cl=mix(uClay,vec3(.60,.73,.80),.7);}
 else if(k<8.5){c=vec3(.66,.65,.63)*(.92+.14*h12(floor(p*1.)));ro=.85;cl*=1.;}
 else if(k<9.5){float y=vWP.y;c=cl=uClay*(.93-.05*step(.5,fract(y*.5)));ro=.9;}
 else if(k<10.5){float s=fract(vA.x/8.);float d=vA.z>.5?smoothstep(0.,fwidth(vA.x)/8.+.001,s)*(1.-smoothstep(.375,.375+fwidth(vA.x)/8.+.001,s)):1.;if(d<.5)discard;float w=smoothstep(.2,.55,vn(p*3.)+.35);c=mix(vec3(.17),vec3(.82,.60,.12),.55+.4*w);cl*=1.02;ro=.7;}
 else if(k>12.5){c=cl=uClay*.985;ro=.95;}
 else if(k>11.5){cl=uClay*(.80+.12*step(.5,fract((p.x+p.y)*.7)));c=cl*.5;ro=.95;}
 else{float s=fract(vA.x/8.);if(vA.z>.5&&s>.375)discard;float w=smoothstep(.15,.5,vn(p*3.4)+.33);c=mix(vec3(.2),vec3(.80,.80,.78),.5+.45*w);cl*=1.04;ro=.7;}
 alb=mix(cl,c,uReal);ro=mix(.95,ro,uReal);`;
export const groundMat = () => mat({ vdecl: VD, fdecl: VD_F, vert: VV, surf: GND });
const VAC = /* glsl */ `
 float y=vA.y,H=vA.w,fr=fract((vA.x+y)*.55);vec2 fw=vec2(fwidth(vA.x),fwidth(y));float hat=vB.y>.5?smoothstep(.5-.02,.5+.02+fw.x,abs(fr-.5)*2.):1.;
 float keep=vA.z<.01?step(uReal,.4):mix(1.,step(y,.34),smoothstep(.35,.65,uReal));if(keep<.5)discard;vec3 c=mix(uVac*.98,uClay,(1.-hat)*.78);
 /* 상권을 볼 때 띠가 충분히 크게 보이면 둘레에 먹선 — 층과 층 사이가 갈린다 */
 float rim=vA.z<.01?0.:(1.-smoothstep(.55,1.35,min(min(y,H-y)/fw.y,min(vA.x,vA.z-vA.x)/fw.x)))*smoothstep(9.,16.,H/fw.y)*(1.-max(uReal,uEdge));
 c*=1.-.93*rim;alb=c*.82;em=c*.42*uVacI;ro=.6;`;
export const vacMat = () => mat({ vdecl: VD, fdecl: VD_F, vert: VV, surf: VAC, params: { side: THREE.DoubleSide } });

export interface City {
  group: THREE.Group;
  solid: any;
  cut: any;
  outl: any;
  nB: number;
  full: number[][][];
  fullH: number[];
  meshes: any[];
  rings: number[][][];
  hs: number[];
  codes: string[];
  range: [number, number, number][];
  G: number[][];
  H: number[][][];
  box: number[];
  plate: number[];
  hide(k: number): void;
  setCut(ks: number[], bare?: boolean): void;
  near(x: number, y: number, r: number): number[];
  blocked(x: number, y: number, m: number): boolean;
  roads: { n: string; c: number; w: number; sw: number; ow: number; p: number[][] }[];
  /** 받침에 새긴 상권 이름을 고친다 */
  rename(name: string): void;
  dispose(): void;
  vac: THREE.Mesh;
  /** 상권을 볼 때만 보이는 먹선 — 빈 층이 있는 건물의 지붕 테두리와 실측 범위, 건물 모양 자료가 없는 곳의 점 */
  marks: THREE.Group;
  /** 빈 층 딱지가 서는 높이(m) — 그 건물의 지붕. 점이면 점의 머리 */
  roof(m: VacancyMark): number;
  /** 실측 범위 그림 */
  mask: THREE.Texture;
  /** `own` 을 주면 그 건물은 목록 대신 그 자료로 칠한다 */
  setVac(f: (k: number) => boolean, own?: SceneBuilding | null): void;
  ctx: { r: number[][]; h: number }[];
  g: any;
  green: { wood: number[][][]; park: number[][][] };
}
export const FH = (H: number) => H / Math.max(1, Math.round(H / 3.3));
/** 준공연도와 높이로 고른 대표 외벽. 표현용이다 */
export function styleOf(seed: number, H: number, yr = 0, area = 200): number {
  if (yr) {
    if (H > 26) return seed < 0.55 ? 1 : 4;
    if (yr < 1995) return seed < 0.55 ? 0 : seed < 0.8 ? 2 : 1;
    if (yr < 2008) return seed < 0.72 ? 1 : seed < 0.9 ? 0 : 2;
    return seed < 0.3 ? 5 : seed < 0.55 ? 3 : seed < 0.8 ? 1 : 0;
  }
  if (H > 30) return seed < 0.45 ? 4 : seed < 0.8 ? 1 : 3;
  if (area > 900) return seed < 0.5 ? 1 : seed < 0.75 ? 3 : 5;
  return seed < 0.34 ? 0 : seed < 0.6 ? 1 : seed < 0.84 ? 2 : seed < 0.93 ? 5 : 3;
}
export function buildCity(h: SceneDistrict): City {
  const g: any = h.file,
    B = g.B.map((b: any) => ({ r: dec(b[0]), h: b[1] / 10, c: b[2] as string })),
    X = g.X.map((b: any) => ({ r: dec(b[0]), h: b[1] / 10 }));
  const CELL = 150,
    cellM = new Map<string, number>(),
    geos: Geo[] = [],
    range: [number, number, number][] = [];
  let geo = new Geo();
  const cellOf = (r: number[][]) => {
    const x = r.reduce((s, p) => s + p[0], 0) / r.length,
      y = r.reduce((s, p) => s + p[1], 0) / r.length,
      k = Math.floor(x / CELL) + "," + Math.floor(y / CELL);
    if (!cellM.has(k)) {
      cellM.set(k, geos.length);
      geos.push(new Geo());
    }
    const i = cellM.get(k)!;
    geo = geos[i];
    return i;
  };
  const years: Record<number, number> = {};
  h.vac.forEach((v) => {
    if (v.year) years[v.k] = v.year;
  });
  const vacant = vacancyMarks(h),
    sure = new Map(vacant.filter((m) => !isDot(m)).map((m) => [m.k, m.sure]));
  /** 난간 높이 */
  const parOf = (H: number, area: number, cls: number) => (H > 5 && area > 30 ? (cls === 0 ? 0.9 : 0.62) : 0);
  /** `va` 0 빈 층 없음 · 1 확정 · 2 추정뿐 — 외벽 번호의 열 자리에 싣는다 */
  const add = (r: number[][], H: number, code: string, cls: number, seed: number, st: number, va = 0) => {
    const fh = FH(H),
      n = r.length,
      area = Math.abs(ringArea(r as any)),
      par = parOf(H, area, cls),
      R = rng(Math.floor(seed * 1e9));
    for (let i = 0; i < n; i++) {
      const a = r[i],
        b = r[(i + 1) % n],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.05) continue;
      const nx = (b[1] - a[1]) / L,
        ny = -(b[0] - a[0]) / L,
        top = H + par;
      geo.A = [0, 0, L, H];
      geo.B = [seed, cls * 10 + (+code[i] || 0), fh, st + va * 10];
      geo.quad(
        [
          [a[0], 0, -a[1]],
          [b[0], 0, -b[1]],
          [b[0], top, -b[1]],
          [a[0], top, -a[1]],
        ],
        [nx, 0, -ny],
        [
          [0, 0],
          [L, 0],
          [L, top],
          [0, top],
        ],
      );
    }
    let inn: number[][] | null = null;
    if (par) {
      const o = offsetRing(r as any, -0.24) as any as number[][],
        ao = ringArea(o as any);
      if (o.length === n && ao > area * 0.55 && ao < area) inn = o;
    }
    geo.A = [0, 0, 0, H];
    geo.B = [seed, 90, cls, va * 10];
    if (inn) {
      geo.flat(inn, [], H);
      geo.B = [seed, 91, cls, va * 10];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n,
          a = r[i],
          b = r[j],
          c = inn[i],
          d = inn[j],
          L = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1,
          nx = (d[1] - c[1]) / L,
          ny = -(d[0] - c[0]) / L,
          t = H + par;
        geo.quad(
          [
            [a[0], t, -a[1]],
            [b[0], t, -b[1]],
            [d[0], t, -d[1]],
            [c[0], t, -c[1]],
          ],
          [0, 1, 0],
        );
        geo.quad(
          [
            [d[0], H, -d[1]],
            [c[0], H, -c[1]],
            [c[0], t, -c[1]],
            [d[0], t, -d[1]],
          ],
          [-nx, 0, ny],
        );
      }
      // 옥상 설비(표현용)
      let li = 0,
        ll = 0;
      for (let i = 0; i < n; i++) {
        const L = Math.hypot(r[(i + 1) % n][0] - r[i][0], r[(i + 1) % n][1] - r[i][1]);
        if (L > ll) {
          ll = L;
          li = i;
        }
      }
      const a = r[li],
        b = r[(li + 1) % n],
        t = [(b[0] - a[0]) / ll, -(b[1] - a[1]) / ll],
        bb = [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))];
      const spot = (m: number) => {
        for (let q = 0; q < 14; q++) {
          const x = bb[0] + (bb[2] - bb[0]) * R(),
            y = bb[1] + (bb[3] - bb[1]) * R();
          if (
            [
              [0, 0],
              [m, m],
              [-m, m],
              [m, -m],
              [-m, -m],
            ].every((d) => pointInRing(inn as any, [x + d[0], y + d[1]] as any))
          )
            return [x, y];
        }
        return null;
      };
      const bx = (x: number, y: number, w: number, d: number, y0: number, y1: number, c: number[]) => {
        geo.A = [c[0], c[1], c[2], 0];
        geo.B = [seed, 80, cls, va * 10];
        geo.box(x, -y, w, d, y0, y1, t);
      };
      if (cls && area > 1400) {
        for (let i = 0; i < 3; i++) {
          const p = spot(3);
          if (p) bx(p[0], p[1], 4.4, 2.2, H + 0.2, H + 1.7, [0.62, 0.63, 0.62]);
        }
      }
      if (area > (cls ? 95 : 70) && (!cls || R() < 0.72)) {
        const p = spot(2.1);
        if (p) {
          const c = st === 0 ? [0.5, 0.33, 0.26] : [0.66, 0.64, 0.6];
          bx(p[0], p[1], 3.4, 2.8, H, H + 2.5, c);
          bx(p[0], p[1], 3.8, 3.2, H + 2.5, H + 2.68, [0.5, 0.5, 0.48]);
        }
      }
      const k = cls ? (R() < 0.55 ? 1 + Math.floor(R() * 3) : 0) : Math.min(7, 1 + Math.floor(area / 90 + R() * 2));
      const q0 = k ? spot(1.1) : null;
      if (q0)
        for (let i = 0; i < k; i++) {
          const x = q0[0] + t[0] * i * 1.15,
            y = q0[1] - t[1] * i * 1.15;
          if (!pointInRing(inn as any, [x, y] as any)) break;
          bx(x, y, 0.92, 0.4, H + 0.12, H + 0.98, [0.78, 0.78, 0.76]);
          bx(x, y, 0.7, 0.42, H + 0.2, H + 0.8, [0.2, 0.21, 0.22]);
        }
      if (R() < 0.3 && area > 60) {
        const p = spot(1);
        if (p) {
          const c = R() < 0.55 ? [0.68, 0.59, 0.27] : [0.33, 0.46, 0.58],
            m = 12,
            rd = 0.74,
            y0 = H + 0.42,
            y1 = H + 1.95;
          bx(p[0], p[1], 1.6, 1.6, H, H + 0.42, [0.55, 0.55, 0.53]);
          geo.A = [c[0], c[1], c[2], 0];
          geo.B = [seed, 80, cls, va * 10];
          for (let i = 0; i < m; i++) {
            const a0 = (i / m) * 6.2832,
              a1 = ((i + 1) / m) * 6.2832,
              P = [p[0] + Math.cos(a0) * rd, p[1] + Math.sin(a0) * rd],
              Q = [p[0] + Math.cos(a1) * rd, p[1] + Math.sin(a1) * rd],
              k0 = geo.p.length / 3;
            geo.v(P[0], y0, -P[1], Math.cos(a0), 0, -Math.sin(a0));
            geo.v(Q[0], y0, -Q[1], Math.cos(a1), 0, -Math.sin(a1));
            geo.v(Q[0], y1, -Q[1], Math.cos(a1), 0, -Math.sin(a1));
            geo.v(P[0], y1, -P[1], Math.cos(a0), 0, -Math.sin(a0));
            geo.v(P[0], y1, -P[1], 0, 1, 0);
            geo.v(Q[0], y1, -Q[1], 0, 1, 0);
            geo.v(p[0], y1 + 0.16, -p[1], 0, 1, 0);
            geo.tri(k0, k0 + 1, k0 + 2);
            geo.tri(k0, k0 + 2, k0 + 3);
            geo.tri(k0 + 4, k0 + 5, k0 + 6);
          }
        }
      }
      if (R() < 0.35) {
        const p = spot(0.8);
        if (p) {
          bx(p[0], p[1], 0.5, 0.5, H, H + 0.75, [0.55, 0.55, 0.54]);
        }
      }
    } else geo.flat(r, [], H + par);
  };
  B.forEach((b: any, k: number) => {
    const ci = cellOf(b.r),
      s0 = geo.ix.length,
      area = Math.abs(ringArea(b.r)),
      seed = rng(k * 7919 + 13)(),
      H = b.h || 9.9;
    add(b.r, H, b.c, b.h ? 0 : 2, seed, styleOf(seed, H, years[k] || 0, area), sure.has(k) ? (sure.get(k) ? 1 : 2) : 0);
    range.push([ci, s0, geo.ix.length]);
  });
  const onRd = new Set<number>(),
    cell = (x: number, y: number) => Math.floor(x / 3 + 4096) * 8192 + Math.floor(y / 3 + 4096);
  g.rd.forEach((r: any) => {
    const p = dec(r[5]),
      w = r[2] / 20;
    for (let i = 0; i + 1 < p.length; i++) {
      const dx = p[i + 1][0] - p[i][0],
        dy = p[i + 1][1] - p[i][1],
        L = Math.hypot(dx, dy);
      if (L < 0.01) continue;
      for (let u = 0; u <= L; u += 2)
        for (let v = -w; v <= w; v += 2) onRd.add(cell(p[i][0] + (dx / L) * u - (dy / L) * v, p[i][1] + (dy / L) * u + (dx / L) * v));
    }
  });
  const faces = (r: number[][]) =>
    r
      .map((a, i) => {
        const b = r[(i + 1) % r.length],
          L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 2.4) return "1";
        const nx = (b[1] - a[1]) / L,
          ny = -(b[0] - a[0]) / L,
          x = (a[0] + b[0]) / 2,
          y = (a[1] + b[1]) / 2;
        return [2, 5, 8].some((d) => onRd.has(cell(x + nx * d, y + ny * d))) ? "2" : "1";
      })
      .join("");
  X.forEach((b: any, k: number) => {
    const seed = rng(k * 104729 + 5)(),
      ci = cellOf(b.r),
      s0 = geo.ix.length,
      H = b.h || 9.9;
    add(b.r, H, faces(b.r), 1, seed, styleOf(seed, H, 0, Math.abs(ringArea(b.r))));
    range.push([ci, s0, geo.ix.length]);
  });
  const fm = facadeMat(),
    dm = plainDepth(),
    solid = new THREE.Group(),
    cut = new THREE.Group(),
    meshes = geos.map((q) => {
      const m = new THREE.Mesh(q.build(), fm);
      m.customDepthMaterial = dm;
      (m.material as any).shadowSide = THREE.DoubleSide;
      m.castShadow = m.receiveShadow = true;
      solid.add(m);
      return m;
    }),
    full = meshes.map((m) => m.geometry.index!.array as Uint32Array | Uint16Array);
  const shM = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
    pm = groundMat(),
    lm = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.28, color: 0x9aa29c, depthWrite: false });
  let hid = -1,
    gh: number[] = [],
    was = new Set<number>();
  const outl = (k: number) => (k < B.length ? { r: B[k].r, h: B[k].h || 9.9 } : { r: X[k - B.length].r, h: X[k - B.length].h || 9.9 });
  /** 숨긴 건물은 칸 하나만 다시 엮는다. 카메라를 막는 건물은 1 m 높이로 자르고 윤곽선과 그림자는 남긴다 */
  let bare = false;
  const reidx = () => {
    const by = new Map<number, [number, number][]>();
    [...gh, ...(hid >= 0 ? [hid] : [])].forEach((k) => {
      const [ci, s, e] = range[k];
      (by.get(ci) || by.set(ci, []).get(ci)!).push([s, e]);
    });
    new Set([...by.keys(), ...was]).forEach((ci) => {
      const a = full[ci],
        cs = (by.get(ci) || []).sort((p, q) => p[0] - q[0]),
        o = new (a.constructor as any)(a.length);
      let n = 0,
        p = 0;
      for (const [s, e] of cs) {
        o.set(a.subarray(p, s), n);
        n += s - p;
        p = e;
      }
      o.set(a.subarray(p), n);
      n += a.length - p;
      meshes[ci].geometry.setIndex(new THREE.BufferAttribute(o.subarray(0, n), 1));
    });
    was = new Set(by.keys());
    cut.children.slice().forEach((m: any) => {
      if (m.userData.own) m.geometry.dispose();
      else {
        m.geometry.index = null;
      }
      cut.remove(m);
    });
    if (!gh.length) return;
    if (!bare) {
      const g2 = new Geo(),
        ln: number[] = [];
      g2.B = [0, 12, 0, 0];
      g2.A = [0, 0, 0, 0];
      gh.forEach((k) => {
        const { r, h: H } = outl(k),
          n = r.length;
        g2.B = [0, 12, 0, 0];
        g2.flat(r, [], 1.0);
        g2.B = [0, 9, 0, 0];
        r.forEach((a: number[], i: number) => {
          const b = r[(i + 1) % n],
            L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          g2.quad(
            [
              [a[0], 0, -a[1]],
              [b[0], 0, -b[1]],
              [b[0], 1, -b[1]],
              [a[0], 1, -a[1]],
            ],
            [(b[1] - a[1]) / L, 0, (b[0] - a[0]) / L],
          );
          if (L > 0.8) {
            ln.push(a[0], H, -a[1], b[0], H, -b[1]);
            ln.push(a[0], 1, -a[1], a[0], H, -a[1]);
          }
        });
      });
      const m2 = new THREE.Mesh(g2.build(), pm);
      m2.receiveShadow = true;
      m2.userData.own = 1;
      cut.add(m2);
      const lg = new THREE.BufferGeometry();
      lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(ln), 3));
      const l2 = new THREE.LineSegments(lg, lm);
      l2.userData.own = 1;
      l2.renderOrder = 5;
      cut.add(l2);
    }
    const bc = new Map<number, number[]>();
    gh.forEach((k) => {
      const [ci, s, e] = range[k],
        a = full[ci],
        q = bc.get(ci) || bc.set(ci, []).get(ci)!;
      for (let i = s; i < e; i++) q.push(a[i]);
    });
    bc.forEach((q, ci) => {
      const gg = new THREE.BufferGeometry();
      gg.setAttribute("position", meshes[ci].geometry.attributes.position);
      gg.setIndex(q);
      const sm = new THREE.Mesh(gg, shM);
      sm.castShadow = true;
      cut.add(sm);
    });
  };

  // ── 땅 ──
  const G = dec(g.G),
    gd = new Geo(),
    K = (k: number, z = 0) => {
      gd.A = [0, 0, z, 0];
      gd.B = [0, k, 0, 0];
    },
    PO = (a: any[], y: number, k: number) => {
      K(k);
      a.forEach((p) => gd.flat(dec(p[0]), p.slice(1).map(dec), y));
    };
  K(3);
  gd.flat(G, [], -0.14);
  PO(g.P, 0, 0);
  PO(g.park, 0.015, 4);
  PO(g.wood, 0.02, 5);
  PO(g.pitch, 0.02, 6);
  PO(g.water, 0.03, 7);
  PO(g.A, 0.02, 2);
  PO(g.W, 0.03, 1);
  const segD = (x: number, y: number) => {
    let m = 1e9;
    for (let i = 0; i < G.length; i++) {
      const a = G[i],
        b = G[(i + 1) % G.length],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      m = Math.min(m, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
    }
    return m;
  };
  K(8);
  g.P.forEach((p: any) =>
    p.forEach((r: any, ri: number) => {
      const q = dec(r);
      const ccw = sarea(q) > 0;
      if ((ri === 0) !== ccw) q.reverse();
      for (let i = 0; i < q.length; i++) {
        const a = q[i],
          b = q[(i + 1) % q.length],
          L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 0.05 || segD((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) < 0.6) continue;
        const nx = (b[1] - a[1]) / L,
          ny = -(b[0] - a[0]) / L,
          w = 0.17;
        gd.quad(
          [
            [a[0], -0.14, -a[1]],
            [b[0], -0.14, -b[1]],
            [b[0], 0.045, -b[1]],
            [a[0], 0.045, -a[1]],
          ],
          [nx, 0, -ny],
        );
        gd.quad(
          [
            [a[0], 0.045, -a[1]],
            [b[0], 0.045, -b[1]],
            [b[0] - nx * w, 0.045, -(b[1] - ny * w)],
            [a[0] - nx * w, 0.045, -(a[1] - ny * w)],
          ],
          [0, 1, 0],
        );
      }
    }),
  );
  K(13);
  const MG = 38,
    gx = G.map((p) => p[0]),
    gy = G.map((p) => p[1]),
    bx0 = Math.min(...gx),
    by0 = Math.min(...gy),
    bx1 = Math.max(...gx),
    by1 = Math.max(...gy),
    Gc = [
      [bx0 - MG, by0 - MG],
      [bx1 + MG, by0 - MG],
      [bx1 + MG, by1 + MG],
      [bx0 - MG, by1 + MG],
    ];
  for (const [a0, b0, a1, b1] of [
    [bx0 - MG, by0 - MG, bx1 + MG, by0],
    [bx0 - MG, by1, bx1 + MG, by1 + MG],
    [bx0 - MG, by0, bx0, by1],
    [bx1, by0, bx1 + MG, by1],
  ])
    gd.flat(
      [
        [a0, b0],
        [a1, b0],
        [a1, b1],
        [a0, b1],
      ],
      [],
      -0.16,
    );
  K(9);
  Gc.forEach((a, i) => {
    const b = Gc[(i + 1) % Gc.length],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = (b[1] - a[1]) / L,
      ny = -(b[0] - a[0]) / L;
    gd.quad(
      [
        [a[0], -16, -a[1]],
        [b[0], -16, -b[1]],
        [b[0], 0, -b[1]],
        [a[0], 0, -a[1]],
      ],
      [nx, 0, -ny],
    );
  });
  // 노면 표시
  const roads = g.rd.map((r: any) => ({ n: g.names[r[0]], c: r[1], w: r[2] / 10, sw: r[3] / 10, ow: r[4], p: dec(r[5]) }));
  const rib = (p: number[][], s0: number, s1: number, off: number, w: number, k: number, dash: number) => {
    let s = 0;
    gd.B = [0, k, 0, 0];
    for (let i = 0; i + 1 < p.length; i++) {
      const a = p[i],
        b = p[i + 1],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-3) continue;
      const u0 = Math.max(s0, s),
        u1 = Math.min(s1, s + L);
      if (u1 - u0 > 0.02) {
        const dx = (b[0] - a[0]) / L,
          dy = (b[1] - a[1]) / L,
          nx = -dy,
          ny = dx,
          q = (u: number, o: number) => [a[0] + dx * (u - s) + nx * o, -0.125, -(a[1] + dy * (u - s) + ny * o)];
        gd.A = [0, 0, dash, 0];
        gd.quad(
          [q(u0, off - w / 2), q(u1, off - w / 2), q(u1, off + w / 2), q(u0, off + w / 2)],
          [0, 1, 0],
          [
            [u0, 0],
            [u1, 0],
            [u1, 1],
            [u0, 1],
          ],
        );
      }
      s += L;
    }
  };
  g.mk.forEach(([i, a, b]: number[]) => {
    const r = roads[i],
      cw = r.w / 2 - r.sw,
      s0 = a / 10,
      s1 = b / 10,
      n = Math.floor(cw / 3.1),
      W = cw * 2;
    if (!r.ow) {
      if (W >= 12) {
        rib(r.p, s0, s1, -0.2, 0.14, 10, 0);
        rib(r.p, s0, s1, 0.2, 0.14, 10, 0);
      } else rib(r.p, s0, s1, 0, 0.14, 10, W < 7 ? 1 : 0);
      for (let k = 1; k < n; k++) for (const sg of [1, -1]) rib(r.p, s0, s1, (sg * k * cw) / n, 0.13, 11, 1);
    } else {
      const m = Math.max(1, Math.round(W / 3.3));
      for (let k = 1; k < m; k++) rib(r.p, s0, s1, -cw + (k * W) / m, 0.13, 11, 1);
      if (r.ow < 3) rib(r.p, s0, s1, (r.ow === 1 ? 1 : -1) * (cw - 0.02), 0.14, 10, 0);
    }
    if (W >= 7)
      for (const sg of [1, -1])
        if (!(r.ow === 1 && sg > 0) && !(r.ow === 2 && sg < 0)) rib(r.p, s0, s1, sg * (cw - 0.45), 0.13, r.sw > 2 ? 11 : 10, 0);
  });
  gd.B = [0, 11, 0, 0];
  gd.A = [0, 0, 0, 0];
  g.cx.forEach(([x, y, a, cw]: number[]) => {
    const t = (a * Math.PI) / 180,
      d = [Math.cos(t), Math.sin(t)],
      nn = [-d[1], d[0]];
    for (let o = -cw / 10 + 0.5; o < cw / 10 - 0.3; o += 0.95) {
      const cx = x / 10 + nn[0] * o,
        cy = y / 10 + nn[1] * o,
        q = (i: number, j: number) => [cx + d[0] * i * 1.9 + nn[0] * j * 0.23, -0.12, -(cy + d[1] * i * 1.9 + nn[1] * j * 0.23)];
      gd.quad([q(-1, -1), q(1, -1), q(1, 1), q(-1, 1)], [0, 1, 0]);
    }
  });
  const ground = new THREE.Mesh(gd.build(), groundMat());
  ground.receiveShadow = true;
  ground.castShadow = false;
  (ground.material as any).side = THREE.DoubleSide;
  // 받침 여백에 새긴 이름과 축척 — 상권 이름은 목록보다 그림 자료가 먼저 오면 나중에 새긴다(rename)
  const cv = document.createElement("canvas"),
    Wm = bx1 - bx0 + 2 * MG;
  cv.width = 4096;
  cv.height = Math.round((4096 * MG) / Wm);
  const engrave = (name: string) => {
    const x2 = cv.getContext("2d")!,
      pm4 = 4096 / Wm,
      ch = cv.height;
    x2.fillStyle = "#fff";
    x2.fillRect(0, 0, 4096, ch);
    x2.fillStyle = "#26382c";
    x2.textBaseline = "middle";
    x2.textAlign = "left";
    x2.font = `700 ${Math.round(ch * 0.5)}px ${SCENE_FONT}`;
    x2.fillText(name, MG * pm4, ch * 0.5);
    x2.font = `600 ${Math.round(ch * 0.4)}px ${SCENE_FONT}`;
    const xr = (Wm - MG) * pm4;
    for (let i = 0; i < 4; i++) {
      x2.fillRect(xr - (i + 1) * 50 * pm4, ch * 0.62, 50 * pm4, ch * 0.09);
      if (i % 2) {
        x2.fillStyle = "#fff";
        x2.fillRect(xr - (i + 1) * 50 * pm4 + 5, ch * 0.62 + 5, 50 * pm4 - 5, ch * 0.09 - 10);
        x2.fillStyle = "#26382c";
      }
    }
    x2.textAlign = "right";
    x2.fillText("200 m", xr, ch * 0.36);
    x2.textAlign = "left";
    x2.fillText("0", xr - 200 * pm4, ch * 0.36);
  };
  engrave(h.name);
  const tx = new THREE.CanvasTexture(cv);
  tx.anisotropy = 16;
  tx.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(Wm, MG).rotateX(-Math.PI / 2),
    mat({
      lib: "uniform sampler2D tT;varying vec2 vU;",
      vdecl: "varying vec2 vU;",
      vert: "vU=uv;",
      uniforms: { tT: { value: tx } },
      surf: "vec3 q=texture2D(tT,vU).rgb;alb=uClay*.985*q;ro=.95;",
    }),
  );
  plate.position.set((bx0 + bx1) / 2, -0.1, -(by0 - MG / 2));
  plate.receiveShadow = true;
  plate.userData.tex = tx;
  // ── 빈 층 ──
  const vm = vacMat(),
    vac = new THREE.Mesh(new THREE.BufferGeometry(), vm);
  vac.frustumCulled = false;
  vac.receiveShadow = true;
  const setVac = (f: (k: number) => boolean, own?: SceneBuilding | null) => {
    const v = new Geo();
    (own ? [...h.vac.filter((t) => t.k !== own.k), own] : h.vac).forEach((t) => {
      const b = B[t.k];
      if (!b || !f(t.k)) return;
      const H = b.h || t.h || t.above * 3.3,
        fh = H / t.above,
        o = offsetRing(b.r, 0.16) as any as number[][];
      t.floors.forEach((fl) => {
        if (fl.lv < 1 || fl.st > 1) return;
        const y0 = (fl.lv - 1) * fh + 0.12,
          y1 = fl.lv * fh - 0.12;
        o.forEach((a, i) => {
          const c = o[(i + 1) % o.length],
            L = Math.hypot(c[0] - a[0], c[1] - a[1]);
          if (L < 0.05) return;
          v.A = [0, 0, L, y1 - y0];
          v.B = [0, fl.st, 0, 0];
          v.quad(
            [
              [a[0], y0, -a[1]],
              [c[0], y0, -c[1]],
              [c[0], y1, -c[1]],
              [a[0], y1, -a[1]],
            ],
            [(c[1] - a[1]) / L, 0, (c[0] - a[0]) / L],
            [
              [0, 0],
              [L, 0],
              [L, y1 - y0],
              [0, y1 - y0],
            ],
          );
        });
        v.A = [0, 0, 0, 1];
        v.B = [0, 0, 0, 0];
        if (fl.lv === t.above) v.flat(o, [], y1 + 1.05);
      });
    });
    vac.geometry.dispose();
    vac.geometry = v.empty ? new THREE.BufferGeometry() : v.build();
    vac.visible = !v.empty;
  };
  setVac(() => true);
  // ── 상권을 볼 때의 먹선 ── 맨 위층이 비면 난간 위에 연두 뚜껑이 있다(setVac) — 그 위에 긋는다
  // 점(건물 모양 자료가 없는 곳)은 건축물대장 층수만큼 높이 세운다. 그 자리에 다른 건물이 그려져 있으면 그 지붕 위로 나온다
  const stand = new Map(h.dots.map((d) => {
    const foot = [...B, ...X].reduce((top: number, b: any) => (pointInRing(b.r, [d.x, d.y]) ? Math.max(top, b.h || 9.9) : top), 0);
    return [d.id, { foot, top: Math.max(foot + 3, d.above * 3.3) }];
  }));
  const marks = buildMarks(vacant, g.H.map(dec), (m) => {
    if (isDot(m)) return stand.get(m.id)!.top;
    const b = B[m.k], H = b.h || 9.9;
    return H + Math.max(0.93, parOf(H, Math.abs(ringArea(b.r)), b.h ? 0 : 2)) + 0.12;
  }, (m) => stand.get(m.id)?.foot ?? 0);
  const group = new THREE.Group();
  group.add(solid, cut, ground, vac, marks, plate);
  const rings = B.map((b: any) => b.r),
    hs = B.map((b: any) => b.h || 9.9),
    cel = new Map<string, any[]>(),
    every = [...B.map((b: any, i: number) => ({ r: b.r, h: hs[i], k: i })), ...X.map((b: any) => ({ r: b.r, h: b.h || 9.9, k: -1 }))];
  every.forEach((e) => {
    const xs = e.r.map((p: any) => p[0]),
      ys = e.r.map((p: any) => p[1]);
    for (let i = Math.floor((Math.min(...xs) - 1) / 20); i <= (Math.max(...xs) + 1) / 20; i++)
      for (let j = Math.floor((Math.min(...ys) - 1) / 20); j <= (Math.max(...ys) + 1) / 20; j++) {
        const k = i + "," + j;
        (cel.get(k) || cel.set(k, []).get(k)!).push(e);
      }
  });
  const xs = G.map((p) => p[0]),
    ys = G.map((p) => p[1]),
    box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    mask = rangeMask(g.H.map(dec), box);
  return {
    group,
    solid,
    cut,
    vac,
    marks,
    roof: (m) => (isDot(m) ? stand.get(m.id)!.top : hs[m.k]),
    mask,
    outl,
    nB: B.length,
    full: [...B.map((b: any) => b.r), ...X.map((b: any) => b.r)],
    fullH: [...hs, ...X.map((b: any) => b.h || 9.9)],
    meshes,
    setVac,
    rings,
    hs,
    codes: B.map((b: any) => b.c),
    range,
    G,
    H: g.H.map(dec),
    plate: [bx0 - MG, by0 - MG, bx1 + MG, by1 + MG],
    box,
    roads,
    ctx: X.map((b: any) => ({ r: b.r, h: b.h || 9.9 })),
    g,
    green: { wood: g.wood.map((p: any) => dec(p[0])), park: g.park.map((p: any) => dec(p[0])) },
    hide(k) {
      if (hid !== k) {
        hid = k;
        reidx();
      }
    },
    setCut(ks, b2 = false) {
      const s = ks.filter((k) => k !== hid).sort((a, b) => a - b);
      if (s.join() !== gh.join() || (s.length && b2 !== bare)) {
        gh = s;
        bare = b2;
        reidx();
      }
    },
    near: (x, y, r) =>
      rings
        .map((q: any, i: number) => [i, Math.hypot(q[0][0] - x, q[0][1] - y)])
        .filter((q: any) => q[1] < r)
        .map((q: any) => q[0]),
    blocked(x, y, m) {
      for (const e of cel.get(Math.floor(x / 20) + "," + Math.floor(y / 20)) || []) {
        if (pointInRing(e.r, [x, y] as any)) return true;
        if (m)
          for (let i = 0; i < e.r.length; i++) {
            const a = e.r[i],
              b = e.r[(i + 1) % e.r.length],
              dx = b[0] - a[0],
              dy = b[1] - a[1],
              t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
            if (Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < m) return true;
          }
      }
      return false;
    },
    rename(name) {
      engrave(name);
      tx.needsUpdate = true;
    },
    dispose() {
      tx.dispose();
      mask.dispose();
      group.traverse((o: any) => {
        o.geometry?.dispose?.();
        o.material?.dispose?.();
      });
    },
  };
}
