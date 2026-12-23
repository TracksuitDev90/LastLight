/** Everything the interface says that is not a label. */
import type { Creature } from '../sim/types';
import type { Sim } from '../sim/sim';
import { DUR } from '../sim/sim';
import { BUILDS } from '../data/buildings';
import { DEF, type Species } from '../data/species';
import type { HumanKind } from '../data/humans';
import { MARK } from '../data/moves';
import { blocked } from '../sim/combat';
import { POIS } from '../sim/terrain';

const PAIRS: Record<string, string> = {
  'fire-water': 'Fire has never met anyone it could not hug. Water steams a little, and allows it.',
  'earth-fire': 'Earth builds things. Fire sits on them, admiringly, until they are warm.',
  'fire-wind': 'Wind takes Fire\u2019s breakfast most mornings. Fire thinks this is a game they invented together.',
  'earth-water': 'Quiet company. Water splashes; Earth waits to dry, and does not mention it.',
  'water-wind': 'There will be a great deal of splashing, and very little getting done.',
  'earth-wind': 'Wind moves the stones. Earth moves them back. This could go on for years.',
};
export const pairLine = (a: Species, b: Species) => PAIRS[[a, b].sort().join('-')] ?? '';

export function moodWord(m: number) { return m > 88 ? 'Blissful' : m > 72 ? 'Happy' : m > 55 ? 'Content' : m > 38 ? 'A bit low' : m > 20 ? 'Unhappy' : 'Miserable'; }

export function doing(S: Sim, c: Creature): string {
  const q = c.act, who = q.who !== undefined ? S.creature(q.who)?.name : undefined, b = q.id !== undefined ? S.building(q.id) : undefined, bn = b ? BUILDS[b.k].name.toLowerCase() : 'settlement';
  if (c.st === 'held') return 'In a cage at the outpost'; if (c.st === 'caged') return 'In a cage!'; if (c.st === 'down') return 'Exhausted';
  if (c.st === 'wild') return c.trust < 0.3 ? 'Keeping its distance' : c.trust < 0.7 ? 'Watching from the trees' : 'Thinking about staying';
  if (c.grief > 0.3) return 'Trying to get to the cage'; if (S.underAttack && !c.busy) return c.act.k === 'goto' ? 'Moving into place' : 'Standing guard';
  switch (q.k) {
    case 'sleep': return who ? `Asleep beside ${who}` : 'Asleep'; case 'flowernap': return 'Asleep in the flowers'; case 'work': return b?.k === 'tower' ? 'Keeping watch from the tower' : `Working at the ${bn}`; case 'gather': case 'carry': return c.carry ? 'Carrying something home' : 'Out gathering'; case 'build': return `Building the ${bn}`; case 'repair': return `Patching up the ${bn}`;
    case 'chase': return who ? `Chasing ${who}` : 'Running in circles'; case 'splash': return who ? `Splashing ${who}` : 'Splashing about'; case 'cuddle': return who ? `Curled up with ${who}` : 'Curled up'; case 'share': return who ? `Sharing berries with ${who}` : 'Having a snack'; case 'ball': return 'Playing with the ball'; case 'watch': return who ? `Watching the sky with ${who}` : 'Watching the clouds'; case 'greet': return who ? `Saying hello to ${who}` : 'Saying hello'; case 'partner': return who ? `Spending time with ${who}` : 'In good company';
    case 'cozy': return who ? `Settling down next to ${who}` : 'Looking for someone warm'; case 'inspect': return 'Looking very closely at something'; case 'puddle': return 'Jumping in puddles'; case 'bathe': return 'Having a bath'; case 'tidy': return 'Straightening a stone'; case 'leaves': return 'Up to something with leaves'; case 'lurk': return 'Watching from out of sight'; case 'roof': return 'On the roof. It is fine'; case 'warm': return 'Being leaned on, and pretending not to notice'; case 'hide': return 'Hiding from the rain';
    case 'kindle': return 'Lighting the lanterns'; case 'dance': return 'Dancing in its own fire'; case 'surf': return 'Riding a wave of its own'; case 'shower': return 'Watering everything'; case 'burrow': return q.stage === 1 ? 'Underground, somewhere' : 'Digging'; case 'juggle': return 'Showing off its stones'; case 'soar': return 'Looping the loop'; case 'whirl': return 'Being a small whirlwind';
    case 'bloom': return 'Leaving flowers behind'; case 'grow': return 'Encouraging the garden'; case 'phase': return q.stage === 1 ? 'Not there any more' : 'Sneaking up on someone'; case 'veil': return 'Breathing out mist'; case 'dash': return 'Here, then there'; case 'discharge': return 'Getting something off its chest'; case 'simmer': return 'Having a lava bath'; case 'vent': return 'Erupting, slightly';
    case 'horn': return 'Listening'; case 'cheer': return 'Celebrating'; case 'mourn': return 'Looking towards the outpost'; case 'pet': return 'Leaning into your hand'; case 'comfort': return who ? `Comforting ${who}` : 'Being kind'; case 'explore': return `Off to ${POIS.find((p) => p.id === c.poi)?.name.replace(/^(\w)/, (x) => 'the ' + x.toLowerCase()) ?? 'explore'}`; case 'rescue': return 'On the way to the outpost'; case 'home': return 'Coming home'; case 'arrive': return 'Settling in'; case 'collect': return 'Picking things up'; case 'visit': return 'Paying a visit'; case 'goto': return 'Going where you asked'; case 'sit': return 'Sitting down for a bit'; case 'wander': return 'Having a wander'; default: return c.sp === 'fog' ? 'Thinking' : 'Pottering about';
  }
}

