/** Dev only: line up the models under the game's lighting. gallery.html?set=creatures&night=1&anim=cheer&mood=joy */
import * as THREE from 'three';
import { U, makeBrushTexture, paint } from '../src/render/paint';
import { CreatureView, type Anim } from '../src/render/creature';
import { SPECIES, type Species } from '../src/data/species';
import { Builder } from '../src/render/geo';
import type { Mood } from '../src/render/face';

const q = new URLSearchParams(location.search);
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = true;
r.setPixelRatio(devicePixelRatio); r.setSize(innerWidth, innerHeight); document.body.append(r.domElement);
makeBrushTexture();
const scene = new THREE.Scene(); scene.background = new THREE.Color(q.has('night') ? '#2a2560' : '#7fd0c8');
const h = +(q.get('h') ?? 6), asp = innerWidth / innerHeight;
const cam = new THREE.OrthographicCamera(-h * asp / 2, h * asp / 2, h / 2, -h / 2, 0.1, 200);
const yaw = +(q.get('yaw') ?? 0.35), el = +(q.get('el') ?? 0.6);
const tgt = new THREE.Vector3(0, +(q.get('ty') ?? 0.4), 0);
cam.position.set(Math.sin(yaw) * Math.cos(el) * 60, Math.sin(el) * 60, Math.cos(yaw) * Math.cos(el) * 60).add(tgt); cam.lookAt(tgt);
U.uPx.value = h / innerHeight; U.uMist.value.set(500, 600, -50, 0); U.uHeart.value.w = 0;
const sun = new THREE.DirectionalLight(0xffffff, 1); sun.position.set(20, 34, 16); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 100 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.5;
scene.add(sun); U.uSun.value.copy(sun.position).normalize();
if (q.has('night')) { U.uSunCol.value.set(0.5, 0.56, 0.95); U.uShade.value.set(0.24, 0.24, 0.6); U.uGlow.value = 1; U.uNight.value = 1; }
const gb = new Builder(); gb.lathe([[0.01, 0], [30, 0]], '#7cc95a', { sides: 40, wob: 0 });
const ground = new THREE.Mesh(gb.build(), paint({ double: true })); ground.receiveShadow = true; scene.add(ground);
const set = q.get('set') ?? 'creatures', views: [CreatureView, number, number][] = [];
const anim = (q.get('anim') ?? 'idle') as Anim, mood = (q.get('mood') ?? 'neutral') as Mood, face = +(q.get('face') ?? 0.35);
if (set === 'creatures') {
  const list = (q.get('sp')?.split(',') ?? SPECIES) as Species[], per = Math.min(4, list.length), gap = +(q.get('gap') ?? 2.7);
  const t0 = performance.now();
  list.forEach((s, i) => { const v = new CreatureView(s); scene.add(v.root); views.push([v, ((i % per) - (per - 1) / 2) * gap, (Math.floor(i / per) - (Math.ceil(list.length / per) - 1) / 2) * gap * 1.25]); });
  console.log('sculpt ms', Math.round(performance.now() - t0), views.map(([v]) => v.species + ':' + v.mesh.geometry.getAttribute('position').count + '/' + (v.mesh.geometry.index!.count / 3)).join(' '));
} else {
  const mod = await import('./gallery-sets'); mod.default(set, scene, q);
}
let t = 0;
const step = (dt: number) => { t += dt; U.uTime.value = t; for (const [v, x, z] of views) v.update({ x, y: 0, z, yaw: face, anim, animT: t % 1.6, mood, look: null, level: 1, wet: 0, alpha: 1, dissolve: 0 }, dt); };
for (let i = 0; i < 60 + +(q.get('f') ?? 0); i++) step(1 / 60);
r.render(scene, cam);
(window as any).ready = true;
if (!q.has('still')) (function loop() { step(1 / 60); r.render(scene, cam); requestAnimationFrame(loop); })();
