/**
 * Geometry kit. Everything in Last Light is authored in code: buildings, plants, armour and creature details
 * are assembled from these hand-made-looking parts into single vertex-coloured meshes (one draw call each).
 * Colour alpha carries "glow": how much a vertex shines at night.
 */
import * as THREE from 'three';
import { Rng, hex, mixRGB, lerp, type RGB, type V3, TAU } from '../core/math';

export type Col = string | RGB;
const rgb = (c: Col): RGB => (typeof c === 'string' ? hex(c) : c);
const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);

/** Icosphere directions, shared. */
const sphereCache = new Map<number, { v: V3[]; i: number[] }>();
function ico(detail: number) {
  let s = sphereCache.get(detail);
  if (s) return s;
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position');
  const map = new Map<string, number>(), v: V3[] = [], i: number[] = [];
  for (let k = 0; k < p.count; k++) {
    const key = `${p.getX(k).toFixed(4)},${p.getY(k).toFixed(4)},${p.getZ(k).toFixed(4)}`;
    let id = map.get(key);
    if (id === undefined) { id = v.length; map.set(key, id); v.push([p.getX(k), p.getY(k), p.getZ(k)]); }
    i.push(id);
  }
  s = { v, i };
  sphereCache.set(detail, s);
  return s;
}

export interface SweepOpts {
  spine: V3[];
  width: (t: number) => number;
  thick: (t: number) => number;
  /** Direction the flat side faces. */
  up?: V3;
  color: (t: number, edge: number) => RGB;
  glow?: (t: number) => number;
  steps?: number;
  sides?: number;
  /** Bone indices along the spine; weights slide from one to the next. */
  bones?: number[];
}

export class Builder {
  pos: number[] = []; nor: number[] = []; col: number[] = []; idx: number[] = [];
  bi: number[] = []; bw: number[] = [];
  /** Extra per-vertex data: x = sway amount, y = random phase. */
  aux: number[] = [];
  m = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  private nm = new THREE.Matrix3();
  bone = 0; sway = 0; phase = 0;
  rng: Rng;
  constructor(seed = 1) { this.rng = new Rng(seed); }

  push(p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: number | V3 = 1) {
    this.stack.push(this.m.clone());
    const sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : v3(s);
    this.m.multiply(new THREE.Matrix4().compose(v3(p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), sc));
    return this;
  }
  pop() { this.m = this.stack.pop()!; return this; }
  at(p: V3, r: V3, s: number | V3, f: () => void) { this.push(p, r, s); f(); return this.pop(); }

  get count() { return this.pos.length / 3; }
  private tv = new THREE.Vector3();
  vert(p: V3, n: V3, c: RGB, glow = 0, sway = this.sway) {
    this.tv.set(p[0], p[1], p[2]).applyMatrix4(this.m);
    this.pos.push(this.tv.x, this.tv.y, this.tv.z);
    this.nm.getNormalMatrix(this.m);
    this.tv.set(n[0], n[1], n[2]).applyMatrix3(this.nm).normalize();
    this.nor.push(this.tv.x, this.tv.y, this.tv.z);
    this.col.push(c[0], c[1], c[2], glow);
    this.bi.push(this.bone, 0, 0, 0); this.bw.push(1, 0, 0, 0);
    this.aux.push(sway, this.phase);
    return this.count - 1;
  }
  tri(a: number, b: number, c: number) {
    if (this.m.determinant() < 0) this.idx.push(a, c, b); else this.idx.push(a, b, c);
  }

