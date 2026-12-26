// 任何字 → 玻璃。同一個字存兩張圖：硬的時候一張，換頁化成水的時候一張。
// 1. 中文用裝置裡的字型畫出來，數字自己一筆一筆畫（每台看起來都一樣，3、6、8、9 分得開）。
// 2. 量筆畫有多粗，調到想要的粗細：裝置的字型細就往外長，本來就很粗就少長一點，甚至削掉一點。
// 3. 硬的（hex）：每一點離邊緣多遠、最近的邊在哪個方向。斜面朝著最近的邊磨，轉角自然磨出一條稜。
// 4. 水的（tex）：解一個「往形狀裡吹氣」的方程式（∇²ψ = −1，邊緣是 0），得到圓胖的水面。
(() => {
'use strict';
// 這支也會在背景執行緒（Web Worker）裡跑：在那邊只做字，做好傳回來，畫面不用等
const BG = typeof window === 'undefined', SG = BG ? { clamp: (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)) } : window.SG, { clamp } = SG, SRC = BG ? '' : document.currentScript?.src;
// 筆畫的頭是平的字型排前面，磨出來的稜才清楚
SG.FONT = '"PingFang TC","Hiragino Sans","Noto Sans TC","Noto Sans CJK TC","Yu Gothic Medium","Yu Gothic","Microsoft JhengHei",sans-serif';

// 每一格離形狀的邊多遠（格，裡面是正的）。先找最近的那個邊緣格，再照那條邊的方向量，斜的邊才會是一條直線，不是一格一格的
const INF = 1e12;
function dist(al, w, h) {
  const n = w * h, nx = new Float32Array(n), ny = new Float32Array(n), s0 = new Float32Array(n), seed = new Uint8Array(n), row = new Int32Array(n).fill(-1), d = new Float32Array(n), c = Math.SQRT2;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, a = al[i]; if (a <= .004) continue; if (a >= .996 && al[i - 1] > .004 && al[i + 1] > .004 && al[i - w] > .004 && al[i + w] > .004) continue;
    let gx = al[i + 1 - w] + c * al[i + 1] + al[i + 1 + w] - al[i - 1 - w] - c * al[i - 1] - al[i - 1 + w], gy = al[i + w - 1] + c * al[i + w] + al[i + w + 1] - al[i - w - 1] - c * al[i - w] - al[i - w + 1]; const l = Math.hypot(gx, gy); if (l < 1e-3) continue; gx /= l; gy /= l; nx[i] = gx; ny[i] = gy; seed[i] = 1;
    let p = Math.abs(gx), q = Math.abs(gy); if (p < q) [p, q] = [q, p]; const e = .5 * q / p; s0[i] = q < 1e-4 ? a - .5 : a < e ? Math.sqrt(2 * p * q * a) - .5 * (p + q) : a < 1 - e ? (a - .5) * p : .5 * (p + q) - Math.sqrt(2 * p * q * (1 - a)); }
  for (let x = 0; x < w; x++) { let r = -1; for (let y = 0; y < h; y++) { const i = y * w + x; if (seed[i]) r = y; row[i] = r; } r = -1; for (let y = h - 1; y >= 0; y--) { const i = y * w + x; if (seed[i]) r = y; if (r >= 0 && (row[i] < 0 || r - y < y - row[i])) row[i] = r; } }
  const v = new Int32Array(w), z = new Float64Array(w + 1), f = new Float64Array(w);
  for (let y = 0; y < h; y++) { const o = y * w; let k = -1; for (let q = 0; q < w; q++) { if (row[o + q] < 0) continue; f[q] = (row[o + q] - y) ** 2; let s = -INF; while (k >= 0) { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; if (s > z[k]) break; k--; } if (k < 0) s = -INF; k++; v[k] = q; z[k] = s; z[k + 1] = INF; } if (k < 0) { d.fill(-99, o, o + w); continue; }
    let j = 0; for (let x = 0; x < w; x++) { while (z[j + 1] < x) j++; const e = row[o + v[j]] * w + v[j], dx = x - v[j], dy = y - row[o + v[j]], l = Math.hypot(dx, dy), pr = dx * nx[e] + dy * ny[e], on = l < 1 ? pr + s0[e] > 0 : al[o + x] >= .5; d[o + x] = Math.abs(pr) > l * .93 || l < 1.01 ? pr + s0[e] : (on ? l : -l) + s0[e]; } }
  return d;
}
// 反覆的方框模糊，很接近高斯
function blur(a, w, h, r, times = 2) { r = Math.round(r); if (r < 1) return a; let s = a, t = new Float32Array(a.length); const k = 1 / (2 * r + 1);
  for (let i = 0; i < times; i++) { for (let y = 0; y < h; y++) { const o = y * w; let m = 0; for (let x = -r; x <= r; x++) m += s[o + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { t[o + x] = m * k; m += s[o + Math.min(w - 1, x + r + 1)] - s[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let m = 0; for (let y = -r; y <= r; y++) m += t[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { s[y * w + x] = m * k; m += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } } } return s; }

// 附近最大的值（方框）
function maxf(a, w, h, r) { const t = new Float32Array(a.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let k = Math.max(0, x - r), e = Math.min(w - 1, x + r); k <= e; k++) m = Math.max(m, a[y * w + k]); t[y * w + x] = m; } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let k = Math.max(0, y - r), e = Math.min(h - 1, y + r); k <= e; k++) m = Math.max(m, t[k * w + x]); a[y * w + x] = m; } }
// 一張黑白的形狀（alpha 0 到 1）→ 玻璃。q＝一點幾格，half＝筆畫最後要多粗（半邊，點；0 是照原樣），soft＝轉角磨圓幾點
SG.inflate = (alpha, w, h, q, half, soft, air = .5, thin = .42) => {
  const n = w * h; let d = dist(alpha, w, h);
  // 原本的筆畫多粗：面積除以周長
  let area = 0, rim = 0; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; area += alpha[i]; rim += Math.hypot(alpha[i + 1] - alpha[i - 1], alpha[i + w] - alpha[i - w]) * .5; }
  const own = area / Math.max(rim, 1) / q, grow = half ? clamp(half - own, -.38 * own, half) : 0;
  // 筆畫之間要留得出縫（air，半邊幾點）：空隙夠大就長到想要的粗細，不夠就少長，本來就太擠的反而削掉一點（最多削掉 thin），密的字才不會糊成一塊
  if (half) { const g = grow * q, lo = -thin * own * q, rr = Math.max(1, Math.round(Math.max(g * 1.15, own * q * .45))), gap = new Float32Array(n), W = new Float32Array(n); for (let i = 0; i < n; i++) gap[i] = Math.max(0, -d[i]); maxf(gap, w, h, rr);
    for (let i = 0; i < n; i++) if (gap[i] > .2) { W[i] = 1; gap[i] = Math.min(g, Math.max(lo, gap[i] - air * q)); } else gap[i] = 0; const br = Math.max(1, rr * .6); blur(gap, w, h, br, 2); blur(W, w, h, br, 2); for (let i = 0; i < n; i++) d[i] += W[i] > .02 ? gap[i] / W[i] : g; }
  d = blur(d, w, h, soft * q);
  const hard = new Float32Array(n * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, l = x ? i - 1 : i, e = x < w - 1 ? i + 1 : i, t = y ? i - w : i, b = y < h - 1 ? i + w : i; hard[i * 4] = -(d[e] - d[l]) / Math.max(1, e - l); hard[i * 4 + 1] = -(d[b] - d[t]) / Math.max(1, (b - t) / w); }
  // 水的樣子只有換頁才看得到，細度減半就夠
  const W2 = w + 1 >> 1, H2 = h + 1 >> 1, d2 = new Float32Array(W2 * H2); for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) { const a = Math.min(h - 1, y * 2) * w, b = Math.min(h - 1, y * 2 + 1) * w, l = Math.min(w - 1, x * 2), r = Math.min(w - 1, x * 2 + 1); d2[y * W2 + x] = (d[a + l] + d[a + r] + d[b + l] + d[b + r]) / 8; }
  const out = blow(d2, W2, H2, q / 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, u = clamp(x / 2 - .25, 0, W2 - 1), v = clamp(y / 2 - .25, 0, H2 - 1), a = u | 0, b = v | 0, a1 = Math.min(W2 - 1, a + 1), b1 = Math.min(H2 - 1, b + 1), fx = u - a, fy = v - b, R = (i, j) => out[(j * W2 + i) * 4 + 2]; hard[o + 2] = (R(a, b) * (1 - fx) + R(a1, b) * fx) * (1 - fy) + (R(a, b1) * (1 - fx) + R(a1, b1) * fx) * fy; hard[o + 3] = clamp(d[o >> 2] / q, -400, 400); }
  return { out, hard, own, grow, w2: W2, h2: H2 };
};
function blow(d, w, h, q) {
  const n = w * h;
  // 吹氣：邊界不剛好落在格子上，用比例補回來，邊緣才不會鋸齒
  const u = new Float32Array(n), dg = new Float32Array(n), L = []; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, a = d[i]; if (a <= 0) continue; let s = 0; for (const j of [i - 1, i + 1, i - w, i + w]) s += d[j] > 0 ? 1 : 1 / Math.max(a / (a - d[j]), .08); dg[i] = 1 / s; L.push(i); u[i] = a * a * .3; }
  let mx = 1; for (const i of L) if (d[i] > mx) mx = d[i]; const om = 2 / (1 + Math.PI / (mx * 2 + 2)), it = Math.min(160, Math.ceil(mx * 3.2) + 12), m = L.length;
  for (let k = 0; k < it; k++) for (let c = 0; c < m; c++) { const i = L[k & 1 ? m - 1 - c : c], g = (Math.max(u[i - 1], 0) + Math.max(u[i + 1], 0) + Math.max(u[i - w], 0) + Math.max(u[i + w], 0) + 1) * dg[i]; u[i] += (g - u[i]) * om; if (u[i] < 0) u[i] = 0; }
  // 斜率：外面的鄰居用鏡射的負值，邊緣的斜率才對
  const gx = new Float32Array(n), gy = new Float32Array(n), R = new Float32Array(n), W = new Float32Array(n), out = new Float32Array(n * 4);
  const at = (i, j) => d[j] > 0 ? u[j] : -u[i] * Math.min(8, -d[j] / Math.max(d[i], .08));
  for (const i of L) { gx[i] = (at(i, i + 1) - at(i, i - 1)) * .5; gy[i] = (at(i, i + w) - at(i, i - w)) * .5; R[i] = Math.sqrt(2 * u[i] + gx[i] * gx[i] + gy[i] * gy[i]); }
  // 粗細抹勻一點、往外延伸；外面的 nl 沿著離邊緣最近的方向繼續變大
  const Rm = new Float32Array(n); for (const i of L) { Rm[i] = R[i]; W[i] = 1; } const br = Math.max(2, Math.round(1.6 * q)); blur(Rm, w, h, br, 3); blur(W, w, h, br, 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, o = i * 4, r0 = W[i] > 1e-4 ? Rm[i] / W[i] : 2 * q; let nx, ny, r;
    if (d[i] > 0) { r = Math.max(R[i], .3); nx = -gx[i] / r; ny = -gy[i] / r; }
    else { r = r0; const l = x > 0 ? d[i - 1] : d[i], e = x < w - 1 ? d[i + 1] : d[i], t = y > 0 ? d[i - w] : d[i], b = y < h - 1 ? d[i + w] : d[i]; let ex = l - e, ey = t - b; const m = Math.hypot(ex, ey), k = 1 - d[i] / r; if (m < 1e-3) { ex = 1; ey = 0; } else { ex /= m; ey /= m; } nx = ex * k; ny = ey * k; }
    // 貼圖一格最大只裝得下 65504，超過會變成無限大（iPhone 上就是一塊黑的）。離很遠的地方只需要知道方向，先夾住
    const l = Math.hypot(nx, ny), c = l > 12 ? 12 / l : 1, z = v => v === v ? v : 0; out[o] = z(nx * c); out[o + 1] = z(ny * c); out[o + 2] = clamp(z(r / q), .05, 400); out[o + 3] = clamp(z(d[i] / q), -400, 400); }
  return out;
}

