/** One living elemental on screen: skeleton, springs, face, and the performance that turns simulation states into character. */
import * as THREE from 'three';
import { CREATURES, sculptCreature, type CreatureDef } from './models/creatures';
import { faceMaterial, EXPRESSIONS, type Expression, type Mood } from './face';
import { paint, ink } from './paint';
import type { Species } from '../data/species';
import { clamp, damp, lerp, angDiff, TAU } from '../core/math';

export type Anim =
  | 'idle' | 'sleep' | 'sit' | 'work' | 'dig' | 'cheer' | 'hop' | 'spin' | 'splash' | 'alert' | 'attack' | 'cast' | 'hurt' | 'down' | 'caged'
  | 'pet' | 'love' | 'eat' | 'shake' | 'trip' | 'grumble' | 'peek' | 'polish' | 'wave' | 'float' | 'huddle' | 'bury' | 'grieve' | 'inspect' | 'juggle';

type Ch = 'y' | 'pz' | 'rx' | 'ry' | 'rz' | 'sq' | 'hx' | 'hy' | 'hz' | 'ear' | 'fl' | 'fr' | 'bl' | 'br' | 'flz' | 'frz' | 'blz' | 'brz' | 'jaw';
const CH: Ch[] = ['y', 'pz', 'rx', 'ry', 'rz', 'sq', 'hx', 'hy', 'hz', 'ear', 'fl', 'fr', 'bl', 'br', 'flz', 'frz', 'blz', 'brz', 'jaw'];
type Pose = Record<Ch, number>;
const zero = (): Pose => Object.fromEntries(CH.map((c) => [c, 0])) as Pose;

interface Gait { rate: number; hop: number; stride: number; roll: number; heavy: number; lean: number }
const GAIT: Record<Species, Gait> = {
  fire: { rate: 2.3, hop: 0.13, stride: 0.15, roll: 0.06, heavy: 0.2, lean: 0.12 },
  water: { rate: 1.7, hop: 0.2, stride: 0.13, roll: 0.03, heavy: 0.55, lean: 0.06 },
  earth: { rate: 1.25, hop: 0.045, stride: 0.2, roll: 0.09, heavy: 1, lean: 0.06 },
  wind: { rate: 1, hop: 0, stride: 0, roll: 0.05, heavy: 0, lean: 0.34 },
  nature: { rate: 1.9, hop: 0.05, stride: 0.12, roll: 0.12, heavy: 0.25, lean: 0.03 },
  fog: { rate: 0.8, hop: 0, stride: 0, roll: 0.03, heavy: 0, lean: 0.2 },
  storm: { rate: 2.0, hop: 0.07, stride: 0.15, roll: 0.05, heavy: 0.35, lean: 0.05 },
  magma: { rate: 1.1, hop: 0.035, stride: 0.2, roll: 0.08, heavy: 1, lean: 0.05 },
};

interface Spring { bone: THREE.Bone; ax: number; az: number; vx: number; vz: number; k: number; d: number; amp: number; idle: number; rate: number; i: number }

const bodyMats = new Map<string, THREE.Material>();

export interface CreatureInput {
  x: number; y: number; z: number; yaw: number;
  anim: Anim; animT: number; mood: Mood;
  look?: { x: number; z: number } | null;
  level: number; wet: number; alpha: number; dissolve: number;
}

export class CreatureView {
  root = new THREE.Group();
  bones: Record<string, THREE.Bone> = {};
  rest: Record<string, THREE.Vector3> = {};
  def: CreatureDef;
  mesh: THREE.SkinnedMesh; line: THREE.SkinnedMesh; face: THREE.Mesh;
  private mat: THREE.ShaderMaterial; private lineMat: THREE.ShaderMaterial; faceMat: THREE.ShaderMaterial;
  private springs: Spring[] = [];
  private pose = zero(); private ex: Expression = { ...EXPRESSIONS.neutral };
  private phase = Math.random() * 10; private t = Math.random() * 50;
  private vel = new THREE.Vector3(); private last = new THREE.Vector3(); private acc = new THREE.Vector3();
  private sq = 0; private sqv = 0; private blink = 2; private flash = 0; private yaw = 0; private turn = 0; private lookX = 0; private lookY = 0; private first = true;
  private airborne = false; private stepSide = 0;
  onStep?: (heavy: number, side: number) => void;
  speed = 0;
  /** Extra uniform scale: individuals differ, and grow as they mature. */ size = 1;
  carrySlot = new THREE.Group();

