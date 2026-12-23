/**
 * Chosen moves, and what happens when they meet. Everyday attacks look after themselves and leave a mark of their element on people.
 * A chosen move that lands on somebody marked by a different element sets the pair off (data/synergies.ts), and leaves its own mark for the next one.
 * Three different elements in a row close with a finale named after the third.
 */
import { TAU, angDiff, dist2 } from '../core/math';
import { DEF, type Species } from '../data/species';
import { MOVES, songKey, type MoveDef } from '../data/moves';
import { pairOf, type Synergy } from '../data/synergies';
import { HUMANS } from '../data/humans';
import type { Sim } from './sim';
import type { Creature, Human } from './types';
import { castUlt, heal, hurtHuman, letGo, shove, strikeThings } from './battle';
import { nearestCrowd, react, zone } from './reactions';
import { act, face, go, halt, setAnim } from './life';

export type Slot = 0 | 1 | 2;
export interface Order { m: Slot; x: number; z: number; t: number; /** Get into position and wait to be told. */ hold?: boolean; /** Whoever it is meant for, if nobody gave a place. */ tgt?: number }
export interface Pend { by: number; m: 0 | 1; x: number; z: number; ax: number; az: number; t: number; tgt?: number }
export interface Chain { els: Species[]; ids: string[]; t: number; x: number; z: number; steps: Step[] }
export interface Step { who: number; sp: Species; m: 0 | 1 }
export interface Kept { name: string; steps: Step[] }
export interface Fight {
  chain: Chain | null; pend: Pend[]; fin: { el: Species; x: number; z: number; t: number; n: number; els: Species[]; by: number } | null;
  /** Repeating yourself works less well for a while. */ fresh: Record<string, number>;
  songs: string[]; kept: Kept[]; used: Partial<Record<Species, number>>; /** What they have come prepared for tonight. */ wary: Species | null;
  tune: { k: Kept; i: number; sent: boolean; x: number; z: number; t: number } | null; practice: boolean; most: number; /** The run that has just ended, in case it was worth keeping. */ last?: { steps: Step[]; els: Species[]; ids: string[]; t: number };
  /** The last few chosen moves. */ log: (Step & { t: number })[];
}
export const freshFight = (): Fight => ({ chain: null, pend: [], fin: null, fresh: {}, songs: [], kept: [], used: {}, wary: null, tune: null, practice: false, most: 0, log: [] });
export const MARK_T = 7, CHAIN_T = 8, STRENGTH = [1, 1.25, 1.5, 1.75, 2];

const up = (h: Human) => h.st !== 'gone' && h.st !== 'flee';
export const marked = (h: Human) => (h.mark && (h.markT ?? 0) > 0 ? h.mark : undefined);
export function mark(S: Sim, h: Human, el: Species, by: number, force = false) {
  if (!up(h) || (!force && marked(h) && h.mark !== el)) return; const T = S.s.fight!.wary === el ? MARK_T * 0.5 : MARK_T;
  if (h.mark !== el || (h.markT ?? 0) <= 0 || force) h.markBy = by; h.mark = el; h.markT = Math.max(T, h.mark === el ? h.markT ?? 0 : 0);
}

/* ---------- choosing ---------- */
export const active = (S: Sim) => S.underAttack || S.s.fight!.practice;
export function blocked(S: Sim, c: Creature, m: Slot): string | null {
  if (c.st === 'down') return 'Exhausted'; if (c.st !== 'free') return 'Caged'; if (c.busy && !(c.busy === 'rescue' && c.act.stage === 1)) return 'Away';
  if (m === 2) return c.level < 5 ? 'Level 5' : c.charge < 1 ? `${Math.floor(c.charge * 100)}%` : null; const D = MOVES[c.sp][m]; if (c.level < D.lvl) return `Level ${D.lvl}`; return (c.mv?.[m] ?? 0) > 0 ? `${Math.ceil(c.mv![m] / rate(S, c))}s` : null;
}
/** Happier friends recover sooner. */
export const rate = (S: Sim, c: Creature) => (0.8 + c.mood / 250) * (1 + S.spec(c, 'charge') * 0.5) * (S.s.fight!.practice ? 2.6 : 1);
const areaOf = (S: Sim, c: Creature) => 1 + S.spec(c, 'area') * 0.5;
const reachOf = (c: Creature, D: MoveDef) => D.range * (c.alt > 1 ? 1.35 : 1);

