/** The settlement: state, the turning of days, the economy, and everything the player can ask for. */
import { Rng, clamp, dist2, hex } from '../core/math';
import { DEF, SPECIES, STARTERS, type JobKind, type Species } from '../data/species';
import { BUILDS, isDecor, type BuildKind, type Cost, type PlaceKind } from '../data/buildings';
import { RES, type Res } from '../data/res';
import { HUMANS, type HumanKind } from '../data/humans';
import { SYNERGIES } from '../data/synergies';
import { DIRS, HALF, POIS, OUTPOST, floorAt, getValley, toUV, toXZ, waterDepth, roadDist, edgeR, type Dir } from './terrain';
import { Nav } from './nav';
import type { Phys } from './phys';
import type { Building, Creature, Decor, Phase, Report, SimEvent, State, TraitId, Wave, CState } from './types';
import { updateCreature, bondTier, addBond, remember, wildTick } from './life';
import { gates, pour, ringInfo, ringTick, startRing, strengthen, strike as strikeRing } from './ring';
import { combatTick, command, freshFight, getWary, practise, type Slot } from './combat';
import { updateBattle, planRaid, castUlt, beginRaid, releaseHeld } from './battle';

export const DUR: Record<Phase, number> = { dawn: 24, day: 150, dusk: 36, night: 115 };
export const HEART_COST: Cost[] = [{ wood: 26, stone: 26, glow: 14 }, { wood: 70, stone: 80, glow: 38 }, { wood: 150, stone: 180, glow: 85 }];
export const HEART_NAMES = ['The Clearing', 'The Refuge', 'The Sanctuary', 'The Haven'];
/** Overall pressure of the kingdom. Tuned with `npm run balance`. */
export const TUNE = { hp: 2.8, dmg: 2.4, grow: 0.06 };
export const STORE = [70, 120, 190, 300];
export const LIGHT = [15, 20, 25.5, 31];
export const xpNeed = (l: number) => Math.round(14 + l * 8 + l * l * 3.2);
export const TRAITS: Record<TraitId, string> = { brave: 'Brave', timid: 'Timid', clingy: 'Clingy', curious: 'Curious', dreamy: 'Dreamy', tidy: 'Tidy', greedy: 'Always hungry', joker: 'Practical joker', early: 'Early riser', nightowl: 'Night owl', gentle: 'Gentle', stubborn: 'Stubborn' };

export function freshState(seed = (Math.random() * 1e9) | 0): State {
  return {
    v: 1, seed, rng: seed >>> 0, nextId: 1, time: 0, day: 1, phase: 'day', t: 0, weather: 'clear', rainFrom: 0, rainFor: 0, wet: 0, aurora: false,
    res: { wood: 26, stone: 12, berry: 10, glow: 4 }, heart: { lvl: 1, hp: 420, max: 420, up: 0 },
    creatures: [], humans: [], buildings: [], decor: [], nodes: getValley().nodes.map((n) => n.max), cleared: [], bags: [], zones: [], shots: [], cages: [], wagons: [],
    bonds: {}, raid: { waves: [], boss: false, peaceful: true, dirs: [], count: 0 }, raidT: 0, awareness: 0, focus: 0, horn: 0, victoryT: 0, peaceful: 0,
    guards: 2, outpostAlert: 0, found: [], synergies: [], discovered: [], hints: [], rainDays: 0, quietNights: 0, report: null, stats: { repelled: 0, rescued: 0, taken: 0 }, over: 'none', mercy: 0, bossDone: false, names: [], intro: 0, ball: null,
  };
}

export class Sim {
  rng: Rng; nav = new Nav(); ev: SimEvent[] = []; navDirty = true; duskSave = ''; private acc = 0;
  constructor(public s: State, public phys: Phys) { s.fight ??= freshFight(); this.rng = new Rng(s.rng); this.rebuild(); if (s.ball) this.placeBall(s.ball.x, s.ball.z); for (const h of s.humans) h.body = null; for (const q of s.shots) if (q.body !== null) q.ttl = 0; }
  emit(e: SimEvent) { if (this.ev.length < 400) this.ev.push(e); }
  fx(k: string, x: number, z: number, o: Partial<Extract<SimEvent, { e: 'fx' }>> = {}) { this.emit({ e: 'fx', k, x, z, ...o }); }
  sound(k: string, x?: number, z?: number, id?: number) { this.emit({ e: 'sound', k, x, z, id }); }
  toast(text: string, o: { k?: string; who?: number; x?: number; z?: number } = {}) { this.emit({ e: 'toast', text, ...o }); }
  id() { return this.s.nextId++; }

  save() { this.s.rng = this.rng.s; return JSON.stringify(this.s); }

  get light() { return LIGHT[this.s.heart.lvl - 1]; }
  get capacity() { return 3 + this.s.buildings.filter((b) => b.k === 'shelter' && b.built >= 1).reduce((a, b) => a + 1 + b.lvl, 0); }
  get home() { return this.s.creatures.filter((c) => c.st !== 'wild'); }
  creature(id: number) { return this.s.creatures.find((c) => c.id === id); }
  building(id: number) { return this.s.buildings.find((b) => b.id === id); }
  bPos(b: { cx: number; cz: number; k: PlaceKind }) { const s = BUILDS[b.k].size; return { x: b.cx * 2 + s - HALF, z: b.cz * 2 + s - HALF }; }
  /** Somewhere to stand beside a building. */
  spotBy(b: Building, slot = 0) { const p = this.bPos(b), s = BUILDS[b.k].size, a = Math.PI / 4 + slot * 1.25 + b.rot, r = s + (b.k === 'garden' ? -0.9 : b.k === 'pond' ? -0.2 : 0.75); return { x: p.x + Math.cos(a) * r * 1.1, z: p.z + Math.sin(a) * r * 1.1 }; }
  bond(a: number, b: number) { return this.s.bonds[a < b ? `${a}-${b}` : `${b}-${a}`]?.v ?? 0; }

