/** Nights. The kingdom runs an organised capture operation; the elementals would rather it did not. */
import { TAU, angDiff, clamp, damp, dist2 } from '../core/math';
import { DEF } from '../data/species';
import { HUMANS, type HumanKind } from '../data/humans';
import { BUILDS } from '../data/buildings';
import { OUTPOST, floorAt, spawnAt, waterDepth, type Dir, roadLines, toXZ } from './terrain';
import { cellOf, cellX, cellZ } from './nav';
import { TUNE, type Sim } from './sim';
import type { Cage, Creature, Human, Raid, Shot, Wave } from './types';
import { react, zone, zoneTick, nearestCrowd, type Element } from './reactions';
import { mark, practise } from './combat';
import { face, friendsOf, go, halt, postOf, remember, setAnim } from './life';

const alive = (h: Human) => h.st !== 'gone' && h.st !== 'flee';
const raider = (h: Human) => alive(h) && h.st !== 'guard';

/* ---------- planning ---------- */
type U = Partial<Record<HumanKind, number>>;
export function planRaid(S: Sim): Raid {
  const s = S.s, d = s.day, r = S.rng, a: Dir = d % 2 ? 'west' : 'south', b: Dir = d % 3 === 0 ? 'east' : a === 'west' ? 'south' : 'west', c: Dir = (['west', 'south', 'east'] as Dir[]).find((q) => q !== a && q !== b)!;
  const w = (t: number, dir: Dir, units: U): Wave => ({ t, dir, units, done: false });
  let waves: Wave[] = [], boss = false;
  switch (d) {
    case 1: waves = [w(5, a, { scout: 1 })]; break;
    case 2: waves = [w(5, a, { scout: 1, hunter: 1 })]; break;
    case 3: break;
    case 4: waves = [w(4, a, { hunter: 2, cager: 1 }), w(26, a, { scout: 1 })]; break;
    case 5: waves = [w(4, a, { hunter: 2, cager: 1 }), w(22, a, { shield: 1, cager: 1 })]; break;
    case 6: waves = [w(4, a, { shield: 1, hunter: 2, cager: 1 }), w(26, b, { engineer: 1, hunter: 1, cager: 1 })]; break;
    case 7: break;
    case 8: waves = [w(4, a, { shield: 1, hunter: 3, cager: 1 }), w(24, b, { engineer: 1, hunter: 1, cager: 2 })]; break;
    case 9: waves = [w(4, b, { scout: 1, hunter: 2, cager: 1 }), w(20, a, { shield: 2, hunter: 1, cager: 2 }), w(46, a, { cager: 1, engineer: 1 })]; break;
    case 10: waves = [w(4, a, { shield: 2, hunter: 2, cager: 1 }), w(22, b, { engineer: 1, hunter: 2, cager: 2 }), w(44, c, { cager: 2, hunter: 2 })]; break;
    case 11: break;
    case 12: boss = true; waves = [w(4, a, { hunter: 3, cager: 1 }), w(22, b, { engineer: 1, hunter: 2, cager: 1 }), w(44, 'west', { warden: 1, shield: 2, cager: 2 })]; break;
    default: {
      if (d % 4 === 3) break; boss = d % 10 === 2; let budget = 20 + (d - 12) * 2.6 + s.heart.lvl * 2; const n = Math.min(5, 2 + Math.floor((d - 8) / 5)), dirs: Dir[] = [a, b, c, a, b];
      for (let i = 0; i < n; i++) { const u: U = { cager: 1 }; let q = budget / n - 3; while (q > 0) { const k = r.weighted([['hunter', 4], ['shield', 3], ['engineer', 2], ['scout', 1], ['cager', 0.8]] as const); u[k] = (u[k] ?? 0) + 1; q -= HUMANS[k].threat; } waves.push(w(4 + i * 19, dirs[i], u)); }
      if (boss) { waves.push(w(50, 'west', { warden: 1, shield: 2 })); budget = 0; }
    }
  }
  if (waves.length) {
    // Having got somebody, they come back in smaller numbers for a while.
    if (!boss && s.creatures.some((q) => q.st === 'held')) for (const q of waves) { if (q.units.hunter) q.units.hunter = Math.max(1, q.units.hunter - 1); if ((q.units.cager ?? 0) > 1) q.units.cager = 1; if ((q.units.shield ?? 0) > 1) q.units.shield = 1; }
    // The more the kingdom knows, the more it sends. Fog keeps secrets.
    let extra = Math.floor(s.awareness * 0.7 * (S.has('fog') ? 0.6 : 1)); while (extra-- > 0 && d > 3) { const q = r.pick(waves); q.units.hunter = (q.units.hunter ?? 0) + 1; }
    const few = S.home.filter((q) => q.st !== 'held').length; if (few <= 2 && d > 3 && !boss) waves = waves.slice(0, 1).concat(waves.slice(1).map((q) => ({ ...q, units: { ...q.units, shield: 0 } })));
  }
  const dirs = [...new Set(waves.map((q) => q.dir))], count = waves.reduce((n, q) => n + Object.values(q.units).reduce((x, y) => x + y, 0), 0);
  return { waves, boss, peaceful: !waves.length, dirs, count };
}
export function beginRaid(S: Sim) { const s = S.s; practise(S, false); s.raidT = 0; s.victoryT = 0; s.report = S.blankReport(); S.sound('drums'); for (const c of s.creatures) if (c.st === 'free' && !c.busy && c.act.k !== 'goto') { const p = postOf(S, c); if (c.act.k !== 'work' || S.building(c.job ?? -1)?.k !== 'tower') c.act = { k: 'goto', t: 0, dur: 12, x: p.x, z: p.z, n: 2 }; } }

/* ---------- harm ---------- */
export function shove(S: Sim, h: Human, dx: number, dz: number, f: number, up = 0) {
  if (h.st === 'gone') return; const l = Math.hypot(dx, dz) || 1, m = HUMANS[h.kind].mass, v = f / m;
  if ((v > 5.2 || up / m > 3) && h.body === null) { h.body = S.phys.add('human', h.x, floorAt(h.x, h.z) + 1, h.z, (dx / l) * v * 0.95, 2.2 + up / m, (dz / l) * v * 0.95, 0.38); h.bodyT = 0; if (h.st === 'capture') abort(S, h); if (h.st === 'haul') drop(S, h); S.sound('oof', h.x, h.z); }
  else if (h.body !== null) S.phys.push(h.body, (dx / l) * v * 0.3, (up / m) * 0.25, (dz / l) * v * 0.3); else { h.kx += (dx / l) * v; h.kz += (dz / l) * v; if (v > 1.6 && h.st === 'capture') abort(S, h); }
}
/** Whatever they had hold of, they have not any more. */
export function letGo(S: Sim, h: Human) { if (h.st === 'capture') abort(S, h); else if (h.st === 'haul') drop(S, h); }
function abort(S: Sim, h: Human) { h.st = 'march'; h.t = 0; S.fx('dust', h.x, h.z, { n: 6 }); }
function drop(S: Sim, h: Human) { const g = S.s.cages.find((q) => q.puller === h.id); if (g) g.puller = 0; if (h.st === 'haul') h.st = 'march'; }
export function hurtHuman(S: Sim, h: Human, d: number, by: number, el: Element | 'phys', dot = false) {
  if (!alive(h) || d <= 0) return; const c = S.creature(by); let ar = h.armor;
  if (el === 'magma') ar *= 0.4; if (el === 'fire' && h.wet > 0) d *= 0.75; if (el === 'storm' && h.wet > 0) d *= 1.3;
  // Shields only help from the front.
  if (ar > 0.3 && c && Math.abs(angDiff(h.yaw, Math.atan2(c.x - h.x, c.z - h.z))) > 1.4) ar *= 0.35;
  if (h.stun > 0 || h.root > 0) ar *= 0.6; if (el !== 'phys') mark(S, h, el, by); if (h.nap && !dot) { h.nap = 0; h.stun = Math.min(h.stun, 0.3); d *= 1.5; }
  d *= 1 - clamp(ar, 0, 0.85); h.hp -= d; h.hitT = 0.2; if (!dot || S.rng.chance(0.4)) S.emit({ e: 'hit', id: h.id, human: true, d }); if (by) h.by = by;
  if (h.kind === 'straw') { h.hp = h.max; return; }
  if (h.hp <= 0) rout(S, h, c);
}
function rout(S: Sim, h: Human, by?: Creature) {
  const s = S.s, D = HUMANS[h.kind], wasGuard = h.st === 'guard'; if (h.st === 'haul' || h.st === 'capture') drop(S, h); h.st = 'flee'; h.t = 0; h.path = []; h.stun = h.root = h.blind = 0; h.hp = 1; S.fx('rout', h.x, h.z, { n: 14 }); S.sound('rout', h.x, h.z);
  if (!wasGuard) { s.stats.repelled++; S.rep.repelled++; }
  for (const c of S.home) if (c.st === 'free' && dist2(c.x, c.z, h.x, h.z) < 18) S.xp(c, D.xp * (c === by ? 1.15 : 0.6));
  if (!wasGuard && S.rng.chance(0.4 + D.loot * 0.12) && Math.hypot(h.x, h.z) < 34) s.bags.push({ id: S.id(), x: h.x, z: h.z, res: S.rng.weighted([[{ wood: 3 * D.loot }, 3], [{ stone: 3 * D.loot }, 3], [{ berry: 2 + D.loot }, 1.5], [{ glow: D.loot }, 1.5]] as const) });
  if (h.kind === 'warden') {
    s.bossDone = true; s.over = 'won'; S.gain('glow', 60, h.x, h.z); S.gain('stone', 40, h.x, h.z); S.fx('heart', h.x, h.z); S.sound('heartUp'); S.emit({ e: 'ui', k: 'won' });
    for (const o of s.humans) if (raider(o)) { drop(S, o); o.st = 'flee'; o.t = S.rng.next(); } for (const q of s.raid.waves) q.done = true;
    for (const c of S.home) if (c.st !== 'held') remember(S, c, 'Saw the Warden kneel.');
  }
}
export function hurtCreature(S: Sim, c: Creature, d: number, _h?: Human) {
  if (c.st !== 'free' || c.shield > 3) return; let ward = S.spec(c, 'ward');
  for (const o of S.s.creatures) if (o !== c && o.st === 'free' && dist2(o.x, o.z, c.x, c.z) < 6) ward += S.spec(o, 'ward') * 0.8;
  if (S.s.zones.some((q) => q.k === 'ring' && dist2(q.x, q.z, c.x, c.z) < q.r)) ward += 0.5; if (c.alt > 1) ward += 0.25;
  d *= 1 - clamp(ward, 0, 0.7); c.hp -= d; c.hurtT = 0.25; c.charge = Math.min(1, c.charge + 0.015); S.emit({ e: 'hit', id: c.id, human: false, d });
  if (c.hp <= 0) down(S, c);
}
function down(S: Sim, c: Creature) {
  c.hp = 0; c.st = 'down'; c.downT = 0; c.path = []; c.alt = 0; c.carry = null; c.act = { k: 'idle', t: 0, dur: 1 }; if (!S.rep.downed.includes(c.id)) S.rep.downed.push(c.id);
  S.fx('down', c.x, c.z, { c: DEF[c.sp].color }); S.sound('down', c.x, c.z, c.id); S.toast(`${c.name} is exhausted.`, { k: 'down', who: c.id, x: c.x, z: c.z });
  for (const f of friendsOf(S, c, 30)) if (f.st === 'free') { f.grief = 1; S.say(f, 'alert', 1.4); f.charge = Math.min(1, f.charge + 0.25); }
}

