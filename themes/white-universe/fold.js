// 摺紙頁：一整張紙，一格一道摺痕，不裂開。這裡做三件事：
//   1. 摺痕圖（Creases）：每一格往哪邊斜、摺線哪裡磨白哪裡暗、哪裡被撕開，算一次存成一張圖，world.js 照著它打光。
//   2. 整頁存起來（Fold.fill）：紙、字、摺痕都不會動，畫一次存著，捲動只補新露出來的那幾條。每一格真的要算的只剩洞那一小塊（pit）。
//   3. 按下去（press）：那一格往下陷，兩邊的摺線跟著下去，隔壁兩格斜過來，放開彈回來。
import { Prog, fbo, clamp } from './kit.js';
import { BENT, OVER, overs } from './world.js';
import { LAY } from './paper.js';

/* ───── 一頁怎麼摺 ───── */
// list：每一格 { x, y, w, h, tok, go }；cuts：直的摺線 { x, y0, y1 }；lines：另外要加的橫摺線。top 到 bottom 是這張紙從哪到哪
// 同一排的幾格（更多的四格）中間是直的摺線。回傳一條一條的：從哪到哪、往哪邊斜、裡面有哪幾格
export function bands(list, { cuts = [], lines = [], top = -60, bottom, W }) {
  const B = []; for (const q of [...list].sort((a, b) => a.y - b.y || a.x - b.x)) { const o = B[B.length - 1]; if (o && Math.min(o.y1, q.y + q.h) - Math.max(o.y0, q.y) > Math.min(o.y1 - o.y0, q.h) * .5) { o.C.push(q); o.y1 = Math.max(o.y1, q.y + q.h); } else B.push({ y0: q.y, y1: q.y + q.h, C: [q] }); }
  for (const y of lines) B.push({ y0: y, y1: y, C: [] }); B.sort((a, b) => a.y0 - b.y0); if (B.length && list.length && B[0].C.length) B[0].y0 = top; else B.unshift({ y0: top, y1: top, C: [] });
  B.forEach((b, i) => { b.i = i; b.y1 = B[i + 1]?.y0 ?? bottom; const tok = b.C[0]?.tok || []; b.s = (i % 2 ? 1 : -1) * (tok.includes('done') ? .20 : .15); b.C.sort((a, c) => a.x - c.x); b.X = b.C.slice(1).map((q, j) => { const p = b.C[j]; return [(p.x + p.w + q.x) / 2, b.y0, b.y1, .10]; }).concat(cuts.filter(c => c.y1 > b.y0 && c.y0 < b.y1).map(c => [c.x, c.y0, c.y1, .07])).slice(0, 4);
    // 去不了：從中間撕開。很緊：上緣的摺線從右邊開始裂
    b.R = []; if (tok.includes('lost')) { const m = (b.y0 + b.y1) / 2; b.R.push([W * .748, b.y0 - 2, W * .715, m, 9, 7], [W * .715, m, W * .738, b.y1 + 1, 7, 5]); } if (tok.includes('tight') && i) b.R.push([W + 8, b.y0 + 1, W * .54, b.y0, 13, 3], [W * .54, b.y0, W * .33, b.y0 + 1, 3, .3]); });
  return B.filter(b => b.y1 > b.y0);
}
const MAP = `in vec2 vUv;out vec4 o;uniform vec2 uMb;uniform vec4 uY;uniform float uS;uniform vec4 uX[4],uTe[4];uniform vec2 uTw[4];      // uMb：這張圖從哪裡開始、多高　uY：上下兩道摺線在哪、各是第幾道　uS：往哪邊斜　uX：直的摺線　uTe uTw：撕開的兩頭、各多寬
float zig(float x,float k){return (n2(vec2(x*.021+k*7.,k*3.))-.5)*1.5+(n2(vec2(x*.13,k*5.+9.))-.5)*.8;}
// 回傳離縫邊多遠（裡面是負的）、在縫的哪一邊
vec2 rips(vec2 q){float m=1e3,sd=0.;for(int i=0;i<4;i++){vec2 w=uTw[i];if(w.x+w.y<=0.)continue;vec2 a=uTe[i].xy,b=uTe[i].zw-a,p=q-a;float t=dot(p,b)/dot(b,b),l=length(b);vec2 nn=vec2(-b.y,b.x)/l;float u=t*l,j=(n2(vec2(u*.045,float(i)*9.+2.))-.5)*7.+(n2(vec2(u*.21,float(i)*5.))-.5)*2.6+(n2(vec2(u*.9,float(i)*3.))-.5)*1.1,s=dot(p,nn)-j*S(-.02,.06,t),wd=mix(w.x,w.y,clamp(t,0.,1.))*.5*(.75+.5*n2(vec2(u*.07,4.)));float d=max(abs(s)-wd,max(-t,t-1.)*l);if(d<m){m=d;sd=s;}}return vec2(m,sd);}
void main(){vec2 q=vec2(vUv.x*R.x,uMb.x+vUv.y*uMb.y),sl=vec2(0.);float a=q.y-uY.x-zig(q.x,uY.z),b=uY.y+zig(q.x,uY.w)-q.y,e=min(a,b),wt=0.,dk=0.;if(a<0.||b<=0.)discard;
  // 靠近摺線斜得多，中間慢慢攤平。凸的那一道磨白，凹的那一道暗
  bool up=a<b;float id=up?uY.z:uY.w;sl.y=uS*(.62+.38*exp(-e/12.))*S(0.,1.6,e);if(uS!=0.){float r=n2(vec2(q.x*.35,id*13.))*.6+n2(vec2(q.x*1.3,id*7.))*.4;if(up==(uS<0.))wt=exp(-e*e/.7)*S(.25,.65,r);else dk=exp(-e/1.1)*.55+exp(-e/7.)*.16;}
  for(int i=0;i<4;i++){vec4 f=uX[i];if(f.w<=0.||q.y<f.y||q.y>f.z)continue;float d=q.x-f.x-zig(q.y,float(i)+30.),g=abs(d);sl.x+=sign(d)*f.w*(.35+.65*exp(-g/16.))*S(0.,1.6,g)*S(60.,20.,g*step(f.w,.08));dk=max(dk,exp(-g/1.1)*.45+exp(-g/7.)*.10);}
  vec2 r=rips(q);float fb=S(2.6,1.4,r.x),in_=S(.6,-.6,r.x);dk=max(dk,1.-(1.-dk)*(1.-.34*exp(-max(r.x,0.)/5.)*step(0.,r.y)*S(-.2,1.2,r.x)));
  o=vec4(.5+sl,max(min(wt,1.)*.44,fb),max(min(dk,.6),in_));}`;
