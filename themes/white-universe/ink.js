// 紙上會流的墨：手指畫的、字被抽走的、墨滴拖出來的，都是一串一串的點，每一格照同一股流往黑洞移動。
// 兩個相鄰的點跑得不一樣快，中間就被拉長、變細、變成黑絲。
import { ss, mix, clamp, rnd } from './kit.js';
import { nz } from './brush.js';
import { PULL } from './pull.js';
export const GAP = 5.2;                            // 洞的邊在幾個 M
// 紙上的墨被吸多快：轉（每秒幾弧度）和往裡掉（每秒幾點）。越靠近越快，最後是衝進去的。q 是離洞幾個 M
const big = (r, q) => ss(7, 13, r / q);
export const swirl = (r, q) => Math.min(mix(.6, .42, big(r, q)) * (21 / Math.max(q, 4)) ** 2.5 + mix(1000, 300, big(r, q)) / r ** 1.5, 7);
export const plunge = (r, q) => PULL * 1.45 * (mix(34, 40, big(r, q)) + r * mix(.38, .30, big(r, q)) + mix(130, 200, big(r, q)) * (9 / Math.max(q, 5)) ** 1.5);
export const eta = (r, M) => { let t = 0; while (r > M * GAP) { t += 8 / plunge(r, r / M); r -= 8; } return t; };
const MOST = 26000;
export class Flow {
  constructor() { this.list = []; this.P = new Float32Array(MOST * 4); this.Q = new Float32Array(MOST * 4); this.n = 0; this.id = 0; this.R = rnd(5); }
  // 新的一根。k 是它跑多快（同一束的差不多），hold 是先在紙上暈多久才開始動
  thread({ k = 1, tone = 1, hold = .25, wob = 1, neck = 0 } = {}) { const t = { neck, x: [], y: [], w: [], l: [], a: [], s: [], k, tone, hold, wob, ks: null, e: [], id: ++this.id % 997, v: this.R() * 2 - 1, open: true, ph: this.R() * 99, age: 0 }; this.list.push(t); return t; }
  // 接著長一個點。s 記著跟上一點本來隔多遠，之後才知道被拉長幾倍
  add(t, x, y, w, l, age = 0) { const n = t.x.length; t.s.push(n ? Math.max(Math.hypot(x - t.x[n - 1], y - t.y[n - 1]), .4) : 1); t.x.push(x); t.y.push(y); t.w.push(w); t.l.push(l); t.a.push(age); }
  // 一滴：一束長短不一的毛絲拼成圓的，被吸走的時候會撕成好幾股
  blot(x, y, r, o = {}) { const a = o.a ?? this.R() * 6.28, c = Math.cos(a), s = Math.sin(a), m = Math.max(3, Math.round(r * 1.3)), k = o.k ?? 1; for (let j = 0; j < m; j++) { const v = (j + .5) / m * 2 - 1, L = r * Math.sqrt(1 - v * v) * (.92 + .16 * this.R()), n = 6, t = this.thread({ hold: .35, ...o, k: k * (1 + (o.vary ?? .25) * (nz(x * .1, v * 1.5 + 9) - .4)) }); for (let i = 0; i < n; i++) { const u = i / (n - 1) * 2 - 1; this.add(t, x + c * u * L - s * v * r, y + s * u * L + c * v * r, r / m * 1.5 * (1 - .75 * u ** 6), o.l ?? 1); } t.open = false; } }
  // 一個點自己先走 h 秒（同一格裡先畫的要走得比後畫的多，不然會變成一階一階的鋸齒）
  ahead(t, i, h, [X, Y, M], go) { const a = t.x[i] - X, b = t.y[i] - Y, r = Math.hypot(a, b) + .01, g = h * (t.ks ? t.ks[i] : t.k) * go * .04, w = swirl(r, r / M) * g, c = Math.cos(w), s = Math.sin(w), z = 1 - plunge(r, r / M) * g / r; t.x[i] = X + (c * a + s * b) * z; t.y[i] = Y + (c * b - s * a) * z; }
  // 被拖出去的一道：一開始縮在同一個地方，頭跑得快、尾巴留在原地，中間拉成一條濕的墨。根部寬、中間細、頭上留一點墨，像水被拉開的樣子
  streak(x, y, w, k0, k1, age, hold) { const t = this.thread({ hold }); t.ks = []; t.web = 1; for (let i = 0; i < 9; i++) { this.add(t, x + i * .05, y, w * (.52 + .85 * Math.exp(-i * .75) + (i === 7 ? .3 : i === 6 ? .16 : 0)), 1, age); t.s[i] = 1.1; t.ks.push(mix(k0, k1, i / 8)); } t.open = false; return t; }
  // 往前流一步。H 是洞 [x, y, M]，go 是現在吸得多用力。回傳這一格吞下去多少墨
  step(dt, H, go, time) {
    const [X, Y, M] = H, rim = M * GAP * .93; let ate = 0, total = 0;
    this.list = this.list.filter(t => {
      t.age += dt; const n = t.x.length; let live = 0, tx = 1, ty = 0;
      for (let i = 0; i < n; i++) {
        if (t.l[i] <= 0) continue; t.a[i] += dt; const a = t.x[i] - X, b = t.y[i] - Y, r = Math.hypot(a, b) + .01; if (r < rim) { ate += t.w[i] * .010; t.l[i] = 0; continue; }
        const kk = (t.ks ? t.ks[i] : t.k) * go, g = dt * kk * (.04 + .96 * ss(t.hold * .3, t.hold + .45, t.a[i])), q = r / M, w = swirl(r, q) * g, c = Math.cos(w), s = Math.sin(w), z = Math.max(1 - plunge(r, q) * g / r, 0), wob = t.wob * 13 * g * ss(rim, rim * 2.6, r);
        t.x[i] = X + (c * a + s * b) * z + (nz(3, a * .017 + time * .10 + t.ph * .02) - .5) * wob; t.y[i] = Y + (c * b - s * a) * z + (nz(8, b * .017 - time * .12 + t.ph * .02) - .5) * wob; 
        // 往旁邊被扯開多少（記成對數）：這條線的法線方向上，流的快慢差多少
        if (!t.web && !t.neck) { const j = i < n - 1 ? i + 1 : i - 1, u = (t.x[j] - t.x[i]) || 0, v = (t.y[j] - t.y[i]) || 0, m = Math.hypot(u, v); if (m > .01) { tx = u / m; ty = v / m; } const nr = (-ty * a + tx * b) / r, nt = (ty * b + tx * a) / r, r2 = r * 1.05, p1 = plunge(r, q), dp = (plunge(r2, r2 / M) - p1) / (r2 - r), dw = r * (swirl(r2, r2 / M) - swirl(r, q)) / (r2 - r); t.e[i] = Math.max(-.7, (t.e[i] || 0) + g * (-nr * nr * dp - nr * nt * dw - nt * nt * p1 / r)); }
        t.l[i] -= dt * (t.l[i] < .35 ? .22 : .035); live = 1;
      }
      total += n; return live || t.open;
    });
    while (total > MOST * .9 && this.list.length) { const t = this.list.find(t => !t.open); if (!t) break; total -= t.x.length; this.list.splice(this.list.indexOf(t), 1); }
    return ate;
  }
  // 排成顯示卡要的樣子
  pack() {
    const { P, Q } = this; let o = 0; const put = (x, y, w, l, a, b, c, d) => { P[o] = x; P[o + 1] = y; P[o + 2] = w; P[o + 3] = l; Q[o] = a; Q[o + 1] = b; Q[o + 2] = c; Q[o + 3] = d; o += 4; }; put(0, 0, -1, 0, 0, 0, 0, 0);
    for (const t of this.list) {
      const n = t.x.length; if (n < 2 || o > (MOST - n - 4) * 4) continue; let on = 0;
      for (let i = 0; i < n; i++) {
        const l = t.l[i]; if (l <= 0 && !(on && t.l[i - 1] > 0) && !(i < n - 1 && t.l[i + 1] > 0)) { if (on) { put(0, 0, -1, 0, 0, 0, 0, 0); on = 0; } continue; }
        const j = Math.max(i, 1), st = Math.hypot(t.x[j] - t.x[j - 1], t.y[j] - t.y[j - 1]) / t.s[j], sw = t.neck ? 1 + t.neck * Math.exp(-t.a[i] * 6) : 1 + .35 * ss(0, t.hold + .1, t.a[i]);      // 剛沾上去的先暈胖一點；從字裡抽出來的，根部粗、越拉越細
        const tip = t.web ? Math.min(1, (i + .2) / 1.7) * Math.min(1, (n - i - .3) / 1.6) : Math.min(1, (i + .6) / 4) * (t.open ? 1 : Math.min(1, (n - i - .4) / 4)); put(t.x[i], t.y[i], t.w[i] * sw * tip / Math.sqrt(t.web ? clamp(st * .3, 1, 9) : clamp(st, .6, 14)), Math.max(l, 0) * (t.neck ? clamp(1.3 - st * .017, .72, 1) : clamp(1.25 - st * .012, .25, 1)) * (t.web ? ss(.5, 2.4, st) : t.e[i] > 0 ? Math.exp(-2.1 * t.e[i]) : 1), t.id, t.v, 0, t.tone); on = 1;
      }
      if (on) put(0, 0, -1, 0, 0, 0, 0, 0);
    }
    this.n = o / 4; return [P, Q, this.n];
  }
  clear() { this.list = []; }
}
