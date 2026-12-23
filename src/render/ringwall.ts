/** Draws the ring wall. Finished stretches are baked into a handful of arcs; only the ones that are moving are drawn one by one. */
import * as THREE from 'three';
import type { Sim } from '../sim/sim';
import type { Building } from '../sim/types';
import { stands, statusOf, type Post, type Stand } from '../sim/ring';
import { building, type Theme } from './models/buildings';
import { logs, ringPeg, ringSection, span } from './models/wall';
import { clamp, damp } from '../core/math';
import { floorAt } from '../sim/terrain';
import type { Fx } from './fx';
import type { Tags } from './particles';
import { SH } from './particles';

const ARCS = 8;
interface Live { b: Building; m: THREE.Mesh; key: string; shake: number; rise: number }
interface Door { b: Building; g: THREE.Group; doors: THREE.Mesh[]; open: number; key: string; body: THREE.Mesh; shake: number }

/** Copies pieces into one buffer, each leaning with the ground: posts stay upright, rails follow the slope. */
function bake(list: { g: THREE.BufferGeometry; s: Stand; sx: number; dy: number }[]) {
  let nv = 0, ni = 0; for (const q of list) { nv += q.g.getAttribute('position').count; ni += q.g.index!.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 4), aux = new Float32Array(nv * 2), uv = new Float32Array(nv * 2), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, k = 0;
  for (const { g, s, sx, dy } of list) {
    const P = g.getAttribute('position').array, N = g.getAttribute('normal').array, n = P.length / 3, c = Math.cos(s.yaw), d = Math.sin(s.yaw), I = g.index!.array;
    for (let i = 0; i < n; i++) { const x = P[i * 3] * sx, y = P[i * 3 + 1], z = P[i * 3 + 2], o = (v + i) * 3; pos[o] = s.x + x * c + z * d; pos[o + 1] = s.y + dy + y + x * s.slope; pos[o + 2] = s.z - x * d + z * c; const a = N[i * 3], e = N[i * 3 + 2]; nor[o] = a * c + e * d; nor[o + 1] = N[i * 3 + 1]; nor[o + 2] = -a * d + e * c; }
    col.set(g.getAttribute('color').array as Float32Array, v * 4); aux.set(g.getAttribute('aux').array as Float32Array, v * 2); uv.set(g.getAttribute('uv').array as Float32Array, v * 2); for (let i = 0; i < I.length; i++) idx[k + i] = I[i] + v; v += n; k += I.length;
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 4)); out.setAttribute('aux', new THREE.BufferAttribute(aux, 2)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); out.setIndex(new THREE.BufferAttribute(idx, 1)); out.computeBoundingSphere(); return out;
}
const lean = (m: THREE.Object3D, s: Stand, sx: number, dy: number) => { const c = Math.cos(s.yaw), d = Math.sin(s.yaw); m.matrixAutoUpdate = false; m.matrix.set(c * sx, 0, d, s.x, s.slope * sx, 1, 0, s.y + dy, -d * sx, 0, c, s.z, 0, 0, 0, 1); m.matrixWorldNeedsUpdate = true; };