/** Everybody a move would catch if it were used from (ax, az) towards (x, z). */
export function caught(S: Sim, c: Creature, D: MoveDef, ax: number, az: number, x: number, z: number): Human[] {
  const k = areaOf(S, c), a = Math.atan2(x - ax, z - az), ux = Math.sin(a), uz = Math.cos(a);
  return S.s.humans.filter((h) => { if (!up(h)) return false; const R = HUMANS[h.kind].radius, dx = h.x - ax, dz = h.z - az;
    if (D.shape === 'burst') return dist2(h.x, h.z, x, z) < D.r * k + R; const along = dx * ux + dz * uz; if (D.shape === 'line') return along > -0.4 && along < D.range + 0.5 && Math.abs(dx * uz - dz * ux) < D.r * k + R;
    const d = Math.hypot(dx, dz); return d < D.range * k + R && (d < 1.2 || Math.abs(angDiff(a, Math.atan2(dx, dz))) < D.r * k); });
}
/** The pairing a move would set off on these people: the one with the most of them in it. */
export function wouldBe(c: Creature, hs: Human[]): Synergy | undefined { const n = new Map<Species, number>(); for (const h of hs) { const m = marked(h); if (m && m !== c.sp) n.set(m, (n.get(m) ?? 0) + 1); } const top = [...n].sort((a, b) => b[1] - a[1])[0]; return top && pairOf(top[0], c.sp); }
export interface Aim { x: number; z: number; n: number; pair?: Synergy; v: number; id?: number }
const seen = (S: Sim, c: Creature, h: Human) => up(h) && (h.st !== 'guard' || h.kind === 'straw' || c.busy === 'rescue');
/** Where a sensible friend would put it. */
export function aimFor(S: Sim, c: Creature, m: Slot): Aim | null {
  if (m === 2) { const t = nearestCrowd(S, c.x, c.z); return t ? { ...t, n: 0, v: 1 } : null; }
  const D = MOVES[c.sp][m], lim = reachOf(c, D) + (c.alt > 1 ? 0 : 13), s = S.s; let best: Aim | null = null;
  for (const q of s.humans) {
    if (!seen(S, c, q)) continue; const d = dist2(q.x, q.z, c.x, c.z); if (d > lim) continue; const l = Math.max(0.01, d), step = Math.max(0, d - reachOf(c, D) * 0.9), ax = c.x + ((q.x - c.x) / l) * step, az = c.z + ((q.z - c.z) / l) * step;
    const hs = caught(S, c, D, ax, az, q.x, q.z), pair = wouldBe(c, hs); let v = -d * 0.12 - step * 0.12; for (const h of hs) { const k = marked(h); v += 1 + (k && k !== c.sp ? 1.6 : 0) + (h.id === s.focus ? 3 : 0) + (h.st === 'capture' || h.st === 'haul' ? 2 : 0) + (h.kind === 'warden' ? 2 : 0); } if (pair) v += 2 * freshOf(S, pair.id);
    if (!best || v > best.v) best = { x: q.x, z: q.z, n: hs.length, pair, v, id: q.id };
  }
  return best;
}
export const freshOf = (S: Sim, id: string) => 1 / (1 + 0.5 * (S.s.fight!.fresh[id] ?? 0));

