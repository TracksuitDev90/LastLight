/** Architecture. Curved, hand-made, a bit crooked. Each level rebuilds the same idea in better materials,
 *  and the settlement's `Theme` (who lives here) decides what grows or glows on it. */
import { Builder } from '../geo';
import { hex, mixRGB, TAU, type RGB, type V3 } from '../../core/math';
import type { BuildKind, DecorKind } from '../../data/buildings';

export type Theme = 'wild' | 'lush' | 'forged' | 'sky';
const WOOD = '#8a5a48', WOOD2 = '#a87456', DARK = '#5b3a44', STONE = '#b9b3d4', STONE2 = '#8f89b4', PALE = '#ddd8ee', MOSS = '#9fd04a', CY = '#59e0f0', CY2 = '#d4fbff', BRASS = '#e0a743';
const ROOF: Record<Theme, [string, string, string]> = { wild: ['#ff8a6b', '#d44a72', '#7a2f6c'], lush: ['#c8ee52', '#4fb060', '#1f6f6e'], forged: ['#f0935f', '#a3466a', '#462a5e'], sky: ['#cfe0ff', '#7f8cf0', '#4a49b0'] };
const grad = (...cs: string[]) => { const c = cs.map(hex); return (t: number): RGB => { const f = Math.max(0, Math.min(0.9999, t)) * (c.length - 1), i = Math.floor(f); return mixRGB(c[i], c[i + 1], f - i); }; };
const petalW = (w: number, peak = 0.45) => (t: number) => w * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, Math.log(0.5) / Math.log(peak)))), 0.8);

/** Swooping tiled roof. */
function roof(b: Builder, y: number, r: number, h: number, th: Theme, o: { tip?: number; rows?: number } = {}) {
  const [A, B, C] = ROOF[th], g = grad(C, B, A), rows = o.rows ?? 5, prof: [number, number][] = [];
  for (let i = 0; i <= rows * 2; i++) { const t = i / (rows * 2), base = r * Math.pow(1 - t, 1.55) + 0.05, lip = i % 2 === 0 ? 0.07 * (1 - t * 0.6) : 0; prof.push([base + lip, y + h * t - (i % 2 === 0 ? 0.05 : 0)]); }
  prof.unshift([r * 0.9, y - 0.03]);
  b.lathe(prof, (t, a) => mixRGB(g(t), hex('#ffffff'), 0.1 * Math.max(0, Math.sin(a * 9 + Math.floor(t * rows) * 2))), { sides: 22, wob: 0.035 });
  b.lathe([[0.06, y + h * 0.96], [0.1, y + h * 1.02], [0.03, y + h * 1.14 + (o.tip ?? 0)]], hex(BRASS) as RGB, { sides: 7, wob: 0 });
}
const door = (b: Builder, z: number, h: number) => { b.at([0, h * 0.52, z], [Math.PI / 2, 0, 0], [1, 1, 1.15], () => { b.lathe([[0.02, 0.05], [h * 0.4, 0.05], [h * 0.4, -0.1]], '#3a2348', { sides: 16, wob: 0 }); b.lathe([[h * 0.4, -0.12], [h * 0.52, -0.12], [h * 0.54, 0.09], [h * 0.4, 0.09]], WOOD2, { sides: 16, wob: 0.03 }); }); b.at([0, h * 0.5, z + 0.065], [0, 0, 0], 1, () => b.blob([0, 0, 0], [h * 0.3, h * 0.36, 0.02], '#ffc56a', { detail: 2, lump: 0, glow: 1.1, c2: '#ff8a4a' })); };
const windowAt = (b: Builder, a: number, r: number, y: number, s = 0.2) => b.at([Math.sin(a) * r, y, Math.cos(a) * r], [Math.PI / 2, 0, -a], 1, () => { b.lathe([[0.01, 0.04], [s, 0.04], [s, -0.06]], '#ffd98a', { sides: 12, wob: 0, glow: 1.3 }); b.lathe([[s * 0.95, -0.08], [s * 1.3, -0.08], [s * 1.3, 0.07], [s * 0.95, 0.07]], WOOD, { sides: 12, wob: 0.02 }); });
const stoneRing = (b: Builder, r: number, y: number, n: number, s: number, c = STONE) => { for (let i = 0; i < n; i++) { const a = (i / n) * TAU + (y % 1); b.rock([Math.cos(a) * r, y, Math.sin(a) * r], [s * b.rng.range(0.9, 1.15), s * 0.72, s * 0.8], c, { planes: 12, detail: 1, rot: [0, -a, 0] }); } };
const lamp = (b: Builder, p: V3, s = 1) => { b.crystal(p, 0.09 * s, 0.3 * s, CY, CY2, { glow: 1.6 }); };
const vine = (b: Builder, p: V3, n = 6) => { b.leaves(p, [0.45, 0.34, 0.45], n * 2, 0.2, '#d2f04a', '#3f9a4a', { sway: 0.03 }); };

