/** What chosen moves, pairings and finales look like. Each element brings its own stuff; a pairing is both of them at once, plus whatever only happens when they meet. */
import * as THREE from 'three';
import { SYNERGIES } from '../data/synergies';
import { DEF, type Species } from '../data/species';
import type { SimEvent } from '../sim/types';
import { TAU, hex } from '../core/math';
import { SH } from './particles';
import { MK, SK } from './elements';
import type { Fx } from './fx';

type C3 = [number, number, number]; type E = Extract<SimEvent, { e: 'fx' }>;
const R = Math.random, rr = (a: number, b: number) => a + (b - a) * R(), H = (c: string) => hex(c) as C3;
const COL: Record<Species, C3[]> = { fire: ['#ffe88a', '#ff9a3a', '#ff4a3a'].map(H), water: ['#d8fbff', '#57cbe8', '#ffffff'].map(H), earth: ['#b98a70', '#e4e0f6', '#8a5a5a'].map(H), wind: ['#ffffff', '#c9d2ff', '#a9b4ff'].map(H), nature: ['#c4ea3e', '#58b648', '#ff9fce'].map(H), fog: ['#dcfff4', '#a6d8c9', '#ffffff'].map(H), storm: ['#fffbe0', '#c9b8ff', '#fff3a8'].map(H), magma: ['#ffe07a', '#ff7a3a', '#4a2a4c'].map(H) };
const ring = (el: Species) => ({ fire: '#ffb45a', water: '#8ff2ff', earth: '#e8d6dc', wind: '#e6ebff', nature: '#d0f078', fog: '#d8fff2', storm: '#efe6ff', magma: '#ff8a4a' })[el];