export function command(S: Sim, c: Creature, m: Slot, x?: number, z?: number, hold = false): boolean {
  if (!active(S) || blocked(S, c, m)) return false; if (m === 2 && !S.s.fight!.practice) return castUlt(S, c);
  if (m === 2) return false; let tgt: number | undefined; if (x === undefined || z === undefined) { const a = aimFor(S, c, m); if (!a) return false; x = a.x; z = a.z; tgt = a.id; }
  c.order = { m, x, z, t: 0, hold, tgt }; if (S.s.phase !== 'night') { act(c, 'idle', 2); c.alt = Math.max(0, c.alt); } S.sound('order', c.x, c.z, c.id); return true;
}
/** Walk into range, then do it. Returns true while there is an order to follow. */
export function orderTick(S: Sim, c: Creature, dt: number): boolean {
  if (c.anim === 'cast' && c.animT < 0.6 && S.s.fight!.pend.some((p) => p.by === c.id)) { halt(c, dt); return true; }
  const o = c.order; if (!o) return false; if (!active(S) || c.st !== 'free' || c.alt < 0 || (o.t += dt) > 9 || o.m === 2) { c.order = null; return false; }
  const T = o.tgt ? S.s.humans.find((h) => h.id === o.tgt && up(h)) : undefined; if (T) { o.x = T.x; o.z = T.z; }
  const D = MOVES[c.sp][o.m], d = dist2(c.x, c.z, o.x, o.z), R = reachOf(c, D) * (o.hold ? 0.85 : 0.95); c.look = { x: o.x, z: o.z };
  if (c.alt <= 1 && d > R && c.root <= 0) { setAnim(c, 'idle', 'angry'); go(S, c, o.x, o.z, 1.45, dt, 0.4); return true; }
  halt(c, dt); face(c, o.x, o.z, dt); if (c.suppressed > 0) { setAnim(c, 'huddle', 'scared'); return true; } if (o.hold) { setAnim(c, 'idle', 'focus'); return true; }
  // Close enough, or as close as they can get.
  const l = Math.max(0.01, d), k = Math.min(1, (reachOf(c, D) * 1.05) / l), x = c.x + (o.x - c.x) * k, z = c.z + (o.z - c.z) * k; c.order = null; (c.mv ??= [0, 0])[o.m] = D.cd; c.yaw = Math.atan2(x - c.x, z - c.z); setAnim(c, 'cast', 'angry'); c.animT = 0; c.cd = Math.max(c.cd, 0.9);
  const f = S.s.fight!; f.pend.push({ by: c.id, m: o.m, x, z, ax: c.x, az: c.z, t: D.wind, tgt: D.shape === 'burst' ? o.tgt : undefined }); if (!f.practice) f.used[c.sp] = (f.used[c.sp] ?? 0) + 1;
  S.fx('throw', c.x, c.z, { x2: x, z2: z, y: c.alt + 1, r: D.r * areaOf(S, c), t: D.wind, k2: D.id, c: c.sp }); S.sound('cast-' + c.sp, c.x, c.z); return true;
}

