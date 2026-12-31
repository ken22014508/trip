// 換頁的後半：黑洞縮成的那一點炸開。震波衝到哪，黑釉就碎到哪，剛吞下去的金和墨跟著噴出來，碎片被炸飛、翻面，
// 背面以那一點為中心拼成下一頁，金子最後往中心流乾，剩下來的就是新的黑洞。
//
// 用法：
//   const s = new Shards(kit);                 做一次就好
//   for (const _ of s.plan([x, y], 種子));      先算好這次怎麼裂。可以分在好幾格裡慢慢跑，跑完才換上去
//   s.draw(t, dt, 下一頁, 畫到哪);              t 從整片黑釉開始算；隨便跳到哪一刻都可以
//
// 一格的順序：每一塊現在在哪裡（pose）→ 碎片壓在液面上的樣子（map）→ 抹勻 → 液面往前算幾步（wave）
//            → 影子 → 小的一張金子（給碎片照的）→ 碎片 → 跟金子疊起來。
// 座標跟 kit 一樣：y 往下。z 往上是朝著眼睛，釉面本來在 0，眼睛在 EYE 那麼高的地方往下看。
import { Prog, texture, fbo, settle, pair, ss, rnd, LACQ } from './kit.js';

const TAU = Math.PI * 2;
export const END = 1.72;          // 幾秒之後完全等於下一頁
export const HANG = .12;         // 炸到最開的時候慢下來多少秒，才看得清楚
const slow = x => x - HANG * ss(.09, .44, x);
const LATE = END - 1.92;          // 收尾的時間表是照 1.92 秒寫的，一起往前挪
const TC = 0;                     // 幾秒的時候開始裂：炸開的同時
const TH = 5.6, MID = TH / 2;     // 釉和白胎加起來多厚
const EYE = 1100, GRAV = 3300;    // 眼睛多高、重力
const CAP = 1024;                 // 最多幾塊
const HZ = 120;                   // 液面一秒算幾步

/* ---------- 時間表：離中心多遠的地方，什麼時候發生什麼事（著色程式裡有同一份） ---------- */
// 震波幾秒衝到這麼遠：一開始最快，越遠越慢。裂痕跑在它前面一點點
const shock = r => r < 240 ? .085 * Math.pow(r / 240, 1.5) : .085 + (r - 240) * .00053;
const burst = l => .80 * shock(l);
// 金子什麼時候從縫底湧到這裡、什麼時候流乾
const arrive = r => shock(r) + .015;
const dry = (r, far) => 1.58 + LATE + .32 * (1 - Math.pow(Math.min(r / far, 1), .62));

/* ---------- 這次怎麼裂 ---------- */
// 平滑的一維亂數，s 是第幾條
const NOISE = (() => { const r = rnd(77), a = new Float32Array(4096); for (let i = 0; i < 4096; i++) a[i] = r(); return a; })();
const wob = (s, x) => { const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f), h = j => NOISE[(j * 57 + Math.floor(s * 131)) & 4095]; return h(i) + (h(i + 1) - h(i)) * k; };
const area = P => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a.x * b.y - a.y * b.x; } return s / 2; };
const centre = P => { let s = 0, x = 0, y = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], k = a.x * b.y - a.y * b.x; s += k; x += (a.x + b.x) * k; y += (a.y + b.y) * k; } return [x / s / 3, y / s / 3]; };
const span = (P, u, v) => { let a = 1e9, b = -1e9; for (const p of P) { const k = p.x * u + p.y * v; a = Math.min(a, k); b = Math.max(b, k); } return [a, b]; };

// 一直把最大的那塊切開：先順著往外的方向，再橫著切。離中心越近越碎，但大小故意差很多。
// 每條裂痕記得自己從哪裡、什麼時候開始跑，所以縫是一段一段竄出去的，不是一起亮。
class Cracks {
  constructor([w, h], [ex, ey], r) {
    this.ex = ex; this.ey = ey; this.r = r; this.L = []; const E = 34;      // 紙邊外面多留一圈
    this.far = Math.max(...[[0, 0], [w, 0], [0, h], [w, h]].map(([a, b]) => Math.hypot(a - ex, b - ey)));
    const box = [[-E, -E], [w + E, -E], [w + E, h + E], [-E, h + E]].map(([x, y], i) => ({ x, y, l: this.line(x, y, [0, Math.PI / 2, Math.PI, -Math.PI / 2][i]) })); this.L.forEach(l => { l.l0 = 900; });
    let two = null; while (!two) two = this.split(box, this.line(ex + (r() - .5) * 3, ey + (r() - .5) * 3, r() * TAU), 1, 0, true);
    two[0].z = two[1].z = .7 + r() * .6; this.todo = two; this.done = []; this.n = 0;
  }
  // 一條裂痕：起點、方向、別人切在它上面的位置、從哪裡開始跑、已經跑了多遠、跑多慢
  line(x, y, a) { return this.L.push({ x, y, u: Math.cos(a), v: Math.sin(a), cut: [], s: 0, l0: 0, k: 1 }) - 1; }
  at(l, p) { const q = this.L[l]; return (p.x - q.x) * q.u + (p.y - q.y) * q.v; }
  run(l, t) { const q = this.L[l]; return q.l0 + Math.abs(t - q.s) * q.k; }
  // 用一條線把一塊切成兩塊；切在別條裂痕上的那一點要記下來，對面那塊才會在同一個地方有角
  split(P, l, k, late, both) {
    const { L } = this, q = L[l], A = [], B = [], X = []; let ok = true;
    P.forEach((a, i) => {
      const b = P[(i + 1) % P.length], s = (a.x - q.x) * q.v - (a.y - q.y) * q.u, t = (b.x - q.x) * q.v - (b.y - q.y) * q.u; if (Math.abs(s) < 1.6) ok = false;
      (s > 0 ? A : B).push(a);
      if (s * t < 0) { const f = s / (s - t), x = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }; X.push([x, a.l]); (s > 0 ? A : B).push({ ...x, l }); (s > 0 ? B : A).push({ ...x, l: a.l }); }
    });
    // 太細長的不要，不然飛起來像火柴棒；越長的要越寬
    const thin = P => { let s = 0; P.forEach((a, i) => { const b = P[(i + 1) % P.length]; s += Math.hypot(a.x - b.x, a.y - b.y); }); return Math.abs(area(P)) / s < 2.1 + .0085 * s; };
    if (!ok || X.length !== 2 || A.length < 3 || B.length < 3 || thin(A) || thin(B)) { L.pop(); return null; }
    const [m, n] = X.map(([x, e]) => this.run(e, this.at(e, x))); X.forEach(([x, e]) => L[e].cut.push(this.at(e, x)));
    const f = both ? 0 : m < n ? 0 : 1; q.k = k; q.s = both ? 0 : this.at(l, X[f][0]); q.l0 = both ? 0 : [m, n][f] + late; return [A, B];
  }
  // 切一刀。全部切完就回傳 false
  step() {
    const { r, ex, ey, todo } = this; if (!todo.length || this.n++ > 900) { this.done.push(...todo.splice(0)); return false; }
    const p = todo.pop(), A = Math.abs(area(p)), [cx, cy] = centre(p), dx = cx - ex, dy = cy - ey, d = Math.hypot(dx, dy) + .01, u = dx / d, v = dy / d;      // u、v：往外的方向
    const [r0, r1] = span(p, u, v), [t0, t1] = span(p, -v, u), Lr = r1 - r0, Lt = t1 - t0, m0 = (t0 + t1) / 2, a = Math.atan2(v, u), want = (14 + .33 * d) * p.z;
    const wide = d < 40 ? Lt > 24 : Lt > Lr * (.40 + .42 * r()), long = Lr > Lt * 5, flat = Lt > Lr * 3; let cut = null;
    const go = (x, y, a, k, late) => { cut = this.split(p, this.line(x, y, a), k, late); };
    const hit = (x, y, u, v) => { const o = []; p.forEach((a, i) => { const b = p[(i + 1) % p.length], s = (a.x - x) * v - (a.y - y) * u, t = (b.x - x) * v - (b.y - y) * u; if (s * t < 0) { const f = s / (s - t); o.push([a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f]); } }); return o; };
    if (A > want * want || long || flat) for (let i = 0; i < 14 && !cut; i++) {
      if (flat || (wide && !long)) {              // 往外的：多半從旁邊那條裂痕岔出來，切出尖尖的；少數是貼著邊的細長條
        const q = r(), m = t0 + Lt * (.28 + .44 * r()), b = r0 + Lr * .5, x = u * b - v * m, y = v * b + u * m, g = a + (r() - .5) * (d < 60 ? .5 : .28);
        if (q < .62 && d > 34) { const c = r0 + Lr * (.05 + .38 * r()), S = hit(u * c - v * m0, v * c + u * m0, -v, u), O = hit(x, y, Math.cos(g), Math.sin(g)).sort((a, b) => (b[0] - a[0]) * u + (b[1] - a[1]) * v)[0], s = S[r() * 2 | 0]; if (s && O) go(s[0], s[1], Math.atan2(O[1] - s[1], O[0] - s[0]), 1, 2 + 8 * r()); }
        else go(x, y, g, 1, 4 + 20 * r());
      } else { const b = r0 + Lr * (.30 + .36 * r()); go(u * b - v * m0, v * b + u * m0, a + Math.PI / 2 + (r() - .5) * .95, 1.7, 14 + 46 * r()); }
    } else if (!p.c && A > 700 && r() < .34) {     // 掉一個角：裂痕交會的地方最容易碎
      const i = r() * p.length | 0, o = p[i], q = p[(i + 1) % p.length], s = p[(i + p.length - 1) % p.length], l1 = Math.hypot(q.x - o.x, q.y - o.y), l2 = Math.hypot(s.x - o.x, s.y - o.y), a1 = Math.min(l1 * .45, 8 + 13 * r()), a2 = Math.min(l2 * .45, 8 + 13 * r()), X = o.x + (q.x - o.x) / l1 * a1, Y = o.y + (q.y - o.y) / l1 * a1, Q = o.x + (s.x - o.x) / l2 * a2, Z = o.y + (s.y - o.y) / l2 * a2; p.c = 1;
      if (l1 > 16 && l2 > 16) go(X, Y, Math.atan2(Z - Y, Q - X), 1.3, 30 + 50 * r());
      if (cut) for (const c of cut) { c.c = 1; c.z = 99; }
    }
    if (cut) for (const c of cut) { c.z ??= .55 + 1.05 * r() ** 1.5; todo.push(c); } else this.done.push(p);
    return true;
  }
}