  constructor(public species: Species, hue = 0, own = false) {
    const def = (this.def = CREATURES[species]), s = sculptCreature(species);
    const list: THREE.Bone[] = [];
    const root = new THREE.Bone(); root.name = 'root'; list.push(root); this.bones.root = root;
    for (const n of s.boneNames.slice(1)) {
      const d = def.bones[n], b = new THREE.Bone(); b.name = n;
      const pp = d.parent ? def.bones[d.parent].p : [0, 0, 0];
      b.position.set(d.p[0] - pp[0], d.p[1] - pp[1], d.p[2] - pp[2]);
      this.rest[n] = b.position.clone();
      (d.parent ? this.bones[d.parent] : root).add(b);
      this.bones[n] = b; list.push(b);
    }
    this.root.add(root);
    this.root.updateMatrixWorld(true);
    const skel = new THREE.Skeleton(list);
    void own; void bodyMats;
    this.mat = paint({ actor: true });
    if (hue) { this.mat.uniforms.uTint.value.set(hue > 0 ? 1 : 0.55, 0.62, hue > 0 ? 0.55 : 1, Math.abs(hue) * 0.16); }
    this.lineMat = ink(1.7);
    this.mesh = new THREE.SkinnedMesh(s.geo, this.mat); this.mesh.bind(skel, new THREE.Matrix4());
    this.line = new THREE.SkinnedMesh(s.geo, this.lineMat); this.line.bind(skel, new THREE.Matrix4());
    for (const m of [this.mesh, this.line]) { m.frustumCulled = false; this.root.add(m); }
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.faceMat = faceMaterial(def.face);
    this.face = new THREE.Mesh(s.face, this.faceMat); this.face.renderOrder = 2; this.face.frustumCulled = false;
    const fb = def.bones[def.face.bone].p;
    this.face.position.set(0, 0, 0);
    const holder = new THREE.Group(); holder.position.set(0, 0, 0);
    // The face sheet was sculpted in model space, so undo the bone's rest offset.
    this.face.position.set(-fb[0], -fb[1], -fb[2]); holder.add(this.face); this.bones[def.face.bone].add(holder);
    this.carrySlot.position.set(0, def.height * 0.92, 0.05); (this.bones.head ?? this.bones.body).add(this.carrySlot);
    this.carrySlot.position.sub(new THREE.Vector3(...def.bones.head.p));
    for (const c of def.chains) c.bones.forEach((n, i) => this.springs.push({ bone: this.bones[n], ax: 0, az: 0, vx: 0, vz: 0, k: c.k * (1 - i * 0.12), d: c.d, amp: c.amp * (1 + i * 0.35), idle: c.idle ?? 0, rate: c.idleRate ?? 1, i }));
  }

  poke(v: number) { this.sqv += v; }
  hit() { this.flash = 1; this.sqv -= 3; }

  update(inp: CreatureInput, dt: number) {
    const d = this.def, g = GAIT[this.species];
    this.t += dt;
    if (this.first) { this.first = false; this.last.set(inp.x, inp.y, inp.z); this.yaw = inp.yaw; }
    // Motion, in local space, drives the springs.
    const nv = new THREE.Vector3((inp.x - this.last.x) / Math.max(dt, 1e-3), 0, (inp.z - this.last.z) / Math.max(dt, 1e-3));
    if (nv.length() > 30) nv.set(0, 0, 0);
    this.acc.copy(nv).sub(this.vel).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 40);
    this.vel.lerp(nv, damp(12, dt)); this.last.set(inp.x, inp.y, inp.z);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    const dy = angDiff(this.yaw, inp.yaw); this.turn = lerp(this.turn, dy * 6, damp(10, dt)); this.yaw += dy * damp(9, dt);
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const axl = this.acc.x * c - this.acc.z * s, azl = this.acc.x * s + this.acc.z * c;