/* ---------- a creature in a fight ---------- */
interface Tgt { x: number; z: number; h?: Human; g?: Cage; w?: number; big: number }
/** Returns true while there is fighting to do. */
export function fightTick(S: Sim, c: Creature, dt: number): boolean {
  const s = S.s, exped = c.busy === 'rescue' && (c.act.stage ?? 0) === 1; if (!S.underAttack && !exped) return false; if (c.busy && !exped) return false;
  if (!s.humans.some((h) => (exped ? h.st === 'guard' && h.kind !== 'straw' : raider(h))) && !s.cages.some((g) => !g.held && g.prog >= 1) && !s.wagons.some((w) => w.cages.length && !w.out)) return false;
  c.charge = Math.min(1, c.charge + (dt / 44) * (1 + S.spec(c, 'charge') + (S.home.some((o) => o.sp === 'wind' && o.specs.includes('tailwind') && dist2(o.x, o.z, c.x, c.z) < 9) ? 0.35 : 0)) * (0.8 + c.mood / 300));
  if (c.act.k === 'goto' && c.act.n === 1 && c.act.t < 5) { setAnim(c, 'idle', 'focus'); if (go(S, c, c.act.x!, c.act.z!, 1.25, dt)) c.act = { k: 'idle', t: 0, dur: 1, tag: 'guard' }; return true; }
  const tower = c.job !== null ? S.building(c.job) : undefined, up = tower?.k === 'tower' && tower.built >= 1 && !c.post && !exped;
  if (up && c.alt < 2.5) { const p = S.bPos(tower!); if (dist2(c.x, c.z, p.x, p.z) > 2.2) { setAnim(c, 'idle', 'focus'); const q = S.spotBy(tower!, 0); go(S, c, q.x, q.z, 1.2, dt, 0.8); return true; } c.x += (p.x - c.x) * dt * 6; c.z += (p.z - c.z) * dt * 6; c.alt += (2.96 - c.alt) * dt * 6; return true; }
  if (!up && c.alt > 0) c.alt = Math.max(0, c.alt - dt * 7);
  const D = DEF[c.sp], home = exped ? { x: OUTPOST[0], z: OUTPOST[1] } : up ? c : postOf(S, c), rng = D.range * (up ? 1.2 + tower!.lvl * 0.1 : 1) * (1 + (c.sp === 'wind' ? S.spec(c, 'area') * 0.4 : 0));
  const leash = exped ? 17 : c.traits.includes('brave') ? 13 : 11, t = target(S, c, home, rng + (up ? 0 : leash), exped);
  if (!t) { if (c.anim === 'attack' && c.animT > 0.5) setAnim(c, 'idle', 'focus'); if (up || dist2(c.x, c.z, home.x, home.z) < 1.2) { halt(c, dt); setAnim(c, 'idle', 'focus'); return s.humans.some(raider); } setAnim(c, 'idle', 'focus'); go(S, c, home.x, home.z, 1.05, dt); return true; }
  const d = dist2(c.x, c.z, t.x, t.z) - t.big, reach = t.g ? Math.min(rng, 6) : rng; c.look = t;
  const busyAnim = c.anim === 'attack' && c.animT < 0.55 || (c.anim === 'cast' && c.animT < 1.15); if (busyAnim) { halt(c, dt); face(c, t.x, t.z, dt); return true; }
  if (d > reach * 0.94 || !S.nav.walkable(c.x, c.z)) { if (up) { setAnim(c, 'idle', 'focus'); face(c, t.x, t.z, dt); return true; } if (c.root > 0) { halt(c, dt); setAnim(c, 'huddle', 'angry'); return true; } setAnim(c, 'idle', 'angry'); go(S, c, t.x, t.z, 1.15, dt, 0.6); return true; }
  halt(c, dt); face(c, t.x, t.z, dt); if (c.suppressed > 0) { setAnim(c, 'huddle', 'scared'); return true; }
  // Too close for comfort: ranged creatures give ground.
  if (!up && t.h && d < 1.7 && D.mass < 1.4 && c.cd > 0.35 && c.root <= 0 && dist2(c.x, c.z, home.x, home.z) < 9) { const l = Math.max(0.1, dist2(c.x, c.z, t.x, t.z)); setAnim(c, 'idle', 'scared'); go(S, c, c.x + ((c.x - t.x) / l) * 3, c.z + ((c.z - t.z) / l) * 3, 0.95, dt, 0.3); return true; }
  if (c.cd <= 0) { c.cd = D.cd * S.rng.range(0.92, 1.1); setAnim(c, 'attack', 'angry'); c.animT = 0; attack(S, c, t); } else setAnim(c, 'idle', 'angry');
  // Water looks after people between shots.
  if (c.sp === 'water' && c.healCd <= 0) { const w = S.home.filter((o) => o.st === 'free' && o.hp < S.maxHp(o) * 0.72 && dist2(o.x, o.z, c.x, c.z) < 11).sort((a, b) => a.hp / S.maxHp(a) - b.hp / S.maxHp(b))[0]; if (w) { c.healCd = 4.4; heal(S, w, (12 + c.level * 2) * (1 + S.spec(c, 'heal'))); S.fx('healbolt', c.x, c.z, { x2: w.x, z2: w.z }); } }
  return true;
}
export function heal(S: Sim, c: Creature, n: number) { const m = S.maxHp(c); c.hp = Math.min(m, c.hp + n); S.emit({ e: 'heal', id: c.id, d: n }); }
function target(S: Sim, c: Creature, home: { x: number; z: number }, max: number, exped: boolean): Tgt | null {
  const s = S.s; let best: Tgt | null = null, bs = 1e9;
  for (const h of s.humans) {
    if (exped ? h.st !== 'guard' || h.kind === 'straw' : !raider(h)) continue; const dh = dist2(h.x, h.z, home.x, home.z), d = dist2(h.x, h.z, c.x, c.z), theirs = h.st === 'capture' || h.st === 'haul' ? (h.st === 'capture' ? h.tgt : s.cages.find((g) => g.puller === h.id)?.who ?? 0) : 0, bond = theirs ? S.bond(c.id, theirs) : 0;
    // Seeing a friend in trouble is worth leaving your post for.
    const pal = h.tk === 'creature' && h.tgt !== c.id && !theirs ? S.creature(h.tgt) : undefined, help = pal && pal.hp < S.maxHp(pal) * 0.6 ? 1.45 + S.bond(c.id, pal.id) / 110 : 1;
    if (dh > max * Math.max(help, theirs ? 1.35 + bond / 90 : h.id === s.focus ? 1.4 : 1)) continue;
    let v = d - (theirs ? 7 + bond * 0.12 : 0) - (h.id === s.focus ? 10 : 0) + (h.armor > 0.3 && c.sp !== 'magma' && c.sp !== 'storm' ? 2.5 : 0) - (h.hp / h.max < 0.35 ? 1.5 : 0) + (h.root > 0 && c.sp === 'nature' ? 4 : 0) + (h.blind > 0 && c.sp === 'fog' ? 4 : 0) + (h.body !== null ? 3 : 0);
    if (h.tgt === c.id) v -= 1.5; if (v < bs) { bs = v; best = { x: h.x, z: h.z, h, big: HUMANS[h.kind].radius }; }
  }
  if (!exped) {
    for (const g of s.cages) { if (g.held || g.prog < 1) continue; const b = S.bond(c.id, g.who), dh = dist2(g.x, g.z, home.x, home.z); if (dh > max * (1.4 + b / 90)) continue; const v = dist2(g.x, g.z, c.x, c.z) - 3 - b * 0.12; if (v < bs) { bs = v; best = { x: g.x, z: g.z, g, big: 0.9 }; } }
    s.wagons.forEach((w, i) => { if (!w.cages.length || w.out) return; const b = Math.max(0, ...w.cages.map((id) => { const g = s.cages.find((q) => q.id === id); return g ? S.bond(c.id, g.who) : 0; })), dh = dist2(w.x, w.z, home.x, home.z); if (dh > max + 8 + b * 0.35) return; const v = dist2(w.x, w.z, c.x, c.z) - 6 - b * 0.12; if (v < bs) { bs = v; best = { x: w.x, z: w.z, w: i, big: 1.6 }; } });
  }
  return best;
}
const rage = (S: Sim, c: Creature, who: number) => { const b = S.bond(c.id, who); return b >= 58 ? 1.7 : b >= 30 ? 1.4 : 1.1; };
export function hitCage(S: Sim, g: Cage, d: number, c: Creature) { d *= rage(S, c, g.who); g.hp -= d; S.fx('spark', g.x, g.z, { y: 1, n: 6 }); if (g.hp <= 0) openCage(S, g, c); }
function openCage(S: Sim, g: Cage, by?: Creature) { const s = S.s, w = S.creature(g.who); s.cages = s.cages.filter((q) => q !== g); for (const v of s.wagons) v.cages = v.cages.filter((id) => id !== g.id); for (const h of s.humans) if (h.st === 'haul' && g.puller === h.id) h.st = 'march'; S.fx('cagebreak', g.x, g.z, { n: 20 }); S.sound('cagebreak', g.x, g.z); if (w) { w.st = 'free'; w.x = g.x; w.z = g.z; w.hp = S.maxHp(w) * 0.42; w.shield = 5; w.act = { k: 'cheer', t: 0, dur: 1.4 }; if (!S.rep.freed.includes(w.id)) S.rep.freed.push(w.id); if (by) { remember(S, w, `${by.name} broke the cage open.`); S.s.bonds; const k = by.id < w.id ? `${by.id}-${w.id}` : `${w.id}-${by.id}`; (s.bonds[k] ??= { v: 0, rival: false }).v = Math.min(100, s.bonds[k].v + 10); S.toast(`${by.name} freed ${w.name}.`, { k: 'free', who: w.id }); } } }
/** Cages and wagons caught in something big. */
export function strikeThings(S: Sim, c: Creature, x: number, z: number, r: number, d: number) { for (const g of S.s.cages.slice()) if (!g.held && g.prog >= 1 && !S.s.wagons.some((w) => w.cages.includes(g.id)) && dist2(g.x, g.z, x, z) < r + 0.8) hitCage(S, g, d, c); S.s.wagons.forEach((w, i) => { if (w.cages.length && !w.out && dist2(w.x, w.z, x, z) < r + 1.4) hitWagon(S, i, d, c); }); }
function hitWagon(S: Sim, i: number, d: number, c: Creature) { const w = S.s.wagons[i]; if (!w || w.out) return; const m = Math.max(1, ...w.cages.map((id) => { const g = S.s.cages.find((q) => q.id === id); return g ? rage(S, c, g.who) : 1; })); w.hp -= d * m; S.fx('spark', w.x, w.z, { y: 1.2, n: 5 }); if (w.hp <= 0) { w.out = true; S.fx('cagebreak', w.x, w.z, { n: 30 }); S.sound('cagebreak', w.x, w.z); for (const id of w.cages.slice()) { const g = S.s.cages.find((q) => q.id === id); if (g) openCage(S, g, c); } } }