export class RingWall {
  group = new THREE.Group(); /** A plan to show before anything is agreed. */ preview: Post[] | null = null;
  private arcs: { key: string; m: THREE.Mesh | null }[] = Array.from({ length: ARCS }, () => ({ key: '', m: null })); private live = new Map<number, Live>(); private doors = new Map<number, Door>(); private pegs: { key: string; m: THREE.Mesh | null } = { key: '', m: null }; private geos = new Map<string, THREE.BufferGeometry>(); private lap = -1; private lapPosts: Stand[] = [];
  constructor(private mesh: (g: THREE.BufferGeometry, parent: THREE.Object3D) => THREE.Mesh) {}
  private geo(k: string, f: () => THREE.BufferGeometry) { let g = this.geos.get(k); if (!g) this.geos.set(k, (g = f())); return g; }
  private section(b: Building, i: number, s: Stand, th: Theme, full: number) { const n = logs(s.len), hurt = b.built >= 1 && b.hp < full * 0.5, lamp = i % 6 === 3; return { g: this.geo(`s${b.lvl}${n}${i % 3}${hurt}${lamp}${th}`, () => ringSection(b.lvl, n, i % 3, hurt, lamp, th)), sx: s.len / span(n), tag: `${b.id}${b.lvl}${hurt}` }; }
  reset() { for (const a of this.arcs) { a.m?.removeFromParent(); a.m?.geometry.dispose(); a.m = null; a.key = ''; } for (const l of this.live.values()) l.m.removeFromParent(); this.live.clear(); for (const d of this.doors.values()) d.g.removeFromParent(); this.doors.clear(); this.pegs.m?.removeFromParent(); this.pegs.m = null; this.pegs.key = ''; this.preview = null; this.lap = -1; }
  /** Send a light once round the wall. */
  lapOf(S: Sim) { const r = S.s.ring; if (r) { this.lap = 0; this.lapPosts = stands(r.posts); } }

