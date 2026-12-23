/** What each elemental does simply because of what it is. Nobody asks them to. */
import { TAU, angDiff, clamp, damp, dist2 } from '../core/math';
import { HALF, streamLine, toXZ, waterDepth } from './terrain';
import type { Sim } from './sim';
import type { ActKind, Creature } from './types';
import { act, addBond, around, decorNear, endAct, face, go, halt, remember, setAnim, tick } from './life';

export const HABITS: ActKind[] = ['kindle', 'dance', 'surf', 'shower', 'burrow', 'juggle', 'soar', 'whirl', 'bloom', 'grow', 'phase', 'veil', 'dash', 'discharge', 'simmer', 'vent'];
const garden = (S: Sim) => S.s.buildings.find((b) => b.k === 'garden' && b.built >= 1);
const lanterns = (S: Sim) => S.s.decor.filter((d) => d.k === 'lantern').map((d) => ({ x: d.cx * 2 + 1 - HALF, z: d.cz * 2 + 1 - HALF }));
const near = (S: Sim, c: Creature, r: number) => S.s.creatures.filter((o) => o !== c && o.st === 'free' && !o.busy && o.alt < 0.2 && dist2(o.x, o.z, c.x, c.z) < r);

/** Offers this creature's own habits to its list of possible free-time things. */
export function habits(S: Sim, c: Creature, calm: boolean, o: [() => void, number][]) {
  const s = S.s, r = S.rng, dark = s.phase === 'dusk' || s.phase === 'night', add = (k: ActKind, dur: number, w: number, at?: { x: number; z: number }) => w > 0 && o.push([() => act(c, k, dur, { ...(at ?? {}) }), w]);
  const spot = (a = 1, b = 6) => around(S, c.x, c.z, a, b);
  switch (c.sp) {
    case 'fire': if (!S.raining) { add('dance', 11, c.mood > 40 ? 2.4 : 0.4, around(S, 0, 0, 4, 9)); const l = lanterns(S); if (l.length) add('kindle', 34, dark ? 6 : 0.7); } break;
    case 'water': { add('surf', 15, c.mood > 35 ? 3.2 : 0.8, spot(5, 12)); const g = garden(S), f = decorNear(S, 'flowers', c.x, c.z), t = g ? S.bPos(g) : f; if (t && !S.raining) add('shower', 16, 2.4, t); break; }
    case 'earth': add('burrow', 22, 2.6, around(S, 0, 0, 5, 13)); add('juggle', 11, 1.8, spot(1, 4)); break;
    case 'wind': add('soar', 12, 3); add('whirl', 10, 2.2, spot(2, 8)); break;
    case 'nature': { add('bloom', 18, 2.6, spot(3, 9)); const g = garden(S); if (g) add('grow', 16, 1.8, S.bPos(g)); break; }
    case 'fog': add('phase', 14, 3); add('veil', 18, calm || s.weather === 'mist' ? 4 : 1.2, spot(2, 8)); break;
    case 'storm': { add('dash', 9, 2.6); const l = r.chance(0.6) ? lanterns(S)[0] : undefined; add('discharge', 14, 1.6 + (S.raining ? 3 : 0) + (c.mood < 45 ? 1.6 : 0), l ? { x: l.x + 1.2, z: l.z + 0.9 } : around(S, 0, 0, 6, 13)); break; }
    case 'magma': if (!S.raining) add('simmer', 20, 2.6, spot(1, 6)); add('vent', 9, 1.7, spot(1, 4)); break;
  }
}

