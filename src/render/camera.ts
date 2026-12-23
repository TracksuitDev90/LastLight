/** Orthographic three-quarter camera: pan, zoom, quarter turns, and a slow follow for people who just want to watch. */
import * as THREE from 'three';
import { U } from './paint';
import { clamp, damp } from '../core/math';
import { floorAt, HALF } from '../sim/terrain';

export class Rig {
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 420); x = 0; z = 0; size = 22; yaw = Math.PI / 4; tx = 0; tz = 0; tsize = 22; tyaw = Math.PI / 4; min = 7; max = 46; w = 1; h = 1; el = 0.66; shake = 0; private y = 0; ease = 9;
  /** Fraction of the screen covered by interface at the bottom, so the target stays centred in what is visible. */ inset = 0;
  resize(w: number, h: number) { this.w = w; this.h = h; const portrait = h > w; this.max = portrait ? 62 : 44; this.min = portrait ? 9 : 6.5; }
  home() { return this.h > this.w ? 27 : 21; }
  pan(dx: number, dy: number) { const k = this.size / this.h, c = Math.cos(this.yaw), s = Math.sin(this.yaw), rx = -dx * k, f = (-dy * k) / Math.sin(this.el); this.tx += rx * c + f * s; this.tz += -rx * s + f * c; this.clampT(); }
  clampT() { const r = Math.hypot(this.tx, this.tz), m = 46; if (r > m) { this.tx *= m / r; this.tz *= m / r; } }
  zoom(f: number, sx = this.w / 2, sy = this.h / 2) { const a = this.ground(sx, sy, true); this.tsize = clamp(this.tsize * f, this.min, this.max); const old = this.size; const k = 1 - this.tsize / old; if (a && f < 1) { this.tx += (a.x - this.tx) * k * 0.6; this.tz += (a.z - this.tz) * k * 0.6; } this.clampT(); }
  turn(d: number) { this.tyaw += (d * Math.PI) / 2; }
  look(x: number, z: number, size?: number) { this.tx = x; this.tz = z; if (size) this.tsize = clamp(size, this.min, this.max); }
  snap() { this.x = this.tx; this.z = this.tz; this.size = this.tsize; this.yaw = this.tyaw; this.y = floorAt(this.x, this.z); this.apply(); }
  update(dt: number) { const k = damp(this.ease, dt); this.x += (this.tx - this.x) * k; this.z += (this.tz - this.z) * k; this.size += (this.tsize - this.size) * k; this.yaw += (this.tyaw - this.yaw) * damp(6, dt); this.y += (floorAt(clamp(this.x, -HALF, HALF), clamp(this.z, -HALF, HALF)) - this.y) * damp(2.5, dt); this.shake = Math.max(0, this.shake - dt * 1.8); this.apply(); }
  private apply() {
    this.el = 0.55 + clamp((this.size - 9) / 40) * 0.22; const c = this.cam, H = this.size / 2, W = (H * this.w) / this.h, off = this.inset * H; c.left = -W; c.right = W; c.top = H - off; c.bottom = -H - off;
    const ce = Math.cos(this.el), D = 150, j = this.shake * this.shake * 0.35, jx = Math.sin(U.uTime.value * 61) * j, jy = Math.cos(U.uTime.value * 53) * j; c.position.set(this.x + Math.sin(this.yaw) * ce * D + jx, this.y + Math.sin(this.el) * D + jy, this.z + Math.cos(this.yaw) * ce * D); c.lookAt(this.x + jx, this.y + jy, this.z); c.updateProjectionMatrix(); c.updateMatrixWorld(); U.uPx.value = this.size / this.h;
  }
  /** Screen pixels → point on the ground. */
  ground(sx: number, sy: number, flat = false): { x: number; z: number } | null {
    const o = new THREE.Vector3((sx / this.w) * 2 - 1, 1 - (sy / this.h) * 2, -1).unproject(this.cam), d = new THREE.Vector3(0, 0, -1).transformDirection(this.cam.matrixWorld); if (flat) { const t = (this.y - o.y) / d.y; return { x: o.x + d.x * t, z: o.z + d.z * t }; }
    let t = (12 - o.y) / d.y; for (let i = 0; i < 120; i++) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, g = floorAt(clamp(x, -HALF, HALF), clamp(z, -HALF, HALF)); if (y <= g + 0.02) return { x, z }; t += Math.max(0.06, (y - g) * 0.5); if (y < -14) break; } return null;
  }
  private v = new THREE.Vector3();
  screen(x: number, y: number, z: number) { this.v.set(x, y, z).project(this.cam); return { x: (this.v.x * 0.5 + 0.5) * this.w, y: (0.5 - this.v.y * 0.5) * this.h, on: Math.abs(this.v.x) < 1.05 && Math.abs(this.v.y) < 1.05 }; }
  /** Half extents of the visible ground, for culling. */
  extents() { const H = this.size / 2; return { w: (H * this.w) / this.h, h: H / Math.sin(this.el) }; }
}
