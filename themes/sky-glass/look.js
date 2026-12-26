// 玻璃怎麼看：讀貼圖 F，算光從窗外穿過來往哪裡折、折的時候散成一點點彩色、厚的地方吃掉一點顏色。
(() => {
'use strict';
const SG = window.SG;
SG.LOOK = `
uniform sampler2D uF,uV,uE;uniform vec2 uSun;uniform vec3 uLit,uAmb;
struct Lq{float n,r,d;vec2 nl;};
// n>0 是裡面；r 粗細（點）；d 離邊緣多遠（點，裡面是正的）；nl 表面朝哪邊歪（y 往下，大小 0 到 1）
Lq readF(vec2 p){vec4 f=textureLod(uF,vec2(p.x,uR.y-p.y)/uR,0.);if(f.x<2e-4)return Lq(-9.,1.,-99.,vec2(0.));float n=log(f.x+.0006)/3.,r=max(f.y/f.x,.3);return Lq(n,r,r*(1.-sqrt(max(1.-n,0.))),f.zw/f.x);}
vec3 V(vec2 p,float l){return textureLod(uV,vec2(p.x,uR.y-p.y)/uR,l).rgb;}
vec3 E(vec2 t,float l){return textureLod(uE,t2e(t),l).rgb;}
// 光從眼睛出發：正面折一次、背面再折一次（back：背面有多鼓，0 是貼著平的玻璃）。xy 是出去的方向，z 是透過來多少
vec3 lens(vec2 t,vec2 N,float ior,float back){float z=sqrt(max(1.-dot(N,N),.0006));vec3 d=normalize(vec3(t,1.)),n=vec3(N,-z),q=refract(d,n,1./ior);vec2 B=N*back;vec3 m=vec3(-B,-sqrt(max(1.-dot(B,B),.01)));float c=max(-dot(q,m),0.),k=1.-ior*ior*(1.-c*c);
  vec3 o=ior*q+(ior*c-sqrt(max(k,0.)))*m;float F=.04+.96*pow(1.-max(-dot(d,n),0.),5.);vec2 s=o.xy/max(o.z,.10);float l=length(s);s*=min(1.,3.2/max(l,.01));return vec3(s,(1.-F)*S(.0,.10,k));}
// 正面反射到的東西：我們這一側。左上有一片亮的天光，其他是暗暗的
vec3 room(vec3 d,vec3 n){vec3 r=reflect(d,n);vec2 u=r.xy/max(1.-r.z,.05);vec2 b=abs(u-vec2(-.40,.46)-vec2(.10,0.)*u.y)-vec2(.10,.20);float w=S(.07,-.03,max(b.x,b.y));vec2 b2=abs(u-vec2(.52,-.30))-vec2(.05,.16);float w2=S(.08,-.02,max(b2.x,b2.y));return uAmb*(.55+.5*r.y)+(uAmb*9.+uLit*3.)*(w+.35*w2);}
// 一塊玻璃看出去的顏色。t 是方向，nl 表面（y 往下），r 粗細，tint 每一點厚度吃掉多少顏色
vec3 glass(vec2 t,vec2 nl,float r,float ior,float back,vec3 tint){
  float x=min(length(nl),.985);vec2 N=vec2(nl.x,-nl.y);N*=min(1.,.985/max(length(N),1e-3));float x4=x*x*x*x,sp=(.32+x4*1.15/(1.03-x))/(uK*r)+.0006,lo=max(log2(sp*640.),0.);
  vec3 c,tr;for(int k=0;k<3;k++){vec3 b=lens(t,N,ior+.018*float(k-1),back);vec2 q=b.xy-uSun;float s2=2.4e-4+sp*sp*.5;tr[k]=b.z;c[k]=E(b.xy,lo)[k]*b.z+uLit[k]*(9.*min(1.,.0155/sqrt(s2))*exp(-dot(q,q)/s2*.5)+.30*exp(-length(q)*10.))*b.z;}
  // 全反射的那一圈：光在玻璃裡多繞一次才出來，看到的是更旁邊的天和海，深而不黑
  vec2 w=-N/max(x,.01);vec3 deep=E(w*vec2(1.7,1.3)+vec2(0.,.35),3.5);c+=(1.-tr)*deep*mix(.62,.42,x4);
  float th=r*sqrt(max(1.-x*x,0.));c*=exp(-tint*(th+r*.55*S(.55,1.,x)+4.*S(8.,2.5,r)));
  vec3 d=normalize(vec3(t,1.)),n=vec3(N,-sqrt(1.-x*x));float F=.04+.96*pow(1.-max(-dot(d,n),0.),5.);
  vec2 L=normalize(uSun-t+1e-4);float bk=dot(N,-L);
  // 陽光穿進來，聚在背光那一側的裡面
  c+=(uLit*.13+uAmb*.03)*exp(-pow((x-.62)/.17,2.))*pow(sat(bk/max(x,.05)*.62+.38),2.6);
  return c*(1.-.30*S(.84,1.,x))+room(d,n)*min(F,.5);}
const vec3 TINT=vec3(.034,.011,.006);
`;
// 切磨過的斜面：離邊 d 點、那一筆半寬 r。回傳表面歪多少（正弦）。最外圈一道很陡的邊，再來一整片平的斜面，粗的筆畫中間留一塊平台
SG.CUT = `
float bevel(float r){return r<4.5?r+1.:mix(r+1.,min(r*.66,6.5),S(4.5,6.5,r));}
float cutN(float d,float r){float b=bevel(r);return mix(.93,mix(.50,.56,sat(d/b)),S(.35,1.15,d))*S(b+.30,b-.30,d);}
`;
// 字畫進 F。uG 是水的樣子，uH 是硬的樣子（離邊多遠、朝哪邊），uTl＝往哪邊歪、多硬、剩多少
SG.makeInk = G => {
  const FR = SG.CUT + `uniform sampler2D uG,uH;uniform vec4 uTl;in vec2 uv;in vec4 j;in vec2 k;out vec4 o;
void main(){vec4 g=textureLod(uG,uv,0.);float r=g.z;if(g.w<0.)g.xy*=(1.-g.w/r)/max(length(g.xy),1e-3);float x2=dot(g.xy,g.xy);vec2 G=-g.xy*r;G=vec2(j.x*G.x+j.z*G.y,j.y*G.x+j.w*G.y);
  float ar=abs(j.x*j.w-j.y*j.z),lost=1.-clamp(ar,0.,1.)*k.x;float ps=.5*r*r*(1.-x2-max(lost,0.)*1.02);float R=sqrt(max(2.*ps+dot(G,G),.04));float n=2.*ps/(R*R);vec2 N=-G/R;
  if(uTl.z>0.){vec4 h=textureLod(uH,uv,0.);float d=h.w-max(lost,0.)*h.z,x=max(1.-d/h.z,0.),l=length(h.xy);vec2 c=h.xy*(l>.8?1./l:1.)*cutN(d,h.z)+uTl.xy;float hn=d<-1.6?-9.:1.-x*x;n=mix(n,hn,uTl.z);N=mix(N,c,uTl.z);R=mix(R,h.z,uTl.z);}
  float e=exp(3.*n)-.0006;if(e<=0.||n<-3.4)discard;e=min(e,20.1);o=e*vec4(1.,R,N);}`;
  // 很多小字一次畫完：每個字從大圖裡切一塊
  const many = `#version 300 es
precision highp float;layout(location=0) in vec4 a;layout(location=1) in vec4 b;uniform vec2 uR;uniform vec4 uTl;out vec2 uv;out vec4 j;out vec2 k;
void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);uv=b.xy+c*b.zw;j=vec4(1.,0.,0.,1.);k=vec2(uTl.w,0.);vec2 p=a.xy+c*a.zw;gl_Position=vec4(p.x/uR.x*2.-1.,1.-p.y/uR.y*2.,0.,1.);}`;
  return { many: () => G.program('很多小字', FR, many), quad: G.program('字', FR, `#version 300 es
precision highp float;uniform vec2 uR;uniform vec4 uBox,uTl,uMv;out vec2 uv;out vec4 j;out vec2 k;
void main(){uv=vec2(gl_VertexID&1,gl_VertexID>>1);j=vec4(1.,0.,0.,1.);k=vec2(uTl.w,0.);vec2 q=(uv-.5)*uBox.zw,p=uBox.xy+uBox.zw*.5+q*(1.-dot(q,uTl.xy)/90.-dot(uTl.xy,uTl.xy)*.3);p=uMv.xy+(p-uMv.xy)*uMv.z+vec2(0.,uMv.w);gl_Position=vec4(p.x/uR.x*2.-1.,1.-p.y/uR.y*2.,0.,1.);}`),
    mesh: G.program('化開的字', FR, `#version 300 es
precision highp float;layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec2 c;uniform vec2 uR;out vec2 uv;out vec4 j;out vec2 k;
void main(){uv=a.zw;j=b;k=c;gl_Position=vec4(a.x/uR.x*2.-1.,1.-a.y/uR.y*2.,0.,1.);}`) };
};
})();