// 頂點先寫在一塊會自己變大的記憶體裡。一個點十個數字，意思見 PIECE_V
class Mesh {
  constructor() { this.a = new Float32Array(10 * 80000); this.n = 0; }
  put(...v) { if (this.n + 10 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } this.a.set(v, this.n); this.n += 10; }
}

// 直的切線再彎一點、毛一點：每個點怎麼歪只看它在哪裡，所以隔壁兩塊永遠接得起來。lean 是斷面斜多少（下緣跟上緣差多少）
const w1 = (s, x, y) => wob(s, x * .017 + y * .009 + 40) + wob(s + .31, y * .018 - x * .008 + 90) - 1, w2 = (s, x, y) => wob(s, x * .083 + y * .051 + 60) + wob(s + .27, y * .079 - x * .055 + 120) - 1;
const bend = (x, y) => [x + 9 * w1(3, x, y) + 1.5 * w2(5, x, y) + .7 * (wob(11, x * .31 + y * .23 + 200) - .5), y + 9 * w1(7, x, y) + 1.5 * w2(9, x, y) + .7 * (wob(13, y * .33 - x * .21 + 300) - .5)];
const lean = (x, y) => [x + 3.4 * w2(15, x * .7, y * .7), y + 3.4 * w2(17, x * .7, y * .7)];

// 把切好的一塊變成有厚度的形狀，回傳它自己的資料（在哪、多大、什麼時候裂好…）
function solid(C, p, M, id) {
  const { L, ex, ey, far, r } = C;
  if (area(p) < 0) { const q = p.map((a, i) => ({ x: a.x, y: a.y, l: p[(i + p.length - 1) % p.length].l })).reverse(); p.splice(0, p.length, ...q); }
  const e = [], c0 = centre(p);
  // 沿著每條裂痕切成一小段一小段；t 是裂痕幾秒跑到這裡，h 是正中間離那條裂痕多遠
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], l = a.l, q = L[l], st = q.st ??= Math.abs((ex - q.x) * q.v - (ey - q.y) * q.u) < 36 && q.l0 < 90 ? 5 : 8, s = C.at(l, a), t = C.at(l, b), lo = Math.min(s, t), hi = Math.max(s, t), c = [s];
    for (let k = Math.ceil((lo + .8) / st); k * st < hi - .8; k++) c.push(k * st);
    for (const k of q.cut) if (k > lo + .05 && k < hi - .05) c.push(k);
    c.sort((x, y) => (x - y) * (t > s ? 1 : -1)); const h = Math.max(1, Math.abs((c0[0] - q.x) * q.v - (c0[1] - q.y) * q.u));
    for (const k of c) e.push({ x: q.x + q.u * k, y: q.y + q.v * k, t: burst(C.run(l, k)), h });
  });
  const n = e.length, T = e.map(o => bend(o.x, o.y)), B = T.map(([x, y]) => lean(x, y)), O = centre(T.map(([x, y]) => ({ x, y }))), d = Math.hypot(O[0] - ex, O[1] - ey), R = Math.max(...T.map(([x, y]) => Math.hypot(x - O[0], y - O[1])));
  // N：每一段斷面朝哪；I：往裡縮的方向，讓縫從頭到尾一樣寬
  const N = T.map((a, i) => { const b = T[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; }), I = T.map((_, i) => { const a = N[(i + n - 1) % n], b = N[i], k = Math.max(.45, 1 + a[0] * b[0] + a[1] * b[1]); return [-(a[0] + b[0]) / k, -(a[1] + b[1]) / k]; });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, m = N[i], put = (q, i, kind) => M.put(q[0] - O[0], q[1] - O[1], kind, e[i].t, m[0], m[1], I[i][0], I[i][1], 0, id);
    for (const [Q, kind] of [[T, 0], [B, 1]]) { M.put(0, 0, kind, e[i].t, m[0], m[1], 0, 0, e[i].h, id); put(Q[i], i, kind); put(Q[j], j, kind); }
    put(T[i], i, 2); put(T[j], j, 2); put(B[i], i, 3); put(T[j], j, 2); put(B[j], j, 3); put(B[i], i, 3);
  }
  return { x: O[0], y: O[1], hw: area(p) / T.reduce((s, a, i) => s + Math.hypot(a[0] - T[(i + 1) % n][0], a[1] - T[(i + 1) % n][1]), 0), d, w: Math.min(1, d / far), R, t: Math.max(...e.map(o => o.t)), q: r(), a: r(), b: r(), out: T };
}
// 碎屑：裂開時噴出來的小碎片，多半在中心附近
function crumb(C, near, M, id) {
  const { ex, ey, r } = C, k = near[r() * near.length | 0], o = k.out[r() * k.out.length | 0], s = 1.3 + 3.6 * r() ** 2.2, m = 3 + (r() * 3 | 0), a0 = r() * TAU, P = Array.from({ length: m }, (_, j) => { const a = a0 + (j + (r() - .5) * .7) / m * TAU, q = s * (.7 + .6 * r()); return [Math.cos(a) * q, Math.sin(a) * q]; });
  for (let j = 0; j < m; j++) { const a = P[j], b = P[(j + 1) % m], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l], put = (q, kind) => M.put(q[0], q[1], kind, 0, n[0], n[1], 0, 0, 9, id); for (const z of [4, 5]) { put([0, 0], z); put(a, z); put(b, z); } put(a, 6); put(b, 6); put(a, 7); put(b, 6); put(b, 7); put(a, 7); }
  const d = Math.hypot(o[0] - ex, o[1] - ey), g = Math.atan2(o[1] - ey, o[0] - ex) + (r() - .5) * 1.5, v = 60 + 420 * r() ** 1.6;
  return { x: o[0], y: o[1], bit: 1, R: s, th: 1.2 + s * .5, t0: .01 + shock(d) + .22 * r() ** 2, vx: Math.cos(g) * v, vy: Math.sin(g) * v, vz: 330 + 560 * r(), ax: r() * TAU, w: (r() < .5 ? -1 : 1) * (9 + 22 * r()), q: r(), a: r(), b: r(), d };
}

