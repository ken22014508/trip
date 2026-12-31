// 把任何文字變成毛筆的一筆一筆。數字和冒號是自己設計的筆順；其他的字拿系統字型畫大、細化成骨架，
// 認出橫豎撇捺點鉤折，再照每一種筆畫的寫法給輕重。輸出直接交給 brush.js 的 Ink.stroke。
// 裡面的座標：字框左上角是 (0,0)，一個字高是 1，y 往下。
import { rnd, clamp, sat, mix, ss } from './kit.js';

let FONT = '"Noto Sans TC","Microsoft JhengHei","PingFang TC","Hiragino Sans","Noto Sans CJK TC","Heiti TC",sans-serif';
const EM = 176, PAD = 30, SZ = EM + PAD * 2, BASE = .88, DEG = Math.PI / 180;
const hyp = Math.hypot, dist = (a, b) => hyp(a[0] - b[0], a[1] - b[1]);
const turn = (a, b) => { let d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
const plen = p => { let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i], p[i - 1]); return s; };
// 沿著折線走 s 這麼遠的那一點
const at = (p, s) => { if (s <= 0) return p[0]; for (let i = 1; i < p.length; i++) { const d = dist(p[i], p[i - 1]); if (s <= d && d > 0) { const t = s / d; return [mix(p[i - 1][0], p[i][0], t), mix(p[i - 1][1], p[i][1], t)]; } s -= d; } return p[p.length - 1]; };
const even = (p, step) => { const L = plen(p), n = Math.max(1, Math.round(L / step)), o = [p[0]]; let i = 1, acc = 0; for (let k = 1; k < n; k++) { const s = L * k / n; while (i < p.length - 1 && acc + dist(p[i], p[i - 1]) < s) { acc += dist(p[i], p[i - 1]); i++; } const d = dist(p[i], p[i - 1]) || 1, t = sat((s - acc) / d); o.push([mix(p[i - 1][0], p[i][0], t), mix(p[i - 1][1], p[i][1], t)]); } o.push(p[p.length - 1]); return o; };
const calm = (p, k) => { for (; k--;) p = p.map((q, i) => i && i < p.length - 1 ? [(p[i - 1][0] + 2 * q[0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * q[1] + p[i + 1][1]) / 4] : q); return p; };

/* ───── 一、從系統字型找出骨架 ───── */
let cx = null; const NB = [-SZ, -SZ + 1, 1, SZ + 1, SZ, SZ - 1, -1, -SZ - 1];     // 上、右上、右、右下、下、左下、左、左上
const LUT = [0, 1].map(k => Uint8Array.from({ length: 256 }, (_, c) => { const p = i => c >> (i & 7) & 1; let b = 0, a = 0; for (let i = 0; i < 8; i++) { b += p(i); a += !p(i) && p(i + 1) ? 1 : 0; } return b >= 2 && b <= 6 && a === 1 && (k ? !(p(0) && p(2) && p(6)) && !(p(0) && p(4) && p(6)) : !(p(0) && p(2) && p(4)) && !(p(2) && p(4) && p(6))) ? 1 : 0; }));
function ctx2d() { if (!cx) { const c = document.createElement('canvas'); c.width = c.height = SZ; cx = c.getContext('2d', { willReadFrequently: true }); cx.fillStyle = '#000'; } cx.font = `300 ${EM}px ${FONT}`; cx.textBaseline = 'alphabetic'; return cx; }
const advs = new Map(), adv = ch => { let a = advs.get(ch); if (a === undefined) { a = ctx2d().measureText(ch).width / EM; advs.set(ch, a); } return a; };
const CJK = /[\u2e80-\u2fdf\u3005-\u3007\u3400-\u9fff\uf900-\ufaff]|[\ud840-\ud8bf]/, KANA = /[\u3040-\u30ff\uff66-\uff9f]/, HIRA = /[\u3040-\u309f]/;

const cache = new Map();
function bones(ch) { let b = cache.get(ch); if (!b) { const g = make(ch); let r; do r = g.next(); while (!r.done); b = r.value; cache.set(ch, b); } return b; }
// 一個字的骨架。分幾段做，中間可以停下來讓畫面先動
function* make(ch) {
  const c = ctx2d(), A = adv(ch), N = SZ * SZ; c.clearRect(0, 0, SZ, SZ); c.fillText(ch, PAD + (A > 1.3 ? (1.3 - A) * EM / 2 : 0), PAD + BASE * EM);
  const px = c.getImageData(0, 0, SZ, SZ).data, m = new Uint8Array(N); let on = [];
  for (let i = 0; i < N; i++) if (px[i * 4 + 3] > 120) { const x = i % SZ, y = i / SZ | 0; if (x > 1 && y > 1 && x < SZ - 2 && y < SZ - 2) { m[i] = 1; on.push(i); } }
  const none = { S: [], adv: A, total: 0, w: .04 }; if (!on.length) return none;
  yield 0;
  // 細化：一層一層剝掉邊緣，剩一個像素寬
  // 小圓點（標點、i 的點）先挑出來，不然會被剝光
  const full = m.slice(), area = on.length, dots = [], tag = new Uint8Array(N); let cut = 1;
  for (const i of on) if (!tag[i]) { const q = [i]; tag[i] = 1; let a = SZ, b = 0, c = SZ, d = 0; for (let k = 0; k < q.length; k++) { const t = q[k], x = t % SZ, y = t / SZ | 0; if (x < a) a = x; if (x > b) b = x; if (y < c) c = y; if (y > d) d = y; for (let j = 0; j < 8; j++) { const u = t + NB[j]; if (full[u] && !tag[u]) { tag[u] = 1; q.push(u); } } } const W = b - a + 1, H = d - c + 1; if (Math.max(W, H) < EM * .2 && Math.max(W, H) < 1.45 * Math.min(W, H) && q.length > W * H * .7) { dots.push([(a + b + 1) / 2, (c + d + 1) / 2, (W + H) / 2]); for (const t of q) m[t] = 0; } }
  on = on.filter(i => m[i]);
  while (cut) { cut = 0; for (let k = 0; k < 2; k++) { const del = []; for (const i of on) { let b = 0; for (let j = 0; j < 8; j++) b |= m[i + NB[j]] << j; if (LUT[k][b]) del.push(i); } if (del.length) { for (const i of del) m[i] = 0; on = on.filter(i => m[i]); cut = 1; } } }
  yield 0;
  // 斜的鄰居只有在沒有正的可以走時才算，每一點就只有一條路
  const near = i => { const o = []; for (let j = 0; j < 8; j += 2) if (m[i + NB[j]]) o.push(i + NB[j]); for (let j = 1; j < 8; j += 2) if (m[i + NB[j]] && !m[i + NB[j - 1]] && !m[i + NB[(j + 1) & 7]]) o.push(i + NB[j]); return o; };
  const own = new Int32Array(N).fill(-1), seen = new Uint8Array(N), nodes = [], edges = [], deg = new Map(); for (const i of on) deg.set(i, near(i));
  for (const i of on) if (own[i] < 0 && deg.get(i).length !== 2) { const g = [i], n = nodes.length; own[i] = n; if (deg.get(i).length > 2) for (let q = 0; q < g.length; q++) for (let j = 0; j < 8; j++) { const t = g[q] + NB[j]; if (m[t] && own[t] < 0 && deg.get(t).length > 2) { own[t] = n; g.push(t); } } let x = 0, y = 0; for (const q of g) { x += q % SZ; y += q / SZ | 0; } nodes.push({ x: x / g.length, y: y / g.length, px: g }); }
  const P = i => [i % SZ, i / SZ | 0], C = n => [nodes[n].x, nodes[n].y];
  nodes.forEach((nd, n) => { for (const i of nd.px) for (let q of deg.get(i)) { if (own[q] === n || seen[q]) continue; const p = [C(n)]; let from = i; if (own[q] >= 0) { if (own[q] > n) edges.push({ a: n, b: own[q], p: [C(n), C(own[q])] }); continue; } while (own[q] < 0) { seen[q] = 1; p.push(P(q)); const o = deg.get(q), t = o[0] === from ? o[1] : o[0]; from = q; q = t; } p.push(C(own[q])); edges.push({ a: n, b: own[q], p }); } });
  for (const i of on) if (own[i] < 0 && !seen[i]) { const p = [P(i)]; let from = i, q = deg.get(i)[0]; seen[i] = 1; while (q !== i && !seen[q]) { seen[q] = 1; p.push(P(q)); const o = deg.get(q), t = o[0] === from ? o[1] : o[0]; from = q; q = t; } p.push(P(i)); nodes.push({ x: p[0][0], y: p[0][1], px: [i] }); edges.push({ a: nodes.length - 1, b: nodes.length - 1, p, ring: 1 }); }
  nodes.forEach((nd, n) => { if (nd.px.length === 1 && deg.get(nd.px[0]).length === 0) { nodes.push({ x: nd.x + 1, y: nd.y + 1, px: [] }); edges.push({ a: n, b: nodes.length - 1, p: [C(n), [nd.x + 1, nd.y + 1]], pt: 1 }); } });
  const w = clamp(on.length ? (area - dots.reduce((t, d) => t + d[2] ** 2 * .8, 0)) / on.length : 10, 3, 26);                                 // 這個字型的筆畫有多粗
  // 剪掉毛刺，把被拆成兩個的交叉點併回一個
  let E = edges, inc; const count = () => { inc = nodes.map(() => 0); for (const e of E) { inc[e.a]++; inc[e.b]++; } };
  for (let go = 1, k = 0; go && k < 40; k++) { go = 0; count(); let best = null, bl = 1e9; for (const e of E) { if (e.ring || e.pt) continue; const L = e.L ??= plen(e.p), ia = inc[e.a], ib = inc[e.b]; if (e.a === e.b ? L < 3 * w : (ia === 1) !== (ib === 1) ? Math.max(ia, ib) > 2 && L < .85 * w : ia > 2 && ib > 2 && L < 1.2 * w) if (L < bl) { bl = L; best = e; } }
    if (best) { go = 1; E = E.filter(e => e !== best); const { a, b } = best; if (a !== b && inc[a] > 1 && inc[b] > 1) { const A0 = nodes[a], B0 = nodes[b]; A0.x = (A0.x + B0.x) / 2; A0.y = (A0.y + B0.y) / 2; for (const e of E) { if (e.a === b) e.a = a; if (e.b === b) e.b = a; if (e.a === a) e.p[0] = [A0.x, A0.y]; if (e.b === a) e.p[e.p.length - 1] = [A0.x, A0.y]; e.L = undefined; } } } }
  count(); for (const e of E) { e.p = [e.p[0], ...calm(e.p, 3).slice(1, -1), e.p[e.p.length - 1]]; e.L = plen(e.p); }
  // 兩筆斜斜地交叉，會黏成一小段再分開；順著看兩邊接得起來，就是一個叉
  const out = (e, n, s) => { const p = e.a === n ? e.p : e.p.slice().reverse(); return [at(p, .9 * w), at(p, s * w)]; };
  for (const e of E.slice()) if (!e.ring && !e.pt && e.a !== e.b && inc[e.a] === 3 && inc[e.b] === 3 && e.L < 2.8 * w && E.includes(e)) {
    const u = E.filter(q => q !== e && (q.a === e.a || q.b === e.a) && q.L > w).map(q => out(q, e.a, 2.6)), v = E.filter(q => q !== e && (q.a === e.b || q.b === e.b) && q.L > w).map(q => out(q, e.b, 2.6)); if (u.length < 2 || v.length < 2) continue;
    const fit = (a, b) => { const l = dist(a[0], a[1]) || 1, x = (a[0][0] - a[1][0]) / l, y = (a[0][1] - a[1][1]) / l, d = turn(Math.atan2(y, x), Math.atan2(b[1][1] - b[0][1], b[1][0] - b[0][0])) / DEG; return d < 32 && Math.abs((b[0][0] - a[0][0]) * y - (b[0][1] - a[0][1]) * x) < .8 * w; };
    if (fit(u[0], v[0]) && fit(u[1], v[1]) || fit(u[0], v[1]) && fit(u[1], v[0])) { const A0 = nodes[e.a], B0 = nodes[e.b], x = (A0.x + B0.x) / 2, y = (A0.y + B0.y) / 2, a = e.a, b = e.b; A0.x = x; A0.y = y; A0.wide = e.L / 2; E = E.filter(q => q !== e); for (const q of E) { if (q.a === b) q.a = a; if (q.b === b) q.b = a; if (q.a === a) q.p[0] = [x, y]; if (q.b === a) q.p[q.p.length - 1] = [x, y]; q.L = plen(q.p); } count(); }
  }
  yield 0;
  // 交叉的地方，方向最順的兩段接成同一筆。端點編號：第幾段 ×2 ＋ 哪一頭
  const link = new Int32Array(E.length * 2).fill(-1), ends = nodes.map(() => []), side = (id, s) => { const e = E[id >> 1]; return at(id & 1 ? e.r ??= e.p.slice().reverse() : e.p, s); };
  E.forEach((e, i) => { if (!e.ring) { ends[e.a].push(i * 2); ends[e.b].push(i * 2 + 1); } });
  // 交叉點附近細化會歪，所以主要看遠一點的方向；一出去就轉彎的，才看近的
  const far = id => { const L = E[id >> 1].L, a = side(id, Math.min(1.3 * w, L * .35)), b = side(id, Math.min(3.2 * w, L)), t = Math.atan2(b[1] - a[1], b[0] - a[0]), o = side(id, 0), c = side(id, Math.min(1.1 * w, L)); return { t, a, n: Math.atan2(c[1] - o[1], c[0] - o[0]) }; };
  ends.forEach(o => { if (o.length === 2) { link[o[0]] = o[1]; link[o[1]] = o[0]; } else if (o.length > 2) { const d = o.map(far), q = []; for (let i = 0; i < o.length; i++) for (let j = 0; j < i; j++) { const [u, v] = Math.sin(d[i].t) < Math.sin(d[j].t) ? [d[i], d[j]] : [d[j], d[i]], off = Math.abs((u.a[0] - v.a[0]) * Math.sin(u.t) - (u.a[1] - v.a[1]) * Math.cos(u.t)) / w; let dev = turn(u.t, v.t + Math.PI) / DEG + Math.max(0, off - .8) * 30;
    if (Math.sin(u.t) < -.7 && Math.cos(v.t) < -.15 && Math.sin(v.t) > .3) dev -= 10;                       // 上面下來往左撇出去的，優先接（人、大）
    if (Math.cos(v.t) < -.9 && Math.cos(u.t) > .2 && Math.sin(u.t) < -.35) dev += 25;                       // 撇的尾巴碰到別人的橫，不算同一筆
    dev = Math.min(dev, turn(u.n, v.n + Math.PI) / DEG + 16); if (dev < 46) q.push([dev, o[i], o[j]]); } q.sort((a, b) => a[0] - b[0]); for (const [, a, b] of q) if (link[a] < 0 && link[b] < 0) { link[a] = b; link[b] = a; } } });
  const used = new Uint8Array(E.length), chains = [];
  const walk = id => { const p = [], first = id; let last = id, loop = 0; for (;;) { const e = E[id >> 1], L = e.L, a = id, b = id ^ 1, cutAt = t => { const n = t & 1 ? e.b : e.a; return inc[n] < 2 || e.ring ? 0 : Math.min((inc[n] === 2 ? .5 : link[t] < 0 ? 1.2 : 1.45) * w + (nodes[n].wide || 0), L * .36); }; used[id >> 1] = 1; const c0 = cutAt(a), c1 = cutAt(b), q = even(id & 1 ? e.r ??= e.p.slice().reverse() : e.p, 2); let s = 0; q.forEach((v, i) => { if (i) s += dist(v, q[i - 1]); if (s >= c0 && s <= L - c1) p.push(v); }); last = b; if (link[b] < 0) break; if (used[link[b] >> 1]) { loop = 1; break; } id = link[b]; } chains.push({ p, a: first, b: last, loop }); };
  for (let i = 0; i < E.length * 2; i++) if (!used[i >> 1] && link[i] < 0 && !E[i >> 1].ring) walk(i); for (let i = 0; i < E.length; i++) if (!used[i]) walk(i * 2);
  // 頭尾：接在別筆上的，照自己的方向伸到那一筆；沒接東西的，伸到字型筆畫真正的邊
  const inside = (x, y) => full[(y + .5 | 0) * SZ + (x + .5 | 0)];
  const tip = (p, id) => { const e = E[id >> 1], n = id & 1 ? e.b : e.a, a = p[0], b = at(p, 2.2 * w), l = dist(a, b) || 1, d = [(a[0] - b[0]) / l, (a[1] - b[1]) / l]; if (e.pt) return 0; if (inc[n] > 1) { const c = C(n), t = clamp((c[0] - a[0]) * d[0] + (c[1] - a[1]) * d[1], 0, 2.4 * w); p.unshift([a[0] + d[0] * t, a[1] + d[1] * t]); return 1; } let t = 0; while (t < 4 * w && inside(a[0] + d[0] * (t + 1), a[1] + d[1] * (t + 1))) t++; if (t) p.unshift([a[0] + d[0] * t, a[1] + d[1] * t]); return 0; };
  const cjk = CJK.test(ch), segs = [], K = w / EM;
  for (const q of chains) {
    let p = q.p; if (p.length < 2) p = p.length ? [p[0], [p[0][0] + 1, p[0][1] + 1]] : [side(q.a, 0), side(q.a, 99)]; let t0 = 0, t1 = 0; const ring = q.loop || E[q.a >> 1].ring;
    if (!ring) { t0 = tip(p, q.a); p.reverse(); t1 = tip(p, q.b); p.reverse(); } else { let k = 0; p.forEach((v, i) => { if (v[1] * 1.2 + v[0] * .3 < p[k][1] * 1.2 + p[k][0] * .3) k = i; }); p = [...p.slice(k), ...p.slice(0, k + 1)]; }
    p = calm(even(p, 2), 2); const n = p.length, L = plen(p), st = L / Math.max(1, n - 1), k0 = Math.max(1, Math.round(.4 * w / st)), k1 = Math.max(k0 + 2, Math.round(1.6 * w / st)), T = p.map((_, i) => { const a = Math.max(0, i - k1), b = Math.min(n - 1, i + k1), a1 = i - k0, b1 = i + k0; if (a1 - a < 2 || b - b1 < 2) return 0; return turn(Math.atan2(p[a1][1] - p[a][1], p[a1][0] - p[a][0]), Math.atan2(p[b][1] - p[b1][1], p[b][0] - p[b1][0])) / DEG; });
    // 急轉彎就是「折」，從那裡分成兩段；兩段各自拉直，交點才是真正的角
    const cs = []; for (let i = 1; i < n - 1; i++) if (T[i] > (cjk ? 48 : 62)) { let ok = 1; for (let j = Math.max(0, i - k1); j <= Math.min(n - 1, i + k1); j++) if (T[j] > T[i] || (T[j] === T[i] && j < i)) { ok = 0; break; } if (ok) cs.push(i); }
    const cut = [0, ...cs, n - 1], pts = cut.map(i => p[i]); cs.forEach((c, j) => { const a0 = Math.max(cut[j], c - k1 - k0), a1 = c - k0, b0 = c + k0, b1 = Math.min(cut[j + 2], c + k1 + k0), A1 = p[a0], A2 = p[a1], B1 = p[b0], B2 = p[b1], ux = A2[0] - A1[0], uy = A2[1] - A1[1], vx = B1[0] - B2[0], vy = B1[1] - B2[1], D = ux * vy - uy * vx; if (Math.abs(D) > 1e-3) { const t = ((B2[0] - A1[0]) * vy - (B2[1] - A1[1]) * vx) / D, X = [A1[0] + ux * t, A1[1] + uy * t]; if (dist(X, p[c]) < 1.3 * w) pts[j + 1] = X; } });
    const box = ring && cs.length > 1; const list = []; for (let j = 0; j < cut.length - 1; j++) { const a = cut[j], b = cut[j + 1], g = p.slice(j ? a + k0 : a, j < cut.length - 2 ? b - k0 + 1 : b + 1); if (j || !g.length) g.unshift(pts[j]); if (j < cut.length - 2 || g.length < 2) g.push(pts[j + 1]); list.push({ p: g.map(v => [(v[0] - PAD) / EM, (v[1] - PAD) / EM]), a: j || box ? 2 : t0, b: j < cut.length - 2 || box ? 2 : t1, ring: ring && !box }); }
    segs.push(list);
  }
  for (const [x, y, d] of dots) { const k = d * .5 / EM, X = (x - PAD) / EM, Y = (y - PAD) / EM; segs.push([{ p: [[X - k * .8, Y - k], [X, Y], [X + k * .6, Y + k]], a: 0, b: 0, dot: d / EM }]); }
  yield 0;
  const S = sort(judge(segs, K, cjk)); let total = 0; for (const s of S) for (const g of s.g) total += g.L; space(S); const F = frames(S);
  return { S, F, adv: A, total, w: K };
}

/* ───── 二、認出是哪一種筆畫 ───── */
// 端點：0 沒接東西、1 接在別筆上、2 是折角。一筆 = { g: [幾段], …}，段 = { p, k: 種類, L, a, b }
function judge(chains, w, cjk) {
  const S = [], drops = chains.some(l => { const p = l[0].p, a = p[0], b = p[p.length - 1], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; return l.length === 1 && dist(a, b) < .3 && (b[0] - a[0]) * (b[1] - a[1]) > .003 && x < .27 && y > .12 && y < .68; });   // 三點水、兩點水
  for (const list of chains) {
    // 每一段先決定往哪個方向寫：橫的由左往右，其他由上往下
    for (const s of list) { s.L = plen(s.p); const a = s.p[0], b = s.p[s.p.length - 1], dx = b[0] - a[0], dy = b[1] - a[1]; s.f = s.ring && list.length === 1 ? 1 : Math.abs(dy) < .36 * Math.abs(dx) ? Math.sign(dx) || 1 : Math.sign(dy) || 1; s.flat = Math.abs(dy) < .36 * Math.abs(dx); { const q = at(s.p, s.L / 2); if (cjk && s.flat && dx * dy < 0 && s.L > .3 && Math.abs((q[0] - (a[0] + b[0]) / 2) * dy - (q[1] - (a[1] + b[1]) / 2) * dx) / s.L ** 2 > .05 && Math.abs(dy) > .15 * Math.abs(dx)) { s.flat = false; s.f = Math.sign(dy); } }
      if (cjk && !s.flat && list.length === 1 && dx * dy < 0) { const an = Math.atan2(Math.abs(dy), Math.abs(dx)) / DEG, x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, q = at(s.p, s.L / 2), bow = Math.abs((q[0] - x) * dy - (q[1] - y) * dx) / s.L ** 2; const [lo, hi] = a[0] < b[0] ? [s.a, s.b] : [s.b, s.a]; if (an < 42 && y > .45 && bow < .03 && s.L < .6 && !lo && (hi || x < .35) || drops && an < 68 && x < .24 && y > .6 && y < .88 && s.L > .25 && s.L < .5 && !s.a && !s.b) { s.f = Math.sign(dx); s.up = 1; } } }
    // 往右上斜的橫，接著往下折（也、他）
    list.forEach((s, i) => { const a = s.p[0], b = s.p[s.p.length - 1], dx = b[0] - a[0], dy = b[1] - a[1]; if (cjk && !s.flat && dx * dy < 0 && Math.abs(dy) < .72 * Math.abs(dx) && (dx > 0 ? s.b : s.a) === 2) { const t = list[dx > 0 ? i + 1 : i - 1], [u, v] = dx > 0 ? [t.p[0], t.p[t.p.length - 1]] : [t.p[t.p.length - 1], t.p[0]]; if (v[1] - u[1] > 1.4 * Math.abs(v[0] - u[0])) { s.flat = true; s.f = Math.sign(dx); } } });
    // 鉤：最後很短的一段，跟著前一筆出去
    const n = list.length, hook = (s, t, u, ahead) => { if ((ahead ? s.b : s.a) || s.L > .3 || (ahead ? t.f : -t.f) < 0) return; const e = ahead ? s.p[s.p.length - 1] : s.p[0], c = ahead ? s.p[0] : s.p[s.p.length - 1], up = e[1] < c[1] - .02; if (s.L > t.L * (up && t.flat && u ? .95 : .68)) return; if (Math.abs(e[1] - c[1]) < Math.abs(e[0] - c[0]) && e[0] > c[0]) return; if (s.L > (up ? .27 : t.flat ? .2 : .3)) return; if (t.flat && up && t.L < dist(t.p[0], t.p[t.p.length - 1]) * 1.12 && !(u && !u.flat && u.f === t.f && s.L < u.L * .75)) return; s.f = ahead ? 1 : -1; s.hook = 1; };
    if (cjk && n > 1) { hook(list[n - 1], list[n - 2], list[n - 3], true); hook(list[0], list[1], list[2], false); }
    let cur = [list[0]]; const out = [cur]; for (let i = 1; i < n; i++) { const s = list[i], t = list[i - 1], pie = q => { const a = q.p[0], b = q.p[q.p.length - 1]; return Math.abs(b[1] - a[1]) > .5 * Math.abs(b[0] - a[0]) && (b[0] - a[0]) * (b[1] - a[1]) < -.0015; }; if (s.f !== t.f) out.push(cur = [s]); else if (!s.hook && !t.hook && pie(s) && pie(t)) { const [u, v] = s.f > 0 ? [t, s] : [s, t]; u.b = v.a = 0; out.push(cur = [s]); } else cur.push(s); }
    for (const c of out) { if (c[0].f < 0) { c.reverse(); for (const s of c) { s.p.reverse(); [s.a, s.b] = [s.b, s.a]; } } for (let i = 1; cjk && i < c.length; i++) if (c[i].flat && !c[i - 1].flat && c[i].b && !(c[i + 1] && c[i + 1].hook)) { S.push({ g: c.splice(0, i).map(s => ({ p: s.p, L: s.L, a: s.a, b: s.b })) }); i = 0; } S.push({ g: c.map(s => ({ p: s.p, L: s.L, a: s.a, b: s.b, hook: s.hook, ring: s.ring, up: s.up, dot: s.dot })) }); }
  }
  for (const s of S) { s.g.forEach((g, i) => { const { p, L } = g, a = p[0], b = p[p.length - 1], an = Math.atan2(b[1] - a[1], b[0] - a[0]) / DEG, ch = dist(a, b), e = at(p, L * .72), s0 = at(p, L * .28), a1 = Math.atan2(s0[1] - a[1], s0[0] - a[0]) / DEG, a2 = Math.atan2(b[1] - e[1], b[0] - e[0]) / DEG, bend = turn(a1 * DEG, a2 * DEG) / DEG; g.an = an; g.bend = bend; g.k = g.dot ? 'dot' : !cjk || g.ring ? 'curve' : g.up ? 'ti' : g.hook ? 'hook' : s.g.length === 1 && !g.a && !g.b && (L < .2 && Math.abs(an) > 20 || L < .42 && an > 9 && an < 80 && bend < 40) ? 'dot' : an > 98 && an < 178 && !g.b && L < ch * 1.3 ? 'pie' : an > 20 && an < 88 && a2 < 62 && a2 > 5 && bend > 22 && !g.b && L > .3 ? 'na' : bend > 58 || L > ch * 1.25 ? 'curve' : Math.abs(an) <= 22 ? 'h' : an < 0 ? 'ti' : an < 70 ? (L > .27 && !g.b ? 'na' : an > 60 || g.b ? 'v' : 'dot') : an < 101 ? (a2 > 112 && !g.b && L > .3 ? 'pie' : 'v') : 'pie'; }); 
    for (let i = 2; i < s.g.length; i++) if (s.g[i].hook && s.g[i - 1].k === 'h' && s.g[i - 2].k === 'v' && s.g[i].p[s.g[i].p.length - 1][1] < s.g[i].p[0][1]) { const [v, h] = [s.g[i - 2], s.g[i - 1]], p = calm(even([...v.p, ...h.p], .018), 14); s.g.splice(i - 2, 2, { p, L: plen(p), a: v.a, b: 2, k: 'bend' }); i--; }
    for (let i = 1; i < s.g.length; i++) if (s.g[i].k === 'h' && !s.g[i].b && s.g[i].an < -7 && s.g[i - 1].k === 'v') s.g[i].k = 'ti';
    const g = s.g[0], e = g.p[g.p.length - 1]; if (cjk && s.g.length === 1 && g.a && !g.b && g.L > .5 && e[1] > .76 && g.p[0][1] < e[1] - .04 && e[0] > g.p[0][0] + .4) g.k = 'na';
    s.L = s.g.reduce((t, g) => t + g.L, 0); }
  return S;
}
// 筆順：左右分得開就先左後右，上下分得開就先上後下，分不開就照起筆的位置
function sort(S) {
  const box = s => { let a = 9, b = 9, c = -9, d = -9; for (const g of s.g) for (const p of g.p) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); } return s.box = [a, b, c, d]; }; S.forEach(box);
  const cut = (L, ax) => { const o = L.slice().sort((p, q) => p.box[ax] - q.box[ax]); let hi = o[0].box[ax + 2]; for (let i = 1; i < o.length; i++) { if (o[i].box[ax] > hi - .012) return [o.slice(0, i), o.slice(i)]; hi = Math.max(hi, o[i].box[ax + 2]); } };
  const go = (L, d) => { if (L.length < 2 || d > 12) return L; const c = cut(L, 0) || cut(L, 1); if (c) return [...go(c[0], d + 1), ...go(c[1], d + 1)]; return L.sort((p, q) => { const a = p.g[0].p[0], b = q.g[0].p[0]; return a[1] * 1.25 + a[0] * .5 - b[1] * 1.25 - b[0] * .5; }); };
  return go(S, 0);
}
// 每一段離旁邊平行的筆畫多遠：擠的地方寫細，空的地方寫粗。只有一小段靠得近的（交會的地方）不算
function space(S) {
  const Q = []; S.forEach((s, i) => s.g.forEach((g, j) => { const n = Math.max(3, Math.round(g.L / .045)); g.q = []; for (let k = 0; k <= n; k++) { const s0 = g.L * k / n, a = at(g.p, s0 - .02), b = at(g.p, s0 + .02), c = at(g.p, s0), q = [c[0], c[1], Math.atan2(b[1] - a[1], b[0] - a[0]), i * 64 + j, .5]; g.q.push(q); Q.push(q); } }));
  for (let i = 0; i < Q.length; i++) for (let j = 0; j < i; j++) { const a = Q[i], b = Q[j]; if (a[3] === b[3]) continue; const dx = b[0] - a[0], dy = b[1] - a[1], d = dx * dx + dy * dy; if (d > .16 || d < 1e-4) continue; if (Math.abs(Math.cos(a[2] - b[2])) < .8) continue; const h = Math.abs(dx * Math.sin(a[2]) - dy * Math.cos(a[2])); if (h * h < d * .6) continue; if (h < a[4]) a[4] = h; if (h < b[4]) b[4] = h; }
  for (const s of S) for (const g of s.g) { const r = g.q.map(q => q[4]).sort((a, b) => a - b); g.room = r[Math.floor(r.length * .4)]; delete g.q; }
}
// 四方的框（口、日、目）：橫折加左邊一豎。寫的時候上面寬、下面窄
function frames(S) {
  const o = []; for (const s of S) if (s.g.length > 1 && s.g[0].k === 'h' && s.g[1].k === 'v') { const [h, v] = s.g, a = h.p[0], b = v.p[0], c = v.p[v.p.length - 1]; for (const t of S) { const l = t.g[0], q = l.p[0], e = l.p[l.p.length - 1]; if (t !== s && l.k === 'v' && dist(q, a) < .06 && Math.abs(e[1] - c[1]) < .14) { o.push([a[0], Math.min(a[1], b[1]), b[0], Math.max(e[1], c[1])]); break; } } }
  return o;
}

