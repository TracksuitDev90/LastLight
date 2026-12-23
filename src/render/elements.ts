/**
 * The stuff elementals are made of, once it leaves their bodies: flames, droplets, mist, sparks, ribbons of wind, prints in the
 * ground, things that grow. Each kind lives in one pool and draws in one call, so eight friends cost the same as one.
 */
import * as THREE from 'three';
import { U, paint } from './paint';
import { Builder } from './geo';
import { floorAt } from '../sim/terrain';
import { clamp, hex, TAU } from '../core/math';

type C3 = [number, number, number];
const quad = (y0 = -1) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, y0, 0, 1, y0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const R = Math.random;

/* ---------- sheets: living shapes that always face you ---------- */
/** What a sheet draws. Everything has a hard painted edge one pixel wide. */
export const SK = { flame: 0, drop: 1, mist: 2, haze: 3, arc: 4, fly: 5, wisp: 6, leaf: 7, crest: 8, smoke: 9, rays: 10, blade: 11, vine: 12 } as const;
export interface Sheet { k: number; x: number; y: number; z: number; w: number; h: number; c: C3; c2?: C3; a?: number; rot?: number; seed?: number; p?: number; lean?: number; near?: number }
interface Lasting extends Sheet { t: number; life: number; vx: number; vy: number; vz: number; grow: number }

