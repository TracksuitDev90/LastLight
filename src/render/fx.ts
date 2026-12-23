/** Turns simulation events and zones into paint: splashes, scorches, roots, lightning. */
import * as THREE from 'three';
import { Particles, SH, type P } from './particles';
import { U, paint } from './paint';
import { Builder } from './geo';
import { floorAt } from '../sim/terrain';
import { hex, clamp, TAU, mixRGB, type V3 } from '../core/math';
import type { SimEvent, Zone } from '../sim/types';

type C3 = [number, number, number]; const h3 = (s: string) => hex(s) as C3; const R = Math.random, rr = (a: number, b: number) => a + R() * (b - a);
interface Ring { m: THREE.Mesh; x: number; z: number; r0: number; r1: number; t: number; life: number; w: number }
interface Bolt { m: THREE.Mesh; t: number; life: number }
interface ZV { z: Zone; disc: THREE.Mesh; prop?: THREE.Object3D; x: number; zz: number; r: number; age: number; acc: number; k: string }
const ZK: Record<string, number> = { fire: 0, water: 1, mud: 2, fog: 3, steam: 3, roots: 4, lava: 5, obsidian: 9, storm: 6, pillar: 9, tornado: 7, ring: 8, forest: 4 };

function discGeo() { const S = 28, K = 5, uv: number[] = [], idx: number[] = []; for (let k = 0; k <= K; k++) for (let i = 0; i <= S; i++) { const a = (i / S) * TAU, r = k / K; uv.push(Math.cos(a) * r, Math.sin(a) * r); if (k && i) { const q = k * (S + 1) + i; idx.push(q, q - 1, q - S - 1, q - S - 1, q - 1, q - S - 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((uv.length / 2) * 3), 3)); g.setIndex(idx); return g; }
const discMat = (kind: number) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: THREE.DoubleSide, uniforms: { ...U, uK: { value: kind }, uA: { value: 1 }, uAge: { value: 0 }, uC: { value: new THREE.Vector3(1, 1, 1) } },
  vertexShader: `varying vec2 q; varying vec3 P; void main(){ q=uv; P=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */ `uniform float uK,uA,uAge,uTime,uNight; uniform vec3 uC,uSunCol; uniform sampler2D uTex; varying vec2 q; varying vec3 P;
    void main(){ float r=length(q); vec4 t=texture2D(uTex,P.xz*.22), t2=texture2D(uTex,P.xz*.35+vec2(uTime*.09,-uTime*.06)); float e=r+(t.r-.5)*.5; float a=1.-smoothstep(.72,.92,e); vec3 c; vec3 amb=mix(vec3(1.),uSunCol,.8);
      if(uK<.5){ float f=t2.r*.6+t2.g*.6; c=mix(vec3(.95,.28,.18),vec3(1.,.86,.36),smoothstep(.45,.85,f+(.4-r)*.5)); c=mix(vec3(.30,.14,.30),c,smoothstep(.95,.55,e+(f-.5)*.4)); a*=.9; }
      else if(uK<1.5){ c=mix(vec3(.16,.60,.80),vec3(.50,.92,.94),smoothstep(.3,.9,r+(t2.r-.5)*.6)); c=mix(c,vec3(1.),smoothstep(.70,.75,t2.r)*.7); c*=amb; a*=.82; }
      else if(uK<2.5){ c=mix(vec3(.38,.25,.36),vec3(.60,.43,.46),t.r)*amb; a*=.92; }
      else if(uK<3.5){ c=mix(vec3(.70,.95,.88),vec3(.93,1.,.98),t2.g); a*=.38*(.6+t2.r*.6); }
      else if(uK<4.5){ c=mix(vec3(.16,.42,.32),vec3(.56,.85,.36),t.r)*amb; a*=.62; }
      else if(uK<5.5){ float cr=smoothstep(.40,.60,t.r*.7+t2.g*.4); c=mix(vec3(1.,.80,.30),vec3(.93,.28,.20),smoothstep(.1,.7,cr)); c=mix(c,vec3(.27,.12,.26),smoothstep(.62,.80,cr+r*.25)); a=1.-smoothstep(.78,.86,e); }
      else if(uK<6.5){ c=mix(vec3(.18,.13,.42),vec3(.55,.45,1.),smoothstep(.80,.95,r)+smoothstep(.72,.8,t2.r)*.6); a=(1.-smoothstep(.95,1.,r))*.42; }
      else if(uK<7.5){ c=vec3(.88,.92,.98); float s=sin(atan(q.y,q.x)*3.+r*9.-uTime*11.); a*=smoothstep(.0,.8,s)*.5; }
      else if(uK<8.5){ float f=t2.r*.7+t2.g*.5; float b=1.-smoothstep(.0,.17,abs(r-.86)+(t.r-.5)*.12); c=mix(vec3(.96,.30,.16),vec3(1.,.90,.42),smoothstep(.4,.8,f*b+.1)); a=b*.95; }
      else { c=uC; a=0.; }
      a*=uA; if(a<.01) discard; gl_FragColor=vec4(c,a); }`,
});
const ringMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: { ...U, uA: { value: 1 }, uC: { value: new THREE.Vector3(1, 1, 1) } }, vertexShader: `varying float e; varying vec3 P; void main(){ e=uv.x; P=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`, fragmentShader: `uniform float uA; uniform vec3 uC; uniform sampler2D uTex; varying float e; varying vec3 P; void main(){ float t=texture2D(uTex,P.xz*.3).r; float a=smoothstep(0.,.35,e+(t-.5)*.4)*(1.-smoothstep(.75,1.,e)); gl_FragColor=vec4(uC,a*uA); }` });
function ringGeo(S = 56) { const g = new THREE.BufferGeometry(), uv: number[] = [], idx: number[] = []; for (let i = 0; i <= S; i++) { uv.push(0, 0, 1, 0); if (i) idx.push(i * 2, i * 2 - 1, i * 2 - 2, i * 2, i * 2 + 1, i * 2 - 1); } g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((S + 1) * 6), 3)); g.setIndex(idx); return g; }
export function shapeRing(m: THREE.Mesh, x: number, z: number, r: number, w: number, lift = 0.12) { const p = m.geometry.getAttribute('position') as THREE.BufferAttribute, a = p.array as Float32Array, S = p.count / 2 - 1; for (let i = 0; i <= S; i++) { const t = (i / S) * TAU, c = Math.cos(t), s = Math.sin(t); for (let k = 0; k < 2; k++) { const q = Math.max(0, r - w * (1 - k)), X = x + c * q, Z = z + s * q, o = (i * 2 + k) * 3; a[o] = X; a[o + 1] = floorAt(X, Z) + lift; a[o + 2] = Z; } } p.needsUpdate = true; }
export function makeRing(c: string) { const m = new THREE.Mesh(ringGeo(), ringMat()); m.frustumCulled = false; m.renderOrder = 6; const q = h3(c); (m.material as THREE.ShaderMaterial).uniforms.uC.value.set(...q); return m; }

const geoCache = new Map<string, THREE.BufferGeometry>(); const cached = (k: string, f: (b: Builder) => void) => { let g = geoCache.get(k); if (!g) { const b = new Builder(k.length * 7 + 1); f(b); geoCache.set(k, (g = b.build())); } return g; };
const rootsG = () => cached('roots', (b) => { for (let i = 0; i < 11; i++) { const a = i * 2.4, d = 0.25 + (i % 4) * 0.2, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.35 + (i % 3) * 0.22; b.tube([[x, -0.1, z], [x * 1.15, h, z * 1.15], [x * 0.75, h * 1.25, z * 0.75], [x * 0.45, h * 0.8, z * 0.45]], [0.07, 0.05, 0.015], (t) => mixRGB(h3('#3f7a3c'), h3('#b9e04a'), t), { sides: 6 }); } });
const pillarG = () => cached('pillar', (b) => { b.rock([0, 0.9, 0], [0.75, 1.25, 0.7], '#a39cc9', { planes: 11, detail: 3, top: '#a8d850', topAmt: 0.8 }); b.rock([0.5, 0.2, 0.35], [0.35, 0.4, 0.3], '#8f89b4', { planes: 9 }); b.rock([-0.5, 0.15, 0.3], [0.3, 0.32, 0.3], '#b9b3d4', { planes: 9 }); });
const obsG = () => cached('obsidian', (b) => { for (let i = 0; i < 7; i++) { const a = i * 0.9, d = i ? 0.62 : 0; b.crystal([Math.cos(a) * d, -0.1, Math.sin(a) * d], 0.3, i ? 0.7 + (i % 3) * 0.3 : 1.7, '#3a2a5c', '#9b7fe8', { rot: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3], glow: 0.15 }); } });
const cloudG = () => cached('storm', (b) => { for (let i = 0; i < 14; i++) { const a = i * 2.4, d = Math.sqrt(i / 14); b.blob([Math.cos(a) * d, (i % 3) * 0.08, Math.sin(a) * d], [0.42, 0.2, 0.42], ['#5b539e', '#7469c0', '#4a4288'][i % 3], { detail: 2, lump: 0.15 }); } });
const funnelMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, uA: { value: 1 } }, vertexShader: `varying vec2 q; uniform float uTime; void main(){ q=uv; vec3 p=position; float w=p.y*.22; p.x+=sin(uTime*3.+p.y*1.4)*w; p.z+=cos(uTime*2.6+p.y*1.2)*w; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`, fragmentShader: `varying vec2 q; uniform float uTime,uA; uniform vec3 uSunCol; uniform sampler2D uTex; void main(){ float t=texture2D(uTex,vec2(q.x*2.-uTime*1.7,q.y*1.2+q.x)).a; float a=smoothstep(.45,.75,t)*(1.-smoothstep(.75,1.,q.y))*smoothstep(0.,.1,q.y); gl_FragColor=vec4(mix(vec3(.75,.85,1.),vec3(1.),t)*uSunCol,a*.75*uA); }` });
const funnelG = () => { const k = 'funnel'; let g = geoCache.get(k); if (!g) { g = new THREE.CylinderGeometry(2.1, 0.35, 4.6, 26, 12, true); g.translate(0, 2.3, 0); geoCache.set(k, g); } return g; };

export class Fx {
  group = new THREE.Group(); p: Particles; private rings: Ring[] = []; private bolts: Bolt[] = []; private zs = new Map<number, ZV>(); private mat = paint({ double: true }); shake = 0; flash = 0; lights: { x: number; y: number; z: number; r: number; c: C3 }[] = [];
  constructor(max: number) { this.p = new Particles(max); this.group.add(this.p.mesh); }
  private g(x: number, z: number) { return floorAt(x, z); }
  burst(n: number, x: number, y: number, z: number, o: Partial<P> & { sp?: number; up?: number; spread?: number; cs?: C3[] }) { for (let i = 0; i < n; i++) { const a = R() * TAU, s = (o.sp ?? 1.5) * rr(0.4, 1), q = (o.spread ?? 0.2) * R(); this.p.add({ x: x + Math.cos(a) * q, y: y + R() * (o.spread ?? 0.2) * 0.5, z: z + Math.sin(a) * q, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: (o.up ?? 1) * rr(0.5, 1.1), life: (o.life ?? 0.8) * rr(0.7, 1.2), rot: R() * TAU, ...o, s0: (o.s0 ?? 0.15) * rr(0.7, 1.25), s1: o.s1 === undefined ? undefined : o.s1 * rr(0.7, 1.2), c: o.cs ? o.cs[Math.floor(R() * o.cs.length)] : (o.c ?? [1, 1, 1]) } as P); } }
  ring(x: number, z: number, r0: number, r1: number, life: number, c: string, w = 0.5) { const m = this.rings.length > 14 ? this.rings.shift()!.m : new THREE.Mesh(ringGeo(), ringMat()); m.frustumCulled = false; m.renderOrder = 7; (m.material as THREE.ShaderMaterial).uniforms.uC.value.set(...h3(c)); this.group.add(m); this.rings.push({ m, x, z, r0, r1, t: 0, life, w }); }
  bolt(a: V3, b: V3, w: number, c: string, life = 0.26) {
    const n = Math.max(5, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 1.3)), pos: number[] = [], idx: number[] = [], amp = Math.min(0.7, n * 0.05); const pts: V3[] = []; for (let i = 0; i <= n; i++) { const t = i / n, j = i === 0 || i === n ? 0 : amp; pts.push([a[0] + (b[0] - a[0]) * t + rr(-j, j), a[1] + (b[1] - a[1]) * t + rr(-j, j) * 0.5, a[2] + (b[2] - a[2]) * t + rr(-j, j)]); }
    const cam = this.right; pts.forEach((p, i) => { const q = w * (1 - Math.abs((i / n) * 2 - 1) * 0.5); pos.push(p[0] - cam.x * q, p[1] - cam.y * q, p[2] - cam.z * q, p[0] + cam.x * q, p[1] + cam.y * q, p[2] + cam.z * q); if (i) idx.push(i * 2, i * 2 - 1, i * 2 - 2, i * 2, i * 2 + 1, i * 2 - 1); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(c), side: THREE.DoubleSide, transparent: true, depthWrite: false })); m.frustumCulled = false; m.renderOrder = 22; this.group.add(m); this.bolts.push({ m, t: 0, life }); this.lights.push({ x: b[0], y: b[1] + 0.6, z: b[2], r: 5, c: [1.1, 1.1, 0.8] });
  }
  right = new THREE.Vector3(1, 0, 0);

  event(e: Extract<SimEvent, { e: 'fx' }>) {
    const { x, z } = e, g = this.g(x, z), y = g + (e.y ?? 0.1), n = e.n ?? 8, B = this.burst.bind(this);
    switch (e.k) {
      case 'splash': B(n, x, y, z, { sh: SH.drop, cs: [h3('#a6f4ff'), h3('#57cbe8'), [1, 1, 1]], sp: 2, up: 3.4, g: 11, s0: 0.1, s1: 0.05, life: 0.6 }); this.ring(x, z, 0.2, 1.1, 0.5, '#d9fbff', 0.16); break;
      case 'ripple': this.ring(x, z, 0.3, 1.7, 1.5, '#d9fbff', 0.12); break;
      case 'steam': B(n, x, y + 0.3, z, { c: [1, 1, 1], s0: 0.25, s1: 0.75, life: 1.5, sp: 0.7, up: 1.3, drag: 1, a: 0.7, spread: 0.7 }); break;
      case 'dust': B(n, x, y, z, { cs: [h3('#e8d6dc'), h3('#c9b4cc')], s0: 0.16, s1: 0.45, sp: 1.6, up: 0.6, drag: 3, life: 0.7, a: 0.7, spread: e.r ?? 0.4 }); break;
      case 'soil': B(n, x, y, z, { sh: SH.chip, cs: [h3('#8a5a5a'), h3('#b98a70')], s0: 0.07, sp: 1.2, up: 2.4, g: 9, life: 0.6, floor: g }); break;
      case 'chip': B(n, x, y + 0.4, z, { sh: SH.chip, cs: [h3('#e4e0f6'), h3('#aaa4cc')], s0: 0.07, sp: 1.8, up: 2.6, g: 9, life: 0.7, vr: 6, floor: g }); break;
      case 'chipwood': B(n, x, y + 0.4, z, { sh: SH.chip, cs: [h3('#f0cfa0'), h3('#a86f58')], s0: 0.07, sp: 1.8, up: 2.6, g: 9, life: 0.7, vr: 6, floor: g }); break;
      case 'spark': B(n, x, g + (e.y ?? 0.7), z, { sh: SH.spark, cs: [h3('#fff3a8'), h3('#ffc24d'), h3('#a8f6ff')], s0: 0.13, s1: 0.02, sp: 2.4, up: 2.2, g: 6, life: 0.45, lit: 0, add: 0.6 }); break;
      case 'leaves': B(n, x, y + 0.6, z, { sh: SH.leaf, cs: [h3('#ff9fce'), h3('#c4ea3e'), h3('#ffc24d'), h3('#9fd4ff')], s0: 0.12, sp: 1.8, up: 1.7, g: 1.6, drag: 1.4, sway: 0.6, vr: 4, life: 1.9, floor: g + 0.03, spread: 0.7 }); break;
      case 'bloom': B(10, x, y, z, { sh: SH.petal, cs: [h3('#ff8fc8'), h3('#fff0a0'), h3('#b9f07a')], s0: 0.12, sp: 1.2, up: 1.8, g: 2, drag: 1.5, life: 1.3, vr: 3 }); this.ring(x, z, 0.2, 1.8, 0.8, '#c8f078', 0.3); break;
      case 'place': case 'done': { const q = e.r ?? 1; for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; this.p.add({ x: x + Math.cos(a) * q, y: g + 0.1, z: z + Math.sin(a) * q, vx: Math.cos(a) * 1.5, vz: Math.sin(a) * 1.5, vy: 0.5, drag: 3, life: rr(0.5, 0.9), s0: 0.2, s1: 0.55, c: h3('#ece0ea'), a: 0.75 }); } if (e.k === 'done') { B(12, x, g + 1.4, z, { sh: SH.spark, cs: [h3('#fff3a8'), h3('#ffd6f3'), [1, 1, 1]], s0: 0.2, s1: 0.03, sp: 2.4, up: 2.6, g: 3, life: 1, lit: 0, add: 0.5, spread: q }); } break; }
      case 'sparkle': B(8, x, y + 0.8, z, { sh: SH.spark, c: h3(e.c ?? '#fff'), s0: 0.16, s1: 0.02, sp: 1, up: 1.4, life: 0.9, lit: 0, add: 0.5 }); break;
      case 'level': case 'revive': this.ring(x, z, 0.3, 2.4, 0.8, e.c ?? '#fff', 0.5); B(16, x, y, z, { sh: SH.spark, cs: [h3(e.c ?? '#fff'), [1, 1, 1], h3('#fff3a8')], s0: 0.2, s1: 0.03, sp: 0.9, up: 3.4, drag: 0.8, life: 1.2, lit: 0, add: 0.5, spread: 0.7 }); break;
      case 'heart': this.ring(x, z, 1, 22, 2.4, '#ffd0f2', 2.4); this.ring(x, z, 1, 14, 1.8, '#ffffff', 1.2); B(60, x, g + 1.5, z, { sh: SH.spark, cs: [h3('#ffb0e8'), [1, 1, 1], h3('#d7b0ff')], s0: 0.3, s1: 0.04, sp: 5, up: 5, g: 2, drag: 0.7, life: 2, lit: 0, add: 0.5 }); this.shake = 0.5; break;
      case 'discover': this.ring(x, z, 0.5, 6, 1.4, '#fff0b8', 0.8); B(30, x, g + 1, z, { sh: SH.spark, cs: [h3('#fff3a8'), [1, 1, 1], h3('#a8f6ff')], s0: 0.24, s1: 0.03, sp: 2.4, up: 3.6, g: 1.5, life: 1.6, lit: 0, add: 0.5 }); break;
      case 'ping': this.ring(x, z, 1.1, 0.35, 0.5, e.c ?? '#fff', 0.2); break;
      case 'pulse': this.ring(x, z, 0.5, e.r ?? 6, 0.55, e.c ?? '#fff', 1.4); this.shake = Math.max(this.shake, 0.3); break;
      case 'warn': this.ring(x, z, e.r ?? 6, (e.r ?? 6) * 0.98, 1.3, e.c ?? '#fff', 0.3); this.ring(x, z, e.r ?? 6, 0.5, 1.25, e.c ?? '#fff', 0.6); break;
      case 'fireball': B(12, x, y, z, { sh: SH.flame, cs: [h3('#ffcf4a'), h3('#ff7a3a'), h3('#ff4a5a')], s0: 0.3, s1: 0.05, sp: 2.6, up: 1.8, drag: 2, life: 0.45, lit: 0, add: 0.35 }); B(4, x, y, z, { c: h3('#5a3a5c'), s0: 0.25, s1: 0.6, sp: 0.8, up: 1.2, life: 0.9, a: 0.5 }); this.lights.push({ x, y: y + 0.5, z, r: 4.5, c: [1.2, 0.6, 0.25] }); break;
      case 'jet': B(12, x, y, z, { sh: SH.drop, cs: [h3('#a6f4ff'), h3('#57cbe8'), [1, 1, 1]], sp: 2.6, up: 2.4, g: 10, s0: 0.12, s1: 0.04, life: 0.5 }); this.ring(x, z, 0.2, 1.1, 0.4, '#d9fbff', 0.2); break;
      case 'molten': B(12, x, y, z, { sh: SH.chip, cs: [h3('#ffcf4a'), h3('#ff7a3a'), h3('#4a2a4c')], s0: 0.15, sp: 3, up: 3.6, g: 10, life: 0.7, lit: 0, vr: 8, floor: g }); B(6, x, y, z, { c: h3('#5a3a5c'), s0: 0.3, s1: 0.8, sp: 1, up: 1.2, life: 1, a: 0.6 }); this.shake = Math.max(this.shake, 0.18); this.lights.push({ x, y: y + 0.5, z, r: 5, c: [1.2, 0.5, 0.2] }); break;
      case 'wisp': B(10, x, y, z, { cs: [h3('#c8fff0'), [1, 1, 1]], s0: 0.2, s1: 0.6, sp: 1.1, up: 0.6, drag: 1.5, life: 1, a: 0.6 }); break;
      case 'impact': this.ring(x, z, 0.3, (e.r ?? 1.3) * 1.5, 0.35, '#f2e6ee', 0.35); B(10, x, y, z, { cs: [h3('#e8d6dc'), h3('#b7a2c4')], s0: 0.25, s1: 0.7, sp: 2.6, up: 1, drag: 3, life: 0.8, a: 0.8 }); B(6, x, y, z, { sh: SH.chip, c: h3('#8f89b4'), s0: 0.1, sp: 2.4, up: 3.2, g: 10, vr: 8, life: 0.8, floor: g }); this.shake = Math.max(this.shake, 0.22); break;
      case 'collapse': B(n, x, y + 0.5, z, { cs: [h3('#e8d6dc'), h3('#b7a2c4')], s0: 0.4, s1: 1.1, sp: 2, up: 1, drag: 2, life: 1.4, a: 0.8, spread: e.r ?? 1 }); B(16, x, y + 0.6, z, { sh: SH.chip, cs: [h3('#a86f58'), h3('#b9b3d4')], s0: 0.16, sp: 2.6, up: 4, g: 10, vr: 7, life: 1.2, floor: g }); this.shake = 0.4; break;
      case 'embers': for (let i = 0; i < n; i++) this.p.add({ x: x + rr(-1, 1), y: y + rr(0, 1), z: z + rr(-1, 1), vx: (e.x2 ?? 0) * rr(0.6, 1.4), vz: (e.z2 ?? 0) * rr(0.6, 1.4), vy: rr(0.6, 2.2), drag: 0.8, life: rr(0.7, 1.4), s0: 0.12, s1: 0.02, c: h3('#ffb03a'), c1: h3('#ff4a5a'), sh: SH.dab, lit: 0, add: 0.5, rot: R() * 6 }); break;
      case 'lure': B(16, x, y + 0.6, z, { sh: SH.dot, cs: [h3('#ffd27a'), h3('#c8fff0')], s0: 0.6, s1: 0.2, sp: 1.4, up: 0.8, life: 1.8, lit: 0, add: 0.8, spread: e.r ?? 2 }); break;
      case 'electric': for (let i = 0; i < 6; i++) { const a = R() * TAU, q = e.r ?? 1.5; this.bolt([x + Math.cos(a) * q, g + 0.15, z + Math.sin(a) * q], [x - Math.cos(a + rr(-1, 1)) * q, g + 0.2, z - Math.sin(a) * q], 0.05, '#fff6b0', 0.35); } break;
      case 'arc': { const X = e.x2 ?? x, Z = e.z2 ?? z; this.bolt([x, g + (e.y ?? 1), z], [X, this.g(X, Z) + 0.9, Z], 0.07, '#fff6b0', 0.3); break; }
      case 'bolt': this.bolt([x + rr(-2, 2), g + 15, z + rr(-2, 2)], [x, g, z], 0.13, '#fffbe0', 0.24); this.bolt([x + rr(-1, 1), g + 6, z + rr(-1, 1)], [x, g, z], 0.06, '#c9b8ff', 0.3); B(8, x, y, z, { sh: SH.spark, cs: [h3('#fff3a8'), h3('#c9b8ff')], s0: 0.22, s1: 0.03, sp: 3, up: 2, life: 0.4, lit: 0, add: 0.7 }); this.ring(x, z, 0.2, 1.6, 0.3, '#efe6ff', 0.3); this.flash = Math.max(this.flash, 0.16); break;
      case 'gust': { const X = e.x2 ?? x, Z = e.z2 ?? z, a = Math.atan2(X - x, Z - z); for (let i = 0; i < 16; i++) { const q = a + rr(-0.4, 0.4) * (e.r ?? 1), s = rr(8, 12); this.p.add({ x: x + Math.sin(q) * rr(0.3, 1), y: g + rr(0.3, 1.5), z: z + Math.cos(q) * rr(0.3, 1), vx: Math.sin(q) * s, vz: Math.cos(q) * s, vy: rr(-0.2, 0.6), drag: 1.8, life: rr(0.4, 0.7), s0: 0.2, s1: 0.5, c: i % 4 ? [0.95, 0.98, 1] : h3('#c4ea3e'), sh: i % 4 ? SH.dab : SH.leaf, a: 0.6, rot: this.screenAngle(q), vr: i % 4 ? 0 : 7, stretch: i % 4 ? 1.2 : 0 }); } break; }
      case 'healbolt': { const X = e.x2 ?? x, Z = e.z2 ?? z; for (let i = 0; i < 12; i++) { const t = i / 12; this.p.add({ x: x + (X - x) * t, y: g + 1 + Math.sin(t * 3.14) * 1.4, z: z + (Z - z) * t, vy: 0.4, life: 0.8, delay: t * 0.4, s0: 0.16, s1: 0.04, c: h3('#a6fff0'), sh: SH.drop, lit: 0, add: 0.3 }); } B(8, X, this.g(X, Z) + 0.8, Z, { sh: SH.spark, c: h3('#c8fff0'), s0: 0.18, s1: 0.03, up: 1.6, sp: 0.8, life: 1, lit: 0, add: 0.4, delay: 0.4 }); break; }
      case 'wave': this.ring(0, 0, 1, (e.r ?? 15) * 1.1, 1.8, '#8ff2ff', 3); this.ring(0, 0, 0.5, e.r ?? 15, 2.1, '#ffffff', 1.2); for (let i = 0; i < 90; i++) { const a = R() * TAU, q = R() * (e.r ?? 15); this.p.add({ x: Math.cos(a) * q, y: this.g(Math.cos(a) * q, Math.sin(a) * q) + 0.2, z: Math.sin(a) * q, vy: rr(1, 2.4), life: rr(0.8, 1.4), delay: q / 15, s0: 0.18, s1: 0.04, c: h3('#a6f4ff'), sh: SH.drop, lit: 0, add: 0.3 }); } break;
      case 'cast': this.ring(x, z, 2.6, 0.3, 0.5, e.c ?? '#fff', 0.6); this.ring(x, z, 0.3, 4, 0.7, e.c ?? '#fff', 0.8); B(22, x, y + 0.5, z, { sh: SH.spark, cs: [h3(e.c ?? '#fff'), [1, 1, 1]], s0: 0.28, s1: 0.03, sp: 3, up: 3.4, drag: 1, life: 0.9, lit: 0, add: 0.6 }); this.shake = Math.max(this.shake, 0.4); break;
      case 'roots': B(8, x, y, z, { sh: SH.chip, cs: [h3('#8a5a5a'), h3('#7ab84a')], s0: 0.1, sp: 1.8, up: 2.6, g: 9, life: 0.6, spread: e.r ?? 1 }); break;
      case 'forest': B(40, x, y, z, { sh: SH.leaf, cs: [h3('#c4ea3e'), h3('#58b648'), h3('#ff9fce')], s0: 0.17, sp: 3, up: 4, g: 3, drag: 1.2, vr: 5, life: 1.8, spread: 4 }); this.shake = 0.35; break;
      case 'fissure': { const d = (e.n ?? 1) * 0.07; for (let i = 0; i < 6; i++) this.p.add({ x: x + rr(-0.6, 0.6), y, z: z + rr(-0.6, 0.6), vy: rr(3, 6), g: 9, life: 0.8, delay: d, s0: 0.24, s1: 0.06, c: h3('#ffcf4a'), c1: h3('#ff4a3a'), sh: SH.flame, lit: 0, add: 0.4 }); this.p.add({ x, y: y + 0.3, z, vy: 1.4, life: 1.2, delay: d, s0: 0.4, s1: 1.2, c: h3('#5a3a5c'), a: 0.6 }); this.shake = 0.45; break; }
      case 'down': this.ring(x, z, 1.4, 0.3, 0.6, e.c ?? '#fff', 0.4); B(8, x, y + 0.4, z, { c: h3(e.c ?? '#fff'), s0: 0.2, s1: 0.5, sp: 1, up: 0.8, drag: 2, life: 0.9, a: 0.7 }); break;
      case 'capture': this.ring(x, z, 1.8, 0.7, 0.6, '#59e0f0', 0.25); B(10, x, y + 0.6, z, { sh: SH.spark, c: h3('#8ff2ff'), s0: 0.18, s1: 0.03, sp: 1.5, up: 1.6, life: 0.7, lit: 0, add: 0.6 }); break;
      case 'cagebreak': B(n, x, y + 0.9, z, { sh: SH.chip, cs: [h3('#e0a743'), h3('#8ff2ff'), h3('#7a86b8')], s0: 0.13, sp: 3.6, up: 4, g: 9, vr: 9, life: 1.1, floor: g }); this.ring(x, z, 0.4, 4, 0.7, '#a8f6ff', 0.8); B(14, x, y + 0.9, z, { sh: SH.spark, cs: [h3('#a8f6ff'), [1, 1, 1]], s0: 0.3, s1: 0.03, sp: 3, up: 3, life: 0.9, lit: 0, add: 0.6 }); this.shake = 0.4; break;
      case 'rout': B(n, x, y + 0.6, z, { cs: [h3('#ffffff'), h3('#d6dcf4')], s0: 0.2, s1: 0.5, sp: 2, up: 1.4, drag: 2.4, life: 0.7, a: 0.85 }); B(5, x, y + 1.2, z, { sh: SH.chip, cs: [h3('#e0a743'), h3('#7a86b8')], s0: 0.1, sp: 2.2, up: 4, g: 9, vr: 9, life: 1, floor: g }); break;
      case 'net': B(10, x, y + 0.5, z, { sh: SH.dab, c: h3('#8ff2ff'), s0: 0.14, sp: 1.2, up: 1, life: 0.5, lit: 0, add: 0.4 }); break;
      case 'hearthit': B(8, x, g + 1.4, z, { sh: SH.chip, cs: [h3('#ff9ade'), [1, 1, 1]], s0: 0.12, sp: 2.4, up: 2.4, g: 8, life: 0.7, lit: 0, add: 0.3 }); this.ring(x, z, 1.8, 3.4, 0.4, '#ff6f9e', 0.4); this.shake = Math.max(this.shake, 0.25); break;
    }
  }
  private screenAngle(yaw: number) { const dx = Math.sin(yaw), dz = Math.cos(yaw); return Math.atan2(-(dx * this.fwd.x + dz * this.fwd.z) * 0.6, dx * this.right.x + dz * this.right.z); }
  fwd = new THREE.Vector3(0, 0, 1);

  zones(list: Zone[], dt: number) {
    for (const z of list) if (!this.zs.has(z.id)) this.addZone(z); const live = new Set(list.map((z) => z.id));
    for (const [id, v] of this.zs) {
      const z = v.z, gone = !live.has(id); v.age += dt; if (gone || v.k !== z.k) { v.disc.removeFromParent(); v.disc.geometry.dispose(); v.prop?.removeFromParent(); this.zs.delete(id); if (!gone) this.addZone(z); continue; }
      if (Math.hypot(z.x - v.x, z.z - v.zz) > 0.12 || Math.abs(z.r - v.r) > 0.05) this.shape(v); const inn = clamp(v.age * 3.5), out = clamp(z.ttl * 1.4), a = inn * out; (v.disc.material as THREE.ShaderMaterial).uniforms.uA.value = a;
      const g = this.g(z.x, z.z);
      if (v.prop) { const s = z.k === 'pillar' ? 1 : z.r; const up = 1 - (1 - inn) ** 3; if (z.k === 'tornado') { v.prop.position.set(z.x, g, z.z); v.prop.scale.set(z.r / 2.1, up, z.r / 2.1); } else if (z.k === 'storm') { v.prop.position.set(z.x, g + 6.4 + Math.sin(v.age * 1.3) * 0.15, z.z); v.prop.scale.set(z.r * 1.05 * up, 2.4 * up * out, z.r * 1.05 * up); v.prop.rotation.y += dt * 0.25; } else { v.prop.position.set(z.x, g - (1 - up) * 1.6 - (1 - out) * 1.8, z.z); v.prop.scale.set(s, z.k === 'pillar' ? 1.15 : z.k === 'obsidian' ? 1 : Math.min(1.5, 0.7 + s * 0.25), s); } }
      v.acc += dt; const every = 1 / (z.k === 'fire' ? 5 * z.r * z.r + 4 : z.k === 'ring' ? 60 : z.k === 'fog' ? 3 + z.r * z.r * 0.7 : z.k === 'steam' ? 8 : z.k === 'lava' ? 4 : z.k === 'tornado' ? 30 : z.k === 'storm' ? 8 : z.k === 'forest' ? 8 : 1e-9); while (v.acc > every) { v.acc -= every; if (a > 0.3) this.zoneP(z, v); } if (every > 1e6) v.acc = 0;
      if (z.k === 'fire' || z.k === 'lava' || z.k === 'ring') this.lights.push({ x: z.x, y: g + 0.7, z: z.z, r: z.k === 'ring' ? z.r + 3 : 2.6 + z.r * 1.2, c: [0.9 * a, 0.42 * a, 0.18 * a] });
    }
  }
  private zoneP(z: Zone, v: ZV) {
    const a = R() * TAU, q = z.k === 'ring' ? z.r * rr(0.8, 0.94) : z.r * Math.sqrt(R()) * 0.86, x = z.x + Math.cos(a) * q, zz = z.z + Math.sin(a) * q, y = this.g(x, zz) + 0.1; void v;
    if (z.k === 'fire' || z.k === 'ring') { this.p.add({ x, y: y + 0.12, z: zz, vy: rr(0.9, 1.9), life: rr(0.35, 0.7), s0: rr(0.24, 0.4), s1: 0.06, c: h3('#ffd45a'), c1: h3('#ff4a4a'), sh: SH.flame, lit: 0, add: 0.25, sway: 0.3 }); if (R() < 0.12) this.p.add({ x, y: y + 0.8, z: zz, vy: 1.4, life: 1.3, s0: 0.2, s1: 0.6, c: h3('#6a4a70'), a: 0.35, sway: 0.4 }); if (R() < 0.12) this.p.add({ x, y, z: zz, vy: rr(1.5, 3), life: 1, s0: 0.07, s1: 0.02, c: h3('#ffcf4a'), sh: SH.dot, lit: 0, add: 0.8, sway: 0.9 }); }
    else if (z.k === 'fog') this.p.add({ x, y: y + rr(0.2, 0.9), z: zz, vx: rr(-0.25, 0.25) + z.vx, vz: rr(-0.25, 0.25) + z.vz, vy: 0.06, life: rr(1.6, 2.6), s0: 0.5, s1: 1.3, c: h3('#dcfff4'), a: 0.34, vr: rr(-0.2, 0.2), rot: a });
    else if (z.k === 'steam') this.p.add({ x, y: y + 0.2, z: zz, vy: rr(0.8, 1.6), life: rr(1, 1.7), s0: 0.3, s1: 0.95, c: [1, 1, 1], a: 0.5, rot: a, sway: 0.3 });
    else if (z.k === 'lava') this.p.add({ x, y, z: zz, vy: rr(1, 2.4), g: 3, life: 0.8, s0: 0.1, s1: 0.03, c: h3('#ffcf4a'), c1: h3('#ff4a3a'), sh: SH.dot, lit: 0, add: 0.6 });
    else if (z.k === 'tornado') { const h = rr(0.2, 4.2), w = 0.4 + h * 0.42; this.p.add({ x: z.x + Math.cos(a) * w, y: this.g(z.x, z.z) + h, z: z.z + Math.sin(a) * w, vx: -Math.sin(a) * 7 + z.vx, vz: Math.cos(a) * 7 + z.vz, vy: 0.8, drag: 2, life: 0.55, s0: 0.14, s1: 0.2, c: R() < 0.4 ? h3('#ff9fce') : R() < 0.5 ? h3('#c4ea3e') : [1, 1, 1], sh: R() < 0.5 ? SH.leaf : SH.dab, vr: 8, a: 0.8 }); }
    else if (z.k === 'storm') this.p.add({ x, y: this.g(z.x, z.z) + 6, z: zz, vy: -13, life: 0.42, s0: 0.1, c: h3('#a6c8ff'), sh: SH.drop, a: 0.6, lit: 0 });
    else if (z.k === 'forest') this.p.add({ x, y, z: zz, vy: rr(0.5, 1.3), life: 1.3, s0: 0.13, s1: 0.05, c: h3('#d6f07a'), sh: SH.leaf, vr: 2, sway: 0.4 });
  }
  private addZone(z: Zone) {
    const disc = new THREE.Mesh(discGeo(), discMat(ZK[z.k] ?? 0)); disc.frustumCulled = false; disc.renderOrder = 3; this.group.add(disc); const v: ZV = { z, disc, x: 0, zz: 0, r: 0, age: 0, acc: 0, k: z.k };
    const mk = (g: THREE.BufferGeometry, mat: THREE.Material = this.mat, sh = true) => { const m = new THREE.Mesh(g, mat); m.castShadow = sh; m.receiveShadow = sh; m.rotation.y = (z.id * 1.7) % TAU; m.position.set(z.x, -50, z.z); this.group.add(m); return m; };
    if (z.k === 'roots' || z.k === 'forest') v.prop = mk(rootsG()); if (z.k === 'pillar') v.prop = mk(pillarG()); if (z.k === 'obsidian') v.prop = mk(obsG()); if (z.k === 'storm') v.prop = mk(cloudG(), this.mat, false); if (z.k === 'tornado') { v.prop = mk(funnelG(), funnelMat, false); v.prop.renderOrder = 12; }
    this.shape(v); this.zs.set(z.id, v);
  }
  private shape(v: ZV) { const z = v.z; v.x = z.x; v.zz = z.z; v.r = z.r; const uv = v.disc.geometry.getAttribute('uv') as THREE.BufferAttribute, p = v.disc.geometry.getAttribute('position') as THREE.BufferAttribute, ext = 1.12; for (let i = 0; i < p.count; i++) { const x = z.x + uv.getX(i) * z.r * ext, q = z.z + uv.getY(i) * z.r * ext; p.setXYZ(i, x, floorAt(x, q) + 0.05, q); } p.needsUpdate = true; }
  update(dt: number) {
    this.p.update(dt); this.flash = Math.max(0, this.flash - dt * 1.4);
    for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.t += dt; const t = r.t / r.life; if (t >= 1) { r.m.removeFromParent(); r.m.geometry.dispose(); (r.m.material as THREE.Material).dispose(); this.rings.splice(i, 1); continue; } const e = 1 - (1 - t) ** 2.4; shapeRing(r.m, r.x, r.z, r.r0 + (r.r1 - r.r0) * e, r.w * (1 - t * 0.6)); (r.m.material as THREE.ShaderMaterial).uniforms.uA.value = (1 - t) * 0.95; }
    for (let i = this.bolts.length - 1; i >= 0; i--) { const b = this.bolts[i]; b.t += dt; if (b.t > b.life) { b.m.removeFromParent(); b.m.geometry.dispose(); (b.m.material as THREE.Material).dispose(); this.bolts.splice(i, 1); } else (b.m.material as THREE.MeshBasicMaterial).opacity = Math.random() < 0.2 ? 0.4 : 1 - b.t / b.life; }
  }
}
