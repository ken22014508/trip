// 宣紙：幾萬根纖維疊出來的一小塊，四邊接得起來。
// 存成一張圖（一塊是 TILE 個單位寬）：紅＝表面高低，攤平成平均分布，所以「墨量 0.3」就剛好蓋住 3 成的紙；綠＝厚薄；藍＝浮在表面的長纖維；透明度＝比較大的起伏往光的方向斜多少（0.5 是平的）
import { Prog, texture, fbo, settle, rnd } from './kit.js';
export const TILE = 300, N = 1024, SLOPE = 2;
const HV = `
layout(location=0) in vec4 aA;layout(location=1) in vec4 aB;uniform vec2 uOff;out float vS;flat out vec4 vV;
void main(){float t=float(gl_VertexID/2)/10.,s=gl_VertexID%2==0?-1.:1.,a=aA.z+aB.x*(t-.5)+aB.y*(t-.5)*(t-.5)*2.;vec2 c=vec2(cos(aA.z),sin(aA.z)),m=vec2(-c.y,c.x);
  vec2 p=aA.xy+c*(t-.5)*aA.w+m*aA.w*(aB.x*(t-.5)*(t-.5)*.5+aB.y*(t-.5)*(t-.5)*(t-.5)*.8);vec2 n=vec2(-sin(a),cos(a));p+=n*s*(aB.z*.5+.75);vS=s*(aB.z*.5+.75)/(aB.z*.5);
  vV=vec4(aB.w,aB.z,0.,0.);gl_Position=vec4((p+uOff)/${N}.*2.-1.,0.,1.);}`;
const HF = `in float vS;flat in vec4 vV;uniform float uLong;out vec4 o;void main(){float d=abs(vS)*vV.y*.5,k=S(vV.y*.5+.6,vV.y*.5-.6,d)*sqrt(max(1.-min(vS*vS*.7,1.),0.));o=uLong>.5?vec4(0.,0.,k*vV.x,0.):vec4(k*vV.x,0.,0.,0.);}`;
const SQ = `in vec2 vUv;uniform sampler2D uS;out vec4 o;void main(){vec4 s=texture(uS,vUv);float m=textureLod(uS,vUv,1.6).r;o=vec4(s.r,s.r*s.r,s.b,m);}`;
const FIN = `in vec2 vUv;uniform sampler2D uS;out vec4 o;
float pn(vec2 p,float k){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
#define G(a) texelFetch(uNoise,ivec2(mod(i+a,k)+vec2(k,k*2.)),0).g
return mix(mix(G(vec2(0,0)),G(vec2(1,0)),f.x),mix(G(vec2(0,1)),G(vec2(1,1)),f.x),f.y);}
void main(){vec4 s=texture(uS,vUv),m=textureLod(uS,vUv,12.);float sd=sqrt(max(m.y-m.x*m.x,1e-8)),z=(s.r-m.x)/sd;z+=(h2(floor(gl_FragCoord.xy))-.5)*.5;
  float u=.5+.5*sign(z)*sqrt(1.-exp(-z*z*.6366));            // 攤平
  float c=pn(vUv*6.,6.)*.42+pn(vUv*13.,13.)*.30+pn(vUv*29.,29.)*.18+pn(vUv*61.,61.)*.10;
  vec2 q=vUv+vec2(.5,.7)/${TILE}.;float zm=clamp(.5+(s.a-m.a)/sd*.22,0.,1.),zq=clamp(.5+(texture(uS,q).a-m.a)/sd*.22,0.,1.);o=vec4(u,c,min(s.b,1.),.5+(zq-zm)*${SLOPE}.);}`;
export class Paper {
  constructor(kit) { this.kit = kit; const gl = kit.gl; this.p = [new Prog(gl, '纖維', HF, HV), new Prog(gl, '纖維的平方', SQ), new Prog(gl, '攤平纖維', FIN)]; }
  get ready() { return this.p.every(p => p.ready); }
  make() {
    const { kit } = this, gl = kit.gl, r = rnd(31), g = () => (r() + r() + r() - 1.5) / 1.5, raw = fbo(gl, 'rgba16f', N, N, { wrap: gl.REPEAT, mip: true }), sq = fbo(gl, 'rgba16f', N, N, { mip: true }), out = fbo(gl, 'rgba8', N, N, { wrap: gl.REPEAT, mip: true });
    // 大部分的纖維順著抄紙的方向躺，少數橫著；短的多，長的少
    const fine = [], long = []; for (let i = 0; i < 15000; i++) { const a = g() * 1.25 + (r() < .10 ? 1.57 : 0), k = r(); fine.push(r() * N, r() * N, a, 14 + 130 * k * k, g() * 1.5, g() * 1.8, .9 + 2.4 * r() ** 3, (r() < .5 ? -1 : 1) * (.25 + .75 * r())); }
    for (let i = 0; i < 95; i++) long.push(r() * N, r() * N, g() * 1.2 + (r() < .3 ? 1.57 : 0), 60 + 260 * r() ** 2, g() * 3.2, g() * 4, 1.1 + 1.8 * r() ** 2, .35 + .65 * r());
    const va = gl.createVertexArray(), vb = gl.createBuffer(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); for (const l of [0, 1]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, l * 16); gl.vertexAttribDivisor(l, 1); }
    const P = this.p[0].use(kit, raw); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(va);
    [fine, long].forEach((list, k) => { gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.STATIC_DRAW); P.set('uLong', k); for (const x of [-N, 0, N]) for (const y of [-N, 0, N]) { P.set('uOff', x, y); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 22, list.length / 8); } });
    gl.disable(gl.BLEND); gl.bindVertexArray(null); settle(gl, raw); this.p[1].use(kit, sq).tex('uS', raw).full(); settle(gl, sq); this.p[2].use(kit, out).tex('uS', sq).full(); settle(gl, out); kit.smooth(out, 4);
    raw.gone(); sq.gone(); gl.deleteBuffer(vb); gl.deleteVertexArray(va); this.t = out.t; return this;
  }
}
// 墨落在紙上：load＝這裡蓋到多少墨（乾的時候只沾到凸起來的纖維，露出來的白就是飛白）、tone＝墨多濃、halo＝離筆畫多近（滲出去的淡墨）
// tooth＝紙的高低，w＝邊緣多軟。回傳濃度，之後用 exp(-濃度) 當作透過去的光。墨比纖維高出多少，那裡就積多厚，所以一筆裡面有深有淺
export const LAY = `
float lay(float load,float tone,float halo,float tooth,float w){
  float th=.06+tooth*.80,c=S(th-w,th+w,load);                                              // 碰得到的纖維才有墨
  float up=max(load-th,0.),D=c*(1.75+3.4*up+1.9*S(.70,1.02,load));
  float bl=S(.30+tooth*.62,.42+tooth*.62,halo)*.16+S(.02,.8,halo+(tooth-.5)*.25)*.10;       // 滲進纖維的淡墨，毛毛的
  return D*tone+bl*tone*(1.-c);
}`;