export class Creases {
  constructor(kit, P) { this.kit = kit; this.P = P; this.t = null; }
  // B：bands 排好的。top、high：圖從哪裡到哪裡；w、h：幾個像素；off：這張圖是上層的，位置要加多少
  draw(B, top, high, w, h, off = 0) {
    const { kit } = this, gl = kit.gl, k = h / high; if (this.f?.w !== w || this.f.h !== h) { this.f?.gone(); this.f = fbo(gl, 'rgba8', w, h); this.t = this.f.t; } const P = this.P.use(kit, this.f); gl.disable(gl.SCISSOR_TEST); gl.clearColor(.5, .5, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST); P.set('uMb', top, high);
    for (const b of B) { const y0 = b.y0 + off, y1 = b.y1 + off, a = clamp(Math.floor((y0 - 4 - top) * k), 0, h), c = clamp(Math.ceil((y1 + 4 - top) * k), 0, h); if (c <= a) continue; gl.scissor(0, a, w, c - a); const X = new Float32Array(16), E = new Float32Array(16), V = new Float32Array(8); b.X.forEach((q, i) => X.set([q[0], q[1] + off, q[2] + off, q[3]], i * 4));
      [B[b.i - 1], b, B[b.i + 1]].flatMap(q => q?.R || []).slice(0, 4).forEach((q, i) => { E.set([q[0], q[1] + off, q[2], q[3] + off], i * 4); V.set([q[4], q[5]], i * 2); }); P.set('uY', y0, y1, b.i, b.i + 1).set('uS', b.s).arr('uX', 4, X).arr('uTe', 4, E).arr('uTw', 2, V).full(); }
    gl.disable(gl.SCISSOR_TEST);
  }
  gone() { this.f?.gone(); this.f = this.t = null; }
}

