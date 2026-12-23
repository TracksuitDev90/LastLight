/**
 * Sculpting. Creatures are described as soft clay: ellipsoids, limbs and pads that melt into each other.
 * We evaluate the signed distance field, polygonise it with surface nets, and derive colour and bone weights
 * from whichever pieces of clay are nearest. The result is one smooth skinned mesh per species.
 */
import { hex, type RGB, type V3 } from '../core/math';
import type { Builder } from './geo';
import * as THREE from 'three';

export interface Clay {
  /** Bone name, or a pair for limbs that bend from one to the other. */
  b: string | [string, string];
  /** ellipsoid at p with radii r, */ p?: V3; r?: V3; rot?: V3;
  /** or a tapered limb from a to z. */ a?: V3; z?: V3; ra?: number; rb?: number;
  c: string; c2?: string;
  /** How much it melts into what came before. */ k?: number;
  glow?: number;
  /** Tints the surface inside it without adding volume. Feather is `k`. */ paint?: boolean;
  /** Carves instead of adding. */ sub?: boolean;
  /** Also create the mirrored piece (x → −x, bone "...L" → "...R"). */ m?: boolean;
}

interface Prim { d: (x: number, y: number, z: number) => number; b0: number; b1: number; tw?: (x: number, y: number, z: number) => number; c: RGB; c2?: RGB; y0: number; y1: number; k: number; g: number; paint: boolean; sub: boolean }

function ellipsoid(p: V3, r: V3, rot?: V3) {
  const m = rot ? new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).invert().elements : null;
  const [rx, ry, rz] = r, mn = Math.min(rx, ry, rz);
  return (x: number, y: number, z: number) => {
    x -= p[0]; y -= p[1]; z -= p[2];
    if (m) { const a = m[0] * x + m[4] * y + m[8] * z, b = m[1] * x + m[5] * y + m[9] * z, c = m[2] * x + m[6] * y + m[10] * z; x = a; y = b; z = c; }
    const ax = x / rx, ay = y / ry, az = z / rz, k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    if (k0 < 1e-4) return -mn;
    const bx = ax / rx, by = ay / ry, bz = az / rz, k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    return (k0 * (k0 - 1)) / k1;
  };
}
function limb(a: V3, b: V3, ra: number, rb: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz;
  const T = (x: number, y: number, z: number) => Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / l2));
  const d = (x: number, y: number, z: number) => {
    const t = T(x, y, z), qx = x - a[0] - dx * t, qy = y - a[1] - dy * t, qz = z - a[2] - dz * t;
    return Math.sqrt(qx * qx + qy * qy + qz * qz) - (ra + (rb - ra) * t);
  };
  return { d, T };
}

export function compile(clay: Clay[], boneIndex: Record<string, number>): Prim[] {
  const out: Prim[] = [];
  const add = (c: Clay, s: 1 | -1) => {
    const mx = (p: V3): V3 => [p[0] * s, p[1], p[2]];
    const bn = (n: string) => { const q = s < 0 && n.endsWith('L') ? n.slice(0, -1) + 'R' : n; const i = boneIndex[q]; if (i === undefined) throw new Error('no bone ' + q); return i; };
    const [n0, n1] = Array.isArray(c.b) ? c.b : [c.b, c.b];
    const base = { b0: bn(n0), b1: bn(n1), c: hex(c.c), c2: c.c2 ? hex(c.c2) : undefined, k: c.k ?? 0.1, g: c.glow ?? 0, paint: !!c.paint, sub: !!c.sub };
    if (c.a) {
      const L = limb(mx(c.a), mx(c.z!), c.ra!, c.rb!);
      out.push({ ...base, d: L.d, tw: L.T, y0: 0, y1: 1 });
    } else {
      const p = mx(c.p!), rot = c.rot ? ([c.rot[0], c.rot[1] * s, c.rot[2] * s] as V3) : undefined;
      out.push({ ...base, d: ellipsoid(p, c.r!, rot), y0: p[1] - c.r![1], y1: p[1] + c.r![1] });
    }
  };
  for (const c of clay) { add(c, 1); if (c.m) add(c, -1); }
  return out;
}

const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

export function field(prims: Prim[]) {
  const solid = prims.filter((p) => !p.paint);
  return (x: number, y: number, z: number) => {
    let d = 1e9;
    for (let i = 0; i < solid.length; i++) {
      const p = solid[i], q = p.d(x, y, z);
      d = p.sub ? -smin(-d, q, p.k) : i ? smin(d, q, p.k) : q;
    }
    return d;
  };
}

