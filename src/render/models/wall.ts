/** One stretch of the ring wall, centred on the origin and running along X. Stretches meet end to end, so nothing may overhang. */
import { Builder } from '../geo';
import { hex, mixRGB, TAU } from '../../core/math';
import type { Theme } from './buildings';

const LOG = ['#a87456', '#8f5f4c', '#b98262', '#9a6850'], END = '#f0cfa0', DARK = '#5b3a44', ROPE = '#e0b872', STONE = '#b9b3d4', STONE2 = '#8f89b4', PALE = '#ddd8ee', MOSS = '#9fd04a', CY = '#59e0f0', CY2 = '#d4fbff';
/** How many logs make a stretch of this length. */
export const logs = (len: number) => Math.max(4, Math.min(9, Math.round(len / 0.34)));
export const span = (n: number) => n * 0.34;

/** `v` varies the pieces, `hurt` leaves it battered, `lamp` hangs a light on it. */
export function ringSection(lvl: number, n: number, v: number, hurt: boolean, lamp: boolean, th: Theme) {
  const b = new Builder(300 + lvl * 40 + n * 7 + v * 13 + (hurt ? 5 : 0)), L = span(n), r = b.rng;
  const log = (x: number, h: number, w: number, y0 = -0.9, z = 0, sharp = true) => {
    const c = LOG[Math.floor(r.next() * 4)], tilt = r.range(-0.018, 0.018), broke = hurt && r.chance(0.34), H = broke ? h * r.range(0.45, 0.75) : h;
    b.tube([[x, y0, z], [x + tilt, H * 0.5, z + tilt], [x + tilt * 2, H, z]], [w, w * 0.98, w * 0.92], (t, a) => mixRGB(hex(c), hex('#5b3a44'), 0.16 + 0.2 * Math.max(0, Math.sin(a * 5 + x * 9)) + (t < 0.55 ? 0.18 : 0)), { sides: 8 });
    // A cut point, pale where the axe went through, then a ring of bark under it.
    if (sharp && !broke) b.at([x + tilt * 2, H, z], [0, r.range(0, 3), 0], 1, () => { b.lathe([[w * 0.94, -0.02], [w * 0.6, 0.13], [0.012, 0.3]], (t, a) => mixRGB(hex(END), hex('#c98d62'), 0.2 + t * 0.2 + 0.25 * Math.max(0, Math.sin(a * 4))), { sides: 8, wob: 0.02 }); });
    else b.at([x + tilt * 2, H, z], [r.range(-0.3, 0.3), 0, r.range(-0.3, 0.3)], 1, () => { b.lathe([[w * 0.95, 0], [0.01, broke ? 0.09 : 0.02]], END, { sides: 8, wob: broke ? 0.1 : 0.02 }); });
    if (r.chance(0.3)) b.leaves([x, 0.06, z + w], [0.16, 0.08, 0.08], 3, 0.13, '#cdf04c', '#3a9a58', { sway: 0.03 });
  };
  const rope = (y: number, z: number, x0: number, x1: number, sag = 0.03, c = ROPE, w = 0.034) => { const k = 6; b.tube(Array.from({ length: k + 1 }, (_, i) => { const t = i / k; return [x0 + (x1 - x0) * t, y - Math.sin(t * Math.PI) * sag, z] as [number, number, number]; }), Array(k + 1).fill(w), (t) => mixRGB(hex(c), hex('#a87a4a'), 0.5 + 0.5 * Math.sin(t * 60)), { sides: 5 }); };
  if (lvl === 1) {
    for (let i = 0; i < n; i++) log(-L / 2 + (i + 0.5) * 0.34, 1.12 + r.range(-0.08, 0.14) + (i % 2) * 0.05, 0.165);
    for (const z of [0.17, -0.17]) { rope(0.86, z, -L / 2, L / 2); b.tube([[-L / 2, 0.42, z * 1.05], [L / 2, 0.43, z * 1.05]], [0.052, 0.052], DARK, { sides: 6 }); }
  } else if (lvl === 2) {
    const m = Math.max(2, Math.round(L / 0.62)); for (let row = 0; row < 3; row++) for (let i = 0; i < m; i++) { const w = L / m; b.rock([-L / 2 + (i + 0.5) * w + (row % 2 ? 0.06 : -0.03), -0.18 + row * 0.33, 0], [w * 0.56, 0.23, 0.33 - row * 0.03], [STONE, STONE2, PALE][r.int(0, 2)], { planes: 12, detail: 2, rot: [0, r.range(-0.1, 0.1), 0], top: th === 'lush' ? MOSS : undefined }); }
    for (let i = 0; i < n; i++) log(-L / 2 + (i + 0.5) * 0.34, 1.42 + r.range(-0.06, 0.1), 0.145, 0.5); rope(1.2, 0.15, -L / 2, L / 2); b.tube([[-L / 2, 0.93, 0.16], [L / 2, 0.93, 0.16]], [0.05, 0.05], DARK, { sides: 6 });
  } else {
    const m = Math.max(2, Math.round(L / 0.66)); for (let row = 0; row < 4; row++) for (let i = 0; i < m; i++) { const w = L / m, off = row % 2 ? w * 0.28 : 0; if (hurt && row === 3 && r.chance(0.5)) continue; b.box([-L / 2 + (i + 0.5) * w - off * 0.5, -0.1 + row * 0.42, 0], [w * 0.5 - 0.012, 0.2, 0.3 - row * 0.015], [STONE, STONE2, PALE, STONE][r.int(0, 3)], { bevel: 0.07, jitter: 0.02 }); }
    if (!hurt) { b.box([0, 1.5, 0], [L / 2 - 0.005, 0.085, 0.36], PALE, { bevel: 0.05, jitter: 0.01, top: th === 'lush' ? MOSS : undefined }); for (const z of [0.31, -0.31]) b.box([0, 0.92, z], [L / 2 - 0.12, 0.03, 0.02], CY, { glow: 1.5, jitter: 0, bevel: 0.01 }); }
  }
  if (lamp && !hurt) {
    const top = [1.66, 1.86, 1.62][lvl - 1]; if (lvl < 3) { b.tube([[0, -0.6, 0.02], [0.02, top, 0.02]], [0.2, 0.17], LOG[1], { sides: 8, cap: END }); b.lathe([[0.2, top - 0.42], [0.235, top - 0.4], [0.235, top - 0.28], [0.2, top - 0.26]], ROPE, { sides: 9 }); } else b.box([0, 1.0, 0], [0.34, 0.72, 0.4], PALE, { bevel: 0.08, jitter: 0.02 });
    b.lathe([[0.2, top], [0.23, top + 0.05], [0.12, top + 0.1]], '#e0a743', { sides: 9, wob: 0 }); b.crystal([0, top + 0.06, 0], 0.12 + lvl * 0.015, 0.36 + lvl * 0.08, CY, CY2, { glow: 1.7 });
  }
  return b.build();
}