/* ---------- landing ---------- */
const weight = (h: Human) => (h.kind === 'warden' ? 0.3 : 1);
interface Blow { d: number; r: number; stun?: number; root?: number; blind?: number; fear?: number; slow?: number; burn?: number; melt?: number; push?: number; pull?: number; up?: number; heal?: number; arc?: boolean; zone?: Synergy['zone'] | 'forest' }
/** One bang: harm, whatever it does to people, and what it leaves behind. */
function blow(S: Sim, b: Blow, x: number, z: number, by: Creature, el: Species, base: number) {
  const hs = S.s.humans.filter((h) => up(h) && dist2(h.x, h.z, x, z) < b.r + HUMANS[h.kind].radius); let px = x, pz = z;
  for (const h of hs) {
    const w = weight(h), dx = h.x - x || 0.01, dz = h.z - z || 0.01; if (b.melt) h.armor = Math.max(0, h.armor - b.melt * (0.4 + 0.6 * w));
    if (b.stun) h.stun = Math.max(h.stun, b.stun * w); if (b.root) h.root = Math.max(h.root, b.root * w); if (b.slow) h.slow = Math.max(h.slow, b.slow); if (b.blind) h.blind = Math.max(h.blind, b.blind * w); if (b.burn) { h.burn = Math.max(h.burn, b.burn); h.burnD = Math.max(h.burnD, base * 0.16); }
    if (b.fear && h.kind !== 'warden') { const l = Math.hypot(dx, dz) || 1; h.blind = h.seen = Math.max(h.seen, b.fear); h.gx = h.x + (dx / l) * 9; h.gz = h.z + (dz / l) * 9; h.path = []; h.repath = 0; }
    if (b.stun || b.root || b.blind || b.fear || b.push || b.up) letGo(S, h); if (b.arc) { S.fx('arc', px, pz, { y: 1.1, x2: h.x, z2: h.z }); px = h.x; pz = h.z; }
    if (b.push || b.up) shove(S, h, dx, dz, b.push ?? 1.5, b.up ?? 0); if (b.pull) { const l = Math.hypot(dx, dz); if (l > 0.8) shove(S, h, -dx, -dz, b.pull * Math.min(1, l / 3)); }
    hurtHuman(S, h, base * b.d, by.id, el);
  }
  strikeThings(S, by, x, z, b.r, base * b.d); if (b.heal) for (const o of S.home) if (o.st === 'free' && dist2(o.x, o.z, x, z) < b.r + 5) { heal(S, o, S.maxHp(o) * b.heal); S.fx('sparkle', o.x, o.z, { c: '#a6fff0' }); }
  if (b.zone) zone(S, b.zone, x, z, b.zone === 'pillar' ? 0.85 : b.zone === 'obsidian' ? 1.5 : Math.min(4.2, b.r * 0.72), b.zone === 'pillar' || b.zone === 'obsidian' ? 9 : 4.5, by.id, base * 0.35); return hs;
}
const baseOf = (S: Sim, c: Creature) => 17 * (1 + 0.075 * (c.level - 1)) * (0.88 + c.mood / 500) * (1 + S.spec(c, 'dmg') * 0.4);

