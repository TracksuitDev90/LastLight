import type { Species } from '../data/species';
import type { HumanKind } from '../data/humans';
import type { BuildKind, PlaceKind } from '../data/buildings';
import type { Res } from '../data/res';
import type { Dir } from './terrain';
import type { Ring } from './ring';
import type { Fight, Order } from './combat';

export type Phase = 'dawn' | 'day' | 'dusk' | 'night';
export type Weather = 'clear' | 'rain' | 'mist';
export type TraitId = 'brave' | 'timid' | 'clingy' | 'curious' | 'dreamy' | 'tidy' | 'greedy' | 'joker' | 'early' | 'nightowl' | 'gentle' | 'stubborn';

export type ActKind =
  | 'idle' | 'wander' | 'sit' | 'sleep' | 'work' | 'gather' | 'carry' | 'build' | 'repair' | 'goto'
  | 'chase' | 'splash' | 'cuddle' | 'share' | 'ball' | 'watch' | 'greet' | 'partner'
  | 'cozy' | 'inspect' | 'puddle' | 'bathe' | 'tidy' | 'leaves' | 'flowernap' | 'lurk' | 'roof' | 'warm' | 'hide'
  | 'horn' | 'cheer' | 'mourn' | 'pet' | 'comfort' | 'explore' | 'rescue' | 'home' | 'arrive' | 'collect' | 'visit' | 'startle' | 'intro'
  | 'kindle' | 'dance' | 'surf' | 'shower' | 'burrow' | 'juggle' | 'soar' | 'whirl' | 'bloom' | 'grow' | 'phase' | 'veil' | 'dash' | 'discharge' | 'simmer' | 'vent';

export interface Act { k: ActKind; t: number; dur: number; x?: number; z?: number; who?: number; id?: number; stage?: number; n?: number; res?: Res; tag?: string }
export type CState = 'free' | 'down' | 'caged' | 'held' | 'wild';

export interface Memory { day: number; text: string }
export interface Creature {
  id: number; sp: Species; name: string; seed: number; size: number; hue: number; traits: [TraitId, TraitId];
  x: number; z: number; yaw: number; alt: number; vx: number; vz: number;
  hp: number; level: number; xp: number; specs: string[]; charge: number; mood: number;
  st: CState; act: Act; job: number | null; gather: Res | 'any'; post: { x: number; z: number } | null;
  path: number[]; pi: number; repath: number; gx: number; gz: number;
  cd: number; healCd: number; stun: number; root: number; hidden: number; shield: number; suppressed: number; grief: number; downT: number; hurtT: number;
  anim: string; animT: number; face: string; emote: string; emoteT: number; look: { x: number; z: number } | null;
  carry: Res | null; wet: number; petCd: number; petMood: number; born: number; heldDay: number; memories: Memory[]; stage: number; /** Seconds until each chosen move is ready again. */ mv?: [number, number]; order?: Order | null; trust: number; fed: boolean; busy: 'explore' | 'rescue' | null; poi: string | null; seen: boolean; dissolve: number; party: number;
}
export interface Human {
  id: number; kind: HumanKind; x: number; z: number; yaw: number; hp: number; max: number; dir: Dir; wave: number;
  st: 'march' | 'act' | 'capture' | 'haul' | 'flee' | 'leave' | 'guard' | 'gone'; tgt: number; tk: 'creature' | 'building' | 'heart' | 'cage' | 'none';
  path: number[]; pi: number; repath: number; cd: number; netCd: number; stun: number; root: number; slow: number; blind: number; burn: number; burnD: number; wet: number; armor: number;
  body: number | null; bodyT: number; anim: string; animT: number; hitT: number; t: number; stage: number; fade: number; gx: number; gz: number; hx: number; hz: number; seen: number; kb: number; kx: number; kz: number; special: number; by: number;
  /** The last element that touched them, for how long, and whose it was. */ mark?: Species; markT?: number; markBy?: number; /** Asleep: the next knock wakes them. */ nap?: number;
}
export type ZoneKind = 'fire' | 'water' | 'mud' | 'fog' | 'steam' | 'roots' | 'lava' | 'obsidian' | 'storm' | 'pillar' | 'tornado' | 'ring' | 'forest';
export interface Zone { id: number; k: ZoneKind; x: number; z: number; r: number; ttl: number; max: number; by: number; vx: number; vz: number; tick: number; d: number }
export interface Shot { id: number; k: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; by: number; foe: boolean; d: number; tgt: number; ttl: number; body: number | null; hits: number[] }
export interface Cage { id: number; who: number; x: number; z: number; yaw: number; hp: number; max: number; prog: number; puller: number; held: boolean }
export interface Wagon { dir: Dir; x: number; z: number; yaw: number; hp: number; max: number; cages: number[]; leaving: boolean; t: number; out: boolean }
export interface Building { id: number; k: BuildKind; cx: number; cz: number; rot: number; lvl: number; hp: number; built: number; up: number; open: boolean; cd: number; out: number; hurtT: number; /** Part of the ring wall planned at this heart level. */ ring?: number }
export interface Decor { id: number; k: PlaceKind; cx: number; cz: number; v: number }
export interface Bag { id: number; x: number; z: number; res: Partial<Record<Res, number>> }
export interface Wave { t: number; dir: Dir; units: Partial<Record<HumanKind, number>>; done: boolean }
export interface Raid { waves: Wave[]; boss: boolean; peaceful: boolean; dirs: Dir[]; count: number }
export interface Bond { v: number; rival: boolean }
export interface Report { day: number; night: number; repelled: number; loot: Partial<Record<Res, number>>; downed: number[]; taken: number[]; freed: number[]; levels: { id: number; to: number }[]; born: number[]; peaceful: boolean; lines: string[] }

