// 字的動作。平常每個字是一整塊硬玻璃：手指壓哪一邊，哪一邊就往後沉一點，放手立刻定住，形狀不會變。
// 只有換頁開頭那一下會變成水：這時每個字才換成一張小網子，節點之間像橡皮筋，邊軟邊往下垂。
(() => {
'use strict';
const SG = window.SG, { clamp, mix } = SG, CELL = 5, LEAN = .20;
class Word {
  constructor(G, it) { this.it = it; this.L = SG.line(G, it).map(({ g, x, y }, id) => ({ g, X: x, Y: y, id, vol: 1, tx: 0, ty: 0, vx: 0, vy: 0, gx: 0, gy: 0, low: lowest(g), mesh: null })); this.vol = 1; this.move = [0, 0, 1, 0]; }
  // 這一點離筆畫多遠（點，裡面是正的），和是哪個字
  at(x, y) { let b = -99, o = null; for (const q of this.L) { const { g } = q, u = (x - q.X) / g.w, v = (y - q.Y) / g.h; if (u < 0 || v < 0 || u >= 1 || v >= 1) continue; const d = g.data[((v * g.th | 0) * g.tw + (u * g.tw | 0)) * 4 + 3]; if (d > b) { b = d; o = q; } } return [b, o]; }
  // 手指壓在 (x,y)：離字的中心多遠，就往那邊歪多少
  press(q, x, y) { const { g } = q, a = Math.max(g.w, 30) * .5, b = Math.max(g.h, 30) * .5; let u = (x - q.X - g.w / 2) / a, v = (y - q.Y - g.h / 2) / b; const l = Math.hypot(u, v), k = LEAN * (1 - Math.exp(-l * 1.6)) / Math.max(l, .01); q.gx = u * k; q.gy = v * k; }
  free() { for (const q of this.L) q.gx = q.gy = 0; }
  reset() { this.free(); for (const q of this.L) { q.vol = 1; q.tx = q.ty = q.vx = q.vy = 0; q.mesh = null; } }
  // 剛好不會來回晃的彈簧：0.15 秒左右就定住。回傳有沒有在動
  step(dt) { let on = false; for (const q of this.L) { if (!(q.gx || q.gy || q.tx || q.ty || q.vx || q.vy)) continue; on = true; const w = 30, e = Math.exp(-w * dt), f = (x, v, g) => { const d = x - g, c = v + w * d; return [g + (d + c * dt) * e, (v - w * c * dt) * e]; }; [q.tx, q.vx] = f(q.tx, q.vx, q.gx); [q.ty, q.vy] = f(q.ty, q.vy, q.gy); if (!q.gx && !q.gy && Math.hypot(q.tx, q.ty) + Math.hypot(q.vx, q.vy) * .03 < 2e-4) q.tx = q.ty = q.vx = q.vy = 0; } return on; }
  // 化成水：soft 0 到 1，1 是軟到往下垂
  melt(dt, soft) {
    const N = Math.max(1, Math.ceil(dt * 240)), h = dt / N, home = 250 * (1 - .985 * soft), kel = 5600 * (1 - .75 * soft), damp = 5 + 10 * soft, kv = 34, gv = 1500 * soft * soft;
    for (const q of this.L) { const M = q.mesh || (q.mesh = lattice(q, this.it.size > 40 ? CELL : 6)), { nx, n, ux, uy, vx, vy, cx, cy, an } = M; for (let s = 0; s < N; s++) {
        for (let k = 0; k < n; k++) { const i = k % nx, x = ux[k], y = uy[k], p = vx[k], r = vy[k]; let ax = 0, ay = 0, bx = 0, by = 0, c, m; if (i) { m = k - 1; c = cx[m]; ax += c * (ux[m] - x); ay += c * (uy[m] - y); bx += c * (vx[m] - p); by += c * (vy[m] - r); } if (i < nx - 1) { m = k + 1; c = cx[k]; ax += c * (ux[m] - x); ay += c * (uy[m] - y); bx += c * (vx[m] - p); by += c * (vy[m] - r); } if (k >= nx) { m = k - nx; c = cy[m]; ax += c * (ux[m] - x); ay += c * (uy[m] - y); bx += c * (vx[m] - p); by += c * (vy[m] - r); } if (k < n - nx) { m = k + nx; c = cy[k]; ax += c * (ux[m] - x); ay += c * (uy[m] - y); bx += c * (vx[m] - p); by += c * (vy[m] - r); }
          const H = home * (.15 + 1.7 * an[k] * soft + (1 - soft)); vx[k] += (ax * kel + bx * kv - H * x - damp * p) * h; vy[k] += (ay * kel + by * kv - H * y - damp * r + gv * (1.15 - an[k])) * h; }
        for (let k = 0; k < n; k++) { ux[k] += vx[k] * h; uy[k] += vy[k] * h; } }
      for (let k = 0; k < n; k++) if (!(Math.abs(ux[k]) + Math.abs(uy[k]) < 900)) { for (const a of [ux, uy, vx, vy]) a.fill(0); break; } }
  }
}
SG.Word = Word;
// 字最低的那一點（圖裡面，點）：水滴從這裡掛下去
function lowest(g) { for (let y = g.th - 1; y > 0; y--) { let b = -1; for (let x = 0; x < g.tw; x++) if (g.data[(y * g.tw + x) * 4 + 3] > 0 && (b < 0 || Math.abs(x - g.tw / 2) < Math.abs(b - g.tw / 2))) b = x; if (b >= 0) return [b / g.q, y / g.q]; } return [g.w / 2, g.h]; }
function lattice(q, c) {
  const { g, id } = q, nx = Math.max(3, Math.round(g.w / c) + 1), ny = Math.max(3, Math.round(g.h / c) + 1), n = nx * ny, A = () => new Float32Array(n), M = { nx, ny, n, sx: g.w / (nx - 1), sy: g.h / (ny - 1), ux: A(), uy: A(), vx: A(), vy: A(), an: A(), cx: A(), cy: A() }, m = A();
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, tx = Math.min(g.tw - 1, Math.round(i / (nx - 1) * g.tw)), ty = Math.min(g.th - 1, Math.round(j / (ny - 1) * g.th)), d = g.data[(ty * g.tw + tx) * 4 + 3]; m[k] = clamp((d + c * .55) / (c * .6)); M.an[k] = .55 + .45 * Math.sin(i * 1.7 + id * 2.1 + j * .4) * Math.cos(j * .9 + id); }
  // 兩個節點連得多緊：字的地方緊，空的地方幾乎不連，所以每一筆自己垂
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (i < nx - 1) M.cx[k] = .04 + .96 * m[k] * m[k + 1]; if (j < ny - 1) M.cy[k] = .04 + .96 * m[k] * m[k + nx]; } return M;
}

