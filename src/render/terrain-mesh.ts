/** The ground, the stream, the edge of the world and what floats beyond it. */
import * as THREE from 'three';
import { Builder } from './geo';
import { paint, U } from './paint';
import { FALL_V, edgeR, heightAt, roadDist, streamDist, streamLine, toUV, toXZ, waterLevel, POIS, BRIDGE, OUTPOST } from '../sim/terrain';
import { clamp, noise2, smooth, hex, mixRGB, TAU, type V3 } from '../core/math';
import { tree } from './models/plants';

const SPAN = 144, TEX = 288;
export const groundU = { uSplat: { value: null as THREE.Texture | null }, uGrid: { value: 0 }, uSteps: { value: null as THREE.Texture | null } };

function splat() {
  const d = new Uint8Array(TEX * TEX * 4);
  for (let j = 0; j < TEX; j++) for (let i = 0; i < TEX; i++) {
    const x = ((i + 0.5) / TEX - 0.5) * SPAN, z = ((j + 0.5) / TEX - 0.5) * SPAN, [u, v] = toUV(x, z), k = (j * TEX + i) * 4, r = Math.hypot(u, v);
    if (r > 66) { d[k + 2] = 128; continue; }
    const rd = roadDist(u, v), sd = streamDist(u, v);
    const camp = Math.hypot(x - OUTPOST[0], z - OUTPOST[1]), worn = Math.max(smooth(2.05, 0.95, rd) * 0.92, smooth(4.6, 2.5, r) * 0.8, smooth(8, 4.5, camp) * 0.85, ...POIS.map((p) => smooth(4.2, 1.8, Math.hypot(p.x - x, p.z - z)) * 0.6));
    d[k] = clamp(worn) * 255; d[k + 1] = smooth(4.6, 2.9, sd) * 255;
    // Biome: 0 violet meadow, .5 fresh green, 1 warm gold.
    const n = noise2(u * 0.055 + 3, v * 0.055 + 8, 21) - 0.5; let b = 0.52 + n * 0.55 - smooth(14, 40, -u) * 0.42 + smooth(20, 34, v) * 0.36 - smooth(18, 40, -v) * 0.22; b = clamp(b); d[k + 2] = b * 255;
    d[k + 3] = clamp(noise2(u * 0.16 + 31, v * 0.16 + 2, 4) * 1.1) * 255;
  }
  const t = new THREE.DataTexture(d, TEX, TEX, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

export function terrain() {
  groundU.uSplat.value = splat();
  const M = 76, n = M * 2 + 1, pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), col = new Float32Array(n * n * 4).fill(0), aux = new Float32Array(n * n * 2), idx: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i - M, z = j - M, k = j * n + i, h = heightAt(x, z), e = 0.8; pos.set([x, h, z], k * 3);
    const nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e), l = Math.hypot(nx, 2 * e, nz); nor.set([nx / l, (2 * e) / l, nz / l], k * 3);
    if (i < n - 1 && j < n - 1) { const h1 = heightAt(x + 1, z), h2 = heightAt(x, z + 1), h3 = heightAt(x + 1, z + 1); if (Math.max(h, h1, h2, h3) < -24.5) continue; if (Math.abs(h - h3) < Math.abs(h1 - h2)) idx.push(k, k + n, k + n + 1, k, k + n + 1, k + 1); else idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, paint({
    uniforms: groundU as Record<string, THREE.IUniform>,
    decl: /* glsl */ `uniform sampler2D uSplat; uniform float uGrid;
      vec3 ramp3(vec3 a, vec3 b, vec3 c, float t){ return t<.5 ? mix(a,b,t*2.) : mix(b,c,t*2.-1.); }`,
    surface: /* glsl */ `
      vec4 sp = texture2D(uSplat, P.xz/${SPAN.toFixed(1)}+.5);
      vec4 d1 = texture2D(uTex, P.xz*.115), d2 = texture2D(uTex, P.zx*.31+.37);
      // Two layers of blades at different scales, swapped in patches so the tile never shows.
      vec4 f1 = texture2D(uDet, P.xz*.205,-.35), f2 = texture2D(uDet, P.zx*.262+.31,-.35);
      float sw = cut(.5,d1.r*.6+f1.r*.4), turf = mix(f1.r,f2.r,sw), grit = mix(f1.g,f2.g,sw);
      float gust = gustAt(P.xz);
      float dab = d1.r*.62+d2.r*.38, bi = clamp(sp.b+(d1.r-.5)*.30+(d1.g-.5)*.3+(turf-.5)*.10,0.,1.);
      vec3 lo = ramp3(vec3(.29,.30,.66), vec3(.11,.43,.38), vec3(.49,.41,.21), bi);
      vec3 mid= ramp3(vec3(.46,.44,.83), vec3(.26,.62,.36), vec3(.73,.60,.25), bi);
      vec3 hi = ramp3(vec3(.68,.56,.95), vec3(.52,.80,.33), vec3(.93,.79,.35), bi);
      vec3 top = ramp3(vec3(.86,.74,1.), vec3(.76,.93,.42), vec3(1.,.92,.56), bi);
      float tone = clamp(dab*.92-.04+(sp.a-.5)*.45+(turf-.40)*.50+gust*.13,0.,1.);
      base = mix(lo,mix(lo,mid,.6),cut(.25,tone)); base = mix(base,mid,cut(.37,tone)); base = mix(base,mix(mid,hi,.55),cut(.52,tone)); base = mix(base,hi,cut(.66,tone)); base = mix(base,top,cut(.86,tone));
      // Worn earth: pale, a little pink, with stones in it and blades leaning over the edge.
      float road = cut(.50, sp.r+(dab-.5)*.40+(turf-.45)*.34);
      float dt2 = d2.r*.5+d1.a*.3+(grit-.45)*.46;
      vec3 dirt = mix(vec3(.60,.44,.49), vec3(.74,.58,.56), cut(.33,dt2)); dirt = mix(dirt, vec3(.84,.69,.62), cut(.47,dt2)); dirt = mix(dirt, vec3(.94,.83,.74), cut(.66,dt2));
      float lip = smoothstep(.24,.50,sp.r+(dab-.5)*.40+(turf-.45)*.34)*(1.-road);
      base = mix(base, lo*.92, lip*.60);
      base = mix(base, dirt, road);
      // Stream bank: pebbles, then wet stones under the water line.
      float bank = cut(.52, sp.g+(dab-.5)*.34+(turf-.45)*.20);
      vec3 sand = mix(vec3(.50,.45,.62), vec3(.70,.63,.72), cut(.38,d2.r*.35+grit*.65)); sand = mix(sand, vec3(.90,.84,.82), cut(.60,d2.r*.35+grit*.65));
      base = mix(base, sand, bank);
      base = mix(base, mix(vec3(.16,.34,.47),vec3(.34,.55,.60),cut(.5,grit)), smoothstep(-.1,-.75,P.y)*step(P.y,.2)*step(length(P.xz),58.)*bank);
      // Cliffs: violet stone in broken horizontal strokes, moss hanging over the lip.
      float sl = 1.-N.y, rk = cut(.235, sl+(d2.r-.5)*.14+(turf-.45)*.10);
      float st = texture2D(uTex, vec2((P.x+P.z)*.07, P.y*.24)).a, sd = texture2D(uTex, vec2((P.x-P.z)*.16, P.y*.42)).r;
      vec3 rock = mix(vec3(.40,.36,.66), vec3(.74,.68,.92), cut(.46,st*.55+sd*.5)*.6+smoothstep(.25,.8,st*.55+sd*.5)*.4);
      rock = mix(rock, vec3(.98,.80,.80), smoothstep(.72,.95,sd)*.45);
      vec2 cu = abs(N.x)>abs(N.z) ? P.zy : P.xy; float chip = texture2D(uDet, cu*.21,-.6).b; rock *= .80+.42*chip;
      base = mix(base, rock, rk);
      if(uGrid>0.){
        float hr = length(P.xz-uHeart.xy);
        vec2 g2 = abs(fract(P.xz*.5)-.5)*2.; float ln = smoothstep(.94,.985,max(g2.x,g2.y));
        float in1 = 1.-smoothstep(uHeart.z-.2,uHeart.z+.2,hr);
        base = mix(base, vec3(1.), ln*.42*in1*uGrid);
        base = mix(base, base*vec3(.62,.60,.86), (1.-in1)*.55*uGrid);
      }
      float ringd = abs(length(P.xz-uHeart.xy)-uHeart.z);
      float rim = smoothstep(.34,.0,ringd+(dab-.5)*.5)*(.10+.5*uNight+.8*uGrid)*uHeart.w;
      base = mix(base, vec3(1.,.72,.92), rim*.8); glow = max(glow, rim);
    `,
  })); m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
}

