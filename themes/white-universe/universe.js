// 白宇宙的引擎：紙、黑洞、墨字、印的字、上層的紙，一格一格畫出來。網頁長什麼樣由 room.js 讀好交進來，這裡不碰網頁。
// 完整的換頁（turn）：黑洞往下一頁的位置拖，字各照各的樣子被抽走，紙被扯緊把洞拉住 → 撐不住，整張滑進洞裡 → 黑釉上只剩紙的白纖維往裡流 → 縮成一點 → 炸開，碎片翻面，背面是下一張紙。
// 短的換頁（hop）：紙不動，這一頁的墨被吸乾，洞滑到下一頁的位置，新的字從紙裡滲出來。
import { Kit, Prog, fbo, settle, clamp, mix, ss, rnd, sat, breath } from './kit.js';
import { Paper } from './paper.js';
import { Strands } from './strands.js';
import { Ink, nz } from './brush.js';
import { Flow, GAP, eta } from './ink.js';
import { Hole } from './hole.js';
import { PULL, RUSH, TWIST, law, fall, spin, lane } from './pull.js';
import { Cloth, Crease, Spr, IDLE } from './cloth.js';
import { World } from './world.js';
import { Fibres } from './fibres.js';
import { Trip, FULL, FALL, SLIP, GONE } from './trip.js';
import { compose, measure, warm as bone } from './glyph.js';
import { Shards, END, HANG } from './shards.js';
import { Print } from './print.js';
import { Slabs, Raft, Deck } from './slabs.js';
import { Fold, bands } from './fold.js';
export { compose, measure };

// 畫布開多大：紙的寬 R、幾個像素。畫布要在編程式之前就開好，不然改大小會卡到程式編完
function fit(w, h, quality) { const s0 = Math.min(w / 390, h / 760), R = [Math.min(w / s0, 620), h / s0], cw = R[0] * s0, dpr = Math.min(devicePixelRatio || 1, 3), most = Math.sqrt(4.2e6 / (cw * h * dpr * dpr)), k = dpr * Math.min(1, most) * quality; return { s0, R, cw, pw: Math.round(cw * k), ph: Math.round(h * k) }; }

export function universe(canvas, w0, h0) {
if (w0 && h0) { const { pw, ph } = fit(w0, h0, 1); canvas.width = pw; canvas.height = ph; }
// 換頁分兩半：前半（FRONT 秒）洞邊走邊吸、最後塌縮成一點，後半（BACK 秒）裂開、熔金、拼回來。UP 是字和墨滴被抽走的步調；late 把後半換成 .35 到 1，後半的時間表都用它
const FRONT = FULL + FALL, BACK = END + HANG + .095, DUR = FRONT + BACK, TS = FRONT / DUR, UP = .80 / RUSH, SHUT = .35 + .65 * (END + HANG - .004) / BACK, late = T => .35 + .65 * (T - TS) / (1 - TS), SPIN = -TWIST, kit = new Kit(canvas), gl = kit.gl, calm = matchMedia('(prefers-reduced-motion: reduce)');
const SAG = [1.5, .5];                             // 塌縮到底時釉面扯多深、繃多緊
const grabR = M => { const r = M * 5.196; return Math.min(r * 1.7, 14 + r * .9); };      // 洞抓住多大一圈紙
const paper = new Paper(kit), strands = new Strands(kit), hole = new Hole(kit), crease = new Crease(kit), world = new World(kit), fibres = new Fibres(kit), shards = new Shards(kit), slabs = new Slabs(kit, () => calm.matches ? null : shards.board()), deck = new Deck(kit), rafts = [0, 1, 2].map(i => new Raft(kit, slabs, i, i ? deck : null)), fold = new Fold(kit, world), blend = new Prog(gl, '淡入', `in vec2 vUv;uniform sampler2D uA,uB;uniform float uK;out vec4 o;void main(){o=vec4(mix(show(unpack(texture(uA,vUv).rgb),gl_FragCoord.xy),show(unpack(texture(uB,vUv).rgb),gl_FragCoord.xy),uK),1.);}`);
deck.all = [rafts[1], rafts[2]];

/* ---------- 一頁：字寫好、東西擺好 ---------- */
class Page {
  constructor(k) { this.k = k; this.v = 0; this.up = 0; this.print = new Print(kit); this.say = []; this.rings = []; this.h = { ...FAR }; this.L = null; this.xf = 1; }
  // L：room.js 讀來的一頁（位置從頁面最上面算起）；up：捲了多少。引擎裡一律用螢幕上的位置，捲動就整批搬
  place() { const L = this.L; if (!L) return; const u = this.up; this.h = L.hole ? { ...L.hole, y: L.hole.y - u } : { ...FAR }; this.say = L.say; this.rings = L.rings; const b = L.rings[0]; this.btn = b ? [b.x, b.y - u] : [-999, -999]; this.drops = L.drops.map(([x, y, r]) => [x, y - u, r]); this.tiny = L.tiny ? [L.tiny[0], L.tiny[1] - u] : null; if (L.hole && !L.hole.quiet && !u) spots[L.hole.gal] = { x: this.h.x, y: this.h.y, M: this.h.M }; }
  fill(L, up = 0) { this.whole = false; this.L = L; this.up = up; this.place(); this.key = L.key; this.print.set(L.print, L.high, [up, up + kit.R[1]]); this.shift = 0; { const g = JSON.stringify([L.folds, L.high]); if (g !== this.fsig) { this.fsig = g; this.B = L.folds?.length ? bands(L.folds, { bottom: L.high + 80, W: kit.R[0] }) : null; } } this.job = L.shards?.length ? slabs.plan(L, L.tabs) : null; this.slab_ = null; }
  // 碎紙頁：裂成哪些塊。later 一次做一點，slab 是現在就要
  chop(ms) { const t = performance.now(); while (this.job && performance.now() - t < ms) { const r = this.job.next(); if (r.done) { this.slab_ = r.value; this.job = null; } } return !this.job; }
  get slab() { this.chop(1e9); return this.slab_; }
  get broken() { return !this.whole && !!this.L?.shards?.length; }      // whole：大轉場的時候先當完整的紙（出發前合起來，落定了再裂開）
  // 摺紙頁的摺痕圖，跟印的字同一個位置。摺法或印的那一段換了才重算
  get creases() { if (!this.B) return null; const q = this.print, key = this.fsig + '|' + [q.top, q.high, q.t?.h, kit.w]; if (key !== this.ckey) { this.ckey = key; this.cr ||= fold.map(); const k = Math.min(1, kit.most / (q.t?.h || 1)) * .8; this.cr.draw(this.B, q.top, q.high, Math.round(kit.w * .8), Math.round((q.t?.h || 1) * k)); } return this.cr.t; }
  // 寫字。每次換到這一頁都重寫一次，所以沒有兩次一模一樣
  *write(seed) {
    // kin：換頁的時候每一筆怎麼被吸走（見 strands.js）。粗的數字一個接一個，小字一個字一片，其他的梳成一縷一縷
    const ink = new Ink(), kin = [], [hx, hy] = [this.h.x, this.h.y + this.up], rk = rnd(seed * 23 + 1); let n = 0, clock = 0;
    for (const s of this.say) {
      for (const _ of bone(s.text)) yield;          // 沒寫過的字要先拆筆畫，很花時間，分成好幾步
      const { strokes } = compose(s.text, { ...s, dir: 'h', seed: seed * 31 + hash(s.text) }), C = {}, dl = 1 / Math.max(8, this.say.length); yield;
      for (const q of strokes) { const c = C[q.ch ?? 0] ||= { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, q: rk() }; for (const [x, y] of q.p) { c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); } }
      // 冒號很輕，跟旁邊的數字差不多遠時，讓數字先走
      const L = Object.values(C); for (const c of L) { c.x = (c.x0 + c.x1) / 2; c.y = (c.y0 + c.y1) / 2; c.r = Math.hypot(c.x - hx, c.y - hy); c.k = s.kind === 'num' ? 1 : s.kind === 'small' ? 3 : 2; if (c.k === 1 && c.y1 - c.y0 < s.size * .7) c.r += 12; } [...L].sort((a, b) => a.r - b.r).forEach((c, i) => { c.at = c.k === 1 ? .03 + .062 * i : c.k === 3 ? .02 + .16 * c.q + .10 * ss(200, 600, c.r) : 0; });
      for (let i = 0; i < strokes.length; i++) { strokes[i].tone = s.white ? -1 : s.dim; ink.stroke(strokes[i], n * dl, (n + 1) * dl); kin[ink.id] = C[strokes[i].ch ?? 0]; if (i % 6 === 5) yield; } n++; if (s.kind === 'num') clock = ink.id;
    }
    // 按鈕：一筆畫一個圈，沒有合起來
    for (const g of this.rings) { const r = rnd(seed * 17 + 3), a = g.x, b = g.y, E = [], t0 = -2.5 + r() * .5; for (let i = 0; i <= 40; i++) { const e = i / 40, t = t0 + e * (5.9 + .3 * r()), q = g.r * (1 - e * .05); E.push([a + Math.cos(t) * q * 1.02, b + Math.sin(t) * q * .96, .75 + .5 * Math.exp(-e * 9) + .25 * Math.sin(e * 7) - .35 * ss(.6, 1, e)]); } ink.stroke({ p: E, w: g.off ? 4 : 6.5 * Math.min(1, g.r / 38), dry: g.off ? .45 : .30, ink: g.off ? 1 : 1.12, tone: g.off ? .5 : .95, cut: .8, seed: seed + 5 }, .9, 1); kin[ink.id] = { k: 1, at: .06 }; }      // 圈是一條線：從一頭被抽出去
    const [P, Q, N] = ink.out(); this.P = P; this.N = N; let rn = 1e9; for (let i = 0; i < N; i += 3) if (P[i * 4 + 2] >= 0) rn = Math.min(rn, Math.hypot(P[i * 4] - hx, P[i * 4 + 1] - hy)); this.hold = (this.h.gal ? 8 : 15) * PULL * rn / Math.pow(300 / rn, 2.1); if (rn > 1e8 || this.L?.shards?.length || this.B) this.hold = 0;
    // 內容變了：舊的字變細淡掉，新的從細到粗浮出來。沒變的字每次都寫得一樣，所以看不出來換過
    const set = strands.load(P, Q, N, null, Strands.ends(P, Q, N, hx, hy, kin)); this.drop(this.old); this.old = null; if (this.soft && this.set) { this.old = this.set; this.xf = 0; } else { this.drop(this.set); this.xf = 1; } this.set = set; this.soft = 0; this.clock = clock; this.done = seed; this.fresh = 1; this.near = null;
  }
  drop(s) { if (s) for (const t of [s.p, s.q, s.k]) t && gl.deleteTexture(t); }
  now(seed) { if (this.done === seed) return; for (const _ of this.pen?.seed === seed ? this.pen.g : this.write(seed)); this.pen = null; }
  later(seed, ms = 0) { const t0 = performance.now(); if (this.done === seed) return true; if (this.pen?.seed !== seed) this.pen = { seed, g: this.write(seed) }; do { if (this.pen.g.next().done) { this.pen = null; break; } } while (performance.now() - t0 < ms); return this.done === seed; }
  // 把字畫成一張圖。pull 是被吸走多少。時鐘（永遠是第一個寫的）平常只被扯六成、整片一起動；一開始換頁就照原本的扯
  // 洞不在原位（被手指拖走、還在回來的路上）就每格照洞的位置重畫；停好了照原位畫最後一次，之後不再重畫
  draw(h, pull, spread = 1, out = 0, smear = null, trip = null, eat = null) { const { x, y, M } = this.h, on = pull > this.hold * 1.001 || out || !!smear || Math.hypot(h[0] - x, h[1] - y) > .03; if (!on) h = [x, y, M]; if (!this.fresh && !on && !this.was && this.xf >= 1) return; const sets = [this.set]; this.set.grow = 1; if (this.xf < 1) { this.set.grow = ss(0, .55, this.xf); this.old.grow = 1 - ss(.45, 1, this.xf); if (this.set.grow > .02) sets.push(this.old); else sets[0] = this.old; } else if (this.old) { this.drop(this.old); this.old = null; } this.fresh = 0; this.was = on; const t = this.hold ? ss(0, .9, pull / this.hold - 1) : 1; strands.draw(this.tx, sets, { up: this.up, hole: [h[0], h[1], h[2] * GAP, SPIN], suck: [pull, spread, pull ? 2.1 : 0, trip || mind.hop ? mind.stray || 0 : 0], out, smear, halo: 3.2, trip, eat, keep: [this.clock || 0, mix(.10, spread, t), mix(.6 + .12 * (this.h.near || 0), 1, t)] }); if (!trip || mind.T <= .08) settle(gl, this.tx); }      // 換頁開始以後，紙那邊不再用字的縮圖
}
const FAR = { x: 330, y: -400, M: 3, inc: 1.14, tilt: .46, out: 14, gal: 0, near: 0, quiet: 1 }, hash = t => { let h = 7; for (const c of t) h = (h * 31 + c.codePointAt(0)) % 99991; return h; };
const spots = {}, pages = [new Page(0), new Page(1)]; let turns = 0;                          // turns：換過幾次頁
const seedOf = n => 11 + n * 13;

