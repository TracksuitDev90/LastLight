/** Dev only: jump the real simulation to a moment and look at it. stage.html?pair=fire,water&day=6&phase=night&t=30&size=20 */
import { Sim, freshState } from '../src/sim/sim';
import { SimplePhys } from '../src/sim/phys';
import { Bot } from '../src/sim/bot';
import { World, QUALITY } from '../src/render/world';
import { SPECIES, type Species } from '../src/data/species';
const q = new URLSearchParams(location.search), num = (k: string, d: number) => +(q.get(k) ?? d);
const S = new Sim(freshState(num('seed', 977)), new SimplePhys()); const [a, b] = (q.get('pair') ?? 'fire,water').split(',') as Species[]; S.begin(a, b); const bot = new Bot(S);
const day = num('day', 1), phase = q.get('phase') ?? 'day', t = num('t', 30); let guard = 0; if (q.has('weather')) S.s.weather = q.get('weather') as 'rain';
while (!(S.s.day === day && S.s.phase === phase && S.s.t >= t) && guard++ < 400000 && S.s.day <= day) { S.step(1 / 30); bot.tick(1 / 30); S.ev.length = 0; if (S.s.over === 'lost') S.retry(); if (q.has('weather') && S.s.day === day) { S.s.weather = q.get('weather') as 'rain'; S.s.rainFrom = 0; S.s.rainFor = 500; } }
if (q.has('all')) for (const sp of SPECIES) if (!S.home.some((c) => c.sp === sp)) { const w = S.spawnWild(sp); S.join(w, null); w.x = Math.random() * 9 - 4; w.z = Math.random() * 9 - 4; }
// q is a quality name, or JSON to try settings that have no name.
const Q = q.get('q')?.startsWith('{') ? { ...QUALITY.medium, ...JSON.parse(q.get('q')!) } : QUALITY[(q.get('q') as 'high') ?? 'high'];
const w = new World(document.getElementById('c') as HTMLCanvasElement, Q); w.resize(innerWidth, innerHeight); S.pre = () => w.remember(S);
w.rig.look(num('x', 0), num('z', 0), num('size', 21)); w.rig.yaw = w.rig.tyaw = Math.PI / 4 + num('turn', 0) * Math.PI / 2; if (q.has('follow')) { const f = q.get('follow'); const c = f === 'human' ? S.s.humans.find((h) => h.st !== 'guard') : f === 'warden' ? S.s.humans.find((h) => h.kind === 'warden') : S.s.creatures.find((c) => c.sp === f); if (c) w.rig.look(c.x, c.z, num('size', 12)); } w.rig.snap(); if (q.has('grid')) { w.grid = 1; w.setGhost('workshop', 35, 28); }
const step = (dt: number) => { S.advance(dt); bot.tick(dt); w.events(S.ev); S.ev.length = 0; w.render(S, dt, dt); };
const n = num('warm', 50); w.post.size(120, 120, 0); for (let i = 0; i < n; i++) { if (i === n - 2) w.resize(innerWidth, innerHeight); if (i >= n - 2 || i < 2) step(1 / 30); else { S.advance(1 / 30); bot.tick(1 / 30); w.events(S.ev); S.ev.length = 0; w.render(S, 1 / 30, 1 / 30); } }
console.log(JSON.stringify({ calls: w.r.info.render.calls, tris: w.r.info.render.triangles, day: S.s.day, phase: S.s.phase, n: S.home.length, humans: S.s.humans.length }));
Object.assign(window as object, { ready: true, S, w }); if (q.has('live')) { let last = performance.now(); (function loop(now = performance.now()) { step(Math.min(0.05, (now - last) / 1000)); last = now; requestAnimationFrame(loop); })(); }