/** Ribbon that follows the stream, drops over the falls, and leaves by the edge of the world. */
export function water() {
  const pts: V3[] = [], fall: number[] = [], line = streamLine; const push = (u: number, v: number, y: number, f: number) => { const [x, z] = toXZ(u, v); pts.push([x, y, z]); fall.push(f); };
  let dropped = false, gone = false;
  for (let i = 0; i < line.length; i++) {
    const [u, v] = line[i], r = Math.hypot(u, v), R = edgeR(u, v);
    if (v > 0 && r > R + 3) continue;
    if (!dropped && v < FALL_V) { dropped = true; const pu = u + (line[i - 1][0] - u) * ((FALL_V - v) / (line[i - 1][1] - v)); push(pu, FALL_V + 0.4, 5.35, 0.2); push(pu, FALL_V - 0.15, 5.1, 1); push(pu, FALL_V - 0.75, 3.2, 1); push(pu, FALL_V - 1.05, 1.2, 1); push(pu, FALL_V - 1.2, -0.36, 1); push(pu, FALL_V - 1.9, -0.34, 0.4); }
    if (v < 0 && r > R + 0.6) { if (!gone) { gone = true; const [pu, pv] = [u, v]; push(pu, pv, -0.4, 0.3); push(pu, pv - 1.2, -1.6, 1); push(pu, pv - 1.9, -5, 1); push(pu, pv - 2.2, -14, 1); push(pu, pv - 2.3, -30, 1); } continue; }
    push(u, v, waterLevel(v), 0);
  }
  const W = 7, pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = []; let along = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], p = pts[i]; let dx = b[0] - a[0], dz = b[2] - a[2]; if (Math.hypot(dx, dz) < 0.4) { dx = R0[0]; dz = R0[1]; } const l = Math.hypot(dx, dz) || 1; if (l > 0.6) { R0[0] = dx; R0[1] = dz; }
    if (i) along += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]); const half = fall[i] > 0.5 ? 2.5 : 3.7;
    for (let k = 0; k < W; k++) { const s = (k / (W - 1)) * 2 - 1, bulge = fall[i] > 0.5 ? (1 - s * s) * 0.35 : 0; pos.push(p[0] - (dz / l) * s * half + (dx / l) * bulge, p[1], p[2] + (dx / l) * s * half + (dz / l) * bulge); nor.push(0, 1, 0); col.push(s, along, fall[i], 0); if (i && k) { const q = i * W + k; idx.push(q, q - W, q - 1, q - 1, q - W, q - W - 1); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setAttribute('aux', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, paint({
    double: true, surface: /* glsl */ `
      float ac=vCol.r, al=vCol.g, fl=vCol.b; N=vec3(0.,1.,0.);
      vec2 q=vec2(ac*.42,al*.10); float ed=abs(ac), T=uTime;
      float f3=texture2D(uTex,P.xz*.10+T*vec2(.008,-.011)).r;
      // Two sheets of streaks sliding at different speeds; where they agree, light gathers in thin moving lines.
      float a1=texture2D(uTex,q*vec2(.9,.62)+vec2(.0,-T*mix(.050,.30,fl))).a;
      float a2=texture2D(uTex,q*vec2(1.3,.95)+vec2(.37+.015*sin(T*.7+al*.8),-T*mix(.078,.52,fl))).r;
      float a3=texture2D(uTex,q*vec2(2.6,2.1)+vec2(.11,-T*mix(.115,.70,fl))).a;
      float bed=texture2D(uDet,P.xz*.24+(a2-.5)*.035,-.5).g;
      float deep=ed*.95+(f3-.5)*.34+(a2-.5)*.16;
      base = mix(vec3(.05,.36,.60), vec3(.08,.47,.68), cut(.30,deep)); base = mix(base, vec3(.13,.60,.75), cut(.52,deep)); base = mix(base, vec3(.27,.77,.80), cut(.74,deep));
      base = mix(base, base*mix(.78,1.24,cut(.48,bed)), smoothstep(.45,.95,ed)*.75*(1.-fl));
      float web=abs(a1*.52+a2*.48-.5), ln=(1.-cut(.020+.016*ed,web))*(1.-fl);
      base = mix(base, vec3(.55,.95,.92), ln*.72);
      float fleck = cut(.755, a3*.62+a2*.38+ed*.03)*(1.-fl); base = mix(base, vec3(.95,1.,1.), fleck*.92);
      // Foam laps the banks in two thin lines that breathe in and out.
      float lap=ed+(a2-.5)*.13+(a3-.5)*.05+.016*sin(T*1.5+al*1.1), foam=cut(.885,lap); float l2=lap+.075+.03*sin(T*.9+al*.6); foam=max(foam,(1.-cut(.016,abs(l2-.885)))*.85*(1.-fl));
      float fallF = cut(.50,a1*.40+a3*.60), fallG = cut(.60,a1*.3+a2*.7); foam = mix(foam, max(foam*.5,max(fallF*.9,fallG)), fl);
      base = mix(base, vec3(.93,1.,.99), foam*mix(.86,.92,fl));
      // Sun on the water: a scatter of small hard glints.
      float gl=texture2D(uDet,P.xz*.41+T*vec2(.021,.013)).g*texture2D(uDet,P.zx*.37-T*vec2(.017,.024)).g; base = mix(base, vec3(1.), cut(.52,gl)*(1.-uNight*.4)*(1.-fl)*(1.-uWet));
      base = mix(base, base*vec3(.50,.52,.86), uNight*.5);
      foam = max(foam,max(ln*.5,fleck));
      glow = uNight*(.10+foam*.35);`,
  })); m.receiveShadow = true; m.matrixAutoUpdate = false; return m;
}
const R0 = [1, 1];

export function bridge() {
  const b = new Builder(5), planks = 13;
  for (let i = 0; i <= planks; i++) { const t = i / planks, u = (t - 0.5) * 2 * BRIDGE.half * 0.98, y = 0.2 + 0.3 * (1 - (u / BRIDGE.half) ** 2); b.box([u, y, b.rng.range(-0.05, 0.05)], [0.3, 0.07, 1.55 + b.rng.range(-0.08, 0.08)], ['#b98a68', '#a87456', '#c99d78'][i % 3], { bevel: 0.03, jitter: 0.02, rot: [0, b.rng.range(-0.04, 0.04), -(u / BRIDGE.half) * 0.14] }); }
  for (const s of [1, -1]) { for (const t of [-1, -0.33, 0.33, 1]) { const u = t * BRIDGE.half * 0.93, y = 0.2 + 0.3 * (1 - (u / BRIDGE.half) ** 2); b.tube([[u, y - 0.7, s * 1.5], [u, y + 0.85, s * 1.5]], [0.1, 0.085], '#8a5a48', { sides: 6 }); } b.tube([-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map((t) => { const u = t * BRIDGE.half * 0.93, sag = Math.abs((((t + 1) * 1.5) % 1) - 0.5) < 0.2 ? -0.16 : 0; return [u, 0.95 + 0.3 * (1 - (u / BRIDGE.half) ** 2) + sag, s * 1.5] as V3; }), [0.045, 0.045], '#e8cba0', { sides: 5 }); }
  const m = new THREE.Mesh(b.build(), paint({ double: true })), [x, z] = toXZ(BRIDGE.u, BRIDGE.v); m.position.set(x, 0, z); m.rotation.y = Math.PI / 4; m.castShadow = m.receiveShadow = true; m.updateMatrix(); m.matrixAutoUpdate = false; return m;
}

/** Landmarks for the five places worth exploring. */
export function landmark(id: string): THREE.BufferGeometry {
  const b = new Builder(id.length * 9 + 3), S = '#b9b3d4', S2 = '#8f89b4', P = '#ddd8ee', M = '#9fd04a';
  if (id === 'shrine') {
    b.lathe([[2.4, -0.3], [2.4, 0.1], [2.25, 0.2], [0.02, 0.2]], (t, a) => mixRGB(hex(P), hex(S2), 0.4 + 0.4 * Math.sin(a * 8 + t * 9)), { sides: 24, wob: 0.03 });
    for (const [a, h] of [[0.5, 2.6], [1.7, 1.2], [2.9, 2.8], [4.2, 0.7]] as const) b.at([Math.cos(a) * 2, 0.1, Math.sin(a) * 2], [0, a, 0], 1, () => { b.lathe([[0.34, 0], [0.27, 0.2], [0.24, h]], (t, q) => mixRGB(hex(P), hex(S), 0.5 + 0.5 * Math.sin(q * 6 + t * 5)), { sides: 10, wob: 0.03 }); if (h > 2) b.box([0, h + 0.12, 0], [0.4, 0.13, 0.4], S2, { bevel: 0.05, top: M }); });
    b.box([0, 0.55, 0], [0.7, 0.35, 0.45], S, { bevel: 0.08, jitter: 0.03 }); for (let i = 0; i < 6; i++) { const x = -0.5 + i * 0.2, h = 0.12 + (i % 3) * 0.08; b.tube([[x, 0.9, (i % 2) * 0.16], [x, 0.9 + h, (i % 2) * 0.16]], [0.05, 0.05], '#fff2dc', { sides: 6 }); b.blob([x, 0.98 + h, (i % 2) * 0.16], [0.045, 0.09, 0.045], '#ffd27a', { detail: 1, glow: 2 }); }
    b.crystal([0, 1.0, -0.4], 0.16, 0.9, '#7ff0ff', '#e8ffff', { glow: 1.5 });
  }
  if (id === 'vents') { for (let i = 0; i < 9; i++) { const a = i * 2.3, d = 0.8 + (i % 4) * 0.55; b.rock([Math.cos(a) * d, 0.05, Math.sin(a) * d], [0.55 + (i % 3) * 0.2, 0.3 + (i % 2) * 0.35, 0.5], '#5a4468', { planes: 11, detail: 2, top: '#8a6a8a', topAmt: 0.5 }); } for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3; b.tube([[Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3], [Math.cos(a + 0.2) * 1.3, 0.09, Math.sin(a + 0.2) * 1.3], [Math.cos(a) * 2.2, 0.06, Math.sin(a) * 2.2]], [0.09, 0.06, 0.02], '#ff8a3a', { sides: 5, glow: 1.8 }); } }
  if (id === 'hollow') { for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU, h = 0.7 + (i % 3) * 0.5, x = Math.cos(a) * 2, z = Math.sin(a) * 2; b.tube([[x, -0.1, z], [x * 1.04, h, z * 1.04]], [0.12, 0.08], '#cfe8e0', { sides: 7 }); b.at([x * 1.04, h, z * 1.04], [0, 0, 0], 1, () => b.lathe([[0.02, 0.28], [0.26, 0.2], [0.42, 0.02], [0.36, -0.04], [0.04, 0.02]], (t) => mixRGB(hex('#a4ffe0'), hex('#2fae9e'), t), { sides: 12, wob: 0.03, glow: 0.9 })); } b.lathe([[1.5, 0.02], [1.2, 0.05], [0.02, 0.05]], '#2c7f8a', { sides: 20, wob: 0.06, glow: 0.4 }); }
  if (id === 'crag') { for (const [x, z, h, r] of [[0, 0, 4.2, 1.2], [1.4, 0.7, 2.6, 0.8], [-1.2, 0.9, 3.0, 0.85], [0.4, -1.5, 2.2, 0.8]] as const) b.rock([x, h * 0.35, z], [r, h * 0.62, r * 0.9], S2, { planes: 13, detail: 3, top: '#d8d2f4', topAmt: 0.75 }); for (let i = 0; i < 14; i++) { const a = i * 0.9; b.tube([[Math.cos(a) * 0.75, 4.05 + (i % 3) * 0.1, Math.sin(a) * 0.75], [Math.cos(a + 1) * 0.8, 4.2 + (i % 2) * 0.12, Math.sin(a + 1) * 0.8]], [0.05, 0.04], '#8a6a5a', { sides: 4 }); } b.crystal([1.2, 1.9, 0.9], 0.14, 0.9, '#ffe45a', '#fffbe0', { glow: 1.6, rot: [0.2, 0, -0.4] }); b.crystal([-1.3, 2.4, 0.9], 0.12, 0.7, '#ffe45a', '#fffbe0', { glow: 1.6, rot: [0.1, 0, 0.4] }); }
  if (id === 'grove') { b.tube([[-1.4, -0.3, 0.4], [-0.7, 0.8, 0.2], [0, 2.4, 0], [0.5, 4.2, -0.2], [0.2, 5.6, -0.3]], [0.9, 0.62, 0.55, 0.5, 0.26], (t) => mixRGB(hex('#5a3a55'), hex('#8a6680'), t), { sides: 11, wobble: 0.2 }); for (const [x, z] of [[1.3, 0.8], [0.6, -1.4], [-1.6, -1.0], [-0.4, 1.7]] as const) b.tube([[0, 0.9, 0], [x * 0.5, 0.45, z * 0.5], [x, -0.2, z]], [0.42, 0.3, 0.14], '#6a4664', { sides: 7 }); for (let i = 0; i < 26; i++) { const a = i * 2.4, d = 1.9 * Math.sqrt(i / 26) + 0.2; b.rng.next(); b.blob([Math.cos(a) * d * 1.25, 6.2 + (1 - (d / 2) ** 2) * 1.5, Math.sin(a) * d * 1.25], [0.95, 0.7, 0.95], ['#ff8fc4', '#ffb3d8', '#e85fa8', '#c94a9a'][i % 4], { detail: 2, lump: 0.12 }); } for (let i = 0; i < 9; i++) { const a = i * 0.7, d = 1.5; const x = Math.cos(a) * d, z = Math.sin(a) * d; b.sway = 0.08; b.tube([[x, 5.6, z], [x, 4.7 - (i % 3) * 0.3, z]], [0.015, 0.015], '#6a4664', { sides: 4 }); b.blob([x, 4.55 - (i % 3) * 0.3, z], [0.13, 0.17, 0.13], '#ffe9a0', { detail: 1, glow: 1.6 }); } b.sway = 0; }
  return b.build();
}