/** Who lives here shows on the walls. */
function adorn(b: Builder, th: Theme, spots: V3[], lvl: number) {
  if (th === 'wild') { spots.slice(0, 1).forEach((p) => vine(b, p, 4)); return; }
  spots.slice(0, 1 + lvl).forEach((p, i) => {
    if (th === 'lush') { vine(b, p, 9); for (let k = 0; k < 4; k++) b.blob([p[0] + Math.cos(k * 2) * 0.36, p[1] + 0.2 - k * 0.1, p[2] + Math.sin(k * 2) * 0.36], [0.08, 0.06, 0.08], ['#ff9ad0', '#fff0a0', '#c79bff'][(k + i) % 3], { detail: 1, glow: 0.4 }); }
    else if (th === 'forged') { b.crystal([p[0], p[1] - 0.1, p[2]], 0.12, 0.42, '#c0364e', '#ffb04a', { glow: 1.1, rot: [p[2] * 0.2, 0, -p[0] * 0.2] }); b.crystal([p[0] + 0.15, p[1] - 0.12, p[2]], 0.07, 0.24, '#7a2f8a', '#ff7ac0', { glow: 0.8, rot: [0, 0, -0.5] }); }
    else { b.tube([[p[0], p[1], p[2]], [p[0], p[1] + 0.9, p[2]]], [0.03, 0.02], PALE, { sides: 5 }); b.sway = 0.08; b.sweep({ spine: [[p[0], p[1] + 0.84, p[2]], [p[0] + 0.35, p[1] + 0.8, p[2] + 0.05], [p[0] + 0.8, p[1] + 0.68, p[2]]], width: (t) => 0.13 * (1 - t * 0.8), thick: () => 0.015, color: grad('#8a7df0', '#ffd6f3'), steps: 6, sides: 5 }); b.sway = 0; }
  });
}

