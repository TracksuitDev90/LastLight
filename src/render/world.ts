/** Draws the simulation. Owns the scene; reads state, never changes it. */
import * as THREE from 'three';
import type { Sim } from '../sim/sim';
import type { Building, Creature, Decor, Human, SimEvent, State } from '../sim/types';
import { BUILDS, isDecor, type DecorKind, type PlaceKind } from '../data/buildings';
import { DEF, type Species } from '../data/species';
import { HUMANS } from '../data/humans';
import { DIRS, HALF, OUTPOST, POIS, floorAt, spawnAt, waterDepth, toXZ } from '../sim/terrain';
import { getValley } from '../sim/terrain';
import { angDiff, clamp, damp, hex, smooth, TAU } from '../core/math';
import { LAMPS, FOCI, U, makeBrushTexture, makeDetailTexture, makeLeafAtlas, paint, paintDepth } from './paint';
import { Post } from './post';
import { Drift } from './drift';
import { backdrop, bridge, groundU, islands, landmark, pondGeo, pondMat, terrain, water } from './terrain-mesh';
import { Flora } from './flora';
import { Sky } from './sky';
import { Rig } from './camera';
import { Fx, makeRing, shapeRing } from './fx';
import { SH, Tags } from './particles';
import { Elements, SK } from './elements';
import { Presence } from './presence';
import { RingWall } from './ringwall';
import { CreatureView, type Anim } from './creature';
import { HumanView, type HAnim } from './human';
import type { Mood } from './face';
import { building, decor, heartBase, heartCrystal, scaffold, type Theme } from './models/buildings';
import { ringSection, span } from './models/wall';
import { cageGeo, tentGeo, wagonGeo, wheelGeo, coil } from './models/humans';
import { Builder } from './geo';

/** `dpr` is the resolution the valley is drawn at; it is always rebuilt at the screen's own (see post.ts). `sun` redraws shadows every nth frame. */
export interface Quality { dpr: number; shadow: number; grass: number; particles: number; msaa: number; sun: number }
export const QUALITY: Record<'high' | 'medium' | 'low', Quality> = {
  high: { dpr: 3, shadow: 2048, grass: 1, particles: 1100, msaa: 4, sun: 1 },
  medium: { dpr: 2.25, shadow: 1536, grass: 0.75, particles: 760, msaa: 4, sun: 2 },
  low: { dpr: 1.75, shadow: 1024, grass: 0.5, particles: 420, msaa: 4, sun: 2 },
};
/** Above this many pixels nobody can see the difference, and every phone can feel it. */
const MAX_OUT = 4.2e6, MAX_IN = 3.3e6;

interface Track { px: number; pz: number; pa: number; seen: number }
interface CV extends Track { v: CreatureView; alpha: number; steps: number; hop: number }
interface HV extends Track { v: HumanView; alpha: number }
interface BV { b: Building; g: THREE.Group; key: string; body: THREE.Mesh; scaf?: THREE.Mesh; door?: THREE.Group; open: number; pop: number; shake: number; smoke: number }
const tmp = new THREE.Vector3(), tmpUp = new THREE.Vector3();

