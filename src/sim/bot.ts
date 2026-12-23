/** A moderately attentive player, for balance runs and tests. It never uses information a player could not see. */
import { dist2 } from '../core/math';
import { BUILDS, type PlaceKind } from '../data/buildings';
import { DEF } from '../data/species';
import { POIS, toUV, OUTPOST, HALF } from './terrain';
import type { Sim } from './sim';
import type { Creature } from './types';
import { aimFor, blocked, type Aim } from './combat';

export interface BotOpts { ult: boolean; focus: boolean; rescue: boolean; post: boolean; /** Does it put the ring wall up? */ wall?: boolean; /** Does it use chosen moves, and does it pair them up? */ moves?: 'smart' | 'plain' | 'none' }
const PLAN: [PlaceKind, number][] = [['shelter', 1], ['garden', 1], ['workshop', 1], ['shelter', 2], ['stoneyard', 1], ['garden', 2], ['tower', 1], ['pond', 1], ['ward', 1], ['shelter', 3], ['tower', 2]];
export class Bot {
  private t = 0; constructor(public S: Sim, public o: BotOpts = { ult: true, focus: true, rescue: true, post: false }) {}
  private mt = 0;
  /** One choice every two seconds or so, like somebody thinking about it. */
  private fight(dt: number) {
    const S = this.S; if ((this.mt += dt) < 2.4) return; let best: { c: Creature; m: 0 | 1; a: Aim } | null = null; for (const c of S.home) for (const m of [0, 1] as const) if (!c.order && !blocked(S, c, m)) { const a = aimFor(S, c, m); if (!a || (this.o.moves === 'plain' && a.n < 2 && S.rng.chance(0.7))) continue; if (this.o.moves === 'plain') a.v = S.rng.next(); if (!best || a.v > best.a.v) best = { c, m, a }; }
    if (best) { S.use(best.c, best.m); this.mt = 0; }
  }
  tick(dt: number) {
    if (this.S.underAttack && this.o.moves !== 'none') this.fight(dt);
    this.t += dt; if (this.t < 1) return; this.t = 0; const S = this.S, s = S.s;
    if (S.underAttack) {
      if (this.o.ult) for (const c of s.creatures) if (c.st === 'free' && c.level >= 5 && c.charge >= 1) { const n = s.humans.filter((h) => h.st !== 'guard' && h.st !== 'flee' && dist2(h.x, h.z, c.x, c.z) < 13).length; if (n >= 2 || (n && s.creatures.some((q) => q.st === 'down')) || s.humans.some((h) => h.kind === 'warden' && dist2(h.x, h.z, c.x, c.z) < 14)) S.ult(c); }
      if (this.o.focus) { const h = s.humans.find((q) => q.st === 'haul' || q.st === 'capture'); s.focus = h?.id ?? 0; }
      for (const b of s.buildings) if (b.k === 'ward' && !b.cd) { const p = S.bPos(b); if (s.humans.filter((h) => h.st !== 'guard' && dist2(h.x, h.z, p.x, p.z) < 8).length >= 2) S.trigger(b); }
      return;
    }
    if (s.phase === 'night') return;
    for (const c of s.creatures) { if (S.specDue(c)) S.choose(c, S.rng.pick(DEF[c.sp].specs.filter((q) => !c.specs.includes(q.id))).id); if (c.st === 'wild' && c.trust > 0.3) S.offer(c); }
    if (this.o.wall !== false && (!s.ring || s.ring.lvl < s.heart.lvl) && s.buildings.filter((b) => b.built >= 1).length >= 3) S.startRing(); if (s.ring && s.ring.lvl === s.heart.lvl && s.ring.closed && S.canStrengthen() === true && s.res.stone > 40) S.strengthen();
    const want = this.next(); if (!want && s.ring && s.res.wood > 24) for (let i = 0; i < 4; i++) S.pour(); if (want) { const spot = this.spot(want); if (spot && S.canPay(BUILDS[want].cost)) S.place(want, spot[0], spot[1]); }
    if (S.canUpgradeHeart() === true && s.buildings.length >= s.heart.lvl * 3) S.upgradeHeart();
    if (s.heart.lvl >= 2 && !want) for (const b of s.buildings) if (S.canUpgrade(b) === true && S.rng.chance(0.2)) { S.upgrade(b); break; }
    // Jobs: garden first, then stone, workshop, tower.
    for (const k of ['garden', 'stoneyard', 'tower', 'workshop'] as const) for (const b of s.buildings) if (b.k === k && b.built >= 1 && !s.creatures.some((c) => c.job === b.id)) { const c = S.home.filter((q) => q.st === 'free' && q.job === null && !q.busy).sort((a, z) => (DEF[z.sp].jobs[k] ?? 0.65) - (DEF[a.sp].jobs[k] ?? 0.65))[0]; if (c && S.home.filter((q) => q.job === null).length > 1) S.assign(c, b.id); }
    if (s.phase === 'day') {
      const held = s.creatures.some((c) => c.st === 'held');
      if (held && this.o.rescue && s.t > 8 && s.t < 80 && !s.creatures.some((c) => c.busy === 'rescue')) { const fit = S.home.filter((c) => c.st === 'free' && !c.busy && c.hp > S.maxHp(c) * 0.75).sort((a, b) => b.level - a.level); const power = fit.slice(0, 5).reduce((a, c) => a + 1 + c.level * 0.12, 0); if (power > s.guards * 0.72) S.rescue(fit.slice(0, 5).map((c) => c.id)); }
      else if (!held && s.t < 50 && s.day >= 2) { const p = POIS.find((q) => !s.found.includes(q.id)); if (p && !s.creatures.some((c) => c.busy === 'explore')) { const c = S.home.filter((q) => q.st === 'free' && !q.busy && q.job === null)[0]; if (c) S.explore(c, p.id); } }
    }
  }
  private next(): PlaceKind | null {
    const S = this.S, s = S.s; if (s.buildings.some((b) => b.built < 1)) return null; const n: Record<string, number> = {};
    for (const b of s.buildings) n[b.k] = (n[b.k] ?? 0) + 1; for (const [k, c] of PLAN) if ((n[k] ?? 0) < c) return k;
    if (s.res.wood > 40 && s.decor.length < 14) return S.rng.pick(['flowers', 'mushroom', 'sapling', 'lantern'] as const);
    if (S.home.length >= S.capacity && s.res.wood > 60) return 'shelter'; return null;
  }
  private spot(k: PlaceKind): [number, number] | null { const S = this.S; let best: [number, number] | null = null, bd = 1e9; for (let i = 0; i < 90; i++) { const cx = S.rng.int(32 - 15, 32 + 14), cz = S.rng.int(32 - 15, 32 + 14); const x = cx * 2 + 1 - HALF, z = cz * 2 + 1 - HALF, d = Math.abs(Math.hypot(x, z) - (k === 'tower' ? 9 : 7)) + S.rng.next(); if (d < bd && S.canPlace(k, cx, cz) === true) { bd = d; best = [cx, cz]; } } return best; }
}
export { toUV, OUTPOST };
