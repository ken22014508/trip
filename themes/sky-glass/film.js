// 換頁沖下來的那片水。真的模擬：一格一格存「水有多厚、往哪裡流」，水自己會聚攏（凝聚力）、有慣性、會被玻璃拖住。
// 洞、水絲、勒斷、水珠都是算出來的；只有「哪裡先破、哪裡是字、流多快」是排的。
(() => {
'use strict';
const SG = window.SG, { clamp, mix, ss } = SG;
const DX = 2, OX = -30, OY = -64, N = 1920, SEC = 3.2, DT = SEC / N, T0 = .045;   // 一格幾點、格子從哪裡開始、整段切成幾步、每步幾秒
const TD = .93;                                                               // 這一刻數一數玻璃上還有哪些水珠

const COM = `
uniform sampler2D uS,uA,uHo,uLa;uniform vec2 uN;uniform vec4 uQ,uP,uC,uD;
// uQ：T、這步往下捲幾格、沖了多遠、流多快（點/秒）；uP：凝聚力、近距離推開的力（一次、二次）、字有多吸水；uC：拖住的力、字要多緊、洞往下漂多少、水還在倒嗎；uD：這次的亂數、…
#define T uQ.x
const float dx=${DX}.,dt=${DT.toFixed(9)};const vec2 O=vec2(${OX}.,${OY}.);
float wig(float y){return 9.*sin(y*.0117+uD.x)+4.*sin(y*.029+uD.x*2.7);}
float wigd(float y){return .105*cos(y*.0117+uD.x)+.116*cos(y*.029+uD.x*2.7);}
float lane(vec2 p){return textureLod(uLa,vec2((p.x-wig(p.y)-O.x)/(uN.x*dx),.5),0.).r;}
`;
// 靜止的底圖：r＝下一頁的字附近（寬的一圈）、g＝貼著字、b＝上一頁的字、a＝亂數
const STAT = COM + `uniform sampler2D uTo,uFrom;out vec4 o;
float ink(sampler2D s,vec2 p){vec2 u=vec2(p.x,uR.y-p.y)/uR;if(u.x<0.||u.x>1.||u.y<0.||u.y>1.)return 0.;return S(.6,1.6,textureLod(s,u,0.).x);}
void main(){vec2 p=O+gl_FragCoord.xy*dx;vec3 a=vec3(0.);float w=0.,w2=0.;for(int i=0;i<96;i++){float f=(float(i)+.5)/96.,k=float(i)*2.39996;vec2 u=vec2(cos(k),sin(k))*sqrt(f);float g=exp(-f*2.2);w+=g;a.x+=g*ink(uTo,p+u*17.);a.y+=g*ink(uTo,p+u*4.6);a.z+=g*ink(uFrom,p+u*9.);}
o=vec4(a/w,n2(p*.062+uD.x*7.));}`;
// 洞什麼時候開到這裡。uH：中心、什麼時候破、長到多大；大的長得快。形狀被水流拉長、歪掉，不是正圓
const HOLE = COM + `uniform vec4 uH[40];uniform vec4 uHn;out vec4 o;void main(){vec2 p=O+gl_FragCoord.xy*dx;float t=9.;vec2 q=p+30.*(vec2(n2(p*.013+uD.x),n2(p*.013+uD.x+31.))-.5)+7.*(vec2(n2(p*.045+3.),n2(p*.045+31.))-.5);
  for(int i=0;i<int(uHn.x);i++){vec4 h=uH[i];float f=float(i)+uD.x*9.,a=(h1(f+.7)-.5)*1.1;vec2 e=rot(a)*(q-h.xy);e.y*=mix(.62,1.,h1(f));float l=length(e)/h.w;t=min(t,h.z+l*mix(.125,.088,S(40.,100.,h.w))*mix(1.2,.85,h1(f+3.3))+S(.85,1.5,l)*.3);}o=vec4(t);}`;
// 每一步的前半：受力 → 速度。x 方向的速度放在格子右邊，y 方向的放在下邊
const VEL = COM + `out vec4 o;
#define CM uD.w // 最快的波：再快格子就跟不上
vec4 s(ivec2 c){return texelFetch(uS,clamp(c,ivec2(0),ivec2(uN)-1),0);}
float zn,bo;float mu(ivec2 c,vec4 q){c=clamp(c,ivec2(0),ivec2(uN)-1);vec4 a=texelFetch(uA,c,0);float t=textureLod(uHo,(vec2(c)+vec2(.5,.5-uC.z/dx))/uN,0.).r,w=mix(a.x,a.y,uC.y);
  float ho=S(0.,.012,T-t)*(1.-S(.10,.45,a.y)*S(.49,.53,T))*S(.86,.74,T);
  float h=min(q.x,uD.z),f=h*(uP.y+uP.z*mix(1.,.40,zn)*h)+(q.x>h?CM*CM*log(q.x/h):0.);return f-uP.x*mix(1.,.15,bo)*q.w+uP.x*(3.2*ho-uP.w*S(.02,.55,w)-3.*zn*a.z);}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);const ivec2 X=ivec2(1,0),Y=ivec2(0,1);vec4 q=s(c),r=s(c+X),d=s(c+Y),l=s(c-X),u=s(c-Y),ru=s(c+X-Y),ld=s(c-X+Y);
  vec2 pu=vec2(q.y,.25*(q.z+r.z+u.z+ru.z)),pv=vec2(.25*(q.y+d.y+l.y+ld.y),q.z);
  vec2 V=vec2(textureLod(uS,(gl_FragCoord.xy-pu*dt/dx)/uN,0.).y,textureLod(uS,(gl_FragCoord.xy-pv*dt/dx)/uN,0.).z);{vec2 b=(gl_FragCoord.xy-q.yz*dt/dx)/uN,e=vec2(1.,0.)/uN;V=mix(V,.5*(textureLod(uS,b+e,0.).yz+textureLod(uS,b-e,0.).yz),.16);}// 一點點黏性，壓掉一格一格的抖動
  vec2 p=O+gl_FragCoord.xy*dx;float L=mix(lane(p),1.,S(.42,.52,T)),Y0=O.y+8.+L*uQ.z,po=S(.47,.42,T);zn=po*S(110.,30.,Y0-p.y);bo=po*S(70.,170.,Y0-p.y);float m=mu(c,q);V+=vec2(m-mu(c+X,r),m-mu(c+Y,d))*dt/dx;
  // 往下流：每一條的快慢不同，後面的水比前緣快，會在前緣堆起來
  vec4 a=texelFetch(uA,c,0);
  float sl=uQ.w*L*(1.+.17*po*S(20.,190.,Y0-p.y))*(1.-.5*zn*S(.1,.6,a.z)),gx=(texelFetch(uA,min(c+X,ivec2(uN)-1),0).z-texelFetch(uA,max(c-X,ivec2(0)),0).z)/(2.*dx);
  float w=mix(a.x,a.y,uC.y),pin=S(.10,.5,w)*S(.56,.66,T);
  // 滿的之後：厚的跑得快，薄的黏著
  float big=S(5.,15.,q.w);sl=mix(mix(12.+uC.w*big*big,sl,S(.72,.56,T)),sl,po)*(1.-pin);
  float k=uC.x*(1.+3.*pin)*mix(1.+1.2/(.8+q.x),1.,po);
  V=(V+dt*k*vec2(sl*(wigd(p.y)*po-7.*zn*gx),sl))/(1.+dt*k);
  V=clamp(V,vec2(-560.),vec2(560.,3200.));
  if(max(q.x,max(r.x,d.x))<.02&&po<.5)V*=.9;
  float A4=.25*(l.w+r.w+u.w+d.w);o=vec4(q.x,V,mix(A4,q.x,.09));}`;
// 每一步的後半：水照速度搬家，一滴都不會多、不會少
const MOV = COM + `out vec4 o;ivec2 g;vec4 s(int x,int y){return texelFetch(uS,clamp(g+ivec2(x,y),ivec2(0),ivec2(uN)-1),0);}
float lim(float a,float b){return a*b<=0.?0.:2.*a*b/(a+b);}
float fl(float hl2,float hl,float hr,float hr2,float v){float c=v*dt/dx;return v>0.?v*(hl+.5*lim(hl-hl2,hr-hl)*(1.-c)):v*(hr-.5*lim(hr-hl,hr2-hr)*(1.+c));}
void main(){g=ivec2(gl_FragCoord.xy);int sh=int(uQ.y);g.y-=sh;float vs=uQ.y*dx/dt;vec4 q=s(0,0),l=s(-1,0),r=s(1,0),u=s(0,-1),d=s(0,1);float l2=s(-2,0).x,r2=s(2,0).x,u2=s(0,-2).x,d2=s(0,2).x;
  float lm=.75*dx/dt,lx=.45*dx/dt;float h=q.x-dt/dx*(fl(l.x,q.x,r.x,r2,clamp(q.y,-lx,lx))-fl(l2,l.x,q.x,r.x,clamp(l.y,-lx,lx))+fl(u.x,q.x,d.x,d2,clamp(q.z-vs,-lm,lm))-fl(u2,u.x,q.x,d.x,clamp(u.z-vs,-lm,lm)));
  h=max(h,0.);vec2 p=O+gl_FragCoord.xy*dx;
  vec4 a=texelFetch(uA,ivec2(gl_FragCoord.xy),0);float hold=S(.12,.45,mix(a.x,a.y,uC.y));
  h=max(h-dt*(S(2.2,.9,h)*mix(1.4,38.,S(.5,.6,T))+28.*S(3.9,2.,q.w)*S(.60,.68,T)*S(.90,.84,T)*(1.-hold)+uD.y*h*S(5.,10.,q.w)*(1.-hold)+h*9.*S(.47,.34,a.a)*S(12.,7.,q.w)*S(.70,.78,T)*S(.91,.86,T)*(1.-hold)),0.);
  // 水膜本來就有厚有薄：薄的地方碎得快，厚的地方留下粗的水脊；字的筆畫有水補進來，筆畫旁邊的水先走
  // 厚薄左右、上下都要變：只有左右變的話，水會沿著直線破開，剩下一根一根直直的柱子
  {vec2 g=vec2(p.x,p.y-uC.z);g+=vec2(26.*(n2(g*.021+uD.x)-.5),0.);h-=dt*h*3.2*S(.60,.30,n2(vec2(g.x*.0150+g.y*.0050+uD.x*5.,g.y*.0125-g.x*.0040+uD.x)))*S(.49,.52,T)*S(.64,.58,T)*(1.-hold);}
  h-=dt*h*15.*S(.04,.20,a.x)*(1.-S(.08,.34,a.y))*S(.655,.72,T)*S(.95,.86,T);h+=dt*50.*max(12.5*S(.30,.75,a.y)-h,0.)*S(.57,.66,T);
  float ho=textureLod(uHo,(gl_FragCoord.xy-vec2(0.,uC.z/dx))/uN,0.).r;h=max(h-dt*70.*S(5.,1.,h)*S(.004,.02,T-ho)*(1.-hold)*S(.8,.7,T),0.);
  if(T<.5){float L=mix(lane(p),1.,S(.42,.52,T));h+=dt*mix(8.,34.,S(.34,.42,T))*max(6.2-h,0.)*S(60.,200.,O.y+8.+L*uQ.z-p.y);}
  if(gl_FragCoord.y<5.){h=step(T,.5)*(7.2+1.8*(n2(vec2(p.x*.021,uQ.z*.0085+uD.x))-.5)*2.+1.6*(n2(vec2(p.x*.05+9.,uQ.z*.019))-.5));}
  h=min(h,40.);float A4=.25*(l.w+r.w+u.w+d.w);o=vec4(h,q.yz,mix(A4,h,.09));}`;
// 表面：厚度抹勻一格、整條鼓起來（用很寬的模糊墊高）、再加上流動的起伏，然後算斜率給最後畫的那一步用
const WID = COM + `uniform vec4 uW;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/uW.zw,e=uW.xy/uW.zw;float a=0.,w=0.;for(int i=-3;i<=3;i++){float f=float(i),g=exp(-f*f*.16);a+=g*textureLod(uS,u+e*(f*1.4),0.).x;w+=g;}o=vec4(a/w);}`;
const HEI = COM + `out vec4 o;uniform sampler2D uWi;uniform vec4 uW,uW2;// uW：起伏多大、三層各自流了多遠；uW2：墊多高
float nz(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*f*(f*(f*6.-15.)+10.);ivec2 c=ivec2(i);const ivec2 M=ivec2(255);vec4 v=vec4(texelFetch(uNoise,c&M,0).r,texelFetch(uNoise,(c+ivec2(1,0))&M,0).r,texelFetch(uNoise,(c+ivec2(0,1))&M,0).r,texelFetch(uNoise,(c+1)&M,0).r);return mix(mix(v.x,v.y,f.x),mix(v.z,v.w,f.x),f.y)-.5;}
float wav(vec2 p){p.x-=wig(p.y)*.8;float x=p.x+26.*nz(vec2(p.x*.012+uD.x,(p.y-uW.y)*.0045));
  return uW.x*(13.*nz(vec2(x*.020+uD.x*3.,(p.y-uW.y)*.0052))+8.5*nz(vec2(x*.037+7.,(p.y-uW.z)*.0085+uD.x))+3.2*nz(vec2(x*.071+19.,(p.y-uW.w)*.019)));}
// 水慢下來以後，長條的流紋被表面張力收成一團一團
float lump(vec2 p){return uW2.z*(13.*nz(vec2(p.x*.0165+uD.x*5.,(p.y-uW.y)*.0140+uD.x))+7.*nz(vec2((p.x+p.y*.35)*.033+3.,(p.y-uW.z)*.029+11.)));}
void main(){vec2 u=gl_FragCoord.xy/uN,e=.5/uN;vec4 q=.25*(textureLod(uS,u+e,0.)+textureLod(uS,u-e,0.)+textureLod(uS,u+vec2(e.x,-e.y),0.)+textureLod(uS,u+vec2(-e.x,e.y),0.));
  q=mix(q,.25*(textureLod(uS,u+vec2(3.2*e.x,0.),0.)+textureLod(uS,u-vec2(3.2*e.x,0.),0.)+textureLod(uS,u+vec2(0.,3.2*e.y),0.)+textureLod(uS,u-vec2(0.,3.2*e.y),0.)),uW2.y);
  float w=.25*(textureLod(uWi,u+e,0.).x+textureLod(uWi,u-e,0.).x+textureLod(uWi,u+vec2(e.x,-e.y),0.).x+textureLod(uWi,u+vec2(-e.x,e.y),0.).x);
  o=vec4(q.x,min(q.x,12.)/12.*uW2.x*w+S(1.5,5.,q.w)*S(1.5,4.5,q.x)*((uW.x>0.?wav(O+gl_FragCoord.xy*dx):0.)+(uW2.z>0.?lump(O+gl_FragCoord.xy*dx):0.)),q.w,0.);}`;
const SUR = COM + `out vec4 o;vec2 H(ivec2 c){return texelFetch(uS,clamp(c,ivec2(0),ivec2(uN)-1),0).xy;}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);const ivec2 X=ivec2(1,0),Y=ivec2(0,1);vec2 h=H(c),l=H(c-X),r=H(c+X),u=H(c-Y),d=H(c+Y);o=vec4(h.x,(r.x+r.y-l.x-l.y)/(2.*dx),(d.x+d.y-u.x-u.y)/(2.*dx),texelFetch(uS,c,0).z);}`;
// 畫進 F。uK2：字蓋過來多少、交給 main 多少、水珠交接多少
const OUT = COM + `in vec2 p;in vec2 vUv;out vec4 o;uniform sampler2D uTo;uniform vec4 uK2;
vec4 cub(vec2 u){vec2 q=u*uN-.5,i=floor(q),f=q-i,f2=f*f,f3=f2*f;vec2 a=(1.-f)*(1.-f)*(1.-f)/6.,b=(3.*f3-6.*f2+4.)/6.,c=(-3.*f3+3.*f2+3.*f+1.)/6.,d=f3/6.,g0=a+b,g1=c+d,x0=(i-.5+b/g0)/uN,x1=(i+1.5+d/g1)/uN;
  return (textureLod(uS,vec2(x0.x,x0.y),0.)*g0.x+textureLod(uS,vec2(x1.x,x0.y),0.)*g1.x)*g0.y+(textureLod(uS,vec2(x0.x,x1.y),0.)*g0.x+textureLod(uS,vec2(x1.x,x1.y),0.)*g1.x)*g1.y;}
void main(){vec2 u=(p-O)/(uN*dx);vec4 f=vec4(0.);vec2 v=u*uN;vec4 q=cub(u);float h=q.x-1.2;
  if(h>-1.1){float ka=mix(3.5,13.,S(1.,6.,q.w)),R2=2.*ka*max(h,0.)+ka*ka*dot(q.yz,q.yz)+.05,R=sqrt(R2),n=min(2.*ka*h/R2,1.);if(n>-2.2){float e=exp(3.*n)-.0006;f=max(e,0.)*vec4(1.,R,-ka*q.yz/R)*(1.-uK2.z);}}
  float zo=S(.004,.09,textureLod(uA,u,0.).x);f*=1.-uK2.x*zo;if(uK2.y>0.)f+=uK2.y*textureLod(uTo,vUv,0.);if(f.x<=1e-5)discard;o=f;}`;
const CVR = COM + `in vec2 p;out vec4 o;void main(){vec2 u=(p-O)/(uN*dx);float a=0.;for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){a+=S(1.,4.,textureLod(uS,u+vec2(x,y)*3./uN,0.).w);}o=vec4(vec3(a/9.*(1.-S(.004,.06,textureLod(uA,u,0.).x)*S(.68,.77,T))),1.);}`;
const DRV = `#version 300 es
precision highp float;uniform vec4 uL[64];uniform vec2 uR;out vec2 q;flat out float r;void main(){vec4 a=uL[gl_InstanceID];vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=c*1.9;r=a.z;vec2 P=a.xy+q*r;gl_Position=vec4(P.x/uR.x*2.-1.,1.-P.y/uR.y*2.,0.,1.);}`;
const DRF = `in vec2 q;flat in float r;uniform float uA2;out vec4 o;void main(){float e=exp(3.*(1.-dot(q,q)))-.0006;if(e<=0.)discard;o=uA2*e*vec4(1.,r,q);}`;
const PEEK = COM + `out vec4 o;void main(){vec4 q=texelFetch(uS,ivec2(gl_FragCoord.xy),0),a=texelFetch(uA,ivec2(gl_FragCoord.xy),0);o=vec4(q.x/24.,q.z/400.,a.x,1.);}`;

SG.makeFilm = G => {
  const gl = G.gl, P = {}; for (const [k, s, v] of [['stat', STAT], ['hole', HOLE], ['vel', VEL], ['mov', MOV], ['wid', WID], ['hei', HEI], ['sur', SUR], ['out', OUT], ['cvr', CVR], ['drf', DRF, DRV], ['peek', PEEK]]) P[k] = G.program('水：' + k, s, v);
  let nx, ny, S, A, Ho, Su, Hh, Wi, wx, wy, Pk, H0 = 0, n = 0, B = null, drops = null, kd0 = TD, seedF = 0, tab = null, laneT = null, laneA = null, holes = null;
  const cover = G.target(98, 211, { ifmt: gl.RGBA8 });
  function alloc() { if (H0 === G.H) return; H0 = G.H; if (S) { [S.r, S.w, A, Ho, Su, Hh, Wi.r, Wi.w, Pk].forEach(G.free); } nx = Math.ceil((G.W - 2 * OX) / DX); ny = Math.ceil((G.H - OY + 44) / DX); S = G.pair(nx, ny); A = G.target(nx, ny); Ho = G.target(nx, ny); Su = G.target(nx, ny); Hh = G.target(nx, ny); wx = nx >> 1; wy = ny >> 1; Wi = G.pair(wx, wy); Pk = G.target(nx, ny, { ifmt: gl.RGBA8 }); }

  /* ---------- 時間：排的只有這些 ---------- */
  const speed = T => { const t = clamp((T - T0) / .39); let v = 1130 * 1.35 * t ** .35 / (.39 * SEC); if (T > .435) v = mix(v, 150, 1 - Math.exp(-(T - .435) / .034)); return v * (1 - .45 * ss(.6, .9, T)); };
  // 沖了多遠（點）
  tab = new Float64Array(N + 2); for (let i = 0; i <= N; i++) tab[i + 1] = tab[i] + speed((i + .5) / N) * DT;
  const far = T => { const x = clamp(T) * N, i = Math.min(N, Math.floor(x)); return mix(tab[i], tab[i + 1], x - i); };
  const wig = y => 9 * Math.sin(y * .0117 + seedF) + 4 * Math.sin(y * .029 + seedF * 2.7);
  const laneAt = x => { const u = clamp((x - OX) / (nx * DX)) * 255, i = Math.min(254, Math.floor(u)); return mix(laneA[i], laneA[i + 1], u - i); };
  function plan(seed) { const R = SG.rnd(seed * 7919 + 13); seedF = R() * 6.28;
    // 前緣：哪幾條跑得快
    laneA = new Float32Array(256); const K = []; let x = OX - 20 + 50 * R(); while (x < G.W - OX + 30) { const wide = R() < .42, w = wide ? 24 + 20 * R() : 11 + 6 * R(); K.push([x + w, w, wide ? .05 + .16 * R() : .10 + .30 * R() ** 1.2]); x += 2 * w + 14 + 34 * R() ** 1.5; }
    for (let k = 0, c = 20 + 60 * R(); k < 3; k++) { K.push([c, 8 + 3 * R(), .16 + .14 * R()]); c += 90 + 90 * R(); }
    for (let i = 0; i < 256; i++) { const X = OX + i / 255 * nx * DX; let a = .88 + .05 * Math.sin(X * .013 + seedF * 3) + .02 * Math.sin(X * .041 + seedF); for (const [c, w, k] of K) a += k * Math.exp(-(((X - c) / w) ** 4)); laneA[i] = clamp(a, .84, 1.36); }
    if (laneT) gl.deleteTexture(laneT); const d = new Float32Array(256 * 4); laneA.forEach((v, i) => d[i * 4] = v); laneT = G.tex({ w: 256, h: 1, type: gl.FLOAT, data: d });
    // 洞：一兩個很大的先破，中的跟著，小的最後才冒出來；從哪一邊先破每次不一樣。已經被別的洞吃掉的地方就不再破
    holes = []; const lean = (R() - .5) * 1.9, gx = Math.sin(lean), gy = Math.cos(lean), when = (X, Y) => clamp(.5 + ((X - 195) * gx + (Y - G.H / 2) * gy) / (G.H * .95)), gap = (X, Y) => Math.min(999, ...holes.map(h => Math.hypot(h[0] - X, h[1] - Y) - h[3]));
    const sow = (num, r0, r1, t0, t1, late, room) => { for (let k = 0, c = 0; k < 400 && c < num; k++) { const z = r0 + (r1 - r0) * R(), X = -10 + (G.W + 20) * R(), Y = -50 + (G.H + 80) * R(); if (gap(X, Y) < z * room) continue; holes.push([X, Y, t0 + (t1 - t0) * when(X, Y) + late * R(), z]); c++; } };
    sow(R() < .6 ? 2 : 1, 88, 128, .498, .540, .010, .72); sow(3 + 3 * R() | 0, 38, 66, .510, .590, .035, .55); sow(5 + 6 * R() | 0, 10, 24, .545, .640, .05, .9); }

  const env = i => { const T = i / N, hq = mix(5.6, 15, ss(.50, .60, T)) + 5 * ss(.68, .8, T), po = ss(.52, .46, T), a = mix(17000, 6000, po), a1 = .3 * a, b = .75 * (a - a1) / hq, cv = mix(.52, .26, po) * DX / DT, cm = cv * cv, hc = (-a1 + Math.sqrt(a1 * a1 + 8 * b * cm)) / (4 * b);
    return { uN: [nx, ny], uD: [seedF, 3.9 * ss(.66, .76, T) * ss(.95, .84, T), hc, cv], uQ: [T, 0, tab[i], speed(T)], uP: [a, a1, b, 8 * ss(.50, .62, T)], uC: [mix(34, 5, ss(.48, .64, T)), ss(.52, .66, T), Math.max(0, tab[i] - far(.5)), 950 * ss(.57, .74, T) * ss(1.0, .86, T)] }; };
  function step() { const u = env(n); gl.disable(gl.BLEND); u.uS = { tex: S.r.t }; u.uA = { tex: A.t }; u.uHo = { tex: Ho.t }; u.uLa = { tex: laneT }; G.pass(P.vel, S.w, u); S.swap();
    u.uQ[1] = Math.round(tab[n + 1] / DX) - Math.round(tab[n] / DX); u.uS = { tex: S.r.t }; G.pass(P.mov, S.w, u); S.swap(); n++; if (n === Math.round((TD - .03) * N)) peek(); }
  function reset() { n = Math.floor(T0 * N); drops = null; drop(); gl.disable(gl.BLEND); for (const s of [S.r, S.w]) { gl.bindFramebuffer(gl.FRAMEBUFFER, s.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } }
  function run(T) { const m = Math.min(N, Math.floor(clamp(T) * N)); if (m < n) reset(); while (n < m) step(); }
  // 數水珠：把格子讀回來，每一格離邊多遠；從最深的地方開始放圓，拉長的就變成一串（水絲本來就會這樣勒斷）
  // 一口氣讀回來會讓整格停住等顯示卡，再數完要好幾十毫秒。所以先請顯示卡在背後送過來，到了再一格數一點
  let job = null; const drop = () => { if (job) { gl.deleteBuffer(job.b); gl.deleteSync(job.f); job = null; } };
  function peek() { drop(); G.pass(P.peek, Pk, { ...env(n), uS: { tex: S.r.t }, uA: { tex: A.t } }); const b = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, nx * ny * 4, gl.STREAM_READ); gl.readPixels(0, 0, nx, ny, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); job = { b, f: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), g: null, k: 0 }; gl.flush(); }
  // ms：這一格最多數幾毫秒；all：不等了，現在就要
  function tally(ms, all) { if (!job) return; if (!job.g) { if (!all && !(job.k++ && gl.getSyncParameter(job.f, gl.SYNC_STATUS) === gl.SIGNALED)) return; const d = new Uint8Array(nx * ny * 4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, job.b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); job.g = count(d); if (!all) return; }
    const t = performance.now(); let q; do q = job.g.next(); while (!q.done && (all || performance.now() - t < ms)); if (q.done) drop(); }
  function* count(d) { const m = nx * ny, e = new Float32Array(m), L = [], C = [];
    for (let i = 0; i < m; i++) e[i] = d[i * 4] < 11 || d[i * 4 + 2] > 6 ? 0 : 99; const go = (i, x, y, s) => { if (!e[i]) return; let v = e[i]; if (x > 0) v = Math.min(v, e[i - s] + 1); if (y > 0) { v = Math.min(v, e[i - s * nx] + 1); if (x > 0) v = Math.min(v, e[i - s * nx - s] + 1.414); if (x < nx - 1) v = Math.min(v, e[i - s * nx + s] + 1.414); } e[i] = v; };
    for (let i = 0; i < m; i++) { go(i, i % nx, i / nx | 0, 1); if (i % 9000 === 0) yield; } for (let i = m - 1; i >= 0; i--) { go(i, nx - 1 - i % nx, ny - 1 - (i / nx | 0), -1); if (i % 9000 === 0) yield; }
    // 一條水絲會勒成幾顆，兩顆的距離大約是它半寬的五倍；水平均分給最近的那一顆
    const lab = new Int32Array(m), nb = [1, -1, nx, -nx]; let nl = 0; for (let i = 0; i < m; i++) { if (!e[i] || lab[i]) continue; lab[i] = ++nl; const q = [i]; while (q.length) { const j = q.pop(); for (const k of nb) if (e[j + k] && !lab[j + k]) { lab[j + k] = nl; q.push(j + k); } } if (nl % 40 === 0) yield; }
    for (let i = 0; i < m; i++) if (e[i] > .9) C.push(i); yield; C.sort((a, b) => e[b] - e[a] || a - b); yield; let z = 0; const own = new Int32Array(m); let Q = [];
    for (const i of C) { const x = i % nx, y = i / nx | 0, r = e[i]; if (L.length >= 90) break; if (++z % 1500 === 0) yield; if (L.some(a => a.lab === lab[i] && Math.hypot(a.i - x, a.j - y) < 2.3 * (a.e + r))) continue; L.push({ i: x, j: y, e: r, lab: lab[i], c: 0, X: 0, Y: 0, V: 0 }); own[i] = L.length; Q.push(i); }
    while (Q.length) { const N = []; for (const j of Q) { const a = L[own[j] - 1]; a.c++; a.X += j % nx; a.Y += j / nx | 0; a.V += d[j * 4 + 1]; for (const k of nb) if (e[j + k] && !own[j + k]) { own[j + k] = own[j]; N.push(j + k); } } Q = N; yield; }
    drops = L.map(a => ({ x: OX + (a.X / a.c + .5) * DX, y: OY + (a.Y / a.c + .5) * DX, vy: a.V / a.c / 255 * 400, r: Math.min(Math.sqrt(a.c / Math.PI), a.e * 1.75) * DX })).filter(a => a.r > 2.9 && a.x > -8 && a.x < G.W + 8 && a.y > 0 && a.y < G.H + 6).sort((a, b) => b.r - a.r).slice(0, 44); }

  const film = {
    cover,
    begin(o) { alloc(); B = o; plan(o.seed || 1); const u = { uN: [nx, ny], uD: [seedF, 0, 0, 0] }; gl.disable(gl.BLEND); G.pass(P.stat, A, { ...u, uTo: { tex: o.to.t }, uFrom: { tex: o.from.t } });
      const v = new Float32Array(40 * 4); holes.forEach((h, i) => v.set([h[0], h[1], h[2], h[3]], i * 4)); G.pass(P.hole, Ho, { ...u, uHn: [holes.length, 0, 0, 0], uH: { v4: v } }); reset(); },
    front(x, T) { if (!B || T <= T0) return -99; let y = 0; for (let k = 0; k < 3; k++) y = OY + 8 + mix(laneAt(x - wig(y)), 1, ss(.42, .52, T)) * far(T); return y; },
    ink: T => ss(.955, .995, T),
    draw(T, F) { if (!B) return; run(T); if (job) { /* 數好的那一刻才開始換成水珠；太晚就不等了 */ tally(3.5, T > .965); kd0 = Math.max(TD, T); if (drops) for (const d of drops) d.y += d.vy * (kd0 - TD + .03) * SEC; /* 數的這段時間水還在往下走，補上去 */ } const u = env(Math.min(n, N)), f = far(T), q = { ...u, uS: { tex: S.r.t }, uA: { tex: A.t }, uHo: { tex: Ho.t }, uLa: { tex: laneT } };
      gl.disable(gl.BLEND); if (T <= T0) { gl.bindFramebuffer(gl.FRAMEBUFFER, cover.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return; }
      G.pass(P.wid, Wi.w, { ...q, uW: [1, 0, wx, wy] }); Wi.swap(); G.pass(P.wid, Wi.w, { ...q, uS: { tex: Wi.r.t }, uW: [0, 1, wx, wy] }); Wi.swap();
      G.pass(P.hei, Hh, { ...q, uWi: { tex: Wi.r.t }, uW: [1 - ss(.48, .61, T), f * .92, f * 1.1, f * 1.3], uW2: [mix(1.5, .5, ss(.5, .7, T)), mix(.8, .22, ss(.46, .6, T)), .8 * ss(.48, .60, T) * (1 - ss(.63, .76, T)), 0] }); G.pass(P.sur, Su, { ...q, uS: { tex: Hh.t } }); q.uS = { tex: Su.t }; G.pass(P.cvr, cover, q);
      const kd = drops ? ss(kd0, Math.max(.975, kd0 + .03), T) : 0; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      // 前半段水還沒沖到的地方是空的，不用算（最快的那幾條是 1.36 倍，前面甩出去的還要再多留）
      const low = T < .5 ? OY + 150 + f * 1.6 : G.H; if (low < G.H) { gl.enable(gl.SCISSOR_TEST); const y = Math.floor((1 - Math.max(0, low) / G.H) * F.h); gl.scissor(0, y, F.w, F.h - y); }
      G.pass(P.out, F, { ...q, uTo: { tex: B.to.t }, uK2: [ss(.70, .82, T), ss(.63, .73, T) * mix(8, 1, ss(.69, .82, T)) * (1 - film.ink(T)), kd, 0] }); gl.disable(gl.SCISSOR_TEST);
      if (kd > 0 && drops.length) { const v = new Float32Array(64 * 4); drops.forEach((d, i) => v.set([d.x, d.y, d.r, 0], i * 4)); G.use(P.drf, F, { uL: { v4: v }, uA2: kd }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drops.length); }
      gl.disable(gl.BLEND); },
    left() { if (B && !drops) { run(1); tally(0, true); } return (drops || []).map(d => ({ ...d })); },
    get dbg() { return { n, nx, ny, S, A, Ho, Su, drops, holes, P }; },
  };
  return film;
};
})();