/** An element, all at once, over a circle. */
export function gush(fx: Fx, el: Species, x: number, g: number, z: number, r: number, k = 1) {
  const c = COL[el], P = fx.p, S = fx.el.sheets, M = fx.el.marks, at = (q = 1) => { const a = R() * TAU, d = r * q * Math.sqrt(R()); return [x + Math.cos(a) * d, z + Math.sin(a) * d, a] as const; }, n = (v: number) => Math.round(v * k * Math.min(1.5, 0.5 + r / 4));
  switch (el) {
    case 'fire': for (let i = 0; i < n(13); i++) { const [X, Z] = at(0.9); S.drop({ k: SK.flame, x: X, y: g - 0.05, z: Z, w: rr(0.3, 0.55), h: rr(1.2, 2.4), c: c[0], c2: H('#ff4a26'), seed: R(), life: rr(0.35, 0.75), grow: 0.4 }); } fx.burst(n(18), x, g + 0.5, z, { sh: SH.chip, cs: c.slice(0, 2), s0: 0.09, s1: 0.02, sp: 4, up: 4.5, g: 5, drag: 0.8, life: 0.9, vr: 6, lit: 0, add: 0.6, spread: r }); for (let i = 0; i < 3; i++) { const [X, Z] = at(); M.add(MK.scorch, X, Z, rr(0.7, 1.2), 8); } fx.lights.push({ x, y: g + 1, z, r: r + 5, c: [1.5, 0.75, 0.3] }); break;
    case 'water': for (let i = 0; i < n(12); i++) { const a = (i / n(12)) * TAU, d = r * 0.75; S.drop({ k: SK.crest, x: x + Math.cos(a) * d, y: g - 0.05, z: z + Math.sin(a) * d, w: rr(0.7, 1.1), h: rr(0.45, 0.85), c: c[0], c2: H('#2fb0d8'), seed: R(), life: rr(0.4, 0.65), vx: Math.cos(a) * 2, vz: Math.sin(a) * 2 }); } fx.burst(n(34), x, g + 0.3, z, { sh: SH.drop, cs: c, s0: 0.14, s1: 0.05, sp: 4.5, up: 6, g: 13, life: 0.9, spread: r * 0.7 }); for (let i = 0; i < 4; i++) { const [X, Z] = at(); M.add(MK.wet, X, Z, rr(0.6, 1), 10); } break;
    case 'earth': fx.burst(n(20), x, g + 0.2, z, { sh: SH.chip, cs: c, s0: 0.2, s1: 0.16, sp: 4, up: 6, g: 13, vr: 9, life: 1.1, floor: g + 0.05, spread: r * 0.7 }); fx.burst(n(12), x, g + 0.1, z, { c: H('#e6d3cf'), s0: 0.5, s1: 1.3, sp: 3, up: 1, drag: 3, life: 0.9, a: 0.7, spread: r }); for (let i = 0; i < 3; i++) M.add(MK.crack, x + rr(-r, r) * 0.4, z + rr(-r, r) * 0.4, rr(1.4, 2.2), 10); fx.shake = Math.max(fx.shake, 0.34); break;
    case 'wind': for (let i = 0; i < 3; i++) M.add(MK.swirl, x, z, r * (0.6 + i * 0.3), 1.1); for (let i = 0; i < n(11); i++) { const a = (i / n(11)) * TAU + rr(-0.2, 0.2), d = r * rr(0.35, 0.9); S.drop({ k: SK.blade, x: x + Math.cos(a) * d, y: g + rr(0.2, 2), z: z + Math.sin(a) * d, w: rr(0.8, 1.5), h: rr(0.5, 0.95), rot: rr(-0.5, 0.5), c: c[1], a: 0.9, life: rr(0.4, 0.8), vx: -Math.sin(a) * 5, vy: rr(0.5, 1.6), vz: Math.cos(a) * 5, grow: 0.6 }); } for (let i = 0; i < n(30); i++) { const [X, Z, a] = at(); P.add({ x: X, y: g + rr(0.1, 2), z: Z, vx: -Math.sin(a) * 8, vz: Math.cos(a) * 8, vy: rr(1, 3.4), drag: 1.6, life: rr(0.5, 1), s0: 0.16, s1: 0.32, c: i % 3 ? c[i % 3] : H('#c4ea3e'), sh: i % 3 ? SH.dab : SH.leaf, vr: 7, a: 0.8 }); } break;
    case 'nature': for (let i = 0; i < n(14); i++) { const [X, Z] = at(0.95); S.drop({ k: SK.vine, x: X, y: g - 0.08, z: Z, w: rr(0.6, 0.9), h: rr(1.4, 2.6), c: i % 3 ? c[0] : H('#8fe06a'), c2: H('#5cb84e'), seed: R(), life: rr(1.1, 1.9), grow: 0.25 }); } fx.burst(n(34), x, g + 0.3, z, { sh: SH.leaf, cs: c, s0: 0.24, sp: 3, up: 4, g: 3, drag: 1.2, vr: 5, sway: 0.6, life: 1.7, spread: r * 0.8 }); for (let i = 0; i < n(10); i++) { const [X, Z] = at(); fx.el.growth.sprout((['daisy', 'bell', 'clover'] as const)[Math.floor(R() * 3)], X, Z, H(['#ff8fc8', '#ffffff', '#ffe066', '#b79bff'][Math.floor(R() * 4)]), { life: 9, delay: R() * 0.3 }); } M.add(MK.bloom, x, z, r, 6); break;
    case 'fog': for (let i = 0; i < n(12); i++) { const [X, Z, a] = at(0.9); S.drop({ k: SK.mist, x: X, y: g + rr(0.3, 1.1), z: Z, w: rr(1, 1.9), h: rr(0.5, 0.8), c: c[2], c2: H('#8fc4b8'), seed: R(), life: rr(0.9, 1.8), vx: Math.cos(a) * 0.7, vz: Math.sin(a) * 0.7, a: 0.75, grow: 0.5 }); } break;
    case 'storm': fx.bolt([x + rr(-2, 2), g + 15, z + rr(-2, 2)], [x, g, z], 0.17, '#fffbe0', 0.3); fx.bolt([x + rr(-3, 3), g + 11, z + rr(-3, 3)], [x + rr(-r, r) * 0.6, g, z + rr(-r, r) * 0.6], 0.08, '#c9b8ff', 0.36); for (let i = 0; i < n(5); i++) { const a = R() * TAU; fx.bolt([x, g + 0.25, z], [x + Math.cos(a) * r, g + 0.15, z + Math.sin(a) * r], 0.05, '#fff6b0', 0.34); } for (let i = 0; i < n(10); i++) { const [X, Z] = at(); S.drop({ k: SK.arc, x: X, y: g, z: Z, w: rr(0.5, 0.9), h: rr(0.9, 2), rot: rr(-1, 1), c: i % 2 ? c[1] : H('#fff3a8'), seed: R(), life: rr(0.6, 1.2) }); } fx.burst(n(16), x, g + 0.4, z, { sh: SH.spark, cs: c, s0: 0.26, s1: 0.03, sp: 5, up: 3, life: 0.45, lit: 0, add: 0.7 }); fx.flash = Math.max(fx.flash, 0.22); M.add(MK.scorch, x, z, 1, 6); fx.lights.push({ x, y: g + 1.5, z, r: r + 6, c: [1.4, 1.3, 1.7] }); break;
    case 'magma': fx.burst(n(26), x, g + 0.3, z, { sh: SH.dot, cs: c.slice(0, 2), s0: 0.24, s1: 0.06, sp: 3.6, up: 7.5, g: 13, life: 1.1, lit: 0, add: 0.6, floor: g + 0.04, spread: r * 0.5 }); fx.burst(n(9), x, g + 0.4, z, { c: H('#5a3a5c'), s0: 0.5, s1: 1.4, sp: 1.6, up: 2.4, drag: 1, life: 1.3, a: 0.6, spread: r * 0.5 }); for (let i = 0; i < 5; i++) { const [X, Z] = at(); M.add(MK.molten, X, Z, rr(0.3, 0.7), 7); } fx.shake = Math.max(fx.shake, 0.32); fx.lights.push({ x, y: g + 1, z, r: r + 5, c: [1.5, 0.6, 0.2] }); break;
  }
}
const PAIR = new Map(SYNERGIES.map((q) => [q.id, q]));

