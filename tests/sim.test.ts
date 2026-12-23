import { describe, expect, it } from 'vitest';
import { Sim, freshState } from '../src/sim/sim';
import { SimplePhys } from '../src/sim/phys';
import { Bot } from '../src/sim/bot';
import { react, zone } from '../src/sim/reactions';
import { taken } from '../src/sim/battle';
import type { State } from '../src/sim/types';
import type { Species } from '../src/data/species';

const make = (a: Species = 'fire', b: Species = 'earth', seed = 5) => { const S = new Sim(freshState(seed), new SimplePhys()); S.begin(a, b); return S; };
const run = (S: Sim, sec: number, bot?: Bot) => { for (let i = 0; i < sec * 30; i++) { S.step(1 / 30); bot?.tick(1 / 30); S.ev.length = 0; } };

describe('settlement', () => {
  it('two starters meet at the Heartlight and end up acquainted', () => { const S = make(); run(S, 30); expect(S.s.intro).toBe(0); expect(S.bond(S.home[0].id, S.home[1].id)).toBeGreaterThan(8); expect(Math.hypot(S.home[0].x, S.home[0].z)).toBeLessThan(16); });
  it('refuses to build outside the light, on the heart, or on top of something', () => { const S = make(); expect(S.canPlace('shelter', 2, 2)).not.toBe(true); expect(S.canPlace('shelter', 32, 32)).not.toBe(true); let ok: [number, number] | null = null; for (let x = 24; x < 40 && !ok; x++) for (let z = 24; z < 40 && !ok; z++) if (S.canPlace('garden', x, z) === true) ok = [x, z]; expect(ok).toBeTruthy(); expect(S.place('garden', ...ok!)).toBe(true); expect(S.canPlace('garden', ...ok!)).not.toBe(true); });
  it('creatures build things without being told to', () => { const S = make(); run(S, 20); for (let x = 26; x < 40; x++) { if (S.place('garden', x, 28) === true) break; } expect(S.s.buildings.length).toBe(1); run(S, 60); expect(S.s.buildings[0].built).toBe(1); });
});

describe('a save made in the middle of a night', () => {
  it('continues exactly where it left off', () => {
    const S = make('water', 'wind', 9), bot = new Bot(S); while (!(S.s.day === 2 && S.s.phase === 'night' && S.s.t > 20)) run(S, 1, bot);
    const save = S.save(), A = new Sim(JSON.parse(save) as State, new SimplePhys()), B = new Sim(JSON.parse(save) as State, new SimplePhys()); run(A, 25); run(B, 25); expect(A.save()).toBe(B.save()); expect(A.s.day).toBeGreaterThanOrEqual(2);
  });
});

describe('elements', () => {
  it('fire on water makes steam, lava on water makes stone, wind spreads fire', () => {
    const S = make(); zone(S, 'water', 5, 5, 1.5, 9, 0); react(S, 'fire', 5, 5, 1, 0); expect(S.s.zones.some((z) => z.k === 'steam' && z.ttl > 0)).toBe(true);
    S.s.zones = []; zone(S, 'water', 5, 5, 1.5, 9, 0); react(S, 'magma', 5, 5, 1, 0); expect(S.s.zones.some((z) => z.k === 'obsidian')).toBe(true);
    S.s.zones = []; zone(S, 'fire', 5, 5, 1.5, 9, 0); react(S, 'wind', 5, 5, 1, 0, 6, 0); expect(S.s.zones.filter((z) => z.k === 'fire').length).toBe(2);
    expect(S.s.synergies).toEqual(expect.arrayContaining(['steam', 'obsidian', 'wildfire']));
  });
});

describe('being taken', () => {
  it('leaves friends grieving, and a rescue brings them home closer than before', () => {
    const S = make('fire', 'earth', 3); run(S, 25); const [a, b] = S.home; S.s.bonds[`${a.id}-${b.id}`] = { v: 70, rival: false }; for (const sp of ['water', 'wind'] as const) S.join(S.spawnWild(sp), null); for (const c of S.home) { c.level = 8; c.hp = S.maxHp(c); }
    taken(S, b); expect(b.st).toBe('held'); expect(a.grief).toBeGreaterThan(0); const mood = a.mood; S.s.guards = 2; S.staffOutpost();
    expect(S.rescue(S.home.filter((c) => c !== b).map((c) => c.id))).toBe(true); for (let i = 0; i < 110 && b.st === 'held'; i++) run(S, 1); expect(b.st).toBe('free'); expect(a.grief).toBe(0); expect(a.mood).toBeGreaterThan(mood); expect(S.bond(a.id, b.id)).toBeGreaterThan(70);
  });
  it('never empties the settlement', () => { const S = make('wind', 'water', 4), bot = new Bot(S, { ult: false, focus: false, rescue: false, post: false }); for (let i = 0; i < 1500 && S.s.day < 6; i++) { run(S, 1, bot); if (S.s.over === 'lost') S.retry(); expect(S.home.filter((c) => c.st !== 'held').length).toBeGreaterThanOrEqual(2); } }, 30000);
});
