/** Instanced things spread over the valley. Only what the camera can see is uploaded. */
import * as THREE from 'three';
import { heightAt } from '../sim/terrain';

export interface Item { x: number; y: number; z: number; s: number; sy?: number; r: number; tint: [number, number, number, number]; hide?: boolean; tilt?: number; shake?: number }
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
export class Scatter {
  private M: Float32Array | null = null; mesh: THREE.InstancedMesh; tint: THREE.InstancedBufferAttribute; items: Item[]; private live = 0; dirty = true;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, items: Item[], o: { shadow?: boolean; receive?: boolean; depth?: THREE.Material; max?: number } = {}) {
    this.items = items; const n = Math.max(1, Math.min(items.length, o.max ?? 1e9)), g = geo.clone(); this.tint = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.tint.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iTint', this.tint);
    this.mesh = new THREE.InstancedMesh(g, mat, n); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.castShadow = !!o.shadow; this.mesh.receiveShadow = o.receive !== false; if (o.depth) this.mesh.customDepthMaterial = o.depth;
  }
  /** Keep what is inside a view-aligned box: half-width `w`, half-depth `h` on the ground. */
  cull(cx: number, cz: number, fx: number, fz: number, w: number, h: number, density = 1) {
    if (!this.M) { this.M = new Float32Array(this.items.length * 16); this.items.forEach((it, i) => { e.set(it.tilt ?? 0, it.r, 0); q.setFromEuler(e); m.compose(p.set(it.x, it.y, it.z), q, sc.set(it.s, it.sy ?? it.s, it.s)); m.toArray(this.M!, i * 16); }); } const src = this.M, cap = this.tint.count; let n = 0; const M = this.mesh.instanceMatrix.array as Float32Array, T = this.tint.array as Float32Array, step = density >= 1 ? 0 : 1 - density;
    for (let i = 0; i < this.items.length && n < cap; i++) {
      const it = this.items[i]; if (it.hide) continue; const dx = it.x - cx, dz = it.z - cz, f = dx * fx + dz * fz, s = dx * fz - dz * fx; if (f > h || f < -h || s > w || s < -w) continue; if (step && ((i * 0.618) % 1) < step) continue;
      const o = i * 16, w0 = n * 16; for (let k = 0; k < 16; k++) M[w0 + k] = src[o + k]; T[n * 4] = it.tint[0]; T[n * 4 + 1] = it.tint[1]; T[n * 4 + 2] = it.tint[2]; T[n * 4 + 3] = it.tint[3]; n++;
    }
    this.live = n; this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, n * 16); this.mesh.instanceMatrix.needsUpdate = true; this.tint.clearUpdateRanges(); this.tint.addUpdateRange(0, n * 4); this.tint.needsUpdate = true; this.dirty = false;
  }
  get count() { return this.live; }
}
export const onGround = (x: number, z: number) => heightAt(x, z);