const GEAR: [HumanKind, string][] = [['warden', 'someone in very heavy armour'], ['cager', 'cages'], ['engineer', 'tools for taking down walls'], ['shield', 'big shields'], ['hunter', 'nets']];
/** They remember what hurt last time. */
const WARY: Record<Species, string> = { fire: 'They have soaked their cloaks against fire.', water: 'They have oiled their cloaks against water.', earth: 'They have padded their helmets against stones.', wind: 'They have put lead in their boots against the wind.', nature: 'They have brought shears for the roots.', fog: 'They have brought lamps for the fog.', storm: 'They have left their metal spears at home, for fear of storms.', magma: 'They have wrapped their armour against the heat.' };
export function scoutReport(S: Sim): { title: string; text: string } {
  const r = S.s.raid; if (r.peaceful) return { title: S.s.aurora ? 'Something in the sky' : 'A quiet evening', text: S.s.aurora ? 'No horn tonight. The air smells of snow and there are colours over the ridge.' : 'No horn. Nobody on any of the roads.' };
  const n: Partial<Record<HumanKind, number>> = {}; for (const w of r.waves) for (const k in w.units) n[k as HumanKind] = (n[k as HumanKind] ?? 0) + (w.units[k as HumanKind] ?? 0); const sure = S.s.buildings.some((b) => b.k === 'tower' && b.built >= 1), about = sure ? `${r.count}` : r.count <= 2 ? 'One or two' : r.count <= 4 ? 'A few' : `About ${Math.round(r.count / 3) * 3}`;
  const gear = GEAR.filter(([k]) => n[k]).map((q) => q[1]).slice(0, 3), list = (a: string[]) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  return { title: r.boss ? 'The Warden is coming' : 'A horn, a long way off', text: `${about} ${r.count === 1 && sure ? 'person' : 'people'} on the ${list(r.dirs)} road${r.dirs.length > 1 ? 's' : ''}${gear.length ? `, with ${list(gear)}` : ''}.${S.s.fight?.wary ? ` ${WARY[S.s.fight.wary]}` : ''}` };
}

export function clock(S: Sim) { const s = S.s, left = Math.max(0, DUR[s.phase] - s.t); if (s.phase === 'dawn') return 'Dawn'; if (s.phase === 'dusk') return 'Dusk'; if (s.phase === 'night') return s.raid.peaceful ? 'Quiet night' : s.victoryT > 0 ? 'They are leaving' : 'Night'; return s.t < 45 ? 'Morning' : s.t < 95 ? 'Afternoon' : left < 25 ? 'Nearly dusk' : 'Evening'; }

export const SUIT = (v: number) => (v >= 1.6 ? 'Loves it' : v >= 1.2 ? 'Good at it' : v >= 0.9 ? 'Happy to' : 'Will try');
export const HEART_TEXT = ['A small light in an empty clearing.', 'The stones around it have started to stand up straight.', 'You can see it from the ridge. So can everyone else.', 'It has not been this bright since before the ruins were ruins.'];
export const HEART_NEXT = ['A wider circle to build in. Buildings can reach level two. More room in the stores.', 'Wider again. Buildings can reach level three.', 'The whole clearing, lit.'];

export const OPENING = (a: Creature, b: Creature) => [
  { t: 0.8, d: 4, s: 'Nobody had lived here for a very long time.' },
  { t: 5.2, d: 4, s: 'Then something under the stones began to glow.' },
  { t: 9.6, d: 4.2, s: `${a.name} and ${b.name} both came to see what it was.` },
];

