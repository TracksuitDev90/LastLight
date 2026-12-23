/**
 * Elemental interactions. There are no hard-coded pairs of creatures here: abilities leave physical things on the ground
 * (fire, water, fog, roots, lava, stone), and each new effect asks what it has landed on.
 */
import type { Sim } from './sim';
import type { Zone, ZoneKind } from './types';
import { dist2 } from '../core/math';
import { hurtHuman, shove } from './battle';
import { mark } from './combat';

export type Element = 'fire' | 'water' | 'earth' | 'wind' | 'nature' | 'fog' | 'storm' | 'magma';

export function zone(S: Sim, k: ZoneKind, x: number, z: number, r: number, ttl: number, by: number, d = 0, vx = 0, vz = 0): Zone {
  // Merge with a like zone on the same spot instead of stacking.
  const same = S.s.zones.find((q) => q.k === k && k !== 'pillar' && k !== 'tornado' && dist2(q.x, q.z, x, z) < Math.max(q.r, r) * 0.6);
  if (same) { same.ttl = Math.max(same.ttl, ttl); same.max = Math.max(same.max, same.ttl); same.r = Math.min(7, Math.max(same.r, r) + 0.12); same.d = Math.max(same.d, d); return same; }
  const q: Zone = { id: S.id(), k, x, z, r, ttl, max: ttl, by, vx, vz, tick: 0, d }; S.s.zones.push(q);
  if (k === 'pillar' || k === 'obsidian') S.navDirty = true;
  if (S.s.zones.length > 60) S.s.zones.shift();
  return q;
}

