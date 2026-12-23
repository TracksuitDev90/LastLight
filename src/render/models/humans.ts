/** The kingdom: navy cloth, steel plate, brass machinery, and stolen light in glass coils. */
import { Builder } from '../geo';
import { hex, mixRGB, TAU, type RGB, type V3 } from '../../core/math';
import type { HumanKind } from '../../data/humans';
import type * as THREE from 'three';

const NAVY = '#2c3a78', NAVY2 = '#1f2a5c', STEEL = '#aeb9d2', STEEL2 = '#7f8bb0', BRASS = '#e0a743', BRASS2 = '#a8702a', LEATHER = '#7a4b3a', GLASS = '#7ff3ff', RED = '#c23a5a', SKIN = '#e8b48e';
export const HBONES: Record<string, { p: V3; parent?: string }> = {
  hips: { p: [0, 0.78, 0] }, chest: { p: [0, 0.98, 0], parent: 'hips' }, head: { p: [0, 1.42, 0.02], parent: 'chest' },
  armL: { p: [0.31, 1.3, 0], parent: 'chest' }, armR: { p: [-0.31, 1.3, 0], parent: 'chest' }, prop: { p: [-0.42, 0.88, 0.12], parent: 'armR' }, propL: { p: [0.42, 0.88, 0.12], parent: 'armL' },
  legL: { p: [0.15, 0.76, 0], parent: 'hips' }, legR: { p: [-0.15, 0.76, 0], parent: 'hips' }, cape: { p: [0, 1.3, -0.2], parent: 'chest' },
};
export const HNAMES = ['root', ...Object.keys(HBONES)];
const I = Object.fromEntries(HNAMES.map((n, i) => [n, i]));

export function coil(b: Builder, p: V3, r: number, h: number, rot: V3 = [0, 0, 0]) {
  b.at(p, rot, 1, () => {
    b.lathe([[r * 0.7, -h / 2], [r, -h / 2 + 0.02], [r, h / 2 - 0.02], [r * 0.7, h / 2]], GLASS, { sides: 8, wob: 0, glow: 1.4 });
    for (const y of [-h / 2, 0, h / 2]) b.lathe([[r * 0.9, y - 0.03], [r * 1.18, y - 0.03], [r * 1.18, y + 0.03], [r * 0.9, y + 0.03]], BRASS, { sides: 8, wob: 0 });
  });
}

