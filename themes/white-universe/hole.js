// 黑洞和繞著它轉的墨。
// 光在黑洞旁邊怎麼彎，先算成一張表：所以後面的墨環自己會折到上面變成一道拱，不是畫上去的。
// 墨環是一枝很大的筆沿著往裡捲的線一直畫：內圈快、外圈慢，一團一團的濃墨被越扯越長，最後掉進去。
import { Prog, texture, fbo, settle, pair, clamp } from './kit.js';
import { law } from './pull.js';
export const BC = 3 * Math.sqrt(3), BM = 34;        // 洞的邊在幾個 M、表算到多遠
function geo() {                                  // 橫的是瞄準黑洞旁邊多遠，直的是轉了多少角度，裡面存 1/r。黑洞附近切得特別細
  const N = 256, d = new Float32Array(N * N), f = u => 3 * u * u - u;
  for (let i = 0; i < N; i++) {
    const s = i / (N - 1) * 2 - 1, b = Math.max(.03, BC + Math.sign(s) * Math.abs(s) ** 3 * (s < 0 ? BC : BM - BC)), h = 3 * Math.PI / (N - 1) / 8; let u = 0, v = 1 / b, dead = 0;
    for (let k = 0; k < N; k++) { d[k * N + i] = dead ? 1 : Math.max(u, 0); for (let n = 0; n < 8 && !dead; n++) { const k1 = f(u), a = u + v * h / 2, k2 = f(a), b2 = u + (v + k1 * h / 2) * h / 2, k3 = f(b2), c = u + (v + k2 * h / 2) * h, k4 = f(c); u += h * (v + (k1 + k2 + k3) * h / 6); v += h * (k1 + 2 * k2 + 2 * k3 + k4) / 6; if (u > .9) dead = 1; if (u < -.2) { u = -.2; v = 0; } } }
  }
  return d;
}
// 一枝大筆拖過去留下的痕跡：橫的順著筆走，直的是一根一根毛。紅＝細毛、綠＝一束一束、藍＝更寬的、透明度＝水痕。都攤成平均分布
const PN = `float pn(vec2 p,vec2 k,float s){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
#define G(a) texelFetch(uNoise,ivec2(mod(mod(i+a,k)+vec2(s*17.,s*41.),256.)),0).g
return mix(mix(G(vec2(0,0)),G(vec2(1,0)),f.x),mix(G(vec2(0,1)),G(vec2(1,1)),f.x),f.y);}`;
const B1 = PN + `in vec2 vUv;out vec4 o;void main(){vec2 u=vUv;
  float a=pn(u*vec2(9.,250.),vec2(9.,250.),1.)*.34+pn(u*vec2(22.,250.)+vec2(0.,.37),vec2(22.,250.),2.)*.24+pn(u*vec2(16.,120.),vec2(16.,120.),3.)*.30+pn(u*vec2(7.,52.),vec2(7.,52.),4.)*.30;
  float b=pn(u*vec2(6.,64.),vec2(6.,64.),5.)*.45+pn(u*vec2(11.,120.),vec2(11.,120.),6.)*.30+pn(u*vec2(4.,27.),vec2(4.,27.),7.)*.40;
  float c=pn(u*vec2(4.,14.),vec2(4.,14.),8.)*.5+pn(u*vec2(7.,31.),vec2(7.,31.),9.)*.35+pn(u*vec2(15.,60.),vec2(15.,60.),10.)*.18;
  vec2 q=u+vec2(pn(u*8.,vec2(8.),11.)-.5,pn(u*8.,vec2(8.),12.)-.5)*.10;float d=pn(q*vec2(9.,9.),vec2(9.),13.)*.5+pn(q*vec2(21.,21.),vec2(21.),14.)*.28+pn(q*vec2(47.,47.),vec2(47.),15.)*.16;o=vec4(a,b,c,d);}`;