export class Sheets {
  mesh: THREE.Mesh; private n = 0; private A: THREE.InstancedBufferAttribute[]; private geo = quad(0); private last: Lasting[] = [];
  constructor(public max = 420) {
    this.A = [0, 1, 2, 3, 4].map((i) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute('i' + i, a); return a; });
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U },
      // i0 position+width, i1 height,rotation,kind,seed, i2 colour+alpha, i3 second colour+param, i4 lean, towards-camera offset
      vertexShader: /* glsl */ `attribute vec4 i0,i1,i2,i3,i4; varying vec2 q; varying vec4 c,d; varying float k,s; varying vec2 sz;
        void main(){ k=floor(i1.z+.5); s=i1.w; c=i2; d=i3; q=vec2(position.x,position.y); sz=vec2(i0.w,i1.x); vec2 p; bool up=k<.5||k==3.||k==4.||k==8.||k==9.||k==11.||k==12.;
          if(up) p=vec2(position.x*i0.w, position.y*i1.x); else { q.y=position.y*2.-1.; p=vec2(position.x*i0.w,q.y*i1.x); }
          p.x+=i4.x*position.y*position.y; float a=i1.y; p=mat2(cos(a),sin(a),-sin(a),cos(a))*p; vec4 m=viewMatrix*vec4(i0.xyz,1.); m.xy+=p; m.z+=i4.y; gl_Position=projectionMatrix*m; }`,
      fragmentShader: /* glsl */ `uniform float uTime,uNight; uniform vec3 uSunCol,uShade; uniform sampler2D uTex; varying vec2 q; varying vec4 c,d; varying float k,s; varying vec2 sz;
        float cut(float t,float v){ float w=max(fwidth(v)*.75,.002); return smoothstep(t-w,t+w,v); }
        float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        // Smooth noise: flames and mist want round tongues and curls, not bristles.
        float vn(vec2 p){ vec2 i=floor(p), f=p-i; f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+1.),f.x),f.y); }
        void main(){ vec3 col=c.rgb; float a=0., add=0.; vec3 lit=mix(uShade*1.1+.1,uSunCol,.78);
          if(k<.5){ // flame: three hard tongues of colour, licking upwards
            float y=q.y, t=uTime*1.05+s*17., asp=clamp(sz.y/max(sz.x,.01)*.5,.6,2.4); float n1=vn(vec2(q.x*1.1+s*9.,y*1.5*asp-t*1.9)), n2=vn(vec2(q.x*2.3-s*5.,y*2.6*asp-t*3.3));
            float x=q.x+(n1-.5)*1.05*y+sin(t*2.6+y*3.6+s*9.)*.12*y; float body=.86*pow(max(0.,1.-y),.80)*sqrt(smoothstep(-.03,.24,y));
            float f=body-abs(x)-(n2-.32)*.78*smoothstep(.12,.75,y)+.02;
            float o=cut(.0,f), m=cut(.15+.05*y,f), i=cut(.32+.10*y,f), w=cut(.56+.12*y,f); if(o<.01) discard;
            col=mix(d.rgb*.70,d.rgb,cut(.055,f)); col=mix(col,mix(d.rgb,c.rgb,.62),m); col=mix(col,c.rgb,i); col=mix(col,vec3(1.,.985,.86),w*d.a); a=o*c.a*(.92+.08*m); add=.06; }
          else if(k<1.5){ // a bead of water: dark rim, bright window, a crescent of light at the bottom
            float r=length(q); a=1.-cut(.93,r); if(a<.01) discard; float n=texture2D(uTex,q*.12+s+uTime*.1).g; vec2 u=q+(n-.5)*.18; r=length(u);
            col=mix(c.rgb,d.rgb,cut(.62,r)); col=mix(col,mix(c.rgb,vec3(1.),.65),cut(.30,dot(u,vec2(.35,-.8)))*(1.-cut(.78,r))); col*=mix(lit,vec3(1.),.5); float hi=1.-cut(.24,length((q-vec2(-.34,.40))*vec2(1.,1.35))); hi=max(hi,1.-cut(.10,length(q-vec2(-.08,.60)))); col=mix(col,vec3(1.),hi); a*=c.a*mix(.80,1.,max(hi,cut(.62,r))); }
          else if(k<2.5){ // mist: soft inside, curled hard edge
            float n=vn(q*vec2(2.3,1.9)+vec2(s*50.+uTime*.28,s*30.)), n2=vn(q*5.+vec2(-uTime*.35,s*20.)); float r=length(q*vec2(1.,1.15)); float f=1.-r+(n-.5)*.95+(n2-.5)*.30; float o=cut(.30,f), in1=cut(.62,f); if(o<.01) discard; col=mix(d.rgb,c.rgb,in1); a=o*c.a*(.72+.28*in1); }
          else if(k<3.5){ // heat: thin rising wobble lines
            float x=q.x*3.+sin(q.y*9.-uTime*4.+s*7.)*.28*(.4+q.y); float l=abs(fract(x)-.5); float id=floor(x)+s*7.; float h=fract(sin(id*41.3)*913.1), t=fract(uTime*(.55+.3*h)+h*5.); float seg=smoothstep(t-.32,t-.10,q.y)*(1.-smoothstep(t-.02,t+.02,q.y)); a=(1.-cut(.17,l))*seg*(1.-abs(q.x))*(1.-q.y)*c.a; if(a<.01) discard; add=.5; }
          else if(k<4.5){ // static: a jagged thread that redraws itself many times a second
            float T=floor(uTime*17.+s*31.); float y=q.y*7., i=floor(y), f=fract(y); float h0=fract(sin((i+T*13.1)*127.1)*43758.5)-.5, h1=fract(sin((i+1.+T*13.1)*127.1)*43758.5)-.5; h0*=step(.5,i); h1*=step(i,5.5); float x=q.x-mix(h0,h1,f)*1.1; float w=fwidth(x); float on=step(.35,fract(sin(T*7.7+s)*991.)); float core=1.-smoothstep(w*.9,w*2.0,abs(x)*1.1), glow=pow(max(0.,1.-abs(x)*2.4),3.)*.42; a=max(core,glow)*on*c.a; if(a<.01) discard; col=mix(c.rgb,vec3(1.),core); add=.75; }
          else if(k<5.5){ // butterfly: q.x mirrored, wings beat by squashing
            float beat=.32+.68*abs(sin(uTime*(9.+s*3.)+s*20.)); vec2 u=vec2(abs(q.x)/beat,q.y); float up1=length((u-vec2(.48,.32))*vec2(1.05,1.35)), lo=length((u-vec2(.36,-.38))*vec2(1.35,1.4)); float w=max(1.-cut(.50,up1),1.-cut(.42,lo)); float body=(1.-cut(.09,abs(q.x)))*(1.-cut(.55,abs(q.y))); a=max(w,body); if(a<.01) discard; col=mix(c.rgb,d.rgb,max(cut(.36,min(up1,lo+.06)),0.)); col=mix(col,vec3(1.),(1.-cut(.10,length(u-vec2(.55,.42))))*.9); col=mix(col,vec3(.16,.10,.24),body); col*=mix(lit,vec3(1.05),uNight*.6); a*=c.a; }
          else if(k<6.5){ // ghost light
            float r=length(q); float core=1.-cut(.26,r); a=max(core,pow(max(0.,1.-r),2.6)*.75)*c.a; if(a<.01) discard; col=mix(c.rgb,vec3(1.),core); add=.85; }
          else if(k<7.5){ // leaf
            float w=.42*(1.-q.x*q.x); float o=1.-cut(w,abs(q.y)); if(o<.01) discard; col=mix(c.rgb,c.rgb*.74,cut(0.,-q.y)); col=mix(col,d.rgb,(1.-cut(.05,abs(q.y)))*.7); col*=lit; a=o*c.a; }
          else if(k<8.5){ // the crest of a little wave
            vec4 n=texture2D(uTex,vec2(q.x*.3+s+uTime*.22,q.y*.2-uTime*.3)); float top=(1.-q.x*q.x)*(.70+.30*sin(q.x*6.+uTime*6.+s*9.))+(n.r-.5)*.25; float f=top-q.y; float o=cut(.0,f); if(o<.01) discard; col=mix(d.rgb,c.rgb,cut(.38,f+(n.g-.5)*.3)); col=mix(vec3(1.),col,cut(.13+.1*n.b,f)); col*=lit; a=o*c.a; }
          else if(k<9.5){ // smoke that curls instead of blurring
            float t=uTime*.5+s*11.; float n=vn(vec2(q.x*1.8+s*9.,q.y*3.2-t*2.6)), n2=vn(vec2(q.x*3.5,q.y*5.-t*3.4+s*7.)); float x=q.x+sin(q.y*5.-t*3.)*.24*q.y; float f=(.16+.50*q.y)-abs(x)+(n-.5)*.7*(.25+q.y); f-=smoothstep(.45,1.,q.y+(n2-.5)*.6)*.8; float o=cut(.10,f); if(o<.01) discard; col=mix(d.rgb,c.rgb,cut(.26,f)); col*=lit; a=o*c.a*(1.-q.y*.35); }
          else if(k<10.5){ // short rays, for something waking up
            float r=length(q), an=atan(q.y,q.x); float sp=abs(sin(an*4.+uTime*.7+s*5.)); a=cut(.86-.3*r,sp)*(1.-cut(.92,r))*cut(.45,r)*c.a; if(a<.01) discard; add=.6; }
          else if(k>11.5){ // a shoot, curling up out of the ground with leaves on it
            float y=q.y, b=sin(y*4.2+s*21.)*.42*y+(s-.5)*.5*y; float x=q.x-b; float f=(.15*(1.-y)+.025)-abs(x); float o=cut(.0,f)*(1.-cut(.985,y)); col=mix(d.rgb*.62,d.rgb,cut(.045,f)); for(int i=0;i<4;i++){ float ly=.26+.2*float(i), sd=mod(float(i),2.)*2.-1., bx=sin(ly*4.2+s*21.)*.42*ly+(s-.5)*.5*ly; vec2 u=vec2((q.x-bx)*sd,(y-ly)*sz.y/max(sz.x,.01)); u=mat2(.88,-.47,.47,.88)*u; float L=.52-.07*float(i); float t=clamp(u.x/L,0.,1.); float lf=.30*sqrt(t)*(1.-t)*1.5-abs(u.y); if(u.x>0.&&u.x<L&&lf>0.){ o=1.; col=mix(c.rgb*.78,c.rgb,step(0.,u.y)); col=mix(col,vec3(1.,1.,.8),(1.-cut(.02,abs(u.y)))*.5); } } if(o<.01) discard; col*=lit; a=o*c.a; }
          else { // one blade of air: a crescent
            float r=length(q-vec2(0.,-.55)), i=length(q-vec2(0.,-.78)); a=(1.-cut(1.15,r))*cut(1.10,i)*cut(.35,q.y+.35); if(a<.01) discard; col=mix(c.rgb,vec3(1.),cut(1.05,r)); a*=c.a; add=.2; }
          gl_FragColor=vec4(col*a,a*(1.-add)); }`,
    });
    this.mesh = new THREE.Mesh(this.geo, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 14;
  }
  begin() { this.n = 0; }
  add(s: Sheet) {
    if (this.n >= this.max || (s.a ?? 1) < 0.01) return; const i = this.n++ * 4, [a, b, c, d, e] = this.A.map((q) => q.array as Float32Array), c2 = s.c2 ?? s.c;
    a[i] = s.x; a[i + 1] = s.y; a[i + 2] = s.z; a[i + 3] = s.w; b[i] = s.h; b[i + 1] = s.rot ?? 0; b[i + 2] = s.k; b[i + 3] = s.seed ?? 0; c[i] = s.c[0]; c[i + 1] = s.c[1]; c[i + 2] = s.c[2]; c[i + 3] = s.a ?? 1; d[i] = c2[0]; d[i + 1] = c2[1]; d[i + 2] = c2[2]; d[i + 3] = s.p ?? 1; e[i] = s.lean ?? 0; e[i + 1] = s.near ?? 0;
  }
  /** Leaves a sheet behind that lives by itself for a moment. */
  drop(s: Sheet & { life: number; vx?: number; vy?: number; vz?: number; grow?: number }) { if (this.last.length > 140) this.last.shift(); this.last.push({ vx: 0, vy: 0, vz: 0, grow: 0, ...s, t: 0 }); }
  end(dt: number) {
    for (let i = this.last.length - 1; i >= 0; i--) { const s = this.last[i]; s.t += dt; if (s.t >= s.life) { this.last.splice(i, 1); continue; } s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; const k = s.t / s.life, g = 1 + s.grow * k, f = Math.min(1, s.t * 9) * Math.min(1, (1 - k) * 2.2); this.add(s.k === SK.flame || s.k === SK.vine ? { ...s, w: s.w * g * (0.5 + 0.5 * f), h: s.h * g * f } : { ...s, w: s.w * g, h: s.h * g, a: (s.a ?? 1) * f }); }
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const a of this.A) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
  }
}