/** Two pegs and a string: the wall is meant to go here, once there is something to build it with. */
export function ringPeg(n: number, gate: boolean) {
  const b = new Builder(77 + n), L = span(n), c = gate ? '#ffcf6a' : '#fff2dc'; const peg = (x: number, h: number) => { b.tube([[x, -0.3, 0], [x + 0.02, h, 0]], [0.07, 0.06], '#c08a63', { sides: 6 }); b.blob([x + 0.02, h + 0.02, 0], [0.1, 0.08, 0.1], c, { detail: 1, lump: 0, glow: 0.8 }); };
  peg(-L / 2, 0.52); if (gate) { peg(-0.5, 0.66); peg(0.5, 0.66); } const k = 7; b.sway = 0.03; b.tube(Array.from({ length: k + 1 }, (_, i) => { const t = i / k; return [-L / 2 + L * t, 0.48 - Math.sin(t * Math.PI) * 0.1, 0] as [number, number, number]; }), Array(k + 1).fill(0.03), c, { sides: 4, glow: 0.7 });
  for (let i = 1; i < 4; i++) { const x = -L / 2 + (L * i) / 4, y = 0.46 - Math.sin((i / 4) * Math.PI) * 0.1; b.sway = 0.12; b.sweep({ spine: [[x, y, 0], [x, y - 0.11, 0.01], [x, y - 0.24, 0.02]], width: (t) => 0.1 * (1 - t), thick: () => 0.008, up: [0, 0, 1], color: () => hex(['#ff8a6b', '#ffd24a', '#59e0f0', '#ff9ad0'][(i + n) % 4]), steps: 3, sides: 4 }); } b.sway = 0;
  return b.build();
}
void TAU;