/* ---------- 畫布和各種圖 ---------- */
const over = { at: [0, 0], rows: 1, fy: 0, y0: 1e5, B: null, cr: null, map: null, boxes: new Float32Array(12), poses: new Float32Array(12), print: new Print(kit), dim: 0, tx: null, set: null };
let view = { w: 390, h: 844 }, none, flat1, ik, next, back, now2, box = {}, quality = 1, ready = false;
function resize() {
  const { w, h } = view; if (!w || !h) return false; const { s0, R, cw, pw, ph } = fit(w, h, quality);
  if (box.pw === pw && box.ph === ph && box.w === w && box.h === h) return false; if (ready && busy()) return false;      // 換頁中絕對不重建，落定了再說
  const moved = box.w !== w || box.h !== h; box = { w, h, pw, ph, cw, s: s0 }; canvas.style.left = (w - cw) / 2 + 'px'; canvas.style.width = cw + 'px'; canvas.style.height = h + 'px'; kit.size(pw, ph, R);
  mind.shot = -1; mind.drawn = -1; mind.inked = -1; mind.bit = null; for (const t of [ik, next, back, now2, ...pages.map(p => p.tx)]) t?.gone(); ik = fbo(gl, 'rgba8', pw, ph); if (crease.va) crease.size(pw / R[0] * 580 * .9); next = fbo(gl, 'rgba8', pw, ph, { mip: true }); back = fbo(gl, 'rgba8', pw, ph, { mip: true }); now2 = null; for (const p of pages) { p.tx = fbo(gl, 'rgba8', pw, ph, { mip: true }); p.fresh = 1; if (moved) { p.done = null; p.pen = null; } }
  over.tx?.gone(); over.tx = null; over.inked = 0; fold.stale(); for (const p of pages) p.ckey = null; over.ckey = null;
  mind.cut = null; return true;      // 外面要重新讀一次網頁
}

/* ---------- 場上的東西，和碰了會怎樣 ---------- */
const GM = 3.1e7;
class Mind {
  constructor() { this.t = 0; this.spin = 0; this.sv = 1; this.flip = -1; this.force = null; this.flow = new Flow(); this.cl = new Cloth(); this.hx = new Spr(0, 26, 7); this.hy = new Spr(0, 26, 7); this.m = new Spr(1, 60, 6); this.bt = new Spr(0, 420, 22); this.pull = new Spr(0, 46, 6.5); this.glow = 0; this.calm = 9; this.push = []; this.leaks = []; this.nextLeak = 0; this.R = rnd(9); this.still = 0; this.pace = 1; this.wave = 0; this.cut = null; this.hop = null; this.stars = []; this.ahead = []; }
  get k() { return turns % 2; }
  get page() { return pages[this.k]; }
  get T() { return clamp(this.force ?? (this.flip < 0 ? 0 : this.flip), 0, 1); }
  // 換頁過了幾秒
  get sec() { return this.T * DUR; }
  // 換頁的路線：從這一頁的洞走到下一頁的洞
  get trip() { const key = turns + ' ' + kit.R + ' ' + (this.from || ''); if (this.tr?.key !== key) { this.tr = new Trip(this.page.h, pages[1 - this.k].h, kit.R, GAP, this.from); this.tr.key = key; } return this.tr.to(this.sec); }
  // 洞還在回來的路上就換頁：剩下的那一段交給路線，字、墨、紙才會跟洞對得上
  leave() { const { hx, hy } = this; this.stray = Math.hypot(hx.x, hy.x) > 20 || this.pull.x > 3000 ? 1 : 0; this.from = Math.hypot(hx.x, hy.x) > .03 ? [hx.x, hx.v, hy.x, hy.v] : null; hx.x = hx.v = hx.to = hy.x = hy.v = hy.to = 0; }
  // 塌縮到哪裡了：0 還沒，1 縮成一點
  get fall1() { return this.T > 0 && this.T < TS ? clamp((this.sec - FULL + .01) / (FALL - .01), 0, 1) : 0; }
  // 洞現在在哪裡、多大。換頁時一路走到下一頁的位置，大小不變；吸飽了才一口氣縮成一點
  get hole() { const h = this.page.h, on = this.T > 0 && this.T < TS, [x, y] = on ? this.trip.now : [h.x, h.y], e = this.fall1, z = on ? 1.3 * ss(FULL - .24, FULL - .02, this.sec) + (this.sec < SLIP ? .9 * ss(SLIP - .16, SLIP, this.sec) : 0) : 0, w = this.sec * 97;      // z：吸太滿了，抖
    return [x + this.hx.x + z * Math.sin(w * 2.1), y + this.hy.x + z * Math.sin(w * 2.9 + 1), Math.max(.02, h.M * this.m.x * (1 - e * e * (2.2 - 1.2 * e)))]; }
  // 紙被抽了多遠、金線粗幾倍（圈子縮小，金子沒有變少，所以越縮越粗）、墨環流進去幾個 M、金線還剩多少
  get sheet() { const M = this.hole[2], M0 = this.page.h.M, w = Math.max(.066 * M0, .75), s = this.sec; return [this.trip.sum, Math.min(w * Math.sqrt(M0 / M), 2.6) / Math.max(.066 * M, .75), this.page.h.out * 2.1 * Math.pow(clamp((s + .02) / (GONE - .04), 0, 1.1), 1.7), 1]; }
  // 後面的黑釉：洞走到哪就凹到哪，塌縮時被扯到最深、繃出一條條褶
  get sag() { const s = this.sec, e = clamp((s - FULL + .16) / (FALL + .16), 0, 1); return [.30 * ss(SLIP - .1, SLIP + .3, s) * (1 - e) + SAG[0] * e * e, .80 * ss(SLIP, GONE, s) * (1 - e) + SAG[1] * e * e]; }
  // 褶子的稜線多圓：黑的那一段是圓的，塌縮時越繃越利，炸開那一刻剛好是利的
  get round() { const e = clamp((this.sec - FULL + .10) / (FALL + .10), 0, 1); return 1 - e * e * (3 - 2 * e); }
  // 那些褶子跟著往裡流的東西一起轉，塌縮到底剛好轉回原位，炸開的那一刻才接得起來。一圈有 31 條
  get turn() { return -31 * .34 * (FRONT - this.sec); }
  // 墨環外圈慢半拍：洞 0.11 秒前在哪。洞衝得快的時候要有上限，拖太遠畫面會折起來，多出第二個洞
  get lag() { if (!(this.T > 0 && this.T < TS)) return [0, 0]; const [x, y] = this.trip.now, [a, b] = this.trip.where(this.sec - .11), h = this.page.h, k = Math.min(1, .24 * h.out * h.M / (Math.hypot(x - a, y - b) + .01)); return [(x - a) * k, (y - b) * k]; }
  place() {
    this.toys();
    this.hand = null; this.cl.flat(3 + turns * 5); this.cl.x = undefined; this.wiped = 0; this.flow.clear(); this.leaks = []; this.push = []; this.hx.x = this.hy.x = this.hx.v = this.hy.v = this.hx.to = this.hy.to = 0; this.m.x = 1; this.pull.x = this.pull.v = this.pull.to = 0; this.eat = []; this.from = null; this.stray = 0; this.rest = 0; this.loose = 0; this.star();
  }
  toys() { const p = this.page; this.drops = p.drops.slice(0, 6).map(([x, y, r]) => ({ hx: x, hy: y, x, y, r, R: r, vx: 0, vy: 0, on: 0, dead: 0, st: 0 })); const [x, y] = p.tiny || [-900, -900]; this.tiny = { hx: x, hy: y, x, y, vx: 0, vy: 0, on: 0, no: !p.tiny, e: new Spr(p.tiny ? 13 : 0, 120, 13) }; this.tiny.e.to = p.tiny ? 13 : 0; }
  // 頁面捲動：紙上所有的東西一起搬
  shift(d) { if (!d) return; for (const q of [...this.drops, this.tiny]) { q.y -= d; q.hy -= d; if (q.ty != null) q.ty -= d; } for (const t of this.flow.list) for (let i = 0; i < t.y.length; i++) t.y[i] -= d; for (const l of this.leaks) l.p[1] -= d; for (const m of this.push) m.y -= d; for (const s of this.stars) s.py -= d; if (this.cl.y !== undefined) { this.cl.y -= d; if (this.cl.ly !== undefined) this.cl.ly -= d; } }
  // 洞的位置或大小變了（例如時間變緊）：從舊的地方彈過去
  glide(o) { const h = this.page.h, a = o.x - h.x, b = o.y - h.y; if (Math.abs(a) + Math.abs(b) > .5) { this.hx.x += a; this.hy.x += b; } this.m.x = clamp(this.m.x * o.M / h.M, .5, 2); }
  // 剛到新的一頁：墨環裡先放一些墨，已經有一大團在路上
  start(t = 1.2) { this.grow = []; this.fall = []; this.big = []; this.lump(1.62, t); this.gap = 2.6; this.next = 0; for (let i = 0; i < 9; i++) this.feed(.4 + .6 * i / 8, t); }
  star() { const p = this.page, r = rnd(91 + this.k * 17), G = () => (r() + r() + r() - 1.5) / 1.5, o = this.stars = [], n = p.h.quiet ? 0 : p.h.gal ? 210 : 26; for (let i = 0; i < n; i++) { const b = r(); if (p.h.gal) { const q = 8 + 44 * r() ** .8, arm = i % 4 ? -4.0212 * Math.log(q) + (i & 1) * Math.PI + G() * .62 : r() * 6.28; o.push({ q, a: arm, s: .45 + 1.5 * b ** 3 + (b > .96 ? 1.5 : 0), x: 0, y: 0, u: 0, v: 0 }); } else o.push({ q: 13 + 13 * r(), a: r() * 6.28, s: .5 + 1.4 * b ** 3, x: 0, y: 0, u: 0, v: 0 }); } }
  clump(a, r, w, h, n, t = .8) { this.grow.push([lane(a, r, law(this.page.h.gal)), r, w, h, n, t, t]); }
  feed(at = 1, t = .45) { const D = this.page.h.out, q = this.R, h = q() < .62, z = this.page.h.gal ? .5 : 1; this.clump(q() * 6.28, D * at * (.85 + .55 * q()), (.16 + .30 * q()) * z, (.10 + .16 * q()) * z, h ? (1.1 + .5 * q()) * (.4 + .6 * z) : -1.2, t); }
  lump(l, t = .5) { this.clump(this.R() * 6.28, 2.2 * Math.exp(l), this.page.h.gal ? .28 : .50, this.page.h.gal ? .10 : .17, 2, t); this.big.push(l); }
  ring(dt) {
    const w = law(this.page.h.gal); this.fall = []; this.grow = this.grow.filter(g => { g[1] *= Math.exp(-fall(g[1], w) * clamp(this.sv, -2, 3) * dt); this.fall.push([g[0], g[1], g[2], g[3], g[6] ? g[4] * 1.5 * Math.min(dt, g[5]) / g[6] : g[4]]); return (g[5] -= dt) > 0; });
    const go = Math.min(2, .5 + .5 * Math.abs(this.sv)); this.big = this.big.map(l => l - fall(2.2 * Math.exp(l), w) * go * dt).filter(l => l > .66 || (this.T === 0 && this.gulp(.45 + .35 * this.R()), false));
    if ((this.gap -= dt * go) < 0) { this.gap = (2.3 + 1.5 * this.R()) / PULL; this.lump(Math.log(this.page.h.out * .95 / 2.2)); } if ((this.next -= dt * Math.max(1, Math.abs(this.sv))) < 0) { this.next = (.09 + .15 * this.R()) / PULL; this.feed(); }
  }
  // 吞下一大口：整張紙和字被拽一下，金線亮一下
  gulp(k) { this.calm = 0; this.m.v += .35 * k; this.sv += 1.3 * k; this.cl.tug = Math.min(.75, this.cl.tug + .75 * k); this.cl.k.v += 3.2 * k; this.pull.v += 3800 * k; this.glow = Math.min(1, this.glow + k); }

