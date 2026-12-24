// PokeArena 3D: boot. index.html has already run the original PokeArena scripts (sim, data, UI) as classic scripts;
// this brings up the 3D renderer under their canvas, then starts their loop (ui.js boot).
import './ui/base.css';
import { createRenderer } from './engine/renderer';
import { initInput } from './game/input';
import { createR3D } from './r3d';
import { loadSvIndex } from './engine/models';
import { installAudio } from './audio/install';

const [R] = await Promise.all([createRenderer(document.getElementById('view3d') as HTMLCanvasElement), loadSvIndex()]);
initInput(document.getElementById('game') as HTMLCanvasElement);
createR3D(R);
installAudio(); // the Web Audio engine takes over AUDIO (src/audio/install.ts), before the game boots and plays its first sound
window.BOOT!();