function attack(S: Sim, c: Creature, t: Tgt) {
  const r = S.rng, D = DEF[c.sp]; let d = S.dmg(c) * 0.78; const near = S.s.creatures.some((o) => o !== c && o.st === 'free' && dist2(o.x, o.z, c.x, c.z) < 6 && S.bond(o.id, c.id) >= 30); if (near) d *= 1.07; if (c.grief > 0) d *= 1.12; c.charge = Math.min(1, c.charge + 0.012);
  const y = floorAt(c.x, c.z) + c.alt + 0.95, area = 1 + S.spec(c, 'area'), dx = t.x - c.x, dz = t.z - c.z, l = Math.hypot(dx, dz) || 1; S.sound('atk-' + c.sp, c.x, c.z);
  const shot = (k: string, speed: number, arc: number, extra: Partial<Shot> = {}): Shot => { const T = l / speed, vy = arc ? (floorAt(t.x, t.z) + 0.7 - y) / T + 0.5 * 12 * T : (floorAt(t.x, t.z) + 0.8 - y) / T; const lead = t.h && t.h.body === null ? 0.5 : 0, q: Shot = { id: S.id(), k, x: c.x + (dx / l) * 0.6, y, z: c.z + (dz / l) * 0.6, vx: dx / T + (t.h ? t.h.kb * lead : 0), vy, vz: dz / T, by: c.id, foe: false, d, tgt: t.h?.id ?? 0, ttl: 3, body: null, hits: [], ...extra }; S.s.shots.push(q); return q; };
  switch (c.sp) {
    case 'fire': shot('fireball', 13, 0); break;
    case 'water': shot('jet', 15, 0); break;
    case 'magma': shot('molten', 9.5, 1); break;
    case 'fog': shot('wisp', 8.5, 0); break;
    case 'earth': { const T = l / 8.5, q = shot('boulder', 8.5, 1, { ttl: 4.2 }); q.body = S.phys.add('boulder', q.x, y + 0.6, q.z, dx / T, (floorAt(t.x, t.z) + 0.5 - y - 0.6) / T + 6 * T, dz / T, 0.42 * Math.sqrt(area)); break; }
    case 'wind': { S.fx('gust', c.x, c.z, { x2: t.x, z2: t.z, r: area }); const a = Math.atan2(dx, dz); for (const h of S.s.humans) { if (!alive(h)) continue; const q = dist2(h.x, h.z, c.x, c.z); if (q < D.range * (0.9 + area * 0.2) && Math.abs(angDiff(a, Math.atan2(h.x - c.x, h.z - c.z))) < 0.42 * area) { hurtHuman(S, h, d, c.id, 'wind'); shove(S, h, h.x - c.x, h.z - c.z, 5.6 + c.level * 0.14); } } react(S, 'wind', c.x + dx * 0.5, c.z + dz * 0.5, 2.2, c.id, dx / l * 6, dz / l * 6); if (t.g) hitCage(S, t.g, d, c); if (t.w !== undefined) hitWagon(S, t.w, d, c); return; }
    case 'nature': { const R = 1.9 * area; zone(S, 'roots', t.x, t.z, R, 2.6, c.id, d * 0.9); S.fx('roots', t.x, t.z, { r: R }); for (const h of S.s.humans) if (alive(h) && dist2(h.x, h.z, t.x, t.z) < R + 0.3) { h.root = Math.max(h.root, (h.kind === 'warden' ? 0.6 : 1.7) * (1 + S.spec(c, 'area') * 0.4)); hurtHuman(S, h, d * 0.5, c.id, 'nature'); if (h.st === 'capture') abort(S, h); } react(S, 'nature', t.x, t.z, R, c.id); if (t.g) hitCage(S, t.g, d * 1.6, c); if (t.w !== undefined) hitWagon(S, t.w, d * 1.6, c); return; }
    case 'storm': { S.fx('bolt', t.x, t.z); S.sound('zap', t.x, t.z); if (t.h) { hurtHuman(S, t.h, d, c.id, 'storm'); t.h.stun = Math.max(t.h.stun, 0.25); const fork = c.specs.includes('forked') || t.h.wet > 0; if (fork) { const o = S.s.humans.filter((h) => alive(h) && h !== t.h && dist2(h.x, h.z, t.x, t.z) < 5)[0]; if (o) { S.fx('arc', t.x, t.z, { x2: o.x, z2: o.z }); hurtHuman(S, o, d * 0.6, c.id, 'storm'); } } } react(S, 'storm', t.x, t.z, 0.9, c.id); if (t.g) hitCage(S, t.g, d, c); if (t.w !== undefined) hitWagon(S, t.w, d, c); return; }
  }
  void r;
}