function land(S: Sim, p: Pend) {
  const c = S.creature(p.by), f = S.s.fight!; if (!c || c.st === 'held') return; f.log.push({ who: c.id, sp: c.sp, m: p.m, t: S.s.time }); if (f.log.length > 6) f.log.shift(); const D = MOVES[c.sp][p.m], el = c.sp, k = areaOf(S, c), a = Math.atan2(p.x - p.ax, p.z - p.az), hs = caught(S, c, D, p.ax, p.az, p.x, p.z), R = D.r * k;
  const groups = new Map<Species, Human[]>(); for (const h of hs) { const m = marked(h); if (m && m !== el) groups.set(m, [...(groups.get(m) ?? []), h]); } const by = new Map([...groups].map(([m, q]) => [m, q.map((h) => h.markBy ?? 0)] as const));
  S.fx('mv-' + D.id, p.x, p.z, { r: R, x2: p.ax, z2: p.az, c: el }); S.sound('land-' + el, p.x, p.z); const d = S.dmg(c) * D.k * (f.wary === el ? 0.6 : 1), soft = (h: Human) => weight(h);
  const each = (fn: (h: Human, dx: number, dz: number) => void) => { for (const h of hs) fn(h, h.x - p.x || 0.01, h.z - p.z || 0.01); }, Z = (kind: Parameters<typeof zone>[1], r: number, ttl: number, q = 0, x = p.x, z = p.z) => zone(S, kind, x, z, r, ttl, c.id, q);
  switch (D.id) {
    case 'fireball': each((h) => { h.burn = Math.max(h.burn, 3); h.burnD = Math.max(h.burnD, d * 0.2); }); if (!groups.size) Z('fire', R * 0.7, 4, d * 0.3); break;
    case 'trail': { const n = 5; for (let i = 1; i <= n; i++) Z('fire', 1.15 * k, 5, d * 0.35, p.ax + Math.sin(a) * ((i / n) * D.range), p.az + Math.cos(a) * ((i / n) * D.range)); break; }
    case 'splash': each((h, dx, dz) => { h.wet = 6; h.burn = 0; shove(S, h, dx, dz, 3); }); if (!groups.size) Z('water', R * 0.75, 9); break;
    case 'rain': each((h) => { h.wet = 7; h.burn = 0; }); for (const o of S.home) if (o.st === 'free' && dist2(o.x, o.z, p.x, p.z) < R + 4) heal(S, o, S.maxHp(o) * 0.22 * (1 + S.spec(c, 'heal') * 0.6)); break;
    case 'slam': each((h, dx, dz) => { h.stun = Math.max(h.stun, 1.1 * soft(h)); shove(S, h, dx, dz, 4.5, 2); }); break;
    case 'stones': for (let i = 0; i < 3; i++) { const q = a + (i - 1) * 2.1, x = p.x + Math.sin(q) * R * 0.62, z = p.z + Math.cos(q) * R * 0.62; if (Math.hypot(x, z) > 3 && !S.s.creatures.some((o) => dist2(o.x, o.z, x, z) < 1.1)) { Z('pillar', 0.85, 10, 0, x, z); S.fx('impact', x, z, { r: 1.1 }); } } each((h) => { h.stun = Math.max(h.stun, 0.7 * soft(h)); }); break;
    case 'blast': for (const h of hs) shove(S, h, h.x - p.ax, h.z - p.az, 8.5 + c.level * 0.15, 1.5); break;
    case 'whirl': each((h, dx, dz) => { const l = Math.hypot(dx, dz); if (l > 0.7) shove(S, h, -dx, -dz, Math.min(7, 1.6 + l * 1.5)); h.slow = Math.max(h.slow, 1.4); }); break;
    case 'entangle': Z('roots', R, 3.4, d * 0.3); each((h) => { h.root = Math.max(h.root, 3 * k * soft(h)); }); break;
    case 'pollen': each((h) => { h.stun = Math.max(h.stun, 3.6 * soft(h)); h.nap = 1; }); break;
    case 'bank': Z('fog', R, 7); each((h) => { h.blind = Math.max(h.blind, 3 * soft(h)); }); break;
    case 'dread': each((h, dx, dz) => { if (h.kind === 'warden') { h.stun = Math.max(h.stun, 0.4); return; } const l = Math.hypot(dx, dz) || 1; h.blind = h.seen = 2.4 * k; h.gx = h.x + (dx / l) * 9; h.gz = h.z + (dz / l) * 9; h.path = []; h.repath = 0; }); break;
    case 'strike': { let px = p.x, pz = p.z; for (const h of S.s.humans) if (up(h) && !hs.includes(h) && (h.wet > 0 || c.specs.includes('forked')) && dist2(h.x, h.z, p.x, p.z) < 6) { S.fx('arc', px, pz, { x2: h.x, z2: h.z }); hurtHuman(S, h, d * 0.6, c.id, el); px = h.x; pz = h.z; } each((h) => { h.stun = Math.max(h.stun, 0.6 * soft(h)); }); break; }
    case 'static': each((h) => { h.slow = Math.max(h.slow, 5); }); S.fx('electric', p.x, p.z, { r: R }); break;
    case 'lob': each((h) => { h.armor = Math.max(0, h.armor - 0.12); }); if (!groups.size) Z('lava', R * 0.75, 6, d * 0.35); break;
    case 'vent': each((h, dx, dz) => { h.armor = Math.max(0, h.armor - 0.08); shove(S, h, dx, dz, 3, 6.5); }); break;
  }
  for (const h of hs) { if (D.id !== 'rain') letGo(S, h); hurtHuman(S, h, d, c.id, el); } if (D.shape === 'burst') strikeThings(S, c, p.x, p.z, R, d); else for (let i = 1; i <= 3; i++) strikeThings(S, c, p.ax + Math.sin(a) * D.range * (i / 3.4), p.az + Math.cos(a) * D.range * (i / 3.4), 1.6, d);
  for (const h of hs) mark(S, h, el, c.id, true);
  if (D.id === 'pollen') for (const h of hs) if (up(h)) h.nap = 1; if (!groups.size && D.shape === 'burst' && D.id !== 'rain') react(S, el, p.x, p.z, R * 0.6, c.id, Math.sin(a) * 5, Math.cos(a) * 5); if (D.id === 'blast') react(S, 'wind', p.ax + Math.sin(a) * 3.5, p.az + Math.cos(a) * 3.5, 3, c.id, Math.sin(a) * 7, Math.cos(a) * 7);
  // The biggest group of marked people goes off first; at most two pairings from one move.
  for (const [m, q] of [...groups].sort((x, y) => y[1].length - x[1].length).slice(0, 2)) { let x = 0, z = 0; for (const h of q) { x += h.x / q.length; z += h.z / q.length; } combine(S, c, m, by.get(m)!, x, z, q.length); }
}

