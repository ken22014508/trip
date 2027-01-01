// 玻璃本身：磨砂的板子、透明的厚按鈕、一圈環、珠子線、小字，要幾塊、多大都可以。
// 每一格給它一份清單（表），它先畫一張「這一點屬於哪一塊」的圖，再一次把整個畫面算完。所以板子再多，每一點還是只算一次。
// 不管版面、不管手指、不管換頁：那些是用它的人的事（試用版在 trial/main.js，套在網頁元件上在 dress.js）。
(() => {
'use strict';
const SG = window.SG, { clamp, mix, ss } = SG, ROWS = 256, COLS = 5;

/* ---------- 天氣：三種天氣共用的數字 ---------- */
// 太陽平常在哪（清晨是還沒出來的太陽）、快轉到最後在哪、殘月在哪。方向 t，地平線是 0
SG.SUN = [[.20, .80], [-.25, .226], [.10, -.02]]; SG.DUSK = [[-.10, -.055], null, [.15, .42]]; SG.MOON = [.215, .80];
// 三種水的顏色：綠＝從容、黃＝很緊、紅＝趕不上（線性光）
SG.LEVEL = { go: [.03, .80, .40], tight: [1, .70, .06], late: [.98, .16, .10] };
// 剩幾分鐘是什麼顏色：22 分以上全綠，13 到 9 分是黃，4 分以下全紅，中間慢慢過去
SG.inkOf = m => { const a = ss(13, 22, m), b = ss(4, 9, m), { go: g, tight: y, late: r } = SG.LEVEL; return [0, 1, 2].map(i => mix(mix(r[i], y[i], b), g[i], a)); };

/* ---------- 著色程式 ---------- */
// 圓環和按鈕的形狀，跟字一起加進 F
// 圓環是一圈削過邊的厚玻璃，中間挖一條槽裝液體；按鈕是一塊磨了斜邊的厚玻璃。uBq.x＝斜面到多深，uBq.y＝多硬（換頁時是水）
const BOX = `#version 300 es
precision highp float;uniform vec2 uR;uniform vec4 uAt;out vec2 p;
void main(){p=uAt.xy+(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*uAt.zw;gl_Position=vec4(p.x/uR.x*2.-1.,1.-p.y/uR.y*2.,0.,1.);}`;
const SOLID = SG.CUT + `out vec4 o;in vec2 p;uniform vec4 uRing,uBtn;uniform vec2 uBq;
void put(float x,float r,vec2 d,float s){float n=1.-x*x,e=exp(3.*n)-.0006;if(e>0.&&n>-3.4)o+=e*vec4(1.,r,d*mix(x,s,uBq.y));}
void main(){o=vec4(0.);if(uRing.w>0.){vec2 q=p-uRing.xy;float l=max(length(q),.01),u=(l-uRing.z)/uRing.w,rd=uRing.w*(1.-abs(u));put(abs(u),uRing.w,q/l*sign(u),mix(.80,mix(.24,.60,S(2.5,3.2,rd)),S(1.1,1.7,rd)));}
  if(uBtn.z>1.){vec2 b=uBtn.zw,h=p-uBtn.xy,s=sign(h),d=abs(h)-b+b.y,m=max(d,0.);float k=length(m),f=k+min(max(d.x,d.y),0.)-b.y;vec2 g=k>.001?m/k:(d.x>d.y?vec2(1.,0.):vec2(0.,1.));float r=uBq.x,x=f>-r?1.+f/r:0.;put(x,r,g*s,cutN(-f,r));}if(o.x<=0.)discard;}`;
// 小字上面的一條刻痕（去不了的那一行）：兩頭尖的細玻璃棒，加進小字那張圖
const ROD = `out vec4 o;in vec2 p;uniform vec4 uAt;uniform float uRr;void main(){vec2 h=p-uAt.xy;float L=uAt.z-3.,u=clamp(h.x,-L,L),r=uRr*(1.-.55*pow(abs(u)/L,3.)),y=h.y-.9*sin(u*.11);vec2 q=vec2(h.x-u,y)/r;float n=1.-dot(q,q),e=exp(3.*n)-.0006;if(e<=0.||n<-3.4)discard;o=e*vec4(1.,r,q);}`;
// 哪一點屬於哪一塊：照表上的中心和半寬半高畫方塊。uOn＝寫進哪一格，uPad＝往外多幾點（影子要）
const WHO = `flat in float id;flat in vec4 bx;in vec2 h;out vec4 o;uniform vec4 uOn;void main(){if(bx.w>0.){vec2 d=abs(h)-bx.xy+bx.z;if(length(max(d,0.))+min(max(d.x,d.y),0.)-bx.z>1.)discard;}o=uOn*id;}`, WHOV = `#version 300 es
precision highp float;precision highp sampler2D;uniform sampler2D uD;uniform vec2 uR;uniform vec3 uGo;flat out float id;flat out vec4 bx;out vec2 h;
void main(){int i=int(uGo.x)+int(uGo.y)*gl_InstanceID;vec4 a=texelFetch(uD,ivec2(0,i),0);h=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*(a.zw+uGo.z);vec2 p=a.xy+h;id=float(i)/255.;bx=vec4(a.zw,texelFetch(uD,ivec2(1,i),0).x,uGo.z==1.?1.:0.);gl_Position=vec4(p.x/uR.x*2.-1.,1.-p.y/uR.y*2.,0.,1.);}`;
// 蓋在上面的板子（分頁列、底部面板）底下的字拿掉
const WIPE = `out vec4 o;in vec2 p;uniform vec4 uAt;uniform float uRr;void main(){vec2 d=abs(p-uAt.xy)-uAt.zw+uRr;if(length(max(d,0.))+min(max(d.x,d.y),0.)>uRr)discard;o=vec4(0.);}`;
// 小字往外抹開（寬 4 點左右），長寬各四分之一，先橫後直。字後面要壓暗或補亮的時候用
const SOFT = `out vec4 o;in vec2 vUv;uniform sampler2D uS;uniform vec2 uGo;uniform float uTop;
void main(){float s=0.,w=0.;for(int i=-5;i<=5;i++){float d=float(i)*1.9,g=exp(-d*d*.032);vec2 u=vUv+uGo*d/uR;float v=uTop>0.?.25*(min(textureLod(uS,u+vec2(-.45,-.5)/uR,0.).x,2.)+min(textureLod(uS,u+vec2(.45,-.5)/uR,0.).x,2.)+min(textureLod(uS,u+vec2(-.45,.5)/uR,0.).x,2.)+min(textureLod(uS,u+vec2(.45,.5)/uR,0.).x,2.))*.5:textureLod(uS,u,0.).x;s+=v*g;w+=g;}o=vec4(s/w,0.,0.,1.);}`;
// 後面沒有磨砂的字要深還是要淺：一行（或一整個空框）記一格，記得上一格是哪一種，才能慢慢換、不會在界線上跳來跳去
// 天空前面和空框裡：字後面取 24 點，七成以上是亮的（白雲、粉紅的朝霞、海平面的光）才換深字，剩不到四成五才換回淺字。藍天的紅色很少，不算亮
// 透明按鈕上：看平均多亮。記的是 r＝現在多淺（1 是淺字）、g＝要去哪一邊、b＝幾成是亮的、a＝有沒有記過
const SIDEV = `#version 300 es
precision highp float;precision highp int;uniform highp sampler2D uD;uniform float uI0;flat out int id;
void main(){id=int(uI0+.5)+gl_InstanceID;gl_PointSize=1.;gl_Position=texelFetch(uD,ivec2(2,id),0).w>.5?vec4((texelFetch(uD,ivec2(3,id),0).x+.5)/128.-1.,0.,0.,1.):vec4(9.,9.,9.,1.);}`;
const SIDE = `flat in int id;out vec4 o;uniform sampler2D uV,uD,uWas;uniform float uDt;
vec3 V(vec2 q,float l){return textureLod(uV,vec2(q.x,uR.y-q.y)/uR,l).rgb;}
void main(){vec4 a=texelFetch(uD,ivec2(1,id),0),r=texelFetch(uD,ivec2(3,id),0),was=texelFetch(uWas,ivec2(int(r.x+.5),0),0);float f=0.;vec2 T=vec2(.45,.70);
  bool open=texelFetch(uD,ivec2(2,id),0).w>1.5;for(int i=0;i<24;i++){vec3 v=min(V(a.xy+(vec2(float(i%8)+.5,float(i/8)+.5)/vec2(4.,1.5)-1.)*r.yz,4.),vec3(1.));f+=(open?S(.27,.39,v.r):dot(v,vec3(.32,.62,.06)))/24.;}
  if(!open){f=S(.24,.40,f);T=vec2(.25,.75);}
  bool had=was.a>.5;float g=had?was.g>.5?(f>T.y?0.:1.):(f<T.x?1.:0.):f>(T.x+T.y)*.5?0.:1.,x=had?was.r+clamp(g-was.r,-uDt,uDt):g;o=vec4(x,g,f,1.);}`;
const MAIN = SG.LOOK + SG.CUT + `out vec4 o;in vec2 vUv;in vec2 p;
uniform sampler2D uT,uM,uCov,uFd,uD,uId;uniform vec2 uSh;uniform vec4 uRing,uLiq,uInk,uBub[8],uFx;uniform vec3 uTe;uniform vec2 uGr,uTx;uniform float uHd,uBody;
// uLiq＝液體中間偏多少、往兩邊各多少、是不是雨夜、（空）；uFx＝水幕、夜裡字裝著發光的海水、霧、清晨的朝霞；uTe 小字自己多亮；uHd＝字和按鈕多硬
`+SG.PANE+`
float box(vec2 q,vec2 b,float r){vec2 d=abs(q)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
// 看出去：正前方看清楚的那張，旁邊看全景圖
vec3 W(vec2 t,float l){vec2 q=t2p(t);vec2 e=min(q,uR-q);float k=S(0.,26.,min(e.x,e.y));vec3 a=k<1.?E(t,l+.4):vec3(0.);return k>0.?mix(a,V(q,l),k):a;}
// 液體在管子裡：離液面多遠（裡面是正的）。液面永遠是平的，晃的時候才斜
float wet(vec2 q){float a=atan(q.x,q.y)-uLiq.x;a=mod(a+3.14159265,6.2831853)-3.14159265;float s=a>0.?1.:-1.,e=uLiq.x+s*uLiq.y,ar=(uLiq.y-abs(a))*uRing.z;vec2 k=vec2(sin(e),cos(e)),in_=vec2(-k.y,k.x)*s,g=normalize(mix(in_,uGr,.92*S(.10,.55,dot(in_,uGr))));return mix(dot(q-k*uRing.z,g),ar,S(26.,44.,abs(ar)));}
// 表：每一列四格。第 0 格一律是中心和半寬半高，其他看是什麼（格式寫在 row）
vec4 D(int i,int k){return texelFetch(uD,ivec2(k,i),0);}
struct Pl{float pa,pd,hole;vec2 sh;};
// 一塊板子。第 1 格：圓角、斜邊多寬、哪一種、跟著捲動移了多少；第 2 格：多亮、水位或裂到哪、亂數、第幾層；第 3 格：液體的顏色、液面斜多少；第 4 格：撞在哪裡
// 種類：0 磨砂板、1 次要按鈕、2 刻進去的淺槽（按不了）、3 剩一點水（很緊）、4 破掉（趕不上）、5 只剩框（去不了）、6 刻一條線
float jit(float i,float s){return .84*(h1(i*3.7+s)-.5);}
Pl plate(int id,vec2 P,vec2 t,vec2 sd,vec3 clear,vec3 bare,float wetm,inout vec3 c,inout float haze){
  vec4 a=D(id,0),q=D(id,1),m=D(id,2);int kind=int(q.z+.5);vec2 h=P-a.xy;Pl z=Pl(0.,0.,0.,vec2(0.));vec3 lt=uLit+uAmb;
#ifdef KINDS
  if(kind==6){float g=S(a.z,a.z-16.,abs(h.x));c*=1.-.30*g*S(1.1,.2,abs(h.y+.45));c+=lt*.17*g*S(1.1,.2,abs(h.y-.75));return z;}
  // 破掉：從撞到的那一點往外裂成一片一片，每一片歪一點、錯開一點
  float crk=99.,gone=0.,gap=0.,far=0.;vec2 tl=vec2(0.);
  if(kind==4){float sc=clamp(a.w/44.,.46,1.);vec2 v=(h-D(id,4).xy)/sc;float l=length(v),sd_=m.z,N=11.,u=(atan(v.y,v.x)/6.2831853+.5)*N+(n2(v*.05+sd_)+n2(v*.17+sd_)*.35-.675)*7.*S(3.,26.,l)/max(l,8.)*N*.159,k=floor(u),lo=k+jit(mod(k,N),sd_),hi=k+1.+jit(mod(k+1.,N),sd_);
    if(u<lo){hi=lo;k-=1.;lo=k+jit(mod(k,N),sd_);}else if(u>hi){lo=hi;k+=1.;hi=k+1.+jit(mod(k+1.,N),sd_);}float kk=mod(k,N),da=min(u-lo,hi-u)/N*6.2831853*l,lc=l*cos((u-(lo+hi)*.5)/N*6.2831853),r1=7.+15.*h1(kk*5.1+sd_),r2=46.+60.*h1(kk*7.3+sd_),ri=lc<r1?0.:lc<r2?1.:2.;
    crk=min(da,min(abs(lc-r1),abs(lc-r2)+(h1(kk*9.7+sd_)<.4?99.:0.)));far=l;tl=(h22(vec2(kk+sd_,ri*3.+1.))-.5)*2.;gap=m.y*(.22+1.15*exp(-l/26.));gone=ri<.5?min(m.y,1.):0.;if(ri<.5)crk=abs(lc-r1);z.sh=tl*m.y*(.45+1.9*exp(-l/70.));z.sh*=sc;crk*=sc;gap*=sc;h+=z.sh*1.25;}
#endif
  z.pd=-box(h,a.zw,q.x);float pd=z.pd,s9=q.y/9.;z.pa=S(-.6/uK,.6/uK,pd);
  if(z.pa<=0.){if(kind!=2){float dsh=S(12.*s9,-10.*s9,box(h-vec2(-3.,8.)*s9,a.zw,q.x));c*=1.-.16*dsh*(kind==5?.6:1.);}return z;}
  vec2 e=sign(h)*max(abs(h)-a.zw+q.x,0.);float el=length(e);e=el>.01?e/el:vec2(0.);vec2 eu=vec2(e.x,-e.y);
#ifdef KINDS
  if(kind==5){float w=q.y*.5,x=clamp((pd-w)/w,-1.,1.),in_=S(q.y-.5,q.y+.5,pd);z.hole=in_*z.pa;vec3 f=bare*(1.-.20*S(9.,0.,pd-q.y+2.*dot(eu,sd)));vec3 g=glass(t,e*-x*.95,w,1.5,.5,TINT*3.);g+=(uLit*.55+uAmb*.8)*exp(-pow((x+dot(eu,sd)*.45)/.22,2.))*(.35+.65*sat(dot(eu,sd)*.5+.5));c=mix(c,mix(g,f,in_),z.pa);haze=mix(haze,.05,z.pa);return z;}
  if(kind==2){float g=exp(-pow((pd-1.8)/1.1,2.)),s=dot(eu,sd)*sign(pd-1.8);if(haze<.1){vec2 j=h22(floor(P*2.))-.5;c=mix(c,(V(P+j*7.,2.4)*.42+V(P+j.yx*20.,4.)*.58)*vec3(.70,.84,.90)*.82+uAmb*.2,z.pa);haze=.22;}
    c*=1.-z.pa*(.15*S(1.5,3.5,pd)+.46*g*sat(.6-s*.6));c+=lt*.34*g*sat(s)*z.pa;return z;}
#endif
  vec2 Q=P-vec2(0.,q.w);float bv=q.y,x=sat(1.-pd/bv);
  float w1=h2(floor(Q*2.)),w2=h2(floor(Q*2.)+7.);vec2 j=(vec2(w1,w2)-.5);vec2 pt=P+j*7.;vec3 b=V(pt,2.4)*.42+V(pt+j.yx*20.,4.)*.58;float up=S(a.w,-a.w,h.y);
  b=b*vec3(.74,.90,.97)*.86+(uAmb*.26+uLit*.045)*(.6+.8*up);b*=1.+(w1-.5)*.08;b+=uLit*.30*S(.988,1.,h2(floor(Q*1.6)+3.))*(.5+.5*sin(w2*40.+uTime*.8));
  b=mix(b,clear*vec3(.90,.97,.98),S(.25,.75,wetm)*.88);b*=1.+m.x;b+=lt*.06*m.x;
#ifdef KINDS
  // 磨砂自己補亮或壓暗，板子不管蓋在哪，白天的深字、晚上和清晨的淺字都讀得到
  {float day=S(.10,.20,dot(uAmb,vec3(.25,.6,.15))+.25*dot(uLit,vec3(.25,.6,.15))*S(.5,1.,uLit.b/max(uLit.r,.01))),lb=dot(b,vec3(.32,.62,.06));b+=vec3(.93,1.,1.06)*max(.40-lb,0.)*.80*day;if(lb>.10)b*=mix(1.,(.10+.05*(1.-exp((.10-lb)*1.5)))/lb,1.-day);}
  // 中空的板子，底下剩一點水。液面是平的，晃的時候才斜
  if(kind==3){vec4 k=D(id,3);float in_=pd-6.*min(1.,a.w/26.),H=2.*a.w-(pd-in_)*2.,y0=a.w-(pd-in_)-m.y*H+k.w*h.x-3.*exp(-max(in_,0.)/3.2),w=h.y-y0,wa=S(-.5/uK,.5/uK,min(in_,w)),dp=sat(w/max(m.y*H,6.)),rim=3.4*min(1.,a.w/30.);b*=1.-.10*S(-.6,.6,in_)*S(0.,-14.,w);b*=1.-.20*exp(-in_*in_/.7);b+=lt*.10*exp(-pow((in_-1.2)/.6,2.));
    // 水面看得到一條橢圓的邊，正面看進去越深顏色越濃，底下有光擠成的細紋
    if(wa>0.){vec3 T=k.rgb;vec2 wo=vec2(n2(P*.05+vec2(uTime*.22,0.)),n2(P*.05+vec2(7.,uTime*.18)))-.5;vec3 li=V(P+wo*10.*(.4+dp)+vec2(k.w*30.,-5.),.7)*exp(-(1.-T)*(1.1+2.4*dp))*.95+T*(uAmb*.36+uLit*(.07+.16*dp*dp))+T*uInk.w*(.55+.75*dp);
      float ca=pow(1.-abs(n2(P*vec2(.075,.11)+wo*1.6+vec2(uTime*.10,0.))*2.-1.),8.);li+=T*(uLit*.36+uAmb*.16+uInk.w*.8)*ca*S(.15,1.,dp);
      vec3 top=V(vec2(P.x,P.y-40.),3.)*mix(vec3(1.),T,.5)*.75+T*lt*.14+T*uInk.w*.8;li=mix(top,li,S(rim-.4,rim+.4,w));li+=lt*.42*S(.9,.1,abs(w-.6));li*=1.-.34*S(1.1,.1,abs(w-rim-.8));li+=T*lt*.30*S(1.,.1,abs(w-rim-2.1));
      li*=1.-.25*S(3.5,0.,in_);li+=T*(lt*.45+uInk.w)*exp(-pow((in_-2.3)/1.1,2.))*sat(.3-dot(eu,sd));b=mix(b,li,wa);}}
  if(kind==4){float lk=S(gap+.45/uK,gap-.45/uK,crk);vec3 T=D(id,3).rgb,lq=clear*exp(-(1.-T)*2.6)*.8+T*(uAmb*.6+uLit*.22+uInk.w*1.4);b*=1.+m.y*dot(vec2(tl.x,-tl.y),sd)*.26*(.45+exp(-far/90.));
    b+=m.y*(uLit*.5+uAmb*.9)*S(1.3,.2,abs(crk-gap-.7))*(.18+.5*sat(tl.x*sd.x-tl.y*sd.y))*(1.-gone);b*=1.-m.y*.28*S(3.4,.4,crk-gap);vec3 op=mix(bare*.72,lq,S(230.,40.,far)*.92);b=mix(b,op,lk*step(.01,m.y));if(gone>0.){float in_=S(0.,1.2,crk-gap);b=mix(b,bare*(1.-.25*S(5.,0.,crk)),in_*gone);z.hole=in_*gone;}}
#endif
  if(x>0.){vec2 nl=e*x*.93;vec3 g=glass(t,nl,bv,1.50,.2,TINT*.6);if(z.hole>0.)g=mix(g,b,z.hole);b=mix(b,g,S(.0,.10,x));b+=(uAmb*1.2+uLit*.5)*S(.10,.0,abs(x-.06))*.35*(.4+.6*sat(dot(eu,sd)))*(1.-z.hole);}
  c=mix(c,b,z.pa);haze=mix(haze,.22,z.pa);return z;}
// 穿珠子的細線：第 1 格是起點和終點，第 2 格是中間垂多少、第一顆珠子在第幾列、有幾顆
vec3 wire(int id,vec2 P,vec2 t,vec2 sd,vec3 c){vec4 w=D(id,1),e0=D(id,2);vec2 wb=w.zw-w.xy,h=P-w.xy,up=normalize(vec2(wb.y,-wb.x))*.7;float k=clamp(dot(h,wb)/dot(wb,wb),0.,1.);vec2 on=wb*k+vec2(0.,e0.x*sin(k*3.1416));float d=length(h-on);c*=1.-.40*S(2.,.7,d);c+=(uLit*.35+uAmb*.8)*S(1.1,.2,length(h-on-up))*.55;
  for(int i=0;i<int(e0.z);i++){vec4 b=D(int(e0.y)+i,0),q=D(int(e0.y)+i,1);vec2 e=P-b.xy;float l=length(e);if(l>b.z+9.)continue;c*=1.-.28*S(b.z+5.,b.z-1.,length(e-vec2(-1.,3.)))*S(b.z-1.,b.z+.5,l);float ba=S(.6/uK,-.6/uK,l-b.z);
    if(ba>0.){vec3 k=q.rgb;vec2 nl=e/b.z;float x=length(nl),th=sqrt(max(1.-x*x,0.));vec3 g=glass(t,nl*.97,b.z,1.5,1.,TINT);if(q.w>.5){g=g*exp(-(1.-k)*(1.0+1.5*th))+k*(uAmb*.9+uLit*.75+uTe*.8)*(.22+.95*pow(sat(dot(vec2(nl.x,-nl.y),-sd)*.62+.4),2.))*th;}c=mix(c,g,ba);}}return c;}
// 被一塊不透明的玻璃蓋滿的地方，底下的東西看不到，不用算。只有磨砂板、次要按鈕、很緊是整塊蓋滿的；破掉的和只剩框的會看穿
bool full(int id,vec2 P,out Pl z){z=Pl(0.,-99.,0.,vec2(0.));if(id==0)return false;vec4 a=D(id,0),q=D(id,1);int k=int(q.z+.5);z.pd=-box(P-a.xy,a.zw,q.x);z.pa=S(-.6/uK,.6/uK,z.pd);return(k==0||k==1||k==3)&&z.pa>=1.;}
bool thru(int id){if(id==0)return false;int k=int(D(id,1).z+.5);return k==4||k==5;}
float cov(vec2 q){return uFx.x>0.?textureLod(uCov,vec2(q.x,uR.y-q.y)/uR,0.).r*uFx.x:0.;}
// 切磨過的厚玻璃：正面是斜面和平台，背面是平的，光各折一次。每一片斜面都是平的，所以折進來的天空是乾淨的一整塊，兩片交界的稜收著一道亮線
vec3 cut(vec2 t,vec2 p,Lq q,vec3 tint){
  float x=min(length(q.nl),.95);vec2 N=vec2(q.nl.x,-q.nl.y)*(x/max(length(q.nl),1e-3)),L=normalize(uSun-t+1e-4),O=N/max(x,.05);
  float ring=step(abs(length(p-uRing.xy)-uRing.z),uRing.w+.5),b=mix(bevel(q.r),1.4,ring),thick=mix(4.,9.,S(3.,7.,q.r)),lo=.4+3.2*exp(-pow((q.d-b)/.6,2.))+1.6*S(1.3,.6,q.d);
  vec3 c,s=lens(t,N,1.52,0.),deep=s.z>.999?vec3(0.):E(vec2(-O*vec2(1.5,1.1))+vec2(0.,.35),3.5);
  // 紅綠藍折的角度差一點點：偏多少跟折射率減一成正比，算一次就夠
  for(int k=0;k<3;k++){vec2 xy=s.xy+(s.xy-t)*.0385*float(k-1),e=xy-uSun;c[k]=W(xy,lo)[k]*s.z+uLit[k]*(5.*exp(-dot(e,e)*900.)+.22*exp(-length(e)*10.))*s.z+deep[k]*.75*(1.-s.z);}
  // 厚度：背面的邊比正面遠一點，所以往外看會先看到側壁。側壁把光整個反射回來，看到的是旁邊的天
  vec2 f=(p-vec2(195.,uR.y*.70))*.0016*thick;f*=min(1.,q.r*.42/max(length(f),.01));float w=readF(p+f).d,side=S(.45,-.45,w)*S(.2,1.3,q.d)*(1.-ring);
  if(side>0.){vec3 wall=E(vec2(-f.x,f.y)*.35+vec2(0.,.25),3.5)*.50+uAmb*.10;c=mix(c,wall,side*.62);}
  // 厚玻璃自己有一點海水的顏色：白雲前面它比較深，藍天前面它收著光比較亮，所以哪裡都看得出來
  float dp=(thick+min(q.d,b)*.8+6.*side)*(1.-ring*.4);c*=exp(-(tint+vec3(.042,.010,.002)*uBody)*dp);c+=(uLit*vec3(.036,.080,.092)+uAmb*vec3(.06,.13,.14)+uTe*vec3(.10,.17,.22))*(1.-exp(-dp*.12))*uBody*(.75+.5*sat(dot(O,L)))*(1.-.8*S(.05,.25,tint.x-TINT.x));
  vec3 d=normalize(vec3(t,1.)),n=vec3(N,-sqrt(1.-x*x));float F=.04+.96*pow(1.-max(-dot(d,n),0.),5.);c+=room(d,n)*min(F,.4)*(1.-.5*S(.05,.4,tint.x-TINT.x));
  // 最外圈很陡的那一道看出去是暗的；稜是亮的，向著太陽的那幾條最亮
  float up=sat(dot(O,L)*.5+.5);c*=1.-.30*S(1.,.15,q.d);
  c+=(uLit*(.10+.62*pow(up,3.))+uAmb*(.35+.5*up))*(.75*exp(-pow((q.d-1.05)/.34,2.))+.55*exp(-pow((q.d-b)/.36,2.))*step(b,q.r+.2))*(1.-.72*S(.05,.4,tint.x-TINT.x));
  c+=(uLit*.5+uAmb*.2)*S(.45,-.45,abs(w)-.25)*S(1.2,2.,q.d)*(1.-ring)*.35;
  return c;}
vec4 small(vec2 q,out float n){vec4 f=textureLod(uT,vec2(q.x,uR.y-q.y)/uR,0.);n=f.x>.004?log(f.x+.0006)/3.:-9.;return f/max(f.x,.004);}
#ifdef KINDS
// 離小字的筆畫多近（uHa 是小字抹開的圖），9 點以外幾乎是 0
uniform sampler2D uHa,uLt;float light(int i){return max(texelFetch(uLt,ivec2(int(D(i,3).x+.5),0),0).r,uFx.y);}
float halo(vec2 q){return min(1.,1.35-1.35*exp(-6.*max(textureLod(uHa,vec2(q.x,uR.y-q.y)/uR,0.).x-.022,0.)));}
#endif
void main(){vec2 t=p2t(p);Lq q=readF(p);float cv=cov(p),a=S(-.55/uK,.55/uK,q.d),haze=.05,xx=sqrt(sat(1.-q.n));vec2 sd=normalize(uSun-t+1e-4);
  // 水幕底下的東西跟著水面歪掉
  vec2 off=cv>0.?-q.nl*min(q.r,20.)*1.9*cv*a:vec2(0.),P=p+off;
  vec3 clear=V(p,0.),c=clear;
  vec2 cu=vec2(p.x,uR.y-p.y)/uR;
  // 陽光穿過字，落在窗玻璃薄薄的水氣上：圓的筆畫像一條放大鏡，光擠到中間變成一條亮線，兩旁空出來的就是影子
  Lq k2=readF(p-uSh);float kx=sqrt(max(1.-k2.n,0.)),kr=S(1.5,5.,k2.r),shade=S(-1.1,.45,k2.n)*(1.-cv),line=k2.n>0.?exp(-pow(kx/mix(.30,.17,kr),2.))*1.15+.35*exp(-pow((kx-.36)/.10,2.)):0.;
  vec3 lcol=uLit;{vec2 h=p-uSh-uRing.xy;float u=(length(h)-uRing.z)/uRing.w;if(abs(u)<1.){float w=S(-2.,2.,wet(h));lcol=mix(lcol*.35,uInk.rgb*(uLit*1.5+uInk.w),w);}}
  // 這一點是哪一塊板子、哪一塊小東西、哪一行字、哪一條線
  ivec4 id=ivec4(texelFetch(uId,ivec2(clamp(vec2(P.x,uR.y-P.y)/uR*vec2(textureSize(uId,0)),vec2(0.),vec2(textureSize(uId,0))-1.)),0)*255.+.5);
  Pl z,z2;bool ox=full(id.x,P,z),oy=full(id.y,P,z2),one=a>=1.&&cv<=0.&&abs(length(p-uRing.xy)-uRing.z)>uRing.w+1.&&(id.x==0||ox)&&(id.y==0||oy);
  if(!one&&!oy&&!(ox&&!thru(id.y)))c=window(p,t,clear,haze);
  vec3 bare=c;float wetm=id.x+id.y>0?textureLod(uM,cu,0.).r*(1.-cv):0.;
  if(id.x>0&&!(ox&&(oy||one)))z=plate(id.x,P,t,sd,clear,bare,wetm,c,haze);if(id.y>0&&!one){z2=plate(id.y,P,t,sd,clear,bare,wetm,c,haze);if(z2.hole>0.)z.hole=max(z.hole,z2.hole);if(z2.pa>0.)z.sh=z2.sh;}
  float pa=z.pa,pd=z.pd,over=id.x>0?D(id.x,2).w:0.;
  // 破掉的板子上，字也跟著一片一片錯開
  if(z.sh.x!=0.){q=readF(p+z.sh);a=S(-.55/uK,.55/uK,q.d);xx=sqrt(sat(1.-q.n));}
  c*=1.-.30*shade*(1.-.75*uFx.y);c+=lcol*(.05+haze*1.3)*line*(1.-cv);
  if(id.w>0)c=wire(id.w,P,t,sd,c);
  // 會流的玻璃和水
  vec3 lt=uLit+uAmb;float glow=uFx.y;
  if(a>0.){float wat=S(.05,.5,cv),dim=1.-S(.10,.24,dot(uAmb,vec3(.25,.6,.15)));vec3 g;
    if(wat<1.){vec3 ti=TINT+vec3(.30,.105,.040)*pa*S(9.,4.,q.r)*(1.-uFx.y)*(1.-.8*uFx.w)*(1.-dim);g=uHd<1.?glass(t,q.nl,q.r,1.47,.3,ti):vec3(0.);if(uHd>0.)g=mix(g,cut(t,p,q,TINT+(ti-TINT)*2.1),uHd);
      float ink=1.-sat(textureLod(uFd,vec2(p.x,uR.y-p.y)/uR,0.).x/max(textureLod(uF,vec2(p.x,uR.y-p.y)/uR,0.).x,1e-3)*1.1),btn=S(13.,14.5,q.r);
      // 夜裡：字裡裝的是會發光的海水。亮的是一縷一縷被攪動的地方，其他是深的
      if(glow*ink>0.&&(q.r>1.)){float th=1.-xx*xx,sc=mix(.5,1.,S(3.,9.,q.r)),f1=n2(p*vec2(.045,.030)+vec2(uTime*.10,-uTime*.26)),f2=n2(p*vec2(.056,.040)+f1*1.9+vec2(-uTime*.16,-uTime*.21)),v=pow(1.-abs(f2*2.-1.),2.1)*S(.38,.86,f1+.20);
        vec3 e=vec3(.004,.060,.300)*(.35+.9*th)*(.7+.8*f1)+vec3(.015,.34,.95)*v*th*1.25+vec3(.35,.95,1.)*v*v*th*th*.85+vec3(.02,.26,.62)*S(.55,.95,xx)*(1.-S(.95,1.,xx))*.75;vec2 s=p*.50+vec2(sin(uTime*.35+p.y*.05),-uTime*.9),si=floor(s);float sp=S(.945,1.,h2(si))*S(.34,.04,length(s-si-.3-.4*h22(si+3.)))*(.5+.5*sin(uTime*(1.+2.*h2(si+7.))+h2(si)*70.));e+=vec3(.5,1.,1.)*sp*th*1.1;g=mix(g,g*vec3(.55,.75,.95)+e*mix(1.25,1.,sc),glow*ink*mix(1.,.40,btn));}
      // 白天的地名：細的筆畫像一根玻璃棒，把整片天光收成中間偏背光那側的一道亮線
      {float k=S(9.,4.5,q.r)*(1.-glow)*(1.-uFx.w)*ink*max(S(uRing.y-uRing.z-10.,uRing.y-uRing.z-26.,p.y),pa*dim);if(k>0.){vec2 N=vec2(q.nl.x,-q.nl.y);float u=length(N+sd*.22);g+=k*(uLit*.19+uAmb*.36+dim*(uAmb*1.1+vec3(.10,.085,.10)))*(exp(-u*u*7.)*.85+.5*exp(-pow((xx-.80)/.10,2.))*sat(dot(N,sd)*.8+.3));}}
      // 清晨：玻璃裡收著一圈朝霞的金邊，裡面透著一點天光
      if(uFx.w>0.){vec2 N=vec2(q.nl.x,-q.nl.y)/max(xx,.02);float up=sat(dot(N,sd)*.5+.5),th=1.-xx*xx;g+=uFx.w*ink*(vec3(1.25,.62,.26)*(1.15*pow(up,2.2)*exp(-pow((xx-.80)/.13,2.))+.55*pow(1.-up,3.)*exp(-pow((xx-.70)/.16,2.)))+vec3(.40,.26,.36)*(.07+.13*th)*mix(2.1,1.,S(3.,9.,q.r)))*(1.-.5*btn);}}
    if(wat>0.){float l=length(q.nl);vec2 o2=vec2(-q.nl.x,q.nl.y);vec3 b=lens(t,vec2(q.nl.x,-q.nl.y),1.34,0.);vec3 v=W(b.xy,mix(.6,2.2,S(.1,.7,l)))*b.z;v+=(1.-b.z)*E(o2*1.6+vec2(0.,.3),4.)*.6;vec3 d=normalize(vec3(t,1.)),n=vec3(q.nl.x,-q.nl.y,-sqrt(max(1.-l*l,.02)));v+=room(d,n)*.035+uLit*.10*pow(sat(dot(o2,-sd)),2.)*S(.2,.8,l);v*=1.-.22*S(.75,1.,l);
      // 雨夜的水：裡面有會發光的海水，攪得越厲害越亮；朝向燈火的那一側接到暖光
      if(uLiq.z>0.){float f1=n2(p*vec2(.030,.018)+vec2(uTime*.12,-uTime*.55)),f2=n2(p*vec2(.052,.030)+f1*2.2+vec2(0.,-uTime*.8)),st=pow(1.-abs(f2*2.-1.),2.4)*S(.35,.8,f1+.15),th=1.-l*l;v+=uLiq.z*(vec3(.004,.050,.17)*(.25+.75*th)+vec3(.012,.30,.80)*st*(.25+.75*th)*.62+vec3(.25,.80,1.)*st*st*th*.28+room(d,n)*.10+vec3(1.,.52,.18)*.16*pow(sat(dot(o2,normalize(vec2(.8,-.6)))),3.)*S(.3,.8,l));}g=wat<1.?mix(g,v,wat):v;
      // 板子和圓環在水底下，看得到但是歪掉
      if(pa>0.)g=mix(g,c*.97,pa*(1.-pow(min(l,1.),3.))*wat*.85);}
    c=mix(c,g,a);}
  // 圓環裡面：上半是空的管子，下半是液體
  {vec2 h=P-uRing.xy;float l=length(h),u=(l-uRing.z)/uRing.w,au=abs(u),IN=.72;if(au<IN+.06&&over<.5){vec2 er=h/max(l,.01);float in_=S(IN+.6/(uK*uRing.w),IN-.6/(uK*uRing.w),au),k=au/IN,w=wet(h)+(1.-k*k)*-.9+k*k*2.2,wa=S(-.7/uK,.7/uK,w);vec2 nl=er*u/IN;
    vec3 air=V(p+er*u*6.*vec2(1.,1.),0.);if(haze>.06)air=mix(air,window(p,t,air,haze),.8);air=air*(.95-.16*pow(k,3.))+lt*.006+room(normalize(vec3(t,1.)),vec3(er.x*k*.9,-er.y*k*.9,-sqrt(1.-.81*k*k)))*.05;
    vec3 col=air;if(w>-3.&&uLiq.y>.012){vec3 T=uInk.rgb;float th=sqrt(max(1.-k*k*.92,0.));vec3 g=glass(t,er*sign(u)*min(k*.9,.95),uRing.w,1.40,.6,vec3(0.));vec3 ab=exp(-(1.-T)*(1.0+3.0*th));float back=dot(vec2(er.x,-er.y)*sign(u)*k,-sd);
      vec3 li=g*ab*1.05+T*(uAmb*.55+uLit*(.14+.60*pow(sat(back*.6+.42),2.)))*(.35+.65*th)+T*uInk.w*(.4+.6*th);
      for(int i=0;i<8;i++){vec4 b=uBub[i];if(b.z<.3)continue;vec2 e=P-b.xy;float d=length(e)/b.z;if(d<1.){vec2 bn=vec2(e.x,-e.y)/b.z;float ed=pow(d,4.);vec3 bc=mix(li*1.25+lt*.05,li*.25,ed)+lt*(.9*exp(-dot(bn+sd*.45,bn+sd*.45)*16.)+.30*exp(-dot(bn-sd*.6,bn-sd*.6)*20.));li=mix(li,bc,S(1.,.86,d));}}
      li*=1.-.45*S(1.6,.0,abs(w-1.2))*step(0.,w);li+=lt*.35*S(1.1,.0,abs(w-2.6))*(1.-k*.5);col=mix(air,li,wa);}
    col*=1.-.42*S(.80,1.,k)*(1.-cv);c=mix(c,col,in_*(1.-cv*mix(.55*(1.-S(-1.5,1.5,w)),1.,S(.35,1.,k)))*(1.-cv*pow(xx,3.)*a));}}
  // 小字：細細的玻璃槽。小透鏡看到的是反過來的景，所以亮的地方它是深的、暗的地方它是亮的
  // 沒有字的地方不用讀
#ifdef KINDS
  // 沒有磨砂墊著的字（天空上、透明按鈕上、空框裡）：背景太亮就順著筆畫柔柔地壓暗，太暗就補亮，看不出邊界
  if(id.z>0){vec4 q1=D(id.z,2);if(q1.w>.5){const vec3 KL=vec3(.32,.62,.06);float k=halo(P+z.sh)*mix(.86,.96,a),li=light(id.z),here=dot(V(p,3.6),KL),hc=dot(c,KL);
    // 照字背後真正的亮度算（霧光、水紋、岩石的花紋都算進去），壓到一樣暗或補到一樣亮，字才不會被花紋吃掉
    // 太陽正中央亮了十幾倍，先收到一般白雲那麼亮，不然壓不下來
    {float m=mix(1.,min(1.,.9/max(hc,.01)),S(.0,.30,k)*li);c*=m;hc*=m;}c*=mix(1.,min(1.,.13/max(max(min(here,.9),hc),.01)),k*li);
    // 深字後面太暗的地方補亮：清晨補白的，白天照原本的顏色變亮（藍的還是藍的），才不會像一圈白光
    float dl=max(mix(.34,.46,uFx.w)-min(here,hc),0.)*k*(1.-li);c+=mix(min(V(p,3.6)/max(here,.03),vec3(4.))*.72,vec3(.93,1.,1.06),uFx.w)*dl*mix(.62,1.,uFx.w);}}
#endif
  if(uHd<1.||id.z>0){float n;vec4 f=small(P+z.sh,n);if(n>-3.3){float r=max(f.y,.3),d=r*(1.-sqrt(max(1.-n,0.))),sa=S(-.5/uK,.5/uK,d),x=min(length(f.zw),.98);
    // 這一行字自己的顏色（沒有就是深藍或白）、從哪裡看背後亮不亮
    vec4 t0=id.z>0?D(id.z,1):vec4(uTx,44.,0.),t1=id.z>0?D(id.z,2):vec4(0.);bool big=t0.w>.5;vec3 ic=t1.rgb;vec2 wc=t0.xy,ws=vec2(t0.z,0.);
    
#ifdef KINDS
    float inp=id.z>0?1.-min(t1.w,1.):0.;const vec3 KL=vec3(.32,.62,.06);
#else
    float inp=id.x>0?S(-20.,-10.,pd):0.;const vec3 KL=vec3(.25,.6,.15);
#endif
#ifdef KINDS
    float sky=inp<1.&&id.z>0?light(id.z):1.;
#else
    float sky=1.-S(.36,.42,(dot(V(wc-ws,5.),KL)+dot(V(wc,5.),KL)+dot(V(wc+ws,5.),KL))/3.);
#endif
    float here=dot(V(vec2(p.x,wc.y),4.6),KL),lite=mix(sky,1.-S(.10,.20,dot(uAmb,vec3(.25,.6,.15))+.25*dot(uLit,vec3(.25,.6,.15))*S(.5,1.,uLit.b/max(uLit.r,.01))),inp);lite=max(lite,uFx.y);sa*=big?1.:1.-mix(.36,.54,lite)*t1.r;
    
#ifdef KINDS
    const float DE=.55;
#else
    const float DE=1.;
#endif
    vec3 deep=big?pow(ic,vec3(1.7))*vec3(.42,.36,.40)*DE:vec3(.012,.055,.24),pale=big?mix(ic,vec3(1.),.30)*1.05:vec3(.90,.96,1.);vec3 Lw=min(lt*.80+uTe,vec3(1.35));
#ifdef KINDS
    if(!big)Lw=mix(Lw,max(Lw,vec3(1.05,1.05,1.08)),min(t1.w,1.));
#endif
    vec2 nl=f.zw;float th=sqrt(max(1.-x*x,0.)),ld=dot(normalize(vec2(nl.x,-nl.y)+1e-4),sd);vec3 g=glass(t,nl,r,1.45,.3,vec3(0.));
    vec3 gd=g*mix(vec3(1.),deep,.60+.40*th)*.9+deep*lt*.06+lt*(.50*pow(sat(ld),3.)*S(.5,.85,x)+.16*pow(sat(-ld),4.)*S(.6,.9,x));
    vec3 gl=pale*Lw*(.80+.26*th)+g*.10-pale*Lw*.30*pow(sat(-ld),2.)*S(.45,.95,x);
    float hd=max(-d,0.),sh=(.6*exp(-hd*hd/3.)+.4*exp(-hd*hd/16.))*(1.-sa);c*=1.-sh*(1.-cv)*mix(.10,mix(.42,.74,S(.45,.95,here)),lite);if(big)c+=(lt*.34+c*.35)*sh*(1.-cv)*(1.-lite)*S(.95,.45,here);c=mix(c,mix(gd,gl,lite),sa*(1.-cv*.9));}}
  o=vec4(tone(c)+(h2(gl_FragCoord.xy+fract(uTime)*61.)-.5)/220.,1.);}`;
/* ---------- 對外 ---------- */
// kinds：要不要三種警告、次要和按不了的按鈕。不要的話少編一段，每格快一點
// 開場用的精簡版：只留現在這種天氣和眼前這幾種板子，用不到的（換頁的水、別的天氣）直接寫成 0，畫出來一樣，編譯不到一半時間
const lean = (w, ks) => { let s = MAIN.replace(/uFx\.x/g, '0.').replace('uniform float uHd,uBody;', 'uniform float uBody;const float uHd=1.;'); if (w !== 1) s = s.replace(/uFx\.y|uLiq\.z|uPn\.x/g, '0.'); if (w !== 2) s = s.replace(/uFx\.w|uPn\.y/g, '0.'); for (const n of [1, 2, 3, 4, 5, 6]) if (!ks.includes(n)) s = s.replaceAll(`if(kind==${n})`, 'if(false)'); return s; };
SG.makeGlass = (G, { kinds = true } = {}) => {
  const gl = G.gl, pSolid = G.program('圓環', SOLID, BOX), pRod = G.program('刻痕', ROD, BOX), pWho = G.program('哪一塊', WHO, WHOV), pWipe = G.program('蓋住', WIPE, BOX), pMain = G.program('畫面', (kinds ? '#define KINDS\n' : '') + MAIN), ink = SG.makeInkDraw(G), PAD = 21, pSoft = kinds && G.program('字的暗影', SOFT), pSide = kinds && G.program('深字淺字', SIDE, SIDEV), Lt = kinds && G.pair(ROWS, 1, { near: true }), owner = [], used = new Float64Array(ROWS).fill(-9); let tick = 0, clock = 0;
  // 一行字記在哪一格：同一個東西一直用同一格，兩次沒出現就讓出來
  const slotOf = who => { let j = owner.indexOf(who); if (j < 0 || used[j] < tick - 1) { j = used.findIndex(t => t < tick - 1); if (j < 0) return 0; owner[j] = who; } used[j] = tick; return j; }
  const tab = new Float32Array(ROWS * COLS * 4), tabT = G.tex({ w: COLS, h: ROWS, ifmt: gl.RGBA32F, type: gl.FLOAT, near: true, data: tab }), quads = (n = 1) => gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n), add = f => { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); f(); gl.disable(gl.BLEND); };
  let key = null, seen = 0, groups = [], X; const last = new Float32Array(tab.length);
  const NORING = [195, 9999, 1, .001];
  // 按鈕：{ x, y, w, h, s 壓下去多少 0~1 }（中心、半寬、半高）。k 是現在多大（換頁時長出來），hd 是多硬
  const slab = (o, B, hd, ring) => { const { x, y, w, h } = B, r = Math.min(15, h); G.set(pSolid, { uAt: [x, y, w + r * 1.2 + 2, h + r * 1.2 + 2], uRing: ring || [0, 0, 0, 0], uBtn: [x, y, w, h], uBq: [r, hd] }); quads(); };
  const sizeOf = (b, k) => { const z = 1 - (b.s || 0) * .035, h = b.h * z * k; return { x: b.x, y: b.y + (b.s || 0) * 2.2, w: mix(h, b.w * z, k), h }; };
  const row = (i, ...v) => { let o = i * COLS * 4; tab.fill(0, o, o + COLS * 4); for (const q of v) { if (q) tab.set(q, o); o += 4; } };
  // 只抹後面沒有磨砂的那幾行字，其他地方用不到
  const soften = R => { if (!R.length) return; const o = X.Ha, W = o.w.w, H = o.w.h, go = u => { G.use(pSoft, o.w, u); gl.enable(gl.SCISSOR_TEST); for (const r of R) { const x0 = Math.max(0, Math.floor((r.x - r.w - 11) / G.W * W)), x1 = Math.min(W, Math.ceil((r.x + r.w + 11) / G.W * W)), y0 = Math.max(0, Math.floor((1 - (r.y + r.h + 11) / G.H) * H)), y1 = Math.min(H, Math.ceil((1 - (r.y - r.h - 11) / G.H) * H)); if (x1 > x0 && y1 > y0) { gl.scissor(x0, y0, x1 - x0, y1 - y0); G.tri(); } } gl.disable(gl.SCISSOR_TEST); o.swap(); }; go({ uS: { tex: X.T.t }, uGo: [1, 0], uTop: 1 }); go({ uS: { tex: o.r.t }, uGo: [0, 1], uTop: 0 }); };
  const cover = (o, L) => { for (const b of L.wipe || []) { G.use(pWipe, o, { uAt: [b.x, b.y, b.w, b.h], uRr: Math.min(b.r ?? 34, b.w, b.h) }); quads(); } };
  // 剪刀：只動 o 的這一塊。[左, 上, 右, 下]（點）
  const snip = (o, [a, b, c, d]) => { const x0 = Math.max(0, Math.floor(a / G.W * o.w)), x1 = Math.min(o.w, Math.ceil(c / G.W * o.w)), y0 = Math.max(0, Math.floor((1 - d / G.H) * o.h)), y1 = Math.min(o.h, Math.ceil((1 - b / G.H) * o.h)); gl.scissor(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)); };
  let pOpen = null, openKey = ''; pSolid.rank = 0; pMain.rank = 2;
  X = {
    // 開場用哪一支：天氣或板子的種類變了就換一支
    open(w, ks) { const k = w + ':' + ks.join(''); if (k !== openKey) { openKey = k; pOpen = G.program('開場', '#define KINDS\n' + lean(w, ks)); pOpen.rank = 1; } }, get pOpen() { return pOpen; }, get full() { return pMain.ok; },
    // 畫布大小變了就叫一次
    size() { for (const o of [X.F, X.T, X.FD, X.id, X.out]) G.free(o); X.out = null; X.kept = false; if (kinds) { G.free(X.Ha?.r); G.free(X.Ha?.w); X.Ha = G.pair(G.canvas.width >> 2, G.canvas.height >> 2); } const w = G.canvas.width, h = G.canvas.height; X.F = G.target(w, h); X.T = G.target(w, h); X.FD = G.target(w >> 1, h >> 1); X.id = G.target(w, h, { ifmt: gl.RGBA8, near: true }); key = null; seen = 0; },
    // 字以外的玻璃加進圖裡：圓環、按鈕
    solids(o, { ring, slabs = [] }, k = 1, hd = 1) { G.use(pSolid, o); add(() => { if (ring) { const R = ring[2] + ring[3] * 2.2 + 2; G.set(pSolid, { uAt: [ring[0], ring[1], R, R], uRing: ring, uBtn: [0, 0, 0, 0], uBq: [0, hd] }); quads(); } if (k > .05) for (const b of slabs) if (!b.hide) slab(o, sizeOf(b, k), hd); }); },
    ink,
    // 這一格有哪些東西。layers：由下往上一層一層，每層 { plates, tops, texts, wires }。上面那層的板子會把底下的東西整塊蓋掉
    // 板子和 tops（疊在板子上的）：{ x, y, w, h, r 圓角, bevel 斜邊, kind, lift, level, seed, rgb, slope, hit:[x,y], dy }
    // 字的範圍：{ x, y, w, h, at:[x,y] 從哪裡看背後亮不亮, wide 往兩旁看多遠, rgb 自己的顏色, dim 按不了的字淡一點, bare 後面沒有磨砂：1 透明按鈕上、2 直接在天空或空框裡，who 誰的字（同一個 who 一起換深淺）, area:[半寬, 半高] 以 at 為中心看多大一塊}；線：{ a:[x,y], b:[x,y], sag, beads:[{ x, y, r, rgb }] }
    table(layers) {
      let n = 1; tick++; groups = layers.map((L, l) => { const g = {}, put = (name, list, f) => { g[name] = [n, 0]; for (const o of list || []) { if (n >= ROWS - 8) break; f(o, n); n++; } g[name][1] = n - g[name][0]; };
        const plate = (o, i) => row(i, [o.x, o.y, o.w, o.h], [Math.min(o.r ?? 34, o.w, o.h), o.bevel ?? 9, o.kind || 0, o.dy || 0], [o.lift || 0, o.level || 0, o.seed || 0, l], [...(o.rgb || [0, 0, 0]), o.slope || 0], [...(o.hit || [0, 0]), 0, 0]); put('plates', L.plates, plate); put('tops', L.tops, plate);
        put('texts', L.texts, (o, i) => row(i, [o.x, o.y, o.w, o.h], [...(o.at || [o.x, o.y]), o.wide ?? Math.min(44, o.w * .7), o.rgb ? 1 : 0], [...(o.rgb || [o.dim ? 1 : 0, 0, 0]), +o.bare || 0], [o.bare && kinds ? slotOf(o.who ?? l + ':' + (i - g.texts[0])) : 0, ...(o.area || [o.w, o.h])]));
        const W = L.wires || [], at = []; for (const w of W) { at.push(n); for (const b of w.beads) { if (n >= ROWS - 2) break; row(n, [b.x, b.y, b.r, 0], b.rgb ? [...b.rgb, 1] : [1, 1, 1, 0]); n++; } } put('wires', W, (w, i) => { const k = W.indexOf(w), s = w.sag || 0; const q = [w.a, w.b, ...w.beads.map(b => [b.x, b.y])], m = j => { const v = q.map(e => e[j]), a = Math.min(...v), b = Math.max(...v); return [(a + b) / 2, (b - a) / 2]; }, [qx, qw] = m(0), [qy, qh] = m(1); row(i, [qx, qy, qw, qh + Math.abs(s)], [...w.a, ...w.b], [s, at[k], w.beads.length, 0]); }); return g; });
      const m = n * COLS * 4; let same = seen === m; for (let i = 0; same && i < m; i++) same = tab[i] === last[i]; if (same) return; seen = m; last.set(tab); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tabT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, COLS, n, gl.RGBA, gl.FLOAT, tab.subarray(0, m));
      gl.bindFramebuffer(gl.FRAMEBUFFER, X.id.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); G.use(pWho, X.id, { uD: { tex: tabT } });
      const go = ([i, k], on, pad, back) => { if (!k) return; const m = on.map(v => v !== 0); gl.colorMask(...m); G.set(pWho, { uOn: on.map(v => v > 0 ? 1 : 0), uGo: [back ? i + k - 1 : i, back ? -1 : 1, pad] }); quads(k); };
      // 影子的範圍先畫，由下往上蓋，中間的空隙才會落在上面那塊的影子裡；再畫板子本身，順便把底下的蓋掉
      for (const g of [...groups].reverse()) go(g.plates, [1, 0, 0, 0], PAD, true); for (const g of groups) { go(g.plates, [1, -1, -1, -1], 1); go(g.tops, [0, 1, 0, 0], 15, true); go(g.tops, [0, 1, 0, 0], 1); go(g.texts, [0, 0, 1, 0], 0); go(g.wires, [0, 0, 0, 1], PAD); } gl.colorMask(true, true, true, true);
    },
    // 檢查用：現在記著哪幾行字、多淺（1 淺字、0 深字）、幾成是亮的
    sides() { const d = new Float32Array(ROWS * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, Lt.r.f); gl.readPixels(0, 0, ROWS, 1, gl.RGBA, gl.FLOAT, d); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return owner.map((w, j) => d[j * 4 + 3] > .5 ? [(w.textContent?.trim().slice(0, 6) || w) + '#' + j, +d[j * 4].toFixed(2), +d[j * 4 + 2].toFixed(2)] : null).filter(Boolean); },
    // 字、圓環、按鈕畫好（F 是大的，T 是小字）。key 跟上一格一樣就不重畫；有水珠的時候 F 每格都要重畫，水珠才黏得在一起
    // layers：由下往上，每層 { big, small 大字小字（Word）, slabs 按鈕, rods 刻痕 [{ x, y, w }], type(圖) 另外畫的小字, wipe 這層的板子，會把底下的字蓋掉 }
    // 只重畫 box 裡面的大字和水珠（沒人碰的時候，水珠自己在跑）。layers 跟上一格一樣
    touch(box, { layers, ring, drops, fd }) { gl.enable(gl.SCISSOR_TEST); snip(X.F, box); layers.forEach((L, i) => { if (i) cover(X.F, L); if (!i || L.big?.length) ink(X.F, L.big || [], 1, false, i > 0); if (!i || L.slabs?.length) X.solids(X.F, { ring: i ? null : ring, slabs: L.slabs }, 1, 1); }); drops.drawDrops(X.F); if (fd) { snip(X.FD, box); X.apart(drops); } gl.disable(gl.SCISSOR_TEST); },
    draw({ key: k = null, layers, hard = 1, grow = 1, ring, drops }) {
      const same = k != null && k === key, wet = !!drops && drops.drops.length > 0; if (same && !wet && !X.had) return false; key = k;
      layers.forEach((L, i) => { if (i) cover(X.F, L); if (!i || L.big?.length) ink(X.F, L.big || [], hard, false, i > 0); if (!i || L.slabs?.length) X.solids(X.F, { ring: i ? null : ring, slabs: L.slabs }, grow, hard); }); if (drops) drops.drawDrops(X.F); X.had = wet;
      if (!same) layers.forEach((L, i) => { if (i) cover(X.T, L); if (!i || L.small?.length) ink(X.T, L.small || [], 0, false, i > 0); if (L.type) L.type(X.T); if (L.rods?.length) add(() => { for (const r of L.rods) { G.use(pRod, X.T, { uAt: [r.x, r.y, r.w, 6], uRr: r.r || 1.1 }); quads(); } }); });
      if (!same && kinds) soften(layers.flatMap(L => (L.texts || []).filter(o => o.bare))); return true;
    },
    // 水珠另外一張：夜裡字會發光，水珠不會，要分得出來
    apart(drops) { if (!drops && !X.fdOn) return; gl.bindFramebuffer(gl.FRAMEBUFFER, X.FD.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); X.fdOn = !!drops; if (drops) drops.drawDrops(X.FD); },
    // 最後的畫面。s：light { at, c, amb }、sky { V, E }、pane、cover 水幕、water 水幕多滿、night、dawn、fog、dusk 白天沒光了、hard、body
    // ring、liquid [中間偏多少, 往兩邊各多少, 是不是雨夜, 0]、lean 液面的方向、ink [r, g, b]、bubbles、anchor 沒寫範圍的小字從哪裡看
    // part：沒人碰的時候用。畫面留一份在 out，只重算 part 那幾塊（1 是整張），再整張搬到螢幕上。不給就直接畫在螢幕上
    paint(s, part) {
      const L = s.light, nt = s.night || 0, dw = s.dawn || 0, dk = s.dusk || 0, bub = new Float32Array(32); (s.bubbles || []).forEach((b, i) => bub.set(b, i * 4));
      if (kinds && !s.quick) { const dt = clamp((G.time - clock + 3600) % 3600, 0, .1); clock = G.time; gl.bindFramebuffer(gl.FRAMEBUFFER, Lt.w.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); G.use(pSide, Lt.w, { uV: { tex: s.sky.V.t }, uD: { tex: tabT }, uWas: { tex: Lt.r.t }, uDt: dt / .35 }); for (const g of groups) if (g.texts[1]) { G.set(pSide, { uI0: g.texts[0] }); gl.drawArraysInstanced(gl.POINTS, 0, 1, g.texts[1]); } Lt.swap(); }
      if (part && !X.out) X.out = G.target(G.canvas.width, G.canvas.height, { ifmt: gl.RGBA8, near: true }); if (part && !X.kept) part = 1; X.kept = !!part;
      G.use(pMain.ok || !pOpen ? pMain : pOpen, part ? X.out : null, { uF: { tex: X.F.t }, uV: { tex: s.sky.V.t }, uE: { tex: s.sky.E.t }, uT: { tex: X.T.t }, uHa: kinds ? { tex: X.Ha.r.t } : null, uLt: kinds ? { tex: Lt.r.t } : null, uD: { tex: tabT }, uId: { tex: X.id.t }, uSh: [clamp(-L.at[0], -.4, .4) * 8, 3 + 2.6 * clamp(L.at[1])], uM: { tex: s.pane.M.t }, uFd: { tex: X.FD.t }, uCov: { tex: (s.cover || G.blank).t }, uSun: L.at, uLit: L.c, uAmb: L.amb, uRing: s.ring || NORING, uLiq: s.liquid || [0, .001, 0, 0], uGr: s.lean || [0, 1], uHd: s.hard ?? 1, uBody: s.body ?? 1 - nt, uInk: [...(s.ink || SG.LEVEL.go), .02 + .16 * nt + .10 * dw], 'uBub[0]': { v4: bub }, uFx: [s.water || 0, nt, s.fog || 0, dw], uTx: s.anchor || [195, 100],
        uTe: [.34 * nt + .34 * dw + .62 * dk, .50 * nt + .26 * dw + .62 * dk, .62 * nt + .24 * dw + .66 * dk], ...s.pane.uniforms() });
      if (!part || part === 1) G.tri(); else { gl.enable(gl.SCISSOR_TEST); for (const q of part) { snip(X.out, q); G.tri(); } gl.disable(gl.SCISSOR_TEST); }
      if (part) { const { w, h } = X.out; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, X.out.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    } };
  return X;
};
})();
