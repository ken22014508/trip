// 紙被黑洞抓住、往裡擰：一張繞著洞的網，每一格的長度都不肯變，擠不下的地方自己拱起來變成皺褶。
// 長度用「抓住紙的那一圈」當 1。網子在處理器上算（粗的），放大、磨利、照光在顯示卡上算（細的）。
import { Prog, fbo, texture, settle, clamp, ss, rnd } from './kit.js';
const TAU = Math.PI * 2;
export class Spr { constructor(x = 0, k = 90, d = 10) { Object.assign(this, { x, v: 0, to: x, k, d }); } step(dt) { for (let n = Math.ceil(dt / .01), h = dt / n; n--;) { this.v += ((this.to - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; } return this.x; } }
export const SW = 3.6, IDLE = .62;                // 皺褶那張圖蓋到幾倍遠、平常抓多緊
const CF = 4, CA = 84, CR = 30, CI = .84, CO = 5.4, BEND = .3, CLO = { tw: 1.4, pull: .54, gr: .0014, gt: .0068, tab: .0008, far: .02, press: .004, damp: .92, sub: 4, down: .9, in: 1.6, un: .12, rid: .8 };
export class Cloth {
  constructor() {
    const n = CA * CR, q = this.q = Float32Array.from({ length: CR }, (_, j) => CI * Math.pow(CO / CI, j / (CR - 1))); this.n = n; this.X = new Float32Array(n * 2); this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.g = new Float32Array(n * 3); this.w = new Float32Array(n); this.D = new Float32Array(CR * (CA + 1) * 4); this.on = 0; this.t = 0; this.a = 0; this.tug = 0; this.cx = this.cy = 0;
    for (let j = 0; j < CR; j++) for (let i = 0; i < CA; i++) { const k = j * CA + i, a = i / CA * TAU; this.X[k * 2] = q[j] * Math.cos(a); this.X[k * 2 + 1] = q[j] * Math.sin(a); }
    // 哪兩點之間的距離要守住：旁邊、上下、斜的，還有隔一格的（紙不肯折太小）
    const A = [], B = [], L = [], S = []; const add = (i, j, u, v, s) => { if (v >= CR) return; const a = j * CA + i, b = v * CA + (u + CA) % CA; A.push(a); B.push(b); L.push(Math.hypot(this.X[a * 2] - this.X[b * 2], this.X[a * 2 + 1] - this.X[b * 2 + 1])); S.push(s); };
    for (let j = 0; j < CR; j++) for (let i = 0; i < CA; i++) { add(i, j, i + 1, j, 1); add(i, j, i, j + 1, 1); add(i, j, i + 1, j + 1, 1); add(i, j, i - 1, j + 1, 1); add(i, j, i + 2, j, BEND); add(i, j, i, j + 2, BEND); }
    this.A = Int32Array.from(A); this.B = Int32Array.from(B); this.L = Float32Array.from(L); this.S = Float32Array.from(S); for (let c = 0; c < A.length; c++) { this.w[A[c]] += S[c]; this.w[B[c]] += S[c]; }
    this.z0 = new Float32Array(n); this.sp = .5; this.left = 0; this.k = new Spr(IDLE, 30, 6); this.flat(4);
  }
  // 攤平，重新開始。seed 決定皺褶長在哪裡
  flat(seed) { const r = rnd(seed * 97 + 11); for (let k = 0; k < this.n; k++) this.z0[k] = (r() + r() + r() - 1.5) * .03 * ss(4.6, 3.2, this.q[k / CA | 0]); for (let k = 0; k < this.n; k++) { this.p[k * 3] = this.o[k * 3] = this.X[k * 2]; this.p[k * 3 + 1] = this.o[k * 3 + 1] = this.X[k * 2 + 1]; this.p[k * 3 + 2] = this.o[k * 3 + 2] = this.z0[k] * this.q[k / CA | 0] * .6; } this.on = 0; this.t = 0; this.k.x = this.k.to = IDLE; this.k.v = 0; this.tug = 0; this.new = 1; }
  // 每一格固定走一樣大的小步。x、y 是洞在哪裡，紙慢一點才跟上
  step(dt, x, y, R) { if (dt > 1e-3) { let s = 0, c = 0; const { p, o } = this; for (let k = CA * 5; k < CA * 18; k += 5) { s += Math.hypot(p[k * 3] - o[k * 3], p[k * 3 + 1] - o[k * 3 + 1]); c++; } this.mv = Math.hypot(x - (this.lx ?? x), y - (this.ly ?? y)) + s / c * R; } this.lx = x; this.ly = y; this.left = Math.min(this.left + dt * 60, 3); if (this.x === undefined) { this.x = x; this.y = y; } while (this.left >= 1) { this.left--; this.x += (x - this.x) * .045; this.y += (y - this.y) * .045; const a = (x - this.x) / R, b = (y - this.y) / R, l = Math.hypot(a, b), k = l > .4 ? .4 / l : 1; if (k < 1) { this.x = x - a * k * R; this.y = y - b * k * R; } this.one(a * k, b * k); this.far = l * k; } this.R = R; }
  // 紙現在動得快不快：剛被抓住、被用力拉、洞在移動。平常很慢，隔幾格再畫就好
  get busy() { return this.on < 1 || this.tug > .02 || Math.abs(this.k.v) > .02 || Math.abs(this.k.x - this.k.to) > .01 || this.far > .002; }
  // 交給顯示卡之前先把稜線磨利：平滑放大會把尖的地方抹掉，先補回來
  out() {
    const { p, X, D, n } = this, E = this.E ||= new Float32Array(n * 3); for (let k = 0; k < n; k++) { E[k * 3] = p[k * 3] - X[k * 2]; E[k * 3 + 1] = p[k * 3 + 1] - X[k * 2 + 1]; E[k * 3 + 2] = p[k * 3 + 2]; }
    for (let j = 0; j < CR; j++) { const u = Math.max(j - 1, 0) * CA, v = j * CA, w = Math.min(j + 1, CR - 1) * CA; for (let i = 0; i < CA; i++) { const l = (i + CA - 1) % CA, r = (i + 1) % CA; for (let c = 0; c < 3; c++) { const m = E[(v + i) * 3 + c], s = (E[(v + l) * 3 + c] + E[(v + r) * 3 + c]) * .5, t = (E[(u + i) * 3 + c] + E[(w + i) * 3 + c]) * .5; D[(v + i + j) * 4 + c] = m + (m - s) * .42 + (m - t) * .42 + (c === 2 ? CLO.rid * Math.max(m - s, 0) : 0); } }
      let a = 0, b = 0; for (let i = 0; i < CA; i++) { const k = v + i, x = p[k * 3], y = p[k * 3 + 1], u = X[k * 2], w = X[k * 2 + 1]; a += Math.hypot(x, y); b += Math.atan2(u * y - w * x, u * x + w * y); } const e = (v + CA + j) * 4; D[e] = a / CA - this.q[j]; D[e + 1] = b / CA; }
  }
  // 往前一小步。ox、oy 是洞被拖離原本位置多遠
  one(ox, oy) {
    const { p, o, g, w, X, q, A, B, L, S, n } = this, K = CLO; this.t += 1 / 60; this.on = Math.min(1, this.on + 1 / 60 / K.in); this.k.step(1 / 60); const e = this.on * this.on * (3 - 2 * this.on) * Math.max(this.k.x, 0), tw = K.tw * e * (1 + this.tug * .5), pull = K.pull * e; this.a += this.sp / 60; this.tug *= .95;
    for (let k = 0; k < n; k++) {
      const j = k / CA | 0, a = k * 3, r = q[j]; if (j === CR - 1) continue;
      if (r < 1.06) { const u = X[k * 2], v = X[k * 2 + 1], th = Math.atan2(v, u), gr = 1 + K.un * Math.cos(3 * (th + this.a)) * e, rr = Math.max(r - pull * gr, .12), h = th - tw; o[a] = p[a]; o[a + 1] = p[a + 1]; o[a + 2] = p[a + 2]; p[a] = ox + Math.cos(h) * rr; p[a + 1] = oy + Math.sin(h) * rr; p[a + 2] = -Math.max(1.05 - rr, 0) * K.down * e; continue; }
      const far = clamp((r - 1.3) / 3.5, 0, 1), f2 = far * far, x = p[a], y = p[a + 1], z = p[a + 2], ux = x - ox, uy = y - oy, d = Math.hypot(ux, uy) + .01, f = Math.min(1.6, 1 / (d * d)) * e, G = K.gr * f * (1 + 2.5 * this.tug) / d, T = K.gt * f * (1 + 4 * this.tug) / d, kx = K.tab + K.far * f2, kz = K.press + .03 * far;
      let vx = (x - o[a]) * K.damp, vy = (y - o[a + 1]) * K.damp, vz = (z - o[a + 2]) * K.damp; o[a] = x; o[a + 1] = y; o[a + 2] = z;
      p[a] = x + vx - ux * G + uy * T + (X[k * 2] - x) * kx; p[a + 1] = y + vy - uy * G - ux * T + (X[k * 2 + 1] - y) * kx; p[a + 2] = z + vz - z * kz;
    }
    const m = A.length; for (let it = 0; it < K.sub; it++) {
      g.fill(0); for (let c = 0; c < m; c++) { const a = A[c] * 3, b = B[c] * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], l = Math.sqrt(x * x + y * y + z * z) + 1e-6, s = (l - L[c]) / l * .5 * S[c], u = x * s, v = y * s, h = z * s; g[a] += u; g[a + 1] += v; g[a + 2] += h; g[b] -= u; g[b + 1] -= v; g[b + 2] -= h; }
      for (let k = 0; k < n - CA; k++) { if (q[k / CA | 0] < 1.06) continue; const s = 1.7 / w[k], a = k * 3; p[a] += g[a] * s; p[a + 1] += g[a + 1] * s; p[a + 2] += g[a + 2] * s; }
    }
  }
}

// 網子放大成細的（CF 倍）。平滑地補點會把摺子抹圓，所以先量這附近起伏的中線和幅度，再把圓圓的波折成一面一面的：紙是折的，不是揉麵團
const W4 = CA * CF, H4 = (CR - 1) * CF + 1;
const PA = `
uniform sampler2D uCl;uniform float uAmt;out vec4 o;
vec4 cr(float f){float a=f*f,b=a*f;return .5*vec4(-b+2.*a-f,3.*b-5.*a+2.,-3.*b+4.*a+f,b-a);}
vec4 bs(float f){float a=1.-f;return vec4(a*a*a,3.*f*f*f-6.*f*f+4.,3.*a*a*a-6.*a*a+4.,f*f*f)/6.;}
vec3 at(int i,int j){return texelFetch(uCl,ivec2((i+${CA * 2})%${CA},clamp(j,0,${CR - 1})),0).xyz;}
// 一條一條從中心往外的細摺：每條自己的長短深淺
float fold(vec2 g,float k,float s){float n=${CA}.*k,x=g.x*k+.9*(n2(vec2(g.y*.35+s,s))-.5),i=floor(x),f=x-i,a=n2(vec2(mod(i,n)*7.3+s,g.y*.20)),b=n2(vec2(mod(i+1.,n)*7.3+s,g.y*.20));return mix(a,b,f)-.5;}
void main(){
  vec2 g=floor(gl_FragCoord.xy)/${CF}.;ivec2 b=ivec2(floor(g));vec2 f=g-vec2(b);vec4 x=cr(f.x),y=bs(f.y);vec3 d=vec3(0.);for(int j=0;j<4;j++)for(int i=0;i<4;i++)d+=at(b.x+i-1,b.y+j-1)*x[i]*y[j];
  // 這一圈附近的高低：中線 m、幅度 s
  float m=0.,s=0.,w=0.;for(int k=-7;k<=7;k++){float z=mix(at(b.x+k,b.y).z,at(b.x+k,b.y+1).z,f.y),c=1.-float(k*k)/72.;m+=z*c;s+=z*z*c;w+=c;}m/=w;s=sqrt(max(s/w-m*m,1e-7))*1.35;
  float e=clamp((d.z-m)/s,-1.,1.);d.z=mix(d.z,m+s*asin(e)*.90,.86*S(.004,.03,s));
  float v=g.y/${CR - 1}.,r=${CI}*pow(${(CO / CI).toFixed(6)},v),a=g.x/${CA}.*TAU;vec2 p=r*vec2(cos(a),sin(a))+d.xy,u=normalize(p+1e-4);float l=length(p);
  float z=d.z+S(.70,.12,v)*S(.02,.10,v)*(.052*fold(g,.5,3.)+.026*fold(g,1.,41.))*min(uAmt*1.2,1.);z*=S(${(SW * .97).toFixed(2)},1.5,l);
  o=vec4(p+vec2(u.y,-u.x)*z*1.05,z,1.);}`;
// 光也在網子上算：迎光的面亮，背光的面暗，高的擋住後面，稜線有一道細細的亮邊、谷底有一道細細的暗線
// 存：紅綠＝紙被拉走多遠，藍＝亮度差多少，透明度＝高度
const PB = `
uniform sampler2D uPA,uCl;uniform vec2 uFu;out vec4 o;const ivec2 Z=ivec2(${W4},${H4});
vec4 at(ivec2 i){return texelFetch(uPA,ivec2((i.x+Z.x*4)%Z.x,clamp(i.y,0,Z.y-1)),0);}
float zz(vec2 q){return textureLod(uPA,(q+.5)/vec2(Z),0.).z;}
void main(){
  ivec2 i=ivec2(gl_FragCoord.xy),X=ivec2(1,0),Y=ivec2(0,1);vec4 P=at(i);vec3 n=normalize(cross(at(i+X).xyz-at(i-X).xyz,at(i+Y).xyz-at(i-Y).xyz));if(n.z<0.)n=-n;
  float fo=dot(n,LIGHT)/LIGHT.z;vec2 ju=(at(i+X*9)-at(i-X*9)).xy/18.,jv=(at(i+Y*7)-at(i-Y*7)).xy/14.,L=vec2(.596,.803);float D=ju.x*jv.y-ju.y*jv.x;vec2 st=vec2(-L.x*jv.y+L.y*jv.x,L.x*ju.y-L.y*ju.x)/(abs(D)<1e-7?1e-7:D),q=vec2(i);
  float s=0.;for(int k=0;k<7;k++){float t=.03+float(k)*float(k)*.015;s=max(s,(zz(q+st*t)-P.z-t*1.05)/(.02+t*.10));}
  float m=0.;for(int k=1;k<5;k++)m+=at(i+X*k*4).z+at(i-X*k*4).z;float c=P.z-.25*(at(i+X*2).z+at(i-X*2).z+at(i+X).z+at(i-X).z);
  fo=(.50+.50*(fo+sqrt(fo*fo+.02))*.4975*(1.-.70*sat(s)))*(1.-clamp((m*.125-P.z)*1.1,0.,.16));fo*=1.+clamp(c*34.,-.26,.30);
  float r=${CI}*pow(${(CO / CI).toFixed(6)},float(i.y)/${(CR - 1) * CF}.),a=float(i.x)/${W4}.*TAU,l=length(P.xy),gy=float(i.y)/${CF}.,gf=fract(gy);int gj=int(floor(gy));
  vec2 mv=mix(texelFetch(uCl,ivec2(${CA},gj),0).xy,texelFetch(uCl,ivec2(${CA},min(gj+1,${CR - 1})),0).xy,gf),all=P.xy-r*vec2(cos(a),sin(a)),smo=P.xy-rot(-mv.y)*P.xy*(1.-mv.x/max(l,.05));
  o=vec4(mix(smo,all,uFu.x)*S(${(SW * .97).toFixed(2)},${(SW * .75).toFixed(2)},l),(fo-1.)*uFu.y*S(${(SW * .97).toFixed(2)},1.6,l),P.z);}`;
const LV = `#version 300 es
precision highp float;precision highp sampler2D;layout(location=0) in vec2 aG;uniform sampler2D uPA,uPB;centroid out vec4 vD;
void main(){ivec2 i=ivec2(int(aG.x)%${W4},int(aG.y));vec4 p=texelFetch(uPA,i,0);vD=texelFetch(uPB,i,0);gl_Position=vec4(p.xy/${SW.toFixed(1)},-p.z*.5,1.);}`;
const LF = `centroid in vec4 vD;out vec4 o;void main(){o=vD;}`;
export class Crease {
  constructor(kit) { this.kit = kit; const gl = kit.gl; this.pa = new Prog(gl, '細的網', PA); this.pb = new Prog(gl, '皺褶的光影', PB); this.pl = new Prog(gl, '攤開皺褶', LF, LV); }
  get ready() { return this.pa.ready && this.pb.ready && this.pl.ready; }
  make() {
    const { kit } = this, gl = kit.gl, a = [], I = []; this.cl = texture(gl, 'rgba32f', CA + 1, CR); this.A = fbo(gl, 'rgba16f', W4, H4, { wrap: gl.REPEAT }); this.B = fbo(gl, 'rgba16f', W4, H4, { wrap: gl.REPEAT }); this.size(720);
    for (let j = 0; j < H4; j++) for (let i = 0; i <= W4; i++) a.push(i, j); for (let j = 0; j < H4 - 1; j++) { for (let i = 0; i <= W4; i++) I.push(j * (W4 + 1) + i, (j + 1) * (W4 + 1) + i); I.push(0xffffffff); }
    this.va = gl.createVertexArray(); gl.bindVertexArray(this.va); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(I), gl.STATIC_DRAW); gl.bindVertexArray(null); this.n = I.length; return this;
  }
  // 那張圖要跟畫面一樣細，稜線才會利
  size(n) { n = Math.round(clamp(n, 640, 1280) / 64) * 64; if (this.out?.w === n) return; this.out?.gone(); this.out = fbo(this.kit.gl, 'rgba16f', n, n, { ms: n > 1000 ? 2 : 4, depth: true }); this.t = this.out.t; }
  // 只畫螢幕裡看得到的那一塊：洞在 (c.x, c.y)，圖蓋到 SW 倍的 c.R
  draw(c) {
    const { kit } = this, gl = kit.gl, n = this.out.w, k = n / (c.R * SW * 2), at = (v, o) => clamp((v - o) * k + n / 2, 0, n), x0 = Math.floor(at(-14, c.x)), y0 = Math.floor(at(-14, c.y)), x1 = Math.ceil(at(kit.R[0] + 14, c.x)), y1 = Math.ceil(at(kit.R[1] + 14, c.y)); c.out(); gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D, this.cl); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CA + 1, CR, gl.RGBA, gl.FLOAT, c.D, 0);
    this.pa.use(kit, this.A).tex('uCl', this.cl).set('uAmt', c.on * c.k.x).full(); this.pb.use(kit, this.B).tex('uPA', this.A).tex('uCl', this.cl).set('uFu', ss(.74, 1.1, c.k.x), ss(.06, .48, c.on)).full();
    const P = this.pl.use(kit, this.out); gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, y0, Math.max(x1 - x0, 1), Math.max(y1 - y0, 1)); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); P.tex('uPA', this.A).tex('uPB', this.B); gl.bindVertexArray(this.va); gl.drawElements(gl.TRIANGLE_STRIP, this.n, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); settle(gl, this.out); gl.disable(gl.SCISSOR_TEST);
  }
}
