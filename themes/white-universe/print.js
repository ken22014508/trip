// 印刷：一般的字、圖示、線、牌子，印成一張圖交給 world.js 去吃進紙裡。
// 紅＝墨有多少，綠＝0.3 以下是紙被壓亮的邊、0.5 以上是金，藍＝寬筆刷刷上去的黑墨（1 全黑，少一點就露出一絲一絲的紙）。
// 字很多、頁面很長也只印看得到的附近一段，捲到外面才重印。
import { fbo, rnd, clamp, ss } from './kit.js';
import { nz } from './brush.js';
const TALL = 6144, cv = document.createElement('canvas'), c = cv.getContext('2d', { alpha: false });
const ink = (a, g = 0, b = 0) => `rgb(${clamp(a, 0, 1) * 255},${clamp(g, 0, 1) * 255},${clamp(b, 0, 1) * 255})`;
const put = 'lighten', cut = 'source-over';        // put：每種墨各疊各的；cut：把墨刮掉，露出紙

/* ───── 筆 ───── */
// 一條手畫的線：粗細會變，起筆重、收筆輕
function hair(p, w, a, seed, { tail = .35, head = .9, chan = 0 } = {}) {
  let L = 0; const D = [0]; for (let i = 1; i < p.length; i++) D.push(L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); if (!L) return; const A = [], B = [], ph = (seed * 7.3) % 90;
  p.forEach(([x, y], i) => { const q = p[Math.min(p.length - 1, i + 1)], o = p[Math.max(0, i - 1)], l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1, nx = -(q[1] - o[1]) / l, ny = (q[0] - o[0]) / l, e = D[i], h = w * .5 * (.62 + .62 * nz(ph, e * .045)) * (head + (1 - head) * ss(0, w * 4, e)) * (tail + (1 - tail) * ss(0, Math.min(L * .3, 60), L - e)), j = (nz(ph + 9, e * .02) - .5) * Math.min(w, 2) * .8; A.push([x + nx * (h + j), y + ny * (h + j)]); B.push([x - nx * (h - j), y - ny * (h - j)]); });
  c.globalCompositeOperation = put; c.fillStyle = chan === 'g' ? ink(0, a) : chan === 'b' ? ink(0, 0, a) : ink(a); c.beginPath(); A.forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); B.reverse().forEach(q => c.lineTo(...q)); c.closePath(); c.fill();
}
const seg = (x0, y0, x1, y1, n = 0) => { n ||= Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 6)); return Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]); };
// 圓角框走一圈，從 t0 開始，走 t 成。沒有合起來的那一點是筆離開的地方
function round(x, y, w, h, r, t0 = 0, t = 1) { r = Math.min(r, w / 2, h / 2); const S = [[w - 2 * r, 0, x + r, y, 1, 0], [r, 1, x + w - r, y + r, -Math.PI / 2], [h - 2 * r, 0, x + w, y + r, 0, 1], [r, 1, x + w - r, y + h - r, 0], [w - 2 * r, 0, x + w - r, y + h, -1, 0], [r, 1, x + r, y + h - r, Math.PI / 2], [h - 2 * r, 0, x, y + h - r, 0, -1], [r, 1, x + r, y + r, Math.PI]], len = q => q[1] ? r * Math.PI / 2 : q[0], L = S.reduce((a, q) => a + len(q), 0), n = Math.ceil(L * t / 4), o = [];
  for (let i = 0; i <= n; i++) { let d = ((t0 + t * i / n) % 1 + 1) % 1 * L; for (const q of S) { const l = len(q); if (d <= l || q === S[7]) { if (q[1]) { const a = q[4] + d / r; o.push([q[2] + Math.cos(a) * r, q[3] + Math.sin(a) * r]); } else o.push([q[2] + q[4] * d, q[3] + q[5] * d]); break; } d -= l; } } return o; }