export function building(kind: BuildKind, lvl: number, th: Theme, part?: string) {
  const b = new Builder(kind.length * 17 + lvl * 3 + (part?.length ?? 0));
  switch (kind) {
    case 'shelter': {
      if (lvl === 1) {
        b.lathe([[1.32, 0], [1.36, 0.4], [1.22, 0.85], [1.0, 1.15]], (t, a) => mixRGB(hex(WOOD), hex(WOOD2), 0.5 + 0.5 * Math.sin(a * 13 + t * 9)), { sides: 26, wob: 0.03 });
        // Overlapping great leaves for a roof.
        for (let k = 0; k < 2; k++) for (let i = 0; i < 8 - k * 2; i++) { const a = (i / (8 - k * 2)) * TAU + k * 0.4 + 0.39, dx = Math.sin(a), dz = Math.cos(a), g = grad(ROOF[th][1], ROOF[th][0]); b.sweep({ spine: [[dx * 0.1, 2.3 - k * -0.2, dz * 0.1], [dx * 0.9, 1.85 + k * 0.22, dz * 0.9], [dx * (1.75 - k * 0.45), 1.08 + k * 0.38, dz * (1.75 - k * 0.45)]], width: petalW(0.68, 0.55), thick: () => 0.05, up: [dx, 1.2, dz], color: (t, e) => mixRGB(g(1 - t), hex('#fff2c0'), e < 0.2 ? 0.4 : 0), steps: 7, sides: 8 }); }
        door(b, 1.3, 1.0); b.tube([[0, 2.2, 0], [0.12, 2.7, 0.05]], [0.05, 0.03], WOOD, { sides: 5 });
      } else {
        const R = lvl === 2 ? 1.36 : 1.42, H = lvl === 2 ? 1.35 : 1.6;
        for (let j = 0; j < 2; j++) stoneRing(b, R, 0.15 + j * 0.26, 14, 0.29, j ? STONE : STONE2);
        b.lathe([[R - 0.02, 0.4], [R + 0.05, 0.8], [R - 0.08, H]], '#f1e4dc', { sides: 24, wob: 0.02 });
        for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + 0.45; b.tube([[Math.sin(a) * (R + 0.02), 0.35, Math.cos(a) * (R + 0.02)], [Math.sin(a) * (R + 0.07), H * 0.7, Math.cos(a) * (R + 0.07)], [Math.sin(a) * (R - 0.04), H + 0.05, Math.cos(a) * (R - 0.04)]], [0.07, 0.06], WOOD, { sides: 5 }); }
        roof(b, H - 0.04, R + 0.48, lvl === 2 ? 1.7 : 2.0, th, { rows: 6 }); door(b, R + 0.02, 1.05); windowAt(b, 1.2, R, 0.95); windowAt(b, -1.2, R, 0.95);
        b.at([0.75, H + 0.5, -0.5], [0, 0, 0], 1, () => { b.lathe([[0.17, 0], [0.16, 0.8], [0.22, 0.84], [0.2, 0.98]], STONE2, { sides: 8 }); });
        if (lvl === 3) { b.at([-1.15, 0, -0.85], [0, 0, 0], 0.62, () => { b.lathe([[1, 0], [1.02, 2.2], [0.92, 2.6]], '#f1e4dc', { sides: 16 }); stoneRing(b, 1, 0.2, 10, 0.32); roof(b, 2.5, 1.4, 1.9, th); windowAt(b, -0.7, 1.0, 1.7, 0.26); }); b.crystal([0, H + 2.05, 0], 0.13, 0.5, CY, CY2, { glow: 1.4 }); lamp(b, [0.72, 1.0, R + 0.2]); lamp(b, [-0.72, 1.0, R + 0.2]); }
      }
      adorn(b, th, [[1.1, 1.3, 0.8], [-1.2, 1.0, 0.6], [0.4, 2.1, 0.8], [-1.0, 0.5, 1.1]], lvl); break;
    }
    case 'garden': {
      const n = lvl === 1 ? 2 : 3;
      for (let i = 0; i < 4; i++) { const a = i * (TAU / 4), v = i % 2; b.at([Math.sin(a) * 1.72, 0.16, Math.cos(a) * 1.72], [0, a, 0], 1, () => (lvl === 1 ? b.tube([[-1.75, 0, 0], [1.75, 0.03, 0]], [0.13, 0.11], v ? WOOD : WOOD2, { sides: 7 }) : [-1.4, -0.7, 0, 0.7, 1.4].forEach((x) => b.rock([x, 0, 0], [0.42, 0.24, 0.24], STONE, { planes: 12, detail: 1, top: th === 'lush' ? MOSS : undefined, rot: [0, 0, 0] })))); }
      for (let r = 0; r < n; r++) { const z = (r - (n - 1) / 2) * (3 / n) * 1.02; b.blob([0, 0.05, z], [1.62, 0.22, 0.44], '#7a4a52', { c2: '#4f2f42', detail: 2, lump: 0.05 }); for (let i = 0; i < 4; i++) { const x = -1.2 + i * 0.8 + b.rng.range(-0.08, 0.08); if ((i + r) % 2) { b.blob([x, 0.44, z], [0.27, 0.25, 0.27], '#4fae5a', { detail: 1 }); b.leaves([x, 0.46, z], [0.34, 0.3, 0.34], 9, 0.17, '#cdf04c', '#3a9a58', { sway: 0.03 }); for (let k = 0; k < 4; k++) b.blob([x + Math.cos(k * 1.7) * 0.3, 0.36 + k * 0.06, z + Math.sin(k * 1.7) * 0.3], [0.075, 0.08, 0.075], '#ff4f8a', { detail: 1, lump: 0, glow: 0.35 }); } else for (let k = 0; k < 5; k++) { const a = k * 1.26, dx = Math.cos(a), dz = Math.sin(a); b.sweep({ spine: [[x, 0.2, z], [x + dx * 0.16, 0.46, z + dz * 0.16], [x + dx * 0.32, 0.48, z + dz * 0.32]], width: petalW(0.1, 0.55), thick: () => 0.012, up: [dx, 1, dz], color: grad('#2f9a6a', '#b8f05a'), steps: 4, sides: 5 }); } } }
      if (lvl >= 2) { for (const s of [1, -1]) b.tube([[1.5 * s, 0.1, -1.6], [1.4 * s, 1.5, -1.6], [0.7 * s, 2.15, -1.6], [0, 2.32, -1.6]], [0.07, 0.05], WOOD, { sides: 6 }); b.leaves([0, 2.22, -1.6], [1.25, 0.3, 0.25], 26, 0.24, '#ffb0d8', '#4fa85a', { sway: 0.03 }); b.leaves([1.45, 1.2, -1.6], [0.2, 0.7, 0.2], 12, 0.2, '#cdf04c', '#3a9a58'); b.leaves([-1.45, 1.2, -1.6], [0.2, 0.7, 0.2], 12, 0.2, '#ff9ad0', '#3a9a58'); }
      if (lvl >= 3) { b.at([1.35, 0, 1.35], [0, 0, 0], 1, () => { stoneRing(b, 0.36, 0.14, 7, 0.17); b.lathe([[0.4, 0.2], [0.44, 0.55], [0.3, 0.95], [0.02, 1.12]], '#b8f4ff', { sides: 12, glow: 0.5 }); }); lamp(b, [-1.5, 0.35, 1.5], 1.3); }
      adorn(b, th, [[-1.6, 0.5, -1.4], [1.6, 0.4, 0.9]], lvl); break;
    }
    case 'stoneyard': {
      const vein = lvl >= 2;
      b.rock([-0.5, 0.45, -0.6], [1.15, 1.25, 0.95], STONE2, { planes: 14, detail: 3, top: MOSS, topAmt: 0.78 }); b.rock([0.75, 0.3, -0.85], [0.8, 0.85, 0.7], STONE, { planes: 13, detail: 2 }); b.rock([-1.3, 0.2, 0.3], [0.55, 0.5, 0.5], STONE, { planes: 12 });
      for (const [x, y, z, r] of [[0.55, 0.22, 0.75, 0.2], [1.15, 0.22, 0.65, -0.1], [0.85, 0.62, 0.7, 0.4], [-0.3, 0.2, 1.15, 0.7]] as const) b.box([x, y, z], [0.3, 0.2, 0.24], PALE, { rot: [0, r, 0], jitter: 0.03, bevel: 0.05 });
      b.tube([[1.45, 0, -0.1], [1.35, 1.7, -0.1]], [0.09, 0.07], WOOD, { sides: 6 }); b.tube([[1.5, 1.55, -0.1], [0.1, 2.1, 0.35]], [0.07, 0.06], WOOD2, { sides: 6 }); b.tube([[0.2, 2.05, 0.32], [0.2, 1.3, 0.32]], [0.02, 0.02], '#d8c08a', { sides: 4 }); b.box([0.2, 1.12, 0.32], [0.22, 0.17, 0.2], PALE, { jitter: 0.02 });
      if (vein) for (let i = 0; i < 3 + lvl * 2; i++) { const a = i * 1.3 + 0.4; b.crystal([-0.5 + Math.cos(a) * 0.8, 0.5 + (i % 3) * 0.35, -0.55 + Math.sin(a) * 0.72], 0.11 + (i % 2) * 0.05, 0.4 + (i % 3) * 0.14, lvl === 3 ? '#d85ac8' : CY, lvl === 3 ? '#ffd0f4' : CY2, { glow: 1.1, rot: [Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8] }); }
      if (lvl === 3) { b.lathe([[0.5, 0], [0.46, 0.5], [0.52, 0.56], [0.1, 0.58]], BRASS, { sides: 10 }); }
      adorn(b, th, [[-1.2, 0.9, 0.0], [0.9, 1.0, -0.9]], lvl); break;
    }
    case 'pond': {
      const n = 19; for (let i = 0; i < n; i++) { const a = (i / n) * TAU, r = 2.55 + Math.sin(a * 3) * 0.16, s = b.rng.range(0.32, 0.5); b.rock([Math.cos(a) * r, 0.06, Math.sin(a) * r], [s, s * 0.62, s * 0.9], i % 3 ? STONE : STONE2, { planes: 12, detail: 1, top: i % 2 ? MOSS : undefined, topAmt: 0.6 }); }
      b.lathe([[0.02, -0.02], [2.45, -0.02], [2.5, 0.02]], '#1d6f96', { sides: 24, wob: 0.02 });
      for (const [x, z, r] of [[1.2, 0.9, 0.42], [0.6, 1.5, 0.3], [-1.4, 0.7, 0.36], [-1.0, -1.3, 0.3]] as const) { b.at([x, 0.19, z], [0, r * 9, 0], 1, () => b.lathe([[0.01, 0.03], [r, 0.035], [r * 1.03, 0.0]], (t) => mixRGB(hex('#c9ee50'), hex('#3fa85e'), t), { sides: 12, wob: 0.05 })); }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.sweep({ spine: [[1.2, 0.23, 0.9], [1.2 + Math.cos(a) * 0.13, 0.36, 0.9 + Math.sin(a) * 0.13], [1.2 + Math.cos(a) * 0.24, 0.42, 0.9 + Math.sin(a) * 0.24]], width: petalW(0.08), thick: () => 0.012, up: [Math.cos(a), 1, Math.sin(a)], color: grad('#fff0f8', '#ff8fc8'), glow: () => 0.6, steps: 4, sides: 5 }); }
      for (let i = 0; i < 8; i++) { const a = 3.6 + i * 0.12, h = b.rng.range(0.7, 1.4), x = Math.cos(a) * 2.2, z = Math.sin(a) * 2.2; b.tube([[x, 0, z], [x * 1.03, h, z * 1.03]], [0.025, 0.012], '#4f9a5a', { sides: 4, swayTo: 0.12 }); if (i % 2) { b.sway = 0.1; b.tube([[x * 1.03, h - 0.2, z * 1.03], [x * 1.03, h + 0.04, z * 1.03]], [0.05, 0.05], '#8a4a4a', { sides: 6 }); b.sway = 0; } }
      if (lvl >= 2) { b.lathe([[0.5, 0], [0.42, 0.25], [0.2, 0.32], [0.16, 0.75], [0.72, 0.95], [0.78, 1.05], [0.66, 1.02], [0.1, 0.9]], PALE, { sides: 18, wob: 0.01 }); b.lathe([[0.02, 1.02], [0.66, 1.02]], '#7ff0f4', { sides: 14, glow: 0.4 }); }
      if (lvl === 3) { b.lathe([[0.1, 0.95], [0.09, 1.35], [0.38, 1.5], [0.42, 1.57], [0.05, 1.52]], PALE, { sides: 14, wob: 0.01 }); b.crystal([0, 1.55, 0], 0.16, 0.6, CY, CY2, { glow: 1.5 }); }
      adorn(b, th, [[2.3, 0.35, -1.0], [-2.3, 0.35, 0.9]], lvl); break;
    }
    case 'workshop': {
      const S = lvl === 1 ? '#c9897a' : lvl === 2 ? STONE : '#a9a3cc';
      b.lathe([[1.02, 0], [1.08, 0.35], [1.0, 0.9], [0.72, 1.4], [0.42, 1.72], [0.36, 2.5], [0.46, 2.58], [0.42, 2.78]], (t, a) => mixRGB(hex(S), hex(lvl === 1 ? '#8f4f58' : STONE2), 0.35 + 0.3 * Math.sin(a * 11 + Math.floor(t * 9) * 1.7)), { sides: 24, wob: 0.025 });
      b.at([0, 0, 0], [0, 0, 0], 1, () => { b.at([0, 0.62, 0.98], [Math.PI / 2 - 0.12, 0, 0], [1, 1, 0.9], () => { b.lathe([[0.02, 0.05], [0.4, 0.05], [0.42, -0.1]], '#ff9a2e', { sides: 14, wob: 0, glow: 1.7 }); b.lathe([[0.4, -0.12], [0.56, -0.1], [0.58, 0.1], [0.4, 0.12]], lvl > 1 ? STONE2 : '#7a4452', { sides: 14, wob: 0.04 }); }); b.blob([0, 0.5, 1.06], [0.24, 0.18, 0.05], '#ffe9a0', { glow: 2, detail: 1, lump: 0.1 }); });
      // Awning and bench.
      for (const x of [0.85, 1.8]) b.tube([[x, 0, 0.95], [x, 1.45 + (x < 1 ? 0.25 : 0), 0.95]], [0.07, 0.06], WOOD, { sides: 6 });
      const g = grad(ROOF[th][1], ROOF[th][0]); b.sweep({ spine: [[0.65, 1.95, 0.35], [1.3, 1.78, 0.35], [2.0, 1.4, 0.35]], width: () => 0.85, thick: () => 0.05, up: [0.4, 1, 0], color: (t, e) => (Math.sin(t * 16) > 0 ? g(1 - e * 0.6) : hex('#fff0dc')), steps: 14, sides: 8 });
      b.box([1.35, 0.55, 0.55], [0.48, 0.05, 0.3], WOOD2, { jitter: 0.015 }); b.box([1.0, 0.27, 0.55], [0.05, 0.27, 0.22], WOOD); b.box([1.7, 0.27, 0.55], [0.05, 0.27, 0.22], WOOD); b.box([1.25, 0.68, 0.55], [0.14, 0.08, 0.1], '#8f89b4', { jitter: 0.02 }); b.crystal([1.6, 0.6, 0.5], 0.07, 0.22, CY, CY2, { glow: 1 });
      for (const [x, y, z] of [[-1.25, 0.14, 0.7], [-1.5, 0.14, 0.45], [-1.36, 0.36, 0.6]]) b.at([x, y, z], [0, 0.9, 0], 1, () => b.tube([[-0.45, 0, 0], [0.45, 0, 0]], [0.13, 0.13], WOOD, { sides: 7, cap: '#e2b98a' }));
      if (lvl >= 2) { b.at([-0.92, 1.0, 0.35], [0, -0.6, 0], 1, () => { b.at([0, 0, 0], [Math.PI / 2, 0, 0], 1, () => b.lathe([[0.1, -0.06], [0.42, -0.06], [0.42, 0.06], [0.1, 0.06]], BRASS, { sides: 12, wob: 0 })); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; b.box([Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0], [0.07, 0.07, 0.05], BRASS, { rot: [0, 0, a], jitter: 0, bevel: 0.015 }); } }); b.tube([[-0.6, 0.9, -0.7], [-1.2, 1.4, -0.7], [-1.0, 2.1, -0.5], [-0.38, 2.2, -0.1]], [0.1, 0.1], BRASS, { sides: 7 }); }
      if (lvl === 3) { for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.6; b.crystal([Math.cos(a) * 0.52, 1.5, Math.sin(a) * 0.52], 0.12, 0.6, '#ff5f8a', '#ffd08a', { glow: 1.3, rot: [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5] }); } lamp(b, [1.8, 1.5, 0.95], 1.2); }
      adorn(b, th, [[-0.9, 0.9, 0.7], [0.4, 1.5, -0.6]], lvl); break;
    }
    case 'tower': {
      const H = 2.9;
      if (lvl === 1) for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.tube([[x * 0.85, 0, z * 0.85], [x * 0.62, H, z * 0.62]], [0.12, 0.09], WOOD, { sides: 6 });
      else { b.lathe([[1.0, 0], [0.9, 0.4], [0.74, 1.4], [0.76, 2.3], [1.0, H]], (t, a) => mixRGB(hex(STONE), hex(STONE2), 0.4 + 0.4 * Math.sin(a * 7 + Math.floor(t * 8) * 1.9)), { sides: 18, wob: 0.02 }); windowAt(b, 0.5, 0.76, 1.7, 0.15); }
      if (lvl === 1) { for (const s of [1, -1]) { b.tube([[-0.8 * s, 0.5, 0.8], [0.68 * s, 2.1, 0.66]], [0.05, 0.05], WOOD2, { sides: 5 }); b.tube([[0.8, 0.5, -0.8 * s], [0.66, 2.1, 0.68 * s]], [0.05, 0.05], WOOD2, { sides: 5 }); } }
      b.lathe([[0.02, H + 0.06], [1.12, H + 0.05], [1.18, H - 0.06], [0.9, H - 0.14]], lvl === 1 ? WOOD2 : PALE, { sides: 16, wob: 0.02 });
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; lvl === 1 ? b.tube([[Math.cos(a) * 1.05, H, Math.sin(a) * 1.05], [Math.cos(a) * 1.08, H + 0.5, Math.sin(a) * 1.08]], [0.06, 0.05], WOOD, { sides: 5 }) : b.box([Math.cos(a) * 1.05, H + 0.22, Math.sin(a) * 1.05], [0.1, 0.24, 0.2], STONE, { rot: [0, -a, 0], jitter: 0.02 }); }
      for (const s of [1, -1]) b.tube([[0.86 * s, H, -0.6], [0.86 * s, H + 1.95, -0.6]], [0.06, 0.05], WOOD, { sides: 5 });
      b.at([0, 0, -0.35], [-0.12, 0, 0], 1, () => roof(b, H + 1.9, 1.35, 0.95, th, { rows: 4 }));
      if (lvl === 3) { b.crystal([0, H + 3.0, -0.72], 0.16, 0.6, CY, CY2, { glow: 1.7 }); lamp(b, [1.0, H + 0.4, 0.5], 1.2); lamp(b, [-1.0, H + 0.4, 0.5], 1.2); }
      b.sway = 0.05; b.sweep({ spine: [[0.9, H - 0.1, 0.55], [0.95, H - 0.7, 0.62], [0.9, H - 1.3, 0.58]], width: () => 0.22, thick: () => 0.015, up: [0.4, 0, 1], color: (t) => mixRGB(hex(ROOF[th][0]), hex(ROOF[th][1]), t), steps: 5, sides: 5 }); b.sway = 0;
      adorn(b, th, [[0.8, 0.6, 0.6], [-0.7, 1.4, 0.5]], lvl); break;
    }
    case 'ward': {
      const h = [1.7, 2.1, 2.5][lvl - 1]; stoneRing(b, 0.72, 0.08, 8, 0.24, STONE2);
      b.push([0, 0, 0], [0, 0.5, 0.05]); b.rock([0, h * 0.4, 0], [0.5, h * 0.62, 0.34], STONE, { planes: 10, detail: 3, top: th === 'lush' ? MOSS : PALE, topAmt: 0.85, rot: [0, 0, 0] });
      for (let i = 0; i < 3 + lvl; i++) b.box([0, 0.5 + i * 0.3, 0.33 - i * 0.012], [0.16 - (i % 2) * 0.07, 0.028, 0.05], CY, { glow: 1.6, jitter: 0, bevel: 0.01, rot: [0, 0, (i % 2 ? 1 : -1) * 0.35] }); b.pop();
      if (lvl > 1) for (const s of [1, -1]) b.crystal([0.6 * s, 0.1, 0.2], 0.13, 0.7, CY, CY2, { glow: 1.2, rot: [0.1, 0, -0.3 * s] });
      adorn(b, th, [[0.45, 0.3, 0.5]], lvl); break;
    }
    case 'wall': {
      if (part === 'post') {
        if (lvl === 1) { b.tube([[0, -0.2, 0], [0.03, 1.4, 0]], [0.2, 0.17], WOOD, { sides: 7 }); b.lathe([[0.18, 1.36], [0.02, 1.72]], WOOD2, { sides: 7 }); b.lathe([[0.19, 0.95], [0.23, 0.95], [0.23, 1.08], [0.19, 1.08]], '#d8b06a', { sides: 8 }); }
        else { b.box([0, 0.72, 0], [0.42, 0.82, 0.42], STONE, { bevel: 0.1, jitter: 0.03 }); b.box([0, 1.6, 0], [0.5, 0.12, 0.5], PALE, { bevel: 0.06, jitter: 0.02, top: th === 'lush' ? MOSS : undefined }); if (lvl === 3) b.crystal([0, 1.68, 0], 0.17, 0.55, CY, CY2, { glow: 1.4 }); }
      } else {
        // An arm spans one 2 m cell along +X from the post.
        if (lvl === 1) { for (let i = 1; i < 6; i++) { const x = i * 0.333, h = 1.18 + (i % 2) * 0.16; b.tube([[x, -0.2, 0.02 * (i % 2)], [x + 0.02, h, 0]], [0.155, 0.13], i % 2 ? WOOD2 : WOOD, { sides: 6 }); b.lathe([[0, 0], [0.001, 0]], WOOD); b.at([x + 0.02, h, 0], [0, 0, 0], 1, () => b.lathe([[0.13, -0.02], [0.02, 0.26]], '#c89670', { sides: 6 })); } b.tube([[0, 0.8, 0.15], [2, 0.84, 0.15]], [0.05, 0.05], DARK, { sides: 5 }); }
        else { for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) { const x = 0.45 + i * 0.6 + (r % 2 ? -0.18 : 0.04); b.box([x, 0.22 + r * 0.42, 0], [0.31, 0.2, 0.3], r === 1 ? STONE2 : STONE, { bevel: 0.07, jitter: 0.03 }); } b.box([1, 1.43, 0], [0.82, 0.09, 0.38], PALE, { bevel: 0.05, jitter: 0.02, top: th === 'lush' ? MOSS : undefined }); if (lvl === 3) for (const x of [0.6, 1.4]) b.crystal([x, 1.46, 0], 0.09, 0.3, CY, CY2, { glow: 1.1 }); if (th === 'lush') vine(b, [1, 1.0, 0.25], 6); if (th === 'forged') b.crystal([1, 1.46, 0], 0.1, 0.34, '#c0364e', '#ffb04a', { glow: 1 }); }
      }
      break;
    }
    case 'gate': {
      if (part === 'door') { for (let i = 0; i < 3; i++) b.box([0.15 + i * 0.25, 0.75, 0], [0.12, 0.72, 0.06], i % 2 ? WOOD2 : WOOD, { jitter: 0.012, bevel: 0.03 }); for (const y of [0.35, 1.15]) b.box([0.4, y, 0.06], [0.38, 0.06, 0.03], lvl > 1 ? BRASS : DARK, { jitter: 0.005 }); }
      else { for (const s of [1, -1]) { if (lvl === 1) b.tube([[0.98 * s, -0.2, 0], [0.94 * s, 2.3, 0]], [0.22, 0.18], WOOD, { sides: 8 }); else { b.box([0.98 * s, 1.05, 0], [0.24, 1.15, 0.36], STONE, { bevel: 0.08, jitter: 0.03 }); if (lvl === 3) b.crystal([0.98 * s, 2.2, 0], 0.15, 0.55, CY, CY2, { glow: 1.4 }); } }
        b.sweep({ spine: [[-1.25, 2.05, 0], [-0.6, 2.42, 0], [0, 2.52, 0], [0.6, 2.42, 0], [1.25, 2.05, 0]], width: () => 0.34, thick: () => 0.1, up: [0, 1, 0], color: (t, e) => mixRGB(hex(ROOF[th][1]), hex(ROOF[th][0]), e), steps: 12, sides: 8 }); b.tube([[-0.95, 2.05, 0], [0.95, 2.05, 0]], [0.1, 0.1], WOOD2, { sides: 6 }); lamp(b, [0, 1.62, 0], 1.0); b.tube([[0, 2.0, 0], [0, 1.9, 0]], [0.015, 0.015], DARK, { sides: 4 }); adorn(b, th, [[0.9, 2.2, 0.1]], lvl); }
      break;
    }
  }
  return b.build();
}

