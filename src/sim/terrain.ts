/**
 * The valley. One deterministic height function shared by the simulation (walking, building) and the renderer.
 *
 * It is laid out in "view" coordinates: u runs to screen-right and v runs up-screen from the default camera,
 * so cliffs sit at the back and the open edge faces the player.
 */
import { Rng, clamp, fbm2, lerp, noise2, smooth } from '../core/math';
import type { Species } from '../data/species';
import type { Res } from '../data/res';

export const HALF = 64, N = 128;
const R2 = Math.SQRT1_2;
export const toXZ = (u: number, v: number): [number, number] => [(u - v) * R2, (-u - v) * R2];
export const toUV = (x: number, z: number): [number, number] => [(x - z) * R2, -(x + z) * R2];

type P2 = [number, number];
const STREAM: P2[] = [[10, 62], [12, 46], [12, 36], [16, 27], [12.5, 17], [15.5, 6], [13, -6], [16.5, -18], [13, -30], [15, -44], [13, -66]];
/** Ways in. Each is a path from the edge of the world to the Heartlight. */
export type Dir = 'west' | 'east' | 'south';
export const ROADS: Record<Dir, P2[]> = {
  west: [[-74, -7], [-52, -5], [-36, -8], [-22, -3], [0, 0]],
  east: [[74, 6], [56, 5], [44, 2], [30, 4], [15.2, 3], [0, 0]],
  south: [[-12, -74], [-10, -54], [-14, -38], [-6, -22], [0, 0]],
};
export const DIRS: Dir[] = ['west', 'east', 'south'];
export const OUTPOST = toXZ(43, 8);
export const spawnAt = (d: Dir): [number, number] => { const p = ROADS[d][1]; return toXZ(p[0] * 0.985, p[1] * 0.985); };

export interface Poi { id: string; name: string; found: string; x: number; z: number; lure?: Species; amt?: number; loot: Partial<Record<Res, number>> }
const poi = (id: string, u: number, v: number, name: string, found: string, loot: Poi['loot'], lure?: Species, amt = 34): Poi => { const [x, z] = toXZ(u, v); return { id, name, found, x, z, loot, lure, amt }; };
export const POIS: Poi[] = [
  poi('shrine', -34, 14, 'Sunken shrine', 'Someone lit candles here, a very long time ago. The wax is still warm.', { glow: 16, stone: 10 }),
  poi('grove', -13, 23, 'Whispering grove', 'The oldest trees lean in to listen. Something sleepy has been nesting here.', { wood: 18, berry: 14 }, 'nature'),
  poi('vents', 31, 21, 'Warm ground', 'Steam between the stones, and footprints that have burned into them.', { stone: 22, glow: 6 }, 'magma'),
  poi('hollow', -29, -25, 'Drowned hollow', 'Mist pools here even at noon. You have the feeling of being looked at.', { berry: 16, wood: 10 }, 'fog'),
  poi('crag', 33, -21, 'Stormcrag', 'Scorched rock, and one very large nest. Whoever lives here is out, and annoyed.', { stone: 14, glow: 12 }, 'storm'),
];