/** The move that set this up, if there was one. */
function before(S: Sim, m: Species, by: number[]): Step[] { const q = [...S.s.fight!.log].reverse().find((l) => l.sp === m && S.s.time - l.t < 10); return [q ? { who: q.who, sp: q.sp, m: q.m } : { who: by[0] ?? 0, sp: m, m: 0 }]; }
/** Two elements meeting on purpose. */
function combine(S: Sim, c: Creature, m: Species, by: number[], x: number, z: number, n: number) {
  const f = S.s.fight!, q = pairOf(m, c.sp); if (!q) return; const ch = f.chain && f.chain.t > 0 ? f.chain : (f.chain = { els: [m], ids: [], t: 0, x, z, steps: before(S, m, by) }), was = new Set(ch.els).size; ch.ids.push(q.id); const l = S.s.fight!.log.at(-1); if (l && l.who === c.id && !ch.steps.some((o) => o === ch.steps.at(-1) && o.who === l.who && o.m === l.m)) ch.steps.push({ who: l.who, sp: l.sp, m: l.m }); if (!ch.els.includes(m)) ch.els.push(m); /* one move can meet two elements at once, and both count */ if (ch.els[ch.els.length - 1] !== c.sp) ch.els.push(c.sp); ch.t = CHAIN_T; ch.x = x; ch.z = z;
  const step = Math.min(ch.ids.length - 1, STRENGTH.length - 1), first = !S.s.synergies.includes(q.id), power = STRENGTH[step] * (first ? 1.25 : freshOf(S, q.id)); f.fresh[q.id] = Math.min(4, (f.fresh[q.id] ?? 0) + 1); f.most = Math.max(f.most, ch.ids.length);
  const hs = blow(S, q, x, z, c, c.sp, baseOf(S, c) * power); for (const h of hs) mark(S, h, c.sp, c.id, true); if (q.id === 'rootwall') for (const b of S.s.buildings) if (b.ring || b.k === 'wall' || b.k === 'gate') { const p = S.bPos(b); if (dist2(p.x, p.z, x, z) < 7 && b.built >= 1) b.hp = Math.min(S.bMax(b), b.hp + S.bMax(b) * 0.25); }
  const pals = [...new Set(by)].map((id) => S.creature(id)).filter((o): o is Creature => !!o && o !== c && o.st !== 'held'); c.charge = Math.min(1, c.charge + 0.05 + 0.025 * step); for (const o of pals) { o.charge = Math.min(1, o.charge + 0.05 + 0.025 * step); if (!f.practice) { S.befriend(c, o, 0.8); S.xp(o, 2); S.xp(c, 2); } }
  S.fx('re-' + q.id, x, z, { r: q.r, c: c.sp, n }); S.sound('combo' + step, x, z); S.emit({ e: 'combo', id: q.id, x, z, n: ch.ids.length, first, weak: freshOf(S, q.id) < 0.55 }); S.synergy(q.id, x, z);
  const kinds = new Set(ch.els).size; if (kinds >= 3 && kinds > was) f.fin = { el: c.sp, x, z, t: 0.75, n: kinds, els: ch.els.slice(), by: c.id };
}
const FIN: Record<Species, Blow> = {
  fire: { d: 1.8, r: 5, burn: 5, push: 3, zone: 'fire' }, water: { d: 1.2, r: 5.6, push: 8, slow: 3, heal: 0.25 }, earth: { d: 1.6, r: 4.8, stun: 2.4, up: 2 }, wind: { d: 1.3, r: 5.2, up: 9, push: 3 },
  nature: { d: 1.3, r: 5.2, root: 4, heal: 0.1, zone: 'forest' }, fog: { d: 1, r: 6, fear: 3.4 }, storm: { d: 2, r: 6, stun: 0.8, arc: true }, magma: { d: 1.8, r: 4.8, melt: 0.4, up: 5, zone: 'lava' },
};
function finale(S: Sim) {
  const f = S.s.fight!, q = f.fin!; f.fin = null; const c = S.creature(q.by); if (!c) return; const t = nearestCrowd(S, q.x, q.z, 5) ?? q; if (q.el === 'storm') for (const h of S.s.humans) if (up(h) && dist2(h.x, h.z, t.x, t.z) < 6) S.fx('bolt', h.x, h.z);
  const key = songKey(uniq(q.els)), isNew = !f.songs.includes(key); blow(S, FIN[q.el], t.x, t.z, c, q.el, baseOf(S, c) * (1 + 0.3 * (q.n - 3)) * (isNew ? 1.2 : 1)); S.fx('finale', t.x, t.z, { r: FIN[q.el].r, c: q.el, n: q.n }); S.sound('finale', t.x, t.z);
  if (isNew) { f.songs.push(key); S.gain('glow', 6, t.x, t.z); } S.emit({ e: 'finale', el: q.el, els: uniq(q.els), x: t.x, z: t.z, first: isNew }); if (f.chain) f.chain.t = CHAIN_T;
}
export const uniq = (e: Species[]) => [...new Set(e)];

