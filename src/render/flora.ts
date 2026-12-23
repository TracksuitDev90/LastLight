/** Trees, undergrowth, rocks, meadow. */
import * as THREE from 'three';
import { Rng, noise2, hex } from '../core/math';
import { getValley, heightAt, roadDist, streamDist, toXZ, edgeR, POIS, OUTPOST } from '../sim/terrain';
import { paint, paintDepth } from './paint';
import { Scatter, type Item } from './scatter';
import { tree, small, tuft, flower, boulder, sprig, litter, type SmallKind, type TreeKind } from './models/plants';
import { ruin } from './models/buildings';
import { Builder } from './geo';

export interface NodeView { id: number; items: Item[]; res: string }
export class Flora {
  group = new THREE.Group(); trees: (Item & { i: number })[] = []; private sets: { s: Scatter; near?: boolean; grass?: boolean }[] = []; nodes: NodeView[] = [];
  constructor(leaf: THREE.Texture) {
    const V = getValley(), rng = new Rng(8), wood = paint({ double: true, leaf, sway: true, see: true, inst: true }), depth = paintDepth(leaf), low = paint({ double: true, leaf, sway: true, inst: true }), rockM = paint({ see: true, inst: true });
    const none: Item['tint'] = [1, 1, 1, 0], tint = (): Item['tint'] => [rng.range(0.86, 1.1), rng.range(0.88, 1.08), rng.range(0.9, 1.12), 1];
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, items: Item[], o: ConstructorParameters<typeof Scatter>[3] & { grass?: boolean } = {}) => { if (!items.length) return; const s = new Scatter(geo, mat, items, o); this.group.add(s.mesh); this.sets.push({ s, grass: o.grass }); return s; };
    const byKind = new Map<string, Item[]>();
    V.trees.forEach((t, i) => { const it = { x: t.x, y: heightAt(t.x, t.z) - 0.1, z: t.z, s: t.s, r: t.r, tint: tint(), i }; this.trees[i] = it; const k = `${t.kind}-${1 + (i % 2)}`; (byKind.get(k) ?? byKind.set(k, []).get(k)!).push(it); });
    for (const [k, items] of byKind) { const [kind, sd] = k.split('-'); add(tree(kind as TreeKind, +sd), wood, items, { shadow: true, depth }); }
    const sm = new Map<string, Item[]>(); for (const t of V.small) { const k = `${t.kind}-${t.kind === 'bush' ? t.v : 1}`; (sm.get(k) ?? sm.set(k, []).get(k)!).push({ x: t.x, y: heightAt(t.x, t.z) - 0.04, z: t.z, s: t.s, r: t.r, tint: tint() }); }
    for (const [k, items] of sm) { const [kind, sd] = k.split('-'); add(small(kind as SmallKind, +sd), low, items, { shadow: kind === 'bush', depth }); }
    for (let v = 1; v <= 4; v++) add(boulder(v), rockM, V.rocks.filter((r) => r.v === v).map((r) => ({ x: r.x, y: heightAt(r.x, r.z) - 0.18 * r.s, z: r.z, s: r.s, sy: r.s * rng.range(0.8, 1.25), r: r.r, tint: tint() })), { shadow: true });
    for (const q of V.ruins) { const m = new THREE.Mesh(ruin(q.kind, q.seed), paint({ double: true, leaf, see: true, sway: true })); m.position.set(q.x, heightAt(q.x, q.z) - 0.05, q.z); m.rotation.y = q.r; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = depth; this.group.add(m); }

    // Gathering spots: a few pieces each, taken away as they are used up.
    const logs: Item[] = [], stones: Item[] = [], berries: Item[] = [];
    for (const n of V.nodes) {
      const list: Item[] = [], c = n.res === 'berry' ? 3 : 4; for (let i = 0; i < c; i++) { const a = (i / c) * 6.28 + n.id, d = i ? 0.75 : 0.1, x = n.x + Math.cos(a) * d, z = n.z + Math.sin(a) * d; list.push({ x, y: heightAt(x, z) - 0.02, z, s: rng.range(0.8, 1.05) * (n.res === 'berry' ? 1.05 : 1), r: rng.range(0, 6.28), tint: none }); }
      (n.res === 'wood' ? logs : n.res === 'stone' ? stones : berries).push(...list); this.nodes.push({ id: n.id, items: list, res: n.res });
    }
    const lg = new Builder(3); lg.tube([[-0.85, 0.24, 0], [0, 0.26, 0.05], [0.85, 0.24, 0]], [0.25, 0.23, 0.22], '#9a6a55', { sides: 9, cap: '#f0cfa0' }); lg.tube([[-0.7, 0.2, 0.44], [0.75, 0.2, 0.36]], [0.19, 0.18], '#855646', { sides: 8, cap: '#e8bf90' }); lg.tube([[-0.5, 0.56, 0.2], [0.8, 0.55, 0.25]], [0.18, 0.17], '#a87860', { sides: 8, cap: '#f6d9ae' }); add(lg.build(), low, logs, { shadow: true });
    const st = new Builder(6); st.rock([0, 0.3, 0], [0.55, 0.55, 0.5], '#c9c4e2', { planes: 9, detail: 2, top: '#f2effc', topAmt: 0.75 }); st.rock([0.45, 0.14, 0.25], [0.3, 0.26, 0.28], '#aaa4cc', { planes: 9, detail: 2, top: '#e4e0f6' }); add(st.build(), low, stones, { shadow: true });
    add(small('berry', 1), low, berries, { shadow: true, depth });