function shots(S: Sim, dt: number) {
  const s = S.s;
  for (const q of s.shots) {
    q.ttl -= dt; if (q.body !== null) {
      const b = S.phys.get(q.body); if (!b || q.ttl <= 0) { if (b) { S.fx('chip', b.x, b.z, { n: 10 }); S.phys.remove(q.body); } q.ttl = 0; continue; }
      q.x = b.x; q.y = b.y; q.z = b.z; q.vx = b.vx; q.vy = b.vy; q.vz = b.vz; const v = Math.hypot(b.vx, b.vz), c = S.creature(q.by);
      if (!q.hits.includes(-1) && b.y < floorAt(b.x, b.z) + b.r + 0.12) { q.hits.push(-1); S.fx('impact', b.x, b.z, { r: 1.3 }); S.sound('boom', b.x, b.z); react(S, 'earth', b.x, b.z, 0.9, q.by); for (const h of s.humans) if (alive(h) && !q.hits.includes(h.id) && dist2(h.x, h.z, b.x, b.z) < b.r + 1) { q.hits.push(h.id); hurtHuman(S, h, q.d, q.by, 'earth'); shove(S, h, h.x - b.x + b.vx * 0.2, h.z - b.z + b.vz * 0.2, 4.4); } }
      if (v > 1.4) for (const h of s.humans) if (alive(h) && !q.hits.includes(h.id) && dist2(h.x, h.z, b.x, b.z) < b.r + HUMANS[h.kind].radius && b.y < floorAt(h.x, h.z) + 2) { q.hits.push(h.id); hurtHuman(S, h, q.d * clamp(v / 7, 0.35, 1), q.by, 'earth'); shove(S, h, b.vx, b.vz, 5.5 * clamp(v / 6, 0.4, 1.2)); }
      if (c) { for (const g of s.cages) if (!g.held && g.prog >= 1 && !q.hits.includes(-g.id) && dist2(g.x, g.z, b.x, b.z) < 1.5) { q.hits.push(-g.id); hitCage(S, g, q.d * 1.2, c); } s.wagons.forEach((w, i) => { if (w.cages.length && !q.hits.includes(-9000 - i) && dist2(w.x, w.z, b.x, b.z) < 2.2) { q.hits.push(-9000 - i); hitWagon(S, i, q.d * 1.2, c); } }); }
      if (v < 0.5 && q.ttl > 0.6 && q.hits.includes(-1)) q.ttl = 0.6; continue;
    }
    if (q.k === 'molten' || q.k === 'bomb') q.vy -= 12 * dt; if (q.k === 'wisp' && q.tgt) { const h = s.humans.find((o) => o.id === q.tgt); if (h) { const d = dist2(h.x, h.z, q.x, q.z) || 1; q.vx += (((h.x - q.x) / d) * 9 - q.vx) * dt * 4; q.vz += (((h.z - q.z) / d) * 9 - q.vz) * dt * 4; } }
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const gy = floorAt(q.x, q.z), c = S.creature(q.by); let boom = q.y < gy + 0.12;
    if (q.foe) { for (const o of s.creatures) if (o.st === 'free' && dist2(o.x, o.z, q.x, q.z) < 0.55 + DEF[o.sp].mass * 0.12 && Math.abs(q.y - gy - o.alt - 0.7) < 1.3) { if (q.k === 'net') { o.root = Math.max(o.root, 2.2); S.fx('net', o.x, o.z); S.sound('net', o.x, o.z); hurtCreature(S, o, q.d * 0.4); } else hurtCreature(S, o, q.d); q.ttl = 0; break; } if (boom) q.ttl = 0; if (q.ttl > 0 && s.zones.some((o) => (o.k === 'pillar' || o.k === 'obsidian') && dist2(o.x, o.z, q.x, q.z) < o.r)) q.ttl = 0; continue; }
    for (const h of s.humans) if (alive(h) && dist2(h.x, h.z, q.x, q.z) < HUMANS[h.kind].radius + 0.25 && q.y < gy + (h.kind === 'warden' ? 4 : 2)) { boom = true; break; }
    let g: Cage | undefined, wi = -1; if (c) { g = s.cages.find((o) => !o.held && o.prog >= 1 && dist2(o.x, o.z, q.x, q.z) < 1.2); wi = s.wagons.findIndex((w) => w.cages.length > 0 && !w.out && dist2(w.x, w.z, q.x, q.z) < 1.9); if (g || wi >= 0) boom = true; }
    if (!boom) continue; q.ttl = 0; const area = c ? 1 + S.spec(c, 'area') : 1, R = (q.k === 'fireball' ? 1.35 : q.k === 'molten' ? 1.5 : q.k === 'jet' ? 0.9 : 1.1) * area;
    for (const h of s.humans) if (alive(h)) { const d = dist2(h.x, h.z, q.x, q.z) - HUMANS[h.kind].radius; if (d > R) continue; const f = d < 0.4 ? 1 : 0.6; if (q.k === 'fireball') { hurtHuman(S, h, q.d * f, q.by, 'fire'); h.burn = Math.max(h.burn, 2.6); h.burnD = Math.max(h.burnD, q.d * 0.22); } else if (q.k === 'jet') { hurtHuman(S, h, q.d * f, q.by, 'water'); h.wet = 4; h.burn = 0; shove(S, h, q.vx, q.vz, c?.specs.includes('torrent') ? 3 : 1.5); } else if (q.k === 'molten') { hurtHuman(S, h, q.d * f, q.by, 'magma'); h.armor = Math.max(0, h.armor - 0.07); } else if (q.k === 'wisp') { hurtHuman(S, h, q.d * f, q.by, 'fog'); if (h.kind !== 'warden' || S.rng.chance(0.3)) { h.blind = Math.max(h.blind, 2.4 * area); if (h.st === 'capture') abort(S, h); } } }
    if (c && g) hitCage(S, g, q.d, c); if (c && wi >= 0) hitWagon(S, wi, q.d, c);
    S.fx(q.k, q.x, q.z, { y: q.y, r: R }); if (q.k === 'fireball') { react(S, 'fire', q.x, q.z, R * 0.7, q.by); if (S.rng.chance(0.3 + (c?.specs.includes('inferno') ? 0.4 : 0))) zone(S, 'fire', q.x, q.z, R * 0.75, 3, q.by, q.d * 0.45); } else if (q.k === 'jet') { react(S, 'water', q.x, q.z, R, q.by); if (S.rng.chance(0.4)) zone(S, 'water', q.x, q.z, 1.4 * area, 7, q.by); } else if (q.k === 'molten') { S.sound('boom', q.x, q.z); const before = s.zones.some((o) => o.k === 'water' && dist2(o.x, o.z, q.x, q.z) < o.r + R); react(S, 'magma', q.x, q.z, R * 0.8, q.by); if (!before) zone(S, 'lava', q.x, q.z, 1.25 * area, 5 * area, q.by, q.d * 0.5); } else if (q.k === 'wisp') { zone(S, 'fog', q.x, q.z, 1.8 * area, 5, q.by); react(S, 'fog', q.x, q.z, R, q.by); }
  }
  for (const q of s.shots) if (q.ttl <= 0 && q.body !== null) S.phys.remove(q.body);
  s.shots = s.shots.filter((q) => q.ttl > 0);
}

