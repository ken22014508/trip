// 白宇宙穿到旅遊助理上：app 每次把整頁重畫好，這裡就把那一頁改成紙的排版，再加上 data-g（哪一塊紙）和 data-ink（用墨寫的字），room.js 會照著畫。
// app 的按鈕、輸入框都是原來那一個，只是搬到新的位置，點了會怎樣還是 app 自己管。樣子以工坊的 themes/white-universe/sample/ 為準。
import { room } from './room.js';
const app = document.getElementById('app'), tabsEl = document.getElementById('tabs'), sheetEl = document.getElementById('sheet'), B = document.body, FX = 'wu-fx';
const $ = (s, r = app) => r.querySelector(s), $$ = (s, r = app) => [...r.querySelectorAll(s)], len = t => [...t].length;
const size = (t, a, b, c) => { const n = len(t); return n <= a ? '' : n <= b ? 'u-m' : n <= c ? 'u-l' : 'u-xl'; };
let paper = null, want = false, page = '', leapAt = -1e9, crk = false, ctx = null;
// 做一個元素：h('div.u-a.u-b', { 'data-g': 'x' }, 小孩…)。小孩可以是字、元素、陣列，空的會跳過
function h(tag, at, ...kids) { const [t, ...c] = tag.split('.'), e = document.createElement(t); if (c.length) e.className = c.join(' '); for (const k in at || {}) { const v = at[k]; if (k.startsWith('aria-')) e.setAttribute(k, v); else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v); } e.append(...kids.flat().filter(Boolean)); return e; }
const ICON = { go: '<path d="m9 5 7 7-7 7"/>', back: '<path d="m15 5-7 7 7 7"/>', walk: '<circle cx="13" cy="4.6" r="1.7"/><path d="m9 21 2.500-6-2-3 1-4.500 3 .5 2 3 2.500 1M11.500 15l3 2 1 4M10.500 7.500 7.500 9.500 7 13"/>', plus: '<path d="M6 12h12M12 6v12"/>', minus: '<path d="M6 12h12"/>' };
const ic = n => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`; return t.content.firstChild; };
const sh = (kind, o) => ({ 'data-g': 'shard', 'data-kind': kind, ...o });
const text = e => e ? e.textContent.trim() : '', chev = e => { for (const s of e.querySelectorAll('svg')) if (/^M9 5l7 7-7 7$/.test(s.firstElementChild?.getAttribute('d') || '')) s.remove(); return e; };
const put = (e, k, v) => { if (e.getAttribute(k) !== String(v)) e.setAttribute(k, v); }, dress = (e, cls, g, kind) => { e.className = cls; if (g) put(e, 'data-g', g); if (kind) put(e, 'data-kind', kind); return e; };
const btn = (e, g = 'sec') => { chev(e); dress(e, 'u-btn', g); return e; };
const flags = (e, on) => { if (!e.hasAttribute('aria-pressed')) put(e, 'aria-pressed', !!on); return e; };
const field = e => { const big = e.tagName === 'TEXTAREA', c = e.classList.contains('mono'); e.className = c ? 'u-mono' : ''; e.style.flex = ''; return h('label.u-fld' + (big ? '.u-big' : ''), { 'data-g': 'field' }, e); };
const chips = e => { e.className = 'u-chips'; for (const b of e.children) { b.classList.add('u-chip'); put(b, 'data-g', 'chip'); flags(b, b.classList.contains('on')); } return e; };
// 長的名字折兩行時，折在換文字種類的地方（白灯台｜ガイドツアー），不要折在一個詞中間
const phrase = t => { if (len(t) < 8) return t; const p = t.indexOf('（'); if (p > 1) return [t.slice(0, p), h('wbr'), t.slice(p)]; let at = 0, best = 99; for (const m of t.matchAll(/(?<=[一-龠ぁ-ん])(?=[ァ-ヴ])|(?<=[ァ-ヴー])(?=[一-龠])|(?<=[・\s])/g)) { const d = Math.abs(m.index - t.length / 2); if (d < best) { best = d; at = m.index; } } return at ? [t.slice(0, at), h('wbr'), t.slice(at)] : t; };
const hours = t => t.replace(/(\d+):(\d\d)/, (_, a, b) => `${a} 小時` + (+b ? ` ${+b} 分` : ''));
const words = s => s.replace(/（[^）]*）/g, '').trim();

/* ───── 示範時間、示範天氣、演練中 ───── */
function preview(row, broken) {
  if (!row) return null; const r = $('.pv', row), w = $('.pvw', row), G = broken === 'fold' ? { 'data-fold': 'row' } : broken ? sh('plain') : { 'data-solid': true }; row.className = 'u-pv'; for (const k in G) put(row, k, G[k] === true ? '' : G[k]);
  if (r.tagName === 'LABEL') { const i = $('input', r); r.className = 'u-pvt'; const b = h('span.u-bar', { 'data-g': 'bar' }); i.replaceWith(b); b.append(i); } else dress(r, 'u-mini', 'sec'); if (w) dress(w, 'u-mini', 'sec'); return row;
}
/* ───── 現在 ───── */
function now(st, c) {
  const q = s => $(s, st), vm = c.vm || {}, m = vm.m || {}, wi = m.wi, conf = m.kind === 'conf', gap = m.kind === 'gap', move = m.kind === 'move', dial = q('.dial'), tight = st.classList.contains('tight') && !conf && !gap;
  if (!wi) crk = conf || tight; const broken = crk, G = (k, o) => broken ? sh(k, o) : { ...o }, big = dial && q('.roll') ? q('.roll').dataset.s : '', txt = dial && !big ? text(q('.dial .txt')) : '', done = q('[data-done]'), end = /走完/.test(txt);
  const at = text(q('.hd b')).replace(/^(在|往) /, ''), lab = text(q('.dial .lab')), rem = text(q('.dial .rem')), refs = $$('.ref', st), lostRef = refs.filter(e => e.classList.contains('lost')), back = q('.ref.back'), boards = $$('.ref.board', st).map(text), says = refs.filter(e => !e.matches('.lost,.back,.board')).map(text), day = q('.hd span'), [name, date] = (text(day) + '　').split('　');
  // 最上面兩行
  const wx = q('.wxb'), loc = q('.locl'), geo = q('.geoask'); if (wx) { dress(wx, 'u-wx', ...(broken ? ['shard', 'plain'] : [])); const p = $('i', wx); if (p) p.className = 'u-wet'; } if (loc) { chev(loc); dress(loc, 'locl u-loc', ...(broken ? ['shard', 'plain'] : [])); }
  const pv = preview(q('.pvrow'), broken), head = [h('header.u-hd', null, h('div', G('plain'), h('b', null, name), date), wx), pv, loc, geo && ask(geo, broken)];
  const place = conf || gap ? '' : txt || at, near = tight && !wi ? 1 : 0, lost = lostRef.map(text).filter(t => /^去不了了：/.test(t)).map(t => t.slice(5)), short = lostRef.map(text).filter(t => !/^去不了了：/.test(t)), newLost = wi && !wi.bad ? (wi.newLost || []).map(x => x.name) : [];
  const plain = !conf && !gap && !end && !wi && !lost.length && !broken && len(place) <= 4, toys = plain && !txt ? [['right:0;top:14px', 8.5], ['right:-20px;top:-8px', 4.4], ['right:14px;top:40px', 3.2]].map(([s, r]) => h('i.u-toy', { 'data-g': 'drop', 'data-r': r, style: s })).concat(h('i.u-toy', { 'data-g': 'tiny', style: 'right:-2px;top:88px' })) : [];
  const well = broken ? h('i.u-hole', { 'data-g': 'hole', 'data-kind': 'well', 'data-near': near, 'data-m': conf ? 13 : 13.4, 'data-out': 9, 'data-inc': 1.14 }) : h('i.u-hole', { 'data-g': 'hole', 'data-kind': move ? 'gal' : 'drop', 'data-near': 0 });
  // 大字：時鐘、在哪、還有多久
  const when = (...k) => h('p.u-when', null, near ? h('span.u-mk', null, h('i', { 'data-g': 'tight' }), '很緊') : null, ...k.filter(Boolean).map(t => typeof t === 'string' ? h('span', { 'data-ink': 'small' }, t) : t));
  const go = done && h('div'); if (done) { done.replaceChildren(tight ? '快走' : '走了'); dress(done, 'u-go', 'ring'); put(done, 'data-ink', 'big'); }
  const nx = m.next && !wi ? m.next.it.name : end && c.day.hotel && window.HOTELS?.[c.day.hotel] ? words(HOTELS[c.day.hotel].jp) : '', next = nx || done ? h('div.u-next', null, nx ? h('div', G('float'), h('small', { 'data-ink': 'small' }, end ? '今晚住' : '下一站'), h('b' + (size(nx, 5, 7, 20) ? '.' + size(nx, 5, 7, 20) : ''), { 'data-ink': 'big' }, phrase(nx))) : h('div'), done) : null;
  const how = says.concat(short).filter(Boolean), howEl = how.length ? h('p.u-how', null, how.map((t, i) => h('span', null, t.replace(/\n/g, '，')))) : null;
  let body;
  if (conf) {
    const a = q('.alert'), why = $$('.why', a).map(text), al = $$('.gapp', st).map(text), nm = text($('b', a));
    body = [h('div.u-flood', sh('gone', { role: 'alert' }), h('p.u-lab', { 'data-ink': 'small' }, '趕不上'), h('h1.u-name' + (size(nm, 6, 8, 40) ? '.' + size(nm, 6, 8, 40) : ''), { 'data-ink': 'big' }, phrase(nm)), h('p.u-why', null, h('b', null, why[0]), al.flatMap(t => [h('br'), t]))), folds(m.lost ? m.lost.map(x => x.name) : [], '去不了了'), opts(st)];
  } else if (gap) {
    const a = q('.alert'), why = [...$$('.lab', a), ...$$('.why', a)].map(text).filter(t => !/^去不了了/.test(t)), al = $$('.gapp', st).map(text), o = opts(st); if (o) put(o, 'data-solid', '');
    body = [h('div.u-big', G('torn'), h('h1.u-place', { 'data-ink': 'big' }, '沒有班次'), when(text($('b', a)).replace(' → ', '到'))), h('p.u-gapmsg', G('plain'), why.join('。') + '。', al.flatMap(t => [h('br'), t])), folds(m.lost ? m.lost.map(x => x.name) : [], '去不了了'), o, next];
  } else {
    const sz = size(place, 5, 7, 12), bad = wi && wi.bad ? [h('span.u-tag.u-late', { 'data-g': 'late' }, '趕不上'), h('span.u-sm', null, wi.fail.it.name)] : wi && wi.gap ? [h('span.u-sm', null, '之後的路要現場查')] : [];
    body = [h('div.u-big', G('torn'), big && h('div.u-clock', { 'data-ink': 'num', role: 'timer' }, big), h('h1.u-place' + (sz ? '.' + sz : ''), { 'data-ink': 'big' }, place, toys), when(lab === '&nbsp;' ? '' : lab, wi ? (wi.t > c.now ? '多待 ' + hours(c.rem(wi.t - c.now)) : '') : hours(rem), ...bad), howEl),
      folds(newLost.length ? newLost : lost, newLost.length ? '會去不了' : '去不了了'), acts(st, broken), next];
  }
  const el = h('section.' + ['u-now', broken ? 'u-crk' : move ? 'u-gal' : ''].filter(Boolean).join('.'), null, head, h('div.u-sky', null, well), body); el.style.setProperty('--more', (pv ? 50 : 0) + (howEl && !broken ? 26 : 0) + (geo ? 150 : 0) + (lost.length > 1 ? 66 * (lost.length - 1) : 0) + 'px');
  // 下面：怎麼去、路線條、注意事項、計畫有變
  const rt = $$('button.bind[data-sheet=route],a.bind', st).map(e => { const t = text(e); chev(e); if (e.tagName === 'BUTTON' && /^怎麼去/.test(t)) { $('svg', e)?.remove(); e.prepend(ic('walk')); } return btn(e); }), strip = lane(q('.strip'), st, broken, c), bars = $$('.bar2 .askbar,.stage>.askbar', st), two = bars.filter(e => e.matches('.mapbar,.tipbar')), rest = bars.filter(e => !two.includes(e));
  for (const e of bars) { const n = $('.cnt', e); btn(e); if (n) { n.className = 'u-n'; } }
  if (conf && done) { done.replaceChildren('走了'); done.removeAttribute('data-ink'); btn(done); }
  const bk = back && h('div.u-again', G('plain'), h('span', null, back.firstChild.data), dress($('.mini', back), 'u-mini', 'sec')), info = boards.length ? h('p.u-note.u-info', broken ? sh('plain') : { 'data-g': 'card' }, boards.flatMap((t, i) => i ? [h('br'), t] : [t])) : null;
  return [el, h('div.u-below' + (broken ? '.u-crk' : ''), null, bk, conf && done, rt, info, strip, two.length > 1 ? h('div.u-two', null, two) : two, rest)];
}
const folds = (L, w) => L.length ? h('div.u-lost', { 'data-solid': true, 'data-g': 'fold', 'data-v': 92 }, h('span', null, L.join('、')), h('em', null, w)) : null;
// 趕不上、沒有班次時的按鈕：第一個是主要的
function opts(st) { const L = $$('.opt', st); if (!L.length) return null; L.forEach((e, i) => btn(e, i ? 'sec' : 'pri')); return h('div.u-opts' + (L.length === 1 ? '.u-one' : ''), null, L.map((e, i) => { if (/貼上/.test(text(e)) || L.length > 3 && i > 0 || /Google/.test(text(e))) e.classList.add('u-wide'); return e; })); }
// 試算「如果待到」的兩個按鈕
function acts(st, broken) { const a = $('[data-wi=no]', st), b = $('[data-wi=ok]', st); if (!a) return null; btn(a); if (b) btn(b, 'pri'); return h('div.u-opts.u-try' + (b ? '' : '.u-one'), broken ? null : { 'data-solid': true }, a, b); }
function ask(e, broken) { const p = $('p', e), b = $$('button', e); btn(b[0], 'pri'); btn(b[1]); p.className = 'u-note'; return h('div.u-geo', broken ? sh('plain') : { 'data-g': 'card', 'data-solid': true }, p, h('div.u-two', null, b)); }
/* 路線條：app 的 SVG 還在（拖動靠它算位置），看不見；照同樣的位置擺線、點和字。字放不下就換到線的另一邊，或往旁邊挪 */
let pen = null; const wide = (s, z) => { pen ||= document.createElement('canvas').getContext('2d'); pen.font = `400 ${z}px "Noto Sans TC","PingFang TC","Microsoft JhengHei","Hiragino Sans",sans-serif`; return pen.measureText(s).width + 2; };
function lane(s, st, broken, c) {
  if (!s) return null; const lw = $('.lw', s), sv = $('.lline', s), me = $('.me', s), ml = $('.me-l', s), hd = $('.sh', s), W = (document.documentElement.clientWidth > 620 ? 620 : document.documentElement.clientWidth) - (broken ? 48 : 76), X = v => +v / 360 * W, used = { up: [], down: [] }, out = [h('i', { 'data-g': 'rule', 'data-kind': 'bold' })];
  const word = (ls, x, row, cls = '') => { ls = ls.filter(Boolean); const w = Math.max(...ls.map(t => wide(t, 12))), fit = (l, a) => !used[l].some(r => a - w / 2 < r[1] + 5 && a + w / 2 > r[0] - 5), cl = v => Math.max(w / 2, Math.min(W - w / 2, v)); let best = null; for (const l of row === 'up' ? ['up', 'down'] : ['down', 'up']) for (const d of [0, 12, -12, 24, -24, 40, -40]) { const a = cl(cl(x) + d), far = Math.abs(a - x) + (l === row ? 0 : 24); if (fit(l, a) && (!best || far < best[2])) best = [l, a, far]; } if (!best) return false; used[best[0]].push([best[1] - w / 2, best[1] + w / 2]); out.push(h('span.u-lb.u-' + best[0] + (cls ? '.' + cls : ''), { style: `left:${(best[1] - w / 2).toFixed(1)}px;width:${Math.ceil(w)}px` }, ls.map(t => h('u', null, t)))); return true; };
  const wi = c.vm?.m?.wi, mx = X(parseFloat(me.style.left) * 3.6); out.push(h('i.u-me', { 'data-g': 'me', style: `left:${mx.toFixed(1)}px` })); word([ml ? text(ml) : '我'], mx, 'down', 'u-now2');
  for (const g of $$('.slim', sv)) { const x = X($('line', g).getAttribute('x1')); out.push(h('i.u-tk', { style: `left:${x.toFixed(1)}px` })); word([text($('text', g))], x, 'down'); }
  const names = $$('.snm', sv); $$('circle.sst', sv).forEach((k, i) => { const x = X(k.getAttribute('cx')), n = names[i], cl = k.classList, bad = cl.contains('bad'), tm = text(n?.nextElementSibling); out.push(h('i.u-dt', { 'data-g': 'dot', 'data-kind': bad ? 'skip' : cl.contains('core') ? 'fix' : cl.contains('soft') ? 'opt' : null, style: `left:${x.toFixed(1)}px` })); word([tm, text(n)], x, i % 2 ? 'down' : 'up', bad ? 'struck' : '') || word([tm], x, 'up'); });
  dress(lw, lw.className + ' u-lane'); put(lw, 'data-nodraw', ''); me.remove(); ml?.remove(); lw.append(...out);
  return h('div.u-strip', broken ? sh('plain') : { 'data-g': 'card' }, hd && h('h3', null, '下一站', h('b', null, text($('b', hd))), text($('i', hd))), lw);
}

/* ───── 摺紙：行程、更多、裡面每一頁、團員頁和面板都是一整張摺過的紙，data-fold 的每一塊是一格 ───── */
const crease = (e, kind = 'row') => { put(e, 'data-fold', kind); return e; };
const cell = (kids, kind = 'cell', cls = '') => h('div.u-cell' + cls, { 'data-fold': kind }, kids);
const cap = (t, p, back) => h('header.u-pagehd' + (back ? '.u-sub' : ''), { 'data-fold': 'head' }, back, h('h1' + (len(t) > 6 ? '.u-l' : len(t) > 4 ? '.u-m' : ''), { 'data-ink': 'big' }, t), p && h('p', null, p), h('i.u-hole2', { 'data-g': 'hole', 'data-quiet': true, 'data-m': 5.4, 'data-out': 13 }));
const low = L => h('div.u-tiles.u-low' + (L.length === 1 ? '.u-one' : ''), null, L.map(b => { b.className = 'u-tile'; return crease(b, 'tile'); }));
// 兩格並排放在最後的話，中間那道摺痕會一路拉到頁尾，下面補一小格收住
const tail = () => h('div.u-tail', { 'data-fold': 'note', 'aria-hidden': 'true' });

/* ───── 行程 ───── */
function plan(c) {
  const days = $('.days'), pv = preview($('.pvrow'), 'fold'), sub = $$('#app>p.sub', document), two = $('.two'), out = [cap('行程')];
  if (days) { days.className = 'u-days'; crease(days, 'days'); for (const b of $$('button', days)) { const on = b.classList.contains('on'); b.className = 'u-day'; put(b, 'aria-pressed', on); if (on) b.append(h('i.u-on', { 'data-g': 'here' })); } out.push(days); } if (pv) out.push(pv);
  out.push(h('div.u-list', null, $$('.stop').map(s => stop(s, c)))); for (const p of sub) { p.className = 'u-note'; out.push(crease(p, 'note')); }
  if (two) out.push(low($$('button', two)), tail()); return out;
}
function stop(s, c) {
  const k = s.classList, tg = $('.tg', s), t = $('.tcol', s), via = text($('.via', s)), name = text($('.body b', s)), tm = text(t), here = k.contains('next') && tm && c && c.hm(tm) <= c.now, lost = tg && tg.classList.contains('w'), K = lost ? 'lost' : k.contains('done') ? 'done' : k.contains('skip') ? 'skip' : k.contains('next') ? 'now' : k.contains('core') ? 'fix' : k.contains('optl') ? 'opt' : '';
  const mark = { lost: '去不了', skip: '不去了', fix: '要準時', now: here ? '現在' : c ? '接下來' : '' }[K] || (tg ? text(tg) : ''), svg = $('svg', t), note = [K === 'now' && k.contains('core') && '要準時', via].filter(Boolean).join('　'); s.className = 'u-stop is-' + (K || 'any'); crease(s, ('stop ' + K).trim());
  if (K === 'now') { put(s, 'data-g', 'lift'); put(s, 'data-kind', 'now'); }
  s.replaceChildren(h('time', null, svg || tm), h('span.u-what', null, h('span.u-nm' + (K === 'skip' ? '.struck' : '') + (K === 'now' && len(name) > 6 ? '.u-l' : ''), K === 'now' ? { 'data-ink': 'small' } : null, phrase(name)), note && h('small', null, note)), mark && h('b.u-mark', null, mark)); return s;
}

/* ───── 更多和裡面每一頁、團員頁 ───── */
// 清單的一列：原本是「字、小字、箭頭」。小字短的放右邊，長的放下面
const line = (e, side) => {
  const sv = $('svg:last-child', e), s = $(':scope>span', e), sp = s || h('span'); if (!s) { sv?.remove(); sp.append(...e.childNodes); } const sm = $('small', sp), right = side && sm && len(text(sm)) <= 9; if (right) sm.remove();
  e.replaceChildren(sp, ...(right ? [sm] : []), sv && /^M9 5l7 7-7 7$/.test(sv.firstElementChild?.getAttribute('d') || '') ? ic('go') : sv || ''); e.className = 'u-row' + (sm && !right ? ' u-long' : ''); return crease(e);
};
const item = e => { const [a, b] = e.children; e.className = 'u-row u-item' + ($('small', a) ? ' u-long' : ''); const x = b && $('.ib', b); if (x) dress(x, 'u-x', 'sec'); const m = e.querySelector(':scope>.mini'); if (m) dress(m, 'u-mini', 'sec'); return crease(e); };
const tel = e => { e.className = 'u-row u-tel'; return crease(e); };
// 一格裡面的東西：小標題、輸入框、選項、按鈕
function inner(e) {
  const c = e.classList; if (!c) return e; if (e.hidden) return e;
  if (/^(INPUT|TEXTAREA)$/.test(e.tagName)) return field(e); if (e.tagName === 'H2' || c.contains('lbl')) { const d = h('p.u-sec'), k = $$('.sub', e); d.append(text({ textContent: [...e.childNodes].filter(q => !k.includes(q)).map(q => q.textContent).join('') }), ...k); k.forEach(q => { q.className = 'u-gap'; }); return d; }
  if (c.contains('chips')) return chips(e);
  if (c.contains('pb') || c.contains('gb')) return btn(e, c.contains('pb') || c.contains('pri') ? 'pri' : 'sec'); if (c.contains('item')) return item(e); if (c.contains('tel')) return tel(e); if (c.contains('sub')) { e.className = 'u-note'; return e; } if (e.tagName === 'OL') { e.className = 'u-ol'; $$('li', e).forEach((q, i) => { q.prepend(h('b', null, i + 1)); }); return e; } if (e.tagName === 'P') e.className = 'u-note u-ink'; return e;
}
// 一排按鈕：原本的 .row，輸入框要包起來，位置不變
const rowOf = e => { const k = [...e.children].map(inner), L = k.filter(q => q.matches('.u-btn,.u-fld')), n = k.filter(q => !L.includes(q)); return [h(L.length > 1 ? 'div.u-two' : 'div', null, L), n]; };
// 一段東西分成幾格：清單的一列、電話自己一格，其他的放同一格。title：小標題開頭的那種，每一個小標題一格
function cells(L, kind = 'cell') {
  const out = [], titled = L[0]?.classList.contains('lbl'); let now = null; const add = x => { if (!now) out.push(now = cell([], kind)); now.append(x); };
  for (const e of L) { if (e.nodeType !== 1) continue; if (titled && e.classList.contains('lbl')) now = null; if (e.classList.contains('row')) { for (const x of rowOf(e).flat()) add(x); continue; } const x = inner(e); if (x.dataset.fold) { if (now && now.children.length === 1 && now.firstElementChild.matches('.u-sec')) now.classList.add('u-lead'); now = null; out.push(x); } else add(x); }
  return out;
}
function ticket(e) { const [k, t] = [$('.k', e), $('.t', e)], stub = $('.stub', e), rest = $$('.code,.d', e).map(q => q.classList.contains('code') ? h('strong', null, text(q)) : h('span', null, text(q))); return h('div.u-ticket', { 'data-fold': 'card' }, stub && h('div.u-stub', null, $$('.rb', stub).map(b => dress(b, 'u-ib', 'sec'))), text(k), h('b', null, text(t)), rest); }
function more(c, guest) {
  const kids = [...app.children], out = []; let head = null, grp = null; const end = () => { if (grp) { out.push(...cells(grp)); grp = null; } };
  if (guest) { const st = $('.stage'), al = $('.alert', st), p = $('.acts .pb', st); head = cap(text($('.hd b', st)), text($('.hd span', st))); if (al) out.push(h('div.u-cell.u-meet', { 'data-fold': 'card' }, h('p.u-sec', null, text($('.lab', al))), $('.huge', al) && h('b', { 'data-ink': 'num' }, text($('.huge', al))), text($('.why', al)) && h('strong', null, text($('.why', al))), p && btn(p, 'pri'))); }
  for (const e of kids) {
    const k = e.classList;
    if (k.contains('stage')) continue; if (k.contains('hd')) { const b = $('.back', e), t = text($('div>b', e)), p = text($('div>span', e)), ib = $$('.ib', e); if (b) { b.replaceChildren(ic('back')); b.className = 'u-back'; } head = cap(t, p, b); if (ib.length) out.push(low(ib.map(x => { x.append(x.getAttribute('aria-label')); return x; }))); continue; }
    if (k.contains('tiles')) { end(); const N = { wallet: 'ticket', money: 'yen', group: 'team', sos: 'sos' }; e.className = 'u-tiles'; for (const b of $$('button', e)) { const n = N[b.dataset.sub], t = text(b), s = $('svg', b); b.className = 'u-tile u-t-' + n; crease(b, 'tile'); if (n === 'sos') { put(b, 'data-g', 'lift'); put(b, 'data-kind', 'ink'); } b.replaceChildren(s, t); } out.push(e); continue; }
    if (k.contains('tonight')) { end(); const [a, b, i] = e.children; e.className = 'u-tonight'; crease(e, 'card'); e.replaceChildren(h('span', null, text(a), h('b', null, words(text(b)))), h('small', null, text(i)), ic('go')); const t = out.findIndex(q => q.matches('.u-tiles')); out.splice(t < 0 ? out.length : t, 0, e); continue; }
    if (k.contains('menu')) { end(); e.className = 'u-menu'; for (const b of $$('button', e)) line(b, true); out.push(e); continue; }
    if (k.contains('ticket')) { end(); out.push(ticket(e)); continue; }
    if (k.contains('tel')) { end(); out.push(tel(e)); continue; }
    if (k.contains('calc')) { end(); const i = $('input', e), cur = $('.cur', e), eq = $('.eq', e); eq.className = 'u-eq'; cur.className = 'u-cur'; out.push(cell([h('div', null, field(i), cur), eq], 'card', '.u-calc')); continue; }
    if (k.contains('linemap')) { end(); e.className = 'u-list'; for (const s of $$('.stop', e)) stop(s, null); out.push(e); continue; }
    if (k.contains('fold')) { end(); const f = $('.fh', e), open = f.getAttribute('aria-expanded') === 'true', rest = [...e.children].filter(q => q !== f); line(f); e.className = 'u-fold' + (open ? ' is-open' : ''); e.replaceChildren(f, ...cells(rest)); out.push(e); continue; }
    if (k.contains('panel')) { const t = $$('.todo', e); if (t.length) { end(); out.push(h('div.u-menu', null, t.map(todo))); continue; } const hd = grp && grp.length === 1 && grp[0].tagName === 'H2' ? [grp[0]] : (end(), []); grp = null; out.push(...cells([...hd, ...e.children])); continue; }
    if (k.contains('ver')) { end(); const b = $('button', e); b.className = ''; e.className = 'u-note u-ver'; out.push(crease(e, 'note')); continue; }
    if (k.contains('lk')) { end(); out.push(low([e]), tail()); continue; }
    if (e.tagName === 'H2') { end(); grp = [e]; continue; } if (grp) { grp.push(e); continue; } if (k.contains('sub')) { e.className = 'u-note'; out.push(crease(e, 'note')); continue; } if (e.tagName === 'TEXTAREA' || k.contains('row')) { grp = [e]; continue; } out.push(e);
  }
  end(); return [head, ...out].filter(Boolean);
}
function todo(e) { const i = $('input', e), d = $('div', e), s = h('span'); s.append(...d.childNodes); i.className = 'u-off'; e.className = 'u-row u-long' + (e.classList.contains('done') ? ' is-done' : '') + (e.classList.contains('due') ? ' is-due' : ''); e.replaceChildren(i, h('i.u-box', { 'data-g': 'tick', 'aria-checked': i.checked }), s); return crease(e); }

/* ───── 底部面板 ───── */
let shown = false, from = null, kept = 0;
// 面板裡一段一格：標題和下面的說明是第一格，清單一列一格，最後的按鈕一格
function pack(L) {
  const out = []; let now = null, lead = false; const open = (kind, cls) => { out.push(now = cell([], kind, cls)); lead = false; return now; };
  for (const x of L) {
    if (!x) continue; if (x.dataset.fold) { now = null; out.push(x); continue; }
    if (x.matches('.u-two:has(.u-btn),.u-btn')) { now = null; if (x.matches('.u-two')) { x.classList.add('u-act'); out.push(crease(x, 'act')); } else out.push(cell(x, 'act', '.u-act')); continue; }
    if (x.matches('.u-sec')) { open('cell').append(x); lead = true; continue; }
    if (x.matches('.u-p')) { (lead ? now : open('cell')).append(x); now = null; lead = false; continue; }
    if (!now || now.dataset.fold === 'head' && x.matches('.u-fld,.u-line')) open(out.length ? 'cell' : 'head', out.length ? '' : '.u-first'); now.append(x);
  } return out;
}
function sheet() {
  const s = sheetEl, open = !s.hidden, sb = $('.sb', s), full = $('.desk', s), box = sb || full; app.inert = tabsEl.inert = open;
  if (!open) { if (shown) { shown = false; kept = 0; const f = from; from = null; if (f && document.activeElement === B) (f.k ? $(f.k) : null)?.focus({ preventScroll: true }); } return; }
  if (!box || box.dataset.over) return; const was = shown; shown = true;
  if (!was) { const a = document.activeElement, d = a && (app.contains(a) || lastBtn && performance.now() - lastBtn.t < 700) ? (app.contains(a) ? a : lastBtn.e).dataset : null; from = d ? { k: ['sheet', 'id', 'desk', 'sub'].filter(k => d[k]).map(k => `[data-${k}="${CSS.escape(d[k])}"]`).join('') || null } : null; }
  if (full) desk(full); else {
    const n = $('.sbi', sb), g = $('.grab', n), bd = $('.bd', s); if (bd) bd.classList.add('wu-veil'); if (g) { dress(g, 'u-grip', 'grip'); sb.prepend(g); }
    n.replaceChildren(...pack([...n.children].flatMap(part))); if (was) n.scrollTop = kept; else kept = 0;
    n.addEventListener('scroll', () => { kept = n.scrollTop; }, { passive: true });
  }
  const t = $('h2', box); if (t) { t.id = 'wu-name'; put(box, 'aria-labelledby', 'wu-name'); } else put(box, 'aria-label', '面板'); put(box, 'role', 'dialog'); put(box, 'aria-modal', 'true'); box.tabIndex = -1; put(box, 'data-over', 'sheet'); if (document.activeElement === B || app.contains(document.activeElement)) box.focus({ preventScroll: true });
}
const two = e => { const k = [...e.children]; k.forEach(b => btn(b, b.classList.contains('pri') ? 'pri' : 'sec')); return k.length > 1 ? h('div.u-two' + (len(text(k[1])) > 9 ? '.u-uneven' : ''), null, k) : k[0]; };
function part(e) {
  const k = e.classList; if (k.contains('st')) { const t = $('#askel', e); if (t) { t.remove(); t.className = ''; } const s = text(e), a = h('h2' + (len(s) > 10 ? '.u-l' : ''), { 'data-ink': 'big' }, len(s) > 10 && s.includes('：') ? [s.slice(0, s.indexOf('：') + 1), h('wbr'), s.slice(s.indexOf('：') + 1)] : s); return t ? [a, h('p.u-sub', null, '已經等了 ', t)] : a; }
  if (k.contains('ty')) return h(k.contains('tiph') ? 'p.u-sec.u-ink' : 'p.u-sub', null, text(e)); if (k.contains('lt')) return h('p', null, h('b', null, text(e)));
  if (k.contains('res') || k.contains('ans')) { e.className = 'u-ink'; return e; } if (k.contains('sub')) { e.className = 'u-sub'; return e; } if (k.contains('tip')) return h('p.u-p', null, text(e));
  if (k.contains('rowb')) { const b = $('b', e), s = $('span', e), m = $$('.mini', e).map(x => dress(x, 'u-mini', 'sec')), off = b.classList.contains('off'), th = k.contains('th'), on = k.contains('on'); b.className = off ? 'struck' : ''; const wrap = h('span', null, e.tagName === 'BUTTON' ? text(b) : off ? h('s', null, text(b)) : text(b), s && h('small', null, text(s))); e.className = 'u-row' + (s ? ' u-long' : ''); crease(e); e.replaceChildren(wrap, ...m, ...(th ? [h('i.u-box', { 'data-g': 'tick', 'aria-checked': on })] : e.tagName === 'BUTTON' ? [ic('go')] : [])); return th && on && e.dataset.theme === 'white-universe' ? [e, effect()] : e; }
  if (k.contains('menu')) return $$('button', e).map(b => line(b)); if (k.contains('grid')) return two(e);
  if (k.contains('stepper')) { const [s, a, b, z] = e.children; e.className = 'u-step'; b.className = ''; for (const [x, i] of [[a, 'minus'], [z, 'plus']]) { dress(x, '', 'sec'); x.replaceChildren(ic(i)); } return crease(e); }
  if (k.contains('mrow')) { const i = $('input', e), x = $('.ib', e), ch = $('.chips', e); e.className = 'u-cell'; if (x) dress(x, 'u-ib', 'sec'); e.replaceChildren(h('div.u-line', null, field(i), x), chips(ch)); return crease(e, 'cell'); }
  if (k.contains('row')) { const i = $('input', e); if (!i) return e; const w = h('div.u-line'); for (const n of [...e.childNodes]) w.append(n === i ? field(i) : h('span', null, text(n))); return w; }
  if (e.tagName === 'TEXTAREA' || e.tagName === 'INPUT') return field(e); if (k.contains('mi')) return h('p.u-p', null, h('b', null, text($('b', e))), h('br'), text($('p', e)));
  if (k.contains('rtl')) { const n = $('.num', e); return h('div.u-row.u-rtl', { 'data-fold': 'row' }, h('span', null, text($('b', e))), h('b', null, ...n.childNodes)); }
  if (k.contains('wx')) { e.className = 'u-wxs'; for (const d of e.children) { const t = text($('.h', d)), g = $('svg', d), wet = d.classList.contains('wet'); d.className = wet ? 'is-wet' : ''; d.replaceChildren(t, g, h('b', null, text($('.c', d))), h(wet ? 'b.u-pp' : 'span', null, text($('.p', d)))); } return crease(e); }
  if (k.contains('rmap')) return route(e); return e;
}
// 給櫃檯看：一整張紙蓋滿，摺成幾格
function desk(d) { const x = $('.x', d), jp = text($('.jp', d)), en = text($('.en', d)), cc = $$('.cc', d).map(c => cell([h('div.u-code', null, text($('.code', c))), h('p.u-sub', null, text($('.cd', c)))], 'card')), kv = $('.kv', d); kv.className = ''; dress(x, 'u-ib u-close', 'sec'); d.className = 'desk u-desk'; d.replaceChildren(h('div.u-in', null, cell([x, h('p.u-sub', null, '今晚住'), h('h2' + (len(jp) > 10 ? '.u-l' : ''), { 'data-ink': 'big' }, phrase(jp)), h('p', null, en)], 'head', '.u-first'), cc, cell(kv, 'cell', '.u-rest'))); }
// 路線圖：一站一格，格子裡是這一站、接下來怎麼走、經過哪幾站；車的路線不用顏色分，寫名字
function route(e) {
  const R = []; let S = null; const at = () => S || (R.push(S = h('div.u-stn', { 'data-fold': 'row' })), S), go = r => {
    if (r.tagName === 'DETAILS') { const s = $('summary', r), kids = [...r.children].filter(q => q !== s), d = h('details.u-stops'); d.append(h('summary', null, text($('.c', s))), h('p', null, kids.map(q => text($('.t', q)) + ' ' + text($('.c', q))).map((t, i) => (i ? '、' : '') + t.trim()))); at().append(d); return; }
    const c = r.classList, t = text($('.t', r)), b = $('.c', r); if (c.contains('s')) { const l = at().lastElementChild; if (l?.classList.contains('u-stops')) l.append('、' + (t ? t + ' ' : '') + text(b)); else at().append(h('div.u-stops', null, '經過 ' + (t ? t + ' ' : '') + text(b))); return; }
    if (c.contains('you')) { at().append(h('div.u-leg.is-at', null, h('i.u-dot', { 'data-g': 'dot', 'data-kind': 'now' }), h('b', null, text(b)))); return; }
    const a = $('a.mini', b), here = $('.here', b), xf = $('.xf', b), nm = $('b', b); if (a) dress(a, 'u-mini', 'sec');
    if (c.contains('n')) { S = null; const sub = [...b.children].filter(q => q.tagName === 'SPAN' && q !== xf).map(text).join('　'); at().append(h('div.u-leg' + (c.contains('past') ? '.is-past' : ''), null, h('i.u-dot', { 'data-g': 'dot', 'data-kind': c.contains('at') ? 'now' : c.contains('past') ? 'done' : c.contains('sm') ? null : 'fix' }), h('time', null, t), h('div', null, h('b', null, text(nm)), [here && text(here), xf && text(xf), sub].filter(Boolean).map(q => h('small', null, q))), a)); return; }
    const ln = $('.ln', b), bd = $('.brd', b), w = $('.wk', b); at().append(h('div.u-leg.is-ride', null, h('time', null, t.replace(/開$/, ' 開')), h('div', null, w ? h('span', null, text(w)) : [h('span', null, ln && text(ln) !== text(nm) ? text(ln) + '　' : '', text(nm), $('.tg', b) && '（估）'), bd && h('small', null, text(bd))]), a));
  }; for (const r of [...e.children]) go(r); return R;
}
// 「外觀」裡白宇宙下面多一個開關：紙和黑洞的效果。跟樣本頁的「外觀」一樣，關掉就是省電的簡單版
const fx = () => { try { return localStorage.getItem(FX) !== '0'; } catch { return true; } }, allowed = () => fx() && new URLSearchParams(location.search).get('fx') !== '0';
function effect() { const v = fx(), i = h('i.u-sw', { 'data-g': 'sw', 'data-v': +v, 'aria-checked': v }), b = h('button.u-row.u-long', { 'data-fold': 'row', role: 'switch', 'aria-checked': v }, h('span', null, '紙和黑洞的效果', h('small', null, '關掉比較省電，內容一樣')), i); b.addEventListener('click', () => { const v = !fx(); try { localStorage.setItem(FX, v ? '1' : '0'); } catch { } for (const q of [b, i]) q.setAttribute('aria-checked', v); i.dataset.v = +v; v ? paper.on() : paper.off(); }); return b; }

/* ───── 分頁列 ───── */
function tabs() { const t = tabsEl; put(t, 'data-over', 'tabs'); for (const b of $$('button', t)) { put(b, 'data-g', 'shard'); put(b, 'data-kind', 'tab'); const on = b.hasAttribute('aria-current'), i = $('.u-here', b); if (on && !i) b.prepend(h('i.u-here', { 'data-g': 'here' })); else if (!on && i) i.remove(); } }

/* ───── 跟 app 接起來 ───── */
function build(c, guest) {
  let L; if (guest) L = more(null, true); else if (c.tab === 'now') { const st = $('.stage'); if (!st) return; L = now(st, c); } else L = c.tab === 'plan' ? plan(c) : more(c);
  app.replaceChildren(...L); app.classList.add('wu');
}
// 重畫的時候頁面會先變短，捲到哪裡自己記，換好再放回去。拖路線條時改成讓線留在手指底下
let top = 0, grab = null; app.addEventListener('scroll', () => { top = app.scrollTop; }, { passive: true });
app.addEventListener('pointerdown', e => { grab = want && e.target.closest?.('.u-lane') ? e.target.closest('.u-lane').getBoundingClientRect().top : null; }, { capture: true, passive: true });
let pad = 0; const stay = c => {
  if (!top && !pad && grab === null) return;      // 沒有捲過：什麼都不用量，省一次排版
  const wi = c.tab === 'now' && c.vm?.m?.wi, b = wi && $('.u-below'), l = b && grab !== null && $('.u-lane'); if (!wi) { pad = 0; if (!c.drag) grab = null; } if (b && pad) b.style.paddingBottom = pad + 'px'; app.scrollTop = top;
  if (l) { const go = app.scrollTop + l.getBoundingClientRect().top - grab, lack = go - (app.scrollHeight - app.clientHeight); if (lack > 0) { pad += Math.ceil(lack); b.style.paddingBottom = pad + 'px'; } app.scrollTop = go; } if (!c.drag) grab = null; top = app.scrollTop;
};
const canvas = v => { for (const e of $$('.wu-paper,.wu-tall', B)) e.style.display = v; };
const lit = () => { canvas(''); if (!paper) paper = room(app, { on: allowed() }); else if (allowed() && !paper.on_) paper.on(); };
const look = () => watch.observe(B, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
export function guest() { want = true; page = 'guest'; build(null, true); tabs(); look(); Promise.resolve().then(() => { sheet(); lit(); }); }
export function after(c) {
  ctx = c; if (paper?.engine) paper.engine.rush = !!c.drag; const first = !want; want = true; const key = c.tab + '|' + (c.tab === 'more' ? $('.hd b')?.textContent : '') + '|' + (c.tab === 'plan' ? '' : c.cur); build(c, false); tabs(); if (first) look();
  const moved = key !== page && !first; page = key; if (moved) top = app.scrollTop = 0; else if (!first) stay(c); Promise.resolve().then(() => { if (!want) return; const leap = performance.now() - leapAt < 500; leapAt = -1e9; sheet(); if (paper && paper.on_ && (moved || leap)) paper.turn(() => { }, leap ? 'turn' : 'hop'); lit(); });
}
export function leap() { leapAt = performance.now(); }
export function off() {
  want = false; page = ''; watch.disconnect(); paper?.off(); canvas('none'); app.classList.remove('wu'); app.inert = tabsEl.inert = false; shown = false; tabsEl.removeAttribute('data-over'); for (const b of $$('button', tabsEl)) { for (const k of ['data-g', 'data-kind', 'data-down']) b.removeAttribute(k); $('.u-here', b)?.remove(); }
}
// 面板是 app 畫完頁面以後才畫的，團員頁不會叫 after，兩個都在這裡補。同一個工作裡做完，不會先看到沒有補的樣子
const watch = new MutationObserver(() => { if (!want) return; sheet(); if (B.dataset.tab === 'guest' && $('.stage')) { build(null, true); tabs(); page = 'guest'; lit(); } });
// 「走了」「不去…了」和趕不上時選的解法：走完整換頁
let lastBtn = null; document.addEventListener('click', e => { if (!want) return; const b = e.target.closest?.('button,a'); if (!b) return; if (app.contains(b)) lastBtn = { e: b, t: performance.now() }; if (b.matches('[data-done],[data-skipit],[data-rx]')) leap(); }, true);
// app 往下拖就關面板，看的是 .sb 有沒有捲；現在捲的是裡面那一層，捲到一半的時候不要讓它關
sheetEl.addEventListener('touchstart', e => { const n = e.target.closest?.('.sbi'); if (want && n && n.scrollTop > 0) e.stopPropagation(); }, { passive: true });
export const debug = { get paper() { return paper; } };