/** Four of them stand in the clearing by day and are very patient about it. */
function strawGeo(b: Builder, on: (n: string, f: () => void) => void): THREE.BufferGeometry {
  const S1 = '#e9c566', S2 = '#c9963f', SACK = '#e8d3a4', tuft = (p: V3, dir: V3, n: number, r: number) => { for (let i = 0; i < n; i++) { const a = (i / n) * TAU, q: V3 = [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r]; b.sweep({ spine: [q, [q[0] + dir[0] * 0.5 + Math.cos(a) * 0.05, q[1] + dir[1] * 0.5, q[2] + dir[2] * 0.5 + Math.sin(a) * 0.05], [q[0] + dir[0] + Math.cos(a) * 0.13, q[1] + dir[1], q[2] + dir[2] + Math.sin(a) * 0.13]], width: (t) => 0.055 * (1 - t * 0.7), thick: () => 0.03, color: (t) => mixRGB(hex(S2), hex(S1), t), steps: 4, sides: 4 }); } };
  on('hips', () => { b.tube([[0, 0, 0], [0, 0.6, 0]], [0.075, 0.07], '#a87456', { sides: 7 }); b.blob([0, 0.8, 0], [0.27, 0.27, 0.23], S1, { detail: 2, lump: 0.05, c2: S2 }); tuft([0, 0.66, 0], [0, -0.3, 0], 13, 0.19); });
  on('chest', () => { b.blob([0, 1.12, 0], [0.31, 0.3, 0.24], S1, { detail: 2, lump: 0.05, c2: S2 }); b.lathe([[0.24, 0.89], [0.29, 0.9], [0.29, 0.96], [0.24, 0.97]], '#a87456', { sides: 11, wob: 0.03 }); b.lathe([[0.2, 1.32], [0.27, 1.3], [0.25, 1.4], [0.17, 1.41]], '#d1426f', { sides: 11, wob: 0.04 }); b.sweep({ spine: [[0.12, 1.33, 0.2], [0.19, 1.18, 0.27], [0.2, 1.02, 0.26]], width: () => 0.075, thick: () => 0.025, color: () => hex('#d1426f'), steps: 4, sides: 5 }); });
  for (const s of [1, -1]) on(s > 0 ? 'armL' : 'armR', () => { b.tube([[0.2 * s, 1.27, 0], [0.62 * s, 1.25, 0.03]], [0.1, 0.085], S1, { sides: 7 }); tuft([0.6 * s, 1.25, 0.03], [0.22 * s, 0, 0], 8, 0.06); });
  on('head', () => { b.blob([0, 1.6, 0], [0.24, 0.23, 0.22], SACK, { detail: 2, lump: 0.03 }); for (const s of [1, -1]) b.blob([0.085 * s, 1.63, 0.2], [0.034, 0.042, 0.025], '#4a2a4c', { detail: 1, lump: 0 }); b.tube([[-0.08, 1.52, 0.205], [0, 1.495, 0.22], [0.08, 1.52, 0.205]], [0.012, 0.014, 0.012], '#4a2a4c', { sides: 4 }); b.lathe([[0.42, 1.73], [0.4, 1.76], [0.21, 1.79], [0.18, 1.98], [0.01, 2.02]], (t) => mixRGB(hex('#d9a94e'), hex('#f3d98c'), t), { sides: 13, wob: 0.05 }); b.lathe([[0.215, 1.79], [0.225, 1.8], [0.21, 1.86], [0.2, 1.86]], '#6f45cf', { sides: 13, wob: 0 }); });
  return b.build(true);
}
export function humanGeo(kind: HumanKind): THREE.BufferGeometry {
  const b = new Builder(kind.charCodeAt(0) * 7 + 3), on = (n: string, f: () => void) => { b.bone = I[n]; f(); };
  if (kind === 'straw') return strawGeo(b, on);
  const big = kind === 'cager' || kind === 'shield' || kind === 'warden', w = big ? 1.22 : kind === 'scout' ? 0.86 : 1;
  const plate = kind !== 'scout';
  for (const s of [1, -1]) {
    on(s > 0 ? 'legL' : 'legR', () => {
      b.tube([[0.15 * s * w, 0.8, 0], [0.16 * s * w, 0.45, 0.02], [0.16 * s * w, 0.2, 0]], [0.13 * w, 0.115 * w, 0.1 * w], NAVY2, { sides: 7 });
      b.blob([0.16 * s * w, 0.13, 0.06], [0.135 * w, 0.14, 0.21], plate ? STEEL2 : LEATHER, { detail: 1, lump: 0 });
      if (plate) b.blob([0.16 * s * w, 0.46, 0.07], [0.1 * w, 0.11, 0.09], STEEL, { detail: 1, lump: 0 });
    });
    on(s > 0 ? 'armL' : 'armR', () => {
      b.tube([[0.31 * s * w, 1.3, 0], [0.4 * s * w, 1.08, 0.02], [0.42 * s * w, 0.9, 0.12]], [0.115 * w, 0.1 * w, 0.085 * w], kind === 'engineer' ? '#8a5a3e' : NAVY, { sides: 7 });
      b.blob([0.42 * s * w, 0.87, 0.14], [0.1 * w, 0.1 * w, 0.11 * w], big ? STEEL2 : LEATHER, { detail: 1, lump: 0 });
      if (plate && kind !== 'engineer') { b.blob([0.34 * s * w, 1.36, 0], [0.19 * w, 0.15 * w, 0.2 * w], STEEL, { detail: 2, lump: 0, c2: STEEL2 }); b.lathe([[0, 0], [0.001, 0]], BRASS); b.blob([0.4 * s * w, 1.38, 0.1], [0.05, 0.05, 0.05], BRASS, { detail: 1, lump: 0 }); }
    });
  }
  const trim = (t: number): RGB => (t > 0.82 ? hex(BRASS) : mixRGB(hex(NAVY), hex(NAVY2), t));
  on('hips', () => { b.at([0, 0, 0.0], [0, 0, 0], [w, 1, w * 0.86], () => b.lathe([[0.2, 0.92], [0.25, 0.8], [0.31, 0.62], [0.35, 0.5], [0.36, 0.45], [0.3, 0.46]], trim, { sides: 14, wob: 0.05 })); b.at([0, 0.88, 0], [0, 0, 0], [w, 1, w * 0.86], () => b.lathe([[0.24, -0.05], [0.285, -0.04], [0.285, 0.04], [0.24, 0.05]], LEATHER, { sides: 12, wob: 0 })); b.box([0, 0.88, 0.235 * w], [0.06, 0.05, 0.02], BRASS, { jitter: 0, bevel: 0.015 }); });
  on('chest', () => {
    b.blob([0, 1.14, 0], [0.31 * w, 0.29, 0.235 * w], NAVY, { detail: 2, lump: 0 });
    if (plate) { b.blob([0, 1.17, 0.045], [0.285 * w, 0.24, 0.225 * w], kind === 'engineer' ? LEATHER : STEEL, { detail: 2, lump: 0, c2: kind === 'engineer' ? '#5a3430' : STEEL2 }); if (kind !== 'engineer') { b.lathe([[0, 0], [0.001, 0]], BRASS); b.crystal([0, 1.14, 0.27 * w], 0.05, 0.12, GLASS, '#d8ffff', { sides: 4, glow: 1.3 }); } }
  });
  // Kingdom cloak.
  if (kind !== 'engineer' && kind !== 'cager') on('cape', () => { const L = kind === 'warden' ? 0.98 : 0.72, col = kind === 'scout' ? '#54417e' : kind === 'warden' ? '#5b1f4a' : NAVY; b.sweep({ spine: [[0, 1.42, -0.15], [0, 1.2, -0.27], [0, 1.42 - L, -0.36]], width: (t) => (0.24 + t * 0.16) * w, thick: () => 0.022, up: [0, 0, 1], color: (t) => (t > 0.86 ? hex(BRASS) : mixRGB(hex(col), hex(NAVY2), t * 0.7)), bones: [I.cape], steps: 8, sides: 8 }); });

  const visor = (y: number, z: number, wd: number) => { b.box([0, y, z], [wd, 0.022, 0.02], '#ffd98a', { glow: 1.2, jitter: 0, bevel: 0.008 }); };
  on('head', () => {
    if (kind === 'scout') {
      b.blob([0, 1.54, 0.03], [0.16, 0.18, 0.16], SKIN, { detail: 2, lump: 0 });
      b.at([0, 1.54, -0.02], [0.12, 0, 0], 1, () => b.lathe([[0.02, 0.36], [0.09, 0.27], [0.19, 0.13], [0.215, -0.02], [0.23, -0.16], [0.19, -0.18]], '#6a4f9c', { sides: 12, wob: 0.03 }));
      b.box([0, 1.56, 0.19], [0.15, 0.09, 0.03], '#f3c9a2', { jitter: 0 });
      for (const s of [1, -1]) b.at([0.07 * s, 1.59, 0.21], [Math.PI / 2, 0, 0], 1, () => { b.lathe([[0.03, -0.02], [0.068, -0.02], [0.068, 0.035], [0.045, 0.04]], BRASS, { sides: 9, wob: 0 }); b.lathe([[0.05, 0.02], [0.001, 0.032]], GLASS, { sides: 9, wob: 0, glow: 1 }); });
    } else if (kind === 'hunter') {
      b.blob([0, 1.53, 0.02], [0.155, 0.18, 0.16], SKIN, { detail: 2, lump: 0 });
      b.box([0, 1.47, 0.14], [0.13, 0.07, 0.05], RED, { jitter: 0.01 }); visor(1.57, 0.175, 0.095);
      b.at([0, 1.63, 0], [-0.08, 0, 0], 1, () => b.lathe([[0.01, 0.22], [0.1, 0.19], [0.17, 0.1], [0.185, 0.02], [0.34, -0.05], [0.345, -0.075], [0.16, -0.02]], (t) => (t > 0.78 ? hex(STEEL2) : t > 0.52 && t < 0.62 ? hex(BRASS) : hex(STEEL)), { sides: 14, wob: 0.01 }));
      b.sweep({ spine: [[0.15, 1.68, -0.04], [0.26, 1.84, -0.16], [0.24, 1.88, -0.36]], width: (t) => 0.06 * Math.sin(Math.PI * (0.2 + t * 0.8)), thick: () => 0.012, color: () => hex(RED), bones: [I.head], steps: 6, sides: 6 });
    } else if (kind === 'shield') {
      b.lathe([[0.01, 1.8], [0.11, 1.77], [0.19, 1.65], [0.2, 1.5], [0.185, 1.36], [0.12, 1.34]], (t) => mixRGB(hex(STEEL), hex(STEEL2), t), { sides: 12, wob: 0 }); visor(1.57, 0.19, 0.13); b.box([0, 1.5, 0.195], [0.025, 0.12, 0.02], BRASS, { jitter: 0 });
      b.sweep({ spine: [[0, 1.76, 0.1], [0, 1.95, -0.02], [0, 1.84, -0.24], [0, 1.6, -0.32]], width: (t) => 0.07 * Math.sin(Math.PI * (0.25 + t * 0.75)), thick: () => 0.05, up: [1, 0, 0], color: () => hex(RED), bones: [I.head], steps: 8, sides: 7 });
    } else if (kind === 'engineer') {
      b.blob([0, 1.53, 0.02], [0.17, 0.19, 0.17], SKIN, { detail: 2, lump: 0 });
      b.at([0, 1.54, 0.05], [0.05, 0, 0], 1, () => b.box([0, 0, 0.12], [0.14, 0.15, 0.06], BRASS, { jitter: 0.008, bevel: 0.04 })); visor(1.58, 0.235, 0.1);
      b.lathe([[0.01, 1.78], [0.12, 1.75], [0.19, 1.64], [0.2, 1.58]], LEATHER, { sides: 11, wob: 0.02 });
    } else if (kind === 'cager') {
      b.lathe([[0.01, 1.78], [0.18, 1.76], [0.2, 1.7], [0.205, 1.38], [0.12, 1.36]], (t) => mixRGB(hex(STEEL2), hex('#5a6388'), t), { sides: 9, wob: 0.01 }); visor(1.6, 0.195, 0.14);
      for (let i = -2; i <= 2; i++) b.box([i * 0.045, 1.47, 0.2], [0.008, 0.05, 0.01], '#2a2f55', { jitter: 0, bevel: 0.002 });
      b.lathe([[0.2, 1.68], [0.235, 1.68], [0.235, 1.73], [0.2, 1.73]], BRASS, { sides: 9, wob: 0 });
    } else {
      b.lathe([[0.01, 1.82], [0.1, 1.79], [0.18, 1.66], [0.185, 1.5], [0.16, 1.36], [0.1, 1.34]], (t) => mixRGB(hex('#d6deef'), hex(STEEL2), t), { sides: 12, wob: 0 }); visor(1.56, 0.175, 0.12);
      for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; b.crystal([Math.cos(a) * 0.17, 1.7, Math.sin(a) * 0.17], 0.03, i % 2 ? 0.2 : 0.3, BRASS2, BRASS, { sides: 4, glow: 0.3, rot: [Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25] }); }
      b.sweep({ spine: [[0, 1.4, 0.16], [0, 1.24, 0.2], [0, 1.06, 0.27]], width: (t) => 0.11 * (1 - t * 0.7), thick: () => 0.05, color: () => hex('#f0eee8'), bones: [I.head], steps: 5, sides: 7 });
    }
  });

  if (kind === 'scout') {
    on('prop', () => b.at([-0.42, 0.88, 0.16], [Math.PI / 2 - 0.2, 0, 0], 1, () => { b.lathe([[0.035, -0.1], [0.045, 0.08], [0.055, 0.1], [0.055, 0.26], [0.075, 0.28], [0.07, 0.34], [0.01, 0.33]], (t) => (t > 0.6 ? hex(BRASS) : hex(LEATHER)), { sides: 8, wob: 0 }); }));
    on('chest', () => { b.box([0.24, 0.98, -0.1], [0.11, 0.1, 0.07], LEATHER, { jitter: 0.01 }); b.box([-0.08, 1.02, -0.24], [0.05, 0.2, 0.05], '#efe2c0', { rot: [0, 0, 0.7], jitter: 0.01 }); });
  } else if (kind === 'hunter') {
    on('prop', () => b.at([-0.36, 0.92, 0.24], [0, 0.0, 0], 1, () => {
      b.box([0, 0, 0.1], [0.035, 0.045, 0.34], LEATHER, { jitter: 0.004 }); b.box([0, 0.055, 0.2], [0.018, 0.018, 0.26], GLASS, { glow: 1.2, jitter: 0 });
      for (const s of [1, -1]) b.sweep({ spine: [[0, 0.02, 0.4], [0.2 * s, 0.02, 0.38], [0.36 * s, 0.02, 0.22]], width: (t) => 0.035 * (1 - t * 0.5), thick: () => 0.025, up: [0, 1, 0], color: () => hex(BRASS), bones: [I.prop], steps: 5, sides: 6 });
      b.tube([[0.35, 0.02, 0.22], [0, 0.04, 0.02], [-0.35, 0.02, 0.22]], [0.01, 0.01], GLASS, { sides: 4, glow: 1, steps: 2 });
    }));
    on('chest', () => { b.tube([[-0.14, 0.95, -0.24], [0.14, 1.5, -0.27]], [0.08, 0.09], LEATHER, { sides: 7 }); for (let i = 0; i < 4; i++) b.crystal([0.11 + i * 0.03, 1.46, -0.3 + (i % 2) * 0.06], 0.02, 0.18, STEEL, GLASS, { sides: 4, glow: 0.8, rot: [0, 0, -0.25] }); });
  } else if (kind === 'shield') {
    on('propL', () => b.at([0.44, 0.92, 0.36], [0, 0.12, 0], 1, () => {
      b.box([0, 0, 0], [0.42, 0.66, 0.05], NAVY, { bevel: 0.05, jitter: 0.012 }); b.box([0, 0, 0.03], [0.34, 0.57, 0.04], '#3a4a92', { bevel: 0.03, jitter: 0.01 });
      for (const y of [-0.58, 0.58]) b.box([0, y, 0.05], [0.42, 0.05, 0.03], BRASS, { bevel: 0.02, jitter: 0.004 });
      // A star behind bars: the kingdom's mark.
      b.at([0, 0.02, 0.09], [0, 0, 0], 1, () => { for (let i = 0; i < 4; i++) b.crystal([0, 0, 0], 0.045, 0.24, BRASS, '#ffe09a', { sides: 4, rot: [0, 0, (i * TAU) / 4], glow: 0.35 }); for (const x of [-0.12, 0, 0.12]) b.box([x, 0, 0.05], [0.014, 0.28, 0.014], STEEL, { jitter: 0, bevel: 0.004 }); });
    }));
    on('prop', () => b.at([-0.44, 0.9, 0.18], [0.35, 0, 0], 1, () => { b.tube([[0, -0.12, 0], [0, 0.14, 0]], [0.03, 0.03], LEATHER, { sides: 6 }); b.box([0, 0.15, 0], [0.09, 0.025, 0.03], BRASS, { jitter: 0 }); b.sweep({ spine: [[0, 0.16, 0], [0, 0.44, 0], [0, 0.72, 0]], width: (t) => 0.055 * (1 - t * t), thick: () => 0.015, color: () => hex('#dfe8ff'), bones: [I.prop], steps: 5, sides: 4 }); }));
  } else if (kind === 'engineer') {
    on('prop', () => b.at([-0.43, 0.9, 0.18], [0.3, 0, 0], 1, () => { b.tube([[0, -0.16, 0], [0, 0.56, 0]], [0.03, 0.035], LEATHER, { sides: 6 }); b.box([0, 0.6, 0.02], [0.09, 0.1, 0.2], STEEL2, { jitter: 0.01, bevel: 0.03 }); b.box([0, 0.6, 0.23], [0.07, 0.08, 0.02], GLASS, { glow: 1, jitter: 0 }); }));
    on('chest', () => { b.box([0, 1.2, -0.31], [0.22, 0.26, 0.13], BRASS2, { bevel: 0.05, jitter: 0.012 }); coil(b, [0.1, 1.26, -0.46], 0.07, 0.36); coil(b, [-0.1, 1.26, -0.46], 0.07, 0.36); b.tube([[0.16, 1.42, -0.3], [0.17, 1.72, -0.34]], [0.045, 0.06], '#5a6388', { sides: 7 }); });
  } else if (kind === 'cager') {
    on('chest', () => { b.at([0, 1.22, -0.44], [0.1, 0, 0], 1, () => { for (const y of [-0.42, 0.42]) b.at([0, y, 0], [0, 0, 0], [1, 1, 0.62], () => b.lathe([[0.3, -0.03], [0.4, -0.03], [0.4, 0.03], [0.3, 0.03]], BRASS, { sides: 10, wob: 0 })); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.tube([[Math.cos(a) * 0.34, -0.42, Math.sin(a) * 0.21], [Math.cos(a) * 0.34, 0.42, Math.sin(a) * 0.21]], [0.022, 0.022], GLASS, { sides: 5, glow: 0.8 }); } }); });
    on('prop', () => b.at([-0.5, 0.86, 0.16], [0.5, 0, 0], 1, () => { b.tube([[0, -0.3, 0], [0, 0.78, 0]], [0.03, 0.03], STEEL2, { sides: 6 }); b.at([0, 0.86, 0], [Math.PI / 2, 0, 0], 1, () => b.lathe([[0.1, -0.02], [0.15, -0.02], [0.15, 0.02], [0.1, 0.02]], BRASS, { sides: 10, wob: 0 })); }));
  } else if (kind === 'warden') {
    on('chest', () => {
      // Harvested light, worn like a halo.
      b.at([0, 1.42, -0.34], [Math.PI / 2, 0, 0], 1, () => { b.lathe([[0.5, -0.03], [0.58, -0.03], [0.58, 0.03], [0.5, 0.03]], BRASS, { sides: 22, wob: 0 }); });
      for (let i = 0; i < 7; i++) { const a = Math.PI * (i / 6); coil(b, [Math.cos(a) * 0.54, 1.42 + Math.sin(a) * 0.54, -0.34], 0.05, 0.17, [0, 0, a]); }
      b.box([0, 1.3, -0.26], [0.1, 0.22, 0.09], BRASS2, { jitter: 0.01 });
    });
    on('prop', () => b.at([-0.56, 0.9, 0.18], [0, 0, 0], 1, () => {
      b.tube([[0, -0.8, 0], [0, 0.95, 0]], [0.035, 0.04], '#4a3a6a', { sides: 7 }); b.lathe([[0.01, 0.92], [0.16, 0.98], [0.18, 1.02], [0.1, 1.03]], BRASS, { sides: 10, wob: 0 }); b.lathe([[0.1, 1.42], [0.18, 1.43], [0.14, 1.5], [0.01, 1.66]], BRASS, { sides: 10, wob: 0 });
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.tube([[Math.cos(a) * 0.15, 1.02, Math.sin(a) * 0.15], [Math.cos(a) * 0.15, 1.43, Math.sin(a) * 0.15]], [0.013, 0.013], STEEL, { sides: 4 }); }
      b.blob([0, 1.22, 0], [0.09, 0.11, 0.09], '#ff9ae0', { glow: 1.6, detail: 1 });
    }));
  }
  return b.build(true);
}

