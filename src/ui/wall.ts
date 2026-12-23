/** The ring wall's part of the interface: one card, and one button you hold down. */
import { h, ico, text } from './dom';
import { RES, RES_NAME } from '../data/res';
import type { Cost } from '../data/buildings';
import { DIRS, type Dir } from '../sim/terrain';
import { GATE, planRing, POST } from '../sim/ring';
import type { UI } from './ui';
import type { Game } from '../game';

const MADE = ['timber', 'stone and timber', 'white stone'], ROAD: Record<Dir, string> = { west: 'West', south: 'South', east: 'East' };
const short = (g: Game, c: Cost) => RES.find((r) => g.S.s.res[r] < (c[r] ?? 0));

export class WallUI {
  chip: HTMLButtonElement; private num = h('b'); private sub = h('small'); private arc = h('i', { class: 'arc' }); private timer = 0;
  constructor(private ui: UI, private g: Game) { this.chip = this.holder('wallchip', [h('span', { class: 'dialet' }, this.arc, ico('wall')), h('span', null, this.num, this.sub)]); this.chip.hidden = true; }

  /** Press for one stretch, keep pressing for more, faster and faster. */
  private holder(cls: string, kids: Node[]) {
    const b = h('button', { class: cls, type: 'button' }, ...kids); let n = 0; const stop = () => { clearTimeout(this.timer); this.timer = 0; b.classList.remove('held'); };
    const one = () => { const S = this.g.S, i = S.ringInfo(); if (S.pour()) { n++; b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); navigator.vibrate?.(8); this.ui.live(); return true; } if (i?.next) { const r = short(this.g, i.next); this.ui.snd('no'); if (r) this.ui.whisper(`Out of ${RES_NAME[r].toLowerCase()}. Bring some more home and carry on.`); } return false; };
    const go = () => { if (!one()) { stop(); return; } this.timer = window.setTimeout(go, Math.max(70, 330 - n * 26)); };
    b.addEventListener('pointerdown', (e) => { if (e.button) return; this.g.audio.start(); n = 0; b.classList.add('held'); if (this.ringBehind()) { if (this.g.S.startRing()) { this.ui.snd('yes'); this.ui.refresh(); } } go(); }); for (const k of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) b.addEventListener(k, stop); b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('click', (e) => { if (e.detail === 0) one(); }); return b;
  }
  private ringBehind() { const s = this.g.S.s; return !!s.ring && s.ring.lvl < s.heart.lvl; }

  live(quiet: boolean) { this.chipLive(quiet); this.ui.root.classList.toggle('chip-up', !this.chip.hidden); }
  private chipLive(quiet: boolean) {
    const S = this.g.S, s = S.s, r = s.ring, c = this.chip; if (!r || quiet || S.underAttack || (s.phase === 'night' && !s.raid.peaceful)) { c.hidden = true; return; } const i = S.ringInfo()!, behind = this.ringBehind(), work = i.left + i.rising > 0 || behind, up = !work && i.tier < i.total; c.hidden = !(work || up); if (c.hidden) return;
    const k = up ? i.tier / i.total : i.up / i.total; this.arc.style.setProperty('--k', String(behind ? 0 : k)); text(this.num, behind ? 'Move the wall out' : up ? `Rebuilding ${i.tier} of ${i.total}` : `Wall ${i.up} of ${i.total}`); const lack = i.next && short(this.g, i.next); text(this.sub, behind ? 'Hold to carry it' : i.old && i.left ? 'Hold to carry it' : lack ? `Needs ${RES_NAME[lack].toLowerCase()}` : 'Hold to build'); c.classList.toggle('dry', !!lack && !behind);
  }

  card(): HTMLElement {
    const g = this.g, S = g.S, s = S.s, ui = this.ui, r = s.ring, img = h('img', { class: 'thumb', src: g.W.thumb('ring', r?.tier ?? 1), alt: '' });
    if (!r) {
      const posts = planRing(S), gates = posts.filter((p) => p.gate).length, all: Cost = { wood: (posts.length - gates) * POST.wood! + gates * GATE.wood! }; g.W.wall.preview = posts;
      return h('section', { class: 'sheet thing' }, h('div', { class: 'head' }, img, h('div', { class: 'grow' }, h('b', { class: 'name' }, 'Ring wall'), h('p', { class: 'doing' }, 'It follows the edge of the light by itself and puts a gate on every road.')), ui.closer()),
        h('dl', { class: 'facts' }, h('div', null, h('dt', null, 'Stretches'), h('dd', null, h('b', null, String(posts.length - gates)))), h('div', null, h('dt', null, 'Gates'), h('dd', null, h('b', null, String(gates)))), h('div', null, h('dt', null, 'All told'), h('dd', null, ui.cost(all)))),
        h('button', { class: 'b primary wide', type: 'button', onclick: () => { if (S.startRing()) { ui.snd('yes'); g.W.wall.preview = null; ui.refresh(); g.store(); } } }, ico('flag'), h('span', { class: 'l' }, 'Mark it out')), h('p', { class: 'faint' }, 'Marking it is free. After that it goes up a stretch at a time, whenever there is wood.'));
    }
    g.W.wall.preview = null; const title = h('p', { class: 'sub' }), say = h('p', { class: 'doing' }), bar = h('i'), num = h('span', { class: 'mw' }), costs = h('span', { class: 'cost' }), hl = h('span', { class: 'l' }), hold = this.holder('b primary wide hold', [ico('wall'), hl, costs]), str = h('button', { class: 'b wide', type: 'button', onclick: () => { if (S.strengthen()) { ui.snd('yes'); ui.refresh(); } else ui.snd('no'); } }, ico('up'), h('span', { class: 'l' }, `Rebuild in ${MADE[Math.min(2, r.tier)]}`)), why = h('p', { class: 'faint' }); let ck = '';
    const sw = (on: () => boolean, l: string, f: () => void) => { const b = h('button', { class: 'switch', type: 'button', role: 'switch', onclick: () => { f(); ui.snd(); ui.live(); } }, h('span', null, l), h('i')); ui.sheetLives.push(() => { b.classList.toggle('on', on()); b.setAttribute('aria-checked', String(on())); }); return b; };
    ui.sheetLives.push(() => {
      const i = S.ringInfo(), R = s.ring; if (!i || !R) return; const behind = this.ringBehind(), work = i.left + i.rising > 0 || behind, up = !work && i.tier < i.total, k = up ? i.tier / i.total : i.up / i.total; text(title, `${R.closed ? 'Closed' : 'Going up'}, in ${MADE[Math.max(0, R.tier - 1)]}`); bar.style.width = `${(behind ? 0 : k) * 100}%`; text(num, `${up ? i.tier : i.up} of ${i.total}`);
      text(say, behind ? 'The light reaches further now. The posts can be carried out to the new edge.' : work ? (i.old ? 'Carrying the old posts out to the new edge.' : `Starts at the ${ROAD[R.from].toLowerCase()} road and works round both ways.`) : up ? 'Going round again, one stretch at a time.' : i.worst < 0.6 ? 'Standing, but it has seen a bad night. Earth will see to it.' : 'Nobody gets in except through a gate.');
      hold.hidden = !(work || up); text(hl, behind || (i.old && i.left) ? 'Hold to carry it out' : 'Hold to build'); const c = i.next && !behind ? i.next : {}, key = JSON.stringify(c); if (key !== ck) { ck = key; costs.replaceChildren(...RES.filter((q) => c[q]).map((q) => h('span', { class: `r-${q}` }, ico(q), String(c[q])))); } const lack = i.next && !behind ? short(g, i.next) : undefined; hold.classList.toggle('dry', !!lack);
      const can = S.canStrengthen(); str.hidden = work || up || R.tier >= 3; str.disabled = can !== true; text(why, work || up ? (i.need.wood || i.need.stone ? `Still wants ${RES.filter((q) => i.need[q]).map((q) => `${i.need[q]} ${RES_NAME[q].toLowerCase()}`).join(', ')}.` : '') : can === true || R.tier >= 3 ? '' : can + '.');
    });
    return h('section', { class: 'sheet thing' }, h('div', { class: 'head' }, img, h('div', { class: 'grow' }, h('b', { class: 'name' }, 'Ring wall'), title, say), ui.closer()), h('div', { class: 'meter' }, h('span', null, 'Round'), h('span', { class: 'track' }, bar), num), hold, str, why,
      h('div', { class: 'from' }, h('span', null, 'Start from'), h('div', { class: 'seg' }, ...DIRS.map((d) => { const b = h('button', { type: 'button', onclick: () => { r.from = d; ui.snd(); const p = r.posts.find((q) => q.gate === d); if (p) g.fly((p.cx * 2 - 63) * 0.7, (p.cz * 2 - 63) * 0.7); ui.live(); } }, ROAD[d]); ui.sheetLives.push(() => b.classList.toggle('on', s.ring?.from === d)); return b; }))),
      sw(() => !!s.ring?.auto, 'Use whatever the stores have to spare', () => { r.auto = !r.auto; }), sw(() => !!s.ring?.shut, 'Shut the gates when the horn sounds', () => { r.shut = !r.shut; }), h('div', { class: 'row end' }, ui.sure('small', 'Take it all down', 'Tap again. You get most of it back', () => { S.strikeRing(); g.select(null); })));
  }
}
