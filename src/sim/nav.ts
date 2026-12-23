/** Grid navigation: 1 m cells, A* with a binary heap. Humans may route through walls at a price; creatures may not. */
import { getValley, HALF, N } from './terrain';
import { BUILDS } from '../data/buildings';
import type { Building, Decor } from './types';

export const cellOf = (x: number, z: number) => { const i = Math.max(0, Math.min(N - 1, Math.floor(x + HALF))), j = Math.max(0, Math.min(N - 1, Math.floor(z + HALF))); return j * N + i; };
export const cellX = (c: number) => (c % N) - HALF + 0.5;
export const cellZ = (c: number) => Math.floor(c / N) - HALF + 0.5;

export class Nav {
  base = getValley().nav.slice(); occ = new Int32Array(N * N); soft = new Uint8Array(N * N); path = new Uint8Array(N * N); hpOf = new Map<number, Building>();
  private g = new Float32Array(N * N); private from = new Int32Array(N * N); private stamp = new Int32Array(N * N); private closed = new Int32Array(N * N); private gen = 0;
  private heap: number[] = []; private f = new Float32Array(N * N);

  rebuild(buildings: Building[], decor: Decor[], cleared: number[], blocks: { x: number; z: number; r: number }[] = []) {
    const V = getValley(); this.base.set(V.nav); this.occ.fill(0); this.soft.fill(0); this.path.fill(0); this.hpOf.clear();
    V.trees.forEach((t, i) => { if (!cleared.includes(i)) this.base[cellOf(t.x, t.z)] = 0; });
    for (const d of decor) { const c = (d.cz * 2) * N + d.cx * 2; if (d.k === 'path') for (const o of [0, 1, N, N + 1]) this.path[c + o] = 1; else if (BUILDS[d.k].block) this.base[cellOf(d.cx * 2 + 1 - HALF, d.cz * 2 + 1 - HALF)] = 0; }
    for (const b of buildings) {
      const s = BUILDS[b.k].size * 2; this.hpOf.set(b.id, b);
      for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const c = (b.cz * 2 + j) * N + b.cx * 2 + i; if (b.k === 'garden' || b.k === 'pond') this.soft[c] = b.k === 'pond' ? 22 : 12; else this.occ[c] = b.id; }
    }
    for (const q of blocks) for (let j = Math.floor(q.z - q.r + HALF); j <= q.z + q.r + HALF; j++) for (let i = Math.floor(q.x - q.r + HALF); i <= q.x + q.r + HALF; i++) if (i >= 0 && j >= 0 && i < N && j < N && Math.hypot(i - HALF + 0.5 - q.x, j - HALF + 0.5 - q.z) < q.r) this.base[j * N + i] = 0;
  }
  /** 0 means impassable. */
  cost(c: number, human: boolean) {
    const b = this.base[c]; if (!b) return 0;
    const o = this.occ[c];
    if (o) { const q = this.hpOf.get(o)!; if (q.k === 'gate' && (!human || q.open)) return 10; if (!human) return q.k === 'wall' ? 24 : 0; return q.built < 1 ? 60 : 90 + q.hp * 0.9; }
    return (this.path[c] ? 7 : b) + this.soft[c];
  }
  walkable(x: number, z: number, human = false) { const c = cellOf(x, z), b = this.base[c]; if (!b) return false; const o = this.occ[c]; if (!o) return true; const q = this.hpOf.get(o)!; return q.k === 'gate' && (!human || q.open); }

  /** Our own walls are no obstacle to an elemental in a hurry: they hop over. Nobody stops on top. */
  hop(x: number, z: number) { const o = this.occ[cellOf(x, z)]; return !!o && this.hpOf.get(o)?.k === 'wall'; }

  find(x: number, z: number, tx: number, tz: number, human: boolean, max = 9000): number[] {
    const start = cellOf(x, z); let goal = cellOf(tx, tz);
    if (!this.cost(goal, human)) goal = this.nearest(tx, tz, human) ?? goal;
    if (start === goal) return [];
    const gen = ++this.gen, { g, from, stamp, closed, f } = this, H = this.heap; H.length = 0;
    const gi = goal % N, gj = Math.floor(goal / N), h = (c: number) => { const a = Math.abs((c % N) - gi), b = Math.abs(Math.floor(c / N) - gj); return 7 * (Math.max(a, b) + 0.414 * Math.min(a, b)); };
    const up = (i: number) => { const v = H[i]; while (i) { const p = (i - 1) >> 1; if (f[H[p]] <= f[v]) break; H[i] = H[p]; i = p; } H[i] = v; };
    const pop = () => { const r = H[0], v = H.pop()!; if (H.length) { let i = 0; const n = H.length; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && f[H[c + 1]] < f[H[c]]) c++; if (f[H[c]] >= f[v]) break; H[i] = H[c]; i = c; } H[i] = v; } return r; };
    g[start] = 0; f[start] = h(start); stamp[start] = gen; from[start] = -1; H.push(start);
    let best = start, bh = h(start), it = 0;
    while (H.length && it++ < max) {
      const c = pop(); if (closed[c] === gen) continue; closed[c] = gen;
      if (c === goal) { best = c; break; }
      const hc = h(c); if (hc < bh) { bh = hc; best = c; }
      const ci = c % N, cj = Math.floor(c / N);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
        const n = nj * N + ni; if (closed[n] === gen) continue;
        const k = this.cost(n, human); if (!k) continue;
        if (di && dj) { const a = this.cost(cj * N + ni, human), b = this.cost(nj * N + ci, human); if (!a || !b || a > 50 || b > 50) continue; }
        const q = g[c] + k * (di && dj ? 1.414 : 1);
        if (stamp[n] !== gen || q < g[n]) { g[n] = q; f[n] = q + h(n); stamp[n] = gen; from[n] = c; H.push(n); up(H.length - 1); }
      }
    }
    const out: number[] = []; for (let c = best; c !== start && c >= 0; c = from[c]) out.push(c); out.reverse();
    return this.smooth(out, x, z, human);
  }
  /** Drop waypoints we can walk straight past. */
  private smooth(p: number[], x: number, z: number, human: boolean) {
    if (p.length < 3) return p; const out: number[] = []; let ax = x, az = z, i = 0;
    while (i < p.length) { let j = Math.min(p.length - 1, i + 9); while (j > i && !this.los(ax, az, cellX(p[j]), cellZ(p[j]), human)) j--; out.push(p[j]); ax = cellX(p[j]); az = cellZ(p[j]); i = j + 1; }
    return out;
  }
  los(ax: number, az: number, bx: number, bz: number, human: boolean) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d * 2.5); const dx = (bx - ax) / n, dz = (bz - az) / n, px = d ? (-(bz - az) / d) * 0.38 : 0, pz = d ? ((bx - ax) / d) * 0.38 : 0;
    const base = this.cost(cellOf(ax, az), human) || 10;
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) { const c = this.cost(cellOf(ax + dx * i + px * s, az + dz * i + pz * s), human); if (!c || c > Math.max(16, base + 4)) return false; }
    return true;
  }
  nearest(x: number, z: number, human = false, max = 9): number | null {
    let best: number | null = null, bd = 1e9; const ci = Math.floor(x + HALF), cj = Math.floor(z + HALF);
    for (let r = 0; r <= max && best === null; r++) for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) { if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= N || j >= N) continue; const c = j * N + i, k = this.cost(c, human); if (!k || k > 40) continue; const d = Math.hypot(i - HALF + 0.5 - x, j - HALF + 0.5 - z); if (d < bd) { bd = d; best = c; } }
    return best;
  }
}