/** Islets drifting past the edge, for depth. */
export function islands(leaf: THREE.Texture) {
  const g = new THREE.Group(), mat = paint({ double: true, leaf });
  for (const [u, v, y, s, k] of [[-66, 34, -4, 7, 'violet'], [-74, -26, -9, 9, 'azure'], [70, 40, -2, 8, 'crimson'], [73, -34, -8, 6, 'rose'], [22, -76, -12, 8, 'lime'], [-38, -72, -10, 6, 'amber'], [10, 78, 3, 9, 'violet']] as const) {
    const b = new Builder(Math.abs(u * 3 + v)); b.rock([0, -0.5, 0], [1, 0.5, 0.9], '#8f84c4', { planes: 14, detail: 3, top: '#8fd45a', topAmt: 0.7 }); b.lathe([[0.86, -0.55], [0.6, -1.1], [0.3, -1.9], [0.04, -2.6]], (t) => mixRGB(hex('#7d73b4'), hex('#4c4590'), t), { sides: 9, wob: 0.2 });
    const m = new THREE.Mesh(b.build(), mat); const [x, z] = toXZ(u, v); m.position.set(x, y, z); m.scale.setScalar(s); g.add(m);
    for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(tree(k, i + 1), mat); t.position.set(x + (i - 1) * s * 0.36, y - 0.15 * s, z + ((i % 2) - 0.5) * s * 0.4); t.scale.setScalar(1 + i * 0.12); g.add(t); }
  }
  return g;
}

