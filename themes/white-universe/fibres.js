// 被扯掉的紙毛。紙是纖維抄出來的，洞一直在扯，毛就一直掉。
// 平常：紙上幾百根沾了墨的灰毛，從四面八方往洞裡飛。換頁：紙被抽走以後，黑釉上只剩幾千根白的，越流越快，最後一起縮成一點。
// 一根毛上的每一點走的是同一條路，只差在尾巴晚一點到：遠的地方直直往洞掉，近了才被甩成圈，越近越快，所以同一根毛越往裡被扯得越長、越細。
// 光從洞旁邊繞過去也算在內，所以洞後面的線會拱到洞的上面。沒有模擬、沒有存狀態，給一個時間就畫得出來。
import { Prog, mix, ss } from './kit.js';
import { LOOK } from './world.js';
import { SLIP, GONE, FULL, FALL } from './trip.js';
import { PULL, RUSH, TWIST, WOUND, near } from './pull.js';
export const N = 7600, LINT = 620, SEG = 24, WAS = 10;      // 換頁幾根、平常幾根、一根切幾段、記得洞之前在哪裡（每 .035 秒一點）
const V = LOOK + WOUND + `
uniform vec4 uC,uTl,uF;uniform vec2 uWas[${WAS}];uniform float uMask,uNum;uniform vec2 uF2,uPw;uniform vec4 uFar;
// uC：洞 x、y、M、從多斜看　uTl：歪幾度的 cos sin、掉得多快、繞多緊　uPw：越近快多少（1 是一樣快）、從多近開始甩
// uF：流到第幾秒、一根毛差多少秒、多亮、從第幾秒開始外面不再補　uFar：最遠的毛要掉幾秒、最近的從幾成的地方冒出來、毛多粗、偏向裡面多少　uF2：多遠以內最亮、遠的地方剩幾成　uMask：紙還在不在（1 在，0 全部進洞了）
out float vX,vH,vK,vU,vE,vR;flat out vec2 vI;
vec4 nz4(int i){return texelFetch(uNoise,ivec2(i&255,(i>>8)&255),0);}
// 還有 t 秒才掉進洞的東西現在在哪裡。a0 是它走哪一條路
vec2 at(float t,float a0,float wind,out float q){
  float M=uC.z,r0=2.6*M,r=pow(pow(r0,uPw.x)+uPw.x*uTl.z*max(t,0.),1./uPw.x),a=a0+wind*wound(r,uPw.y);q=r/M;
  // 遠的地方平平躺在釉面上，靠近洞才斜成一片盤子
  float i=uC.w*(1.-.72*S(90.,430.,r)),ci=cos(i),si=sin(i),ca=cos(a),sa=sin(a);
  // 光繞過洞：看得到的位置比真正的位置往外推，洞後面的推得最多
  float e=1.-2./max(q,2.05),cp=-si*sa,cl=1.-(1.-cp)*e,b=r*sqrt(max(1.-cl*cl,0.)/e);vec2 d=vec2(ca,sa*ci);d*=mix(b,r*length(d),S(14.,40.,q))/max(length(d),1e-3);
  // 洞在走，遠的地方慢半拍才跟上
  float g=min(r/2100.,.31)/.035,k=floor(g);vec2 o=mix(uWas[int(k)],uWas[min(int(k)+1,${WAS - 1})],g-k);
  return o+vec2(uTl.x*d.x-uTl.y*d.y,-(uTl.y*d.x+uTl.x*d.y));}
void main(){
  int i=gl_InstanceID;vec4 a=nz4(i),b=nz4(i+20011),c=nz4(i+41999);float u=float(gl_VertexID/2)/${SEG}.,s=gl_VertexID%2==0?-1.:1.;
  gl_Position=vec4(0.,0.,3.,1.);vX=0.;vH=1.;vK=0.;vU=0.;vE=99.;vR=0.;vI=vec2(b.w*99.+c.w*7.,c.x);
  float T=a.y+(b.y-.5)/200.,a0=(a.x+b.x/255.)*TAU;bool bit=c.z<.13;      // bit：短短一小截的碎毛
  // 每一根從自己的地方冒出來，掉進去以後再從那裡冒一根，所以到處一直是滿的。快塌縮的時候不再補
  float P=uFar.x*mix(uFar.y,1.,pow(clamp(fract(c.w*7.+b.x),0.,1.),uFar.w)),x=mod(T*uFar.x*3.7-min(uF.x,uF.w),P),t0=x-max(uF.x-uF.w,0.),born=S(P,P*.80,x);
  float len=uF.y*(bit?.08+.2*c.y:1.+3.4*c.y*c.y),t=t0;if(t0+len<0.)return;
  // 一撮一撮的：毛不是平均掉的，有的地方一大把
  float cl=n2(vec2(cos(a0),sin(a0))*1.6+vec2(T*2.1,7.))*.62+n2(vec2(cos(a0),sin(a0))*4.6+vec2(T*6.,31.))*.38;cl=S(.20,.62,cl);if(cl*born<.02)return;
  // 靠近洞彎得急、離洞遠的圈子大，兩邊都不能有折角：照距離的平方根平均切，每一段彎出去的就差不多小
  {float h=pow(2.6*uC.z,uPw.x),k=uPw.x*uTl.z,v=.5/uPw.x,x=pow(h+k*max(t0,0.),v),y=pow(h+k*(t0+len),v),z=mix(x,y,u);t=(pow(z,1./v)-h)/k;}float uu=clamp((t-t0)/len,0.,1.);
  float wind=uTl.w*(1.+.16*(a.z-.5)),q,q1;vec2 p=at(t,a0,wind,q),p1=at(t+len*.02,a0,wind,q1),v=p1-p;float L=length(v);
  float w=(bit?.30+.30*c.x:.15+.55*c.x*c.x*c.x)*mix(.8,1.25,b.z)*uFar.z,need=max(w,uPx*.55);
  float dop=1./(1.+.44*sin(uC.w)*cos(a0+wind*wound(q*uC.z,uPw.y))*sqrt(6./max(q,4.)));      // 朝著我們轉過來的那一邊比較亮
  vK=min(1.,w/need*1.35)*uF.z*born*(uNum<${N}.?S(0.,300.,uNum-float(i)):1.)*cl*mix(.25,1.,b.w)*mix(1.,dop*dop,.7)*S(2.9,5.2,q)*mix(uF2.y,1.,pow(clamp(uF2.x/(q*uC.z),0.,1.),.6))*S(0.,.12,uu)*S(1.,.55,uu);
  if(uMask>0.){vec4 W=way(clamp(p,vec2(0.),R));vec2 h=min(W.xy,R-W.xy)+7.;vE=-min(h.x,h.y);vK*=mix(1.,S(3.9,5.3,length(p-uC.xy)/uC.z),uMask);}      // 紙還在往洞裡鑽，線不能蓋在它前面
  vR=q;vU=uu*(bit?.35:2.2+3.*c.y);vec2 n=L>1e-5?vec2(-v.y,v.x)/L:vec2(0.,1.);float e=need+uPx;vX=s*e;vH=need;gl_Position=vec4((p+n*s*e)/R*2.-1.,0.,1.);gl_Position.y=-gl_Position.y;}`;