/* ───── 三、數字和冒號：自己設計的筆順和輕重 ───── */
// 高是 100，第一個數字是寬。每一筆的點是 [x, y, 輕重]；最前面單獨一個數字是這一筆要用多粗的筆
const DIG = {
  0: [57, [[41, 11, .36], [31, 8, .78], [18, 21, 1], [9, 45, 1.13], [9, 67, 1.12], [18, 87, .94], [31, 93, .55], [44, 82, .42], [52, 61, .54], [53, 38, .68], [47, 18, .6], [35, 6, .4], [21, 6, .06]]],
  1: [29, [[3, 17, .08], [9, 11, .62], [16, 11, 1.14], [18.5, 23, .96], [17, 46, .66], [15, 70, .74], [13, 88, 1.06], [9, 99, .45]]],
  2: [58, [[5, 27, .1], [8, 18, .62], [15, 10, .92], [27, 6, .72], [40, 11, 1.04], [43, 26, 1.02], [34, 48, .62], [19, 71, .38], [5, 88, .26]], [[2, 88, .3], [12, 85, .56], [28, 88, .82], [44, 95, 1.22], [55, 93, .66], [67, 84, .05]]],
  3: [53, [[4, 20, .1], [8, 13, .6], [16, 8, .9], [27, 6, .62], [39, 10, 1.02], [42, 21, 1], [35, 34, .54], [20, 45, .18]], [[18, 47, .16], [32, 43, .5], [46, 53, 1.04], [49, 70, 1.2], [39, 88, .88], [21, 97, .42], [0, 95, .06]]],
  4: [60, [[31, -1, .3], [33, 6, .98], [27, 22, .72], [16, 44, .5], [2, 64, .4]], [[1, 65, .5], [16, 65, .66], [36, 61, .58], [51, 57, .84], [59, 57, .6], [66, 54, .1]], [[34, 34, .12], [41, 37, .7], [44, 48, .98], [43, 66, .7], [41, 84, .9], [38, 96, .5], [36, 105, .08]]],
  5: [54, [[14, 11, .7], [13, 24, .7], [9, 44, .72]], [[9, 45, .5], [25, 38, .62], [41, 45, 1.06], [47, 63, 1.22], [39, 83, .96], [22, 95, .46], [0, 94, .06]], [[5, 7, .2], [11, 9, .8], [21, 10, .8], [34, 7, .52], [46, 4, .74], [53, 0, .5], [59, -5, .06]]],
  6: [53, [[42, 2, .1], [36, 9, .72], [23, 27, .82], [12, 50, 1.08], [10, 72, 1.14], [19, 90, .94], [33, 94, .54], [45, 83, .62], [46, 67, .72], [37, 55, .48], [23, 59, .26], [12, 70, .06]]],
  7: [52, [[2, 20, .12], [6, 13, .72], [13, 11, .98], [26, 12, .58], [38, 9, .74], [47, 9, 1.08], [49, 17, 1.06], [42, 34, .76], [31, 58, .68], [24, 80, .98], [18, 100, .3]]],
  8: [54, [[45, 13, .4], [34, 5, .7], [19, 10, .9], [14, 23, 1], [23, 38, .92], [39, 53, 1.1], [47, 72, 1.14], [39, 90, .84], [23, 95, .52], [10, 84, .46], [13, 66, .42], [27, 49, .34], [41, 32, .42], [48, 17, .3], [44, 6, .06]]],
  9: [53, [[43, 13, .3], [31, 6, .66], [17, 12, .92], [9, 29, 1.06], [15, 44, .82], [28, 45, .48], [40, 31, .4], [44, 18, .36]], [[37, 9, .3], [44, 13, .92], [45, 30, .98], [41, 56, .8], [35, 82, .68], [26, 104, .08]]],
  ':': [23, [0.72, [0.6, 26.0, 0.12], [2.2, 26.8, 0.84], [4.9, 28.5, 1.2], [8.1, 31.3, 1.4], [10.9, 34.8, 1.43], [12.8, 38.3, 1.28], [13.8, 41.3, 0.95], [14.2, 43.4, 0.12]], [0.74, [-1.0, 72.4, 0.12], [0.7, 73.1, 0.85], [3.8, 74.6, 1.22], [7.3, 77.1, 1.42], [10.6, 80.5, 1.45], [12.7, 83.7, 1.3], [14.0, 86.6, 0.97], [14.6, 88.5, 0.12]]],
};
DIG['：'] = DIG[':'];
/* 時鐘的大數字：細筆，跟地名同一枝筆寫的。上面那一套只給小字裡的數字用 */
// 骨架是曲線：起點，後面一段一段接下去（只寫一個點就是直的）。粗細不用寫，由筆的角度算：筆尖斜斜拿著，順著它走就細，橫著它走就粗
// 每一筆：[骨架, { head: 落筆有多細, hit: 落筆那一頓有多重, tail: 最後幾成慢慢提起來, end: 提到剩多細, leaf: 提得均勻一點, w: 比別筆粗幾倍, nib: 筆拿的角度 }]
const curve = (s, ...q) => { const o = [s]; let a = s; for (const g of q) { const [b, c, d] = g.length === 1 ? [a, g[0], g[0]] : g, n = g.length === 1 ? 14 : 22; for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; o.push([0, 1].map(j => u * u * u * a[j] + 3 * u * u * t * b[j] + 3 * u * t * t * c[j] + t * t * t * d[j])); } a = d; } return o; };
const PEN = { w: .080, slant: .13, nib: .5, dry: .16, ink: 1.16 };
const BAR = { tail: .07, end: .62 }, STEM = { tail: .5, end: .10, leaf: 1 };      // 橫的收筆按住；豎的慢慢提起來，像葉尖
const NUM = {
  0: [58, [curve([36, 2], [[15, -2], [4, 23], [4, 51]], [[4, 78], [13, 99], [29, 99]], [[45, 99], [54, 76], [54, 49]], [[54, 22], [47, 2], [31, 1.5]]), { head: .2, hit: .18, tail: .26, end: .26 }]],
  1: [30, [curve([3, 17], [[10, 15], [16, 10], [19, 2]])], [curve([18, 1], [[18, 99]]), STEM]],
  2: [55, [curve([5, 22], [[7, 8], [15, 1], [27, 1]], [[40, 1], [47, 10], [47, 24]], [[47, 46], [22, 72], [4, 95]]), { tail: .16, end: .5 }], [curve([3.5, 95.5], [[14, 88], [24, 92], [33, 96]], [[41, 99.5], [49, 97], [55, 87]]), { head: .6, hit: 0, tail: .3, w: 1.1 }]],
  3: [53, [curve([5, 20], [[7, 8], [15, 1], [26, 1]], [[38, 1], [45, 11], [45, 23]], [[45, 38], [36, 47], [19, 47]])], [curve([19, 47], [[38, 47], [51, 56], [51, 73]], [[51, 90], [40, 99], [25, 99]], [[13, 99], [5, 92], [3, 81]])]],
  4: [58, [curve([37, 1], [[29, 24], [16, 48], [3, 66]]), { tail: .16, end: .5 }], [curve([2.5, 66.5], [[22, 64], [40, 65], [58, 63.5]]), { head: .6, hit: 0, ...BAR }], [curve([42, 35], [[42, 99]]), { hit: .2, ...STEM }]],
  5: [54, [curve([15, 3], [[11, 46]]), { tail: .16, end: .5 }], [curve([11, 46], [[16, 39], [22, 36], [29, 36]], [[43, 36], [52, 48], [52, 67]], [[52, 87], [42, 99], [25, 99]], [[13, 99], [5, 92], [3, 82]]), { hit: .12 }], [curve([13.5, 4.5], [[26, 6], [38, 5], [50, 3]]), BAR]],
  6: [54, [curve([41, 2], [[20, 14], [4, 40], [4, 68]], [[4, 88], [13, 99], [28, 99]], [[42, 99], [51, 88], [51, 71]], [[51, 54], [42, 45], [30, 45]], [[18, 45], [9, 54], [5, 68]])]],
  7: [50, [curve([4, 4], [[18, 6.5], [34, 5.5], [48, 3.5]]), { tail: .06, end: .7 }], [curve([48, 3], [[36, 28], [21, 62], [17, 99]]), { hit: .15, ...STEM }]],
  8: [54, [curve([46, 18], [[43, 5], [35, 1], [27, 1]], [[15, 1], [8, 10], [8, 22]], [[8, 37], [18, 43], [28, 49]], [[41, 56], [50, 63], [50, 77]], [[50, 91], [41, 99], [27, 99]], [[13, 99], [4, 91], [4, 78]], [[4, 63], [15, 55], [26, 48]], [[38, 40], [49, 30], [43, 8]]), { nib: -.5, head: .3, hit: 0, tail: .12, end: .4 }]],
  9: [53, [curve([48, 34], [[49, 13], [41, 1], [27, 1]], [[12, 1], [3, 13], [3, 30]], [[3, 46], [11, 55], [23, 55]], [[36, 55], [46, 45], [48, 29]]), { head: .7, hit: 0 }], [curve([48, 20], [[50, 46], [47, 76], [25, 99]]), { head: .6, hit: 0, ...STEM }]],
  ':': [16, [[[3.5, 26, .3], [6, 29.5, 1], [9, 33.5, 1.32], [11.5, 37, 1.12], [13, 39.5, .45]], { set: 1 }], [[[3.5, 68, .3], [6, 71.5, 1], [9, 75.5, 1.32], [11.5, 79, 1.12], [13, 81.5, .45]], { set: 1 }]],
};
NUM['：'] = NUM[':'];

