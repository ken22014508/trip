// 窗玻璃本身：雨夜的霧、清晨的霜、手指擦過和融過的痕跡、玻璃上的水珠。
// 1. 霧：先算一次真的凝結（小水珠一起長大，碰到就合成一顆，空出來的地方又冒新的），存成一張可以重複鋪的圖。
// 2. 霜：從冷的邊緣長出很多枝尖，一起往前爬、分岔、搶水氣、撞到就停。記住每一段幾時長到、多厚，畫成一張圖。
// 3. 記憶 M：r＝擦乾淨或融掉多少，g＝邊上鼓起來的水，b＝起霧時是水珠流過的水痕、結霜時是手指留下的熱，a＝這裡的霧濃還是疏。
// 4. 水珠：小的黏著，大的撐不住往下跑，走走停停，吃掉小的，後面擦出一條路。
(() => {
'use strict';
const SG = window.SG, { TAU, clamp, mix, ss } = SG;
const DT = 320, DQ = 3;            // 霧珠那張圖：幾點見方、一點幾格
const RC = 5.3;                    // 比這個大的水珠撐不住
const STEP = 1 / 30;               // 記憶 M 固定多久更新一次

/* ---------- 給最後畫面用的著色程式（接在 SG.LOOK 後面） ---------- */
// 霧和霜後面那片糊掉的天。很平滑，先算成一張小圖（寬 196 格），畫面上每一點只要讀一次，不用各自取樣十六次
const BASEF = `uniform sampler2D uV;uniform float uFog;in vec2 vUv;out vec4 o;
// 把小圖放大也不會看到格子（B-spline，四次取樣）
vec3 paneSoft(vec2 uv,int l){vec2 s=vec2(textureSize(uV,l)),q=uv*s-.5,f=fract(q);q-=f;vec2 g=1.-f,f2=f*f,f3=f2*f,w0=g*g*g/6.,w3=f3/6.,w1=2./3.-f2+.5*f3,g0=w0+w1,g1=1.-g0,a=(q-.5+w1/g0)/s,b=(q+1.5+w3/g1)/s;float L=float(l);
  return (textureLod(uV,a,L).rgb*g0.x+textureLod(uV,vec2(b.x,a.y),L).rgb*g1.x)*g0.y+(textureLod(uV,vec2(a.x,b.y),L).rgb*g0.x+textureLod(uV,b,L).rgb*g1.x)*g1.y;}
void main(){vec2 uv=vUv;if(uFog<.5){o=vec4(paneSoft(uv,4),1.);return;}
  // 霧把光往四周散：近的一圈、中的一圈、遠的一大片。燈附近比四周亮的部分再放大一點，暗的地方就留得住
  vec3 h5=paneSoft(uv,5),h7=paneSoft(uv,7),h=paneSoft(uv,4)*.34+h5*.42+paneSoft(uv,6)*.30;h+=max(h5-h7,0.)*.9-min(h7*.16,h*.45);float hl=dot(h,vec3(.3,.6,.1));o=vec4(max(mix(vec3(hl),h,1.22),h*.3),1.);}`;
SG.PANE = `
uniform sampler2D uPM,uPD,uPF,uPB;uniform vec4 uPn;// uPn＝霧、霜、（空）、（空）
// 水珠流過的地方留著一層直直的薄水：窗外看得到，但上下被抹開，不會一條一條的
vec3 paneTrail(vec2 p,vec2 g){vec3 c=vec3(0.);for(int i=0;i<5;i++)c+=V(p+vec2(-g.x*5.,(float(i)-2.)*6.5),3.4);return c*.2;}
const mat2 RD=mat2(.940,-.342,.342,.940);// 霧珠那張圖斜著鋪，重複的地方才不會上下對齊
vec3 window(vec2 p,vec2 t,vec3 clear,out float haze){
  haze=0.;if(uPn.x+uPn.y<.002)return clear;
  vec2 uv=vec2(p.x,uR.y-p.y)/uR,px=1./uR;vec4 m=textureLod(uPM,uv,0.);vec3 c=clear;
  if(uPn.x>.002){
    float tr=S(.02,.55,m.b),f=uPn.x*(1.-m.r)*(1.-.97*tr);if(tr>.004){float l=textureLod(uPM,uv-vec2(px.x*1.5,0.),0.).b-textureLod(uPM,uv+vec2(px.x*1.5,0.),0.).b;c=mix(c,paneTrail(p,vec2(l,0.))*(1.-.22*min(abs(l)*1.6,1.)),tr*(1.-S(.6,.95,m.r)));}
    if(f>.004){
      vec3 h=textureLod(uPB,uv,0.).rgb;
      float gl=length(t-uSun);h+=uLit*(.02+.16*exp(-gl*4.5)+.45*exp(-gl*17.));
      float hz=S(0.,.42,f)*(.975+.02*m.a);vec3 b=mix(c,h,hz);
      vec4 k=textureLod(uPD,RD*p/${DT}.,max(log2(${DQ}./uK),0.));k.rg=(k.rg*2.-1.)*RD;
      float s=S(.05,.95,f*1.5-.55*k.a)*(.72+.28*m.a),x2=(1.-k.b)/max(s*s,1e-3),a=S(1.,.72,x2)*step(.004,k.b);
      vec2 nl=k.rg/max(s,.05);vec3 d=E(t-vec2(nl.x,-nl.y)*.80,3.9);
      d=mix(d,h,.40)*(1.16-.62*x2*x2);
      c=mix(b,d,a*.78);haze=.25*hz;
    }
  }
  if(uPn.y>.002){
    vec4 f=textureLod(uPF,uv,0.);vec2 w=textureLod(uPF,uv,3.6).rg;
    float on=S(0.,.05,uPn.y*1.05-1.+f.r)*step(.004,f.r),film=S(1.-uPn.y,1.38-uPn.y,w.r);
    float vis=S(0.,.22,(1.-m.r)*1.32-.32*(1.-f.g)),vf=S(.25,.9,1.-m.r);
    float th=f.g*on*vis;film*=vf;
    // 中間沒有霜也沒有薄冰的地方就不用算
    float e0=min(min(p.x,uR.x-p.x),min(p.y,uR.y-p.y))/(.25+.75*uPn.y)*.55;
    if(th>0.||film*.62*exp(-e0/30.)+.80*exp(-e0/8.5)*vf>.002){
      vec2 n=(f.ba*2.-1.)*on,ld=uSun-t;float L=length(ld);ld/=max(L,1e-3);float fc=dot(n,ld);
      // 霜把四面八方的光打散：朝下的面收到地平線的暖光，朝上的面收到頭頂的藍；面對太陽的那側最亮
      vec3 b=textureLod(uPB,uv,0.).rgb,Eh=E(vec2(mix(t.x,uSun.x,.4),.05),5.5);float ph=.10+.75*exp(-L*2.2);Eh=mix(vec3(dot(Eh,vec3(.3,.6,.1))),Eh,.42);
      float up=sat(.50-.95*n.y),bk=S(.02,.45,f.g);
      vec3 df=uAmb*mix(2.6,2.0,up)+vec3(.030,.042,.062)+Eh*(.05+.62*up*up);
      vec3 k=b*.16+df*mix(.50,1.05,bk)*mix(.55,1.45,S(-.75,.75,fc))+uLit*ph*(.06+2.4*max(fc,0.)*max(fc,0.));
      k*=1.-.45*S(.05,.80,-fc);
      // 晶體之間薄薄的冰：貼著邊最厚，往裡面慢慢散掉；越裡面的羽毛也越透
      float gr=n2(p*1.7)*.6+n2(p*3.9+7.)*.4,ed=min(min(p.x,uR.x-p.x),min(p.y,uR.y-p.y)),en=n2(p*.05)*.6+n2(p*.15+5.)*.4,ez=ed/(.25+.75*uPn.y)*(.55+.9*en);
      film=film*.62*exp(-ez/30.)+.80*exp(-ez/8.5)*S(0.,.2,uPn.y)*vf;film*=mix(.45+.95*gr,1.,film);vec3 fl=mix(c,b*.42+df*(.50+.22*gr),.42+.75*gr);
      c=mix(c,fl,sat(film));c=mix(c,k,S(.0,.17,th)*.96*mix(.34,1.,S(.02,.42,f.r))*mix(.50,1.,exp(-max(ed-12.,0.)/62.)));
      // 少數晶面剛好對到光，閃一下
      vec2 sg=floor(p*.9),sh=h22(sg);float sp=S(.965,1.,sh.x)*S(.25,.6,f.g*on)*pow(.5+.5*sin(uTime*(.5+sh.y)+sh.y*60.+t.x*40.),14.)*S(.55,.1,length(fract(p*.9)-.5));c+=sp*vis*(uLit*3.+Eh*1.5);
      haze=max(haze,max(film*.14,S(0.,.4,th)*.24));
    }
  }
  // 擦過、融過的邊上那道鼓起來的水：g 是水有多高，坡度就是它朝哪邊歪
  if(m.g>.03){vec2 g=vec2(textureLod(uPM,uv+vec2(px.x,0.),0.).g-textureLod(uPM,uv-vec2(px.x,0.),0.).g,textureLod(uPM,uv-vec2(0.,px.y),0.).g-textureLod(uPM,uv+vec2(0.,px.y),0.).g)*-1.9;
    float l=length(g);g*=min(1.,.93/max(l,1e-3));vec3 w=V(p-g*9.,.5);if(l>.18)w=mix(w,glass(t,g,3.,1.34,0.,TINT*.5),.85*S(.18,.70,l));c=mix(c,w,S(.03,.20,m.g));}
  return c;}
`;

/* ---------- 霧珠：把算好的一顆一顆畫成圖 ---------- */
const DEWV = `#version 300 es
precision highp float;layout(location=0) in vec4 a;out vec2 q;flat out float s;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=c*1.25;s=a.w;vec2 P=(a.xy+q*a.z)/${DT}.;gl_Position=vec4(P*2.-1.,0.,1.);}`;
const DEWF = `in vec2 q;flat in float s;out vec4 o;void main(){float l=length(q),a=atan(q.y,q.x),R=1.+.10*sin(a*2.+s*40.)+.06*sin(a*3.+s*91.);float x=l/R;if(x>=1.)discard;o=vec4(q/max(l,1e-3)*x*.5+.5,1.-x*x,s);}`;

/* ---------- 霜：一段一段畫成有稜線的小冰條，高度取最大的 ---------- */
const ICEV = `#version 300 es
precision highp float;layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in float f;uniform vec2 uR;uniform float uPx;out vec2 q;flat out float l,fc;flat out vec4 k;
void main(){fc=f;vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1),d=a.zw-a.xy;l=length(d);d/=max(l,1e-4);float m=max(b.x,b.y)+uPx*1.2;q=vec2(mix(-m,l+m,c.x),mix(-m,m,c.y));k=b;vec2 P=a.xy+d*q.x+vec2(-d.y,d.x)*q.y;gl_Position=vec4(P.x/uR.x*2.-1.,1.-P.y/uR.y*2.,0.,1.);}`;
const ICEF = `in vec2 q;flat in float l,fc;flat in vec4 k;uniform float uPx;out vec4 o;
void main(){float u=clamp(q.x/max(l,1e-4),0.,1.),d=length(vec2(q.x-u*l,q.y)),w=mix(k.x,k.y,u),e=max(w,uPx*.85),h=(1.-d/e)*w;if(h<=0.)discard;o=vec4(1.-mix(k.z,k.w,u),h,.02+fc*.98,1.);}`;
// 收尾：高度 → 朝哪邊歪（細的稜線，加上整根羽毛鼓起來的大起伏）
const BAKEF = `in vec2 vUv;uniform sampler2D uRaw;uniform float uPx;out vec4 o;
float H(vec2 u,float l){return textureLod(uRaw,u,l).g;}
void main(){vec2 e=uPx/uR;vec4 r=textureLod(uRaw,vUv,0.);vec2 g=vec2(H(vUv+vec2(e.x,0.),0.)-H(vUv-vec2(e.x,0.),0.),H(vUv+vec2(0.,e.y),0.)-H(vUv-vec2(0.,e.y),0.))/(2.*uPx);
  vec2 b=e*8.,G=vec2(H(vUv+vec2(b.x,0.),3.5)-H(vUv-vec2(b.x,0.),3.5),H(vUv+vec2(0.,b.y),3.5)-H(vUv-vec2(0.,b.y),3.5))/(16.*uPx);
  // 每一叢晶體躺的角度不一樣，所以有的亮、有的暗
  float tl=r.b*6.2832;vec2 n=-(g*.80+G*3.)+vec2(cos(tl),sin(tl))*.62*min(r.b*30.,1.);n/=sqrt(1.+dot(n,n));o=vec4(r.r,min(r.g/1.2,1.),n*.5+.5);}`;

/* ---------- 記憶 M ---------- */
const MEMF = `in vec2 vUv;in vec2 p;uniform sampler2D uM,uFr;uniform vec4 uD;uniform float uNew;out vec4 o;// uD＝幾秒、霧、霜、手指在不在
void main(){if(uNew>.5){float d=fbm3(p*vec2(.013,.009)+3.)*1.1+.35*n2(p*.055+9.)-.17;o=vec4(0.,0.,0.,S(.18,.78,d));return;}
  vec2 e=1./uR;vec4 m=textureLod(uM,vUv,0.);vec4 b=(textureLod(uM,vUv+vec2(e.x,0.),0.)+textureLod(uM,vUv-vec2(e.x,0.),0.)+textureLod(uM,vUv+vec2(0.,e.y),0.)+textureLod(uM,vUv-vec2(0.,e.y),0.))*.25;float dt=uD.x;
  float nz=n2(p*.33+20.);
  if(uD.z>.02){ // 霜：熱的地方融掉（厚的稜線最後才融），涼了從旁邊的冰往內長
    float h=textureLod(uFr,vUv,0.).g;m.b=mix(m.b,b.b,.45)*exp(-dt*1.5);float hot=S(.30,.62,m.b-.10*h+.10*(nz-.5));m.r=min(1.,m.r+hot*dt*5.);
    float f=1.-m.r,fb=1.-b.r;f=mix(f,fb,.55*(1.-hot));f+=dt*(1.-hot)*S(.30,.05,m.b)*(.34+2.4*h)*f*(1.-f);m.r=clamp(1.-f,0.,1.);if(m.r<.02)m.r=0.;
  }else{ // 霧：從邊上和疏的地方慢慢回來
    float f=1.-m.r;f+=dt*(.002+.016*nz*nz+(.012+.135*nz)*S(.02,.7,1.-b.r))*(.5+.9*(1.-m.a))*(uD.y>.02?1.:3.);m.r=clamp(1.-f,0.,1.);m.r=mix(m.r,b.r,.012);
    // 流過的水痕：整條一起慢慢變淡，不會斷成一截一截
    m.b=max(0.,mix(m.b,b.b,.05)-dt*.050);}
  // 邊上的水：中間的很快被抹平，邊上的留得久；剛融的地方一直出水
  float in_=S(.80,.99,b.r)*S(.8,.99,m.r);m.g=mix(m.g,b.g,.10);m.g*=exp(-dt*mix(.28,7.,in_));if(uD.z>.02){float ho=S(.30,.62,m.b)*S(.06,.30,textureLod(uFr,vUv,3.5).r)*S(0.,.4,uD.z);m.g=min(.85,m.g+dt*9.*ho*S(.02,.4,m.r)*S(.995,.5,b.r));}o=m;}`;
const STV = `#version 300 es
precision highp float;layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec4 c;uniform vec2 uR;out vec2 P;flat out vec4 s,k,v;
void main(){vec2 e=vec2(gl_VertexID&1,gl_VertexID>>1);float m=max(b.x,b.y)+b.z+3.;P=mix(min(a.xy,a.zw)-m,max(a.xy,a.zw)+m,e);s=a;k=b;v=c;gl_Position=vec4(P.x/uR.x*2.-1.,1.-P.y/uR.y*2.,0.,1.);}`;
// 一段圓頭的線：b＝頭尾的半寬、邊緣多軟、邊緣多毛
const STF = `in vec2 P;flat in vec4 s,k,v;out vec4 o;void main(){vec2 q=P-s.xy,d=s.zw-s.xy;float l=dot(d,d),u=l>0.?clamp(dot(q,d)/l,0.,1.):0.;float w=mix(k.x,k.y,u),x=length(q-d*u)+(n2(P*.42)-.5)*k.w;float a=S(w+k.z,w-k.z,x),y=(length(q-d*u)+(n2(P*.17+7.)-.5)*k.w*1.3-w)/(1.1+.10*w),L=sqrt(l),e=L>.01?dot(q,d)/L:0.,g=v.g*exp(-y*y);
  // 水只留在兩側；擦的時候指紋會留下幾條順著走的細痕
  if(L>.01){g*=S(-1.2,.2,e)*S(L+1.2,L-.2,e)*(.30+1.25*n2(P*.11+4.));if(v.a>0.){float sd=(q.x*d.y-q.y*d.x)/L;a*=1.-v.a*S(.62,.86,n2(vec2(sd*.85+30.,dot(P,d)/L*.012+v.a*50.)));}}
  if(a+g<=.004)discard;o=vec4(v.r*a,g,v.b*a,0.);}`;

/* ---------- 水珠 → F ---------- */
// a＝位置、半徑、濃度；b＝頭朝哪邊（停著時是正下方）、尾巴多長（0 是停著）、長得多歪（整數部分是亂數）
const DRV = `#version 300 es
precision highp float;layout(location=0) in vec4 a;layout(location=1) in vec4 b;uniform vec2 uR;out vec2 q;flat out vec4 k;flat out vec2 d;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);float R=a.z*pow(1.+b.z,-.30),m=R*2.1,L=R*(2.1*b.z+2.1);k=vec4(R,a.w,b.z,b.w);d=b.xy;q=vec2(mix(-L,m,c.x),mix(-m,m,c.y));vec2 P=a.xy+d*q.x+vec2(-d.y,d.x)*q.y;gl_Position=vec4(P.x/uR.x*2.-1.,1.-P.y/uR.y*2.,0.,1.);}`;
// 停著：一團圓胖的水，長寬和歪的方向每顆不同；大顆的往下墜，下緣寬、上緣平。跑起來：大圓頭拖一個小圓尾，兩個圓中間用切線連起來，所以尾端一定是圓的
const DRF = `in vec2 q;flat in vec4 k;flat in vec2 d;out vec4 o;
void main(){float R=k.x,sd=floor(k.w),st=S(0.,.45,k.z),ir=fract(k.w)*(1.-.7*st),sag=S(3.2,7.,R)*(1.-st);vec2 u=q/R;
  // 先把點推回「正圓」的座標，再算離邊多遠
  float wy=1.+.17*sag*clamp(u.x,-1.2,1.2),hx=u.x<0.?1.-.13*sag:1.+.06*sag;vec2 v=vec2(u.x/hx,u.y/wy);float a=atan(v.y,v.x+1e-5),p1=sd*1.7,p2=sd*2.9,W=1.+ir*(sin(a*2.+p1)+.42*sin(a*3.+p2)),dW=ir*(2.*cos(a*2.+p1)+1.26*cos(a*3.+p2));v/=W;
  float h=2.1*k.z,b=1.-.60*S(0.,.75,k.z),x,rl=1.;vec2 g,c=vec2(abs(v.y),-v.x);
  if(h<.01){x=length(v);g=v;}else{float B=(1.-b)/h,A=sqrt(1.-B*B),e=dot(c,vec2(-B,A));
    if(e<0.){x=length(v);g=v;}else if(e>A*h){vec2 z=v+vec2(h,0.);x=length(z)/b;g=z;rl=b;}else{float y0=c.y-c.x*B/A;rl=1.-B*y0;x=c.x/A/rl;g=vec2(-B,A*sign(v.y));}}
  g/=max(length(g),1e-3);vec2 en=v/max(length(v),1e-3);g-=vec2(-en.y,en.x)*dW/W*S(0.,.5,x);g=vec2(g.x/hx,g.y/wy);g/=max(length(g),1e-3);
  float n=1.-x*x,E=(exp(3.*n)-.0006)*k.y;if(E<=0.||n<-2.6)discard;vec2 nl=g*x;nl=d*nl.x+vec2(-d.y,d.x)*nl.y;o=E*vec4(1.,R*rl,nl);}`;

/* ---------- 凝結：一起長大、碰到就合成一顆、空的地方再冒新的 ---------- */
function* condense(seed) {
  const rn = SG.rnd(seed), T = DT, C = 2, N = T / C, cap = 90000, X = new Float32Array(cap), Y = new Float32Array(cap), R = new Float32Array(cap), head = new Int32Array(N * N), next = new Int32Array(cap); let n = 0;
  // 有的地方容易結水，有的地方不容易：大小才會有疏有密
  const pt = Array.from({ length: 60 }, () => [rn() * T, rn() * T, 8 + 26 * rn(), rn() < .55 ? -.34 : .42 * rn()]), W = new Float32Array(N * N); for (let y = 0; y < N; y++) if (y % 8 === 7 && (yield), 1) for (let x = 0; x < N; x++) { let s = 1; for (const q of pt) { let a = Math.abs(x * C - q[0]), b = Math.abs(y * C - q[1]); a = Math.min(a, T - a); b = Math.min(b, T - b); s += q[3] * Math.exp(-(a * a + b * b) / (q[2] * q[2])); } W[y * N + x] = Math.max(.35, s); }
  const cell = i => (Y[i] / C | 0) % N * N + (X[i] / C | 0) % N, dl = d => d > T / 2 ? d - T : d < -T / 2 ? d + T : d;
  const build = () => { head.fill(-1); let m = 0; for (let i = 0; i < n; i++) if (R[i] > 0) { X[m] = X[i]; Y[m] = Y[i]; R[m] = R[i]; m++; } n = m; for (let i = 0; i < n; i++) { const c = cell(i); next[i] = head[c]; head[c] = i; } };
  let mr = .3; const hit = (i, k) => { const s0 = R[i], cx = X[i] / C | 0, cy = Y[i] / C | 0, K = Math.ceil((s0 + mr) / C); for (let b = -K; b <= K; b++) for (let a = -K; a <= K; a++) for (let j = head[(cy + b + N) % N * N + (cx + a + N) % N]; j >= 0; j = next[j]) { if (j === i || !(R[j] > 0)) continue; const dx = dl(X[j] - X[i]), dy = dl(Y[j] - Y[i]), s = (s0 + R[j]) * k; if (dx * dx + dy * dy < s * s) return j; } return -1; };
  const sow = (m, r) => { for (let i = 0; i < m && n < cap; i++) { X[n] = rn() * T * .99999; Y[n] = rn() * T * .99999; R[n] = r * (.7 + .6 * rn()); n++; } };
  sow(38000, .17);
  for (let round = 0; round < 9; round++) {
    mr = 0; for (let i = 0; i < n; i++) { R[i] += .062 * W[cell(i)] * (.5 + rn()); if (R[i] > mr) mr = R[i]; } build();
    // 碰到就合成一顆，位置偏向大的那顆（大的底黏得比較牢）
    for (let i = 0; i < n; i++) { if (i % 1500 === 1499) yield; if (!(R[i] > 0)) continue; for (let k = 0; k < 3; k++) { const j = hit(i, .92); if (j < 0) break; const a = R[i] ** 3, b = R[j] ** 3, w = (b / (a + b)) ** 1.6, dx = dl(X[j] - X[i]), dy = dl(Y[j] - Y[i]); X[i] = (X[i] + dx * w + T) % T; Y[i] = (Y[i] + dy * w + T) % T; R[i] = Math.cbrt(a + b); R[j] = 0; if (R[i] > mr) mr = R[i]; } }
    if (round > 1 && round < 8) { const n0 = n; sow(7000, .15); build(); for (let i = 0; i < n; i++) { if (i % 1500 === 1499) yield; if (R[i] < .2 && hit(i, 1.12) >= 0) R[i] = 0; } } }
  // 還疊著的，小的那顆拿掉
  build(); for (let i = 0; i < n; i++) if (i % 1500 === 1499 && (yield), R[i] > 0) { const j = hit(i, .86); if (j >= 0 && R[j] >= R[i]) R[i] = 0; } build(); T0.big = mr;
  const a = []; for (let i = 0; i < n; i++) { const s = rn(), r = R[i] * 1.3; for (const ox of [0, X[i] < r ? T : X[i] > T - r ? -T : 0]) { for (const oy of [0, Y[i] < r ? T : Y[i] > T - r ? -T : 0]) { a.push(X[i] + ox, Y[i] + oy, R[i], s); if (!oy) { if (oy === 0 && !(Y[i] < r || Y[i] > T - r)) break; } } if (!(X[i] < r || X[i] > T - r)) break; } }
  return new Float32Array(a);
}
const T0 = SG.paneInfo = {};

/* ---------- 霜的生長 ----------
   每個枝尖都同時往前爬。水氣是一張粗的圖：長過的地方被吸走，慢慢再流進來，沒有水氣就停。撞到別根也停。
   主軸（0）長出側枝（1），側枝長出細針（2）；有空位的側枝偶爾自己變成一根小的主軸。 */
function* grow(W, H, seed, out) {
  const rn = SG.rnd(seed), C = 1, M = 14, gw = Math.ceil((W + M * 2) / C), gh = Math.ceil((H + M * 2) / C), occ = new Int32Array(gw * gh), at = (x, y) => { const a = (x + M) / C | 0, b = (y + M) / C | 0; return a < 0 || b < 0 || a >= gw || b >= gh ? -1 : b * gw + a; };
  const nt = Float32Array.from({ length: 4096 }, rn), vn = (x, y) => { x += 500; y += 500; const i = x | 0, j = y | 0, f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), q = (a, b) => nt[(b & 63) * 64 + (a & 63)]; return mix(mix(q(i, j), q(i + 1, j), u), mix(q(i, j + 1), q(i + 1, j + 1), u), v); };
  // 不能長進去的地方：左上的地名、中間的圓環、海平線上的太陽。room 是離它們多遠（點）
  const bx = (x, y, a, b, c, d) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - y, 0, y - d)) || -1, room = (x, y) => Math.min(bx(x, y, 16, H * .137 - 58, 266, H * .137 + 14), Math.hypot(x - W / 2, y - H * .402) - 134, Math.hypot((x - W / 2) / 1.25, y - H * .66) - 62);
  // 哪裡冷：越靠近邊和角落越冷，往裡面慢慢變暖，沒有一條界線
  const edge = (x, y) => Math.min(x, W - x, y, H - y), cold = (x, y) => { const c = Math.min(Math.hypot(x, H - y), Math.hypot(W - x, H - y), Math.hypot(W - x, y), Math.hypot(x, y) + 90); return clamp(Math.exp(-Math.max(0, edge(x, y)) / (42 + 95 * Math.exp(-c / 150))) * (.72 + .7 * vn(x * .03, y * .03))); };
  // 水氣
  const VC = 11, vw = Math.ceil((W + 40) / VC), vh = Math.ceil((H + 40) / VC); let vap = new Float32Array(vw * vh).fill(1), vb = new Float32Array(vw * vh); const vi = (x, y) => clamp((y + 20) / VC | 0, 0, vh - 1) * vw + clamp((x + 20) / VC | 0, 0, vw - 1);
  const flow = () => { for (let y = 0; y < vh; y++) for (let x = 0; x < vw; x++) { const i = y * vw + x, a = vap[i]; vb[i] = a + .16 * ((x ? vap[i - 1] : a) + (x < vw - 1 ? vap[i + 1] : a) + (y ? vap[i - vw] : a) + (y < vh - 1 ? vap[i + vw] : a) - 4 * a) + .010 * (1 - a); } [vap, vb] = [vb, vap]; };
  let ids = 0, tips = [], clock = 0; const S = out.s; let n = 0; const seg = (a, b, c, d, w0, w1, t0, t1, f) => { if (n + 9 > S.length) return; S[n] = a; S[n + 1] = b; S[n + 2] = c; S[n + 3] = d; S[n + 4] = w0; S[n + 5] = w1; S[n + 6] = t0; S[n + 7] = t1; S[n + 8] = f; n += 9; };
  // 停下來的枝尖要收尖，不能是平平的一截
  const end = q => { const L = q.tr; if (!L) return; const m = Math.min(L.length, q.lv ? 5 : 9); for (let i = 0; i < m; i++) { const o = L[L.length - 1 - i]; S[o + 5] *= .18 + .82 * i / m; S[o + 4] *= .18 + .82 * (i + 1) / m; } };
  const spine = (x, y, a, len, big, k, wait = 0, par = 0) => tips.push({ lv: 0, x, y, a, len, big, k, wait, par, id: ++ids, s: 0, nb: 2, side: rn() < .5 ? 1 : -1, wob: rn() * 50, wide: (.30 + .16 * rn()), open: 1.02 + .22 * rn(), v: 1, f: rn(), h: 1, tr: [] });
  // 種子：角落幾根大的先長，邊上中的，再來是填空的小的。每根先往前看會不會長到字上，長度各自隨機停在半路
  const seed1 = (x, y, a, len, big, k, wait) => { let X = x, Y = y, A = a, s = 0; while (s < len) { A += k * (.4 + 1.3 * s / len) * 4; X += Math.cos(A) * 4; Y += Math.sin(A) * 4; s += 4; if (s > 12 && room(X, Y) < 3) break; } spine(x, y, a, s < len ? s * (.62 + .36 * rn()) : len, big, k, wait); };
  seed1(W + 5, -5, 2.30, 300, 1.45, .0034, 0); seed1(W * .80, -5, 1.45, 150, 1.05, .006, 14); seed1(W + 4, H * .14, 2.62, 170, 1.15, -.004, 22); seed1(W + 4, H * .285, 2.30, 90, .9, .008, 34);
  seed1(-4, H * .80, -1.00, 300, 1.4, .0040, 0); seed1(-4, H * .665, -.50, 120, 1.0, -.007, 26); seed1(-4, H * .30, -1.15, 120, .95, .005, 30); seed1(W + 4, H * .83, -2.30, 320, 1.45, -.0032, 4); seed1(W + 4, H * .655, -2.75, 150, 1.05, .005, 18); seed1(W + 4, H * .52, 2.2, 80, .85, -.006, 38);
  seed1(-4, H + 4, -.80, 260, 1.3, -.003, 6); seed1(W + 4, H + 4, -2.30, 260, 1.3, .003, 8); seed1(-5, -5, .95, 90, .95, .004, 20);
  for (let i = 0; i < 190; i++) { const e = rn() * (W + H) * 2; let x, y, a; if (e < W) { x = e; y = -4; a = Math.PI / 2; } else if (e < W + H) { x = W + 4; y = e - W; a = Math.PI; } else if (e < W * 2 + H) { x = e - W - H; y = H + 4; a = -Math.PI / 2; } else { x = -4; y = e - W * 2 - H; a = 0; }
    const c = clamp((cold(clamp(x, 3, W - 3), clamp(y, 3, H - 3)) - .5) * 2), f = rn(); seed1(x, y, a + (rn() - .5) * 1.8, 9 + (24 + 100 * c) * f * f * f + 26 * rn(), .52 + .42 * rn(), (rn() - .5) * .024, 4 + 90 * rn()); }
  const step = 1.5; let work = 0; const free = (q, x, y) => { const i = at(x, y), o = i < 0 ? 0 : occ[i]; return !o || o === q.id || q.s < 4 && o === q.par; };
  while (tips.length && clock < 900) { clock++; if (clock % 2 === 0) flow(); const next = [];
    for (const q of tips) { if (q.wait > 0) { q.wait--; next.push(q); continue; }
      const c = cold(q.x, q.y); if (rn() < (q.lv ? .10 : .012) * (1 - c) * (1 - c) || q.s > 5 && room(q.x, q.y) < (q.lv ? 4 : 0)) { end(q); continue; } const vi0 = vi(q.x, q.y), va = vap[vi0]; q.go = (q.go ?? rn()) + q.v * (.30 + .70 * clamp(c * 2.2)) * (va / (va + .22)) * 1.22; if (va < .05 && rn() < .1) { end(q); continue; } if (q.go < 1) { next.push(q); continue; } q.go -= 1;
      const u = q.s / q.len; q.a += q.lv ? q.k * step : (q.k * (.4 + 1.3 * u) + (vn(q.s * .035 + q.wob, q.wob) - .5) * .030) * step + (rn() - .5) * .03;
      const ca = Math.cos(q.a), sa = Math.sin(q.a), x = q.x + ca * step, y = q.y + sa * step;
      if (!free(q, q.x + ca * .9, q.y + sa * .9) || !free(q, x, y) || !free(q, x + ca * .8, y + sa * .8)) { end(q); continue; } for (const e of [.5, 1]) { const j = at(q.x + ca * step * e, q.y + sa * step * e); if (j >= 0 && !occ[j]) occ[j] = q.id; } vap[vi0] -= q.lv ? .0040 : .012; work++;
      // 主軸底下粗、尖端細；側枝細很多，是一根根直的針
      const t0 = clock - 1, t1 = clock, th = (q.lv ? mix(.52, .20, u) * q.big : mix(.98, .30, u) * q.big) * q.h * (.62 + .38 * c); q.tr.push(n); seg(q.x, q.y, x, y, q.w ?? th, th, t0, t1, q.f); q.w = th; q.x = x; q.y = y; q.s += step; if (q.s < q.len) next.push(q);
      if (!q.lv) { q.nb -= step; while (q.nb <= 0) { q.nb += (1.75 + .7 * rn()) * Math.sqrt(q.big) * (1 + 1.1 * (1 - c) * (1 - c)); q.side = -q.side; const lobe = .35 + 1.1 * vn(q.s * .09 + q.wob * 3 + (q.side > 0 ? 40 : 0), 7.5), L = q.len * q.wide * lobe * Math.sin(Math.PI * clamp(u * .80 + .17)) ** .8 * (.45 + .85 * rn()) * (.55 + .45 * c) + 2, open = q.open + (rn() - .5) * .10;
          if (L > 15 && u > .05 && rn() < .085) next.push({ lv: 0, x, y, a: q.a + q.side * open, len: L * (1.3 + .7 * rn()), big: q.big * .78, k: -q.side * .003, wait: 1, par: q.id, id: ++ids, s: 0, nb: 2, side: 1, wob: rn() * 50, wide: .30, open: q.open, v: .92, w: .4, f: (q.f + .25 * rn() + .9) % 1, h: 1, tr: [] });
          else if (rn() < .72 + .22 * c) next.push({ lv: 1, x, y, a: q.a + q.side * open, len: L, big: clamp(q.big, .75, 1.15), k: -q.side * .0035 * rn(), wait: 1, par: q.id, id: ++ids, s: 0, nb: 1.2 + rn(), side: 1, v: .66, w: .4, f: (q.f + .16 * rn() * q.side + 1) % 1, h: .55 + .75 * rn() * rn() + .3 * rn(), tr: [] }); } }
      else { q.nb -= step; if (q.nb <= 0) { q.nb += 1.3 + .8 * rn(); for (const z of [-1, 1]) { if (rn() < .12) continue; const l = (1.0 + 2.6 * rn() * rn() + 1.5 * (1 - u)), b = q.a + z * (1.0 + .10 * rn()), X = x + Math.cos(b) * l, Y = y + Math.sin(b) * l; if (!free(q, X, Y)) continue; seg(x, y, X, Y, .25 * q.big, .08, t1 + 1, t1 + 4, q.f); } } } }
    tips = next; if (work > 2500) { work = 0; yield; } }
  out.n = n / 9; out.t = clock;
}

