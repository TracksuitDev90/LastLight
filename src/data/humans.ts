export type HumanKind = 'scout' | 'hunter' | 'shield' | 'engineer' | 'cager' | 'warden' | 'straw';
export interface HumanDef {
  name: string; text: string; hp: number; dmg: number; range: number; cd: number; speed: number; armor: number; mass: number; threat: number; radius: number; xp: number; loot: number;
}
export const HUMANS: Record<HumanKind, HumanDef> = {
  scout: { name: 'Scout', text: 'Watches, sketches, and runs home with what it saw.', hp: 34, dmg: 4, range: 1.4, cd: 1.4, speed: 3.5, armor: 0, mass: 0.8, threat: 1, radius: 0.4, xp: 9, loot: 1 },
  hunter: { name: 'Hunter', text: 'Goes after whoever is standing alone. Throws nets.', hp: 58, dmg: 8, range: 8.5, cd: 1.9, speed: 2.5, armor: 0, mass: 1, threat: 2, radius: 0.42, xp: 13, loot: 1 },
  shield: { name: 'Shieldbearer', text: 'Walks in front. Nearly immovable from ahead.', hp: 130, dmg: 11, range: 1.6, cd: 1.5, speed: 1.75, armor: 0.42, mass: 2, threat: 3, radius: 0.5, xp: 18, loot: 2 },
  engineer: { name: 'Engineer', text: 'Takes walls apart. Quite proud of it.', hp: 74, dmg: 26, range: 1.5, cd: 1.3, speed: 2.1, armor: 0.1, mass: 1.2, threat: 3, radius: 0.45, xp: 17, loot: 2 },
  cager: { name: 'Cage Bearer', text: 'Comes for the ones who can no longer stand.', hp: 135, dmg: 9, range: 1.5, cd: 1.7, speed: 2.35, armor: 0.3, mass: 1.7, threat: 3, radius: 0.52, xp: 20, loot: 2 },
  warden: { name: 'The Warden', text: 'Has never once gone home empty-handed.', hp: 1500, dmg: 30, range: 2.9, cd: 2.2, speed: 1.35, armor: 0.3, mass: 9, threat: 26, radius: 1.05, xp: 240, loot: 20 },
  straw: { name: 'Straw fellow', text: 'Very patient.', hp: 100, dmg: 0, range: 0, cd: 9, speed: 0, armor: 0, mass: 1, threat: 0, radius: 0.42, xp: 0, loot: 0 },
};
