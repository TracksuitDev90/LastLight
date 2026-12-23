/** One pool of painted dabs for everything small: smoke, petals, sparks, droplets, embers, fireflies. Plus bubbles and bars. */
import * as THREE from 'three';
import { Rng, clamp } from '../core/math';
import { GLYPH } from '../data/glyphs';
import { DEF, type Species } from '../data/species';
import { U } from './paint';

export const SH = { puff: 0, dab: 1, spark: 2, leaf: 3, drop: 4, ring: 5, heart: 6, chip: 7, flame: 8, note: 9, dot: 10, petal: 11 } as const;
function atlas() {
  const S = 512, C = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d')!, r = new Rng(4); x.fillStyle = '#fff';
  const cell = (i: number, f: () => void) => { x.save(); x.translate((i % 4) * C + C / 2, Math.floor(i / 4) * C + C / 2); f(); x.restore(); };
  const dab = (a: number, b: number, w: number, h: number, rot: number, g: number, al = 1) => { x.save(); x.translate(a, b); x.rotate(rot); x.globalAlpha = al; x.fillStyle = `rgb(${g},${g},${g})`; x.beginPath(); x.ellipse(0, 0, w, h, 0, 0, 7); x.fill(); x.restore(); };
  cell(0, () => { for (let i = 0; i < 26; i++) { const a = r.range(0, 6.28), d = 30 * Math.sqrt(r.next()); dab(Math.cos(a) * d, Math.sin(a) * d * 0.9, r.range(14, 25), r.range(12, 21), r.range(0, 3), r.range(205, 255), 0.55); } });
  cell(1, () => { dab(0, 0, 44, 17, 0.15, 255, 0.95); dab(-6, 5, 34, 10, 0.2, 225, 0.8); });
  cell(2, () => { x.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, q = i % 2 ? 9 : 54; x.lineTo(Math.cos(a) * q, Math.sin(a) * q); } x.closePath(); x.fill(); });
  cell(3, () => { x.beginPath(); x.moveTo(-46, 0); x.quadraticCurveTo(0, -34, 46, 0); x.quadraticCurveTo(0, 34, -46, 0); x.fill(); x.fillStyle = '#c8c8c8'; x.beginPath(); x.moveTo(-46, 0); x.quadraticCurveTo(0, 34, 46, 0); x.fill(); });
  cell(4, () => { x.beginPath(); x.moveTo(0, -50); x.bezierCurveTo(12, -16, 30, 4, 30, 22); x.arc(0, 22, 30, 0, Math.PI); x.bezierCurveTo(-30, 4, -12, -16, 0, -50); x.fill(); });
  cell(5, () => { x.strokeStyle = '#fff'; x.lineWidth = 9; x.beginPath(); x.arc(0, 0, 48, 0, 7); x.stroke(); });
  cell(6, () => { x.beginPath(); x.moveTo(0, 40); x.bezierCurveTo(-60, -4, -42, -50, 0, -20); x.bezierCurveTo(42, -50, 60, -4, 0, 40); x.fill(); });
  cell(7, () => { x.beginPath(); for (const [a, q] of [[0.2, 40], [1.3, 30], [2.4, 44], [3.6, 32], [4.9, 42]]) x.lineTo(Math.cos(a) * q, Math.sin(a) * q); x.closePath(); x.fill(); });
  cell(8, () => { x.beginPath(); x.moveTo(4, -54); x.bezierCurveTo(10, -26, 40, -8, 32, 24); x.bezierCurveTo(26, 52, -26, 52, -32, 24); x.bezierCurveTo(-36, 0, -10, -10, 4, -54); x.fill(); });
  cell(9, () => { dab(-14, 30, 20, 15, -0.3, 255); x.fillRect(0, -44, 8, 74); x.beginPath(); x.moveTo(8, -44); x.quadraticCurveTo(44, -30, 30, 4); x.quadraticCurveTo(30, -18, 8, -22); x.fill(); });
  cell(10, () => { const g = x.createRadialGradient(0, 0, 0, 0, 0, 60); g.addColorStop(0, '#fff'); g.addColorStop(0.25, 'rgba(255,255,255,.85)'); g.addColorStop(0.5, 'rgba(255,255,255,.25)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(-64, -64, 128, 128); });
  cell(11, () => { x.beginPath(); x.moveTo(-40, 6); x.quadraticCurveTo(-20, -36, 34, -20); x.quadraticCurveTo(48, 0, 30, 16); x.quadraticCurveTo(-10, 36, -40, 6); x.fill(); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; return t;
}

export interface P { x: number; y: number; z: number; vx?: number; vy?: number; vz?: number; g?: number; drag?: number; life: number; s0: number; s1?: number; c: [number, number, number]; c1?: [number, number, number]; a?: number; rot?: number; vr?: number; sh?: number; add?: number; lit?: number; sway?: number; floor?: number; age?: number; delay?: number; stretch?: number; follow?: () => { x: number; y: number; z: number } }
export class Particles {
  mesh: THREE.Mesh; private list: Required<Omit<P, 'follow' | 'c1'>>[] = []; private c1: ([number, number, number] | undefined)[] = []; private A: THREE.InstancedBufferAttribute[]; private geo = new THREE.InstancedBufferGeometry();
  constructor(public max = 900) {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.A = [4, 4, 4].map((n, i) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute('i' + i, a); return a; });
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, uA: { value: atlas() } },
      vertexShader: `attribute vec4 i0,i1,i2; varying vec2 q; varying vec4 c; varying float ad,lt; void main(){ float s=i2.y<0.?0.:1.; vec2 p=position.xy; p.x*=1.+floor(i2.y)*.1; float a=i2.x; p=mat2(cos(a),sin(a),-sin(a),cos(a))*p*i0.w; vec4 m=viewMatrix*vec4(i0.xyz,1.); m.xy+=p; m.z+=.35; gl_Position=projectionMatrix*m; float cell=floor(i2.z+.5); q=(vec2(mod(cell,4.),floor(cell/4.))+vec2(position.x,-position.y)*.49+.5)/4.; q.y=1.-q.y; c=i1; ad=fract(i2.w); lt=floor(i2.w); }`,
      fragmentShader: `uniform sampler2D uA; uniform vec3 uSunCol,uShade; varying vec2 q; varying vec4 c; varying float ad,lt; void main(){ vec4 t=texture2D(uA,q); float a=t.a*c.a; if(a<.01) discard; vec3 k=c.rgb*(.55+.45*t.r); if(lt>.5) k*=mix(uShade,uSunCol,.35+.65*t.r); gl_FragColor=vec4(k*a,a*(1.-ad)); }`,
    })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  add(p: P) { if (this.list.length >= this.max) { this.list.shift(); this.c1.shift(); } this.list.push({ vx: 0, vy: 0, vz: 0, g: 0, drag: 0, s1: p.s0, a: 1, rot: 0, vr: 0, sh: 0, add: 0, lit: 1, sway: 0, floor: -999, age: 0, delay: 0, stretch: 0, ...p }); this.c1.push(p.c1); }
  update(dt: number) {
    const [a0, a1, a2] = this.A.map((a) => a.array as Float32Array); let n = 0, w = 0; const L = this.list, wx = U.uWind.value;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; if (p.delay > 0) { p.delay -= dt; L[w] = p; this.c1[w++] = this.c1[i]; continue; } p.age += dt; if (p.age >= p.life) continue; const t = p.age / p.life, d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d - p.g * dt; p.vz *= d; const sw = p.sway ? Math.sin(p.age * 2.4 + i) * p.sway : 0; p.x += (p.vx + sw + p.sway * wx.x * wx.z) * dt; p.y += p.vy * dt; p.z += (p.vz - sw * 0.6 + p.sway * wx.y * wx.z) * dt; p.rot += p.vr * dt; if (p.y < p.floor) { p.y = p.floor; p.vx *= 0.8; p.vz *= 0.8; p.vr = 0; p.vy = Math.abs(p.vy) * 0.2; }
      L[w] = p; const c1 = this.c1[i]; this.c1[w++] = c1; const k = n * 4, s = p.s0 + (p.s1 - p.s0) * (1 - (1 - t) * (1 - t)), al = p.a * Math.min(1, t * 9) * clamp((1 - t) * 2.4);
      a0[k] = p.x; a0[k + 1] = p.y; a0[k + 2] = p.z; a0[k + 3] = s; const c = p.c; a1[k] = c1 ? c[0] + (c1[0] - c[0]) * t : c[0]; a1[k + 1] = c1 ? c[1] + (c1[1] - c[1]) * t : c[1]; a1[k + 2] = c1 ? c[2] + (c1[2] - c[2]) * t : c[2]; a1[k + 3] = al; a2[k] = p.rot; a2[k + 1] = Math.floor(p.stretch * 10); a2[k + 2] = p.sh; a2[k + 3] = p.lit + Math.min(0.99, p.add); n++;
    }
    L.length = w; this.c1.length = w; this.geo.instanceCount = n; this.mesh.visible = n > 0; for (const a of this.A) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
  get count() { return this.list.length; }
}

/** Emote bubbles and health bars: constant size on screen, never hidden. */
export const EMOTES = ['heart', 'question', 'alert', 'zzz', 'tear', 'sweat', 'anger', 'note', 'berry', 'cloud', 'spark', 'dizzy', 'spec'] as const;
const MARKC = Object.fromEntries(Object.entries(DEF).map(([k, d]) => [k, d.color])) as Record<Species, string>;
const ELS = ['fire', 'water', 'earth', 'wind', 'nature', 'fog', 'storm', 'magma'] as const;
function bubbles() {
  const C = 128, cv = document.createElement('canvas'); cv.width = 512; cv.height = 1024; const x = cv.getContext('2d')!, ink = '#3b2559';
  EMOTES.forEach((k, i) => {
    x.save(); x.translate((i % 4) * C + 64, Math.floor(i / 4) * C + 60); x.lineJoin = x.lineCap = 'round';
    x.fillStyle = '#fffafe'; x.strokeStyle = ink; x.lineWidth = 5; x.beginPath(); x.ellipse(0, -2, 48, 42, 0, 0.62, 2.35 + 6.283 - 0.0, false); x.beginPath(); x.moveTo(-10, 38); x.bezierCurveTo(-62, 36, -62, -46, 0, -46); x.bezierCurveTo(62, -46, 62, 36, 12, 38); x.lineTo(0, 56); x.closePath(); x.fill(); x.stroke(); x.lineWidth = 6;
    const t = (s: string, c: string, z = 60) => { x.fillStyle = c; x.font = `900 ${z}px "Zen Maru Gothic", "Kiwi Maru", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, 0, 0); };
    if (k === 'heart') { x.fillStyle = '#ff5f98'; x.beginPath(); x.moveTo(0, 24); x.bezierCurveTo(-44, -6, -28, -38, 0, -16); x.bezierCurveTo(28, -38, 44, -6, 0, 24); x.fill(); }
    if (k === 'question') t('?', '#6d55d8'); if (k === 'alert') t('!', '#f0425f', 66);
    if (k === 'zzz') { x.strokeStyle = '#6f86e0'; for (const [a, b, s] of [[-18, 8, 15], [12, -14, 11]]) { x.beginPath(); x.moveTo(a - s / 1.4, b - s / 1.4); x.lineTo(a + s / 1.4, b - s / 1.4); x.lineTo(a - s / 1.4, b + s / 1.4); x.lineTo(a + s / 1.4, b + s / 1.4); x.stroke(); } }
    if (k === 'tear' || k === 'sweat') { x.fillStyle = k === 'tear' ? '#4aa3f0' : '#6fd0e8'; for (const [a, b, s] of k === 'tear' ? [[0, 0, 1]] : [[-12, 4, 0.7], [14, -6, 0.6]]) { x.beginPath(); x.moveTo(a, b - 28 * s); x.bezierCurveTo(a + 26 * s, b + 6 * s, a + 16 * s, b + 24 * s, a, b + 24 * s); x.bezierCurveTo(a - 16 * s, b + 24 * s, a - 26 * s, b + 6 * s, a, b - 28 * s); x.fill(); } }
    if (k === 'anger') { x.strokeStyle = '#f0425f'; x.lineWidth = 8; for (let q = 0; q < 4; q++) { x.save(); x.rotate((q * Math.PI) / 2 + 0.2); x.beginPath(); x.moveTo(6, -24); x.quadraticCurveTo(8, -8, 24, -7); x.stroke(); x.restore(); } }
    if (k === 'note') { x.fillStyle = '#c04fd0'; x.beginPath(); x.ellipse(-10, 14, 12, 9, -0.3, 0, 7); x.fill(); x.fillRect(-1, -28, 5, 42); x.beginPath(); x.moveTo(3, -28); x.quadraticCurveTo(26, -18, 16, 2); x.quadraticCurveTo(16, -10, 3, -14); x.fill(); }
    if (k === 'berry') { x.fillStyle = '#e0457f'; for (const [a, b] of [[-11, 8], [11, 8], [0, -8]]) { x.beginPath(); x.arc(a, b, 12, 0, 7); x.fill(); } x.fillStyle = '#58b648'; x.beginPath(); x.ellipse(8, -26, 12, 5, -0.5, 0, 7); x.fill(); }
    if (k === 'cloud') { x.fillStyle = '#8f9ae0'; for (const [a, b, r] of [[-16, 4, 14], [2, -8, 18], [19, 5, 13]]) { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); } x.fillRect(-18, 4, 38, 14); }
    if (k === 'spark' || k === 'spec') { x.fillStyle = k === 'spec' ? '#ff9a2e' : '#f5b81f'; x.beginPath(); for (let q = 0; q < 8; q++) { const a = (q / 8) * 6.283 - 1.57, r = q % 2 ? 9 : 30; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.fill(); }
    if (k === 'dizzy') { x.strokeStyle = '#8a5fd8'; x.beginPath(); for (let a = 0; a < 14; a += 0.3) x.lineTo(Math.cos(a) * a * 1.9, Math.sin(a) * a * 1.7); x.stroke(); }
    x.restore();
  });
  // Row five onwards: which element has touched somebody.
  ELS.forEach((k, i) => { x.save(); x.translate((i % 4) * C + 64, (4 + Math.floor(i / 4)) * C + 64); x.fillStyle = '#fffafe'; x.beginPath(); x.arc(0, 0, 57, 0, 7); x.fill(); x.fillStyle = MARKC[k]; x.beginPath(); x.arc(0, 0, 49, 0, 7); x.fill(); x.scale(2.9, 2.9); x.translate(-12, -12); x.fillStyle = '#fff'; x.strokeStyle = 'rgba(40,14,70,.5)'; x.lineWidth = 1.6; x.lineJoin = 'round'; const g = new Path2D(GLYPH[k]); x.stroke(g); x.fill(g); x.restore(); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t;
}
export class Tags {
  mesh: THREE.Mesh; private geo = new THREE.InstancedBufferGeometry(); private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private n = 0;
  constructor(public max = 150) {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); this.geo.setIndex([0, 1, 2, 0, 2, 3]); this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.geo.setAttribute('i0', this.a); this.geo.setAttribute('i1', this.b);
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { ...U, uA: { value: bubbles() } },
      vertexShader: `uniform float uPx; attribute vec4 i0,i1; varying vec2 q; varying vec4 d; void main(){ vec4 m=viewMatrix*vec4(i0.xyz,1.); vec2 e=i1.x<0.?vec2(i0.w,i0.w):vec2(i0.w,max(.075,uPx*3.6)); vec2 p=position.xy; if(i1.x<0.) p.y+=1.; m.xy+=p*e; gl_Position=projectionMatrix*m; q=position.xy; d=i1; d.w=e.x/e.y; }`,
      fragmentShader: `uniform sampler2D uA; varying vec2 q; varying vec4 d; void main(){ if(d.x<0.){ float c=-d.x-1.; vec2 k=(vec2(mod(c,4.),floor(c/4.))+vec2(q.x,-q.y)*.5+.5)/vec2(4.,8.); k.y=1.-k.y; vec4 t=texture2D(uA,k); t.a*=d.z; if(t.a<.02) discard; gl_FragColor=t; return; }
        vec2 p=vec2(q.x*d.w,q.y); float hw=d.w; vec2 b=abs(p)-vec2(hw-1.,0.); float r=length(max(b,0.))-1.; if(r>0.) discard; vec3 bg=vec3(.16,.10,.28); float f=(p.x+hw)/(2.*hw); vec3 fg=d.y<.5?mix(vec3(1.,.42,.45),mix(vec3(1.,.82,.35),vec3(.52,.92,.55),smoothstep(.35,.75,d.x)),smoothstep(.1,.4,d.x)):d.y<1.5?vec3(.98,.35,.45):d.y<2.5?vec3(1.,.72,.28):vec3(.75,.55,1.); vec3 col=(f<d.x&&r<-.32)?fg:bg; gl_FragColor=vec4(col,d.z*(r<-.32?1.:.8)); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 60;
  }
  begin() { this.n = 0; }
  emote(k: string, x: number, y: number, z: number, s: number, al: number) { const i = EMOTES.indexOf(k as (typeof EMOTES)[number]); if (i < 0) return; this.put(x, y, z, Math.max(s, U.uPx.value * 17), -1 - i, 0, al); }
  /** What they have been touched by, with the time it has left. */
  touched(k: Species, x: number, y: number, z: number, s: number, al: number) { this.put(x, y, z, Math.max(s, U.uPx.value * 11), -17 - ELS.indexOf(k), 0, al); }
  bar(x: number, y: number, z: number, w: number, v: number, kind: number, al = 1) { this.put(x, y, z, Math.max(w, U.uPx.value * 15), clamp(v, 0.0001), kind, al); }
  private put(x: number, y: number, z: number, w: number, a: number, b: number, c: number) { if (this.n >= this.max) return; const k = this.n++ * 4; (this.a.array as Float32Array).set([x, y, z, w], k); (this.b.array as Float32Array).set([a, b, c, 0], k); }
  end() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; this.a.needsUpdate = this.b.needsUpdate = true; }
}