/* ---------- 全部接起來 ---------- */
SG.makePane = G => {
  const gl = G.gl, rn = SG.rnd(41);
  const P = { base: G.program('霧底', BASEF), dew: G.program('霧珠', DEWF, DEWV), ice: G.program('霜', ICEF, ICEV), bake: G.program('霜的起伏', BAKEF), mem: G.program('玻璃的記憶', MEMF), st: G.program('擦過', STF, STV), dr: G.program('水珠', DRF, DRV) };
  const buf = gl.createBuffer(), vaos = {};
  // 一次畫很多個小方塊。L 是每個欄位幾個數
  const inst = (name, data, n, L) => { if (!n) return; let v = vaos[name]; if (!v) { v = vaos[name] = { a: gl.createVertexArray(), b: gl.createBuffer() }; gl.bindVertexArray(v.a); gl.bindBuffer(gl.ARRAY_BUFFER, v.b); const st = L.reduce((a, b) => a + b, 0) * 4; let o = 0; L.forEach((c, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, c, gl.FLOAT, false, st, o); gl.vertexAttribDivisor(i, 1); o += c * 4; }); }
    gl.bindVertexArray(v.a); gl.bindBuffer(gl.ARRAY_BUFFER, v.b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.bindVertexArray(G.vao); };
  const T = { ms: {} }; let W = G.W, H = 0, M = null, frost = null, job = null, fresh = true, acc = 0, calmT = 0, st = { w: 0, fog: 0, ice: 0 };
  /* 霧珠的圖 */
  let dew = null, mist = null; const makeDew = (ms = 1e9) => { const t0 = performance.now(); mist ||= condense(9); let q; do { q = mist.next(); } while (!q.done && performance.now() - t0 < ms); if (!q.done) return; const a = q.value; mist = null; dew = G.target(DT * DQ, DT * DQ, { ifmt: gl.RGBA8, wrap: gl.REPEAT, mip: 1 }); G.use(P.dew, dew); gl.clearColor(.5, .5, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.clearColor(0, 0, 0, 0); inst('dew', a, a.length / 4, [4]); G.mips(dew); T.dewN = a.length / 4; T.ms.dew = performance.now() - t0; };
  /* 霜的圖：分很多小段算，算完才畫 */
  const FQ = 2.4; const startFrost = () => { const o = { s: new Float32Array(9 * 130000) }; job = { o, g: grow(W, H, 23, o), ms: 0 }; };
  const tend = ms => { if (!job) return; const t0 = performance.now(); let d; do { d = job.g.next().done; } while (!d && performance.now() - t0 < ms); job.ms += performance.now() - t0; if (!d) return;
    const { o } = job, w = Math.round(W * FQ), h = Math.round(H * FQ), raw = G.target(w, h, { mip: 1 }), px = 1 / FQ; for (let i = 0, a = o.s; i < o.n; i++) { a[i * 9 + 6] /= o.t; a[i * 9 + 7] = Math.min(1, a[i * 9 + 7] / o.t); }
    G.use(P.ice, raw, { uPx: px }); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); inst('ice', o.s.subarray(0, o.n * 9), o.n, [4, 4, 1]); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); G.mips(raw);
    G.free(frost); frost = G.target(w, h, { ifmt: gl.RGBA8, mip: 1 }); G.pass(P.bake, frost, { uRaw: { tex: raw.t }, uPx: px }); G.mips(frost); G.free(raw); const v = vaos.ice; gl.deleteBuffer(v.b); gl.deleteVertexArray(v.a); delete vaos.ice; T.ms.ice = job.ms; T.iceN = o.n; T.iceT = o.t; job = null; };
  const size = () => { if (H === G.H && W === G.W) return; W = G.W; H = G.H; if (M) { G.free(M.r); G.free(M.w); } M = G.pair(W, Math.round(H)); T.M = M.r; fresh = true; startFrost(); };
  const remember = () => { G.pass(P.mem, M.w, { uNew: 1, uM: { tex: G.blank.t }, uFr: { tex: G.blank.t } }); M.swap(); fresh = false; calmT = 999; };

  /* 這一格要在玻璃上擦掉的線 */
  let marks = []; const mark = (x0, y0, x1, y1, w0, w1, soft, rag, r, g, b, a = 0) => marks.push(x0, y0, x1, y1, w0, w1, soft, rag, r, g, b, a);
  const press = () => { if (!marks.length) return; calmT = 0; G.use(P.st, M.r); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); inst('st', new Float32Array(marks), marks.length / 12, [4, 4, 4]); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); marks = []; };

  /* ---------- 水珠 ---------- */
  let seq = 0; T.drops = [];
  // 有字和按鈕的地方（照 main.js 的版面，左、上、右、下）：停在上面的水珠要流走。版面改了就給 pane.keep
  const words = () => T.keep || [[16, H * .137 - 52, 264, H * .137 + 12], [60, H * .402 - 92, 330, H * .402 + 96], [24, H * .853 - 60, 196, H * .853 + 24], [260, H * .853 - 54, 366, H * .853 + 6]], onWord = (x, y, r) => words().some(z => x > z[0] - r && x < z[2] + r && y > z[1] - r && y < z[3] + r);
  T.drop = (x, y, r, o = {}) => { const d = { x, y, r, vx: 0, vy: 0, age: 0, s: ++seq * 7 % 97 + rn(), irr: .05 + .10 * rn(), str: 0, w: 1, trail: 0, gap: 6 + 20 * rn(), turn: (rn() - .5) * .8, tl: 10 + 40 * rn(), hold: 0, ...o }; T.drops.push(d);
    // 換頁留下來的水（什麼都沒交代的）：大的往下流，其他的縮成大小很不一樣的小珠，旁邊散幾點更小的
    if (!Object.keys(o).length) { if (r > 6.5 && rn() < .55) { d.run = 1; d.hold = .1 + .7 * rn(); } else { d.to = Math.max(.7, Math.min(r, 7) * (.16 + .62 * rn() ** 2.2)); for (let i = 0, n = 3 * rn() | 0; i < n; i++) { const a = rn() * TAU, l = r * (1.2 + 1.6 * rn()); T.drop(x + Math.cos(a) * l, y + Math.sin(a) * l, .5 + 1.1 * rn() * rn(), { left: 1 }); } } }
    return d; };
  const vol = r => r * r * r, tab = Float32Array.from({ length: 1024 }, rn), grip = (x, y) => { x = x / 13 + 99; y = y / 9 + 99; const i = x | 0, j = y | 0, f = x - i, g = y - j, q = (a, b) => tab[(b & 31) * 32 + (a & 31)]; return mix(mix(q(i, j), q(i + 1, j), f), mix(q(i, j + 1), q(i + 1, j + 1), f), g); };
  let rainT = 0, runT = 1.2, streak = null, pool = null, press0 = 0, acc2 = 0, swept = 0;
  // 水珠合在一起：大的留下，位置照重量移一點
  const join = (a, b) => { const A = vol(a.r), B = vol(b.r); a.x = mix(a.x, b.x, B / (A + B)); if (B > A * .5) a.y = mix(a.y, b.y, B / (A + B)); a.r = Math.min(10.5, Math.cbrt(A + B)); b.r = 0; };
  const simulate = (dt, mode, still) => {
    const D = T.drops, n0 = D.length; let running = 0;
    for (let i = 0; i < n0; i++) { const d = D[i]; if (!(d.r > 0)) continue; d.age += dt;
      if (d.node) { bead(d, dt); continue; }
      if (d.hang) { if (d.pool) { d.r += (6.4 - d.r) * (1 - Math.exp(-dt * .75)); if (!d.keep) { d.hang = 0; d.run = d.r > 3 ? 1 : 0; } } continue; }
      if (d.wait > 0) { d.wait -= dt; continue; }
      if (d.to && !d.run) { d.r += (d.to - d.r) * (1 - Math.exp(-dt * 3.2)); if (d.r < d.to * 1.06) d.to = 0; }
      // 停在字或按鈕上：小的很快被吸走，大的馬上往下流，流出去才又慢下來
      const on = !still && onWord(d.x, d.y, d.r * .5); if (on) { d.zt = (d.zt ?? -.15 - .45 * rn()) + dt; if (d.zt > 0) { if (d.r < 2.7 && !(d.run && d.vy > 40)) d.r -= dt * 3.4; else if (!d.run) { d.run = d.flee = 1; d.hold = 0; } } } else { d.zt = null; if (d.flee) d.flee = 0; }
      if (d.r > RC * (.92 + .5 * grip(d.x, d.y)) && !d.run) { d.run = 1; d.hold = .1 + .3 * rn(); }
      if (d.run) { if (d.rain) running++;
        // 走走停停：黏住的時候往回縮成一團，掙脫之後先衝一下
        if (d.hold > 0) { d.hold -= dt; d.vy *= Math.exp(-dt * 14); d.vx *= Math.exp(-dt * 14); if (d.hold <= 0) d.vy += 14; }
        else { const g = grip(d.x * 1.3, d.y), sp = (18 + 19 * Math.max(0, d.r - 2.6)) * (.35 + 1.1 * g) * (mode === 2 ? .6 : 1) + (on ? d.flee ? 105 : 26 : 0); d.vy += (sp - d.vy) * (1 - Math.exp(-dt * 5)); d.tl -= d.vy * dt; if (d.tl < 0) { d.tl = 8 + 46 * rn() * rn(); d.turn = clamp(d.turn * .3 + (rn() - .5) * 1.5, -.75, .75); if (rn() < .30 && d.r < 6.6 && !on) d.hold = .15 + .9 * rn() * rn(); }
          d.vx += (d.turn * d.vy - d.vx) * (1 - Math.exp(-dt * 9)); }
        const ox = d.x, oy = d.y; d.x += d.vx * dt; d.y += d.vy * dt; if (d.x < 4) { d.x = 4; d.turn = .4; } if (d.x > W - 4) { d.x = W - 4; d.turn = -.4; }
        const mv = Math.hypot(d.x - ox, d.y - oy); if (mv > 0 && mode) { const w = d.r * (mode === 2 ? .62 : .72); if (d.w0 == null) d.w0 = w; if (mode === 2) mark(ox, oy - d.r * .4, d.x, d.y - d.r * .2, d.w0, w, .8, .9, .92, 0, .25); else mark(ox, oy - d.r * .4, d.x, d.y - d.r * .2, d.w0, w, .9 + d.r * .14, .5, .42, .15, 1); d.w0 = w; }
        d.trail += mv; if (d.trail > d.gap && d.r > 2.2 && !on) { d.trail = 0; d.gap = 4 + 34 * rn() * rn() + (mode ? 0 : 6); const r = .45 + 1.35 * rn() * rn(), tl = d.r * (.8 + 2.1 * d.str); T.drop(d.x - (d.dx ?? 0) * tl + (rn() - .5) * d.r * .3, d.y - tl, r, { left: 1, rain: d.rain, irr: .10 + .14 * rn() }); d.r = Math.cbrt(Math.max(3, vol(d.r) - vol(r) * 1.6)); }
        d.r -= dt * (mode === 1 ? .06 : .32); if (d.r < 2.5 && !d.flee) { d.run = 0; d.vx = d.vy = 0; }
        for (let j = 0; j < D.length; j++) { const q = D[j]; if (q === d || !(q.r > 0) || q.hang || q.node || q.left && q.age < .5) continue; const dx = q.x - d.x, dy = q.y - d.y, l = d.r + q.r * .7; if (dx * dx + dy * dy < l * l) { if (q.run && q.r > d.r) { join(q, d); break; } join(d, q); d.hold = 0; } } }
      else if (mode === 1) { if (d.r < 1.7) d.r -= dt * (d.left ? .035 : .012) * (n0 > 150 ? 2 : 1); }
      else if (!d.keep && !d.to) d.r -= dt * (d.r < 1.5 ? .20 : .13) * (mode === 2 ? .7 : 1);
      const v = Math.hypot(d.vx, d.vy), to = d.run ? clamp((v - 24) / 85, 0, 1.1) : 0; d.str += (to - d.str) * (1 - Math.exp(-dt * (to > d.str ? 7 : 6))); if (d.str < .01) d.str = 0;
      // 頭朝著跑的方向；慢下來就轉回正下方，因為重量是往下的
      { const k = clamp((v - 12) / 30), a = 1 - Math.exp(-dt * 8); d.dx = mix(d.dx ?? 0, v > 1 ? d.vx / v * k : 0, a); d.dy = Math.sqrt(Math.max(.05, 1 - d.dx * d.dx)); }
      if (d.r <= .35 || d.y > H + 24) d.r = 0; }
    if (mode === 1 && !still) { rainT -= dt; runT -= dt; if (rainT < 0) { rainT = .25 + .5 * rn(); if (n0 < 200 || rn() < .3) drip(rn() * W, rn() * H * .96, .7 + 3.6 * rn() ** 3); }
      // 一次只讓一兩顆在跑：都停了，過一會兒挑一顆大的，讓雨把它餵到撐不住
      if (running < 1 && runT < 0) { runT = 1.6 + 3.2 * rn(); let b = null; for (const d of T.drops) if (d.rain && !d.run && d.r > 1.6 && d.y < H * .7 && (!b || d.r + 3 * rn() > b.r + 1)) b = d; if (b) { b.feed = 1; } } }
    for (const d of T.drops) if (d.feed && d.r > 0) { d.r += dt * 1.9; if (d.r > RC * 1.05) { d.feed = 0; d.run = 1; } }
    if (T.drops.length) T.drops = T.drops.filter(d => d.r > 0);
    if (T.drops.length > 520) T.drops.splice(0, T.drops.length - 520); };
  // 一滴雨打上來：落在別顆上就合成一顆
  const drip = (x, y, r) => { if (onWord(x, y, r + 1)) return null; for (const q of T.drops) if (q.r > 0 && !q.node && !q.hang) { const l = q.r + r; if ((q.x - x) ** 2 + (q.y - y) ** 2 < l * l) { const s = { x, y, r }; join(q, s); return q; } } return T.drop(x, y, r, { rain: 1, irr: .06 + .13 * rn() }); };

  /* 放晴時的水痕：先是連續的一道，過一會兒從細的地方斷開，往一節一節的中心縮成水珠 */
  const lay = (k, x, y, sp) => { k.len += k.ds; k.pts.push([x, y]); k.lump += (rn() - .5) * .34 - k.lump * .11; const r = Math.max(1.5, k.w * (1 + clamp(k.lump, -.45, .55)) * mix(1, .74, clamp(sp / 900))); T.drop(x, y, r, { node: k, sl: k.len, r0: r, irr: .0, w: 1 }); if (k.len > k.nextS) { k.sites.push(k.len); k.nextS = k.len + 10 + 40 * rn() * rn() + 8 * rn(); } k.w = Math.max(2.1, k.w - .0035 * k.ds); };
  const along = (k, s) => { const i = clamp(s / k.ds - 1, 0, k.pts.length - 1), a = i | 0, b = Math.min(k.pts.length - 1, a + 1), f = i - a; return [mix(k.pts[a][0], k.pts[b][0], f), mix(k.pts[a][1], k.pts[b][1], f)]; };
  const bead = (d, dt) => { const k = d.node; if (!k.sites.length) k.sites.push(d.sl);
    if (d.site == null) { if (k.on && k.len - d.sl < 40) { d.w = 1; } else { let b = k.sites[0]; for (const s of k.sites) if (Math.abs(s - d.sl) < Math.abs(b - d.sl)) b = s; d.site = b; if (Math.abs(b - d.sl) > 6 && rn() < .10) { d.node = null; d.r = .6 + .8 * rn(); d.irr = .1; return; } } }
    const a = ss(.0, .5, d.age), b = ss(.55, 1.5, d.age); d.r = d.r0 * mix(1.42, 1, a); if (d.site == null || b <= 0) return;
    const off = d.site - d.sl, l = Math.abs(off); if (l > .9) { d.sl += Math.sign(off) * Math.min(l, (10 + l * 5.5) * b * dt); const [x, y] = along(k, d.sl); d.x = x; d.y = y; d.r = d.r0 * (1 - .55 * b * ss(3, 14, l)); if (d.r < .5) d.r = 0; }
    else { const q = k.done.get(d.site), v = d.r0 * d.r0 * k.ds * .42; if (q && q.r > 0 && !q.run) { q.r = Math.cbrt(vol(q.r) + v); d.r = 0; } else { d.node = null; d.r = Math.max(1.6, Math.cbrt(v * 2.2)); d.irr = .04 + .07 * rn(); d.streak = 1; k.done.set(d.site, d); } } };

  /* ---------- 手指 ---------- */
  const finger = (dt, s, mode) => { const f = s.finger; if (!f || !f.on) { if (streak) { streak.on = 0; streak = null; } if (pool) { pool.keep = 0; pool = null; } press0 = 0; if (T.lx != null && mode === 1) { mark(T.lx, T.ly, T.lx, T.ly, T.wp || 16, T.wp || 16, 1.8, 2.4, 1, .5, 0); if (swept > 60) spill(T.lx, T.ly, 1); } swept = 0; T.lx = null; return; }
    const first = T.lx == null, x0 = first ? f.x : T.lx, y0 = first ? f.y : T.ly, x = f.x, y = f.y, l = Math.hypot(x - x0, y - y0); T.lx = x; T.ly = y; const nx = l ? -(y - y0) / l : 0, ny = l ? (x - x0) / l : 1;
    if (mode === 0) { if (!streak || l > 120) { streak = { on: 1, ds: 2, len: 0, w: 4.7, lump: 0, pts: [], sites: [], nextS: 5 + 8 * rn(), done: new Map(), res: 0 }; lay(streak, x, y, 0); }
      const k = streak; k.res += l; let u = 0; while (k.res >= k.ds && l > 0) { k.res -= k.ds; u += k.ds; const q = clamp(u / l); lay(k, mix(x0, x, q), mix(y0, y, q), l / Math.max(dt, .001)); } }
    else if (mode === 1) { const w = 16.4 + 1.9 * Math.sin(T.lx * .031 + T.ly * .043) + 1.6 * Math.min(1, press0); T.wp = w; if (first) mark(x, y, x, y, w, w, 1.8, 2.4, 1, .45, 0); else mark(x0, y0, x, y, w, w, 1.8, 2.4, 1, .62, 0, .17); swept += l; acc2 += l; press0 += dt;
      for (const q of T.drops) if (q.r > 0 && !q.run && !q.hang) { const dx = q.x - x, dy = q.y - y; if (dx * dx + dy * dy < (w - 1) ** 2) { swept += vol(q.r) * .5; q.r = 0; } }
      // 推到邊上的水：兩側一小顆一小顆，下緣比較多
      while (acc2 > 5) { acc2 -= 5; const q = rn(), sd = rn() < .5 ? 1 : -1; if (rn() < .82) { const big = sd * ny > 0 ? 1.35 : 1; T.drop(mix(x0, x, q) + nx * sd * (w + .8 + rn() * 1.6), mix(y0, y, q) + ny * sd * (w + .8 + rn() * 1.6), (.55 + 1.5 * rn() * rn()) * big, { rain: 1, irr: .10 + .14 * rn() }); } }
      if (swept > 150 + 90 * rn()) spill(x, y, 0); }
    else { const mv = clamp(l / 14); press0 = Math.max(0, press0 + dt - mv * dt * 3); const w = 12 + 26 * (1 - Math.exp(-press0 * .62)); mark(x0, y0, x, y, w, w, w * .55, 3, 0, 0, 1);
      if (pool && (Math.abs(pool.x - x) > w * .8 || !(pool.r > 0))) { pool.keep = 0; pool = null; } if (press0 > .35 && !pool) pool = T.drop(x + (rn() - .5) * 8, y + w * .72, .8, { hang: 1, keep: 1, pool: 1, irr: .05 });
      if (pool) { pool.y += (y + w * .80 - pool.y) * (1 - Math.exp(-dt * 6)); if (pool.r > 5.6) { pool.keep = 0; pool.hang = 0; pool.run = 1; pool.hold = .05; pool = null; press0 = Math.max(.4, press0); } }
      acc2 += l; while (acc2 > 9) { acc2 -= 9; const sd = rn() < .5 ? 1 : -1, q = rn(); if (rn() < .6) T.drop(mix(x0, x, q) + nx * sd * w * (.55 + .3 * rn()), mix(y0, y, q) + ny * sd * w * (.55 + .3 * rn()), .6 + 1.7 * rn() * rn(), { irr: .08 + .1 * rn() }); } } };
  // 推出來的水積多了，從下緣掛一大顆，過一會兒往下流
  const spill = (x, y, end) => { if (x == null) return; const r = clamp(4.2 + swept * .008, 4.4, 6.6); swept = 0; T.drop(x + (rn() - .5) * 14, y + (T.wp || 11.5) + 1 + rn() * 1.5, r, { rain: 1, run: 1, hold: .15 + .5 * rn(), irr: .05 }); if (end && rn() < .7) T.drop(x + (rn() - .5) * 20, y + (T.wp || 11.5) + .5 + rn() * 2, 2 + 1.6 * rn(), { rain: 1 }); };

  /* ---------- 對外 ---------- */
  T.step = (dt, s) => { dt = Math.min(dt, .07); st = s; size(); if (fresh) remember(); if (!dew) { if (s.fog > 0) makeDew(); else if (s.spare && !job) makeDew(3); } if (s.ice > 0) tend(1e9); else if (s.spare) tend(3);
    const mode = s.w === 2 && s.ice > .2 ? 2 : s.w === 1 && s.fog > .2 ? 1 : 0; finger(dt, s, mode); simulate(dt, mode, s.still); press();
    acc += dt; calmT += dt; if (acc >= STEP && calmT > 180) acc = 0; /* 沒有人擦過，或早就長回來了：每一點都不會再變，不用算 */ else if (acc >= STEP) { const d = Math.min(acc, .1); acc = 0; G.pass(P.mem, M.w, { uNew: 0, uM: { tex: M.r.t }, uFr: { tex: (frost || G.blank).t }, uD: [d, s.fog, s.ice, 0] }); M.swap(); } };
  Object.defineProperty(T, 'M', { get: () => { size(); return M.r; }, set() { }, configurable: true });
  T.uniforms = () => ({ uPM: { tex: M.r.t }, uPD: { tex: (dew || G.blank).t }, uPF: { tex: (frost || G.blank).t }, uPB: { tex: (base || G.blank).t }, uPn: [dew ? st.fog : 0, frost ? st.ice : 0, 0, 0] });
  // 天空更新過就重算一次霧底
  let base = null; T.base = V => { const fog = dew && st.fog > .002, ice = frost && st.ice > .002; if (!fog && !ice) return; const h = Math.round(G.H / 2); if (!base || base.h !== h) { G.free(base); base = G.target(196, h); } G.pass(P.base, base, { uV: { tex: V.t }, uFog: fog ? 1 : 0 }); };
  // 隔 ms 毫秒畫一次的話，有沒有哪一顆會跳超過 0.8 點（這時候每一格都要畫，不然會一頓一頓）
  T.lively = ms => T.drops.some(d => d.r > 0 && !d.hang && (d.node || d.to || d.run && Math.abs(d.vy) * ms > 800));
  // 跟上次畫的時候比，哪幾顆動過，回傳那幾塊 [左, 上, 右, 下]。all：整張剛畫過，只要記下來
  let seen = new Map();
  T.moved = all => { const R = [], was = seen; seen = new Map(); for (const d of T.drops) { if (!(d.r > .3)) continue; const p = was.get(d); if (p && !all && Math.abs(p[0] - d.x) + Math.abs(p[1] - d.y) < .04 && Math.abs(p[2] - d.r) < .03 && Math.abs(p[3] - d.str) < .02) { seen.set(d, p); was.delete(d); continue; }
      const m = d.r * 2.1 + 1, l = d.r * 2.1 * (d.str + 1), x = d.x - (d.dx ?? 0) * l, y = d.y - (d.dy ?? 1) * l, q = [d.x, d.y, d.r, d.str, [Math.min(x, d.x) - m, Math.min(y, d.y) - m, Math.max(x, d.x) + m, Math.max(y, d.y) + m]]; seen.set(d, q); if (!all) R.push(q[4]); }
    if (!all) for (const p of was.values()) R.push(p[4]); return R; };
  T.drawDrops = F => { const D = T.drops; if (!D.length) return; const a = new Float32Array(D.length * 8); let n = 0; for (const d of D) { if (!(d.r > .3)) continue; const o = n * 8; a[o] = d.x; a[o + 1] = d.y; a[o + 2] = d.r; a[o + 3] = d.node ? Math.min(1, .977 * d.node.ds / d.r) : 1; a[o + 4] = d.dx ?? 0; a[o + 5] = d.dy ?? 1; a[o + 6] = d.str; a[o + 7] = Math.floor(d.s) + Math.min(d.r < 4 ? .045 + .012 * d.r : .13, d.irr * .8); n++; }
    G.use(P.dr, F); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); inst('dr', a.subarray(0, n * 8), n, [4, 4]); gl.disable(gl.BLEND); };
  T.clear = () => { T.drops = []; marks = []; streak = pool = null; size(); remember(); };
  // 換到雨夜：先讓雨下過一陣子，留下雨滴和流過、又起了一半霧的水痕
  const storm = function* () { for (let i = 0; i < 95; i++) { drip(rn() * W, rn() * H, .6 + 3.9 * rn() ** 3); if (i % 30 === 29) yield 0; } yield 0; const keep = []; const N = 9; for (let k = 0; k < N; k++) { const d = T.drop((k + .15 + .7 * rn()) / N * W, H * (-.05 + .55 * rn() * rn()), 5 + 1.6 * rn(), { rain: 1, run: 1 }), y0 = d.y; const end = H * (.25 + .8 * rn()), m0 = marks.length; let g = 0; while (d.r > 0 && d.y < Math.max(end, d.y0 ?? 0) && g++ < 900) { simulate(1 / 30, 1, 1); if (!T.drops.includes(d)) break; if (g % 12 === 0) yield (k + clamp((d.y - y0) / Math.max(1, end - y0))) / N; }
      const n = (marks.length - m0) / 12, old = .55 + .45 * rn(); for (let i = 0; i < n; i++) { const o = m0 + i * 12, y = i / Math.max(1, n - 1); const k = mix(.10, 1, y ** .8) * old; marks[o + 8] = .42 * k; marks[o + 9] = .10 * y * old; marks[o + 10] = k; } if (k < N - 1 && d.r > 0) { d.run = 0; d.vx = d.vy = d.str = 0; d.r = Math.min(d.r, 2.2 + 1.6 * rn()); } yield (k + 1) / N; } };
  // 一口氣算完要四、五十毫秒，換頁中間會頓一下。所以換頁前半段就先在旁邊一點一點算（to＝這一刻要算到幾成），到中間直接換上去
  let pot = null; T.brew = (to = 9) => { size(); if (!pot || pot.H !== H) pot = { H, d: [], m: [], at: 0, g: storm() }; const d0 = T.drops, m0 = marks; T.drops = pot.d; marks = pot.m; while (!pot.done && pot.at < to) { const q = pot.g.next(); pot.done = q.done; pot.at = q.value ?? 9; } pot.d = T.drops; pot.m = marks; T.drops = d0; marks = m0; };
  T.wet = () => { size(); remember(); T.brew(); T.drops = pot.d; marks = pot.m; pot = null; press(); };
  // 換到這種天氣要用的先做一小段。都好了回傳 true
  T.has = w => w === 1 ? !!dew : w === 2 ? !!frost && !job : true;
  T.prep = w => { size(); if (w === 1) { if (!dew) { makeDew(4); return false; } if (!pot || !pot.done) { T.brew((pot ? pot.at : 0) + .08); return false; } } if (w === 2 && job) { tend(4); return false; } return true; };
  T.reset = () => { size(); if (fresh) remember(); if (!dew) makeDew(); tend(1e9); };
  size(); return T;
};
})();