// 數字：高 100，線寬 s，往下是正的。每個都先開得夠大：3 的左邊整個打開，6 和 9 的尾巴離圈圈遠
const D2 = Math.PI / 180, NUM = {
  0: [63, (c, s, W) => { const h = s / 2, a = W / 2 - h, b = 29; c.ellipse(W / 2, h + b, a, b, 0, Math.PI, 0); c.ellipse(W / 2, 100 - h - b, a, b, 0, 0, Math.PI); c.closePath(); }],
  1: [36, (c, s, W) => { const f = new Path2D(); [[W - s * .92, 0], [W, 0], [W, 100], [W - s, 100], [W - s, 24], [0, 24 + s * .52], [0, 24 - s * .56]].forEach((p, i) => i ? f.lineTo(...p) : f.moveTo(...p)); f.closePath(); c.fill(f); }],
  2: [60, (c, s, W) => { const h = s / 2, a = W / 2 - h, b = 23; c.ellipse(W / 2, h + b, a, b, 0, 188 * D2, 384 * D2); c.quadraticCurveTo(W - h - 7, 56, h * .9, 100 - h); c.lineTo(W + 9, 100 - h); }],
  3: [61, (c, s, W) => { const h = s / 2, t = (100 - s) / 2, u = t * .475, l = t - u, a = W / 2 - h; c.ellipse(W / 2 - 1, h + u, a - 1.6, u, 0, 196 * D2, 450 * D2); c.lineTo(W / 2 - 10, h + 2 * u); c.moveTo(W / 2 - 6, h + 2 * u); c.ellipse(W / 2 - 1, 100 - h - l, a + 1, l, 0, 270 * D2, 524 * D2); }],
  4: [68, (c, s, W) => { const h = s / 2; c.moveTo(W - 27, -6); c.lineTo(h * .8, 72); c.lineTo(W + 9, 72); c.moveTo(W - 15 - h * .4, 34); c.lineTo(W - 15 - h * .4, 109); }],
  5: [60, (c, s, W) => { const h = s / 2, b = 23.5; c.moveTo(W - 3, h); c.lineTo(h + 4, h); c.lineTo(h + 1.5, 50); c.ellipse(W / 2 - 1, 100 - h - b, W / 2 - h + 1, b, 0, 222 * D2, 520 * D2); }],
  6: [62, (c, s, W) => { const h = s / 2, b = 23.5, a = W / 2 - h; c.ellipse(W / 2, 100 - h - b, a, b, 0, 0, 360 * D2); c.moveTo(h, 100 - h - b); c.bezierCurveTo(h, 40, 21, 15, 49, 5); }],
  7: [57, (c, s, W) => { const h = s / 2; c.moveTo(-9, h); c.lineTo(W - h * .9, h); c.lineTo(19, 106); }],
  8: [62, (c, s, W) => { const h = s / 2, t = (100 - s) / 2, u = t * .475, l = t - u, a = W / 2 - h; c.ellipse(W / 2, h + u, a - 2.4, u, 0, 0, 360 * D2); c.closePath(); c.moveTo(W / 2 + a, 100 - h - l); c.ellipse(W / 2, 100 - h - l, a, l, 0, 0, 360 * D2); c.closePath(); }],
  ':': [22, (c, s, W) => { const z = s * .56; for (const y of [31, 76]) { const f = new Path2D(); f.roundRect(W / 2 - z, y - z, z * 2, z * 2, 2.5); c.fill(f); } }] };
