/**
 * How each elemental exists in the world beyond its own body. Fire burns and leaves embers where it steps; Water carries water
 * with it; Earth's stones follow it about; flowers come up behind Nature. Reads the simulation, never changes it.
 */
import * as THREE from 'three';
import { clamp, damp, hex, TAU } from '../core/math';
import { floorAt, waterDepth } from '../sim/terrain';
import type { Creature } from '../sim/types';
import type { CreatureView } from './creature';
import { Elements, MK, SK } from './elements';
import { Builder } from './geo';
import { paint, U } from './paint';
import { SH } from './particles';
import type { Fx } from './fx';

type C3 = [number, number, number]; const h3 = (s: string) => hex(s) as C3, R = Math.random, sin = Math.sin, cos = Math.cos;
const LEAF: C3[] = ['#ff9fce', '#c4ea3e', '#ffc24d', '#b9a2ff', '#ff6f8a'].map(h3), PETAL: C3[] = ['#ff8fc8', '#ffffff', '#ffe066', '#b79bff', '#8fd8ff', '#ff7a86'].map(h3), WING: C3[] = ['#ffb13d', '#7fd0ff', '#ff8fc8', '#e9f07a'].map(h3);
const STONE: C3[] = ['#d9cfe8', '#c0a99a', '#a99a8e', '#b6b2cf'].map(h3);
/** Everything a presence can see about its creature this frame. */
export interface Here { c: Creature; v: CreatureView; x: number; y: number; z: number; H: number; dt: number; t: number; raining: boolean; battle: boolean; fly: boolean; /** Things static likes to jump to. */ metal: { x: number; y: number; z: number }[] }
interface Mem { px: number; pz: number; vx: number; vz: number; lx: number; ly: number; lz: number; th: number; heat: number; jolt: number; jv: number; print: number; next: number; next2: number; settle: number; ring: number; calm: number; cloud?: THREE.Group; cm?: THREE.ShaderMaterial; flash: number; side: number; key: string }

let cloudGeo: THREE.BufferGeometry | undefined;
const cloudG = () => { if (!cloudGeo) { const b = new Builder(31); const P: [number, number, number, number][] = [[0, 0, 0, 0.36], [0.34, -0.03, 0.05, 0.27], [-0.34, -0.02, 0.02, 0.29], [0.14, 0.18, -0.03, 0.27], [-0.17, 0.15, 0.05, 0.25], [0.1, -0.02, 0.24, 0.24], [-0.14, -0.03, -0.24, 0.24], [0.56, -0.07, -0.02, 0.17], [-0.57, -0.06, 0, 0.17]]; P.forEach(([x, y, z, r], i) => b.blob([x, y, z], [r, r * 0.82, r], ['#6d68b8', '#5a55a2', '#7d79c9'][i % 3], { detail: 3, lump: 0.1, c2: '#3f3a80' })); cloudGeo = b.build(); } return cloudGeo; };