  /* ----- 手指 ----- */
  down(x, y) { this.F = { x, y, x0: x, y0: y, mv: 0, t: 0 }; if (this.T > 0) { this.hand = null; return; } this.hand = this.pick(x, y); this.hand.on?.(x, y); }
  move(x, y) { const F = this.F; if (!F) return; F.mv = Math.max(F.mv, Math.hypot(x - F.x0, y - F.y0)); const dx = x - F.x, dy = y - F.y; this.stir(x, y, dx, dy); if (this.hand && !this.T) this.hand.go?.(x, y, dx, dy); F.x = x; F.y = y; }
  up() { const h = this.hand; this.hand = null; h?.up?.(this.F?.mv || 0); this.F = null; }
  pick(x, y) {
    const p = this.page, [X, Y, M] = this.hole, near = (q, r) => Math.hypot(q.x - x, q.y - y) < r, r = Math.hypot(x - X, y - Y);
    const rg = p.rings.find(g => !g.off && Math.hypot(x - g.x, y - g.y + p.up) < Math.max(30, g.r + 2)); if (rg) p.btn = [rg.x, rg.y - p.up];
    if (rg) return { k: 'btn', on: () => { this.bt.to = 1; }, up: () => { this.bt.to = 0; } };
    if (!this.tiny.no && near(this.tiny, 26)) { const q = this.tiny; return { k: 'tiny', on: () => { q.on = 1; q.e.to = 38; q.tx = x; q.ty = y - 24; }, go: (a, b) => { q.tx = a; q.ty = b - 24; }, up: () => { q.on = 0; q.e.to = 13; } }; }
    const d = this.drops.filter(q => !q.dead).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    if (d && near(d, 24)) return { k: 'drop', on: () => { d.on = 1; d.st = 1; d.tx = x; d.ty = y; }, go: (a, b) => { d.tx = a; d.ty = b; }, up: mv => { d.on = 0; const s = Math.hypot(d.vx, d.vy), k = s > 330 ? 330 / s : 1; d.st = mv > 8 || s > 30 ? 2 : 0; d.vx *= k; d.vy *= k; } };
    if (r < M * GAP * 1.06) { const a = this.hx.to, b = this.hy.to, x0 = x, y0 = y, h = p.h, [W, H] = kit.R; return { k: 'hole', on: () => { this.m.to = 1.04; this.cl.k.to = 1.2; this.pull.to = 1; }, go: (x, y) => { this.hx.to = clamp(a + x - x0, 70 - h.x, W - 70 - h.x); this.hy.to = clamp(b + y - y0, 60 - h.y, H - 200 - h.y); }, hold: () => { this.sv += (2.7 - this.sv) * .05; this.glow = Math.max(this.glow, .35 * ss(.5, 2.5, this.sv - 1)); this.pull.to = 26000 * ss(0, 1.2, this.F.t); }, up: () => { this.hx.to = this.hy.to = 0; this.m.to = 1; this.cl.k.to = IDLE; this.pull.to = 0; } }; }
    if (p.broken) { slabs.press(x, y); slabs.stir(x, y, 0, 0, 1); return { k: 'slab', go: (a, b, dx, dy) => { slabs.press(a, b); slabs.stir(a, b, dx, dy); }, up: () => slabs.let() }; }
    if (p.h.quiet) return { k: 'none' };
    // 其他地方：手指是沾了墨的筆
    return { k: 'ink', on: () => { this.dip(); this.flow.blot(x, y, 5, { k: .70, hold: .22, vary: .10 }); }, go: (a, b, dx, dy) => this.brush(a, b, dx, dy), hold: () => { this.still = (this.still || 0) + 1; if (this.still > 8 && this.still % 5 === 0) { this.dip(); this.flow.blot(this.F.x + (this.R() - .5) * 7, this.F.y + (this.R() - .5) * 7, 5 + Math.min(9, (this.still - 8) * .1), { hold: .5, k: .8 + .4 * this.R() }); } }, up: () => { for (const h of this.hairs) if (h.t) h.t.open = false; this.hairs = []; } };
  }
  // 重新沾墨：一枝筆 17 根毛，分成三五束，每一束被吸走的快慢不一樣，所以會像爪子一樣撕開
  dip() { for (const h of this.hairs || []) if (h.t) h.t.open = false; const r = this.R, n = 17, c = r() * 99; this.still = 0; this.wide = 7; this.run = 0; this.claw = c; this.when = this.t; this.lx = this.F.x; this.ly = this.F.y; this.hairs = Array.from({ length: n }, (_, i) => { const v = (i + .5) / n * 2 - 1; return { v: v + (r() - .5) * .08, ink: 1.06 + .45 * (nz(c, v * 2.6 + 9) - .5) + .30 * (r() - .5), dry: .0006 + .0022 * r() * r(), ph: r() * 99, k: .16 * nz(c + 7, v * 1.7 + 5) + .03 * r(), w: .70 + .45 * r(), t: null }; }); }
  brush(x, y) {
    this.still = 0; const a = x - this.lx, b = y - this.ly, s = Math.hypot(a, b); if (s < 2.2) return; const n = Math.min(24, Math.ceil(s / 3.2)), since = Math.min(this.t - this.when, .1), HH = this.hole; this.when = this.t; const ux = a / s, uy = b / s, x0 = this.lx, y0 = this.ly; if (this.nx === undefined || this.run === 0) { this.nx = -uy; this.ny = ux; }
    for (let i = 1; i <= n; i++) {
      const X = x0 + a * i / n, Y = y0 + b * i / n, st = s / n; this.run += st; this.wide += ((17 - Math.min(9, s * .28)) - this.wide) * .16; let p = this.nx + (-uy - this.nx) * .3, q = this.ny + (ux - this.ny) * .3; const l = Math.hypot(p, q) || 1; this.nx = p / l; this.ny = q / l;
      // 沿著這一筆，有的地方跑得快、有的慢：快的先被扯出去，就撕成一爪一爪的
      const cl = nz(this.claw + 21, this.run * .026) * .66 + nz(this.claw + 33, this.run * .074) * .34, far = 1.25 * ss(.33, .82, cl) ** 1.3 * ss(0, 20, this.run), K = .62 + .16 * nz(this.claw + 40, this.run * .012) * ss(0, 26, this.run) + .10 * far;
      for (const h of this.hairs) { const L = h.ink - this.run * h.dry - Math.min(.3, s * .006) * (nz(h.ph, this.run * .02)) + (nz(h.ph + 3, this.run * .035) - .5) * .35; if (L < .10) { if (h.t) { h.t.open = false; h.t = null; } continue; } if (!h.t) { h.t = this.flow.thread({ hold: .22 }); h.t.ks = []; } const o = h.v * this.wide * .5; this.flow.add(h.t, X + this.nx * o, Y + this.ny * o, this.wide / 17 * h.w * 1.05, Math.min(L, 1.05), since * (1 - i / n)); h.t.ks.push(K + h.k); this.flow.ahead(h.t, h.t.x.length - 1, since * (1 - i / n), HH, 1); }
      if (far > .05 && (this.gapC = (this.gapC || 0) - st) < 0) { this.gapC = .5 + 5 * this.R() ** 2; const side = Math.sign(this.nx * (HH[0] - X) + this.ny * (HH[1] - Y)) || 1, q = this.R() ** 1.5, o = side * (this.R() * .55 - .12) * this.wide, a0 = since * (1 - i / n), t = this.flow.streak(X + this.nx * o, Y + this.ny * o, (.75 + 1.9 * this.R() ** 2) * (1.3 - .5 * q), K, K + far * (.30 + .85 * q), a0, .22); for (let j = 0; j < t.x.length; j++) this.flow.ahead(t, j, a0, HH, 1); }
    }
    this.lx = x; this.ly = y; this.eat.push([.4 + eta(Math.hypot(x - this.hole[0], y - this.hole[1]), this.hole[2]), .012 + s * .0011]);
  }
  // 手指撥過的字：毛絲歪過去，過一下慢慢回來
  bend(x, y, dx, dy) { let m = this.push.find(m => Math.hypot(m.x - x, m.y - y) < 11 && m.t < .5); if (!m) { m = { x, y, u: 0, v: 0, t: 0 }; this.push.unshift(m); if (this.push.length > 6) this.push.pop(); } m.u += dx * .75; m.v += dy * .75; m.t = 0; const l = Math.hypot(m.u, m.v); if (l > 15) { m.u *= 15 / l; m.v *= 15 / l; } }
  smears() { if (!this.push.length) return null; const a = new Float32Array(24); this.push.forEach((m, i) => { const k = Math.exp(-Math.max(m.t - .12, 0) * 2.6) * Math.cos(Math.max(m.t - .12, 0) * 5) ; a.set([m.x, m.y, m.u * k, m.v * k], i * 4); }); return a; }
  // 手指經過的地方：星點被撥開、字被帶出墨絲、墨環被推著轉
  stir(x, y, dx, dy) { const [X, Y, M] = this.hole, a = x - X, b = y - Y, r = Math.hypot(a, b) + 1; if (r < M * 12 && this.hand?.k === 'ink') this.sv -= (a * dy - b * dx) / r * .012; for (const s of this.stars) { const c = s.px - x, d = s.py - y, l = Math.hypot(c, d) + .1; if (l < 42) { s.u += dx * 5 * (1 - l / 42) + c / l * 10; s.v += dy * 5 * (1 - l / 42) + d / l * 10; } } const s = Math.hypot(dx, dy); if (s > .5 && this.hand?.k === 'ink') this.bend(x, y, dx, dy); if (s > 1 && this.hand?.k === 'ink' && this.leaks.length < 9 && this.R() < .5) { const P = this.sample(x, y, 9, 1); for (const p of P) this.leaks.push({ p, left: .35 + .5 * this.R(), t: this.flow.thread({ k: .8 + .5 * this.R(), hold: .12, neck: 2, wob: 2 }), w: .6 + .7 * this.R(), vx: dx * 1.2, vy: dy * 1.2 }); } }
  // 字上面離 (x, y) 不超過 r 的幾個點
  sample(x, y, r, n) { const p = this.page, P = p.P; if (!P) return []; y += p.up; const o = [], m = p.N; for (let i = this.R() * 13 | 0; i < m; i += 13) { const k = i * 4; if (P[k + 2] < 0 || P[k + 3] < .4) continue; const a = P[k] - x, b = P[k + 1] - y; if (a * a + b * b < r * r) o.push([P[k], P[k + 1]]); } const q = []; while (q.length < n && o.length) { const z = o.splice(this.R() * o.length | 0, 1)[0]; q.push([z[0], z[1] - p.up]); } return q; }
  // 離洞近的字，墨一絲一絲被抽走：從筆畫上的一點不斷流出來，拉成一條長絲
  leak(dt, H) {
    if ((this.nextLeak -= dt * (1 + this.pull.x / 6000)) < 0) {
      const p = this.page; this.nextLeak = (.07 + .20 * this.R()) * (p.h.gal ? 2.2 : 1) / PULL; if (!p.near) { const P = p.P, o = []; for (let i = 0; i < p.N; i += 5) { const k = i * 4; if (P[k + 2] < 0 || P[k + 3] < .5) continue; const r = Math.hypot(P[k] - p.h.x, P[k + 1] - p.up - p.h.y); if (r < 360 && P[k + 1] > 0) o.push([P[k], P[k + 1], r]); } o.sort((a, b) => a[2] - b[2]); p.near = o; }
      const o = p.near; if (o.length && this.leaks.length < 16) { const q = o[Math.floor(o.length * Math.pow(this.R(), 2.6) * .55)]; const k = .75 + .5 * this.R(), w = .6 + 1.7 * this.R() ** 3, left = .5 + 1.3 * this.R(), m = 1 + (this.R() * 3 | 0); for (let i = 0; i < m; i++) this.leaks.push({ p: [q[0] + (i ? (this.R() - .5) * 5 : 0), q[1] - p.up + (i ? (this.R() - .5) * 5 : 0)], left: left * (i ? .4 + .5 * this.R() : 1), t: this.flow.thread({ k: k * (1 + (i ? .07 * (this.R() - .5) : 0)), hold: .05, wob: 2.4, neck: 2 + 3.5 * this.R() }), w: w * (i ? .35 + .4 * this.R() : 1), vx: 0, vy: 0 }); }
    }
    this.leaks = this.leaks.filter(q => { q.left -= dt; q.vx *= Math.exp(-dt * 5); q.vy *= Math.exp(-dt * 5); q.p = [q.p[0] + q.vx * dt, q.p[1] + q.vy * dt]; q.c = (q.c || 0) + dt; if (q.c > .022) { q.c = 0; this.flow.add(q.t, q.p[0], q.p[1], q.w * ss(0, .25, q.left) * (.25 + 1.5 * nz(q.t.ph, this.t * 4)), .75 + .4 * nz(q.t.ph + 5, this.t * 7)); } if (q.left <= 0) q.t.open = false; return q.left > 0; });
  }
  onDisc(H, r, a, [X, Y] = this.hole) { const x = r * Math.cos(a), y = r * Math.sin(a) * Math.cos(H.inc), c = Math.cos(H.tilt), s = Math.sin(H.tilt); return [X + H.M * (c * x - s * y), Y - H.M * (s * x + c * y)]; }
  angle(x, y) { const H = this.page.h, [X, Y] = this.hole, u = x - X, v = Y - y, c = Math.cos(H.tilt), s = Math.sin(H.tilt); return Math.atan2((c * v - s * u) / Math.cos(H.inc), c * u + s * v); }
  // real 是真的過了多久（手指、彈簧、換頁用），dt 是平常自己在動的走多少（沒人碰就慢慢停下來，見 pacing）
  step(real, dt = real) {
    const H = this.hole, [X, Y, M] = H; this.t += dt; if (this.F) this.F.t += real; { const f = this.T > 0, to = f && this.T < TS ? 1 + 4.5 * ss(-.1, .55, this.sec) : 1; this.sv = clamp(this.sv + (to - this.sv) * (1 - Math.exp(-dt * (f ? 6 : .55))), -5, 7); } this.spin += dt * this.sv; if (!this.page.B || busy()) this.wave += dt * this.sv; this.hx.step(real); this.hy.step(real); this.m.step(real); if (!this.hop) this.m.x = clamp(this.m.x, .5, 2); this.bt.step(real); this.pull.step(real); this.calm += dt; this.glow *= Math.exp(-dt * 1.4); if (this.T > 0 && this.T < TS) this.glow = Math.max(this.glow, .22 * ss(.2, .8, this.sec)); this.ring(dt);
    if (this.hand?.hold && this.F?.t > .12 && !this.T) this.hand.hold();
    if (this.T > 0) this.cl.k.to = 1.35; else if (this.hand?.k !== 'hole') this.cl.k.to = IDLE; if (this.sec < GONE - .08) this.cl.step(dt, X, Y, grabR(M));
    let k = 0; this.eat = this.eat.filter(e => (e[0] -= dt) > 0 || (k += e[1], false)); if (k) { this.clump(this.R() * 6.28, 5.6, .5, .07, Math.min(1.6, k * 9), .3); this.glow = Math.min(1, this.glow + k); this.acc = (this.acc || 0) + k; if (this.acc > .14 && this.calm > 1.1) { this.gulp(Math.min(.8, this.acc * 1.6)); this.acc = 0; } }
    const q = this.tiny; if (q.on) { q.vx = (q.tx - q.x) * 9; q.vy = (q.ty - q.y) * 9; } else { q.vx += ((q.hx + 5 * Math.sin(this.t * .43) - q.x) * 5 - q.vx * 2.6) * dt; q.vy += ((q.hy + 4 * Math.sin(this.t * .57 + 1) - q.y) * 5 - q.vy * 2.6) * dt; } q.x += q.vx * dt; q.y += q.vy * dt; q.e.step(dt);
    this.push = this.push.filter(m => (m.t += real) < 2.4); for (const d of this.drops) this.drop(d, dt, X, Y, M);
    const lw = law(this.page.h.gal), sf = Math.min(2, .5 + .5 * Math.abs(this.sv)) * dt * .8; for (const s of this.stars) { s.q0 ??= s.q; s.s0 ??= s.s; s.n ??= this.R() * 990 | 0; s.a += spin(s.q, lw) * dt * this.sv * .8; s.q *= Math.exp(-fall(s.q, lw) * sf); if (s.q < 5) { s.q = s.q0 * .6 + this.page.h.out * (.55 + .5 * this.R()); s.a = this.R() * 6.28; s.w = 0; } s.w = Math.min(1, (s.w ?? 1) + dt * 1.6); s.s = s.s0 * s.w; const [x, y] = this.onDisc(this.page.h, s.q, s.a, H); s.u += (-s.x * 5 - s.u * 2.2) * dt; s.v += (-s.y * 5 - s.v * 2.2) * dt; s.x += s.u * dt; s.y += s.v * dt; const X1 = x + s.x, Y1 = y + s.y, far = Math.abs(X1 - s.px) + Math.abs(Y1 - s.py); s.mx = s.w > .1 && far < 60 && dt > 0 ? (X1 - s.px) / dt : 0; s.my = s.mx || far < 60 && dt > 0 ? (Y1 - s.py) / dt : 0; s.px = X1; s.py = Y1; }
    this.rest = (this.rest || 0) + dt; this.loose = (this.loose || 0) + ((this.hand || this.T > 0 ? 1 : 0) - (this.loose || 0)) * (1 - Math.exp(-dt * (this.T > 0 ? 40 : 9))); this.lint = (this.lint || 0) + dt * (.72 + .28 * Math.min(4, Math.abs(this.sv)) + 1.6 * this.cl.tug + (this.T > 0 ? 9 * RUSH * ss(-.05, .3, this.sec) : 0)); if (this.T === 0 && !this.hop && this.page.P && !this.page.h.quiet) this.leak(dt, H); else { for (const l of this.leaks) l.t.open = false; this.leaks = []; }
    this.flow.step(dt, H, clamp(.72 + .28 * Math.abs(this.sv), 1, 1.8) * (1 + 3 * this.T), this.t);
  }
  // 墨滴：丟出去就照重力飛，一路留下墨痕，掉進黑洞就沒了，過一陣子紙裡再滲出一滴
  drop(d, dt, X, Y, M) {
    if (d.dead > 0) { d.dead -= dt; if (d.dead <= 0) { Object.assign(d, { x: d.hx, y: d.hy, vx: 0, vy: 0, st: 0, r: 0, dead: 0 }); } return; }
    d.r += (d.R - d.r) * (1 - Math.exp(-dt * 2.2)); const n = Math.max(1, Math.ceil(dt / .006)), h = dt / n, x0 = d.x, y0 = d.y, stop = () => { if (d.t) for (const t of d.t) t.open = false; d.t = null; };
    if (d.on) { d.vx = (d.tx - d.x) * 16; d.vy = (d.ty - d.y) * 16; d.x += d.vx * Math.min(dt, .05); d.y += d.vy * Math.min(dt, .05); }
    else if (d.st === 2) { for (let i = 0; i < n; i++) { const a = X - d.x, b = Y - d.y, r = Math.hypot(a, b), g = GM * (M / 14) ** .6 / Math.max(r, 46) ** 3, f = 1 - (.12 + 1.1 * ss(M * 15, M * 7, r)) * h; d.vx = (d.vx + a * g * h) * f; d.vy = (d.vy + b * g * h) * f; d.x += d.vx * h; d.y += d.vy * h; if (r < M * GAP * .96) { d.dead = 2.6; stop(); this.clump(this.angle(d.x, d.y), 5.4, .30 + d.R * .03, .09, 1.8, .1); this.gulp(.35 + d.R * .06); return; } } if (d.x < -300 || d.x > kit.R[0] + 300 || d.y < -350 || d.y > kit.R[1] + 300) { d.dead = 1.2; stop(); return; } }
    else { stop(); d.x += (d.hx - d.x) * (1 - Math.exp(-dt * 3)); d.y += (d.hy - d.y) * (1 - Math.exp(-dt * 3)); return; }
    const s = Math.hypot(d.x - x0, d.y - y0); d.go = (d.go || 0) + s; if (d.go > 2.5) { d.go = 0; if (!d.t) d.t = [-1, 0, 1].map(v => { const t = this.flow.thread({ k: .8 + .25 * (v + 1), hold: .3 }); t.o = v; return t; }); const u = -(d.y - y0) / s, v = (d.x - x0) / s, w = Math.max(1.4, d.r * .5 * clamp(1.5 - s / Math.max(dt, .001) / 700, .4, 1)); for (const t of d.t) this.flow.add(t, d.x + u * t.o * w * .62, d.y + v * t.o * w * .62, w * .36, .85 + .2 * nz(t.ph, this.t * 6)); }
  }
}
const mind = new Mind();

