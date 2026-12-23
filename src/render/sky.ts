/** Light over the day. Each phase owns a palette; the clock slides between them. */
import * as THREE from 'three';
import { U } from './paint';
import { hex, clamp, smooth, lerp } from '../core/math';
import type { State } from '../sim/types';

interface Pal { sun: string | number[]; shade: number[]; rim: number[]; mist: string; top: string; glow: number; night: number; az: number; el: number; lamp: number }
const P: Record<'dawn' | 'day' | 'gold' | 'dusk' | 'night' | 'rain' | 'rainn', Pal> = {
  dawn: { sun: [1.04, 0.87, 0.84], shade: [0.52, 0.42, 0.76], rim: [1, 0.78, 0.86], mist: '#f9cfe0', top: '#a9c8f7', glow: 0.55, night: 0.16, az: -0.5, el: 0.62, lamp: 0.5 },
  day: { sun: [1.04, 0.98, 0.88], shade: [0.47, 0.44, 0.80], rim: [0.6, 0.86, 1], mist: '#c5edf5', top: '#74bff0', glow: 0.28, night: 0, az: 0.15, el: 0.98, lamp: 0.18 },
  gold: { sun: [1.10, 0.90, 0.72], shade: [0.46, 0.37, 0.74], rim: [1, 0.82, 0.66], mist: '#fbdcc0', top: '#8fb0ee', glow: 0.4, night: 0.05, az: 0.75, el: 0.7, lamp: 0.35 },
  dusk: { sun: [1.10, 0.72, 0.66], shade: [0.42, 0.31, 0.68], rim: [1, 0.56, 0.74], mist: '#d882b4', top: '#5a4fae', glow: 0.8, night: 0.45, az: 1.0, el: 0.5, lamp: 0.85 },
  night: { sun: [0.46, 0.53, 0.94], shade: [0.23, 0.22, 0.56], rim: [0.45, 0.56, 1], mist: '#39367f', top: '#181642', glow: 1.15, night: 1, az: -0.55, el: 0.85, lamp: 1.15 },
  rain: { sun: [0.80, 0.84, 0.96], shade: [0.50, 0.50, 0.80], rim: [0.6, 0.75, 0.95], mist: '#a9bfdd', top: '#7c8cc4', glow: 0.55, night: 0.14, az: 0.15, el: 1.0, lamp: 0.55 },
  rainn: { sun: [0.36, 0.42, 0.78], shade: [0.21, 0.21, 0.5], rim: [0.4, 0.5, 0.9], mist: '#2f3170', top: '#17173c', glow: 1.15, night: 1, az: -0.55, el: 0.85, lamp: 1.1 },
};
const mixA = (a: number[], b: number[], t: number) => a.map((v, i) => lerp(v, b[i], t));
const arr = (c: string | number[]) => (typeof c === 'string' ? hex(c) : c);
function mixP(a: Pal, b: Pal, t: number): Pal { if (t <= 0) return a; if (t >= 1) return b; return { sun: mixA(arr(a.sun), arr(b.sun), t), shade: mixA(a.shade, b.shade, t), rim: mixA(a.rim, b.rim, t), mist: mixA(arr(a.mist) as number[], arr(b.mist) as number[], t) as unknown as string, top: mixA(arr(a.top) as number[], arr(b.top) as number[], t) as unknown as string, glow: lerp(a.glow, b.glow, t), night: lerp(a.night, b.night, t), az: lerp(a.az, b.az, t), el: lerp(a.el, b.el, t), lamp: lerp(a.lamp, b.lamp, t) }; }

export class Sky {
  lamp = 0.2; sunDir = new THREE.Vector3(0.4, 0.8, 0.3); private rain = 0; private mist = 0; top = new THREE.Vector3(); aurora = 0; warm = 0; /** Clear this to jump rather than glide. */ cur: Pal | null = null;
  update(s: State, raining: boolean, dt: number) {
    let p: Pal; const t = s.t;
    if (s.phase === 'dawn') p = t < 9 ? mixP(P.night, P.dawn, smooth(0, 9, t)) : mixP(P.dawn, P.day, smooth(14, 26, t) * 0.7);
    else if (s.phase === 'day') p = t < 14 ? mixP(mixP(P.dawn, P.day, 0.7), P.day, smooth(0, 14, t)) : mixP(P.day, P.gold, smooth(92, 140, t));
    else if (s.phase === 'dusk') p = t < 15 ? mixP(P.gold, P.dusk, smooth(0, 15, t)) : mixP(P.dusk, P.night, smooth(16, 35, t));
    else p = P.night;
    this.rain += ((raining ? 1 : 0) - this.rain) * Math.min(1, dt * 0.5); if (this.rain > 0.01) p = mixP(p, mixP(P.rain, P.rainn, p.night), this.rain * 0.85);
    const mst = s.weather === 'mist' ? (s.phase === 'dawn' ? 1 : s.phase === 'day' ? smooth(60, 20, t) : 0) : s.phase === 'dawn' ? smooth(24, 4, t) * 0.7 : 0; this.mist += (mst - this.mist) * Math.min(1, dt * 0.6);
    if (this.cur) p = mixP(this.cur, p, Math.min(1, dt * 2.5)); this.cur = p;
    const v = (u: { value: THREE.Vector3 }, a: string | number[]) => { const q = arr(a); u.value.set(q[0], q[1], q[2]); };
    v(U.uSunCol, p.sun); v(U.uShade, p.shade); v(U.uRim, p.rim); v(U.uMistCol, p.mist); const T = arr(p.top); this.top.set(T[0], T[1], T[2]);
    U.uGlow.value = p.glow; U.uNight.value = p.night; this.lamp = p.lamp; U.uWet.value = s.wet; U.uClear.value = lerp(0.24, -0.02, this.rain) - this.mist * 0.05; U.uMist.value.set(lerp(56, 26, this.mist), lerp(92, 78, this.mist), -2.5, lerp(0.95, 0.85, this.mist)); U.uWind.value.z = lerp(0.8, 1.7, this.rain);
    this.aurora += ((s.aurora && s.phase === 'night' ? 1 : 0) - this.aurora) * Math.min(1, dt * 0.4);
    if (this.aurora > 0.01) { const w = 0.5 + 0.5 * Math.sin(s.time * 0.35); U.uRim.value.lerp(new THREE.Vector3(0.35 + 0.4 * (1 - w), 0.95, 0.75 + 0.2 * w), this.aurora * 0.7); U.uSunCol.value.lerp(new THREE.Vector3(0.5, 0.86, 0.92), this.aurora * 0.35); }
    const az = p.az + 0.7, el = p.el; this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize(); U.uSun.value.copy(this.sunDir); this.warm = clamp(1 - p.night);
  }
}