export function react(S: Sim, el: Element, x: number, z: number, r: number, by: number, dirx = 0, dirz = 0) {
  const s = S.s;
  for (const q of s.zones.slice()) {
    const d = dist2(q.x, q.z, x, z); if (d > q.r + r || q.ttl <= 0) continue;
    const people = (rad: number) => s.humans.filter((h) => h.st !== 'gone' && h.st !== 'flee' && dist2(h.x, h.z, q.x, q.z) < rad);
    if (el === 'fire' || el === 'magma') {
      if (q.k === 'water') {
        q.ttl = 0;
        if (el === 'magma') { zone(S, 'obsidian', q.x, q.z, Math.min(1.7, q.r * 0.7), 14, by); S.fx('steam', q.x, q.z, { n: 14 }); S.synergy('obsidian', q.x, q.z); }
        else { zone(S, 'steam', q.x, q.z, q.r * 1.15, 5, by, 9); S.fx('steam', q.x, q.z, { n: 18 }); S.sound('hiss', q.x, q.z); S.synergy('steam', q.x, q.z); }
      } else if (q.k === 'roots' || q.k === 'forest') { zone(S, 'fire', q.x, q.z, q.r, 4.5, by, 14); if (q.k === 'roots') q.ttl = Math.min(q.ttl, 1.4); S.synergy('bonfire', q.x, q.z); }
      else if (q.k === 'fog' && !(q.tick < 0)) { q.tick = -4; zone(S, 'fire', q.x, q.z, 1.7, 5, by, 12); for (const h of people(q.r + 6)) { h.blind = Math.max(h.blind, 2.6); h.gx = q.x; h.gz = q.z; h.seen = 2.6; } S.fx('lure', q.x, q.z, { r: q.r }); S.synergy('lure', q.x, q.z); }
    } else if (el === 'wind') {
      if (q.k === 'fire' || q.k === 'ring') { const l = Math.hypot(dirx, dirz) || 1; zone(S, 'fire', q.x + (dirx / l) * (q.r + 1.4), q.z + (dirz / l) * (q.r + 1.4), Math.min(3.2, q.r * 1.2), 4, by, 11, dirx * 0.12, dirz * 0.12); S.fx('embers', q.x, q.z, { n: 12, x2: dirx, z2: dirz }); S.synergy('wildfire', q.x, q.z); }
      else if (q.k === 'lava') { const l = Math.hypot(dirx, dirz) || 1; for (let i = 0; i < 4; i++) { const a = (i - 1.5) * 0.5, c = Math.cos(a), n = Math.sin(a), ux = (dirx * c - dirz * n) / l, uz = (dirx * n + dirz * c) / l; zone(S, 'fire', q.x + ux * (3 + i), q.z + uz * (3 + i), 1, 3.5, by, 10); } S.fx('embers', q.x, q.z, { n: 22, x2: dirx, z2: dirz }); S.synergy('embers', q.x, q.z); }
      else if (q.k === 'fog' || q.k === 'steam') { q.r = Math.min(7, q.r * 1.3); q.vx += dirx * 0.1; q.vz += dirz * 0.1; q.ttl += 1.5; if (q.k === 'fog') S.synergy('driftfog', q.x, q.z); }
    } else if (el === 'water') {
      if (q.k === 'lava') { q.ttl = 0; zone(S, 'obsidian', q.x, q.z, Math.min(1.7, q.r * 0.8), 14, by); S.fx('steam', q.x, q.z, { n: 14 }); S.sound('hiss', q.x, q.z); S.synergy('obsidian', q.x, q.z); }
      else if (q.k === 'fire') { q.ttl = 0; zone(S, 'steam', q.x, q.z, q.r * 1.2, 5, by, 9); S.fx('steam', q.x, q.z, { n: 14 }); S.synergy('steam', q.x, q.z); }
      else if (q.k === 'roots') { q.r = Math.min(5.5, q.r * 1.4); q.ttl += 2; S.fx('bloom', q.x, q.z); S.synergy('overgrow', q.x, q.z); }
    } else if (el === 'earth') {
      if (q.k === 'water') { q.k = 'mud'; q.ttl = Math.max(q.ttl, 9); q.r *= 1.2; S.fx('soil', q.x, q.z, { n: 16 }); S.synergy('mud', q.x, q.z); }
    } else if (el === 'storm') {
      if (q.k === 'water' || q.k === 'mud') { const hit = people(q.r + 0.4); for (const h of hit) { hurtHuman(S, h, 17, by, 'storm'); h.stun = Math.max(h.stun, 0.7); S.fx('arc', x, z, { x2: h.x, z2: h.z }); } S.fx('electric', q.x, q.z, { r: q.r }); if (hit.length) S.synergy('conduct', q.x, q.z); }
      else if (q.k === 'fog') { const h = people(q.r + 4).sort(() => S.rng.next() - 0.5)[0]; if (h) { S.fx('bolt', h.x, h.z); hurtHuman(S, h, 20, by, 'storm'); S.synergy('cloudstrike', q.x, q.z); } }
      else if (q.k === 'pillar' || q.k === 'obsidian') { const hit = people(4.4); for (const h of hit) { S.fx('arc', q.x, q.z, { y: 1.6, x2: h.x, z2: h.z }); hurtHuman(S, h, 15, by, 'storm'); } if (hit.length) S.synergy('conductor', q.x, q.z); }
    } else if (el === 'nature') {
      if (q.k === 'fog') { for (const h of people(q.r + 0.5)) if (h.root > 0) h.root += 1.8; S.synergy('ambush', q.x, q.z); }
      else if (q.k === 'water') { const f = s.zones.find((o) => o.k === 'roots' && dist2(o.x, o.z, x, z) < 1); if (f) { f.r = Math.min(5.5, f.r * 1.4); f.ttl += 2; } S.synergy('overgrow', q.x, q.z); }
    } else if (el === 'fog') {
      if (q.k === 'fire' && s.zones.some((o) => o.k === 'fog' && dist2(o.x, o.z, q.x, q.z) < o.r + 2)) { for (const h of people(9)) { h.blind = Math.max(h.blind, 2.6); h.gx = q.x; h.gz = q.z; h.seen = 2.6; } S.fx('lure', q.x, q.z, { r: 3 }); S.synergy('lure', q.x, q.z); }
    }
  }
  if (el === 'nature') for (const b of s.buildings) { if (b.k !== 'wall' && b.k !== 'gate') continue; const p = S.bPos(b); if (dist2(p.x, p.z, x, z) < r + 2.4 && b.hp < S.bMax(b)) { b.hp = Math.min(S.bMax(b), b.hp + 30); S.fx('bloom', p.x, p.z); if (S.has('earth') || b.lvl > 1) S.synergy('rootwall', p.x, p.z); } }
}

