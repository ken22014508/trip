// 毛絲：畫面上所有的墨都是它。一根是一串點 (x, y, 半寬, 墨量)，畫成一條會彎會被拉長的細帶子。
// 字、手指畫的、被抽走的墨都用同一支程式畫，所以是同一種墨。點和點之間補成平滑的曲線，再照流的方向搬到現在的位置：
// 拉長的時候變細但不變淡，就成了黑絲。
import { Prog, texture, ss } from './kit.js';
import { PATH } from './trip.js';
import { WOUND } from './pull.js';
export const WIDE = 512, SUB = 3;
// 被吸走的時候，紙上的一點會跑到哪裡。S 是已經吸掉多少（距離的平方）。離洞近的那一端拉得比較用力，所以一根毛會被越扯越長；
// 流也不是一整片：同一條流線上的墨一起走，隔壁那條快一點或慢一點，所以一筆會被梳成一縷一縷、連著不斷。z 就是「在哪一條流線上」
export const FLOW = WOUND + PATH + `
uniform vec4 uHole,uSm[6];uniform vec4 uSuck;vec2 how=vec2(1.);      // 洞：x、y、半徑、轉的方向和多緊｜吸掉多少、散得多開、晃動、小字已經被扯走了（1 就從扯到的地方掀起來，不從原位）
// how：這一根散多開、扯多少。平常時鐘的數字散得少、扯得少，邊緣才不會起波（見 main.js 的 draw）
// uSm：手指剛撥過的幾個地方（x、y、往哪邊撥），還濕的墨會跟著歪過去，再慢慢回來
vec2 flow(vec2 p,float k){for(int i=0;i<6;i++){vec4 m=uSm[i];if(m.z!=0.||m.w!=0.){vec2 e=p-m.xy;p+=m.zw*exp(-dot(e,e)/170.)*(.55+.9*k);}}
  vec2 d=p-uHole.xy;float r0=length(d)+1e-3;if(uSuck.x<=0.)return p;float an=atan(d.y,d.x)+uHole.w*log(r0),z=n2(vec2(cos(an),sin(an))*2.3+9.)*.45+n2(vec2(cos(an),sin(an))*7.+r0*.004+40.)*.35+n2(p*.012+7.)*.20,s=uSuck.x*how.y*pow(300./max(r0,70.),uSuck.z)*mix(1.,.05+1.75*z+.16*k,how.x),q=r0*r0-s,m=uHole.z*.55;
  // 換頁：洞在走，一段一段跟著算；一旦進了洞就跟著洞走，不會再跑出來
  if(uPn>0.){float got;vec2 e=carry(p,s/uSuck.x,uHole.w,uHole.z*.62,uHole.z+30.,got);return got>0.?uHole.xy:e;}
  float r=sqrt(max(q,m*m*.2)),a=uHole.w*(wound(max(r,uHole.z*.6),uHole.z+30.)-wound(r0,uHole.z+30.));float c=cos(a),w=sin(a);return uHole.xy+vec2(c*d.x-w*d.y,w*d.x+c*d.y)/r0*r;}`;