  /** Faceted convex stone: a sphere cut by random planes. Reads as hand-chipped rock with soft bevels. */
  rock(p: V3, r: V3, c: Col, o: { planes?: number; detail?: number; top?: Col; topAmt?: number; glow?: number; rot?: V3; seedCol?: number } = {}) {
    const { planes = 16, detail = 2, glow = 0, topAmt = 0.55 } = o;
    const base = rgb(c), top = o.top ? rgb(o.top) : null;
    const pl: [V3, number][] = [];
    for (let i = 0; i < planes; i++) {
      const z = 1 - (2 * (i + 0.5)) / planes, a = i * 2.39996 + this.rng.range(-0.4, 0.4), q = Math.sqrt(1 - z * z);
      pl.push([[Math.cos(a) * q, z, Math.sin(a) * q], this.rng.range(0.74, 1)]);
    }
    const s = ico(detail), start = this.count;
    this.push(p, o.rot ?? [this.rng.range(-0.3, 0.3), this.rng.range(0, TAU), this.rng.range(-0.3, 0.3)], r);
    const shade = pl.map(() => this.rng.range(0.9, 1.08));
    for (const d of s.v) {
      let best = 1e9, bi = 0;
      for (let i = 0; i < pl.length; i++) {
        const k = d[0] * pl[i][0][0] + d[1] * pl[i][0][1] + d[2] * pl[i][0][2];
        if (k > 0.05) { const t = pl[i][1] / k; if (t < best) { best = t; bi = i; } }
      }
      best = Math.min(best, 1.12);
      let cc: RGB = [base[0] * shade[bi], base[1] * shade[bi], base[2] * shade[bi]];
      if (top) cc = mixRGB(cc, top, pl[bi][0][1] > topAmt || d[1] * best > topAmt + 0.15 ? 1 : 0);
      this.vert([d[0] * best, d[1] * best, d[2] * best], pl[bi][0], cc, glow);
    }
    for (let i = 0; i < s.i.length; i += 3) this.tri(start + s.i[i], start + s.i[i + 1], start + s.i[i + 2]);
    return this.pop();
  }

  /** Smooth lumpy blob. */
  blob(p: V3, r: V3, c: Col, o: { detail?: number; lump?: number; c2?: Col; glow?: number; rot?: V3 } = {}) {
    const { detail = 2, lump = 0.06, glow = 0 } = o;
    const a = rgb(c), b = o.c2 ? rgb(o.c2) : a, s = ico(detail), start = this.count, ph = this.rng.range(0, 9);
    this.push(p, o.rot ?? [0, 0, 0], r);
    for (const d of s.v) {
      const k = 1 + lump * Math.sin(d[0] * 5 + ph) * Math.cos(d[1] * 4 + ph * 2) + lump * 0.6 * Math.sin(d[2] * 7 - ph);
      this.vert([d[0] * k, d[1] * k, d[2] * k], d, mixRGB(b, a, d[1] * 0.5 + 0.5), glow);
    }
    for (let i = 0; i < s.i.length; i += 3) this.tri(start + s.i[i], start + s.i[i + 1], start + s.i[i + 2]);
    return this.pop();
  }