    const p = zero(), ex = { ...EXPRESSIONS[inp.mood] };
    const moving = this.speed > 0.35 && !['down', 'caged', 'sleep'].includes(inp.anim);
    const hoverer = d.hover > 0;
    this.act(inp.anim, inp.animT, p, ex);
    if (moving) {
      const f = clamp(this.speed / 3, 0.35, 1.6);
      this.phase += dt * g.rate * (0.55 + f * 0.6);
      const ph = this.phase * TAU;
      if (!hoverer) {
        const hop = Math.abs(Math.sin(ph));
        p.y += hop * g.hop * f; p.rz += Math.sin(ph) * g.roll; p.rx += g.lean * f;
        p.sq += (hop - 0.5) * 0.12 * g.heavy;
        const lift = (o: number) => Math.max(0, Math.sin(ph + o)) * g.stride * 0.8, sw = (o: number) => -Math.cos(ph + o) * g.stride * f;
        p.fl += lift(0); p.br += lift(0.3); p.fr += lift(Math.PI); p.bl += lift(Math.PI + 0.3);
        p.flz += sw(0); p.brz += sw(0.3); p.frz += sw(Math.PI); p.blz += sw(Math.PI + 0.3);
        const side = Math.sin(ph) > 0 ? 1 : -1;
        if (side !== this.stepSide) { this.stepSide = side; this.onStep?.(g.heavy, side); if (g.heavy > 0.5) this.sqv -= 0.9 * g.heavy; }
      } else { p.rx += g.lean * Math.min(1, this.speed / 4); p.rz += clamp(-this.turn * 0.35, -0.5, 0.5); }
    }
    if (hoverer && inp.anim !== 'down' && inp.anim !== 'sleep') p.y += d.hover * 0.35 + Math.sin(this.t * 1.9) * 0.07;
    if ((inp.anim === 'down' || inp.anim === 'sleep') && hoverer) p.y -= d.hover * (inp.anim === 'down' ? 1.5 : 0.9);

    const kk = damp(inp.anim === 'attack' || inp.anim === 'hurt' ? 26 : 13, dt);
    for (const ch of CH) this.pose[ch] += (p[ch] - this.pose[ch]) * kk;
    const q = this.pose;

    // Squash spring: volume-preserving wobble.
    this.sqv += (-this.sq * 160 - this.sqv * (this.species === 'water' ? 6 : 13)) * dt; this.sq += this.sqv * dt; this.sq = clamp(this.sq, -0.35, 0.35);
    const breathe = Math.sin(this.t * (inp.anim === 'sleep' ? 1.35 : 2.2)) * (inp.anim === 'sleep' ? 0.035 : 0.015);
    const sq = clamp(q.sq + this.sq + breathe, -0.45, 0.4), sy = 1 + sq, sx = 1 / Math.sqrt(sy);
    const shear = this.species === 'water' ? clamp(-azl * 0.006, -0.16, 0.16) : 0;

    const mature = 1 + Math.min(inp.level, 25) * 0.008, sc = d.scale * this.size * mature;
    this.root.position.set(inp.x, inp.y + Math.max(q.y, -0.4) * d.scale, inp.z);
    this.root.rotation.set(0, this.yaw, 0); this.root.scale.setScalar(sc);
    const B = this.bones, R = this.rest;
    B.body.position.copy(R.body); B.body.position.z += q.pz; B.body.position.y += q.sq * R.body.y * 0.7;
    B.body.rotation.set(q.rx + shear, q.ry, q.rz); B.body.scale.set(sx, sy, sx);
    const lk = this.lookAt(inp, dt);
    B.head.rotation.set(q.hx - lk.y * 0.25, q.hy + lk.x * 0.55, q.hz);
    if (B.jaw) B.jaw.rotation.x = q.jaw * 0.5 + (this.species === 'magma' ? 0.04 + Math.sin(this.t * 2.2) * 0.02 : 0);
    const foot = (n: string, l: number, z: number) => { const b = B[n]; if (!b) return; b.position.copy(R[n]); b.position.y += l; b.position.z += z; b.rotation.x = -l * 1.6; };
    foot('flL', q.fl, q.flz); foot('flR', q.fr, q.frz); foot('blL', q.bl, q.blz); foot('blR', q.br, q.brz);

