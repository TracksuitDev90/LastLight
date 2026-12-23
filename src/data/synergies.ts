import type { Species } from './species';
/** Discoverable interactions. These are descriptions; the behaviour comes from the physical rules in sim/reactions.ts. */
export interface Synergy { id: string; a: Species; b: Species; name: string; text: string }
export const SYNERGIES: Synergy[] = [
  { id: 'wildfire', a: 'fire', b: 'wind', name: 'Wildfire', text: 'Wind picks a fire up and carries it somewhere new.' },
  { id: 'steam', a: 'fire', b: 'water', name: 'Scalding steam', text: 'Fire on wet ground goes up in blinding steam.' },
  { id: 'mud', a: 'water', b: 'earth', name: 'Deep mud', text: 'A boulder through a puddle. Heavy armour sinks.' },
  { id: 'conduct', a: 'water', b: 'storm', name: 'Live water', text: 'Lightning finds everybody standing in the same pool.' },
  { id: 'obsidian', a: 'magma', b: 'water', name: 'Obsidian', text: 'Lava meets water and becomes a wall of black glass.' },
  { id: 'embers', a: 'magma', b: 'wind', name: 'Ember rain', text: 'Wind throws sparks from lava across the whole line.' },
  { id: 'rootwall', a: 'earth', b: 'nature', name: 'Living stone', text: 'Roots knit walls together and slowly close the cracks.' },
  { id: 'bonfire', a: 'fire', b: 'nature', name: 'Bonfire', text: 'Roots burn extremely well, with people still in them.' },
  { id: 'ambush', a: 'nature', b: 'fog', name: 'Ambush', text: 'Nobody sees roots coming in the fog. They hold twice as long.' },
  { id: 'lure', a: 'fire', b: 'fog', name: 'False lanterns', text: 'Lights in the mist. People walk towards them, into the fire.' },
  { id: 'cloudstrike', a: 'storm', b: 'fog', name: 'Hidden thunder', text: 'Lightning from inside a cloud hits a second person on the way out.' },
  { id: 'conductor', a: 'storm', b: 'earth', name: 'Lightning rods', text: 'Standing stones pass a strike along to everyone near them.' },
  { id: 'overgrow', a: 'water', b: 'nature', name: 'Overgrowth', text: 'Watered roots spread much further.' },
  { id: 'driftfog', a: 'fog', b: 'wind', name: 'Rolling fog', text: 'Wind spreads a fog bank until it swallows the road.' },
];
