/** The valley's flora. Bright by day; many of them keep a little light for after dark. */
import { Builder } from '../geo';
import { hex, mixRGB, TAU, type RGB, type V3 } from '../../core/math';

const grad = (...cs: string[]) => { const c = cs.map(hex); return (t: number): RGB => { const f = Math.max(0, Math.min(0.9999, t)) * (c.length - 1), i = Math.floor(f); return mixRGB(c[i], c[i + 1], f - i); }; };
const petalW = (w: number, peak = 0.45) => (t: number) => w * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, Math.log(0.5) / Math.log(peak)))), 0.8);

export type TreeKind = 'rose' | 'crimson' | 'violet' | 'azure' | 'amber' | 'lime' | 'teal' | 'shelf' | 'puff' | 'willow' | 'lantern' | 'pine';
const CANOPY: Partial<Record<TreeKind, [string, string, string]>> = {
  rose: ['#ff9fce', '#d8468f', '#5b2a4a'], crimson: ['#f0467f', '#8c1f52', '#4a2140'], violet: ['#d59bff', '#7f45c8', '#4a2a55'],
  azure: ['#9fd4ff', '#4a74d8', '#3d3560'], amber: ['#ffc24d', '#d9622e', '#5a3038'], lime: ['#d6f03c', '#4fa83a', '#5a4038'], teal: ['#6fe6bf', '#1c8f8a', '#4b3850'],
};