  rebuild() {
    this.navDirty = false;
    this.nav.rebuild(this.s.buildings, this.s.decor, this.s.cleared, this.s.zones.filter((z) => z.k === 'pillar' || z.k === 'obsidian').map((z) => ({ x: z.x, z: z.z, r: z.k === 'pillar' ? 0.9 : z.r })));
    this.phys.setBuildings(this.s.buildings);
  }

  /* ---------- time ---------- */
  advance(dt: number) { this.acc = Math.min(this.acc + dt, 0.6); while (this.acc >= 1 / 30) { this.acc -= 1 / 30; this.pre?.(); this.step(1 / 30); } }
  /** Called before each fixed step, so the renderer can remember where everything was. */ pre?: () => void;
  /** How far we are between two steps, 0..1. */ get alpha() { return this.acc * 30; }
  step(dt: number) {
    const s = this.s; if (s.over === 'lost') return;
    s.time += dt; s.t += dt; if (this.navDirty) this.rebuild();
    s.horn = Math.max(0, s.horn - dt);
    const raining = this.raining; s.wet = clamp(s.wet + (raining ? dt / 9 : -dt / 45));
    this.phys.step(dt); this.stepBall();
    updateBattle(this, dt); combatTick(this, dt);
    for (const c of s.creatures.slice()) updateCreature(this, c, dt);
    this.sites(dt);
    if (s.phase !== 'night' && s.t >= DUR[s.phase]) this.nextPhase();
    else if (s.phase === 'night') {
      if (s.raid.peaceful) { if (s.t >= 52) this.nextPhase(); }
      else {
        const active = s.humans.some((h) => h.st !== 'guard' && h.st !== 'gone') || s.raid.waves.some((w) => !w.done) || s.wagons.some((w) => !w.out);
        if (!active) { s.victoryT += dt; if (s.victoryT > 0.05 && s.victoryT - dt <= 0.05) { this.sound('victory'); this.emit({ e: 'ui', k: 'victory' }); } if (s.victoryT > 7) this.nextPhase(); }
        else if (s.t > DUR.night + (s.raid.boss ? 60 : 0)) for (const h of s.humans) if (h.st !== 'guard' && h.st !== 'haul' && h.st !== 'flee' && h.st !== 'capture' && h.kind !== 'warden') h.st = 'leave';
      }
    }
  }
  get raining() { const s = this.s; return s.weather === 'rain' && ((s.phase === 'day' && s.t > s.rainFrom && s.t < s.rainFrom + s.rainFor) || (s.phase === 'dusk' && s.rainFrom + s.rainFor > DUR.day + s.t)); }
  get underAttack() { return this.s.phase === 'night' && !this.s.raid.peaceful; }

  nextPhase() {
    const s = this.s; s.t = 0;
    if (s.phase === 'dawn') { s.phase = 'day'; }
    else if (s.phase === 'day') { s.phase = 'dusk'; this.dusk(); }
    else if (s.phase === 'dusk') { s.phase = 'night'; if (!s.raid.peaceful) beginRaid(this); }
    else { s.phase = 'dawn'; this.dawn(); }
    this.emit({ e: 'phase', p: s.phase });
  }

  private dusk() {
    const s = this.s; this.duskSave = '';
    for (const c of s.creatures) { if (c.act.k !== 'explore' && c.act.k !== 'rescue' && c.act.k !== 'home' && c.st === 'free') c.act = { k: 'horn', t: 0, dur: s.raid.peaceful ? 0.1 : 2.6 + this.rng.next() * 1.4 }; }
    getWary(this); if (!s.raid.peaceful) { s.horn = 4; this.sound('horn'); if (s.ring?.shut) gates(this, false); }
    this.duskSave = this.save();
  }