const F = `in float vX,vH,vK,vU,vE,vR;flat in vec2 vI;uniform float uHot,uInk;out vec4 o;
void main(){float k=S(vH+uPx*.7,vH-uPx*.7,abs(vX))*vK*S(2.,14.,vE);if(k<.003)discard;
  k*=.12+1.05*S(.22,.80,n2(vec2(vU,vI.x))*.7+n2(vec2(vU*4.3,vI.x+9.))*.3);      // 毛有粗有細，有的地方斷掉
  o=vec4((uInk>.5?vec3(.90,.88,.85):mix(vec3(.93,.915,.875),vec3(1.,.80,.46),uHot*S(16.,4.,vR)))*min(k,1.),1.);}`;
const POW = 1.4, POW2 = 1.9;                       // 越近快多少：換頁遠近都快；平常遠的慢慢走，到洞邊才衝
export class Fibres {
  constructor(kit) { this.kit = kit; this.P = new Prog(kit.gl, '紙毛', F, V); }
  get ready() { return this.P.ready; }
  // 流到第幾秒了：紙一開始滑就開始流，越流越快，快塌縮的時候再加速，一口氣全部進去
  static clock(s, far) { const x = Math.max(0, s - SLIP + .06), e = Math.max(0, (s - FULL + .16) / (FALL + .16)); return x * .9 + x * x * .75 + (far + .3) * e ** 4; }
  #use(h, M0, A, pow, wind) { return this.P.use(this.kit).set('uC', h.x, h.y, Math.max(h.M, .5), h.inc).set('uTl', Math.cos(h.tilt), Math.sin(h.tilt), A, wind).set('uPw', pow, near(M0)); }
  #go(n, dark) { const gl = this.kit.gl; gl.bindVertexArray(null); gl.enable(gl.BLEND); gl.blendFunc(dark ? gl.ZERO : gl.ONE, gl.ONE_MINUS_SRC_COLOR); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (SEG + 1), n); gl.disable(gl.BLEND); }
  // s：第幾秒；h：洞 {x, y, M, inc, tilt}；M0：洞本來多大；trip：路線；map：紙往哪走的那張小圖
  draw(s, h, M0, trip, map, fall) {
    const amp = ss(SLIP, SLIP + .16, s); if (amp <= 0) return; const n = Math.round(N * mix(.4, 1, ss(SLIP + .08, GONE - .1, s))), { kit } = this,      // 紙還在的時候大多被蓋住，先畫四成，紙走多少補多少。跟皺褶圖錯開一格，不要擠在同一格
      was = new Float32Array(WAS * 2), [X, Y] = trip.where(s), dt = .012, big = ss(4, 14, M0), A = 4700 * RUSH, far = Math.pow(kit.R[1] * 1.05, POW) / POW / A, at = s => Fibres.clock(s, far), rate = (at(s) - at(s - dt)) / dt;
    for (let i = 0; i < WAS; i++) { const [a, b] = trip.where(s - i * .035); was.set([a + h.x - X, b + h.y - Y], i * 2); }
    this.#use(h, M0, A, POW, TWIST * (1 - .3 * fall)).tex('uMp', map).set('uF', at(s), .042 * Math.min(mix(1, rate, .5), 5), 1.5 * amp * Math.pow(M0 / 14.2, .22) / (1 + mix(.09, .05, big) * Math.min(rate, 40)), at(FULL - .12)).set('uNum', n).set('uF2', 40 + 3.5 * M0, mix(.58, .34, big)).set('uFar', far, .16, 1, mix(2.4, 1.9, big)).set('uMask', 1 - ss(GONE - .14, GONE + .04, s)).set('uHot', ss(FULL - .2, FULL + FALL * .8, s)).set('uInk', 0).arr('uWas', 2, was);
    this.#go(n);
  }
  // 平常：t 是流了幾秒（換頁一按下去就越走越快），amp 是多濃
  lint(t, h, M0, amp, gust = 0) {
    if (amp <= .01) return; const A = 14000 * PULL, far = Math.pow(this.kit.R[1] * .95, POW2) / POW2 / A, was = new Float32Array(WAS * 2); for (let i = 0; i < WAS; i++) was.set([h.x, h.y], i * 2);
    this.#use(h, M0, A, POW2, TWIST).set('uF', t, .16 * (1 + gust), amp, 1e9).set('uNum', N).set('uF2', 160, .62).set('uFar', far, .10, 1.5, 1.2).set('uMask', 0).set('uHot', 0).set('uInk', 1).arr('uWas', 2, was);
    this.#go(Math.round(LINT * Math.sqrt(PULL)), true);
  }
}