    // Follow-through.
    const w = this.t;
    for (const sp of this.springs) {
      const tx = clamp(-azl * 0.022 - this.speed * 0.05, -1, 1) * sp.amp + Math.sin(w * sp.rate + sp.i * 0.9 + this.phase * 0.1) * sp.idle - q.y * 0.9 * sp.amp;
      const tz = clamp(axl * 0.02 + this.turn * 0.12, -1, 1) * sp.amp + Math.cos(w * sp.rate * 0.83 + sp.i * 0.7) * sp.idle * 0.8;
      sp.vx += ((tx - sp.ax) * sp.k - sp.vx * sp.d) * dt; sp.vz += ((tz - sp.az) * sp.k - sp.vz * sp.d) * dt;
      sp.ax = clamp(sp.ax + sp.vx * dt, -1.3, 1.3); sp.az = clamp(sp.az + sp.vz * dt, -1.3, 1.3);
      const n = sp.bone.name, L = n.endsWith('L') ? 1 : n.endsWith('R') ? -1 : 0;
      const isEar = /^(ear|w1|w2|g1|a1|a2)/.test(n);
      sp.bone.rotation.set(sp.ax * 0.8, 0, sp.az + (isEar ? -L * q.ear * 0.7 : 0));
      if (hoverer && /^w[12]/.test(n)) sp.bone.rotation.z += L * Math.sin(w * (4 + Math.min(this.speed, 5) * 1.3) - sp.i * 0.8) * (0.1 + Math.min(this.speed, 5) * 0.045);
    }