/* ---------- 噴出來的金和墨 ---------- */
// 一道一道的液體：從哪裡、什麼時候、多粗｜往哪裡噴、拖多長的尾巴（秒）｜金還是墨、亂數、空氣拖慢多少。有幾個方向特別猛，所以不會是一圈完美的圓
const JETS = 440, JK = 16, BIG = 60;
function* spurt(C, near) {
  const { ex, ey, r } = C, A = Array.from({ length: 13 }, (_, i) => [(i + .9 * r()) / 13 * TAU, .30 + .70 * r()]);
  // 大顆的：被頂得最高，從眼睛旁邊飛過去，所以越來越大
  for (let i = 0; i < BIG; i++) { const near_ = i < 16, [a0, s] = A[(i * 5 + (r() * 2 | 0)) % 13], a = a0 + (r() - .5) * .5, v = (near_ ? 260 + 420 * r() : 620 + 1100 * r()) * (.55 + .45 * s); yield [ex + (r() - .5) * 14, ey + (r() - .5) * 14, .05 * r() ** 2, near_ ? 3.6 + 4.6 * r() ** 1.5 : 2.2 + 3.4 * r() ** 2, Math.cos(a) * v, Math.sin(a) * v, near_ ? 980 + 320 * r() : 420 + 620 * r(), .05 + .07 * r(), i % 4 === 3 ? 1 : 0, r(), 1.3 + 1.1 * r(), 0]; }
  for (let i = 0; i < JETS - BIG; i++) {
    if (i < 290) { const [a0, s] = A[r() * 13 | 0], ink = i >= 175, a = a0 + (r() + r() - 1) * .24, q = r(), v = (520 + 1500 * q ** 1.4) * s; yield [ex + (r() - .5) * 8, ey + (r() - .5) * 8, ink ? .012 + .13 * r() ** 2 : .09 * r() ** 2.4, ink ? .9 + 4.4 * r() ** 3 : .7 + 3.6 * r() ** 3, Math.cos(a) * v, Math.sin(a) * v, 170 + 900 * r() * (1 - .45 * q), .030 + .060 * r(), ink ? 1 : 0, r(), 1.6 + 1.8 * r(), 0]; }
    else { const k = near[r() * near.length | 0], o = k.out[r() * k.out.length | 0], d = Math.hypot(o[0] - ex, o[1] - ey), a = Math.atan2(o[1] - ey, o[0] - ex) + (r() - .5) * 1.1, v = 40 + 380 * r() ** 1.5; yield [o[0], o[1], arrive(d) + .02 + .12 * r(), .5 + 1.5 * r() ** 2, Math.cos(a) * v, Math.sin(a) * v, 260 + 520 * r(), .035 + .05 * r(), 0, r(), 1.5, 0]; }
  }
}
/* ---------- 每一塊現在在哪裡 ---------- */
// 金子漲到哪裡，那裡的碎片就先被頂起一角，再整塊被掀飛。飛的時候只有重力，所以高度是拋物線、轉的速度不變；
// 落回液面會多轉一點再晃回來，最後被表面張力拉回原來的位置。時間都是從整片黑釉算起的秒數。
const spring = (b, tau) => b <= 0 ? 0 : Math.exp(-b / tau);
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const spin = (x, y, z, f) => { const s = Math.sin(f / 2); return [x * s, y * s, z * s, Math.cos(f / 2)]; };
function schedule(k, far) {       // 什麼時候起飛、飛多久、翻幾個半圈、什麼時候要歸位
  if (k.bit) return; const small = Math.min(1, 34 / k.R); k.small = small; k.home = dry(k.d, far) - .03;
  const near = Math.exp(-k.d / 190); k.air = .40 + .13 * Math.min(1, k.R / 95) + .12 * k.b + .36 * near;      // 靠近那一點的炸得最高
  k.up = Math.max(k.t + .015, shock(k.d) + .02 + .10 * k.q * (1 - .7 * near)); k.up = Math.min(k.up, k.home - .15 - k.air); k.fling = (185 * near + 30) * (.5 + .9 * k.b) * Math.min(1, 40 / k.R + .3);
  k.turns = k.R < 24 ? k.q < .42 ? 1 : k.R < 13 && k.q > .86 ? 5 : 3 : 1;
  // 翻面的軸，差不多跟往外的方向垂直，所以是往外翻
  const w = (k.a - .5) * (1.0 + 1.3 * small); k.axis = [-k.dy * Math.cos(w) - k.dx * Math.sin(w), k.dx * Math.cos(w) - k.dy * Math.sin(w)]; k.drift = ((4 + 24 * k.q * k.q) * Math.min(1, 44 / k.R) + 2) * (1 - .7 * k.w);      // 遠的最晚落下，飄少一點才不會壓住旁邊的縫
}
// 寫進 out：每塊 16 個數字，意思見 PIECE_V。top 是金面多高
function pose({ K, R: [W, H] }, t, top, out) {
  for (let i = 0; i < K.length; i++) {
    const k = K[i], o = i * 16; let x = k.x, y = k.y, z = -MID, q = [0, 0, 0, 1], th = TH, ax = 1, ay = 0, loose = 0;
    if (k.bit) {
      const a = t - k.t0; th = k.th; ax = Math.cos(k.ax); ay = Math.sin(k.ax); z = -80;
      if (a > 0) { x += k.vx * a; y += k.vy * a; z = 1 + k.vz * a - GRAV * a * a / 2; if (z < -14) z = -80; q = spin(ax, ay, 0, k.w * a + k.q * 6); }
    } else {
      const { small, dx, dy, d } = k, cut = TC + k.t, wash = arrive(d), a = t - k.up, b = a - k.air, turn = -Math.PI * k.turns, back = 1 - ss(k.home - .16, k.home, t);      // a：起飛幾秒了，b：落回來幾秒了，back：還沒歸位的程度
      [ax, ay] = k.axis; loose = ss(cut - .01, cut + .06, t);
      // 起飛前：四周都裂開就鬆了，歪一點點；金子湧到就被往外推、頂起一角
      const lift = ss(-.05, 0, a), f0 = -.20 * Math.min(1, 46 / k.R), z0 = 6 + 3 * small, push = ss(wash + .02, Math.max(k.up + .05, wash + .1), t) * (2.6 + 6 * Math.exp(-d / 80)), jolt = Math.min(.055, .012 + .95 / k.R) * loose * (1 - lift);
      let f = f0 * lift * lift, h = z0 * lift * lift, g = 0, far = 0, yaw = (k.b - .5) * .10 * Math.min(1, 24 / k.R) * ss(wash, Math.max(k.up, wash + .08), t);
      if (a <= 0) { f += (k.q - .5) * 2 * jolt; g += (k.b - .5) * 2.4 * jolt; h += (k.a - .5) * 1.1 * loose * (1 - lift); }
      else if (b < 0) { const v = GRAV * k.air / 2 - z0 / k.air, s = Math.sin(Math.PI * a / k.air); h = z0 + v * a - GRAV * a * a / 2; f = f0 + (turn - f0) / k.air * a; g = (k.b - .5) * 1.1 * small * s; far = k.drift * a / k.air + k.fling * Math.sin(Math.PI * Math.pow(a / k.air, .75)); yaw += (k.a - .5) * .5 * small * s; }
      else { const fr = 15 + 12 * small, fz = 21 + 9 * small, om = (turn - f0) / k.air; f = turn + Math.max(om * .20 / fr * 3.2, -5.5 / k.R) * Math.sin(fr * b) * spring(b, .10 + .05 * (1 - small)) * back; h = Math.max(top + 1.3, -3.4 * Math.sin(fz * b) * spring(b, .10)); far = k.drift * (1 + b / .085) * spring(b, .085); yaw *= .35 + .65 * spring(b, .2); }
      const shove = 3.4 * ss(wash, Math.max(k.up, wash + .12), t), hold = b > 0 ? .45 + .55 * spring(b, .16) : 1;
      x += (dx * (push * hold + far) + (k.a - .5) * shove * hold) * back; y += (dy * (push * hold + far) + (k.b - .5) * shove * hold) * back; z = -MID + h * back; yaw *= back;
      q = qmul(spin(0, 0, 1, yaw), qmul(spin(-ay, ax, 0, g), spin(ax, ay, 0, f)));
    }
    // 哪一面朝著眼睛：換面的那一瞬間剛好側到只剩一條線，這時候把形狀左右對調，翻完才放得回原來的洞
    const nx = 2 * (q[0] * q[2] + q[3] * q[1]), ny = 2 * (q[1] * q[2] - q[3] * q[0]), nz = 1 - 2 * (q[0] * q[0] + q[1] * q[1]), face = nx * (W / 2 - x) + ny * (H / 2 - y) + nz * (EYE - z);
    out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = th; out[o + 4] = q[0]; out[o + 5] = q[1]; out[o + 6] = q[2]; out[o + 7] = q[3]; out[o + 8] = ax; out[o + 9] = ay; out[o + 10] = (face < 0 ? 1 : 0) + .49 * loose; out[o + 11] = k.bit ? 0 : 1; out[o + 12] = k.x; out[o + 13] = k.y; out[o + 14] = k.q; out[o + 15] = k.bit ? 0 : Math.min(k.hw, 60);
  }
}
const topAt = t => -5 + 4.2 * ss(1.45 + LATE, 1.75 + LATE, t);      // 金面多高，最後快跟紙一樣高