/* ---------- ribbons: strokes that remember where they have been ---------- */
const SEG = 22, RIB = 30;
interface Rib { id: number; pts: number[]; w: number; c: C3; a: number; seen: number; n: number }
export class Ribbons {
  mesh: THREE.Mesh; private list = new Map<string, Rib>(); private pos = new Float32Array(RIB * SEG * 2 * 3); private col = new Float32Array(RIB * SEG * 2 * 4); private e = new Float32Array(RIB * SEG * 2 * 2); private geo = new THREE.BufferGeometry(); private slots: boolean[] = Array(RIB).fill(false); right = new THREE.Vector3(1, 0, 0); up = new THREE.Vector3(0, 1, 0);
  constructor() {
    const idx: number[] = []; for (let r = 0; r < RIB; r++) for (let i = 0; i < SEG; i++) { const o = (r * SEG + i) * 2; this.e.set([-1, i / (SEG - 1), 1, i / (SEG - 1)], o * 2); if (i < SEG - 1) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute('col', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage)); this.geo.setAttribute('uv', new THREE.BufferAttribute(this.e, 2)); this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U }, vertexShader: 'attribute vec4 col; varying vec4 c; varying vec2 q; void main(){ c=col; q=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: `varying vec4 c; varying vec2 q; void main(){ float x=abs(q.x), w=fwidth(x); float o=1.-smoothstep(1.-w*1.5,1.,x), i=1.-smoothstep(.36-w,.36+w,x); float a=c.a*o*mix(.80,1.,i); if(a<.01) discard; gl_FragColor=vec4(mix(c.rgb,vec3(1.),i*.85),a); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 13;
  }
  private frame = 0;
  /** Move the head of a named ribbon. It fades and frees itself once you stop. */
  pull(key: string, x: number, y: number, z: number, w: number, c: C3, a = 1) {
    let r = this.list.get(key); if (!r) { const id = this.slots.indexOf(false); if (id < 0) return; this.slots[id] = true; r = { id, pts: [], w, c, a: 0, seen: 0, n: 0 }; for (let i = 0; i < SEG; i++) r.pts.push(x, y, z); this.list.set(key, r); }
    r.seen = this.frame; r.w = w; r.c = c; r.a += (a - r.a) * 0.18; const p = r.pts, d = Math.hypot(x - p[3], y - p[4], z - p[5]); if (d > 6) { for (let i = 0; i < SEG; i++) { p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z; } return; } p[0] = x; p[1] = y; p[2] = z;
    if (d > 0.13 || ++r.n > 3) { r.n = 0; p.copyWithin(3, 0, (SEG - 1) * 3); }
  }
  update() {
    const f = this.frame++; for (const [k, r] of this.list) if (r.seen < f) { r.a *= 0.86; for (let i = SEG - 1; i > 0; i--) for (let q = 0; q < 3; q++) r.pts[i * 3 + q] += (r.pts[(i - 1) * 3 + q] - r.pts[i * 3 + q]) * 0.2; if (r.a < 0.02) { this.slots[r.id] = false; this.list.delete(k); this.col.fill(0, r.id * SEG * 8, (r.id + 1) * SEG * 8); } }
    this.mesh.visible = this.list.size > 0; if (!this.list.size) return; const X = this.right, Y = this.up;
    for (const r of this.list.values()) { const p = r.pts; for (let i = 0; i < SEG; i++) { const j = Math.min(SEG - 1, i + 1), h = Math.max(0, i - 1), dx = p[h * 3] - p[j * 3], dy = p[h * 3 + 1] - p[j * 3 + 1], dz = p[h * 3 + 2] - p[j * 3 + 2]; const sx = dx * X.x + dy * X.y + dz * X.z, sy = dx * Y.x + dy * Y.y + dz * Y.z, l = Math.hypot(sx, sy) || 1, nx = -sy / l, ny = sx / l, t = i / (SEG - 1), w = r.w * Math.min(1, t * 7 + 0.25) * (1 - t) ** 0.8; for (let q = 0; q < 2; q++) { const o = (r.id * SEG + i) * 2 + q, s = q ? w : -w; this.pos[o * 3] = p[i * 3] + (X.x * nx + Y.x * ny) * s; this.pos[o * 3 + 1] = p[i * 3 + 1] + (X.y * nx + Y.y * ny) * s; this.pos[o * 3 + 2] = p[i * 3 + 2] + (X.z * nx + Y.z * ny) * s; this.col[o * 4] = r.c[0]; this.col[o * 4 + 1] = r.c[1]; this.col[o * 4 + 2] = r.c[2]; this.col[o * 4 + 3] = r.a * (1 - t * 0.75); } } }
    this.geo.getAttribute('position').needsUpdate = true; this.geo.getAttribute('col').needsUpdate = true;
  }
}