/** Returns true if it was one of ours. */
export function movesFx(fx: Fx, e: E, g: number, T: (x: number, z: number) => number): boolean {
  const { x, z, k } = e, el = (e.c ?? 'fire') as Species, r = e.r ?? 2;
  if (k === 'throw') {
    // From them to there, arriving exactly when it lands.
    const X = e.x2 ?? x, Z = e.z2 ?? z, t0 = Math.max(0.12, e.t ?? 0.4), y0 = g + (e.y ?? 1), y1 = T(X, Z), l = Math.hypot(X - x, Z - z), arch = e.k2 === 'strike' || e.k2 === 'static' ? 0 : Math.min(3.4, 0.9 + l * 0.22), c = COL[el], n = 26, sky = e.k2 === 'strike' || e.k2 === 'rain' || e.k2 === 'static'; fx.p.add({ x, y: y0, z, life: 0.35, s0: 0.3, s1: 1, c: c[0], sh: SH.dot, lit: 0, add: 0.8, a: 0.8 });
    fx.burst(9, x, y0, z, { sh: SH.spark, cs: c, s0: 0.2, s1: 0.03, sp: 2.6, up: 1.8, life: 0.45, lit: 0, add: 0.6 }); if (e.k2 !== 'blast' && e.k2 !== 'trail') fx.ring(X, Z, r * 1.25, r * 0.94, t0 + 0.12, ring(el), 0.16);
    if (sky) { for (let i = 0; i < 12; i++) { const a = R() * TAU, d = r * Math.sqrt(R()); fx.p.add({ x: X + Math.cos(a) * d, y: y1 + 5.2 + rr(-0.3, 0.4), z: Z + Math.sin(a) * d, life: t0 + 0.7, s0: 0.5, s1: 1.2, c: H(e.k2 === 'rain' ? '#e6f4ff' : '#7469c0'), a: 0.75 }); } return true; }
    if (e.k2 === 'blast' || e.k2 === 'vent' || e.k2 === 'entangle' || e.k2 === 'stones') return true;
    for (let i = 0; i < n; i++) { const t = i / n, d = t * t0, X1 = x + (X - x) * t, Z1 = z + (Z - z) * t; for (let q = 0; q < 2; q++) fx.p.add({ x: X1 + rr(-0.12, 0.12), y: y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * arch + rr(-0.1, 0.1), z: Z1 + rr(-0.12, 0.12), vy: rr(-0.3, 0.3), life: rr(0.16, 0.34), delay: d, s0: el === 'earth' ? 0.34 : 0.3, s1: 0.06, c: c[q ? 1 : 0], sh: el === 'fire' || el === 'magma' ? SH.flame : el === 'water' ? SH.drop : el === 'nature' ? SH.leaf : el === 'earth' ? SH.chip : SH.puff, lit: el === 'fire' || el === 'magma' ? 0 : 1, add: el === 'fire' || el === 'magma' ? 0.5 : 0, vr: 6 }); } return true;
  }
  if (k.startsWith('mv-')) {
    const id = k.slice(3), a = Math.atan2(x - (e.x2 ?? x), z - (e.z2 ?? z)); fx.ring(x, z, 0.4, id === 'blast' ? 1 : r * 1.25, 0.45, ring(el), 0.4);
    if (id === 'trail') { for (let i = 1; i <= 6; i++) { const X = e.x2! + Math.sin(a) * i * 1.5, Z = e.z2! + Math.cos(a) * i * 1.5; gush(fx, 'fire', X, T(X, Z), Z, 1, 0.45); } return true; }
    if (id === 'blast') { const sx = e.x2!, sz = e.z2!; for (let i = 0; i < 46; i++) { const q = a + rr(-0.6, 0.6), s = rr(10, 17), d = rr(0.3, 1.2); fx.p.add({ x: sx + Math.sin(q) * d, y: T(sx, sz) + rr(0.2, 1.7), z: sz + Math.cos(q) * d, vx: Math.sin(q) * s, vz: Math.cos(q) * s, vy: rr(-0.2, 1), drag: 1.9, life: rr(0.45, 0.85), s0: 0.24, s1: 0.6, c: i % 4 ? [0.95, 0.97, 1] : H('#c4ea3e'), sh: i % 4 ? SH.dab : SH.leaf, a: 0.75, vr: i % 4 ? 0 : 8 }); } for (let i = 1; i < 4; i++) fx.el.marks.add(MK.swirl, sx + Math.sin(a) * i * 2, sz + Math.cos(a) * i * 2, 1 + i * 0.4, 0.6); return true; }
    if (id === 'whirl') { for (let i = 0; i < 44; i++) { const q = R() * TAU, d = r * rr(0.6, 1); fx.p.add({ x: x + Math.cos(q) * d, y: g + rr(0.1, 1.4), z: z + Math.sin(q) * d, vx: -Math.cos(q) * d * 2.4 - Math.sin(q) * 5, vz: -Math.sin(q) * d * 2.4 + Math.cos(q) * 5, vy: 0.8, drag: 0.6, life: 0.55, s0: 0.2, s1: 0.1, c: i % 3 ? [0.93, 0.96, 1] : H('#c4ea3e'), sh: i % 3 ? SH.dab : SH.leaf, vr: 7, a: 0.85 }); } fx.ring(x, z, r, 0.4, 0.5, '#e6ebff', 0.5); fx.el.marks.add(MK.swirl, x, z, r * 0.8, 1); return true; }
    if (id === 'rain') { for (let i = 0; i < 70; i++) { const q = R() * TAU, d = r * Math.sqrt(R()); fx.p.add({ x: x + Math.cos(q) * d, y: g + 5, z: z + Math.sin(q) * d, vy: -11, life: 0.46, delay: R() * 1.1, s0: 0.1, c: H('#9fe8f8'), sh: SH.drop, lit: 0, a: 0.85 }); } for (let i = 0; i < 6; i++) fx.el.marks.add(MK.wet, x + rr(-r, r) * 0.7, z + rr(-r, r) * 0.7, 0.8, 10); return true; }
    if (id === 'pollen') { fx.burst(44, x, g + 0.8, z, { sh: SH.dot, cs: [H('#ffe98a'), H('#ffd0ea'), H('#d6f07a')], s0: 0.22, s1: 0.1, sp: 1.6, up: 1.4, drag: 1.6, sway: 0.8, life: 2.2, lit: 0, add: 0.5, spread: r }); fx.el.marks.add(MK.bloom, x, z, r, 4); return true; }
    if (id === 'dread') { for (let i = 0; i < 5; i++) { const q = (i / 5) * TAU; fx.el.sheets.drop({ k: SK.wisp, x: x + Math.cos(q) * r * 0.6, y: g + 0.8, z: z + Math.sin(q) * r * 0.6, w: 0.6, h: 0.9, c: H('#c8fff0'), c2: H('#3f7a78'), seed: R(), life: 1.1, vy: 0.7, grow: 0.8 }); } gush(fx, 'fog', x, g, z, r, 0.8); return true; }
    gush(fx, el, x, g, z, r, 0.85); return true;
  }
  if (k.startsWith('re-')) {
    const q = PAIR.get(k.slice(3)); if (!q) return true; gush(fx, q.a, x, g, z, q.r * 0.8, 1); gush(fx, q.b, x, g, z, q.r * 0.8, 1); fx.ring(x, z, 0.4, q.r * 1.2, 0.6, ring(q.a), 0.7); fx.ring(x, z, 0.2, q.r * 0.95, 0.8, ring(q.b), 0.45); fx.shake = Math.max(fx.shake, 0.3); star(fx, x, g, z, q);
    switch (q.id) {
      case 'steam': case 'seafret': fx.burst(26, x, g + 0.4, z, { c: [1, 1, 1], s0: 0.5, s1: 1.7, sp: 2, up: 3, drag: 1.2, life: 1.5, a: 0.75, spread: q.r * 0.6 }); break;
      case 'waterspout': case 'eruption': for (let i = 0; i < 46; i++) { const a = i * 0.7, h = i / 46; fx.p.add({ x: x + Math.cos(a) * (0.4 + h), y: g + 0.1, z: z + Math.sin(a) * (0.4 + h), vx: -Math.sin(a) * 3.4, vz: Math.cos(a) * 3.4, vy: 5 + h * 5, g: 7, drag: 0.3, life: 1.2, delay: h * 0.25, s0: 0.24, s1: 0.1, c: q.id === 'eruption' ? COL.magma[i % 2] : COL.water[i % 3], sh: q.id === 'eruption' ? SH.dot : SH.drop, lit: q.id === 'eruption' ? 0 : 1 }); } break;
      case 'sandstorm': case 'seedstorm': case 'embers': for (let i = 0; i < 60; i++) { const a = R() * TAU, d = q.r * Math.sqrt(R()); fx.p.add({ x: x + Math.cos(a) * d, y: g + rr(0.1, 2.4), z: z + Math.sin(a) * d, vx: -Math.sin(a) * 7, vz: Math.cos(a) * 7, vy: rr(-0.4, 1.4), drag: 0.9, life: rr(0.7, 1.4), s0: 0.09, s1: 0.05, c: q.id === 'embers' ? COL.fire[i % 2] : q.id === 'seedstorm' ? [1, 1, 1] : H('#f0d49a'), sh: q.id === 'seedstorm' ? SH.spark : SH.dab, lit: q.id === 'embers' ? 0 : 1, add: q.id === 'embers' ? 0.7 : 0 }); } break;
      case 'flashover': case 'ashthunder': case 'thunderclap': fx.flash = Math.max(fx.flash, 0.4); fx.shake = 0.5; fx.ring(x, z, 0.6, q.r * 1.7, 0.4, '#ffffff', 1.1); break;
      case 'kiln': fx.burst(20, x, g + 0.6, z, { sh: SH.chip, cs: [H('#d9744a'), H('#f0a070')], s0: 0.17, sp: 3, up: 3.6, g: 9, vr: 7, life: 1, floor: g + 0.03, spread: 1.4 }); break;
      case 'brimstone': fx.burst(24, x, g + 0.4, z, { cs: [H('#f2e27a'), H('#d9c04a')], s0: 0.5, s1: 1.6, sp: 2.2, up: 1.6, drag: 1.4, life: 1.6, a: 0.7, spread: q.r * 0.6 }); break;
    }
    return true;
  }
  if (k === 'finale') {
    gush(fx, el, x, g, z, r, 1.9); gush(fx, el, x, g, z, r * 0.5, 1.2); for (let i = 0; i < 3; i++) fx.ring(x, z, 0.5, r * (1.1 + i * 0.35), 0.6 + i * 0.25, i % 2 ? '#ffffff' : ring(el), 1.2 - i * 0.3); fx.shake = 0.6; fx.flash = Math.max(fx.flash, 0.3);
    if (el === 'storm') for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; fx.bolt([x + Math.cos(a) * 6, g + 14, z + Math.sin(a) * 6], [x + Math.cos(a) * r * 0.7, g, z + Math.sin(a) * r * 0.7], 0.1, '#efe6ff', 0.5); } if (el === 'water') for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU; fx.el.sheets.drop({ k: SK.crest, x: x + Math.cos(a), y: g, z: z + Math.sin(a), w: 1.1, h: 1.05, c: COL.water[0], c2: H('#2fb0d8'), seed: R(), life: 0.8, vx: Math.cos(a) * 7, vz: Math.sin(a) * 7 }); }
    return true;
  }
  return false;
}
/** The moment itself: a bright knot in both colours. */
function star(fx: Fx, x: number, g: number, z: number, q: { a: Species; b: Species }) { for (const [i, el] of [q.a, q.b].entries()) { const c = new THREE.Color(DEF[el].color); fx.burst(12, x, g + 1.1, z, { sh: SH.spark, c: [c.r, c.g, c.b], s0: 0.34 - i * 0.08, s1: 0.03, sp: 5.5, up: 2.6, drag: 1.4, life: 0.65, lit: 0, add: 0.7 }); } fx.p.add({ x, y: g + 1, z, life: 0.22, s0: 1.4, s1: 2.6, c: [1, 1, 0.95], sh: SH.dot, lit: 0, add: 0.9, a: 0.8 }); }
