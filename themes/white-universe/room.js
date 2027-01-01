// 白宇宙接到一般網頁上：網頁照常排版、捲動、點選、給螢幕閱讀器讀；這裡把看得到的字和元件讀出來，畫成最底下的一張紙。
// 用法見 PARTS.md。關掉（off）或顯示卡不支援時，網頁自己的字和 look.css 的簡單版就露出來，功能一樣。
// 引擎很大，網頁先能按了再一個一個載入
const PARTS = ['kit', 'pull', 'brush', 'paper', 'ink', 'hole', 'cloth', 'trip', 'world', 'strands', 'fibres', 'glyph', 'shards', 'print', 'slabs', 'fold', 'universe'];
const breath = () => new Promise(r => window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 250 }) : setTimeout(r, 12));
import { read } from './read.js';
// 頁面自己捲，還是 root 裡面捲（root 的 overflow 是 auto 或 scroll）：兩種都可以
const LEAF = ['tabs', 'sheet', 'toast'], ease = x => 1 - (1 - x) ** 3, sat = x => Math.min(1, Math.max(0, x));
const TOUCH = 'button,a,input,textarea,select,label,summary,[data-nodraw]';
export function room(root, { on = true } = {}) {
  const html = document.documentElement, canvas = document.createElement('canvas'), tall = document.createElement('div'); canvas.className = 'wu-paper'; canvas.setAttribute('aria-hidden', 'true'); tall.className = 'wu-tall'; document.body.prepend(canvas, tall);
  let U = null, warned = 0, active = false, dirty = 0, overDirty = 0, until = 0, finger = null, pressed = null, said = {}, wait = null; const part = {}; for (const n of LEAF) part[n] = { k: 0, to: 0, L: null, box: null };
  const inner = () => /auto|scroll/.test(getComputedStyle(root).overflowY) && root !== document.body && root !== html; let own = inner(); const top = () => own ? root.scrollTop : scrollY, tallness = () => own ? root.scrollHeight : Math.max(html.scrollHeight, innerHeight);
  const left = () => (innerWidth - U.box.cw) / 2, page = (x, y) => [(x - left()) / U.s, (y + top()) / U.s], over = (x, y) => [(x - left()) / U.s, y / U.s];
  const see = () => U.view(html.clientWidth, Math.max(innerHeight, tall.offsetHeight));
  const scan = () => { const L = read(root, page, U.s, '[data-over]'); if (L.loose.length && !warned) { warned = 1; console.warn('白宇宙：這些字沒有放在任何一塊紙上，會看不清楚，外面包一層 data-g="shard"：', L.loose.join('、')); } if (!L.solid && L.shards.length) { L.raft = L.shards; L.shards = []; } const tb = document.querySelector('[data-over=tabs]'); L.tabs = L.shards.length && tb && !tb.hidden ? read(tb, over, U.s).shards : []; L.high = tallness() / U.s; L.key = U.box.pw + JSON.stringify([L.say.map(q => [q.text, q.x | 0, q.y | 0, q.size, q.white, q.dim]), L.rings.map(q => [q.x | 0, q.y | 0, q.r, q.off])]); L.say.forEach(fit); return L; };
  // 墨字比網頁的字寬或窄一點：太寬就寫小一點，置中的字量過再置中
  const fit = q => { if (q.kind === 'num') { q.fit = q.room; const [a, , b] = U.measure(q.text, { ...q, x: 0, align: 'l' }); if (q.align === 'c') q.x = q.x + q.w / 2 - (b - a) / 2; q.align = 'l'; return; } const [a, , b] = U.measure(q.text, { ...q, x: 0, align: 'l' }), w = b - a; if (w > q.w * 1.03) { const z = q.w * 1.03 / w; q.y += q.size * (1 - z) / 2; q.size *= z; } if (q.align === 'c') q.x += q.w / 2; };
  // 上層的紙：分頁列、面板、紙條。露出紙邊的只有上面那一邊（紙條四邊都有）
  const leaves = () => {
    for (const n of LEAF) { const el = document.querySelector(`[data-over="${n}"]`), P = part[n], r = el && !el.hidden && getComputedStyle(el).display !== 'none' ? el.getBoundingClientRect() : null; if (r && r.height > 0) { const b = [...over(r.left, r.top), ...over(r.right, r.bottom)]; P.box = n === 'toast' ? b : [n === 'sheet' ? -42 : -40, b[1], U.kit.R[0] + 40, b[3] + 60]; P.L = read(el, over, U.s, null, n !== 'tabs'); P.L.say.forEach(fit); if (!P.to) { P.to = 1; if (U.calm || n === 'tabs' || !active) P.k = 1; } } else if (P.to) { P.to = 0; if (U.calm) P.k = 0; } }
    ink();
  };
  // 上層的字全部印在一張長長的圖上：最上面是分頁列，再來是提示，下面整張面板（連還沒捲到的都先印好，捲的時候只換位置）
  const down = (q, d) => ({ ...q, ...('y' in q && { y: q.y + d }), ...(q.m && { m: [...q.m.slice(0, 5), q.m[5] + d] }), ...(q.clip && { clip: { ...q.clip, y: q.clip.y + d } }) });
  const ink = () => {
    const O = U.over, on = n => { const P = part[n]; return P.L && (P.to || P.k > 0) ? P : null; }, T = on('tabs'), S = on('sheet'), N = on('toast'), H1 = 104, H2 = 176, W = U.kit.R[0], list = [], v = S?.L.view, say = S ? S.L.say : [];
    O.at[0] = T ? 4 - T.box[1] : 0; O.slip = H1 + 4; O.at[1] = S ? H1 + H2 + 4 - S.box[1] : 0; O.y0 = v ? v.y0 : S ? S.box[1] : 1e5; O.fy = v ? v.fy : 0; const end = S ? v ? v.y0 + v.high : S.box[3] : 0; O.rows = S ? Math.ceil(end + O.at[1] + 4) : H1 + H2;
    if (T) list.push(...(U.page.broken ? T.L.print.filter(q => q.g !== 'here') : T.L.print).map(q => down(q, O.at[0]))); if (N) list.push(...N.L.print.map(q => down(q, O.slip - 60))); if (S) list.push(...S.L.print.map(q => down(q, O.at[1]))); O.print.set(list, O.rows, [0, O.rows]);
    const g = S ? JSON.stringify([S.L.folds, S.box, end]) : ''; if (g !== O.bsig) { O.bsig = g; O.B = S ? U.bands(S.L.folds, { top: S.box[1] - 4, bottom: end + 4, W }) : null; if (O.B) O.B.forEach(b => { if (!b.C.length && O.B.length === 1) b.s = 0; }); } U.sheets();
    for (const i of [1, 2]) { const P = i === 1 ? S : N, w = P?.L.view || {}; U.rafts[i].set(P ? P.L.shards : [], P ? { high: i === 2 ? P.box[3] - P.box[1] + 120 : end + 40, hole: [W / 2, -900, 13], y0: i === 2 ? 0 : v ? v.y0 : S.box[1], y1: i === 2 ? U.kit.R[1] : v ? v.y1 : S.box[3], off: w.fy || 0, neat: 1, mark: O.print.rev, calm: U.calm } : {}); }
    const key = JSON.stringify(say.map(q => [q.text, q.x, q.y, q.size])) + U.box.pw; if (key !== said.key || !O.inked && say.length) { U.overInk(say); said.key = key; U.dirty(2); } if (O.print.rev !== said.rev || g !== said.g) { said.rev = O.print.rev; said.g = g; U.dirty(2); } pose(0);
  };
  const pose = dt => {
    const { boxes, poses } = U.over, was_ = [...boxes, ...poses].join(); let move = false, gone = false; U.over.moving = false;
    LEAF.forEach((n, i) => { const P = part[n]; if (P.k !== P.to) { move = true; const was = P.k; P.k = P.to ? Math.min(1, P.k + dt / (n === 'sheet' ? .36 : .34)) : Math.max(0, P.k - dt / (n === 'sheet' ? .26 : .42)); if (was > 0 && P.k === 0) gone = true; } if (!P.box || P.k <= 0 && !P.to) { boxes.fill(0, i * 4, i * 4 + 4); return; } boxes.set(P.box, i * 4); const e = P.to ? ease(P.k) : P.k, h = P.box[3] - P.box[1];
      if (n === 'toast') { if (P.to) poses.set([1, .05 * (1 - e) - .008, (U.kit.R[0] + 40) * (1 - e), 0], i * 4); else { const q = 1 - P.k, z = q * q * (3 - 2 * q), [X, Y] = U.mind.hole, cx = (P.box[0] + P.box[2]) / 2, cy = (P.box[1] + P.box[3]) / 2; poses.set([Math.max(.02, 1 - z * .98), z * z * 2.4 - .008, (X - cx) * z, (Math.max(Y, -40) - cy) * z], i * 4); } } else poses.set([1, 0, 0, n === 'sheet' ? h * (P.to ? 1 - e : (1 - P.k) ** 2) : 0], i * 4); });
    U.over.low = Math.min(1e9, ...LEAF.filter(n => part[n].box && part[n].k > 0).map(n => part[n].box[1])) - 3; U.over.dim = .40 * sat(part.sheet.k); U.over.moving = move; if (move || dt === 0 && [...boxes, ...poses].join() !== was_) U.dirty(2); if (gone) ink();
  };
  // 輸入框裡的字是網頁自己畫的，會浮在上層的紙前面：被蓋住的那一段剪掉，換頁的時候先藏起來
  // mine：這是我們自己改的，不算網頁變了（不然每捲一格都會整頁重讀）
  const clips = new WeakMap(); let mine = new WeakMap(), hemmed = ''; const hem = (all = root.querySelectorAll('input:not([type=range]),textarea,select')) => { const low = Math.min(innerHeight, U.over.low * U.s); for (const q of all) { const r = q.getBoundingClientRect(), v = r.bottom > low ? `inset(0 0 ${Math.ceil(r.bottom - low)}px 0)` : ''; if ((q.style.clipPath || '') !== v && clips.get(q) !== v) { clips.set(q, v); const was = q.getAttribute('style'); q.style.clipPath = v; if (was !== q.getAttribute('style')) mine.set(q, (mine.get(q) || 0) + 1); } } };
  // 同一頁變緊了（或變鬆了），完整的紙跟碎紙不一樣：走一次快的短換頁
  const frame = dt => {
    if (!active) return; const now = performance.now(); if (now < until) dirty = overDirty = 1; html.classList.toggle('wu-go', U.busy()); if (U.busy()) { pose(dt); hemmed = ''; return; }
    const key = top() + '|' + (U.over.low | 0) + '|' + dirty; if (key !== hemmed) { hemmed = key; hem(); }
    const up = top() / U.s; if (dirty) { dirty = 0; overDirty = 1; const L = scan(); if (!!L.shards.length !== U.page.broken) U.go(L, up, 'quick').then(() => { dirty = 1; }); else U.update(L, up); } else if (up !== U.page.up) U.scroll(up); if (overDirty) { overDirty = 0; leaves(); } pose(dt);
  };
  // 網頁哪裡變了就重新讀。同一格裡變很多次只讀一次
  const watch = new MutationObserver(R => { for (const r of R) { const n = mine.get(r.target); if (n && r.attributeName === 'style') { mine.set(r.target, n - 1); continue; } const t = r.target.nodeType === 1 ? r.target : r.target.parentElement; if (t?.closest('[data-over]') || [...r.addedNodes, ...r.removedNodes].some(n => n.dataset?.over)) overDirty = 1; else dirty = 1; } U?.wake(); });
  const live = (ms = 300) => { until = Math.max(until, performance.now() + ms); U?.wake(); };
  const resize = () => { if (U && active) { own = inner(); if (see()) { cols(); dirty = overDirty = 1; } U.wake(); } };
  const spot = e => [(e.clientX - left()) / U.s, e.clientY / U.s];
  // 面板、提示、擺在完整的紙上的那幾塊：按下去的那一塊自己會沉下去
  const rafts = e => { const [x, y] = spot(e), o = e.target.closest?.('[data-over]'); return U.rafts[o ? LEAF.indexOf(o.dataset.over) : 0]?.press(x, y); };
  // 摺紙頁和面板上的一格：按下去那一格往下陷
  const cell = e => { if (e.target.closest?.('input,textarea,select')) return; const o = e.target.closest?.('[data-over]'); if (o ? o.dataset.over === 'sheet' : root.contains(e.target)) U.press(...spot(e), !!o); };
  const press = (el, v) => { if (!el) return; if (v) el.dataset.down = 1; else delete el.dataset.down; };
  const ear = {
    pointerdown: e => { if (finger !== null || !e.isPrimary) return; U.touch(); if (!U.busy() && rafts(e)) { U.dirty(4); return; } if (!U.busy()) cell(e); const t = e.target.closest?.('[data-g]'), b = e.target.closest?.(TOUCH); if (b && !b.disabled && t && !U.page.broken && t.dataset.g !== 'shard' && b.contains(t) | t.contains(b)) press(pressed = t, 1); const sh = U.page.L?.shards.length, tab = sh && e.target.closest?.('[data-over=tabs]'); if (!tab && (e.target.closest?.('[data-over]') || !root.contains(e.target)) || U.busy() || !sh && b && t?.dataset.g !== 'ring') return; finger = e.pointerId; if (U.page.B) { finger = null; return; } U.mind.down(...spot(e)); U.dirty(30); },
    pointermove: e => { if (e.pointerId !== finger) return; for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) U.mind.move(...spot(c)); },
    pointerup: e => { U.touch(); U.let(); for (const r of U.rafts) r.let(); press(pressed, 0); pressed = null; if (e.pointerId === finger) { finger = null; U.mind.up(); U.dirty(60); } }
  }; ear.pointercancel = ear.pointerup;
  const listen = v => { const f = v ? 'addEventListener' : 'removeEventListener'; for (const k in ear) document[f](k, ear[k], { passive: true }); window[f]('resize', resize); document[f]('scroll', slide, { capture: true, passive: true }); for (const k of ['transitionrun', 'input', 'change', 'focusin', 'focusout']) document[f](k, stir); };
  const slide = e => {
    U?.wake(); if (e.target === document || e.target === root) return; const v = part.sheet.L?.view; if (v && e.target === v.el) { v.fy = v.el.scrollTop / U.s; U.over.fy = v.fy; U.rafts[1].scroll(v.fy); U.dirty(2); } else if (root.contains(e.target)) dirty = 1; else overDirty = 1;
  }, stir = e => { if (e.type === 'transitionrun' ? /transform|left|top|width|height|^opacity/.test(e.propertyName) : 1) live(e.type === 'transitionrun' ? 320 : 40); };
  let want = false, opening = null;
  const start = async () => {
    if (active) return;
    try {
      if (!U) {
        await breath(); for (const n of PARTS) { const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = new URL(`./${n}.js`, import.meta.url); document.head.append(l); }
        let m; for (const n of PARTS) { m = await import(`./${n}.js`); await breath(); } if (document.fonts) await document.fonts.ready;
        U = m.universe(canvas, html.clientWidth, Math.max(innerHeight, tall.offsetHeight)); U.hooks.frame = frame; canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); api.off(); });
      }
      await breath(); see(); watch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'disabled', 'open', 'data-g', 'data-kind', 'data-fold', 'data-near', 'data-down', 'data-v', 'aria-checked', 'aria-pressed', 'aria-selected', 'aria-current', 'aria-disabled'] });
      if (!U.ready) { let at = 0; await U.open(() => { cols(); watch.takeRecords(); mine = new WeakMap(); dirty = 0; at = top(); return [scan(), at / U.s]; }, () => { const v = see(); return v || dirty || top() !== at; }); }
      if (!want) { watch.disconnect(); return; } await breath(); cols(); leaves(); await breath(); if (!want) { watch.disconnect(); return; }
      U.unfold(); U.dirty(30); U.step(1 / 60); active = true; canvas.classList.add('on'); html.classList.add('wu-on', 'wu-in'); setTimeout(() => html.classList.remove('wu-in'), 450); listen(1); dirty = 1; U.play(true);
    } catch (e) { console.warn('改用簡單版：', e); api.off(); }
  };
  const api = {
    get on_() { return active; }, get engine() { return U; }, live, refresh() { dirty = overDirty = 1; U?.wake(); },
    // 先讓網頁用簡單版，引擎在背後一小段一小段準備，好了才換上去。準備的時候網頁照常可以按、可以捲
    on() { want = true; return opening ||= start().finally(() => { opening = null; }); },
    off() { want = active = false; html.classList.remove('wu-on', 'wu-in', 'wu-go'); for (const q of root.querySelectorAll('input,textarea,select')) q.style.clipPath = ''; watch.disconnect(); listen(0); U?.play(false); },
    // 換頁：fn 把網頁換成下一頁。kind：'turn' 整張紙被吸進洞再炸開（按「走了」），'hop' 墨被吸走、洞滑過去（按分頁）
    async turn(fn, kind = 'hop') { if (!active) { await fn(); return; } U.finish(); U.lift(); await fn(); watch.takeRecords(); mine = new WeakMap(); dirty = 0; leaves(); const L = scan(); return U.go(L, top() / U.s, kind).then(() => { dirty = 1; }); }
  };
  const cols = () => html.style.setProperty('--wu-col', U.box.cw + 'px');
  if (on) wait = api.on(); api.ready = wait || Promise.resolve(); return api;
}
