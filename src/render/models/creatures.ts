/**
 * The eight elementals. Original designs: each is a small animal idea crossed with a material.
 * Everything is in metres, +Z forward, feet on y = 0.
 */
import * as THREE from 'three';
import { Builder } from '../geo';
import { compile, sculpt, facePatch, type Clay } from '../sdf';
import type { FaceStyle } from '../face';
import type { Species } from '../../data/species';
import { hex, mixRGB, TAU, type RGB, type V3 } from '../../core/math';

/** Chains that lag behind movement. `k` stiffness, `d` damping, `amp` how far they swing. */
export interface Chain { bones: string[]; k: number; d: number; amp: number; idle?: number; idleRate?: number }
export interface CreatureDef {
  bones: Record<string, { p: V3; parent?: string }>;
  clay: Clay[];
  extras?: (b: Builder, bone: (n: string) => number) => void;
  face: FaceStyle & { c: V3; pw: number; ph: number; pitch: number; bone: string };
  bounds: { min: V3; max: V3 }; cell: number; scale: number; height: number;
  chains: Chain[];
  /** Hover height; 0 walks. */ hover: number;
  shadow: number;
}

const grad = (a: string, b: string, c?: string) => { const A = hex(a), B = hex(b), C = c ? hex(c) : null; return (t: number): RGB => (C ? (t < 0.5 ? mixRGB(A, B, t * 2) : mixRGB(B, C, t * 2 - 1)) : mixRGB(A, B, t)); };
const petalW = (w: number, peak = 0.45) => (t: number) => w * Math.pow(Math.sin(Math.PI * Math.pow(t, Math.log(0.5) / Math.log(peak))), 0.8);