export function decor(kind: DecorKind, v = 0) {
  const b = new Builder(kind.length * 5 + v * 3 + 2);
  if (kind === 'flowers') { const P = [['#ff8fc8', '#fff0a0'], ['#8f7bff', '#ffd6f3'], ['#ffd24a', '#ff7a5a'], ['#ffffff', '#ffb0d8']][v % 4]; for (let i = 0; i < 16; i++) { const a = i * 2.4, d = Math.sqrt(i / 16) * 0.92, x = Math.cos(a) * d, z = Math.sin(a) * d, h = b.rng.range(0.24, 0.5); b.tube([[x, 0, z], [x + 0.03, h, z]], [0.018, 0.012], '#4fae5a', { sides: 4, swayTo: 0.06 }); b.sway = 0.06; for (let k = 0; k < 5; k++) { const q = (k / 5) * TAU; b.sweep({ spine: [[x + 0.03, h, z], [x + 0.03 + Math.cos(q) * 0.08, h + 0.045, z + Math.sin(q) * 0.08], [x + 0.03 + Math.cos(q) * 0.15, h + 0.02, z + Math.sin(q) * 0.15]], width: petalW(0.055, 0.55), thick: () => 0.01, up: [0, 1, 0], color: () => hex(P[i % 3 ? 0 : 1]), glow: () => 0.3, steps: 3, sides: 4 }); } b.blob([x + 0.03, h + 0.03, z], [0.035, 0.03, 0.035], '#ffd84a', { detail: 1, lump: 0, glow: 0.6 }); b.sway = 0; } for (let i = 0; i < 7; i++) { const a = i * 1.7, d = 0.55; b.leaves([Math.cos(a) * d, 0.1, Math.sin(a) * d], [0.25, 0.1, 0.25], 3, 0.15, '#b8ea4a', '#3fa050', { sway: 0.02 }); } }
  if (kind === 'lantern') { b.rock([0, 0.08, 0], [0.32, 0.2, 0.32], STONE2, { planes: 11, detail: 1 }); b.tube([[0, 0, 0], [0.05, 0.8, 0], [0, 1.5, 0], [0.3, 1.78, 0], [0.42, 1.6, 0]], [0.065, 0.05, 0.035], WOOD, { sides: 6 }); b.at([0.42, 1.3, 0], [0, 0, 0], 1, () => { b.lathe([[0.02, 0.26], [0.15, 0.17], [0.17, 0.12]], BRASS, { sides: 8, wob: 0 }); b.crystal([0, -0.16, 0], 0.11, 0.3, CY, CY2, { glow: 2 }); }); }
  if (kind === 'mushroom') { b.tube([[0, -0.1, 0], [0.12, 0.8, 0], [0, 1.6, 0]], [0.32, 0.2, 0.24], '#fff0dc', { sides: 9 }); b.at([0, 1.62, 0], [0.08, 0, -0.06], 1, () => { b.lathe([[0.02, 0.78], [0.6, 0.66], [1.05, 0.32], [1.28, -0.08], [1.2, -0.2]], (t) => mixRGB(hex('#ff6f8e'), hex('#c4305e'), t), { sides: 20, wob: 0.03 }); b.lathe([[1.2, -0.19], [0.6, -0.02], [0.2, 0.02]], (_t, a) => (Math.sin(a * 24) > 0 ? hex('#ffe2cc') : hex('#e8b2a4')), { sides: 48, wob: 0 }); for (const [a, r, s] of [[0, 0, 0.2], [0.8, 0.62, 0.16], [2.3, 0.7, 0.14], [3.9, 0.6, 0.18], [5.2, 0.86, 0.12], [1.6, 1.02, 0.1]] as const) { const y = 0.78 - r * r * 0.52; b.blob([Math.cos(a) * r, y, Math.sin(a) * r], [s, 0.05, s], '#fff4e2', { detail: 1, lump: 0, glow: 0.5, rot: [Math.sin(a) * r * 0.8, 0, -Math.cos(a) * r * 0.8] }); } }); }
  if (kind === 'bench') { b.tube([[-0.8, 0.3, 0], [0.8, 0.32, 0]], [0.27, 0.25], WOOD, { sides: 9, cap: '#e2b98a' }); b.box([0, 0.5, 0], [0.76, 0.04, 0.2], WOOD2, { jitter: 0.012 }); for (const s of [1, -1]) b.rock([0.5 * s, 0.06, 0.1], [0.2, 0.18, 0.3], STONE2, { planes: 11, detail: 1 }); b.leaves([-0.72, 0.5, 0.1], [0.16, 0.12, 0.16], 5, 0.14, '#cdf04c', '#3a9a58'); }
  if (kind === 'cairn') { let y = 0; for (const [r, h] of [[0.48, 0.22], [0.36, 0.17], [0.27, 0.15], [0.18, 0.11], [0.1, 0.08]]) { b.rock([b.rng.range(-0.05, 0.05), y + h * 0.8, b.rng.range(-0.05, 0.05)], [r, h, r * 0.9], [STONE, STONE2, PALE][b.rng.int(0, 2)], { planes: 14, detail: 2, rot: [0, b.rng.range(0, 6), 0] }); y += h * 1.55; } }
  if (kind === 'path') for (const [x, z, r] of [[-0.45, -0.4, 0.42], [0.45, -0.1, 0.38], [-0.2, 0.55, 0.4]] as const) b.rock([x + b.rng.range(-0.1, 0.1), 0.0, z + b.rng.range(-0.1, 0.1)], [r, 0.09, r * 0.85], v % 2 ? STONE : PALE, { planes: 14, detail: 1, rot: [0, b.rng.range(0, 6), 0] });
  if (kind === 'ball') { const s = 14; const st = b.count; void st; b.blob([0, 0, 0], [0.42, 0.42, 0.42], '#ff6f8e', { detail: 3, lump: 0 }); for (let i = 0; i < b.count; i++) { const a = Math.atan2(b.pos[i * 3 + 2], b.pos[i * 3]), k = Math.floor(((a + Math.PI) / TAU) * 6) % 3, c = hex(['#ff6f8e', '#fff0d0', '#54cfe0'][k]); b.col[i * 4] = c[0]; b.col[i * 4 + 1] = c[1]; b.col[i * 4 + 2] = c[2]; } void s; }
  return b.build();
}