/** True if this act belonged here and was carried on. */
export function habit(S: Sim, c: Creature, dt: number): boolean {
  const q = c.act, r = S.rng, s = S.s;
  // Most begin with a walk to somewhere good.
  const reach = (mul = 0.8, nearBy = 0.7) => { if (q.stage) return true; setAnim(c, 'idle', 'happy'); if (q.x === undefined || go(S, c, q.x, q.z!, mul, dt, nearBy) || q.t > 9) { q.stage = 1; q.t = 0; } return false; };
  const crowd = (rad: number, f: (o: Creature) => void) => { for (const o of near(S, c, rad)) if (['idle', 'wander', 'sit'].includes(o.act.k)) f(o); };
  switch (q.k) {
    case 'kindle': {
      const l = lanterns(S); if (!l.length) { endAct(S, c); return true; } if (q.n === undefined) { q.n = 0; const o = l.sort((a, b) => dist2(a.x, a.z, c.x, c.z) - dist2(b.x, b.z, c.x, c.z))[0]; q.x = o.x; q.z = o.z; }
      if (!q.stage) { setAnim(c, 'idle', 'joy'); if (go(S, c, q.x!, q.z!, 1.15, dt, 1.25)) { q.stage = 1; q.id = q.t; } else if (q.t > 28) endAct(S, c); return true; }
      halt(c, dt); face(c, q.x!, q.z!, dt); const t = q.t - (q.id ?? 0); setAnim(c, t < 0.8 ? 'inspect' : t < 1.4 ? 'attack' : 'cheer', t < 0.8 ? 'focus' : 'joy'); if (t > 1.1 && t - dt <= 1.1) { S.fx('kindle', q.x!, q.z!); S.sound('kindle', q.x!, q.z!); }
      if (t > 2.6) { q.n!++; const o = l.filter((p) => dist2(p.x, p.z, q.x!, q.z!) > 1).sort((a, b) => dist2(a.x, a.z, c.x, c.z) - dist2(b.x, b.z, c.x, c.z))[(q.n! - 1) % Math.max(1, l.length - 1)]; if (!o || q.n! > 2) { if (r.chance(0.2)) remember(S, c, 'Lit every lantern before anyone asked.'); endAct(S, c); } else { q.x = o.x; q.z = o.z; q.stage = 0; } } return true;
    }
    case 'dance':
      if (!reach(1)) return true; halt(c, dt); setAnim(c, q.t % 2.2 < 1.3 ? 'spin' : 'cheer', 'joy'); if (tick(q, dt, 1.1)) S.sound('kindle', c.x, c.z); crowd(8, (o) => { o.look = { x: c.x, z: c.z }; if (q.t > 2 && r.chance(dt * 0.25) && o.sp !== 'water') { act(o, 'cheer', 1.8); addBond(S, c, o, 0.8); } }); if (q.t > 6.4) { S.fx('kindle', c.x, c.z); c.mood = Math.min(100, c.mood + 3); endAct(S, c); } return true;
    case 'surf': {
      if (!q.stage) { q.stage = 1; q.n = 0; S.fx('splash', c.x, c.z, { n: 16 }); S.sound('splash', c.x, c.z); }
      setAnim(c, 'idle', 'joy'); if (go(S, c, q.x!, q.z!, 1.95, dt, 1.1) || tick(q, dt, 3.4)) { q.n!++; S.fx('splash', c.x, c.z, { n: 9 }); const k = r.pick(streamLine.filter(([, v]) => v > -18 && v < 22)), [bx, bz] = toXZ(k[0], k[1]); const p = q.n === 2 && S.nav.walkable(bx, bz) ? { x: bx, z: bz } : around(S, c.x * 0.75, c.z * 0.75, 5, 10); q.x = p.x; q.z = p.z; }
      if (q.t > 9) { setAnim(c, 'spin', 'joy'); S.fx('splash', c.x, c.z, { n: 20 }); S.sound('splash', c.x, c.z); act(c, 'cheer', 1.6); } return true;
    }
    case 'shower': {
      if (!reach(0.9, 2.5)) return true; halt(c, dt); face(c, q.x!, q.z!, dt); setAnim(c, 'splash', 'happy'); if (c.animT > 1.5) c.animT = 0; if (tick(q, dt, 0.75)) { S.fx('shower', c.x, c.z, { x2: q.x!, z2: q.z!, y: 0.9 }); if (tick(q, dt, 1.5)) S.sound('splash', q.x!, q.z!); }
      const g = garden(S); if (g && dist2(S.bPos(g).x, S.bPos(g).z, q.x!, q.z!) < 2) g.out += dt * 0.05; if (q.t > 6) { S.fx('rainbow', q.x!, q.z!); if (r.chance(0.15)) remember(S, c, 'Made a rainbow. It was an accident, but everyone clapped.'); act(c, 'cheer', 1.8); } return true;
    }
    case 'burrow': {
      if (!q.stage) { halt(c, dt); setAnim(c, 'dig', 'focus'); if (tick(q, dt, 0.3)) S.fx('soil', c.x, c.z, { n: 6 }); if (q.t > 0.9) { q.stage = 1; S.sound('rumble', c.x, c.z); } return true; }
      if (q.stage === 1) { c.alt = Math.max(-1.9, c.alt - dt * 4.5); setAnim(c, 'bury', 'focus'); if (c.alt < -1.2) go(S, c, q.x!, q.z!, 1.7, dt); if ((c.alt < -1.8 && dist2(c.x, c.z, q.x!, q.z!) < 0.7) || q.t > 13) { q.stage = 2; q.n = q.t; S.fx('erupt', c.x, c.z, { c: 'earth' }); S.sound('rumble', c.x, c.z); for (const o of near(S, c, 3.2)) { S.say(o, 'alert', 1.2); if (o.act.k === 'sit' || o.act.k === 'idle') { o.look = { x: c.x, z: c.z }; setAnim(o, 'alert', 'shock'); } } } return true; }
      halt(c, dt); c.alt = Math.min(0, c.alt + dt * 6.5); const u = q.t - q.n!; setAnim(c, u < 0.5 ? 'hop' : u < 1.4 ? 'shake' : 'sit', u < 1.4 ? 'joy' : 'smug'); if (u > 3) { if (r.chance(0.15)) remember(S, c, 'Came up in completely the wrong place.'); endAct(S, c); } return true;
    }
    case 'juggle':
      if (!reach(0.7)) return true; halt(c, dt); setAnim(c, q.t < 5.4 ? 'juggle' : 'sit', q.t < 5.4 ? 'focus' : 'smug'); crowd(6, (o) => { o.look = { x: c.x, z: c.z }; }); if (q.t > 5.4 && q.t - dt <= 5.4) { S.fx('dust', c.x, c.z, { n: 12, r: 1.2 }); S.sound('thud', c.x, c.z); } if (q.t > 7.5) endAct(S, c); return true;
    case 'soar': {
      if (!q.stage) { q.stage = 1; q.x = c.x; q.z = c.z; q.n = r.next() * TAU; S.sound('gust', c.x, c.z); }
      const T = q.t, up = clamp(T * 0.7) * clamp((8.4 - T) * 0.8), k = damp(4, dt), a = q.n! + T * 1.35, rad = 3.2 * up, tx = q.x! * 0.92 + Math.cos(a) * rad, tz = q.z! * 0.92 + Math.sin(a * 2) * rad * 0.62, h = up * (2.5 + Math.sin(T * 1.9) * 1.1); const ox = c.x, oz = c.z; c.x += (tx - c.x) * k; c.z += (tz - c.z) * k; c.alt += (h - c.alt) * k; c.vx = c.vz = 0; if (Math.hypot(c.x - ox, c.z - oz) > 0.004) c.yaw += angDiff(c.yaw, Math.atan2(c.x - ox, c.z - oz)) * damp(9, dt);
      setAnim(c, T > 4 && T < 4.7 ? 'spin' : 'idle', 'joy'); if (T > 8.4 && c.alt < 0.3) { c.alt = 0; const p = S.nav.walkable(c.x, c.z) ? c : around(S, c.x * 0.9, c.z * 0.9, 0, 3); c.x = p.x; c.z = p.z; S.fx('leaves', c.x, c.z, { n: 10 }); endAct(S, c); } return true;
    }
    case 'whirl': {
      if (!reach(1.1)) return true; halt(c, dt); setAnim(c, 'spin', 'joy'); if (tick(q, dt, 0.4)) S.fx('leaves', c.x, c.z, { n: 5 }); if (q.t < dt * 1.5) S.sound('gust', c.x, c.z);
      const B = s.ball; if (B && dist2(B.x, B.z, c.x, c.z) < 3 && tick(q, dt, 1)) S.phys.push(B.id, r.range(-2, 2), 5, r.range(-2, 2)); crowd(3.4, (o) => { if (q.t > 0.6) { setAnim(o, 'shake', 'joy'); o.look = { x: c.x, z: c.z }; } }); if (q.t > 4.2) { S.fx('leaves', c.x, c.z, { n: 18 }); act(c, 'cheer', 1.2); } return true;
    }
    case 'bloom': {
      if (!q.stage) { q.stage = 1; q.n = 0; } setAnim(c, 'idle', 'happy'); if (go(S, c, q.x!, q.z!, 0.62, dt)) { q.n!++; const p = around(S, c.x, c.z, 1.6, 4); q.x = p.x; q.z = p.z; } if (tick(q, dt, 1.3)) S.fx('sprouts', c.x, c.z, { n: 3, r: 0.8 });
      if (q.t > 10) { S.fx('sprouts', c.x, c.z, { n: 16, r: 1.7 }); S.fx('bloom', c.x, c.z); S.sound('bloom', c.x, c.z); if (r.chance(0.2)) remember(S, c, 'Left a trail of daisies all the way home.'); act(c, 'cheer', 1.8); } return true;
    }
    case 'grow': { if (!reach(0.75, 2.4)) return true; halt(c, dt); face(c, q.x!, q.z!, dt); setAnim(c, q.t < 4 ? 'pet' : 'cheer', q.t < 4 ? 'love' : 'joy'); if (tick(q, dt, 1)) S.fx('sprouts', q.x!, q.z!, { n: 3, r: 1.6 }); const g = garden(S); if (g) g.out += dt * 0.08; if (q.t > 5.4) endAct(S, c); return true; }
    case 'phase': {
      if (!q.stage) { halt(c, dt); setAnim(c, 'peek', 'neutral'); c.dissolve = Math.min(1.02, q.t * 1.3); if (tick(q, dt, 0.25)) S.fx('wisp', c.x, c.z); if (c.dissolve > 0.98) { q.stage = 1; const o = r.chance(0.7) ? near(S, c, 30)[0] : undefined, p = o ? around(S, o.x - Math.sin(o.yaw) * 1.9, o.z - Math.cos(o.yaw) * 1.9, 0, 1) : around(S, 0, 0, 5, 12); q.x = p.x; q.z = p.z; q.who = o?.id; q.n = q.t; } return true; }
      if (q.stage === 1) { c.dissolve = 1.02; if (go(S, c, q.x!, q.z!, 2.6, dt, 0.8) || q.t - q.n! > 4) { q.stage = 2; q.n = q.t; S.fx('wisp', c.x, c.z); } return true; }
      halt(c, dt); const o = q.who !== undefined ? S.creature(q.who) : null, u = q.t - q.n!; if (o) face(c, o.x, o.z, dt); setAnim(c, 'peek', u > 1.6 ? 'smug' : 'neutral'); if (o && u > 1.3 && u - dt <= 1.3 && o.st === 'free' && dist2(o.x, o.z, c.x, c.z) < 3.4) { S.say(o, S.bond(o.id, c.id) > 40 ? 'heart' : 'alert', 1.4); if (['idle', 'sit', 'wander'].includes(o.act.k)) { face(o, c.x, c.z, 1); setAnim(o, 'alert', 'shock'); } addBond(S, c, o, 1.6); } if (u > 3.6) endAct(S, c); return true;
    }
    case 'veil': if (!reach(0.7)) return true; halt(c, dt); setAnim(c, 'sit', 'sleepy'); if (tick(q, dt, 2.2)) S.fx('wisp', c.x, c.z); if (q.t > 13) endAct(S, c); return true;
    case 'dash': {
      halt(c, dt); if (q.n === undefined) { q.n = 0; q.id = 0; } const u = q.t - q.id!; setAnim(c, u < 0.42 ? 'alert' : 'idle', u < 0.42 ? 'focus' : 'smug');
      if (u > 0.5) { let best: { x: number; z: number } | null = null; for (let i = 0; i < 10 && !best; i++) { const a = r.next() * TAU, d = r.range(2.6, 5), x = c.x * 0.9 + Math.cos(a) * d, z = c.z * 0.9 + Math.sin(a) * d; if (S.nav.walkable(x, z) && waterDepth(x, z) < 0.1) best = { x, z }; } if (best) { S.fx('dash', c.x, c.z, { x2: best.x, z2: best.z }); S.sound('zap', best.x, best.z); c.yaw = Math.atan2(best.x - c.x, best.z - c.z); c.x = best.x; c.z = best.z; } q.id = q.t; if (++q.n! > 3) { act(c, 'sit', 4); if (r.chance(0.12)) remember(S, c, 'Was here. Then there. Then here again.'); } } return true;
    }
    case 'discharge': {
      if (!reach(0.8)) return true; halt(c, dt); setAnim(c, q.t < 2.8 ? 'cast' : 'sit', q.t < 2.8 ? 'angry' : 'love'); if (c.animT > 0.6 && q.t < 2.4) c.animT = 0.3; if (q.t > 2.6 && q.t - dt <= 2.6) { S.fx('bolt', c.x, c.z); S.sound('zap', c.x, c.z); for (const l of lanterns(S)) if (dist2(l.x, l.z, c.x, c.z) < 7) S.fx('arc', c.x, c.z, { x2: l.x, z2: l.z, y: 1.2 }); for (const o of near(S, c, 6)) { if (o.sp === 'fog' || r.chance(0.5)) S.say(o, o.sp === 'fog' ? 'heart' : 'alert', 1.2); if (o.sp === 'fog') addBond(S, c, o, 2); } c.mood = Math.min(100, c.mood + 9); } if (q.t > 5) endAct(S, c); return true;
    }
    case 'simmer': if (!reach(0.7)) return true; halt(c, dt); setAnim(c, 'sit', 'love'); if (tick(q, dt, 3)) S.fx('steam', c.x, c.z, { n: 3 }); if (q.t > 11 || S.raining) { if (r.chance(0.15)) remember(S, c, 'Had a bath. Do not go near that bit of grass.'); endAct(S, c); } return true;
    case 'vent': if (!reach(0.7)) return true; halt(c, dt); setAnim(c, q.t < 1.5 ? 'cast' : q.t < 3 ? 'hurt' : 'sit', q.t < 0.9 ? 'dizzy' : q.t < 3 ? 'shock' : 'sad'); if (q.t > 0.75 && q.t - dt <= 0.75) { S.fx('erupt', c.x, c.z, { c: 'magma' }); S.sound('rumble', c.x, c.z); for (const o of near(S, c, 5)) if (r.chance(0.5)) S.say(o, o.sp === 'fire' ? 'heart' : 'alert', 1.2); } if (q.t > 2 && q.t - dt <= 2) S.say(c, 'sweat', 2); if (q.t > 4.6) endAct(S, c); return true;
  }
  return false;
}
