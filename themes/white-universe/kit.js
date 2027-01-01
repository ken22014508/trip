// 共用的底子：WebGL 小工具，和每支著色程式的開頭。
// 座標一律是「設計單位」：寬至少 390、高至少 760，y 往下。R 是整張紙多大，uPx 是一個像素等於幾個單位。
// 存在貼圖裡的畫面也是 y 往下：貼圖座標永遠等於 位置 / R。
export const COMMON = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
uniform vec2 R;uniform float uPx,uTime;uniform sampler2D uNoise;
#define S(a,b,x) smoothstep(a,b,x)
#define sat(x) clamp(x,0.,1.)
#define TAU 6.2831853
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// 平滑的亂數，一次給四個不一樣的；n2 只要一個
vec4 n4(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return textureLod(uNoise,(i+f+.5)/256.,0.);}
float n2(vec2 p){return n4(p).r;}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+17.3;a*=.5;}return s;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float box(vec2 p,vec2 c,vec2 b,float r){vec2 d=abs(p-c)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
// 顏色一路用線性光算，最後才壓成螢幕的顏色。back 是反過來：想在螢幕上看到 y 這個反射率，要給多少光
vec3 aces(vec3 x){return sat((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14));}
vec3 back(vec3 y){y=min(y,.955);vec3 a=2.51-2.43*y,b=.03-.59*y;return (-b+sqrt(b*b+.56*a*y))/(2.*a);}
vec3 show(vec3 c,vec2 px){return pow(aces(max(c,0.)),vec3(1./2.2))+(h2(px+fract(uTime)*61.)-.5)/200.;}
// 存進 8 位元貼圖用的壓法，取出來再平方乘回去
vec3 pack(vec3 c){return sqrt(clamp(c,0.,4.)*.25);}
vec3 unpack(vec3 c){return c*c*4.;}
// 光：左上一大扇窗，右下一條窄燈。d 是反射出去的方向
const vec3 LIGHT=vec3(-.376,-.507,.776);
float win(vec2 d){vec2 q=rot(.32)*(d-vec2(-.40,-.62));float a=S(.16,-.10,box(q,vec2(0.),vec2(.34,.20),.06));q=rot(-.9)*(d-vec2(.72,.66));return a+.55*S(.05,-.03,box(q,vec2(0.),vec2(.50,.035),.03));}
// 換頁最黑的那一刻：一整片平的黑釉，只映著一點窗
vec3 glaze(vec2 p){vec2 e=(p-R*.5)/900.;return vec3(.0035,.0035,.0042)+vec3(.80,.88,1.)*win(e*1.5+vec2(.02,-.05))*.030;}
`;
// 會被扯彎的黑釉。sag 是那一點把釉面往下扯：w 是那一點在哪、扯多深、繃多緊，回傳釉面往哪邊斜多少
// lacq 是斜的釉面看到的房間：窗的邊緣很利，一邊亮一邊暗下去；完全平的時候跟 glaze 一樣
export const LACQ = `
uniform float uRnd;                                // 褶子的稜線多圓：0 是利的（炸開的那一刻），1 是軟軟的一道，坡度連續轉過去，光才會只掃過稜線
uniform float uTurn;                               // 整圈褶子轉了幾條（換頁時跟著往裡流的東西一起轉，塌縮到底剛好轉回 0）
float sash(vec2 d){vec2 q=rot(.32)*(d-vec2(-.42,-.66));float g=S(.46,-.50,q.x+q.y*.5);return S(.03,-.03,box(q,vec2(0.),vec2(.42,.27),.02))*(1.2+15.*g*g*g);}
float rdg=0.;                                       // sag 算完順便留下：這一點離稜線多近（1 在稜線上，0 在谷底）
vec2 sag(vec2 p,vec4 w){
  vec2 d=p-w.xy;float r=length(d)+.5;vec2 u=d/r;float l=70./(r+70.),a=atan(d.y,d.x)/6.2831853+.10*log(r),ph=a*31.+uTurn+(n2(u*2.1+5.)-.5)*3.+(n2(vec2(r*.012,a*9.))-.5)*.5,k=floor(ph),f=ph-k,f2=fract(ph*2.+h1(mod(k,31.)+3.)*7.);
  float e=max(.26*uRnd,1e-4),s=uRnd>0.?S(0.,e,min(f,1.-f)):1.,s2=uRnd>0.?S(0.,e,min(f2,1.-f2)):1.;
  float m=min(f,1.-f),m2=min(f2,1.-f2);rdg=exp(-m*m*90.)*(.35+.9*h1(floor(ph+.5)-31.*floor(floor(ph+.5)/31.)+9.))+exp(-m2*m2*60.)*.28;
  return u*w.z*l*l+vec2(-u.y,u.x)*w.w*(.35*l+100./(r+320.)*S(8.,60.,r))*s*((2.*f-1.)*(.25+1.2*h1(mod(k,31.)))+(2.*f2-1.)*s2*.35);
}
float haze(vec2 d){vec2 e=d-vec2(-.55,-.80);return exp(-dot(e,e)*1.3);}
vec3 lacq(vec2 p,vec2 g){vec3 n=normalize(vec3(-g,1.)),r=vec3(2.*n.z*n.xy,2.*n.z*n.z-1.);vec2 d0=(p-R*.5)/900.*1.5+vec2(.02,-.05),d=d0+r.xy;float t=S(.0003,.02,1.-n.z),F=.030+.97*pow(1.-n.z,5.),w=win(d)+t*sash(d)+t*(haze(d)-haze(d0))*1.6+t*.8*(exp(-dot(d-vec2(.8,.75),d-vec2(.8,.75))*1.6)-exp(-dot(d0-vec2(.8,.75),d0-vec2(.8,.75))*1.6));return max(vec3(.0035,.0035,.0042)+vec3(.80,.88,1.)*w*F*S(-.08,.12,r.z),vec3(.0012,.0012,.0015));}
// 那一點燒得發亮，照在往下陷的釉面上：朝著它的那一面、每一條褶的稜線都亮一下
vec3 ember(vec2 p,vec2 g,vec2 o){vec2 d=p-o;float r=length(d)+.5;vec3 n=normalize(vec3(-g,1.)),L=normalize(vec3(-d/r*r,16.+r*.25)),h=normalize(L+vec3(0.,0.,1.));float k=max(dot(n,h),0.);return vec3(1.,.55,.14)*(pow(k,80.)*3.4+pow(k,14.)*.08)*(24./(r+24.))*(24./(r+24.))*2.8+vec3(1.,.62,.20)*(.55*exp(-r/9.)+.08*exp(-r/30.));}
`;
// 蓋滿整張的三角形。vUv 永遠是 y 往下；畫到螢幕上要把 uFlip 設成 1
export const FULL = `#version 300 es
uniform float uFlip;out vec2 vUv;
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vUv=p*.5+.5;if(uFlip>.5)vUv.y=1.-vUv.y;gl_Position=vec4(p,0.,1.);}`;

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sat = x => clamp(x, 0, 1), mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const rnd = s => { s = Math.floor(Math.abs(s)) % 2147483646 + 1; return () => (s = s * 48271 % 2147483647) / 2147483647; };

// 停一下，讓瀏覽器先處理手指和畫面
export const breath = () => new Promise(r => window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 250 }) : setTimeout(r, 12));

// 一支著色程式。做好之前先在背景準備，ready 問好了沒；use 開始用，set 給數值，tex 給貼圖（自動排編號）
export class Prog {
  constructor(gl, name, frag, vert = FULL, common = COMMON) {
    this.gl = gl; this.name = name; this.ext = gl.getExtension('KHR_parallel_shader_compile'); this.p = gl.createProgram(); this.src = []; this.loc = {};
    for (const [type, src] of [[gl.VERTEX_SHADER, vert.startsWith('#version') ? vert : common + vert], [gl.FRAGMENT_SHADER, frag.startsWith('#version') ? frag : common + frag]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(this.p, s); this.src.push([s, src]); }
    gl.linkProgram(this.p);
  }
  get ready() { return !this.ext || this.gl.getProgramParameter(this.p, this.ext.COMPLETION_STATUS_KHR); }
  check() {
    const gl = this.gl; if (this.ok || gl.getProgramParameter(this.p, gl.LINK_STATUS)) { this.ok = true; return this; }
    for (const [s, src] of this.src) if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s) || '', at = +(log.match(/0:(\d+)/) || [])[1]; throw new Error(this.name + '：' + log.slice(0, 600) + (at ? '\n>> ' + src.split('\n')[at - 1] : '')); }
    throw new Error(this.name + '：' + gl.getProgramInfoLog(this.p));
  }
  // to：畫到哪裡（fbo() 做的東西；不給就是螢幕）
  use(kit, to) {
    const gl = this.gl; this.check(); gl.useProgram(this.p); this.unit = 0; gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.ms || to.f : null); gl.viewport(0, 0, to ? to.w : kit.w, to ? to.h : kit.h);
    this.set('R', kit.R[0], kit.R[1]).set('uPx', to ? kit.R[0] / to.w : kit.R[0] / kit.w).set('uTime', kit.time % 1000).set('uFlip', to ? 0 : 1).tex('uNoise', kit.noise); return this;
  }
  u(n) { return n in this.loc ? this.loc[n] : this.loc[n] = this.gl.getUniformLocation(this.p, n); }
  set(n, ...v) { const l = this.u(n); if (l) this.gl[['', 'uniform1f', 'uniform2f', 'uniform3f', 'uniform4f'][v.length]](l, ...v); return this; }
  int(n, v) { this.gl.uniform1i(this.u(n), v); return this; }
  arr(n, size, v) { this.gl[`uniform${size}fv`](this.u(n + '[0]'), v); return this; }
  tex(n, t) { const gl = this.gl, l = this.u(n); if (l) { gl.activeTexture(gl.TEXTURE0 + this.unit); gl.bindTexture(gl.TEXTURE_2D, t.t || t); gl.uniform1i(l, this.unit++); } return this; }
  full() { const gl = this.gl; gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3); }
}
// 貼圖。type 是 'rgba8'、'rgba16f'、'r16f'、'rgba32f'（32f 只能用最近的點，不能當畫布）
export function texture(gl, type, w, h, data = null, { wrap = gl.CLAMP_TO_EDGE, mip = false, near = false } = {}) {
  const [i, f, t] = { rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], rgba16f: [gl.RGBA16F, gl.RGBA, data instanceof Float32Array ? gl.FLOAT : gl.HALF_FLOAT], r16f: [gl.R16F, gl.RED, gl.FLOAT], rgba32f: [gl.RGBA32F, gl.RGBA, gl.FLOAT] }[type], x = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D, x); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, t, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); near = near || type === 'rgba32f';
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, near ? gl.NEAREST : mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  if (mip) gl.generateMipmap(gl.TEXTURE_2D); return x;
}
// 可以畫上去的貼圖。ms 是鋸齒要抹幾次（畫完要呼叫 settle），depth 是要不要分前後
export function fbo(gl, type, w, h, { ms = 0, depth = false, ...o } = {}) {
  const t = texture(gl, type, w, h, null, o), f = gl.createFramebuffer(), r = { t, f, w, h, mip: o.mip, gone() { gl.deleteTexture(t); gl.deleteFramebuffer(f); r.ms && gl.deleteFramebuffer(r.ms); (r.rb || []).forEach(b => gl.deleteRenderbuffer(b)); } };
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  if (ms || depth) {
    const fmt = type === 'rgba8' ? gl.RGBA8 : gl.RGBA16F, most = Math.max(0, ...(gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES) || [])); r.ms = gl.createFramebuffer(); r.rb = []; r.rb.deep = depth;
    for (const n of [Math.min(ms, most), 0]) { gl.bindFramebuffer(gl.FRAMEBUFFER, r.ms); for (const [a, b] of [[fmt, gl.COLOR_ATTACHMENT0], ...(depth ? [[gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] : [])]) { const q = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, q); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, a, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, b, gl.RENDERBUFFER, q); r.rb.push(q); } if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) break; }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return r;
}
// 畫完以後把抹過鋸齒的結果搬進貼圖，需要的話順便做縮小版。手機的顯示卡（tiled）要告訴它前後深度和抹鋸齒的暫存可以丟，才不會存進記憶體又讀回來；電腦的反而會變慢，不用說
export function settle(gl, r) {
  if (r.ms) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, r.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, r.f); if (gl.tiled && r.rb.deep) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]); gl.blitFramebuffer(0, 0, r.w, r.h, 0, 0, r.w, r.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); if (gl.tiled) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]); }
  if (r.mip) { gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D, r.t); gl.generateMipmap(gl.TEXTURE_2D); }
}
// 一對可以互換的畫布，模擬用：讀 read、寫 write、寫完 swap
export function pair(gl, type, w, h, o) { const p = { w, h, a: fbo(gl, type, w, h, o), b: fbo(gl, type, w, h, o), swap() { [p.a, p.b] = [p.b, p.a]; }, get read() { return p.a; }, get write() { return p.b; }, gone() { p.a.gone(); p.b.gone(); } }; return p; }

// 每個模組都會拿到的東西：gl、畫布大小、紙多大、時間、亂數圖
export class Kit {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); if (!gl) throw new Error('這個瀏覽器沒有 WebGL2');
    gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear'); this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const who = gl.getExtension('WEBGL_debug_renderer_info'); gl.tiled = /Apple|Adreno|Mali|PowerVR|Xclipse/.test(gl.getParameter(who ? who.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
    this.most = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192); this.c = canvas; this.time = 0; this.w = this.h = 1; this.R = [390, 844]; const r = rnd(77), d = new Uint8Array(256 * 256 * 4).map(() => r() * 256); this.noise = texture(gl, 'rgba8', 256, 256, d, { wrap: gl.REPEAT });
  }
  // w、h：畫布幾個像素；R：紙是幾個單位
  size(w, h, R) { this.w = w; this.h = h; this.R = R; if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; } }
  smooth(t, n = 4) { if (this.aniso) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + 15); gl.bindTexture(gl.TEXTURE_2D, t.t || t); gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, n); } }
}
