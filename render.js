import { X0, Y0, GW, GH, CELL } from './world.js?v=11';
const VS = `#version 300 es
in vec2 p; out vec2 s; void main(){ s=p; gl_Position=vec4(p,0.,1.); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 s; out vec4 o;
uniform sampler2D A, B, C; uniform vec2 G, view, cam; uniform float scale, T, slope;
uniform vec4 R[24]; uniform float held[24]; uniform int nR; uniform vec4 brush; uniform float cs; uniform float hasW, oy, Md; uniform vec4 WR; uniform vec3 Qs; uniform vec4 Se; uniform vec2 Sn; uniform float rain;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ return ns(p)*.5+ns(p*2.1+7.)*.3+ns(p*4.3+3.)*.2; }
// How far inside the editable slice a point is: 1 inside, 0 out in the wider world.
float inside(vec2 w){ vec2 m=min(w-vec2(2.,3.),G-vec2(3.,4.)-w); return hasW>.5?smoothstep(0.,2.5,min(m.x,m.y)):1.; }
vec4 world(vec2 w){ vec4 c=texture(C,(w-WR.xy)/WR.zw); float q=w.y<0.?mix(Qs.y,Qs.x,clamp(-w.y/300.,0.,1.)):Qs.z;
  float hw=clamp((-c.y+(q-1.)*1.1)*.2,0.,.62); float wy=w.y+oy; if(wy>444.) hw=max(hw*step(-1.05,c.x),-1.-c.x);
  float off=max(max(-w.y,w.y-G.y),0.); return vec4(c.x,hw,c.z,mix(Md,.004*q,smoothstep(0.,170.,off))); }
vec4 sA(vec2 w){ float k=inside(w); if(k>=1.) return texture(A,(w+.5)/G); vec4 o=world(w); return k<=0.?o:mix(o,texture(A,(w+.5)/G),k); }
vec4 sB(vec2 w){ float k=inside(w); if(k>=1.) return texture(B,(w+.5)/G); vec4 c=texture(C,(w-WR.xy)/WR.zw);
  vec4 o=vec4(0.,c.y<1.5?.85:.12,0.,c.w); return k<=0.?o:mix(o,texture(B,(w+.5)/G),k); }
vec4 sA4(vec2 w){ return .25*(sA(w+vec2(.45,.2))+sA(w+vec2(-.2,.45))+sA(w+vec2(-.45,-.2))+sA(w+vec2(.2,-.45))); }
// Canopies: one jittered crown per grid square, sized by how grown the tree there is.
vec4 crown(vec2 w,float grow){ vec2 g=w/cs, i0=floor(g); vec4 best=vec4(0.);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 i=i0+vec2(x,y); float r1=hash(i+3.1),r2=hash(i+9.7);
    vec2 c=(i+.5+.7*(vec2(r1,r2)-.5)); float t=sB(c*cs).w; if(t<.06) continue;
    float r=(.22+.5*sqrt(t))*(.8+.4*hash(i+5.5))*grow; vec2 d=g-c; float an=atan(d.y,d.x);
    float l=length(d)/(r*(1.+.09*sin(an*5.+r1*30.)+.06*sin(an*9.+r2*30.)));
    if(l<1.){ float hgt=(1.-l*l)*(.6+t*.4)+r2*.15; if(hgt>best.x) best=vec4(hgt,d/r,r1); } }
  return best; }
void main(){
  vec2 w=cam+vec2(s.x,-s.y)*view/scale*.5;
  if(hasW<.5&&(w.x<.5||w.y<1.||w.x>G.x-1.5||w.y>G.y-2.)||w.x<WR.x+1.||w.y<WR.y+1.||w.x>WR.x+WR.z-1.||hasW<.5&&w.y>WR.y+WR.w-1.){ o=vec4(.075,.085,.08,1.); return; }
  vec4 a=sA4(w); vec4 b=sB(w); float inn=inside(w), far=smoothstep(4.,1.6,scale);
  float e=mix(1.6,.7,inn);
  vec2 gr=vec2(sA4(w+vec2(e,0)).x-sA4(w-vec2(e,0)).x, sA4(w+vec2(0,e)).x-sA4(w-vec2(0,e)).x)/(2.*e);
  float veg=smoothstep(.08,.75,a.z+.35*(fb(w*1.3)-.5));
  float grain=fb(w*3.2), peb=ns(w*7.);
  vec3 L=normalize(vec3(-.6,-.65,.75));
  // ground
  vec2 bump=vec2(ns(w*5.+.2)-ns(w*5.-.2),ns(w*5.+vec2(.2,-.2))-ns(w*5.-vec2(.2,-.2)))*.5;
  vec2 tuft=vec2(fb(w*2.2+vec2(.25,0))-fb(w*2.2-vec2(.25,0)),fb(w*2.2+vec2(0,.25))-fb(w*2.2-vec2(0,.25)));
  vec3 n=normalize(vec3(-gr*2.6-mix(bump*.5,tuft*2.4,veg),1.));
  float lit=.42+.78*max(0.,dot(n,L));
  float hi=smoothstep(2.,9.,a.x)*(1.-inn); // mountains use broad shading, not pebble-scale light
  n=normalize(mix(n,vec3(-gr*1.5-bump*.3,1.),hi)); lit=mix(.42+.78*max(0.,dot(n,L)),.3+1.0*max(0.,dot(n,L)),hi);
  // cast shadow from banks
  float sh=0.; for(int k=1;k<5;k++){ float d=float(k)*.9; sh=max(sh,sA(w+vec2(-.68,-.73)*d).x-a.x-d*.13); }
  lit*=1.-.55*smoothstep(0.,.25,sh);
  vec3 gravel=mix(vec3(.60,.52,.41),vec3(.80,.73,.61),grain); gravel=mix(gravel,vec3(.50,.47,.43),step(.8,peb)*.5);
  vec3 grass=mix(vec3(.20,.32,.13),vec3(.45,.54,.22),fb(w*.9+11.)); grass=mix(grass,vec3(.13,.25,.11),smoothstep(.55,.8,fb(w*1.7+4.))*min(a.z,1.));
  grass=mix(grass,mix(vec3(.07,.17,.09),vec3(.20,.33,.15),smoothstep(.35,.7,fb(w*1.1+23.))),smoothstep(1.05,1.6,a.z)*.85);
  grass=mix(grass,vec3(.60,.55,.27)*(.75+.5*fb(w*.9+11.)),Se.y*.5+Se.z*.28+Se.w*.45); grass=mix(grass,grass*vec3(.95,1.18,.9),Se.x*.5);
  vec3 sprout=mix(gravel,vec3(.50,.55,.27),.6);
  vec3 c=mix(gravel,mix(sprout,grass,smoothstep(.3,1.,veg)),veg);
  // bare rock up high
  float stone=(1.-inn)*smoothstep(9.,17.,a.x+4.*(fb(w*.25)-.5)); c=mix(c,mix(vec3(.38,.37,.36),vec3(.56,.54,.51),fb(w*.5+3.)),stone);
  // snow: a line that moves with the seasons in the mountains, a dusting in the valley
  float sn=(1.-inn)*smoothstep(Sn.x-2.,Sn.x+3.,a.x+5.*(fb(w*.16+9.)-.5)+3.*(n.z-.8));
  sn=max(sn,smoothstep(1.-Sn.y,1.25-Sn.y,fb(w*.45+77.)*.75+.25*fb(w*2.))*step(.01,Sn.y)); c=mix(c,vec3(.90,.93,.97),sn*.92);
  // damp margin
  float hw=a.y; c*=mix(1.,.72,smoothstep(.0,.03,hw)); c*=lit*1.12;
  // water
  float wet=smoothstep(.012,.05,hw);
  vec2 v=b.xy; float sp=length(v);
  float f1=fract(T*.35), f2=fract(T*.35+.5);
  float r1=fb((w-v*f1*2.6)*vec2(1.5)), r2=fb((w-v*f2*2.6)*vec2(1.5)+19.);
  float rip=mix(r1,r2,abs(f1*2.-1.));
  float sea=(1.-inn)*smoothstep(.0,.25,-1.-a.x)*step(444.,w.y+oy);
  vec3 deep=mix(vec3(.05,.27,.32),vec3(.36,.31,.21),clamp(a.w*42.,0.,.6));
  vec3 wc=mix(c*vec3(.62,.86,.84),deep,1.-exp(-hw*3.6));
  float sl=(rip-.5)*smoothstep(.05,.9,sp);
  wc=mix(wc,mix(vec3(.10,.36,.42),vec3(.04,.17,.27),smoothstep(.2,3.,hw)),sea*.85); wc+=sea*.035*(ns(w*vec2(.5,1.1)+vec2(T*.12,-T*.3))-.5);
  wc=mix(wc,vec3(.80,.88,.88),sea*smoothstep(.30,.0,abs(hw-.12-.07*sin(T*.7+w.x*.09)))*.35);
  wc+=vec3(.55,.66,.66)*max(0.,sl)*.55; wc-=max(0.,-sl)*.09;
  float foam=smoothstep(1.35,2.5,sp)*smoothstep(.50,.72,rip); wc=mix(wc,vec3(.88,.93,.92),foam*.65);
  c=mix(c,wc,wet);
  // reeds stand in the shallows
  float rd=b.z; if(rd>.03){ float bl=ns(vec2(w.x*7.+sin(w.y*2.+T*.8)*.25,w.y*2.2)); float m=smoothstep(.75-.55*rd,.95-.45*rd,bl+.25*(fb(w*1.4+31.)-.5));
    c=mix(c,mix(vec3(.30,.38,.15),vec3(.66,.62,.32),ns(w*5.+8.))*lit,m*.9); }
  // trees, with shadows on whatever lies beside them
  if(crown(w+vec2(-.68,-.73)*cs*.22,1.).x>0.) c*=.62;
  vec4 cr=crown(w,1.); if(cr.x>0.){ vec3 tn=normalize(vec3(cr.yz*.9+(vec2(ns(w*4.),ns(w*4.+40.))-.5)*.9,.75));
    vec3 tc=mix(vec3(.10,.23,.10),vec3(.27,.38,.17),cr.w); float leafy=step(.38,cr.w);
    tc=mix(tc,mix(vec3(.62,.27,.08),vec3(.74,.56,.14),fract(cr.w*7.)),leafy*Se.z*.9); tc=mix(tc,vec3(.36,.31,.26),leafy*Se.w*.85); tc=mix(tc,tc*vec3(1.1,1.3,1.),leafy*Se.x*.5);
    tc=mix(tc,vec3(.88,.91,.95),max(Sn.y*.65,sn*.7)*smoothstep(.35,.7,fb(w*2.+5.))); c=tc*(.35+1.05*max(0.,dot(tn,L)))*(.75+.5*fb(w*3.+60.)); }
  // rocks
  for(int k=0;k<24;k++){ if(k>=nR) break; vec4 q=R[k]; float up=held[k];
    vec2 d=w-q.xy; float an=atan(d.y,d.x);
    float rr=q.z*(1.+.10*sin(an*3.+q.w*40.)+.06*sin(an*5.+q.w*90.))*(1.+.12*up);
    vec2 sd=d-vec2(.35,.4)*q.z*(.5+1.4*up); c*=1.-.45*(1.-smoothstep(rr*.75,rr*1.15,length(sd)));
    float l=length(d)/rr; if(l<1.){
      vec2 fd=d/rr; float fac=ns(d*1.1/q.z*2.5+q.w*50.);
      vec3 rn=normalize(vec3(fd*.95+(fac-.5)*.7,sqrt(max(.05,1.-l*l))));
      vec3 rc=mix(vec3(.42,.42,.43),vec3(.60,.58,.54),fb(d*1.4+q.w*30.));
      rc=mix(rc,vec3(.36,.42,.27),smoothstep(.55,.75,fb(d*.8+q.w*70.))*.55);
      rc*=.35+.95*max(0.,dot(rn,L)); c=mix(c,rc,smoothstep(1.,.93,l)); } }
  // storm over the mountains
  if(rain>.01&&hasW>.5){ float cl=fb(w*.018+vec2(T*.02,0.))+.35*fb(w*.06-vec2(T*.03,0.)); float k=rain*smoothstep(-190.,-270.,w.y+oy)*smoothstep(.45,.85,cl);
    c=mix(c,mix(vec3(.30,.33,.37),vec3(.62,.65,.68),smoothstep(.6,1.1,cl)),k*.82); }
  if(hasW>.5){ vec2 q=abs(w-G*.5)-G*.5; float d=abs(max(q.x,q.y)); c=mix(c,vec3(1.,.97,.86),.2*(1.-far)*(1.-smoothstep(1./scale,2.4/scale,d))); }
  if(brush.z>0.){ float d=abs(length(w-brush.xy)-brush.z); c=mix(c,vec3(1.),.6*(1.-smoothstep(0.,1.6/scale*brush.w,d))); }
  vec2 m=min(w,G-w); if(hasW<.5) c*=.75+.25*smoothstep(0.,6.,min(m.x,m.y));
  o=vec4(c,1.);
}`;
const PV = `#version 300 es
in vec3 p; uniform vec2 view,cam; uniform float scale; out float al;
void main(){ vec2 q=(p.xy-cam)*scale*2./view; gl_Position=vec4(q.x,-q.y,0.,1.); al=p.z; }`;
const PF = `#version 300 es
precision mediump float; in float al; out vec4 o; void main(){ o=vec4(vec3(.93,.98,.96)*al,al); }`;

