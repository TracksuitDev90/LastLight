/**
 * The ring wall. Nobody lays it by hand: it plans itself along the edge of the Heartlight, puts a gate wherever a road comes in,
 * joins up with rocks and buildings that are already in the way, and then goes up section by section as supplies arrive.
 * When the light grows, the posts are pulled up and carried out to the new edge.
 */
import { dist2 } from '../core/math';
import { BUILDS, type Cost } from '../data/buildings';
import { DIRS, HALF, floorAt, getValley, roadLines, toXZ, waterDepth, type Dir } from './terrain';
import { cellOf } from './nav';
import { LIGHT, STORE, type Sim } from './sim';
import type { Building } from './types';

/** `gate` is the road that comes in here, if one does. */
export interface Post { cx: number; cz: number; gate: Dir | null }
export interface Ring { /** Heart level this plan follows. */ lvl: number; /** 1 timber, 2 stone, 3 crystal. */ tier: number; /** The road it starts from. */ from: Dir; /** Keep going by itself as supplies come in. */ auto: boolean; /** Shut the gates when a horn sounds. */ shut: boolean; closed: boolean; /** It has been closed at least once. */ said: boolean; t: number; posts: Post[] }

export const POST: Cost = { wood: 2 }, GATE: Cost = { wood: 6 };
/** What the wall leaves alone when it is working by itself: it only ever spends what the stores are getting too full of. */
export const keep = (S: Sim) => Math.round(STORE[S.s.heart.lvl - 1] * 0.55);
const C = 64, mid = (c: number) => c * 2 + 1 - HALF, key = (cx: number, cz: number) => cz * C + cx;

/** Is this 2 m square already impassable all by itself? */
function solid(S: Sim, cx: number, cz: number) { const V = getValley().nav; let n = 0; for (const o of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) if (!V[cellOf(mid(cx) + o[0], mid(cz) + o[1])]) n++; return n; }
/** Something of ours already stands here and would stop a person. */
function occupied(S: Sim, cx: number, cz: number): Building | undefined { return S.s.buildings.find((b) => { const n = BUILDS[b.k].size; return b.k !== 'garden' && b.k !== 'pond' && cx >= b.cx && cx < b.cx + n && cz >= b.cz && cz < b.cz + n; }); }

/** The cheapest closed loop round the Heartlight, close to the edge of the light. */
export function planRing(S: Sim, lvl = S.s.heart.lvl): Post[] {
  const s = S.s, L = LIGHT[lvl - 1], want = L - 1.5, lo = Math.max(7, L - 5.4), hi = L + 0.5, V = getValley(), cost = new Map<number, number>();
  const taken = new Map<number, Building>(); for (const b of s.buildings) { const n = BUILDS[b.k].size; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) taken.set(key(b.cx + i, b.cz + j), b); }
  for (let cz = 0; cz < C; cz++) for (let cx = 0; cx < C; cx++) {
    const x = mid(cx), z = mid(cz), r = Math.hypot(x, z); if (r < lo || r > hi) continue; let c = 1 + (r - want) ** 2 * 0.34; const b = taken.get(key(cx, cz)), n = solid(S, cx, cz);
    if (b) c += b.k === 'wall' || b.k === 'gate' ? -0.6 : b.k === 'garden' || b.k === 'pond' ? 40 : 1.4; else if (n === 4) c += 0.3; else { if (n) c += 3; if (waterDepth(x, z) > 0.12) c += 3.6; if (V.nodes.some((q) => dist2(q.x, q.z, x, z) < 1.9)) c += 30; if (V.trees.some((t, i) => !s.cleared.includes(i) && dist2(t.x, t.z, x, z) < 1.8)) c += 1; if (s.decor.some((d) => d.cx === cx && d.cz === cz && d.k !== 'path')) c += 1.2; }
    cost.set(key(cx, cz), Math.max(0.25, c));
  }
  // Unroll the ring along the ray that points west: once round means arriving back on the starting square one turn later.
  const N = C * C, H = C / 2; let best: number[] = [], bc = 1e9;
  for (let sx = 0; sx < H; sx++) {
    const start = key(sx, H); if (!cost.has(start)) continue; const g = new Map<number, number>([[start, 0]]), from = new Map<number, number>(), done = new Set<number>(), open: number[] = [start], goal = start + N;
    while (open.length) {
      let k = 0; for (let i = 1; i < open.length; i++) if (g.get(open[i])! < g.get(open[k])!) k = i; const q = open.splice(k, 1)[0]; if (done.has(q)) continue; done.add(q); if (q === goal || g.get(q)! > bc) break;
      const turn = q >= N ? 1 : 0, c = q % N, cx = c % C, cz = Math.floor(c / C);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue; const nx = cx + dx, nz = cz + dz, w = cost.get(key(nx, nz)); if (w === undefined) continue; let t = turn;
        if (nx < H && cx < H) { if (cz >= H && nz < H) continue; if (cz < H && nz >= H) { if (turn) continue; t = 1; } }
        const e = key(nx, nz) + t * N, v = g.get(q)! + w * (dx && dz ? 1.3 : 1); if (v < (g.get(e) ?? 1e9)) { g.set(e, v); from.set(e, q); open.push(e); }
      }
    }
    const v = g.get(goal); if (v !== undefined && v < bc && done.has(goal)) { bc = v; best = []; for (let q = goal; q !== start; q = from.get(q)!) best.push(q % N); }
  }
  const posts: Post[] = best.reverse().map((c) => ({ cx: c % C, cz: Math.floor(c / C), gate: null }));
  for (const d of DIRS) {
    let bi = -1, bd = 1e9; const line = roadLines[d].map(([u, v]) => toXZ(u, v)).filter(([x, z]) => { const r = Math.hypot(x, z); return r > lo - 2 && r < hi + 2; });
    posts.forEach((p, i) => { if (p.gate || solid(S, p.cx, p.cz) > 1 || (taken.get(key(p.cx, p.cz)) && !['wall', 'gate'].includes(taken.get(key(p.cx, p.cz))!.k))) return; const x = mid(p.cx), z = mid(p.cz); let m = 1e9; for (let k = 1; k < line.length; k++) { const [ax, az] = line[k - 1], [bx, bz] = line[k], l = (bx - ax) ** 2 + (bz - az) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l)); m = Math.min(m, dist2(x, z, ax + (bx - ax) * t, az + (bz - az) * t)); } if (m < bd) { bd = m; bi = i; } });
    if (bi >= 0) posts[bi].gate = d;
  }
  return posts;
}