  private dawn() {
    const s = this.s, rep = s.report ?? this.blankReport();
    if (s.ring?.shut) gates(this, true); rep.day = s.day + 1; rep.night = s.day; rep.peaceful = s.raid.peaceful;
    if (s.raid.peaceful) s.quietNights++;
    s.day++; s.mercy = 0; s.humans = s.humans.filter((h) => h.st === 'guard'); s.shots = []; s.zones = s.zones.filter((z) => z.k === 'water'); s.cages = s.cages.filter((c) => c.held); s.wagons = []; s.focus = 0; s.victoryT = 0; this.navDirty = true;
    // Whoever was down gets up again; everyone rests.
    for (const c of this.home) {
      c.fed = false; c.hidden = c.root = c.stun = c.suppressed = c.shield = 0;
      if (c.st === 'caged') c.st = 'free';
      if (c.st === 'down') { c.st = 'free'; c.hp = c.hp <= 0 ? this.maxHp(c) * 0.45 : c.hp; }
      if (c.st === 'free') { c.hp = Math.min(this.maxHp(c), c.hp + this.maxHp(c) * (this.capacity >= this.home.length ? 0.6 : 0.4)); }
      if (c.st === 'free' && !c.busy) c.act = { k: rep.peaceful ? 'idle' : 'cheer', t: 0, dur: 3 + this.rng.next() * 3 };
    }
    // Breakfast.
    let hungry = 0; for (const c of this.home) { if (c.st === 'held') continue; const n = c.traits.includes('greedy') ? 3 : 2; if (s.res.berry >= n) { s.res.berry -= n; c.fed = true; c.mood = Math.min(100, c.mood + 6); } else { hungry++; c.mood = Math.max(0, c.mood - 10); } }
    if (hungry) rep.lines.push(hungry === this.home.length ? 'There was nothing for breakfast.' : `${hungry} went without breakfast.`);
    // The Heartlight breathes out.
    let glow = 3 + s.heart.lvl * 2; for (const c of this.home) if (c.st === 'free') glow += (c.mood / 100) * 1.5; if (this.has('storm') && s.weather === 'rain') glow += 6;
    this.gain('glow', Math.round(glow)); rep.loot.glow = (rep.loot.glow ?? 0) + Math.round(glow);
    s.heart.hp = Math.min(s.heart.max, s.heart.hp + s.heart.max * 0.5);
    getValley().nodes.forEach((n, i) => (s.nodes[i] = Math.min(n.max, s.nodes[i] + Math.ceil(n.max * 0.55))));
    for (const b of s.buildings) { b.cd = 0; if (b.built >= 1) b.hp = Math.min(this.bMax(b), b.hp + this.bMax(b) * (b.ring ? 0.35 : 0.12)); }
    if (this.has('nature') && this.rng.chance(0.5)) this.seedFlower();
    // Weather, and what tonight holds.
    s.weather = s.day === 3 ? 'rain' : s.day === 7 ? 'clear' : this.rng.weighted([['clear', 6], ['rain', s.day > 3 ? 3 : 0], ['mist', 2]] as const);
    s.rainFrom = this.rng.range(18, 60); s.rainFor = this.rng.range(60, 105); if (s.weather === 'rain') s.rainDays++;
    s.raid = planRaid(this); s.aurora = s.day === 7 || (s.raid.peaceful && s.day > 12 && this.rng.chance(0.3));
    // The camp fills up when there is somebody to guard, and slackens the longer nothing happens.
    const held = s.creatures.filter((c) => c.st === 'held'); s.guards = held.length ? Math.max(2, Math.min(5, 2 + Math.min(2, held.length) + Math.floor(s.day / 9) - Math.min(2, s.day - Math.max(...held.map((c) => c.heldDay)) - 1))) : 2;
    s.outpostAlert = 0; this.staffOutpost();
    this.attract(rep);
    s.report = rep; this.emit({ e: 'ui', k: 'report' });
  }
  blankReport(): Report { return { day: this.s.day, night: this.s.day, repelled: 0, loot: {}, downed: [], taken: [], freed: [], levels: [], born: [], peaceful: false, lines: [] }; }
  get rep() { return (this.s.report ??= this.blankReport()); }
  staffOutpost() {
    const s = this.s; s.humans = s.humans.filter((h) => h.st !== 'guard');
    for (let i = 0; i < s.guards; i++) { const a = (i / s.guards) * 6.283, k: HumanKind = i % 3 === 2 ? 'shield' : i % 4 === 3 ? 'engineer' : 'hunter'; const h = this.spawnHuman(k, OUTPOST[0] + Math.cos(a) * 5, OUTPOST[1] + Math.sin(a) * 5, 'east', 0); h.max = h.hp *= 0.62; h.st = 'guard'; h.hx = h.x; h.hz = h.z; }
  }
  has(sp: Species) { return this.s.creatures.some((c) => c.sp === sp && c.st === 'free'); }
  private seedFlower() { const s = this.s, g = s.buildings.find((b) => b.k === 'garden'); const o = g ? this.bPos(g) : { x: 0, z: 0 }; for (let i = 0; i < 20; i++) { const cx = Math.floor((o.x + this.rng.range(-8, 8) + HALF) / 2), cz = Math.floor((o.z + this.rng.range(-8, 8) + HALF) / 2); if (this.canPlace('flowers', cx, cz) === true) { s.decor.push({ id: this.id(), k: 'flowers', cx, cz, v: this.rng.int(0, 3) }); this.fx('bloom', cx * 2 + 1 - HALF, cz * 2 + 1 - HALF); return; } } }

