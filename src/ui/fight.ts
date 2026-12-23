/** Fighting on purpose: who moves next, what it would set off, how the run is going, and the combinations worth keeping. */
import { h, ico, icon, text, button, type Kid } from './dom';
import { DEF, SPECIES, type Species } from '../data/species';
import { ELEMENT, FINALE, MARK, MOVES, songName } from '../data/moves';
import { SYNERGIES, pairOf } from '../data/synergies';
import { STRENGTH, CHAIN_T, active, aimFor, blocked, freshOf, player, playTune, tuneWait, uniq, type Aim, type Kept, type Slot, type Step } from '../sim/combat';
import { floorAt } from '../sim/terrain';
import type { Creature, SimEvent } from '../sim/types';
import { doing } from './words';
import type { UI } from './ui';
import type { Game } from '../game';

const orb = (sp: Species, cls = '') => h('span', { class: `orb ${cls}`, style: `--c:${DEF[sp].color}` }, ico('el-' + sp));
const KEEP = 4;
type Card = { el: HTMLButtonElement; sub: HTMLElement; ring: HTMLElement; num: HTMLElement; m: Slot };

export class FightUI {
  el = h('div', { class: 'fight', hidden: true }); tunes = h('div', { class: 'tunes' });
  private chain = h('div', { class: 'chain', hidden: true }); private keep = h('button', { class: 'keep', type: 'button', hidden: true, onclick: () => this.keepLast() }); private tray = h('div', { class: 'tray' });
  private pick = 0; private cards: Card[] = []; private key = ''; private ck = ''; private tk = ''; private kept = 0; private aims = new Map<string, Aim | null>(); private draft: Step[] = []; private look: Species | null = null; private fresh = ''; on = false;
  constructor(private ui: UI, private g: Game) { this.el.append(this.chain, this.keep, this.tray); }
  private get S() { return this.g.S; } private get f() { return this.S.s.fight!; }

  /** Is anybody about to need these? */
  private want() { const S = this.S, s = S.s; return !this.g.watch && !this.g.placing && (this.f.practice || (S.underAttack && s.victoryT <= 0)); }
  choose(id: number) { const c = this.S.creature(id); if (c && (c.st !== 'free' || c.busy)) { this.ui.snd('no'); this.ui.whisper(`${c.name}: ${doing(this.S, c)}`); return; } const again = this.pick === id; this.pick = id; if (c) { if (again) this.g.fly(c.x, c.z); this.g.audio.voice(c.sp, 'chirp'); } this.g.sel = null; this.ui.live(); }
  nth(i: number) { const c = this.S.home[i]; if (c) this.choose(c.id); }
  cast(m: Slot, x?: number, z?: number) { const c = this.S.creature(this.pick); if (!c) return; const to = x === undefined ? aimFor(this.S, c, m) : null; if (this.S.use(c, m, x, z)) { if (to) { const q = this.g.W.rig.screen(to.x, floorAt(to.x, to.z), to.z), top = this.ui.dock.getBoundingClientRect().top; if (q.x < 10 || q.x > innerWidth - 10 || q.y < 60 || q.y > top) this.g.fly(to.x, to.z); } navigator.vibrate?.(10); this.f.last = undefined; } else { this.ui.snd('no'); const w = blocked(this.S, c, m); if (!w) this.ui.whisper(`Nobody ${c.name} can reach yet.`); } this.ui.live(); }

  private aim(c: Creature, m: Slot) { const k = c.id + '-' + m; if (!this.aims.has(k)) this.aims.set(k, aimFor(this.S, c, m)); return this.aims.get(k)!; }
  /** What this friend could set off right now, if anything. */
  spark(c: Creature): Species | null { for (const m of [0, 1] as const) if (!blocked(this.S, c, m) && !c.order) { const a = this.aim(c, m); if (a?.pair) return a.pair.a === c.sp ? a.pair.b : a.pair.a; } return null; }