/** One-line nudges, shown once each, only when they are true. */
/** Somebody whose element would go off on a person marked just now. */
const pairNow = (S: Sim): [Creature, Species] | null => { if (!S.underAttack && !S.s.fight?.practice) return null; for (const h of S.s.humans) if (h.mark && (h.markT ?? 0) > 2 && h.st !== 'flee' && h.st !== 'gone') { const c = S.home.find((q) => q.st === 'free' && q.sp !== h.mark && !blocked(S, q, 0)); if (c) return [c, h.mark]; } return null; };
export const HINTS: { id: string; when: (S: Sim) => boolean; text: (S: Sim) => string }[] = [
  { id: 'shelter', when: (S) => !S.s.buildings.length && S.s.time > 3, text: () => 'They could do with somewhere to sleep. Open Build and put up a shelter.' },
  { id: 'garden', when: (S) => S.s.buildings.some((b) => b.k === 'shelter' && b.built >= 1) && !S.s.buildings.some((b) => b.k === 'garden'), text: () => 'Breakfast is two berries each. A garden would help.' },
  { id: 'assign', when: (S) => S.s.buildings.some((b) => b.built >= 1 && BUILDS[b.k].slots > 0 && !S.s.creatures.some((c) => c.job === b.id)) && S.s.phase === 'day', text: (S) => { const b = S.s.buildings.find((q) => q.built >= 1 && BUILDS[q.k].slots > 0)!; return `The ${BUILDS[b.k].name.toLowerCase()} is ready. Drag someone onto it to put them in charge.`; } },
  { id: 'dusk', when: (S) => S.s.phase === 'dusk' && !S.s.raid.peaceful && S.s.t > 4, text: () => 'Drag your friends to where they should stand. They will hold that spot all night.' },
  { id: 'moves', when: (S) => (!!S.s.fight?.practice && !S.s.fight.log.length) || S.underAttack && !S.s.fight!.log.length && S.s.humans.some((h) => h.st === 'march' && Math.hypot(h.x, h.z) < 26), text: () => 'Choose a friend, then one of their moves. Drag the move out to aim it yourself.' },
  { id: 'pair', when: (S) => S.s.synergies.length < 6 && !!pairNow(S), text: (S) => { const [c, m] = pairNow(S)!; return `Somebody is ${MARK[m].toLowerCase()}. See what ${c.name} makes of that.`; } },
  { id: 'focus', when: (S) => S.underAttack && S.s.humans.some((h) => h.st === 'march' && Math.hypot(h.x, h.z) < 22), text: () => 'Tap a person, and everyone will turn on them.' },
  { id: 'finale', when: (S) => !!S.s.fight?.chain && new Set(S.s.fight.chain.els).size === 2 && S.home.length > 2, text: () => 'Two elements so far. A third, quickly, finishes it properly.' },
  { id: 'turn', when: (S) => S.s.day === 1 && S.s.phase === 'day' && S.s.t > 95, text: () => `${globalThis.matchMedia?.('(pointer: coarse)').matches ? 'Twist with two fingers' : 'Press Q or E'} to turn the view. Settings are there when you pause.` },
  { id: 'practise', when: (S) => S.s.day >= 2 && !S.s.fight?.practice && !S.s.fight?.songs.length && S.s.phase === 'day' && S.s.t > 20 && S.s.t < 80, text: () => 'You can try out combinations by day. Journal, then Combinations.' },
  { id: 'cage', when: (S) => S.s.humans.some((h) => h.st === 'capture' || h.st === 'haul'), text: () => 'Stop whoever has the cage. If it reaches the wagon, it is gone.' },
  { id: 'ult', when: (S) => S.underAttack && S.s.creatures.some((c) => c.st === 'free' && c.level >= 5 && c.charge >= 1), text: (S) => { const c = S.s.creatures.find((q) => q.st === 'free' && q.level >= 5 && q.charge >= 1)!; return `${c.name} is glowing. ${DEF[c.sp].ult} is ready when you are.`; } },
  { id: 'wild', when: (S) => S.s.creatures.some((c) => c.st === 'wild' && c.trust > 0.3) && S.s.phase === 'day' && S.s.t > 12, text: () => 'Somebody is watching from the trees. Berries might help.' },
  { id: 'explore', when: (S) => S.s.day >= 2 && S.s.phase === 'day' && S.s.t > 30 && !S.s.found.length, text: () => 'There are old places out in the valley. Tap one and send somebody to look.' },
  { id: 'heart', when: (S) => S.canUpgradeHeart() === true, text: () => 'The Heartlight could be brighter. Tap it.' },
  { id: 'spec', when: (S) => S.home.some((c) => S.specDue(c)), text: (S) => `${S.home.find((c) => S.specDue(c))!.name} is growing up. Tap them to decide how.` },
  { id: 'watch', when: (S) => S.s.day >= 2 && S.s.phase === 'day' && S.s.t > 60, text: () => 'You can just watch, too. That is what the eye is for.' },
];