const V = FLOW + `
uniform highp sampler2D uPt,uQt,uKt;uniform float uUp;uniform float uHalo,uGrow,uPullOut;uniform vec3 uKeep;out float vX,vH,vL;flat out vec2 vT;flat out float vA;
vec4 P(int i){vec4 a=texelFetch(uPt,ivec2(i%${WIDE},i/${WIDE}),0);a.y-=uUp;return a;}      // uUp：頁面捲了多少
vec2 cat(vec2 a,vec2 b,vec2 c,vec2 d,float t){return .5*(2.*b+(c-a)*t+(2.*a-5.*b+4.*c-d)*t*t+(3.*b-a-3.*c+d)*t*t*t);}
// 換頁：像拆毛線。每一根毛從靠近洞的那一端被抽出去，後面的順著自己原來的樣子跟上，離開字以後沿著流線越走越快，所以越拉越細
// kt：這一根從第幾點開始、有幾點、從哪一頭抽（正的是開頭；整數是哪一種，零頭是晚多少才開始）、兩點隔多遠
// 三種墨走法不一樣。1 粗的筆畫：墨重，黏得牢，整條像麻繩一樣被扯走，一個字接一個字。2 中的字：被梳成一縷一縷。
// 3 小字：太輕了，整個字像一小片紙灰被掀起來，邊翻邊飛（這時候 kt 是字的中心、3 加晚多少、亂數）
vec2 along(float f,vec4 k){float e=clamp(f,k.x,k.x+k.y-1.);int i=int(min(floor(e),k.x+k.y-2.));float u=e-float(i);vec4 b=P(i),c=P(i+1),a=P(i-1),d=P(i+2);if(a.z<0.)a.xy=2.*b.xy-c.xy;if(d.z<0.)d.xy=2.*c.xy-b.xy;return cat(a.xy,b.xy,c.xy,d.xy,u);}
vec2 unravel(float f,vec4 k,float seed,out float gone){
  float lead=k.z>0.?k.x:k.x+k.y-1.,a=abs(f-lead)*k.w,kd=floor(abs(k.z));vec2 p0=P(int(lead)).xy;float x=uPullOut-fract(abs(k.z))-(kd<1.5?.045:.26)*seed,L=x>0.?2300.*pow(x,1.8):0.,s=a-L;gone=0.;
  if(s>=0.)return flow(along(lead+sign(k.z)*s/k.w,k),seed);
  gone=min(-s/20.,1.);vec2 e=flow(p0,seed)-uHole.xy;float R1=max(length(e),1e-3),r=max(R1+s*(1.-s/80.),uHole.z*.4),an=uHole.w*(wound(max(r,uHole.z*.6),uHole.z+30.)-wound(R1,uHole.z+30.)),c=cos(an),w=sin(an);return uHole.xy+vec2(c*e.x-w*e.y,w*e.x+c*e.y)/R1*r;}
// 小字：整個字一起走。先被掀起一角，翻面，越靠近洞越被拉成細長一條
vec2 flake(vec2 p,vec4 k){
  float x=uPullOut-fract(k.z);if(x<=0.)return p;vec2 c=k.xy-uHole.xy,o=p-k.xy;float r0=length(c)+.01,L=1900.*pow(x,1.75),m=uHole.z*.4,r=max(r0-L,m),an=uHole.w*(wound(max(r,uHole.z),uHole.z+30.)-wound(r0,uHole.z+30.)),cs=cos(an),sn=sin(an);
  float lift=S(0.,60.,L),tw=(k.w-.5)*9.*lift*(.5+L/240.),fl=cos(L*(.020+.016*fract(k.w*7.))+0.);vec2 u=vec2(cs*c.x-sn*c.y,sn*c.x+cs*c.y)/r0,v=vec2(-u.y,u.x);
  float ct=cos(tw),st=sin(tw);o=vec2(ct*o.x-st*o.y,st*o.x+ct*o.y);float ax=k.w*6.28;vec2 q=vec2(cos(ax),sin(ax));o+=q*dot(o,q)*(mix(1.,fl,lift)-1.);
  float near=S(uHole.z*4.5,uHole.z,r);o=u*dot(o,u)*(1.+1.6*near)+v*dot(o,v)*(1.-.72*near);return uHole.xy+u*r+o*mix(1.,.86,lift);}
void main(){
  int i=gl_InstanceID+1;vec4 a=P(i-1),b=P(i),c=P(i+1),d=P(i+2),q=texelFetch(uQt,ivec2(i%${WIDE},i/${WIDE}),0);gl_Position=vec4(0.,0.,3.,1.);vX=0.;vH=1.;vL=0.;vT=vec2(0.);vA=uHalo;
  if(b.z<0.||c.z<0.)return;how=q.x<=uKeep.x?uKeep.yz:vec2(uSuck.y,1.);if(a.z<0.)a.xy=2.*b.xy-c.xy;if(d.z<0.)d.xy=2.*c.xy-b.xy;
  float u=float(gl_VertexID/2)/${SUB}.,s=gl_VertexID%2==0?-1.:1.,k=n2(vec2(q.x*7.31+q.y*1.6,q.x*3.7+3.))*.72+h1(q.x*13.+q.y*57.)*.28;
  vec2 p0=cat(a.xy,b.xy,c.xy,d.xy,u-.03),p1=cat(a.xy,b.xy,c.xy,d.xy,u+.03),f0,f1;float gone=0.;vec4 kt=vec4(0.);if(uPullOut>0.){kt=texelFetch(uKt,ivec2(i%${WIDE},i/${WIDE}),0);if(kt.z>=3.){kt.y-=uUp;if(uSuck.w>.5){kt.xy=flow(kt.xy,.5);p0=flow(p0,k);p1=flow(p1,k);}f0=flake(p0,kt);f1=flake(p1,kt);}else{float f=float(i)+u;f0=unravel(f-.03,kt,k,gone);f1=unravel(f+.03,kt,k,gone);}}else{f0=flow(p0,k);f1=flow(p1,k);}
  vec2 t=f1-f0;float L=length(t),st=L/max(length(p1-p0),1e-4);if(kt.z>=3.)st=max(st,.8);float w=mix(b.z,c.z,u)*uGrow/sqrt(clamp(st,.25,60.));if(q.x<=uKeep.x)w*=1.+1.1*gone;      // 時鐘是細筆，被扯出去的那一段補厚一點，才有份量
  float need=max(w,uPx*.55);vL=mix(mix(b.w,c.w,u),1.,gone*.7)*min(1.,w/need*1.35);w=need;vec2 n=L>1e-5?vec2(-t.y,t.x)/L:vec2(0.,1.);
  // 換頁中，粗筆畫裡面那幾根毛的暈一定被外圈的蓋住，不用畫，省很多重疊
  float kc=floor(abs(kt.z));if((kc==1.&&abs(q.y)<.62)||(kc==2.&&abs(q.y)<.30))vA=0.;
  float e=w+vA+uPx;vX=s*e;vH=w;vT=q.zw;vec2 p=(f0+f1)*.5+n*s*e;gl_Position=vec4(p/R*2.-1.,0.,1.);}`;