/* ---------- 著色程式共用的部分 ---------- */
const f = (x, n = 4) => x.toFixed(n);
const TIME = `
uniform float uT,uPit;uniform vec3 uHole;       // 第幾秒｜新的黑洞多大｜炸開的那一點、到最遠的角落多遠
const float EYE=${f(EYE, 1)},DEEP=-30.;
float shock(float r){return r<240.?.085*pow(r/240.,1.5):.085+(r-240.)*.00053;}
float arrive(float r){return shock(r)+.015;}
float dry(float r){return ${f(1.58 + LATE)}+.32*(1.-pow(min(r/uHole.z,1.),.62));}
// 金子漲上來多少（0 還在很深的地方，1 滿了）和現在的液面多高
float rise(vec2 p){float r=length(p-uHole.xy);return S(0.,.13,uT-arrive(r)+.10*exp(-r/26.));}
float top(){return -5.+4.2*S(${f(1.45 + LATE)},${f(1.75 + LATE)},uT);}
float level(vec2 p){return mix(DEEP,top(),rise(p));}
// 炸開的力道把整片往眼睛頂過來，再落回去。大約百分之五
float kick(){float x=uT/.055;return 58.*x*exp(1.-x);}
// 火球的光：照在還沒碎的釉面上，每一條褶朝著它的那一面都亮。亮一次就暗下去
float flare(){return S(-.004,.020,uT)*exp(-uT*7.5)*1.45;}
// 燒燙的東西：最燙是白的，涼一點變黃，再來是橘、暗紅
vec3 heat(float k){return vec3(k*2.5,pow(k,1.55)*2.2,pow(k,2.7)*1.7);}
// 顏色壓進 8 位元：開三次方根，黑的地方才夠細
vec3 enc(vec3 c){return pow(clamp(c,0.,4.)*.25,vec3(1./3.));}
vec3 dec(vec3 c){return c*c*c*4.;}
`;
// 影子：從光的方向看過去，每個地方最高的東西多高（uSh）。先找擋住光的東西離多遠，越遠影子越糊
// N 是這個面朝哪：旁邊的點要跟「這個面延伸過去的高度」比，斜的面才不會自己擋到自己
const EDGE = 60, SHADE = `
uniform highp sampler2D uSh;
float high(vec2 q){return 260.-textureLod(uSh,(q+${f(EDGE, 1)})/(R+${f(EDGE * 2, 1)}),0.).r*360.;}
float lit(vec3 P,vec3 N){
  const vec2 K=vec2(.4845,.6534);vec2 q=P.xy+K*P.z,G=clamp(-N.xy/max(N.z-dot(N.xy,K),.05),-6.,6.),z=mod(floor(gl_FragCoord.xy),2.)*2.-1.;float a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*TAU,s=0.,n=0.;
  // 近的地方多找幾點，貼著的影子才不會漏掉
  for(int i=0;i<8;i++){float k=float(i),g=k*2.39996;vec2 v=pow((k+.3)/8.,1.6)*28.*vec2(cos(g),sin(g));float h=high(q+v)-P.z-max(dot(G,v),0.);if(h>2.){s+=h;n+=1.;}}
  float d=s/max(n,1.),w=clamp(d*.24,.7,34.),o=0.;
  if(n>.5)for(int i=0;i<18;i++){float k=float(i),g=a+k*2.39996;vec2 v=sqrt((k+.5)/18.)*w*vec2(cos(g),sin(g));o+=S(1.,2.4+w*.10,high(q+v)-P.z-max(dot(G,v),0.));}
  // 相鄰的像素取的點不一樣，再把四個平均，顆粒才看不出來
  o/=18.;o-=.5*z.x*dFdx(o);o-=.5*z.y*dFdy(o);return 1.-sat(o);
}
`;

/* ---------- 碎片：每一塊都有厚度，上面是黑釉，中間是白胎，背面是下一頁的紙 ---------- */
// aP：離自己中心多遠（x、y）、哪一種點、裂痕幾秒跑到這裡。aN：斷面朝哪、縫往哪邊縮。aD：離邊多遠、第幾塊
//   哪一種點：0 上面、1 下面、2 斷面上緣、3 斷面下緣，碎屑再加 4
// uRig 每塊四格：在哪裡和多厚｜轉了多少｜翻面的軸、翻過了沒（小數是鬆了沒）、有沒有縫｜本來在哪裡、亂數、一半有多寬
const PIECE_V = shadow => TIME + `
layout(location=0) in vec4 aP;layout(location=1) in vec4 aN;layout(location=2) in vec2 aD;uniform highp sampler2D uRig;
out vec3 vN,vE;out vec2 vQ;centroid out float vD,vL,vS,vO,vG;centroid out vec3 vP;flat out vec4 vK;flat out float vZ;
vec3 turn(vec4 q,vec3 v){vec3 t=2.*cross(q.xyz,v);return v+q.w*t+cross(q.xyz,t);}
// 縫的一半多寬。先是一條髮絲，再慢慢張開，金子上來才被撐大；最後從外往裡合起來，合之前有一顆鼓鼓的金子沿著縫往中心滾
float slit(float r,float age){float x=uT-dry(r),w=.09*S(0.,.02,age)+.32*S(.02,.17,age)+(.34+.7*exp(-r/70.))*S(0.,.2,uT-arrive(r))+.36*S(.28,.6,uT);return w*S(0.,-.055,x)*(1.+(.35+.55*S(20.,200.,r))*exp(-(x+.08)*(x+.08)/.0011));}
void main(){
  int i=int(aD.y+.5);vec4 a=texelFetch(uRig,ivec2(0,i),0),q=texelFetch(uRig,ivec2(1,i),0),e=texelFetch(uRig,ivec2(2,i),0);vK=texelFetch(uRig,ivec2(3,i),0);
  float k=mod(aP.z,4.),age=uT-${f(TC)}-aP.w,gp=e.w*slit(length(vK.xy+aP.xy-uHole.xy),age);
  vG=gp-.45*S(.10,0.,gp);                        // 縫還沒開的時候兩邊疊一點點，才不會漏光
  vec2 v=aP.xy+aN.zw*vG,n=aN.xy;vQ=vK.xy+v;vL=dot(vQ,vec2(-n.y,n.x));vO=S(0.,.03,age);vZ=fract(e.z)*2.;
  if(e.z>.99){v=2.*dot(v,e.xy)*e.xy-v;n=2.*dot(n,e.xy)*e.xy-n;}
  float up=(k<.5||(k>1.5&&k<2.5))?1.:-1.;vec3 p=a.xyz+turn(q,vec3(v,up*a.w*.5));
  if(k>1.5&&aP.z<3.5)p.z-=60.*S(.06,0.,gp);      // 縫還沒開，斷面先藏到底下
  vN=turn(q,k<1.5?vec3(0.,0.,up):vec3(n,0.));vE=turn(q,vec3(n,0.));vS=aP.z;vP=p;vD=aD.x;
  ${shadow ? `gl_Position=vec4(((p.xy+vec2(.4845,.6534)*p.z+${f(EDGE, 1)})/(R+${f(EDGE * 2, 1)}))*2.-1.,(260.-p.z)/180.-1.,1.);`
    : `float w=(EYE-p.z-kick())/EYE;gl_Position=vec4((p.xy-R*.5)/(R*.5),-p.z/600.*w,w);`}
  if(k<1.5&&(k<.5)==(e.z>.99))gl_Position=vec4(0.,0.,3.,1.);      // 背對眼睛的那一面不用畫
}`;
const PIECE_IN = `in vec3 vN,vE;in vec2 vQ;centroid in float vD,vL,vS,vO,vG;centroid in vec3 vP;flat in vec4 vK;flat in float vZ;`;
// 浸在金子裡的部分不畫，水線抹一個像素
const WET = `float wet=S(-1.,1.,(vP.z-level(vP.xy))/clamp(fwidth(vP.z),.03,2.));`;
const SHADOW_F = PIECE_IN + `void main(){}`;
// 給液面看的：哪裡有碎片壓著、碎片多高、有沒有碎片、朝下那面是黑是白
const MAP_F = TIME + PIECE_IN + `out vec4 o;
void main(){${WET}float h=vP.z+5.,s=mod(vS,4.);if(wet<.004||vS>3.5){o=vec4(0.);return;}o=vec4(S(20.,9.,h),clamp(h/170.,0.,1.),1.,s<.5?1.:s<1.5?0.:.6)*wet;}`;