export function tree(kind: TreeKind, seed = 1) {
  const b = new Builder(seed * 91 + kind.length * 7), r = b.rng;
  const c = CANOPY[kind];
  if (c) {
    const bend = r.range(-0.7, 0.7), bz = r.range(-0.4, 0.4), bark = grad(c[2], '#7d5560');
    const top: V3 = [bend * 0.9, 3.0, bz * 0.8];
    b.tube([[0, -0.3, 0], [-bend * 0.35, 0.9, 0], [bend * 0.25, 1.9, bz * 0.4], top], [0.42, 0.24, 0.2, 0.12], (t) => bark(t), { sides: 7, wobble: 0.22 });
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + r.range(-0.4, 0.4); b.tube([[Math.cos(a) * 0.12, 0.16, Math.sin(a) * 0.12], [Math.cos(a) * 0.5, 0.02, Math.sin(a) * 0.5], [Math.cos(a) * 0.85, -0.16, Math.sin(a) * 0.85]], [0.18, 0.11, 0.04], c[2], { sides: 5 }); }
    const blobs: [V3, V3, number][] = [[[top[0], 3.75, top[2]], [1.45, 1.05, 1.4], 64]];
    for (let i = 0; i < 4; i++) { const a = i * 1.7 + r.range(-0.3, 0.3), d = r.range(1.05, 1.5), y = r.range(2.5, 3.4), e: V3 = [top[0] * 0.6 + Math.cos(a) * d, y, top[2] * 0.6 + Math.sin(a) * d]; b.tube([[bend * 0.25, 1.9, bz * 0.4], [e[0] * 0.55, y * 0.82, e[2] * 0.55], e], [0.11, 0.07, 0.03], c[2], { sides: 5 }); blobs.push([e, [r.range(0.75, 1.05), r.range(0.55, 0.75), r.range(0.75, 1.05)], 28]); }
    for (const [p, q, n] of blobs) { b.blob([p[0], p[1] - 0.05, p[2]], [q[0] * 0.8, q[1] * 0.72, q[2] * 0.8], mixRGB(hex(c[0]), hex(c[1]), 0.45), { c2: c[1], detail: 1 }); b.leaves(p, q, n, 0.44, c[0], c[1], { sway: 0.16 }); }
  } else if (kind === 'shelf') {
    // Stacked fungus caps winding up a crooked stem.
    b.tube([[0, -0.3, 0], [0.35, 0.8, 0.1], [-0.2, 1.7, -0.1], [0.12, 2.7, 0], [0, 3.7, 0]], [0.44, 0.27, 0.24, 0.16, 0.06], (t) => mixRGB(hex('#5a2c34'), hex('#9a5640'), t), { sides: 8, wobble: 0.18 });
    const cap = grad('#ffe0a0', '#ff9d4a', '#d9552e');
    for (const [y, rr, x] of [[2.15, 1.75, 0.0], [2.85, 1.3, 0.12], [3.4, 0.92, 0.02], [3.85, 0.55, 0]] as const) b.at([x, y, 0], [r.range(-0.12, 0.12), r.range(0, 6), r.range(-0.12, 0.12)], 1, () => { b.lathe([[0.02, 0.34], [rr * 0.35, 0.3], [rr * 0.75, 0.12], [rr, -0.1], [rr * 0.96, -0.17]], (t, a) => mixRGB(cap(t), hex('#fff0c8'), Math.pow(Math.abs(Math.sin(a * 7)), 6) * 0.35 + (t > 0.9 ? 0.5 : 0)), { sides: 20, wob: 0.07, scallop: [3, 0.1], glow: (t) => 0.12 + t * 0.3, sway: () => 0.03 }); b.lathe([[0.1, -0.05], [rr * 0.6, -0.06], [rr * 0.95, -0.16]].reverse() as [number, number][], '#b0483a', { sides: 16, wob: 0.07, glow: 0.2 }); });
    for (const [x, y, z] of [[0.42, 1.0, 0.2], [-0.35, 1.5, 0.12], [0.2, 0.5, 0.34]] as V3[]) b.at([x, y, z], [0.2, 0, 0], 1, () => b.lathe([[0.01, 0.1], [0.2, 0.06], [0.3, -0.04]], (t) => cap(t), { sides: 9, wob: 0.1, glow: 0.4 }));
  } else if (kind === 'puff') {
    b.tube([[0, -0.3, 0], [0.24, 1, 0], [-0.1, 2.1, 0.1], [0.2, 3, 0]], [0.36, 0.2, 0.18, 0.1], '#3a3f63', { sides: 7, wobble: 0.15 });
    const P: [V3, number, boolean][] = [[[0.2, 3.5, 0], 0.86, true], [[-0.8, 2.75, 0.3], 0.66, true], [[1.05, 2.8, -0.2], 0.7, false], [[0.4, 2.55, 0.85], 0.48, false], [[-0.3, 2.4, -0.8], 0.5, false], [[1.0, 3.65, 0.3], 0.42, false]];
    for (const [p, q, cream] of P) { b.tube([[0.02, 1.9, 0.05], [p[0] * 0.6, p[1] * 0.86, p[2] * 0.6], p], [0.09, 0.05], '#3a3f63', { sides: 5 }); b.blob(p, [q, q * 0.86, q], cream ? '#fff3d8' : '#4a5fd0', { c2: cream ? '#e8b98a' : '#24307c', detail: 2, lump: 0.05 }); for (let i = 0; i < 7; i++) { const a = i * 2.4, y = 0.75 - i * 0.18, w = Math.sqrt(1 - y * y); b.blob([p[0] + Math.cos(a) * w * q * 1.02, p[1] + y * q * 0.88, p[2] + Math.sin(a) * w * q * 1.02], [0.085, 0.085, 0.085], cream ? '#4a5fd0' : '#d8f0ff', { detail: 1, lump: 0, glow: cream ? 0.2 : 1.2 }); } }
  } else if (kind === 'willow') {
    b.tube([[0, -0.3, 0], [0.3, 0.8, 0.1], [-0.05, 1.8, 0], [0.1, 3.1, 0]], [0.52, 0.3, 0.25, 0.12], (t) => mixRGB(hex('#5b3a48'), hex('#7c5648'), t), { sides: 8, wobble: 0.24 });
    const fr = grad('#e4f75a', '#7ed23c', '#1f9a6a');
    for (const [x, y, z, n, R] of [[0.1, 3.5, 0, 15, 1.5], [0, 2.9, 0, 12, 1.05]] as const) { b.blob([x, y, z], [R * 0.72, 0.5, R * 0.72], '#b6e84a', { c2: '#4fb04a', detail: 2 }); for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r.range(-0.15, 0.15), dx = Math.cos(a), dz = Math.sin(a), L = r.range(1.3, 2.1), rr = R * r.range(0.9, 1.1); b.sway = 0.02; b.sweep({ spine: [[x + dx * 0.3, y + 0.42, z + dz * 0.3], [x + dx * rr, y + 0.22, z + dz * rr], [x + dx * rr * 1.18, y - L * 0.5, z + dz * rr * 1.18], [x + dx * rr * 1.1, y - L, z + dz * rr * 1.1]], width: petalW(0.36, 0.5), thick: () => 0.03, up: [dx * 0.8, 0.6, dz * 0.8], color: (t, e) => mixRGB(fr(t), hex('#fbffb0'), e < 0.2 ? 0.35 : 0), steps: 8, sides: 6 }); } }
    b.sway = 0;
    for (let i = 0; i < b.aux.length / 2; i++) { const y = b.pos[i * 3 + 1]; if (b.aux[i * 2] > 0) b.aux[i * 2] = Math.max(0, 0.32 * (3.4 - y) / 2); }
  } else if (kind === 'lantern') {
    // Night-blooming: violet shelves hung with drops of light.
    b.tube([[0, -0.3, 0], [-0.3, 0.9, 0], [0.25, 1.9, 0.1], [-0.1, 3.0, 0]], [0.46, 0.26, 0.22, 0.12], (t) => mixRGB(hex('#2a2358'), hex('#5a3a8c'), t), { sides: 8, wobble: 0.15, glow: 0.05 });
    const cap = grad('#8a5ae0', '#6a3fc4', '#ff86c8');
    for (const [x, y, z, rr] of [[-0.1, 3.0, 0, 1.45], [0.75, 2.25, 0.3, 0.8], [-0.8, 2.0, -0.2, 0.72]] as const) { b.at([x, y, z], [r.range(-0.1, 0.1), r.range(0, 6), 0.08], 1, () => { b.lathe([[0.02, 0.5], [rr * 0.5, 0.42], [rr * 0.9, 0.1], [rr, -0.14], [rr * 0.94, -0.2]], (t) => cap(t), { sides: 18, wob: 0.08, scallop: [4, 0.12], glow: (t) => t * 0.6 }); b.lathe([[rr * 0.94, -0.18], [rr * 0.4, 0.0], [0.05, 0.05]], '#4a2f94', { sides: 14, glow: 0.2 }); });
      const n = Math.round(rr * 6); for (let i = 0; i < n; i++) { const a = (i / n) * TAU, L = r.range(0.35, 0.95), px = x + Math.cos(a) * rr * 0.9, pz = z + Math.sin(a) * rr * 0.9; b.tube([[px, y - 0.12, pz], [px, y - 0.12 - L, pz]], [0.012, 0.01], '#c79bff', { sides: 4, glow: 0.6, swayTo: 0.12 }); b.sway = 0.12; b.blob([px, y - 0.2 - L, pz], [0.075, 0.12, 0.075], '#8ff6ff', { detail: 1, lump: 0, glow: 1.6 }); b.sway = 0; } }
  } else {
    b.tube([[0, -0.3, 0], [0.05, 1.4, 0], [0, 3.6, 0]], [0.3, 0.2, 0.05], '#5d4050', { sides: 6 });
    for (let i = 0; i < 5; i++) { const y = 1.1 + i * 0.74, rr = 1.35 - i * 0.24; b.at([0, y, 0], [0.04, i, 0.04], 1, () => b.lathe([[0.02, 1.0], [rr * 0.45, 0.46], [rr, -0.1], [rr * 0.8, -0.14], [0.1, 0.1]], (t) => mixRGB(hex('#3fa08a'), hex('#1d5a6e'), t * 0.8 + (4 - i) * 0.04), { sides: 13, wob: 0.09, scallop: [6, 0.12], sway: () => 0.02 + i * 0.02 })); }
  }
  return b.build();
}