/* ---------- marks: what the ground remembers ---------- */
export const MK = { ember: 0, wet: 1, crack: 2, molten: 3, swirl: 4, bloom: 5, chill: 6, scorch: 7, glow: 8, dug: 9 } as const;
export class Marks {
  mesh: THREE.Mesh; private A: THREE.InstancedBufferAttribute[]; private at = 0; private geo = quad(); time = 0; private lo = 1e9; private hi = -1; private high = 0;
  constructor(public max = 420) {
    this.A = [0, 1, 2].map((i) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4).fill(i === 2 ? -1 : 0), 4); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute('i' + i, a); return a; }); this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, uNow: { value: 0 } },
      // i0 position+size, i1 slope x, slope z, turn, kind, i2 born, life, seed, strength
      vertexShader: `attribute vec4 i0,i1,i2; uniform float uNow; varying vec2 q; varying float k,s,t,e; varying vec3 P; void main(){ q=position.xy; k=floor(i1.w+.5); s=i2.z; t=(uNow-i2.x)/max(i2.y,.01); e=i2.w; float a=i1.z; vec2 r=mat2(cos(a),-sin(a),sin(a),cos(a))*q*i0.w; vec3 w=i0.xyz+vec3(r.x,r.x*i1.x+r.y*i1.y+.045,r.y); P=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); if(t<0.||t>1.||i2.x<0.) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: /* glsl */ `uniform float uTime,uNight; uniform vec3 uSunCol,uSun,uShade; uniform sampler2D uTex; varying vec2 q; varying float k,s,t,e; varying vec3 P;
        float cut(float a,float v){ float w=max(fwidth(v)*.75,.002); return smoothstep(a-w,a+w,v); }
        // A soft paw: one pad, three toes, pointing up the quad.
        float paw(vec2 p){ float f=.44-length((p-vec2(0.,-.18))*vec2(1.,1.12)); f=max(f,.19-length(p-vec2(0.,.52))); f=max(f,.17-length(p-vec2(.38,.38))); return max(f,.17-length(p+vec2(.38,-.38))); }
        void main(){ vec4 n=texture2D(uTex,P.xz*.42+s), n2=texture2D(uTex,P.xz*1.1+s*2.); float r=length(q), f, a=0., add=0.; vec3 c=vec3(0.), lit=mix(uShade,uSunCol,.8); float out1=1.-smoothstep(.72,1.,t);
          if(k<.5){ f=paw(q)+(n2.r-.5)*.10; float o=cut(0.,f); float heat=1.-t*1.25+(n2.g-.5)*.7+f*.8; c=mix(vec3(.20,.10,.18),vec3(.88,.22,.12),cut(.18,heat)); c=mix(c,vec3(1.,.55,.16),cut(.46,heat)); c=mix(c,vec3(1.,.90,.50),cut(.80,heat)); a=o*out1*mix(.62,1.,cut(.18,heat)); add=.25*cut(.46,heat); }
          else if(k<1.5){ f=1.-r+(n.r-.5)*.75-t*.75; float o=cut(.28,f); c=vec3(.10,.24,.34)*lit; float gl=cut(.66,n2.g+.12*sin(uTime*1.7+s*30.)); a=o*.40; float rim=o*(1.-cut(.37,f)); c=mix(c,vec3(.72,.94,1.),max(rim*.45,gl*.75)); a=max(a*(1.+rim*.5),gl*o*.8)*(1.-t*.3); }
          else if(k<2.5){ float an=atan(q.y,q.x); float id=floor((an/6.283+.5)*7.+s*3.); float ed=abs(fract((an/6.283+.5)*7.+s*3.+(n.r-.5)*1.3)-.5); f=1.-r-(n.r-.5)*.4; float cr=(1.-cut(.030+.05*(1.-r),(.5-ed)*r))*cut(.10,f)*cut(.12,r); float dent=cut(.62,f); float lip=(1.-cut(.10,abs(f-.60)))*cut(0.,dot(q,vec2(-.6,-.7))); c=mix(vec3(.20,.13,.26),vec3(.74,.70,.80)*lit,lip); a=max(cr*.75,max(dent*.30,lip*.5))*out1*smoothstep(0.,.02,t); id*=1.; }
          else if(k<3.5){ f=.80-r+(n.r-.5)*.62; float o=cut(0.,f); float cool=t*1.45-.12+(n2.r-.5)*.55-f*.35; float cell=abs(n2.g-.5)*2.; c=mix(vec3(1.,.93,.55),vec3(1.,.55,.14),cut(.10,cool)); c=mix(c,vec3(.86,.18,.12),cut(.34,cool)); c=mix(c,vec3(.17,.09,.19)*mix(1.,1.5,n.g),cut(.52,cool)); c=mix(c,vec3(1.,.42,.12),(1.-cut(.10,cell))*(1.-cut(.80,cool))*cut(.52,cool)); a=o*out1; add=.15*(1.-cut(.34,cool)); }
          else if(k<4.5){ float an=atan(q.y,q.x); float sp=sin(an*3.+r*8.-t*14.+s*6.); float l=cut(.72,sp)*cut(.22,r)*(1.-cut(.95-.2*n.r,r)); a=l*(1.-t)*.55; c=vec3(.95,.98,1.); add=.4; }
          else if(k<5.5){ f=1.-r+(n.r-.5)*.8; float g=min(1.,t*7.)*out1; float o=cut(1.05-.75*g,f); float tw=cut(.70,n2.g); c=mix(vec3(.34,.72,.24),vec3(.84,.97,.42),tw)*lit; a=o*(.34+.45*tw)*g; }
          else if(k<6.5){ f=1.-r+(n.r-.5)*.7; float o=cut(.35,f); float dots=cut(.735,n2.b); c=mix(vec3(.72,.94,.90),vec3(1.),dots); a=max(o*.20,dots*o*.85)*(1.-t)*smoothstep(0.,.08,t); add=.3; }
          else if(k<7.5){ // the fern-shaped burn a spark leaves
            float an=atan(q.y,q.x)+(n.r-.5)*1.6*r+s*6.; float sec=6.283/5.; float w=abs(mod(an,sec)-sec*.5)*r; float br=abs(mod(r*7.+sign(mod(an,sec)-sec*.5)*w*9.,1.)-.5)*.13; float l=min(w,max(br,w*.35-.02)); f=(1.-cut(.028,l))*(1.-cut(.92-.4*n2.r,r)); float hot=1.-t*3.; c=mix(vec3(.17,.12,.30),mix(vec3(.62,.52,1.),vec3(1.,.97,.66),cut(.4,hot)),cut(0.,hot)); a=f*out1*.9; add=.5*cut(0.,hot); }
          else if(k<8.5){ float an=atan(q.y,q.x); f=pow(max(0.,1.-r),1.6); float ring=(1.-cut(.02,abs(r-.86+.02*sin(an*9.+uTime*2.))))*.5; c=mix(vec3(1.,.55,.20),vec3(1.,.86,.45),f); a=(f*.55+ring)*e*min(1.,t*8.)*out1*(.55+.45*uNight); add=.75; }
          else { f=.82-r+(n.r-.5)*.5; float o=cut(0.,f); float clod=n2.r; c=mix(vec3(.38,.22,.28),vec3(.64,.44,.40),cut(.5,clod))*lit; float lip=cut(0.,.16-f); c=mix(c,vec3(.80,.60,.50)*lit,lip*cut(.0,q.y*-.5+q.x*-.5)); a=o*out1*.95; }
          a*=min(1.,e); if(a<.012) discard; gl_FragColor=vec4(c*a,a*(1.-add)); }`,
    })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }
  add(k: number, x: number, z: number, size: number, life: number, o: { turn?: number; a?: number; y?: number } = {}) {
    const i = this.at, h = floorAt(x, z), d = 0.35, sx = (floorAt(x + d, z) - floorAt(x - d, z)) / (2 * d), sz = (floorAt(x, z + d) - floorAt(x, z - d)) / (2 * d); if (Math.abs(sx) + Math.abs(sz) > 1.4) return; this.at = (this.at + 1) % this.max; this.high = Math.max(this.high, i + 1);
    this.A[0].setXYZW(i, x, o.y ?? h, z, size); this.A[1].setXYZW(i, sx, sz, o.turn ?? R() * TAU, k); this.A[2].setXYZW(i, this.time + 1, life, R(), o.a ?? 1); this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i);
  }
  update(dt: number) { this.time += dt; (this.mesh.material as THREE.ShaderMaterial).uniforms.uNow.value = this.time + 1; this.geo.instanceCount = this.high; this.mesh.visible = this.high > 0; if (this.hi >= this.lo) { for (const a of this.A) { a.clearUpdateRanges(); a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4); a.needsUpdate = true; } this.lo = 1e9; this.hi = -1; } }
}

/* ---------- solid little things: stones that float, plants that spring up ---------- */
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S3 = new THREE.Vector3();
class Solid {
  mesh: THREE.InstancedMesh; private tint: THREE.InstancedBufferAttribute; n = 0;
  constructor(geo: THREE.BufferGeometry, public max: number, sway: boolean, shadow = true) { this.tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.tint.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iTint', this.tint); this.mesh = new THREE.InstancedMesh(geo, paint({ double: true, inst: true, sway, plain: sway }), max); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = true; }
  begin() { this.n = 0; }
  add(x: number, y: number, z: number, s: number, sy: number, rx: number, ry: number, rz: number, c: C3 | null) { if (this.n >= this.max) return; E.set(rx, ry, rz); M4.compose(V.set(x, y, z), Q.setFromEuler(E), S3.set(s, sy, s)); M4.toArray(this.mesh.instanceMatrix.array as Float32Array, this.n * 16); const T = this.tint.array as Float32Array, o = this.n * 4; T[o] = c?.[0] ?? 1; T[o + 1] = c?.[1] ?? 1; T[o + 2] = c?.[2] ?? 1; T[o + 3] = c ? 1 : 0; this.n++; }
  end() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, this.n * 16); this.mesh.instanceMatrix.needsUpdate = true; this.tint.clearUpdateRanges(); this.tint.addUpdateRange(0, this.n * 4); this.tint.needsUpdate = true; }
}
const daisy = () => { const b = new Builder(5); b.tube([[0, 0, 0], [0.02, 0.2, 0.01], [0, 0.36, 0]], [0.022, 0.016], '#5aa845', { sides: 5 }); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.sweep({ spine: [[Math.cos(a) * 0.03, 0.36, Math.sin(a) * 0.03], [Math.cos(a) * 0.13, 0.41, Math.sin(a) * 0.13], [Math.cos(a) * 0.2, 0.38, Math.sin(a) * 0.2]], width: (t) => 0.068 * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.7)), thick: () => 0.012, color: (t) => [1 - t * 0.02, 1 - t * 0.06, 1], steps: 4 }); } b.blob([0, 0.385, 0], [0.055, 0.035, 0.055], '#ffc832', { detail: 1, glow: 0.2 }); for (const s of [1, -1]) b.sweep({ spine: [[0, 0.05, 0], [0.09 * s, 0.13, 0.03], [0.17 * s, 0.12, 0.05]], width: (t) => 0.045 * (1 - t), thick: () => 0.01, color: () => hex('#7cc948') as C3, steps: 4 }); return b.build(); };
const bell = () => { const b = new Builder(6); b.tube([[0, 0, 0], [0.03, 0.26, 0], [0.09, 0.42, 0], [0.17, 0.42, 0]], [0.02, 0.014], '#4f9f5a', { sides: 5 }); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU, x = 0.17, c = Math.cos(a), s = Math.sin(a); b.sweep({ spine: [[x + c * 0.02, 0.42, s * 0.02], [x + c * 0.08, 0.34, s * 0.08], [x + c * 0.11, 0.24, s * 0.11]], width: (t) => 0.055 * (1 - t * 0.6), thick: () => 0.01, color: (t) => [1, 1 - t * 0.12, 1 - t * 0.04], glow: (t) => t * 0.25, steps: 4 }); } for (const s of [1, -1]) b.sweep({ spine: [[0, 0.02, 0], [0.06 * s, 0.2, 0.05], [0.13 * s, 0.28, 0.1]], width: (t) => 0.04 * (1 - t), thick: () => 0.01, color: () => hex('#69bb4c') as C3, steps: 4 }); return b.build(); };
const clover = () => { const b = new Builder(7); for (let k = 0; k < 5; k++) { const A = k * 2.4, d = k ? 0.11 : 0, X = Math.cos(A) * d, Z = Math.sin(A) * d, h = 0.12 + (k % 3) * 0.05; b.tube([[X * 0.4, 0, Z * 0.4], [X, h, Z]], [0.012, 0.01], '#4f9f4a', { sides: 4 }); for (let i = 0; i < 3; i++) { const a = A + (i / 3) * TAU; b.blob([X + Math.cos(a) * 0.045, h + 0.01, Z + Math.sin(a) * 0.045], [0.045, 0.012, 0.045], k % 2 ? '#74c74a' : '#9bdc58', { detail: 1 }); } } return b.build(); };
const shroom = () => { const b = new Builder(8); for (const [x, z, h, r] of [[0, 0, 0.2, 0.1], [0.12, 0.06, 0.12, 0.065], [-0.07, 0.1, 0.09, 0.05]] as const) { b.tube([[x, 0, z], [x * 1.05, h, z]], [0.028, 0.022], '#efe6f4', { sides: 6 }); b.push([x, h, z]); b.lathe([[r * 0.2, 0], [r * 0.95, -r * 0.12], [r, r * 0.1], [r * 0.62, r * 0.7], [0.001, r * 0.95]], '#ffffff', { sides: 10, glow: 0.4 }); b.pop(); } return b.build(); };
const stone = () => { const b = new Builder(9); b.rock([0, 0, 0], [0.5, 0.42, 0.46], '#a79fc6', { planes: 11, detail: 2, top: '#dcd8f0', topAmt: 0.55 }); return b.build(); };
const clod = () => { const b = new Builder(10); b.rock([0, 0, 0], [0.5, 0.4, 0.46], '#8f86b2', { planes: 10, detail: 2, top: '#a9dc4a', topAmt: 0.95 }); for (let i = 0; i < 5; i++) { const a = i * 1.26; b.sweep({ spine: [[Math.cos(a) * 0.12, 0.32, Math.sin(a) * 0.12], [Math.cos(a) * 0.22, 0.55, Math.sin(a) * 0.22], [Math.cos(a) * 0.34, 0.62, Math.sin(a) * 0.34]], width: (t) => 0.05 * (1 - t), thick: () => 0.01, color: () => hex('#a6dd4d') as C3, steps: 4 }); } return b.build(); };

export type SproutKind = 'daisy' | 'bell' | 'clover' | 'shroom';
interface Sprout { k: SproutKind; x: number; y: number; z: number; s: number; r: number; c: C3; t: number; life: number; delay: number; g: number; v: number }
export class Growth {
  group = new THREE.Group(); private kinds: Record<SproutKind, Solid>; stones: Solid; clods: Solid; private list: Sprout[] = [];
  constructor(public max = 170) { this.kinds = { daisy: new Solid(daisy(), 110, true), bell: new Solid(bell(), 60, true), clover: new Solid(clover(), 60, true), shroom: new Solid(shroom(), 40, false) }; this.stones = new Solid(stone(), 60, false); this.clods = new Solid(clod(), 24, false); for (const k of [...Object.values(this.kinds), this.stones, this.clods]) this.group.add(k.mesh); }
  sprout(k: SproutKind, x: number, z: number, c: C3, o: { s?: number; life?: number; delay?: number } = {}) { if (this.list.some((q) => Math.abs(q.x - x) + Math.abs(q.z - z) < 0.16)) return; if (this.list.length >= this.max) this.list.shift(); this.list.push({ k, x, y: floorAt(x, z) - 0.01, z, s: (o.s ?? 1) * (0.8 + R() * 0.45), r: R() * TAU, c, t: 0, life: (o.life ?? 11) * (0.8 + R() * 0.5), delay: o.delay ?? 0, g: 0, v: 0 }); }
  begin() { this.stones.begin(); this.clods.begin(); }
  end(dt: number) {
    for (const k of Object.values(this.kinds)) k.begin();
    for (let i = this.list.length - 1; i >= 0; i--) { const p = this.list[i]; if (p.delay > 0) { p.delay -= dt; continue; } p.t += dt; if (p.t > p.life) { this.list.splice(i, 1); continue; } const want = p.t < p.life - 1.4 ? 1 : 0; const h = Math.min(dt, 0.04); p.v += ((want - p.g) * (want ? 90 : 14) - p.v * (want ? 9 : 8)) * h; p.g = clamp(p.g + p.v * h, 0, 1.5); const w = 1 - want; this.kinds[p.k].add(p.x, p.y, p.z, p.s * (0.25 + 0.75 * Math.min(1, p.g)) * Math.min(1, p.g * 3), p.s * p.g, w * 0.5 * (1 - p.g), p.r, 0, p.c); }
    for (const k of Object.values(this.kinds)) k.end(); this.stones.end(); this.clods.end();
  }
}

/* ---------- tread: grass that parts, bends and springs back ---------- */
const TN = 96, TS = 48;
export class Tread {
  private v = new Float32Array(TN * TN * 3); private d = new Uint8Array(TN * TN * 4).fill(128); tex: THREE.DataTexture;
  constructor() { for (let i = 2; i < this.d.length; i += 4) this.d[i] = 0; this.tex = new THREE.DataTexture(this.d, TN, TN, THREE.RGBAFormat); this.tex.wrapS = this.tex.wrapT = THREE.RepeatWrapping; this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.tex.needsUpdate = true; U.uTread.value = this.tex; }
  /** Push grass outwards from a point; `swirl` turns the push sideways, `press` flattens. */
  push(x: number, z: number, r: number, k: number, swirl = 0, press = 0.6) { const c = TS / TN, n = Math.ceil(r / c); const ix = Math.floor(x / c), iz = Math.floor(z / c); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) { const px = (ix + a + 0.5) * c - x, pz = (iz + b + 0.5) * c - z, d = Math.hypot(px, pz); if (d > r) continue; const f = (1 - d / r) ** 0.7 * k, l = d || 1, o = (((((iz + b) % TN) + TN) % TN) * TN + ((((ix + a) % TN) + TN) % TN)) * 3; const wx = (px / l) * (1 - swirl) - (pz / l) * swirl, wz = (pz / l) * (1 - swirl) + (px / l) * swirl; this.v[o] += (wx * f - this.v[o]) * 0.35; this.v[o + 1] += (wz * f - this.v[o + 1]) * 0.35; this.v[o + 2] = Math.max(this.v[o + 2], press * f); } }
  update(x: number, z: number, dt: number) { U.uTreadAt.value.set(x, z, 1 / TS, TS * 0.47); const k = Math.exp(-dt * 1.5), j = Math.exp(-dt * 0.9), v = this.v, d = this.d; for (let i = 0, o = 0, p = 0; i < TN * TN; i++, o += 3, p += 4) { if (v[o + 2] < 0.004 && Math.abs(v[o]) + Math.abs(v[o + 1]) < 0.008) { if (d[p + 2] | (d[p] ^ 128) | (d[p + 1] ^ 128)) { d[p] = d[p + 1] = 128; d[p + 2] = 0; v[o] = v[o + 1] = v[o + 2] = 0; } continue; } v[o] *= k; v[o + 1] *= k; v[o + 2] *= j; d[p] = 128 + clamp(v[o], -1, 1) * 127; d[p + 1] = 128 + clamp(v[o + 1], -1, 1) * 127; d[p + 2] = clamp(v[o + 2]) * 255; } this.tex.needsUpdate = true; }
}

/** Everything above, together. */
export class Elements {
  group = new THREE.Group(); sheets = new Sheets(); ribbons = new Ribbons(); marks = new Marks(); growth = new Growth(); tread = new Tread();
  constructor() { this.group.add(this.sheets.mesh, this.ribbons.mesh, this.marks.mesh, this.growth.group); }
  begin(right: THREE.Vector3, up: THREE.Vector3) { this.sheets.begin(); this.growth.begin(); this.ribbons.right = right; this.ribbons.up = up; }
  end(x: number, z: number, simDt: number) { this.sheets.end(simDt); this.ribbons.update(); this.marks.update(simDt); this.growth.end(simDt); this.tread.update(x, z, simDt); }
}