/** The Heartlight's cradle. The crystal itself is a separate, animated mesh. */
export function heartBase(lvl: number) {
  const b = new Builder(40 + lvl), R = [2.0, 2.2, 2.4, 2.6][lvl - 1];
  b.lathe([[R, -0.2], [R, 0.16], [R - 0.12, 0.24], [0.02, 0.25]], (t, a) => mixRGB(hex(PALE), hex(STONE2), 0.35 + 0.35 * Math.sin(a * 9 + Math.floor(t * 4))), { sides: 30, wob: 0.03 });
  if (lvl > 1) b.lathe([[R - 0.55, 0.2], [R - 0.55, 0.44], [R - 0.68, 0.5], [0.02, 0.51]], PALE, { sides: 26, wob: 0.02 });
  const broken = lvl === 1;
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.52, x = Math.cos(a) * (R - 0.18), z = Math.sin(a) * (R - 0.18), h = broken ? [1.5, 0.5, 0.9, 0.3, 1.1, 0.4][i] : 1.5 + lvl * 0.35; b.at([x, 0.1, z], [broken ? b.rng.range(-0.1, 0.1) : 0, -a, broken ? b.rng.range(-0.1, 0.1) : -0.08], 1, () => { b.lathe([[0.27, 0], [0.22, 0.14], [0.18, h * 0.5], [0.2, h]], (t) => mixRGB(hex(STONE), hex(PALE), t), { sides: 9, wob: 0.04 }); if (broken) b.rock([0, h, 0], [0.2, 0.1, 0.2], PALE, { planes: 9, detail: 1 }); else { b.box([0, h + 0.07, 0], [0.26, 0.09, 0.26], PALE, { jitter: 0.02 }); if (lvl > 2) b.crystal([0, h + 0.14, 0], 0.11, 0.42, '#ff9ae0', '#fff0fc', { glow: 1.5 }); } }); }
  if (broken) { b.rock([1.9, 0.12, 1.5], [0.5, 0.26, 0.24], STONE, { planes: 10, rot: [0, 0.6, 0.1] }); b.rock([-1.7, 0.1, 1.9], [0.3, 0.2, 0.26], PALE, { planes: 10 }); b.leaves([-1.6, 0.4, -0.9], [0.5, 0.2, 0.5], 12, 0.2, '#cdf04c', '#3a9a58', { sway: 0.03 }); b.leaves([1.5, 0.35, -1.0], [0.4, 0.2, 0.4], 9, 0.2, '#ff9ad0', '#3a9a58', { sway: 0.03 }); }
  else for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.52 + TAU / 12, r = R - 0.1; b.sweep({ spine: [[Math.cos(a - 0.5) * r, 1.85 + lvl * 0.36, Math.sin(a - 0.5) * r], [Math.cos(a) * r * 1.02, 2.02 + lvl * 0.4, Math.sin(a) * r * 1.02], [Math.cos(a + 0.5) * r, 1.85 + lvl * 0.36, Math.sin(a + 0.5) * r]], width: () => 0.13, thick: () => 0.09, up: [Math.cos(a), 0, Math.sin(a)], color: () => hex(PALE), steps: 6, sides: 6 }); }
  return b.build();
}
export function heartCrystal(lvl: number) {
  const b = new Builder(60 + lvl), h = [1.5, 2.2, 3.1, 4.1][lvl - 1], r = [0.42, 0.55, 0.7, 0.85][lvl - 1], A = '#ff7fd0', B = '#fff2ff';
  b.crystal([0, 0, 0], r, h, A, B, { sides: 6, glow: 1.5 });
  for (let i = 0; i < 3 + lvl; i++) { const a = (i / (3 + lvl)) * TAU + 0.3; b.crystal([Math.cos(a) * r * 0.75, -0.05, Math.sin(a) * r * 0.75], r * 0.4, h * b.rng.range(0.32, 0.55), '#b06bff', '#ffd0f4', { rot: [Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45], glow: 1.2 }); }
  return b.build();
}
export function ruin(kind: 'wall' | 'pillar' | 'arch', seed = 1) {
  const b = new Builder(seed * 3 + 70);
  if (kind === 'wall') { for (let r = 0; r < 3; r++) for (let i = 0; i < 5 - r * (1 + (seed % 2)); i++) b.box([-1.3 + i * 0.66 + (r % 2) * 0.2, 0.2 + r * 0.4, 0], [0.32, 0.19, 0.28], [STONE, PALE, STONE2][(i + r + seed) % 3], { bevel: 0.07, jitter: 0.05, top: MOSS }); b.leaves([-1.2, 0.7, 0.1], [0.5, 0.3, 0.3], 14, 0.2, '#cdf04c', '#3a9a58', { sway: 0.03 }); }
  if (kind === 'pillar') { b.box([0, 0.12, 0], [0.55, 0.16, 0.55], STONE2, { jitter: 0.03, top: MOSS }); b.lathe([[0.36, 0.2], [0.3, 0.9], [0.32, 1.4 + (seed % 3) * 0.5]], (t, a) => mixRGB(hex(PALE), hex(STONE), 0.5 + 0.5 * Math.sin(a * 8) * (1 - t * 0.2)), { sides: 16, wob: 0.02 }); b.rock([0, 1.45 + (seed % 3) * 0.5, 0], [0.33, 0.13, 0.33], PALE, { planes: 9 }); b.leaves([0.2, 0.6, 0.2], [0.3, 0.5, 0.3], 12, 0.18, '#ff9ad0', '#3a9a58', { sway: 0.03 }); }
  if (kind === 'arch') { for (const s of [1, -1]) for (let i = 0; i < 4; i++) b.box([1.5 * s + b.rng.range(-0.04, 0.04), 0.35 + i * 0.66, 0], [0.42, 0.32, 0.44], [STONE, PALE, STONE2][i % 3], { bevel: 0.08, jitter: 0.04 }); for (let i = 0; i < 7; i++) { if (i === 5 && seed % 2) continue; const a = Math.PI * ((i + 0.5) / 7); b.box([Math.cos(a) * 1.55, 2.75 + Math.sin(a) * 1.35, 0], [0.34, 0.4, 0.42], i % 2 ? PALE : STONE, { rot: [0, 0, a - Math.PI / 2], bevel: 0.08, jitter: 0.03 }); } b.leaves([-1.4, 3.4, 0], [0.8, 0.45, 0.5], 26, 0.26, '#ff9ad0', '#b03a86', { sway: 0.04 }); b.leaves([1.6, 1.2, 0.3], [0.35, 0.9, 0.3], 20, 0.2, '#cdf04c', '#3a9a58', { sway: 0.03 }); }
  return b.build();
}
export function scaffold(size: number) { const b = new Builder(size), h = size * 0.9; for (const x of [-h, h]) for (const z of [-h, h]) b.tube([[x, -0.1, z], [x * 0.98, 1.9, z * 0.98]], [0.07, 0.06], WOOD2, { sides: 5 }); for (const y of [0.8, 1.6]) { b.tube([[-h, y, h], [h, y + 0.08, h]], [0.05, 0.05], WOOD, { sides: 5 }); b.tube([[h, y, -h], [h, y, h]], [0.05, 0.05], WOOD, { sides: 5 }); } return b.build(); }
