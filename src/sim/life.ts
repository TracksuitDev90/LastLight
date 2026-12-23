/**
 * Creature lives. Every elemental is always doing something for a reason: its job, its nature, its mood, the weather,
 * or whoever it happens to like. Two-creature scenes are driven by the one who started them; the other is a `partner`.
 */
import { TAU, angDiff, clamp, damp, dist2 } from '../core/math';
import { DEF, type JobKind, type Species } from '../data/species';
import { BUILDS } from '../data/buildings';
import type { Res } from '../data/res';
import { getValley, floorAt, POIS, OUTPOST, toXZ, waterDepth, streamLine, HALF, N } from './terrain';
import { cellOf, cellX, cellZ } from './nav';
import type { Sim } from './sim';
import type { Act, ActKind, Building, Creature } from './types';
import { fightTick, releaseHeld } from './battle';
import { orderTick } from './combat';
import { habit, habits } from './nature';

/* ---------- bonds ---------- */
export const TIERS = ['Strangers', 'Acquaintances', 'Friends', 'Close friends', 'Best friends'] as const;
const STEPS = [0, 12, 30, 58, 86];
export const bondTier = (v: number) => { let t = 0; for (let i = 0; i < STEPS.length; i++) if (v >= STEPS[i]) t = i; return t; };
const COMPAT: Record<string, number> = { 'fire-magma': 1.4, 'magma-nature': 1.5, 'fog-storm': 1.6, 'earth-wind': 1.25, 'earth-nature': 1.35, 'fire-water': 1.2, 'storm-wind': 1.1, 'fire-fog': 0.8, 'water-magma': 0.85, 'fog-nature': 1.25, 'earth-magma': 1.2 };
const RIVALS = ['fire-water', 'storm-wind', 'earth-wind', 'magma-water'];
const pairKey = (a: Species, b: Species) => (a < b ? `${a}-${b}` : `${b}-${a}`);
export function addBond(S: Sim, a: Creature, b: Creature, n: number) {
  if (a.st === 'wild' || b.st === 'wild') return;
  const k = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`, pk = pairKey(a.sp, b.sp);
  const q = (S.s.bonds[k] ??= { v: 0, rival: RIVALS.includes(pk) && (a.seed + b.seed) % 5 < 3 }), before = bondTier(q.v);
  q.v = Math.min(100, q.v + n * (COMPAT[pk] ?? 1) * (a.traits.includes('gentle') || b.traits.includes('gentle') ? 1.15 : 1));
  const now = bondTier(q.v);
  if (now > before && now >= 2) {
    const word = q.rival ? ['', '', 'friendly rivals', 'close rivals', 'inseparable, and will never admit it'][now] : ['', '', 'friends', 'close friends', 'best friends'][now];
    if (now >= 3) S.toast(`${a.name} and ${b.name} are ${word}.`, { k: 'bond', who: a.id });
    const line = (x: Creature, y: Creature) => remember(S, x, now === 4 ? S.rng.pick([`Best friends with ${y.name}.`, `Follows ${y.name} everywhere now.`]) : now === 3 ? S.rng.pick([`Saved ${y.name} the warm spot.`, `Slept beside ${y.name}.`]) : q.rival ? `Lost a race to ${y.name}. Demanded another.` : S.rng.pick([`Made friends with ${y.name}.`, `Showed ${y.name} a very good pebble.`, `Shared berries with ${y.name}.`]));
    line(a, b); line(b, a);
  }
}
export function remember(S: Sim, c: Creature, text: string) { c.memories.push({ day: S.s.day, text }); if (c.memories.length > 24) c.memories.splice(1, 1); }
export function friendsOf(S: Sim, c: Creature, min = 30) { return S.home.filter((o) => o !== c && S.bond(c.id, o.id) >= min).sort((a, b) => S.bond(c.id, b.id) - S.bond(c.id, a.id)); }

/* ---------- moving ---------- */
const STRIDE: Record<Species, (t: number) => number> = { fire: (t) => 1.02 + 0.3 * Math.sin(t * 5.3), water: (t) => 1.04 + 0.34 * Math.sin(t * 2.6), earth: (t) => 0.5 + 0.86 * Math.abs(Math.sin(t * 3.9)), wind: (t) => 1.06 + 0.24 * Math.sin(t * 1.7), nature: (t) => 1 + 0.16 * Math.sin(t * 3), fog: (t) => 1.04 + 0.3 * Math.sin(t * 1.2), storm: (t) => (Math.sin(t * 2.4) > -0.25 ? 1.36 : 0.34), magma: (t) => 0.55 + 0.78 * Math.abs(Math.sin(t * 3.4)) };
/** Walk towards a point. True once there. */
export function go(S: Sim, c: Creature, x: number, z: number, mul: number, dt: number, near = 0.45): boolean {
  if (c.alt > 0.05) { c.alt = Math.max(0, c.alt - dt * 5); if (c.alt > 0.6) return false; }
  const d = dist2(c.x, c.z, x, z); if (d < near) { c.path = []; return true; }
  c.repath -= dt;
  if (c.repath <= 0 || dist2(c.gx, c.gz, x, z) > 1.2 || (!c.path.length && d > 1.2)) { c.gx = x; c.gz = z; c.path = S.nav.find(c.x, c.z, x, z, false); c.pi = 0; c.repath = 1.6 + S.rng.next(); }
  let tx = x, tz = z;
  while (c.pi < c.path.length) { const q = c.path[c.pi], qx = cellX(q), qz = cellZ(q); if (dist2(c.x, c.z, qx, qz) < 0.6) { c.pi++; continue; } if (c.pi < c.path.length - 1 || d > 1.3) { tx = qx; tz = qz; } break; }
  // In peacetime everyone moves like what they are: Water glides, Earth lurches, Storm darts, Wind and Fog never go quite straight.
  const calm = !S.underAttack && c.busy !== 'rescue', T = S.s.time * 1 + c.seed % 9, weave = calm && d > 1.6 ? (c.sp === 'wind' ? Math.sin(T * 1.9) * 0.6 : c.sp === 'fog' ? Math.sin(T * 0.9) * 0.45 : 0) : 0;
  const a = Math.atan2(tx - c.x, tz - c.z) + weave, w = waterDepth(c.x, c.z), sp = S.speed(c) * mul * (calm ? STRIDE[c.sp](T) : 1) * (w > 0.3 && !DEF[c.sp].hover ? (c.sp === 'water' ? 1.2 : 0.55) : 1) * (S.nav.path[cellOf(c.x, c.z)] ? 1.18 : 1);
  const ax = Math.sin(a) * sp, az = Math.cos(a) * sp; const grip = damp(calm && c.sp === 'water' ? 4 : calm && DEF[c.sp].hover ? 3.6 : 8, dt); c.vx += (ax - c.vx) * grip; c.vz += (az - c.vz) * grip;
  move(S, c, dt); c.yaw += angDiff(c.yaw, a) * damp(10, dt);
  // Unreachable: give up politely instead of walking on the spot.
  if (c.path.length && c.pi >= c.path.length && d < 2.2 && c.repath < 1) return true;
  return false;
}
function move(S: Sim, c: Creature, dt: number) {
  const nx = c.x + c.vx * dt, nz = c.z + c.vz * dt, stuck = !S.nav.walkable(c.x, c.z);
  if (stuck || S.nav.walkable(nx, nz) || S.nav.hop(nx, nz)) { c.x = nx; c.z = nz; } else if (S.nav.walkable(nx, c.z)) c.x = nx; else if (S.nav.walkable(c.x, nz)) c.z = nz;
}
export function halt(c: Creature, dt: number) { const k = damp(12, dt); c.vx -= c.vx * k; c.vz -= c.vz * k; }
export const face = (c: Creature, x: number, z: number, dt: number) => { c.yaw += angDiff(c.yaw, Math.atan2(x - c.x, z - c.z)) * damp(8, dt); };
export function setAnim(c: Creature, a: string, f = 'neutral') { if (c.anim !== a) { c.anim = a; c.animT = 0; } c.face = f; }
export const act = (c: Creature, k: ActKind, dur: number, o: Partial<Act> = {}) => { c.act = { k, t: 0, dur, ...o }; c.path = []; };
const idle = (S: Sim, c: Creature, d = 1) => act(c, 'idle', d + S.rng.next() * d);

const free = (o: Creature) => o.st === 'free' && !o.busy && o.alt < 0.1 && ['idle', 'wander', 'sit', 'inspect', 'tidy'].includes(o.act.k);
const moodFace = (c: Creature) => (c.grief > 0 ? 'sad' : c.mood > 82 ? 'happy' : c.mood < 32 ? 'sad' : 'neutral');

/* ---------- the tick ---------- */
export function updateCreature(S: Sim, c: Creature, dt: number) {
  const s = S.s, D = DEF[c.sp];
  c.animT += dt; c.act.t += dt; c.petCd -= dt; c.petMood = Math.max(0, c.petMood - dt * 0.05); c.hurtT = Math.max(0, c.hurtT - dt); c.cd -= dt; c.healCd -= dt;
  c.stun = Math.max(0, c.stun - dt); c.root = Math.max(0, c.root - dt); c.hidden = Math.max(0, c.hidden - dt); c.shield = Math.max(0, c.shield - dt); c.suppressed = Math.max(0, c.suppressed - dt);
  if (c.emoteT > 0 && (c.emoteT -= dt) <= 0) c.emote = '';
  const inW = waterDepth(c.x, c.z) > 0.2; c.wet = clamp(c.wet + (inW ? dt * 2 : S.raining ? dt * 0.2 : -dt * 0.12));
  c.dissolve += ((c.hidden > 0 ? 0.55 : 0) - c.dissolve) * damp(3, dt);
  if (c.st === 'held') { c.alt = 0; setAnim(c, 'caged', (s.time * 0.1 + c.id) % 3 < 1 ? 'sad' : 'sleepy'); c.mood = Math.max(10, c.mood - dt * 0.02); return; }
  if (c.st === 'caged') { setAnim(c, 'caged', 'scared'); return; }
  if (c.st === 'down') { halt(c, dt); setAnim(c, 'down', 'dizzy'); c.downT += dt; if (c.downT > 30 && !s.cages.some((g) => g.who === c.id) && !s.humans.some((h) => h.st !== 'guard' && h.st !== 'flee' && dist2(h.x, h.z, c.x, c.z) < 9)) { c.st = 'free'; c.hp = S.maxHp(c) * 0.3; idle(S, c); S.fx('revive', c.x, c.z, { c: D.color }); } return; }
  if (c.st === 'wild') { wildTick(S, c, dt); return; }

  // Mood drifts towards how life actually is.
  const best = friendsOf(S, c, 58), missing = best.some((o) => o.st === 'held'), housed = S.capacity >= S.home.length && s.buildings.some((b) => b.k === 'shelter' && b.built >= 1);
  const want = clamp(46 + (housed ? 10 : 0) + Math.min(16, (S.charm() / Math.max(1, S.home.length)) * 1.6) + (c.fed ? 6 : -14) + Math.min(14, best.length * 7) + c.petMood - (missing ? 30 : 0) - (c.hp < S.maxHp(c) * 0.4 ? 8 : 0), 4, 100);
  c.mood += (want - c.mood) * dt * 0.012;
  c.grief = missing ? Math.max(c.grief, 1) : Math.max(0, c.grief - dt * 0.05);
  if (s.phase !== 'night' || s.raid.peaceful) { c.hp = Math.min(S.maxHp(c), c.hp + S.maxHp(c) * dt * (c.act.k === 'sleep' || c.act.k === 'bathe' ? 0.012 : 0.004)); }

  if (c.alt < 0 && c.act.k !== 'burrow') c.alt = Math.min(0, c.alt + dt * 6);
  if (c.stun > 0) { halt(c, dt); setAnim(c, 'hurt', 'dizzy'); return; }
  // Out on a rescue and badly hurt: turn back while there is still time.
  if (c.busy === 'rescue' && c.act.k === 'rescue' && c.hp < S.maxHp(c) * 0.3) { S.say(c, 'sweat'); act(c, 'home', 90); }
  // Danger outranks everything except a deliberate order.
  if (c.order && orderTick(S, c, dt)) { separate(S, c, dt); return; } if (c.anim === 'cast' && c.animT < 0.6) { halt(c, dt); return; }
  if (c.busy !== 'explore' && fightTick(S, c, dt)) { separate(S, c, dt); return; }
  run(S, c, dt);
  separate(S, c, dt);
}

function separate(S: Sim, c: Creature, dt: number) {
  if (c.alt > 0.2 || c.alt < -0.5) return; const ra = 0.5 + DEF[c.sp].mass * 0.13; const close = ['cuddle', 'cozy', 'warm', 'comfort', 'sleep', 'partner'].includes(c.act.k);
  for (const o of S.s.creatures) { if (o === c || o.alt > 0.2 || o.st === 'held' || o.st === 'caged') continue; const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz), r = (ra + 0.5 + DEF[o.sp].mass * 0.13) * (close ? 0.86 : 1); if (d < r && d > 1e-3) { const p = ((r - d) / d) * dt * 3.2 * (DEF[o.sp].mass / (DEF[o.sp].mass + DEF[c.sp].mass)) * 2; const nx = c.x + dx * p, nz = c.z + dz * p; if (S.nav.walkable(nx, nz)) { c.x = nx; c.z = nz; } } }
  const hr = Math.hypot(c.x, c.z); if (hr < 2.5 && hr > 0.01) { c.x += (c.x / hr) * dt * 3; c.z += (c.z / hr) * dt * 3; }
}

/* ---------- places ---------- */
export function around(S: Sim, x: number, z: number, r0: number, r1: number): { x: number; z: number } {
  for (let i = 0; i < 14; i++) { const a = S.rng.next() * TAU, r = S.rng.range(r0, r1), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (S.nav.walkable(px, pz) && waterDepth(px, pz) < 0.2) return { x: px, z: pz }; }
  const c = S.nav.nearest(x, z); return c === null ? { x: 0, z: 4 } : { x: cellX(c), z: cellZ(c) };
}
export const decorNear = (S: Sim, k: string, x: number, z: number) => S.s.decor.filter((d) => d.k === k).map((d) => ({ x: d.cx * 2 + 1 - HALF, z: d.cz * 2 + 1 - HALF, id: d.id })).sort((a, b) => dist2(a.x, a.z, x, z) - dist2(b.x, b.z, x, z))[0];
function bank(S: Sim) { const p = streamLine.filter(([, v]) => v > -22 && v < 26); const [u, v] = S.rng.pick(p), [x, z] = toXZ(u - 3.4, v); return S.nav.walkable(x, z) ? { x, z } : around(S, x, z, 0, 3); }
function dry(S: Sim, c: Creature) {
  const m = decorNear(S, 'mushroom', c.x, c.z); if (m) return { x: m.x + 0.75, z: m.z + 0.75 };
  const sh = S.s.buildings.find((b) => b.k === 'shelter' && b.built >= 1); if (sh) return S.spotBy(sh, 0);
  const t = getValley().trees.filter((_, i) => !S.s.cleared.includes(i)).sort((a, b) => dist2(a.x, a.z, c.x, c.z) - dist2(b.x, b.z, c.x, c.z))[0]; return { x: t.x + 0.9, z: t.z + 0.9 };
}

/* ---------- choosing ---------- */
function choose(S: Sim, c: Creature) {
  const s = S.s, r = S.rng, D = DEF[c.sp], T = D.traits, calm = s.phase === 'dawn' || s.phase === 'dusk' || (s.phase === 'night' && s.raid.peaceful);
  c.carry = null;
  if (c.busy === 'explore' && c.poi) return act(c, 'explore', 200, { stage: 0 });
  if (s.phase === 'night' && s.raid.peaceful && s.t > 6) return bedtime(S, c);
  if (S.underAttack || (s.phase === 'dusk' && !s.raid.peaceful)) { const p = postOf(S, c); if (dist2(c.x, c.z, p.x, p.z) > 1.2) return act(c, 'goto', 12, { x: p.x, z: p.z, n: 2 }); return act(c, 'idle', 2, { tag: 'guard' }); }
  if (s.phase === 'dawn' && s.bags.length && r.chance(0.8)) { const b = s.bags.find((q) => !s.creatures.some((o) => o.act.k === 'collect' && o.act.id === q.id)); if (b) return act(c, 'collect', 20, { id: b.id }); }

  const worker = c.job !== null && S.building(c.job)?.built === 1;
  const open = (b: Building) => b.built < 1 && s.creatures.filter((o) => o.act.k === 'build' && o.act.id === b.id).length < (BUILDS[b.k].size > 1 ? 3 : b.ring ? 1 : 2), site = s.buildings.find((b) => !b.ring && open(b)) ?? s.buildings.find(open);
  if (site && (!worker || c.sp === 'earth') && s.phase !== 'night') return act(c, 'build', 40, { id: site.id });
  if (S.raining && c.sp === 'fire' && c.act.k !== 'hide' && r.chance(0.8)) { const p = dry(S, c); return act(c, 'hide', 14 + r.next() * 10, p); }
  const out = worker ? YIELD[S.building(c.job!)!.k] : undefined, stocked = !!out && out[1] > 0 && S.full(out[0]);
  const wantsBreak = c.act.k === 'work' || c.act.k === 'carry' || c.act.k === 'build';
  if (!calm && !(wantsBreak && r.chance(stocked ? 0.75 : 0.62)) && c.act.k !== 'idle' ? true : !calm && r.chance(0.5)) {
    if (worker && !stocked) return act(c, 'work', 24 + r.next() * 12, { id: c.job! });
    const n = pickNode(S, c); if (n >= 0) return act(c, 'gather', 40, { id: n, stage: 0 });
  }

  // Time off. This is where they become somebody.
  const o: [() => void, number][] = [];
  const near = s.creatures.filter((q) => q !== c && free(q) && dist2(q.x, q.z, c.x, c.z) < 18);
  const pal = near.length ? r.weighted(near.map((q) => [q, 1 + S.bond(c.id, q.id) * 0.09] as const)) : null;
  const joker = c.traits.includes('joker') ? 1.8 : 1, cling = c.traits.includes('clingy') ? 1.7 : 1;
  if (pal) {
    const soc = T.social * cling * (c.traits.includes('timid') ? 0.7 : 1), b = S.bond(c.id, pal.id), duo = (k: ActKind, dur: number) => () => startDuo(S, c, pal, k, dur);
    o.push([duo('greet', 9), soc * (b < 12 ? 2 : 0.6)], [duo('chase', 13), T.play * (c.mood > 45 ? 1.3 : 0.2)], [duo('cuddle', 14), soc * (b >= 30 ? 1.6 : 0.1) * (c.sp === 'fire' ? 1.7 : 1)], [duo('share', 11), soc * (s.res.berry > 5 ? 0.9 : 0)], [duo('watch', 17), 0.8 * (b >= 12 ? 1.2 : 0.4) * (calm ? 2 : 1)]);
    if (c.sp === 'water') o.push([duo('splash', 8), 1.7 * joker]);
    if (s.ball) o.push([duo('ball', 16), T.play * 2.2]);
  } else if (s.ball && r.chance(0.5)) o.push([() => act(c, 'ball', 9, { stage: 0 }), T.play * 1.2]);
  const sad = near.find((q) => q.grief > 0 && S.bond(c.id, q.id) > 12); if (sad) o.push([() => startDuo(S, c, sad, 'comfort', 12), 6]);
  if (c.grief > 0) o.push([() => act(c, 'mourn', 15, mournSpot(S)), 5]);
  o.push([() => act(c, 'wander', 14, around(S, c.x * 0.7, c.z * 0.7, 3, 9)), 1], [() => act(c, 'sit', 7 + r.next() * 5), 0.8 + (c.traits.includes('dreamy') ? 1.2 : 0)]);
  const flowers = decorNear(S, 'flowers', c.x, c.z), garden = s.buildings.find((b) => b.k === 'garden' && b.built >= 1), pond = s.buildings.find((b) => b.k === 'pond' && b.built >= 1), roof = s.buildings.filter((b) => (b.k === 'shelter' || b.k === 'workshop') && b.built >= 1 && !s.creatures.some((q) => q.act.k === 'roof' && q.act.id === b.id));
  const asleep = s.creatures.find((q) => q !== c && q.st === 'free' && (q.act.k === 'sleep' || q.act.k === 'flowernap') && dist2(q.x, q.z, c.x, c.z) < 24);
  if (asleep && c.sp === 'fire') o.push([() => act(c, 'cozy', 18, { who: asleep.id }), 4]);
  if (S.raining && c.sp === 'water') o.push([() => act(c, 'puddle', 12, around(S, c.x, c.z, 1, 5)), 7]);
  if (c.sp === 'water') o.push([() => act(c, 'bathe', 14, pond ? S.bPos(pond) : bank(S)), 1.6]);
  if (c.sp === 'earth') { const hurt = s.buildings.filter((b) => b.built >= 1 && b.hp < S.bMax(b) * 0.98); if (hurt.length) o.push([() => act(c, 'repair', 30, { id: r.pick(hurt).id }), 7]); const cairn = decorNear(S, 'cairn', c.x, c.z); if (cairn) o.push([() => act(c, 'tidy', 9, { x: cairn.x + 1, z: cairn.z + 0.6 }), 2]); }
  if (c.sp === 'wind') o.push([() => act(c, 'leaves', 12, around(S, c.x, c.z, 4, 12)), 2.2 * joker]);
  if (c.sp === 'nature') { const p = flowers ?? (garden ? S.bPos(garden) : null); o.push([() => act(c, 'flowernap', 20 + r.next() * 12, p ? { x: p.x, z: p.z } : around(S, c.x, c.z, 1, 6)), 2.6]); }
  if (c.sp === 'storm' && roof.length) o.push([() => act(c, 'roof', 24 + r.next() * 14, { id: r.pick(roof).id, stage: 0 }), S.raining ? 6 : 3]);
  if (c.sp === 'fog') { const h = s.buildings.filter((b) => b.built >= 1 && BUILDS[b.k].size > 1 && b.k !== 'pond' && b.k !== 'garden'); const w = S.home.find((q) => q !== c && q.st === 'free'); if (h.length) o.push([() => { const b = r.pick(h); act(c, 'lurk', 16, { ...S.spotBy(b, 2.4), who: w?.id }); }, 3]); }
  if (c.traits.includes('curious') || c.sp === 'fire') o.push([() => { const d = s.decor.length && r.chance(0.6) ? r.pick(s.decor) : null; act(c, 'inspect', 9, d ? { x: d.cx * 2 + 2.1 - HALF, z: d.cz * 2 + 1.6 - HALF } : around(S, 0, 0, 3.2, 4)); }, 1.1]);
  habits(S, c, calm, o);
  r.weighted(o)();
}
const mournSpot = (S: Sim) => { const a = Math.atan2(OUTPOST[1], OUTPOST[0]), r = Math.min(S.light * 0.7, 11); return around(S, Math.cos(a) * r, Math.sin(a) * r, 0, 2); };

function bedtime(S: Sim, c: Creature) {
  const s = S.s, r = S.rng, magma = s.creatures.find((q) => q.sp === 'magma' && q.st === 'free' && q !== c);
  if (s.t < 20 && (c.traits.includes('nightowl') || s.aurora) && r.chance(0.7)) return act(c, 'sit', 9, { tag: 'stars' });
  if (c.sp === 'storm') { const b = s.buildings.find((q) => q.k === 'shelter' && q.built >= 1); if (b && !s.creatures.some((q) => q.act.k === 'roof')) return act(c, 'roof', 60, { id: b.id, stage: 0, tag: 'sleep' }); }
  if (magma && DEF[c.sp].mass < 1.6 && c.sp !== 'water') return act(c, 'warm', 70, { who: magma.id });
  const f = friendsOf(S, c, 30).find((q) => q.act.k === 'sleep'); if (f) return act(c, 'cozy', 70, { who: f.id });
  const b = s.buildings.filter((q) => q.k === 'shelter' && q.built >= 1), i = S.home.indexOf(c), p = b.length ? S.spotBy(b[i % b.length], i * 0.7) : around(S, 0, 0, 3.2, 5);
  act(c, 'sleep', 70, p);
}
function pickNode(S: Sim, c: Creature) {
  const V = getValley().nodes, s = S.s; let best = -1, bs = -1e9;
  V.forEach((n, i) => { if (s.nodes[i] < 1 || S.full(n.res) || Math.hypot(n.x, n.z) > S.light + 7) return; const q = c.gather === 'any' ? 26 - s.res[n.res] * (n.res === 'berry' ? 0.7 : 0.35) : n.res === c.gather ? 90 : -40; const busy = s.creatures.filter((o) => o !== c && o.act.k === 'gather' && o.act.id === i).length; const v = q - dist2(n.x, n.z, 0, 0) * 0.7 - busy * 14; if (v > bs) { bs = v; best = i; } });
  return best;
}
export function postOf(S: Sim, c: Creature) {
  if (c.post) return c.post;
  // Default ring, facing whichever way the scouts say they are coming.
  const s = S.s, list = S.home.filter((q) => !q.post && q.st === 'free' && !q.busy), i = Math.max(0, list.indexOf(c)), d = s.raid.dirs[i % Math.max(1, s.raid.dirs.length)] ?? 'west';
  const [dx, dz] = d === 'west' ? toXZ(-1, 0) : d === 'east' ? toXZ(1, 0) : toXZ(0, -1), a = Math.atan2(dz, dx) + (((i * 0.62) % 1.9) - 0.95) * 0.9, r = 5.2 + (DEF[c.sp].range < 8 ? 1.6 : 0);
  return { x: Math.cos(a) * r, z: Math.sin(a) * r };
}
function startDuo(S: Sim, a: Creature, b: Creature, k: ActKind, dur: number) { act(a, k, dur, { who: b.id, stage: 0, n: 0 }); act(b, 'partner', dur + 3, { who: a.id, tag: k }); }

/* ---------- doing ---------- */
function run(S: Sim, c: Creature, dt: number) {
  const s = S.s, q = c.act, r = S.rng, mf = moodFace(c);
  c.look = null;
  if (q.t > q.dur && !['explore', 'rescue', 'home', 'gather', 'carry', 'build', 'work', 'intro'].includes(q.k)) return endAct(S, c);
  switch (q.k) {
    case 'idle': halt(c, dt); setAnim(c, 'idle', mf); if (q.tag === 'guard') { const h = nearestThreatDir(S, c); face(c, h.x, h.z, dt); setAnim(c, 'idle', 'focus'); } return;
    case 'goto': setAnim(c, 'idle', mf); if (go(S, c, q.x!, q.z!, q.n === 2 ? 1 : 1.12, dt)) { if (q.n) act(c, 'idle', 2, { tag: 'guard' }); else act(c, 'sit', 6); } return;
    case 'wander': setAnim(c, 'idle', mf); if (go(S, c, q.x!, q.z!, 0.55, dt)) idle(S, c, 2); return;
    case 'sit': halt(c, dt); setAnim(c, 'sit', q.tag === 'stars' ? 'happy' : mf); if (q.tag === 'stars') c.look = { x: c.x - 9, z: c.z - 9 }; return;
    case 'sleep': if (q.x !== undefined && q.stage !== 1) { setAnim(c, 'idle', 'sleepy'); if (go(S, c, q.x, q.z!, 0.6, dt, 0.7) || q.t > 14) q.stage = 1; return; } halt(c, dt); setAnim(c, 'sleep', 'sleep'); zz(S, c); return;
    case 'horn': { halt(c, dt); const h = nearestThreatDir(S, c); face(c, h.x, h.z, dt); setAnim(c, 'alert', c.traits.includes('timid') ? 'scared' : 'shock'); if (q.t < 0.1) S.say(c, 'alert', 1.6); return; }
    case 'cheer': halt(c, dt); setAnim(c, 'cheer', 'joy'); if (q.t < dt * 1.5) S.sound('chirp', c.x, c.z, c.id); return;
    case 'pet': halt(c, dt); setAnim(c, q.t < 1.6 ? 'pet' : 'love', c.sp === 'storm' && q.t < 0.8 ? 'smug' : 'love'); return;
    case 'mourn': if (!q.stage) { setAnim(c, 'idle', 'sad'); if (go(S, c, q.x!, q.z!, 0.5, dt, 0.8)) q.stage = 1; return; } halt(c, dt); face(c, OUTPOST[0], OUTPOST[1], dt); setAnim(c, 'grieve', 'sad'); if (r.chance(dt * 0.2)) S.say(c, 'tear', 2); return;
    case 'hide': if (!q.stage) { setAnim(c, 'idle', 'scared'); if (go(S, c, q.x!, q.z!, 1.35, dt)) q.stage = 1; return; } halt(c, dt); setAnim(c, 'huddle', S.raining ? 'scared' : 'happy'); if (!S.raining && q.t > 3) endAct(S, c); return;
    case 'puddle': if (!q.stage) { setAnim(c, 'idle', 'happy'); if (go(S, c, q.x!, q.z!, 1, dt)) q.stage = 1; return; } halt(c, dt); setAnim(c, 'hop', 'joy'); if (tick(q, dt, 0.53)) { S.fx('splash', c.x, c.z, { n: 9 }); S.sound('splash', c.x, c.z); } return;
    case 'bathe': { if (!q.stage) { setAnim(c, 'idle', 'happy'); if (go(S, c, q.x!, q.z!, 0.8, dt, 0.8)) q.stage = 1; return; } halt(c, dt); setAnim(c, 'float', 'love'); if (tick(q, dt, 1.8)) S.fx('ripple', c.x, c.z); return; }
    case 'inspect': case 'tidy': if (!q.stage) { setAnim(c, 'idle', mf); if (go(S, c, q.x!, q.z!, 0.6, dt, 0.7)) { q.stage = 1; q.t = 0; q.dur = 5; if (q.k === 'inspect') S.say(c, 'question'); } return; } halt(c, dt); setAnim(c, q.k === 'tidy' ? 'polish' : 'inspect', q.k === 'tidy' ? 'smug' : 'neutral'); return;
    case 'leaves': if (tick(q, dt, 0.5)) S.fx('leaves', c.x, c.z, { n: 4 }); setAnim(c, 'idle', 'smug'); if (go(S, c, q.x!, q.z!, 1.05, dt)) { if ((q.stage = (q.stage ?? 0) + 1) > 2) { setAnim(c, 'spin', 'joy'); S.fx('leaves', c.x, c.z, { n: 16 }); act(c, 'cheer', 1.6); } else { const p = around(S, c.x, c.z, 3, 7); q.x = p.x; q.z = p.z; } } return;
    case 'flowernap': if (!q.stage) { setAnim(c, 'idle', 'sleepy'); if (go(S, c, q.x!, q.z!, 0.5, dt, 0.7)) { q.stage = 1; if (r.chance(0.3)) remember(S, c, r.pick(['Fell asleep in the flowers.', 'Slept through most of the afternoon.', 'Fell asleep mid-step.'])); } return; } halt(c, dt); setAnim(c, 'sleep', 'sleep'); zz(S, c); return;
    case 'roof': {
      const b = S.building(q.id!); if (!b) return endAct(S, c); const p = S.bPos(b), H = b.k === 'shelter' ? [2.05, 2.5, 2.9][b.lvl - 1] : 2.4;
      if (!q.stage) { setAnim(c, 'idle', mf); const sp = S.spotBy(b, 0); if (go(S, c, sp.x, sp.z, 0.7, dt, 0.8)) { q.stage = 1; q.n = 0; setAnim(c, 'hop', 'focus'); } return; }
      c.vx = c.vz = 0; const k = damp(6, dt); c.x += (p.x + 0.25 - c.x) * k; c.z += (p.z + 0.35 - c.z) * k; c.alt += (H - c.alt) * k; if (q.tag === 'sleep' && q.t > 10) { setAnim(c, 'sleep', 'sleep'); zz(S, c); return; }
      setAnim(c, c.mood < 40 ? 'grumble' : 'sit', c.mood > 70 ? 'sleepy' : 'neutral'); c.look = { x: c.x - 8, z: c.z - 7 }; if (r.chance(dt * 0.12)) { S.say(c, 'cloud', 3); if (r.chance(0.3)) S.fx('spark', c.x, c.z, { y: c.alt + 1.6 }); } return;
    }
    case 'lurk': { if (!q.stage) { setAnim(c, 'idle', 'neutral'); if (go(S, c, q.x!, q.z!, 0.8, dt, 0.7)) q.stage = 1; return; } halt(c, dt); const w = q.who !== undefined ? S.creature(q.who) : null; if (w) { face(c, w.x, w.z, dt); if (dist2(w.x, w.z, c.x, c.z) < 2.6 && S.bond(w.id, c.id) < 30) { act(c, 'startle', 3); return; } } setAnim(c, 'peek', 'neutral'); return; }
    case 'startle': { setAnim(c, 'idle', 'scared'); if (!q.stage) { S.say(c, 'alert', 1); const p = around(S, c.x * 1.25, c.z * 1.25, 3, 6); q.x = p.x; q.z = p.z; q.stage = 1; } go(S, c, q.x!, q.z!, 1.5, dt); return; }
    case 'cozy': case 'warm': { const w = S.creature(q.who!); if (!w || w.st !== 'free') return endAct(S, c); const seat = (c.id % 5) * 1.25 + 0.4, rr = 0.7 + DEF[w.sp].mass * 0.2, x = w.x + Math.sin(w.yaw + seat) * rr, z = w.z + Math.cos(w.yaw + seat) * rr; if (dist2(c.x, c.z, x, z) > 0.8 && q.stage !== 1) { setAnim(c, 'idle', 'sleepy'); go(S, c, x, z, 0.7, dt, 0.5); return; } if (!q.stage) { q.stage = 1; addBond(S, c, w, 4); S.say(c, 'heart'); if (w.sp === 'magma' && r.chance(0.5)) remember(S, w, `Let ${c.name} sleep against it. Did not move all night.`); } halt(c, dt); face(c, w.x, w.z, dt); setAnim(c, 'sleep', 'sleep'); zz(S, c); return; }
    case 'collect': { const b = s.bags.find((g) => g.id === q.id); if (!b) return endAct(S, c); setAnim(c, 'idle', 'happy'); if (go(S, c, b.x, b.z, 1.1, dt, 0.8)) { for (const k in b.res) { S.gain(k as Res, b.res[k as Res]!, b.x, b.z); S.rep.loot[k as Res] = (S.rep.loot[k as Res] ?? 0) + b.res[k as Res]!; } s.bags = s.bags.filter((g) => g !== b); act(c, 'cheer', 1.2); S.sound('pickup', c.x, c.z); } return; }
    case 'work': return work(S, c, dt);
    case 'build': case 'repair': return build(S, c, dt);
    case 'gather': case 'carry': return gather(S, c, dt);
    case 'explore': return explore(S, c, dt);
    case 'rescue': return rescue(S, c, dt);
    case 'home': { c.busy = c.busy ?? null; setAnim(c, 'idle', mf); if (go(S, c, c.x * 0.02 + 3.5, 4.5, 1.1, dt, 3.2) || Math.hypot(c.x, c.z) < 8 || q.t > 90) { c.busy = null; c.poi = null; act(c, 'cheer', 2); } return; }
    case 'arrive': { setAnim(c, 'idle', 'happy'); if (!q.stage) { if (go(S, c, 3.2, 3.2, 0.7, dt, 1.2)) { q.stage = 1; q.t = 5; S.say(c, 'heart', 3); } } else { halt(c, dt); face(c, 0, 0, dt); setAnim(c, 'cheer', 'joy'); if (q.t > 9) endAct(S, c); } return; }
    case 'visit': { const w = q.who !== undefined ? S.creature(q.who) : null; if (c.st === 'free' && w) { setAnim(c, 'idle', 'happy'); if (go(S, c, w.x, w.z, 0.9, dt, 2.2)) { face(c, w.x, w.z, dt); setAnim(c, 'cheer', 'joy'); } } return; }
    case 'partner': return partner(S, c, dt);
    case 'intro': return intro(S, c, dt);
    default: if (!habit(S, c, dt)) duo(S, c, dt); return;
  }
}
export function endAct(S: Sim, c: Creature) { if (c.act.k === 'idle' || S.rng.chance(0.55)) choose(S, c); else idle(S, c, 0.8); }
export const tick = (q: Act, dt: number, every: number) => Math.floor(q.t / every) !== Math.floor((q.t - dt) / every);
const zz = (S: Sim, c: Creature) => { if (!c.emote && S.rng.chance(0.02)) S.say(c, 'zzz', 2.6); };
function nearestThreatDir(S: Sim, c: Creature) { const h = S.s.humans.filter((q) => q.st !== 'guard' && q.st !== 'gone').sort((a, b) => dist2(a.x, a.z, c.x, c.z) - dist2(b.x, b.z, c.x, c.z))[0]; if (h && dist2(h.x, h.z, c.x, c.z) < 30) return h; const d = S.s.raid.dirs[c.id % Math.max(1, S.s.raid.dirs.length)] ?? 'west', [x, z] = d === 'west' ? toXZ(-50, -5) : d === 'east' ? toXZ(50, 4) : toXZ(-10, -52); return { x, z }; }

const YIELD: Partial<Record<string, [Res, number]>> = { garden: ['berry', 2], stoneyard: ['stone', 2], pond: ['berry', 1], workshop: ['wood', 1], tower: ['wood', 0] };
function work(S: Sim, c: Creature, dt: number) {
  const q = c.act, b = S.building(q.id!), s = S.s; if (!b || b.built < 1 || c.job !== b.id) return endAct(S, c);
  if (b.k === 'tower') { const p = S.bPos(b); if (!q.stage) { setAnim(c, 'idle', 'focus'); const sp = S.spotBy(b, 0); if (go(S, c, sp.x, sp.z, 0.9, dt, 0.8)) q.stage = 1; return; } c.vx = c.vz = 0; const k = damp(6, dt); c.x += (p.x - c.x) * k; c.z += (p.z + 0.2 - c.z) * k; c.alt += (2.96 - c.alt) * k; setAnim(c, 'idle', 'focus'); c.yaw += Math.sin(q.t * 0.4) * dt * 0.5; S.xp(c, dt * 0.1); if (q.t > q.dur * 1.6) { if (S.rng.chance(0.3)) endAct(S, c); else q.t = 0; } return; }
  const slot = s.creatures.filter((o) => o.job === b.id).indexOf(c), p = S.spotBy(b, slot * 1.3);
  if (dist2(c.x, c.z, p.x, p.z) > 0.9) { setAnim(c, 'idle', 'neutral'); go(S, c, p.x, p.z, 0.85, dt); if (q.t > 16 && (q.stage ?? 0) < 1) endAct(S, c); return; }
  q.stage = 1; halt(c, dt); const o = S.bPos(b); face(c, o.x, o.z, dt); setAnim(c, b.k === 'garden' ? (c.sp === 'water' ? 'splash' : 'dig') : b.k === 'pond' ? 'splash' : 'work', c.mood > 70 ? 'happy' : 'focus'); if (c.anim === 'splash' && c.animT > 1.5) c.animT = 0;
  let rate = S.workRate(c, b.k as JobKind) * (0.55 + b.lvl * 0.45);
  if (b.k === 'garden') { if (s.buildings.some((w) => w.k === 'pond' && w.built >= 1 && dist2(S.bPos(w).x, S.bPos(w).z, o.x, o.z) < 13)) rate *= 1.3; if (S.has('nature')) rate *= 1.15; } if (b.k === 'stoneyard' && S.has('magma')) rate *= 1.2;
  if (tick(q, dt, b.k === 'garden' ? 1.5 : 0.667)) S.fx(b.k === 'garden' ? (c.sp === 'water' ? 'splash' : 'soil') : b.k === 'pond' ? 'splash' : b.k === 'workshop' ? 'spark' : 'chip', c.x + Math.sin(c.yaw) * 0.9, c.z + Math.cos(c.yaw) * 0.9, { n: 4 });
  b.out += (rate * dt) / 15; if (b.out >= 1) { b.out -= 1; const y = YIELD[b.k]; if (y && y[1]) S.gain(y[0], y[1], c.x, c.z); S.xp(c, 1.6); S.sound('work', c.x, c.z); }
  if (q.t > q.dur) endAct(S, c);
}
function build(S: Sim, c: Creature, dt: number) {
  const q = c.act, b = S.building(q.id!), fix = q.k === 'repair'; if (!b || (fix ? b.hp >= S.bMax(b) : b.built >= 1) || q.t > 60) return endAct(S, c);
  const p = S.spotBy(b, (c.id % 4) * 1.4); if (dist2(c.x, c.z, p.x, p.z) > 1.4 && q.stage !== 1) { setAnim(c, 'idle', 'neutral'); if (c.sp === 'earth') c.carry = 'stone'; if (go(S, c, p.x, p.z, 1, dt, 1.2)) q.stage = 1; return; }
  q.stage = 1; c.carry = null; halt(c, dt); const o = S.bPos(b); face(c, o.x, o.z, dt); setAnim(c, 'work', 'focus'); const w = S.workRate(c, 'build') * dt;
  if (tick(q, dt, 0.667)) { S.fx('chip', (c.x + o.x) / 2, (c.z + o.z) / 2, { n: 4 }); S.sound('hammer', c.x, c.z); }
  if (fix) { b.hp = Math.min(S.bMax(b), b.hp + w * 9 * (1 + S.spec(c, 'heal'))); if (b.hp >= S.bMax(b)) { S.say(c, 'note'); if (S.rng.chance(0.25)) remember(S, c, 'Fixed something. Nobody noticed.'); } }
  else { b.built = Math.min(1, b.built + w / BUILDS[b.k].work); b.hp = Math.max(b.hp, S.bMax(b) * (0.3 + 0.7 * b.built)); S.xp(c, dt * 0.35); if (b.built >= 1) { b.built = 1; S.fx('done', o.x, o.z, { r: BUILDS[b.k].size }); S.sound('done', o.x, o.z); S.emit({ e: 'ui', k: 'built', id: b.id }); for (const x of S.s.creatures) if (x.act.k === 'build' && x.act.id === b.id) { x.act = { k: 'cheer', t: 0, dur: 1.6 }; } } }
}
function gather(S: Sim, c: Creature, dt: number) {
  const q = c.act, s = S.s, V = getValley().nodes[q.id!];
  if (q.k === 'gather') {
    if (s.nodes[q.id!] < 1 && !q.stage) return endAct(S, c);
    if (!q.stage) { setAnim(c, 'idle', moodFace(c)); if (go(S, c, V.x, V.z, 1, dt, 1.5)) { q.stage = 1; q.t = 0; } else if (q.t > 25) endAct(S, c); return; }
    halt(c, dt); face(c, V.x, V.z, dt); setAnim(c, V.res === 'berry' ? 'dig' : 'work', 'focus'); if (tick(q, dt, 0.667)) { S.fx(V.res === 'stone' ? 'chip' : V.res === 'wood' ? 'chipwood' : 'leaves', V.x, V.z, { n: 3 }); S.sound(V.res === 'stone' ? 'hammer' : 'work', c.x, c.z); }
    q.n = (q.n ?? 0) + S.workRate(c, 'gather') * dt; if (q.n > 5.4) { const n = Math.min(s.nodes[q.id!], c.sp === 'wind' ? 5 : 4); s.nodes[q.id!] -= n; act(c, 'carry', 40, { res: V.res, n }); c.carry = V.res; }
    return;
  }
  setAnim(c, 'idle', c.mood > 60 ? 'happy' : 'neutral'); const a = Math.atan2(c.z, c.x); if (go(S, c, Math.cos(a) * 3.1, Math.sin(a) * 3.1, 0.88, dt, 0.8) || q.t > 40) { S.gain(q.res!, q.n!, c.x, c.z); S.sound('pickup', c.x, c.z); c.carry = null; S.xp(c, 1.8); endAct(S, c); }
}
function explore(S: Sim, c: Creature, dt: number) {
  const q = c.act, p = POIS.find((o) => o.id === c.poi); if (!p) { c.busy = null; return idle(S, c); }
  if (!q.stage) { setAnim(c, 'idle', 'happy'); if (go(S, c, p.x, p.z, c.sp === 'wind' ? 1.35 : 1.05, dt, 2.2) || q.t > 80) { q.stage = 1; q.n = q.t + (c.sp === 'wind' ? 4 : 8); S.say(c, 'question', 3); } return; }
  if (q.stage === 1) {
    halt(c, dt); face(c, p.x, p.z, dt); setAnim(c, Math.floor(q.t / 2) % 2 ? 'inspect' : 'dig', 'shock'); if (q.t < q.n!) return;
    const first = !S.s.found.includes(p.id); if (first) S.s.found.push(p.id); const m = first ? 1 : 0.35; for (const k in p.loot) S.gain(k as Res, Math.ceil(p.loot[k as Res]! * m), c.x + 0.4, c.z);
    S.fx('discover', p.x, p.z); S.sound('discover'); S.xp(c, first ? 34 : 12); if (first) { S.toast(`${p.name}. ${p.found}`, { k: 'poi', who: c.id }); remember(S, c, `Found the ${p.name.toLowerCase()}.`); } S.say(c, 'spark', 2.5); act(c, 'home', 90);
  }
}
function rescue(S: Sim, c: Creature, dt: number) {
  const q = c.act, s = S.s, party = S.home.filter((o) => o.act.k === 'rescue' && o.party === c.party && o.st === 'free'), i = party.indexOf(c), [rx, rz] = [OUTPOST[0] - 9 + (i % 2) * 1.8, OUTPOST[1] + 8 + i * 1.3];
  if (!s.creatures.some((o) => o.st === 'held') && (q.stage ?? 0) < 3) return act(c, 'home', 90);
  if (!q.stage) { setAnim(c, 'idle', 'focus'); if (go(S, c, rx, rz, 1.05, dt, 1.3)) { halt(c, dt); setAnim(c, 'alert', 'focus'); if (party.every((o) => dist2(o.x, o.z, rx, rz) < 7) || q.t > 40) for (const o of party) { o.act.stage = 1; o.act.t = 0; } } return; }
  if (q.stage === 1) { if (c.hp < S.maxHp(c) * 0.32 || (party.length === 1 && c.hp < S.maxHp(c) * 0.55 && s.humans.filter((h) => h.st === 'guard').length > 1)) { S.say(c, 'sweat'); return act(c, 'home', 90); } if (s.humans.some((h) => h.st === 'guard')) { setAnim(c, 'idle', 'angry'); go(S, c, OUTPOST[0], OUTPOST[1], 1, dt, 4); return; } q.stage = 2; q.t = 0; return; }
  setAnim(c, 'idle', 'focus'); if (go(S, c, OUTPOST[0], OUTPOST[1], 1, dt, 3.6)) { halt(c, dt); setAnim(c, 'work', 'focus'); q.n = (q.n ?? 0) + dt; if (tick(q, dt, 0.667)) { S.fx('spark', OUTPOST[0], OUTPOST[1], { y: 1.4 }); S.sound('hammer', c.x, c.z); } if (q.n > 2.6) releaseHeld(S); }
}

/* ---------- scenes for two ---------- */
function partner(S: Sim, c: Creature, dt: number) { const w = S.creature(c.act.who!); if (!w || w.act.who !== c.id || w.st !== 'free' || w.act.k === 'partner') return idle(S, c, 0.6); if (!(w.act.stage ?? 0)) { halt(c, dt); if (dist2(c.x, c.z, w.x, w.z) < 6) { face(c, w.x, w.z, dt); c.look = w; } setAnim(c, 'idle', moodFace(c)); } }
function duo(S: Sim, a: Creature, dt: number) {
  const q = a.act, r = S.rng, b = q.who !== undefined ? S.creature(q.who) : undefined;
  if (q.k === 'ball' && !b) return solitaireBall(S, a, dt);
  if (!b || b.st !== 'free' || b.act.k !== 'partner' || b.act.who !== a.id) return idle(S, a, 0.5);
  const st = q.stage ?? 0, need = 1.35 + (DEF[a.sp].mass + DEF[b.sp].mass) * 0.12;
  const end = (n: number) => { addBond(S, a, b, n); a.mood = Math.min(100, a.mood + 2); b.mood = Math.min(100, b.mood + 2); idle(S, a, 1); idle(S, b, 1.4); };
  if (st === 0) { setAnim(a, 'idle', q.k === 'splash' ? 'smug' : 'happy'); if (q.k === 'watch') { const p = q.x === undefined ? (() => { const l = decorNear(S, 'bench', a.x, a.z), g = l ? { x: l.x, z: l.z } : bank(S); q.x = g.x; q.z = g.z; return g; })() : { x: q.x, z: q.z! }; const A = go(S, a, p.x - 0.5, p.z + 0.5, 0.75, dt, 0.7), B = go(S, b, p.x + 0.6, p.z - 0.6, 0.75, dt, 0.7); setAnim(b, 'idle', 'happy'); if ((A && B) || q.t > 11) { q.stage = 1; q.t = 0; } return; } if (go(S, a, b.x, b.z, q.k === 'comfort' ? 0.8 : 0.95, dt, need) || q.t > 8) { q.stage = 1; q.t = 0; } return; }
  halt(a, dt); if (q.k !== 'chase' && q.k !== 'ball') { halt(b, dt); face(a, b.x, b.z, dt); face(b, a.x, a.z, dt); }
  switch (q.k) {
    case 'greet': setAnim(a, 'wave', 'happy'); setAnim(b, q.t > 0.7 ? 'hop' : 'idle', 'happy'); if (q.t < dt * 1.5) S.sound('chirp', a.x, a.z, a.id); if (q.t > 2.2) { S.say(b, 'note'); end(2.4); } return;
    case 'splash': {
      if (q.t < 0.95) { setAnim(a, 'splash', 'joy'); if (tick(q, dt, 0.48) && !q.n) { q.n = 1; S.fx('splash', b.x, b.z, { n: 16, x2: a.x, z2: a.z }); S.sound('splash', b.x, b.z); b.wet = 1; if (b.sp === 'fire' || b.sp === 'magma') { S.fx('steam', b.x, b.z, { n: 10 }); S.sound('hiss', b.x, b.z); } } return; }
      const likes = b.sp === 'water' || b.traits.includes('joker') || b.traits.includes('gentle') || S.bond(a.id, b.id) > 40; setAnim(a, 'cheer', 'joy'); setAnim(b, q.t < 2.6 ? 'shake' : likes ? 'cheer' : 'grumble', q.t < 1.5 ? 'shock' : likes ? 'joy' : 'angry'); if (tick(q, dt, 1.6)) { S.fx('splash', b.x, b.z, { n: 6 }); S.say(b, likes ? 'note' : 'anger'); } if (q.t > 4) { if (r.chance(0.12)) remember(S, b, `Splashed by ${a.name}. Again.`); if (likes && r.chance(0.5)) { addBond(S, a, b, 3); startDuo(S, b, a, 'chase', 12); } else end(3); } return;
    }
    case 'chase': {
      const lead = q.t < 5 ? a : b, tail = lead === a ? b : a; if (q.x === undefined || dist2(lead.x, lead.z, q.x, q.z!) < 1.2 || tick(q, dt, 2.4)) { const p = around(S, lead.x * 0.86, lead.z * 0.86, 3, 6.5); q.x = p.x; q.z = p.z; }
      setAnim(lead, 'idle', 'joy'); setAnim(tail, 'idle', 'happy'); go(S, lead, q.x!, q.z!, 1.2, dt); if (go(S, tail, lead.x, lead.z, 1.16, dt, need)) { if (q.t > 2 && !lead.emote) S.say(lead, 'note', 1); setAnim(tail, 'hop', 'joy'); } if (q.t > 10) { S.sound('chirp', a.x, a.z, a.id); setAnim(a, 'cheer', 'joy'); end(4.4); } return;
    }
    case 'cuddle': case 'comfort': { const com = q.k === 'comfort'; const d = dist2(a.x, a.z, b.x, b.z); if (d > need * 0.74) { a.x += ((b.x - a.x) / d) * dt * 0.7; a.z += ((b.z - a.z) / d) * dt * 0.7; } setAnim(a, q.t < 1 ? 'pet' : 'sit', com ? 'happy' : 'love'); setAnim(b, com ? 'grieve' : 'sit', com ? 'sad' : 'love'); if (q.t > 1 && q.t - dt <= 1) { S.say(a, 'heart', 2.4); if (!com) S.say(b, 'heart', 2.4); S.sound('coo', a.x, a.z, a.id); } if (q.t > (com ? 6 : 8)) { if (com) { b.mood = Math.min(100, b.mood + 9); if (r.chance(0.6)) remember(S, b, `${a.name} came and sat with me.`); } end(com ? 7 : 5); } return; }
    case 'share': if (q.t < 0.8) { a.carry = 'berry'; setAnim(a, 'wave', 'happy'); setAnim(b, 'idle', 'shock'); return; } if (!q.n) { q.n = 1; a.carry = null; if (S.s.res.berry > 0) S.s.res.berry--; S.say(b, 'berry', 2); } setAnim(b, q.t < 3.2 ? 'eat' : 'cheer', 'joy'); setAnim(a, 'sit', 'happy'); if (q.t > 4.4) { b.mood = Math.min(100, b.mood + 5); end(5.4); } return;
    case 'watch': { const tx = a.x - 12, tz = a.z - 12; a.yaw += angDiff(a.yaw, Math.atan2(tx - a.x, tz - a.z)) * damp(5, dt); b.yaw += angDiff(b.yaw, Math.atan2(tx - b.x, tz - b.z)) * damp(5, dt); setAnim(a, 'sit', 'happy'); setAnim(b, 'sit', q.t > 5 ? 'sleepy' : 'happy'); if (q.t > 11) end(3.6); return; }
    case 'ball': { const B = S.s.ball; if (!B) return end(1); const kicker = Math.floor(q.t / 2.6) % 2 ? b : a, other = kicker === a ? b : a; setAnim(kicker, 'idle', 'joy'); if (go(S, kicker, B.x, B.z, 1.15, dt, 1.0) && B.y < floorAt(B.x, B.z) + 1.1 && !(q.n! > q.t)) { q.n = q.t + 1.1; kick(S, kicker, other.x, other.z); } halt(other, dt); face(other, B.x, B.z, dt); setAnim(other, q.n! > q.t ? 'hop' : 'idle', 'joy'); other.look = B; if (q.t > 13) { if (r.chance(0.3)) remember(S, r.chance(0.5) ? a : b, `Won at ball. ${r.chance(0.5) ? a.name : b.name} says it did not count.`); end(4.6); } return; }
    default: return idle(S, a);
  }
}
function kick(S: Sim, c: Creature, tx: number, tz: number) { const B = S.s.ball!, d = Math.max(1, dist2(B.x, B.z, tx, tz)); const p = Math.min(5.2, 1.8 + d * 0.55); S.phys.push(B.id, ((tx - B.x) / d) * p, 3.6, ((tz - B.z) / d) * p); setAnim(c, 'attack', 'joy'); c.animT = 0; S.sound('kick', B.x, B.z); S.fx('dust', B.x, B.z, { n: 4, r: 0.4 }); }
function solitaireBall(S: Sim, c: Creature, dt: number) { const q = c.act, B = S.s.ball; if (!B || q.t > 9) return idle(S, c); setAnim(c, c.anim === 'attack' && c.animT < 0.5 ? 'attack' : 'idle', 'happy'); if (go(S, c, B.x, B.z, 1, dt, 1) && !(q.n! > q.t)) { q.n = q.t + 1.3; const p = around(S, c.x * 0.8, c.z * 0.8, 2, 5); kick(S, c, p.x, p.z); } }

/* ---------- first meeting ---------- */
function intro(S: Sim, c: Creature, dt: number) {
  const q = c.act, o = S.creature(q.who!)!, side = q.n ? 1 : -1, [hx, hz] = toXZ(side * 2.9, -2.4), st = q.stage ?? 0;
  if (st === 0) { setAnim(c, 'idle', 'scared'); const pause = q.t > 2 + side * 0.3 && q.t < 3.4 + side * 0.3; if (pause) { halt(c, dt); setAnim(c, 'alert', 'shock'); c.look = { x: 0, z: 0 }; return; } if (go(S, c, hx, hz, 0.62, dt, 0.7) || q.t > 14) { q.stage = 1; q.t = 0; } return; }
  halt(c, dt);
  if (st === 1) { face(c, 0, 0, dt); setAnim(c, 'inspect', 'shock'); if (q.t > 2.4 && (o.act.stage ?? 0) >= 1) { q.stage = 2; q.t = 0; S.say(c, 'question', 1.6); } return; }
  face(c, o.x, o.z, dt); c.look = o;
  if (q.t < 2) setAnim(c, 'inspect', 'neutral'); else if (q.t < 3.2) { setAnim(c, 'alert', 'shock'); if (q.t - dt < 2 && q.n) S.sound('chirp', c.x, c.z, c.id); } else if (q.t < 6.4) { if (q.t - dt < 3.2) { S.say(c, 'heart', 2.6); S.sound('coo', c.x, c.z, c.id); } setAnim(c, 'cheer', 'joy'); } else { if (!q.n) addBond(S, c, o, 12); S.s.intro = 0; idle(S, c, 2); }
}

/* ---------- those who have not decided yet ---------- */
export function wildTick(S: Sim, c: Creature, dt: number) {
  const s = S.s, q = c.act, r = S.rng, shy = c.trust < 0.3; c.hp = S.maxHp(c); c.dissolve += ((shy ? 0.34 : 0) - c.dissolve) * dt; c.look = null;
  if (S.underAttack) { if (q.k !== 'hide') act(c, 'hide', 999, around(S, c.x * 1.3, c.z * 1.3, 0, 4)); if (!q.stage) { if (go(S, c, q.x ?? c.x, q.z ?? c.z, 1.2, dt, 1)) q.stage = 1; } else halt(c, dt); setAnim(c, 'huddle', 'scared'); return; }
  const near = s.creatures.filter((o) => o !== c && o.st === 'free' && dist2(o.x, o.z, c.x, c.z) < 5);
  if (shy && near.length && q.k !== 'startle') act(c, 'startle', 5);
  if (q.k === 'visit' && q.stage === 9) { halt(c, dt); setAnim(c, q.t < 3.4 ? 'eat' : 'sit', 'happy'); if (q.t > q.dur) act(c, 'lurk', 6); return; }
  if (q.k === 'startle') { setAnim(c, 'idle', 'scared'); if (!q.stage) { q.stage = 1; S.say(c, 'alert', 1); S.fx('leaves', c.x, c.z, { n: 8 }); S.sound('rustle', c.x, c.z); const a = Math.atan2(c.z, c.x) + r.range(-0.6, 0.6), R = S.light + 7, w = S.nav.nearest(Math.cos(a) * R, Math.sin(a) * R); if (w !== null) { q.x = cellX(w); q.z = cellZ(w); } } go(S, c, q.x ?? c.x, q.z ?? c.z, 1.6, dt); if (q.t > q.dur) act(c, 'lurk', 8); return; }
  if (q.x === undefined || q.t > q.dur) {
    const R = shy ? S.light + 3.5 : c.trust < 0.7 ? S.light * 0.75 : 8, a = Math.atan2(c.z, c.x) + r.range(-0.9, 0.9), w = S.nav.nearest(Math.cos(a) * R + r.range(-2, 2), Math.sin(a) * R + r.range(-2, 2));
    act(c, 'lurk', 8 + r.next() * 8, w === null ? { x: c.x, z: c.z } : { x: cellX(w), z: cellZ(w) });
    // Sometimes one of ours goes to say hello.
    if (!shy && r.chance(0.55)) { const pals = s.creatures.filter((o) => free(o) && o.st === 'free'); if (pals.length) { const p = r.pick(pals); act(p, 'visit', 10, { who: c.id }); c.trust += 0.03; } }
    return;
  }
  if (go(S, c, q.x, q.z!, 0.55, dt, 0.8)) { halt(c, dt); const w = near[0]; if (w) face(c, w.x, w.z, dt); else face(c, 0, 0, dt); const h = c.sp === 'nature' && q.dur > 13; setAnim(c, h ? 'sleep' : shy ? 'peek' : c.trust > 0.7 ? 'sit' : 'peek', h ? 'sleep' : shy ? 'neutral' : 'happy'); } else setAnim(c, 'idle', 'neutral');
}
export { N };