    this.updateFace(inp, ex, dt);
    this.flash = Math.max(0, this.flash - dt * 5);
    this.mat.uniforms.uFlash.value = this.flash * 0.8;
    const fade = inp.alpha, own = inp.anim === 'down' ? 0.25 : inp.anim === 'caged' ? 0.5 : inp.anim === 'cast' ? 1.9 : 1 + Math.min(inp.level, 20) * 0.02;
    this.mat.uniforms.uOwnGlow.value += (own - this.mat.uniforms.uOwnGlow.value) * damp(5, dt);
    this.mat.uniforms.uFade.value = this.lineMat.uniforms.uFade.value = this.faceMat.uniforms.uFade.value = fade;
    const dis = this.species === 'fog' ? clamp(0.18 + this.speed * 0.035 + inp.dissolve, 0, 0.62) * (inp.anim === 'down' ? 1.4 : 1) * smoothMove(this.speed) + inp.dissolve : inp.dissolve;
    this.mat.uniforms.uDissolve.value = this.lineMat.uniforms.uDissolve.value = this.faceMat.uniforms.uDissolve.value = dis;
  }

  private lookAt(inp: CreatureInput, dt: number) {
    let tx = 0, ty = 0;
    if (inp.look) { const a = angDiff(this.yaw, Math.atan2(inp.look.x - inp.x, inp.look.z - inp.z)); if (Math.abs(a) < 2.1) tx = clamp(a / 1.1, -1, 1); }
    else if (inp.anim === 'idle' || inp.anim === 'sit') { const n = Math.sin(this.t * 0.37 + this.phase) + Math.sin(this.t * 0.81 + this.phase * 2); tx = Math.abs(n) > 0.9 ? Math.sign(n) * 0.7 : 0; ty = Math.sin(this.t * 0.29) > 0.75 ? 0.5 : 0; }
    this.lookX += (tx - this.lookX) * damp(6, dt); this.lookY += (ty - this.lookY) * damp(6, dt);
    return { x: this.lookX, y: this.lookY };
  }

  private updateFace(inp: CreatureInput, ex: Expression, dt: number) {
    const f = this.def.face, k = damp(11, dt);
    for (const key of Object.keys(ex) as (keyof Expression)[]) this.ex[key] += (ex[key] - this.ex[key]) * k;
    this.blink -= dt; if (this.blink < -0.13) this.blink = 1.6 + Math.random() * 4;
    const e = this.ex, bl = this.blink < 0 && e.open > 0.3 ? Math.abs(this.blink + 0.065) / 0.065 : 1;
    const u = this.faceMat.uniforms;
    u.uB.value.set(clamp(e.open * f.lid * bl, 0, 1.3), e.squint, (f.tilt * (e.tilt < 0 ? 0.3 : 1) + e.tilt), f.pupil * e.pupil);
    u.uL.value.set(this.lookX * 0.9, this.lookY * 0.8, bl < 0.5 && e.open > 0.3 ? -0.35 : e.arc, 0);
    if (!f.noMouth) u.uM.value.set(f.mouthY, f.mouthW * (1 + e.gape * 0.35), clamp(f.mouth * 0.7 + e.curve, -1, 1.3), e.gape);
    u.uX.value.set(Math.max(e.blush, f.blushAmt ?? 0), e.tear, f.brow ?? 0, e.brow);
    u.uA.value.set(f.spacing, f.y, f.w, f.h * (e.open > 1 ? 1 + (e.open - 1) * 0.5 : 1));
    u.uDim.value += ((inp.anim === 'down' ? 0.5 : 0) - u.uDim.value) * k;
  }

  /** The performance. `t` is seconds since this action began. */
  private act(a: Anim, t: number, p: Pose, ex: Expression) {
    const w = this.t, s = Math.sin, sp = this.species;
    const land = (cond: boolean) => { if (cond && this.airborne) { this.airborne = false; this.sqv -= 2.4; this.onStep?.(GAIT[sp].heavy + 0.4, 0); } else if (!cond) this.airborne = true; };
    switch (a) {
      case 'idle': p.rz = s(w * 0.8) * 0.02; p.hz = s(w * 0.6 + 1) * 0.04; break;
      case 'sleep': p.sq = -0.2; p.hx = 0.24; p.hz = 0.13; p.ear = 0.9; p.y = -0.03; break;
      case 'sit': p.sq = -0.09; p.rx = -0.14; p.hx = 0.06; p.hz = s(w * 0.7) * 0.05; p.fl = p.fr = 0.03; p.flz = p.frz = 0.1; break;
      case 'work': { const c = (w * 1.5) % 1, up = c < 0.6 ? c / 0.6 : 1 - (c - 0.6) / 0.4; p.y = up * 0.1; p.rx = -up * 0.3 + (c > 0.62 && c < 0.85 ? 0.42 : 0); p.sq = up * 0.13 - (c > 0.65 && c < 0.85 ? 0.12 : 0); p.fl = p.fr = up * 0.32; p.flz = p.frz = 0.08; break; }
      case 'dig': { const c = s(w * 11); p.rx = 0.3; p.fl = Math.max(0, c) * 0.14; p.fr = Math.max(0, -c) * 0.14; p.flz = c * 0.12; p.frz = -c * 0.12; p.rz = c * 0.05; p.hx = 0.2; break; }
      case 'cheer': { const c = (w * 1.7 + this.phase) % 1, h = Math.sin(Math.min(1, c / 0.7) * Math.PI); land(c > 0.7); p.y = h * 0.42; p.sq = c > 0.72 ? -0.14 : h * 0.12; p.ry = s(w * 2.2) * 0.35; p.ear = -0.7; p.fl = p.fr = h * 0.16; break; }
      case 'hop': { const c = (t * 1.9) % 1, h = Math.sin(Math.min(1, c / 0.72) * Math.PI); land(c > 0.72); p.y = h * 0.34; p.sq = c > 0.74 ? -0.16 : h * 0.1; p.ear = -0.5 * h; break; }
      case 'spin': p.ry = (t * 9) % TAU; p.y = Math.abs(s(t * 6)) * 0.2; p.sq = 0.08; break;
      case 'splash': { const c = Math.min(1, t / 0.9); p.rx = c < 0.4 ? -0.35 * (c / 0.4) : 0.45 * (1 - (c - 0.4) / 0.6); p.y = Math.sin(c * Math.PI) * 0.4; p.sq = c > 0.75 ? -0.2 : 0.1; p.fl = p.fr = c < 0.5 ? 0.3 : 0; break; }
      case 'alert': p.sq = 0.13; p.y = t < 0.25 ? Math.sin((t / 0.25) * Math.PI) * 0.22 : 0; p.hx = -0.12; p.ear = -0.9; break;
      case 'attack': { const c = Math.min(1, t / 0.5); if (c < 0.42) { p.rx = -0.4; p.sq = -0.12; p.pz = -0.14; p.fl = p.fr = 0.2; } else { p.rx = 0.36 * (1 - (c - 0.42) / 0.58); p.sq = 0.14 * (1 - c); p.pz = 0.26 * (1 - (c - 0.42) / 0.58); } p.jaw = c > 0.35 && c < 0.8 ? 1 : 0; ex.gape = Math.max(ex.gape, c > 0.35 && c < 0.85 ? 0.9 : 0); break; }
      case 'cast': { const c = Math.min(1, t / 1.1); if (c < 0.6) { p.sq = -0.22 * (c / 0.6); p.rx = 0.12; p.ear = 0.6; p.rz = s(w * 40) * 0.02; } else { p.sq = 0.24; p.y = Math.sin(((c - 0.6) / 0.4) * Math.PI) * 0.55; p.ear = -1; p.rx = -0.25; p.fl = p.fr = 0.28; } p.jaw = c > 0.6 ? 1.2 : 0; ex.gape = c > 0.6 ? 1 : 0; break; }
      case 'hurt': p.rx = -0.32; p.pz = -0.14; p.sq = -0.12; p.rz = s(t * 30) * 0.1; break;
      case 'down': p.rz = GAIT[sp].hop || GAIT[sp].stride ? 0.5 : 0.25; p.sq = -0.26; p.y = -0.1; p.hx = 0.34; p.ear = 1.1; p.fl = 0.05; p.blz = -0.1; break;
      case 'caged': p.sq = -0.16 + s(w * 23) * 0.006; p.hx = 0.22; p.ear = 1; p.rz = s(w * 1.1) * 0.03; if ((w + this.phase) % 5 < 0.6) { p.pz = s(w * 26) * 0.08; p.rx = 0.1; } break;
      case 'pet': p.rx = 0.08; p.hz = s(w * 5) * 0.16; p.sq = -0.06 + s(w * 5) * 0.04; p.ear = 0.5; p.hx = -0.16; break;
      case 'love': p.y = Math.abs(s(w * 5)) * 0.12; p.hz = s(w * 5) * 0.12; p.sq = s(w * 10) * 0.05; break;
      case 'eat': p.hx = 0.32 + s(w * 9) * 0.1; p.rx = 0.1; ex.gape = 0.35 + 0.35 * s(w * 9); p.jaw = 0.4 + 0.4 * s(w * 9); break;
      case 'shake': p.ry = s(w * 26) * 0.3; p.hz = s(w * 26 + 1) * 0.26; p.sq = -0.05; break;
      case 'trip': { const c = Math.min(1, t / 1.2); p.rx = c < 0.25 ? c * 4.6 : c < 0.7 ? 1.05 : 1.05 * (1 - (c - 0.7) / 0.3); p.y = c < 0.2 ? 0.12 : c < 0.7 ? -0.08 : 0; p.fl = p.fr = c < 0.6 ? 0.2 : 0; break; }
      case 'grumble': p.hz = s(w * 1.4) * 0.05; p.sq = -0.06; p.ry = 0.14; p.fr = Math.max(0, s(w * 8)) * 0.07; p.hx = 0.1; break;
      case 'peek': { const c = (w * 0.35) % 1; p.rz = c < 0.6 ? 0.24 : -0.02; p.sq = c < 0.6 ? 0.05 : -0.18; p.hz = c < 0.6 ? 0.16 : 0; break; }
      case 'polish': p.hz = 0.24; p.hy = s(w * 6) * 0.16; p.fl = 0.26 + s(w * 9) * 0.07; p.flz = 0.14; break;
      case 'wave': p.rx = -0.2; p.fl = 0.42 + s(w * 12) * 0.1; p.flz = 0.16; p.hz = 0.12; break;
      case 'float': p.y = 0.05 + s(w * 1.2) * 0.06; p.rx = -0.5; p.sq = -0.1; p.rz = s(w * 0.9) * 0.1; p.fl = p.fr = 0.1; break;
      case 'huddle': p.sq = -0.15 + s(w * 17) * 0.008; p.hx = 0.16; p.ear = 0.8; break;
      case 'bury': p.y = -0.45; p.ear = -0.3; break;
      case 'grieve': p.hx = 0.34; p.sq = -0.13; p.ear = 1.1; p.rz = s(w * 0.8) * 0.03; break;
      case 'juggle': p.rx = -0.28; p.hx = -0.3; p.sq = 0.06 + s(w * 5) * 0.03; p.fl = 0.34 + s(w * 5) * 0.14; p.fr = 0.34 - s(w * 5) * 0.14; p.rz = s(w * 2.5) * 0.06; break;
      case 'inspect': p.rx = 0.2; p.hz = s(w * 1.6) * 0.24; p.pz = 0.1 + s(w * 2.3) * 0.04; p.ear = -0.4; break;
    }
  }

  dispose() { this.mat.dispose(); this.lineMat.dispose(); this.faceMat.dispose(); this.root.removeFromParent(); }
}

const smoothMove = (s: number) => clamp(0.35 + s * 0.25);
