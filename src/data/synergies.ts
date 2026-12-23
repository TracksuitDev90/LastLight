import type { Species } from './species';
/**
 * What happens when a chosen move lands on somebody another element has already touched. There is one entry for every pair.
 * `d` is damage, `r` reach; the rest are seconds or strengths. Puddles, fires and fog on the ground react on their own as well (sim/reactions.ts).
 */
export interface Synergy {
  id: string; a: Species; b: Species; name: string; text: string; /** Shown in the journal before it is found. */ hint: string;
  d: number; r: number; stun?: number; root?: number; blind?: number; fear?: number; slow?: number; burn?: number; melt?: number; push?: number; pull?: number; up?: number; heal?: number; arc?: boolean; zone?: 'fire' | 'lava' | 'steam' | 'mud' | 'roots' | 'obsidian' | 'pillar' | 'fog' | 'water';
}
export const SYNERGIES: Synergy[] = [
  { id: 'steam', a: 'fire', b: 'water', name: 'Scalding steam', text: 'It all goes up in blinding steam, and armour buckles.', hint: 'Something hot, something wet.', d: 1.15, r: 3.2, blind: 1.8, melt: 0.08, zone: 'steam' },
  { id: 'kiln', a: 'fire', b: 'earth', name: 'Kiln', text: 'Baked solid. They stand there like garden ornaments.', hint: 'How do you make a pot?', d: 1.1, r: 2.6, stun: 1.9 },
  { id: 'wildfire', a: 'fire', b: 'wind', name: 'Wildfire', text: 'Wind picks the fire up and carries it to everyone else.', hint: 'Never do this near a haystack.', d: 1.05, r: 3.8, burn: 4, zone: 'fire' },
  { id: 'bonfire', a: 'fire', b: 'nature', name: 'Bonfire', text: 'Roots burn extremely well, with people still in them.', hint: 'Best with a stick and something to toast.', d: 1.5, r: 2.6, burn: 4, zone: 'fire' },
  { id: 'lure', a: 'fire', b: 'fog', name: 'False lanterns', text: 'Lights in the mist. They wander towards them, straight into the fire.', hint: 'Lights where there should not be any.', d: 0.8, r: 4.6, pull: 6, blind: 1.4, zone: 'fire' },
  { id: 'flashover', a: 'fire', b: 'storm', name: 'Flashover', text: 'The air itself catches. One very large bang.', hint: 'Two kinds of spark.', d: 1.9, r: 2.8, push: 4 },
  { id: 'meltdown', a: 'fire', b: 'magma', name: 'Meltdown', text: 'Hot on hot. Armour simply gives up.', hint: 'Hot, and then hotter.', d: 1.2, r: 2.6, melt: 0.3, burn: 3, zone: 'lava' },
  { id: 'mud', a: 'water', b: 'earth', name: 'Deep mud', text: 'Up to the knees. Heavy armour sinks further.', hint: 'Best avoided in clean boots.', d: 0.8, r: 3.2, slow: 4, root: 1.2, zone: 'mud' },
  { id: 'waterspout', a: 'water', b: 'wind', name: 'Waterspout', text: 'A column of water, with people going round in it.', hint: 'The sea does this when it is showing off.', d: 0.95, r: 2.8, up: 7, push: 3 },
  { id: 'overgrow', a: 'water', b: 'nature', name: 'Overgrowth', text: 'Watered roots go everywhere, and friends nearby feel better for it.', hint: 'Every gardener knows this one.', d: 0.85, r: 4, root: 2.4, heal: 0.1, zone: 'roots' },
  { id: 'seafret', a: 'water', b: 'fog', name: 'Sea fret', text: 'Cold, thick and everywhere. Nobody can find their own feet.', hint: 'What the coast wears in the morning.', d: 0.6, r: 5, blind: 3.2, slow: 3, zone: 'fog' },
  { id: 'conduct', a: 'water', b: 'storm', name: 'Live water', text: 'The strike finds everybody who is wet, one after another.', hint: 'The reason you get out of the pool.', d: 1.25, r: 4.6, stun: 0.8, arc: true },
  { id: 'obsidian', a: 'water', b: 'magma', name: 'Obsidian', text: 'It sets at once, into a wall of black glass.', hint: 'Islands are made this way.', d: 1.2, r: 2.4, root: 1.5, zone: 'obsidian' },
  { id: 'sandstorm', a: 'earth', b: 'wind', name: 'Sandstorm', text: 'Grit in every eye and every hinge.', hint: 'Deserts are fond of it.', d: 1.05, r: 4, blind: 2.2, melt: 0.06 },
  { id: 'rootwall', a: 'earth', b: 'nature', name: 'Living stone', text: 'Stone and root close round them, and knit up any wall nearby.', hint: 'Old ruins are held together by it.', d: 0.95, r: 2.8, root: 2.8, zone: 'pillar' },
  { id: 'stumble', a: 'earth', b: 'fog', name: 'Stumbling stones', text: 'They cannot see what they are falling over. Everyone falls over.', hint: 'Mind your step.', d: 1.15, r: 3.2, stun: 1.6 },
  { id: 'conductor', a: 'earth', b: 'storm', name: 'Lightning rods', text: 'A stone goes up, the lightning comes down, and it spreads.', hint: 'Churches have one on the roof.', d: 1.35, r: 3.6, stun: 0.6, arc: true, zone: 'pillar' },
  { id: 'eruption', a: 'earth', b: 'magma', name: 'Rockburst', text: 'The ground clears its throat.', hint: 'Mountains, on a bad day.', d: 1.65, r: 2.8, up: 6, zone: 'lava' },
  { id: 'seedstorm', a: 'wind', b: 'nature', name: 'Seedstorm', text: 'Ten thousand seeds, each looking for somewhere to land.', hint: 'Blow on it and make a wish.', d: 1.2, r: 4.2, slow: 2, root: 0.8 },
  { id: 'driftfog', a: 'wind', b: 'fog', name: 'Rolling fog', text: 'It rolls over the whole road and turns them all round.', hint: 'It comes in off the hills.', d: 0.65, r: 5, fear: 1.6, blind: 1.4, zone: 'fog' },
  { id: 'thunderclap', a: 'wind', b: 'storm', name: 'Thunderclap', text: 'They hear it, and then they are somewhere else.', hint: 'Count the seconds after the flash.', d: 1.35, r: 4, push: 8, stun: 0.5 },
  { id: 'embers', a: 'wind', b: 'magma', name: 'Ember rain', text: 'Sparks from the lava come down across the whole line.', hint: 'Forges do it when the bellows are too big.', d: 1.15, r: 4.4, burn: 4 },
  { id: 'ambush', a: 'nature', b: 'fog', name: 'Ambush', text: 'Nobody sees the roots coming. They hold twice as long.', hint: 'Do not go into the wood at night.', d: 1.05, r: 3, root: 3.6 },
  { id: 'livewire', a: 'nature', b: 'storm', name: 'Live wire', text: 'It runs along the roots to everyone they are holding.', hint: 'Never touch the hedge.', d: 1.4, r: 3.8, stun: 0.9, arc: true },
  { id: 'ashbloom', a: 'nature', b: 'magma', name: 'Ashbloom', text: 'It burns to ash, and the ash is full of thorns.', hint: 'Things grow back quickest here.', d: 1.3, r: 3, root: 1.4, melt: 0.12, heal: 0.06, zone: 'roots' },
  { id: 'cloudstrike', a: 'fog', b: 'storm', name: 'Hidden thunder', text: 'Lightning from inside the cloud. Impossible to dodge.', hint: 'You hear it before you see it.', d: 1.6, r: 3.4, blind: 0.8, arc: true },
  { id: 'brimstone', a: 'fog', b: 'magma', name: 'Brimstone', text: 'A yellow, eye-watering cloud. They leave in a hurry.', hint: 'It smells of eggs.', d: 1.1, r: 3.6, fear: 2.2, melt: 0.1 },
  { id: 'ashthunder', a: 'storm', b: 'magma', name: 'Ash thunder', text: 'Lightning in the smoke of a volcano. As bad as it sounds.', hint: 'Two terrible tempers.', d: 1.85, r: 3, stun: 0.7, up: 3 },
];
const PAIR = new Map<string, Synergy>(); for (const q of SYNERGIES) { PAIR.set(q.a + q.b, q); PAIR.set(q.b + q.a, q); }
export const pairOf = (a: Species, b: Species) => PAIR.get(a + b);
