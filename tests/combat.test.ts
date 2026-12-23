import { describe, expect, it } from 'vitest';
import { SPECIES, type Species } from '../src/data/species';
import { SYNERGIES, pairOf } from '../src/data/synergies';
import { MOVES, songName } from '../src/data/moves';
import { Sim, freshState } from '../src/sim/sim';
import { SimplePhys } from '../src/sim/phys';
import { aimFor, playTune, practise, tuneWait } from '../src/sim/combat';
import type { State } from '../src/sim/types';

const yard = (...sp: Species[]) => { const S = new Sim(freshState(3), new SimplePhys()); const cs = sp.map((k, i) => { const c = S.makeCreature(k, 3 - i * 2, 4); c.level = 4; S.s.creatures.push(c); return c; }); practise(S, true); S.ev.length = 0; return { S, cs }; };
const settle = (S: Sim, cs: { order?: unknown }[]) => { let n = 0; do { S.step(1 / 30); } while (n++ < 300 && (cs.some((c) => c.order) || S.s.fight!.pend.length)); };

/** Until nobody is carrying anything and everybody is ready again. */
const rest = (S: Sim) => { let n = 0; while (n++ < 1200 && (S.s.fight!.chain || S.s.zones.length || S.s.humans.some((h) => (h.markT ?? 0) > 0) || S.home.some((c) => (c.mv?.[0] ?? 0) > 0))) S.step(1 / 30); expect(n).toBeLessThan(1200); };

describe('elements meeting', () => {
  it('has exactly one named result for every pair, the same either way round', () => { expect(SYNERGIES).toHaveLength(28); expect(new Set(SYNERGIES.map((q) => q.id)).size).toBe(28); expect(new Set(SYNERGIES.map((q) => q.name)).size).toBe(28); for (const a of SPECIES) for (const b of SPECIES) if (a !== b) expect(pairOf(a, b)).toBe(pairOf(b, a)); });
  it('gives every run of three its own name', () => { const n = new Set<string>(); for (const a of SPECIES) for (const b of SPECIES) for (const c of SPECIES) if (a !== b && b !== c && a !== c) n.add(songName([a, b, c])); expect(n.size).toBe(336); });
  it('tells you what a move will set off, and then does exactly that', () => {
    for (const a of SPECIES) for (const b of SPECIES) { if (a === b) continue; const { S, cs } = yard(a, b); expect(S.use(cs[0], 0)).toBe(true); settle(S, cs); const said = aimFor(S, cs[1], 0)!.pair; S.ev.length = 0; expect(S.use(cs[1], 0)).toBe(true); settle(S, cs); const got = S.ev.filter((e) => e.e === 'combo').map((e) => (e as { id: string }).id); expect(said?.id, `${a} then ${b}`).toBe(pairOf(a, b)!.id); expect(got).toContain(said!.id); }
  });
  it('ends three different elements in a finale, and only counts it as new once', () => {
    const { S, cs } = yard('water', 'storm', 'fire'); const go = () => { for (const c of cs) { S.use(c, 0); settle(S, cs); } for (let i = 0; i < 40; i++) S.step(1 / 30); return S.ev.splice(0).filter((e) => e.e === 'finale') as { first: boolean }[]; };
    expect(go().map((e) => e.first)).toEqual([true]); expect(S.s.fight!.songs).toEqual(['water>storm>fire']); rest(S); S.ev.length = 0; expect(go().map((e) => e.first)).toEqual([false]);
  });
  it('keeps a run and plays it back with one tap', () => {
    const { S, cs } = yard('wind', 'fire', 'nature'); for (const c of cs) { S.use(c, 0); settle(S, cs); } rest(S); const l = S.s.fight!.last!; expect(l.steps.map((q) => q.sp)).toEqual(['wind', 'fire', 'nature']); const k = { name: 'x', steps: l.steps }; expect(tuneWait(S, k)).toBe(0); S.ev.length = 0; expect(playTune(S, k)).toBe(true); for (let i = 0; i < 420; i++) S.step(1 / 30); expect(S.ev.filter((e) => e.e === 'combo').length).toBeGreaterThanOrEqual(2); expect(S.ev.some((e) => e.e === 'finale')).toBe(true); expect(S.s.fight!.tune).toBeNull();
  });
  it('counts both elements when one move meets two at once', () => {
    const { S, cs } = yard('water', 'wind', 'fire'); const hs = S.s.humans; hs.forEach((h, i) => { h.mark = i % 2 ? 'water' : 'wind'; h.markT = 7; h.markBy = cs[i % 2 ? 0 : 1].id; }); S.use(cs[2], 0, hs[0].x, hs[0].z); settle(S, cs); for (let i = 0; i < 40; i++) S.step(1 / 30);
    expect(S.ev.filter((e) => e.e === 'combo')).toHaveLength(2); expect(S.ev.filter((e) => e.e === 'finale')).toHaveLength(1);
  });
  it('makes a pairing weaker the more it is repeated, and lets it recover', () => { const { S, cs } = yard('water', 'storm'); const f = S.s.fight!; for (let i = 0; i < 3; i++) for (const c of cs) { while ((c.mv?.[0] ?? 0) > 0) S.step(1 / 30); S.use(c, 0); settle(S, cs); } expect(f.fresh.conduct).toBeGreaterThan(1); for (let i = 0; i < 30 * 60; i++) S.step(1 / 30); expect(f.fresh.conduct).toBeUndefined(); });
  it('packs the straw folk away before night, and never lets them count as raiders', () => { const { S } = yard('fire', 'water'); expect(S.s.humans.filter((h) => h.kind === 'straw')).toHaveLength(4); S.s.phase = 'dusk'; S.s.raid.peaceful = false; S.nextPhase(); expect(S.s.humans.some((h) => h.kind === 'straw')).toBe(false); expect(S.s.fight!.practice).toBe(false); });
  it('will not let somebody too young use the second move', () => { const { S, cs } = yard('earth'); cs[0].level = MOVES.earth[1].lvl - 1; expect(S.use(cs[0], 1)).toBe(false); cs[0].level++; expect(S.use(cs[0], 1)).toBe(true); });
  it('loads a save from before there were moves', () => { const S = new Sim(freshState(3), new SimplePhys()); S.begin('fire', 'water'); const old = JSON.parse(S.save()) as State; delete old.fight; const A = new Sim(old, new SimplePhys()); for (let i = 0; i < 60; i++) A.step(1 / 30); expect(A.s.fight!.kept).toEqual([]); });
});