/* ---------- great abilities ---------- */
export function castUlt(S: Sim, c: Creature): boolean {
  if (c.st !== 'free' || c.level < 5 || c.charge < 1 || c.stun > 0 || c.suppressed > 0) return false; const s = S.s, exped = c.busy === 'rescue'; if (!S.underAttack && !exped) return false;
  const T = nearestCrowd(S, c.x, c.z) ?? { x: c.x + Math.sin(c.yaw) * 5, z: c.z + Math.cos(c.yaw) * 5 }, d = S.dmg(c), area = 1 + S.spec(c, 'area') * 0.5, a = Math.atan2(T.x - c.x, T.z - c.z), m = c.level >= 20 ? 1.35 : 1; c.charge = 0; setAnim(c, 'cast', 'angry'); c.animT = 0; c.yaw = a; S.sound('ult-' + c.sp, c.x, c.z); S.fx('cast', c.x, c.z, { c: DEF[c.sp].color }); S.emit({ e: 'ui', k: 'ult', id: c.id });
  switch (c.sp) {
    case 'fire': zone(S, 'ring', c.x, c.z, 4.6 * area, 9 * m, c.id, d * 1.5); break;
    case 'water': S.fx('wave', 0, 0, { r: S.light }); for (const o of S.home) { if (o.st === 'free') heal(S, o, S.maxHp(o) * 0.45 * m * (1 + S.spec(c, 'heal') * 0.3)); if (o.st === 'down' && !s.cages.some((g) => g.who === o.id)) { o.st = 'free'; o.hp = S.maxHp(o) * 0.35; o.shield = 4; S.fx('revive', o.x, o.z, { c: DEF[o.sp].color }); } } for (const q of s.zones.slice()) if (q.k === 'fire' || q.k === 'lava') react(S, 'water', q.x, q.z, 0.5, c.id); break;
    case 'earth': { const dd = Math.min(5, Math.max(3, dist2(T.x, T.z, c.x, c.z) * 0.55)), mx = c.x + Math.sin(a) * dd, mz = c.z + Math.cos(a) * dd; for (let i = -3; i <= 3; i++) { const x = mx + Math.cos(a) * i * 1.55 - Math.sin(a) * Math.abs(i) * 0.3, z = mz - Math.sin(a) * i * 1.55 - Math.cos(a) * Math.abs(i) * 0.3; if (Math.hypot(x, z) < 3 || s.creatures.some((o) => dist2(o.x, o.z, x, z) < 1.1)) continue; zone(S, 'pillar', x, z, 0.85, 16 * m, c.id); S.fx('impact', x, z, { r: 1.2 }); for (const h of s.humans) if (alive(h) && dist2(h.x, h.z, x, z) < 1.9) { hurtHuman(S, h, d * 1.6, c.id, 'earth'); shove(S, h, Math.sin(a), Math.cos(a), 9, 4); } } S.sound('boom', mx, mz); break; }
    case 'wind': zone(S, 'tornado', c.x + Math.sin(a) * 2, c.z + Math.cos(a) * 2, 2.3 * area, 8 * m, c.id, d * 2.2, Math.sin(a) * 3, Math.cos(a) * 3); break;
    case 'nature': zone(S, 'forest', T.x, T.z, 5.2 * area, 8 * m, c.id, d * 1.3); S.fx('forest', T.x, T.z, { r: 5 }); for (const h of s.humans) if (alive(h) && dist2(h.x, h.z, T.x, T.z) < 5.4 * area) { h.root = Math.max(h.root, 3); if (h.st === 'capture') abort(S, h); } react(S, 'nature', T.x, T.z, 4, c.id); break;
    case 'fog': for (const o of S.home) if (o.st === 'free' && dist2(o.x, o.z, c.x, c.z) < 14) o.hidden = 9 * m; zone(S, 'fog', T.x, T.z, 5 * area, 9, c.id); for (const h of s.humans) if (alive(h) && h.tk === 'creature') { h.blind = Math.max(h.blind, 2.5); if (h.st === 'capture') abort(S, h); } react(S, 'fog', T.x, T.z, 4, c.id); break;
    case 'storm': zone(S, 'storm', T.x, T.z, 5 * area, 6 * m, c.id, d * 0.95); break;
    case 'magma': { const n = 7; for (let i = 1; i <= n; i++) { const x = c.x + Math.sin(a) * i * 1.7, z = c.z + Math.cos(a) * i * 1.7; zone(S, 'lava', x, z, 1.35 * area, 6 * m, c.id, d * 0.6); S.fx('fissure', x, z, { r: 1.2, n: i }); for (const h of s.humans) if (alive(h) && dist2(h.x, h.z, x, z) < 1.7 * area && h.special !== -c.id) { hurtHuman(S, h, d * 1.7, c.id, 'magma'); shove(S, h, h.x - x, h.z - z, 5, 5); } } S.sound('boom', T.x, T.z); break; }
  }
  return true;
}

/* ---------- the kingdom ---------- */
export function updateBattle(S: Sim, dt: number) {
  const s = S.s; if (s.zones.length) zoneTick(S, dt); shots(S, dt);
  if (S.underAttack) {
    s.raidT += dt;
    for (const w of s.raid.waves) if (!w.done && s.raidT >= w.t) { w.done = true; const [x, z] = spawnAt(w.dir); let i = 0; for (const k in w.units) for (let n = 0; n < (w.units[k as HumanKind] ?? 0); n++, i++) { const a = i * 2.4, r = 0.8 + i * 0.35, h = S.spawnHuman(k as HumanKind, x + Math.cos(a) * r, z + Math.sin(a) * r, w.dir, s.raid.waves.indexOf(w)); h.repath = i * 0.12; if (k === 'warden') { S.sound('warden'); S.emit({ e: 'ui', k: 'warden', id: h.id }); } } if (w.units.cager && !s.wagons.some((q) => q.dir === w.dir && !q.out && !q.leaving)) { const yaw = Math.atan2(x, z); s.wagons.push({ dir: w.dir, x: x * 0.965, z: z * 0.965, yaw, hp: 170 + s.day * 14, max: 170 + s.day * 14, cages: [], leaving: false, t: 0, out: false }); } S.sound('march', x, z); }
    cagesAndWagons(S, dt);
  }
  for (const h of s.humans) human(S, h, dt);
  if (s.humans.some((h) => h.st === 'gone')) s.humans = s.humans.filter((h) => h.st !== 'gone');
}
function cagesAndWagons(S: Sim, dt: number) {
  const s = S.s, on = s.humans.some(raider);
  for (const g of s.cages.slice()) { if (g.held) continue; const w = S.creature(g.who); if (!w) { s.cages = s.cages.filter((q) => q !== g); continue; } const wag = s.wagons.find((q) => q.cages.includes(g.id)); if (wag) { const i = wag.cages.indexOf(g.id), o = -0.3 - i * 0.9; g.x = wag.x + Math.sin(wag.yaw) * o; g.z = wag.z + Math.cos(wag.yaw) * o; g.yaw = wag.yaw; } w.x = g.x; w.z = g.z; if (!on && !wag && g.prog >= 1) { openCage(S, g); } }
  for (const v of s.wagons) {
    if (v.out) continue; v.t += dt; const more = s.humans.some((h) => h.dir === v.dir && (h.st === 'haul' || h.st === 'capture')) || s.cages.some((g) => !g.held && !v.cages.includes(g.id) && g.puller);
    if (v.cages.length && !v.leaving && !more && v.t > 4) { v.leaving = true; v.t = 0; for (const h of s.humans) if (raider(h) && h.dir === v.dir && h.kind !== 'warden' && h.st === 'march' && h.id % 3) { h.st = 'leave'; h.t = 0; } S.sound('wagon', v.x, v.z); S.toast('The wagon is leaving.', { k: 'danger', x: v.x, z: v.z }); }
    if (!v.cages.length && !on && !s.raid.waves.some((w) => !w.done && w.dir === v.dir)) { v.leaving = true; }
    if (v.leaving) {
      const line = roadLines[v.dir], [ex, ez] = toXZ(line[2][0], line[2][1]), d = dist2(ex, ez, v.x, v.z), sp = v.cages.length ? 1.15 : 3; const a = Math.atan2(ex - v.x, ez - v.z); v.yaw += angDiff(v.yaw, a) * dt * 2; v.x += Math.sin(a) * sp * dt; v.z += Math.cos(a) * sp * dt;
      if (d < 1.5) { v.out = true; for (const id of v.cages) { const g = s.cages.find((q) => q.id === id), w = g && S.creature(g.who); if (g && w) { taken(S, w); s.cages = s.cages.filter((q) => q !== g); } } }
    }
  }
}
/** They came with one wagon and a schedule. Never everybody, so that somebody is always left to go after them. */
function quota(S: Sim) { const s = S.s, home = s.creatures.filter((c) => c.st !== 'wild' && c.st !== 'held').length; return Math.max(0, Math.min(s.day < 9 ? 1 : 2, home - 2)) - s.cages.filter((g) => !g.held).length; }
function withdraw(S: Sim) { const s = S.s; for (const h of s.humans) if (raider(h) && h.kind !== 'warden' && (h.st === 'march' || h.st === 'capture')) { h.st = 'leave'; h.t = 0; } for (const q of s.raid.waves) if (!q.done && !s.raid.boss) q.done = true; }
export function taken(S: Sim, w: Creature) {
  const s = S.s, n = s.creatures.filter((c) => c.st === 'held').length, a = n * 1.3 + 0.6; w.st = 'held'; w.heldDay = s.day; w.x = OUTPOST[0] + Math.cos(a) * 2.6; w.z = OUTPOST[1] + Math.sin(a) * 2.6; w.yaw = Math.atan2(-w.x, -w.z); w.busy = null; w.job = null; w.hp = S.maxHp(w) * 0.4; w.alt = 0;
  s.cages.push({ id: S.id(), who: w.id, x: w.x, z: w.z, yaw: 0, hp: 1, max: 1, prog: 1, puller: 0, held: true }); s.stats.taken++; if (S.underAttack && quota(S) <= 0) withdraw(S); if (!S.rep.taken.includes(w.id)) S.rep.taken.push(w.id); remember(S, w, 'Was taken.'); S.toast(`They have taken ${w.name}.`, { k: 'taken', who: w.id }); S.sound('taken');
  for (const f of friendsOf(S, w, 30)) { f.grief = 1; f.mood = Math.max(5, f.mood - 22); S.say(f, 'tear', 4); if (S.bond(f.id, w.id) >= 58) remember(S, f, `They took ${w.name}.`); }
}
export function releaseHeld(S: Sim) {
  const s = S.s, got = s.creatures.filter((c) => c.st === 'held'); if (!got.length) return; s.cages = s.cages.filter((g) => !g.held); S.fx('cagebreak', OUTPOST[0], OUTPOST[1], { n: 40 }); S.sound('cagebreak'); S.sound('victory');
  const party = S.home.filter((c) => c.act.k === 'rescue' && c.st === 'free');
  for (const c of got) { c.st = 'free'; c.busy = 'rescue'; c.act = { k: 'home', t: 0, dur: 90 }; c.mood = Math.min(100, c.mood + 35); S.say(c, 'heart', 4); S.rep.freed.push(c.id); s.stats.rescued++; const d = s.day - c.heldDay; remember(S, c, party.length ? `${party[0].name} came for me.${d > 1 ? ` It had been ${d} days.` : ''}` : 'Came home.'); }
  S.toast(got.length === 1 ? `${got[0].name} is coming home.` : `${got.map((c) => c.name).join(' and ')} are coming home.`, { k: 'free', who: got[0].id });
  for (const p of party) { p.act = { k: 'home', t: 0, dur: 90 }; for (const c of got) { const k = p.id < c.id ? `${p.id}-${c.id}` : `${c.id}-${p.id}`; (s.bonds[k] ??= { v: 0, rival: false }).v = Math.min(100, s.bonds[k].v + 14); } S.xp(p, 45); p.mood = Math.min(100, p.mood + 15); }
  for (const c of S.home) c.grief = 0; for (const h of s.humans) if (h.st === 'guard' && h.kind !== 'straw') { h.st = 'flee'; h.t = 0; }
}

