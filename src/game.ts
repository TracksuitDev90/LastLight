/** The running game: loop, input, camera behaviour, saving. The interface (ui/) asks this for everything. */
import { Sim, freshState } from './sim/sim';
import { RapierPhys, SimplePhys, type Phys } from './sim/phys';
import type { Creature, State } from './sim/types';
import { World, QUALITY, type Quality } from './render/world';
import { Audio } from './audio/audio';
import { BUILDS, type PlaceKind } from './data/buildings';
import { DEF, type Species } from './data/species';
import { HALF, OUTPOST, POIS, toUV } from './sim/terrain';
import { putSave, clearSave, prefs, type Save } from './save';
import { UI } from './ui/ui';
import { U } from './render/paint';

export type Sel = { k: 'creature' | 'building' | 'poi'; id: number | string } | { k: 'heart' | 'camp' | 'ring' } | null;
const PAINT = new Set<PlaceKind>(['path', 'flowers']);
interface Ptr { x: number; y: number; sx: number; sy: number; t: number; b: number }

export class Game {
  S!: Sim; W: World; ui: UI; audio = new Audio(); speed = 1; paused = false; mode: 'title' | 'intro' | 'play' = 'title'; sel: Sel = null; placing: PlaceKind | null = null; watch: { id: number; t: number } | null = null; moving = 0; hold = 0; introT = 0;
  private ptr = new Map<number, Ptr>(); private act: 'none' | 'pan' | 'post' | 'place' | 'pinch' = 'none'; private who = 0; private pinch = 0; private ang = 0; private twist = 0; private pmx = 0; private pmy = 0; private lastCell = ''; private keys = new Set<string>(); private frames: number[] = []; private qi = 0; private saveT = 0; private vx = 0; private vy = 0; aim: { x: number; z: number; id: number } | null = null; private last = 0; private raf = 0; dirty = false;
  constructor(public canvas: HTMLCanvasElement, root: HTMLElement, private newPhys: () => Phys, public save: Save | null) {
    this.W = new World(canvas, this.pickQuality()); this.ui = new UI(this, root); this.resize(); addEventListener('resize', () => this.resize()); this.input();
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.store(); this.audio.suspend(true); } else { this.audio.suspend(false); this.last = performance.now(); } }); addEventListener('pagehide', () => this.store());
    this.toTitle(); this.last = performance.now(); this.raf = requestAnimationFrame(this.loop);
  }
  static async phys(): Promise<() => Phys> { try { const first = await RapierPhys.create(); let used = false; const cls = first; return () => { if (!used) { used = true; return cls; } return (cls as RapierPhys).fresh(); }; } catch (e) { console.warn('Rapier unavailable; using the simple solver.', e); return () => new SimplePhys(); } }

  /* ---------- quality ---------- */
  private small = Math.min(innerWidth, innerHeight) < 600;
  private pickQuality(): Quality { return prefs.quality === 'auto' ? { ...(this.small ? QUALITY.medium : QUALITY.high) } : { ...QUALITY[prefs.quality] }; }
  applyQuality() { this.qi = 0; this.trial = null; this.settled = false; this.frames = []; this.W.setQuality(this.pickQuality()); }
  /** What goes first when frames run long: things nobody misses. The picture's own sharpness goes last, and never below 1.5. */
  private static STEPS: Partial<Quality>[] = [{ shadow: 1280, sun: 2 }, { grass: 0.6, particles: 520 }, { dpr: 2 }, { sun: 3, shadow: 1024, grass: 0.45 }, { dpr: 1.75, particles: 380 }, { dpr: 1.5, grass: 0.35 }];
  private trial: { q: Quality; a: number } | null = null; private settled = false; private slowT = 0;
  /**
   * Sheds one thing, checks that it helped, and puts it back if it did not. Browsers cap frames at 30 to save power (and inside other pages),
   * which looks exactly like a slow device until you notice that doing less changes nothing.
   */
  private adapt(ms: number) {
    if (prefs.quality !== 'auto' || document.hidden || ms > 400) return; this.frames.push(ms); if (this.frames.length < 70) return; const a = this.frames.sort((x, y) => x - y)[40]; this.frames = [];
    if (this.trial) { const { q, a: was } = this.trial; this.trial = null; if (a > was * 0.93) { this.qi--; this.settled = true; this.slowT = was; this.W.setQuality(q); return; } }
    if (this.settled) { if (a < this.slowT * 1.35) return; this.settled = false; }
    if (a > 22 && this.qi < Game.STEPS.length) { const st = Game.STEPS[this.qi++], q = { ...this.W.quality }, had = { ...q }; let ch = false; for (const k in st) { const n = k as keyof Quality, v = n === 'sun' ? Math.max(q[n], st[n]!) : Math.min(q[n], st[n]!); if (v !== q[n]) { q[n] = v; ch = true; } } if (ch) { this.trial = { q: had, a }; this.W.setQuality(q); } }
  }
  private resize() { this.W.resize(innerWidth, innerHeight); this.W.rig.tsize = Math.min(this.W.rig.max, Math.max(this.W.rig.min, this.W.rig.tsize)); }

  /* ---------- where we are ---------- */
  private use(state: State, dusk = '') { this.S = new Sim(state, this.newPhys()); this.S.duskSave = dusk; this.S.pre = () => this.W.remember(this.S); this.W.reset(); this.sel = null; this.watch = null; this.W.selected = 0; this.aim = null; this.aiming = this.hint = null; this.stop = 0; this.stopPlacing(); }
  toTitle() {
    this.mode = 'title'; this.W.title = 1; let st: State | null = null; if (this.save) try { st = JSON.parse(this.save.state) as State; } catch { st = null; }
    if (st) { st.humans = []; st.wagons = []; st.shots = []; st.zones = []; st.cages = st.cages.filter((c) => c.held); st.weather = 'clear'; for (const c of st.creatures) if (c.st === 'free' || c.st === 'down') { c.st = 'free'; c.busy = null; c.act = { k: 'idle', t: 0, dur: 1 }; } } else { st = freshState(7); } st.phase = 'dusk'; st.t = 3; st.raid = { waves: [], boss: false, peaceful: true, dirs: [], count: 0 }; this.use(st); const calm = this.S; const step = calm.step.bind(calm); calm.step = (dt: number) => { step(dt); calm.s.t = Math.min(calm.s.t, 9); };
    const r = this.W.rig; r.tyaw = Math.PI / 4; r.look(-5, -5, this.small ? 42 : 30); r.snap(); r.inset = 0; this.ui.title(!!this.save);
  }
  begin(a: Species, b: Species) { const s = freshState(); this.use(s); this.S.begin(a, b); this.mode = 'intro'; this.introT = 0; this.paused = false; this.speed = 1; const r = this.W.rig; r.look(0, 0, this.small ? 24 : 16); r.snap(); r.inset = 0.12; this.W.title = 1; this.ui.opening(); void clearSave(); this.save = null; }
  resume() { if (!this.save) return; this.use(JSON.parse(this.save.state) as State, this.save.dusk); this.play(); }
  play() { if (this.mode === 'intro') this.S.hurryIntro(); this.mode = 'play'; this.W.title = 0; const r = this.W.rig; r.look(0, 0, r.home()); this.ui.play(); }
  store() { if (this.mode !== 'play' || !this.S || this.S.s.over === 'lost') return; const s = this.S.s; this.save = { state: this.S.save(), dusk: this.S.duskSave, meta: { day: s.day, heart: s.heart.lvl, names: this.S.home.map((c) => c.name), when: Date.now(), won: s.bossDone } }; void putSave(this.save); this.saveT = 0; }
  retry() { this.W.reset(); this.S.retry(); this.ui.play(); this.paused = false; this.W.rig.look(0, 0, this.W.rig.home()); }

  /* ---------- loop ---------- */
  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop); const ms = now - this.last; this.last = now; if (ms <= 0) return; this.adapt(ms); const dt = Math.min(0.06, ms / 1000); this.frame(dt);
  };
  frame(dt: number) {
    const S = this.S, s = S.s, held = this.paused || this.hold > 0; let sim = held ? 0 : dt * (this.mode === 'play' ? this.speed : 1); if (s.over === 'lost') sim *= 0.25; if (this.aiming) sim *= 0.16 / Math.max(1, this.speed); if (this.stop > 0) { this.stop -= dt; sim *= 0.06; } if (this.hint && (this.hint.t -= dt) <= 0) this.hint = null; if (sim) S.advance(sim); if (this.mode === 'intro') { this.introT += dt; if (this.introT > 15 || !s.creatures.some((c) => c.act.k === 'intro') && this.introT > 14) this.play(); }
    if (S.ev.length) { const ev = S.ev; S.ev = []; if (this.mode !== 'title') this.sounds(ev); this.W.events(ev); this.ui.events(ev); if (ev.some((e) => e.e === 'phase')) this.store(); }
    this.camera(dt); this.W.battle = S.underAttack; this.W.skyAs = this.mode === 'intro' ? { ...s, phase: 'dawn', t: this.introT * 1.75 } : null; this.W.showPosts = s.phase === 'dusk' && !s.raid.peaceful || (S.underAttack && !!this.sel); this.W.aim = this.aiming ?? this.hint ?? (this.aim ? { x: this.aim.x, z: this.aim.z, r: DEF[S.creature(this.aim.id)?.sp ?? 'fire'].range } : null); this.W.selected = this.ui.fight.on ? this.ui.fight.picked : this.sel?.k === 'creature' ? (this.sel.id as number) : 0; this.W.grid = this.placing ? 1 : 0; this.W.render(S, dt, sim); this.ui.frame(dt);
    const r = this.W.rig, [u] = toUV(r.x, r.z); this.audio.update({ x: r.x, z: r.z, size: r.size, rx: Math.cos(r.yaw), rz: -Math.sin(r.yaw), phase: s.phase, rain: S.raining ? 1 : 0, fight: this.mode === 'play' && S.underAttack && s.victoryT <= 0, peaceful: s.raid.peaceful, stream: Math.max(0, 1 - Math.abs(u - 12) / 26), heart: Math.max(0, 1 - Math.hypot(r.x, r.z) / 20) * U.uNight.value, paused: held && this.mode === 'play', title: this.mode === 'title' }, dt);
    if (this.mode === 'play') { this.saveT += dt; if (this.saveT > 20) this.store(); }
  }
  private sounds(ev: Sim['ev']) { for (const e of ev) if (e.e === 'sound') { const c = e.id ? this.S.creature(e.id) : undefined; this.audio.play(e.k, e.x, e.z, c?.sp, c?.hue ?? 0); } }

  /* ---------- camera ---------- */
  private camera(dt: number) {
    const r = this.W.rig, S = this.S; if (this.mode === 'title') { const t = this.W.time; const lift = this.small ? -7.5 : -4; r.tx = lift + Math.sin(t * 0.07) * 1.8; r.tz = lift + Math.cos(t * 0.055) * 1.8; r.ease = 1; return; } if (this.mode === 'intro') { r.ease = 1.1; r.tsize = Math.max(r.min, (this.small ? 24 : 16) - this.introT * (this.small ? 0.68 : 0.36)); return; } r.ease = this.watch ? 1.6 : 9;
    const cover = this.watch ? 0.16 : Math.max(0, this.ui.covered() - 70) / r.h; r.inset += (Math.min(0.55, cover) - r.inset) * Math.min(1, dt * 6);
    let dx = 0, dy = 0; const K = this.keys; if (K.has('arrowleft') || K.has('a')) dx++; if (K.has('arrowright') || K.has('d')) dx--; if (K.has('arrowup') || K.has('w')) dy++; if (K.has('arrowdown') || K.has('s')) dy--; if (dx || dy) { r.pan(dx * dt * 620, dy * dt * 620); if (this.watch) this.endWatch(); }
    if (this.act === 'none' && (Math.abs(this.vx) > 4 || Math.abs(this.vy) > 4)) { r.pan(this.vx * dt, this.vy * dt); const f = Math.exp(-dt * 5); this.vx *= f; this.vy *= f; }
    if (this.act === 'post' || this.act === 'place') { const p = [...this.ptr.values()][0]; if (p) { const m = 46, ex = p.x < m ? 1 : p.x > r.w - m ? -1 : 0, ey = p.y < m + 30 ? 1 : p.y > r.h - m - 40 ? -1 : 0; if (ex || ey) r.pan(ex * dt * 330, ey * dt * 330); } }
    if (this.watch) { this.watch.t += dt; let c = S.creature(this.watch.id); if (!this.pinned && (!c || c.st === 'held' || this.watch.t > 15)) { c = this.interesting(this.watch.id); if (c) { this.watch.id = c.id; this.watch.t = 0; this.ui.watching(); } } if (c) { const o = c.act.who !== undefined ? S.creature(c.act.who) : undefined, near = o && Math.hypot(o.x - c.x, o.z - c.z) < 6; r.tx = near ? (c.x + o.x) / 2 : c.x; r.tz = near ? (c.z + o.z) / 2 : c.z; } }
  }
  pinned = false; /** Choosing where a move goes: time slows down. */ aiming: { x: number; z: number; r: number; sp: Species } | null = null; /** A breath of stillness when something big lands. */ stop = 0; /** Shows for a moment where a tapped move is headed. */ hint: { x: number; z: number; r: number; sp: Species; t: number } | null = null;
  startWatch(id?: number) { const c = id ? this.S.creature(id) : this.interesting(0); if (!c) return; this.pinned = !!id; this.watch = { id: c.id, t: 0 }; this.sel = null; const r = this.W.rig; r.tsize = this.small ? 13 : 10.5; this.ui.watching(); this.ui.refresh(); }
  endWatch() { if (!this.watch) return; this.watch = null; const r = this.W.rig; r.tsize = Math.max(r.tsize, r.home() * 0.8); this.ui.watching(); }
  /** Whoever is doing something worth looking at. */
  private interesting(not: number): Creature | undefined { const w: Record<string, number> = { chase: 9, splash: 9, cuddle: 9, ball: 9, partner: 8, share: 8, watch: 8, puddle: 8, warm: 8, comfort: 8, leaves: 7, roof: 7, cozy: 7, tidy: 6, bathe: 7, flowernap: 7, greet: 6, hide: 7, inspect: 5, sleep: 4, work: 3, build: 4 }; return this.S.home.filter((c) => c.st === 'free' && c.id !== not).map((c) => ({ c, v: (w[c.act.k] ?? 1) + Math.random() * 4 })).sort((a, b) => b.v - a.v)[0]?.c; }
  fly(x: number, z: number, size?: number) { this.watch = null; this.W.rig.look(x, z, size); this.vx = this.vy = 0; }

  /* ---------- selecting, placing ---------- */
  select(s: Sel, open = true) { this.sel = s; this.moving = 0; if (open) this.ui.refresh(); }
  startPlacing(k: PlaceKind) { this.sel = null; this.watch = null; this.placing = k; const c = this.freeCell(k); this.W.setGhost(k, c[0], c[1]); this.check(); this.ui.refresh(); }
  stopPlacing() { if (!this.placing) return; this.placing = null; this.W.setGhost(null); this.ui.refresh(); }
  get painting() { return !!this.placing && PAINT.has(this.placing); }
  private cell(x: number, z: number, k: PlaceKind): [number, number] { const n = BUILDS[k].size; return [Math.round((x + HALF) / 2 - n / 2), Math.round((z + HALF) / 2 - n / 2)]; }
  private freeCell(k: PlaceKind): [number, number] { const r = this.W.rig, [cx, cz] = this.cell(r.tx, r.tz, k); let best: [number, number] = [cx, cz], bd = 1e9; for (let i = -14; i <= 14; i++) for (let j = -14; j <= 14; j++) { const d = i * i + j * j; if (d < bd && this.S.canPlace(k, cx + i, cz + j) === true) { bd = d; best = [cx + i, cz + j]; } } return best; }
  why: true | string = true;
  check() { const g = this.W.ghost; if (!g || !this.placing) return; this.why = this.S.canPlace(this.placing, g.cx, g.cz); if (this.why === true && !this.S.canPay(BUILDS[this.placing].cost)) this.why = 'Not enough to build that'; g.ok = this.why === true; }
  confirm() { const g = this.W.ghost, k = this.placing; if (!g || !k) return; const r = this.S.place(k, g.cx, g.cz, 0); if (r !== true) { this.audio.ui('no'); this.why = r; this.ui.refresh(); return; } if (!BUILDS[k].decor) { this.stopPlacing(); this.store(); } else { const c = this.freeCell(k); this.W.setGhost(k, c[0], c[1]); this.check(); this.ui.refresh(); } }
  private paint(x: number, z: number) { const k = this.placing!, [cx, cz] = this.cell(x, z, k), key = `${cx},${cz}`; if (key === this.lastCell) return; const from = this.lastCell ? this.lastCell.split(',').map(Number) : [cx, cz]; this.lastCell = key; const n = Math.max(Math.abs(cx - from[0]), Math.abs(cz - from[1]), 1); for (let i = 0; i <= n; i++) { const X = Math.round(from[0] + ((cx - from[0]) * i) / n), Z = Math.round(from[1] + ((cz - from[1]) * i) / n); this.put(k, X, Z); } this.W.setGhost(k, cx, cz); this.check(); this.ui.live(); }
  private put(k: PlaceKind, cx: number, cz: number) { const r = this.S.place(k, cx, cz); if (r !== true && r.startsWith('Not enough')) this.why = r; }

  /* ---------- input ---------- */
  private input() {
    const el = this.canvas; const at = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY }); const lift = (e: PointerEvent) => (e.pointerType === 'touch' ? 46 : 0);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      this.audio.start(); if (this.mode !== 'play') return; (document.activeElement as HTMLElement | null)?.blur?.(); try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ } const p = at(e); this.ptr.set(e.pointerId, { ...p, sx: p.x, sy: p.y, t: performance.now(), b: e.button }); this.vx = this.vy = 0;
      if (this.ptr.size === 2) { const [a, b] = [...this.ptr.values()]; this.act = 'pinch'; this.aim = null; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); this.ang = Math.atan2(b.y - a.y, b.x - a.x); this.twist = 0; this.pmx = (a.x + b.x) / 2; this.pmy = (a.y + b.y) / 2; return; }
      this.act = 'none'; this.lastCell = ''; this.who = 0;
      if (this.placing) { if (e.button === 0) { this.act = 'place'; this.moveGhost(p.x, p.y - lift(e)); if (this.painting) { const g = this.W.rig.ground(p.x, p.y - lift(e)); if (g) this.paint(g.x, g.z); } } return; }
      const c = this.W.creatureAt(this.S, p.x, p.y); if (c && c.st === 'free' && e.button === 0) this.who = c.id;
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.ptr.get(e.pointerId), q = at(e); if (!p) { if (this.placing && e.pointerType === 'mouse') this.moveGhost(q.x, q.y); return; } const dx = q.x - p.x, dy = q.y - p.y; p.x = q.x; p.y = q.y;
      if (this.act === 'pinch') { const [a, b] = [...this.ptr.values()]; if (!b) return; const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; const an = Math.atan2(b.y - a.y, b.x - a.x); let da = an - this.ang; if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2; this.ang = an; this.twist += da; if (Math.abs(this.twist) > 0.45) { this.W.rig.turn(Math.sign(this.twist)); this.twist -= Math.sign(this.twist) * 1.5; } this.W.rig.zoom(this.pinch / Math.max(20, d), mx, my); this.W.rig.pan(mx - this.pmx, my - this.pmy); this.W.rig.size += (this.W.rig.tsize - this.W.rig.size) * 0.5; this.pinch = d; this.pmx = mx; this.pmy = my; return; }
      if (this.act === 'place') { this.moveGhost(q.x, q.y - lift(e)); if (this.painting) { const g = this.W.rig.ground(q.x, q.y - lift(e)); if (g) this.paint(g.x, g.z); } return; }
      if (this.act === 'none' && Math.hypot(q.x - p.sx, q.y - p.sy) > (e.pointerType === 'touch' ? 9 : 5)) { this.act = this.who && p.b === 0 ? 'post' : 'pan'; if (this.act === 'post') { this.audio.ui('tap'); if (this.watch) this.endWatch(); } else if (this.watch) this.endWatch(); }
      if (this.act === 'pan') { this.W.rig.pan(dx, dy); this.W.rig.x += (this.W.rig.tx - this.W.rig.x) * 0.6; this.W.rig.z += (this.W.rig.tz - this.W.rig.z) * 0.6; const w = 0.35; this.vx = this.vx * (1 - w) + dx * 60 * w; this.vy = this.vy * (1 - w) + dy * 60 * w; }
      if (this.act === 'post') { const g = this.W.rig.ground(q.x, q.y - lift(e) * 0.6); if (g) this.aim = { ...g, id: this.who }; }
    });
    const up = (e: PointerEvent) => {
      const p = this.ptr.get(e.pointerId); if (!p) return; this.ptr.delete(e.pointerId); const quick = performance.now() - p.t < 450, still = Math.hypot(p.x - p.sx, p.y - p.sy) < 12;
      if (this.act === 'pinch') { this.act = this.ptr.size ? 'pan' : 'none'; this.vx = this.vy = 0; for (const q of this.ptr.values()) { q.sx = q.x; q.sy = q.y; } return; }
      if (this.act === 'post') { if (e.type !== 'pointercancel') this.drop(p.x, p.y - lift(e) * 0.6); this.aim = null; } else if (this.act === 'place') { if (e.pointerType === 'mouse' && !this.painting && e.button === 0 && e.type === 'pointerup') this.confirm(); } else if (this.act === 'none' && quick && still && e.type === 'pointerup' && p.b === 0) this.tap(p.x, p.y);
      this.act = 'none';
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); if (this.mode === 'play') this.W.rig.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.0035)), e.clientX, e.clientY); }, { passive: false });
    addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement).tagName; if (tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key.toLowerCase(); if (k === 'escape') { if (this.placing) this.stopPlacing(); else if (this.watch) this.endWatch(); else this.ui.back(); return; } if (this.mode !== 'play' || this.ui.modal) return; this.keys.add(k);
      if (k === ' ' && tag !== 'BUTTON') { e.preventDefault(); this.togglePause(); } else if (this.ui.fight.on && k >= '1' && k <= '8' && k.length === 1) this.ui.fight.nth(+k - 1); else if (this.ui.fight.on && (k === 'z' || k === 'x' || k === 'c')) { if (!e.repeat) this.ui.fight.cast('zxc'.indexOf(k) as 0 | 1 | 2); } else if (k === 'q') this.W.rig.turn(1); else if (k === 'e') this.W.rig.turn(-1); else if (k === '1' || k === '2' || k === '3') this.setSpeed([1, 2, 4][+k - 1]); else if (k === 'b') this.ui.toggle('build'); else if (k === 'j') this.ui.toggle('journal'); else if (k === '=' || k === '+') this.W.rig.zoom(0.82); else if (k === '-') this.W.rig.zoom(1.2); else if (k === 'v') { if (this.watch) this.endWatch(); else this.startWatch(); } else if (k === 'enter' && this.placing && !this.painting && tag !== 'BUTTON') this.confirm();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => this.keys.clear());
  }
  setSpeed(v: number) { this.speed = v; this.paused = false; this.ui.live(); }
  togglePause() { this.paused = !this.paused; this.ui.live(); }
  private moveGhost(x: number, y: number) { const g = this.W.rig.ground(x, y); if (!g || !this.placing) return; const [cx, cz] = this.cell(g.x, g.z, this.placing); if (this.W.ghost && this.W.ghost.cx === cx && this.W.ghost.cz === cz) return; this.W.setGhost(this.placing, cx, cz); this.check(); this.ui.live(); }
  /** Let go of a creature: onto a workplace, onto something to gather, or simply over there. */
  private drop(x: number, y: number) {
    const S = this.S, c = S.creature(this.who), g = this.W.rig.ground(x, y); if (!c || !g) return; const b = this.W.buildingAt(S, x, y);
    if (b && b.built >= 1 && BUILDS[b.k].slots > 0 && !(S.underAttack && b.k !== 'tower')) { S.assign(c, b.id); if (b.k === 'tower') { c.post = null; } this.ui.whisper(`${c.name} will look after the ${BUILDS[b.k].name.toLowerCase()}.`); if (this.sel?.k === 'creature') this.ui.refresh(); return; }
    if (S.s.phase === 'day' || S.s.phase === 'dawn') { const n = S.nodeNear(g.x, g.z, 2.2); if (n) { S.assign(c, null, n); this.ui.whisper(`${c.name} will gather ${{ wood: 'wood', stone: 'stone', berry: 'berries', glow: 'glow' }[n]}.`); if (this.sel?.k === 'creature') this.ui.refresh(); return; } }
    if (!S.send(c, g.x, g.z)) this.audio.ui('no');
  }
  private tap(x: number, y: number) {
    const S = this.S, s = S.s; if (this.watch) { this.endWatch(); return; }
    if (this.moving) { const c = S.creature(this.moving), g = this.W.rig.ground(x, y); this.moving = 0; if (c && g) S.send(c, g.x, g.z); this.ui.live(); return; }
    const h = this.W.humanAt(S, x, y), c = this.W.creatureAt(S, x, y);
    if (h && h.kind !== 'straw' && S.underAttack && !(c && c.st !== 'free')) { s.focus = s.focus === h.id ? 0 : h.id; this.audio.ui('tap'); return; }
    if (c && this.ui.fight.on && c.st !== 'wild') { this.audio.ui('tap'); this.ui.fight.choose(c.id); return; } if (c) { if (this.sel?.k === 'creature' && this.sel.id === c.id) { S.pet(c); } else { this.select({ k: 'creature', id: c.id }); S.pet(c); } return; }
    const b = this.W.buildingAt(S, x, y); if (b) { if (b.k === 'ward' && S.underAttack && !b.cd) { S.trigger(b); return; } if (b.k === 'gate' && S.underAttack) { S.toggleGate(b); return; } this.audio.ui('open'); this.select(b.ring ? { k: 'ring' } : { k: 'building', id: b.id }); return; }
    const g = this.W.rig.ground(x, y); if (!g) return this.select(null); if (Math.hypot(g.x, g.z) < 3) { this.audio.ui('open'); return this.select({ k: 'heart' }); }
    const p = POIS.find((q) => Math.hypot(q.x - g.x, q.z - g.z) < 3.6); if (p) { this.audio.ui('open'); return this.select({ k: 'poi', id: p.id }); } if (Math.hypot(g.x - OUTPOST[0], g.z - OUTPOST[1]) < 9) { this.audio.ui('open'); return this.select({ k: 'camp' }); }
    if (this.sel) { this.audio.ui('close'); this.select(null); }
  }
  dispose() { cancelAnimationFrame(this.raf); }
}
