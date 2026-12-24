// PokeArena 3D: boot. index.html has already run the original PokeArena scripts (sim, data, UI) as classic scripts;
// this brings up the 3D renderer under their canvas, then starts their loop (ui.js boot).
import './ui/base.css';
import { createRenderer } from './engine/renderer';
import { initInput } from './game/input';
import { createR3D } from './r3d';
import { loadSvIndex } from './engine/models';
import { installAudio } from './audio/install';
import { TeamShots, type TeamShotOpts } from './battle/teamshot';
import { installAdventure } from './adventure/stub';

const [R] = await Promise.all([createRenderer(document.getElementById('view3d') as HTMLCanvasElement), loadSvIndex()]);
initInput(document.getElementById('game') as HTMLCanvasElement);
const r3d = createR3D(R);
// the menus' team shots (battle/teamshot.ts): a trainer and their team posed like the group art, live in a rect the 2D UI
// leaves clear. R3D.teamShot(slot, { trainer, team, mirror, rect }) every frame it shows; (slot, null) frees it at once.
// R3D.teamShotDemo([{ slot, opts }]) (a test hook) draws them over whatever scene shows; null stops.
const shots = new TeamShots(R);
Object.assign(r3d, {
  teamShot: (slot: string, o?: TeamShotOpts | null) => shots.draw(slot, o),
  teamShotDemo: (list: { slot: string; opts: TeamShotOpts }[] | null) => shots.demo(list),
  teamShots: shots,
});
installAudio(); // the Web Audio engine takes over AUDIO (src/audio/install.ts), before the game boots and plays its first sound
installAdventure(r3d, R); // adventure mode (src/adventure): R3D.adventure; the mode itself loads as its own chunk when entered
window.BOOT!();