/** Fullscreen painted sky: a cloud sea seen from above. */
export function backdrop() {
  const m = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false, uniforms: { ...U, uTop: { value: new THREE.Vector3(0.45, 0.7, 0.95) }, uOff: { value: new THREE.Vector2() }, uAurora: { value: 0 }, uAsp: { value: 1 } },
    vertexShader: `varying vec2 q; void main(){ q=position.xy; gl_Position=vec4(position.xy,1.,1.); }`,
    fragmentShader: `varying vec2 q; uniform vec3 uMistCol,uTop; uniform vec2 uOff; uniform float uTime,uAurora,uAsp,uNight; uniform sampler2D uTex;
      void main(){ vec2 p=vec2(q.x*uAsp,q.y)*.5+uOff; float c=texture2D(uTex,p*vec2(.35,.6)+uTime*vec2(.0022,.0)).g, d=texture2D(uTex,p*vec2(1.3,2.2)-uTime*vec2(.004,0.)).r;
      float h=q.y*.5+.5; vec3 col=mix(uMistCol,uTop,smoothstep(.15,1.1,h+(c-.5)*.5)); col=mix(col,mix(uMistCol,vec3(1.),.5*(1.-uNight)),smoothstep(.5,.62,c*.75+d*.25)*.6);
      float au=smoothstep(.45,.7,texture2D(uTex,vec2(p.x*.5+uTime*.004,p.y*.12)).g)*uAurora; col+=vec3(.15,.75,.55)*au*h+vec3(.45,.2,.8)*au*(1.-h)*.5;
      gl_FragColor=vec4(col,1.); }`,
  })); m.frustumCulled = false; m.renderOrder = -100; return m;
}