export type SmallKind = 'glowcap' | 'succulent' | 'bells' | 'fern' | 'bush' | 'reeds' | 'berry' | 'sapling';
export function small(kind: SmallKind, seed = 1) {
  const b = new Builder(seed * 13 + kind.length), r = b.rng;
  if (kind === 'glowcap') for (let i = 0; i < 8; i++) { const a = i * 2.4, d = i === 0 ? 0 : r.range(0.18, 0.46), h = i === 0 ? 0.8 : r.range(0.25, 0.6), x = Math.cos(a) * d, z = Math.sin(a) * d, q = r.range(0.14, 0.24) * (i ? 1 : 1.4); b.tube([[x * 0.4, 0, z * 0.4], [x, h, z]], [0.06, 0.04], '#8a5a3a', { sides: 5 }); b.at([x, h, z], [z * 0.5, 0, -x * 0.5], 1, () => b.lathe([[0.01, q * 0.95], [q * 0.6, q * 0.8], [q, q * 0.25], [q * 1.04, -q * 0.12], [q * 0.8, -q * 0.05]], (t, an) => mixRGB(mixRGB(hex('#ffe9a0'), hex('#f0a92e'), t), hex('#fff8d8'), Math.pow(Math.abs(Math.sin(an * 5)), 8) * 0.5), { sides: 11, wob: 0.02, glow: 0.75 })); }
  if (kind === 'succulent') for (const [x, y, z, s] of [[0, 0.1, 0, 0.5], [0.42, 0.06, 0.2, 0.34], [-0.3, 0.05, 0.34, 0.3]] as const) for (let k = 0; k < 3; k++) for (let i = 0; i < 7 - k; i++) { const a = (i / (7 - k)) * TAU + k * 0.4, dx = Math.cos(a), dz = Math.sin(a), L = s * (1 - k * 0.22); b.sweep({ spine: [[x, y, z], [x + dx * L * 0.55, y + L * (0.25 + k * 0.35), z + dz * L * 0.55], [x + dx * L * 0.9, y + L * (0.5 + k * 0.55), z + dz * L * 0.9]], width: petalW(L * 0.24, 0.6), thick: petalW(L * 0.09, 0.5), up: [dx, 1, dz], color: (t) => mixRGB(hex('#3fb98a'), t > 0.6 ? hex('#ff9ac0') : hex('#c8f0a0'), t), steps: 5, sides: 6 }); }
  if (kind === 'bells') for (let i = 0; i < 5; i++) { const a = i * 1.9, d = 0.22, x = Math.cos(a) * d, z = Math.sin(a) * d, h = r.range(0.5, 1.0); b.tube([[x * 0.4, 0, z * 0.4], [x, h * 0.7, z], [x * 1.7, h, z * 1.7], [x * 2.2, h * 0.86, z * 2.2]], [0.025, 0.018, 0.012], '#3f8a6a', { sides: 4, swayTo: 0.1 }); b.sway = 0.1; b.at([x * 2.2, h * 0.86, z * 2.2], [0, a, 0], 1, () => b.lathe([[0.02, 0.04], [0.08, -0.03], [0.09, -0.12], [0.15, -0.2]], (t) => mixRGB(hex('#6f4ae0'), hex('#ff9ae8'), t), { sides: 7, glow: (t) => 0.3 + t }));  b.sway = 0; }
  if (kind === 'fern') for (let i = 0; i < 9; i++) { const a = i * 2.4, dx = Math.cos(a), dz = Math.sin(a), L = r.range(0.45, 0.85); b.sway = 0.05; b.sweep({ spine: [[0, 0, 0], [dx * L * 0.5, L * 0.75, dz * L * 0.5], [dx * L, L * 0.45, dz * L]], width: petalW(0.12, 0.4), thick: () => 0.012, up: [dx * 0.4, 1, dz * 0.4], color: (t) => mixRGB(hex('#1f8f7c'), hex(seed % 2 ? '#c5f03a' : '#ff8fc4'), t * t), steps: 6, sides: 4 }); b.sway = 0; }
  if (kind === 'bush' || kind === 'berry') { const [A, B] = kind === 'berry' ? ['#b7e04a', '#2f8f5a'] : ([['#c4ea3e', '#3f9a44'], ['#7fe0b0', '#22857c'], ['#ff9ac8', '#b03a86'], ['#b8a0ff', '#5a48b8']] as const)[seed % 4]; for (const [x, y, z, q] of [[0, 0.4, 0, 0.55], [0.42, 0.28, 0.14, 0.38], [-0.36, 0.3, 0.2, 0.4]] as const) { b.blob([x, y, z], [q * 0.8, q * 0.66, q * 0.8], B, { detail: 1 }); b.leaves([x, y, z], [q, q * 0.8, q], 17, 0.23, A, B, { sway: 0.05 }); } if (kind === 'berry') for (let i = 0; i < 13; i++) { const a = i * 2.4, y = r.range(0.25, 0.75), d = 0.62 - Math.abs(y - 0.4) * 0.5; b.blob([Math.cos(a) * d, y, Math.sin(a) * d], [0.085, 0.085, 0.085], '#ff4f8a', { c2: '#a01f6a', detail: 1, lump: 0, glow: 0.3 }); } }
  if (kind === 'reeds') for (let i = 0; i < 9; i++) { const a = i * 2.4, d = r.range(0.05, 0.34), h = r.range(0.7, 1.5), x = Math.cos(a) * d, z = Math.sin(a) * d; b.tube([[x, -0.3, z], [x * 1.3, h, z * 1.3]], [0.022, 0.012], '#4f9a5a', { sides: 4, swayTo: 0.12 }); if (i % 2) { b.sway = 0.12; b.tube([[x * 1.26, h - 0.24, z * 1.26], [x * 1.3, h + 0.02, z * 1.3]], [0.05, 0.05], '#8a4a4a', { sides: 6 }); b.sway = 0; } }
  if (kind === 'sapling') { b.tube([[0, -0.1, 0], [0.08, 0.6, 0], [0, 1.25, 0]], [0.08, 0.06, 0.04], '#6a4350', { sides: 6 }); b.blob([0, 1.6, 0], [0.5, 0.42, 0.5], '#d8468f', { detail: 1 }); b.leaves([0, 1.62, 0], [0.62, 0.5, 0.62], 26, 0.28, '#ffb0d8', '#d8468f', { sway: 0.08 }); }
  return b.build();
}