const PIECE_F = TIME + SHADE + LACQ + PIECE_IN + `
uniform sampler2D uNew,uSoft,uGld;uniform vec4 uSa;out vec4 o;
vec3 pool(vec2 p,float l){vec3 g=textureLod(uGld,p/R,l).rgb;return g*g*4.;}
float lamp(vec2 d){return S(.05,-.03,box(rot(.32)*(d-vec2(-.66,-.92)),vec2(0.),vec2(.20,.12),.04));}
void main(){
  ${WET}if(wet<.004){o=vec4(0.);return;}
  vec2 p=gl_FragCoord.xy*uPx;float px=uPx,bit=step(3.5,vS),s=vS-4.*bit,lift=vZ,over=max(vP.z-level(vP.xy),0.);
  vec3 n=normalize(vN),Lg=normalize(vec3(-.46,-.62,.95)),c;
  // 金子照上來的光：底下露出來的金子越多越亮，越靠近越亮
  vec3 E=vec3(0.);if(s>.5||vD<6.)E=pool(p+n.xy*min(over,60.)*.6,4.6)*(1.-textureLod(uSoft,p/R,1.5).r);      // 黑釉中間用不到
  if(s<.5){                                      // 黑釉：像鏡子
    vec3 em=vec3(0.);vec2 sg=vec2(0.);    vec2 d0=(p-R*.5)/900.*1.5+vec2(.02,-.05);float x=vD+vG,flat_=1.-S(.0003,.02,1.-n.z),y=vD+min(vG,0.),side=y<0.?-1.:1.,cd=0.,ch=0.,ag=S(.0,.5,uT-arrive(length(vQ-uHole.xy)));
    if(bit<.5){
      // 釉面本來就不是完全平的；沿著縫，兩邊高低錯開一點，反光就在縫那裡斷掉
      if(lift>0.){vec2 u=vQ+vK.z*900.;n+=vec3(sin(u.x*.034+u.y*.019+1.7*sin(u.y*.021)),sin(u.y*.031-u.x*.017+1.7*sin(u.x*.023)),0.)*(.012+.033*(1.-flat_))*lift;}
      n+=vE*(vK.z-.5)*.22*S(min(3.2,vK.w*.9),0.,x)*vO;
      // 邊緣崩掉的小缺口：有的一整段都沒有，有的連著好幾片。剛裂的時候很少，被金子撬開才多
      if(vD<6.){vec2 q=vQ+vK.z*700.;cd=vO*(5.6*(n2(q*.155)*.60+n2(q*.39+30.)*.40+(n2(q*.026+70.)-.5)*1.15-.775-.40*(1.-ag)));cd=min(cd,vK.w*.48);ch=S(vD-px*.55,vD+px*.55,cd)*S(0.,.45,cd);n+=vE*S(1.5+px*.5,.15,vD)*lift*ag*.85;}
      n+=vec3(vQ-vK.xy,0.)*.0055*(1.-flat_);
      // 還沒被震波衝到的地方，還被那一點扯著；衝到的那一下整片往上一頂，然後彈平。繃緊的褶傳力比較快，所以前緣是長長短短的尖刺，不是一圈
      if(lift<1.){
        float r0=length(vQ-uHole.xy);vec2 u0=(vQ-uHole.xy)/(r0+1.),t0=vec2(-u0.y,u0.x);float sp=pow(n2(u0*8.+11.),3.)*1.6+.35*pow(n2(u0*19.+31.),3.),x0=uT-shock(r0)*(1.+.22*(n2(u0*2.3+7.)-.5))+(.012+.085*min(r0/320.,1.))*sp,hold=S(.030,-.004,x0);
        vec2 g=hold>0.?sag(vQ,uSa):vec2(0.);if(uT<.75)em=ember(vQ,g*mix(.55,1.,hold),uHole.xy)*(1.-lift)*exp(-uT*7.);float w0=clamp((x0-.008)/.0075,-4.,4.);sg=u0*.30*w0*exp(-w0*w0)*S(.03,.30,sp)+g*hold;
        // 火球照過來：褶子朝著光的那一面從中心一路亮到畫面邊
        // 每個點取兩次平均，褶子的稜線才不會一格一格的
        float fl=flare()*(1.-lift)*(300./(r0+300.))*mix(.30,1.,hold);if(fl>.004){vec3 l=normalize(vec3((-u0*.62+t0*.72)*r0,60.+uT*520.)),v=normalize(l+vec3(0.,0.,1.));vec2 gw=u0*w0*exp(-w0*w0)*.5*S(.05,.5,sp);
          for(int i=0;i<2;i++){float k=max(dot(normalize(vec3(-(hold>0.?sag(vQ+vec2(.46,.27)*uPx*(float(i)*2.-1.),uSa)*3.4*hold:vec2(0.))-gw,1.)),v),0.);em+=vec3(1.,.55,.15)*(pow(k,22.)*.43+pow(k,6.)*.025)*fl+vec3(1.,.86,.60)*pow(k,120.)*.36*fl*fl;}}
      }
      n=normalize(n);
    }
    vec3 r=vec3(2.*n.z*n.xy,2.*n.z*n.z-1.);float F=.030+.97*pow(1.-min(abs(n.z),1.),5.);vec2 d=d0+r.xy;
    float t=1.-flat_,w=win(d);if(lift>0.||t>0.)w+=(haze(d)-haze(d0))*mix(1.6*t,.55,lift)+t*(sash(d)+lamp(d)*lift*8.);
    c=max(vec3(.0035,.0035,.0042)+vec3(.80,.88,1.)*w*F*S(-.08,.12,r.z),vec3(.0012,.0012,.0015));if(lift<1.)c=mix(lacq(vP.xy,sg-n.xy*vO),c,lift);c+=em;
    if(r.z<.08)c+=pool(p+r.xy*min(over/max(-r.z,.18),170.),2.4)*min(F,.19)*S(.08,-.12,r.z)*1.2;      // 再斜就照到底下的金
    if(bit<.5&&vD<6.){
      // 縫：中間一條黑，迎著光的那一邊斷口亮一下，一段有一段沒有
      float hw=max(.16,vG),core=S(hw+px*.6,hw-px*.6,x)*min(1.,hw/px*1.6)*vO,sg=max(.26,px*.55),rim=exp(-y*y/(sg*sg))*.26/sg*vO,fc=dot(vE.xy,vec2(-.6,-.8))*side;
      float gl=(pow(max(fc,0.),1.3)*1.1+.30*pow(max(-fc,0.),3.))*S(.25,.75,n2(vec2(vL*.22+vK.z*90.,3.))*.6+n2(vec2(vL*.9,vK.z*50.))*.4);
      c=c*(1.-core)+(vec3(.80,.88,1.)*.75*gl*(1.-.55*ag)+E*.16)*rim*(1.-ch);
      if(ch>0.){vec2 g=vec2(n2(vQ*.4+3.),n2(vQ*.4+43.))-.5;vec3 m=normalize(vN+vec3(g*.9,0.)+vE*.8);c=mix(c,vec3(.74,.70,.63)*(.05+.50*max(dot(m,Lg),0.)*lit(vP,normalize(vN)))*(.30+.70*S(0.,cd,vD))+E*.30,ch);}
    }
  }else{
    float df=max(dot(n,Lg),0.)/Lg.z,dn=.5-.5*n.z,sh=uT<${f(1.7 + LATE)}?mix(lit(vP+n,n),1.,S(${f(1.5 + LATE)},${f(1.7 + LATE)},uT)):1.,eye=mix(.34,1.,S(.30,.80,uT));      // eye：前面整片黑，白的東西不要搶
    if(s<1.5){                                   // 背面的紙
      vec3 t=mix(texture(uNew,vQ/R).rgb,vec3(.66),bit);t=t*t*4.;
      c=t*mix(1.,eye,bit)*mix(.30+.70*df*sh,1.,S(.99985,1.,n.z)*sh)*(1.-.18*S(1.6,.2,vD)*(1.-bit)*S(.02,.35,1.-n.z))+t*E*dn*1.6;
    }else{                                       // 斷面：上面薄薄一層黑釉，底下是粗粗的胎，越往紙那面越白
      float t=s-2.,gz=.20+.06*n2(vQ*.30);vec2 u=vec2(vL,t*5.6+vK.z*60.);float ro=n2(u*vec2(.34,.60))*.45+n2(u*vec2(1.3,1.6)+7.)*.55;vec3 b=mix(vec3(.44,.37,.30),vec3(.86,.815,.735),S(.18,.62,t+.25*(ro-.5)))*(.80+.36*ro);
      n=normalize(n+vec3(n2(u*.21+9.)-.5,n2(u*.21+59.)-.5,(ro-.5)*.7)*.80);df=max(dot(n,Lg),0.)/Lg.z;
      // 縫很窄的時候，光照不進去；靠近金子的地方被金子照亮
      float w=5.6*(1.-textureLod(uSoft,p/R,0.).r),dp=max(-vP.z,0.),ao=w/(w+.9*dp+.05),k=S(gz+.05,gz-.03,t);
      c=b*(.10+.74*df*sh)*ao*eye+b*(E*(.70+.90*S(40.,0.,over))+pool(p,1.)*S(16.,0.,over)*.42);
      c=mix(c,vec3(.006)+vec3(.80,.88,1.)*.45*S(.10,.02,abs(t-.02))*(.04+df*df)*S(.2,.7,n2(vec2(vL*.3,vK.z*40.)))*ao,k*(1.-bit*.5));
    }
  }
  o=vec4(enc(c)+(h2(gl_FragCoord.xy)-.5)/255.,1.)*wet;
}`;

