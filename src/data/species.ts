/** Who the elementals are. Numbers are tuned with `npm run balance`. */
export type Species = 'fire' | 'water' | 'earth' | 'wind' | 'nature' | 'fog' | 'storm' | 'magma';
export const SPECIES: Species[] = ['fire', 'water', 'earth', 'wind', 'nature', 'fog', 'storm', 'magma'];
export const STARTERS: Species[] = ['fire', 'water', 'earth', 'wind'];
export type JobKind = 'garden' | 'stoneyard' | 'workshop' | 'pond' | 'tower' | 'gather' | 'build';

export interface SpecDef { id: string; name: string; text: string; dmg?: number; hp?: number; work?: number; rate?: number; area?: number; ward?: number; heal?: number; speed?: number; charge?: number }
export interface SpeciesDef {
  name: string; title: string; blurb: string; color: string; ink: string;
  names: string[];
  hp: number; dmg: number; range: number; cd: number; speed: number; mass: number; hover: boolean;
  attack: string; attackText: string; ult: string; ultText: string; passive: string;
  jobs: Partial<Record<JobKind, number>>;
  /** Idle-behaviour appetite. */ traits: { social: number; nap: number; play: number; solo: number };
  specs: [SpecDef, SpecDef, SpecDef];
  lure: string;
}