function polyDist(line: P2[], u: number, v: number) {
  let best = 1e9, bt = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1], dx = bx - ax, dy = by - ay;
    const t = clamp(((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy)), d = Math.hypot(u - ax - dx * t, v - ay - dy * t);
    if (d < best) { best = d; bt = i + t; }
  }
  return [best, bt] as const;
}
/** Catmull-Rom resample, so stream and roads curve. */
function curve(line: P2[], per = 6): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < line.length - 1; i++) {
    const p0 = line[Math.max(0, i - 1)], p1 = line[i], p2 = line[i + 1], p3 = line[Math.min(line.length - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(line[line.length - 1]);
  return out;
}
export const streamLine = curve(STREAM);
export const roadLines: Record<Dir, P2[]> = { west: curve(ROADS.west), east: curve(ROADS.east), south: curve(ROADS.south) };
export const streamDist = (u: number, v: number) => polyDist(streamLine, u, v)[0];
export function roadDist(u: number, v: number) { return Math.min(...DIRS.map((d) => polyDist(roadLines[d], u, v)[0])); }

export const FALL_V = 34.5;
export const waterLevel = (v: number) => (v > FALL_V ? 5.35 : -0.34);
export const edgeR = (u: number, v: number) => { const a = Math.atan2(v, u); return 54 + 4 * Math.sin(a * 3 + 1) + 2.5 * Math.sin(a * 7 + 2) + 1.5 * Math.sin(a * 13); };

function rawHeight(u: number, v: number) {
  const r = Math.hypot(u, v), wob = (noise2(u * 0.11 + 9, v * 0.11 + 3, 5) - 0.5) * 7, road = roadDist(u, v), rm = smooth(2.4, 7, road);
  let h = (fbm2(u * 0.06 + 4, v * 0.06 + 7, 2) - 0.5) * 1.5 * smooth(13, 30, r);
  h += smooth(27.5, 30.5, v + wob * 0.55) * 2.7 + smooth(35, 38, v + wob * 0.4) * 3.6;
  h += smooth(33, 38, -u + wob * 0.6) * 2.4 * rm + smooth(43, 47, -u + wob) * 2.2 * rm;
  h += smooth(25, 29, u + wob * 0.4) * 0.9 + smooth(44, 48, u + v * 0.3 + wob) * 1.8 * rm;
  h -= smooth(25, 33, -v + wob * 0.6) * 1.1;
  const crag = Math.hypot(u - 36, v + 24); h += smooth(8, 3, crag) * 3.4;
  h = lerp(Math.min(h, h * 0.35 + 0.1), h, rm);
  return h;
}
export function heightUV(u: number, v: number) {
  const r = Math.hypot(u, v);
  let h = rawHeight(u, v);
  const d = streamDist(u, v), wl = waterLevel(v), bed = wl - 0.95;
  const carve = smooth(1.3, 3.7, d);
  if (v > FALL_V - 1.2 && v < FALL_V + 1.6 && d < 5) h = lerp(lerp(-1.3, 4.4, smooth(FALL_V - 0.7, FALL_V + 0.7, v)), h, carve); else h = lerp(bed, h, carve);
  const R = edgeR(u, v);
  if (r > R - 1) { const bridge = 1 - smooth(2.2, 4.4, roadDist(u, v)); h = lerp(h, Math.min(h, -26 + 6 * noise2(u * 0.3, v * 0.3, 3)), smooth(R, R + 5.5, r) * (1 - bridge)); }
  return h;
}
const GN = 161, GH = 80; // cached lattice at 1 m
let lattice: Float32Array | null = null;
function lat() { if (!lattice) { lattice = new Float32Array(GN * GN); for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) { const [u, v] = toUV(i - GH, j - GH); lattice[j * GN + i] = heightUV(u, v); } } return lattice; }
/** Ground height, bilinear from the lattice so visuals and simulation agree exactly. */
export function heightAt(x: number, z: number) {
  const L = lat(), fx = clamp(x + GH, 0, GN - 1.001), fz = clamp(z + GH, 0, GN - 1.001), i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j, k = j * GN + i;
  return lerp(lerp(L[k], L[k + 1], a), lerp(L[k + GN], L[k + GN + 1], a), b);
}
export const BRIDGE = { u: 15.2, v: 3, half: 4.2, w: 1.9 };
/** Standing height: like the ground, but bridges hold you up. */
export function floorAt(x: number, z: number) {
  const h = heightAt(x, z), [u, v] = toUV(x, z);
  if (Math.abs(v - BRIDGE.v - (u - BRIDGE.u) * -0.03) < BRIDGE.w && Math.abs(u - BRIDGE.u) < BRIDGE.half) return Math.max(h, 0.22 + 0.3 * (1 - ((u - BRIDGE.u) / BRIDGE.half) ** 2));
  return h;
}
export function waterDepth(x: number, z: number) { const [u, v] = toUV(x, z); if (streamDist(u, v) > 3.6) return 0; return Math.max(0, waterLevel(v) - floorAt(x, z)); }

export interface TreeSpot { x: number; z: number; kind: string; s: number; r: number }
export interface NodeSpot { id: number; res: Res; x: number; z: number; max: number }
/** What is left of whoever lived here before. */
export interface Ruin { kind: 'wall' | 'pillar' | 'arch'; x: number; z: number; r: number; seed: number }
const RUINS: [Ruin['kind'], number, number, number, number][] = [['wall', -9.5, -9.5, 0.5, 1], ['pillar', -7.5, 10.5, 0, 2], ['pillar', 10.2, -8.5, 0, 1], ['wall', 8.6, 9.2, -0.7, 2], ['arch', -20, -3.4, 1.5, 1], ['wall', -17.5, 6.5, 2.2, 3], ['pillar', -22.5, 1.6, 0, 3], ['wall', 3, -18.5, 0.2, 2]];
export interface Valley { ruins: Ruin[]; trees: TreeSpot[]; nodes: NodeSpot[]; rocks: { x: number; z: number; s: number; r: number; v: number }[]; small: { x: number; z: number; kind: string; s: number; r: number; v: number }[]; nav: Uint8Array }

let valley: Valley | null = null;
export function getValley(): Valley {
  if (valley) return valley;
  const rng = new Rng(20411), trees: TreeSpot[] = [], nodes: NodeSpot[] = [], rocks: Valley['rocks'] = [], small: Valley['small'] = [];
  const clearOf = (u: number, v: number, stream: number, road: number, pois: number) => {
    const [x, z] = toXZ(u, v);
    return streamDist(u, v) > stream && roadDist(u, v) > road && POIS.every((p) => Math.hypot(p.x - x, p.z - z) > pois) && Math.hypot(OUTPOST[0] - x, OUTPOST[1] - z) > (pois > 3 ? 11 : 7);
  };
  const gap = (x: number, z: number, d: number, list: { x: number; z: number }[]) => list.every((t) => Math.hypot(t.x - x, t.z - z) > d);
  // Gathering spots first, so forests grow around them.
  const spots: [Res, number, number, number][] = [
    ['wood', -11, 9, 14], ['wood', -17, -9, 16], ['wood', 7, -15, 14], ['wood', -4, 20, 16], ['wood', -25, 4, 18], ['wood', 4, -27, 18], ['wood', 22, 13, 18],
    ['stone', 8, 12, 14], ['stone', -9, -15, 14], ['stone', -20, 13, 16], ['stone', 5, 25, 18], ['stone', 21, -8, 18], ['stone', -24, -16, 18],
    ['berry', -13, 1.5, 12], ['berry', 3, -11, 12], ['berry', -5, 14, 12], ['berry', -20, 20, 14], ['berry', 23, 5, 14], ['berry', -14, -25, 16],
  ];
  spots.forEach(([res, u, v, max], id) => { const [x, z] = toXZ(u, v); nodes.push({ id, res, x, z, max }); });
  const zone = (u: number, v: number): [string, number][] => {
    const n = noise2(u * 0.07 + 20, v * 0.07 + 11, 9);
    if (v > 26) return n > 0.5 ? [['crimson', 4], ['rose', 2], ['pine', 1.5], ['amber', 0.6]] : [['pine', 3], ['crimson', 2.4], ['violet', 1], ['teal', 1]];
    if (u < -24) return n > 0.5 ? [['violet', 3], ['azure', 2.4], ['lantern', 1.4], ['puff', 1]] : [['amber', 3], ['shelf', 2], ['rose', 2], ['crimson', 1]];
    if (u > 20) return n > 0.5 ? [['teal', 3], ['lime', 2], ['willow', 1.4], ['pine', 1]] : [['azure', 2], ['teal', 2], ['puff', 1.4], ['lantern', 1]];
    if (v < -20) return n > 0.5 ? [['azure', 2.6], ['violet', 2.4], ['lantern', 2], ['rose', 1]] : [['lime', 2.2], ['shelf', 1.6], ['rose', 2], ['teal', 1]];
    return [['rose', 3], ['lime', 2], ['willow', 1], ['puff', 0.8], ['shelf', 0.8]];
  };
  for (let i = 0; i < 5200 && trees.length < 215; i++) {
    const a = rng.range(0, 6.2832), r = 15 + 40 * Math.sqrt(rng.next()), u = Math.cos(a) * r, v = Math.sin(a) * r;
    if (r > edgeR(u, v) - 2.4) continue;
    if (r < 24 && !rng.chance(0.1)) continue;
    if (!clearOf(u, v, 4.3, r < 26 ? 4.6 : 3.6, 5.2)) continue;
    const [x, z] = toXZ(u, v);
    if (!gap(x, z, r < 24 ? 6 : 3.1, trees) || !gap(x, z, 3, nodes)) continue;
    // Keep trees off cliff faces.
    if (Math.abs(heightAt(x + 1, z) - heightAt(x - 1, z)) + Math.abs(heightAt(x, z + 1) - heightAt(x, z - 1)) > 1.7) continue;
    trees.push({ x, z, kind: rng.weighted(zone(u, v)), s: rng.range(0.82, 1.28) * (v > 30 ? 1.12 : 1), r: rng.range(0, 6.28) });
  }
  for (let i = 0; i < 1600 && rocks.length < 90; i++) {
    const a = rng.range(0, 6.2832), r = 17 + 39 * Math.sqrt(rng.next()), u = Math.cos(a) * r, v = Math.sin(a) * r, [x, z] = toXZ(u, v);
    const sl = Math.abs(heightAt(x + 1, z) - heightAt(x - 1, z)) + Math.abs(heightAt(x, z + 1) - heightAt(x, z - 1));
    const nearStream = streamDist(u, v) < 4.4 && streamDist(u, v) > 2.4;
    if (r > edgeR(u, v) + 1 || !(sl > 1.6 || (nearStream && rng.chance(0.4)) || rng.chance(0.03))) continue;
    if (roadDist(u, v) < 3.2 || !gap(x, z, 2.1, rocks) || !gap(x, z, 2, nodes) || !gap(x, z, 1.8, trees)) continue;
    rocks.push({ x, z, s: sl > 1.6 ? rng.range(0.9, 2.1) : rng.range(0.35, 0.8), r: rng.range(0, 6.28), v: rng.int(1, 4) });
  }
  const kinds: [string, number][] = [['bush', 5], ['fern', 5], ['bells', 3], ['glowcap', 2.4], ['succulent', 2]];
  for (let i = 0; i < 4000 && small.length < 230; i++) {
    const a = rng.range(0, 6.2832), r = 12 + 43 * Math.sqrt(rng.next()), u = Math.cos(a) * r, v = Math.sin(a) * r, [x, z] = toXZ(u, v), sd = streamDist(u, v);
    if (r > edgeR(u, v) - 1 || roadDist(u, v) < 2.4 || (r < 22 && !rng.chance(0.3))) continue;
    if (!gap(x, z, 1.5, small) || !gap(x, z, 1.6, nodes) || !gap(x, z, 1, trees)) continue;
    if (sd < 3.2) { if (sd > 2.1 && rng.chance(0.6)) small.push({ x, z, kind: 'reeds', s: rng.range(0.8, 1.2), r: rng.range(0, 6), v: 0 }); continue; }
    small.push({ x, z, kind: rng.weighted(kinds), s: rng.range(0.75, 1.4), r: rng.range(0, 6.28), v: rng.int(0, 3) });
  }
  const ruins: Ruin[] = RUINS.map(([kind, u, v, r, seed]) => { const [x, z] = toXZ(u, v); return { kind, x, z, r: r + Math.PI / 4, seed }; });
  for (const q of ruins) { const c = Math.cos(q.r), s = -Math.sin(q.r); for (const o of q.kind === 'pillar' ? [0] : q.kind === 'arch' ? [-1.5, 1.5] : [-1.1, 0, 1.1]) rocks.push({ x: q.x + c * o, z: q.z + s * o, s: 0.72, r: 0, v: -1 }); }
  const nav = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i - HALF + 0.5, z = j - HALF + 0.5, [u, v] = toUV(x, z), r = Math.hypot(u, v), rd = roadDist(u, v);
    let c = 10;
    if (r > edgeR(u, v) - 1.6 && rd > 1.8) c = 0;
    const h = floorAt(x, z), sl = Math.max(Math.abs(floorAt(x + 0.5, z) - floorAt(x - 0.5, z)), Math.abs(floorAt(x, z + 0.5) - floorAt(x, z - 0.5)));
    if (sl > 1.05) c = 0;
    const w = waterDepth(x, z);
    if (c && w > 0.5) c = 26;
    if (c && rd < 1.6) c = 8;
    if (Math.abs(v - FALL_V) < 2.5 && streamDist(u, v) < 4) c = 0;
    void h;
    nav[j * N + i] = c;
  }
  const block = (x: number, z: number, r: number) => { for (let j = Math.floor(z - r + HALF); j <= Math.floor(z + r + HALF); j++) for (let i = Math.floor(x - r + HALF); i <= Math.floor(x + r + HALF); i++) if (i >= 0 && j >= 0 && i < N && j < N && Math.hypot(i - HALF + 0.5 - x, j - HALF + 0.5 - z) < r) nav[j * N + i] = 0; };
  rocks.forEach((r) => { if (r.s > 0.7) block(r.x, r.z, r.s * 0.8); });
  block(0, 0, 1.9);
  valley = { ruins, trees, nodes, rocks, small, nav };
  return valley;
}