function hset(h: Human, a: string) { if (h.anim !== a) { h.anim = a; h.animT = 0; } }
function walk(S: Sim, h: Human, x: number, z: number, dt: number, mul = 1, near = 0.5): boolean {
  const d = dist2(h.x, h.z, x, z); if (d < near) return true; if (h.root > 0) return false; h.repath -= dt;
  if (h.repath <= 0 || dist2(h.gx, h.gz, x, z) > 2.5) { h.gx = x; h.gz = z; h.path = S.nav.find(h.x, h.z, x, z, true, 12000); h.pi = 0; h.repath = 1.7 + S.rng.next() * 0.8; }
  let tx = x, tz = z; while (h.pi < h.path.length) { const c = h.path[h.pi], cx = cellX(c), cz = cellZ(c); if (dist2(h.x, h.z, cx, cz) < 0.62) { h.pi++; continue; } tx = cx; tz = cz; break; }
  const D = HUMANS[h.kind], a = Math.atan2(tx - h.x, tz - h.z), sp = D.speed * mul * (h.slow > 0 ? 0.5 : 1) * (waterDepth(h.x, h.z) > 0.3 ? 0.5 : 1); let nx = h.x + Math.sin(a) * sp * dt, nz = h.z + Math.cos(a) * sp * dt; h.yaw += angDiff(h.yaw, a) * damp(8, dt); h.kb = sp;
  // Something is in the way: take it apart.
  if (!S.nav.walkable(nx, nz, true) && S.nav.walkable(h.x, h.z, true)) { const o = S.nav.occ[cellOf(nx, nz)] || S.nav.occ[cellOf(h.x + Math.sin(a) * 0.9, h.z + Math.cos(a) * 0.9)]; if (o) { smash(S, h, o); return false; } if (S.nav.walkable(nx, h.z, true)) nz = h.z; else if (S.nav.walkable(h.x, nz, true)) nx = h.x; else { h.repath = 0; nx = h.x; nz = h.z; } }
  h.x = nx; h.z = nz; if (h.anim === 'attack' && h.animT > 0.6) hset(h, 'idle'); return false;
}
function smash(S: Sim, h: Human, id: number) { const b = S.building(id); if (!b) return; const p = S.bPos(b); h.yaw = Math.atan2(p.x - h.x, p.z - h.z); if (h.cd > 0) return; h.cd = HUMANS[h.kind].cd; hset(h, 'attack'); h.animT = 0; b.hp -= HUMANS[h.kind].dmg * (h.kind === 'engineer' ? 1.6 : 0.8); b.hurtT = 0.3; S.fx('chip', p.x, p.z, { n: 6 }); S.sound('smash', p.x, p.z); if (b.hp <= 0) { S.s.buildings = S.s.buildings.filter((q) => q !== b); for (const c of S.s.creatures) if (c.job === b.id) { c.job = null; c.alt = 0; } S.fx('collapse', p.x, p.z, { r: BUILDS[b.k].size, n: 24 }); S.sound('collapse', p.x, p.z); S.navDirty = true; if (BUILDS[b.k].size > 1) S.toast(`They have torn down the ${BUILDS[b.k].name.toLowerCase()}.`, { k: 'danger', x: p.x, z: p.z }); } }