  update(S: Sim, dt: number, time: number, th: Theme, fx: Fx, tags: Tags, showPegs: boolean) {
    const r = S.s.ring, seen = new Set<number>(), doors = new Set<number>(), st = r ? stands(r.posts) : [], lists: { g: THREE.BufferGeometry; s: Stand; sx: number; dy: number }[][] = Array.from({ length: ARCS }, () => []), keys: string[] = Array(ARCS).fill(th); const at = new Map<string, number>(); r?.posts.forEach((p, i) => at.set(`${p.cx},${p.cz}`, i));
    for (const b of S.s.buildings) {
      if (!b.ring) continue; let i = r && b.ring === r.lvl ? at.get(`${b.cx},${b.cz}`) : undefined, s: Stand; if (i !== undefined) s = st[i]; else { const p = S.bPos(b), a = Math.atan2(p.z, p.x); i = b.id; s = old(p.x, p.z, a, 2.1); }
      const full = S.bMax(b), show = b.built >= 1 && b.hp < full * 0.97 && (b.hurtT > 0 || S.underAttack || S.s.phase === 'dawn'); if (show) tags.bar(s.x, s.y + 1.9, s.z, 0.5, b.hp / full, 2);
      if (b.k === 'gate') { doors.add(b.id); this.gate(b, s, th, dt, time); continue; }
      const q = this.section(b, i, s, th, full), had = this.live.get(b.id), moving = b.built < 1 || b.up > 0 || b.hurtT > 0 || (had && (had.shake > 0.02 || had.rise < 0.995));
      if (!moving) { const k = Math.floor((i / Math.max(1, st.length)) * ARCS) % ARCS; lists[k].push({ g: q.g, s, sx: q.sx, dy: 0 }); keys[k] += q.tag; if (had) { had.m.removeFromParent(); this.live.delete(b.id); } continue; }
      seen.add(b.id); let l = had; if (!l || l.key !== q.tag) { l?.m.removeFromParent(); l = { b, m: this.mesh(q.g, this.group), key: q.tag, shake: had?.shake ?? 0, rise: had?.rise ?? (b.built < 1 ? b.built : 1) }; this.live.set(b.id, l); }
      if (b.hurtT > 0.2) l.shake = 1; l.shake = Math.max(0, l.shake - dt * 4);
      // Driven in a few knocks, not eased.
      const knocks = Math.min(1, (Math.floor(b.built * 5) + clamp(((b.built * 5) % 1) * 4)) / 5); l.rise += ((b.built >= 1 ? 1 : knocks) - l.rise) * damp(18, dt); lean(l.m, s, q.sx, (l.rise - 1) * 1.75 + (b.up > 0 ? Math.abs(Math.sin(time * 9)) * 0.06 : 0)); if (l.shake > 0) { l.m.matrix.elements[12] += Math.sin(time * 60) * 0.05 * l.shake; l.m.matrix.elements[14] += Math.cos(time * 53) * 0.05 * l.shake; }
    }
    for (const [id, l] of this.live) if (!seen.has(id)) { l.m.removeFromParent(); this.live.delete(id); } for (const [id, d] of this.doors) if (!doors.has(id)) { d.g.removeFromParent(); this.doors.delete(id); }
    lists.forEach((l, k) => { const a = this.arcs[k], key = l.length ? keys[k] : ''; if (a.key === key) return; a.key = key; a.m?.removeFromParent(); a.m?.geometry.dispose(); a.m = l.length ? this.mesh(bake(l), this.group) : null; });
    // String and pegs wherever there is still something to do.
    const posts = this.preview ?? r?.posts, plan = posts ? stands(posts) : [], missing = posts && (showPegs || this.preview) ? posts.map((p, i) => ({ p, i })).filter(({ p }) => statusOf(S, p).st === 'open') : [], pk = missing.length ? `${posts!.length}:${missing.map((q) => q.i).join()}` : '';
    if (this.pegs.key !== pk) { this.pegs.key = pk; this.pegs.m?.removeFromParent(); this.pegs.m?.geometry.dispose(); this.pegs.m = pk ? this.mesh(bake(missing.map(({ p, i }) => { const s = plan[i], n = logs(s.len); return { g: this.geo(`p${n}${!!p.gate}`, () => ringPeg(n, !!p.gate)), s, sx: s.len / span(n), dy: 0 }; })), this.group) : null; }
    if (this.lap >= 0 && dt > 0) { const n = this.lapPosts.length, was = this.lap; this.lap += dt / 2.6; for (let i = Math.floor(was * n); i < Math.min(n, Math.floor(this.lap * n)); i++) for (const side of [i, n - 1 - i]) { const s = this.lapPosts[side]; for (let k = 0; k < 5; k++) fx.p.add({ x: s.x + (Math.random() - 0.5) * s.len, y: s.y + 1.3 + Math.random() * 0.3, z: s.z + (Math.random() - 0.5) * s.len * 0.4, vy: 0.9 + Math.random() * 1.3, life: 1.3, s0: 0.17, s1: 0.03, c: k % 2 ? [1, 0.78, 0.94] : [0.62, 0.95, 1], sh: SH.spark, lit: 0, add: 0.7, sway: 0.3 }); } if (this.lap >= 1) this.lap = -1; }
  }
  private gate(b: Building, s: Stand, th: Theme, dt: number, time: number) {
    const key = `${b.lvl}${th}`; let d = this.doors.get(b.id); if (!d || d.key !== key) {
      const was = d; d?.g.removeFromParent(); const g = new THREE.Group(), body = this.mesh(this.geo('g' + key, () => building('gate', b.lvl, th)), g), dg = this.geo(`d${b.lvl}`, () => building('gate', b.lvl, 'wild', 'door')); const ds = [1, -1].map((sd) => { const m = this.mesh(dg, g); m.position.x = -0.8 * sd; return m; }); this.group.add(g); d = { b, g, doors: ds, open: was?.open ?? 1, key, body, shake: 0 }; this.doors.set(b.id, d);
    }
    d.open += ((b.open ? 1 : 0) - d.open) * damp(7, dt); if (b.hurtT > 0.2) d.shake = 1; d.shake = Math.max(0, d.shake - dt * 4); const k = b.built < 1 ? b.built : 1; d.g.position.set(s.x + Math.sin(time * 60) * 0.05 * d.shake, s.y + (k - 1) * 2.6 + (b.up > 0 ? Math.abs(Math.sin(time * 9)) * 0.06 : 0), s.z); d.g.rotation.y = s.yaw; d.g.scale.x = Math.max(0.9, s.len / 2.2);
    d.doors.forEach((m, i) => { m.visible = b.built >= 1; m.rotation.y = (i ? Math.PI : 0) + (i ? 1 : -1) * d!.open * 1.7; });
  }
}
/** A post that belonged to the last ring, still standing where it was. */
function old(x: number, z: number, a: number, len: number): Stand { return { x, z, ax: x, az: z, bx: x, bz: z, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)), len, y: floorAt(x, z), slope: 0 }; }