    // Meadow.
    const G: [number, number, number][] = [hex('#8478de'), hex('#58b85a'), hex('#d8bd4c')], grass: Item[] = [], fl: Item[] = [], FC = ['#ff8fc8', '#ffffff', '#b79bff', '#ffd95e', '#7fd8ff'].map(hex);
    for (let i = 0; i < 42000 && grass.length < 15000; i++) {
      const a = rng.range(0, 6.283), r = 55 * Math.sqrt(rng.next()), u = Math.cos(a) * r, v = Math.sin(a) * r, cl = noise2(u * 0.24 + 5, v * 0.24 + 9, 13); if (cl < 0.47 || r > edgeR(u, v) - 1.2) continue; if (r < 4 || roadDist(u, v) < 1.9 || streamDist(u, v) < 3.7) continue; const [x, z] = toXZ(u, v), y = heightAt(x, z);
      if (Math.abs(heightAt(x + 0.6, z) - heightAt(x - 0.6, z)) + Math.abs(heightAt(x, z + 0.6) - heightAt(x, z - 0.6)) > 0.75) continue; if (Math.hypot(x - OUTPOST[0], z - OUTPOST[1]) < 6 || POIS.some((p) => Math.hypot(p.x - x, p.z - z) < 2.6)) continue;
      let b = 0.52 + (noise2(u * 0.055 + 3, v * 0.055 + 8, 21) - 0.5) * 0.55 - sm2(14, 40, -u) * 0.42 + sm2(20, 34, v) * 0.36 - sm2(18, 40, -v) * 0.22; b = Math.max(0, Math.min(1, b + rng.range(-0.12, 0.12))); const c = b < 0.5 ? mix(G[0], G[1], b * 2) : mix(G[1], G[2], b * 2 - 1), k = rng.range(0.82, 1.12);
      grass.push({ x, y: y - 0.03, z, s: rng.range(0.7, 1.25) * (0.8 + cl * 0.5), r: rng.range(0, 6.28), tint: [c[0] * k, c[1] * k, c[2] * k, 1] });
      if (cl > 0.62 && rng.chance(0.2)) { const f = FC[Math.floor(noise2(u * 0.12, v * 0.12, 40) * 4.99)]; fl.push({ x: x + 0.3, y: y - 0.02, z, s: rng.range(0.8, 1.35), r: rng.range(0, 6.28), tint: [f[0], f[1], f[2], 1] }); }
    }
    // Short lawn everywhere the ground is open, thinning towards the paths.
    const lawn: Item[] = []; for (let i = 0; i < 40000 && lawn.length < 24000; i++) {
      const a = rng.range(0, 6.283), r = 53 * Math.sqrt(rng.next()), u = Math.cos(a) * r, v = Math.sin(a) * r; if (r < 3.4 || r > edgeR(u, v) - 1 || roadDist(u, v) < 1.55 || streamDist(u, v) < 3.5) continue; const [x, z] = toXZ(u, v); if (Math.hypot(x - OUTPOST[0], z - OUTPOST[1]) < 5) continue;
      const c = blade(u, v, rng.range(-0.1, 0.1)), k = rng.range(0.92, 1.28); lawn.push({ x, y: heightAt(x, z), z, s: rng.range(0.8, 1.5), r: rng.range(0, 6.28), tint: [c[0] * k, c[1] * k, c[2] * k, 1] });
    }
    // Pebbles gather along paths and banks; every tree stands in its own fallen leaves.
    const peb: Item[] = [], fallen: Item[] = []; for (let i = 0; i < 16000 && peb.length < 1500; i++) { const a = rng.range(0, 6.283), r = 50 * Math.sqrt(rng.next()), u = Math.cos(a) * r, v = Math.sin(a) * r, rd = roadDist(u, v), sd = streamDist(u, v); if (r > edgeR(u, v) - 1 || !(rd > 0.7 && rd < 2.1 || sd > 3.2 && sd < 4.5)) continue; const [x, z] = toXZ(u, v), k = rng.range(0.62, 0.95); peb.push({ x, y: heightAt(x, z) - 0.01, z, s: rng.range(0.5, 1.5) * (sd < 5 ? 1.35 : 0.85), r: rng.range(0, 6.28), tint: [k, k * 0.95, k * 1.08, 1] }); }
    const FALL: Record<string, string> = { rose: '#ff9fce', crimson: '#f0467f', violet: '#c78bff', azure: '#8fc4ff', amber: '#ffb63d', lime: '#c6ea3c', teal: '#5fd6af', willow: '#bfe84a', shelf: '#ff9d4a' };
    for (const t of V.trees) { const h = FALL[t.kind]; if (!h) continue; const c = hex(h); for (let i = 0; i < 11; i++) { const a = rng.range(0, 6.283), d = t.s * (0.5 + 2.7 * Math.sqrt(rng.next())), x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d, k = rng.range(0.8, 1.08); fallen.push({ x, y: heightAt(x, z) + 0.01, z, s: rng.range(0.7, 1.35), r: rng.range(0, 6.28), tint: [c[0] * k, c[1] * k, c[2] * k, 1] }); } }
    const flat = paint({ double: true, inst: true, plain: true }); add(litter('stone'), rockM, peb, { grass: true, max: 700 }); add(litter('leaf'), flat, fallen, { grass: true, max: 1100 });
    const up = 'N=normalize(vN); if(N.y<0.) N=-N;'; add(tuft(), paint({ double: true, sway: true, tread: true, surface: up, inst: true }), grass, { grass: true, max: 6500 }); add(sprig(), paint({ double: true, sway: true, tread: true, surface: up, inst: true }), lawn, { grass: true, max: 11000 }); add(flower(), paint({ double: true, sway: true, tread: true, surface: up, inst: true }), fl, { grass: true, max: 900 });
  }
  /** Hide meadow under buildings, and trees that have been cleared. */
  mask(cleared: number[], solid: (x: number, z: number) => boolean) { this.trees.forEach((t, i) => (t.hide = cleared.includes(i))); for (const q of this.sets) if (q.grass) for (const it of q.s.items) it.hide = solid(it.x, it.z); this.touch(); }
  setNode(id: number, frac: number) { const n = this.nodes[id], k = Math.ceil(frac * n.items.length); let ch = false; n.items.forEach((it, i) => { const h = i >= k; if (!!it.hide !== h) { it.hide = h; ch = true; } }); if (ch) this.touch(); }
  touch() { for (const q of this.sets) q.s.dirty = true; }
  private cx = 1e9; private cz = 0; private cw = 0; private cy = 0;
  cull(x: number, z: number, yaw: number, w: number, h: number, density: number) {
    const moved = Math.hypot(x - this.cx, z - this.cz) > 1.5 || Math.abs(w - this.cw) > 1 || Math.abs(yaw - this.cy) > 0.08; if (moved) { this.cx = x; this.cz = z; this.cw = w; this.cy = yaw; }
    const fx = Math.sin(yaw), fz = Math.cos(yaw), pad = 9 + Math.abs(Math.sin(yaw * 2) * 0); for (const q of this.sets) if (moved || q.s.dirty) q.s.cull(this.cx, this.cz, fx, fz, q.grass ? w + 2.5 : w + pad, q.grass ? h + 3 : h + pad, q.grass ? density : 1);
  }
}
/** The meadow's own colour at a point: violet, green or gold. */
function blade(u: number, v: number, j: number) { const G = MEADOW; let b = 0.52 + (noise2(u * 0.055 + 3, v * 0.055 + 8, 21) - 0.5) * 0.55 - sm2(14, 40, -u) * 0.42 + sm2(20, 34, v) * 0.36 - sm2(18, 40, -v) * 0.22; b = Math.max(0, Math.min(1, b + j)); return b < 0.5 ? mix(G[0], G[1], b * 2) : mix(G[1], G[2], b * 2 - 1); }
const MEADOW = [hex('#8478de'), hex('#58b85a'), hex('#d8bd4c')];
const sm2 = (a: number, b: number, t: number) => { const q = Math.max(0, Math.min(1, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
const mix = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