export const CREATURES: Record<Species, CreatureDef> = {
  // A plump ember kit: pear body, flame ears, a great curl of fire for a crest and another for a tail.
  fire: {
    scale: 1, height: 1.55, hover: 0, shadow: 0.62, cell: 0.036,
    bounds: { min: [-0.85, -0.05, -0.8], max: [0.85, 1.45, 0.8] },
    bones: {
      body: { p: [0, 0.42, 0] }, head: { p: [0, 0.82, 0], parent: 'body' },
      f1: { p: [0, 1.15, -0.05], parent: 'head' }, f2: { p: [0.1, 1.46, -0.12], parent: 'f1' }, f3: { p: [-0.04, 1.78, -0.16], parent: 'f2' }, f4: { p: [0.18, 2.04, -0.1], parent: 'f3' },
      earL: { p: [0.36, 1.08, 0], parent: 'head' }, earR: { p: [-0.36, 1.08, 0], parent: 'head' },
      t1: { p: [0, 0.42, -0.5], parent: 'body' }, t2: { p: [0.12, 0.62, -0.86], parent: 't1' }, t3: { p: [-0.05, 0.95, -1.02], parent: 't2' },
      flL: { p: [0.26, 0.2, 0.3] }, flR: { p: [-0.26, 0.2, 0.3] }, blL: { p: [0.34, 0.18, -0.2] }, blR: { p: [-0.34, 0.18, -0.2] },
    },
    clay: [
      { b: 'body', p: [0, 0.56, 0], r: [0.6, 0.47, 0.54], c: '#ffb84a', c2: '#ff8f2c' },
      { b: 'head', p: [0, 0.88, 0.03], r: [0.51, 0.42, 0.45], c: '#ffd07a', k: 0.34 },
      { b: 'head', p: [0.3, 0.76, 0.24], r: [0.2, 0.17, 0.17], c: '#ffd693', k: 0.16, m: true },
      { b: 'head', p: [0, 1.17, -0.06], r: [0.26, 0.2, 0.24], c: '#ffd68c', k: 0.28 },
      { b: 'flL', a: [0.27, 0.26, 0.3], z: [0.28, 0.09, 0.4], ra: 0.14, rb: 0.115, c: '#ffc66a', c2: '#fff0cf', k: 0.09, m: true },
      { b: 'blL', a: [0.36, 0.26, -0.18], z: [0.4, 0.09, -0.12], ra: 0.16, rb: 0.12, c: '#ffab44', c2: '#fff0cf', k: 0.1, m: true },
      { b: 'body', p: [0, 0.5, 0.42], r: [0.3, 0.26, 0.26], c: '#ff5f14', k: 0.16, glow: 0.95, paint: true },
      { b: 'body', p: [0, 0.5, 0.5], r: [0.12, 0.11, 0.2], c: '#ffe16a', k: 0.14, glow: 1.2, paint: true },
      { b: 'head', p: [0, 1.28, 0.2], r: [0.12, 0.2, 0.2], c: '#fff3cf', k: 0.09, paint: true },
    ],
    extras: (b, bone) => {
      const flame = grad('#ffcf7c', '#ffa04a', '#ff5f4a'), pale = grad('#ffcf74', '#ffdb8c', '#ff9d4d');
      b.sweep({ spine: [[0.02, 1.08, -0.02], [0.2, 1.42, -0.14], [-0.02, 1.72, -0.2], [0.16, 1.98, -0.14], [0.36, 2.06, -0.05]], width: (t) => 0.29 * Math.pow(1 - t, 0.75) * (0.85 + 0.5 * Math.sin(t * 3)), thick: (t) => 0.19 * Math.pow(1 - t, 0.9), color: (t, e) => mixRGB(pale(t), hex('#fff0c2'), e < 0.4 ? 0.55 * (1 - t) : 0), glow: (t) => 0.1 + t * 0.7, bones: ['head', 'f1', 'f2', 'f3', 'f4'].map(bone), steps: 18, sides: 10 });
      b.sweep({ spine: [[-0.17, 1.12, -0.06], [-0.32, 1.38, -0.14], [-0.16, 1.62, -0.2], [-0.26, 1.82, -0.14]], width: (t) => 0.17 * Math.pow(1 - t, 0.8), thick: (t) => 0.11 * (1 - t), color: (t) => flame(t), glow: (t) => 0.4 + t * 0.6, bones: ['head', 'f1', 'f2', 'f3'].map(bone), steps: 12 });
      for (const s of [1, -1]) {
        b.sweep({ spine: [[0.3 * s, 1.0, 0], [0.56 * s, 1.26, -0.06], [0.58 * s, 1.52, -0.1], [0.74 * s, 1.68, -0.08]], width: (t) => 0.16 * Math.pow(1 - t, 0.7), thick: (t) => 0.085 * (1 - t * 0.9), up: [0.3 * s, 0.1, 1], color: (t, e) => mixRGB(flame(t), hex('#fff0cc'), e < 0.5 ? 0.55 : 0), glow: (t) => t * 0.8, bones: [bone(s > 0 ? 'earL' : 'earR')], steps: 10 });
        b.sweep({ spine: [[0.44 * s, 0.7, 0.12], [0.62 * s, 0.72, 0.02], [0.76 * s, 0.84, -0.06]], width: (t) => 0.09 * (1 - t), thick: (t) => 0.05 * (1 - t), color: (t) => flame(t), glow: () => 0.3, bones: [bone('head')], steps: 6 });
      }
      b.sweep({ spine: [[0, 0.42, -0.4], [0.12, 0.46, -0.78], [0.1, 0.8, -1.02], [-0.12, 1.08, -0.94], [-0.06, 1.36, -0.98]], width: (t) => 0.24 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)), thick: (t) => 0.2 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.78)), color: (t) => flame(t), glow: (t) => 0.2 + t * 0.9, bones: ['t1', 't1', 't2', 't3'].map(bone), steps: 16, sides: 10 });
    },
    face: { bone: 'head', c: [0, 0.86, 0], pw: 0.92, ph: 0.62, pitch: 0, spacing: 0.235, y: 0.045, w: 0.105, h: 0.096, lid: 0.94, tilt: 0.0, pupil: 0.7, eye: '#fffbe6', eye2: '#ffd36b', line: '#8a3410', mouthY: -0.1, mouthW: 0.075, mouth: 0.45, blush: '#ff6a3a', blushAmt: 0.45, brow: 0.8 },
    chains: [{ bones: ['f1', 'f2', 'f3', 'f4'], k: 46, d: 6, amp: 0.55, idle: 0.1, idleRate: 3.1 }, { bones: ['t1', 't2', 't3'], k: 60, d: 7, amp: 0.7, idle: 0.16, idleRate: 2.2 }, { bones: ['earL'], k: 90, d: 9, amp: 0.4, idle: 0.05, idleRate: 4 }, { bones: ['earR'], k: 90, d: 9, amp: 0.4, idle: 0.05, idleRate: 3.7 }],
  },

  // A river sprite: droplet body, axolotl frills, otter tail, one curl of water on top.
  water: {
    scale: 1, height: 1.45, hover: 0, shadow: 0.66, cell: 0.037,
    bounds: { min: [-0.9, -0.05, -0.95], max: [0.9, 1.75, 0.85] },
    bones: {
      body: { p: [0, 0.4, 0] }, head: { p: [0, 0.8, 0.05], parent: 'body' }, c1: { p: [0, 1.2, -0.02], parent: 'head' }, c2: { p: [0, 1.46, -0.1], parent: 'c1' },
      g1L: { p: [0.5, 0.92, 0], parent: 'head' }, g1R: { p: [-0.5, 0.92, 0], parent: 'head' },
      t1: { p: [0, 0.35, -0.5], parent: 'body' }, t2: { p: [0, 0.34, -0.86], parent: 't1' }, t3: { p: [0, 0.48, -1.2], parent: 't2' },
      flL: { p: [0.34, 0.22, 0.34] }, flR: { p: [-0.34, 0.22, 0.34] }, blL: { p: [0.4, 0.18, -0.2] }, blR: { p: [-0.4, 0.18, -0.2] },
    },
    clay: [
      { b: 'body', p: [0, 0.52, -0.04], r: [0.62, 0.45, 0.58], c: '#3cc4d2', c2: '#1d8fc0' },
      { b: 'head', p: [0, 0.86, 0.08], r: [0.6, 0.4, 0.47], c: '#5fdcda', k: 0.3 },
      { b: ['head', 'c1'], a: [0, 1.12, 0], z: [0, 1.42, -0.1], ra: 0.24, rb: 0.11, c: '#66dfe0', c2: '#a6f4ee', k: 0.24 },
      { b: ['c1', 'c2'], a: [0, 1.42, -0.1], z: [0, 1.5, 0.12], ra: 0.115, rb: 0.075, c: '#a6f4ee', c2: '#e8fffb', k: 0.08 },
      { b: 'c2', p: [0, 1.49, 0.14], r: [0.1, 0.1, 0.1], c: '#e8fffb', k: 0.05, glow: 0.2 },
      { b: ['t1', 't2'], a: [0, 0.38, -0.44], z: [0, 0.34, -0.84], ra: 0.26, rb: 0.13, c: '#2ba7c8', k: 0.2 },
      { b: 'flL', a: [0.36, 0.3, 0.3], z: [0.4, 0.08, 0.42], ra: 0.13, rb: 0.115, c: '#46cdd4', c2: '#c8fbf0', k: 0.1, m: true },
      { b: 'blL', a: [0.42, 0.26, -0.16], z: [0.48, 0.08, -0.08], ra: 0.17, rb: 0.12, c: '#2ba7c8', c2: '#8cebe2', k: 0.1, m: true },
      { b: 'body', p: [0, 0.48, 0.42], r: [0.4, 0.34, 0.32], c: '#dcfff2', k: 0.1, paint: true },
      { b: 'head', p: [0.36, 1.16, -0.02], r: [0.08, 0.08, 0.1], c: '#1d86b8', k: 0.03, paint: true, m: true },
      { b: 'head', p: [0.22, 1.24, -0.16], r: [0.06, 0.07, 0.08], c: '#1d86b8', k: 0.03, paint: true, m: true },
      { b: 'body', p: [0.5, 0.74, -0.3], r: [0.11, 0.1, 0.13], c: '#1a7cb0', k: 0.03, paint: true, m: true },
      { b: 'body', p: [0.3, 0.86, -0.46], r: [0.08, 0.08, 0.1], c: '#1a7cb0', k: 0.03, paint: true, m: true },
      { b: 'head', p: [-0.3, 1.14, 0.3], r: [0.13, 0.06, 0.1], rot: [0, 0, 0.5], c: '#f4fffd', k: 0.03, paint: true },
    ],
    extras: (b, bone) => {
      const frill = grad('#45c6d8', '#8d86f0', '#ff9ad2');
      for (const s of [1, -1]) for (const [y, a, l] of [[1.02, 0.62, 0.5], [0.9, 0.18, 0.56], [0.78, -0.28, 0.42]] as const) {
        const e: V3 = [(0.52 + l * Math.cos(a)) * s, y + l * Math.sin(a) + 0.08, -0.12];
        b.sweep({ spine: [[0.46 * s, y, 0.02], [(0.52 + l * 0.55) * s, y + l * 0.5 * Math.sin(a) - 0.03, -0.04], e], width: petalW(0.1, 0.62), thick: petalW(0.045, 0.5), up: [0, 0.3, 1], color: (t) => frill(t), glow: (t) => t * 0.5, bones: [bone(s > 0 ? 'g1L' : 'g1R')], steps: 9 });
      }
      b.sweep({ spine: [[0, 0.36, -0.7], [0, 0.36, -1.02], [0, 0.56, -1.3], [0, 0.72, -1.28]], width: petalW(0.27, 0.55), thick: petalW(0.055, 0.4), up: [1, 0, 0], color: (t) => frill(t * 0.9), glow: (t) => t * 0.4, bones: ['t2', 't3'].map(bone), steps: 12 });
      b.sweep({ spine: [[0, 0.98, -0.34], [0, 1.02, -0.56], [0, 0.72, -0.72], [0, 0.46, -0.72]], width: petalW(0.12, 0.45), thick: petalW(0.04, 0.4), up: [1, 0, 0], color: (t) => frill(t * 0.8), bones: [bone('body')], steps: 9 });
    },
    face: { bone: 'head', c: [0, 0.86, 0], pw: 1.12, ph: 0.62, pitch: 0, spacing: 0.33, y: 0.06, w: 0.098, h: 0.108, lid: 0.96, tilt: -0.05, pupil: 0.72, eye: '#f4fff8', eye2: '#c9f7ea', line: '#0f3a63', mouthY: -0.075, mouthW: 0.13, mouth: 0.35, blush: '#ff8fc4', blushAmt: 0.3 },
    chains: [{ bones: ['c1', 'c2'], k: 55, d: 4.5, amp: 0.8, idle: 0.06, idleRate: 1.8 }, { bones: ['t1', 't2', 't3'], k: 50, d: 6, amp: 0.8, idle: 0.2, idleRate: 1.5 }, { bones: ['g1L'], k: 80, d: 6, amp: 0.45, idle: 0.1, idleRate: 2.1 }, { bones: ['g1R'], k: 80, d: 6, amp: 0.45, idle: 0.1, idleRate: 2.1 }],
  },

  // A badger the size of a boulder, carrying a hillside on its back.
  earth: {
    scale: 1.12, height: 1.75, hover: 0, shadow: 0.95, cell: 0.046,
    bounds: { min: [-1.15, -0.05, -1.0], max: [1.15, 1.6, 1.1] },
    bones: {
      body: { p: [0, 0.6, -0.1] }, head: { p: [0, 0.84, 0.46], parent: 'body' }, jaw: { p: [0, 0.68, 0.62], parent: 'head' },
      s1: { p: [0.06, 1.45, -0.3], parent: 'body' }, s2: { p: [0.1, 1.85, -0.34], parent: 's1' },
      flL: { p: [0.56, 0.78, 0.24] }, flR: { p: [-0.56, 0.78, 0.24] }, blL: { p: [0.46, 0.36, -0.42] }, blR: { p: [-0.46, 0.36, -0.42] },
    },
    clay: [
      { b: 'body', p: [0, 0.78, -0.14], r: [0.7, 0.52, 0.68], c: '#6f4d58', c2: '#4c3346' },
      { b: 'head', p: [0, 0.86, 0.56], r: [0.43, 0.36, 0.34], c: '#7b5661', k: 0.2 },
      { b: 'head', p: [0, 0.76, 0.84], r: [0.23, 0.17, 0.17], c: '#cdaf9c', k: 0.14 },
      { b: 'head', p: [0.32, 0.72, 0.58], r: [0.17, 0.16, 0.18], c: '#8a636a', k: 0.12, m: true },
      { b: ['flL', 'flL'], a: [0.6, 0.82, 0.2], z: [0.74, 0.24, 0.44], ra: 0.27, rb: 0.255, c: '#5f4150', c2: '#4a3144', k: 0.14, m: true },
      { b: 'flL', p: [0.76, 0.2, 0.52], r: [0.27, 0.19, 0.29], c: '#4a3144', k: 0.12, m: true },
      { b: 'blL', a: [0.46, 0.44, -0.44], z: [0.54, 0.15, -0.4], ra: 0.28, rb: 0.2, c: '#553a4b', k: 0.14, m: true },
      { b: 'head', p: [0, 1.04, 0.72], r: [0.11, 0.24, 0.28], c: '#d9bda6', k: 0.05, paint: true },
      { b: 'head', p: [0, 0.8, 1.02], r: [0.09, 0.06, 0.06], c: '#2d1b2b', k: 0.02, paint: true },
      { b: 'body', p: [0, 0.42, 0.2], r: [0.4, 0.28, 0.5], c: '#a07f7c', k: 0.12, paint: true },
    ],
    extras: (b, bone) => {
      b.bone = bone('body');
      const plate = (p: V3, r: V3, moss = true) => b.rock(p, r, '#8f88a6', { planes: 13, detail: 2, top: moss ? '#86b73e' : undefined, topAmt: 0.5 });
      plate([0, 1.16, -0.2], [0.5, 0.32, 0.46]); plate([0.38, 1.06, 0.1], [0.27, 0.21, 0.25]); plate([-0.4, 1.02, 0.02], [0.3, 0.24, 0.28]);
      plate([0.34, 0.98, -0.56], [0.32, 0.26, 0.28]); plate([-0.3, 1.0, -0.6], [0.32, 0.26, 0.28]); plate([0, 0.82, -0.82], [0.28, 0.24, 0.18], false);
      // A sapling has decided to live here.
      b.bone = bone('s1');
      b.tube([[0.04, 1.36, -0.26], [0.1, 1.6, -0.3], [0.06, 1.86, -0.34]], [0.045, 0.03, 0.015], '#6d4a38', { sides: 5 });
      const leaf = grad('#4fae4a', '#b8e04a', '#f4ff8a');
      for (let i = 0; i < 7; i++) { const a = i * 2.4, y = 1.66 + i * 0.045; b.sweep({ spine: [[0.07, y, -0.32], [0.07 + Math.cos(a) * 0.17, y + 0.1, -0.32 + Math.sin(a) * 0.17], [0.07 + Math.cos(a) * 0.32, y + 0.04, -0.32 + Math.sin(a) * 0.32]], width: petalW(0.085), thick: petalW(0.02), up: [0, 1, 0], color: (t) => leaf(t), bones: [bone('s2')], steps: 5, sides: 6 }); }
      // Amber brow horns and claws.
      b.bone = bone('head');
      for (const s of [1, -1]) { b.crystal([0.23 * s, 1.1, 0.5], 0.1, 0.34, '#c26a24', '#ffc25a', { rot: [-0.25, 0, -0.35 * s], glow: 0.55 }); b.crystal([0.35 * s, 1.02, 0.42], 0.06, 0.19, '#c26a24', '#ffb04a', { rot: [-0.2, 0, -0.75 * s], glow: 0.45 }); }
      for (const s of [1, -1]) { b.bone = bone(s > 0 ? 'flL' : 'flR'); for (let i = -1; i <= 1; i++) b.crystal([(0.76 + i * 0.13) * s, 0.12, 0.74 - Math.abs(i) * 0.03], 0.06, 0.2, '#b5611f', '#ffc56a', { rot: [1.75, 0, 0], glow: 0.25, sides: 4 }); }
      b.bone = 0;
    },
    face: { bone: 'head', c: [0, 0.86, 0.5], pw: 0.8, ph: 0.62, pitch: 0.05, spacing: 0.215, y: 0.055, w: 0.09, h: 0.074, lid: 0.76, tilt: 0.24, pupil: 0.66, eye: '#fff3c4', eye2: '#ffb648', line: '#2b1a2c', mouthY: -0.165, mouthW: 0.085, mouth: -0.35, blush: '#d9785a', brow: 1 },
    chains: [{ bones: ['s1', 's2'], k: 70, d: 5, amp: 0.55, idle: 0.05, idleRate: 1.2 }],
  },

  // A paper-kite hare: long ears that are really wings, and a ribbon where legs should be.
  wind: {
    scale: 1, height: 1.7, hover: 0.42, shadow: 0.42, cell: 0.033,
    bounds: { min: [-0.7, 0.2, -0.6], max: [0.7, 1.6, 0.65] },
    bones: {
      body: { p: [0, 0.78, 0] }, head: { p: [0, 1.06, 0.04], parent: 'body' },
      w1L: { p: [0.26, 1.3, -0.04], parent: 'head' }, w2L: { p: [0.74, 1.62, -0.14], parent: 'w1L' }, w1R: { p: [-0.26, 1.3, -0.04], parent: 'head' }, w2R: { p: [-0.74, 1.62, -0.14], parent: 'w1R' },
      r1: { p: [0, 0.62, -0.06], parent: 'body' }, r2: { p: [0.14, 0.36, -0.12], parent: 'r1' }, r3: { p: [-0.12, 0.14, 0], parent: 'r2' }, r4: { p: [0.16, -0.06, 0.08], parent: 'r3' },
      flL: { p: [0.2, 0.68, 0.24], parent: 'body' }, flR: { p: [-0.2, 0.68, 0.24], parent: 'body' },
    },
    clay: [
      { b: 'head', p: [0, 1.1, 0.02], r: [0.43, 0.35, 0.37], c: '#dfe3ff' },
      { b: 'head', p: [0.26, 0.99, 0.12], r: [0.2, 0.16, 0.18], c: '#f6f7ff', k: 0.14, m: true },
      { b: 'body', p: [0, 0.76, -0.02], r: [0.27, 0.27, 0.24], c: '#c9d0ff', k: 0.2 },
      { b: ['body', 'r1'], a: [0, 0.68, -0.04], z: [0.08, 0.42, -0.12], ra: 0.2, rb: 0.1, c: '#b9c4ff', c2: '#a6b0fb', k: 0.12 },
      { b: 'flL', a: [0.19, 0.74, 0.16], z: [0.17, 0.62, 0.28], ra: 0.075, rb: 0.065, c: '#f1f3ff', k: 0.06, m: true },
      { b: 'head', p: [0, 1.36, 0.16], r: [0.3, 0.16, 0.26], c: '#a59cf2', k: 0.07, paint: true },
      { b: 'head', p: [0, 1.2, 0.36], r: [0.08, 0.17, 0.14], c: '#a59cf2', k: 0.05, paint: true },
      { b: 'body', p: [0, 0.78, 0.2], r: [0.16, 0.2, 0.14], c: '#ffffff', k: 0.08, paint: true },
    ],
    extras: (b, bone) => {
      const wing = grad('#e9ecff', '#b3bcff', '#8a7df0'), rib = grad('#c3ccff', '#d9b8ff', '#ffd6f3');
      for (const s of [1, -1]) {
        const A = bone(s > 0 ? 'w1L' : 'w1R'), B = bone(s > 0 ? 'w2L' : 'w2R');
        for (const [dx, dy, w, st] of [[1.42, 0.62, 0.15, 0], [1.3, 0.34, 0.14, 0.05], [1.06, 0.12, 0.12, 0.1]] as const)
          b.sweep({ spine: [[0.2 * s, 1.26 - st, 0], [(0.2 + dx * 0.4) * s, 1.36 + dy * 0.75 - st, -0.08], [(0.2 + dx * 0.78) * s, 1.3 + dy * 0.98 - st, -0.18], [(0.2 + dx) * s, 1.18 + dy * 0.86 - st, -0.26]], width: (t) => w * Math.pow(Math.sin(Math.PI * (0.16 + t * 0.84)), 0.7), thick: (t) => 0.05 * (1 - t * 0.85), up: [0, 0.35, 1], color: (t, e) => mixRGB(wing(t), hex('#ffffff'), e < 0.45 ? 0.45 : 0), glow: (t) => t * 0.35, bones: [A, A, B, B], steps: 14 });
      }
      b.sweep({ spine: [[0, 0.6, -0.1], [0.24, 0.42, -0.14], [0.06, 0.26, 0.16], [-0.24, 0.16, 0], [-0.02, 0.02, -0.18], [0.3, -0.06, 0.04], [0.44, -0.02, 0.24]], width: (t) => 0.13 * (1 - t * 0.75), thick: (t) => 0.028 * (1 - t * 0.6), up: [0, 1, 0.4], color: (t) => rib(t), glow: (t) => 0.15 + t * 0.4, bones: ['r1', 'r2', 'r3', 'r4', 'r4'].map(bone), steps: 30 });
      b.bone = bone('head');
      b.sweep({ spine: [[0, 1.4, 0.14], [0, 1.6, 0.04], [0.02, 1.7, -0.2], [0, 1.58, -0.38]], width: (t) => 0.1 * Math.sin(Math.PI * (0.15 + 0.85 * t)), thick: (t) => 0.06 * (1 - t), color: (t) => wing(1 - t * 0.6), bones: [bone('head')], steps: 9 });
      b.bone = 0;
    },
    face: { bone: 'head', c: [0, 1.1, 0], pw: 0.8, ph: 0.54, pitch: 0, spacing: 0.185, y: 0.0, w: 0.096, h: 0.08, lid: 0.84, tilt: 0.24, pupil: 0.66, eye: '#ffffff', eye2: '#c5ecff', line: '#4a3aa0', mouthY: -0.13, mouthW: 0.055, mouth: 0.6, blush: '#c79bff', round: 1.8 },
    chains: [{ bones: ['w1L', 'w2L'], k: 40, d: 5, amp: 0.5, idle: 0.16, idleRate: 2.0 }, { bones: ['w1R', 'w2R'], k: 40, d: 5, amp: 0.5, idle: 0.16, idleRate: 2.0 }, { bones: ['r1', 'r2', 'r3', 'r4'], k: 26, d: 4, amp: 1.1, idle: 0.22, idleRate: 1.7 }],
  },

  // A dormouse living in its own flower bulb.
  nature: {
    scale: 1, height: 1.45, hover: 0, shadow: 0.72, cell: 0.037,
    bounds: { min: [-0.85, -0.05, -0.85], max: [0.85, 1.3, 0.85] },
    bones: {
      body: { p: [0, 0.36, 0] }, head: { p: [0, 0.66, 0.14], parent: 'body' },
      l1: { p: [0, 0.9, -0.12], parent: 'head' }, l2: { p: [0, 1.36, -0.2], parent: 'l1' },
      earL: { p: [0.36, 0.86, 0.1], parent: 'head' }, earR: { p: [-0.36, 0.86, 0.1], parent: 'head' },
      t1: { p: [0, 0.3, -0.5], parent: 'body' }, t2: { p: [0, 0.4, -0.86], parent: 't1' },
      flL: { p: [0.26, 0.16, 0.36] }, flR: { p: [-0.26, 0.16, 0.36] }, blL: { p: [0.36, 0.14, -0.16] }, blR: { p: [-0.36, 0.14, -0.16] },
    },
    clay: [
      { b: 'body', p: [0, 0.46, -0.06], r: [0.6, 0.42, 0.56], c: '#a6d65a', c2: '#6fb04a' },
      { b: 'head', p: [0, 0.64, 0.2], r: [0.5, 0.36, 0.4], c: '#c9ea84', k: 0.28 },
      { b: 'head', p: [0.27, 0.52, 0.36], r: [0.19, 0.15, 0.16], c: '#dcf4a0', k: 0.14, m: true },
      { b: 'flL', a: [0.27, 0.24, 0.36], z: [0.28, 0.07, 0.46], ra: 0.11, rb: 0.095, c: '#a6d65a', c2: '#5f9a42', k: 0.08, m: true },
      { b: 'blL', a: [0.4, 0.2, -0.12], z: [0.46, 0.07, -0.04], ra: 0.15, rb: 0.1, c: '#7fbb4e', c2: '#5f9a42', k: 0.08, m: true },
      { b: 'head', p: [0, 0.5, 0.56], r: [0.2, 0.11, 0.2], c: '#f0fbc9', k: 0.09, paint: true },
      { b: 'body', p: [0, 0.32, 0.42], r: [0.32, 0.22, 0.26], c: '#e9f7b6', k: 0.1, paint: true },
    ],
    extras: (b, bone) => {
      const deep = grad('#4fa66a', '#2f8f74', '#8fd66a'), lime = grad('#8fd05a', '#d4f07c', '#fbffce'), pink = grad('#ffe08a', '#ff8fc0', '#ff5fa2');
      const cape = (n: number, r0: number, y0: number, len: number, w: number, lift: number, col: (t: number) => RGB, off = 0, bn = ['body', 'body']) => {
        for (let i = 0; i < n; i++) {
          const a = Math.PI + ((i - (n - 1) / 2) / n) * Math.PI * 1.45 + off, dx = Math.sin(a), dz = Math.cos(a);
          b.sweep({ spine: [[dx * r0, y0, dz * r0 - 0.06], [dx * (r0 + len * 0.45), y0 + lift * 0.9, dz * (r0 + len * 0.45) - 0.06], [dx * (r0 + len), y0 + lift * 0.5, dz * (r0 + len) - 0.06]], width: petalW(w, 0.42), thick: petalW(0.035, 0.4), up: [dx * 0.6, 1, dz * 0.6], color: (t, e) => mixRGB(col(t), hex('#f4ffd0'), e < 0.25 ? 0.3 : 0), bones: bn.map(bone), steps: 8, sides: 8 });
        }
      };
      cape(7, 0.36, 0.6, 0.62, 0.23, 0.18, deep); cape(6, 0.26, 0.76, 0.5, 0.2, 0.28, lime, 0.1);
      // The bud: opens with its mood (bones l1/l2).
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.3, dx = Math.cos(a), dz = Math.sin(a); b.sweep({ spine: [[dx * 0.07, 0.92, dz * 0.07 - 0.08], [dx * 0.24, 1.14, dz * 0.24 - 0.1], [dx * 0.2, 1.36, dz * 0.2 - 0.12], [dx * 0.3, 1.5, dz * 0.3 - 0.12]], width: petalW(0.15, 0.45), thick: petalW(0.03, 0.4), up: [dx, 0.2, dz], color: (t) => pink(t), glow: (t) => t * 0.35, bones: ['l1', 'l2'].map(bone), steps: 9 }); }
      b.bone = bone('l1'); b.blob([0, 1.12, -0.1], [0.1, 0.16, 0.1], '#fff0a0', { glow: 0.8, detail: 1 });
      for (const s of [1, -1]) {
        b.sweep({ spine: [[0.34 * s, 0.78, 0.12], [0.62 * s, 0.98, 0.06], [0.86 * s, 0.86, 0.02]], width: petalW(0.15, 0.5), thick: petalW(0.035, 0.4), up: [0, 0.4, 1], color: (t) => lime(t), bones: [bone(s > 0 ? 'earL' : 'earR')], steps: 8 });
      }
      b.sweep({ spine: [[0, 0.3, -0.48], [0, 0.32, -0.8], [0.04, 0.56, -0.98], [0, 0.72, -0.86], [0, 0.6, -0.76]], width: (t) => 0.06 * (1 - t * 0.8), thick: (t) => 0.06 * (1 - t * 0.8), color: (t) => deep(t), bones: ['t1', 't2'].map(bone), steps: 12, sides: 6 });
      b.bone = 0;
    },
    face: { bone: 'head', c: [0, 0.63, 0.1], pw: 0.92, ph: 0.54, pitch: 0, spacing: 0.225, y: 0.035, w: 0.092, h: 0.088, lid: 0.6, tilt: -0.05, pupil: 0.66, eye: '#fffff0', eye2: '#e2f3b8', line: '#1f4a34', mouthY: -0.085, mouthW: 0.055, mouth: 0.4, blush: '#ff9a7a', blushAmt: 0.4 },
    chains: [{ bones: ['l1', 'l2'], k: 60, d: 6, amp: 0.4, idle: 0.05, idleRate: 1.3 }, { bones: ['earL'], k: 80, d: 8, amp: 0.4, idle: 0.06, idleRate: 1.6 }, { bones: ['earR'], k: 80, d: 8, amp: 0.4, idle: 0.06, idleRate: 1.8 }, { bones: ['t1', 't2'], k: 50, d: 6, amp: 0.6, idle: 0.12, idleRate: 1.1 }],
  },

  // A moth in a cloak of its own mist.
  fog: {
    scale: 1.06, height: 1.7, hover: 0.18, shadow: 0.5, cell: 0.038,
    bounds: { min: [-0.8, 0.0, -0.8], max: [0.8, 1.75, 0.75] },
    bones: {
      body: { p: [0, 0.74, 0] }, head: { p: [0, 1.1, 0.04], parent: 'body' },
      c1: { p: [0, 0.6, -0.04], parent: 'body' }, c2: { p: [0, 0.32, -0.1], parent: 'c1' }, c3: { p: [0, 0.06, -0.2], parent: 'c2' },
      a1L: { p: [0.18, 1.5, 0.04], parent: 'head' }, a2L: { p: [0.5, 1.82, -0.04], parent: 'a1L' }, a3L: { p: [0.84, 1.66, 0], parent: 'a2L' },
      a1R: { p: [-0.18, 1.5, 0.04], parent: 'head' }, a2R: { p: [-0.5, 1.82, -0.04], parent: 'a1R' }, a3R: { p: [-0.84, 1.66, 0], parent: 'a2R' },
      flL: { p: [0.3, 0.8, 0.18], parent: 'body' }, flR: { p: [-0.3, 0.8, 0.18], parent: 'body' },
    },
    clay: [
      { b: 'head', p: [0, 1.2, 0.04], r: [0.45, 0.4, 0.41], c: '#3d6068', c2: '#27424c' },
      { b: 'body', p: [0, 0.86, 0], r: [0.42, 0.3, 0.36], c: '#2f5058', k: 0.12 },
      { b: ['body', 'c1'], a: [0, 0.78, -0.02], z: [0, 0.4, -0.06], ra: 0.38, rb: 0.46, c: '#27454f', c2: '#1d3540', k: 0.1 },
      { b: ['c1', 'c2'], a: [0, 0.4, -0.06], z: [0, 0.2, -0.12], ra: 0.42, rb: 0.44, c: '#1d3540', c2: '#223c49', k: 0.14 },
      { b: 'flL', a: [0.34, 0.86, 0.1], z: [0.36, 0.64, 0.3], ra: 0.12, rb: 0.09, c: '#3d6068', c2: '#8fc2b0', k: 0.07, m: true },
      { b: 'head', p: [0, 1.12, 0.42], r: [0.34, 0.24, 0.24], c: '#15272f', k: 0.05, paint: true },
      { b: 'head', p: [0, 1.52, 0.2], r: [0.07, 0.15, 0.16], c: '#c8ff86', k: 0.04, glow: 0.8, paint: true },
      { b: 'head', p: [0.15, 1.5, 0.18], r: [0.05, 0.09, 0.14], c: '#c8ff86', k: 0.03, glow: 0.8, paint: true, m: true },
    ],
    extras: (b, bone) => {
      const ruff = grad('#5f8f88', '#a8d6c0', '#dcf5dc'), ant = grad('#3d6068', '#7fb5a6', '#d6ff9a');
      for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 13; i++) {
        const a = (i / 13) * TAU + ring * 0.24, dx = Math.cos(a), dz = Math.sin(a), r = 0.3 + ring * 0.04, y = 0.98 - ring * 0.09;
        b.sweep({ spine: [[dx * r, y, dz * r], [dx * (r + 0.17), y + 0.01, dz * (r + 0.16)], [dx * (r + 0.24), y - 0.15, dz * (r + 0.22)]], width: petalW(0.12, 0.5), thick: petalW(0.055, 0.45), up: [dx * 0.3, 1, dz * 0.3], color: (t) => ruff(t), bones: [bone('body')], steps: 6, sides: 6 });
      }
      for (const s of [1, -1]) {
        const N = (q: string) => bone(q + (s > 0 ? 'L' : 'R'));
        const sp: V3[] = [[0.16 * s, 1.5, 0.06], [0.36 * s, 1.84, 0], [0.7 * s, 1.86, -0.03], [0.92 * s, 1.6, 0.02], [0.84 * s, 1.4, 0.08]];
        b.sweep({ spine: sp, width: (t) => 0.045 * (1 - t * 0.5), thick: (t) => 0.045 * (1 - t * 0.5), color: (t) => ant(t), glow: (t) => t * 0.7, bones: ['a1', 'a2', 'a3'].map(N), steps: 14, sides: 6 });
        const c = new THREE.CatmullRomCurve3(sp.map((q) => new THREE.Vector3(...q)));
        for (let i = 2; i < 9; i++) { const q = c.getPoint(i / 9), T = c.getTangent(i / 9), n = new THREE.Vector3(-T.y, T.x, 0).multiplyScalar(-s * (0.24 * Math.sin((i / 9) * Math.PI) + 0.03)); b.sweep({ spine: [[q.x, q.y, q.z], [q.x + n.x * 0.6 + T.x * 0.05, q.y + n.y * 0.6, q.z], [q.x + n.x + T.x * 0.14, q.y + n.y, q.z]], width: petalW(0.035), thick: petalW(0.022), color: (t) => ant(0.3 + t * 0.6), glow: (t) => t * 0.4, bones: [N(i < 4 ? 'a1' : i < 7 ? 'a2' : 'a3')], steps: 4, sides: 5 }); }
      }
      // Trailing hem.
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU, dx = Math.cos(a), dz = Math.sin(a); b.sweep({ spine: [[dx * 0.38, 0.28, dz * 0.38 - 0.1], [dx * 0.46, 0.08, dz * 0.46 - 0.16], [dx * 0.4, -0.12, dz * 0.4 - 0.26]], width: petalW(0.19, 0.35), thick: petalW(0.05, 0.35), up: [dx, 0, dz], color: grad('#1f3843', '#2f5560', '#6fa39a'), bones: ['c2', 'c3'].map(bone), steps: 7, sides: 6 }); }
    },
    face: { bone: 'head', c: [0, 1.14, 0], pw: 0.8, ph: 0.54, pitch: 0, spacing: 0.18, y: 0.01, w: 0.105, h: 0.098, lid: 0.86, tilt: 0.12, pupil: 0, eye: '#efffb8', eye2: '#a8f05a', line: '#0d1c22', mouthY: -0.13, mouthW: 0, mouth: 0, blush: '#7fe0a0', noMouth: true },
    chains: [{ bones: ['a1L', 'a2L', 'a3L'], k: 36, d: 5, amp: 0.7, idle: 0.08, idleRate: 1.2 }, { bones: ['a1R', 'a2R', 'a3R'], k: 36, d: 5, amp: 0.7, idle: 0.08, idleRate: 1.3 }, { bones: ['c1', 'c2', 'c3'], k: 22, d: 4, amp: 1.0, idle: 0.08, idleRate: 1.0 }],
  },

  // A lamb made of thunderhead. Lightning for horns, permanent scowl.
  storm: {
    scale: 1.02, height: 1.5, hover: 0, shadow: 0.76, cell: 0.041,
    bounds: { min: [-1.0, -0.05, -1.05], max: [1.0, 1.65, 1.05] },
    bones: {
      body: { p: [0, 0.6, -0.08] }, head: { p: [0, 0.8, 0.42], parent: 'body' }, tuft: { p: [0, 1.1, 0.36], parent: 'head' },
      earL: { p: [0.3, 0.86, 0.46], parent: 'head' }, earR: { p: [-0.3, 0.86, 0.46], parent: 'head' }, t1: { p: [0, 0.74, -0.72], parent: 'body' },
      flL: { p: [0.27, 0.34, 0.26] }, flR: { p: [-0.27, 0.34, 0.26] }, blL: { p: [0.29, 0.34, -0.38] }, blR: { p: [-0.29, 0.34, -0.38] },
    },
    clay: [
      { b: 'body', p: [0, 0.76, -0.1], r: [0.58, 0.44, 0.58], c: '#4a58ac', c2: '#262b66' },
      { b: 'body', p: [0.36, 0.98, 0.06], r: [0.32, 0.27, 0.3], c: '#6a7ad0', c2: '#3a4590', k: 0.08, m: true },
      { b: 'body', p: [0.4, 0.92, -0.4], r: [0.34, 0.29, 0.32], c: '#6272c8', c2: '#343e86', k: 0.08, m: true },
      { b: 'body', p: [0, 1.16, -0.16], r: [0.36, 0.28, 0.36], c: '#8391e2', c2: '#4a58ac', k: 0.08 },
      { b: 'body', p: [0.46, 0.62, -0.12], r: [0.28, 0.24, 0.32], c: '#3f4a98', c2: '#262b66', k: 0.08, m: true },
      { b: 'body', p: [0, 1.0, -0.56], r: [0.33, 0.29, 0.3], c: '#6272c8', c2: '#343e86', k: 0.08 },
      { b: 't1', p: [0, 0.78, -0.82], r: [0.17, 0.16, 0.16], c: '#8391e2', k: 0.06 },
      { b: 'head', p: [0, 0.8, 0.56], r: [0.34, 0.31, 0.3], c: '#2b2c60', c2: '#1d1c46', k: 0.07 },
      { b: 'head', p: [0, 0.7, 0.72], r: [0.21, 0.17, 0.18], c: '#383a78', k: 0.12 },
      { b: 'tuft', p: [0, 1.1, 0.44], r: [0.23, 0.17, 0.2], c: '#8f9cea', c2: '#5a68bc', k: 0.05 },
      { b: 'tuft', p: [0.18, 1.04, 0.42], r: [0.15, 0.13, 0.15], c: '#7a88da', c2: '#4c5aae', k: 0.05, m: true },
      { b: 'earL', a: [0.28, 0.88, 0.48], z: [0.56, 0.8, 0.44], ra: 0.09, rb: 0.055, c: '#2b2c60', c2: '#4c4f98', k: 0.05, m: true },
      { b: 'flL', a: [0.27, 0.42, 0.24], z: [0.28, 0.09, 0.28], ra: 0.12, rb: 0.105, c: '#23224f', c2: '#14133a', k: 0.05, m: true },
      { b: 'blL', a: [0.3, 0.42, -0.38], z: [0.32, 0.09, -0.36], ra: 0.13, rb: 0.105, c: '#23224f', c2: '#14133a', k: 0.05, m: true },
    ],
    extras: (b, bone) => {
      const bolt = (pts: V3[], w: number, bn: string) => { b.bone = bone(bn); for (let i = 0; i < pts.length - 1; i++) { const f = 1 - i / pts.length; b.sweep({ spine: [pts[i], [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2, (pts[i][2] + pts[i + 1][2]) / 2], pts[i + 1]], width: (t) => w * f * (1.15 - t * 0.5), thick: (t) => w * f * 0.62 * (1.1 - t * 0.4), color: grad('#ffd24a', '#ffe88a', '#bff0ff'), glow: () => 0.9, bones: [bone(bn)], steps: 2, sides: 4 }); } };
      for (const s of [1, -1]) {
        bolt([[0.2 * s, 1.0, 0.5], [0.36 * s, 1.24, 0.42], [0.3 * s, 1.3, 0.46], [0.54 * s, 1.52, 0.34], [0.5 * s, 1.56, 0.38], [0.66 * s, 1.72, 0.28]], 0.085, 'head');
        bolt([[0.72 * s, 0.76, 0.0], [0.74 * s, 0.62, 0.08], [0.7 * s, 0.64, 0.02], [0.68 * s, 0.46, 0.1]], 0.035, 'body');
        bolt([[0.66 * s, 0.9, -0.5], [0.7 * s, 0.76, -0.44], [0.68 * s, 0.76, -0.52], [0.66 * s, 0.6, -0.42]], 0.032, 'body');
      }
      b.bone = 0;
    },
    face: { bone: 'head', c: [0, 0.8, 0.4], pw: 0.62, ph: 0.54, pitch: 0, spacing: 0.145, y: 0.03, w: 0.082, h: 0.07, lid: 0.72, tilt: 0.42, pupil: 0, eye: '#f3fffb', eye2: '#8fe6ff', line: '#0c0b2a', mouthY: -0.125, mouthW: 0.055, mouth: -0.7, blush: '#7a7cff', brow: 0 },
    chains: [{ bones: ['tuft'], k: 90, d: 7, amp: 0.35, idle: 0.03, idleRate: 2 }, { bones: ['earL'], k: 80, d: 7, amp: 0.5, idle: 0.05, idleRate: 1.4 }, { bones: ['earR'], k: 80, d: 7, amp: 0.5, idle: 0.05, idleRate: 1.7 }, { bones: ['t1'], k: 90, d: 6, amp: 0.6, idle: 0.12, idleRate: 3 }],
  },

  // A small hippo-shaped volcano. The mouth is mostly furnace.
  magma: {
    scale: 1.14, height: 1.65, hover: 0, shadow: 1.0, cell: 0.048,
    bounds: { min: [-1.1, -0.05, -1.15], max: [1.1, 1.6, 1.45] },
    bones: {
      body: { p: [0, 0.7, -0.15] }, head: { p: [0, 0.92, 0.5], parent: 'body' }, jaw: { p: [0, 0.66, 0.5], parent: 'head' },
      earL: { p: [0.36, 1.26, 0.5], parent: 'head' }, earR: { p: [-0.36, 1.26, 0.5], parent: 'head' }, t1: { p: [0, 0.8, -0.95], parent: 'body' },
      flL: { p: [0.46, 0.5, 0.22] }, flR: { p: [-0.46, 0.5, 0.22] }, blL: { p: [0.46, 0.46, -0.58] }, blR: { p: [-0.46, 0.46, -0.58] },
    },
    clay: [
      { b: 'body', p: [0, 0.84, -0.22], r: [0.72, 0.56, 0.78], c: '#4a2436', c2: '#8f2a30' },
      { b: 'head', p: [0, 1.0, 0.62], r: [0.48, 0.34, 0.42], c: '#3a2036', k: 0.16 },
      { b: 'head', p: [0, 0.88, 0.94], r: [0.46, 0.24, 0.28], c: '#45263c', k: 0.16 },
      { b: 'jaw', p: [0, 0.58, 0.86], r: [0.5, 0.2, 0.36], c: '#3a2036', k: 0.03 },
      { b: 'head', p: [0.2, 1.07, 1.12], r: [0.1, 0.08, 0.09], c: '#4f2d44', k: 0.08, m: true },
      { b: 'earL', p: [0.36, 1.32, 0.5], r: [0.09, 0.12, 0.06], c: '#5a3148', k: 0.05, m: true },
      { b: 'flL', a: [0.48, 0.62, 0.2], z: [0.52, 0.16, 0.26], ra: 0.26, rb: 0.23, c: '#7a2632', c2: '#261527', k: 0.1, m: true },
      { b: 'blL', a: [0.48, 0.56, -0.58], z: [0.52, 0.16, -0.56], ra: 0.28, rb: 0.23, c: '#7a2632', c2: '#261527', k: 0.1, m: true },
      { b: 'jaw', p: [0, 0.73, 0.96], r: [0.47, 0.055, 0.28], c: '#ff9a2a', k: 0.035, glow: 1.4, paint: true },
      { b: 'jaw', p: [0, 0.73, 1.12], r: [0.26, 0.04, 0.2], c: '#fff0a0', k: 0.04, glow: 1.5, paint: true },
      { b: 'head', p: [0.2, 1.1, 1.18], r: [0.045, 0.035, 0.06], c: '#ff9a3a', k: 0.02, glow: 1.2, paint: true, m: true },
      { b: 'body', p: [0, 0.4, 0.1], r: [0.42, 0.24, 0.6], c: '#ff6a24', k: 0.16, glow: 0.9, paint: true },
    ],
    extras: (b, bone) => {
      b.bone = bone('body');
      const lava = (pts: V3[], w = 0.035) => b.tube(pts, [w, w * 1.2, w * 0.4], (t) => mixRGB(hex('#ff7a24'), hex('#ffe08a'), Math.sin(t * 3.1)), { sides: 5, glow: 1.4, steps: 8 });
      lava([[0.12, 1.38, 0.1], [0.4, 1.2, -0.06], [0.66, 0.92, 0.02], [0.72, 0.66, -0.12]]); lava([[-0.1, 1.38, -0.3], [-0.46, 1.18, -0.4], [-0.7, 0.86, -0.28]]);
      lava([[0.2, 1.32, -0.62], [0.52, 1.06, -0.66], [0.68, 0.74, -0.62]]); lava([[-0.26, 1.3, 0.16], [-0.58, 1.06, 0.06], [-0.7, 0.8, 0.14]], 0.028);
      const pl = (p: V3, r: V3) => b.rock(p, r, '#33233f', { planes: 11, detail: 2, top: '#4d3a5e', topAmt: 0.62 });
      pl([0, 1.32, -0.02], [0.36, 0.2, 0.28]); pl([0.02, 1.36, -0.46], [0.4, 0.24, 0.3]); pl([0, 1.16, -0.86], [0.34, 0.22, 0.22]);
      pl([0.48, 1.12, -0.26], [0.26, 0.17, 0.27]); pl([-0.5, 1.1, -0.14], [0.26, 0.17, 0.27]); pl([-0.44, 1.12, -0.62], [0.25, 0.17, 0.22]); pl([0.44, 1.08, 0.12], [0.2, 0.13, 0.18]);
      // Vents on the back.
      for (const [x, z, h] of [[0.02, -0.44, 0.24], [0.2, -0.1, 0.16], [-0.18, -0.74, 0.17]]) { b.crystal([x, 1.42, z], 0.13, h, '#3b2848', '#ff8a34', { sides: 6, glow: 1.0, rot: [0, 0, x * -0.8] }); }
      b.bone = bone('head'); pl([0, 1.28, 0.62], [0.34, 0.13, 0.27]); pl([0, 1.13, 0.96], [0.17, 0.07, 0.14]);
      b.bone = bone('jaw');
      for (const s of [1, -1]) { b.crystal([0.34 * s, 0.68, 1.08], 0.07, 0.25, '#f2d6b0', '#fff6e0', { rot: [-0.12, 0, -0.16 * s], glow: 0, sides: 5 }); b.crystal([0.16 * s, 0.7, 1.17], 0.04, 0.12, '#f2d6b0', '#fff6e0', { glow: 0, sides: 4 }); }
      b.bone = bone('t1'); b.tube([[0, 0.86, -0.9], [0, 0.92, -1.08], [0, 0.82, -1.2]], [0.07, 0.05, 0.03], '#4a2436', { sides: 5 }); b.blob([0, 0.8, -1.24], [0.1, 0.12, 0.1], '#ffd070', { c2: '#ff6a24', glow: 1.3, detail: 1 });
      for (const s of [1, -1]) for (const q of ['fl', 'bl']) { b.bone = bone(q + (s > 0 ? 'L' : 'R')); const z = q === 'fl' ? 0.44 : -0.38; for (let i = -1; i <= 1; i++) b.blob([(0.52 + i * 0.13) * s, 0.08, z - Math.abs(i) * 0.03], [0.065, 0.06, 0.07], '#ff9a4a', { glow: 0.7, detail: 1 }); }
      b.bone = 0;
    },
    face: { bone: 'head', c: [0, 1.04, 0.6], pw: 0.86, ph: 0.34, pitch: 0.35, spacing: 0.25, y: 0.05, w: 0.075, h: 0.058, lid: 0.78, tilt: 0.36, pupil: 0, eye: '#fff8d0', eye2: '#ffb53a', line: '#1a0b18', mouthY: -0.4, mouthW: 0, mouth: 0, blush: '#ff7a4a', noMouth: true, brow: 0 },
    chains: [{ bones: ['earL'], k: 120, d: 8, amp: 0.5, idle: 0.04, idleRate: 2.6 }, { bones: ['earR'], k: 120, d: 8, amp: 0.5, idle: 0.04, idleRate: 2.2 }, { bones: ['t1'], k: 70, d: 6, amp: 0.7, idle: 0.2, idleRate: 2.4 }],
  },
};

export interface Sculpted { geo: THREE.BufferGeometry; face: THREE.BufferGeometry; boneNames: string[] }
const cache = new Map<Species, Sculpted>();

export function sculptCreature(sp: Species): Sculpted {
  const hit = cache.get(sp);
  if (hit) return hit;
  const def = CREATURES[sp], boneNames = ['root', ...Object.keys(def.bones)];
  const index = Object.fromEntries(boneNames.map((n, i) => [n, i]));
  const b = new Builder(sp.length * 31 + sp.charCodeAt(0));
  const prims = compile(def.clay, index);
  sculpt(prims, b, def.cell, def.bounds);
  def.extras?.(b, (n) => { if (!(n in index)) throw new Error(`${sp}: no bone ${n}`); return index[n]; });
  const f = def.face;
  const s = { geo: b.build(true), face: facePatch(prims, f.c, f.pw, f.ph, f.pitch), boneNames };
  cache.set(sp, s);
  return s;
}
