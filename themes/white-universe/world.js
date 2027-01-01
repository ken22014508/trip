// 一整張畫面：紙、墨環、字、流過去的墨、黑洞、金線，一次算完。
// 先決定每個點看到什麼（光從黑洞旁邊繞過去、紙被拉走），再把所有的墨疊成同一個濃度，最後一起照光。
import { Prog, LACQ, fbo } from './kit.js';
import { TILE, LAY, SLOPE } from './paper.js';
import { BC, BM } from './hole.js';
import { law } from './pull.js';
import { SW } from './cloth.js';
import { BACK } from './trip.js';
// 光繞過洞（slabs.js 也用）。uC、uTl 是洞：x、y、M、從多斜看｜歪幾度的 cos sin、墨環到幾個 M、轉到哪裡了
export const BENT = `uniform sampler2D uGeo;uniform vec4 uC,uTl;
const float BC=${BC.toFixed(6)},BM=${BM}.;
float far_(float b,float f){float c=1.-cos(f);return sin(f)/b+c*c/(b*b);}
float uof(float b,float f){if(b>31.)return far_(b,f);float s=(b-BC)/(b<BC?BC:BM-BC);s=sign(s)*pow(min(abs(s),1.),.3333333);return mix(textureLod(uGeo,vec2((s*.5+.5)*255.+.5,f/9.424778*255.+.5)/256.,0.).r,far_(b,f),S(22.,30.,b));}
float wr(float a){return a-TAU*floor(a/TAU+.5);}
`;
const SKY = `
uniform sampler2D uBri,uDsk;uniform float uGal;uniform vec3 uFl;      // 是不是銀河
float clot(float a,float r){return textureLod(uDsk,vec2(a,log(max(r,2.21)/2.2)/3.3),0.).r;}
// 墨環每一點都沿著同一種線掉進去：遠的地方幾乎直直往裡，近了才繞。uFl：線有多繞、掉得多快（見 pull.js）
// 一條線上的東西，花紋的橫座標用「還有幾秒掉到洞」來算，時間一走，整條花紋就順著線往裡流，越近越快、扯得越長，也不會被扯爛
float lane(float r){return -uFl.x/(TAU*max(r,2.));}
vec4 hairs(float a,float r,float Y,float lod){
  return textureLod(uBri,vec2(fract(uTl.w*uFl.z)+pow(r,1.5)/(1.5*uFl.y)*uFl.z+a/TAU,Y),lod);}
// g 是（角度, 幾個 M），x 是從裡到外 0 到 1，n1 是跟著轉的大起伏，lod 是花紋在這裡有多擠
// 回傳：濃的墨、淡的墨、毛的花紋（反光用）
vec3 ring(vec2 g,float x,float n1,float lod,float tooth,float soft){
  float in_=S(-.03,.06,x),fo=S(.06,.6,x),ln_=lane(g.y);
  if(uGal<.5){
    vec4 h=hairs(g.x,g.y,(ln_+g.x/TAU)*3.+uTl.w*.21,lod);
    float ph=g.x+TAU*ln_+uTl.w*.16,m=pow(.5+.5*cos(ph),1.6)+.55*pow(.5+.5*cos(2.*ph+2.1),2.2),cl=clot(g.x/TAU+ln_,g.y)*S(1.42,1.08,x);
    float l=1.62-1.70*pow(sat(x),.60)+(m-.5)*.62*fo+n1*.85*fo-1.05*S(.96,1.45,x)+cl*.85-.14;
    float load=l*.66+.04+(h.g-.5)*.62*S(2.2,.8,l)+(h.r-.5)*.62+(h.b-.5)*.34*fo;
    float D=lay(load,.92+.25*sat(l),0.,mix(.5,tooth,S(5.,1.5,lod)*mix(1.,.25,S(22.,60.,uC.z))),soft)*in_;
    float W=l*.55+.26+(h.b-.5)*.55+(h.a-.5)*.45+n1*.25+(tooth-.5)*.10,wa=(S(.06,.12,W)*.10+S(.06,.09,W)*S(.18,.09,W)*.10+S(.30,.36,W)*.15+S(.30,.33,W)*S(.42,.34,W)*.14+S(.55,.62,W)*.22)*in_*S(1.6,1.15,x);
    return vec3(D,wa,h.r*.6+h.g*.4);
  }
  // 銀河：墨流し。兩條濃墨的旋臂，中間是一層一層的水紋
  float A=g.x+TAU*ln_+uTl.w*.10,Y=(ln_+g.x/TAU)*3.+uTl.w*.10;vec4 h=hairs(g.x,g.y,Y,lod);
  float am=pow(.5+.5*cos(2.*A+n1*1.6),1.5),cl=clot(g.x/TAU+ln_,g.y);float l=1.42-1.36*pow(sat(x),.48)+(am-.42)*1.30*S(.02,.22,x)*S(1.30,.72,x)+n1*.55*fo+cl*.55;
  float load=l*.70-.05+(h.g-.5)*.60*S(2.2,.8,l)+(h.r-.5)*.56+(h.b-.5)*.30;
  float D=lay(load,.9+.25*sat(l),0.,mix(.5,tooth,S(5.,1.5,lod)),soft)*in_;
  float W=l*.52+.34+(h.b-.5)*.42+(h.a-.5)*.60+n1*.30,ed=S(1.5,1.1,x)*in_,wa=0.;
  wa=(S(.08,.12,W)*.16+S(.08,.10,W)*S(.20,.11,W)*.26+S(.34,.39,W)*.24+S(.34,.36,W)*S(.50,.38,W)*.30+S(.62,.67,W)*.32)*ed;
  // 墨流し的細線：同一池水裡，一圈一圈的墨被攪開。線要多寬才有一個像素：往旁邊一個像素再取一次來比（這裡在迴圈裡，不能用 fwidth，會變成一排點）
  vec4 h2_=hairs(g.x,g.y,Y+exp2(lod)/512.,lod);float f=W*7.5+h.a*.8,fw=abs((h2_.b-h.b)*3.15+(h2_.a-h.a)*5.3)+.035,ln=abs(fract(f)-.5)/fw;wa+=S(1.15,.25,ln)*S(.62,.18,fw)*.42*S(.06,.16,W)*S(.95,.60,W)*ed*(.45+.8*h.g);
  return vec3(D,wa,h.r*.6+h.g*.4);
}`;
// 紙上的每一點本來在哪：先用小小一張算好，畫面再去查，不用每個像素都一步一步倒著走。
// 左半張存位置（大的、零頭分開存才夠準），右半張存走多遠、擠幾倍
export const WAY = [132, 228];
const MAP = BACK + `in vec2 vUv;out vec4 o;
void main(){float x=vUv.x*2.,h=step(1.,x);vec2 z=vec2(${WAY[0]}.,${WAY[1]}.),p=(vec2(x-h,vUv.y)*z-.5)/(z-1.)*R;vec4 w=back_(p);vec2 a=floor(w.xy/16.)*16.;o=h>.5?vec4(w.zw,0.,0.):vec4(a,w.xy-a);}`;
export const LOOK = `uniform highp sampler2D uMp;vec4 way(vec2 p){vec2 z=vec2(${WAY[0]}.,${WAY[1]}.),u=(p/R*(z-1.)+.5)/z*vec2(.5,1.);vec4 a=textureLod(uMp,u,0.);return vec4(a.xy+a.zw,textureLod(uMp,u+vec2(.5,0.),0.).xy);}
`;
// 金子、印的墨、疊在上面的紙（slabs.js 也用）
export const OVER = `uniform sampler2D uPap,uOt,uOp,uOc;uniform vec4 uBx[3],uBy[3];
// 上層的字全部印在同一張 uOp 上（分頁列、提示、面板由上往下排），uOc 是同一個位置的摺痕。uOv：分頁列要加多少才是圖上的位置、面板要加多少、整張圖多高、面板裡面捲了多少　uVw：面板從哪裡開始才會捲
uniform vec4 uOv;uniform float uVw;
// 按下去的那一格：uNa 是上下四道摺線（隔壁那格的另一邊、這格的上緣、下緣、隔壁的另一邊），uNb 是左右四道，uNc 是陷多深、手指在哪、是哪一張紙（0 頁面、1 面板）
uniform vec4 uNa,uNb,uNc;
float zig(float x,float k){return (n2(vec2(x*.021+k*7.,k*3.))-.5)*1.5+(n2(vec2(x*.13,k*5.+9.))-.5)*.8;}
// 紙是連著的：這一格往下陷，兩邊的摺線跟著下去，隔壁兩格就斜過來。回傳往哪邊斜（xy）、多深（z）、摺線暗多少（w）
vec4 dent(vec2 q){
  float y=q.y<uNa.y?1.-sat((uNa.y-q.y)/max(uNa.y-uNa.x,1.)):q.y>uNa.z?1.-sat((q.y-uNa.z)/max(uNa.w-uNa.z,1.)):1.,x=q.x<uNb.y?1.-sat((uNb.y-q.x)/max(uNb.y-uNb.x,1.)):q.x>uNb.z?1.-sat((q.x-uNb.z)/max(uNb.w-uNb.z,1.)):1.;if(x*y<=0.)return vec4(0.);
  vec2 g=vec2(q.x<uNb.y?1./max(uNb.y-uNb.x,1.):q.x>uNb.z?-1./max(uNb.w-uNb.z,1.):0.,q.y<uNa.y?1./max(uNa.y-uNa.x,1.):q.y>uNa.z?-1./max(uNa.w-uNa.z,1.):0.);
  vec2 e=q-uNc.yz;float d=uNc.x,b=.30*exp(-dot(e,e)/5200.),in_=S(0.,12.,min(min(q.y-uNa.y,uNa.z-q.y),min(q.x-uNb.y,uNb.z-q.x)));b*=in_;
  float l=exp(-abs(q.y-uNa.y)/1.3)+exp(-abs(q.y-uNa.z)/1.3);
  // 陷下去的地方光比較進不來；上緣那道摺線擋住光，影子落在這一格的上面和左邊
  float s=max(d,0.),t=(q.y-uNa.y)/(1.+s*2.2),u=(q.x-uNb.y)/(1.+s*1.4),sh=step(0.,t)*exp(-max(t,0.))*step(q.y,uNa.z)+.5*step(0.,u)*exp(-max(u,0.))*y;
  return vec4(-d*(1.6*vec2(g.x*y,x*g.y)-b*e/900.),d*x*y*(1.+b),clamp(l*x*clamp(d*.055,-.10,.42)+min(s*.055,.36)*sh*x+s*.0125*x*y,-.1,.6));}
float dentlit(vec4 d){vec3 n=normalize(vec3(d.xy,1.));return mix(1.,max(dot(n,LIGHT)/LIGHT.z,0.),.75)*(1.-d.w);}
// 摺痕圖：紅綠是紙往哪邊斜，藍是磨白的（一半以上是撕開的毛邊），透明度是暗的（六成五以上是撕穿了，看到底下的黑）
vec3 crease_(vec3 c,vec4 k,float tooth,float a){c*=1.+.16*sat(k.b*2.2)*step(k.b,.47)*a;c*=1.-min(k.a,.6)*a;return mix(c,vec3(.90,.885,.85)*(.62+.5*tooth),S(.5,.9,k.b)*a);}
const vec3 AU=vec3(1.,.630,.185);
float tube(vec2 q,float l,float w){return exp(-q.y*q.y/(w*w))*S(l+.22,l-.22,abs(q.x));}
// 金線照到的房間：一扇大窗、兩條長燈。燈會很慢地移動，所以亮的地方沿著圈子滑
vec3 metal(vec2 r,float z){vec2 d=r*rot(sin(uTime*.21)*.35)*1.05;float L=.10+.55*exp(-dot(d-vec2(-.3,-.5),d-vec2(-.3,-.5))*2.2)+1.5*win(d)+2.6*tube(rot(-.42)*(d-vec2(.52,-.24)),.85,.09)+1.5*tube(rot(.55)*(d-vec2(-.44,.60)),.75,.14);
  vec3 c=AU*L*mix(.35,1.,S(-.6,.5,z))+AU*AU*.10;return c+vec3(1.,.93,.78)*max(c.r-1.05,0.)*.5;}
// 寬筆刷：b 是墨量，夠就全黑，不夠就只剩一絲一絲。毛順著橫的走
float swath(float b,vec2 q,float tooth,float soft){if(b<.02)return 0.;float h=n2(vec2(q.x*.010,q.y*.62+7.))*.6+n2(vec2(q.x*.031+9.,q.y*1.7))*.4;return lay(b*1.22-(h-.28)*1.25*(1.12-b),1.02,0.,tooth,soft);}
// 印的墨吃進纖維裡：凸的地方沾得多，凹的地方淡一點
// b：摺紙頁和面板的粗字墨吃得更足，時間和站名才夠黑
float press_(float r,float tooth,float b){return r*(3.15-1.15*tooth)*mix(1.,1.75,b*S(.80,.98,r));}
vec3 gild(vec3 c,float g,vec2 q,float tooth){c*=1.+.15*S(0.,.30,g)*S(.44,.32,g);float k=S(.44,.60,g);return k>0.?mix(c,metal(vec2(sin(q.x*.11)*.35+(tooth-.5)*.3,sin(q.y*.13)*.35-.2),.75)*.92,k):c;}
// 上層的一張紙：同一種紙，另外抄的一張
vec3 leaf(int i,vec2 q,vec2 org,float e){
  // 面板裡面會捲：捲到哪，紙、字、摺痕就跟到哪
  bool sh_=i==1;float sc=sh_&&q.y>uVw?uOv.w:0.;vec4 dn=vec4(0.);if(sh_){q.y+=sc;if(uNc.w>.5&&uNc.x!=0.){dn=dent(q);q.y-=.46*dn.z;}}vec2 ou=vec2(q.x/R.x,(q.y+(sh_?uOv.y:uOv.x))/uOv.z);vec4 kc=sh_?textureLod(uOc,ou,0.):vec4(.5,.5,0.,0.);
  vec2 k=q-org+vec2(137.,71.);vec4 pa=texture(uPap,k/${TILE}.);float tooth=pa.r,lf=texture(uPap,mat2(.53,.32,-.32,.53)*k/${TILE}.+.37).b,hx=(pa.a-.5)*${(1 / SLOPE).toFixed(4)},soft=clamp(uPx*.35,.05,.2);vec4 tx=sh_&&q.y<R.y?texture(uOt,q/R):vec4(0.),pr=texture(uOp,ou),nz=n4(k*.017);
  float gy=k.y/2.7,wy=fwidth(gy),laid=(.5+.5*cos(gy*TAU))*S(.55,.2,wy);vec3 n=normalize(vec3(vec2(hx)*vec2(.55,.8)*.42+(nz.rg-.5)*.10+kc.xy-.5,1.));
  vec3 c=vec3(.885,.860,.808)*(.925+.10*pa.g+.05*nz.b)*(1.-.055*lf)*(1.+.05*(tooth-.5))*(1.+.022*(laid-.5))*mix(1.,max(dot(n,LIGHT)/LIGHT.z,0.),.55);c*=1.+.05*exp(-e*e/3.);if(sh_){c=crease_(c,kc,tooth,1.);c*=dentlit(dn);}
  float D=0.;if(tx.b>0.)D=lay(tx.r,tx.b/max(tx.r,.02),tx.g,tooth,soft);D=max(D,max(press_(pr.r,tooth,sh_?1.:0.),swath(pr.b,k,tooth,soft)*(1.-S(.25,.55,tx.a))));
  c*=exp(-D*mix(vec3(1.07,1.,.90),vec3(1.12,1.10,1.08),S(.6,2.4,D)));return gild(back(c),pr.g,k,tooth);}
// 在不在上層的紙裡面：回傳離紙邊多遠（裡面是正的），毛邊跟換頁時的紙邊同一種
// 面板（左邊超出 41 以上的那張）的上緣是摺過來的一道邊：幾乎是直的
float edge_(vec2 q,vec4 b){vec2 h=min(q-b.xy,b.zw-q);if(b.x<-40.5){float e=h.y;if(abs(e)<14.)e+=(n2(vec2(q.x*.021,3.))-.5)*2.4+(n2(vec2(q.x*.16,9.))-.5)*1.1;return e;}float e=min(h.x,h.y);if(abs(e)<14.)e+=(n2(q*.055)-.5)*5.+(n2(q*.30+9.)-.5)*2.2+(n2(q*1.3)-.5)*1.2;return e;}
// uBy：縮到幾成、轉多少、移開多少
vec2 lift_(vec2 q,int i){vec4 b=uBy[i];vec2 c=(uBx[i].xy+uBx[i].zw)*.5;return c+rot(b.y)*(q-c-b.zw)/max(b.x,.01);}
// 擺在紙上的碎紙：先畫好存起來的一張（slabs.js 的 Raft），影子就是半透明的黑。0 這一頁上的、1 面板上的、2 提示。uRb 在哪裡，uRk 幾成
// uRb：左上角在哪、多寬多高；uRr：在那張圖上從第幾成到第幾成（面板和提示存在同一張 uR1 裡）
uniform sampler2D uR0,uR1;uniform vec4 uRb[3];uniform vec2 uRr[3];uniform vec3 uRk;
vec3 raft_(int i,vec2 q,vec3 c){vec4 b=uRb[i];if(b.z<=b.x||any(lessThan(q,b.xy))||any(greaterThan(q,b.zw)))return c;vec2 u=(q-b.xy)/(b.zw-b.xy);u.y=mix(uRr[i].x,uRr[i].y,u.y);vec4 t=(i==0?textureLod(uR0,u,0.):textureLod(uR1,u,0.))*uRk[i];return unpack(pack(c)*(1.-t.a)+t.rgb);}
vec3 leaf_(int i,vec2 q,float e){vec3 c=leaf(i,q,uBx[i].xy,e);if(i==1&&q.y>uVw){if(uNc.w>.5&&uNc.x!=0.)q.y-=.46*dent(vec2(q.x,q.y+uOv.w)).z;c=raft_(1,q,c);}return c;}
`;
// 上層的紙要的數值一次交代清楚。s.rafts：這一頁上的、面板上的、提示。s.dent：按下去的那一格（見 fold.js）
export const overs = (P, s) => {
  const b = new Float32Array(12), v = new Float32Array(6), o = s.over, d = s.dent; s.rafts.forEach((r, i) => { if (r?.on && r.t) { b.set(r.box, i * 4); v.set(r.rows, i * 2); } }); const [a, c, e] = s.rafts, t = c?.t || e?.t;
  P.tex('uPap', s.paper).tex('uOt', s.overInk).tex('uOp', s.overPrint).tex('uOc', o.map || s.flat1).arr('uBx', 4, s.boxes).arr('uBy', 4, s.poses).set('uOv', o.at[0], o.at[1], o.rows, o.fy).set('uVw', o.y0); if (d) P.set('uNa', ...d.a).set('uNb', ...d.b).set('uNc', ...d.c); else P.set('uNc', 0, 0, 0, 0);
  return P.tex('uR0', a?.on && a.t || s.none).tex('uR1', t || s.none).arr('uRb', 4, b).arr('uRr', 2, v).set('uRk', ...s.rafts.map(r => r?.k ?? 1));
};
const F = LAY + BENT + SKY + LACQ + LOOK + `
in vec2 vUv;out vec4 o;
uniform sampler2D uTx,uIk,uRa;
uniform vec4 uG,uW,uL,uBt,uGo,uSk,uDb,uDr[6];uniform float uRaw,uDeep;uniform vec2 uLg;uniform float uTen,uDusk;
// 印的字和疊在上面的紙（見 print.js、room.js）：uPr 這一頁印的東西、uOt uOp 上層的墨字和印的東西。紅＝墨、綠＝壓亮的邊和金、藍＝寬筆刷的黑墨
// uBd：印的那張圖從頁面哪裡開始、多高、頁面捲了多少、紙的花紋多錯開多少　uBx uBy：上層的紙在哪裡（左上右下）、縮小、轉、在不在　uAw：這一頁被吸走多少、後面暗多少
uniform sampler2D uPr,uCr;uniform vec4 uBd;uniform vec2 uAw;uniform vec4 uPl;uniform vec4 uSa;uniform vec2 uNm;uniform vec2 uFo;      // uCr：摺痕圖，跟 uPr 同一個位置　uFo：摺痕出現幾成（0 就是沒有摺過的紙）、直褶現在起伏到哪裡
// uG：塌縮到哪裡了｜金線亮一下｜字滲出來多少｜墨環出現多少　uW：皺褶蓋在哪裡、多大、字跟著走多少　uL：小黑洞 x、y、拉多遠、半徑
// uBt：按鈕 x、y、按下去多少　uGo：皺褶還剩多深、換頁了沒
// uNm：時鐘的下緣在哪裡、時鐘平常少跟著紙歪幾成（換頁和手指拉洞的時候是 0）
// uPl：平常紙繃得多緊、往洞陷多深、字被拽多用力、抖多大
// uSk：換頁時整張紙被抽進洞裡多遠、金線粗幾倍、墨環流進去幾個 M、金線還剩多少　uLg：墨環外圈落後洞多遠　uSa：後面的黑釉被扯得多彎　uTen：紙繃得多緊　uDusk：黑的那一段，窗的反光收掉一點，讓白線當主角　uDb：所有墨滴在哪個框裡（中心、半寬半高）
${OVER}void main(){
  vec2 p0=vUv*R,p=p0;float M=uC.z;
  // 完全被上層的紙蓋住的地方，底下都不用算
  if(uSk.x<=0.)for(int i=1;i>=0;i--)if(uBx[i].z>0.){vec2 q=lift_(p0,i);float e=edge_(q,uBx[i]);if(e>1.5+uPx){bool top=true;for(int j=i+1;j<3;j++)if(uBx[j].z>0.&&edge_(lift_(p0,j),uBx[j])>-60.)top=false;if(top){vec3 c=leaf_(i,q,e);o=vec4(uRaw>.5?pack(c):show(c,gl_FragCoord.xy),1.);return;}}}
  // 小黑洞：光從它旁邊繞過去，後面的東西彎成一圈
  vec2 ld=p-uL.xy;float ll=length(ld)+.01;p-=ld*uL.z*uL.z/(ll*ll)*S(uL.z*4.6,uL.z*1.2,ll);
  vec2 d=p-uC.xy,dl=d+uLg*S(BC*M*1.05,BC*M+uTl.z*M*.55,length(d)),q=mat2(uTl.x,-uTl.y,uTl.y,uTl.x)*(vec2(dl.x,-dl.y)/M);float b=length(q)+1e-4,R0=length(d)+.01;vec2 e=q/b;
  // 這條光轉過去之後，在哪裡穿過墨環那個平面：第一次、第二次
  float ci=cos(uC.w),si=sin(uC.w),f1=atan(ci,-si*e.y),sf=sin(f1),cf=cos(f1),r1=125.,r2=125.,a1=atan(sf*e.y*ci-cf*si,sf*e.x);
  // 離墨環還很遠的點，後面跟墨環有關的都不用算（用遠處的近似式先猜，再多留 4 個 M）
  bool rg=b<14.||b/(sf+(1.-cf)*(1.-cf)/b)<uTl.z*1.7+4.2-uSk.z;if(rg){r1=1./max(uof(b,f1),.008);r2=1./max(uof(b,f1+3.1415927),.008);}
  vec2 G[2];G[0]=vec2(a1,r1);G[1]=vec2(a1+3.1415927,r2);vec3 Q[2];
  for(int i=0;i<2;i++){vec2 g=G[i],w=rot(uTl.w*.11)*(min(g.y,60.)*vec2(cos(g.x),sin(g.x)))*.17;float xr=(g.y-2.4)/(uTl.z-2.4),f=S(.05,.8,xr);vec4 na=vec4(.5),nb=na;if(rg){na=n4(w+9.);nb=n4(w*2.7-4.);}float n1=na.r-.5,n3=nb.r-.5;
    g.y+=(n1*2.4+n3*.5)*f;g.x+=n3*(uGal>.5?.8:.6)/max(g.y,7.)*f;if(uSk.z>0.){float y0=g.y;g.y+=uSk.z;g.x-=uFl.x*(1./max(y0,2.)-1./max(g.y,2.));}G[i]=g;
    float ax=wr(dFdx(g.x))/TAU,ay=wr(dFdy(g.x))/TAU,yk=3.*uFl.x/(TAU*max(g.y*g.y,4.)),xk=sqrt(max(g.y,1.))/uFl.y*uFl.z;Q[i]=vec3((g.y-2.4)/(uTl.z-2.4),n1,clamp(log2(max(length(vec2(dFdx(g.y)*yk+3.*ax,dFdy(g.y)*yk+3.*ay))*512.,length(vec2(dFdx(g.y)*xk+ax,dFdy(g.y)*xk+ay))*900.)+.01),0.,7.));}
  float cap=S(BC+.8*uPx/M,BC-.8*uPx/M,b);
  // 紙被拉走多遠。字也跟著紙走；越靠近洞，纖維和字都往轉的方向彎
  vec2 wu=(p-uW.xy)/(uW.z*${(SW * 2).toFixed(1)})+.5;vec4 ra=textureLod(uRa,wu,0.);ra.xyz*=uGo.x;float nm=(1.-uNm.y*S(uNm.x+14.,uNm.x,p.y))*(1.-.85*uFo.x);vec2 dc=d-ra.xy*uW.z*uW.w,dt=d-ra.xy*uW.z*uW.w*nm;
  // 換頁：整張紙沿著半徑往洞裡抽，像絲巾從戒指裡抽過去。紙不會縮，多出來的一圈就擠成一條一條直褶，越靠近洞越深；紙邊從畫面四周被扯進來，後面本來就是黑的
  float mask=1.,crease=1.,rim=0.,pl=0.;vec2 P0=p0;vec2 sn=vec2(0.);vec3 bk=vec3(0.);
  // 平常紙也一直繃著：直褶從四面八方指著洞，越近越深；一陣一陣的力沿著褶子往裡跑
  float bz=BC*M,id0=uPl.x*(1.-uSk.x*.02*step(0.,uSk.x))/sqrt(1.+(R0-bz)*(R0-bz)/19600.)*S(bz*.9,bz+26.,R0);id0=max(id0,0.);
  if(uSk.x>0.||id0>.02){
    const float N=23.;bool go=uSk.x>0.;vec4 bw=go?way(p):vec4(p,0.,1.);float r=R0,g=bw.z,q0=bw.w,a0=atan(d.y,d.x)+.50*log(q0);vec2 u0=vec2(cos(a0),sin(a0)),P=bw.xy;P0=P;
    pl=max(S(1.02,1.7,q0),uTen*S(BC*M,BC*M+60.,r)*.75);float f=0.,f2=0.,wv=0.,c1=1.,c2=1.;if(pl>0.||id0>0.){float ph=a0/TAU*N+(n2(u0*1.7+3.)-.5)*1.5+(n2(u0*5.+11.)-.5)*.35+(n2(vec2((r+g)*.007,3.)+u0*2.)-.5)*.5,ii=floor(ph),fw=clamp(fwidth(ph)*1.6,.012,.3),id=h1(mod(ii,N)+7.);f=ph-ii;wv=.5+.5*sin(log(r+40.)*7.+uFo.y*5.+id*TAU);wv=id0*(.55+.45*id)*(.70+.75*wv*wv);c1=S(0.,fw,min(f,1.-f));f2=fract(ph*3.+id*5.);c2=S(0.,fw*3.,min(f2,1.-f2))*c1;P+=u0*g*.16*(id-.5)*pl;}
    // 紙被擠了 q0 倍，螢幕上一個像素就跨過紙上 q0 倍遠：太細的毛邊先收掉，邊的柔化也照這個放寬，不然會變成一格一格
    if(go){vec2 h=min(P,R-P)+7.;float e=min(h.x,h.y),fz=uPx*q0;if(e<40.&&e>-20.)e+=(n2(P*.055)-.5)*7.+(n2(P*.30+9.)-.5)*2.6*S(3.4,1.2,fz)+(n2(P*1.3)-.5)*1.8*S(.9,.35,fz);
    float ew=clamp(fwidth(e)*.75,.8*uPx,1.3*fz);
    vec3 lq=vec3(0.);if(e<1.6){vec2 sg=uSa.w>0.?sag(p0,uSa):vec2(0.);lq=lacq(p0,sg);lq*=mix(vec3(1.),vec3(1.,.90,.80)*(.16+1.05*rdg),uDusk);if(uG.x>0.)lq+=ember(p0,sg,uC.xy)*uG.x;}      // 紙蓋住的地方不用算
    if(e<-7.&&R0>BC*M+7.+26.*uG.y){vec3 c=lq+vec3(.80,.78,.72)*.016*exp(e/6.);o=vec4(uRaw>.5?pack(c):show(c,gl_FragCoord.xy),1.);return;}
    mask=S(-ew,ew,e);bk=lq+vec3(.80,.78,.72)*.016*exp(min(e,0.)/6.);rim=exp(-e*e/2.5)*sat(uSk.x*.05);crease=mix(1.,(.80+.2*S(0.,26.,e))*(.34+.66*S(-.5,min(M*2.6,34.),R0-BC*M)),pl);}
    float am=(min(sqrt(max(q0*q0-1.,0.)),2.3)+uTen*.50*S(BC*M,BC*M+60.,r))*pl+wv;vec2 rh=d/R0,gd=normalize(vec2(-rh.y,rh.x)/R0+rh*.50*(1./(R0*q0)-1./R0));
    sn=gd*((2.*f-1.)*am*.95*c1+(2.*f2-1.)*am*.30*c2);crease*=(1.-.62*sat(am)*exp(-min(f,1.-f)*11.))*(1.-.22*sat(am)*exp(-min(f2,1.-f2)*9.));pl=max(pl,sat(id0*1.4));
    dc+=P-p;
  }
  float kf=1./(b*b+11.),kb=pow(11./max(R0/M,8.),4.5);vec2 pp=uC.xy+rot(-9.*kf)*dc*(1.+15.*kf),tp=uC.xy+rot(-.05*kb)*dt*(1.+.035*kb);      // 字自己會往洞裡走，不用再跟著紙拉一次
  // 離洞近的字：洞吞一口就整個被拽過去一下，平常像繃緊的線一直在抖。遠的字不動，才好讀
  if(uPl.z+uPl.w>0.&&R0<460.){vec2 u=d/R0;float nr=pow(120./max(R0,90.),2.2),an=atan(d.y,d.x);tp+=nm*u*min(uPl.z*.5*pow(300./max(R0,70.),2.1)/R0,14.)+nm*uPl.w*nr*(u*sin(uTime*43.+an*5.)*(.6+.4*sin(uTime*7.+an*3.))+vec2(-u.y,u.x)*.7*sin(uTime*57.+R0*.045+an*9.));}
  // 印的字：平常跟墨字一樣被扯，換頁時印在紙上跟著紙走
  vec2 qp=mix(tp,pp,uGo.y);if(uAw.x>0.){vec2 v=p-uC.xy;float r=length(v)+.01,z=sqrt(r*r+1.5e6*uAw.x*uAw.x*uAw.x);qp=uC.xy+rot(.9*uAw.x*uAw.x*90./(r+60.))*v/r*z;}
  vec4 kc=vec4(.5,.5,0.,0.),dn=vec4(0.);if(uNc.x!=0.&&uNc.w<.5){dn=dent(qp+vec2(0.,uBd.z));qp.y-=.46*dn.z;tp.y-=.46*dn.z;}      // 按下去的那一格
  vec2 pu=vec2(qp.x/R.x,(qp.y+uBd.z-uBd.x)/uBd.y);vec4 pr=vec4(0.);float prn=0.;if(uFo.x>0.){vec2 z=vec2(clamp(pu.x,.0005,.9995),pu.y);if(z.y>0.&&z.y<1.)kc=textureLod(uCr,z,0.);}if(uBd.y>1.&&pu.x>0.&&pu.x<1.&&pu.y>0.&&pu.y<1.){pr=texture(uPr,pu);if(rg)prn=sat(dot(textureLod(uPr,pu,6.4).rb*1.5+textureLod(uPr,pu,5.4).rb+textureLod(uPr,pu,4.2).rb*.4,vec2(3.,.8))-.03);}vec2 kq=qp+vec2(0.,uBd.z);
  pp.y+=uBd.z+uBd.w;vec4 pa=texture(uPap,pp/${TILE}.);float hx=(pa.a-.5)*${(1 / SLOPE).toFixed(4)},lf=texture(uPap,mat2(.53,.32,-.32,.53)*pp/${TILE}.+.37).b,tooth=pa.r;
  if(uBt.z!=0.){float bx=S(12.,-6.,length((tp-uBt.xy)*vec2(1.,1.15))-34.);tp=mix(tp,uBt.xy+(tp-uBt.xy)*(1.+.12*uBt.z),bx);}
  vec2 tu=tp/R;vec4 tx=uGo.y<1.?texture(uTx,tu):textureLod(uTx,tu,0.),ik=texture(uIk,p/R);float near=0.;if(uGo.y<1.&&(rg||uG.z<1.||ik.r+ik.g>0.))near=sat(textureLod(uTx,tu,4.5).r*1.5+textureLod(uTx,tu,3.).r*.6);if(tu.x<0.||tu.x>1.||tu.y<0.||tu.y>1.){tx=vec4(0.);near=0.;}near=max(near,prn);
  // 皺褶把字扯得太開的地方，字淡掉
  if(uW.w>.56&&tx.r+tx.g+tx.b>0.){float rn=float(textureSize(uRa,0).x);vec2 h=vec2(.5/rn,0.),j=textureLod(uRa,wu+h,0.).xy-textureLod(uRa,wu-h,0.).xy,k=textureLod(uRa,wu+h.yx,0.).xy-textureLod(uRa,wu-h.yx,0.).xy;tx*=S(5.,2.2,length(vec2(length(j),length(k)))*uW.z*uW.w*rn/640.);}
  float soft=clamp(uPx*.35,.05,.2);
  // 新的一頁：字從紙裡滲出來。淡的先到，濃的跟上，先後看纖維
  if(uG.z<1.){float k=uG.z*1.42-n2(tp*.02)*.22-n2(tp*.09)*.06-tooth*.14;tx.g=max(tx.g*S(0.,.35,k),S(-.05,.45,k)*S(.05,.5,near)*S(1.05,.55,k));tx.r*=S(.12,.95,k);tx.b*=S(.12,.95,k)*S(.2,1.1,k);tx.a*=S(.12,.8,k);pr*=S(.10,.85,k);}
  float Dt=0.,Di=0.;if(tx.b>0.)Dt=lay(tx.r,tx.b/max(tx.r,.02),tx.g,tooth,soft);
  // 流過去的墨：蓋到字的地方自己變淡，字才讀得到
  if(ik.b>0.)Di=lay(ik.r,ik.b/max(ik.r,.02),ik.g,tooth*.88,soft)*(1.-.62*S(.10,.45,near)*(1.-uGo.y));
  // 墨環
  float br=0.,D=0.,dk=0.,wa=0.,ga=0.;bool front=f1<1.5707963;
  if(rg)for(int i=0;i<2;i++){vec2 g=G[i];if(Q[i].x<-.08||Q[i].x>1.7||(i==0?r1:r2)<2.05||(i==1&&(b<BC||dk>2.8)))continue;
    vec3 k=ring(g,Q[i].x,Q[i].y,Q[i].z,tooth,max(soft,.05+.03*Q[i].z));float dop=1./(1.+.44*si*cos(g.x)*sqrt(6./max(g.y,4.)));dop=mix(1.,dop*dop,.80);if(i==1)dop*=.75;k.x*=min(dop,1.25)*S(0.,.55,dop);if(i==0||k.x>dk){br=k.z;ga=g.x;}dk+=k.x;wa+=k.y*mix(1.,dop,.5);}
  float clr=S(.06,.42,near)*S(6.2,9.,b)*(1.-uGo.y),cp_=S(0.,.62,prn+(ra.x-.5)*.12*S(0.,.1,prn))*S(5.5,7.,b)*(1.-uGo.y);dk*=(1.-max(.94*clr,.985*cp_))*uG.w;wa*=(1.-max(.70*clr,.95*cp_))*uG.w;      // cp_：印的字比較細，墨環要讓得更乾淨
  D=max(Dt,Di)+.30*min(Dt,Di)+(dk+wa)*(1.-cap);
  if(pr.r+pr.b>0.){float sw=swath(pr.b,kq,tooth,soft)*(1.-S(.25,.55,tx.a));D=max(D,max(press_(pr.r,tooth,uFo.x>0.?1.:0.),sw));}
  // 紙：抄紙的簾子留下的紋路，直的稀、橫的密。它就是這個宇宙的格線，靠近洞會彎
  vec2 lg=pp+vec2(n2(pp*.021)-.5,n2(pp*.021+50.)-.5)*3.;float gy=lg.y/2.7,gx=lg.x/27.,wy=fwidth(gy),wx=fwidth(gx),laid=(.5+.5*cos(gy*TAU))*S(.55,.2,wy),chain=S(.045+wx,.0,abs(fract(gx)-.5))*S(.4,.1,wx);
  float K=90.*uDeep/((b+1.6)*(b+1.6));vec2 sl=-(d/R0)*(K+uPl.y*70./(R0+70.))+(kc.xy-.5)*uFo.x;vec4 nz=n4(pp*.017);
  vec3 n=normalize(vec3(sl+sn+vec2(hx)*vec2(.55,.8)*.42+(nz.rg-.5)*.16,1.));float sh=max(dot(n,LIGHT)/LIGHT.z,0.),ao=1.-.42*exp(-max(b-5.2,0.)*.42)*min(uDeep,1.);
  float fo=mix(1.+ra.b*(ra.b>0.?.42:1.),1.,sat(dk*.9)*.62);
  vec3 col=vec3(.868,.842,.787)*(.925+.10*pa.g+.05*nz.b)*(1.-.055*lf)*(1.+.05*(tooth-.5))*(1.+.022*(laid-.5))*(1.+.030*chain)*mix(1.,sh,mix(.55,.86,pl))*mix(vec3(.70,.72,.77),vec3(1.),ao)*mix(vec3(.93,.96,1.04)*crease,vec3(crease),crease);
  col*=(1.-.10*S(12.,5.,b)*min(uDeep,1.))*mix(vec3(.965,.98,1.02)*fo,vec3(fo),S(.5,1.,fo));
  if(uFo.x>0.)col=crease_(col,kc,tooth,uFo.x);if(dn.z!=0.)col*=dentlit(dn);
  // 墨越濃越不透光，淡的時候偏冷，濃的時候偏暖
  col*=exp(-D*mix(vec3(1.07,1.,.90),vec3(1.12,1.10,1.08),S(.6,2.4,D)));col=back(col);if(pr.g>0.)col=gild(col,pr.g,kq,tooth);
  if(uFo.x>0.)col=mix(col,vec3(.0035,.0035,.0042),S(.72,.92,kc.a)*S(.3,.9,uFo.x));
  // 濕的墨會反光：順著毛的方向一條一條亮
  float hb=0.,wet=S(1.6,3.2,dk);if(dk>.25&&M>3.){vec2 t=vec2(-sin(ga),cos(ga)*ci);float th=dot(t,vec2(.62,.42)*mat2(uTl.x,-uTl.y,uTl.y,uTl.x))+cos(ga)*si*.35;hb=pow(1.-th*th,9.)*S(.60,.98,br)+.35*S(.88,1.,br);}
  col+=vec3(.90,.95,1.)*hb*.085*wet*(1.-cap);
  col=mix(bk,col*(1.+.5*rim),mask);
  // 正中間：濕亮的純黑
  if(cap>0.){vec3 lac=vec3(.0035,.0035,.0042);float bd=S(.15,1.6,dk);lac=mix(lac,vec3(.012,.0125,.014)*(.3+1.4*br)+vec3(.88,.94,1.)*hb*.55,bd);col=mix(col,lac,cap);}
  // 最內圈的金線：一條真的有圓弧的細金屬，照著房間的燈
  {float tp_=S(-.02,.42,e.y),hw=max(.066,.75/M)*(1.+.8*uG.y)*mix(front?.55:.18,1.,tp_)*uSk.y,x=(b-BC-hw)/hw,aa=uPx/M/hw,k=S(1.+aa*.6,1.-aa*.6,abs(x))*(front?(1.-S(.25,1.6,dk))*.8:S(0.,.10,tp_))*uSk.w;
    if(k>0.){vec3 gc=vec3(0.);vec2 nd=normalize(d);for(int j=0;j<5;j++){float xj=clamp(x+(float(j)-2.)*.30*max(aa,.4),-1.,1.)*.96,nz_=sqrt(1.-xj*xj);gc+=min(metal(nd*(2.*nz_*xj+.25),2.*nz_*nz_-1.),vec3(2.2));}gc=gc*.2*(1.+1.8*uG.y)+vec3(1.,.62,.2)*uG.y*.35;col=mix(col,gc,k);}
    col+=AU*.018*exp(-abs(b-BC-hw)*5.)*uSk.w*(.3+3.*uG.y);}
  // 塌縮成一點：金子全部擠在這裡，燙到發白
  if(uG.x>0.){float a=atan(d.y,d.x),q=R0/(1.+.35*(n2(vec2(a*1.3+4.,uTime*31.))-.5)),h=uG.x*uG.x;col=mix(col,vec3(3.2,2.5,1.35),S(6.*h+uPx,6.*h-uPx,q)*S(.90,.99,uG.x));}
  // 墨滴：停在紙上的一顆濕墨，鼓起來的，會反光
  if(abs(p0.x-uDb.x)<uDb.z&&abs(p0.y-uDb.y)<uDb.w)for(int i=0;i<6;i++){vec4 k=uDr[i];if(k.z<.3)continue;vec2 v=p0-k.xy,to=normalize(uC.xy-k.xy);float tl=max(dot(v,to),0.);v-=to*tl*k.w;v+=vec2(-to.y,to.x)*dot(v,vec2(-to.y,to.x))*tl/k.z*k.w*.9;float z=length(v)/k.z;if(z>2.2)continue;col*=1.-.36*S(1.8,.75,length(v-vec2(.20,.28)*k.z)/k.z);float in_=S(1.+uPx/k.z,1.-uPx/k.z,z+(n2(p0*.35+float(i)*9.)-.5)*.08);
    if(in_>0.){vec2 c=v/k.z;float h=sqrt(max(1.-z*z,0.));vec3 nn=vec3(c,h);vec2 r=2.*nn.z*nn.xy;col=mix(col,vec3(.005)+vec3(.95,.97,1.)*(win(r*1.18+vec2(.10,.13))*.62*S(1.,.72,z)+.05*S(.0,.9,dot(c,vec2(.62,.70)))*S(1.,.8,z)*S(.62,.85,z)+.06*pow(1.-h,3.)),in_);}}
  if(uL.w>0.&&ll<uL.w+2.+uPx*2.){float k=S(uL.w+.8*uPx,uL.w-.8*uPx,ll),x=(ll-uL.w-.6)/.8,aa=uPx/.8;col=mix(col,vec3(.004),k);vec2 v=normalize(ld)*clamp(x,-1.,1.)*.96;float z=sqrt(1.-dot(v,v));col=mix(col,metal(2.*z*v+normalize(ld)*.25,2.*z*z-1.),S(1.+aa*.6,1.-aa*.6,abs(x)));}
  // 上層的紙：分頁列、面板、紙條。換頁時黏在這一頁上，一起被抽走
  if(uRk.x>0.)col=raft_(0,p0,col);col*=1.-uAw.y;vec2 ov=uSk.x>0.?P0:p0;for(int i=0;i<2;i++)if(uBx[i].z>0.){vec2 q=lift_(ov,i);float e=edge_(q,uBx[i]),w=clamp(fwidth(q.x)+fwidth(q.y),uPx,3.)*.6;vec2 z=q-(i==2?vec2(2.,6.):vec2(1.,-4.));float s=edge_(z,uBx[i]);if(mask>0.)col*=1.-(i==2?.40:i==1?.46:.26)*exp(min(s,0.)/(i==2?9.:i==1?22.:8.))*mask;if(e>-w)col=mix(col,leaf_(i,q,e)*mix(1.,crease,step(1e-4,uSk.x)),S(-w,w,e)*mask);}
  if(uBx[2].z>0.)col=raft_(2,lift_(ov,2),col);
  o=vec4(uRaw>.5?pack(col):show(col,gl_FragCoord.xy),1.);
}`;
// 精簡版：沒有摺痕、沒有面板、沒有按下去的格子時用（「現在」每天看最久），把那三樣整段拿掉，顯示卡少花一成
const PLAIN = F.replace(/uFo\.x/g, '0.').replace(/uNc\.x!=0\./g, 'false').replace('bool sh_=i==1;', 'const bool sh_=false;');
export class World {
  constructor(kit) { this.kit = kit; this.P = new Prog(kit.gl, '畫面', F); this.W = new Prog(kit.gl, '紙往哪走', MAP); this.map = fbo(kit.gl, 'rgba16f', WAY[0] * 2, WAY[1]); }
  get ready() { return this.P.ready && this.W.ready; }
  // 效果出來以後才在背後準備精簡版，不拖慢第一次打開。還沒好就先用完整的，畫出來一樣
  spare() { this.L ||= new Prog(this.kit.gl, '畫面（精簡）', PLAIN); return this.lite ||= this.L.ready; }
  // s：這一格的所有數值。at：只畫一部分的時候，整個畫面的左上角放在 to 的哪裡（像素）
  draw(s, to, at) {
    if (s.pull?.[0] > 0) this.W.use(this.kit, this.map).arr('uPa', 4, s.trip.pa).full();
    const P = (this.lite && !s.folds && !s.dent && !(s.boxes[6] > 0) ? this.L : this.P).use(this.kit, to), h = s.hole; if (at) { this.kit.gl.viewport(at[0], at[1], this.kit.w, this.kit.h); P.set('uPx', this.kit.R[0] / this.kit.w); } overs(P, s).tex('uMp', this.map).tex('uGeo', s.geo).tex('uBri', s.bri).tex('uDsk', s.disk).tex('uTx', s.text).tex('uIk', s.ink).tex('uRa', s.crease).tex('uPr', s.print).tex('uCr', s.folds || s.flat1).set('uFo', s.folds ? s.fo : 0, s.phase).set('uBd', ...s.band).set('uAw', ...s.away);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < 24; i += 4) { const [x, y, r] = s.drops.subarray(i, i + 3), e = r * 2.3; if (r >= .3) { x0 = Math.min(x0, x - e); x1 = Math.max(x1, x + e); y0 = Math.min(y0, y - e); y1 = Math.max(y1, y + e); } }
    P.set('uDb', (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2).set('uC', h.x, h.y, h.M, h.inc).set('uTl', Math.cos(h.tilt), Math.sin(h.tilt), h.out, s.spin + 20).set('uGal', h.gal ? 1 : 0).set('uFl', law(h.gal).K, law(h.gal).W, law(h.gal).L).set('uPl', ...s.tense).set('uNm', ...s.clock).set('uG', s.spark || 0, s.glow, s.reveal, s.ring).set('uW', ...s.cloth).set('uL', ...s.tiny).set('uBt', ...s.btn, 0).set('uGo', s.fold ?? 1, s.go, 0, 0).set('uLg', ...(s.lag || [0, 0])).set('uSa', ...(s.sag || [0, 0, 0, 0])).set('uDeep', s.deep).set('uSk', ...(s.pull || [0, 1, 0, 1])).set('uRaw', to ? 1 : 0).set('uTen', s.trip ? s.trip.strain(s.trip.at) : 0).set('uTurn', s.turn || 0).set('uRnd', s.round || 0).set('uDusk', s.dusk || 0).arr('uDr', 4, s.drops); P.full();
  }
}