const pill = (x, y, w, h, r = h / 2) => { c.beginPath(); c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); };
// 寬筆刷橫著刷一道：左邊起筆飽滿，右邊收筆乾掉
function brush(x, y, w, h, a, seed) {
  const r = rnd(seed * 31 + 7), n = 9, L = [], R = []; for (let i = 0; i <= n; i++) { const v = i / n, e = Math.sqrt(Math.max(0, 1 - (v * 2 - 1) ** 2)); L.push([x + h * .30 * (1 - e) + r() * 3, y + h * v]); R.push([x + w - h * .20 * (1 - e) - r() * 9, y + h * v]); }
  const f = c.createLinearGradient(x, 0, x + w, 0), dry = Math.min(.30, 46 / w); f.addColorStop(0, ink(0, 0, a)); f.addColorStop(1 - dry, ink(0, 0, a)); f.addColorStop(1, ink(0, 0, a * .58));
  c.globalCompositeOperation = put; c.fillStyle = f; c.beginPath(); L.forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); R.reverse().forEach(q => c.lineTo(...q)); c.closePath(); c.fill();
}
// 壓印：銅版壓過的地方陷下去一點，左上的邊在陰影裡，右下的邊亮
function plate(x, y, w, h, r, a = 1) {
  c.globalCompositeOperation = put; pill(x, y, w, h, r); c.fillStyle = ink(.022 * a); c.fill(); c.save(); pill(x, y, w, h, r); c.clip();
  for (const [d, l, k] of [[1, 1.2, .16], [2, 2.6, .07], [3.4, 4, .035]]) { c.lineWidth = l; c.strokeStyle = ink(k * a); pill(x + d * .5, y + d * .5, w + 20, h + 20, r); c.stroke(); } c.restore();
  c.save(); c.beginPath(); c.rect(x - 4, y - 4, w + 8, h + 8); c.clip(); c.lineWidth = 1.3; c.strokeStyle = ink(0, .30 * a); pill(x - 20, y - 20, w + 20.4, h + 20.4, r); c.beginPath(); c.moveTo(x + r * .6, y + h + .5); c.lineTo(x + w - r, y + h + .5); c.arcTo(x + w + .5, y + h + .5, x + w + .5, y + h - r, r); c.lineTo(x + w + .5, y + r * .6); c.stroke(); c.restore();
}
const disc = (x, y, r, col) => { c.globalCompositeOperation = put; c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
const wipe = (x, y, r) => { c.globalCompositeOperation = cut; c.fillStyle = '#000'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
const arc = (x, y, r, t0 = 0, t = 1, sx = 1, a = 0) => Array.from({ length: 37 }, (_, i) => { const q = (t0 + t * i / 36) * 6.2832, u = Math.cos(q) * r * sx, v = Math.sin(q) * r; return [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)]; });
// 小黑洞：一滴黑墨、一圈細金、外面兩道掉進去的墨
function pit(x, y, r, tails = 1, gold = 1) { if (tails) for (let i = 0; i < 3; i++) { const p = []; for (let k = 0; k <= 22; k++) { const e = k / 22, q = r * (1.25 + (.35 + 1.75 * tails - .3 * i) * (1 - e) ** 1.25), a = i * 2.2 + .6 + e * 3.1; p.push([x + Math.cos(a) * q * 1.12, y + Math.sin(a) * q * .62 - Math.cos(a) * q * .18]); } hair(p, r * .42, .85, i + 3, { head: .15, tail: 1 }); } if (gold) disc(x, y, r + 1.25, ink(0, 1)); wipe(x, y, r + .1); disc(x, y, r, ink(1, 0, 1)); }

/* ───── 每一種東西怎麼印 ───── */
const THING = {
  card: q => plate(q.x, q.y, q.w, q.h, q.kind === 'round' ? 14 : 7, q.down ? 1.9 : 1),
  // 趕不上：一大片墨淹過來
  slab: q => { const r = rnd(q.seed + 5), n = Math.max(2, Math.round(q.h / 62)), h = q.h / n; c.save(); for (let i = 0; i < n; i++) brush(q.x - 50 + 10 * r(), q.y + h * i - 7, q.w + 64 - (i % 2 ? 12 : 26) * r(), h + 14, 1, q.seed + i); c.restore(); },
  pri: q => { if (q.off) { brush(q.x, q.y + 3, q.w, q.h - 6, .27, q.seed); hair(seg(q.x + 8, q.y + q.h - 3, q.x + q.w - 12, q.y + q.h - 4), 1.6, .42, q.seed); return; } const d = q.down ? 3 : 0; brush(q.x - d, q.y - d * .7, q.w + d * 2, q.h + d * 1.4, 1, q.seed); if (q.down) hair(round(q.x - 6, q.y - 5, q.w + 12, q.h + 10, q.h / 2, .02, .9), 2.2, .35, q.seed); },
  sec: q => { const r = Math.min(q.h / 2, 24); if (q.down) { c.globalCompositeOperation = put; pill(q.x + 1, q.y + 1, q.w - 2, q.h - 2, r); c.fillStyle = ink(.20); c.fill(); } hair(round(q.x + 1, q.y + 1, q.w - 2, q.h - 2, r, .56 + (q.seed % 9) * .004, q.off ? .93 : .975), q.off ? 1 : q.down ? 3 : 2, q.off ? .34 : .92, q.seed); },
  chip: q => { if (q.on) brush(q.x, q.y, q.w, q.h, 1, q.seed); else THING.sec({ ...q, off: q.off || 0 }); },
  day: q => { if (q.on) brush(q.x, q.y, q.w, q.h, 1, q.seed); else plate(q.x, q.y, q.w, q.h, 7, q.down ? 1.8 : 1); },
  field: q => { plate(q.x, q.y, q.w, q.h, 6, .8); hair(seg(q.x + 6, q.y + q.h - 1, q.x + q.w - 6, q.y + q.h - 1.5), q.on ? 2.6 : 1.5, q.off ? .3 : .9, q.seed); },
  // 開關：關是一圈空的線，開是整條刷黑，墨滴在右邊，圍一圈金
  sw: q => { const r = q.h / 2, y = q.y + r, k = q.v; if (k > .5) { brush(q.x, q.y + 2, q.w, q.h - 4, q.off ? .45 : 1, q.seed); const x = q.x + q.w - r; wipe(x, y, r + 1); disc(x, y, r - 1.4, ink(0, q.off ? .3 : 1)); wipe(x, y, r - 3); disc(x, y, r - 4.6, ink(1, 0, 1)); } else { hair(round(q.x + 1, q.y + 1, q.w - 2, q.h - 2, r, .55, .975), 1.7, q.off ? .3 : .85, q.seed); hair(arc(q.x + r, y, r - 5, .1, .97), 1.7, q.off ? .3 : .85, q.seed + 4); } },
  tick: q => { hair(round(q.x + 1, q.y + 1, q.w - 2, q.h - 2, 4, .1, .97), 1.6, .85, q.seed); if (q.on) { const { x, y, w, h } = q; hair([...seg(x + w * .18, y + h * .48, x + w * .42, y + h * .80), ...seg(x + w * .42, y + h * .80, x + w * 1.12, y - h * .10)], 4.2, 1, q.seed + 2, { tail: .2 }); } },
  mark: q => { const { x, y, w, h } = q; hair([...seg(x + w * .24, y + h * .50, x + w * .43, y + h * .70), ...seg(x + w * .43, y + h * .70, x + w * .80, y + h * .26)], 3, 1, q.seed + 2, { tail: .5 }); },
  rule: q => q.w >= q.h ? hair(seg(q.x, q.y + q.h / 2, q.x + q.w, q.y + q.h / 2), q.kind === 'bold' ? 2.4 : 1, q.kind === 'bold' ? .9 : .42, q.seed, { tail: .25 }) : hair(seg(q.x + q.w / 2, q.y, q.x + q.w / 2, q.y + q.h), q.kind === 'pale' ? 1.3 : 2.6, q.kind === 'pale' ? .30 : .92, q.seed, { head: 1, tail: 1 }),
  // 站的點：now 現在這站（小黑洞）、fix 要準時（一圈金）、done 走過了、skip 不去了、opt 可去可不去、其他是一般的站
  dot: q => { const x = q.x + q.w / 2, y = q.y + q.h / 2, r = q.w / 2; wipe(x, y, r + 1.5); if (q.kind === 'now') pit(x, y, r * .60, .5); else if (q.kind === 'fix') { disc(x, y, r + 1.2, ink(0, 1)); wipe(x, y, r - 1.7); disc(x, y, r - 3.4, ink(1, 0, .9)); } else if (q.kind === 'done') { disc(x, y, r * .5, ink(.42)); } else if (q.kind === 'skip' || q.kind === 'opt') hair(arc(x, y, r - 1.6, .1, q.kind === 'skip' ? .72 : .96), 1.5, q.kind === 'skip' ? .45 : .85, q.seed); else disc(x, y, r - 1.6, ink(1, 0, .9)); },
  // 凹下去的一格的邊：輸入框只描底線，沒勾的格子描一圈
  edge: q => { const { x, y, w, h } = q, a = q.off ? .3 : .85, L = (n, a0, b0, a1, b1) => hair(seg(a0, b0, a1, b1), 1.5, a, q.seed + n); L(1, x + 1, y + h - 1.5, x + w - 1, y + h - 2); if (q.kind !== 'low') { L(2, x + 1, y + 1, x + w - 1, y + 1.5); L(3, x + 1, y + 1, x + 1.3, y + h - 1); L(4, x + w - 1.5, y + 1, x + w - 1, y + h - 1); } },
  strike: q => hair(seg(q.x - 4, q.y + q.h * .56, q.x + q.w + 5, q.y + q.h * .48), 1.9, .8, q.seed, { tail: .2 }),
  // 去不了：一條紙，右邊那一段摺過來蓋住，看到的是紙的背面
  fold: q => { const { x, y, w, h } = q, f = +q.v || 92, d = Math.min(h * .55, 26), a = x + w - f, S = (p, col) => { c.fillStyle = col; c.beginPath(); p.forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.closePath(); c.fill(); }; c.globalCompositeOperation = put; plate(x, y, w - d * .5, h, 2, 1.1);
    const sh = c.createLinearGradient(a - 16, 0, a + d, 0); sh.addColorStop(0, ink(0)); sh.addColorStop(1, ink(.52)); S([[a - 18, y + 1], [a + d, y + 1], [a, y + h + 4], [a - 18, y + h + 4]], sh); const P = [[a + d, y - 3], [x + w, y - 3], [x + w - 5, y + h + 3], [a, y + h + 3]]; c.globalCompositeOperation = cut; S(P, '#000'); c.globalCompositeOperation = put; const g = c.createLinearGradient(a, 0, x + w, 0); g.addColorStop(0, ink(.17)); g.addColorStop(.22, ink(.05)); g.addColorStop(1, ink(.20)); S(P, g);
    c.strokeStyle = ink(.0, .30); c.lineWidth = 1.4; c.beginPath(); c.moveTo(a + d, y - 3); c.lineTo(a, y + h + 3); c.stroke(); hair(seg(x + w, y - 3, x + w - 5, y + h + 3), 1.6, .55, 7, { tail: .8 }); hair(seg(a, y + h + 3.6, x + w - 5, y + h + 3.6), 1.6, .30, 9, { tail: .8 }); },
  // 很緊：小黑洞。趕不上：刷黑。都是小牌子
  tight: q => pit(q.x + q.w / 2, q.y + q.h / 2, q.h * .23, .72), late: q => brush(q.x, q.y, q.w, q.h, 1, q.seed),
  // 「走了」按下去：圈裡浸一層淡墨。圈本身是墨字那邊畫的
  ring: q => { c.globalCompositeOperation = put; disc(q.x + q.w / 2, q.y + q.h / 2, Math.min(q.w, q.h) / 2 - 1, ink(.30)); },
  bar: q => { const y = q.y + q.h / 2, x = q.x + 10 + (q.w - 20) * q.v; hair(seg(q.x + 4, y, q.x + q.w - 4, y), 1.4, q.off ? .3 : .55, q.seed, { tail: .8 }); hair(seg(q.x + 4, y, x, y), 3, q.off ? .35 : .95, q.seed + 1, { tail: 1 }); pit(x, y, 7.5, 0); },
  me: q => pit(q.x + q.w / 2, q.y + q.h / 2, q.h * .30, 1), grip: q => hair(seg(q.x, q.y + q.h / 2, q.x + q.w, q.y + q.h / 2), 3.2, .62, 5, { tail: .5 }), here: q => { hair(seg(q.x, q.y + q.h / 2, q.x + q.w, q.y + q.h / 2 - 1), q.h, 1, 11, { tail: .25, head: .6 }); }
};
function text(q) {
  const k = q.dim, C = q.c; c.font = q.font; c.textBaseline = 'alphabetic'; const m = c.measureText(q.t), a = m.fontBoundingBoxAscent, d = m.fontBoundingBoxDescent, y = q.y + (q.h - a - d) / 2 + a, z = m.width > q.w * 1.004 || m.width < q.w * .97 ? q.w / m.width : 1;
  if (q.halo) { c.globalCompositeOperation = cut; c.strokeStyle = '#000'; c.lineWidth = 9; c.lineJoin = 'round'; c.strokeText(q.t, q.x, y); }
  if (C.white) { c.globalCompositeOperation = cut; c.fillStyle = `rgba(0,0,0,${Math.max(k, .75)})`; } else { c.globalCompositeOperation = put; c.fillStyle = C.gold ? ink(0, 1) : ink(C.ink * k); }
  if (z !== 1) { c.save(); c.translate(q.x, y); c.scale(z, 1); c.fillText(q.t, 0, 0); c.restore(); } else c.fillText(q.t, q.x, y);
}
export class Print {
  constructor(kit) { this.kit = kit; this.t = null; this.top = 0; this.high = 0; this.list = []; this.none = fbo(kit.gl, 'rgba8', 1, 1).t; }
  get tex() { return this.t?.t || this.none; }
  // list：read.js 給的清單。high：整頁多高（單位）。see：[從哪裡, 到哪裡] 要看得到。boxes：上層的紙各自在哪裡，後面的蓋掉前面的
  // rev：內容換過幾次（捲動時再印一段不算）
  // 旅遊助理每按一下就整頁重畫：內容一樣就不用重印
  set(list, high, see) { const { w, R } = this.kit, sig = w + ' ' + R + ' ' + high + JSON.stringify(list.map(q => { if (!q.id && !q.el) return q; const { path, el, ...o } = q; return o; })); this.list = list; this.full = high; if (sig === this.sig && this.t && !(see[0] < this.top - .5 && this.top > 0 || see[1] > this.top + this.high + .5 && this.top + this.high < high - 1)) return; this.sig = sig; this.rev = (this.rev || 0) + 1; this.make(see); }
  // 捲到快沒有的時候再印附近的一段
  need([a, b]) { if (this.high && (a < this.top - .5 && this.top > 0 || b > this.top + this.high + .5 && this.top + this.high < this.full - 1)) { this.make([a, b]); return true; } return false; }
  make([a, b]) {
    const { kit } = this, gl = kit.gl, k = Math.min(kit.w / kit.R[0], kit.most / Math.max(b - a, 1)), most = TALL / k, span = Math.min(this.full, Math.max(b - a, Math.min(most, (b - a) * 2.2))), top = Math.max(0, Math.min(this.full - span, a - (span - (b - a)) * .4)), w = Math.round(kit.R[0] * k), h = Math.max(1, Math.ceil(span * k)); this.top = top; this.high = h / k;
    if (cv.width !== w || cv.height < h || cv.height > h * 1.6) { cv.width = w; cv.height = h; } c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = cut; c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.setTransform(k, 0, 0, k, 0, -top * k); let held = 0;
    for (const q of this.list) {
      if ('clip' in q) { if (q.clip) { c.save(); held++; c.beginPath(); c.rect(q.clip.x - 8, q.clip.y, q.clip.w + 16, q.clip.h); c.clip(); } else if (held) { c.restore(); held--; } continue; }
      if (q.sheet) { c.globalCompositeOperation = cut; c.fillStyle = '#000'; c.fillRect(q.x, q.y, q.w, q.h); continue; }
      if (q.y > top + this.high + 60 || q.y + q.h < top - 60) continue; if (q.t) text(q); else if (q.path) { c.save(); c.transform(...q.m); c.lineCap = c.lineJoin = 'round'; for (const [C, f] of [[q.fill, 1], [q.stroke, 0]]) if (C) { c.globalCompositeOperation = C.white ? cut : put; const col = C.white ? '#000' : C.gold ? ink(0, 1) : ink(C.ink * q.dim); if (f) { c.fillStyle = col; c.fill(q.path); } else { c.strokeStyle = col; c.lineWidth = q.lw; c.stroke(q.path); } } c.restore(); } else { if (q.dim < .98) c.globalAlpha = q.dim; THING[q.g]?.(q); c.globalAlpha = 1; }
    }
    while (held--) c.restore();
    if (!this.t || this.t.w !== w || this.t.h !== h) { this.t?.gone(); this.t = fbo(gl, 'rgba8', w, h, { mip: true }); }
    gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D, this.t.t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); if (cv.height === h) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv); else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D); this.n = (this.n || 0) + 1;
  }
}
