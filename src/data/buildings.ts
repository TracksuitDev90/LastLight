import type { Res } from './res';
export type BuildKind = 'shelter' | 'garden' | 'stoneyard' | 'pond' | 'workshop' | 'tower' | 'ward' | 'wall' | 'gate';
export type DecorKind = 'flowers' | 'sapling' | 'lantern' | 'mushroom' | 'bench' | 'cairn' | 'path' | 'ball';
export type PlaceKind = BuildKind | DecorKind;
export type Cost = Partial<Record<Res, number>>;
export interface BuildDef { name: string; text: string; size: number; cost: Cost; work: number; hp: number; slots: number; block: boolean; decor?: boolean; charm?: number; upgrade?: (lvl: number) => Cost; effect?: (lvl: number) => string }

export const BUILDS: Record<PlaceKind, BuildDef> = {
  shelter: { name: 'Shelter', text: 'Somewhere dry to sleep. Room for two more.', size: 2, cost: { wood: 14, stone: 4 }, work: 16, hp: 130, slots: 0, block: true, charm: 3, upgrade: (l) => ({ wood: 14 * l, stone: 14 * l, glow: 4 * l }), effect: (l) => `Sleeps ${l + 1}` },
  garden: { name: 'Garden', text: 'Berries, and somewhere for the sleepy ones to lie down.', size: 2, cost: { wood: 10 }, work: 12, hp: 70, slots: 2, block: true, charm: 3, upgrade: (l) => ({ wood: 14 * l, stone: 6 * l, glow: 3 * l }), effect: (l) => `Harvest +${(l - 1) * 45}%` },
  stoneyard: { name: 'Stoneyard', text: 'A steady supply of good stone.', size: 2, cost: { wood: 14 }, work: 14, hp: 120, slots: 2, block: true, charm: 1, upgrade: (l) => ({ wood: 18 * l, stone: 8 * l, glow: 3 * l }), effect: (l) => `Stone +${(l - 1) * 45}%` },
  pond: { name: 'Pond', text: 'Waters nearby gardens. Mends anyone who sits in it.', size: 3, cost: { stone: 14 }, work: 16, hp: 200, slots: 1, block: true, charm: 4, upgrade: (l) => ({ stone: 20 * l, glow: 5 * l }), effect: (l) => `Gardens nearby +${20 + l * 10}%` },
  workshop: { name: 'Workshop', text: 'Staffed, it speeds up all other work. Needed for upgrades.', size: 2, cost: { wood: 22, stone: 12 }, work: 24, hp: 150, slots: 1, block: true, charm: 2, upgrade: (l) => ({ wood: 20 * l, stone: 22 * l, glow: 6 * l }), effect: (l) => `All work +${10 + l * 10}%` },
  tower: { name: 'Watchtower', text: 'Someone posted here sees further and strikes further.', size: 1, cost: { wood: 18, stone: 6 }, work: 16, hp: 120, slots: 1, block: true, charm: 1, upgrade: (l) => ({ wood: 14 * l, stone: 16 * l, glow: 4 * l }), effect: (l) => `Reach +${20 + l * 10}%` },
  ward: { name: 'Wardstone', text: 'Tap it at night to stagger everyone nearby. Once a night.', size: 1, cost: { stone: 16, glow: 8 }, work: 18, hp: 160, slots: 0, block: true, charm: 3, upgrade: (l) => ({ stone: 20 * l, glow: 10 * l }), effect: (l) => `Stuns for ${(2 + l * 0.8).toFixed(1)}s` },
  wall: { name: 'Wall', text: 'Drag to lay a line. Slows people down while others deal with them.', size: 1, cost: { wood: 3 }, work: 3, hp: 90, slots: 0, block: true, upgrade: (l) => ({ stone: 3 * l, glow: l > 1 ? 1 : 0 }), effect: (l) => `Strength ${[90, 190, 330][l - 1]}` },
  gate: { name: 'Gate', text: 'Left open, people funnel through it. Tap to swing it shut.', size: 1, cost: { wood: 10 }, work: 7, hp: 130, slots: 0, block: true, upgrade: (l) => ({ wood: 6 * l, stone: 8 * l }), effect: (l) => `Strength ${[130, 250, 420][l - 1]}` },
  flowers: { name: 'Wildflowers', text: 'For looking at. For lying in.', size: 1, cost: { berry: 2 }, work: 0, hp: 1, slots: 0, block: false, decor: true, charm: 1.2 },
  sapling: { name: 'Sapling', text: 'Will outlive everyone.', size: 1, cost: { berry: 4 }, work: 0, hp: 1, slots: 0, block: true, decor: true, charm: 1.8 },
  lantern: { name: 'Crystal lantern', text: 'A bit of Heartlight on a stick.', size: 1, cost: { stone: 3, glow: 2 }, work: 0, hp: 1, slots: 0, block: true, decor: true, charm: 1.5 },
  mushroom: { name: 'Great mushroom', text: 'Fire will be grateful the next time it rains.', size: 1, cost: { berry: 5 }, work: 0, hp: 1, slots: 0, block: false, decor: true, charm: 1.8 },
  bench: { name: 'Log seat', text: 'Two friends wide.', size: 1, cost: { wood: 4 }, work: 0, hp: 1, slots: 0, block: false, decor: true, charm: 1.2 },
  cairn: { name: 'Cairn', text: 'Earth will adjust it slightly when you look away.', size: 1, cost: { stone: 4 }, work: 0, hp: 1, slots: 0, block: true, decor: true, charm: 1.2 },
  path: { name: 'Stepping stones', text: 'Drag to lay a path. Everyone walks a little faster.', size: 1, cost: { stone: 1 }, work: 0, hp: 1, slots: 0, block: false, decor: true, charm: 0.3 },
  ball: { name: 'A ball', text: 'Watch what happens.', size: 1, cost: { berry: 3 }, work: 0, hp: 1, slots: 0, block: false, decor: true, charm: 2 },
};
export const BUILD_ORDER: PlaceKind[] = ['shelter', 'garden', 'stoneyard', 'workshop', 'pond', 'tower', 'wall', 'gate', 'ward'];
export const DECOR_ORDER: PlaceKind[] = ['flowers', 'path', 'lantern', 'mushroom', 'bench', 'sapling', 'cairn', 'ball'];
export const isDecor = (k: PlaceKind): k is DecorKind => !!BUILDS[k].decor;
