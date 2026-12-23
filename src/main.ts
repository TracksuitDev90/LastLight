import '@fontsource/kiwi-maru/latin-500.css';
import '@fontsource/zen-maru-gothic/latin-500.css';
import '@fontsource/zen-maru-gothic/latin-700.css';
import './ui/style.css';
import { Game } from './game';
import { getSave } from './save';

const load = document.getElementById('load')!;
async function start() {
  const [phys, save] = await Promise.all([Game.phys(), getSave(), Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 1500))])]);
  const g = new Game(document.getElementById('view') as HTMLCanvasElement, document.getElementById('ui')!, phys, save);
  requestAnimationFrame(() => requestAnimationFrame(() => { load.classList.add('gone'); setTimeout(() => load.remove(), 700); (window as unknown as { game: Game }).game = g; }));
}
start().catch((e: unknown) => { console.error(e); load.textContent = 'This device could not start the 3D view. A newer browser, or one with WebGL turned on, should manage it.'; });