  /* ---------- who might come ---------- */
  /** 0..100: how appealing the settlement is to a species right now. */
  appeal(sp: Species): number {
    const s = this.s, n = (k: PlaceKind) => (isDecor(k) ? s.decor.filter((d) => d.k === k).length : s.buildings.filter((b) => b.k === k && b.built >= 1).reduce((a, b) => a + 0.6 + b.lvl * 0.4, 0));
    const poi = POIS.find((p) => p.lure === sp), found = poi && s.found.includes(poi.id) ? poi.amt! : 0;
    switch (sp) {
      case 'nature': return clamp(n('garden') * 20 + n('flowers') * 5 + n('sapling') * 8 + found, 0, 100);
      case 'fog': return clamp(n('pond') * 30 + n('mushroom') * 6 + n('sapling') * 4 + s.quietNights * 5 + s.found.length * 2 - n('lantern') * 3 + found, 0, 100);
      case 'storm': return clamp(n('tower') * 20 + n('ward') * 20 + s.rainDays * 9 + found, 0, 100);
      case 'magma': return clamp(n('workshop') * 26 + n('stoneyard') * 9 + s.heart.lvl * 6 + found, 0, 100);
      default: return clamp(46 + s.day * 5 + s.decor.length * 0.8, 0, 100);
    }
  }
  charm() { const s = this.s; return s.decor.reduce((a, d) => a + (BUILDS[d.k].charm ?? 0), 0) + s.buildings.reduce((a, b) => a + (BUILDS[b.k].charm ?? 0) * (b.built >= 1 ? 0.5 + b.lvl * 0.5 : 0), 0); }
  private attract(rep: Report) {
    const s = this.s, wild = s.creatures.filter((c) => c.st === 'wild');
    for (const w of wild) { const room = this.home.length < this.capacity; const starter = STARTERS.includes(w.sp); w.trust += 0.12 + this.appeal(w.sp) / (starter ? 130 : w.sp === 'fog' ? 330 : 210); w.stage = w.trust > 0.3 ? Math.max(1, w.stage) : w.stage; if (w.trust >= 1 && room) this.join(w, rep); else if (w.trust >= 1 && !room && !s.hints.includes('room')) { s.hints.push('room'); this.toast('Somebody would like to stay, but there is nowhere for them to sleep.', { k: 'hint' }); } }
    if (s.creatures.some((c) => c.st === 'wild') || s.day < 2) return;
    const have = new Set(this.home.map((c) => c.sp)), missing = STARTERS.filter((x) => !have.has(x));
    let pick: Species | null = null;
    if (missing.length && (s.day === 2 || s.day >= 4)) pick = this.rng.pick(missing);
    const lured = SPECIES.filter((x) => !have.has(x) && !STARTERS.includes(x) && this.appeal(x) >= 50).sort((a, b) => this.appeal(b) - this.appeal(a));
    if (lured.length && (!pick || this.rng.chance(0.6))) pick = lured[0];
    // Once everyone has been met, friends of friends start to turn up.
    if (!pick && have.size >= 7 && this.home.length < this.capacity && this.rng.chance(0.35)) pick = this.rng.pick(SPECIES.filter((x) => this.appeal(x) >= 60));
    if (pick) this.spawnWild(pick);
  }
  spawnWild(sp: Species) {
    const spots = getValley().trees.filter((t) => { const r = Math.hypot(t.x, t.z), [, v] = toUV(t.x, t.z); return r > this.light - 1 && r < this.light + 10 && v < 26 && Math.hypot(t.x - OUTPOST[0], t.z - OUTPOST[1]) > 16; });
    const t = spots.length ? this.rng.pick(spots) : { x: -20, z: 8 }, c = this.makeCreature(sp, t.x + 1.4, t.z + 1.4); c.st = 'wild'; c.trust = STARTERS.includes(sp) ? 0.45 : sp === 'nature' ? 0.3 : 0.05; c.stage = c.trust > 0.3 ? 1 : 0; c.act = { k: 'lurk', t: 0, dur: 9 };
    this.s.creatures.push(c); return c;
  }
  join(c: Creature, rep: Report | null) {
    const s = this.s; c.st = 'free'; c.trust = 1; c.act = { k: 'arrive', t: 0, dur: 14 }; c.born = s.day; c.seen = true; c.level = Math.max(1, Math.min(6, Math.floor(this.home.reduce((a, q) => a + q.level, 0) / Math.max(1, this.home.length)) - 1)); c.hp = this.maxHp(c); rep?.born.push(c.id);
    if (!s.discovered.includes(c.sp)) s.discovered.push(c.sp);
    remember(this, c, this.rng.pick(['Decided to stay.', 'Came out of the trees and sat down as if it had always lived here.', 'First morning in the settlement.']));
    this.toast(`${c.name} has decided to stay.`, { k: 'join', who: c.id }); this.sound('join');
    for (const o of this.home) if (o !== c && o.st === 'free' && !o.busy) { addBond(this, o, c, 3); if (o.act.k !== 'cheer') o.act = { k: 'visit', who: c.id, t: 0, dur: 9 }; }
  }

  makeCreature(sp: Species, x: number, z: number): Creature {
    const s = this.s, r = this.rng, pool = DEF[sp].names.filter((n) => !s.names.includes(n)), name = pool.length ? r.pick(pool) : r.pick(DEF[sp].names) + ' II'; s.names.push(name);
    const tr = Object.keys(TRAITS) as TraitId[], a = r.pick(tr); let b = r.pick(tr); while (b === a) b = r.pick(tr);
    const c: Creature = {
      id: this.id(), sp, name, seed: r.int(0, 99999), size: r.range(0.92, 1.1), hue: r.range(-1, 1), traits: [a, b], x, z, yaw: r.range(0, 6), alt: 0, vx: 0, vz: 0, hp: 1, level: 1, xp: 0, specs: [], charge: 0.3, mood: 68,
      st: 'free', act: { k: 'idle', t: 0, dur: 2 }, job: null, gather: 'any', post: null, path: [], pi: 0, repath: 0, gx: x, gz: z, cd: 0, healCd: 0, stun: 0, root: 0, hidden: 0, shield: 0, suppressed: 0, grief: 0, downT: 0, hurtT: 0,
      anim: 'idle', animT: 0, face: 'neutral', emote: '', emoteT: 0, look: null, carry: null, wet: 0, petCd: 0, petMood: 0, born: s.day, heldDay: 0, memories: [], stage: 0, trust: 1, fed: true, busy: null, poi: null, seen: false, dissolve: 0, party: 0,
    };
    c.hp = this.maxHp(c); return c;
  }
  begin(a: Species, b: Species) {
    const s = this.s, [ax, az] = toXZ(-9, -7), [bx, bz] = toXZ(8.5, 8), A = this.makeCreature(a, ax, az), B = this.makeCreature(b, bx, bz);
    A.act = { k: 'intro', t: 0, dur: 20, who: B.id, stage: 0, n: 0 }; B.act = { k: 'intro', t: 0, dur: 20, who: A.id, stage: 0, n: 1 }; A.seen = B.seen = true;
    s.creatures.push(A, B); s.discovered.push(a, b); s.intro = 12; this.staffOutpost(); s.raid = planRaid(this);
    remember(this, A, `Found the Heartlight. ${B.name} was already looking at it.`); remember(this, B, `Found the Heartlight. ${A.name} would not stop staring.`);
  }

  /** The opening was skipped: put both friends beside the stone, just about to notice each other. */
  hurryIntro() {
    for (const c of this.s.creatures) if (c.act.k === 'intro' && (c.act.stage ?? 0) < 2) { [c.x, c.z] = toXZ((c.act.n ? 1 : -1) * 2.9, -2.4); c.vx = c.vz = 0; c.act.stage = 2; c.act.t = 1; }
  }

