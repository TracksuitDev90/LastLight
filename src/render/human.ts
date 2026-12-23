import * as THREE from 'three';
import { HBONES, HNAMES, humanGeo } from './models/humans';
import { paint, ink } from './paint';
import type { HumanKind } from '../data/humans';
import { clamp, damp, angDiff, TAU } from '../core/math';

export type HAnim = 'idle' | 'attack' | 'shoot' | 'build' | 'pull' | 'flee' | 'stun' | 'look' | 'tumble' | 'cheer' | 'cast' | 'sit' | 'hop';
const geos = new Map<HumanKind, THREE.BufferGeometry>();
const CH = ['y', 'rx', 'ry', 'rz', 'hx', 'hy', 'aLx', 'aLz', 'aRx', 'aRz', 'lL', 'lR', 'px'] as const;
type Pose = Record<(typeof CH)[number], number>;

export interface HumanInput { x: number; y: number; z: number; yaw: number; anim: HAnim; animT: number; alpha: number; quat?: { x: number; y: number; z: number; w: number } | null }

export class HumanView {
  root = new THREE.Group(); private pivot = new THREE.Group(); bones: Record<string, THREE.Bone> = {}; rest: Record<string, THREE.Vector3> = {};
  mat: THREE.ShaderMaterial; line: THREE.ShaderMaterial;
  private pose = Object.fromEntries(CH.map((c) => [c, 0])) as Pose; private t = Math.random() * 20; private phase = 0; private last = new THREE.Vector3(); private yaw = 0; private first = true; private flash = 0; private cape = 0; private capeV = 0; speed = 0;
  scale: number;
  constructor(public kind: HumanKind) {
    let g = geos.get(kind); if (!g) geos.set(kind, (g = humanGeo(kind)));
    const list: THREE.Bone[] = [new THREE.Bone()]; this.bones.root = list[0];
    for (const n of HNAMES.slice(1)) { const d = HBONES[n], b = new THREE.Bone(), pp = d.parent ? HBONES[d.parent].p : [0, 0, 0]; b.name = n; b.position.set(d.p[0] - pp[0], d.p[1] - pp[1], d.p[2] - pp[2]); this.rest[n] = b.position.clone(); this.bones[d.parent ?? 'root'].add(b); this.bones[n] = b; list.push(b); }
    this.scale = kind === 'warden' ? 2.15 : kind === 'cager' ? 1.2 : kind === 'shield' ? 1.12 : kind === 'scout' ? 0.95 : 1.02;
    this.pivot.add(list[0]); this.root.add(this.pivot); this.root.updateMatrixWorld(true);
    const sk = new THREE.Skeleton(list); this.mat = paint({ actor: true }); this.mat.uniforms.uEdge.value.set(1, 0.62, 0.34, 1); this.line = ink(1.5);
    for (const m of [new THREE.SkinnedMesh(g, this.mat), new THREE.SkinnedMesh(g, this.line)]) { m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; if (m.material === this.mat) { m.castShadow = m.receiveShadow = true; } this.pivot.add(m); }
  }
  hit() { this.flash = 1; }
  update(i: HumanInput, dt: number) {
    this.t += dt; if (this.first) { this.first = false; this.last.set(i.x, i.y, i.z); this.yaw = i.yaw; }
    const v = Math.hypot(i.x - this.last.x, i.z - this.last.z) / Math.max(dt, 1e-3); this.last.set(i.x, i.y, i.z); this.speed += ((v > 20 ? 0 : v) - this.speed) * damp(12, dt);
    this.yaw += angDiff(this.yaw, i.yaw) * damp(9, dt);
    const p = Object.fromEntries(CH.map((c) => [c, 0])) as Pose, w = this.t, s = Math.sin, big = this.kind === 'warden';
    const sp = this.speed / this.scale; if (sp > 0.2 && i.anim !== 'tumble') { this.phase += dt * (1.1 + sp * 0.55) * (big ? 0.75 : 1); const ph = this.phase * TAU, a = clamp(sp / 2.4, 0.4, 1.2); p.lL = s(ph) * 0.62 * a; p.lR = -p.lL; p.aLx = -s(ph) * 0.4 * a; p.aRx = s(ph) * 0.4 * a; p.y = Math.abs(s(ph)) * 0.05; p.ry = s(ph) * 0.09; p.rx = 0.1 * a; } else p.y = s(w * 2) * 0.008;
    if (this.kind === 'shield') { p.aLx = -0.45; p.aLz = -0.15; } if (this.kind === 'hunter') { p.aRx = -0.35; p.aLx = -0.6; p.aLz = -0.35; }
    const t = i.animT;
    switch (i.anim) {
      case 'hop': p.y = Math.abs(s(w * 11)) * 0.16; p.lL = p.lR = p.aLx = p.aRx = p.ry = p.rx = 0; p.rz = s(w * 11) * 0.08; break;
      case 'attack': { const c = clamp(t / 0.55); p.aRx = c < 0.45 ? -2.5 * (c / 0.45) : -2.5 + 3.3 * ((c - 0.45) / 0.3); if (c > 0.75) p.aRx = 0.8 * (1 - (c - 0.75) / 0.25); p.rx = c < 0.45 ? -0.16 : 0.24; p.ry = c < 0.45 ? 0.3 : -0.3; break; }
      case 'shoot': p.aRx = -1.35; p.aLx = -1.35; p.aLz = -0.4; p.hx = 0.05; p.rx = t < 0.18 ? -0.16 : 0; break;
      case 'build': p.rx = 0.5; p.y = -0.16; p.lL = 0.5; p.lR = -0.4; p.aRx = -1.2 + s(w * 12) * 0.7; p.aLx = -1.1; p.hx = 0.2; break;
      case 'pull': p.rx = 0.36; p.aRx = 0.8; p.aLx = 0.8; p.hx = -0.25; break;
      case 'flee': p.aRx = -2.8 + s(w * 17) * 0.25; p.aLx = -2.8 - s(w * 17) * 0.25; p.aLz = 0.3; p.aRz = -0.3; p.rx = 0.18; p.hx = -0.15; break;
      case 'stun': p.rz = s(w * 4) * 0.12; p.hx = 0.3; p.hy = s(w * 5) * 0.4; p.aLx = -0.3; p.aRx = -0.3; break;
      case 'look': p.aRx = -1.55; p.aRz = 0.42; p.hx = 0.04; p.ry = s(w * 0.7) * 0.35; break;
      case 'cheer': p.aRx = -2.7; p.y = Math.abs(s(w * 6)) * 0.12; break;
      case 'cast': { const c = clamp(t / 1.2); p.aRx = -2.6 * c; p.rx = -0.18 * c; p.aLx = -0.8 * c; break; }
      case 'sit': p.y = -0.42; p.lL = p.lR = -1.4; p.aRx = p.aLx = -0.6; p.hx = 0.2; break;
    }
    if (this.kind === 'straw') { p.lL = p.lR = p.aLx = p.aRx = p.aLz = p.aRz = 0; p.rz += s(w * 1.6) * 0.025; if (i.anim === 'stun') p.rz = s(w * 13) * 0.16 * Math.max(0.2, 1 - i.animT * 0.6); }
    const k = damp(i.anim === 'attack' ? 26 : 12, dt); for (const c of CH) this.pose[c] += (p[c] - this.pose[c]) * k;
    const q = this.pose, B = this.bones;
    this.root.position.set(i.x, i.y, i.z); this.root.scale.setScalar(this.scale);
    if (i.quat) { this.root.quaternion.set(i.quat.x, i.quat.y, i.quat.z, i.quat.w); this.pivot.position.y = -0.85; } else { this.root.rotation.set(0, this.yaw, 0); this.pivot.position.y = 0; }
    B.hips.position.copy(this.rest.hips); B.hips.position.y += q.y; B.hips.rotation.set(q.rx * 0.35, q.ry * 0.4, q.rz); B.chest.rotation.set(q.rx, q.ry, 0); B.head.rotation.set(q.hx - q.rx * 0.8, q.hy - q.ry * 0.7, 0);
    B.armL.rotation.set(q.aLx, 0, q.aLz + 0.06); B.armR.rotation.set(q.aRx, 0, q.aRz - 0.06); B.legL.rotation.x = q.lL - q.rx * 0.35; B.legR.rotation.x = q.lR - q.rx * 0.35;
    this.capeV += ((0.12 + this.speed * 0.16 + s(w * 2.6) * 0.04 - this.cape) * 40 - this.capeV * 6) * dt; this.cape += this.capeV * dt; B.cape.rotation.x = clamp(this.cape, -0.1, 1.2);
    this.flash = Math.max(0, this.flash - dt * 6); this.mat.uniforms.uFlash.value = this.flash * 0.75; this.mat.uniforms.uFade.value = this.line.uniforms.uFade.value = i.alpha;
  }
  propWorld(out: THREE.Vector3) { return this.bones.prop.getWorldPosition(out); }
  dispose() { this.mat.dispose(); this.line.dispose(); this.root.removeFromParent(); }
}