// 噴出來的液體：一條有圓弧的水柱，頭圓尾細，飛一飛就斷成一顆一顆
const JET_V = TIME + `
layout(location=0) in vec4 aA;layout(location=1) in vec4 aB;layout(location=2) in vec4 aC;out vec3 vJ;out vec2 vP2;flat out vec3 vI;
vec3 fly(float a){float k=aC.z;return vec3(aA.xy+aB.xy*(1.-exp(-k*a))/k,aB.z*a-1300.*a*a);}
vec2 scr(vec3 p){return (p.xy-R*.5)*EYE/(EYE-p.z-kick());}
void main(){
  float a=uT-aA.z,land=aB.z/1300.,i=float(gl_VertexID/2)/${f(JK, 1)},x=float(gl_VertexID%2)*2.-1.;gl_Position=vec4(0.,0.,3.,1.);if(a<=0.||a-aB.w>=land)return;
  // 頭是圓的，點要密一點：前半的點都給頭
  float hd=min(a,land),tl=clamp(a-aB.w,0.,land),len=length(scr(fly(hd))-scr(fly(tl)))+.01,W=aA.w*(1.+.5*S(0.,.05,a)),c=min(W*1.2/len,.45),j=min(i*2.,1.),u=i<.5?c*(1.-cos(j*1.5708)):mix(c,1.,i*2.-1.),t=mix(hd,tl,u);vec3 p=fly(t),q=fly(max(t-.004,0.)),s=fly(t+.004);vec2 g=scr(s)-scr(q);float gl=length(g);g=gl>1e-4?g/gl:vec2(1.,0.);
  float w=W*(u<c?sqrt(max(1.-pow(1.-u/c,2.),0.)):pow((1.-u)/(1.-c),mix(.5,.9,S(1.5,6.,len/W))));
  w*=1.+(.30*sin(u*len/W*1.15+aC.y*60.)+.22*sin(u*len/W*.53+aC.y*23.))*S(0.,c*1.3,u);w*=mix(1.,.12+1.05*pow(abs(sin(u*len/W*.42+aC.y*40.)),.7),S(.05,.24,a)*S(0.,c*1.5,u));      // 越飛越細，最後斷成珠子
  vec2 n=vec2(-g.y,g.x);p.xy+=n*x*max(w,uPx*.45*step(.02,w)*(EYE-p.z)/EYE);vJ=vec3(x,u<c?1.-u/c:-(u-c)/(1.-c)*.7*S(7.,1.5,len/W),a);vP2=n;vI=vec3(aC.xy,W);
  float z=(EYE-p.z-kick())/EYE;gl_Position=vec4((p.xy-R*.5)/(R*.5),-min((p.z+2.)/600.,.98)*z,z);
}`;
/* ---------- 金子 ---------- */
const BLUR_F = `in vec2 vUv;out vec4 o;uniform sampler2D uSrc;uniform vec2 uDir;
void main(){vec4 s=vec4(0.);float k=0.;for(int i=0;i<6;i++){float x=1.+2.*float(i),w=exp(-x*x/(2.*4.5*4.5));s+=w*(texture(uSrc,vUv+uDir*x)+texture(uSrc,vUv-uDir*x));k+=2.*w;}o=s/k;}`;
// 液面：會往外傳的波。碎片離開或落下的地方，液面跟著被帶起來、壓下去；金子從中心一波一波漲上來
// uW：高度、速度、上一步被碎片壓住多少。uE 是一格幾個單位
const WAVE_F = TIME + `in vec2 vUv;out vec4 o;uniform sampler2D uW,uSoft;uniform vec2 uE;
void main(){
  vec2 e=uE/R,p=vUv*R;vec4 c=texture(uW,vUv);const float dt=1./${HZ}.;
  vec2 k=texture(uW,vUv-vec2(e.x,0.)).rg+texture(uW,vUv+vec2(e.x,0.)).rg+texture(uW,vUv+vec2(0.,e.y)).rg+texture(uW,vUv-vec2(0.,e.y)).rg,j=texture(uW,vUv+e).rg+texture(uW,vUv-e).rg+texture(uW,vUv+vec2(e.x,-e.y)).rg+texture(uW,vUv+vec2(-e.x,e.y)).rg,la=(k*4.+j-20.*c.rg)/6.;
  float s=(textureLod(uSoft,vUv+e*3.,.5).r+textureLod(uSoft,vUv-e*3.,.5).r+textureLod(uSoft,vUv+vec2(e.x,-e.y)*3.,.5).r+textureLod(uSoft,vUv+vec2(-e.x,e.y)*3.,.5).r)*.25,q=length(p-uHole.xy),an=atan(p.y-uHole.y,p.x-uHole.x);
  float ring=1300.*(1.-S(.5,.9,uT)),boil=760.*S(0.,.10,uT)*(1.-S(.8,1.35,uT)),f=0.;
  if(ring+boil>0.){float x=(uT-arrive(q)-.03)/.028;f=(n2(p*.0125+vec2(0.,uT*2.1))*1.25+n2(p*.023-vec2(uT*2.6,0.)-20.)*.75-1.)*boil*(1.+1.4*exp(-q*q/15000.));if(x*x<9.)f+=exp(-x*x)*ring*(.35+1.3*n2(vec2(an*2.2+9.,q*.018)));}
  float v=c.g+(168.*168.*la.x/(uE.x*uE.y)-46.*c.r-(1.2+7.*s)*c.g+f)*dt+la.y*.11,h=c.r+v*dt+(c.b-s)*6.5;
  o=vec4(h/(1.+max(abs(h)-22.,0.)*.02),clamp(v,-900.,900.),s,1.);
}`;
const GOLD = `
uniform sampler2D uMap,uSoft,uWav;uniform float uLag;
const vec3 AU=vec3(1.,.630,.185);
// 金子照到的房間：一扇大窗、兩條長燈、一盞很亮的燈，其他地方是暗的。燈的中間亮、旁邊慢慢暗下去，金子才會從白、黃、橘一路深到褐
// b 是一個像素裡映進來多寬。縫越細、弧度越急就越寬，燈要抹開，亮線才不會斷成虛線
float tube(vec2 q,float l,float w,float b){float v=w*w+b*b;return exp(-q.y*q.y/v)*w/sqrt(v)*S(l+.22,l-.22,abs(q.x));}
// 跟 kit 的 win 一樣的窗，邊緣多抹開 b
float winb(vec2 d,float b){vec2 q=rot(.32)*(d-vec2(-.40,-.62));float a=S(.16+b*.7,-.10-b*.7,box(q,vec2(0.),vec2(.34,.20),.06));q=rot(-.9)*(d-vec2(.72,.66));return a+.55*S(.05+b*.7,-.03-b*.7,box(q,vec2(0.),vec2(.50,.035),.03))/(1.+b*4.);}
vec3 room(vec2 d,float b){
  vec2 c=d-vec2(-.30,-.50);float w=winb(d,b),k=S(.05+b*.7,-.03-b*.7,box(rot(.32)*(d-vec2(-.66,-.92)),vec2(0.),vec2(.20,.12),.04));
  return vec3(.050,.036,.022)+vec3(.30,.27,.21)*exp(-dot(c,c)*1.5)+vec3(1.,.98,.92)*w*(.45+1.1*exp(-dot(c,c)*9.))+vec3(1.9,1.75,1.45)*tube(rot(-.42)*(d-vec2(.52,-.24)),.85,.070,b)+vec3(1.05,.92,.70)*tube(rot(.55)*(d-vec2(-.44,.60)),.75,.13,b)+vec3(.46,.40,.30)*tube(rot(-.25)*(d-vec2(.34,.66)),.70,.24,b)+vec3(5.5,5.2,4.6)*k/(1.+b*5.);
}
float wav(vec2 p){vec2 w=textureLod(uWav,p/R,0.).rg;return w.r+w.g*uLag;}
vec3 gold(vec2 p,float sh){                    // sh：這裡有沒有被影子蓋到
  float ri=rise(p),r0=length(p-uHole.xy),age=uT-arrive(r0),flush=S(${f(1.40 + LATE)},${f(1.70 + LATE)},uT);if(ri<=0.)return vec3(.0012,.0010,.0011);
  const float G=4.5;vec2 uv=p/R,t=vec2(2.,0.);float a=textureLod(uSoft,uv,0.).r,op=max(1.-a,.015);
  // 表面張力：碰到碎片的地方往下彎。縫很窄的時候兩邊連在一起，整條鼓成半圓
  vec2 ga=vec2(textureLod(uSoft,(p+t)/R,0.).r-textureLod(uSoft,(p-t)/R,0.).r,textureLod(uSoft,(p+t.yx)/R,0.).r-textureLod(uSoft,(p-t.yx)/R,0.).r)/(2.*t.x),x=G*G*ga/op;
  float xl=length(x),hw=.5*op*G*2.5066*exp(min(xl*xl/(2.*G*G),1.2)),xi=min(xl/max(hw,.3),1.);vec2 m=x/max(xl,1e-4)*xi*.90;
  vec2 g=vec2(wav(p+t)-wav(p-t),wav(p+t.yx)-wav(p-t.yx))/(2.*t.x);
  // 中間剩下來的就是新的黑洞：金子往裡面滑下去
  float pit=uPit*S(.06,.92,uT),pd=r0-pit;if(uPit>0.&&pd<120.&&pit>0.){if(pd<0.)return vec3(.0035,.0035,.0042);vec2 w=(p-uHole.xy)/r0;g+=(w*.95+vec2(-w.y,w.x)*.30*sin(atan(w.y,w.x)*2.+log(r0)*3.-uT*8.))*exp(-pd/(.7*pit+14.))*(1.-flush);}
  vec3 n=normalize(vec3(m,sqrt(max(1.-dot(m,m),.05)))-vec3(g*1.15,0.)),r=vec3(2.*n.z*n.xy,2.*n.z*n.z-1.);
  // 細的縫，一個像素裡弧面就轉了一大截，映到的東西比像素還細。所以在那一截弧面上取五點平均，亮線才會乾淨，不會一格一格的
  vec2 d0=(p-R*.5)/600.+vec2(.02,-.05);float hz=S(-.25,.55,r.z),b=uPx/max(hw,.3)*S(7.,4.,hw);vec3 L=vec3(0.);
  if(b<.004)L=room(d0+r.xy,0.)*mix(.10,1.,hz);
  else{vec2 u=x/max(xl,1e-4);hz=0.;for(int i=-2;i<3;i++){
    vec2 q=u*clamp(xi+b*.75*float(i),-1.,1.)*.90;vec3 e=normalize(vec3(q,sqrt(max(1.-dot(q,q),.05)))-vec3(g*1.15,0.));float z=S(-.25,.55,2.*e.z*e.z-1.),k=(3.-abs(float(i)))/9.;hz+=z*k;L+=room(d0+2.*e.z*e.xy,b)*mix(.10,1.,z)*k;}}
  vec3 c=AU*L+AU*AU*AU*.20*(1.-hz);c+=vec3(1.,.93,.78)*max(c.r-1.05,0.)*.55;      // 太亮的地方眼睛看到的是白的
  // 倒影：順著反射出去的方向走，碰到飛在上面的碎片，看到的就是它的底面
  vec2 rd=r.xy/max(r.z,.30);float oc=0.,wh=0.,h=11.;
  for(int i=0;i<4;i++){vec4 s=textureLod(uSoft,(p+rd*h)/R,float(i)*.3);float H=s.g*170./max(s.b,.03),k=s.b*S(h*.35,h*.85,H)*S(8.,15.,H);wh=mix(wh,s.a/max(s.b,.03),k);oc=max(oc,k);h*=1.95;}
  c=mix(c,AU*mix(vec3(.015),vec3(.42,.36,.30),wh),oc*.92)*mix(.45,1.,sh);
  // 縫裡比較暗；最後金子跟紙一樣高，就不暗了，再細也還是亮的
  float ao=mix(.42,1.,max(S(.6,7.,hw),flush))*max(S(.003,.035,1.-a),max(.6*S(.9,1.15,uT),flush));c*=mix(1.,.45,S(.80,1.,xi)*S(1.5,5.,hw))*ao;c=mix(c,AU*.80,flush*S(1.5,.4,hw)*.75);
  // 剛湧上來的時候燙得自己發光：深的地方暗紅，越近越橘，涼了才是金
  float hot=1.-S(.08,.42,age),seen=S(.003,.035,1.-a)*(1.-.75*xi*xi)*(.7+.6*n2(p*.09+vec2(0.,uT*3.))),core=uT>.7?0.:exp(-uT*4.8)*exp(-r0/(12.+min(uT,.22)*700.));
  return c*S(.35,1.,ri)+heat(core*1.35*(.55+.9*n2(p*.016+vec2(0.,uT*3.))))*(1.-S(.6,1.,ri)*.25)+seen*hot*(vec3(1.,.10,.008)*S(0.,.35,ri)*(.10+.25*S(1.,.5,ri))+vec3(1.,.36,.05)*S(.35,.85,ri)*.36)+seen*vec3(1.,.36,.05)*.18*exp(-r0*r0/14000.)*S(0.,.4,ri)*(1.-S(.5,1.2,uT));
}`;
// 蓋滿整張的幾件事。uMode：0 還沒裂的黑釉、1 下一頁、2 金子和碎片疊起來、3 小的一張金子（透明度存影子）
const PAGE_F = TIME + SHADE + GOLD + `
in vec2 vUv;out vec4 o;uniform sampler2D uImg,uGld;uniform int uMode;uniform float uRaw;
void main(){
  vec2 p=vUv*R;vec3 c;
  if(uMode==3){float sh=uT<${f(1.62 + LATE)}?lit(vec3(p,3.),vec3(0.,0.,1.)):1.;o=vec4(pack(gold(p,sh)),sh);return;}
  if(uMode==0)c=glaze(p);
  else if(uMode==1)c=unpack(textureLod(uImg,vUv,0.).rgb);
  else{vec4 s=textureLod(uImg,vUv,0.);if(s.a<.996)s.rgb+=enc(gold(p,textureLod(uGld,vUv,.8).a))*(1.-s.a);c=dec(s.rgb);      // 在壓過的顏色裡疊，黑和金的交界才不會有鋸齒
    vec3 b=textureLod(uGld,vUv,4.).rgb;c+=b*b*4.*.06*S(.0,.2,uT)*(1.-S(${f(1.55 + LATE)},${f(1.85 + LATE)},uT))*(1.-textureLod(uSoft,vUv,2.5).b);}
  o=uRaw>.5?vec4(pack(c),1.):vec4(show(c,gl_FragCoord.xy),1.);
}`;