  /* ---------- numbers ---------- */
  spec(c: Creature, k: 'dmg' | 'hp' | 'work' | 'rate' | 'area' | 'ward' | 'heal' | 'speed' | 'charge') { let v = 0; for (const id of c.specs) v += DEF[c.sp].specs.find((q) => q.id === id)?.[k] ?? 0; return v; }
  maxHp(c: Creature) { return DEF[c.sp].hp * (1 + 0.075 * (c.level - 1)) * (1 + this.spec(c, 'hp')) * (c.traits.includes('stubborn') ? 1.08 : 1); }
  dmg(c: Creature) { return DEF[c.sp].dmg * (1 + 0.085 * (c.level - 1)) * (1 + this.spec(c, 'dmg')) * (0.88 + c.mood / 500) * (c.traits.includes('brave') ? 1.08 : 1); }
  speed(c: Creature) { return DEF[c.sp].speed * (1 + this.spec(c, 'speed')) * (this.has('wind') ? 1.08 : 1); }
  bMax(b: Building) { return b.k === 'wall' ? [90, 190, 330][b.lvl - 1] : b.k === 'gate' ? [130, 250, 420][b.lvl - 1] : BUILDS[b.k].hp * (0.65 + b.lvl * 0.35); }
  workRate(c: Creature, job: JobKind) {
    const s = this.s; let boost = 0; for (const b of s.buildings) if (b.k === 'workshop' && b.built >= 1) { const w = s.creatures.find((q) => q.job === b.id && q.st === 'free'); if (w) boost = Math.max(boost, (0.1 + 0.1 * b.lvl) * (w.sp === 'fire' ? 1.4 : 1)); }
    return (DEF[c.sp].jobs[job] ?? 0.65) * (0.68 + c.mood / 170) * (1 + 0.04 * (c.level - 1)) * (c.level >= 3 ? 1.12 : 1) * (1 + this.spec(c, 'work')) * (1 + boost) * (this.raining && c.sp !== 'water' && c.sp !== 'storm' ? 0.85 : 1);
  }
  /** How much of something there is room for. Glow needs no shelf. */
  store(r: Res) { return r === 'glow' ? 9999 : STORE[this.s.heart.lvl - 1]; }
  full(r: Res) { return this.s.res[r] >= this.store(r); }
  gain(r: Res, n: number, x = 0, z = 0) { if (n <= 0) return; this.s.res[r] = Math.max(this.s.res[r], Math.min(this.store(r), this.s.res[r] + n)); if (x || z) this.emit({ e: 'gain', res: r, n, x, z }); }
  canPay(c: Cost) { return RES.every((r) => this.s.res[r] >= (c[r] ?? 0)); }
  pay(c: Cost) { if (!this.canPay(c)) return false; for (const r of RES) this.s.res[r] -= c[r] ?? 0; return true; }
  xp(c: Creature, n: number) {
    if (c.st === 'wild' || c.st === 'held') return; c.xp += n; let up = false;
    while (c.level < 25 && c.xp >= xpNeed(c.level)) { c.xp -= xpNeed(c.level); const m = this.maxHp(c); c.level++; c.hp += this.maxHp(c) - m; up = true; }
    if (up) { this.fx('level', c.x, c.z, { c: DEF[c.sp].color }); this.sound('level', c.x, c.z); this.rep.levels.push({ id: c.id, to: c.level }); if (c.level === 5) { this.toast(`${c.name} learned ${DEF[c.sp].ult}.`, { k: 'level', who: c.id }); remember(this, c, `Learned ${DEF[c.sp].ult}. Scared everyone, including itself.`); } if (this.specDue(c)) this.toast(`${c.name} is ready to choose a path.`, { k: 'spec', who: c.id }); }
  }
  specDue(c: Creature) { return (c.level >= 8 && c.specs.length < 1) || (c.level >= 15 && c.specs.length < 2); }