/* ---------- 一格 ---------- */
const starInk = { P: new Float32Array(4 * 5 * 260), Q: new Float32Array(4 * 5 * 260) };
function dots(list, scale = 1) {                    // 星點：濺出去的墨，很短的一根
  const { P, Q } = starInk; let o = 4; P.set([0, 0, -1, 0]); for (const s of list) { const mx = s.mx || 0, my = s.my || 0, v = Math.hypot(mx, my), w = s.s * .95 * scale / Math.sqrt(1 + v * .004), l = Math.min(v * .045, s.s * 9) + w, a = v > 1 ? Math.atan2(my, mx) : s.a * 7, c = Math.cos(a) * l, d = Math.sin(a) * l, e = 1 - .55 * w / l, g = Math.min(1, (l - w) / (w * 3)); for (const [u, h] of [[-1, .25], [-e * (1 - g) - .35 * g, mix(.92, .42, g)], [e * (1 - .5 * g), 1], [1, .3]]) { P.set([s.px + c * u, s.py + d * u, w * h, u < 0 ? 1 - .55 * g : 1], o); Q.set([s.n || 1, .3, 0, .9], o); o += 4; } P.set([0, 0, -1, 0], o); o += 4; } P.set([0, 0, -1, 0], o); return [P, Q, o / 4 + 1];
}
let flowSet, dotSet, frame = 0;
const HAUL = 900, INK = .42;
function paint(page, live, T, to) { const s = scene(page, live, T); if (page.broken) slabs.draw(page.slab, chips(page, s), to); else world.draw(s, to); }
// 完整的紙和碎紙換手的時候要一樣平、一樣緊：旋轉的皺褶先鬆開（或等一下才出現），直褶從緊慢慢變鬆（或反過來）
const flatish = p => p.broken || p.h.quiet;       // 碎的和摺紙的：都是安安靜靜的紙，直褶很鬆
function soften(page) { const q = mind.hop; if (!q || page.broken) return 1; if (!q.mid) return flatish(pages[1 - mind.k]) || flatish(page) ? 1 - ss(.45, .96, q.a) : 1; return q.from ? ss(.05, .8, q.show) : 1; }
function tight() { const q = mind.hop, o = pages[1 - mind.k]; if (flatish(o)) return .34; const w = 1 + .5 * o.h.near; return q.mid ? mix(w, .34, ss(.1, .7, (q.t - HALF) / (1 - HALF))) : mix(.34, w, ss(.3, .95, q.a)); }
// 碎紙頁要的數值。換頁中洞在紙的上面滑，分頁列也從一整條變成三塊
function chips(page, s) { const m = mind, q = m.hop, x = m.mend?.t ?? m.split?.t ?? 0, g = m.mend ? sat(x * 1.6 - .6) : m.split ? sat(1 - x * 2.2) : q ? sat(q.mid ? 1 - (q.t - HALF) / (1 - HALF) * 2.2 : q.a * 1.6 - .6) : 0; return { ...s, spin: s.spin + 20, words: s.text, wup: page.up, up: page.up, shift: page.shift || 0, away: s.away[0], dim: s.away[1], rafts: [null, rafts[1], rafts[2]], eat: m.mend ? ss(0, .35, x) : m.split ? 1 - ss(.45, .95, x) : !q ? ss(0, .2, slabs.haul || 0) : q.mid ? 1 - ss(.45, .95, (q.t - HALF) / (1 - HALF)) : ss(0, .35, q.a), leaf: g, tabTop: over.boxes[1] || 1e5, now: calm.matches || !ready }; }
function crack(dt) { const m = mind, p = m.page; if (!p.broken) { slabs.gate = null; return; } const set = p.slab, H = m.hole; slabs.enter(set); slabs.up = p.up; slabs.pull = sat(m.pull.x / 26000); slabs.haul = m.hop ? 0 : ss(3, 80, Math.hypot(m.hx.x, m.hy.x)); slabs.step(dt, [H[0], H[1] + p.up, H[2]], calm.matches, dt * m.pace); }
// 擺在紙上的碎紙：0 這一頁上的、1 面板上的、2 提示（見 slabs.js 的 Raft）
function lay(dt) {
  const m = mind, p = m.page, H = m.hole, q = m.hop, on = rafts.filter(r => r.on); if (!on.length) return; for (const r of on) r.step(dt, r.slot ? [kit.R[0] / 2, -900, 13] : [H[0], H[1] + p.up, H[2]], r.slot ? r.off : p.up, calm.matches, dt * m.pace);
  if (!on.some(r => r.near_)) return; const v = { ...lids(), rafts: none3, dent: null, hole: { ...p.h, x: H[0], y: H[1] + p.up, M: H[2] }, spin: m.spin + 20, print: p.print.tex, words: p.tx.t, geo: hole.geo, band: [p.print.top, p.print.high], wup: p.up, shift: p.shift || 0, tense: [.85, .55, 0, 0], away: q && !q.mid ? q.away : 0, reveal: q?.mid ? q.show : 1, tabTop: 1e5 }; let did = false;
  for (const r of on) did = r.draw(r.slot ? { ...v, print: over.print.tex, words: none, band: [r.slot === 1 ? -over.at[1] : 60 - over.slip, over.rows], hole: { ...p.h, x: kit.R[0] / 2, y: -900, M: 13 }, away: 0, reveal: 1, shift: 0 } : v, did || busy() || p.pen ? 0 : kit.h >> 2) || did;
}
const none_ = [], none3 = [null, null, null];
function settleRaft() { const p = mind.page, L = p.L; rafts[0].set(!p.broken && L?.raft || none_, { high: L?.high || 0, hole: [p.h.x, p.h.y + p.up, p.h.M], off: p.up, neat: p.B ? 1 : 0, mark: p.print.rev, calm: calm.matches }); }
// 上層的紙：分頁列、面板、提示。每一種畫法都要
const lids = () => ({ none, flat1, over, paper: paper.t, overInk: over.tx?.t || none, overPrint: over.print.tex, boxes: over.boxes, poses: over.poses, dent: fold.dent });
// 把字和墨畫好，回傳這一格的所有數值。lead：這張圖要等幾秒以後才拿出來用
function scene(page, live, T, lead = 0) {
  if (!live) T = late(T); const m = mind, s = m.sec, u = live ? s / UP : 0, H = live ? m.hole : [page.h.x, page.h.y, page.h.M], tr = live && T > 0 && T < TS ? m.trip : null, haul = live ? Math.max(m.pull.x, 0) * (page.h.gal ? .38 : 1) : 0, tug = page.hold + Math.max(0, haul - HAUL), suck = u => 14000 * ss(0, .6, u) + 2.2e5 * Math.max(0, u - .46) ** 2, pull = (page.B && !tr ? page.hold : tug) + (tr ? suck(u) : 0), q = m.tiny, k = live ? 1 : ss(.86, 1, T);
  // 換頁到字和墨都進洞以後，那兩張圖已經是空的，不用再畫
  const eatT = tr?.eat(t => (t > 0 ? tug : 0) + suck(t / UP)), eatI = tr?.eat(t => 1.05e6 * Math.pow(Math.max(t, 0) / UP, 2.7)), empty = live && s > INK + .16 && m.last > INK + .12 && m.last <= s; if (live && !empty) m.last = s; if (!empty) page.draw(page.broken && !(live && m.hop) ? [page.h.x, page.h.y, Math.max(page.h.M, 3)] : [H[0], H[1], Math.max(H[2], 3)], page.broken && !(live && m.hop) ? 0 : pull, .8, live && s > 0 ? .10 + u + 2.4 * Math.pow(Math.max(0, s - .22), 1.6) : live && m.hop && !m.hop.mid ? m.hop.out || .05 : 0, live ? m.smears() : null, tr, eatT);
  // 墨和星點。它們比字早進洞（INK 秒就空了）
  const dryI = live && s > INK;
  // 下一頁的墨和星點在換頁中不會動，畫一次就好
  const same = !live && m.inked === turns; if (!empty) m.inked = live ? -1 : turns;
  if (!empty && !same && !dryI) { const list = live ? m.stars : m.ahead; if (live) { flowSet = strands.load(...m.flow.pack(), flowSet); } const [a, b, n] = dots(list, live ? 1 : 1); dotSet = strands.load(a, b, n, dotSet);
  strands.draw(ik, [dotSet, live ? flowSet : null], { hole: [H[0], H[1], H[2] * GAP, SPIN], suck: [tr ? 1 : 0, .6, 1.2, 0], rag: .62, halo: 2.4, trip: tr, eat: eatI }); }
  const inn = !page.whole ? 1 : live ? ss(0, .20, s) : 0;      // 剛從碎紙合起來、等一下要裂開的紙是平的，皺褶慢慢長出來
  const [X, Y, M] = H, rim = m.page.h.M * GAP, hq = live ? m.hop : null, hw = hq && !hq.mid ? ss(.05, .92, hq.a) ** 1.7 : 0, fl = (x, y) => { if (tr) return tr.go(x, y, eatI, SPIN, rim * .9) || [X, Y]; if (!hw) return [x, y]; const u = x - X, v = y - Y, t = -.9 * hw * hw, l = 1 - hw; return [X + (u * Math.cos(t) - v * Math.sin(t)) * l, Y + (u * Math.sin(t) + v * Math.cos(t)) * l]; }, nr = (x, y) => { if (!tr) return !hq ? 1 : hq.mid ? ss(.2, .9, hq.show) : ss(rim * .8, rim * 1.6, Math.hypot(x - X, y - Y) * (1 - hw)); const p = tr.go(x, y, eatI, SPIN, rim * .9); return p ? ss(rim * .95, rim * 1.35, Math.hypot(p[0] - X, p[1] - Y)) : 0; };
  const drops = new Float32Array(24); (live ? m.drops : page.drops.map(([x, y, r]) => ({ x, y, r: r * k }))).forEach((d, i) => { if (!(d.dead > 0)) drops.set([...fl(d.x, d.y), d.r * nr(d.x, d.y), .34 * PULL * k], i * 4); });
  return {
    ...lids(), rafts: [live ? rafts[0] : null, rafts[1], rafts[2]], dent: live ? fold.dent : null, folds: page.creases, fo: !live || !m.hop ? 1 : m.hop.mid ? ss(.05, .80, m.hop.show) : 1 - ss(.30, .92, m.hop.a), phase: m.wave + 20, print: page.print.tex, band: [page.print.top, page.print.high, page.up, page.shift || 0], away: [live && m.hop && !m.hop.mid ? m.hop.away : 0, over.dim],
    clock: [page.say[0]?.kind === 'num' ? page.say[0].y - page.up + page.say[0].size + 6 : 1e5, live ? .62 * (1 - (m.loose || 0)) : .62], hole: { ...page.h, x: X, y: Y, M }, geo: hole.geo, bri: hole.bri, disk: live ? hole.K.read.t : none, text: empty ? none : page.tx.t, ink: empty || dryI ? none : ik.t, crease: live ? crease.t : none, spin: m.spin + lead * m.sv, spark: tr ? m.fall1 : 0, pull: tr ? m.sheet : live && m.hop ? [0, 1, m.hop.in, 1] : null, trip: tr, lag: tr ? m.lag : null, tense: [.85 * PULL * k * ((page.broken || page.h.quiet) && live && m.hop ? tight() : page.h.quiet ? .34 : 1 + .5 * page.h.near) * (1 + (live && !page.B ? .55 * m.cl.tug : 0)), .55 * PULL * k, live && !page.B ? Math.min(haul, HAUL) * (tr ? 1 - ss(0, .12, s) : 1) : 0, calm.matches ? 0 : (tr ? 1 + 2 * ss(0, .2, s) : 1) * .75 * PULL * k * (page.h.quiet ? 0 : 1)], sag: tr ? [X, Y, ...m.sag] : null, turn: tr ? m.turn : 0, round: tr ? m.round : 0, dusk: tr ? ss(SLIP - .04, SLIP + .2, s) * (1 - m.fall1) : 0, fold: inn * (tr ? 1 - ss(.16, SLIP, s) : live ? soften(page) : 1), glow: live ? m.glow + (tr && s > SLIP ? .7 * Math.exp(-(s - SLIP) * 7) : 0) + .45 * ss(FULL - .4, FULL - .02, s) + .9 * m.fall1 : ss(.88, .99, T), reveal: live ? m.hop?.mid ? m.hop.show : 1 : ss(.78, 1, T), ring: page.whole ? live ? ss(0, .30, s) : 0 : live && m.hop ? m.hop.ring : 1,
    cloth: live ? [m.cl.x ?? X, m.cl.y ?? Y, m.cl.R || 1, mix(.55, 1, ss(.74, 1.1, m.cl.k.x)) * soften(page) * inn] : [X, Y, 1, 0], tiny: live ? q.no ? [-900, -900, 0, 0] : [...fl(q.x, q.y), q.e.x * nr(q.x, q.y), 7 * nr(q.x, q.y)] : (page.tiny ? [...page.tiny, 13 * k, 7 * k] : [-900, -900, 0, 0]), btn: [...page.btn, live ? m.bt.x : 0], go: live ? ss(0, .08, T) : 0, deep: 1, drops
  };
}
// 碎片背面的下一頁會動，但不用每格都換新的：一張分成幾格畫，一格畫一條，畫完才換上去，每一格花的時間才會一樣多
// early：第一張在前半的最後就先畫。那時候字和墨都進洞了，畫面最空，裂開的那一格才不會什麼都擠在一起
function behind(other, T, q, dt, early) {
  const m = mind, n = early ? 6 : q < .8 ? 4 : 2; if (early) { if (m.drawn === turns) return; } else if (m.drawn !== turns && dt > 0 && m.bit) { while (m.drawn !== turns) strip(other, T, dt, n); return; } else if (m.drawn !== turns || dt === 0) { m.drawn = turns; m.bit = null; paint(other, false, T, next); settle(gl, next); return; } if (!early && !m.bit && q <= .43) return;
  strip(other, T, dt, n);
}
function strip(other, T, dt, n) {
  const m = mind, b = m.bit ||= { i: 0, n, t: kit.time, s: scene(other, false, Math.min(1, T + (n - 1) * dt / DUR), (n - 1) * dt) }, t = kit.time, y0 = Math.round(kit.h * b.i / b.n), y1 = Math.round(kit.h * ++b.i / b.n);
  gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, kit.w, y1 - y0); kit.time = b.t; world.draw(b.s, back); kit.time = t; gl.disable(gl.SCISSOR_TEST); if (b.i === b.n) { settle(gl, back); [next, back] = [back, next]; m.bit = null; m.drawn = turns; }
}
// 摺紙頁停好以後：整頁是存好的，只有洞那一小塊每格重算。字在換、頁在換的時候照原本的畫
const PIT = 152, bare = { boxes: new Float32Array(12), rafts: none3, dent: null, away: [0, 0] };
let foldKey = '';
const settled = p => p.B && !busy() && p.xf >= 1 && !p.pen && !calm.matches && Math.abs(mind.hx.x) + Math.abs(mind.hy.x) < .05 && Math.abs(mind.m.x - 1) < .002 && mind.cl.on >= 1;
const pitSeen = p => p.h.y > -PIT && p.h.y < kit.R[1] + PIT && over.dim < .2;
function folded(p) {
  const m = mind, key = [turns, p.print.rev, p.done, p.fsig, p.shift || 0].join('|'); if (key !== foldKey) { foldKey = key; fold.stale(); }
  const still = up => { const u = p.up; if (u !== up) { p.up = up; p.place(); m.shift(up - u); p.fresh = 1; } p.print.need([up, Math.min(up + kit.R[1], p.L.high)]); const s = scene(p, true, 0); s.hole = { ...s.hole }; if (u !== up) { p.up = u; p.place(); m.shift(u - up); p.fresh = 1; } return { ...s, ...bare }; };
  m.ahead_ = fold.fill(p.up, still, Math.min(p.L.high, 9000), kit.h * .10); if (pitSeen(p)) fold.pit({ ...scene(p, true, 0), ...bare }, m.hole[0], m.hole[1], PIT); else fold.box = null;
  fold.show({ ...lids(), rafts, hole: { ...p.h, x: m.hole[0], y: m.hole[1], M: m.hole[2] }, geo: hole.geo, away: [0, over.dim] });
}
function draw(dt, amb = dt) {
  const m = mind, T = m.T, page = m.page, other = pages[1 - m.k]; frame++;
  if (T < TS || calm.matches) {
    const see = !settled(page) || pitSeen(page); if (page.broken && !m.hop || !see) ; else if (T > 0 && !calm.matches && m.sec > SLIP - .08 ? m.sec < SLIP && frame % 2 === 0 : m.cl.busy || amb > 0 && frame % 3 === 0 || !m.wiped) crease.draw(m.cl); if (!m.wiped) { m.wiped = 1; hole.wipe(); hole.step([], .016, m.t, 1, page.h.gal); } if (amb > 0 && see) hole.step(m.fall, amb, m.t, m.sv, page.h.gal);
  }
  if (T > 0) prepare(calm.matches || m.force != null || T > TS * .82, 2);
  if (calm.matches && T > 0) {                      // 使用者開了「減少動態效果」：簡單淡入
    if (!now2 || m.shot !== turns) { now2 ||= fbo(gl, 'rgba8', kit.w, kit.h); m.shot = turns; const a = m.flip, b = m.force; m.flip = -1; m.force = null; paint(page, true, 0, now2); m.flip = a; m.force = b; if (other.broken) { slabs.enter(other.slab); slabs.up = other.up; slabs.step(0, [other.h.x, other.h.y + other.up, other.h.M], true); } paint(other, false, 1, next); } blend.use(kit).tex('uA', now2).tex('uB', next).set('uK', ss(0, 1, T)).full(); return;
  }
  if (T === 0 && settled(page)) return folded(page); if (T < TS) { paint(page, true, T); const low = over.low ?? 1e9; if (low < kit.R[1]) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, Math.ceil((1 - low / kit.R[1]) * kit.h), kit.w, kit.h); } if (!calm.matches && !page.h.quiet && !m.hop) fibres.lint(m.lint, { ...page.h, x: m.hole[0], y: m.hole[1] }, page.h.M, Math.min(1, m.rest / 1.4) * (1 - over.dim) * (1 - ss(.08, SLIP, m.sec)), m.sec * 2); gl.disable(gl.SCISSOR_TEST); if (T > 0) { const [x, y, M] = m.hole; fibres.draw(m.sec, { ...page.h, x, y, M }, page.h.M, m.trip, world.map, m.fall1); } if (dt > 0 && m.sec > INK + .2 && m.last > INK + .12 && m.cut?.n === turns + 1 && !m.cut.g) behind(other, TS, .35, dt, true); return; } const q = late(T); if (q >= SHUT) return paint(other, false, T);
  behind(other, T, q, dt);
  shards.draw((T - TS) * DUR, dt, next, null, SAG);
}
// 裂痕要先算好，換頁才不會卡。下一頁的洞在哪裡，平常先照上次看到的猜，換頁時真的不一樣再重算
function plan(h) { const n = turns + 1; mind.cut = { n, x: h.x, y: h.y, g: shards.plan([h.x, h.y, h.M * GAP], 40 + n * 13) }; }
function prepare(all, ms = 2) { const t = performance.now(); while (!ahead(all) && performance.now() - t < ms); }
function ahead(all) {                             // 做一小步，全部好了就回傳 true
  const n = turns + 1, p = pages[n % 2], on = mind.flip >= 0 || mind.force != null; if (!on) { const g = spots[1 - mind.page.h.gal]; if (!g) return true; if (mind.cut?.n !== n) { plan(g); return false; } } else { if (all) p.now(seedOf(n)); else if (!p.later(seedOf(n))) return false; }
  if (mind.cut?.g) { let r; do r = mind.cut.g.next(); while (all && !r.done); if (r.done) mind.cut.g = null; }
  return !mind.cut?.g;
}
// 下一頁的星點：換頁中不會動，先排好
function sow() { const m = mind, keep = m.stars; turns++; m.star(); const h = m.page.h; m.ahead = m.stars.map(s => { const x = s.q * Math.cos(s.a), y = s.q * Math.sin(s.a) * Math.cos(h.inc), c = Math.cos(h.tilt), d = Math.sin(h.tilt); return { ...s, px: h.x + h.M * (c * x - d * y), py: h.y - h.M * (d * x + c * y) }; }); turns--; m.stars = keep; }
// 落定。畫到一半的那張要丟掉，不然下一次換頁會接著它畫，變成先畫錯一張再重畫
function landed() { rafts[0].drop(); turns++; mind.flip = -1; if (mind.page.whole) { mind.page.whole = false; mind.split = { t: 0 }; slabs.opened(0, true); } mind.bit = null; mind.place(); mind.start(1.2); mind.glow = 1; mind.cut = null; pages[mind.k].fresh = 1; }
// 換到下一頁。L 是讀好的下一頁，up 是它捲到哪。kind：turn 完整的、hop 短的。回傳 Promise，落定才算完
function go(L, up, kind) {
  if (busy()) finish(); const m = mind, p = pages[1 - m.k], full = kind === 'turn'; m.up(); m.still = 0; m.pace = Math.max(m.pace, .35); wakeUp(); fold.drop(); slabs.let(); for (const r of rafts) r.let(); rafts[0].leave(calm.matches); p.old && p.drop(p.old); p.old = null; p.xf = 1; p.soft = 0; p.pen = null; p.done = null; p.fill(L, up); if (full && !calm.matches) p.whole = !!L.shards?.length; m.inked = -1; sow(); m.len = calm.matches ? full ? .6 : .28 : DUR;
  return new Promise(ok => { m.ok = ok; if (full || calm.matches) { const start = () => { m.mend = null; m.flip = 0; if (!calm.matches) { if (m.page.broken) { m.page.whole = true; slabs.opened(null); } m.leave(); if (m.cut?.n !== turns + 1 || Math.hypot(m.cut.x - p.h.x, m.cut.y - p.h.y) > 2) plan(p.h); m.cl.tug = 1.2; m.glow = Math.max(m.glow, .5 * RUSH); } }; if (m.page.broken && !calm.matches) m.mend = { t: 0, start }; else start(); return; }
    const [x, y, M] = m.hole; m.stray = Math.hypot(m.hx.x, m.hy.x) > 20 ? 1 : 0; m.hop = { t: 0, x, y: Math.max(y, -90), M, a: 0, away: 0, show: 0, ring: 1, in: 0, mid: false, len: kind === 'quick' || m.t - (m.hopAt ?? -9) < 1.6 ? QUICK : HOP }; m.hopAt = m.t; m.hx.v = m.hy.v = m.hx.to = m.hy.to = 0; });
}
const busy = () => mind.flip >= 0 || !!(mind.hop || mind.mend || mind.split);
// 不等了，直接落定
function finish() { const m = mind; m.mend?.start(); if (m.split) { m.split = null; slabs.opened(null); } if (m.flip < 0 && !m.hop) { const f = m.ok; m.ok = null; f?.(); return; } pages[1 - m.k].now(seedOf(turns + 1)); if (m.flip >= 0) { landed(); m.split = null; slabs.opened(null); } else if (m.hop) { if (!m.hop.mid) landed(); slabs.opened(null); m.hx.x = m.hy.x = 0; m.m.x = 1; m.hop = null; } const f = m.ok; m.ok = null; f?.(); }
// 短的換頁：HOP 秒，前 HALF 成是吸、後面是滲。還沒完又按、或剛按完馬上再按（1.6 秒內），那一次就走 QUICK 秒，連按才不會拖
let HOP = 1.2; const QUICK = .66, HALF = .53;
function hopping(dt) {
  const m = mind, q = m.hop; q.t += dt / q.len; const p = q.t, a = Math.min(1, p / HALF), to = q.mid ? m.page.h : pages[1 - m.k].h, e = ss(.02, .94, p); if (!q.mid) { pages[1 - m.k].later(seedOf(turns + 1), 2); pages[1 - m.k].chop(2.6); q.a = a; q.away = .88 * a ** .95; q.out = .05 + .80 * a ** 1.3; q.in = m.page.h.out * 1.75 * ss(.04, .98, a) ** 1.5; if (p >= HALF) { const a = m.page; pages[1 - m.k].now(seedOf(turns + 1)); const b = pages[1 - m.k]; b.shift = (a.up + (a.shift || 0) - b.up) % 300; landed(); m.hop = q; q.mid = true; q.from = a.broken; } }
  if (q.mid) { q.show = Math.min(1, (p - HALF) / (.97 - HALF)) ** .8; q.ring = ss(HALF, .95, p); q.in = 0; } slabs.opened(q.mid ? (p - HALF) / (1 - HALF) : a, q.mid); if (p >= 1) { m.hop = null; slabs.opened(null); m.hx.x = m.hy.x = m.hx.v = m.hy.v = 0; m.m.x = 1; m.m.v = 0; const f = m.ok; m.ok = null; f?.(); return; }
  const h = m.page.h; m.hx.x = mix(q.x, to.x, e) - h.x; m.hy.x = mix(q.y, to.y, e) - h.y; m.m.x = mix(q.M, to.M, e) / h.M; m.hx.v = m.hy.v = m.m.v = 0;
}

