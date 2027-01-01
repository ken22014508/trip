// 碎紙頁：整張紙裂成一塊一塊，每一塊是有厚度的紙（上面是紙、底下是黑釉），縫裡看得到底下的黑宇宙，白線一直往洞流。
// 跟「現在」是同一張紙：還沒裂開的時候一塊一塊剛好拼滿，看起來就是完整的紙；o 從 0 到 1 就是裂開。
//
// 一塊一塊是真的立體的，直接交給顯示卡畫，不用一格一格去探。順暢靠兩件事：
//   1. 影子先算好存起來（light）：從光的方向看一次誰比較高，再算每一塊紙上哪裡照不到光。沒有東西動就不重算，動了也只重算那附近。
//   2. 先畫紙再畫黑宇宙，黑宇宙只算縫裡看得到的那幾個像素。
//
// 高度 z 往上是朝著眼睛。眼睛從下面斜斜看，所以高的東西在螢幕上會往上移 K 倍，看得到朝下的那一面側邊。
// 位置一律是頁面上的位置（單位見 kit.js）。固定在螢幕上的（分頁列）放在頁面下面多出來的一段，fy 是差多少。
import { Prog, fbo, texture, rnd, clamp, mix, ss, sat } from './kit.js';
import { TILE, SLOPE, LAY } from './paper.js';
import { BENT, OVER, overs } from './world.js';
import { TWIST, WOUND, near, wound } from './pull.js';
const TH = 13, K = .46, W = 512, ROWS = 4, PAD = 40, LUM = 1.5, FAR = 400, GOLD = 6;      // 紙多厚、看得多斜、一列資料放幾塊、影子圖外面多留多少、光的圖一單位幾點
const LX = -.376 / .776 * .92, LY = -.507 / .776 * .92, TAU = Math.PI * 2;
const HOLE = 5.2, NOW = performance.now.bind(performance);

/* ───── 每一種東西平常的姿勢 ───── */
// z 多高、tx ty 往哪邊斜、gold 描金、dim 暗幾成、flip 黑釉那面朝上
const POSE = {
  head: { z: 3, tx: .03, ty: -.02 }, day: { z: 0, tx: .04, ty: .03 }, black: { z: 15, flip: 1 }, time: { z: -1, tx: .05, ty: -.03 }, stop: { tx: .010, ty: .02 },
  now: { z: 20, gold: 1 }, done: { z: -9, dim: .12 }, fix: { z: 4 }, tight: { z: 8, lean: 1 }, opt: { z: -4 }, skip: { z: -17, dim: .16, tx: -.02 }, lost: { z: -3, dim: .05 },
  left: { z: -2, tx: -.10, ty: .02, dim: .05 }, right: { z: -15, tx: -.05, ty: .12, ox: 3, oy: 3, dim: .09 }, plain: { z: 1, tx: .008, ty: -.02 }, sec: { z: 9, tx: -.03, ty: -.04 }, tab: { z: 0, ty: .02 }, on: { z: 8 },
  row: { z: 1, tx: .010, ty: .03 }, pri: { z: 15, flip: 1, tx: .05, ty: .06 }, tile: { z: 6, tx: .05, ty: .045 }, card: { z: 9, tx: .010, ty: -.035 }, ink: { z: 5, flip: 1, tx: .04, ty: .05 },
  torn: { z: 22, tx: .035, ty: .05, rot: -.026 }, go: { z: 24, gold: 1, tx: .05, ty: -.06 }, float: { z: 10, tx: .02, ty: -.03 }
};
// 擺在別的紙上面的（面板、按鈕、開關）：多高是從底下那張紙算起
const REST = {
  pri: { z: 17, flip: 1, tx: .05, ty: -.06 }, sec: { z: 13, tx: .05, ty: -.05 }, chip: { z: 7, tx: .05, ty: .05 }, day: { z: 7, tx: .05, ty: .05 }, card: { z: 9, tx: .010, ty: -.05 }, go: { z: 24, gold: 1, tx: .05, ty: -.07 }, toast: { z: 20, tx: -.02, ty: -.06 },
  left: { z: 9, tx: -.055, ty: .03, rot: .012, ox: -1, oy: -2, dim: .03 }, right: { z: 8, tx: .035, ty: -.09, rot: -.016, ox: 3, oy: 4, dim: .10 }, dot: { z: 5, tx: .1, ty: -.1 }, late: { z: 6, flip: 1, tx: .03, ty: -.05 }, knob: {}
};
// 摺紙頁、面板、提示用的（neat）：邊是直的，沒有缺角。hinge 是一片紙舌，上緣連著底下的紙，下緣翹起來，按下去就貼平
const FLAP = {
  sec: { hinge: .13 }, chip: { hinge: .12 }, day: { hinge: .10 }, go: { hinge: .10 }, pri: { hinge: .17, flip: 1 }, late: { z: 1.6, flip: 1 }, now: { z: 12, gold: 1 }, ink: { z: 6, flip: 1 }, card: { z: 3 }, toast: { z: 16 }, dot: { z: 3 }, left: { z: 5, tx: -.03, rot: .008 }, right: { z: 4, tx: .02, ty: -.05, rot: -.012, ox: 2, oy: 2, dim: .08 }
}, THIN = { now: 10, ink: 10, toast: 8, card: 5, left: 7, right: 7, dot: 4, knob: 5 };
const LOW = 'gone';                                // 這一塊整片掉下去了，只剩字浮在黑的上面