export function cageGeo() {
  const b = new Builder(9);
  for (const y of [0.06, 1.72]) b.at([0, y, 0], [0, 0, 0], 1, () => b.lathe([[0.02, -0.05], [0.96, -0.06], [1.06, 0], [0.96, 0.07], [0.02, 0.06]], (t) => mixRGB(hex(BRASS2), hex(BRASS), Math.sin(t * 3.1)), { sides: 16, wob: 0 }));
  for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, x = Math.cos(a) * 0.92, z = Math.sin(a) * 0.92; b.tube([[x, 0.1, z], [x * 1.06, 0.9, z * 1.06], [x, 1.7, z]], [0.034, 0.034], i % 2 ? GLASS : STEEL, { sides: 5, glow: i % 2 ? 1.1 : 0, steps: 4 }); }
  b.lathe([[0.5, 1.78], [0.3, 1.96], [0.12, 2.0], [0.02, 2.0]], BRASS, { sides: 12, wob: 0 }); coil(b, [0, 2.1, 0], 0.1, 0.24); b.at([0, 2.36, 0], [Math.PI / 2, 0, 0], 1, () => b.lathe([[0.1, -0.025], [0.15, -0.025], [0.15, 0.025], [0.1, 0.025]], STEEL2, { sides: 10, wob: 0 }));
  return b.build();
}
export function wagonGeo() {
  const b = new Builder(21);
  b.box([0, 0.78, 0], [1.0, 0.14, 1.9], '#6d4a4a', { bevel: 0.05, jitter: 0.02 }); b.box([0, 0.95, 0], [1.06, 0.05, 1.96], BRASS2, { bevel: 0.02, jitter: 0.01 });
  b.box([0, 1.28, 1.35], [0.85, 0.36, 0.5], NAVY, { bevel: 0.1, jitter: 0.02, top: '#46549c' }); b.tube([[0.4, 1.5, 1.35], [0.42, 2.3, 1.3]], [0.13, 0.17], STEEL2, { sides: 8 }); b.lathe([[0, 0], [0.001, 0]], BRASS);
  for (const x of [-0.45, 0, 0.45]) coil(b, [x, 1.3, 1.92], 0.11, 0.42);
  for (const x of [-0.95, 0.95]) for (const z of [-1.8, -0.6, 0.6]) b.tube([[x, 0.95, z], [x, 2.5, z]], [0.04, 0.04], STEEL, { sides: 6 });
  b.box([0, 2.54, -0.6], [1.1, 0.06, 1.35], BRASS, { bevel: 0.03, jitter: 0.01 }); b.sweep({ spine: [[0, 2.62, -1.9], [0, 2.86, -0.6], [0, 2.62, 0.7]], width: () => 1.12, thick: () => 0.05, up: [0, 1, 0], color: (t) => (Math.sin(t * 22) > 0 ? hex(NAVY) : hex('#dfe5f7')), steps: 14, sides: 10 });
  return b.build();
}
export function wheelGeo() {
  const b = new Builder(4);
  b.at([0, 0, 0], [0, 0, Math.PI / 2], 1, () => { b.lathe([[0.42, -0.08], [0.56, -0.08], [0.56, 0.08], [0.42, 0.08], [0.42, -0.08]], '#5a4048', { sides: 16, wob: 0 }); b.lathe([[0.01, -0.12], [0.13, -0.11], [0.13, 0.11], [0.01, 0.12]], BRASS, { sides: 10, wob: 0 }); });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.tube([[0, 0, 0], [0, Math.cos(a) * 0.45, Math.sin(a) * 0.45]], [0.04, 0.03], '#8a6050', { sides: 5 }); }
  return b.build();
}
export function tentGeo() {
  const b = new Builder(14);
  b.lathe([[0.03, 3.0], [0.5, 2.2], [1.5, 1.35], [1.62, 1.15], [1.55, 0.02]], (t, a) => (t > 0.62 && t < 0.72 ? hex(BRASS) : Math.sin(a * 8) > 0 ? hex(NAVY) : hex('#dfe5f7')), { sides: 32, wob: 0.02 });
  b.tube([[0, 2.9, 0], [0, 3.7, 0]], [0.04, 0.03], BRASS, { sides: 5 }); b.sweep({ spine: [[0, 3.6, 0], [0.4, 3.55, 0], [0.85, 3.62, 0]], width: (t) => 0.17 * (1 - t * 0.6), thick: () => 0.02, color: () => hex(RED), steps: 6, sides: 6 });
  b.box([0, 0.6, 1.5], [0.42, 0.62, 0.12], '#1a2048', { bevel: 0.1, jitter: 0.02 });
  return b.build();
}