export class Presence {
  private mem = new Map<number, Mem>(); private up = new THREE.Vector3(0, 1, 0); private A = new THREE.Vector3(); private B = new THREE.Vector3();
  constructor(public el: Elements, private fx: Fx, private scene: THREE.Object3D) {}
  begin(right: THREE.Vector3, up: THREE.Vector3) { this.up = up; this.el.begin(right, up); }
  private m(h: Here): Mem { let m = this.mem.get(h.c.id); if (!m) { m = { px: h.x, pz: h.z, vx: 0, vz: 0, lx: h.x, ly: h.y, lz: h.z, th: R() * TAU, heat: 1, jolt: 0, jv: 0, print: 0, next: R() * 2, next2: R() * 3, settle: 0, ring: 0, calm: 0, flash: 0, side: 1, key: 'c' + h.c.id }; this.mem.set(h.c.id, m); } return m; }
  forget(id: number) { const m = this.mem.get(id); if (m?.cloud) { m.cloud.removeFromParent(); m.cm?.dispose(); } this.mem.delete(id); }
  clear() { for (const id of [...this.mem.keys()]) this.forget(id); }
  private bone(v: CreatureView, n: string, x = 0, y = 0, z = 0, out = this.A) { const b = v.bones[n] ?? v.bones.body; return out.set(x, y, z).applyMatrix4(b.matrixWorld); }
  private spark(a: THREE.Vector3 | { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, w: number, c: C3 = [1, 0.93, 0.5], al = 1) { const X = this.fx.right, Y = this.up, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, sx = dx * X.x + dy * X.y + dz * X.z, sy = dx * Y.x + dy * Y.y + dz * Y.z; this.el.sheets.add({ k: SK.arc, x: a.x, y: a.y, z: a.z, w, h: Math.hypot(sx, sy), rot: Math.atan2(-sx, sy), c, a: al, seed: R(), near: 0.6 }); }

  /** A foot has come down. */
  step(h: { c: Creature; x: number; z: number }, side: number, speed: number) {
    const { c } = h, s = sin(c.yaw), k = cos(c.yaw), x = h.x + k * 0.23 * side, z = h.z - s * 0.23 * side, M = this.el.marks, turn = -c.yaw + Math.PI, G = this.el.growth, m = this.mem.get(c.id); if (waterDepth(x, z) > 0.05) return; const y = floorAt(x, z);
    switch (c.sp) {
      case 'fire': M.add(MK.ember, x, z, 0.27, 5.5, { turn }); if (speed > 2.4 || R() < 0.3) this.el.sheets.drop({ k: SK.flame, x, y: y + 0.02, z, w: 0.13, h: 0.36, c: h3('#ffe07a'), c2: h3('#ff6a2a'), seed: R(), life: 0.7 }); break;
      case 'water': M.add(MK.wet, x, z, 0.36 + R() * 0.12, 8); this.fx.burst(3, x, y + 0.05, z, { sh: SH.drop, c: [0.75, 0.97, 1], s0: 0.07, up: 1.6, g: 9, sp: 0.9, life: 0.4 }); break;
      case 'earth': if (m) m.jv += 2.4; M.add(MK.crack, x, z, 0.62, 9); this.fx.burst(5, x, y + 0.05, z, { cs: [h3('#e6d3cf'), h3('#cdb6bd')], s0: 0.12, s1: 0.36, sp: 1.1, up: 0.5, drag: 3, life: 0.7, a: 0.6 }); this.fx.burst(3, x, y + 0.05, z, { sh: SH.chip, cs: STONE, s0: 0.05, sp: 1.2, up: 1.9, g: 9, life: 0.5, vr: 6, floor: y }); if (R() < 0.3) G.sprout('clover', x - s * 0.2, z - k * 0.2, [1, 1, 1], { life: 16, s: 1.25 }); break;
      case 'nature': { const c1 = PETAL[Math.floor(R() * PETAL.length)]; G.sprout(R() < 0.62 ? 'daisy' : R() < 0.6 ? 'bell' : 'clover', x + (R() - 0.5) * 0.2, z + (R() - 0.5) * 0.2, c1, { life: 13, s: 0.85, delay: 0.12 }); if (R() < 0.5) M.add(MK.bloom, x, z, 0.5, 9); break; }
      case 'storm': if (R() < 0.45) M.add(MK.scorch, x, z, 0.34, 2.6); break;
      case 'magma': if (m) m.jv += 2; M.add(MK.molten, x, z, 0.40, 8, { turn }); this.fx.burst(3, x, y + 0.08, z, { sh: SH.dot, cs: [h3('#ffcf4a'), h3('#ff7a3a')], s0: 0.09, s1: 0.02, sp: 0.9, up: 1.7, g: 6, life: 0.55, lit: 0, add: 0.7 }); this.fx.burst(2, x, y + 0.05, z, { c: h3('#7a6478'), s0: 0.14, s1: 0.4, sp: 0.6, up: 0.6, drag: 2, life: 0.8, a: 0.5 }); break;
    }
  }

  update(h: Here) {
    const { c, v, x, y, z, H, t } = h, dt = h.dt, m = this.m(h); if (dt <= 0) { this.draw(h, m, 0); return; }
    const k = damp(9, dt), vx = (x - m.px) / dt, vz = (z - m.pz) / dt; if (Math.hypot(vx, vz) < 30) { m.vx += (vx - m.vx) * k; m.vz += (vz - m.vz) * k; } m.px = x; m.pz = z;
    const lag = damp(c.sp === 'storm' ? 2.6 : 5.5, dt); if (Math.hypot(x - m.lx, z - m.lz) > 7) { m.lx = x; m.lz = z; } m.lx += (x - m.lx) * lag; m.ly += (y - m.ly) * lag; m.lz += (z - m.lz) * lag;
    m.jv += (-m.jolt * 90 - m.jv * 7) * dt; m.jolt += m.jv * dt; m.flash = Math.max(0, m.flash - dt * 5);
    const asleep = c.anim === 'sleep' || c.anim === 'down'; m.settle += ((asleep ? 1 : 0) - m.settle) * damp(2.2, dt);
    // Grass parts around anyone who is on the ground, and swirls under anyone who is not.
    if (h.fly) { const sp = Math.hypot(m.vx, m.vz); if (c.alt < 0.4 && c.alt > -0.4) this.el.tread.push(x, z, c.sp === 'wind' ? 1.9 : 0.55 + H * 0.28, c.sp === 'wind' ? 0.85 : 0.55 + Math.min(0.4, sp * 0.12), c.sp === 'wind' ? 0.75 : 0, c.sp === 'wind' ? 0.25 : c.sp === 'earth' || c.sp === 'magma' ? 0.95 : 0.65); }
    this.draw(h, m, dt); void v; void t;
  }

  private draw(h: Here, m: Mem, dt: number) {
    const { c } = h; if (!h.fly) { if (m.cloud) m.cloud.visible = false; return; } if (c.st === 'caged' || c.st === 'held') { if (m.cloud) m.cloud.visible = false; this.caged(h, dt); return; }
    const wild = c.st === 'wild' ? clamp(0.35 + c.trust) : 1; h.v.root.updateMatrixWorld(true); this[c.sp](h, m, dt, wild); if (c.act.k === 'work' && c.act.stage === 1 && dt > 0) this.toil(h, m, dt);
  }
  /** Someone in a cage still leaks a little of what they are. */
  private caged(h: Here, dt: number) { if (dt > 0 && R() < dt * 1.5) this.fx.p.add({ x: h.x + (R() - 0.5) * 0.5, y: h.y + h.H * 0.7, z: h.z, vy: 0.3, life: 1, s0: 0.08, s1: 0.02, c: ELEM[h.c.sp], sh: SH.dot, lit: 0, add: 0.6, a: 0.7 }); }
  private lean(m: Mem) { const r = this.fx.right; return -(m.vx * r.x + m.vz * r.z) * 0.13 + (U.uWind.value.x * r.x + U.uWind.value.y * r.z) * 0.08 * (1 + sin(U.uTime.value * 1.7) * 0.5); }

  private fire(h: Here, m: Mem, dt: number, k: number) {
    const { c, v, x, y, z, H, t } = h, S = this.el.sheets, sp = Math.hypot(m.vx, m.vz), wet = c.wet > 0.45, ready = c.charge >= 1 && c.level >= 5 && h.battle;
    const want = (wet ? 0.36 : c.mood < 35 ? 0.62 : 0.86 + c.mood * 0.0022) + (h.battle ? 0.22 : 0) + (c.anim === 'cheer' || c.anim === 'cast' || c.act.k === 'dance' ? 0.4 : 0) + (c.anim === 'attack' ? 0.35 : 0) + Math.min(0.2, sp * 0.04) - m.settle * 0.52; m.heat += (want * k - m.heat) * damp(4, dt || 0.016);
    const q = m.heat * H * 0.65, ln = this.lean(m), hot: C3 = ready ? [0.86, 0.98, 1] : h3('#ffe473'), rim: C3 = ready ? [0.25, 0.55, 1] : wet ? h3('#e0683c') : h3('#ff5626');
    const lick = (n: string, ox: number, oy: number, oz: number, w: number, hh: number, seed: number, nr: number, l = 1) => { const p = this.bone(v, n, ox, oy, oz); S.add({ k: SK.flame, x: p.x, y: p.y, z: p.z, w: w * q, h: hh * q, c: hot, c2: rim, lean: ln * l, seed, near: nr }); };
    lick('head', 0, 0.16, -0.30, 0.86, 1.62, 0.13 + (c.seed % 7) * 0.05, -0.9); lick('f1', 0.05, -0.10, 0, 0.52, 1.36, 0.41, 0.35); lick('f1', -0.26, -0.12, 0, 0.26, 0.86, 0.83, 0.45, 0.8); lick('f1', 0.30, -0.12, -0.05, 0.24, 0.72, 0.29, 0.4, 0.8);
    lick('t2', 0, 0.02, -0.02, 0.34, 0.85, 0.57, -0.2, 1.2); lick('t3', 0, 0.10, 0, 0.36, 0.98, 0.77, 0.15, 1.4); lick('earL', 0.34, 0.36, -0.08, 0.17, 0.55, 0.2, 0.2, 0.6); lick('earR', -0.34, 0.36, -0.08, 0.17, 0.55, 0.6, 0.2, 0.6);
    if (!dt) return;
    if (R() < dt * (wet ? 1 : 4 + sp * 3.5) * k) this.fx.p.add({ x: x + (R() - 0.5) * 0.7, y: y + H * (0.5 + R() * 0.7), z: z + (R() - 0.5) * 0.7, vx: -m.vx * 0.2, vz: -m.vz * 0.2, vy: 0.9 + R() * 0.9, life: 0.9 + R() * 0.9, s0: 0.055, s1: 0.012, c: ready ? [0.7, 0.92, 1] : h3('#ffc24a'), c1: h3('#ff5a3a'), sh: SH.chip, lit: 0, add: 0.5, sway: 0.7, vr: 5 });
    if ((wet || (h.raining && c.wet > 0.1)) && R() < dt * 6) this.fx.p.add({ x: x + (R() - 0.5) * 0.5, y: y + H * 0.95, z, vy: 1.1, life: 1.1, s0: 0.12, s1: 0.42, c: [1, 1, 1], a: 0.6, sway: 0.3 });
    // Warm ground where it has settled down.
    m.ring -= dt; if (m.settle > 0.4 && m.ring <= 0) { m.ring = 1.1; this.el.marks.add(MK.glow, x, z, 1.25, 2.4, { a: 0.55 }); }
    if (c.act.k === 'dance' && c.act.stage) { m.th += dt * 3.4; const n = 7, r = 1.35 * clamp(c.act.t * 1.2); for (let i = 0; i < n; i++) { const a = m.th + (i / n) * TAU, X = x + cos(a) * r, Z = z + sin(a) * r; S.add({ k: SK.flame, x: X, y: floorAt(X, Z), z: Z, w: 0.17, h: 0.55 + 0.3 * sin(t * 5 + i * 2), c: hot, c2: rim, seed: i * 0.17, lean: ln }); if (R() < dt * 5) this.el.marks.add(MK.ember, X, Z, 0.2, 2.4); } this.fx.lights.push({ x, y: y + 0.8, z, r: 5.5, c: [0.9, 0.5, 0.2] }); }
  }

  private water(h: Here, m: Mem, dt: number, k: number) {
    const { c, x, y, z, H, t } = h, S = this.el.sheets, sp = Math.hypot(m.vx, m.vz), deep = waterDepth(x, z), surf = c.act.k === 'surf' && !!c.act.stage, joy = c.anim === 'cheer' || c.anim === 'cast' || c.anim === 'spin';
    m.th += dt * (1.1 + (joy ? 3 : 0) + sp * 0.35); const n = Math.round((5 + Math.min(3, Math.floor(c.level / 5)) + (c.wet > 0.6 ? 2 : 0)) * k), a0 = 1 - m.settle, lx = m.lx, lz = m.lz, ly = m.ly;
    for (let i = 0; i < n; i++) { const a = m.th * (i % 2 ? 1 : 0.8) + (i / n) * TAU, f = i / n, r = (0.98 + 0.2 * sin(t * 1.3 + i * 2.1)) * (joy ? 1.35 : 1), tr = 0.35 + f * 0.65, X = x + (lx - x) * tr * 1.6 + cos(a) * r, Z = z + (lz - z) * tr * 1.6 + sin(a) * r, Y = y + (ly - y) * tr + H * (0.34 + 0.42 * f) + sin(t * 2.1 + i * 1.7) * 0.13 + (joy ? 0.3 : 0), s = (0.10 + 0.085 * ((i * 0.618) % 1)) * (0.2 + 0.8 * a0) * (1 + sin(t * 3 + i) * 0.08); S.add({ k: SK.drop, x: X, y: Y - m.settle * H * 0.3, z: Z, w: s * (1 + sin(t * 5 + i) * 0.1), h: s * (1 - sin(t * 5 + i) * 0.1) * (1 + sp * 0.05), c: [0.45, 0.9, 0.95], c2: [0.08, 0.42, 0.62], seed: i * 0.13, a: a0 > 0.1 ? 1 : 0 }); if (dt && R() < dt * 0.35) this.fx.p.add({ x: X, y: Y, z: Z, g: 7, life: 0.6, s0: 0.05, c: [0.75, 0.96, 1], sh: SH.drop, floor: floorAt(X, Z) + 0.03 }); }
    // One long pour of water that never lands, looping its body.
    for (let i = 0; i < 2; i++) { const a = m.th * (i ? -1.5 : 1.9) + i * 2.4, r = (0.86 + 0.08 * sin(t * 2.3)) * (joy ? 1.3 : 1); this.el.ribbons.pull(m.key + 'w' + i, x + cos(a) * r, y + H * (0.42 + i * 0.16) + sin(a * 1.0 + i * 1.7 + t * 0.4) * 0.34, z + sin(a) * r, (0.085 - i * 0.02) * (0.6 + 0.4 * a0), i ? [0.42, 0.88, 0.96] : [0.10, 0.56, 0.78], (0.92 - m.settle * 0.9) * k); }
    if (dt) { m.print += sp * dt; if (deep < 0.05 && m.print > 0.42) { m.print = 0; this.el.marks.add(MK.wet, x - m.vx * 0.05, z - m.vz * 0.05, 0.46 + (surf ? 0.35 : 0) + R() * 0.1, surf ? 7 : 5.5); } if (deep > 0.15) { m.ring -= dt * (1 + sp); if (m.ring <= 0) { m.ring = 0.9; this.fx.ring(x, z, 0.35, 1.3 + sp * 0.2, 1.2, '#eafdff', 0.09); } } if (m.settle > 0.5 && (m.next -= dt) <= 0) { m.next = 2.2; this.el.marks.add(MK.wet, x, z, 1.05, 6); } }
    // It pushes a small wave in front of itself, and can ride it.
    const w = clamp((sp - 1.8) * 0.5) + (surf ? 0.7 : 0); if (w > 0.05 && deep < 0.6) { const ux = m.vx / (sp || 1), uz = m.vz / (sp || 1); for (const s of [-1, 0, 1]) { const X = x + ux * (0.52 - Math.abs(s) * 0.3) - uz * s * 0.42, Z = z + uz * (0.52 - Math.abs(s) * 0.3) + ux * s * 0.42; S.add({ k: SK.crest, x: X, y: floorAt(X, Z) - 0.03, z: Z, w: (0.34 + 0.12 * w) * (surf ? 1.5 : 1), h: 0.40 * w * (s ? 0.8 : 1), c: [0.40, 0.88, 0.95], c2: [0.10, 0.50, 0.72], seed: s * 0.3 + 0.5, lean: s * 0.2, near: 0.35 }); } if (dt && R() < dt * 22 * w) this.fx.p.add({ x: x + ux * 0.5 + (R() - 0.5) * 0.9, y: y + 0.25, z: z + uz * 0.5 + (R() - 0.5) * 0.9, vx: m.vx * 0.5 + (R() - 0.5), vz: m.vz * 0.5 + (R() - 0.5), vy: 1.6 + R(), g: 8, life: 0.55, s0: 0.07, c: [0.9, 1, 1], sh: SH.drop }); }
  }

  private earth(h: Here, m: Mem, dt: number, k: number) {
    const { c, x, y, z, H, t } = h, G = this.el.growth, busy = c.anim === 'work' || c.anim === 'attack' || c.anim === 'cast', jug = c.act.k === 'juggle' && !!c.act.stage, under = c.alt < -0.5;
    m.th += dt * (jug ? 2.6 : busy ? 1.7 : 0.42) * (1 - m.settle * 0.95); const n = Math.round((5 + Math.min(3, Math.floor(c.level / 6))) * k), sc = c.size;
    for (let i = 0; i < n; i++) { const a = m.th * (i % 3 === 2 ? -0.7 : 1) + (i / n) * TAU, moss = i % 4 === 0, s = (0.22 + 0.17 * ((i * 0.618 + 0.3) % 1)) * sc, tr = 0.4 + (i % 3) * 0.25, R1 = (1.42 + 0.18 * sin(i * 2.7)) * sc * (jug ? 0.8 : 1), X = x + (m.lx - x) * tr * 1.4 + cos(a) * R1, Z = z + (m.lz - z) * tr * 1.4 + sin(a) * R1, gy = floorAt(X, Z) + s * 0.25; let Y = y + H * (0.26 + 0.5 * ((i * 0.41) % 1)) + sin(t * 1.15 + i * 2) * 0.09 + m.jolt * (0.5 + (i % 3) * 0.35); if (jug) Y = y + H * 1.05 + Math.abs(sin(m.th * 1.6 + i * 1.1)) * 0.75; if (under) Y = gy; Y += (gy - Y) * m.settle; const q = m.settle > 0.8 ? 0 : 1; (moss ? G.clods : G.stones).add(X, Math.max(Y, gy), Z, s * 1.5, s * 1.5, sin(t * 0.7 * q + i) * 0.4, a * 0.7 + i, cos(t * 0.6 * q + i * 2) * 0.35, moss ? null : STONE[i % 4]); if (dt && !m.settle && R() < dt * 0.25) this.fx.p.add({ x: X, y: Y - s, z: Z, g: 6, life: 0.6, s0: 0.035, c: h3('#a08a86'), sh: SH.chip, floor: floorAt(X, Z) }); }
    if (!dt) return; const sp = Math.hypot(m.vx, m.vz);
    if (under) { m.print += sp * dt; if (m.print > 0.34) { m.print = 0; this.el.marks.add(MK.dug, x, z, 0.62, 7); this.fx.burst(5, x, floorAt(x, z) + 0.1, z, { sh: SH.chip, cs: [h3('#8a5a5a'), h3('#b98a70'), h3('#7a4c55')], s0: 0.12, sp: 1.6, up: 2.6, g: 9, life: 0.6, vr: 7, floor: floorAt(x, z) }); this.fx.burst(2, x, floorAt(x, z) + 0.1, z, { c: h3('#dcc6c2'), s0: 0.2, s1: 0.5, sp: 0.8, up: 0.5, drag: 2, life: 0.8, a: 0.5 }); } }
    if (m.settle > 0.6 && (m.next -= dt) <= 0) { m.next = 1.6; const a = R() * TAU, r = 0.8 + R() * 0.7; G.sprout(R() < 0.75 ? 'clover' : 'shroom', x + cos(a) * r, z + sin(a) * r, [1, 0.96, 0.9], { life: 14, s: 1.1 }); }
  }

  private wind(h: Here, m: Mem, dt: number, k: number) {
    const { c, v, x, y, z, H, t } = h, S = this.el.sheets, B = this.el.ribbons, sp = Math.hypot(m.vx, m.vz), wild = c.act.k === 'whirl' && !!c.act.stage, soar = c.act.k === 'soar', cy = y + H * 0.5;
    m.th += dt * (wild ? 9 : 3.1 + sp * 0.55) * (1 - m.settle * 0.75); const calm = 1 - m.settle * 0.8, pale: C3 = [0.56, 0.68, 1], lil: C3 = [0.64, 0.54, 0.98];
    for (let i = 0; i < 3; i++) { const a = m.th * (i === 1 ? -0.86 : 1) + i * 2.1, u = 0.5 + 0.5 * sin(t * (0.9 + i * 0.23) + i * 2), r = (0.72 + 0.42 * u + (wild ? 0.5 * u : 0)) * calm + 0.2; B.pull(m.key + i, x + cos(a) * r, y + 0.1 + u * H * (wild ? 1.35 : 0.98), z + sin(a) * r, 0.058 + 0.022 * (i % 2) + (wild ? 0.03 : 0), i === 1 ? lil : pale, (0.82 + Math.min(0.18, sp * 0.08)) * calm * k); }
    if (sp > 2.2 || soar) for (const s of ['w2L', 'w2R'] as const) { const p = this.bone(v, s, s === 'w2L' ? 0.42 : -0.42, 0.12, -0.05); B.pull(m.key + s, p.x, p.y, p.z, 0.045, [1, 1, 1], Math.min(0.85, sp * 0.16)); }
    const n = Math.round((wild ? 16 : 7) * k); for (let i = 0; i < n; i++) { const a = m.th * 0.72 + i * 2.4, u = (i * 0.618 + t * (wild ? 0.35 : 0.11)) % 1, r = (0.45 + u * 0.75) * (wild ? 1.3 : 1), X = m.lx + (x - m.lx) * 0.5 + cos(a) * r, Z = m.lz + (z - m.lz) * 0.5 + sin(a) * r, Y = (m.settle > 0.5 ? floorAt(X, Z) + 0.05 : y + 0.05 + u * H * (wild ? 1.7 : 1.15)); const e = Math.min(1, u * 8, (1 - u) * 8); S.add({ k: SK.leaf, x: X, y: Y, z: Z, w: 0.15 * e, h: 0.15 * e * (0.35 + 0.65 * Math.abs(sin(t * 5 + i * 1.9))), rot: a * 1.3 + i, c: LEAF[i % 5], c2: [1, 1, 0.85], seed: i }); }
    if (!dt) return; void cy; m.next -= dt; if (c.alt < 0.5 && m.next <= 0 && m.settle < 0.3) { m.next = wild ? 0.25 : 0.9; this.el.marks.add(MK.swirl, x, z, 1.15 + (wild ? 0.7 : 0), 0.9); }
    if (sp > 3.4 && R() < dt * 9) this.fx.p.add({ x: x + (R() - 0.5), y: cy + (R() - 0.5), z: z + (R() - 0.5), vx: m.vx * 0.2, vz: m.vz * 0.2, life: 0.5, s0: 0.1, s1: 0.02, c: [1, 1, 1], sh: SH.dab, a: 0.7 });
  }

  private nature(h: Here, m: Mem, dt: number, k: number) {
    const { c, x, y, z, H, t } = h, S = this.el.sheets, G = this.el.growth, n = k > 0.6 ? 3 : 1, night = U.uNight.value > 0.6;
    for (let i = 0; i < n; i++) { const a = t * (0.7 + i * 0.17) + i * 2.2 + c.id, rest = m.settle > 0.7 && i < 2, X = rest ? x + (i ? -0.16 : 0.2) : m.lx + cos(a) * (0.75 + 0.3 * sin(t * 0.9 + i)), Z = rest ? z + 0.1 : m.lz + sin(a * 1.2) * 0.8, Y = rest ? y + H * 0.92 + i * 0.05 : y + H * (0.85 + 0.35 * sin(t * 1.4 + i * 2)); if (night) S.add({ k: SK.wisp, x: X, y: Y, z: Z, w: 0.14, h: 0.14, c: i % 2 ? [0.8, 1, 0.45] : [1, 0.9, 0.45], a: 0.35 + 0.65 * (0.5 + 0.5 * sin(t * 2.4 + i * 2)) }); else S.add({ k: SK.fly, x: X, y: Y, z: Z, w: 0.155, h: 0.13, rot: sin(t * 2 + i) * 0.35, c: WING[(i + c.id) % 4], c2: h3('#4a2f63'), seed: rest ? 0.02 : 0.2 + i * 0.3 }); }
    if (!dt) return; const sp = Math.hypot(m.vx, m.vz);
    if (R() < dt * 2.6 * k) this.fx.p.add({ x: x + (R() - 0.5) * 1.1, y: y + 0.2 + R() * H, z: z + (R() - 0.5) * 1.1, vy: 0.25, life: 2.4, s0: 0.035, c: h3('#fff2a0'), sh: SH.dot, lit: 0, add: 0.4, sway: 0.5 }); if (R() < dt * (0.5 + sp * 0.4)) this.fx.p.add({ x, y: y + H, z, vy: 0.4, g: 0.5, life: 2, s0: 0.08, c: PETAL[Math.floor(R() * 6)], sh: SH.petal, vr: 2.5, sway: 0.6 });
    // Sleep somewhere long enough and the meadow comes up around you.
    if (m.settle > 0.35 && (m.next -= dt) <= 0) { m.next = 0.45; m.ring = Math.min(1, m.ring + 0.055); const a = R() * TAU, r = 0.62 + m.ring * 0.85 * Math.sqrt(R()); G.sprout(R() < 0.55 ? 'daisy' : R() < 0.5 ? 'bell' : R() < 0.55 ? 'clover' : 'shroom', x + cos(a) * r, z + sin(a) * r, PETAL[Math.floor(R() * 6)], { life: 15 }); if (R() < 0.35) this.el.marks.add(MK.bloom, x + cos(a) * r * 0.6, z + sin(a) * r * 0.6, 0.7, 12); } if (m.settle < 0.1) m.ring = 0;
  }

  private fog(h: Here, m: Mem, dt: number, k: number) {
    const { c, v, x, y, z, H, t } = h, S = this.el.sheets, B = this.el.ribbons, sp = Math.hypot(m.vx, m.vz), n = U.uNight.value, veil = c.act.k === 'veil' && c.act.stage ? clamp(c.act.t * 0.4) : 0, g = floorAt(x, z);
    m.th += dt * (0.35 + sp * 0.12); const lit: C3 = [0.90 + 0.08 * (1 - n), 1, 0.98], sh: C3 = [0.62, 0.84 - n * 0.1, 0.86], num = 5 + Math.round(veil * 7);
    for (let i = 0; i < num; i++) { const a = m.th * (i % 2 ? 1 : -0.7) + i * 2.4, r = (i < 5 ? 0.42 + 0.22 * (i % 3) : 1.2 + (i % 4) * 0.5) * (1 + m.settle * 0.35), tr = (i % 3) * 0.55, X = x + (m.lx - x) * tr + cos(a) * r, Z = z + (m.lz - z) * tr + sin(a) * r; S.add({ k: SK.mist, x: X, y: Math.max(floorAt(X, Z), i < 5 ? g + c.alt * 0.4 : -9) + 0.22 + (i % 2) * 0.12, z: Z, w: (0.74 + 0.18 * sin(t * 0.6 + i)) * (1 + veil * 0.7), h: 0.34 * (1 + veil * 0.4), c: lit, c2: sh, a: (0.66 + veil * 0.14) * k, seed: i * 0.21 + c.id * 0.07 }); }
    for (let i = 0; i < 2; i++) { const p = this.bone(v, i ? 'a3L' : 'a3R', i ? 0.1 : -0.1, 0.05, 0); B.pull(m.key + 'h' + i, p.x, p.y, p.z, 0.05, [0.80, 1, 0.94], (0.28 + Math.min(0.4, sp * 0.12)) * k); }
    // Its own two lanterns, never quite where you last looked.
    for (let i = 0; i < 2; i++) { const a = t * 0.55 * (i ? 1 : -1.2) + i * 3, X = m.lx + cos(a) * 1.05, Z = m.lz + sin(a) * 1.05; S.add({ k: SK.wisp, x: X, y: y + H * (0.55 + 0.25 * sin(t * 0.8 + i * 2)), z: Z, w: 0.17, h: 0.17, c: i ? [0.62, 1, 0.86] : [0.85, 1, 0.7], a: (0.35 + 0.65 * n) * (0.5 + 0.5 * sin(t * 1.1 + i * 2.6)) * k }); }
    if (!dt) return; m.print += sp * dt; if (m.print > 0.75) { m.print = 0; this.el.marks.add(MK.chill, x, z, 0.8, 3.2); S.drop({ k: SK.mist, x: x - m.vx * 0.08, y: g + 0.35, z: z - m.vz * 0.08, w: 0.5, h: 0.3, c: lit, c2: sh, a: 0.42, seed: R(), life: 1.7, vy: 0.12, grow: 0.9 }); }
  }

  private storm(h: Here, m: Mem, dt: number, k: number) {
    const { c, v, x, y, z, H, t } = h, sulk = clamp((62 - c.mood) / 40), brood = c.act.k === 'roof' || c.anim === 'grumble', angry = h.battle ? 1 : brood ? 0.7 : 0.25 + sulk * 0.5, charging = c.act.k === 'discharge' && !!c.act.stage, gold: C3 = [1, 0.92, 0.45], vio: C3 = [0.72, 0.66, 1];
    if (!m.cloud) { m.cm = paint({ actor: true }); m.cloud = new THREE.Group(); const b = new THREE.Mesh(cloudG(), m.cm); b.castShadow = true; m.cloud.add(b); this.scene.add(m.cloud); }
    const C = m.cloud, sz = (0.62 + angry * 0.22 + (charging ? 0.35 : 0)) * k * (1 - m.settle * 0.25), cx = m.lx + sin(t * 0.7 + c.id) * 0.1, cyy = Math.max(y, m.ly) + H + 0.62 + sin(t * 1.1) * 0.06, cz = m.lz + cos(t * 0.6) * 0.1; C.visible = k > 0.5 && c.st !== 'down'; C.position.set(cx, cyy, cz); C.scale.set(sz * (1 + sin(t * 1.7) * 0.03), sz * (0.86 - sin(t * 1.7) * 0.04), sz); C.rotation.y = -0.785 + sin(t * 0.3) * 0.3; m.cm!.uniforms.uFlash.value = m.flash * 0.75; m.cm!.uniforms.uFade.value = 1;
    // Static crawls over its fleece the whole time.
    const e1 = this.bone(v, 'tuft', 0, 0.12, 0, this.A), e2 = this.bone(v, 't1', 0, 0.1, -0.2, this.B); if (sin(t * 3.1 + c.id) > 0.35 - angry * 0.7) this.spark(e1, { x: e1.x + sin(t * 9) * 0.35, y: e1.y + 0.62, z: e1.z }, 0.2, gold, 1); if (sin(t * 2.3 + 2) > 0.45 - angry * 0.7) this.spark(e2, { x: e2.x - 0.3, y: e2.y + 0.5 * sin(t * 5), z: e2.z - 0.3 }, 0.18, vio, 1);
    if (charging) for (let i = 0; i < 4; i++) { const a = t * 2 + i * 1.57; this.spark({ x: cx, y: cyy - 0.1, z: cz }, { x: x + cos(a) * 0.9, y: y + 0.1, z: z + sin(a) * 0.9 }, 0.16, i % 2 ? gold : vio); }
    if (!dt || !C.visible) return;
    if ((sulk > 0.3 || brood || h.raining || charging) && R() < dt * 14) this.fx.p.add({ x: cx + (R() - 0.5) * 0.7 * sz * 1.5, y: cyy - 0.2, z: cz + (R() - 0.5) * 0.5, vy: -4, life: 0.34, s0: 0.05, c: [0.70, 0.84, 1], sh: SH.drop, lit: 0, a: 0.85 });
    m.next -= dt * (0.35 + angry * 1.4 + (charging ? 3 : 0)); if (m.next > 0 || m.settle > 0.6) return; m.next = 1 + R() * 2; m.flash = 1;
    // Now and then it has to go somewhere: a lantern, a lightning post, a friend with wet feet, or just the ground.
    const to = h.metal.filter((q) => Math.hypot(q.x - cx, q.z - cz) < 4.6); if (to.length && R() < 0.55) { const q = to[Math.floor(R() * to.length)]; this.fx.bolt([cx, cyy, cz], [q.x, q.y, q.z], 0.045, '#fff3a8', 0.24); this.fx.burst(6, q.x, q.y, q.z, { sh: SH.spark, cs: [gold, [1, 1, 1]], s0: 0.13, s1: 0.02, sp: 1.5, up: 1.4, g: 5, life: 0.4, lit: 0, add: 0.7 }); } else { const a = R() * TAU, r = 0.8 + R() * 0.8, X = x + cos(a) * r, Z = z + sin(a) * r, Y = floorAt(X, Z); this.fx.bolt([cx, cyy - 0.1, cz], [X, Y, Z], 0.04, R() < 0.5 ? '#fff3a8' : '#cfc2ff', 0.2); this.el.marks.add(MK.scorch, X, Z, 0.55 + R() * 0.3, 6); this.fx.burst(4, X, Y + 0.1, Z, { sh: SH.spark, cs: [gold, vio], s0: 0.12, s1: 0.02, sp: 1.6, up: 1.5, g: 6, life: 0.35, lit: 0, add: 0.7 }); }
    this.fx.lights.push({ x: cx, y: cyy - 0.4, z: cz, r: 4, c: [0.5, 0.45, 0.6] });
  }

  private magma(h: Here, m: Mem, dt: number, k: number) {
    const { c, v, x, y, z, H, t } = h, S = this.el.sheets, sp = Math.hypot(m.vx, m.vz), simmer = c.act.k === 'simmer' && !!c.act.stage, wet = c.wet > 0.4 || h.raining, breath = 0.5 + 0.5 * sin(t * (m.settle > 0.5 ? 1.35 : 2.2)), heat = (h.battle ? 1.25 : 1) * (wet ? 0.6 : 1) * (1 - m.settle * 0.45) + (c.anim === 'cast' || c.anim === 'attack' ? 0.6 : 0) + (simmer ? 0.4 : 0), ln = this.lean(m), hot = h3('#ffe27a'), rim = h3('#f2442a');
    // Vents along the back, breathing in time with it.
    for (const [i, ox, oy, oz, s] of [[0, 0.02, 0.62, -0.1, 1], [1, 0.36, 0.42, -0.36, 0.62], [2, -0.38, 0.46, -0.2, 0.7]] as const) { const p = this.bone(v, 'body', ox, oy, oz); S.add({ k: SK.flame, x: p.x, y: p.y - 0.05, z: p.z, w: 0.27 * s * H * 0.6 * (0.7 + 0.5 * heat), h: (0.44 + 0.26 * breath) * s * H * 0.62 * heat, c: hot, c2: rim, lean: ln, seed: i * 0.31, near: 0.45, a: k }); }
    const top = this.bone(v, 'body', 0, 0.7, -0.15); S.add({ k: SK.haze, x: top.x, y: top.y + 0.1, z: top.z, w: 0.95, h: 1.5, c: [1, 0.80, 0.52], a: (0.55 + 0.25 * breath) * k * (1 - U.uNight.value * 0.4), seed: c.id * 0.1, lean: ln * 0.6, near: 0.6 });
    S.add({ k: SK.smoke, x: top.x - 0.14, y: top.y + 0.18, z: top.z - 0.1, w: 0.34 + m.settle * 0.1, h: 1.15 + m.settle * 0.5, c: wet ? [0.98, 0.98, 1] : [0.62, 0.52, 0.66], c2: wet ? [0.8, 0.84, 0.95] : [0.38, 0.28, 0.45], a: (wet ? 0.75 : 0.42) * k, seed: 0.3 + c.id * 0.11, lean: ln * 1.5, near: 0.3 });
    if (!dt) return;
    m.next -= dt * (1 + sp * 0.4 + (h.battle ? 1 : 0)); if (m.next <= 0 && m.settle < 0.5) { m.next = 0.55 + R() * 0.9; const a = R() * TAU, r = 0.55 + R() * 0.35, X = x + cos(a) * r, Z = z + sin(a) * r, g = floorAt(X, Z); this.fx.p.add({ x: X, y: y + H * 0.45, z: Z, vx: cos(a) * 0.5, vz: sin(a) * 0.5, vy: 0.6, g: 8, life: 0.5, s0: 0.1, s1: 0.07, c: h3('#ffd257'), c1: h3('#ff5a2a'), sh: SH.drop, lit: 0, add: 0.3 }); this.el.marks.add(MK.molten, X + cos(a) * 0.2, Z + sin(a) * 0.2, 0.15 + R() * 0.12, 5); this.fx.p.add({ x: X, y: g + 0.1, z: Z, vy: 0.7, delay: 0.4, life: 0.8, s0: 0.08, s1: 0.26, c: [0.95, 0.92, 0.95], a: 0.5 }); }
    if (R() < dt * (2 + heat * 2)) this.fx.p.add({ x: top.x + (R() - 0.5) * 0.7, y: top.y, z: top.z + (R() - 0.5) * 0.7, vy: 1 + R(), life: 1 + R() * 0.8, s0: 0.05, s1: 0.012, c: h3('#ffb640'), c1: h3('#ff3f2a'), sh: SH.chip, lit: 0, add: 0.5, sway: 0.6, vr: 4 });
    m.ring -= dt; if (m.settle > 0.4 && m.ring <= 0) { m.ring = 1.2; this.el.marks.add(MK.glow, x, z, 1.75, 2.6, { a: 0.6 }); }
    if (simmer && (m.next2 -= dt) <= 0) { m.next2 = 0.5; const a = R() * TAU, r = R() * 0.9; this.el.marks.add(MK.molten, x, z, 1.35, 3.2); this.fx.burst(3, x + cos(a) * r, y + 0.15, z + sin(a) * r, { sh: SH.dot, cs: [h3('#ffcf4a'), h3('#ff7a3a')], s0: 0.12, s1: 0.03, sp: 0.5, up: 2, g: 6, life: 0.6, lit: 0, add: 0.7 }); this.fx.lights.push({ x, y: y + 0.6, z, r: 5, c: [0.9, 0.4, 0.16] }); }
  }

  /** Work done the way only this one could do it. */
  private toil(h: Here, m: Mem, dt: number) {
    const { c, x, z, H } = h, X = x + sin(c.yaw) * 1.05, Z = z + cos(c.yaw) * 1.05, y = floorAt(X, Z), S = this.el.sheets; m.next2 -= dt; if (m.next2 > 0) return; m.next2 = 0.7 + R() * 0.5; const a = { x, y: h.y + H * 0.6, z };
    switch (c.sp) {
      case 'fire': for (let i = 0; i < 3; i++) S.drop({ k: SK.flame, x: X + (R() - 0.5) * 0.6, y: y + 0.1, z: Z + (R() - 0.5) * 0.6, w: 0.18, h: 0.55, c: h3('#ffe07a'), c2: h3('#ff6a2a'), seed: R(), life: 0.7 }); break;
      case 'water': for (let i = 0; i < 9; i++) { const f = i / 9; this.fx.p.add({ x: a.x, y: a.y, z: a.z, vx: (X - x) * (1.3 + f * 0.6), vz: (Z - z) * (1.3 + f * 0.6), vy: 2.2 + f, g: 7, delay: f * 0.35, life: 0.75, s0: 0.075, c: [0.7, 0.95, 1], sh: SH.drop, floor: y + 0.05 }); } this.el.marks.add(MK.wet, X, Z, 0.6, 6); break;
      case 'earth': this.fx.burst(5, X, y + 0.3, Z, { sh: SH.chip, cs: STONE, s0: 0.09, sp: 1.6, up: 2.4, g: 9, life: 0.6, vr: 7, floor: y }); m.jv += 3; break;
      case 'wind': S.drop({ k: SK.blade, x: (x + X) / 2, y: h.y + H * 0.4, z: (z + Z) / 2, w: 0.6, h: 0.5, rot: R() * 0.8 - 0.4, c: [0.75, 0.82, 1], a: 0.8, life: 0.35, vx: (X - x) * 2, vz: (Z - z) * 2, grow: 0.5 }); break;
      case 'nature': this.el.growth.sprout('daisy', X + (R() - 0.5) * 0.7, Z + (R() - 0.5) * 0.7, PETAL[Math.floor(R() * 6)], { life: 8 }); this.el.marks.add(MK.bloom, X, Z, 0.7, 6); break;
      case 'fog': S.drop({ k: SK.mist, x: X, y: y + 0.4, z: Z, w: 0.6, h: 0.35, c: [0.92, 1, 0.97], c2: [0.6, 0.82, 0.8], a: 0.5, seed: R(), life: 1.5, vy: 0.2, grow: 0.8 }); break;
      case 'storm': this.fx.bolt([a.x, a.y + 0.6, a.z], [X, y + 0.8, Z], 0.045, '#fff3a8', 0.22); m.flash = 1; this.fx.burst(6, X, y + 0.8, Z, { sh: SH.spark, cs: [[1, 0.95, 0.5], [1, 1, 1]], s0: 0.15, s1: 0.02, sp: 1.8, up: 1.6, g: 6, life: 0.4, lit: 0, add: 0.7 }); break;
      case 'magma': this.fx.burst(7, X, y + 0.6, Z, { sh: SH.dot, cs: [h3('#ffd257'), h3('#ff7a3a')], s0: 0.12, s1: 0.02, sp: 1.6, up: 2.2, g: 7, life: 0.6, lit: 0, add: 0.7 }); S.drop({ k: SK.flame, x: X, y: y + 0.4, z: Z, w: 0.26, h: 0.6, c: h3('#ffe07a'), c2: h3('#f2442a'), seed: R(), life: 0.6 }); break;
    }
  }
}
const ELEM: Record<string, C3> = { fire: [1, 0.65, 0.25], water: [0.5, 0.92, 1], earth: [0.8, 0.7, 0.6], wind: [0.8, 0.86, 1], nature: [0.72, 0.95, 0.4], fog: [0.75, 1, 0.92], storm: [1, 0.93, 0.5], magma: [1, 0.45, 0.2] };