/* ───── 裂痕 ───── */
// 亂數先做成一張表用查的：一頁有上萬個點，每一點要好幾個，現算太慢
const TB = (() => { const r = rnd(613); return Float32Array.from({ length: 65536 }, () => r()); })(), hash = (a, b, c = 0) => TB[(a * 31 + c * 89 & 255) << 8 | (b * 17 + c * 53 & 255)];
// 三角格子上的直線內插：線是直的，只在格子邊上折一下，所以裂痕是一段一段的直線
const facet = (u, v, c) => { const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, h = (a, b) => hash(i + a, j + b, c) * 2 - 1; return f > g ? h(0, 0) * (1 - f) + h(1, 0) * (f - g) + h(1, 1) * g : h(0, 0) * (1 - g) + h(0, 1) * (g - f) + h(1, 1) * f; };
const soft = (u, v, c) => { const i = Math.floor(u), j = Math.floor(v); let f = u - i, g = v - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const h = (a, b) => hash(i + a, j + b, c); return mix(mix(h(0, 0), h(1, 0), f), mix(h(0, 1), h(1, 1), f), g) - .5; };
// 紙上的一點被裂痕帶歪到哪裡。只看位置，所以裂痕兩邊的紙永遠對得起來
const warp = (x, y) => [x + facet(x / 83 + .37, y / 58 + .13, 1) * 5 + soft(x / 6, y / 6, 3) * 1.1 + soft(x / 2.2, y / 2.2, 4) * .5, y + facet(x / 104 + .71, y / 91 + .43, 2) * 8.5 + soft(x / 6, y / 6, 5) * 1.1 + soft(x / 2.2, y / 2.2, 6) * .5];
const bent = (p, k) => { if (!k) return p; const w = warp(...p); return [p[0] + (w[0] - p[0]) * k, p[1] + (w[1] - p[1]) * k]; };
const area = V => { let a = 0; V.forEach((v, i) => { const b = V[(i + 1) % V.length]; a += v[0] * b[1] - b[0] * v[1]; }); return a / 2; };
const inside = (V, x, y) => { let k = false; for (let i = 0, j = V.length - 1; i < V.length; j = i++) { const [a, b] = V[i], [c, d] = V[j]; if (b > y !== d > y && x < (c - a) * (y - b) / (d - b) + a) k = !k; } return k; };
// 同一頁是不是還裂成一樣的：只看每一塊在哪、多大、是什麼形狀，不看狀態
const shapeOf = q => [q.x, q.y, q.w, q.h].map(Math.round).concat(q.tok.includes(LOW) ? 1 : 0, q.shape || '', q.par ?? -1);
// 沿著邊走，每 step 一點。點落在固定的格子上，兩邊的紙才會切在同樣的地方
function walk(V, step) { const o = []; V.forEach((a, i) => { const b = V[(i + 1) % V.length], k = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? 0 : 1, d = b[k] - a[k]; o.push(a); if (Math.abs(d) < step) return; const s = Math.sign(d); let g = (s > 0 ? Math.floor(a[k] / step) + 1 : Math.ceil(a[k] / step) - 1) * step; for (; (b[k] - g) * s > step * .35; g += s * step) { if ((g - a[k]) * s < step * .35) continue; const t = (g - a[k]) / d; o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }); return o; }

class Mesh {
  constructor() { this.a = new Float32Array(9 * 40000); this.ix = new Uint32Array(150000); this.n = this.m = 0; }
  v(cx, cy, ox, oy, nx, ny, e, f, i) { if ((this.n + 1) * 9 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } this.a.set([cx, cy, ox, oy, nx, ny, e, f, i], this.n * 9); return this.n++; }
  t(a, b, c) { if (this.m + 3 > this.ix.length) { const b = new Uint32Array(this.ix.length * 2); b.set(this.ix); this.ix = b; } this.ix[this.m++] = a; this.ix[this.m++] = b; this.ix[this.m++] = c; }
  // 一塊紙：V 是裂痕還沒歪掉以前的外形，open 把一點換到裂開以後的位置，gap 是裂開後每一邊縮多少，back 要不要做底下那一面
  slab(i, V, { open = null, gap = 1.3, step = 3, back = false, bend = 1 } = {}) {
    if (area(V) < 0) V = [...V].reverse(); const P0 = walk(V, step), N = P0.length, C = P0.map(p => bent(p, bend)), O = P0.map((p, k) => { if (!open) return C[k]; const q = open(p); return [C[k][0] + q[0] - p[0], C[k][1] + q[1] - p[1]]; });
    const nn = O.map((p, k) => { const a = O[(k + N - 1) % N], b = O[(k + 1) % N], x = b[1] - a[1], y = a[0] - b[0], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }), x0 = Math.min(...O.map(p => p[0])), x1 = Math.max(...O.map(p => p[0])), y0 = Math.min(...O.map(p => p[1])), y1 = Math.max(...O.map(p => p[1])), hw = (x1 - x0) / 2, hh = (y1 - y0) / 2, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const per = O.reduce((s, p, k) => s + Math.hypot(p[0] - O[(k + 1) % N][0], p[1] - O[(k + 1) % N][1]), 0), rim = Math.min(GOLD, Math.abs(area(O)) / per * .9), span = Math.max(1, Math.round(rim / step)), sm = nn.map((_, k) => { let x = 0, y = 0; for (let j = -span; j <= span; j++) { const q = nn[(k + j + N * 9) % N]; x += q[0]; y += q[1]; } const l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
    const long = hw > hh ? [Math.max(0, hw - hh), 0] : [0, Math.max(0, hh - hw)], mid = p => [cx + clamp(p[0] - cx, -long[0], long[0]), cy + clamp(p[1] - cy, -long[1], long[1])], from = this.m;
    const ring = (z, f) => O.map((p, k) => { const [nx, ny] = nn[k], c = C[k], d = z ? sm[k] : [nx, ny], g = z ? rim : 0; return this.v(c[0] + d[0] * (.5 - g), c[1] + d[1] * (.5 - g), p[0] - nx * gap - d[0] * g, p[1] - ny * gap - d[1] * g, d[0], d[1], g, f, i); }), heart = f => O.map(p => { const [a, b] = mid(p); return this.v(a, b, a, b, 0, 0, Math.max(rim, Math.min(hw, hh)), f, i); });
    for (const f of back ? [0, 3] : [0]) { const A = ring(0, f), B = ring(1, f), H = heart(f); for (let k = 0; k < N; k++) { const j = (k + 1) % N; this.t(A[k], A[j], B[k]); this.t(B[k], A[j], B[j]); this.t(B[k], B[j], H[k]); this.t(H[k], B[j], H[j]); } }
    const A = ring(0, 1), B = ring(0, 2); for (let k = 0; k < N; k++) { const j = (k + 1) % N; this.t(A[k], B[k], A[j]); this.t(A[j], B[k], B[j]); }
    return { from, count: this.m - from, c: [cx, cy], hw, hh, V: O, rim };
  }
  // 紙上破的一個洞：看得到上緣那一面紙的厚度。floor 是只掀掉最上面一層（輸入框），不然就看到底下的黑宇宙
  // cap 是洞口那一片，另外收著：算高低的時候要拿它把紙挖開
  hole(i, V, { step = 3, bend = .4, floor = false } = {}) {
    if (area(V) < 0) V = [...V].reverse(); const O = walk(V, step).map(p => bent(p, bend)), N = O.length, x0 = Math.min(...O.map(p => p[0])), x1 = Math.max(...O.map(p => p[0])), y0 = Math.min(...O.map(p => p[1])), y1 = Math.max(...O.map(p => p[1])), hw = (x1 - x0) / 2, hh = (y1 - y0) / 2, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, long = hw > hh ? [hw - hh, 0] : [0, hh - hw], from = this.m;
    const ring = f => O.map((p, k) => { const a = O[(k + N - 1) % N], b = O[(k + 1) % N], x = b[1] - a[1], y = a[0] - b[0], l = Math.hypot(x, y) || 1; return this.v(p[0], p[1], p[0], p[1], -x / l, -y / l, 9, f, i); }), A = ring(5), B = ring(6); for (let k = 0; k < N; k++) { const j = (k + 1) % N; this.t(A[k], A[j], B[k]); this.t(A[j], B[j], B[k]); }
    const f = floor ? 8 : 7, E = ring(f), H = O.map(p => { const a = cx + clamp(p[0] - cx, -long[0], long[0]), b = cy + clamp(p[1] - cy, -long[1], long[1]); return this.v(a, b, a, b, 0, 0, 9, f, i); }), top = () => { for (let k = 0; k < N; k++) { const j = (k + 1) % N; this.t(E[k], E[j], H[k]); this.t(H[k], E[j], H[j]); } }; if (floor) top(); const mid = this.m; top();
    return { from, count: mid - from, cap: { from: mid, count: this.m - mid }, c: [cx, cy], hw, hh, V: O, rim: 1 };
  }
  // 底下那張平的紙：只有影子落在上面
  flat(i, x0, y0, x1, y1) { const from = this.m, a = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => this.v(x, y, x, y, 0, 0, 9, 4, i)); this.t(a[0], a[1], a[2]); this.t(a[0], a[2], a[3]); return { from, count: 6, c: [0, 0], hw: 9999, hh: 9999, V: [], rim: 1 }; }
}

/* ───── 著色程式 ───── */
const DATA = `uniform highp sampler2D uD;uniform highp sampler2D uSh;uniform vec4 uAt;uniform float uLy;      // uAt：頁面捲了多少、固定的那幾塊差多少、光的圖多寬多高　uLy：光的圖分幾層（疊在別塊上面的紙要另外一層）
vec4 D(int i,int j){return texelFetch(uD,ivec2(i&${W - 1},(i>>9)*${ROWS}+j),0);}
vec3 qr(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
const vec2 LL=vec2(${LX.toFixed(5)},${LY.toFixed(5)});
bool pin(float z){return mod(z,2.)>.5;}
vec2 onl(vec2 q,float z){return vec2((q.x+${PAD}.)/uAt.z+floor(z*.5+.01),(q.y+${PAD}.)/uAt.w)/vec2(uLy,1.);}
float hz(vec2 u){return (.5-textureLod(uSh,(u+${PAD}.)/uAt.zw,0.).r)*${FAR * 2}.;}
`;
// 一塊紙的每一點在哪裡。a：在哪、裂開多少　b：自己的中心、鬆掉多少、多暗　c：縮放、金、固定在螢幕上（1）加上在第幾層（乘 2）、多厚
const RIG = DATA + `layout(location=0) in vec4 aP;layout(location=1) in vec4 aN;layout(location=2) in float aI;
vec4 a,r,b,c;vec3 G;float lv;
void rig(){int i=int(aI+.5);a=D(i,0);r=D(i,1);b=D(i,2);c=D(i,3);lv=aN.w>1.5&&aN.w<3.5||aN.w==6.?1.:0.;G=a.xyz+vec3(0.,0.,-c.w*.5)+qr(r,vec3(mix(aP.xy,aP.zw,a.w)-b.xy,c.w*(.5-lv))*c.x);}
`;
const VS = RIG + `out vec2 vQ;out vec3 vG;out vec4 vN;flat out vec4 vA,vB,vC;flat out vec3 vZ;flat out float vF;
void main(){rig();vQ=mix(aP.xy,aP.zw,a.w);vG=G;vN=vec4(aN.xy,aN.z,lv);vA=vec4(a.w,c.z,b.z,b.w);vB=vec4(b.xy,c.y,c.w);vC=r;vZ=qr(r,vec3(0.,0.,1.));vF=aN.w;
  bool f=pin(c.z);vec2 s=vec2(G.x,G.y-${K}*G.z-(f?uAt.y:uAt.x));float z=aN.w>4.5?G.z+lv*c.w+.35:G.z;if(aN.w>6.5)z-=.1;      // 洞裡面的牆不能被旁邊的紙擋住
  gl_Position=vec4(s/R*2.-1.,-(z+(f?70.:0.))/${FAR}.,1.);if(aN.w==8.)vG.z-=c.w;if(c.x<.02)gl_Position=vec4(0.,0.,3.,1.);}`;
// 從光的方向看過去，誰比較高
const DV = RIG + `uniform float uCut;void main(){rig();gl_Position=vec4((G.xy-LL*G.z+${PAD}.)/uAt.zw*2.-1.,uCut>.5?.9999:-G.z/${FAR}.,1.);if(c.x<.02||a.z<-120.||aN.w==5.||aN.w==6.)gl_Position=vec4(0.,0.,3.,1.);}`, DF = `out vec4 o;void main(){o=vec4(1.);}`;
// 每一塊紙朝上的那一面，哪裡照得到光（紅）、旁邊有沒有比較高的東西擋著（綠）
const LV = RIG + `out vec3 vG;flat out vec2 vT;void main(){rig();vG=G;vec3 n=qr(r,vec3(0.,0.,1.));float f=aN.w;bool up=f<.5||f==4.||f==8.?n.z>=0.:f==3.?n.z<0.:false;if(f==8.)vG.z-=c.w;n*=sign(n.z+1e-6);vT=-n.xy/max(n.z,.2);
  vec2 q=aP.zw;if(f==3.)q.y=2.*b.y-q.y;gl_Position=up&&c.x>.02?vec4(onl(q,c.z)*2.-1.,.5,1.):vec4(0.,0.,3.,1.);}`;
const LF = DATA + `in vec3 vG;flat in vec2 vT;out vec4 o;
void main(){vec2 u=vG.xy-LL*vG.z,t=vT/(1.-clamp(dot(vT,LL),-.6,.6));float z=vG.z+.6,n=0.,h=0.;
  for(int i=0;i<10;i++){float a=float(i)*2.39996,q=sqrt((float(i)+.5)/10.)*9.;vec2 d=vec2(cos(a),sin(a))*q;float k=hz(u+d)-z-dot(t,d);if(k>.8){n+=1.;h+=k;}}
  float s=1.;if(n>0.){float w=clamp(h/n*.16,.5,6.),k=0.;for(int i=0;i<16;i++){float a=float(i)*2.39996+1.,q=sqrt((float(i)+.5)/16.)*w;vec2 d=vec2(cos(a),sin(a))*q;k+=step(.8,hz(u+d)-z-dot(t,d));}s=1.-k/16.;}
  float g=0.;for(int i=0;i<10;i++){float a=float(i)*2.4+.5,q=3.+float(i)*2.6;vec2 d=vec2(cos(a),sin(a))*q;g+=sat((hz(u+d)-z-dot(t,d))/q*.8);}
  o=vec4(s,1.-.62*min(g/6.,1.),0.,1.);}`;
const F = DATA + LAY + BENT + OVER + `in vec2 vQ;in vec3 vG;in vec4 vN;flat in vec4 vA,vB,vC;flat in vec3 vZ;flat in float vF;out vec4 o;
uniform sampler2D uPr,uTx,uLm;uniform vec4 uBd,uPl;uniform vec3 uAw;uniform float uRv,uTb,uNe;      // uBd：印的那張圖從哪開始、多高、墨字那張圖是捲到哪時畫的、紙的花紋錯開多少　uAw：墨被吸走多少、窗的反光移動多少　uRv：字滲出來多少　uTb：分頁列上緣　uNe：摺紙用的（金只描左邊、粗字更黑）
float lit1(vec3 g){float z=hz(g.xy-LL*g.z);return S(2.6,.4,z-g.z);}
vec3 gloss(vec3 n,vec2 e,float f){vec3 r=vec3(2.*n.z*n.xy,2.*n.z*n.z-1.);e+=r.xy*1.15;float F=.05+.95*pow(1.-max(n.z,0.),5.);return vec3(.0045,.0045,.0055)+vec3(.80,.88,1.)*(win(e)*(.015+F*.7)+.022*exp(-dot(e-vec2(-.5,-.7),e-vec2(-.5,-.7))*1.6))*f;}
void main(){
  int f=int(vF+.5);float op=vA.x,fl=sat(1.-op),e=vN.z,loose=vA.z;bool fix=pin(vA.y),side=f==1||f==2,back_=f==3;vec2 q=vQ,p=vec2(gl_FragCoord.x,gl_FragCoord.y)*uPx;vec3 N=normalize(vZ),col;if(back_)N=-N;
  // 底下那張紙：只留影子
  if(f==4){vec2 l=texture(uLm,onl(q,vA.y)).rg;float a=1.-sqrt(clamp((.30*l.g+.72*l.r)/1.02,.05,1.));o=vec4(vec3(0.,.006,.026)*a,a);return;}
  // 洞裡面朝著我們的那一面牆：紙的厚度
  if(f==5||f==6){if(vN.y<.10)discard;float d=vN.w,ly=n2(vec2(q.x*.07,d*vB.w*1.5))*.6+n2(vec2(q.x*.6,d*vB.w*3.4))*.4;col=vec3(.80,.745,.655)*(.50+.55*ly)*(.46-.20*d)*S(0.,.4,vN.y);o=vec4(pack(col*(1.-vA.w)),1.);return;}
  if(side){
    // 側面：一層一層的紙漿，最底下是一層黑釉
    vec3 n=normalize(vec3(0.));{vec3 m=vec3(vN.xy,0.);vec4 w=vC;n=normalize(qr(w,m));}float d=vN.w,z=d*vB.w,dv=vZ.z<0.?1.-d:d;
    float ly=n2(vec2(q.x*.07+q.y*.07,z*1.5))*.6+n2(vec2(q.x*.6+q.y*.6,z*3.4))*.4,df=max(dot(n,LIGHT),0.),s=lit1(vec3(vG.xy+n.xy*1.5,vG.z));
    col=vec3(.80,.745,.655)*(.62+.62*ly)*(.24+.55*df*s+.20*(1.-dv)+.16*max(n.y,0.));
    if(d>.74)col=vec3(.006)+vec3(.8,.88,1.)*.16*S(.10,.0,abs(d-.80));
    if(vB.z>0.){float m=n2(vec2(q.x*.05+q.y*.05,z*.12));col=mix(col,metal(vec2(n.x*.8+(m-.5)*1.1,(d-.5)*1.5+(m-.5)),.6)*1.15,vB.z*S(.80,.74,d)*mix(1.,S(.3,.7,-n.x),uNe));}
    o=vec4(pack(col*(1.-vA.w)),1.);return;
  }
  vec2 qt=q;if(back_)qt.y=2.*vB.y-q.y;                                     // 翻過來以後，字還是照原本的方向
  vec2 lm=loose<1.?texture(uLm,onl(qt,vA.y)).rg:vec2(1.);if(loose>0.)lm=mix(lm,vec2(lit1(vG+vec3(0.,0.,.6)),.92),loose);lm=mix(vec2(1.),lm,S(.35,1.,op));
  vec2 sl=N.xy/max(N.z,.15);float bv=exp(-e/.55);
  // 字。固定的那幾塊用上層的那張圖
  vec4 pr=vec4(0.),tx=vec4(0.);vec2 ps=qt-vec2(0.,fix?uAt.y:uAt.x);
  if(fix)pr=texture(uOp,vec2(ps.x/R.x,(ps.y+uOv.x)/uOv.z));else{vec2 k=ps;if(uAw.x>0.){vec2 v=k-uC.xy;float r=length(v)+.01,z=sqrt(r*r+1.5e6*uAw.x*uAw.x*uAw.x);k=uC.xy+rot(.9*uAw.x*uAw.x*90./(r+60.))*v/r*z;}
    vec2 u=vec2(k.x/R.x,(k.y+uAt.x-uBd.x)/uBd.y);if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.)pr=textureGrad(uPr,u,dFdx(ps)/vec2(R.x,uBd.y),dFdy(ps)/vec2(R.x,uBd.y));
    vec2 t=(qt-vec2(0.,uBd.z))/R;if(t.x>0.&&t.x<1.&&t.y>0.&&t.y<1.)tx=textureLod(uTx,t,0.);}
  if(back_){
    // 黑釉那面：映著窗，字是白的
    vec4 nz=n4(q*.02);vec3 n=normalize(vec3(sl*1.2+(nz.rg-.5)*.05+vN.xy*bv*1.6,1.));vec2 ce=vB.xy+vec2(120.,74.)*(vec2(h1(floor(vB.x)*7.),h1(floor(vB.y)*3.+1.))-.5)*.7;
    col=gloss(n,((qt-ce)*2.2+vec2(-40.,-215.))/520.+uAw.yz,1.)*mix(.55,1.,lm.r)+vec3(.85,.9,1.)*bv*.10*max(dot(normalize(vec3(vN.xy,.6)),LIGHT),0.);
    float wh=max(S(.35,.75,pr.r),tx.b>0.?1.-exp(-1.4*lay(tx.r,tx.b/max(tx.r,.02),tx.g,texture(uPap,q/${TILE}.).r,.08)):0.)*uRv;col=mix(col,back(vec3(.93,.92,.89)),wh*.97);
  }else{
    vec2 k=q+vec2(0.,uBd.w);vec4 pa=texture(uPap,k/${TILE}.),nz=n4(k*.017);float hx=(pa.a-.5)*${(1 / SLOPE).toFixed(4)},lf=texture(uPap,mat2(.53,.32,-.32,.53)*k/${TILE}.+.37).b,tooth=pa.r;
    vec2 bump=vec2(hx)*vec2(.55,.8)*.55+(nz.rg-.5)*.20;float gy=k.y/2.7,wy=fwidth(gy),laid=(.5+.5*cos(gy*TAU))*S(.55,.2,wy);
    vec3 pc=vec3(.880,.853,.798)*(.925+.10*pa.g+.05*nz.b)*(1.-.055*lf)*(1.+.06*(tooth-.5))*(1.+.022*(laid-.5));
    vec3 n=normalize(vec3(bump+sl*2.6+vN.xy*bv*.9*op,1.));float df=max(dot(n,LIGHT)/LIGHT.z,0.);
    col=pc*mix(vec3(.70,.72,.77),vec3(1.),lm.g)*(.30*lm.g+.72*df*lm.r)*mix(.95,1.,S(0.,7.,e));
    if(f==8)col*=.95;if(!fix)col*=1.-.42*exp(-max(uTb-p.y,0.)/6.);                            // 分頁列那幾塊浮在上面，壓出一點影子
    if(fl>0.&&!fix){
      // 還沒裂開：跟 world.js 畫的完整的紙同一套光。直褶指著洞，越近越深
      vec2 d=p-uC.xy;float M=uC.z,R0=length(d)+.01,b=R0/M,bz=BC*M,id0=max(uPl.x/sqrt(1.+(R0-bz)*(R0-bz)/19600.)*S(bz*.9,bz+26.,R0),0.),cr=1.;vec2 sn=vec2(0.);
      if(id0>.02){float a0=atan(d.y,d.x);vec2 u0=vec2(cos(a0),sin(a0)),rh=d/R0;float ph=a0/TAU*23.+(n2(u0*1.7+3.)-.5)*1.5+(n2(u0*5.+11.)-.5)*.35+(n2(vec2(R0*.007,3.)+u0*2.)-.5)*.5,fw=clamp(fwidth(ph)*1.6,.012,.3),id=h1(mod(floor(ph),23.)+7.),f1=fract(ph),wv=.5+.5*sin(log(R0+40.)*7.+uTl.w*5.+id*TAU);wv=id0*(.55+.45*id)*(.70+.75*wv*wv);
        float c1=S(0.,fw,min(f1,1.-f1)),f2=fract(ph*3.+id*5.),c2=S(0.,fw*3.,min(f2,1.-f2))*c1;sn=vec2(-rh.y,rh.x)*((2.*f1-1.)*wv*.95*c1+(2.*f2-1.)*wv*.30*c2);cr=(1.-.62*sat(wv)*exp(-min(f1,1.-f1)*11.))*(1.-.22*sat(wv)*exp(-min(f2,1.-f2)*9.));}
      vec3 m=normalize(vec3(-(d/R0)*(90./((b+1.6)*(b+1.6))+uPl.y*70./(R0+70.))+sn+vec2(hx)*vec2(.55,.8)*.42+(nz.rg-.5)*.16,1.));float sh=max(dot(m,LIGHT)/LIGHT.z,0.),ao=1.-.42*exp(-max(b-5.2,0.)*.42),pl=sat(id0*1.4);
      vec3 w=vec3(.868,.842,.787)*(.925+.10*pa.g+.05*nz.b)*(1.-.055*lf)*(1.+.05*(tooth-.5))*(1.+.022*(laid-.5))*mix(1.,sh,mix(.55,.86,pl))*mix(vec3(.70,.72,.77),vec3(1.),ao)*mix(vec3(.93,.96,1.04)*cr,vec3(cr),cr);col=mix(col,w*(1.-.10*S(12.,5.,b)),S(0.,.85,fl));}
    if(uRv<1.&&!fix){float near=sat(textureLod(uTx,(qt-vec2(0.,uBd.z))/R,4.5).r*1.5+textureLod(uTx,(qt-vec2(0.,uBd.z))/R,3.).r*.6),g=uRv*1.42-n2(ps*.02)*.22-n2(ps*.09)*.06-tooth*.14;tx.g=max(tx.g*S(0.,.35,g),S(-.05,.45,g)*S(.05,.5,near)*S(1.05,.55,g));tx.r*=S(.12,.95,g);tx.b*=S(.12,.95,g)*S(.2,1.1,g);pr*=S(.10,.85,g);}
    float Dk=0.;if(tx.b>0.)Dk=lay(tx.r,tx.b/max(tx.r,.02),tx.g,tooth,clamp(uPx*.35,.05,.2));Dk=max(Dk,max(press_(pr.r,tooth,uNe),swath(pr.b,k,tooth,.08)));
    col*=exp(-Dk*mix(vec3(1.07,1.,.90),vec3(1.12,1.10,1.08),S(.6,2.4,Dk)));col=back(min(col,vec3(.95)));if(pr.g>0.)col=gild(col,pr.g,k,tooth);
    if(vB.z>0.){float m=n2(q*.11),w=S(3.4+2.*m,2.2+2.*m,e)*vB.z*mix(1.,S(.3,.7,-vN.x),uNe);col=mix(col,metal(vN.xy*.7+sl*5.+(vec2(m,n2(q*.11+9.))-.5)*1.2,.6),w);}
  }
  o=vec4(pack(col*(1.-vA.w)),1.);
}`;
/* 縫裡的黑宇宙：洞、金圈，還有一直往洞流的白線。
   一條線上的東西走同一條路：遠的直直往洞掉，近了才被甩成圈。所以先把畫面上的點換成「在哪一條路上、還有幾秒掉進去」，再畫一段一段的白線，時間一走就順著路往裡流 */
const HOLES = `float px_(float a,float b){return length(vec2(a,b));}
const float FP=1.6,FA=3600.;
uniform vec4 uFw;                                    // 流到第幾秒、多亮、從多近開始甩、字旁邊要不要讓開
float streaks(float a,float r,float lit){
  float a0=a-${TWIST.toFixed(2)}*wound(r,uFw.z),t=pow(r,FP)/(FP*FA),g=max(length(vec2(wr(dFdx(a0)),wr(dFdy(a0))))/uPx,1e-5);
  float cl=n2(vec2(cos(a0),sin(a0))*1.6+7.)*.62+n2(vec2(cos(a0),sin(a0))*4.6+31.)*.38,sp=mix(1.1,6.5,S(70.,420.,r)),l=log2(TAU/(g*sp)/7.),k0=floor(l),fr=l-k0,s=0.;cl=S(.16,.60,cl);
  for(int j=-1;j<3;j++){float n=7.*exp2(max(k0-float(j),0.)),c=a0/TAU*n,id=floor(c),x=fract(c)-.5;id=mod(id,n)+float(j)*0.+n*.37;vec4 h=texelFetch(uNoise,ivec2(int(id)&255,(int(id)>>8)*7+int(n)&255),0);
    float wt=j==-1?fr:j==2?1.-fr:1.;if(wt<.02)continue;float P=.34+.62*h.z,q=(t+uFw.x*(.86+.28*h.w))/P+h.x*13.,m=floor(q),u=q-m,b=h1(m*1.7+id*.37),len=.30+.62*h1(m*3.1+id*.73);
    float d=abs(x-(h.y-.5)*.62)*TAU/(n*g),w=(.10+.62*b*b*b)*mix(1.25,.85,S(80.,400.,r)),e=max(w,uPx*.55);s=max(s,S(e+uPx*.7,e-uPx*.7,d)*min(1.,w/e*1.4)*S(0.,.06,u)*S(len,len*.55,u)*(.16+.98*b)*wt*step(mix(.10,.62,S(110.,520.,r)),h1(m*5.3+id*1.9)));}
  return s*lit*mix(.35,1.,cl)*mix(.16,1.,pow(clamp(150./r,0.,1.),1.1));}
// 回傳：顏色。k 是洞和金圈蓋掉多少（疊在紙上面的時候用）
vec3 hole_(vec2 p,out float k){float M=uC.z;vec2 d=p-uC.xy,q=mat2(uTl.x,-uTl.y,uTl.y,uTl.x)*(vec2(d.x,-d.y)/M);float b=length(q)+1e-4;vec2 e=q/b;float cap=S(BC+.8*uPx/M,BC-.8*uPx/M,b),tp_=S(-.02,.42,e.y),hw=max(.075,.85/M)*mix(.62,1.,tp_),x=(b-BC-hw)/hw,aa=uPx/M/hw,g=S(1.+aa*.6,1.-aa*.6,abs(x))*mix(.42,1.,S(0.,.10,tp_));vec3 c=vec3(.0035,.0035,.0042);
  if(g>0.){vec3 gc=vec3(0.);vec2 nd=normalize(d);for(int j=0;j<5;j++){float xj=clamp(x+(float(j)-2.)*.30*max(aa,.4),-1.,1.)*.96,nz_=sqrt(1.-xj*xj);gc+=min(metal(nd*(2.*nz_*xj+.25),2.*nz_*nz_-1.),vec3(2.2));}c=mix(c,gc*.34,g/max(max(cap,g),1e-3));}
  k=max(cap,g);return c;}
`;
const SV = RIG + `out vec2 vUv;out vec2 vQs;uniform float uCap;void main(){vQs=vec2(0.);if(uCap>.5){rig();bool f=pin(c.z);vec2 s=vec2(G.x,G.y-${K}*G.z-(f?uAt.y:uAt.x));vUv=s/R;vQs=vec2(aP.x,aP.y-(f?uAt.y:uAt.x));gl_Position=vec4(vUv*2.-1.,-(G.z+.25+(f?70.:0.))/${FAR}.,1.);if(c.x<.02||aN.w!=7.)gl_Position=vec4(0.,0.,3.,1.);return;}vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vUv=p*.5+.5;gl_Position=vec4(p,1.,1.);}`;
const SF = LAY + BENT + OVER + WOUND + HOLES + `in vec2 vUv,vQs;out vec4 o;uniform sampler2D uPr,uTx;uniform vec4 uBd,uAt,uLo[8];uniform float uCap;
void main(){vec2 p=vUv*R,d=p-uC.xy;float M=uC.z,R0=length(d)+.01,b=R0/M;vec2 q=mat2(uTl.x,-uTl.y,uTl.y,uTl.x)*(vec2(d.x,-d.y)/M);b=length(q)+1e-4;vec2 e=q/b;
  // 遠的地方平平躺著，靠近洞才斜成一片盤子
  float inc=uC.w*(1.-.72*S(90.,430.,R0)),ci=cos(inc),si=sin(inc),f1=atan(ci,-si*e.y),sf=sin(f1),cf=cos(f1),a1=atan(sf*e.y*ci-cf*si,sf*e.x),k;bool front=f1<1.5707963;
  vec3 col=hole_(p,k);col=mix(vec3(.0035,.0035,.0042),col,k);
  float r1=M/max(uof(b,f1),1e-4),dop=1./(1.+.44*si*cos(a1)*sqrt(6./max(r1/M,4.)));dop=mix(1.,dop*dop*dop,.85);
  float s=streaks(a1,r1,dop*S(2.6,4.6,r1/M));if(!front||b>BC)s*=1.; if(b<BC&&!front)s=0.;
  if(b<9.&&b>BC){float r2=M/max(uof(b,f1+3.1415927),1e-4);s=max(s,streaks(a1+3.1415927,r2,.7*S(2.6,4.6,r2/M)));}
  s*=uFw.y;
  // 掉下去的那一塊，字浮在黑的上面，線讓開
  vec2 u=vec2(p.x/R.x,(p.y+uAt.x-uBd.x)/uBd.y);float wh=0.,lo=0.;if(uCap>.5){vec2 c=vec2(vQs.x/R.x,(vQs.y+uAt.x-uBd.x)/uBd.y);s*=1.-.8*sat(textureLod(uPr,c,3.5).r*2.);wh=S(.35,.75,texture(uPr,c).r)*uFw.w;for(int i=0;i<8;i++)if(uLo[i].z>uLo[i].x&&vQs.x>uLo[i].x&&vQs.x<uLo[i].z&&vQs.y>uLo[i].y-uAt.x&&vQs.y<uLo[i].w-uAt.x)wh=0.;}else for(int i=0;i<8;i++)if(uLo[i].z>uLo[i].x)lo=max(lo,step(uLo[i].x-6.,p.x)*step(p.x,uLo[i].z+6.)*step(uLo[i].y-uAt.x,p.y)*step(p.y,uLo[i].w-uAt.x));if(lo>0.&&uFw.w>0.&&u.y>0.&&u.y<1.){vec2 t=vec2(p.x,p.y+uAt.x-uBd.z)/R;vec4 tx=t.y>0.&&t.y<1.?texture(uTx,t):vec4(0.);float nr=sat(textureLod(uPr,u,4.).r*2.2+textureLod(uPr,u,5.5).r*1.6+(t.y>0.&&t.y<1.?textureLod(uTx,t,4.5).r*2.:0.));s*=1.-.86*S(.03,.35,nr)*uFw.w;wh=max(S(.35,.75,texture(uPr,u).r),tx.b>0.?1.-exp(-1.6*lay(tx.r,tx.b/max(tx.r,.02),tx.g,texture(uPap,p/${TILE}.).r,.08)):0.)*uFw.w;}
  {float hw=max(.075,.85/M),x=(b-BC-hw)/hw,aa=uPx/M/hw;s*=1.-.85*S(1.+aa,1.-aa,abs(x));}                // 金圈在線的前面
  col+=vec3(.93,.915,.875)*s*1.35;col=mix(col,back(vec3(.93,.92,.89)),wh);o=vec4(pack(col),1.);}`;
// 最後一步：紙和縫已經畫好了，疊上面板和提示。換頁中洞在紙的上面滑，也在這裡疊
const LASTF = LAY + BENT + OVER + HOLES.replace(/float streaks[\s\S]*?\n(?=\/\/ 回傳)/, '') + `in vec2 vUv;out vec4 o;uniform sampler2D uT;uniform vec3 uEt;uniform float uRaw;      // uEt：洞蓋在紙上幾成、後面暗多少、分頁列還有幾成是一整條
void main(){vec2 p=vUv*R;if(uBx[1].z>0.){vec2 q=lift_(p,1);float e=edge_(q,uBx[1]);if(e>1.5+uPx&&(uBx[2].z<=0.||edge_(lift_(p,2),uBx[2])<-60.)){vec3 c=leaf_(1,q,e);o=vec4(uRaw>.5?pack(c):show(c,gl_FragCoord.xy),1.);return;}}
  vec3 col=unpack(texture(uT,vUv).rgb);if(uEt.x>0.&&length(p-uC.xy)<uC.z*6.5){float k;vec3 h=hole_(p,k);col=mix(col,h,k*uEt.x);}
  col*=1.-uEt.y;for(int i=0;i<2;i++){float a=i==0?uEt.z:1.;if(uBx[i].z<=0.||a<=0.)continue;vec2 q=lift_(p,i);float e=edge_(q,uBx[i]),w=clamp(fwidth(q.x)+fwidth(q.y),uPx,3.)*.6;vec2 z=q-(i==2?vec2(2.,6.):vec2(1.,-4.));float s=edge_(z,uBx[i]);col*=1.-a*(i==2?.40:i==1?.46:.30)*exp(min(s,0.)/(i==2?9.:i==1?22.:10.));if(e>-w)col=mix(col,leaf_(i,q,e),a*S(-w,w,e));}
  if(uBx[2].z>0.)col=raft_(2,lift_(p,2),col);
  o=vec4(uRaw>.5?pack(col):show(col,gl_FragCoord.xy),1.);}`;

/* ───── 轉動 ───── */
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const axis = (x, y, z, t) => { const l = Math.hypot(x, y, z); if (l < 1e-9) return [0, 0, 0, 1]; const s = Math.sin(t / 2) / l; return [x * s, y * s, z * s, Math.cos(t / 2)]; };
const turn = (q, v) => { const [x, y, z, w] = q, a = y * v[2] - z * v[1] + w * v[0], b = z * v[0] - x * v[2] + w * v[1], c = x * v[1] - y * v[0] + w * v[2]; return [v[0] + 2 * (y * c - z * b), v[1] + 2 * (z * a - x * c), v[2] + 2 * (x * b - y * a)]; };
const lean = (x, y) => axis(y, -x, 0, Math.atan(Math.hypot(x, y)));      // 往右高 x、往下高 y
const back1 = x => { x = sat(x) - 1; return 1 + 2.1 * x * x * x + 1.1 * x * x; }, io = x => { x = sat(x); return x * x * (3 - 2 * x); };

function depthMap(gl, w, h) {
  const t = gl.createTexture(), f = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT16, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); return { t, f, w, h, gone() { gl.deleteTexture(t); gl.deleteFramebuffer(f); } };
}

export class Slabs {
  // board：借大轉場那張會抹鋸齒的畫布來用，不多占記憶體
  constructor(kit, board, P) { this.kit = kit; this.board = board; const gl = kit.gl; this.P = P || { slab: new Prog(gl, '碎紙', F, VS), high: new Prog(gl, '碎紙的高度', DF, DV), light: new Prog(gl, '碎紙的光', LF, LV), sky: new Prog(gl, '縫裡', SF, SV), last: new Prog(gl, '碎紙疊好', LASTF) }; this.sets = []; this.cur = null; this.t = 0; this.jobs = []; }
  get ready() { return Object.values(this.P).every(p => p.ready); }

  /* ----- 把一頁裂成一塊一塊 ----- */
  // L：讀來的一頁（shards 是有內容的那幾塊），tabs：分頁列那幾塊（螢幕上的位置）。一小步一小步做，換頁才不會頓
  *plan(L, tabs = [], R = this.kit.R) {
    const [RW, RH] = R, H = L.hole || { x: RW + 200, y: -200, M: 13 }, fy = Math.round(L.high + 90 - Math.min(RH, ...tabs.map(q => q.y))), kids = L.shards.filter(q => q.par != null), all = [...L.shards.filter(q => q.par == null).map(q => ({ ...q })), ...tabs.map(q => { const a = q.x < 12 ? -6 : q.x, b = q.x + q.w > RW - 12 ? RW + 6 : q.x + q.w; return { ...q, x: a, w: b - a, y: q.y + fy, h: RH + 16 - q.y, fix: 1 }; })], every = [...all, ...kids];
    const key = JSON.stringify([RW, Math.round(L.high), H.x | 0, H.y | 0, every.map(shapeOf)]), old = this.sets.find(s => s.key === key);
    if (old) { this.sets = [old, ...this.sets.filter(s => s !== old)]; this.pose(old, every); return old; }
    const set = { key, R: [RW, RH], high: L.high, fy, hole: [H.x, H.y, H.M], P: [], mesh: new Mesh(), tall: L.high + 90 + 140, layers: 2 }, m = set.mesh, r = rnd(41), add = this.maker(set);
    // 每一塊往外長到碰到隔壁：這樣合起來的時候才沒有縫
    const box = all.map(q => ({ ...q, X0: q.x, Y0: q.y, X1: q.x + q.w, Y1: q.y + q.h })), meet = (a, b, c, d) => Math.min(b, d) - Math.max(a, c) > 3;
    for (const q of box) { const near_ = (side) => { let d = 99, half = .5; for (const o of box) { if (o === q || !o.fix !== !q.fix) continue; const v = side < 2 ? meet(q.y, q.y + q.h, o.y, o.y + o.h) : meet(q.x, q.x + q.w, o.x, o.x + o.w); if (!v) continue; const g = [q.x - (o.x + o.w), o.x - (q.x + q.w), q.y - (o.y + o.h), o.y - (q.y + q.h)][side]; if (g > -2 && g < d) d = g; } const edge = [q.x + 6, RW + 6 - q.x - q.w, 99, q.fix ? RH + fy + 30 - q.y - q.h : 99][side]; if (edge <= d) { d = edge; half = 1; } return d <= (half === 1 ? 40 : 14) ? d * half : 0; }; q.X0 -= near_(0); q.X1 += near_(1); q.Y0 -= near_(2); q.Y1 += near_(3); }
    const items = []; set.items = items;
    for (const q of box) {
      const { X0, Y0, X1, Y1 } = q, w = X1 - X0, h = Y1 - Y0; let V = [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]]; const open = ([x, y]) => [q.x + (x - X0) / w * q.w, q.y + (y - Y0) / h * q.h], gone = q.tok.includes(LOW), day = q.tok.includes('day');
      // 敲掉一個角，掉下來的那一小片留在旁邊。字多半在上面，所以敲下面的角
      if (!q.fix && !gone && h > 40 && r() < .8) { const c = day ? 1 : r() < .5 ? 2 : 3, s = 10 + 13 * r(), t = 9 + 13 * r(), v = V[c], a = V[(c + 3) % 4], b = V[(c + 1) % 4], to = (p, d) => { const l = Math.hypot(p[0] - v[0], p[1] - v[1]); return [v[0] + (p[0] - v[0]) * d / l, v[1] + (p[1] - v[1]) * d / l]; }, e = to(a, s), f = to(b, t); V.splice(c, 1, e, f); add([e, v, f], r() < .72 ? { role: 'bit', rest: { z: -6 - 9 * r(), tx: (r() - .5) * .8, ty: (r() - .5) * .8, rot: (r() - .5) * .4, ox: 0, oy: 0, dim: .04, flip: 0 } } : { role: 'drop' }, { open }); }
      const p = add(V, { role: gone ? 'drop' : 'item', fix: q.fix ? 1 : 0, seed: hash(Math.round(q.y), Math.round(q.x), 9) }, { open, back: day || q.tok.some(k => /^(pri|chip|ink|late)$/.test(k)), gap: q.fix ? 1.6 : 1.3 }); p.item = items.length; items.push(p); q.piece = p; yield;
    }
    // 疊在上面的：按鈕、開關、輸入框
    { const at = L.shards.filter(q => q.par == null); for (const q of kids) { const p = this.kid(set, q, r, box[at.indexOf(L.shards[q.par])]?.piece); items.push(p); yield; } }
    // 剩下的空地：細細的一條就掉下去（中間那條縫就是時間軸），大塊的一直對半切，留在原地
    const free = []; { const top = -34, end = L.high + 20, B = box.filter(q => !q.fix), ys = [...new Set([top, end, ...B.flatMap(q => [q.Y0, q.Y1])])].filter(y => y >= top && y <= end).sort((a, b) => a - b); let open = []; for (let i = 0; i + 1 < ys.length; i++) { const a = ys[i], b = ys[i + 1]; if (b - a < .5) continue; let s = [[-6, RW + 6]]; for (const q of B) if (q.Y0 < b - .3 && q.Y1 > a + .3) s = s.flatMap(([x, y]) => [[x, Math.min(y, q.X0)], [Math.max(x, q.X1), y]].filter(([x, y]) => y - x > .6)); const nextOpen = []; for (const [x, y] of s) { const o = open.find(o => Math.abs(o[0] - x) < .6 && Math.abs(o[2] - y) < .6); if (o) { o[3] = b; nextOpen.push(o); } else { const n = [x, a, y, b]; free.push(n); nextOpen.push(n); } } open = nextOpen; } }
    const cut = function* (V, lim0) {
      const cx = V.reduce((a, v) => a + v[0], 0) / V.length, cy = V.reduce((a, v) => a + v[1], 0) / V.length, z = Math.hypot(cx - H.x, cy - H.y) * 13 / clamp(H.M, 13, 20), ar = Math.abs(area(V)), lim = Math.min(lim0, 60 + z * z * .16) * (.5 + r());
      if (ar > lim) { let bi = 0, bl = 0; V.forEach((v, i) => { const b = V[(i + 1) % V.length], l = Math.hypot(b[0] - v[0], b[1] - v[1]); if (l > bl) { bl = l; bi = i; } }); const v = V[bi], b = V[(bi + 1) % V.length], t = .3 + .4 * r(), m = [v[0] + (b[0] - v[0]) * t, v[1] + (b[1] - v[1]) * t], an = Math.atan2(b[1] - v[1], b[0] - v[0]) + Math.PI / 2 + (r() - .5) * 1.5, N = [-Math.sin(an), Math.cos(an)], s = q => (q[0] - m[0]) * N[0] + (q[1] - m[1]) * N[1], A = [], B = []; V.forEach((v, i) => { const b = V[(i + 1) % V.length], p = s(v), q = s(b); (p >= 0 ? A : B).push(v); if (p * q < 0) { const t = p / (p - q), c = [v[0] + (b[0] - v[0]) * t, v[1] + (b[1] - v[1]) * t]; A.push(c); B.push(c); } }); if (A.length > 2 && B.length > 2) { yield* cut(A, lim0); yield* cut(B, lim0); return; } }
      const k = Math.max(0, 1 - z / 170), u = [(H.x - cx) / z, (H.y - cy) / z], out = z < 74 + 14 * r() || r() < k * .42;
      add(V, out ? { role: 'drop', suck: 1 } : { role: 'frag', near: k, rest: { z: -3 - 9 * r() - k * k * 10, tx: (r() - .5) * (.10 + k * 1.1) - u[0] * k * .55, ty: (r() - .5) * (.10 + k * 1.1) - u[1] * k * .55, rot: (r() - .5) * k * 1.1, ox: u[0] * k * k * 26, oy: u[1] * k * k * 26, dim: 0, flip: r() < .10 + k * .22 ? 1 : 0 } }, { gap: 1 + k * 2.4, back: !out }); yield;
    };
    for (const [a, b, c, d] of free) { if (c - a < 26 || d - b < 5) { const n = Math.max(1, Math.round((d - b) / 64)), k = Math.max(1, Math.round((c - a) / 80)); for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) add([[a + (c - a) * j / k, b + (d - b) * i / n], [a + (c - a) * (j + 1) / k, b + (d - b) * i / n], [a + (c - a) * (j + 1) / k, b + (d - b) * (i + 1) / n], [a + (c - a) * j / k, b + (d - b) * (i + 1) / n]], { role: 'drop' }); } else yield* cut([[a, b], [c, b], [c, d], [a, d]], b > H.y + 200 ? 5200 : 4200); yield; }
    // 碎屑：洞旁邊的、斷掉的那一站中間的、掉下去的那一站邊上的，還有一直往洞漂的
    const chip = (x, y, z, s, o = {}) => { const n = 5, t = Math.min(1.3 + s * .07, 3.4) * 2, V = Array.from({ length: n }, (_, j) => { const a = j * TAU / n + (r() - .5) * .9, q = s * (.55 + .75 * r()) * (j % 2 ? .75 : 1.2); return [x + Math.cos(a) * q, y + Math.sin(a) * q]; }); return add(V, { role: 'chip', th: t, q0: axis(r() - .5, r() - .5, r() - .5, r() * 6), rest: { z, tx: 0, ty: 0, rot: 0, ox: 0, oy: 0, dim: 0, flip: 0 }, near: .5, ...o }, { gap: 0, step: 9, back: true, bend: false }); };
    const trail = (x0, y0, x1, y1, n, w, a, b, z) => { for (let i = 0; i < n; i++) { const t = (i + r()) / n, s = w * (1 - t * .6); chip(x0 + (x1 - x0) * t + (r() - .5) * 2 * s, y0 + (y1 - y0) * t + (r() - .5) * 2 * s, z * (.4 + r()) - t * 10, (a + (b - a) * t) * (.4 + .9 * r() ** 2)); } };
    const [hx, hy] = [H.x, H.y]; if (L.hole) { trail(hx - 92, hy + 2, hx - 62, hy - 8, 6, 14, 10, 4, 24); trail(hx + 56, hy + 92, hx + 44, hy + 46, 7, 15, 9, 3, 22); }
    for (const q of box) if (q.tok.includes('left')) { const o = box.find(o => o.tok.includes('right') && Math.abs(o.y - q.y) < 12); if (o) trail(q.X1 + 1, q.Y1 - 5, q.X1 + 2, q.Y0 + 6, 9, 6, 4.2, 3, 6); } else if (q.tok.includes(LOW)) { trail(q.X0 + 8, q.Y0 + 5, q.X1 - 14, q.Y0 + 3, 9, 4, 5, 4, -8); trail(q.X0 + 12, q.Y1 - 4, q.X1 - 10, q.Y1 - 3, 8, 4, 5, 4, -10); } else if (q.tok.includes('torn')) { const a = clamp(H.x, q.x + 40, q.x + q.w - 20); trail(a, q.Y0 + 4, H.x + 8, H.y + H.M * 5.6, 26, 40, 14, 3, 20); trail(q.X1 - 40, q.Y0 + 10, H.x + 70, H.y + 34, 12, 22, 9, 3, 18); }
    yield; for (let i = 0; i < 14; i++) { if (i === 7) yield; chip(-60 - i * 9, -60, 0, 3 + 4 * r() ** 2, { role: 'flow', a0: r() * TAU, t0: r(), sp: .5 + .6 * r(), dn: 24 + 40 * r() }); } yield; for (let i = 0; i < 12; i++) chip(-60 - i * 9, -90, 0, 2.4 + 2.6 * r(), { role: 'puff', sc: 0, life: 0 });
    yield; yield* this.seal(set, every); this.sets.unshift(set); while (this.sets.length > 3) this.gone(this.sets.pop()); return set;
  }
  // 一塊新的紙：剛做好時安安靜靜躺著
  maker(set) { const H = set.hole; return (V, o, opt = {}) => { const i = set.P.length, g = opt.hole ? set.mesh.hole(i, V, opt) : V ? set.mesh.slab(i, V, opt) : set.mesh.flat(i, -PAD, -PAD, set.R[0] + PAD, set.tall + PAD), p = { i, ...g, dz: 0, vz: 0, ax: 0, ay: 0, wx: 0, wy: 0, ux: 0, uy: 0, vx: 0, vy: 0, q: null, w: [0, 0, 0], fl: 0, vf: 0, gold: 0, sc: 1, vs: 0, dark: 0, fall: 0, dead: 0, rise: 0, loose: 0, th: TH, rest: { z: 0, tx: 0, ty: 0, rot: 0, ox: 0, oy: 0, dim: 0, flip: 0 }, far: Math.hypot(g.c[0] - H[0], g.c[1] - H[1]), layer: 0, ...o }; if (p.on) (p.on.kids ||= []).push(p); set.P.push(p); return p; }; }
  // 疊在別塊紙上面的一塊，或挖在上面的一個洞。on 是底下那一塊，沒有就是底下那張平的紙
  kid(set, q, r, on) {
    const { x, y, w, h } = q, add = this.maker(set), low = Math.min(w, h), seed = hash(Math.round(q.y), Math.round(q.x), 9), base = { on, fix: set.pin ?? (on?.fix || 0), layer: q.tok.includes('lid') ? 0 : (on ? 1 : 0) + (q.shape === 'knob' ? 1 - (on ? 1 : 0) : 0), seed }; let V = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    if (set.neat) { const th = THIN[q.shape] || q.tok.reduce((a, k) => THIN[k] ?? a, 0) || 3; return q.shape === 'sky' || q.shape === 'floor' ? add(V, { ...base, role: 'hole', th: q.shape === 'floor' ? 5 : Math.min(10, low * .8 / K) }, { hole: 1, floor: q.shape === 'floor', bend: low < 14 ? .10 : .22, step: 3 }) : add(V, { ...base, role: q.shape === 'knob' ? 'knob' : 'item', after: q.shape === 'knob' ? 1 : 0, th }, { gap: 0, back: true, bend: q.shape === 'knob' || low < 20 ? .16 : .26, step: low < 20 ? 2 : 3 }); }
    if (q.shape === 'sky' || q.shape === 'floor') return add(V, { ...base, role: 'hole', th: q.shape === 'floor' ? 7 : Math.min(TH, low * .8 / K) }, { hole: 1, floor: q.shape === 'floor', bend: low < 5 ? .10 : low < 14 ? .12 : .30, step: 3 });
    if (low > 26 && r() < .85) { const c = r() < .62 ? r() < .5 ? 2 : 3 : r() < .5 ? 0 : 1, s = low * (.14 + .18 * r()), t = low * (.12 + .18 * r()), v = V[c], a = V[(c + 3) % 4], b = V[(c + 1) % 4], to = (p, d) => { const l = Math.hypot(p[0] - v[0], p[1] - v[1]); return [v[0] + (p[0] - v[0]) * d / l, v[1] + (p[1] - v[1]) * d / l]; }; V.splice(c, 1, to(a, Math.min(t, 15)), to(b, Math.min(s, 20))); }
    return add(V, { ...base, role: q.shape === 'knob' ? 'knob' : 'item', after: q.shape === 'knob' || q.tok.includes('left') || q.tok.includes('right') ? 1 : 0, th: low < 20 ? 7 : TH }, { gap: 0, back: true, bend: q.shape === 'knob' || low < 20 ? .22 : .52, step: low < 20 ? 2 : 3 });
  }
  // 擺在一張完整的紙上的幾塊（面板、提示、「現在」頁上的按鈕）。hole 是黑洞在哪，pin 是跟著上層的紙、不跟著頁面捲
  *raft(list, { high, hole = [0, 0, 13], neat = 0 }, R = this.kit.R) {
    const pin = 0, key = JSON.stringify([R[0], Math.round(high), neat, list.map(shapeOf)]), old = this.sets.find(s => s.key === key); if (old) { this.sets = [old, ...this.sets.filter(s => s !== old)]; this.pose(old, list); return old; }
    const set = { key, R: [...R], high, fy: 0, hole, P: [], mesh: new Mesh(), tall: high + 40, layers: 3, pin, neat, raft: 1, items: [] }, r = rnd(53); this.maker(set)(null, { role: 'flat', layer: 2, th: 0, fix: pin });
    for (const q of list) { set.items.push(this.kid(set, q, r, q.par == null ? undefined : set.items[q.par])); yield; }

    yield* this.seal(set, list); this.sets.unshift(set); while (this.sets.length > 3) this.gone(this.sets.pop()); return set;
  }
  // 排好順序、交給顯示卡。照上下排，螢幕外面的一次跳過；開關的鈕排在後面（底下的洞先挖好）；掉下去的排最後，裂開以後就不用畫了
  *seal(set, all) {
    const m = set.mesh, { gl } = this.kit, rank = p => p.role === 'drop' ? 9 : p.after ? 5 : set.raft || p.fix ? 0 : /flow|puff/.test(p.role) ? 1 : 2, order = [...set.P].sort((a, b) => rank(a) - rank(b) || (rank(a) < 2 ? a.i - b.i : a.c[1] - b.c[1])), ix = new Uint32Array(m.m); let at = 0; const take = g => { ix.set(m.ix.subarray(g.from, g.from + g.count), at); const from = at; at += g.count; return from; }; for (const p of order) p.from = take(p);
    const span = L => L.length ? [L[0].from, L[L.length - 1].from + L[L.length - 1].count] : [0, 0]; set.always = order.filter(p => rank(p) < 2); set.flat = order.filter(p => rank(p) === 2); set.knobs = span(order.filter(p => rank(p) === 5)); set.drops = order.filter(p => p.role === 'drop'); set.far = Math.max(1, ...set.flat.map(p => Math.min(p.far, set.R[1])));
    const from = at; for (const p of order) if (p.cap) take(p.cap); set.caps = [from, at]; yield;
    set.va = gl.createVertexArray(); set.vb = gl.createBuffer(); set.ib = gl.createBuffer(); gl.bindVertexArray(set.va); gl.bindBuffer(gl.ARRAY_BUFFER, set.vb); gl.bufferData(gl.ARRAY_BUFFER, m.a.subarray(0, m.n * 9), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, set.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); for (const [l, n, o] of [[0, 4, 0], [1, 4, 16], [2, 1, 32]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 36, o); } gl.bindVertexArray(null);
    yield; set.verts = m.n; set.mesh = null; set.rows = Math.ceil(set.P.length / W) * ROWS; set.data = new Float32Array(W * set.rows * 4); set.tex = texture(gl, 'rgba32f', W, set.rows, set.data, { near: true }); this.pose(set, all, true);
  }
  gone(s) { const { gl } = this.kit; gl.deleteVertexArray(s.va); gl.deleteBuffer(s.vb); gl.deleteBuffer(s.ib); gl.deleteTexture(s.tex); if (this.cur === s) this.cur = null; }
  // 每一塊平常的姿勢。內容變了（例如選了別天、下一站變成現在）就換一個姿勢，自己彈過去
  pose(set, all, now) {
    all.forEach((q, i) => { const p = set.items[i]; if (!p || p.role === 'drop') return; if (set.neat) return this.tidy(p, q, now); const over = set.raft || p.on, o = { z: 0, tx: 0, ty: 0, rot: (p.seed - .5) * .014, ox: 0, oy: 0, dim: 0, flip: 0, gold: 0 }, s = p.seed > .5 ? 1 : -1, tok = q.tok.includes('day') && q.on ? [...q.tok, 'black'] : q.tok.includes('tab') && q.on ? [...q.tok, 'on'] : q.tok;
      for (const k of tok) { const d = over ? REST[k] : POSE[k] || REST[k]; if (!d) continue; if (over ? /^(sec|pri|chip|day|card|dot|go)$/.test(k) : /^(time|stop|day|tab|row|tile|ink|sec|pri|chip)$/.test(k)) { o.tx += (d.tx || 0) * s; o.ty += (d.ty || 0) * (k === 'stop' || k === 'row' ? s : 1); o.z += d.z || 0; if (d.flip) o.flip = 1; if (d.gold) o.gold = 1; if (k === 'tile') o.z += Math.round((p.seed * 7919 % 1 - .5) * 12); continue; } if (d.lean) { const l = p.far || 1; o.tx += (set.hole[0] - p.c[0]) / l * -.05; o.ty += .13 * Math.sign(p.c[1] - set.hole[1]) * -1; o.rot *= 2; } for (const [a, v] of Object.entries(d)) if (a === 'dim' || a === 'gold' || a === 'flip') o[a] = v; else if (a !== 'lean') o[a] += v; }
      if (over && q.on && tok.some(k => k === 'chip' || k === 'day')) { o.flip = 1; o.z = 14; } if (tok.includes('dot')) { if (tok.includes('now')) { o.gold = 1; o.z = 9; } else if (tok.includes('fix')) { o.flip = 1; o.z = 8; } else if (/done|skip/.test(tok)) { o.z = 1.5; o.dim = .22; } }
      if (q.pose) Object.assign(o, q.pose); { const w = tok.includes('left') || tok.includes('right') ? 100 : 200, l = w / p.hw; if (!over && l < 1) { o.tx *= l; o.rot *= l; if (w === 100) o.z += (1 - l) * 10; } } if (over && p.role === 'hole') o.rot = o.tx = o.ty = 0; if (over && p.role === 'item') { const lean = Math.min(1, 74 / Math.max(p.hw, 1)); o.tx *= lean; o.rot *= lean; } if (q.off) { o.z = over ? p.role === 'hole' ? 0 : p.role === 'knob' ? 2 : 1.2 : -2; o.flip = q.pose?.flip && p.role === 'knob' ? 1 : 0; o.gold = 0; o.tx *= .3; o.ty *= .3; o.dim = Math.max(o.dim, .05); } if (q.down && over && p.role === 'item') { o.z = Math.min(o.z, 3); o.tx *= .25; o.ty *= .25; } p.press = over ? Math.max(0, o.z - 2.2) / .62 : 21; this.settle_(p, o, now); });
    if (now) { for (const p of set.P) if (p.role === 'frag') p.fl = p.rest.flip; set.stale = 1; }      // 只有換了姿勢的塊會動，影子跟著它算就好，不用整頁重來
  }

  // 摺紙用的姿勢：都是平平整整的，只有紙舌翹起來
  tidy(p, q, now) {
    const o = { z: 0, tx: 0, ty: 0, rot: 0, ox: 0, oy: 0, dim: 0, flip: 0, gold: 0 }; let h = 0; for (const k of q.tok) { const d = FLAP[k]; if (d) for (const a in d) if (a === 'hinge') h = d[a]; else o[a] = d[a]; } if (q.tok.includes('dot')) { if (q.tok.includes('fix')) o.flip = 1; else if (/done|skip/.test(q.tok)) { o.z = 1; o.dim = .22; } } if (q.pose) Object.assign(o, q.pose);
    if (q.on && h) { o.flip = 1; h = .035; } if (q.off) { h = 0; o.z = p.role === 'hole' ? 0 : p.role === 'knob' ? 2 : .5; o.flip = q.pose?.flip && p.role === 'knob' ? 1 : 0; o.gold = 0; o.dim = p.role === 'hole' ? 0 : .04; } if (q.down) { h *= .12; o.z = Math.min(o.z, 2); }
    if (h) { o.ty = Math.min(h, 4.2 / p.hh); o.z = p.hh * o.ty + .6; } p.hinge = !!h; p.press = Math.max(0, o.z - 2.2) / .62; this.settle_(p, o, now);
  }
  settle_(p, o, now) { const was = p.rest; p.rest = o; if (now) { p.fl = o.flip; p.gold = o.gold; p.sc = o.sc ?? 1; } else if (['z', 'flip', 'gold', 'ox', 'oy', 'sc', 'tx', 'ty', 'rot', 'dim'].some(k => was[k] !== o[k])) { if (p.role === 'knob') p.ux += was.ox - o.ox; p.dz += was.z - o.z; p.ax += was.tx - o.tx; p.ay += was.ty - o.ty; p.live = 1; } }

  /* ----- 換到這一頁、每一格 ----- */
  enter(set) { if (this.cur === set) return; this.cur = set; for (const p of set.P) { p.dz = p.vz = p.ax = p.ay = p.wx = p.wy = p.ux = p.uy = p.vx = p.vy = p.fall = p.dead = p.rise = p.loose = p.dark = 0; p.q = null; p.w = [0, 0, 0]; p.live = 0; p.down = null; if (p.role !== 'puff') p.sc = p.rest.sc ?? 1; } set.stale = 1; }
  // 換頁：x 從 0 到 1。into 是裂開來，不然是合起來。離洞近的先裂，合的時候遠的先合
  opened(x, into) { this.gate = x == null ? null : { x, into }; }
  open(p, set) { const g = this.gate; if (!g) return 1;
    // 摺紙頁：紙還平平蓋著的時候底下先挖開，再掀起來；離開時紙先躺回去，洞才合上
    if (set.neat) { const h = p.role === 'hole'; return p.role === 'flat' ? 1 : g.into ? h ? ss(0, .30, g.x) : back1(sat((g.x - .20) / .78) ** 1.6) : h ? 1 - ss(.62, .96, g.x) : 1 - io(sat(g.x / .68)); }
    const d = Math.min(p.fix ? .9 : p.far / set.far, 1); if (g.into) { const x = sat((g.x - .40 * d) / .57); return p.role === 'drop' ? x : back1(x ** 1.7); } const x = (g.x - .03 - .20 * (1 - d)) / .70; return 1 - io(x); }
  put(set, p) {
    const D = set.data, R = p.rest, o = this.open(p, set), k = sat(o), i = p.i, at = (j, a, b, c, d) => { const n = (((i >> 9) * ROWS + j) * W + (i & (W - 1))) * 4; D[n] = a; D[n + 1] = b; D[n + 2] = c; D[n + 3] = d; }, [X, Y] = this.H;
    let x = p.c[0], y = p.c[1], z = 0, q, sc = p.sc, dark = p.dark + R.dim * k;
    if (p.role === 'drop') { const e = o, h = p.i * 1.7, u = X - x, v = Y - y, l = Math.hypot(u, v) || 1, g = p.suck ? e * e : Math.min(1, 70 * e * e / l); x += u * g + 9 * Math.sin(h) * e; y += v * g + 9 * Math.cos(h) * e; z = 5 * Math.sin(Math.min(e * 5, 3.1416)) - 210 * e * e; q = mul(axis(Math.sin(h), Math.cos(h * 1.3), .4, e * e * 3.2), [0, 0, 0, 1]); sc = e >= 1 ? 0 : 1 - (p.suck ? .92 : .55) * e * e; dark = sat(e * e * 1.15); }
    else {
      x += R.ox * k + p.ux; y += R.oy * k + p.uy; const f = p.fl * ss(.1, .95, k), hop = this.gate?.into && !(set.neat && p.role === 'hole') ? 7 * Math.sin(Math.PI * k) : 0; z = R.z * o + p.dz + hop + 30 * Math.sin(Math.PI * f) - 120 * p.rise * p.rise;
      q = mul(lean(R.tx * o + p.ax, R.ty * o + p.ay), axis(0, 0, 1, R.rot * k)); if (p.q0) q = mul(q, p.q0); if (f) q = mul(q, axis(1, 0, 0, Math.PI * f)); if (p.q) q = mul(p.q, q); if (p.role === 'chip' || p.role === 'flow' || p.role === 'puff') sc *= k; sc *= 1 - .55 * p.rise; dark = Math.max(dark, p.rise);
      if (p.fall > 0) { const e = p.fall, a = e * 2.6, u = x - X, v = y - Y; x = X + (u * Math.cos(a) - v * Math.sin(a)) * (1 - e); y = Y + (u * Math.sin(a) + v * Math.cos(a)) * (1 - e); z -= 60 * e; sc *= 1 - e; dark = Math.max(dark, e * e); } if (p.dead > 0) sc = 0;
    }
    if (p.role === 'hole') sc *= k; if (p.on) { const a = p.on, g = turn(a.Q, [x - a.c[0], y - a.c[1], z]); x = a.at[0] + g[0] * a.S; y = a.at[1] + g[1] * a.S; z = a.at[2] + g[2] * a.S; q = mul(a.Q, q); sc *= a.S; dark = Math.max(dark, a.D); } p.Q = q; p.S = sc; p.D = dark;
    at(0, x, y, z, k < 1 && p.role !== 'drop' ? o : 1); if (p.role === 'drop') at(0, x, y, z, Math.min(o * 3, 1)); at(1, ...q); at(2, p.c[0], p.c[1], p.loose, dark); at(3, sc, p.gold * k, (p.fix || 0) + 2 * p.layer, p.th); p.at = [x, y, z]; p.moved = 1;
  }
  // H：洞現在在哪（頁面上的位置）。calm：減少動態效果。amb：平常自己在動的（白線、碎屑）走多少時間，停下來是 0
  step(dt, H, calm, amb = dt) {
    const set = this.cur; if (!set) return; this.H = H; this.t += calm ? 0 : amb; this.dt = dt; const n = Math.max(1, Math.ceil(dt / .009)), h = dt / n, hot = [], pull = this.pull > .006 ? this.pull : 0;      // 拉力小到看不出來就當沒有，不然洞邊的碎片每一格都被叫醒，影子一直重算
   
    for (const p of set.P) {
      if (p.role === 'drop') continue; const goal = p.rest.gold || 0; if (Math.abs(p.gold - goal) > .001) { p.gold += clamp(goal - p.gold, -dt * 2.5, dt * 2.5); hot.push(p); }
      if (p.role === 'flow') { if (amb > 0) this.drift(p, amb); continue; } if (p.role === 'puff') { if (p.life > 0) this.puffing(p, dt); continue; }
      const idle = !calm && amb > 0 && p.near > 0 && p.role === 'frag', far = Math.hypot(p.c[0] + p.ux - H[0], p.c[1] + p.uy - H[1]); if (pull > 0 && p.role !== 'item' && far < 60 + 190 * pull) p.live = 1; if (this.haul && far < 260 && !set.raft) p.live = 1;
      if (p.live || p.down) { for (let i = 0; i < n; i++) this.move(p, h, H, pull, calm); hot.push(p); } if (idle) { const k = p.near; p.bob = 1; p.dz0 = Math.sin(this.t * .7 + p.i * 2.1) * 2.6 * k; } if (p.bob || p.live || p.down) p.soft = 1;
    }
    // 只重寫有動的那幾塊
    if (this.gate || set.stale) { for (const p of set.P) this.put(set, p); set.all = 1; } else for (const p of set.P) if (p.soft || p.role === 'flow' && amb > 0 || p.life > 0 || p.on?.moved || hot.includes(p)) { if (p.dz0) { p.dz += p.dz0; p.ax += p.dz0 * .012; this.put(set, p); p.dz -= p.dz0; p.ax -= p.dz0 * .012; } else this.put(set, p); p.soft = 0; }
    if (this.gate) this.was = 1; else if (this.was) { this.was = 0; set.stale = 1; for (const p of set.P) this.put(set, p); }
    set.fresh = 1; for (const p of set.P) p.moved = 0; this.busy = hot.length > 0;
    // 影子：整頁重算分成幾格做，平常只算有動到的那附近
    if (set.stale) { set.stale = 0; const y = this.up || 0, T = set.tall, Hh = set.R[1], see = [y - 20, Math.min(T, y + Hh + 20)]; this.jobs = [['h', -PAD, T], ...[0, 1, 2, 3].map(i => ['l', see[0] + (see[1] - see[0]) * i / 4, see[0] + (see[1] - see[0]) * (i + 1) / 4]), ['l', T - 150, T], ['l', -PAD, see[0]], ['l', see[1], T]].filter(j => j[2] - j[1] > 1); }
    if (hot.length && !this.gate) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of hot) { if (p.loose > .5 && p.role === 'chip') continue; const e = 34, l = p.role === 'knob' ? p.lx ?? p.at[0] : p.at[0]; p.lx = p.at[0]; x0 = Math.min(x0, l - p.hw - e, p.at[0] - p.hw - e, p.c[0] - p.hw - e); x1 = Math.max(x1, l + p.hw + e, p.at[0] + p.hw + e, p.c[0] + p.hw + e); y0 = Math.min(y0, p.at[1] - p.hh - e, p.c[1] - p.hh - e); y1 = Math.max(y1, p.at[1] + p.hh + e, p.c[1] + p.hh + e); } this.spot = x1 > x0 ? [x0, y0, x1, y1] : null; } else this.spot = null;
  }
  // 一塊紙被按、被推、被洞拉的反應
  move(p, h, H, pull, calm) {
    const item = /item|bit|knob|hole/.test(p.role), R = p.rest; if (p.dead > 0) { if ((p.dead -= h) <= 0) { p.dead = 0; p.fall = 0; p.rise = 1; p.ux = p.uy = p.vx = p.vy = 0; p.q = null; p.w = [0, 0, 0]; p.loose = 0; } return; } if (p.fall > 0) { if ((p.fall += h / .42) >= 1) { p.fall = 1; p.dead = 1.8 + 2 * hash(p.i, this.t); } return; } if (p.rise > 0) p.rise = Math.max(0, p.rise - h / 1.1);
    // 往下沉、往手指那邊歪，放開彈回來
    let z = 0, tx = 0, ty = 0; const f = p.down; if (f) { const a = clamp((f[0] - p.c[0]) / p.hw, -1, 1), b = clamp((f[1] - p.c[1]) / p.hh, -1, 1), d = p.press ?? 21; z = -d * .62; tx = -a * d * .62 / Math.max(p.hw, 26); ty = -b * d * .55 / Math.max(p.hh, 26); if (p.press < 21) { tx *= .35; ty *= .35; } if (p.hinge) { z = .7 - R.z; tx = -a * .012; ty = -R.ty * .92; } }
    // 洞被拖過來：附近的紙往它那邊倒
    if (this.haul && item && !p.fix) { const a = H[0] - p.c[0], b = H[1] - p.c[1], l = Math.hypot(a, b) + 1, k = this.haul * Math.exp(-l * l / 26000); tx -= a / l * k * 9 / Math.max(p.hw, 20); ty -= b / l * k * 9 / Math.max(p.hh, 20); z -= 5 * k; }
    const w = f ? 26 : 19, c = calm ? 2 * w : f ? 26 : 7.5, s = (x, v, to) => (v += ((to - x) * w * w - v * c) * h, [x + v * h, v]); [p.dz, p.vz] = s(p.dz, p.vz, z); [p.ax, p.wx] = s(p.ax, p.wx, tx); [p.ay, p.wy] = s(p.ay, p.wy, ty);
    if (p.role === 'knob') { [p.ux, p.vx] = ((x, v) => (v += (-x * 620 - v * 34) * h, [x + v * h, v]))(p.ux, p.vx); [p.sc, p.vs] = ((x, v) => (v += (((R.sc ?? 1) - x) * 520 - v * 30) * h, [Math.max(0, x + v * h), v]))(p.sc, p.vs); }
    p.vf += ((R.flip - p.fl) * 90 - p.vf * 15) * h; p.fl += p.vf * h;
    if (!item) { const x = p.c[0] + p.ux, y = p.c[1] + p.uy, a = H[0] - x, b = H[1] - y, r = Math.hypot(a, b) + .1, l = Math.hypot(p.ux, p.uy), g = (52000 * ss(6, 46, l) + 2.6e6 * pull) / Math.max(r, 46) ** 2, k = p.role === 'chip' ? 1.5 : 2.2; p.vx += (a / r * g - p.ux * k - p.vx * 1.7) * h; p.vy += (b / r * g - p.uy * k - p.vy * 1.7) * h; p.ux += p.vx * h; p.uy += p.vy * h; if (r < H[2] * HOLE * .8 && (l > 7 || pull > .02)) p.fall = .001;
      // 被撥的時候會翻，慢慢轉回來
      const e = Math.exp(-h * (l > 14 ? .7 : 2.6)); if (p.q || Math.hypot(...p.w) > .02) { p.q ||= [0, 0, 0, 1]; const sg = p.q[3] < 0 ? -1 : 1, t = l > 14 ? 1.2 : 12; for (let i = 0; i < 3; i++) p.w[i] = (p.w[i] - p.q[i] * sg * 2 * t * h) * e; const m = Math.hypot(...p.w); if (m > 1e-4) p.q = mul(axis(...p.w, m * h), p.q); const q = Math.hypot(...p.q); p.q = p.q.map(v => v / q); }
      p.loose += (ss(1.5, 9, l + Math.hypot(...p.w) * 2) - p.loose) * Math.min(1, h * 14); p.dz += (Math.min(22, Math.hypot(p.vx, p.vy) * .10) - p.dz) * Math.min(1, h * 5); }
    if (!f && Math.abs(p.dz) + Math.abs(p.vz) * .05 + Math.abs(p.ax) * 40 + Math.abs(p.ay) * 40 + Math.abs(p.wx) + Math.abs(p.wy) + Math.abs(p.fl - R.flip) * 60 + Math.abs(p.vf) < .06 && Math.hypot(p.ux, p.uy) + Math.hypot(p.vx, p.vy) + (p.role === 'knob' ? Math.abs(p.sc - (R.sc ?? 1)) * 9 + Math.abs(p.vs) : 0) < .12 && Math.hypot(...p.w) < .03 && p.rise <= 0 && !(this.haul > .01)) { p.live = 0; p.dz = p.vz = p.ax = p.ay = p.wx = p.wy = p.vf = p.ux = p.uy = p.vx = p.vy = p.loose = 0; if (p.role === 'knob') p.sc = R.sc ?? 1; p.fl = R.flip; p.q = null; p.w = [0, 0, 0]; }
  }
  // 在縫底下一直往洞漂的碎屑。走的路跟白線一樣
  at(t, a0) { const [X, Y, M] = this.H, r = Math.pow(Math.max(t, 0) * 1.6 * 3600, 1 / 1.6) + M * 2.4, a = a0 + TWIST * wound(r, near(M)), inc = 1.14 * (1 - .72 * ss(90, 430, r)), x = Math.cos(a) * r, y = Math.sin(a) * r * Math.cos(inc), c = Math.cos(.46), s = Math.sin(.46); return [X + c * x - s * y, Y - (s * x + c * y), r]; }
  drift(p, dt) { if (!this.T0) this.T0 = Math.pow(this.kit.R[1] * 1.02, 1.6) / 1.6 / 3600; if (!this.calm || p.life == null) { p.t0 -= dt * p.sp * .24 / this.T0; p.life = 1; } if (p.t0 <= 0) { p.t0 = 1; p.a0 = Math.random() * TAU; } const [x, y, r] = this.at(p.t0 * this.T0, p.a0), k = p.t0; p.ux = x - p.c[0]; p.uy = y - p.c[1]; p.dz = -p.dn; p.loose = 1; p.sc = ss(0, .02, k) * ss(1, .94, k) * ss(this.H[2] * 2.4, this.H[2] * 6, r) * .9; p.q = axis(Math.sin(p.i), Math.cos(p.i * 3.1), .3, this.t * (1.2 + p.sp) + p.i); p.dark = .30; }
  puff(x, y, n, dx = 0, dy = 0) { const set = this.cur; for (const p of set.P) { if (n <= 0) return; if (p.role !== 'puff' || p.life > 0) continue; n--; p.life = 1; p.ux = x + (Math.random() - .5) * 60 - p.c[0]; p.uy = y - p.c[1]; p.dz = -6; p.vx = dx + (Math.random() - .5) * 50; p.vy = dy + 22 + Math.random() * 40; p.vz = 30 * Math.random(); p.loose = 1; p.q = null; p.spin = [Math.random() - .5, Math.random() - .5, Math.random() - .5, 4 + Math.random() * 8]; p.ph = 0; } }
  puffing(p, dt) { const [X, Y] = this.H, a = X - p.c[0] - p.ux, b = Y - p.c[1] - p.uy, r = Math.hypot(a, b) + 1; p.life -= dt / 1.9; const g = 90 + 9000 / r; p.vx += (a / r * g - p.vx * .6) * dt; p.vy += (b / r * g - p.vy * .6) * dt; p.vz -= 130 * dt; p.ux += p.vx * dt; p.uy += p.vy * dt; p.dz = Math.max(-190, p.dz + p.vz * dt); p.ph += dt * p.spin[3]; p.q = axis(p.spin[0], p.spin[1], p.spin[2], p.ph); p.sc = Math.max(0, Math.min(1, p.life * 2.2)) * ss(10, 70, r); p.dark = sat(-p.dz / 220); if (p.life <= 0) p.sc = 0; p.soft = 1; }

  /* ----- 手指 ----- */
  // 這一點底下是哪一塊（螢幕上的位置）
  hit(x, y) { const set = this.cur; if (!set) return null; let best = null; for (const p of set.P) { if (p.role !== 'item' && p.role !== 'frag') continue; if (p.dead || p.fall) continue; const z = p.rest.z + (p.on ? p.on.rest.z : 0), a = x - p.rest.ox - p.ux, b = y + (p.fix ? set.fy : this.up) + K * z - p.rest.oy - p.uy; if (p.rest.sc === 0) continue; if (Math.abs(a - p.c[0]) > p.hw + 1 || Math.abs(b - p.c[1]) > p.hh + 1 || !inside(p.V, a, b)) continue; const h = z + (p.fix ? 100 : 0) + (p.on ? 60 : 0); if (!best || h > best.h) best = { p, h, a, b }; } return best; }
  press(x, y) { const h = this.hit(x, y); if (this.held && this.held !== h?.p) this.let(); if (!h) return null; const p = h.p; if (p.role === 'item') { if (this.held !== p && p.press > 1) this.puff(clamp(h.a, p.c[0] - p.hw + 10, p.c[0] + p.hw - 10), p.c[1] + p.hh - 2, p.hh < 12 ? 1 : 3); p.down = [h.a, h.b]; p.live = 1; this.held = p; } return p; }
  let() { if (this.held) { this.held.down = null; this.held.live = 1; } this.held = null; }
  // 手指划過去：小碎片被撥開，撥得快會翻過來
  stir(x, y, dx, dy, tap) { const set = this.cur; if (!set) return; const Y = y + this.up, s = Math.hypot(dx, dy); for (const p of set.flat) { if (p.role !== 'frag' && p.role !== 'chip' || p.fall || p.dead) continue; const a = p.c[0] + p.rest.ox + p.ux - x, b = p.c[1] + p.rest.oy + p.uy - K * p.rest.z - Y, l = Math.hypot(a, b) + .1, far = 26 + Math.min(p.hw, p.hh); if (l > far || !p.near && !tap) continue; const k = 1 - l / far, big = Math.min(1, 14 / Math.max(6, (p.hw + p.hh) / 2)), v = tap ? 34 * k : 0; p.vx += (dx * 7.5 * k + a / l * (v + s * 2.4 * k)) * (.35 + .65 * big); p.vy += (dy * 7.5 * k + b / l * (v + s * 2.4 * k)) * (.35 + .65 * big); const m = Math.hypot(p.vx, p.vy); if (m > 420) { p.vx *= 420 / m; p.vy *= 420 / m; } p.w[0] += dy * .30 * k * big; p.w[1] -= dx * .30 * k * big; p.w[2] += (a * dy - b * dx) / l * .10 * k; p.live = 1; } }

  /* ----- 畫 ----- */
  _size(set) { const { kit } = this, gl = kit.gl, w = set.R[0] + PAD * 2, h = set.tall + PAD * 2, a = Math.min(2, 4096 / h, 4096 / w), b = Math.min(LUM, 4096 / h), L = set.layers, key = [w, h, L].join(); if (this.key === key) return; this.key = key; this.sh?.gone(); this.lm?.gone(); this.sh = depthMap(gl, Math.round(w * a), Math.round(h * a)); this.lm = fbo(gl, 'rgba8', Math.min(4096, Math.round(w * b * L)), Math.round(h * b)); gl.bindFramebuffer(gl.FRAMEBUFFER, this.lm.f); gl.clearColor(1, 1, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
  _own() { const { kit } = this, k = kit.w + 'x' + kit.h; if (this.mine?.k !== k) { this.mine?.gone(); this.mine = fbo(kit.gl, 'rgba8', kit.w, kit.h, { ms: 4, depth: true }); this.mine.k = k; } return this.mine; }
  _run(set, P, list, more) { const { gl } = this.kit; P.tex('uD', set.tex); gl.bindVertexArray(set.va); for (const [a, b] of list) if (b > a) gl.drawElements(gl.TRIANGLES, b - a, gl.UNSIGNED_INT, a * 4); gl.bindVertexArray(null); }
  // 頁面上 y0 到 y1 之間要畫哪幾段
  _span(set, y0, y1) { const L = set.flat, o = []; const A = set.always; if (A.length) o.push([A[0].from, A[A.length - 1].from + A[A.length - 1].count]); let a = -1, b = -1; for (const p of L) { if (p.c[1] + p.hh + 40 < y0 && !p.loose || p.c[1] - p.hh - 40 > y1 && !p.loose) continue; if (a < 0) a = p.from; b = p.from + p.count; } if (a >= 0) o.push([a, b]); return o; }
  // 光的方向看一次高度、再算照不照得到。box 是頁面上的哪一塊
  _light(set, what, [x0, y0, x1, y1]) {
    const { kit } = this, gl = kit.gl, w = set.R[0] + PAD * 2, h = set.tall + PAD * 2, T = what === 'h' ? this.sh : this.lm, P = this.P[what === 'h' ? 'high' : 'light'].use(kit, T), cut = [Math.floor((x0 + PAD) / w * T.w), Math.floor((y0 + PAD) / h * T.h), Math.ceil((x1 - x0) / w * T.w) + 1, Math.ceil((y1 - y0) / h * T.h) + 1]; if (what === 'l') { cut[0] = 0; cut[2] = T.w; } P.set('uAt', 0, 0, w, h).set('uLy', set.layers).set('uCut', 0); gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.max(0, cut[0]), Math.max(0, cut[1]), Math.max(0, cut[2]), Math.max(0, cut[3]));
    if (what === 'h') { gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); this._run(set, P, this._span(set, y0 - 30, y1 + 30)); if (set.caps[1] > set.caps[0]) { P.set('uCut', 1); gl.depthFunc(gl.ALWAYS); this._run(set, P, [set.caps]); P.set('uCut', 0); gl.depthFunc(gl.LESS); } this._run(set, P, [set.knobs]); gl.disable(gl.DEPTH_TEST); } else { P.tex('uSh', this.sh); this._run(set, P, [...this._span(set, y0, y1), set.knobs]); } gl.disable(gl.SCISSOR_TEST);
  }
  // 影子：有塊動了就重算那附近
  _shade(set, v) {
    const [RW] = set.R, both = (a, b) => a && b ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : a || b; this._size(set); if (this.jobs.length && !v.now) this.miss = both(this.miss, this.spot); else if (!this.gate) { this.spot = both(this.spot, this.miss); this.miss = null; } if (set.fresh) { set.fresh = 0; this._upload(set); }
    if (this.jobs.length) { const g = this.gate, all = v.now, k = g ? 1 : 2; if (g) { const G = this.gate; this.gate = null; if (this.jobs[0][0] === 'h') { const keep = set.data.slice(); for (const p of set.P) this.put(set, p); this._upload(set); this.lit = set.data.slice(); set.data.set(keep); } this.gate = G; } const rest = g && this.lit; if (rest) this._upload(set, this.lit); for (let i = 0; this.jobs.length && (all || i < k); i++) { const j = this.jobs.shift(); this._light(set, j[0], [-PAD, j[1], RW + PAD, j[2]]); if (j[0] === 'h' && this.jobs.length) i--; } if (rest) this._upload(set); if (!this.jobs.length) this.lit = null; }
    else if (this.spot && !this.gate) { const [a, b, c, d] = this.spot; this._light(set, 'h', [a - 30, b - 30, c + 30, d + 30]); this._light(set, 'l', this.spot); }
  }
  // 紙和縫。view：只畫畫面上的一段（[從第幾列像素, 幾列]），給擺在別的紙上面的用，沒有紙的地方留空
  _sheets(set, v, pic, view) {
    const { kit } = this, gl = kit.gl, [RW, RH] = set.R, up = v.up, at = [up, set.fy, RW + PAD * 2, set.tall + PAD * 2], h = v.hole, port = () => { if (view) { gl.viewport(0, -view[0], pic.w, pic.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, pic.w, view[1]); } }, all = P => { port(); return overs(P, v).set('uC', h.x, h.y, h.M, h.inc).set('uTl', Math.cos(h.tilt), Math.sin(h.tilt), h.out, v.spin).set('uNe', set.neat || 0).tex('uPr', v.print).tex('uTx', v.words).tex('uGeo', v.geo).set('uAt', ...at).set('uLy', set.layers); };
    let P = this.P.slab.use(kit, pic); port(); gl.clearColor(0, 0, 0, view ? 0 : 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    all(P).tex('uSh', this.sh).tex('uLm', this.lm).set('uBd', v.band[0], v.band[1], v.wup, v.shift).set('uPl', ...v.tense).set('uAw', v.away, set.neat ? 0 : Math.sin(this.t * .11) * .10, set.neat ? .05 : Math.cos(this.t * .083) * .05).set('uRv', v.reveal).set('uTb', !view && set.items.some(p => p.fix) ? v.tabTop : 1e5);
    const list = this._span(set, up - 20, up + RH + 30); if (this.gate && set.drops.length) { const D = set.drops; list.push([D[0].from, D[D.length - 1].from + D[D.length - 1].count]); } this._run(set, P, [...list, set.knobs]);
    // 縫裡。掉下去的那幾塊，字浮在黑的上面，線要讓開
    P = this.P.sky.use(kit, pic); const lo = new Float32Array(32); if (view) set.items.filter(p => p.role === 'item' && p.hh * 2 > 20 && p.c[1] + p.hh > up - 20 && p.c[1] - p.hh < up + RH + 20).slice(0, 8).forEach((p, i) => lo.set([p.c[0] - p.hw, p.c[1] - p.hh, p.c[0] + p.hw, p.c[1] + p.hh], i * 4)); else set.items.filter(p => p.role === 'drop' && p.c[1] + p.hh > up - 20 && p.c[1] - p.hh < up + RH + 20).slice(0, 8).forEach((p, i) => lo.set([p.c[0] - p.hw, p.c[1] - p.hh, p.c[0] + p.hw, p.c[1] + p.hh], i * 4));
    all(P).arr('uLo', 4, lo).set('uBd', v.band[0], v.band[1], v.wup, 0).set('uFw', this.t * .24, set.neat ? 0 : 1, near(h.M), v.reveal * (1 - sat(v.away * 1.6))); if (set.caps[1] > set.caps[0]) { P.set('uCap', 1); this._run(set, P, [set.caps]); } if (!view) P.set('uCap', 0).full(); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST);
  }
  // 把抹過鋸齒的結果搬出來
  // 抹鋸齒的畫布只能原地搬，要放到別的高度就先搬進它自己的圖，再搬一次
  _settle(pic, to, w, h, y = 0) { const { gl } = this.kit; if (y && pic.ms) { this._settle(pic, pic, w, h); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, pic.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.f); gl.blitFramebuffer(0, 0, w, h, 0, y, w, y + h, gl.COLOR_BUFFER_BIT, gl.NEAREST); return; } gl.bindFramebuffer(gl.READ_FRAMEBUFFER, pic.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.f); if (gl.tiled) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]); gl.blitFramebuffer(0, 0, w, h, 0, y, w, y + h, gl.COLOR_BUFFER_BIT, gl.NEAREST); if (gl.tiled) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]); }
  // v：這一格的數值（見 universe.js 的 chips）；to：畫到哪
  draw(set, v, to) {
    const { kit } = this, h = v.hole; this._shade(set, v); const pic = this.board() || this._own(); this._sheets(set, v, pic); this._settle(pic, pic, pic.w, pic.h);
    overs(this.P.last.use(kit, to), v).set('uC', h.x, h.y, h.M, h.inc).set('uTl', Math.cos(h.tilt), Math.sin(h.tilt), h.out, v.spin).tex('uGeo', v.geo).tex('uT', pic).set('uEt', v.eat, v.dim, v.leaf).set('uRaw', to ? 1 : 0).full();
  }
  _upload(set, d = set.data) { const { gl } = this.kit; gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D, set.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, set.rows, gl.RGBA, gl.FLOAT, d); }
}