NUM[9] = [NUM[6][0], (c, s, W) => { c.translate(W, 100); c.rotate(Math.PI); NUM[6][1](c, s, W); }];
// 幾個常用的記號，跟數字一樣是自己畫的，粗細才會跟字一樣
NUM['✓'] = [86, c => { c.moveTo(9, 56); c.lineTo(34, 80); c.lineTo(78, 24); }]; NUM['›'] = [46, c => { c.moveTo(12, 22); c.lineTo(34, 52); c.lineTo(12, 82); }]; NUM['✕'] = [80, c => { c.moveTo(13, 24); c.lineTo(67, 78); c.moveTo(67, 24); c.lineTo(13, 78); }];
const cv = BG ? new OffscreenCanvas(1, 1) : document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
SG.measure = (s, size, weight, font) => { cx.setTransform(1, 0, 0, 1, 0, 0); cx.font = `${weight} ${size}px ${font}`; return cx.measureText(s); };
// 一個字。回傳 { w, h（點）, ox, oy（字的原點在圖裡哪裡，點）, adv, tex, hex }。cap、pen：數字多高（點）、線多寬（高的百分之幾）。flat：只要水的那張、不上傳（小字用，很多字拼成一張大圖）
const cache = new Map(); SG.forget = () => cache.clear();
const opt = o => { const { size, weight = 500, font = SG.FONT, half = 0, soft = .5, cap = size * .76, pen = 17, flat = false, air = size * .021 } = o; return { size, weight, font, half, soft, cap, pen, flat, air }; };
const keyOf = (ch, o) => [ch, o.size, o.weight, o.half, o.soft, o.font, o.cap, o.pen, o.flat, o.air].join('|');
// app 的圖示（24×24 的線條 SVG）→ 跟字同一種玻璃。原點在正中間
const icon = (svg, o) => {
  const { size, half } = o, q = 4.4, pad = 4, s = size + pad * 2, w = Math.ceil(s * q), z = size / 24; cv.width = w; cv.height = w; cx.setTransform(q * z, 0, 0, q * z, pad * q, pad * q); cx.fillStyle = cx.strokeStyle = '#fff'; cx.lineCap = cx.lineJoin = 'round'; const pen = Math.max(half * 2 / z, 1.6);
  for (const e of svg.querySelectorAll('path,circle,rect,line,polyline')) { const a = n => +e.getAttribute(n) || 0; let p; if (e.tagName === 'path') p = new Path2D(e.getAttribute('d')); else { p = new Path2D(); if (e.tagName === 'circle') p.arc(a('cx'), a('cy'), a('r'), 0, Math.PI * 2); else if (e.tagName === 'rect') p.roundRect(a('x'), a('y'), a('width'), a('height'), a('rx')); else if (e.tagName === 'line') { p.moveTo(a('x1'), a('y1')); p.lineTo(a('x2'), a('y2')); } else (e.getAttribute('points') || '').trim().split(/\s+/).forEach((t, i) => { const [x, y] = t.split(',').map(Number); i ? p.lineTo(x, y) : p.moveTo(x, y); }); }
    cx.lineWidth = pen * (e.hasAttribute('stroke-width') ? a('stroke-width') / 2 : 1); if (e.getAttribute('fill') === 'currentColor') cx.fill(p); cx.stroke(p); }
  const px = cx.getImageData(0, 0, w, w).data, al = new Float32Array(w * w); for (let i = 0; i < al.length; i++) al[i] = px[i * 4 + 3] / 255; const { out, w2, h2 } = SG.inflate(al, w, w, q, 0, .22, .5, .10); return { w: w / q, h: w / q, ox: w / q / 2, oy: w / q / 2, adv: 0, out, w2, h2 };
};
SG.glyph = (G, ch, o) => {
  if (o.svg) return icon(o.svg, o);
  o = opt(o); const key = keyOf(ch, o); if (cache.has(key)) return cache.get(key);
  const r = raw.get(key) || make(ch, o), gl = G.gl; raw.delete(key); let g = r;
  if (!r.blank && !o.flat) { const { out, hard, ...p } = r; g = { ...p, data: hard, tex: G.tex({ w: r.w2, h: r.h2, type: gl.FLOAT, data: out }), hex: G.tex({ w: r.tw, h: r.th, type: gl.FLOAT, data: hard }) }; }
  cache.set(key, g); return g;
};
// 做一個字，不碰顯示卡
const make = (ch, { size, weight, font, half, soft, cap, pen, flat, air }) => {
  const num = NUM[ch];
  const m = num ? null : SG.measure(ch, size, weight, font), k = cap / 100, side = num ? cap * .055 : 0, q = num && cap > 40 ? 4 : 4.4, pad = (num ? 0 : half) + size * .05 + 3, B = num ? [0, cap, num[0] * k, 0, num[0] * k + side * 2] : [m.actualBoundingBoxLeft, m.actualBoundingBoxAscent, m.actualBoundingBoxRight, m.actualBoundingBoxDescent, m.width];
  const L = B[0] + pad, T = B[1] + pad, pw = Math.max(1, L + B[2] + pad), ph = Math.max(1, T + B[3] + pad), w = Math.ceil(pw * q), h = Math.ceil(ph * q);
  cv.width = w; cv.height = h; cx.fillStyle = cx.strokeStyle = '#fff'; cx.textAlign = 'left'; cx.textBaseline = 'alphabetic';
  if (num) { cx.setTransform(q * k, 0, 0, q * k, L * q, (T - cap) * q); cx.beginPath(); cx.rect(0, 0, num[0], 100); cx.clip(); cx.beginPath(); cx.lineWidth = pen; cx.lineJoin = 'miter'; cx.miterLimit = 6; num[1](cx, pen, num[0]); cx.stroke(); }
  else { cx.setTransform(q, 0, 0, q, L * q, T * q); cx.font = `${weight} ${size}px ${font}`; cx.fillText(ch, 0, 0); }
  const px = cx.getImageData(0, 0, w, h).data, a = new Float32Array(w * h); let ink = 0; for (let i = 0; i < a.length; i++) ink = Math.max(ink, a[i] = px[i * 4 + 3] / 255);
  // 空白、或字型裡沒有墨的字：只佔位子，不做成玻璃
  if (ink < .02) return { ch, blank: true, adv: B[4] };
  const { out, hard, own, grow, w2, h2 } = SG.inflate(a, w, h, q, num ? 0 : half, soft, air, flat ? .10 : .42), g = { ch, w: w / q, h: h / q, ox: L - side, oy: T, adv: B[4], out, w2, h2 };
  return flat ? g : { ...g, bot: B[3], q, hard, tw: w, th: h, own, grow };
};
if (BG) { self.onmessage = e => { const [key, ch, o] = e.data; let r = null; try { r = make(ch, o); } catch (x) { } self.postMessage([key, r], r && r.out ? [r.out.buffer, ...(r.hard ? [r.hard.buffer] : [])] : []); }; return; }
// 背景做字：ready 問「這個字好了嗎」，沒有就排進去，回傳 false。開不了背景執行緒、或等太久，就回傳 true，讓主畫面自己做
const raw = new Map(), wait = new Map(); let pool = null, todo = [];
const feed = () => { for (const w of pool) while (w.n < 2 && todo.length) { if (wait.get(todo[todo.length - 1][0])?.later && (w !== pool[0] || w.n)) break; const j = todo.pop(); w.n++; w.postMessage(j); } };
const open = () => { pool = []; if (!SRC || typeof OffscreenCanvas === 'undefined') return; try { const n = clamp((navigator.hardwareConcurrency || 4) - 2, 1, 2); for (let i = 0; i < n; i++) { const w = new Worker(SRC); w.n = 0; w.onmessage = e => { const [k, r] = e.data; w.n--; wait.delete(k); if (r) { raw.set(k, r); if (raw.size > 500) raw.delete(raw.keys().next().value); } else shut(); if (pool) feed(); }; w.onerror = e => { e.preventDefault?.(); shut(); }; pool.push(w); } } catch (x) { shut(); } };
const shut = () => { for (const w of pool || []) w.terminate(); pool = []; todo = []; wait.clear(); };
SG.rest = () => { shut(); pool = null; raw.clear(); };
SG.ready = (ch, o, later) => { if (o.svg) return true; o = opt(o); const k = keyOf(ch, o); if (cache.has(k) || raw.has(k)) return true; if (!pool) open(); if (!pool.length) return true; const t = wait.get(k), now = performance.now(); if (t) { if (now - t.t < 4000) { if (t.later && !later) { t.later = false; t.t = now; const i = todo.indexOf(t.j); if (i >= 0) { todo.splice(i, 1); todo.push(t.j); } } return false; } if (later) return false; shut(); return true; }
  const j = [k, ch, o]; wait.set(k, { t: now, j, later: !!later }); if (later) todo.unshift(j); else todo.push(j); feed(); return false; };
// 一行字的每個字放哪裡。y 是基線。it.at：每個字的位置已經知道了（網頁排好的），[[字, 中間的 x, 基線 y], …]
SG.line = (G, it) => {
  if (it.at) return it.at.map(([c, x, y]) => { const g = SG.glyph(G, c, it); return { g, x: x - g.adv / 2 - g.ox, y: y - g.oy }; }).filter(r => !r.g.blank);
  const L = [...it.s].map(c => SG.glyph(G, c, it)), tr = it.track ?? 0; let W = 0; L.forEach((g, i) => W += g.adv + (i < L.length - 1 ? tr : 0)); let x = it.x - (it.align === 'center' ? W / 2 : it.align === 'right' ? W : 0);
  return L.map(g => { const r = { g, x: x - g.ox, y: it.y - g.oy }; x += g.adv + tr; return r; }).filter(r => !r.g.blank);
};
})();