export function combatTick(S: Sim, dt: number) {
  const s = S.s, f = s.fight!; for (const c of s.creatures) if (c.mv) { const k = rate(S, c) * dt; c.mv[0] = Math.max(0, c.mv[0] - k); c.mv[1] = Math.max(0, c.mv[1] - k); }
  for (const h of s.humans) if (h.markT) { h.markT = Math.max(0, h.markT - dt); } for (const k in f.fresh) if ((f.fresh[k] -= dt / 13) <= 0) delete f.fresh[k];
  if (f.pend.length) { for (const p of f.pend) if (p.tgt) { const h = s.humans.find((q) => q.id === p.tgt && up(q)); if (h && dist2(h.x, h.z, p.x, p.z) < 5) { p.x += (h.x - p.x) * Math.min(1, dt * 8); p.z += (h.z - p.z) * Math.min(1, dt * 8); } } const now = f.pend.filter((p) => (p.t -= dt) <= 0); if (now.length) { f.pend = f.pend.filter((p) => p.t > 0); for (const p of now) land(S, p); } } if (f.fin && (f.fin.t -= dt) <= 0) finale(S);
  if (f.chain && (f.chain.t -= dt) <= 0) { if (f.chain.steps.length > 1) f.last = { steps: f.chain.steps.slice(0, 3), els: uniq(f.chain.els), ids: f.chain.ids.slice(), t: s.time }; f.chain = null; } if (f.tune) tuneTick(S, dt); if (f.practice && (s.phase === 'night' || S.s.horn > 0)) practise(S, false);
}