const JET_F = TIME + LACQ + GOLD + `
in vec3 vJ;in vec2 vP2;flat in vec3 vI;out vec4 o;
void main(){
  vec2 p=gl_FragCoord.xy*uPx;float x=clamp(vJ.x,-1.,1.)*.95;vec3 n=normalize(vec3(vP2*x+vec2(vP2.y,-vP2.x)*vJ.y*.9,sqrt(max(1.-x*x-vJ.y*vJ.y*.8,.04)))),r=vec3(2.*n.z*n.xy,2.*n.z*n.z-1.),c;vec2 d0=(p-R*.5)/600.+vec2(.02,-.05);
  if(vI.x>.5)c=vec3(.0035)+vec3(.85,.93,1.)*(win(d0+r.xy)*.42+.05*pow(1.-n.z,3.));
  else{c=AU*room(d0+r.xy,min(uPx/vI.z,.5))*mix(.12,1.,S(-.25,.55,r.z));c+=vec3(1.,.93,.78)*max(c.r-1.05,0.)*.55;c+=heat(1.15*exp(-vJ.z*10.)*(1.-.80*x*x));}
  o=vec4(enc(c)+(h2(gl_FragCoord.xy)-.5)/255.,1.);
}`;

/* ---------- 把每一格交給顯示卡 ---------- */
export class Shards {
  static END = END;
  constructor(kit) {
    const gl = this.gl = kit.gl; this.kit = kit; this.no = 0; this.cut = null; this.job = null; this.tick = -1; this.pose = new Float32Array(16 * CAP);
    this.P = { map: new Prog(gl, '液面看到的碎片', MAP_F, PIECE_V(false)), shadow: new Prog(gl, '碎片的影子', SHADOW_F, PIECE_V(true)), piece: new Prog(gl, '碎片', PIECE_F, PIECE_V(false)), blur: new Prog(gl, '抹勻', BLUR_F), wave: new Prog(gl, '金的液面', WAVE_F), page: new Prog(gl, '熔金', PAGE_F), jet: new Prog(gl, '噴出來的金和墨', JET_F, JET_V) };
    this.rig = texture(gl, 'rgba32f', 4, CAP);
    // 兩份輪流用：算下一次的時候，不動正在畫的這一份
    this.slots = [0, 1].map(() => { const va = gl.createVertexArray(), vb = gl.createBuffer(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); [[0, 4, 0], [1, 4, 16], [2, 2, 32]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 40, o); });
      const ja = gl.createVertexArray(), jb = gl.createBuffer(); gl.bindVertexArray(ja); gl.bindBuffer(gl.ARRAY_BUFFER, jb); for (const l of [0, 1, 2]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 48, l * 16); gl.vertexAttribDivisor(l, 1); } return { va, vb, ja, jb }; }); gl.bindVertexArray(null);
  }
  get ready() { return Object.values(this.P).every(p => p.ready); }

  // 先算好這次怎麼裂。還沒跑完就 draw，會當場把剩下的算完
  // hole：[x, y, 新的黑洞半徑]
  plan(hole, seed) { const no = ++this.no; return this.job = this.#plan(no, [...hole], seed, [...this.kit.R]); }
  *#plan(no, hole, seed, R) {
    let mark = performance.now(); const late = () => performance.now() - mark > 2.5, C = new Cracks(R, hole, rnd(40 + seed * 7919)), M = new Mesh(), K = [];
    while (C.step()) if (late()) { yield; mark = performance.now(); }
    for (const p of C.done) { K.push(solid(C, p, M, K.length)); if (late()) { yield; mark = performance.now(); } }
    const near = K.filter(k => k.d < 300); for (let i = 0; i < 84; i++) K.push(crumb(C, near, M, K.length));
    for (const k of K) { k.dx = (k.x - C.ex) / (k.d || 1); k.dy = (k.y - C.ey) / (k.d || 1); schedule(k, C.far); }
    yield; if (no !== this.no) return;           // 已經有人重新要一次了，這份不要
    const { gl } = this, slot = this.slots[this.cut?.slot === this.slots[0] ? 1 : 0]; gl.bindBuffer(gl.ARRAY_BUFFER, slot.vb); gl.bufferData(gl.ARRAY_BUFFER, M.a.subarray(0, M.n), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, slot.jb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...spurt(C, near)].flat()), gl.STATIC_DRAW);
    this.cut = { K, R, hole, seed, far: C.far, slot, n: M.n / 10 }; this.job = null; this.tick = -1;
  }
  #finish() { while (this.job) this.job.next(); }

  // sag：塌縮到底的時候，釉面被扯多深、繃多緊（跟前半最後一格接起來）
  draw(t, dt, next, to, sag = [0, 0]) {
    const { gl, kit } = this; t = slow(t); this.#finish();
    if (this.cut && (this.cut.R[0] !== kit.R[0] || this.cut.R[1] !== kit.R[1])) { this.plan(this.cut.hole, this.cut.seed); this.#finish(); }      // 紙的大小變了，要重裂
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    this.sag = sag; if (t >= END || (!this.cut && t > END / 2)) return this.#page(to, 1, t, next); if (t <= TC || !this.cut) return this.#page(to, 0, t, next);
    this.#size(); this.#flow(t); this.#pieces(t, next); this.#page(to, 2, t, this.F.pic);
  }
  // 會抹鋸齒、分得出前後的那張畫布，slabs.js 也借去用
  board() { this.#size(); return this.F.pic; }
  // 要用的畫布。畫布或紙的大小變了才重做
  #size() {
    const { gl, kit } = this, [W, H] = kit.R, key = [kit.w, kit.h, W, H].join(); if (this.key === key) return; for (const f of Object.values(this.F || {})) f.gone(); this.key = key; this.tick = -1;
    const w = Math.round(W), h = Math.round(H), w2 = Math.round(W / 2), h2 = Math.round(H / 2);
    this.F = { map: fbo(gl, 'rgba8', w, h, { ms: 4, depth: true, mip: true }), half: fbo(gl, 'rgba16f', w2, h), soft: fbo(gl, 'rgba16f', w2, h2, { mip: true }), wave: pair(gl, 'rgba16f', w2, h2), gold: fbo(gl, 'rgba8', w2, h2, { mip: true }), pic: fbo(gl, 'rgba8', kit.w, kit.h, { ms: 4, depth: true }), shadow: depthMap(gl, Math.round((W + EDGE * 2) * 1.25), Math.round((H + EDGE * 2) * 1.25)) };
  }
  // 每支程式都要知道的：第幾秒、從哪裡裂開
  #use(P, to, t) { return P.use(this.kit, to).set('uT', t).set('uHole', this.cut?.hole[0] || 0, this.cut?.hole[1] || 0, this.cut?.far || 1).set('uPit', this.cut?.hole[2] || 0); }
  #mesh(P, wipe) { const { gl, cut } = this; P.tex('uRig', this.rig); if (wipe) { gl.clearColor(0, 0, 0, 0); gl.clear(wipe); } gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(cut.slot.va); gl.drawArrays(gl.TRIANGLES, 0, cut.n); gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); }
  // 把碎片擺到 t 這一刻，看它們怎麼壓在液面上
  #place(t) {
    const { gl, P, F, cut, kit } = this; pose(cut, t, topAt(t), this.pose); gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D, this.rig); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 4, cut.K.length, gl.RGBA, gl.FLOAT, this.pose, 0);
    this.#mesh(this.#use(P.map, F.map, t), gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); settle(gl, F.map);
    P.blur.use(kit, F.half).set('uDir', 1 / F.map.w, 0).tex('uSrc', F.map).full(); P.blur.use(kit, F.soft).set('uDir', 0, 1 / F.map.h).tex('uSrc', F.half).full(); settle(gl, F.soft);
  }
  #wave(t) { const { F, P, kit } = this; this.#use(P.wave, F.wave.write, t).set('uE', kit.R[0] / F.wave.w, kit.R[1] / F.wave.h).tex('uW', F.wave.read).tex('uSoft', F.soft).full(); F.wave.swap(); }
  // 液面是一步一步算的。平常接著上一格往前；往回跳或跳很遠，就從頭快轉到這一刻
  #flow(t) {
    const { gl, F } = this, want = Math.floor(t * HZ + 1e-4), far = want < this.tick || want - this.tick > 8;
    if (this.tick < 0 || want < this.tick) { gl.bindFramebuffer(gl.FRAMEBUFFER, F.wave.read.f); gl.clearColor(0, 0, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); this.tick = Math.min(want, Math.floor(TC * HZ)); }
    while (far && want - this.tick > 1) { this.#place((this.tick + 2) / HZ); for (let i = 0; i < 2; i++) this.#wave(++this.tick / HZ); }
    this.#place(t); while (this.tick < want) this.#wave(++this.tick / HZ);
  }
  #pieces(t, next) {
    const { gl, P, F, kit } = this;
    this.#mesh(this.#use(P.shadow, F.shadow, t), gl.DEPTH_BUFFER_BIT);
    this.#gold(F.gold, 3, t, kit.noise, kit.noise); settle(gl, F.gold);
    if (next !== this.seen) { this.seen = next; kit.smooth(next); }
    this.#mesh(this.#use(P.piece, F.pic, t).tex('uNew', next).tex('uSoft', F.soft).tex('uGld', F.gold).tex('uSh', F.shadow).set('uSa', this.cut.hole[0], this.cut.hole[1], ...this.sag), gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (t < 1.10) { this.#use(P.jet, F.pic, t); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(this.cut.slot.ja); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, JK * 2 + 2, JETS); gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); }
    settle(gl, F.pic);
  }
  #gold(to, mode, t, img, glow) { const { P, F } = this; this.#use(P.page, to, t).int('uMode', mode).set('uRaw', to ? 1 : 0).set('uLag', t - this.tick / HZ).tex('uMap', F.map).tex('uSoft', F.soft).tex('uWav', F.wave.read).tex('uSh', F.shadow).tex('uImg', img).tex('uGld', glow).full(); }
  #page(to, mode, t, img) { if (mode === 2) this.#gold(to, mode, t, img, this.F.gold); else this.#use(this.P.page, to, t).int('uMode', mode).set('uRaw', to ? 1 : 0).tex('uImg', img).full(); }
}
// 只存遠近的畫布
function depthMap(gl, w, h) {
  const t = gl.createTexture(), f = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT16, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); return { t, f, w, h, gone() { gl.deleteTexture(t); gl.deleteFramebuffer(f); } };
}