/** Still water for the garden pond. */
export const pondMat = () => paint({ surface: /* glsl */ `
  float a=texture2D(uTex,P.xz*.16+uTime*vec2(.012,.007)).r, b=texture2D(uTex,P.zx*.27-uTime*vec2(.016,.021)).r, c=texture2D(uTex,P.xz*.21+uTime*vec2(-.014,.018)).a; N=vec3(0.,1.,0.);
  float deep=1.-vCol.r+(a-.5)*.35, bed=texture2D(uDet,P.xz*.25+(b-.5)*.03,-.5).g; base=mix(vec3(.27,.77,.80),vec3(.13,.60,.75),cut(.22,deep)); base=mix(base,vec3(.07,.46,.67),cut(.46,deep)); base=mix(base,vec3(.05,.37,.60),cut(.72,deep)); base*=mix(1.,mix(.8,1.2,cut(.48,bed)),smoothstep(.5,.1,deep)*.7);
  float web=1.-cut(.024,abs(b*.5+c*.5-.5)); base=mix(base,vec3(.55,.95,.92),web*.7); base=mix(base,vec3(1.),cut(.955,vCol.r+(b-.5)*.08)*.85);
  float gl=texture2D(uDet,P.xz*.41+uTime*vec2(.021,.013)).g*texture2D(uDet,P.zx*.37-uTime*vec2(.017,.024)).g; base=mix(base,vec3(1.),cut(.52,gl)*(1.-uNight*.4)); base=mix(base,base*vec3(.55,.55,.9),uNight*.4); glow=uNight*.22;` });
export function pondGeo() { const b = new Builder(2); b.lathe([[0.02, 0.17], [1.2, 0.17], [2.1, 0.17], [2.62, 0.16]], (t) => [t, t, t] as [number, number, number], { sides: 26, wob: 0.02 }); return b.build(); }