/** Polygonise into `out` (skinned). `cell` is the voxel size in metres. */
export function sculpt(prims: Prim[], out: Builder, cell: number, bounds: { min: V3; max: V3 }) {
  const f = field(prims), solid = prims.filter((p) => !p.paint && !p.sub), paints = prims.filter((p) => p.paint);
  const { min, max } = bounds, nx = Math.ceil((max[0] - min[0]) / cell) + 1, ny = Math.ceil((max[1] - min[1]) / cell) + 1, nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const v = new Float32Array(nx * ny * nz).fill(1), at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  // Coarse blocks first: skip anything provably far from the surface.
  const B = 6, half = (B * cell) / 2, reach = half * 1.7321 * 1.25;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = f(min[0] + i * cell + half, min[1] + j * cell + half, min[2] + k * cell + half);
    const far = Math.abs(c) > reach + 0.12;
    for (let kk = k; kk < Math.min(nz, k + B); kk++) for (let jj = j; jj < Math.min(ny, j + B); jj++) for (let ii = i; ii < Math.min(nx, i + B); ii++)
      v[at(ii, jj, kk)] = far ? c : f(min[0] + ii * cell, min[1] + jj * cell, min[2] + kk * cell);
  }
  const vid = new Int32Array(nx * ny * nz).fill(-1);
  const g = [0, 0, 0, 0, 0, 0, 0, 0];
  const e = cell * 0.5;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { g[c] = v[at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]; if (g[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
      if (a & bit) continue;
      const b = a | bit;
      if (g[a] < 0 === g[b] < 0) continue;
      const t = g[a] / (g[a] - g[b]);
      sx += (a & 1) + (bit === 1 ? t : 0); sy += ((a >> 1) & 1) + (bit === 2 ? t : 0); sz += ((a >> 2) & 1) + (bit === 4 ? t : 0); n++;
    }
    let x = min[0] + (i + sx / n) * cell, y = min[1] + (j + sy / n) * cell, z = min[2] + (k + sz / n) * cell;
    let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
    const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
    const d = f(x, y, z); x -= gx * d; y -= gy * d; z -= gz * d;
    // Colour and bones from nearby clay.
    let cr = 0, cg = 0, cb = 0, glow = 0, wsum = 0;
    const bw = new Map<number, number>();
    for (const p of solid) {
      const q = p.d(x, y, z), w = Math.exp(-Math.max(0, q) * 34), ws = Math.exp(-Math.max(0, q) * 13);
      const t = p.tw ? p.tw(x, y, z) : Math.max(0, Math.min(1, (y - p.y0) / (p.y1 - p.y0)));
      const c = p.c, c2 = p.c2 ?? c, tt = p.tw ? t : 1 - t;
      cr += w * (c[0] + (c2[0] - c[0]) * tt); cg += w * (c[1] + (c2[1] - c[1]) * tt); cb += w * (c[2] + (c2[2] - c[2]) * tt); glow += w * p.g; wsum += w;
      const bt = p.tw && p.b0 !== p.b1 ? t : 0;
      bw.set(p.b0, (bw.get(p.b0) ?? 0) + ws * (1 - bt)); if (bt) bw.set(p.b1, (bw.get(p.b1) ?? 0) + ws * bt);
    }
    cr /= wsum; cg /= wsum; cb /= wsum; glow /= wsum;
    for (const p of paints) {
      const q = p.d(x, y, z), a = q >= p.k ? 0 : q <= -p.k ? 1 : 0.5 - q / (2 * p.k), s = a * a * (3 - 2 * a);
      cr += (p.c[0] - cr) * s; cg += (p.c[1] - cg) * s; cb += (p.c[2] - cb) * s; glow += (p.g - glow) * s;
    }
    const top = [...bw].sort((a, b) => b[1] - a[1]).slice(0, 4), tot = top.reduce((s, q) => s + q[1], 0);
    const id = out.vert([x, y, z], [gx, gy, gz], [cr, cg, cb], glow);
    for (let q = 0; q < 4; q++) { out.bi[id * 4 + q] = top[q]?.[0] ?? 0; out.bw[id * 4 + q] = (top[q]?.[1] ?? 0) / tot; }
    vid[at(i, j, k)] = id;
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) { out.tri(a, b, c); out.tri(a, c, d); } else { out.tri(a, c, b); out.tri(a, d, c); }
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[at(i, j, k)] < 0;
    if (s !== v[at(i + 1, j, k)] < 0) quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], s);
    if (s !== v[at(i, j + 1, k)] < 0) quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], s);
    if (s !== v[at(i, j, k + 1)] < 0) quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], s);
  }
}

/** A sheet draped over the front of the sculpture. Faces are painted onto it by a shader. */
export function facePatch(prims: Prim[], c: V3, w: number, h: number, pitch: number) {
  const f = field(prims), g = new THREE.BufferGeometry(), NX = 22, NY = 16;
  const fwd = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch)), up = new THREE.Vector3(0, Math.cos(pitch), -Math.sin(pitch));
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const u = (i / NX - 0.5) * w, v = (j / NY - 0.5) * h;
    const p = new THREE.Vector3(c[0] + u, c[1], c[2]).addScaledVector(up, v).addScaledVector(fwd, 0.7);
    let t = 0;
    for (let s = 0; s < 60; s++) { const d = f(p.x - fwd.x * t, p.y - fwd.y * t, p.z - fwd.z * t); if (d < 0.0015 || t > 1.5) break; t += d * 0.85; }
    t = Math.min(t, 1.1);
    p.addScaledVector(fwd, -t);
    const e = 0.02, n = new THREE.Vector3(f(p.x + e, p.y, p.z) - f(p.x - e, p.y, p.z), f(p.x, p.y + e, p.z) - f(p.x, p.y - e, p.z), f(p.x, p.y, p.z + e) - f(p.x, p.y, p.z - e)).normalize();
    p.addScaledVector(n, 0.012);
    pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(u, v);
  }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, q = d + 1; idx.push(a, b, q, a, q, d); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