/** Where each section really stands: the staircase of squares, relaxed into a curve. `a` and `b` are its two ends. */
export interface Stand { x: number; z: number; ax: number; az: number; bx: number; bz: number; yaw: number; len: number; y: number; slope: number }
const memo = new WeakMap<Post[], Stand[]>();
export function stands(posts: Post[]): Stand[] {
  const had = memo.get(posts); if (had) return had; const n = posts.length, base = posts.map((p) => [mid(p.cx), mid(p.cz)] as [number, number]); let p = base.map((q) => q.slice() as [number, number]);
  for (let k = 0; k < 5; k++) p = p.map((q, i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n], x = q[0] * 0.5 + (a[0] + b[0]) * 0.25, z = q[1] * 0.5 + (a[1] + b[1]) * 0.25, dx = x - base[i][0], dz = z - base[i][1], d = Math.hypot(dx, dz), f = d > 0.8 ? 0.8 / d : 1; return [base[i][0] + dx * f, base[i][1] + dz * f]; });
  const foot = (x: number, z: number) => { const y = floorAt(x, z), w = waterDepth(x, z); return w > 0.1 ? y + w - 0.3 : y; };
  const out = p.map((q, i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n], ax = (a[0] + q[0]) / 2, az = (a[1] + q[1]) / 2, bx = (b[0] + q[0]) / 2, bz = (b[1] + q[1]) / 2, len = Math.hypot(bx - ax, bz - az), ya = foot(ax, az), yb = foot(bx, bz), x = (ax + bx) / 2, z = (az + bz) / 2; return { x, z, ax, az, bx, bz, yaw: Math.atan2(-(bz - az), bx - ax), len, y: Math.min((ya + yb) / 2, foot(x, z)), slope: (yb - ya) / len }; });
  memo.set(posts, out); return out;
}

export type Status = 'open' | 'rising' | 'up' | 'joined';
export function statusOf(S: Sim, p: Post): { st: Status; b?: Building } { const b = occupied(S, p.cx, p.cz); if (b) return b.k === 'wall' || b.k === 'gate' ? { st: b.built < 1 ? 'rising' : 'up', b } : { st: 'joined', b }; return { st: solid(S, p.cx, p.cz) === 4 ? 'joined' : 'open' }; }
export const partOf = (S: Sim, b: Building) => !!S.s.ring && (b.k === 'wall' || b.k === 'gate') && b.ring === S.s.ring.lvl;