/* ---------- a combination, kept and played back ---------- */
export const player = (S: Sim, q: Step) => { const c = S.creature(q.who); return c && c.st === 'free' && !c.busy ? c : S.home.find((o) => o.sp === q.sp && o.st === 'free' && !o.busy); };
/** Seconds until all of it can be done, or a reason why not. */
export function tuneWait(S: Sim, k: Kept): number | string { let t = 0; for (const q of k.steps) { const c = player(S, q); if (!c) return `No ${DEF[q.sp].name.toLowerCase()} here`; if (c.level < MOVES[c.sp][q.m].lvl) return `Level ${MOVES[c.sp][q.m].lvl}`; t = Math.max(t, (c.mv?.[q.m] ?? 0) / rate(S, c)); } return t; }
export function playTune(S: Sim, k: Kept): boolean { const f = S.s.fight!; if (!active(S) || f.tune || tuneWait(S, k) !== 0) return false; const c = player(S, k.steps[0])!, a = aimFor(S, c, k.steps[0].m); if (!a) return false; f.tune = { k, i: 0, sent: false, x: a.x, z: a.z, t: 0 }; S.sound('tune'); for (const q of k.steps.slice(1)) { const o = player(S, q)!; if (o !== c) command(S, o, q.m, a.x, a.z, true); } return true; }
function tuneTick(S: Sim, dt: number) {
  const f = S.s.fight!, t = f.tune!, q = t.k.steps[t.i]; if ((t.t += dt) > 16 || !q || !active(S)) { f.tune = null; for (const c of S.home) if (c.order?.hold) c.order = null; return; } const c = player(S, q);
  if (!c) { t.i++; t.sent = false; return; } if (!t.sent) { /* follow the people, who may have been thrown some way by the step before */ c.order = null; if (!command(S, c, q.m)) { t.i++; return; } t.sent = true; return; }
  if (!c.order && !f.pend.some((p) => p.by === c.id)) { t.i++; t.sent = false; }
}

/* ---------- practising by day ---------- */
export function practise(S: Sim, on: boolean) {
  const s = S.s, f = s.fight!; if (on === f.practice) return on; if (on && (s.phase === 'night' || s.phase === 'dusk' || s.over === 'lost')) return false; f.practice = on; f.chain = null; f.pend = []; f.fin = null; f.tune = null; for (const c of s.creatures) c.order = null;
  for (const h of s.humans) if (h.kind === 'straw') { if (h.body !== null) S.phys.remove(h.body); h.st = 'gone'; S.fx('dust', h.x, h.z, { n: 6 }); } s.humans = s.humans.filter((h) => h.kind !== 'straw'); s.zones = s.zones.filter((q) => q.k === 'water' && !on); S.navDirty = true; if (!on) return false;
  let best = { x: 6, z: 6 }, bv = 1e9; for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, r = 7.5 + (i % 3), x = Math.cos(a) * r, z = Math.sin(a) * r; let v = 0; for (const [ox, oz] of [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6], [2.6, 2], [-2.6, 2]]) if (!S.nav.walkable(x + ox, z + oz, true)) v += 1; for (const b of s.buildings) { const p = S.bPos(b); if (dist2(p.x, p.z, x, z) < 4.5) v += 1.5; } if (v < bv) { bv = v; best = { x, z }; } }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.5, r = i ? 1.7 : 0, h = S.spawnHuman('straw', best.x + Math.cos(a) * r, best.z + Math.sin(a) * r, 'west', 0); h.st = 'guard'; h.hp = h.max = 9999; S.fx('done', h.x, h.z, { r: 0.6 }); } S.sound('place'); return true;
}
/** They notice what you lean on. */
export function getWary(S: Sim) { const f = S.s.fight!, e = Object.entries(f.used) as [Species, number][], sum = e.reduce((a, q) => a + q[1], 0), top = e.sort((a, b) => b[1] - a[1])[0]; f.wary = S.s.day >= 5 && top && top[1] >= 5 && top[1] / sum > 0.36 ? top[0] : null; f.used = {}; f.fresh = {}; }