export class Renderer {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('This needs WebGL 2, which this browser does not offer.');
    this.canvas = canvas;
    const prog = (v, f) => {
      const P = gl.createProgram();
      for (const [t, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
        const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(P, s);
      }
      gl.bindAttribLocation(P, 0, 'p'); gl.linkProgram(P);
      if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(P));
      const U = {}; const n = gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(P, i).name; U[nm.replace('[0]', '')] = gl.getUniformLocation(P, nm); }
      return { P, U };
    };
    this.land = prog(VS, FS); this.part = prog(PV, PF);
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.lines = gl.createBuffer(); gl.enableVertexAttribArray(0);
    this.tex = [0, 1, 2].map(() => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      return t;
    });
    this.R = new Float32Array(96); this.held = new Float32Array(24);
  }
  // Upload the wider world only when it changes.
  world(w) {
    const { gl } = this; gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.tex[2]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, GW, GH, 0, gl.RGBA, gl.FLOAT, w.tex); w.dirty = false;
  }
  // f: {z,h,veg,mud,u,v} arrays, W, H, slope
  draw(f, cam, t, rocks, brush, seg, segN) {
    const { gl } = this, { W, H } = f, N = W * H;
    if (!this.a || this.a.length !== N * 4) { this.a = new Float32Array(N * 4); this.b = new Float32Array(N * 4); }
    const { a, b } = this;
    for (let i = 0, k = 0; i < N; i++, k += 4) {
      a[k] = f.z[i] - 5 - (H - (i / W | 0)) * f.slope; a[k + 1] = f.h[i]; a[k + 2] = f.veg[i]; a[k + 3] = f.mud[i];
      b[k] = f.u[i]; b[k + 1] = f.v[i]; b[k + 2] = f.reed[i]; b[k + 3] = f.tree[i];
    }
    for (const [n, d] of [[0, a], [1, b]]) {
      gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, this.tex[n]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.FLOAT, d);
    }
    const cw = this.canvas.width, ch = this.canvas.height;
    gl.viewport(0, 0, cw, ch); gl.disable(gl.BLEND);
    const { P, U } = this.land; gl.useProgram(P);
    gl.uniform1i(U.A, 0); gl.uniform1i(U.B, 1); gl.uniform2f(U.G, W, H); gl.uniform2f(U.view, cw, ch);
    gl.uniform2f(U.cam, cam.x, cam.y); gl.uniform1f(U.scale, cam.s); gl.uniform1f(U.T, t % 1000);
    gl.uniform1f(U.cs, f.crown); const k = f.sky;
    gl.uniform1i(U.C, 2); gl.uniform1f(U.hasW, f.world ? 1 : 0); gl.uniform4f(U.WR, X0, Y0 - f.oy, GW * CELL, GH * CELL); gl.uniform1f(U.oy, f.oy); gl.uniform1f(U.Md, f.murk);
    gl.uniform3f(U.Qs, f.q[0], f.q[1], f.q[2]); gl.uniform1f(U.rain, f.rain);
    gl.uniform4f(U.Se, k.grow > 1 ? Math.max(0, 1 - k.dry * 2) : 0, k.dry, k.autumn, k.winter);
    gl.uniform2f(U.Sn, 24 - 21 * k.snow, 0.62 * k.winter * Math.min(1, k.snow * 1.6));
    const n = Math.min(24, rocks.length);
    for (let k = 0; k < n; k++) { const q = rocks[k]; this.R.set([q.x, q.y, q.r, q.seed], k * 4); this.held[k] = q.lift || 0; }
    gl.uniform4fv(U.R, this.R); gl.uniform1fv(U.held, this.held); gl.uniform1i(U.nR, n);
    gl.uniform4f(U.brush, brush ? brush.x : 0, brush ? brush.y : 0, brush ? brush.r : 0, 2);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (segN) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const q = this.part; gl.useProgram(q.P); gl.uniform2f(q.U.view, cw, ch); gl.uniform2f(q.U.cam, cam.x, cam.y); gl.uniform1f(q.U.scale, cam.s);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lines); gl.bufferData(gl.ARRAY_BUFFER, seg.subarray(0, segN * 3), gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.LINES, 0, segN);
    }
  }
}
