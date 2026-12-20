// Shared globals the PokeArena sim (battle.js, netsync.js) expects from the old core.js, minus all canvas drawing.
// Classic script: loaded before battle.js. The 3D app (src/) fills INPUT each frame and overrides the hooks at the bottom.
'use strict';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
// 8 facings, 0 = down (toward +y), counter-clockwise as in PMD sheets
const dirFromVec = (x, y) => [2, 1, 0, 7, 6, 5, 4, 3][(Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8];
const DIR_VEC = [[0, 1], [0.707, 0.707], [1, 0], [0.707, -0.707], [0, -1], [-0.707, -0.707], [-1, 0], [-0.707, 0.707]];

const TYPE_COLOR = {
  Normal: '#A8A77A', Fire: '#EE8130', Water: '#6390F0', Electric: '#F7D02C', Grass: '#7AC74C', Ice: '#96D9D6',
  Fighting: '#C22E28', Poison: '#A33EA1', Ground: '#E2BF65', Flying: '#A98FF3', Psychic: '#F95587', Bug: '#A6B91A',
  Rock: '#B6A136', Ghost: '#735797', Dragon: '#6F35FC', Dark: '#705746', Steel: '#B7B7CE', Fairy: '#D685AD',
};

// ---------- audio ----------
// x = sim x of the sound's source; the 3D layer sets AUDIO.panFor to pan by where that point is on screen.
const AUDIO = {
  music: null, musicSrc: '', vol: { music: 0.45, sfx: 0.7 }, pool: {}, ac: null, muted: false,
  panFor(x) { return 0; },
  play(src, vol = 1, rate = 1, x) {
    if (!src || this.muted) return;
    const pool = this.pool[src] || (this.pool[src] = []);
    let a = pool.find(x => x.paused || x.ended);
    if (!a) { if (pool.length > 5) return; a = new Audio(src); pool.push(a); }
    a.volume = clamp(vol * this.vol.sfx, 0, 1); a.preservesPitch = false; a.playbackRate = rate; a.currentTime = 0;
    try {
      if (!a._pan) { this.ac ||= new AudioContext(); a._pan = this.ac.createStereoPanner(); this.ac.createMediaElementSource(a).connect(a._pan).connect(this.ac.destination); }
      a._pan.pan.value = this.panFor(x); if (this.ac.state === 'suspended') this.ac.resume();
    } catch {}
    a.play().catch(() => {});
  },
  sfx(name, vol, x) { const s = window.VFX && VFX.sounds[name]; if (s) this.play(s, vol, 1, x); },
  move(id, vol, x) { const s = window.MOVE_SFX && MOVE_SFX.moves[id]; if (s) this.play(s, vol, 1, x); return !!s; },
  gen(k, vol, x) { const s = window.MOVE_SFX && MOVE_SFX.generic[k]; if (s) this.play(s, vol, 1, x); return !!s; },
  cry(speciesId, vol = 0.8, x, rate = 1) { this.play('assets/cry/' + speciesId + '.mp3', vol, rate, x); },
  playMusic(src) {
    if (this.musicSrc === src) { if (this.music && this.music.paused) this.music.play().catch(() => {}); return; }
    if (this.music) this.music.pause();
    this.musicSrc = src; this.music = null;
    if (!src) return;
    this.music = new Audio(src); this.music.loop = true; this.music.volume = this.vol.music;
    this.music.play().catch(() => {});
  },
};

// ---------- input state (written by src/game/input.ts every frame) ----------
const KEYS = {};
const MOUSE = { x: 0, y: 0, down: false, downR: false };
const INPUT = {
  prev: {}, cur: {}, usingPad: false,
  mx: 0, my: 0, ax: 1, ay: 0, aimActive: false, mouseAim: true,
  hit(k) { return !!this.cur[k] && !this.prev[k]; },
  held(k) { return !!this.cur[k]; },
  released(k) { return !this.cur[k] && !!this.prev[k]; },
};

// ---------- persistence ----------
const STORE = {
  get(k, d) { try { const v = localStorage.getItem('pokearena3d.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pokearena3d.' + k, JSON.stringify(v)); } catch {} },
};

// ---------- hooks the 3D layer replaces ----------
// The crosshair's point on the arena floor, in sim px. battle.js aims from (e.x, e.y - 12 * SS), so the 3D layer returns
// the floor point shifted by that much to keep the aim exactly on the crosshair.
let AIM_WORLD = { x: 0, y: 0 };
function screenToWorld() { return AIM_WORLD; }
window.NO_MEGA = true;