/* ───── 擺在一張完整的紙上的幾塊 ───── */
// 按鈕、輸入框、提示、「現在」頁上斷成兩半的那一條。畫好存成一長條（跟著紙捲，不用重畫），有東西動了才重畫那幾列，最後疊到那張紙上（world.js 的 raft_）
// 面板和提示共用一張：提示在最上面 SLIP_ 那麼高，下面是面板
const SLIP_ = 220;
export class Deck {
  constructor(kit) { this.kit = kit; this.t = null; }
  get k() { return this.kit.h / this.kit.R[1]; }
  get base() { return Math.ceil(SLIP_ * this.k); }
  room(n) { const { kit } = this, h = this.base + n, t = this.t; if (t && t.w === kit.w && t.h >= h) return false; t?.gone(); this.t = fbo(kit.gl, 'rgba8', kit.w, h); return true; }
}
export class Raft {
  // slot：0 頁面上的、1 面板上的、2 提示。rise 從 0 到 1 是從紙上掀起來，sink 是躺回去
  constructor(kit, slabs, slot = 0, deck = null) { this.kit = kit; this.S = new Slabs(kit, slabs.board, slabs.P); this.from = slabs; this.slot = slot; this.deck = deck; this.own = null; this.box = [0, 0, 0, 0]; this.rows = [0, 1]; this.k = 1; this.list = []; this.n = 0; this.rise = 1; this.sink = 0; this.for = null; this.off = 0; this.a = this.b = this.w0 = 0; this.hot = null; this.all = 0; this.drawn = 0; }
  get on() { return this.list.length > 0; }
  get t() { return this.deck ? this.deck.t : this.own; }
  get busy() { return this.on && this.near_ && (this.S.busy || this.live || !!this.S.gate || !!this.all || !!this.hot || this.b <= this.a); }
  // list：有哪幾塊（read.js 的 shards）。y0 y1：畫面上從哪到哪會看到；off：紙捲了多少（清單上的位置減掉它才是螢幕上的）；mark：印的字換過沒有
  set(list, { high, hole, y0 = 0, y1 = this.kit.R[1], off = 0, neat = 0, mark = 0, calm } = {}) {
    const was = this.on; this.list = list; if (!list.length) { this.box = [0, 0, 0, 0]; this.S.gate = null; this.a = this.b = 0; this.near_ = false; this.now = null; this.S.cur = null; return; } this.view = [y0, y1]; this.span = [Math.max(0, Math.min(...list.map(q => q.y)) - 34), Math.max(...list.map(q => q.y + q.h)) + 46]; if (!was) { this.rise = this.slot || calm ? 1 : 0; this.sink = 0; this.k = 1; }
    const g = this.S.raft(list, { high, hole, neat }), old = this.now; let r; do r = g.next(); while (!r.done); this.now = r.value; this.S.enter(this.now); if (old !== this.now || mark !== this.mark) this.all = 1; this.mark = mark; this.live = this.now.P.some(p => p.live); this.off = off; this.look();
  }
  // 現在畫面上看得到的是哪幾列（那一長條上的像素）
  look() { const k = this.kit.h / this.kit.R[1], [a, b] = this.span, [y0, y1] = this.view; this.lo = Math.floor(a * k); this.hi = Math.ceil(b * k); this.see = [Math.max(this.lo, Math.floor((this.off + y0) * k)), Math.min(this.hi, Math.ceil((this.off + y1) * k))]; this.near_ = this.see[1] > this.see[0] + 2; this.place(); }
  place() { const k = this.kit.h / this.kit.R[1], H = this.t?.h || 1, o = (this.deck && this.slot === 1 ? this.deck.base : 0) - this.w0; if (!this.near_ || this.b <= this.a) { this.box = [0, 0, 0, 0]; return; } this.box = [0, this.a / k - this.off, this.kit.R[0], this.b / k - this.off]; this.rows = [(this.a + o) / H, (this.b + o) / H]; }
  scroll(off) { if (this.off === off) return; this.off = off; if (this.on) this.look(); }
  leave(calm) { if (this.on && !this.slot) { this.sink = 1e-4; if (calm) this.drop(); } }
  drop() { if (!this.slot) { this.set([]); this.for = null; } }
  // H：洞在這張紙上的哪裡。amb：黑縫裡的線走多快（停下來就是 0）
  step(dt, H, off, calm, amb = dt) {
    if (!this.on) return; const S = this.S, k = this.kit.h / this.kit.R[1]; S.up = this.off; this.scroll(off); S.up = off;
    if (this.sink > 0) { this.sink = Math.min(1, this.sink + dt / .30); S.opened(this.sink, false); this.k = Math.min(1, (1 - this.sink) * 6); this.all = 1; } else if (this.rise < 1) { this.rise = Math.min(1, this.rise + dt / .62); S.opened(this.rise < 1 ? this.rise : null, true); this.all = 1; }
    S.step(dt, H, calm, amb); this.live = this.now.P.some(p => p.live || p.down); if (S.gate) this.all = 1; else if (S.spot) { const a = Math.floor((S.spot[1] - 8) * k), b = Math.ceil((S.spot[3] + 8) * k); this.hot = this.hot ? [Math.min(a, this.hot[0]), Math.max(b, this.hot[1])] : [a, b]; } if (!calm && amb > 0 && !this.now.neat && this.now.caps[1] > this.now.caps[0] && ++this.n % 2 === 0) this.all = 1;
  }
  press(x, y) { if (!this.on || y < this.view[0] || y > this.view[1]) return null; const p = this.S.press(x, y); if (p) this.live = true; return p; }
  let() { if (this.S.held) this.live = true; this.S.let(); }
  get wants() { return this.on && this.near_ && (this.all || this.hot || this.S.jobs.length || this.a > this.see[0] || this.b < this.see[1]); }
  // more：看得到的都好了以後，再往上下先多畫幾列，捲過去就不用等
  draw(v, more = 0) {
    if (!this.on || !this.near_) return false; const { kit, S } = this, k = kit.h / kit.R[1], [s0, s1] = this.see, n = this.hi - this.lo, most = this.slot === 2 ? this.deck.base : Math.min(n, Math.floor(kit.h * 2.2));
    if (this.deck) { if (this.deck.room(this.slot === 1 ? most : 0)) for (const r of this.deck.all) r.all = 1; } else if (!this.own || this.own.w !== kit.w || this.own.h < most || this.own.h > most * 3 + 400) { this.own?.gone(); this.own = fbo(kit.gl, 'rgba8', kit.w, Math.ceil(most / 64) * 64); this.all = 1; }
    if (this.all) this.a = this.b = s0; if (s0 < this.w0 || s1 > this.w0 + most || this.w0 < this.lo) { this.w0 = Math.round(clamp(s0 - (most - (s1 - s0)) * .3, this.lo, Math.max(this.lo, this.hi - most))); this.a = this.b = s0; } if (this.b <= s0 || this.a >= s1) this.a = this.b = s0;
    const list = [], end = Math.min(this.hi, this.w0 + most); if (this.hot && !this.all) { const a = Math.max(this.hot[0], this.a), b = Math.min(this.hot[1], this.b); if (b > a) list.push([a, b]); } if (this.a > s0) { list.push([s0, this.a]); this.a = s0; } if (this.b < s1) { list.push([this.b, s1]); this.b = s1; }
    if (!list.length && more) { if (this.b < end) { const b = Math.min(end, this.b + more); list.push([this.b, b]); this.b = b; } else if (this.a > this.w0) { const a = Math.max(this.w0, this.a - more); list.push([a, this.a]); this.a = a; } } this.all = 0; this.hot = null; if (!list.length) { this.place(); return false; }
    S._shade(this.now, { ...v, now: true }); const pic = S.board() || this.from._own(), base = (this.deck && this.slot === 1 ? this.deck.base : 0) - this.w0;
    for (let [a, b] of list) while (a < b) { const m = Math.min(b - a, kit.h), up = a / k; S._sheets(this.now, { ...v, up, hole: { ...v.hole, y: v.hole.y - up } }, pic, [0, m]); S._settle(pic, this.t, kit.w, m, base + a); this.drawn += m / kit.h; a += m; } this.place(); return true;
  }
  gone() { for (const s of [...this.S.sets]) this.S.gone(s); this.S.sets = []; this.own?.gone(); this.own = null; this.list = []; }
}
