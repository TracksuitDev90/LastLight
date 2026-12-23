import type { Species } from './species';

/** How a chosen move is laid on the ground. `burst` lands at a point, `line` runs from the caster, `cone` fans out in front of them. */
export type Shape = 'burst' | 'line' | 'cone';
export interface MoveDef { id: string; name: string; text: string; shape: Shape; /** How far away it can be used from. */ range: number; r: number; cd: number; /** Seconds between the cast and it landing. */ wind: number; lvl: number; /** Times an everyday attack. */ k: number }
export const MOVES: Record<Species, [MoveDef, MoveDef]> = {
  fire: [
    { id: 'fireball', name: 'Great fireball', text: 'A big one. Leaves the ground alight.', shape: 'burst', range: 10, r: 2.4, cd: 8, wind: 0.45, lvl: 1, k: 1.5 },
    { id: 'trail', name: 'Flame trail', text: 'Draws a burning line that people have to cross.', shape: 'line', range: 9, r: 1.1, cd: 12, wind: 0.35, lvl: 3, k: 1.3 },
  ],
  water: [
    { id: 'splash', name: 'Big splash', text: 'Soaks a whole group and leaves a pool.', shape: 'burst', range: 10, r: 2.7, cd: 7, wind: 0.45, lvl: 1, k: 1.3 },
    { id: 'rain', name: 'Kind rain', text: 'Rain that mends friends and soaks everyone else.', shape: 'burst', range: 12, r: 3.4, cd: 13, wind: 0.3, lvl: 3, k: 0.7 },
  ],
  earth: [
    { id: 'slam', name: 'Great boulder', text: 'Lands hard. Knocks the front row flat.', shape: 'burst', range: 9, r: 2.2, cd: 9, wind: 0.6, lvl: 1, k: 1.7 },
    { id: 'stones', name: 'Standing stones', text: 'Three pillars, straight up, wherever people are standing.', shape: 'burst', range: 9, r: 2.6, cd: 14, wind: 0.5, lvl: 3, k: 1.1 },
  ],
  wind: [
    { id: 'blast', name: 'Big gust', text: 'Bowls everyone in front backwards.', shape: 'cone', range: 7.5, r: 0.62, cd: 7, wind: 0.25, lvl: 1, k: 1.6 },
    { id: 'whirl', name: 'Whirl-in', text: 'Pulls people together into one untidy heap.', shape: 'burst', range: 11, r: 4.2, cd: 11, wind: 0.35, lvl: 3, k: 0.9 },
  ],
  nature: [
    { id: 'entangle', name: 'Deep roots', text: 'Holds a whole group where it stands.', shape: 'burst', range: 10, r: 2.8, cd: 9, wind: 0.4, lvl: 1, k: 1.3 },
    { id: 'pollen', name: 'Drowsy pollen', text: 'Sends people to sleep until somebody bumps them.', shape: 'burst', range: 10, r: 2.6, cd: 13, wind: 0.5, lvl: 3, k: 0.3 },
  ],
  fog: [
    { id: 'bank', name: 'Fog bank', text: 'Everyone inside forgets where they were going.', shape: 'burst', range: 11, r: 3.1, cd: 9, wind: 0.35, lvl: 1, k: 1 },
    { id: 'dread', name: 'Bad dream', text: 'They run from something that is not there.', shape: 'burst', range: 9, r: 2.8, cd: 13, wind: 0.4, lvl: 3, k: 1.2 },
  ],
  storm: [
    { id: 'strike', name: 'Great bolt', text: 'One strike that jumps to anyone soaked.', shape: 'burst', range: 13, r: 1.7, cd: 8, wind: 0.35, lvl: 1, k: 1.5 },
    { id: 'static', name: 'Static field', text: 'The air bristles. Everyone in it slows to a crawl.', shape: 'burst', range: 11, r: 3, cd: 12, wind: 0.3, lvl: 3, k: 0.6 },
  ],
  magma: [
    { id: 'lob', name: 'Great molten shot', text: 'A pool of lava, delivered by air.', shape: 'burst', range: 9.5, r: 2.2, cd: 9, wind: 0.6, lvl: 1, k: 1.5 },
    { id: 'vent', name: 'Vent', text: 'The ground rumbles, then goes up.', shape: 'burst', range: 9, r: 2.2, cd: 13, wind: 1, lvl: 3, k: 1.9 },
  ],
};
/** What each element leaves on people. */
export const MARK: Record<Species, string> = { fire: 'Burning', water: 'Soaked', earth: 'Cracked', wind: 'Adrift', nature: 'Rooted', fog: 'Lost', storm: 'Charged', magma: 'Molten' };
export const ELEMENT: Record<Species, string> = { fire: 'Fire', water: 'Water', earth: 'Earth', wind: 'Wind', nature: 'Nature', fog: 'Fog', storm: 'Storm', magma: 'Magma' };

/** What the third element does when it closes a run of three. */
export const FINALE: Record<Species, { name: string; text: string }> = {
  fire: { name: 'Firestorm', text: 'Everything nearby goes up at once.' }, water: { name: 'Floodtide', text: 'A wave that carries them off and mends every friend it touches.' }, earth: { name: 'Upheaval', text: 'The ground stands up. Nobody else does.' }, wind: { name: 'Skyfall', text: 'Up they go, all together.' },
  nature: { name: 'Thicket', text: 'A wood arrives, all at once, with them in it.' }, fog: { name: 'Whiteout', text: 'They panic and scatter.' }, storm: { name: 'Thunderhead', text: 'A bolt for each of them.' }, magma: { name: 'Caldera', text: 'Armour runs like candle wax.' },
};
/** Every run of three has its own name, so there are 336 to find. */
const FIRST: Record<Species, string> = { fire: 'Crackling', water: 'Dripping', earth: 'Rumbling', wind: 'Giddy', nature: 'Drowsy', fog: 'Whispered', storm: 'Bristling', magma: 'Smouldering' };
const MID: Record<Species, string> = { fire: 'Ember', water: 'Puddle', earth: 'Pebble', wind: 'Feather', nature: 'Bramble', fog: 'Lantern', storm: 'Thunder', magma: 'Cinder' };
const LAST: Record<Species, string> = { fire: 'Reel', water: 'Lullaby', earth: 'March', wind: 'Jig', nature: 'Waltz', fog: 'Nocturne', storm: 'Overture', magma: 'Anthem' };
export const songName = (e: readonly Species[]) => (e.length < 3 ? '' : `${FIRST[e[0]]} ${MID[e[1]]} ${LAST[e[2]]}`);
export const songKey = (e: readonly Species[]) => e.slice(0, 3).join('>');