  /** Slightly irregular box with bevelled edges. */
  box(p: V3, half: V3, c: Col, o: { bevel?: number; jitter?: number; glow?: number; rot?: V3; top?: Col } = {}) {
    const bev = Math.min(o.bevel ?? 0.06, half[0] * 0.6, half[1] * 0.6, half[2] * 0.6), j = o.jitter ?? 0.03;
    const cc = rgb(c), top = o.top ? rgb(o.top) : cc;
    this.push(p, o.rot ?? [0, 0, 0]);
    const jit: V3[] = Array.from({ length: 8 }, () => [this.rng.range(-j, j), this.rng.range(-j, j), this.rng.range(-j, j)]);
    const faces: [V3, V3, V3][] = [
      [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
    ];
    const corner = (s: V3) => jit[(s[0] > 0 ? 1 : 0) + (s[1] > 0 ? 2 : 0) + (s[2] > 0 ? 4 : 0)];
    const ids: Record<string, number> = {};
    faces.forEach(([n, u, w], fi) => {
      const q: number[] = [], shade = this.rng.range(0.95, 1.05), k = n[1] > 0 ? top : cc;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const s: V3 = [n[0] + u[0] * a + w[0] * b, n[1] + u[1] * a + w[1] * b, n[2] + u[2] * a + w[2] * b];
        const jj = corner(s);
        const pt: V3 = [0, 1, 2].map((i) => s[i] * half[i] - (n[i] === 0 ? s[i] * bev : 0) + jj[i]) as V3;
        const id = this.vert(pt, n, [k[0] * shade, k[1] * shade, k[2] * shade], o.glow ?? 0);
        q.push(id); ids[`${fi}:${s.join()}`] = id;
      }
      this.tri(q[0], q[1], q[2]); this.tri(q[0], q[2], q[3]);
    });
    // Bevel strips along the 12 edges, then the 8 corners.
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
      const na = faces[a][0], nb = faces[b][0];
      if (na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2] !== 0) continue;
      const ax = [0, 1, 2].find((i) => na[i] === 0 && nb[i] === 0)!;
      const s0 = [na[0] + nb[0], na[1] + nb[1], na[2] + nb[2]] as V3, s1 = [...s0] as V3; s0[ax] = -1; s1[ax] = 1;
      const A0 = ids[`${a}:${s0}`], A1 = ids[`${a}:${s1}`], B0 = ids[`${b}:${s0}`], B1 = ids[`${b}:${s1}`];
      const cr = [na[1] * nb[2] - na[2] * nb[1], na[2] * nb[0] - na[0] * nb[2], na[0] * nb[1] - na[1] * nb[0]];
      if (cr[ax] > 0) { this.tri(A0, B0, B1); this.tri(A0, B1, A1); } else { this.tri(A0, B1, B0); this.tri(A0, A1, B1); }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      const s = [x, y, z].join();
      const a = ids[`${x > 0 ? 0 : 1}:${s}`], b = ids[`${y > 0 ? 2 : 3}:${s}`], d = ids[`${z > 0 ? 4 : 5}:${s}`];
      if (x * y * z > 0) this.tri(a, b, d); else this.tri(a, d, b);
    }
    return this.pop();
  }

  /** Tapered, slightly wobbly tube through points. Trunks, logs, limbs, rope. */
  tube(pts: V3[], radii: number[], c: Col | ((t: number, a: number) => RGB), o: { sides?: number; wobble?: number; cap?: Col; glow?: number; steps?: number; swayTo?: number } = {}) {
    const sides = o.sides ?? 7, wob = o.wobble ?? 0.08, steps = o.steps ?? Math.max(1, (pts.length - 1) * (pts.length > 2 ? 3 : 1));
    const curve = pts.length > 2 ? new THREE.CatmullRomCurve3(pts.map(v3)) : new THREE.LineCurve3(v3(pts[0]), v3(pts[1])) as THREE.Curve<THREE.Vector3>;
    const colf = typeof c === 'function' ? c : (() => { const k = rgb(c); return () => k; })();
    const phase = Array.from({ length: sides }, () => 1 + this.rng.range(-wob, wob));
    const start = this.count;
    let prevN = new THREE.Vector3(0.3, 0, 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, P = curve.getPoint(t), T = curve.getTangent(t).normalize();
      const N = prevN.clone().addScaledVector(T, -prevN.dot(T)).normalize(), B = T.clone().cross(N); prevN = N;
      const f = t * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(f)), r = radii.length > 1 ? lerp(radii[k], radii[k + 1], f - k) : radii[0];
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * TAU, d = N.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
        const q = r * phase[s];
        this.vert([P.x + d.x * q, P.y + d.y * q, P.z + d.z * q], [d.x, d.y, d.z], colf(t, a), o.glow ?? 0, this.sway + (o.swayTo ?? 0) * t * t);
      }
    }
    for (let i = 0; i < steps; i++) for (let s = 0; s < sides; s++) {
      const a = start + i * sides + s, b = start + i * sides + ((s + 1) % sides), d = a + sides, e = b + sides;
      this.tri(a, b, e); this.tri(a, e, d);
    }
    // Caps.
    for (const end of [0, 1]) {
      const P = curve.getPoint(end), T = curve.getTangent(end).multiplyScalar(end ? 1 : -1), n: V3 = [T.x, T.y, T.z];
      const cc = o.cap ? rgb(o.cap) : colf(end, 0), ctr = this.vert([P.x, P.y, P.z], n, cc, o.glow ?? 0, this.sway + (o.swayTo ?? 0) * end);
      const ring: number[] = [];
      const r = (end ? radii[radii.length - 1] : radii[0]);
      if (r < 0.015) continue;
      const base = (start + (end ? steps * sides : 0)) * 3;
      const inv = this.m.clone().invert();
      for (let s = 0; s < sides; s++) {
        const q = new THREE.Vector3(this.pos[base + s * 3], this.pos[base + s * 3 + 1], this.pos[base + s * 3 + 2]).applyMatrix4(inv);
        ring.push(this.vert([q.x, q.y, q.z], n, cc, o.glow ?? 0, this.sway + (o.swayTo ?? 0) * end));
      }
      for (let s = 0; s < sides; s++) end ? this.tri(ctr, ring[s], ring[(s + 1) % sides]) : this.tri(ctr, ring[(s + 1) % sides], ring[s]);
    }
    return this;
  }

  /** Surface of revolution around Y: [radius, height] profile, with optional scalloped rim and droop. */
  lathe(prof: [number, number][], c: Col | ((t: number, a: number) => RGB), o: { sides?: number; wob?: number; glow?: number | ((t: number) => number); scallop?: [number, number]; sway?: (t: number) => number; close?: boolean } = {}) {
    const sides = o.sides ?? 14, wob = o.wob ?? 0.03, colf = typeof c === 'function' ? c : (() => { const k = rgb(c); return () => k; })();
    const ph = this.rng.range(0, 9), start = this.count, n = prof.length;
    // Profiles may run either way; keep the outside facing out.
    const drop = prof[n - 1][1] - prof[0][1], inv = drop < -1e-6 || (Math.abs(drop) <= 1e-6 && prof[n - 1][0] > prof[0][0]) ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), a0 = prof[Math.max(0, i - 1)], b0 = prof[Math.min(n - 1, i + 1)];
      const dr = (b0[0] - a0[0]) * inv, dy = (b0[1] - a0[1]) * inv, l = Math.hypot(dr, dy) || 1;
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * TAU, w = 1 + wob * Math.sin(a * 3 + ph) + wob * 0.7 * Math.sin(a * 5 - ph * 2);
        const sc = o.scallop ? Math.sin(a * o.scallop[0] + ph) * o.scallop[1] * t * t : 0;
        const r = prof[i][0] * w * (1 + sc * 0.6);
        this.vert([Math.cos(a) * r, prof[i][1] + sc, Math.sin(a) * r], [(Math.cos(a) * dy) / l, -dr / l, (Math.sin(a) * dy) / l],
          colf(t, a), typeof o.glow === 'function' ? o.glow(t) : o.glow ?? 0, this.sway + (o.sway ? o.sway(t) : 0));
      }
    }
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < sides; s++) {
      const a = start + i * sides + s, b = start + i * sides + ((s + 1) % sides), d = a + sides, e = b + sides;
      if (inv > 0) { this.tri(a, d, e); this.tri(a, e, b); } else { this.tri(a, e, d); this.tri(a, b, e); }
    }
    return this;
  }

  /** Closed, flattened shape swept along a curve: flames, petals, ribbons, ears, wings, leaves. */
  sweep(o: SweepOpts) {
    const steps = o.steps ?? 12, sides = o.sides ?? 8, up = v3(o.up ?? [0, 0, 1]);
    const curve = o.spine.length > 2 ? new THREE.CatmullRomCurve3(o.spine.map(v3)) : new THREE.LineCurve3(v3(o.spine[0]), v3(o.spine[1])) as THREE.Curve<THREE.Vector3>;
    const start = this.count, saveBone = this.bone;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, P = curve.getPoint(t), T = curve.getTangent(t).normalize();
      const N = up.clone().addScaledVector(T, -up.dot(T)).normalize(), S = N.clone().cross(T);
      const w = Math.max(0.0008, o.width(t)), h = Math.max(0.0006, o.thick(t)), g = o.glow ? o.glow(t) : 0;
      let b0 = this.bone, b1 = this.bone, f = 0;
      if (o.bones) { const q = t * (o.bones.length - 1), k = Math.min(o.bones.length - 2, Math.floor(q)); if (o.bones.length > 1) { b0 = o.bones[k]; b1 = o.bones[k + 1]; f = q - k; } else b0 = b1 = o.bones[0]; }
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * TAU, ca = Math.cos(a), sa = Math.sin(a), edge = Math.abs(ca);
        const p: V3 = [P.x + S.x * ca * w + N.x * sa * h, P.y + S.y * ca * w + N.y * sa * h, P.z + S.z * ca * w + N.z * sa * h];
        const nx = S.clone().multiplyScalar(ca * h).addScaledVector(N, sa * w).normalize();
        const id = this.vert(p, [nx.x, nx.y, nx.z], o.color(t, edge), g);
        this.bi[id * 4] = b0; this.bi[id * 4 + 1] = b1; this.bw[id * 4] = 1 - f; this.bw[id * 4 + 1] = f;
      }
    }
    for (let i = 0; i < steps; i++) for (let s = 0; s < sides; s++) {
      const a = start + i * sides + s, b = start + i * sides + ((s + 1) % sides), d = a + sides, e = b + sides;
      this.tri(a, b, e); this.tri(a, e, d);
    }
    this.bone = saveBone;
    return this;
  }

  /** Pointed crystal shard growing along +Y. */
  crystal(p: V3, r: number, h: number, c: Col, c2: Col, o: { sides?: number; rot?: V3; glow?: number } = {}) {
    const sides = o.sides ?? 5, A = rgb(c), B = rgb(c2), g = o.glow ?? 0.4;
    this.push(p, o.rot ?? [0, 0, 0]);
    const ph = this.rng.range(0, TAU);
    const ring = (rr: number, y: number) => Array.from({ length: sides }, (_, s) => { const a = ph + (s / sides) * TAU; return [Math.cos(a) * rr, y, Math.sin(a) * rr] as V3; });
    const r0 = ring(r * 0.72, 0), r1 = ring(r, h * 0.62), tip: V3 = [r * 0.15, h, 0], bot: V3 = [0, -r * 0.4, 0];
    for (let s = 0; s < sides; s++) {
      const e = (s + 1) % sides, k = this.rng.range(0.86, 1.14), am = ph + ((s + 0.5) / sides) * TAU;
      const n: V3 = [Math.cos(am), 0.1, Math.sin(am)], n2: V3 = [Math.cos(am) * 0.75, 0.65, Math.sin(am) * 0.75];
      const sh = (q: RGB): RGB => [q[0] * k, q[1] * k, q[2] * k];
      const a = this.vert(r0[s], n, sh(A), g * 0.5), b = this.vert(r0[e], n, sh(A), g * 0.5), d = this.vert(r1[e], n, sh(mixRGB(A, B, 0.6)), g), f = this.vert(r1[s], n, sh(mixRGB(A, B, 0.6)), g);
      this.tri(a, f, d); this.tri(a, d, b);
      const x = this.vert(r1[s], n2, sh(B), g), y = this.vert(r1[e], n2, sh(B), g), z = this.vert(tip, n2, sh(mixRGB(B, [1, 1, 1], 0.35)), g);
      this.tri(x, z, y);
      const u = this.vert(r0[s], [0, -1, 0], A), v = this.vert(r0[e], [0, -1, 0], A), w = this.vert(bot, [0, -1, 0], A);
      this.tri(u, v, w);
    }
    return this.pop();
  }

  /** Leaf-cluster cards spread over a blob. Their normals point out from the blob, so clumps light like soft paint dabs. */
  leaves(p: V3, r: V3, n: number, size: number, cTop: Col, cBot: Col, o: { sway?: number; glow?: number; cut?: number } = {}) {
    const A = rgb(cTop), B = rgb(cBot);
    for (let i = 0; i < n; i++) {
      const y = 1 - (i + this.rng.next()) / n * (o.cut ?? 1.65), a = i * 2.39996 + this.rng.range(-0.5, 0.5), q = Math.sqrt(Math.max(0, 1 - y * y));
      const d = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q), rr = this.rng.range(0.82, 1.04);
      const c = new THREE.Vector3(p[0] + d.x * r[0] * rr, p[1] + d.y * r[1] * rr, p[2] + d.z * r[2] * rr);
      const s = size * this.rng.range(0.75, 1.25);
      // Lean cards towards the camera-ish hemisphere so silhouettes stay full from every angle.
      const f = d.clone().add(new THREE.Vector3(this.rng.range(-0.5, 0.5), this.rng.range(-0.1, 0.7), this.rng.range(-0.5, 0.5))).normalize();
      const u = new THREE.Vector3(0, 1, 0).cross(f).normalize(), w = f.clone().cross(u), rot = this.rng.range(0, TAU);
      const U = u.clone().multiplyScalar(Math.cos(rot)).addScaledVector(w, Math.sin(rot)), W = w.clone().multiplyScalar(Math.cos(rot)).addScaledVector(u, -Math.sin(rot));
      const k = Math.max(0, Math.min(1, y * 0.5 + 0.5 + this.rng.range(-0.18, 0.18))), cc = mixRGB(B, A, k);
      const nn: V3 = [d.x, d.y + 0.25, d.z];
      const tile = this.rng.int(0, 3), ox = (tile % 2) * 0.5, oy = tile > 1 ? 0.5 : 0;
      const id = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => {
        const v = this.vert([c.x + (U.x * x + W.x * z) * s, c.y + (U.y * x + W.y * z) * s, c.z + (U.z * x + W.z * z) * s], nn, cc, o.glow ?? 0, o.sway ?? 0.12);
        this.uv[v * 2] = ox + (x * 0.5 + 0.5) * 0.5; this.uv[v * 2 + 1] = oy + (z * 0.5 + 0.5) * 0.5;
        return v;
      });
      this.idx.push(id[0], id[1], id[2], id[0], id[2], id[3]);
    }
    return this;
  }
  uv: number[] = [];

  build(skinned = false) {
    const g = new THREE.BufferGeometry(), n = this.count;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    if (skinned) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.bi, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.bw, 4));
    } else g.setAttribute('aux', new THREE.Float32BufferAttribute(this.aux, 2));
    if (!skinned) {
      const uv = new Float32Array(n * 2);
      for (let i = 0; i < n * 2; i++) uv[i] = this.uv[i] ?? -1;
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
