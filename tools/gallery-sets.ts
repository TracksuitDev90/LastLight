import * as THREE from 'three';
import { HumanView, type HAnim } from '../src/render/human';
import type { HumanKind } from '../src/data/humans';
import { cageGeo, wagonGeo, wheelGeo, tentGeo } from '../src/render/models/humans';
import { paint, makeLeafAtlas } from '../src/render/paint';
import { tree, small, boulder, type TreeKind, type SmallKind } from '../src/render/models/plants';
import { building, decor, heartBase, heartCrystal, ruin, type Theme } from '../src/render/models/buildings';
import type { BuildKind, DecorKind } from '../src/data/buildings';
export default function (set: string, scene: THREE.Scene, q: URLSearchParams) {
  const mat = paint({ double: true, leaf: makeLeafAtlas(), sway: true });
  const put = (g: THREE.BufferGeometry, x: number, z: number, y = 0) => { const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
  if (set === 'humans') {
    const ks: HumanKind[] = ['scout', 'hunter', 'shield', 'engineer', 'cager', 'warden'];
    ks.forEach((k, i) => { const v = new HumanView(k); scene.add(v.root); for (let j = 0; j < 40; j++) v.update({ x: (i - 2.6) * 1.9 + (i === 5 ? 0.6 : 0), y: 0, z: 1, yaw: 0.4, anim: (q.get('anim') ?? 'idle') as HAnim, animT: 0.3, alpha: 1 }, 1 / 60); });
    put(cageGeo(), -4, -3); put(wagonGeo(), 0, -3.4); for (const x of [-1.1, 1.1]) for (const z of [-1.3, 1.2]) put(wheelGeo(), x, -3.4 + z, 0.56); put(tentGeo(), 4.6, -3.6);
  }
  if (set === 'plants') {
    (['rose', 'crimson', 'violet', 'azure', 'amber', 'lime', 'teal', 'shelf', 'puff', 'willow', 'lantern', 'pine'] as TreeKind[]).forEach((k, i) => put(tree(k, 2), ((i % 6) - 2.5) * 4.2, Math.floor(i / 6) * 6 - 5));
    (['glowcap', 'succulent', 'bells', 'fern', 'bush', 'reeds', 'berry', 'sapling'] as SmallKind[]).forEach((k, i) => put(small(k, 1), (i - 3.5) * 2.2, 6)); put(boulder(1), -10, 6); put(boulder(2), 10.5, 6);
  }
  if (set === 'buildings') {
    const th = (q.get('theme') ?? 'wild') as Theme;
    (['shelter', 'garden', 'stoneyard', 'workshop', 'tower', 'ward', 'pond'] as BuildKind[]).forEach((k, i) => { for (let l = 1; l <= 3; l++) put(building(k, l, th), (i - 3) * 5.2, (l - 2) * 6.4); });
  }
  if (set === 'misc') {
    (['flowers', 'lantern', 'mushroom', 'bench', 'cairn', 'path', 'ball'] as DecorKind[]).forEach((k, i) => put(decor(k, 0), (i - 3) * 2.6, 5.5, k === 'ball' ? 0.42 : 0));
    for (let l = 1; l <= 4; l++) { put(heartBase(l), (l - 2.5) * 6, -4); put(heartCrystal(l), (l - 2.5) * 6, -4, 0.7); }
    for (let l = 1; l <= 3; l++) { for (let i = 0; i < 2; i++) { put(building('wall', l, 'wild', 'post'), (l - 2) * 8 - 3 + i * 2, 1.5); put(building('wall', l, 'wild', 'arm'), (l - 2) * 8 - 3 + i * 2, 1.5); } put(building('gate', l, 'wild'), (l - 2) * 8 + 2, 1.5); put(building('gate', l, 'wild', 'door'), (l - 2) * 8 + 1.2, 1.5); }
    put(ruin('wall', 1), -8, 8); put(ruin('pillar', 2), -4, 8); put(ruin('arch', 1), 1, 8.5);
  }
}