/** Sections in the order they go up: from the chosen road, outwards both ways. */
export function order(r: Ring): number[] { const n = r.posts.length, at = Math.max(0, r.posts.findIndex((p) => p.gate === r.from)), o = [at]; for (let i = 1; o.length < n; i++) { o.push((at + i) % n); if (o.length < n) o.push((at - i + n) % n); } return o; }

export interface RingInfo { total: number; up: number; rising: number; left: number; /** Sections still standing at the old edge. */ old: number; tier: number; /** What finishing it would take. */ need: Cost; next: Cost | null; worst: number }
export function ringInfo(S: Sim): RingInfo | null {
  const r = S.s.ring; if (!r) return null; const o: RingInfo = { total: r.posts.length, up: 0, rising: 0, left: 0, old: S.s.buildings.filter((b) => b.ring && b.ring !== r.lvl).length, tier: 0, need: {}, next: null, worst: 1 }; let spare = o.old;
  const add = (c: Cost) => { for (const k in c) { const q = k as keyof Cost; o.need[q] = (o.need[q] ?? 0) + (c[q] ?? 0); } o.next ??= c; };
  for (const i of order(r)) { const p = r.posts[i], { st, b } = statusOf(S, p); if (st === 'open') { o.left++; if (spare > 0) { spare--; o.next ??= {}; } else add(p.gate ? GATE : POST); } else if (st === 'rising') o.rising++; else { o.up++; if (b && st === 'up' && b.built >= 1) o.worst = Math.min(o.worst, b.hp / S.bMax(b)); } }
  for (const i of order(r)) { const { st, b } = statusOf(S, r.posts[i]); if (st === 'up' && b && b.ring) { if (b.lvl >= r.tier || b.up > 0) o.tier++; else add(BUILDS[b.k].upgrade!(b.lvl)); } else if (st === 'joined') o.tier++; }
  return o;
}

export function startRing(S: Sim, from?: Dir): boolean {
  const s = S.s; if (s.ring && s.ring.lvl === s.heart.lvl) return false; const posts = planRing(S); if (posts.length < 8) return false; const old = s.ring;
  s.ring = { lvl: s.heart.lvl, tier: old?.tier ?? 1, from: from ?? old?.from ?? s.raid.dirs[0] ?? 'west', auto: old?.auto ?? true, shut: old?.shut ?? true, closed: false, said: false, t: 0, posts };
  for (const p of posts) { const b = occupied(S, p.cx, p.cz); if (b && (b.k === 'wall' || b.k === 'gate')) { b.ring = s.heart.lvl; if (p.gate && b.k === 'wall') { b.k = 'gate'; S.navDirty = true; } } }
  S.sound('ring'); S.fx('ringplan', 0, 0, { r: S.light - 1.5 }); return true;
}

const danger = (S: Sim, x: number, z: number) => S.s.humans.some((h) => h.st !== 'guard' && h.st !== 'gone' && h.st !== 'flee' && dist2(h.x, h.z, x, z) < 4);
/** Put up the next section, or improve one. False when there is nothing to do or nothing to do it with. */
/** Where a section shows, which is up to 0.8 m from the square it blocks. */
export function seat(S: Sim, b: { cx: number; cz: number }) { const r = S.s.ring, i = r ? r.posts.findIndex((p) => p.cx === b.cx && p.cz === b.cz) : -1; return i < 0 ? { x: mid(b.cx), z: mid(b.cz) } : stands(r!.posts)[i]; }
export function pour(S: Sim, spare = 0): boolean {
  const s = S.s, r = s.ring; if (!r) return false; const has = (c: Cost) => Object.entries(c).every(([k, v]) => s.res[k as 'wood'] >= (v ?? 0) + (k === 'glow' ? 0 : spare)), O = order(r);
  for (const i of O) {
    const p = r.posts[i], x = mid(p.cx), z = mid(p.cz); if (statusOf(S, p).st !== 'open' || danger(S, x, z)) continue;
    // Posts from the old edge are carried out before any new wood is cut.
    const olds = s.buildings.filter((b) => b.ring && b.ring !== r.lvl), a = Math.atan2(z, x), near = (b: Building) => { const q = S.bPos(b), d = Math.abs(((Math.atan2(q.z, q.x) - a + 9.4248) % 6.2832) - 3.1416); return d + (b.k === (p.gate ? 'gate' : 'wall') ? 0 : 0.5); }, from = olds.sort((q, w) => near(q) - near(w))[0];
    if (!from && !has(p.gate ? GATE : POST)) return false; if (!from) S.pay(p.gate ? GATE : POST);
    getValley().trees.forEach((t, k) => { if (!s.cleared.includes(k) && Math.abs(t.x - x) < 1.4 && Math.abs(t.z - z) < 1.4) { s.cleared.push(k); S.gain('wood', 3, t.x, t.z); S.fx('leaves', t.x, t.z, { n: 20 }); } }); s.decor = s.decor.filter((d) => d.cx !== p.cx || d.cz !== p.cz);
    if (from) { const q = S.bPos(from); s.buildings = s.buildings.filter((b) => b !== from); S.fx('dust', q.x, q.z, { n: 5, r: 1 }); }
    const k = p.gate ? 'gate' : 'wall', b: Building = { id: S.id(), k, cx: p.cx, cz: p.cz, rot: 0, lvl: from?.lvl ?? 1, hp: 1, built: from ? 0.45 : 0.02, up: 0, open: !S.underAttack || !r.shut, cd: 0, out: 0, hurtT: 0, ring: r.lvl }; b.hp = S.bMax(b) * (from ? Math.max(0.3, from.hp / S.bMax(from)) : 0.35);
    s.buildings.push(b); S.navDirty = true; const q = seat(S, p); S.fx('post', q.x, q.z, { r: 1 }); S.sound('post', x, z); return true;
  }
  if (r.tier > 1 && !O.some((i) => statusOf(S, r.posts[i]).st === 'open')) for (const i of O) { const { b, st } = statusOf(S, r.posts[i]); if (st !== 'up' || !b || !b.ring || b.lvl >= r.tier || b.up > 0) continue; const c = BUILDS[b.k].upgrade!(b.lvl); if (!has(c)) return false; S.pay(c); b.up = 0.001; const q = seat(S, b); S.fx('post', q.x, q.z, { r: 1 }); S.sound('post', q.x, q.z); return true; }
  return false;
}

