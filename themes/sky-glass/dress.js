// 讓旅遊助理的畫面穿上玻璃。從工坊的 core/dress.js 改來的：量出每塊板子、每個字在哪，畫在最底下那張畫布上。
// 比工坊那份多的：圓環、換頁的水、太陽高度、圖示、面板裡面自己捲（超出面板的地方裁掉）、換內容時先留著舊畫面。
//
// const room = SG.dress(root, { box, w, sun });  root 是要裝飾的範圍（body），box 是放畫布的框（決定畫面多大）
// 沒人碰、也沒有東西在動的時候會休息：一秒只畫 30 次（清晨 15 次），而且只重算有變的那幾塊；一碰就在下一格醒來（quiet、frame、doze）
// room.on() / room.off()　打開／整個關掉　room.sky(w, [x, y])　天氣和太陽在哪　room.turn(done)　換頁的水　room.stop()　馬上結束換頁
// 屬性跟 SPEC.md 的「核心程式」一樣，另外：data-ring="0~1"（圓環剩多少，顏色看 data-tone）、data-line（這行數字照自己畫的間距排）、data-inner（在板子裡面自己捲的那一層）
(() => {
'use strict';
const SG = window.SG, { clamp, mix, ss, TAU } = SG, PI = Math.PI, still = matchMedia('(prefers-reduced-motion: reduce)');
const KIND = { plate: 0, pill: 1, slot: 2, tank: 3, crack: 4, frame: 5, line: 6 }, BEVEL = { plate: 9, pill: 5.5, slot: 5, tank: 8, crack: 8, frame: 7, line: 1 }, TURN = 3.2, HOLD = .9, NAP = 900, BEAT = [1000 / 30, 1000 / 30, 1000 / 15];
// 哪幾支程式只有某種天氣要用；換頁的水和化開的字開場用不到
const ONLY = { 'sky-m0': [0], 'sky-c0': [0], 'sky-puff': [0], 'sky-knead': [0], 'sky-cau': [0], 'sky-m1': [1], 'sky-c1': [1], 'sky-lit': [1], 'sky-m2': [2], 'sky-c2': [2], 'sky-peak': [2], 'sky-air': [0, 2], '霧底': [1, 2], '霧珠': [1], '霜': [2], '霜的起伏': [2] }, FLOW = /^水：|^化開/, need = (w, open, full) => P => (P.name === '開場' ? P === open && !full : P.name !== '畫面' || !!full) && !FLOW.test(P.name) && (!ONLY[P.name] || ONLY[P.name].includes(w));
SG.BIG = 30; SG.halfOf = (z, big = z >= SG.BIG) => big ? z * .0765 : z < 17 ? .20 + z * .046 : z * .058;
SG.dress = (root, opt) => {
  const box = opt.box;
  let cv = null, G, glass, sky, pane, type, film, FA, FB, on = false, ready = false, lost = false, raf = 0, last = 0, ver = 0, dirty = true, live = 0, k = 1, keepT = 0, based = false, stir, groups = [], turn = null, drawn = false, fade = 0, touched = 0, wetted = false, spare = false, O = { left: 0, top: 0 }, awake = 0, nap = 0, beat = 0, moving = true, skyT = 1, kept = null;
  const S = { w: opt.w || 0, b: 0, x: 0, going: false, t: 20, age: 9, beam: 1.2, swapped: false, sun: [...(opt.sun || SG.SUN[0])], to: [...(opt.sun || SG.SUN[0])], sunB: [0, 0], turn: -1, ink: [...SG.LEVEL.go], frac: 0, drip: 3, fog: 0, ice: 0, iceHold: 0, ring: { a: 0, v: 0, g: 0, half: .001, bub: [], next: .5 } };
  const f = { on: false, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0 }; let hold = null; const RN = SG.rnd(41);
  const springs = new WeakMap(), stateOf = el => { let s = springs.get(el); if (!s) springs.set(el, s = { s: 0, v: 0, to: 0, a: 0, av: 0 }); return s; };
  const now = () => performance.now();
  // 有人碰、有東西要變：馬上醒。more：至少再醒著幾毫秒
  const wake = (more = 0) => { awake = Math.max(awake, now() + more); if (nap) { clearTimeout(nap); nap = 0; raf = requestAnimationFrame(frame); } };

  /* ---------- 量：網頁排好的東西在哪 ---------- */
  const rectOf = (el, o) => { const r = el.getBoundingClientRect(); return { x: ((r.left + r.right) / 2 - o.left) / k, y: ((r.top + r.bottom) / 2 - o.top) / k, w: r.width / 2 / k, h: r.height / 2 / k }; };
  const shown = el => el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0;
  // 新內容的字還沒做好以前，先畫舊的那一份，不會閃一下空的
  const use = g => { if (g.done || !g.prev) return g; if (g.wait > HOLD) { g.prev = null; ver++; return g; } return g.prev; };
  const view = () => S.turn >= 0 && S.turn < .5 ? [...turn.from, ...groups.filter(g => g.layer > 0).map(use)] : groups.map(use);
  function measure() {
    dirty = false; ver++; const keepL = new Map(), idOf = L => L.it.size + '|' + L.it.half + '|' + (L.fit ? 1 : 0) + '|' + L.chars.map(c => c[0]).join(''); for (const g of groups) for (const L of g.lines) if (L.done) keepL.set(idOf(L), L); O = box.getBoundingClientRect(); const was = new Map(); for (const g of groups) { const v = use(g); v.prev = null; was.set(g.layer, v); } groups = [];
    for (const el of [...root.querySelectorAll('[data-layer]')].sort((a, b) => a.dataset.layer - b.dataset.layer)) { if (!shown(el) || el.closest('.xold')) continue; const o = el.getBoundingClientRect(), g = { el, layer: +el.dataset.layer, plates: [], tops: [], slabs: [], lines: [], rods: [], wires: [], x: (o.left - O.left) / k, y: (o.top - O.top) / k, done: false, prev: was.get(+el.dataset.layer), wait: 0 }; if (g.prev === g) g.prev = null; groups.push(g);
      const hostEl = 'inner' in el.dataset ? el.parentElement.closest('[data-layer]') : null; if (hostEl) { g.into = +hostEl.dataset.layer; g.hostEl = hostEl; }
      const mine = e => e.closest('[data-layer]') === el;
      for (const e of el.matches('[data-g]') ? [el, ...el.querySelectorAll('[data-g]')] : el.querySelectorAll('[data-g]')) { if (!mine(e) || !shown(e) || e.closest('[data-raw]')) continue; const kind = e.dataset.g, r = rectOf(e, o), st = stateOf(e); if (!r.w || !r.h && kind !== 'line') continue; r.el = e; r.st = st; if (kind === 'slab') { r.h = Math.max(r.h, 12); g.slabs.push(r); continue; }
        const up = e.parentElement.closest('[data-g]:not([data-g=slab])'), top = !!up && (el.contains(up) || !!hostEl && hostEl.contains(up)), ink = SG.LEVEL[e.dataset.ink]; Object.assign(r, { r: (parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0) / k, kind: KIND[kind], bevel: Math.min(BEVEL[kind], Math.max(3.2, r.h * .32)), lift: kind === 'pill' ? .16 : 0, seed: +e.dataset.seed || 3, rgb: ink || (kind === 'tank' ? SG.LEVEL.tight : kind === 'crack' ? SG.LEVEL.late : null), level: kind === 'tank' ? +(e.dataset.level ?? .25) : kind === 'crack' ? 1 : 0, hit: r.h < 24 ? [r.w * .80, -r.h * .35] : [r.w * .74, -r.h * .30] }); if (kind === 'line') r.h = 1.6; (top ? g.tops : g.plates).push(r); }
      // 字：一個字一個字量，所以換行、置中、縮字都由網頁決定。圖示也算一行（只有一個字）
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: n => n.nodeType === 3 ? NodeFilter.FILTER_ACCEPT : 'raw' in n.dataset || n !== el && n.dataset?.layer != null ? NodeFilter.FILTER_REJECT : n.localName === 'svg' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP }), rg = document.createRange();
      for (let n; n = walk.nextNode();) {
        if (n.nodeType === 1) { const r = rectOf(n, o); if (r.w < 3 || !shown(n)) continue; const own = n.closest('[data-g]'), ink = n.closest('[data-ink]'), z = Math.round(r.w * 2 * 2) / 2, it = { size: z, weight: 500, half: +Math.max(.8, SG.halfOf(Math.min(z, 21))).toFixed(3), soft: .22, svg: n }; g.lines.push({ it, icon: n.innerHTML, rgb: ink ? SG.LEVEL[ink.dataset.ink] : null, own, p: n, y0: r.y - r.h, y: r.y, h: r.h, x0: r.x - r.w, x1: r.x + r.w, chars: [[n.innerHTML, r.x, r.y]] }); continue; }
        const p = n.parentElement; if (!n.data.trim() || !mine(p) || p.closest('svg') || !shown(p)) continue;
        const c = getComputedStyle(p); if (c.visibility === 'hidden') continue; const size = parseFloat(c.fontSize) / k, z = Math.round(size * 2) / 2, inkEl = p.closest('[data-ink]'), rgb = inkEl ? SG.LEVEL[inkEl.dataset.ink] : null, own = p.closest('[data-g]'), cut = !!p.closest('s'), it = { size: z, weight: 500, half: +SG.halfOf(z, z >= (own ? 40 : SG.BIG) && !rgb).toFixed(3), font: SG.FONT, air: z * .026, soft: z < 20 ? .22 : .34 }, m = metrics(z), fit = p.closest('[data-line]'); let line = null, i = 0;
        for (const ch of n.data) { rg.setStart(n, i); i += ch.length; rg.setEnd(n, i); if (!ch.trim()) continue; const r = rg.getBoundingClientRect(); if (!r.width) continue; const x0 = (r.left - o.left) / k, x1 = (r.right - o.left) / k, y0 = (r.top - o.top) / k, h = r.height / k, base = y0 + h * m;
          if (!line || Math.abs(line.y0 - y0) > 3) { line = { it, rgb, own, p, cut, fit: !!fit, base, y0, y: y0 + h / 2, h: h / 2, x0, x1, chars: [] }; g.lines.push(line); } line.chars.push([ch, (x0 + x1) / 2, base]); line.x0 = Math.min(line.x0, x0); line.x1 = Math.max(line.x1, x1); } }
      for (const L of g.lines) { L.x = (L.x0 + L.x1) / 2; L.w = (L.x1 - L.x0) / 2; L.big = !L.icon && L.it.size >= (L.own ? 40 : SG.BIG) && !L.rgb; L.bare = !L.own || L.own.dataset.g === 'slab' || L.own.dataset.g === 'frame'; L.st = L.own && !(hostEl && L.own === hostEl) ? stateOf(L.own) : null; L.kind = L.own?.dataset.g; if (L.kind === 'frame') { const M = g.lines.filter(o => o.own === L.own), a = f => Math.min(...M.map(f)), b = f => Math.max(...M.map(f)), x0 = a(o => o.x0), x1 = b(o => o.x1), y0 = a(o => o.y - o.h), y1 = b(o => o.y + o.h); L.in = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: (x1 - x0) / 2, h: (y1 - y0) / 2 }; } if (L.cut) g.rods.push({ x: L.x, y: L.y + .5, w: L.w + 7, r: Math.max(.9, L.it.size * .05) }); }
      // 上一次就有的同一行字：直接搬過來用，不用重做
      for (const L of g.lines) { const w = keepL.get(idOf(L)); if (!w || w.big !== L.big || Math.abs(w.w - L.w) > .05) continue; const dx = L.x0 - w.x0, dy = L.y0 - w.y0; if (L.big) { if (Math.abs(dx) + Math.abs(dy) < .01 && !(turn && turn.from.some(t => t.lines.includes(w)))) { L.word = w.word; L.done = true; } } else { L.q = dx || dy ? w.q.map(q => q && [q[0] + dx, q[1] + dy, ...q.slice(2)]) : w.q; L.done = true; } }
      for (const e of el.querySelectorAll('[data-wire]')) { if (!mine(e) || !shown(e)) continue; const beads = [...(e.dataset.wire ? e.closest(e.dataset.wire) : e).querySelectorAll('[data-bead]')].filter(shown).map(b => { const r = rectOf(b, o); return { x: r.x, y: r.y, r: Math.min(r.w, r.h), rgb: b.dataset.bead ? b.dataset.bead.split(',').map(Number) : null, off: 'off' in b.dataset, el: b }; }), w = rectOf(e, o), tall = w.h > w.w, a = beads.filter(b => !b.off); if (!a.length) continue; const c = tall ? w.x : w.y; g.wires.push(tall ? { a: [c, w.y - w.h], b: [c, w.y + w.h], beads } : { a: [w.x - w.w, c], b: [w.x + w.w, c], beads }); }
      const d = el.querySelector('[data-ring]'); if (d && mine(d) && shown(d)) { const r = rectOf(d, o), w = r.w * .0665; g.ring = { x: r.x, y: r.y, R: r.w - w * 1.35, w, frac: +d.dataset.ring || 0, ink: d.dataset.tone || 'go' }; } }
  }
  // 元件自己在動（透鏡滑到另一格）：只量板子和按鈕，字不用重做
  const nudge = () => { for (const g of groups) { if (!g.el.isConnected) continue; const o = g.el.getBoundingClientRect(); for (const p of [...g.plates, ...g.tops, ...g.slabs]) { const r = rectOf(p.el, o); if (Math.abs(r.x - p.x) + Math.abs(r.y - p.y) > .01) { p.x = r.x; p.y = r.y; ver++; } } for (const w of g.wires) for (const b of w.beads) { const r = rectOf(b.el, o); if (Math.abs(r.x - b.x) + Math.abs(r.y - b.y) > .01) { b.x = r.x; b.y = r.y; ver++; } } } };
  const mets = new Map(), metrics = z => { let m = mets.get(z); if (!m) { const q = SG.measure('國', z * 4, 500, SG.FONT); m = q.fontBoundingBoxAscent / (q.fontBoundingBoxAscent + q.fontBoundingBoxDescent) || .8; mets.set(z, m); } return m; };
  // 還沒做好的字，一格做一點（每格最多 ms 毫秒）。回傳是不是都好了
  function bake(ms) {
    const t0 = now(); let all = true;
    for (const g of groups) { if (g.done) continue; let ok = true; for (const L of g.lines) { if (L.done) continue;
      if (L.big) { const cap = L.it.size * .76, it = L.fit ? { ...L.it, half: undefined, s: L.chars.map(c => c[0]).join(''), x: L.x, y: L.base, soft: .5, cap: L.it.size * .78, pen: 23.5, track: -.5, align: 'center' } : { ...L.it, at: L.chars, soft: .3, cap, pen: L.it.size >= 60 ? 23.5 : 18.5 };
        if (L.chars.filter(c => !SG.ready(c[0], it)).length) { ok = false; continue; } L.word = new SG.Word(G, it); L.done = true; }
      else { L.q ||= []; if (L.chars.slice(L.q.length).filter(c => !type.has(c[0], L.it) && !SG.ready(c[0], { ...L.it, flat: true })).length) { ok = false; continue; }
        while (L.q.length < L.chars.length) { const [ch, x, y] = L.chars[L.q.length], r = type.get(ch, L.it); if (!r) { warm = []; type.reset(); for (const h of [...groups, ...(turn ? turn.from : [])]) { h.done = false; h.prev = null; for (const l of h.lines) if (!l.big) { l.q = null; l.done = false; } } return false; } L.q.push(r.g.blank ? null : [x - r.g.adv / 2 - r.g.ox, y - r.g.oy, r.g.w, r.g.h, ...r.uv]); if (now() - t0 > ms) { ver++; return false; } } L.done = true; }
      ver++; if (now() - t0 > ms) return false; } if (!ok) { all = false; continue; } g.done = true; g.prev = null; ver++; }
    return all;
  }

  /* ---------- 換頁的水（跟試用版一樣的時間表） ---------- */
  const placeX = (w, g) => { if (g.x !== (w.gx || 0)) { for (const q of w.L) q.X += g.x - (w.gx || 0); w.gx = g.x; } }, words = gs => gs.flatMap(g => g.lines.filter(l => l.word).map(l => [l.word, g]));
  const ringAt = g => g && g.ring ? [g.ring.x + g.x, g.ring.y + g.y, g.ring.R, g.ring.w] : null, page = () => S.turn >= 0 && S.turn < .5 ? turn.from[0] : groups.find(g => g.layer === 0);
  function begin() {
    turn.wait = false;
    const to = groups.filter(g => g.layer === 0), shot = (F, gs, keep) => { const W = words(gs); for (const [w, g] of W) { placeX(w, g); for (const q of w.L) q.Y += g.y; } glass.ink(F, W.map(a => a[0]), 0, true); glass.solids(F, { ring: ringAt(gs[0]) }, 0, 0); if (!keep) for (const [w, g] of W) for (const q of w.L) q.Y -= g.y; };
    for (const g of turn.from) g.flat = true; shot(FA, turn.from, true); shot(FB, to, false); S.seed = ((S.seed || 1) * 1.7 + 1.3) % 97; S.lvl = S.ring.half; S.wiped = false; for (const [w] of words(to)) w.vol = 0; film.begin({ seed: S.seed, from: FA, to: FB });
  }
  function finish(quiet) { if (S.turn < 0) return; const t = turn, left = quiet || t.wait ? [] : film.left() || []; S.turn = -1; turn = null; for (const [w] of words(groups)) { w.vol = 1; w.reset(); } if (!t.wait) { S.age = 0; if (!S.wiped) wash(); for (const d of left) pane.drop(d.x, d.y, d.r, {}); } ver++; if (S.later) { const l = S.later; S.later = null; setSky(...l); } if (!quiet) t.done?.(); }
  const wash = () => { S.wiped = true; pane.clear(); if (S.w === 1) pane.wet(); S.ring.bub = []; };
  const hard = () => S.turn < 0 || turn.wait ? 1 : S.turn < .5 ? 1 - ss(0, .11, S.turn) : ss(.90, .985, S.turn);

  /* ---------- 每一格 ---------- */
  // 那種天氣還沒準備好：先記著，趕工做完再換
  const can = w => glass.full && sky.has(w) && pane.has(w), SUNS = [[.20, .80], [0, 0], [.10, -.02]];
  function setSky(w, sun) { wake(); if (S.turn >= 0 && w !== S.w) { S.later = [w, sun]; return; } if (S.turn < 0) S.later = null; if (on && ready && !S.going && w !== S.w && !can(w)) { S.later = [w, [...sun]]; return; } if (S.going ? w === S.b : w === S.w) { (S.going ? S.sunB : S.to).splice(0, 2, ...sun); return; } if (S.going) { S.w = S.b; S.sun = [...S.sunB]; S.going = false; S.x = 0; } if (!on || !ready) { S.w = w; S.sun = [...sun]; S.to = [...sun]; return; } S.b = w; S.sunB = [...sun]; S.x = 0; S.going = true; S.swapped = false; }
  // quick：睡著的時候中間插進來的一格，只有水珠在動，天空不用
  function tick(dt, quick) {
    const v0 = ver; let slid = false; S.t += dt; S.age += dt; G.time = S.t % 3600; G.dt = dt; S.beam = (S.beam + dt * .85) % TAU; if (dirty) measure(); if (live) { nudge(); if (now() > live) live = 0; }
    if (S.turn >= 0) { if (turn.wait) { if (groups.every(g => g.done || g.layer > 0) || now() > turn.t0 + 900) begin(); } else { S.turn += dt / TURN; if (S.turn >= .5 && !S.wiped) wash(); else if (!S.wiped && S.w === 1) pane.brew((S.turn - .06) / .40); if (S.turn >= 1) finish(); } }
    const T = S.turn, tn = T >= 0 && !turn.wait, V = view();
    // 捲到哪、面板滑到哪：每一層自己的位置
    const r0 = box.getBoundingClientRect(); for (const g of groups) if (!g.done) g.wait += dt; for (const g of V) { if (g.el.isConnected && !g.flat) { const r = g.el.getBoundingClientRect(), x = (r.left - r0.left) / k, y = (r.top - r0.top) / k; if (x !== g.x || y !== g.y) { g.x = x; g.y = y; slid = true; } if (g.hostEl) { const h = g.hostEl.getBoundingClientRect(); g.clip = [(h.top - r0.top) / k + 5, (h.bottom - r0.top) / k - 5]; } } for (const o of [...g.slabs, ...g.plates, ...g.tops]) { const s = o.st, was = s.s + s.a; SG.spring(s, s.to, o.kind === undefined ? 1300 : 900, o.kind === undefined ? 72 : 60, dt); if (o.kind === 3) { for (let i = 0, n = SG.steps(dt), h = dt / n; i < n; i++) { s.av += (-s.a * 70 - s.av * 2.4) * h; s.a += s.av * h; } if (Math.abs(s.a) < 2e-4 && Math.abs(s.av) < 2e-3) s.a = s.av = 0; } if (s.s + s.a !== was) ver++; } if (!tn) for (const l of g.lines) if (l.word && l.word.step(dt)) ver++; }
    if (S.going) { S.x += dt / (still.matches ? .5 : 1.1); if (S.x >= .5 && !S.swapped) { S.swapped = true; pane.clear(); if (S.b === 1) pane.wet(); } else if (!S.swapped && S.b === 1) pane.brew(S.x / .46); if (S.x >= 1) { S.w = S.b; S.sun = [...S.sunB]; S.to = [...S.sunB]; S.x = 0; S.going = false; S.age = .5; } }
    { const q = 1 - Math.exp(-dt * 7); S.sun = S.sun.map((v, i) => Math.abs(S.to[i] - v) < 1e-4 ? S.to[i] : v + (S.to[i] - v) * q); }
    const a = S.w, b = S.b, X = S.going ? ss(0, 1, S.x) : 0, nw = S.swapped && S.going ? b : a, melt = 1 - .94 * ss(.10, .40, S.sun[1]); S.X = X;
    S.fog = tn ? (a === 1 && T < .5 ? 1 - ss(.10, .40, T) : 0) : S.going ? (S.swapped ? 0 : a === 1 ? 1 - ss(0, .5, S.x) : 0) : a === 1 ? ss(.5, 3.6, S.age) : 0;
    S.ice = tn ? (a === 2 && T < .5 ? S.iceHold * (1 - ss(.08, .40, T)) : 0) : S.going ? (S.swapped ? 0 : a === 2 ? (1 - ss(0, .5, S.x)) * melt : 0) : a === 2 ? ss(.5, 5, S.age) * melt : 0; if (!tn) S.iceHold = S.ice;
    f.vx += ((f.x - f.px) / dt - f.vx) * .4; f.vy += ((f.y - f.py) / dt - f.vy) * .4; ring(dt, tn, T); if (tn) letters(dt, T); drip(dt, tn);
    pane.step(dt, { w: nw, fog: S.fog, ice: S.ice, sun: S.going && S.swapped ? S.sunB : S.sun, finger: { on: f.on && !S.going && !tn, x: f.x, y: f.y, px: f.px, py: f.py, vx: f.vx, vy: f.vy }, still: S.going || tn, spare });
    // 天空一秒 30 次就夠（換天氣、太陽在動的時候 60 次），畫面一秒幾格都一樣
    skyT += dt; if (!quick && skyT > (sky.rest && !S.going && S.sun[1] === S.to[1] && S.sun[0] === S.to[0] ? .029 : .0125)) { sky.step(skyT, { a, b, x: X, t: S.t, sunA: S.sun, sunB: S.sunB, moon: SG.MOON, beam: S.beam, stir: { tex: stir.t }, turn: S.going, busy: S.sun[1] !== S.to[1], spare, pan: veiled(V), hand: now() - awake < 250, flood: tn }); skyT = 0; } f.px = f.x; f.py = f.y;
    // 雨滴和水珠不要停在字上
    if ((keepT -= dt) < 0) { keepT = .25; const L = []; for (const g of V) { for (const o of g.lines) { const y = o.y + g.y; if (y > -20 && y < G.H + 20) L.push([o.x0 + g.x, y - o.h * .8, o.x1 + g.x, y + o.h * .8]); } for (const o of g.slabs) L.push([o.x - o.w + g.x, o.y - o.h + g.y, o.x + o.w + g.x, o.y + o.h + g.y]); } pane.keep = L; }
    moving = slid || ver !== v0 || Math.abs(S.ring.v) > .06 || S.ring.go > .0008;
  }
  // 圓環裡的水：甩得動、有氣泡；剩多少和顏色照 app 給的慢慢過去
  function ring(dt, tn, T) {
    const R = S.ring, p = page(), g0 = p && p.ring; if (!g0) { R.half = .001; R.go = 0; return; } const col = SG.LEVEL[g0.ink] || SG.LEVEL.go, e = 1 - Math.exp(-dt * (tn && T >= .5 ? 40 : 6)); S.ink = S.ink.map((v, i) => v + (col[i] - v) * e);
    const want = clamp(PI * g0.frac, .001, PI - .02); R.half = tn ? (T < .5 ? mix(S.lvl, 0, ss(.12, .44, T)) : want * ss(.70, .985, T)) : still.matches ? want : R.half + (want - R.half) * (1 - Math.exp(-dt * 9)); R.half = clamp(R.half, .001, PI - .02); R.go = tn ? 1 : Math.abs(want - R.half) + Math.abs(col[0] - S.ink[0]) + Math.abs(col[1] - S.ink[1]);
    let g = 9.5 * Math.sin(Math.max(R.half, .25)) / Math.max(R.half, .25); const cx = g0.x + p.x, cy = g0.y + p.y; if (f.on && f.ring != null) { const a = Math.atan2(f.x - cx, f.y - cy); let d = a - f.ring; d = Math.atan2(Math.sin(d), Math.cos(d)); f.ring = a; R.v += (clamp(d / dt, -14, 14) * .9 - R.v) * (1 - Math.exp(-dt * 16)); g *= .5; }
    if (still.matches) { R.a = R.v = R.g = 0; R.bub = []; return; }
    for (let i = 0, n = SG.steps(dt), h = dt / n; i < n; i++) { R.v += (-g * 1.9 * Math.sin(R.a) - R.v * .75 + .035 * Math.sin(S.t * .8)) * h; R.v = clamp(R.v, -15, 15); R.a += R.v * h; } if (R.a > PI) R.a -= TAU; if (R.a < -PI) R.a += TAU; R.g += (clamp(R.v * .16, -.9, .9) - R.g) * (1 - Math.exp(-dt * 11));
    R.next -= dt * (1 + Math.abs(R.v) * 6) * clamp(R.half * 1.6); if (R.next < 0) { R.next = .7 + RN() * 1.6; if (R.bub.length < 8) R.bub.push({ a: R.a + (RN() - .5) * R.half * 1.5, u: .3 + .3 * RN(), r: .3, R: 1 + RN() ** 2 * 2.6, s: RN() * 9 }); }
    for (const b of R.bub) { b.r += (b.R - b.r) * Math.min(1, dt * 2.4); const up = Math.sin(b.a); b.a += (R.v * .75 + (up + .16 * Math.sign(up || 1)) * (.07 + .055 * b.R)) * dt; b.u += (-.42 * Math.cos(b.a) + .10 * Math.sin(S.t * 2.1 + b.s) - b.u) * dt * 1.8; if (Math.abs(b.a - R.a) > R.half - .03) b.R = 0; } R.bub = R.bub.filter(b => b.R > 0);
  }
  function letters(dt, T) {
    if (T < .52) for (const [J] of words(turn.from)) { J.melt(dt, ss(0, .16, T)); for (const q of J.L) { const cx = q.X + q.g.w / 2, fr = film.front(cx, T) - q.Y - q.g.h * .35, M = q.mesh; q.vol = 1 - ss(0, 46, fr); if (M && fr > -30 && T < .5) for (let i = 0; i < M.n; i++) M.vy[i] += 900 * dt * ss(-30, 20, fr); } }
    for (const [J] of words(groups)) J.vol = ss(.86, .975, T);
  }
  // 沒人碰的時候，大字底下慢慢凝出一滴，掉下去
  function drip(dt, tn) {
    S.drip -= dt; const p = page(); if (S.drip < 0) { S.drip = 5 + RN() * 4; const W = p && !tn && !still.matches && groups.length < 3 ? p.lines.filter(l => l.word && !l.own && l.y + p.y > 0) : []; if (W.length) { const J = W[Math.floor(RN() * W.length)].word, q = J.L[Math.floor(RN() * J.L.length)]; if (q) { const bx = q.X + q.low[0], by = q.Y + q.low[1] - .4; S.hang = pane.drop(bx, by + p.y, .8, { hang: true }) || null; if (S.hang) Object.assign(S.hang, { bx, by, p, to: J.it.size > 60 ? 5.4 : 3.4 }); } } }
    const d = S.hang; if (d) { if (tn || !pane.drops.includes(d)) S.hang = null; else { d.r += (d.to * 1.06 - d.r) * (1 - Math.exp(-dt * .8)); d.x = d.bx; d.y = d.by + d.p.y + d.r * .62; if (d.r > d.to || d.p !== p) { d.hang = false; d.run = true; d.r *= 1.12; d.vy = 30; S.hang = null; } } }
  }
  // 海前面那塊最大的磨砂板：後面本來就是糊的，海兩格畫一次就好。[左, 上, 右, 下]，沒有就回傳 null
  function veiled(V) { let best = null, most = 6000; const T = G.H * .70 - 1; for (const g of V) for (const o of g.plates) { if (o.kind) continue; const q = [Math.max(0, o.x - o.w + g.x + 14), Math.max(T, o.y - o.h + g.y + 14), Math.min(390, o.x + o.w + g.x - 14), Math.min(G.H, o.y + o.h + g.y - 14)], a = Math.max(0, q[2] - q[0]) * (q[3] - q[1]); if (a > most) { most = a; best = q; } } return best; }
  // 按下去往下沉：字跟著它自己的那一塊
  const sink = (st, kind) => !st ? 0 : kind === 'slab' || kind === 'pill' ? st.s * 2.2 : kind === 'slot' ? 0 : st.s * 1.2;
  let buf = new Float32Array(8 * 256);
  // 面板裡自己捲的東西：超出面板上下緣的地方裁掉
  const crop = (o, c) => { if (!c) return o; const t = Math.max(o.y - o.h, c[0]), b = Math.min(o.y + o.h, c[1]), h = (b - t) / 2; return h < 3 && o.kind !== 6 || h < .5 ? null : h === o.h ? o : { ...o, y: (t + b) / 2, h, r: Math.min(o.r ?? 99, h) }; };
  function layerOf(g) {
    const low = -24, high = G.H + 24, c = g.clip, seen = o => o.y + g.y + o.h > low && o.y + g.y - o.h < high && (!c || o.y + g.y + o.h > c[0] && o.y + g.y - o.h < c[1]), cut = a => c ? a.map(o => crop(o, c)).filter(Boolean) : a, tn = S.turn >= 0 && !turn.wait, vol = tn && !g.layer && S.turn >= .5 ? ss(.84, .97, S.turn) : 1;
    const plates = cut(g.plates.filter(seen).map(o => dressed(o, g))), tops = cut(g.tops.filter(seen).map(o => dressed(o, g))), slabs = cut(g.slabs.filter(seen).map(o => ({ x: o.x + g.x, y: o.y + g.y, w: o.w, h: o.h, s: o.st.s }))), lines = g.lines.filter(o => o.q || o.word).filter(seen);
    const big = lines.filter(o => o.big).map(o => { const w = o.word; if (g.flat) { w.move = [0, 0, 1, 0]; return w; } w.move = [0, 0, 1, g.y + sink(o.st, o.kind)]; placeX(w, g); return w; }), small = lines.filter(o => !o.big), bare = o => o.bare || slabs.some(b => Math.abs(o.x + g.x - b.x) < b.w && Math.abs(o.y + g.y - b.y) < b.h);
    return { layer: g.layer, into: g.into, plates, tops, slabs, big, texts: cut(small.map(o => ({ x: o.x + g.x, y: o.y + g.y + sink(o.st, o.kind), w: o.w + (bare(o) ? 9 : 6), h: o.h * .92 + (bare(o) ? 6 : 0) + (o.cut ? 1 : 0), ...(o.in ? { at: [o.in.x + g.x, o.in.y + g.y], area: [o.in.w, o.in.h], who: o.own } : { wide: Math.min(44, o.w * .6), who: o.p }), rgb: o.rgb, dim: o.kind === 'slot', bare: bare(o) ? o.kind === 'slab' || !o.bare ? 1 : 2 : 0 }))), rods: g.rods.map(o => ({ ...o, x: o.x + g.x, y: o.y + g.y })).filter(o => o.y > -20 && o.y < G.H + 20 && (!c || o.y > c[0] && o.y < c[1])),
      wires: g.wires.map(w => ({ ...w, a: [w.a[0] + g.x, w.a[1] + g.y], b: [w.b[0] + g.x, w.b[1] + g.y], beads: w.beads.map(b => ({ ...b, x: b.x + g.x, y: b.y + g.y })).filter(b => b.y > (c ? c[0] + 6 : -30) && b.y < (c ? c[1] - 6 : G.H + 30)) })).filter(w => w.b[1] > (c ? c[0] : -30) && w.a[1] < (c ? c[1] : G.H + 30)).map(w => c && w.a[0] === w.b[0] ? { ...w, a: [w.a[0], Math.max(w.a[1], c[0])], b: [w.b[0], Math.min(w.b[1], c[1])] } : w),
      type: [o => { let n = 0; for (const l of small) for (const q of l.q) if (q) n++; if (buf.length < n * 8) buf = new Float32Array(n * 8 + 512); let i = 0; n = 0; for (const l of small) { const d = sink(l.st, l.kind) + g.y; for (const q of l.q) if (q) { let y = q[1] + d, h = q[3], v = q[5], dv = q[7]; if (c) { const t = Math.max(y, c[0]), b = Math.min(y + h, c[1]); if (b <= t) continue; v += (t - y) / h * dv; dv *= (b - t) / h; y = t; h = b - t; } buf[i] = q[0] + g.x; buf[i + 1] = y; buf[i + 2] = q[2]; buf[i + 3] = h; buf[i + 4] = q[4]; buf[i + 5] = v; buf[i + 6] = q[6]; buf[i + 7] = dv; i += 8; n++; } } type.draw(o, buf, n, vol); }] };
  }
  const dressed = (o, g) => ({ ...o, x: o.x + g.x, y: o.y + g.y + (o.kind === 1 ? o.st.s * 2.2 : o.kind === 2 || o.kind === 6 ? 0 : o.st.s * 1.2), dy: g.y, level: o.kind === 4 ? 1 + o.st.s * .5 : o.level, slope: o.st.a });
  function render() {
    const T = S.turn, tn = T >= 0 && !turn.wait, V = view(), L = []; for (const g of V) { const l = layerOf(g), h = l.into != null && L.find(o => o.layer === l.into); if (h) { for (const n of ['plates', 'tops', 'slabs', 'big', 'texts', 'rods', 'wires', 'type']) h[n === 'plates' ? 'tops' : n].push(...l[n]); } else L.push(l); }
    L.forEach((l, i) => { const F = l.type; l.type = o => { for (const d of F) d(o); }; l.wipe = i ? l.plates.filter(p => p.kind !== 5) : []; });
    const p = page(), rg = ringAt(p), hd = hard();
    glass.draw({ key: tn ? null : [ver, G.H, ...V.map(g => g.x.toFixed(2) + ',' + g.y.toFixed(2) + (g.clip || ''))].join('|'), layers: kept = L, ring: rg, hard: hd, grow: tn ? (T < .46 ? 1 : ss(.76, .92, T)) : 1, drops: pane }); glass.table(L); look(0, p, rg, hd, T, tn);
  }
  // 光、天空、液體都給玻璃，算出最後的畫面。part：只算哪幾塊（0 是照平常整張）
  function look(part, p, rg, hd, T, tn, quick) {
    const X = S.X || 0, late = S.going && X > .5, la = sky.light(S.w, S.sun, S.beam), lb = S.going ? sky.light(S.b, S.sunB, S.beam) : la, is = n => mix(+(S.w === n), +((S.going ? S.b : S.w) === n), X), amb = la.amb.map((v, i) => mix(v, lb.amb[i], X)), melted = tn ? (T < .5 ? 1 - ss(.02, .20, T) : ss(.70, .92, T)) : 1, night = is(1) * melted, dawn = is(2) * melted * (1 - ss(.1, .35, late ? S.sunB[1] : S.sun[1])); if (!part) glass.apart(is(1) > 0 || tn ? pane : null); if (tn) film.draw(T, glass.F, G.dt);
    if (sky.fresh || !based) { pane.base(sky.V); based = true; sky.fresh = false; }
    const R = S.ring, gl_ = Math.hypot(R.g, 1), dusk = is(0) * (1 - ss(.10, .24, amb[0] * .25 + amb[1] * .6 + amb[2] * .15));
    glass.paint({ quick, light: { at: late ? lb.at : la.at, c: la.c.map((v, i) => mix(v, lb.c[i], X)), amb }, sky, pane, cover: tn ? film.cover : null, water: tn ? 1 - ss(.86, .99, T) : 0, night, dawn, dusk, fog: S.fog, hard: hd, ink: S.ink, ring: rg, liquid: [R.a, R.half, is(1) * (tn ? T < .5 ? .20 : .16 + .84 * ss(.60, .90, T) : 1), 0], lean: [-R.g / gl_, 1 / gl_], bubbles: rg ? R.bub.map(b => { const l = rg[2] + b.u * rg[3]; return [rg[0] + Math.sin(b.a) * l, rg[1] + Math.cos(b.a) * l, b.r * Math.min(1, rg[3] / 11.5), 0]; }) : null }, part);
  }
  // 睡著的時候畫一格。版面和字都跟上一格一樣，只看天空這次重畫了哪裡、哪幾顆水珠動了、圓環裡的氣泡
  function doze(dt, big) {
    tick(dt, !big); if (dirty || moving) { awake = now(); return render(); }
    const p = page(), rg = ringAt(p), H = G.H, R = [], q = pane.moved(!glass.kept), grow = (o, m) => [o[0] - m, o[1] - m, o[2] + m, o[3] + m]; let all = !glass.kept;
    if (q.length || all) glass.touch(all ? [0, 0, 390, H] : grow(q.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]), 1), { layers: kept, ring: rg, drops: pane, fd: S.w === 1 });
    for (const o of q) R.push(grow(o, 9)); if (rg) for (const b of S.ring.bub) { const l = rg[2] + b.u * rg[3], x = rg[0] + Math.sin(b.a) * l, y = rg[1] + Math.cos(b.a) * l; R.push([x - 8, y - 8, x + 8, y + 8]); }
    if (big) { const { v, e } = sky.did; if (v === 1 || e) all = true; else for (const [a, b, c, d] of v || []) R.push([a * 390, (1 - d) * H, c * 390, (1 - b) * H]); }
    if (all || R.length) look(all ? 1 : R, p, rg, 1, -1, false, !big);
  }

  /* ---------- 手指 ---------- */
  const at = e => { const r = box.getBoundingClientRect(); return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; }, target = e => e.target.closest?.('[data-g]:not([data-g=plate]):not([data-g=line]):not([data-g=slot]),:is(button,a)[data-g=plate]');
  function down(e) {
    touched = now(); wake(); if (!on || !e.target.closest || S.turn >= 0) return; const b = target(e), kind = b?.dataset.g, [x, y] = at(e); if (b && !b.disabled) { hold = stateOf(b); hold.to = 1; if (kind === 'tank' && !still.matches) hold.av += (x - rectOf(b, O).x > 0 ? 1 : -1) * 1.1; } if (b && kind !== 'frame' || e.target.closest('input,textarea,select,[data-raw]')) return;
    const p = groups.find(g => g.layer === 0), top = e.target.closest('[data-layer]'); if (p && p.done && (!top || top === p.el)) { const r = p.ring; if (r && Math.abs(Math.hypot(x - r.x - p.x, y - r.y - p.y) - r.R) < 24) { f.on = true; f.ring = Math.atan2(x - r.x - p.x, y - r.y - p.y); f.quiet = true; Object.assign(f, { x, y, px: x, py: y }); return; }
      for (const l of p.lines) if (l.word) { const [d, q] = l.word.at(x, y - p.y); if (d > -5) { f.J = [l.word, q, p]; l.word.press(q, x, y - p.y); return; } } }
    Object.assign(f, { on: true, ring: null, x, y, px: x, py: y, vx: 0, vy: 0 });
  }
  const drag = e => { touched = now(); wake(); if (f.on) [f.x, f.y] = at(e); else if (f.J) { const [x, y] = at(e); f.J[0].press(f.J[1], x, y - f.J[2].y); } }, up = () => { touched = now(); wake(); f.on = false; f.ring = null; if (f.J) { f.J[0].free(); f.J = null; } if (hold) { hold.to = 0; hold = null; } };
  const mouse = fn => e => { if (e.pointerType !== 'touch') fn(e); }, touch = fn => e => fn({ target: e.target, clientX: e.touches[0]?.clientX, clientY: e.touches[0]?.clientY });
  const EV = [['pointerdown', mouse(down)], ['pointermove', mouse(drag)], ['pointerup', mouse(up)], ['pointercancel', mouse(up)], ['touchstart', touch(down)], ['touchmove', touch(drag)], ['touchend', up], ['touchcancel', up], ['transitionend', () => { live = Math.max(live, now() + 60); wake(); }], ['animationend', () => { dirty = true; wake(); }], ['scroll', () => wake()], ['transitionrun', () => wake(400)], ['animationstart', () => wake(400)], ['input', () => wake()], ['wheel', () => wake()]];

  /* ---------- 開、關 ---------- */
  function size() { const r = box.getBoundingClientRect(); if (!r.width || !r.height) return; const H = r.height * 390 / r.width; k = r.width / 390; const z = Math.min(2.2, Math.max(2, Math.min(devicePixelRatio || 1, 3) * k * .72)), w = Math.round(390 * z), h = Math.round(H * z); if (cv.width === w && cv.height === h) return; if (S.turn >= 0) finish(); cv.width = w; cv.height = h; G.K = z; G.H = H; glass.size(); G.free(FA); G.free(FB); FA = FB = null; if (spare) spare = false; film.resize?.(); pane.resize?.(); sky.resize?.(); based = false; dirty = true; }
  let warm = [];
  const fail = e => { console.error(e); api.off(); opt.changed?.(false); };
  // 開場：網頁照常能用，這裡一格只做一小段。先是現在這種天氣和眼前這一頁的字，全部好了才亮出來
  function prep() {
    try {
      const w = S.w; if (dirty || !groups.length) measure(); { const ks = new Set([1, 2, 6]); for (const g of groups) for (const o of [...g.plates, ...g.tops]) if (o.kind) ks.add(o.kind); glass.open(w, [...ks].sort()); } const left = G.pump(need(w, glass.pOpen, /* 編的時候畫面會停的手機：亮出來以後就不能再編大的，先編好完整版 */ G.slow || glass.full)), inked = bake(4); if (!G.idle()) return;
      let a = 1, n = 0; const t0 = now(); while (a === 1 && n < G.burst && now() - t0 < 5) { a = sky.prep(w, S.sun); n++; } if (n > 1 || a === 1) return G.fence(); if (!pane.prep(w) || a !== 2 || left || !inked) return;
      if (!drawn) { drawn = true; if (w === 1 && !wetted) { wetted = true; pane.wet(); } tick(1 / 60); render(); return G.fence(60); }
      ready = true; last = now();
    } catch (e) { fail(e); }
  }
  // 亮出來以後，沒人在碰的時候才把其他的一件一件做好：換頁的水、另外兩種天空，最後是其他頁的字。有人選了還沒好的天氣就先趕那一種
  function chores() {
    if (S.turn >= 0 || S.going) return; const l = S.later; if (l && can(l[0])) { S.later = null; setSky(...l); return; } if (spare && !l || !l && now() - touched < 700 || !G.busy && !G.idle()) return;
    try {
      if (!glass.full) { G.pump(P => P.name === '畫面', 1); return; }
      if (!l) { if (G.pump(P => FLOW.test(P.name), 1, 90)) return; if (!FA) { FA = G.target(cv.width, cv.height); FB = G.target(cv.width, cv.height); film.begin({ seed: 1, from: G.blank, to: G.blank }); film.draw(.07, FB, 1 / 60); return G.fence(); } }
      for (const w of l ? [l[0]] : [(S.w + 1) % 3, (S.w + 2) % 3]) { if (w === S.w || can(w)) continue; if (G.pump(need(w), l ? 4 : 1, l ? 0 : 90)) return; const a = sky.prep(w, l ? l[1] : SUNS[w]); if (a === 1) return G.fence(); if (a !== 2 || !pane.prep(w)) return; } if (!l) spare = true;
    } catch (e) { fail(e); }
  }
  const next = ms => { if (!on || raf || nap) return; if (ms > 8) nap = setTimeout(() => { nap = 0; raf = requestAnimationFrame(frame); }, ms); else raf = requestAnimationFrame(frame); };
  // 可以睡了嗎：手離開一陣子、沒有東西在動、該準備的都準備好了
  const quiet = () => !moving && now() - awake > NAP && !dirty && !live && S.turn < 0 && !S.going && !S.later && spare && sky.rest && !f.on && !f.J && !hold && !(warm.length && type.used() <= .45) && api.ready && groups.every(g => g.done) && api.naps !== false;
  function frame(t) {
    raf = 0; if (!on || document.hidden) return; if (!ready && !lost && !api.hold) { last = beat = t; prep(); return next(0); } if (lost || !ready || api.hold || opt.covered?.()) { last = beat = t; return next(lost || !ready || api.hold ? 0 : 100); }
    if (quiet()) { const T = BEAT[S.w], big = t - beat > T - 5, run = pane.lively(T); if (!big && !(run && t - last > 11)) return next(run ? 0 : beat + T - 14 - t); const dt = clamp((t - last) / 1000, .001, .1); last = t; if (big) beat = t; doze(dt, big); return next(run ? 0 : beat + T - 14 - t); }
    const dt = clamp((t - last) / 1000, .001, .05); last = beat = t; glass.kept = false; step(dt); next(0); }
  function step(dt) { tick(dt); const all = bake(6); render();
    // 玻璃先在網頁後面淡入，再把網頁的字和底色收起來
    if (all && !root.classList.contains('sg-on')) { if (!fade) { fade = now(); root.classList.add('sg-pre'); } else if (now() - fade > 480 || api.hold) { root.classList.add('sg-on'); root.classList.remove('sg-pre'); touched = now(); opt.changed?.(true); } }
    if (all && api.ready) chores();
    // 閒的時候先把其他頁會用到的字做好，換頁就不用等
    if (warm.length && type.used() > .45) warm = [];
    if (spare && all && warm.length && S.turn < 0) { const t0 = now(); for (let i = warm.length - 1, n = 0; i >= 0 && n < 24 && now() - t0 < 2; i--, n++) { const [ch, z] = warm[i], it = { size: z, weight: 500, half: +SG.halfOf(z).toFixed(3), font: SG.FONT, air: z * .026, soft: z < 20 ? .22 : .34 }; if (type.has(ch, it)) { warm.splice(i, 1); continue; } if (!SG.ready(ch, { ...it, flat: true }, true)) continue; warm.splice(i, 1); type.get(ch, it); } } }
  let ro = null, mo = null;
  const api = {
    get ready() { return ready && root.classList.contains('sg-on'); }, get is() { return on; }, S, f, hold: false, get groups() { return groups; }, get turning() { return S.turn >= 0; }, get spare() { return spare; },
    refresh() { dirty = true; wake(); }, live(ms) { live = Math.max(live, now() + ms); wake(); }, sky: setSky, warm(list) { warm = list; wake(); },
    // 換頁：現在畫面上的內容當「舊的一頁」，新內容的字做好就開始沖水。還沒準備好就回傳 false，直接換
    turn(done) { if (!api.ready || still.matches || !FA) return false; if (S.turn >= 0) finish(true); if (S.going) { S.w = S.b; S.sun = [...S.sunB]; S.to = [...S.sunB]; S.going = false; S.x = 0; } const from = groups.filter(g => g.layer === 0).map(use); if (!from.length) return false; up(); turn = { from, done, wait: true, t0: now() }; S.turn = 0; dirty = true; wake(); return true; },
    stop() { finish(true); },
    on() {
      if (on) return true; cv = document.createElement('canvas'); cv.className = 'sg-c'; cv.setAttribute('aria-hidden', 'true'); box.prepend(cv); G = SG.create(cv); if (!G) { cv.remove(); cv = null; return false; } on = true; lost = ready = based = drawn = wetted = spare = false; fade = 0; if (S.later) { S.w = S.later[0]; S.sun = [...S.later[1]]; S.to = [...S.sun]; S.later = null; } const mine = G;
      cv.addEventListener('webglcontextlost', e => { e.preventDefault(); if (mine === G && on) { api.off(); setTimeout(() => { if (opt.want?.() !== false) api.on(); }, 400); } });
      glass = SG.makeGlass(G); type = SG.makeType(G, glass.ink.many); sky = SG.makeSky(G); pane = SG.makePane(G); film = SG.makeFilm(G); stir = G.target(4, 4); size(); groups = []; dirty = true;
      for (const [n, h] of EV) document.addEventListener(n, h, { passive: true, capture: true }); addEventListener('blur', up);
      ro = new ResizeObserver(() => { if (on) size(); dirty = true; wake(); }); ro.observe(box); mo = new MutationObserver(L => { if (L.some(m => m.target !== root && !(m.target.closest && m.target.closest('[data-raw]')))) { dirty = true; wake(); } }); mo.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'style', 'disabled', 'data-g', 'data-ink', 'data-level', 'data-bead', 'data-ring', 'data-tone'] });
      last = beat = now(); skyT = 1; moving = true; wake(); next(0); return true;
    },
    // 整個關掉：畫布拿走、顯示卡的東西全部還掉，剩下普通網頁
    off() { if (!on) return; if (S.turn >= 0) finish(true); on = ready = false; S.going = false; cancelAnimationFrame(raf); clearTimeout(nap); raf = nap = 0; kept = null; ro.disconnect(); mo.disconnect(); for (const [n, h] of EV) document.removeEventListener(n, h, { capture: true }); removeEventListener('blur', up); up(); root.classList.remove('sg-on', 'sg-pre'); SG.forget(); SG.rest(); groups = []; FA = FB = null; S.hang = null; const x = G.gl.getExtension('WEBGL_lose_context'); G = null; cv.remove(); cv = null; x?.loseContext(); },
    dev: { get G() { return G; }, step, tick, render: () => render(), bake, glass: () => glass, pane: () => pane, sky: () => sky, quiet, type: () => type, view: () => view(), settle() { S.sun = [...S.to]; S.age = 9; based = false; sky.reset(); pane.reset(); }, seek(T) { S.turn = T; } }
  };
  document.fonts?.ready.then(() => dirty = true); // 切到背景、螢幕關掉：整個停，一格都不排；回來再開始
  document.addEventListener('visibilitychange', () => { last = beat = now(); if (document.hidden) { cancelAnimationFrame(raf); clearTimeout(nap); raf = nap = 0; } else if (on) { wake(); next(0); } });
  return api;
};
})();
