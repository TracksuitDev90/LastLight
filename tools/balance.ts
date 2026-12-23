import { STARTERS, type Species } from '../src/data/species';
import { SimplePhys } from '../src/sim/phys';
import { Sim, freshState, TUNE } from '../src/sim/sim';
import { Bot, type BotOpts } from '../src/sim/bot';
if (process.env.HP) TUNE.hp = +process.env.HP; if (process.env.DMG) TUNE.dmg = +process.env.DMG;
const days = +(process.argv[2] ?? 15), seeds = +(process.argv[3] ?? 2), verbose = process.argv.includes('-v'), lazy = process.argv.includes('--lazy'), only = process.argv.find((q) => q.startsWith('--pair='))?.slice(7), brief = process.argv.includes('-b'), moves = (process.argv.find((q) => q.startsWith('--moves='))?.slice(8) ?? (lazy ? 'none' : 'smart')) as BotOpts['moves'];
const pairs: [Species, Species][] = []; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) pairs.push([STARTERS[i], STARTERS[j]]);
for (const [a, b] of only ? [pairs[+only]] : pairs) for (let sd = 1; sd <= seeds; sd++) {
  const S = new Sim(freshState(sd * 977), new SimplePhys()); S.begin(a, b); const o: BotOpts = lazy ? { ult: false, focus: false, rescue: true, post: false, moves } : { ult: true, focus: true, rescue: true, post: false, moves }, bot = new Bot(S, o); let last = 1, minH = 1, retries = 0, dn = 0; const line: string[] = [], t0 = Date.now(); let ph = 'day', steps = 0;
  const acts: Record<string, number> = {}; let fighting = 0;
  while (S.s.day <= days && steps++ < days * 14000) {
    S.step(1 / 30); bot.tick(1 / 30); if (S.underAttack) fighting += 1 / 30; S.ev.length = 0; minH = Math.min(minH, S.s.heart.hp / S.s.heart.max); if (steps % 30 === 0 && S.s.phase !== 'night') for (const c of S.home) acts[c.act.k] = (acts[c.act.k] ?? 0) + 1;
    if (S.s.over === 'lost') { retries++; line.push(`LOST d${S.s.day}`); if (retries > 6) break; S.retry(); }
    if (S.s.phase !== ph) { ph = S.s.phase; if (ph === 'dawn' || verbose) { const r = S.s.report; const s = S.s; line.push(`${ph[0]}${s.day}:n${S.home.length}/${S.capacity} lv${(S.home.reduce((q, c) => q + c.level, 0) / S.home.length).toFixed(1)} H${s.heart.lvl} ${(minH * 100) | 0}% w${s.res.wood | 0} s${s.res.stone | 0} b${s.res.berry | 0} g${s.res.glow | 0} rep${r?.repelled ?? 0} dn${r?.downed.length ?? 0} tk${r?.taken.length ?? 0} held${s.creatures.filter((c) => c.st === 'held').length} mood${(S.home.reduce((q, c) => q + c.mood, 0) / S.home.length) | 0} t${s.time | 0}`); minH = 1; if (ph === 'dawn') { dn += r?.downed.length ?? 0; } } }
    last = S.s.day;
  }
  const s = S.s; console.log(`\n== ${moves} ${a}+${b} #${sd} day${last} retries${retries} downs${dn} tried${s.stats.tried ?? 0} caged${s.stats.caged ?? 0} taken${s.stats.taken} resc${s.stats.rescued} boss${s.bossDone} disc:${s.discovered.join(',')} syn:${s.synergies.length} songs:${s.fight?.songs.length ?? 0} fight:${fighting | 0}s [${Date.now() - t0}ms]`); if (!brief && (verbose || sd === 1)) console.log(line.join('\n')); if (verbose || (!brief && sd === 1 && a === 'fire' && b === 'water')) { const tot = Object.values(acts).reduce((q, w) => q + w, 0); console.log(Object.entries(acts).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${((v / tot) * 100).toFixed(1)}`).join('  ')); const bonds = Object.values(s.bonds).map((q) => q.v | 0).sort((p, q) => q - p); console.log('bonds', bonds.join(' ')); console.log(s.creatures.slice(0, 2).map((c) => `${c.name}: ` + c.memories.map((m) => `d${m.day} ${m.text}`).join(' | ')).join('\n')); }
}
