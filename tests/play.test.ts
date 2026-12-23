import { describe, expect, it } from 'vitest';
import { Sim, freshState } from '../src/sim/sim';
import { SimplePhys } from '../src/sim/phys';
import { Bot } from '../src/sim/bot';
import { HINTS, doing, scoutReport, clock } from '../src/ui/words';
import type { State } from '../src/sim/types';

const start = () => { const S = new Sim(freshState(12), new SimplePhys()); S.begin('fire', 'earth'); return S; };
describe('what the interface asks for', () => {
  it('has both friends at the stone if the opening is skipped', () => {
    const S = start(); S.step(1 / 30); S.hurryIntro(); for (const c of S.s.creatures) expect(Math.hypot(c.x, c.z)).toBeLessThan(5); expect(S.s.creatures).toHaveLength(2);
    for (let i = 0; i < 300; i++) S.step(1 / 30); expect(S.s.creatures.some((c) => c.act.k === 'intro')).toBe(false); expect(S.s.intro).toBe(0);
  });
  it('swaps a wall for a gate, and nothing else', () => {
    const S = start(); S.s.res.wood = 60; expect(S.place('wall', 36, 36)).toBe(true); expect(S.place('gate', 36, 36)).toBe(true);
    expect(S.s.buildings.filter((b) => b.cx === 36 && b.cz === 36).map((b) => b.k)).toEqual(['gate']); expect(S.place('gate', 36, 36)).not.toBe(true); expect(S.place('wall', 36, 36)).not.toBe(true);
  });
  it('finds what to gather under a dropped creature', () => { const S = start(); const i = S.s.nodes.findIndex((n) => n > 0); expect(i).toBeGreaterThanOrEqual(0); expect(S.nodeNear(900, 900, 2)).toBeNull(); });
  it('can retry a night after the save has been closed and reopened', () => {
    const S = start(), b = new Bot(S); let n = 0; while (!(S.s.phase === 'night' && S.s.day === 2) && n++ < 40000) { S.step(1 / 30); b.tick(1 / 30); }
    const again = new Sim(JSON.parse(S.save()) as State, new SimplePhys()); again.duskSave = S.duskSave; again.s.over = 'lost'; again.retry(); expect(again.s.phase).toBe('dusk'); expect(again.s.day).toBe(2); expect(again.s.mercy).toBe(1); for (let i = 0; i < 300; i++) again.step(1 / 30); expect(again.s.over).toBe('none');
  });
  it('always has words for what everyone is doing', () => {
    const S = start(), b = new Bot(S); for (let i = 0; i < 30 * 700; i++) { S.step(1 / 30); b.tick(1 / 30); S.ev.length = 0; if (i % 45) continue; for (const c of S.s.creatures) { const t = doing(S, c); expect(t).toBeTruthy(); expect(t).not.toMatch(/undefined|NaN/); } expect(clock(S)).toBeTruthy(); expect(scoutReport(S).text).not.toMatch(/undefined|NaN/); for (const h of HINTS) if (h.when(S)) expect(h.text(S)).not.toMatch(/undefined/); }
  });
});
