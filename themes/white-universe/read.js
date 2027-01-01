// 讀網頁：把一塊網頁裡看得到的東西抄成清單。墨字交給毛筆（glyph.js），其他的交給印刷（print.js）。
// 位置一律換成設計單位（kit.js）。頁面裡的東西從頁面最上面算起，不受捲動影響；上層的紙從螢幕最上面算起。
const SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null;
const parts = t => SEG ? Array.from(SEG.segment(t), q => q.segment) : Array.from(t);
const SHAPES = 'path,circle,ellipse,line,rect,polyline,polygon';
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), seen = new Map();
// 顏色翻成紙上的東西：越黑的字墨越多；幾乎是白的字是留白（墨避開它）；金的就是金
function tint(c) {
  if (seen.has(c)) return seen.get(c); probe.canvas.width = probe.canvas.height = 1; probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data, l = (r * .3 + g * .59 + b * .11) / 255;
  const v = { gold: r - b > 70 && r > 120, white: l > .8, ink: Math.min(1, (1 - l) * 1.06), a: a / 255 }; seen.set(c, v); return v;
}
// 不能按：自己停用、外面的按鈕停用、或裡面的輸入框停用，都算
const dead = el => !!el.closest(':disabled,[aria-disabled=true]') || !el.matches('button,fieldset') && !!el.querySelector('input:disabled,textarea:disabled,select:disabled');
let halo = 0;       // 正在讀不能按的主要按鈕：字的旁邊要留白
const slide = el => { const q = el.matches('input') ? el : el.querySelector('input'); return q ? (q.value - (q.min || 0)) / ((q.max || 100) - (q.min || 0) || 1) : 0; };
// 一段文字折成好幾行時，每一行各是哪些字、在哪裡
function lines(node, range) {
  range.selectNodeContents(node); const R = [...range.getClientRects()].filter(r => r.width > .3); if (!R.length) return []; const t = node.data; if (R.length === 1 || R.every(r => Math.abs(r.top - R[0].top) < 3)) return [{ t: t.replace(/\s+/g, ' ').trim(), r: { left: Math.min(...R.map(r => r.left)), right: Math.max(...R.map(r => r.right)), top: R[0].top, bottom: R[0].bottom } }];
  const o = []; let i = 0; for (const c of parts(t)) { range.setStart(node, i); range.setEnd(node, i += c.length); const r = [...range.getClientRects()].pop(); if (!r || !r.width) { if (o.length && /\s/.test(c)) o[o.length - 1].t += ' '; continue; } const l = o[o.length - 1]; if (l && Math.abs(l.r.top - r.top) < r.height * .5) { l.t += c; l.r.right = Math.max(l.r.right, r.right); } else o.push({ t: c, r: { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }); }
  for (const l of o) l.t = l.t.replace(/\s+/g, ' ').trim(); return o.filter(l => l.t);
}
// 會變成一塊一塊紙的元件（面板、提示、碎紙頁裡面）。其他的照樣印在紙上
const SOLID = /^(pri|sec|chip|day|card|field|sw|tick|bar|rule|dot|late|fold|ring|lift)$/;
const TAP = 'button,a,label,summary,[role=button],[data-go]';      // 按得到的
const print_ = c => c.white ? { ...c, white: false, ink: 1 } : c;      // 白字印成墨，畫到黑釉那一面自己會變白
// 輸入框裡的字：網頁自己的只在打字的時候露出來，平常由紙這邊印，換頁才會跟著墨一起被吸走
let mirror = null;
function typed(el, cs, range) {
  const pw = el.type === 'password', v = el.tagName === 'SELECT' ? el.selectedOptions[0]?.text || '' : pw ? '•'.repeat(el.value.length) : el.value, text = v || el.placeholder || ''; if (!/\S/.test(text) || /^(range|checkbox|radio|file|color|hidden|submit|button)$/.test(el.type) || el === document.activeElement) return null;
  mirror ||= document.documentElement.appendChild(Object.assign(document.createElement('div'), { ariaHidden: 'true' })); const r = el.getBoundingClientRect(), one = el.tagName !== 'TEXTAREA', n = q => parseFloat(cs[q]) || 0;
  mirror.style.cssText = `position:fixed;visibility:hidden;pointer-events:none;left:${r.left + n('borderLeftWidth')}px;top:${r.top + n('borderTopWidth') - el.scrollTop}px;width:${el.clientWidth}px;box-sizing:border-box;padding:${one ? '0 ' + cs.paddingRight + ' 0 ' + cs.paddingLeft : cs.padding};${one ? `height:${el.clientHeight}px;line-height:${el.clientHeight}px;white-space:pre` : `line-height:${cs.lineHeight};white-space:pre-wrap;overflow-wrap:anywhere`};font-family:${cs.fontFamily};font-size:${cs.fontSize};font-weight:${cs.fontWeight};font-style:${cs.fontStyle};letter-spacing:${cs.letterSpacing};text-align:${cs.textAlign}`; mirror.textContent = text;
  const L = lines(mirror.firstChild, range); mirror.style.display = 'none'; return { L, r, faint: !v };
}
// root 裡的東西。solid：這裡面的元件都是一塊一塊的紙（不寫就看裡面有沒有 data-kind=well 的洞）。to(x, y) 把螢幕上的點換成設計單位，s 是一個單位幾個 CSS 像素，over 是在讀上層的紙。有 data-fold 的頁面是一整張摺紙：每個 data-fold 是一格（folds），元件一樣是擺在上面的紙。away 是碰到這個就不往下讀
export function read(root, to, s, away, solid = !!root.querySelector('[data-g=hole][data-kind=well]'), hard0 = solid || !!root.querySelector('[data-fold]')) {
  const out = { say: [], print: [], hole: null, drops: [], tiny: null, rings: [], shards: [], folds: [], loose: [], solid, view: null }, range = document.createRange();
  const box = r => { const [x, y] = to(r.left, r.top), [a, b] = to(r.right, r.bottom); return { x, y, w: a - x, h: b - y }; };
  // 上層的紙：裡面捲動的那一段，位置從還沒捲的時候算起，捲的時候就不用整張重讀
  const flow = /^(sheet|toast)$/.test(root.dataset.over || ''), down_ = q => ({ ...q, ...('y' in q && { y: q.y + fy }), ...(q.m && { m: [...q.m.slice(0, 5), q.m[5] + fy] }), ...(q.clip && { clip: { ...q.clip, y: q.clip.y + fy } }) }), note = q => { out.print.push(flow && fy ? down_(q) : q); };
  // 這個元件是哪幾塊：on 是疊在哪一塊上面
  const piece = (it, g, on, el) => {
    const { x, y, w, h, off, down } = it, tok = it.kind.split(' ').filter(Boolean), put = (x, y, w, h, tok, o) => out.shards.push({ x, y: y + fy, w, h, tok, on: it.on, off, down, par: on, ...o }) - 1;
    if (g === 'field') { put(x, y, w, h, ['floor'], { shape: 'floor' }); note({ ...it, g: 'edge', kind: 'low' }); }
    // 不能用的：縫是淺的、鈕是貼平的白紙，沒有黑
    else if (off && (g === 'sw' || g === 'bar')) { const s = g === 'sw', v = s ? it.on || it.v > .5 : it.v, a = s ? h - 5 : 22; put(x + (s ? 0 : 2), s ? y : y + h / 2 - 4, s ? w : w - 4, s ? h : 8, ['floor'], { shape: 'floor' }); if (s) note({ ...it, g: 'edge' }); put(x + (s ? 3 : 0), s ? y + 3 : y + h / 2 - 14, a, s ? h - 6 : 28, ['knob'], { shape: 'knob', pose: { z: 1.6, dim: .05, ox: s ? v ? w - h - 1 : 0 : (w - 22) * v } }); }
    // 開關：開著是黑的一道縫、鈕在右邊；關著縫被一張紙補起來、鈕在左邊
    else if (g === 'sw') { const v = it.on || it.v > .5; put(x, y, w, h, ['sky'], { shape: 'sky' }); put(x + 2, y + 2, w - 4, h - 4, ['knob', 'lid'], { shape: 'knob', pose: { z: .6, dim: .07, sc: v ? 0 : 1 } }); put(x + 3, y + 3, h - 5, h - 6, ['knob'], { shape: 'knob', pose: v ? { z: 10, ox: w - h - 1 } : { z: 6, ox: 0 } }); }
    // 勾選：沒勾是壓平的一格，勾了是蓋上去的一塊黑釉
    else if (g === 'tick') { if (off) { put(x, y, w, h, ['floor'], { shape: 'floor' }); note({ ...it, g: 'edge' }); if (it.on) note({ ...it, g: 'mark', kind: 'ink' }); return on; } put(x, y, w, h, ['floor'], { shape: 'floor' }); put(x + 1.5, y + 1.5, w - 3, h - 3, ['knob'], { shape: 'knob', pose: { z: 5, flip: 1, sc: it.on ? 1 : 0 } }); note({ ...it, g: it.on ? 'mark' : 'edge' }); }
    else if (g === 'bar') { put(x + 2, y + h / 2 - 4, w - 4, 8, ['sky'], { shape: 'sky' }); put(x, y + h / 2 - 14, 22, 28, ['knob'], { shape: 'knob', pose: { z: 12, flip: 1, ox: (w - 22) * it.v, ty: -.05 } }); }
    else if (g === 'rule') { const t = tok.includes('bold') ? 3 : 1.7; if (w >= h) put(x, y + h / 2 - t / 2, w, t, ['sky'], { shape: 'sky' }); else put(x + w / 2 - 1.5, y, 3, h, ['sky'], { shape: 'sky' }); }
    // 摺紙頁：挖一個黑洞，那一塊浮在上面（gone 是整塊掉下去了，只剩字）
    else if (g === 'lift') { const hole = put(x, y, w, h, ['sky'], { shape: 'sky' }); if (tok.includes('gone')) return hole; return put(x + 7, y + 5, w - 14, h - 15, tok); }
    else if (g === 'fold') { const f = Math.min(+it.v || 92, w * .6); put(x, y, w, h, ['sky'], { shape: 'sky' }); put(x + 4, y + 3, w - f - 8, h - 7, ['left']); put(x + w - f + 3, y + 4, f - 8, h - 7, ['right']); }
    else return g === 'dot' && /opt|skip/.test(it.kind) ? put(x + (tok.includes('skip') ? w * .3 : 0), y, tok.includes('skip') ? w * .4 : w, h, ['sky'], { shape: 'sky' }) : put(x, y, w, h, g === 'shard' ? tok : [g === 'ring' ? 'go' : g, ...tok]);
    return on;
  };
  let fy = 0;
  const walk = (el, dim, ink, on, hard = hard0) => {
    if (away && el !== root && el.matches(away)) return; const cs = getComputedStyle(el); if (cs.display === 'none' || el.hidden) return; dim *= +cs.opacity; if (dim < .02) return; const see = cs.visibility !== 'hidden', D = el.dataset, g = D.g; let clip = 0; if ('solid' in D) hard = true; if (D.fold != null && see) { const b = box(el.getBoundingClientRect()); if (b.h > 1) out.folds.push({ x: b.x, y: b.y + (flow ? fy : 0), w: b.w, h: b.h, tok: D.fold.split(' ').filter(Boolean), go: el.matches(TAP) || !!el.closest(TAP), off: dead(el) }); }
    if (g && (see || g === 'hole' || g === 'drop' || g === 'tiny')) {
      const r = el.getBoundingClientRect(), b = box(r), mid = [b.x + b.w / 2, b.y + b.h / 2];
      if (g === 'hole') { const gal = D.kind === 'gal', near = Math.min(1, Math.max(0, +D.near || 0)); out.hole = { x: mid[0], y: mid[1], M: Math.min(+(D.m || (gal ? 4.8 : 14.2)), gal ? 9 : D.kind === 'well' ? 15 : 'quiet' in D ? 9 : Math.max(6.5, el.parentElement.offsetHeight / s / 19.5)) * (1 + (gal ? .42 : .20) * near), inc: +(D.inc || (gal ? 1.04 : 1.14)), tilt: +(D.tilt || (gal ? -.34 : .46)), out: +(D.out || (gal ? 36 : 16.5)) * (gal ? 1 - .16 * near : 1 - .10 * near), gal: gal ? 1 : 0, near, quiet: 'quiet' in D || D.kind === 'well' ? 1 : 0, el }; }
      else if (solid && (g === 'drop' || g === 'tiny')) ; else if (g === 'drop') out.drops.push([...mid, +(D.r || 5)]); else if (g === 'tiny') { if (r.width > 0) out.tiny = mid; }
      else if (r.width > 0) { const down = el.classList.contains('is-down') || el.dataset.down === '1', off = dead(el), pick = ['aria-checked', 'aria-pressed', 'aria-selected', 'aria-current'].some(a => { const v = el.getAttribute(a); return v && v !== 'false'; }) || el.checked === true;
        const it = { g, ...b, dim, down, tap: el.dataset.down === '1', off, on: pick, seed: 1 + Math.round(b.x * 3 + b.w * 7) % 997, kind: D.kind || '', v: g === 'bar' ? slide(el) : +(D.v || 0), rot: 0 }; if (g === 'shard' || hard && SOLID.test(g)) { on = piece(it, g, on, el); } else if (g === 'ring') out.rings.push({ x: mid[0], y: mid[1], r: Math.min(b.w, b.h) / 2, off, el }); if (g !== 'shard' && !(hard && SOLID.test(g)) && (g !== 'ring' || down)) note(it); }
    }
    const h0 = halo; if (g === 'pri' && (el.disabled || el.getAttribute('aria-disabled') === 'true')) halo = hard ? 0 : 1;
    if (D.ink) ink = { kind: D.ink, el, cs }; if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { const q = see && typed(el, cs, range); if (q) { const size = parseFloat(cs.fontSize) / s, c = q.faint ? { white: false, gold: false, ink: .62, a: 1 } : tint(cs.color); note({ clip: box(q.r) }); for (const { t, r } of q.L) note({ t, ...box(r), size, dim, c, font: `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`, halo: 0 }); out.print.push({ clip: 0 }); } return; } if (/^(SCRIPT|STYLE)$/.test(el.tagName)) return;
    if (el.tagName === 'svg' || el.tagName === 'SVG') { if (see) for (const p of el.querySelectorAll(SHAPES)) shape(p, dim, hard || on != null); return; }
    if (cs.overflowY !== 'visible' && cs.overflowY !== 'clip' && el !== root && el.scrollHeight > el.clientHeight + 1) { clip = 1; const b = box(el.getBoundingClientRect()); if (hard && !out.view) { fy = el.scrollTop / s; out.view = { y0: b.y, y1: b.y + b.h, fy, high: el.scrollHeight / s, el }; } if (flow && out.view?.el === el) clip = 2; else note({ clip: b }); }
    for (const n of el.childNodes) if (n.nodeType === 1) walk(n, dim, ink, on, hard); else if (n.nodeType === 3 && see && /\S/.test(n.data)) {
      const c = tint(cs.color), size = parseFloat(cs.fontSize) / s; for (const { t, r } of lines(n, range)) { const b = box(r);
        if (ink) { const e = box(ink.el.getBoundingClientRect()), al = ink.cs.textAlign; out.say.push({ text: t, kind: ink.kind, size, x: b.x, y: b.y + b.h / 2 - size / 2 + (flow ? fy : 0), w: b.w, room: ink.kind === 'num' ? e.w : b.w, align: al === 'center' ? 'c' : 'l', white: c.white && on == null, dim, el: ink.el }); }
        if (solid && away && on == null) out.loose.push([t.trim().slice(0, 12), b.x + b.w / 2, b.y + b.h / 2]); if (!ink) note({ t, ...b, size, dim: dim * c.a, c: on != null ? print_(c) : c, font: `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`, halo });
        if (cs.textDecorationLine.includes('line-through') || el.closest('s,del')) note({ g: 'strike', ...b, dim, seed: 3 + Math.round(b.w) % 97 }); }
    }
    halo = h0; if (clip) { if (clip === 1) out.print.push({ clip: 0 }); if (out.view?.el === el) fy = 0; }
  };
  const shape = (p, dim, flat) => { const cs = getComputedStyle(p), m = p.getScreenCTM(); if (!m || cs.display === 'none') return; const [ox, oy] = to(0, 0), k = 1 / s, n = q => p[q].baseVal.value, P = new Path2D(p.tagName === 'path' ? p.getAttribute('d') : ''); if (p.tagName === 'circle') P.arc(n('cx'), n('cy'), n('r'), 0, 7); else if (p.tagName === 'ellipse') P.ellipse(n('cx'), n('cy'), n('rx'), n('ry'), 0, 0, 7); else if (p.tagName === 'line') { P.moveTo(n('x1'), n('y1')); P.lineTo(n('x2'), n('y2')); } else if (p.tagName === 'rect') P.rect(n('x'), n('y'), n('width'), n('height')); else if (p.points) { [...p.points].forEach((q, i) => i ? P.lineTo(q.x, q.y) : P.moveTo(q.x, q.y)); if (p.tagName === 'polygon') P.closePath(); }
    const T = c => c === 'none' ? null : flat ? print_(tint(c)) : tint(c), f = T(cs.fill), st = T(cs.stroke); note({ path: P, id: p.getAttribute('d') || p.outerHTML, m: [m.a * k, m.b * k, m.c * k, m.d * k, m.e * k + ox, m.f * k + oy], fill: f && f.a > .05 ? f : null, stroke: st && st.a > .05 ? st : null, lw: parseFloat(cs.strokeWidth) || 1, dim, y: m.f * k + oy, h: 60 }); };
  if (root.dataset.over === 'toast') { const b = box(root.getBoundingClientRect()); fy = 60 - b.y; out.shards.push({ ...b, y: 60, tok: ['toast'] }); out.view = { y0: 0, y1: 1e5, fy }; walk(root, 1, null, 0); fy = 0; } else walk(root, 1, null); out.loose = out.loose.filter(([, x, y]) => !out.shards.some(q => x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.h)).map(q => q[0]); out.say.sort((a, b) => (b.kind === 'num') - (a.kind === 'num')); return out;
}