export class World {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); rig = new Rig(); sky = new Sky(); fx: Fx; flora: Flora; post = new Post(); drift: Drift; el = new Elements(); presence: Presence; wall = new RingWall((g, p) => this.mesh(g, p)); sun = new THREE.DirectionalLight(0xffffff, 1); tags = new Tags();
  private cs = new Map<number, CV>(); private hs = new Map<number, HV>(); private bs = new Map<number, BV>(); private ds = new Map<number, THREE.Mesh>(); private shots = new Map<number, { o: THREE.Mesh; px: number; py: number; pz: number; k: string; acc: number }>();
  private bags = new Map<number, THREE.Mesh>(); private cages = new Map<string, { o: THREE.Mesh; px: number; pz: number; s: number }>(); private wagons: { g: THREE.Group; wheels: THREE.Mesh[]; px: number; pz: number }[] = [];
  private leaf = makeLeafAtlas(); private mat: THREE.ShaderMaterial; private low: THREE.ShaderMaterial; private depth = paintDepth(this.leaf); private bg = backdrop(); private heart = new THREE.Group(); private crystal?: THREE.Mesh; private heartKey = ''; private ball?: THREE.Mesh; private ballP = { x: 0, y: 0, z: 0 };
  private theme: Theme = 'wild'; private layoutKey = ''; private nodeKey: number[] = []; private rain: THREE.Mesh; private rainA = 0; private geos = new Map<string, THREE.BufferGeometry>();
  private select = makeRing('#ffffff'); private focusRing = makeRing('#ff5a7a'); private posts = new Map<number, THREE.Mesh>(); selected = 0; aim: { x: number; z: number; r: number; sp?: Species } | null = null; private aimR = makeRing('#ffffff'); private aimD = makeRing('#ffffff'); private aimF = makeRing('#ffffff'); showPosts = false; grid = 0; private poiM = new Map<string, THREE.Mesh>(); quality: Quality; time = 0;
  ghost: { k: PlaceKind; cx: number; cz: number; ok: boolean; o: THREE.Mesh; rot: number } | null = null; private ghostMat: THREE.ShaderMaterial; private cells: THREE.Mesh; private amb = 0; title = 0; frame = 0; /** Light the valley as if it were some other time. */ skyAs: State | null = null;

  constructor(canvas: HTMLCanvasElement, public q: Quality) {
    this.quality = q; this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false }); this.r.outputColorSpace = THREE.LinearSRGBColorSpace; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.info.autoReset = true;
    makeBrushTexture(); makeDetailTexture(); this.mat = paint({ double: true, leaf: this.leaf, sway: true, see: true }); this.low = paint({ double: true, leaf: this.leaf, sway: true }); this.ghostMat = paint({ double: true, leaf: this.leaf, actor: true }); this.ghostMat.uniforms.uFade.value = 0.72;
    const S = this.scene, land = terrain(); land.renderOrder = 2; this.drift = new Drift(floorAt); S.add(this.bg, land, water(), bridge(), islands(this.leaf), this.drift.group); this.flora = new Flora(this.leaf); S.add(this.flora.group); this.fx = new Fx(q.particles); this.fx.el = this.el; this.presence = new Presence(this.el, this.fx, S); S.add(this.fx.group, this.el.group, this.tags.mesh, this.wall.group, this.heart, this.select, this.focusRing, this.aimF, this.aimR, this.aimD); (this.aimR.material as THREE.ShaderMaterial).uniforms.uA.value = 0.5; this.select.visible = this.focusRing.visible = false;
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(q.shadow, q.shadow); this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.05; this.sun.shadow.radius = 2.2; S.add(this.sun, this.sun.target);
    for (const p of POIS) { const m = this.mesh(this.geo('poi-' + p.id, () => landmark(p.id)), this.scene, true); m.position.set(p.x, floorAt(p.x, p.z), p.z); m.rotation.y = 0.4; this.poiM.set(p.id, m); }
    this.camp(); this.rain = this.makeRain(); S.add(this.rain);
    this.cells = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthTest: false, depthWrite: false })); this.cells.visible = false; this.cells.renderOrder = 5; S.add(this.cells);
  }
  private geo(k: string, f: () => THREE.BufferGeometry) { let g = this.geos.get(k); if (!g) this.geos.set(k, (g = f())); return g; }
  private mesh(g: THREE.BufferGeometry, parent: THREE.Object3D = this.scene, tall = false) { const m = new THREE.Mesh(g, tall ? this.mat : this.low); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = this.depth; parent.add(m); return m; }
  resize(w: number, h: number) {
    const real = devicePixelRatio || 1, out = Math.min(real, 3, Math.sqrt(MAX_OUT / (w * h))), inn = Math.min(out, this.quality.dpr, Math.sqrt(MAX_IN / (w * h)));
    this.r.setPixelRatio(out); this.r.setSize(w, h, false); this.post.size(w * inn, h * inn, this.quality.msaa); U.uCut.value = this.quality.msaa ? 0.05 : 0.5; this.rig.resize(w, h);
  }
  setQuality(q: Quality) { this.quality = q; this.fx.p.max = q.particles; if (this.sun.shadow.mapSize.x !== q.shadow) { this.sun.shadow.mapSize.set(q.shadow, q.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } this.resize(this.rig.w, this.rig.h); this.flora.touch(); }

  /** The kingdom's outpost across the bridge. */
  private camp() {
    const [x, z] = OUTPOST, put = (g: THREE.BufferGeometry, dx: number, dz: number, ry = 0, s = 1) => { const m = this.mesh(g); m.position.set(x + dx, floorAt(x + dx, z + dz), z + dz); m.rotation.y = ry; m.scale.setScalar(s); return m; };
    put(this.geo('tent', tentGeo), 4.6, -4.4, -0.4, 1.15); put(this.geo('tent', tentGeo), -1.5, -7.2, 0.5, 0.95); put(this.geo('tent', tentGeo), 7.6, 1.6, -1.4, 0.85); put(this.geo('wagon', wagonGeo), 5.4, 6.2, 2.2); for (const [a, b] of [[4.2, 5.2], [6.4, 6.9]] as const) { const w = put(this.geo('wheel', wheelGeo), a, b, 2.2); w.position.y += 0.55; }
    const b = new Builder(12); for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU; if (Math.abs(angDiff(a, Math.PI * 1.02)) < 0.42 || Math.abs(angDiff(a, 0.1)) < 0.3) continue; const X = Math.cos(a) * 10.2, Z = Math.sin(a) * 10.2, y = floorAt(x + X, z + Z); b.tube([[X, y - 0.4, Z], [X * 1.005, y + 1.5, Z * 1.005]], [0.17, 0.14], i % 2 ? '#5b4a66' : '#6d5a78', { sides: 6 }); b.lathe([[0, 0], [0.01, 0.01]], '#000000', { sides: 3 }); }
    for (const [X, Z] of [[-9.6, 2.6], [-9.4, -3.4], [0, 0]] as const) { const y = floorAt(x + X, z + Z); if (X || Z) { b.box([X, y + 0.9, Z], [0.22, 1.1, 0.22], '#8f9ac8', { bevel: 0.06 }); coil(b, [X, y + 2.0, Z], 0.2, 0.55); } }
    const m = this.mesh(b.build()); m.position.set(x, 0, z);
  }
  private makeRain() {
    const n = 420, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) a[i] = Math.random(); g.setAttribute('i0', new THREE.InstancedBufferAttribute(a, 3)); g.instanceCount = n;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { ...U, uA: { value: 0 }, uAsp: { value: 1 } }, vertexShader: `attribute vec3 i0; uniform float uTime,uAsp; varying float a; void main(){ float sp=1.5+i0.z; float y=1.2-fract(i0.y+uTime*sp)*2.5; float x=(i0.x*2.-1.)*1.15+(.10*y); a=position.y*(.35+.65*i0.z); vec2 p=vec2(x+position.x*.0011*(1.+i0.z)+position.y*.012/uAsp, y+position.y*(.07+.09*i0.z)); gl_Position=vec4(p,0.,1.); }`, fragmentShader: `uniform float uA; varying float a; void main(){ gl_FragColor=vec4(.82,.92,1.,a*uA*.55); }` })); m.frustumCulled = false; m.renderOrder = 70; m.visible = false; return m;
  }

  /* ---------- between steps ---------- */
  remember(S: Sim) {
    const s = S.s; for (const c of s.creatures) { const v = this.cs.get(c.id); if (v) { v.px = c.x; v.pz = c.z; v.pa = c.alt; } } for (const h of s.humans) { const v = this.hs.get(h.id); if (v) { v.px = h.x; v.pz = h.z; } } for (const q of s.shots) { const v = this.shots.get(q.id); if (v) { v.px = q.x; v.py = q.y; v.pz = q.z; } }
    for (const g of s.cages) { const v = this.cages.get('g' + g.id); if (v) { v.px = g.x; v.pz = g.z; } } s.wagons.forEach((w, i) => { const v = this.wagons[i]; if (v) { v.px = w.x; v.pz = w.z; } }); if (s.ball) this.ballP = { x: s.ball.x, y: s.ball.y, z: s.ball.z };
  }
  reset() { this.sky.cur = null; this.wall.reset(); this.presence.clear(); for (const v of this.cs.values()) v.v.dispose(); for (const v of this.hs.values()) v.v.dispose(); this.cs.clear(); this.hs.clear(); for (const v of this.bs.values()) v.g.removeFromParent(); this.bs.clear(); for (const m of this.ds.values()) m.removeFromParent(); this.ds.clear(); this.layoutKey = ''; for (const q of this.shots.values()) q.o.removeFromParent(); this.shots.clear(); for (const m of this.bags.values()) m.removeFromParent(); this.bags.clear(); for (const m of this.cages.values()) m.o.removeFromParent(); this.cages.clear(); this.ball?.removeFromParent(); this.ball = undefined; this.nodeKey = []; for (const w of this.wagons) w.g.removeFromParent(); this.wagons = []; this.heartKey = ''; }

  events(ev: SimEvent[]) { for (const e of ev) { if (e.e === 'fx') { if (e.k === 'ringclosed') this.lap = true; this.fx.event(e); } else if (e.e === 'hit') { if (e.human) this.hs.get(e.id)?.v.hit(); else this.cs.get(e.id)?.v.hit(); } } }

  /* ---------- frame ---------- */
  render(S: Sim, dt: number, simDt: number) {
    const s = S.s, a = clamp(S.alpha), U_ = U; this.time += dt; this.frame++; U_.uTime.value = this.time; this.fx.lights.length = 0; this.sky.update(this.skyAs ?? s, S.raining, dt); U_.uHeart.value.set(0, 0, S.light, 1); groundU.uGrid.value += (this.grid - groundU.uGrid.value) * damp(8, dt);
    this.rig.shake = Math.max(this.rig.shake, this.fx.shake); this.fx.shake = 0; this.rig.update(dt); const cam = this.rig.cam; this.fx.right.setFromMatrixColumn(cam.matrixWorld, 0); this.fx.fwd.set(Math.sin(this.rig.yaw), 0, Math.cos(this.rig.yaw));
    const bgU = (this.bg.material as THREE.ShaderMaterial).uniforms; bgU.uTop.value.copy(this.sky.top); bgU.uAurora.value = this.sky.aurora; bgU.uAsp.value = this.rig.w / this.rig.h; bgU.uOff.value.set((this.rig.x * Math.cos(this.rig.yaw) - this.rig.z * Math.sin(this.rig.yaw)) * 0.006, -(this.rig.x * Math.sin(this.rig.yaw) + this.rig.z * Math.cos(this.rig.yaw)) * 0.004);
    this.presence.begin(this.fx.right, tmpUp.setFromMatrixColumn(cam.matrixWorld, 1)); this.tags.begin(); this.layout(S, dt); this.creatures(S, a, simDt, dt); this.humans(S, a, simDt); this.things(S, a, dt); this.fx.zones(s.zones, simDt || 1e-6); this.ambient(S, dt); this.fx.update(simDt > 0 ? Math.min(simDt, 0.08) : dt * 0.15); this.tags.end(); this.el.end(this.rig.x, this.rig.z, Math.min(simDt, 0.08)); this.lamps(S); this.markers(S, dt);
    const ex = this.rig.extents(); this.flora.cull(this.rig.x, this.rig.z, this.rig.yaw, ex.w, ex.h, this.quality.grass * clamp(1.5 - this.rig.size / 60, 0.45, 1));
    this.drift.update(this.rig.x, this.rig.z, floorAt(clamp(this.rig.x, -HALF, HALF), clamp(this.rig.z, -HALF, HALF)), Math.max(ex.w, ex.h) + 2, dt, this.time, S.raining, this.quality.grass);
    // Shadow frustum follows the view and snaps to its own texels, so edges do not crawl.
    const R = Math.min(46, Math.hypot(ex.w, ex.h * 0.9) + 2), sc = this.sun.shadow.camera; if (Math.abs(sc.right - R) > 0.8) { sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.near = 1; sc.far = 170; sc.updateProjectionMatrix(); } const tx = (sc.right * 2) / this.quality.shadow, d = this.sky.sunDir; tmp.set(this.rig.x, 0, this.rig.z); const sx = new THREE.Vector3(d.z, 0, -d.x).normalize(), sy = new THREE.Vector3().crossVectors(d, sx); const qx = Math.round(tmp.dot(sx) / tx) * tx, qy = Math.round(tmp.dot(sy) / tx) * tx; tmp.copy(sx).multiplyScalar(qx).addScaledVector(sy, qy); this.sun.target.position.copy(tmp); this.sun.position.copy(tmp).addScaledVector(d, 85);
    const ru = (this.rain.material as THREE.ShaderMaterial).uniforms; this.rainA += ((S.raining ? 1 : 0) - this.rainA) * damp(1.2, dt); ru.uA.value = this.rainA; ru.uAsp.value = this.rig.w / this.rig.h; this.rain.visible = this.rainA > 0.02;
    const sm = this.r.shadowMap; sm.autoUpdate = false; sm.needsUpdate = this.frame % this.quality.sun === 0 || this.frame < 4; this.post.draw(this.r, this.scene, cam);
  }

  private creatures(S: Sim, a: number, simDt: number, dt: number) {
    const s = S.s, live = new Set<number>(); let f = 0; U.uFocus.value.forEach((v) => v.set(0, 0, -9999));
    const metal: { x: number; y: number; z: number }[] = s.creatures.some((c) => c.sp === 'storm') ? [...s.decor.filter((d) => d.k === 'lantern').map((d) => { const x = d.cx * 2 + 1.4 - HALF, z = d.cz * 2 + 1 - HALF; return { x, y: floorAt(x, z) + 1.6, z }; }), { x: 0, y: floorAt(0, 0) + 2.6, z: 0 }] : [];
    for (const c of s.creatures) {
      live.add(c.id); let v = this.cs.get(c.id); if (!v) { const cv = new CreatureView(c.sp, c.hue); cv.size = c.size; this.scene.add(cv.root); v = { v: cv, px: c.x, pz: c.z, pa: c.alt, alpha: c.st === 'wild' ? 0 : 1, steps: 0, seen: 0, hop: 0 }; const me = v; cv.onStep = (heavy, side) => this.step(c, me, heavy, side); this.cs.set(c.id, v); }
      const x = v.px + (c.x - v.px) * a, z = v.pz + (c.z - v.pz) * a, alt = v.pa + (c.alt - v.pa) * a, g = floorAt(x, z), y = g + alt; const over = alt < 1 && alt > -0.4 && c.st !== 'held' && S.nav.hop(x, z); v.hop += ((over ? 1.75 : 0) - v.hop) * damp(over ? 13 : 9, Math.min(simDt, 0.08)); const wd = alt < -0.4 ? 0 : waterDepth(x, z), float = (DEF[c.sp].hover ? Math.max(0, wd) : c.sp === 'water' && wd > 0.4 ? wd - 0.42 : 0) + v.hop;
      const al = c.st === 'wild' ? clamp(0.25 + c.trust * 1.1, 0.3, 1) : 1; v.alpha += (al - v.alpha) * damp(2, dt);
      v.v.update({ x, y: y + float, z, yaw: c.yaw, anim: c.anim as Anim, animT: c.animT, mood: c.face as Mood, look: c.look, level: c.level, wet: c.wet, alpha: v.alpha, dissolve: c.dissolve }, Math.max(simDt, 1e-4)); this.carry(v.v, c.carry);
      const H = v.v.def.height * v.v.def.scale * c.size * (1 + c.level * 0.008);
      if (f < FOCI && c.st !== 'held') { tmp.set(x, y + H * 0.5, z).applyMatrix4(this.rig.cam.matrixWorldInverse); if (Math.abs(tmp.x) < this.rig.size * 1.2) U.uFocus.value[f++].copy(tmp); }
      if (c.emote) { const t = clamp(c.emoteT * 4) * (this.title ? 0 : 1); this.tags.emote(c.emote, x, y + H + 0.12 + Math.sin(this.time * 3 + c.id) * 0.04, z, 0.5, t); }
      const m = S.maxHp(c); if (c.st === 'free' && (c.hurtT > 0 || (S.underAttack && c.hp < m * 0.985) || (c.busy === 'rescue' && c.hp < m * 0.98))) this.tags.bar(x, y + H + 0.18, z, 0.5, c.hp / m, 0);
      if (c.st === 'down') { const b = c.act.n ?? 0; if (b > 0) this.tags.bar(x, y + H + 0.5, z, 0.6, b / 5, 1); }
      this.aura(c, x, y, z, H, simDt);
      this.presence.update({ c, v: v.v, x, y: y + float, z, H, dt: Math.min(simDt, 0.08), t: this.time, raining: S.raining, battle: this.battle, fly: Math.hypot(x - this.rig.x, z - this.rig.z) < this.rig.size * 1.25 + 3 && !(this.title && c.st === 'wild'), metal });
    }
    for (const [id, v] of this.cs) if (!live.has(id)) { v.v.dispose(); this.presence.forget(id); this.cs.delete(id); }
  }
  view(id: number) { return this.cs.get(id)?.v; }
  private step(c: Creature, v: CV, heavy: number, side: number) {
    const p = v.v.root.position, w = waterDepth(p.x, p.z); if (Math.hypot(p.x - this.rig.x, p.z - this.rig.z) > this.rig.size * 1.1 || c.alt < -0.4) return; const s = Math.sin(c.yaw), k = Math.cos(c.yaw), x = p.x + k * 0.22 * side, z = p.z - s * 0.22 * side, y = floorAt(x, z) + 0.05;
    if (w > 0.12) { this.fx.burst(4, x, -0.2, z, { sh: SH.drop, c: [0.8, 0.98, 1], s0: 0.08, up: 1.6, g: 9, sp: 0.9, life: 0.4 }); return; }
    if (c.st === 'free' || c.st === 'wild') this.presence.step({ c, x: p.x, z: p.z }, side || (v.steps % 2 ? 1 : -1), v.v.speed); v.steps++; if (U.uWet.value > 0.4 && v.steps % 3 === 0) this.fx.burst(3, x, y, z, { sh: SH.drop, c: [0.8, 0.95, 1], s0: 0.06, up: 1.4, g: 8, sp: 0.8, life: 0.35 }); void heavy;
  }
  private carryG = new Map<string, THREE.BufferGeometry>();
  private carry(v: CreatureView, r: string | null) { const cur = v.carrySlot.userData.r as string | null | undefined; if ((cur ?? null) === r) return; v.carrySlot.userData.r = r; v.carrySlot.clear(); if (!r) return; let g = this.carryG.get(r); if (!g) { const b = new Builder(3); if (r === 'wood') for (const [y, z] of [[0.1, -0.1], [0.1, 0.12], [0.28, 0]] as const) b.tube([[-0.42, y, z], [0.42, y, z]], [0.1, 0.095], '#a87456', { sides: 7, cap: '#f0cfa0' }); else if (r === 'stone') b.rock([0, 0.2, 0], [0.32, 0.27, 0.28], '#c9c4e2', { planes: 10, detail: 2, top: '#f2effc' }); else { for (const [x, y, z] of [[-0.12, 0.12, 0], [0.12, 0.12, 0.03], [0, 0.12, -0.14], [0, 0.28, 0]] as const) b.blob([x, y, z], [0.13, 0.13, 0.13], '#ff5f96', { detail: 2, lump: 0.02, glow: 0.1 }); b.sweep({ spine: [[0.05, 0.38, 0], [0.16, 0.48, 0], [0.3, 0.45, 0]], width: () => 0.09, thick: () => 0.02, color: () => hex('#8fd45a') as [number, number, number], steps: 4 }); } this.carryG.set(r, (g = b.build())); } const m = new THREE.Mesh(g, this.mat); m.castShadow = true; v.carrySlot.add(m); }
  /** Feelings that show from outside, on top of whatever its element is doing (presence.ts). */
  private aura(c: Creature, x: number, y: number, z: number, H: number, dt: number) {
    if (dt <= 0 || Math.hypot(x - this.rig.x, z - this.rig.z) > this.rig.size * 0.9) return; const r = Math.random, hit = (rate: number) => r() < rate * dt, P = this.fx.p, col = hex(DEF[c.sp].color) as [number, number, number];
    if (c.st === 'down') { if (hit(3)) P.add({ x: x + (r() - 0.5) * 0.6, y: y + H, z, vy: 0.2, life: 0.9, s0: 0.12, s1: 0.04, c: [1, 0.9, 0.5], sh: SH.spark, lit: 0, add: 0.4 }); return; } if (c.st === 'caged' || c.st === 'held') return;
    if (c.st === 'wild' && c.trust < 0.3 && hit(2.4)) P.add({ x, y: y + H * 0.6, z, life: 0.9, s0: 0.5, s1: 0.8, c: col, sh: SH.dot, lit: 0, add: 0.9, a: 0.35 });
    if (c.anim === 'love' && hit(4)) P.add({ x: x + (r() - 0.5) * 0.5, y: y + H, z, vy: 0.8, life: 1.1, s0: 0.08, s1: 0.13, c: [1, 0.45, 0.65], sh: SH.heart, sway: 0.3 });
    if (c.anim === 'cheer' && c.act.k === 'cheer' && hit(3)) P.add({ x: x + (r() - 0.5) * 0.7, y: y + H * 0.8, z, vy: 1.6, g: 2, life: 1.2, s0: 0.09, c: ([[1, 0.6, 0.85], [1, 0.85, 0.4], [0.6, 0.9, 1]] as [number, number, number][])[Math.floor(r() * 3)], sh: SH.petal, vr: 5 });
    if (c.charge >= 1 && c.level >= 5 && (c.busy === 'rescue' || this.battle) && hit(7)) P.add({ x: x + (r() - 0.5) * 0.9, y: y + r() * H, z: z + (r() - 0.5) * 0.6, vy: 1.6, life: 0.7, s0: 0.1, s1: 0.02, c: col, sh: SH.spark, lit: 0, add: 0.6 });
  }
  /** Fighting or practising: marks are worth showing. */ fightUp = false; /** The element of whoever is about to move, so the marks it would set off can glow. */ lead: Species | null = null;
  battle = false; private pondM?: THREE.ShaderMaterial;

  private humans(S: Sim, a: number, simDt: number) {
    const s = S.s, live = new Set<number>(); this.battle = S.underAttack;
    for (const h of s.humans) {
      live.add(h.id); let v = this.hs.get(h.id); if (!v) { const hv = new HumanView(h.kind); this.scene.add(hv.root); v = { v: hv, px: h.x, pz: h.z, pa: 0, alpha: h.st === 'guard' ? 1 : 0, seen: 0 }; this.hs.set(h.id, v); }
      const x = v.px + (h.x - v.px) * a, z = v.pz + (h.z - v.pz) * a, body = h.body !== null ? S.phys.get(h.body) : undefined, g = floorAt(x, z); v.alpha += (1 - h.fade - v.alpha) * damp(4, simDt);
      const near = Math.hypot(x - this.rig.x, z - this.rig.z) < this.rig.size * 1.6 + 6; v.v.root.visible = near && v.alpha > 0.02; if (!near) continue;
      v.v.update({ x, y: body ? body.y : g, z, yaw: h.yaw, anim: h.anim as HAnim, animT: h.animT, alpha: v.alpha, quat: body ? { x: body.q[0], y: body.q[1], z: body.q[2], w: body.q[3] } : null }, Math.max(simDt, 1e-4));
      const top = h.kind === 'warden' ? 4.4 : 2.15, y = body ? body.y : g; if (h.kind !== 'straw' && h.st !== 'flee' && h.st !== 'gone' && (h.hp < h.max - 0.5 || h.kind === 'warden') && h.st !== 'leave') this.tags.bar(x, y + top, z, h.kind === 'warden' ? 1.4 : 0.42, h.hp / h.max, h.kind === 'warden' ? 3 : 1);
      const mt = h.st !== 'flee' && h.st !== 'gone' ? h.markT ?? 0 : 0, mb = this.fightUp && mt > 0 && h.mark ? 0.62 : 0; if (mb) { const s0 = h.kind === 'warden' ? 0.42 : 0.29, lit = h.mark !== this.lead && this.lead ? 1 + Math.abs(Math.sin(this.time * 5)) * 0.18 : 1; this.tags.touched(h.mark!, x, y + top + 0.34, z, s0 * lit, mt < 1.6 ? 0.45 + 0.55 * Math.abs(Math.sin(this.time * 9)) : 1); }
      if (h.blind > 0) this.tags.emote('question', x, y + top + 0.1 + mb, z, 0.42, 1); else if (h.nap || h.stun > 0.3) this.tags.emote(h.nap ? 'zzz' : 'dizzy', x, y + top + 0.1 + mb, z, 0.42, 1);
      // What has been done to them stays on them, so you can see what they would react with.
      const sh = this.el.sheets, big = h.kind === 'warden' ? 1.9 : 1, T = this.time + h.id; if (h.burn > 0) for (let i = 0; i < 3; i++) sh.add({ k: SK.flame, x: x + Math.sin(i * 2.1 + h.id) * 0.26 * big, y: y + (0.15 + i * 0.5) * big, z: z + Math.cos(i * 2.1) * 0.2, w: 0.26 * big, h: 0.8 * big * Math.min(1, h.burn * 2), c: [1, 0.88, 0.5], c2: [1, 0.33, 0.15], seed: i * 0.3 + h.id * 0.13, near: 0.5 });
      if (h.wet > 0) for (let i = 0; i < 4; i++) { const f = (T * 0.55 + i * 0.25) % 1, q = i * 1.6 + h.id; sh.add({ k: SK.drop, x: x + Math.cos(q) * 0.42 * big, y: y + (1.6 - f * 1.4) * big, z: z + Math.sin(q) * 0.3 * big, w: 0.085 * big, h: 0.11 * big, c: [0.5, 0.93, 0.98], c2: [0.08, 0.42, 0.66], seed: i * 0.2, near: 0.5, a: Math.min(1, h.wet) * (1 - f * f) }); }
      if (h.stun > 0.05) for (let i = 0; i < 2; i++) sh.add({ k: SK.arc, x: x + (i - 0.5) * 0.5 * big, y: y + 0.1, z, w: 0.22 * big, h: 1.5 * big, c: [1, 0.93, 0.5], seed: i * 0.4 + h.id * 0.1, near: 0.6, rot: (i - 0.5) * 0.3 }); if (h.root > 0.1 && simDt > 0 && Math.random() < simDt * 3) this.el.growth.sprout(Math.random() < 0.5 ? 'clover' : 'bell', x + (Math.random() - 0.5) * 0.8, z + (Math.random() - 0.5) * 0.8, [1, 0.8, 0.95], { life: 3, s: 1.2 });
      if (simDt > 0) { if (h.st === 'flee' && Math.random() < simDt * 5) this.fx.p.add({ x, y: y + 0.1, z, vy: 0.6, life: 0.6, s0: 0.14, s1: 0.4, c: [0.93, 0.87, 0.9], a: 0.6 }); if (h.root > 0.2 && Math.random() < simDt * 3) this.fx.p.add({ x, y: y + 0.2, z, vy: 0.9, life: 0.7, s0: 0.09, c: [0.7, 0.9, 0.4], sh: SH.leaf, vr: 4 }); }
    }
    for (const [id, v] of this.hs) if (!live.has(id)) { v.v.dispose(); this.hs.delete(id); }
  }

  private lap = false;
  /* ---------- what they have built ---------- */
  private layout(S: Sim, dt: number) {
    const s = S.s; if (this.frame % 30 === 1) this.theme = S.theme();
    const hk = `${s.heart.lvl}`; if (hk !== this.heartKey) { this.heartKey = hk; this.heart.clear(); this.mesh(this.geo('hb' + hk, () => heartBase(s.heart.lvl)), this.heart); this.crystal = new THREE.Mesh(this.geo('hc' + hk, () => heartCrystal(s.heart.lvl)), this.crystalMat); this.crystal.castShadow = true; this.heart.add(this.crystal); this.heart.position.y = floorAt(0, 0); }
    if (this.crystal) { const p = s.heart.up; this.crystal.position.y = 0.95 + Math.sin(this.time * 0.9) * 0.09 + p * 0.5; this.crystal.rotation.y = this.time * (0.12 + p * 3); this.crystal.scale.setScalar(1 + Math.sin(this.time * 1.7) * 0.012 + p * 0.35 * Math.abs(Math.sin(this.time * 9))); this.crystalMat.uniforms.uPow.value = (s.heart.hp / s.heart.max) * (1 + p); }
    const wallAt = new Set(s.buildings.filter((b) => b.k === 'wall' || b.k === 'gate').map((b) => `${b.cx},${b.cz}`)), key = s.buildings.map((b) => `${b.id}${b.cx},${b.cz}`).join() + '|' + s.decor.map((d) => d.id).join() + '|' + s.cleared.length; const changed = key !== this.layoutKey; this.layoutKey = key;
    if (changed) { const cells = new Set<string>(); for (const b of s.buildings) if (!b.ring) for (let i = 0; i < BUILDS[b.k].size; i++) for (let j = 0; j < BUILDS[b.k].size; j++) cells.add(`${b.cx + i},${b.cz + j}`); for (const d of s.decor) if (d.k === 'path' || d.k === 'flowers') cells.add(`${d.cx},${d.cz}`); this.flora.mask(s.cleared, (x, z) => cells.has(`${Math.floor((x + HALF) / 2)},${Math.floor((z + HALF) / 2)}`)); }
    if (this.lap) { this.lap = false; this.wall.lapOf(S); } this.wall.update(S, dt, this.time, this.theme, this.fx, this.tags, !this.title && s.phase !== 'night');
    const live = new Set<number>();
    for (const b of s.buildings) {
      if (b.ring) continue; live.add(b.id); const p = S.bPos(b), size = BUILDS[b.k].size, nb = b.k === 'wall' || b.k === 'gate' ? [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([x, z]) => (wallAt.has(`${b.cx + x},${b.cz + z}`) ? 1 : 0)).join('') : '', kk = `${b.k}${b.lvl}${this.theme}${nb}${b.built < 1 ? 's' : ''}`; let v = this.bs.get(b.id);
      if (!v || v.key !== kk) {
        const old = v; v?.g.removeFromParent(); const g = new THREE.Group(); g.position.set(p.x, this.avg(p.x, p.z, size), p.z); this.scene.add(g); const body = this.mesh(this.geo(`${b.k}${b.lvl}${this.theme}`, () => building(b.k, b.lvl, this.theme, b.k === 'wall' ? 'post' : undefined)), g, b.k === 'tower' || b.k === 'shelter' || b.k === 'workshop'); v = { b, g, key: kk, body, open: old?.open ?? 1, pop: old ? 1 : 0, shake: 0, smoke: 0 };
        if (b.k === 'pond') { const w = new THREE.Mesh(this.geo('pondw', pondGeo), (this.pondM ??= pondMat())); w.receiveShadow = true; g.add(w); }
        if (b.k === 'wall') { const arm = this.geo(`arm${b.lvl}${this.theme}`, () => building('wall', b.lvl, this.theme, 'arm')); [[1, 0, 0], [0, 1, -Math.PI / 2]].forEach(([x, z, ry]) => { if (wallAt.has(`${b.cx + x},${b.cz + z}`)) { const gate = s.buildings.find((q) => q.k === 'gate' && q.cx === b.cx + x && q.cz === b.cz + z); const m = this.mesh(arm, g); m.rotation.y = ry; if (gate) m.scale.x = 0.55; } }); [[-1, 0, Math.PI], [0, -1, Math.PI / 2]].forEach(([x, z, ry]) => { if (s.buildings.some((q) => q.k === 'gate' && q.cx === b.cx + x && q.cz === b.cz + z)) { const m = this.mesh(arm, g); m.rotation.y = ry; m.scale.x = 0.55; } }); }
        else if (b.k === 'gate') { const vert = (nb[1] === '1' || nb[3] === '1') && nb[0] !== '1' && nb[2] !== '1'; g.rotation.y = vert ? Math.PI / 2 : nb === '0000' ? (b.rot * Math.PI) / 2 : 0; v.door = new THREE.Group(); const dg = this.geo(`door${b.lvl}`, () => building('gate', b.lvl, 'wild', 'door')); for (const sd of [1, -1]) { const hinge = new THREE.Group(); hinge.position.set(-0.8 * sd, 0, 0); const m = this.mesh(dg, hinge); if (sd < 0) m.rotation.y = Math.PI; v.door.add(hinge); } g.add(v.door); }
        else g.rotation.y = b.k === 'pond' || b.k === 'garden' ? 0 : Math.PI / 4 + b.rot * (Math.PI / 2) * (size > 1 ? 1 : 0); if (size === 2 && b.k !== 'garden' && b.k !== 'pond') g.rotation.y = this.faceHeart(p.x, p.z);
        if (b.built < 1 && b.k !== 'wall') { v.scaf = this.mesh(this.geo('scaf' + size, () => scaffold(size)), g); } this.bs.set(b.id, v);
      }
      v.b = b; v.pop += (1 - v.pop) * damp(6, dt); if (b.hurtT > 0.2) v.shake = 1; v.shake = Math.max(0, v.shake - dt * 4); const w = b.up > 0 ? Math.abs(Math.sin(this.time * 9)) * 0.05 : 0, k = b.built < 1 ? 0.12 + 0.88 * b.built : 1, bounce = 1 + Math.sin(v.pop * Math.PI) * 0.12;
      v.body.scale.set(bounce + w * 0.4, k * (2 - bounce) + w, bounce + w * 0.4); v.g.children.forEach((q) => { if (q !== v!.body && q !== v!.scaf && q !== v!.door && q instanceof THREE.Mesh) q.scale.y = k; }); v.body.position.x = Math.sin(this.time * 60) * 0.05 * v.shake; if (v.door) { v.open += ((b.open ? 1 : 0) - v.open) * damp(7, dt); v.door.children.forEach((h, i) => (h.rotation.y = (i ? 1 : -1) * v!.open * 1.7)); v.door.visible = b.built >= 1; }
      const full = S.bMax(b); if (b.built >= 1 && b.hp < full * 0.97 && (b.hurtT > 0 || S.underAttack || S.s.phase === 'dawn')) this.tags.bar(p.x, v.g.position.y + (b.k === 'wall' ? 1.9 : b.k === 'tower' ? 5.4 : 3.2), p.z, 0.5, b.hp / full, 2); if (b.built < 1) this.tags.bar(p.x, v.g.position.y + (size > 1 ? 2.4 : 1.9), p.z, 0.5, Math.max(0.02, b.built), 0);
      this.building(S, v, dt);
    }
    for (const [id, v] of this.bs) if (!live.has(id)) { v.g.removeFromParent(); this.bs.delete(id); }
    if (changed) { const dl = new Set<number>(); for (const d of s.decor) { dl.add(d.id); if (!this.ds.has(d.id)) this.ds.set(d.id, this.decorMesh(d)); } for (const [id, m] of this.ds) if (!dl.has(id)) { m.removeFromParent(); this.ds.delete(id); } }
    s.nodes.forEach((n, i) => { const f = Math.ceil((n / getValley().nodes[i].max) * 8) / 8; if (this.nodeKey[i] !== f) { this.nodeKey[i] = f; this.flora.setNode(i, f); } });
  }
  private faceHeart(x: number, z: number) { const a = Math.atan2(-x, -z); return Math.round((a - Math.PI / 4) / (Math.PI / 2)) * (Math.PI / 2) + Math.PI / 4 - 0.12; }
  private avg(x: number, z: number, s: number) { let m = 0; for (const [a, b] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) m += floorAt(x + a * s * 0.6, z + b * s * 0.6); return m / 5; }
  private decorMesh(d: Decor) { const x = d.cx * 2 + 1 - HALF, z = d.cz * 2 + 1 - HALF, m = this.mesh(d.k === 'sapling' ? this.geo('sapling' + (d.v % 2), () => decor('sapling', d.v % 2)) : this.geo(d.k + d.v, () => decor(d.k as DecorKind, d.v))); m.position.set(x, floorAt(x, z), z); m.rotation.y = d.k === 'bench' ? Math.atan2(-x, -z) : d.v * 1.57 + (d.k === 'path' ? 0 : 0.3); if (d.k === 'sapling') m.scale.setScalar(1.15); return m; }
  private building(S: Sim, v: BV, dt: number) {
    const b = v.b, s = S.s; if (b.built < 1) return; const p = v.g.position; if (Math.hypot(p.x - this.rig.x, p.z - this.rig.z) > this.rig.size) return; const r = Math.random;
    const busy = b.k === 'workshop' ? s.creatures.some((c) => c.job === b.id && c.st === 'free') : b.k === 'shelter' && s.phase !== 'day'; v.smoke += dt;
    if (busy && v.smoke > 0.42) { v.smoke = 0; const o = b.k === 'workshop' ? new THREE.Vector3(0.95, 3.2, -0.7) : new THREE.Vector3(0, [2.7, 3.2, 3.8][b.lvl - 1], 0); o.applyEuler(v.g.rotation).add(p); this.fx.p.add({ x: o.x, y: o.y, z: o.z, vy: 0.75, life: 3.4, s0: 0.16, s1: 0.75, c: [0.93, 0.88, 0.96], a: 0.5, sway: 0.3, rot: r() * 6, vr: 0.2 }); }
    if (b.k === 'pond' && r() < dt * 1.1) this.fx.ring(p.x + (r() - 0.5) * 2.4, p.z + (r() - 0.5) * 2.4, 0.1, 0.8, 1.6, '#e6fdff', 0.09); if (b.k === 'ward' && !b.cd && r() < dt * 1.6) this.fx.p.add({ x: p.x + (r() - 0.5), y: p.y + r() * 1.5, z: p.z + (r() - 0.5), vy: 0.5, life: 1.4, s0: 0.08, s1: 0.02, c: [0.6, 0.97, 1], sh: SH.spark, lit: 0, add: 0.6 });
    if (b.hp < S.bMax(b) * 0.45 && r() < dt * 3) this.fx.p.add({ x: p.x + (r() - 0.5) * 1.6, y: p.y + 1.2, z: p.z + (r() - 0.5) * 1.6, vy: 1, life: 1.5, s0: 0.2, s1: 0.7, c: [0.45, 0.38, 0.5], a: 0.45, sway: 0.3 });
  }
  private crystalMat = paint({ actor: true, uniforms: { uPow: { value: 1 } }, decl: 'uniform float uPow;', surface: `
    float fr=1.-max(dot(N,normalize((vec4(0.,0.,1.,0.)*viewMatrix).xyz)),0.); float band=smoothstep(.45,.62,texture2D(uTex,vec2(P.y*.16-uTime*.03,atan(P.x,P.z)*.2)).g); float up=clamp((P.y-.6)/3.,0.,1.);
    base=mix(vec3(.74,.30,.84),vec3(1.,.55,.80),clamp(up+N.y*.5+.1,0.,1.)); base=mix(base,vec3(1.,.86,.97),clamp(fr*.5+band*.28,0.,.8)); base=mix(base*vec3(.6,.55,.75),base,clamp(uPow+.15,0.,1.)); glow=(.55+.3*band+.12*sin(uTime*1.7))*clamp(uPow,.25,1.6)/max(uGlow,.55);` });

  /* ---------- loose things ---------- */
  private shotGeo(k: string) { return this.geo('shot-' + k, () => { const b = new Builder(7); if (k === 'fireball') { b.blob([0, 0, 0], [0.2, 0.2, 0.2], '#ffd45a', { detail: 2, lump: 0.1, glow: 1.6 }); } else if (k === 'jet') b.blob([0, 0, 0], [0.17, 0.17, 0.26], '#7fe6f8', { detail: 2, lump: 0.06, glow: 0.5 }); else if (k === 'molten') b.rock([0, 0, 0], [0.26, 0.24, 0.26], '#ff8a3a', { planes: 9, detail: 2, top: '#ffd45a', glow: 1.3 }); else if (k === 'wisp') b.blob([0, 0, 0], [0.2, 0.2, 0.2], '#d4fff2', { detail: 2, lump: 0.15, glow: 1.2 }); else if (k === 'boulder') b.rock([0, 0, 0], [0.46, 0.44, 0.45], '#b9b3d4', { planes: 14, detail: 3, top: '#a8d850', topAmt: 0.8 }); else if (k === 'net') { for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI; b.tube([[Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0], [0, 0, 0.12], [-Math.cos(a) * 0.4, -Math.sin(a) * 0.4, 0]], [0.03, 0.03], '#59e0f0', { sides: 4, glow: 1.4 }); } b.lathe([[0.38, 0], [0.42, 0.02], [0.38, 0.04]], '#e0a743', { sides: 14, wob: 0 }); } else b.tube([[0, 0, -0.34], [0, 0, 0.34]], [0.03, 0.045], '#8ff2ff', { sides: 5, glow: 1.6 }); return b.build(); }); }
  private things(S: Sim, a: number, dt: number) {
    const s = S.s, r = Math.random, live = new Set<number>();
    for (const q of s.shots) {
      live.add(q.id); let v = this.shots.get(q.id); if (!v) { const o = new THREE.Mesh(this.shotGeo(q.k), this.mat); o.castShadow = q.k === 'boulder'; this.scene.add(o); v = { o, px: q.x, py: q.y, pz: q.z, k: q.k, acc: 0 }; this.shots.set(q.id, v); }
      const x = v.px + (q.x - v.px) * a, y = v.py + (q.y - v.py) * a, z = v.pz + (q.z - v.pz) * a; v.o.position.set(x, y, z); const b = q.body !== null ? S.phys.get(q.body) : undefined; if (b) { v.o.quaternion.set(...b.q); if (r() < 0.5 && b.y < floorAt(x, z) + 0.7 && Math.hypot(b.vx, b.vz) > 1) this.fx.p.add({ x, y: floorAt(x, z) + 0.1, z, vy: 0.5, life: 0.6, s0: 0.14, s1: 0.45, c: [0.91, 0.84, 0.87], a: 0.6 }); } else { v.o.lookAt(x + q.vx, y + q.vy, z + q.vz); if (q.k === 'net') v.o.rotateZ(this.time * 8); }
      const T: Record<string, () => void> = { fireball: () => this.fx.p.add({ x, y, z, vx: (r() - 0.5) * 0.7, vz: (r() - 0.5) * 0.7, vy: 0.6, life: 0.38, s0: 0.25, s1: 0.05, c: [1, 0.82, 0.35], c1: [1, 0.3, 0.3], sh: SH.flame, lit: 0, add: 0.3, rot: r() * 6 }), jet: () => this.fx.p.add({ x, y, z, vx: (r() - 0.5), vz: (r() - 0.5), g: 5, life: 0.35, s0: 0.12, s1: 0.03, c: [0.7, 0.96, 1], sh: SH.drop }), molten: () => this.fx.p.add({ x, y, z, vy: 0.3, life: 0.6, s0: 0.16, s1: 0.35, c: [1, 0.6, 0.3], c1: [0.35, 0.2, 0.35], a: 0.7 }), wisp: () => this.fx.p.add({ x, y, z, life: 0.7, s0: 0.22, s1: 0.4, c: [0.86, 1, 0.96], a: 0.5 }) }; v.acc += dt; if (v.acc > 0.028) { v.acc = 0; T[q.k]?.(); } if (q.k === 'fireball' || q.k === 'molten') this.fx.lights.push({ x, y, z, r: 3, c: [0.8, 0.4, 0.15] });
    }
    for (const [id, v] of this.shots) if (!live.has(id)) { v.o.removeFromParent(); this.shots.delete(id); }
    // Dropped supplies.
    const bl = new Set(s.bags.map((b) => b.id)); for (const b of s.bags) { let m = this.bags.get(b.id); if (!m) { m = this.mesh(this.geo('bag', () => { const q = new Builder(4); q.blob([0, 0.24, 0], [0.3, 0.27, 0.27], '#c98f6a', { detail: 2, lump: 0.06 }); q.lathe([[0.08, 0.46], [0.06, 0.52], [0.16, 0.62]], '#e8bf90', { sides: 9, wob: 0.05 }); q.lathe([[0.09, 0.47], [0.1, 0.5], [0.09, 0.53]], '#59e0f0', { sides: 9, wob: 0, glow: 0.6 }); return q.build(); })); m.position.set(b.x, floorAt(b.x, b.z), b.z); m.rotation.y = b.id; this.bags.set(b.id, m); } m.scale.setScalar(1 + Math.sin(this.time * 3 + b.id) * 0.03); } for (const [id, m] of this.bags) if (!bl.has(id)) { m.removeFromParent(); this.bags.delete(id); }
    // Cages: being bound, hauled, on the wagon, at the outpost.
    const cl = new Set<string>(); const cage = (k: string, x: number, z: number, yaw: number, grow: number, lift = 0) => { cl.add(k); let v = this.cages.get(k); if (!v) { v = { o: this.mesh(this.geo('cage', cageGeo)), px: x, pz: z, s: grow }; this.cages.set(k, v); } const X = v.px + (x - v.px) * a, Z = v.pz + (z - v.pz) * a; v.s += (grow - v.s) * damp(8, dt); v.o.position.set(X, floorAt(X, Z) + lift, Z); v.o.rotation.y = yaw; v.o.scale.set(1.05, 1.05 * Math.max(0.05, v.s), 1.05); if (r() < dt * 5 && grow >= 1) this.fx.p.add({ x: X + (r() - 0.5) * 1.6, y: floorAt(X, Z) + lift + r() * 1.7, z: Z + (r() - 0.5) * 1.6, life: 0.4, s0: 0.12, s1: 0.03, c: [0.55, 0.95, 1], sh: SH.spark, lit: 0, add: 0.6 }); return v; };
    for (const g of s.cages) { const w = s.wagons.find((q) => q.cages.includes(g.id)); cage('g' + g.id, g.x, g.z, g.yaw, 1, w ? 0.95 : 0); if (!g.held && !w) this.tags.bar(g.x, floorAt(g.x, g.z) + 2.7, g.z, 0.6, g.hp / g.max, 2); } for (const c of s.creatures) if (c.st === 'down' && (c.act.n ?? 0) > 0) { const v = cage('b' + c.id, c.x, c.z, 0, clamp(c.act.n! / 5) * 0.95); v.px = c.x; v.pz = c.z; }
    for (const [k, v] of this.cages) if (!cl.has(k)) { v.o.removeFromParent(); this.cages.delete(k); }
    while (this.wagons.length < s.wagons.length) { const w = s.wagons[this.wagons.length], g = new THREE.Group(); this.mesh(this.geo('wagon', wagonGeo), g); const wheels = [[-1.1, -1.3], [1.1, -1.3], [-1.1, 1.2], [1.1, 1.2]].map(([x, z]) => { const m = this.mesh(this.geo('wheel', wheelGeo), g); m.position.set(x, 0.56, z); return m; }); this.scene.add(g); this.wagons.push({ g, wheels, px: w.x, pz: w.z }); } while (this.wagons.length > s.wagons.length) this.wagons.pop()!.g.removeFromParent();
    s.wagons.forEach((w, i) => { const v = this.wagons[i], x = v.px + (w.x - v.px) * a, z = v.pz + (w.z - v.pz) * a, d = Math.hypot(x - v.g.position.x, z - v.g.position.z); v.g.visible = !w.out; v.g.position.set(x, floorAt(x, z) + (w.leaving ? Math.abs(Math.sin(this.time * 9)) * 0.03 : 0), z); v.g.rotation.y = w.yaw; for (const q of v.wheels) q.rotation.x += Math.min(d, 0.3) / 0.56; if (w.out) return; if (w.cages.length) this.tags.bar(x, floorAt(x, z) + 3.6, z, 0.9, w.hp / w.max, 2); if (r() < dt * 4) { const X = x + Math.cos(w.yaw) * 0.42 + Math.sin(w.yaw) * 1.3, Z = z - Math.sin(w.yaw) * 0.42 + Math.cos(w.yaw) * 1.3; this.fx.p.add({ x: X, y: floorAt(x, z) + 2.4, z: Z, vy: 0.9, life: 1.6, s0: 0.16, s1: 0.6, c: [0.6, 0.62, 0.8], a: 0.55, sway: 0.3 }); } });
    if (s.ball) { if (!this.ball) { this.ball = this.mesh(this.geo('ball0', () => decor('ball', 0))); this.ballP = { ...s.ball }; } const p = this.ballP; this.ball.position.set(p.x + (s.ball.x - p.x) * a, p.y + (s.ball.y - p.y) * a, p.z + (s.ball.z - p.z) * a); this.ball.quaternion.set(...s.ball.q); } else if (this.ball) { this.ball.removeFromParent(); this.ball = undefined; }
  }

  /* ---------- air ---------- */
  private ambient(S: Sim, dt: number) {
    const s = S.s, r = Math.random, n = U.uNight.value, ex = this.rig.extents(), P = this.fx.p, k = Math.min(1, this.quality.particles / 800); this.amb += S.raining ? dt * (30 + ex.w * 2.2) * k : 0; const spot = () => { const a = (r() * 2 - 1) * ex.w, b = (r() * 2 - 1) * ex.h, c = Math.cos(this.rig.yaw), q = Math.sin(this.rig.yaw); return { x: this.rig.x + a * c + b * q, z: this.rig.z - a * q + b * c }; };
    while (this.amb > 1) {
      this.amb -= 1; const p = spot(); if (Math.hypot(p.x, p.z) > 56) continue; const g = floorAt(p.x, p.z);
      if (S.raining) { P.add({ x: p.x, y: g + 0.06, z: p.z, life: 0.32, s0: 0.03, s1: 0.2, c: [0.85, 0.95, 1], sh: SH.ring, a: 0.6, lit: 0 }); if (r() < 0.5) P.add({ x: p.x, y: g + 0.08, z: p.z, vx: (r() - 0.5) * 0.9, vz: (r() - 0.5) * 0.9, vy: 1.3, g: 7, life: 0.3, s0: 0.03, c: [0.92, 0.98, 1], sh: SH.drop, lit: 0 }); }
    }
    // The Heartlight breathes; the falls smoke; Warm Ground steams; the hollow keeps its mist.
    const near = (x: number, z: number) => Math.hypot(x - this.rig.x, z - this.rig.z) < this.rig.size * 1.1; if (r() < dt * 7 * (0.5 + n)) { const a = r() * TAU, q = 0.6 + r() * 1.6; P.add({ x: Math.cos(a) * q, y: floorAt(0, 0) + 0.4 + r(), z: Math.sin(a) * q, vy: 0.55 + r() * 0.5, life: 2.4, s0: 0.1, s1: 0.02, c: r() < 0.5 ? [1, 0.72, 0.92] : [0.85, 0.72, 1], sh: SH.spark, lit: 0, add: 0.6, sway: 0.25 }); }
    const [fx, fz] = toXZ(12, 33); if (near(fx, fz) && r() < dt * 14) { const q = (r() - 0.5) * 4; const [x, z] = toXZ(12.2 + q, 32.9); P.add({ x, y: -0.1, z, vy: 0.9 + r(), life: 1.5, s0: 0.3, s1: 1, c: [0.94, 1, 1], a: 0.5, sway: 0.2 }); }
    for (const q of POIS) if (near(q.x, q.z)) { if (q.id === 'vents' && r() < dt * 5) P.add({ x: q.x + (r() - 0.5) * 3, y: floorAt(q.x, q.z) + 0.2, z: q.z + (r() - 0.5) * 3, vy: 1.1, life: 2.2, s0: 0.25, s1: 1, c: [1, 0.95, 0.95], a: 0.45, sway: 0.25 }); if (q.id === 'hollow' && r() < dt * 4) P.add({ x: q.x + (r() - 0.5) * 7, y: floorAt(q.x, q.z) + 0.3, z: q.z + (r() - 0.5) * 7, vy: 0.05, life: 4, s0: 0.7, s1: 1.7, c: [0.85, 1, 0.96], a: 0.25, sway: 0.2 }); if (q.id === 'crag' && r() < dt * 0.35) this.fx.event({ e: 'fx', k: 'spark', x: q.x, z: q.z, y: 4.2 }); }
    if (s.weather === 'mist' && s.phase === 'day' && s.t < 60 && r() < dt * 3) { const p = spot(); P.add({ x: p.x, y: floorAt(p.x, p.z) + 0.4, z: p.z, life: 6, s0: 1.2, s1: 2.6, c: [0.95, 0.97, 1], a: 0.16, sway: 0.3 }); }
  }

  private lamps(S: Sim) {
    const s = S.s, k = this.sky.lamp, list: { x: number; y: number; z: number; r: number; c: [number, number, number]; w: number }[] = [], add = (x: number, y: number, z: number, r: number, c: [number, number, number], w = 0) => list.push({ x, y, z, r, c, w: w + Math.hypot(x - this.rig.x, z - this.rig.z) }); const fl = 1 + Math.sin(this.time * 7) * 0.05 + Math.sin(this.time * 11.3) * 0.04;
    add(0, floorAt(0, 0) + 2.2, 0, 7 + s.heart.lvl * 1.6, [0.95 * k, 0.55 * k, 0.88 * k], -30);
    for (const q of this.fx.lights) add(q.x, q.y, q.z, q.r, [q.c[0], q.c[1], q.c[2]].map((v) => v * (0.45 + 0.55 * U.uNight.value)) as [number, number, number], -12);
    if (k > 0.25) {
      for (const d of s.decor) if (d.k === 'lantern') { const x = d.cx * 2 + 1.4 - HALF, z = d.cz * 2 + 1 - HALF; add(x, floorAt(x, z) + 1.5, z, 4.8, [0.4 * k, 0.8 * k, 0.88 * k]); }
      for (const v of this.bs.values()) { if (v.b.built < 1) continue; const p = v.g.position; if (v.b.k === 'shelter') add(p.x + Math.sin(v.g.rotation.y) * 2.2, p.y + 0.9, p.z + Math.cos(v.g.rotation.y) * 2.2, 4.4, [0.95 * k * fl, 0.62 * k, 0.3 * k]); if (v.b.k === 'workshop') add(p.x + Math.sin(v.g.rotation.y) * 2, p.y + 1, p.z + Math.cos(v.g.rotation.y) * 2, 4.4, [1 * k * fl, 0.5 * k, 0.24 * k]); if (v.b.k === 'ward' && !v.b.cd) add(p.x, p.y + 1.4, p.z, 3.6, [0.25 * k, 0.7 * k, 0.8 * k]); }
      for (const c of s.creatures) { const v = this.cs.get(c.id); if (!v || c.st === 'down') continue; const p = v.v.root.position; if (c.sp === 'fire') add(p.x, p.y + 0.9, p.z, 4.2, [1 * k * fl, 0.55 * k, 0.24 * k], -4); if (c.sp === 'magma') add(p.x, p.y + 1.1, p.z, 4.4, [1 * k * fl, 0.42 * k, 0.2 * k], -4); if (c.sp === 'fog') add(p.x, p.y + 0.7, p.z, 3, [0.25 * k, 0.75 * k, 0.55 * k]); if (c.sp === 'storm') add(p.x, p.y + 0.8, p.z, 3, [0.6 * k, 0.55 * k, 0.3 * k]); }
      const [ox, oz] = OUTPOST; add(ox - 9.6, floorAt(ox, oz) + 2.2, oz + 2.6, 6, [0.25 * k, 0.75 * k, 0.9 * k]); add(ox + 3, floorAt(ox, oz) + 1.4, oz - 2, 7, [0.95 * k * fl, 0.55 * k, 0.3 * k]); for (const w of s.wagons) if (!w.out) add(w.x, floorAt(w.x, w.z) + 2, w.z, 5, [0.25 * k, 0.75 * k, 0.9 * k]);
      // Every third raider carries a light.
      for (const h of s.humans) if (h.id % 3 === 0 && h.kind !== 'warden' && h.st !== 'guard' && h.st !== 'gone') add(h.x + Math.cos(h.yaw) * 0.4, floorAt(h.x, h.z) + 1.1, h.z - Math.sin(h.yaw) * 0.4, 3.8, [0.95 * k * fl, 0.55 * k, 0.26 * k], -2);
      const wd = s.humans.find((h) => h.kind === 'warden' && h.st !== 'gone'); if (wd) add(wd.x, floorAt(wd.x, wd.z) + 2.6, wd.z, 6, [0.9 * k, 0.3 * k, 0.75 * k], -8);
      for (const p of POIS) { const c = ({ shrine: [0.9, 0.75, 0.5], vents: [1, 0.45, 0.2], hollow: [0.3, 0.8, 0.65], crag: [0.8, 0.75, 0.35], grove: [0.95, 0.7, 0.55] } as Record<string, number[]>)[p.id]; add(p.x, floorAt(p.x, p.z) + 1.4, p.z, 5.5, c.map((v) => v * k * 0.8) as [number, number, number]); }
    }
    list.sort((a, b) => a.w - b.w); for (let i = 0; i < LAMPS; i++) { const q = list[i]; if (q) { U.uLampP.value[i].set(q.x, q.y, q.z, q.r); U.uLampC.value[i].set(...q.c); } else U.uLampC.value[i].set(0, 0, 0); } U.uLampN.value = Math.min(LAMPS, list.length);
  }

  private markers(S: Sim, dt: number) {
    const s = S.s, c = this.selected ? s.creatures.find((q) => q.id === this.selected) : undefined; this.select.visible = !!c && !this.title; if (c) { const p = this.cs.get(c.id)?.v.root.position; if (p) { shapeRing(this.select, p.x, p.z, 0.72 + DEF[c.sp].mass * 0.13 + Math.sin(this.time * 4) * 0.04, 0.12, 0.09); const u = (this.select.material as THREE.ShaderMaterial).uniforms; u.uC.value.set(...(hex(DEF[c.sp].color) as [number, number, number])).lerp(tmp.set(1, 1, 1), 0.35); } }
    const h = s.focus ? s.humans.find((q) => q.id === s.focus && q.st !== 'flee' && q.st !== 'gone') : undefined; this.focusRing.visible = !!h; if (h) shapeRing(this.focusRing, h.x, h.z, HUMANS[h.kind].radius + 0.5 + Math.sin(this.time * 6) * 0.07, 0.15, 0.1);
    this.aimR.visible = this.aimD.visible = !!this.aim; this.aimF.visible = !!this.aim?.sp; if (this.aim) { const A = this.aim; if (A.sp) { const u = (this.aimF.material as THREE.ShaderMaterial).uniforms; { const q = hex(DEF[A.sp].color); u.uC.value.set(q[0], q[1], q[2]); }; u.uA.value = 0.55 + Math.sin(this.time * 7) * 0.08; shapeRing(this.aimF, A.x, A.z, A.r * 1.12, A.r * 1.12, 0.07); } shapeRing(this.aimR, A.x, A.z, A.r, A.sp ? 0.26 : 0.09, 0.09); shapeRing(this.aimD, this.aim.x, this.aim.z, 0.6 + Math.sin(this.time * 8) * 0.06, 0.16, 0.1); }
    const live = new Set<number>(); if (this.showPosts && !this.title) for (const q of s.creatures) if (q.post && q.st === 'free' && !q.busy) { live.add(q.id); let m = this.posts.get(q.id); if (!m) { m = makeRing(DEF[q.sp].color); this.scene.add(m); this.posts.set(q.id, m); } shapeRing(m, q.post.x, q.post.z, 0.55, 0.1, 0.08); (m.material as THREE.ShaderMaterial).uniforms.uA.value = 0.75; } for (const [id, m] of this.posts) if (!live.has(id)) { m.removeFromParent(); this.posts.delete(id); }
    // Ghost of whatever is being placed.
    const g = this.ghost; this.cells.visible = !!g; if (g) { const n = BUILDS[g.k].size, x = g.cx * 2 + n - HALF, z = g.cz * 2 + n - HALF; g.o.position.x += (x - g.o.position.x) * damp(24, dt); g.o.position.z += (z - g.o.position.z) * damp(24, dt); g.o.position.y = this.avg(x, z, n) + 0.05; this.cells.position.set(x, g.o.position.y + 0.06, z); this.cells.scale.set(n * 2, 1, n * 2); (this.cells.material as THREE.MeshBasicMaterial).color.set(g.ok ? '#8ff0b0' : '#ff6f86'); this.ghostMat.uniforms.uTint.value.set(...(g.ok ? [0.75, 1, 0.85] : [1, 0.35, 0.45]), g.ok ? 0.16 : 0.5); }
    void dt;
  }
  setGhost(k: PlaceKind | null, cx = 32, cz = 32) { if (this.ghost && this.ghost.k !== k) { this.ghost.o.removeFromParent(); this.ghost = null; } if (!k) return; if (!this.ghost) { const o = new THREE.Mesh(isDecor(k) ? this.geo(k + 0, () => decor(k, 0)) : this.geo(`${k}1${this.theme}`, () => building(k as Building['k'], 1, this.theme, k === 'wall' ? 'post' : undefined)), this.ghostMat); const n = BUILDS[k].size; o.position.set(cx * 2 + n - HALF, 0, cz * 2 + n - HALF); if (n === 2 && k !== 'garden') o.rotation.y = this.faceHeart(o.position.x, o.position.z); this.scene.add(o); this.ghost = { k, cx, cz, ok: true, o, rot: 0 }; } this.ghost.cx = cx; this.ghost.cz = cz; if (BUILDS[k].size === 2 && k !== 'garden') this.ghost.o.rotation.y = this.faceHeart(cx * 2 + 2 - HALF, cz * 2 + 2 - HALF); }

  /* ---------- picking ---------- */
  creatureAt(S: Sim, sx: number, sy: number, pad = 0) { let best: Creature | null = null, bd = 1e9; for (const c of S.s.creatures) { const v = this.cs.get(c.id); if (!v || (c.st === 'wild' && c.trust < 0.02)) continue; const p = v.v.root.position, H = v.v.def.height * v.v.def.scale * c.size, q = this.rig.screen(p.x, p.y + H * 0.45, p.z), rad = Math.max(26, (H * 0.62 * this.rig.h) / this.rig.size) + pad, d = Math.hypot(q.x - sx, q.y - sy); if (d < rad && d < bd) { bd = d; best = c; } } return best; }
  humanAt(S: Sim, sx: number, sy: number): Human | null { let best: Human | null = null, bd = 1e9; for (const h of S.s.humans) { if (h.st === 'flee' || h.st === 'gone') continue; const H = h.kind === 'warden' ? 4 : 1.8, q = this.rig.screen(h.x, floorAt(h.x, h.z) + H * 0.5, h.z), d = Math.hypot(q.x - sx, q.y - sy); if (d < Math.max(26, (H * 0.55 * this.rig.h) / this.rig.size) && d < bd) { bd = d; best = h; } } return best; }
  buildingAt(S: Sim, sx: number, sy: number): Building | null { const tall: Partial<Record<string, number>> = { tower: 4, shelter: 2, workshop: 2, ward: 1.6, gate: 1.8 }; let best: Building | null = null, bd = 1e9; for (const b of S.s.buildings) { const p = S.bPos(b), n = BUILDS[b.k].size, h = tall[b.k] ?? 0.8, y = floorAt(p.x, p.z); for (let i = 0; i <= 2; i++) { const q = this.rig.screen(p.x, y + (h * i) / 2, p.z), d = Math.hypot(q.x - sx, q.y - sy); if (d < Math.max(20, (n * 0.95 * this.rig.h) / this.rig.size) && d < bd) { bd = d; best = b; } } } return best; }
  headOf(id: number) { const v = this.cs.get(id); if (!v) return null; const p = v.v.root.position; return this.rig.screen(p.x, p.y + v.v.def.height * v.v.def.scale + 0.3, p.z); }

  /* ---------- portraits ---------- */
  private pics = new Map<string, string>();
  /** Photograph something under neutral light and hand back a data URL. The game's own lighting is put back afterwards. */
  private studio(key: string, size: number, set: (sc: THREE.Scene) => { cam: THREE.OrthographicCamera; half: number; done?: () => void }): string {
    const had = this.pics.get(key); if (had) return had; const vec = [U.uSun, U.uSunCol, U.uShade, U.uRim].map((u) => u.value.clone()), num = [U.uGlow, U.uNight, U.uWet, U.uPx, U.uClear], kv = num.map((u) => u.value as number), hw = U.uHeart.value.w, ms = U.uMist.value.clone(), lamps = U.uLampC.value.map((q) => q.clone()), foc = U.uFocus.value.map((q) => q.clone());
    U.uSun.value.set(0.45, 0.72, 0.55).normalize(); U.uSunCol.value.set(1.06, 1, 0.95); U.uShade.value.set(0.56, 0.5, 0.86); U.uRim.value.set(1, 0.9, 1); U.uGlow.value = 0.55; U.uNight.value = 0; U.uWet.value = 0; U.uHeart.value.w = 0; U.uMist.value.set(9000, 9999, -99, 0); U.uClear.value = 1; U.uLampC.value.forEach((q) => q.set(0, 0, 0)); U.uFocus.value.forEach((q) => q.set(0, 0, -9999));
    const sc = new THREE.Scene(); sc.add(new THREE.DirectionalLight(0xffffff, 1)); const { cam, half, done } = set(sc); U.uPx.value = (half * 2) / size; const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 }), cc = new THREE.Color(); this.r.getClearColor(cc); const ca = this.r.getClearAlpha(), sm = this.r.shadowMap.enabled; this.r.shadowMap.enabled = false; this.r.setClearColor(0x000000, 0); this.r.setRenderTarget(rt); this.r.clear(); this.r.render(sc, cam); const buf = new Uint8Array(size * size * 4); this.r.readRenderTargetPixels(rt, 0, 0, size, size, buf); this.r.setRenderTarget(null); this.r.setClearColor(cc, ca); this.r.shadowMap.enabled = sm; rt.dispose(); done?.();
    [U.uSun, U.uSunCol, U.uShade, U.uRim].forEach((u, i) => u.value.copy(vec[i])); num.forEach((u, i) => (u.value = kv[i])); U.uHeart.value.w = hw; U.uMist.value.copy(ms); U.uLampC.value.forEach((q, i) => q.copy(lamps[i])); U.uFocus.value.forEach((q, i) => q.copy(foc[i]));
    const cv = document.createElement('canvas'); cv.width = cv.height = size; const x = cv.getContext('2d')!, im = x.createImageData(size, size); for (let j = 0; j < size; j++) im.data.set(buf.subarray((size - 1 - j) * size * 4, (size - j) * size * 4), j * size * 4); x.putImageData(im, 0, 0); const url = cv.toDataURL(); this.pics.set(key, url); return url;
  }
  portrait(sp: Species, hue = 0, mood: Mood = 'happy', full = false, size = 168): string {
    hue = Math.round(hue * 4) / 4; return this.studio(`${sp}${hue}${mood}${full}`, size, (sc) => {
      const v = new CreatureView(sp, hue), d = v.def; sc.add(v.root); for (let i = 0; i < 40; i++) v.update({ x: 0, y: 0, z: 0, yaw: 0.32, anim: 'idle', animT: i / 60, mood, look: null, level: 1, wet: 0, alpha: 1, dissolve: 0 }, 1 / 60);
      v.root.updateMatrixWorld(true); const hd = d.bones.head.p, S = d.scale, ry = v.root.position.y; let half = Math.max(0.5, d.height * S * 0.54), y = ry + (hd[1] + 0.1) * S, x = Math.sin(0.32) * hd[2] * S, zc = hd[2] * S * 0.4;
      if (full) { const bx = new THREE.Box3(); v.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) { m.geometry.computeBoundingBox(); bx.union(m.geometry.boundingBox!); } }); const c = bx.getCenter(new THREE.Vector3()), s = bx.getSize(new THREE.Vector3()); const sn = Math.sin(0.32), cs = Math.cos(0.32); half = Math.max(s.y * 0.53 + s.z * 0.08, (s.x * cs + s.z * sn) * 0.52, 0.6) * S; y = ry + c.y * S; x = (c.x * cs + c.z * sn) * S; zc = c.z * S; }
      const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 60); cam.position.set(x, y + 4, 16); cam.lookAt(x, y, zc); return { cam, half, done: () => v.dispose() };
    });
  }
  thumb(k: PlaceKind | 'ring', lvl = 1, size = 168): string {
    return this.studio(`b-${k}${lvl}${this.theme}`, size, (sc) => { const mt = this.low, put = (g: THREE.BufferGeometry, x = 0) => { const m = new THREE.Mesh(g, mt); m.position.x = x; sc.add(m); return m; }; if (k === 'ring') { const n = 7, w = span(n) * 0.985; for (const [i, a] of [[-1, 0.5], [0, 0], [1, -0.5]] as const) { const m = put(ringSection(lvl, n, i + 1, false, i === 0, this.theme)); m.rotation.y = a; m.position.set(i * w * 0.94, 0, -Math.abs(i) * w * 0.24); } } else if (isDecor(k)) put(this.geo(k + (k === 'path' ? 1 : 0), () => decor(k as DecorKind, k === 'path' ? 1 : 0))); else if (k === 'wall') { put(building('wall', lvl, this.theme, 'post'), -1); put(building('wall', lvl, this.theme, 'arm'), -1); put(building('wall', lvl, this.theme, 'post'), 1); } else put(building(k, lvl, this.theme)); if (k === 'pond') sc.add(new THREE.Mesh(pondGeo(), (this.pondM ??= pondMat())));
      const bx = new THREE.Box3().setFromObject(sc), c = bx.getCenter(new THREE.Vector3()), s = bx.getSize(new THREE.Vector3()), half = Math.max(0.5, Math.hypot(s.x, s.z) * 0.37, s.y * 0.52 + s.z * 0.2), cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 80); cam.position.set(c.x + 12, c.y + 15, c.z + 20); cam.lookAt(c); return { cam, half }; });
  }
}
export { DIRS, spawnAt, smooth };