let last = 0, slow = .016, seen = 0, before = 0, vain = 0, ups = 0, held = 0, odd = 0, run = false;
// 沒人碰就慢慢停下來：先照常動 REST_[0] 秒，再用 REST_[1] 秒慢到停，之後完全不畫。碰到、捲動、換頁就從停下來的地方慢慢動回來，所以不會跳
// 只是字換了（過了一分鐘）不算碰：把那幾格畫完，洞還是停著
const REST_ = { fold: [2.5, 1.5], now: [8, 4] };
const pacing = dt => { const m = mind, [a, b] = REST_[m.page.B ? 'fold' : 'now']; if (busy() || m.hand) m.still = 0; m.still += dt; const go = m.still < a ? 1 : 0; m.ease = clamp((m.ease ?? 1) + (go ? dt / .5 : -dt / b), 0, 1); m.pace = calm.matches ? 0 : m.ease * m.ease * (3 - 2 * m.ease); };
const springs = () => { const m = mind, q = s => Math.abs(s.x - s.to) * 20 + Math.abs(s.v) > .4; return q(m.hx) || q(m.hy) || Math.abs(m.m.x - m.m.to) + Math.abs(m.m.v) > .004 || Math.abs(m.bt.x - m.bt.to) + Math.abs(m.bt.v) > .01 || Math.abs(m.pull.v) + Math.abs(m.pull.x) * 6 > 60 || m.push.length > 0 || m.drops.some(d => d.st === 2 || d.on); };
// 0 每格都畫、1 畫一半的格數、2 完全不畫
function lazy() {
  const m = mind, p = m.page; if (busy() || over.moving || m.hand || m.dirty > 0 || p.fresh && !p.B || p.pen || p.xf < 1 || fold.busy || rafts.some(r => r.busy) || p.broken && (slabs.busy || slabs.jobs.length)) return 0;
  const on = !calm.matches && m.pace > 0; if (p.B) { if (!settled(p) && on) return 0; if (m.ahead_) return 0; if (!on || !pitSeen(p)) return 2; return 1; }
  if (on) return over.dim > .2 ? 1 : 0; return calm.matches || !springs() ? 2 : 0;
}
let nap = 0, bed = 0;                              // nap：連續幾格沒畫。沒事做就連檢查都停，有事（碰、捲、換字）再叫醒
function wakeUp() { nap = 0; if (bed) { clearTimeout(bed); bed = 0; last = performance.now() - 16; requestAnimationFrame(tick); } }
function tick(t) {
  if (!run) { bed = 0; return; } if (nap > 20) bed = setTimeout(() => { bed = 0; last = performance.now() - 16; requestAnimationFrame(tick); }, 1000); else requestAnimationFrame(tick); const raw = (t - last) / 1000; last = t; if (!ready) return; hooks.frame?.(Math.min(raw, .05)); const z = lazy(); if (z === 2) { nap++; held = 0; return; } if (nap > 20) wakeUp(); nap = 0; held += clamp(raw, 0, .05); if (z === 1 && (odd = 1 - odd)) return; step(Math.min(held, .05)); held = 0; if (mind.dirty > 0) mind.dirty--;
  // 跑不動就把畫面調粗一點。調粗了也沒變快，代表慢的不是我們（分頁被放慢、手機省電），就調回來；後來變順了也慢慢調回來
  // 只在靜止的時候量、靜止的時候改。換頁中重建整張畫面一定會頓
  if (document.hidden || raw > .3 || busy() || over.moving || mind.idle < 30) return; seen++; slow = slow * .96 + raw * .04; const set = q => { quality = q; seen = 0; slow = Math.min(slow, .024); };
  if (seen > 90 && slow > .027 && vain < 2 && quality > .5) { vain = before && slow > before * .93 ? vain + 1 : 0; before = slow; set(vain < 2 ? quality * .85 : 1); }
  else if (seen > 300 && slow < .0185) { vain = before = 0; if (quality < 1 && ups < 3) { ups++; set(Math.min(1, quality / .85)); } else seen = 0; }
}
function step(dt) {
  if (mind.force != null) dt = 0; pacing(dt); const amb = dt * mind.pace; api.count++; kit.time += amb; if (mind.flip >= 0 && mind.force == null) { mind.flip += dt / mind.len; if (mind.T < TS) pages[1 - mind.k].chop(1.5); if (mind.flip >= 1) { landed(); const f = mind.ok; mind.ok = null; f?.(); } }
  mind.step(dt, amb); fold.step(dt, calm.matches); if (mind.hop) hopping(dt); if (mind.mend) { const q = mind.mend; q.t += dt / .36; pages[1 - mind.k].later(seedOf(turns + 1), 2); slabs.opened(Math.min(q.t, 1), false); if (q.t >= 1) q.start(); } if (mind.split) { const q = mind.split; q.t += dt / .60; slabs.opened(Math.min(q.t, 1), true); if (q.t >= 1) { mind.split = null; slabs.opened(null); } } const p = mind.page; if (p.pen) p.later(seedOf(turns), api.rush ? 5 : 0); if (p.again && !p.pen) { p.again = 0; p.done = null; p.soft = 1; p.later(seedOf(turns)); } if (p.xf < 1) { p.xf = Math.min(1, p.xf + dt / (calm.matches ? .2 : api.rush ? .12 : .5)); p.fresh = 1; } if (!busy()) { mind.idle = (mind.idle || 0) + 1; if (mind.idle > 24) { world.spare(); if (!calm.matches) prepare(false); } } else mind.idle = 0; if (rafts[0].for !== p.L && !(mind.flip >= 0) && !mind.mend && !(mind.hop && !mind.hop.mid)) { rafts[0].for = p.L; settleRaft(); } crack(dt); lay(dt); draw(dt, amb);
}
// 上層的墨字：有變才重畫
function overInk(say, rings = []) {
  if (!say.length && !rings.length) { over.inked = 0; if (over.tx) { over.tx.gone(); over.tx = null; } return; } const ink = new Ink(); for (const s of say) for (const q of compose(s.text, { ...s, dir: 'h', seed: 5 + hash(s.text) }).strokes) { q.tone = s.white ? -1 : s.dim; ink.stroke(q); }
  const [P, Q, N] = ink.out(); over.set = strands.load(P, Q, N, over.set); over.tx ||= fbo(gl, 'rgba8', kit.w, kit.h, { mip: true }); strands.draw(over.tx, [over.set], { halo: 3.2 }); settle(gl, over.tx); over.inked = 1;
}