/* ───── 合起來 ───── */
// 存好的那一頁、洞那一小塊、擺在紙上的幾塊、上層的紙。按下去的那一格在這裡陷下去
const F = LAY + BENT + OVER + `in vec2 vUv;out vec4 o;uniform sampler2D uT,uPi;uniform vec4 uPb;uniform vec3 uCa;uniform float uDi;      // uPb：洞那一塊在螢幕上哪裡、多大　uCa：存的那張圖多高、頁面捲了多少、有沒有洞　uDi：後面暗多少
void main(){vec2 p=vUv*R;if(uBx[1].z>0.){vec2 q=lift_(p,1);float e=edge_(q,uBx[1]);if(e>1.5+uPx&&(uBx[2].z<=0.||edge_(lift_(p,2),uBx[2])<-60.)){o=vec4(show(leaf_(1,q,e),gl_FragCoord.xy),1.);return;}}
  vec2 q=p;vec4 dn=vec4(0.);if(uNc.x!=0.&&uNc.w<.5){dn=dent(p+vec2(0.,uCa.y));q.y-=.46*dn.z;}
  vec2 u=(q-uPb.xy)/uPb.zw;vec3 col=uCa.z>0.&&u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.?textureLod(uPi,u,0.).rgb:textureLod(uT,vec2(q.x/R.x,(q.y+uCa.y)/uCa.x),0.).rgb;col=unpack(col);if(dn.z!=0.)col*=dentlit(dn);
  if(uRk.x>0.)col=raft_(0,q,col);col*=1.-uDi;
  for(int i=0;i<2;i++)if(uBx[i].z>0.){vec2 q=lift_(p,i);float e=edge_(q,uBx[i]),w=clamp(fwidth(q.x)+fwidth(q.y),uPx,3.)*.6;vec2 z=q-vec2(1.,-4.);float s=edge_(z,uBx[i]);col*=1.-(i==1?.46:.26)*exp(min(s,0.)/(i==1?22.:8.));if(e>-w)col=mix(col,leaf_(i,q,e),S(-w,w,e));}
  if(uBx[2].z>0.)col=raft_(2,lift_(p,2),col);o=vec4(show(col,gl_FragCoord.xy),1.);}`;
const SINK = 6.5;                                  // 按下去陷多深
export class Fold {
  constructor(kit, world) { this.kit = kit; this.world = world; const gl = kit.gl; this.M = new Prog(gl, '摺痕', MAP); this.P = new Prog(gl, '摺紙合起來', F); this.a = this.b = 0; this.way = 1; this.d = 0; this.v = 0; this.to = 0; this.cell = null; }
  get ready() { return this.M.ready && this.P.ready; }
  map() { return new Creases(this.kit, this.M); }