/** A tuft of grass: a few curved blades. Instanced by the thousand. */
export function tuft() {
  const b = new Builder(3);
  for (let i = 0; i < 5; i++) { const a = i * 1.31, dx = Math.cos(a), dz = Math.sin(a), h = 0.26 + (i % 3) * 0.1, w = 0.05; const px = -dz * w, pz = dx * w, o: V3 = [dx * 0.07, 0, dz * 0.07]; const up: V3 = [dx * 0.25, 1, dz * 0.25];
    const c0: RGB = [0.62, 0.68, 0.66], c1: RGB = [0.8, 0.84, 0.76], c2: RGB = [1.0, 1.0, 0.82];
    const v = [[o[0] - px, 0, o[2] - pz], [o[0] + px, 0, o[2] + pz], [o[0] + dx * h * 0.3 - px * 0.7, h * 0.6, o[2] + dz * h * 0.3 - pz * 0.7], [o[0] + dx * h * 0.3 + px * 0.7, h * 0.6, o[2] + dz * h * 0.3 + pz * 0.7], [o[0] + dx * h * 0.85, h, o[2] + dz * h * 0.85]] as V3[];
    const id = v.map((p, k) => b.vert(p, up, k < 2 ? c0 : k < 4 ? c1 : c2, 0, k < 2 ? 0 : k < 4 ? 0.06 : 0.16)); b.idx.push(id[0], id[1], id[3], id[0], id[3], id[2], id[2], id[3], id[4]); }
  return b.build();
}
/** Short lawn: eight one-triangle blades, so there can be thousands. */
export function sprig() {
  const b = new Builder(9);
  for (let i = 0; i < 8; i++) { const a = i * 2.4, d = 0.05 + (i % 4) * 0.075, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.1 + (i % 3) * 0.045, q = a + 1.1, w = 0.021, lx = Math.cos(a + i) * h * 0.55, lz = Math.sin(a + i) * h * 0.55; const c: RGB = i % 3 ? [0.86, 0.9, 0.8] : [1.12, 1.12, 0.95], c0: RGB = [c[0] * 0.66, c[1] * 0.72, c[2] * 0.74];
    b.idx.push(b.vert([x - Math.cos(q) * w, -0.01, z - Math.sin(q) * w], [0, 1, 0], c0, 0, 0), b.vert([x + Math.cos(q) * w, -0.01, z + Math.sin(q) * w], [0, 1, 0], c0, 0, 0), b.vert([x + lx, h, z + lz], [0, 1, 0], c, 0, 0.09)); }
  return b.build();
}
/** Things lying on the ground. */
export function litter(kind: 'leaf' | 'stone') {
  const b = new Builder(5); if (kind === 'stone') { b.rock([0, 0.02, 0], [0.12, 0.075, 0.1], '#ffffff', { planes: 7, detail: 0 }); b.rock([0.17, 0.01, 0.06], [0.06, 0.045, 0.055], '#e8e4f4', { planes: 6, detail: 0 }); return b.build(); }
  for (const [x, z, r, s] of [[0, 0, 0.3, 0.13], [0.24, 0.13, 1.9, 0.1], [-0.17, 0.2, 4.1, 0.11]] as const) { const c = Math.cos(r), q = Math.sin(r), v = ([[-1, 0], [-0.3, 0.42], [1, 0], [-0.3, -0.42]] as const).map(([u, w], i) => b.vert([x + (u * c - w * q) * s, 0.012 + (i % 2) * 0.035, z + (u * q + w * c) * s], [0, 1, 0], i === 1 ? [0.82, 0.8, 0.86] : [1, 1, 1], 0, 0)); b.idx.push(v[0], v[1], v[2], v[0], v[2], v[3]); }
  return b.build();
}
/** A low cluster of flat petals, coloured per instance. */
export function flower() {
  const b = new Builder(8);
  for (const [x, z, h, s] of [[0, 0, 0.3, 0.13], [0.2, 0.1, 0.22, 0.1], [-0.15, 0.17, 0.25, 0.11], [0.03, -0.2, 0.18, 0.09]] as const) {
    const st = b.vert([x, 0, z], [0, 1, 0], [0.4, 0.8, 0.4], 0, 0), s2 = b.vert([x + 0.02, 0, z], [0, 1, 0], [0.4, 0.8, 0.4], 0, 0), s3 = b.vert([x, h, z], [0, 1, 0], [0.5, 0.9, 0.4], 0, 0.1); b.idx.push(st, s2, s3);
    const c = b.vert([x, h + 0.03, z], [0, 1, 0], [1.1, 1.05, 0.7], 0.5, 0.1), ring: number[] = [];
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, r = i % 2 ? s : s * 0.55; ring.push(b.vert([x + Math.cos(a) * r, h + (i % 2 ? 0.05 : 0), z + Math.sin(a) * r], [Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3], i % 2 ? [1, 1, 1] : [0.82, 0.8, 0.9], 0.25, 0.1)); }
    for (let i = 0; i < 10; i++) b.idx.push(c, ring[(i + 1) % 10], ring[i]);
  }
  return b.build();
}
export function boulder(seed: number, moss = true) { const b = new Builder(seed * 5 + 1); b.rock([0, 0.25, 0], [1, 0.85, 0.95], '#a39fc4', { planes: 15, detail: 3, top: moss ? '#9ccf45' : '#c9c6e4', topAmt: moss ? 0.62 : 0.8 }); if (seed % 2) b.rock([0.8, 0, 0.35], [0.45, 0.4, 0.42], '#918db8', { planes: 12, top: moss ? '#8cc440' : undefined, topAmt: 0.7 }); return b.build(); }