/* ───── 四、排版 ───── */
const FULLW = /[０-９]/, SMALLK = /[ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ]/, CORNER = /[、。，．]/, LIE = /[ー〜～—…‥（）()「」『』【】《》〈〉\[\]{}-]/;
const EMOJI = /\p{Emoji_Presentation}|\ufe0f/u;
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null;
const split = t => (seg ? Array.from(seg.segment(t), q => q.segment) : Array.from(t)).map(c => FULLW.test(c) ? String.fromCharCode(c.charCodeAt(0) - 0xfee0) : c).filter(c => !EMOJI.test(c));   // 表情符號不是筆寫得出來的，跳過
const isD = c => c >= '0' && c <= '9' && c.length === 1, isL = c => /^[A-Za-z\u00c0-\u024f'’&.]/.test(c), SP = /^\s$/;
// 每個字放哪裡：{ c, x, y, s（字高）, r（要不要轉 90 度）, d（是不是數字） }，位置從 (0,0) 開始算，再照 align 移過去
function layout(text, { size, dir = 'h', kind = 'big', gap = 0, fit = 0 }) {
  const T = split(String(text)), o = [], num = kind === 'num', DG = num ? NUM : DIG; let dg = .1, dh = num ? size : size * .74, dt = num ? 0 : size * .135, p = 0;
  // fit：時鐘最寬可以到哪裡。寬的時間（像 20:08）先寫緊一點，還是太寬才整個寫小一點
  if (num && fit) { const W = T.reduce((a, c) => a + (NUM[c]?.[0] || 0) / 100, 0), n = T.length; dg = clamp((fit / dh - W) / n, .08, dg); dh = Math.min(dh, fit / (W + n * dg)); dt = (size - dh) / 2; }
  if (dir !== 'v') {
    T.forEach((c, i) => { const pv = T[i - 1]; if (SP.test(c)) { p += size * (c === '\u3000' ? 1 : .3); return; } if (i && !SP.test(pv)) p += gap;
      if (DG[c] && (num || c !== '：')) { const a = (DG[c][0] / 100 + dg) * dh; if (pv && !SP.test(pv) && !DG[pv]) p += size * .06; o.push({ c, x: p + dh * dg / 2, y: dt, s: dh, d: 1 }); p += a; } else { const a = adv(c) * size, big = a > size * .9; if (pv && isD(pv) && big) p += size * .06; o.push({ c, x: p, y: 0, s: size }); p += a * (big && kind === 'big' ? .97 : 1); } });
    return { o, w: p, h: size };
  }
  for (let i = 0; i < T.length; i++) {
    const c = T[i]; if (SP.test(c)) { p += size * .45; continue; } if (i && !SP.test(T[i - 1])) p += gap;
    if (isD(c)) { let n = i; while (n < T.length && isD(T[n])) n++; const g = T.slice(i, n); if (g.length <= 2) { const h = size * (g.length === 2 ? .78 : .8), W = g.reduce((t, q) => t + DIG[q][0] / 100, 0) + dg * (g.length - 1), k = Math.min(1, size * .98 / (W * h)); let x = (size - W * h * k) / 2; for (const q of g) { o.push({ c: q, x, y: p + size * .1, s: h, d: 1, k }); x += (DIG[q][0] / 100 + dg) * h * k; } p += size * .98; } else for (const q of g) { const h = size * .8; o.push({ c: q, x: (size - DIG[q][0] / 100 * h) / 2, y: p + size * .06, s: h, d: 1 }); p += size * .92; } i = n - 1; continue; }
    if (DIG[c]) { o.push({ c, x: 0, y: p + size * .07, s: size * .78, d: 1, r: 1 }); p += size * .52; continue; }
    if (isL(c)) { let n = i; while (n < T.length && isL(T[n])) n++; const g = T.slice(i, n); if (g.length > 1 && !(g.length < 4 && g.every(q => q >= 'A' && q <= 'Z'))) { for (const q of g) { o.push({ c: q, x: 0, y: p, s: size, r: 1 }); p += adv(q) * size; } } else for (const q of g) { o.push({ c: q, x: (1 - adv(q)) * size / 2, y: p, s: size }); p += size * .92; } i = n - 1; continue; }
    if (LIE.test(c)) { o.push({ c, x: 0, y: p, s: size, r: 1 }); p += adv(c) * size; continue; }
    const sk = SMALLK.test(c); if (CORNER.test(c)) { o.push({ c, x: 0, y: p - size * .15, s: size, corner: 1 }); p += size * .72; continue; }
    o.push({ c, x: (1 - adv(c)) * size / 2 + (sk ? size * .09 : 0), y: p - (sk ? size * .1 : 0), s: size }); p += size * (sk ? .86 : 1);
  }
  return { o, w: size, h: p };
}
const origin = (L, { x = 0, y = 0, align = 'l' }) => [x - (align === 'c' ? L.w / 2 : align === 'r' ? L.w : 0), y];
export function measure(text, opts) { const L = layout(text, opts), [x, y] = origin(L, opts); return [x, y, x + L.w, y + L.h]; }
export function* warm(text) { for (const c of new Set(split(String(text)))) if (!SP.test(c) && !DIG[c] && !cache.has(c)) { const g = make(c); let r = g.next(); while (!r.done) { yield c; r = g.next(); } cache.set(c, r.value); yield c; } }

/* ───── 五、運筆 ───── */
// 輕重：k 是一串 [走了多遠, 多重]，中間補順
const press = (k, s) => { if (s <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (s <= k[i][0]) return mix(k[i - 1][1], k[i][1], ss(k[i - 1][0], k[i][0], s)); return k[k.length - 1][1]; };
// 一段的輕重。L 多長、w 多粗、a 和 b 是頭尾有沒有接東西、r 亂數
function force(t, L, w, a, b, r, needle, turn_) {
  const v = Math.min(w, L / 4.2), j = () => (r() - .5) * .12;
  if (t === 'h') return [...(a === 2 ? [[0, .86], [1.4 * v, .66]] : a ? [[0, .6], [1.2 * v, .62]] : r() < .42 ? [[0, .22], [.9 * v, .84 + j()], [2 * v, .62]] : [[0, .66], [.4 * v, 1.02 + j()], [1.5 * v, .64]]), [L * .5, .54 + j()], ...(b === 2 ? [[L - 1.3 * v, .66], [L, .98]] : b ? [[L, .62 + j()]] : [[L - 1.7 * v, .7], [L - .6 * v, 1.06 + j()], [L, .7]])];
  if (t === 'v') return [...(a === 2 ? [[0, 1.08], [.5 * v, 1.04], [1.8 * v, .8]] : [[0, .62], [.45 * v, 1.06 + j()], [1.7 * v, .78]]), [L * .5, .74 + j()], ...(needle ? [[L * .68, .78], [L * .86, .48], [L, .06]] : b === 2 ? [[L - v, .8], [L, .96]] : b ? [[L, .78]] : [[L - 1.2 * v, .86], [L - .5 * v, .98 + j()], [L, .55]])];
  if (t === 'pie') return [[0, a === 2 ? 1.02 : .6], [.5 * v, 1.06 + j()], [L * .3, .84], [L * .62, .6 + j()], [L, .07]];
  if (t === 'na') return [[0, .26], [L * .25, .48], [L * .58, .86], [L * .8, 1.26 + j()], [L * .9, .9], [L, .06]];
  if (t === 'dot') return [[0, .16], [L * .3, .74], [L * .66, 1.2 + j()], [L, .95]];
  if (t === 'ti') return [[0, .7], [.5 * v, 1.1], [L * .5, .62], [L, .06]];
  if (t === 'zhe') return [...(a ? [[0, .62]] : [[0, .5], [.5 * v, .92 + j()], [1.6 * v, .6]]), [turn_ * .55, .5 + j()], [turn_ - .9 * v, .58], [turn_ + .35 * v, 1.16 + j()], [turn_ + 1.7 * v, .92], [turn_ + (L - turn_) * .6, .74 + j()], [L, b === 2 ? .98 : b ? .8 : .62]];
  if (t === 'bend') return [[0, a === 2 ? 1 : .62], [.45 * v, 1.06], [1.7 * v, .76], [L * .42, .6], [L * .68, .7], [L - .5 * v, 1.04], [L, .9]];
  if (t === 'hook') return [[0, 1.35], [L * .3, 1.25], [L * .6, .72], [L, .05]];
  return [[0, .4], [.7 * v, .92 + j()], [L * .32, .66], [L * .68, .86 + j()], [L * .88, .6], [L, b ? .5 : .16]];
}
// 幾個點補成平滑的曲線，位置和輕重都順
const silk = p => { const o = []; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; for (let k = 0; k < 5; k++) { const t = k / 5; o.push([0, 1, 2].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); } } o.push(p[p.length - 1]); return o.map((q, i) => [q[0], q[1], Math.max(.04, i > 1 && i < o.length - 2 ? (o[i - 2][2] + 2 * o[i - 1][2] + 3 * q[2] + 2 * o[i + 1][2] + o[i + 2][2]) / 9 : q[2])]); };
// 只留幾個點再補順：一筆寫過去，不會抖
const ribbon = (p, k) => { const L = plen(p); return silk(Array.from({ length: k }, (_, i) => [...at(p, L * i / (k - 1)), 1])).map(q => [q[0], q[1]]); };
const STYLE = { num: { w: .172, dry: .55 }, big: { w: .128, dry: .42, wob: .03 }, small: { w: .098, dry: .1, wob: .02 } };
// 時鐘的一個數字。粗細照筆的角度算，每次寫都差一點點，不會兩個一模一樣
function clock(q, r, out) {
  const [wide, ...L] = NUM[q.c], k = q.s / 100, sc = 1 + (r() - .5) * .024, up = (r() - .5) * 1.6, lean = PEN.slant + (r() - .5) * .022, fat = PEN.w * (1 + (r() - .5) * .07);
  for (const [P, { head = .35, hit = .35, tail = .22, end = .10, leaf = 0, w = 1, nib = PEN.nib, set = 0 } = {}] of L) {
    const n = P.length, D = [0]; for (let i = 1; i < n; i++) D.push(D[i - 1] + dist(P[i], P[i - 1]));
    const dry = PEN.dry * Math.min(1, 24 / (D[n - 1] / 100 / PEN.w));      // 長的一筆多蘸一點墨，後半才不會乾掉
    out.push({ w: fat * w * q.s, soft: 1, wet: 1, pen: { dry, ink: PEN.ink }, p: P.map(([x, y, pr], i) => {
      if (!set) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], th = Math.atan2(b[1] - a[1], b[0] - a[0]), e = D[i] / D[n - 1]; pr = (.42 + .78 * Math.abs(Math.sin(th - nib)) ** 1.3) * (head + (1 - head) * ss(0, .07, e)) * (end + (1 - end) * (leaf ? Math.sin(Math.PI / 2 * sat((1 - e) / tail)) : ss(0, tail, 1 - e))) + hit * Math.exp(-(((e - .07) / .06) ** 2)); }
      const Y = 50 + up + (y - 50) * sc; return [q.x + (wide / 2 + (x - wide / 2) * sc + (50 - Y) * lean) * k, q.y + Y * k, pr]; }) });
  }
}
function digit(q, S, kind, r, out) {
  const g = DIG[q.c], k = q.s / 100, f1 = r() * 9, f2 = r() * 9, am = kind === 'num' ? 1.1 : 1.6, lean = (r() - .5) * .05, w = q.s * (kind === 'num' ? S.w : kind === 'big' ? .135 : .118);
  const sc = 1 + (r() - .5) * .06, up = (r() - .5) * 3.5;
  for (let i = 1; i < g.length; i++) { const m = +g[i][0] || 1, p = g[i].filter(v => v.length).map(([x, y, pr]) => { x = g[0] / 2 + (x - g[0] / 2) * sc; y = 50 + up + (y - 50) * sc; let X = x + am * Math.sin(y * .05 + f1) - (y - 50) * lean, Y = y + am * Math.sin(x * .06 + f2); if (q.r) [X, Y] = [100 / .78 - Y - 14, X]; else X *= q.k || 1; return [q.x + X * k, q.y + Y * k, kind === 'num' ? pr : mix(pr, .85, .22)]; }); out.push({ p: silk(p), w: w * m, soft: 1, wet: m < 1 }); }
}
function glyph(q, S, kind, r, out) {
  const B = bones(q.c); if (!B.S.length) return; const cjk = CJK.test(q.c), small = kind === 'small', f = [r() * 9, r() * 9, r() * 9, r() * 9];
  let x0 = 9, y0 = 9, x1 = -9, y1 = -9; for (const s of B.S) { x0 = Math.min(x0, s.box[0]); y0 = Math.min(y0, s.box[1]); x1 = Math.max(x1, s.box[2]); y1 = Math.max(y1, s.box[3]); }
  const cxm = (x0 + x1) / 2, cym = (y0 + y1) / 2, wide = (x1 - x0) * (y1 - y0), boxy = B.F.some(([a, b, c, d]) => (c - a) * (d - b) > wide * .55), plain = cjk ? sat((4.2 - B.total) / 1.5) * ss(.4, .62, wide) * (boxy ? 1 : .3) : 0;   // 口、日這種方的字寫小一點
  // 筆畫很多的字寫得小的時候：每一筆細一點、整個字放大一點點，筆畫中間的空白才留得住
  const full = cjk ? ss(5.2, 9.5, B.total) * ss(52, 30, q.s) : 0;
  const zoom = (1 + full * .07) * (1 - plain * (small ? .17 : .27)) * (HIRA.test(q.c) ? .93 : 1) * (1 + (r() - .5) * .07), tilt = cjk ? (small ? .09 : .135) + (r() - .5) * .05 : KANA.test(q.c) ? .03 : .02, lean = (r() - .5) * .05 - (cjk ? 0 : .06), wob = S.wob, pull = cjk ? (small ? .05 : .09) : 0, flip = q.corner && cxm < .42 && cym > .58, dy = (r() - .5) * .03 + (flip ? 1.05 - 2 * cym : 0), dx = (r() - .5) * .03 + (flip ? 1 - 2 * cxm : 0);
  // 整個字一起扭一點：往右上斜、中間收緊、每次歪得不一樣
  const warp = ([x, y]) => { for (const [a, b, c, d] of B.F) if (x > a - .02 && x < c + .02 && y > b - .02 && y < d + .02) { const m = (a + c) / 2; x = m + (x - m) * (1.02 - .15 * (y - b) / (d - b)); } let X = (x - cxm) * (cjk ? small ? .95 : .91 : 1), Y = (y - cym) * (cjk && !small ? 1.02 : 1); const c = 1 - pull * Math.exp(-(X * X + Y * Y) / .07); X *= c; Y *= c; const u = X + wob * .5 * (Math.sin(Y * 5.2 + f[0]) + Math.sin(X * 4.1 + Y * 2.6 + f[1])), v = Y - X * tilt + wob * .5 * (Math.sin(X * 5.6 + f[2]) + Math.sin(Y * 4.4 - X * 2.2 + f[3])); return [cxm + dx + (u - v * lean) * zoom, cym + dy + v * zoom]; };
  const W = S.w * clamp((5.4 / (B.total + 1)) ** .56, .5, 1) * (1 - full * .36);
  let mainH = null, mainV = null; for (const s of B.S) for (const g of s.g) { if (g.k === 'h' && !g.a && !g.b && (!mainH || g.L > mainH.L)) mainH = g; if (g.k === 'v' && s.g.length === 1 && !g.b && Math.abs(g.p[0][0] - cxm) < .2 && g.L > .5 && (!mainV || g.L > mainV.L)) mainV = g; }
  const needle = mainV && !small && r() < .7 ? mainV : null;
  // 行書：橫接著往下折的，兩段併成一段圓的
  const round = s => { const o = []; for (const g of s.g) { const h = o[o.length - 1]; if (cjk && h && h.k === 'h' && (g.k === 'v' || g.k === 'pie') && h.L > .1 && g.L > .1) { const p = calm(even([...h.p, ...g.p.slice(1)], .018), small ? 6 : 16); o[o.length - 1] = { p, L: plen(p), a: h.a, b: g.b, k: 'zhe', turn: h.L / (h.L + g.L), room: Math.min(h.room, g.room) }; } else o.push(g); } return o; };
  let tail = null; const lines = []; B.S.map(s => ({ ...s, g: round(s) })).forEach((s, si) => { let keep = null; s.g.forEach((g, gi) => {
    const few = { h: 3, v: 3, ti: 3, dot: 3, pie: 5, na: 5 }[g.k]; let t = g.k, p = (few ? ribbon(g.p, few) : g.p).map(warp), L = plen(p); const next = s.g[gi + 1], hk = t === 'hook', main = g === mainH || g === mainV || t === 'na'; if (keep) { p[0] = keep; }
    // 粗細：擠的地方細，主要的一筆粗，每一筆再差一點
    let w = Math.min(W * (main ? (small ? 1.08 : 1.24) : small ? 1 : .94) * (t === 'dot' ? .86 : t === 'h' ? main ? .86 : small ? .82 : .74 : t === 'v' ? 1.04 : t === 'zhe' ? .98 : 1) * (1 + (r() - .5) * .16), g.room * .66); if (gi) w = Math.max(w, s.w0 * .85); w = Math.max(w, .035 - full * .007); if (g.dot) w = clamp(g.dot, W * .8, W * 1.5); s.w0 = w; if (hk) w *= .62;
    if (hk) { const c = p[0], e = p[p.length - 1], ex = e[0] - c[0], ey = e[1] - c[1], [hx, hy] = Math.abs(ex) > Math.abs(ey) ? [-.86, -.5] : ey < 0 ? [-.08, -1] : [-.55, .84]; let l = clamp(L, .09, .17); const q = Math.abs(hx) > .7 ? [.5, -.42] : hy < 0 ? [-.62, .1] : [-.3, -.5]; l += w * .5; p = [[c[0] + q[0] * w, c[1] + q[1] * w], [c[0] + q[0] * w * .1 + hx * w * .1, c[1] + q[1] * w * .1 + hy * w * .1], [c[0] + hx * l * .55, c[1] + hy * l * .46], [c[0] + hx * l, c[1] + hy * l]]; p = calm(even(p, .012), 2); L = plen(p); }
    // 頭尾：沒接東西的主筆放長，次要的收短；碰到別筆的不一定真的碰到
    const u = (i, j, d) => { const a = p[i], b = at(i ? p.slice().reverse() : p, Math.min(.08, L * .4)), l = dist(a, b) || 1; p[i] = [a[0] + (a[0] - b[0]) / l * d, a[1] + (a[1] - b[1]) / l * d]; };
    if (cjk && !hk && L > .12) { if (!g.a) u(0, 1, main ? .02 : -.012 * r()); else if (g.a === 1) u(0, 1, -.02 * r()); if (!g.b) u(p.length - 1, 0, main ? .035 : t === 'pie' ? .02 : -.02 * r()); else if (g.b === 1) u(p.length - 1, 0, -.035 * r()); }
    p = even(p, Math.max(.02, w * .42)); L = plen(p); const n = p.length, K = force(t, L, w, g.a, g.b, r, g === needle, (g.turn || 0) * L), bow = t === 'h' && cjk ? (small ? 1 : 1.9) * (mix(-.02, .022, sat(g.p[0][1])) + (r() - .5) * .02) * L : t === 'v' && !g.b ? (small ? .03 : .075) * (r() - .5) * L : t === 'pie' ? .02 * L : t === 'dot' ? -.025 * L : 0, ph = r() * 9; let acc = 0;
    const o = p.map((v, i) => { if (i) acc += dist(v, p[i - 1]); const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], l = dist(a, b) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, k = bow * Math.sin(Math.PI * acc / L); let pr = press(K, acc) * (1 + .045 * Math.sin(acc * 13 + ph)); if (t === 'curve') pr *= 1 + .2 * (b[1] - a[1]) / l; if (small) pr = mix(pr, .86, .28); return [v[0] + nx * k, v[1] + ny * k, pr]; });
    // 起筆從左上斜斜落下，收筆往下一頓再收
    const m = (small ? .5 : 1) * (.45 + .75 * r()), head = (x, y, k) => o.unshift([o[0][0] + x * w * m, o[0][1] + y * w * m, small ? mix(k, .8, .6) : k]), foot = (x, y, k) => { const e = o[o.length - 1]; o.push([e[0] + x * w * m, e[1] + y * w * m, small ? mix(k, .7, .5) : k]); };
    if (g.a !== 1 && !hk) { if (t === 'h' && !g.a) head(-.12, -.4, .4); else if (t === 'v' || t === 'bend') head(-.44, -.2, .42); else if (t === 'pie' || t === 'ti') head(-.3, -.26, .4); }
    if (!g.b) { if (t === 'h') foot(.1, .36, .42); else if (t === 'v' && g !== needle) foot(-.1, .24, .3); else if (t === 'na') foot(.55, -.2, .04); else if (t === 'dot') foot(.04, .2, .62); } else if (g.b === 2 && !next) foot(-.08, .2, .5);
    keep = next ? p[n - 1] : null; 
    if (tail && gi === 0 && !small && cjk && !g.a && r() < .8) { const a = tail, b = o[0], d = dist(a, b); if (d > .05 && d < .36) lines.push({ p: [[a[0], a[1], 1.1], [mix(a[0], b[0], .3) + (b[1] - a[1]) * .16, mix(a[1], b[1], .3) - (b[0] - a[0]) * .16, .6], [mix(a[0], b[0], .7) + (b[1] - a[1]) * .1, mix(a[1], b[1], .7) - (b[0] - a[0]) * .1, .5], [b[0], b[1], .9]], w: W * (.17 + .15 * r()), at: out.length }); }
    if (!next) tail = !g.b && (t === 'dot' || t === 'ti' || t === 'hook' || t === 'pie' && L < .4 || t === 'h' && L < .6) ? o[o.length - 1] : null;
    out.push({ p: o.map(([x, y, pr]) => { if (q.r) [x, y] = [1 - y, x]; return [q.x + x * q.s, q.y + y * q.s, pr]; }), w: w * q.s, soft: hk || gi > 0 || t === 'dot', wet: t === 'dot' || hk });
  }); });
  // 牽絲：筆提起來還沒離開紙，帶出一條細線接到下一筆
  for (const l of lines.reverse()) out.splice(l.at, 0, { p: l.p.map(([x, y, pr]) => [q.x + (q.r ? 1 - y : x) * q.s, q.y + (q.r ? x : y) * q.s, pr]), w: l.w * q.s, soft: 1, wet: 2 });
}
export function compose(text, opts) {
  const kind = opts.kind || 'big', S = STYLE[kind] || STYLE.big, L = layout(text, { ...opts, kind }), [X, Y] = origin(L, opts), seed = opts.seed ?? 1, strokes = [];
  L.o.forEach((q, i) => { const r = rnd(seed * 977 + i * 131 + q.c.codePointAt(0) * 7 + 5); for (let k = 0; k < 3; k++) r(); const out = []; q = { ...q, x: q.x + X, y: q.y + Y };
    if (q.d && kind === 'num') clock(q, r, out); else if (q.d) digit(q, S, kind, r, out); else glyph(q, S, kind, r, out);
    // 一個字蘸一次墨，越寫越乾
    out.forEach((s, j) => { const t = j / Math.max(1, out.length - 1); strokes.push({ ch: i, p: s.p, w: s.w, dry: S.dry * (s.wet === 2 ? .05 : s.wet ? .3 : .75 + .5 * t + .3 * (r() - .5)), ink: (s.wet ? 1.14 : 1.06) - .1 * t + (r() - .5) * .06, tone: 1, cut: s.soft ? .15 : .45 + r() * .3, seed: 1 + Math.floor(r() * 1e5) }); if (s.pen) Object.assign(strokes[strokes.length - 1], { dry: s.pen.dry, ink: s.pen.ink }); }); });
  return { strokes, box: [X, Y, X + L.w, Y + L.h] };
}
// 檢查骨架用，平常不會用到
export const _debug = { bones, make, font(f) { FONT = f; cache.clear(); advs.clear(); } };