export interface State {
  v: number; seed: number; rng: number; nextId: number; time: number;
  day: number; phase: Phase; t: number; weather: Weather; rainFrom: number; rainFor: number; wet: number; aurora: boolean;
  res: Record<Res, number>; heart: { lvl: number; hp: number; max: number; up: number };
  creatures: Creature[]; humans: Human[]; buildings: Building[]; decor: Decor[]; nodes: number[]; cleared: number[]; bags: Bag[];
  zones: Zone[]; shots: Shot[]; cages: Cage[]; wagons: Wagon[];
  bonds: Record<string, Bond>; raid: Raid; raidT: number; awareness: number; focus: number; horn: number; victoryT: number; peaceful: number;
  guards: number; outpostAlert: number; found: string[]; synergies: string[]; discovered: Species[]; hints: string[]; rainDays: number; quietNights: number;
  report: Report | null; stats: { repelled: number; rescued: number; taken: number; caged?: number; tried?: number }; over: 'none' | 'lost' | 'won'; mercy: number; bossDone: boolean; names: string[]; intro: number; /** The wall round the light. Missing in old saves. */ ring?: Ring | null; fight?: Fight; ball: { id: number; x: number; y: number; z: number; q: [number, number, number, number] } | null;
}

/** Things the simulation wants shown or heard. The renderer, sound and interface drain these each frame. */
export type SimEvent =
  | { e: 'fx'; k: string; x: number; z: number; y?: number; r?: number; x2?: number; z2?: number; y2?: number; c?: string; n?: number; t?: number; k2?: string }
  | { e: 'hit'; id: number; human: boolean; d: number }
  | { e: 'heal'; id: number; d: number }
  | { e: 'sound'; k: string; x?: number; z?: number; id?: number }
  | { e: 'toast'; text: string; k?: string; who?: number; x?: number; z?: number }
  | { e: 'gain'; res: Res; n: number; x: number; z: number }
  | { e: 'phase'; p: Phase }
  | { e: 'synergy'; id: string }
  | { e: 'combo'; id: string; x: number; z: number; n: number; first: boolean; weak: boolean }
  | { e: 'finale'; el: Species; els: Species[]; x: number; z: number; first: boolean }
  | { e: 'ui'; k: string; id?: number };
