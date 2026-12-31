// 毛筆：一筆（中線加輕重）變成一把毛絲。每根毛自己帶墨，墨夠就黑，沒墨就只剩幾絲，露出紙。
// 一筆：{ p: [[x, y, 輕重], …], w: 最粗幾個單位, dry: 多容易乾, ink: 蘸了多少墨, tone: 墨多濃, cut: 起筆斜切的角度 }
import { rnd, clamp, sat, mix, ss } from './kit.js';
const NZ = (() => { const r = rnd(4177); return Float32Array.from({ length: 4096 }, r); })();
export const nz = (s, x) => { const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f), h = j => NZ[(j * 57 + Math.floor(s * 131)) & 4095]; return h(i) + (h(i + 1) - h(i)) * k; };
// 把點補平滑、切成一樣長的小段
export function smooth(p, step) {
  if (p.length === 1) p = [p[0], [p[0][0] + .01, p[0][1] + .01, p[0][2]]]; const n = p.length, o = [];
  for (let i = 0; i < n - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(n - 1, i + 2)], m = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step)); for (let k = 0; k < m; k++) { const t = k / m, t2 = t * t, t3 = t2 * t, f = j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3); o.push([f(0), f(1), mix(b[2], c[2], t)]); } }
  o.push(p[n - 1].slice(0, 3)); return o;
}
export class Ink {                                  // 一疊毛絲：存成兩個大陣列，直接交給 Strands.load
  constructor() { this.P = []; this.Q = []; this.id = 0; this.end(); }
  end() { this.P.push(0, 0, -1, 0); this.Q.push(0, 0, 0, 0); }
  get n() { return this.P.length / 4; }
  out() { return [new Float32Array(this.P), new Float32Array(this.Q), this.n]; }
  // 寫一筆。t0、t1：這一筆在整篇裡是第幾筆到第幾筆（0 到 1），字滲出來的先後用
  stroke({ p, w, dry = .5, ink = 1, tone = 1, cut = .5, seed = 1 }, t0 = 0, t1 = 1) {
    const r = rnd(seed * 7919 + 13), id = ++this.id, fine = w < 5, step = clamp(w * .16, .7, 2.4), C = smooth(p, step), n = C.length, L = [0]; for (let i = 1; i < n; i++) L.push(L[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]));
    const len = L[n - 1] || 1, N = C.map((q, i) => { const e = fine ? 1 : 2, a = C[Math.max(0, i - e)], b = C[Math.min(n - 1, i + e)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d]; });
    const m = Math.max(3, Math.round(w * (fine ? 1.6 : 1.55))), sp = w / m, c0 = r() * 99, dir = Math.atan2(N[Math.min(n - 1, 2)][0] * -1, N[Math.min(n - 1, 2)][1]);
    for (let j = 0; j < m; j++) {
      const v = m > 1 ? (j + .5) / m * 2 - 1 + (r() - .5) * .8 / m : 0, e = Math.abs(v), ph = r() * 99, own = ink * (1.02 + (fine ? .10 : .42) * (nz(c0, v * 2.4 + 9) - .5) + (fine ? .16 : .55) * (r() - .5)), hw = sp * (fine ? .78 : .62 + .55 * r());
      const lag = (sat(v * Math.sin(cut) * .5 + .5) * .42 + r() * .12) * w * (fine ? .5 : 1) * .6, tail = (r() * .34 + e * .10) * w * (fine ? .3 : 1), run = dry * (.45 + 1.1 * r()) * .085; let on = 0, i0 = 0;
      for (let i = 0; i < n; i++) {
        const u = L[i] / w, pr = C[i][2], q = v * w * .5 * pr, x = C[i][0] + N[i][0] * q + (nz(ph, u * 1.3) - .5) * sp * .7, y = C[i][1] + N[i][1] * q + (nz(ph + 5, u * 1.3) - .5) * sp * .7;
        let k = own - u * run + (nz(ph + 2, u * .8) - .5) * .55 * dry + (nz(c0 + 3, u * 1.3 + v * 1.5) - .5) * .75 * dry - e ** 5 * .22 * dry - (1 - Math.min(pr, 1)) * .10 * dry; k *= ss(lag - .6 * step, lag + 1.2 * step, L[i]) * ss(len - tail + .6 * step, len - tail - 1.6 * step, L[i]);
        if (k > .07) { this.P.push(x, y, hw * clamp(.42 + .62 * pr, .3, 1.3), Math.min(k, 1.15)); this.Q.push(id, v, mix(t0, t1, L[i] / len), tone); on = 1; } else if (on) { this.end(); on = 0; }
      } if (on) this.end();
    }
  }
}