  live() {
    const S = this.S, W = this.g.W, on = this.want(); if (on !== this.on) { this.on = on; this.ui.root.classList.toggle('fighting', on); this.el.hidden = !on; this.ui.reroster(); if (on) { this.g.sel = null; this.ui.refresh(); } } W.fightUp = on; this.aims.clear(); if (!on) { W.lead = null; return; }
    let c = S.creature(this.pick); if (!c || c.st !== 'free' || c.busy) { const n = S.home.find((q) => q.st === 'free' && !q.busy); if (n) { this.pick = n.id; c = n; } } W.lead = c?.sp ?? null;
    const key = c ? `${c.id}${c.level >= 3}${c.level >= 5}${c.name}` : ''; if (key !== this.key) { this.key = key; this.deal(c); } if (c) for (const q of this.cards) this.drawCard(c, q); this.drawChain(); this.drawTunes();
  }
  get picked() { return this.pick; }

  private deal(c?: Creature) {
    this.cards = []; this.tray.replaceChildren(); if (!c) return; this.tray.style.setProperty('--c', DEF[c.sp].color);
    for (const m of [0, 1, 2] as Slot[]) {
      if (m === 2 && c.level < 5) continue; const name = m === 2 ? DEF[c.sp].ult : MOVES[c.sp][m].name, sub = h('small'), ring = h('i', { class: 'cd' }), num = h('span', { class: 'num', title: 'How many it would catch' }), el = h('button', { class: `mv ${m === 2 ? 'great' : ''}`, type: 'button', title: m === 2 ? DEF[c.sp].ultText : MOVES[c.sp][m].text }, h('span', { class: 'orb' }, num, ring, ico(m === 2 ? 'star' : 'el-' + c.sp)), h('span', { class: 'grow' }, h('b', null, name.replace('Thunderstorm', 'Thunder\u00adstorm').replace('Barricade', 'Barri\u00adcade')), sub), h('kbd', null, 'ZXC'[m])); this.hold(el, m); this.cards.push({ el, sub, ring, num, m }); this.tray.append(el);
    }
  }
  /** Tap to let them choose the spot. Drag off the button to choose it yourself; time slows down while you do. */
  private hold(el: HTMLElement, m: Slot) {
    let sx = 0, sy = 0, down = false, drag = false; const stop = () => { down = false; if (drag) setTimeout(() => (drag = false), 0); this.g.aiming = null; el.classList.remove('aim'); };
    el.addEventListener('pointerdown', (e) => { if (e.button) return; down = true; drag = false; sx = e.clientX; sy = e.clientY; this.g.audio.start(); const c = this.S.creature(this.pick), a = c && !blocked(this.S, c, m) && m !== 2 ? this.aim(c, m) : null; if (a) this.g.hint = { x: a.x, z: a.z, r: MOVES[c!.sp][m as 0 | 1].shape === 'burst' ? MOVES[c!.sp][m as 0 | 1].r : 1, sp: c!.sp, t: 0.6 }; });
    el.addEventListener('pointermove', (e) => { if (!down || m === 2) return; const c = this.S.creature(this.pick); if (!c || (!drag && (Math.hypot(e.clientX - sx, e.clientY - sy) < 16 || blocked(this.S, c, m)))) return; if (!drag) { drag = true; el.setPointerCapture(e.pointerId); el.classList.add('aim'); } const D = MOVES[c.sp][m], q = this.g.W.rig.ground(e.clientX, e.clientY - (e.pointerType === 'touch' ? 52 : 0)); if (q) this.g.aiming = { x: q.x, z: q.z, r: D.shape === 'burst' ? D.r : 1.1, sp: c.sp }; });
    el.addEventListener('pointerup', (e) => { const a = this.g.aiming; if (drag && a && !document.elementFromPoint(e.clientX, e.clientY)?.closest('.dock')) this.cast(m, a.x, a.z); stop(); }); el.addEventListener('pointercancel', stop); el.addEventListener('click', () => { if (!drag) this.cast(m); }); el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  private drawCard(c: Creature, q: Card) {
    const S = this.S, m = q.m, why = blocked(S, c, m), a = why || c.order ? null : this.aim(c, m), pair = m !== 2 ? a?.pair : undefined, cd = m === 2 ? 1 - c.charge : Math.min(1, (c.mv?.[m] ?? 0) / MOVES[c.sp][m].cd); q.ring.style.setProperty('--k', String(1 - cd)); q.el.classList.toggle('off', !!why); q.el.classList.toggle('hot', !!pair); q.el.classList.toggle('lit', m === 2 && !why); q.el.setAttribute('aria-disabled', String(!!why)); if (pair) q.el.style.setProperty('--a', DEF[pair.a === c.sp ? pair.b : pair.a].color);
    let t = ''; if (c.order?.m === m) t = c.order.hold ? 'Waiting' : 'On the way'; else if (why) t = m === 2 && c.level >= 5 ? `${why} ready` : why; else if (m === 2) t = this.f.practice ? 'Not on the straw folk' : 'Ready'; else if (pair) { const known = S.s.synergies.includes(pair.id), els = this.f.chain ? uniq(this.f.chain.els) : [], fin = els.length >= 2 && !els.includes(c.sp); t = fin ? FINALE[c.sp].name : known ? pair.name + (freshOf(S, pair.id) < 0.55 ? ', again' : '') : 'Something new'; } else t = a ? (a.n > 1 ? `Hits ${a.n}` : 'Hits one') : 'Out of reach'; text(q.sub, t); text(q.num, a && pair && a.n > 1 ? String(a.n) : '');
  }
  private drawChain() {
    const ch = this.f.chain, l = this.f.last; this.chain.hidden = !ch; if (ch) {
      const key = ch.els.join() + ch.ids.length; if (key !== this.ck) { this.ck = key; const els = uniq(ch.els), n = ch.ids.length, q = SYNERGIES.find((x) => x.id === ch.ids[n - 1])!; this.chain.replaceChildren(h('span', { class: 'els' }, ...els.map((e) => orb(e)), els.length < 3 ? h('span', { class: 'orb next' }, '?') : null), h('span', { class: 'grow' }, h('b', null, els.length >= 3 ? songName(els) : q.name), h('small', null, this.fresh === q.id ? q.text : els.length >= 3 ? `${n} in a row` : 'A third element makes a finale')), h('b', { class: 'times' }, `\u00d7${STRENGTH[Math.min(n, STRENGTH.length) - 1]}`), h('i', { class: 'left' })); } (this.chain.lastElementChild as HTMLElement).style.transform = `scaleX(${Math.max(0, ch.t / CHAIN_T)})`;
    } else this.ck = '';
    const show = !ch && !!l && l.steps.length > 1 && this.S.s.time - l.t < 9 && !this.f.kept.some((k) => same(k.steps, l.steps)); this.keep.hidden = !show; if (show && this.kept !== l!.t) { this.kept = l!.t; this.keep.replaceChildren(h('span', { class: 'els' }, ...l!.steps.map((q) => orb(q.sp))), h('span', { class: 'grow' }, h('b', null, `Keep ${title(l!.steps, l!.ids[0])}`), h('small', null, this.f.kept.length >= KEEP ? `Takes the place of ${this.f.kept[0].name}` : 'Play it back with one tap'))); }
  }
  private keepLast() { const l = this.f.last; if (!l) return; if (this.f.kept.length >= KEEP) this.f.kept.shift(); this.f.kept.push({ name: title(l.steps, l.ids[0]), steps: l.steps.slice() }); this.f.last = undefined; this.ui.snd('yes'); this.ui.live(); }
  private drawTunes() {
    const S = this.S, ks = this.f.kept, key = ks.map((k) => k.name + k.steps.length).join('|'); if (key !== this.tk) { this.tk = key; this.tunes.replaceChildren(...ks.map((k) => h('button', { class: 'tune', type: 'button', title: k.name, 'aria-label': `Play ${k.name}`, onclick: () => { if (!playTune(S, k)) { this.ui.snd('no'); const w = tuneWait(S, k); this.ui.whisper(typeof w === 'string' ? `${w}.` : w > 0 ? `Ready in ${Math.ceil(w)} seconds.` : 'Nobody close enough yet.'); } this.ui.live(); } }, h('span', { class: 'els' }, ...k.steps.map((q) => orb(q.sp))), h('small'))))}
    ks.forEach((k, i) => { const e = this.tunes.children[i] as HTMLElement | undefined; if (!e) return; const w = tuneWait(S, k), run = this.f.tune?.k === k; e.classList.toggle('off', w !== 0 && !run); e.classList.toggle('run', run); text(e.lastElementChild as HTMLElement, run ? 'Playing' : typeof w === 'string' ? '' : w > 0 ? `${Math.ceil(w)}s` : ''); });
  }

  event(e: SimEvent) {
    if (e.e !== 'combo' && e.e !== 'finale') return; const W = this.g.W, calm = matchMedia('(prefers-reduced-motion: reduce)').matches; if (!calm) this.g.stop = e.e === 'finale' ? 0.2 : 0.09; const q = W.rig.screen(e.x, floorAt(e.x, e.z) + 3, e.z);
    if (e.e === 'combo') { this.fresh = e.first ? e.id : ''; this.ck = ''; const s = SYNERGIES.find((x) => x.id === e.id)!, p = h('span', { class: `pop ${e.first ? 'first' : ''} ${e.weak ? 'weak' : ''}`, style: `left:${Math.max(80, Math.min(W.rig.w - 80, q.x))}px;top:${Math.max(120, q.y)}px;--a:${DEF[s.a].color};--b:${DEF[s.b].color}` }, h('b', null, s.name), h('small', null, e.first ? 'New' : e.weak ? 'They have seen that one' : e.n > 1 ? `\u00d7${STRENGTH[Math.min(e.n, STRENGTH.length) - 1]}` : '')); this.ui.pins.append(p); setTimeout(() => p.remove(), 1500); if (navigator.vibrate) navigator.vibrate(18); }
    else { const F = FINALE[e.el], p = h('div', { class: 'grand', style: `--a:${DEF[e.els[0]].color};--b:${DEF[e.el].color}` }, h('span', { class: 'els' }, ...e.els.slice(0, 5).map((x) => orb(x))), h('b', null, F.name), h('span', null, songName(e.els), e.first ? h('small', null, 'First time') : null)); this.ui.pins.append(p); setTimeout(() => p.remove(), 2400); if (navigator.vibrate) navigator.vibrate([20, 40, 50]); }
  }

  /* ---------- the journal page ---------- */
  page(redo: () => void): HTMLElement {
    const S = this.S, s = S.s, f = this.f, seen = s.synergies, known = (sp: Species) => s.discovered.includes(sp) || S.home.some((c) => c.sp === sp); if (!this.look || !known(this.look)) this.look = S.home[0]?.sp ?? 'fire'; const me = this.look;
    const rows = SPECIES.filter((q) => q !== me).map((q) => { const p = pairOf(me, q)!, got = seen.includes(p.id); return h('li', { class: got ? '' : 'off' }, h('span', { class: 'els' }, orb(me), known(q) ? orb(q) : h('span', { class: 'orb next' }, '?')), h('span', { class: 'grow' }, h('b', null, got ? p.name : 'Not seen yet'), h('small', null, got ? p.text : known(q) ? p.hint : 'Somebody you have not met.'))); });
    return h('div', { class: 'combos' }, h('p', null, 'Everyday attacks leave their element on people. A chosen move from a different element sets the pair off. Three different elements in a row end in a finale.'),
      h('div', { class: 'row' }, s.phase === 'day' || s.phase === 'dawn' ? button('primary', () => { if (S.practise(true)) { this.ui.snd('yes'); this.ui.close(); this.g.select(null); const h0 = s.humans.find((q) => q.kind === 'straw'); if (h0) this.g.fly(h0.x, h0.z, this.g.W.rig.home() * 0.8); } }, 'Practise on straw folk', 'target') : null, button('', () => { this.ui.snd('open'); this.draft = []; this.compose(); }, 'Make a combination', 'pencil')),
      f.kept.length ? h('ul', { class: 'kepts' }, ...f.kept.map((k) => h('li', null, h('span', { class: 'els' }, ...k.steps.map((q) => orb(q.sp))), h('span', { class: 'grow' }, h('b', null, k.name), h('small', null, k.steps.map((q) => MOVES[q.sp][q.m].name).join(', then '))), button('bare', () => { f.kept = f.kept.filter((q) => q !== k); this.ui.snd('close'); redo(); }, null, 'close', { title: `Forget ${k.name}` })))) : null,
      h('div', { class: 'elrow', role: 'tablist' }, ...SPECIES.map((q) => h('button', { type: 'button', class: q === me ? 'on' : '', disabled: !known(q), 'aria-label': known(q) ? ELEMENT[q] : 'Not met yet', style: `--c:${DEF[q].color}`, onclick: () => { this.look = q; this.ui.snd(); redo(); } }, known(q) ? orb(q) : h('span', { class: 'orb next' }, '?')))),
      h('p', { class: 'faint' }, `${ELEMENT[me]} leaves people ${MARK[me].toLowerCase()}. Last of three, it makes a ${FINALE[me].name}: ${FINALE[me].text.charAt(0).toLowerCase()}${FINALE[me].text.slice(1)}`), h('ul', { class: 'pairs' }, ...rows), h('p', { class: 'faint' }, `${seen.length} of ${SYNERGIES.length} pairs seen.`),
      f.songs.length ? h('h3', null, `Runs of three, ${f.songs.length} of 336`) : null, f.songs.length ? h('ul', { class: 'songs' }, ...f.songs.slice().reverse().slice(0, 40).map((k) => { const e = k.split('>') as Species[]; return h('li', null, h('span', { class: 'els' }, ...e.map((q) => orb(q))), songName(e)); })) : null);
  }
  /** Lay out up to three steps by hand and see what they ought to do. */
  private compose() {
    const S = this.S, d = this.draft, who = S.home, meet = (i: number): Kid => { if (i >= d.length) return null; const p = pairOf(d[i - 1].sp, d[i].sp); return h('li', { class: 'meet' }, ico(p ? 'star' : 'arrow'), !p ? 'Same element. Nothing extra' : S.s.synergies.includes(p.id) ? h('b', null, p.name) : 'Something you have not seen'); }, els = uniq(d.map((q) => q.sp)), again = () => this.compose();
    const slots = h('ol', { class: 'steps' }, ...d.flatMap((q, i) => [i ? meet(i) : null, h('li', null, orb(q.sp), h('span', { class: 'grow' }, h('b', null, MOVES[q.sp][q.m].name), h('small', null, player(S, q)?.name ?? DEF[q.sp].name)), button('bare', () => { d.splice(i, 1); this.ui.snd('close'); again(); }, null, 'close', { title: 'Take this step out' }))]), els.length >= 3 ? h('li', { class: 'meet' }, ico('star'), h('b', null, FINALE[d[2].sp].name)) : null);
    const list = h('div', { class: 'opts' }, ...who.flatMap((c) => ([0, 1] as const).filter((m) => c.level >= MOVES[c.sp][m].lvl && !d.some((q) => q.who === c.id && q.m === m)).map((m) => h('button', { class: 'opt', type: 'button', onclick: () => { d.push({ who: c.id, sp: c.sp, m }); this.ui.snd(); again(); } }, orb(c.sp), h('span', { class: 'grow' }, h('b', null, MOVES[c.sp][m].name), h('small', null, `${c.name}. ${MOVES[c.sp][m].text}`))))));
    const f = this.f, name = title(d); this.ui.open('compose', h('div', { class: 'card journal compose' }, this.ui.mhead(d.length > 1 ? name : 'Make a combination'), h('div', null, d.length ? slots : h('p', { class: 'faint' }, 'Choose who starts. Two or three steps, one after another, in the same place.')), h('div', { class: 'scroll' }, d.length < 3 ? list : null), h('div', { class: 'row end' }, button('quiet', () => { this.ui.snd('close'); this.ui.journal('combos'); }, 'Back'), h('button', { class: 'b primary', type: 'button', disabled: d.length < 2, onclick: () => { if (f.kept.length >= KEEP) f.kept.shift(); f.kept.push({ name, steps: d.slice() }); this.draft = []; this.ui.snd('yes'); this.g.store(); this.ui.journal('combos'); } }, h('span', { class: 'l' }, f.kept.length >= KEEP ? `Swap for ${f.kept[0].name}` : 'Keep it')))));
  }
  /** What they can do, for the creature's own page. */
  static skills(c: Creature): Kid[] { return ([0, 1] as const).map((m) => { const D = MOVES[c.sp][m], no = c.level < D.lvl; return h('li', { class: no ? 'off' : '' }, h('span', { class: 'ic', style: `color:${DEF[c.sp].color}`, html: icon('el-' + c.sp) }), h('span', null, h('b', null, D.name), h('small', null, no ? `Learned at level three. ${D.text}` : D.text))); }); }
}
const same = (a: Step[], b: Step[]) => a.length === b.length && a.every((q, i) => q.sp === b[i].sp && q.m === b[i].m);
function title(st: Step[], id?: string) { const e = uniq(st.map((q) => q.sp)); if (e.length >= 3) return songName(e); const p = id ? SYNERGIES.find((q) => q.id === id) : e.length === 2 ? pairOf(e[0], e[1]) : undefined; return p?.name ?? 'this'; }
export { active };
export type { Kept };