export function ringTick(S: Sim, dt: number) {
  const s = S.s, r = s.ring; if (!r) return; let rising = 0, raised = false;
  for (const b of s.buildings) if (b.ring === r.lvl && b.built < 1) { rising++; b.built = Math.min(1, b.built + (dt / (S.has('earth') ? 2.6 : 4)) * (S.underAttack ? 0.5 : 1)); b.hp = Math.max(b.hp, S.bMax(b) * (0.35 + 0.65 * b.built)); if (b.built >= 1) { raised = true; const q = seat(S, b); S.fx('post', q.x, q.z, { r: 1 }); S.sound('thud', q.x, q.z); } }
  r.t -= dt; if (r.t <= 0) { r.t = 0.45; if (r.auto && s.phase !== 'night' && rising < 3) pour(S, keep(S)); }
  if (raised || (!r.closed && r.t === 0.45)) { const all = r.posts.every((p) => { const q = statusOf(S, p).st; return q === 'up' || q === 'joined'; }); if (all && !r.closed) { r.closed = true; S.sound('ringclosed'); S.fx('ringclosed', 0, 0, { r: S.light - 1.5 }); S.toast(r.said ? 'The ring is whole again.' : 'The ring is closed. Nobody walks in uninvited now.', { k: 'heart' }); S.emit({ e: 'ui', k: 'ring' }); const first = !r.said; r.said = true; for (const c of S.home) if (first && c.st === 'free' && !c.busy && !S.underAttack) { c.mood = Math.min(100, c.mood + 8); if (c.act.k !== 'sleep') c.act = { k: 'cheer', t: 0, dur: 3.5 }; } } }
  if (r.closed && r.t === 0.45 && r.posts.some((p) => statusOf(S, p).st === 'open')) r.closed = false;
}
export function gates(S: Sim, open: boolean) { const s = S.s; for (const b of s.buildings) if (b.k === 'gate' && b.ring && b.built >= 1 && b.open !== open) { b.open = open; S.navDirty = true; const p = S.bPos(b); S.sound('gate', p.x, p.z); S.fx('dust', p.x, p.z, { n: 6, r: 1 }); } }
export function strike(S: Sim) { const s = S.s; if (!s.ring) return; for (const b of s.buildings.filter((q) => q.ring)) S.remove('b', b.id); s.ring = null; }
export function strengthen(S: Sim): true | string { const r = S.s.ring; if (!r) return 'No wall yet'; if (r.tier >= 3) return 'As good as it gets'; if (!r.closed) return 'Close the ring first'; if (r.tier >= S.s.heart.lvl) return 'The light needs to grow first'; if (!S.s.buildings.some((b) => b.k === 'workshop' && b.built >= 1)) return 'Needs a workshop'; return true; }