// 把很多字畫進 F。硬的字一個四方形就夠；化成水的用網子，每個節點算出倒推矩陣，拉長的地方照體積守恆變細
SG.makeInkDraw = G => {
  const gl = G.gl, { quad, mesh, many } = SG.makeInk(G), vb = gl.createBuffer(), va = gl.createVertexArray(), ibs = new Map(); let buf = new Float32Array(4096 * 10);
  gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); [[0, 4, 0], [1, 4, 16], [2, 2, 32]].forEach(([i, n, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o); }); gl.bindVertexArray(G.vao);
  const index = (nx, ny) => { const key = nx + ',' + ny; if (ibs.has(key)) return ibs.get(key); const a = []; for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const k = j * nx + i; a.push(k, k + 1, k + nx, k + 1, k + nx + 1, k + nx); } const b = gl.createBuffer(); gl.bindVertexArray(va); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(a), gl.STATIC_DRAW); gl.bindVertexArray(G.vao); const r = { b, n: a.length }; ibs.set(key, r); return r; };
  // hard：1 是切磨過的玻璃，0 是水。rest：不管現在歪成怎樣、剩多少，畫原來的樣子。keep：不清掉原本的，直接加上去
  const draw = (target, words, hard = 1, rest = false, keep = false) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.f); if (!keep) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); const soft = [];
    G.use(quad, target); const u0 = G.unit;
    for (const J of words) for (const q of J.L) { const V = rest ? 1 : J.vol * q.vol; if (V <= .02) continue; if (q.mesh && !rest) { soft.push([J, q, V]); continue; }
      G.unit = u0; G.set(quad, { uG: { tex: q.g.tex }, uH: { tex: q.g.hex }, uBox: [q.X, q.Y, q.g.w, q.g.h], uTl: rest ? [0, 0, hard, V] : [q.tx, q.ty, hard, V], uMv: rest ? [0, 0, 1, 0] : J.move }); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    if (soft.length) { G.use(mesh, target); const u1 = G.unit; gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      for (const [J, q, V] of soft) { const { nx, ny, n, ux, uy, sx, sy } = q.mesh, { X, Y } = q; if (buf.length < n * 10) buf = new Float32Array(n * 10); let o = 0;
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, l = i ? k - 1 : k, r = i < nx - 1 ? k + 1 : k, t = j ? k - nx : k, b = j < ny - 1 ? k + nx : k, dx = 1 / ((r - l) * sx), dy = 1 / ((b - t) / nx * sy);
          const a = 1 + (ux[r] - ux[l]) * dx, c = (uy[r] - uy[l]) * dx, e = (ux[b] - ux[t]) * dy, f = 1 + (uy[b] - uy[t]) * dy, D0 = a * f - c * e, D = Math.max(D0, .2);
          // 倒推：現在的位置動一點，原來的位置動多少
          buf[o] = X + i * sx + ux[k]; buf[o + 1] = Y + j * sy + uy[k]; buf[o + 2] = i / (nx - 1); buf[o + 3] = j / (ny - 1); buf[o + 4] = f / D; buf[o + 5] = -e / D; buf[o + 6] = -c / D; buf[o + 7] = a / D; buf[o + 8] = V * SG.ss(.02, .34, D0); buf[o + 9] = 0; o += 10; }
        gl.bufferData(gl.ARRAY_BUFFER, buf.subarray(0, n * 10), gl.DYNAMIC_DRAW); const I = index(nx, ny); gl.bindVertexArray(va); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, I.b); G.unit = u1; G.set(mesh, { uG: { tex: q.g.tex }, uH: { tex: q.g.hex }, uTl: [0, 0, hard, V] }); gl.drawElements(gl.TRIANGLES, I.n, gl.UNSIGNED_SHORT, 0); } }
    gl.bindVertexArray(G.vao); gl.disable(gl.BLEND);
  };
  draw.many = many; return draw;
};