  /* ----- 存起來的那一頁 ----- */
  // 圖比畫面高一點，像輪子一樣繞著用：頁面上第幾列就放在第幾列除以圖高的餘數
  size() { const { kit } = this, most = kit.most, h = Math.min(most, Math.round(kit.h * 1.6)), key = kit.w + 'x' + kit.h; if (this.key === key) return; this.key = key; this.T?.gone(); this.H?.gone(); this.T = fbo(kit.gl, 'rgba8', kit.w, h, { wrap: kit.gl.REPEAT }); this.H = null; this.a = this.b = 0; }
  stale() { this.a = this.b = 0; }
  get k() { return this.kit.h / this.kit.R[1]; }
  // 看得到的先補齊，再往捲的方向先多畫一點。state(up) 給捲到 up 時整頁的數值；end 是頁面多高；more 是這一格最多先畫幾列。回傳還有沒有沒畫完的
  fill(up, state, end, more) {
    this.size(); const { kit, T } = this, a = Math.round(up * this.k), b = a + kit.h, last = Math.max(b, Math.ceil(end * this.k)); if (this.up !== a) { this.way = a >= (this.up ?? a) ? 1 : -1; this.up = a; } if (this.b <= a || this.a >= b) this.a = this.b = a; this.drawn = 0;
    if (a < this.a) { this.strip(a, this.a, state); this.a = a; if (this.b - a > T.h) this.b = a + T.h; } if (b > this.b) { this.strip(this.b, b, state); this.b = b; if (b - this.a > T.h) this.a = b - T.h; }
    const spare = T.h - kit.h, down = Math.min(last, b + spare * (this.way > 0 ? .8 : .2) | 0), top = Math.max(0, a - spare * (this.way > 0 ? .2 : .8) | 0); let left = Math.floor(this.drawn ? Math.min(more, kit.h * .06) : more);
    for (const w of [this.way, -this.way]) { const n = Math.min(left, w > 0 ? down - this.b : this.a - top); if (n <= 0) continue; left -= n; if (w > 0) { this.strip(this.b, this.b + n, state); this.b += n; this.a = Math.max(this.a, this.b - T.h); } else { this.strip(this.a - n, this.a, state); this.a -= n; this.b = Math.min(this.b, this.a + T.h); } }
    return this.b < down || this.a > top;
  }
  strip(a, b, state) { const { kit, T } = this, gl = kit.gl; this.drawn += b - a; while (a < b) { const y = ((a % T.h) + T.h) % T.h, n = Math.min(b - a, kit.h, T.h - y), s = state(a / this.k); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y, kit.w, n); this.world.draw(s, T, [0, y]); gl.disable(gl.SCISSOR_TEST); a += n; } }
  // 洞那一小塊：r 是多大（單位）。看不到就不畫
  pit(s, x, y, r) {
    const { kit } = this, k = this.k, n = Math.ceil(r * 2 * k), x0 = Math.max(0, Math.floor((x - r) * k)), y0 = Math.max(0, Math.floor((y - r) * k)), x1 = Math.min(kit.w, Math.floor((x - r) * k) + n), y1 = Math.min(kit.h, Math.floor((y - r) * k) + n); if (x1 <= x0 || y1 <= y0) { this.box = null; return; }
    if (this.H?.w !== n) { this.H?.gone(); this.H = fbo(kit.gl, 'rgba8', n, n); } const gl = kit.gl, bx = Math.floor((x - r) * k), by = Math.floor((y - r) * k); this.box = [bx / k, by / k, n / k, n / k]; gl.enable(gl.SCISSOR_TEST); gl.scissor(x0 - bx, y0 - by, x1 - x0, y1 - y0); this.world.draw(s, this.H, [-bx, -by]); gl.disable(gl.SCISSOR_TEST);
  }
  show(s) { const { kit } = this, h = s.hole, b = this.box; overs(this.P.use(kit), s).tex('uGeo', s.geo).tex('uT', this.T).tex('uPi', b ? this.H : s.none).set('uPb', ...(b || [0, 0, 1, 1])).set('uCa', this.T.h / this.k, this.up / this.k, b ? 1 : 0).set('uDi', s.away[1]).set('uC', h.x, h.y, h.M, h.inc).full(); }

  /* ----- 按下去 ----- */
  // B：這張紙怎麼摺的；y 是紙上的位置；sheet：1 是面板。按的不是按鈕就只陷一點點
  press(B, x, y, sheet = 0) {
    const i = B?.findIndex(b => y >= b.y0 && y < b.y1) ?? -1, b = B?.[i], W = this.kit.R[0]; if (!b) return false; const far = 1e5; let j = 0; while (j < b.C.length - 1 && x > b.X[j][0]) j++; const l = j ? b.X[j - 1][0] : -far, r = j < b.C.length - 1 ? b.X[j][0] : far, q = b.C[j];
    this.cell = { a: [B[i - 1] ? Math.max(B[i - 1].y0, b.y0 - 150) : b.y0 - 60, b.y0, b.y1, B[i + 1] ? Math.min(B[i + 1].y1, b.y1 + 150) : b.y1 + 60], b: [j > 1 ? b.X[j - 2][0] : j ? 0 : -2 * far, l, r, j < b.C.length - 2 ? b.X[j + 1][0] : r === far ? 2 * far : W], f: [clamp(x, 0, W), y], sheet }; this.to = q?.go && !q.off ? SINK : SINK * .3; return true;
  }
  let() { this.to = 0; }
  drop() { this.to = this.d = this.v = 0; this.cell = null; }
  get busy() { return !!this.cell; }
  step(dt, calm) { if (!this.cell) return; const n = Math.max(1, Math.ceil(dt / .009)), h = dt / n, w = this.to ? 26 : 19, c = calm ? 2 * w : this.to ? 26 : 7.5; for (let i = 0; i < n; i++) { this.v += ((this.to - this.d) * w * w - this.v * c) * h; this.d += this.v * h; } if (!this.to && Math.abs(this.d) + Math.abs(this.v) * .05 < .03) this.drop(); }
  get dent() { const c = this.cell; return c && this.d ? { a: c.a, b: c.b, c: [this.d, ...c.f, c.sheet] } : null; }
}