function human(S: Sim, h: Human, dt: number) {
  const s = S.s, D = HUMANS[h.kind]; h.animT += dt; h.t += dt; h.cd -= dt; h.netCd -= dt; h.hitT = Math.max(0, h.hitT - dt); h.special -= dt;
  h.stun = Math.max(0, h.stun - dt); h.root = Math.max(0, h.root - dt); h.slow = Math.max(0, h.slow - dt); h.blind = Math.max(0, h.blind - dt); h.wet = Math.max(0, h.wet - dt); h.seen = Math.max(0, h.seen - dt);
  if (h.burn > 0) { h.burn -= dt; if (alive(h)) hurtHuman(S, h, h.burnD * dt, h.by, 'fire', true); }
  // Airborne, courtesy of Wind.
  if (h.body !== null) { const b = S.phys.get(h.body); h.bodyT += dt; if (b) { h.x = b.x; h.z = b.z; hset(h, 'tumble'); if (b.y < -8) { S.phys.remove(h.body); h.body = null; h.st = 'gone'; if (h.hp > 1) { s.stats.repelled++; S.rep.repelled++; } return; } if ((h.bodyT > 0.7 && Math.hypot(b.vx, b.vy, b.vz) < 0.9) || h.bodyT > 3.5) { S.phys.remove(h.body); h.body = null; h.stun = Math.max(h.stun, 0.7); h.path = []; h.repath = 0; const c = S.nav.nearest(h.x, h.z, true, 6); if (c !== null && !S.nav.walkable(h.x, h.z, true)) { h.x = cellX(c); h.z = cellZ(c); } } return; } h.body = null; }
  if (Math.abs(h.kx) + Math.abs(h.kz) > 0.05) { const nx = h.x + h.kx * dt * 3, nz = h.z + h.kz * dt * 3; if (S.nav.walkable(nx, nz, true)) { h.x = nx; h.z = nz; } h.kx *= 1 - damp(6, dt); h.kz *= 1 - damp(6, dt); }
  for (const o of s.humans) if (o !== h && o.body === null) { const dx = h.x - o.x, dz = h.z - o.z, d = Math.hypot(dx, dz), r = D.radius + HUMANS[o.kind].radius; if (d < r && d > 0.01) { const f = ((r - d) / d) * dt * 2.4; const nx = h.x + dx * f, nz = h.z + dz * f; if (S.nav.walkable(nx, nz, true)) { h.x = nx; h.z = nz; } } }
  if (h.st === 'flee' || h.st === 'leave') { hset(h, h.st === 'flee' ? 'flee' : 'idle'); const [x, z] = spawnAt(h.dir); if (walk(S, h, x, z, dt, h.st === 'flee' ? 1.75 : 1.25, 3) || h.t > 26) h.fade = 1.01; if (h.t > (h.st === 'flee' ? 5 : 14)) h.fade += dt * 0.5; if (h.fade > 1) { h.st = 'gone'; if (h.kind === 'scout' && h.hp > 1 && h.stage > 0) { s.awareness += 0.6; S.toast('A scout got away with a map.', { k: 'warn' }); } } return; }
  if (h.kind === 'straw') { hset(h, h.stun > 0 ? 'stun' : 'idle'); const d = dist2(h.x, h.z, h.hx, h.hz); if (d > 0.1 && h.stun <= 0 && h.root <= 0 && h.blind <= 0) { h.x += ((h.hx - h.x) / d) * Math.min(d, dt * 1.6); h.z += ((h.hz - h.z) / d) * Math.min(d, dt * 1.6); hset(h, 'hop'); } return; }
  if (h.stun > 0) { hset(h, 'stun'); return; } if (h.nap) h.nap = 0;
  if (h.blind > 0 && h.kind !== 'warden') { hset(h, 'idle'); if (h.seen > 0) { walk(S, h, h.gx, h.gz, dt, 0.7, 0.8); return; } const a = h.yaw + Math.sin(h.t * 2.2 + h.id) * 0.9; const nx = h.x + Math.sin(a) * dt * 0.8, nz = h.z + Math.cos(a) * dt * 0.8; if (h.root <= 0 && S.nav.walkable(nx, nz, true)) { h.x = nx; h.z = nz; } h.yaw += dt * Math.sin(h.t * 1.3 + h.id) * 1.5; return; }
  if (h.st === 'guard') return guard(S, h, dt);
  if (h.kind === 'scout') return scout(S, h, dt);
  if (h.kind === 'cager' && cager(S, h, dt)) return;
  if (h.kind === 'warden' && warden(S, h, dt)) return;
  // Pick a quarry.
  h.cd -= 0; let tgt = h.tk === 'creature' ? S.creature(h.tgt) : undefined; if (tgt && (tgt.st !== 'free' || tgt.hidden > 0)) tgt = undefined;
  if (!tgt || S.rng.chance(dt * 0.5)) { tgt = quarry(S, h); h.tgt = tgt?.id ?? 0; h.tk = tgt ? 'creature' : 'heart'; }
  if (h.kind === 'engineer') { const b = s.buildings.filter((q) => q.k !== 'garden' && dist2(S.bPos(q).x, S.bPos(q).z, h.x, h.z) < 9).sort((p, q) => dist2(S.bPos(p).x, S.bPos(p).z, h.x, h.z) - dist2(S.bPos(q).x, S.bPos(q).z, h.x, h.z) + (p.k === 'wall' ? -2 : 0) - (q.k === 'wall' ? -2 : 0))[0]; if (b && (!tgt || dist2(tgt.x, tgt.z, h.x, h.z) > 2.2)) { const p = S.bPos(b); if (dist2(p.x, p.z, h.x, h.z) < BUILDS[b.k].size + 1.1) { smash(S, h, b.id); return; } walk(S, h, p.x, p.z, dt, 1, 0.5); return; } }
  if (tgt) {
    const d = dist2(tgt.x, tgt.z, h.x, h.z), R = D.range + (tgt.alt > 1 && D.range < 3 ? -9 : 0);
    if (d < D.range + 0.5 && D.range + R > 0 && (D.range > 3 || tgt.alt < 1)) { h.yaw += angDiff(h.yaw, Math.atan2(tgt.x - h.x, tgt.z - h.z)) * damp(9, dt); strike(S, h, tgt); return; }
    if (D.range < 3 && tgt.alt > 1) { const b = tgt.job !== null ? S.building(tgt.job) : undefined; if (b && dist2(S.bPos(b).x, S.bPos(b).z, h.x, h.z) < 2.4) { smash(S, h, b.id); return; } }
    if (h.anim === 'shoot' && h.animT < 0.4) return; hset(h, h.anim === 'attack' && h.animT < 0.6 ? 'attack' : 'idle'); walk(S, h, tgt.x, tgt.z, dt, 1, 0.8); return;
  }
  // Nobody to chase: go for the light itself.
  if (Math.hypot(h.x, h.z) < 3.4) { h.yaw = Math.atan2(-h.x, -h.z); if (h.cd <= 0) { h.cd = D.cd; hset(h, 'attack'); h.animT = 0; hurtHeart(S, D.dmg * 0.9); } return; } hset(h, 'idle'); walk(S, h, 0, 0, dt, 1, 2.6);
}
function hurtHeart(S: Sim, d: number) { const s = S.s; if (s.over !== 'none' && !s.bossDone) return; s.heart.hp -= d; S.fx('hearthit', 0, 0); S.sound('hearthit', 0, 0); if (s.heart.hp <= 0) { s.heart.hp = 0; s.over = 'lost'; S.emit({ e: 'ui', k: 'lost' }); S.sound('lost'); } }
function quarry(S: Sim, h: Human): Creature | undefined {
  const s = S.s, list = s.creatures.filter((c) => c.st === 'free' && c.hidden <= 0 && !c.busy && dist2(c.x, c.z, h.x, h.z) < 60); if (!list.length) return undefined;
  let best: Creature | undefined, bs = 1e9; for (const c of list) { const d = dist2(c.x, c.z, h.x, h.z), alone = Math.min(12, ...s.creatures.filter((o) => o !== c && o.st === 'free').map((o) => dist2(o.x, o.z, c.x, c.z))); const v = d - (h.kind === 'hunter' ? alone * 1.3 : 0) - (c.specs.includes('bulwark') ? 6 : 0) + (c.alt > 1 && HUMANS[h.kind].range < 3 ? 9 : 0) + (c.hp / S.maxHp(c)) * 5 - Math.min(3, s.humans.filter((o) => o !== h && o.tgt === c.id && o.tk === 'creature').length) * 1.6; if (v < bs) { bs = v; best = c; } } return best;
}
function strike(S: Sim, h: Human, c: Creature) {
  const D = HUMANS[h.kind], s = S.s, k = TUNE.dmg * Math.min(1, 0.6 + s.day * 0.08) * (1 + 0.035 * (s.day - 1)); if (h.cd > 0) { if (h.animT > 0.6) hset(h, 'idle'); return; } h.cd = D.cd * S.rng.range(0.9, 1.15);
  if (D.range > 3) { hset(h, 'shoot'); h.animT = 0; const net = h.netCd <= 0 && s.day >= 4; if (net) h.netCd = 11; const d = dist2(c.x, c.z, h.x, h.z) || 1, sp = net ? 11 : 17, y = floorAt(h.x, h.z) + 1.25, T = d / sp; s.shots.push({ id: S.id(), k: net ? 'net' : 'bolt', x: h.x + ((c.x - h.x) / d) * 0.7, y, z: h.z + ((c.z - h.z) / d) * 0.7, vx: (c.x - h.x) / T + S.rng.range(-0.6, 0.6), vy: (floorAt(c.x, c.z) + c.alt + 0.7 - y) / T, vz: (c.z - h.z) / T + S.rng.range(-0.6, 0.6), by: h.id, foe: true, d: D.dmg * k, tgt: c.id, ttl: 2, body: null, hits: [] }); S.sound(net ? 'net' : 'bolt', h.x, h.z); return; }
  hset(h, 'attack'); h.animT = 0; S.sound('swing', h.x, h.z); hurtCreature(S, c, D.dmg * k, h);
}
function guard(S: Sim, h: Human, dt: number) {
  const s = S.s, D = HUMANS[h.kind], foe = s.creatures.filter((c) => c.st === 'free' && c.hidden <= 0 && c.busy === 'rescue' && c.act.k === 'rescue' && dist2(c.x, c.z, OUTPOST[0], OUTPOST[1]) < 17 && (c.act.stage ?? 0) >= 1).sort((a, b) => dist2(a.x, a.z, h.x, h.z) - dist2(b.x, b.z, h.x, h.z))[0];
  if (foe) { const d = dist2(foe.x, foe.z, h.x, h.z); if (d < D.range + 0.5) { h.yaw += angDiff(h.yaw, Math.atan2(foe.x - h.x, foe.z - h.z)) * damp(9, dt); strike(S, h, foe); } else { hset(h, 'idle'); walk(S, h, foe.x, foe.z, dt); } return; }
  // Anyone exhausted this close to the camp does not get far.
  const low = s.creatures.find((c) => c.st === 'down' && c.busy === 'rescue' && dist2(c.x, c.z, OUTPOST[0], OUTPOST[1]) < 20); if (low && low.downT > 5 && (S.home.filter((c) => c.st !== 'held').length <= 2 || s.creatures.some((c) => c.st === 'held' && c.heldDay === s.day))) { low.st = 'free'; low.hp = S.maxHp(low) * 0.25; low.shield = 6; low.act = { k: 'home', t: 0, dur: 90 }; low.path = []; return; } if (low && low.downT > 9) { if (walk(S, h, low.x, low.z, dt, 1, 1.3)) { hset(h, 'build'); h.stage += dt; if (h.stage > 4) { h.stage = 0; taken(S, low); s.guards++; return; } } return; }
  h.stage = Math.max(0, h.stage - dt); const a = s.time * 0.05 + h.id * 1.7, x = h.hx + Math.cos(a) * 1.6, z = h.hz + Math.sin(a) * 1.6, still = (s.time * 0.13 + h.id * 0.37) % 1 < 0.6; if (still) hset(h, h.id % 3 === 0 ? 'sit' : 'idle'); else { hset(h, 'idle'); walk(S, h, x, z, dt, 0.4, 0.4); }
}
function scout(S: Sim, h: Human, dt: number) {
  const s = S.s; if (h.hp < h.max * 0.55 || h.stage >= 3 || s.raidT > 70) { h.st = 'leave'; h.t = 0; return; }
  const a = Math.atan2(h.hz, h.hx) + (h.stage - 1) * 0.55 * (h.id % 2 ? 1 : -1), R = S.light * 0.82 + 1.5, x = Math.cos(a) * R, z = Math.sin(a) * R; const c = S.nav.nearest(x, z, true) ?? 0; if (h.seen <= 0 && walk(S, h, cellX(c), cellZ(c), dt, 1, 1.2)) { h.seen = 0; h.special = Math.max(h.special, 0); h.kb = 0; h.yaw += angDiff(h.yaw, Math.atan2(-h.x, -h.z)) * damp(6, dt); if (h.anim !== 'look') { hset(h, 'look'); } if (h.animT > 5.5) { h.stage++; hset(h, 'idle'); } return; } hset(h, 'idle');
}
function cager(S: Sim, h: Human, dt: number): boolean {
  const s = S.s, mine = s.cages.find((g) => g.puller === h.id);
  if (mine && h.st === 'haul') { let w = s.wagons.find((q) => q.dir === h.dir && !q.out && !q.leaving) ?? s.wagons.find((q) => !q.out && !q.leaving); if (!w) { const [x, z] = spawnAt(h.dir); s.wagons.push((w = { dir: h.dir, x: x * 0.965, z: z * 0.965, yaw: Math.atan2(x, z), hp: 200, max: 200, cages: [], leaving: false, t: 0, out: false })); } hset(h, 'pull'); if (walk(S, h, w.x, w.z, dt, 0.62, 2.9)) { w.cages.push(mine.id); w.t = 0; mine.puller = 0; h.st = 'march'; S.sound('clank', w.x, w.z); return true; } const bx = h.x - Math.sin(h.yaw) * 1.6, bz = h.z - Math.cos(h.yaw) * 1.6; mine.x += (bx - mine.x) * damp(5, dt); mine.z += (bz - mine.z) * damp(5, dt); mine.yaw += angDiff(mine.yaw, h.yaw) * damp(4, dt); return true; }
  if (mine) mine.puller = 0;
  const stray = s.cages.find((g) => !g.held && g.prog >= 1 && !g.puller && !s.wagons.some((w) => w.cages.includes(g.id))); if (stray) { hset(h, 'idle'); if (walk(S, h, stray.x, stray.z, dt, 1, 1.8)) { stray.puller = h.id; h.st = 'haul'; } return true; }
  let c = h.st === 'capture' ? S.creature(h.tgt) : undefined; if (c && c.st !== 'down') { c = undefined; h.st = 'march'; }
  if (!c) { if (quota(S) - s.humans.filter((o) => o !== h && o.st === 'capture').length <= 0) { if (s.cages.some((g) => !g.held)) { hset(h, 'idle'); const w = s.wagons.find((q) => q.dir === h.dir && !q.out); if (w) { walk(S, h, w.x, w.z, dt, 1, 3); return true; } } return follow(S, h, dt); } c = s.creatures.filter((q) => q.st === 'down' && !q.busy && !s.humans.some((o) => o !== h && o.st === 'capture' && o.tgt === q.id)).sort((a, b) => dist2(a.x, a.z, h.x, h.z) - dist2(b.x, b.z, h.x, h.z))[0]; if (!c) return follow(S, h, dt); h.tgt = c.id; h.tk = 'creature'; }
  if (dist2(c.x, c.z, h.x, h.z) > 1.7) { h.st = 'capture'; h.stage = 0; hset(h, 'idle'); walk(S, h, c.x, c.z, dt, 1.1, 1.6); return true; }
  if (h.st !== 'capture' || h.stage < 1) { h.st = 'capture'; h.stage = 1; h.t = 0; S.s.stats.tried = (S.s.stats.tried ?? 0) + 1; S.fx('capture', c.x, c.z); S.toast(`They are putting ${c.name} in a cage.`, { k: 'danger', who: c.id, x: c.x, z: c.z }); S.sound('capture', c.x, c.z); }
  hset(h, 'build'); h.yaw += angDiff(h.yaw, Math.atan2(c.x - h.x, c.z - h.z)) * damp(9, dt); if (Math.floor(h.t * 2) !== Math.floor((h.t - dt) * 2)) { S.fx('spark', c.x, c.z, { y: 0.8, n: 3 }); S.sound('clank', c.x, c.z); }
  const bind = (c.act.n = (c.act.n ?? 0) + dt); if (bind > 5) { S.s.stats.caged = (S.s.stats.caged ?? 0) + 1; c.st = 'caged'; const hp = 70 + s.day * 6, g: Cage = { id: S.id(), who: c.id, x: c.x, z: c.z, yaw: h.yaw, hp, max: hp, prog: 1, puller: h.id, held: false }; s.cages.push(g); h.st = 'haul'; S.sound('cageshut', c.x, c.z); S.fx('capture', c.x, c.z); for (const f of friendsOf(S, c, 30)) { f.grief = 1; S.say(f, 'alert', 2); } }
  return true;
}
/** Cage bearers hang back behind whoever is doing the fighting. */
function follow(S: Sim, h: Human, dt: number): boolean {
  const s = S.s, lead = s.humans.filter((o) => raider(o) && o.kind !== 'cager' && o.kind !== 'scout').sort((a, b) => dist2(a.x, a.z, h.x, h.z) - dist2(b.x, b.z, h.x, h.z))[0]; if (!lead) return false; hset(h, 'idle'); const l = Math.hypot(lead.x, lead.z) || 1, x = lead.x + (lead.x / l) * 3, z = lead.z + (lead.z / l) * 3; const near = s.creatures.find((c) => c.st === 'free' && c.hidden <= 0 && c.alt < 1 && dist2(c.x, c.z, h.x, h.z) < 2.2); if (near) { h.yaw = Math.atan2(near.x - h.x, near.z - h.z); strike(S, h, near); return true; } walk(S, h, x, z, dt, 1, 1.5); return true;
}
function warden(S: Sim, h: Human, dt: number): boolean {
  const s = S.s, hp = h.hp / h.max;
  if (h.stage < 1 && hp < 0.66 || h.stage < 2 && hp < 0.33) { h.stage++; s.raid.waves.push({ t: s.raidT + 1, dir: h.stage === 1 ? 'south' : 'east', units: h.stage === 1 ? { cager: 1, hunter: 2 } : { cager: 1, shield: 1, hunter: 2 }, done: false }); S.sound('horn'); S.toast('The Warden calls for more.', { k: 'danger' }); }
  if (h.anim === 'cast') {
    if (h.animT > 1.3 && h.seen <= 0) { h.seen = 1; if (h.netCd > 0) { S.fx('pulse', h.x, h.z, { r: 8.5, c: '#ff5fc0' }); S.sound('suppress', h.x, h.z); for (const c of s.creatures) if (c.st === 'free' && dist2(c.x, c.z, h.x, h.z) < 8.5) { c.suppressed = 3.4; hurtCreature(S, c, 9); S.say(c, 'dizzy', 2); } } }
    if (h.animT > 1.9) hset(h, 'idle'); return true;
  }
  const near = s.creatures.filter((c) => c.st === 'free' && c.hidden <= 0 && dist2(c.x, c.z, h.x, h.z) < 9);
  if (h.special <= 0 && near.length) { h.special = 13; h.seen = 0; h.netCd = 5; hset(h, 'cast'); h.animT = 0; S.fx('warn', h.x, h.z, { r: 8.5, c: '#ff5fc0' }); S.sound('charge', h.x, h.z); return true; }
  const m = near.filter((c) => c.alt < 1 && dist2(c.x, c.z, h.x, h.z) < 3.4); if (m.length && h.cd <= 0) { h.cd = 2.2; hset(h, 'attack'); h.animT = 0; h.yaw = Math.atan2(m[0].x - h.x, m[0].z - h.z); S.sound('boom', h.x, h.z); S.fx('impact', h.x + Math.sin(h.yaw) * 2, h.z + Math.cos(h.yaw) * 2, { r: 2.2 }); for (const c of m) hurtCreature(S, c, 30 * TUNE.dmg * 0.8, h); return true; }
  if (m.length) { if (h.animT > 0.7) hset(h, 'idle'); return true; } return false;
}
export { TAU };
