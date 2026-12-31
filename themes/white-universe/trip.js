// 換頁前半：黑洞從這一頁的位置走到下一頁的位置，走到哪吸到哪。
// 節奏：一按下去洞就往前拖，紙馬上被扯緊、整張跟著走 → 一眨眼就撐不住了，整張像絲巾從戒指裡滑進去，洞也跟著衝出去 → 紙全部不見了，後面的黑釉上只剩紙的白纖維繞著洞往裡流（fibres.js）→ 吸飽了，縮成一點。
// 紙、字、墨、墨滴都用同一份路線：把這段時間切成 N 小段，每一段洞在哪裡、紙被抽進去多少、墨被吸掉多少，一段一段往洞的方向走。
// 所以洞走過的地方是真的被吃掉了，剩下的紙拖在後面，不是一張圖跟著洞平移。
import { clamp, mix, ss } from './kit.js';
import { RUSH, near, wound } from './pull.js';
// 切幾段｜第幾秒紙撐不住、開始滑｜紙最遠的角落幾秒進洞｜洞幾秒走到｜幾秒開始塌縮、塌多久
export const N = 8, SLIP = .30, GONE = .80, MOVE = .94, FULL = 1.34, FALL = .16;
const GRIP = .02, HOLD = 56 * RUSH, STUCK = .24;          // 紙從第幾秒開始被抽、滑進去以前被抽進去多少、洞被拉住以前走了幾成
const TURN = [1.2, 90], turn = r => TURN[0] * TURN[1] / (r + TURN[1]);      // 紙往洞裡走的時候轉多少：遠的直直走，近了才被甩
export const smooth = x => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };
export class Trip {
  // a、b：兩頁的洞 {x, y, M}，R：紙多大，rim：洞的邊是幾個 M。from：按下去的時候洞還沒回到原位，[差多少 x、速度 x、差多少 y、速度 y]
  constructor(a, b, R, rim, from = null) {
    Object.assign(this, { a, b, R, rim, from, k: 1, pa: new Float32Array(N * 4), pi: new Float32Array(N * 4), at: -1 }); const [W, H] = R, C = [[0, 0], [W, 0], [0, H], [W, H], [0, H / 2], [W, H / 2]];
    // 紙要抽多快，最遠的角落才會剛好在 GONE 秒進去
    const last = k => { this.k = k; let t1 = 0; for (let [x, y] of C) { let t = GRIP; for (; t < 1.6; t += .02) { const [X, Y] = this.where(t + .01), d = x - X, e = y - Y, r = Math.hypot(d, e) + .01, l = mix(this.pull(t + .02) - this.pull(t), this.pull(t - .07) - this.pull(t - .09), clamp(r / 760, 0, 1)) / r; if (r * (1 - l) < a.M * rim) break; const u = turn(r); x -= (d + u * e) * l; y -= (e - u * d) * l; } t1 = Math.max(t1, t); } return t1; };
    let lo = 50, hi = 6000; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; last(m) > GONE ? lo = m : hi = m; } this.k = hi;
  }
  // 洞在 s 秒的時候走到哪。先慢慢拖，被紙拉住、掙扎，紙一滑就衝出去，到位煞住。往左邊繞一點，把字掃進去
  where(s) {
    if (this.from && s < 0) s = 0;
    const { a, b, R } = this, x = clamp((s - SLIP) / (MOVE - .02 - SLIP), 0, 1), y = 1 - Math.pow(1 - Math.pow(x, 1.55), 2.6), e = STUCK * ss(.04, SLIP + .02, s) + (1 - STUCK) * y - .012 * Math.sin((s - SLIP + .10) * 62) * ss(SLIP - .10, SLIP, s) * (s < SLIP ? 1 : Math.max(0, 1 - x * 9)), w = -R[0] * .15 * Math.sin(Math.PI * clamp(e, 0, 1));
    const [u, v] = this.off(s); return [a.x + (b.x - a.x) * e + w + u, a.y + (b.y - a.y) * e + v];
  }
  // 還沒回到原位的那一段，照原本的彈簧（main.js 的 hx：26、7）繼續收，到下一頁之前收完
  off(s) { const f = this.from; if (!f) return [0, 0]; const w = Math.sqrt(26 - 3.5 * 3.5), k = Math.exp(-3.5 * s) * (1 - ss(.5, MOVE - .02, s)), c = Math.cos(w * s), n = Math.sin(w * s) / w, g = (x, v) => k * (x * c + (v + 3.5 * x) * n); return [g(f[0], f[1]), g(f[2], f[3])]; }
  // 到 s 秒為止紙被抽進去多遠
  pull(s) { return HOLD * (.75 * ss(GRIP, SLIP - .06, s) + .25 * clamp((s - GRIP) / (SLIP - GRIP), 0, 1)) + this.k * Math.pow(clamp((s - SLIP) / (GONE - SLIP), 0, 1.5), 1.9); }
  // 紙繃得多緊：越來越緊，開始滑就鬆掉
  strain(s) { return s < SLIP ? ss(.03, SLIP - .06, s) : Math.exp(-(s - SLIP) / .09); }
  // 算好 s 秒時的每一段。越接近現在切得越細。墨從頭算起（pi），紙從開始被抽的時候算起（pa）
  to(s) {
    if (this.at === s) return this; this.at = s; const cut = a => i => a + (s - a) * (1 - ((N - i) / N) ** 1.7), t = cut(0), g = cut(Math.min(GRIP, s)); this.t = Array.from({ length: N + 1 }, (_, i) => t(i));
    for (let i = 0; i < N; i++) { const p = g(i), q = g(i + 1); this.pa.set([...this.where((p + q) / 2), this.pull(q) - this.pull(p), this.pull(q - .09) - this.pull(p - .09)], i * 4); this.pi.set([...this.where((t(i) + t(i + 1)) / 2), 0, 0], i * 4); }
    this.now = this.where(s); this.sum = this.pull(s); return this;
  }
  // 每一段吸掉多少墨：f 是到 t 秒為止總共吸掉多少
  eat(f) { return Float32Array.from({ length: N }, (_, i) => f(this.t[i + 1]) - f(this.t[i])); }
  // 一個點現在被帶到哪裡；進洞了就回傳 null。S 是每一段吸掉多少，turn 是轉多緊
  go(x, y, S, turn, m) { const p = this.pi; for (let i = 0; i < N; i++) { const X = p[i * 4], Y = p[i * 4 + 1], d = x - X, e = y - Y, r = Math.hypot(d, e) + .01, q = r * r - S[i]; if (q < m * m) return null; const z = Math.sqrt(q), a = turn * (wound(z, near(this.a.M)) - wound(r, near(this.a.M))), c = Math.cos(a) * z / r, w = Math.sin(a) * z / r; x = X + c * d - w * e; y = Y + w * d + c * e; } return [x, y]; }
}
// 著色程式用的。uPa：洞在哪（算墨的時候只用這個）；uPs：吸掉多少墨。carry 是往前走：紙上一點現在到哪
export const PATH = `
uniform vec4 uPa[${N}];uniform float uPs[${N}];uniform float uPn;
vec2 carry(vec2 p,float k,float turn,float m,float H,out float got){got=0.;
  for(int i=0;i<${N};i++){vec4 h=uPa[i];vec2 d=p-h.xy;float r=length(d)+.01,q=r*r-uPs[i]*k;if(q<m*m){got=1.;return p;}
    float z=sqrt(q),a=turn*(wound(z,H)-wound(r,H)),c=cos(a),w=sin(a);d=vec2(c*d.x-w*d.y,w*d.x+c*d.y)/r;p=h.xy+d*z;}
  return p;}
`;
// back_ 是倒著走：畫面上這一點，本來是紙的哪裡。回傳：本來在哪、總共走多遠、被擠了幾倍
export const BACK = `
uniform vec4 uPa[${N}];
vec4 back_(vec2 p){float g=0.,q=1.;for(int i=${N - 1};i>=0;i--){vec4 h=uPa[i];vec2 e=p-h.xy;float r=length(e)+.01,l=mix(h.z,h.w,min(r/760.,1.));e/=r;p+=(e+${(TURN[0] * TURN[1]).toFixed(1)}/(r+${TURN[1]}.)*vec2(-e.y,e.x))*l;q*=1.+l/r;g+=l;}return vec4(p,g,q);}
`;