export const DEF: Record<Species, SpeciesDef> = {
  fire: {
    name: 'Warm Fire', title: 'Loving, excitable', color: '#ff9a2e', ink: '#7a2a12',
    blurb: 'Wants to be near everyone, all the time. Curls up beside whoever is asleep.',
    names: ['Ember', 'Kindle', 'Pip', 'Toasty', 'Marigold', 'Wick', 'Cinder', 'Clove'],
    hp: 92, dmg: 15, range: 9, cd: 1.35, speed: 3.5, mass: 1, hover: false,
    attack: 'Fireball', attackText: 'Bursts on impact and sets people alight.',
    ult: 'Ring of Fire', ultText: 'A burning ring. Friends inside take half the harm.',
    passive: 'Everything made in a workshop is made faster.',
    jobs: { workshop: 1.6, gather: 1, garden: 0.8, stoneyard: 0.9, tower: 1.2 },
    traits: { social: 1.6, nap: 0.7, play: 1.2, solo: 0.6 },
    specs: [
      { id: 'guardian', name: 'Guardian Flame', text: 'Friends nearby take less harm. Recovers quickly when exhausted.', ward: 0.18, hp: 0.25 },
      { id: 'inferno', name: 'Inferno', text: 'Bigger bursts that burn harder.', dmg: 0.25, area: 0.35 },
      { id: 'hearth', name: 'Hearthkeeper', text: 'Works wonders in the workshop, and everyone rests better.', work: 0.5, heal: 0.6 },
    ],
    lure: 'Comes to any clearing with a warm heart.',
  },
  water: {
    name: 'Fresh Water', title: 'Sweet, playful', color: '#35c4cf', ink: '#0e3f66',
    blurb: 'Splashes people without warning, then looks delighted about it.',
    names: ['Puddle', 'Brook', 'Dewey', 'Minnow', 'Plip', 'Lagoon', 'Tansy', 'Drizzle'],
    hp: 100, dmg: 9, range: 8.5, cd: 1.0, speed: 3.3, mass: 1.1, hover: false,
    attack: 'Water jet', attackText: 'Soaks people and leaves puddles. Tops up hurt friends.',
    ult: 'Healing Wave', ultText: 'A tide of clean water that mends everyone in the settlement.',
    passive: 'Gardens near water grow faster, and hurt friends mend.',
    jobs: { garden: 1.5, pond: 1.6, gather: 1, workshop: 0.7 },
    traits: { social: 1.3, nap: 0.7, play: 1.6, solo: 0.5 },
    specs: [
      { id: 'spring', name: 'Wellspring', text: 'Heals far more, far more often.', heal: 1.2 },
      { id: 'torrent', name: 'Torrent', text: 'Hits harder and shoves people back.', dmg: 0.4, area: 0.2 },
      { id: 'gardener', name: 'Rainkeeper', text: 'Gardens and ponds flourish.', work: 0.6 },
    ],
    lure: 'Follows streams until it finds company.',
  },
  earth: {
    name: 'Earth', title: 'Quiet, protective', color: '#b98a5a', ink: '#33202e',
    blurb: 'Fixes things without being asked. Pretends it was already like that.',
    names: ['Boulder', 'Moss', 'Cobble', 'Bramble', 'Tuff', 'Hazel', 'Barrow', 'Peat'],
    hp: 180, dmg: 20, range: 7.5, cd: 2.3, speed: 2.4, mass: 3.2, hover: false,
    attack: 'Boulder', attackText: 'Lobs real boulders. They keep rolling downhill.',
    ult: 'Stone Barricade', ultText: 'Raises a wall of standing stones out of the ground.',
    passive: 'Builds and repairs much faster than anyone else.',
    jobs: { stoneyard: 1.6, build: 2.2, gather: 1.1, garden: 0.8, tower: 1 },
    traits: { social: 0.8, nap: 0.8, play: 0.5, solo: 1.1 },
    specs: [
      { id: 'bulwark', name: 'Bulwark', text: 'Enormously tough. People go for it first.', hp: 0.5, ward: 0.08 },
      { id: 'landslide', name: 'Landslide', text: 'Heavier boulders, wider impact.', dmg: 0.35, area: 0.35 },
      { id: 'mason', name: 'Mason', text: 'Stone comes easily, and walls mend themselves nearby.', work: 0.6, heal: 0.4 },
    ],
    lure: 'Notices good stonework.',
  },
  wind: {
    name: 'Wind', title: 'Mischievous', color: '#a9b4ff', ink: '#3a2f86',
    blurb: 'Steals leaves. Steals other things too, but always gives them back.',
    names: ['Zephyr', 'Whisk', 'Flit', 'Gale', 'Swoop', 'Lilt', 'Scarf', 'Breezy'],
    hp: 80, dmg: 7, range: 7, cd: 1.5, speed: 5.2, mass: 0.5, hover: true,
    attack: 'Gust', attackText: 'Bowls people over backwards and spoils cages mid-build.',
    ult: 'Tornado', ultText: 'A wandering twister that picks soldiers up and puts them elsewhere.',
    passive: 'Everyone moves a little faster. Explores twice as quickly.',
    jobs: { gather: 1.6, tower: 1.3, workshop: 0.9, garden: 0.8 },
    traits: { social: 1.0, nap: 0.4, play: 1.6, solo: 0.8 },
    specs: [
      { id: 'squall', name: 'Squall', text: 'Gusts reach wider and hit harder.', area: 0.4, dmg: 0.5 },
      { id: 'tailwind', name: 'Tailwind', text: 'Friends charge their great abilities faster.', charge: 0.4, speed: 0.15 },
      { id: 'forager', name: 'Forager', text: 'Comes home with far more than it left with.', work: 0.7 },
    ],
    lure: 'Turns up wherever there is something to steal.',
  },
  nature: {
    name: 'Nature', title: 'Sleepy, affectionate', color: '#8fcf4a', ink: '#1f4a34',
    blurb: 'Falls asleep in flower beds, on paths, and once in a bucket.',
    names: ['Fern', 'Clover', 'Sorrel', 'Bud', 'Posy', 'Willow', 'Thistle', 'Yarrow'],
    hp: 110, dmg: 10, range: 8, cd: 2.2, speed: 2.6, mass: 1.2, hover: false,
    attack: 'Entangle', attackText: 'Roots hold a whole group in place.',
    ult: 'Living Forest', ultText: 'A thicket erupts, holding people fast and sheltering friends.',
    passive: 'Gardens give more, and flowers spread on their own.',
    jobs: { garden: 1.8, gather: 1.2, pond: 1.1 },
    traits: { social: 1.2, nap: 2.2, play: 0.7, solo: 0.6 },
    specs: [
      { id: 'briar', name: 'Briar', text: 'Roots grow thorns.', dmg: 0.8 },
      { id: 'grove', name: 'Grove', text: 'Roots spread wider and hold longer.', area: 0.5 },
      { id: 'harvest', name: 'Harvest', text: 'Gardens overflow.', work: 0.7, heal: 0.4 },
    ],
    lure: 'Gardens, flowers and young trees.',
  },
  fog: {
    name: 'Fog', title: 'Suspicious, introverted', color: '#7fb5a6', ink: '#12292f',
    blurb: 'Watches from behind buildings. If it lets you see it, that means something.',
    names: ['Hush', 'Murk', 'Veil', 'Wisp', 'Dusk', 'Shade', 'Moth', 'Vesper'],
    hp: 84, dmg: 9, range: 8, cd: 1.7, speed: 3.4, mass: 0.6, hover: true,
    attack: 'Bewilder', attackText: 'People lose their way and forget who they were chasing.',
    ult: 'Vanish', ultText: 'Every friend nearby disappears from sight for a while.',
    passive: 'Hides the settlement. Fewer people find it.',
    jobs: { tower: 1.5, pond: 1.2, gather: 1.1, garden: 0.9 },
    traits: { social: 0.4, nap: 0.6, play: 0.4, solo: 2.2 },
    specs: [
      { id: 'mirage', name: 'Mirage', text: 'Bewildered people stay lost much longer.', area: 0.5 },
      { id: 'dread', name: 'Dread', text: 'What people see in the fog hurts them.', dmg: 0.9 },
      { id: 'shroud', name: 'Shroud', text: 'Friends nearby are hard to hit.', ward: 0.2 },
    ],
    lure: 'Ponds, shade and quiet.',
  },
  storm: {
    name: 'Storm', title: 'Moody, easily irritated', color: '#5a6bd8', ink: '#161a45',
    blurb: 'Sits on the roof alone and would like you to know it is fine.',
    names: ['Rumble', 'Nimbus', 'Grouse', 'Bolt', 'Sulk', 'Tempest', 'Flint', 'Thunder'],
    hp: 104, dmg: 26, range: 11, cd: 2.7, speed: 3.0, mass: 1.3, hover: false,
    attack: 'Lightning', attackText: 'Strikes from above, and jumps between anyone wet.',
    ult: 'Thunderstorm', ultText: 'A private storm that hammers one place.',
    passive: 'Rain fills the Heartlight with energy.',
    jobs: { tower: 1.7, workshop: 1.2, gather: 0.9 },
    traits: { social: 0.5, nap: 0.7, play: 0.4, solo: 2.0 },
    specs: [
      { id: 'forked', name: 'Forked', text: 'Lightning always jumps to someone else.', area: 0.5, dmg: 0.1 },
      { id: 'thunderhead', name: 'Thunderhead', text: 'Slower, and far more frightening.', dmg: 0.45 },
      { id: 'static', name: 'Static', text: 'Great abilities recharge quickly.', charge: 0.6 },
    ],
    lure: 'High places, wardstones and bad weather.',
  },
  magma: {
    name: 'Magma', title: 'Intimidating, secretly soft', color: '#ff5a2a', ink: '#2a0f1c',
    blurb: 'Terrifying until nightfall, when the small ones pile up against it for warmth.',
    names: ['Basalt', 'Grumble', 'Cauldron', 'Rook', 'Slag', 'Bruno', 'Obsidian', 'Forge'],
    hp: 165, dmg: 24, range: 8, cd: 2.5, speed: 2.2, mass: 3.4, hover: false,
    attack: 'Molten shot', attackText: 'Leaves a pool of lava that melts armour.',
    ult: 'Fissure', ultText: 'The ground splits along a line and everything comes out.',
    passive: 'Smelts rough stone into something better.',
    jobs: { workshop: 1.8, stoneyard: 1.4, build: 1.2, gather: 0.8 },
    traits: { social: 1.0, nap: 1.0, play: 0.5, solo: 1.1 },
    specs: [
      { id: 'caldera', name: 'Caldera', text: 'Lava pools are larger and last.', area: 0.5 },
      { id: 'juggernaut', name: 'Juggernaut', text: 'Very hard to stop.', hp: 0.45, ward: 0.08 },
      { id: 'smelter', name: 'Smelter', text: 'The best worker you will ever have.', work: 0.7 },
    ],
    lure: 'Furnaces, forges and hot ground.',
  },
};