  /* ---------- building ---------- */
  inLight(x: number, z: number, pad = 0) { return Math.hypot(x, z) <= this.light + pad; }
  /** true, or a short reason why not. */
  canPlace(k: PlaceKind, cx: number, cz: number): true | string {
    const s = this.s, n = BUILDS[k].size, V = getValley(); let hi = -99, lo = 99;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const X = cx + i, Z = cz + j, x = X * 2 + 1 - HALF, z = Z * 2 + 1 - HALF;
      if (!this.inLight(x, z, 0.6)) return 'Too far from the Heartlight';
      if (Math.hypot(x, z) < 3.4) return 'Leave room around the Heartlight';
      if (waterDepth(x, z) > 0.12 || waterDepth(x + 0.8, z) > 0.3 || waterDepth(x - 0.8, z) > 0.3) return 'The stream is in the way';
      for (const b of s.buildings) { if (k === 'gate' && b.k === 'wall') continue; const m = BUILDS[b.k].size; if (X >= b.cx && X < b.cx + m && Z >= b.cz && Z < b.cz + m) return 'Something is already here'; }
      if (s.decor.some((d) => d.cx === X && d.cz === Z)) { if (isDecor(k) || s.decor.some((d) => d.cx === X && d.cz === Z && BUILDS[d.k].block)) return 'Something is already here'; }
      if (s.ring && k !== 'path' && k !== 'flowers' && s.ring.posts.some((p) => p.cx === X && p.cz === Z)) return 'The wall goes here';
      if (V.nodes.some((q) => Math.hypot(q.x - x, q.z - z) < 1.7)) return 'Things grow here';
      if (V.rocks.some((q) => q.s > 0.7 && Math.hypot(q.x - x, q.z - z) < q.s + 0.7)) return 'Too rocky';
      const h = floorAt(x, z); hi = Math.max(hi, h); lo = Math.min(lo, h);
    }
    if (hi - lo > 1.3) return 'Too steep';
    return true;
  }
  place(k: PlaceKind, cx: number, cz: number, rot = 0): true | string {
    const s = this.s, ok = this.canPlace(k, cx, cz); if (ok !== true) return ok;
    if (k === 'ball' && s.ball) return 'One ball is plenty';
    if (!this.pay(BUILDS[k].cost)) return 'Not enough to build that';
    const n = BUILDS[k].size, x = cx * 2 + n - HALF, z = cz * 2 + n - HALF;
    if (k === 'ball') { this.placeBall(x, z); this.fx('place', x, z); this.sound('place', x, z); return true; }
    getValley().trees.forEach((t, i) => { if (!s.cleared.includes(i) && Math.abs(t.x - x) < n + 0.4 && Math.abs(t.z - z) < n + 0.4) { s.cleared.push(i); this.gain('wood', 3, t.x, t.z); this.fx('leaves', t.x, t.z, { n: 20 }); } });
    if (isDecor(k)) s.decor.push({ id: this.id(), k, cx, cz, v: this.rng.int(0, 3) });
    else { if (k === 'gate') s.buildings = s.buildings.filter((b) => !(b.k === 'wall' && b.cx === cx && b.cz === cz)); s.decor = s.decor.filter((d) => !(d.cx >= cx && d.cx < cx + n && d.cz >= cz && d.cz < cz + n)); s.buildings.push({ id: this.id(), k: k as BuildKind, cx, cz, rot, lvl: 1, hp: BUILDS[k].hp * 0.4, built: 0, up: 0, open: true, cd: 0, out: 0, hurtT: 0 }); }
    this.fx('place', x, z, { r: n }); this.sound('place', x, z); this.navDirty = true;
    for (const c of s.creatures) if (Math.abs(c.x - x) < n && Math.abs(c.z - z) < n) c.path = [];
    return true;
  }
  placeBall(x: number, z: number) { const y = floorAt(x, z) + 1.6; this.s.ball = { id: this.phys.add('ball', x, y, z, 0.5, 0, 0.5, 0.42), x, y, z, q: [0, 0, 0, 1] }; }
  private stepBall() { const b = this.s.ball; if (!b) return; const p = this.phys.get(b.id); if (!p) return; b.x = p.x; b.y = p.y; b.z = p.z; b.q = p.q; if (p.y < -6 || Math.hypot(p.x, p.z) > this.light + 12) { this.phys.remove(b.id); this.placeBall(3.5, 3.5); } }
  remove(kind: 'b' | 'd', id: number) {
    const s = this.s; const o = kind === 'b' ? s.buildings.find((b) => b.id === id) : s.decor.find((d) => d.id === id); if (!o) return;
    const c = BUILDS[o.k].cost; for (const r of RES) this.gain(r, Math.floor((c[r] ?? 0) * 0.6)); const p = this.bPos(o); this.fx('dust', p.x, p.z, { n: 14, r: BUILDS[o.k].size }); this.sound('place', p.x, p.z);
    if (kind === 'b') { s.buildings = s.buildings.filter((b) => b.id !== id); for (const q of s.creatures) if (q.job === id) { q.job = null; q.act = { k: 'idle', t: 0, dur: 1 }; q.alt = 0; } } else s.decor = s.decor.filter((d) => d.id !== id); this.navDirty = true;
  }
  upgradeCost(b: Building): Cost | null { return b.lvl >= 3 ? null : BUILDS[b.k].upgrade?.(b.lvl) ?? null; }
  canUpgrade(b: Building): true | string { if (b.built < 1) return 'Still being built'; if (b.lvl >= 3) return 'As good as it gets'; if (b.lvl >= this.s.heart.lvl) return `Needs ${HEART_NAMES[b.lvl]}`; if (!this.s.buildings.some((q) => q.k === 'workshop' && q.built >= 1)) return 'Needs a workshop'; return this.canPay(this.upgradeCost(b)!) || 'Not enough yet'; }
  upgrade(b: Building) { if (this.canUpgrade(b) !== true) return false; this.pay(this.upgradeCost(b)!); b.up = 0.001; return true; }
  canUpgradeHeart(): true | string { const h = this.s.heart; if (h.lvl >= 4) return 'As bright as it gets'; if (h.up) return 'Growing'; if (h.lvl >= 2 && !this.s.buildings.some((b) => b.k === 'workshop' && b.built >= 1)) return 'Needs a workshop'; if (h.lvl === 3 && !this.s.bossDone) return 'The Warden is still out there'; return this.canPay(HEART_COST[h.lvl - 1]) || 'Not enough yet'; }
  upgradeHeart() { if (this.canUpgradeHeart() !== true) return false; this.pay(HEART_COST[this.s.heart.lvl - 1]); this.s.heart.up = 0.001; this.sound('heart'); return true; }
  private sites(dt: number) {
    const s = this.s; ringTick(this, dt);
    if (s.heart.up > 0) { s.heart.up += dt / 7; if (s.heart.up >= 1) { s.heart.up = 0; s.heart.lvl++; s.heart.max = 420 + 230 * (s.heart.lvl - 1); s.heart.hp = s.heart.max; this.fx('heart', 0, 0); this.sound('heartUp'); this.emit({ e: 'ui', k: 'heart' }); s.awareness += 1; for (const c of this.home) if (c.st === 'free' && !c.busy) { c.act = { k: 'cheer', t: 0, dur: 5 }; c.mood = Math.min(100, c.mood + 8); } } }
    for (const b of s.buildings) { if (b.up > 0) { b.up += dt / (b.k === 'wall' ? 3 : 9) * (this.has('earth') ? 1.6 : 1); if (b.up >= 1) { b.up = 0; b.lvl++; b.hp = this.bMax(b); const p = this.bPos(b); this.fx('done', p.x, p.z, { r: BUILDS[b.k].size }); this.sound('done', p.x, p.z); } } b.hurtT = Math.max(0, b.hurtT - dt); }
  }

  /* ---------- asking creatures to do things ---------- */
  assign(c: Creature, job: number | null, gather: Res | 'any' = 'any') {
    if (job !== null) { const b = this.building(job); if (!b) return; const cur = this.s.creatures.filter((q) => q.job === job && q !== c); const slots = BUILDS[b.k].slots; if (cur.length >= slots) { const o = cur[0]; o.job = null; o.act = { k: 'idle', t: 0, dur: 1 }; o.alt = 0; } }
    c.job = job; c.gather = gather; if (c.st === 'free' && !c.busy && !this.underAttack) { c.act = { k: 'idle', t: 0, dur: 0.3 }; c.alt = 0; this.say(c, 'note'); this.sound('chirp', c.x, c.z, c.id); }
  }
  /** What there is to gather around a point, if anything. */
  nodeNear(x: number, z: number, r: number): Res | null { let best: Res | null = null, bd = r; getValley().nodes.forEach((n, i) => { const d = Math.hypot(n.x - x, n.z - z); if (d < bd && this.s.nodes[i] > 0) { bd = d; best = n.res; } }); return best; }
  say(c: Creature, e: string, t = 1.8) { c.emote = e; c.emoteT = t; }
  /** Move here. At dusk and at night this is also where the creature will stand its ground. */
  send(c: Creature, x: number, z: number) {
    if (c.st !== 'free' || c.busy === 'explore') return false; const w = this.nav.nearest(x, z); if (w === null) return false;
    const gx = this.nav.walkable(x, z) ? x : (w % 128) - HALF + 0.5, gz = this.nav.walkable(x, z) ? z : Math.floor(w / 128) - HALF + 0.5;
    c.post = { x: gx, z: gz }; c.alt = 0; if (!this.underAttack || !this.s.humans.length) { c.act = { k: 'goto', t: 0, dur: 14, x: gx, z: gz }; } else c.act = { k: 'goto', t: 0, dur: 5, x: gx, z: gz, n: 1 };
    c.path = []; c.repath = 0; this.sound('chirp', c.x, c.z, c.id); this.fx('ping', gx, gz, { c: DEF[c.sp].color }); return true;
  }
  pet(c: Creature) {
    if (c.st !== 'free' && c.st !== 'wild') return false;
    if (c.st === 'wild') { if (c.trust < 0.3) { c.act = { k: 'startle', t: 0, dur: 5 }; c.path = []; if (!c.seen) { c.seen = true; this.sound('rustle', c.x, c.z); } return true; } this.sound('chirp', c.x, c.z, c.id); this.say(c, 'question'); return true; }
    if (this.underAttack && this.s.humans.some((h) => h.st !== 'guard')) return false;
    if (c.act.k === 'sleep' || c.act.k === 'flowernap') { this.say(c, 'zzz', 2); return true; }
    c.act = { k: 'pet', t: 0, dur: 2.4, stage: 0 }; c.alt = Math.max(0, c.alt); if (c.petCd <= 0) { c.petMood = Math.min(16, c.petMood + 8); c.mood = Math.min(100, c.mood + 4); c.petCd = 40; } this.say(c, 'heart', 2.2); this.sound('coo', c.x, c.z, c.id); return true;
  }
  offer(c: Creature) { if (c.st !== 'wild' || c.fed || this.s.res.berry < 3) return false; this.s.res.berry -= 3; c.fed = true; c.trust = Math.min(1.2, c.trust + (STARTERS.includes(c.sp) ? 0.35 : 0.22)); c.stage = Math.max(1, c.stage); c.act = { k: 'visit', t: 0, dur: 6, stage: 9 }; this.say(c, c.trust > 0.7 ? 'heart' : 'question', 2.5); this.sound('chirp', c.x, c.z, c.id); this.fx('sparkle', c.x, c.z, { c: '#ffd6f3' }); if (c.trust >= 1 && this.home.length < this.capacity) this.join(c, null); return true; }
  explore(c: Creature, poi: string) { if (c.st !== 'free' || c.busy || this.s.phase === 'night') return false; c.busy = 'explore'; c.poi = poi; c.alt = 0; c.act = { k: 'explore', t: 0, dur: 200, stage: 0 }; c.path = []; this.say(c, 'spark'); this.sound('chirp', c.x, c.z, c.id); return true; }
  rescue(ids: number[]) { const s = this.s; if (s.phase === 'night' || !s.creatures.some((c) => c.st === 'held')) return false; const party = this.id(); let n = 0; for (const id of ids) { const c = this.creature(id); if (!c || c.st !== 'free' || c.busy) continue; c.busy = 'rescue'; c.alt = 0; c.party = party; c.act = { k: 'rescue', t: 0, dur: 400, stage: 0 }; c.path = []; this.say(c, 'alert'); n++; } if (n) this.sound('rally'); return n > 0; }
  recall() { for (const c of this.s.creatures) if (c.busy && c.st === 'free') { c.act = { k: 'home', t: 0, dur: 60 }; c.path = []; } }
  ult(c: Creature) { return castUlt(this, c); }
  /** Ask somebody to use a move: 0 and 1 are the chosen ones, 2 is the great ability. Without a place, they work it out. */
  use(c: Creature, m: Slot, x?: number, z?: number) { return command(this, c, m, x, z); }
  practise(on: boolean) { return practise(this, on); }
  befriend(a: Creature, b: Creature, n: number) { addBond(this, a, b, n); }
  /* The ring wall (see ring.ts). */
  startRing(from?: Dir) { return startRing(this, from); }
  pour() { return pour(this); }
  ringInfo() { return ringInfo(this); }
  canStrengthen() { return strengthen(this); }
  strengthen() { if (strengthen(this) !== true) return false; this.s.ring!.tier++; this.sound('ring'); return true; }
  strikeRing() { strikeRing(this); }
  toggleGate(b: Building) { if (b.k !== 'gate' || b.built < 1) return; b.open = !b.open; this.navDirty = true; const p = this.bPos(b); this.sound('gate', p.x, p.z); this.fx('dust', p.x, p.z, { n: 6, r: 1 }); }
  trigger(b: Building) {
    if (b.k !== 'ward' || b.built < 1 || b.cd || !this.underAttack) return false; b.cd = 1; const p = this.bPos(b), r = 8 + b.lvl; this.fx('pulse', p.x, p.z, { r, c: '#7ff6ff' }); this.sound('ward', p.x, p.z);
    for (const h of this.s.humans) if (dist2(h.x, h.z, p.x, p.z) < r && h.st !== 'gone') { h.stun = Math.max(h.stun, (2 + b.lvl * 0.8) * (h.kind === 'warden' ? 0.4 : 1)); if (h.st === 'capture') h.st = 'march'; } return true;
  }
  choose(c: Creature, spec: string) { if (!this.specDue(c) || c.specs.includes(spec)) return false; const m = this.maxHp(c); c.specs.push(spec); c.hp += this.maxHp(c) - m; const d = DEF[c.sp].specs.find((q) => q.id === spec)!; remember(this, c, `Became a ${d.name}.`); this.fx('level', c.x, c.z, { c: DEF[c.sp].color }); this.sound('heartUp'); return true; }
  respec(c: Creature) { if (!c.specs.length || !this.pay({ glow: 10 })) return false; c.specs = []; c.hp = Math.min(c.hp, this.maxHp(c)); return true; }
  rename(c: Creature, name: string) { const n = name.trim().slice(0, 14); if (n) c.name = n; }

  synergy(id: string, x: number, z: number) { const s = this.s; if (s.synergies.includes(id)) return; s.synergies.push(id); const d = SYNERGIES.find((q) => q.id === id)!; this.gain('glow', 5, x, z); this.emit({ e: 'synergy', id }); this.toast(`${d.name}. ${d.text}`, { k: 'synergy' }); this.sound('discover'); }

  spawnHuman(kind: HumanKind, x: number, z: number, dir: Dir, wave: number) {
    const s = this.s, D = HUMANS[kind], early = Math.min(1, 0.6 + s.day * 0.08) * Math.pow(0.86, s.mercy), k = TUNE.hp * early * (1 + TUNE.grow * (s.day - 1) + 0.04 * (s.heart.lvl - 1)), hp = D.hp * (kind === 'warden' ? TUNE.hp * Math.pow(0.86, s.mercy) * (1 + Math.max(0, s.day - 12) * 0.06) : k);
    const h = { id: this.id(), kind, x, z, yaw: Math.atan2(-x, -z), hp, max: hp, dir, wave, st: 'march' as const, tgt: 0, tk: 'none' as const, path: [], pi: 0, repath: this.rng.next(), cd: 1, netCd: this.rng.range(3, 7), stun: 0, root: 0, slow: 0, blind: 0, burn: 0, burnD: 0, wet: 0, armor: D.armor, body: null, bodyT: 0, anim: 'idle', animT: 0, hitT: 0, t: 0, stage: 0, fade: 0, gx: x, gz: z, hx: x, hz: z, seen: 0, kb: 0, kx: 0, kz: 0, special: 6, by: 0 };
    s.humans.push(h); return h as State['humans'][number];
  }
  freeHeld() { releaseHeld(this); }
  /** Try the same night again, from dusk. The kingdom is a little less sure of itself each time. */
  retry() { const m = this.s.mercy + 1, st = JSON.parse(this.duskSave) as State; st.over = st.bossDone ? 'won' : 'none'; st.mercy = m; st.rng = (st.rng + m * 7777) >>> 0; for (const h of this.s.humans) if (h.body !== null) this.phys.remove(h.body); for (const q of this.s.shots) if (q.body !== null) this.phys.remove(q.body); if (this.s.ball) this.phys.remove(this.s.ball.id); const save = this.duskSave; this.s = st; this.rng.s = st.rng; this.duskSave = save; this.rebuild(); if (st.ball) this.placeBall(st.ball.x, st.ball.z); }
  theme(): 'wild' | 'lush' | 'forged' | 'sky' { const n = { lush: 0, forged: 0, sky: 0 }; for (const c of this.home) { if (c.sp === 'nature') n.lush += 2; if (c.sp === 'water') n.lush++; if (c.sp === 'magma') n.forged += 2; if (c.sp === 'earth' || c.sp === 'fire') n.forged += 0.7; if (c.sp === 'storm') n.sky += 1.6; if (c.sp === 'wind') n.sky += 1.2; if (c.sp === 'fog') n.sky += 0.6; } const top = (Object.entries(n) as ['lush' | 'forged' | 'sky', number][]).sort((a, b) => b[1] - a[1]); return top[0][1] >= 2.6 ? top[0][0] : 'wild'; }
  tier(a: number, b: number) { return bondTier(this.bond(a, b)); }
  wild(dt: number, c: Creature) { wildTick(this, c, dt); }
}
export const colorOf = (sp: Species) => hex(DEF[sp].color);
export { DIRS, HUMANS, roadDist, edgeR };
export type { Wave, Decor, CState };
