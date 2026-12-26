// WebGL 小工具和每支著色程式共用的開頭。所有檔案都掛在 window.SG，用一般的 <script src> 載入，之後好塞成一個檔案。
(() => {
'use strict';
const SG = window.SG = window.SG || {};
SG.TAU = Math.PI * 2;
SG.clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
SG.mix = (a, b, t) => a + (b - a) * t;
// 一格切成幾小步來算。每秒 60 格時剛好一步；格子長了就多走幾步，每步都不超過 1/57 秒，不然彈簧會越彈越大、飛出去
SG.steps = dt => Math.max(1, Math.ceil(dt * 57));
// 彈簧：o.s 走到 to。K 多硬，c 多快停住
SG.spring = (o, to, K, c, dt) => { const n = SG.steps(dt), h = dt / n; for (let i = 0; i < n; i++) { o.v += ((to - o.s) * K - o.v * c) * h; o.s += o.v * h; } if (Math.abs(o.s - to) < 2e-4 && Math.abs(o.v) < 4e-3) { o.s = to; o.v = 0; } };
SG.ss = (a, b, x) => { const t = SG.clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
SG.rnd = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// 全螢幕三角形：vUv 0 到 1，y 往上；p 是設計座標（寬 390、高 uR.y），y 往下
SG.VERT = `#version 300 es
precision highp float;uniform vec2 uR;out vec2 vUv;out vec2 p;
void main(){vec2 q=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vUv=q*.5+.5;p=vec2(vUv.x,1.-vUv.y)*uR;gl_Position=vec4(q,0.,1.);}`;
SG.HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;
uniform vec2 uR;uniform float uK,uTime;uniform sampler2D uNoise;
#define S(a,b,x) smoothstep(a,b,x)
#define sat(x) clamp(x,0.,1.)
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return textureLod(uNoise,(i+f+.5)/256.,0.).r;}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+17.3;a*=.5;}return s;}
float fbm3(vec2 p){float a=.55,s=0.;for(int i=0;i<3;i++){s+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+17.3;a*=.5;}return s;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
// 鏡頭：往前看，地平線在畫面高的 .70，一單位（正切）是 560 點。t.x 往右、t.y 往上
const float FO=560.;
vec2 p2t(vec2 p){return vec2(p.x-195.,uR.y*.70-p.y)/FO;}
vec2 t2p(vec2 t){return vec2(195.+t.x*FO,uR.y*.70-t.y*FO);}
// 全景圖的座標：看得到的地方細，旁邊看不到的地方粗（玻璃會折到那裡去）
const vec2 EA=vec2(.60,.95),EC=vec2(0.,.30);
vec2 e2t(vec2 u){vec2 s=clamp(u*2.-1.,-.9992,.9992);return EC+EA*s/sqrt(1.-s*s);}
vec2 t2e(vec2 t){vec2 q=t-EC;return .5+.5*q/sqrt(q*q+EA*EA);}
// 線性光 → 螢幕上的顏色。只有最後輸出那一次用
vec3 tone(vec3 x){x=max(x,0.);x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);return pow(sat(x),vec3(1./2.2));}
`;
SG.FO = 560;

SG.create = canvas => {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true, preserveDrawingBuffer: false });
  if (!gl) return null;
  gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
  const par = gl.getExtension('KHR_parallel_shader_compile');
  const G = { gl, canvas, W: 390, H: 844, K: 2, time: 0 };
  G.vao = gl.createVertexArray(); gl.bindVertexArray(G.vao);

  // 先記著，G.pump 才會一支一支送去編；還沒送就要用到的話當場編
  G.program = (name, frag, vert) => {
    let p = null, all, ok = false; const loc = {}, go = () => { p = gl.createProgram(); all = [[gl.VERTEX_SHADER, vert || SG.VERT], [gl.FRAGMENT_SHADER, frag.startsWith('#version') ? frag : SG.HEAD + frag]].map(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return [s, src]; }); gl.linkProgram(p); };
    const P = { get p() { return p; }, name, ask: 0, rank: 5, get sent() { return !!p; }, get ok() { return ok; }, go, done: () => ok || !!p && (!par || gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)),
      check() { if (ok) return P; if (!p) go(); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { for (const [s, src] of all) if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s) || '', at = +(log.match(/0:(\d+)/) || [])[1]; throw new Error(name + '：' + log.slice(0, 600) + (at ? '\n>> ' + src.split('\n')[at - 1].slice(0, 400) : '')); } throw new Error(name + '：' + gl.getProgramInfoLog(p)); } ok = true; return P; },
      u: n => n in loc ? loc[n] : loc[n] = gl.getUniformLocation(p, n) };
    (G.programs = G.programs || []).push(P); return P;
  };
  // 編譯：want 挑出現在要的那幾支，還有幾支沒好就回傳幾。有的手機「問好了沒」會整個停住等，問到一次很久就改成一次只編一支、隔久一點再問
  let slow = par ? 0 : 20, sentAt = -1e9; G.slow = slow; const now = () => performance.now();
  G.pump = (want, most = 4, gap = 0) => {
    let left = 0, fly = 0, asked = 0, next = null; for (const P of G.programs) { if (P.ok) continue; const mine = want(P); if (!P.sent) { if (mine) { left++; if (!next || P.rank < next.rank) next = P; } continue; }
      if (now() >= P.ask && !(slow && asked++)) { const t = now(), d = P.done(); if (d) { P.check(); P.took = [Math.round(P.sentAt), Math.round(now())]; } const b = now() - t; if (b > 8 && P.rank > 2) slow = Math.max(slow, Math.min(b, 80)); if (d) continue; P.ask = now() + (slow ? Math.min(400, 40 + slow) : 24); } fly++; if (mine) left++; }
    if (next && fly < (slow || !par ? 1 : most) && now() - sentAt >= gap) { const first = sentAt < 0; next.go(); gl.flush(); sentAt = next.sentAt = now(); fly++;
      // 第一支很小，送出去馬上問：真的在背後編的會立刻說「還沒」；停住不動的就知道這支手機要慢慢問
      if (first && par) { const d = next.done(), b = now() - sentAt; if (b > 8) slow = G.slow = Math.min(b, 80); if (d) next.check(); }
      next.ask = now() + (slow ? next.rank === 2 ? SG.clamp(slow * 320, 2500, 15000) : 40 + Math.min(400, slow * 2) : 30); }
    G.busy = (slow > 0 || !par) && fly > 0; return left; };
  // 剛剛交給顯示卡的那一段做完了沒：沒做完就先別再給，不然整支手機的畫面都要等它
  let sync = null, askAt = 0, from = 0;
  G.fence = (ms = 6) => { if (sync) gl.deleteSync(sync); sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); from = now(); askAt = from + (slow ? ms * 3 : ms); };
  G.idle = () => { if (G.busy) return false; if (!sync) return true; const t = now(); if (t < askAt) return false; const s = gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED; if (!s && t - from < 800) { askAt = now() + 6 + 2 * (now() - t); return false; } gl.deleteSync(sync); sync = null; G.burst = t - from < 22 ? Math.min(4, G.burst + 1) : t - from > 45 ? 1 : G.burst; return true; }; G.burst = 1;   // 顯示卡做得快就一次多給幾段
  // o：{ w, h, fmt, type, ifmt, data, wrap, mip, near }
  G.tex = o => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const f = o.ifmt || gl.RGBA16F, fmt = o.fmt || gl.RGBA, type = o.type || (f === gl.RGBA16F ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE);
    if (o.image) gl.texImage2D(gl.TEXTURE_2D, 0, f, fmt, type, o.image); else gl.texImage2D(gl.TEXTURE_2D, 0, f, o.w, o.h, 0, fmt, type, o.data || null);
    const w = o.wrap || gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, o.near ? gl.NEAREST : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mip ? gl.LINEAR_MIPMAP_LINEAR : o.near ? gl.NEAREST : gl.LINEAR);
    if (o.mip) gl.generateMipmap(gl.TEXTURE_2D); return t;
  };
  // 可以畫上去的圖：{ t, f, w, h }
  G.target = (w, h, o = {}) => { const t = G.tex({ ...o, w, h }), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return { t, f, w, h, mip: !!o.mip }; };
  // 一對輪流讀寫的圖：.r 讀、.w 寫、.swap()
  G.pair = (w, h, o) => { const P = { r: G.target(w, h, o), w: G.target(w, h, o), swap() { [P.r, P.w] = [P.w, P.r]; } }; return P; };
  G.free = o => { if (!o) return; gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); };
  G.mips = o => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, o.t); gl.generateMipmap(gl.TEXTURE_2D); };
  // 開始畫一支程式到 o（null 是螢幕）。u 是參數：數字、陣列（2、3、4 個數）、貼圖 { tex, kind }、一串 vec4 用 { v4: Float32Array }
  G.use = (P, o, u) => {
    P.check(); gl.useProgram(P.p); gl.bindVertexArray(G.vao); gl.bindFramebuffer(gl.FRAMEBUFFER, o ? o.f : null); gl.viewport(0, 0, o ? o.w : canvas.width, o ? o.h : canvas.height);
    G.unit = 0; G.set(P, { uR: [G.W, G.H], uK: G.K, uTime: G.time, uNoise: { tex: G.noise } }); if (u) G.set(P, u);
  };
  G.set = (P, u) => { for (const n in u) { const l = P.u(n), v = u[n]; if (l == null || v == null) continue;
    if (typeof v === 'number') gl.uniform1f(l, v); else if (v.tex) { gl.activeTexture(gl.TEXTURE0 + G.unit); gl.bindTexture(v.kind || gl.TEXTURE_2D, v.tex); gl.uniform1i(l, G.unit++); } else if (v.v4) gl.uniform4fv(l, v.v4); else gl['uniform' + v.length + 'f'](l, ...v); } };
  G.tri = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
  G.pass = (P, o, u) => { G.use(P, o, u); G.tri(); };
  // 256 格會接起來的亂數，n2() 用
  { const r = SG.rnd(77), a = new Uint8Array(256 * 256 * 4); for (let i = 0; i < a.length; i++) a[i] = r() * 256; G.noise = G.tex({ w: 256, h: 256, ifmt: gl.RGBA8, data: a, wrap: gl.REPEAT }); }
  G.blank = G.target(1, 1, { ifmt: gl.RGBA8 });
  return G;
};
})();