/** What standing in each thing does, twice a second. */
export function zoneTick(S: Sim, dt: number) {
  const s = S.s; let dirty = false;
  for (const q of s.zones) {
    q.ttl -= dt; q.x += q.vx * dt; q.z += q.vz * dt; if (q.k !== 'tornado') { q.vx *= 1 - dt * 0.8; q.vz *= 1 - dt * 0.8; }
    if (q.ttl <= 0) { if (q.k === 'pillar' || q.k === 'obsidian') { dirty = true; S.fx('dust', q.x, q.z, { n: 8, r: q.r }); } continue; }
    if (q.k === 'tornado') { const t = nearestCrowd(S, q.x, q.z); if (t) { const d = dist2(t.x, t.z, q.x, q.z) || 1; q.vx += ((t.x - q.x) / d) * dt * 7; q.vz += ((t.z - q.z) / d) * dt * 7; const v = Math.hypot(q.vx, q.vz); if (v > 3.6) { q.vx *= 3.6 / v; q.vz *= 3.6 / v; } } }
    q.tick += dt; const every = q.k === 'storm' ? 0.36 : 0.5; if (q.tick < every) continue; q.tick -= every;
    const hs = s.humans.filter((h) => h.st !== 'gone' && h.st !== 'flee' && dist2(h.x, h.z, q.x, q.z) < q.r + 0.35);
    switch (q.k) {
      case 'fire': for (const h of hs) { hurtHuman(S, h, q.d * 0.5, q.by, 'fire', true); h.burn = Math.max(h.burn, 1.6); h.burnD = Math.max(h.burnD, 5); } break;
      case 'ring': for (const h of hs) if (dist2(h.x, h.z, q.x, q.z) > q.r - 1.5) { hurtHuman(S, h, q.d * 0.5, q.by, 'fire', true); h.burn = Math.max(h.burn, 2); h.burnD = Math.max(h.burnD, 6); shove(S, h, h.x - q.x, h.z - q.z, 1.6); } break;
      case 'lava': for (const h of hs) { hurtHuman(S, h, q.d * 0.5, q.by, 'magma', true); h.slow = Math.max(h.slow, 0.8); h.armor = Math.max(0, h.armor - 0.05); } break;
      case 'steam': for (const h of hs) { hurtHuman(S, h, q.d * 0.5, q.by, 'fire', true); h.blind = Math.max(h.blind, 0.9); h.armor = Math.max(0, h.armor - 0.015); } break;
      case 'water': for (const h of hs) { h.wet = 3; h.slow = Math.max(h.slow, 0.4); h.burn = 0; mark(S, h, 'water', q.by); } break;
      case 'mud': for (const h of hs) { h.slow = Math.max(h.slow, 0.9); if (h.armor > 0.1) h.root = Math.max(h.root, 0.45); } break;
      case 'fog': for (const h of hs) { h.blind = Math.max(h.blind, 0.8); mark(S, h, 'fog', q.by); } break;
      case 'roots': for (const h of hs) hurtHuman(S, h, q.d * 0.5, q.by, 'nature', true); break;
      case 'forest': for (const h of hs) { h.root = Math.max(h.root, 0.7); hurtHuman(S, h, q.d * 0.5, q.by, 'nature', true); } for (const c of s.creatures) if (c.st === 'free' && dist2(c.x, c.z, q.x, q.z) < q.r) c.hp = Math.min(S.maxHp(c), c.hp + S.maxHp(c) * 0.02); break;
      case 'tornado': for (const h of hs) { hurtHuman(S, h, q.d * 0.5, q.by, 'wind', true); shove(S, h, S.rng.range(-1, 1) + q.vx * 0.3, S.rng.range(-1, 1) + q.vz * 0.3, 9, 5.5); } react(S, 'wind', q.x, q.z, 1, q.by, q.vx, q.vz); break;
      case 'storm': { const a = S.rng.next() * 6.283, rr = q.r * Math.sqrt(S.rng.next()), t = hs.length && S.rng.chance(0.75) ? S.rng.pick(hs) : { x: q.x + Math.cos(a) * rr, z: q.z + Math.sin(a) * rr }; S.fx('bolt', t.x, t.z); S.sound('zap', t.x, t.z); for (const h of s.humans) if (h.st !== 'flee' && h.st !== 'gone' && dist2(h.x, h.z, t.x, t.z) < 1.5) { hurtHuman(S, h, q.d, q.by, 'storm'); h.stun = Math.max(h.stun, 0.35); } react(S, 'storm', t.x, t.z, 0.8, q.by); break; }
    }
  }
  const n = s.zones.length; s.zones = s.zones.filter((q) => q.ttl > 0); if (n !== s.zones.length && dirty) S.navDirty = true;
}
export function nearestCrowd(S: Sim, x: number, z: number, max = 26) {
  let best: { x: number; z: number } | null = null, bs = -1; const hs = S.s.humans.filter((h) => h.st !== 'gone' && h.st !== 'flee' && dist2(h.x, h.z, x, z) < max);
  for (const h of hs) { let n = 0; for (const o of hs) if (dist2(o.x, o.z, h.x, h.z) < 4) n++; const v = n + (h.kind === 'warden' ? 3 : 0) + (h.st === 'haul' ? 2 : 0) - dist2(h.x, h.z, x, z) * 0.07; if (v > bs) { bs = v; best = { x: h.x, z: h.z }; } }
  return best;
}