/* ---------- 開場 ---------- */
// 換頁才用到的程式和畫布，畫面還沒露出來之前先照一樣的設定各畫一次。手機第一次畫一個東西要現場準備，留到換頁才做就會頓
async function warm() {
  for (const s of [.1, .4, .6, .9, 1.2, FULL + .05, FRONT + .03, FRONT + .3, DUR - .02]) { mind.force = s / DUR; step(0); mind.force = null; await breath(); }
  // 碎紙頁的也先畫一次
  { const [W, H] = kit.R, p = mind.page; if (!p.broken) { let r; const g = slabs.plan({ shards: [{ x: 6, y: 160, w: 68, h: 60, tok: ['time'] }, { x: 92, y: 160, w: W - 98, h: 60, tok: ['stop', 'now'] }], hole: { x: W - 64, y: 76, M: 13 }, high: H }); r = { value: await take(g) }; const L = p.L; p.L = { ...L, shards: [1] }; p.slab_ = r.value; for (const x of [.5, null]) { slabs.opened(x, true); crack(.016); paint(p, true, 0); await breath(); } p.L = L; p.slab_ = null; } }
  mind.force = null; mind.drawn = -1; mind.inked = -1; mind.bit = null; mind.wiped = 0; mind.last = 0; frame = 0; mind.cut = null; mind.place(); mind.start(0); for (const p of pages) p.fresh = 1;
}
const hooks = {};
// 一次只做幾毫秒，做不完的等瀏覽器有空再做
const take = async g => { for (;;) { const t = performance.now(); do { const r = g.next(); if (r.done) return r.value; } while (performance.now() - t < 5); await breath(); } };
// 開場。準備的時候網頁照常可以按（還是簡單版），所以每一小段中間都停一下。again 重讀一次網頁（給 [這一頁, 捲到哪]）；stale 問網頁在這段時間有沒有變
async function open(again, stale) {
  const all = [paper, strands, hole, crease, world, fibres, shards, slabs, fold, blend]; const mark = n => performance.mark('wu ' + n); mark('open'); while (!all.every(a => a.ready)) await new Promise(r => setTimeout(r, 30)); mark('programs');
  none = fbo(gl, 'rgba8', 1, 1).t; flat1 = fbo(gl, 'rgba8', 1, 1); gl.clearColor(.5, .5, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); flat1 = flat1.t; for (const f of [() => paper.make(), () => hole.make(), () => crease.make(), () => { box = {}; resize(); }]) { await breath(); f(); }
  const lay = async p => { await breath(); const [L, up] = again(); await breath(); if (p.key !== L.key) { p.done = null; p.pen = null; } p.fill(L, up); await breath(); while (!p.later(seedOf(p.k), 5)) await breath(); while (!p.chop(5)) await breath(); mind.place(); mind.start(0); sow(); };
  mark('make'); await lay(pages[0]); mark('page'); if (!calm.matches) { mind.len = DUR; await lay(pages[1]); await breath(); await warm(); pages[1].done = null; mark('warm'); }
  for (let i = 0; i < 90; i++) { mind.step(1 / 30); if (!mind.wiped) { mind.wiped = 1; hole.wipe(); } hole.step(mind.fall, 1 / 30, mind.t, mind.sv, mind.page.h.gal); if (i % 2) await breath(); }
  mark('hole'); for (let i = 0; i < 6 && stale(); i++) { await lay(pages[0]); await breath(); }
  ready = true; mind.dirty = 30; step(1 / 60);
}
function play(on) { if (on === run) return; run = on; if (on) { if (bed) { clearTimeout(bed); bed = 0; } nap = 0; last = performance.now(); requestAnimationFrame(tick); } }
const api = {
  kit, mind, pages, over, slabs, rafts, spots, hooks, DUR, open, go, busy, finish, step, draw, resize, overInk, play, measure, fold, deck, count: 0, wake: wakeUp, rush: false,
  get ready() { return ready; }, get s() { return box.s; }, get box() { return box; }, get turns() { return turns; }, get page() { return mind.page; }, get quality() { return quality; }, set quality(q) { quality = q; }, get calm() { return calm.matches; },
  view(w, h) { view = { w, h }; return resize(); },
  dirty(n = 3) { mind.dirty = Math.max(mind.dirty || 0, n); wakeUp(); },
  // 使用者碰了：洞和墨動回來
  touch() { mind.still = 0; wakeUp(); },
  // 摺紙頁：按下去那一格往下陷。sheet：按的是面板
  press(x, y, sheet) { if (busy() || calm.matches && 0) return false; const p = mind.page, ok = sheet ? fold.press(over.B, x, y + (y > over.y0 ? over.fy : 0), 1) : fold.press(p.B, x, y + p.up); if (ok) wakeUp(); return ok; },
  let() { fold.let(); },
  // 上層的紙換了內容或捲了
  sheets() { const q = over.print; if (over.B) { const k = [over.bsig, over.rows, over.at[1], q.t?.h, kit.w].join('|'); if (k !== over.ckey) { over.ckey = k; over.cr ||= fold.map(); over.cr.draw(over.B, 0, over.rows, Math.round(kit.w * .8), Math.round((q.t?.h || 1) * .8), over.at[1]); } over.map = over.cr.t; } else over.map = null; },
  bands,
  // 剛換上去：碎紙頁先是平的一整張（跟網頁自己的位置一樣），停一下再裂開
  unfold() { if (calm.matches || !mind.page.broken || busy()) return; mind.split = { t: -.5 }; slabs.opened(0, true); },
  // 同一頁的內容變了
  update(L, up) { const p = mind.page, o = { ...p.h }, k = p.key, same = k === L.key, rev = p.print.rev, fs = p.fsig, raft = JSON.stringify(p.L?.raft || 0) + JSON.stringify(p.L?.shards || 0), d0 = JSON.stringify([p.L?.drops, p.L?.tiny]); if (p.up !== up) { mind.shift(up - p.up); p.fresh = 1; p.near = null; } o.y -= up - p.up; p.fill(L, up); if (d0 !== JSON.stringify([L.drops, L.tiny])) mind.toys(); if (!busy()) { mind.glide(o); if (o.gal !== p.h.gal || o.quiet !== p.h.quiet) mind.star(); } if (!same && api.rush && p.pen && !busy()) p.again = 1; else if (!same) { p.again = 0; p.soft = 1; p.done = null; p.pen = null; if (busy() || !p.set) { p.soft = 0; p.now(seedOf(turns)); } else p.later(seedOf(turns)); } if (!same || rev !== p.print.rev || fs !== p.fsig || raft !== JSON.stringify(L.raft || 0) + JSON.stringify(L.shards || 0) || d0 !== JSON.stringify([L.drops, L.tiny]) || Math.abs(o.x - p.h.x) + Math.abs(o.y - p.h.y) + Math.abs(o.M - p.h.M) + Math.abs(o.near - p.h.near) > .001) api.dirty(4); },
  // 手指按下去的樣子不跟著換頁：圈裡的淡墨拿掉，其他的回到沒按的樣子
  lift() { const p = mind.page, L = p.L; if (busy() || !L?.print.some(q => q.tap)) return; L.print = L.print.filter(q => !(q.tap && q.g === 'ring')).map(q => q.tap ? { ...q, tap: false, down: false } : q); p.print.set(L.print, L.high, [p.up, p.up + kit.R[1]]); },
  scroll(up) { const p = mind.page, d = up - p.up; if (!d || mind.flip >= 0) return; api.touch(); p.up = up; p.place(); mind.shift(d); p.print.need([up, up + kit.R[1]]); p.fresh = 1; p.near = null; mind.dirty = 3; }
};
return api;
}