const B2 = `in vec2 vUv;uniform sampler2D uS;out vec4 o;void main(){vec4 m=vec4(0.),v=vec4(0.);for(int j=0;j<16;j++)for(int i=0;i<32;i++){vec4 s=texelFetch(uS,ivec2(i*64+7*j%64,j*32+5*i%32),0);m+=s;v+=s*s;}m/=512.;v=sqrt(max(v/512.-m*m,1e-6));vec4 z=(texture(uS,vUv)-m)/v;o=.5+.5*sign(z)*sqrt(1.-exp(-z*z*.6366));}`;
// 墨團：橫的是在哪一條往裡掉的線上（見 pull.js 的 lane）、直的是多遠（取對數）。順著線存，墨團只會直直往下掉，捲得再斜也不會變成階梯。正的是一團濃墨，負的是一塊空的
const KW = 512, KH = 96;
const DK = `
in vec2 vUv;uniform sampler2D uK;uniform vec4 uQ,uSa[8];uniform float uSb[8];uniform int uN;out vec4 o;const vec2 Z=vec2(${KW}.,${KH}.);
vec4 g4(vec2 q){return textureLod(uK,q/Z,0.);}
vec4 cub(vec2 p){vec2 q=p-.5,i=floor(q)+.5,f=q-i+.5,a=f*(-.5+f*(1.-.5*f)),b=1.+f*f*(-2.5+1.5*f),c=f*(.5+f*(2.-1.5*f)),d=f*f*(-.5+.5*f),g=b+c,p0=i-1.,p3=i+2.,p1=i+c/g;
  return (g4(p1)*g.x*g.y+g4(vec2(p0.x,p1.y))*a.x*g.y+g4(vec2(p3.x,p1.y))*d.x*g.y+g4(vec2(p1.x,p0.y))*g.x*a.y+g4(vec2(p1.x,p3.y))*g.x*d.y)/(g.x*g.y+(a.x+d.x)*g.y+(a.y+d.y)*g.x);}
float psi(vec2 p){return n2(vec2(mod(p.x,12.),p.y));}
void main(){
  float dt=uQ.x,th=vUv.x*TAU,la=vUv.y*3.3,r=2.2*exp(la);vec4 h=textureLod(uK,vUv,0.);
  vec2 q=vec2((th-uQ.y*.8)*12./TAU,la*5.+uQ.y*.35);float e=.08,A=.045*S(3.6,6.,r);vec2 cu=vec2(psi(q+vec2(0.,e))-psi(q-vec2(0.,e)),-(psi(q+vec2(e,0.))-psi(q-vec2(e,0.))))/(2.*e)*A;
  float fall=uQ.z*pow(max(r,2.5),-1.5)*(.86+.28*max(h.r,0.));vec2 b=vec2(th-cu.x*dt,max(la+(fall+cu.y)*dt,0.));
  float v=cub(vec2(b.x/TAU*Z.x,min(b.y/3.3,.999)*Z.y)).r;if(b.y>3.28)v=0.;v*=exp(-dt*(.050+.9*S(3.4,2.6,r)));
  for(int i=0;i<uN;i++){vec4 a=uSa[i];float x=th-a.x;x-=TAU*floor(x/TAU+.5);x/=a.z;float y=(la-log(a.y/2.2))/a.w;float k=exp(-x*x-y*y)*(.75+.5*n2(vec2(th*9.,la*14.)));v+=uSb[i]*k*(1.-abs(v)*.5);}
  o=vec4(clamp(v,-1.4,1.8),0.,0.,1.);}`;
export class Hole {
  constructor(kit) { this.kit = kit; const gl = kit.gl; this.p = [new Prog(gl, '筆痕', B1), new Prog(gl, '攤平筆痕', B2), new Prog(gl, '墨團', DK)]; }
  get ready() { return this.p.every(p => p.ready); }
  make() {
    const { kit } = this, gl = kit.gl, raw = fbo(gl, 'rgba16f', 2048, 512), b = fbo(gl, 'rgba8', 2048, 512, { wrap: gl.REPEAT, mip: true }); this.p[0].use(kit, raw).full(); this.p[1].use(kit, b).tex('uS', raw).full(); settle(gl, b); kit.smooth(b, 4); raw.gone();
    this.bri = b.t; this.geo = texture(gl, 'r16f', 256, 256, geo()); this.K = pair(gl, 'rgba16f', KW, KH, { wrap: gl.REPEAT }); return this;
  }
  wipe() { const gl = this.kit.gl; for (const k of [this.K.a, this.K.b]) { gl.bindFramebuffer(gl.FRAMEBUFFER, k.f); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); } }
  // 往前流一步。list 是這一格掉進來的墨團 [哪一條線, 多遠, 多寬, 多厚, 多濃]；sv 轉多快
  step(list, dt, t, sv, gal) {
    const a = new Float32Array(32), b = new Float32Array(8), n = Math.min(list.length, 8); for (let i = 0; i < n; i++) { a.set(list[i].slice(0, 4), i * 4); b[i] = list[i][4]; }
    this.p[2].use(this.kit, this.K.write).tex('uK', this.K.read).set('uQ', Math.min(dt, .05), t % 1000, clamp(sv, -2, 3) * law(gal).W, 0).arr('uSa', 4, a).arr('uSb', 1, b).int('uN', n).full(); this.K.swap();
  }
}