// 小字：一整頁的說明文字可能有兩三百個字，一個一個畫太慢。先把用到的字拼進一張大圖，再一次畫完。這種字不會動，也不會化成水
SG.makeType = (G, many) => {
  const gl = G.gl, N = 2048, P = many(), at = new Map(); let M = 2048, atlas = null, x = 1, y = 1, row = 0; const va = gl.createVertexArray(), vb = gl.createBuffer(); let room = 0;
  gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); [0, 1].forEach(i => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); }); gl.bindVertexArray(G.vao);
  return {
    // 一個字在大圖的哪裡（沒有就做一個）。裝不下回傳 null，要叫 reset 重來（第一次會把大圖加高一倍）
    get(ch, o) { const k = ch + '|' + o.size + '|' + o.weight + '|' + o.half; let r = at.get(k); if (r !== undefined) return r; const g = SG.glyph(G, ch, { ...o, flat: true }); if (g.blank) { at.set(k, r = { g }); return r; }
      if (!atlas) atlas = G.tex({ w: N, h: M }); if (x + g.w2 + 1 > N) { x = 1; y += row + 1; row = 0; } if (y + g.h2 + 1 > M) return null;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlas); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, g.w2, g.h2, gl.RGBA, gl.FLOAT, g.out); at.set(k, r = { g, uv: [x / N, y / M, g.w2 / N, g.h2 / M] }); g.out = null; x += g.w2 + 1; row = Math.max(row, g.h2); return r; },
    used: () => y / M,
    has: (ch, o) => at.has(ch + '|' + o.size + '|' + o.weight + '|' + o.half),
    reset() { if (M < 2048) { M = 2048; gl.deleteTexture(atlas); atlas = null; } at.clear(); SG.forget(); x = y = 1; row = 0; },
    // list：[左, 上, 寬, 高, u, v, du, dv] 一個接一個
    draw(o, list, n, vol = 1) { if (!n || vol <= .02) return; gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); if (room < list.length) { room = list.length; gl.bufferData(gl.ARRAY_BUFFER, room * 4, gl.DYNAMIC_DRAW); } gl.bufferSubData(gl.ARRAY_BUFFER, 0, list, 0, n * 8); G.use(P, o, { uG: { tex: atlas }, uTl: [0, 0, 0, vol] }); gl.bindVertexArray(va); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.disable(gl.BLEND); gl.bindVertexArray(G.vao); },
    use: () => [at.size, M, +((y + row) / M).toFixed(2)]
  };
};
})();
