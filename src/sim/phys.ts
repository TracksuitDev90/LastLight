/**
 * Real physics, used only where it changes what happens: boulders that keep rolling downhill, soldiers thrown by
 * wind, and the ball. Everything else is steering and authored animation.
 *
 * Two backends share one interface. Rapier runs in the game; the small ballistic one runs headless balance
 * campaigns and steps in if WebAssembly is unavailable.
 */
import { floorAt, HALF } from './terrain';
import type { Building } from './types';
import { BUILDS } from '../data/buildings';

export type BodyKind = 'boulder' | 'human' | 'ball' | 'chunk';
export interface Body { id: number; kind: BodyKind; x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; q: [number, number, number, number] }
export interface Phys {
  add(kind: BodyKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number): number;
  get(id: number): Body | undefined;
  push(id: number, vx: number, vy: number, vz: number): void;
  remove(id: number): void;
  step(dt: number): void;
  setBuildings(b: Building[]): void;
  all(): Iterable<Body>;
}

export class SimplePhys implements Phys {
  private m = new Map<number, Body>(); private n = 1;
  add(kind: BodyKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number) { const id = this.n++; this.m.set(id, { id, kind, x, y, z, vx, vy, vz, r, q: [0, 0, 0, 1] }); return id; }
  get(id: number) { return this.m.get(id); }
  push(id: number, vx: number, vy: number, vz: number) { const b = this.m.get(id); if (b) { b.vx += vx; b.vy += vy; b.vz += vz; } }
  remove(id: number) { this.m.delete(id); }
  all() { return this.m.values(); }
  setBuildings() {}
  step(dt: number) {
    for (const b of this.m.values()) {
      b.vy -= 12 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const g = floorAt(b.x, b.z) + b.r;
      if (b.y < g) {
        const e = 0.4, sx = (floorAt(b.x + e, b.z) - floorAt(b.x - e, b.z)) / (2 * e), sz = (floorAt(b.x, b.z + e) - floorAt(b.x, b.z - e)) / (2 * e);
        b.y = g; b.vy = b.vy < -2 ? -b.vy * (b.kind === 'ball' ? 0.62 : 0.25) : 0;
        b.vx -= sx * 9 * dt; b.vz -= sz * 9 * dt;
        const f = Math.exp(-(b.kind === 'human' ? 2.6 : b.kind === 'ball' ? 0.9 : 0.8) * dt); b.vx *= f; b.vz *= f;
        // Roll: spin about the axis across the direction of travel.
        const sp = Math.hypot(b.vx, b.vz); if (sp > 0.05) { const a = ((sp * dt) / b.r) * 0.5, s = Math.sin(a), ax = (b.vz / sp) * s, az = (-b.vx / sp) * s, w = Math.cos(a), [x, y, z, q] = b.q; b.q = [w * x + ax * q - az * y, w * y + az * x - ax * z, w * z + az * q + ax * y, w * q - ax * x - az * z]; const l = Math.hypot(...b.q); b.q = b.q.map((k) => k / l) as Body['q']; }
      }
    }
  }
}

type R = typeof import('@dimforge/rapier3d-compat');
export class RapierPhys implements Phys {
  private world: InstanceType<R['World']>; private m = new Map<number, { b: Body; rb: any }>(); private n = 1; private statics: any[] = []; private acc = 0;
  /** Another empty world from the same loaded module. */ fresh() { return new RapierPhys(this.R); }
  private constructor(private R: R) {
    this.world = new R.World({ x: 0, y: -12, z: 0 }); this.world.timestep = 1 / 60;
    const n = 128, hs = new Float32Array((n + 1) * (n + 1));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) hs[i * (n + 1) + j] = floorAt(i - HALF, j - HALF); // column-major: x is columns
    this.world.createCollider(R.ColliderDesc.heightfield(n, n, hs, { x: HALF * 2, y: 1, z: HALF * 2 }).setFriction(0.8));
    this.world.createCollider(R.ColliderDesc.cylinder(1, 1.9).setTranslation(0, 0.4, 0));
  }
  static async create(): Promise<RapierPhys> { const R = await import('@dimforge/rapier3d-compat'); await R.init(); return new RapierPhys(R); }
  add(kind: BodyKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number) {
    const R = this.R, id = this.n++;
    const rb = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinvel(vx, vy, vz).setAngvel({ x: vz * 0.8, y: 0.4, z: -vx * 0.8 }).setLinearDamping(kind === 'ball' ? 0.35 : 0.12).setAngularDamping(kind === 'human' ? 1.6 : 0.35).setCcdEnabled(kind !== 'chunk'));
    const c = kind === 'human' ? R.ColliderDesc.capsule(0.42, r) : kind === 'chunk' ? R.ColliderDesc.cuboid(r, r * 0.6, r * 0.8) : R.ColliderDesc.ball(r);
    this.world.createCollider(c.setDensity(kind === 'boulder' ? 3 : kind === 'ball' ? 0.25 : 1).setRestitution(kind === 'ball' ? 0.72 : 0.15).setFriction(kind === 'human' ? 1.1 : 0.7), rb);
    this.m.set(id, { b: { id, kind, x, y, z, vx, vy, vz, r, q: [0, 0, 0, 1] }, rb }); return id;
  }
  get(id: number) { return this.m.get(id)?.b; }
  push(id: number, vx: number, vy: number, vz: number) { const e = this.m.get(id); if (e) { const v = e.rb.linvel(); e.rb.setLinvel({ x: v.x + vx, y: v.y + vy, z: v.z + vz }, true); } }
  remove(id: number) { const e = this.m.get(id); if (e) { this.world.removeRigidBody(e.rb); this.m.delete(id); } }
  *all() { for (const e of this.m.values()) yield e.b; }
  setBuildings(bs: Building[]) {
    for (const c of this.statics) this.world.removeCollider(c, false); this.statics = [];
    for (const b of bs) { if (b.k === 'garden' || b.k === 'pond' || (b.k === 'gate' && b.open)) continue; const s = BUILDS[b.k].size, x = b.cx * 2 + s - HALF, z = b.cz * 2 + s - HALF; this.statics.push(this.world.createCollider(this.R.ColliderDesc.cuboid(s * 0.8, 1, s * 0.8).setTranslation(x, floorAt(x, z) + 0.8, z))); }
  }
  step(dt: number) {
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= 1 / 60) { this.acc -= 1 / 60; this.world.step(); }
    for (const { b, rb } of this.m.values()) { const p = rb.translation(), v = rb.linvel(), q = rb.rotation(); b.x = p.x; b.y = p.y; b.z = p.z; b.vx = v.x; b.vy = v.y; b.vz = v.z; b.q = [q.x, q.y, q.z, q.w]; }
  }
}
