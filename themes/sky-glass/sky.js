// 窗外的世界：天空、雲、海、岬角、燈塔、太陽、月亮。三種天氣（0 放晴、1 雨夜、2 結霜的清晨）。
// 做法：
//   1. 雲、雲海很貴，一次只算十六分之一的點，慢慢累積。存的不是顏色，是「照到多少太陽、多少天光、透過去多少」，
//      所以太陽一動，顏色馬上跟著變，只有影子的位置晚一點點到。
//   2. 岬角、燈塔、遠山的形狀不會動，一開始算一次（顏色和表面朝哪邊），之後每一格重新打光。
//   3. 天空的顏色是真的大氣散射（空氣、霧氣、臭氧），太陽高度變了才重算。
//   4. 海每一格重畫：同一片會動的水面，拿來反射天空、折射水底、聚出光紋。
(() => {
'use strict';
const SG = window.SG, { TAU, clamp, mix, ss, rnd } = SG;
const EW = 768, EH = 1152, LAMP = [-.25, .2255];

/* ---------- 大氣（JS 這份只算太陽光穿過空氣以後剩下什麼顏色） ---------- */
const RG = 6371, RT = 6471, bR = [5.8e-3, 13.56e-3, 33.1e-3], bO = [.65e-3, 1.88e-3, .085e-3], bM = 4.2e-3;
// 畫面上的高度（t.y）換成真的仰角：快落下的那一段拉長，金色的時間才夠久
const elev = y => y > 0 ? 22 * y + 42 * y * y : 60 * y;
function sunThrough(el, alt) {
  const e = el * Math.PI / 180, c = Math.cos(e), s = Math.sin(e), r0 = RG + alt, b = r0 * s, low = b < 0 ? Math.sqrt(r0 * r0 - b * b) - RG : 99, vis = ss(-6, 5, low); if (vis <= 0) return [0, 0, 0];
  const L = -b + Math.sqrt(b * b - r0 * r0 + RT * RT); let R = 0, M = 0, O = 0; const n = 60; for (let i = 0; i < n; i++) { const a = (i / n) ** 1.6 * L, z = ((i + 1) / n) ** 1.6 * L, m = (a + z) / 2, h = Math.max(0, Math.hypot(c * m, r0 + s * m) - RG), w = z - a; R += Math.exp(-h / 8) * w; M += Math.exp(-h / 1.2) * w; O += Math.max(0, 1 - Math.abs(h - 25) / 15) * w; }
  return [0, 1, 2].map(i => vis * Math.exp(-(bR[i] * R + bM * M + bO[i] * O)));
}
const table = (T, x) => { if (x <= T[0][0]) return T[0].slice(1); for (let i = 1; i < T.length; i++) if (x <= T[i][0]) { const a = T[i - 1], b = T[i], k = (x - a[0]) / (b[0] - a[0]); return a.slice(1).map((v, j) => mix(v, b[j + 1], k)); } return T[T.length - 1].slice(1); };

/* ---------- 著色程式共用的部分 ---------- */
const HEAD = `in vec2 vUv;in vec2 p;out vec4 o;
vec3 td(vec2 t){return normalize(vec3(t,1.));}
`;
const v3 = a => `vec3(${a.map(x => x.toFixed(5)).join(',')})`;

/* 立體雜訊：紅＝柔的，綠藍透明＝一球一球（大、中、小），四面都接得起來 */
const N3 = 128;
const N3F = HEAD + `uniform float uZ;
float wo(vec3 p,float n){vec3 i=floor(p),f=p-i;float d=9.;for(int z=-1;z<2;z++)for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec3 g=vec3(x,y,z),r=g+h33(mod(i+g,n)+n*3.7)-f;d=min(d,dot(r,r));}return 1.-sqrt(d);}
float vn(vec3 p,float n){vec3 i=floor(p),f=p-i;f=f*f*(3.-2.*f);float s=0.;for(int k=0;k<8;k++){vec3 g=vec3(k&1,(k>>1)&1,k>>2),w=mix(1.-f,f,g);s+=w.x*w.y*w.z*h33(mod(i+g,n)+n*1.3).x;}return s;}
void main(){vec3 q=vec3(vUv,uZ);o=vec4(vn(q*5.,5.)*.55+vn(q*10.,10.)*.3+vn(q*20.,20.)*.15,wo(q*6.,6.),wo(q*12.,12.),wo(q*24.,24.));}`;

/* ---------- 積雲的形狀：大球上長中球、中球上長小球，像花椰菜。先全部排好，存成一塊立體的圖 ---------- */
const VB = { a: [-.58, -.03, -.24], b: [.46, .67, .24], n: [208, 140, 96] };
function puffs() {
  const R = rnd(4021), P = [], root = [
    // 主塔：下面寬，中間細一點，上面一個大頭往右邊鼓出來，還有兩三個正在往上冒
    [-.330, .110, .05, .118], [-.205, .100, .02, .096], [-.440, .095, .07, .080], [-.315, .235, .05, .098], [-.235, .215, .02, .070], [-.400, .245, .08, .064],
    [-.268, .385, .03, .112], [-.352, .372, .06, .070], [-.180, .360, .01, .056], [-.300, .478, .04, .062], [-.228, .480, .01, .060], [-.180, .430, .00, .040], [-.262, .534, .03, .040], [-.345, .440, .07, .040], [-.205, .536, .02, .022],
    // 前面第二座，矮的，擋住主塔的腳
    [-.110, .105, -.04, .080], [-.118, .195, -.04, .062], [-.075, .240, -.03, .038], [-.140, .255, -.03, .034], [-.050, .165, -.03, .040],
    // 往右矮下去的肩膀
    [-.020, .082, .02, .056], [.035, .072, .03, .044], [.012, .120, .03, .030], [.082, .062, .04, .030], [.116, .058, .05, .020], [.140, .054, .05, .012],
    // 旁邊自己一朵、一片的小雲
    [.196, .088, .06, .010], [.212, .091, .06, .016], [.232, .096, .06, .023], [.256, .099, .06, .027], [.281, .094, .06, .021], [.302, .090, .06, .014], [.318, .088, .06, .009], [.330, .060, .08, .010], [.345, .062, .08, .013], [.362, .060, .08, .010], [.378, .059, .08, .007]
  ];
  const base = q => q[1] < .05 ? 0 : 1;
  const grow = (c, lv, kin) => { P.push([...c, lv]); if (lv >= 2) return; const n = lv ? 8 : c[3] > .07 ? 17 : 11, small = c[4] || (c[3] < .030 && !lv), S = []; for (let i = 0, tr = 0; i < n && tr < 90; tr++) {
    const u = R() * 2 - 1, a = R() * TAU, k = Math.sqrt(1 - u * u), d = [k * Math.cos(a), u, k * Math.sin(a) * .9 - .1]; if (d[1] < -.45 + .35 * R() || d[2] > .55) continue;
    if (small && d[1] < -.15) continue; const r = c[3] * (lv ? .28 + .30 * R() : .28 + .40 * R() ** 1.7), e = c[3] * (1.0 - .32 * R()) - r * .25, q = [c[0] + d[0] * e, c[1] + d[1] * e * 1.02, c[2] + d[2] * e, r];
    if (S.some(s => Math.hypot(s[0] - q[0], s[1] - q[1], s[2] - q[2]) < (s[3] + r) * .62)) continue; if (kin.some(s => s !== c && s[3] - Math.hypot(s[0] - q[0], s[1] - q[1], s[2] - q[2]) > r * .7)) continue; S.push(q); i++; }
    for (const q of S) if (base(q) || lv) grow(q, lv + 1, lv ? S.concat(kin) : root); };
  for (const c of root) grow(c, 0, root); return P;
}
const PUFV = `#version 300 es
precision highp float;layout(location=0) in vec4 a;layout(location=1) in float l;uniform float uZ;uniform vec3 uA,uB;out vec2 q;flat out vec4 k;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;float m=a.w+(l<.5?.14:l<1.5?.06:.03),dz=uZ-a.z;q=c*m;k=vec4(a.w,dz,l,m);vec2 x=(a.xy+q-uA.xy)/(uB.xy-uA.xy)*2.-1.;gl_Position=abs(dz)>m?vec4(2.,2.,0.,1.):vec4(x,0.,1.);}`;
const PUFF = `#version 300 es
precision highp float;in vec2 q;flat in vec4 k;out vec4 o;void main(){float d=k.x-length(vec3(q,k.y));if(d<k.x-k.w)discard;o=vec4(d,k.z<1.5?d:-.2,k.z<.5?d:-.2,0.);}`;

// 太圓的球不像雲：整塊揉一揉（uZ.y＝0），再算每一點看得到多少天空、多少海面（uZ.y＝1），一起存起來
const KNEAD = HEAD + `precision highp sampler3D;uniform vec2 uZ;uniform sampler3D uVol,uN3;const vec3 VA=${v3(VB.a)},VS=${v3(VB.b.map((b, i) => b - VB.a[i]))};
vec3 w3(vec3 q){return vec3(textureLod(uN3,q,0.).r,textureLod(uN3,q+vec3(.31,.62,.17),0.).r,textureLod(uN3,q+vec3(.73,.11,.54),0.).r)-.5;}
// 轉個角度再取亂數，格子的方向才不會剛好是水平的
const mat3 TW=mat3(.64,.48,.60,-.60,.80,0.,-.48,-.36,.80);
void main(){vec3 q=VA+VS*vec3(vUv,uZ.x);if(uZ.y<.5){vec3 w=w3(TW*q*1.15)*.105+w3(q*TW*3.1+.2)*.026;w*=mix(.22,1.,S(.24,.14,q.x));w.y*=S(.03,.12,q.y);vec3 u=(q+w-VA)/VS;float f=textureLod(uVol,u,0.).r;o=vec4(q.x<.17?min(f,textureLod(uVol,u,3.1).r+.010):f);return;}
  float up=0.,dn=0.,n=0.;for(int i=0;i<10;i++){float a=float(i)*2.39996,y=1.-(float(i)+.5)*.16;vec3 d=vec3(cos(a)*sqrt(1.-y*y),y,sin(a)*sqrt(1.-y*y));float T=1.,l=.012;for(int j=0;j<5;j++){float f=textureLod(uVol,(q+d*l-VA)/VS,float(j)*.8).r;T*=1.-.9*S(-.3*l,.4*l,f);l*=1.75;}float w=.35+max(y,0.);up+=T*w;n+=w;}
  for(int i=0;i<4;i++){float a=float(i)*1.571+.4;vec3 d=normalize(vec3(cos(a),-1.1,sin(a)));float T=1.,l=.015;for(int j=0;j<4;j++){T*=1.-.9*S(-.3*l,.4*l,textureLod(uVol,(q+d*l-VA)/VS,float(j)*.8).r);l*=2.;}dn+=T*.25;}
  o=vec4(textureLod(uVol,(q-VA)/VS,0.).r,up/n,dn,1.);}`;

/* ---------- 天空的顏色：陽光在空氣裡散開 ---------- */
const AIRF = HEAD + `uniform vec4 uL,uD;uniform vec3 uMs,uGa,uGb;uniform float uMie;// uL：算光用的太陽方向和曝光；uD：畫面上的太陽、旁邊往上抬多少
const vec3 BR=${v3([5.8e-3, 13.56e-3, 33.1e-3])},BO=vec3(.65e-3,1.88e-3,.085e-3);const float BM=3.0e-3,BE=3.4e-3;
vec3 dn(float h){return vec3(exp(-h/8.),exp(-h/1.2),max(0.,1.-abs(h-25.)/15.));}
vec3 sunAt(vec3 P){float r=length(P),b=dot(P,uL.xyz),lo=b<0.?sqrt(max(r*r-b*b,0.))-${RG}.:99.,vis=S(-2.,3.,lo);if(vis<=0.)return vec3(0.);float len=-b+sqrt(max(b*b-r*r+${RT}.*${RT}.,0.)),a=0.;vec3 s=vec3(0.);
  for(int i=1;i<=12;i++){float z=float(i)/12.;z=z*z*len;s+=dn(max(length(P+uL.xyz*(a+z)*.5)-${RG}.,0.))*(z-a);a=z;}return vis*exp(-(BR*s.x+BE*s.y+BO*s.z));}
void main(){vec2 t=e2t(vUv);float up=max(t.y,0.)+uD.z*max(abs(t.x)-.36,0.);vec3 d=normalize(vec3(t.x,max(up,.001),1.)),P=vec3(0.,${RG}.05,0.);float m=dot(td(t),td(uD.xy)),g=.80;
  float b=dot(P,d),len=min(-b+sqrt(b*b-dot(P,P)+${RT}.*${RT}.),700.),a=0.,pr=.0597*(1.+m*m),pm=.1194*(1.-g*g)*(1.+m*m)/((2.+g*g)*pow(1.+g*g-2.*g*m,1.5));vec3 T=vec3(0.),c=vec3(0.);
  for(int i=1;i<=24;i++){float z=float(i)/24.;z=z*z*len;vec3 q=P+d*(a+z)*.5,n=dn(max(length(q)-${RG}.,0.));float ds=z-a;T+=n*ds*.5;vec3 k=exp(-(BR*T.x+BE*T.y+BO*T.z));T+=n*ds*.5;vec3 sl=sunAt(q);c+=k*ds*(sl*(BR*n.x*pr+BM*uMie*n.y*pm)+(BR*n.x+BM*n.y)*uMs);a=z;}
  c*=uL.w*mix(uGa,uGb,S(0.,.62,up));float y=dot(c,vec3(.3,.5,.2));c=mix(vec3(y),c,uD.w);c.b+=y*uMie*.05;o=vec4(max(c,0.),1.);}`;

/* ---------- 一次只算十六分之一的點 ---------- */
// 每支雲的程式只要寫 march(方向, 一點有多寬, 亂數)
const MARCH = HEAD + `precision highp sampler3D;
uniform vec4 uJit,uL;uniform vec3 uSz;uniform sampler3D uN3;uniform vec4 uT;// uJit：這次算哪一格、點裡面的偏移；uL：光的方向；uSz：整張多大、是不是全景圖；uT：時間
vec4 N(vec3 q){return textureLod(uN3,q,0.);}vec4 Nl(vec3 q,float l){return textureLod(uN3,q,l);}
vec4 march(vec2 t,float px,float h);
void main(){vec2 g=floor(gl_FragCoord.xy)*4.+uJit.xy,u=(g+.5+uJit.zw)/uSz.xy;vec2 t;float px;if(uSz.z>.5){t=e2t(u);vec2 s=u*2.-1.;px=2.*EA.y/uSz.y*pow(max(1.-s.y*s.y,.05),-1.5);}else{t=p2t(vec2(u.x,1.-u.y)*uR);px=390./uSz.x/FO;}
  o=march(t,px,h2(g+fract(uT.w*.6180340)*97.));o=clamp(o,-8.,60.);}
`;
// 把算好的點放回大圖。uAll＝1 時整張先鋪一次粗的
const PUTF = HEAD + `uniform sampler2D uQ;uniform vec4 uJit;uniform float uAll;void main(){ivec2 i=ivec2(gl_FragCoord.xy);if(uAll>.5){o=textureLod(uQ,(gl_FragCoord.xy-uJit.xy-.5+2.)/4./vec2(textureSize(uQ,0)),0.);return;}if((i.x&3)!=int(uJit.x)||(i.y&3)!=int(uJit.y))discard;o=texelFetch(uQ,i>>2,0);}`;

/* 放晴的積雲。紅＝太陽、綠＝天光、藍＝海面反上來的光、透明＝後面的天透過來多少 */
const M0 = MARCH + `uniform sampler3D uVol;
const vec3 VA=${v3(VB.a)},VS=${v3(VB.b.map((b, i) => b - VB.a[i]))};
vec4 F(vec3 q,float l){return textureLod(uVol,(q-VA)/VS,l);}
const float AMP=.031;const mat3 TW=mat3(.64,.48,.60,-.60,.80,0.,-.48,-.36,.80);
// 表面：球的外面再長出更小的球，一層比一層細
float body(vec3 q,float fine,float fr){if(fr<-AMP)return fr;vec3 u=q+vec3(uT.y,-uT.x*.0016,0.);vec4 a=N(TW*u*3.4+vec3(.1,0.,.3));float e=(a.g-.52)*.0215+(a.b-.52)*.0085;
  if(fine>0.){vec3 v=u*TW;vec4 b=N(v*11.7+vec3(.4,-uT.x*.004,.2));e+=((b.g-.52)*.0062+(b.b-.52)*.0030)*fine;}
  return fr+e;}
float dens(vec3 q,float fine,float fr){float d=body(q,fine,fr);if(d<-.02)return 0.;float so=N(q*1.9+.37).r,w=mix(.0030,.020,S(.50,.72,so)*S(.42,.02,q.y));float bs=.043+.016*so;return S(-w*.5,w*.5,d)*mix(.30,1.,S(0.,.016,d))*S(bs-.005,bs+.012,q.y);}
vec4 march(vec2 t,float px,float h){
  vec3 b1=VA+VS;if(t.x<VA.x+.01||t.x>b1.x-.01||t.y<0.||t.y>b1.y-.01)return vec4(0.,0.,0.,1.);
  const float K=300.;float z=VA.z+.02+h*.004,T=1.;vec3 c=vec3(0.);
  for(int i=0;i<200;i++){if(z>b1.z-.01||T<.012)break;vec3 q=vec3(t,z);vec4 vq=F(q,0.);float f=vq.r;if(f<-AMP){z+=max((-f-AMP)*.42,.0024);continue;}
    float d=dens(q,1.,f),st=.0028+.0012*h;if(d>.01){
      float s=0.,l=.0035*(.85+.3*h);vec3 g=q;for(int j=0;j<8;j++){g+=uL.xyz*l;s+=(j<3?dens(g,1.,F(g,0.).r):S(-l*.55,l*.45,F(g,log2(l*150.)).r)*S(.036,.062,g.y))*l;l*=1.62;}s*=K;
      float r2=F(q,2.2).r,ao=vq.g*(.55+.45*S(.016,-.018,r2)),up=S(.0,.5,q.y);
      float w1=.011,g0=F(q,1.6).r;vec3 nn=vec3(F(q+vec3(w1,0.,0.),1.6).r,F(q+vec3(0.,w1,0.),1.6).r,F(q+vec3(0.,0.,w1),1.6).r)-g0;float la=dot(nn,uL.xyz)/max(length(nn),1e-4);la=S(.75,-.75,la);float lit=((.88*exp(-s*.8)+.10*exp(-s*.16))*(.20+.80*la)+.040*exp(-s*.03))*(.66+.34*sat(ao*1.6)),a=1.-exp(-d*K*st);
      c+=T*a*vec3(lit,(.13+1.15*ao)*(.60+.40*up),(1.-.6*up)*(.12+vq.b));T*=1.-a;}
    z+=st;}
  T=max((T-.012)/.988,0.);return vec4(c,T);}`;

/* 雨夜的低雲：頭頂上一層破破的雲底，被鎮上的燈和燈塔從下面照。紅＝從下面照得到多少、綠＝天光、藍＝多遠 */
const M1 = MARCH + `
float dn(vec3 q,float l){vec3 u=q+vec3(uT.y*8.+uT.x*.012,0.,uT.x*.006);u.xz+=(vec2(Nl(u*.10,l).r,Nl(u*.10+.5,l).r)-.5)*2.4;float a=Nl(vec3(u.x,q.y*.8,u.z)*.060,l).r,g=Nl(vec3(u.x,q.y*1.5,u.z)*.085,l).g,b=Nl(vec3(u.x,q.y*2.,u.z)*.21+.3,l+1.).g,c=Nl(vec3(u.x,q.y*2.,u.z)*.47+.7,l+2.).g;float k=q.y-.85;return sat((a*.85+g*.34+b*.17+c*.08-.80+k*.62)*6.);}
vec4 march(vec2 t,float px,float h){if(t.y<-.01)return vec4(0.,0.,0.,1.);float y=max(t.y,.012);vec3 d=vec3(t.x,y,1.);float T=1.;vec3 c=vec3(0.);float lod=clamp(log2(px/y*9.6/y*.5),0.,6.);
  for(int i=0;i<22;i++){float k=(float(i)+h)/22.,H=.85+.75*k;vec3 q=d*(H/y);float r=dn(q,lod);if(r>.01){float s=0.;for(int j=1;j<4;j++)s+=dn(q-vec3(0.,float(j)*.08,0.),lod+.4);float a=1.-exp(-r*.8);c+=T*a*vec3(exp(-s*1.5),.35+.65*k,1.);T*=1.-a;}if(T<.02)break;}
  return vec4(c,T);}`;

/* 清晨的雲海：從高處往下看。紅＝太陽、綠＝天光、藍＝多遠、透明＝透過去多少 */
const M2 = MARCH + `
// 雲頂的高度。l 是遠近，遠的看粗一點。大片的起伏上面長一團一團的，低的地方是縫
float top(vec2 w,float l){vec2 u=w+vec2(uT.y*3.,uT.x*.005);u+=(vec2(Nl(vec3(u*.11,.31),l-2.).r,Nl(vec3(u*.11+.5,.77),l-2.).r)-.5)*1.5;vec4 a=Nl(vec3(u*vec2(.050,.078),.13+uT.x*.0004),l-2.),c=Nl(vec3(u*vec2(.115,.150)+.3,.71+uT.x*.0007),l-.6),e=Nl(vec3(u*.31+.6,.22+uT.x*.0012),l);float m=S(.30,.68,a.r);return m*.40+(c.g-.42)*(.30+.42*m)+(e.g-.5)*(.10+.14*m)+(e.b-.5)*.055-.10;}
float cl(vec3 q,float l,float fine){float H=top(q.xz,l),d=H-q.y;if(d<-.10)return d;if(fine>0.){vec3 u=q+vec3(uT.y*3.,-uT.x*.004,uT.x*.005);vec4 e=Nl(u*vec3(.74,.95,.74),l+1.);d+=((e.g-.5)*.080+(e.b-.5)*.036+(e.a-.5)*.018)*fine;}return d;}
vec4 march(vec2 t,float px,float h){if(t.y>-.0012)return vec4(0.,0.,1.,1.);float y=-t.y,D0=.34/y,D1=1.22/y,T=1.;vec3 c=vec3(0.);float D=D0,far=0.;const int N_=46;float st=(D1-D0)/float(N_);D+=st*h;vec3 L=uL.xyz;
  for(int i=0;i<N_+14;i++){if(D>D1||T<.015)break;vec3 q=vec3(t.x*D,1.-y*D,D);float l=clamp(log2(px*D*7.),0.,6.),w=.022+.003*D,d=cl(q,l,S(30.,9.,D));if(d<-.10){D+=max(st*.5,-d*.55/y*.6);continue;}float r=S(-w,w,d);
    if(r>.01){float s=0.,g=.035+.004*D;vec3 e=q;for(int j=0;j<6;j++){e+=L*g;s+=S(-w,w*1.6,cl(e,l,j<2?.7:0.))*g;g*=1.65;}
      float a=1.-exp(-r*st*y*34.*(1.+.2*D)),H2=top(q.xz,l+3.2),ao=S(-.34,.22,q.y-H2)*.65+S(.0,.55,q.y)*.35;c+=T*a*vec3(.74*exp(-s*15.)+.22*exp(-s*3.)+.05*exp(-s*.7),.10+.95*ao,min(D/60.,1.));T*=1.-a;}
    D+=st*(r>.01?.55:1.);}
  // 沒碰到雲的縫：看到底下更暗的一層
  c+=T*vec3(.04,.24,min(D1/60.,1.));return vec4(c,0.);}`;

/* ---------- 岬角、燈塔（形狀和材質只算一次） ---------- */
const LR = [-.66, -.03, -.09, .27];
const LANDF = HEAD + `uniform vec4 uRc;uniform vec3 uPt;// 範圍；點裡面的偏移、這次存哪一樣
float capeH(float x){float u=-x-.112;if(u<0.||u>.40)return -1.;float en=S(.40,.29,u);float sl=S(.135,.02,u);return -.03*(1.-en)+en*(.146*pow(S(0.,.118,u),.72)+.034*S(.15,.46,u)+(.030*(n2(vec2(x*34.,2.))-.5)+.012*(n2(vec2(x*96.,5.))-.5))*sl+.004*(n2(vec2(x*60.,9.))-.5)+.0022*n2(vec2(x*330.,4.)));}
// 岩石：一塊一塊的斷面。回傳：離裂縫多遠、這一塊朝哪邊歪、第幾塊
vec4 facet(vec2 q){vec2 i=floor(q),f=q-i;float a=9.,b=9.;vec2 id=vec2(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 g=vec2(x,y),r=g+.08+.84*h22(i+g)-f;float d=max(abs(r.x)+.35*abs(r.y),abs(r.y)*.9+.25*abs(r.x));if(d<a){b=a;a=d;id=i+g;}else b=min(b,d);}return vec4(b-a,h22(id+31.)-.5,h2(id+7.));}
float relief(vec2 t){return .060*fbm3(t*vec2(24.,9.)+3.)+.010*fbm3(t*vec2(90.,60.))+.0022*fbm3(t*330.);}
void main(){vec2 t=mix(uRc.xy,uRc.zw,vUv+uPt.xy),q=t-vec2(-.250,.148);vec3 alb=vec3(0.);vec3 n=vec3(0.,0.,1.);float a=0.,ao=1.,em=0.;
  float h=capeH(t.x),sh=-.0115-.0035*n2(vec2(t.x*50.,1.));
  // 旁邊兩塊礁石
  float r1=.017*sqrt(max(1.-pow((t.x+.104)/.013,2.),0.))+.004*n2(t.xx*vec2(300.,1.))-.0125,r2=.008*sqrt(max(1.-pow((t.x+.0925)/.007,2.),0.))+.003*n2(t.xx*vec2(400.,1.))-.0125;h=max(h,max(r1,r2));
  if(t.y<h&&t.y>sh){a=1.;float e=.0011,r=relief(t);vec2 g=vec2(relief(t+vec2(e,0.))-r,relief(t+vec2(0.,e))-r)/e;vec2 wq=t+(vec2(n2(t*vec2(60.,34.)),n2(t*60.+9.))-.5)*.017;mat2 tl=rot(.22);vec4 f1=facet(tl*wq*vec2(54.,26.)),f2=facet(tl*wq*vec2(150.,92.)+5.);
    n=normalize(vec3(-g*.75+vec2(0.,.26)+f1.yz*vec2(1.7,.8)+f2.yz*vec2(1.1,.8),1.));float dp=h-t.y,bed=fbm3(vec2(t.x*16.+t.y*8.,t.y*150.+t.x*34.));
    alb=mix(vec3(.17,.135,.105),vec3(.46,.385,.295),S(.15,.85,.10*f1.w+.14*f2.w+.9*bed-.08));alb*=.78+.44*fbm3(t*280.);alb=mix(alb,alb*vec3(1.12,.90,.70),S(.5,.75,fbm3(t*vec2(34.,60.)+20.))*.7);alb=mix(alb,alb*vec3(.34,.36,.31),S(.026,.004,t.y-sh+.012*(bed-.5)));
    ao=mix(.50,1.,S(0.,.10,f1.x))*mix(.74,1.,S(0.,.16,f2.x))*(.38+.62*S(.28,.60,fbm3(t*vec2(24.,9.)+3.)));
    // 草：頂上薄薄一層，左邊的坡比較多
    float gw=.0075+.050*S(.150,.40,-t.x-.112)+.020*(fbm3(t*vec2(52.,30.))-.5)+.010*(n2(vec2(t.x*420.,t.y*90.))-.5),gr=S(gw+.003,gw-.003,dp)*S(.10,.128,h);vec3 gc=mix(vec3(.055,.105,.022),vec3(.24,.23,.075),S(.35,.75,fbm3(t*vec2(90.,60.))));gc*=.55+.9*n2(vec2(t.x*520.,t.y*260.));gc=mix(gc,vec3(.022,.050,.014),S(.60,.72,fbm3(t*vec2(70.,95.)+9.)));
    alb=mix(alb,gc,gr);n=normalize(mix(n,vec3((n2(t*300.)-.5)*.5,.85,.75),gr));ao=mix(ao,.95,gr);}
  // 守燈塔的小屋
  {vec2 b=t-vec2(-.2905,.1475);float w=max(abs(b.x)-.0165,max(-b.y-.004,b.y-.0095)),rf=max(max(-(b.y-.0088),b.y-.0178),abs(b.x)-mix(.0188,.0125,sat((b.y-.0088)/.009))),ch=max(abs(b.x+.007)-.0015,abs(b.y-.0185)-.0032);
    if(ch<0.){a=1.;alb=vec3(.60,.56,.50);n=vec3(0.,.0,1.);ao=1.;}
    if(w<0.){a=1.;alb=vec3(.78,.76,.71)*(.92+.12*n2(t*600.));n=normalize(vec3(.12,.1,1.));ao=.62+.38*S(.0095,.0065,b.y);for(int i=0;i<3;i++){vec2 k=abs(b-vec2(-.0105+.0105*float(i),i==1?.0015:.0030))-(i==1?vec2(.0015,.0044):vec2(.0017,.0021));if(max(k.x,k.y)<0.){alb=i==1?vec3(.10,.16,.20):vec3(.035,.05,.07);em=i==1?0.:.55;}}}
    if(rf<0.){a=1.;alb=vec3(.46,.085,.045)*(.75+.35*step(.35,fract(b.y*620.)))*(.8+.4*n2(t*vec2(900.,300.)));n=normalize(vec3(.05,.75,.70));ao=1.;}}
  // 燈塔：往上收，頂上是平台、玻璃燈室、紅色圓頂
  float wd=mix(.0118,.0078,pow(sat((q.y+.004)/.066),.85))+.0022*exp(-max(q.y+.004,0.)*260.),k=q.x/wd;
  if(abs(k)<1.&&q.y>-.006&&q.y<.0655){a=1.;alb=vec3(.86,.85,.815);alb*=.93+.10*n2(vec2(k*9.,q.y*60.))-.05*S(.3,.8,n2(vec2(k*14.,q.y*16.)));n=vec3(k,.05,sqrt(max(1.-k*k,0.)));ao=.80+.20*S(.0655,.058,q.y);
    vec2 w=vec2(k*.0098+.0008,abs(mod(q.y-.008,.0205)-.0102));if(abs(w.x)<.00125&&w.y<.0026&&q.y>.010){alb=vec3(.05,.07,.09);em=.35;n=vec3(0.,0.,1.);}if(abs(w.x)<.0021&&q.y<.0068){alb=vec3(.40,.10,.05);}ao*=.72+.28*S(-.003,.010,q.y);}
  if(abs(q.x)<.0121&&abs(q.y-.0664)<.0014){a=1.;alb=vec3(.70,.69,.66);float x=q.x/.0121;n=vec3(x,q.y>.0668?.8:-.4,sqrt(max(1.-x*x,.02)));ao=.9;}
  if(abs(q.x)<.0118&&q.y>.0676&&q.y<.0722&&(abs(q.y-.0719)<.00032||abs(mod(q.x+.0002,.0019)-.00095)<.00022)){a=1.;alb=vec3(.32);n=vec3(0.,.3,1.);ao=1.;}
  if(abs(q.x)<.0060&&q.y>.0676&&q.y<.0840){a=1.;float x=q.x/.0060;alb=vec3(.075,.10,.12);n=vec3(x,0.,sqrt(1.-x*x));em=1.;if(abs(mod(q.x+.0015,.0030)-.0015)<.00034||q.y<.0700||q.y>.0832){alb=vec3(.50,.10,.07);em=0.;}ao=.95;}
  {vec2 e=(q-vec2(0.,.0838))/vec2(.0080,.0082);if(e.y>0.&&dot(e,e)<1.){a=1.;alb=vec3(.52,.055,.035);n=normalize(vec3(e.x,e.y+.12,sqrt(max(1.-dot(e,e),.02))));ao=1.;em=0.;}if(abs(q.y-.0840)<.0009&&abs(q.x)<.0092){a=1.;alb=vec3(.42,.045,.03);n=vec3(q.x/.0092,.5,.6);em=0.;}if(abs(q.x)<.0007&&q.y>.090&&q.y<.0985||length(q-vec2(0.,.0935))<.0015){a=1.;alb=vec3(.45,.08,.05);n=vec3(0.,.3,1.);}}
  o=uPt.z<.5?vec4(alb,1.)*a:vec4(normalize(n).xy,ao,em)*a;}`;

/* 清晨雲海上露出來的山：主峰和旁邊兩座。最後一格是多遠 */
const PR = [-.14, -.03, .66, .23];
const PEAKF = HEAD + `uniform vec4 uRc;uniform vec3 uPt;
float hgt(float x,vec4 m,float s){float u=x-m.x;float k=abs(u)*(u<0.?m.z:m.w);k=k*(1.-.22*S(0.,.16,abs(u)));return m.y-k+(n2(vec2(x*23.+s,s))-.5)*.022*S(.004,.05,abs(u))+(n2(vec2(x*66.+s,s*2.))-.5)*.010+(n2(vec2(x*190.,s))-.5)*.0036;}
float rl(vec2 t,vec4 m,float s){float d=max(m.y-t.y,.0)+.003,u=t.x-m.x+.010*(n2(t*vec2(46.,40.)+s)-.5);float a=u/pow(d,.74);float k=abs(n2(vec2(a*2.6+s,t.y*7.+s))-.5)*2.,k2=abs(n2(vec2(a*6.5+s,t.y*17.))-.5)*2.,k3=abs(n2(vec2(a*15.,t.y*36.+s))-.5)*2.;return -(k*.62+k2*.27+k3*.13+.20*fbm3(t*vec2(120.,90.)+s))*pow(d,.70)*.17;}
void main(){vec2 t=mix(uRc.xy,uRc.zw,vUv+uPt.xy);vec4 M[3];M[0]=vec4(.275,.142,.60,.66);M[1]=vec4(.455,.088,.50,.42);M[2]=vec4(.075,.058,.36,.44);vec3 alb=vec3(0.),n=vec3(0.,0.,1.);float a=0.,far=0.;
  for(int j=0;j<3;j++){int i=j==0?1:j==1?2:0;float s=float(i)*7.7+2.,h=hgt(t.x,M[i],s);if(t.y<h&&t.y>-.03){a=1.;far=i==0?.30:.62;float e=.0012,r=rl(t,M[i],s);vec2 g=vec2(rl(t+vec2(e,0.),M[i],s)-r,rl(t+vec2(0.,e),M[i],s)-r)/e;float u=t.x-M[i].x;n=normalize(vec3(-g.x*1.5+(u>0.?.45:-.45)*S(0.,.02,abs(u)),-g.y*.9+.55,.75));
      float dp=h-t.y,sn=S(.10,.82,n.y+.7*(fbm3(t*vec2(110.,150.)+s)-.5)+.45*S(.09,.0,dp)-.16);alb=mix(vec3(.24,.23,.27)*(.65+.7*fbm3(t*vec2(190.,150.))),vec3(.80,.82,.88),sn);}}
  o=uPt.z<.5?vec4(alb,1.)*a:vec4(n.xy,1.,far)*a;}`;

/* ---------- 會動的水面：四十幾道浪加起來，四邊接得起來。紅綠＝斜度、藍＝高低、透明＝斜度的平方（遠處糊掉以後還知道有多粗） ---------- */
const WAVES = (() => { const r = rnd(12), a = []; let i = 0; while (a.length < 44) { const k = 1.4 + 20 * (i++ / 44) ** 1.7, d = (r() - .5) * 2.5 * (.55 + .6 * r()) + Math.PI / 2, x = Math.round(Math.cos(d) * k), y = Math.round(Math.sin(d) * k); if (!x && !y) continue; const q = Math.hypot(x, y); a.push([x, y, .026 / q ** 1.62 * (.55 + .9 * r()), Math.sqrt(q) * 1.55 * (.85 + .3 * r()), r() * TAU]); } return a; })();
const WAVF = HEAD + `void main(){vec2 u=vUv*${TAU.toFixed(6)},g=vec2(0.);float h=0.,f,e;${WAVES.map(([x, y, a, w, f]) => `f=dot(u,vec2(${x}.,${y}.))+uTime*${w.toFixed(3)}+${f.toFixed(3)};e=${a.toFixed(6)}*exp(1.3*sin(f)-1.3);h+=e;g+=vec2(${x}.,${y}.)*e*cos(f);`).join('\n')}g*=${(1.3 * TAU).toFixed(5)};o=vec4(g,h,dot(g,g));}`;
/* 水底的光紋：一片水面把光折到水底，擠在一起的地方就亮。紅綠藍折的角度差一點點 */
const CAUW = (() => { const r = rnd(5), a = []; while (a.length < 24) { const k = 1.2 + a.length * .33, t = r() * TAU, x = Math.round(Math.cos(t) * k * 1.25), y = Math.round(Math.sin(t) * k * 1.25); if (!x && !y) continue; const q = Math.hypot(x, y); a.push([x, y, .0125 / q ** 1.32 * (.7 + .6 * r()), Math.sqrt(q) * 1.05 * (r() < .5 ? -1 : 1) * (.8 + .4 * r()), r() * TAU]); } return a; })();
const CAUV = `#version 300 es
precision highp float;layout(location=0) in vec2 a;uniform float uTm;out vec2 b;flat out vec3 k;
void main(){b=a;vec2 g=vec2(0.);${CAUW.map(([x, y, h, w, f]) => `g+=vec2(${x}.,${y}.)*${(h * TAU).toFixed(5)}*cos(${TAU.toFixed(5)}*dot(a,vec2(${x}.,${y}.))+uTm*${w.toFixed(3)}+${f.toFixed(3)});`).join('')}
float c=gl_InstanceID==0?.955:gl_InstanceID==1?1.:1.05;k=vec3(gl_InstanceID==0,gl_InstanceID==1,gl_InstanceID==2);gl_Position=vec4((a-g*c*.125)*2.-1.,0.,1.);}`;
const CAUF = `#version 300 es
precision highp float;in vec2 b;flat in vec3 k;out vec4 o;uniform float uN;void main(){vec2 u=dFdx(b),v=dFdy(b);o=vec4(k*min(abs(u.x*v.y-u.y*v.x)*uN*uN,14.),1.);}`;

/* ---------- 每一格把全部疊起來 ---------- */
const COMP = HEAD + `
uniform float uMode,uMx,uPx,uHot;// 0 畫面、1 全景圖、2 給海面反射用的小圖；換天氣時疊多少；畫面一點有多寬
uniform sampler2D uC,uAir,uRf,uLa,uLn,uPa,uPn,uW,uCa,uStir,uSt;
uniform vec4 uSun,uT;uniform vec3 uLg,uSc,uSh,uAm,uBo,uGr;// uSun：太陽、燈塔轉到哪、太陽有多低；uT：時間、風；uLg：光的方向；太陽的顏色（低處、高處）、天光、海面反光
vec3 air(vec2 t){return textureLod(uAir,t2e(vec2(t.x,max(t.y,.002))),0.).rgb;}
vec3 refl(vec2 t,float l){return textureLod(uRf,t2e(t),l).rgb;}
// 岬角。回傳：顏色、蓋住多少
vec4 solid(sampler2D A,sampler2D B,vec4 rc,vec2 t,vec3 sun,vec3 amb,vec3 lg,out vec4 g){vec2 u=(t-rc.xy)/(rc.zw-rc.xy);g=vec4(0.);if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)return vec4(0.);float l=uMode<.5?0.:uMode<1.5?.7:1.6;vec4 a=textureLod(A,u,l);if(a.a<.004)return vec4(0.);g=textureLod(B,u,l)/a.a;vec3 n=vec3(g.xy,sqrt(max(1.-dot(g.xy,g.xy),0.)));float d=dot(n,lg);
  return vec4(a.rgb/a.a*(sun*max(d,0.)*mix(.55,1.,g.z)+amb*g.z*(.62+.38*n.y)+uBo*(.30-.25*n.y)*g.z),a.a);}
vec4 waveT(vec2 w,float L,float a,vec2 dx,vec2 dy){mat2 m=rot(a);vec4 k=textureGrad(uW,m*w/L,m*dx/L,m*dy/L);k.rg=k.rg*m;return k;}
// 燈塔的光：會轉的錐，被雨和霧照出來。兩道，一前一後
// 浪的背面從這裡看不到，把斜度收到看得到的範圍
vec2 face(vec2 s,vec2 t){float lo=t.y*.62;s.y=.5*(s.y+lo+sqrt((s.y-lo)*(s.y-lo)+t.y*t.y*.10));return s;}
vec3 beam(vec3 d,float wd){vec3 P=vec3(${LAMP},1.)*6.,b=normalize(vec3(sin(uSun.z),.030,cos(uSun.z))),r=vec3(0.);for(int k=0;k<2;k++){float bb=dot(d,b),d1=-dot(d,P),e=-dot(b,P),dn=max(1.-bb*bb,1e-4),s=clamp((e-bb*d1)/dn,0.,60.),q=max(dot(d,P+b*s),0.);float w=wd+.050*s,x=length(P+b*s-d*q)/w;r+=mix(vec3(.86,.96,1.),vec3(.58,.44,.27),pow(max(-cos(uSun.z),0.),14.))*exp(-x*x)*(.80/(1.+s*.34))*min(1.,1./sqrt(dn)*.30)*(k==0?1.:.55);b=-b;b.y=.030;}return r;}
float facing(){return pow(max(-cos(uSun.z),0.),26.);}
// 一絲一絲的亂流
float thread(vec2 w,float a){w+=(vec2(n2(w*1.7+uT.x*.35),n2(w*1.7+9.-uT.x*.3))-.5)*1.3;return pow(1.-abs(n2(w*vec2(3.1,2.3)+uT.x*.2)*2.-1.),6.)*.6+pow(1.-abs(n2(w*vec2(7.3,5.1)-uT.x*.3)*2.-1.),6.)*.55*a;}
vec3 stirAt(vec2 t){if(uMode>1.5)return vec3(0.);vec2 u=t2p(t)/uR;u.y=1.-u.y;if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)return vec3(0.);vec3 s=textureLod(uStir,u,0.).rgb;return vec3(clamp(s.r,0.,1.5),clamp(s.gb,-3.,3.));}
// 太陽。高的時候中間亮到爆，亮度一路連續往外掉，沒有邊；貼近海面時空氣厚，圓盤才露出來。T：被雲擋掉以後剩多少
vec3 disc(float r,float T){float lo=S(.10,.015,uSun.y),q=r/.0142;vec3 wm=mix(vec3(1.),mix(vec3(1.,.90,.72),vec3(.92,.96,1.),S(.05,.12,r)),S(.008,.045,r));
  float core=mix(46./(1.+q*q*q*q),8.*S(.0275,.0215,r)*(1.-.4*r*r/.0007)+1.1*exp(-max(r-.022,0.)*60.),lo);
  return uSh*wm*(core*mix(T*T,T,lo)+(.60*exp(-r*29.)+.085*exp(-r*10.5)+.014*exp(-r*4.))*(.35+.65*T))*S(-.06,.0,uSun.y);}
vec3 scene(vec2 t,vec4 k,float px);vec2 PX;
// 方向 t 在這張圖的哪裡
vec2 uvOf(vec2 t){if(uMode>.5)return t2e(t);vec2 q=t2p(t)/uR;return vec2(q.x,1.-q.y);}
void main(){vec2 t;float px=uPx;PX=vec2(px);if(uMode<.5)t=p2t(p);else{t=e2t(vUv);vec2 s=vUv*2.-1.;px=2.*EA.y/(uMode<1.5?${EH}.:576.)*pow(max(1.-s.y*s.y,.02),-1.5);PX=vec2(2.*EA.x/(uMode<1.5?${EW}.:384.)*pow(max(1.-s.x*s.x,.02),-1.5),px);}
  // 太陽正在動的時候，相鄰的點是不同時候算的：四乘四平均掉，停下來再變銳利
  vec4 k=textureLod(uC,vUv,0.);if(uHot>0.){vec2 e=1./vec2(textureSize(uC,0));k=mix(k,.25*(textureLod(uC,vUv+e,0.)+textureLod(uC,vUv-e,0.)+textureLod(uC,vUv+vec2(e.x,-e.y),0.)+textureLod(uC,vUv+vec2(-e.x,e.y),0.)),uHot);}vec3 c=scene(t,k,px);c=max(c,0.);if(uMode<.5)c*=1.+.018*(h2(gl_FragCoord.xy)-.5);else c=min(c,4.);o=vec4(c,uMx);}
`;

/* 放晴 */
const C0 = COMP + `
vec3 grade(vec3 c,float up){return c;}
vec3 sky(vec2 t){return grade(air(t),t.y);}
vec3 upper(vec2 t,vec4 k){
  vec3 c=sky(t);float mu=length(t-uSun.xy);
  if(k.a<.999){float hi=S(.02,.45,t.y);vec3 su=mix(uSc,uSh,hi);vec3 cl=su*k.r+uAm*k.g+uBo*k.b;
    float rim=k.a*(1.-k.a)*4.;cl+=su*rim*(.10+1.6*uSun.w)*exp(-mu*4.5);
    float hz=exp(-max(t.y,0.)*15.)*.50;vec3 far=sky(vec2(t.x,.012));cl=mix(cl,far*(1.-k.a),hz);c=c*k.a+cl;}
  // 太陽低的時候，光從雲的縫裡一道一道射出來：從這一點往太陽走，看被雲擋掉多少。太陽有大小，離雲越遠影子的邊越糊；只看一條線的話，天上會多一道利利的斜線
  if(uMode<.5&&uSun.w>.02&&mu>.02){float a=0.,j=h2(gl_FragCoord.xy),j2=h2(gl_FragCoord.yx+17.);vec2 e=(vec2(uSun.x,max(uSun.y,.012))-t)*.92;float le=length(e);vec2 n=vec2(-e.y,e.x)/max(le,1e-3);for(int i=0;i<18;i++){float s=(float(i)+j)/18.;vec2 q=t+e*s+n*(fract(float(i)*.618034+j2)-.5)*min(s*le,.7)*.34;a+=textureLod(uC,uvOf(vec2(q.x,max(q.y,.012))),0.).a;}a/=18.;a=mix(a,.80,S(.35,.95,mu));
    c+=mix(uSc,uSh,.5)*uSun.w*S(-.05,.02,uSun.y)*(a*a*(.30*exp(-mu*3.6)+.05*exp(-mu*1.3))-.012);}
  if(uMode<.5)c+=disc(mu,k.a);
  else c+=uSh*(.10*exp(-mu*9.)+.03*exp(-mu*4.))*S(-.06,.02,uSun.y);
  return c;}
vec3 sea(vec2 t,float px){
  vec3 st=stirAt(t);t+=st.yz*vec2(-.006,.004)*S(0.,.05,-t.y);t.y=min(t.y,-.0006);
  float D=1./max(-t.y,.0028);vec2 w=vec2(t.x*D,D),v=w+uT.y*vec2(.3,-.2);vec2 dx=vec2(D,0.)*PX.x,dy=vec2(t.x*D*D,D*D)*PX.y;
  vec4 a=waveT(v,7.3,.12,dx,dy),b=waveT(v+3.1,2.35,-.35,dx,dy),e=waveT(v+7.7,.74,.42,dx,dy),e2=waveT(v+1.7,.27,-.8,dx,dy);
  vec2 s=a.rg*.30+b.rg*.34+e.rg*.30+e2.rg*.20+st.x*(b.rg*.5+e.rg*.5);float ro=max(a.a*.09+b.a*.1156+e.a*.09+e2.a*.04-dot(s,s),0.)+.0006;s=face(s,t);
  vec3 d=td(t),n=normalize(vec3(-s.x,1.,-s.y));
  // 水深：近處淺，往外越來越深；底下有白沙，也有一塊一塊的海草和石頭
  float z=.95+.42*max(D-2.2,0.)+1.1*(fbm3(w*.16+3.)-.42)*S(2.,7.,D)+.012*max(D-9.,0.)*max(D-9.,0.);z=max(z,.35);
  vec3 q=refract(d,n,.75);vec2 bw=w+q.xz/max(-q.y,.12)*z*.33;
  float cs=max(uLg.y,.12);vec2 cu=bw*.42,cdx=dx*.42,cdy=dy*.42;vec3 ca=textureGrad(uCa,cu,cdx,cdy).rgb;ca=mix(ca,textureGrad(uCa,cu*mat2(.71,.71,-.71,.71)*.62+.37,cdx*.62,cdy*.62).rgb,.35);ca=pow(ca,vec3(1.15));
  float weed=S(.50,.62,fbm3(bw*vec2(.42,.30)+11.))*S(3.4,6.,D);vec3 sand=mix(vec3(.66,.60,.47),vec3(.58,.55,.46),n2(bw*2.7));sand*=.90+.16*n2(vec2(bw.x*3.+2.*n2(bw*1.4),bw.y*17.));sand=mix(sand,vec3(.07,.10,.06),weed*.80);
  vec3 K=vec3(.42,.062,.046);float path=z*(1./max(-q.y,.3)+1./cs*.75);vec3 T=exp(-K*path);
  vec3 bed=sand*(uSc*cs*(.30+.78*ca)*.86+uAm*.55);
  vec3 body=(uSc*cs*.60+uAm*.75)*mix(vec3(.004,.150,.190),vec3(.003,.040,.105),S(4.,26.,D));
  vec3 c=bed*T+body*(1.-exp(-K*path*vec3(1.1,1.4,1.5)-path*.05));
  // 反射：越遠越斜，反射越多；浪的斜面各自照到不同的天
  float co=max(dot(-d,n),.0);float F=.02+.98*pow(1.-clamp(co+.10*sqrt(ro)*2.,0.,1.),5.);F=min(F,.62);
  vec3 r=reflect(d,n);r.y=abs(r.y)+.02+sqrt(ro)*.35+.09+.13*S(3.,30.,D);vec2 rt=r.xy/max(r.z,.15);vec3 rf=refl(rt,clamp(3.9+ro*30.+1.2*S(5.,40.,D),3.9,5.6));
  c=c*(1.-F)+rf*F*mix(.70,1.,uSun.w);
  // 陽光正下方的碎光：每一小片水面剛好把太陽照過來才亮
  {vec3 L=normalize(vec3(uSun.x,max(uSun.y,.03),1.)),h=normalize(L-d);vec2 ne=-h.xz/max(h.y,.05);float s2=.010+ro*.6+st.x*.02,m=exp(-dot((ne-s*.6)*vec2(1.25,1.),(ne-s*.6))/(2.*s2));
    vec2 pp=t2p(t);if(m<2e-5){}else if(uMode<.5){for(int i=0;i<2;i++){float z=i==0?1.:2.3;vec2 cell=vec2(4.4,3.)*z,g=floor(pp/cell),hh=h22(g+float(i)*17.),f=(pp-(g+.2+.6*hh)*cell);float sz=.42+.75*h2(g+3.)*z*.62;f*=vec2(1.,1.7)/sz;float tw=pow(.5+.5*sin(uT.x*(1.6+3.4*hh.x)+hh.y*60.+b.b*170.+a.b*110.+e.b*60.),i==0?26.:40.);c+=uSc*m*tw*step(i==0?.60:.70,h2(g+9.))*S(.40,.66,n2(w*vec2(1.7,.9)+vec2(uT.x*.12,float(i)*7.)))*(exp(-dot(f,f)*1.6)+.10*exp(-dot(f,f)*.22))*(i==0?20.:30.);}c+=uSc*m*(.04+uSun.w*(.10+1.5*S(.0,.16,-s.y-t.y*.55+.10*(e2.b*30.-.5))*S(.0,.05,a.b*.5+b.b*.5)));}else c+=uSc*m*.35;
    if(st.x>0.){float th=thread(w*2.,1.);c+=(uSc+uAm)*st.x*th*S(.0,.5,st.x)*.34;}}
  vec3 hz=sky(vec2(t.x,.004));c=mix(c,hz*vec3(.62,.80,.94),.50*S(-.012,0.,t.y));return c;}
vec3 scene(vec2 t,vec4 k,float px){
  if(uMode>1.5)t.y=abs(t.y);vec3 c=t.y>0.?upper(t,k):sea(t,px);
  if(t.y<=0.&&uMode<.5){float x=t.x;if(x<-.085&&t.y>-.03){float sh=-.0115-.0035*n2(vec2(x*50.,1.)),q=sh-t.y+.0012*sin(uT.x*.9+x*70.);c=mix(c,(uSc*.8+uAm)*.8,S(.0030,.0,q)*S(-.004,0.,q)*S(.30,.65,n2(vec2(x*170.,t.y*900.+uT.x*.4)))*S(-.080,-.09,x)*.85);c*=1.-.45*S(.012,.0,q)*S(-.105,-.125,x);}}
  vec4 g,l=solid(uLa,uLn,vec4(${LR}),t,uSc*mix(1.05,.70,uSun.w),uAm*1.25,uLg*vec3(1.,1.,-1.),g);if(l.a>0.){l.rgb=mix(l.rgb,sky(vec2(t.x,.02)),.05);float nt=S(.07,-.03,uSun.y);if(g.w>.8)l.rgb+=uAm*.5+refl(vec2(-.6,.4),3.)*.4;l.rgb+=nt*(vec3(1.,.90,.66)*S(.8,1.,g.w)*2.6+vec3(1.,.60,.24)*S(.3,.4,g.w)*S(.75,.6,g.w)*1.1);c=mix(c,l.rgb,l.a);}
  {float nt=S(.07,-.03,uSun.y);if(nt>0.){float g0=length(t-vec2(${LAMP}));c+=nt*vec3(1.,.82,.52)*(.30*exp(-g0*85.)+.045*exp(-g0*22.));}}
  return c;}`;

/* 下雨的夜 */
const C1 = COMP + `
float hill(float x){float u=x-.055;return u<0.?-1.:.112*S(0.,.27,u)*(1.-.35*S(.34,.60,u))+.016*(n2(vec2(x*17.,8.))-.3)*S(0.,.06,u)+.004*n2(vec2(x*70.,3.));}
float hill2(float x){float u=x+.03;return u<0.?-1.:.060*S(0.,.20,u)*(.7+.5*n2(vec2(x*9.,2.)));}
float town(float x){return exp(-pow((x-.30)/.26,2.));}
vec3 mist(float x){return vec3(.0060,.0135,.0250)+vec3(.165,.082,.028)*town(x);}
vec3 upper(vec2 t,vec4 k){float up=max(t.y,0.),g=length(t-vec2(${LAMP}));vec3 base=mix(vec3(.0060,.0130,.0260),vec3(.0014,.0040,.0115),S(0.,.55,up));
  float tw=town(t.x);vec3 lo=vec3(.62,.310,.105)*tw*(exp(-up*7.)*.95+.05*exp(-up*1.5))+vec3(.011,.028,.055)*exp(-up*1.5)+vec3(.0030,.0080,.0175);
  vec3 bm=beam(td(t),.34)*vec3(.34,.44,.47)+(vec3(.42,.58,.62)*.06+vec3(.66,.55,.40)*.75*facing())*exp(-g*6.)*.30;
  vec3 c=base*k.a+lo*(pow(max(k.r,0.),1.5)*1.7+.06*k.g)+bm*(k.r*1.25+.03);
  c=mix(c,mist(t.x),exp(-up*24.)*.70);return c;}
vec3 sea(vec2 t,float px){
  vec3 st=stirAt(t);t+=st.yz*vec2(-.010,.006)*S(0.,.05,-t.y);t.y=min(t.y,-.0006);float D=1./max(-t.y,.0028);vec2 w=vec2(t.x*D,D),v=w+uT.y*vec2(.5,-.3);vec2 dx=vec2(D,0.)*PX.x,dy=vec2(t.x*D*D,D*D)*PX.y;
  vec4 a=waveT(v,9.1,.10,dx,dy),b=waveT(v+3.1,2.9,-.30,dx,dy),e=waveT(v+7.7,.82,.42,dx,dy);vec2 s=a.rg*.42+b.rg*.36+e.rg*.26+st.x*(b.rg*.5+e.rg*.6);float ro=max(a.a*.176+b.a*.13+e.a*.068-dot(s,s),0.)+.0008;s=face(s,t);
  vec3 d=td(t),n=normalize(vec3(-s.x,1.,-s.y));float co=max(dot(-d,n),0.),F=.02+.98*pow(1.-clamp(co+.14*sqrt(ro),0.,1.),5.);F=min(F,.70);
  vec3 r=reflect(d,n);r.y=abs(r.y)+.01+sqrt(ro)*.22;vec2 rt=r.xy/max(r.z,.2);vec3 c=vec3(.0008,.0040,.0085)*(1.-F)+(refl(rt,3.2)*vec3(.50,.62,.80)+beam(normalize(r),.12)*.5)*F;
  // 岸上的燈拉長的倒影：被浪打散
  vec2 su=vec2((t.x+s.x*(.055+.02*D/8.)-0.)/.80,(-t.y+s.y*.10)/.50);c+=textureLod(uSt,clamp(su,0.,1.),0.).rgb*step(0.,su.x)*(.06+.94*pow(S(-.10,.26,s.y+.10*n2(w*vec2(9.,3.)+uT.x*.3)-.05),1.6))*S(0.,.010,-t.y);
  // 燈塔的倒影
  {float x=t.x-(${LAMP[0]})+s.x*.09;c+=vec3(.85,.95,1.)*exp(-x*x/.00055)*exp(t.y*5.)*(.012+.55*facing())*(.4+1.2*S(-.1,.3,s.y));}
  // 會發光的小生物：浪頭翻過去的那一刻才亮，被攪到的地方亮很多
  float ph=log(D)*2.3+(n2(vec2(w.x*.30+7.,1.))-.5)*1.1+(n2(w*vec2(.9,.5))-.5)*.34+(b.b+e.b-.12)*1.6+uT.x*.035,id=floor(ph),f=fract(ph)-.5,on=S(.52,.80,n2(vec2(w.x*(.22+.2*h1(id))+id*7.3+uT.x*.012,id*3.7)))*S(26.,5.,D);
  float la=S(.34,.78,n2(w*vec2(7.,5.)+uT.x*.25)*.55+n2(w*vec2(17.,11.)-uT.x*.3)*.45),th=.010+.012*n2(w*vec2(3.,2.));
  float g=on*(exp(-f*f/(th*th))*(.10+1.15*la*la)+.24*exp(-abs(f)*(f>0.?46.:9.))*(.06+la*la))+st.x*(.07+1.5*thread(w*2.2,1.));vec3 bio=vec3(.003,.15,.56)*g+vec3(.08,.72,.95)*g*g*.62;
  vec2 pq=t2p(t)/3.6,q=floor(pq),hh=h22(q),hf=pq-q-.25-.5*h22(q+5.);float sp=step(.972,hh.x)*pow(.5+.5*sin(uT.x*(1.+2.*hh.y)+hh.y*50.),8.)*exp(-dot(hf,hf)*26.);if(uMode<.5)bio+=vec3(.08,.55,.95)*sp*(on*1.5+st.x*2.4+.10)*S(.02,.12,-t.y);
  c+=bio;c=mix(c,mist(t.x),S(-.010,0.,t.y)*.6);return c;}
float rainy(vec2 t){float s=0.;for(int k=0;k<3;k++){float f=float(k),z=34.+38.*f;vec2 q=vec2((t.x+t.y*(.050+.012*f))*z,t.y*(1.5+f*1.1)+uT.x*(3.3+f*.6));float i=floor(q.x),h=h1(i+f*37.);q.y+=h*9.;float c=floor(q.y),y=fract(q.y);s+=S(.085+.045*f,.0,abs(fract(q.x)-.5-.5*(h-.5)))*S(0.,.03,y)*S(.12+.16*h,.03,y)*step(.46,h2(vec2(i,c)))*(1.-.25*f)*(.4+.6*h2(vec2(c,i)));}return s;}
vec3 scene(vec2 t,vec4 k,float px){
  if(uMode>1.5)t.y=abs(t.y);vec3 c;if(t.y>0.){c=upper(t,k);float h2_=hill2(t.x),h=hill(t.x);vec3 fg=mist(t.x);c=mix(c,fg*.46,S(px,-px,t.y-h2_));c=mix(c,vec3(.0016,.0030,.0056)+fg*.13*S(.06,.0,t.y),S(px,-px,t.y-h));}else c=sea(t,px);
  float g0=length(t-vec2(${LAMP})),fa=facing();vec4 g,l=solid(uLa,uLn,vec4(${LR}),t,vec3(0.),vec3(.0060,.0105,.0190),vec3(0.,1.,0.),g);if(l.a>0.){vec2 to=vec2(${LAMP})-t;float nl=max(dot(normalize(vec3(g.xy,.4)),normalize(vec3(to,.05))),0.);l.rgb+=textureLod(uLa,(t-vec2(${LR[0]},${LR[1]}))/vec2(${LR[2] - LR[0]},${LR[3] - LR[1]}),0.).rgb*vec3(1.,.95,.80)*(.10+1.2*fa)*nl/(1.+g0*g0*900.)*.9;l.rgb+=vec3(1.,.62,.26)*g.w*step(.4,g.w)*step(g.w,.8)*1.2+vec3(1.,.96,.85)*S(.8,1.,g.w)*(1.6+7.*fa);c=mix(c,l.rgb,l.a);}
  c+=vec3(1.,.86,.60)*(14.*exp(-g0*g0/.000032)+.50*exp(-g0*44.));c+=beam(td(t),.040)*(t.y>0.?.80:.35)+vec3(1.,.97,.88)*(.055*exp(-g0*60.)+.015*exp(-g0*12.))*(1.+26.*fa)+vec3(1.,.88,.66)*fa*(11.*exp(-g0*46.)+.36*exp(-g0*9.5));
  if(uMode<.5){vec3 rl=vec3(.013,.021,.030)+beam(td(t),.34)*.42+vec3(.26,.135,.055)*town(t.x)*exp(-max(t.y,0.)*5.)*.8+vec3(.62,.54,.40)*fa*exp(-g0*5.);c+=rainy(t)*rl*S(-.42,-.05,t.y);}
  return c;}`;

/* 結霜的清晨 */
const C2 = COMP + `
uniform vec2 uMo;
vec3 upper(vec2 t){vec3 c=air(t);float r=length(t-uSun.xy);
  // 高處幾縷細雲，先被還沒出來的太陽照到
  vec2 q=vec2(t.x*1.1+uT.y*.6,t.y*4.6-t.x*.55);q+=(vec2(n2(q*1.7),n2(q*1.7+9.))-.5)*.9;float ci=S(.46,.86,fbm(q*vec2(.9,2.2)+3.))*S(.05,.16,t.y)*S(.60,.25,t.y)*S(.75,.40,abs(t.x));c+=mix(uSc*.34,uSh*.30,S(.05,.4,t.y))*ci*(.4+.6*exp(-abs(t.x-uSun.x)*1.6));
  float dk=S(.20,-.01,uSun.y);if(uMode<.5){vec2 g=t*78.,i=floor(g);vec2 hh=h22(i+3.);float m=h2(i+11.),l=length(g-i-.2-.6*hh);float s=pow(m,70.);c+=mix(vec3(.72,.82,1.),vec3(1.,.84,.68),h2(i+9.))*s*exp(-l*l*130.)*4.*(.75+.25*sin(uT.x*(1.5+3.*hh.x)+hh.y*60.))*S(.16,.55,t.y)*dk;
      vec2 g2=t*170.,i2=floor(g2);vec2 h3=h22(i2+31.);float m2=h2(i2+5.);c+=vec3(.75,.85,1.)*pow(m2,30.)*exp(-dot(g2-i2-.2-.6*h3,g2-i2-.2-.6*h3)*60.)*.30*S(.20,.7,t.y)*dk;
      vec2 m1=t-uMo;float d=length(m1);if(d<.30){float R=.0262,lm=S(R+.0009,R-.0009,d);vec2 s1=normalize(uSun.xy-uMo);vec3 n=vec3(m1/R,sqrt(max(1.-d*d/(R*R),0.)));float li=S(-.02,.22,dot(n,normalize(vec3(s1*.92,-.56))));float cr=.80+.30*fbm3(m1*150.+4.)-.25*S(.55,.70,n2(m1*70.+2.));c=mix(c,c*.85+vec3(.010,.013,.022),lm);c+=vec3(1.,.95,.86)*lm*li*cr*2.6;c+=vec3(.9,.92,1.)*(.055*exp(-d*30.)+.010*max(exp(-d*9.)-.0672,0.));}
      c+=mix(disc(r,1.),disc(r,1.)*vec3(1.,.80,.52),S(.12,.0,uSun.y))*S(-.002,.001,t.y);}
  else c+=uSh*(.12*exp(-r*9.)+.03*exp(-r*4.))*S(-.035,.02,uSun.y);
  return c;}
vec3 scene(vec2 t,vec4 k,float px){
  vec3 hz=air(vec2(t.x*.8,.010)),c;if(uMode>1.5)t.y=abs(t.y);
  if(t.y>-.0012)c=upper(t);else{vec3 st=stirAt(t);if(st.x>.01){vec2 q=t*vec2(26.,40.);vec2 cu=vec2(n2(q+uT.x*.2),n2(q+9.-uT.x*.2))-.5;k=textureLod(uC,uvOf(vec2(t.x,t.y)-(st.yz*vec2(.030,.020)+cu*vec2(.05,.03)*st.x)*S(0.,.12,-t.y)),0.);}c=mix(uSc,uSh,.35)*k.r+uAm*k.g+uBo*.12;c+=uSc*st.x*(.05+.25*k.r)*n2(t*vec2(60.,90.)+st.yz);float D=k.b*60.,f=1.-exp(-max(D-3.,0.)*.024);c=mix(c,hz,f);}
  // 太陽在兩座之間，所以各自是靠太陽的那一面亮
  vec3 lm=normalize(vec3((uSun.x-t.x)*4.,.30+max(uSun.y,0.),.42));
  vec4 g,l=solid(uPa,uPn,vec4(${PR}),t,vec3(1.),vec3(0.),lm,g);
  if(l.a>0.){vec2 u=(t-vec2(${PR[0]},${PR[1]}))/vec2(${(PR[2] - PR[0]).toFixed(3)},${(PR[3] - PR[1]).toFixed(3)});vec3 alb=textureLod(uPa,u,uMode<.5?0.:.7).rgb/max(l.a,.01),n=vec3(g.xy,sqrt(max(1.-dot(g.xy,g.xy),0.)));
    float dw=S(.18,-.01,uSun.y),q=S(-.30,.95,dot(n,lm)),fc=S(-.05,.05,(uSun.x-t.x)*n.x);vec3 li=mix(uSh,vec3(1.06,.68,.52),dw),sh=mix(uAm*1.35,vec3(.150,.165,.400),dw);
    l.rgb=alb*mix(sh,li,q*mix(.34,1.,fc));l.rgb=mix(l.rgb,hz,g.w*.34*S(.13,-.01,t.y)+.05);float f=S(.0,.026,t.y-.012+.034*(fbm3(vec2(t.x*17.+uT.x*.01,t.y*40.))-.5));c=mix(c,l.rgb,l.a*f);}
  lm=normalize(vec3(.95,.22+max(uSun.y,0.),.10));l=solid(uLa,uLn,vec4(${LR}),t,uSc*.95,uAm*.95,lm,g);if(l.a>0.){l.rgb=mix(l.rgb,hz,.05);l.rgb+=vec3(1.,.72,.34)*S(.8,1.,g.w)*1.2*S(.25,.0,uSun.y);float f=S(-.004,.034,t.y-.030+.050*(fbm3(vec2(t.x*17.+uT.x*.012,t.y*34.))-.5)+.12*(t.x+.20)*S(-.20,-.10,t.x));c=mix(c,l.rgb,l.a*f);}
  return c;}`;

/* ---------- 岸上的燈：[x, y, 大小, 亮度, 哪種顏色] ---------- */
const LCOL = [[1, .50, .17], [1, .68, .34], [1, .86, .62], [.62, .86, 1], [.22, 1, .60], [1, .12, .07]];
function town() {
  const R = rnd(88), a = [], hill = x => { const u = x - .055; return u < 0 ? 0 : .112 * ss(0, .27, u) * (1 - .35 * ss(.34, .60, u)); };
  // 海邊的路燈，一盞接一盞，近的大遠的小
  for (let x = .070; x < .80; x += .009 + .030 * (x - .05) + .006 * R()) a.push([x, .0030 + .004 * R() + .005 * (x - .05), .0011 + .0034 * ss(.06, .42, x) * (.6 + .6 * R()), .8 + .7 * R(), R() < .8 ? 0 : 1]);
  // 山坡上的窗子，三三兩兩聚在一起
  for (let i = 0; i < 34; i++) { const cx = .10 + .52 * R(), h = hill(cx), cy = h * (.08 + .70 * R() ** 1.6), n = 2 + R() * 8 | 0; for (let j = 0; j < n; j++) { const x = cx + (R() - .5) * .042, y = Math.min(cy + (R() - .5) * .015, hill(x) - .006); if (y > .004) a.push([x, y, .0007 + .0019 * R() ** 2.4, .22 + .9 * R() ** 2, R() < .52 ? 1 : R() < .75 ? 2 : 0]); } }
  // 少數冷色的、紅色的
  a.push([.135, .0085, .0028, 1.5, 3], [.300, .010, .0040, 1.5, 3], [.205, .0075, .0030, 1.5, 4], [.52, .016, .0036, 1.4, 4], [.292, .110, .0016, 1.3, 5], [.245, .036, .0044, 1.6, 1], [.120, .022, .0034, 1.3, 1], [.335, .056, .0040, 1.6, 0], [.090, .0060, .0032, 1.4, 0], [.175, .040, .0032, 1.3, 0], [.290, .076, .0030, 1.3, 1], [.262, .0070, .0052, 1.1, 0], [.178, .0065, .0040, 1.0, 1]); return a;
}
const LITV = `#version 300 es
precision highp float;layout(location=0) in vec4 a;layout(location=1) in vec3 c;uniform vec2 uR;uniform vec4 uM;out vec2 q;flat out vec4 k;
const vec2 EA=vec2(.60,.95),EC=vec2(0.,.30);
void main(){vec2 v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;float tw=.90+.10*sin(uM.y*(1.3+fract(a.x*91.)*3.)+a.x*400.);k=vec4(c*a.w*tw*uM.w,a.z);vec2 t;
  if(uM.x<1.5){float m=a.z*9.+.006;q=v*m;t=a.xy+q;}
  if(uM.x<.5){vec2 p=vec2(195.+t.x*560.,uR.y*.70-t.y*560.);gl_Position=vec4(p.x/195.-1.,1.-p.y/uR.y*2.,0.,1.);}
  else if(uM.x<1.5){vec2 e=t-EC;gl_Position=vec4(e/sqrt(e*e+EA*EA),0.,1.);}
  else{q=v;vec2 h=vec2(.0035+a.z*1.5,.25);gl_Position=vec4((a.x+v.x*h.x*3.)/.80*2.-1.,v.y,0.,1.);k.a=a.y;q=vec2(v.x*3.,v.y*.5+.5);}}`;
const LITF = `#version 300 es
precision highp float;uniform vec4 uM;in vec2 q;flat in vec4 k;out vec4 o;
void main(){if(uM.x>1.5){float y=q.y*.50,b=k.a*1.1+.006;float s=smoothstep(b*.35,b*1.6+.004,y)*exp(-(y-b)*6.5);o=vec4(k.rgb*sqrt(k.rgb)*exp(-q.x*q.x*1.4)*s*.40,0.);return;}
  float l=length(q),r=k.a*.66,x=l/max(r,uM.z);float e=min(1.,r*r/(uM.z*uM.z)*1.6);o=vec4(k.rgb*(sqrt(k.rgb)*9.*smoothstep(1.3,.7,x)*e+30.*exp(-x*x*2.8)*e+.10*exp(-l*l/(r*r*10.+.000012))+.020*exp(-l*140.)),0.);o.rgb*=smoothstep(1.,.7,l/(r*9.+.006));}`;

const BAYER = [0, 10, 2, 8, 5, 15, 7, 13, 1, 11, 3, 9, 4, 14, 6, 12];
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };

/* ---------- 三種天氣各自的光：太陽多亮什麼顏色、天光、曝光。太陽一動就跟著變 ---------- */
function lighting(w, sun) {
  const el = elev(sun[1]), e = el * Math.PI / 180, k = 1 / Math.hypot(sun[0], 1), out = { el };
  const az = [sun[0] * k, k]; out.air = [az[0] * Math.cos(e), Math.sin(e), az[1] * Math.cos(e)];
  if (w === 2) {
    const [ex] = table([[-6, 14], [-3, 8.5], [-1.2, 5.4], [0, 4.4], [2, 3.4], [5, 2.5], [10, 1.8], [20, 1.35]], el), lo = sunThrough(el + .9, 2.4), hi = sunThrough(el + 1.6, 4), I = table([[-4, .3], [-1.2, 1.15], [0, 2.0], [2, 2.5], [6, 1.9], [12, 1.5], [20, 1.35]], el)[0], d = ss(-1.5, 13, el);
    out.ex = ex * 11; out.ms = [.010, .013, .018].map(x => x * ss(-7, 6, el)); out.side = .30; out.sat = mix(1.10, 1.12, d); out.mie = mix(1.1, .5, d); out.ga = [mix(1.02, .84, d), mix(.885, .97, d), mix(.76, 1.22, d)]; out.gb = [mix(.10, .24, d), mix(.115, .44, d), mix(.26, .70, d)]; { const g = ss(3.5, -1, el), A = [1.12, .50, .27], B = [1.18, .60, .40]; out.sc = lo.map((x, i) => mix(x * I, A[i] * ss(-7, -1, el), g)); out.sh = hi.map((x, i) => mix(x * I, B[i] * ss(-7, -1, el), g)); }
    out.am = [mix(.042, .20, d), mix(.052, .30, d), mix(.140, .47, d)]; out.bo = [mix(.05, .08, d), mix(.03, .09, d), mix(.06, .11, d)];
    out.lg = norm([sun[0] * .9 + .10, Math.max(sun[1], -.01) * .9 + .11, 1]); out.low = ss(8, 1, el); return out;
  }
  const [ex] = table([[-6, 26], [-4, 15], [-3, 10.5], [-2, 7.5], [-1, 5.6], [0, 4.4], [2, 3.1], [5, 2.1], [10, 1.42], [20, 1.05], [45, 1]], el);
  const lo = sunThrough(el + .15, .8), hi = sunThrough(el + 1.0, 4), I = table([[-3, .8], [-1, 2.2], [0, 3.2], [2, 3.0], [5, 2.35], [10, 1.85], [20, 1.62], [45, 1.60]], el)[0];
  out.ex = ex * 11; out.ms = [.010, .013, .018].map(x => x * ss(-7, 6, el)); { const d = ss(4, 26, el), m = ss(1.5, 9, el); out.side = .8; out.sat = mix(1.12, 1.14, d); out.mie = mix(mix(1.25, .62, m), .15, d); out.ga = [mix(mix(1.10, 1.04, m), .80, d), mix(mix(.72, .90, m), 1.0, d), mix(mix(.90, .84, m), 1.05, d)]; out.gb = [mix(.50, .20, d), mix(.52, .40, d), mix(.74, .66, d)]; } out.sc = lo.map(x => x * I); out.sh = hi.map(x => x * I);
  [out.am, out.bo] = [[[-5, .030, .040, .115], [-2, .085, .078, .190], [0, .140, .112, .265], [3, .185, .165, .310], [8, .20, .26, .40], [20, .135, .225, .37], [45, .125, .215, .365]], [[-5, .01, .01, .02], [0, .10, .05, .05], [5, .10, .09, .08], [20, .035, .10, .12], [45, .035, .10, .125]]].map(T => table(T, el));
  out.lg = norm([mix(.62, .42, ss(2, 30, el)), mix(.05, .80, ss(-1, 38, el)) + (el < 0 ? .03 * el : 0), mix(-.30, -.52, ss(0, 25, el))]); out.low = ss(14, 1, el); return out;
}

SG.makeSky = G => {
  const gl = G.gl, RAW = f => G.program('sky-' + f[0], f[1], f[2]);
  const P = { n3: RAW(['n3', N3F]), puff: RAW(['puff', PUFF, PUFV]), knead: RAW(['knead', KNEAD]), air: RAW(['air', AIRF]), put: RAW(['put', PUTF]), M: [M0, M1, M2].map((f, i) => RAW(['m' + i, f])), C: [C0, C1, C2].map((f, i) => RAW(['c' + i, f])), land: RAW(['land', LANDF]), peak: RAW(['peak', PEAKF]), wave: RAW(['wave', WAVF]), cau: RAW(['cau', CAUF, CAUV]), lit: RAW(['lit', LITF, LITV]) };
  const T3 = (n, mip) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, t); gl.texStorage3D(gl.TEXTURE_3D, mip ? 6 : 1, mip === 2 ? gl.RGBA16F : gl.RGBA8, ...n); const w = mip === 2 ? gl.CLAMP_TO_EDGE : gl.REPEAT; for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, w], [gl.TEXTURE_WRAP_T, w], [gl.TEXTURE_WRAP_R, w]]) gl.texParameteri(gl.TEXTURE_3D, k, x); return t; };
  const an = gl.getExtension('EXT_texture_filter_anisotropic'), aniso = t => { if (an) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); } };
  const clear = (...c) => { gl.clearColor(...c); gl.clear(gl.COLOR_BUFFER_BIT); }, add = () => { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); };
  const S = { time: 0, wind: 0, tick: 0 }; let Z = null, hard = false, sync = false; const fin = {}, run = {};
  const memo = [], lightOf = (w, sun) => { const m = memo[w]; if (m && m[0] === sun[0] && m[1] === sun[1]) return m[2]; const L = lighting(w, sun); memo[w] = [sun[0], sun[1], L]; return L; };

  /* 只做一次的東西。切成很多小段，一格做一段：yield 0 是在等程式編好，1 是剛交了一段給顯示卡 */
  const until = function* (P0) { while (!sync && !P0.ok) yield 0; P0.check(); };
  // 一張立體的圖，一次畫 k 層
  const layers = function* (P0, t, n, k, u, begin, draw, end) { yield* until(P0); const f = gl.createFramebuffer(); for (let z = 0; z < n[2]; z++) { if (z % k === 0) { if (z) { end?.(); yield 1; } G.use(P0, null, u); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, n[0], n[1]); begin?.(); } gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, z); draw(z); } end?.(); gl.deleteFramebuffer(f); yield 1; };
  const mip3 = t => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, t); gl.generateMipmap(gl.TEXTURE_3D); };
  // 岬角和山：同一點取十六次平均，邊緣才會細。十六次加起來要除以十六：畫一次把它縮回來
  const bake = function* (Pr, rc, w) { yield* until(Pr); yield* until(P.avg); const h = Math.round(w * (rc[3] - rc[1]) / (rc[2] - rc[0])), o = [0, 1].map(() => G.target(w, h, { mip: true })), r = rnd(3);
    for (let k = 0; k < 2; k++) for (let i = 0; i < 16; i++) { G.use(Pr, o[k], { uRc: rc, uPt: [((i % 4 + r()) / 4 - .5) / w, ((i >> 2) + r() - 2) / 4 / h, k] }); if (i) add(); else gl.disable(gl.BLEND); G.tri(); gl.disable(gl.BLEND); if (i % 4 === 3) yield 1; }
    const out = []; for (const t of o) { const q = G.target(t.w, t.h, { mip: true }); G.pass(P.avg, q, { uQ: { tex: t.t } }); G.free(t); G.mips(q); out.push(q); yield 1; } return out; };
  const parts = {
  // 放晴的大朵雲
  0: function* () { const vol = T3(VB.n, 2), pf = puffs(), a = new Float32Array(pf.length * 5); pf.forEach((q, i) => a.set(q, i * 5)); Z.puffs = pf.length; yield 1; const va = gl.createVertexArray(), vb = gl.createBuffer();
    gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0); gl.vertexAttribDivisor(0, 1); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16); gl.vertexAttribDivisor(1, 1); gl.bindVertexArray(G.vao);
    yield* layers(P.puff, vol, VB.n, 12, { uA: VB.a, uB: VB.b }, () => { gl.bindVertexArray(va); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); }, z => { clear(-.2, -.2, -.2, 0); G.set(P.puff, { uZ: mix(VB.a[2], VB.b[2], (z + .5) / VB.n[2]) }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pf.length); }, () => { gl.disable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.bindVertexArray(G.vao); });
    gl.deleteVertexArray(va); gl.deleteBuffer(vb); mip3(vol); yield 1; let v = vol;
    for (const k of [0, 1]) { const o = T3(VB.n, 2), was = v; yield* layers(P.knead, o, VB.n, 12, { uVol: { tex: was, kind: gl.TEXTURE_3D }, uN3: { tex: Z.n3, kind: gl.TEXTURE_3D } }, null, z => { G.set(P.knead, { uZ: [(z + .5) / VB.n[2], k] }); G.tri(); }); gl.deleteTexture(was); v = o; mip3(o); yield 1; } Z.vol = v; },
  // 清晨的山
  2: function* () { Z.peak = yield* bake(P.peak, PR, 1280); },
  core: function* () {
    Z = { n3: T3([N3, N3, N3], 1), peak: [G.blank, G.blank] };
    Z.wave = G.target(256, 256, { mip: true, wrap: gl.REPEAT }); aniso(Z.wave.t); Z.cau = G.target(384, 384, { mip: true, wrap: gl.REPEAT }); aniso(Z.cau.t);
    { const n = 118, q = [], I = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) q.push(-.18 + 1.36 * i / n, -.18 + 1.36 * j / n); for (let j = 0; j < n; j++) { for (let i = 0; i <= n; i++) I.push(j * (n + 1) + i, (j + 1) * (n + 1) + i); I.push(0xffffffff); }
      Z.gv = gl.createVertexArray(); gl.bindVertexArray(Z.gv); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(q), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(I), gl.STATIC_DRAW); Z.gn = I.length; }
    { const L = town(), b = new Float32Array(L.length * 7); L.forEach(([x, y, r, k, c], i) => b.set([x, y, r, k, ...LCOL[c]], i * 7)); Z.ln = L.length; Z.lv = gl.createVertexArray(); gl.bindVertexArray(Z.lv); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, b, gl.STATIC_DRAW); for (const [i, n, at] of [[0, 4, 0], [1, 3, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 28, at); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(G.vao); Z.st = G.target(640, 64); }
    Z.sc = [0, 1, 2].map(() => ({ ce: G.target(EW, EH), air: G.target(96, 192), nv: 0, ne: 0, key: null, hot: 0 }));
    Z.qe = G.target(EW / 4, EH / 4); Z.e = G.target(EW, EH, { mip: true }); Z.rf = G.target(384, 576, { mip: true }); yield 1;
    yield* layers(P.n3, Z.n3, [N3, N3, N3], 16, null, null, z => { G.set(P.n3, { uZ: (z + .5) / N3 }); G.tri(); }); mip3(Z.n3); yield 1; Z.land = yield* bake(P.land, LR, 1280);
  } };
  // 一次推進一段：0 在等編譯、1 做了一段、2 這種天氣可以上場了
  const uses = w => [P.put, P.wave, P.M[w], P.C[w], ...(w !== 1 ? [P.air] : [P.lit]), ...(w ? [] : [P.cau])];
  const prep = (w, sun) => {
    for (const k of ['core', w]) if (!fin[k]) { const g = run[k] || (run[k] = parts[k] ? parts[k]() : [][Symbol.iterator]()), q = g.next(); if (q.done) { fin[k] = true; return 1; } return q.value; }
    if (!sync && !uses(w).every(p => p.ok)) return 0; size(); S.rn = S.rn || rnd(9); const c = Z.sc[w]; if (c.nv >= 16 && c.ne >= 16) return 2;
    const L = lightOf(w, sun); if (!c.key) { c.key = [...sun]; if (w !== 1) air(c, sun, L); } if (c.nv < 16) march(w, true, 2, L); else march(w, false, 2, L); return 1; };
  P.avg = RAW(['avg', HEAD + 'uniform sampler2D uQ;void main(){o=textureLod(uQ,vUv,0.)/16.;}']);
  function size() {
    const k = clamp(G.K, 1.5, 2), w = Math.round(G.W * k / 4) * 4, h = Math.round(G.H * k / 4) * 4; if (Z.v && Z.v.w === w && Z.v.h === h) return;
    for (const o of [Z.v, Z.qv, Z.qt, ...Z.sc.map(s => s.cv)]) G.free(o); Z.v = G.target(w, h, { mip: true }); Z.qv = G.target(w / 4, h / 4); Z.qt = G.target(w / 4, h / 4); S.band = null; for (const s of Z.sc) { s.cv = G.target(w, h); s.nv = 0; }
  }

  // 哪一塊可能有雲：[左, 下, 右, 上]，0 到 1。其他地方永遠是空的，不用貼
  const where = (w, V) => { if (V) { const y = t => Math.min(1, Math.max(0, .30 + t * SG.FO / G.H)); return w === 2 ? [0, 0, 1, y(.004)] : w === 1 ? [0, y(-.016), 1, 1] : [0, y(-.004), 1, y(.665)]; }
    const e = (t, c, a) => .5 + .5 * (t - c) / Math.hypot(t - c, a), y = t => e(t, .30, .95), x = t => e(t, 0, .60); return w === 2 ? [0, 0, 1, y(.01)] : w === 1 ? [0, y(-.03), 1, 1] : [x(-.60), y(-.01), x(.48), y(.69)]; };
  /* 雲：這一格算其中幾份 */
  function march(w, V, n, L) {
    const s = Z.sc[w], o = V ? s.cv : s.ce, q = V ? Z.qv : Z.qe, key = V ? 'nv' : 'ne';
    for (let i = 0; i < n; i++) {
      const c = s[key], b = BAYER[c % 16], x = b % 4, y = b >> 2, r = S.rn, first = !c, jit = [x, y, r() - .5, r() - .5];
      G.pass(P.M[w], q, { uJit: jit, uL: [...L.lg, 0], uSz: [o.w, o.h, V ? 0 : 1], uT: [S.time, S.wind, 0, c % 1024], uN3: { tex: Z.n3, kind: gl.TEXTURE_3D }, uVol: { tex: Z.vol, kind: gl.TEXTURE_3D } });
      const a = first ? 1 : Math.max(1 / (Math.floor(c / 16) + 1), s.hot > 0 ? .62 : .07); G.use(P.put, o, { uQ: { tex: q.t }, uJit: jit, uAll: first ? 1 : 0 });
      if (a < 1) { gl.enable(gl.BLEND); gl.blendColor(a, a, a, a); gl.blendFunc(gl.CONSTANT_COLOR, gl.ONE_MINUS_CONSTANT_COLOR); } if (first) G.tri(); else only(o, [where(w, V)], G.tri); gl.disable(gl.BLEND); s[key]++;
    }
  }
  // 靜止時：同一次分成三格（清晨兩格）算完，每一格的工作量才平均。更新得比較慢，新的就要占多一點，不然雲一直在動，邊緣會糊掉（量過：跟每格都算一樣準）。地平線以下沒有雲，不用管
  function third(w, L) {
    const s = Z.sc[w], o = s.cv, q = Z.qt, b = S.band || (S.band = { k: 0 }); if (b.w !== w || b.c !== s.nv || b.o !== o) { const n = BAYER[s.nv % 16]; Object.assign(b, { k: 0, w, c: s.nv, o, jit: [n % 4, n >> 2, S.rn() - .5, S.rn() - .5] }); }
    const R = where(w, 1), lo = R[1], hi = R[3], N = w === 2 ? 2 : 3, y0 = Math.floor(q.h * mix(lo, hi, b.k / N)), y1 = Math.ceil(q.h * mix(lo, hi, (b.k + 1) / N)); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, q.w, y1 - y0);
    G.pass(P.M[w], q, { uJit: b.jit, uL: [...L.lg, 0], uSz: [o.w, o.h, 0], uT: [S.time, S.wind, 0, b.c % 1024], uN3: { tex: Z.n3, kind: gl.TEXTURE_3D }, uVol: { tex: Z.vol, kind: gl.TEXTURE_3D } }); gl.disable(gl.SCISSOR_TEST);
    if (++b.k < N) return; b.k = 0; b.c = -1; G.use(P.put, o, { uQ: { tex: q.t }, uJit: b.jit, uAll: 0 }); const a = Math.max(1 / (Math.floor(s.nv / 16) + 1), api.keep || (w === 2 ? .17 : .28)); gl.enable(gl.BLEND); gl.blendColor(a, a, a, a); gl.blendFunc(gl.CONSTANT_COLOR, gl.ONE_MINUS_CONSTANT_COLOR); only(o, [R], G.tri); gl.disable(gl.BLEND); s.nv++;
  }
  // 只畫其中幾塊。R：[左, 下, 右, 上]，0 到 1，y 往上
  const only = (o, R, f) => { gl.enable(gl.SCISSOR_TEST); for (const [a, b, c, d] of R) { const x = Math.floor(a * o.w), y = Math.floor(b * o.h); gl.scissor(x, y, Math.ceil(c * o.w) - x, Math.ceil(d * o.h) - y); f(); } gl.disable(gl.SCISSOR_TEST); };
  const air = (c, sun, L) => G.pass(P.air, c.air, { uL: [...L.air, L.ex], uD: [...sun, L.side, L.sat], uMs: L.ms, uGa: L.ga, uGb: L.gb, uMie: L.mie });
  function water(day, cau) {
    G.pass(P.wave, Z.wave, { uTime: S.time }); G.mips(Z.wave); if (!day || !cau) return;
    G.use(P.cau, Z.cau, { uTm: S.time % 4000, uN: Z.cau.w }); clear(0, 0, 0, 1); add(); gl.bindVertexArray(Z.gv); gl.drawElementsInstanced(gl.TRIANGLE_STRIP, Z.gn, gl.UNSIGNED_INT, 0, 3); gl.disable(gl.BLEND); gl.bindVertexArray(G.vao); G.mips(Z.cau);
  }
  const lamps = (o, m, px, k = 1) => { G.use(P.lit, o, { uM: [m, S.time, px, k] }); add(); gl.bindVertexArray(Z.lv); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Z.ln); gl.bindVertexArray(G.vao); gl.disable(gl.BLEND); };

  /* 把一種天氣畫到 V、E、反射用的小圖 */
  // on：這一格要更新哪幾張（v 畫面、e 全景圖、r 反射用的小圖）。1 是整張，也可以只給幾塊
  function compose(w, sun, s, x, L, on = { v: 1, e: 1, r: 1 }) {
    const c = Z.sc[w], u = { uSun: [...sun, s.beam || 0, L.low], uT: [S.time, S.wind, 0, 0], uLg: L.lg, uSc: L.sc, uSh: L.sh, uAm: L.am, uBo: L.bo, uMo: s.moon || [.2, .85] }, px = 1 / (SG.FO * Z.v.w / G.W);
    const T = o => ({ tex: o.t }), tx = { uAir: T(c.air), uLa: T(Z.land[0]), uLn: T(Z.land[1]), uPa: T(Z.peak[0]), uPn: T(Z.peak[1]), uW: T(Z.wave), uCa: T(Z.cau), uSt: T(Z.st), uStir: s.stir && s.stir.tex ? { tex: s.stir.tex } : { tex: G.blank.t } };
    const go = (o, m, a, R) => { G.use(P.C[w], o, { ...u, ...tx, uMode: m, uMx: a, uPx: px, uHot: Math.min(1, c.hot / 14), uC: T(m ? c.ce : c.cv), uRf: m > 1.5 ? { tex: G.blank.t } : T(Z.rf) }); if (a < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); } if (R) only(o, R, G.tri); else G.tri(); gl.disable(gl.BLEND); };
    if (on.r) { go(Z.rf, 2, 1); if (w === 1) lamps(Z.rf, 1, .003); G.mips(Z.rf); }
    if (on.v) { go(Z.v, 0, x, on.v === 1 ? null : on.v); if (w === 1) lamps(Z.v, 0, 1 / (SG.FO * Z.v.w / G.W), x); }
    if (on.e) { go(Z.e, 1, x, on.e === 1 ? null : on.e); if (w === 1) lamps(Z.e, 1, .0022, x); }
    return L;
  }
  const api = {
    prep, has: w => !!(fin.core && fin[w] && uses(w).every(p => p.ok) && Z.sc[w].nv >= 16 && Z.sc[w].ne >= 16), get V() { return Z && Z.v || G.blank; }, get E() { return Z && Z.e || G.blank; }, S, get Z() { return Z; },
    reset() { hard = true; S.band = null; },
    light(w, sun, beam) {
      if (w === 1) { const q = Math.max(-Math.cos(beam || 0), 0) ** 26; return { at: [...LAMP], c: [.17 + 1.30 * q, .125 + .90 * q, .075 + .46 * q], amb: [.020 + .060 * q, .030 + .046 * q, .046 + .030 * q] }; }
      const L = lightOf(w, sun); return { at: [...sun], c: L.sh, amb: L.am };
    },
    step(dt, s) {
      for (const [w, sun] of [[s.a, s.sunA], ...(s.x > 0 ? [[s.b, s.sunB]] : [])]) if (!fin.core || !fin[w]) { sync = true; while (prep(w, sun) !== 2); sync = false; } size(); S.rn = S.rn || rnd(9); dt = Math.min(dt, .05); S.time += dt; S.wind = .012 * Math.sin(S.time * .013); S.tick++;
      // 換過去以後，舊的那片天空完全被蓋住，不用再算
      const list = s.x >= 1 && s.b !== s.a ? [[s.b, s.sunB, 1]] : [[s.a, s.sunA, 1]]; if (s.x > 0 && s.x < 1 && s.b !== s.a) list.push([s.b, s.sunB, s.x]); const many = list.length > 1, turn = s.x > 0 || !!s.turn, n = S.tick;
      // 沒人碰、太陽沒在動的時候輪流算，眼睛看不出來，省一大半：雲動得很慢，三格補一次；放晴時地平線以上沒有東西在動，每格只重畫海，磨砂板子後面那塊本來就是糊的，兩格一次；下雨和清晨整片背景兩格一次
      const c0 = Z.sc[list[0][0]], w0 = list[0][0], moved = !c0.key || Math.hypot(list[0][1][0] - c0.key[0], list[0][1][1] - c0.key[1]) > 1e-4, rest = !turn && !s.busy && !hard && !moved && !c0.hot && c0.nv >= 160 && c0.ne >= 16 && api.lazy !== false, odd = n & 1, HZ = .30 + 2 / G.H, on = { v: 1, e: 1, r: 1 };
      if (rest) { on.r = n % 6 === 5; if (w0) { S.dt = mix(S.dt || dt, dt, .05); on.v = (!odd || w0 === 1 && S.dt > .024) && 1; /* 手機只有 30 張的時候，燈塔的光要每格畫才不會一頓一頓 */ on.e = odd && 1; } else { const q = s.pan, [x0, y0, x1, y1] = q ? [q[0] / G.W, 1 - q[3] / G.H, q[2] / G.W, 1 - q[1] / G.H] : [0, 0, 0, 0]; on.v = n % 6 === 4 ? 1 : odd && q ? [[0, y1, 1, HZ], [0, 0, 1, y0], [0, y0, x0, y1], [x1, y0, 1, y1]] : [[0, 0, 1, HZ]]; on.e = n % 12 === 1 ? 1 : n % 4 === 1 && [[0, 0, 1, .36]]; } }
      water(list.some(l => l[0] === 0), !rest || odd); if (on.v && list.some(l => l[0] === 1)) { G.use(P.lit, Z.st, { uM: [2, 0, 0, 1] }); clear(0, 0, 0, 0); lamps(Z.st, 2, 0); }
      for (const [w, sun, x] of list) {
        const c = Z.sc[w], L = lightOf(w, sun), mv = c.key ? Math.hypot(sun[0] - c.key[0], sun[1] - c.key[1]) : 1; if (mv > 1e-4) { if (c.key) c.hot = 24; c.key = [...sun]; if (w !== 1) air(c, sun, L); } else if (c.hot) c.hot--;
        if (hard) { c.nv = c.ne = 0; c.hot = 0; march(w, true, 16 * 10, L); march(w, false, 16 * 6, L); }
        else if (c.nv < 16 || c.ne < 16) { march(w, true, Math.max(0, 16 - c.nv), L); march(w, false, Math.max(0, 16 - c.ne), L); }
        else if (many && w === s.a) { /* 被水蓋住、正在換掉的那片：雲不用再補 */ }
        else if (rest) { if (n % 24 === 3) march(w, false, 1, L); else third(w, L); }
        else if (w === 1) { if (!many || n & 1) march(w, true, 1, L); if (n % 3 === 0) march(w, false, 1, L); }
        else if (c.hot) { march(w, true, turn ? 2 : 4, L); if (n & 1 || !turn) march(w, false, 1, L); }
        else { march(w, true, c.nv < 48 ? 2 : 1, L); if (n & 1) march(w, false, 1, L); }
        compose(w, sun, s, x, L, on);
      }
      // 沒在換的時候，把另外兩種天氣一點一點先算好，換過去才不會卡一下
      if (s.spare && !many && Z.sc[s.a].nv > 160 && !Z.sc[s.a].hot) for (const w of [(s.a + 1) % 3, (s.a + 2) % 3]) { if (!api.has(w)) continue; const c = Z.sc[w], sun = w === s.b && s.sunB ? s.sunB : [[.20, .80], [0, 0], [.10, -.02]][w]; if (c.nv >= 96) continue; if (!(n & 1)) break; const L = lightOf(w, sun); if (!c.key) { c.key = [...sun]; if (w !== 1) air(c, sun, L); } march(w, n & 2, 1, L); if (c.nv < 16) march(w, true, 1, L); break; }
      hard = false; if (!rest || !odd || w0 && on.v) { G.mips(Z.v); api.fresh = true; } if (!rest || n % 4 === 1) G.mips(Z.e);
    },
    LAMP
  };
  return api;
};
})();