// 紅＝墨量（重疊取最多）、綠＝暈的範圍、藍＝墨量×濃淡、透明度＝留白的字（濃淡給負的那幾筆：寫在黑墨上，墨避開，露出紙）
const F = `in float vX,vH,vL;flat in vec2 vT;flat in float vA;uniform float uRag;out vec4 o;
void main(){float x=abs(vX),q=x/vH,c=S(vH+uPx*.7,vH-uPx*.7,x)*(1.-uRag*q*q),l=vL*c;if(vT.y<0.){o=vec4(0.,0.,0.,l);return;}o=vec4(l,vA>0.?vL*S(vA,0.,x-vH*.6):0.,l*vT.y,0.);}`;
const NIL = new Float32Array(24);
export class Strands {
  constructor(kit) { this.kit = kit; this.P = new Prog(kit.gl, '毛絲', F, V); }
  get ready() { return this.P.ready; }
  // 一批點交給顯示卡。p、q 各四個數字一點，n 幾點；same 給上次的，就只更新內容
  load(p, q, n, same, k) {
    const gl = this.kit.gl, h = Math.max(1, Math.ceil(n / WIDE)); let s = same; if (!s || s.h < h) { if (s) { gl.deleteTexture(s.p); gl.deleteTexture(s.q); s.k && gl.deleteTexture(s.k); } s = { h, k: k ? texture(gl, 'rgba32f', WIDE, h) : null, p: texture(gl, 'rgba32f', WIDE, h), q: texture(gl, 'rgba32f', WIDE, h) }; }
    s.n = n; gl.activeTexture(gl.TEXTURE0 + 15); for (const [t, d] of [[s.p, p], [s.q, q], [s.k, k]]) if (d) { gl.bindTexture(gl.TEXTURE_2D, t); const f = Math.floor(n / WIDE), r = n - f * WIDE; if (f) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDE, f, gl.RGBA, gl.FLOAT, d, 0); if (r) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, f, r, 1, gl.RGBA, gl.FLOAT, d, f * WIDE * 4); } return s;
  }
  // 每一根從哪一頭抽：靠近洞 (x, y) 的那一頭。kin[第幾筆]＝{ k: 哪一種, at: 晚多少, x, y: 字的中心, q: 亂數 }
  // 時鐘的 0 和 8 頭尾碰在一起，一律從落筆的那一頭抽，才會是撕開，不是整個字一起變細
  static ends(P, Q, n, x, y, kin) {
    const K = new Float32Array(n * 4); let a = -1;
    for (let i = 0; i < n; i++) {
      if (P[i * 4 + 2] >= 0) { if (a < 0) a = i; continue; } if (a < 0) continue; const w = kin[Q[a * 4]], m = i - a, r = j => Math.hypot(P[j * 4] - x, P[j * 4 + 1] - y); let L = 0; for (let j = a + 1; j < i; j++) L += Math.hypot(P[j * 4] - P[j * 4 - 4], P[j * 4 + 1] - P[j * 4 - 3]);
      const ring = w.k === 1 && w.r && Math.hypot(P[a * 4] - P[i * 4 - 4], P[a * 4 + 1] - P[i * 4 - 3]) < 17, z = ring || r(a) <= r(i - 1) ? 1 : -1, at = Math.min(.99, w.at + (w.k === 2 ? .31 * ss(130, 640, Math.min(r(a), r(i - 1))) : 0)), v = w.k === 3 ? [w.x, w.y, 3 + at, w.q] : [a, m, z * (w.k + at), Math.max(L / Math.max(m - 1, 1), .05)]; for (let j = a; j < i; j++) K.set(v, j * 4); a = -1;
    } return K;
  }
  // 畫到一張圖上。out：換頁時抽出去多少（0 到 1）。hole：[x, y, 半徑, 轉多緊]，suck：[吸掉多少, 散多開, 晃, 小字已經被扯走]，keep：[前幾筆是時鐘, 它們散多開, 扯幾成]
  draw(to, sets, { hole = [0, 0, 1, 0], suck = [0, 0, 0, 0], out = 0, smear = null, rag = .3, halo = 3, grow = 1, clear = true, trip = null, eat = null, keep = [0, 1, 1], up = 0 } = {}) {
    const { kit } = this, gl = kit.gl, P = this.P.use(kit, to); if (clear) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } gl.bindVertexArray(null);
    gl.enable(gl.BLEND); gl.blendEquationSeparate(gl.MAX, gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); P.set('uHole', ...hole).set('uSuck', ...suck).set('uKeep', ...keep).set('uUp', up).set('uHalo', halo).set('uGrow', grow).set('uRag', rag).arr('uSm', 4, smear || NIL).set('uPn', trip ? 1 : 0); if (trip) { P.arr('uPa', 4, trip.pi); P.arr('uPs', 1, eat); } const unit = P.unit;
    for (const s of sets) if (s && s.n > 2) { P.unit = unit; P.set('uGrow', grow * (s.grow ?? 1)); P.tex('uPt', s.p).tex('uQt', s.q).tex('uKt', s.k || s.q).set('uPullOut', s.k ? out : 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (SUB + 1), s.n - 2); }
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
  }
}
