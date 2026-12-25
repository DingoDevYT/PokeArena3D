// PokeArena 3D: the Pokémon Legends Z-A look for the whole canvas UI. Hand-written, NOT generated: tools/import-ui.mjs never touches this file.
// Loaded from index.html after every script in public/ui/ (and before the 3D module). It redefines drawing helpers and scene draw
// functions that the imported originals call by global name, so re-running the importer keeps the theme working.
//
// STYLE SPEC: docs/ui/VISUAL-PLAN.md is the authority, not this comment. Tokens §1 (frame and grid §1.1, colour roles §1.2, type §1.3,
// radii §1.4, glows §1.5, spacing §1.6, motion §1.7), cross-screen rules §2, packages and which lines of this file each one owns §3,
// definition of done §4, overrides §5. The screen docs docs/ui/visual-*.md hold the layouts and measurements; match the real refs in
// tools/src/research/za-refs/ (za_za-clubmenu, za_tm, za_battles), never an invented "game UI" style. In one breath:
//   ground     Link Play navy-cerulean (hubs) or za_tm teal (lists), no clip-art; over 3D, navy scrims
//   selection  a #fefefe slab with a slanted right end and the lime #b5d647 chevron; no glow, no scale, no borders
//   actions    one flat #1fd9ff primary bar per screen; every other action is an option row
//   chrome     header glyph + wide caps on x 96; description with hairlines at y 754; glyph + verb prompts and Back with its lime bar at y 830
//   type       only through ZA.fD (wide caps) / ZA.fB (labels) / ZA.fBR (sentences); proper case for names, caps for headers and tags
//   units      u = the 1536×864 design frame (zaFrame); every UI clock reads ZA.now() (premium A1: it pauses through a hitch);
//              wall time only for network timeouts, input windows, font waits and Web Audio; ZA.calm = reduced motion
//   rules      R1-R8 (ui-code §7): alpha multiplies; disabled blocks; one unit; the wheel steps by sign, never a toggle; measure once
//              (zaW); bake what doesn't change; Back goes to ZA.prev; hot rects match the drawing
'use strict';

const _zaRM = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const ZA = {
  // ---- colour roles (VISUAL-PLAN §1.2). Each accent has one job
  lime: '#b5d647',                     // the cursor; also Back's bar and the tick at a ring's head
  accent: '#1fd9ff',                   // the one primary bar per screen; HUD held rim, ready ping, charge ring; progress fill
  mint: '#1ce1b6', cue: '#3fd6c6', gold: '#ffd447', hair: 'rgba(255,255,255,0.28)',
  ink: '#062039', inkL: '#2e2d32', inkT: '#0b6f86', val: '#bfefff', penInk: '#062039',
  row: 'rgba(255,255,255,0.10)', rowHov: 'rgba(255,255,255,0.18)', rowOn: '#fefefe', ghost: 'rgba(255,255,255,0.06)', empty: 'rgba(255,255,255,0.04)', dis: 'rgba(255,255,255,0.05)',
  slab: 'rgba(5,22,54,0.62)', slabD: 'rgba(1,40,60,0.32)', slabDF: 'rgba(1,30,48,0.42)', card3D: 'rgba(1,22,51,0.78)', card3DF: 'rgba(1,14,34,0.88)',
  darkA: '#0d2f5e', darkB: '#0a1c40', litA: '#2f86dc', litB: '#3fc6f2', chip: '#1c2a44', sqW: '#e6e9ed',
  hudSlab: 'rgba(1,14,34,0.62)', strip: 'rgba(12,18,34,0.62)', hudTile: 'rgba(255,255,255,0.26)', tileOn: '#5ba3bb', shade: 'rgba(1,14,34,0.5)',
  scrim: a => `rgba(1,22,51,${a})`, band: 'rgba(11,11,15,0.9)',
  goldS: '#f6dc98', goldG: 'rgba(255,196,84,0.65)', goldF: 'rgba(140,100,36,0.28)', lossS: '#cfd8e6', lossG: 'rgba(150,175,210,0.45)', lossF: 'rgba(40,60,90,0.30)',
  you: '#4faecc', youA: '#2f86dc', youB: '#3fc6f2', youD: '#2a8db0', foe: '#dc5f6f', foeA: '#dc5f6f', foeB: '#9b3047', foeD: '#c3455a', sys: '#46607a',
  hpG: '#41cd74', hpY: '#e6c94b', hpR: '#ef5350', chunk: '#fb6856', hpTrack: 'rgba(1,14,34,0.55)', heal: 'rgba(190,255,214,0.85)',
  lvPill: '#5aa6be', lvText: '#eafcff', cdDark: '#363b4e', cdFill: 'rgba(191,243,255,0.8)', cdLock: '#2b3042', cueM: '#a7ecd7', caret: '#b3f3f5', megaSeg: '#f7a6ff',
  up: '#ffadb9', dn: '#a9d8ff', upW: '#c23a55', dnW: '#2a6cc0', stUp: '#7cf0a4', stDn: '#ff9aa8', crossOn: '#ff8a9a', pastT: '#c4ecfd', pastB: '#f4c4dc',
  dmg: { normal: '#fff', superEff: '#ffb36b', crit: '#ffd447', weak: '#b9cfe6', heal: '#7cf0a4', poison: '#d8a6ff', burn: '#ffb27a', other: '#e6e6e6' },
  cat: { Physical: '#e2603a', Special: '#4f7ce8', Status: '#8c8ca0' }, wx: { sun: '#d4701f', rain: '#2f64b8', sand: '#a68634', snow: '#4a9cb8' },
  r: { xs: 4, sm: 6, md: 8, lg: 14, xl: 20 },   // radii in u (§1.4); pills use h / 2, gauges 0
  // ---- faces (§1.3, K1.2): code asks for these, never a family name. za-theme.css: ZADisp = Archivo Expanded 800, ZABody = Barlow
  // Semi Condensed 600, ZABodyR = Barlow Semi Condensed 500 (latin subsets; a glyph outside them falls to the body face, then the system)
  fD: px => `${px}px ZADisp, ZABody, sans-serif`,         // wide caps: headers, tabs, card titles, pennants, the primary bar's label
  fB: px => `${px}px ZABody, sans-serif`,                 // labels, names, values, prompts, the description
  fBR: px => `${px}px ZABodyR, ZABody, sans-serif`,       // sentences: card bodies, helper lines, fine print
  // ---- motion (§1.7)
  c01: x => Math.max(0, Math.min(1, x)),
  ease: x => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3),                                                     // easeOutCubic: entrances
  eIn: x => Math.pow(Math.max(0, Math.min(1, x)), 3),                                                              // easeInCubic: exits
  eInOut: x => { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; },   // state to state
  eBack: (x, c = 1.4) => { x = Math.max(0, Math.min(1, x)); return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },   // pops
  breathe: (t, period) => 0.5 - 0.5 * Math.cos(t * 2 * Math.PI / period),                                         // idle loops, 0..1..0
  calm: !!(_zaRM && _zaRM.matches),                                                                                // prefers-reduced-motion
  // ---- per-frame state
  track: 0, descNow: '', backL: null,   // backL: Back's left edge, last frame (the prompts end 24u before it)
};
if (_zaRM && _zaRM.addEventListener) _zaRM.addEventListener('change', e => { ZA.calm = e.matches; });
window.ZA = ZA;   // a top-level const is not a window property: src/ reads the tokens from here
// load every face at once, not on its first fillText: the three faces, and the generated screens' aliases (the ZABody / ZABodyR files
// again, so no extra fetch). document.fonts.check() over a family list wants each listed face loaded, so the caches below wait for all
if (document.fonts) for (const f of ['20px ZADisp', '20px ZABody', '20px ZABodyR', '20px Bungee', '20px Silkscreen', '700 20px Silkscreen', '500 20px "ZA Body"']) document.fonts.load(f).catch(() => {});

// ================================================================ icons ================================================================
// Every glyph in the UI comes from a real icon set, copied by tools/src/icons-src/build-icons.mjs into assets/ui/icons/ as white-glyph SVGs:
//   ph-*   Phosphor Icons (MIT), bold weight: general UI (menu, header, clock, arrows, mouse, ...)
//   gi-*   game-icons.net (CC BY 3.0, see assets/ui/icons/CREDITS.txt): dodge, swap, mega, status conditions
//   type-* duiker101/pokemon-type-svg-icons: the 18 type glyphs, drawn on a type-coloured disc
// SVGs load as Image objects; drawImage'd once per (icon, colour, pixel size) onto an offscreen canvas and cached, so nothing re-rasterises per frame.
const ZI = (() => {
  const base = 'assets/ui/icons/', imgs = new Map(), cache = new Map();
  const load = n => {
    let i = imgs.get(n); if (i) return i;
    i = new Image(); i.src = base + n + '.svg'; imgs.set(n, i); return i;
  };
  const tinted = (n, col, px) => {
    const k = n + '|' + col + '|' + px, hit = cache.get(k);
    if (hit) { cache.delete(k); cache.set(k, hit); return hit; }   // an LRU (K1.1, ui-code §5.4): a hit moves to the back
    const i = load(n); if (!i.complete || !i.naturalWidth) return null;
    if (cache.size >= 600) cache.delete(cache.keys().next().value);   // drop the least recently drawn, never the whole cache
    const cv = document.createElement('canvas'); cv.width = cv.height = px; const g = cv.getContext('2d');
    g.drawImage(i, 0, 0, px, px);
    if (col !== '#fff') { g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, px, px); }
    cache.set(k, cv); return cv;
  };
  // draw glyph `n` centred on (x, y), `size` CSS px square, tinted `col`, onto context g (default: the HUD canvas)
  function draw(g, n, x, y, size, col = '#fff', alpha = 1) {
    const dpr = (typeof DPR === 'number' && DPR) || window.devicePixelRatio || 1, px = Math.max(8, Math.ceil(size * dpr / 4) * 4), t = tinted(n, col, px);
    if (!t) { api.miss = true; return false; }   // still loading: icon()'s cache must not keep a cap without its glyph
    if (alpha !== 1) { const a = g.globalAlpha; g.globalAlpha = a * alpha; g.drawImage(t, x - size / 2, y - size / 2, size, size); g.globalAlpha = a; }
    else g.drawImage(t, x - size / 2, y - size / 2, size, size);
    return true;
  }
  const api = { load, draw, preload: names => names.forEach(load), miss: false };
  return api;
})();
window.ZA_ICONS = ZI;   // ZA_ICONS.draw(ctx, 'ph-eye', x, y, size, '#fff', alpha) for any other canvas code (e.g. the 3D overlay)
ZI.preload(['house', 'user', 'users-three', 'gear', 'gift', 'globe', 'game-controller', 'mouse-simple', 'mouse-left-click', 'list', 'caret-left', 'caret-right', 'arrow-fat-up', 'arrow-fat-down', 'sword', 'horse', 'chat-circle-dots', 'arrow-elbow-down-left', 'arrow-fat-line-up', 'backspace', 'arrows-out-cardinal', 'squares-four', 'trophy', 'list-bullets', 'eye', 'crosshair', 'pencil-simple', 'trash', 'x', 'caret-up', 'caret-down', 'plus', 'check', 'star', 'copy', 'clipboard-text', 'arrow-left', 'link', 'crown-simple', 'magnifying-glass', 'funnel', 'sort-ascending', 'sort-descending'].map(n => 'ph-' + n)
  .concat(['dodging', 'cycle', 'dna1', 'flame', 'snowflake-1', 'lightning-frequency', 'poison-bottle', 'poison-cloud', 'night-sleep', 'spiral-bloom'].map(n => 'gi-' + n))
  .concat(['bug', 'dark', 'dragon', 'electric', 'fairy', 'fighting', 'fire', 'flying', 'ghost', 'grass', 'ground', 'ice', 'normal', 'poison', 'psychic', 'rock', 'steel', 'water'].map(n => 'type-' + n))
  // K1.1 (VISUAL-PLAN §1.9): the bold and fill glyphs the kit draws (X dropped the ones nothing draws)
  .concat('shuffle sun cloud-rain wind snowflake star-four target yin-yang warning-circle keyboard speaker-high speaker-slash monitor corners-out person identification-card lock-simple arrows-down-up scroll arrow-up arrow-down arrow-right timer pause'.split(' ').map(n => 'ph-' + n))
  .concat('identification-card users-three gear-six play scroll heart music-notes person-simple-run tree cube star text-aa code globe-hemisphere-west lock-key wifi-slash game-controller speaker-high person'.split(' ').map(n => 'ph-fill-' + n)));
const ZA_STATUS_ICON = { BRN: 'gi-flame', PAR: 'gi-lightning-frequency', PSN: 'gi-poison-bottle', TOX: 'gi-poison-cloud', SLP: 'gi-night-sleep', FRZ: 'gi-snowflake-1', CNF: 'gi-spiral-bloom' };
const zaTypeKey = t => (typeof t === 'string' && TYPE_COLOR[t[0].toUpperCase() + t.slice(1).toLowerCase()]) ? t.toLowerCase() : null;
// round type badge: type-coloured disc, thin white rim, white type glyph (the Z-A type icon)
function zaTypeBadge(type, x, y, d, rim = true) {
  const k = zaTypeKey(type); if (!k) return;
  ctx.beginPath(); ctx.arc(x, y, d / 2, 0, 6.283); ctx.fillStyle = TYPE_COLOR[k[0].toUpperCase() + k.slice(1)]; ctx.fill();
  if (rim) { ctx.lineWidth = Math.max(1.2, d * 0.07); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke(); }
  ZI.draw(ctx, 'type-' + k, x, y, d * 0.62);
}
// keyboard / pad glyphs: replaces the pixel prompt PNGs. Key caps carry real text; face buttons are coloured discs with their letter.
const ZK = {
  xbox_a: ['pad', 'A', '#3fae4f'], xbox_b: ['pad', 'B', '#d9453f'], xbox_x: ['pad', 'X', '#3b7fe0'], xbox_y: ['pad', 'Y', '#e8b01c'],
  xbox_lb: ['bump', 'LB'], xbox_rb: ['bump', 'RB'], xbox_lt: ['bump', 'LT'], xbox_rt: ['bump', 'RT'], xbox_ls: ['stick', 'L'], xbox_rs: ['stick', 'R'],
  xbox_dpad: ['ico', null, 'arrows-out-cardinal'], xbox_start: ['bump', null, 'list'], xbox_back: ['bump', null, 'squares-four'],
  key_w: ['key', 'W'], key_a: ['key', 'A'], key_s: ['key', 'S'], key_d: ['key', 'D'], key_q: ['key', 'Q'], key_e: ['key', 'E'], key_f: ['key', 'F'],
  key_r: ['key', 'R'], key_z: ['key', 'Z'], key_p: ['key', 'P'],
  key_1: ['key', '1'], key_2: ['key', '2'], key_3: ['key', '3'], key_4: ['key', '4'], key_5: ['key', '5'], key_6: ['key', '6'],
  key_space: ['key', 'SPACE', null, 2.5], key_shift: ['key', null, 'arrow-fat-line-up', 1.7], key_enter: ['key', null, 'arrow-elbow-down-left', 1.7],
  key_delete: ['key', 'DEL', null, 1.6], key_tab: ['key', 'TAB', null, 1.7], key_esc: ['key', 'ESC', null, 1.6], key_f2: ['key', 'F2', null, 1.4],   // DEL, not ⌫: Backspace is Back (§2.7)
  key_up: ['key', null, 'arrow-up', 1.2], key_down: ['key', null, 'arrow-down', 1.2], key_left: ['key', null, 'arrow-left', 1.2], key_right: ['key', null, 'arrow-right', 1.2],
  key_v: ['key', 'V'], key_t: ['key', 'T'], key_ctrl: ['key', 'CTRL', null, 1.7],
  // the mouse (visual-menus §7d): one drawn body, the named button filled, instead of three near-identical Phosphor click glyphs
  mouse: ['mouse', ''], mouse_left: ['mouse', 'l'], mouse_right: ['mouse', 'r'], mouse_mid: ['mouse', 'm'], mouse_scroll: ['mouse', 'm'],
};
const zaKeyRatio = n => { const k = ZK[n]; return !k ? 1 : k[0] === 'bump' ? 1.55 : k[0] === 'mouse' ? 0.78 : k[3] || 1; };
iconW = function (name, h) { return ZK[name] ? Math.round(h * zaKeyRatio(name)) : 0; };
// Pressed states (premium D2, O30): which held input each glyph stands for. icon() reads it once and passes it on: key caps drop 0.08h
// onto their lip, pad discs shrink to 0.92 and darken 12%, a mouse fills its pressed button in the accent
const ZA_PRESS = { xbox_a: 'A', xbox_b: 'B', xbox_x: 'X', xbox_y: 'Y', xbox_lb: 'LB', xbox_rb: 'RB', xbox_lt: 'LT', xbox_rt: 'RT', xbox_start: 'START', xbox_back: 'BACK',
  key_q: 'M3', key_e: 'M4', key_f: 'MEGA', key_space: 'DODGE', key_enter: 'OK', key_esc: 'START', key_delete: 'DEL', key_f2: 'REN',
  key_w: 'UP', key_a: 'LEFT', key_s: 'DOWN', key_d: 'RIGHT', key_up: 'UP', key_down: 'DOWN', key_left: 'LEFT', key_right: 'RIGHT',
  key_1: 'S1', key_2: 'S2', key_3: 'S3', key_4: 'S4', key_5: 'S5', key_6: 'S6', mouse_left: 'M1', mouse_right: 'M2' };
function zaKeyFace(kind, label, ico, cx, cy, w, h, col, pressed) {   // one glyph, centred on cx, cy, inside a w x h cell
  // a long word on a cap ("SPACE", "CTRL") as large as the cap's width allows, up to half its height; a space bar too small for its
  // word to read (under 10 px) shows the bar's ⎵ shape instead
  let fs = h * 0.5;
  if (label && label.length > 2) fs = Math.min(h * 0.5, Math.max(h * 0.4, (w - h * 0.35) / Math.max(1, zaTW(label, 1))));
  if (kind === 'key' && label === 'SPACE' && fs < 10) label = '\u0001';
  ctx.font = ZA.fB(fs); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (kind === 'pad') {
    const r = h / 2 * (pressed ? 0.92 : 1);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.fillStyle = pressed ? zaMix(col, '#000000', 0.12) : col; ctx.fill(); ctx.lineWidth = Math.max(1.2, h * 0.07); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillText(label, cx, cy + h * 0.04);
  } else if (kind === 'mouse') {   // a rounded body, a line between the buttons; the named one filled white (the accent while held)
    const mw = h * 0.62, mh = h * 0.92, x = cx - mw / 2, y = cy - mh / 2, r = mw / 2, by = y + mh * 0.42, lw = Math.max(1.2, h * 0.07);
    zaRR(x, y, mw, mh, r); ctx.fillStyle = '#0b2c62'; ctx.fill();
    if (label) {
      ctx.save(); zaRR(x, y, mw, mh, r); ctx.clip(); ctx.fillStyle = pressed ? ZA.accent : '#fff';
      if (label === 'm') { zaRR(cx - mw * 0.11, y + mh * 0.12, mw * 0.22, mh * 0.24, mw * 0.11); ctx.fill(); }
      else ctx.fillRect(label === 'l' ? x : cx, y, mw / 2, by - y);
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = lw;
    ctx.beginPath(); ctx.moveTo(x + lw, by); ctx.lineTo(x + mw - lw, by); if (label !== 'm') { ctx.moveTo(cx, y); ctx.lineTo(cx, by); } ctx.stroke();
    zaRR(x, y, mw, mh, r); ctx.stroke();
  } else if (kind === 'stick') {
    ctx.beginPath(); ctx.arc(cx, cy, h / 2, 0, 6.283); ctx.fillStyle = '#0b2c62'; ctx.fill(); ctx.lineWidth = Math.max(1.2, h * 0.07); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, h * 0.3, 0, 6.283); ctx.lineWidth = Math.max(1, h * 0.05); ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillText(label, cx, cy + h * 0.04);
  } else if (kind === 'bump') {
    zaRR(cx - w / 2, cy - h * 0.34, w, h * 0.68, h * 0.3); ctx.fillStyle = pressed ? '#06204a' : '#0b2c62'; ctx.fill(); ctx.lineWidth = Math.max(1.2, h * 0.07); ctx.strokeStyle = pressed ? ZA.accent : 'rgba(255,255,255,0.85)'; ctx.stroke();
    if (label) { ctx.fillStyle = '#fff'; ctx.font = ZA.fB(h * 0.46); ctx.fillText(label, cx, cy + h * 0.03); } else ZI.draw(ctx, 'ph-' + ico, cx, cy, h * 0.5);
  } else if (kind === 'key') {
    const kh = h * 0.84, ky = cy - h * 0.04 + (pressed ? h * 0.08 : 0);   // pressed: the cap sits down on its lip
    zaRR(cx - w / 2, cy - h * 0.04 - kh / 2 + h * 0.08, w, kh, h * 0.2); ctx.fillStyle = '#2a6fb4'; ctx.fill();   // the cap's lower lip
    zaRR(cx - w / 2, ky - kh / 2, w, kh, h * 0.2); ctx.fillStyle = pressed ? '#d6ecff' : '#f0f8ff'; ctx.fill(); ctx.lineWidth = Math.max(1, h * 0.05); ctx.strokeStyle = '#8fc4ee'; ctx.stroke();
    if (label === '\u0001') {   // the space bar's ⎵: a line with two short ticks
      const bw = Math.min(w * 0.5, kh * 1.6), t = kh * 0.18, lw = Math.max(1.2, kh * 0.11), by = ky + kh * 0.12;
      ctx.beginPath(); ctx.moveTo(cx - bw / 2, by - t); ctx.lineTo(cx - bw / 2, by); ctx.lineTo(cx + bw / 2, by); ctx.lineTo(cx + bw / 2, by - t);
      ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = '#06204a'; ctx.stroke();
    } else if (label) { ctx.fillStyle = '#06204a'; ctx.fillText(label, cx, ky + h * 0.03); } else ZI.draw(ctx, 'ph-' + ico, cx, ky, kh * 0.6, '#06204a');
  } else {   // ico: a navy chip with a white Phosphor glyph (d-pad)
    ctx.beginPath(); ctx.arc(cx, cy, h / 2, 0, 6.283); ctx.fillStyle = '#0b2c62'; ctx.fill(); ctx.lineWidth = Math.max(1.2, h * 0.07); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    ZI.draw(ctx, 'ph-' + ico, cx, cy, h * 0.66);
  }
}
// Each glyph is baked once per (name, size, pressed, DPR, fonts) into a bitmap at device pixels and drawn as an image (an LRU of 160;
// perf P15: the HUD alone draws ten caps a frame). Not while a Phosphor glyph inside it is still loading
const _zaIconC = new Map();
icon = function (name, x, y, h = 32, align = 'center', press = false) {   // press: draw it pressed whatever is held (the primary bar's 110 ms)
  const k = ZK[name]; if (!k) return 0;
  const gh = h * 0.86, w = h * zaKeyRatio(name), cx = align === 'left' ? x + w / 2 : align === 'right' ? x - w / 2 : x;
  const pad = k[0] === 'pad', pk = ZA_PRESS[name], pressed = !!press || (!!pk && typeof INPUT !== 'undefined' && !!INPUT.cur && !!INPUT.cur[pk]);
  const dpr = (typeof DPR === 'number' && DPR) || 1, key = name + '|' + h.toFixed(2) + '|' + (pressed ? 1 : 0) + '|' + dpr + '|' + ZA.fontGen;
  const cw = k[0] === 'key' || k[0] === 'bump' ? w - h * 0.14 : gh, W = Math.ceil(w + 4), H = Math.ceil(h + 4);
  let c = _zaIconC.get(key);
  if (c) { _zaIconC.delete(key); _zaIconC.set(key, c); }
  else {
    c = document.createElement('canvas'); c.width = Math.ceil(W * dpr); c.height = Math.ceil(H * dpr);
    const c0 = ctx; ctx = c.getContext('2d'); ctx.scale(dpr, dpr); ZI.miss = false;
    try { zaKeyFace(k[0], k[1], pad ? null : k[2], W / 2, H / 2, cw, gh, pad ? k[2] : null, pressed); } finally { ctx = c0; }
    if (ZI.miss) c = null;
    else { if (_zaIconC.size >= 160) _zaIconC.delete(_zaIconC.keys().next().value); _zaIconC.set(key, c); }
  }
  if (c) ctx.drawImage(c, ZA.px(cx - W / 2), ZA.px(y - H / 2), W, H);
  else { ctx.save(); zaKeyFace(k[0], k[1], pad ? null : k[2], cx, y, cw, gh, pad ? k[2] : null, pressed); ctx.restore(); }
  return w;
};

// ---------- colour remap: the originals hard-code a yellow/pastel palette; translate it once, at the draw call ----------
// Their yellow accent becomes Z-A's white (a selected fill), the value tone (text) or a white ring (an "in use" stroke), never the accent.
const _zaMapCache = new Map();
const ZA_TEXT = { '#ffde3b': ZA.val, '#ffe36b': ZA.gold, '#7be07b': '#7cf0a4', '#7fd0e8': ZA.val, '#ffe7a8': '#d8fbff', '#9ab': 'rgba(255,255,255,0.7)', '#aab4c8': '#c3d6e8', '#ccd': '#d4e6fa', '#9aa6c0': 'rgba(255,255,255,0.7)', '#ff9a9a': '#ffb3bd', '#bfe8ff': '#c8f4ff', '#cde': '#d8eaff', '#9cf': ZA.val, '#ffd0d0': '#ffd6de', '#bcd': '#c0d6f0', '#9f9': '#7cf0a4', '#fc9': ZA.gold };
const ZA_FILL = { '#ffde3b': '#ffffff', '#f08a8a': ZA.foe, '#7fd0e8': '#37b8f0', '#b9d3f0': '#12407a', '#22252b': '#06204a', '#5ad25a': '#2fcf86', '#5ad26b': '#2fcf86', '#3a7bd5': '#2f78f0', '#c0392b': ZA.foeD, '#1c1f26': '#07254f', '#13151a': '#051a3a', '#111': '#06204a', '#2b3340': '#0e3466', '#8e2a24': ZA.foeD, '#b0372e': ZA.foe, '#e03a2e': ZA.foe };
const ZA_STROKE = { '#ffde3b': '#ffffff', '#ffcf3f': '#ffffff', '#cfe3ff': '#cfe9ff', '#7be07b': '#7cf0a4', '#7fd0e8': '#cfe9ff', '#555': '#35557f', '#2a2010': '#06204a', '#ff9a9a': '#ffb3bd' };
function zaMap(c, tbl) {
  if (typeof c !== 'string' || c[0] !== '#') return c;
  const k = c + (tbl === ZA_FILL ? 'f' : tbl === ZA_STROKE ? 's' : 't'); let r = _zaMapCache.get(k); if (r !== undefined) return r;
  const lc = c.toLowerCase(), n = lc.length, base = n === 9 ? lc.slice(0, 7) : n === 5 ? lc.slice(0, 4) : lc, suf = n === 9 ? lc.slice(7) : n === 5 ? lc.slice(4) : '';
  const m = tbl[base];   // an alpha suffix only goes onto a plain hex; a token that is already rgba() keeps its own alpha
  r = tbl[lc] || (m ? (suf && /^#[0-9a-f]{6}$/i.test(m) ? m + (suf.length === 1 ? suf + suf : suf) : m) : (base === '#ffffff' && suf ? '#d6f0ff' : base) + suf);
  _zaMapCache.set(k, r); return r;
}

// ---------- shapes ----------
function zaRR(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, h / 2, w / 2))); }
// the originals' rounded rect. Their faint outlines (a hex stroke under half opacity) are decorative borders and go (VISUAL-PLAN §2.2:
// no borders); a strong stroke is a state (a focus ring, the chosen portrait, a filled code cell) and stays
const zaFaint = c => typeof c === 'string' && c[0] === '#' && (c.length === 9 ? parseInt(c.slice(7), 16) < 128 : c.length === 5 ? parseInt(c[4], 16) < 8 : false);
rrect = function (x, y, w, h, r, fill, stroke, lw = 2) {
  if (zaFaint(stroke)) stroke = null;
  fill = zaMap(fill, ZA_FILL); stroke = zaMap(stroke, ZA_STROKE);
  zaRR(x, y, w, h, h < 10 ? Math.min(r, 3) : Math.max(r, 6));
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.lineWidth = Math.min(lw, 3) * 0.85; ctx.strokeStyle = stroke; ctx.stroke(); }
};
// a flat translucent slab (VISUAL-PLAN §2.2): no border, no glow. The old o.glow / o.line options are ignored, so a selection drawn
// with it shows only through its fill until its screen's package moves it to the white slab and the lime cursor
function zaGlass(x, y, w, h, o = {}) {
  zaRR(x, y, w, h, o.r ?? Math.min(16, h * 0.28));
  ctx.fillStyle = o.fill || ZA.slab; ctx.fill();
}
function zaDiamond(x, y, hd) { ctx.beginPath(); ctx.moveTo(x, y - hd); ctx.lineTo(x + hd, y); ctx.lineTo(x, y + hd); ctx.lineTo(x - hd, y); ctx.closePath(); }

// ---------- text ----------
// The originals' text(): labels and values in the body face (§1.3). No stroke on menus (§1.3 Effects); over a live 3D view (the fight, the
// title's demo bout, the 3D trainer's turntable, the editor's move preview, which swaps B for PV.B while it draws its numbers) the outline
// stays until the HUD package replaces it with zaHudText. font 'ZA Body' asks for the sentence face. "Pokemon" is drawn "Pokémon" (§2.6).
const zaOver3D = () => {
  const sc = typeof SCENE !== 'undefined' ? SCENE : null, b = typeof B !== 'undefined' ? B : null;
  return !!(sc && (sc.battle || sc === TrainerScene || (sc === TitleScene && b && b.demo) || (typeof PV !== 'undefined' && PV.B && b === PV.B)));
};
text = function (s, x, y, size = 16, color = '#fff', align = 'left', stroke = '#000', font = 'Bungee') {
  if (size < TEXT_MIN) size = TEXT_MIN;
  if (color === '#ffde3b' && align === 'center' && size >= 40 * S() && y < VH * 0.22 && typeof s === 'string') return zaHeader(s);
  s = zaPk(s); ctx.font = font === 'ZA Body' ? ZA.fBR(size) : ZA.fB(size);
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.letterSpacing = ZA.track ? ZA.track + 'px' : '0px';
  if (stroke && zaOver3D()) { ctx.lineWidth = Math.max(2, size / 6); ctx.strokeStyle = 'rgba(2,18,48,0.85)'; ctx.lineJoin = 'round'; ctx.strokeText(s, x, y); }
  ctx.fillStyle = zaMap(color, ZA_TEXT); ctx.fillText(s, x, y);
  if (ZA.track) ctx.letterSpacing = '0px';
};
const ZA_HEAD = [[/setting/i, 'gear'], [/pause/i, 'pause'], [/credit/i, 'scroll'], [/setup|battle|fight/i, 'sword'], [/profile|trainer|name/i, 'user'], [/team|party|box/i, 'users-three'], [/online|lobby|host|join|room/i, 'globe'], [/control/i, 'game-controller'], [/result|rank|win/i, 'trophy'], [/menu/i, 'house']];
// Screen header (VISUAL-PLAN §2.3, visual-front §2.4): a 30u glyph hanging in the margin at (64, 55), no ring; the title in the wide
// display caps from the content edge x 96 (or x0), tracked 3.6u, with the soft header glow and no stroke. icon overrides the ZA_HEAD lookup.
// Placed from the screen's edges in u (zaEdges): the design frame's corner once the screen is rebuilt on it, the window's until then.
function zaHeader(title, x0, icon) {
  const ic = icon || (ZA_HEAD.find(([re]) => re.test(title)) || [0, 'list-bullets'])[1], T = zaPk(String(title)).toUpperCase();
  ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  if (zaC()) {   // phones: the compact pixel layout; the glyph bare as on desktop (§2.3: no ring), the title where it always sat
    const x = 14, y = 26, d = 32;
    ZI.draw(ctx, 'ph-' + ic, x + d / 2 + 2, y, 22, '#fff');
    ctx.font = ZA.fD(18); ctx.letterSpacing = '2px'; ctx.fillStyle = '#fff'; ctx.fillText(T, x + d + 10, y + 1);
  } else {
    const E = zaEdges(), u = E.u, x = x0 ?? E.L + 96 * u, y = E.T + 55 * u;
    // the handoff (premium D4): a forward entry from a menu item (ZA.handoff, written by its confirm) brings this title in from that item's
    // label: over 260 ms easeInOutCubic from its centre and size to the header's, the text fading in over the first 120 ms and the glyph
    // over the last 120. Reduced motion: a 120 ms fade. Back writes none
    const H = ZA.handoff, age = H ? ZA.now() - H.t0 : 1e9;
    if (H && age >= 260) ZA.handoff = null;
    if (H && age < 260 && H.title === T) {
      const p = ZA.calm ? 1 : ZA.eInOut(ZA.c01(age / 260)), fs = H.size + (30 * u - H.size) * p, ta = ZA.c01(age / 120);
      ctx.font = ZA.fD(30 * u); ctx.letterSpacing = 3.6 * u + 'px'; const w30 = ctx.measureText(T).width;
      ctx.save(); ctx.globalAlpha *= ZA.c01((age - 140) / 120); ZI.draw(ctx, 'ph-' + ic, x - 32 * u, y, 30 * u, '#fff'); ctx.restore();
      ctx.font = ZA.fD(fs); ctx.letterSpacing = 3.6 * u * fs / (30 * u) + 'px'; ctx.textAlign = 'center'; ctx.globalAlpha *= ta;
      ctx.shadowColor = 'rgba(140,230,255,0.55)'; ctx.shadowBlur = 14 * u; ctx.fillStyle = '#fff';
      ctx.fillText(T, H.x + (x + w30 / 2 - H.x) * p, H.y + (y + 1.5 * u - H.y) * p);
      ctx.restore(); ctx.letterSpacing = '0px'; return;
    }
    ZI.draw(ctx, 'ph-' + ic, x - 32 * u, y, 30 * u, '#fff');
    ctx.font = ZA.fD(30 * u); ctx.letterSpacing = 3.6 * u + 'px';
    ctx.shadowColor = 'rgba(140,230,255,0.55)'; ctx.shadowBlur = 14 * u; ctx.fillStyle = '#fff'; ctx.fillText(T, ZA.px(x), ZA.px(y + 1.5 * u));   // the anchor on device pixels (C1)
  }
  ctx.restore(); ctx.letterSpacing = '0px';
}
function zaRing(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }

// ---------- ground (VISUAL-PLAN §1.2 bgLink / bgList, visual-front §2.3) ----------
// 'link': Z-A's Link Play hub (za_za-clubmenu.jpg): a navy centre, cerulean light from the top-right and bottom-left corners, soft streaks
// rising to the right, halftone dots in the two bright corners. 'list': the Rewards list's teal (za_tm.jpg), streaks at half strength.
// No clip-art. Baked once per kind and window size, at device resolution. za-theme.css paints the same link ground before the first frame.
const _zaBg = {};
const ZA_STREAKS = [[0.52, 0.00, -0.30, 0.75, 0.08], [0.60, 0.12, -0.22, 0.65, 0.06], [0.72, 0.26, -0.36, 0.45, 0.05],
  [0.00, 0.78, -0.18, 0.60, 0.07], [0.04, 0.95, -0.28, 0.55, 0.06], [0.28, 0.58, -0.24, 0.90, 0.035]];   // x0, y0 (fractions), angle (rad; < 0 rises to the right), length (× w), alpha
function zaBuildBg(kind) {
  const k = kind === 'list' ? 'list' : 'link', b = _zaBg[k] || (_zaBg[k] = { cv: document.createElement('canvas'), w: 0, h: 0, d: 0 }), c = b.cv, d = (typeof DPR === 'number' && DPR) || 1;
  b.w = Math.ceil(VW); b.h = Math.ceil(VH); b.d = d; c.width = Math.ceil(b.w * d); c.height = Math.ceil(b.h * d);
  const g = c.getContext('2d'), w = b.w, h = b.h, u = Math.min(w / 1536, h / 864); g.setTransform(d, 0, 0, d, 0, 0);
  if (k === 'list') {
    const lg = g.createLinearGradient(0, 0, w, h); lg.addColorStop(0, '#1b78a8'); lg.addColorStop(0.55, '#1590ad'); lg.addColorStop(1, '#1aa7b0');
    g.fillStyle = lg; g.fillRect(0, 0, w, h);
    const rg = g.createRadialGradient(w * 0.62, h * 0.4, 0, w * 0.62, h * 0.4, h * 0.75); rg.addColorStop(0, 'rgba(170,235,245,0.28)'); rg.addColorStop(1, 'rgba(170,235,245,0)');
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
  } else {
    g.fillStyle = '#03183a'; g.fillRect(0, 0, w, h);
    const glow = (cx, cy, r, c0) => { const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r); rg.addColorStop(0, c0); rg.addColorStop(0.45, 'rgba(2,128,168,0.5)'); rg.addColorStop(1, 'rgba(2,128,168,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h); };
    glow(w * 0.88, -h * 0.12, w * 0.8, 'rgba(31,159,195,0.95)'); glow(w * 0.1, h * 1.12, w * 0.7, 'rgba(28,158,194,0.95)');
    const mid = g.createLinearGradient(0, h * 0.3, 0, h * 0.75); mid.addColorStop(0, 'rgba(1,14,36,0)'); mid.addColorStop(0.5, 'rgba(1,14,36,0.3)'); mid.addColorStop(1, 'rgba(1,14,36,0)');
    g.fillStyle = mid; g.fillRect(0, 0, w, h);   // the content band stays the darkest part, as in the ref
    g.fillStyle = '#bfefff';
    const dots = (cx, cy, R) => { for (let y = 12 * u; y < h; y += 24 * u) for (let x = 12 * u; x < w; x += 24 * u) { const q = Math.hypot(x - cx, y - cy) / R; if (q < 1) { g.globalAlpha = 0.22 * (1 - q) * (1 - q); g.beginPath(); g.arc(x, y, 1.8 * u, 0, 6.283); g.fill(); } } g.globalAlpha = 1; };
    dots(w, 0, w * 0.42); dots(0, h, w * 0.3);
  }
  for (const [x0, y0, a, len, al] of ZA_STREAKS) {   // soft light streaks; half strength on the list ground
    const sx = x0 * w, sy = y0 * h, ex = sx + Math.cos(a) * len * w, ey = sy + Math.sin(a) * len * w, A = k === 'list' ? al / 2 : al, lg = g.createLinearGradient(sx, sy, ex, ey);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, `rgba(255,255,255,${A})`); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = lg; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
  }
}
// A screen change that swaps the ground (the navy hub to the teal list and back: Menu → Setup, Online → Teams) crossfades it over 220 ms
// (120 under reduced motion) instead of cutting, so the new screen's entrance plays over a ground that eases into its colour (§2.5:
// nothing pops). Only between consecutive frames: a ground drawn again after a fight or a long gap just appears
const ZBG = { k: null, seen: -1e9, from: null, t0: 0 };
function zaBgDraw(k) {
  const b = _zaBg[k];
  if (!b || b.w !== Math.ceil(VW) || b.h !== Math.ceil(VH) || b.d !== ((typeof DPR === 'number' && DPR) || 1)) zaBuildBg(k);
  ctx.drawImage(_zaBg[k].cv, 0, 0, _zaBg[k].w, _zaBg[k].h);
}
function zaBg(kind = 'link') {
  const k = kind === 'list' ? 'list' : 'link', now = zaUiNow();
  if (ZBG.k && ZBG.k !== k && now - ZBG.seen < 120) { ZBG.from = ZBG.k; ZBG.t0 = now; }   // consecutive frames: at most 50 ms of UI time apart
  ZBG.k = k; ZBG.seen = now;
  zaBgDraw(k);
  if (ZBG.from && ZBG.from !== k) {
    const a = 1 - ZA.ease((now - ZBG.t0) / (ZA.calm ? 120 : 220));
    if (a > 0.001) { ctx.save(); ctx.globalAlpha *= a; zaBgDraw(ZBG.from); ctx.restore(); } else ZBG.from = null;
  }
}
// the originals pass their own colours; they are ignored. The ground goes by screen (§1.1, §2.3 tables): Link Play for the hubs (the
// title, the main menu, and online.js's Online, Wait and Status screens, which all carry a reg list; also the host's wait drawn over a
// fight), the za_tm list ground for every other screen (Setup, Teams, the editor and pickers, Profile, 3D trainer, Settings, Controls,
// Credits, and Loading under its arena backdrop)
function zaGround() {
  const sc = typeof SCENE !== 'undefined' ? SCENE : null;
  return !sc || sc === TitleScene || sc === MenuScene || sc.battle || Array.isArray(sc.reg) ? 'link' : 'list';
}
bgFill = function () { window.ZA_PORTRAIT_RECT = null; zaBg(zaGround()); };

// ---------- small widgets used everywhere ----------
const ZA_DESC = {
  Battle: 'Fight a CPU trainer in a real-time arena battle.', Online: 'Battle other players with a public lobby or a private code.', Profile: 'Choose your trainer name and portrait.',
  'Team Builder': 'Build and edit your teams of six.', Settings: 'Camera, audio and controls.', 'Your team': 'Pick which of your saved teams to bring.', 'Lead Pokemon': 'The Pok\u00E9mon that goes out first.',
  Opponent: 'Choose which trainer you will face.', Difficulty: 'How smart and aggressive the CPU plays.', Arena: 'Where the battle takes place.', 'Starting weather': 'Weather that is active when the battle starts.',
  'FIGHT!': 'Start the battle!', Controls: 'See every button and key.', 'Mouse sensitivity': 'How fast the camera turns with the mouse.', 'Invert camera Y': 'Flip the vertical camera direction.',
  'Music Volume': 'How loud the music is.', 'SFX Volume': 'How loud the sound effects are.', Resume: 'Back to the battle.', Restart: 'Start this battle again.', 'Quit to setup': 'Give up and return to battle setup.',
};
// The originals' key help, re-skinned until each screen's package replaces it with zaPrompts (VISUAL-PLAN §5 O17): no pill, glyphs and
// words in the body face at 18u, right-aligned in the prompt slot left of Back (y 830). A screen's description (ZA.descNow, set by
// drawMenu and the menus) goes to its own line at y 754 with hairlines (zaDesc) and, as before, stands in for the key help.
// An explicit y (the results overlay, whose HUD still shows under it until the endcaps package lands) keeps the line centred there.
// Both lines sit on the screen's edges in u (zaEdges), so a window that isn't 16:9 can't push them into a screen laid out with S().
hint = function (s, y0) {
  if (zaC()) { ZA.descNow = ''; return; }   // phones: no key hints, no descriptions (they only ever collided with the controls)
  if (ZA.noHint) return;                    // a screen that draws its own prompts around an original draw (M: Online)
  const E = zaEdges(), u = E.u;
  if (ZA.descNow) {
    // VISUAL-PLAN: wants F. Until it moves onto the grid, the main menu's cards end at 85% of the height; in a wide window they reach
    // below y 754: keep the line clear of them (Setup is on the design frame and draws its own line: P.P1)
    let dy = E.B - 110 * u;
    if (!E.framed && SCENE === MenuScene && typeof MenuScene.layout === 'function') { const L = MenuScene.layout(); dy = Math.max(dy, L.top + L.ch * 1.0175 + 30 * u); }   // the selected card's 1.035 scale
    // over a fight (the pause) the HUD still shows under the scrim until the endcaps package hides it: no hairlines through it
    zaDesc(ZA.descNow, VW / 2, dy, E.L + 96 * u, E.R - 96 * u, u, 1, SCENE && SCENE.battle ? 0 : 1); ZA.descNow = ''; return;
  }
  if (!s || !s.trim()) return;
  const at = typeof y0 === 'number';
  s = zaPk(s);
  // the slot sits beside Back, which already says it: drop the originals' own back / leave segments (§2.1: one Back, never a second Esc)
  if (!at) s = s.replace(/\s*(?:\b(?:Esc|B)\b\s*(?:\/\s*(?:B|right-click)\s*)?:?\s*|right-click\s+)(?:back|leave)\b(?:\s*\(saves\))?/gi, '');
  // only the glyphs of the device in hand (§2.7): the keyboard drops the pad's discs, a pad the key caps, each with a "/" joining it
  // (a pad also drops "/ click": "A / click copy" reads "[A] Copy")
  const pad = INPUT.usingPad, other = p => !!ZK[p] && (pad ? !/^xbox_/.test(p) : /^xbox_/.test(p));
  if (pad) s = s.replace(/\s*\/\s*(?:right-)?click\b/g, '');
  const raw = s.split(/(\bleft\/right\b|\b(?:A|B|X|Y|LB|RB|Delete|F2|Enter|Esc)\b)/).filter(Boolean).map(p => HINT_ICONS[p] || p), kept = [];
  raw.forEach((p, i) => {
    if (!other(p)) { kept.push(p); return; }
    if (i + 1 < raw.length && !ZK[raw[i + 1]] && /^\s*\//.test(raw[i + 1])) raw[i + 1] = raw[i + 1].replace(/^\s*\/\s*/, '');
    else if (kept.length && !ZK[kept[kept.length - 1]]) kept[kept.length - 1] = kept[kept.length - 1].replace(/\s*\/\s*$/, ' ');
  });
  // glyph + verb in proper case (§2.1, §2.6). The originals space their segments three apart; each segment's first word starts upper
  // case, also after the glyphs that open it ("[A] Edit"), whose colon goes ("[Enter]: choose" reads "[Enter] Choose"). A glyph inside
  // a sentence ("trash button or [Delete] key removes it") leaves the words after it alone
  let seg = true;
  const parts = kept.map(p => {
    if (ZK[p] || /^\s*\/\s*$/.test(p)) return p;   // a glyph, or the "/" between two (LB/RB)
    let t = seg ? p.replace(/^\s*:\s*/, ' ').replace(/^(\s*)([a-z])/, (m, a, c) => a + c.toUpperCase()) : p;
    t = t.replace(/(\s{2,})([a-z])/g, (m, a, c) => a + c.toUpperCase()); seg = /\s{2,}$/.test(t);
    return t;
  }).filter(p => ZK[p] || p.trim());
  if (!parts.length) return;
  if (!ZK[parts[0]]) parts[0] = parts[0].trimStart();
  if (!ZK[parts[parts.length - 1]]) parts[parts.length - 1] = parts[parts.length - 1].trimEnd();
  const gh = 26 * u, fs = 18 * u, y = at ? y0 : E.B - 34 * u, isG = p => !!ZK[p];
  ctx.save(); ctx.font = ZA.fB(fs); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const ws = parts.map(p => isG(p) ? iconW(p, gh) + 6 * u : ctx.measureText(p).width), tw = ws.reduce((a, b) => a + b, 0);
  let x = at ? VW / 2 - tw / 2 : zaSlotR(E) - tw;
  parts.forEach((p, i) => {
    if (isG(p)) icon(p, x + 3 * u, y, gh, 'left');
    else { ctx.font = ZA.fB(fs); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillText(p, x, y + u); }
    x += ws[i];
  });
  ctx.restore();
};
// Back (VISUAL-PLAN §2.1, visual-front §2.4): the device's glyph, the label, and Z-A's lime bar running off the right edge, centred on
// y 830 with its right edge on x 1488 (both from the screen's edges in u: zaEdges). opt.label: Resume, Leave, Cancel, ... Its left edge
// is kept in ZA.backL, so the prompts end clear of a long label. Phones keep a finger-sized pill (opt.top: top right).
backButton = function (fn, opt) {
  const label = (opt && opt.label) || 'Back';
  if (zaC()) {
    const bw = Math.max(92, Math.ceil(zaW(label, ZA.fB(15))) + 56), bh = 40, x = VW - bw - 10, y = opt && opt.top ? 6 : VH - bh - 6, hov = overRect(x, y, bw, bh);   // wide enough for "Resume"
    ZA.backL = null;   // the pill is not in the prompt row
    zaRR(x, y, bw, bh, bh / 2); ctx.fillStyle = hov ? ZA.rowHov : 'rgba(1,22,51,0.7)'; ctx.fill();
    ZI.draw(ctx, 'ph-caret-left', x + 22, y + bh / 2, 16, '#fff');
    ctx.save(); ctx.font = ZA.fB(15); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(zaFit(label, bw - 44), x + 38, y + bh / 2 + 1); ctx.restore();
    ctx.fillStyle = ZA.lime; ctx.fillRect(x + 14, y + bh - 3, bw - 28, 2);
    hot(x, y, bw, bh, { click: fn }); return;
  }
  const E = zaEdges(), u = E.u, y = E.B - 34 * u, gl = INPUT.usingPad ? 'xbox_b' : 'key_esc', gh = 30 * u, gw = iconW(gl, gh);
  ctx.save(); ctx.font = ZA.fB(26 * u); ctx.letterSpacing = '0px';
  const tw = ctx.measureText(label).width, tx = E.R - 48 * u - tw, gx = tx - 8 * u - gw, hx = gx - 10 * u, hw = tw + gw + 28 * u, hov = overRect(hx, y - 24 * u, hw, 48 * u);
  ZA.backL = hx;
  if (hov) { zaRR(hx, y - 22 * u, hw, 44 * u, 22 * u); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill(); }
  icon(gl, gx, y, gh, 'left');
  ctx.font = ZA.fB(26 * u); ctx.letterSpacing = '0px'; ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(label, tx, y + u);
  // runs off the right edge (za_za-clubmenu.jpg); when Back fires it grows 12u to the left and returns (premium D2), on device rows (C1)
  const bl = ZA.px(E.R - 28 * u - 12 * u * zaBackGrowK());
  ctx.fillStyle = ZA.lime; zaHLine(bl, y - 1.5 * u, VW - bl, 3 * u);
  ctx.restore();
  hot(hx, y - 24 * u, hw, 48 * u, { click: fn });
};
// retired (VISUAL-PLAN §2.1: a destructive action becomes an armed row); kept as a flat coral button for any caller left
dangerButton = function (x, y, w, h, label, fn, armed, hover) {
  const hov = overRect(x, y, w, h);
  zaRR(x, y, w, h, Math.min(8 * zaFrame().u, h / 2)); ctx.fillStyle = armed || hov ? ZA.foe : ZA.foeD; ctx.fill();
  ctx.save(); ctx.font = ZA.fB(Math.max(12, h * 0.4)); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(zaFit(label, w - 8), x + w / 2, y + h / 2 + 1); ctx.restore();
  hot(x, y, w, h, { click: fn, hover });
};
hudChip = function (x, y, label, color, h = 22) {   // small rounded tag; type / status / stat-stage tags get a real icon
  ctx.font = ZA.fB(Math.max(8, h * 0.58)); ctx.letterSpacing = '0px';
  const ty = zaTypeKey(label), st = !ty && ZA_STATUS_ICON[label], sm = !ty && !st && /^(ATK|DEF|SPA|SPD|SPE|ACC|EVA)([+-]\d+)$/.exec(label);
  const txt = sm ? sm[1] : label, tail = sm ? sm[2].slice(1) : '', up = sm && sm[2][0] === '+', id = h * 0.8, gap = h * 0.2;
  let w = ctx.measureText(txt).width + h * 0.9 + (ty || st ? id + gap - h * 0.1 : 0);
  if (sm) w += id * 0.8 + ctx.measureText(tail).width + gap * 1.5 - h * 0.2;
  zaRR(x, y, w, h, h * 0.36); ctx.fillStyle = color; ctx.fill();   // no rim: no borders (VISUAL-PLAN §2.2)
  let tx = x + h * 0.45;
  if (ty) { zaTypeBadge(ty, x + h * 0.1 + id / 2 + 1, y + h / 2, id, false); tx = x + h * 0.1 + id + gap + 1; }
  else if (st) { ZI.draw(ctx, st, x + h * 0.1 + id / 2 + 1, y + h / 2, id * 0.9); tx = x + h * 0.1 + id + gap + 1; }
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, tx, y + h / 2 + 1);
  if (sm) { const ax = tx + ctx.measureText(txt).width + gap + id * 0.35; ZI.draw(ctx, up ? 'ph-arrow-fat-up' : 'ph-arrow-fat-down', ax, y + h / 2, id * 0.8, '#fff'); ctx.fillStyle = '#fff'; ctx.fillText(tail, ax + id * 0.4 + gap * 0.5, y + h / 2 + 1); }
  return w + 5;
};
// a panel of the generated screens: a flat Link Play slab (no border), its title as a section label (wide caps 13u, tracked 0.2 em,
// 65% white: §1.3) with no kicker underline (§2.1 retired), the right-hand note in the body face
panel = function (x, y, w, h, title, right) {
  const s = S(), u = zaC() ? 1 : zaFrame().u; zaGlass(x, y, w, h, { r: 20 * u, fill: ZA.slab });
  ctx.save(); ctx.textBaseline = 'middle';
  if (title) { const fs = Math.max(12, 14 * u); ctx.font = ZA.fD(fs); ctx.letterSpacing = fs * 0.2 + 'px'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fillText(String(title).toUpperCase(), x + 24 * u, y + 26 * s); }
  if (right) { ctx.font = ZA.fB(Math.max(12, 14 * u)); ctx.letterSpacing = '0px'; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fillText(right, x + w - 24 * u, y + 26 * s); }
  ctx.restore(); ctx.letterSpacing = '0px';
};
avatarTile = function (id, x, y, size, ring) {   // ring: drawn only when asked (an "in use" or side mark); no border by default
  const r = Math.max(5, size * 0.16);
  zaRR(x, y, size, size, r); ctx.fillStyle = ZA.darkA; ctx.fill();
  ctx.save(); zaRR(x + 1.5, y + 1.5, size - 3, size - 3, r); ctx.clip();
  if (!drawAvatar(id, x + 1.5, y + 1.5, size - 3)) {   // still loading: a faint head-and-shoulders outline, not an empty frame
    const cx = x + size / 2; ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = Math.max(1.5, size * 0.04);
    ctx.beginPath(); ctx.arc(cx, y + size * 0.4, size * 0.15, 0, 6.283); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, y + size * 0.95, size * 0.3, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  }
  ctx.restore();
  if (ring) { zaRR(x, y, size, size, r); ctx.lineWidth = ring !== '#fff' ? 3 : 1.6; ctx.strokeStyle = zaMap(ring, ZA_STROKE); ctx.stroke(); }
};
portraitTile = function (id, x, y, sz, ring) {
  const im = portrait(id), r = Math.max(4, sz * 0.16);
  zaRR(x, y, sz, sz, r); ctx.fillStyle = 'rgba(1,22,51,0.55)'; ctx.fill();
  if (ring) { ctx.lineWidth = 1.6; ctx.strokeStyle = zaMap(ring, ZA_STROKE); ctx.stroke(); }
  if (im) ctx.drawImage(im, x + 2, y + 2, sz - 4, sz - 4);
  else zaBallMark(x + sz / 2, y + sz / 2, sz);   // still streaming in
};
// a small Poke Ball pip (HUD party counts): red over white, greyed when that Pokemon has fainted, a cyan ring while it's out
function zaMiniBall(x, y, r, out, cur) {
  ctx.save(); if (out) ctx.globalAlpha *= 0.5;
  ctx.beginPath(); ctx.arc(x, y, r, Math.PI, 0); ctx.fillStyle = out ? '#6b7180' : '#ff4f6d'; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI); ctx.fillStyle = out ? '#9aa0ad' : '#ffffff'; ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.2); ctx.strokeStyle = '#0b1530';
  ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r * 0.32, 0, 6.283); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.stroke();
  if (cur) { ctx.lineWidth = Math.max(1.5, r * 0.25); ctx.strokeStyle = ZA.val; ctx.beginPath(); ctx.arc(x, y, r + 2.5, 0, 6.283); ctx.stroke(); }
  ctx.restore();
}
// a faint Poke Ball outline: a tile whose picture is still loading reads as loading, not as a missing Pokemon
function zaBallMark(cx, cy, sz) {
  const r = sz * 0.26; ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = Math.max(1.5, sz * 0.04);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.28, 0, 6.283); ctx.stroke(); ctx.restore();
}

// ---------- generic vertical menu: dark rounded buttons; the selected one scales up and glows ----------
// compact = a phone held sideways (or any small window): real-pixel layouts, 12px+ text, 40px+ tap targets, no key hints
const zaC = () => VH < 500 || VW < 720;
// counts screen changes: menus replay their entrance animation once per visit (drawMenu, MenuScene.draw)
ZA.sceneN = 0;
// K2: every scene change also drops #view3d's za-hold / za-out at once (SEAMS zaV3Reset): menus draw head-cams straight onto the 3D
// canvas and must never get them blurred or hidden, not even while a transition winds down (visual-endcaps §2.2.2)
// K1.1: ZA.prev is the scene this one was opened from (flow R5: Back goes there); ZA.visitDir says how it was entered (zaExit sets ZA.dir
// just before it calls the next screen: −1 forward, +1 Back, 0 anything else), so zaVisit plays the Back entrance on a Back
{ const set0 = setScene; setScene = function (s) { if (s !== SCENE) ZA.prev = SCENE; ZA.visitDir = ZA.dir || 0; ZA.dir = 0; ZA.sceneN++; ZA.backL = null; zaBusy(null); zaV3Reset(); return set0(s); }; }
ZA.prev = null; ZA.dir = 0; ZA.visitDir = 0;
// A spinning ring as a DOM element, CSS-animated: it keeps turning on the compositor while the page's thread is blocked
// (the GPU compiling the arena's shaders behind the loading screen held every canvas frame for seconds). Shown by the
// loading screen at its bar, hidden on any scene change.
function zaBusy(at) {
  let el = document.getElementById('za-busy');
  if (!at) { if (el) el.style.display = 'none'; return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'za-busy';
    el.style.cssText = 'position:fixed;z-index:5;pointer-events:none;border-radius:50%;box-sizing:border-box;border:3px solid rgba(255,255,255,0.18);border-top-color:#3fd6c6;animation:za-spin 0.8s linear infinite;will-change:transform';   // ZA.cue (§5 O15)
    const st = document.createElement('style'); st.textContent = '@keyframes za-spin{to{transform:rotate(360deg)}}'; document.head.appendChild(st);
    document.body.appendChild(el);
  }
  const sz = Math.round(at.size), k = Math.round(at.x) + ',' + Math.round(at.y) + ',' + sz;
  if (el._k === k && el.style.display === 'block') return;   // K1.1 (ui-code §5.4): styles are written only when they change
  el._k = k; Object.assign(el.style, { display: 'block', left: Math.round(at.x - sz / 2) + 'px', top: Math.round(at.y - sz / 2) + 'px', width: sz + 'px', height: sz + 'px' });
}
const zaTouch = () => !!(window.TOUCH && TOUCH.on);
// The generic vertical menu (VISUAL-PLAN §2.1 option rows, §2.4 states): za_tm's rows. Idle rows are a 10% white slab; the selected one
// is the #fefefe slab with a slanted right end (zaSlabPath) and the lime cursor at its left edge. A row marked primary is the screen's one
// accent bar (zaPrimaryBar). No scale, no glow, no per-frame lerp: the entrance and the cursor pop run on the UI clock (premium A1), and
// the first real input during the entrance finishes it, the cursor included, within 80 ms (zaHurry, premium A2).
// Cycle rows: the row cycles forward, its two carets are their own click targets (-1 / +1); the wheel steps it.
// state.place(i) -> { y, h } lets a screen place each row itself (Setup's 64u pitch and its FIGHT! bar).
const _zaMenuT = new WeakMap();   // menu state -> { n: visit, born: entrance clock, cs / ct: the selection the cursor last popped at }
drawMenu = function (items, state, x, y, w, rowH = 54) {
  const C = zaC(), u = C ? 0.62 : zaFrame().u, sel = state.sel, now = zaUiNow(), x0 = x - w / 2;
  let rh = (rowH - 8) * u, pitch = rowH * u, vis = items.length, off = 0;   // in u (§1.6): rowH 64 is the 56u option row at a 64u pitch
  if (C) {   // fixed finger-sized rows; scroll when they don't fit
    const room = VH - y - (state.bottom ?? 54); pitch = Math.max(38, Math.min(46, room / items.length)); rh = pitch - 4;
    vis = Math.max(1, Math.min(items.length, Math.floor(room / pitch + 0.15)));
  } else if (!state.place) {   // K1.1 (ui-code #5): desktop scrolls too, rather than running rows past the content box's foot (y 720)
    const bottom = state.maxY ?? zaFrame().Y(720); vis = Math.max(1, Math.min(items.length, Math.floor((bottom - y + (pitch - rh)) / pitch)));
  }
  if (vis < items.length) {
    state.off = clamp(state.off | 0, 0, items.length - vis);
    if (sel < state.off) state.off = sel; if (sel >= state.off + vis) state.off = sel - vis + 1; off = state.off;
  } else state.off = 0;
  // the rows slide in once per visit to a screen (setScene bumps ZA.sceneN); a slow frame must never restart it, or a
  // stuttering page (shaders compiling, a weak GPU) keeps every row at alpha 0 and the menu vanishes. The clocks live off the
  // state object: Setup saves its state to localStorage, and a timestamp from another page load would hide the cursor
  let mt = _zaMenuT.get(state);
  if (!mt || mt.n !== ZA.sceneN) _zaMenuT.set(state, mt = { n: ZA.sceneN, born: now, _born: now, _hurry: 0, cs: sel, ct: now });
  if (mt.cs !== sel) { mt.cs = sel; mt.ct = now; }   // the cursor pops where the selection lands
  const hk = zaHurry(mt);   // premium A2: 0 untouched; 0 → 1 over the 80 ms after the first input of the entrance
  state.geo = { x0, w, y0: y, pitch, rh, off, vis };
  zaPressTick(state);
  const wheelAll = d => { if (items.length > vis) state.off = clamp((state.off | 0) + Math.sign(d), 0, items.length - vis); };
  // the wheel (rule R4): one step per 90 ms by its sign only; never on a toggle; a meter rises on wheel up; a list of values steps on to
  // the next on wheel down; rows with nothing to step scroll the list
  const wheelOn = (it, d) => {
    const k = zaRowKind(it); if (k === 'toggle' || k === 'dis' || !it.cycle) return wheelAll(d);
    if (now - (state._whT || 0) < 90) return; state._whT = now; it.cycle(k === 'meter' ? -Math.sign(d) : Math.sign(d)); uiBlip(700, 0.03);
  };
  const bump = zaBumpOff(state, u);   // a held repeat stopped at an end
  let cur = null;
  items.forEach((it, i) => {
    if (i < off || i >= off + vis) return;
    const pl = state.place && state.place(i), yy = pl ? pl.y : y + (i - off) * pitch, h = pl ? pl.h : rh, on = i === sel, kind = zaRowKind(it);
    const T = now - mt.born - (i - off) * 40, a = Math.max(hk, ZA.calm ? ZA.c01(T / 120) : ZA.ease(T / 240)), dx = ZA.calm ? 0 : (1 - a) * -32 * u;   // §1.7 row entrance
    if (kind === 'dis') hot(x0 + dx, yy, w, h, { dis: true, click: () => zaSfx('deny'), wheel: d => wheelAll(d) });   // blocks, never focuses (R2)
    else hot(x0 + dx, yy, w, h, { hover: () => state.sel = i, click: () => { state.sel = i;
      if (it.act) { if (it.primary) zaPress(state, it.act); else { zaOkSfx(it); it.act(); } }
      else if (it.cycle) { it.cycle(1); uiBlip(700, 0.03); } }, wheel: d => wheelOn(it, d) });
    const by = on ? bump : 0;
    ctx.save(); ctx.globalAlpha *= a; ctx.translate(dx, by);
    const geo = it.primary ? (zaPrimaryBar(x0, yy, w, h, it.label, { u, flash: ZA.c01(1 - (zaUiNow() - (state._press || -1e9)) / 160) }), {}) : zaRow(x0, yy, w, h, it, on, u);
    ctx.restore();
    if (geo.l && it.cycle && a > 0.98) {   // registered after the row, so resolveHot's reverse scan gives them the click; once the row has landed (R8)
      hot(geo.l[0], yy, geo.l[1], h, { hover: () => state.sel = i, click: () => { state.sel = i; it.cycle(-1); uiBlip(700, 0.03); }, wheel: d => wheelOn(it, d) });
      hot(geo.r[0], yy, geo.r[1], h, { hover: () => state.sel = i, click: () => { state.sel = i; it.cycle(1); uiBlip(700, 0.03); }, wheel: d => wheelOn(it, d) });
    }
    if (on) { cur = { x: x0 + 10 * u + dx, y: yy + h / 2 + by, a }; ZA.descNow = it.desc || ZA_DESC[it.label] || ''; }
  });
  if (!C && vis < items.length) {   // ▲▼ cues at the column's right edge while rows are out of view
    const last = y + (vis - 1) * pitch + rh;
    zaCues(x0 + w - 24 * u, y - 10 * u, last + 10 * u, off > 0, off + vis < items.length, u);
  }
  if (cur) {   // §1.7: arrives 180 ms easeOutBack at +360 ms, fading in; on a move it pops 140 ms from 0.85 and travels 6u, at full alpha
    // (it never blinks out between rows, however fast the key repeat); idle bob 3u at 1.2 s. Reduced motion: a 120 ms fade on arrival only.
    // An input during the entrance brings it in at once: its arrival is never behind the hurry (A2: focus visible within 80 ms)
    const arrive = mt.ct <= mt.born + 360, t0 = arrive ? mt.born + (ZA.calm ? 0 : 360) : mt.ct, k = Math.max(arrive ? hk : 0, (now - t0) / (ZA.calm ? 120 : arrive ? 180 : 140));
    const p = ZA.calm ? 1 : ZA.eBack(k), bob = ZA.calm ? 0 : 3 * u * ZA.breathe(now / 1000, 1.2), cs = 40 * u * (0.85 + 0.15 * p);
    const a = cur.a * (arrive ? ZA.c01(ZA.calm ? k : k * 2) : 1), dx = ZA.calm ? 0 : 6 * u * (1 - ZA.ease(k));
    zaCursor(Math.max(cs * 0.64 + 2, cur.x - bob - dx), cur.y, 'right', cs, a);   // never past the screen's left edge
  }
  if (C && items.length > vis) {   // slim scroll rail
    const th = vis * pitch - 4, kh = Math.max(16, th * vis / items.length);
    zaRR(x0 + w + 4, y, 3, th, 1.5); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
    zaRR(x0 + w + 4, y + (th - kh) * off / (items.length - vis), 3, kh, 1.5); ctx.fillStyle = ZA.cue; ctx.fill();
  }
};
function ctxW(s, fs) { ctx.font = ZA.fB(fs); ctx.letterSpacing = '0px'; return ctx.measureText(zaPk(s)).width; }   // width in the face text() draws with

// ==== KIT (VISUAL-PLAN K1) ====
// The shared look every screen builds on (docs/ui/VISUAL-PLAN.md §1-§2, visual-front §2, prebattle §2-§3d, builder §2.3).
// Sizes are in u (zaFrame); positions in the 1536×864 design frame go through F.X / F.Y.

// the design frame: u = min(VW / 1536, VH / 864), the frame centred (letterboxed). F.X(v), F.Y(v) map frame px to the screen
function zaFrame() { const u = Math.min(VW / 1536, VH / 864), ox = (VW - 1536 * u) / 2, oy = (VH - 864 * u) / 2; return { u, X: v => ox + v * u, Y: v => oy + v * u }; }

// The edges the chrome hangs from (§1.1: header glyph (64, 55) and text from 96; description on 754 with hairlines 96 to 1440; prompts
// and Back on 830, Back's right edge 1488, its lime bar from 1508 to the screen edge; the prompt slot ending at 1318). A screen still laid
// out against the window with S() gets them from the window's edges in u, so a window that isn't 16:9 can't push the chrome into its
// content; a screen rebuilt on the design frame sets zaFramed: true on its scene object and gets the frame's. At 16:9 they are the same.
function zaEdges() {
  const F = zaFrame(), u = F.u;
  if (typeof SCENE !== 'undefined' && SCENE && SCENE.zaFramed) return { u, F, framed: true, L: F.X(0), R: F.X(1536), T: F.Y(0), B: F.Y(864) };
  return { u, F, framed: false, L: 0, R: VW, T: 0, B: VH };
}
// the prompt slot's right edge: 170u left of Back's right edge, or 24u clear of a long Back label (its left edge from the last frame)
function zaSlotR(E) { return Math.min(E.R - 218 * E.u, ZA.backL == null ? Infinity : ZA.backL - 24 * E.u); }
// "Pokémon", with the é, in every display string (§2.6). The kit's text paths run their strings through this; data and ZA_DESC
// lookups keep the plain spelling
function zaPk(s) { return typeof s === 'string' && (s.includes('okemon') || s.includes('OKEMON')) ? s.replace(/Pokemon/g, 'Pok\u00E9mon').replace(/POKEMON/g, 'POK\u00C9MON') : s; }

// Z-A's cursor, the lime chevron (za_tm, za_za-clubmenu). (x, y) = its tip; s = its long side (40u on rows, 45u above cards);
// dir 'right' at a row's left edge, 'down' above a card or tile
function zaCursor(x, y, dir, s, a = 1) {
  if (a <= 0 || s <= 0) return;
  const th = zaThrustK() * 0.2 * s;   // a confirm thrusts it along its point (premium D2), over §2.5's 0.97 press dip
  if (th) { if (dir === 'right') x += th; else if (dir === 'left') x -= th; else if (dir === 'up') y -= th; else y += th; }
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y); ctx.rotate({ right: -Math.PI / 2, left: Math.PI / 2, up: Math.PI }[dir] || 0);
  const w = s / 2, h = s * 0.64, t = s * 0.2;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-w, -h); ctx.lineTo(-w + t, -h); ctx.lineTo(0, -h * 0.42); ctx.lineTo(w - t, -h); ctx.lineTo(w, -h); ctx.closePath();
  ctx.fillStyle = ZA.lime; ctx.fill(); ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1, s * 0.03); ctx.strokeStyle = 'rgba(3,24,58,0.45)'; ctx.stroke();
  ctx.restore();
}

// the selected row's shape (za_tm): grows 8u to the left, slanted right end at +12u (top) and +24u (bottom), r 8u on the left corners.
// Phones keep half the overhang: their columns sit 14px apart
function zaSlabPath(x, y, w, h, u) {
  const P = ZA.px, y1 = P(y + h); y = P(y); h = y1 - y;   // crisp at rest (C1): the flat edges on device pixels
  const L = P(x - 8 * u), r = 8 * u, k = zaC() ? 0.5 : 1;
  ctx.beginPath(); ctx.moveTo(L + r, y); ctx.lineTo(x + w + 12 * u * k, y); ctx.lineTo(x + w + 24 * u * k, y + h); ctx.lineTo(L + r, y + h);
  ctx.arcTo(L, y + h, L, y + h - r, r); ctx.lineTo(L, y + r); ctx.arcTo(L, y, L + r, y, r); ctx.closePath();
}

// Measure once (K1.1, ui-code #17, rule R5): a width per (string, font, tracking), cleared at 4000 entries and when a web font arrives
// (ZA.fontGen), so a fallback face's widths never stick. ctx.font is left as it was
const _zaWC = new Map(); let _zaWGen = -1;
function zaW(s, font, track) {
  if (_zaWGen !== ZA.fontGen || _zaWC.size > 4000) { _zaWC.clear(); _zaWGen = ZA.fontGen; }
  const tr = track || '0px', k = font + '\u0001' + tr + '\u0001' + s; let w = _zaWC.get(k);
  if (w === undefined) { const f0 = ctx.font, t0 = ctx.letterSpacing; ctx.font = font; ctx.letterSpacing = tr; w = ctx.measureText(s).width; ctx.font = f0; ctx.letterSpacing = t0; _zaWC.set(k, w); }
  return w;
}
// ellipsize s to maxW in the current ctx.font (never shrink type to fit: builder §2.2); a binary search through the width cache
function zaFit(s, maxW) {
  s = String(s ?? ''); if (maxW <= 0) return '';
  const f = ctx.font, tr = ctx.letterSpacing; if (zaW(s, f, tr) <= maxW) return s;
  let lo = 1, hi = s.length - 1;   // the longest prefix that still fits with its ellipsis (at least one letter)
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (zaW(s.slice(0, mid) + '\u2026', f, tr) <= maxW) lo = mid; else hi = mid - 1; }
  return s.slice(0, lo).trimEnd() + '\u2026';
}

// The row kinds (K1.1; prebattle §3d, builder §2.3, menus §6d, endcaps §3d.5): it.kind, or read from the row itself until each screen's
// package names it: an On/Off row that cycles is a toggle; a 0-10 volume row is a meter; a row carrying it.keys shows key caps.
//   value (cycle / open / plain)  the value right-aligned, with its carets or the opening caret
//   toggle  zaToggle at the right end, no carets; Enter, a click, ← or → flip it; the wheel never does (R4)
//   meter   zaMeter between the carets (10 segments)
//   keys    it.keys: glyph names, right-aligned caps (Controls)
//   armed   coral slab, the label becomes it.ask (a question), a confirm glyph and "Yes" at the right end, two ±3u shakes from it.armT
//   dis     5% white, label at 40%, no focus (drawMenu blocks its rect with the deny sound)
//   dim     a row that doesn't apply right now: 55% unless focused
function zaRowKind(it) {
  if (!it) return '';
  if (it.kind) return it.kind;
  if (it.dis) return 'dis';
  if (it.keys) return 'keys';
  if (it.cycle && (it.value === 'On' || it.value === 'Off')) return 'toggle';
  if (it.cycle && /volume|sound effects/i.test(it.label || '') && /^(10|\d)$/.test(String(it.value))) return 'meter';
  return '';
}
const _zaTg = new Map();   // toggle label -> { k, t }: the knob eases toward on over 160 ms
function zaToggleK(key, on) {
  const now = zaUiNow(); let s = _zaTg.get(key); if (!s) _zaTg.set(key, s = { k: on ? 1 : 0, t: now });
  const dt = Math.min(0.1, (now - s.t) / 1000); s.t = now; s.k = ZA.calm ? (on ? 1 : 0) : ZA.c01(s.k + (on ? 1 : -1) * dt / 0.16); return s.k;
}
// one option row (prebattle §3d.2, builder §2.3): label in the body face 24u at +28u; the value right-aligned 20u from the end.
// it.cycle: caret glyphs either side of the value; it.open: a caret after it (a picker row). Returns { l: [x, w], r: [x, w] } for the
// carets' click targets and vx, the value's left edge. Selected: the white slab, ink label, teal value. Kinds: zaRowKind above
function zaRow(x, y, w, h, it, on, u) {
  const geo = {}, kind = zaRowKind(it);
  { const P = ZA.px, x1 = P(x + w), y1 = P(y + h); x = P(x); y = P(y); w = x1 - x; h = y1 - y; }   // crisp at rest (premium C1)
  if (kind === 'armed') {
    const ag = zaUiNow() - (it.armT || -1e9), sh = ZA.calm || ag > 160 ? 0 : Math.sin(ag / 160 * 4 * Math.PI) * 3 * u * zaShakeK();
    ctx.save(); ctx.translate(sh, 0); zaSlabPath(x, y, w, h, u); ctx.fillStyle = ZA.foe; ctx.fill();
    const cy = y + h / 2, fs = Math.min(24 * u, h * 0.5), gl = INPUT.usingPad ? 'xbox_a' : 'key_enter', gh = 28 * u;
    ctx.font = ZA.fB(fs); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right'; ctx.fillStyle = '#fff';
    const yw = zaW('Yes', ctx.font), rx = x + w - 20 * u; ctx.fillText('Yes', rx, cy + u);
    const gx = rx - yw - 8 * u - iconW(gl, gh); icon(gl, gx, cy, gh, 'left'); ctx.font = ZA.fB(fs);
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.fillText(zaFit(zaPk(it.ask || it.label), gx - 24 * u - (x + 28 * u)), x + 28 * u, cy + u);
    ctx.restore(); ctx.letterSpacing = '0px'; geo.vx = x + w; return geo;
  }
  const dis = kind === 'dis', dim = kind === 'dim' && !on;
  if (dim) { ctx.save(); ctx.globalAlpha *= 0.55; }
  if (on && !dis) { zaSlabPath(x, y, w, h, u); ctx.fillStyle = ZA.rowOn; ctx.fill(); }
  else { zaRR(x, y, w, h, 8 * u); ctx.fillStyle = dis ? ZA.dis : ZA.row; ctx.fill(); }
  const onW = on && !dis, cy = y + h / 2, lab = dis ? 'rgba(255,255,255,0.4)' : onW ? ZA.inkL : '#fff', val = dis ? 'rgba(255,255,255,0.35)' : onW ? ZA.inkT : ZA.val, car = onW ? ZA.inkL : 'rgba(255,255,255,0.7)';
  const fs = Math.min(24 * u, h * 0.5), lx = x + 28 * u, rx = x + w - 20 * u, cw = 18 * u, v = it.value === undefined || it.value === null ? '' : zaPk(String(it.value));
  ctx.save(); ctx.font = ZA.fB(fs); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle';
  let vx = rx; const vmax = Math.max((w - 48 * u) * 0.62, w - 72 * u - zaW(zaPk(it.label), ctx.font));   // a short label lends the value its room
  if (kind === 'toggle') {
    const tx = x + w - 76 * u; zaToggle(tx, cy - 14 * u, zaToggleK(it.label, it.on ?? it.value === 'On'), onW, u); vx = tx;
  } else if (kind === 'meter') {
    const n = clamp(Math.round(+(it.n ?? it.value) || 0), 0, 10), mw = zaMeter(rx - 38 * u, cy, n, onW, u), ml = rx - 38 * u - mw;
    ZI.draw(ctx, 'ph-caret-right', rx - cw / 2, cy, cw, car); ZI.draw(ctx, 'ph-caret-left', ml - 20 * u, cy, cw, car);
    geo.l = [ml - 20 * u - cw / 2 - 10 * u, cw + 20 * u]; geo.r = [rx - cw - 10 * u, cw + 30 * u]; vx = ml - 20 * u - cw / 2;
  } else if (kind === 'keys') {
    const gh = 28 * u; let kx = rx;
    for (let k = it.keys.length - 1; k >= 0; k--) { const g = it.keys[k], gw = iconW(g, gh); kx -= gw; icon(g, kx, cy, gh, 'left'); kx -= 6 * u; }
    ctx.font = ZA.fB(fs); vx = kx;
  } else if (it.cycle) {
    ctx.textAlign = 'right'; const vt = zaFit(v, vmax - 2 * cw - 20 * u), vw = ctx.measureText(vt).width;
    ZI.draw(ctx, 'ph-caret-right', rx - cw / 2, cy, cw, car);
    ctx.fillStyle = val; ctx.fillText(vt, rx - cw - 10 * u, cy + u);
    ZI.draw(ctx, 'ph-caret-left', rx - cw * 1.5 - 20 * u - vw, cy, cw, car);
    geo.l = [rx - 2 * cw - 30 * u - vw, cw + 20 * u]; geo.r = [rx - cw - 10 * u, cw + 30 * u]; vx = rx - 2 * cw - 20 * u - vw;
  } else if (it.open) {
    ZI.draw(ctx, 'ph-caret-right', rx - 9 * u, cy, cw, car); vx = rx - cw;
    if (v) { ctx.textAlign = 'right'; const vt = zaFit(v, vmax - 28 * u); ctx.fillStyle = val; ctx.fillText(vt, rx - 28 * u, cy + u); vx = rx - 28 * u - ctx.measureText(vt).width; }
  } else if (v) { ctx.textAlign = 'right'; const vt = zaFit(v, vmax); ctx.fillStyle = val; ctx.fillText(vt, rx, cy + u); vx = rx - ctx.measureText(vt).width; }
  ctx.textAlign = 'left'; ctx.fillStyle = lab; ctx.fillText(zaFit(zaPk(it.label), vx - 16 * u - lx), lx, cy + u);
  ctx.restore(); ctx.letterSpacing = '0px';
  if (dim) ctx.restore();
  geo.vx = vx; return geo;
}

// the screen's one primary action (za_za-clubmenu.jpg "Check News"): flat accent, r 4u, the confirm glyph, a divider, the label in
// the wide caps in ink. No glow, no scale. o.flash 0..1: the press flash (§1.7: 160 ms, the action fires at +110 ms)
function zaPrimaryBar(x, y, w, h, label, o = {}) {
  { const P = ZA.px, x1 = P(x + w), y1 = P(y + h); x = P(x); y = P(y); w = x1 - x; h = y1 - y; }   // crisp at rest (premium C1)
  const u = o.u || zaFrame().u, gl = o.glyph || (INPUT.usingPad ? 'xbox_a' : 'key_enter'), cy = y + h / 2, gh = Math.min(34 * u, h * 0.56);
  zaRR(x, y, w, h, 4 * u); ctx.fillStyle = ZA.accent; ctx.fill();
  if (o.flash > 0 && zaFlashK()) { ctx.save(); ctx.globalAlpha *= 0.9 * o.flash * zaFlashK(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore(); }   // Screen flashes: Off drops it
  // the confirm glyph presses like a key cap for the 110 ms between the press and the act (premium D2): the flash's first 110 of 160 ms
  icon(gl, x + 24 * u, cy, gh, 'left', o.pressed ?? o.flash > 0.31);
  const dx = x + 24 * u + iconW(gl, gh) + 18 * u; ctx.fillStyle = 'rgba(6,32,57,0.3)'; ctx.fillRect(dx, y + h * 0.22, 1.5 * u, h * 0.56);
  const fs = Math.min(34 * u, h * 0.42);
  ctx.save(); ctx.font = ZA.fD(fs); ctx.letterSpacing = fs * 0.08 + 'px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = ZA.ink;
  ctx.fillText(zaFit(String(label).toUpperCase(), x + w - dx - 32 * u), (dx + x + w) / 2, cy + 1.5 * u); ctx.restore(); ctx.letterSpacing = '0px';
}

// the description line (za_za-clubmenu.jpg): s centred at (cx, y) in the body face 26u, hairlines from the content edges x0 / x1 to 17u
// from the text. s may be [text, note]: the note follows in gold ("Not active in PokeArena yet."). Too wide: 22u, then 20u, then an
// ellipsis. a = alpha; grow 0..1 draws the hairlines outward from the text (the entrance). The text is a value (premium D1): a new one
// fades in over 120 ms with a 6u rise and the old one goes at once; a change during that fade carries on from where it was, so a fast
// scroll never blanks the line. Hairlines and the text's anchor sit on device pixels (C1)
const _zaDescS = new Map();   // the line's y -> { s, t0, a0 }
function zaDesc(s, cx, y, x0, x1, u, a = 1, grow = 1) {
  let note = ''; if (Array.isArray(s)) [s, note] = s;
  if (!s || a <= 0) return;
  s = zaPk(s); note = zaPk(note);
  const now = zaUiNow(), key = Math.round(y), full = s + '\u0001' + note, at = D => D.a0 + (1 - D.a0) * ZA.ease((now - D.t0) / 120);
  let D = _zaDescS.get(key);
  if (!D) _zaDescS.set(key, D = { s: full, t0: -1e9, a0: 1 });
  else if (D.s !== full) { const c = at(D); D.s = full; D.a0 = c < 0.999 ? c : 0; D.t0 = now; }
  const fk = at(D), rise = ZA.calm ? 0 : (1 - fk) * 6 * u;
  ctx.save(); ctx.globalAlpha *= a; ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const g = 17 * u, maxW = x1 - x0 - 2 * (g + 80 * u); let fs = 26 * u, t = String(s), tw = 0, nw = 0;
  const meas = () => { ctx.font = ZA.fB(fs); tw = ctx.measureText(t).width; nw = note ? ctx.measureText(' ' + note).width : 0; return tw + nw; };
  for (const f of [26, 22, 20]) { fs = f * u; if (meas() <= maxW) break; }
  if (tw + nw > maxW) { t = zaFit(t, maxW - nw); meas(); }
  const tot = tw + nw, l = cx - tot / 2 - g, r = cx + tot / 2 + g;
  ctx.fillStyle = ZA.hair;
  if (l > x0) zaHLine(l - (l - x0) * grow, y - u, (l - x0) * grow, 2 * u);
  if (x1 > r) zaHLine(r, y - u, (x1 - r) * grow, 2 * u);
  const tx = ZA.px(cx - tot / 2), ty = ZA.px(y + u) + rise;
  ctx.globalAlpha *= fk;
  ctx.fillStyle = '#fff'; ctx.fillText(t, tx, ty);
  if (note) { ctx.fillStyle = ZA.gold; ctx.fillText(' ' + note, tx + tw, ty); }
  ctx.restore();
}

// glyph + verb prompts (VISUAL-PLAN §2.1, tells R11), right-aligned so the last ends at rx (zaSlotR(zaEdges()): 170u left of Back's right
// edge), centred on y (zaEdges().B − 34u). Never closer than 24u to a long Back label. pairs: [[['key_q', 'key_e'], 'Opponent', onClick?],
// ...], at most 4. With a click handler the pair is a target and underlines on hover.
function zaPrompts(pairs, rx, y, u) {
  if (ZA.backL != null) rx = Math.min(rx, ZA.backL - 24 * u);
  ctx.save(); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  let x = rx;
  for (let i = pairs.length - 1; i >= 0; i--) {
    const [gl, verb, fn] = pairs[i], gh = 28 * u, gws = gl.map(g => iconW(g, gh)), gw = gws.reduce((a, b) => a + b, 0) + (gl.length - 1) * 4 * u, xr = x;
    ctx.font = ZA.fB(22 * u); x -= ctx.measureText(verb).width;
    const hov = !!fn && overRect(x - 8 * u - gw, y - 20 * u, xr - x + 8 * u + gw, 40 * u);
    ctx.fillStyle = hov ? '#fff' : 'rgba(255,255,255,0.85)'; ctx.fillText(verb, x, y + u); if (hov) ctx.fillRect(x, y + 13 * u, xr - x, 2 * u);
    x -= 8 * u + gw; let gx = x; gl.forEach((g, k) => { icon(g, gx, y, gh, 'left'); gx += gws[k] + 4 * u; });
    if (fn) hot(x - 4 * u, y - 20 * u, xr - x + 8 * u, 40 * u, { click: fn });
    x -= 28 * u;
  }
  ctx.restore();
}

// ==== KIT K1.1: components (docs/improve/PLAN.md UI-6; VISUAL-PLAN §3.2 K1.1; premium-game-ui A1-A3, C1-C2, D1-D3) ====

// ---- one UI clock (premium A1). ms that advance by the frame's gap, never more than 50 ms (the sim's clamp), so a shader stall pauses an
// entrance instead of skipping it. It ticks once a frame at the top of INPUT.poll (SEAMS), from core's frame time stamp, so a frame
// stepped by hand advances it exactly as a real one does. ?uislow=N runs UI time N times slower; ZA.frozen + ZA.step(ms) for a harness
ZA.slow = +new URLSearchParams(location.search).get('uislow') || 1;
ZA._t = 0; ZA._w = NaN; ZA._dt = 1 / 60; ZA.frozen = false;
ZA.tick = () => {
  const w = typeof lastT === 'number' ? lastT : performance.now(), g = Number.isNaN(ZA._w) ? 1000 / 60 : Math.min(50, Math.max(0, w - ZA._w)); ZA._w = w;
  if (!ZA.frozen) { ZA._t += g / ZA.slow; ZA._dt = g / 1000 / ZA.slow; }
};
ZA.now = () => ZA._t;
ZA.step = ms => { ZA._t += ms; ZA._dt = ms / 1000; };
const zaUiNow = () => ZA._t;
const zaDt = () => ZA._dt;   // this frame's clamped dt in s (builder §2.3 passed a state; the clock is one, so it needs none)
// crisp at rest (premium C1): a coordinate snapped to the device pixel grid; a line or stroke width to whole device pixels (never under
// one). Static geometry snaps; motion runs through ctx.translate, which stays sub-pixel, so an entrance is smooth and its rest is crisp
ZA.px = v => Math.round(v * DPR) / DPR;
ZA.lw = w => Math.max(1, Math.round(w * DPR)) / DPR;
// a horizontal hairline or bar, h tall, its top at y: whole device rows (a 2u hairline at DPR 1.25 is 3 solid rows, not 2 solid and 2 half)
function zaHLine(x, y, w, h) { const y0 = ZA.px(y), h0 = ZA.lw(h); ctx.fillRect(x, y0, w, h0); }
// an exponential follower (τ s) that settles: within eps of its target it lands on it (C1: 0.25 device px by default), so a resting slab,
// bar or knob stops moving instead of creeping by hundredths of a pixel and shimmering
ZA.fol = (v, want, tau, dt = zaDt(), eps = 0.25 / DPR) => { if (v == null || ZA.calm || !(tau > 0)) return want; const n = v + (want - v) * (1 - Math.exp(-dt / tau)); return Math.abs(want - n) < eps ? want : n; };
// re-bake when fonts arrive (premium C2): caches keyed on ZA.fontGen (zaW, zaHollowText, zaTextB, the logo's metrics, the icon,
// wrap and tab-label caches) start over when a web font finishes loading. 'loadingdone' fires per batch; document.fonts.ready
// covers a batch that finished before this listener was added
ZA.fontGen = 0;
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { ZA.fontGen++; });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { ZA.fontGen++; });

// ---- colour
const zaHex = s => { s = String(s); if (s[0] !== '#') return [255, 255, 255]; if (s.length === 4) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]; return [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)); };
const _zaMixC = new Map();
const zaMix = (a, b, t) => { const k = a + b + t; let r = _zaMixC.get(k); if (r) return r; if (_zaMixC.size > 512) _zaMixC.clear(); const A = zaHex(a), Bc = zaHex(b); r = `rgb(${A.map((v, i) => Math.round(v + (Bc[i] - v) * t)).join(',')})`; _zaMixC.set(k, r); return r; };
// type colours as Z-A's palette shows them: TYPE_COLOR pulled 22% toward #182034 (Grass #7AC74C -> #63a146; sampled #5a9a4e-#608e4e)
const _zaDeep = {};
const zaTypeDeep = t => { const k = zaTypeKey(t) || 'normal'; return _zaDeep[k] ??= zaMix(TYPE_COLOR[k[0].toUpperCase() + k.slice(1)], '#182034', 0.22); };
const zaHpCol = fr => fr > 0.5 ? ZA.hpG : fr > 0.2 ? ZA.hpY : ZA.hpR;
// cover-fit an image into a rect
function zaCover(im, x, y, w, h) { if (!im || !im.naturalWidth) return false; const k = Math.max(w / im.naturalWidth, h / im.naturalHeight); ctx.drawImage(im, x + (w - im.naturalWidth * k) / 2, y + (h - im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k); return true; }
// portrait.ts tint() in 2D: Z-A's portrait pastel, pulled toward the type (the stand-in while a 3D model loads)
function zaPastel(x, y, w, h, type, r) {   // the gradient is vertical, so it is cached per (type, y, h)
  const tc = TYPE_COLOR[type] || TYPE_COLOR[zaTypeKey(type) ? type[0].toUpperCase() + type.slice(1).toLowerCase() : ''] || '#a8a878';
  const g = zaGrad('pa' + tc + Math.round(y) + 'x' + Math.round(h), () => { const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, zaMix(ZA.pastT, tc, 0.16)); g.addColorStop(1, zaMix(ZA.pastB, tc, 0.3)); return g; });
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r || 0); ctx.fillStyle = g; ctx.fill();
}
// a portrait baked once as a white silhouette (the active party slot) or grey (fainted), at px device pixels; an LRU of 256
const _zaSil = new Map();
function zaPortraitAs(im, mode, px = 96) {
  if (!im || !im.naturalWidth) return null; px = Math.max(16, Math.ceil(px / 16) * 16);
  const k = im.src + '|' + mode + '|' + px; let c = _zaSil.get(k);
  if (c) { _zaSil.delete(k); _zaSil.set(k, c); return c; }
  if (_zaSil.size >= 256) _zaSil.delete(_zaSil.keys().next().value);
  c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d');
  if (mode === 'grey') g.filter = 'grayscale(1) brightness(0.8)';
  g.drawImage(im, 0, 0, px, px); g.filter = 'none';
  if (mode === 'white') { g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, px, px); }
  _zaSil.set(k, c); return c;
}

// ---- visits and exits (VISUAL-PLAN §2.5; premium A2). zaVisit(st) gives a screen its per-visit clock: E(delay, dur) is an entrance
// curve 0..1 (the Back entrance when the visit came by Back: 180 ms, no stagger; a 120 ms fade under reduced motion), and the first real
// input during the entrance (ZA.lastIn: a nav, confirm, back, click or wheel, never hover) finishes what is left of it in 80 ms (zaHurry).
// zaMenuGo(st, fn, dir) starts the exit (dir −1 forward, +1 Back); zaExit(st, u), inside the screen's save(), plays it and calls fn()
function zaVisit(st) {
  const now = zaUiNow();
  if (st._n !== ZA.sceneN) { st._n = ZA.sceneN; st._born = now; st.leave = null; st._back = ZA.visitDir > 0; st._hurry = 0; }
  const T = (now - st._born) / 1000, back = st._back, k = zaHurry(st);
  const E = (d, dur) => Math.max(k, ZA.calm ? ZA.c01((T - d) / 0.12) : ZA.ease((T - (back ? 0 : d)) / (back ? 0.18 : dur)));
  return { now, T, E, back, k };
}
function zaHurry(st) {
  const now = zaUiNow(), lastIn = typeof ZA.lastIn === 'number' ? ZA.lastIn : -1e9;
  if (!st._hurry && lastIn > (st._born ?? 1e18) && now - st._born < 600) st._hurry = lastIn;
  return st._hurry ? ZA.c01((now - st._hurry) / 80) : 0;
}
function zaMenuGo(st, fn, dir) { if (st.leave) return; zaSfx(dir < 0 ? 'confirm' : 'back'); st.leave = { t0: zaUiNow(), fn, dir }; }
function zaExit(st, u) {
  if (!st.leave) return false;
  const e = zaUiNow() - st.leave.t0, L = ZA.calm ? ZA.c01(e / 120) : ZA.eIn((e - 40) / 160);
  if (L >= 1) { const lv = st.leave; st.leave = null; ZA.dir = lv.dir; lv.fn(); return true; }
  ctx.globalAlpha *= 1 - L; if (!ZA.calm) ctx.translate(st.leave.dir * 32 * (u || zaFrame().u) * L, 0); return false;
}
// an anti-diagonal wave (premium D3): item i of a cols × rows grid starts step ms after the one before along the diagonal, never later
// than budget ms. Returns its delay in s
function zaStagger(i, cols = 1, rows = 1, step = 30, budget = 240) {
  const c = i % cols, r = Math.floor(i / cols), n = Math.max(1, cols + rows - 2), d = (c + r) * step;
  return Math.min(budget, n * step > budget ? (c + r) / n * budget : d) / 1000;
}

// ---- runMenu (premium A3, ui-code #9): a fresh press wraps at an end; a held repeat that reaches one stops there with one bump (a 4u
// nudge, the move sound low and soft). Disabled rows are skipped. Primary and forward rows go through zaPress: the bar flashes and the
// act fires 110 ms later; confirms are ignored while one is pending
function zaBump(st, d) { if (st._bumped) return; st._bumped = true; st._bump = { t: zaUiNow(), d }; zaSfx('move', 1, { rate: 0.8, vol: 0.2 }); }
// the bump's offset this frame (4u toward the end it hit and back, 120 ms, sine): drawMenu, zaSecList and the Credits list move the selected
// slab and the cursor by it
function zaBumpOff(st, u) { const b = st && st._bump, e = b ? zaUiNow() - b.t : 1e9; return e >= 0 && e < 120 && !ZA.calm ? Math.sin(Math.PI * e / 120) * 4 * u * b.d : 0; }
// Hover as a crossfade (premium D1, O27): in over 60 ms, out over 160 ms, so the row under the pointer answers at once and a sweep of the
// mouse leaves a short trail behind it, rather than §2.4's 120 ms both ways. zaHovK(x, y, on) keeps one 0..1 per element (keyed on where
// it is drawn, in its own coordinates, so an entrance's translate doesn't change it); zaHovFill(k, a) lays the hover tone (a 9% white,
// row 10% -> 18%) over the path just filled
const _zaHv = new Map();
function zaHovK(x, y, on) {
  const key = Math.round(x) + '|' + Math.round(y), now = zaUiNow(); let s = _zaHv.get(key);
  if (!s) { if (!on) return 0; if (_zaHv.size >= 256) _zaHv.delete(_zaHv.keys().next().value); _zaHv.set(key, s = { k: 0, t: now - 1000 / 60 }); }
  const dt = Math.min(0.1, Math.max(0, (now - s.t) / 1000)); s.t = now;
  s.k = ZA.calm ? (on ? 1 : 0) : ZA.c01(s.k + (on ? dt / 0.06 : -dt / 0.16));
  if (s.k <= 0) _zaHv.delete(key);
  return s.k;
}
function zaHovFill(k, a = 0.09) { if (!(k > 0)) return; ctx.save(); ctx.globalAlpha *= k; ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fill(); ctx.restore(); }
// Pressed states (premium D2, O30). The confirm's thrust: 0..1 over 60 ms out (easeOutCubic) and 120 ms back from ZA.okT (a confirm key,
// button or click: SEAMS), which zaCursor turns into a push of 0.2 of its size (8u on a row's 40u chevron) along the way it points.
// Back's grow: 0..1 out over 50 ms (easeOutCubic) and back over 70 ms (easeInCubic) from ZA.backT, the frame of Back's sound
function zaThrustK() { const e = zaUiNow() - (ZA.okT ?? -1e9); return ZA.calm || e < 0 || e >= 180 ? 0 : e < 60 ? ZA.ease(e / 60) : 1 - ZA.eInOut((e - 60) / 120); }
function zaBackGrowK() { const e = zaUiNow() - (ZA.backT ?? -1e9); return ZA.calm || e < 0 || e >= 120 ? 0 : e < 50 ? ZA.ease(e / 50) : 1 - ZA.eIn((e - 50) / 70); }
// a row's confirm sound: none when the press only arms a destructive row (its act plays the deny; premium B2 keeps the two contours apart)
function zaOkSfx(it) { if (!it.warn || zaRowKind(it) === 'armed') uiBlip(880, 0.05); }
function zaPress(st, fn) { if (st._pressFn) return; st._press = zaUiNow(); st._pressFn = fn; zaSfx('primary'); }
function zaPressTick(st) { if (st._pressFn && zaUiNow() - st._press >= 110) { const f = st._pressFn; st._pressFn = null; f(); } }
runMenu = function (state, items, dt) {
  const n = items.length; if (!n) return;
  zaPressTick(state);
  const d = INPUT.menu, fresh = INPUT.menuFresh !== false;
  if (typeof NAV === 'undefined' || !NAV.dir) state._bumped = false;   // one bump per hold: re-armed when the direction is let go
  if (d === 'up' || d === 'down') {
    const s0 = state.sel, st = d === 'up' ? -1 : 1; let t = s0;
    for (let k = 0; k < n; k++) {
      let nx = t + st;
      if (nx < 0 || nx >= n) { if (!fresh) { zaBump(state, st); break; } nx = (nx + n) % n; }
      t = nx; if (zaRowKind(items[t]) !== 'dis') break;
    }
    if (zaRowKind(items[t]) !== 'dis') state.sel = t;
    if (state.sel !== s0) { state._bumped = false; uiBlip(600, 0.03); }
  }
  const it = items[state.sel]; if (!it) return;
  if ((d === 'left' || d === 'right') && it.cycle && zaRowKind(it) !== 'dis') { it.cycle(d === 'left' ? -1 : 1); uiBlip(700, 0.03); }
  if (okHit() && !state._pressFn) {
    if (zaRowKind(it) === 'dis') zaSfx('deny');
    else if (it.act) { if (it.primary) zaPress(state, it.act); else { zaOkSfx(it); it.act(); } }
    else if (zaRowKind(it) === 'toggle' && it.cycle) { it.cycle(1); uiBlip(700, 0.03); }
  }
};

// ---- small pieces
// za_tm's "LEVEL 8" pennant: a flag with a point 0.36h long. With a label it sizes itself: wide caps in o.ink (penInk on mint), o.glyph
// before it. Returns its width
function zaPennantW(h, label, o = {}) {
  const u = o.u || zaFrame().u, fs = o.fs || Math.max(11 * u, h * 0.5), tr = (o.track ?? 0.08) * fs, gw = o.glyph ? h * 0.72 + 4 * u : 0;
  return 8 * u + gw + (label ? zaW(label, ZA.fD(fs), tr + 'px') : 0) + h * 0.36 + 6 * u;
}
function zaPennant(x, y, w, h, fill, label, o = {}) {
  const u = o.u || zaFrame().u, fs = o.fs || Math.max(11 * u, h * 0.5), tr = (o.track ?? 0.08) * fs, gw = o.glyph ? h * 0.72 + 4 * u : 0;
  if (w == null) w = zaPennantW(h, label, o);
  const p = h * 0.36; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w - p, y); ctx.lineTo(x + w, y + h / 2); ctx.lineTo(x + w - p, y + h); ctx.lineTo(x, y + h); ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  if (o.glyph) ZI.draw(ctx, o.glyph, x + 6 * u + h * 0.36, y + h / 2, h * 0.72, o.ink || '#fff');
  if (label) { ctx.save(); ctx.font = ZA.fD(fs); ctx.letterSpacing = tr + 'px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = o.ink || ZA.penInk; ctx.fillText(label, x + 8 * u + gw, y + h / 2 + u); ctx.restore(); ctx.letterSpacing = '0px'; }
  return w;
}
// za_tm's ▲▼ cues just outside a list: there are more items that way
function zaCues(cx, yTop, yBot, up, dn, u, a = 1) {
  ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = ZA.cue; const w = 8 * u, h = 7 * u;
  if (up) { ctx.beginPath(); ctx.moveTo(cx - w, yTop); ctx.lineTo(cx + w, yTop); ctx.lineTo(cx, yTop - h); ctx.closePath(); ctx.fill(); }
  if (dn) { ctx.beginPath(); ctx.moveTo(cx - w, yBot); ctx.lineTo(cx + w, yBot); ctx.lineTo(cx, yBot + h); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
// on/off switch, 56×28u at (x, y): mint track when on, white knob, a ✓ once it is past halfway. k 0..1 (zaToggleK eases it over 160 ms)
function zaToggle(x, y, k, onWhite, u) {
  const w = 56 * u, h = 28 * u, r = h / 2;
  zaRR(x, y, w, h, r); ctx.fillStyle = onWhite ? 'rgba(46,45,50,0.18)' : 'rgba(255,255,255,0.22)'; ctx.fill();
  if (k > 0) { ctx.save(); ctx.globalAlpha *= k; zaRR(x, y, w, h, r); ctx.fillStyle = ZA.mint; ctx.fill(); ctx.restore(); }
  const kx = x + r + (w - h) * ZA.eInOut(k); ctx.beginPath(); ctx.arc(kx, y + r, r - 3 * u, 0, 6.283); ctx.fillStyle = '#fefefe'; ctx.fill();
  if (k > 0.5) ZI.draw(ctx, 'ph-check', kx, y + r, 12 * u, ZA.ink, (k - 0.5) * 2);
}
// a 0..10 meter, right edge xr, centred on cy. Returns its width. seg = [w, h, gap] in u
function zaMeter(xr, cy, n, onWhite, u, seg = [14, 20, 4]) {
  const sw = seg[0] * u, sh = seg[1] * u, sg = seg[2] * u, w = 10 * sw + 9 * sg, x0 = xr - w;
  for (let i = 0; i < 10; i++) {
    const sx = ZA.px(x0 + i * (sw + sg)), sy = ZA.px(cy - sh / 2); zaRR(sx, sy, ZA.px(x0 + i * (sw + sg) + sw) - sx, ZA.px(cy + sh / 2) - sy, 2 * u);   // segment edges on device pixels (C1)
    ctx.fillStyle = i < n ? (onWhite ? ZA.inkT : ZA.val) : (onWhite ? 'rgba(46,45,50,0.14)' : 'rgba(255,255,255,0.20)'); ctx.fill();
  }
  return w;
}
// radar ping, "looking for someone" (Wait, Status): two rings in the cue colour, 1.4 s apart by 0.7 s. Nothing under reduced motion
function zaPing(cx, cy, u) {
  if (ZA.calm) return; const t = zaUiNow() / 1000;
  for (const o of [0, 0.7]) { const k = ((t + o) % 1.4) / 1.4; ctx.beginPath(); ctx.arc(cx, cy, (20 + 60 * ZA.ease(k)) * u, 0, 6.283); ctx.lineWidth = 2 * u; ctx.strokeStyle = `rgba(63,214,198,${0.6 * (1 - k)})`; ctx.stroke(); }
}
// the message line (builder §4d.9, flow R18): in the description's place for 2.2 s, a coral slab (ok: mint, with ink) holding a glyph and
// the message. a = alpha
function zaMsgLine(s, cx, y, u, a = 1, ok = false) {
  if (!s || a <= 0) return;
  ctx.save(); ctx.globalAlpha *= a; ctx.font = ZA.fB(22 * u); ctx.letterSpacing = '0px';
  const g = 20 * u, tw = ctx.measureText(s).width, h = 40 * u, w = 20 * u + g + 10 * u + tw + 20 * u, x = cx - w / 2, ink = ok ? ZA.ink : '#fff';
  zaRR(x, y - h / 2, w, h, 4 * u); ctx.fillStyle = ok ? ZA.mint : ZA.foe; ctx.fill();
  ZI.draw(ctx, ok ? 'ph-check' : 'ph-warning-circle', x + 20 * u + g / 2, y, g, ink);
  ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(s, x + 20 * u + g + 10 * u, y + u);
  ctx.restore();
}
// wrapped text (builder §4d.5, front's zaWrapB): s in font from (x, y) (the first line's centre), lead apart, at most maxLines lines, the
// last one ellipsized when there is more. Returns the lines' count. The old call zaWrap(s, x, y, w, size, color, maxLines) still works
const _zaWrapC = new Map();
function zaWrap(s, x, y, w, font, lead, maxLines = 99, color = '#fff') {
  if (typeof font === 'number') { const size = font; color = lead ? zaMap(lead, ZA_TEXT) : '#fff'; maxLines = maxLines ?? 99; font = ZA.fB(size); lead = size * 1.45; }
  s = zaPk(String(s ?? '')); if (!s) return 0;
  ctx.save(); ctx.font = font; ctx.letterSpacing = '0px'; const f = ctx.font;
  const key = f + '|' + Math.round(w) + '|' + maxLines + '|' + ZA.fontGen + '|' + s; let lines = _zaWrapC.get(key);
  if (!lines) {
    lines = []; let line = '';
    const words = s.split(' ');
    for (let i = 0; i < words.length; i++) {
      const t = line ? line + ' ' + words[i] : words[i];
      if (zaW(t, f) > w && line) {
        if (lines.length === maxLines - 1) { line = zaFit(line + ' ' + words.slice(i).join(' '), w); break; }
        lines.push(line); line = words[i];
      } else line = t;
    }
    if (line) lines.push(zaW(line, f) > w ? zaFit(line, w) : line);
    if (_zaWrapC.size > 256) _zaWrapC.clear(); _zaWrapC.set(key, lines);
  }
  ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], x, y + i * lead);
  ctx.restore(); return lines.length;
}

// ---- tabs (VISUAL-PLAN §2.3; builder §4d.5): two or three sibling views, centred on x 768 at y 64. The Q / E caps (LB / RB on a pad, or
// keys = [left, right]), a mint diamond holding the active tab's glyph, the active label white with the header glow, the others at 30%
// (60% on hover), a 3u cue underline at y 88 that slides 220 ms to a new tab while the diamond turns 90°. a = alpha; onPick(k) on a click
const _zaTabS = new Map();
function zaTabs(F, labels, active, glyphs, a = 1, onPick, keys) {
  const u = F.u, y = F.Y(64), uy = F.Y(88), fs = 28 * u, tr = 4.2 * u + 'px', kh = 26 * u, n = labels.length, f = ZA.fD(fs);
  const ks = keys || (INPUT.usingPad ? ['xbox_lb', 'xbox_rb'] : ['key_q', 'key_e']), kw0 = iconW(ks[0], kh), kw1 = iconW(ks[1], kh);
  const ws = labels.map(l => zaW(String(l).toUpperCase(), f, tr)), dia = 30 * u, gap = 30 * u;
  const tot = kw0 + 24 * u + ws.reduce((s, w) => s + w, 0) + (n - 1) * (gap * 2 + dia * 2) + 24 * u + kw1;
  let x = F.X(768) - tot / 2;
  const id = labels.join('|'), now = zaUiNow(); let S = _zaTabS.get(id);
  if (!S) _zaTabS.set(id, S = { act: active, t0: -1e9, fx: null, fw: null, ux: null, uw: null });
  // a second press during the slide retargets from where the underline is now (premium D1), never from the tab it was leaving
  if (S.act !== active) { S.act = active; S.t0 = now; S.fx = S.ux; S.fw = S.uw; }
  const mv = ZA.calm ? 1 : ZA.eInOut((now - S.t0) / 220);
  // the handoff (premium D4): a forward entry whose chosen item named this tab (ZA.handoff, as zaHeader takes it) brings the active label in
  // from that item's label, 260 ms easeInOutCubic, fading in over the first 120 ms; the underline and the glyph come in over the last 120
  const Hd = ZA.handoff, hAge = Hd ? ZA.now() - Hd.t0 : 1e9, hand = !!Hd && hAge < 260 && Hd.title === String(labels[active]).toUpperCase();
  if (Hd && hAge >= 260) ZA.handoff = null;
  const hEnd = hand ? ZA.c01((hAge - 140) / 120) : 1;
  ctx.save(); ctx.globalAlpha *= a; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  icon(ks[0], x, y, kh, 'left'); x += kw0 + 24 * u;
  const xs = [];
  for (let k = 0; k < n; k++) {
    const T = String(labels[k]).toUpperCase(), on = k === active, hov = !on && overRect(x - 8 * u, y - 24 * u, ws[k] + 16 * u, 48 * u);
    ctx.font = f; ctx.letterSpacing = tr; ctx.fillStyle = '#fff';
    ctx.save(); ctx.globalAlpha *= on ? 1 : hov ? 0.6 : 0.3; if (on) { ctx.shadowColor = 'rgba(140,230,255,0.55)'; ctx.shadowBlur = 14 * u; }
    if (on && hand) {   // travelling: centre and size from the chosen item's label to this slot
      const p = ZA.calm ? 1 : ZA.eInOut(ZA.c01(hAge / 260)), sz = Hd.size + (fs - Hd.size) * p;
      ctx.globalAlpha *= ZA.c01(hAge / 120); ctx.font = ZA.fD(sz); ctx.letterSpacing = 4.2 * u * sz / fs + 'px'; ctx.textAlign = 'center';
      ctx.fillText(T, Hd.x + (x + ws[k] / 2 - Hd.x) * p, Hd.y + (y + 1.5 * u - Hd.y) * p);
    } else ctx.fillText(T, x, y + 1.5 * u);
    ctx.restore();
    xs.push([x, ws[k]]);
    if (onPick && !on) { const kk = k; hot(x - 8 * u, y - 24 * u, ws[k] + 16 * u, 48 * u, { click: () => { zaSfx('tab'); onPick(kk); } }); }
    x += ws[k];
    if (k < n - 1) {   // the diamond between the labels holds the active tab's glyph; the faint carets point at the neighbour
      const cx = x + gap + dia, turn = ZA.calm ? 0 : (1 - mv) * Math.PI / 2;
      ctx.save(); ctx.translate(cx, y); ctx.rotate(turn); zaDiamond(0, 0, dia); ctx.fillStyle = ZA.mint; ctx.fill(); ctx.restore();
      if (glyphs && glyphs[active]) ZI.draw(ctx, glyphs[active], cx, y, 24 * u, ZA.ink, hEnd);
      x += gap * 2 + dia * 2;
    }
  }
  ctx.letterSpacing = '0px';
  const Bx = xs[active], fx = S.fx ?? Bx[0], fw = S.fw ?? Bx[1], ux = fx + (Bx[0] - fx) * mv, uw = fw + (Bx[1] - fw) * mv;
  S.ux = ux; S.uw = uw;
  ctx.save(); ctx.globalAlpha *= hEnd; ctx.fillStyle = ZA.cue; zaHLine(ux, uy - 1.5 * u, uw, 3 * u); ctx.restore();
  icon(ks[1], x + 24 * u, y, kh, 'left');
  ctx.restore(); ctx.letterSpacing = '0px';
}

// ---- panels (VISUAL-PLAN §2.2)
// za_tm's detail card: a white strip (glyph, title, chip), the slabD body (card3D over 3D: o.over3d), an optional darker footer of
// label-over-value columns. o = { glyph, title, chip, cols: [[label, value], ...], over3d, body: (x, y, w, h) => {} }
function zaInfoCard(x, y, w, h, o, u) {
  const sh = 56 * u, fh = o.cols ? 104 * u : 0, r = 14 * u;
  ctx.beginPath(); ctx.roundRect(x, y, w, sh, [r, r, 0, 0]); ctx.fillStyle = '#fefefe'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y + sh, w, h - sh - fh, fh ? 0 : [0, 0, r, r]); ctx.fillStyle = o.over3d ? ZA.card3D : ZA.slabD; ctx.fill();
  if (fh) { ctx.beginPath(); ctx.roundRect(x, y + h - fh, w, fh, [0, 0, r, r]); ctx.fillStyle = o.over3d ? ZA.card3DF : ZA.slabDF; ctx.fill(); }
  ctx.save(); ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  if (o.glyph) ZI.draw(ctx, o.glyph, x + 32 * u, y + sh / 2, 24 * u, ZA.inkL);
  let tr = x + w - 20 * u;
  if (o.chip) {   // za_tm's navy chip, here holding the current value
    ctx.font = ZA.fB(16 * u); const cw = ctx.measureText(o.chip).width + 24 * u, cx = x + w - 20 * u - cw; tr = cx - 12 * u;
    zaRR(cx, y + sh / 2 - 14 * u, cw, 28 * u, 4 * u); ctx.fillStyle = ZA.chip; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(o.chip, cx + cw / 2, y + sh / 2 + u);
  }
  ctx.font = ZA.fB(28 * u); ctx.textAlign = 'left'; ctx.fillStyle = ZA.inkL; ctx.fillText(zaFit(zaPk(o.title || ''), tr - (x + 60 * u)), x + (o.glyph ? 60 : 28) * u, y + sh / 2 + u);
  if (fh) o.cols.forEach(([l, v], k, all) => {
    const cx = x + w * (2 * k + 1) / (2 * all.length); ctx.textAlign = 'center';
    ctx.font = ZA.fB(17 * u); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillText(l, cx, y + h - fh + 34 * u);
    ctx.font = ZA.fB(26 * u); ctx.fillStyle = '#fff'; ctx.fillText(String(v), cx, y + h - fh + 70 * u);
  });
  ctx.restore();
  if (o.body) o.body(x, y + sh, w, h - sh - fh);
}
// a Link Play art card (front §4c): unlit darkA → darkB at 0.94; lit (o.lit 0..1) crossfades to litA → litB with a bottom glow. Art breaks
// out of the top edge (o.art(x, y, w, h, scale) draws it; clipped by the sides and the bottom) and scales 1 → 1.04 about the card's bottom
// centre when lit; the frame never scales. A bottom shade under the two-line title (ZADisp 36u) and the sub-line (14u, 50%)
function zaArtCard(x, y, w, h, o, u) {
  const r = 20 * u, lit = ZA.c01(o.lit || 0);
  ctx.save(); zaRR(x, y, w, h, r);
  ctx.globalAlpha *= 0.94; ctx.fillStyle = zaGrad('acD' + Math.round(h), () => { const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, ZA.darkA); g.addColorStop(1, ZA.darkB); return g; });
  ctx.translate(x, y); zaRR(0, 0, w, h, r); ctx.fill(); ctx.restore();
  if (lit > 0) {
    ctx.save(); ctx.globalAlpha *= lit; ctx.translate(x, y); zaRR(0, 0, w, h, r);
    ctx.fillStyle = zaGrad('acL' + Math.round(h), () => { const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, ZA.litA); g.addColorStop(1, ZA.litB); return g; }); ctx.fill();
    ctx.clip(); ctx.fillStyle = zaGrad('acG' + Math.round(w) + 'x' + Math.round(h), () => { const g = ctx.createRadialGradient(w / 2, h * 0.9, 0, w / 2, h * 0.9, w * 0.7); g.addColorStop(0, 'rgba(160,240,255,0.5)'); g.addColorStop(1, 'rgba(160,240,255,0)'); return g; });
    ctx.fillRect(0, 0, w, h); ctx.restore();
  }
  if (o.art) {
    const sc = 1 + 0.04 * ZA.ease(lit);
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y - 0.3 * h, w, 1.3 * h, [0, 0, r, r]); ctx.clip();
    ctx.translate(x + w / 2, y + h); ctx.scale(sc, sc); ctx.translate(-(x + w / 2), -(y + h)); o.art(x, y, w, h, sc); ctx.restore();
  }
  // the titles' backing: 0.55 at the foot, deeper (0.7) on the lit fill so the sub-line holds over busy art there too
  ctx.save(); zaRR(x, y, w, h, r); ctx.clip(); ctx.translate(x, y); ctx.globalAlpha *= 0.786 + 0.214 * lit;
  ctx.fillStyle = zaGrad('acS' + Math.round(h), () => { const g = ctx.createLinearGradient(0, h * 0.6, 0, h); g.addColorStop(0, 'rgba(3,16,40,0)'); g.addColorStop(1, 'rgba(3,16,40,0.7)'); return g; });
  ctx.fillRect(0, h * 0.6, w, h * 0.4); ctx.restore();
  const t = o.title || [], cx = x + w / 2;
  // baselines measured from the card's foot (front §4c: 437 / 471 / 496 on the 528u hero card), so a smaller card keeps the same title.
  // The soft shadow is baked with the words (zaTextB), so the cards cost no live shadowBlur pass (§1.5's budget); tracking 0.72u, and the
  // half of it zaTextB's centring adds is taken back so the words sit on the card's centre line
  const ts = { font: ZA.fD(36 * u), color: '#fff', align: 'center', base: 'alphabetic', track: 0.72 * u, sh: ['rgba(1,22,51,0.55)', 10 * u, 3 * u] };
  if (t[0]) zaTextB(t[0], cx + 0.36 * u, y + h - (t[1] ? 91 : 57) * u, ts); if (t[1]) zaTextB(t[1], cx + 0.36 * u, y + h - 57 * u, ts);
  if (o.sub) { ctx.save(); ctx.globalAlpha *= 0.5 + 0.2 * lit; zaTextB(o.sub, cx + 1.75 * u, y + h - 32 * u, { font: ZA.fD(14 * u), color: '#fff', align: 'center', base: 'alphabetic', track: 3.5 * u }); ctx.restore(); }
  ctx.letterSpacing = '0px';
}
// a Link Play tile (front §4c): the slab, r 20, no border; lit crossfades to litA → litB at 0.95. A fill glyph about the tile's height at
// 26% (42% lit, leaning 6u left), cropped by the right and bottom edges. Label ZABody 26u at +24u (up 11u with a sub-line, ZABodyR 18u at 65%).
// Lit, a navy backing from the left edge (gone by 60% of the width) keeps the words above 4.5:1 on the bright cyan; o.gdx: the glyph's
// extra entrance travel (front §4c parallax)
const ZA_TILE_GS = { 'ph-fill-identification-card': 1.32 };
function zaLinkTile(x, y, w, h, o, u) {
  const r = 20 * u, lit = ZA.c01(o.lit || 0);
  zaRR(x, y, w, h, r); ctx.fillStyle = ZA.slab; ctx.fill();
  if (lit > 0) {
    ctx.save(); ctx.globalAlpha *= 0.95 * lit; ctx.translate(x, y); zaRR(0, 0, w, h, r); ctx.fillStyle = zaGrad('ltL' + Math.round(h), () => { const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, ZA.litA); g.addColorStop(1, ZA.litB); return g; }); ctx.fill();
    ctx.fillStyle = zaGrad('ltB' + Math.round(w), () => { const g = ctx.createLinearGradient(0, 0, w * 0.6, 0); g.addColorStop(0, 'rgba(3,16,40,0.4)'); g.addColorStop(1, 'rgba(3,16,40,0)'); return g; }); ctx.fill(); ctx.restore();
  }
  // o.bust: a trainer bust in the glyph's place, standing on the tile's foot and cut by its top (Adventure: your own trainer)
  if (o.bust) { ctx.save(); zaRR(x, y, w, h, r); ctx.clip(); zaBust(o.bust, x + w - 0.62 * h - 6 * u * lit + (o.gdx || 0), y + h + 0.08 * h, 1.5 * h, 'l', 0.82 + 0.18 * lit); ctx.restore(); }
  else if (o.glyph) {   // a glyph whose shape sits well inside its box (the ID card) is drawn larger, so the tile's edges crop it as they crop the others
    const gs = h * (ZA_TILE_GS[o.glyph] || 1);
    ctx.save(); zaRR(x, y, w, h, r); ctx.clip(); ZI.draw(ctx, o.glyph, x + w - 0.42 * gs - 6 * u * lit + (o.gdx || 0), y + 0.58 * gs, gs, '#fff', 0.26 + 0.16 * lit); ctx.restore();
  }
  ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px'; ctx.fillStyle = '#fff';
  ctx.font = ZA.fB(26 * u); ctx.fillText(zaFit(zaPk(o.label || ''), w - 48 * u - 0.6 * h), x + 24 * u, y + h / 2 - (o.sub ? 11 * u : 0) + u);
  if (o.sub) { ctx.font = ZA.fBR(18 * u); ctx.globalAlpha *= 0.65 + 0.35 * lit; ctx.fillText(zaFit(zaPk(o.sub), w - 48 * u - 0.6 * h), x + 24 * u, y + h / 2 + 17 * u); }
  ctx.restore();
}
// a Royale player row (za_z-aclub.jpg): the side colour, opaque at the outer end (0.78), 0.32 at 55%, gone by the far end. k = focus
// emphasis 0..1. col is a #rrggbb token (ZA.youD, ZA.foeD)
function zaSideSlab(x, y, w, h, col, k = 1, fromRight = false, r) {
  const key = 'ss' + col + (fromRight ? 'R' : 'L') + Math.round(w);
  const g = zaGrad(key, () => { const g = ctx.createLinearGradient(fromRight ? w : 0, 0, fromRight ? 0 : w, 0); g.addColorStop(0, col + 'c7'); g.addColorStop(0.55, col + '52'); g.addColorStop(1, col + '00'); return g; });
  ctx.save(); ctx.globalAlpha *= 0.6 + 0.4 * k; ctx.translate(x, y); zaRR(0, 0, w, h, r ?? 8 * zaFrame().u); ctx.fillStyle = g; ctx.fill(); ctx.restore();
}

// ---- busts (prebattle §2.2): the 512² LGPE trainer busts, frameless. ZA_FACE: which way each looks ('l' / 'r', default 'l'); ZA_BUST:
// trainers whose data sprite is somebody else's face show the bust of the Let's Go look they wear at the arena's edge (src/avatar
// presets.ts; baked in bake.html?looks)
const ZA_FACE = {};
const ZA_BUST = { steven: 'assets/hd/trainer/steven.webp', wallace: 'assets/hd/trainer/wallace.webp', zinnia: 'assets/hd/trainer/zinnia.webp', 'silver-hgss': 'assets/hd/trainer/silver.webp' };
const zaBustSrc = (avatarId, sprite, trainerId) => (trainerId && trainerId in ZA_BUST) ? ZA_BUST[trainerId]
  : (avatarById(avatarId === 'me' ? profileAvatar() : avatarId || '')?.file || sprite || null);
// ---- your own 3D trainer's portrait ("Match my trainer" while your trainer is your own look): R3D.avatar.bust renders its head and
// shoulders on a clear backdrop, kept as STORE 'avatarBust' { key, url } and listed in TRAINER_AVATARS as 'me3d-<the look's hash>',
// so everything that draws a portrait by id (HUD, cards, busts, lobbies) draws it. Another game knows that id only if it holds the
// same look (then it is the same face); else it falls back as for any unknown id. A look that changes is shot again once it settles
const ZA_ME = { id: '', key: '', want: '', since: 0, busy: false };
function zaMeId(key) { let h = 0; for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0; return 'me3d-' + (h >>> 0).toString(36); }
function zaMeRegister(rec) {
  const A = window.TRAINER_AVATARS || (window.TRAINER_AVATARS = []);
  for (let i = A.length - 1; i >= 0; i--) if (A[i].me) A.splice(i, 1);
  ZA_ME.id = ZA_ME.key = '';
  if (rec && typeof rec.url === 'string' && rec.url.startsWith('data:image/') && typeof rec.key === 'string' && rec.key) {
    ZA_ME.id = zaMeId(rec.key); ZA_ME.key = rec.key;
    A.push({ id: ZA_ME.id, name: 'Your 3D trainer', file: rec.url, crop: [0, 0, rec.px | 0 || 512], me: true });
  }
  AVATAR_MAP = null;   // render.js's lookup rebuilds with it
}
zaMeRegister(STORE.get('avatarBust', null));
// your portrait becomes the bust (when one is shot for the look you wear)
function zaMeUse() {
  if (!ZA_ME.id || ProfileScene.cur === ZA_ME.id) return;
  STORE.set('playerAvatar', ZA_ME.id); ProfileScene.cur = ZA_ME.id;
}
// called just before a frame's R3D.avatar.show(L) while "Match my trainer" follows your own look: shoots the bust once the look
// has held still for 0.4 s and the body wears it (the shot renders off screen, then reads back; show() draws the frame as ever)
function zaMeTick(L) {
  if (!L || ZA_ME.busy || !window.R3D || !R3D.avatar || !R3D.avatar.bust) return;
  const key = R3D.avatar.key(L);
  if (key === ZA_ME.key) return zaMeUse();
  const now = zaUiNow();
  if (ZA_ME.want !== key) { ZA_ME.want = key; ZA_ME.since = now; return; }
  if (now - ZA_ME.since < 400) return;
  let p = null; try { p = R3D.avatar.bust(L, 512); } catch (e) { console.warn('[UI] portrait', e); ZA_ME.since = now + 5000; return; }
  if (!p) return;
  ZA_ME.busy = true;
  p.then(c => {
    if (!c) { ZA_ME.since = zaUiNow() + 2000; return; }
    const rec = { key, url: c.toDataURL('image/webp', 0.9), px: c.width };
    STORE.set('avatarBust', rec); zaMeRegister(rec); if (STORE.get('avatarMatch', false) && STORE.get('trainer3d', '') === 'custom') zaMeUse();
  }, e => { console.warn('[UI] portrait', e); ZA_ME.since = zaUiNow() + 5000; }).finally(() => { ZA_ME.busy = false; });
}
// a bust with its bottom-centre at (cx, by), h tall, turned to look toward 'l' | 'r'; false while it loads
function zaBust(src, cx, by, h, toward = 'l', a = 1) {
  const im = src && img(src); if (!im || !im.naturalWidth) return false;
  const id = String(src).split('/').pop().replace(/\.\w+$/, ''), flip = (ZA_FACE[id] || 'l') !== toward;
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(cx, by); if (flip) ctx.scale(-1, 1); ctx.drawImage(im, -h / 2, -h, h, h); ctx.restore(); return true;
}
// the head-and-shoulders silhouette, for missing or wrong art
function zaBustBlank(cx, by, h, a = 1) {
  ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = 'rgba(1,22,51,0.55)'; ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = Math.max(1.5, h * 0.006);
  ctx.beginPath(); ctx.arc(cx, by - h * 0.62, h * 0.17, 0, 6.283); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(cx, by, h * 0.36, h * 0.3, 0, Math.PI, 0); ctx.fill(); ctx.stroke(); ctx.restore();
}

// ---- splash (prebattle §2.2, front §3d): hollow wide caps baked once per string, size, palette and DPR into a strip (no live blur), the
// marquee tiling it across the width, and the shutter's hard bands with the marquee riding their inner edges. Palettes: ZA_GOLD3 (title,
// intro, VICTORY, VS) and ZA_COLD3 (DEFEAT)
const ZA_GOLD3 = [ZA.goldS, ZA.goldG, ZA.goldF], ZA_COLD3 = [ZA.lossS, ZA.lossG, ZA.lossF];
const _zaHollow = new Map();
function zaHollowText(str, size, pal = ZA_GOLD3) {
  const f = ZA.fD(size), dpr = (typeof DPR === 'number' && DPR) || 1;
  const k = str + '|' + Math.round(size) + '|' + dpr + '|' + pal[0] + '|' + ZA.fontGen; let c = _zaHollow.get(k); if (c) return c;
  if (_zaHollow.size > 16) _zaHollow.clear();
  const m = document.createElement('canvas').getContext('2d'); m.font = f; m.letterSpacing = size * 0.04 + 'px';
  const pad = size * 0.2, w = Math.ceil(m.measureText(str).width + pad * 2), h = Math.ceil(size * 1.3), base = Math.round(size * 1.02);
  c = document.createElement('canvas'); c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr); c.w = w; c.h = h; c.base = base; c.pad = pad;
  const g = c.getContext('2d'); g.scale(dpr, dpr); g.font = f; g.letterSpacing = size * 0.04 + 'px'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
  g.shadowColor = pal[1]; g.shadowBlur = size * 0.12; g.lineWidth = size * 0.016; g.strokeStyle = pal[0]; g.globalAlpha = 0.9; g.strokeText(str, pad, base);   // glow
  g.globalAlpha = 1; g.shadowBlur = 0; g.fillStyle = pal[2]; g.fillText(str, pad, base);                                                                // faint fill
  g.lineWidth = size * 0.013; g.strokeStyle = pal[0]; g.strokeText(str, pad, base);                                                                     // crisp outline
  _zaHollow.set(k, c); return c;
}
// the strip tiled across the width, drifting by dx; baseY = the caps' baseline
function zaMarquee(str, baseY, size, dx, a = 1, pal = ZA_GOLD3) {
  if (a <= 0 || !str) return; const c = zaHollowText(str + ' ', size, pal); if (!c) return;
  const step = c.w - c.pad, x0 = ((dx % step) + step) % step - step;
  ctx.save(); ctx.globalAlpha *= a; for (let x = x0; x < VW; x += step) ctx.drawImage(c, x, baseY - c.base, c.w, c.h); ctx.restore();
}
// the event bands: hard black from the top and bottom edges, h tall each, the marquee straddling their inner edges (open pose 104u; caps
// 60u below the top band's edge, 94u below the bottom band's). t = seconds, for the drift (70u/s; none under reduced motion)
function zaShutter(h, top, bot, t = 0, pal = ZA_GOLD3, speed = 70) {
  if (h <= 0.5) return; const u = zaFrame().u, a = Math.min(1, h / (104 * u)), drift = ZA.calm ? 0 : t * speed * u;
  const hb = ZA.px(h); ctx.fillStyle = ZA.band; ctx.fillRect(0, 0, VW, hb); ctx.fillRect(0, ZA.px(VH - h), VW, VH - ZA.px(VH - h));   // band edges on device rows (C1)
  zaMarquee(top, h + 60 * u, 186 * u, drift, a, pal); zaMarquee(bot, VH - h + 94 * u, 186 * u, -drift, a, pal);
}
// Back's real width (ui-code #10): glyph, gap and label, for backButton, hint and zaPrompts alike
function zaBackW(label = 'Back', u = zaFrame().u) { const gl = INPUT.usingPad ? 'xbox_b' : 'key_esc'; return iconW(gl, 30 * u) + 8 * u + zaW(label, ZA.fB(26 * u)); }

// ---------- VS cards (P.P3) and gauges ----------
// vsCards: the phone online screens' matchup (Loading, the lobby status, the host's wait) as Loading's lit fighter cards in miniature: the
// side gradient, the bust breaking out of the top (clipped by the sides and the foot), a foot shade, the name under the card in proper
// case, and the hollow gold VS between them. An empty side is a dark card holding the silhouette, "Waiting…" under it. The same
// footprint as before: size-square cards from cy, 1.5 size apart, the names at cy + 1.22 size
vsCards = function (cx, cy, size, a, b) {
  const gap = size * 1.5, r = size * 0.18;
  [[a, cx - gap / 2 - size, 'you'], [b, cx + gap / 2, 'foe']].forEach(([p, x, side]) => {
    const you = side === 'you';
    ctx.save(); ctx.translate(x, cy); zaRR(0, 0, size, size, r);
    ctx.fillStyle = p ? zaGrad('vs' + side + Math.round(size), () => { const g = ctx.createLinearGradient(0, 0, 0, size); g.addColorStop(0, you ? ZA.youA : ZA.foeA); g.addColorStop(1, you ? ZA.youB : ZA.foeB); return g; }) : ZA.darkA;
    ctx.fill(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, cy - size * 0.3, size, size * 1.3, [0, 0, r, r]); ctx.clip();
    if (!p || !zaBust(zaBustSrc(p.avatar), x + size / 2, cy + size * 1.04, size * 1.28, you ? 'r' : 'l')) zaBustBlank(x + size / 2, cy + size, size * 0.95, p ? 1 : 0.8);
    ctx.restore();
    ctx.save(); zaRR(x, cy, size, size, r); ctx.clip(); ctx.translate(x, cy);
    ctx.fillStyle = zaGrad('vsS' + Math.round(size), () => { const g = ctx.createLinearGradient(0, size * 0.55, 0, size); g.addColorStop(0, 'rgba(1,22,51,0)'); g.addColorStop(1, 'rgba(1,22,51,0.6)'); return g; });
    ctx.fillRect(0, size * 0.55, size, size * 0.45); ctx.restore();
    ctx.save(); ctx.font = ZA.fB(Math.max(12, size * 0.19)); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = p ? '#fff' : 'rgba(255,255,255,0.6)'; ctx.fillText(zaFit(p ? zaPk(String(p.name || '')) : 'Waiting…', size * 1.4), x + size / 2, cy + size * 1.22); ctx.restore();
  });
  const fs = size * 0.62, c = zaHollowText('VS', fs);
  if (c) ctx.drawImage(c, cx - c.w / 2, cy + size / 2 + fs * 0.36 - c.base, c.w, c.h);
};
function zaBar(x, y, w, h, f, col, trail) {   // rounded gauge: HP, loading
  zaRR(x, y, w, h, h / 2); ctx.fillStyle = 'rgba(2,16,44,0.75)'; ctx.fill();
  ctx.save(); zaRR(x, y, w, h, h / 2); ctx.clip();
  if (trail > f) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(x, y, w * trail, h); }
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, col[0]); g.addColorStop(1, col[1]); ctx.fillStyle = g; ctx.fillRect(x, y, w * f, h);
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(x, y, w * f, h * 0.32);
  ctx.restore(); zaRR(x, y, w, h, h / 2); ctx.lineWidth = Math.max(1.2, h * 0.12); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
}
function zaHp(fr) { return fr > 0.5 ? ['#7dff9c', '#26c458'] : fr > 0.2 ? ['#ffe27a', '#e6a817'] : ['#ff7a8e', '#d92b4b']; }

// ================================================================ scenes ================================================================
// Title (visual-front §3, PLAN F.P0 / F.P2): never black. Until the first pair has loaded the scene layer is the Link Play ground, so the
// brand shows from the first frame. Between bouts the attract splash (zaTitleSplash, FRONT; za_battleclub-wildzone3.jpg): hard bands
// shut over the bout that is ending, the next arena is attached behind them, and they open to 104u on that arena with the hollow gold
// marquee riding their edges (the two species over, the arena under), then slide off as the bout starts. No VS card, no fade to black
// or white anywhere in the loop (T1-T3, VISUAL-PLAN §2.5). The logo and the prompt (zaLogo, zaStartPrompt in FRONT) sit above every
// layer: the boot splash's twins at full alpha on the first visit, so it fades straight into them; they fade out as the bands close and
// back as they leave. A later visit (Back from the menu) gets the header morph or §2.5's Back entrance. The full-screen hot rect gives
// the pointer cursor and starts on a click that began here (TitleScene.update, FRONT).
TitleScene.draw = function () {
  hot(0, 0, VW, VH, { click: zaTitleStart });   // first, so any target drawn later wins
  const m = this.mode, live = !!(this.zaLive && B && B.demo), ph = this.ph || 0;
  if (live) drawBattle(1 / 60); else bgFill();
  const wash = !live ? 0 : m === 'card' ? 1 : m === 'go' ? 1 - ZA.eIn(ph / 0.3) : 0;   // the splash's navy wash over the arena shot
  if (wash > 0) { ctx.fillStyle = `rgba(4,20,48,${(0.35 * wash).toFixed(3)})`; ctx.fillRect(0, 0, VW, VH); }
  zaTitleGrades();
  if (m === 'close' || m === 'card' || m === 'go') zaTitleSplash(this);
  // the brand over the splash: out over the first 150 ms of the close, gone while the bands are open, back over the go once the marquee
  // has faded (from 80 ms, 220 ms long, so it is whole as the bands clear)
  const sa = m === 'close' ? 1 - ZA.c01(ph / 0.15) : m === 'card' ? 0 : m === 'go' ? ZA.c01((ph - 0.08) / 0.22) : 1;
  const F = zaFrame(), now = zaUiNow(), T = now - (this.zaT0 || 0), un = now;
  let a = !this.zaIn ? 1 : ZA.calm ? ZA.c01(T / 120) : ZA.ease(T / 180), dx = this.zaIn && !ZA.calm ? -24 * F.u * (1 - a) : 0;
  // F.P1 (front §3c leave / morph). lt: 0 the title pose, 1 the main menu's header pose. Start: the prompt pops and fades (150 ms), the
  // kicker fades, the logo shrinks into the header over 280 ms while the menu's ground comes up over the bout. Back from the menu: the
  // header grows back into the logo, then the prompt fades in. Reduced motion: no morph, the logo and the prompt fade over 120 ms
  let lt = 0, la = a * sa, kick = 1, pa = a * sa, press = -1, g = 0;
  if (this.zaLv != null) {   // a Start during the splash brings the logo back as it morphs, so the header never pops in
    const e = un - this.zaLv; press = e / 1000; pa = a * sa * (1 - ZA.eIn(ZA.c01(e / 150)));
    if (ZA.calm) { g = ZA.c01(e / 120); la = a * sa * (1 - g); } else { lt = ZA.eInOut(ZA.c01(e / 280)); g = lt; kick = 1 - ZA.c01(e / 150); la = Math.max(la, lt); }
  } else if (this.zaMorph != null) {
    const e = un - this.zaMorph; if (e >= 600) this.zaMorph = null;
    lt = 1 - ZA.eInOut(ZA.c01(e / 280)); kick = ZA.c01((e - 140) / 140); pa = sa * ZA.c01((e - 100) / 240); la = sa; dx = 0;
  }
  if (g > 0) { ctx.save(); ctx.globalAlpha *= g; bgFill(); ctx.restore(); }   // the menu's ground arrives under the moving logo
  zaStartPrompt(F, pa, dx, now, press);
  zaTitleCorners(F, pa);
  zaLogo(F, la, dx, { k: 1 - 0.6 * lt, cap: 84 - 40 * lt, kicker: kick });
};

// ---- main menu: two big art cards (Battle, Online) and a short list (Profile, Team Builder, Settings) ----
// The cards light the way Z-A's Link Play cards do (za_za-clubmenu.jpg; VISUAL-PLAN §1.2, §2.2, §2.4): unlit darkA → darkB at 0.94, lit
// litA → litB with a soft glow rising from the foot. Lit and unlit differ by fill, never by hue (the violet BATTLE / teal ONLINE pair is
// retired), and selection never scales the frame, glows or adds a border (the cyan ring and the white rim are gone), so both cards keep
// one top and bottom line. The glow sits below the words and the bottom shade is deeper on the lit fill, so the sub-line holds 4.5:1
// there too (85% white; 70% on the unlit navy). Radius r.xl (20u), as the tiles. Gradients are kept per size (zaGrad), the title's soft
// shadow is baked (zaTextB). F.P1 rebuilds the cards on the design frame with breakout art and two-line titles.
function zaCard(x, y, w, h, on, title, sub, avatarId, monId, monId2) {
  const F = zaFrame(), u = zaC() ? 1 : F.u, r = 20 * F.u, k = w + 'x' + h;
  ctx.save(); ctx.translate(x, y); zaRR(0, 0, w, h, r); ctx.clip();
  ctx.save(); if (!on) ctx.globalAlpha *= 0.94;
  ctx.fillStyle = zaGrad('cb' + +on + k, () => { const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, on ? ZA.litA : ZA.darkA); g.addColorStop(1, on ? ZA.litB : ZA.darkB); return g; });
  ctx.fillRect(0, 0, w, h); ctx.restore();
  if (on) { ctx.fillStyle = zaGrad('cg' + k, () => { const g = ctx.createRadialGradient(w * 0.5, h * 1.05, 0, w * 0.5, h * 1.05, w * 0.7); g.addColorStop(0, 'rgba(160,240,255,0.5)'); g.addColorStop(1, 'rgba(160,240,255,0)'); return g; }); ctx.fillRect(0, 0, w, h); }
  const m2 = monId2 && portrait(monId2); if (m2) ctx.drawImage(m2, w * 0.38, h * 0.02, w * 0.62, w * 0.62);
  const m1 = monId && portrait(monId); if (m1) ctx.drawImage(m1, w * 0.02, h * 0.3, w * 0.6, w * 0.6);
  const a = avatarId && avatarSprite && avatarById(avatarId), im = a && img(a.file);
  if (im) { const sz = w * 0.74; ctx.drawImage(im, 0, 0, im.naturalWidth, im.naturalHeight, w * 0.2, h * 0.7 - sz * 0.7, sz, sz); }
  ctx.fillStyle = zaGrad('cs' + +on + k, () => { const g = ctx.createLinearGradient(0, h * 0.6, 0, h); g.addColorStop(0, 'rgba(3,16,40,0)'); g.addColorStop(1, `rgba(3,16,40,${on ? 0.7 : 0.55})`); return g; });
  ctx.fillRect(0, h * 0.6, w, h * 0.4);   // the titles' backing (front §4c)
  const ts = Math.min(h * 0.1, w * 0.17), lines = [].concat(title);   // the display caps (X: the condensed splash face is gone), the soft shadow baked; a two-line title (as the desktop cards') stacks upwards from the same baseline
  lines.forEach((t, j) => zaTextB(t, w / 2, h * 0.84 - (lines.length - 1 - j) * ts * 1.02, { font: ZA.fD(ts), color: '#fff', align: 'center', track: ts * 0.06, sh:['rgba(1,22,51,0.55)', Math.min(20 * u, Math.max(6 * u, ts * 0.12)), Math.min(5 * u, Math.max(3 * u, ts * 0.04))] }));
  ZA.track = 3; text(sub, w / 2, h * 0.93, Math.max(10, w * 0.04), on ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.7)', 'center', null); ZA.track = 0;
  ctx.restore();
}
MenuScene.layout = function () {
  const s = S(), mx = Math.max(26, VW * 0.04), top = Math.max(70, VH * 0.13), bot = VH - Math.max(70, VH * 0.15), W = VW - mx * 2, ch = bot - top, cw = W * 0.285, gap = W * 0.02, lw = W - cw * 2 - gap * 2;
  return { mx, top, ch, cw, gap, lx: mx + cw * 2 + gap * 2, lw, s };
};
// phones (zaC()): the compact pixel layout of the same five items: frames that never scale, the lit / unlit pair, the lime cursor
// (front §4d.3). F.P1's design-frame menu is MenuScene.draw in FRONT
function zaMenuCompact() {
  bgFill(); zaHeader('MAIN MENU'); const L = this.layout(), items = this.items(), st = this.st, s = L.s, now = zaUiNow();
  if (st._cn !== ZA.sceneN) { st._cn = ZA.sceneN; st._cborn = now; }
  if (!items[st.sel]) st.sel = 0;
  // the titles are the desktop cards' own two lines (CPU / BATTLES, ONLINE / BATTLES); the sub-lines stay short enough for a phone card
  const cards = [[ZA_MENU_CARDS[0].title, 'VS A CPU TRAINER', profileAvatar(), 'charizard', 'pikachu'], [ZA_MENU_CARDS[1].title, 'PLAY OTHER PLAYERS', 'blue', 'lapras', 'gyarados']];
  // entrances: alpha with a short slide; reduced motion (ZA.calm): a 120 ms fade, no slide (VISUAL-PLAN §1.7)
  const E = (d, dur) => { const T = now - st._cborn - d; return ZA.calm ? ZA.c01(T / 120) : ZA.ease(T / dur); };
  ctx.save(); if (zaExit(st, 1)) { ctx.restore(); return; }
  let cur = null;
  cards.forEach((c, i) => {
    const x = L.mx + i * (L.cw + L.gap), a = E(i * 80, 300);
    hot(x, L.top, L.cw, L.ch, { hover: () => st.sel = i, click: () => { st.sel = i; zaMenuPick(this, i); } });
    ctx.save(); ctx.globalAlpha *= a; ctx.translate(0, ZA.calm ? 0 : (1 - a) * 30); zaCard(x, L.top, L.cw, L.ch, st.sel === i, c[0], c[1], cleanAvatar(c[2]) || AVATAR_DEFAULT, c[3], c[4]); ctx.restore();
    if (st.sel === i) cur = [x + L.cw / 2, L.top + 10, 'down', a];
  });
  const rows = ZA_MENU_ROWS.filter(i => items[i]), gap = 10 * s, bh = (L.ch - (rows.length - 1) * gap) / rows.length, F = zaFrame(), u = zaC() ? 1 : F.u, r = Math.min(20 * F.u, bh * 0.3);
  const tsh = ['rgba(1,22,51,0.45)', 6 * u, 0];   // front §4c's tile text shadow, baked (zaTextB)
  rows.forEach((i, k) => {
    const y = L.top + k * (bh + gap), on = st.sel === i, a = E(160 + k * 70, 300), it = items[i];
    const val = it.sub || '';
    hot(L.lx, y, L.lw, bh, { hover: () => st.sel = i, click: () => { st.sel = i; zaMenuPick(this, i); } });
    if (on) cur = [L.lx + 8, y + bh / 2, 'right', a];
    // lit like the cards (litA → litB at 0.95; unlit the slab), never scaled: the column keeps its edges (VISUAL-PLAN §2.4, front §4c).
    // The words' backing on the lit fill: navy from the left edge, gone by 60% of the width (the tile's version of the cards' bottom
    // shade). White on the bare cyan is under 3:1 and a shadow alone doesn't lift it; with the backing the label measures 5:1 and a name
    // under it, in full white there, 4.7:1
    const a0 = ctx.globalAlpha; ctx.save(); ctx.globalAlpha *= a; ctx.translate(ZA.calm ? 0 : (1 - a) * 50, 0); ctx.translate(L.lx, y);
    let tf = ZA.slab; if (on) { tf = zaGrad('tl' + L.lw + 'x' + bh, () => { const g = ctx.createLinearGradient(0, 0, 0, bh); g.addColorStop(0, ZA.litA); g.addColorStop(1, ZA.litB); return g; }); ctx.globalAlpha *= 0.95; }
    zaGlass(0, 0, L.lw, bh, { r, fill: tf }); ctx.globalAlpha = a0 * a;
    if (on) { zaRR(0, 0, L.lw, bh, r); ctx.fillStyle = zaGrad('tb' + L.lw, () => { const g = ctx.createLinearGradient(0, 0, L.lw * 0.6, 0); g.addColorStop(0, 'rgba(3,16,40,0.4)'); g.addColorStop(1, 'rgba(3,16,40,0)'); return g; }); ctx.fill(); }
    ctx.save(); zaRR(0, 0, L.lw, bh, r); ctx.clip();   // fill glyphs cropped by the tile (front §4c); Adventure wears your bust
    const gs = bh * (ZA_TILE_GS[ZA_TILE_GLYPH[i]] || 1);   // as the desktop tiles: the ID card drawn larger so the edges crop it too
    if (i === ZA_MENU_ADV) zaBust(zaBustSrc('me'), L.lw - bh * 0.62, bh * 1.08, bh * 1.5, 'l', on ? 1 : 0.82); else ZI.draw(ctx, ZA_TILE_GLYPH[i], L.lw - gs * 0.42, gs * 0.58, gs, '#fff', on ? 0.42 : 0.26);
    ctx.restore();
    zaTextB(it.label, 26 * s, bh / 2 - (val ? 10 * s : 0), { font: ZA.fB(Math.max(14, 23 * s)), color: '#fff', sh: tsh });
    if (val) zaTextB(val, 26 * s, bh / 2 + 18 * s, { font: ZA.fB(Math.max(11, 15 * s)), color: on ? '#fff' : 'rgba(255,255,255,0.75)', sh: tsh });
    ctx.restore();
  });
  if (cur) { const bob = ZA.calm ? 0 : 2 * ZA.breathe(now / 1000, 1.2); zaCursor(cur[0] - (cur[2] === 'right' ? bob : 0), cur[1] - (cur[2] === 'down' ? bob : 0), cur[2], cur[2] === 'down' ? 30 : 26, cur[3] * E(360, 180)); }
  ctx.restore();
  backButton(() => zaMenuGo(st, () => { ZA.from = 'menu'; setScene(TitleScene); }, 1));
}
// Settings: the rows (SettingsScene.items) and the desktop screen are MENUS'; this draw is the phone list
ZA_DESC['Camera speed'] = 'How fast the camera turns, with the mouse or the right stick.';
SettingsScene.draw = function () {
  bgFill(); const C = zaC(), s = S(); zaHeader('SETTINGS');
  const w = C ? Math.min(460, VW - 40) : Math.min(680 * s + 80, VW * 0.8), y0 = C ? 56 : Math.max(110, 130 * s), items = this.items();
  this.st.bottom = C ? 10 : 54;
  drawMenu(items, this.st, VW / 2, y0, w, 64);
  hint(''); backButton(() => setScene(this.back || MenuScene), { top: C });
  // the prompts (visual-menus §2.6): Change on a row that cycles, Open on one that opens a screen
  const it = items[this.st.sel], pad = INPUT.usingPad;
  if (!C && it) { const E = zaEdges(); zaPrompts(it.cycle ? [[pad ? ['xbox_dpad'] : ['key_left', 'key_right'], 'Change']] : it.act ? [[[pad ? 'xbox_a' : 'key_enter'], 'Open']] : [], zaSlotR(E), E.B - 34 * E.u, E.u); }
};
ZA_DESC.Credits = 'Who made the icons and models.'; ZA_DESC['Controls'] = 'See every button and key.'; ZA_DESC.Fullscreen = 'Fill the whole screen. Esc or F11 leaves it.';
// Credits (PLAN F.P3; visual-front §5; VISUAL-PLAN §5 O24). Every item of public/CREDITS.txt, public/trainers/CREDITS.txt and
// public/assets/ui/icons/CREDITS.txt, plus the sources the build tools name (tools/fetch-home.mjs, fetch-sprites.mjs, the 2D original's
// build-dex / build-sfx / build-item-icons, package.json). The four CC BY items by title and author, then the CC0 line, as public/CREDITS.txt
// asks of this screen. Nothing here is guessed: a source the repo doesn't record (the Flowery theme) stays out until the user names it.
// The author line is the user's own (visual-front §5 content table): their public GitHub name. { name, tag (the licence pennant), glyph,
// lines (paragraphs), foot (links) }. The scene and its pieces are in FRONT
const ZA_CREDITS = [
  { name: 'PokeArena 3D', tag: 'GAME', glyph: 'ph-fill-game-controller', foot: 'Fan-made \u00B7 non-commercial \u00B7 not for sale', lines: [
    'A real-time 3D Pok\u00E9mon arena battler.',
    'Made by DingoDevYT.',
    'Built on PokeArena, the 2D original. A free fan project, not affiliated with or endorsed by Nintendo, Creatures, GAME FREAK or The Pok\u00E9mon Company.'] },
  { name: 'Pok\u00E9mon', tag: '\u00A9', glyph: 'ph-fill-heart', foot: 'pokeapi.co \u00B7 bulbapedia.bulbagarden.net', lines: [
    'Pok\u00E9mon is a trademark of Nintendo. Pok\u00E9mon, their names, models, cries and music are \u00A9 Nintendo / Creatures Inc. / GAME FREAK inc. / The Pok\u00E9mon Company.',
    'Portraits: Pok\u00E9mon HOME renders, from PokeAPI\u2019s sprites repository.',
    'Mega Evolution symbol \u00A9 Nintendo / Creatures / GAME FREAK, image via Bulbapedia.'] },
  { name: 'Pok\u00E9mon models', tag: '\u00A9', glyph: 'ph-fill-cube', foot: 'github.com/Lilothestitch16 \u00B7 github.com/Pokemon-3D-api', lines: [
    'Pok\u00E9mon HOME models and animations, from Lilothestitch16\u2019s Pokemon-HOME-GLB-Models and Pokemon-HOME-Unity-Models repositories.',
    'Scarlet / Violet model rips, and models from the Pokemon-3D-api project.',
    'All \u00A9 Nintendo / Creatures / GAME FREAK / The Pok\u00E9mon Company.'] },
  { name: '3D trainers', tag: '\u00A9', glyph: 'ph-fill-person-simple-run', foot: 'quaternius.com', lines: [
    'Pok\u00E9mon Masters EX trainer models \u00A9 2019-2020 DeNA Co., Ltd. / The Pok\u00E9mon Company / Nintendo / Creatures / GAME FREAK. Fan rips shared on The Models Resource; textures converted by Klohinx using jugol\u2019s tool.',
    'Animations: Universal Animation Library and Universal Animation Library 2 by Quaternius (CC0), retargeted onto each trainer.',
    'Portraits rendered from the Let\u2019s Go, Pikachu! / Eevee! trainer models.'] },
  { name: 'Arenas', tag: 'CC BY \u00B7 CC0', glyph: 'ph-fill-tree', foot: 'poly.pizza \u00B7 quaternius.com \u00B7 kaylousberg.com', lines: [
    '\u201CFountain\u201D by Poly by Google, \u201CParasol\u201D by Zsky, \u201CRed/White Beach Umbrella\u201D and \u201COrange Chaise Lounge Chair\u201D by S. Paul Michael (CC BY, via Poly Pizza).',
    'Also made with CC0 assets by Quaternius, Kay Lousberg, iPoly3D and Voxel_dev.',
    'Maps from Let\u2019s Go, Pikachu! / Eevee! and Wild Area props from Sword / Shield \u00A9 Nintendo / Creatures / GAME FREAK.'] },
  { name: 'Music & sound', tag: '\u00A9', glyph: 'ph-fill-music-notes', foot: 'Sounds and music \u00A9 their owners', lines: [
    // no-break spaces (\u00A0) hold each game's name together on one line
    'Battle music from the Pok\u00E9mon games: Black\u00A0/\u00A0White, Black\u00A02\u00A0/\u00A0White\u00A02, HeartGold\u00A0/\u00A0SoulSilver, X\u00A0/\u00A0Y, Omega\u00A0Ruby\u00A0/\u00A0Alpha\u00A0Sapphire, Sun\u00A0/\u00A0Moon and more.',
    'Menu music and move sounds from PMDO (Pok\u00E9mon Mystery Dungeon Origins).',
    'More move sounds: the Pok\u00E9mon SFX Attack Moves & Sound Effects Collection by BellBlitzKing.'] },
  { name: 'Icons', tag: 'CC BY \u00B7 MIT', glyph: 'ph-fill-star', foot: 'game-icons.net \u00B7 phosphoricons.com \u00B7 kenney.nl', lines: [
    'game-icons.net icons by Lorc, Carl Olsen, sbed and Delapouite (CC BY 3.0). Phosphor Icons (MIT).',
    'Pok\u00E9mon type icons by duiker101. Item icons from PokeSprite (msikma).',
    'Key prompts: Input Prompts Pixel by Kenney (CC0).'] },
  { name: 'Fonts', tag: 'OFL', glyph: 'ph-fill-text-aa', foot: 'SIL Open Font License 1.1 \u00B7 fonts.google.com', lines: [
    'Archivo by the Archivo Project Authors (Omnibus-Type).',
    'Barlow Semi Condensed by the Barlow Project Authors (Jeremy Tribby).',
    'M PLUS Rounded 1c. All three under the SIL Open Font License 1.1.'] },
  { name: 'Built with', tag: 'MIT \u00B7 APACHE', glyph: 'ph-fill-code', foot: 'threejs.org \u00B7 peerjs.com \u00B7 pokemonshowdown.com', lines: [
    'three.js, three.quarks and PeerJS (MIT).',
    'Battle data from Pok\u00E9mon Showdown, through @pkmn/dex (MIT).',
    'Draco mesh decoder by Google (Apache 2.0). Made with Vite and TypeScript.'] },
];
const CreditsScene = { back: null, st: { sel: 0 }, zaFramed: true };   // update and draw: FRONT (zaCreditsUpdate, zaCreditsDraw)

// ==== FRONT (VISUAL-PLAN F) ====
// The front door: the title, the main menu, the boot splash (docs/ui/visual-front.md; PLAN F.P0).

// Shadowed text baked once into a device-resolution canvas, then blitted: display text over art with no live shadowBlur pass (VISUAL-PLAN
// §1.5 allows 2 a menu frame). Keyed by everything that changes its pixels. While the face is still loading it draws live and keeps
// nothing, so a fallback face is never frozen in. The blit snaps to the device pixel grid when the transform is the plain DPR scale plus
// a translation, so it lands as crisp as a fillText. o: font, color, align ('left'), base (textBaseline, 'middle'), track (px), sh:
// [color, blur, offset y] in CSS px (shadowBlur and its offsets ignore the transform, so the DPR is applied here, as CSS text-shadow).
const _zaTB = new Map();
function zaTextB(s, x, y, o) {
  s = zaPk(String(s));
  const d = (typeof DPR === 'number' && DPR) || 1, al = o.align || 'left', bl = o.base || 'middle', tr = o.track || 0, sh = o.sh;
  const paint = (g, px, py) => {
    g.font = o.font; g.letterSpacing = tr + 'px'; g.textAlign = al; g.textBaseline = bl; g.fillStyle = o.color;
    if (sh) { g.shadowColor = sh[0]; g.shadowBlur = sh[1] * d; g.shadowOffsetX = 0; g.shadowOffsetY = sh[2] * d; }
    g.fillText(s, px, py);
  };
  const key = [s, o.font, o.color, al, bl, tr, sh, d, ZA.fontGen].join('|');   // premium C2: a font arriving re-bakes
  let e = _zaTB.get(key);
  if (!e) {
    if (document.fonts && !document.fonts.check(o.font, s)) { ctx.save(); paint(ctx, x, y); ctx.restore(); ctx.letterSpacing = '0px'; return; }
    ctx.save(); ctx.font = o.font; ctx.letterSpacing = tr + 'px'; ctx.textAlign = al; ctx.textBaseline = bl; const m = ctx.measureText(s); ctx.restore(); ctx.letterSpacing = '0px';
    const p = sh ? 1.5 * sh[1] + Math.abs(sh[2]) + 2 : 2, ox = Math.ceil((m.actualBoundingBoxLeft + p) * d), oy = Math.ceil((m.actualBoundingBoxAscent + p) * d);   // a blur reaches 3 sigma = 1.5 x shadowBlur
    const cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = Math.max(1, ox + Math.ceil((m.actualBoundingBoxRight + p) * d)); cv.height = Math.max(1, oy + Math.ceil((m.actualBoundingBoxDescent + p) * d));
    g.setTransform(d, 0, 0, d, ox, oy); paint(g, 0, 0);
    if (_zaTB.size > 63) _zaTB.clear();
    _zaTB.set(key, e = { cv, ox, oy });
  }
  const t = ctx.getTransform();
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0)';
  if (!t.b && !t.c && Math.abs(t.a - d) < 1e-9 && Math.abs(t.d - d) < 1e-9) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(e.cv, Math.round(t.a * x + t.e) - e.ox, Math.round(t.d * y + t.f) - e.oy); }
  else ctx.drawImage(e.cv, x - e.ox / d, y - e.oy / d, e.cv.width / d, e.cv.height / d);
  ctx.restore();
}
// the menu's card and tile gradients, kept per size and state (each is built in its card's own coordinates)
const _zaGr = new Map();
function zaGrad(key, make) { let g = _zaGr.get(key); if (!g) { if (_zaGr.size > 31) _zaGr.clear(); _zaGr.set(key, g = make()); } return g; }

// The brand lockup (visual-front §3c; the static part of F.P1's zaLogo, brought forward so the boot splash fades straight into it).
// "POKEARENA" in the wide caps at 76u, tracked 0.04 em, white with the §1.5 soft shadow, its first stem on the content edge x 96; the "3D"
// pennant (#1fd9ff, 98 x 52u, point 0.36h) 16u after the word with "3D" in ink at 40u; the kicker, a 56u hairline at 70% and "REAL-TIME
// POKÉMON BATTLES" at 20u tracked 0.2 em, 85% white, centred on y 173. index.html's #boot .mark is the same lockup in CSS: this copies
// its geometry (a line-height 1 box whose top is y 74, so the cap top sits on 84; the pennant centred on that box) and its side-bearing
// pull, ZA_LOGO_LSB. Keep the two in step. a: alpha; dx: the Back entrance's slide. F.P1: o.k scales the lockup about its anchor (the
// content edge x 96, the cap top) and o.cap moves that cap top (frame units): the title pose is k 1, cap 84; the main menu's header pose
// k 0.4, cap 44 (visual-front §3c, §4c), and the title morphs between the two over 280 ms. o.kicker is the kicker's alpha (hidden in the
// header pose). Every piece is baked once at its largest size (zaTextB's caches at k 1) and blitted scaled, so the header pose and the
// morph cost no live shadow pass (ui-code #18); at k 1 on the cap 84 the transform is a plain translation and the pixels are exactly the
// boot splash's.
const ZA_LOGO_LSB = 0.076;   // P's left side bearing in the display face, in em. #boot .mark pulls back the same .076em. Re-fit for K1.2: Archivo Expanded 800's P measures .078em, 0.15 px off at 76u, so both stay
const _zaLogoM = {};
function zaLogo(F, a = 1, dx = 0, o = {}) {
  if (a <= 0) return;
  const k = o.k ?? 1, cap = o.cap ?? 84, ka = o.kicker ?? 1;
  if (k !== 1 || cap !== 84) { ctx.save(); ctx.translate(F.X(96) + dx, F.Y(cap)); ctx.scale(k, k); ctx.translate(-F.X(96), -F.Y(84)); zaLogo(F, a, 0, { kicker: ka }); ctx.restore(); return; }
  const u = F.u, fs = 76 * u, font = ZA.fD(fs), f3 = ZA.fD(40 * u), tr = 0.04 * fs;
  let M = _zaLogoM[font + '|' + ZA.fontGen];
  if (!M) {   // the word's advance, and the face's ascent and descent in em (unrounded: measured at 1000px), as CSS lays the line box out
    ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = font; ctx.letterSpacing = tr + 'px'; const w = ctx.measureText('POKEARENA').width;
    ctx.letterSpacing = '0px'; ctx.font = ZA.fD(1000); const big = ctx.measureText('POKEARENA'); ctx.restore(); ctx.letterSpacing = '0px';
    M = { w, a: big.fontBoundingBoxAscent / 1000, d: big.fontBoundingBoxDescent / 1000 };
    if (!document.fonts || (document.fonts.check(font, 'POKEARENA') && document.fonts.check(f3, '3D'))) _zaLogoM[font + '|' + ZA.fontGen] = M;   // a fallback face's metrics are not kept
  }
  const lb = (y, h, f) => y + (h - (M.a + M.d) * f) / 2 + M.a * f;   // the baseline CSS gives f px text in a box of height h at y (line-height 1, centred)
  const x = F.X(96) - ZA_LOGO_LSB * fs + dx, top = F.Y(74), base = lb(top, fs, fs);
  const pw = 98 * u, ph = 52 * u, pt = 0.36 * ph, px = x + M.w - tr + 16 * u, py = top + (fs - ph) / 2;   // M.w ends with one tracking step, as the CSS box does
  ctx.save(); ctx.globalAlpha *= a;
  zaTextB('POKEARENA', x, base, { font, color: '#fff', base: 'alphabetic', track: tr, sh: ['rgba(1,22,51,0.6)', 20 * u, 5 * u] });
  ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + pw - pt, py); ctx.lineTo(px + pw, py + ph / 2); ctx.lineTo(px + pw - pt, py + ph); ctx.lineTo(px, py + ph); ctx.closePath();
  ctx.fillStyle = ZA.accent; ctx.fill();
  zaTextB('3D', px + (pw - pt) / 2, lb(py + (ph - 40 * u) / 2, 40 * u, 40 * u), { font: f3, color: ZA.ink, align: 'center', base: 'alphabetic' });   // centred in the body, as the CSS flex box centres it
  if (ka <= 0) { ctx.restore(); return; }
  ctx.globalAlpha *= Math.min(1, ka);
  const kf = zaC() ? Math.max(12, 20 * u) : 20 * u, ky = F.Y(173), kx = F.X(96) + dx, lw = Math.max(1, 2 * u);   // phones: a 12 px floor
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(kx, ky - lw / 2, 56 * u, lw);
  zaTextB('REAL-TIME POK\u00C9MON BATTLES', kx + 68 * u, ky + u, { font: ZA.fB(kf), color: 'rgba(255,255,255,0.85)', track: 0.2 * kf, sh: ['rgba(1,22,51,0.6)', 8 * u, 2 * u] });
  ctx.restore();
}

// The start prompt (front §3c's zaPrompt, named zaStartPrompt by VISUAL-PLAN §5 O10), brought forward with the lockup: the device's
// confirm glyph and "Start" ("Tap to start" on touch) in the label face at 28u, white with a soft shadow, centred on (768, 768), where
// the boot spinner turned. No pill and no pulse: hairlines 24u out on both sides breathe, 96 to 120u long and 0.25 to 0.6 alpha over
// 1.8 s, and the words stay still. Reduced motion holds the hairlines at full. F.P1: press (s since Start, else -1) pops the group 1 →
// 1.08 → 1 over 0.21 s; while the sound is still locked and a pad is in hand (a pad press is no user activation, so the browser keeps the
// audio muted) a line under it asks for a click or a key (audio-audit §4.6)
const zaAudioLocked = () => typeof AUDIO !== 'undefined' && !!(AUDIO.locked ?? (navigator.userActivation ? !navigator.userActivation.hasBeenActive : false));
function zaStartPrompt(F, a = 1, dx = 0, now = zaUiNow(), press = -1) {
  if (a <= 0) return;
  const u = F.u, C = zaC(), touch = zaTouch(), gl = touch ? null : INPUT.usingPad ? 'xbox_a' : 'key_enter', s = touch ? 'Tap to start' : 'Start';
  const fs = C ? 16 : 28 * u, font = ZA.fB(fs), gh = C ? 22 : 32 * u, gw = gl ? iconW(gl, gh) : 0, gap = gl ? Math.max(6, 10 * u) : 0;
  ctx.save(); ctx.font = font; ctx.letterSpacing = '0px'; const tw = ctx.measureText(s).width; ctx.restore();
  const W = gw + gap + tw, x0 = F.X(768) + dx - W / 2, y = F.Y(768), g = 24 * u, lw = Math.max(1, 2 * u);
  const br = ZA.calm ? 1 : ZA.breathe(now / 1000, 1.8), len = (96 + 24 * br) * u;
  ctx.save(); ctx.globalAlpha *= a;
  ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.35 * br})`; ctx.fillRect(x0 - g - len, y - lw / 2, len, lw); ctx.fillRect(x0 + W + g, y - lw / 2, len, lw);
  if (press >= 0 && !ZA.calm) { const k = 1 + 0.08 * Math.sin(ZA.c01(press / 0.21) * Math.PI), cx = x0 + W / 2; ctx.translate(cx, y); ctx.scale(k, k); ctx.translate(-cx, -y); }
  if (gl) icon(gl, x0, y, gh, 'left');
  zaTextB(s, x0 + gw + gap, y + u, { font, color: '#fff', sh: ['rgba(1,22,51,0.55)', 6 * u, 2 * u] });
  ctx.restore();
  if (!touch && INPUT.usingPad && zaAudioLocked()) {
    ctx.save(); ctx.globalAlpha *= a * 0.7; ctx.font = ZA.fBR(C ? 12 : 17 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
    ctx.fillText('Click or press a key for sound', F.X(768) + dx, y + (C ? 24 : 40 * u)); ctx.restore();
  }
}

// The title's navy grades behind the logo and the prompt (front §3d.2: 0.55 over the top 30%, 0.7 over the bottom 34%; the old 0.75 / 0.85
// dimmed 78% of the attract, T8). index.html's #boot::before paints the same two. Kept per window height.
const _zaTG = { h: -1, top: null, bot: null };
function zaTitleGrades() {
  if (_zaTG.h !== VH) {
    let g = ctx.createLinearGradient(0, 0, 0, VH * 0.3); g.addColorStop(0, ZA.scrim(0.55)); g.addColorStop(1, ZA.scrim(0)); _zaTG.top = g;
    g = ctx.createLinearGradient(0, VH * 0.66, 0, VH); g.addColorStop(0, ZA.scrim(0)); g.addColorStop(1, ZA.scrim(0.7)); _zaTG.bot = g; _zaTG.h = VH;
  }
  ctx.fillStyle = _zaTG.top; ctx.fillRect(0, 0, VW, VH * 0.3); ctx.fillStyle = _zaTG.bot; ctx.fillRect(0, VH * 0.66, VW, VH * 0.34);
}

// The title's update (visual-front §3d.1, T4). The attract loop below is ui.js's, unchanged; the start is edge-triggered. The original
// also started on MOUSE.down, a level: the click on the main menu's Back that opened this screen was still held on the title's next
// update, so it went straight back to the menu and only Esc worked. Now a key or pad press starts (an edge), and so does a click that
// began on this screen: through the full-screen hot rect TitleScene.draw registers, or MOUSE.hit when resolveHot is off (it ignores the
// mouse while a pad, a phantom one included, is in use). Nothing starts in the first 0.25 s, so the second press of a double Esc or of a
// double-click on Back doesn't bounce either, and makes no sound; a key still held after that is no edge and never fires.
// F.P2: the attract loop (visual-front §3c-3d; ui.js's prep / card / begin / nextReady kept, its VS card and fades retired):
//   load   the ground, the logo and the prompt until the first pair has loaded
//   close  0.3 s: the bands shut over whatever is behind (the ending bout keeps running); then begin() attaches the next arena behind them
//   card   1.8 s: the bands open to 104u on the new arena (sim frozen, the camera drifting), the marquee riding their edges
//   go     0.3 s: the bands slide off as the bout starts
//   play   up to 18 s, or the KO + 0.8 s, and the next pair is ready: close again (not ready: the bout keeps going)
// B.demoAerial is set through the card: the seam for lane 3D's aerial camera (front §3d.4; battle3d.ts films the demo with orbit() until
// it reads the flag). Phases run on the scene's dt (the sim's clamped step), so a hitch while the new arena attaches pauses them, never skips
TitleScene.update = function (dt) {
  this.t += dt;
  // F.P1: Start plays the 280 ms leave (the logo morphs into the menu's header, TitleScene.draw) while the attract keeps running behind it
  if (this.zaLv != null) { if (zaUiNow() - this.zaLv >= (ZA.calm ? 120 : 280)) { this.zaLv = null; ZA.from = 'title'; ZA.dir = -1; setScene(MenuScene); return; } }
  else if (this.t > 0.25 && (okHit() || INPUT.hit('START') || MOUSE.hit)) { MOUSE.hit = false; zaTitleGo(); }
  const m = this.mode, live = !!(this.zaLive && B && B.demo);
  if (m === 'load') { if (this.nextReady) zaTitleClose(this); return; }
  if (m === 'close') {
    this.ph += dt; if (live) { this.clock += dt; updateBattle(dt); }
    if (this.ph >= 0.3) { this.begin(); this.zaLive = true; this.mode = 'card'; this.ph = 0; this.fade = 0; B.demoAerial = true; }
    return;
  }
  if (m === 'card') { this.ph += dt; if (this.ph >= 1.8) { this.mode = 'go'; this.ph = 0; if (B) B.demoAerial = false; } return; }
  if (!live) { this.mode = 'load'; return; }   // nothing to play (a stale mode): wait for the next pair on the ground
  this.clock += dt; updateBattle(dt);
  if (m === 'go') { this.ph += dt; if (this.ph >= 0.3) this.mode = 'play'; }
  else if ((this.clock > 18 || (B.over && B.endT > 0.8)) && this.nextReady) zaTitleClose(this);
};
// into the close: ui.js's card() takes the loaded pair (cur, duo) and starts loading the one after; the marquee strings come from it
function zaTitleClose(sc) {
  sc.card();
  const nm = m => zaName(DEX.species[toId(m.species)] || { name: m.species }).toUpperCase();
  sc.zaTop = `${nm(sc.duo[0])}  VS  ${nm(sc.duo[1])} `;
  sc.zaBot = String((sc.cur.arena && sc.cur.arena.name) || 'POKEARENA').toUpperCase() + ' ';
  sc.mode = 'close'; sc.ph = 0;
}
function zaTitleGo() { if (TitleScene.zaLv != null) return; zaSfx('confirm'); TitleScene.zaLv = zaUiNow(); }
function zaTitleStart() { if (SCENE === TitleScene && TitleScene.t > 0.25) zaTitleGo(); }
// zaT0 / zaIn: the logo and prompt's entrance (TitleScene.draw). The first visit has none: the boot splash is still up, and it fades
// straight into them. A later one (Back from the menu) grows the logo out of the menu's header (zaMorph, F.P1), or under reduced motion
// plays §2.5's Back entrance, never the forward one. zaLive: a bout of this visit is attached (a demo battle left from an earlier visit
// is never drawn; the title waits on the ground for its own first pair)
{ const enter0 = TitleScene.enter; TitleScene.enter = function () {
  enter0.call(this); this.zaT0 = zaUiNow(); this.zaLv = null; this.zaLive = false; this.ph = 0; if (B) B.demoAerial = false;
  this.zaMorph = ZA.from === 'menu' && !ZA.calm ? zaUiNow() : null; ZA.from = null;
  this.zaIn = this.zaMorph == null && !document.getElementById('boot');
}; }

// The attract splash (front §3c; za_battleclub-wildzone3.jpg): the kit's shutter bands, hard rgba(11,11,15,0.9) from the top and bottom
// edges, with the hollow gold marquee straddling their inner edges by ~40% of its cap (zaShutterP: the strings drift 70u/s in opposite
// directions and fade as the bands meet, so the shut pose is clean). Band height: close VH/2 · easeInCubic over 0.3 s; card from shut to
// 104u over 0.15-0.55 s (easeInOutCubic); go 104u → 0 over 0.3 s (easeInCubic). Reduced motion: no slide and no drift, fades only (the
// shut pose fades in, the open pose shows through it fading out, the bands fade away)
function zaTitleSplash(sc) {
  const u = zaFrame().u, m = sc.mode, ph = sc.ph || 0, half = VH / 2, open = 104 * u, top = sc.zaTop || '', bot = sc.zaBot || '';
  if (ZA.calm) {
    const k = m === 'close' ? ZA.c01(ph / 0.3) : m === 'go' ? 1 - ZA.c01(ph / 0.12) : 1;
    ctx.save(); ctx.globalAlpha *= k;
    if (m === 'close') zaShutterP(half, '', '', 0);
    else { zaShutterP(open, top, bot, 0); const c = m === 'card' ? 1 - ZA.c01((ph - 0.15) / 0.12) : 0; if (c > 0) { ctx.globalAlpha *= c; ctx.fillStyle = ZA.band; ctx.fillRect(0, open, VW, VH - 2 * open); } }
    ctx.restore(); return;
  }
  const h = m === 'close' ? half * ZA.eIn(ph / 0.3) : m === 'card' ? half + (open - half) * ZA.eInOut((ph - 0.15) / 0.4) : open * (1 - ZA.eIn(ph / 0.3));
  if (m !== 'go') { zaShutterP(h, top, bot, sc.t); return; }
  // go: the strings fade over the first 120 ms while the bare bands slide off, so the returning logo and prompt never cross them
  zaShutterP(h, '', '', sc.t);
  const k = Math.min(1, h / open) * (1 - ZA.c01(ph / 0.12)), drift = sc.t * 70 * u;
  if (k > 0.01) { zaMarquee(top, h + 60 * u, 186 * u, drift, k); zaMarquee(bot, VH - h + 94 * u, 186 * u, -drift, k); }
}
// the title's corner line (front §3c, T11): the fan notice, right-aligned on the content edge at y 840, fine print (14u, 45% white).
// It comes and goes with the prompt
function zaTitleCorners(F, a = 1) {
  if (a <= 0) return;
  const u = F.u, fs = zaC() ? Math.max(11, 14 * u) : 14 * u;
  ctx.save(); ctx.globalAlpha *= a * 0.45; ctx.font = ZA.fBR(fs); ctx.letterSpacing = '0px'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  ctx.fillText(ZA_FAN, zaC() ? VW - 12 : F.X(1488), zaC() ? VH - 12 : F.Y(840)); ctx.restore();
}
const ZA_FAN = 'Fan-made and non-commercial. Pok\u00E9mon \u00A9 Nintendo / Creatures / GAME FREAK.';

// Boot splash (flow-audit R9). index.html's #boot shows the lockup and a spinner on the ground from the first paint, so the page is never
// blank while the scripts and the 3D renderer start. It fades out (0.2 s) once the game has drawn a frame with a scene up (SCENE set,
// then lastT, which frame() stamps, has moved on), so the canvases are never seen empty, and it fades straight into the title's same
// lockup. If 3D can't start, BOOT never runs and the splash stays; a reason goes into #boot-msg, never into #boot itself (that would wipe
// the lockup). If BOOT does run after a failure, the splash leaves with the first frame, so the title must carry the reason (NET).
// On a cold load it also waits for the lockup's face, so the canvas under it isn't still drawing fallback letters; at most 2 s, so a face
// that failed to load can't hold it. A self-clearing poller rather than a window.BOOT wrapper: NET owns the only one.
{
  let seen = null, t0 = 0;
  const poll = setInterval(() => {
    const el = document.getElementById('boot');
    if (!el) { clearInterval(poll); return; }
    if (typeof SCENE === 'undefined' || !SCENE) return;
    if (seen === null) { seen = lastT; return; }
    if (lastT === seen) return;
    t0 = t0 || performance.now();   // the first frame
    if (document.fonts && !document.fonts.check(ZA.fD(76), 'POKEARENA') && performance.now() - t0 < 2000) return;
    clearInterval(poll); el.classList.add('out'); setTimeout(() => el.remove(), 260);   // #boot.out fades over 0.2 s
  }, 50);
}

// ---- the main menu as Z-A's Link Play hub (PLAN F.P1; visual-front §4c-4d; za_za-clubmenu.jpg) ----
// On the 1536×864 frame: two hero cards 422×528 at x 96 and 540, y 180, their art breaking out of the top edge; four tiles 452×122 at
// x 988 (rows 180 / 315 / 451 / 586: Adventure, Profile, Team Builder, Settings) with filled glyphs (Adventure: your bust) cropped by
// their edges; the Quick battle news bar over the tiles (only once a fight has saved a setup); the brand lockup as the header; the
// description on 754 and Back on 830. Lit and unlit differ by fill alone, nothing scales on selection, one lime cursor. Phones keep
// zaMenuCompact. Items: ui.js's five, then Adventure (5), then Quick battle (6, when there is one)
const ZA_MENU = { cardX: [96, 540], cardY: 180, cardW: 422, cardH: 528, tileX: 988, tileW: 452, tileH: 122, tileY: [180, 315, 451, 586], qb: [1118, 115, 322, 41] };
const ZA_MENU_ROWS = [5, 2, 3, 4];   // the tile column, top to bottom, as item indices
const ZA_MENU_ADV = 5;
// card art, back to front: the hero Pokémon (breaks the top), the trainer bust (cut by the card's foot), the partner (never over the
// trainer's face). Boxes in card units: x, y the top-left as fractions of w and h, s the side as a fraction of w (front §4c, tuned
// against captures: the trainers face into the card, the partners sit at their shoulder)
const ZA_MENU_CARDS = [
  { title: ['CPU', 'BATTLES'], sub: () => `VS ${TRAINERS.length} TRAINERS`, art: [{ mon: 'charizard', x: 0.30, y: -0.25, s: 0.92 }, { trainer: 'me', x: -0.06, y: 0.255, s: 0.94 }, { mon: 'pikachu', x: 0.63, y: 0.48, s: 0.36 }] },
  { title: ['ONLINE', 'BATTLES'], sub: () => 'PUBLIC LOBBY \u00B7 PRIVATE CODE', art: [{ mon: 'gyarados', x: 0.20, y: -0.13, s: 0.96 }, { trainer: 'blue', x: 0.12, y: 0.255, s: 0.94, flip: true }, { mon: 'lapras', x: -0.05, y: 0.49, s: 0.42 }] },
];
const ZA_TILE_GLYPH = { 2: 'ph-fill-identification-card', 3: 'ph-fill-users-three', 4: 'ph-fill-gear-six', 5: 'ph-fill-tree' };
// the header each item opens, for the handoff (premium D4): the child's zaHeader travels from the item's label to (96, 55)
const ZA_MENU_HEAD = ['BATTLE SETUP', 'PLAY ONLINE', 'PROFILE', 'MY TEAMS', 'SETTINGS'];   // the child's header, or its active tab (zaTabs)
// Quick battle (flow R11): the saved setup, read once per visit (no storage read per frame). null until a fight has saved one (§6 Q11)
function zaQuickInfo() {
  const c = MenuScene._qb; if (c && c.n === ZA.sceneN) return c.v;
  const sv = STORE.get('setup', null); let v = null;
  if (sv && typeof TRAINERS !== 'undefined' && TRAINERS.length) {
    const tr = TRAINERS[clamp(sv.opp | 0, 0, TRAINERS.length - 1)], d = clamp(sv.diff | 0, 0, DIFFS.length - 1), tier = String(d ? DIFFS[d] : tr.difficulty || 'normal');
    const ar = sv.arena >= 0 && ARENAS[sv.arena] ? ARENAS[sv.arena].name : 'Random arena';
    v = { tr, tier: tier[0].toUpperCase() + tier.slice(1), ar };
  }
  MenuScene._qb = { n: ZA.sceneN, v }; return v;
}
// go() indexes savedTeams() and TRAINERS directly: clamp the saved setup first (a team or trainer may be gone since)
function zaQuickBattle() {
  const st = SetupScene.st, teams = savedTeams(); Object.assign(st, STORE.get('setup', {}), { sel: 0 });
  st.team = clamp(st.team | 0, 0, teams.length - 1); st.lead = clamp(st.lead | 0, 0, teams[st.team].mons.length - 1);
  st.opp = clamp(st.opp | 0, 0, TRAINERS.length - 1); st.diff = clamp(st.diff | 0, 0, DIFFS.length - 1); st.weather = clamp(st.weather | 0, 0, WEATHERS.length - 1);
  if (!(st.arena >= 0 && st.arena < ARENAS.length)) st.arena = -1;
  SetupScene.go();
}
{ const items0 = MenuScene.items;
  MenuScene.items = function () {
    const it = items0.call(this);
    it[0].desc = 'Fight a CPU trainer in a real-time arena battle.'; it[1].desc = 'Battle other players with a public lobby or a private code.';
    it[2].sub = zaYouName() || 'Set your name'; it[2].desc = 'Your name, portrait and 3D trainer.';   // no "Profile / You" (flow F21, R18)
    it[3].desc = 'Build and edit your teams of six.'; it[4].desc = 'Camera, audio, controls and credits.';
    it.push({ label: 'Adventure', sub: 'Cirra', desc: 'Set out as your own trainer: walk Cirra, meet its people and battle along the way.',
      act: () => { if (window.R3D && R3D.adventure && typeof R3D.adventure.start === 'function') R3D.adventure.start(); else { zaToast('Adventure is still loading.'); zaSfx('deny'); } } });
    const q = !zaC() && zaQuickInfo();
    if (q) it.push({ label: 'Quick battle', sub: `vs ${q.tr.name}`, desc: `vs ${q.tr.title} ${q.tr.name} \u00B7 ${q.tier} \u00B7 ${q.ar}. Your last setup, straight into the fight.`, act: zaQuickBattle });
    return it;
  };
}
// where an item's label is drawn (the handoff's start): the card title block, or the tile label
function zaMenuLabel(i, it) {
  const F = zaFrame(), u = F.u;
  if (i <= 1) return { x: F.X(ZA_MENU.cardX[i] + 211), y: F.Y(180 + 528 - 74), size: 36 * u };
  const k = ZA_MENU_ROWS.indexOf(i);
  if (k >= 0) return { x: F.X(988 + 24) + zaW(zaPk(it.label), ZA.fB(26 * u)) / 2, y: F.Y(ZA_MENU.tileY[k] + ZA_MENU.tileH / 2 - (it.sub ? 11 : 0)), size: 26 * u };
  return null;
}
// confirm an item: the press dip (0.97, 120 ms), the exit (§2.5), then its act with the header handoff written as the child arrives
function zaMenuPick(sc, i) {
  const st = sc.st, it = sc.items()[i]; if (!it || !it.act || st.leave) return;
  st.sel = i; st.press = { i, t0: zaUiNow() };
  const lab = !zaC() && ZA_MENU_HEAD[i] ? zaMenuLabel(i, it) : null;
  zaMenuGo(st, () => { if (lab) ZA.handoff = { title: ZA_MENU_HEAD[i], x: lab.x, y: lab.y, size: lab.size, t0: ZA.now() }; it.act(); }, -1);
}
const zaMenuBack = st => zaMenuGo(st, () => { ZA.from = 'menu'; setScene(TitleScene); }, 1);
// spatial navigation (front §4d.2, flow R18): Left / Right between the cards and the tile column (Right from ONLINE returns to the last
// tile row), Up / Down within the column and onto the news bar; Up and Down on a card do nothing. A move ticks only when the focus
// moves; a fresh press against an edge denies (ui-code #23)
MenuScene.update = function () {
  const st = this.st; if (st.leave) return;
  const items = this.items(), qb = items.length > ZA_MENU_ADV + 1 ? ZA_MENU_ADV + 1 : -1, d = INPUT.menu, s0 = st.sel, R = ZA_MENU_ROWS, k = R.indexOf(st.sel);
  if (!items[st.sel]) st.sel = 0;
  if (!R.includes(st.row)) st.row = R[0];
  if (d === 'left') st.sel = st.sel <= 1 ? 0 : 1;
  else if (d === 'right') st.sel = st.sel === 0 ? 1 : st.sel === 1 ? st.row : st.sel;
  else if (d === 'up') st.sel = k === 0 && qb > 0 ? qb : k > 0 ? R[k - 1] : st.sel;
  else if (d === 'down') st.sel = st.sel === qb ? R[0] : k >= 0 && k < R.length - 1 ? R[k + 1] : st.sel;
  if (R.includes(st.sel)) st.row = st.sel;
  if (d) { if (st.sel !== s0) zaSfx('move'); else if (INPUT.menuFresh) zaSfx('deny'); }
  if (okHit()) zaMenuPick(this, st.sel);
  else if (qb > 0 && (INPUT.hit('X') || INPUT.hit('MEGA'))) zaMenuPick(this, qb);   // F / pad X from anywhere on the menu
  if (backHit()) zaMenuBack(st);
};
MenuScene.zaFramed = true;
MenuScene.draw = function () {
  if (zaC()) return zaMenuCompact.call(this);
  const F = zaFrame(), u = F.u, st = this.st, items = this.items(), V = zaVisit(st), E = V.E, T = V.T, un = V.now, calm = ZA.calm;
  if (st._fn !== ZA.sceneN) { st._fn = ZA.sceneN; st.fromTitle = ZA.from === 'title'; ZA.from = null; st.lit = []; st.press = null; st.cur = null; st.dI = -1; }
  const qb = items.length > ZA_MENU_ADV + 1 ? ZA_MENU_ADV + 1 : -1; if (!items[st.sel]) st.sel = 0;
  const sel = st.sel, X = F.X, Y = F.Y, M = ZA_MENU;
  // pops (§1.7 art): easeOutBack(1.2) from its delay; the Back entrance, reduced motion and a hurried entrance go straight to E
  const pop = (d, dur) => calm || V.back ? E(d, dur) : Math.max(V.k, ZA.eBack(ZA.c01((T - d) / dur), 1.2));
  const kd = 1 - Math.exp(-zaDt() / 0.06);
  for (let i = 0; i < items.length; i++) { const t = i === sel ? 1 : 0; st.lit[i] = calm ? t : (st.lit[i] || 0) + (t - (st.lit[i] || 0)) * kd; }
  const dip = i => { if (!st.press || st.press.i !== i) return 1; return 1 - 0.03 * Math.sin(Math.PI * ZA.c01((un - st.press.t0) / 120)); };
  bgFill();
  // the header lockup (zaLogo k 0.4). Arriving from the title it is already in place (the logo has just morphed into it); on Back it stays
  // put while the rest leaves, so the title grows it back out of the same spot
  const back = !!(st.leave && st.leave.dir > 0), la = st.fromTitle ? 1 : E(0, 0.2), logo = () => zaLogo(F, la, st.fromTitle || calm ? 0 : -16 * u * (1 - la), { k: 0.4, cap: 44, kicker: 0 });
  if (back) logo();
  ctx.save();
  if (zaExit(st, u)) { ctx.restore(); return; }
  if (!back) logo();
  // ---- the two hero cards
  for (let i = 0; i < 2; i++) {
    const c = ZA_MENU_CARDS[i], x = X(M.cardX[i]), y = Y(M.cardY), w = M.cardW * u, h = M.cardH * u, d = i ? 0.11 : 0.04, fa = E(d, 0.32), aa = E(d + 0.06, 0.2), ap = pop(d + 0.06, 0.34), lit = st.lit[i];
    hot(x, y, w, h, { hover: () => { if (!st.leave) st.sel = i; }, click: () => zaMenuPick(this, i) });
    ctx.save(); ctx.globalAlpha *= fa; if (!calm) ctx.translate(0, (1 - fa) * 24 * u);
    const k = dip(i); if (k !== 1) { ctx.translate(x + w / 2, y + h / 2); ctx.scale(k, k); ctx.translate(-(x + w / 2), -(y + h / 2)); }
    zaArtCard(x, y, w, h, { lit, title: c.title, sub: c.sub(), art: (ax, ay, aw, ah) => {
      const bob = calm ? 0 : 2 * u * Math.sin(T * Math.PI * 2 / 3.2) * lit, s = 0.96 + 0.04 * ap, cx = ax + aw / 2, by = ay + ah;
      ctx.save(); ctx.globalAlpha *= aa; ctx.translate(cx, by + (calm ? 0 : (1 - ap) * 40 * u) + bob); ctx.scale(s, s); ctx.translate(-cx, -by);
      for (const p of c.art) {
        const src = p.mon ? null : zaBustSrc(p.trainer), im = p.mon ? portrait(p.mon) : src && img(src); if (!im || !im.naturalWidth) continue;
        const bx = ax + p.x * aw, bY = ay + p.y * ah, bs = p.s * aw;
        if (p.flip) { ctx.save(); ctx.translate(bx + bs, bY); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, bs, bs); ctx.restore(); } else ctx.drawImage(im, bx, bY, bs, bs);
      }
      ctx.restore();
    } }, u);
    ctx.restore();
  }
  // ---- the tile column
  ZA_MENU_ROWS.forEach((i, k) => {
    const it = items[i], x = X(M.tileX), y = Y(M.tileY[k]), w = M.tileW * u, h = M.tileH * u, ta = E(0.15 + 0.06 * k, 0.28); if (!it) return;
    hot(x, y, w, h, { hover: () => { if (!st.leave) st.sel = i; }, click: () => zaMenuPick(this, i) });
    ctx.save(); ctx.globalAlpha *= ta; if (!calm) ctx.translate((1 - ta) * 40 * u, 0);
    const kk = dip(i); if (kk !== 1) { ctx.translate(x + w / 2, y + h / 2); ctx.scale(kk, kk); ctx.translate(-(x + w / 2), -(y + h / 2)); }
    zaLinkTile(x, y, w, h, { lit: st.lit[i], glyph: ZA_TILE_GLYPH[i], bust: i === ZA_MENU_ADV ? zaBustSrc('me') : null, label: it.label, sub: it.sub, gdx: calm ? 0 : (1 - ta) * 20 * u }, u);
    ctx.restore();
  });
  // ---- Quick battle: the news bar (VISUAL-PLAN §2.1) with its key, only once a fight has saved a setup
  if (qb > 0) {
    const it = items[qb], x = X(M.qb[0]), y = Y(M.qb[1]), w = M.qb[2] * u, h = M.qb[3] * u, qa = E(0.12, 0.28);
    hot(x, y, w, h, { hover: () => { if (!st.leave) st.sel = qb; }, click: () => zaMenuPick(this, qb) });
    ctx.save(); ctx.globalAlpha *= qa; if (!calm) ctx.translate((1 - qa) * 40 * u, 0);
    zaNewsBar(x, y, w, h, INPUT.usingPad ? 'xbox_x' : 'key_f', it.label, it.sub, st.press && st.press.i === qb ? ZA.c01(1 - (un - st.press.t0) / 160) : 0, u);
    ctx.restore();
  }
  // ---- the cursor: down above a card, right at a tile's or the bar's left edge. It arrives at +380 ms (§1.7); on a move it re-pops at
  // the target (140 ms easeOutBack, 6u along its axis); idle it bobs 3u
  {
    const row = ZA_MENU_ROWS.indexOf(sel);
    const tg = sel <= 1 ? [X(M.cardX[sel] + 211), Y(M.cardY + 12), 'down'] : row >= 0 ? [X(M.tileX + 12), Y(M.tileY[row] + M.tileH / 2), 'right'] : [X(M.qb[0] - 4), Y(M.qb[1] + 20.5), 'right'];
    if (!st.cur || st.cur.i !== sel) st.cur = { i: sel, t0: st.cur ? un : -1e9 };
    const kc = ZA.c01((un - st.cur.t0) / 140), cp = calm ? 1 : ZA.eBack(kc), ar = pop(0.38, 0.18), along = calm ? 0 : 6 * u * (1 - ZA.ease(kc)) + 3 * u * ZA.breathe(T, 1.2);
    const cs = 45 * u * (0.6 + 0.4 * Math.min(cp, ar));
    zaCursor(tg[0] - (tg[2] === 'right' ? along : 0), tg[1] - (tg[2] === 'down' ? along : 0), tg[2], cs, E(0.38, 0.18));
  }
  // ---- the description (new text fades in over 120 ms from y +6u), Back, and the Quick battle key
  const it = items[sel] || items[0], ds = it.desc || ZA_DESC[it.label] || '';
  if (st.dI !== sel) { st.dT = st.dI < 0 ? -1e9 : un; st.dI = sel; }
  const dk = ZA.c01((un - st.dT) / 120);
  zaDesc(ds, X(768), Y(754) + (calm ? 0 : (1 - dk) * 6 * u), X(96), X(1440), u, E(0.30, 0.2) * dk, E(0.30, 0.26));
  ZA.descNow = '';
  ctx.save(); ctx.globalAlpha *= E(0.32, 0.22); backButton(() => zaMenuBack(st));
  if (qb > 0) { const Ed = zaEdges(); zaPrompts([[[INPUT.usingPad ? 'xbox_x' : 'key_f'], 'Quick battle', () => zaMenuPick(this, qb)]], zaSlotR(Ed), Ed.B - 34 * u, u); }
  ctx.restore();
  ctx.restore();
};
// the news bar (za_za-clubmenu.jpg's "Check News"; VISUAL-PLAN §2.1): flat accent, r 4u; the key that fires it, a 1.5u divider, the label
// in the body face 18u ink with its sub-line after it at 70%, ellipsized to the bar. flash: the press flash 0..1
function zaNewsBar(x, y, w, h, gl, label, sub, flash, u) {
  zaRR(x, y, w, h, 4 * u); ctx.fillStyle = ZA.accent; ctx.fill();
  if (flash > 0 && zaFlashK()) { ctx.save(); ctx.globalAlpha *= 0.9 * flash * zaFlashK(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore(); }
  const cy = y + h / 2, gh = 26 * u, gx = x + 10 * u, gw = iconW(gl, gh); icon(gl, gx, cy, gh, 'left');
  const dx = gx + gw + 10 * u; ctx.fillStyle = 'rgba(6,32,57,0.3)'; ctx.fillRect(dx, y + h * 0.22, 1.5 * u, h * 0.56);
  ctx.save(); ctx.font = ZA.fB(18 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = ZA.ink;
  const lx = dx + 12 * u, room = x + w - 12 * u - lx, lw = zaW(label, ctx.font); ctx.fillText(zaFit(label, room), lx, cy + u);
  if (sub && lw + 30 * u < room) { ctx.font = ZA.fBR(16 * u); ctx.globalAlpha *= 0.72; ctx.fillText(zaFit('\u00B7 ' + sub, room - lw - 8 * u), lx + lw + 8 * u, cy + u); }
  ctx.restore();
}

// ---- Credits as za_tm's Rewards list (PLAN F.P3; visual-front §5c-5d; VISUAL-PLAN §5 O24; premium D5) ----
// On the teal list ground and the list + detail grid: the rows in the left column, the detail card at x 720-1440 from y 264 to the content
// foot (720), the player's own trainer as za_tm's hologram behind it, the fan notice as the description line (754, always there) and Back.
// More than 8 rows makes the list a wheel (D5): the slanted axis (x = 150 + 0.2 (y − the 4th slot's centre)); the selected row 64u tall,
// its neighbours pushed 0.3 pitch away (τ 70 ms) with the ▲▼ cues in that gap, its left edge out 0.8 pitch toward the chevron; rows fade
// with their distance from it (ZCR_FALL) and a 2u rail at 45% runs along the axis. A window of 9 slots: past 9 rows, keys, pads and the
// mouse wheel keep the selection on the 4th slot (every row slides one 64u pitch over 140 ms easeOutCubic, interruptible) except near the
// ends, which never leave empty slots; the pointer moves it inside the window without scrolling. A / Enter never leaves the page (C7);
// Esc / B / Back do. Phones: zaCreditsCompact
const ZCR = { top: 132, pitch: 64, rh: 56, sh: 64, axis: 150, w: 440, focus: 3, slots: 9, card: [720, 264, 720, 456], holo: [830, 20, 500] };
// row alpha by distance from the selection. D5 measured 1 / 0.7 / 0.35 / 0.1 on a list that runs off the window; every credit here
// fits, so the depth cue stays and no row drops below 55% (a credit has to stay readable)
const ZCR_FALL = [1, 1, 0.85, 0.7, 0.55];
// one step of the selection: a fresh press wraps at an end, a held repeat stops there with one bump (premium A3)
function zaCreditStep(st, d) {
  const n = ZA_CREDITS.length, s0 = st.sel, t = st.sel + d;
  if (t < 0 || t >= n) { if (INPUT.menuFresh !== false) st.sel = (t + n) % n; else zaBump(st, d); } else st.sel = t;
  if (st.sel !== s0) { st._bumped = false; st.pin = true; zaSfx('move'); }
}
CreditsScene.update = function () {
  const st = this.st; if (st.leave) return;
  st.sel = clamp(st.sel | 0, 0, ZA_CREDITS.length - 1);
  if (typeof NAV === 'undefined' || !NAV.dir) st._bumped = false;
  const d = INPUT.menu; if (d === 'up' || d === 'down') zaCreditStep(st, d === 'up' ? -1 : 1);
  if (backHit()) zaMenuGo(st, () => setScene(this.back || SettingsScene), 1);   // okHit() is not read: A / Enter stays on the page
};
CreditsScene.draw = function () {
  if (zaC()) return zaCreditsCompact.call(this);
  const F = zaFrame(), u = F.u, X = F.X, Y = F.Y, st = this.st, V = zaVisit(st), E = V.E;
  if (st._cn !== ZA.sceneN) { st._cn = ZA.sceneN; st.sel = clamp(st.sel | 0, 0, ZA_CREDITS.length - 1); st.off = st.offF = st.offW = clamp(st.sel - ZCR.focus, 0, Math.max(0, ZA_CREDITS.length - ZCR.slots)); st.fs = st.sel; st.cS = st.sel; st.cP = -1; st.cT = -1e9; st.cur = null; st.pin = false; }
  bgFill(); ctx.save();
  if (zaExit(st, u)) { ctx.restore(); return; }
  ctx.save(); ctx.globalAlpha *= E(0, 0.2); zaHeader('CREDITS'); ctx.restore();
  zaHologram(F, E(0.2, 0.4));
  zaCreditList(F, st, E);
  const ca = E(0.12, 0.3); ctx.save(); ctx.globalAlpha *= ca; if (!ZA.calm) ctx.translate(0, (1 - ca) * 24 * u); zaCreditCard(F, st); ctx.restore();
  zaDesc(ZA_FAN, X(768), Y(754), X(96), X(1440), u, E(0.3, 0.2), E(0.3, 0.26)); ZA.descNow = '';
  ctx.save(); ctx.globalAlpha *= E(0.32, 0.22); backButton(() => zaMenuGo(st, () => setScene(this.back || SettingsScene), 1)); ctx.restore();
  ctx.restore();
};
// the list: a straight column of 8 at x 96 (560 wide), or the wheel past 8 rows. E: the visit's entrance (rows slide in from −32u,
// 240 ms, 40 ms apart)
function zaCreditList(F, st, E) {
  const u = F.u, n = ZA_CREDITS.length, wheel = n > 8, P = ZCR.pitch * u, rh = ZCR.rh * u, now = zaUiNow(), calm = ZA.calm;
  const top = F.Y(ZCR.top), bot = F.Y(ZCR.top) + ZCR.slots * P, G = wheel ? 0.3 * P : 0, fy = top + ZCR.focus * P + rh / 2;
  if (wheel) {   // the scroll: pinned by keys, pads and the wheel; the pointer's hover leaves it where it is
    // the window never shows empty slots past either end, so near the ends the selection leaves the pinned slot (9 rows: no scroll at all)
    if (st.pin) { const want = clamp(st.sel - ZCR.focus, 0, Math.max(0, n - ZCR.slots)); if (want !== st.offW) { st.offF = st.off; st.offW = want; st.offT = now; } st.pin = false; }
    st.off = calm ? st.offW : st.offF + (st.offW - st.offF) * ZA.ease((now - (st.offT || 0)) / 140);
  } else st.off = 0;
  st.fs = calm ? st.sel : st.fs + (st.sel - st.fs) * (1 - Math.exp(-zaDt() / 0.07)); if (Math.abs(st.fs - st.sel) < 0.002) st.fs = st.sel;
  const wheelIn = d => { if (now - (st._whT || 0) < 90) return; st._whT = now; zaCreditStep(st, Math.sign(d)); };
  hot(F.X(80), top - 8 * u, F.X(700) - F.X(80), bot - top + 16 * u, { wheel: wheelIn });   // the gaps take the wheel too
  const rows = [];
  for (let i = 0; i < n; i++) {
    const s = i - st.off, dz = i - st.fs, near = Math.max(0, 1 - Math.abs(dz)), h = rh + (ZCR.sh - ZCR.rh) * u * near;
    const cy = top + s * P + rh / 2 + G * Math.max(-1, Math.min(1, dz));
    if (s < -1 || s > ZCR.slots) continue;
    const x = wheel ? F.X(ZCR.axis) + 0.2 * (cy - fy) - 0.8 * P * near : F.X(96), w = wheel ? ZCR.w * u + 0.8 * P * near : 560 * u;
    const ad = Math.abs(dz), fall = !wheel ? 1 : ad >= 4 ? ZCR_FALL[4] : ZCR_FALL[Math.floor(ad)] + (ZCR_FALL[Math.floor(ad) + 1] - ZCR_FALL[Math.floor(ad)]) * (ad % 1);
    const edge = ZA.c01(s + 1) * ZA.c01(ZCR.slots - s);   // a row leaving the window fades over its last slot
    rows.push({ i, x, y: cy - h / 2, w, h, cy, a: fall * edge });
  }
  if (wheel) {   // the rail along the axis, left of the rows (not beside the selected one, which comes out over it)
    ctx.save(); ctx.fillStyle = '#fff'; const a0 = ctx.globalAlpha;
    for (const r of rows) { if (r.i === st.sel) continue; const rx = F.X(ZCR.axis) - 22 * u + 0.2 * (r.cy - fy); ctx.globalAlpha = a0 * 0.45 * r.a * E(0.1 + r.i * 0.04, 0.24); ctx.save(); ctx.translate(rx, r.cy); ctx.transform(1, 0, 0.2, 1, 0, 0); ctx.fillRect(-u, -P / 2, 2 * u, P); ctx.restore(); }
    ctx.restore();
  }
  let cur = null;
  for (const r of rows) {
    const c = ZA_CREDITS[r.i], on = r.i === st.sel, e = E(r.i * 0.04, 0.24), a = r.a * e, by = on ? zaBumpOff(st, u) : 0;
    if (a <= 0.004) continue;
    if (r.a >= 0.1) hot(r.x - 8 * u, r.y, r.w + 24 * u, r.h, { hover: () => { if (!st.leave && !INPUT.usingPad) st.sel = r.i; }, click: () => { if (st.sel !== r.i) zaSfx('move'); st.sel = r.i; }, wheel: wheelIn });
    ctx.save(); ctx.globalAlpha *= a; if (!calm) ctx.translate(-(1 - e) * 32 * u, by);
    zaCreditRow(c, r.x, r.y, r.w, r.h, on, u);
    ctx.restore();
    if (on) cur = by ? Object.assign({}, r, { cy: r.cy + by }) : r;
  }
  if (cur) {   // the chevron at the slab's left edge: it re-pops at a new row (140 ms easeOutBack) and bobs 3u; the cues in the push gaps
    if (!st.cur || st.cur.i !== cur.i) st.cur = { i: cur.i, t0: st.cur ? now : -1e9 };
    const kc = ZA.c01((now - st.cur.t0) / 140), cp = calm ? 1 : ZA.eBack(kc), bob = calm ? 0 : 3 * u * ZA.breathe(now / 1000, 1.2), ce = E(0.3, 0.18);
    zaCursor(cur.x + 10 * u - bob - (calm ? 0 : 6 * u * (1 - ZA.ease(kc))), cur.cy, 'right', 40 * u * (0.6 + 0.4 * cp), ce);
    if (wheel) zaCues(cur.x + 150 * u, cur.y - 7 * u, cur.y + cur.h + 7 * u, st.sel > 0, st.sel < n - 1, u, ce * ZA.c01(1 - Math.abs(st.fs - st.sel) * 4));
  }
}
// one row: the icon square (40u, r 6) with its fill glyph, the name in the label face 24u at +60u, the licence pennant (wide caps 12u,
// 22u tall) right-aligned 16u from the end. Selected: the white slab (zaSlabPath) with ink, the light icon square and the opaque mint
// pennant; idle: 10% white, white text, the pennant's mint at 55%
function zaCreditRow(c, x, y, w, h, on, u) {
  const cy = y + h / 2, sq = 40 * u;
  if (on) { zaSlabPath(x, y, w, h, u); ctx.fillStyle = ZA.rowOn; ctx.fill(); } else { zaRR(x, y, w, h, 8 * u); ctx.fillStyle = ZA.row; ctx.fill(); }
  zaRR(x + 8 * u, cy - sq / 2, sq, sq, 6 * u); ctx.fillStyle = on ? ZA.sqW : 'rgba(255,255,255,0.14)'; ctx.fill();
  ZI.draw(ctx, c.glyph, x + 8 * u + sq / 2, cy, 24 * u, on ? ZA.inkL : '#fff', on ? 1 : 0.85);
  const ph = 22 * u, po = zaCreditTagO(c.tag, u), pw = zaPennantW(ph, c.tag, po), px = x + w - 16 * u - pw;
  ctx.save(); if (!on) ctx.globalAlpha *= 0.55; zaPennant(px, cy - ph / 2, pw, ph, ZA.mint, '', po); ctx.restore();
  ctx.save(); if (!on) ctx.globalAlpha *= 0.85; zaPennant(px, cy - ph / 2, pw, ph, 'rgba(0,0,0,0)', c.tag, po); ctx.restore();   // the ink over the faded flag
  ctx.save(); ctx.font = ZA.fB(24 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = on ? ZA.inkL : '#fff';
  ctx.fillText(zaFit(c.name, px - 16 * u - (x + 60 * u)), x + 60 * u, cy + u); ctx.restore();
}
// the pennant's type: wide caps 12u in ink; a lone © at 16u, so the mark reads as a mark and not a dot
const zaCreditTagO = (tag, u, fs = 12) => ({ u, fs: (tag.length < 2 ? fs * 4 / 3 : fs) * u, track: tag.length < 2 ? 0 : 0.125, ink: ZA.penInk });
// the detail card (zaInfoCard: the white strip with the row's glyph, its name and the licence chip; the slabD body), the paragraphs in
// the sentence face 22u on a 32u leading, wrapped to 632u, and a 40u footer with the links at 16u. A new selection swaps the strip at
// once; the old text fades in 80 ms and the new rises 8u into place over 160 ms
function zaCreditCard(F, st) {
  const u = F.u, [cx0, cy0, cw0, ch0] = ZCR.card, x = F.X(cx0), y = F.Y(cy0), w = cw0 * u, h = ch0 * u, now = zaUiNow(), c = ZA_CREDITS[st.sel];
  if (st.cS !== st.sel) { st.cP = st.cS; st.cS = st.sel; st.cT = now; }
  const k = now - st.cT, kin = ZA.calm ? ZA.c01(k / 120) : ZA.ease((k - 40) / 160), kout = ZA.calm ? 1 - ZA.c01(k / 120) : 1 - ZA.c01(k / 80);
  zaInfoCard(x, y, w, h, { glyph: c.glyph, title: c.name, chip: c.tag, body: (bx, by, bw, bh) => {
    const fh = 40 * u, r = 14 * u;
    ctx.beginPath(); ctx.roundRect(bx, by + bh - fh, bw, fh, [0, 0, r, r]); ctx.fillStyle = ZA.slabDF; ctx.fill();
    const text = (e, a, dy) => {
      if (!e || a <= 0) return; ctx.save(); ctx.globalAlpha *= a;
      let ty = by + 24 * u + 16 * u + dy; const yMax = by + bh - fh - 16 * u;
      for (const p of e.lines) { const left = Math.floor((yMax - ty) / (32 * u)) + 1; if (left < 1) break; ty += zaWrap(p, bx + 24 * u, ty, 632 * u, ZA.fBR(22 * u), 32 * u, left, '#fff') * 32 * u + 12 * u; }
      if (e.foot) { ctx.globalAlpha *= 0.75; ctx.font = ZA.fBR(16 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(zaFit(e.foot, bw - 48 * u), bx + 24 * u, by + bh - fh / 2 + u); }
      ctx.restore();
    };
    if (kout > 0 && st.cP >= 0 && st.cP !== st.sel) text(ZA_CREDITS[st.cP], kout, 0);
    text(c, kin, ZA.calm ? 0 : (1 - kin) * 8 * u);
  } }, u);
}
// za_tm's hologram, made from the player's own trainer: the portrait in grey, tinted #a8f4ff, cut by 1.5u scan gaps every 3u, with a soft
// cyan glow, baked once per avatar and size; drawn at 22% behind the card. Its entrance scans it in from the top (a: 0..1)
const _zaHolo = { k: '', cv: null };
function zaHologram(F, a = 1) {
  if (a <= 0) return;
  const av = avatarById(cleanAvatar(profileAvatar()) || AVATAR_DEFAULT) || avatarById(AVATAR_DEFAULT), im = av && img(av.file);
  if (!im || !im.naturalWidth) return;
  const u = F.u, [hx, hy, hs] = ZCR.holo, S = hs * u, d = (typeof DPR === 'number' && DPR) || 1, px = Math.ceil(S * d), pad = Math.ceil(12 * u * d), key = av.file + '|' + px;
  if (_zaHolo.k !== key) {
    const t = document.createElement('canvas'); t.width = t.height = px; const g = t.getContext('2d');
    g.filter = 'grayscale(1) brightness(1.25) contrast(1.1)'; g.drawImage(im, 0, 0, px, px); g.filter = 'none';
    g.globalCompositeOperation = 'multiply'; g.fillStyle = '#a8f4ff'; g.fillRect(0, 0, px, px);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(im, 0, 0, px, px);
    g.globalCompositeOperation = 'destination-out'; const step = 3 * u * d, gap = 1.5 * u * d; for (let yy = 0; yy < px; yy += step) g.fillRect(0, yy, px, gap);
    const c = document.createElement('canvas'); c.width = c.height = px + pad * 2; const h = c.getContext('2d');
    h.shadowColor = 'rgba(168,244,255,0.35)'; h.shadowBlur = 8 * u * d; h.drawImage(t, pad, pad);
    _zaHolo.k = key; _zaHolo.cv = c; _zaHolo.pad = pad / d;
  }
  const x = F.X(hx), y = F.Y(hy), e = ZA.calm ? 1 : a;
  ctx.save(); ctx.globalAlpha *= 0.22 * (ZA.calm ? a : Math.min(1, a * 1.5));
  ctx.beginPath(); ctx.rect(x - _zaHolo.pad, y - _zaHolo.pad, S + 2 * _zaHolo.pad, (S + 2 * _zaHolo.pad) * e); ctx.clip();
  ctx.drawImage(_zaHolo.cv, x - _zaHolo.pad, y - _zaHolo.pad, S + 2 * _zaHolo.pad, S + 2 * _zaHolo.pad);
  ctx.restore();
}
// phones (zaC()): the rows in a left column (the white slab, the lime chevron, the pennants), the card beside them with the text at 13 px,
// the fan notice at the foot, Back at the top. No wheel: all nine fit
function zaCreditsCompact() {
  const st = this.st, n = ZA_CREDITS.length, C = ZA_CREDITS[st.sel] || ZA_CREDITS[0];
  bgFill(); ctx.save();
  if (zaExit(st, 1)) { ctx.restore(); return; }
  zaHeader('CREDITS');
  const lx = 18, lw = Math.min(300, VW * 0.36), top = 56, pitch = Math.min(40, (VH - top - 30) / n), rh = pitch - 4;
  let cur = null;
  for (let i = 0; i < n; i++) {
    const c = ZA_CREDITS[i], y = top + i * pitch, on = i === st.sel, cy = y + rh / 2, sq = rh - 8;
    hot(lx, y, lw, rh, { hover: () => { if (!st.leave && !INPUT.usingPad && !zaTouch()) st.sel = i; }, click: () => { if (st.sel !== i) zaSfx('move'); st.sel = i; } });
    if (on) { zaSlabPath(lx, y, lw, rh, 1); ctx.fillStyle = ZA.rowOn; ctx.fill(); cur = cy; } else { zaRR(lx, y, lw, rh, 6); ctx.fillStyle = ZA.row; ctx.fill(); }
    zaRR(lx + 4, cy - sq / 2, sq, sq, 4); ctx.fillStyle = on ? ZA.sqW : 'rgba(255,255,255,0.14)'; ctx.fill();
    ZI.draw(ctx, c.glyph, lx + 4 + sq / 2, cy, sq * 0.62, on ? ZA.inkL : '#fff');
    const po = zaCreditTagO(c.tag, 1, 11), pw = zaPennantW(18, c.tag, po), px = lx + lw - 8 - pw;
    ctx.save(); if (!on) ctx.globalAlpha *= 0.55; zaPennant(px, cy - 9, pw, 18, ZA.mint, '', po); ctx.restore();
    ctx.save(); if (!on) ctx.globalAlpha *= 0.85; zaPennant(px, cy - 9, pw, 18, 'rgba(0,0,0,0)', c.tag, po); ctx.restore();
    ctx.save(); ctx.font = ZA.fB(14); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = on ? ZA.inkL : '#fff';
    ctx.fillText(zaFit(c.name, px - 8 - (lx + sq + 12)), lx + sq + 12, cy + 1); ctx.restore();
  }
  if (cur != null) zaCursor(lx + 6 - (ZA.calm ? 0 : 2 * ZA.breathe(zaUiNow() / 1000, 1.2)), cur, 'right', 22);
  const x = lx + lw + 22, w = VW - x - 14, y = top, h = VH - top - 30, sh = 32, fh = 24;
  ctx.beginPath(); ctx.roundRect(x, y, w, sh, [10, 10, 0, 0]); ctx.fillStyle = '#fefefe'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y + sh, w, h - sh, [0, 0, 10, 10]); ctx.fillStyle = ZA.slabD; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y + h - fh, w, fh, [0, 0, 10, 10]); ctx.fillStyle = ZA.slabDF; ctx.fill();
  ZI.draw(ctx, C.glyph, x + 18, y + sh / 2, 16, ZA.inkL);
  ctx.save(); ctx.font = ZA.fB(12); ctx.letterSpacing = '0px'; const tw = ctx.measureText(C.tag).width + 16, tx = x + w - 10 - tw;
  zaRR(tx, y + sh / 2 - 10, tw, 20, 3); ctx.fillStyle = ZA.chip; ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(C.tag, tx + tw / 2, y + sh / 2 + 1);
  ctx.font = ZA.fB(16); ctx.textAlign = 'left'; ctx.fillStyle = ZA.inkL; ctx.fillText(zaFit(C.name, tx - 10 - (x + 34)), x + 34, y + sh / 2 + 1); ctx.restore();
  let ty = y + sh + 18; const yMax = y + h - fh - 12;
  for (const p of C.lines) { const left = Math.floor((yMax - ty) / 18) + 1; if (left < 1) break; ty += zaWrap(p, x + 12, ty, w - 24, ZA.fBR(13), 18, left, '#fff') * 18 + 7; }
  ctx.save(); ctx.globalAlpha *= 0.75; ctx.font = ZA.fBR(11); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(zaFit(C.foot || '', w - 24), x + 12, y + h - fh / 2 + 1); ctx.restore();
  ctx.save(); ctx.globalAlpha *= 0.6; ctx.font = ZA.fBR(11); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(ZA_FAN, VW / 2, VH - 13); ctx.restore();
  backButton(() => zaMenuGo(st, () => setScene(this.back || SettingsScene), 1), { top: true });
  ctx.restore();
}

// names are proper case everywhere (VISUAL-PLAN §2.6): a Mega / Primal as the games name it, "Mega Charizard X", not the data's
// "Charizard-Mega-X"; the player's name as they typed it beside the YOU tag, unless it is the default "You" (it read "YOU YOU")
// "Charizard-Mega-X" -> "Mega Charizard X"; a form tag before Mega goes ("Meowstic-M-Mega" -> "Mega Meowstic"; K1.1, ui-code #22)
const zaName = (sp) => { const n = String(sp?.name || ''), m = n.match(/^(.+?)(?:-(?:M|F|Curly|Droopy|Stretchy))?-(Mega|Primal)(?:-([XYZ]))?$/); return m ? m[2] + ' ' + m[1] + (m[3] ? ' ' + m[3] : '') : n; };
const zaYouName = () => { const n = String(profileName() || '').trim(); return /^you$/i.test(n) ? '' : n; };

// ==== PREBATTLE (VISUAL-PLAN P) ====
// The path into a fight (docs/improve/PLAN.md UI-8 P.P0, UI-12 P.P1-P2; VISUAL-PLAN §3.2 P, §4.2, §5 O8; visual-prebattle §3-§4; flow-audit
// R2-R5, R14). Setup's rows (the items wrapper) and the battle start (zaIntro) are edited in place further down, where they have always lived.
//   Setup    za_tm's list + detail on the design frame (zaFramed): six option rows on the 64u pitch (120-496), the stats footer (516-600),
//            FIGHT! as the 80u primary bar (640-720); the arena card (720-1440 x 120-316) and the lineup, two Royale rows (340-520, 540-720)
//            on one 7-column grid, both in fight order. The focused row lights the region it changes and the rest drops to 0.6
//            (zaSetupFocus). No profile chip: your trainer card opens Profile. T (Y on a pad) edits the team; Q / E (LB / RB) step the
//            opponent from any row; a click on one of your tiles makes it the lead; the arena card and the foe's trainer card step on a
//            click or the wheel
//   Loading  the matchup card (zaMatchup): the arena's own picture as the ground, the two lit fighter cards with their busts breaking out of
//            the top, the hollow VS, the arena block, the team strips in fight order, how to fight (the first 3 fights) or a tip, and the
//            status line whose hairlines are the progress bar. Static once in, so a frame the GPU holds still reads finished (the CSS
//            spinner is its only motion then); the fight waits for the entrance to land. The switch into the fight happens behind the
//            closing bands (the shutter), which zaIntro opens
// Per-visit animation state lives in ZSU / the Loading's S0, never on SetupScene.st: go() saves st to localStorage.

// ---- shared pieces
const zaLvList = mons => (mons || []).map(m => +m.level || 50);
function zaLvRange(mons) { const l = zaLvList(mons); if (!l.length) return '\u2013'; const a = Math.min(...l), b = Math.max(...l); return 'Lv. ' + (a === b ? a : a + '\u2013' + b); }
const zaLvAvg = mons => { const l = zaLvList(mons); return l.length ? l.reduce((s, v) => s + v, 0) / l.length : 50; };
const zaArenaStep = (st, d) => { const n = ARENAS.length; st.arena = ((st.arena + 1 + d + 2 * (n + 1)) % (n + 1)) - 1; zaSfx('cycle'); };
// the weather chip (za_tm's "WATER" chip): navy, 26u tall, r 4u, a square in the weather's colour holding its white glyph, then the name
// in the body face 15u. Right-aligned on rx, centred on cy; k scales it about its centre (the pop on a change). Returns its width
function zaWxChip(w, rx, cy, u, k = 1) {
  const e = ZA_WX[w]; if (!e) return 0;
  const h = 26 * u, f = ZA.fB(15 * u), cw = h + 10 * u + zaW(e[1], f) + 12 * u, x = rx - cw;
  ctx.save(); if (k !== 1) { ctx.translate(x + cw / 2, cy); ctx.scale(k, k); ctx.translate(-(x + cw / 2), -cy); }
  zaRR(x, cy - h / 2, cw, h, 4 * u); ctx.fillStyle = ZA.chip; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, cy - h / 2, h, h, [4 * u, 0, 0, 4 * u]); ctx.fillStyle = ZA.wx[w] || ZA.sys; ctx.fill();
  ZI.draw(ctx, e[0], x + h / 2, cy, 16 * u, '#fff');
  ctx.font = f; ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(e[1], x + h + 10 * u, cy + u);
  ctx.restore(); return cw;
}
// the shutter's bands (the kit's zaShutter) with the marquee riding their inner edges, the strings fading out as the bands meet over the
// last 140u: the shut pose is clean black, never two strings crossed in the middle, and parting bands bring them in. Loading closes on it
// and zaIntro opens from it, so the handoff into the fight is one motion
function zaShutterP(h, top, bot, t) {
  if (h <= 0.5) return; const u = zaFrame().u;
  zaShutter(h, '', '', t);
  const a = Math.min(1, h / (104 * u)) * ZA.c01((VH / 2 - h) / (140 * u)), drift = ZA.calm ? 0 : t * 70 * u;
  if (a > 0.01) { zaMarquee(top, h + 60 * u, 186 * u, drift, a); zaMarquee(bot, VH - h + 94 * u, 186 * u, -drift, a); }
}
// The team group shot (src/battle/teamshot.ts, R3D.teamShot(slot, { trainer, team, mirror, rect, radius, bg, live })): the trainer in
// front with the six posed around and behind, rendered live into a rect on the 3D canvas like the head-cams; true once this frame's
// group is drawn (the caller then clears its hole in the overlay), false while its first team loads (the slot shows the side's lit card
// with the bust). Setup and Loading share the slots 'you' and 'foe', so a group carries over from one to the other. o: { side, trainer:
// { cpu?, remote?, sprite?, name? }, team: [sets, fight order], x, y, w, h (CSS px), radius, mirror }. Until it exists, or once it throws,
// both screens keep the tiles
const zaShotOn = () => !ZA.shotErr && !!(window.R3D && typeof R3D.teamShot === 'function');
// the 3D trainer a side shows: trainer.ts's trainerFor (an online opponent's own pick, p.tr3d, from NET; yours from STORE 'trainer3d';
// else the sprite's Masters id, else the name). An opponent's 'custom' wears their look3d (zaTeamShot passes it)
function zaShotTrainer(p) {
  const ids = ((window.R3D && R3D.trainers) || []).map(t => t.id);
  if (p.tr3d === 'custom' || ids.includes(p.tr3d)) return p.tr3d;
  if (!p.cpu && !p.remote) { const c = STORE.get('trainer3d', ''); if (c === 'custom' || ids.includes(c)) return c; }
  const spr = String(p.sprite || '').split('/').pop().replace(/\.\w+$/, '');
  return ids.includes(spr) ? spr : p.name || null;
}
function zaTeamShot(o) {
  if (!zaShotOn()) return false;
  try {
    const t = o.trainer || {};
    return !!R3D.teamShot(o.side, { trainer: zaShotTrainer(t), look: t.tr3d === 'custom' ? t.look3d || null : undefined, team: (o.team || []).map(m => toId(m.species || m)), mirror: !!o.mirror,
      rect: { x: o.x, y: o.y, w: o.w, h: o.h }, radius: o.radius, bg: o.side === 'foe' ? [ZA.foeA, ZA.foeB] : [ZA.youA, ZA.youB] });
  } catch (e) { ZA.shotErr = true; console.error('[UI] R3D.teamShot failed; the tiles stand in', e); return false; }
}
function zaHole(x, y, w, h, r) { ctx.save(); zaRR(x, y, w, h, r); ctx.clip(); ctx.clearRect(x - 1, y - 1, w + 2, h + 2); ctx.restore(); }   // the 3D shows through
// a team as a compact list beside the group shot, in fight order: type discs, the name, the level right-aligned; the lead with the mint
// bar. cols per row, rows pitch apart from the first row's centre y. o: { a, click(k) (a row is a target), add() (a + row after a short
// team), k (focus dim) }
function zaTeamInfo(mons, x, y, w, cols, pitch, u, o = {}) {
  const cw = w / cols, f = ZA.fB(15 * u), fl = ZA.fBR(13 * u), d = 16 * u, n = (mons || []).length;
  ctx.save(); ctx.globalAlpha *= (o.a ?? 1) * (0.4 + 0.6 * (o.k ?? 1)); ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  for (let k = 0; k < 6; k++) {
    const cx = x + (k % cols) * cw, cy = y + Math.floor(k / cols) * pitch, m = mons && mons[k], bw = cw - 8 * u, hov = (o.click || o.add) && overRect(cx, cy - pitch / 2, bw, pitch);
    if (!m) {
      if (o.add && k === n) {
        if (hov) { zaRR(cx, cy - pitch / 2 + 2 * u, bw, pitch - 4 * u, 4 * u); ctx.fillStyle = ZA.row; ctx.fill(); }
        ZI.draw(ctx, 'ph-plus', cx + 8 * u + d / 2, cy, 14 * u, '#fff', 0.7); ctx.font = f; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillText('Add a Pok\u00E9mon', cx + 14 * u + d, cy + u);
        hot(cx, cy - pitch / 2, bw, pitch, { click: o.add });
      }
      continue;
    }
    const sp = DEX.species[toId(m.species)], types = sp?.types || [];
    if (hov) { zaRR(cx, cy - pitch / 2 + 2 * u, bw, pitch - 4 * u, 4 * u); ctx.fillStyle = ZA.row; ctx.fill(); }
    if (k === 0) { ctx.fillStyle = ZA.mint; ctx.fillRect(cx, cy - 9 * u, 3 * u, 18 * u); }
    let tx = cx + 8 * u; types.forEach(t => { zaTypeBadge(t, tx + d / 2, cy, d); tx += d + 2 * u; }); tx += 4 * u;
    const lv = 'Lv. ' + (m.level || 50); ctx.font = fl; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillText(lv, cx + bw - 6 * u, cy + u);
    ctx.font = f; ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.fillText(zaFit(sp ? zaName(sp) : m.species, cx + bw - 12 * u - zaW(lv, fl) - tx), tx, cy + u);
    if (o.click) hot(cx, cy - pitch / 2, bw, pitch, { click: () => o.click(k) });
  }
  ctx.restore();
}
// wrapped lines (zaWrap's breaking, cached) for text a caller places itself, e.g. centred
const _zaLinesC = new Map();
function zaLines(s, w, font, max = 99) {
  s = zaPk(String(s ?? '')); if (!s) return [];
  const key = font + '|' + Math.round(w) + '|' + max + '|' + ZA.fontGen + '|' + s; let lines = _zaLinesC.get(key); if (lines) return lines;
  const f0 = ctx.font; ctx.font = font; ctx.letterSpacing = '0px'; lines = []; let line = ''; const words = s.split(' ');
  for (let i = 0; i < words.length; i++) {
    const t = line ? line + ' ' + words[i] : words[i];
    if (zaW(t, font) > w && line) { if (lines.length === max - 1) { line = zaFit(line + ' ' + words.slice(i).join(' '), w); break; } lines.push(line); line = words[i]; } else line = t;
  }
  if (line) lines.push(zaW(line, font) > w ? zaFit(line, w) : line);
  ctx.font = f0; if (_zaLinesC.size > 64) _zaLinesC.clear(); _zaLinesC.set(key, lines); return lines;
}

// ================================================================ battle setup ================================================================
const ZSU = { fo: null, tx: {}, txKey: '', fv: [], foeId: null, foeT: -1e9, wx: null, wxT: -1e9, lad: -1, rec: null, recN: -1, whT: 0, tK: false };
// focus linkage (prebattle §3c): the region the focused row changes stays at 1, the others ease to 0.6 (τ 90 ms). vs: FIGHT! focused (the
// VS rule turns gold); lift: Lead focused (the lead tile rises); foe: Opponent focused (the foe bust grows 4%)
function zaSetupFocus(st) {
  const now = zaUiNow(), f = ZSU.fo || (ZSU.fo = { A: 1, Y: 1, F: 1, vs: 0, lift: 0, foe: 0, t: now }), dt = Math.min(0.1, Math.max(0, (now - f.t) / 1000)), s = st.sel; f.t = now;
  const k = ZA.calm ? 1 : 1 - Math.exp(-dt / 0.09), want = { A: s >= 4 ? 1 : 0.6, Y: s <= 1 || s === 6 ? 1 : 0.6, F: s === 2 || s === 3 || s === 6 ? 1 : 0.6, vs: s === 6 ? 1 : 0, lift: s === 1 ? 1 : 0, foe: s === 2 ? 1 : 0 };
  for (const key in want) f[key] += (want[key] - f[key]) * k;
  return f;
}
// leaving Setup for the editor or Profile keeps what was set: enter() reloads the saved setup
const zaSetupSave = st => STORE.set('setup', st);
const zaSetupEdit = st => { zaSfx('confirm'); zaSetupSave(st); setScene(EditScene(st.team, SetupScene)); };
const zaSetupProfile = st => { zaSfx('confirm'); zaSetupSave(st); ProfileScene.back = SetupScene; setScene(ProfileScene); };

// the arena's picture cover-fit, else its floor plan from the data
function zaArenaPic(ar, x, y, w, h) {
  const im = ar && img(ar.preview || ar.thumb || ar.image);
  if (zaCover(im, x, y, w, h)) return;
  const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, '#1a8fc8'); g.addColorStop(1, '#0a3a86'); ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  if (!ar || !ar.w || !ar.h) return;
  const k = Math.min((w - 30) / ar.w, (h - 30) / ar.h), ox = x + (w - ar.w * k) / 2, oy = y + (h - ar.h * k) / 2;
  ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(ox, oy, ar.w * k, ar.h * k); ctx.strokeStyle = 'rgba(200,250,255,0.7)'; ctx.lineWidth = 2; ctx.strokeRect(ox, oy, ar.w * k, ar.h * k);
  for (const o of ar.obstacles || []) { ctx.beginPath(); ctx.arc(ox + o.x * k, oy + o.y * k, Math.max(2, (o.r || 30) * k), 0, 6.283); ctx.fillStyle = 'rgba(120,255,170,0.6)'; ctx.fill(); }
}
// The arena card (prebattle §3c; replaces zaArenaPreview): the picture cover-fit under a foot shade, the mint ARENA pennant, the name in the
// wide caps 30u and two lines of its description. Random: a slow crossfade through every arena (1.6 s each), a shuffle glyph and "RANDOM
// ARENA". A change crossfades the picture (200 ms) and slides the name in from +16u. The weather chip at the top right for anything but
// None. o: { u, a (alpha), t (s, Random's clock), st (click / wheel step the arena), key (the crossfade's slot), compact (phones), wxK }
const _zaArC = new Map();
function zaArenaCard(ar, x, y, w, h, wx, o = {}) {
  const C = !!o.compact, u = C ? 1 : o.u || zaFrame().u, r = (C ? 10 : 14) * u, t = o.t || 0, now = zaUiNow(), list = window.ARENAS || [];   // r.lg, the detail cards' radius (§1.4)
  const id = ar ? ar.id || ar.name : '*', slot = o.key || 'setup', S = _zaArC.get(slot) || { id, prev: id, t: -1e9 }; _zaArC.set(slot, S);
  if (S.id !== id) {   // the latest step wins (premium D1): mid-fade, the picture underneath stays and the new one carries on the fade
    const q0 = ZA.c01((now - S.t) / 200);
    if (q0 < 1) S.t = now - q0 * 200; else { S.prev = S.id; S.t = now; }
    S.id = id;
  }
  const q = ZA.calm ? 1 : ZA.c01((now - S.t) / 200), byId = k => list.find(a => (a.id || a.name) === k) || null;
  const pic = (k, al) => {
    if (al <= 0) return; ctx.save(); ctx.globalAlpha *= al;
    if (k === '*' && list.length) {
      const n = list.length, i = Math.floor(t / 1.6) % n, fa = ZA.calm ? 0 : ZA.c01((t % 1.6 - 1.2) / 0.4);
      zaArenaPic(list[i], x, y, w, h); if (fa > 0) { ctx.globalAlpha *= fa; zaArenaPic(list[(i + 1) % n], x, y, w, h); }
    } else zaArenaPic(byId(k), x, y, w, h);
    ctx.restore();
  };
  ctx.save(); ctx.globalAlpha *= o.a ?? 1;
  ctx.save(); zaRR(x, y, w, h, r); ctx.clip(); ctx.fillStyle = '#0a3a86'; ctx.fillRect(x, y, w, h);
  if (q < 1) pic(S.prev, 1); pic(S.id, q);
  ctx.translate(x, y); ctx.fillStyle = zaGrad('arF' + Math.round(h), () => { const g = ctx.createLinearGradient(0, h * 0.35, 0, h); g.addColorStop(0, 'rgba(1,22,51,0)'); g.addColorStop(1, 'rgba(1,22,51,0.78)'); return g; });
  ctx.fillRect(0, 0, w, h); ctx.restore();
  const px = x + (C ? 10 : 24) * u, dx = ZA.calm ? 0 : (1 - ZA.ease(q)) * 16 * u, desc = ar ? ar.desc : `One of ${list.length} arenas, picked when the fight starts.`;
  zaPennant(px, y + (C ? 8 : 20) * u, null, (C ? 18 : 22) * u, ZA.mint, 'ARENA', { u, fs: (C ? 11 : 12) * u, track: 0.125 });   // phones: real px, 11px+
  ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff';
  const fs = (C ? 16 : 30) * u, tb = C ? y + h - 12 * u : y + 134 * u; let tx = px + dx;
  if (!ar) { ZI.draw(ctx, 'ph-shuffle', tx + 9 * u * (C ? 0.8 : 1), tb - fs * 0.36, (C ? 14 : 18) * u, '#fff'); tx += (C ? 20 : 28) * u; }
  ctx.font = ZA.fD(fs); ctx.letterSpacing = fs * 0.04 + 'px'; ctx.shadowColor = 'rgba(1,22,51,0.5)'; ctx.shadowBlur = 10 * u;
  ctx.fillText(zaFit(zaPk(ar ? ar.name : 'Random arena').toUpperCase(), x + w - (C ? 10 : 24) * u - tx), tx, tb); ctx.restore(); ctx.letterSpacing = '0px';
  if (!C && desc) { ctx.save(); ctx.globalAlpha *= 0.8 * (ZA.calm ? 1 : ZA.c01(q * 1.4)); zaWrap(desc, px, y + 156 * u, Math.min(600 * u, w - 48 * u), ZA.fBR(17 * u), 22 * u, 2, '#fff'); ctx.restore(); }
  if (wx) zaWxChip(wx, x + w - (C ? 8 : 24) * u, y + (C ? 18 : 31) * u, C ? 0.8 : u, o.wxK || 1);
  ctx.restore();
  if (o.st) hot(x, y, w, h, { click: () => zaArenaStep(o.st, 1), wheel: d => { if (now - ZSU.whT < 90) return; ZSU.whT = now; zaArenaStep(o.st, Math.sign(d)); } });
}

// one lineup tile (prebattle §3c Mon tile): the live head-cam (or the HOME art on the type pastel while the model loads), the focus dim as
// an overlay (head-cams are on the 3D canvas, so alpha can't reach them), the ring (white on the lead), type discs, the level pill, the
// Mega mark, the LEAD pennant hanging off the left edge, the name under it, ellipsized to the tile's pitch. o: { lead, mirror, k, hov, live }
function zaSetupTile(m, x, y, ts, o, u) {
  const id = toId(m.species), sp = DEX.species[id], types = sp?.types || [], r = 14 * u;
  if (o.live && R3D.headcam(id, types[0] || 'Normal', x, y, ts, ts, r, !!o.mirror)) { ctx.save(); zaRR(x, y, ts, ts, r); ctx.clip(); ctx.clearRect(x - 1, y - 1, ts + 2, ts + 2); ctx.restore(); }
  else {
    zaRR(x, y, ts, ts, r); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
    const tc = TYPE_COLOR[types[0]]; if (tc) { ctx.save(); ctx.globalAlpha *= 0.22; ctx.fillStyle = tc; ctx.fill(); ctx.restore(); }
    const im = portrait(id);
    if (im && im.naturalWidth) { ctx.save(); zaRR(x, y, ts, ts, r); ctx.clip(); if (o.mirror) { ctx.translate(2 * x + ts, 0); ctx.scale(-1, 1); } ctx.drawImage(im, x + 6 * u, y + 6 * u, ts - 12 * u, ts - 12 * u); ctx.restore(); }
  }
  if (o.k < 0.995) { zaRR(x, y, ts, ts, r); ctx.fillStyle = `rgba(6,52,76,${((1 - o.k) * 0.85).toFixed(3)})`; ctx.fill(); }
  if (o.lead || o.hov) { zaRR(x, y, ts, ts, r); ctx.lineWidth = 2.5 * u; ctx.strokeStyle = '#fff'; ctx.stroke(); }   // the lead's and the hovered tile's ring only: no idle border (§2.2)
  ctx.save(); ctx.globalAlpha *= 0.4 + 0.6 * o.k;
  const d = 18 * u; types.forEach((ty, j) => zaTypeBadge(ty, x + ts - 4 * u - d / 2 - j * (d + 3 * u), y + 4 * u + d / 2, d));
  const lv = 'Lv. ' + (m.level || 50), lf = ZA.fB(13 * u), lw = zaW(lv, lf) + 12 * u, ly = y + ts - 22 * u;
  zaRR(x + 4 * u, ly, lw, 18 * u, 4 * u); ctx.fillStyle = 'rgba(230,246,255,0.92)'; ctx.fill();
  ctx.font = lf; ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = ZA.ink; ctx.fillText(lv, x + 4 * u + lw / 2, ly + 9 * u + u);
  const it = DEX.items[toId(m.item || '')], mim = img(_zaMegaIm);
  if (it && it.megaStone && typeof ITEM_WORKS === 'function' && ITEM_WORKS(toId(m.item))) {
    ctx.beginPath(); ctx.arc(x + ts - 16 * u, y + ts - 16 * u, 12 * u, 0, 6.283); ctx.fillStyle = ZA.chip; ctx.fill();
    if (mim && mim.naturalWidth) ctx.drawImage(mim, x + ts - 25 * u, y + ts - 25 * u, 18 * u, 18 * u);
  }
  if (o.lead) zaPennant(x - 4 * u, y + 8 * u, null, 18 * u, ZA.mint, 'LEAD', { u, fs: 11 * u, track: 1 / 11 });
  ctx.font = ZA.fB(16 * u); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  ctx.fillText(zaFit(sp ? zaName(sp) : m.species, ts + 10 * u), x + ts / 2, y + ts + 18 * u);
  ctx.restore();
}
// a side's trainer card (column 0 / 6): the side gradient, the bust 124u tall breaking out of the top (clipped by the sides and the bottom
// only), or the silhouette. o: { hov (your card: the ring and the pencil disc), sc (the foe's focus scale), dx, a }
function zaTrainerCard(x, y, ts, you, src, k, o, u) {
  const r = 14 * u;
  ctx.save(); ctx.globalAlpha *= k * (o.a ?? 1);
  ctx.save(); ctx.translate(x, y); zaRR(0, 0, ts, ts, r);
  ctx.fillStyle = zaGrad('tc' + (you ? 'y' : 'f') + Math.round(ts), () => { const g = ctx.createLinearGradient(0, 0, 0, ts); g.addColorStop(0, you ? ZA.youA : ZA.foeA); g.addColorStop(1, you ? ZA.youB : ZA.foeB); return g; });
  ctx.fill(); ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y - 40 * u, ts, ts + 40 * u, [0, 0, r, r]); ctx.clip();
  const cx = x + ts / 2 + (o.dx || 0), by = y + ts, s = o.sc || 1;
  if (s !== 1) { ctx.translate(cx, by); ctx.scale(s, s); ctx.translate(-cx, -by); }
  if (!zaBust(src, cx, by, 124 * u, you ? 'r' : 'l')) zaBustBlank(cx, by, 104 * u);
  ctx.restore();
  if (o.hov) {
    zaRR(x, y, ts, ts, r); ctx.lineWidth = 2 * u; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x + ts - 4 * u, y + 4 * u, 10 * u, 0, 6.283); ctx.fillStyle = '#fff'; ctx.fill(); ZI.draw(ctx, 'ph-pencil-simple', x + ts - 4 * u, y + 4 * u, 12 * u, ZA.ink);
  }
  ctx.restore();
}
// The lineup (prebattle §3c-3d.5): your row and the foe's on one grid, x = 722 + c·104 (c 0..6), tiles 92u, so every column lines up.
// You: the trainer at column 0, then the team in fight order (the lead at column 1, the rest in team order), the tiles sliding to their new
// columns when the lead changes (τ 70 ms); the foe mirrored, its trainer at column 6 and its lead at 5. LEAD on both leads. Each row's
// slab is the side colour fading toward the middle (zaSideSlab), its header the YOU / title pennant with the names; the VS rule sits
// between them and turns gold while FIGHT! is focused. Empty slots show a + (yours open the editor)
// Setup's lineup as two group shots (R3D.teamShot) on the two Royale rows, facing each other across the VS rule (y 530): your row (340-520)
// has the header (centre y 352), the slot on the left (ZA_SHOT_SETUP.you, design px) and the team beside it as a compact list (one column,
// fight order); the foe's row (540-720) mirrors it, the slot on the right. Wide slots, because a group of seven poses as a wide row. Your
// slot opens Profile and a row of your list makes that Pokémon the lead; the foe's slot steps the opponent (click, wheel)
const ZA_SHOT_SETUP = { you: [720, 368, 432, 150], foe: [1008, 568, 432, 150] };
function zaLineupShot(F, st, team, lead, tr, fo, V) {
  const u = F.u, X = F.X, Y = F.Y, E = V.E, now = zaUiNow(), mons = (team.mons || []).slice(0, 6), r = 14 * u;
  const ord = mons.length ? [lead, ...mons.map((_, k) => k).filter(k => k !== lead)] : [];
  const sides = [
    { you: true, rc: ZA_SHOT_SETUP.you, list: 1168, k: fo.Y, a: E(0.12, 0.28), dx: -1, team: ord.map(i => mons[i]), trainer: { sprite: avatarSprite(profileAvatar()), name: profileName() }, bust: zaBustSrc(profileAvatar()) },
    { you: false, rc: ZA_SHOT_SETUP.foe, list: 720, k: fo.F, a: E(0.18, 0.28), dx: 1, team: (tr.team || []).slice(0, 6), trainer: { cpu: true, sprite: tr.sprite, name: tr.name }, bust: zaBustSrc(cpuAvatar(tr.id), tr.sprite, tr.id) },
  ];
  for (const s of sides) {
    const [rx, ry, rw, rh] = s.rc, x = X(rx) + s.dx * (1 - s.a) * 40 * u, y = Y(ry), w = rw * u, h = rh * u, hov = overRect(x, y, w, h);
    ctx.save(); ctx.globalAlpha *= s.a; zaSideSlab(X(720) + s.dx * (1 - s.a) * 40 * u, Y(s.you ? 340 : 540), 720 * u, 180 * u, s.you ? ZA.youA : ZA.foeA, s.k, !s.you); ctx.restore();
    // the header: YOU, your name and the team's; the foe's name and title pennant right-aligned, its AI tier at the left
    ctx.save(); ctx.globalAlpha *= s.a * s.k; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
    const hy = Y(s.you ? 352 : 552), hl = X(728), hr = X(1432);
    if (s.you) {
      let hx = hl; hx += zaPennant(hx, hy - 10 * u, null, 20 * u, ZA.youA, 'YOU', { u, fs: 12 * u, ink: '#fff' }) + 10 * u;
      const nm = zaYouName(); ctx.textAlign = 'left';
      if (nm) { ctx.font = ZA.fB(22 * u); ctx.fillStyle = '#fff'; const t = zaFit(nm, 280 * u); ctx.fillText(t, hx, hy + u); hx += zaW(t, ctx.font) + 8 * u; }
      ctx.font = ZA.fBR(16 * u); ctx.fillStyle = '#fff'; ctx.globalAlpha *= st.sel === 0 ? 1 : 0.65; ctx.fillText(zaFit((nm ? '\u00B7 ' : '') + zaPk(team.name || ''), hr - hx), hx, hy + u);
    } else {
      const title = zaPk(tr.title || '').toUpperCase(), tpw = title ? zaPennantW(20 * u, title, { u, fs: 11 * u }) : 0;
      if (title) zaPennant(hr - tpw, hy - 10 * u, tpw, 20 * u, ZA.foeD, title, { u, fs: 11 * u, ink: '#fff' });
      ctx.font = ZA.fB(22 * u); ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; const nx = hr - tpw - 10 * u, nt = zaFit(zaPk(tr.name), 300 * u); ctx.fillText(nt, nx, hy + u);
      ctx.font = ZA.fBR(16 * u); ctx.textAlign = 'left'; ctx.globalAlpha *= st.sel === 3 ? 1 : 0.65;
      ctx.fillText(zaFit(zaTierName(st.diff ? DIFFS[st.diff] : tr.difficulty) + ' AI', nx - zaW(nt, ZA.fB(22 * u)) - 12 * u - hl), hl, hy + u);
    }
    ctx.restore();
    // the slot: the side's lit card (the stand-in, with the bust, while the shot loads), the shot through a hole, the focus dim as an
    // overlay (the shot is on the 3D canvas), the ring
    ctx.save(); ctx.globalAlpha *= s.a; ctx.translate(x, y); zaRR(0, 0, w, h, r);
    ctx.fillStyle = zaGrad('ss' + (s.you ? 'y' : 'f') + Math.round(h), () => { const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, s.you ? ZA.youA : ZA.foeA); g.addColorStop(1, s.you ? ZA.youB : ZA.foeB); return g; });
    ctx.fill(); ctx.restore();
    const drew = s.a > 0 && zaTeamShot({ side: s.you ? 'you' : 'foe', trainer: s.trainer, team: s.team, x, y, w, h, radius: r, mirror: !s.you });
    if (drew) zaHole(x, y, w, h, r);
    else { ctx.save(); zaRR(x, y, w, h, r); ctx.clip(); if (!zaBust(s.bust, x + w / 2, y + h + 6 * u, h * 1.3, s.you ? 'r' : 'l', s.a)) zaBustBlank(x + w / 2, y + h, h * 1.05, s.a); ctx.restore(); }
    if (s.k < 0.995) { zaRR(x, y, w, h, r); ctx.fillStyle = `rgba(6,52,76,${((1 - s.k) * 0.85).toFixed(3)})`; ctx.fill(); }
    // no idle ring (§2.2: no borders; the lit fill already sets the slot off its slab, as on Loading's cards): white only on hover
    ctx.save(); ctx.globalAlpha *= s.a; if (hov) { zaRR(x, y, w, h, r); ctx.lineWidth = 2.5 * u; ctx.strokeStyle = '#fff'; ctx.stroke(); }
    if (hov && s.you) { ctx.beginPath(); ctx.arc(x + w - 18 * u, y + 18 * u, 12 * u, 0, 6.283); ctx.fillStyle = '#fff'; ctx.fill(); ZI.draw(ctx, 'ph-pencil-simple', x + w - 18 * u, y + 18 * u, 14 * u, ZA.ink); }
    ctx.restore();
    if (s.you) hot(x, y, w, h, { click: () => zaSetupProfile(st) });
    else { const step = d => { st.opp = (st.opp + d + TRAINERS.length) % TRAINERS.length; zaSfx('cycle'); }; hot(x, y, w, h, { click: () => step(1), wheel: d => { if (now - ZSU.whT < 90) return; ZSU.whT = now; step(Math.sign(d)); } }); }
    // the team beside the slot, one Pokémon a row
    zaTeamInfo(s.team, X(s.list), y + 12.5 * u, 272 * u, 1, 25 * u, u, { a: E((s.you ? 0.12 : 0.18) + 0.1, 0.2), k: s.k,
      click: s.you ? k => { const i = ord[k]; if (i != null && st.lead !== i) { st.lead = i; zaSfx('cycle'); } } : null, add: s.you && mons.length < 6 ? () => zaSetupEdit(st) : null });
  }
  // the VS rule between the rows: hairlines grow out from "VS" (1080, 530); gold while FIGHT! is focused
  const g = E(0.3, 0.3), gold = fo.vs, vy = Y(530), L0 = X(1050), R0 = X(1110), ln = (X(1050) - X(722)) * g;
  ctx.save(); ctx.globalAlpha *= E(0.3, 0.2);
  for (const [c, al] of [[ZA.hair, 1 - gold], [ZA.goldS, gold]]) { if (al <= 0.01) continue; ctx.save(); ctx.globalAlpha *= al; ctx.fillStyle = c; ctx.fillRect(L0 - ln, vy - u, ln, 2 * u); ctx.fillRect(R0, vy - u, ln, 2 * u); ctx.restore(); }
  ctx.font = ZA.fD(16 * u); ctx.letterSpacing = 4 * u + 'px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.save(); ctx.globalAlpha *= 0.6 * (1 - gold); ctx.fillStyle = '#fff'; ctx.fillText('VS', X(1080) + 2 * u, vy + u); ctx.restore();
  if (gold > 0.01) { ctx.save(); ctx.globalAlpha *= gold; ctx.fillStyle = ZA.gold; ctx.shadowColor = ZA.goldG; ctx.shadowBlur = 8 * u; ctx.fillText('VS', X(1080) + 2 * u, vy + u); ctx.restore(); }
  ctx.restore(); ctx.letterSpacing = '0px';
}
function zaLineup(F, st, team, lead, tr, fo, V) {
  if (zaShotOn()) return zaLineupShot(F, st, team, lead, tr, fo, V);
  const u = F.u, X = F.X, Y = F.Y, ts = 92 * u, now = zaUiNow(), dt = zaDt(), calm = ZA.calm, E = V.E, T = V.T, pad = INPUT.usingPad;
  const live = window.R3D && typeof R3D.headcam === 'function', mons = (team.mons || []).slice(0, 6), foeMons = (tr.team || []).slice(0, 6);
  const key = st.team + '|' + mons.map(m => m.species).join(','); if (ZSU.txKey !== key) { ZSU.txKey = key; ZSU.tx = {}; }
  const ord = mons.length ? [lead, ...mons.map((_, k) => k).filter(k => k !== lead)] : [];
  const yA = E(0.12, 0.28), fA = E(0.18, 0.28), col = c => 722 + c * 104;
  const pop = d => calm ? E(d, 0.12) : Math.max(V.k, ZA.eBack(ZA.c01((T - d) / 0.18), 1.3));
  if (ZSU.lad !== ZA.sceneN) { ZSU.lad = ZA.sceneN; if (!V.back) for (let c = 1; c < 7; c++) zaSfx('move', 1, { at: 120 + 99 + zaStagger(c, 7, 1, 30, 240) * 1000, rate: Math.pow(2, (c - 1) / 12), vol: 0.1 }); }   // the ladder (premium B3): your six tiles, each tick at its pop's peak (never more than 6)
  // the slabs
  ctx.save(); ctx.globalAlpha *= yA; zaSideSlab(X(720) - (1 - yA) * 40 * u, Y(340), 720 * u, 180 * u, ZA.youA, fo.Y, false); ctx.restore();
  ctx.save(); ctx.globalAlpha *= fA; zaSideSlab(X(720) + (1 - fA) * 40 * u, Y(540), 720 * u, 180 * u, ZA.foeA, fo.F, true); ctx.restore();
  // your header: the YOU pennant, your name (unless it is the default), the team's name
  ctx.save(); ctx.globalAlpha *= yA * fo.Y; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  let hx = X(col(1)); const hy = Y(358), nm = zaYouName(), hr = X(col(6) + 92);
  hx += zaPennant(hx, hy - 10 * u, null, 20 * u, ZA.youA, 'YOU', { u, fs: 12 * u, ink: '#fff' }) + 10 * u;
  if (nm) { ctx.font = ZA.fB(22 * u); ctx.fillStyle = '#fff'; const s = zaFit(nm, 280 * u); ctx.fillText(s, hx, hy + u); hx += zaW(s, ctx.font) + 8 * u; }
  ctx.font = ZA.fBR(16 * u); ctx.fillStyle = '#fff'; ctx.globalAlpha *= st.sel === 0 ? 1 : 0.65; ctx.fillText(zaFit((nm ? '\u00B7 ' : '') + zaPk(team.name || ''), hr - hx), hx, hy + u);
  ctx.restore();
  // the foe's header: its name and title pennant right-aligned to column 5's right edge, the AI tier at the row's left end
  ctx.save(); ctx.globalAlpha *= fA * fo.F; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  const fy = Y(558), title = zaPk(tr.title || '').toUpperCase(), tpw = title ? zaPennantW(20 * u, title, { u, fs: 11 * u }) : 0, fr = X(col(5) + 92);
  if (title) zaPennant(fr - tpw, fy - 10 * u, tpw, 20 * u, ZA.foeD, title, { u, fs: 11 * u, ink: '#fff' });
  ctx.font = ZA.fB(22 * u); ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.fillText(zaFit(zaPk(tr.name), 300 * u), fr - tpw - 10 * u, fy + u);
  ctx.font = ZA.fBR(16 * u); ctx.textAlign = 'left'; ctx.globalAlpha *= st.sel === 3 ? 1 : 0.65;
  ctx.fillText(zaTierName(st.diff ? DIFFS[st.diff] : tr.difficulty) + ' AI', X(col(0)), fy + u);
  ctx.restore();
  // the trainer cards: yours opens Profile; the foe's steps the opponent (click, wheel) and slides in on a change
  {
    const x = X(col(0)), y = Y(376), hov = overRect(x, y - 32 * u, ts, ts + 32 * u), a = pop(0.12);
    zaTrainerCard(x, y, ts, true, zaBustSrc(profileAvatar()), fo.Y, { hov, a: E(0.12, 0.12), sc: 0.85 + 0.15 * a }, u);
    hot(x, y - 32 * u, ts, ts + 32 * u, { click: () => zaSetupProfile(st) });
  }
  {
    if (ZSU.foeId !== tr.id) { if (ZSU.foeId != null) ZSU.foeT = now; ZSU.foeId = tr.id; }
    const x = X(col(6)), y = Y(576), sl = calm ? 1 : ZA.ease((now - ZSU.foeT) / 180), a = pop(0.18);
    zaTrainerCard(x, y, ts, false, zaBustSrc(cpuAvatar(tr.id), tr.sprite, tr.id), fo.F, { a: E(0.18, 0.12) * sl, sc: (0.85 + 0.15 * a) * (1 + 0.04 * fo.foe), dx: (1 - sl) * 30 * u }, u);
    const step = d => { st.opp = (st.opp + d + TRAINERS.length) % TRAINERS.length; zaSfx('cycle'); };
    hot(x, y - 32 * u, ts, ts + 32 * u, { click: () => step(1), wheel: d => { if (now - ZSU.whT < 90) return; ZSU.whT = now; step(Math.sign(d)); } });
  }
  // your tiles: fight order, sliding to their columns; a click makes one the lead
  for (let k = 0; k < 6; k++) {
    const c = 1 + k, d = 0.12 + zaStagger(c, 7, 1, 30, 240), p = pop(d), sc = 0.85 + 0.15 * p, show = E(d, 0.06);
    if (show <= 0) continue;
    if (k >= ord.length) {   // an empty slot: + opens the editor
      const x = X(col(c)), y = Y(376), hov = overRect(x, y, ts, ts);
      ctx.save(); ctx.globalAlpha *= show * fo.Y; zaRR(x, y, ts, ts, 14 * u); ctx.fillStyle = hov ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.06)'; ctx.fill();
      ZI.draw(ctx, 'ph-plus', x + ts / 2, y + ts / 2, 22 * u, '#fff', hov ? 0.7 : 0.35); ctx.restore();
      hot(x, y, ts, ts, { click: () => zaSetupEdit(st) }); continue;
    }
    const i = ord[k], m = mons[i], tg = col(c), cur = ZSU.tx[i] ?? tg, nx = calm ? tg : cur + (tg - cur) * (1 - Math.exp(-dt / 0.07)); ZSU.tx[i] = Math.abs(tg - nx) < 0.05 ? tg : nx;
    const x0 = X(ZSU.tx[i]), y0 = Y(376), hov = overRect(x0, y0, ts, ts), lift = (k === 0 ? 6 * u * fo.lift : 0) + (hov ? 3 * u : 0);
    const w = ts * sc, x = x0 + (ts - w) / 2, y = y0 + (ts - w) / 2 - lift, kk = fo.Y * (k > 0 ? 1 - 0.3 * fo.lift : 1);
    zaSetupTile(m, x, y, w, { lead: k === 0, k: kk, hov, live }, u * sc);
    hot(x0, y0 - lift, ts, ts, { click: () => { if (st.lead !== i) { st.lead = i; zaSfx('cycle'); } } });
  }
  // the foe's tiles, mirrored: its lead at column 5, then outward
  for (let k = 0; k < 6; k++) {
    const c = 5 - k, d = 0.18 + zaStagger(6 - c, 7, 1, 30, 240), p = pop(d), sc = 0.85 + 0.15 * p, show = E(d, 0.06);
    if (show <= 0) continue;
    const x0 = X(col(c)), y0 = Y(576);
    if (k >= foeMons.length) { ctx.save(); ctx.globalAlpha *= show * fo.F; zaRR(x0, y0, ts, ts, 14 * u); ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill(); ctx.restore(); continue; }
    const w = ts * sc; zaSetupTile(foeMons[k], x0 + (ts - w) / 2, y0 + (ts - w) / 2, w, { lead: k === 0, mirror: true, k: fo.F, live }, u * sc);
  }
  // the VS rule: hairlines grow out from "VS"; gold while FIGHT! is focused
  {
    const g = E(0.3, 0.3), vy = Y(530), gold = fo.vs, L0 = X(1050), R0 = X(1110), ln = (X(1050) - X(722)) * g;
    ctx.save(); ctx.globalAlpha *= E(0.3, 0.2);
    for (const [c, al] of [[ZA.hair, 1 - gold], [ZA.goldS, gold]]) { if (al <= 0.01) continue; ctx.save(); ctx.globalAlpha *= al; ctx.fillStyle = c; ctx.fillRect(L0 - ln, vy - u, ln, 2 * u); ctx.fillRect(R0, vy - u, ln, 2 * u); ctx.restore(); }
    ctx.font = ZA.fD(16 * u); ctx.letterSpacing = 4 * u + 'px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.save(); ctx.globalAlpha *= 0.6 * (1 - gold); ctx.fillStyle = '#fff'; ctx.fillText('VS', X(1080) + 2 * u, vy + u); ctx.restore();
    if (gold > 0.01) { ctx.save(); ctx.globalAlpha *= gold; ctx.fillStyle = ZA.gold; ctx.shadowColor = ZA.goldG; ctx.shadowBlur = 8 * u; ctx.fillText('VS', X(1080) + 2 * u, vy + u); ctx.restore(); }
    ctx.restore(); ctx.letterSpacing = '0px';
  }
}
// za_tm's stats footer: three label-over-value columns. Your team's levels, the foe's (gold when its average is 10+ above yours: flow R3.6),
// and your record against this trainer at this tier (Results' STORE 'record', flow R10). A changed value crossfades over 120 ms
function zaStatsFooter(F, st, team, tr, a) {
  if (a <= 0) return;
  const u = F.u, x = F.X(96), y = F.Y(516), w = 560 * u, h = 84 * u, now = zaUiNow(), tier = st.diff ? DIFFS[st.diff] : tr.difficulty, rk = tr.id + ':' + tier;
  if (ZSU.recN !== ZA.sceneN) { ZSU.recN = ZA.sceneN; const all = STORE.get('record', {}); ZSU.rec = all && typeof all === 'object' && !Array.isArray(all) ? all : {}; }
  const rc = ZSU.rec[rk], rec = rc && (rc.w || rc.l) ? `${rc.w | 0}W ${rc.l | 0}L` : 'First battle', gap = zaLvAvg(tr.team) - zaLvAvg(team.mons) >= 10;
  const cols = [['Your team', zaLvRange(team.mons), '#fff'], [zaPk(tr.name), zaLvRange(tr.team), gap ? ZA.gold : '#fff'], ['Record', rec, '#fff']];
  ctx.save(); ctx.globalAlpha *= a; if (!ZA.calm) ctx.translate(0, (1 - a) * 12 * u);
  zaRR(x, y, w, h, 8 * u); ctx.fillStyle = 'rgba(1,40,60,0.28)'; ctx.fill();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  cols.forEach(([l, v, c], k) => {
    const cx = x + w * (2 * k + 1) / 6, cw = w / 3 - 16 * u, S = ZSU.fv[k] || (ZSU.fv[k] = { v, old: v, t: -1e9 });
    if (S.v !== v) {   // the latest press wins (premium D1): mid-swap, the old value goes and the new carries on the fade-in
      const q0 = ZA.c01((now - S.t) / 120);
      if (q0 < 1) { S.old = null; S.t = now - q0 * 120; } else { S.old = S.v; S.t = now; }
      S.v = v;
    }
    const q = ZA.calm ? 1 : ZA.c01((now - S.t) / 120);
    ctx.font = ZA.fB(15 * u); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillText(zaFit(l, cw), cx, y + 28 * u);
    ctx.font = ZA.fB(24 * u); ctx.fillStyle = c;
    if (q < 1 && S.old != null) { ctx.save(); ctx.globalAlpha *= 1 - q; ctx.fillText(zaFit(S.old, cw), cx, y + 58 * u); ctx.restore(); }
    ctx.save(); ctx.globalAlpha *= q; ctx.fillText(zaFit(v, cw), cx, y + 58 * u); ctx.restore();
  });
  ctx.restore();
}
// Battle setup, desktop (prebattle §3c; VISUAL-PLAN §4.2 Battle setup, §5 O8). The phone layout wraps this further down
SetupScene.zaFramed = true;
SetupScene.draw = function () {
  zaBg('list'); const F = zaFrame(), u = F.u, st = this.st, V = zaVisit(ZSU), E = V.E, pad = INPUT.usingPad;
  zaHeader('BATTLE SETUP');
  const items = this.items(), teams = savedTeams(), team = teams[clamp(st.team, 0, teams.length - 1)], tr = TRAINERS[st.opp], lead = clamp(st.lead | 0, 0, Math.max(0, team.mons.length - 1));
  const fo = zaSetupFocus(st);
  st.place = i => i < 6 ? { y: F.Y(120 + i * 64), h: 56 * u } : { y: F.Y(640), h: 80 * u };
  drawMenu(items, st, F.X(376), F.Y(120), 560 * u, 64);
  zaStatsFooter(F, st, team, tr, E(0.28, 0.26));
  const ar = st.arena < 0 ? null : ARENAS[st.arena], wx = WEATHERS[st.weather] || '';
  if (ZSU.wx !== wx) { if (ZSU.wx != null) ZSU.wxT = zaUiNow(); ZSU.wx = wx; }
  const wxK = ZA.calm ? 1 : 1 + 0.15 * (1 - ZA.ease((zaUiNow() - ZSU.wxT) / 200)), aa = E(0.06, 0.28);
  ctx.save(); if (!ZA.calm) ctx.translate((1 - aa) * 32 * u, 0);
  zaArenaCard(ar, F.X(720), F.Y(120), 720 * u, 196 * u, wx, { u, a: aa * fo.A, t: V.T, st, wxK });
  ctx.restore();
  zaLineup(F, st, team, lead, tr, fo, V);
  zaDesc(ZA.descNow, F.X(768), F.Y(754), F.X(96), F.X(1440), u, E(0.32, 0.2), E(0.32, 0.3)); ZA.descNow = '';
  const Ed = zaEdges();
  backButton(() => setScene(MenuScene));
  zaPrompts([[pad ? ['xbox_lb', 'xbox_rb'] : ['key_q', 'key_e'], 'Opponent', () => { st.opp = (st.opp + 1) % TRAINERS.length; zaSfx('cycle'); }], [[pad ? 'xbox_y' : 'key_t'], 'Edit team', () => zaSetupEdit(st)]], zaSlotR(Ed), Ed.B - 34 * u, u);
};
profileChip = function (x, y, w, h, from) {   // phones only (the desktop's trainer card opens Profile)
  const s = S(), on = overRect(x, y, w, h);
  zaGlass(x, y, w, h, { r: h / 2, fill: on ? ZA.rowHov : ZA.slab });   // the kit's pill: slab idle, the hover tone on hover (no blue glow)
  avatarTile(profileAvatar(), x + 5, y + 4, h - 8, null);
  text(profileName(), x + h + 10, y + h / 2 + 1, Math.max(11, 15 * s), '#fff', 'left', null);
  hot(x, y, w, h, { click: () => { if (from === SetupScene) zaSetupSave(SetupScene.st); ProfileScene.back = from; uiBlip(880, 0.05); setScene(ProfileScene); } });
};
// Battle setup's state and input (P.P0; flow-audit R2, R3, R5; bug-audit B09):
//   enter   a first run (no saved setup) meets Blue on Normal in a random arena, not a Champion mirror match; every visit clamps the
//           saved values into range, so a bad save never throws; the cursor opens on FIGHT!
//   update  Enter / A on a value row moves the cursor to FIGHT!; Q / E (LB / RB) step the opponent from any row; a pad's Start fights
//           from any row (Esc and P are Start's keyboard keys: Esc is Back here); T (Y on a pad) edits the team (flow R5)
{ const enter0 = SetupScene.enter, upd0 = SetupScene.update;
  SetupScene.enter = function () {
    const first = !this._zaSeen && STORE.get('setup', null) == null; this._zaSeen = true;
    const r = enter0.apply(this, arguments), st = this.st, teams = savedTeams();
    if (first) Object.assign(st, { opp: Math.min(1, TRAINERS.length - 1), diff: 2, arena: -1 });
    const n = (v, lo, hi, d) => Number.isInteger(v) && v >= lo && v <= hi ? v : d;
    st.opp = n(st.opp, 0, TRAINERS.length - 1, 0); st.diff = n(st.diff, 0, DIFFS.length - 1, 0); st.arena = n(st.arena, -1, ARENAS.length - 1, -1);
    st.weather = n(st.weather, 0, WEATHERS.length - 1, 0); st.team = n(st.team, 0, teams.length - 1, 0);
    st.lead = n(st.lead, 0, Math.max(0, ((teams[st.team] && teams[st.team].mons) || []).length - 1), 0);
    st.sel = Math.max(0, this.items().findIndex(x => x.primary));
    ZSU.tK = !!KEYS.KeyT;
    return r;
  };
  SetupScene.update = function (dt) {
    const st = this.st, items = this.items(), fi = items.findIndex(x => x.primary), tk = !!KEYS.KeyT, tHit = tk && !ZSU.tK; ZSU.tK = tk;
    if (!st._pressFn && fi >= 0) {
      if (INPUT.hit('START') && !KEYS.Escape && !KEYS.KeyP) { st.sel = fi; zaPress(st, () => this.go()); return; }
      if (tHit || INPUT.hit('Y')) { zaSetupEdit(st); return; }
      if (INPUT.hit('TABL') || INPUT.hit('TABR')) { st.opp = (st.opp + (INPUT.hit('TABL') ? -1 : 1) + TRAINERS.length) % TRAINERS.length; zaSfx('cycle'); }
      const it = items[st.sel];
      if (okHit() && it && !it.act && st.sel !== fi) { st.sel = fi; zaSfx('move'); INPUT.prev.OK = INPUT.cur.OK; INPUT.prev.A = INPUT.cur.A; }
    }
    zaSetupPrefetch(st);
    return upd0.call(this, dt);
  };
  // A chosen arena (not Random), opponent and team held for 0.8 s start loading and warming behind Setup (R3D.prefetch), so FIGHT!'s
  // load finds them ready. A newer load, FIGHT!'s own or the next pick's, makes it stale (battle3d's load token); what it finished stays.
  const zaSetupPrefetch = st => {
    try {
      const ar = st.arena >= 0 && ARENAS[st.arena], team = savedTeams()[st.team], tr = TRAINERS[st.opp];
      if (!ar || !team || !tr || !window.R3D || !R3D.prefetch) return;
      const k = [st.arena, st.opp, st.team, team.mons.map(m => m.species).join()].join('|'), now = performance.now();
      if (k !== ZSU.pfK) { ZSU.pfK = k; ZSU.pfT = now; return; }
      if (ZSU.pfDone === k || now - ZSU.pfT < 800) return;
      ZSU.pfDone = k;
      R3D.prefetch({ arena: ar, player: { name: profileName(), sprite: avatarSprite(profileAvatar()), team: team.mons }, cpu: { name: tr.name, cpu: true, sprite: tr.sprite, team: tr.team } }).catch(() => {});
    } catch (e) { /* the fight loads at FIGHT! as before */ }
  };
}

// ================================================================ loading ================================================================
// The tips after the first 3 fights (flow R4), each checked against the sim: held moves fire on the cooldown's end (the input buffer),
// lasers clash (updateClash), Tab / R3 lock on (ZA_CTL), a switching move's free swap (selfSwitch -> side.freeSwap), the wheel / D-pad
// zoom (ZA_CTL), Esc frees the mouse and pauses (battle3d.ts takeLostLock). [keyboard and mouse, pad] (one entry: both)
const ZA_TIPS = [
  ['Hold a move\u2019s button to fire it the moment its cooldown ends.'],
  ['Two lasers that meet head-on clash.'],
  ['Tab locks the camera on your opponent.', 'Press the right stick in to lock the camera on your opponent.'],
  ['U-turn and other switching moves give you a free swap.'],
  ['The mouse wheel zooms the camera in and out.', 'D-pad up and down zooms the camera in and out.'],
  ['Esc frees the mouse and pauses an offline fight.', 'Start pauses an offline fight.'],
];
// the arena's own picture as Loading's ground: baked once per arena and window size at half resolution, blurred 3px with a 4% overscan
// (hides the blur's soft edge), under a navy wash that deepens toward the foot (prebattle §4d.3)
const _zaArenaBg = new Map();
function zaArenaBg(ar) {
  const im = ar && img(ar.preview || ar.thumb || ar.image); if (!im || !im.naturalWidth) return;
  const k = (ar.id || ar.name) + '|' + Math.ceil(VW) + 'x' + Math.ceil(VH); let c = _zaArenaBg.get(k);
  if (!c) {
    c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(VW / 2)); c.height = Math.max(1, Math.ceil(VH / 2)); const g = c.getContext('2d');
    const s = Math.max(c.width / im.naturalWidth, c.height / im.naturalHeight) * 1.04;
    g.filter = 'blur(3px)'; g.drawImage(im, (c.width - im.naturalWidth * s) / 2, (c.height - im.naturalHeight * s) / 2, im.naturalWidth * s, im.naturalHeight * s); g.filter = 'none';
    const w = g.createLinearGradient(0, 0, 0, c.height); w.addColorStop(0, 'rgba(3,24,58,0.55)'); w.addColorStop(0.55, 'rgba(3,24,58,0.62)'); w.addColorStop(1, 'rgba(1,14,36,0.86)');
    g.fillStyle = w; g.fillRect(0, 0, c.width, c.height);
    if (_zaArenaBg.size > 10) _zaArenaBg.clear(); _zaArenaBg.set(k, c);
  }
  ctx.drawImage(c, 0, 0, VW, VH);
}
// a fighter's lit card (za_za-clubmenu's art cards; prebattle §4c): the side gradient, the bust 430u tall standing on the card's foot and
// breaking 50u out of the top (clipped by the sides and the bottom), a foot shade, the name in the wide caps 36u and the tracked sub-line.
// a: the card's entrance, ba: the bust's (it rises 28u), ph: the idle breathing's phase (s), dx: the card's travel
function zaFighterCard(F, x, y, w, h, p, toward, a, ba, T, ph) {
  if (a <= 0) return;
  const u = F.u, r = 20 * u, you = p.side === 'you';
  ctx.save(); ctx.globalAlpha *= a;
  ctx.save(); ctx.translate(x, y); zaRR(0, 0, w, h, r);
  ctx.fillStyle = zaGrad('fc' + (you ? 'y' : 'f') + Math.round(h), () => { const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, you ? ZA.youA : ZA.foeA); g.addColorStop(1, you ? ZA.youB : ZA.foeB); return g; });
  ctx.fill(); ctx.restore();
  const shade = () => { ctx.save(); zaRR(x, y, w, h, r); ctx.clip(); ctx.translate(x, y);
    ctx.fillStyle = zaGrad('fcS' + Math.round(h), () => { const g = ctx.createLinearGradient(0, h * 0.5, 0, h); g.addColorStop(0, 'rgba(1,22,51,0)'); g.addColorStop(1, 'rgba(1,22,51,0.72)'); return g; });
    ctx.fillRect(0, h * 0.5, w, h * 0.5); ctx.restore(); };
  if (zaShotOn()) {   // the group shot's slot, framed inside the card above the name band (design px: you 104,148 444x288; the foe 988,148)
    shade();
    const sx = x + 8 * u, sy = y + 8 * u, sw = w - 16 * u, sh = h - 92 * u, sr = 14 * u;
    if (zaTeamShot({ side: p.side, trainer: p.trainer, team: p.team, x: sx, y: sy, w: sw, h: sh, radius: sr, mirror: p.side === 'foe' })) zaHole(sx, sy, sw, sh, sr);
    else if (ba > 0) { ctx.save(); zaRR(sx, sy, sw, sh, sr); ctx.clip(); if (!zaBust(p.bust, sx + sw / 2, sy + sh + 8 * u, sh * 1.3, toward, ba)) zaBustBlank(sx + sw / 2, sy + sh, sh * 1.1, ba); ctx.restore(); }
  } else {
    if (ba > 0) {
      ctx.save(); ctx.beginPath(); ctx.roundRect(x, y - 70 * u, w, h + 70 * u, [0, 0, r, r]); ctx.clip();
      const by = y + h + (ZA.calm ? 0 : (1 - ba) * 28 * u + (ZA.breathe(T + ph, 3.2) - 0.5) * 4 * u);
      if (!zaBust(p.bust, x + w / 2, by, 430 * u, toward, ba)) zaBustBlank(x + w / 2, by, 380 * u, ba);
      ctx.restore();
    }
    shade();
  }
  if (p.tag) zaPennant(x + 16 * u, y + 18 * u, null, 22 * u, ZA.foeD, p.tag, { u, fs: 11 * u, ink: '#fff' });
  ctx.save(); ctx.font = ZA.fD(36 * u); ctx.letterSpacing = 0.72 * u + 'px'; const nm = zaFit(p.title, w - 40 * u); ctx.restore(); ctx.letterSpacing = '0px';
  zaTextB(nm, x + w / 2 + 0.36 * u, y + h - 53 * u, { font: ZA.fD(36 * u), color: '#fff', align: 'center', base: 'alphabetic', track: 0.72 * u, sh: ['rgba(1,22,51,0.55)', 8 * u, 3 * u] });
  if (p.sub) { ctx.save(); ctx.globalAlpha *= 0.45; zaTextB(p.sub, x + w / 2 + 1.75 * u, y + h - 23 * u, { font: ZA.fD(14 * u), color: '#fff', align: 'center', base: 'alphabetic', track: 3.5 * u }); ctx.restore(); }
  ctx.restore();
}
// glyph + verb pairs spread evenly between x0 and x1 on cy (the how-to-fight card): glyphs 24u, words in the body face 17u. A glyph
// list may hold a '\u2013' between two caps ("[1]–[6] Swap")
function zaPairsRow(pairs, x0, x1, cy, u) {
  const gh = 24 * u, f = ZA.fB(17 * u), gw = g => ZK[g] ? iconW(g, gh) : zaW(g, f);
  const ws = pairs.map(([gl, v]) => gl.reduce((s, g, k) => s + gw(g) + (k ? 4 * u : 0), 0) + (gl.length ? 8 * u : 0) + zaW(v, f));
  const tot = ws.reduce((a, b) => a + b, 0), gap = pairs.length > 1 ? Math.max(24 * u, (x1 - x0 - tot) / (pairs.length - 1)) : 0;
  let x = pairs.length > 1 ? x0 : (x0 + x1 - tot) / 2;
  ctx.save(); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  pairs.forEach(([gl, v]) => {
    gl.forEach((g, k) => { if (k) x += 4 * u; if (ZK[g]) icon(g, x, cy, gh, 'left'); else { ctx.font = f; ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(g, x, cy + u); } x += gw(g); });
    if (gl.length) x += 8 * u;
    ctx.font = f; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(v, x, cy + u); x += zaW(v, f) + gap;
  });
  ctx.restore();
}
// the how-to-fight card's two rows, from the one controls table (zaControlRows; flow R4)
function zaHowRows(dev) {
  const R = zaControlRows(dev);
  if (dev === 'touch') { const p = R.map(r => [[], r.label + ' \u00B7 ' + r.text]); return [p.slice(0, 3), p.slice(3)]; }
  const g = l => (R.find(r => r.label === l) || { glyphs: [] }).glyphs, sw = g('Swap'), pad = dev === 'pad';
  return [
    [[g('Move'), 'Move'], [g('Camera + aim'), 'Aim'], [['Move 1', 'Move 2', 'Move 3', 'Move 4'].flatMap(g), 'Moves 1\u20134'], [g('Dodge jump'), 'Dodge']],
    [[pad || sw.length < 2 ? sw : [sw[0], '\u2013', sw[sw.length - 1]], 'Swap'], [g('Lock-on'), 'Lock on'], [g('Zoom'), 'Zoom'], [g('Mega Evolve'), 'Mega Evolve'], [g('Pause'), 'Pause']],
  ];
}
// za_tm's detail card as the first three fights' how to fight: a white header strip ("How to fight", "Fight 1 of 3"), a translucent body
// with the two rows of glyph + verb pairs (x 96-1440, y 628-724)
function zaHowCard(F, n, u) {
  const x = F.X(96), y = F.Y(628), w = 1344 * u, sh = 28 * u, bh = 68 * u, r = 8 * u, dev = zaTouch() ? 'touch' : INPUT.usingPad ? 'pad' : 'kb';
  ctx.beginPath(); ctx.roundRect(x, y, w, sh, [r, r, 0, 0]); ctx.fillStyle = '#fefefe'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y + sh, w, bh, [0, 0, r, r]); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
  ctx.save(); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle';
  ctx.font = ZA.fB(18 * u); ctx.textAlign = 'left'; ctx.fillStyle = ZA.inkL; ctx.fillText('How to fight', x + 16 * u, y + sh / 2 + u);
  ctx.font = ZA.fBR(14 * u); ctx.textAlign = 'right'; ctx.globalAlpha *= 0.6; ctx.fillText(`Fight ${n} of 3`, x + w - 16 * u, y + sh / 2 + u);
  ctx.restore();
  const rows = zaHowRows(dev);
  zaPairsRow(rows[0], x + 24 * u, x + w - 24 * u, y + sh + 18 * u, u); zaPairsRow(rows[1], x + 24 * u, x + w - 24 * u, y + sh + 51 * u, u);
}
// after three fights, one tip in its place (x 96-1440, y 664-708): a mint TIP pennant and the sentence
function zaTipLine(F, tip, u) {
  const x = F.X(96), y = F.Y(664), w = 1344 * u, h = 44 * u, s = (INPUT.usingPad && tip[1]) || tip[0];
  zaRR(x, y, w, h, 8 * u); ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fill();
  const pw = zaPennant(F.X(112), y + h / 2 - 11 * u, null, 22 * u, ZA.mint, 'TIP', { u, fs: 12 * u });
  ctx.save(); ctx.font = ZA.fBR(19 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  const tx = F.X(112) + pw + 14 * u; ctx.fillText(zaFit(s, x + w - 16 * u - tx), tx, y + h / 2 + u); ctx.restore();
}
// The status line (prebattle §4c): s, then pct, centred on y 754, the spinner 22u left of the text. Its hairlines are the progress bar:
// the 2u tracks from 96 and 1440 to 17u from the text fill with the 3u accent left to right, through the text, as f goes 0 -> 1. Widths
// are taken with "100%" so the ends hold still while the number counts. Returns the spinner's centre
function zaLoadLine(s, pct, f, F, u, a = 1) {
  ctx.save(); ctx.globalAlpha *= a; const font = ZA.fB(26 * u); ctx.font = font; ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const y = F.Y(754), x0 = F.X(96), x1 = F.X(1440), tw = zaW(s + (pct ? '  100%' : ''), font), sp = 31 * u, unit = sp + tw, c = F.X(768);
  const tx = c - unit / 2 + sp, l = c - unit / 2 - 17 * u, r = c + unit / 2 + 17 * u, L1 = Math.max(0, l - x0), L2 = Math.max(0, x1 - r), fl = ZA.c01(f) * (L1 + L2);
  ctx.fillStyle = ZA.hair; ctx.fillRect(x0, y - u, L1, 2 * u); ctx.fillRect(r, y - u, L2, 2 * u);
  ctx.fillStyle = ZA.accent; ctx.fillRect(x0, y - 1.5 * u, Math.min(fl, L1), 3 * u); if (fl > L1) ctx.fillRect(r, y - 1.5 * u, fl - L1, 3 * u);
  ctx.fillStyle = '#fff'; ctx.fillText(s, tx, y + u);
  if (pct) { ctx.globalAlpha *= 0.75; ctx.fillText(pct, tx + zaW(s + '  ', font), y + u); }
  ctx.restore(); return { x: tx - 22 * u, y };
}
// Loading's matchup card (prebattle §4c, VISUAL-PLAN §4.2 Loading), in draw order: the teal ground and the arena over it (Random runs three
// others past first), the header and weather chip, the two fighter cards, the VS, the arena block, the team strips (online: each side's
// load as a hairline), how to fight or the tip, the status line, Cancel / Leave, and last, while closing, the shutter
function zaMatchup(cfg, sc, S0) {
  const F = zaFrame(), u = F.u, X = F.X, Y = F.Y, V = zaVisit(S0), E = V.E, T = V.T, P = ZA.fight, calm = ZA.calm, now = zaUiNow(), net = P.online, prep = !!sc.started;
  const out = S0.leave != null ? (calm ? ZA.c01((now - S0.leave) / 120) : ZA.eIn((now - S0.leave) / 160)) : 0;
  let ar = cfg.arena;
  if (S0.others.length && T < 0.45 && !calm && !V.k) ar = S0.others[Math.min(S0.others.length - 1, Math.floor(T / 0.15))];
  else if (S0.others.length && S0.landT == null) { S0.landT = now; if (!calm) zaSfx('cycle'); }
  zaBg('list'); ctx.save(); ctx.globalAlpha *= E(0, 0.2); zaArenaBg(ar); ctx.restore();
  ctx.save(); ctx.globalAlpha *= 1 - out;
  zaHeader(net ? 'LINK BATTLE' : 'TRAINER BATTLE', undefined, 'sword');
  if (cfg.weather) zaWxChip(cfg.weather, X(1440), Y(55), u);
  // the cards slide in from the sides (out again on Cancel); the busts rise, the foe's 60 ms later
  const ca = E(0.05, 0.3), mv = (1 - ca) * 60 * u + out * 60 * u;
  zaFighterCard(F, X(96) - mv, Y(140), 460 * u, 380 * u, P.you, 'r', ca, E(0.15, 0.32), T, 0);
  zaFighterCard(F, X(980) + mv, Y(140), 460 * u, 380 * u, P.foe, 'l', ca, E(0.21, 0.32), T, 1.1);
  // the hollow-gold VS (768, 300): lands from 1.5x (easeOutBack, 220 ms) with its sound and a gold flash; idle, a glow breathing over 1.8 s
  {
    const vt = T - 0.35, land = Math.max(V.k, ZA.c01(vt / 0.22)), vk = Math.max(V.k, calm ? E(0.35, 0.12) : ZA.c01(vt / 0.08)), c = zaHollowText('VS', 120 * u);
    if (!S0.vsSnd && land >= (calm ? 1 : 0.42)) { S0.vsSnd = true; zaSfx('confirm', 0, { rate: 1.2, vol: 0.4 }); }
    ctx.save(); ctx.globalAlpha *= E(0.35, 0.3) * 0.9; ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(X(768) - u, Y(150), 2 * u, (224 - 150) * u * E(0.35, 0.3)); ctx.restore();
    if (c && vk > 0) {
      const s = calm ? 1 : 1.5 - 0.5 * ZA.eBack(land, 1.4), dx = -c.w / 2 + 2.4 * u, dy = 0.36 * 120 * u - c.base;
      ctx.save(); ctx.globalAlpha *= vk; ctx.translate(X(768), Y(300)); ctx.scale(s, s); ctx.drawImage(c, dx, dy, c.w, c.h);
      const fl = calm || vt < 0.22 ? 0 : 0.6 * zaFlashK() * (1 - ZA.c01((vt - 0.22) / 0.3)), gl = calm ? 0 : 0.25 * ZA.breathe(T, 1.8), ga = Math.max(fl, gl);
      if (ga > 0.01) { ctx.globalAlpha *= ga; ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(c, dx, dy, c.w, c.h); }
      ctx.restore();
    }
  }
  // the arena block (centre column 556-980): the ARENA pennant wiping in (a 160 ms white flash when Random lands), the name, the description
  {
    const aa = E(0.45, 0.2), rise = calm ? 0 : (1 - E(0.45, 0.3)) * 8 * u, pw = 76 * u, px = X(768) - pw / 2, py = Y(381);
    ctx.save(); ctx.beginPath(); ctx.rect(px - 2, py - 2, (pw + 4) * aa, 22 * u + 4); ctx.clip();
    zaPennant(px, py, pw, 22 * u, ZA.mint, 'ARENA', { u, fs: 12 * u, track: 0.125 });
    const fl = S0.landT != null && !calm ? (1 - ZA.c01((now - S0.landT) / 160)) * zaFlashK() : 0;
    if (fl > 0) { ctx.save(); ctx.globalAlpha *= fl; zaPennant(px, py, pw, 22 * u, '#fff', ''); ctx.restore(); }
    ctx.restore();
    ctx.save(); ctx.globalAlpha *= E(0.45, 0.3); ctx.translate(0, rise); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
    ctx.font = ZA.fD(28 * u); ctx.letterSpacing = 1.1 * u + 'px'; ctx.fillText(zaFit(zaPk(ar ? ar.name : '').toUpperCase(), 408 * u), X(768) + 0.55 * u, Y(428));
    ctx.letterSpacing = '0px'; const df = ZA.fBR(17 * u); ctx.font = df; ctx.globalAlpha *= 0.75;
    zaLines(ar && ar.desc, 392 * u, df, 3).forEach((ln, i) => ctx.fillText(ln, X(768), Y(458) + i * 23 * u));
    ctx.restore();
  }
  // the team strips (fight order, the leads at the outer ends), popping in from the lead inward; online, each side's load under its strip
  const strip = (mons, you) => (mons || []).slice(0, 6).forEach((m, k) => {
    const d = 0.4 + k * 0.035, a = E(d, 0.08); if (a <= 0) return;
    const p = calm ? 1 : Math.max(V.k, ZA.eBack(ZA.c01((T - d) / 0.18), 1.3)), sc2 = 0.8 + 0.2 * p, s = 64 * u, x = X(you ? 104 + k * 76 : 1368 - k * 76), y = Y(540);
    ctx.save(); ctx.globalAlpha *= a; ctx.translate(x + s / 2, y + s / 2); ctx.scale(sc2, sc2); ctx.translate(-(x + s / 2), -(y + s / 2));
    zaRR(x, y, s, s, 8 * u); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    const im = portrait(toId(m.species));
    if (im && im.naturalWidth) { ctx.save(); zaRR(x, y, s, s, 8 * u); ctx.clip(); if (!you) { ctx.translate(2 * x + s, 0); ctx.scale(-1, 1); } ctx.drawImage(im, x + 3 * u, y + 3 * u, s - 6 * u, s - 6 * u); ctx.restore(); }
    if (k === 0) { zaRR(x, y, s, s, 8 * u); ctx.lineWidth = 2 * u; ctx.strokeStyle = '#fff'; ctx.stroke(); zaPennant(x - 3 * u, y + 4 * u, null, 16 * u, ZA.mint, 'LEAD', { u, fs: 10 * u, track: 0.1 }); }
    ctx.restore();
  });
  if (zaShotOn()) {   // with the group shots, the teams as compact lists (two columns, three rows) under the cards
    const ia = E(0.4, 0.2); zaTeamInfo(P.you.team, X(96), Y(550), 460 * u, 2, 24 * u, u, { a: ia }); zaTeamInfo(P.foe.team, X(980), Y(550), 460 * u, 2, 24 * u, u, { a: ia });
  } else { strip(P.you.team, true); strip(P.foe.team, false); }
  if (net) {
    const hl = (x, f, c) => { ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(x, Y(616) - u, 444 * u, 2 * u); ctx.fillStyle = c; ctx.fillRect(x, Y(616) - 1.5 * u, 444 * u * ZA.c01(f), 3 * u); };
    ctx.save(); ctx.globalAlpha *= E(0.5, 0.3); hl(X(104), sc.frac, ZA.accent); hl(X(988), NET.peerLoad || 0, ZA.foe); ctx.restore();
  }
  // how to fight (the first 3 fights) or a tip, rising in
  {
    const ha = E(0.55, 0.28); ctx.save(); ctx.globalAlpha *= ha; if (!calm) ctx.translate(0, (1 - ha) * 16 * u);
    if (S0.fights < 3) zaHowCard(F, S0.fights + 1, u); else zaTipLine(F, S0.tip, u);
    ctx.restore();
  }
  // the status line and the spinner; Cancel (offline, before the warm-up) or Leave (online)
  S0.f += (sc.frac - S0.f) * (1 - Math.exp(-zaDt() / 0.08));
  const msg = !prep && sc.t > 45 ? '' : prep ? (net && (NET.peerLoad ?? 1) < 1 ? `Waiting for ${P.foe.name}` : 'Preparing the fighters') : 'Loading the arena';
  if (msg) { const sp = zaLoadLine(msg, prep ? '' : Math.round(ZA.c01(S0.f) * 100) + '%', prep ? 1 : Math.max(0.02, S0.f), F, u, E(0.5, 0.3)); if (S0.closeT == null && S0.leave == null) zaBusy({ x: sp.x, y: sp.y, size: 18 * u }); else zaBusy(null); }
  else { zaBusy(null); zaMsgLine('Couldn\u2019t load this battle. Esc to go back.', X(768), Y(754), u); }
  if (net) backButton(() => netLeave(''), { label: 'Leave' });
  else if (!prep && S0.leave == null) backButton(() => zaLoadCancel(S0), { label: 'Cancel' });
  ctx.restore();
  zaLoadShutter(S0, now);
}
// the shutter into the fight: the bands close over 260 ms (easeInCubic) with "TRAINER BATTLE" and the arena riding their edges, and the
// scene switches behind the black; zaIntro opens the same bands. Reduced motion: a 120 ms fade to the band colour
function zaLoadShutter(S0, now) {
  if (S0.closeT == null) return;
  const e = (now - S0.closeT) / 1000, k = ZA.c01(e / S0.dur);
  if (ZA.calm) { ctx.save(); ctx.globalAlpha *= k; ctx.fillStyle = ZA.band; ctx.fillRect(0, 0, VW, VH); ctx.restore(); return; }
  zaShutterP((VH / 2) * ZA.eIn(k), ZA.fight && ZA.fight.online ? 'LINK BATTLE' : 'TRAINER BATTLE', String((ZA.fight && ZA.fight.arena && ZA.fight.arena.name) || '').toUpperCase(), e - S0.dur);
}
function zaLoadCancel(S0) { if (S0.leave != null || S0.closeT != null) return; S0.leave = zaUiNow(); zaSfx('back'); zaBusy(null); }
// The LoadingScene wrapper. ZA.fight is the one source for the matchup card, the intro plates (P.P3) and the online wait. The original's
// update runs with setScene captured: the switch into the fight waits behind the shutter, anything else (netLeave) passes straight through.
// Offline, Esc / B / Cancel before the warm-up slides the cards out and goes back to Setup (Battle3D.load finishes in the background;
// flow R14, bug-audit B06). The fight doesn't start before the entrance has landed (0.85 s, or sooner on a key), so the frames the GPU
// holds during the warm-up show the finished card. STORE 'fights' counts every fight that starts here (the how-to-fight card reads it)
const _LoadingScene = LoadingScene;
const zaFoeTrainer = (name, sprite) => {   // the CPU trainer a fight is against (offline): Setup's opponent when it matches, else by name + sprite
  const t = TRAINERS[SetupScene.st.opp];
  return t && t.name === name && (!sprite || t.sprite === sprite) ? t : TRAINERS.find(x => x.name === name && (!sprite || x.sprite === sprite)) || null;
};
LoadingScene = function (cfg) {
  const sc = _LoadingScene(cfg), up0 = sc.update, net = !!NET.role, tr = net ? null : zaFoeTrainer(cfg.cpu.name, cfg.cpu.sprite);
  const rnd = !net && SetupScene.st.arena < 0 && (window.ARENAS || []).length > 1, others = rnd ? ARENAS.filter(a => a !== cfg.arena) : [];
  const S0 = { f: 0, closeT: null, next: null, leave: null, dur: ZA.calm ? 0.12 : 0.26, counted: false, vsSnd: false, landT: null,
    others: others.length ? [0, 1, 2].map(k => others[(k * 3 + Math.floor(Math.random() * others.length)) % others.length]) : [],
    fights: Math.max(0, Number(STORE.get('fights', 0)) || 0), tip: ZA_TIPS[Math.floor(Math.random() * ZA_TIPS.length)] };
  const yn = zaYouName(), tier = cfg.cpu.tier ? zaTierName(cfg.cpu.tier).toUpperCase() : '';
  // a guest plays side 1 (cfg.me): its own team is cfg.cpu and the host's is cfg.player (NET). The foe's trainer carries the other
  // player's 3D pick (tr3d, look3d: zaShotTrainer)
  const mine = cfg.me === 1 ? cfg.cpu : cfg.player, them = cfg.me === 1 ? cfg.player : cfg.cpu;
  // the foe's sub-line mirrors yours (its title, then its levels); its tier pennant drops when it would only repeat the title
  // ("CHAMPION" twice on Blue's card read as a mistake)
  const fTitle = net ? 'Online' : zaPk(tr ? tr.title : '') || 'Trainer', fTag = net || tier === fTitle.toUpperCase() ? '' : tier;
  ZA.fight = {
    online: net, arena: cfg.arena, weather: cfg.weather || '',
    you: { side: 'you', name: yn || 'You', title: (yn || 'You').toUpperCase(), sub: ('Your team \u00B7 ' + zaLvRange(mine.team)).toUpperCase(), bust: zaBustSrc(mine.avatar), team: mine.team,
      trainer: { sprite: mine.sprite, name: mine.name } },
    foe: { side: 'foe', name: them.name || 'Opponent', title: String(them.name || 'Opponent').toUpperCase(), sub: (fTitle + ' \u00B7 ' + zaLvRange(them.team)).toUpperCase(), tag: fTag,
      tier: them.tier, bust: zaBustSrc(them.avatar, net ? null : them.sprite, tr && tr.id), team: them.team,
      trainer: { cpu: !net, remote: net, sprite: them.sprite, name: them.name, tr3d: them.tr3d, look3d: them.look3d } },
  };
  sc.update = function (dt) {
    const now = zaUiNow();
    if (S0.closeT != null) { if (now - S0.closeT >= S0.dur * 1000) { const s = S0.next; S0.closeT = null; S0.next = null; setScene(s); } return; }
    if (S0.leave != null) { if (now - S0.leave >= (ZA.calm ? 120 : 160)) { S0.leave = null; ZA.dir = 1; setScene(SetupScene); } return; }
    if (backHit() && (net || !this.started)) { if (net) return netLeave(''); zaLoadCancel(S0); return; }
    const V = zaVisit(S0);
    if (!this.started && V.T < 0.85 && V.k < 1) { this.t = Math.min(0.3, this.t + dt); return; }   // the entrance lands before the warm-up
    const set0 = setScene; let cap = null; setScene = s => { cap = s; };
    try { up0.call(this, dt); } finally { setScene = set0; }
    if (this.started && !S0.counted) { S0.counted = true; if (!(typeof B !== 'undefined' && B && B.demo)) STORE.set('fights', S0.fights + 1); }
    if (cap) { if (cap.battle) { S0.next = cap; S0.closeT = zaUiNow(); zaBusy(null); } else setScene(cap); }
  };
  let f = 0;
  const draw0 = function () {   // phones keep their compact layout (the shutter still closes over it)
    bgFill(); f += (sc.frac - f) * (1 - Math.exp(-zaDt() / 0.08));   // τ 80 ms, as the desktop line (no per-frame lerp: R8); real px, stacked from y 56 so nothing meets (the names under the cards, then the arena)
    const k = Math.min(1, VH / 390), top = 56 * k, sz = 64 * k;
    if (mine.avatar && them.avatar) vsCards(VW / 2, top, sz, mine, them);
    const bw = Math.min(420, VW - 80), bx = VW / 2 - bw / 2, by = top + sz + 104 * k;
    if (cfg.arena && cfg.arena.name) text(cfg.arena.name.toUpperCase(), VW / 2, top + sz + 44 * k, 14, 'rgba(255,255,255,0.8)', 'center', '#000');
    const prep = sc.started, pulse = 0.6 + 0.4 * Math.sin(zaUiNow() / 260);
    ZA.track = 4; text(prep ? 'GET READY' : 'LOADING', VW / 2, top + sz + 76 * k, 18, '#fff', 'center', '#000'); ZA.track = 0;
    // the desktop status line's progress: a 2px hairline track filling with the 3px accent (no glossy bar: §1.4 gauges are flat)
    ctx.fillStyle = ZA.hair; ctx.fillRect(bx, by + 5, bw, 2); ctx.fillStyle = ZA.accent; ctx.fillRect(bx, by + 4.5, bw * Math.max(0.03, Math.min(1, f)), 3);
    ctx.save(); if (prep) ctx.globalAlpha *= pulse;
    text(prep ? 'Preparing the fighters' : Math.round(f * 100) + '%', VW / 2, by + 30, 13, 'rgba(255,255,255,0.75)', 'center', null);
    ctx.restore();
    if (S0.closeT == null) zaBusy({ x: VW / 2, y: by + (net ? 84 : 62), size: 20 });
    if (net) text(`Opponent: ${Math.round(NET.peerLoad * 100)}%`, VW / 2, by + 54, 12, 'rgba(255,255,255,0.7)', 'center', null);
    // the desktop card's chrome on a phone too (§2.3): the header, and Cancel (offline, before the warm-up) or Leave (online) as a pill
    zaHeader(net ? 'LINK BATTLE' : 'TRAINER BATTLE', undefined, 'sword');
    if (net) backButton(() => netLeave(''), { label: 'Leave' });
    else if (!prep && S0.leave == null && S0.closeT == null) backButton(() => zaLoadCancel(S0), { label: 'Cancel' });
    zaLoadShutter(S0, zaUiNow());
  };
  sc.draw = function () { if (zaC()) return draw0(); zaMatchup(cfg, sc, S0); };
  return sc;
};

// ================================================================ battle HUD ================================================================
const ZA_STATUS = { brn: '#ee6a22', par: '#d4af00', psn: '#a33fc0', tox: '#8a2aac', slp: '#7d8aa8', frz: '#3bb8e0' };
const _zaPadI = ['xbox_a', 'xbox_b', 'xbox_x', 'xbox_y'], _zaPcI = ['mouse_left', 'mouse_right', 'key_q', 'key_e'], _zaHeld = ['M1', 'M2', 'M3', 'M4'];
// slot -> rhombus position (unit offsets from the cluster centre). Keyboard and mouse: LMB right, RMB bottom, Q top, E left. On a pad each
// move sits where its button is on a standard-mapped pad (core.js PAD_BTN: A = buttons[0] bottom, B right, X left, Y top), so the bottom
// button fires the bottom rhombus (visual-hud §4d.4, H18). touch.js's DOM pills are not affected
const _zaPosPC = [[1, 0], [0, 1], [0, -1], [-1, 0]], _zaPosPad = [[0, 1], [1, 0], [-1, 0], [0, -1]];
const zaHudS = () => Math.max(0.5, Math.min(1.35, VW / 1500, VH / 760));
// a screen point held inside the screen (mx, my margins; yMax, if given, the lowest it may go), out = it had to move
function zaClampScreen(p, mx, my, yMax) { const yb = Math.min(VH - my * 2, yMax ?? Infinity), out = p.x < mx || p.x > VW - mx || p.y < my || p.y > yb; return { x: clamp(p.x, mx, VW - mx), y: clamp(p.y, my, yb), out }; }
// The fight HUD (H.P1, docs/improve/PLAN.md UI-7; visual-hud §4c.0-5, §4c.10, §4d.5-10; the real ref za_battles.jpg). Every size is in u,
// every position measured from the real screen edges (zaHU: it hugs the edges at any aspect ratio), inside the 48u / 36u safe area. Flat:
// no glow, no gloss, no rims but the rhombus and portrait ones, the HUD text through zaHudText's thin shade outline only. Bottom to top:
//   seats      two soft navy darkenings under the bottom corners, so white text holds on pale stone and snow (§4c.0); and per word
//              over open 3D a feathered label scrim (zaHudScrim), both as strong as the arena asks (R3D.hudSeat)
//   foe block  over the foe: Lv + name, its move banner, a short bar on the HP ramp, the numbers you deal at the bar's end (§4c.6)
//   log        H.P0's, at the right edge, out of the way of the foe block and your banner
//   top right  the timer (no pill, cyan halo, hidden until GO), the foe's six pips, the field tags (§4c.10)
//   card       bottom left: portrait (the head-cam under it), Lv pill, type discs, status pennant, stage chips, the name, the stepped HP
//              bar with its numbers straddling the foot, the numbers you take; the party shields under it (§4c.1-3)
//   palette    bottom right: four flat rhombi edge to edge, cyan cooldown levels, key caps on the outer tips, labels past them (§4c.4)
//   rings      dodge, swap, MEGA (the real Mega symbol), their caps on the same 828 line as the party (§4c.5)
// Touch keeps its own geometry (the card at 0.62·kT, the DOM move pills of touch.js) with the new finishes. All motion runs on the UI
// clock (zaClk): the entrance from ZA.hudT0, the HP followers, pings and presses; the per-fight state lives on the side objects under
// _-keys (netsync skips those: bug-audit's online note)
drawHUD = function () {
  const mi0 = B.sides[meIdx()] ? meIdx() : 0, me = B.sides[mi0], foe = B.sides[1 - mi0]; if (!me || !foe) return;
  const m = activeMon(me); if (!m || !m.sp) return;
  const perf = ZA.perf; if (perf) performance.mark('zaHUD0');
  // Alpha multiplies (ui-code-audit #1, rule R1): every alpha below is A0 times its own, so the HUD's fade wraps all of it
  const pnow = performance.now(), now = zaClk(); zaHudTick(now, !B.paused && !B.choose);   // the HUD's clocks: the UI clock (A1), so a hitch pauses them as it pauses the sim
  const touch = zaTouch(), pad = INPUT.usingPad, u0 = zaFrame().u, hu = touch ? u0 : Math.max(0.6, u0), kT = clamp(VH / 360, 1, 1.5);
  const H = { u: hu, L: x => x * hu, R: x => VW - x * hu, T: y => y * hu, B: y => VH - y * hu };
  const tE = Number.isFinite(ZA.hudT0) ? (now - ZA.hudT0) / 1000 : 9, dt = Math.min(0.1, ZA._dt || 1 / 60);
  if (ZA.hudqa) (window.ZA_HUD_RECTS ||= []).length = 0;
  zaHudSeat(H, touch);
  // ---- the foe block, your banner, the numbers, the log (H.P0's layout, the block rebuilt): all laid out before anything is drawn, so
  // the log moves out of this frame's boxes ----
  const u = u0, small = touch || zaC(), fi = 1 - mi0, logOn = !B.paused && !B.choose, ln = ZH.lnow;
  ZH.mi = mi0;
  if (B.choose && !ZH.chose) zaLogClear(); ZH.chose = !!B.choose;   // choose-next opens on a clean log
  if (logOn) zaLogScan(mi0, ln); else zaLogSkip();
  zaNumScan(now);
  const F = zaFoeLayout(foe, fi, ln, small, u);
  // your banner (and stamps) ride your Pokemon's back: over its head, never above VH/2 + 96u, inside VW/2 ± 300u; never on the foe block
  const ye = me.ent, mp = ye ? worldToScreen(ye.x, ye.y) : null;
  const Y = mp && mp.x > -900 ? zaCallBanner(mi0, clamp(mp.x, VW / 2 - 300 * u, VW / 2 + 300 * u), clamp(mp.y - 6 * u, VH / 2 + 96 * u, VH - 180 * u), Math.max(small ? 0.6 : 0.55, clamp(mp.k || 1, 0.85, 1.25) * u), true, ln) : null;
  if (Y && F && zaHit(Y.box, F.R)) { const dy = Math.min(F.R.y + F.R.h + 4 * u, VH - 180 * u - Y.box.h) - Y.box.y; if (dy > 0) zaBannerMove(Y, dy); }
  // battle3d.ts's "Click to aim" prompt, while it shows: the log keeps off it too
  const b3 = window.R3D && R3D.battle, Pr = b3 && b3.promptK > 0 && typeof b3.promptX === 'number' ? { x: b3.promptX, y: VH / 2 + 32 * u, w: 56 * u + (b3.promptW || 0), h: 27 * u } : null;
  if (logOn) zaLogDraw(ln, F && F.Lr, Y && Y.box, Pr);
  if (F) zaFoeDraw(F, foe);
  // ---- top left: the match panel (H.P2; phones keep the foe's pips under the timer, §7); top centre: the clash meter ----
  ZH.panel = !small;
  if (ZH.panel) zaMatchPanel(H, me, foe, mi0, now, tE);
  zaClashMeter(H, mi0, now);
  // ---- top right ----
  const cdN = B.countdown > 0 ? B.countdown : 0;
  ZH.fieldB = zaTimer(H, touch, cdN, tE, foe, now);
  // ---- bottom left: the card and the party; bottom right: the palette and the rings. They step back while you choose your next
  // Pokémon (choose-next's cards are the party then; the fainted one's moves mean nothing) and come back with the send-out ----
  const chW = B.choose && B.choose.side === mi0 ? 0 : 1;
  ZH.chK += (chW - ZH.chK) * (1 - Math.exp(-dt / (chW ? 0.09 : 0.05))); if (Math.abs(chW - ZH.chK) < 0.004) ZH.chK = chW;
  let myBar = null;
  if (ZH.chK > 0.004) {
    ctx.save(); ctx.globalAlpha *= ZH.chK;
    const kc = 0.62 * kT * (ZA.hudK || 1), Hc = touch ? { u: kc, L: x => x * kc, B: y => VH - y * kc } : H;   // HUD size scales the phone card too (touch.js's DOM buttons keep theirs)
    myBar = zaHudCard(me, m, Hc, now, dt, touch, tE);
    zaParty(me, Hc, now, pad, touch, tE);
    if (!touch) { zaMoves(me, m, H, pad, now, tE, cdN); zaUtility(me, m, H, pad, now, tE); }
    else zaTouchPrompts(me, m, kT, now);
    ctx.restore();
  }
  if (ZH.chK < 1) window.ZA_PORTRAIT_RECT = null;   // the head-cam is on the 3D canvas, where this fade can't reach: the static portrait fades instead
  // touch: the move buttons are DOM (touch.js: the A/B/X/Y pills, so a finger can hold them); the HUD only tells them what each slot holds
  window.ZA_MOVES = touch && chW ? { t: pnow, me: mi0, list: m.moves.map((mv, i) => ({ name: mv.name, type: zaTypeKey(mv.type) || 'normal', col: TYPE_COLOR[mv.type] || '#888', cd: m.cds[i], max: cooldownFor(mv, m), ready: canUse(me, i), locked: me.choice >= 0 && me.choice !== i })) } : null;
  zaBannerDraw(Y);
  // the numbers you take, at your card's bar: 0.85x the foe's (§4c.8)
  if (myBar) { ctx.save(); ctx.globalAlpha *= ZH.chK; zaNumDraw(zaNumPlan(mi0, myBar.r, null, myBar.cy, touch ? 0.6 * kT * (ZA.hudK || 1) : Math.max(0.55, 0.85 * u), myBar.low)); ctx.restore(); }
  // ---- the first fights' two chips, and the controls card while H / F1 / View is held (flow R4) ----
  if (!touch) { zaFightChips(H, pad, cdN, now, Pr); zaCtlHold(now); }
  if (perf) { performance.mark('zaHUD1'); performance.measure('drawHUD', 'zaHUD0', 'zaHUD1'); }
};
drawSideHUD = function () { };   // the original side panels are gone; drawHUD above does everything
ZA.perf = /[?&]perf\b/.test(location.search); ZA.hudqa = /[?&]hudqa\b/.test(location.search);
// ?hudqa (premium E1): every HUD text box this frame, for X's contrast tool
function zaQA(x, y, w, h, s) { if (ZA.hudqa) (window.ZA_HUD_RECTS ||= []).push({ x, y, w, h, s }); }   // the intro's plates draw before the HUD's first frame

// ==== H.P2-P3 (docs/improve/PLAN.md UI-13; VISUAL-PLAN §3.2 H, §4.2; visual-hud §2.5, §4c.10, §4d.9, §4d.12, §6) ====
// ---- the attention ladder (premium-game-ui E3): L0 a value changing in place, L1 fade + rise, L2 a pop (ready pings, numbers, a ring
// coming ready), L3 a shake or 60 ms flash (your HP dropping 5%+, the foe bar's flash), L4 the full-screen and centre moments (the count
// and GO, the KO beat, the Mega reveal, choose-next, the results, G2's cinematics while ZA_CINE > 0.5). While an L4 runs, L2 and L3 events
// are dropped, not queued: the gauges still move (L0), so nothing bursts when it ends. At most one L3 per side per 400 ms. The L4s are
// sequenced by the sim (the KO's 1.6 s, then choose-next; the count, then GO), so two never overlap. zaAttn(level, side, what) is the gate
// the HUD asks before an L2 or L3 (zaHpFollow, zaMoves, zaUtility, the numbers); window.ZA_ATTN.log keeps the last 80 asks for a harness
const ZATT = { l3: [-1e9, -1e9], log: [] }; window.ZA_ATTN = ZATT;
function zaL4() {
  const b = typeof B !== 'undefined' ? B : null; if (!b || b.demo) return '';
  if ((b.countdown || 0) > 0 || (b.goT || 0) > 0) return 'go';
  if ((window.ZA_CINE || 0) > 0.5) return 'cine';
  if (b.mega && !b.mega.done) return 'mega';
  if (b.choose) return 'choose';
  if (b.over) return 'results';
  if (b.sides && b.sides.some(s => s.koT > 0)) return 'ko';
  return '';
}
function zaAttn(lv, si, what) {
  const now = zaClk(), l4 = zaL4(); let ok = true;
  if (lv >= 2 && lv < 4 && l4) ok = false;
  else if (lv === 3) { const k = si === 1 ? 1 : 0; if (now - ZATT.l3[k] < 400) ok = false; else ZATT.l3[k] = now; }
  if (lv >= 2) { const L = ZATT.log; L.push({ t: Math.round(now), lv, si, what, ok, l4 }); if (L.length > 80) L.shift(); }
  return ok;
}

// a Poke Ball pip of the match panel (and the phone's fallback): zaMiniBall, with the one out ringed 1.5u in the accent (§4c.10)
function zaPip(x, y, r, out, cur, u) {
  zaMiniBall(x, y, r, out, false);
  if (cur) { ctx.lineWidth = 1.5 * u; ctx.strokeStyle = ZA.accent; ctx.beginPath(); ctx.arc(x, y, r + 2.5 * u, 0, 6.283); ctx.stroke(); }
}
// ---- §4c.10 the match panel (H.P2; za_z-aclub.jpg's Royale rows, VISUAL-PLAN §6 Q8's default): top left, you at y 36-76 over the foe
// at 84-124. Each row a side slab from the screen's edge (opaque there, gone by 420u), the trainer's bust in a 40u square at x 48, the
// name (body face 20u, fitted to 150u) at x 100, six Poké Ball pips (r 6u, pitch 16u) from x 270: grey once fainted, the one out ringed.
// Rows slide in from −40u (300 ms easeOutCubic, 60 ms apart) with the HUD; a faint pops its pip 1.3 → 1 over 160 ms with a coral ring
// (the KO beat, §6d.3). It replaces the foe's pips under the timer; phones keep those (§7)
// Over a pale sky the side slab washed out to a tint (the names fell to 2:1 on the shore): a navy copy of the slab (ZA.shade's rgb, the
// same stops) goes under it, from nothing at the default seat (0.34) to full at 0.465 (R3D.hudSeat), so a pale arena's rows read as a
// dark one's do
function zaMatchPanel(H, me, foe, mi, now, tE) {
  const u = H.u, A0 = ctx.globalAlpha, h = 40 * u, r3 = window.R3D || {}, nk = clamp(((r3.hudSeat ?? 0.34) - 0.34) * 8, 0, 1);
  for (let r = 0; r < 2; r++) {
    const sd = r ? foe : me, y = H.T(r ? 84 : 36), e = ZA.calm ? ZA.c01((tE - r * 0.06) / 0.12) : ZA.ease((tE - r * 0.06) / 0.3);
    if (e <= 0 || !sd.team) continue;
    const P = sd._zaPips || (sd._zaPips = { f: [], t: [] }), ax = H.L(48);
    ctx.save(); ctx.globalAlpha = A0 * ZA.c01(e * 1.4); if (!ZA.calm) ctx.translate((1 - e) * -40 * u, 0);
    if (nk > 0) { ctx.save(); ctx.globalAlpha *= nk; zaSideSlab(0, y, 420 * u, h, '#010e22', 1, false, 0); ctx.restore(); }
    zaSideSlab(0, y, 420 * u, h, r ? ZA.foeD : ZA.youD, 1, false, 0);
    zaRR(ax, y, h, h, 6 * u); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
    ctx.save(); zaRR(ax, y, h, h, 6 * u); ctx.clip(); if (!zaBust(zaSideBust(sd), ax + h / 2, y + h * 1.55, h * 1.65, 'r')) zaBustBlank(ax + h / 2, y + h * 1.08, h * 1.15); ctx.restore();
    ctx.font = ZA.fB(20 * u); ctx.letterSpacing = '0px';
    const nm = zaFit(zaPk(sd.name || (r ? 'Opponent' : 'You')), 150 * u);
    zaHudText(nm, H.L(100), y + h / 2, 20 * u); zaQA(H.L(100), y + h / 2 - 10 * u, zaTW(nm, 20 * u), 20 * u, nm);
    for (let i = 0; i < sd.team.length; i++) {
      const tm = sd.team[i]; if (tm.fainted && P.f[i] === false) P.t[i] = now; P.f[i] = !!tm.fainted;
      const x = H.L(270) + i * 16 * u, cy = y + h / 2, k = (now - (P.t[i] ?? -1e9)) / 160, live = !ZA.calm && k >= 0 && k < 1;
      ctx.save(); ctx.translate(x, cy); if (live) { const s = 1 + 0.3 * (1 - ZA.ease(k)); ctx.scale(s, s); }
      zaPip(0, 0, 6 * u, tm.fainted, i === sd.cur && !tm.fainted, u);
      if (live) { ctx.globalAlpha *= 1 - k; ctx.lineWidth = 2 * u; ctx.strokeStyle = ZA.foe; ctx.beginPath(); ctx.arc(0, 0, 9 * u, 0, 6.283); ctx.stroke(); }
      ctx.restore();
    }
    ctx.restore();
  }
}
// ---- the clash meter (game-feel 4.11; PLAN UI-13 item 5): while two lasers push at one contact point, a tug-of-war bar at the top centre,
// in the safe area under the 36u line, in the slot S2.P2 frees: you #4faecc from the left, the foe #dc5f6f from the right, split where
// the contact point sits, f = |k − a| / (|k − a| + |c − k|) (a, c the beams' origins, k the contact), a white diamond on the split and
// each move's type disc at its end, "CLASH" over it. The split follows f (τ 60 ms); the meter fades in over 120 ms and out over 200 ms
function zaClashMeter(H, mi, now) {
  const bs = (typeof B !== 'undefined' && B && B.beams) || [], live = b => b.laser && b.clash && !b.dead;
  const a = bs.find(b => live(b) && b.side === mi), c = a && bs.find(b => live(b) && b.side !== mi), dt = Math.min(0.1, zaDt());
  if (a && c) {
    const k = a.clash, da = Math.hypot(k.x - a.x, k.y - a.y), dc = Math.hypot(c.x - k.x, c.y - k.y), f = da + dc > 0 ? da / (da + dc) : 0.5;
    if (!ZH.clT || ZH.clK <= 0) ZH.clF = f; else ZH.clF += (f - ZH.clF) * (1 - Math.exp(-dt / 0.06));
    const ty = (b) => { const sd = B.sides[b.side], mm = sd && activeMon(sd); try { return mm ? moveType(b.move, mm) : b.move.type; } catch { return b.move && b.move.type; } };
    ZH.clT = [ty(a), ty(c)];
  }
  const want = a && c ? 1 : 0; ZH.clK = want ? Math.min(1, ZH.clK + dt / 0.12) : Math.max(0, ZH.clK - dt / 0.2);
  if (ZH.clK <= 0 || !ZH.clT) return;
  const u = H.u, cx = VW / 2, w = 400 * u, bh = 14 * u, cy = H.T(70), x0 = cx - w / 2, f = clamp(ZH.clF, 0, 1), sx = x0 + w * f;
  ctx.save(); ctx.globalAlpha *= ZA.calm ? ZH.clK : ZA.ease(ZH.clK);
  zaRR(x0 - 52 * u, H.T(38), w + 104 * u, 50 * u, 4 * u); ctx.fillStyle = ZA.hudSlab; ctx.fill();
  ctx.save(); ctx.font = ZA.fD(13 * u); ctx.letterSpacing = 2.6 * u + 'px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText('CLASH', cx + 1.3 * u, H.T(50)); ctx.restore(); ctx.letterSpacing = '0px';
  ctx.fillStyle = ZA.you; ctx.fillRect(ZA.px(x0), ZA.px(cy - bh / 2), ZA.px(sx - x0), bh);
  ctx.fillStyle = ZA.foe; ctx.fillRect(ZA.px(sx), ZA.px(cy - bh / 2), ZA.px(x0 + w - sx), bh);
  ctx.lineWidth = Math.max(1, u); ctx.strokeStyle = 'rgba(1,14,34,0.55)'; ctx.strokeRect(x0, cy - bh / 2, w, bh);
  zaDiamond(sx, cy, 11 * u); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.5 * u; ctx.strokeStyle = 'rgba(1,14,34,0.6)'; ctx.stroke();
  zaTypeBadge(ZH.clT[0], x0 - 26 * u, cy, 30 * u); zaTypeBadge(ZH.clT[1], x0 + w + 26 * u, cy, 30 * u);
  if (ZA.cvd) {   // Colour assist: the halves say whose they are, not only by colour (28 §7)
    ctx.save(); ctx.font = ZA.fD(11 * u); ctx.letterSpacing = 2.2 * u + 'px'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.textAlign = 'left'; ctx.fillText('YOU', x0 + 2 * u, H.T(50)); ctx.textAlign = 'right'; ctx.fillText('FOE', x0 + w, H.T(50)); ctx.restore(); ctx.letterSpacing = '0px';
  }
  ctx.restore(); zaQA(x0, cy - bh / 2, w, bh, 'clash');
}
// ---- the first fights' two chips (flow R4; PLAN UI-13 item 7). For the player's first 3 fights (STORE 'fights', counted by Loading),
// from 0.6 s after GO for 10 s: the lock-on key under the crosshair (while it shows: not locked on, the mouse captured or a pad in hand;
// gone for the fight once you lock on) and the pause key left of the timer. HUD slabs, the glyph and the verb in the body face 17u
function zaFightChips(H, pad, cdN, now, Pr) {
  if (cdN > 0 || (B.goT || 0) > 0.85) { ZH.goAt = NaN; return; }
  if (Number.isNaN(ZH.goAt)) ZH.goAt = now;
  if (window.ZA_LOCK) ZH.lockSeen = true;
  if (ZH.fights > 3 || B.over || B.choose) return;
  const t = (now - ZH.goAt) / 1000, a = ZA.c01((t - 0.6) / 0.3) * (1 - ZA.c01((t - 10.6) / 0.4)); if (a <= 0) return;
  const u = H.u, chip = (gl, verb, x, y, al) => {
    const gh = 24 * u, gw = iconW(gl, gh), tw = zaTW(verb, 17 * u), w = 10 * u + gw + 8 * u + tw + 12 * u, h = 32 * u, x0 = al === 'center' ? x - w / 2 : x - w;
    zaRR(x0, y - h / 2, w, h, 4 * u); ctx.fillStyle = ZA.hudSlab; ctx.fill();
    icon(gl, x0 + 10 * u, y, gh, 'left'); zaHudText(verb, x0 + 18 * u + gw, y, 17 * u); zaQA(x0, y - h / 2, w, h, verb);
  };
  ctx.save(); ctx.globalAlpha *= a;
  const lg = zaActGlyphs('lock', pad ? 'pad' : 'kb')[0];   // the lock-on input as bound (Controls)
  if (!ZH.lockSeen && !window.ZA_LOCK && !Pr && lg) chip(lg, 'Lock on', VW / 2, VH / 2 + 64 * u, 'center');
  const tw = zaClockStrip(zaClockStr(B.time), 30 * u); chip(pad ? 'xbox_start' : 'key_esc', 'Pause', H.R(48) - (tw.w - 2 * tw.pad) - 48 * u, H.T(52), 'right');
  ctx.restore();
}
// ---- the controls card while H (or F1) or the pad's View button is held (flow R4; PLAN UI-13 item 7): the one controls table
// (zaControlRows) on a card at 85% over the fight, which keeps running (no pause, B.time goes on). A white header strip ("Controls", how
// to close it), the card3D body; MOVEMENT and SYSTEM on the left, BATTLE on the right: section labels in the wide caps 13u, each row its
// label (body 20u) and its glyphs right-aligned (26u). In and out over 120 ms. ZA.ctlHold lists it on the Controls screen (ZA_CTL)
ZA.ctlHold = true;
addEventListener('keydown', e => { if (e.code === 'F1' && typeof SCENE !== 'undefined' && SCENE && SCENE.battle) e.preventDefault(); });
function zaCtlHold(now) {
  const held = !B.paused && !B.over && !B.choose && !!(KEYS.F1 || zaActHeld('help'));   // F1 always; H and View as bound (Controls)
  const dt = Math.min(0.1, zaDt()); ZH.ctlK = held ? Math.min(1, ZH.ctlK + dt / 0.12) : Math.max(0, ZH.ctlK - dt / 0.12);
  if (ZH.ctlK <= 0) return;
  const F = zaFrame(), u = F.u, pad = INPUT.usingPad, rows = zaControlRows(pad ? 'pad' : 'kb'), w = 860 * u, x = VW / 2 - w / 2, y = F.Y(128) + (ZA.calm ? 0 : (1 - ZA.ease(ZH.ctlK)) * 12 * u);
  const sh = 44 * u, rh = 36 * u, pd = 28 * u, cw = (w - pd * 3) / 2, cols = [rows.filter(r => r.sec !== 'BATTLE'), rows.filter(r => r.sec === 'BATTLE')];
  const colH = L => { let hh = 0, s = ''; for (const r of L) { if (r.sec !== s) { s = r.sec; hh += (hh ? 14 * u : 0) + 28 * u; } hh += rh; } return hh; };
  const bh = Math.max(colH(cols[0]), colH(cols[1])) + 36 * u, R = 14 * u;
  ctx.save(); ctx.globalAlpha *= 0.85 * ZH.ctlK;
  ctx.beginPath(); ctx.roundRect(x, y, w, sh, [R, R, 0, 0]); ctx.fillStyle = '#fefefe'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y + sh, w, bh, [0, 0, R, R]); ctx.fillStyle = 'rgba(1,22,51,0.92)'; ctx.fill();   // at 85% that reads as card3D's body, with the fight's tags kept out of it
  ctx.save(); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle';
  ZI.draw(ctx, 'ph-keyboard', x + 30 * u, y + sh / 2, 24 * u, ZA.inkL);
  ctx.font = ZA.fB(22 * u); ctx.textAlign = 'left'; ctx.fillStyle = ZA.inkL; ctx.fillText('Controls', x + 52 * u, y + sh / 2 + u);
  ctx.font = ZA.fBR(16 * u); ctx.textAlign = 'right'; ctx.globalAlpha *= 0.65; ctx.fillText(`Let go of ${zaActName('help', pad ? 'pad' : 'kb') || (pad ? 'View' : 'F1')} to close. The fight keeps going.`, x + w - 24 * u, y + sh / 2 + u);
  ctx.restore();
  cols.forEach((L, ci) => {
    const cx = x + pd + ci * (cw + pd); let yy = y + sh + 18 * u, s = '';
    for (const r of L) {
      if (r.sec !== s) {
        if (s) yy += 14 * u; s = r.sec;
        ctx.save(); ctx.font = ZA.fD(13 * u); ctx.letterSpacing = 2.6 * u + 'px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fillText(s, cx, yy + 14 * u); ctx.restore(); ctx.letterSpacing = '0px';
        yy += 28 * u;
      }
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; zaRR(cx, yy + 2 * u, cw, rh - 4 * u, 6 * u); ctx.fill();
      ctx.save(); ctx.font = ZA.fB(20 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(zaPk(r.label), cx + 14 * u, yy + rh / 2 + u); ctx.restore();
      let gx = cx + cw - 10 * u; const gh = 26 * u;
      for (let k = r.glyphs.length - 1; k >= 0; k--) { const g = r.glyphs[k], gw = iconW(g, gh); if (!gw) continue; gx -= gw; icon(g, gx, yy + rh / 2, gh, 'left'); gx -= 5 * u; }
      yy += rh;
    }
  });
  ctx.restore();
}
// ---- §4d.12 the pad's swap wheel (hold RB, point a stick; P3, R12): render.js's drawWheel re-skinned in place, so drawWheel3D still
// projects it over your Pokémon at 2.2x. The black disc becomes the HUD's navy slab; round portrait tiles on the party tile's white
// with 2u white rims (sizes in u through the projection's scale), the one you're out with on the active shield's teal, the selected
// one ringed in the cursor's lime, the aim line lime; an HP line on the ramp 3 px under each tile (a fainted one grey, a coral cap)
drawWheel = function (s) {
  const e = s.ent, R = 30 * SS, cy = Math.round(e.y - 14 * SS), cx = Math.round(e.x), w = s.wheel, o = wheelOpts(s), n = o.length;
  const sc = Math.abs(ctx.getTransform().a) / ((typeof DPR === 'number' && DPR) || 1) || 1, lu = zaFrame().u / sc;   // one u in this space
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R + 30, 0, 6.283); ctx.fillStyle = ZA.hudSlab; ctx.fill();
  if (w.ang !== undefined && Math.hypot(INPUT.aimActive ? INPUT.ax : INPUT.mx, INPUT.aimActive ? INPUT.ay : INPUT.my) > 0.4) {
    ctx.lineCap = 'round'; ctx.lineWidth = 3 * lu; ctx.strokeStyle = w.sel >= 0 ? ZA.lime : 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(w.ang) * (R - 6), cy + Math.sin(w.ang) * (R - 6)); ctx.stroke(); ctx.lineCap = 'butt';
  }
  const tile = (m, x, y, sel, cur) => {
    const r = 20, im = img(spriteOf(m.sp.sprite)?.portrait);
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fillStyle = cur ? ZA.tileOn : m.fainted ? 'rgba(1,14,34,0.4)' : ZA.hudTile; ctx.fill();
    if (im) {
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r - lu, 0, 6.283); ctx.clip();
      if (m.fainted) { ctx.globalAlpha *= 0.5; ctx.drawImage(zaPortraitAs(im, 'grey', 96) || im, x - r, y - r, 2 * r, 2 * r); } else ctx.drawImage(im, x - r, y - r, 2 * r, 2 * r);
      ctx.restore();
    }
    ctx.lineWidth = 2 * lu; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.stroke();
    if (sel) { ctx.lineWidth = 3 * lu; ctx.strokeStyle = ZA.lime; ctx.beginPath(); ctx.arc(x, y, r + 3.5 * lu, 0, 6.283); ctx.stroke(); }
    if (!cur) {
      const fr = m.maxHp ? clamp(m.hp / m.maxHp, 0, 1) : 0, ly = y + r + 3, lw = 30, lh = Math.max(2, 3 * lu);
      ctx.fillStyle = ZA.hpTrack; ctx.fillRect(x - lw / 2, ly, lw, lh);
      if (m.fainted) { ctx.fillStyle = ZA.stDn; ctx.fillRect(x - lw / 2, ly, Math.max(1, lu * 2), lh); } else { ctx.fillStyle = zaHpCol(fr); ctx.fillRect(x - lw / 2, ly, lw * fr, lh); }
    }
  };
  tile(s.team[s.cur], cx, cy, false, true);
  o.forEach((ti, k) => { const a = wheelAng(k, n); tile(s.team[ti], Math.round(cx + Math.cos(a) * R), Math.round(cy + Math.sin(a) * R), w.sel === ti, false); });
  ctx.restore();
};

// ---- §4c.0 readability seats: rgba(1,14,34,0.34) → 0 over r 520u (left) and 560u (right) from the bottom corners. Their strength follows
// the arena (R3D.hudSeat, 0.34 by default) and rises 0.12 during a flash (R3D.flashK; premium E2). A third, smaller one (r 300u, at 0.7 of
// the strength) sits under the timer: its light digits and cyan halo vanished against a bright sky. The gradients are made once per size
const _zaSeat = { k: '', l: null, r: null, t: null };
function zaHudSeat(H, touch) {
  const u = H.u, k = Math.round(VW) + 'x' + Math.round(VH) + 'x' + u.toFixed(3);
  if (_zaSeat.k !== k) {
    _zaSeat.k = k;
    const mk = (x, r) => { const g = ctx.createRadialGradient(x, VH, 0, x, VH, r); g.addColorStop(0, 'rgba(1,14,34,1)'); g.addColorStop(0.45, 'rgba(1,14,34,0.55)'); g.addColorStop(1, 'rgba(1,14,34,0)'); return g; };
    _zaSeat.l = mk(0, 520 * u); _zaSeat.r = mk(VW, 560 * u);
    const t = ctx.createRadialGradient(VW, 0, 0, VW, 0, 300 * u); t.addColorStop(0, 'rgba(1,14,34,0.7)'); t.addColorStop(0.5, 'rgba(1,14,34,0.38)'); t.addColorStop(1, 'rgba(1,14,34,0)'); _zaSeat.t = t;
  }
  const r3 = window.R3D || {}, a = 0.34 * ((r3.hudSeat ?? 0.34) / 0.34) + 0.12 * (r3.flashK ?? 0);
  ctx.save(); ctx.globalAlpha *= clamp(a, 0, 0.8);
  ctx.fillStyle = _zaSeat.l; ctx.fillRect(0, VH - 520 * u, 520 * u, 520 * u);
  if (!touch) { ctx.fillStyle = _zaSeat.r; ctx.fillRect(VW - 560 * u, VH - 560 * u, 560 * u, 560 * u); }
  ctx.fillStyle = _zaSeat.t; ctx.fillRect(VW - 300 * u, 0, 300 * u, 300 * u);
  ctx.restore();
}
// ---- label scrims (premium E1-E2, after the per-arena contrast sweep): the seats are corner vignettes, and the words far from a corner
// (the palette's outer labels, the card's numbers, the foe's line, the clock) still sat on bare sand, sky or a beam. Each gets a pool of
// the outline's own navy (ZA.shade's rgb) under it: a soft-edged stadium, full inside the text's box plus 4u, feathered to nothing
// over ~2f, round-ended, no edge to read as a pill. One alpha for the HUD, from the arena's seat: 0.3 on the dark arenas (where it only
// shows under a beam: your own beam crosses the card), up to 0.56 on the palest; a flash adds 0.12 like the seats. Baked once per size
// (to 8 x 2 px): a stadium's blurred shadow (shadowBlur, so no ctx.filter), the stadium drawn off the canvas
const _zaScr = new Map();
function zaScrimA() { const r3 = window.R3D || {}; return clamp(0.3 + 2 * ((r3.hudSeat ?? 0.34) - 0.34), 0.3, 0.56) + 0.12 * (r3.flashK ?? 0); }
function zaHudScrim(x, y, w, h, a, f) {
  if (!(a > 0.004) || !(w > 0) || !(h > 0)) return;
  const dpr = (typeof DPR === 'number' && DPR) || 1, qw = Math.ceil(w / 8) * 8, qh = Math.ceil(h / 2) * 2, F = Math.max(4, Math.round(f ?? clamp(h * 0.7, 8, 20))), E = Math.ceil(F * 1.8);
  const key = qw + 'x' + qh + 'x' + F + 'x' + dpr; let c = _zaScr.get(key);
  if (!c) {
    const W = qw + 2 * E, Hh = qh + 2 * E, g = (c = document.createElement('canvas')).getContext('2d'), k = dpr;
    c.width = Math.ceil(W * k); c.height = Math.ceil(Hh * k);
    // the box grown by F/2 and blurred by F (σ F/2): ~0.85 at the box's edge, full inside it, gone ~1.3F outside
    g.shadowColor = 'rgb(1,14,34)'; g.shadowBlur = F * k; g.shadowOffsetX = c.width; g.fillStyle = '#000';
    g.beginPath(); g.roundRect((E - F / 2) * k - c.width, (E - F / 2) * k, (qw + F) * k, (qh + F) * k, (qh + F) / 2 * k); g.fill();
    if (_zaScr.size > 48) _zaScr.delete(_zaScr.keys().next().value);
    _zaScr.set(key, c);
  }
  ctx.save(); ctx.globalAlpha *= Math.min(1, a); ctx.drawImage(c, x - (qw - w) / 2 - E, y - (qh - h) / 2 - E, qw + 2 * E, qh + 2 * E); ctx.restore();
}

// ---- shared pieces ----
// digits in fixed cells (the faces' figures are proportional), right-aligned at xr, so the HP numbers don't jitter. Returns the width
// Baked into a strip per (string, size, colour) like zaHudText's
const _zaTabX = [], _zaTN = new Map();
function zaTabNum(s, xr, y, px, col = '#fff') {
  const dpr = (typeof DPR === 'number' && DPR) || 1, key = s + '|' + px.toFixed(2) + '|' + col + '|' + dpr + '|' + ZA.fontGen;
  let c = _zaTN.get(key);
  if (!c) {
    const cw = zaTW('0', px), n = s.length, xs = _zaTabX, pad = Math.ceil(px * 0.2) + 2; let w = 0;
    for (let i = 0; i < n; i++) { const ch = s.charCodeAt(i); w += ch >= 48 && ch <= 57 ? cw : zaTW(s[i], px); }
    c = document.createElement('canvas'); c.w = Math.ceil(w + pad * 2); c.h = Math.ceil(px * 1.5) + 4; c.pad = pad; c.tw = w; c.zaText = true; c.width = Math.ceil(c.w * dpr); c.height = Math.ceil(c.h * dpr);
    const g = c.getContext('2d'); g.scale(dpr, dpr); g.font = ZA.fB(px); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    let x = pad; for (let i = 0; i < n; i++) { const ch = s.charCodeAt(i), cwi = ch >= 48 && ch <= 57 ? cw : zaTW(s[i], px); xs[i] = x + cwi / 2; x += cwi; }
    g.lineWidth = Math.max(1.5, px * 0.09); g.strokeStyle = ZA.shade; for (let i = 0; i < n; i++) g.strokeText(s[i], xs[i], c.h / 2 + px * 0.05);
    g.fillStyle = col; for (let i = 0; i < n; i++) g.fillText(s[i], xs[i], c.h / 2);
    if (_zaTN.size > 64) _zaTN.delete(_zaTN.keys().next().value);
    _zaTN.set(key, c);
  }
  ctx.drawImage(c, ZA.px(xr - c.tw - c.pad), ZA.px(y - c.h / 2), c.w, c.h);
  return c.tw;
}
// Z-A's HP bar: flat, a deeper foot under the left end with a 45° step (fw wide, fh deeper; 0 for the foe's plain bar), the lost chunk
// in coral, a heal growing in, a 60 ms white flash on a drop of 5% or more, a 1u dark edge. Snapped to device pixels (premium C1)
function zaHpPath(x, y, w, h, fw, fh) {
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h);
  if (fw > 0 && fh > 0) { ctx.lineTo(x + fw + fh, y + h); ctx.lineTo(x + fw, y + h + fh); ctx.lineTo(x, y + h + fh); } else ctx.lineTo(x, y + h);
  ctx.closePath();
}
function zaHpBar(x, y, w, h, hp, fw, fh, u) {
  const P = ZA.px; x = P(x); y = P(y); w = P(w); h = P(h); fw = P(fw); fh = P(fh);
  ctx.save(); zaHpPath(x, y, w, h, fw, fh); ctx.fillStyle = ZA.hpTrack; ctx.fill(); ctx.clip();
  const fr = hp.fr, lo = Math.min(fr, hp.up);
  if (hp.chunk > fr) { ctx.fillStyle = ZA.chunk; ctx.fillRect(x + P(w * fr), y, P(w * (hp.chunk - fr)) + 1, h + fh); }
  if (hp.up < fr) { ctx.fillStyle = ZA.heal; ctx.fillRect(x + P(w * hp.up), y, P(w * (fr - hp.up)), h + fh); }
  ctx.fillStyle = zaHpCol(fr); ctx.fillRect(x, y, P(w * lo), h + fh);
  // Colour assist (cvd): notches at 50% and 20%, where the bar's colour changes, so the band reads by length too (28 §7)
  if (ZA.cvd && w > 24) { ctx.fillStyle = 'rgba(1,14,34,0.8)'; for (const f of [0.5, 0.2]) ctx.fillRect(x + P(w * f) - Math.max(1, u), y, Math.max(1.5, 2 * u), h + fh); }
  if (hp.flash > 0 && zaFlashK()) { ctx.globalAlpha *= hp.flash * zaFlashK(); ctx.fillStyle = '#fff'; ctx.fillRect(x, y, P(w * fr), h + fh); }
  ctx.restore();
  zaHpPath(x, y, w, h, fw, fh); ctx.lineWidth = Math.max(1, u); ctx.strokeStyle = 'rgba(1,14,34,0.55)'; ctx.stroke();
}
// HP followers at any frame rate (R8; game-feel 4.14): the chunk holds 0.35 s, then drains (tau 0.2 s); a heal grows in (tau 0.12 s);
// a drop of 5% flashes, one of 8% shakes the card (hitT, UI-clock ms): both an L3 of side si on the attention ladder (zaAttn), so none
// inside the KO beat or another L4, and one per side per 400 ms; the bar still drops (L0). Settles exactly on its target
function zaHpFollow(st, fr, dt, now, si) {
  if (st.fr === undefined) Object.assign(st, { fr, chunk: fr, up: fr, hold: 0, flash: 0, hitT: -1e9 });
  if (fr < st.fr - 1e-4) {
    if (st.fr - fr >= 0.05 && zaAttn(3, si, st.fr - fr >= 0.08 ? 'hp shake' : 'hp flash')) { st.flash = 1; if (st.fr - fr >= 0.08) st.hitT = now; }
    st.hold = 0.35; st.up = Math.min(st.up, fr);
  }
  st.fr = fr;
  if ((st.hold -= dt) <= 0) st.chunk += (fr - st.chunk) * (1 - Math.exp(-dt / 0.2));
  if (st.chunk < fr || st.chunk - fr < 0.0015) st.chunk = fr;
  st.up += (fr - st.up) * (1 - Math.exp(-dt / 0.12)); if (st.up > fr || fr - st.up < 0.0015) st.up = fr;
  st.flash = Math.max(0, st.flash - dt / 0.06);
  return st;
}
// za_battles' Lv pill: steel blue, light text, "Lv." smaller than the number. Returns its width
function zaLvPill(x, y, h, lv, u) {
  const a = zaTW('Lv.', h * 0.56), s = String(lv), b = zaTW(s, h * 0.84), w = 9 * u + a + 3 * u + b + 9 * u;
  zaRR(x, y, w, h, h / 2); ctx.fillStyle = ZA.lvPill; ctx.fill();
  ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px'; ctx.fillStyle = ZA.lvText;
  ctx.font = ZA.fB(h * 0.56); ctx.fillText('Lv.', x + 9 * u, y + h / 2 + u);
  ctx.font = ZA.fB(h * 0.84); ctx.fillText(s, x + 9 * u + a + 3 * u, y + h / 2 + u);
  ctx.restore(); zaQA(x, y, w, h, 'Lv'); return w;
}
// the status pennant (the kit's zaPennant): the status colour, its game-icons glyph, wide caps; ink on the light yellow of PAR. Returns its width
const zaStatusTagW = (h, label, u) => zaPennantW(h, label, { glyph: true, u, fs: Math.max(11 * u, h * 0.5), track: 0.08 });
function zaStatusTag(x, y, h, label, col, u) {
  const ink = label === 'PAR' ? ZA.ink : '#fff';
  const w = zaPennant(x, y, null, h, col, label, { glyph: ZA_STATUS_ICON[label] || 'gi-spiral-bloom', ink, u, fs: Math.max(11 * u, h * 0.5), track: 0.08 });
  zaQA(x, y, w, h, label); return w;
}
// a stage or screen chip: a HUD slab, r 4u, a ▲ mint / ▼ coral triangle (none for a screen), the text in the body face 14u. Returns its width
const zaStageChipW = (h, s, dir, u) => 7 * u + (dir ? h * 0.42 + 5 * u : 0) + zaTW(s, Math.max(11, h * 14 / 22)) + 8 * u;
function zaStageChip(x, y, h, s, dir, u) {
  const fs = Math.max(11, h * 14 / 22), g = dir ? h * 0.42 : 0, w = zaStageChipW(h, s, dir, u);
  zaRR(x, y, w, h, 4 * u); ctx.fillStyle = ZA.hudSlab; ctx.fill();
  if (dir) {
    const cx = x + 7 * u + g / 2, cy = y + h / 2, hw = g / 2, hh = g * 0.42; ctx.beginPath();
    if (dir > 0) { ctx.moveTo(cx - hw, cy + hh); ctx.lineTo(cx + hw, cy + hh); ctx.lineTo(cx, cy - hh); } else { ctx.moveTo(cx - hw, cy - hh); ctx.lineTo(cx + hw, cy - hh); ctx.lineTo(cx, cy + hh); }
    ctx.closePath(); ctx.fillStyle = dir > 0 ? ZA.stUp : ZA.stDn; ctx.fill();
  }
  ctx.save(); ctx.font = ZA.fB(fs); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  ctx.fillText(s, x + 7 * u + (g ? g + 5 * u : 0), y + h / 2 + u); ctx.restore();
  zaQA(x, y, w, h, s); return w;
}
const ZA_STAT_SHORT = { atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe', accuracy: 'Acc', evasion: 'Eva' }, ZA_STAT_ORDER = Object.keys(ZA_STAT_SHORT);
// a key cap with a word on it (the swap ring's "1-6"), as icon() draws its caps; centred on (cx, cy), h tall. Returns its width
function zaWordCap(s, cx, cy, h, pressed) { const w = Math.max(h * 1.2, zaTW(s, h * 0.4) + h * 0.5); ctx.save(); zaKeyFace('key', s, null, cx, cy, w, h * 0.86, null, pressed); ctx.restore(); return w; }

// ---- §4c.1 the card, bottom left. Returns your bar's end and centre line, for the numbers you take, and whether your name runs on over
// the bar's end (they then hold still on its line)
function zaHudCard(me, m, H, now, dt, touch, tE) {
  const u = H.u, A0 = ctx.globalAlpha;
  const fr = clamp(m.hp / m.maxHp, 0, 1), hp = me._zaHp = zaHpFollow(me._zaHp && me._zaHp.mon === m ? me._zaHp : { mon: m }, fr, dt, now, me.idx);
  // entrance: x −24u → 0 with alpha over 320 ms; a hit of 8% or more shakes the card ±4u (18 Hz, damped over 60 ms) for 180 ms
  const e = ZA.calm ? ZA.c01(tE / 0.12) : ZA.ease(tE / 0.32), ht = (now - hp.hitT) / 1000;
  const shake = !ZA.calm && ht >= 0 && ht < 0.18 ? 4 * u * zaShakeK() * Math.sin(ht * 18 * 2 * Math.PI) * Math.exp(-ht / 0.06) : 0;   // Screen shake scales it (0: still)
  const dx = (ZA.calm ? 0 : (1 - e) * -24 * u) + shake;
  ctx.save(); ctx.globalAlpha = A0 * e; ctx.translate(dx, 0);
  // one label scrim under the name, the bar and its numbers (y 671-735), x 158 to past the longer of name and bar; its feather stops
  // short of the portrait (the head-cam shows through there). At least 0.4 on every arena: the camera sits behind you, so your own
  // beams start behind this card (a Hyper Beam left the name at 1.2:1 on the dark crater)
  { const w = Math.max(zaTW(zaPk(zaName(m.sp)), 28 * u), 232 * u), t = H.B(193), b = H.B(129); zaHudScrim(H.L(158), t, w + 10 * u, b - t, Math.max(0.4, zaScrimA()), 12 * u); }
  // portrait: 96u at (48, 636), r 6u (VISUAL-PLAN §1.4); the head-cam renders under it on the 3D canvas
  const P = 96 * u, px = ZA.px(H.L(48)), py = ZA.px(H.B(228)), r = ZA.r.sm * u, live = !!window.ZA_PORTRAIT_LIVE, ty = typesOf(m);
  window.ZA_PORTRAIT_RECT = { x: px + dx, y: py, w: P, h: P, r };
  if (!live) {
    zaPastel(px, py, P, P, ty[0], r);
    const pe = portraitEmotion(me, m), pkey = spriteKey(m), pim = img(window.PORTRAITS?.[pkey]?.[pe.emo]) || img(spriteOf(pkey)?.portrait);
    if (pim) { ctx.save(); zaRR(px, py, P, P, r); ctx.clip(); ctx.drawImage(pim, Math.round(px + 3 * u + pe.bump * (P - 6 * u) / pim.naturalWidth), py + 3 * u, P - 6 * u, P - 6 * u); ctx.restore(); }
  } else zaHeadcamCorners(px, py, P, r, ty[0]);
  zaRR(px - 0.5 * u, py - 0.5 * u, P + u, P + u, r + 0.5 * u); ctx.lineWidth = u; ctx.strokeStyle = 'rgba(1,14,34,0.35)'; ctx.stroke();   // 1u navy hairline outside
  zaRR(px + u, py + u, P - 2 * u, P - 2 * u, Math.max(0, r - u)); ctx.lineWidth = 2 * u; ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.stroke();   // 2u white rim inside
  // row 1 (y 640-662): the Lv pill, type discs, the status pennant, stage and screen chips; past x 440 they wrap to a row at y 606
  const rh = 22 * u, x0 = H.L(160), xMax = H.L(440);
  let rx = x0, ry = H.B(224), wrapped = false;
  const place = w => { if (rx + w > xMax && rx > x0 && !wrapped) { wrapped = true; rx = H.L(48); ry = H.B(258); } const x = rx; rx += w + 4 * u; return x; };
  rx += zaLvPill(rx, ry, rh, m.level, u) + 6 * u;
  for (const t of ty) { zaTypeBadge(t, rx + rh / 2, ry + rh / 2, rh); rx += rh + 4 * u; }
  rx += 2 * u;
  const lbl = m.status ? STATUS_LABEL[m.status] : null;
  if (lbl) zaStatusTag(place(zaStatusTagW(rh, lbl, u)), ry, rh, lbl, ZA_STATUS[m.status] || ZA.sys, u);
  if (m.vol.confused > 0) zaStageChip(place(zaStageChipW(rh, 'Confused', 0, u)), ry, rh, 'Confused', 0, u);
  for (const k of ZA_STAT_ORDER) { const v = m.stages[k]; if (!v) continue; const s = ZA_STAT_SHORT[k] + ' ' + Math.abs(v), d = v > 0 ? 1 : -1; zaStageChip(place(zaStageChipW(rh, s, d, u)), ry, rh, s, d, u); }
  for (const k in me.screens) { const v = me.screens[k]; if (!(v > 0)) continue; const s = (DEX.moves[k]?.name || k) + ' ' + Math.ceil(v); zaStageChip(place(zaStageChipW(rh, s, 0, u)), ry, rh, s, 0, u); }
  // the name (28u, proper case), then the bar with its foot down to the portrait's bottom, then the numbers straddling its lower edge
  const name = zaPk(zaName(m.sp)), nfs = 28 * u, ny = H.B(179), nw = zaTW(name, nfs);
  zaHudText(name, x0, ny, nfs); zaQA(x0, ny - nfs / 2, nw, nfs, name);
  if (m.vol.as) { ctx.save(); ctx.globalAlpha *= 0.7; zaHudText('(as ' + m.vol.as + ')', x0 + nw + 8 * u, ny + 2 * u, 20 * u, '#fff', 'left', 'R'); ctx.restore(); }
  const bx = x0, by = H.B(161), bw = 232 * u, bh = 15 * u;
  zaHpBar(bx, by, bw, bh, hp, 44 * u, 14 * u, u);
  const hs = Math.ceil(m.hp) + '/' + Math.ceil(m.maxHp); zaTabNum(hs, bx + 228 * u, H.B(139), 20 * u); zaQA(bx + 228 * u - zaTW(hs, 20 * u), H.B(149), zaTW(hs, 20 * u), 20 * u, hs);
  ctx.restore(); ctx.globalAlpha = A0;
  const K = Math.max(0.55, 0.85 * zaFrame().u);
  return { r: bx + bw + dx, cy: by + bh / 2, low: nw > bw - 16 * K };
}
// while the head-cam is live it is clipped round at 18·zaHudS() (portrait.ts; lane 3D passes rect.r once it reads it): the wedges between
// that and the frame's r 6u are filled with the head-cam's own pastel (its corners: top / bottom, 16% darker at the edge), so the frame
// reads square-cornered at r 6u. Nothing when the radii already agree
function zaHeadcamCorners(x, y, P, r, type) {
  const R = 18 * zaHudS(); if (R <= r + 0.5) return;
  const tc = TYPE_COLOR[type] || '#a8a878', top = zaMix(zaMix(ZA.pastT, tc, 0.16), '#000000', 0.16), bot = zaMix(zaMix(ZA.pastB, tc, 0.3), '#000000', 0.16);
  ctx.save(); ctx.beginPath(); zaRRPath(x, y, P, P, r); zaRRPath(x, y, P, P, R); ctx.clip('evenodd');
  ctx.fillStyle = zaGrad('hc' + tc + Math.round(y) + 'x' + Math.round(P), () => { const g = ctx.createLinearGradient(0, y, 0, y + P); g.addColorStop(0, top); g.addColorStop(1, bot); return g; });
  ctx.fillRect(x, y, P, P); ctx.restore();
}
function zaRRPath(x, y, w, h, r) { ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, h / 2, w / 2))); }

// ---- §4c.2-3 the party: 44u tiles at x 48 + 52i, y 768, the first under the portrait's left edge; an HP line under each; the active one a
// teal shield with a V point to y 828 holding the Pokemon as a white silhouette; keyboard digits in the tiles' corners; ◀ ▶ and RB only on
// a pad. The free-swap prompt above the card
// H.P3 motion (§2.5 Party tiles): a faint greys the tile over 300 ms with one coral rim pulse (part of the KO beat, an L4); a swap slides
// the active shield to the new slot (160 ms easeInOutCubic), the slot it left showing its tile again under it
function zaShield(x, y, q, u, im) {   // the shield: 764-820 with a V point 8u deep and 12u wide to 828, the Pokemon as a white silhouette
  const t = y - 4 * u, b = y + 52 * u, r = 6 * u, cx = x + q / 2;
  ctx.beginPath(); ctx.moveTo(x + r, t); ctx.lineTo(x + q - r, t); ctx.arcTo(x + q, t, x + q, t + r, r); ctx.lineTo(x + q, b); ctx.lineTo(cx + 6 * u, b); ctx.lineTo(cx, b + 8 * u); ctx.lineTo(cx - 6 * u, b); ctx.lineTo(x, b); ctx.lineTo(x, t + r); ctx.arcTo(x, t, x + r, t, r); ctx.closePath();
  ctx.fillStyle = ZA.tileOn; ctx.fill();
  const sil = zaPortraitAs(im, 'white', 36 * u * DPR); if (sil) ctx.drawImage(sil, cx - 18 * u, t + 28 * u - 18 * u, 36 * u, 36 * u);
}
function zaParty(me, H, now, pad, touch, tE) {
  const u = H.u, A0 = ctx.globalAlpha, q = 44 * u, step = 52 * u, y = H.B(96), n = me.team.length, fs = me.freeSwap > 0;
  const P = me._zaPt || (me._zaPt = { ft: [], fn: [], cur: me.cur, from: me.cur, t0: -1e9 });
  if (P.cur !== me.cur) { const k = ZA.c01((now - P.t0) / 160); P.from = P.from + (P.cur - P.from) * ZA.eInOut(k); P.cur = me.cur; P.t0 = now; }
  const sk = ZA.calm ? 1 : ZA.c01((now - P.t0) / 160), sx = P.from + (P.cur - P.from) * ZA.eInOut(sk), sliding = sk < 1;
  let shield = null;
  for (let i = 0; i < n; i++) {
    const tm = me.team[i], x = H.L(48) + i * step, cur = i === me.cur && !tm.fainted;
    if (tm.fainted && !P.fn[i]) P.ft[i] = P.fn[i] === undefined ? -1e9 : now; P.fn[i] = !!tm.fainted;   // the faint's time (none for one fainted before the HUD saw it)
    const e = ZA.calm ? ZA.c01((tE - 0.06) / 0.12) : ZA.eBack(ZA.c01((tE - 0.06 - i * 0.03) / 0.22), 1.4), sc = ZA.calm ? 1 : 0.8 + 0.2 * e;
    if (e <= 0) continue;
    ctx.save(); ctx.globalAlpha = A0 * ZA.c01(e); ctx.translate(x + q / 2, y + q / 2); ctx.scale(sc, sc); ctx.translate(-(x + q / 2), -(y + q / 2));
    const im = img(spriteOf(tm.sp?.sprite)?.portrait);
    if (cur && !sliding) zaShield(x, y, q, u, im);
    else {
      if (cur) shield = { im, e, sc };
      const ft = tm.fainted ? now - (P.ft[i] ?? -1e9) : 1e9, g = tm.fainted ? (ZA.calm ? 1 : ZA.c01(ft / 300)) : 0;
      zaRR(x, y, q, q, 6 * u); ctx.fillStyle = g >= 1 ? 'rgba(1,14,34,0.4)' : ZA.hudTile; ctx.fill();
      if (g > 0 && g < 1) { ctx.save(); ctx.globalAlpha *= g; ctx.fillStyle = 'rgba(1,14,34,0.4)'; ctx.fill(); ctx.restore(); }
      if (im) {
        ctx.save(); zaRR(x, y, q, q, 6 * u); ctx.clip();
        if (g < 1) { ctx.save(); ctx.globalAlpha *= 1 - g; ctx.drawImage(im, x + 3 * u, y + 3 * u, q - 6 * u, q - 6 * u); ctx.restore(); }
        if (g > 0) { const gi = zaPortraitAs(im, 'grey', 40 * u * DPR); if (gi) { ctx.globalAlpha *= 0.5 * g; ctx.drawImage(gi, x + 3 * u, y + 3 * u, q - 6 * u, q - 6 * u); } }
        ctx.restore();
      }
      zaRR(x + 0.5 * u, y + 0.5 * u, q - u, q - u, 6 * u); ctx.lineWidth = fs && !tm.fainted ? 1.5 * u : u; ctx.strokeStyle = fs && !tm.fainted ? ZA.mint : 'rgba(255,255,255,0.45)'; ctx.stroke();
      if (ft < 300 && !ZA.calm) { const p = ft / 300; ctx.save(); ctx.globalAlpha *= 1 - p; zaRR(x - 2 * u * p, y - 2 * u * p, q + 4 * u * p, q + 4 * u * p, 6 * u + 2 * u * p); ctx.lineWidth = 2 * u; ctx.strokeStyle = ZA.foe; ctx.stroke(); ctx.restore(); }
      // the HP line under the tile: track, then the ramp (a fainted one: the track and a coral cap at its left end)
      const ly = ZA.px(y + 49 * u), lh = 3 * u, hk = tm.maxHp ? clamp(tm.hp / tm.maxHp, 0, 1) : 1;
      ctx.fillStyle = ZA.hpTrack; ctx.fillRect(x, ly, q, lh);
      if (tm.fainted) { ctx.fillStyle = ZA.stDn; ctx.fillRect(x, ly, Math.max(1, u), lh); }
      else { ctx.fillStyle = zaHpCol(hk); ctx.fillRect(x, ly, ZA.px(q * hk), lh); }
      if (!pad && !touch) { const kl = zaActLabel('s' + (i + 1)); if (kl) { ctx.save(); ctx.globalAlpha *= 0.85; zaHudText(kl, x + 6 * u, y + 9 * u, 13 * u, '#fff', 'left'); ctx.restore(); } }   // its swap key as bound
    }
    ctx.restore();
    // touch (touch.js): tap a party tile to swap to it, as the 1-6 keys do (a finger-sized target round the small tile)
    if (touch && !tm.fainted && i !== me.cur) {
      const hh = Math.max(q + 6, 44);
      hot(x + q / 2 - step / 2, y + q / 2 - hh / 2, step, hh, { click: () => { const k = 'Digit' + (i + 1); KEYS[k] = true; setTimeout(() => { KEYS[k] = false; }, 150); } });
    }
  }
  if (shield) {   // the shield on its way to the new slot, over the tiles
    const x = H.L(48) + sx * step; ctx.save(); ctx.globalAlpha = A0 * ZA.c01(shield.e); ctx.translate(x + q / 2, y + q / 2); ctx.scale(shield.sc, shield.sc); ctx.translate(-(x + q / 2), -(y + q / 2));
    zaShield(x, y, q, u, shield.im); ctx.restore();
  }
  if (pad && !touch) {   // the carets mean "hold RB to swap" on a pad
    const cy = H.B(74); ZI.draw(ctx, 'ph-caret-left', H.L(30), cy, 16 * u, ZA.caret); ZI.draw(ctx, 'ph-caret-right', H.L(48) + (n - 1) * step + q + 18 * u, cy, 16 * u, ZA.caret);
    const wg = zaActGlyphs('wheel', 'pad')[0]; if (wg) icon(wg, H.L(48) + (n - 1) * step + q + 30 * u, cy, 20 * u, 'left');
  }
  // §4c.3 free swap (U-turn, Volt Switch): a strip slab on the 596-626 band holding the key and "Switch out", a mint line draining with it
  if (fs && !touch) {
    const h = 30 * u, x = H.L(48), yy = H.B(268), gl = pad ? zaActGlyphs('wheel', 'pad')[0] || null : null, ka = ZA.calm ? 1 : 0.8 + 0.2 * ZA.breathe(now / 1000, 1.6), sw = zaSwapWord();
    const kw = gl ? iconW(gl, 22 * u) : Math.max(22 * u * 1.2, zaTW(sw, 22 * u * 0.4) + 11 * u), tw = zaTW('Switch out', 18 * u), w = 10 * u + kw + 8 * u + tw + 12 * u;
    ctx.save(); ctx.globalAlpha *= ka; zaRR(x, yy, w, h, 4 * u); ctx.fillStyle = ZA.strip; ctx.fill();
    if (gl) icon(gl, x + 10 * u, yy + h / 2, 22 * u, 'left'); else zaWordCap(sw, x + 10 * u + kw / 2, yy + h / 2, 22 * u);
    zaHudText('Switch out', x + 18 * u + kw, yy + h / 2, 18 * u);
    ctx.fillStyle = ZA.mint; ctx.fillRect(x, yy + h - 2 * u, w * clamp(me.freeSwap / 2.5, 0, 1), 2 * u);
    ctx.restore(); zaQA(x, yy, w, h, 'Switch out');
  }
}
// touch: the free-swap and recharge lines sit above touch.js's DOM move block, never on it
function zaTouchPrompts(me, m, kT, now) {
  const y = VH - (10 + 2 * 54 * kT + 6) - 24, fs = Math.round(15 * kT);
  if (me.freeSwap > 0) zaHudText('Tap your party to switch out', VW / 2, y, fs, ZA.cueM, 'center');
  else if (m.vol.recharge > 0) zaHudText('Recharging', VW / 2, y, fs, '#fff', 'center');
}

// ---- §4c.4 the move palette: centred (VW − 330u, VH − 164u), half-diagonal 36u, the rhombi 6u apart edge to edge. Ready: the type's deep
// colour, a 2u white rim, the 40u white type glyph. Cooling: slate with a cyan level rising; whole seconds under the glyph from 1 s.
// Held: a 3u accent rim, and a charging shot's inner rhombus growing with its power, flashing white at full. A ready ping on the
// cooldown's end; the move in use tints its label mint with a chevron for 1.2 s. Choice-locked: dark with a lock. The key cap sits on
// each outer tip; the label 8u past it (top / bottom centred, left / right aligned), fitted to 150u. Recharge: all dim, one slab
const _zaOrd = (ox, oy) => oy < 0 ? 0 : ox < 0 ? 1 : ox > 0 ? 2 : 3;   // the entrance order: top, left, right, bottom
// one slot's key cap and label: the cap on the rhombus' outer tip (24u: §4c.4's 22u left its letters under 10 px; half in, half out),
// the label 8u past it (top / bottom centred, left / right aligned), fitted to 150u; the right one stops at the 48u edge, the rings
// sit below it (§4c.5; labels never collide: ui-code #13). Measures with the current font (zaMoves sets the body face 20u)
function _zaMvLabel(mv, i, [ox, oy], cx, cy, R, hd, pad, H) {
  const u = H.u, kh = 24 * u, gl = (pad ? _zaPadI : _zaPcI)[i], vx = cx + ox * R + ox * hd, vy = cy + oy * R + oy * hd, kw = iconW(gl, kh);
  const off = (ox ? kw : kh) / 2 + 8 * u, lx = ox ? vx + ox * off : vx, ly = oy ? vy + oy * (off + 2 * u) : vy, al = ox > 0 ? 'left' : ox < 0 ? 'right' : 'center';
  const room = ox > 0 ? Math.min(150 * u, H.R(48) - lx) : 150 * u, nm = zaFit(mv.name, Math.max(40 * u, room)), nw = zaTW(nm, 20 * u);
  return { gl, vx, vy, kh, lx, ly, al, nm, nw, bx: al === 'left' ? lx : al === 'right' ? lx - nw : lx - nw / 2 };
}
function zaMoves(me, m, H, pad, now, tE, cdN) {
  const u = H.u, hd = 36 * u, R = hd + 6 * u / Math.SQRT2, cx = H.R(330), cy = H.B(164), pos = pad ? _zaPosPad : _zaPosPC, A0 = ctx.globalAlpha;
  const st = me._zaMv || (me._zaMv = { press: [0, 0, 0, 0], rdy: [0, 0, 0, 0], cdp: [0, 0, 0, 0], cd0: 0, act: null, full: [0, 0, 0, 0] });
  const rec = m.vol.recharge > 0, e = me.ent, act = e && e.act;
  if (st.cd0 > 0 && cdN <= 0) for (let i = 0; i < 4; i++) { const [ox, oy] = pos[i] || [0, 0]; st.rdy[i] = now + 40 * _zaOrd(ox, oy); }   // GO: pings top, left, right, bottom
  st.cd0 = cdN;
  if (act && act !== st.act && act.slot >= 0) st.press[act.slot] = now;   // a move began: its press dip and "in use"
  st.act = act || null;
  // the labels' layout, once: the label scrims go down first, under the rhombi and caps (a feather reaches the key cap)
  ctx.save(); ctx.font = ZA.fB(20 * u); ctx.letterSpacing = '0px';
  const LB = m.moves.slice(0, 4).map((mv, i) => _zaMvLabel(mv, i, pos[i] || [0, 0], cx, cy, R, hd, pad, H));
  ctx.restore();
  const sa = zaScrimA() * ZA.c01((tE - 0.2) / 0.2);
  for (const L of LB) zaHudScrim(L.bx - 4 * u, L.ly - 12 * u, L.nw + 8 * u, 24 * u, sa);
  for (let i = 0; i < m.moves.length && i < 4; i++) {
    const mv = m.moves[i], [ox, oy] = pos[i] || [0, 0], ord = _zaOrd(ox, oy), x = cx + ox * R, y = cy + oy * R;
    const cd = m.cds[i] || 0, max = cooldownFor(mv, m) || 1, locked = me.choice >= 0 && me.choice !== i, cooling = cdN > 0 || cd > 0;
    const ready = !cooling && !rec && !locked && canUse(me, i), held = INPUT.held(_zaHeld[i]) && !locked;
    if (st.cdp[i] > 0 && cd <= 0 && !cdN) st.rdy[i] = zaAttn(2, me.idx, 'ready ping') ? now : 0; st.cdp[i] = cd;   // an L2: none inside an L4
    const pop = ZA.calm ? 1 : ZA.eBack(ZA.c01((tE - 0.08 - ord * 0.04) / 0.24), 1.4), pa = ZA.c01((tE - 0.08 - ord * 0.04) / 0.12);
    const pt = now - st.press[i], dip = !ZA.calm && st.press[i] && pt < 140 ? 1 - 0.08 * Math.sin(Math.PI * pt / 140) : 1, s = Math.max(0.01, (ZA.calm ? 1 : 0.6 + 0.4 * pop) * dip);
    ctx.save(); ctx.globalAlpha = A0 * pa; ctx.translate(x, y); ctx.scale(s, s);
    zaDiamond(0, 0, hd); ctx.fillStyle = locked || rec ? ZA.cdLock : cooling ? ZA.cdDark : zaTypeDeep(mv.type); ctx.fill();
    if (cooling && !locked && !rec) { const lv = cdN ? 1 - ZA.c01(cdN / 3) : 1 - ZA.c01(cd / max); ctx.save(); zaDiamond(0, 0, hd); ctx.clip(); ctx.fillStyle = ZA.cdFill; ctx.fillRect(-hd, hd - 2 * hd * lv, 2 * hd, 2 * hd * lv); ctx.restore(); }
    // a charging shot: the inner rhombus grows from 0.35 to 0.9 of the half-diagonal with its power; white for its first 120 ms at full
    const chg = act && act.slot === i && act.canCharge && !act.fired ? clamp(act.pow || 0, 0, 1) : -1;
    if (chg >= 0) {
      if (chg >= 1 && !st.full[i]) st.full[i] = now; if (chg < 1) st.full[i] = 0;
      zaDiamond(0, 0, hd * (0.35 + 0.55 * chg)); ctx.lineWidth = 2 * u; ctx.lineJoin = 'round'; ctx.strokeStyle = st.full[i] && now - st.full[i] < 120 ? '#fff' : ZA.accent; ctx.stroke();
    }
    zaDiamond(0, 0, hd); ctx.lineJoin = 'round'; ctx.lineWidth = (held ? 3 : 2) * u; ctx.strokeStyle = held ? ZA.accent : 'rgba(255,255,255,0.88)'; ctx.stroke();
    if (locked) ZI.draw(ctx, 'ph-lock-simple', 0, 0, 26 * u, '#fff', 0.85);
    else if (!rec) {
      const secs = cd >= 1 && !cdN;
      ZI.draw(ctx, 'type-' + (zaTypeKey(mv.type) || 'normal'), 0, secs ? -7 * u : 0, (secs ? 32 : 40) * u, '#fff', ready ? 1 : 0.55);
      if (secs) zaHudText(String(Math.ceil(cd)), 0, 15 * u, 17 * u, '#fff', 'center');
    }
    ctx.restore();
    // the ready ping: the outline 1 → 1.25, 2u accent, fading over 260 ms
    const rp = now - st.rdy[i];
    if (st.rdy[i] && rp >= 0 && rp < 260 && !ZA.calm) { const p = rp / 260; ctx.save(); ctx.globalAlpha = A0 * 0.8 * (1 - p); zaDiamond(x, y, hd * (1 + 0.25 * ZA.ease(p))); ctx.lineWidth = 2 * u; ctx.strokeStyle = ZA.accent; ctx.stroke(); ctx.restore(); }
    // the key cap on the outer tip, the label 8u past it (_zaMvLabel)
    const { gl, vx, vy, kh, lx, ly, al, nm, nw, bx } = LB[i], la = ZA.c01((tE - 0.2) / 0.2);
    ctx.save(); ctx.globalAlpha = A0 * pa; icon(gl, vx, vy, kh); ctx.restore();
    const used = st.press[i] && pt < 1200, fresh = st.rdy[i] && rp >= 0 && rp < 200;
    ctx.save(); ctx.globalAlpha = A0 * la * (ready || used ? 1 : 0.6) * (locked ? 0.83 : 1);
    zaHudText(nm, lx, ly, 20 * u, used || fresh ? ZA.cueM : '#fff', al);
    ctx.restore(); zaQA(bx, ly - 10 * u, nw, 20 * u, nm);
    if (used) {   // Z-A's ▶ label ◀◆: a 9u mint chevron at the label's far side, pointing back at the rhombus; it fades over the last 300 ms
      const a = A0 * la * (1 - ZA.c01((pt - 900) / 300));
      if (ox > 0) zaChev(lx + nw + 10 * u, ly, -1, 0, 9 * u, a); else zaChev((ox < 0 ? lx - nw : lx - nw / 2) - 10 * u, ly, 1, 0, 9 * u, a);
    }
  }
  if (rec) {   // all four dim; one slab on the cluster, a cyan line draining with the recharge
    const w = 132 * u, h = 30 * u, x = cx - w / 2, y = cy - h / 2, k = clamp(m.vol.recharge / 1.3, 0, 1);
    zaRR(x, y, w, h, 4 * u); ctx.fillStyle = 'rgba(1,14,34,0.72)'; ctx.fill();
    zaHudText('Recharging', cx, cy, 18 * u, '#fff', 'center'); ctx.fillStyle = ZA.accent; ctx.fillRect(x, y + h - 2 * u, w * k, 2 * u);
    zaQA(x, y, w, h, 'Recharging');
  }
}
// a small chevron at (x, y) pointing along (dx, dy), s long, in the mint of the move in use
function zaChev(x, y, dx, dy, s, a) {
  if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.rotate(Math.atan2(dy, dx));
  ctx.beginPath(); ctx.moveTo(s / 2, 0); ctx.lineTo(-s / 2, -s * 0.55); ctx.lineTo(-s / 4, 0); ctx.lineTo(-s / 2, s * 0.55); ctx.closePath(); ctx.fillStyle = ZA.cueM; ctx.fill(); ctx.restore();
}

// ---- §4c.5 the utility rings, bottom right: dodge (VW − 74u, 772) r 26u, swap (−138u, 776) r 22u, MEGA (−202u, 776) r 22u while you can.
// A HUD-slab disc, a 4u track, the progress from 12 o'clock clockwise (accent while charging, white when ready), the glyph at 55% while
// charging. MEGA: the real Mega symbol in four pink segments, breathing. Each key cap 20u on the 818 line (bottoms at 828, with the
// party's), the ring 10u above it. On a cooldown's end: a white flash and a pop 1.12 → 1 (game-feel 4.13)
const _zaMegaIm = 'assets/ui/mega-symbol.png';
function zaUtility(me, m, H, pad, now, tE) {
  const u = H.u, A0 = ctx.globalAlpha, st = me._zaUt || (me._zaUt = { d: 0, s: 0, dT: -1e9, sT: -1e9, mOn: false, mT: -1e9 }), mx = (me._zaMax ||= { dodge: 1.5, swap: 3 });
  mx.dodge = Math.max(mx.dodge, me.dodgeCd); mx.swap = Math.max(mx.swap, me.swapCd);
  const swOk = me.swapCd <= 0 || me.freeSwap > 0, dOk = me.dodgeCd <= 0;
  // a ring coming ready pings (an L2 on the attention ladder: inside an L4 it just turns ready, L0)
  if (st.d > 0 && dOk && zaAttn(2, me.idx, 'dodge ready')) st.dT = now;
  if (st.s > 0 && me.swapCd <= 0 && zaAttn(2, me.idx, 'swap ready')) st.sT = now;
  st.d = me.dodgeCd; st.s = me.swapCd;
  const e = ZA.calm ? ZA.c01((tE - 0.24) / 0.12) : ZA.ease((tE - 0.24) / 0.22), cyK = H.B(48);   // 24u caps (readable letters), bottoms on 828
  ctx.save(); ctx.globalAlpha = A0 * e;
  zaRingG(H.R(74), H.B(92), 26 * u, dOk ? 1 : 1 - clamp(me.dodgeCd / mx.dodge, 0, 1), dOk, 'gi-dodging', now - st.dT, e, u);
  zaRingCap(zaActGlyphs('dodge', pad ? 'pad' : 'kb')[0], null, H.R(74), cyK, u);   // the caps as bound (Controls)
  zaRingG(H.R(138), H.B(88), 22 * u, me.freeSwap > 0 ? 1 : 1 - clamp(me.swapCd / mx.swap, 0, 1), swOk, 'gi-cycle', now - st.sT, e, u);
  zaRingCap(pad ? zaActGlyphs('wheel', 'pad')[0] : null, zaSwapWord(), H.R(138), cyK, u);
  // H.P3's MEGA ring (§4c.5, VISUAL-PLAN §1.5): the real Mega symbol over four pink segments whose 8u glow breathes 0.7 ↔ 1 over 1.4 s
  // (the glow only: the segments stay solid; the ring waits for input, so it may idle). It scales in with the other rings and, when it
  // turns up mid-fight (a send-out that holds its stone), pops in 0.8 → 1 with a white flash like a ring coming ready
  const mOn = megaTarget(m) && !me.megaUsed;
  if (mOn && !st.mOn && tE > 0.5) st.mT = now; st.mOn = mOn;
  if (mOn) {
    const x = H.R(202), y = H.B(88), r = 22 * u, b = ZA.calm ? 1 : 0.7 + 0.3 * ZA.breathe(now / 1000, 1.4), since = now - st.mT;
    const ap = ZA.calm ? 1 : ZA.c01(since / 220), s = ZA.calm ? 1 : (0.8 + 0.2 * e) * (since < 260 ? 0.8 + 0.2 * ZA.eBack(since / 260, 1.4) : 1);
    ctx.save(); ctx.globalAlpha *= ap; ctx.translate(x, y); ctx.scale(s, s);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fillStyle = ZA.hudSlab; ctx.fill();
    ctx.save(); if (!ZA.calm) { ctx.shadowColor = `rgba(247,166,255,${b.toFixed(3)})`; ctx.shadowBlur = 8 * u; }
    ctx.lineWidth = 4 * u; ctx.strokeStyle = ZA.megaSeg; ctx.lineCap = 'butt'; ctx.beginPath();   // four segments, 6° gaps, one stroke (one blur pass)
    for (let k = 0; k < 4; k++) { const a0 = -Math.PI / 2 + k * Math.PI / 2 + Math.PI / 60, rr = r - 4 * u; ctx.moveTo(rr * Math.cos(a0), rr * Math.sin(a0)); ctx.arc(0, 0, rr, a0, a0 + Math.PI / 2 - Math.PI / 30); }
    ctx.stroke(); ctx.restore();
    const im = img(_zaMegaIm); if (im && im.naturalWidth) { const h = 30 * u, w = h * im.naturalWidth / im.naturalHeight; ctx.drawImage(im, -w / 2, -h / 2, w, h); }
    if (!ZA.calm && since >= 0 && since < 250 && zaFlashK()) { ctx.globalAlpha *= 0.7 * zaFlashK() * (1 - since / 250); ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fillStyle = '#fff'; ctx.fill(); }
    ctx.restore();
    ctx.save(); ctx.globalAlpha *= ap; zaRingCap(zaActGlyphs('mega', pad ? 'pad' : 'kb')[0], null, x, cyK, u); ctx.restore();
  }
  ctx.restore();
}
function zaRingG(x, y, r, frac, ok, glyph, since, e, u) {
  const pop = !ZA.calm && since >= 0 && since < 260 ? 1 + 0.12 * (1 - ZA.ease(since / 260)) : 1, s = (ZA.calm ? 1 : 0.8 + 0.2 * e) * pop;
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fillStyle = ZA.hudSlab; ctx.fill();
  ctx.lineWidth = 4 * u; ctx.beginPath(); ctx.arc(0, 0, r - 4 * u, 0, 6.283); ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.stroke();
  if (frac > 0) { ctx.beginPath(); ctx.arc(0, 0, r - 4 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(frac, 0, 1)); ctx.strokeStyle = ok ? '#fff' : ZA.accent; ctx.stroke(); }
  ZI.draw(ctx, glyph, 0, 0, r * 1.1, '#fff', ok ? 1 : 0.55);
  if (!ZA.calm && since >= 0 && since < 250 && zaFlashK()) { ctx.globalAlpha *= 0.7 * zaFlashK() * (1 - since / 250); ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.fillStyle = '#fff'; ctx.fill(); }
  ctx.restore();
}
function zaRingCap(gl, word, x, cy, u) { const h = 24 * u; if (gl) icon(gl, x, cy, h); else if (word) zaWordCap(word, x, cy, h, !!INPUT.cur.S1 || !!INPUT.cur.S2 || !!INPUT.cur.S3 || !!INPUT.cur.S4 || !!INPUT.cur.S5 || !!INPUT.cur.S6); }

// ---- §4c.10 top right: the timer (no pill: the digits with Z-A's cyan halo, a timer glyph in the accent; hidden until GO), the foe's six
// pips under it (the match panel's fallback; no pill), the field tags (a HUD slab, a coloured square with the weather's or terrain's
// glyph, "Rain 4s"; permanent weather drops the seconds). Returns the tags' foot (the phone log starts under it)
const _zaClk = { s: '', px: 0, dpr: 0, c: null };
const ZA_WX = { sun: ['ph-sun', 'Harsh sun'], rain: ['ph-cloud-rain', 'Rain'], sand: ['ph-wind', 'Sandstorm'], snow: ['ph-snowflake', 'Snow'] };
const ZA_TERRAIN_COL = { electric: '#a8870a', grassy: '#378a37', psychic: '#a63a93', misty: '#b85f9c' };
function zaTimer(H, touch, cdN, tE, foe, now) {
  const u = H.u, tOff = touch ? 64 : 0, xr = H.R(48) - tOff;
  if (cdN <= 0) {
    const go = ZA.calm ? 1 : ZA.ease(tE / 0.26), t = Math.floor(B.time), s = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'), px = 30 * u, c = zaClockStrip(s, px);
    ctx.save(); ctx.globalAlpha *= go; ctx.translate(0, ZA.calm ? 0 : (1 - go) * -12 * u);
    const dw = c.w - 2 * c.pad;
    zaHudScrim(xr - dw - 36 * u, H.T(52) - px / 2 - 2 * u, dw + 40 * u, px + 4 * u, zaScrimA());   // under the glyph and digits: the seat alone left them on a pale sky
    ctx.drawImage(c, ZA.px(xr - dw - c.pad), ZA.px(H.T(52) - c.h / 2), c.w, c.h);
    ZI.draw(ctx, 'ph-timer', xr - dw - 20 * u, H.T(52), 26 * u, ZA.accent);
    ctx.restore(); zaQA(xr - dw, H.T(52) - px / 2, dw, px, s);
  }
  // the foe's party: six pips, right-aligned under the timer; dim once fainted, ringed while out. Only where the match panel doesn't show
  // them (phones, §7); with it, the field tags start at y 84
  let y = H.T(84);
  if (!ZH.panel) { const n = foe.team.length, r = 6 * u, p = 16 * u; let x = xr - r;
    for (let i = n - 1; i >= 0; i--) { const tm = foe.team[i]; zaPip(x, y + 10 * u, r, tm.fainted, i === foe.cur && !tm.fainted, u); x -= p; }
    y += 20 * u + 8 * u; }
  const tag = (glyph, sq, label) => {
    const h = 26 * u, tw = zaTW(label, 16 * u), w = h + 8 * u + tw + 10 * u, x = xr - w;
    zaRR(x, y, w, h, 4 * u); ctx.fillStyle = ZA.hudSlab; ctx.fill();
    ctx.beginPath(); ctx.roundRect(x, y, h, h, [4 * u, 0, 0, 4 * u]); ctx.fillStyle = sq; ctx.fill(); ZI.draw(ctx, glyph, x + h / 2, y + h / 2, h * 0.66);
    ctx.save(); ctx.font = ZA.fB(16 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(label, x + h + 8 * u, y + h / 2 + u); ctx.restore();
    zaQA(x, y, w, h, label); y += h + 6 * u;
  };
  const f = B.field;
  if (f.weather) { const [g, l] = ZA_WX[f.weather] || ['ph-sun', f.weather]; tag(g, ZA.wx[f.weather] || ZA.sys, f.weatherT > 1e6 ? l : l + ' ' + Math.ceil(f.weatherT) + 's'); }
  if (f.terrain) { const tn = f.terrain[0].toUpperCase() + f.terrain.slice(1); tag(zaFieldGlyph(tn) || 'ph-list-bullets', ZA_TERRAIN_COL[f.terrain] || ZA.sys, tn + ' terrain ' + Math.ceil(f.terrainT) + 's'); }
  return y;
}
// the clock's digits baked once a second (cells for the digits, the shade outline, the cyan halo): the halo is a blur, and a live one per
// digit per frame would blow §1.5's budget of 3 a battle frame
function zaClockStrip(s, px) {
  const dpr = (typeof DPR === 'number' && DPR) || 1, C = _zaClk;
  if (C.c && C.s === s && C.px === px && C.dpr === dpr) return C.c;
  const pad = Math.ceil(px * 0.5), cw = zaTW('0', px); let w = 0; for (const ch of s) w += ch >= '0' && ch <= '9' ? cw : zaTW(ch, px);
  const W = Math.ceil(w + pad * 2), Hh = Math.ceil(px * 1.6), c = C.c || document.createElement('canvas'); c.width = Math.ceil(W * dpr); c.height = Math.ceil(Hh * dpr); c.w = W; c.h = Hh; c.pad = pad; c.zaText = true;
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, Hh); g.font = ZA.fB(px); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const xs = []; let x = pad; for (const ch of s) { const cww = ch >= '0' && ch <= '9' ? cw : zaTW(ch, px); xs.push(x + cww / 2); x += cww; }
  g.lineWidth = Math.max(1.5, px * 0.09); g.strokeStyle = ZA.shade; [...s].forEach((ch, i) => g.strokeText(ch, xs[i], Hh / 2 + px * 0.05));
  g.shadowColor = 'rgba(31,217,255,0.55)'; g.shadowBlur = px * 0.35 * dpr; g.fillStyle = '#edffff'; [...s].forEach((ch, i) => g.fillText(ch, xs[i], Hh / 2));
  Object.assign(C, { s, px, dpr, c }); return c;
}

// ---- §4c.6 the foe block, over the foe (its head point), scaled ±20% with distance (K), held on screen whole. Bottom to top: a 128K bar
// on the normal HP ramp (a coral outline while you're locked on), its move banner 4K above, then one line: the status pennant, "Lv. 80"
// in plain light text (no pill), the name in proper case. The numbers you deal hang 10K past the bar's end. Off screen: a coral caret at
// the edge points at the foe, pulsing in its move's type colour while it winds up (game-feel 4.4). Laid out (with the box the log keeps
// off: the banner's slot is kept even while none shows, so a move call doesn't move the log) before anything is drawn
function zaFoeLayout(foe, fi, ln, small, u) {
  const fe = foe.ent, fm = activeMon(foe), fp = fe ? worldToScreen(fe.x, fe.y) : null;
  if (!(fm && fm.sp && fp && fp.x > -900)) { ZH.na[fi] = null; return null; }
  const K = Math.max(small ? 0.6 : 0.55, clamp(fp.k || 1, 0.85, 1.25) * u), bw = 128 * K, bh = 8 * K;
  const nm = zaPk(zaName(fm.sp)), lbl = fm.status ? STATUS_LABEL[fm.status] : null, lh = 18 * K;
  const pw = lbl ? zaStatusTagW(lh, lbl, K) + 6 * K : 0;
  const lw = pw + zaTW('Lv.', 12 * K) + 3 * K + zaTW(String(fm.level), 16 * K) + 6 * K + zaTW(nm, 18 * K), w = Math.max(bw, lw);
  const cl = zaClampScreen(fp, w / 2 + 24 * u, 70 * u, VH - 290 * u), x = cl.x, by = cl.y - 16 * K - bh / 2;
  const Bn = zaCallBanner(fi, x, by - 4 * K, K, false, ln), bk = zaBannerK(K), sh = 30 * bk;
  const lineY = (Bn ? Bn.box.y : by) - 4 * K - lh / 2, topR = by - 4 * K - sh - 4 * K - lh;
  const N = zaNumPlan(fi, x + bw / 2, x - bw / 2, by + bh / 2, K, true);
  const R = { x: x - w / 2, y: lineY - lh / 2, w, h: by + bh - (lineY - lh / 2) };
  if (cl.out) zaBoxAdd(R, x - 20 * K, cl.y - 14 * K, 40 * K, 40 * K);
  if (N) zaBoxAdd(R, N.box.x, N.box.y, N.box.w, N.box.h);
  if (Bn) zaBoxAdd(R, Bn.box.x, Bn.box.y, Bn.box.w, Bn.box.h);
  const sw = Math.max(w, Bn ? Bn.box.w : 0), Lr = zaBoxAdd({ x: R.x, y: R.y, w: R.w, h: R.h }, x - sw / 2, topR, sw, lineY - lh / 2 - topR);
  return { K, x, y: cl.y, by, bw, bh, w, lw, pw, lbl, lh, lineY, nm, fm, fe, out: cl.out, ca: cl.out ? Math.atan2(fp.y - cl.y, fp.x - cl.x) : 0, N, Bn, R, Lr };
}
function zaFoeDraw(F, foe) {
  const K = F.K, fm = F.fm, fe = F.fe, u = zaFrame().u, now = zaClk();
  const dt = Math.min(0.1, ZA._dt || 1 / 60), hp = foe._zaHp = zaHpFollow(foe._zaHp && foe._zaHp.mon === fm ? foe._zaHp : { mon: fm }, clamp(fm.hp / fm.maxHp, 0, 1), dt, now, foe.idx);
  // the KO beat (visual-hud §6c-d): the bar drains with the normal chunk, the block holds 650 ms after the faint, then fades out (τ 0.1 s,
  // ~300 ms); it comes back with the next Pokémon (τ 0.07 s, ~200 ms). No banner for a faint (zaCallBanner), the log says it
  const ko = foe._zaKo || (foe._zaKo = { t: 0, a: 1 });
  if (fm.fainted) { if (!ko.t) ko.t = now; } else ko.t = 0;
  const want = fm.fainted && now - ko.t > 650 ? 0 : 1;
  ko.a += (want - ko.a) * (1 - Math.exp(-dt / (want ? 0.07 : 0.1))); if (Math.abs(want - ko.a) < 0.004) ko.a = want;
  if (ko.a <= 0.004) return;
  ctx.save(); ctx.globalAlpha *= ko.a * (fe.hidden ? 0.4 : 1) * (typeof ZIS !== 'undefined' ? ZIS.foeK : 1);   // a foe underground or in the sky (Dig, Fly): its whole block at 40%; P's intro holds it back until GO (ZIS.foeK)
  const bx = F.x - F.bw / 2;
  zaHudScrim(F.x - F.lw / 2 - 4 * K, F.lineY - F.lh / 2 - 2 * K, F.lw + 8 * K, F.lh + 4 * K, zaScrimA(), 10 * K);   // under the line, which rides the 3D
  if (window.ZA_LOCK) { ctx.lineWidth = 1.5 * u; ctx.strokeStyle = ZA.foe; ctx.strokeRect(bx - 2 * u - 0.75 * u, F.by - 2 * u - 0.75 * u, F.bw + 4 * u + 1.5 * u, F.bh + 4 * u + 1.5 * u); }
  zaHpBar(bx, F.by, F.bw, F.bh, hp, 0, 0, u);
  // the line: [pennant] Lv. 80  Name, centred on the block
  let x = F.x - F.lw / 2; const y = F.lineY;
  if (F.lbl) { zaStatusTag(x, y - F.lh / 2, F.lh, F.lbl, ZA_STATUS[fm.status] || ZA.sys, K); x += F.pw; }
  zaHudText('Lv.', x, y + 1.5 * K, 12 * K, ZA.lvText); x += zaTW('Lv.', 12 * K) + 3 * K;
  zaHudText(String(fm.level), x, y, 16 * K, ZA.lvText); x += zaTW(String(fm.level), 16 * K) + 6 * K;
  zaHudText(F.nm, x, y, 18 * K); zaQA(F.x - F.lw / 2, y - F.lh / 2, F.lw, F.lh, F.nm);
  if (F.out) {   // the edge caret; while the foe winds up off screen it pulses 26 ↔ 40 at 4 Hz in its move's type colour
    const a = fe.act, threat = a && !a.fired && a.move, k = threat && !ZA.calm ? 0.5 - 0.5 * Math.cos(now / 1000 * 4 * 2 * Math.PI) : 0;
    ctx.save(); ctx.translate(F.x, F.y + 6 * K); ctx.rotate(F.ca); ZI.draw(ctx, 'ph-caret-right', 0, 0, (26 + 14 * k) * K, threat ? (TYPE_COLOR[a.move.type] || ZA.foe) : ZA.foe); ctx.restore();
  }
  zaNumDraw(F.N); zaBannerDraw(F.Bn);
  ctx.restore();
}

// ==== HUD (VISUAL-PLAN H) ====
// H.P0, "clear the battle centre" (docs/improve/PLAN.md UI-3; visual-hud §2.5-2.6, §4c.7-9, §4d.1-4, §4d.6). The sim still makes its floats
// and callouts as before, on the host and on a guest alike (netsync rebuilds the guest's from snapshots); they are routed here, on the
// drawing side, so the middle of the screen belongs to the fight:
//   numbers  small, at the HP bar they change: the foe's past the end of its bar, yours past your bar at 0.85x; at most 2 at each
//   words    a Z-A battle log at the right edge (za_battles.jpg): 3 rows, newest at the bottom, the subject's side colour, 3 s each; it
//            moves out of the way of the foe's block and your banner rather than sit under them
//   banners  the newest move call per side only; Dodged and Clash are a 0.8 s white stamp in that side's banner slot
// G1's juice log (B.jx) names the side of every hit, dodge and clash, so those come from it; everything else from where its float spawned.
// The title's demo bout has no HUD: small numbers at the heads there, and no words (zaDemoFloats).

// the battle HUD's frame (visual-hud §2.1): sizes in u (the kit frame scale), positions measured from the real screen edges
function zaHU() { const u = zaFrame().u; return { u, L: x => x * u, R: x => VW - x * u, T: y => y * u, B: y => VH - y * u }; }
// HUD text over live 3D: a thin shade outline (0.09 em, 0.05 em low, so it reads as a soft drop shadow), then the fill. The one text
// stroke VISUAL-PLAN §1.3 allows; the old 4-5 px black outlines go as each HUD part moves onto it
// H.P1 (perf P15): the outline and fill are baked once per (string, size to 0.5 px, colour, face, DPR) into a strip at device pixels and
// drawn as an image (an LRU of 320); the HUD's labels, names and numbers change rarely, so a frame draws images, not text
const _zaHT = new Map();
function zaHudText(s, x, y, px, col = '#fff', align = 'left', face = 'B') {
  s = String(s); if (!s) return;
  const q = Math.round(px * 2) / 2, dpr = (typeof DPR === 'number' && DPR) || 1, key = s + '\u0001' + q + '\u0001' + col + '\u0001' + face + '\u0001' + dpr + '\u0001' + ZA.fontGen;
  let c = _zaHT.get(key);
  if (c) { _zaHT.delete(key); _zaHT.set(key, c); }
  else {
    const f = face === 'D' ? ZA.fD(q) : face === 'R' ? ZA.fBR(q) : ZA.fB(q), pad = Math.ceil(q * 0.2) + 2, tw = zaW(s, f);
    c = document.createElement('canvas'); c.w = Math.ceil(tw + pad * 2); c.h = Math.ceil(q * 1.5) + 4; c.pad = pad; c.tw = tw; c.zaText = true;   // zaText: ?hudqa's bare pass leaves it out
    c.width = Math.ceil(c.w * dpr); c.height = Math.ceil(c.h * dpr);
    const g = c.getContext('2d'); g.scale(dpr, dpr); g.font = f; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = Math.max(1.5, q * 0.09); g.strokeStyle = ZA.shade; g.strokeText(s, pad, c.h / 2 + q * 0.05);
    g.fillStyle = col; g.fillText(s, pad, c.h / 2);
    if (_zaHT.size >= 320) _zaHT.delete(_zaHT.keys().next().value);
    _zaHT.set(key, c);
  }
  const k = px / q, w = c.w * k, h = c.h * k, x0 = align === 'left' ? x - c.pad * k : align === 'right' ? x - (c.pad + c.tw) * k : x - (c.pad + c.tw / 2) * k;
  ctx.drawImage(c, x0, y - h / 2, w, h);
}
// a move type's colour as Z-A's palette shows it, pulled 22% toward navy. VISUAL-PLAN: wants K1.1 (zaTypeDeep), used once it exists
const _zaDeepH = {};
function zaHudDeep(t) {
  if (!t) return null;
  if (typeof zaTypeDeep === 'function') return zaTypeDeep(t);
  const c = TYPE_COLOR[t[0].toUpperCase() + t.slice(1).toLowerCase()]; if (!c) return null;
  return _zaDeepH[c] ??= 'rgb(' + [1, 3, 5].map((i, k) => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.78 + [24, 32, 52][k] * 0.22)).join(',') + ')';
}

// text widths, measured once per string at 100 px and scaled (widths are linear in the size): the HUD lays its names, move names and
// numbers out every frame (H0-13). A web font that finishes loading clears them, so a fallback face's widths don't stick
const _zaTWC = new Map();
function zaTW(s, px, face = ZA.fB) {
  const key = (face === ZA.fB ? 'B' : face === ZA.fBR ? 'R' : 'D') + s; let w = _zaTWC.get(key);
  if (w === undefined) {
    if (_zaTWC.size > 500) _zaTWC.clear();
    ctx.save(); ctx.font = face(100); ctx.letterSpacing = '0px'; w = ctx.measureText(s).width / 100; ctx.restore(); _zaTWC.set(key, w);
  }
  return w * px;
}
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => _zaTWC.clear());
// boxes { x, y, w, h }: whether two overlap; a grown to take in another (returns a)
const zaHit = (a, b) => !!a && !!b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function zaBoxAdd(a, x, y, w, h) { const x1 = Math.max(a.x + a.w, x + w), y1 = Math.max(a.y + a.h, y + h); a.x = Math.min(a.x, x); a.y = Math.min(a.y, y); a.w = x1 - a.x; a.h = y1 - a.y; return a; }

// The HUD's clocks and the per-fight state of everything below. Followers use 1 - exp(-dt / tau) on the measured frame time (§1.7).
// lnow is the log's clock (ms): it runs with the HUD's but stands still while the fight is paused or a Pokemon is being chosen, so a
// pause neither runs the log's rows and stamps out nor makes a word it has already logged look new on the way back (H0-05)
const ZH = { b: null, mi: 0, last: 0, dt: 0, lnow: 1e4, fieldB: 0, chose: false, na: [null, null], logBox: null, lb: { x: 0, y: 0, w: 0, h: 0 },
  panel: false, chK: 1, clK: 0, clF: 0.5, clT: null, ctlK: 0, goAt: NaN, fights: 0, lockSeen: false };
const ZLOG = { rows: [], queue: [], inT: 0, seen: new Map(), num: new Map(), callMon: new Map(), stamps: [], jn: 0, se: [null, null], wx: null, tx: null, yb: null, blockT: 0,
  snap: [0, 1].map(() => ({ mon: null, st: {}, status: '', conf: false })) };
function zaHudTick(now, live) {
  ZH.dt = Math.min(0.1, Math.max(0, (now - (ZH.last || now)) / 1000)); ZH.last = now;
  if (live) ZH.lnow += ZH.dt * 1000;
  if (ZH.b !== B) {   // a new fight (a restart, a rematch, the next online match): nothing carries over
    ZH.b = B; ZH.chose = false; ZH.na[0] = ZH.na[1] = null; ZH.logBox = null; zaLogClear();
    ZH.chK = 1; ZH.clK = 0; ZH.clT = null; ZH.ctlK = 0; ZH.goAt = NaN; ZH.lockSeen = false; ZH.fights = Math.max(0, Number(STORE.get('fights', 0)) || 0);
    ZLOG.seen.clear(); ZLOG.num.clear(); ZLOG.callMon.clear(); ZLOG.stamps.length = 0; ZLOG.jn = 0; ZLOG.se = [null, null]; ZLOG.wx = ZLOG.tx = null; ZLOG.blockT = 0;
    for (const s of ZLOG.snap) s.mon = null;
  }
  ZLOG.num.forEach((v, k) => { if (now - v.seen > 1000) ZLOG.num.delete(k); });
}
function zaLogClear() { ZLOG.rows.length = 0; ZLOG.queue.length = 0; ZLOG.yb = null; }
// paused or choosing: the juice log is consumed without logging, so nothing stale lands when the fight goes on
function zaLogSkip() { if (B.jx) for (const j of B.jx) if (j.n > ZLOG.jn) ZLOG.jn = j.n; }

// ---- whose float: the fighter the sim spawned it over (battle.js floatText: within a few px of its x, 30-152 px above its feet),
// decided at first sight and kept, so a fighter walking off doesn't take it along. Off both (a guest's late snapshot): the nearer one.
// (Stat and status words ask zaWordSide first: two fighters together put them over both)
function zaFloatSide(f) {
  let s = -1, bd = Infinity;
  B.sides.forEach((sd, i) => {
    const e = sd.ent; if (!e) return; const dx = Math.abs(f.x - e.x), dy = e.y - f.y;
    if (dx <= 40 && dy >= 10 && dy <= 190) { const d = dx + Math.abs(dy - 70) * 0.3; if (d < bd) { bd = d; s = i; } }
  });
  if (s < 0) { bd = 260; B.sides.forEach((sd, i) => { const e = sd.ent; if (!e) return; const d = Math.hypot(f.x - e.x, (f.y - e.y + 80) * 0.6); if (d < bd) { bd = d; s = i; } }); }
  return s;
}

// ---- numbers, anchored (visual-hud §4c.8; colours VISUAL-PLAN §1.2 / ZA.dmg). Kind by the sim's colour: crit #ffef5a, super effective
// #ff7a59, not very effective #bbb, else normal; "+N" heals; "-N" chip damage (poison #d38cff, burn #ffa860, other)
const ZA_NUM = { normal: 26, superEff: 32, crit: 34, weak: 22, heal: 20, poison: 20, burn: 20, other: 20 };   // px at K = 1
function zaNumKind(f) {
  const c = String(f.color || '').toLowerCase(), s = f.s;
  if (s[0] === '+') return 'heal';
  if (s[0] === '-') return c === '#d38cff' ? 'poison' : c === '#ffa860' ? 'burn' : 'other';
  return c === '#ffef5a' ? 'crit' : c === '#ff7a59' ? 'superEff' : c === '#bbb' ? 'weak' : 'normal';
}
// Once a frame: each number float gets its state (whose, which Pokemon, merges) and goes on its side's list. A float keeps its state
// for life, a merge included; a switch takes the last Pokemon's numbers off the bar with it
const _zaNumL = [[], []], _zaByT = (a, b) => a.f.t - b.f.t;
function zaNumScan(now) {
  const N = ZLOG.num, L0 = _zaNumL[0], L1 = _zaNumL[1], m0 = B.sides[0] && activeMon(B.sides[0]), m1 = B.sides[1] && activeMon(B.sides[1]);
  L0.length = L1.length = 0;
  for (const f of B.floats) {
    if (!/^[+-]?\d+$/.test(f.s)) continue;
    const key = Math.round(f.x) + '|' + Math.round(f.y); let st = N.get(key);
    // np: whether it may pop (an L2 on the attention ladder: inside the KO beat or another L4 it shows without the pop)
    if (!st) { const s0 = zaFloatSide(f); N.set(key, st = { si: s0, mon: B.sides[s0] ? activeMon(B.sides[s0]) : null, s: f.s, merge: false, seen: now, f, ds: null, txt: '', np: zaAttn(2, s0, 'number') }); }
    else if (st.s !== f.s) { st.s = f.s; st.merge = true; st.np = zaAttn(2, st.si, 'number merge'); }
    st.seen = now; st.f = f;
    if (st.si === 0 && st.mon === m0) L0.push(st); else if (st.si === 1 && st.mon === m1) L1.push(st);
  }
}
// Side si's numbers this frame, laid out: left-aligned 10K past xr (the bar's end), on cy (its centre line); or right-aligned 10K before
// xl (its start) near the right edge, or where they would land on the log (xl null: never). The 2 newest; the older sits 26K up at 70%,
// there at once (it doesn't slide under the new one's pop, H0-06). low: a name sits over the bar's end (always at the foe's tag; at your
// card when your name runs on past the bar), so they hold still on the line and the older one sits 26K down instead. The side and the
// motion are fixed when the first number shows and kept while any shows, so nothing hops when the log comes or goes. Returns the plan
// (box: what it covers), or null; zaNumDraw draws it
const _zaNP = [0, 1].map(() => ({ it: [{}, {}], n: 0, box: { x: 0, y: 0, w: 0, h: 0 } }));
function zaNumPlan(si, xr, xl, cy, K, low) {
  const L = _zaNumL[si]; if (!L.length) { ZH.na[si] = null; return null; }
  if (L.length > 1) L.sort(_zaByT);   // newest first
  const P = _zaNP[si], u = zaFrame().u, mine = si === ZH.mi, n = Math.min(2, L.length);
  let wMax = 0, pxMax = 0;
  for (let i = 0; i < n; i++) {
    const st = L[i], f = st.f, o = P.it[i], kind = zaNumKind(f), px = ZA_NUM[kind] * K;
    if (st.ds !== f.s) { st.ds = f.s; st.txt = f.s.replace('-', '\u2212'); if (mine && /^\d/.test(st.txt)) st.txt = '\u2212' + st.txt; }   // at your card a hit reads as the change to your HP
    o.st = st; o.f = f; o.kind = kind; o.px = px; o.w = zaTW(st.txt, px);
    wMax = Math.max(wMax, o.w); pxMax = Math.max(pxMax, px);
  }
  const edge = xl != null && xr + 10 * K + wMax * 1.35 > VW - 60 * u, hh = pxMax * 0.5, bw = wMax * 1.35;   // hh: half a digit's height at the pop's peak
  let A = ZH.na[si];
  if (!A) {
    const lb = ZH.logBox, x0 = xr + 10 * K, y0 = cy - (low ? 0 : 42 * K) - hh, y1 = cy + (low ? 26 * K : 0) + hh, g = 8 * u;
    A = ZH.na[si] = { flip: edge || (xl != null && !!lb && x0 + bw > lb.x - g && x0 < lb.x + lb.w && y0 < lb.y + lb.h + g && y1 > lb.y - g), low };
  } else if (edge) A.flip = true;
  P.n = n; P.si = si; P.K = K; P.cy = cy; P.u = u; P.low = A.low; P.flip = A.flip; P.ax = A.flip ? xl - 10 * K : xr + 10 * K;
  const up = A.low ? 0 : 16 * K + (n > 1 ? 26 * K : 0), dn = A.low && n > 1 ? 26 * K : 0, b = P.box;
  b.x = A.flip ? P.ax - bw : P.ax; b.w = bw; b.y = cy - up - hh; b.h = up + dn + 2 * hh;
  return P;
}
// Pop 1.35 -> 1 in 120 ms (a merge, laser ticks adding up: 1.15 -> 1 in 90 ms), rise 16K over 0.8 s (not when low, nor under reduced
// motion), fade from 0.54 s; a crit tilts -8 deg and draws white for its first two frames
function zaNumDraw(P) {
  if (!P) return;
  const calm = ZA.calm, K = P.K, al = P.flip ? 'right' : 'left';
  for (let i = 0; i < P.n; i++) {
    const o = P.it[i], t = o.f.t, kind = o.kind, px = o.px;
    const pop = calm || !o.st.np ? 1 : o.st.merge ? 1 + 0.15 * (1 - ZA.ease(t / 0.09)) : 1 + 0.35 * (1 - ZA.ease(t / 0.12));
    const a = (i ? 0.7 : 1) * (1 - ZA.c01((t - 0.54) / 0.36)) * (calm ? ZA.c01(t / 0.12) : 1);
    if (a <= 0.004) continue;
    const y = P.cy + (P.low ? i : -i) * 26 * K - (calm || P.low ? 0 : 16 * K * ZA.ease(t / 0.8)), col = kind === 'crit' && t < 0.034 ? '#fff' : ZA.dmg[kind];
    ctx.save(); ctx.globalAlpha *= a; ctx.translate(P.ax, y);
    if (kind === 'crit' && !calm) ctx.rotate(-8 * Math.PI / 180);
    if (pop !== 1) ctx.scale(pop, pop);
    zaHudText(o.st.txt, 0, 0, px, col, al);
    const tc = kind === 'superEff' && zaHudDeep(ZLOG.se[P.si]);   // a super-effective hit is underlined in its move's type colour
    if (tc) { ctx.fillStyle = tc; ctx.fillRect(P.flip ? -o.w : 0, px * 0.5, o.w, Math.max(1.5, 2 * P.u)); }
    if (ZA.cvd && (kind === 'superEff' || kind === 'crit' || kind === 'weak')) zaNumMark(kind, P.flip ? -o.w - px * 0.45 : o.w + px * 0.45, px, col);
    ctx.restore();
  }
}
// Colour assist (28 §7): a number's kind by shape as well as colour, just past it: ▲▲ super effective, ✦ a critical hit, ▼ not very effective
function zaNumMark(kind, x, px, col) {
  const s = px * 0.3; ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = ZA.shade; ctx.lineWidth = Math.max(1, px * 0.06); ctx.lineJoin = 'round';
  const tri = (cx, cy, up) => { ctx.beginPath(); ctx.moveTo(cx - s, cy + (up ? s * 0.6 : -s * 0.6)); ctx.lineTo(cx + s, cy + (up ? s * 0.6 : -s * 0.6)); ctx.lineTo(cx, cy + (up ? -s * 0.8 : s * 0.8)); ctx.closePath(); ctx.stroke(); ctx.fill(); };
  if (kind === 'superEff') { tri(x, -s * 0.75, true); tri(x, s * 0.75, true); }
  else if (kind === 'weak') tri(x, 0, false);
  else { ctx.beginPath(); for (let k = 0; k < 8; k++) { const r = k % 2 ? s * 0.42 : s * 1.15, a = k * Math.PI / 4 - Math.PI / 2; ctx.lineTo(x + Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.stroke(); ctx.fill(); }
  ctx.restore();
}
// the title's demo bout (no HUD): numbers only, small, at the heads; no words over the attract (VISUAL-PLAN §4.2 Title)
function zaDemoFloats() {
  const u = zaFrame().u;
  for (const f of B.floats) {
    if (!/^[+-]?\d+$/.test(f.s)) continue;
    const p = worldToScreen(f.x, f.y); if (p.x < -900) continue;
    const kind = zaNumKind(f), Z = clamp(p.k || 1, 0.7, 1.2) * u, a = 1 - ZA.c01((f.t - 0.54) / 0.36);
    if (a <= 0.004) continue;
    ctx.save(); ctx.globalAlpha *= a;
    zaHudText(f.s.replace('-', '\u2212'), p.x, p.y - (ZA.calm ? 0 : 30 * Z * ZA.ease(f.t / 0.8)), ZA_NUM[kind] * 0.85 * Z, ZA.dmg[kind], 'center');
    ctx.restore();
  }
}

// ---- the battle log (visual-hud §4c.9, §2.6; za_battles.jpg): words leave the fighters for the right edge. A row is a side-colour
// block holding the subject's portrait (a glyph for the field) and a dark strip that runs off the screen's edge, with the line in the
// sentence face. At most 3 rows (2 on a phone), newest at the bottom; each lives 3 s (2.4 s on a phone); the same line again within 1 s
// keeps its row up instead of adding one. "X used Y!" is not logged: the banner says it (§5 O25)
const ZA_STAT_LONG = { ATK: 'Attack', DEF: 'Defense', SPA: 'Sp. Atk', SPD: 'Sp. Def', SPE: 'Speed', ACC: 'accuracy', EVA: 'evasiveness' };
const ZA_LOG_WORDS = [   // the sim's float words (battle.js floatText) as sentences about n, the Pokemon they appeared over
  [/^(No effect|Immune|Floating!)$/, n => `It doesn't affect ${n}...`],
  [/^(BRN|PAR|PSN|TOX|SLP|FRZ)$/, (n, m) => ({ BRN: `${n} was burned!`, PAR: `${n} is paralyzed!`, PSN: `${n} was poisoned!`, TOX: `${n} was badly poisoned!`, SLP: `${n} fell asleep!`, FRZ: `${n} was frozen solid!` })[m[1]]],
  [/^Confused$/, n => `${n} became confused!`], [/^Seeded$/, n => `${n} was seeded!`], [/^Taunted$/, n => `${n} fell for the taunt!`],
  [/^Drowsy\.\.\.$/, n => `${n} grew drowsy!`], [/^Protected!$/, n => `${n} protected itself!`], [/^Hung on!$/, n => `${n} hung on!`],
  [/^Endured!$/, n => `${n} endured the hit!`], [/^Flinched$/, n => `${n} flinched!`], [/^Interrupted$/, n => `${n} was interrupted!`],
  [/^Woke up!$/, n => `${n} woke up!`], [/^Thawed$/, n => `${n} thawed out!`], [/^Balloon popped!$/, n => `${n}'s Air Balloon popped!`],
  [/^Knocked off (.+)$/, (n, m) => `${n} lost its ${m[1]}!`], [/^Traced (.+)$/, (n, m) => `${n} traced ${m[1]}!`],
  [/^Lum Berry!$/, n => `${n}'s Lum Berry cured it!`], [/^Shed Skin!$/, n => `${n} shed its skin!`], [/^Slept & healed!$/, n => `${n} slept and became healthy!`],
  [/^Tailwind up!$/, n => `A tailwind blows behind ${n}!`], [/^Safeguard up!$/, n => `${n}'s side is cloaked in a veil!`], [/^Mist up!$/, n => `${n}'s side is shrouded in mist!`],
  [/^(.+) up!$/, (n, m) => `${m[1]} now shields ${n}'s side!`], [/^Dragged out!$/, n => `${n} was dragged out!`], [/^Blown away!$/, n => `${n} was blown away!`],
  [/^ATK maxed!$/, n => `${n} maxed out its Attack!`], [/^Unaffected$/, n => `${n} is unaffected!`], [/^Bounced!$/, n => `${n} bounced the move back!`],
  [/^Absorbed spikes$/, n => `${n} absorbed the Toxic Spikes!`], [/^Needs snow$/, () => 'But it failed! Aurora Veil needs snow.'],
  // without G1's juice log these three come from their floats too
  [/^Super effective!$/, n => `It's super effective on ${n}!`], [/^Not very effective$/, n => `It's not very effective on ${n}.`], [/^Critical!$/, n => `A critical hit on ${n}!`],
];
const ZA_TERRAIN_LINE = { Electric: 'An electric current runs across the field!', Grassy: 'Grass grew to cover the field!', Psychic: 'The field got weird!', Misty: 'Mist swirled around the field!' };
// field rows carry a glyph. VISUAL-PLAN: wants K1 (ph-sun, ph-cloud-rain, ph-wind, ph-snowflake in build-icons.mjs); until they ship the
// matching type glyphs stand in
const zaFieldGlyph = s => /^Electric/.test(s) ? 'type-electric' : /^Grassy/.test(s) ? 'type-grass' : /^Psychic/.test(s) ? 'type-psychic' : /^Misty/.test(s) ? 'type-fairy'
  : /\bsun/i.test(s) ? 'type-fire' : /\brain\b/i.test(s) ? 'type-water' : /\bsand/i.test(s) ? 'type-rock' : /\bsnow/i.test(s) ? 'type-ice' : /hazard/i.test(s) ? 'type-rock' : null;
let _zaCalls = null, _zaAbil = null;
const zaIsMoveCall = s => (_zaCalls ||= new Set(Object.values(DEX.moves || {}).map(mv => mv && mv.name + '!'))).has(s);
const zaIsAbility = s => (_zaAbil ||= new Set(Object.values(DEX.abilities || {}).map(a => a && a.name).filter(Boolean))).has(s);
const zaLogName = s => zaName({ name: s });   // "Charizard-Mega-X" -> "Mega Charizard X"

// Lines queue and come in one at a time, 140 ms apart, as a game's message log does: a hit that is critical, super effective and drops
// a stat writes three lines in one frame, and three rows swapping at once is a flicker, not a log
function zaLogPush(kind, text, mon, glyph, now) {
  text = zaPk(text);
  // the same line again within 1 s of its last time (laser ticks, multi-hits, a status that keeps failing) keeps that row up 3 s more
  // where it is; any later it is news again, and gets a new row at the bottom like any other line (PLAN H.P0)
  for (const r of ZLOG.queue) if (r.text === text && r.kind === kind) { r.life = r.hit = now; return; }
  for (const r of ZLOG.rows) if (r.text === text && r.kind === kind && !r.out && now - r.hit < 1000) { r.life = r.hit = now; return; }
  const base = mon && mon.sp && mon.sp.baseSpecies && DEX.species[toId(mon.sp.baseSpecies)];   // a Mega has no 2D portrait of its own: its base's
  ZLOG.queue.push({ kind, text, spr: mon ? spriteKey(mon) : null, spr2: base ? base.sprite : null, glyph, t0: 0, life: now, hit: now, y: null, out: 0, fast: false, k: 1, lk: '', lay: null });
  if (ZLOG.queue.length > 3) ZLOG.queue.shift();   // a burst longer than the log: only its last 3 lines would ever show
}
function zaLogFeed(now) {
  if (!ZLOG.queue.length || now - ZLOG.inT < 140) return;
  const r = ZLOG.queue.shift(), cap = zaC() ? 2 : 3;
  let n = 0; for (const q of ZLOG.rows) if (!q.out) n++;
  for (const q of ZLOG.rows) { if (n < cap) break; if (!q.out) { q.out = now; q.fast = true; q.up = true; n--; } }   // the oldest makes room: up and out in 120 ms
  r.t0 = r.hit = now; r.life = Math.max(r.life, now); ZLOG.rows.push(r); ZLOG.inT = now;
}
// A stat or status word goes to the fighter whose stage, status or confusion changed that way since the last scan (ZLOG.snap), when
// that is exactly one of them (else -1, and where it spawned decides). Two fighters together (a dash, a melee pass) put the word over
// both, and the sim has pushed them apart again by the time it is read, so where it spawned can name the wrong one (H0-12)
const ZA_STAT_KEY = { ATK: 'atk', DEF: 'def', SPA: 'spa', SPD: 'spd', SPE: 'spe', ACC: 'accuracy', EVA: 'evasion' }, ZA_STAT_KEYS = Object.values(ZA_STAT_KEY);
function zaWordSide(f) {
  const st = /^(ATK|DEF|SPA|SPD|SPE|ACC|EVA)([+-])\d$/.exec(f.s), ss = /^(BRN|PAR|PSN|TOX|SLP|FRZ)$/.test(f.s) ? f.s.toLowerCase() : '', cf = f.s === 'Confused';
  if (!st && !ss && !cf) return -1;
  let s = -1, n = 0;
  for (let i = 0; i < 2; i++) {
    const sd = B.sides[i], m = sd && activeMon(sd), S = ZLOG.snap[i]; if (!m || S.mon !== m) continue;
    const d = st ? (m.stages[ZA_STAT_KEY[st[1]]] | 0) - S.st[ZA_STAT_KEY[st[1]]] : 0;
    if (st ? (st[2] === '+' ? d > 0 : d < 0) : ss ? m.status === ss && S.status !== ss : (m.vol && m.vol.confused) > 0 && !S.conf) { s = i; n++; }
  }
  return n === 1 ? s : -1;
}
function zaSnapTake() {
  for (let i = 0; i < 2; i++) {
    const sd = B.sides[i], m = sd && activeMon(sd), S = ZLOG.snap[i]; S.mon = m || null; if (!m) continue;
    for (const k of ZA_STAT_KEYS) S.st[k] = m.stages[k] | 0;
    S.status = m.status || ''; S.conf = (m.vol && m.vol.confused) > 0;
  }
}
const _zaStat = new Map();
function zaLogScan(mi0, now) {
  const L = ZLOG, kindOf = si => si < 0 ? 'sys' : si === mi0 ? 'you' : 'foe', jx = typeof juice === 'function';
  L.seen.forEach((v, k) => { if (now - v.t > 2500) L.seen.delete(k); });   // now: the log's clock, which a pause stops
  while (L.stamps.length && now - L.stamps[0].t0 >= 800) L.stamps.shift();
  // hits, dodges and clashes from G1's juice log, which names the sides: "It's super effective on Lapras!" is never on the wrong one
  if (jx && B.jx) for (const j of B.jx) {
    if (!(j.n > L.jn)) continue; L.jn = j.n;
    if (j.k === 'hit') {
      const sd = B.sides[j.to], mon = sd && activeMon(sd), n = mon ? zaName(mon.sp) : 'it', kd = kindOf(j.to);
      if (j.crit) zaLogPush(kd, `A critical hit on ${n}!`, mon, null, now);
      if (j.eff > 1) { zaLogPush(kd, `It's super effective on ${n}!`, mon, null, now); L.se[j.to] = j.type; }
      else if (j.eff > 0 && j.eff < 1) zaLogPush(kd, `It's not very effective on ${n}.`, mon, null, now);
    } else if (j.k === 'dodge') L.stamps.push({ side: j.side, s: typeof j.age === 'number' && j.age < 0.12 ? 'DODGE!' : 'Dodged', t0: now });   // game-feel 4.13: a perfect dodge (the hit came in its first 0.12 s)
    else if (j.k === 'clash') L.stamps.push({ side: mi0, s: 'Clash!', t0: now });   // the word stays a stamp at yours (PLAN C12); zaClashMeter draws the tug
  }
  // fresh word floats (under 0.35 s: not a guest's late join or what was up before a pause). One per float; a float the sim re-ups
  // (its age goes back) counts again, which keeps its row up. Stat changes of one Pokemon in one frame share a row
  const stat = _zaStat; stat.clear();
  for (const f of B.floats) {
    if (/^[+-]?\d+$/.test(f.s) || f.t > 0.35) continue;
    if (jx && /^(Super effective!|Not very effective|Critical!|Dodged!|CLASH!)$/.test(f.s)) continue;   // from B.jx above
    const key = f.s + '|' + Math.round(f.x) + '|' + Math.round(f.y), was = L.seen.get(key);
    if (was) { const again = f.t + 0.05 < was.ft; was.ft = f.t; if (!again) continue; was.t = now; }
    let si = was ? was.si : zaWordSide(f);
    if (!was) { if (si < 0) si = zaFloatSide(f); L.seen.set(key, { t: now, ft: f.t, si }); }
    if (f.s === 'Dodged!' || f.s === 'CLASH!') { L.stamps.push({ side: f.s === 'CLASH!' || si < 0 ? mi0 : si, s: f.s === 'CLASH!' ? 'Clash!' : 'Dodged', t0: now }); continue; }
    if (f.s === 'Doused!') { zaLogPush('sys', 'The flames were doused!', null, 'type-water', now); continue; }   // over a fire trap, not a fighter
    const sd = B.sides[si], mon = sd && activeMon(sd), n = mon ? zaName(mon.sp) : 'It', st = /^(ATK|DEF|SPA|SPD|SPE|ACC|EVA)([+-])(\d)$/.exec(f.s);
    if (st && mon) {
      const k = si + '|' + st[2] + st[3]; let g = stat.get(k);
      if (!g) stat.set(k, g = { si, mon, n, up: st[2] === '+', d: +st[3], list: [] });
      if (!g.list.includes(ZA_STAT_LONG[st[1]])) g.list.push(ZA_STAT_LONG[st[1]]);
      continue;
    }
    const rule = ZA_LOG_WORDS.find(([re]) => re.test(f.s));
    zaLogPush(kindOf(si), rule ? rule[1](n, rule[0].exec(f.s)) : mon && zaIsAbility(f.s) ? `${n}'s ${f.s} blocked the move!` : f.s, mon, null, now);
  }
  for (const g of stat.values()) {   // "Lapras's Attack rose!", "Lapras's Attack and Speed rose sharply!", 3 or more: "stats"
    const what = g.list.length > 2 ? 'stats' : g.list.join(' and '), verb = g.up ? (g.d >= 3 ? 'rose drastically' : g.d === 2 ? 'rose sharply' : 'rose') : (g.d >= 3 ? 'severely fell' : g.d === 2 ? 'harshly fell' : 'fell');
    zaLogPush(kindOf(g.si), `${g.n}'s ${what} ${verb}!`, g.mon, null, now);
  }
  // callouts that aren't move calls: send-outs, faints, Mega Evolution, Transform, and the field (weather, terrain), which used to
  // print as stroked text at the top centre. The foe's "Go! X!" reads "Red sent out X!"
  for (const c of B.callouts) {
    if (c.t > 0.35) continue;
    const key = 'c|' + c.side + '|' + c.s, was = L.seen.get(key);
    if (was) { const again = c.t + 0.05 < was.ft; was.ft = c.t; if (!again) continue; was.t = now; } else L.seen.set(key, { t: now, ft: c.t });
    if (c.side >= 0 && zaIsMoveCall(c.s)) { L.callMon.set(c.side + '|' + c.s, activeMon(B.sides[c.side])); continue; }   // its side's banner (zaCallBanner), kept with its caller
    let text = c.s, g;
    if (c.side < 0) {
      let glyph = zaFieldGlyph(c.s);
      if ((g = /^(Electric|Grassy|Psychic|Misty) Terrain!$/.exec(c.s))) { text = ZA_TERRAIN_LINE[g[1]]; L.tx = glyph; }
      else if (/^The weather cleared/.test(c.s)) glyph = L.wx;
      else if (/^The terrain faded/.test(c.s)) glyph = L.tx;
      else if (glyph && !/hazard/i.test(c.s)) L.wx = glyph;
      zaLogPush('sys', text, null, glyph || 'ph-star', now);
      continue;
    }
    const sd = B.sides[c.side], mine = c.side === mi0, mon = sd && activeMon(sd);
    if ((g = /^Go! (.+)!$/.exec(c.s))) text = mine ? `Go! ${zaLogName(g[1])}!` : `${(sd && sd.name) || 'Your opponent'} sent out ${zaLogName(g[1])}!`;
    else if ((g = /^(.+) fainted!$/.exec(c.s))) text = `${zaLogName(g[1])} fainted!`;
    else if ((g = /^(.+) Mega(-[XY])? Evolved!$/.exec(c.s))) text = `${zaLogName(g[1])} Mega Evolved!`;
    else if ((g = /^(.+) transformed into (.+)!$/.exec(c.s))) text = `${zaLogName(g[1])} transformed into ${zaLogName(g[2])}!`;
    zaLogPush(mine ? 'you' : 'foe', text, mon, null, now);
  }
  zaSnapTake();
}
// the rows: one column at the right edge, as za_battles.jpg's: every row the same width (456u, about 30% of the screen as in the ref,
// never into the centre box at VW/2 + 260u), pitch 56u, 48u tall (phone: 34 px rows under the field tags). The block's side colour tints
// the strip and fades out over 180u, so block and line read as one row. A row enters from 48u right in 200 ms, the ones above slide up
// (tau 60 ms; under reduced motion they move without sliding, §1.7); a row that runs out fades 24u right in 220 ms where it is, and one
// a 4th pushes out rises with the rows below in 120 ms.
// Where (H0-01): the bottom row's foot sits at home, 456u (a phone's: two rows under the field tags), unless one of this frame's boxes
// (A, the foe's block with its banner slot; Bx, your banner; Cx, the aim prompt) crosses the column there. Then the stack goes just
// clear of it (8u): above if every row still fits under the timer and field tags (140u), or below if they fit over the palette's labels
// (590u), whichever is nearer. It stays put while that spot is clear, so banners and numbers coming and going don't bounce it, and goes
// home once home has been clear for 400 ms. Only if no spot holds every row do the newest go in the tallest free band of the column and
// the older ones a box crosses fade out (tau 80 ms), coming back once it has moved on
const _zaLogTint = new Map(), _zaLogX = [];
function zaLogFits(yb, sh, lo, hi, g, X) {
  if (yb - sh < lo - 0.5 || yb > hi + 0.5) return false;
  for (const b of X) if (b.y < yb + g && b.y + b.h > yb - sh - g) return false;
  return true;
}
function zaLogDraw(now, A, Bx, Cx) {
  const H = zaHU(), C = zaC(), u = H.u, calm = ZA.calm;
  const rh = C ? 34 : 48 * u, pitch = C ? 40 : 56 * u, fs = C ? 13 : 19 * u, ins = C ? 8 : 14 * u, pad = C ? 14 : 32 * u, gl = C ? 20 : 26 * u, life = C ? 2400 : 3000;
  const w = C ? Math.min(330, VW * 0.46) : Math.min(456 * u, Math.max(380 * u, VW / 2 - 260 * u)), dIn = C ? 24 : 48 * u, dOut = C ? 12 : 24 * u, tw = C ? 120 : 180 * u;
  zaLogFeed(now);
  let drop = false, n = 0;
  for (const r of ZLOG.rows) { if (!r.out && now - r.life > life) r.out = now; if (!r.out) n++; else if (now - r.out >= (r.fast ? 120 : 220)) drop = true; }
  if (drop) ZLOG.rows = ZLOG.rows.filter(r => !r.out || now - r.out < (r.fast ? 120 : 220));
  if (!ZLOG.rows.length) { ZLOG.yb = null; ZH.logBox = null; return; }
  // where the stack goes
  const sh = rh + Math.max(0, n - 1) * pitch, x0 = VW - w, g = C ? 6 : 8 * u, X = _zaLogX;
  X.length = 0; if (A && A.x + A.w > x0 - g) X.push(A); if (Bx && Bx.x + Bx.w > x0 - g) X.push(Bx); if (Cx && Cx.x + Cx.w > x0 - g) X.push(Cx);
  // home and the lowest foot also hold from the bottom (408u, 274u: the palette's labels are bottom-anchored), so a larger HUD size
  // lifts the stack with the palette instead of sliding it onto it; at 100% the two agree on every 16:9-or-wider window
  const lo = C ? Math.max(70, (ZH.fieldB || 0) + 8) : H.T(140), hi = C ? VH - 132 * clamp(VH / 360, 1, 1.4) : Math.min(H.T(590), H.B(274)), home = C ? lo + rh + pitch : Math.min(H.T(456), H.B(408));
  let yb = ZLOG.yb ?? home, stuck = false;
  const homeOk = zaLogFits(home, sh, lo, hi, g, X);
  if (!homeOk) ZLOG.blockT = now;
  if (homeOk) { if (yb !== home && (now - ZLOG.blockT >= 400 || !zaLogFits(yb, sh, lo, hi, g, X))) yb = home; }
  else if (!zaLogFits(yb, sh, lo, hi, g, X)) {
    let best = null;
    for (const b of X) for (let j = 0; j < 2; j++) {
      const c = j ? b.y + b.h + g + sh : b.y - g;
      if (zaLogFits(c, sh, lo, hi, g, X) && (best === null || Math.abs(c - yb) < Math.abs(best - yb))) best = c;
    }
    if (best !== null) yb = best;
    else {   // nowhere whole: the newest rows go in the free band of the column that holds the most (the nearer home if two tie), as
      // near home as they can be in it, and the older ones that cross a box fade out
      stuck = true;
      const ys = X.map(b => [b.y - g, b.y + b.h + g]).sort((p, q) => p[0] - q[0]);
      let bb = null, bc = 0, top = lo;
      const band = y0 => {
        const t = Math.min(y0, hi), c = t - top >= rh ? Math.min(n, 1 + Math.floor((t - top - rh) / pitch)) : 0, at = clamp(home, top + rh + (c - 1) * pitch, t);
        if (c > bc || (c && c === bc && Math.abs(at - home) < Math.abs(bb - home))) { bc = c; bb = at; }
      };
      for (const [y0, y1] of ys) { band(y0); top = Math.max(top, y1); }
      band(hi);
      if (bc) yb = bb;
    }
  }
  ZLOG.yb = yb;
  if (n) { const b = ZH.lb; b.x = x0; b.y = yb - sh; b.w = w; b.h = sh; ZH.logBox = b; } else ZH.logBox = null;   // where the numbers look (next frame)
  ctx.save(); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  let slot = 0, below = null;
  for (let i = ZLOG.rows.length - 1; i >= 0; i--) {   // live rows take the slots from the bottom up; a leaving row fades where it is
    const r = ZLOG.rows[i];
    let hit = false;
    if (!r.out) {
      const ty = yb - rh - slot++ * pitch;
      // stuck: a row whose slot is off the column's band or under a box fades out; one only passing a box on its way stays lit
      if (stuck) { hit = ty < lo - 0.5 || ty + rh > hi + 0.5; for (const b of X) if (x0 < b.x + b.w && ty < b.y + b.h && b.y < ty + rh) hit = true; }
      if (r.y == null && !calm) { let up = null; for (let j = i - 1; j >= 0 && up === null; j--) if (!ZLOG.rows[j].out && ZLOG.rows[j].y != null) up = ZLOG.rows[j].y; if (up !== null) r.y = up + pitch; }   // a new row joins under the rows as they stand, and moves with them
      r.y = ZA.fol(r.y, ty, 0.06, ZH.dt);   // settles on its slot (C1)
      if (below !== null) r.y = Math.min(r.y, below - pitch);   // never closer than a pitch to the row under it, whatever is moving
      below = r.y;
    }
    else if (r.up && r.y != null) { r.y0 ??= r.y; r.y = r.y0 - (calm ? 0 : pitch * ZA.ease((now - r.out) / 120)); }   // pushed out: rises with the rows below
    const ein = calm ? ZA.c01((now - r.t0) / 120) : ZA.ease((now - r.t0) / 200), eout = r.out ? ZA.eIn((now - r.out) / (r.fast ? 120 : 220)) : 0;
    const L = zaLogLayout(r, fs, C ? 12 : 18 * u, w - rh - ins - pad), x = VW - w + (calm ? 0 : (1 - ein) * dIn + eout * dOut);
    r.k += ((hit ? 0 : 1) - r.k) * (1 - Math.exp(-ZH.dt / 0.08));
    const a = ein * (1 - eout) * r.k; if (a <= 0.004) continue;
    const side = r.kind === 'foe' ? ZA.foeD : r.kind === 'you' ? ZA.youD : ZA.sys, tk = side + '|' + Math.round(tw);
    let tint = _zaLogTint.get(tk);
    if (!tint) { tint = ctx.createLinearGradient(0, 0, tw, 0); tint.addColorStop(0, side); tint.addColorStop(1, side + '00'); _zaLogTint.set(tk, tint); }
    ctx.save(); ctx.globalAlpha *= a;
    ctx.fillStyle = ZA.strip; ctx.fillRect(x + rh, r.y, VW - x - rh + 1, rh);
    ctx.save(); ctx.translate(x + rh, r.y); ctx.globalAlpha *= 0.32; ctx.fillStyle = tint; ctx.fillRect(0, 0, tw, rh); ctx.restore();
    ctx.fillStyle = side; ctx.fillRect(x, r.y, rh, rh);
    const im = (r.spr && img(spriteOf(r.spr)?.portrait)) || (r.spr2 && img(spriteOf(r.spr2)?.portrait)), pi = C ? 2 : 3 * u;
    if (im) ctx.drawImage(im, x + pi, r.y + pi, rh - 2 * pi, rh - 2 * pi); else if (r.glyph) ZI.draw(ctx, r.glyph, x + rh / 2, r.y + rh / 2, gl);
    ctx.font = ZA.fBR(L.fs); ctx.fillStyle = '#fff';
    const lead = L.fs * 1.15, y0 = r.y + rh / 2 + (C ? 1 : u) - (L.lines.length - 1) * lead / 2;
    for (let k = 0; k < L.lines.length; k++) ctx.fillText(L.lines[k], x + rh + ins, y0 + k * lead);
    ctx.restore();
  }
  ctx.restore();
}
// a row's line: 19u if it fits, then 18u (§1.3's floor for must-read text), then two lines at 18u split at the space nearest the middle,
// so a long name ("It's not very effective on Mega Charizard X.") isn't cut. room = the widest the text may be. Cached per size
function zaLogLayout(r, fs, fsMin, room) {
  const key = fs + '|' + Math.round(room); if (r.lk === key) return r.lay;
  ctx.font = ZA.fBR(fs); let w = ctx.measureText(r.text).width, lay = { fs, lines: [r.text], w };
  if (w > room) {
    ctx.font = ZA.fBR(fsMin); w = ctx.measureText(r.text).width; lay = { fs: fsMin, lines: [r.text], w };
    if (w > room) {
      const mid = r.text.length / 2; let at = -1;
      for (let i = r.text.indexOf(' '); i >= 0; i = r.text.indexOf(' ', i + 1)) if (at < 0 || Math.abs(i - mid) < Math.abs(at - mid)) at = i;
      const ls = at > 0 ? [r.text.slice(0, at), r.text.slice(at + 1)] : [r.text], lines = ls.map(s => zaFit(s, room));
      lay = { fs: fsMin, lines, w: Math.min(room, Math.max(...lines.map(s => ctx.measureText(s).width))) };
    }
  }
  r.lk = key; r.lay = lay; return lay;
}

// ---- move banners (visual-hud §4c.7, §4d.6; za_battles.jpg): one per side, the newest call only. A flat slab in the side colour
// (ZA.foe / ZA.you), r.xs (4u), the move's name in the body face without its "!", no rim and no lifetime bar. It opens from 20% to full
// width in 140 ms with the name from 60 ms, holds to 1.3 s and leaves upward in 200 ms; a newer call replaces it, the old one leaving in
// 100 ms from wherever it was. A Dodged / Clash stamp (#fefefe, side-colour ink, 0.8 s) takes the slot while it lives. (x, yb): the slot's
// centre and bottom edge; K: its scale (text 19K, never under §1.3's 18u floor; 12 px on a phone). Lays the slot out and returns the plan
// (box: what shows), or null; zaBannerDraw draws it, zaBannerMove moves it
const _zaBP = [0, 1].map(() => ({ n: 0, sl: [{}, {}], box: null, bx: { x: 0, y: 0, w: 0, h: 0 } }));
const zaBannerK = K => Math.max(K, (zaC() ? 12 : 18 * zaFrame().u) / 19);
function zaCallBanner(si, x, yb, K, mine, now) {
  const u = zaFrame().u, calm = ZA.calm, k = zaBannerK(K), fs = 19 * k, h = 30 * k, pad = 16 * k, rr = ZA.r.xs * u, P = _zaBP[si];
  P.n = 0; P.box = null;
  let st = null; for (const s of ZLOG.stamps) if (s.side === si && now - s.t0 < 800) st = s;
  if (st) {
    const t = (now - st.t0) / 1000, pop = calm ? 1 : 0.85 + 0.15 * ZA.eBack(t / 0.16, 1.4), a = (calm ? ZA.c01(t / 0.12) : 1) * (1 - ZA.c01((t - 0.65) / 0.15));
    zaBannerSlab(P, st.s, x, yb, h, fs, pad, rr, ZA.rowOn, mine ? ZA.youD : ZA.foeD, 1, 1, a, 0, pop);
    return P.n ? P : null;
  }
  // a call made by the Pokemon that has just been switched out goes with it, and a fainted one shows none: the KO is the fall and its
  // log row (visual-hud §6c)
  const cm = B.sides[si] && activeMon(B.sides[si]); if (!cm || cm.fainted) return null;
  let cur = null, prev = null;
  for (let i = B.callouts.length - 1; i >= 0 && !prev; i--) {
    const c = B.callouts[i];
    if (c.side === si && zaIsMoveCall(c.s) && (ZLOG.callMon.get(si + '|' + c.s) ?? cm) === cm) { if (cur) prev = c; else cur = c; }
  }
  if (!cur) return null;
  const fill = mine ? ZA.you : ZA.foe;
  // the previous call as it stands on its own clock (H0-02): gone once its own exit has ended, never drawn more opaque or lower than it
  // was. The same move again while its banner is fully up just stays up; a different one (or the same once its banner is leaving)
  // opens under the old one, which lifts away over it in 100 ms
  const pe = prev ? ZA.eIn((prev.t - 1.3) / 0.2) : 1, prevOn = !!prev && prev.t < 1.5;
  const same = prevOn && prev.t < 1.3 && prev.s === cur.s && cur.t < 0.14, t = same ? 1 : cur.t, e = ZA.eIn((cur.t - 1.3) / 0.2);
  zaBannerSlab(P, cur._zn ??= cur.s.replace(/!$/, ''), x, yb, h, fs, pad, rr, fill, '#fff', calm ? 1 : 0.2 + 0.8 * ZA.ease(t / 0.14), calm ? 1 : ZA.c01((t - 0.06) / 0.08),
    (calm ? ZA.c01(t / 0.12) : 1) * (1 - e), calm ? 0 : -6 * u * e, 1);
  if (prevOn && !same && cur.t < 0.1) {
    const q = ZA.eIn(cur.t / 0.1), pt = prev.t;
    zaBannerSlab(P, prev._zn ??= prev.s.replace(/!$/, ''), x, yb, h, fs, pad, rr, fill, '#fff', calm ? 1 : 0.2 + 0.8 * ZA.ease(pt / 0.14), calm ? 1 : ZA.c01((pt - 0.06) / 0.08),
      (calm ? ZA.c01(pt / 0.12) : 1) * (1 - pe) * (1 - q), calm ? 0 : -6 * u * Math.max(pe, q), 1);
  }
  return P.n ? P : null;
}
// one slab of a plan: open = its width 0..1 (from the centre), ta = the text's alpha, a = the whole's, dy = a lift, sc = a pop scale.
// Held on screen 8u in
function zaBannerSlab(P, s, x, yb, h, fs, pad, rr, fill, ink, open, ta, a, dy, sc) {
  if (a <= 0.004) return;
  const w = zaTW(s, fs) + 2 * pad, m = 8 * zaFrame().u, o = P.sl[P.n++];
  o.s = s; o.w = w; o.h = h; o.fs = fs; o.rr = rr; o.fill = fill; o.ink = ink; o.open = open; o.ta = ta; o.a = a; o.sc = sc;
  o.cx = clamp(x, w / 2 + m, VW - w / 2 - m); o.cy = clamp(yb - h / 2, h / 2 + m, VH - h / 2 - m) + dy;
  if (P.box) zaBoxAdd(P.box, o.cx - w / 2, o.cy - h / 2, w, h);
  else { const b = P.box = P.bx; b.x = o.cx - w / 2; b.y = o.cy - h / 2; b.w = w; b.h = h; }
}
function zaBannerDraw(P) {
  if (!P) return;
  for (let i = 0; i < P.n; i++) {   // the new call first, the old one lifting away over it
    const o = P.sl[i];
    ctx.save(); ctx.font = ZA.fB(o.fs); ctx.letterSpacing = '0px';
    ctx.globalAlpha *= o.a; ctx.translate(o.cx, o.cy); if (o.sc !== 1) ctx.scale(o.sc, o.sc);
    zaRR(-o.w * o.open / 2, -o.h / 2, o.w * o.open, o.h, o.rr); ctx.fillStyle = o.fill; ctx.fill();
    if (o.ta > 0) { ctx.clip(); ctx.globalAlpha *= o.ta; ctx.fillStyle = o.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.s, 0, o.fs * 0.05); }
    ctx.restore();
  }
}
function zaBannerMove(P, dy) { for (let i = 0; i < P.n; i++) P.sl[i].cy += dy; if (P.box) P.box.y += dy; }

// The live drawBattleOverlay (VISUAL-PLAN §1.10, §5 O5; visual-hud §4d.1). render.js drew every float here, over the fighters: big stroked
// numbers and words in the middle of the screen, up to 8 at once, pushed into columns. Now: the 3D overlay, then the HUD, which puts the
// numbers at the HP bars and the words in the log. K2's pause / results guard wraps this one (SEAMS)
drawBattleOverlay = function () {
  if (window.R3D) R3D.overlay();   // crosshair, lock-on brackets, the capture prompt, the swap wheel (battle3d.ts)
  if (B.demo) { zaDemoFloats(); return; }
  drawHUD();
};

// Choose-next (H.P2; visual-hud §6c-d, VISUAL-PLAN §4.2, flow R1 / V6; za_za-clubmenu.jpg's Link Play cards). §1.10 layer 4: K2's
// BattleScene wrapper calls it over the intro and under the pause. Over the arena at a 0.5 navy curtain (the arena stays readable):
//   title    "CHOOSE YOUR NEXT POKÉMON" centred on (768, 200) in the wide caps 30u with the header glow (baked), hairlines out to 300 / 1236
//   cards    one per party member, 148 × 196u, 16u apart, centred, y 280-476, r 14: unlit dark, the focused one lit. The HOME portrait breaks
//            out of the top by 24u; under it the name (body 22u, fitted), the type discs, a plain HP bar. Fainted: grey art at 0.5, a
//            coral FAINTED pennant across its foot, never focused and no click target
//   cursor   the lime chevron above the focused card, travelling between cards in 120 ms (easeInOutCubic), idle bob 3u
//   auto     the countdown ring right of the row (r 36u): the arc draining with the time left (coral for the last 3 s), the whole seconds,
//            AUTO over them. It replaces the text line
//   prompts  bottom right: choose, send out, 1-6 quick pick (by device); the mouse clicks a card. The HUD's bottom clusters step back
// Motion: the curtain in 200 ms; the cards rise 24u, 50 ms apart over 260 ms, a ladder tick each; the title from 80 ms; the first real
// input finishes the entrance in 80 ms (zaHurry). The pick: the chosen card flashes white for 80 ms and grows to 1.04, the others drop 16u
// and fade (160 ms easeInCubic), the curtain goes over 200 ms as the throw plays. Flow R1: the cards take clicks only once ZA.chooseGate
// has dropped, and confirmChoose (wrapped below) shuts the fight gate, so the press that picked never fires a move. Online, while the
// other player chooses, a slab says so. Phones: the same layout scaled to fit (names fitted, never shrunk under 11 px)
const ZCN = { b: null, on: false, side: -1, sel: -1, pick: -1, out: null, _born: 0, _hurry: 0, cur: null };
function zaChooseNext(sc) {
  const b = typeof B !== 'undefined' ? B : null; if (!b || b.demo) return;
  const c = b.choose, now = zaUiNow(), Z = ZCN;
  if (Z.b !== b) { Z.b = b; Z.on = false; Z.out = null; }
  if (c && NET.role && c.side !== meIdx()) { zaChooseWait(b.sides[c.side]); return; }
  if (c) {
    const sd = b.sides[c.side]; if (!sd) return;
    if (!Z.on) {   // B.choose is rebuilt from every snapshot on a guest: "open" is its rising edge, not its identity
      Z.on = true; Z.side = c.side; Z._born = now; Z._hurry = 0; Z.out = null; Z.cur = null; Z.pick = -1;
      let k = 0; sd.team.forEach((m, i) => { if (!m.fainted) zaSfx('move', 0, { at: (0.05 + zaStagger(i, sd.team.length, 1, 50, 240) + 0.55 * 0.26) * 1000, rate: Math.pow(2, k++ / 12), vol: 0.2 }); });   // a ladder tick as each card lands (premium B3)
    }
    Z.sel = c.sel; zaCnDraw(sd, c.sel, now, -1, c.t);
  } else if (Z.on) { Z.on = false; Z.out = { t0: now, sel: Z.pick >= 0 ? Z.pick : Z.sel, side: Z.side }; }
  if (!c && Z.out) { const t = now - Z.out.t0; if (t >= 220 || !b.sides[Z.out.side]) Z.out = null; else zaCnDraw(b.sides[Z.out.side], Z.out.sel, now, t, 0); }
}
// one frame of it: xt < 0 while open, else ms into the pick's exit; left = seconds to the auto-pick
function zaCnDraw(sd, sel, now, xt, left) {
  const Z = ZCN, C = zaC(), calm = ZA.calm, team = sd.team || [], n = team.length, open = xt < 0, F = zaFrame();
  // one layout for desktop and phone: v in the 1536 × 864 design frame about the row's centre (768, 378), scaled to fit a phone
  const U = C ? Math.min(VW / 1200, VH / 560) : F.u, X = v => VW / 2 + (v - 768) * U, Y = v => (C ? VH / 2 : F.Y(378)) + (v - 378) * U;
  const T = (now - Z._born) / 1000, hk = open ? zaHurry(Z) : 1;
  const E = (d, dur) => Math.max(hk, calm ? ZA.c01((T - d) / 0.12) : ZA.ease((T - d) / dur));
  const xs = open ? 0 : xt / 1000, gone = open ? 0 : calm ? ZA.c01(xs / 0.16) : ZA.eIn(xs / 0.16);
  if (open) hot(0, 0, VW, VH, {});   // §1.10: the arrow replaces the crosshair
  ctx.save(); ctx.globalAlpha *= E(0, 0.2) * (open ? 1 : 1 - ZA.c01(xs / 0.2)); ctx.fillStyle = 'rgba(1,14,34,0.5)'; ctx.fillRect(0, 0, VW, VH); ctx.restore();
  // ---- the title and its hairlines
  { const a = E(0.08, 0.24) * (1 - gone), fs = 30 * U, font = ZA.fD(fs), tr = 0.12 * fs, s = 'CHOOSE YOUR NEXT POK\u00C9MON', tw = zaW(s, font, tr + 'px'), y = Y(200), g = 17 * U;
    if (a > 0.004) {
      ctx.save(); ctx.globalAlpha *= a;
      zaTextB(s, VW / 2 + tr / 2, y, { font, color: '#fff', align: 'center', track: tr, sh: ['rgba(140,230,255,0.55)', 14 * U, 0] });
      const l = VW / 2 - tw / 2 - g, r = VW / 2 + tw / 2 + g, x0 = X(300), x1 = X(1236), gr = E(0.12, 0.3);
      ctx.fillStyle = ZA.hair; if (l > x0) ctx.fillRect(l - (l - x0) * gr, y - U, (l - x0) * gr, 2 * U); if (x1 > r) ctx.fillRect(r, y - U, (x1 - r) * gr, 2 * U);
      ctx.restore();
    } }
  // ---- the cards (local coordinates: the card at (0, 0), 148 × 196 in U)
  const cw = 148 * U, ch = 196 * U, gap = 16 * U, tot = n * cw + Math.max(0, n - 1) * gap, x0 = VW / 2 - tot / 2, top = Y(280), art = 140 * U, br = 24 * U;
  let cur = null;
  for (let i = 0; i < n; i++) {
    const m = team[i], x = x0 + i * (cw + gap), on = i === sel && !m.fainted, chosen = !open && i === sel, e = E(0.05 + zaStagger(i, n, 1, 50, 240), 0.26);   // premium D3: nothing later than 240 ms
    let a = ZA.c01(e * 1.6), dy = calm ? 0 : (1 - e) * 24 * U, s = 1;
    if (!open) {
      if (chosen) { s = calm ? 1 : 1 + 0.04 * ZA.ease(ZA.c01(xs / 0.08)); a *= 1 - ZA.c01((xs - 0.1) / 0.12); }
      else { a *= 1 - gone; dy += calm ? 0 : 16 * U * gone; }
    }
    if (on && open) cur = x + cw / 2;
    if (open && !m.fainted && !ZA.chooseGate) hot(x, top - br, cw, ch + br, { hover: () => { if (B.choose && B.choose.sel !== i) B.choose.sel = i; }, click: () => { if (B.choose) { B.choose.sel = i; zaSfx('confirm'); confirmChoose(); } } });
    if (a <= 0.004) continue;
    ctx.save(); ctx.globalAlpha *= a; ctx.translate(x + cw / 2, top + ch / 2 + dy); ctx.scale(s, s); ctx.translate(-cw / 2, -ch / 2);
    ctx.fillStyle = zaGrad('cn' + (on ? 'L' : 'D') + Math.round(ch), () => { const g = ctx.createLinearGradient(0, 0, 0, ch); g.addColorStop(0, on ? ZA.litA : ZA.darkA); g.addColorStop(1, on ? ZA.litB : ZA.darkB); return g; });
    zaRR(0, 0, cw, ch, 14 * U); ctx.save(); if (!on) ctx.globalAlpha *= 0.94; ctx.fill(); if (m.fainted) { ctx.fillStyle = 'rgba(1,14,34,0.4)'; ctx.fill(); } ctx.restore();   // a fainted card: darker, still solid (nothing shows through it)
    ctx.save(); zaRR(0, 0, cw, ch, 14 * U); ctx.clip(); ctx.fillStyle = 'rgba(1,22,51,0.34)'; ctx.fillRect(0, 124 * U, cw, ch); ctx.restore();   // the words' backing
    const im = img(spriteOf(m.sp?.sprite)?.portrait);
    if (im && im.naturalWidth) {
      if (m.fainted) { const gi = zaPortraitAs(im, 'grey', art * DPR); ctx.save(); ctx.globalAlpha *= 0.5; ctx.drawImage(gi || im, cw / 2 - art / 2, -br, art, art); ctx.restore(); }
      else ctx.drawImage(im, cw / 2 - art / 2, -br, art, art);
    } else zaBallMark(cw / 2, -br + art / 2, art * 0.7);
    if (m.fainted) zaPennant(10 * U, 116 * U - 28 * U, null, 22 * U, ZA.foe, 'FAINTED', { u: U, fs: Math.max(9, 12 * U), ink: '#fff', track: 0.1 });
    ctx.save(); ctx.font = ZA.fB(Math.max(11, 22 * U)); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = m.fainted ? 'rgba(255,255,255,0.45)' : '#fff'; ctx.fillText(zaFit(zaPk(zaName(m.sp)), cw - 16 * U), cw / 2, 141 * U); ctx.restore();
    const ty = typesOf(m), dd = 20 * U; ty.forEach((t, k) => zaTypeBadge(t, cw / 2 + (k - (ty.length - 1) / 2) * (dd + 4 * U), 166 * U, dd));
    const fr = m.fainted ? 0 : clamp(m.hp / m.maxHp, 0, 1); zaHpBar(cw / 2 - 56 * U, 181 * U, 112 * U, 8 * U, { fr, chunk: fr, up: fr, flash: 0 }, 0, 0, U);
    if (chosen && xs < 0.08 && zaFlashK()) { ctx.save(); ctx.globalAlpha *= 0.85 * zaFlashK() * (1 - xs / 0.08); zaRR(0, 0, cw, ch, 14 * U); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore(); }
    ctx.restore();
  }
  // ---- the cursor, travelling between cards
  if (cur != null) {
    if (!Z.cur) Z.cur = { from: cur, to: cur, t0: -1e9 };
    else if (Math.abs(Z.cur.to - cur) > 0.5) { const k = ZA.c01((now - Z.cur.t0) / 120); Z.cur = { from: Z.cur.from + (Z.cur.to - Z.cur.from) * ZA.eInOut(k), to: cur, t0: now }; }
    const k = calm ? 1 : ZA.c01((now - Z.cur.t0) / 120), px = Z.cur.from + (Z.cur.to - Z.cur.from) * ZA.eInOut(k), bob = calm ? 0 : 3 * U * ZA.breathe(now / 1000, 1.2);
    zaCursor(px, top - br - 8 * U - bob, 'down', 36 * U, E(0.36, 0.18));
  }
  // ---- the auto-pick ring
  if (open && left > 0) {
    const a = E(0.3, 0.22), rx = x0 + tot + 72 * U, ry = Y(378), r = 36 * U, frac = clamp(left / 8, 0, 1);
    ctx.save(); ctx.globalAlpha *= a;
    ctx.beginPath(); ctx.arc(rx, ry, r, 0, 6.283); ctx.fillStyle = ZA.hudSlab; ctx.fill();
    ctx.lineWidth = 4 * U; ctx.beginPath(); ctx.arc(rx, ry, r - 5 * U, 0, 6.283); ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.stroke();
    if (frac > 0.002) { ctx.beginPath(); ctx.arc(rx, ry, r - 5 * U, -Math.PI / 2, -Math.PI / 2 + 6.283 * frac); ctx.strokeStyle = left <= 3 ? ZA.foe : ZA.cue; ctx.stroke(); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = ZA.fD(Math.max(9, 11 * U)); ctx.letterSpacing = 2.2 * U + 'px'; ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillText('AUTO', rx + 1.1 * U, ry - 13 * U); ctx.letterSpacing = '0px';
    ctx.font = ZA.fD(26 * U); ctx.fillStyle = '#fff'; ctx.fillText(String(Math.ceil(left)), rx, ry + 8 * U);
    ctx.restore();
  }
  // ---- the prompts (the bottom right; there is no Back in a fight, so they end at the 48u safe edge)
  if (open && !C && !zaTouch()) {
    const E2 = zaEdges(), u = E2.u, pad = INPUT.usingPad, bl = ZA.backL; ZA.backL = null;
    ctx.save(); ctx.globalAlpha *= E(0.3, 0.2);
    zaPrompts(pad ? [[['xbox_dpad'], 'Choose'], [['xbox_a'], 'Send out']]
      : [[['key_left', 'key_right'], 'Choose'], [['key_enter'], 'Send out'], [[1, 2, 3, 4, 5, 6].map(k => zaActGlyphs('s' + k, 'kb')[0]).filter(Boolean), 'Quick pick']], E2.R - 48 * u, E2.B - 34 * u, u);
    ctx.restore(); ZA.backL = bl;
  }
}
// online: the other player is choosing (a HUD slab under the title's place)
function zaChooseWait(sd) {
  const F = zaFrame(), C = zaC(), u = C ? 0.7 : F.u, s = `${zaPk((sd && sd.name) || 'Your opponent')} is choosing their next Pok\u00E9mon`, fs = Math.max(13, 20 * u);
  const w = zaTW(s, fs) + 48 * u, h = 40 * u, y = C ? 56 : F.Y(180);
  zaRR(VW / 2 - w / 2, y, w, h, 4 * u); ctx.fillStyle = ZA.hudSlab; ctx.fill(); zaHudText(s, VW / 2, y + h / 2, fs, '#fff', 'center');
}
// flow R1 / ui-code #2: whatever confirms your pick (Enter, A, a click, 1-6, the auto-pick) shuts the fight gate first, so the press that
// picked never fires a move on the new Pokémon. A pick made for the other side (online) leaves your held move alone
{ const cc0 = confirmChoose;
  confirmChoose = function () {
    const c = typeof B !== 'undefined' && B ? B.choose : null, sd = c && B.sides[c.side];
    if (c && c.side === meIdx()) zaGateFight();
    // the card the exit flashes: the one sent out (a 1-6 pick or the auto-pick lands in the same update, before choose-next draws it)
    if (sd) ZCN.pick = sd.team[c.sel] && !sd.team[c.sel].fainted ? c.sel : sd.team.findIndex(m => !m.fainted);
    return cc0.apply(this, arguments);
  }; }

// ================================================================ the battle scene: K2's wrapper ================================================================
// BattleScene's draw is only calls, bottom to top (VISUAL-PLAN §3.2 K2, §1.10): the fight (3D, its overlay, then the HUD through the fade
// in SEAMS), the intro (P), choose-next (H), the pause and the results (E), the frozen fight's blur, the exit (E). Its update and pause
// list go through E's seams (zaBattleUpdate, zaPauseItems) inside K2's fight gate (SEAMS): whatever hands control back to the fight
// (Resume, Esc, B, a pick) holds the moves until every fight button is up, so the press that resumed never fires a move (ui-code #2)
const _BattleScene = BattleScene;
BattleScene = function (cfg) {
  const sc = _BattleScene(cfg), up0 = sc.update, pi0 = sc.pauseItems;
  sc.update = function (dt) { zaGateWatch(); const r = zaBattleUpdate(this, dt, up0, cfg); zaGateWatch(); return r; };
  sc.pauseItems = function () { return zaGateItems(zaPauseItems(this, pi0, cfg)); };
  sc.draw = function () {
    window.ZA_MOVES = null; zaHudFade(); drawBattle(B.paused ? 0 : 1 / 60);   // the HUD's fade first: the head-cam leaves with its first faded frame
    if (NET.role === 'host' && !NET.guestReady) { onlineOverlay(); return; }
    zaIntro(); zaChooseNext(this); zaPause(this); zaResults(this, cfg); zaHold(!!(this._pz && !this._pz.out && !zaC())); zaLeave(this);
  };
  return sc;
};

// ==== ENDCAPS (VISUAL-PLAN E) ====
// The pause and the results over the fight (docs/ui/visual-endcaps.md §2-§4, §6; docs/improve/PLAN.md UI-9 E.P0-P1, UI-14 E.P2-P3). K2 carved the draws out
// of the BattleScene wrapper into zaPause / zaResults and gave E the scene's update and pause list as seams (zaBattleUpdate,
// zaPauseItems); zaLeave plays the exits. Layers, bottom to top: the intro, choose-next, the pause, the results, the exit (§1.10).
//   pause    za_tm's list beside a match card over the frozen, blurred fight (#view3d.za-hold via K2's zaHold, from sc._pz): PAUSED
//            header, six rows in three groups (Resume · Settings, Controls · Restart, Quit to setup, Quit to main menu), the match card
//            (foe, tier, arena, both teams, the fight's numbers; on Controls the controls in your hands, on Settings what its rows hold),
//            description, prompts and a Resume Back. Settings opens its rows in place (camera speed, invert Y, field of view, music,
//            sound effects: M's own items, with M's detail card in the pause's frame; All settings opens the screen). The entrance replays on every
//            pause (compressed by zaHurry's first input); the dismiss takes 140 ms. Restart and the quits arm first: a coral row asking
//            the question, the description saying "Press Enter again to restart. Esc cancels.", and Esc / B disarm before they resume
//   results  the VICTORY / DEFEAT bands (hollow gold, or cold steel at a slower drift) over the end of the fight for 1.6 s (skippable
//            from 0.4 s), then the banner from the screen's left edge, Royale team rows, one action list with Rematch as the only accent
//            bar, the record ring against this trainer and tier, and the TIME / DAMAGE pennants. Input counts only from 2.2 s and once
//            every fight button has been let go since the KO (flow R1): Space and right-click never act. Rematch and Restart close the
//            shutter and the fight opens again from it on "3" (zaIntro)
//   exits    zaShutGo (the shutter) for a new fight, zaMenuGo (the kit's slide, with #view3d.za-out fading the fight) for a new screen
// Offline, each fight's result is saved once to STORE 'record' = { '<trainerId>:<tier>': { w, l, best } } (flow R10).
// the results start at B.over, so the HUD and the floats leave with it: zaResults sets ZA.hudOverT = 0 (SEAMS, later in the file, sets 0.5)

// ---- small shared bits (endcaps §2.2.11)
const zaClockStr = t => { t = Math.max(0, Math.floor(Number(t) || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const zaNum = v => Math.round(Number(v) || 0).toLocaleString('en-US');
const zaWeatherName = w => ZA_WX_NAME[w] || '';
// the opponent's display title: "Pokémon Trainer Red" offline (the trainer's title), the other player's name online
function zaFoeTitle() {
  const mi = meIdx(), f = B && B.sides[1 - mi]; if (!f) return 'Opponent';
  if (NET.role) return f.name || 'Opponent';
  const tr = zaFoeTrainer(f.name, f.trainerSprite); return zaPk(tr ? `${tr.title} ${tr.name}` : f.name);
}
// flow R1's gate: nothing held over from the fight may act on a menu (the move buttons are menu buttons in core.js)
const zaFightInputsUp = () => !(KEYS.KeyW || KEYS.KeyA || KEYS.KeyS || KEYS.KeyD || KEYS.Space || KEYS.ShiftLeft || KEYS.Enter || MOUSE.down || MOUSE.downR || zaFightBoundHeld() ||
  ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT'].some(k => INPUT.held(k)) || Math.hypot(INPUT.mx || 0, INPUT.my || 0) > 0.3);
// navy scrims over the fight (§2.2.5). pause: even + left-weighted + bottom; results: left, right and bottom only, so the winner stays clear
function zaScrim(kind, a) {
  if (a <= 0) return; const F = zaFrame(); ctx.save(); ctx.globalAlpha *= a;
  const lin = (x0, y0, x1, y1, st) => { ctx.fillStyle = zaGrad('scr' + kind + x0 + ',' + y0 + ',' + x1 + ',' + y1, () => { const g = ctx.createLinearGradient(x0, y0, x1, y1); st.forEach(([o, al]) => g.addColorStop(o, `rgba(1,22,51,${al})`)); return g; }); ctx.fillRect(0, 0, VW, VH); };
  if (kind === 'pause') { ctx.fillStyle = 'rgba(1,22,51,0.42)'; ctx.fillRect(0, 0, VW, VH); lin(0, 0, F.X(900), 0, [[0, 0.38], [1, 0]]); }
  else { lin(0, 0, F.X(760), 0, [[0, 0.8], [0.74, 0.55], [1, 0]]); lin(F.X(1180), 0, VW, 0, [[0, 0], [1, 0.6]]); }
  lin(0, F.Y(640), 0, VH, [[0, 0], [1, kind === 'pause' ? 0.35 : 0.55]]);
  ctx.restore();
}
// za_z-aclub's player row (§2.2.7): the side slab (opaque at the left), the bust square, Pokémon left, a divider, the name (a gold crown on
// the winner), six party squares with HP lines. o = { foe, name, bust, win, a, pop }: pop = seconds since the survivors started popping, or −1
function zaTeamRow(x, y, w, h, sd, o, u) {
  const col = o.foe ? ZA.foeD : ZA.youD, team = sd.team || [], left = remaining(sd), n = team.length, q = h;
  ctx.save(); ctx.globalAlpha *= o.a ?? 1;
  zaSideSlab(x, y, w, h, col, o.win ? 1 : 0.75, false, 6 * u);
  zaRR(x, y, q, q, 6 * u); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
  ctx.save(); zaRR(x, y, q, q, 6 * u); ctx.clip(); if (!zaBust(o.bust, x + q / 2, y + q * 1.55, q * 1.65, o.foe ? 'l' : 'r')) zaBustBlank(x + q / 2, y + q * 1.08, q * 1.15); ctx.restore();
  ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  ctx.font = ZA.fD(30 * u); ctx.textAlign = 'center'; ctx.fillStyle = left ? '#fff' : 'rgba(255,255,255,0.45)'; ctx.fillText(String(left), x + q + 28 * u, y + h / 2 + 2 * u);
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(x + q + 56 * u, y + h / 2 - 12 * u, u, 24 * u);
  const sq = 36 * u, gap = 6 * u, sx0 = x + w - n * sq - Math.max(0, n - 1) * gap, nx = x + q + 70 * u;
  ctx.font = ZA.fB(24 * u); ctx.textAlign = 'left'; ctx.fillStyle = '#fff';
  const nm = zaFit(zaPk(o.name || ''), sx0 - nx - (o.win ? 44 : 14) * u); ctx.fillText(nm, nx, y + h / 2 + u);
  if (o.win) ZI.draw(ctx, 'ph-crown-simple', nx + ctx.measureText(nm).width + 18 * u, y + h / 2, 20 * u, ZA.gold);
  team.forEach((m, i) => {
    const bx = sx0 + i * (sq + gap), by = y + (h - sq) / 2 - 3 * u, fr = clamp(m.hp / m.maxHp, 0, 1), im = img(spriteOf(m.sp?.sprite)?.portrait);
    const p = o.pop >= 0 && !m.fainted && !ZA.calm ? 0.8 + 0.2 * ZA.eBack(ZA.c01((o.pop - i * 0.03) / 0.18), 1.4) : 1;
    ctx.save(); ctx.translate(bx + sq / 2, by + sq / 2); ctx.scale(p, p); ctx.translate(-sq / 2, -sq / 2);
    zaRR(0, 0, sq, sq, 4 * u); ctx.fillStyle = m.fainted ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.22)'; ctx.fill();
    if (im) { if (m.fainted) { ctx.globalAlpha *= 0.55; ctx.drawImage(zaPortraitAs(im, 'grey', sq * DPR) || im, 2 * u, 2 * u, sq - 4 * u, sq - 4 * u); } else ctx.drawImage(im, 2 * u, 2 * u, sq - 4 * u, sq - 4 * u); }
    else zaBallMark(sq / 2, sq / 2, sq);
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(bx, by + sq + 4 * u, sq, 3 * u);
    if (!m.fainted) { ctx.fillStyle = zaHpCol(fr); ctx.fillRect(bx, by + sq + 4 * u, sq * fr, 3 * u); }
  });
  ctx.restore();
}
// a side's bust: the player's avatar; offline, the CPU trainer's through zaBustSrc (the silhouette where the data's face is someone else's)
function zaSideBust(sd) {
  if (!sd) return null;
  if (NET.role || !sd.cpu) return zaBustSrc(sd.avatar);
  const tr = zaFoeTrainer(sd.name, sd.trainerSprite); return zaBustSrc(sd.avatar, sd.trainerSprite, tr && tr.id);
}

// ---- leaving the fight (§2.2.6). zaShutGo closes the shutter for a new fight (Restart, Rematch: zaIntro opens it on "3"); the kit's
// zaMenuGo(sc, fn, dir) slides the overlay out with the fight fading to the page ground (#view3d.za-out) for a new screen. zaLeave, the
// last thing the BattleScene draws, plays both and calls fn at the end. While one plays, nothing pressed may act (zaSwallowMenu)
function zaShutGo(st, fn) { if (st.leave) return; st.leave = { t0: zaUiNow(), fn, shut: true }; }
const zaLeaveL = sc => sc.leave && !sc.leave.shut ? (ZA.calm ? ZA.c01((zaUiNow() - sc.leave.t0) / 120) : ZA.eIn((zaUiNow() - sc.leave.t0 - 40) / 160)) : 0;
function zaLeave(sc) {
  const lv = sc.leave; if (!lv) return;
  if (lv.shut) {
    const e = zaUiNow() - lv.t0, k = ZA.calm ? ZA.c01(e / 120) : ZA.eIn(e / 260);
    if (ZA.calm) { ctx.save(); ctx.globalAlpha *= k; ctx.fillStyle = ZA.band; ctx.fillRect(0, 0, VW, VH); ctx.restore(); } else zaShutter((VH / 2) * k + (k >= 1 ? 1 : 0), '', '', 0);
    if (k >= 1) { sc.leave = null; lv.fn(); }
    return;
  }
  const v = zaV3(); if (v && !v.classList.contains('za-out')) v.classList.add('za-out');
  if (zaLeaveL(sc) >= 1) { sc.leave = null; ZA.dir = lv.dir || 0; lv.fn(); }
}
function zaSwallowMenu() { for (const k of ['OK', 'A', 'B', 'BACKK', 'START']) INPUT.prev[k] = INPUT.cur[k]; INPUT.menu = ''; }

// ---- B04 (bug-audit): a key or button held when the window loses focus never sees its release. Every KEYS entry, the frame's hits and
// both mouse buttons let go on blur and when the tab hides, so nothing walks, fires or cycles the pause cursor on its own afterwards
function zaReleaseHeld() { for (const k in KEYS) KEYS[k] = false; for (const k in KEYS_HIT) delete KEYS_HIT[k]; MOUSE.down = MOUSE.downR = false; }
addEventListener('blur', zaReleaseHeld);
document.addEventListener('visibilitychange', () => { if (document.hidden) zaReleaseHeld(); });

// ================================================================ pause (visual-endcaps §3) ================================================================
const ZP_Y = [120, 200, 264, 344, 408, 472];   // three groups: play on · options · leave (§5 O8: the 64u pitch); the card spans 120-528
// the offline list (flow R6) with its own arm logic; online keeps ui.js's (Resume for whoever paused, Leave match). Items carry their own
// desc (§5 O12), so the menu's and Settings' lines for "Settings" and "Controls" stay theirs
function zaPauseItems(sc, pi0, cfg) {
  const p = sc.pause, ask = (i, label, q, verb, desc, fn) => ({ label, ask: q, verb, desc, warn: true, kind: p.arm === i && p.sel === i ? 'armed' : undefined, armT: p.armT,
    act: () => { if (p.arm === i) { p.arm = -1; fn(); } else { p.arm = i; p.armT = zaUiNow(); zaSfx('deny'); zaHaptic('arm'); } } });
  // online: Leave match arms first, as Restart and the quits do ("Press Enter again to leave. Esc cancels."; zaBattleUpdate disarms)
  if (NET.role) return pi0.call(sc).map((it, i) => it.label === 'Leave match'
    ? ask(i, 'Leave match', 'Leave this match?', 'leave', 'Leave the match. Your opponent goes back to the lobby.', () => it.act())
    : Object.assign(it, { desc: 'Back to the battle.' }));
  return [
    { label: 'Resume', desc: 'Back to the battle.', act: () => { B.paused = false; } },
    { label: 'Settings', open: true, desc: 'Camera and sound, without leaving the fight.', act: () => zaPauseSub(sc, true) },
    { label: 'Controls', open: true, desc: 'Every button and key: change any of them, and try them out.', act: () => zaMenuGo(sc, () => { ControlsScene.back = sc; setScene(ControlsScene); }, -1) },
    ask(3, 'Restart', 'Restart this fight?', 'restart', 'Start this fight again from 3, 2, 1. Same teams, opponent and arena.', () => zaShutGo(sc, () => startBattleA(cfg))),
    ask(4, 'Quit to setup', 'Leave for battle setup?', 'leave', 'Leave this fight for battle setup. It isn\u2019t recorded.', () => zaMenuGo(sc, () => setScene(SetupScene), 1)),
    ask(5, 'Quit to main menu', 'Leave for the main menu?', 'leave', 'Leave this fight for the main menu. It isn\u2019t recorded.', () => zaMenuGo(sc, () => setScene(MenuScene), 1)),
  ];
}
function zaPause(sc) {
  const now = zaUiNow(), p = sc.pause, on = !!(B.paused && !B.over);
  if (on && (!sc._pz || sc._pz.out)) { sc._pz = { t0: now, out: 0, n: ZA.sceneN, back: false }; _zaMenuT.delete(p); p.sel = clamp(p.sel | 0, 0, 5); p.sub = null; p.arm = -1; zaSfx('tab'); }   // every pause replays the entrance (unarmed: online's Leave match arms too)
  if (!on && sc._pz && !sc._pz.out) { sc._pz.out = now; p.sub = null; }                                                                                 // Resume: 140 ms out
  const z = sc._pz; if (!z) return;
  if (z.n !== ZA.sceneN) { z.n = ZA.sceneN; z.t0 = now; z.back = true; z._st = null; }   // back from Settings / Controls: the short Back entrance
  const X = z.out ? (ZA.calm ? ZA.c01((now - z.out) / 120) : ZA.eIn((now - z.out) / 140)) : 0;
  if (X >= 1) { sc._pz = null; return; }
  const h0 = HOT.length;
  if (zaC()) zaPauseC(sc, X);
  else {
    const F = zaFrame(), u = F.u, k = zaHurry(z._st || (z._st = { _born: z.t0, _hurry: 0 })), T = (now - z.t0) / 1000;
    const E = (d, dur) => Math.max(k, ZA.calm ? ZA.c01((T - d) / 0.12) : z.back ? ZA.ease(T / 0.18) : ZA.ease((T - d) / dur));
    const L = zaLeaveL(sc), online = !!NET.role, other = online && B.pausedBy !== meIdx(), who = (B.sides[B.pausedBy] && B.sides[B.pausedBy].name) || 'Your opponent';
    const sub = p.sub === 'settings' && !online;
    hot(0, 0, VW, VH, {});   // the arrow, not the battle crosshair, anywhere over the pause
    ctx.save(); ctx.globalAlpha *= (1 - X) * (1 - L); if (!ZA.calm) ctx.translate((sc.leave && sc.leave.dir || 0) * 32 * u * L, 0);
    zaScrim('pause', E(0, 0.16));
    ctx.save(); const eh = E(0, 0.22); ctx.globalAlpha *= eh; if (!ZA.calm) ctx.translate(-16 * u * (1 - eh + X), 0);
    zaHeader(sub ? 'PAUSED \u00B7 SETTINGS' : 'PAUSED'); if (other) zaPausedBy(who, u);
    ctx.restore();
    let it;
    if (sub) {   // flow R6: the Settings screen's own camera and sound rows, in place, with its detail card in the pause's frame
      const ps = sc._ps || (sc._ps = { sel: 0 }), items = zaPauseSetItems(sc), Ts = (now - (z.subT ?? z.t0)) / 1000;
      ps.sel = clamp(ps.sel | 0, 0, items.length - 1); ps.place = zaPauseSetPlace(F, items, u);
      ctx.save(); if (!ZA.calm) ctx.translate(-16 * u * X, 0); drawMenu(items, ps, F.X(376), F.Y(120), 560 * u, 64); ctx.restore();
      it = items[ps.sel];
      const ca = Math.max(k, ZA.calm ? ZA.c01((Ts - 0.04) / 0.12) : ZA.ease((Ts - 0.04) / 0.24)) * E(0.08, 0.28);
      ctx.save(); ctx.globalAlpha *= ca; if (!ZA.calm) ctx.translate(24 * u * (1 - ca) + 16 * u * X, 0); zaPauseSetCard(F, it, ps); ctx.restore();
    } else {
      const items = sc.pauseItems(), ys = online ? ZP_Y.slice(0, 2) : ZP_Y;
      p.place = i => ({ y: F.Y(ys[Math.min(i, ys.length - 1)]), h: 56 * u });
      ctx.save(); if (!ZA.calm) ctx.translate(-16 * u * X, 0); drawMenu(items, p, F.X(376), F.Y(ys[0]), 560 * u, 64); ctx.restore();
      it = items[p.sel] || items[0];
      const ca = E(0.08, 0.28);
      ctx.save(); ctx.globalAlpha *= ca; if (!ZA.calm) ctx.translate(32 * u * (1 - ca) + 16 * u * X, 0); zaPauseCard(F, it, u, sc); ctx.restore();
    }
    const pad = INPUT.usingPad, ok = pad ? 'A' : 'Enter', no = pad ? 'B' : 'Esc', kind = zaRowKind(it);
    let d = kind === 'armed' ? `Press ${ok} again to ${it.verb}. ${no} cancels.` : other ? `Waiting for ${who} to resume.` : (it && (it.desc || ZA_DESC[it.label])) || '';
    if (!sub && it && it.label === 'Resume' && !pad && !zaTouch()) d += ' Click to aim again.';
    zaDesc(d, VW / 2, F.Y(754), F.X(96), F.X(1440), u, E(0.16, 0.2), E(0.16, 0.3)); ZA.descNow = '';
    ctx.save(); ctx.globalAlpha *= E(0.2, 0.16);
    const A = [pad ? 'xbox_a' : 'key_enter'];
    zaPrompts(!sub ? [[A, 'Select']] : !it ? [] : it.open ? [[A, 'Open']] : kind === 'toggle' ? [[A, 'Toggle']] : it.cycle ? [[pad ? ['xbox_dpad'] : ['key_left', 'key_right'], 'Change']] : [], zaSlotR(zaEdges()), F.Y(830), u);
    if (!other) backButton(() => zaPauseBack(sc), { label: sub ? 'Pause' : 'Resume' });
    ctx.restore();
    ctx.restore();
  }
  if (z.out || sc.leave) HOT.length = h0;   // nothing on a leaving pause is clickable
}
// Back, Esc and B: out of the settings rows to the list (the cursor on Settings), then disarm, then resume
const zaPauseBack = sc => { if (sc.leave) return; const p = sc.pause; if (p.sub) { zaPauseSub(sc, false); return; } if (p.arm >= 0) { p.arm = -1; return; } if (NET.role) netResume(); else B.paused = false; };
// the settings rows open in place (E.P3): the list becomes them and the card their detail; Back returns with the cursor on Settings
function zaPauseSub(sc, open) {
  const p = sc.pause; if (sc.leave) return;
  if (open) { p.sub = 'settings'; p.arm = -1; sc._ps = { sel: 0 }; }
  else { p.sub = null; p.sel = 1; _zaMenuT.delete(p); }
  if (sc._pz) sc._pz.subT = zaUiNow();
}
// the rows (visual-endcaps §3c, flow R6): M's own Settings items for camera speed (the stick's on a pad), invert Y, field of view, music
// and sound effects, so they look, step and save exactly as on that screen; then "All settings", which opens it. Before M's items exist,
// the old settingsItems() list
const ZP_SET = ['Camera speed', 'Invert camera Y', 'Field of view', 'Music volume', 'Sound effects'];
function zaPauseSetItems(sc) {
  const all = typeof SettingsScene.items === 'function' ? SettingsScene.items() : [], stick = INPUT.usingPad && all.some(it => it.label === 'Stick speed');
  let rows = (stick ? ['Stick speed', ...ZP_SET.slice(1)] : ZP_SET).map(l => all.find(it => it.label === l)).filter(Boolean);
  if (!rows.length && typeof settingsItems === 'function') rows = settingsItems();
  rows.push({ sec: '', label: 'All settings', open: true, glyph: 'ph-gear', desc: 'Display, graphics and the rest, on the Settings screen.',
    act: () => { const h = zaPauseHand(sc._ps, rows.length - 1, 'All settings', 'SETTINGS'); zaMenuGo(sc, () => { if (h) ZA.handoff = Object.assign(h, { t0: ZA.now() }); SettingsScene.back = sc; setScene(SettingsScene); }, -1); } });
  return rows;
}
// the rows on the pause's 64u pitch from y 120, a 16u gap between camera, sound and the way out: 120 184 248 · 328 392 · 472 (to 528,
// the card's foot)
function zaPauseSetPlace(F, items, u) {
  const ys = []; let y = 120;
  items.forEach((it, i) => { if (i && (it.sec || '') !== (items[i - 1].sec || '')) y += 16; ys[i] = y; y += 64; });
  return i => ({ y: F.Y(ys[clamp(i, 0, ys.length - 1)]), h: 56 * u });
}
// premium D4's header handoff from a pause row: where its label sits, for the next screen's header to grow out of
function zaPauseHand(st, i, label, title) {
  if (zaC() || !st || !st.place) return null;
  const F = zaFrame(), u = F.u, pl = st.place(i), w = zaW(String(label).toUpperCase(), ZA.fD(24 * u), 2.88 * u + 'px');
  return { title, x: F.X(96) + 28 * u + w / 2, y: pl.y + pl.h / 2, size: 24 * u };
}
// M's detail card for a settings row, in the pause's frame (720 × 408u from y 120, over the fight). Its bodies are laid out for the
// Settings screen's 440u body; here the body is 248u (352u without a footer), so the slider and the meter move up to sit in its middle
// (moved, never scaled: their click targets stay where they draw). The panels centre themselves
function zaPauseSetCard(F, it, st) {
  if (!it) return;
  const u = F.u, now = zaUiNow();
  if (st._ci !== it.label) { st._ci = it.label; st._ct = now; }
  const k = ZA.calm ? 1 : ZA.ease((now - st._ct) / 140);
  zaInfoCard(F.X(720), F.Y(120), 720 * u, 408 * u, { glyph: it.glyph, title: it.label, chip: it.open ? '' : it.chip ?? it.value, cols: it.open ? null : it.cols, over3d: true, body: (bx, by, bw, bh) => {
    ctx.save(); ctx.globalAlpha *= k;
    if (it.slider) zaSetSlider(it, st, bx, by + bh / 2 - 208 * u, bw, 440 * u, u);
    else if (it.meter) zaSetMeter(it, st, bx, by + bh / 2 - 236 * u, bw, 440 * u, u);
    else if (it.panels || it.choices) zaSetPanels(it, st, bx, by, bw, bh, u);
    else if (it.open) {
      ZI.draw(ctx, 'ph-gear', bx + bw / 2, by + bh / 2 - 40 * u, 96 * u, '#fff', 0.3);
      zaWrapC('Display, graphics, controller rumble, the battle intro and every sound level.', bx + bw / 2, by + bh / 2 + 52 * u, 520 * u, ZA.fBR(20 * u), 26 * u, 2, 'rgba(255,255,255,0.85)');
    }
    ctx.restore();
  } }, u);
}
// online, the other player paused (§3c): a coral pennant after the header, a small ping at its left end
function zaPausedBy(name, u) {
  const E = zaEdges(), hw = zaW('PAUSED', ZA.fD(30 * u), 3.6 * u + 'px'), x = E.L + 96 * u + hw + 16 * u, y = E.T + 55 * u, h = 24 * u, label = `${String(name).toUpperCase()} PAUSED`;
  zaPennant(x, y - h / 2, null, h, ZA.foe, label, { u, fs: 13 * u, track: 0.12, ink: '#fff' });
  zaPing(x - 10 * u, y, u * 0.35);
}
// the card beside the list (§3c, E.P2's zaPauseCard): its mode follows the selected row. Controls: the controls of the device in your
// hands; Settings: the values the rows behind it hold; every other row: the match (foe and tier, arena and weather, both teams as Royale
// rows, a coral warning on the rows that throw the fight away, the fight's numbers in the footer). A new mode's body fades in over 140 ms
function zaPauseCard(F, it, u, sc) {
  const z = sc._pz, now = zaUiNow(), warn = !!(it && it.warn), mode = !it ? 'match' : it.label === 'Controls' ? 'controls' : it.label === 'Settings' && !NET.role ? 'settings' : 'match';
  if (z && z.cm !== mode) { z.cm = mode; z.cmT = now; }
  if (warn && !sc._wOn) sc._wT = now; sc._wOn = warn;   // the warning strip slides up 12u as it arrives
  const bk = z && !ZA.calm ? ZA.ease((now - z.cmT) / 140) : 1;
  if (mode === 'controls') return zaPauseCtlCard(F, u, bk);
  if (mode === 'settings') return zaPauseSetPreview(F, u, bk, sc);
  const mi = meIdx(), me = B.sides[mi], foe = B.sides[1 - mi]; if (!me || !foe) return;
  const wx = zaWeatherName(B.field && B.field.weather), arena = (B.arena && B.arena.name) || '';
  zaInfoCard(F.X(720), F.Y(120), 720 * u, 408 * u, {
    glyph: 'ph-sword', title: zaFoeTitle(), chip: NET.role ? 'Online' : zaTierName(foe.tier), over3d: true,
    cols: [['Time', zaClockStr(B.time)], ['Hits', zaNum(me.hits)], ['Damage dealt', zaNum(me.dealt)], ['Damage taken', zaNum(foe.dealt)]],
    body: (x, y, w) => {
      ctx.save(); ctx.globalAlpha *= bk;
      ctx.save(); ctx.font = ZA.fBR(18 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText([arena, wx].filter(Boolean).join(' \u00B7 '), x + 32 * u, y + 24 * u); ctx.restore();
      [[me, false], [foe, true]].forEach(([sd, isFoe], k) => zaTeamRow(x + 16 * u, y + 40 * u + k * 64 * u, w - 32 * u, 56 * u, sd, { foe: isFoe, name: sd.name, bust: zaSideBust(sd), win: false, pop: -1 }, u));
      if (warn) {
        const wy = y + 176 * u, wk = ZA.calm ? 1 : ZA.ease((now - sc._wT) / 180);
        ctx.save(); ctx.globalAlpha *= wk; ctx.translate(0, (1 - wk) * 12 * u);
        zaRR(x + 16 * u, wy, w - 32 * u, 44 * u, 8 * u); ctx.fillStyle = ZA.foeD; ctx.fill();
        ZI.draw(ctx, 'ph-warning-circle', x + 40 * u, wy + 22 * u, 22 * u, '#fff');
        ctx.font = ZA.fB(20 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText('Progress in this fight is lost.', x + 64 * u, wy + 23 * u);
        ctx.restore();
      }
      ctx.restore();
    },
  }, u);
}
// Controls mode: the one controls table (zaControlRows) for the device in your hands, MOVEMENT and SYSTEM on the left, BATTLE on the
// right, as the hold-H card lays them out; each row its action (body 18u, 85%) and its glyphs right-aligned (24u), alternatives with a ·
function zaPauseCtlCard(F, u, a) {
  const pad = INPUT.usingPad, dev = pad ? 'pad' : 'kb', rows = zaControlRows(dev), J = ZA_CTL_JOIN[dev] || {};
  zaInfoCard(F.X(720), F.Y(120), 720 * u, 408 * u, { glyph: 'ph-game-controller', title: 'Controls', chip: pad ? 'Controller' : 'Keyboard + mouse', over3d: true, body: (x, y, w) => {
    ctx.save(); ctx.globalAlpha *= a;
    const pd = 24 * u, cw = (w - pd * 3) / 2, rh = 36 * u, cols = [rows.filter(r => r.sec !== 'BATTLE'), rows.filter(r => r.sec === 'BATTLE')];
    cols.forEach((Lr, ci) => {
      const cx = x + pd + ci * (cw + pd); let yy = y + 12 * u, s = '';
      for (const r of Lr) {
        if (r.sec !== s) {
          if (s) yy += 10 * u; s = r.sec;
          ctx.save(); ctx.font = ZA.fD(13 * u); ctx.letterSpacing = 2.6 * u + 'px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fillText(s, cx, yy + 13 * u); ctx.restore(); ctx.letterSpacing = '0px';
          yy += 26 * u;
        }
        zaRR(cx, yy + 2 * u, cw, rh - 4 * u, 6 * u); ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill();
        const gw = zaGlyphRunR(r.glyphs, J[r.label] || '', cx + cw - 8 * u, yy + rh / 2, 24 * u, u);
        ctx.save(); ctx.font = ZA.fB(18 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillText(zaFit(zaPk(r.label), cw - 30 * u - gw), cx + 12 * u, yy + rh / 2 + u); ctx.restore();
        yy += rh;
      }
    });
    ctx.restore();
  } }, u);
}
// glyphs right-aligned so the last ends at xr, centred on cy; sep ('·', '+') between alternatives or a chord; six number keys read as
// [1]–[6]. Returns the run's width
function zaGlyphRunR(gl, sep, xr, cy, gh, u) {
  if (gl.length > 4 && gl.every(g => /^key_\d$/.test(g))) { gl = [gl[0], gl[gl.length - 1]]; sep = '\u2013'; }
  let gx = xr;
  for (let k = gl.length - 1; k >= 0; k--) {
    const g = gl[k], gw = iconW(g, gh); if (!gw) continue;
    gx -= gw; icon(g, gx, cy, gh, 'left');
    if (k > 0) {
      if (sep) { gx -= 16 * u; ctx.save(); ctx.font = ZA.fB(16 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillText(sep, gx + 8 * u, cy + u); ctx.restore(); }
      else gx -= 4 * u;
    }
  }
  return xr - gx;
}
// Settings mode: what the settings rows hold now (label left, the value right in the value tone, the volumes as small meters, the
// toggle as the kit's switch), so the card says what Enter opens
function zaPauseSetPreview(F, u, a, sc) {
  const items = zaPauseSetItems(sc).filter(it => !it.open);
  zaInfoCard(F.X(720), F.Y(120), 720 * u, 408 * u, { glyph: 'ph-gear', title: 'Settings', over3d: true, body: (x, y, w, h) => {
    ctx.save(); ctx.globalAlpha *= a; ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle';
    const lx = x + 32 * u, rx = x + w - 32 * u;
    items.slice(0, 5).forEach((it, k) => {
      const cy = y + 44 * u + k * 56 * u, kind = zaRowKind(it);
      if (k) { ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(lx, cy - 28 * u, rx - lx, u); }
      ctx.font = ZA.fB(22 * u); ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.fillText(zaPk(it.label), lx, cy + u);
      if (kind === 'meter') zaMeter(rx, cy, clamp(Math.round(+(it.n ?? it.value) || 0), 0, 10), false, u, [10, 16, 3]);
      else if (kind === 'toggle') zaToggle(rx - 56 * u, cy - 14 * u, (it.on ?? it.value === 'On') ? 1 : 0, false, u);
      else { ctx.font = ZA.fB(22 * u); ctx.textAlign = 'right'; ctx.fillStyle = ZA.val; ctx.fillText(zaPk(String(it.value ?? '')), rx, cy + u); }
    });
    ctx.font = ZA.fBR(17 * u); ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillText('Change them here, without leaving the fight.', x + w / 2, y + h - 28 * u);
    ctx.restore();
  } }, u);
}
// phones (§6): the compact list through drawMenu's compact branch (white slab, cursor, armed coral), the even scrim at 0.6, the compact
// header and the Back pill (top right, "Resume"); no card, no blur. The settings rows open here too
function zaPauseC(sc, X) {
  const p = sc.pause, z = sc._pz, T = (zaUiNow() - z.t0) / 1000, L = zaLeaveL(sc), online = !!NET.role, other = online && B.pausedBy !== meIdx();
  const who = (B.sides[B.pausedBy] && B.sides[B.pausedBy].name) || 'Your opponent', sub = p.sub === 'settings' && !online, title = sub ? 'PAUSED \u00B7 SETTINGS' : 'PAUSED';
  hot(0, 0, VW, VH, {});
  ctx.save(); ctx.globalAlpha *= (1 - X) * (1 - L);
  ctx.save(); ctx.globalAlpha *= ZA.calm ? ZA.c01(T / 0.12) : ZA.ease(T / 0.16); ctx.fillStyle = 'rgba(1,22,51,0.6)'; ctx.fillRect(0, 0, VW, VH); ctx.restore();
  zaHeader(title);
  if (other) { const px = 56 + zaW(title, ZA.fD(18), '2px') + 14; zaPennant(px, 16, null, 20, ZA.foe, `${String(who).toUpperCase()} PAUSED`, { u: 0.7, fs: 11, track: 0.12, ink: '#fff' }); }
  const st = sub ? (sc._ps || (sc._ps = { sel: 0 })) : p, items = sub ? zaPauseSetItems(sc) : sc.pauseItems();
  st.place = null; st.bottom = 44; st.sel = clamp(st.sel | 0, 0, items.length - 1);
  drawMenu(items, st, VW / 2, 58, Math.min(460, VW - 40), 60);
  const it = items[st.sel], how = zaTouch() ? 'Tap' : INPUT.usingPad ? 'Press A' : 'Press Enter';
  const d = it && zaRowKind(it) === 'armed' ? `${how} again to ${it.verb}.` : other ? `Waiting for ${who} to resume.` : (it && (it.desc || ZA_DESC[it.label])) || '';
  if (d) { ctx.save(); ctx.font = ZA.fB(13); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillText(zaFit(zaPk(d), VW - 40), VW / 2, VH - 20); ctx.restore(); }
  ZA.descNow = '';
  if (!other) backButton(() => zaPauseBack(sc), { top: true, label: sub ? 'Pause' : 'Resume' });
  ctx.restore();
}

// ================================================================ results (visual-endcaps §4) ================================================================
const ZR = { band: 0.4, thin: 1.6, list: 1.7, gate: 2.2 };   // seconds since B.over was first drawn
// once per fight, on the first frame B.over is drawn: the clock, the cursor, and (offline) the record, written before the ring reads it
// so the ring can animate from the old value
function zaResultsBegin(sc, mi) {
  const win = B.winner === mi, r = { t0: zaUiNow(), b: B, win, rec: null, best: null, list: false, gate: false, flip: false, stamp: false, tick: false };
  sc.res.sel = 0;   // online too: the guest's first row asks for a rematch (NET)
  if (!NET.role && !B.demo) {
    const f = B.sides[1 - mi], tr = zaFoeTrainer(f.name, f.trainerSprite), key = (tr ? tr.id : f.name) + ':' + f.tier;
    let all = STORE.get('record', {}); if (!all || typeof all !== 'object' || Array.isArray(all)) all = {};
    const o0 = all[key] || {}, o = { w: Math.max(0, o0.w | 0), l: Math.max(0, o0.l | 0), best: Number(o0.best) > 0 ? Number(o0.best) : 0 };
    const nb = win && (!o.best || B.time < o.best), nw = { w: o.w + (win ? 1 : 0), l: o.l + (win ? 0 : 1), best: nb ? B.time : o.best };
    all[key] = nw; STORE.set('record', all);
    r.rec = { w0: o.w, l0: o.l, w1: nw.w, l1: nw.l }; r.best = { old: o.best, isNew: nb && o.best > 0, first: nb && !o.best };
  }
  return r;
}
// the actions (§4c): Rematch (the one primary bar), Next on a win, Change team, Battle setup; online, Rematch / Leave for the host and a
// disabled "Waiting for …" slab (never an inert primary: flow F11) plus Leave for the guest
function zaResultItems(sc, cfg) {
  const mi = meIdx(), foeName = (B.sides[1 - mi] && B.sides[1 - mi].name) || 'your opponent';
  if (NET.role) return NET.role === 'host'
    ? [{ label: 'Rematch', primary: true, desc: `Fight ${foeName} again.`, act: () => zaShutGo(sc, onlineRematch) }, { label: 'Leave', desc: 'Leave the match and go back to the lobby.', act: () => zaMenuGo(sc, () => netLeave(''), 1) }]
    : [{ label: `Waiting for ${foeName}\u2026`, dis: true, desc: 'Only the host can start a rematch.' }, { label: 'Leave', desc: 'Leave the match and go back to the lobby.', act: () => zaMenuGo(sc, () => netLeave(''), 1) }];
  const st = SetupScene.st, nx = TRAINERS[(st.opp + 1) % TRAINERS.length], nxName = zaPk(`${nx.title} ${nx.name}`), foeT = zaFoeTitle();
  return [
    { label: 'Rematch', primary: true, desc: `Fight ${foeT} again with the same teams and arena.`, act: () => zaShutGo(sc, () => { startBattleA(cfg); AUDIO.playMusic(cfg.music); }) },
    ...(B.winner === mi ? [{ label: `Next: ${nxName}`, open: true, desc: `Take on ${nxName}, with the same team and arena settings.`, act: () => zaMenuGo(sc, () => { st.opp = (st.opp + 1) % TRAINERS.length; SetupScene.go(); }, -1) }] : []),
    { label: 'Change team', open: true, desc: 'Edit your team, then carry on from battle setup.', act: () => zaMenuGo(sc, () => setScene(EditScene(st.team, SetupScene)), -1) },
    { label: 'Battle setup', desc: 'Change your team, opponent or arena.', act: () => zaMenuGo(sc, () => setScene(SetupScene), 1) },
  ];
}
const zaResultsSkip = r => { const T = (zaUiNow() - r.t0) / 1000; if (T > 0.4 && T < ZR.thin && r.gate) r.t0 -= (ZR.thin - T) * 1000; };
function zaResults(sc, cfg) {
  ZA.hudOverT = 0;
  if (!B.over) { sc._rs = null; window.ZA_FRAME_WIN = null; return; }
  const mi = B.sides[meIdx()] ? meIdx() : 0, me = B.sides[mi], foe = B.sides[1 - mi] || { name: 'Opponent', team: [], hits: 0, dealt: 0 };
  if (!sc._rs || sc._rs.b !== B) sc._rs = zaResultsBegin(sc, mi);
  const r = sc._rs, win = r.win, T = (zaUiNow() - r.t0) / 1000;
  ZA.l4 = T < ZR.thin;
  if (zaC()) return zaResultsC(sc, r, T, cfg, me, foe);
  const F = zaFrame(), u = F.u, E = (d, dur) => ZA.calm ? ZA.c01((T - d) / 0.12) : ZA.ease((T - d) / dur), L = zaLeaveL(sc);
  hot(0, 0, VW, VH, {});
  // the event beat: hard bands with the hollow marquee riding their edges, gold and 70u/s for a win, cold and 40u/s for a loss
  const word = win ? 'VICTORY' : 'DEFEAT', H = 104 * u;
  const band = T < ZR.band ? H * ZA.eInOut(T / ZR.band) : T < ZR.thin ? H : H * (1 - ZA.eIn((T - ZR.thin) / 0.3));
  if (band > 0.5) zaShutter(band, word, word, T, win ? ZA_GOLD3 : ZA_COLD3, win ? 70 : 40);
  if (T < ZR.thin) { window.ZA_FRAME_WIN = null; hot(0, 0, VW, VH, { click: () => zaResultsSkip(r) }); return; }
  window.ZA_FRAME_WIN = { nx: 2 * F.X(950) / VW - 1, ny: 1 - 2 * F.Y(405) / VH, h: 0.55 };   // lane 3D frames the winner between the columns
  const h0 = HOT.length, open = T >= ZR.gate && r.gate && !sc.leave;
  ctx.save(); ctx.globalAlpha *= 1 - L; if (!ZA.calm) ctx.translate((sc.leave && sc.leave.dir || 0) * 32 * u * L, 0);
  zaScrim('results', E(ZR.thin, 0.32));
  zaResultBanner(win, F.Y(120), 76 * u, E(1.78, 0.32), E(1.88, 0.24), u);
  ctx.save(); ctx.globalAlpha *= E(1.92, 0.2); ctx.font = ZA.fB(24 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.9)';
  const ft = zaFoeTitle(); ctx.fillText(win ? `You defeated ${ft}` : `${ft} won`, F.X(96), F.Y(222)); ctx.restore();
  if (!r.tick && T >= 2.15) {   // the survivors pop in a rising ladder (premium B3), 6 at most
    r.tick = true; const wsd = B.sides[B.winner]; let i = 0;
    if (wsd) wsd.team.forEach((m, k) => { if (!m.fainted && i < 6) zaSfx('move', 0, { at: k * 30 + 99, rate: Math.pow(2, i++ / 12), vol: 0.22 }); });
  }
  [[me, false, 1.95], [foe, true, 2.01]].forEach(([sd, isFoe, t0], k) => {
    const a = E(t0, 0.3), w = B.winner === sd.idx;
    zaTeamRow(F.X(96) - (ZA.calm ? 0 : 40 * u * (1 - a)), F.Y(252 + 64 * k), 560 * u, 56 * u, sd, { foe: isFoe, name: sd.name, bust: zaSideBust(sd), win: w, a, pop: w ? T - 2.15 : -1 }, u);
  });
  if (T >= ZR.list) {
    if (!r.list) { r.list = true; _zaMenuT.delete(sc.res); }   // drawMenu's entrance plays from here
    const items = zaResultItems(sc, cfg), p0 = items[0] && (items[0].primary || items[0].dis) ? 1 : 0;
    sc.res.sel = clamp(sc.res.sel | 0, 0, items.length - 1); if (zaRowKind(items[sc.res.sel]) === 'dis') sc.res.sel = Math.min(items.length - 1, sc.res.sel + 1);
    sc.res.place = i => i < p0 ? { y: F.Y(404), h: 64 * u } : { y: F.Y(480 + (i - p0) * 64), h: 56 * u };
    drawMenu(items, sc.res, F.X(376), F.Y(404), 560 * u, 64);
  }
  zaResultsRight(F, r, T, me, foe, u);
  zaDesc(ZA.descNow, VW / 2, F.Y(754), F.X(96), F.X(1440), u, E(2.1, 0.2), E(2.1, 0.3)); ZA.descNow = '';
  ctx.save(); ctx.globalAlpha *= E(2.15, 0.16);
  zaPrompts([[[INPUT.usingPad ? 'xbox_a' : 'key_enter'], 'Select']], zaSlotR(zaEdges()), F.Y(830), u);
  backButton(() => zaMenuGo(sc, () => NET.role ? netLeave('') : setScene(SetupScene), 1), { label: NET.role ? 'Leave' : 'Setup' });
  ctx.restore(); ctx.restore();
  if (!open) HOT.length = h0;   // flow R1: no click acts before 2.2 s, or while a fight button is still held from the KO
}
// za_z-aclub's banner (§2.2.8), bleeding in from the screen's left edge: VICTORY on your colour with the trophy, DEFEAT on the foe's.
// k = the wipe 0..1, ta = the text 0..1
function zaResultBanner(win, y, h, k, ta, u, tx0) {
  const Lw = 820 * u, w = Lw * k, col = win ? ZA.youD : ZA.foeD; if (w <= 1) return;
  ctx.save(); ctx.beginPath(); ctx.rect(0, y, w, h); ctx.clip();
  ctx.fillStyle = zaGrad('rb' + col + Math.round(Lw), () => { const g = ctx.createLinearGradient(0, 0, Lw, 0); g.addColorStop(0, col + 'eb'); g.addColorStop(0.42, col + 'e0'); g.addColorStop(1, col + '00'); return g; });
  ctx.fillRect(0, y, Lw, h);
  if (ta > 0) {
    ctx.globalAlpha *= ta; const tx = (tx0 ?? zaFrame().X(96)) - (ZA.calm ? 0 : 24 * u * (1 - ta));
    if (win) ZI.draw(ctx, 'ph-trophy', tx + 18 * u, y + h / 2, 36 * u, '#fff');
    ctx.font = ZA.fD(56 * u); ctx.letterSpacing = 2.2 * u + 'px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(1,22,51,0.45)'; ctx.shadowBlur = 8 * u; ctx.shadowOffsetY = 3 * u; ctx.fillStyle = '#fff';
    ctx.fillText(win ? 'VICTORY' : 'DEFEAT', tx + (win ? 50 * u : 0), y + h / 2 + 3 * u);
  }
  ctx.restore(); ctx.letterSpacing = '0px';
}
// za_tm's LEVEL ring as the record against this trainer and tier (§2.2.9): "WINS", the count, the arc = the win rate, animated from the old
// rate; under the count, "3W 1L". rc = { w0, l0, w1, l1 }; T = seconds since the ring appeared
function zaRecordRing(cx, cy, r, rc, T, u) {
  if (T <= 0 || !rc) return;
  const a = ZA.c01(T / 0.12), sc = ZA.calm ? 1 : 0.6 + 0.4 * ZA.eBack(T / 0.26, 1.4);
  const r0 = rc.w0 + rc.l0 ? rc.w0 / (rc.w0 + rc.l0) : 0, r1 = rc.w1 / Math.max(1, rc.w1 + rc.l1), f = r0 + (r1 - r0) * ZA.eInOut((T - 0.15) / 0.6);
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(cx, cy); ctx.scale(sc, sc);
  ctx.beginPath(); ctx.arc(0, 0, r - 7 * u, 0, 6.283); ctx.fillStyle = 'rgba(1,22,51,0.42)'; ctx.fill();
  ctx.lineWidth = 14 * u; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.strokeStyle = 'rgba(1,22,51,0.55)'; ctx.stroke();
  if (f > 0.002) {
    const ha = -Math.PI / 2 + 6.283 * Math.min(f, 0.9999); ctx.beginPath(); ctx.arc(0, 0, r, -Math.PI / 2, ha); ctx.strokeStyle = ZA.cue; ctx.stroke();
    ctx.save(); ctx.rotate(ha); ctx.fillStyle = ZA.lime; ctx.fillRect(r - 9 * u, -2 * u, 18 * u, 4 * u); ctx.restore();   // the ref's tick at the arc head
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = ZA.fD(14 * u); ctx.letterSpacing = 3.5 * u + 'px'; ctx.fillStyle = ZA.cue; ctx.fillText('WINS', 1.75 * u, -36 * u); ctx.letterSpacing = '0px';
  ctx.font = ZA.fBR(16 * u); ctx.fillStyle = 'rgba(255,255,255,0.75)'; const flip = T >= 0.45;
  ctx.fillText(`${flip ? rc.w1 : rc.w0}W ${flip ? rc.l1 : rc.l0}L`, 0, 44 * u);
  const k = rc.w1 > rc.w0 && flip && !ZA.calm ? 1 + 0.25 * (1 - ZA.eBack((T - 0.45) / 0.18)) : 1;
  ctx.font = ZA.fD(64 * u); ctx.fillStyle = '#fff'; ctx.translate(0, 2 * u); ctx.scale(k, k); ctx.fillText(String(flip ? rc.w1 : rc.w0), 0, 0);
  ctx.restore();
}
// a pennant over a value with an optional sub-line (§2.2.10), centred on cx, top at y. o = { a, gold, stamp }: gold is NEW BEST
function zaStatPair(cx, y, label, val, sub, o, u) {
  ctx.save(); ctx.globalAlpha *= o.a ?? 1; ctx.textBaseline = 'middle';
  const ph = 22 * u, fs = 13 * u, pw = zaPennantW(ph, label, { u, fs, track: 0.12 }), s = o.stamp ?? 1;
  ctx.save(); ctx.translate(cx, y + ph / 2); ctx.scale(s, s); zaPennant(-pw / 2, -ph / 2, pw, ph, o.gold ? ZA.gold : ZA.mint, label, { u, fs, track: 0.12, ink: ZA.ink }); ctx.restore();
  ctx.font = ZA.fB(30 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  ctx.fillText(val, cx, y + ph + 24 * u - (ZA.calm ? 0 : 6 * u * (1 - (o.a ?? 1))));
  if (sub) { ctx.font = ZA.fBR(16 * u); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillText(sub, cx, y + ph + 50 * u); }
  ctx.restore();
}
// the ring and the pennant column (§4c), centred on x 1350: the ring at 196 (offline), TIME at 312 and DAMAGE at 420 (online 120 / 228)
function zaResultsRight(F, r, T, me, foe, u) {
  const cx = F.X(1350), y0 = r.rec ? 0 : -192;
  if (r.rec) {
    zaRecordRing(cx, F.Y(196), 78 * u, r.rec, T - 2.05, u);
    if (!r.flip && T >= 2.5 && r.rec.w1 > r.rec.w0) { r.flip = true; zaSfx('tab'); }
  }
  const E = (d, dur) => ZA.calm ? ZA.c01((T - d) / 0.12) : ZA.ease((T - d) / dur), b = r.best, nb = b && b.isNew && T >= 2.7;
  if (b && b.isNew && !r.stamp && T >= 2.7) { r.stamp = true; zaSfx('confirm', 0, { at: ZA.calm ? 0 : Math.max(0, 2.77 - T) * 1000 }); }   // on contact (premium B3)
  const stamp = nb && !ZA.calm ? 1 + 0.4 * (1 - ZA.eBack((T - 2.7) / 0.18, 1.6)) : 1;
  zaStatPair(cx, F.Y(312 + y0), nb ? 'NEW BEST' : 'TIME', zaClockStr(B.time), nb ? `was ${zaClockStr(b.old)}` : b && b.old ? `Best ${zaClockStr(b.old)}` : '', { a: E(2.3, 0.2), gold: nb, stamp }, u);
  if (nb && !ZA.calm && T < 3.0) {   // one gold ring from the pennant's centre
    const e = ZA.ease((T - 2.7) / 0.3); ctx.beginPath(); ctx.arc(cx, F.Y(312 + y0) + 11 * u, 40 * u * e, 0, 6.283); ctx.lineWidth = (3 - 2 * e) * u; ctx.strokeStyle = `rgba(255,212,71,${0.8 * (1 - e)})`; ctx.stroke();
  }
  zaStatPair(cx, F.Y(420 + y0), 'DAMAGE', zaNum(me.dealt), `${zaNum(me.hits)} hits \u00B7 took ${zaNum(foe.dealt)}`, { a: E(2.38, 0.2) }, u);
}
// phones (§6), on the desktop's clock and input gate: the splash bands 48 px with a 96 px marquee (skippable), then the banner from the
// left edge at y 8, a line naming the opponent, the two team rows at 40 px and one stats line, and the actions as the compact list (beside
// them on a phone held sideways, under them when it stands). No ring, no right column, no winner framing
function zaResultsC(sc, r, T, cfg, me, foe) {
  const win = r.win, word = win ? 'VICTORY' : 'DEFEAT', H = 48, L = zaLeaveL(sc);
  hot(0, 0, VW, VH, {}); window.ZA_FRAME_WIN = null;   // the winner stays centred (a window made small mid-results drops the desktop's framing)
  const band = T < ZR.band ? H * ZA.eInOut(T / ZR.band) : T < ZR.thin ? H : H * (1 - ZA.eIn((T - ZR.thin) / 0.3));
  if (band > 0.5) {
    const a = Math.min(1, band / H), drift = ZA.calm ? 0 : T * (win ? 36 : 20), pal = win ? ZA_GOLD3 : ZA_COLD3;
    ctx.fillStyle = ZA.band; ctx.fillRect(0, 0, VW, band); ctx.fillRect(0, VH - band, VW, band);
    zaMarquee(word, band + 31, 96, drift, a, pal); zaMarquee(word, VH - band + 48, 96, -drift, a, pal);
  }
  if (T < ZR.thin) { hot(0, 0, VW, VH, { click: () => zaResultsSkip(r) }); return; }
  const E = (d, dur) => ZA.calm ? ZA.c01((T - d) / 0.12) : ZA.ease((T - d) / dur), h0 = HOT.length, open = T >= ZR.gate && r.gate && !sc.leave;
  const two = VW >= 560 && VW > VH, lw = two ? Math.min(520, Math.round(VW * 0.56) - 24) : VW - 32, ru = 0.7;
  ctx.save(); ctx.globalAlpha *= 1 - L; if (!ZA.calm) ctx.translate((sc.leave && sc.leave.dir || 0) * 20 * L, 0);
  ctx.save(); ctx.globalAlpha *= E(ZR.thin, 0.32); ctx.fillStyle = 'rgba(1,22,51,0.74)'; ctx.fillRect(0, 0, VW, VH); ctx.restore();
  zaResultBanner(win, 8, 44, E(1.78, 0.32), E(1.88, 0.24), 0.56, 16);
  const ft = zaFoeTitle();
  ctx.save(); ctx.globalAlpha *= E(1.92, 0.2); ctx.font = ZA.fB(14); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillText(zaFit(win ? `You defeated ${ft}` : `${ft} won`, lw), 16, 66); ctx.restore();
  [[me, false, 1.95], [foe, true, 2.01]].forEach(([sd, isFoe, t0], k) => {
    const a = E(t0, 0.3), w = B.winner === sd.idx;
    zaTeamRow(16 - (ZA.calm ? 0 : 24 * (1 - a)), 82 + 46 * k, lw, 40, sd, { foe: isFoe, name: sd.name, bust: zaSideBust(sd), win: w, a, pop: w ? T - 2.15 : -1 }, ru);
  });
  ctx.save(); ctx.globalAlpha *= E(2.1, 0.2); ctx.font = ZA.fBR(13); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText(`${zaClockStr(B.time)} \u00B7 ${zaNum(me.hits)} hits \u00B7 ${zaNum(me.dealt)} damage`, 16, 190); ctx.restore();
  if (T >= ZR.list) {
    if (!r.list) { r.list = true; _zaMenuT.delete(sc.res); }
    const items = zaResultItems(sc, cfg), lx = two ? 16 + lw + 24 : 16, w2 = two ? VW - lx - 16 : VW - 32, ly = two ? 64 : 212;
    sc.res.sel = clamp(sc.res.sel | 0, 0, items.length - 1); if (zaRowKind(items[sc.res.sel]) === 'dis') sc.res.sel = Math.min(items.length - 1, sc.res.sel + 1);
    sc.res.place = null; sc.res.bottom = 12;
    drawMenu(items, sc.res, lx + w2 / 2, ly, w2, 60);
  }
  ctx.save(); ctx.globalAlpha *= E(2.15, 0.16);
  backButton(() => zaMenuGo(sc, () => NET.role ? netLeave('') : setScene(SetupScene), 1), { top: true, label: NET.role ? 'Leave' : 'Setup' });
  ctx.restore();
  ZA.descNow = ''; ctx.restore();
  if (!open) HOT.length = h0;   // flow R1: no tap acts before 2.2 s, or while a fight button is still held from the KO
}
// the results' input (§4d.6; flow R1): offline, then online. Enter, pad A or a click act; Esc, pad B, Backspace or a click go back.
// Space (dodge) and the right button (move 2) never act here, and nothing acts until 2.2 s and every fight button has been let go once
function zaResultsUpdate(sc, dt, cfg) {
  updateBattle(dt);
  const r = sc._rs; if (!r || sc.leave) return;
  r.gate = r.gate || zaFightInputsUp();
  if (KEYS.Space && !KEYS.Enter) { INPUT.prev.OK = INPUT.cur.OK; }
  if (MOUSE.downR && !KEYS.Escape && !KEYS.Backspace && !INPUT.cur.B) INPUT.prev.BACKK = INPUT.cur.BACKK;
  const T = (zaUiNow() - r.t0) / 1000;
  if (T < ZR.thin) { if (okHit()) zaResultsSkip(r); return; }
  if (T < ZR.gate || !r.gate) return;
  runMenu(sc.res, zaResultItems(sc, cfg), dt);
  if (backHit() && !sc.leave) zaMenuGo(sc, () => setScene(SetupScene), 1);
}
function zaResultsNet(sc) {
  const r = sc._rs; if (!r) return; r.gate = r.gate || zaFightInputsUp();
  if (KEYS.Space && !KEYS.Enter) INPUT.prev.OK = INPUT.cur.OK;
  if (MOUSE.downR && !KEYS.Escape && !KEYS.Backspace && !INPUT.cur.B) INPUT.prev.BACKK = INPUT.cur.BACKK;
  const T = (zaUiNow() - r.t0) / 1000; if (T < ZR.gate || !r.gate || sc.leave) return;
  runMenu(sc.res, zaResultItems(sc, null), 1 / 60);
  if (backHit() && !sc.leave) zaMenuGo(sc, () => netLeave(''), 1);
}

// ================================================================ the scene's update (§3d.7) ================================================================
// an exit swallows input while it plays; an armed pause row eats Esc / B (they disarm it instead of resuming); offline results take their
// own input; choose-next holds fight inputs off (zaChooseGate); everything else is ui.js / online.js's update
function zaBattleUpdate(sc, dt, up0, cfg) {
  const p = sc.pause;
  if (sc.leave) { zaSwallowMenu(); if (NET.role || B.over) { if (!NET.role) updateBattle(dt); else up0.call(sc, dt); } return; }
  if (B.paused && !NET.role) {
    if (p.sub === 'settings') {   // the settings rows (E.P3): Esc, B or Start go back to the list instead of resuming
      if (backHit() || INPUT.hit('START')) { zaPauseSub(sc, false); INPUT.prev.START = INPUT.cur.START; INPUT.prev.BACKK = INPUT.cur.BACKK; return; }
      runMenu(sc._ps || (sc._ps = { sel: 0 }), zaPauseSetItems(sc), dt); return;
    }
    if (p.arm >= 0 && (backHit() || INPUT.hit('START'))) { p.arm = -1; INPUT.prev.START = INPUT.cur.START; INPUT.prev.BACKK = INPUT.cur.BACKK; return; }
    return up0.call(sc, dt);
  }
  // online's armed Leave match: a step off it disarms; Esc, B or Start disarm instead of resuming (the link keeps ticking: no return)
  if (B.paused && NET.role && p.arm >= 0) {
    if (p.arm !== p.sel) p.arm = -1;
    else if (backHit() || INPUT.hit('START')) { p.arm = -1; INPUT.prev.START = INPUT.cur.START; INPUT.prev.BACKK = INPUT.cur.BACKK; }
  }
  if (B.over && !NET.role) return zaResultsUpdate(sc, dt, cfg);
  if (B.over && NET.role) { zaResultsNet(sc); zaSwallowMenu(); }
  zaChooseGate(sc);
  return up0.call(sc, dt);
}
// choose-next (flow R1, update side): for 0.35 s after it opens and until every fight input has been let go, OK / A and the menu
// directions do nothing (a held move, a mashed Space, the stick still pushed can't pick or spin it); WASD never navigate it; 1-6 send
// that slot out. ZA.chooseGate is true while it holds (H registers the cards' click targets once it drops)
function zaChooseGate(sc) {
  const c = B && B.choose, mine = !!c && c.side === meIdx() && !(NET.role && B.sides[c.side] && B.sides[c.side].remote);
  if (!mine) { sc._cg = null; ZA.chooseGate = false; return; }
  const now = zaUiNow(); if (!sc._cg) sc._cg = { t0: now, up: false };
  sc._cg.up = sc._cg.up || zaFightInputsUp();
  const gate = now - sc._cg.t0 < 350 || !sc._cg.up; ZA.chooseGate = gate;
  if (gate || ((KEYS.KeyW || KEYS.KeyA || KEYS.KeyS || KEYS.KeyD) && !(KEYS.ArrowUp || KEYS.ArrowDown || KEYS.ArrowLeft || KEYS.ArrowRight))) INPUT.menu = '';
  if (gate) { INPUT.prev.OK = INPUT.cur.OK; INPUT.prev.A = INPUT.cur.A; return; }
  if (KEYS.Space && !KEYS.Enter) INPUT.prev.OK = INPUT.cur.OK;   // Space is dodge, never the confirm here (as on the results)
  const team = B.sides[c.side].team;
  for (let k = 1; k <= 6; k++) if (INPUT.hit('S' + k)) {
    const m = team[k - 1]; INPUT.prev.OK = INPUT.cur.OK; INPUT.prev.A = INPUT.cur.A;
    if (m && !m.fainted) { c.sel = k - 1; zaSfx('confirm'); confirmChoose(); } else zaSfx('deny');
    break;
  }
}

// ================================================================ controls ================================================================
// the phone layout (touch rows when touch drives); update and the desktop screen are MENUS'
ControlsScene.draw = function () {
  bgFill(); const C = zaC(), s = S(); zaHeader('CONTROLS');
  const touch = zaTouch(), RH = C ? 25 : Math.max(34, 46 * s), ih = C ? 20 : Math.max(26, 32 * s), fs = C ? 12 : Math.max(13, 17 * s), x0 = C ? 16 : Math.max(26, VW * 0.06);
  const top = C ? 68 : Math.max(110, 130 * s), tw = VW - x0 * 2, cA = x0, cP = x0 + tw * (C ? 0.19 : 0.2), cK = x0 + tw * (C ? 0.47 : 0.45);
  let rows;
  if (touch) rows = [['Move', ['Left thumb stick'], null], ['Moves 1-4', ['A, B, X, Y buttons, bottom right'], null], ['Dodge jump', ['DODGE button'], null], ['Mega Evolve', ['MEGA button, when it appears'], null], ['Swap', ['Tap a party icon, bottom left'], null], ['Pause', ['MENU button, top right'], null]];
  else rows = [
    ['Move', ['xbox_ls'], ['key_w', 'key_a', 'key_s', 'key_d']], ['Camera + aim', ['xbox_rs'], ['mouse', ' click to capture']], ['Lock-on', ['xbox_rs', ' click'], ['key_tab', ' or middle mouse']],
    ['Move 1', ['xbox_a'], ['mouse_left']], ['Move 2', ['xbox_b'], ['mouse_right']], ['Move 3', ['xbox_x'], ['key_q']], ['Move 4', ['xbox_y'], ['key_e']],
    ['Dodge jump', ['xbox_lb'], ['key_space', ' or ', 'key_shift']], ['Swap', ['xbox_rb', ' hold + stick'], ['key_1', 'key_2', 'key_3', 'key_4', 'key_5', 'key_6']],
    ['Mega Evolve', ['xbox_lt', ' + ', 'xbox_rt'], ['key_f']], ['Pause', ['xbox_start'], ['key_esc', ' or P']]];
  // the glyphs as bound (PLAYER OPTIONS), with each row's alternatives joined as above (the controller's notes kept)
  if (!touch) {
    const bd = d => Object.fromEntries(zaControlRows(d).map(r => [r.label, r.glyphs])), K = bd('kb'), P = bd('pad');
    const sep = (g, s) => g.flatMap((x, i) => i ? [s, x] : [x]);
    rows = rows.map(([a, p, k]) => !ZA_CTL_ACT[a] ? [a, p, k] : [a, a === 'Swap' ? [...(P.Swap || []).slice(0, -1), ' hold + stick'] : a === 'Mega Evolve' ? sep(P[a] || [], ' + ') : P[a] || p,
      K[a] ? (/^(Lock-on|Dodge jump|Pause)$/.test(a) ? sep(K[a], ' or ') : K[a]) : k]);
  }
  ZA.track = 2;
  text('ACTION', cA, top - (C ? 12 : RH * 0.7), fs * 0.9, 'rgba(255,255,255,0.7)', 'left', null); if (!touch) { text('CONTROLLER', cP, top - (C ? 12 : RH * 0.7), fs * 0.9, ZA.val, 'left', null); text('KEYBOARD + MOUSE', cK, top - (C ? 12 : RH * 0.7), fs * 0.9, ZA.val, 'left', null); } else text('TOUCH', cP, top - (C ? 12 : RH * 0.7), fs * 0.9, ZA.val, 'left', null);   // the column heads in one tone (stage-up green is no side or heading colour: §1.2)
  ZA.track = 0;
  rows.forEach(([a, p, k], i) => {
    const y = top + i * RH + RH / 2;
    if (i % 2 === 0) { zaRR(x0 - 8, y - RH / 2 + 1, tw + 16, RH - 2, 8); ctx.fillStyle = 'rgba(4,28,72,0.35)'; ctx.fill(); }
    text(a, cA, y, fs, '#fff', 'left', null);
    if (touch) text(p[0], cP, y, fs, ZA.val, 'left', null);
    else { iconRow(p, cP, y, ih, fs * 0.9, '#d8f4ff'); if (k) iconRow(k, cK, y, ih, fs * 0.9, '#d8f4ff'); }
  });
  let y = top + rows.length * RH + (C ? 12 : 18 * s);
  if (!C) {
    text('Hold a move button to fire it the moment its cooldown ends. Pressing a little early is buffered.', VW / 2, y, fs, 'rgba(255,255,255,0.85)', 'center', null); y += 36 * s;
    const pads = INPUT.pads || [];
    // M.P0 (flow R18): no pad is a normal state, not an error: secondary ink, not pink (M.P3 turns it into a pennant)
    if (!pads.length && !touch) text('Controller: none connected (optional)', VW / 2, y, fs, 'rgba(255,255,255,0.65)', 'center', null);
    pads.forEach((p, i) => { text(`Pad ${i + 1}: ${p.id.slice(0, 50)} [${p.mapping || 'non-standard'}]`, VW / 2, y + i * 28 * s, fs, p.mapping === 'standard' ? '#7cf0a4' : ZA.gold, 'center', null); });
  }
  hint(''); backButton(() => setScene(this.back || MenuScene), { top: C });
};

// ================================================================ battle setup, phone layout ================================================================
// Real pixels (zaC): the rows left, the arena card (compact) and both teams right. Both rows in fight order with LEAD on both leads (as
// on the desktop), the side colours, names ellipsized by width. The profile chip stays here: phones have no trainer card to open Profile
const _SetupDraw = SetupScene.draw;
SetupScene.draw = function () {
  if (!zaC()) return _SetupDraw.call(this);
  const st = this.st; st.place = null;   // the desktop's row placement must not reach the phone's list
  bgFill(); zaHeader('BATTLE SETUP');
  const chipW = 132; profileChip(VW - chipW - 10, 5, chipW, 40, SetupScene);
  const mx = 10, lw = Math.min(330, VW * 0.46), top = 52;
  st.bottom = 6;
  drawMenu(this.items(), st, mx + lw / 2, top, lw, 56);
  const x0 = mx + lw + 14, pw = VW - x0 - 10, tr = TRAINERS[st.opp], mine = savedTeams()[st.team], lead = clamp(st.lead | 0, 0, Math.max(0, mine.mons.length - 1));
  const ar = st.arena < 0 ? null : ARENAS[st.arena], ah = 80;
  zaArenaCard(ar, x0, top, pw, ah, WEATHERS[st.weather] || '', { compact: true, t: zaUiNow() / 1000, key: 'phone', st });
  const rowH = 86, step = Math.min(pw / 6, 60), ps = Math.min(step - 6, 46);
  const row = (label, name, col, mons, y) => {
    ctx.fillStyle = col; zaRR(x0, y + 2, 5, 14, 2.5); ctx.fill();
    text(label, x0 + 12, y + 9, 13, '#fff', 'left', '#000'); text(name, x0 + pw, y + 9, 10, 'rgba(255,255,255,0.7)', 'right', null, 'Silkscreen');
    mons.slice(0, 6).forEach((m, i) => {
      const x = x0 + i * step, yy = y + 20, on = i === 0, sp = DEX.species[toId(m.species)];
      portraitTile(toId(m.species), x, yy, ps, on ? '#fff' : 'rgba(255,255,255,0.3)');
      if (on) zaPennant(x - 2, yy + 3, null, 13, ZA.mint, 'LEAD', { u: 0.62, fs: 8, track: 0.1 });
      ctx.save(); ctx.font = ZA.fB(11); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = on ? '#fff' : '#e8f4ff';
      ctx.fillText(zaFit(sp ? zaName(sp) : m.species, step - 2), x + ps / 2, yy + ps + 9); ctx.restore();
    });
  };
  row('YOU', zaYouName(), ZA.youB, leadFirst(mine.mons, lead), top + ah + 8);
  row(tr.name.toUpperCase(), zaPk(tr.title).toUpperCase(), ZA.foeA, tr.team, top + ah + 8 + rowH);
  backButton(() => setScene(MenuScene));
};

// ================================================================ shared small widgets ================================================================
// a button as an option row (VISUAL-PLAN §2.1, §2.4): idle 10% white, hover 18%, disabled 5% with its label at 35%; no border, no glow.
// o.on is a chosen option (a pose, a tab, a sort column, the trainer in use), not the focus, so it is the lit state: litA → litB at 0.92
// with a white label. The #fefefe slab stays drawMenu's focused row alone (at most one white slab: §2.4). A destructive one (o.danger)
// is coral (ZA.foeD, ZA.foe on hover or armed). o.iconOnly is an inline glyph button: the glyph alone, a disc r 16u under it on hover
// (coral for a destructive one, lit when on), never a box. Labels default to 20u (§1.3: small buttons).
// o.icon (a Phosphor glyph), o.iconOnly, o.size (font px), o.isize (glyph px), o.r, o.dis, o.hotDis, o.wheel, o.hover
function zaBtn(x, y, w, h, label, fn, o = {}) {
  const C = zaC(), u = C ? 1 : zaFrame().u, hov = !o.dis && overRect(x, y, w, h), r = o.r ?? Math.min(8 * u, h / 2), lit = !!o.on && !o.danger && !o.dis;
  // o.foc: the keyboard / pad focus is on it: the #fefefe slab and ink (§2.4), so a pad's focus looks as a mouse's hover-focus does
  const foc = !!o.foc && !o.dis && !o.danger && !o.iconOnly;
  const col = o.dis ? 'rgba(255,255,255,0.35)' : foc ? ZA.inkL : '#fff', isz = o.isize || Math.min(h * 0.55, (C ? 24 : 20) * u);
  if (o.iconOnly && o.icon) {
    const cx = x + w / 2, cy = y + h / 2;
    if (!o.dis && (hov || o.armed || lit)) { ctx.beginPath(); ctx.arc(cx, cy, Math.min(16 * u, w / 2, h / 2), 0, 6.283); ctx.fillStyle = o.danger ? ZA.foe : lit ? ZA.litA : 'rgba(255,255,255,0.12)'; ctx.fill(); }
    ZI.draw(ctx, o.icon, cx, cy, isz, col);
    if (!o.dis || o.hotDis) hot(x, y, w, h, { click: fn, wheel: o.wheel, hover: o.hover });
    return;
  }
  zaRR(x, y, w, h, r);
  if (foc) { ctx.fillStyle = ZA.rowOn; ctx.fill(); }
  else if (lit) { const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, ZA.litA); g.addColorStop(1, ZA.litB); ctx.save(); ctx.globalAlpha *= 0.92; ctx.fillStyle = g; ctx.fill(); ctx.restore(); }
  else { ctx.fillStyle = o.dis ? ZA.dis : o.danger ? (o.armed || hov ? ZA.foe : ZA.foeD) : ZA.row; ctx.fill(); if (!o.dis && !o.danger) zaHovFill(zaHovK(x, y, hov)); }
  const fs = o.size || (C ? Math.max(11, Math.min(16, h * 0.38)) : Math.min(20 * u, h * 0.5)), lb = zaPk((typeof ZA_LABEL !== 'undefined' && ZA_LABEL[label]) || label);   // the originals' caps labels in proper case (§2.6)
  ctx.save(); ctx.font = ZA.fB(fs); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle'; ctx.fillStyle = col;
  if (o.icon && !lb) ZI.draw(ctx, o.icon, x + w / 2, y + h / 2, isz, col);
  else if (o.icon) { const gap = 6 * u, t = zaFit(lb, w - isz - gap - 16 * u), tw = ctx.measureText(t).width, sx = x + w / 2 - (isz + gap + tw) / 2; ZI.draw(ctx, o.icon, sx + isz / 2, y + h / 2, isz, col); ctx.textAlign = 'left'; ctx.fillText(t, sx + isz + gap, y + h / 2 + 1); }
  else if (lb) { ctx.textAlign = 'center'; ctx.fillText(zaFit(lb, w - 12 * u), x + w / 2, y + h / 2 + 1); }
  ctx.restore();
  if (!o.dis || o.hotDis) hot(x, y, w, h, { click: fn, wheel: o.wheel, hover: o.hover });
  else hot(x, y, w, h, { dis: true, click: () => zaSfx('deny') });   // K1.1 (ui-code #4, R2): a disabled button blocks what is under it
}
// The message line (flow R18): in the description's place (y 754) for 2.2 s; it replaces that frame's description (§2.3). Coral for a
// rejected action; zaToast(s, true) is the mint variant for a done one ("Copied", "Team deleted", "Saved")
const ZT = { s: '', t: 0, ok: false };
function zaToast(s, ok = false) { ZT.s = s; ZT.ok = !!ok; ZT.t = zaUiNow(); }
function zaToastDraw() {
  const age = zaUiNow() - ZT.t, a = 1 - age / 2200; if (a <= 0 || !ZT.s) return;
  const C = zaC(), E = zaEdges(), u = C ? 1 : E.u, h = C ? 30 : 40 * u, y = C ? VH - 52 + h / 2 : E.B - 110 * u, s = zaPk(ZT.s);
  zaMsgLine(s, VW / 2, y, C ? 0.64 : u, Math.min(1, age / 100, a * 5.5), ZT.ok);   // in over 100 ms, out from 1.8 s
  ZA.descNow = '';
}

// ================================================================ teams list ================================================================
// B.P1 (docs/improve/PLAN.md UI-15; VISUAL-PLAN §4.2 Teams and Trainer teams; visual-builder §3; flow-audit R5, R13). Desktop: za_tm's list
// (x 96-656, seven 72u slots on an 88u pitch, 120-720) beside the selected team's card (720-1440 x 120-616: the white strip, the trainer
// and the team as a live 3D group shot (R3D.teamShot), six member cards), the one primary bar (640-720: BATTLE WITH THIS TEAM), the tab
// bar My teams · Trainer teams (Q / E, LB / RB). Back goes where Teams was opened from (the menu, Setup or Online). Phones keep the
// B.P0 list (zaTeamsDrawC) with the trainer teams one row away.
// B.P0 (visual-builder §2.6), kept: names whole, ellipsized by width (B6); the trash only while there are 2+ teams (B5); Esc, B or a
// right-click disarms an armed row before it leaves (ui-code #12); glyph + verb prompts with DEL for Delete (B2)
// a quiet exit (zaMenuGo without its confirm / back sound): the caller plays its own (a tab, the primary bar's)
function zaBGo(st, fn, dir, sfx) { if (st.leave) return; if (sfx) zaSfx(sfx); st.leave = { t0: zaUiNow(), fn, dir }; }
// the species grid's list (SpeciesPicker), measured once the sprite table has it
let _zaDex = null;
function zaDexList() {
  if (_zaDex) return _zaDex;
  const base = {}; for (const id in DEX.species) { const n = DEX.species[id].num; if (n > 0 && id !== 'flowery' && (!base[n] || id.length < base[n].length)) base[n] = id; }
  const all = [...Object.values(base), ...PICKER_FORMS].filter(id => SPRITES[DEX.species[id]?.sprite]).sort((a, b) => DEX.species[a].num - DEX.species[b].num);
  if (all.length > 100) _zaDex = all; return all;
}
// Battle setup's lead for team ti (its saved lead when Setup uses that team, else slot 0), clamped into the team
function zaLeadOf(ti, team) {
  const sv = STORE.get('setup', null), n = Math.max(1, ((team && team.mons) || []).length);
  return sv && (sv.team | 0) === ti ? clamp(sv.lead | 0, 0, n - 1) : 0;
}
// a party change keeps Battle setup's lead on the same Pokémon: map(old slot) -> new slot (null: it left the team, the lead goes to 0)
function zaLeadMap(ti, map) {
  const fix = o => { if (!o || (o.team | 0) !== ti) return; const j = map(o.lead | 0); o.lead = j == null ? 0 : j; };
  const sv = STORE.get('setup', null); if (sv) { fix(sv); STORE.set('setup', sv); } fix(SetupScene.st);
}
const zaTeamName = t => { const names = new Set(t.map(x => x.name)); let k = t.length + 1; while (names.has('Team ' + k)) k++; return 'Team ' + k; };
// flow R13 (3): a new team opens the species grid straight away; Back from the grid lands in the editor
function zaNewTeam() { const t = savedTeams(); t.push({ name: zaTeamName(t), mons: [blankSet()] }); saveTeams(t); setScene(SpeciesPicker(EditScene(t.length - 1), 0)); }
// flow R13 (1): six distinct species from the grid's list, each blankSet, at the rounded average level of Setup's current opponent
function zaRandomTeam() {
  const all = zaDexList(), sv = STORE.get('setup', null), tr = TRAINERS[clamp(((sv && sv.opp) ?? SetupScene.st.opp) | 0, 0, TRAINERS.length - 1)], lv = clamp(Math.round(zaLvAvg(tr.team)), 1, 100);
  const pick = new Set(); while (pick.size < Math.min(6, all.length)) pick.add(all[Math.random() * all.length | 0]);
  const t = savedTeams(); t.push({ name: zaTeamName(t), mons: [...pick].map(id => ({ ...blankSet(id), level: lv })) }); saveTeams(t); return t.length - 1;
}
const zaOppLv = () => { const sv = STORE.get('setup', null), tr = TRAINERS[clamp(((sv && sv.opp) ?? SetupScene.st.opp) | 0, 0, TRAINERS.length - 1)]; return clamp(Math.round(zaLvAvg(tr.team)), 1, 100); };
TeamsScene.items = function () {
  // team rows: Enter edits (the list's own confirm); the action rows are the primary bar's (zaPress flashes it, then a quiet exit)
  const st = this.st, teams = savedTeams(), C = zaC(), go = fn => () => C ? fn() : zaMenuGo(st, fn, -1), goQ = fn => () => C ? fn() : zaBGo(st, fn, -1);
  return [
    ...teams.map((t, i) => ({ label: t.name, value: '', team: i, act: go(() => setScene(EditScene(i))) })),
    { label: C ? '+ New team' : 'New team', ghost: 'ph-plus', primary: !C, bar: 'START A NEW TEAM', desc: 'Start an empty team and pick its first Pok\u00E9mon from the Pok\u00E9dex.', act: goQ(zaNewTeam) },
    { label: C ? '+ Random team' : 'Random team', ghost: 'ph-shuffle', primary: !C, bar: 'ROLL A RANDOM TEAM', desc: 'Six random Pok\u00E9mon at your opponent\u2019s level, ready to edit.', act: goQ(() => setScene(EditScene(zaRandomTeam()))) },
    ...(C ? [{ label: '+ Copy a trainer team', act: () => setScene(CopyScene) }] : []),
  ];
};
// flow R5: Teams remembers where it was opened from (Setup or Online; the menu means none) across its visits to the editor and the tab
{ const enter0 = TeamsScene.enter;
  TeamsScene.enter = function () {
    const p = ZA.prev;
    if (p === MenuScene) this.back = null;
    else if (p === SetupScene || (typeof OnlineScene !== 'undefined' && p === OnlineScene)) this.back = p;
    return enter0 ? enter0.apply(this, arguments) : undefined;
  };
}
function zaTeamsLeave(sc) { const to = sc.back || MenuScene; if (zaC()) setScene(to); else zaMenuGo(sc.st, () => setScene(to), 1); }
// flow R13 (2): the primary bar sets Battle setup's team and opens Setup with the cursor on FIGHT! (a team it already used keeps its lead)
function zaBattleWith(st, i) {
  zaPress(st, () => zaBGo(st, () => {
    const sv = STORE.get('setup', null) || {}, lead = (sv.team | 0) === i ? sv.lead | 0 : 0;
    Object.assign(sv, { team: i, lead }); STORE.set('setup', sv); Object.assign(SetupScene.st, { team: i, lead }); setScene(SetupScene);
  }, -1));
}
TeamsScene.update = function (dt) {
  const st = this.st; if (st.leave) return;
  const items = this.items(), teams = savedTeams(), C = zaC(); st.sel = clamp(st.sel | 0, 0, items.length - 1);
  if (st.del !== st.sel) st.del = -1; runMenu(st, items, dt); if (st.del !== st.sel) st.del = -1;
  if (st.leave) return;
  if (!C && (INPUT.hit('TABL') || INPUT.hit('TABR'))) return zaBGo(st, () => setScene(CopyScene), -1, 'tab');
  const it = items[st.sel];
  if (!C && it && it.team != null && (INPUT.hit('Y') || INPUT.hit('MEGA'))) return zaBattleWith(st, it.team);
  if ((INPUT.hit('X') || INPUT.hit('DEL')) && st.sel < teams.length) this.del(st.sel, INPUT.usingPad ? 'pad' : 'key');
  if (backHit()) { if (st.del >= 0) st.del = -1; else zaTeamsLeave(this); }
};
// two presses: the first arms the row (deny, VISUAL-PLAN §1.8), the second deletes it. by: what armed it ('pad', 'key', 'mouse'), for the
// line. Battle setup stores its team as an index, so a delete above it moves it down one and keeps it on the same team (T14); the rows
// below start one pitch low and follow up
TeamsScene.del = function (i, by = 'mouse') {
  const st = this.st, teams = savedTeams();
  if (teams.length < 2) { zaToast('You need at least one team.'); zaSfx('deny'); st.del = -1; return; }
  if (st.del !== i) { st.del = i; st.delBy = by; st._arm = zaUiNow(); zaSfx('deny'); zaHaptic('arm'); return; }
  teams.splice(i, 1); saveTeams(teams); st.del = -1; st.sel = Math.max(0, i - 1); zaSfx('delete');
  const fix = o => { if (!o) return; const t = o.team | 0; if (t > i) o.team = t - 1; else if (t === i) { o.team = 0; o.lead = 0; } };
  const sv = STORE.get('setup', null); if (sv) { fix(sv); STORE.set('setup', sv); } fix(SetupScene.st);
  if (st._py) { const u = zaFrame().u; for (let k = i; k < teams.length + 3; k++) st._py[k] = 88 * u; }
  zaToast('Team deleted.', true);
};

// ---- the list, the card, the member cards (desktop; Teams and Trainer teams share them) ----
// rows: [{ name, sub, mons, lead, ghost (a glyph: an action row), icon(x, y, s), inUse, trash, armed, lv (a pennant on a ghost), act }].
// za_tm's states (§2.4): idle 10%, hover 18%, the selected row the white slab (coral when armed) with the lime chevron; the slab
// crossfades over ~100 ms (τ 35 ms). o: { del(i) (the trash), pulse ({ i, t }: a fresh copy, mint 0.35 → 0 over 600 ms) }
function zaTeamList(F, st, rows, V, o = {}) {
  const u = F.u, E = V.E, dt = zaDt(), now = zaUiNow(), n = rows.length, x0 = F.X(96), w = 560 * u, h = 72 * u, pad = INPUT.usingPad;
  st.sel = clamp(st.sel | 0, 0, Math.max(0, n - 1));
  let off = st.off | 0; if (st.sel < off) off = st.sel; if (st.sel > off + 6) off = st.sel - 6; st.off = off = clamp(off, 0, Math.max(0, n - 7));
  const wheel = d => { if (now - (st._whT || 0) < 90) return; st._whT = now; const s = clamp(st.sel + Math.sign(d), 0, n - 1); if (s !== st.sel) { st.sel = s; zaSfx('move'); } };
  let cur = null;
  for (let k = 0; k < 7; k++) {
    const i = off + k, r = rows[i], a = E(0.04 + k * 0.04, 0.24), dx = ZA.calm ? 0 : -(1 - a) * 32 * u;
    const py = st._py[i] = Math.abs(st._py[i] || 0) < 0.3 ? 0 : (st._py[i] || 0) * Math.exp(-dt / 0.07);
    const x = x0 + dx, y = F.Y(120 + k * 88) + py;
    ctx.save(); ctx.globalAlpha *= a;
    if (!r) { zaRR(x, y, w, h, 8 * u); ctx.fillStyle = ZA.empty; ctx.fill(); ctx.restore(); continue; }
    const sel = i === st.sel, hov = !sel && overRect(x, y, w, h), armed = !!r.armed;
    const want = sel ? 1 : 0, on0 = st._on[i] ?? want, on = st._on[i] = ZA.calm ? want : on0 + (want - on0) * (1 - Math.exp(-dt / 0.035));
    zaRR(x, y, w, h, 8 * u); ctx.fillStyle = r.ghost ? ZA.ghost : ZA.row; ctx.fill(); zaHovFill(zaHovK(x, y, hov));
    if (on > 0.01) { ctx.save(); ctx.globalAlpha *= on; zaSlabPath(x, y, w, h, u); ctx.fillStyle = armed ? ZA.foe : ZA.rowOn; ctx.fill(); ctx.restore(); }
    if (o.pulse && o.pulse.i === i) { const p = 1 - (now - o.pulse.t) / 600; if (p > 0 && p <= 1) { ctx.save(); ctx.globalAlpha *= 0.35 * p; zaSlabPath(x, y, w, h, u); ctx.fillStyle = ZA.mint; ctx.fill(); ctx.restore(); } }
    const W = on > 0.5 && !armed, ink = W ? ZA.inkL : '#fff', sx = x + 12 * u, sy = y + 8 * u, ss = 56 * u;
    // the icon square: the lead's HOME portrait, a trainer's face, or an action's glyph
    zaRR(sx, sy, ss, ss, 4 * u); ctx.fillStyle = r.ghost ? (W ? ZA.sqW : 'rgba(255,255,255,0.08)') : W ? ZA.sqW : armed ? 'rgba(255,255,255,0.22)' : ZA.slabD; ctx.fill();
    if (r.ghost) ZI.draw(ctx, r.ghost, sx + ss / 2, sy + ss / 2, 26 * u, ink);
    else if (r.icon) r.icon(sx, sy, ss);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
    const showTrash = !!r.trash && !armed && (sel || overRect(x, y, w, h)) && !pad, tx = x + 84 * u;   // armed: the row's own [DEL] Delete takes the click
    if (r.ghost) {   // an action row: its label, vertically centred (and Random team's level pennant)
      let lx = tx; if (r.lv) lx += zaLvPen(tx, y + 25 * u, 22 * u, String(r.lv), W ? ZA.mint : 'rgba(255,255,255,0.16)', W ? ZA.penInk : '#fff', u) + 12 * u;
      ctx.font = ZA.fB(26 * u); ctx.fillStyle = W ? ZA.inkL : 'rgba(255,255,255,0.75)'; ctx.fillText(zaFit(zaPk(r.name), x + w - 16 * u - lx), lx, y + h / 2 + u);
    } else if (armed) {   // the question in the row; the second press's glyph at the right end
      const gl = pad ? 'xbox_x' : 'key_delete', gh = 28 * u, gw = iconW(gl, gh); ctx.font = ZA.fB(22 * u); const vw = zaW('Delete', ctx.font), rx = x + w - 16 * u;
      ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.fillText('Delete', rx, y + h / 2 + u); icon(gl, rx - vw - 8 * u - gw, y + h / 2, gh, 'left');
      ctx.font = ZA.fB(24 * u); ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.fillText(zaFit(`Delete \u201C${zaPk(r.name)}\u201D?`, rx - vw - 24 * u - gw - tx), tx, y + h / 2 + u);
    } else {
      // za_tm's pennant over the name: the team's levels; the in-use mark after it; the name; the party strip at the right end
      const lv = zaLvList(r.mons), lo = lv.length ? Math.min(...lv) : 50, hi = lv.length ? Math.max(...lv) : 50;
      let px = tx + zaLvPen(tx, y + 10 * u, 22 * u, lo === hi ? String(lo) : lo + '\u2013' + hi, W ? ZA.mint : 'rgba(255,255,255,0.16)', W ? ZA.penInk : '#fff', u) + 12 * u;
      if (r.inUse) { ZI.draw(ctx, 'ph-check', px + 8 * u, y + 21 * u, 16 * u, W ? ZA.inkT : ZA.cue); ctx.font = ZA.fBR(15 * u); ctx.fillStyle = W ? 'rgba(46,45,50,0.7)' : 'rgba(255,255,255,0.85)'; ctx.fillText('In use', px + 20 * u, y + 21 * u + u); }
      const want2 = x + w - (showTrash ? 52 : 16) * u, sx0 = st._sx && st._sx[i] != null ? st._sx[i] : want2; (st._sx || (st._sx = {}))[i] = ZA.fol(sx0, want2, 0.07, dt);
      const mons = (r.mons || []).slice(0, 6), pr = st._sx[i], ps = 34 * u;
      mons.forEach((m, j) => { const im = portrait(toId(m.species)); if (im && im.naturalWidth) ctx.drawImage(im, pr - (mons.length - j) * 38 * u + 4 * u, y + 36 * u - ps / 2, ps, ps); });
      const nameR = pr - mons.length * 38 * u - 12 * u;
      ctx.font = ZA.fB(26 * u); ctx.fillStyle = ink; ctx.fillText(zaFit(zaPk(r.name), nameR - tx), tx, y + 51 * u + u);
      if (r.sub) { const nw = zaW(zaFit(zaPk(r.name), nameR - tx), ctx.font); ctx.font = ZA.fBR(16 * u); ctx.fillStyle = W ? 'rgba(46,45,50,0.65)' : 'rgba(255,255,255,0.65)'; ctx.fillText(zaFit(r.sub, nameR - tx - nw - 10 * u), tx + nw + 10 * u, y + 52 * u + u); }
    }
    ctx.restore();
    hot(x, y, w, h, { hover: () => { if (!zaTouch() && st.sel !== i) st.sel = i; }, click: () => { st.sel = i; if (r.act) r.act(); }, wheel });
    if (armed && o.del) hot(x + w - 160 * u, y, 160 * u, h, { click: () => o.del(i), wheel });
    if (showTrash && o.del) {   // registered after the row, so resolveHot's reverse scan gives it the click
      const tcx = x + w - 28 * u, tcy = y + 36 * u, th = overRect(tcx - 18 * u, tcy - 24 * u, 36 * u, 48 * u);
      ctx.save(); ctx.globalAlpha *= a;
      if (th) { ctx.beginPath(); ctx.arc(tcx, tcy, 16 * u, 0, 6.283); ctx.fillStyle = W ? 'rgba(46,45,50,0.10)' : 'rgba(255,255,255,0.12)'; ctx.fill(); }
      ZI.draw(ctx, 'ph-trash', tcx, tcy, 20 * u, th ? ZA.foe : armed ? '#fff' : W ? ZA.inkL : '#fff', th || armed ? 1 : W ? 0.6 : 0.7);
      ctx.restore();
      hot(tcx - 18 * u, tcy - 24 * u, 36 * u, 48 * u, { click: () => { st.sel = i; o.del(i); }, wheel });
    }
    if (sel) cur = { y: y + h / 2, a, dx, top: y, bot: y + h };
  }
  if (cur) {   // one lime chevron; it pops where the selection lands (140 ms easeOutBack from 0.6) and bobs 3u
    if (!st._cur || st._cur.sel !== st.sel) st._cur = { sel: st.sel, t: now };
    const p = ZA.calm ? 1 : ZA.eBack((now - st._cur.t) / 140), bob = ZA.calm ? 0 : 3 * u * ZA.breathe(now / 1000, 1.2);
    zaCursor(F.X(106) + cur.dx - bob, cur.y, 'right', 40 * u * (0.6 + 0.4 * p), cur.a * E(0.36, 0.18));
    zaCues(F.X(276), cur.top - 2 * u, cur.bot + 2 * u, st.sel > 0, st.sel < n - 1, u, cur.a * ZA.c01((now - st._cur.t) / 120));
  }
  if (n > 7) {   // the rail at x 80 (not cyan: the accent is the primary bar's)
    const ty = F.Y(120), th = 600 * u, kh = Math.max(24 * u, th * 7 / n), ky = ty + (th - kh) * off / (n - 7);
    zaRR(F.X(80), ty, 3 * u, th, 1.5 * u); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
    zaRR(F.X(80), ky, 3 * u, kh, 1.5 * u); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
  }
}
// a member card (2 × 3 under the group shot): the HOME portrait on its type's pastel, the name, the Lv. pill (O1: lvPill / lvText),
// the type discs, the four move types as small rhombi (the team's coverage at a glance), the held item; LEAD on the lead. An empty slot
// is a 5% card with a + (o.add: a target)
function zaMemberCard(m, x, y, w, h, u, o = {}) {
  zaRR(x, y, w, h, 8 * u); ctx.fillStyle = m ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.05)'; ctx.fill(); zaHovFill(zaHovK(x, y, !!o.hov), 0.11);
  if (!m) { if (o.add) ZI.draw(ctx, 'ph-plus', x + w / 2, y + h / 2, 24 * u, '#fff', o.hov ? 0.7 : 0.35); return; }
  const id = toId(m.species), sp = DEX.species[id], types = (sp && sp.types) || [], ps = 64 * u, px = x + 8 * u, py = y + (h - ps) / 2;
  zaPastel(px, py, ps, ps, types[0] || 'Normal', 4 * u);
  const im = portrait(id); if (im && im.naturalWidth) ctx.drawImage(im, px + 2 * u, py + 2 * u, ps - 4 * u, ps - 4 * u);
  ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
  const tx = px + ps + 12 * u, rx = x + w - 10 * u;
  ctx.font = ZA.fB(19 * u); ctx.fillStyle = '#fff'; ctx.fillText(zaFit(sp ? zaName(sp) : m.species, rx - tx), tx, y + 19 * u + u);
  const lv = 'Lv. ' + (m.level || 50), lf = ZA.fB(13 * u), lw = zaW(lv, lf) + 12 * u, ly = y + 41 * u;
  zaRR(tx, ly - 9 * u, lw, 18 * u, 4 * u); ctx.fillStyle = ZA.lvPill; ctx.fill();
  ctx.font = lf; ctx.textAlign = 'center'; ctx.fillStyle = ZA.lvText; ctx.fillText(lv, tx + lw / 2, ly + u);
  let bx = tx + lw + 6 * u + 9 * u; types.forEach(t => { zaTypeBadge(t, bx, ly, 18 * u, false); bx += 21 * u; });
  let mx = tx + 7 * u; (m.moves || []).forEach(mid => { const mv = DEX.moves[mid]; if (mv) { zaRhombus(mv.type, mx, y + 63 * u, 7 * u, null, u); mx += 17 * u; } });
  if (m.item) zaItemSq(m.item, rx - 12 * u, y + h - 20 * u, 26 * u, ZA.slabD, u);
  ctx.restore();
  if (o.lead) zaPennant(x - 4 * u, y + 4 * u, null, 18 * u, ZA.mint, 'LEAD', { u, fs: 11 * u, track: 1 / 11 });
}
// the team group shot in the card (R3D.teamShot, slot 'teams'): the trainer with the team in fight order on Z-A's portrait pastel, live;
// true once drawn (the caller cut its hole). false while it loads, or once it threw (zaShotOn): the 2D stand-in shows
function zaTeamsShot(trainer, mons, lead, x, y, w, h, r) {
  if (!zaShotOn()) return false;
  const ord = mons.length ? [lead, ...mons.map((_, k) => k).filter(k => k !== lead)].map(k => mons[k]) : [];
  const tc = TYPE_COLOR[(DEX.species[toId((ord[0] || {}).species || '')] || {}).types?.[0]] || '#a8a878';
  try { return !!R3D.teamShot('teams', { trainer: zaShotTrainer(trainer), team: ord.map(m => toId(m.species)), mirror: false, rect: { x, y, w, h }, radius: r, bg: [zaMix(ZA.pastT, tc, 0.16), zaMix(ZA.pastB, tc, 0.3)] }); }
  catch (e) { ZA.shotErr = true; console.error('[UI] R3D.teamShot failed; the 2D stand-in shows', e); return false; }
}
// the shot's 2D stand-in: the pastel, the trainer's bust on the left, the team's HOME art in a row
function zaTeamsShotFlat(trainer, mons, x, y, w, h, r, u) {
  const tp = (DEX.species[toId((mons[0] || {}).species || '')] || {}).types?.[0] || 'Normal';
  zaPastel(x, y, w, h, tp, r);
  ctx.save(); zaRR(x, y, w, h, r); ctx.clip();
  const src = trainer.cpu ? zaBustSrc(cpuAvatar(trainer.id), trainer.sprite, trainer.id) : zaBustSrc(profileAvatar());
  if (src && !zaBust(src, x + 120 * u, y + h + 4 * u, h * 1.05, 'r')) zaBustBlank(x + 120 * u, y + h, h * 0.9);
  const n = Math.min(6, mons.length), s = Math.min(96 * u, (w - 260 * u) / Math.max(1, n));
  mons.slice(0, 6).forEach((m, k) => { const im = portrait(toId(m.species)); if (im && im.naturalWidth) ctx.drawImage(im, x + 240 * u + k * s, y + h - s - 18 * u, s, s); });
  ctx.restore();
}
// the selected team's card (720-1440 x 120-616): the white strip (o.kicker small, the name, the count and levels at the right), the
// slabD body holding the group shot (736-1424 x 184-424) and six member cards (2 rows of 3 at 440 and 528, 224 × 80). A selection
// change slides the strip's words 8u along the travel and fades the member cards in, 25 ms apart. o: { name, kicker, mons, lead,
// trainer, ghost, ghostLine, a, flat, onStrip, onMember(k), onAdd, key }
function zaTeamPanel(F, st, o) {
  const u = F.u, now = zaUiNow(), a = o.a, x = F.X(720) + (ZA.calm ? 0 : (1 - a) * 32 * u), y = F.Y(120), w = 720 * u, r = 14 * u, sh = 48 * u, bb = F.Y(616);
  if (!st._card || st._card.key !== o.key) st._card = { key: o.key, t: st._card ? now : -1e9, d: st._card && st._card.sel > st.sel ? -1 : 1, sel: st.sel };
  const ca = ZA.calm ? 1 : ZA.ease((now - st._card.t) / 120), sdx = (1 - ca) * 8 * u * st._card.d;
  ctx.save(); ctx.globalAlpha *= a;
  ctx.beginPath(); ctx.roundRect(x, y, w, sh, [r, r, 0, 0]); ctx.fillStyle = '#fefefe'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y + sh, w, bb - y - sh, [0, 0, r, r]); ctx.fillStyle = ZA.slabD; ctx.fill();
  // the strip
  ctx.save(); ctx.globalAlpha *= ZA.calm ? 1 : 0.4 + 0.6 * ca; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
  const mons = (o.mons || []).slice(0, 6), rt = mons.length ? `${mons.length} Pok\u00E9mon \u00B7 ${zaLvRange(mons)}` : '';
  ctx.font = ZA.fB(17 * u); const rw = rt ? zaW(rt, ctx.font) : 0; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(46,45,50,0.65)'; if (rt) ctx.fillText(rt, x + w - 24 * u + sdx, y + sh / 2 + u);
  ctx.textAlign = 'left'; let tx = x + 24 * u + sdx;
  if (o.kicker) { ctx.font = ZA.fB(17 * u); ctx.fillStyle = 'rgba(46,45,50,0.6)'; const k = zaFit(zaPk(o.kicker), 220 * u); ctx.fillText(k, tx, y + sh / 2 + u); tx += zaW(k, ctx.font) + 10 * u; }
  ctx.font = ZA.fB(28 * u); ctx.fillStyle = ZA.inkL; ctx.fillText(zaFit(zaPk(o.name || ''), x + w - 48 * u - rw - (tx - sdx - x) - 24 * u), tx, y + sh / 2 + u);
  ctx.restore();
  if (o.onStrip) { const hv = overRect(x, y, w, sh); if (hv) { ctx.fillStyle = 'rgba(46,45,50,0.25)'; ctx.fillRect(x + 24 * u, y + sh - 6 * u, Math.min(w - 48 * u, 300 * u), 2 * u); } hot(x, y, w, sh, { click: o.onStrip }); }
  // the group shot (or its stand-in; a ghost row: the pastel with the action's glyph)
  const gx = x + 16 * u, gy = F.Y(184), gw = 688 * u, gh = 240 * u, gr = 10 * u;
  if (o.ghost) {
    zaPastel(gx, gy, gw, gh, 'Normal', gr); ZI.draw(ctx, o.ghost, gx + gw / 2, gy + gh / 2 - 16 * u, 64 * u, ZA.inkL, 0.4);
    ctx.save(); ctx.font = ZA.fB(20 * u); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(46,45,50,0.6)'; ctx.fillText(zaPk(o.ghostLine || ''), gx + gw / 2, gy + gh / 2 + 44 * u); ctx.restore();
  } else if (!o.flat && a > 0.6 && zaTeamsShot(o.trainer, mons, o.lead | 0, gx, gy, gw, gh, gr)) zaHole(gx, gy, gw, gh, gr);
  else zaTeamsShotFlat(o.trainer, mons, gx, gy, gw, gh, gr, u);
  // the member cards, in team order
  for (let k = 0; k < 6; k++) {
    const mx = gx + (k % 3) * 232 * u, my = F.Y(440 + Math.floor(k / 3) * 88), mw = 224 * u, mh = 80 * u, m = mons[k], add = !o.ghost && !m && k === mons.length && !!o.onAdd;
    const ma = ZA.calm ? 1 : ZA.ease((now - st._card.t - zaStagger(k, 3, 2, 25, 240) * 1000) / 140), hov = (m && o.onMember || add) && overRect(mx, my, mw, mh);
    ctx.save(); ctx.globalAlpha *= st._card.t < 0 ? 1 : ma; zaMemberCard(m, mx, my, mw, mh, u, { lead: m && k === (o.lead | 0), hov, add }); ctx.restore();
    if (m && o.onMember) hot(mx, my, mw, mh, { click: () => o.onMember(k) });
    else if (add) hot(mx, my, mw, mh, { click: o.onAdd });
  }
  ctx.restore();
}
// the screen's chrome under the card: the primary bar (640-720), the description (or the message line), the prompts, Back
function zaTeamsChrome(F, st, V, o) {
  const u = F.u, E = V.E, ba = E(0.2, 0.24), bx = F.X(720), by = F.Y(640) + (ZA.calm ? 0 : (1 - ba) * 12 * u), bw = 720 * u, bh = 80 * u;
  ctx.save(); ctx.globalAlpha *= ba; zaPrimaryBar(bx, by, bw, bh, o.bar, { u, glyph: o.glyph, flash: ZA.c01(1 - (zaUiNow() - (st._press || -1e9)) / 160) }); ctx.restore();
  if (o.barFn) hot(bx, by, bw, bh, { click: o.barFn });
}
function zaTeamsFoot(F, st, V, o) {
  const u = F.u, E = V.E, toast = ZT.s && zaUiNow() - ZT.t < 2200;
  if (toast) zaToastDraw(); else zaDesc(o.desc, F.X(768), F.Y(754), F.X(96), F.X(1440), u, E(0.3, 0.2), E(0.3, 0.3));
  ZA.descNow = '';
  backButton(o.back, { label: o.backLabel || 'Back' });
  const Ed = zaEdges(); zaPrompts(o.pairs, zaSlotR(Ed), Ed.B - 34 * u, u);
}
TeamsScene.zaFramed = true;
TeamsScene.draw = function () {
  if (zaC()) return zaTeamsDrawC.call(this);
  zaBg('list'); const F = zaFrame(), u = F.u, st = this.st, V = zaVisit(st), E = V.E, pad = INPUT.usingPad;
  if (st._vn !== ZA.sceneN) { st._vn = ZA.sceneN; st._on = {}; st._py = {}; st._sx = {}; st._cur = null; st._card = null; }
  const teams = savedTeams(), items = this.items(), n = items.length; st.sel = clamp(st.sel | 0, 0, n - 1);
  const sv = STORE.get('setup', null), inUse = clamp(((sv && sv.team) ?? SetupScene.st.team) | 0, 0, teams.length - 1), it = items[st.sel];
  const pulse = ZA.added && ZA.added.i < teams.length ? ZA.added : null; if (ZA.added && zaUiNow() - ZA.added.t > 800) ZA.added = null;
  ctx.save(); if (zaExit(st, u)) { ctx.restore(); return; }
  zaTabs(F, ['My teams', 'Trainer teams'], 0, ['ph-users-three', 'ph-user'], E(0, 0.24), k => { if (k === 1) zaBGo(st, () => setScene(CopyScene), -1); });
  const me = { sprite: avatarSprite(profileAvatar()), name: profileName() };
  const rows = items.map((x, i) => x.team != null
    ? { name: teams[i].name, mons: teams[i].mons, inUse: i === inUse, trash: teams.length > 1, armed: st.del === i, act: x.act,
        icon: (ix, iy, s) => { const im = portrait(toId((teams[i].mons[zaLeadOf(i, teams[i])] || {}).species || '')); if (im && im.naturalWidth) ctx.drawImage(im, ix + 2 * u, iy + 2 * u, s - 4 * u, s - 4 * u); } }
    : { name: x.label, ghost: x.ghost, lv: x.ghost === 'ph-shuffle' ? zaOppLv() : null, act: () => zaPress(st, x.act) });
  zaTeamList(F, st, rows, V, { del: i => this.del(i, 'mouse'), pulse });
  const flat = !!st.leave || E(0.06, 0.28) < 0.6, ti = it && it.team;
  if (ti != null) {
    const t = teams[ti], lead = zaLeadOf(ti, t);
    zaTeamPanel(F, st, { key: 't' + ti, name: t.name, mons: t.mons, lead, trainer: me, a: E(0.06, 0.28), flat,
      onStrip: () => { st.sel = ti; it.act(); }, onMember: k => zaMenuGo(st, () => setScene(EditScene(ti, null, k)), -1), onAdd: () => zaMenuGo(st, () => setScene(EditScene(ti, null, t.mons.length)), -1) });
  } else if (it) zaTeamPanel(F, st, { key: 'g' + st.sel, name: it.label, ghost: it.ghost, ghostLine: it.ghost === 'ph-shuffle' ? `Lv. ${zaOppLv()}, your opponent\u2019s level` : 'Choose from the Pok\u00E9dex', mons: [], a: E(0.06, 0.28), flat });
  zaTeamsChrome(F, st, V, ti != null ? { bar: 'Battle with this team', glyph: pad ? 'xbox_y' : 'key_f', barFn: () => zaBattleWith(st, ti) } : { bar: it ? it.bar : '', barFn: it ? () => zaPress(st, it.act) : null });
  ctx.restore();
  const arm = st.del >= 0 && st.del === st.sel && ti != null, ok = [pad ? 'xbox_a' : 'key_enter'];
  let desc = it ? it.desc : '';
  if (ti != null) { const t = teams[ti], l = zaLvList(t.mons), lo = Math.min(...l), hi = Math.max(...l); desc = `${t.mons.length} Pok\u00E9mon, ${lo === hi ? 'level ' + lo : `levels ${lo} to ${hi}`}.` + (ti === inUse ? ' Battle setup is using this team.' : ''); }
  if (arm) desc = `${pad ? 'Press X again' : st.delBy === 'mouse' ? 'Click again' : 'Press Delete again'} to delete \u201C${zaPk(teams[ti].name)}\u201D.`;
  const pairs = ti != null ? [[ok, 'Edit', () => it.act()], [[pad ? 'xbox_y' : 'key_f'], 'Battle', () => zaBattleWith(st, ti)]] : [[ok, 'Create', () => it && zaPress(st, it.act)]];
  if (ti != null && teams.length > 1) pairs.push([[pad ? 'xbox_x' : 'key_delete'], 'Delete', () => this.del(ti, 'mouse')]);
  zaTeamsFoot(F, st, V, { desc, pairs, back: arm ? () => { st.del = -1; } : () => zaTeamsLeave(this), backLabel: arm ? 'Cancel' : 'Back' });
};
// phones: the B.P0 list (a coral trash box on every row once there are two teams)
function zaTeamsDrawC() {
  bgFill(); const C = zaC(), s = S(); zaHeader('TEAMS');
  const st = this.st, items = this.items(), teams = savedTeams(), w = C ? Math.min(VW - 40, 620) : Math.min(640 * s + 140, VW * 0.8), y0 = C ? 56 : Math.max(110, 130 * s);
  st.bottom = C ? 8 : 70;
  // B6: each name fits the room left of its portraits (at the armed trash's width, so arming never moves the ellipsis), in the face
  // and size drawMenu's zaRow draws it with: 24 characters fit unless they are unusually wide
  const u = C ? 0.62 : zaFrame().u, rh = C ? Math.max(38, Math.min(46, (VH - y0 - st.bottom) / items.length)) - 4 : 54 * u, ps = Math.min(rh - 8, C ? 28 : 40 * Math.max(0.8, s));
  const kb = C ? 1 : Math.max(1, u), x0 = VW / 2 - w / 2, trashW = teams.length > 1 ? (C ? 90 : 110 * kb) + 10 : 0;   // kb: the trash grows with zaBtn's glyph and padding (DELETE read DELE… at 1920)
  ctx.save(); ctx.font = ZA.fB(24 * u); ctx.letterSpacing = '0px';
  teams.forEach((t, i) => { items[i].label = zaFit(zaPk(t.name), x0 + w - 10 - trashW - t.mons.length * (ps + 2) - 16 * u - (x0 + 28 * u)); });
  ctx.restore();
  drawMenu(items, st, VW / 2, y0, w, 62);
  const g = st.geo, armed = i => st.del === i;
  teams.forEach((t, i) => {
    if (i < g.off || i >= g.off + g.vis) return;
    const yy = g.y0 + (i - g.off) * g.pitch, bh = Math.min(g.rh - 8, C ? 34 : 38 * Math.max(0.8, s)), bw = C ? (armed(i) ? 90 : 44) : (armed(i) ? 110 : 100) * kb, by = yy + (g.rh - bh) / 2;
    let rx = g.x0 + g.w - 10;
    if (teams.length > 1) {   // B5: no trash on the only team (it used to show disabled, while the prompt taught deleting)
      // phones too get the coral box (a bare white glyph vanished on the selected row's white slab); SURE? fits its 90px
      zaBtn(rx - bw, by, bw, bh, armed(i) ? 'SURE?' : C ? '' : 'DELETE', () => { st.sel = i; this.del(i, 'mouse'); }, { icon: 'ph-trash', danger: true, armed: armed(i), size: C ? 12 : 13 * kb, hover: () => st.sel = i });
      rx -= bw + 10;
    }
    t.mons.forEach((m, k) => { const im = portrait(toId(m.species)); if (im) ctx.drawImage(im, rx - (t.mons.length - k) * (ps + 2), yy + (g.rh - ps) / 2, ps, ps); });
  });
  const on = st.sel < teams.length, arm = armed(st.sel) && on;
  if (arm) ZA.descNow = `${INPUT.usingPad ? 'Press X again' : st.delBy === 'mouse' ? 'Click again' : 'Press Delete again'} to delete \u201C${teams[st.sel].name}\u201D.`;
  zaToastDraw(); hint('');
  backButton(arm ? () => { st.del = -1; } : () => zaTeamsLeave(this), { top: C, label: arm ? 'Cancel' : 'Back' });
}

// ---- Trainer teams (CopyScene): the second tab, on Teams' grid. Rows are the 11 trainers (their face in the icon square, the title after
// the name); the card shows the trainer with their team; the primary bar copies it (Enter flashes it). After a copy: My teams, the copy
// selected and its row pulsing mint. Q / E (LB / RB), Esc and the My teams tab go back. Phones keep the list (zaCopyDrawC)
const _CopyUpd = CopyScene.update;
function zaCopyTeam(st, i) {
  const tr = TRAINERS[i], t = savedTeams(); t.push({ name: tr.name + ' (copy)', mons: JSON.parse(JSON.stringify(tr.team)) }); saveTeams(t);
  TeamsScene.st.sel = t.length - 1; TeamsScene.st.del = -1; ZA.added = { i: t.length - 1, t: zaUiNow() + 150 };
  zaToast(`Copied ${tr.name}\u2019s team.`, true);
  if (zaC()) setScene(TeamsScene); else zaBGo(st, () => setScene(TeamsScene), 1);
}
CopyScene.zaFramed = true;
CopyScene.update = function (dt) {
  const st = this.st; if (zaC()) return _CopyUpd.call(this, dt);
  if (st.leave) return;
  if (INPUT.hit('TABL') || INPUT.hit('TABR')) return zaBGo(st, () => setScene(TeamsScene), 1, 'tab');
  if (backHit()) return zaBGo(st, () => setScene(TeamsScene), 1, 'back');
  runMenu(st, TRAINERS.map((_, i) => ({ primary: true, act: () => zaCopyTeam(st, i) })), dt);
};
CopyScene.draw = function () {
  if (zaC()) return zaCopyDrawC.call(this);
  zaBg('list'); const F = zaFrame(), u = F.u, st = this.st, V = zaVisit(st), E = V.E, pad = INPUT.usingPad;
  if (st._vn !== ZA.sceneN) { st._vn = ZA.sceneN; st._on = {}; st._py = {}; st._sx = {}; st._cur = null; st._card = null; }
  st.sel = clamp(st.sel | 0, 0, TRAINERS.length - 1);
  ctx.save(); if (zaExit(st, u)) { ctx.restore(); return; }
  zaTabs(F, ['My teams', 'Trainer teams'], 1, ['ph-users-three', 'ph-user'], E(0, 0.24), k => { if (k === 0) zaBGo(st, () => setScene(TeamsScene), 1); });
  // the icon square holds the trainer's bust (Setup's zaBustSrc: the right face, or the silhouette where the art is somebody else's)
  const rows = TRAINERS.map((tr, i) => ({ name: tr.name, sub: zaPk(tr.title), mons: tr.team, act: () => zaPress(st, () => zaCopyTeam(st, i)),
    icon: (ix, iy, s) => { ctx.save(); zaRR(ix, iy, s, s, 4 * u); ctx.clip(); if (!zaBust(zaBustSrc(cpuAvatar(tr.id), tr.sprite, tr.id), ix + s / 2, iy + s * 1.12, s * 1.3, 'r')) zaBustBlank(ix + s / 2, iy + s, s * 0.9); ctx.restore(); } }));
  zaTeamList(F, st, rows, V);
  const tr = TRAINERS[st.sel];
  zaTeamPanel(F, st, { key: 'c' + st.sel, kicker: tr.title, name: tr.name, mons: tr.team, lead: 0, trainer: { cpu: true, id: tr.id, sprite: tr.sprite, name: tr.name }, a: E(0.06, 0.28), flat: !!st.leave || E(0.06, 0.28) < 0.6 });
  zaTeamsChrome(F, st, V, { bar: 'Copy to my teams', barFn: () => zaPress(st, () => zaCopyTeam(st, st.sel)) });
  ctx.restore();
  zaTeamsFoot(F, st, V, { desc: `Adds a copy of ${tr.name}\u2019s team to My teams. The original stays as it is.`, pairs: [[[pad ? 'xbox_a' : 'key_enter'], 'Copy', () => zaPress(st, () => zaCopyTeam(st, st.sel))]],
    back: () => zaBGo(st, () => setScene(TeamsScene), 1, 'back') });
};
function zaCopyDrawC() {
  bgFill(); const C = zaC(), s = S(); zaHeader('COPY A TRAINER TEAM');
  const rh = C ? 44 : Math.max(46, 58 * s), top = C ? 56 : Math.max(110, 120 * s), per = Math.max(1, Math.floor((VH - top - (C ? 8 : 70)) / rh)), off = clamp(this.st.sel - Math.floor(per / 2), 0, Math.max(0, TRAINERS.length - per));
  const w = C ? Math.min(VW - 40, 640) : Math.min(800 * s + 100, VW * 0.8), x = VW / 2 - w / 2;
  const wheelAll = d => this.st.sel = clamp(this.st.sel + d, 0, TRAINERS.length - 1);
  let cur = null;
  TRAINERS.slice(off, off + per).forEach((tr, j) => {
    const i = j + off, y = top + j * rh, on = i === this.st.sel;
    hot(x, y, w, rh - 4, { hover: () => this.st.sel = i, click: () => { const t = savedTeams(); t.push({ name: tr.name + ' (copy)', mons: JSON.parse(JSON.stringify(tr.team)) }); saveTeams(t); setScene(TeamsScene); }, wheel: wheelAll });
    // phones get the kit's rows (§2.4): the focused one the #fefefe slab with the slanted end and the lime chevron, the rest 10% white
    if (on) { zaSlabPath(x, y, w, rh - 4, 0.62); ctx.fillStyle = ZA.rowOn; ctx.fill(); cur = y + (rh - 4) / 2; } else zaGlass(x, y, w, rh - 4, { r: 8, fill: ZA.row });
    text(`${tr.title} ${tr.name}`, x + 14, y + (rh - 4) / 2 + 1, C ? 14 : Math.max(14, 18 * s), on ? ZA.inkL : '#fff', 'left', null);
    const ps = rh - 12; tr.team.forEach((m, k) => { const im = portrait(toId(m.species)); if (im) ctx.drawImage(im, x + w - 10 - (tr.team.length - k) * (ps + 2), y + 4, ps, ps); });
  });
  if (cur != null) zaCursor(Math.max(16, x + 6), cur, 'right', 26);
  // more teams than fit: say so (the eleventh sat off the bottom with nothing hinting the list scrolls)
  const more = TRAINERS.length - (off + per), cs = C ? 16 : 18 * s + 4;
  if (off > 0) ZI.draw(ctx, 'ph-caret-up', VW / 2, top - (C ? 8 : 14 * s), cs, ZA.val);
  if (more > 0) { const yb = top + per * rh + (C ? 4 : 8 * s); ZI.draw(ctx, 'ph-caret-down', VW / 2 - (C ? 34 : 44 * s), yb, cs, ZA.val); text(`${more} more`, VW / 2 + 6, yb + 1, C ? 12 : Math.max(11, 14 * s), ZA.val, 'center', null); }
  hint('A / click copy   B / right-click back'); backButton(() => setScene(TeamsScene), { top: C });
};

// ================================================================ team editor ================================================================
// B.P1 (docs/improve/PLAN.md UI-15; VISUAL-PLAN §4.2 Team editor; visual-builder §4; flow-audit R5, R15). EditScene(ti, back, slot):
// back is where Back goes (Setup's "T Edit team" and Results' Change team pass SetupScene; none means Teams, with this team selected);
// slot opens the editor on that party slot (a Teams member card). Desktop: party | card (strip, the 3D stage, stats or the move card) |
// fields and moves, all 120 → 720 (zaEditDraw); phones keep the scrolling layout (zaEditDrawC). The team's name is typed inline in the
// header (F2, Y, or a click on the title: a caret and a 24-character counter), never window.prompt (phones keep the prompt: their
// keyboard comes from it). Reorders and removals keep Battle setup's lead on the same Pokémon (zaLeadMap). The mouse drags party rows
// and move rows to reorder them (B.P3, Q15): press, lift past 6u, the others slide aside (τ 70 ms), drop
const ZA_FIELDS = ['species', 'level', 'ability', 'item', 'nature', 'move0', 'move1', 'move2', 'move3'];
EditScene = function (ti, back = null, slot = 0) {
  const teams = savedTeams(); ti = clamp(ti | 0, 0, teams.length - 1); const team = teams[ti];
  const save = () => { teams[ti] = team; saveTeams(teams); };
  // arm: the party slot a first X / Delete / trash click armed (ui-code #12), armBy: 'pad', 'key' or 'mouse' (how the line words it)
  const st = { slot: clamp(slot | 0, 0, Math.min(5, team.mons.length)), f: 0, col: 0, off: 0, follow: false, arm: -1, armBy: '', ti, ren: null, ate: false, drag: null, _py: {}, _my: {}, _vs: {}, _on: {} };
  const disarm = () => { if (st.arm >= 0 && (st.arm !== st.slot || st.col !== 0 || !team.mons[st.arm])) st.arm = -1; };   // any move disarms
  const nope = s => { zaToast(s); zaSfx('deny'); };
  const pitch = k => (k === 'party' ? 102 : 64) * zaFrame().u;
  // the inline rename (flow R15): the listener types while st.ren is open; st.ate eats that frame's Enter / Esc / Backspace for update()
  const onKey = e => {
    if (!st.ren || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') scene.renameEnd(true);
    else if (e.key === 'Escape') scene.renameEnd(false);
    else if (e.key === 'Backspace') { st.ren.v = st.ren.v.slice(0, -1); st.ren.t = zaUiNow(); }
    else if (e.key.length === 1 && st.ren.v.length < 24 && (e.key !== ' ' || st.ren.v)) { st.ren.v += e.key; st.ren.t = zaUiNow(); zaSfx('move', 1, { vol: 0.12, rate: 1.4 }); }
    else return;
    e.preventDefault(); st.ate = true;
  };
  // Sounds (VISUAL-PLAN §1.8, ui-code #23): each action plays its own from every path (keys, pad, mouse): reorders and value steps
  // cycle, or deny when they can't move; arming denies; removing deletes; opening a picker confirms. Focus moves tick in update()
  const scene = {
    st, back, ti, zaFramed: true,
    enter() { window.addEventListener('keydown', onKey); },
    exit() { window.removeEventListener('keydown', onKey); if (st.ren) scene.renameEnd(true); st.drag = null; },
    // Back: to where the editor was opened from (flow R5); Teams then has this team selected
    leave() {
      if (st.ren) scene.renameEnd(true);
      save(); const to = back || TeamsScene; if (to === TeamsScene) { TeamsScene.st.sel = ti; TeamsScene.st.del = -1; }
      if (zaC()) { zaSfx('back'); setScene(to); } else zaMenuGo(st, () => setScene(to), 1);
    },
    setSpecies(slot, id) { const old = team.mons[slot]; team.mons[slot] = { ...blankSet(id), level: old?.level || 50, nature: old?.nature || 'Hardy', item: old?.item || '' }; save(); },
    save,
    set() { return team.mons[st.slot]; },
    rename() {
      if (zaC()) { const name = window.prompt('Team name', team.name); if (name) { team.name = name.slice(0, 24); save(); } return; }
      if (st.ren) return scene.renameEnd(true);
      if (INPUT.usingPad && typeof zaKeyboardOpen === 'function') {   // M's on-screen keyboard, once it lands (guarded: its shape is M's)
        try { return zaKeyboardOpen({ title: 'Team name', value: team.name, max: 24, done: v => { v = String(v || '').trim(); if (v) { team.name = v.slice(0, 24); save(); } } }); } catch (e) { console.warn('[UI] zaKeyboardOpen', e); }
      }
      st.ren = { v: team.name, t: zaUiNow() }; st.arm = -1; zaSfx('confirm');
    },
    renameEnd(ok) {
      if (!st.ren) return; const v = st.ren.v.trim();
      if (ok && v) { if (v !== team.name) { team.name = v.slice(0, 24); save(); } zaSfx('confirm'); } else zaSfx('back');
      st.ren = null; st.ate = true;
    },
    addMon() {
      team.mons.push(blankSet()); save(); st.slot = team.mons.length - 1; st.col = 0;
      if (zaC()) { zaSfx('confirm'); setScene(SpeciesPicker(scene, st.slot)); } else zaBGo(st, () => setScene(SpeciesPicker(scene, st.slot)), -1, 'confirm');
    },
    partySwap(i, d) { const j = i + d, mv = team.mons; if (j < 0 || j >= mv.length || !mv[i]) return zaSfx('deny'); scene.partyMove(i, j); },
    // slot i to slot j; the rows between slide past (τ 70 ms). fromY: a dropped row's offset from its new home (the drag)
    partyMove(i, j, fromY) {
      const mv = team.mons; if (i === j || !mv[i] || j < 0 || j >= mv.length) return;
      const [m] = mv.splice(i, 1); mv.splice(j, 0, m); st.slot = j; st.arm = -1; save(); zaSfx('cycle');
      zaLeadMap(ti, k => k === i ? j : (i < j && k > i && k <= j) ? k - 1 : (j < i && k >= j && k < i) ? k + 1 : k);
      const P = pitch('party');
      if (fromY != null) st._py[j] = fromY;
      else for (let k = Math.min(i, j); k <= Math.max(i, j); k++) st._py[k] = (st._py[k] || 0) + (k === j ? (i - j) * P : i < j ? P : -P);
      st._vs = {};
    },
    // the first press arms slot i (coral, reading "Remove?"; on PC the description line says what the second press removes; phones have
    // no description line, and a toast there would cover the trash), the second removes it
    askRemove(i, by) {
      if (team.mons.length < 2) return nope('A team needs at least one Pok\u00E9mon.');
      if (st.arm === i) return scene.removeMon(i);
      st.arm = i; st.armBy = by; zaSfx('deny'); zaHaptic('arm');
    },
    removeMon(i) {
      if (team.mons.length < 2) return nope('A team needs at least one Pok\u00E9mon.');
      team.mons.splice(i, 1); st.slot = Math.min(st.slot, team.mons.length - 1); st.arm = -1; save(); zaSfx('delete');
      zaLeadMap(ti, k => k === i ? null : k > i ? k - 1 : k);
      const P = pitch('party'); for (let k = i; k < 6; k++) st._py[k] = P;   // the rows below start a pitch low and follow up
      st._vs = {};
    },
    level(d) { const set = scene.set(), lv = set.level || 50; set.level = clamp(lv + d, 1, 100); save(); st._vd = Math.sign(d); zaSfx(set.level === lv ? 'deny' : 'cycle'); },
    cycleAbility(d) { const set = scene.set(), ab = Object.values(DEX.species[toId(set.species)].abilities), i = ab.indexOf(set.ability); set.ability = ab[(i + d + ab.length) % ab.length]; save(); st._vd = Math.sign(d); zaSfx('cycle'); },
    cycleNature(d) { const set = scene.set(), ns = Object.values(DEX.natures).map(n => n.name), i = ns.indexOf(set.nature); set.nature = ns[(i + d + ns.length) % ns.length]; save(); st._vd = Math.sign(d); zaSfx('cycle'); },
    moveSwap(k, d) { const mv = scene.set().moves, j = k + d; if (j < 0 || j >= mv.length || !mv[k]) return zaSfx('deny'); scene.moveMove(k, j); },
    moveMove(k, j, fromY) {
      const mv = scene.set().moves; if (k === j || !mv[k] || j < 0 || j >= mv.length) return;
      const [m] = mv.splice(k, 1); mv.splice(j, 0, m); st.col = 1; st.f = ZA_FIELDS.indexOf('move' + j); save(); zaSfx('cycle');
      const P = pitch('move');
      if (fromY != null) st._my[j] = fromY;
      else for (let q = Math.min(k, j); q <= Math.max(k, j); q++) st._my[q] = (st._my[q] || 0) + (q === j ? (k - j) * P : k < j ? P : -P);
    },
    open(f) {
      const set = scene.set(); if (!set) return;
      const go = mk => { if (zaC()) { zaSfx('confirm'); setScene(mk()); } else zaBGo(st, () => setScene(mk()), -1, 'confirm'); };
      if (f === 'species') go(() => SpeciesPicker(scene, st.slot));
      if (f === 'item') go(() => ItemPicker(set, v => { set.item = v; save(); }, scene));
      if (f.startsWith('move')) { const k = Math.min(+f[4], set.moves.length); go(() => MovePicker(set, k, v => { set.moves[k] = v; set.moves = set.moves.filter(Boolean); save(); }, scene)); }
    },
    update() {
      if (st.leave) return;
      if (st.ate) { st.ate = false; return; }
      if (st.ren) { if (okHit()) scene.renameEnd(true); else if (backHit()) scene.renameEnd(false); return; }   // the listener types; nothing else moves
      const set = scene.set(), was = st.slot + ',' + st.col + ',' + st.f, moved = () => { if (st.slot + ',' + st.col + ',' + st.f !== was) zaSfx('move'); };
      disarm();   // a click elsewhere (resolveHot runs before this) moved the selection
      if (INPUT.hit('REN') || (st.col === 0 && INPUT.hit('Y'))) return scene.rename();
      if (st.col === 0) {
        const n = Math.min(6, team.mons.length + (team.mons.length < 6 ? 1 : 0));
        if (INPUT.menu === 'up') st.slot = (st.slot - 1 + n) % n;
        if (INPUT.menu === 'down') st.slot = (st.slot + 1) % n;
        if (INPUT.menu === 'right' && set) st.col = 1;
        if (okHit()) { if (!set) return scene.addMon(); st.col = 1; }
        if (st.col === 1) st.follow = true;
        moved(); disarm();
        if (INPUT.hit('TABL') && set) scene.partySwap(st.slot, -1);
        if (INPUT.hit('TABR') && set) scene.partySwap(st.slot, 1);
        disarm();
        if ((INPUT.hit('X') || INPUT.hit('DEL')) && set) scene.askRemove(st.slot, INPUT.usingPad ? 'pad' : 'key');
        if (backHit()) { if (st.arm >= 0) st.arm = -1; else scene.leave(); }   // Esc, B or a right-click disarms first
        return;
      }
      if (!set) { st.col = 0; return; }
      if (INPUT.menu === 'up') { st.f = (st.f + ZA_FIELDS.length - 1) % ZA_FIELDS.length; st.follow = true; }
      if (INPUT.menu === 'down') { st.f = (st.f + 1) % ZA_FIELDS.length; st.follow = true; }
      const f = ZA_FIELDS[st.f], lr = INPUT.menu === 'left' ? -1 : INPUT.menu === 'right' ? 1 : 0;
      if (lr < 0 && !['level', 'ability', 'nature'].includes(f)) st.col = 0;
      moved();
      if (st.col === 0) return;
      if (f === 'level' && lr) scene.level(lr);
      if (f === 'level' && (INPUT.hit('TABL') || INPUT.hit('TABR'))) scene.level(INPUT.hit('TABL') ? -10 : 10);
      if (f === 'ability' && lr) scene.cycleAbility(lr);
      if (f === 'nature' && lr) scene.cycleNature(lr);
      if (f.startsWith('move') && INPUT.hit('TABL')) scene.moveSwap(+f[4], -1);
      if (f.startsWith('move') && INPUT.hit('TABR')) scene.moveSwap(+f[4], 1);
      if (okHit()) { if (f === 'ability') scene.cycleAbility(1); else if (f === 'nature') scene.cycleNature(1); else if (f !== 'level') scene.open(f); }
      if (backHit()) st.col = 0;
    },
    draw() { zaEditDraw(scene, st, team); },
  };
  return scene;
};
// phones: the B.P0 layout (one scrolling field list)
function zaEditDrawC(scene, st, team) {
  bgFill(); const C = zaC(), pad = INPUT.usingPad, touch = zaTouch(), u = clamp(Math.min(VW / 1280, VH / 720), 0.5, 1.25);
  const m = C ? 8 : Math.round(24 * u), hh = C ? 44 : Math.round(66 * u), bodyY = hh + (C ? 2 : 6), bodyB = C ? VH - 6 : VH - Math.max(62, 74 * u), bodyH = bodyB - bodyY;
  const gap = C ? 8 : Math.round(16 * u), pw = C ? 150 : Math.round(290 * u), mw = C ? 176 : Math.round(330 * u), fx = m + pw + gap + mw + gap, fw = Math.min(VW - fx - m, C ? 9999 : 820 * u);
  const set = scene.set(), sp = set && DEX.species[toId(set.species)], f = ZA_FIELDS[st.f];
  // ---- header: team name + rename ----
  // B6: the name ellipsized by width in the face text() draws it with (a wide 24-character name used to run under RENAME)
  const nfs = C ? 17 : Math.round(28 * u);
  ctx.font = ZA.fB(nfs); ctx.letterSpacing = '2px'; const name = zaFit(zaPk(team.name).toUpperCase(), C ? 200 : 600), nw = ctx.measureText(name).width; ctx.letterSpacing = '0px';
  const nx = m + 4, hy = hh / 2;
  zaRR(nx - 4, hy - nfs, 4, nfs * 2, 2); ctx.fillStyle = ZA.val; ctx.fill();
  ZA.track = 2; text(name, nx + 8, hy + 1, nfs, '#fff', 'left', '#000'); ZA.track = 0;
  const rbh = C ? 36 : Math.round(40 * u), rbw = C ? 100 : Math.round(130 * u);
  zaBtn(nx + 8 + nw + 14, hy - rbh / 2, rbw, rbh, 'RENAME', scene.rename, { icon: 'ph-pencil-simple', size: C ? 12 : 14 });
  // ---- party column ----
  const nSlots = team.mons.length + (team.mons.length < 6 ? 1 : 0), sh = C ? 40 : Math.min(Math.round(76 * u), (bodyH - 6 * 8) / nSlots), sp2 = sh + (C ? 3 : 8);
  for (let i = 0; i < nSlots; i++) {
    const mn = team.mons[i], y = bodyY + i * sp2, on = i === st.slot, hov = overRect(m, y, pw, sh), armed = on && st.col === 0 && st.arm === i;
    hot(m, y, pw, sh, { click: () => { st.slot = i; st.col = 0; if (!mn) scene.addMon(); } });
    zaGlass(m, y, pw, sh, { r: C ? 10 : 14, fill: armed ? ZA.foe : on ? (st.col === 0 ? ZA.litA : 'rgba(47,134,220,0.55)') : hov ? ZA.rowHov : ZA.row });
    if (!mn) {   // glyph + label centred as one group (the + used to sit on the A once the label grew wider)
      const fs = C ? 12 : Math.round(16 * u), gs = C ? 14 : 20, gap = C ? 6 : 8 * u, tw = ctxW('Add Pokemon', fs), x0 = m + pw / 2 - (gs + gap + tw) / 2;
      ZI.draw(ctx, 'ph-plus', x0 + gs / 2, y + sh / 2, gs, ZA.val); text('Add Pokemon', x0 + gs + gap, y + sh / 2 + 1, fs, '#fff', 'left', null); continue;
    }
    const s2 = DEX.species[toId(mn.species)], im = portrait(s2.id), ps = sh - (C ? 4 : 14);
    if (im) ctx.drawImage(im, m + (C ? 3 : 8), y + (sh - ps) / 2, ps, ps);
    const tx = m + ps + (C ? 8 : 18);
    text(s2.name, tx, y + sh * (C ? 0.34 : 0.3), C ? 12 : Math.round(17 * u), '#fff', 'left', null);
    text(armed ? 'Remove?' : 'Lv ' + mn.level, tx, y + sh * (C ? 0.72 : 0.56), C ? 10 : Math.round(13 * u), armed ? '#fff' : ZA.val, 'left', null);   // armed: the question (VISUAL-PLAN §2.4)
    if (!C) {
      (mn.moves || []).forEach((id, k) => { const mv = DEX.moves[id]; if (!mv) return; if (ZA.cvd) { zaTypeBadge(mv.type, tx + k * 34 * u + 15 * u, y + sh * 0.76 + 3 * u, 16 * u, false); return; } ctx.fillStyle = TYPE_COLOR[mv.type]; zaRR(tx + k * 34 * u, y + sh * 0.76, 30 * u, 6 * u, 3); ctx.fill(); });   // Colour assist: the type's glyph, not a bare colour bar
      if (mn.item) itemIcon(mn.item, m + pw - 34 * u - (on || hov ? 44 * u : 0), y + sh * 0.4, 24 * u);   // clear of the ▲▼ beside it (E5; B.P1 fixes it in place)
    }
    if (i === 0 && team.mons.length > 1 && !armed) { const lx = tx + (C ? 46 : 62 * u), lw = C ? 30 : 46 * u, lh = C ? 12 : 16 * u, ly = y + sh * (C ? 0.72 : 0.56) - lh / 2; zaRR(lx, ly, lw, lh, 6); ctx.fillStyle = ZA.gold; ctx.fill(); text('LEAD', lx + lw / 2, ly + lh / 2 + 0.5, C ? 8 : 10 * u, '#04304a', 'center', null, 'Silkscreen'); }
    if (!C && (on || hov)) {   // remove (arms first: ui-code #12) / move up / move down, real icons
      const bs = Math.round(28 * u), bx = m + pw - bs - 8, by0 = y + 8 * u;
      zaBtn(bx, by0, bs, bs, '', () => { st.slot = i; st.col = 0; scene.askRemove(i, 'mouse'); }, { icon: 'ph-trash', danger: true, armed, iconOnly: true, r: 8, isize: bs * 0.55 });
      if (i > 0) zaBtn(bx - bs - 4, by0, bs, bs, '', () => scene.partySwap(i, -1), { icon: 'ph-caret-up', iconOnly: true, r: 8, isize: bs * 0.55 });
      if (i < team.mons.length - 1) zaBtn(bx - bs - 4, by0 + bs + 4, bs, bs, '', () => scene.partySwap(i, 1), { icon: 'ph-caret-down', iconOnly: true, r: 8, isize: bs * 0.55 });
    }
  }
  if (!set) return zaEditFoot(scene, st, team);
  // ---- middle: preview + types + stats ----
  const mx = m + pw + gap, pvh = C ? 118 : Math.round(mw * 0.58), focusMove = st.col === 1 && f.startsWith('move') && set.moves[+f[4]];
  zaHole3D(mx, bodyY, mw, pvh, 14, () => {   // B3: the 3D shows inside the frame's rounded rect only
    if (focusMove) drawMovePreview(set, focusMove, mx + 2, bodyY + 2, mw - 4, pvh - 4);
    else if (window.R3D) {
      ctx.clearRect(mx + 2, bodyY + 2, mw - 4, pvh - 4);
      if (zaShowcase(sp.id, sp.types[0], mx + 2, bodyY + 2, mw - 4, pvh - 4) === false) {   // the 3D model is still streaming in: show the portrait over a sky tile instead of an empty box
        const g = ctx.createLinearGradient(0, bodyY, 0, bodyY + pvh); g.addColorStop(0, '#5fb8f0'); g.addColorStop(1, '#2a74c0'); ctx.fillStyle = g; ctx.fillRect(mx, bodyY, mw, pvh);
        const im = portrait(sp.id), sz = Math.min(mw, pvh) * 0.8; if (im) ctx.drawImage(im, mx + (mw - sz) / 2, bodyY + (pvh - sz) / 2, sz, sz);
      }
    }
  });
  zaRR(mx, bodyY, mw, pvh, 14); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke();
  let cx = mx, ty = bodyY + pvh + (C ? 6 : 10 * u); const th = C ? 22 : Math.round(26 * u);
  for (const t of sp.types) cx += zaTypeChip(t, cx, ty, th, C ? 1 : u) + (C ? 5 : 6 * u);   // B4: the label on navy, never on the type colour
  const stats = calcStats(sp, set.level || 50, toId(set.nature)), nm = DEX.natures[toId(set.nature)];
  let desc = '';
  if (f === 'ability') desc = (DEX.abilities[toId(set.ability)]?.shortDesc || '') + (ABILITY_WORKS(toId(set.ability)) ? '' : '  (does nothing in PokeArena yet)');
  if (f === 'item' && set.item) desc = (DEX.items[toId(set.item)]?.shortDesc || '') + (ITEM_WORKS(toId(set.item)) ? '' : '  (does nothing in PokeArena yet)');
  if (f === 'nature') desc = nm && nm.plus && nm.plus !== nm.minus ? `Raises ${nm.plus.toUpperCase()}, lowers ${nm.minus.toUpperCase()}` : 'Neutral nature';
  if (focusMove) { const mv = DEX.moves[focusMove]; desc = `${archWord(mv)}: ${ARCH_INFO[archetype(mv)]?.[1] || ''} ${mv.shortDesc || ''}`; }
  const sy0 = ty + th + (C ? 8 : 14 * u), srow = C ? 15 : Math.round(26 * u), sfs = C ? 11 : Math.round(14 * u);
  if (C && desc && st.col === 1) zaWrap(desc, mx + 2, sy0 + 6, mw - 4, 11, '#e0f2ff', 6);
  else if (!C && desc && st.col === 1) zaWrap(desc, mx, sy0 + srow * 6 + 8 * u, mw, Math.round(13 * u), '#e0f2ff', 5);
  if (!(C && desc && st.col === 1)) ['hp', 'atk', 'def', 'spa', 'spd', 'spe'].forEach((k, i) => {
    const y = sy0 + i * srow + srow / 2, c = nm && nm.plus === k && nm.minus !== k ? '#ff9db4' : nm && nm.minus === k && nm.plus !== k ? '#86d4ff' : '#fff';
    text(k.toUpperCase(), mx + 2, y, sfs, c, 'left', null); text(String(k === 'hp' ? Math.round(stats.hp * hpScale(set.level || 50)) : stats[k]), mx + (C ? 38 : 58 * u), y, sfs, c, 'left', null);
    const bx = mx + (C ? 72 : 116 * u), bw = Math.min(sp.baseStats[k] / 200, 1) * (mw - (bx - mx) - 4); zaRR(bx, y - (C ? 3 : 4 * u), mw - (bx - mx) - 4, C ? 6 : 8 * u, 4); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill(); zaRR(bx, y - (C ? 3 : 4 * u), Math.max(4, bw), C ? 6 : 8 * u, 4); ctx.fillStyle = c; ctx.fill();
  });
  if (C) {   // phone: party actions for the selected Pokemon under the stats (a greyed one blocks and says no: ui-code #4)
    const ay = bodyB - 38, bw = (mw - 8) / 3, i = st.slot;
    zaBtn(mx, ay, bw, 38, '', () => scene.partySwap(i, -1), { icon: 'ph-caret-up', iconOnly: true, dis: i === 0, hotDis: false });
    zaBtn(mx + bw + 4, ay, bw, 38, '', () => scene.partySwap(i, 1), { icon: 'ph-caret-down', iconOnly: true, dis: i >= team.mons.length - 1 });
    if (i === 0) zaBlock(mx, ay, bw, 38);
    if (i >= team.mons.length - 1) zaBlock(mx + bw + 4, ay, bw, 38);
    zaBtn(mx + (bw + 4) * 2, ay, bw, 38, '', () => { st.col = 0; scene.askRemove(i, 'mouse'); }, { icon: 'ph-trash', danger: true, iconOnly: true, armed: st.arm === i && st.col === 0 });
  }
  // ---- fields (scrolls on phones) ----
  const rh = C ? 40 : Math.round(50 * u), rp = C ? 44 : Math.round(58 * u), secH = C ? 20 : Math.round(34 * u);
  const rowsY = []; let yy = 0; ZA_FIELDS.forEach((_, i) => { if (i === 5) yy += secH; rowsY[i] = yy; yy += rp; });
  const total = yy, maxOff = Math.max(0, total - bodyH);
  if (st.follow) { const y0 = rowsY[st.f]; if (y0 < st.off) st.off = y0 - (st.f === 5 ? secH : 0); else if (y0 + rh > st.off + bodyH) st.off = y0 + rh - bodyH; st.follow = false; }
  st.off = clamp(st.off, 0, maxOff);
  const wheel = d => { st.off = clamp(st.off + d * rp, 0, maxOff); };
  ctx.save(); ctx.beginPath(); ctx.rect(fx - 6, bodyY - 2, fw + 12, bodyH + 4); ctx.clip();
  const focus = i => { st.col = 1; st.f = i; };
  const vis = (y0, h) => y0 - st.off + bodyY + h > bodyY && y0 - st.off + bodyY < bodyB;
  const fsz = C ? 13 : Math.round(17 * u), lsz = C ? 10 : Math.round(13 * u);
  ZA_FIELDS.forEach((fn, i) => {
    const y = bodyY + rowsY[i] - st.off, on = st.col === 1 && i === st.f, hov = overRect(fx, y, fw, rh), mid = y + rh / 2, move = fn.startsWith('move');
    if (i === 5) { ZA.track = 2; text('MOVES', fx + 4, y - secH * 0.45, C ? 11 : Math.round(14 * u), ZA.gold, 'left', null); ZA.track = 0; if (!C) text(pad ? 'LB/RB reorder' : 'use the arrows to reorder', fx + fw, y - secH * 0.45, Math.round(12 * u), 'rgba(255,255,255,0.7)', 'right', null); }
    if (!vis(rowsY[i], rh)) return;
    const lrRow = ['level', 'ability', 'nature'].includes(fn), act = lr => (fn === 'level' ? scene.level : fn === 'ability' ? scene.cycleAbility : scene.cycleNature)(lr);
    hot(fx, Math.max(y, bodyY), fw, Math.min(rh, bodyB - Math.max(y, bodyY), y + rh - bodyY), { hover: () => { if (!touch) focus(i); }, click: px => { focus(i); if (lrRow) act(px < 0.5 ? -1 : 1); else scene.open(fn); }, wheel: d => lrRow && !touch && !C ? (focus(i), act(-d)) : wheel(d) });
    zaGlass(fx, y, fw, rh, { r: C ? 10 : 14, fill: on ? ZA.litA : hov ? ZA.rowHov : ZA.row });
    if (move) {
      const k = +fn[4], mv = DEX.moves[set.moves[k]], gl = (pad || touch) ? PAD_ICONS[k] : PC_ICONS[k], gh = C ? 24 : Math.round(30 * u);
      let x = fx + (C ? 8 : 14 * u);
      x += icon(gl, x, mid, gh, 'left') + (C ? 6 : 10 * u);
      if (!mv) { text(k <= set.moves.length ? '+ add move' : '(empty)', x + 4, mid, fsz, on ? '#fff' : '#9dbbe0', 'left', null); return; }
      const bd = C ? 28 : Math.round(34 * u); zaTypeBadge(mv.type, x + bd / 2, mid, bd); x += bd + (C ? 8 : 12 * u);
      const rgt = fx + fw - (C ? 8 : 12 * u), bw = C ? 32 : Math.round(36 * u), btnsW = (bw + 4) * 2, wide = fw > 520 * u + (C ? 80 : 0);
      ctx.font = `${fsz}px Bungee, sans-serif`;
      const avail = rgt - btnsW - x - (wide ? (C ? 0 : 250 * u) : 0);
      text(mv.name, x, mid - (C ? 7 : 9 * u), fsz * Math.min(1, avail / Math.max(1, ctx.measureText(mv.name).width)), '#fff', 'left', null);
      const [cl, cc] = CAT[mv.category];
      if (wide && !C) {
        const px0 = rgt - btnsW - 236 * u;
        text(archWord(mv).toUpperCase(), x, mid + 12 * u, Math.round(11 * u), on ? '#e0f2ff' : 'rgba(255,255,255,0.7)', 'left', null);
        zaRR(px0, mid - 11 * u, 74 * u, 22 * u, 11 * u); ctx.fillStyle = cc; ctx.fill(); text(cl, px0 + 37 * u, mid + 1, Math.round(10 * u), '#fff', 'center', null);
        text(mv.basePower ? 'POW ' + mv.basePower : 'POW -', px0 + 150 * u, mid, Math.round(14 * u), '#fff', 'right', null); text(`CD ${moveCd(mv).toFixed(1)}s`, px0 + 232 * u, mid, Math.round(14 * u), '#fff', 'right', null);
      } else text(`${cl}  ${mv.basePower ? 'POW ' + mv.basePower : 'POW -'}  CD ${moveCd(mv).toFixed(1)}s`, x, mid + (C ? 10 : 12 * u), C ? 10 : Math.round(11 * u), on ? '#e0f2ff' : 'rgba(255,255,255,0.7)', 'left', null);
      const bh = C ? 32 : Math.round(34 * u), by = mid - bh / 2;
      zaBtn(rgt - bw * 2 - 4, by, bw, bh, '', () => scene.moveSwap(k, -1), { icon: 'ph-caret-up', iconOnly: true, r: 8, dis: k === 0 });
      zaBtn(rgt - bw, by, bw, bh, '', () => scene.moveSwap(k, 1), { icon: 'ph-caret-down', iconOnly: true, r: 8, dis: k >= set.moves.length - 1 });
      // ui-code #4: a greyed ▲ (Move 1) or ▼ (the last move) blocks the click and says no; it used to fall through and open the Move
      // picker. Kept inside the scrolled field list (rule R8); the wheel still scrolls it
      const by1 = Math.max(by, bodyY), bh1 = Math.min(by + bh, bodyB) - by1;
      if (bh1 > 0 && k === 0) zaBlock(rgt - bw * 2 - 4, by1, bw, bh1, wheel);
      if (bh1 > 0 && k >= set.moves.length - 1) zaBlock(rgt - bw, by1, bw, bh1, wheel);
      return;
    }
    const label = { species: 'SPECIES', level: 'LEVEL', ability: 'ABILITY', item: 'ITEM', nature: 'NATURE' }[fn], lx = fx + (C ? 12 : 18 * u), vx = fx + (C ? 90 : 130 * u);
    ZA.track = 1; text(label, lx, mid, lsz, on ? '#d8f4ff' : 'rgba(255,255,255,0.7)', 'left', null); ZA.track = 0;
    const val = { species: sp.name, level: '', ability: set.ability, item: set.item || '(none)', nature: set.nature }[fn], rgt = fx + fw - (C ? 10 : 16 * u);
    let x = vx;
    if (fn === 'species') { const im = portrait(sp.id); if (im) { const ps = rh - 6; ctx.drawImage(im, x - 2, y + 3, ps, ps); x += ps + 4; } }
    if (fn === 'item' && set.item) x += itemIcon(set.item, x + 12 * (C ? 1 : u), mid, C ? 24 : 26 * u) + 8;
    if (fn === 'level') {
      const b10 = C ? 40 : Math.round(50 * u), b1 = C ? 34 : Math.round(42 * u), bh = rh - 8, by = y + 4, g = 4, vw = C ? 40 : Math.round(60 * u);
      let x2 = rgt - b10; zaBtn(x2, by, b10, bh, '+10', () => scene.level(10), { size: C ? 12 : 14, r: 8 });
      x2 -= g + b1; zaBtn(x2, by, b1, bh, '+', () => scene.level(1), { size: 18, r: 8 });
      x2 -= g + vw; text(String(set.level), x2 + vw / 2, mid, fsz + 2, '#fff', 'center', null);
      x2 -= g + b1; zaBtn(x2, by, b1, bh, '-', () => scene.level(-1), { size: 18, r: 8 });
      x2 -= g + b10; zaBtn(x2, by, b10, bh, '-10', () => scene.level(-10), { size: C ? 12 : 14, r: 8 });
      return;
    }
    const maxW = rgt - x - (C ? 22 : 34 * u) - (fn === 'nature' && nm?.plus && nm.plus !== nm.minus ? (C ? 70 : 100 * u) : 0);
    ctx.font = `${fsz}px Bungee, sans-serif`; const vsz = fsz * Math.min(1, maxW / Math.max(1, ctx.measureText(val).width));
    text(val, x, mid, vsz, '#fff', 'left', null);
    if (fn === 'nature' && nm?.plus && nm.plus !== nm.minus) text(`+${nm.plus.toUpperCase()} -${nm.minus.toUpperCase()}`, rgt - (C ? 20 : 30 * u), mid, C ? 10 : Math.round(12 * u), '#ffd6de', 'right', null);
    if (lrRow) { ZI.draw(ctx, 'ph-caret-left', vx - (C ? 12 : 16 * u), mid, C ? 14 : 18 * u, on ? '#fff' : ZA.val); ZI.draw(ctx, 'ph-caret-right', rgt - 4, mid, C ? 14 : 18 * u, on ? '#fff' : ZA.val); }
    else ZI.draw(ctx, 'ph-caret-right', rgt - 4, mid, C ? 14 : 18 * u, on ? '#fff' : ZA.val);
  });
  ctx.restore();
  if (maxOff > 0) { const th = bodyH, kh = Math.max(18, th * bodyH / total); zaRR(fx + fw + 3, bodyY, 3, th, 1.5); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill(); zaRR(fx + fw + 3, bodyY + (th - kh) * st.off / maxOff, 3, kh, 1.5); ctx.fillStyle = ZA.val; ctx.fill(); }
  zaEditFoot(scene, st, team, Math.min(bodyB, bodyY + rowsY[ZA_FIELDS.length - 1] + rh - st.off));   // the fields' foot (the last move row)
}
// ---- the editor, desktop (B.P1-P2: visual-builder §4c-§4d, §2.5; VISUAL-PLAN §4.2 Team editor) ----
// Columns 96-424 | 456-856 | 888-1440, all 120 → 720. Party: six 90u slots on a 102u pitch (za_tm rows: the icon square, the LV pennant,
// type discs, the name; the active row's three actions; LEAD on Battle setup's lead). Card: the white strip (No. + name, or the move's
// slot glyph + name; type chips on navy), the 3D stage (400 × 302, no frame: R3D.showcase on the type's pastel, or the move preview),
// the slabD body (stats, or the move card with za_tm's Category / Power / Cooldown footer). Fields: five 56u rows on Setup's 64u pitch
// (values right-aligned at 1392), MOVES, four move rows (Power at 1292, Cooldown at 1372). One lime chevron, one white slab
const ZA_STATS = [['hp', 'HP'], ['atk', 'Attack'], ['def', 'Defense'], ['spa', 'Sp. Atk'], ['spd', 'Sp. Def'], ['spe', 'Speed']];
const ZA_NAT = { atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed' };
// za_tm's "LEVEL 8" pennant: "LV" in the wide face + the number in the body face. Returns its width
function zaLvPen(x, y, h, lv, fill, col, u) {
  const fa = ZA.fD(h * 0.54), fb = ZA.fB(h * 0.8), tr = h * 0.07 + 'px', aw = zaW('LV', fa, tr), bw = zaW(String(lv), fb);
  const w = 10 * u + aw + 7 * u + bw + h * 0.36 + 8 * u;
  zaPennant(x, y, w, h, fill, null, { u });
  ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = col;
  ctx.font = fa; ctx.letterSpacing = tr; ctx.fillText('LV', x + 10 * u, y + h / 2 + u);
  ctx.font = fb; ctx.letterSpacing = '0px'; ctx.fillText(String(lv), x + 10 * u + aw + 7 * u, y + h / 2 + u);
  ctx.restore(); ctx.letterSpacing = '0px'; return w;
}
// the HUD's move rhombus, flat, on zaTypeDeep (O11: the editor previews the real HUD button): a thin rim, the white type glyph from 8u
function zaRhombus(type, x, y, hd, rim, u) {
  const k = zaTypeKey(type) || 'normal';
  zaDiamond(x, y, hd); ctx.fillStyle = zaTypeDeep(k); ctx.fill();
  if (rim) { ctx.lineWidth = 1.5 * u; ctx.lineJoin = 'round'; ctx.strokeStyle = rim; ctx.stroke(); }
  if (hd >= 8 * u) ZI.draw(ctx, 'type-' + k, x, y, hd * 1.1);
}
// category as a glyph disc (mainline's burst / rings / swirl), so a move row needs no 89 px pill
const ZA_CAT = { Physical: ['ph-star-four', ZA.cat.Physical], Special: ['ph-target', ZA.cat.Special], Status: ['ph-yin-yang', ZA.cat.Status] };
function zaCatDisc(cat, x, y, r) { const [g, c] = ZA_CAT[cat] || ZA_CAT.Status; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fillStyle = c; ctx.fill(); ZI.draw(ctx, g, x, y, r * 1.3); }
// a held item in a small square (the sprite at whole device pixels: itemIcon, B1)
function zaItemSq(item, cx, cy, s, fill, u) { zaRR(cx - s / 2, cy - s / 2, s, s, 4 * u); ctx.fillStyle = fill; ctx.fill(); if (item) itemIcon(item, cx, cy, s * 0.86); }
// drawMovePreview frames itself in black (teambuilder.js); the card frames it now
function zaMovePreview(set, id, x, y, w, h) { const rr = rrect; rrect = () => {}; try { drawMovePreview(set, id, x, y, w, h); } finally { rrect = rr; } }
// zaTypeChip's width, before it is drawn (the strip right-aligns its chips)
function zaTypeChipW(type, h, u) { const k = zaTypeKey(type); return k ? h + 8 * u + zaW(k.toUpperCase(), ZA.fD(Math.max(10, h * 0.42)), h * 0.05 + 'px') + 10 * u : 0; }
// a field's value swap (§2.5): the old value leaves 12u the other way over 90 ms, the new one arrives from 12u over 120 ms. Keyed by slot +
// field, so a party change never plays it; a picker's return does (VISUAL-PLAN §4.2 Pickers)
function zaVsGet(st, key, v) {
  const S = st._vs[key]; if (!S) return st._vs[key] = { v, prev: null, t: -1e9, d: 1 };
  // the latest press wins (premium D1): a change during a swap skips the rest of its out-phase (the old value goes) and the new value
  // carries on the in-phase from where the current one was, so Right ×5 settles 120 ms after the last press with never three values drawn
  if (S.v !== v) {
    const now = zaUiNow(), kc = ZA.c01((now - S.t) / 120);
    if (kc < 1) { S.prev = null; S.t = now - kc * 120; } else { S.prev = S.v; S.t = now; }
    S.v = v; S.d = st._vd || 1; st._vd = 0;
  }
  return S;
}
// one field row, zaRow's geometry (label at +28u, the value right-aligned 20u in, carets 18u) with the value swap. o: { label, value,
// cycle, open, dim (the value at 55%), hov }. Returns { vx (the value's left edge, or the left caret's), l, r (the carets' targets) }
function zaEditRow(x, y, w, h, o, on, u, S) {
  const cy = y + h / 2, geo = {}, now = zaUiNow();
  if (on) { zaSlabPath(x, y, w, h, u); ctx.fillStyle = ZA.rowOn; ctx.fill(); } else { zaRR(x, y, w, h, 8 * u); ctx.fillStyle = ZA.row; ctx.fill(); zaHovFill(zaHovK(x, y, !!o.hov)); }
  const lab = on ? ZA.inkL : '#fff', val = on ? ZA.inkT : ZA.val, car = on ? ZA.inkL : 'rgba(255,255,255,0.7)', lx = x + 28 * u, rx = x + w - 20 * u, cw = 18 * u;
  ctx.save(); ctx.font = ZA.fB(24 * u); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle';
  const vEnd = o.cycle ? rx - cw - 10 * u : rx - 28 * u, vmax = (w - 48 * u) * 0.6, vt = zaFit(zaPk(String(o.value)), vmax), vw = zaW(vt, ctx.font);
  ZI.draw(ctx, 'ph-caret-right', o.cycle ? rx - cw / 2 : rx - 9 * u, cy, cw, car);
  let vx = vEnd - vw;
  if (o.cycle) { ZI.draw(ctx, 'ph-caret-left', vx - 10 * u - cw / 2, cy, cw, car); geo.l = [vx - 20 * u - cw, cw + 20 * u]; geo.r = [rx - cw - 10 * u, cw + 30 * u]; vx -= 10 * u + cw; }
  ctx.save(); ctx.fillStyle = val; ctx.textAlign = 'right'; if (o.dim) ctx.globalAlpha *= 0.55;
  const k = S && !ZA.calm ? ZA.c01((now - S.t) / 120) : 1, d = S ? S.d : 1;
  if (k < 1) {
    if (S.prev != null) { const ko = ZA.c01((now - S.t) / 90); ctx.save(); ctx.globalAlpha *= 1 - ko; ctx.fillText(zaFit(zaPk(String(S.prev)), vmax), vEnd - 12 * u * d * ko, cy + u); ctx.restore(); }
    ctx.globalAlpha *= ZA.ease(k);
  }
  ctx.fillText(vt, vEnd + 12 * u * d * (1 - ZA.ease(k)), cy + u); ctx.restore();
  ctx.textAlign = 'left'; ctx.fillStyle = lab; ctx.fillText(zaFit(zaPk(o.label), vx - 16 * u - lx), lx, cy + u);
  ctx.restore(); geo.vx = o.cycle ? vx : vEnd - vw; return geo;
}
// the nature's effect, right-aligned to rx: ▲ the raised stat, ▼ the lowered one (up / dn on the ground, upW / dnW on the white slab)
function zaNatureNote(nm, rx, cy, onW, u) {
  ctx.save(); ctx.font = ZA.fB(16 * u); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
  if (!nm || !nm.plus || nm.plus === nm.minus) { ctx.fillStyle = onW ? 'rgba(46,45,50,0.6)' : 'rgba(255,255,255,0.6)'; ctx.fillText('Neutral', rx, cy + u); ctx.restore(); return; }
  const dn = ZA_NAT[nm.minus], up = ZA_NAT[nm.plus], cu = onW ? ZA.upW : ZA.up, cd = onW ? ZA.dnW : ZA.dn, g = 12 * u; let x = rx;
  ctx.fillStyle = cd; ctx.fillText(dn, x, cy + u); x -= zaW(dn, ctx.font) + 3 * u; ZI.draw(ctx, 'ph-caret-down', x - g / 2, cy, g, cd); x -= g + 12 * u;
  ctx.fillStyle = cu; ctx.fillText(up, x, cy + u); x -= zaW(up, ctx.font) + 3 * u; ZI.draw(ctx, 'ph-caret-up', x - g / 2, cy, g, cu);
  ctx.restore();
}
// the stats block in the card's body: heads (Stats · Base · Lv.), six rows: the label (up / dn with its caret when the nature moves it),
// the base bar (/180, flat r 2u, its width following τ 90 ms), the real stat at this level right-aligned (HP as the arena value), counting
// from the old value over 160 ms
function zaStatBlock(sp, set, st, x, y, u, dt) {
  const lv = set.level || 50, stats = calcStats(sp, lv, toId(set.nature)), nm = DEX.natures[toId(set.nature)], now = zaUiNow();
  const an = st._an || (st._an = {}), sv = st._sv || (st._sv = {});
  ctx.save(); ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  ctx.font = ZA.fB(14 * u); ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.textAlign = 'left';
  ctx.fillText('Stats', x + 20 * u, y + 22 * u + u); ctx.fillText('Base', x + 124 * u, y + 22 * u + u); ctx.textAlign = 'right'; ctx.fillText('Lv. ' + lv, x + 380 * u, y + 22 * u + u);
  ZA_STATS.forEach(([k, lab], j) => {
    const cy = y + 52 * u + j * 32 * u, up = !!nm && nm.plus === k && nm.minus !== k, dn = !!nm && nm.minus === k && nm.plus !== k, col = up ? ZA.up : dn ? ZA.dn : '#fff';
    const val = k === 'hp' ? Math.round(stats.hp * hpScale(lv)) : stats[k], fr = Math.min(1, sp.baseStats[k] / 180);
    an[k] = ZA.fol(an[k], fr, 0.09, dt, 0.25 / DPR / (192 * u));   // settles on its bar's end (C1)
    let S = sv[k]; if (!S) S = sv[k] = { v: val, from: val, t: -1e9, shown: val }; if (S.v !== val) { S.from = S.shown; S.v = val; S.t = now; }
    S.shown = Math.round(S.from + (S.v - S.from) * (ZA.calm ? 1 : ZA.ease((now - S.t) / 160)));
    ctx.textAlign = 'left'; ctx.font = ZA.fB(19 * u); ctx.fillStyle = col; ctx.fillText(lab, x + 20 * u, cy + u);
    if (up || dn) ZI.draw(ctx, up ? 'ph-caret-up' : 'ph-caret-down', x + 20 * u + zaW(lab, ctx.font) + 12 * u, cy, 14 * u, col);
    zaRR(x + 124 * u, cy - 4 * u, 192 * u, 8 * u, 2 * u); ctx.fillStyle = 'rgba(1,40,60,0.45)'; ctx.fill();
    zaRR(x + 124 * u, cy - 4 * u, Math.max(4 * u, 192 * u * an[k]), 8 * u, 2 * u); ctx.fillStyle = up ? ZA.up : dn ? ZA.dn : 'rgba(255,255,255,0.92)'; ctx.fill();
    ctx.textAlign = 'right'; ctx.font = ZA.fB(22 * u); ctx.fillStyle = col; ctx.fillText(String(S.shown), x + 380 * u, cy + u);
  });
  ctx.restore();
}
// the move card in the body (move focus): the style pennant, the move's own text (3 lines), za_tm's footer: Category / Power / Cooldown
function zaMoveCard(mv, x, y, w, h, u) {
  zaPennant(x + 20 * u, y + 12 * u, null, 22 * u, ZA.mint, archWord(mv).toUpperCase(), { u, fs: 12 * u, track: 0.1 });
  zaWrap(mv.shortDesc || mv.desc || '', x + 20 * u, y + 50 * u, 360 * u, ZA.fBR(17 * u), 25 * u, 3, 'rgba(255,255,255,0.88)');
  const fy = y + h - 108 * u, cols = [x + 67 * u, x + 200 * u, x + 333 * u], [cl, cc] = CAT[mv.category] || CAT.Status;
  ctx.beginPath(); ctx.roundRect(x, fy, w, 108 * u, [0, 0, 14 * u, 14 * u]); ctx.fillStyle = 'rgba(1,40,60,0.28)'; ctx.fill();
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  ctx.font = ZA.fB(15 * u); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ['Category', 'Power', 'Cooldown'].forEach((l, k) => ctx.fillText(l, cols[k], fy + 28 * u + u));
  zaRR(cols[0] - 42 * u, fy + 58 * u, 84 * u, 24 * u, 4 * u); ctx.fillStyle = cc; ctx.fill();
  ctx.font = ZA.fD(11 * u); ctx.letterSpacing = 0.6 * u + 'px'; ctx.fillStyle = '#fff'; ctx.fillText(cl, cols[0] + 0.3 * u, fy + 70 * u + u); ctx.letterSpacing = '0px';
  ctx.font = ZA.fB(28 * u); ctx.fillText(mv.basePower ? String(mv.basePower) : '\u2014', cols[1], fy + 70 * u + u); ctx.fillText(moveCd(mv).toFixed(1) + ' s', cols[2], fy + 70 * u + u);
  ctx.restore();
}
// a mouse drag in progress (B.P3, Q15): past 6u the row lifts and follows the pointer; the target slot is where it would land; on release
// it drops there (a reorder), or, never lifted, a move row opens its picker (the click). st.drag = { kind: 'party' | 'move', i, y0, on, to, dy, open }
function zaEditDrag(scene, st, team, u) {
  const D = st.drag; if (!D) return;
  const isP = D.kind === 'party', set = scene.set(), n = isP ? team.mons.length : (set ? set.moves.length : 0), P = (isP ? 102 : 64) * u;
  if (MOUSE.down && !INPUT.usingPad) {
    const dy = MOUSE.y - D.y0;
    if (!D.on && n > 1 && D.i < n && Math.abs(dy) > 6 * u) { D.on = true; st.arm = -1; zaSfx('move'); }
    if (D.on) {
      D.dy = clamp(dy, -D.i * P - 10 * u, (n - 1 - D.i) * P + 10 * u); D.to = clamp(Math.round(D.i + D.dy / P), 0, n - 1);
      if (D.to !== (D.last ?? D.i)) zaSfx('move', 1, { vol: 0.15 }); D.last = D.to;
    }
    return;
  }
  st.drag = null;
  if (D.on) {
    const fromY = D.dy - (D.to - D.i) * P;
    if (D.to !== D.i) { if (isP) scene.partyMove(D.i, D.to, fromY); else scene.moveMove(D.i, D.to, fromY); } else (isP ? st._py : st._my)[D.i] = fromY;
    st._dg = {};
  } else if (D.open) scene.open(D.open);
}
// the room the other rows make while one is dragged (τ 70 ms)
function zaDragOff(st, kind, k, P, dt) {
  const D = st.drag, g = st._dg || (st._dg = {}), key = kind + k; let want = 0;
  if (D && D.on && D.kind === kind && k !== D.i) { if (D.i < D.to && k > D.i && k <= D.to) want = -P; else if (D.to < D.i && k >= D.to && k < D.i) want = P; }
  const c = g[key] ?? 0; return g[key] = ZA.calm ? want : Math.abs(want - c) < 0.3 ? want : c + (want - c) * (1 - Math.exp(-dt / 0.07));
}
// one party row (§4c): states per §2.4 (active: the white slab, coral when armed; lit: the selection while the focus is in the fields;
// hover; idle), the icon square, LEAD, the LV pennant, type discs, the name; the held item in a fixed square (hidden on the active row,
// where the Item field shows it and its place takes the actions: trash, ▲, ▼, always the three, the blocked ones at 20%)
function zaPartyRow(scene, st, team, i, x, y, w, h, u, o) {
  const m = team.mons[i], nM = team.mons.length, sel = i === st.slot, active = (sel && st.col === 0) || o.lifted, lit = sel && st.col === 1 && !o.lifted;
  const armed = active && st.arm === i && !!m, hov = !sel && !st.drag && overRect(x, y, w, h);
  if (i > nM || (i === nM && nM >= 6)) { zaRR(x, y, w, h, 8 * u); ctx.fillStyle = ZA.empty; ctx.fill(); return; }
  if (active) { zaSlabPath(x, y, w, h, u); ctx.fillStyle = armed ? ZA.foe : ZA.rowOn; ctx.fill(); }
  else if (lit) { zaRR(x, y, w, h, 8 * u); const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, ZA.litA); g.addColorStop(1, ZA.litB); ctx.save(); ctx.globalAlpha *= 0.92; ctx.fillStyle = g; ctx.fill(); ctx.restore(); }
  else { zaRR(x, y, w, h, 8 * u); ctx.fillStyle = m ? ZA.row : ZA.ghost; ctx.fill(); zaHovFill(zaHovK(x, y, hov)); }
  const W = active && !armed, ink = W ? ZA.inkL : '#fff', qx = x + 16 * u, qy = y + 12 * u, qs = 66 * u, tx = x + 96 * u;
  zaRR(qx, qy, qs, qs, 4 * u); ctx.fillStyle = !m ? (W ? ZA.sqW : 'rgba(255,255,255,0.08)') : W ? ZA.sqW : lit || armed ? 'rgba(255,255,255,0.22)' : ZA.slabD; ctx.fill();
  ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
  if (!m) {   // Add Pokémon
    ZI.draw(ctx, 'ph-plus', qx + qs / 2, qy + qs / 2, 26 * u, ink);
    ctx.font = ZA.fB(24 * u); ctx.fillStyle = W ? ZA.inkL : 'rgba(255,255,255,0.75)'; ctx.fillText('Add Pok\u00E9mon', tx, y + 45 * u + u); ctx.restore();
    if (!o.lifted) hot(x, y, w, h, { click: () => { st.slot = i; st.col = 0; scene.addMon(); } });
    return;
  }
  const sp = DEX.species[toId(m.species)] || { name: m.species, types: [] }, im = portrait(toId(m.species));
  if (im && im.naturalWidth) ctx.drawImage(im, qx + 3 * u, qy + 3 * u, 60 * u, 60 * u);
  if (armed) { ctx.font = ZA.fB(24 * u); ctx.fillStyle = '#fff'; ctx.fillText(zaFit(`Remove ${zaName(sp)}?`, x + w - 84 * u - tx), tx, y + 45 * u + u); }
  else {
    const pw = zaLvPen(tx, y + 16 * u, 24 * u, String(m.level || 50), W ? ZA.mint : lit ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.16)', W ? ZA.penInk : '#fff', u);
    let bx = tx + pw + 14 * u + 10 * u; (sp.types || []).forEach(t => { zaTypeBadge(t, bx, y + 28 * u, 20 * u, false); bx += 24 * u; });
    ctx.font = ZA.fB(26 * u); ctx.fillStyle = ink; ctx.fillText(zaFit(zaName(sp), x + w - (active ? 88 : 56) * u - tx), tx, y + 64 * u + u);
    if (!active && m.item) zaItemSq(m.item, x + w - 31 * u, y + 45 * u, 30 * u, lit ? 'rgba(255,255,255,0.2)' : ZA.slabD, u);
  }
  ctx.restore();
  if (o.lead && !armed) zaPennant(x + 10 * u, y + 6 * u, null, 20 * u, ZA.mint, 'LEAD', { u, fs: 12 * u, track: 1 / 12 });
  if (o.lifted) return;
  hot(x, y, w, h, { click: () => { if (st.slot !== i || st.col !== 0) zaSfx('move'); st.slot = i; st.col = 0; st.drag = { kind: 'party', i, y0: MOUSE.y, on: false, to: i, dy: 0 }; } });
  if (active && !(st.drag && st.drag.on)) {
    const acts = [['ph-trash', x + w - 28 * u, y + 28 * u, true, () => scene.askRemove(i, 'mouse')], ['ph-caret-up', x + w - 60 * u, y + 64 * u, i > 0, () => scene.partySwap(i, -1)], ['ph-caret-down', x + w - 28 * u, y + 64 * u, i < nM - 1, () => scene.partySwap(i, 1)]];
    for (const [g, cx, cy, en, fn] of acts) {
      const hv = en && overRect(cx - 16 * u, cy - 18 * u, 32 * u, 36 * u);
      if (hv) { ctx.beginPath(); ctx.arc(cx, cy, 16 * u, 0, 6.283); ctx.fillStyle = armed ? 'rgba(255,255,255,0.18)' : 'rgba(46,45,50,0.10)'; ctx.fill(); }
      ZI.draw(ctx, g, cx, cy, 20 * u, armed ? '#fff' : hv && g === 'ph-trash' ? ZA.foe : ZA.inkL, !en ? 0.2 : hv || armed ? 1 : 0.7);
      if (en) hot(cx - 16 * u, cy - 18 * u, 32 * u, 36 * u, { click: fn }); else zaBlock(cx - 16 * u, cy - 18 * u, 32 * u, 36 * u);
    }
  }
}
// one move row (§4c): the slot's glyph in a 30u box, the HUD rhombus, the name over its style, the category disc, Power and Cooldown
// right-aligned in fixed columns; reorder carets on the focused or hovered row. The next free slot reads Add move; the rest are outlines
function zaMoveRow(scene, st, set, j, x, y, w, h, u, o) {
  const id = set.moves[j], mv = id && DEX.moves[id], n = set.moves.length, cy = y + h / 2, on = o.on || o.lifted, hov = !on && !st.drag && overRect(x, y, w, h), W = on;
  if (!o.lifted) hot(x, y, w, h, { hover: () => { if (!o.touch && !st.drag) o.focus(); }, click: () => { o.focus(); st.drag = { kind: 'move', i: j, y0: MOUSE.y, on: false, to: j, dy: 0, open: 'move' + Math.min(j, n) }; } });
  if (W) { zaSlabPath(x, y, w, h, u); ctx.fillStyle = ZA.rowOn; ctx.fill(); }
  else { zaRR(x, y, w, h, 8 * u); ctx.fillStyle = mv ? ZA.row : j === n ? ZA.ghost : ZA.empty; ctx.fill(); zaHovFill(zaHovK(x, y, hov)); }
  const gl = (o.pad || o.touch) ? PAD_ICONS[j] : PC_ICONS[j], gs = 30 * u, gw = iconW(gl, gs) || gs;
  ctx.save(); ctx.globalAlpha *= mv ? 1 : j === n ? 0.4 : 0.25; icon(gl, x + 20 * u + (gs - gw) / 2, cy, gs, 'left'); ctx.restore();
  const rx = x + 76 * u;
  ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
  if (!mv) {
    zaDiamond(rx, cy, 16 * u); ctx.lineWidth = 1.5 * u; ctx.lineJoin = 'round'; ctx.strokeStyle = W ? 'rgba(46,45,50,0.35)' : j === n ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.2)'; ctx.stroke();
    if (j === n) { ZI.draw(ctx, 'ph-plus', rx, cy, 14 * u, W ? ZA.inkL : '#fff', 0.7); ctx.font = ZA.fB(22 * u); ctx.fillStyle = W ? ZA.inkL : 'rgba(255,255,255,0.7)'; ctx.fillText('Add move', x + 104 * u, cy + u); }
  } else {
    zaRhombus(mv.type, rx, cy, 16 * u, W ? 'rgba(46,45,50,0.25)' : 'rgba(255,255,255,0.85)', u);
    ctx.font = ZA.fB(24 * u); ctx.fillStyle = W ? ZA.inkL : '#fff'; ctx.fillText(zaFit(mv.name, 186 * u), x + 104 * u, cy - 8 * u + u);
    ctx.font = ZA.fBR(15 * u); ctx.fillStyle = W ? '#5d5c62' : 'rgba(255,255,255,0.65)'; ctx.fillText(zaFit(archWord(mv), 186 * u), x + 104 * u, cy + 14 * u + u);
    zaCatDisc(mv.category, x + 318 * u, cy, 11 * u);
    ctx.font = ZA.fB(24 * u); ctx.textAlign = 'right'; ctx.fillStyle = W ? ZA.inkT : '#fff';
    ctx.fillText(mv.basePower ? String(mv.basePower) : '\u2014', x + 404 * u, cy + u); ctx.fillText(moveCd(mv).toFixed(1) + ' s', x + 484 * u, cy + u);
  }
  ctx.restore();
  if (mv && (on || hov) && !o.lifted && !(st.drag && st.drag.on)) {
    for (const [d, g, cx] of [[-1, 'ph-caret-up', x + 510 * u], [1, 'ph-caret-down', x + 536 * u]]) {
      const en = j + d >= 0 && j + d < n, hv = en && overRect(cx - 13 * u, cy - 22 * u, 26 * u, 44 * u);
      ZI.draw(ctx, g, cx, cy, 18 * u, W ? ZA.inkL : '#fff', en ? (hv ? 1 : 0.7) : 0.2);
      if (en) hot(cx - 13 * u, cy - 22 * u, 26 * u, 44 * u, { click: () => { o.focus(); scene.moveSwap(j, d); } }); else zaBlock(cx - 13 * u, cy - 22 * u, 26 * u, 44 * u);
    }
  }
}
function zaEditDraw(scene, st, team) {
  if (zaC()) return zaEditDrawC(scene, st, team);
  zaBg('list'); const F = zaFrame(), u = F.u, V = zaVisit(st), E = V.E, now = V.now, dt = zaDt(), pad = INPUT.usingPad, touch = zaTouch();
  if (st._vn !== ZA.sceneN) { st._vn = ZA.sceneN; st._py = {}; st._my = {}; st._dg = {}; st._cur = null; st._ch = null; st.drag = null; st._bf = null; }
  zaEditDrag(scene, st, team, u);
  const set = scene.set(), sp = set && DEX.species[toId(set.species)], f = ZA_FIELDS[st.f], foc = st.col === 1 && !!set, nM = team.mons.length;
  const mk = foc && f.startsWith('move') ? +f[4] : -1, mvId = mk >= 0 ? set.moves[mk] : null, mv = mvId ? DEX.moves[mvId] : null, leadI = zaLeadOf(st.ti, team), D = st.drag && st.drag.on ? st.drag : null;
  // (1) the 3D first: the stage clears its own rect on this canvas, so the 2D goes on after it and around it. While the card is still
  // coming in (alpha < 0.6) or the screen is leaving, the 2D stand-in shows instead (the 3D cannot fade: §2.5)
  const ca = E(0.06, 0.28), sx = F.X(456), sy = F.Y(168) + (ZA.calm ? 0 : (1 - ca) * 16 * u), sw = 400 * u, sh = 302 * u, live = !!window.R3D && !st.leave && ca > 0.6;
  let d3 = false;
  if (sp && live) { if (mv) { zaMovePreview(set, mvId, sx, sy, sw, sh); d3 = true; } else d3 = zaShowcase(sp.id, sp.types[0], sx, sy, sw, sh) !== false; }
  ctx.save(); if (zaExit(st, u)) { ctx.restore(); return; }
  if (!d3) {
    ctx.save(); ctx.globalAlpha *= ca;
    if (mv) { const g = ctx.createLinearGradient(0, sy, 0, sy + sh); g.addColorStop(0, '#1f6f99'); g.addColorStop(1, '#0c2d4e'); ctx.fillStyle = g; ctx.fillRect(sx, sy, sw, sh); }
    else zaPastel(sx, sy, sw, sh, sp ? sp.types[0] : 'Normal', 0);
    if (sp && !mv) { const im = portrait(sp.id), s2 = 220 * u; if (im && im.naturalWidth) ctx.drawImage(im, sx + (sw - s2) / 2, sy + (sh - s2) / 2, s2, s2); }
    if (!set) {
      ZI.draw(ctx, 'ph-plus', sx + sw / 2, sy + sh / 2 - 18 * u, 64 * u, ZA.inkL, 0.4);
      ctx.font = ZA.fB(20 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(46,45,50,0.6)'; ctx.fillText('Choose from the Pok\u00E9dex', sx + sw / 2, sy + sh / 2 + 42 * u);
    }
    ctx.restore();
  }
  // (2) the header: the team's name (the kit header), a pencil; typed inline while st.ren is open, with a caret and the 24-character count
  {
    const ha = E(0, 0.2), title = st.ren ? st.ren.v : team.name, hx = F.X(96), hy = F.Y(55), tw = title ? zaW(zaPk(String(title)).toUpperCase(), ZA.fD(30 * u), 3.6 * u + 'px') : 0;
    ctx.save(); ctx.globalAlpha *= ha; if (!ZA.calm) ctx.translate(-(1 - ha) * 16 * u, 0);
    zaHeader(title || ' ', undefined, 'users-three');
    if (st.ren) {
      if (ZA.calm || Math.floor((now - st.ren.t) / 530) % 2 === 0) { ctx.fillStyle = '#fff'; ctx.fillRect(hx + tw + 2 * u, hy - 16 * u, 3 * u, 32 * u); }
      zaPennant(hx + tw + 20 * u, hy - 12 * u, null, 24 * u, ZA.mint, `${title.length}/24`, { u, fs: 13 * u });
    } else {
      const hr = [hx - 48 * u, hy - 24 * u, tw + 48 * u + 48 * u, 48 * u], hv = overRect(...hr);
      ZI.draw(ctx, 'ph-pencil-simple', hx + tw + 16 * u + 10 * u, hy, 20 * u, '#fff', hv ? 1 : 0.6);
      if (hv) { ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(hx, hy + 20 * u, tw, 2 * u); }
      hot(...hr, { click: () => scene.rename() });
    }
    ctx.restore();
  }
  // (3) the party
  const PX = F.X(96), PW = 328 * u, PH = 90 * u, PP = 102 * u;
  const prow = i => { const p = st._py[i] = Math.abs(st._py[i] || 0) < 0.3 ? 0 : (st._py[i] || 0) * Math.exp(-dt / 0.07); return F.Y(120) + i * PP + p + zaDragOff(st, 'party', i, PP, dt); };
  const pys = [];
  for (let i = 0; i < 6; i++) {
    const a = E(0.04 + i * 0.04, 0.24), dx = ZA.calm ? 0 : -(1 - a) * 32 * u, y = pys[i] = prow(i);
    if (D && D.kind === 'party' && D.i === i) continue;   // drawn last, on top
    ctx.save(); ctx.globalAlpha *= a; zaPartyRow(scene, st, team, i, PX + dx, y, PW, PH, u, { lead: i === leadI }); ctx.restore();
  }
  // (4) the card: the white strip, the body (stats or the move card)
  {
    ctx.save(); ctx.globalAlpha *= ca;
    const stripY = sy - 48 * u, cyS = stripY + 24 * u, bodyY = sy + sh;
    ctx.beginPath(); ctx.roundRect(sx, stripY, sw, 48 * u, [14 * u, 14 * u, 0, 0]); ctx.fillStyle = '#fefefe'; ctx.fill();
    ctx.beginPath(); ctx.roundRect(sx, bodyY, sw, 250 * u, [0, 0, 14 * u, 14 * u]); ctx.fillStyle = ZA.slabD; ctx.fill();
    const ck = !set ? 'e' + st.slot : mk >= 0 ? 'm' + mk + (mvId || '') : 'p' + st.slot + set.species, cn = st.slot * 10 + mk + 1;
    if (!st._ch || st._ch.k !== ck) st._ch = { k: ck, t: st._ch ? now : -1e9, d: st._ch && st._ch.n > cn ? -1 : 1, n: cn };
    const age = now - st._ch.t, sdx = ZA.calm ? 0 : (1 - ZA.ease(age / 120)) * 10 * u * st._ch.d;
    ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
    const types = mv ? [mv.type] : sp ? sp.types : [];
    // the species line's layout (bug-hunt V5: two full chips left a dual type's name 3-4 letters): the name whole first, then the chips'
    // labels, then the dex number. Tried in order: chips + No., chips alone, compact chips (the coloured square and glyph) + No., compact
    // chips alone; only past all four is the name fitted
    const chipW = (t, c) => c ? 26 * u : zaTypeChipW(t, 26 * u, u), chipsW = c => types.reduce((a, t) => a + chipW(t, c) + 6 * u, 0);
    const noS = set && sp && mk < 0 ? 'No. ' + String(sp.num).padStart(3, '0') : '', noW = noS ? zaW(noS, ZA.fB(17 * u)) + 10 * u : 0;
    const nmW = set && sp && mk < 0 ? zaW(zaName(sp), ZA.fB(28 * u)) : 0, room = c => sw - 40 * u - chipsW(c) - 4 * u;
    const lay = !nmW ? [false, true] : [[false, true], [false, false], [true, true], [true, false]].find(([c, n]) => nmW <= room(c) - (n ? noW : 0)) || [true, false];
    const compact = lay[0], showNo = lay[1];
    let rx = sx + sw - 20 * u;
    for (let k = types.length - 1; k >= 0; k--) {   // right-aligned to 836; they pop 0.8 → 1 (easeOutBack 160 ms, 40 ms apart)
      const w2 = chipW(types[k], compact), p = ZA.calm || st._ch.t < 0 ? 1 : ZA.eBack(ZA.c01((age - 40 * k) / 160), 1.4), s = 0.8 + 0.2 * p; rx -= w2;
      ctx.save(); ctx.translate(rx + w2 / 2, cyS); ctx.scale(s, s); ctx.translate(-(rx + w2 / 2), -cyS);
      if (compact) { const tk = zaTypeKey(types[k]); zaRR(rx, cyS - 13 * u, w2, 26 * u, 4 * u); ctx.fillStyle = tk ? TYPE_COLOR[tk[0].toUpperCase() + tk.slice(1)] : ZA.chip; ctx.fill(); if (tk) ZI.draw(ctx, 'type-' + tk, rx + w2 / 2, cyS, 26 * u * 0.66); }
      else zaTypeChip(types[k], rx, cyS - 13 * u, 26 * u, u);
      ctx.restore(); rx -= 6 * u;
    }
    let tx = sx + 20 * u + sdx;
    if (!set) { ctx.font = ZA.fB(28 * u); ctx.fillStyle = ZA.inkL; ctx.fillText('Add a Pok\u00E9mon', tx, cyS + u); }
    else if (mk >= 0) {
      tx += icon((pad || touch) ? PAD_ICONS[mk] : PC_ICONS[mk], tx, cyS, 24 * u, 'left') + 10 * u;
      ctx.font = ZA.fB(28 * u); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = ZA.inkL; ctx.fillText(zaFit(mv ? mv.name : 'Add a move', rx - 4 * u - tx), tx, cyS + u);
    } else {
      if (showNo) { ctx.font = ZA.fB(17 * u); ctx.fillStyle = 'rgba(46,45,50,0.6)'; ctx.fillText(noS, tx, cyS + u); tx += noW; }
      ctx.font = ZA.fB(28 * u); ctx.fillStyle = ZA.inkL; ctx.fillText(zaFit(zaName(sp), rx - 4 * u - tx), tx, cyS + u);
    }
    ctx.restore();
    const bw = mv ? 1 : 0; st._bf = st._bf == null || ZA.calm ? bw : st._bf + (bw - st._bf) * (1 - Math.exp(-dt / 0.05));   // stats ↔ move card, ~140 ms
    if (set && st._bf < 0.99) { ctx.save(); ctx.globalAlpha *= 1 - st._bf; zaStatBlock(sp, set, st, sx, bodyY, u, dt); ctx.restore(); }
    if (mv && st._bf > 0.01) { ctx.save(); ctx.globalAlpha *= st._bf; zaMoveCard(mv, sx, bodyY, sw, 250 * u, u); ctx.restore(); }
    ctx.restore();
  }
  // (5) the fields and the moves
  const FX = F.X(888), FW = 552 * u, FH = 56 * u, nm = set && DEX.natures[toId(set.nature)];
  const big = fn => fn === 'level' && (KEYS.ShiftLeft || KEYS.ShiftRight) ? 10 : 1;
  const focus = i => { st.col = 1; st.f = i; };
  const fields = set ? [
    { fn: 'species', label: 'Species', value: zaName(sp), open: true },
    { fn: 'level', label: 'Level', value: String(set.level || 50), cycle: d => scene.level(d) },
    { fn: 'ability', label: 'Ability', value: set.ability, cycle: d => scene.cycleAbility(d), dim: !ABILITY_WORKS(toId(set.ability)) },
    { fn: 'item', label: 'Item', value: set.item || 'None', open: true, dim: !!set.item && !ITEM_WORKS(toId(set.item)) },
    { fn: 'nature', label: 'Nature', value: set.nature, cycle: d => scene.cycleNature(d) },
  ] : [];
  const fys = [];
  for (let i = 0; i < 5; i++) {
    const a = E(0.08 + i * 0.03, 0.28), dx = ZA.calm ? 0 : (1 - a) * 32 * u, y = fys[i] = F.Y(120 + i * 64), x = FX + dx, on = foc && st.f === i;
    ctx.save(); ctx.globalAlpha *= a;
    if (!set) { zaRR(x, y, FW, FH, 8 * u); ctx.fillStyle = ZA.empty; ctx.fill(); ctx.restore(); continue; }
    const it = fields[i], S = zaVsGet(st, st.slot + '|' + it.fn, it.value), geo = zaEditRow(x, y, FW, FH, { ...it, hov: !on && overRect(x, y, FW, FH) }, on, u, S);
    if (it.fn === 'item' && set.item) zaItemSq(set.item, geo.vx - 25 * u, y + FH / 2, 30 * u, on ? ZA.sqW : ZA.slabD, u);
    if (it.fn === 'nature') zaNatureNote(nm, geo.vx - 14 * u, y + FH / 2, on, u);
    ctx.restore();
    const wheel = d => { if (!it.cycle || now - (st._whT || 0) < 90) return; st._whT = now; focus(i); it.cycle((it.fn === 'level' ? -1 : 1) * Math.sign(d) * big(it.fn)); };
    hot(x, y, FW, FH, { hover: () => { if (!touch) focus(i); }, click: () => { focus(i); if (it.open) scene.open(it.fn); else it.cycle(big(it.fn)); }, wheel });
    if (geo.l && a > 0.98) {
      hot(geo.l[0], y, geo.l[1], FH, { hover: () => { if (!touch) focus(i); }, click: () => { focus(i); it.cycle(-big(it.fn)); }, wheel });
      hot(geo.r[0], y, geo.r[1], FH, { hover: () => { if (!touch) focus(i); }, click: () => { focus(i); it.cycle(big(it.fn)); }, wheel });
    }
  }
  if (set) {   // MOVES and its column heads
    ctx.save(); ctx.globalAlpha *= E(0.2, 0.24); ctx.textBaseline = 'middle';
    ctx.font = ZA.fD(13 * u); ctx.letterSpacing = 1.5 * u + 'px'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillText('MOVES', F.X(896), F.Y(452) + u);
    ctx.font = ZA.fB(14 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillText('Power', F.X(1292), F.Y(452) + u); ctx.fillText('Cooldown', F.X(1372), F.Y(452) + u);
    ctx.restore();
  }
  const MP = 64 * u, mrow = j => { const p = st._my[j] = Math.abs(st._my[j] || 0) < 0.3 ? 0 : (st._my[j] || 0) * Math.exp(-dt / 0.07); return F.Y(472) + j * MP + p + zaDragOff(st, 'move', j, MP, dt); };
  const mys = [];
  for (let j = 0; j < 4; j++) {
    const fi = 5 + j, a = E(0.08 + fi * 0.03, 0.28), dx = ZA.calm ? 0 : (1 - a) * 32 * u, y = mys[j] = mrow(j), on = foc && st.f === fi;
    if (D && D.kind === 'move' && D.i === j) continue;
    ctx.save(); ctx.globalAlpha *= a;
    if (!set) { zaRR(FX + dx, y, FW, FH, 8 * u); ctx.fillStyle = ZA.empty; ctx.fill(); }
    else zaMoveRow(scene, st, set, j, FX + dx, y, FW, FH, u, { on, pad, touch, focus: () => focus(fi) });
    ctx.restore();
  }
  // the lifted row, on top: a flat offset shadow (no blur), 4u up, following the pointer
  if (D) {
    const isP = D.kind === 'party', x = isP ? PX : FX, w = isP ? PW : FW, h = isP ? PH : FH, y = (isP ? F.Y(120) + D.i * PP : F.Y(472) + D.i * MP) + D.dy - 4 * u;
    ctx.save(); zaRR(x + 4 * u, y + 10 * u, w, h, 8 * u); ctx.fillStyle = 'rgba(1,22,51,0.22)'; ctx.fill();
    if (isP) zaPartyRow(scene, st, team, D.i, x, y, w, h, u, { lead: D.i === leadI, lifted: true }); else zaMoveRow(scene, st, set, D.i, x, y, w, h, u, { lifted: true, pad, touch, focus: () => {} });
    ctx.restore();
  }
  // (6) one lime chevron: at the active party row (tip x 106) or the focused field (x 898); it pops on a change (140 ms) and bobs 3u
  {
    const inP = st.col === 0 || !set, cx = F.X(inP ? 106 : 898), lift = D && ((inP && D.kind === 'party' && D.i === st.slot) || (!inP && D.kind === 'move' && st.f === 5 + D.i));
    const cy = lift ? (inP ? F.Y(120) + D.i * PP : F.Y(472) + D.i * MP) + D.dy - 4 * u + (inP ? PH : FH) / 2 : inP ? pys[st.slot] + PH / 2 : (st.f < 5 ? fys[st.f] : mys[st.f - 5]) + FH / 2;
    const ck = st.col + '|' + st.slot + '|' + st.f; if (!st._cur || st._cur.k !== ck) st._cur = { k: ck, t: now };
    const p = ZA.calm ? 1 : ZA.eBack((now - st._cur.t) / 140), bob = ZA.calm ? 0 : 3 * u * ZA.breathe(now / 1000, 1.2);
    if (cy != null && !Number.isNaN(cy)) zaCursor(cx - bob, cy, 'right', 40 * u * (0.6 + 0.4 * p), E(0.36, 0.18));
  }
  ctx.restore();
  // (7) the description (or the message line, or the armed line), the prompts, Back
  const armed = st.arm >= 0 && st.arm === st.slot && st.col === 0 && !!team.mons[st.arm];
  let desc = '';
  if (st.ren) desc = 'Name this team: up to 24 characters.';
  else if (armed) desc = zaArmLine(st, team);
  else if (!set) desc = 'Add a Pok\u00E9mon to this team from the Pok\u00E9dex.';
  else if (st.col === 0) desc = 'The Pok\u00E9mon marked Lead goes out first.';
  else if (f === 'species') desc = 'Change this Pok\u00E9mon. Its level, nature and item stay.';
  else if (f === 'level') desc = 'Level 1 to 100. Higher levels raise every stat.';
  else if (f === 'ability') { const ab = DEX.abilities[toId(set.ability)]; desc = [(ab && (ab.shortDesc || ab.desc)) || set.ability, ABILITY_WORKS(toId(set.ability)) ? '' : 'Not active in PokeArena yet.']; }
  else if (f === 'item') { const itm = set.item && DEX.items[toId(set.item)]; desc = !set.item ? 'No held item.' : [(itm && itm.shortDesc) || set.item, ITEM_WORKS(toId(set.item)) ? '' : 'Not active in PokeArena yet.']; }
  else if (f === 'nature') desc = nm && nm.plus && nm.plus !== nm.minus ? `Raises ${ZA_NAT[nm.plus]}, lowers ${ZA_NAT[nm.minus]}.` : 'No stat changes.';
  else if (mv) desc = (ARCH_INFO[archetype(mv)] || [])[1] || '';
  else desc = 'Pick a move for this slot.';
  if (ZT.s && zaUiNow() - ZT.t < 2200) zaToastDraw(); else zaDesc(desc, F.X(768), F.Y(754), F.X(96), F.X(1440), u, E(0.3, 0.2), E(0.3, 0.3));
  ZA.descNow = '';
  if (st.ren) hot(0, 0, VW, VH, { click: () => scene.renameEnd(true) });   // a click anywhere but Back and the prompts keeps the name
  backButton(st.ren ? () => scene.renameEnd(false) : armed ? () => { st.arm = -1; } : () => scene.leave(), { label: st.ren || armed ? 'Cancel' : 'Back' });
  const Ed = zaEdges(); zaPrompts(st.ren ? [[[pad ? 'xbox_a' : 'key_enter'], 'Save', () => scene.renameEnd(true)]] : zaEditPairs(scene, st, team), zaSlotR(Ed), Ed.B - 34 * u, u);
}

// (zaWrap moved up into the kit, K1.1: the same call, measured in the face it draws with, the last line ellipsized)

// ================================================================ pickers: species grid, searchable lists (moves, items) ================================================================
function zaSearchBox(x, y, w, h, q, placeholder) {
  zaGlass(x, y, w, h, { r: h / 2, fill: 'rgba(2,16,44,0.7)', glow: q ? ZA.val : null, line: 'rgba(255,255,255,0.4)' });
  ZI.draw(ctx, 'ph-magnifying-glass', x + h * 0.55, y + h / 2, h * 0.45, q ? ZA.val : 'rgba(255,255,255,0.7)');
  const caret = Math.floor(zaUiNow() / 500) % 2 ? '_' : ' ', fs = Math.max(12, Math.min(16, h * 0.4));
  text(q ? q + caret : placeholder, x + h * 0.95, y + h / 2 + 1, fs, q ? '#fff' : '#8fb4dc', 'left', null);
  hot(x, y, w, h, { field: true });   // touch.js: a tap opens the phone keyboard
}
// teambuilder.js's searchKeys, with an extra hook first (X: no copy of its typing rules): extra(e) true eats the key
function zaPickKeys(st, refilter, extra) {
  const type = searchKeys(st, refilter);
  // bug-hunt P2: Backspace that just emptied the search (or is still held or tapped within 600 ms of it) is eaten, so clearing a query
  // never overshoots into Back; a fresh Backspace on an empty search still goes Back
  return e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; if (extra && extra(e)) return;
    if (e.key === 'Backspace') { const t = performance.now(); if (!st.q && (e.repeat || t - (st._bsT || -1e9) < 600)) { st._bsT = t; st.ate = true; return; } if (st.q) st._bsT = t; }
    type(e);
  };
}
function zaScrollRail(x, y, h, off, vis, total, onJump) {
  if (total <= vis) return;
  const kh = Math.max(18, h * vis / total), ky = y + (h - kh) * off / (total - vis);
  zaRR(x, y, 4, h, 2); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill(); zaRR(x, ky, 4, kh, 2); ctx.fillStyle = ZA.val; ctx.fill();
  hot(x - 14, y, 32, h, { click: () => onJump(clamp(Math.round((MOUSE.y - y - kh / 2) / (h - kh) * (total - vis)), 0, total - vis)) });
}
// B.P3 pickers pass (VISUAL-PLAN §4.2 Pickers, §7; reviewed against za_tm.jpg): on the desktop the three pickers take Teams' grammar on the
// design frame: the kit header, a search row (and the species grid's generation chips, the lists' filter) at y 120, za_tm rows or tiles
// (idle 10%, the selected one the white slab with the lime chevron), the detail card on the right (the white strip, its picture, the slabD
// body), the description at 754, glyph + verb prompts and Back at 830. Page jumps: PageUp / PageDown or LB / RB, Home / End. Choosing goes
// back to the editor with the Back entrance, where the changed field plays its value swap. Phones keep their layouts
function zaSearchRow(x, y, w, h, q, ph, u) {
  zaRR(x, y, w, h, 8 * u); ctx.fillStyle = q ? 'rgba(255,255,255,0.18)' : ZA.slabD; ctx.fill();
  ZI.draw(ctx, 'ph-magnifying-glass', x + 26 * u, y + h / 2, 22 * u, '#fff', q ? 1 : 0.7);
  ctx.save(); ctx.font = ZA.fB(22 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  if (q) {
    const t = zaFit(q, w - 72 * u); ctx.fillStyle = '#fff'; ctx.fillText(t, x + 50 * u, y + h / 2 + u);
    if (ZA.calm || Math.floor(zaUiNow() / 530) % 2 === 0) ctx.fillRect(x + 52 * u + zaW(t, ctx.font), y + h / 2 - 12 * u, 2 * u, 24 * u);
    ctx.fillStyle = ZA.cue; ctx.fillRect(x + 8 * u, y + h - 3 * u, w - 16 * u, 3 * u);
  } else { ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillText(zaFit(ph, w - 72 * u), x + 50 * u, y + h / 2 + u); }
  ctx.restore();
  hot(x, y, w, h, { field: true });   // touch.js: a tap opens the phone keyboard
}
// the picker's detail card frame: the white strip (56u) and the slabD body from y + 56 + pic to the foot; returns the strip's centre y
function zaPickCard(x, y, w, h, pic, u) {
  ctx.beginPath(); ctx.roundRect(x, y, w, 56 * u, [14 * u, 14 * u, 0, 0]); ctx.fillStyle = '#fefefe'; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y + 56 * u + pic, w, h - 56 * u - pic, [0, 0, 14 * u, 14 * u]); ctx.fillStyle = ZA.slabD; ctx.fill();
  return y + 28 * u;
}
// a lime chevron for a list or a grid: it pops where the selection lands (140 ms) and bobs; st._pc = { k, t }
function zaPickCursor(st, key, x, y, dir, s, a) {
  const now = zaUiNow(); if (!st._pc || st._pc.k !== key) st._pc = { k: key, t: now };
  const p = ZA.calm ? 1 : ZA.eBack((now - st._pc.t) / 140), bob = ZA.calm ? 0 : 3 * zaFrame().u * ZA.breathe(now / 1000, 1.2);
  zaCursor(x - (dir === 'right' ? bob : 0), y - (dir === 'down' ? bob : 0), dir, s * (0.6 + 0.4 * p), a);
}
SpeciesPicker = function (edit, slot) {
  const all = zaDexList();
  const st = { sel: 0, tab: 0, q: '', ate: false, list: all, off: 0 };
  const refilter = () => {
    const q = toId(st.q), hits = all.filter(id => (!st.tab || GEN_OF(DEX.species[id].num) === st.tab) && toId(DEX.species[id].name).includes(q));
    if (q === 'jarona' && DEX.species.flowery) { st.list = ['flowery']; st.sel = 0; return; }
    st.list = q ? [...hits.filter(id => toId(DEX.species[id].name).startsWith(q)), ...hits.filter(id => !toId(DEX.species[id].name).startsWith(q))] : hits;
    st.sel = 0; st.follow = true;
  };
  const setTab = t => { st.tab = (t + 10) % 10; refilter(); zaSfx('tab'); };
  // the current species starts selected
  { const cur = edit.set && edit.set(), id = cur && toId(cur.species), i = id ? all.indexOf(id) : -1; if (i >= 0) { st.sel = i; st.follow = true; } }
  const choose = id => {
    if (!id) return; edit.setSpecies(slot, id);
    if (zaC()) { zaSfx('confirm'); setScene(edit); } else zaBGo(st, () => setScene(edit), 1, 'confirm');
  };
  const back = () => { if (zaC()) setScene(edit); else zaBGo(st, () => setScene(edit), 1, 'back'); };
  const onKey = zaPickKeys(st, refilter, e => {
    if (e.key === 'Tab') { setTab(st.tab + (e.shiftKey ? -1 : 1)); st.ate = true; return true; }
    if (e.key === 'Home' || e.key === 'End') { st.sel = e.key === 'Home' ? 0 : Math.max(0, st.list.length - 1); st.follow = true; zaSfx('move'); return true; }
  });
  const geo = () => {
    const C = zaC(), u = clamp(Math.min(VW / 1280, VH / 720), 0.5, 1.25), m = C ? 8 : Math.round(26 * u), cell = C ? 54 : Math.round(84 * u), top = C ? 84 : Math.round(146 * u), bot = C ? 44 : Math.round(134 * u);
    if (!C) return { C, cols: 8, rows: 4 };   // the desktop grid on the design frame (zaSpeciesDesk)
    const cols = Math.max(3, Math.floor((VW - m * 2 - 14) / cell)), rows = Math.max(1, Math.floor((VH - top - bot) / (cell + (C ? 2 : 0)))), gw = cols * cell, x0 = Math.round((VW - gw - 14) / 2);
    return { C, u, m, cell, top, bot, cols, rows, gw, x0, ch: cell + (C ? 2 : 0) };
  };
  return {
    st, zaFramed: true, enter() { window.addEventListener('keydown', onKey); }, exit() { window.removeEventListener('keydown', onKey); },
    update() {
      if (st.leave) return;
      const n = st.list.length, g = geo(), c = g.cols, last = Math.max(0, n - 1), s0 = st.sel;
      const dir = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some(k => KEYS[k]) ? '' : INPUT.menu;
      if (dir === 'left') st.sel = Math.max(0, st.sel - 1);
      if (dir === 'right') st.sel = Math.min(last, st.sel + 1);
      if (dir === 'up') st.sel = Math.max(0, st.sel - c);
      if (dir === 'down') st.sel = Math.min(last, st.sel + c);
      if (INPUT.hit('TABL') && !KEYS.KeyQ) st.sel = Math.max(0, st.sel - c * g.rows);
      if (INPUT.hit('TABR') && !KEYS.KeyE) st.sel = Math.min(last, st.sel + c * g.rows);
      if (st.sel !== s0) zaSfx('move');   // ui-code #23: one tick per focus change (the mouse's hover ticks in resolveHot)
      if (INPUT.hit('LT')) setTab(st.tab - 1);
      if (INPUT.hit('RT')) setTab(st.tab + 1);
      st.sel = clamp(st.sel, 0, last);
      if (dir || INPUT.hit('TABL') || INPUT.hit('TABR')) st.follow = true;
      if (okHit() && !st.ate) choose(st.list[st.sel]); else if (backHit() && !st.ate) back();
      st.ate = false;
    },
    draw() {
      const g = geo(), ids = st.list, pad = INPUT.usingPad;
      if (!g.C) return zaSpeciesDesk(st, ids, setTab, choose, back, edit, slot);
      bgFill(); const { C, u, m, cell, cols, rows, x0, top, ch } = g;
      const tr = Math.ceil(ids.length / cols), mo = Math.max(0, tr - rows);
      if (st.follow) { const row = Math.floor(st.sel / cols); st.off = row < st.off ? row : row >= st.off + rows ? row - rows + 1 : st.off; st.follow = false; }
      st.off = clamp(st.off | 0, 0, mo); const off = st.off;
      zaSearchBox(m, 4, VW - m - 110, 38, st.q, pad ? 'LT/RT: generation' : 'Search a name'); text(`${ids.length}`, VW - 118 - 14, 24, 11, 'rgba(255,255,255,0.7)', 'right', null, 'Silkscreen');
      const tabY = 46, tabH = 34, tabW = (VW - m * 2) / 10;
      for (let t = 0; t < 10; t++) { const x = m + t * tabW, on = t === st.tab; zaBtn(x + 1, tabY, tabW - 2, tabH, t ? 'G' + t : 'ALL', () => setTab(t), { on, size: 12, r: 10 }); }
      const wheel = d => { st.off = clamp(st.off + d, 0, mo); const rw = clamp(Math.floor(st.sel / cols), st.off, st.off + rows - 1); st.sel = clamp(rw * cols + st.sel % cols, 0, Math.max(0, ids.length - 1)); };
      for (let i = off * cols; i < Math.min(ids.length, (off + rows) * cols); i++) {
        const x = x0 + (i % cols) * cell, y = top + (Math.floor(i / cols) - off) * ch, on = i === st.sel, sp = DEX.species[ids[i]], w = cell - 4, h = ch - 4;
        hot(x, y, w, h, { hover: () => { if (!zaTouch()) st.sel = i; }, click: () => { st.sel = i; choose(ids[i]); }, wheel });
        zaGlass(x, y, w, h, { r: 10, fill: on ? 'rgba(30,130,210,0.92)' : 'rgba(5,30,80,0.5)' });
        const im = portrait(ids[i]), ps = w - 16; if (im) ctx.drawImage(im, x + (w - ps) / 2, y + 3, ps, ps);
        else zaBallMark(x + w / 2, y + 3 + ps / 2, ps);   // still streaming in
        const nm = sp.name.length > 8 ? sp.name.slice(0, 7) + '.' : sp.name; text(nm, x + w / 2, y + h - 8, 9, on ? '#fff' : '#dff0ff', 'center', null, 'Silkscreen');
      }
      if (!ids.length) text('No Pokemon match', VW / 2, top + 60, 18, '#fff', 'center', null);
      zaScrollRail(x0 + g.gw + 4, top, rows * ch - 4, off, rows, tr, o => { wheel(o - st.off); });
      const sp = DEX.species[ids[st.sel]];
      if (sp) {   // name, types, base stats
        const by = VH - g.bot, nm = `#${sp.num} ${sp.name.toUpperCase()}`, ns = 14, cy = by + 10, cth = 20;
        const nw = ctxW(nm, ns); let cx = m + 6; text(nm, cx, cy, ns, '#fff', 'left', '#000'); cx += nw + 12;
        for (const t of sp.types) cx += zaTypeChip(t, cx, cy - cth / 2, cth, 1) + 5;   // B4: no text on a type colour
        const bs = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'], top2 = Math.max(...bs.map(k => sp.baseStats[k])), fs = 11;
        const parts = [...bs.map(k => [`${k.toUpperCase()} ${sp.baseStats[k]}`, sp.baseStats[k] === top2 ? ZA.gold : '#e0f2ff']), ['BST ' + bs.reduce((a, k) => a + sp.baseStats[k], 0), 'rgba(255,255,255,0.7)']];
        let sx = m + 6; const sy = cy + 18; parts.forEach(p => { text(p[0], sx, sy, fs, p[1], 'left', null); sx += ctxW(p[0], fs) + 14; });
      }
      backButton(back, { top: C });
    },
  };
};
// the species grid, desktop: the search row (96-440) and the generation chips (456-1052) at y 120; eight columns of 112 × 126 tiles on a
// 120 × 134 pitch (96-1056 x 184-720); the selected one's card (1088-1440): No. + name, its HOME art on the type's pastel, type chips,
// the base stats (bars / 180) and their total
function zaSpeciesDesk(st, ids, setTab, choose, back, edit, slot) {
  zaBg('list'); const F = zaFrame(), u = F.u, V = zaVisit(st), E = V.E, now = V.now, pad = INPUT.usingPad, cols = 8, rows = 4, n = ids.length;
  if (st._vn !== ZA.sceneN) { st._vn = ZA.sceneN; st._pc = null; st._cd = null; }
  const tr = Math.ceil(n / cols), mo = Math.max(0, tr - rows);
  if (st.follow) { const row = Math.floor(st.sel / cols); st.off = row < (st.off | 0) ? row : row >= (st.off | 0) + rows ? row - rows + 1 : st.off | 0; st.follow = false; }
  st.off = clamp(st.off | 0, 0, mo); const off = st.off;
  ctx.save(); if (zaExit(st, u)) { ctx.restore(); return; }
  zaHeader('Choose a Pok\u00E9mon', undefined, 'squares-four');
  ctx.save(); ctx.globalAlpha *= E(0.02, 0.24);
  zaSearchRow(F.X(96), F.Y(120), 344 * u, 48 * u, st.q, pad ? 'A keyboard searches' : 'Type a name to search', u);
  for (let t = 0; t < 10; t++) zaBtn(F.X(456 + t * 60), F.Y(120), 56 * u, 48 * u, t ? String(t) : 'All', () => setTab(t), { on: t === st.tab, size: 20 * u, r: 8 * u });
  ctx.restore();
  const wheel = d => { if (now - (st._whT || 0) < 60) return; st._whT = now; st.off = clamp(st.off + Math.sign(d), 0, mo); const rw = clamp(Math.floor(st.sel / cols), st.off, st.off + rows - 1); st.sel = clamp(rw * cols + st.sel % cols, 0, Math.max(0, n - 1)); };
  let cur = null;
  if (st._sw !== ZA.sceneN) { st._sw = ZA.sceneN; if (!V.back && !ZA.calm) zaSfx('tab', 0, { at: Math.max(0, 172 - V.T * 1000), vol: 0.2 }); }   // one swish as the grid's first tile lands (premium B3)
  for (let i = off * cols; i < Math.min(n, (off + rows) * cols); i++) {
    const c = i % cols, r = Math.floor(i / cols) - off, x = F.X(96 + c * 120), y = F.Y(184 + r * 134), w = 112 * u, h = 126 * u, on = i === st.sel, hov = !on && overRect(x, y, w, h);
    const a = E(0.04 + zaStagger(c + r * cols, cols, rows, 20, 200), 0.24), sp = DEX.species[ids[i]];
    ctx.save(); ctx.globalAlpha *= a;
    zaRR(x, y, w, h, 8 * u); ctx.fillStyle = on ? ZA.rowOn : ZA.row; ctx.fill(); if (!on) zaHovFill(zaHovK(x, y, hov));
    const im = portrait(ids[i]), ps = 88 * u; if (im && im.naturalWidth) ctx.drawImage(im, x + (w - ps) / 2, y + 8 * u, ps, ps); else zaBallMark(x + w / 2, y + 8 * u + ps / 2, ps);
    ctx.font = ZA.fB(16 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = on ? ZA.inkL : '#fff';
    ctx.fillText(zaFit(zaName(sp), w - 12 * u), x + w / 2, y + h - 17 * u + u);   // names by width (ui-code #21)
    ctx.restore();
    hot(x, y, w, h, { hover: () => { if (!zaTouch() && st.sel !== i) st.sel = i; }, click: () => { st.sel = i; choose(ids[i]); }, wheel });
    if (on) cur = { x: x + w / 2, y: y + 4 * u, a };   // the chevron in the 8u gap, clear of the name on the tile above
  }
  if (!n) { ctx.save(); ctx.font = ZA.fB(24 * u); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillText('No Pok\u00E9mon match.', F.X(576), F.Y(300)); ctx.restore(); }
  if (cur) zaPickCursor(st, st.sel, cur.x, cur.y, 'down', 24 * u, cur.a * E(0.36, 0.18));
  if (tr > rows) {   // the rail (white thumb: the accent is the primary bar's); a click jumps
    const ty = F.Y(184), th = 536 * u, kh = Math.max(24 * u, th * rows / tr), ky = ty + (th - kh) * off / mo, rx = F.X(1066);
    zaRR(rx, ty, 3 * u, th, 1.5 * u); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill(); zaRR(rx, ky, 3 * u, kh, 1.5 * u); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
    hot(rx - 10 * u, ty, 24 * u, th, { click: () => { const o = clamp(Math.round((MOUSE.y - ty - kh / 2) / (th - kh) * mo), 0, mo); st.off = o; st.sel = clamp(o * cols + st.sel % cols, 0, n - 1); }, wheel });
  }
  // the card
  const sp = DEX.species[ids[st.sel]], ca = E(0.06, 0.28), x = F.X(1088) + (ZA.calm ? 0 : (1 - ca) * 32 * u), y = F.Y(120), w = 352 * u, h = 600 * u, pic = 240 * u;
  if (sp) {
    if (!st._cd || st._cd.id !== sp.id) st._cd = { id: sp.id, t: st._cd ? now : -1e9 };
    const k = ZA.calm ? 1 : ZA.ease((now - st._cd.t) / 140);
    ctx.save(); ctx.globalAlpha *= ca;
    const cy = zaPickCard(x, y, w, h, pic, u);
    ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px'; ctx.globalAlpha *= 0.4 + 0.6 * k;
    ctx.font = ZA.fB(17 * u); ctx.fillStyle = 'rgba(46,45,50,0.6)'; const no = 'No. ' + String(sp.num).padStart(3, '0'); ctx.fillText(no, x + 20 * u, cy + u);
    ctx.font = ZA.fB(28 * u); ctx.fillStyle = ZA.inkL; const nx = x + 30 * u + zaW(no, ZA.fB(17 * u)); ctx.fillText(zaFit(zaName(sp), x + w - 20 * u - nx), nx, cy + u);
    ctx.restore();
    zaPastel(x, y + 56 * u, w, pic, sp.types[0], 0);
    const im = portrait(sp.id), s2 = 208 * u; if (im && im.naturalWidth) { ctx.save(); ctx.globalAlpha *= k; ctx.drawImage(im, x + (w - s2) / 2, y + 56 * u + (pic - s2) / 2 + (1 - k) * 8 * u, s2, s2); ctx.restore(); }
    let tx = x + 20 * u; const ty = y + 56 * u + pic + 32 * u; for (const t of sp.types) tx += zaTypeChip(t, tx, ty - 13 * u, 26 * u, u) + 6 * u;
    const bs = ZA_STATS, best = Math.max(...bs.map(([q]) => sp.baseStats[q]));
    ctx.save(); ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
    bs.forEach(([q, lab], j) => {
      const ry = ty + 44 * u + j * 28 * u, v = sp.baseStats[q];
      ctx.font = ZA.fB(17 * u); ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.fillText(lab, x + 20 * u, ry + u);
      zaRR(x + 104 * u, ry - 4 * u, 160 * u, 8 * u, 2 * u); ctx.fillStyle = 'rgba(1,40,60,0.45)'; ctx.fill();
      zaRR(x + 104 * u, ry - 4 * u, Math.max(4 * u, 160 * u * Math.min(1, v / 180) * k), 8 * u, 2 * u); ctx.fillStyle = v === best ? ZA.mint : 'rgba(255,255,255,0.92)'; ctx.fill();
      ctx.font = ZA.fB(20 * u); ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; ctx.fillText(String(v), x + w - 20 * u, ry + u);
    });
    const tot = bs.reduce((s, [q]) => s + sp.baseStats[q], 0), ry = ty + 44 * u + 6 * 28 * u + 6 * u;
    ctx.fillStyle = ZA.hair; ctx.fillRect(x + 20 * u, ry - 18 * u, w - 40 * u, 1.5 * u);
    ctx.font = ZA.fB(17 * u); ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillText('Total', x + 20 * u, ry + u);
    ctx.font = ZA.fB(22 * u); ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; ctx.fillText(String(tot), x + w - 20 * u, ry + u);
    ctx.restore(); ctx.restore();
  }
  ctx.restore();
  const desc = st.q ? `${n} Pok\u00E9mon found for \u201C${st.q}\u201D.` : st.tab ? `Generation ${st.tab}: ${n} Pok\u00E9mon.` : `All generations: ${n} Pok\u00E9mon.`;
  zaDesc(desc, F.X(768), F.Y(754), F.X(96), F.X(1440), u, E(0.3, 0.2), E(0.3, 0.3)); ZA.descNow = '';
  backButton(back);
  const Ed = zaEdges(), gen = [pad ? ['xbox_lt', 'xbox_rt'] : ['key_tab'], 'Generation', () => setTab(st.tab + 1)], pick = [[pad ? 'xbox_a' : 'key_enter'], 'Pick', () => choose(ids[st.sel])];
  zaPrompts(pad ? [gen, [['xbox_lb', 'xbox_rb'], 'Page'], pick] : [gen, pick], zaSlotR(Ed), Ed.B - 34 * u, u);
}

// ---- searchable list: search + filter + sort, rows, a side panel. o as in teambuilder.js, but drawRow / drawSide take (…, h) and know about
// compact; the desktop draws through o.rowD(it, x, y, w, h, on, u), o.card(it, x, y, w, h, u, live3d) and o.heads (zaSearchDesk) ----
SearchList = function (o) {
  const st = { q: '', sel: 0, off: 0, sort: 0, rev: false, filt: 0, ate: false, list: [] };
  const refilter = () => {
    const q = toId(st.q), F = o.filters;
    let L = o.all.filter(it => (!q || o.match(it, q)) && (!F || !st.filt || F[1](it, F[2][st.filt])));
    if (o.sorts) { const c = o.sorts[st.sort][1]; L.sort((a, b) => (st.rev ? -1 : 1) * c(a, b)); }
    st.list = o.pinned && !q && !st.filt ? [...o.pinned, ...L] : L;
    st.sel = clamp(st.sel, 0, Math.max(0, st.list.length - 1));
  };
  refilter(); st.sel = Math.max(0, st.list.indexOf(o.cur)); st.off = st.sel - 3; st.follow = true;
  const setSort = i => { if (i === st.sort) st.rev = !st.rev; else { st.sort = i; st.rev = false; } refilter(); st.follow = true; zaSfx('cycle'); };
  const setFilt = d => { const n = o.filters[2].length; st.filt = (st.filt + d + n) % n; st.sel = 0; refilter(); st.follow = true; zaSfx('cycle'); };
  // ui-code #16: the keyboard sorts and filters too, with the calls pad LT / RT, X and Y make: Tab / Shift+Tab steps the type filter,
  // ] the next sort column, [ reverses this one. None of them types (zaPickKeys takes [a-z0-9.' :-] only); e.code too, so a layout whose
  // brackets need AltGr still has the keys where a US keyboard has them. Home / End jump to the ends
  const onKey = zaPickKeys(st, () => { st.sel = 0; refilter(); }, e => {
    if (e.key === 'Tab') { if (o.filters) setFilt(e.shiftKey ? -1 : 1); return true; }
    if (o.sorts && (e.key === ']' || e.code === 'BracketRight')) { setSort((st.sort + 1) % o.sorts.length); return true; }
    if (o.sorts && (e.key === '[' || e.code === 'BracketLeft')) { setSort(st.sort); return true; }
    if (e.key === 'Home' || e.key === 'End') { st.sel = e.key === 'Home' ? 0 : Math.max(0, st.list.length - 1); st.follow = true; zaSfx('move'); return true; }
  });
  const pickIt = it => { if (!it) return; o.onPick(it); if (zaC()) { zaSfx('confirm'); setScene(o.back); } else zaBGo(st, () => setScene(o.back), 1, 'confirm'); };
  const goBack = () => { if (zaC()) setScene(o.back); else zaBGo(st, () => setScene(o.back), 1, 'back'); };
  let per = 8;
  return {
    st, zaFramed: true, enter() { window.addEventListener('keydown', onKey); }, exit() { window.removeEventListener('keydown', onKey); },
    update() {
      if (st.leave) return;
      const last = Math.max(0, st.list.length - 1), dir = navDir(), before = st.sel;
      if (dir === 'up') st.sel = Math.max(0, st.sel - 1);
      if (dir === 'down') st.sel = Math.min(last, st.sel + 1);
      if (INPUT.hit('TABL') && !KEYS.KeyQ) st.sel = Math.max(0, st.sel - per);
      if (INPUT.hit('TABR') && !KEYS.KeyE) st.sel = Math.min(last, st.sel + per);
      if (st.sel !== before) { st.follow = true; zaSfx('move'); }   // ui-code #23: one tick per focus change
      if (o.sorts && INPUT.hit('X')) setSort((st.sort + 1) % o.sorts.length);
      if (o.sorts && INPUT.hit('Y')) setSort(st.sort);
      if (o.filters && INPUT.hit('LT')) setFilt(-1);
      if (o.filters && INPUT.hit('RT')) setFilt(1);
      if (okHit() && !st.ate) pickIt(st.list[st.sel]); else if (backHit() && !st.ate) goBack();
      st.ate = false;
    },
    draw() {
      const C = zaC(), pad = INPUT.usingPad;
      if (!C) { per = zaSearchDesk(o, st, setSort, setFilt, pickIt, goBack); return; }
      bgFill(); const u = clamp(Math.min(VW / 1280, VH / 720), 0.5, 1.25), m = 8;
      const LW = Math.round(VW * 0.53), SX = m + LW + 8, SW = VW - SX - m;
      const by = 4, bh = 38;
      const sw = Math.round(LW * 0.6); zaSearchBox(m, by, sw, bh, st.q, pad ? 'Search needs a keyboard' : 'Search');
      let bx = m + sw + 6;
      if (o.filters) { const w = SX - 6 - bx; zaBtn(bx, by, w, bh, `${o.filters[0]}: ${o.filters[2][st.filt] || 'ALL'}`, () => setFilt(1), { icon: 'ph-funnel', size: 12, wheel: d => setFilt(d) }); bx += w + 6; }
      const y0 = by + bh + 4, rh = 40, listB = VH - 6;
      per = Math.max(3, Math.floor((listB - y0) / rh));
      const mo = Math.max(0, st.list.length - per);
      if (st.follow) { if (st.sel < st.off) st.off = st.sel; if (st.sel >= st.off + per) st.off = st.sel - per + 1; st.follow = false; }
      st.off = clamp(st.off | 0, 0, mo);
      const scroll = d => { st.off = clamp(st.off + d * 2, 0, mo); };
      for (let j = 0; j < per && st.off + j < st.list.length; j++) {
        const i = st.off + j, it = st.list[i], y = y0 + j * rh, on = i === st.sel, w = LW - 12;
        hot(m, y, w, rh - 4, { hover: () => { if (!zaTouch()) st.sel = i; }, click: () => { st.sel = i; pickIt(it); }, wheel: scroll });
        zaGlass(m, y, w, rh - 4, { r: 10, fill: on ? 'rgba(30,130,210,0.92)' : overRect(m, y, w, rh - 4) ? 'rgba(40,100,180,0.6)' : 'rgba(5,30,80,0.5)' });
        o.drawRow(it, m, y, w, rh - 4, on);
      }
      if (!st.list.length) text('Nothing matches', m + LW / 2, y0 + 40, 16, '#fff', 'center', null);
      zaScrollRail(m + LW - 6, y0, per * rh - 4, st.off, per, st.list.length, v => st.off = v);
      const it = st.list[st.sel];
      if (o.sorts) { zaBtn(SX, by, SW - 100, bh, `${o.sorts[st.sort][0]}`, () => { const nx = (st.sort + 1) % o.sorts.length; if (!nx) st.rev = !st.rev; st.sort = nx; refilter(); }, { icon: st.rev ? 'ph-sort-descending' : 'ph-sort-ascending', size: 12 }); text(`${st.list.length}`, SX + SW - 100 + 20, by + bh / 2, 11, 'rgba(255,255,255,0.7)', 'left', null, 'Silkscreen'); }
      if (it) o.drawSide(it, SX, y0, SW, listB - y0);
      backButton(goBack, { top: C });
    },
  };
};
// the list, desktop: the search row (and the filter) at y 120; the column heads (a click sorts; again reverses) at 184-216; rows of 48u on a
// 56u pitch to y 720 (96-856); the card at 888-1440 x 120-720. Returns the rows per page (the page jump's step)
function zaSearchDesk(o, st, setSort, setFilt, pickIt, goBack) {
  zaBg('list'); const F = zaFrame(), u = F.u, V = zaVisit(st), E = V.E, now = V.now, pad = INPUT.usingPad, n = st.list.length, it = st.list[st.sel];
  if (st._vn !== ZA.sceneN) { st._vn = ZA.sceneN; st._pc = null; }
  const LX = F.X(96), LW = 760 * u, ca = E(0.06, 0.28), cx = F.X(888) + (ZA.calm ? 0 : (1 - ca) * 32 * u), cyy = F.Y(120), cw = 552 * u, ch = 600 * u;
  const live = !!window.R3D && !st.leave && ca > 0.6, d3 = it && o.card3D ? !!o.card3D(it, cx, cyy, cw, ch, u, live) : false;   // the 3D first (it clears its own rect)
  ctx.save(); if (zaExit(st, u)) { ctx.restore(); return 8; }
  zaHeader(o.title, undefined, o.glyph);
  ctx.save(); ctx.globalAlpha *= E(0.02, 0.24);
  const sw = o.filters ? 470 * u : LW;
  zaSearchRow(LX, F.Y(120), sw, 48 * u, st.q, pad ? 'A keyboard searches' : 'Type to search', u);
  if (o.filters) { const fv = o.filters[2][st.filt]; zaBtn(LX + sw + 8 * u, F.Y(120), LW - sw - 8 * u, 48 * u, `${o.filters[0][0] + o.filters[0].slice(1).toLowerCase()}: ${fv || 'All'}`, () => setFilt(1), { icon: 'ph-funnel', size: 20 * u, r: 8 * u, on: !!st.filt, wheel: d => setFilt(Math.sign(d)) }); }
  let y0 = F.Y(184);
  if (o.heads) {   // the column heads: the sorted one white with its direction; a click sorts by it, again reverses it
    ctx.save(); ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px'; ctx.font = ZA.fB(16 * u);
    for (const [lab, si, hx, al] of o.heads) {
      const on = si === st.sort, tw = zaW(lab, ctx.font), x = LX + hx * u, lx = al === 'right' ? x - tw : al === 'center' ? x - tw / 2 : x, hv = overRect(lx - 6 * u, y0, tw + 30 * u, 32 * u);
      ctx.textAlign = 'left'; ctx.fillStyle = on || hv ? '#fff' : 'rgba(255,255,255,0.6)'; ctx.fillText(lab, lx, y0 + 16 * u + u);
      // the direction: after a left-aligned head, before the others (a right-aligned number's head keeps its right edge on the column)
      if (on) ZI.draw(ctx, st.rev ? 'ph-caret-up' : 'ph-caret-down', al === 'left' ? lx + tw + 10 * u : lx - 10 * u, y0 + 16 * u, 14 * u, '#fff');
      hot(lx - 20 * u, y0, tw + 40 * u, 32 * u, { click: () => setSort(si) });
    }
    ctx.restore(); y0 = F.Y(224);
  }
  ctx.restore();
  // rows of 48u on a 56u pitch; the pitch stretches so the last row ends on y 720 (§4.1.2) whatever the head rows above took
  const per = Math.max(3, Math.floor((F.Y(720) - y0 + 8 * u) / (56 * u))), P = (F.Y(720) - y0 + 8 * u) / per, RH = P - 8 * u, mo = Math.max(0, n - per);
  if (st.follow) { if (st.sel < st.off) st.off = st.sel; if (st.sel >= st.off + per) st.off = st.sel - per + 1; st.follow = false; }
  st.off = clamp(st.off | 0, 0, mo);
  const scroll = d => { if (now - (st._whT || 0) < 40) return; st._whT = now; st.off = clamp(st.off + Math.sign(d) * 2, 0, mo); };
  let cur = null;
  for (let j = 0; j < per && st.off + j < n; j++) {
    const i = st.off + j, row = st.list[i], y = y0 + j * P, on = i === st.sel, hov = !on && overRect(LX, y, LW, RH), a = E(0.04 + Math.min(j, 8) * 0.03, 0.24), x = LX - (ZA.calm ? 0 : (1 - a) * 32 * u);
    ctx.save(); ctx.globalAlpha *= a;
    if (on) { zaSlabPath(x, y, LW, RH, u); ctx.fillStyle = ZA.rowOn; ctx.fill(); } else { zaRR(x, y, LW, RH, 8 * u); ctx.fillStyle = row.id ? ZA.row : ZA.ghost; ctx.fill(); zaHovFill(zaHovK(x, y, hov)); }
    o.rowD(row, x, y, LW, RH, on, u);
    ctx.restore();
    hot(x, y, LW, RH, { hover: () => { if (!zaTouch() && st.sel !== i) st.sel = i; }, click: () => { st.sel = i; pickIt(row); }, wheel: scroll });
    if (on) cur = { y: y + RH / 2, a, x };
  }
  if (!n) { ctx.save(); ctx.font = ZA.fB(24 * u); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillText('Nothing matches.', LX + LW / 2, y0 + 60 * u); ctx.restore(); }
  if (cur) zaPickCursor(st, st.sel, cur.x + 10 * u, cur.y, 'right', 40 * u, cur.a * E(0.36, 0.18));
  if (n > per) {   // the rail at x 80
    const ty = y0, th = per * P - 8 * u, kh = Math.max(24 * u, th * per / n), ky = ty + (th - kh) * st.off / mo, rx = F.X(80);
    zaRR(rx, ty, 3 * u, th, 1.5 * u); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill(); zaRR(rx, ky, 3 * u, kh, 1.5 * u); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
    hot(rx - 12 * u, ty, 26 * u, th, { click: () => { st.off = clamp(Math.round((MOUSE.y - ty - kh / 2) / (th - kh) * mo), 0, mo); }, wheel: scroll });
  }
  if (it) { ctx.save(); ctx.globalAlpha *= ca; o.card(it, cx, cyy, cw, ch, u, d3); ctx.restore(); }
  ctx.restore();
  const desc = it && o.descOf ? o.descOf(it) : '';
  zaDesc(desc, F.X(768), F.Y(754), F.X(96), F.X(1440), u, E(0.3, 0.2), E(0.3, 0.3)); ZA.descNow = '';
  backButton(goBack);
  const Ed = zaEdges(), Pp = [];   // at most 4 (VISUAL-PLAN §2.1): the pad drops Pick (A) for Page on the move list
  if (o.filters) Pp.push([pad ? ['xbox_lt', 'xbox_rt'] : ['key_tab'], o.filters[0][0] + o.filters[0].slice(1).toLowerCase(), () => setFilt(1)]);
  if (o.sorts) Pp.push([[pad ? 'xbox_x' : 'key_rbracket'], 'Sort', () => setSort((st.sort + 1) % o.sorts.length)], [[pad ? 'xbox_y' : 'key_lbracket'], 'Reverse', () => setSort(st.sort)]);
  if (pad) Pp.push([['xbox_lb', 'xbox_rb'], 'Page']);
  if (Pp.length < 4) Pp.push([[pad ? 'xbox_a' : 'key_enter'], 'Pick', () => pickIt(st.list[st.sel])]);
  zaPrompts(Pp, zaSlotR(Ed), Ed.B - 34 * u, u);
  return per;
}
MovePicker = function (set, k, onPick, back) {
  const sp = DEX.species[toId(set.species)], taken = new Set(set.moves.filter((_, i) => i !== k));
  const all = legalMoves(sp).filter(id => !taken.has(id)).map(id => DEX.moves[id]);
  const CLEAR = { id: '', name: 'Remove this move' }, curId = set.moves[k] || '';
  const byName = (a, b) => a.name.localeCompare(b.name);
  const types = ['', ...Object.keys(TYPE_COLOR)];
  const gl = () => [(INPUT.usingPad || zaTouch()) ? PAD_ICONS[k] : PC_ICONS[k]];   // the device in hand only (§4.1.6)
  return SearchList({
    title: `Move ${k + 1} for ${zaName(sp)}`, glyph: 'star-four', all, cur: DEX.moves[set.moves[k]] || all[0], rowH: 40,
    pinned: set.moves[k] && set.moves.length > 1 ? [CLEAR] : null,
    match: (m, q) => toId(m.name).includes(q) || toId(m.type).startsWith(q) || toId(archWord(m)).includes(q) || toId(m.category).startsWith(q),
    filters: ['TYPE', (m, v) => m.type === v, types],
    sorts: [['TYPE', (a, b) => a.type.localeCompare(b.type) || byName(a, b), 0], ['NAME', byName, 0.2], ['CATEGORY', (a, b) => a.category.localeCompare(b.category) || byName(a, b), 0.5], ['POWER', (a, b) => (b.basePower || 0) - (a.basePower || 0) || byName(a, b), 0.68], ['COOLDOWN', (a, b) => moveCd(a) - moveCd(b) || byName(a, b), 0.8]],
    heads: [['Type', 0, 30, 'center'], ['Name', 1, 56, 'left'], ['Category', 2, 500, 'center'], ['Power', 3, 600, 'right'], ['Cooldown', 4, 700, 'right']],
    // desktop row (w 760): the HUD rhombus, the name, the style, the category disc, Power and Cooldown right-aligned; ✓ on the move in use
    rowD(m, x, y, w, h, on, u) {
      const cy = y + h / 2, W = on;
      ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
      if (!m.id) {
        zaDiamond(x + 30 * u, cy, 14 * u); ctx.lineWidth = 1.5 * u; ctx.strokeStyle = W ? 'rgba(46,45,50,0.35)' : 'rgba(255,255,255,0.35)'; ctx.stroke(); ZI.draw(ctx, 'ph-x', x + 30 * u, cy, 12 * u, W ? ZA.inkL : '#fff', 0.8);
        ctx.font = ZA.fB(22 * u); ctx.fillStyle = W ? ZA.inkL : 'rgba(255,255,255,0.8)'; ctx.fillText(m.name, x + 56 * u, cy + u); ctx.restore(); return;
      }
      zaRhombus(m.type, x + 30 * u, cy, 14 * u, W ? 'rgba(46,45,50,0.25)' : 'rgba(255,255,255,0.85)', u);
      ctx.font = ZA.fB(22 * u); ctx.fillStyle = W ? ZA.inkL : '#fff'; ctx.fillText(zaFit(m.name, 270 * u), x + 56 * u, cy + u);
      ctx.font = ZA.fBR(15 * u); ctx.fillStyle = W ? '#5d5c62' : 'rgba(255,255,255,0.65)'; ctx.fillText(zaFit(archWord(m), 130 * u), x + 340 * u, cy + u);
      zaCatDisc(m.category, x + 500 * u, cy, 11 * u);
      ctx.font = ZA.fB(22 * u); ctx.textAlign = 'right'; ctx.fillStyle = W ? ZA.inkT : '#fff';
      ctx.fillText(m.basePower ? String(m.basePower) : '\u2014', x + 600 * u, cy + u); ctx.fillText(moveCd(m).toFixed(1) + ' s', x + 700 * u, cy + u);
      if (m.id === curId) ZI.draw(ctx, 'ph-check', x + w - 28 * u, cy, 18 * u, W ? ZA.inkT : ZA.cue);
      ctx.restore();
    },
    card3D(m, x, y, w, h, u, live) { if (!m.id || !live) return false; zaMovePreview(set, m.id, x, y + 56 * u, w, 309 * u); return true; },
    // the card (w 552): the strip (the slot's glyphs, the name, its type chip), the live preview (552 × 309), the style, the move's text,
    // za_tm's footer (Category / Power / Cooldown)
    card(m, x, y, w, h, u, d3) {
      const pic = 309 * u, cy = zaPickCard(x, y, w, h, pic, u);
      ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
      let tx = x + 20 * u; for (const g of gl()) tx += icon(g, tx, cy, 26 * u, 'left') + 6 * u; tx += 4 * u;
      let rx = x + w - 20 * u; if (m.id) { const cw2 = zaTypeChipW(m.type, 26 * u, u); rx -= cw2; zaTypeChip(m.type, rx, cy - 13 * u, 26 * u, u); rx -= 10 * u; }
      ctx.font = ZA.fB(28 * u); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = ZA.inkL; ctx.fillText(zaFit(m.name, rx - tx), tx, cy + u);
      ctx.restore();
      if (!d3) { const g = ctx.createLinearGradient(0, y + 56 * u, 0, y + 56 * u + pic); g.addColorStop(0, '#1f6f99'); g.addColorStop(1, '#0c2d4e'); ctx.fillStyle = g; ctx.fillRect(x, y + 56 * u, w, pic); if (!m.id) ZI.draw(ctx, 'ph-x', x + w / 2, y + 56 * u + pic / 2, 64 * u, '#fff', 0.35); }
      const by = y + 56 * u + pic;
      if (!m.id) { ctx.save(); ctx.font = ZA.fBR(19 * u); ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.fillText('Leaves this slot empty.', x + 20 * u, by + 40 * u); ctx.restore(); return; }
      zaPennant(x + 20 * u, by + 14 * u, null, 22 * u, ZA.mint, archWord(m).toUpperCase(), { u, fs: 12 * u, track: 0.1 });
      zaWrap(m.shortDesc || m.desc || '', x + 20 * u, by + 54 * u, w - 40 * u, ZA.fBR(17 * u), 24 * u, 3, 'rgba(255,255,255,0.88)');
      const fy = y + h - 104 * u, cols = [x + w / 6, x + w / 2, x + w * 5 / 6], [cl, cc] = CAT[m.category] || CAT.Status;
      ctx.beginPath(); ctx.roundRect(x, fy, w, 104 * u, [0, 0, 14 * u, 14 * u]); ctx.fillStyle = 'rgba(1,40,60,0.28)'; ctx.fill();
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
      ctx.font = ZA.fB(15 * u); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ['Category', 'Power', 'Cooldown'].forEach((l, q) => ctx.fillText(l, cols[q], fy + 28 * u + u));
      zaRR(cols[0] - 42 * u, fy + 56 * u, 84 * u, 24 * u, 4 * u); ctx.fillStyle = cc; ctx.fill();
      ctx.font = ZA.fD(11 * u); ctx.letterSpacing = 0.6 * u + 'px'; ctx.fillStyle = '#fff'; ctx.fillText(cl, cols[0] + 0.3 * u, fy + 68 * u + u); ctx.letterSpacing = '0px';
      ctx.font = ZA.fB(28 * u); ctx.fillText(m.basePower ? String(m.basePower) : '\u2014', cols[1], fy + 68 * u + u); ctx.fillText(moveCd(m).toFixed(1) + ' s', cols[2], fy + 68 * u + u);
      ctx.restore();
    },
    descOf: m => m.id ? (ARCH_INFO[archetype(m)] || [])[1] || '' : 'The other moves move up to fill the slot.',
    drawRow(m, x, y, w, h, on) {
      const mid = y + h / 2;
      if (!m.id) { text(m.name, x + w / 2, mid, 13, on ? '#fff' : '#ff9db4', 'center', null); return; }
      const bd = 28; zaTypeBadge(m.type, x + 10 + bd / 2, mid, bd);
      const tx = x + 20 + bd, [cl] = CAT[m.category];
      text(m.name, tx, mid - 7, 13, '#fff', 'left', null); text(`${cl}  ${m.basePower ? 'POW ' + m.basePower : 'POW -'}  CD ${moveCd(m).toFixed(1)}s`, tx, mid + 9, 10, on ? '#e0f2ff' : 'rgba(255,255,255,0.7)', 'left', null);
    },
    drawSide(m, x, y, w, hAvail) {
      if (!m.id) { text('Leaves this slot empty', x, y + 30, 15, '#fff', 'left', null); return; }
      const ph = Math.min(w * PV_H / PV_W, hAvail * 0.58), pw = ph * PV_W / PV_H;
      zaHole3D(x, y, pw, ph, 12, () => drawMovePreview(set, m.id, x + 3, y + 3, pw - 6, ph - 6));   // B3: no 3D past the frame's corners
      zaRR(x, y, pw, ph, 12); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke();
      let yy = y + ph + 14;
      text(m.name, x + 2, yy, 16, '#fff', 'left'); yy += 22;
      const chh = 20;   // both chips centred on the line the numbers sit on
      let cx = x + zaTypeChip(m.type, x, yy - chh / 2, chh, 1) + 6;   // B4: no text on a type colour
      cx += zaTag(CAT[m.category][0], cx, yy - chh / 2, chh, CAT[m.category][1], 1) + 6;
      text(`${m.basePower ? 'POW ' + m.basePower + '  ' : ''}CD ${moveCd(m).toFixed(1)}s`, cx + 4, yy, 11, '#e0f2ff', 'left', null); yy += 20;
      const [aw, ad] = ARCH_INFO[archetype(m)] || [archetype(m), ''];
      text(aw.toUpperCase(), x + 2, yy, 12, ZA.gold, 'left', null); yy += 16;
      zaWrap(ad + (m.shortDesc ? ' ' + m.shortDesc : ''), x + 2, yy, w - 4, 11, '#d8eaff', Math.max(1, Math.floor((y + hAvail - yy) / 16)));
    },
    onPick: m => onPick(m.id), back,
  });
};
ItemPicker = function (set, onPick, back) {
  const sp = DEX.species[toId(set.species)], NONE = { id: '', name: 'No item', shortDesc: 'No held item.' };
  const mine = it => it.megaStone && DEX.species[it.megaStone]?.baseSpecies === sp.id;
  const all = Object.entries(DEX.items).map(([id, it]) => ({ id, ...it })).sort((a, b) => (mine(b) - mine(a)) || (!!a.megaStone - !!b.megaStone) || a.name.localeCompare(b.name));
  const curId = toId(set.item || '');
  return SearchList({
    title: `Held item for ${zaName(sp)}`, glyph: 'gift', all, pinned: [NONE], cur: all.find(it => it.name === set.item) || NONE, rowH: 40,
    match: (it, q) => toId(it.name).includes(q) || (it.megaStone && 'megastone'.startsWith(q)),
    // desktop row: the item's square, its name, a tag at the right end (Mega stone for this Pokémon, or not active yet); ✓ on the item held
    rowD(it, x, y, w, h, on, u) {
      const cy = y + h / 2, W = on;
      if (it.id) zaItemSq(it.name, x + 32 * u, cy, 36 * u, W ? ZA.sqW : ZA.slabD, u);
      else { zaRR(x + 14 * u, cy - 18 * u, 36 * u, 36 * u, 4 * u); ctx.fillStyle = W ? ZA.sqW : 'rgba(255,255,255,0.08)'; ctx.fill(); ZI.draw(ctx, 'ph-x', x + 32 * u, cy, 16 * u, W ? ZA.inkL : '#fff', 0.8); }
      ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
      let rx = x + w - 20 * u;
      if (it.id === curId || (!it.id && !curId)) { ZI.draw(ctx, 'ph-check', rx - 9 * u, cy, 18 * u, W ? ZA.inkT : ZA.cue); rx -= 30 * u; }
      if (mine(it)) { const pw = zaPennantW(22 * u, 'MEGA STONE', { u, fs: 12 * u }); zaPennant(rx - pw, cy - 11 * u, pw, 22 * u, ZA.mint, 'MEGA STONE', { u, fs: 12 * u }); rx -= pw + 12 * u; }
      else if (it.id && !ITEM_WORKS(it.id)) { ctx.font = ZA.fBR(15 * u); ctx.textAlign = 'right'; ctx.fillStyle = W ? 'rgba(46,45,50,0.6)' : 'rgba(255,255,255,0.6)'; ctx.fillText('Not active yet', rx, cy + u); rx -= zaW('Not active yet', ctx.font) + 12 * u; ctx.textAlign = 'left'; }
      ctx.font = ZA.fB(22 * u); ctx.fillStyle = W ? ZA.inkL : '#fff'; ctx.fillText(zaFit(it.name, rx - (x + 64 * u)), x + 64 * u, cy + u);
      ctx.restore();
    },
    // the card: the strip (the name), the item at a whole 4× on the pastel, its text, whether it does anything here
    card(it, x, y, w, h, u) {
      const pic = 240 * u, cy = zaPickCard(x, y, w, h, pic, u);
      ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px'; ctx.font = ZA.fB(28 * u); ctx.fillStyle = ZA.inkL; ctx.fillText(zaFit(it.name, w - 40 * u), x + 20 * u, cy + u); ctx.restore();
      zaPastel(x, y + 56 * u, w, pic, 'Normal', 0);
      if (it.id) itemIcon(it.name, x + w / 2, y + 56 * u + pic / 2, 128 * u); else ZI.draw(ctx, 'ph-x', x + w / 2, y + 56 * u + pic / 2, 64 * u, ZA.inkL, 0.4);
      const by = y + 56 * u + pic;
      zaWrap(it.shortDesc || it.desc || '', x + 20 * u, by + 36 * u, w - 40 * u, ZA.fBR(17 * u), 26 * u, 7, 'rgba(255,255,255,0.88)');
      if (it.id) {
        const ok = ITEM_WORKS(it.id), sy = y + h - 34 * u; ZI.draw(ctx, ok ? 'ph-check' : 'ph-warning-circle', x + 32 * u, sy, 20 * u, ok ? ZA.mint : ZA.gold);
        ctx.save(); ctx.font = ZA.fB(18 * u); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = ok ? '#fff' : ZA.gold; ctx.fillText(ok ? 'Works in PokeArena.' : 'Not active in PokeArena yet.', x + 52 * u, sy + u); ctx.restore();
      }
    },
    // the line says what picking it does; the card already carries the item's own text, so it is never said twice
    descOf: it => !it.id ? (curId ? `Take ${(all.find(x => x.id === curId) || {}).name || 'the item'} away from ${zaName(sp)}.` : `${zaName(sp)} holds nothing.`)
      : mine(it) ? `Lets ${zaName(sp)} Mega Evolve.` : it.id === curId ? `${zaName(sp)} is holding ${it.name}.` : [`Give ${it.name} to ${zaName(sp)}.`, ITEM_WORKS(it.id) ? '' : 'Not active in PokeArena yet.'],
    drawRow(it, x, y, w, h, on) {
      const mid = y + h / 2;
      itemIcon(it.name, x + 24, mid, 24);
      const tag = it.id && !ITEM_WORKS(it.id) ? 'does nothing yet' : mine(it) ? 'MEGA STONE' : '';
      text(it.name, x + 46, mid + (tag ? -6 : 0), 13, '#fff', 'left', null);
      if (tag) text(tag, x + 46, mid + 9, 10, mine(it) ? ZA.gold : (on ? '#e0f2ff' : '#8fb4dc'), 'left', null, 'Silkscreen');
    },
    drawSide(it, x, y, w, hAvail) {
      const bs = 80;
      zaGlass(x, y, bs, bs, { r: 14, fill: 'rgba(2,16,44,0.6)' }); itemIcon(it.name, x + bs / 2, y + bs / 2, bs * 0.75);
      text(it.name, x + bs + 12, y + bs * 0.34, 16, '#fff', 'left');
      if (it.id) text(ITEM_WORKS(it.id) ? 'Works in PokeArena' : 'Does nothing yet', x + bs + 12, y + bs * 0.72, 11, ITEM_WORKS(it.id) ? '#7cf0a4' : '#ff9db4', 'left', null);
      zaWrap(it.shortDesc || '', x + 2, y + bs + 18, w - 4, 12, '#e0f2ff', 8);
    },
    onPick: it => onPick(it.id ? it.name : ''), back,
  });
};

// ==== BUILDER (VISUAL-PLAN B) ====
// B.P0, the builder's bugs a player sees (docs/improve/PLAN.md UI-5; VISUAL-PLAN §3.2 B; visual-builder §2.6 B1-B6; ui-code-audit #4,
// #12, #16, #23). TeamsScene, EditScene, zaEditDraw and the pickers above call these:
//   itemIcon       B1: held-item sprites at whole device pixels, and image smoothing put back (teambuilder.js left it off for the rest of
//                  the frame, so party portraits 2-6 and the Species field's portrait drew nearest-neighbour)
//   ZK             B2: Delete reads DEL (⌫ is Backspace, and Backspace is Back); the list's [ and ] sort keys; arrow caps until K1.1's
//   zaHole3D       B3: a 3D hole cut inside its frame's rounded rect; zaShowcase: the editor's model framed at ×1.3
//   zaTypeChip     B4: za_tm's type chip, its label on navy, never on the type colour; zaTag: the category beside it, same family
//   zaBlock        ui-code #4: a disabled control that blocks the click under it and says no
//   zaArmLine, zaEditFoot, zaEditPairs   ui-code #12: the editor's armed removal; its description line, prompts and Back

// B1. teambuilder.js drew the 32 px sprite at 32 CSS px, 40 device px at DPR 1.25, nearest-neighbour: every 4th pixel doubled. Here the scale
// is a whole number of device pixels per sprite pixel and the corner snaps to the device grid (from the context's transform, so a row's
// entrance slide or the HUD's fade offset keeps it crisp); smoothing goes back to what it was. Returns the drawn width in CSS px
itemIcon = function (name, x, y, h = 24) {
  const I = window.ITEM_ICONS, id = toId(name), c = I && (I.cells[id] ?? (DEX.items[id]?.megaStone ? I.cells[Object.keys(I.cells).find(k => DEX.items[k]?.megaStone)] : undefined)), im = c !== undefined && img(I.file);
  if (!im) return 0;
  const T = ctx.getTransform(), grid = !T.b && !T.c && T.a > 0 && Math.abs(T.a - T.d) < 1e-6, d = grid ? T.a : DPR || 1;
  const k = Math.max(1, Math.round(h * d / I.size)), w = I.size * k / d;
  const px = grid ? (Math.round(T.a * (x - w / 2) + T.e) - T.e) / T.a : x - w / 2, py = grid ? (Math.round(T.d * (y - w / 2) + T.f) - T.f) / T.d : y - w / 2;
  const sm = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
  ctx.drawImage(im, (c % I.cols) * I.size, Math.floor(c / I.cols) * I.size, I.size, I.size, px, py, w, w);
  ctx.imageSmoothingEnabled = sm; return w;
};

// B2 (VISUAL-PLAN §1.9, §2.7: Backspace means Back, so Delete always shows DEL). The rest only where K1 has not drawn its own yet
Object.assign(ZK, { key_delete: ['key', 'DEL', null, 1.6] });
for (const [k, v] of Object.entries({ key_lbracket: ['key', '['], key_rbracket: ['key', ']'], key_left: ['key', null, 'caret-left', 1.2], key_right: ['key', null, 'caret-right', 1.2] })) if (!ZK[k]) ZK[k] = v;

// B3. Stage.frame() (src/battle/stage.ts) clears its rect on this canvas, and clearRect honours the clip: inside a rounded-rect clip the 3D
// shows only within the frame, never in the square corners past its arcs. draw() runs inside the clip
function zaHole3D(x, y, w, h, r, draw) { ctx.save(); zaRR(x, y, w, h, r); ctx.clip(); try { return draw(); } finally { ctx.restore(); } }
// The editor's model framed at ×1.3: stage.ts frames it at ×1.15, so a tall Pokémon's head touched the frame. Until S1 moves the stage
// itself to ×1.3 (visual-builder §4e), the shot is framed in a rect 1.15 / 1.3 the size about the same centre; the camera's view offset
// carries the studio past it, so the hole shows the same scene with room around the model. VISUAL-PLAN: wants S1. Its stage takes the
// type argument (the pastel backdrop) and frames at ×1.3 itself, or sets R3D.showcaseFit: either way this passes the rect unchanged
function zaShowcase(id, type, x, y, w, h) {
  const R = window.R3D, k = (R.showcaseFit || 0) >= 1.3 || R.showcase.length > 5 ? 1 : 1.15 / 1.3;
  return R.showcase(id, x + w * (1 - k) / 2, y + h * (1 - k) / 2, w * k, h * k, type);
}

// B4 (visual-builder §2.3): za_tm's "WATER" chip. A navy chip; the type colour only on the square that holds the white glyph; the label in
// white wide caps on the navy (14.3:1, where white on the type colour was 1.50:1 for Electric and 1.59:1 for Ice). Returns its width
function zaTypeChip(type, x, y, h, u) {
  const k = zaTypeKey(type); if (!k) return 0;
  const lab = k.toUpperCase(), fs = Math.max(10, h * 0.42);
  ctx.save(); ctx.font = ZA.fD(fs); ctx.letterSpacing = h * 0.05 + 'px';
  const w = h + 8 * u + ctx.measureText(lab).width + 10 * u;
  zaRR(x, y, w, h, 4 * u); ctx.fillStyle = ZA.chip; ctx.fill();
  ctx.beginPath(); ctx.roundRect(x, y, h, h, [4 * u, 0, 0, 4 * u]); ctx.fillStyle = TYPE_COLOR[k[0].toUpperCase() + k.slice(1)]; ctx.fill();
  ZI.draw(ctx, 'type-' + k, x + h / 2, y + h / 2, h * 0.66);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(lab, x + h + 8 * u, y + h / 2 + u);
  ctx.restore(); ctx.letterSpacing = '0px'; return w;
}
// the move's category beside its type chip, in the same family (visual-builder §4c's footer tag): r 4u, the chip's caps, white on the
// category colour (a category colour, not a type colour). Returns its width
function zaTag(label, x, y, h, fill, u) {
  const fs = Math.max(10, h * 0.42);
  ctx.save(); ctx.font = ZA.fD(fs); ctx.letterSpacing = h * 0.05 + 'px';
  const w = ctx.measureText(label).width + 20 * u;
  zaRR(x, y, w, h, 4 * u); ctx.fillStyle = fill; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(label, x + 10 * u, y + h / 2 + u);
  ctx.restore(); ctx.letterSpacing = '0px'; return w;
}

// ui-code #4 (rule R2): a disabled control registers a blocking hot rect that plays deny, so the click no longer reaches the row under it.
// dis: K2's resolveHot gives it no hover tick. wheel: the row's, so scrolling over it still scrolls
function zaBlock(x, y, w, h, wheel) { hot(x, y, w, h, { dis: true, click: () => zaSfx('deny'), wheel }); }

// ui-code #12: the line under an armed party slot, worded for the device in hand ("Press X again to remove Pikachu.")
function zaArmLine(st, team) {
  const m = team.mons[st.arm], nm = m ? (DEX.species[toId(m.species)] || {}).name || m.species : 'it';
  const how = INPUT.usingPad ? 'Press X again' : st.armBy === 'mouse' ? (zaTouch() ? 'Tap again' : 'Click again') : 'Press Delete again';
  return `${how} to remove ${nm}.`;
}
// The editor's foot: the armed line in the description's place, the message line over it while a toast shows, the prompts, and Back,
// which reads Cancel and disarms while a slot is armed (Esc, B and a right-click do the same in EditScene.update). VISUAL-PLAN: wants
// B.P1. Today's fields run to y 746, so the line keeps 30u clear of their foot (bottom, from zaEditDraw), as hint() does for Setup; on
// the P1 grid (columns end at 720) that is y 754 again
function zaEditFoot(scene, st, team, bottom = 0) {
  const C = zaC(), E = zaEdges(), u = E.u, armed = st.arm >= 0 && st.arm === st.slot && st.col === 0 && !!team.mons[st.arm];
  zaToastDraw();
  if (armed && !C) zaDesc(zaArmLine(st, team), VW / 2, Math.max(E.B - 110 * u, bottom + 30 * u), E.L + 96 * u, E.R - 96 * u, u);
  if (!C) zaPrompts(zaEditPairs(scene, st, team), zaSlotR(E), E.B - 34 * u, u);
  ZA.descNow = '';   // the editor draws its own line: nothing may carry over to the next screen's hint()
  backButton(armed ? () => { st.arm = -1; } : () => scene.leave(), { top: C, label: armed ? 'Cancel' : 'Back' });
}
// The editor's prompts (visual-builder §4c), today's bindings made visible: F2, Delete and Q / E were undiscoverable on a keyboard.
// Party: Edit · Reorder · Remove · Rename (Reorder and Remove need a second Pokémon). Fields: what the focused row takes
function zaEditPairs(scene, st, team) {
  const pad = INPUT.usingPad, set = scene.set(), ok = [pad ? 'xbox_a' : 'key_enter'], qe = pad ? ['xbox_lb', 'xbox_rb'] : ['key_q', 'key_e'];
  const ren = [[pad ? 'xbox_y' : 'key_f2'], 'Rename', () => scene.rename()], lr = [pad ? ['xbox_dpad'] : ['key_left', 'key_right'], 'Change'];
  if (st.col === 0 || !set) {
    if (!set) return [[ok, 'Add', () => scene.addMon()], ren];
    const p = [[ok, 'Edit', () => { st.col = 1; st.follow = true; zaSfx('move'); }]];
    if (team.mons.length > 1) p.push([qe, 'Reorder'], [[pad ? 'xbox_x' : 'key_delete'], 'Remove', () => scene.askRemove(st.slot, 'mouse')]);
    return p.concat([ren]);
  }
  const f = ZA_FIELDS[st.f];
  if (f === 'level') return [lr, [qe, '\u221210 / +10']];
  if (f === 'ability' || f === 'nature') return [lr, [ok, 'Next', () => (f === 'ability' ? scene.cycleAbility : scene.cycleNature)(1)]];
  const p = [[ok, 'Choose', () => scene.open(f)]];
  if (f.startsWith('move') && set.moves[+f[4]] && set.moves.length > 1) p.push([qe, 'Reorder']);
  return p;
}

// ================================================================ profile + online on phones ================================================================
const _ProfileDraw = ProfileScene.draw;
ProfileScene.draw = function () {
  if (!zaC()) return zaProfileDraw(this);   // desktop: the Profile tab (MENUS)
  bgFill(); zaHeader('PROFILE');
  const A = window.TRAINER_AVATARS || [], st = this.st, n = A.length, lw = 214, top = 52, gx = lw + 18, cell = 58, gw = VW - gx - 18;
  const c = this.cols = Math.max(3, Math.floor(gw / cell)), r = this.rows = Math.max(1, Math.floor((VH - top - 8) / cell));
  // left: the chosen trainer + name
  zaGlass(8, top, lw, VH - top - 8, { r: 16 });
  const as = 92; avatarTile(this.cur, 8 + (lw - as) / 2, top + 10, as, ZA.val);
  text((avatarById(this.cur)?.name || '').toUpperCase(), 8 + lw / 2, top + as + 22, 11, 'rgba(255,255,255,0.7)', 'center', null);
  const ny = top + as + 40; ZA.track = 2; text('NAME', 20, ny, 10, ZA.val, 'left', null); ZA.track = 0;
  { const fx = 16, fy = ny + 10, fw = lw - 16, fh = 38, caret = Math.floor(zaUiNow() / 500) % 2 ? '_' : ' ';   // the name field: no search glass (it is no search)
    zaRR(fx, fy, fw, fh, 8); ctx.fillStyle = 'rgba(2,16,44,0.7)'; ctx.fill();
    text(this.name ? this.name + caret : 'You', fx + 14, fy + fh / 2 + 1, 16, this.name ? '#fff' : 'rgba(255,255,255,0.55)', 'left', null);
    hot(fx, fy, fw, fh, { field: true }); }
  text(`${this.name.length} / 12`, 8 + lw - 12, ny, 10, 'rgba(255,255,255,0.7)', 'right', null, 'Silkscreen');
  zaBtn(16, ny + 54, lw - 16, 38, 'EDIT NAME', () => this.rename(), { icon: 'ph-pencil-simple', size: 12 });
  // right: portraits
  const trows = Math.ceil(n / c), mo = Math.max(0, trows - r);
  if (this.follow) { const row = Math.floor(st.sel / c); st.off = row < st.off ? row : row >= st.off + r ? row - r + 1 : st.off; this.follow = false; }
  st.off = clamp(st.off, 0, mo);
  zaGlass(gx - 6, top, gw + 12, VH - top - 8, { r: 16 });
  ZA.track = 2; text('CHOOSE A PORTRAIT', gx + 4, top + 12, 11, ZA.val, 'left', null); ZA.track = 0;
  const gy = top + 22, rr = Math.max(1, Math.floor((VH - gy - 8) / cell)); this.rows = rr;
  const wheel = d => { st.off = clamp(st.off + d, 0, Math.max(0, trows - rr)); };
  for (let i = st.off * c; i < Math.min(n, (st.off + rr) * c); i++) {
    const x = gx + (i % c) * cell, y = gy + (Math.floor(i / c) - st.off) * cell, sz = cell - 4, cur = A[i].id === this.cur, on = i === st.sel;
    hot(x, y, sz, sz, { hover: () => { if (!zaTouch()) st.sel = i; }, click: () => { st.sel = i; this.choose(i); }, wheel });
    zaGlass(x, y, sz, sz, { r: 10, fill: cur ? ZA.litA : on ? ZA.rowHov : ZA.row });
    drawAvatar(A[i].id, x + 4, y + 4, sz - 8);
  }
  zaScrollRail(gx + gw + 2, gy, rr * cell - 4, st.off, rr, trows, v => st.off = v);
  backButton(() => setScene(this.back || MenuScene), { top: true });
};

// ================================================================ your trainer: the creator ================================================================
// Profile → the trainer who stands at your side of the arena (src/battle/trainer.ts). Tabs: Presets (your own trainer and the 17
// ready-made Masters trainers: focus one to see it on the turntable, choose it to use it) and the creator's slots, Body to Bag: Let's Go
// parts mixed freely (src/avatar through R3D.avatar), with dye rows for skin, hair and eyes and Randomise / Undo / Default. The look
// saves as it changes (STORE 'avatar3d', look.ts's record); Choose makes it your trainer (STORE 'trainer3d' = 'custom'). Laid out on
// the 1536x864 frame like lab.html?avatar: the turntable at x 96-856, y 120-720, the Z-A list ground on the right. Mouse (hover
// focuses, click wears, wheel scrolls, drag turns), keys (arrows, Enter, Q / E tab, R randomise, Z undo, P pose) and pad (d-pad, A,
// LB / RB, Y, X, LT / RT pose, right stick turns) reach everything. Phones get a compact pixel layout of the same parts.
const TRAINER_POSES = [['', 'Idle'], ['throw', 'Throw'], ['command', 'Command'], ['cheer', 'Cheer'], ['yes', 'Thumbs up'], ['flinch', 'Flinch'], ['sad', 'Defeat'], ['idle_fold', 'Arms folded'], ['walk', 'Walk'], ['run', 'Run']];   // Walk / Run: creator and Let's Go trainers (a Masters model idles)
const ZA_CR_TABS = [['presets', 'Presets'], ['body', 'Body'], ['face', 'Face'], ['hair', 'Hair'], ['hat', 'Hat'], ['top', 'Top'], ['bottom', 'Bottom'], ['shoes', 'Shoes'], ['bag', 'Bag']];
const ZA_CR_DYES = [['skin', 'Skin', 'skin'], ['hairColour', 'Hair', 'hair'], ['iris', 'Eyes', 'iris']];
const _zaThumbs = new Map();
// an item's baked tile (public/avatar/thumb), null while it loads
function zaThumb(id) {
  let im = _zaThumbs.get(id);
  if (!im) { im = new Image(); im.src = R3D.avatar.thumb(id); _zaThumbs.set(id, im); }
  return im.complete && im.naturalWidth ? im : null;
}
// plain text in a kit face (no outline, whatever is behind it), ellipsized to maxW
function zaTxt(s, x, y, px, col = '#fff', align = 'left', face = ZA.fB, maxW) {
  ctx.save(); ctx.font = face(px); ctx.letterSpacing = '0px'; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = col;
  const t = zaPk(String(s)); ctx.fillText(maxW ? zaFit(t, maxW) : t, x, y); ctx.restore();
}
const TrainerScene = {
  back: null, zaFramed: true,
  tab: 1, focus: 0, scroll: 0, zone: 'grid', dyeRow: 0, dyeCol: 0, act: 0, pose: 0, yaw: 0, drag: null,
  look: null, undo: [], msg: '', msgT: -1e9, kp: {}, okC: null, geo: null,
  presets() { return [{ id: 'custom', name: 'Your trainer' }, ...((window.R3D && R3D.trainers) || [])]; },
  ix() { return window.R3D && R3D.avatar ? R3D.avatar.index() : null; },
  slot() { return ZA_CR_TABS[this.tab][0]; },
  enter() {
    AUDIO.playMusic(MUSIC.menu);
    const mine = this.mine = STORE.get('trainer3d', '');   // read once per visit (M.P0: no storage read per frame); choose() keeps it current
    this._match = !!STORE.get('avatarMatch', false);       // "Match my trainer": the portrait follows what is chosen here
    this.you = zaYouName();
    Object.assign(this, { look: null, undo: [], msg: '', msgT: -1e9, pose: 0, yaw: 0, zone: 'grid', scroll: 0, okC: null, kp: {}, drag: null });
    // a ready-made pick opens on Presets, at it; otherwise the creator, on the body
    this.tab = mine && mine !== 'custom' ? 0 : 1;
    this.focus = this.tab ? 0 : Math.max(0, this.presets().findIndex(t => t.id === mine));
    if (this.ensure()) this.syncFocus();
  },
  /** the look being made: the saved one (or the default), once the catalogue has loaded */
  ensure() {
    if (this.look) return this.look;
    const ix = this.ix(); if (!ix) return null;
    this.look = R3D.avatar.resolve(STORE.get('avatar3d', null) || ix.defaultLook);
    if (this.tab) this.syncFocus();
    return this.look;
  },
  /** a slot's tiles: its parts, with None first where the slot may be empty (hat, bag; the bottom under a dress) */
  tiles(slot = this.slot()) {
    const ix = this.ix(); if (!ix || slot === 'presets') return [];
    const list = ix.parts.filter(p => p.slot === slot), s = ix.slots.find(x => x.id === slot), top = this.look && ix.parts.find(p => p.id === this.look.top);
    if (s && (!s.required || (slot === 'bottom' && top && top.dress))) list.unshift(null);
    return list;
  },
  worn(slot) { const L = this.look; return !L ? null : slot === 'body' ? 'body.' + L.body : L[slot]; },
  nameOf(id) { const ix = this.ix(), p = id && ix && ix.parts.find(x => x.id === id); return p ? p.name : 'None'; },
  /** the focus on the worn item of the tab, its row in view */
  syncFocus() {
    if (!this.tab) return;
    const t = this.tiles(), w = this.worn(this.slot()), cols = this.geo ? this.geo.cols : 7;
    this.focus = Math.max(0, t.findIndex(p => (p ? p.id : null) === w));
    this.scroll = Math.max(0, Math.floor(this.focus / cols) - 1);
  },
  /** which tiles the rules allow over the current look (cached per look and tab) */
  okMap(tiles) {
    const k = this.tab + '|' + R3D.avatar.key(this.look);
    if (this.okC && this.okC.k === k) return this.okC.v;
    const slot = this.slot(), w = this.worn(slot), v = tiles.map(p => !p || p.id === w || R3D.avatar.pick(this.look, slot, p.id).ok);
    this.okC = { k, v }; return v;
  },
  // ---- actions
  say(s) { this.msg = s; this.msgT = zaUiNow(); },
  change(L, note) {
    this.undo.push(this.look); if (this.undo.length > 30) this.undo.shift();
    this.look = L; STORE.set('avatar3d', L); this.okC = null;
    this.say(note || '');
  },
  wear(slot, id) {
    const ix = this.ix(), L = this.ensure(); if (!L) return;
    const r = R3D.avatar.pick(L, slot, id);
    if (!r.ok) { this.say(`Can't wear ${this.nameOf(id)}: ${r.why}.`); zaSfx('deny'); return; }
    if (R3D.avatar.key(r.look) === R3D.avatar.key(L)) { zaSfx('move'); return; }
    const also = r.changed.map(s => `${(ix.slots.find(x => x.id === s) || {}).name || s}: ${this.nameOf(r.look[s])}`);
    this.change(r.look, [also.length ? `Also changed ${also.join(', ')}.` : '', ...r.notes].filter(Boolean).join(' '));
    zaSfx('confirm');
  },
  dye(key, hex) { const L = this.ensure(); if (!L || L[key] === hex) return; this.change({ ...L, [key]: hex }); zaSfx('cycle'); },
  randomise() { if (!this.ensure()) return; this.change(R3D.avatar.random(), 'A random look. Undo brings the last one back.'); zaSfx('confirm'); this.syncFocus(); },
  undoLast() {
    const L = this.undo.pop();
    if (!L) { this.say('Nothing to undo.'); zaSfx('deny'); return; }
    this.look = L; STORE.set('avatar3d', L); this.okC = null; this.say('Undone.'); zaSfx('back'); this.syncFocus();
  },
  reset() { const ix = this.ix(); if (!ix || !this.ensure()) return; this.change(R3D.avatar.resolve(ix.defaultLook), 'Back to the default look.'); zaSfx('confirm'); this.syncFocus(); },
  choose(id) {
    if (id === 'custom') { const L = this.ensure(); if (!L) return; STORE.set('avatar3d', L); }
    STORE.set('trainer3d', id); this.mine = id; zaSfx('primary');
    // "Match my trainer": a ready-made pick's portrait at once; your own look's bust once it is shot (zaMeTick, in draw())
    if (this._match && id !== 'custom') zaPickAvatar(ProfileScene, id);
    if (window.R3D && typeof R3D.trainerReact === 'function') R3D.trainerReact('yes');   // the trainer on the turntable nods to the pick
    const t = this.presets().find(x => x.id === id);
    this.say(id === 'custom' ? 'Your own trainer will stand at your side of the arena.' : `${t ? t.name : id} will stand at your side of the arena.`);
  },
  setTab(i) {
    if (i < 0 && !zaC()) return zaProfileTab(this, 0);   // Q on Presets (LB on a pad): back to the Profile tab (MENUS); phones wrap
    this.tab = (i + ZA_CR_TABS.length) % ZA_CR_TABS.length; this.zone = 'grid'; this.scroll = 0; zaSfx('tab');
    if (this.tab) this.syncFocus(); else this.focus = Math.max(0, this.presets().findIndex(t => t.id === this.mine));
  },
  setPose(i) { const n = TRAINER_POSES.length; this.pose = (i + n) % n; zaSfx('cycle'); },
  /** the action row: Randomise, Undo, Default on the creator's tabs, then Choose (the screen's one primary bar) */
  acts() {
    const c = [this.chosen() ? 'Chosen' : 'Choose', () => this.choose(this.shownId())];
    return this.tab ? [['Randomise', () => this.randomise()], ['Undo', () => this.undoLast()], ['Default', () => this.reset()], c] : [c];
  },
  /** the trainer on the turntable: the creator's look, or the focused preset */
  shownId() { if (this.tab) return 'custom'; const t = this.presets()[this.focus]; return t ? t.id : 'custom'; },
  chosen() { return this.mine === this.shownId(); },
  // ---- input
  key(code) { const on = !!KEYS[code], was = !!this.kp[code]; this.kp[code] = on; return on && !was; },
  count() { return this.tab ? this.tiles().length : this.presets().length; },
  view() {   // keep the focused row in view
    const G = this.geo; if (!G) return;
    const row = Math.floor(this.focus / G.cols), rows = this.tab ? G.rows : G.prow;
    if (row < this.scroll) this.scroll = row; if (row >= this.scroll + rows) this.scroll = row - rows + 1;
  },
  move(dx, dy) {
    const G = this.geo; if (!G || !this.ensure()) return;
    const n = this.count(), cols = this.tab ? G.cols : 2, nA = this.acts().length;
    if (this.zone === 'grid') {
      if (dy > 0 && Math.floor(this.focus / cols) >= Math.floor((n - 1) / cols)) { if (this.tab) { this.zone = 'dye'; this.dyeRow = 0; this.dyeCol = Math.min(this.dyeCol, this.ix().palettes.skin.length - 1); } else { this.zone = 'act'; this.act = 0; } return; }
      if (dx) this.focus = clamp(this.focus + dx, 0, n - 1);
      if (dy) this.focus = clamp(this.focus + dy * cols, 0, n - 1);
      this.view();
    } else if (this.zone === 'dye') {
      if (dy < 0 && this.dyeRow === 0) { this.zone = 'grid'; return; }
      if (dy > 0 && this.dyeRow === ZA_CR_DYES.length - 1) { this.zone = 'act'; this.act = Math.min(this.act, nA - 1); return; }
      this.dyeRow = clamp(this.dyeRow + dy, 0, ZA_CR_DYES.length - 1);
      this.dyeCol = clamp(this.dyeCol + dx, 0, this.ix().palettes[ZA_CR_DYES[this.dyeRow][2]].length - 1);
    } else {
      // desktop: Randomise / Undo / Default sit in a row over Choose
      const two = this.tab && !G.C, last = nA - 1;
      if (two && dy > 0 && this.act < last) { this.act = last; return; }
      if (two && dy < 0 && this.act === last) { this.act = 1; return; }
      if (dy < 0) { if (this.tab) { this.zone = 'dye'; this.dyeRow = ZA_CR_DYES.length - 1; } else this.zone = 'grid'; return; }
      this.act = clamp(this.act + dx, 0, nA - 1);
    }
  },
  activate() {
    if (!this.ensure()) return;
    if (this.zone === 'grid') {
      if (this.tab) { const p = this.tiles()[this.focus]; if (p !== undefined) this.wear(this.slot(), p ? p.id : null); }
      else { const t = this.presets()[this.focus]; if (t) this.choose(t.id); }
    } else if (this.zone === 'dye') { const [k, , pk] = ZA_CR_DYES[this.dyeRow], c = this.ix().palettes[pk][this.dyeCol]; if (c) this.dye(k, c); }
    else { const a = this.acts()[this.act]; if (a) a[1](); }
  },
  update(dt) {
    this.ensure();
    const d = INPUT.menu;
    if (d) {   // bug-hunt P3: the tick only when the focus moved (else the refusal at an edge), and a moved focus drops the last say()
      const sig = () => [this.zone, this.focus, this.dyeRow, this.dyeCol, this.act].join(), s0 = sig();
      this.move(d === 'left' ? -1 : d === 'right' ? 1 : 0, d === 'up' ? -1 : d === 'down' ? 1 : 0);
      if (sig() !== s0) { zaSfx('move'); this.msg = ''; } else if (INPUT.menuFresh) zaSfx('deny');
    }
    if (INPUT.hit('TABL')) this.setTab(this.tab - 1);
    if (INPUT.hit('TABR')) this.setTab(this.tab + 1);
    const kR = this.key('KeyR'), kZ = this.key('KeyZ'), kP = this.key('KeyP');
    if (this.tab && (kR || INPUT.hit('Y'))) this.randomise();
    if (this.tab && (kZ || INPUT.hit('X'))) this.undoLast();
    if (kP || INPUT.hit('RT')) this.setPose(this.pose + 1);
    if (INPUT.hit('LT')) this.setPose(this.pose - 1);
    if (okHit()) this.activate();
    if (backHit()) { zaTrainerBack(this); return; }
    // turning: a drag on the stage, or the right stick
    const S = this.geo && this.geo.stage;
    if (MOUSE.hit && S && MOUSE.x > S.x && MOUSE.x < S.x + S.w && MOUSE.y > S.y && MOUSE.y < S.y + S.h) this.drag = MOUSE.x;
    if (this.drag !== null) { if (MOUSE.down) { this.yaw += (MOUSE.x - this.drag) * 0.012; this.drag = MOUSE.x; } else this.drag = null; }
    if (INPUT.aimActive) this.yaw += INPUT.ax * dt * 3;
  },
  /** where everything goes: the design frame in u, or a phone's pixels */
  layout(C) {
    if (!C) {
      const F = zaFrame(), u = F.u, X = F.X, Y = F.Y;
      // tabs 120-154, grid 176-462 (3 rows of tiles and names), dye rows 474-572, Randomise / Undo / Default 586-632, Choose 652-708
      return { C, u, F, stage: { x: X(96), y: Y(120), w: 760 * u, h: 600 * u }, x0: X(888), pw: 552 * u, ty: Y(120), th: 34 * u, tf: 15 * u,
        gy: Y(178), cols: 7, rows: 3, t: 70 * u, px: 80 * u, py: 96 * u, names: true,
        pgy: Y(178), prow: 9, prh: 40 * u, ppy: 44.5 * u, dy: Y(474), dp: 34 * u, dh: 30 * u, df: 15 * u, dl: 72 * u, sy: Y(586), sh: 46 * u, ay: Y(652), ah: 56 * u };
    }
    const top = 52, sw = Math.floor(VW * 0.36), x0 = 8 + sw + 10, pw = VW - x0 - 10, ay = VH - 46, ah = 40, dp = 27, dh = 23, dy = ay - 6 - 3 * dp, gy = top + 40;
    const cols = Math.max(4, Math.floor((pw + 4) / 48)), rows = Math.max(1, Math.floor((dy - 4 - gy) / 48));
    return { C, u: 1, stage: { x: 8, y: top, w: sw, h: VH - top - 8 }, x0, pw, ty: top, th: 32, tf: 13, gy, cols, rows, t: 44, px: (pw + 4) / cols, py: 48, names: false,
      pgy: gy, prow: Math.max(1, Math.floor((ay - 6 - gy) / 38)), prh: 34, ppy: 38, dy, dp, dh, df: 11, dl: 40, ay, ah, aw: Math.floor(pw * 0.19) };
  },
  /** the Body tab: its two builds as big cards across the grid's ground (no field of empty space under two small tiles), by the
   *  tiles' rules (K1 / §2.4): the focus is the #fefefe slab with the lime chevron, the worn one a 2u white ring and the mint check,
   *  hover focuses, a click wears. The thumbnail fills what the name and the build line leave; returns the chevron's place */
  bodyCards(G, tiles, okM, worn, wheel) {
    const C = G.C, u = G.u, gap = C ? 8 : 16 * u, cw = (G.pw - gap) / 2, ch = G.dy - (C ? 6 : 14 * u) - G.gy, pad = C ? 8 : 16 * u;
    const nf = C ? 13 : 22 * u, sf = C ? 10 : 15 * u, sy = G.gy + ch - pad - sf * 0.6, ny = sy - sf * 0.75 - nf * 0.7, tb = ny - nf * 0.6 - (C ? 4 : 10 * u);
    const th = Math.max(0, Math.min(cw - pad * 2, tb - G.gy - pad, C ? 140 : 200 * u));
    let cur = null;
    tiles.forEach((p, i) => {
      if (!p) return;
      const x = G.x0 + i * (cw + gap), y = G.gy, foc = this.zone === 'grid' && i === this.focus, ok2 = okM[i], wn = p.id === worn;
      zaRR(x, y, cw, ch, 12 * u); ctx.fillStyle = foc ? ZA.rowOn : ok2 ? ZA.row : ZA.dis; ctx.fill();
      const tx = x + (cw - th) / 2, ty = G.gy + pad + (tb - G.gy - pad - th) / 2, im = zaThumb(p.id);
      if (im) { ctx.save(); zaRR(tx, ty, th, th, 10 * u); ctx.clip(); ctx.globalAlpha *= ok2 ? 1 : 0.35; ctx.drawImage(im, tx, ty, th, th); ctx.restore(); }
      if (wn && !foc) { zaRR(x + u, y + u, cw - 2 * u, ch - 2 * u, 11 * u); ctx.lineWidth = Math.max(1.5, 2 * u); ctx.strokeStyle = '#fff'; ctx.stroke(); }
      if (wn) { const bx = x + cw - (C ? 14 : 20 * u), by = y + (C ? 14 : 20 * u); ctx.beginPath(); ctx.arc(bx, by, Math.max(8, 12 * u), 0, 6.283); ctx.fillStyle = ZA.mint; ctx.fill(); ZI.draw(ctx, 'ph-check', bx, by, Math.max(10, 16 * u), ZA.ink); }
      zaTxt(p.name, x + cw / 2, ny, nf, foc ? ZA.inkL : ok2 ? '#fff' : 'rgba(255,255,255,0.45)', 'center', ZA.fB, cw - pad * 2);
      zaTxt(p.body === 'm' ? 'Chase\u2019s build' : 'Elaine\u2019s build', x + cw / 2, sy, sf, foc ? 'rgba(46,45,50,0.7)' : 'rgba(255,255,255,0.72)', 'center', ZA.fBR, cw - pad * 2);
      if (foc) cur = { x: x + cw / 2, y: y + 6 * u };
      hot(x, y, cw, ch, { hover: () => { this.zone = 'grid'; this.focus = i; }, click: () => { this.zone = 'grid'; this.focus = i; this.wear('body', p.id); }, wheel });
    });
    return cur;
  },
  descOf() {
    if (this.msg && zaUiNow() - this.msgT < 4500) return this.msg;
    const ix = this.ix();
    if (!this.tab) { const t = this.presets()[this.focus]; return !t ? '' : t.id === 'custom' ? 'Your own trainer: mix Let\u2019s Go parts in the other tabs.' : `${t.name}, ready-made. Choose to have them at your side.`; }
    if (this.zone === 'dye') return ['Skin tone.', 'Hair colour.', 'Eye colour.'][this.dyeRow];
    if (this.zone === 'act') { const a = this.acts()[this.act]; return a ? { Randomise: 'Roll a whole new look.', Undo: 'Take back the last change.', Default: 'Start again from the default look.', Choose: 'Have this trainer at your side of the arena.', Chosen: 'This is your trainer.' }[a[0]] : ''; }
    const p = this.tiles()[this.focus], s = this.slot();
    if (p === null) return s === 'bottom' ? 'Nothing under the dress.' : `No ${s}.`;
    if (!p || !ix) return '';
    if (p.slot === 'body') return `${p.name}: ${p.body === 'm' ? 'Chase\u2019s' : 'Elaine\u2019s'} build.`;
    return `${p.name}. From ${p.src.replace(/^Let's Go: /, '')}'s wardrobe in Let\u2019s Go.`;
  },
  draw() {
    if (zaC()) { bgFill(); zaHeader('YOUR TRAINER'); }   // desktop: MENUS' wrapper drew the ground and the Profile · 3D trainer tab bar
    const C = zaC(), ix = this.ix(), L = this.ensure(), G = this.geo = this.layout(C), u = G.u, S = G.stage, mine = this.mine;
    // ---- the turntable: the creator's look, or the focused preset
    const id = this.shownId(), clip = TRAINER_POSES[this.pose][0], sr = C ? 12 : 14 * u;
    // M.P0 (visual-menus §5d.1): the 3D hole is clipped to the stage's rounded rect (Stage.frame's clearRect honours the clip), so the
    // corners show the ground, not squares of sky and grass; no frame stroke. While the model streams in: a slab and the spinner, no text
    ctx.save(); zaRR(S.x, S.y, S.w, S.h, sr); ctx.clip();
    if (!this._flat && L && id === 'custom' && mine === 'custom' && this._match && this.pose === 0 && !this.drag) zaMeTick(L);
    const ok = !this._flat && !!window.R3D && (id === 'custom' ? !!L && R3D.avatar.show(L, S.x, S.y, S.w, S.h, clip, this.yaw) : R3D.trainer(id, S.x, S.y, S.w, S.h, clip));
    ctx.restore();
    // the studio's pastel in 2D while the model loads (with the ring) or while the screen fades or slides (this._flat: 3D can't fade)
    if (!ok) { zaStudio(S.x, S.y, S.w, S.h, sr); zaBusy(this._flat ? null : { x: S.x + S.w / 2, y: S.y + S.h / 2, size: C ? 22 : 28 * u }); } else zaBusy(null);
    {
      // the name on the stage's pale pastel studio (Stage's backdrop): dark ink, no splash. A mint pennant says what it is, the name in
      // the body face at 42u in proper case (VISUAL-PLAN §1.3 "trainer name on a stage"), the sub-line in the sentence face under it;
      // "Yours" is the mint IN USE pennant at the top right (§1.2 mint). Fitted so a long name never runs under the pennant
      const t = this.presets().find(x => x.id === id), k = C ? 0.55 : u, nx = S.x + (C ? 12 : 28 * u), ny = S.y + (C ? 10 : 24 * u), qh = 22 * k;
      const yw = id === mine ? zaPennantW(qh, 'YOURS', { u: k, fs: 12 * k, track: 0.12 }) : 0;
      zaPennant(nx, ny, null, qh, ZA.mint, id === 'custom' ? 'CUSTOM' : 'READY-MADE', { u: k, fs: 12 * k, track: 0.12 });
      const nf = C ? 20 : 42 * u, sf = C ? 11 : 18 * u, name = id === 'custom' ? this.you || 'Your trainer' : t ? t.name : id, nyy = ny + qh + 8 * k + nf * 0.55;
      zaTxt(name, nx - (C ? 1 : 2 * u), nyy, nf, ZA.ink, 'left', ZA.fB, S.w - (nx - S.x) - (C ? 12 : 28 * u) - (yw ? yw + 16 * k : 0));
      ctx.save(); ctx.globalAlpha *= 0.78;
      zaTxt(id === 'custom' ? 'Made from Let\u2019s Go parts' : 'Ready-made trainer', nx, nyy + nf * 0.55 + sf * 0.7, sf, ZA.ink, 'left', ZA.fBR);
      ctx.restore();
      if (yw) zaPennant(S.x + S.w - yw - (C ? 10 : 22 * u), ny, yw, qh, ZA.mint, 'YOURS', { u: k, fs: 12 * k, track: 0.12 });
      // the pose control on the stage's foot
      const pw = C ? Math.min(S.w - 16, 150) : 300 * u, ph = C ? 32 : 50 * u, px = S.x + S.w / 2 - pw / 2, py = S.y + S.h - ph - (C ? 8 : 16 * u);
      zaRR(px, py, pw, ph, 8 * u); ctx.fillStyle = 'rgba(1,22,51,0.55)'; ctx.fill();
      zaTxt(TRAINER_POSES[this.pose][1], px + pw / 2, py + ph / 2 + u, C ? 12 : 19 * u, '#fff', 'center', ZA.fB, pw - ph * 2);
      ZI.draw(ctx, 'ph-caret-left', px + ph * 0.5, py + ph / 2, ph * 0.42); ZI.draw(ctx, 'ph-caret-right', px + pw - ph * 0.5, py + ph / 2, ph * 0.42);
      hot(px, py, ph, ph, { click: () => this.setPose(this.pose - 1) }); hot(px + pw - ph, py, ph, ph, { click: () => this.setPose(this.pose + 1) });
    }
    if (!ix || !L) { zaTxt('LOADING THE WARDROBE', G.x0 + G.pw / 2, G.gy + 40 * u, C ? 13 : 20 * u, '#fff', 'center'); backButton(() => zaTrainerBack(this), { top: C }); return; }
    // ---- tabs: a row of chips (a phone: one tab between carets)
    if (!C) {
      ctx.font = ZA.fB(G.tf); ctx.letterSpacing = '0px';
      const n = ZA_CR_TABS.length, ws = ZA_CR_TABS.map(t => ctx.measureText(t[1]).width), gap = 5 * u;
      const pad = clamp((G.pw - ws.reduce((a, b) => a + b, 0) - gap * (n - 1)) / (2 * n), 4 * u, 18 * u);
      let x = G.x0;
      ZA_CR_TABS.forEach(([, lab], i) => {
        const w = ws[i] + pad * 2, on = i === this.tab;
        zaRR(x, G.ty, w, G.th, G.th / 2); ctx.fillStyle = on ? ZA.rowOn : overRect(x, G.ty, w, G.th) ? ZA.rowHov : ZA.row; ctx.fill();
        zaTxt(lab, x + w / 2, G.ty + G.th / 2 + u, G.tf, on ? ZA.inkL : '#fff', 'center');
        hot(x, G.ty, w, G.th, { click: () => this.setTab(i) }); x += w + gap;
      });
    } else {
      zaRR(G.x0, G.ty, G.pw, G.th, G.th / 2); ctx.fillStyle = ZA.row; ctx.fill();
      zaTxt(ZA_CR_TABS[this.tab][1].toUpperCase(), G.x0 + G.pw / 2, G.ty + G.th / 2 + 1, G.tf, '#fff', 'center', ZA.fD);
      ZI.draw(ctx, 'ph-caret-left', G.x0 + 18, G.ty + G.th / 2, 16); ZI.draw(ctx, 'ph-caret-right', G.x0 + G.pw - 18, G.ty + G.th / 2, 16);
      hot(G.x0, G.ty, 44, G.th, { click: () => this.setTab(this.tab - 1) }); hot(G.x0 + G.pw - 44, G.ty, 44, G.th, { click: () => this.setTab(this.tab + 1) });
    }
    const wheel = dd => { this.scroll += dd; };
    if (this.tab) {
      // ---- the item grid: thumbnails, names under them (the description line names the focused one and its wardrobe)
      const slot = this.slot(), tiles = this.tiles(), n = tiles.length, rowsT = Math.ceil(n / G.cols), okM = this.okMap(tiles), w = this.worn(slot);
      this.scroll = clamp(this.scroll, 0, Math.max(0, rowsT - G.rows));
      let cur = slot === 'body' && n <= 2 ? this.bodyCards(G, tiles, okM, w, wheel) : null;
      if (slot !== 'body' || n > 2) for (let r = 0; r < G.rows; r++) for (let k = 0; k < G.cols; k++) {
        const i = (this.scroll + r) * G.cols + k; if (i >= n) continue;
        const p = tiles[i], x = G.x0 + k * G.px, y = G.gy + r * G.py, t = G.t, worn = (p ? p.id : null) === w, foc = this.zone === 'grid' && i === this.focus, ok2 = okM[i];
        // §2.4: the focus is the #fefefe slab with the lime chevron over it (never a lime ring); what you wear is "in use": the mint ✓
        // and a 2u white ring, never the selection's white
        zaRR(x, y, t, t, 8 * u); ctx.fillStyle = foc ? ZA.rowOn : ok2 ? ZA.row : ZA.dis; ctx.fill();
        const im = p ? zaThumb(p.id) : null;
        if (im) { ctx.save(); zaRR(x + 4 * u, y + 4 * u, t - 8 * u, t - 8 * u, 6 * u); ctx.clip(); ctx.globalAlpha *= ok2 ? 1 : 0.35; ctx.drawImage(im, x + 4 * u, y + 4 * u, t - 8 * u, t - 8 * u); ctx.restore(); }
        else if (!p) ZI.draw(ctx, 'ph-x', x + t / 2, y + t / 2, t * 0.4, foc ? ZA.inkL : 'rgba(255,255,255,0.7)');
        if (worn && !foc) { zaRR(x + u, y + u, t - 2 * u, t - 2 * u, 7 * u); ctx.lineWidth = Math.max(1.5, 2 * u); ctx.strokeStyle = '#fff'; ctx.stroke(); }
        if (worn) { ctx.beginPath(); ctx.arc(x + t - 10 * u, y + 10 * u, Math.max(6, 9 * u), 0, 6.283); ctx.fillStyle = ZA.mint; ctx.fill(); ZI.draw(ctx, 'ph-check', x + t - 10 * u, y + 10 * u, Math.max(8, 12 * u), ZA.ink); }
        if (foc) cur = { x: x + t / 2, y: y + 6 * u };
        if (G.names) {
          ctx.font = ZA.fBR(11 * u); const words = (p ? p.name : 'None').split(' '), lines = [];
          for (const wd of words) { const l = lines.length ? lines[lines.length - 1] + ' ' + wd : wd; if (lines.length && ctx.measureText(l).width <= G.px - 4 * u) lines[lines.length - 1] = l; else lines.push(wd); }
          if (lines.length > 2) { lines.length = 2; lines[1] = lines[1] + '\u2026'; }
          lines.forEach((l, j) => zaTxt(l, x + t / 2, y + t + 9 * u + j * 11 * u, 11 * u, ok2 ? '#fff' : 'rgba(255,255,255,0.45)', 'center', ZA.fBR, G.px - 2 * u));
        }
        hot(x, y, t, G.py - 2 * u, { hover: () => { this.zone = 'grid'; this.focus = i; }, click: () => { this.zone = 'grid'; this.focus = i; this.wear(slot, p ? p.id : null); }, wheel });
      }
      zaScrollRail(G.x0 + G.pw + (C ? 3 : 8 * u), G.gy, G.rows * G.py - 8 * u, this.scroll, G.rows, rowsT, v => { this.scroll = v; });
      if (cur) zaCursor(cur.x, cur.y, 'down', C ? 18 : 24 * u);   // the grid's chevron, tip just inside the tile's top (§2.4 small tiles)
      // ---- dye rows: skin, hair, eyes
      ZA_CR_DYES.forEach(([key, lab, pk], r) => {
        const y = G.dy + r * G.dp, pal = ix.palettes[pk], curC = String(L[key]).toLowerCase(), focR = this.zone === 'dye' && this.dyeRow === r;
        zaRR(G.x0, y, G.pw, G.dh, 8 * u); ctx.fillStyle = focR ? ZA.rowHov : ZA.row; ctx.fill();
        zaTxt(lab, G.x0 + (C ? 8 : 14 * u), y + G.dh / 2 + u, G.df, '#fff');
        const sx = G.x0 + G.dl, pitch = Math.min(26 * u, (G.x0 + G.pw - 6 * u - sx) / pal.length), rad = Math.min(10 * u, pitch * 0.42, G.dh * 0.38);
        pal.forEach((c, k) => {
          const cx = sx + k * pitch + pitch / 2, cy = y + G.dh / 2;
          ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 6.283); ctx.fillStyle = c; ctx.fill();
          if (c.toLowerCase() === curC) { ctx.lineWidth = Math.max(1.5, 2.5 * u); ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, rad + 2.5 * u, 0, 6.283); ctx.stroke(); }
          if (focR && this.dyeCol === k) { ctx.lineWidth = Math.max(2, 3 * u); ctx.strokeStyle = ZA.lime; ctx.beginPath(); ctx.arc(cx, cy, rad + 5 * u, 0, 6.283); ctx.stroke(); }
          hot(cx - pitch / 2, y, pitch, G.dh, { hover: () => { this.zone = 'dye'; this.dyeRow = r; this.dyeCol = k; }, click: () => this.dye(key, c) });
        });
      });
    } else {
      // ---- presets: your own trainer and the ready-made ones, two columns of rows
      const list = this.presets(), cols = 2, gap = C ? 8 : 18 * u, rw = (G.pw - gap) / cols, rowsT = Math.ceil(list.length / cols);
      this.scroll = clamp(this.scroll, 0, Math.max(0, rowsT - G.prow));
      let cur = null;
      list.forEach((t, i) => {
        const row = Math.floor(i / cols) - this.scroll; if (row < 0 || row >= G.prow) return;
        const x = G.x0 + (i % cols) * (rw + gap) + 8 * u, y = G.pgy + row * G.ppy, foc = this.zone === 'grid' && i === this.focus;
        zaRow(x, y, rw - 8 * u, G.prh, { label: t.name, value: t.id === mine ? 'Yours' : '' }, foc, C ? 0.62 : u);
        if (foc) cur = { x: x + 4 * u, y: y + G.prh / 2 };
        hot(x, y, rw - 8 * u, G.prh, { hover: () => { this.zone = 'grid'; this.focus = i; }, click: () => { this.zone = 'grid'; this.focus = i; this.choose(t.id); }, wheel });
      });
      if (cur) zaCursor(Math.max(cur.x, 24 * u), cur.y, 'right', C ? 22 : 34 * u);
      zaScrollRail(G.x0 + G.pw + (C ? 3 : 8 * u), G.pgy, G.prow * G.ppy - 6 * u, this.scroll, G.prow, rowsT, v => { this.scroll = v; });
    }
    // ---- actions: Randomise, Undo, Default, and Choose (the primary bar)
    // (desktop: the three small ones in a row over a full-width Choose; a phone: all four in one row)
    {
      const acts = this.acts(), nA = acts.length, gap = C ? 5 : 8 * u, sw = C ? Math.floor(G.pw * 0.19) : (G.pw - gap * 2) / 3;
      let ax = G.x0;
      acts.forEach(([lab, fn], i) => {
        const last = i === nA - 1, foc = this.zone === 'act' && this.act === i, hover = () => { this.zone = 'act'; this.act = i; };
        const x = last && !C ? G.x0 : ax, y = last || C ? G.ay : G.sy, w = last ? G.x0 + G.pw - x : sw, h = last || C ? G.ah : G.sh;
        if (last) {
          if (C) zaBtn(x, y, w, h, lab, fn, { on: true, foc, icon: this.chosen() ? 'ph-check' : 'ph-user', hover });
          else { zaPrimaryBar(x, y, w, h, this.chosen() ? 'Your trainer' : 'Choose', { u, flash: 0 }); hot(x, y, w, h, { click: fn, hover }); }
        } else zaBtn(x, y, w, h, lab, fn, { size: C ? 11 : 18 * u, hover, foc });   // proper case (§2.6); the pad's focus is the white slab
        if (foc) zaCursor(x + w / 2, y + (C ? 6 : 10 * u), 'down', C ? 18 : 24 * u);   // tip inside the top edge (§2.4), clear of the dye rows above
        ax += w + gap;
      });
    }
    backButton(() => zaTrainerBack(this), { top: C });
    if (!C) {
      const E = zaEdges(), pad = INPUT.usingPad, ok = this.tab ? 'Wear' : 'Choose';
      zaDesc(this.descOf(), (E.L + E.R) / 2, E.B - 110 * u, E.L + 96 * u, E.R - 96 * u, u);
      zaPrompts(pad
        ? [[['xbox_a'], ok], [['xbox_lb', 'xbox_rb'], 'Tab'], ...(this.tab ? [[['xbox_y'], 'Randomise'], [['xbox_x'], 'Undo']] : [[['xbox_rt'], 'Pose']])]
        : [[['key_enter'], ok], [['key_q', 'key_e'], 'Tab', () => this.setTab(this.tab + 1)], ...(this.tab ? [[['key_r'], 'Randomise', () => this.randomise()], [['key_z'], 'Undo', () => this.undoLast()]] : [[['key_p'], 'Pose', () => this.setPose(this.pose + 1)]])],
        zaSlotR(E), E.B - 34 * u, u);
    }
  },
};
// Profile: on desktop the tabbed screen (MENUS: zaProfileDraw / zaProfileUpdate); a phone opens the creator with a button under the
// name, or Y on a pad
{
  const _pd = ProfileScene.draw, _pu = ProfileScene.update;
  ProfileScene.update = function () {
    if (!zaC()) return zaProfileUpdate(this);
    if (INPUT.hit('Y')) { TrainerScene.back = this; uiBlip(880, 0.05); setScene(TrainerScene); return; }
    _pu.call(this);
  };
  ProfileScene.draw = function () {
    if (!zaC()) return zaProfileDraw(this);
    _pd.call(this);
    if (this._tN !== ZA.sceneN) { this._tN = ZA.sceneN; this._mine = STORE.get('trainer3d', ''); }   // once per visit (M.P0: no storage read per frame)
    const L = (window.R3D && R3D.trainers) || [], mine = this._mine, cur = L.find(t => t.id === mine);
    const label = 'Your trainer' + (mine === 'custom' ? ': Custom' : cur ? ': ' + cur.name : '');   // a button: proper case (§2.6)
    const open = () => { TrainerScene.back = this; uiBlip(880, 0.05); setScene(TrainerScene); };
    const lw = 214, ny = 52 + 92 + 40; zaBtn(16, ny + 100, lw - 16, 38, label, open, { icon: 'ph-user', size: 11 });
  };
}

const _OnlineDraw = OnlineScene.draw;
OnlineScene.draw = function () {
  if (!zaC()) { _OnlineDraw.call(this); return; }
  bgFill(); this.reg = []; zaHeader('PLAY ONLINE');
  const st = this.st, teams = savedTeams(); st.team = clamp(st.team, 0, teams.length - 1);
  const team = teams[st.team]; st.lead = clamp(st.lead, 0, team.mons.length - 1);
  profileChip(VW - 92 - 10 - 8 - 130, 5, 130, 40, OnlineScene);
  backButton(() => setScene(MenuScene), { top: true });
  const lw = 232, rx = lw + 18, rw = VW - rx - 8, top = 52;
  // ----- left: team + lead -----
  zaGlass(8, top, lw, VH - top - 8, { r: 16 });
  ZA.track = 2; text('YOUR TEAM', 20, top + 14, 11, ZA.val, 'left', null); ZA.track = 0;
  const vis = 3, th = 44; this.tOff = clamp(this.tOff, 0, Math.max(0, teams.length - vis));
  if (st.team < this.tOff) this.tOff = st.team; if (st.team >= this.tOff + vis) this.tOff = st.team - vis + 1;
  const wheel = d => { this.tOff = clamp(this.tOff + d, 0, Math.max(0, teams.length - vis)); };
  for (let i = this.tOff; i < Math.min(teams.length, this.tOff + vis); i++) {
    const t = teams[i], y = top + 26 + (i - this.tOff) * (th + 3);
    uiBtn(this, 'team' + i, 16, y, lw - 16, th, { selected: i === st.team, wheel, r: 10, draw: (x, y2, w, h, tc, sel) => {
      text(t.name.length > 14 ? t.name.slice(0, 13) + '.' : t.name, x + 10, y2 + 12, 12, tc, 'left', null);
      t.mons.slice(0, 6).forEach((mn, k) => { const im = portrait(toId(mn.species)); if (im) ctx.drawImage(im, x + 8 + k * 32, y2 + 18, 26, 26); });
    } }, () => { st.team = i; st.lead = 0; this.save(); });
  }
  if (teams.length > vis) zaScrollRail(8 + lw - 8, top + 26, vis * (th + 3) - 3, this.tOff, vis, teams.length, v => this.tOff = v);
  const ey = top + 26 + vis * (th + 3) + 2;
  uiBtn(this, 'edit', 16, ey, lw - 16, 34, { label: 'EDIT TEAMS', size: 12 }, () => setScene(TeamsScene));
  ZA.track = 1; text('GOES OUT FIRST', 20, ey + 48, 10, ZA.val, 'left', null); ZA.track = 0;
  team.mons.slice(0, 6).forEach((mn, k) => { const id = toId(mn.species), tw = 34; uiBtn(this, 'lead' + k, 14 + k * (tw + 1), ey + 58, tw, 38, { selected: k === st.lead, r: 8, draw: (x, y2, w, h) => { const im = portrait(id); if (im) ctx.drawImage(im, x + 2, y2 + 4, w - 4, w - 4); } }, () => { st.lead = k; this.save(); }); });
  // ----- right: host, join, lobbies -----
  uiBtn(this, 'hostpub', rx, top, (rw - 6) / 2, 52, { label: 'PUBLIC LOBBY', sub: 'listed for anyone', size: 14 }, () => hostGame(true));
  uiBtn(this, 'hostpriv', rx + (rw - 6) / 2 + 6, top, (rw - 6) / 2, 52, { label: 'PRIVATE MATCH', sub: 'friends with a code', size: 14 }, () => hostGame(false));
  const jy = top + 60, bw = 36, codeW = 5 * (bw + 4) + 8;
  uiBtn(this, 'code', rx, jy, codeW, 46, { r: 10, fill: this.typing ? '#ffffff22' : undefined, draw: (x, y2) => {
    for (let i = 0; i < 5; i++) { const bx = x + 6 + i * (bw + 4), cur = this.typing && i === this.code.length && Math.floor(zaUiNow() / 450) % 2; rrect(bx, y2 + 5, bw, 36, 8, '#00000055', i < this.code.length ? '#ffde3b' : '#ffffff33', 2); if (this.code[i]) text(this.code[i], bx + bw / 2, y2 + 24, 20, '#fff', 'center', null); else if (cur) rrect(bx + 9, y2 + 33, 18, 3, 1, '#ffde3b'); }
  } }, () => this.editCode());
  const jw = (rw - codeW - 12) / 2;
  uiBtn(this, 'join', rx + codeW + 6, jy, jw, 46, { label: 'JOIN', size: 14, disabled: this.code.length !== 5, color: '#5ad25a', selected: this.code.length === 5 }, () => joinGame(this.code));
  uiBtn(this, 'paste', rx + codeW + 12 + jw, jy, jw, 46, { label: 'PASTE', size: 12 }, async () => {
    try { const t = (await navigator.clipboard.readText()).toUpperCase().replace(/.*JOIN=/, '').replace(/[^A-Z0-9]/g, '').slice(0, 5); if (t) { this.code = t; this.typing = true; } } catch { this.typing = true; }
  });
  const ly = jy + 54, open = [...this.lobbies.values()].filter(l => Date.now() - l.t < 120000).sort((a, b) => b.t - a.t);
  zaGlass(rx, ly, rw, VH - ly - 8, { r: 14 });
  ZA.track = 2; text('OPEN LOBBIES', rx + 12, ly + 13, 11, ZA.val, 'left', null); ZA.track = 0; if (!this.lstatus) text(`${open.length} OPEN`, rx + rw - 12, ly + 13, 10, 'rgba(255,255,255,0.7)', 'right', null, 'Silkscreen');
  const rows = 3, rh = 46; this.lOff = clamp(this.lOff, 0, Math.max(0, open.length - rows));
  const lwheel = d => { this.lOff = clamp(this.lOff + d, 0, Math.max(0, open.length - rows)); };
  if (!open.length) { if (this.lstatus.startsWith('Connecting')) spinner(rx + rw / 2, ly + 60, 10); text(this.lstatus || 'No open lobbies. Host one!', rx + rw / 2, ly + (this.lstatus.startsWith('Connecting') ? 90 : 70), 12, 'rgba(255,255,255,0.7)', 'center', null); }
  open.slice(this.lOff, this.lOff + rows).forEach((l, k) => {
    const y = ly + 26 + k * rh;
    hot(rx + 6, y, rw - 12, rh - 4, { wheel: lwheel });
    avatarTile(l.av, rx + 10, y + 2, rh - 8, '#ffffff66'); text(l.name, rx + rh + 6, y + 14, 13, '#fff', 'left', null);
    text(`${l.lead ? l.lead + ' / ' : ''}${l.n} mons  ${l.code}`, rx + rh + 6, y + 31, 10, 'rgba(255,255,255,0.7)', 'left', null, 'Silkscreen');
    uiBtn(this, 'lob' + l.code, rx + rw - 92, y + 1, 84, rh - 6, { label: 'JOIN', size: 13, color: '#5ad25a', wheel: lwheel }, () => { this.unwatch(); joinGame(l.code); });
  });
  if (this.msg) { zaGlass(rx, VH - 44, rw, 34, { r: 10, fill: 'rgba(170,30,64,0.92)' }); text(this.msg, rx + rw / 2, VH - 27, 12, '#fff', 'center', null); }
};

// lobby / status screens on phones: the originals are scaled-down 1320x800 boards
const _WaitScene = WaitScene;
WaitScene = function (code, isPublic) {
  const sc = _WaitScene(code, isPublic), orig = sc.draw;
  sc.draw = function () {
    if (!zaC()) return orig.call(sc);
    bgFill(); sc.reg = []; zaHeader('LOBBY OPEN'); backButton(() => netLeave(), { top: true });
    const m = me(), cx = VW / 2, bw = 46, bh = 58;
    ZA.track = 2; text(isPublic ? 'PUBLIC: ALSO IN THE LOBBY LIST' : 'PRIVATE: SHARE THIS CODE', cx, 62, 11, ZA.val, 'center', null); ZA.track = 0;
    code.split('').forEach((ch, i) => { const bx = cx - 2.5 * (bw + 6) + i * (bw + 6); zaGlass(bx, 74, bw, bh, { r: 10 }); text(ch, bx + bw / 2, 74 + bh / 2 + 1, 30, '#fff', 'center', null); });
    const recent = zaUiNow() - sc.copied < 1500, copy = (t, what) => { try { navigator.clipboard.writeText(t); sc.copied = zaUiNow(); sc.what = what; } catch {} };
    uiBtn(sc, 'copy', cx - 190, 144, 184, 42, { label: recent && sc.what === 'code' ? 'COPIED!' : 'COPY CODE', size: 13 }, () => copy(code, 'code'));
    uiBtn(sc, 'link', cx + 6, 144, 184, 42, { label: recent && sc.what === 'link' ? 'COPIED!' : 'COPY INVITE LINK', size: 12 }, () => copy(joinLink(code), 'link'));
    spinner(cx - 120, 218, 9); text('Waiting for an opponent' + '.'.repeat(Math.floor(zaUiNow() / 400) % 4), cx - 100, 218, 14, '#fff', 'left', null);
    ZA.track = 1; text('YOUR TEAM', cx - 108, 248, 10, ZA.val, 'left', null); ZA.track = 0;
    m.team.forEach((t, i) => portraitTile(toId(t.species), cx - 108 + i * 38, 258, 34, i === 0 ? ZA.val : 'rgba(255,255,255,0.3)'));
    uiBtn(sc, 'cancel', cx - 92, 306, 184, 42, { label: 'CLOSE LOBBY', size: 13 }, () => netLeave());
  };
  return sc;
};
const _StatusScene = StatusScene;
StatusScene = function (title, sub, cancel, showMe) {
  const sc = _StatusScene(title, sub, cancel, showMe), orig = sc.draw;
  sc.draw = function () {
    if (!zaC()) return orig.call(sc);
    bgFill(); sc.reg = []; const cx = VW / 2;
    if (showMe) vsCards(cx, 28, 70, me(), null); else spinner(cx, 80, 18);
    text(title.toUpperCase(), cx, 160, 22, '#fff', 'center', null);
    if (sub) text(sub, cx, 192, 13, 'rgba(255,255,255,0.7)', 'center', null);
    uiBtn(sc, 'cancel', cx - 100, 240, 200, 44, { label: 'CANCEL', size: 14 }, () => { sc.cancelled = true; cancel(); });
  };
  return sc;
};
const _onlineOverlay = onlineOverlay;
onlineOverlay = function () {
  if (!zaC()) return _onlineOverlay();
  if (NET.role !== 'host' || NET.guestReady) return;
  bgFill(); const cx = VW / 2;
  vsCards(cx, 30, 64, NET.cfg?.player, NET.cfg?.cpu);
  text(`WAITING FOR ${(NET.guestName || 'YOUR OPPONENT').toUpperCase()}`, cx, 158, 16, '#fff', 'center', null);
  text('Loading the arena...', cx, 182, 12, 'rgba(255,255,255,0.7)', 'center', null);
  ctx.fillStyle = ZA.hair; ctx.fillRect(cx - 160, 206, 320, 2); ctx.fillStyle = ZA.foe; ctx.fillRect(cx - 160, 205.5, 320 * Math.max(0.03, Math.min(1, NET.peerLoad || 0)), 3);   // the guest's load: a flat hairline, as on desktop
  text(Math.round(NET.peerLoad * 100) + '%', cx, 232, 13, '#fff', 'center', null);
  backButton(() => netLeave(''), { top: true });
};

// ==== MENUS (VISUAL-PLAN M) ====
// The menus (docs/improve/PLAN.md UI-10 M.P0, UI-16 M.P1-P4; VISUAL-PLAN §3.2 M, §4.2; visual-menus §2-§9): Online as Link Play, Profile
// and the 3D trainer as one tabbed place, Settings as a za_tm list beside a detail card, Controls with device tabs, a drawing of the device
// and live input, the Wait and Status screens, the host's wait over the fight (the shut shutter) and the on-screen keyboard for pads.
// Desktop layouts sit on the 1536×864 design frame; phones (zaC) keep their compact layouts above, which still get the re-skinned
// widget kit (uiBtn, uiNav, spinner) and the new Settings rows.

// ---- M.P1: the generated online screens' widget kit (online.js uiBtn, uiNav, spinner), re-skinned in place (visual-menus §2.3)
// online.js labels arrive in caps: proper case (§2.6, R7)
const ZA_LABEL = { 'COPY CODE': 'Copy code', 'COPY INVITE LINK': 'Copy invite link', 'CLOSE LOBBY': 'Close lobby', CANCEL: 'Cancel', 'COPIED!': 'Copied',
  'PUBLIC LOBBY': 'Public lobby', 'PRIVATE MATCH': 'Private match', 'EDIT TEAMS': 'Edit teams', JOIN: 'Join', PASTE: 'Paste',
  'EDIT NAME': 'Edit name', RENAME: 'Rename', DELETE: 'Delete', 'SURE?': 'Sure?', ALL: 'All' };
// a focusable widget for uiNav (spatial pad and keys) and the mouse; returns its state. o: { dis, wheel, cur: the cursor's tip and way
// ({ x, y, dir, s, key }), quiet: its act plays its own sound }. The focused one leaves sc._cur for zaNavCursor
function zaReg(sc, id, x, y, w, h, act, o = {}) {
  const dis = !!o.dis; (sc.reg || (sc.reg = [])).push({ id, x, y, w, h, act, dis, quiet: !!o.quiet });
  if (!dis) hot(x, y, w, h, { hover: () => { if (!zaTouch()) sc.focus = id; }, click: () => { sc.focus = id; if (!o.quiet) zaSfx('confirm'); act(); }, wheel: o.wheel });
  else hot(x, y, w, h, { dis: true, click: () => zaSfx('deny') });   // blocks, never focuses (R2)
  const foc = sc.focus === id && !dis;
  if (foc) sc._cur = o.cur || { x: x + 10 * (zaC() ? 1 : zaFrame().u), y: y + h / 2, dir: 'right' };
  return { foc, hov: !dis && !INPUT.usingPad && overRect(x, y, w, h), dis };
}
// the one lime cursor of a uiNav screen, at the focused widget: it pops (140 ms easeOutBack from 0.6) when the focus moves and bobs 3u
function zaNavCursor(sc, a = 1) {
  const c = sc._cur; sc._cur = null; if (!c || a <= 0) return;
  const now = zaUiNow(), u = zaC() ? 1 : zaFrame().u, key = c.key ?? sc.focus;
  if (sc._curId !== key) { sc._curId = key; sc._curT = now; }
  const p = ZA.calm ? 1 : ZA.eBack(ZA.c01((now - sc._curT) / 140)), bob = ZA.calm ? 0 : 3 * u * ZA.breathe(now / 1000, 1.2);
  zaCursor(c.x - (c.dir === 'right' ? bob : 0), c.y - (c.dir === 'down' ? bob : 0), c.dir, (c.s || 40) * u * (0.6 + 0.4 * p), a);
}
// a loading placeholder row: a faint slab with a soft band sweeping left to right (1.1 s, linear); still under reduced motion
function zaSkel(x, y, w, h, u, phase = 0) {
  zaRR(x, y, w, h, 8 * u); ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill(); if (ZA.calm) return;
  const k = ((zaUiNow() / 1000 + phase) % 1.1) / 1.1, bx = x - 140 * u + k * (w + 280 * u), g = ctx.createLinearGradient(bx - 70 * u, 0, bx + 70 * u, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.10)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.save(); zaRR(x, y, w, h, 8 * u); ctx.clip(); ctx.fillStyle = g; ctx.fillRect(x, y, w, h); ctx.restore();
}
// the 8-square web loader becomes one ring (the zaBusy look, on the canvas)
spinner = function (cx, cy, r) {
  const a0 = (zaUiNow() / 900) * 2 * Math.PI % (2 * Math.PI);
  ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * 0.22);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r, a0, a0 + Math.PI * 0.6); ctx.strokeStyle = ZA.cue; ctx.stroke(); ctx.restore();
};
// every uiBtn in R1's language: idle 10% white, hover 18%, focused or selected the white slab with ink; no pulse, no ring, no accent
uiBtn = function (sc, id, x, y, w, h, o, act) {
  // §2.4: the focus is the #fefefe slab; a chosen one with the focus elsewhere (your team, your lead) is lit (litA → litB at 0.92, white
  // words), so there is never more than one white slab on the screen
  const C = zaC(), u = C ? 1 : zaFrame().u, s = zaReg(sc, id, x, y, w, h, act, { dis: !!o.disabled, wheel: o.wheel, cur: o.cur }), on = s.foc, lit = !on && !!o.selected && !s.dis, r = o.r ?? Math.min(8 * u, h / 2);
  zaRR(x, y, w, h, r);
  if (lit) { const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, ZA.litA); g.addColorStop(1, ZA.litB); ctx.save(); ctx.globalAlpha *= 0.92; ctx.fillStyle = g; ctx.fill(); ctx.restore(); }
  else { ctx.fillStyle = s.dis ? ZA.dis : on ? ZA.rowOn : o.fill ? ZA.rowHov : ZA.row; ctx.fill(); if (!s.dis && !on && !o.fill) zaHovFill(zaHovK(x, y, s.hov)); }
  const tc = s.dis ? 'rgba(255,255,255,0.35)' : on ? ZA.inkL : '#fff';
  if (o.draw) { o.draw(x, y, w, h, tc, on, s.foc); return; }
  if (!o.label) return;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  const fs = Math.min(o.size || 20 * u, h * 0.42); ctx.font = ZA.fB(fs); ctx.fillStyle = tc;
  ctx.fillText(zaFit(zaPk(ZA_LABEL[o.label] || o.label), w - 24 * u), x + w / 2, y + h / 2 + (o.sub ? -9 * u : u));
  if (o.sub) { ctx.font = ZA.fBR(Math.max(C ? 10 : 0, 15 * u)); ctx.fillStyle = on ? 'rgba(46,45,50,0.65)' : 'rgba(255,255,255,0.65)'; ctx.fillText(zaFit(o.sub, w - 16 * u), x + w / 2, y + h / 2 + 14 * u); }
  ctx.restore();
};
// spatial focus between the registered widgets (online.js's scoring), with the kit's sounds: move, deny at an edge on a fresh press, and
// confirm unless the widget plays its own. A widget far off to the side of the way pressed is no target (Down on a card goes nowhere)
uiNav = function (sc) {
  const reg = (sc.reg || []).filter(w => !w.dis); if (!reg.length) return;
  const cur = reg.find(w => w.id === sc.focus), dir = INPUT.menu;
  if (!cur) { if (dir || okHit()) { sc.focus = reg[0].id; zaSfx('move'); } return; }
  if (dir) {
    const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2; let best = null, bs = Infinity;
    for (const w of reg) {
      if (w === cur) continue;
      const dx = w.x + w.w / 2 - cx, dy = w.y + w.h / 2 - cy;
      const [main, side] = dir === 'left' ? [-dx, dy] : dir === 'right' ? [dx, dy] : dir === 'up' ? [-dy, dx] : [dy, dx];
      if (main <= 4 || Math.abs(side) > main * 3) continue;
      const score = main + Math.abs(side) * 2.2; if (score < bs) { bs = score; best = w; }
    }
    if (best) { sc.focus = best.id; zaSfx('move'); } else if (INPUT.menuFresh) zaSfx('deny');
  }
  if (okHit()) { if (!cur.quiet) zaSfx('confirm'); cur.act(); }
};
// Z-A's studio pastel, untinted (the 3D stage's backdrop for people): the 2D stand-in while a 3D trainer loads, enters or leaves
function zaStudio(x, y, w, h, r) {
  const g = zaGrad('stu' + Math.round(y) + 'x' + Math.round(h), () => { const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, ZA.pastT); g.addColorStop(1, ZA.pastB); return g; });
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r || 0); ctx.fillStyle = g; ctx.fill();
}
// the prompts' width as zaPrompts lays them out (to centre a row of them)
function zaPromptsW(pairs, u) {
  let w = 0; ctx.save(); ctx.font = ZA.fB(22 * u); ctx.letterSpacing = '0px';
  pairs.forEach(([gl, verb], i) => { const gh = 28 * u; w += gl.reduce((a, g) => a + iconW(g, gh), 0) + (gl.length - 1) * 4 * u + 8 * u + ctx.measureText(verb).width + (i ? 28 * u : 0); });
  ctx.restore(); return w;
}
// centred lines (at most max) of s in font, w wide, the first centred on (cx, y)
function zaWrapC(s, cx, y, w, font, lead, max = 2, color = '#fff') {
  lead = Math.max(lead, (parseFloat(font) || 0) * 1.2);   // Text size grows the face, not the caller's lead: keep 1.2 em at least
  ctx.save(); ctx.font = font; ctx.letterSpacing = '0px'; const f = ctx.font, lines = []; let line = '';
  for (const wd of zaPk(String(s || '')).split(' ')) { const t = line ? line + ' ' + wd : wd; if (zaW(t, f) > w && line) { lines.push(line); line = wd; } else line = t; }
  if (line) lines.push(line);
  if (lines.length > max) { lines.length = max; lines[max - 1] = zaFit(lines[max - 1] + '\u2026', w); }
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(zaFit(l, w), cx, y + i * lead)); ctx.restore(); return lines.length;
}

// ---- a za_tm list with section labels (Settings, Controls): rows rh tall at a pitch, the section labels (ZADisp 13u, 65%) between them,
// scrolled so the selected row (and the label over its section's first row) stays inside top..bot (a follower, τ 70 ms), clipped there
// with ▲▼ cues. A click on a row selects it (o.click(it, i) adds the rest: a toggle flips, an open row opens), never steps a value: the
// carets do (fixes S5). The wheel steps the selection by its sign (R4). o = { x, w, top, bot, rh, pitch (design px), V (zaVisit),
// click, draw(it, i, x, y, w, h, on) → geo (default zaRow) }
function zaSecList(F, st, items, o) {
  const u = F.u, V = o.V, x0 = F.X(o.x), w = o.w * u, top = F.Y(o.top), bot = F.Y(o.bot), rh = o.rh * u, pitch = o.pitch * u, lab = 28 * u, gap = 12 * u, now = zaUiNow(), n = items.length;
  if (!n) return;
  const ys = [], labs = []; let y = 0, sec;
  items.forEach((it, i) => { if (it.sec !== sec) { sec = it.sec; if (i) y += gap; if (sec) { labs.push({ s: sec, y, i }); y += lab; } } ys[i] = y; y += pitch; });
  const H = ys[n - 1] + rh, view = bot - top, maxOff = Math.max(0, H - view), sel = clamp(st.sel | 0, 0, n - 1);
  const lb = labs.find(l => l.i === sel), y0 = lb ? lb.y : ys[sel], y1 = ys[sel] + rh;
  let want = clamp(st._syW || 0, 0, maxOff); if (y0 < want) want = y0; if (y1 > want + view) want = y1 - view; st._syW = want = clamp(want, 0, maxOff);
  st._sy = st._sy == null || ZA.calm ? want : st._sy + (want - st._sy) * (1 - Math.exp(-zaDt() / 0.07)); if (Math.abs(st._sy - want) < 0.3) st._sy = want;
  // a row cut by the view's edge fades with how much of it shows (gone by half), so the list never ends on half a row
  const off = st._sy, ord = yy => clamp((yy - off) / pitch, 0, 12), edge = (yy, hh) => ZA.c01(((Math.min(bot, yy + hh) - Math.max(top, yy)) / hh - 0.5) * 2);
  const wheel = d => {
    if (now - (st._whT || 0) < 90) return; st._whT = now;
    let t = st.sel | 0; do t += Math.sign(d); while (t >= 0 && t < n && zaRowKind(items[t]) === 'dis');
    if (t >= 0 && t < n && t !== st.sel) { st.sel = t; zaSfx('move'); }
  };
  hot(x0 - 8 * u, top, w + 40 * u, view, { wheel });   // the gaps between rows take the wheel too
  ctx.save(); ctx.beginPath(); ctx.rect(x0 - 48 * u, top - 6 * u, w + 96 * u, view + 12 * u); ctx.clip();
  for (const l of labs) {
    const ly = top + l.y - off; if (ly + lab < top || ly > bot) continue;
    const a = V.E(0.04 + 0.04 * ord(l.y), 0.24) * edge(ly, lab);
    ctx.save(); ctx.globalAlpha *= a * 0.65; ctx.font = ZA.fD(13 * u); ctx.letterSpacing = 2.6 * u + 'px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
    ctx.fillText(l.s, x0 + (ZA.calm ? 0 : -(1 - a) * 32 * u), ly + 12 * u); ctx.restore(); ctx.letterSpacing = '0px';
  }
  let cur = null; const bump = zaBumpOff(st, u);   // a held repeat stopped at an end nudges the selected row (premium A3)
  items.forEach((it, i) => {
    const ry = top + ys[i] - off; if (ry + rh < top - 2 || ry > bot + 2) return;
    const a = V.E(0.04 + 0.04 * ord(ys[i]), 0.24), ea = edge(ry, rh), dx = ZA.calm ? 0 : -(1 - a) * 32 * u, on = i === sel, dis = zaRowKind(it) === 'dis';
    if (ea <= 0) return;
    ctx.save(); ctx.globalAlpha *= a * ea; ctx.translate(dx, on ? bump : 0);
    const geo = (o.draw ? o.draw(it, i, x0, ry, w, rh, on) : zaRow(x0, ry, w, rh, it, on, u)) || {};
    ctx.restore();
    const hy = Math.max(top, ry), hh = Math.min(bot, ry + rh) - hy; if (hh <= 4 * u) return;
    if (dis) hot(x0, hy, w, hh, { dis: true, click: () => zaSfx('deny'), wheel });
    else hot(x0, hy, w, hh, { hover: () => { if (!zaTouch()) st.sel = i; }, click: () => { st.sel = i; if (o.click) o.click(it, i); }, wheel });
    if (geo.l && it.cycle && a > 0.98) {   // after the row, so resolveHot's reverse scan gives the carets the click
      hot(geo.l[0], hy, geo.l[1], hh, { hover: () => { st.sel = i; }, click: () => { st.sel = i; it.cycle(-1); zaSfx('cycle'); }, wheel });
      hot(geo.r[0], hy, geo.r[1], hh, { hover: () => { st.sel = i; }, click: () => { st.sel = i; it.cycle(1); zaSfx('cycle'); }, wheel });
    }
    if (on) cur = { y: ry + rh / 2 + bump, a, dx };
  });
  ctx.restore();
  if (off > 1) zaCues(x0 + w / 2, top - 2 * u, 0, true, false, u);
  if (off < maxOff - 1) zaCues(x0 + w / 2, 0, bot + 2 * u, false, true, u);
  if (cur && cur.y > top && cur.y < bot) {   // one lime chevron: pops where the selection lands, bobs 3u
    if (!st._lc || st._lc.sel !== sel) st._lc = { sel, t: now };
    const p = ZA.calm ? 1 : ZA.eBack((now - st._lc.t) / 140), bob = ZA.calm ? 0 : 3 * u * ZA.breathe(now / 1000, 1.2);
    zaCursor(x0 + 10 * u + cur.dx - bob, cur.y, 'right', 40 * u * (0.6 + 0.4 * p), cur.a * V.E(0.36, 0.18));
  }
}

// ---- M.P3 Settings (visual-menus §6; PLAN UI-16 items 4 and 7): one za_tm list in CAMERA, AUDIO, DISPLAY and INFO sections beside a
// detail card that shows the value large. Row kinds: value (carets; the card shows a slider or the choices as panels), toggle, meter
// (0-10), open. Every value's right edge sits on x 636. A row hides while the hook it needs is missing (R3D.setQuality, R3D.fps, the
// HUD's size, a pad for rumble). Rows write window.OPTS through zaSetOpt, or AUDIO.vol and STORE 'vol' (src/audio reads it every
// frame); never AUDIO.music.volume. The same items feed the phone list (drawMenu) and E's pause sub-list
const zaSnap = (v, step) => +(Math.round(v / step) * step).toFixed(4);
SettingsScene.items = function () {
  const st = this.st, Lk = window.LOOK, A = AUDIO.vol, eng = !!A && typeof A === 'object' && 'master' in A, rows = [];
  const go = fn => () => { if (zaC()) fn(); else zaMenuGo(st, fn, -1); };
  // a number: carets step it; the card shows it big over a slider (min..max, step, def: the mint tick, lo / hi: the end labels)
  const num = o => {
    const v = o.get(), f = o.fmt(v);
    return { kind: 'value', ...o, value: f, chip: f, slider: o, cols: o.cols || [['Default', o.fmt(o.def)], ['Range', `${o.fmt(o.min)} \u2013 ${o.fmt(o.max)}`]],
      cycle: d => { const x = clamp(zaSnap(o.get() + Math.sign(d) * o.step, o.step), o.min, o.max); if (x !== o.get()) o.set(x); } };
  };
  // one of a few named values: carets step and stop at the ends, Enter steps on and wraps; the card shows them as panels
  const pick = o => {
    const cur = o.get(), n = o.choices.length; let ci = o.choices.findIndex(c => c[0] === cur); if (ci < 0) ci = o.near ? o.near(cur) : 0;
    const lab = o.choices[ci][1];
    return { kind: 'value', ...o, value: lab, chip: lab, ci, pick: i => o.set(o.choices[clamp(i, 0, n - 1)][0]),
      cycle: d => { const j = clamp(ci + Math.sign(d), 0, n - 1); if (j !== ci) o.set(o.choices[j][0]); }, act: () => o.set(o.choices[(ci + 1) % n][0]) };
  };
  // on / off: Enter, a click, ← or → flip it (never the wheel: R4); the card shows the two states as panels
  const tog = o => { const on = !!o.get(); return { kind: 'toggle', ...o, on, value: on ? 'On' : 'Off', chip: on ? 'On' : 'Off', cycle: () => o.set(!o.get()), act: () => o.set(!o.get()) }; };
  // a volume, 0-10 segments over AUDIO.vol[k] (0..1)
  const vol = (k, o) => {
    const get = () => (A[k] ?? (k === 'cry' ? A.sfx : 0.5)), n = clamp(Math.round(get() * 10), 0, 10), set = m => { AUDIO.vol[k] = clamp(m, 0, 10) / 10; STORE.set('vol', AUDIO.vol); };
    return { kind: 'meter', sec: 'AUDIO', ...o, n, value: String(n), chip: `${n} / 10`, meter: { n, set }, cycle: d => set(n + Math.sign(d)),
      cols: [['Default', `${Math.round(o.def * 10)} / 10`], ['Range', '0 \u2013 10'], ['Saved in', 'This browser']] };
  };
  const x1 = v => v.toFixed(1) + '\u00D7', pc = v => Math.round(v * 100) + '%';
  // ---- CAMERA
  if (Lk) {
    rows.push(num({ sec: 'CAMERA', label: 'Camera speed', glyph: 'ph-mouse-simple', get: () => Lk.sens, set: v => Lk.setSens(Math.round((v - Lk.sens) * 10)),
      min: 0.2, max: 3, step: 0.1, def: 1, fmt: x1, lo: 'Slow', hi: 'Fast', desc: 'How fast the mouse turns the camera.',
      cols: [['Default', '1.0\u00D7'], ['Range', '0.2 \u2013 3.0'], ['Applies to', zaOpt('stickSens') == null ? 'Mouse \u00B7 Stick' : 'Mouse']] }));
    rows.push(num({ sec: 'CAMERA', label: 'Stick speed', glyph: 'ph-game-controller', get: () => zaOpt('stickSens') ?? Lk.sens, set: v => zaSetOpt('stickSens', zaSnap(clamp(v, 0.2, 3), 0.1)),
      min: 0.2, max: 3, step: 0.1, def: null, fmt: x1, lo: 'Slow', hi: 'Fast', desc: 'How fast the right stick turns the camera. It follows Camera speed until you change it.',
      cols: [['Default', 'Camera speed'], ['Range', '0.2 \u2013 3.0'], ['Applies to', 'Right stick']] }));
    rows.push(tog({ sec: 'CAMERA', label: 'Invert camera Y', glyph: 'ph-arrows-down-up', get: () => Lk.invertY, set: v => { if (!!v !== !!Lk.invertY) Lk.toggleInvert(); },
      panels: [['ph-arrow-fat-up', 'Normal', 'Push up to look up.'], ['ph-arrow-fat-down', 'Inverted', 'Push up to look down.']],
      desc: 'Flip up and down for the camera, with the mouse and the right stick.', cols: [['Default', 'Off'], ['Applies to', 'Mouse \u00B7 Stick']] }));
  }
  rows.push(num({ sec: 'CAMERA', label: 'Field of view', glyph: 'ph-eye', get: () => zaOpt('fov'), set: v => zaSetOpt('fov', Math.round(v)), min: 50, max: 80, step: 2, def: 62,
    fmt: v => Math.round(v) + '\u00B0', lo: 'Narrow', hi: 'Wide', desc: 'How much of the arena the camera takes in.' }));
  rows.push(pick({ sec: 'CAMERA', label: 'Camera distance', glyph: 'ph-arrows-out-cardinal', get: () => zaOpt('camZoom'), set: v => zaSetOpt('camZoom', v), near: v => v < 0.9 ? 0 : v < 1.15 ? 1 : 2,
    choices: [[0.8, 'Near', 'Close behind your Pok\u00E9mon.'], [1, 'Default', 'The usual view.'], [1.3, 'Far', 'More of the arena in view.']],
    desc: 'How far behind your Pok\u00E9mon the camera sits. The mouse wheel zooms in a fight too.', cols: [['Default', 'Default'], ['Zoom in a fight', INPUT.usingPad ? 'D-pad' : 'Mouse wheel']] }));
  rows.push(pick({ sec: 'CAMERA', label: 'Lock-on', glyph: 'ph-target', get: () => zaOpt('lockMode'), set: v => zaSetOpt('lockMode', v),
    choices: [['toggle', 'Toggle', 'Press once to lock on, again to let go.'], ['hold', 'Hold', 'Locked on while you hold the button.']],
    desc: 'How the lock-on button works.', cols: [['Default', 'Toggle'], ['Button', zaActNames('lock', INPUT.usingPad ? 'pad' : 'kb') || 'Not set']] }));
  rows.push(num({ sec: 'CAMERA', label: 'Screen shake', glyph: 'ph-star-four', get: () => clamp(zaOpt('shake'), 0, 1), set: v => zaSetOpt('shake', v), min: 0, max: 1, step: 0.25, def: 1,
    fmt: pc, lo: 'Off', hi: 'Full', desc: 'How much the camera shakes on big hits.' }));
  // ---- AUDIO
  if (A && typeof A === 'object') {
    if (eng) rows.push(vol('master', { label: 'Master volume', glyph: 'ph-speaker-high', def: 1, desc: 'How loud everything is.' }));
    rows.push(vol('music', { label: 'Music volume', glyph: 'ph-fill-music-notes', def: 0.7, desc: 'How loud the music is.' }));
    rows.push(vol('sfx', { label: 'Sound effects', glyph: 'ph-speaker-high', def: 0.8, desc: 'How loud moves, hits and the menus are.' }));
    if (eng) rows.push(vol('cry', { label: 'Pok\u00E9mon cries', glyph: 'ph-chat-circle-dots', def: 0.8, desc: 'How loud the Pok\u00E9mon cries are. They follow Sound effects until you change them.' }));
    rows.push(tog({ sec: 'AUDIO', label: 'Mute in background', glyph: 'ph-speaker-slash', get: () => zaOpt('muteBg'), set: v => zaSetOpt('muteBg', !!v),
      panels: [['ph-speaker-high', 'Keep playing', 'Sound goes on in another window.'], ['ph-speaker-slash', 'Go quiet', 'Silent while another window is in front.']],
      desc: 'Go quiet while another window is in front.', cols: [['Default', 'On'], ['Applies to', 'Music \u00B7 Sound']] }));
    rows.push(pick({ sec: 'AUDIO', label: 'Menu sounds', glyph: 'ph-speaker-high', get: () => zaOpt('uiSfx'), set: v => zaSetOpt('uiSfx', v),
      choices: [['layered', 'Layered', 'Confirm rises, Back falls, a refusal buzzes, tabs swish.'], ['plain', 'Classic', 'One blip, pitched up or down.']],
      desc: 'How the menus sound. Layered gives every kind of press its own sound.', cols: [['Default', 'Layered'], ['Applies to', 'Menus']] }));
  }
  // ---- DISPLAY. Fullscreen from the menu (Esc or F11 leaves it; mouse aim still works in it). A pad press is no user activation, so
  // the browser refuses the request: say how instead of failing silently (M.P0, ui-code #15)
  if (document.fullscreenEnabled && !zaTouch()) {
    const fsSet = v => {
      if (!v) { if (document.fullscreenElement) document.exitFullscreen?.(); return; }
      if (document.fullscreenElement) return;
      if (navigator.userActivation && !navigator.userActivation.isActive) { zaToast('Press F11, or click the row, to go fullscreen.'); zaSfx('deny'); return; }
      document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {});
    };
    rows.push(tog({ sec: 'DISPLAY', label: 'Fullscreen', glyph: 'ph-corners-out', get: () => !!document.fullscreenElement, set: fsSet,
      panels: [['ph-monitor', 'Windowed', 'The game in its browser tab.'], ['ph-corners-out', 'Fullscreen', 'The whole screen. Esc or F11 leaves it.']],
      desc: 'Fill the whole screen. Esc or F11 leaves it.', cols: [['Default', 'Off'], ['Leave with', 'Esc \u00B7 F11'], ['Mouse aim', 'Still works']] }));
  }
  if (window.R3D && typeof R3D.setQuality === 'function') rows.push(pick({ sec: 'DISPLAY', label: 'Graphics', glyph: 'ph-monitor', get: () => zaOpt('gfx'), set: v => zaSetOpt('gfx', v),   // r3d.ts applies it on the za-opt event
    choices: [['auto', 'Auto', 'Picks for your computer.'], ['performance', 'Performance', 'Smoother on slower computers.'], ['quality', 'Quality', 'Sharper, for fast computers.']],
    desc: 'Trade sharpness for smoothness.', cols: [['Default', 'Auto']] }));
  if (window.R3D && 'fps' in R3D) rows.push(tog({ sec: 'DISPLAY', label: 'Show FPS', glyph: 'ph-timer', get: () => zaOpt('fps'), set: v => zaSetOpt('fps', !!v),
    panels: [['ph-x', 'Hidden', 'No counter.'], ['ph-timer', 'Shown', 'Frames a second, top left.']], desc: 'Show how many frames a second the game draws.', cols: [['Default', 'Off']] }));
  if (ZA.hudScaleOn) rows.push(num({ sec: 'DISPLAY', label: 'HUD size', glyph: 'ph-squares-four', get: () => zaOpt('hudScale'), set: v => zaSetOpt('hudScale', v), min: 0.8, max: 1.3, step: 0.1, def: 1,
    fmt: pc, lo: 'Smaller', hi: 'Larger', desc: 'How big the battle HUD is: the cards, the moves, the rings and the head-cam.', preview: 'hud',
    cols: [['Default', '100%'], ['Range', '80% \u2013 130%'], ['Applies to', 'Fights']] }));
  if ((INPUT.pads || []).some(Boolean)) rows.push(tog({ sec: 'DISPLAY', label: 'Controller rumble', glyph: 'ph-game-controller', get: () => zaOpt('rumble'), set: v => zaSetOpt('rumble', !!v),
    panels: [['ph-x', 'Off', 'The controller stays still.'], ['ph-game-controller', 'On', 'It shakes on hits and KOs.']], desc: 'Let the controller shake on hits and knockouts.', cols: [['Default', 'On']] }));
  if ((INPUT.pads || []).some(Boolean)) rows.push(tog({ sec: 'DISPLAY', label: 'Menu rumble', glyph: 'ph-game-controller', get: () => zaOpt('uiRumble'), set: v => { zaSetOpt('uiRumble', !!v); if (v) zaHaptic('primary'); },
    panels: [['ph-x', 'Off', 'Menus stay still.'], ['ph-game-controller', 'On', 'A light tap on FIGHT!, Rematch and delete.']], desc: 'A light tap in the controller on big menu choices. Needs Controller rumble on.', cols: [['Default', 'Off']] }));
  rows.push(pick({ sec: 'DISPLAY', label: 'Battle intro', glyph: 'ph-fill-play', get: () => zaOpt('intro'), set: v => zaSetOpt('intro', v),
    choices: [['full', 'Full', 'The camera flies over the arena first.'], ['off', 'Off', 'Straight to 3, 2, 1.']],
    desc: 'The flyover before a fight starts.', cols: [['Default', 'Full']] }));
  rows.push(pick({ sec: 'DISPLAY', label: 'Effect lights', glyph: 'ph-star', get: () => zaOpt('lights'), set: v => zaSetOpt('lights', v), near: v => v >= 3 ? 0 : v >= 1 ? 1 : 2,
    choices: [[4, '4', 'The most light from moves and hits.'], [2, '2', 'Lighter on the graphics card.'], [0, 'Off', 'The fastest.']],
    desc: 'Light cast by moves and hits. Fewer runs faster. Takes effect when the next fight loads.', note: 'Applies when the next fight loads.', cols: [['Default', '4'], ['Applies', 'Next fight']] }));
  // ---- ACCESSIBILITY (docs/adventure/28-accessibility-options.md §2: Screen flashes moves here; Colour assist §7; Text size §6)
  rows.push(pick({ sec: 'ACCESSIBILITY', label: 'Screen flashes', glyph: 'ph-sun', get: () => zaOpt('flash'), set: v => zaSetOpt('flash', v),
    choices: [['full', 'Full', 'Every flash, as the game shows it.'], ['reduced', 'Reduced', 'Softer and shorter.'], ['off', 'Off', 'No flashes at all, the menus\u2019 included.']],
    desc: 'How strong the flashes on big hits, lightning and button presses are.', cols: [['Default', ZA.calm ? 'Reduced' : 'Full'], ['Reduced motion', ZA.calm ? 'On' : 'Off']] }));
  rows.push(pick({ sec: 'ACCESSIBILITY', label: 'Colour assist', glyph: 'ph-eye', get: () => zaOpt('cvd'), set: v => zaSetOpt('cvd', v),
    choices: [['off', 'Off', 'The game\u2019s own colours.'], ['rg', 'Red-green', 'Foes orange, HP blue to orange, plus shapes.']],
    desc: 'Tell you, the foe and HP apart without red and green. Types always show their glyph.', preview: 'cvd', cols: [['Default', 'Off'], ['Adds', 'HP notches \u00B7 Hit marks']] }));
  rows.push(pick({ sec: 'ACCESSIBILITY', label: 'Text size', glyph: 'ph-fill-text-aa', get: () => zaOpt('textSize'), set: v => zaSetOpt('textSize', v),
    choices: [['std', 'Standard', 'The menus as designed.'], ['large', 'Large', 'Small text one step bigger.'], ['largest', 'Largest', 'Small text two steps bigger.']],
    desc: 'How big the small text in the menus is. The fight\u2019s HUD follows HUD size instead.', cols: [['Default', 'Standard'], ['Applies to', 'Menus']] }));
  // ---- INFO
  rows.push({ sec: 'INFO', label: 'Controls', open: true, glyph: 'ph-keyboard', show: 'controls', desc: 'Every button and key: change any of them, and try them out.',
    cols: [['Devices', '2'], ['Changed', String(zaBindChanged())], ['Controller', (INPUT.pads || []).some(Boolean) ? 'Connected' : 'None']], act: go(() => { ControlsScene.back = SettingsScene; setScene(ControlsScene); }) });
  rows.push({ sec: 'INFO', label: 'Credits', open: true, glyph: 'ph-scroll', show: 'credits', desc: 'Who made the icons, models and sounds.',
    act: go(() => { CreditsScene.back = SettingsScene; setScene(CreditsScene); }) });
  return rows;
};
// the detail card (za_tm's, extrapolated): the white strip (glyph, name, the value in the navy chip), the value large in the body, the
// footer's facts. The body crossfades in over 140 ms when the selection moves. a: the body's entrance alpha
function zaSetCard(F, it, st, a = 1) {
  if (!it) return;
  const u = F.u, x = F.X(720), y = F.Y(120), w = 720 * u, h = 600 * u, now = zaUiNow();
  if (st._ci !== it.label) { st._ci = it.label; st._ct = now; }
  const k = (ZA.calm ? 1 : ZA.ease((now - st._ct) / 140)) * a;
  zaInfoCard(x, y, w, h, { glyph: it.glyph, title: it.label, chip: it.open ? '' : it.chip ?? it.value, cols: it.cols, body: (bx, by, bw, bh) => {
    ctx.save(); ctx.globalAlpha *= k;
    if (it.slider) zaSetSlider(it, st, bx, by, bw, bh, u);
    else if (it.meter) zaSetMeter(it, st, bx, by, bw, bh, u);
    else if (it.panels || it.choices) zaSetPanels(it, st, bx, by, bw, bh, u);
    else if (it.show === 'controls') zaSetCtlMini(bx, by, bw, bh, u);
    else if (it.show === 'credits') zaSetCredits(bx, by, bw, bh, u);
    ctx.restore();
  } }, u);
}
// a number: the value in the wide caps 72u, a slider (track 560u, the fill to the knob in the value tone, a mint tick at the default),
// the end labels. Click or drag along it; the knob follows the value (τ 60 ms)
function zaSetSlider(it, st, bx, by, bw, bh, u) {
  const s = it.slider, v = s.get(), cx = bx + bw / 2, tx = bx + 80 * u, tw = 560 * u, ty = by + 254 * u, fr = x => ZA.c01((x - s.min) / (s.max - s.min));
  zaTextB(s.fmt(v), cx, by + 150 * u, { font: ZA.fD(72 * u), color: '#fff', align: 'center' });
  const kn = st._kn || (st._kn = {}), want = tx + tw * fr(v), kx = kn[it.label] = ZA.fol(kn[it.label], want, 0.06);
  zaRR(tx, ty - 3 * u, tw, 6 * u, 3 * u); ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fill();
  zaRR(tx, ty - 3 * u, Math.max(6 * u, kx - tx), 6 * u, 3 * u); ctx.fillStyle = ZA.val; ctx.fill();
  if (s.def != null) {
    const dx = tx + tw * fr(s.def); ctx.fillStyle = ZA.mint; ctx.fillRect(dx - 1.5 * u, ty - 7 * u, 3 * u, 14 * u);
    zaTxt('Default', dx, ty - 26 * u, 15 * u, 'rgba(255,255,255,0.7)', 'center', ZA.fBR);
  }
  ctx.beginPath(); ctx.arc(kx, ty, 14 * u, 0, 6.283); ctx.fillStyle = '#fefefe'; ctx.fill(); ctx.lineWidth = 2 * u; ctx.strokeStyle = ZA.ink; ctx.stroke();
  zaTxt(s.lo, tx, ty + 40 * u, 16 * u, 'rgba(255,255,255,0.7)', 'left', ZA.fBR); zaTxt(s.hi, tx + tw, ty + 40 * u, 16 * u, 'rgba(255,255,255,0.7)', 'right', ZA.fBR);
  const at = () => { const x = zaSnap(s.min + fr(s.min + (MOUSE.x - tx) / tw * (s.max - s.min)) * (s.max - s.min), s.step); if (Math.abs(x - s.get()) >= s.step / 2) { s.set(clamp(x, s.min, s.max)); zaSfx('cycle'); } };
  hot(tx - 20 * u, ty - 30 * u, tw + 40 * u, 60 * u, { click: () => { st.drag = it.label; at(); }, wheel: d => { if (zaUiNow() - (st._whT || 0) < 90) return; st._whT = zaUiNow(); it.cycle(-Math.sign(d)); zaSfx('cycle'); } });
  if (st.drag === it.label) { if (MOUSE.down) at(); else st.drag = null; }
}
// a volume: the speaker (a click mutes it and brings the level back), the big 10-segment meter (a click sets that level)
function zaSetMeter(it, st, bx, by, bw, bh, u) {
  const m = it.meter, n = m.n, cy = by + 220 * u, sx = bx + 100 * u, mute = st._mute || (st._mute = {});
  const sh = overRect(sx - 40 * u, cy - 40 * u, 80 * u, 80 * u) && !INPUT.usingPad;
  if (sh) { ctx.beginPath(); ctx.arc(sx, cy, 44 * u, 0, 6.283); ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fill(); }
  ZI.draw(ctx, n ? 'ph-fill-speaker-high' : 'ph-speaker-slash', sx, cy, 72 * u, '#fff', n ? 1 : 0.7);
  hot(sx - 40 * u, cy - 40 * u, 80 * u, 80 * u, { click: () => { if (n) { mute[it.label] = n; m.set(0); } else m.set(mute[it.label] || 5); zaSfx('cycle'); } });
  const mw = zaMeter(bx + 660 * u, cy, n, false, u, [40, 96, 8]), x0 = bx + 660 * u - mw;
  for (let j = 0; j < 10; j++) hot(x0 + j * 48 * u - 4 * u, cy - 56 * u, 48 * u, 112 * u, { click: () => { m.set(j + 1 === n && j === 0 ? 0 : j + 1); zaSfx('cycle'); }, wheel: d => { if (zaUiNow() - (st._whT || 0) < 90) return; st._whT = zaUiNow(); it.cycle(-Math.sign(d)); zaSfx('cycle'); } });
  zaTxt('0', x0, cy + 74 * u, 15 * u, 'rgba(255,255,255,0.6)', 'left', ZA.fBR); zaTxt('10', bx + 660 * u, cy + 74 * u, 15 * u, 'rgba(255,255,255,0.6)', 'right', ZA.fBR);
}
// a toggle's two states, or a few named values, as panels side by side: the current one lit (litA → litB, crossfading 160 ms); a click
// picks one. it.note: a line under them (Effect lights' "applies when the next fight loads")
function zaSetPanels(it, st, bx, by, bw, bh, u) {
  const opts = it.choices ? it.choices.map(c => [null, c[1], c[2]]) : it.panels, n = opts.length, act = it.choices ? it.ci : it.on ? 1 : 0;
  const gap = 16 * u, pw = (640 * u - (n - 1) * gap) / n, ph = 220 * u, py = by + (bh - ph) / 2 - (it.note ? 24 * u : 0), pl = st._pl || (st._pl = {}), dt = zaDt();
  opts.forEach(([g, lab, sub], j) => {
    const px = bx + 40 * u + j * (pw + gap), on = j === act, key = it.label + j, hov = !on && !INPUT.usingPad && overRect(px, py, pw, ph);
    const l = pl[key] = pl[key] == null || ZA.calm ? (on ? 1 : 0) : ZA.c01(pl[key] + (on ? 1 : -1) * dt / 0.16);
    zaRR(px, py, pw, ph, 14 * u); ctx.fillStyle = hov ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.08)'; ctx.fill();
    if (l > 0) { ctx.save(); ctx.globalAlpha *= 0.9 * l; ctx.translate(px, py); zaRR(0, 0, pw, ph, 14 * u); ctx.fillStyle = zaGrad('spL' + Math.round(ph), () => { const gr = ctx.createLinearGradient(0, 0, 0, ph); gr.addColorStop(0, ZA.litA); gr.addColorStop(1, ZA.litB); return gr; }); ctx.fill(); ctx.restore(); }
    const cx = px + pw / 2;
    if (g) ZI.draw(ctx, g, cx, py + 78 * u, 64 * u, '#fff', on ? 1 : 0.75);
    zaTxt(lab, cx, py + (g ? 146 : 92) * u, (g ? 24 : 30) * u, '#fff', 'center', ZA.fB, pw - 20 * u);
    if (sub) { ctx.save(); ctx.globalAlpha *= on ? 0.9 : 0.7; zaWrapC(sub, cx, py + (g ? 178 : 138) * u, pw - 28 * u, ZA.fBR(16 * u), 20 * u, 2); ctx.restore(); }
    if (on) { ctx.beginPath(); ctx.arc(px + pw - 22 * u, py + 22 * u, 11 * u, 0, 6.283); ctx.fillStyle = ZA.mint; ctx.fill(); ZI.draw(ctx, 'ph-check', px + pw - 22 * u, py + 22 * u, 14 * u, ZA.ink); }
    hot(px, py, pw, ph, { click: () => { if (on) return; zaSfx('cycle'); if (it.choices) it.pick(j); else it.act(); } });
  });
  if (it.note) zaTxt(it.note, bx + bw / 2, py + ph + 44 * u, 17 * u, ZA.gold, 'center', ZA.fBR);
}
// Controls: the keyboard drawing at 0.55, centred, still
function zaSetCtlMini(bx, by, bw, bh, u) {
  const k = 0.55 * u, dw = 672 * k, dh = 542 * k, ox = bx + (bw - dw) / 2 - 32 * k, oy = by + (bh - dh) / 2 - 28 * k;
  zaCtlKbd(ox, oy, k, new Set(), new Set(), null);
}
// Credits: the index of the Credits page (F.P3's rows: glyph, name, licence pennant), one per line
function zaSetCredits(bx, by, bw, bh, u) {
  const n = ZA_CREDITS.length, pitch = Math.min(52 * u, (bh - 48 * u) / n); let y = by + 24 * u + pitch / 2;
  for (const c of ZA_CREDITS) {
    ZI.draw(ctx, c.glyph, bx + 56 * u, y, 22 * u, '#fff', 0.85);
    zaTxt(c.name, bx + 84 * u, y + u, 20 * u, '#fff', 'left', ZA.fB);
    const po = zaCreditTagO(c.tag, u), pw = zaPennantW(22 * u, c.tag, po); zaPennant(bx + bw - 56 * u - pw, y - 11 * u, pw, 22 * u, ZA.mint, c.tag, po);
    y += pitch;
  }
}
// Show FPS: the rate R3D measures, small in the fight's top-left corner (over the 3D, on a dark pill)
{ const o0 = drawBattleOverlay;
  drawBattleOverlay = function () {
    const r = o0.apply(this, arguments);
    if (zaOpt('fps') && window.R3D && R3D.fps > 0) {
      const u = zaC() ? 0.8 : zaFrame().u, s = `${R3D.fps} FPS`, w = zaW(s, ZA.fB(13 * u)) + 16 * u;
      zaRR(8 * u, 8 * u, w, 22 * u, 11 * u); ctx.fillStyle = 'rgba(1,14,34,0.55)'; ctx.fill(); zaTxt(s, 16 * u, 19 * u + u, 13 * u, 'rgba(255,255,255,0.85)');
    }
    return r;
  };
}
// desktop: the list x 96-656 (56u rows at a 64u pitch, scrolled), the card 720-1440, both from 120 to 720. Phones keep the list
{ const d0 = SettingsScene.draw;
  SettingsScene.zaFramed = true;
  SettingsScene.update = function (dt) {
    const st = this.st, items = this.items(); st.sel = clamp(st.sel | 0, 0, items.length - 1);
    if (zaC()) { runMenu(st, items, dt); if (backHit()) setScene(this.back || MenuScene); return; }
    if (st.leave) return;
    runMenu(st, items, dt);
    if (!st.leave && backHit()) zaMenuGo(st, () => setScene(this.back || MenuScene), 1);
  };
  SettingsScene.draw = function () {
    if (zaC()) return d0.call(this);
    const F = zaFrame(), u = F.u, X = F.X, Y = F.Y, st = this.st, V = zaVisit(st), E = V.E, items = this.items();
    if (st._sn !== ZA.sceneN) { st._sn = ZA.sceneN; st._sy = null; st.drag = null; }
    st.sel = clamp(st.sel | 0, 0, items.length - 1);
    bgFill(); ctx.save();
    if (zaExit(st, u)) { ctx.restore(); return; }
    ctx.save(); ctx.globalAlpha *= E(0, 0.2); zaHeader('SETTINGS'); ctx.restore();
    zaSecList(F, st, items, { x: 96, w: 560, top: 120, bot: 720, rh: 56, pitch: 64, V,
      click: it => { if (it.open) it.act(); else if (zaRowKind(it) === 'toggle') { zaSfx('cycle'); it.act(); } } });
    const ca = E(0.06, 0.28);
    ctx.save(); ctx.globalAlpha *= ca; if (!ZA.calm) ctx.translate((1 - ca) * 32 * u, 0); zaSetCard(F, items[st.sel], st, E(0.14, 0.2)); ctx.restore();
    const it = items[st.sel] || {}, kind = zaRowKind(it), pad = INPUT.usingPad, Ed = zaEdges();
    zaDesc(it.desc || ZA_DESC[it.label] || '', X(768), Y(754), X(96), X(1440), u, E(0.3, 0.2), E(0.3, 0.26)); ZA.descNow = '';
    ctx.save(); ctx.globalAlpha *= E(0.32, 0.22);
    backButton(() => zaMenuGo(st, () => setScene(this.back || MenuScene), 1));
    zaPrompts(it.open ? [[[pad ? 'xbox_a' : 'key_enter'], 'Open']] : kind === 'toggle' ? [[[pad ? 'xbox_a' : 'key_enter'], 'Toggle']]
      : it.cycle ? [[pad ? ['xbox_dpad'] : ['key_left', 'key_right'], 'Change']] : [], zaSlotR(Ed), Ed.B - 34 * u, u);
    ctx.restore();
    ctx.restore();
  };
}

// ---- M.P3 Controls (visual-menus §7; PLAN UI-16 item 5): device tabs (← →: Q, E, LB and RB are test keys here) that follow the device in
// your hands; a drawing of that device (x 96-856) that lights the focused row's controls and every one you hold; the list (x 888-1440,
// ZA_CTL through zaControlRows) whose rows flash as you press; Try it, the last two actions pressed. Enter and Space no longer leave
// (B, Esc, right-click and Backspace still go Back). Phones keep the touch rows
// the keyboard in the drawing's units (its top-left is the panel's, the frame's (96, 120)): [code, label, x, y, w, h]. Every key a
// binding can take is drawn, so any binding lights: a compact tenkeyless board (the F row, the main block, the nav keys and arrows) on
// a 38u pitch (caps 34u) across the top, and the numpad as its own block on the bottom band between Try it and the mouse. A label
// 'ph-…' is a glyph (the arrows, the numpad's Enter)
const ZA_KB_MOUSE = [615, 306];   // the mouse's top-left
const ZA_KB = (() => {
  const P = 38, X0 = 32, Y0 = 32, K = [], ry = r => Y0 + (r ? (r + 0.3) * P : 0);
  const row = (r, x, keys) => { for (const [code, lab, w = 1] of keys) { if (code) K.push([code, lab, X0 + x * P, ry(r), w * P - 4, P - 4]); x += w; } };
  const L = (s, pre) => s.split('').map(c => [pre + c, c]);
  row(0, 0, [['Escape', 'ESC']]);
  for (const [x, f] of [[2, 1], [6.5, 5], [11, 9]]) row(0, x, [0, 1, 2, 3].map(i => ['F' + (f + i), 'F' + (f + i)]));
  row(1, 0, [['Backquote', '`'], ...L('1234567890', 'Digit'), ['Minus', '-'], ['Equal', '='], ['Backspace', 'BKSP', 2]]);
  row(2, 0, [['Tab', 'TAB', 1.5], ...L('QWERTYUIOP', 'Key'), ['BracketLeft', '['], ['BracketRight', ']'], ['Backslash', '\\', 1.5]]);
  row(3, 0, [['CapsLock', 'CAPS', 1.75], ...L('ASDFGHJKL', 'Key'), ['Semicolon', ';'], ['Quote', '\''], ['Enter', 'ENTER', 2.25]]);
  row(4, 0, [['ShiftLeft', 'SHIFT', 2.25], ...L('ZXCVBNM', 'Key'), ['Comma', ','], ['Period', '.'], ['Slash', '/'], ['ShiftRight', 'SHIFT', 2.75]]);
  row(5, 0, [['ControlLeft', 'CTRL', 1.5], ['MetaLeft', '', 1.25], ['AltLeft', 'ALT', 1.25], ['Space', 'SPACE', 6.5], ['AltRight', 'ALT', 1.5], ['ContextMenu', '', 1.5], ['ControlRight', 'CTRL', 1.5]]);
  row(0, 15.4, [['PrintScreen', ''], ['ScrollLock', 'SCRL'], ['Pause', 'BRK']]);
  row(1, 15.4, [['Insert', 'INS'], ['Home', 'HOME'], ['PageUp', 'PGUP']]);
  row(2, 15.4, [['Delete', 'DEL'], ['End', 'END'], ['PageDown', 'PGDN']]);
  row(4, 16.4, [['ArrowUp', 'ph-arrow-up']]);
  row(5, 15.4, [['ArrowLeft', 'ph-arrow-left'], ['ArrowDown', 'ph-arrow-down'], ['ArrowRight', 'ph-arrow-right']]);
  // the numpad: 4 x 5 keys, centred on the mouse's height, 36u left of it
  const NX = ZA_KB_MOUSE[0] - 36 - 4 * P + 4, NY = ZA_KB_MOUSE[1] + (220 - (5 * P - 4)) / 2;
  const np = (c, r, code, lab, w = 1, h = 1) => K.push([code, lab, NX + c * P, NY + r * P, w * P - 4, h * P - 4]);
  np(0, 0, 'NumLock', 'NUM'); np(1, 0, 'NumpadDivide', '/'); np(2, 0, 'NumpadMultiply', '*'); np(3, 0, 'NumpadSubtract', '-');
  [7, 8, 9].forEach((d, i) => np(i, 1, 'Numpad' + d, '' + d)); np(3, 1, 'NumpadAdd', '+', 1, 2);
  [4, 5, 6].forEach((d, i) => np(i, 2, 'Numpad' + d, '' + d));
  [1, 2, 3].forEach((d, i) => np(i, 3, 'Numpad' + d, '' + d)); np(3, 3, 'NumpadEnter', 'ph-arrow-elbow-down-left', 1, 2);
  np(0, 4, 'Numpad0', '0', 2); np(2, 4, 'NumpadDecimal', '.');
  return K;
})();
// rows whose glyphs are alternatives (·) or held together (+); the rest read as one set (W A S D, 1-6)
const ZA_CTL_JOIN = { kb: { 'Lock-on': '\u00B7', 'Dodge jump': '\u00B7', Pause: '\u00B7' }, pad: { 'Mega Evolve': '+', Swap: '+' } };
ControlsScene.st = { sel: 0, tab: 0 };
ControlsScene.zaFramed = true;
ZA._wheelT = -1e9; cv.addEventListener('wheel', () => { ZA._wheelT = performance.now(); }, { passive: true });
// is a live-test target held right now (visual-menus §7c): a key code, the mouse's buttons, wheel and travel (over the drawing), the pad's parts
function zaCtlOn(t, panel) {
  const pb = i => !!(INPUT.pad && INPUT.pad.buttons && INPUT.pad.buttons[i] && INPUT.pad.buttons[i].pressed);
  switch (t) {
    case 'lmb': return !!MOUSE.down && ZB.mb[0]; case 'rmb': return !!MOUSE.downR; case 'wheel': case 'mmb': return !!ZB.mb[1];
    case 'mb3': return !!ZB.mb[3]; case 'mb4': return !!ZB.mb[4];
    case 'l3': return pb(10); case 'guide': return pb(16);
    case 'dleft': return INPUT.usingPad && pb(14); case 'dright': return INPUT.usingPad && pb(15);
    case 'move': return !INPUT.usingPad && performance.now() - (MOUSE.moved || -1e9) < 150 && !!panel && overRect(panel[0], panel[1], panel[2], panel[3]);
    case 'scroll': return performance.now() - ZA._wheelT < 150;
    case 'ls': return INPUT.usingPad && Math.hypot(INPUT.mx, INPUT.my) > 0.3; case 'rs': return !!INPUT.aimActive;
    case 'r3': return pb(11); case 'menu': return pb(9); case 'view': return pb(8);
    case 'dup': return INPUT.usingPad && !!INPUT.cur.UP; case 'ddown': return INPUT.usingPad && !!INPUT.cur.DOWN;
    case 'a': case 'b': case 'x': case 'y': case 'lb': case 'rb': case 'lt': case 'rt': return !!INPUT.cur[t.toUpperCase()];
    default: return !!KEYS[t];
  }
}
function zaCtlTab(st, k) { if (st.tab === k) return; st._tabD = k > st.tab ? 1 : -1; st.tab = k; st._tabT = zaUiNow(); zaSfx('tab'); }
// a key cap of the drawing. s: 0 a ghost (not used by the game: an outline, no label, so the block still reads as a keyboard), 1 used,
// 2 lit (the focused row's: the accent, lifted 2u), 3 held (the accent, pushed down onto its lip)
function zaKCap(x, y, w, h, label, s, k) {
  const c = Math.min(h, 34 * k), r = 6 * k;   // c: a one-row cap's height (the numpad's + and Enter are two rows tall)
  if (!s) { zaRR(x + 0.75 * k, y + 0.75 * k, w - 1.5 * k, h - 1.5 * k, r); ctx.lineWidth = 1.5 * k; ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.stroke(); return; }
  const lip = 4 * k, on = s >= 2, dy = s === 3 ? 2 * k : s === 2 ? -2 * k : 0;
  zaRR(x, y + lip, w, h - lip, r); ctx.fillStyle = on ? '#0b8fae' : '#2a6fb4'; ctx.fill();
  zaRR(x, y + dy, w, h - lip, r); ctx.fillStyle = on ? ZA.accent : '#f0f8ff'; ctx.fill();
  if (label && label.startsWith('ph-')) ZI.draw(ctx, label, x + w / 2, y + dy + (h - lip) / 2, c * 0.46, ZA.ink);
  else if (label) { ctx.save(); ctx.font = ZA.fB(Math.min(c * 0.4, (w - 8 * k) / Math.max(1, label.length * 0.64))); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = ZA.ink; ctx.fillText(label, x + w / 2, y + dy + (h - lip) / 2 + k); ctx.restore(); }
}
// the keyboard and the mouse at (ox, oy), k px a unit. lit / held: sets of targets. wave(x): the entrance 0..1 of a part at x (null: none)
function zaCtlKbd(ox, oy, k, lit, held, wave) {
  const used = new Set(); for (const r of zaBindRows('kb')) for (const t of r.test || []) used.add(t);   // the keys as bound
  for (const [code, label, kx, ky, kw, kh] of ZA_KB) {
    const p = wave ? wave(kx) : 1; if (p <= 0) continue;
    const s = !used.has(code) ? 0 : held.has(code) ? 3 : lit.has(code) ? 2 : 1, x = ox + kx * k, y = oy + ky * k, w = kw * k, h = kh * k;
    // a letter or digit cap wears the player's own layout's label (an AZERTY board shows A on the Q key), as the hints do
    const g = s && /^(Key[A-Z]|Digit\d)$/.test(code) && ZK[zaKeyGlyph(code)], lab = g && g[1] && g[1].length === 1 ? g[1] : label;
    ctx.save(); if (p < 1) { ctx.globalAlpha *= ZA.c01(p * 1.5); const sc = 0.8 + 0.2 * p; ctx.translate(x + w / 2, y + h / 2); ctx.scale(sc, sc); ctx.translate(-(x + w / 2), -(y + h / 2)); }
    zaKCap(x, y, w, h, s ? lab : '', s, k); ctx.restore();
  }
  const [mx, my] = ZA_KB_MOUSE, p = wave ? wave(mx) : 1; if (p <= 0) return;
  const x = ox + mx * k, y = oy + my * k, w = 112 * k, h = 220 * k, by = y + 86 * k, cx = x + w / 2, on = t => held.has(t) || lit.has(t);
  const body = () => { ctx.beginPath(); ctx.roundRect(x, y, w, h, [56 * k, 56 * k, 44 * k, 44 * k]); };
  ctx.save(); ctx.globalAlpha *= ZA.c01(p * 1.5);
  body(); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  ctx.save(); body(); ctx.clip(); ctx.fillStyle = ZA.accent;
  if (on('lmb')) ctx.fillRect(x, y, w / 2, by - y); if (on('rmb')) ctx.fillRect(cx, y, w / 2, by - y);
  ctx.restore();
  zaRR(cx - 9 * k, y + 16 * k, 18 * k, 40 * k, 9 * k); ctx.fillStyle = on('wheel') || on('mmb') || on('scroll') ? ZA.accent : 'rgba(255,255,255,0.32)'; ctx.fill();
  // the side buttons (back, forward) on the thumb side, shown once one is bound
  if (used.has('mb3') || used.has('mb4')) for (const [t, yy] of [['mb4', 104], ['mb3', 140]]) { zaRR(x - 9 * k, y + yy * k, 12 * k, 28 * k, 5 * k); ctx.fillStyle = on(t) ? ZA.accent : used.has(t) ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.2)'; ctx.fill(); }
  ctx.lineWidth = 2 * k; ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath(); ctx.moveTo(x, by); ctx.lineTo(x + w, by); ctx.moveTo(cx, y); ctx.lineTo(cx, y + 12 * k); ctx.moveTo(cx, y + 60 * k); ctx.lineTo(cx, by); ctx.stroke();
  body(); ctx.lineWidth = (on('move') ? 3 : 2) * k; ctx.strokeStyle = on('move') ? ZA.accent : 'rgba(255,255,255,0.45)'; ctx.stroke();
  ctx.restore();
}
// the controller at (ox, oy), k px a unit: the body and grips as one shape, triggers and bumpers over it, both sticks (their knobs follow
// the sticks, 12u), the D-pad, A B X Y in their colours, View and Menu. Lit parts get the accent (the face buttons a 3u accent ring, so
// their colours stay); held ones are pushed in
function zaCtlPad(ox, oy, k, lit, held, wave) {
  const on = t => held.has(t) ? 2 : lit.has(t) ? 1 : 0, P = (x, y) => [ox + x * k, oy + y * k];
  const part = (x, y, f) => { const p = wave ? wave(x) : 1; if (p <= 0) return; ctx.save(); ctx.globalAlpha *= ZA.c01(p * 1.5); if (p < 1) { const [cx, cy] = P(x, y), s = 0.8 + 0.2 * p; ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy); } f(); ctx.restore(); };
  part(380, 300, () => {
    const [bx, by] = P(100, 180), ell = (cx, cy, rx, ry, rot) => { ctx.moveTo(cx + rx * Math.cos(rot), cy + rx * Math.sin(rot)); ctx.ellipse(cx, cy, rx, ry, rot, 0, 6.2832); };
    ctx.beginPath(); ctx.roundRect(bx, by, 560 * k, 210 * k, 105 * k); ell(...P(214, 372), 66 * k, 98 * k, 0.38); ell(...P(546, 372), 66 * k, 98 * k, -0.38);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
  });
  const bump = (t, x, y, w, h, lab) => part(x, y, () => {
    const [cx, cy] = P(x, y), s = on(t), dy = s === 2 ? 2 * k : 0;
    zaRR(cx - w * k / 2, cy - h * k / 2 + dy, w * k, h * k, h * k * 0.45); ctx.fillStyle = s ? ZA.accent : '#0b2c62'; ctx.fill(); ctx.lineWidth = 1.5 * k; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    zaTxt(lab, cx, cy + dy + k, 15 * k, s ? ZA.ink : '#fff', 'center');
  });
  bump('lt', 180, 108, 96, 34, 'LT'); bump('rt', 580, 108, 96, 34, 'RT'); bump('lb', 180, 152, 112, 30, 'LB'); bump('rb', 580, 152, 112, 30, 'RB');
  const stick = (t, x, y, dx, dy, click) => part(x, y, () => {
    const [cx, cy] = P(x, y), s = Math.max(on(t), click ? on(click) : 0), pr = !!click && on(click) === 2;
    ctx.beginPath(); ctx.arc(cx, cy, 34 * k, 0, 6.283); ctx.fillStyle = 'rgba(1,22,51,0.35)'; ctx.fill(); ctx.lineWidth = 2 * k; ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.stroke();
    if (s) { ctx.beginPath(); ctx.arc(cx, cy, 38 * k, 0, 6.283); ctx.lineWidth = 3 * k; ctx.strokeStyle = ZA.accent; ctx.stroke(); }
    ctx.beginPath(); ctx.arc(cx + dx * 12 * k, cy + dy * 12 * k, 22 * k * (pr ? 0.88 : 1), 0, 6.283); ctx.fillStyle = s === 2 ? ZA.accent : '#0b2c62'; ctx.fill(); ctx.lineWidth = 1.5 * k; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
  });
  stick('ls', 204, 252, INPUT.usingPad ? INPUT.mx : 0, INPUT.usingPad ? INPUT.my : 0, 'l3');
  stick('rs', 476, 332, INPUT.aimActive ? INPUT.ax : 0, INPUT.aimActive ? INPUT.ay : 0, 'r3');
  part(284, 332, () => {
    const [cx, cy] = P(284, 332), a = 22 * k, l = 64 * k, cross = () => { ctx.beginPath(); ctx.roundRect(cx - a / 2, cy - l / 2, a, l, 4 * k); ctx.roundRect(cx - l / 2, cy - a / 2, l, a, 4 * k); };
    cross(); ctx.fillStyle = '#0b2c62'; ctx.fill();
    ctx.fillStyle = ZA.accent; if (on('dup')) { zaRR(cx - a / 2, cy - l / 2, a, l / 2 - a / 2, 4 * k); ctx.fill(); } if (on('ddown')) { zaRR(cx - a / 2, cy + a / 2, a, l / 2 - a / 2, 4 * k); ctx.fill(); }
    if (on('dleft')) { zaRR(cx - l / 2, cy - a / 2, l / 2 - a / 2, a, 4 * k); ctx.fill(); } if (on('dright')) { zaRR(cx + a / 2, cy - a / 2, l / 2 - a / 2, a, 4 * k); ctx.fill(); }
    ctx.lineWidth = 1.5 * k; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; zaRR(cx - a / 2, cy - l / 2, a, l, 4 * k); ctx.stroke(); zaRR(cx - l / 2, cy - a / 2, l, a, 4 * k); ctx.stroke();
  });
  const btn = (t, x, y, lab, col) => part(x, y, () => {
    const [cx, cy] = P(x, y), s = on(t), r = 19 * k * (s === 2 ? 0.92 : 1);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.fillStyle = s === 2 ? zaMix(col, '#000000', 0.12) : col; ctx.fill(); ctx.lineWidth = 1.5 * k; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    if (s) { ctx.beginPath(); ctx.arc(cx, cy, 25 * k, 0, 6.283); ctx.lineWidth = 3 * k; ctx.strokeStyle = ZA.accent; ctx.stroke(); }
    zaTxt(lab, cx, cy + k, 17 * k, '#fff', 'center');
  });
  btn('y', 556, 210, 'Y', '#e8b01c'); btn('x', 514, 252, 'X', '#3b7fe0'); btn('b', 598, 252, 'B', '#d9453f'); btn('a', 556, 294, 'A', '#3fae4f');
  const pill = (t, x, y, g) => part(x, y, () => {
    const [cx, cy] = P(x, y), s = on(t); zaRR(cx - 15 * k, cy - 9 * k, 30 * k, 18 * k, 9 * k); ctx.fillStyle = s ? ZA.accent : '#0b2c62'; ctx.fill(); ctx.lineWidth = 1.5 * k; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    ZI.draw(ctx, g, cx, cy, 12 * k, s ? ZA.ink : '#fff');
  });
  pill('view', 334, 220, 'ph-squares-four'); pill('menu', 426, 220, 'ph-list');
}
// Try it: until the first press, the invitation; then the last action pressed (its glyphs 44u and its name 34u) and the one before at 60%
function zaCtlTry(ox, oy, k, st, items, pad) {
  const x = ox + 32 * k, y0 = oy + (pad ? 500 : ZA_KB_MOUSE[1]) * k, mw = (pad ? 512 : 360) * k;   // the keyboard's: left of the numpad
  ctx.save(); ctx.font = ZA.fD(13 * k); ctx.letterSpacing = 2.6 * k + 'px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fillText('TRY IT', x, y0 + 12 * k); ctx.restore(); ctx.letterSpacing = '0px';
  if (!st.tries.length) { zaTxt(pad ? 'Press any button or move a stick.' : 'Press any key or button.', x, y0 + 52 * k, 18 * k, 'rgba(255,255,255,0.7)', 'left', ZA.fBR); return; }
  st.tries.forEach((i, j) => {
    const it = items[i]; if (!it || (pad && j)) return;
    const big = !j, z = pad ? 0.8 : 1, gh = (big ? 44 : 30) * k * z, fs = (big ? 34 : 24) * k * z, yy = y0 + (big ? (pad ? 54 : 64) : 124) * k;
    ctx.save(); ctx.globalAlpha *= big ? 1 : 0.6;
    let gx = x; for (const g of it.glyphs) { const gw = iconW(g, gh); if (!gw) continue; icon(g, gx, yy, gh, 'left'); gx += gw + 4 * k; }
    zaTxt(it.label, gx + 12 * k, yy + k, fs, '#fff', 'left', ZA.fB, mw - (gx - x) - 12 * k);
    ctx.restore();
  });
}
// a row of the list: the kit row (label), a white flash for 300 ms when one of its controls goes down, its inputs right-aligned (a chord's
// glyphs joined by +, alternatives by ·). PLAYER OPTIONS: a row being changed is the white slab with a mint PRESS A KEY / PRESS A
// BUTTON pennant and the 5 s cue ring draining; a clash arms it ("Also Move 3. Swap them?"); a fixed row carries a lock; a changed one a
// mint dot; an empty one reads "Not set"; Reset arms first ("Reset every control here?")
function zaCtlRow(it, i, x, y, w, h, on, u, st, pad, now) {
  const dev = pad ? 'pad' : 'kb', S = ZB.swap, C = ZB.cap, cy = y + h / 2;
  if (S && S.dev === dev && S.id === it.id) { const o = zaActDef(S.other, dev); zaRow(x, y, w, h, { kind: 'armed', label: it.label, ask: `${zaInName(S.inp, dev)} is ${o ? o.label : 'taken'}. Swap them?`, armT: S.t }, on, u); return {}; }
  if (it.reset && st.armR && now - st.armR < 4000) { zaRow(x, y, w, h, { kind: 'armed', label: it.label, ask: 'Reset every control here?', armT: st.armR }, on, u); return {}; }
  const cap = !!C && C.dev === dev && C.id === it.id;
  zaRow(x, y, w, h, { label: it.label }, on || cap, u);
  const fl = ZB.flash && ZB.flash.dev === dev && ZB.flash.id === it.id ? 1 - (now - ZB.flash.t) / 400 : 0;   // a binding just set: a mint wash
  if (fl > 0 && zaFlashK()) { ctx.save(); ctx.globalAlpha *= 0.45 * fl * zaFlashK(); zaRR(x, y, w, h, 8 * u); ctx.fillStyle = ZA.mint; ctx.fill(); ctx.restore(); }
  const f = (1 - (now - (st._fl[i] ?? -1e9)) / 300) * zaFlashK(); if (f > 0 && !on && !cap) { ctx.save(); ctx.globalAlpha *= 0.35 * f; zaRR(x, y, w, h, 8 * u); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore(); }
  const lit = on || cap, mute = lit ? 'rgba(46,45,50,0.6)' : 'rgba(255,255,255,0.6)';
  if (cap) {   // the pennant and the cue ring, right-aligned
    const k = 1 - ZA.c01((performance.now() - C.t0) / 5000), rx = x + w - 16 * u - 10 * u;
    ctx.save(); ctx.lineWidth = 3 * u; ctx.strokeStyle = 'rgba(46,45,50,0.18)'; ctx.beginPath(); ctx.arc(rx, cy, 9 * u, 0, 6.283); ctx.stroke();
    ctx.strokeStyle = ZA.inkT; ctx.beginPath(); ctx.arc(rx, cy, 9 * u, -Math.PI / 2, -Math.PI / 2 + 6.283 * k); ctx.stroke(); ctx.restore();
    const lab = pad ? 'PRESS A BUTTON' : 'PRESS A KEY', o = { u, fs: 12 * u, track: 0.1, ink: ZA.penInk }, pw = zaPennantW(24 * u, lab, o);
    const pulse = ZA.calm ? 1 : 0.75 + 0.25 * ZA.breathe(now / 1000, 1);
    ctx.save(); ctx.globalAlpha *= pulse; zaPennant(rx - 18 * u - pw, cy - 12 * u, pw, 24 * u, ZA.mint, lab, o); ctx.restore();
    return {};
  }
  const gh = 28 * u; let gx = x + w - 16 * u;
  ctx.save(); ctx.font = ZA.fB(18 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const parts = it.parts || (it.glyphs || []).map(g => [g]);
  if (!parts.length && !it.reset) { ctx.textAlign = 'right'; ctx.font = ZA.fB(18 * u); ctx.fillStyle = lit ? ZA.inkT : ZA.gold; ctx.fillText('Not set', gx, cy + u); gx -= zaW('Not set', ctx.font); }
  for (let p = parts.length - 1; p >= 0; p--) {
    const P = parts[p];
    for (let k = P.length - 1; k >= 0; k--) {
      const g = P[k], gw = iconW(g, gh); if (!gw) continue;
      gx -= gw; icon(g, gx, cy, gh, 'left');
      if (k > 0) { gx -= 16 * u; ctx.fillStyle = mute; ctx.fillText('+', gx + 8 * u, cy + u); }
    }
    if (p > 0) { gx -= 16 * u; ctx.fillStyle = mute; ctx.fillText('\u00B7', gx + 8 * u, cy + u); }
  }
  if (it.fixed) ZI.draw(ctx, 'ph-lock-simple', gx - 16 * u, cy, 16 * u, lit ? ZA.inkL : '#fff', 0.55);
  else if (it.changed) { ctx.beginPath(); ctx.arc(gx - 14 * u, cy, 4 * u, 0, 6.283); ctx.fillStyle = lit ? ZA.inkT : ZA.mint; ctx.fill(); }
  ctx.restore();
  return {};
}
function zaControlsDraw(sc) {
  const F = zaFrame(), u = F.u, X = F.X, Y = F.Y, st = sc.st, V = zaVisit(st), E = V.E, T = V.T, now = V.now, calm = ZA.calm;
  if (st._cn !== ZA.sceneN) { st._cn = ZA.sceneN; st.tab = INPUT.usingPad ? 1 : 0; st._pad = INPUT.usingPad; st.sel = 0; st._tabT = -1e9; st._tabD = 0; st.tries = []; st._fl = {}; st._on = {}; st._sy = null; st._syW = 0; st.armR = 0; ZB.cap = ZB.swap = null; }
  const pad = st.tab === 1, dev = pad ? 'pad' : 'kb', items = zaBindRows(dev), px = X(96), py = Y(120), pw = 760 * u, ph = 600 * u;
  if (ZB.cap && ZB.cap.dev === dev) { const ci = items.findIndex(r => r.id === ZB.cap.id); if (ci >= 0) st.sel = ci; }   // the row being changed keeps the focus
  st.sel = clamp(st.sel | 0, 0, items.length - 1);
  // live input: what is held now; a row flashes and joins Try it on the frame one of its controls goes down
  const held = new Set(), panel = [px, py, pw, ph];
  items.forEach((it, i) => {
    let any = false; for (const t of it.test || []) if (zaCtlOn(t, panel)) { held.add(t); any = true; }
    if (any && !st._on[i]) { st._fl[i] = now; if (st.tries[0] !== i) { st.tries.unshift(i); if (st.tries.length > 2) st.tries.length = 2; } }
    st._on[i] = any;
  });
  const lit = new Set((items[st.sel] && items[st.sel].test) || []);
  // the keys and pad parts come in as a wave from the left (160 ms easeOutBack each, over 0.2 s)
  const wave = x => calm || V.back ? E(0.08, 0.16) : Math.max(V.k, ZA.eBack(ZA.c01((T - 0.08 - 0.2 * x / 760) / 0.16), 1.3));
  bgFill(); ctx.save();
  if (zaExit(st, u)) { ctx.restore(); return; }
  zaTabs(F, ['Keyboard & mouse', 'Controller'], st.tab, ['ph-keyboard', 'ph-game-controller'], E(0, 0.2), k => zaCtlTab(st, k), INPUT.usingPad ? ['', ''] : ['key_left', 'key_right']);
  const pa = E(0.04, 0.28);
  ctx.save(); ctx.globalAlpha *= pa; if (!calm) ctx.translate(0, (1 - pa) * 16 * u);
  zaRR(px, py, pw, ph, 14 * u); ctx.fillStyle = ZA.slabD; ctx.fill();
  const tk = calm ? 1 : ZA.ease((now - st._tabT) / 200);
  ctx.save(); ctx.globalAlpha *= tk; if (!calm) ctx.translate((1 - tk) * 24 * u * st._tabD, 0);
  if (pad) {
    const p0 = INPUT.pad || (INPUT.pads || []).find(Boolean), std = !!p0 && p0.mapping === 'standard';
    const pk = p0 ? (std ? [ZA.mint, 'CONNECTED', ZA.penInk] : [ZA.gold, 'NON-STANDARD', ZA.penInk]) : ['rgba(255,255,255,0.22)', 'NO CONTROLLER', '#fff'];
    const pkw = zaPennant(px - 4 * u, py + 20 * u, null, 24 * u, pk[0], pk[1], { u, fs: 12 * u, track: 0.1, ink: pk[2] });
    const note = p0 ? (std ? String(p0.id || '').replace(/\s*\(.*?\)\s*/g, ' ').trim() || 'Controller' : 'Buttons may be labelled wrong.') : 'Press any button on it while this window is focused.';
    zaTxt(note, px - 4 * u + pkw + 12 * u, py + 33 * u, (p0 && std ? 18 : 16) * u, p0 && std ? '#fff' : 'rgba(255,255,255,0.8)', 'left', p0 && std ? ZA.fB : ZA.fBR, pw - pkw - 40 * u);
    ctx.save(); if (!p0) ctx.globalAlpha *= 0.45; zaCtlPad(px, py, u, lit, held, wave); ctx.restore();
  } else zaCtlKbd(px, py, u, lit, held, wave);
  ctx.restore();
  ctx.save(); ctx.globalAlpha *= E(0.2, 0.24); zaCtlTry(px, py, u, st, items, pad); ctx.restore();
  ctx.restore();
  zaSecList(F, st, items, { x: 888, w: 552, top: 120, bot: 720, rh: 40, pitch: 46, V, click: (r, i) => zaCtlAct(st, r, dev, true), draw: (it, i, x, y, w, h, on) => zaCtlRow(it, i, x, y, w, h, on, u, st, pad, now) });
  if (ZB.cap && ZB.cap.dev === dev) { const ci = items.findIndex(r => r.id === ZB.cap.id); if (ci >= 0) st.sel = ci; }   // hovering another row mid-capture doesn't move it
  const it = items[st.sel] || {}, Ed = zaEdges(), C = ZB.cap, S = ZB.swap, pd = INPUT.usingPad, en = [pd ? 'xbox_a' : 'key_enter'];
  // the description: what the row does, or, while changing it, what to press; the prompts follow (at most 4, §2.1)
  let ds = it.desc || '', pp;
  if (C && C.dev === dev) {
    ds = dev === 'pad' ? `Press the button for ${it.label}. Hold B to cancel.` : `Press the key or mouse button for ${it.label}. Esc cancels.`;
    pp = dev === 'pad' ? [[['xbox_b'], 'Hold to cancel']] : [];   // Back reads Cancel (Esc); no click targets: a click is a binding now
  } else if (S && S.dev === dev) {
    const o = zaActDef(S.other, dev); ds = `${zaInName(S.inp, dev)} already does ${o ? o.label : 'something else'}. Swap them, and ${o ? o.label : 'it'} takes ${zaInName(zaActIns(S.id, dev)[zaActDef(S.id, dev).lock0 ? 1 : 0], dev) || 'nothing'}.`;
    pp = [[en, 'Swap', () => zaSwapDo()]];   // Back reads Keep both
  } else {
    if (it.fixed) ds = (it.desc || '') + ' This one can\u2019t be changed.';
    else if (it.reset) ds = it.desc;
    else if (it.id) ds = `${it.desc} ${it.changed ? 'Changed from the default.' : ''}`.trim();
    pp = [];
    if (!it.fixed && (it.id || it.reset)) pp.push([en, it.reset ? (st.armR ? 'Yes' : 'Reset') : 'Change', () => zaCtlAct(st, it, dev)]);
    if (it.changed) pp.push([[pd ? 'xbox_x' : 'key_r'], 'Default', () => zaBindResetRow(dev, it.id)]);
    if (it.id && !it.fixed && (it.parts || []).length > 1 && !(it.a && it.a.lock0)) pp.push([[pd ? 'xbox_y' : 'key_delete'], 'Clear second', () => zaBindClear2(dev, it.id)]);
    pp.push(pd ? [['xbox_dpad'], 'Browse'] : [['key_left', 'key_right'], 'Device', () => zaCtlTab(st, st.tab ? 0 : 1)]);
    if (pp.length > 4) pp.length = 4;
  }
  zaDesc(ds, X(768), Y(754), X(96), X(1440), u, E(0.3, 0.2), E(0.3, 0.26)); ZA.descNow = '';
  ctx.save(); ctx.globalAlpha *= E(0.32, 0.22);
  backButton(() => { if (ZB.cap || ZB.swap) { ZB.cap = ZB.swap = null; zaSfx('back'); return; } zaMenuGo(st, () => setScene(sc.back || MenuScene), 1); }, C && C.dev === dev ? { label: 'Cancel' } : S && S.dev === dev ? { label: 'Keep both' } : undefined);
  zaPrompts(pp, zaSlotR(Ed), Ed.B - 34 * u, u);
  ctx.restore();
  ctx.restore();
}
// Enter / A / a click on a row: a binding row starts its capture; Reset arms, then resets the device; a fixed row refuses. A click on
// the row a swap is asking about confirms it; on any other row, the swap is dropped
function zaCtlAct(st, it, dev, click) {
  if (!it) return;
  if (ZB.swap) { if (click && ZB.swap.id === it.id) zaSwapDo(); else { ZB.swap = null; zaSfx('back'); } return; }
  if (ZB.cap) return;
  if (it.reset) { if (st.armR && zaUiNow() - st.armR < 4000) { st.armR = 0; zaBindResetAll(dev); } else { st.armR = zaUiNow(); zaSfx('delete'); } return; }
  st.armR = 0;
  if (it.fixed || !it.id) { zaSfx('deny'); return; }
  if (dev === 'pad' && !zaPadsStd().length) { zaToast('Connect a controller to change its buttons.'); zaSfx('deny'); return; }
  zaCapStart(dev, it.id);
}
// Del / pad Y: drop an action's second input
function zaBindClear2(dev, id) { const L = zaActIns(id, dev), a = zaActDef(id, dev); if (L.length < 2 || (a && a.lock0)) { zaSfx('deny'); return; } L.length = 1; zaBindSave(); zaSfx('delete'); ZB.flash = { dev, id, t: zaUiNow() }; }
{ const d0 = ControlsScene.draw;
  ControlsScene.update = function () {
    const st = this.st;
    if (zaC()) { if (backHit()) setScene(this.back || MenuScene); return; }
    if (st.leave) return;
    // PLAYER OPTIONS: while a row listens for its new input nothing else acts (zaCapGot takes it; Esc / a held B cancel); while a swap
    // asks, Enter / A swap and Back, a step or a click elsewhere keep both
    const dev = st.tab === 1 ? 'pad' : 'kb', rows = zaBindRows(dev), it = rows[clamp(st.sel | 0, 0, rows.length - 1)];
    const okK = () => (INPUT.hit('OK') && !(KEYS.Space && !KEYS.Enter)) || INPUT.hit('A');   // Space is a test key (Dodge jump) here
    if (ZB.cap) { st._kR = !!KEYS.KeyR; return; }
    if (ZB.eat) { ZB.eat = false; st._kR = !!KEYS.KeyR; return; }   // the frame a capture ended: the press that bound (pad A) doesn't also act
    if (ZB.swap) { if (okK()) zaSwapDo(); else if (backHit() || INPUT.menu) { ZB.swap = null; zaSfx('back'); } return; }
    if (st._cn === ZA.sceneN && st._pad !== INPUT.usingPad) { st._pad = INPUT.usingPad; zaCtlTab(st, INPUT.usingPad ? 1 : 0); }   // the screen follows the device in your hands
    // the move keys (as bound) and the left stick are test controls here, so they never browse
    const wasd = ['up', 'left', 'down', 'right'].some(id => zaActIns(id, 'kb').some(c => !/^Arrow/.test(c) && KEYS[c])), stick = INPUT.usingPad && Math.hypot(INPUT.mx, INPUT.my) > 0.25, d = wasd || stick ? '' : INPUT.menu;
    if (d === 'left' || d === 'right') { st.armR = 0; zaCtlTab(st, d === 'left' ? 0 : 1); }
    else if (d === 'up' || d === 'down') {
      const n = rows.length, s = clamp((st.sel | 0) + (d === 'up' ? -1 : 1), 0, n - 1);
      if (s !== st.sel) { st.sel = s; st.armR = 0; zaSfx('move'); } else if (INPUT.menuFresh) zaSfx('deny');
    }
    if (okK()) zaCtlAct(st, it, dev);
    const kR = !!KEYS.KeyR, rHit = kR && !st._kR; st._kR = kR;
    if (it && it.changed && (rHit || (INPUT.usingPad && INPUT.hit('X')))) zaBindResetRow(dev, it.id);
    if (it && it.id && (INPUT.hit('DEL') || (INPUT.usingPad && INPUT.hit('Y'))) && (it.parts || []).length > 1) zaBindClear2(dev, it.id);
    if (backHit()) { if (st.armR) { st.armR = 0; zaSfx('back'); } else zaMenuGo(st, () => setScene(this.back || MenuScene), 1); }
  };
  ControlsScene.draw = function () { if (zaC()) return d0.call(this); zaControlsDraw(this); };
}

// ---- M.P2 Profile + 3D trainer: one place, two tabs (visual-menus §4-§5; PLAN UI-16 items 3, 9, 10). Profile: your card (x 96-536: your
// 3D trainer live on the studio pastel, its name on a mint pennant, your portrait in the corner, your name typed in place) beside the
// portrait grid (568-1440 × 120-720, 6 × 4 of 132u tiles: "Match my trainer", then the 23 portraits; exactly one IN USE). The name types
// only while it is being edited (a click on it, F2, Enter on it; a pad's X opens the on-screen keyboard), so Q / E switch the tab.
// The 3D trainer tab is the creator (TrainerScene), with the same tab bar; Q on its Presets chip (LB on a pad) comes back to Profile.
// Back leaves the pair for where Profile was opened from. Phones keep their own layouts and the button to the creator
ProfileScene.zaFramed = true;
const zaProfileTiles = () => [{ match: true }, ...(window.TRAINER_AVATARS || []).filter(a => !a.me).map(a => ({ a }))];
// the 3D trainer shown: your pick in the creator, else the one your portrait names (as the fight picks it), else Red
function zaProfile3D(sc) {
  if (sc._mine) return sc._mine;
  const L = (window.R3D && R3D.trainers) || [], p = sc.cur || profileAvatar();
  return L.some(t => t.id === p) ? p : 'red';
}
const zaProfile3DName = id => id === 'custom' ? 'Custom' : (((window.R3D && R3D.trainers) || []).find(t => t.id === id) || {}).name || id;
function zaProfileLook(sc) {
  if (sc._look) return sc._look;
  const ix = window.R3D && R3D.avatar && R3D.avatar.index(); if (!ix) return null;
  return (sc._look = R3D.avatar.resolve(STORE.get('avatar3d', null) || ix.defaultLook));
}
// the tab bar both tabs share (its underline slides between them). The creator's own Q / E step its chips, so its bar shows no caps
function zaProfileTabs(F, active, sc, a = 1) {
  zaTabs(F, ['Profile', '3D trainer'], active, ['ph-identification-card', 'ph-person'], a, k => { if (k !== active) zaProfileTab(sc, k, true); }, active === 1 || sc.editing ? ['', ''] : undefined);
}
// switch tabs: the screen slides toward the new tab (zaBGo: the tab sound, or none when the bar's click already played it)
function zaProfileTab(sc, k, quiet) {
  if (k === 1) { if (ProfileScene.editing) zaNameEnd(ProfileScene, true); zaBGo(ProfileScene.st, () => { TrainerScene.back = ProfileScene; setScene(TrainerScene); }, -1, quiet ? null : 'tab'); }
  else zaBGo(TrainerScene.v, () => setScene(ProfileScene), 1, quiet ? null : 'tab');
}
const zaProfileLeave = sc => zaMenuGo(sc.st, () => setScene(sc.back || MenuScene), 1);
// the name: typed in place on desktop; a pad gets the on-screen keyboard
function zaNameEdit(sc) {
  if (sc.editing) return;
  if (INPUT.usingPad) { zaKeyboardOpen({ title: 'Trainer name', value: sc.name, max: 12, allow: /[\w .'-]/, done: v => sc.setName(String(v || '').trim()) }); return; }
  sc.editing = true; sc._was = sc.name; sc._edT = zaUiNow(); sc.st.focus = 'name'; zaSfx('confirm');
}
function zaNameEnd(sc, ok) {
  if (!sc.editing) return;
  if (!ok) sc.setName(sc._was); else sc.setName(sc.name.trim());
  sc.editing = false; sc._edT = zaUiNow(); sc.ate = true; if (ok) zaSfx('confirm');
}
// keys reach the name only while it is being edited (enter() binds e => this.onKey(e), so this override is the one called). Phones type
// straight into it, as before
{ const k0 = ProfileScene.onKey, r0 = ProfileScene.rename;
  ProfileScene.onKey = function (e) {
    if (zaC()) return k0.call(this, e);
    if (!this.editing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' || e.key === 'Escape') zaNameEnd(this, e.key === 'Enter');
    else if (e.key === 'Backspace') { this.setName(this.name.slice(0, -1)); this._popT = zaUiNow(); }
    else if (e.key.length === 1 && /[\w .'-]/.test(e.key) && (e.key !== ' ' || this.name) && this.name.length < 12) { this.setName(this.name + e.key); this._popT = zaUiNow(); }
    else return;
    this.ate = true; e.preventDefault();   // Esc / Enter / Backspace must not also fire Back / OK this frame
  };
  ProfileScene.rename = function () { if (zaC()) return r0.call(this); zaNameEdit(this); };
}
const zaPickAvatar = (sc, id) => { const i = (window.TRAINER_AVATARS || []).findIndex(a => a.id === id); if (i >= 0) sc.choose(i); };
// choose grid tile i: a portrait, or "Match my trainer" (your 3D trainer's own portrait: a ready-made one's, or your own look's bust)
function zaProfilePick(sc, i) {
  const tiles = zaProfileTiles(), t = tiles[i]; if (!t) return;
  sc.st._pickI = i; sc.st._pickT = zaUiNow();
  if (t.match) {
    const id = zaProfile3D(sc);
    // your own look: its bust (zaMeTick shoots it on the card's next frames if this look has none yet)
    if (id === 'custom') { STORE.set('avatarMatch', true); sc._match = true; zaSfx('confirm'); const L = zaProfileLook(sc); if (L && R3D.avatar.key(L) === ZA_ME.key) zaMeUse(); return; }
    const j = tiles.findIndex(x => x.a && x.a.id === id);
    if (j < 0) { zaToast('This 3D trainer has no portrait yet. Pick one here instead.'); zaSfx('deny'); return; }
    zaPickAvatar(sc, tiles[j].a.id); STORE.set('avatarMatch', true); sc._match = true; return;
  }
  zaPickAvatar(sc, t.a.id); STORE.set('avatarMatch', false); sc._match = false;
}
function zaProfileUpdate(sc) {
  const st = sc.st;
  if (st.leave) return;
  if (sc.ate) { sc.ate = false; return; }
  if (sc.editing) return;
  if (INPUT.hit('TABL') || INPUT.hit('TABR') || INPUT.hit('Y')) return zaProfileTab(sc, 1);
  if (INPUT.hit('REN') || INPUT.hit('X')) return zaNameEdit(sc);
  const n = Math.min(24, zaProfileTiles().length), d = INPUT.menu;
  if (d) {
    const f0 = st.focus, g0 = st.g;
    if (st.focus === 'name') { if (d === 'right' || d === 'down') st.focus = 'grid'; }
    else if (d === 'left') { if (st.g % 6 === 0) st.focus = 'name'; else st.g--; }
    else if (d === 'right') { if (st.g % 6 < 5 && st.g + 1 < n) st.g++; }
    else if (d === 'up') { if (st.g >= 6) st.g -= 6; }
    else if (d === 'down') { if (st.g + 6 < n) st.g += 6; }
    if (st.focus !== f0 || st.g !== g0) zaSfx('move'); else if (INPUT.menuFresh) zaSfx('deny');
  }
  if (okHit()) { if (st.focus === 'name') zaNameEdit(sc); else zaProfilePick(sc, st.g); }
  else if (backHit()) zaProfileLeave(sc);
}
function zaProfileDraw(sc) {
  const F = zaFrame(), u = F.u, X = F.X, Y = F.Y, st = sc.st, V = zaVisit(st), E = V.E, T = V.T, now = V.now, calm = ZA.calm, tiles = zaProfileTiles(), n = Math.min(24, tiles.length);
  if (st._pn !== ZA.sceneN) {
    st._pn = ZA.sceneN; sc._mine = STORE.get('trainer3d', ''); sc._match = !!STORE.get('avatarMatch', false); sc._look = null; sc.editing = false;
    st.focus = 'grid'; st.g = sc._match ? 0 : Math.max(1, tiles.findIndex(t => t.a && t.a.id === sc.cur)); st._lit = {}; st._pickI = -1; st._sib = ZA.prev === TrainerScene;
  }
  st.g = clamp(st.g | 0, 0, n - 1);
  bgFill();
  zaProfileTabs(F, 0, sc, st._sib ? 1 : E(0, 0.2));
  ctx.save();
  if (zaExit(st, u)) { ctx.restore(); return; }
  // ---- your card: the 3D trainer on the studio pastel (the 2D pastel while the card slides, as 3D can't fade: §2.5)
  const cx = X(96), cy = Y(120), cw = 440 * u, ch = 600 * u, r = 14 * u, ca = E(0.04, 0.28), id3 = zaProfile3D(sc), flat = ca < 0.999 || !!st.leave;
  ctx.save(); ctx.globalAlpha *= ca; if (!calm) ctx.translate(-(1 - ca) * 32 * u, 0);
  let ok = false;
  if (!flat && window.R3D) {
    ctx.save(); zaRR(cx, cy, cw, ch, r); ctx.clip();
    try { if (id3 === 'custom') { const L = zaProfileLook(sc); if (L && sc._match) zaMeTick(L); ok = !!L && !!R3D.avatar.show(L, cx, cy, cw, ch, '', 0); } else ok = !!R3D.trainer(id3, cx, cy, cw, ch, ''); }
    catch (e) { ok = false; if (!sc._3dErr) { sc._3dErr = true; console.warn('[UI] Profile 3D trainer', e); } }
    ctx.restore();
  }
  if (!ok) zaStudio(cx, cy, cw, ch, r);
  zaBusy(!ok && !flat && window.R3D ? { x: cx + cw / 2, y: cy + ch / 2, size: 28 * u } : null);
  ctx.save(); zaRR(cx, cy, cw, ch, r); ctx.clip();
  ctx.fillStyle = zaGrad('pfS' + Math.round(cy) + 'x' + Math.round(ch), () => { const g = ctx.createLinearGradient(0, cy + ch * 0.6, 0, cy + ch); g.addColorStop(0, 'rgba(1,22,51,0)'); g.addColorStop(1, 'rgba(1,22,51,0.82)'); return g; });
  ctx.fillRect(cx, cy + ch * 0.6, cw, ch * 0.4); ctx.restore();
  zaPennant(cx - 4 * u, cy + 20 * u, null, 24 * u, ZA.mint, zaProfile3DName(id3).toUpperCase(), { u, fs: 12 * u, track: 0.1 });
  { const ps = 64 * u, px = cx + cw - ps - 16 * u, py = cy + 16 * u;   // your portrait: the face beside the body
    zaRR(px, py, ps, ps, 8 * u); ctx.fillStyle = 'rgba(1,22,51,0.45)'; ctx.fill();
    ctx.save(); zaRR(px, py, ps, ps, 8 * u); ctx.clip(); drawAvatar(sc.cur, px + 2 * u, py + 2 * u, ps - 4 * u); ctx.restore(); }
  // the name: idle (white, the pencil after it), or being typed (a white slab with the caret and the count)
  const nx = cx + 28 * u, ny = cy + 532 * u, nr = [cx + 12 * u, cy + 500 * u, 416 * u, 84 * u], nameFoc = st.focus === 'name', nhov = !INPUT.usingPad && overRect(...nr);
  if (sc.editing) {
    const sx = cx + 16 * u, sy = cy + 504 * u, sw = 408 * u, sh = 56 * u, gk = calm ? 1 : ZA.ease((now - (sc._edT || 0)) / 160);
    zaRR(sx, sy, sw * (0.4 + 0.6 * gk), sh, 8 * u); ctx.fillStyle = '#fefefe'; ctx.fill();
    ctx.save(); ctx.font = ZA.fB(32 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = ZA.inkL;
    const tw = ctx.measureText(sc.name).width; ctx.fillText(sc.name, sx + 16 * u, sy + sh / 2 + u);
    ctx.globalAlpha *= 0.25 + 0.75 * (0.5 + 0.5 * Math.cos(now / 1060 * 2 * Math.PI)); ctx.fillRect(sx + 18 * u + tw, sy + sh / 2 - 15 * u, 3 * u, 30 * u); ctx.restore();
    zaTxt(`${sc.name.length} / 12`, sx + sw - 12 * u, sy + sh / 2 + u, 15 * u, 'rgba(6,32,57,0.6)', 'right');
    zaTxt('Trainer name', nx, ny + 46 * u, 16 * u, 'rgba(255,255,255,0.7)', 'left', ZA.fBR);
  } else {
    const nm = sc.name || 'You', f = ZA.fB(40 * u), nw = zaW(nm, f);
    zaTextB(nm, nx, ny, { font: f, color: sc.name ? '#fff' : 'rgba(255,255,255,0.5)', sh: ['rgba(1,22,51,0.55)', 8 * u, 2 * u] });
    ZI.draw(ctx, 'ph-pencil-simple', nx + nw + 22 * u, ny, 20 * u, '#fff', nhov || nameFoc ? 1 : 0.75);
    if (nhov) { ctx.fillStyle = '#fff'; ctx.fillRect(nx, ny + 24 * u, nw + 34 * u, 2 * u); }
    // bug-hunt P4: typing starts only once the name is open (Q / E switch the tab until then), so the hint says how to open it
    zaTxt(sc.name ? 'Trainer name' : INPUT.usingPad ? 'Press X to type a name. Others see it online.' : 'Click it or press F2 to type a name.', nx, ny + 40 * u, 16 * u, 'rgba(255,255,255,0.7)', 'left', ZA.fBR);
    hot(...nr, { hover: () => { if (!zaTouch()) st.focus = 'name'; }, click: () => zaNameEdit(sc) });
    if (nameFoc) sc._cur = { x: cx + 12 * u, y: ny, dir: 'right', key: 'name' };
  }
  ctx.restore();
  // ---- the portrait grid: 6 × 4, tiles popping in along a diagonal (12 ms apart). A set this large gets one swish as its first tile
  // lands (0.55 of its 180 ms pop), never a tick per tile (premium B3)
  const kd = 1 - Math.exp(-zaDt() / 0.06);
  if (st._sw !== ZA.sceneN) { st._sw = ZA.sceneN; if (!V.back && !calm) zaSfx('tab', 0, { at: Math.max(0, 199 - T * 1000), vol: 0.2 }); }
  for (let i = 0; i < 24; i++) {
    const x = X(568 + (i % 6) * 148), y = Y(120 + Math.floor(i / 6) * 156), t = 132 * u, tile = i < n ? tiles[i] : null;
    const d = 0.10 + zaStagger(i, 6, 4, 12, 240), p = calm || V.back ? E(d, 0.18) : Math.max(V.k, ZA.eBack(ZA.c01((T - d) / 0.18), 1.3)); if (p <= 0) continue;
    const dip = st._pickI === i ? 1 - 0.06 * Math.sin(Math.PI * ZA.c01((now - st._pickT) / 120)) : 1, s = (0.85 + 0.15 * p) * dip;
    ctx.save(); ctx.globalAlpha *= ZA.c01(p * 1.6); ctx.translate(x + t / 2, y + t / 2); ctx.scale(s, s); ctx.translate(-(x + t / 2), -(y + t / 2));
    if (!tile) { zaRR(x, y, t, t, 14 * u); ctx.fillStyle = ZA.empty; ctx.fill(); ctx.restore(); continue; }
    const foc = st.focus === 'grid' && st.g === i && !sc.editing, hov = !foc && !INPUT.usingPad && overRect(x, y, t, t), use = tile.match ? sc._match : !sc._match && tile.a.id === sc.cur;
    const lt = st._lit[i] = calm ? (foc ? 1 : 0) : (st._lit[i] || 0) + ((foc ? 1 : 0) - (st._lit[i] || 0)) * kd;
    zaRR(x, y, t, t, 14 * u); ctx.fillStyle = ZA.row; ctx.fill(); zaHovFill(zaHovK(x, y, hov));
    if (lt > 0.01) { ctx.save(); ctx.globalAlpha *= 0.92 * lt; ctx.translate(x, y); zaRR(0, 0, t, t, 14 * u); ctx.fillStyle = zaGrad('pfL' + Math.round(t), () => { const g = ctx.createLinearGradient(0, 0, 0, t); g.addColorStop(0, ZA.litA); g.addColorStop(1, ZA.litB); return g; }); ctx.fill(); ctx.restore(); }
    if (tile.match) {
      ZI.draw(ctx, 'ph-link', x + t / 2, y + 48 * u, 40 * u, '#fff', 0.9);
      zaTxt('Match my', x + t / 2, y + 90 * u, 17 * u, '#fff', 'center'); zaTxt('trainer', x + t / 2, y + 110 * u, 17 * u, '#fff', 'center');
    } else { ctx.save(); zaRR(x + 4 * u, y + 4 * u, t - 8 * u, t - 8 * u, 12 * u); ctx.clip(); drawAvatar(tile.a.id, x + 4 * u, y + 4 * u, t - 8 * u); ctx.restore(); }
    if (use) { zaRR(x, y, t, t, 14 * u); ctx.lineWidth = 2 * u; ctx.strokeStyle = '#fff'; ctx.stroke(); zaPennant(x - 4 * u, y + 102 * u, 74 * u, 20 * u, ZA.mint, 'IN USE', { u, fs: 11 * u, track: 0.08 }); }
    ctx.restore();
    hot(x, y, t, t, { hover: () => { if (!zaTouch()) { st.focus = 'grid'; st.g = i; } }, click: () => { st.focus = 'grid'; st.g = i; zaProfilePick(sc, i); } });
    if (foc) sc._cur = { x: x + t / 2, y: y + 10 * u, dir: 'down', s: 40, key: 'g' + i };
  }
  // ---- the description, Back and the prompts; while typing, a click anywhere else ends the edit
  let ds = sc.editing ? 'Your trainer name. Up to 12 letters. Others see it online.' : `Your trainer name. Others see it online. ${INPUT.usingPad ? 'X' : 'Enter or F2'} edits it.`;
  if (!sc.editing && st.focus === 'grid') {
    const tile = tiles[st.g], a3 = avatarById(zaProfile3D(sc));
    ds = !tile ? '' : tile.match ? (zaProfile3D(sc) === 'custom' ? 'Use a portrait of your own 3D trainer. It updates when you change your look.' : a3 ? `Use your 3D trainer\u2019s own portrait: ${a3.name}.` : 'This 3D trainer has no portrait yet.') : `${tile.a.name}. Your portrait in battle, in online lobbies and on team cards.`;
  }
  zaDesc(ds, X(768), Y(754), X(96), X(1440), u, E(0.3, 0.2), E(0.3, 0.26)); ZA.descNow = '';
  // while typing, a click anywhere but the name, Cancel or Done ends the edit (a catcher over the grid and the tabs)
  if (sc.editing) { hot(0, 0, VW, VH, { click: () => zaNameEnd(sc, true) }); hot(...nr, { click: () => {} }); }
  ctx.save(); ctx.globalAlpha *= E(0.32, 0.22);
  // while typing, Esc cancels the edit: Back says so (one Esc on screen)
  if (sc.editing) backButton(() => zaNameEnd(sc, false), { label: 'Cancel' }); else backButton(() => zaProfileLeave(sc));
  const pad = INPUT.usingPad, Ed = zaEdges();
  zaPrompts(sc.editing ? [[['key_enter'], 'Done', () => zaNameEnd(sc, true)]]
    : pad ? [[['xbox_a'], 'Choose'], [['xbox_x'], 'Rename'], [['xbox_lb', 'xbox_rb'], '3D trainer']]
      : [[['key_enter'], 'Choose'], [['key_f2'], 'Rename', () => zaNameEdit(sc)], [['key_q', 'key_e'], '3D trainer', () => zaProfileTab(sc, 1)]], zaSlotR(Ed), Ed.B - 34 * u, u);
  ctx.restore();
  if (!sc.editing) zaNavCursor(sc, E(0.36, 0.18));
  ctx.restore();
}
// the creator as the second tab: the tab bar over it (no caps: its Q / E step its chips), a fade in, the 2D studio pastel while it fades
// or slides (this._flat: the turntable stays flat), Back out of the pair (zaTrainerBack). Picking a ready-made trainer that has a
// portrait sets that portrait too (PLAN UI-16 item 10)
TrainerScene.v = {};
function zaTrainerBack(sc) {
  if (zaC()) { zaSfx('back'); setScene(sc.back || ProfileScene); return; }
  zaMenuGo(sc.v, () => setScene(ProfileScene.back || MenuScene), 1);
}
{ const d0 = TrainerScene.draw, u0 = TrainerScene.update, c0 = TrainerScene.choose;
  TrainerScene.draw = function () {
    if (zaC()) { this._flat = false; return d0.call(this); }
    const F = zaFrame(), u = F.u, v = this.v, V = zaVisit(v), ea = V.E(0, 0.24);
    this._flat = !!v.leave || ea < 0.6;
    bgFill(); zaProfileTabs(F, 1, this);
    ctx.save();
    if (zaExit(v, u)) { ctx.restore(); return; }
    ctx.globalAlpha *= ea; d0.call(this);
    ctx.restore();
  };
  TrainerScene.update = function (dt) { if (!zaC() && this.v.leave) return; return u0.call(this, dt); };
  TrainerScene.choose = function (id) { c0.call(this, id); if (id !== 'custom' && avatarById(id)) STORE.set('playerAvatar', id); };
}

// ---- M.P2 Online as Link Play (visual-menus §3c-3d; PLAN UI-16 items 2, 8, 9): two art cards (PUBLIC LOBBY, PRIVATE MATCH: your bust on
// both) at x 96 and 480, three tiles from x 872 (Your team with the lead strip in fight order; Join with a code; Open lobbies with its
// three states), the Quick join bar (the one accent, only while a lobby is open). Spatial focus through uiNav; one lime cursor. The
// transient state lives on this.v, not this.st (save() writes st to STORE 'online'). Phones keep their layout (the override above)
const ZA_ONLINE_CARDS = [
  { id: 'hostpub', pub: true, title: ['PUBLIC', 'LOBBY'], sub: 'LISTED FOR ALL', art: [{ mon: 'dragonite', x: 0.30, y: -0.12, s: 0.86 }, { trainer: 'me', x: -0.04, y: 0.30, s: 1.00 }, { mon: 'eevee', x: 0.58, y: 0.42, s: 0.40 }] },
  { id: 'hostpriv', pub: false, title: ['PRIVATE', 'MATCH'], sub: 'FRIENDS ONLY', art: [{ trainer: 'blue', x: 0.36, y: 0.24, s: 0.92, flip: true }, { trainer: 'me', x: -0.10, y: 0.26, s: 0.92 }, { glyph: 'ph-fill-lock-key', x: 0.5, y: 0.18, s: 60 }] },
];
OnlineScene.zaFramed = true;
const zaOpenLobbies = sc => [...(sc.lobbies || new Map()).values()].filter(l => Date.now() - l.t < 120000).sort((a, b) => b.t - a.t);
// confirm an action: the item dips (0.97, 120 ms), the screen leaves forward, then fn
function zaOnlineGo(sc, id, fn) { const v = sc.v || (sc.v = {}); if (v.leave) return; v.press = { id, t0: zaUiNow() }; zaMenuGo(v, fn, -1); }
function zaOnlineTeam(sc, d) {
  const n = savedTeams().length; if (n < 2) { zaSfx('deny'); return; }
  const st = sc.st; st.team = (clamp(st.team | 0, 0, n - 1) + d + n) % n; st.lead = 0; sc.save(); zaSfx('cycle');
}
async function zaOnlinePaste(sc) {
  try { const t = (await navigator.clipboard.readText()).toUpperCase().replace(/.*JOIN=/, '').replace(/[^A-Z0-9]/g, '').slice(0, 5); if (t) { sc.code = t; sc.padCode = null; sc.typing = !INPUT.usingPad; } }
  catch { if (INPUT.usingPad) { zaToast('The browser would not share the clipboard.'); zaSfx('deny'); } else sc.typing = true; }
}
// a pad's code entry, no window.prompt: ↑ ↓ change the letter (ONLINE.CHARS), ← → move between the cells, A joins, B leaves the cells
// (the code stays). Five letters are always there, so Join is ready at once
OnlineScene.editCode = function () {
  if (!INPUT.usingPad) { this.typing = true; this.padCode = null; return; }
  const C = ONLINE.CHARS; this.typing = false;
  this.code = (this.code.toUpperCase().split('').map(c => C.includes(c) ? c : C[0]).join('') + C[0].repeat(5)).slice(0, 5);
  this.padCode = { i: 0 }; zaSfx('confirm');
};
function zaPadCode(sc) {
  const C = ONLINE.CHARS, p = sc.padCode, d = INPUT.menu, c = sc.code.split('');
  if (d === 'up' || d === 'down') { const k = Math.max(0, C.indexOf(c[p.i])); c[p.i] = C[(k + (d === 'down' ? 1 : C.length - 1)) % C.length]; sc.code = c.join(''); zaSfx('cycle'); }
  if (d === 'left' || d === 'right') { const i = clamp(p.i + (d === 'left' ? -1 : 1), 0, 4); if (i !== p.i) { p.i = i; zaSfx('move'); } else if (INPUT.menuFresh) zaSfx('deny'); }
  if (okHit()) { sc.padCode = null; if (zaC()) joinGame(sc.code); else zaOnlineGo(sc, 'join', () => joinGame(sc.code)); }
  else if (backHit()) { sc.padCode = null; zaSfx('back'); }
}
// the first Online visit with no name yet opens the name entry, filled in with the portrait's name (flow R12.4)
function zaOnlineAskName() {
  if (STORE.get('playerName', '') || STORE.get('nameAsked', false)) return;
  STORE.set('nameAsked', true);
  zaKeyboardOpen({ title: 'Your trainer name', value: (avatarById(profileAvatar()) || {}).name || '', max: 12, allow: /[\w .'-]/,
    done: v => { v = String(v || '').replace(/[^\w .'-]/g, '').trim().slice(0, 12); if (v) { STORE.set('playerName', v); zaToast(`Others see you as ${v}.`, true); } } });
}
function zaOnlineArt(c, aa, ap, lt, T, u) {
  return (ax, ay, aw, ah) => {
    const calm = ZA.calm, bob = calm ? 0 : 2 * u * Math.sin(T * Math.PI * 2 / 3.2) * lt, s = 0.96 + 0.04 * ap, cx = ax + aw / 2, by = ay + ah;
    ctx.save(); ctx.globalAlpha *= aa; ctx.translate(cx, by + (calm ? 0 : (1 - ap) * 40 * u) + bob); ctx.scale(s, s); ctx.translate(-cx, -by);
    for (const p of c.art) {
      const bx = ax + p.x * aw, bY = ay + p.y * ah;
      if (p.glyph) { ctx.beginPath(); ctx.arc(bx, bY, 44 * u, 0, 6.283); ctx.fillStyle = 'rgba(1,22,51,0.6)'; ctx.fill(); ZI.draw(ctx, p.glyph, bx, bY, p.s * u, '#fff', 0.85); continue; }
      const who = p.trainer === 'blue' && profileAvatar() === 'blue' ? 'red' : p.trainer;   // never you against yourself
      const src = p.mon ? null : zaBustSrc(who), im = p.mon ? portrait(p.mon) : src && img(src); if (!im || !im.naturalWidth) continue;
      const bs = p.s * aw;
      if (p.flip) { ctx.save(); ctx.translate(bx + bs, bY); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, bs, bs); ctx.restore(); } else ctx.drawImage(im, bx, bY, bs, bs);
    }
    ctx.restore();
  };
}
function zaOnlineDraw(sc) {
  const F = zaFrame(), u = F.u, X = F.X, Y = F.Y, v = sc.v || (sc.v = {}), V = zaVisit(v), E = V.E, T = V.T, now = V.now, calm = ZA.calm;
  if (v._fn !== ZA.sceneN) { v._fn = ZA.sceneN; v.lit = {}; v.press = null; v.rows = new Map(); v.lx = {}; v.cp = []; v.cc = ''; v.joinT = -1e9; }
  const st = sc.st, teams = savedTeams(); st.team = clamp(st.team | 0, 0, teams.length - 1);
  const team = teams[st.team]; st.lead = clamp(st.lead | 0, 0, team.mons.length - 1);
  const open = zaOpenLobbies(sc), pad = INPUT.usingPad;
  const pop = (d, dur) => calm || V.back ? E(d, dur) : Math.max(V.k, ZA.eBack(ZA.c01((T - d) / dur), 1.2));
  const kd = 1 - Math.exp(-zaDt() / 0.06), lit = (id, on) => (v.lit[id] = calm ? (on ? 1 : 0) : (v.lit[id] || 0) + ((on ? 1 : 0) - (v.lit[id] || 0)) * kd);
  const dip = id => !v.press || v.press.id !== id ? 1 : 1 - 0.03 * Math.sin(Math.PI * ZA.c01((now - v.press.t0) / 120));
  const scaleAt = (k, x, y, w, h) => { if (k !== 1) { ctx.translate(x + w / 2, y + h / 2); ctx.scale(k, k); ctx.translate(-(x + w / 2), -(y + h / 2)); } };
  sc.reg = [];
  bgFill(); ctx.save();
  if (zaExit(v, u)) { ctx.restore(); return; }
  ctx.save(); ctx.globalAlpha *= E(0, 0.2); zaHeader('PLAY ONLINE'); ctx.restore();
  // ---- the two cards: art breaks out of the top, lit by focus, never scaled
  ZA_ONLINE_CARDS.forEach((c, i) => {
    const x = X(96 + i * 384), y = Y(180), w = 360 * u, h = 528 * u, d = i ? 0.11 : 0.04, fa = E(d, 0.32), aa = E(d + 0.06, 0.2), ap = pop(d + 0.06, 0.34);
    const s = zaReg(sc, c.id, x, y, w, h, () => zaOnlineGo(sc, c.id, () => hostGame(c.pub)), { quiet: true, cur: { x: x + w / 2, y: y + 12 * u, dir: 'down', s: 45 } });
    const lt = lit(c.id, s.foc);
    ctx.save(); ctx.globalAlpha *= fa; if (!calm) ctx.translate(0, (1 - fa) * 24 * u); scaleAt(dip(c.id), x, y, w, h);
    zaArtCard(x, y, w, h, { lit: lt, title: c.title, sub: c.sub, art: zaOnlineArt(c, aa, ap, lt, T, u) }, u);
    ctx.restore();
  });
  // ---- Quick join: the news bar, only while a lobby is open
  if (open.length) {
    const l0 = open[0], x = X(1118), y = Y(115), w = 322 * u, h = 41 * u, qa = E(0.12, 0.28);
    zaReg(sc, 'quick', x, y, w, h, () => zaOnlineGo(sc, 'quick', () => { sc.unwatch(); joinGame(l0.code); }), { quiet: true, cur: { x: x - 4 * u, y: y + h / 2, dir: 'right', s: 34 } });
    ctx.save(); ctx.globalAlpha *= qa; if (!calm) ctx.translate((1 - qa) * 40 * u, 0);
    zaRR(x, y, w, h, 4 * u); ctx.fillStyle = ZA.accent; ctx.fill();
    if (v.press && v.press.id === 'quick') { ctx.save(); ctx.globalAlpha *= 0.9 * zaFlashK() * ZA.c01(1 - (now - v.press.t0) / 160); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore(); }
    ctx.beginPath(); ctx.arc(x + 22 * u, y + h / 2, 12 * u, 0, 6.283); ctx.fillStyle = '#fefefe'; ctx.fill(); ZI.draw(ctx, 'ph-fill-play', x + 23 * u, y + h / 2, 13 * u, ZA.ink);
    ctx.fillStyle = 'rgba(6,32,57,0.3)'; ctx.fillRect(x + 44 * u, y + h * 0.22, 1.5 * u, h * 0.56);
    ctx.save(); ctx.font = ZA.fB(18 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = ZA.ink;
    const lab = zaFit(`Join ${l0.name}\u2019s lobby`, 250 * u), lw = ctx.measureText(lab).width; ctx.fillText(lab, x + 56 * u, y + h / 2 + u);
    if (l0.lead && lw < 210 * u) { ctx.font = ZA.fBR(16 * u); ctx.globalAlpha *= 0.65; ctx.fillText(zaFit(' \u00B7 ' + zaPk(l0.lead), x + w - 12 * u - (x + 56 * u + lw)), x + 56 * u + lw, y + h / 2 + u); }
    ctx.restore(); ctx.restore();
  }
  const tx = X(872), tw = 568 * u, tile = (k, y, h) => { const ta = E(0.15 + 0.06 * k, 0.28); ctx.save(); ctx.globalAlpha *= ta; if (!calm) ctx.translate((1 - ta) * 40 * u, 0); zaRR(tx, y, tw, h, 20 * u); ctx.fillStyle = ZA.slab; ctx.fill(); };
  // ---- Your team: the team row (carets step it; Q / E too), the lead strip in fight order (a click sends that Pokémon out first), Edit teams
  tile(0, Y(180), 124 * u);
  { const rx = X(880), ry = Y(188), rw = 552 * u, rh = 48 * u, multi = teams.length > 1;
    const s = zaReg(sc, 'team', rx, ry, rw, rh, () => zaOnlineTeam(sc, 1), { quiet: true });
    const geo = zaRow(rx, ry, rw, rh, { label: 'Your team', value: team.name, cycle: multi ? () => {} : null }, s.foc, u);
    if (geo.l && multi) { hot(geo.l[0], ry, geo.l[1], rh, { click: () => zaOnlineTeam(sc, -1) }); hot(geo.r[0], ry, geo.r[1], rh, { click: () => zaOnlineTeam(sc, 1) }); }
    const ord = [st.lead, ...team.mons.map((_, k) => k).filter(k => k !== st.lead)].slice(0, 6), y = Y(244), sz = 48 * u;
    ord.forEach((mi, k) => {
      const m = team.mons[mi], id = toId(m.species), want = X(900 + k * 58), key = st.team + ':' + mi;
      const lx = v.lx[key] = ZA.fol(v.lx[key], want, 0.07);
      const ss = zaReg(sc, 'lead' + k, want, y, sz, sz, () => { if (st.lead !== mi) { st.lead = mi; sc.save(); zaSfx('cycle'); v.leadT = zaUiNow(); } }, { quiet: true, cur: { x: want + sz / 2, y: y - 2 * u, dir: 'down', s: 24, key: 'lead' + k } });
      const lift = ss.foc ? 3 * u : 0, sp = DEX.species[id], tp = (sp && sp.types && sp.types[0]) || 'Normal';
      zaPastel(lx, y - lift, sz, sz, tp, 8 * u);
      const im = portrait(id); if (im && im.naturalWidth) ctx.drawImage(im, lx + 2 * u, y - lift + 2 * u, sz - 4 * u, sz - 4 * u);
      if (ss.foc || ss.hov) { zaRR(lx, y - lift, sz, sz, 8 * u); ctx.lineWidth = 2 * u; ctx.strokeStyle = ss.foc ? '#fff' : 'rgba(255,255,255,0.55)'; ctx.stroke(); }
      if (!k) { const pk = calm ? 1 : ZA.eBack(ZA.c01((now - (v.leadT ?? -1e9)) / 160)); ctx.save(); ctx.translate(lx - 4 * u, y - 8 * u - lift); ctx.scale(0.6 + 0.4 * pk, 0.6 + 0.4 * pk); zaPennant(0, 0, null, 18 * u, ZA.mint, 'LEAD', { u, fs: 11 * u, track: 1 / 11 }); ctx.restore(); }
    });
    ctx.font = ZA.fB(18 * u); const ew = zaW('Edit teams', ctx.font) + 22 * u, ex = X(1412) - ew, ey = Y(268);
    // Edit teams hands its label to the Teams tab bar as it arrives (premium D4, as the main menu's cards and tiles do)
    const hand = { title: 'MY TEAMS', x: ex + (ew - 22 * u) / 2, y: ey, size: 18 * u };
    const es = zaReg(sc, 'edit', ex - 10 * u, ey - 16 * u, ew + 20 * u, 32 * u, () => zaOnlineGo(sc, 'edit', () => { ZA.handoff = Object.assign({}, hand, { t0: ZA.now() }); setScene(TeamsScene); }), { quiet: true, cur: { x: ex - 4 * u, y: ey, dir: 'right', s: 30 } });
    if (es.foc) { zaRR(ex - 10 * u, ey - 16 * u, ew + 20 * u, 32 * u, 6 * u); ctx.fillStyle = ZA.rowOn; ctx.fill(); }
    const ec = es.foc ? ZA.inkL : '#fff', ea = es.foc || es.hov ? 1 : 0.75;
    ctx.save(); ctx.globalAlpha *= ea; zaTxt('Edit teams', ex, ey + u, 18 * u, ec); ZI.draw(ctx, 'ph-caret-right', ex + ew - 7 * u, ey, 14 * u, ec);
    if (es.hov && !es.foc) ctx.fillRect(ex, ey + 12 * u, ew - 18 * u, 2 * u);
    ctx.restore(); }
  ctx.restore();
  // ---- Join with a code: five cells (typing: the next one white with the ink caret; a pad: ▲ ▼ on the one being dialled), Paste, Join
  tile(1, Y(328), 124 * u);
  { const typing = !!sc.typing, padc = sc.padCode, active = typing || !!padc;
    zaTxt('Join with a code', X(900), Y(354), 22 * u);
    zaTxt(padc ? 'Up and down change a letter' : typing ? 'Type or paste. Enter joins.' : 'Type or paste', X(1412), Y(354), 16 * u, 'rgba(255,255,255,0.65)', 'right', ZA.fBR);
    const cx0 = X(892), cy0 = Y(378), cs = zaReg(sc, 'code', cx0, cy0, 288 * u, 64 * u, () => sc.editCode(), { quiet: true, cur: { x: cx0 - 2 * u, y: cy0 + 32 * u, dir: 'right', s: 36 } });
    if (active) { ctx.save(); ctx.globalAlpha *= 0.9; ctx.translate(X(888), Y(376)); zaRR(0, 0, 296 * u, 68 * u, 8 * u); ctx.fillStyle = zaGrad('ocL' + Math.round(68 * u), () => { const g = ctx.createLinearGradient(0, 0, 0, 68 * u); g.addColorStop(0, ZA.litA); g.addColorStop(1, ZA.litB); return g; }); ctx.fill(); ctx.restore(); }
    else if (cs.foc || cs.hov) { zaRR(X(888), Y(376), 296 * u, 68 * u, 8 * u); ctx.fillStyle = cs.foc ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.10)'; ctx.fill(); }
    for (let i = 0; i < 5; i++) { if ((sc.code[i] || '') !== (v.cc[i] || '')) v.cp[i] = now; }
    if (sc.code.length === 5 && v.cc.length !== 5) v.joinT = now;
    v.cc = sc.code;
    for (let i = 0; i < 5; i++) {
      const x = X(900 + i * 56), y = Y(384), w = 48 * u, h = 52 * u, ch = sc.code[i], cur = active && (padc ? padc.i === i : i === Math.min(4, sc.code.length));
      zaRR(x, y, w, h, 8 * u); ctx.fillStyle = ch || cur ? '#fefefe' : 'rgba(255,255,255,0.10)'; ctx.fill();
      if (ch) {
        const pk = calm ? 1 : ZA.eBack(ZA.c01((now - (v.cp[i] ?? -1e9)) / 140)), s = 1.3 - 0.3 * pk;
        ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.scale(s, s); zaTxt(ch, 0, 2 * u, 30 * u, ZA.ink, 'center', ZA.fD); ctx.restore();
        if (!ONLINE.CHARS.includes(ch)) { ctx.fillStyle = ZA.foe; ctx.fillRect(x + 8 * u, y + h - 7 * u, w - 16 * u, 3 * u); }
      } else if (cur && typing) { ctx.save(); ctx.globalAlpha *= 0.25 + 0.75 * (0.5 + 0.5 * Math.cos(now / 1060 * 2 * Math.PI)); ctx.fillStyle = ZA.ink; ctx.fillRect(x + 10 * u, y + 42 * u, 28 * u, 3 * u); ctx.restore(); }
      if (cur && padc) zaCues(x + w / 2, y - 5 * u, y + h + 5 * u, true, true, u);
    }
    const py = Y(388), bw = 100 * u, bh = 44 * u, px = X(1196), jx = X(1312), ready = sc.code.length === 5;
    const ps = zaReg(sc, 'paste', px, py, bw, bh, () => zaOnlinePaste(sc));
    zaRR(px, py, bw, bh, 8 * u); ctx.fillStyle = ps.foc ? ZA.rowOn : ZA.row; ctx.fill(); if (!ps.foc) zaHovFill(zaHovK(px, py, ps.hov));
    { const c = ps.foc ? ZA.inkL : '#fff', f = ZA.fB(20 * u), tw2 = zaW('Paste', f), x0 = px + bw / 2 - (18 * u + 6 * u + tw2) / 2;
      ZI.draw(ctx, 'ph-clipboard-text', x0 + 9 * u, py + bh / 2, 18 * u, c); zaTxt('Paste', x0 + 24 * u, py + bh / 2 + u, 20 * u, c); }
    const js = zaReg(sc, 'join', jx, py, bw, bh, () => zaOnlineGo(sc, 'join', () => joinGame(sc.code)), { quiet: true, dis: !ready });
    const jp = ready && !calm ? 1 + 0.06 * Math.sin(Math.PI * ZA.c01((now - v.joinT) / 240)) : 1;
    ctx.save(); scaleAt(jp, jx, py, bw, bh);
    zaRR(jx, py, bw, bh, 8 * u); ctx.fillStyle = ready ? ZA.rowOn : ZA.dis; ctx.fill();
    if (ready) { const gl = pad ? 'xbox_a' : 'key_enter', gw = iconW(gl, 22 * u), f = ZA.fB(20 * u), tw2 = zaW('Join', f), x0 = jx + bw / 2 - (gw + 6 * u + tw2) / 2; icon(gl, x0, py + bh / 2, 22 * u, 'left'); zaTxt('Join', x0 + gw + 6 * u, py + bh / 2 + u, 20 * u, ZA.inkL); }
    else zaTxt('Join', jx + bw / 2, py + bh / 2 + u, 20 * u, 'rgba(255,255,255,0.35)', 'center');
    ctx.restore();
    if (js.foc && !ready) sc.focus = 'code'; }
  ctx.restore();
  // ---- Open lobbies: connecting (skeleton rows), none (the cropped globe and a Host button), unreachable, or up to three rows
  tile(2, Y(476), 232 * u);
  { const status = sc.lstatus || '', connecting = /^Connecting/i.test(status), unreach = !connecting && !!status, ly = Y(476), lh = 232 * u;
    zaTxt('Open lobbies', X(900), Y(500), 22 * u);
    if (!connecting && !unreach && open.length) { const tw2 = zaW('Open lobbies', ZA.fB(22 * u)); zaPennant(X(900) + tw2 + 14 * u, Y(491), null, 18 * u, ZA.mint, `${open.length} OPEN`, { u, fs: 11 * u, track: 1 / 11 }); }
    if (connecting) {
      for (let k = 0; k < 3; k++) zaSkel(X(880), Y(524 + k * 60), 552 * u, 52 * u, u, k * 0.12);
      zaTxt('Connecting to the lobby list\u2026', X(900), Y(550), 16 * u, 'rgba(255,255,255,0.7)', 'left', ZA.fBR);
    } else if (unreach || !open.length) {
      ctx.save(); zaRR(tx, ly, tw, lh, 20 * u); ctx.clip(); const gs = 232 * u; ZI.draw(ctx, unreach ? 'ph-fill-wifi-slash' : 'ph-fill-globe-hemisphere-west', tx + tw - 0.42 * gs, ly + 0.58 * gs, gs, '#fff', 0.22); ctx.restore();
      zaTxt(unreach ? 'Lobby list unreachable' : 'No open lobbies right now', X(900), Y(568), 24 * u);
      zaWrap(unreach ? 'Codes still work. Ask your friend for theirs.' : 'Host a public lobby and it shows up here for everyone.', X(900), Y(600), 330 * u, ZA.fBR(17 * u), 22 * u, 2, 'rgba(255,255,255,0.7)');
      if (!unreach) {
        const bx = X(900), by = Y(640), bw = 236 * u, bh = 40 * u, hs = zaReg(sc, 'host2', bx, by, bw, bh, () => zaOnlineGo(sc, 'host2', () => hostGame(true)), { quiet: true });
        zaRR(bx, by, bw, bh, 8 * u); ctx.fillStyle = hs.foc ? ZA.rowOn : ZA.row; ctx.fill(); if (!hs.foc) zaHovFill(zaHovK(bx, by, hs.hov));
        const c = hs.foc ? ZA.inkL : '#fff'; ZI.draw(ctx, 'ph-plus', bx + 24 * u, by + bh / 2, 16 * u, c); zaTxt('Host a public lobby', bx + 42 * u, by + bh / 2 + u, 18 * u, c);
      }
    } else {
      sc.lOff = clamp(sc.lOff | 0, 0, Math.max(0, open.length - 3));
      const lw = d => { if (zaUiNow() - (v.whT || 0) < 90) return; v.whT = zaUiNow(); sc.lOff = clamp(sc.lOff + Math.sign(d), 0, Math.max(0, open.length - 3)); };
      open.slice(sc.lOff, sc.lOff + 3).forEach((l, k) => {
        const x = X(880), y = Y(524 + k * 60), w = 552 * u, h = 52 * u;
        let r = v.rows.get(l.code); if (!r) v.rows.set(l.code, r = { born: T < 0.5 ? -1e9 : now });   // rows there as the screen opens don't play the arrival
        const ar = calm ? 1 : ZA.ease((now - r.born) / 220), s = zaReg(sc, 'lob' + l.code, x, y, w, h, () => zaOnlineGo(sc, 'lob' + l.code, () => { sc.unwatch(); joinGame(l.code); }), { quiet: true, wheel: lw });
        ctx.save(); ctx.globalAlpha *= ar; if (!calm) ctx.translate((1 - ar) * 24 * u, 0);
        if (s.foc) { zaSlabPath(x, y, w, h, u); ctx.fillStyle = ZA.rowOn; ctx.fill(); } else { zaRR(x, y, w, h, 8 * u); ctx.fillStyle = ZA.row; ctx.fill(); zaHovFill(zaHovK(x, y, s.hov)); }
        const mb = 1 - (now - r.born) / 600; if (mb > 0) { ctx.save(); ctx.globalAlpha *= mb; zaRR(x, y, 4 * u, h, 2 * u); ctx.fillStyle = ZA.mint; ctx.fill(); ctx.restore(); }
        const W = s.foc, ink = W ? ZA.inkL : '#fff';
        zaRR(x + 8 * u, y + 6 * u, 40 * u, 40 * u, 8 * u); ctx.fillStyle = W ? ZA.sqW : ZA.slabD; ctx.fill();
        ctx.save(); zaRR(x + 8 * u, y + 6 * u, 40 * u, 40 * u, 8 * u); ctx.clip(); drawAvatar(l.av, x + 8 * u, y + 6 * u, 40 * u); ctx.restore();
        zaTxt(l.name, X(940), y + h / 2 + u, 22 * u, ink, 'left', ZA.fB, 154 * u);   // ends 12u clear of the lead's portrait (x 1106)
        if (l.lid) { const im = portrait(l.lid); if (im && im.naturalWidth) ctx.drawImage(im, X(1124) - 18 * u, y + 8 * u, 36 * u, 36 * u); }
        if (l.lead) { ctx.save(); ctx.globalAlpha *= 0.75; zaTxt(l.lead, X(1146), y + h / 2 + u, 16 * u, ink, 'left', ZA.fBR, 110 * u); ctx.restore(); }
        for (let j = 0; j < l.n; j++) zaMiniBall(X(1268) + j * 12 * u, y + h / 2, 4.5 * u);
        if (s.foc || s.hov) { const gl = pad ? 'xbox_a' : 'key_enter', f = ZA.fB(18 * u), jw = zaW('Join', f); zaTxt('Join', X(1424), y + h / 2 + u, 18 * u, ink, 'right'); icon(gl, X(1424) - jw - 6 * u - iconW(gl, 22 * u), y + h / 2, 22 * u, 'left'); }
        else { ctx.save(); ctx.font = ZA.fD(14 * u); ctx.letterSpacing = 2 * u + 'px'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillText(l.code, X(1424), y + h / 2 + u); ctx.restore(); ctx.letterSpacing = '0px'; }
        ctx.restore();
      });
      if (open.length > 3) zaCues(X(1156), Y(520), Y(700), sc.lOff > 0, sc.lOff + 3 < open.length, u);
    } }
  ctx.restore();
  // a focus whose widget went away (a lobby closed, Join emptied) moves to its neighbour
  if (!sc.reg.some(w => w.id === sc.focus && !w.dis)) sc.focus = sc.focus === 'join' ? 'code' : /^(lob|quick|host2)/.test(sc.focus || '') ? (sc.reg.find(w => /^(lob|host2)/.test(w.id)) || { id: 'code' }).id : 'hostpub';
  // ---- the description (or the message line), Back, the prompts, the cursor
  const fo = sc.focus || '', lob = /^lob(.+)$/.exec(fo), ll = lob && open.find(l => l.code === lob[1]), lk = /^lead(\d)$/.exec(fo);
  const leadMon = lk ? team.mons[[st.lead, ...team.mons.map((_, k) => k).filter(k => k !== st.lead)][+lk[1]]] : null;
  const ds = fo === 'hostpub' ? 'Host a lobby that anyone can join from their list.' + (zaYouName() ? '' : ' Set your name in Profile first: others see it.')
    : fo === 'hostpriv' ? 'Host a match that only friends with your code can join.'
      : fo === 'team' ? 'Pick the team you bring. Click a Pok\u00E9mon to send it out first.'
        : leadMon ? `${(DEX.species[toId(leadMon.species)] || {}).name || leadMon.species} goes out first.`
          : fo === 'code' || fo === 'paste' ? ([...sc.code].some(c => !ONLINE.CHARS.includes(c)) ? 'Codes never use I, L, O, 0 or 1.' : 'Type or paste a friend\u2019s 5-character code.')
            : fo === 'join' ? 'Join the lobby with this code.'
              : ll ? `Join ${ll.name}\u2019s lobby: ${ll.n} Pok\u00E9mon${ll.lead ? `, leads with ${ll.lead}` : ''}.`
                : fo === 'quick' ? 'Join the newest open lobby.' : fo === 'edit' ? 'Open the team builder.' : fo === 'host2' ? 'Host a lobby that anyone can join from their list.' : '';
  if (sc.msg) zaMsgLine(zaPk(sc.msg), X(768), Y(754), u, E(0.1, 0.1));
  else zaDesc(ds, X(768), Y(754), X(96), X(1440), u, E(0.3, 0.2), E(0.3, 0.26));
  ZA.descNow = '';
  ctx.save(); ctx.globalAlpha *= E(0.32, 0.22);
  // while typing, Esc stops the typing: Back says so (one Esc on screen, §4.1)
  if (sc.typing || sc.padCode) backButton(() => { sc.typing = false; sc.padCode = null; zaSfx('back'); }, { label: sc.typing ? 'Stop typing' : 'Done' });
  else backButton(() => zaMenuGo(v, () => setScene(MenuScene), 1));
  const Ed = zaEdges();
  zaPrompts(sc.padCode ? [[['xbox_dpad'], 'Letter'], [['xbox_a'], 'Join']]
    : sc.typing ? [[['key_enter'], 'Join']]
      : teams.length > 1 ? [[pad ? ['xbox_lb', 'xbox_rb'] : ['key_q', 'key_e'], 'Team', () => zaOnlineTeam(sc, 1)]] : [], zaSlotR(Ed), Ed.B - 34 * u, u);
  ctx.restore();
  zaNavCursor(sc, E(0.38, 0.18));
  ctx.restore();
}
// the scene's own pieces around online.js's: enter (the focus, the arena pick, the name ask), keys (the code survives Esc and Backspace:
// while typing they only edit or stop the typing, and that press can't also reach Back), update (the exit, the message line, a pad's code,
// Q / E, the lobby list's scroll, then uiNav), draw
{ const e0 = OnlineScene.enter, k0 = OnlineScene.onKey, u0 = OnlineScene.update, d0 = OnlineScene.draw;
  OnlineScene.enter = function () {
    const back = ZA.visitDir > 0, f = this.focus;
    e0.call(this);
    this.padCode = null; this._nameAsk = false; this._msgT = 0; this.focus = back && f ? f : 'hostpub';
    const sv = STORE.get('online', null), a = sv && Number.isInteger(sv.arena) ? sv.arena : this.st.arena;
    this.st.arena = Number.isInteger(a) && typeof ARENAS !== 'undefined' ? clamp(a, -1, ARENAS.length - 1) : -1;
  };
  OnlineScene.onKey = function (e) { const was = this.typing; k0.call(this, e); if (was && (e.key === 'Escape' || e.key === 'Backspace')) this._eat = true; };
  OnlineScene.update = function (dt) {
    if (this._eat) { this._eat = false; INPUT.prev.BACKK = INPUT.cur.BACKK; }   // the press that stopped the typing is spent
    if (this.padCode) return zaPadCode(this);
    if (zaC()) return u0.call(this, dt);
    const v = this.v || (this.v = {}); if (v.leave) return;
    if (this.msg) { if (!this._msgT) this._msgT = zaUiNow(); else if (zaUiNow() - this._msgT > 6000 || ZA.lastIn > this._msgT + 150) { this.msg = ''; this._msgT = 0; } } else this._msgT = 0;
    if (this.typing) return u0.call(this, dt);
    if (!this._nameAsk && v._born != null && v._n === ZA.sceneN && zaUiNow() - v._born > 450) { this._nameAsk = true; zaOnlineAskName(); }
    if (INPUT.hit('TABL') || INPUT.hit('TABR')) zaOnlineTeam(this, INPUT.hit('TABL') ? -1 : 1);
    const m = /^lob(.+)$/.exec(this.focus || ''), d = INPUT.menu;   // the lobby list scrolls under a pad's focus
    if (m && (d === 'up' || d === 'down')) {
      const open = zaOpenLobbies(this), i = open.findIndex(l => l.code === m[1]), j = i + (d === 'down' ? 1 : -1);
      if (i >= 0 && j >= 0 && j < open.length && (j < this.lOff || j >= this.lOff + 3)) { this.lOff = clamp(d === 'down' ? j - 2 : j, 0, Math.max(0, open.length - 3)); this.focus = 'lob' + open[j].code; zaSfx('move'); INPUT.menu = ''; }
    }
    if (backHit()) return zaMenuGo(v, () => setScene(MenuScene), 1);
    uiNav(this);
  };
  OnlineScene.draw = function () { if (zaC()) return d0.call(this); zaOnlineDraw(this); };
}
// R12.2: the host's arena pick (the Wait screen's Arena row, OnlineScene.st.arena: -1 Random) is read by NET's copy of hostStart
// (section NET + DATA, before SEAMS)

// ---- M.P4 Wait and Status (visual-menus §3e; VISUAL-PLAN §4.2): the code card (the cells pop in one by one; Copy flashes mint and reads
// "Copied"; the Arena row) beside the matchup (your bust, VS, the radar ping on the empty side); Status as one card with your bust in the
// ping. Back reads "Close lobby" / "Cancel". Phones keep the layouts above
{ const W0 = WaitScene;
  WaitScene = function (code, isPublic) {
    const sc = W0(code, isPublic), dC = sc.draw, uC = sc.update;
    sc.zaFramed = true; sc.v = {}; sc.focus = 'copy';
    sc.update = function () {
      if (zaC()) return uC.call(sc);
      if (sc.v.leave) return;
      if (backHit()) { zaMenuGo(sc.v, () => netLeave(), 1); return; }
      if (sc.focus === 'arena' && (INPUT.menu === 'left' || INPUT.menu === 'right')) { zaWaitArena(INPUT.menu === 'left' ? -1 : 1); INPUT.menu = ''; }
      uiNav(sc);
    };
    sc.draw = function () { if (zaC()) return dC.call(sc); zaWaitDraw(sc, code, isPublic); };
    return sc;
  };
}
function zaWaitArena(d) {
  const st = OnlineScene.st, n = ARENAS.length, a = Number.isInteger(st.arena) ? st.arena : -1;
  st.arena = ((a + 1 + d + n + 1) % (n + 1)) - 1; OnlineScene.save(); zaSfx('cycle');
}
function zaWaitDraw(sc, code, isPublic) {
  const F = zaFrame(), u = F.u, X = F.X, Y = F.Y, v = sc.v, V = zaVisit(v), E = V.E, T = V.T, now = V.now, calm = ZA.calm, m = me();
  sc.reg = [];
  bgFill(); ctx.save();
  if (zaExit(v, u)) { ctx.restore(); return; }
  ctx.save(); ctx.globalAlpha *= E(0, 0.2); zaHeader('LOBBY OPEN'); ctx.restore();
  // ---- the code card
  const ca = E(0.04, 0.32);
  ctx.save(); ctx.globalAlpha *= ca; if (!calm) ctx.translate(0, (1 - ca) * 24 * u);
  zaRR(X(96), Y(120), 664 * u, 440 * u, 20 * u); ctx.fillStyle = ZA.slab; ctx.fill();
  const pw = zaPennant(X(92), Y(144), null, 24 * u, ZA.mint, isPublic ? 'PUBLIC' : 'PRIVATE', { u, fs: 12 * u, track: 0.1 });
  zaTxt('Share this code', X(92) + pw + 14 * u, Y(156) + u, 24 * u);
  for (let i = 0; i < 5; i++) {
    const x = X(152 + i * 112), y = Y(220), w = 96 * u, h = 120 * u, d = 0.1 + 0.06 * i, p = calm || V.back ? E(d, 0.18) : Math.max(V.k, ZA.eBack(ZA.c01((T - d) / 0.18), 1.3)); if (p <= 0) continue;
    const s = 0.8 + 0.2 * p; ctx.save(); ctx.globalAlpha *= ZA.c01(p * 2); ctx.translate(x + w / 2, y + h / 2); ctx.scale(s, s); ctx.translate(-(x + w / 2), -(y + h / 2));
    zaRR(x, y, w, h, 14 * u); ctx.fillStyle = '#fefefe'; ctx.fill(); zaTxt(code[i] || '', x + w / 2, y + h / 2 + 4 * u, 72 * u, ZA.ink, 'center', ZA.fD);
    ctx.restore();
  }
  const copy = (t, what) => { try { navigator.clipboard.writeText(t); sc.copied = zaUiNow(); sc.what = what; zaSfx('confirm'); } catch { zaToast('The browser would not copy it.'); zaSfx('deny'); } };
  [['copy', 152, 'ph-copy', 'Copy code', () => copy(code, 'code'), 'code'], ['link', 436, 'ph-link', 'Copy invite link', () => copy(joinLink(code), 'link'), 'link']].forEach(([id, bx, g, lab, fn, what]) => {
    const x = X(bx), y = Y(380), w = 260 * u, h = 52 * u, s = zaReg(sc, id, x, y, w, h, fn, { quiet: true }), age = zaUiNow() - (sc.what === what ? sc.copied || -1e9 : -1e9), done = age < 1500;
    zaRR(x, y, w, h, 8 * u); ctx.fillStyle = s.foc ? ZA.rowOn : ZA.row; ctx.fill(); if (!s.foc) zaHovFill(zaHovK(x, y, s.hov));
    if (age < 400) { ctx.save(); ctx.globalAlpha *= 0.6 * (1 - age / 400); zaRR(x, y, w, h, 8 * u); ctx.fillStyle = ZA.mint; ctx.fill(); ctx.restore(); }
    const c = s.foc ? ZA.inkL : '#fff', t = done ? 'Copied' : lab, f = ZA.fB(20 * u), tw = zaW(t, f), x0 = x + w / 2 - (20 * u + 8 * u + tw) / 2;
    ZI.draw(ctx, done ? 'ph-check' : g, x0 + 10 * u, y + h / 2, 20 * u, c); zaTxt(t, x0 + 28 * u, y + h / 2 + u, 20 * u, c);
  });
  { const a = OnlineScene.st.arena, name = Number.isInteger(a) && a >= 0 && ARENAS[a] ? ARENAS[a].name : 'Random', x = X(120), y = Y(468), w = 616 * u, h = 56 * u;
    const s = zaReg(sc, 'arena', x, y, w, h, () => zaWaitArena(1), { quiet: true });
    const geo = zaRow(x, y, w, h, { label: 'Arena', value: name, cycle: () => {} }, s.foc, u);
    if (geo.l) { hot(geo.l[0], y, geo.l[1], h, { click: () => zaWaitArena(-1) }); hot(geo.r[0], y, geo.r[1], h, { click: () => zaWaitArena(1) }); } }
  ctx.restore();
  // ---- the matchup: you, VS, the empty side pinging
  const ma = E(0.1, 0.32), mx = X(800), my = Y(120), mw = 640 * u, mh = 440 * u;
  ctx.save(); ctx.globalAlpha *= ma; if (!calm) ctx.translate(0, (1 - ma) * 24 * u);
  zaRR(mx, my, mw, mh, 20 * u); ctx.fillStyle = ZA.slab; ctx.fill();
  // the two sides stand on the card's footer (za_tm's darker band, 448-560), which holds your name and team and the empty side's line
  ctx.save(); zaRR(mx, my, mw, mh, 20 * u); ctx.clip();
  ctx.fillStyle = 'rgba(1,14,34,0.42)'; ctx.fillRect(mx, Y(448), mw, Y(560) - Y(448));
  if (!zaBust(zaBustSrc(profileAvatar()), X(960), Y(448), 300 * u, 'r')) zaBustBlank(X(960), Y(448), 250 * u);
  zaBustBlank(X(1280), Y(448), 250 * u);
  zaPing(X(1280), Y(448) - 250 * u * 0.62, u);
  ctx.restore();
  ctx.fillStyle = ZA.hair; ctx.fillRect(X(1084), Y(300) - u, 18 * u, 2 * u); ctx.fillRect(X(1138), Y(300) - u, 18 * u, 2 * u);
  ctx.save(); ctx.font = ZA.fD(16 * u); ctx.letterSpacing = 3 * u + 'px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText('VS', X(1120) + 1.5 * u, Y(300) + u); ctx.restore(); ctx.letterSpacing = '0px';
  zaTxt(zaYouName() || 'You', X(960), Y(474), 22 * u, '#fff', 'center', ZA.fB, 300 * u);
  const tn = Math.min(6, m.team.length), tw = tn * 40 * u + (tn - 1) * 6 * u;
  m.team.slice(0, 6).forEach((t, k) => { const id = toId(t.species), x = X(960) - tw / 2 + k * 46 * u, y = Y(496), sp = DEX.species[id]; zaPastel(x, y, 40 * u, 40 * u, (sp && sp.types && sp.types[0]) || 'Normal', 6 * u); const im = portrait(id); if (im && im.naturalWidth) ctx.drawImage(im, x + 2 * u, y + 2 * u, 36 * u, 36 * u); });
  zaTxt('Waiting for an opponent', X(1280), Y(486), 22 * u, '#fff', 'center');
  zaTxt(isPublic ? 'Anyone in the lobby list can join.' : 'Only someone with your code can join.', X(1280), Y(520), 16 * u, 'rgba(255,255,255,0.7)', 'center', ZA.fBR);
  ctx.restore();
  // ---- the description, Back, the cursor
  const ds = sc.focus === 'copy' ? 'Copy the code to send it to a friend.' : sc.focus === 'link' ? 'Copy a link that opens this lobby straight away.'
    : sc.focus === 'arena' ? 'Where the match takes place. Random picks one as it starts.' : 'Friends can open the invite link, or type the code under Join with a code.';
  zaDesc(ds, X(768), Y(754), X(96), X(1440), u, E(0.3, 0.2), E(0.3, 0.26)); ZA.descNow = '';
  ctx.save(); ctx.globalAlpha *= E(0.32, 0.22); backButton(() => zaMenuGo(v, () => netLeave(), 1), { label: 'Close lobby' }); ctx.restore();
  zaNavCursor(sc, E(0.38, 0.18));
  ctx.restore();
}
{ const S0 = StatusScene;
  StatusScene = function (title, sub, cancel, showMe) {
    const sc = S0(title, sub, cancel, showMe), dC = sc.draw, uC = sc.update;
    sc.zaFramed = true; sc.v = {};
    const stop = () => { if (sc.v.leave) return; sc.cancelled = true; zaMenuGo(sc.v, cancel, 1); };   // cancelled at once: the host's async open checks it
    sc.update = function () { if (zaC()) return uC.call(sc); if (sc.v.leave) return; if (backHit()) stop(); };
    sc.draw = function () {
      if (zaC()) return dC.call(sc);
      const F = zaFrame(), u = F.u, X = F.X, Y = F.Y, V = zaVisit(sc.v), E = V.E;
      sc.reg = [];
      bgFill(); ctx.save();
      if (zaExit(sc.v, u)) { ctx.restore(); return; }
      ctx.save(); ctx.globalAlpha *= E(0, 0.2); zaHeader('PLAY ONLINE'); ctx.restore();
      const ca = E(0.04, 0.3); ctx.save(); ctx.globalAlpha *= ca; if (!ZA.calm) ctx.translate(0, (1 - ca) * 16 * u);
      zaRR(X(488), Y(250), 560 * u, 300 * u, 20 * u); ctx.fillStyle = ZA.slab; ctx.fill();
      // your bust in a round studio medallion, the radar ping around it (a ring alone when there is no bust)
      zaPing(X(768), Y(352), u);
      if (showMe) {
        const r = 66 * u, cx = X(768), cy = Y(352);
        ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.clip(); zaStudio(cx - r, cy - r, 2 * r, 2 * r, 0);
        if (!zaBust(zaBustSrc(profileAvatar()), cx, cy + r + 6 * u, 150 * u, 'r')) zaBustBlank(cx, cy + r, 110 * u);
        ctx.restore();
      } else spinner(X(768), Y(352), 22 * u);
      ctx.save(); ctx.font = ZA.fD(30 * u); ctx.letterSpacing = 1.2 * u + 'px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(zaFit(String(title).toUpperCase(), 520 * u), X(768) + 0.6 * u, Y(450)); ctx.restore(); ctx.letterSpacing = '0px';
      if (sub) zaTxt(sub.replace(/\.\.\.$/, '\u2026'), X(768), Y(492), 18 * u, 'rgba(255,255,255,0.7)', 'center', ZA.fBR, 520 * u);
      ctx.restore();
      ctx.save(); ctx.globalAlpha *= E(0.2, 0.2); backButton(stop, { label: 'Cancel' }); ctx.restore();
      ctx.restore();
    };
    return sc;
  };
}
// the host's wait over the fight (prebattle §4d.7; VISUAL-PLAN §5 O7): the shutter shut, "Waiting for <name>" with a ring beside it and
// the guest's load as a coral hairline under it. When the guest is ready the intro opens the same bands. Desktop and phones alike
onlineOverlay = function () {
  if (NET.role !== 'host' || NET.guestReady) return;
  const C = zaC(), u = C ? Math.max(0.62, zaFrame().u) : zaFrame().u, cy = VH / 2, s = `Waiting for ${zaPk(NET.guestName || 'your opponent')}`;
  zaShutter(VH / 2 + 1, '', '', 0);
  ctx.save(); ctx.font = ZA.fB(24 * u); ctx.letterSpacing = '0px'; const tw = ctx.measureText(s).width; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillText(s, VW / 2, cy + u); ctx.restore();
  spinner(VW / 2 - tw / 2 - 26 * u, cy, 9 * u);
  const hw = 240 * u, hx = VW / 2 - hw / 2, hy = cy + 30 * u;
  ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(hx, hy - u, hw, 2 * u);
  ctx.fillStyle = ZA.foe; ctx.fillRect(hx, hy - 1.5 * u, hw * clamp(NET.peerLoad || 0, 0, 1), 3 * u);
  backButton(() => netLeave(''), { label: 'Leave', top: C });
};

// ---- M.P4 the on-screen keyboard (visual-menus §4d.5; PLAN UI-16 item 9; flow R15): text entry with a pad, never window.prompt.
//   zaKeyboardOpen({ title, value, max, allow, done(text), cancel() })   (onDone / onCancel work too)
// Opens over the current screen (a scrim; that screen keeps drawing under it but takes no input) and returns true; false while one is
// already open. A 10 × 4 grid (A-J, K-T, U-Z . ' - _, 1-0) over Shift, Space, Delete and Done. A types, X deletes, Y a space, Menu (≡)
// finishes, B cancels; the D-pad or the stick moves. Letters capitalise themselves at the start and after a space (Shift overrides for one
// letter). A keyboard types straight in (Enter finishes, Esc cancels) and the mouse clicks keys. allow: a RegExp a character must pass.
// done gets the text as typed (the caller trims and checks it); cancel gets nothing
const ZA_KB_ROWS = ['ABCDEFGHIJ', 'KLMNOPQRST', "UVWXYZ.'-_", '1234567890'];
const ZA_KB_WIDE = [['shift', 'Shift', 'ph-arrow-fat-up', 118], ['space', 'Space', null, 232], ['del', 'Delete', 'ph-backspace', 118], ['ok', 'Done', 'ph-check', 118]];
let ZKB = null;
function zaKeyboardOpen(o = {}) {
  if (ZKB && ZA.sceneN !== ZKB.n) zaKbClose(ZKB);   // left open by a screen change: it has no answer
  const sc = typeof SCENE !== 'undefined' ? SCENE : null; if (ZKB || !sc) return false;
  const own = k => Object.prototype.hasOwnProperty.call(sc, k);
  const kb = ZKB = { sc, n: ZA.sceneN, title: String(o.title || 'Name'), max: o.max || 12, allow: o.allow || null, done: o.done || o.onDone || null, cancel: o.cancel || o.onCancel || null,
    r: 0, c: 0, shift: null, t0: zaUiNow(), leave: null, q: [], popT: -1e9, ou: own('update'), od: own('draw'), u0: sc.update, d0: sc.draw };
  kb.v = String(o.value ?? '').slice(0, kb.max);
  // a keyboard types straight in: printable keys, Backspace, Enter and Esc are the keyboard's, and never reach the screen under it
  kb.key = e => {
    if (ZKB !== kb) return; if (ZA.sceneN !== kb.n) { zaKbClose(kb); return; }
    if (kb.leave || e.ctrlKey || e.metaKey || e.altKey) return;
    const a = e.key === 'Enter' ? 'enter' : e.key === 'Escape' ? 'esc' : e.key === 'Backspace' ? 'del' : e.key.length === 1 ? e.key : null; if (a === null) return;
    kb.q.push(a); INPUT.usingPad = false; e.preventDefault(); e.stopImmediatePropagation();
  };
  addEventListener('keydown', kb.key, true);
  // the screen under keeps drawing (its update waits) until the keyboard closes or the screen changes (then it closes with no answer)
  sc.update = function (dt) { if (ZA.sceneN !== kb.n) { zaKbClose(kb); return this.update(dt); } zaKbUpdate(kb); };
  sc.draw = function () {
    if (ZA.sceneN !== kb.n) { zaKbClose(kb); return this.draw(); }
    const zc = zaCursor; zaCursor = () => {};   // one lime cursor on screen: the keyboard's, not the dimmed one under it
    try { kb.d0.call(this); } finally { zaCursor = zc; }
    zaKbDraw(kb);
  };
  zaSfx('confirm');
  return true;
}
function zaKbClose(kb) {
  if (ZKB === kb) ZKB = null;
  removeEventListener('keydown', kb.key, true);
  if (kb.ou) kb.sc.update = kb.u0; else delete kb.sc.update;
  if (kb.od) kb.sc.draw = kb.d0; else delete kb.sc.draw;
}
const zaKbCaps = kb => kb.shift != null ? kb.shift : (!kb.v || kb.v.endsWith(' '));
function zaKbType(kb, ch, raw) {
  if (!raw && /[a-z]/i.test(ch)) ch = zaKbCaps(kb) ? ch.toUpperCase() : ch.toLowerCase();
  if ((kb.allow && !kb.allow.test(ch)) || (ch === ' ' && (!kb.v || kb.v.endsWith(' '))) || kb.v.length >= kb.max) { zaSfx('deny'); return; }
  kb.v += ch; kb.popT = zaUiNow(); if (/[a-z]/i.test(ch)) kb.shift = null; zaSfx('cycle');
}
function zaKbDel(kb) { if (!kb.v) { zaSfx('deny'); return; } kb.v = kb.v.slice(0, -1); zaSfx('move'); }
function zaKbEnd(kb, ok) { if (kb.leave) return; kb.leave = { t0: zaUiNow(), ok }; zaSfx(ok ? 'confirm' : 'back'); }
function zaKbPress(kb) {
  if (kb.r < 4) return zaKbType(kb, ZA_KB_ROWS[kb.r][kb.c]);
  const k = ZA_KB_WIDE[kb.c][0];
  if (k === 'shift') { kb.shift = !zaKbCaps(kb); zaSfx('cycle'); } else if (k === 'space') zaKbType(kb, ' '); else if (k === 'del') zaKbDel(kb); else zaKbEnd(kb, true);
}
function zaKbUpdate(kb) {
  if (kb.leave) return;
  for (const a of kb.q.splice(0)) {
    if (a === 'enter') return zaKbEnd(kb, true);
    if (a === 'esc') return zaKbEnd(kb, false);
    if (a === 'del') zaKbDel(kb); else zaKbType(kb, a, true);
  }
  const d = INPUT.menu;
  if (d === 'left' || d === 'right') { const s = d === 'left' ? -1 : 1; kb.c = kb.r < 4 ? (kb.c + s + 10) % 10 : (kb.c + s + 4) % 4; zaSfx('move'); }
  else if (d === 'up' || d === 'down') {
    const r = (kb.r + (d === 'up' ? -1 : 1) + 5) % 5;
    if (kb.r < 4 && r === 4) kb.c = kb.c <= 1 ? 0 : kb.c <= 5 ? 1 : kb.c <= 7 ? 2 : 3; else if (kb.r === 4 && r < 4) kb.c = [0, 3, 6, 9][kb.c];
    kb.r = r; zaSfx('move');
  }
  if (INPUT.hit('A')) zaKbPress(kb);
  if (INPUT.hit('X')) zaKbDel(kb);
  if (INPUT.hit('Y')) zaKbType(kb, ' ');
  if (INPUT.usingPad && INPUT.hit('START')) return zaKbEnd(kb, true);
  if (INPUT.hit('B') || MOUSE.hitR) zaKbEnd(kb, false);
}
function zaKbDraw(kb) {
  HOT.length = 0;   // the screen under takes no pointer
  const F = zaFrame(), u = F.u, X = F.X, Y = F.Y, now = zaUiNow(), pad = INPUT.usingPad;
  const e = ZA.calm ? ZA.c01((now - kb.t0) / 120) : ZA.ease((now - kb.t0) / 200); let a = e;
  if (kb.leave) {
    const L = ZA.c01((now - kb.leave.t0) / 140);
    if (L >= 1) { zaKbClose(kb); const f = kb.leave.ok ? kb.done : kb.cancel; try { if (f) f(kb.leave.ok ? kb.v : undefined); } catch (err) { console.error('[UI] keyboard', err); } return; }
    a *= 1 - L;
  }
  ctx.save(); ctx.globalAlpha *= a;
  ctx.fillStyle = ZA.scrim(0.74); ctx.fillRect(0, 0, VW, VH);
  hot(0, 0, VW, VH, {});
  if (!ZA.calm) ctx.translate(0, (1 - e) * 24 * u);
  zaRR(X(420), Y(212), 696 * u, 512 * u, 20 * u); ctx.fillStyle = 'rgba(4,24,56,0.96)'; ctx.fill();   // near-opaque: the busy screen under it must not show through
  ctx.save(); ctx.font = ZA.fD(18 * u); ctx.letterSpacing = 2.7 * u + 'px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillText(zaPk(kb.title).toUpperCase(), X(466), Y(244)); ctx.restore(); ctx.letterSpacing = '0px';
  // the field: the text, the caret, the count
  { const x = X(466), y = Y(266), w = 604 * u, h = 56 * u;
    zaRR(x, y, w, h, 8 * u); ctx.fillStyle = '#fefefe'; ctx.fill();
    ctx.save(); ctx.font = ZA.fB(30 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const t = zaFit(kb.v, w - 120 * u), tw = ctx.measureText(t).width;
    if (kb.v) { ctx.fillStyle = ZA.inkL; ctx.fillText(t, x + 16 * u, y + h / 2 + u); }
    else { ctx.font = ZA.fBR(20 * u); ctx.fillStyle = 'rgba(46,45,50,0.45)'; ctx.fillText(pad ? 'Pick letters below' : 'Type, or pick letters below', x + 22 * u, y + h / 2 + u); }
    ctx.globalAlpha *= 0.25 + 0.75 * (0.5 + 0.5 * Math.cos(now / 1060 * 2 * Math.PI)); ctx.fillStyle = ZA.inkL; ctx.fillRect(x + 18 * u + (kb.v ? tw : 0), y + h / 2 - 15 * u, 3 * u, 30 * u);
    ctx.restore();
    zaTxt(`${kb.v.length} / ${kb.max}`, x + w - 14 * u, y + h / 2 + u, 15 * u, 'rgba(6,32,57,0.6)', 'right'); }
  // the keys (the builder's states: idle 10%, hover 18%, focused white with the lime cursor over it; Done the one accent)
  const caps = zaKbCaps(kb); let cur = null;
  const key = (r, c, x, y, w, h, label, glyph, kind) => {
    const foc = kb.r === r && kb.c === c, hov = !pad && overRect(x, y, w, h), acc = kind === 'ok', lit = kind === 'shift' && kb.shift === true;
    zaRR(x, y, w, h, 8 * u); ctx.fillStyle = acc ? ZA.accent : foc ? ZA.rowOn : lit ? ZA.mint : ZA.row; ctx.fill(); if (!acc && !foc && !lit) zaHovFill(zaHovK(x, y, hov));
    const ink = acc || foc || lit ? ZA.ink : '#fff';
    if (glyph && label) { const f = ZA.fB(18 * u), tw = zaW(label, f), x0 = x + w / 2 - (18 * u + 6 * u + tw) / 2; ZI.draw(ctx, glyph, x0 + 9 * u, y + h / 2, 18 * u, ink); zaTxt(label, x0 + 24 * u, y + h / 2 + u, 18 * u, ink); }
    else zaTxt(label, x + w / 2, y + h / 2 + u, (label.length > 1 ? 18 : 24) * u, ink, 'center');
    hot(x, y, w, h, { hover: () => { if (!zaTouch()) { kb.r = r; kb.c = c; } }, click: () => { kb.r = r; kb.c = c; zaKbPress(kb); } });
    if (foc) cur = { x: x + w / 2, y: y + 4 * u };
  };
  ZA_KB_ROWS.forEach((row, r) => row.split('').forEach((ch, c) => key(r, c, X(466 + c * 61), Y(342 + r * 58), 55 * u, 52 * u, /[A-Z]/.test(ch) && !caps ? ch.toLowerCase() : ch)));
  let wx = 466; ZA_KB_WIDE.forEach(([k, lab, g, w], c) => { key(4, c, X(wx), Y(574), w * u, 52 * u, lab, g, k); wx += w + 6; });
  if (cur) zaCursor(cur.x, cur.y, 'down', 22 * u);
  // the prompts, centred under the keys
  const pr = pad ? [[['xbox_a'], 'Type'], [['xbox_x'], 'Delete'], [['xbox_start'], 'Done'], [['xbox_b'], 'Cancel']] : [[['key_enter'], 'Done'], [['key_esc'], 'Cancel']];
  const pw = zaPromptsW(pr, u), sl = ZA.backL; ZA.backL = null; zaPrompts(pr, X(768) + pw / 2, Y(672), u); ZA.backL = sl;
  ctx.restore();
}

// ================================================================ battle start (VISUAL-PLAN P.P0; visual-prebattle §5c-5d) ================================================================
// B.countdown (seconds left; the sim holds still) then B.goT (GO!, 0.9 s, while the fight already runs): tools/sim-countdown.mjs, synced
// online. zaIntro draws over the HUD and under choose-next, the pause and the results (K2's wrapper, §1.10 layer 5):
//   shutter  every fight opens from the shut bands (VH/2 -> 0 over 420 ms easeInOutCubic, no marquee): a start from Loading, a Restart
//            and a Rematch (which close them first: E's zaShutGo). A fight from Loading has G2's 1.2 s intro first (the count starts at
//            4.2): the bands stop at 104u with the hollow marquee over the aerial, then thin away before "3"
//   intro    P.P3, over lane 3D's cinematic (src/battle/fx/intro.ts, R3D.battle.intro = { phase, t, len }; the same B.countdown beats on
//            both screens online): the arena chip under the top band's marquee during the aerial; each side's name plate while the
//            camera is on that side (the foe's from the right edge, low; yours from the left edge, high), its Pokemon (type discs, name,
//            Lv) joining the plate as the trainer throws; the ring drawn at 72% while the throws play, so it never covers one
//   ring     za_tm's LEVEL ring in the top-centre status slot (768, 150u), clear of the foe tag (≈ 264) and both fighters: READY over the
//            digit, the arc draining each second (accent for 3 and 2, gold for 1), the lime head, a tick ring per number. It enters as
//            the top band clears it. No gradient text, no radial disc
//   GO!      on a short dark band (0.78) at the ring's place for 0.75 s; the ring bursts gold
//   prompt   "Click to aim" in the bottom-centre slot (768, 800u) while the mouse is free during the count; battle3d.ts's own pill takes
//            over once the fight runs
// The HUD is held until "2" (K2's fade); the foe tag waits for GO (ZIS.foeK, read by H's zaFoeDraw). Ticks rise 1.0 / 1.1 / 1.2, then
// GO!'s rising pair (zaSfx). ZA.l4 (premium E3's attention ladder) is set through the count and GO
const ZIS = { max: 0, n: -1, nT: 0, vT: 0, last: NaN, foeK: 1, go: false };   // intro state ("ZI" is the icon module)
function zaIntro() {
  if (typeof B === 'undefined' || !B || B.demo) return;
  const cd = B.countdown || 0, go = B.goT || 0, F = zaFrame(), u = F.u, now = zaUiNow();
  const dt = Number.isNaN(ZIS.last) ? 0 : Math.min(0.1, Math.max(0, (now - ZIS.last) / 1000)); ZIS.last = now;
  ZIS.foeK = cd > 0 ? 0 : Math.min(1, ZIS.foeK + dt / 0.2);
  ZA.l4 = cd > 0 || go > 0;
  if (cd <= 0 && go <= 0) { ZIS.max = 0; ZIS.n = -1; ZIS.vT = 0; ZIS.go = false; return; }
  if (cd > ZIS.max + 0.05) { ZIS.max = cd; ZIS.n = -1; ZIS.vT = 0; ZIS.go = false; ZIS.pl = {}; }   // a new count (a start, a restart mid-count)
  const el = Math.max(0, ZIS.max - cd), intro = ZIS.max - 3 > 0.05, uOpen = 104 * u;   // intro: G2's +1.2 s on a fight from Loading (src/battle/fx/intro.ts)
  let band = 0, vis = 1;
  if (cd > 0) {
    if (ZA.calm) { const k = ZA.c01(el / 0.12); if (k < 1) { ctx.save(); ctx.globalAlpha *= 1 - k; ctx.fillStyle = ZA.band; ctx.fillRect(0, 0, VW, VH); ctx.restore(); } vis = cd > 3.05 ? 0 : k; }
    else {
      // with the intro: shut -> 104u over 400 ms, the marquee ("TRAINER BATTLE" over, the arena under) riding the edges over the aerial,
      // then 104u -> 0 over cd 3.25-2.95 (prebattle §5c). Without it (Rematch, Restart): shut -> 0 over 420 ms
      band = Math.max(0, intro ? (el < 0.4 ? VH / 2 + (uOpen - VH / 2) * ZA.eInOut(el / 0.4) : cd > 3.25 ? uOpen : uOpen * (1 - ZA.eIn((3.25 - cd) / 0.3))) : (VH / 2) * (1 - ZA.eInOut(el / 0.42)));
      if (band > 0.5) zaShutterP(band, intro ? (NET.role ? 'LINK BATTLE' : 'TRAINER BATTLE') : '', intro ? String((B.arena && B.arena.name) || '').toUpperCase() : '', el);
      vis = cd > 3.05 ? 0 : ZA.c01((F.Y(80) - band) / (24 * u));
    }
    if (intro) zaIntroOver(F, cd, el, u);
    if (intro && cd > 3 && !NET.role) zaPrompts([[[INPUT.usingPad ? 'xbox_a' : 'key_enter'], 'Skip']], F.X(1488), F.Y(840), u);   // G2 skips on OK / A
    zaCdRing(F, cd, vis, now, intro ? (cd > 1 ? 0.72 : 0.72 + 0.28 * (ZA.calm ? 1 : ZA.eInOut((1 - cd) / 0.3))) : 1);
    zaCapturePrompt(F, vis);
  } else {
    if (!ZIS.go) { ZIS.go = true; ZIS.n = 0; zaSfx('go'); }
    const t = 0.9 - go;
    zaGo(F, t);
    zaCapturePrompt(F, 1 - ZA.c01(t / 0.2));
  }
}
// the countdown ring (prebattle §5c table): vis 0..1 follows the top band clearing it; the tick sound fires on each new number
function zaCdRing(F, cd, vis, now, k = 1) {
  const u = F.u, n = Math.max(1, Math.min(3, Math.ceil(cd))), frac = cd > 3 ? 1 : ZA.c01(cd - n + 1);
  if (cd > 3.05) return;   // G2's intro runs first: the count (and its first tick) starts at 3
  if (n !== ZIS.n) { ZIS.n = n; ZIS.nT = now; zaSfx('countdown', n); }
  if (vis <= 0.001) return;
  if (!ZIS.vT) ZIS.vT = now;
  const tE = (now - ZIS.vT) / 1000, tn = (now - Math.max(ZIS.nT, ZIS.vT)) / 1000, gold = n === 1, calm = ZA.calm;
  const sc = (calm ? 1 : 0.6 + 0.4 * ZA.eBack(tE / 0.26, 1.4)) * k, R = 70 * u;   // k: 0.72 while the intro's throws play (game-feel §4.9)
  ctx.save(); ctx.globalAlpha *= vis * ZA.c01(tE / 0.12); ctx.translate(F.X(768), F.Y(150)); ctx.scale(sc, sc);
  ctx.beginPath(); ctx.arc(0, 0, 62 * u, 0, 6.283); ctx.fillStyle = 'rgba(1,22,51,0.42)'; ctx.fill();
  const pulse = calm ? 0 : Math.sin(Math.PI * ZA.c01(tn / 0.2)) * 4 * u;
  ctx.lineWidth = 10 * u + pulse; ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.283); ctx.strokeStyle = 'rgba(1,22,51,0.55)'; ctx.stroke();
  if (frac > 0.002) {
    const ha = -Math.PI / 2 + 6.283 * frac;
    ctx.lineWidth = 10 * u; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, 0, R, -Math.PI / 2, ha); ctx.strokeStyle = gold ? ZA.gold : ZA.accent; ctx.stroke(); ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(Math.cos(ha) * R, Math.sin(ha) * R, 6 * u, 0, 6.283); ctx.fillStyle = ZA.lime; ctx.fill();
  }
  if (!calm) for (const d of gold ? [0, 0.07] : [0]) {   // the tick ring: r 70 -> 104u, line 4 -> 1u, 0.7 -> 0 over 360 ms (two gold on "1")
    const k = (tn - d) / 0.36; if (k < 0 || k >= 1) continue; const e = ZA.ease(k);
    ctx.beginPath(); ctx.arc(0, 0, R + 34 * u * e, 0, 6.283); ctx.lineWidth = (4 - 3 * e) * u; ctx.strokeStyle = gold ? `rgba(255,212,71,${0.7 * (1 - e)})` : `rgba(255,255,255,${0.7 * (1 - e)})`; ctx.stroke();
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = ZA.fD(12 * u); ctx.letterSpacing = 3 * u + 'px'; ctx.fillStyle = 'rgba(255,255,255,0.72)'; ctx.fillText('READY', 1.5 * u, -32 * u); ctx.letterSpacing = '0px';
  const pin = calm ? 1 : ZA.eBack(tn / 0.22, 1.6), ds = 1.35 - 0.35 * pin, dy = calm ? 0 : 12 * u * (1 - ZA.ease(tn / 0.22));
  ctx.save(); ctx.globalAlpha *= ZA.c01(tn / 0.08); ctx.translate(0, 10 * u + dy); ctx.scale(ds, ds);
  ctx.font = ZA.fD(84 * u); ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(1,22,51,0.6)'; ctx.shadowBlur = 10 * u; ctx.shadowOffsetY = 3 * u;
  ctx.fillText(String(n), 0, 0); ctx.restore();
  ctx.restore(); ctx.letterSpacing = '0px';
}
// GO! (prebattle §5c, t = 0.9 − B.goT): the dark band opening from the centre, the ring bursting gold, the word popping in and out
function zaGo(F, t) {
  if (t < 0 || t > 0.75) return;
  const u = F.u, cx = F.X(768), cy = F.Y(150), calm = ZA.calm;
  const bw = calm ? VW : VW * ZA.ease(t / 0.14), bh = 112 * u * (1 - ZA.eIn((t - 0.5) / 0.25));
  if (bw > 1 && bh > 0.5) { ctx.fillStyle = 'rgba(11,11,15,0.78)'; ctx.fillRect(VW / 2 - bw / 2, cy - bh / 2, bw, bh); }
  if (!calm && t < 0.3) {
    const e = ZA.ease(t / 0.3); ctx.save(); ctx.globalAlpha *= 1 - e;
    if (t < 0.12) { ctx.save(); ctx.globalAlpha *= 1 - t / 0.12; ctx.beginPath(); ctx.arc(cx, cy, 62 * u, 0, 6.283); ctx.fillStyle = 'rgba(1,22,51,0.42)'; ctx.fill(); ctx.restore(); }
    ctx.beginPath(); ctx.arc(cx, cy, 70 * u * (1 + 0.8 * e), 0, 6.283); ctx.lineWidth = (10 - 8 * e) * u; ctx.strokeStyle = ZA.gold; ctx.stroke(); ctx.restore();
  }
  const out = ZA.c01((t - 0.5) / 0.25), s = (calm ? 1 : 1.5 - 0.5 * ZA.eBack(t / 0.18, 1.3)) * (calm ? 1 : 1 + 0.1 * out), a = ZA.c01(t / 0.06) * (1 - out);
  if (a <= 0) return;
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.font = ZA.fD(128 * u); ctx.letterSpacing = 5 * u + 'px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(255,196,84,0.8)'; ctx.shadowBlur = 20 * u; ctx.fillText('GO!', 2.5 * u, 4 * u);
  ctx.restore(); ctx.letterSpacing = '0px';
}
// "Click to aim" during the count (prebattle §5c, VISUAL-PLAN §5 O4): a slab centred at (768, 800u), only while the mouse is free and no
// pad or touch is in use
function zaCapturePrompt(F, a) {
  if (a <= 0.01 || INPUT.usingPad || zaTouch() || document.pointerLockElement) return;
  const u = F.u, h = 36 * u, gh = 26 * u, gl = 'mouse_left', s = 'Click to aim', font = ZA.fB(20 * u), tw = zaW(s, font), gw = iconW(gl, gh), w = 14 * u + gw + 8 * u + tw + 16 * u, x = F.X(768) - w / 2, cy = F.Y(800);
  ctx.save(); ctx.globalAlpha *= a; zaRR(x, cy - h / 2, w, h, 6 * u); ctx.fillStyle = 'rgba(1,22,51,0.62)'; ctx.fill();
  icon(gl, x + 14 * u, cy, gh, 'left');
  ctx.font = font; ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(s, x + 14 * u + gw + 8 * u, cy + u);
  ctx.restore();
}
// ---- P.P3: the overlay on lane 3D's intro (visual-prebattle §5c; game-feel §4.9), keyed to B.countdown exactly as intro.ts is: the
// aerial to 3.0, the foe's side to 2.0 (the ball leaves the hand at 2.75), yours to 1.0 (at 1.75), then the swoop. Drawn while lane 3D's
// intro runs (R3D.battle.intro.phase), so never with the intro off, and gone once a skip has jumped the count to 1
const ZI_PLATE = { foe: [2.95, 2.75, 2.12], you: [1.95, 1.75, 1.12] };   // cd: the plate comes in, its Pokemon joins it (the throw), it goes
function zaIntroOver(F, cd, el, u) {
  const b3 = window.R3D && R3D.battle, ci = b3 && 'intro' in b3 ? b3.intro : undefined;   // null once it is done or off; undefined: no 3D to ask
  if (ci === null || (ci && !ci.phase)) return;
  const calm = ZA.calm, ain = calm ? ZA.c01((el - 0.2) / 0.12) : ZA.ease((el - 0.3) / 0.25), aout = ZA.c01((cd - 3) / (calm ? 0.12 : 0.25));
  if (cd > 2.95) zaArenaChip(F, ain * aout, calm ? 0 : (1 - ain) * -10 * u, zaC() ? Math.max(u, 0.6) : u);
  const mi = meIdx(), me = B.sides[mi], foe = B.sides[1 - mi];
  if (foe) zaIntroPlate(F, foe, true, cd, ZI_PLATE.foe, u);
  if (me) zaIntroPlate(F, me, false, cd, ZI_PLATE.you, u);
}
// the arena chip: the arena's picture, its name in the wide caps and the starting weather, centred under the top band's marquee (y 186u)
// while the aerial holds; it leaves with the bands
function zaArenaChip(F, a, dy, u) {
  const ar = B.arena || {}, name = String(ar.name || '').toUpperCase(); if (a <= 0.01 || !name) return;
  const wx = ZA_WX[B.field && B.field.weather], h = 40 * u, tw = 64 * u, f = ZA.fD(16 * u), tr = 2.4 * u + 'px', wf = ZA.fB(16 * u);
  const nw = zaW(name, f, tr), ww = wx ? 26 * u + 26 * u + zaW(wx[1], wf) : 0, w = tw + 16 * u + nw + 16 * u + ww, x = F.X(768) - w / 2, y = F.Y(186) + dy;
  ctx.save(); ctx.globalAlpha *= a;
  zaRR(x, y, w, h, 6 * u); ctx.fillStyle = 'rgba(1,22,51,0.8)'; ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, tw, h, [6 * u, 0, 0, 6 * u]); ctx.clip(); if (!zaCover(img(ar.preview), x, y, tw, h)) { ctx.fillStyle = ZA.darkA; ctx.fillRect(x, y, tw, h); } ctx.restore();
  ctx.font = f; ctx.letterSpacing = tr; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(name, x + tw + 16 * u, y + h / 2 + 1.5 * u); ctx.letterSpacing = '0px';
  if (wx) {
    let wxx = x + tw + 16 * u + nw + 10 * u;
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(wxx, y + 10 * u, u, h - 20 * u); wxx += 16 * u;
    ZI.draw(ctx, wx[0], wxx + 10 * u, y + h / 2, 20 * u, '#fff'); wxx += 26 * u;
    ctx.font = wf; ctx.fillStyle = '#fff'; ctx.fillText(wx[1], wxx, y + h / 2 + u);
  }
  ctx.restore();
}
// a side's name plate (za_z-aclub's player rows; prebattle §5c), while the camera is on that side: its colour from the screen's edge,
// fading along its length; the bust in a light square; the trainer's name (offline the opponent's title, with the tier); and from the
// throw on, the Pokemon it sends out (type discs, name, the Lv pill). The foe's on the right edge at y 612u, yours on the left at y 196u:
// both clear of the ring and of the throws, which play in the middle of the frame. In from its edge over 280 ms, the plate sound as it
// lands (premium B3); out 140 ms. tm = ZI_PLATE's [in, Pokemon, out] in countdown seconds
function zaIntroPlate(F, sd, isFoe, cd, tm, u) {
  const [tIn, tPk, tOut] = tm; if (cd > tIn || cd < tOut - 0.15) return;
  const calm = ZA.calm, ki = calm ? ZA.c01((tIn - cd) / 0.12) : ZA.ease((tIn - cd) / 0.28), ko = calm ? ZA.c01((tOut - cd) / 0.12) : ZA.eIn((tOut - cd) / 0.14);
  const kp = cd > tPk ? 0 : calm ? ZA.c01((tPk - cd) / 0.12) : ZA.ease((tPk - cd) / 0.22), key = isFoe ? 'foe' : 'you', P = ZIS.pl || (ZIS.pl = {});
  if (!P[key] && tIn - cd >= 0.2) { P[key] = 1; zaSfx('tab'); }
  if (!P[key + 'm'] && cd <= tPk) { P[key + 'm'] = 1; zaSfx('move', 0, { rate: 1.12, vol: 0.25 }); }
  const pu = zaC() ? Math.max(u, 0.6) : u, h = 76 * pu, sq = 60 * pu, m = activeMon(sd), sp = m && m.sp, online = !!NET.role;
  const name = zaPk(isFoe && !online ? zaFoeTitle() : sd.name || (isFoe ? 'Opponent' : 'You')), tag = online ? (isFoe ? 'ONLINE' : '') : isFoe ? zaTierName(sd.tier).toUpperCase() : '';
  const fN = ZA.fB(26 * pu), fM = ZA.fB(20 * pu), dd = 22 * pu, types = (sp && sp.types) || [], mName = sp ? zaPk(zaName(sp)) : '', lv = m ? String(m.level || 50) : '';
  const pen = tag ? zaPennantW(20 * pu, tag, { u: pu, fs: 11 * pu, track: 0.12 }) : 0, w1 = zaW(name, fN) + (pen ? 12 * pu + pen : 0);
  const lvW = lv ? 21 * pu + zaTW('Lv.', 22 * pu * 0.56) + zaTW(lv, 22 * pu * 0.84) : 0, w2 = sp ? types.length * (dd + 4 * pu) + 6 * pu + zaW(mName, fM) + 10 * pu + lvW : 0;
  const W = Math.max(440 * pu, 92 * pu + Math.max(w1, w2) + 150 * pu), y = isFoe ? F.Y(612) : F.Y(196);
  const slide = (calm ? 0 : (1 - ki) * 120 * pu + ko * 60 * pu) * (isFoe ? 1 : -1), x0 = isFoe ? VW - W + slide : slide;
  const col = isFoe ? ZA.foeD : ZA.youD;
  ctx.save(); ctx.globalAlpha *= ZA.c01((tIn - cd) / 0.12) * (1 - ko);
  ctx.fillStyle = zaGrad('ip' + col + Math.round(W) + (isFoe ? 'R' : 'L'), () => { const g = ctx.createLinearGradient(isFoe ? W : 0, 0, isFoe ? 0 : W, 0); g.addColorStop(0, col + 'eb'); g.addColorStop(0.6, col + 'c0'); g.addColorStop(1, col + '00'); return g; });
  ctx.save(); ctx.translate(x0, y); ctx.fillRect(0, 0, W, h); ctx.restore();
  const bx = isFoe ? VW + slide - 16 * pu - sq : x0 + 16 * pu, by = y + 8 * pu;
  zaRR(bx, by, sq, sq, 6 * pu); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
  ctx.save(); zaRR(bx, by, sq, sq, 6 * pu); ctx.clip(); const src = zaSideBust(sd); if (!zaBust(src, bx + sq / 2, by + sq * 1.55, sq * 1.65, isFoe ? 'l' : 'r')) zaBustBlank(bx + sq / 2, by + sq * 1.08, sq * 1.15); ctx.restore();
  const tx = isFoe ? VW + slide - 92 * pu : x0 + 92 * pu, L = (rw, xx) => isFoe ? tx - rw + xx : tx + xx;   // row origin: left-aligned yours, right-aligned the foe's
  ctx.save(); ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.font = fN; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(1,22,51,0.5)'; ctx.shadowBlur = 6 * pu; ctx.shadowOffsetY = 2 * pu; ctx.fillText(name, L(w1, 0), y + 26 * pu + pu);
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  if (pen) zaPennant(L(w1, w1 - pen), y + 16 * pu, pen, 20 * pu, 'rgba(1,22,51,0.55)', tag, { u: pu, fs: 11 * pu, track: 0.12, ink: '#fff' });
  if (sp && kp > 0) {
    ctx.globalAlpha *= kp; let xx = L(w2, calm ? 0 : (isFoe ? 1 : -1) * 24 * pu * (1 - kp)); const cy = y + 56 * pu;
    types.forEach(t => { zaTypeBadge(t, xx + dd / 2, cy, dd); xx += dd + 4 * pu; }); xx += 6 * pu;
    ctx.font = fM; ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(mName, xx, cy + pu); xx += zaW(mName, fM) + 10 * pu;
    if (lv) zaLvPill(xx, cy - 11 * pu, 22 * pu, lv, pu);
  }
  ctx.restore();
  ctx.restore();
}
// Setup's rows (P.P0; flow R18): FIGHT! is the screen's one primary bar (the cursor opens on it: SetupScene.enter in PREBATTLE); the
// difficulty shows the four real tiers with the trainer's own marked ("Champion (Blue's own)"); the weather reads as the games name it.
// Indices are unchanged, so saved setups still load
const zaTierName = t => t ? String(t)[0].toUpperCase() + String(t).slice(1) : '';
const ZA_WX_NAME = { sun: 'Harsh sun', rain: 'Rain', sand: 'Sandstorm', snow: 'Snow' };
{ const items0 = SetupScene.items;
  SetupScene.items = function () {
    const it = items0.apply(this, arguments), st = this.st, tr = TRAINERS[st.opp];
    for (const x of it) {
      if (x.label === 'Difficulty') x.value = st.diff ? zaTierName(DIFFS[st.diff]) : `${zaTierName(tr && tr.difficulty)} (${tr ? tr.name : 'trainer'}\u2019s own)`;
      else if (x.label === 'Starting weather') x.value = ZA_WX_NAME[WEATHERS[st.weather]] || 'None';
      else if (x.label === 'FIGHT!') x.primary = true;
    }
    return it;
  };
}
// Alt-tab, a click on another window or monitor, a hidden tab: an offline fight pauses itself on the pause menu instead of
// carrying on unattended (online matches keep running: the other player is still there)
function zaAutoPause() {
  if (typeof B === 'undefined' || !B || B.demo || B.over || B.paused || (typeof NET !== 'undefined' && NET.role)) return;
  const sc = typeof SCENE !== 'undefined' ? SCENE : null; if (!sc || !sc.battle || !sc.pause) return;
  B.paused = true; sc.pause.sel = 0; sc.pause.arm = -1;
}
addEventListener('blur', zaAutoPause);
document.addEventListener('visibilitychange', () => { if (document.hidden) zaAutoPause(); });

// ==== NET + DATA (PLAN NET) ====
// Online and saved-data robustness (docs/improve/PLAN.md UI-19; bug-audit B09-B12, B15, B16; flow-audit R12). The only wrappers of:
//   data, boot   savedTeams, STORE.set, window.BOOT, joinGame, TitleScene.prep; hostGame and SetupScene.go (refused without 3D)
//   the sim      NETSYNC.onInput / hostTick / input / send / sendFast (the match tag on snapshots), aimAt, startBattle (tr3d onto
//                the sides, inside startBattleA)
//   the flow     onData, hostStart (a copy: the Wait screen's arena pick), onlineRematch, zaResults / zaResultItems (the online rows)
// plus window.zaSysDraw, which SEAMS's frame guard draws on every screen. Old peers omit every new field and ignore the new message
// ('again'), so ONLINE.VERSION stays 3
const ZN = { join: '', booted: false, warned: false, teamsRaw: undefined, teams: null, match: 0, gmatch: 0, peerTr: null,
  inAt: 0, msgAt: 0, visAt: 0, liveAt: 0, live: false, apSent: 1e9, apT: 0, dev: null };
const ZA_NO3D = '3D graphics unavailable. Turn on hardware acceleration or update the browser.';
const zaNo3dRefuse = () => { if (!window.R3D_ERROR) return false; zaToast(ZA_NO3D); zaSfx('deny'); return true; };

// ---- saved data (B09). The team list as saved, cleaned: non-arrays, teams without a name or a mons list, mons of unknown species and
// teams left empty are dropped, and a team keeps at most 6; nothing left is ui.js's own Red copy. Cleaned once per change of the stored
// string; every call still gets its own copy, as before (callers push to it and save it)
const zaRedCopy = () => [{ name: 'Red (copy)', mons: JSON.parse(JSON.stringify((TRAINERS.find(t => t.id === 'red') || TRAINERS[0]).team)) }];
savedTeams = function () {
  let raw = null; try { raw = localStorage.getItem('pokearena3d.teams'); } catch { }
  if (raw !== ZN.teamsRaw) {
    ZN.teamsRaw = raw; let list = null;
    try { list = raw ? JSON.parse(raw) : null; } catch { }
    const ok = !Array.isArray(list) ? [] : list.filter(t => t && typeof t === 'object' && typeof t.name === 'string' && Array.isArray(t.mons))
      .map(t => ({ ...t, mons: t.mons.filter(m => m && typeof m === 'object' && DEX.species[toId(String(m.species || ''))]).slice(0, 6) })).filter(t => t.mons.length);
    ZN.teams = ok.length ? ok : null;
  }
  return ZN.teams ? structuredClone(ZN.teams) : zaRedCopy();
};
// a save that the browser refuses (storage full, or blocked) says so once a visit, instead of losing team edits in silence
STORE.set = function (k, v) {
  try { localStorage.setItem('pokearena3d.' + k, JSON.stringify(v)); }
  catch (e) { if (!ZN.warned) { ZN.warned = true; console.warn('[STORE] could not save', k, e); zaToast('Can\u2019t save: browser storage is full or blocked'); } }
};
// boot (B09, B16): a stored volume that isn't a number in 0..1 is dropped before boot applies it (a NaN volume throws on every sound),
// and every AUDIO.vol channel is clamped after it. An invite link that arrived before boot (joinGame queued it) runs right after
{ const boot0 = window.BOOT;
  window.BOOT = function () {
    const d = Object.assign({}, AUDIO.vol), v = STORE.get('vol', null);
    if (v !== null) {
      const o = {}; if (v && typeof v === 'object' && !Array.isArray(v)) for (const k in v) if (typeof v[k] === 'number' && Number.isFinite(v[k])) o[k] = clamp(v[k], 0, 1);
      if (JSON.stringify(o) !== JSON.stringify(v)) STORE.set('vol', o);
    }
    const r = boot0.apply(this, arguments);
    if (AUDIO.vol && typeof AUDIO.vol === 'object') for (const k of Object.keys(AUDIO.vol)) {
      const n = AUDIO.vol[k]; if (typeof n === 'number' && n >= 0 && n <= 1) continue;
      AUDIO.vol[k] = typeof n === 'number' && Number.isFinite(n) ? clamp(n, 0, 1) : typeof d[k] === 'number' && Number.isFinite(d[k]) ? clamp(d[k], 0, 1) : 0.7;
    }
    ZN.booted = true;
    if (ZN.join) { const c = ZN.join; ZN.join = ''; setScene(OnlineScene); joinGame(c); }
    return r;
  };
}
// invite links (B16): online.js's ?join= timer can fire before boot; the code waits for it, and the title loads no demo bout meanwhile
{ const j0 = joinGame;
  joinGame = function (raw) {
    if (!ZN.booted) { ZN.join = String(raw || ''); return; }
    if (zaNo3dRefuse()) return;
    return j0.apply(this, arguments);
  };
}
{ const p0 = TitleScene.prep; TitleScene.prep = function () { if (ZN.join) return; return p0.apply(this, arguments); }; }
// no 3D (B15, the UI half; lane 3D's DEV sets window.R3D_ERROR): fights and lobbies are refused with the reason
{ const h0 = hostGame; hostGame = function () { if (zaNo3dRefuse()) return; return h0.apply(this, arguments); }; }
{ const g0 = SetupScene.go; SetupScene.go = function () { if (zaNo3dRefuse()) return; return g0.apply(this, arguments); }; }

// ---- 3D trainer picks (B12; the creator's look online). Each player's own pick rides hello (the guest's) and start (the host's) as
// tr3d (STORE 'trainer3d': a Masters id, or 'custom') and, for 'custom', look3d (STORE 'avatar3d'). They land on the other player's cfg
// (cfg.cpu on the host, cfg.player on the guest) and, through startBattle, on that side (B.sides[i].tr3d): trainer.ts's trainerFor
// and the Loading group shot (zaShotTrainer) prefer them. Your own side never carries one, so it shows your own pick as before
const ZA_LOOK_KEYS = ['body', 'face', 'hair', 'hat', 'top', 'bottom', 'shoes', 'bag', 'skin', 'hairColour', 'iris'];
const zaNetIds = () => ((window.R3D && R3D.trainers) || []).map(t => t.id);
// a look's own fields only, each a short string or null (trainer.ts cleanLook checks each against the catalogue's rules)
function zaNetLook(L) {
  if (!L || typeof L !== 'object' || Array.isArray(L)) return null;
  const o = {}; for (const k of ZA_LOOK_KEYS) { const v = L[k]; if (v === null || (typeof v === 'string' && v.length <= 40)) o[k] = v; }
  return o;
}
function zaNetMyTr() {
  const c = STORE.get('trainer3d', '');
  return c === 'custom' ? { tr3d: 'custom', look3d: zaNetLook(STORE.get('avatar3d', null)) } : zaNetIds().includes(c) ? { tr3d: c } : {};
}
function zaNetPeerTr(p) {
  const t = p && p.tr3d;
  return t === 'custom' ? { tr3d: 'custom', look3d: zaNetLook(p.look3d) } : typeof t === 'string' && zaNetIds().includes(t) ? { tr3d: t } : {};
}
{ const sb0 = startBattle;
  startBattle = function (cfg) {
    const r = sb0.apply(this, arguments);
    if (cfg && typeof B !== 'undefined' && B && B.sides) [cfg.player, cfg.cpu].forEach((p, i) => { const s = B.sides[i]; if (s && p && p.tr3d) { s.tr3d = p.tr3d; s.look3d = p.look3d; } });
    return r;
  };
}
// the other player's name: the host's guest, or the guest's host
function zaNetFoe() { const c = NET.cfg, p = c ? (c.me === 1 ? c.player : c.cpu) : null; return (p && p.name) || NET.guestName || 'your opponent'; }

// ---- the wire. hello carries the guest's pick; a rematch and every snapshot carry the match number (ZN.match), so a snapshot of the
// match before (or after) a rematch is dropped instead of applied to the wrong fight
{ const s0 = NETSYNC.send;
  NETSYNC.send = function (m) {
    if (m && m.t === 'hello') Object.assign(m, zaNetMyTr());
    else if (m && m.t === 'rematch' && NET.role === 'host') m.mc = ZN.match;
    return s0.apply(this, arguments);
  };
}
{ const f0 = NETSYNC.sendFast;
  NETSYNC.sendFast = function (m) { if (m && m.t === 's' && NET.role === 'host') m.mc = ZN.match; return f0.apply(this, arguments); };
}
{ const d0 = onData;
  onData = function (m) {
    if (!m || typeof m !== 'object') return;
    ZN.msgAt = performance.now();
    if (NET.role === 'host') {
      if (m.t === 'hello' && !NET.cfg) ZN.peerTr = zaNetPeerTr(m);
      else if (m.t === 'again') {   // the guest's REMATCH? (flow R12.1)
        if (typeof B !== 'undefined' && B && B.over && !NET.again) { NET.again = true; zaToast(`${zaNetFoe()} wants a rematch`, true); }
        return;
      }
    } else if (NET.role === 'guest') {
      if (m.t === 'start') return zaNetStart(m);
      if (m.t === 's' && m.mc !== undefined && (m.mc | 0) !== ZN.gmatch) return;
      if (m.t === 'rematch' && NET.cfg) { ZN.gmatch = m.mc | 0; NET.asked = false; }
    }
    return d0.apply(this, arguments);
  };
}
// the guest's start: online.js's, plus the host's pick, the match number, and a second start ignored once one has been taken
function zaNetStart(m) {
  if (NET.cfg) return;
  const arena = ARENAS[m.ai | 0] || ARENAS[0], host = cleanPeer(m.host, cleanTeam(m.host && m.host.team)), mine = cleanPeer(m.guest, cleanTeam(m.guest && m.guest.team));
  if (!host.team.length || !mine.team.length) return netLeave('Bad match data.');
  Object.assign(host, zaNetPeerTr(m.host));
  NETSYNC.reset(); ZN.gmatch = m.mc | 0; NET.asked = false;
  NET.cfg = { arena, weather: '', music: arena.music, player: host, cpu: mine, me: 1, guest: true };
  setScene(LoadingScene(NET.cfg));
}
// the host's start: online.js's, with the arena from the Wait screen's row (OnlineScene.st.arena, -1 Random; flow R12.2) and the picks
hostStart = function (guest) {
  const a = OnlineScene.st.arena, arena = Number.isInteger(a) && a >= 0 && ARENAS[a] ? ARENAS[a] : pick(ARENAS), h = me();
  const g = Object.assign({}, guest, ZN.peerTr || {}); ZN.peerTr = null;
  NET.cfg = { arena, weather: '', music: arena.music, player: h, cpu: { ...g, remote: true } };
  NET.guestReady = false; NET.peerLoad = 0; NET.guestName = g.name; NET.waitT = 0; NET.again = false;
  NETSYNC.lastIn = 0; NETSYNC.ack = 0; ZN.match = 0; ZN.inAt = 0;
  lobbyStop(true);
  NETSYNC.send({ t: 'start', ai: ARENAS.indexOf(arena), host: Object.assign({}, h, zaNetMyTr()), guest, mc: 0 });
  setScene(LoadingScene(NET.cfg));
};
{ const r0 = onlineRematch; onlineRematch = function () { ZN.match = (ZN.match + 1) & 0xffff; NET.again = false; return r0.apply(this, arguments); }; }

// ---- the guest's aim (B11): its crosshair's pitch (ap) and point (at: [x, y, h], sim px) ride its input. A pitch-only change goes out
// at once (30 Hz at most), since guestTick only watches the stick and the aim's direction. The host takes them when they are finite and
// near the arena (the crosshair reaches 120 m out), and aimAt aims a remote side through its point while it is under 250 ms old
{ const ni0 = NETSYNC.input;
  NETSYNC.input = function (dt) {
    const r = ni0.apply(this, arguments), a = r && r.analog, s = typeof B !== 'undefined' && B && B.sides ? B.sides[B.me] : null, e = s && s.ent;
    if (a && e) {
      if (typeof e.aimPitch === 'number' && Number.isFinite(e.aimPitch)) a.ap = Math.round(e.aimPitch * 100) / 100;
      const t = e.aimT; if (t && Number.isFinite(t.x) && Number.isFinite(t.y) && Number.isFinite(t.h)) a.at = [Math.round(t.x), Math.round(t.y), Math.round(t.h)];
      const now = performance.now();
      if (a.ap !== undefined && Math.abs(a.ap - ZN.apSent) >= 0.03 && now - ZN.apT >= 33) { ZN.apSent = a.ap; ZN.apT = now; NETSYNC.sendFast(a); }
    }
    return r;
  };
}
function zaNetAimIn(m) {
  const s = typeof B !== 'undefined' && B && !B.guest && B.sides ? B.sides.find(x => x.remote) : null, e = s && s.ent; if (!e) return;
  const ap = m.ap, at = m.at, ar = B.arena || {}, M = 6000, fin = v => typeof v === 'number' && Number.isFinite(v);
  if (fin(ap) && Math.abs(ap) <= 1.3) e.aimPitch = ap; else delete e.aimPitch;
  if (Array.isArray(at) && at.length === 3 && at.every(fin) && at[0] > -M && at[0] < (ar.w || 0) + M && at[1] > -M && at[1] < (ar.h || 0) + M && Math.abs(at[2]) < M) { e.aimT = { x: at[0], y: at[1], h: at[2] }; e._aimAt = performance.now(); }
  else { e.aimT = undefined; e._aimAt = 0; }
}
{ const aim0 = aimAt;
  aimAt = function (side) {
    if (!side || !side.remote || side.cpu || (typeof B !== 'undefined' && B && B.guest)) return aim0(side);
    const e = side.ent, t = e && e.aimT;
    if (!t || !(performance.now() - (e._aimAt || 0) < 250)) return null;
    const o = fireOrigin(side), dx = t.x - o.x, dy = t.y - o.y, d = Math.hypot(dx, dy);
    if (d < 6) return null;
    return { ang: Math.atan2(dy, dx), pitch: clamp(Math.atan2(t.h - o.h, d), -1.3, 1.3), d, o };
  };
}

// ---- hidden players (B10). The host stamps the guest's input; after 400 ms without any it lets go of the guest's stick, held move and
// aim. A guest whose tab hides sends a still input and pauses the match; a host whose tab hides pauses it and pushes that at once (its
// loop is about to stop). zaNetWatch: "Waiting for <name>…" after 3 s with no message at all, and the match ends after 30 s (only
// time this tab is visible counts)
{ const in0 = NETSYNC.onInput;
  NETSYNC.onInput = function (m) {
    const fresh = (m.q | 0) > NETSYNC.lastIn;
    NETSYNC._inAt = ZN.inAt = performance.now();
    const r = in0.apply(this, arguments);
    if (fresh) zaNetAimIn(m);
    return r;
  };
}
{ const ht0 = NETSYNC.hostTick;
  NETSYNC.hostTick = function (dt) {
    if (NETSYNC.on && performance.now() - ZN.inAt > 400) {
      const r = NETSYNC.rin; if (r.mx || r.my || r.hold !== -1) Object.assign(r, { mx: 0, my: 0, hold: -1 });
      const s = typeof B !== 'undefined' && B && B.sides ? B.sides.find(x => x.remote) : null; if (s && s.ent && s.ent.aimT) { s.ent.aimT = undefined; delete s.ent.aimPitch; }
    }
    return ht0.apply(this, arguments);
  };
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { ZN.visAt = performance.now(); return; }
  if (!NET.role || !NET.conn || typeof B === 'undefined' || !B || !SCENE || !SCENE.battle) return;
  try {
    if (NET.role === 'guest') {
      const e = B.sides[B.me] && B.sides[B.me].ent, q2 = v => Math.round((Number(v) || 0) * 100) / 100;
      NETSYNC.sendFast({ t: 'in', q: ++NETSYNC.seq, sa: NETSYNC.sa, mx: 0, my: 0, ax: e ? q2(e.aimX) : 1, ay: e ? q2(e.aimY) : 0, hold: -1 });
      if (!B.paused && !B.over) NETSYNC.send({ t: 'pause' });
    } else if (NETSYNC.on && NET.guestReady && !B.over) {
      if (!B.paused) { B.paused = true; B.pausedBy = 0; if (SCENE.pause) { SCENE.pause.sel = 0; SCENE.pause.arm = -1; } }
      const m = NETSYNC.snapMsg(); if (m) NETSYNC.sendFast(m);
    }
  } catch (e) { console.warn('[net] hidden tab', e); }
});
function zaNetWatch() {
  // not on the results (B.over): the other player may hide their tab there; a dead link still ends through PeerJS' close / error, and a
  // rematch makes the watchdog live again (bug-hunt U2)
  const now = performance.now(), live = !!NET.role && !!NET.conn && typeof B !== 'undefined' && !!B && !B.over && !!SCENE && !!SCENE.battle && (NET.role === 'host' ? !!NET.guestReady && NETSYNC.on : NETSYNC.lastQ > 0);
  if (live && !ZN.live) ZN.liveAt = now;
  ZN.live = live;
  if (!live || document.hidden) return;
  const quiet = now - Math.max(ZN.msgAt, ZN.visAt, ZN.liveAt);
  if (quiet > 30000) { netLeave('Connection lost.'); return; }
  if (quiet > 3000 && zaUiNow() - ZT.t > 2200 && !B.paused) {   // the message line, unless a toast or the pause (its own line names who paused) holds it
    const C = zaC(), E = zaEdges(), u = C ? 1 : E.u;
    zaMsgLine(zaPk(`Waiting for ${zaNetFoe()}\u2026`), VW / 2, C ? VH - 37 : E.B - 110 * u, C ? 0.64 : u, Math.min(1, (quiet - 3000) / 200));
  }
}

// ---- the online results (flow R12.1): the guest's first row asks for a rematch ({ t: 'again' }) and then reads "Asked"; the host's
// Rematch gets a badge, "<NAME> WANTS A REMATCH", and the description says so. The host's onlineRematch clears it
{ const ri0 = zaResultItems;
  zaResultItems = function (sc, cfg) {
    const items = ri0.apply(this, arguments);
    if (!NET.role || !items.length) return items;
    const foe = zaNetFoe();
    if (NET.role === 'host') { if (NET.again) items[0] = Object.assign({}, items[0], { desc: [`Fight ${foe} again.`, `${foe} wants a rematch.`] }); }
    else items[0] = NET.asked ? { label: 'Asked', dis: true, desc: `Waiting for ${foe} to start the rematch.` }
      : { label: 'Rematch?', primary: true, desc: `Ask ${foe} for a rematch. The host starts it.`, act: () => { NETSYNC.send({ t: 'again' }); NET.asked = true; } };
    return items;
  };
}
{ const rs0 = zaResults;
  zaResults = function (sc, cfg) {
    const r = rs0.apply(this, arguments);
    if (NET.role === 'host' && NET.again && typeof B !== 'undefined' && B && B.over && sc._rs && !sc.leave && !zaC()) {
      const T = (zaUiNow() - sc._rs.t0) / 1000;
      if (T >= ZR.list) {
        const F = zaFrame(), u = F.u, lab = `${zaNetFoe().toUpperCase()} WANTS A REMATCH`, h = 26 * u, o = { u, fs: 13 * u, track: 0.1, ink: ZA.ink }, w = zaPennantW(h, lab, o);
        ctx.save(); ctx.globalAlpha *= ZA.calm ? 1 : ZA.ease((T - ZR.list) / 0.24); zaPennant(F.X(656) - w - 12 * u, F.Y(404) - h / 2, w, h, ZA.mint, lab, o); ctx.restore();
      }
    }
    return r;
  };
}

// ---- 3D failure (B15, the UI half). window.R3D_ERROR (DEV: 3D never started): the reason on the title and the menu. window.R3D_LOST
// (the GPU device was lost mid-session; until DEV sets it, the device's own lost promise does): a card over everything with Reload,
// and an offline fight pauses under it
function zaNetDevice() {
  const R = window.R3D && R3D.battle && R3D.battle.R, dev = R && R.renderer && R.renderer.backend && R.renderer.backend.device;
  if (!dev || dev === ZN.dev) return;
  ZN.dev = dev;
  if (dev.lost && typeof dev.lost.then === 'function') dev.lost.then(i => { if (!window.R3D_LOST) window.R3D_LOST = { reason: (i && i.reason) || 'unknown', message: (i && i.message) || '' }; });
}
function zaLostCard() {
  const sc = SCENE;
  if (sc && sc.battle && sc.pause && typeof B !== 'undefined' && B && !B.demo && !NET.role && !B.over && !B.paused) { B.paused = true; sc.pause.sel = 0; sc.pause.arm = -1; }
  const C = zaC(), u = C ? 0.6 : zaFrame().u, w = Math.min(VW - 24, 640 * u), h = 268 * u, x = (VW - w) / 2, y = (VH - h) / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(1,14,34,0.7)'; ctx.fillRect(0, 0, VW, VH); hot(0, 0, VW, VH, {});   // nothing under it takes a click
  zaRR(x, y, w, h, 20 * u); ctx.fillStyle = ZA.card3DF; ctx.fill();
  ZI.draw(ctx, 'ph-warning-circle', x + 52 * u, y + 60 * u, 36 * u, '#fff');
  zaTxt('Graphics were reset', x + 84 * u, y + 62 * u, 30 * u, '#fff', 'left', ZA.fB, w - 120 * u);
  zaTxt('The graphics card stopped drawing the 3D view.', x + 36 * u, y + 118 * u, 18 * u, 'rgba(255,255,255,0.8)', 'left', ZA.fBR, w - 72 * u);
  zaTxt('Reload the page to keep playing.', x + 36 * u, y + 146 * u, 18 * u, 'rgba(255,255,255,0.8)', 'left', ZA.fBR, w - 72 * u);
  const bx = x + 36 * u, by = y + h - 88 * u, bw = w - 72 * u, bh = 56 * u;
  zaPrimaryBar(bx, by, bw, bh, 'Reload', { u }); hot(bx, by, bw, bh, { click: () => location.reload() });
  ctx.restore();
  if (INPUT.hit('OK') || INPUT.hit('A')) location.reload();
}
window.zaSysDraw = function () {
  zaNetWatch(); zaNetDevice();
  if (window.R3D_LOST) zaLostCard();
  else if (window.R3D_ERROR && (SCENE === TitleScene || SCENE === MenuScene)) {
    const C = zaC(), E = zaEdges(), u = C ? 1 : E.u;
    zaMsgLine(ZA_NO3D, VW / 2, C ? VH - 37 : E.B - 110 * u, C ? 0.64 : u, 1);
  }
};
// ==== PLAYER OPTIONS ====
// The options a PC release ships with, beyond M.P3's rows (docs/adventure/28-accessibility-options.md §2, §4.2, §6-§8: the arena's share;
// VISUAL-PLAN §1.2-§1.7, visual-menus §6-§7). It sits before SEAMS: its INPUT.poll wrapper is hook 0 of K2's chain (core's poll, then
// the bindings, then NAV and the fight gate), and SEAMS' HUD fade wraps its HUD scale. In order:
//   fixes       bug-hunt V4: a Mega form's missing portrait borrows its base species'
//   flash/shake zaFlashK / zaShakeK: the UI's own white flashes follow Screen flashes, its shakes Screen shake (the 3D's are juice.ts')
//   HUD size    OPTS.hudScale 0.8-1.3: the fight HUD and choose-next draw with zaFrame's unit scaled about the screen's centre
//               (zaHudScaled), so H.L / R / T / B parts keep their edges and centred parts their centre; the head-cam tile follows
//               (ZA_PORTRAIT_RECT comes from the scaled card)
//   text size   OPTS.textSize: on the menu screens (zaFramed, not phones, not the HUD, not key caps) text under 28u grows x1.2 / x1.35,
//               capped at 28u, so rows, chips and cards keep their layout
//   colour      OPTS.cvd 'rg': 28 §7's red-green token swap; shapes beside colour (HP notches, hit marks, the clash meter's YOU / FOE)
//   bindings    STORE 'binds' (only what differs from the defaults), per device: the Controls screen rebinds a row (capture, the swap
//               prompt, reset), a post-pass on core's poll rewrites what the sim reads in a fight (zaBindPass), src/game/input.ts takes
//               lock-on and the pad zoom from window.ZA_BIND, and every key hint reads zaActGlyphs (the HUD's caps, ZA_CTL's rows, prompts)

// ---- bug-hunt V4: a Mega form whose sprite key the sprite table lacks ('0006-1', '0009-1') borrows its base species' portrait, so the
// HUD's party slot, the pause and the results keep a face after Mega Evolution. Portrait only: anims stays empty, so the sim's timings
// (animOf is null either way) and the 2D fallbacks don't change
{ const S = window.SPRITES, D = window.DEX && DEX.species;
  if (S && D) for (const id in D) { const sp = D[id], k = sp && sp.sprite; if (!k || S[k] || !sp.baseSpecies) continue; const b = D[sp.baseSpecies], bs = b && S[b.sprite]; if (bs && bs.portrait) S[k] = { portrait: bs.portrait, anims: {} }; } }

// ---- the UI's flashes and shakes (28 §8): Screen flashes Off drops every white UI flash (the primary bar's press, the HP bar's drop,
// a ring coming ready, choose-next's pick, the Loading VS); Reduced (or reduced motion) softens them to 60%. Screen shake scales the HUD
// card's hit shake and the armed rows' two shakes (0: still)
function zaFlashK() { const f = zaOpt('flash'); return f === 'off' ? 0 : f === 'reduced' || ZA.calm ? 0.6 : 1; }
function zaShakeK() { const v = Number(zaOpt('shake')); return Number.isFinite(v) ? clamp(v > 1 ? v / 10 : v, 0, 1) : 1; }

// ---- HUD size (flow-audit R7; PLAN 782: multiplies the HUD's u). While drawHUD or choose-next draws, zaFrame answers with the unit
// times OPTS.hudScale and its X / Y about the screen's centre (at 100% exactly the frame's own). ZA.hudK is the scale in force (1
// outside), ZA.inHud marks the HUD's draw (text size leaves it alone)
ZA.hudScaleOn = true; ZA.hudK = 1; ZA.inHud = false;
function zaHudScale() { const v = Number(zaOpt('hudScale')); return Number.isFinite(v) ? clamp(Math.round(v * 20) / 20, 0.8, 1.3) : 1; }
function zaHudScaled(fn, self, args, kMax) {
  if (ZA.inHud) return fn.apply(self, args);
  const f0 = zaFrame, k = Math.min(zaHudScale(), kMax ?? 9); ZA.inHud = true; ZA.hudK = k;
  if (k !== 1) zaFrame = function () { const u = Math.min(VW / 1536, VH / 864) * k; return { u, X: v => VW / 2 + (v - 768) * u, Y: v => VH / 2 + (v - 432) * u }; };
  try { return fn.apply(self, args); } finally { zaFrame = f0; ZA.inHud = false; ZA.hudK = 1; }
}
{ const h0 = drawHUD; drawHUD = function () { return zaHudScaled(h0, this, arguments); }; }
// choose-next grows with the HUD only as far as it still fits: its row and AUTO ring inside the screen's width (592u either side of the
// centre, 24u clear of the edge), its title clear of the match panel (which is at the full HUD size); at 100% neither bites
{ const c0 = zaChooseNext; zaChooseNext = function () {
  const u0 = Math.min(VW / 1536, VH / 864), k = zaHudScale(), fit = Math.min((VW / 2 - 24 * u0) / (592 * u0), (VH / 2 - (124 * k + 8) * u0) / (247 * u0));
  return zaHudScaled(c0, this, arguments, Math.max(k < 1 ? k : 1, fit));
}; }
// Settings' HUD size card: a 16:9 sketch of the fight under the slider, the HUD's blocks at the chosen size (the card, the party, the
// move rhombi and rings, the match panel, the timer), so the change reads before a fight
function zaHudPreview(cx, y, w, u, k) {
  const W = Math.min(w - 120 * u, 240 * u), H = W * 9 / 16, x = cx - W / 2, s = W / 1536 * k, L = v => x + v * s, R = v => x + W - v * s, T = v => y + v * s, Bt = v => y + H - v * s;
  ctx.save(); zaRR(x, y, W, H, 8 * u); ctx.fillStyle = 'rgba(1,14,34,0.55)'; ctx.fill(); ctx.clip();
  const g = ctx.createLinearGradient(0, y, 0, y + H); g.addColorStop(0, '#8fd3f0'); g.addColorStop(0.45, '#cfeefa'); g.addColorStop(0.46, '#7fb98a'); g.addColorStop(1, '#4e8a63'); ctx.fillStyle = g; ctx.fillRect(x, y, W, H);
  ctx.fillStyle = 'rgba(1,14,34,0.18)'; ctx.fillRect(x, y, W, H);
  const box = (bx, by, bw, bh, c, r = 2) => { zaRR(bx, by, bw, bh, r * u); ctx.fillStyle = c; ctx.fill(); };
  box(L(48), Bt(228), 96 * s, 96 * s, ZA.pastT, 2); box(L(160), Bt(193), 232 * s, 14 * s, '#fff'); box(L(160), Bt(161), 232 * s, 15 * s, ZA.hpG);
  for (let i = 0; i < 6; i++) box(L(48) + i * 52 * s, Bt(96), 44 * s, 44 * s, i ? 'rgba(255,255,255,0.35)' : ZA.tileOn);
  const mx = R(330), my = Bt(164), hd = 36 * s, Rr = hd + 6 * s / Math.SQRT2;
  for (const [ox, oy] of _zaPosPC) { zaDiamond(mx + ox * Rr, my + oy * Rr, hd); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill(); }
  for (const [dx, r] of [[74, 26], [138, 22]]) { ctx.beginPath(); ctx.arc(R(dx), Bt(90), r * s, 0, 6.283); ctx.fillStyle = 'rgba(1,14,34,0.7)'; ctx.fill(); ctx.lineWidth = Math.max(1, 3 * s); ctx.strokeStyle = '#fff'; ctx.stroke(); }
  box(0 + x, T(36), 420 * s, 40 * s, 'rgba(42,141,176,0.7)'); box(x, T(84), 420 * s, 40 * s, 'rgba(195,69,90,0.7)'); box(R(48) - 90 * s, T(38), 90 * s, 28 * s, 'rgba(237,255,255,0.85)');
  ctx.restore();
  zaRR(x, y, W, H, 8 * u); ctx.lineWidth = Math.max(1, u); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke();
}
// Settings' Colour assist card: under the panels, a sample in the colours now in force: your side and the foe's (YOU / FOE), three HP
// bars at 80 / 40 / 15% (notched while it's on) and a super-effective number with its mark
function zaCvdPreview(cx, y, u) {
  const w = 120 * u, gap = 14 * u, x0 = cx - (2 * 56 * u + 3 * w + 4 * gap) / 2;
  let x = x0;
  for (const [lab, col] of [['YOU', ZA.you], ['FOE', ZA.foe]]) { const pw = 56 * u; zaRR(x, y - 12 * u, pw, 24 * u, 4 * u); ctx.fillStyle = col; ctx.fill(); zaTxt(lab, x + pw / 2, y + u, 12 * u, '#fff', 'center', ZA.fD); x += pw + gap; }
  for (const fr of [0.8, 0.4, 0.15]) { zaHpBar(x, y - 5 * u, w, 10 * u, { fr, chunk: fr, up: fr, flash: 0 }, 0, 0, u); x += w + gap; }
}
{ const p0 = zaSetPanels; zaSetPanels = function (it, st, bx, by, bw, bh, u) { p0.apply(this, arguments); if (it.preview === 'cvd') zaCvdPreview(bx + bw / 2, by + bh - 56 * u, u); }; }
{ const s0 = zaSetSlider; zaSetSlider = function (it, st, bx, by, bw, bh, u) { s0.apply(this, arguments); if (it.preview === 'hud') zaHudPreview(bx + bw / 2, by + 284 * u, bw, u, it.slider.get()); }; }

// ---- text size (28 §6): Standard 1, Large 1.2, Largest 1.35 on the menu screens' text under 28u (headers, values shown large and the
// wide-caps titles are already big), capped at 28u. ZA.tK is set once a frame (zaTextTick, from the poll hook) for the scene on screen
const ZA_TSK = { std: 1, large: 1.2, largest: 1.35 };
ZA.tK = 1; ZA.inGlyph = false;
{ const fD0 = ZA.fD, fB0 = ZA.fB, fBR0 = ZA.fBR;
  const sz = px => { if (ZA.tK === 1 || ZA.inHud || ZA.inGlyph || ZA.tsOff || !(px > 0)) return px; const u = Math.min(VW / 1536, VH / 864), r = px / u; return r >= 28 ? px : Math.min(28, r * ZA.tK) * u; };
  ZA.fD = px => fD0(sz(px)); ZA.fB = px => fB0(sz(px)); ZA.fBR = px => fBR0(sz(px)); }
{ const k0 = zaKeyFace; zaKeyFace = function () { const g = ZA.inGlyph; ZA.inGlyph = true; try { return k0.apply(this, arguments); } finally { ZA.inGlyph = g; } }; }
// the description line (26u, already must-read size) keeps its own steps (26 / 22 / 20u), so a long line still fits instead of an ellipsis
ZA.tsOff = false;
{ const d0 = zaDesc; zaDesc = function () { const g = ZA.tsOff; ZA.tsOff = true; try { return d0.apply(this, arguments); } finally { ZA.tsOff = g; } }; }
function zaTextTick() { const k = ZA_TSK[zaOpt('textSize')] || 1; ZA.tK = k !== 1 && typeof SCENE !== 'undefined' && SCENE && SCENE.zaFramed && !zaC() ? k : 1; }

// ---- colour assist (28 §7: nothing by colour alone). Red-green swaps the foe's coral for orange and the HP ramp's green-yellow-red for
// blue-yellow-orange (src/ reads ZA.foe, ZA.crossOn live: the lock-on ring, the aim arcs, the KO marker follow). Shapes on top while it
// is on (ZA.cvd): HP bars notched at 50% and 20% (zaHpBar), ▲▲ / ✦ / ▼ beside super effective, critical and weak numbers (zaNumMark),
// YOU / FOE on the clash meter, type glyphs for the team rows' move bars. Type colours stay canonical: every type disc carries its glyph
const ZA_CVD = { foe: '#e07b28', foeA: '#e07b28', foeB: '#9a4a12', foeD: '#b8641c', crossOn: '#e07b28', hpG: '#4fb3ff', hpY: '#f5d547', hpR: '#c2401a' };
const ZA_CVD0 = {}; for (const k in ZA_CVD) ZA_CVD0[k] = ZA[k];
ZA.cvd = false;
function zaApplyCvd() {
  const on = zaOpt('cvd') === 'rg'; if (on === ZA.cvd) return;
  ZA.cvd = on; for (const k in ZA_CVD) ZA[k] = on ? ZA_CVD[k] : ZA_CVD0[k];
  _zaGr.clear();   // gradients cached with the old tokens
}
addEventListener('za-opt', e => { if (e.detail && e.detail.k === 'cvd') zaApplyCvd(); });
queueMicrotask(() => { try { zaApplyCvd(); } catch (e) { console.warn('[options] colour assist:', e); } });   // once SEAMS has built OPTS

// ---- bindings (28 §4.2). An input is a KeyboardEvent.code ('KeyQ'), 'Mouse0'-'Mouse4' (left, middle, right, back, forward), a pad
// button 'B0'-'B16' (standard mapping: A B X Y LB RB LT RT View Menu L3 R3 D-pad up down left right, Guide) or a chord 'B6+B7'. Each
// action has up to two inputs; the first is the one Change sets (Pause keeps Esc first and changes its second). fixed: drawn, never
// rebound (the mouse and sticks aim and move; the wheel zooms). when: listed only while its feature is on
const ZA_HOLD_D = 'Hold to fire the moment the cooldown ends. Pressing a little early is buffered.';
const ZA_ACTS = {
  kb: [
    { id: 'up', sec: 'MOVEMENT', label: 'Move forward', def: ['KeyW'], desc: 'Walk the way the camera faces.' },
    { id: 'left', sec: 'MOVEMENT', label: 'Move left', def: ['KeyA'], desc: 'Step to the left.' },
    { id: 'down', sec: 'MOVEMENT', label: 'Move back', def: ['KeyS'], desc: 'Walk back toward the camera.' },
    { id: 'right', sec: 'MOVEMENT', label: 'Move right', def: ['KeyD'], desc: 'Step to the right.' },
    { id: 'look', sec: 'MOVEMENT', label: 'Camera + aim', fixed: { glyphs: ['mouse'], test: ['move'] }, desc: 'Turn the camera. Your moves fire where it points. Click the arena to capture the mouse.' },
    { id: 'lock', sec: 'MOVEMENT', label: 'Lock-on', def: ['Tab', 'Mouse1'], desc: 'Keep the camera on your opponent.' },
    { id: 'zoom', sec: 'MOVEMENT', label: 'Zoom', fixed: { glyphs: ['mouse_scroll'], test: ['scroll'] }, desc: 'Bring the camera closer or move it back.' },
    { id: 'dodge', sec: 'MOVEMENT', label: 'Dodge jump', def: ['Space', 'ShiftLeft'], desc: 'A quick hop out of harm\u2019s way.' },
    { id: 'm1', sec: 'BATTLE', label: 'Move 1', def: ['Mouse0'], desc: ZA_HOLD_D }, { id: 'm2', sec: 'BATTLE', label: 'Move 2', def: ['Mouse2'], desc: ZA_HOLD_D },
    { id: 'm3', sec: 'BATTLE', label: 'Move 3', def: ['KeyQ'], desc: ZA_HOLD_D }, { id: 'm4', sec: 'BATTLE', label: 'Move 4', def: ['KeyE'], desc: ZA_HOLD_D },
    ...[1, 2, 3, 4, 5, 6].map(n => ({ id: 's' + n, sec: 'BATTLE', label: 'Swap to slot ' + n, def: ['Digit' + n, 'Numpad' + n], desc: `Switch to the Pok\u00E9mon in party slot ${n}.` })),
    { id: 'mega', sec: 'BATTLE', label: 'Mega Evolve', def: ['KeyF'], desc: 'Mega Evolve when your Pok\u00E9mon holds its Mega Stone.' },
    { id: 'pause', sec: 'SYSTEM', label: 'Pause', def: ['Escape', 'KeyP'], lock0: true, desc: 'Pause the fight and open the menu. Esc always pauses too.' },
    { id: 'help', sec: 'SYSTEM', label: 'Show controls', def: ['KeyH'], when: () => !!ZA.ctlHold, desc: 'Hold to see these controls over the fight. It keeps running. F1 works too.' },
  ],
  pad: [
    { id: 'move', sec: 'MOVEMENT', label: 'Move', fixed: { glyphs: ['xbox_ls'], test: ['ls'] }, desc: 'Walk and run around the arena.' },
    { id: 'look', sec: 'MOVEMENT', label: 'Camera + aim', fixed: { glyphs: ['xbox_rs'], test: ['rs'] }, desc: 'Turn the camera. Your moves fire where it points.' },
    { id: 'lock', sec: 'MOVEMENT', label: 'Lock-on', def: ['B11'], desc: 'Keep the camera on your opponent.' },
    { id: 'zin', sec: 'MOVEMENT', label: 'Zoom in', def: ['B12'], desc: 'Bring the camera closer while you hold it.' },
    { id: 'zout', sec: 'MOVEMENT', label: 'Zoom out', def: ['B13'], desc: 'Move the camera back while you hold it.' },
    { id: 'dodge', sec: 'MOVEMENT', label: 'Dodge jump', def: ['B4'], desc: 'A quick hop out of harm\u2019s way.' },
    { id: 'm1', sec: 'BATTLE', label: 'Move 1', def: ['B0'], desc: ZA_HOLD_D }, { id: 'm2', sec: 'BATTLE', label: 'Move 2', def: ['B1'], desc: ZA_HOLD_D },
    { id: 'm3', sec: 'BATTLE', label: 'Move 3', def: ['B2'], desc: ZA_HOLD_D }, { id: 'm4', sec: 'BATTLE', label: 'Move 4', def: ['B3'], desc: ZA_HOLD_D },
    { id: 'wheel', sec: 'BATTLE', label: 'Swap wheel', def: ['B5'], desc: 'Hold it and point the right stick at a Pok\u00E9mon, then let go to switch.' },
    { id: 'mega', sec: 'BATTLE', label: 'Mega Evolve', def: ['B6+B7'], desc: 'Mega Evolve when your Pok\u00E9mon holds its Mega Stone.' },
    { id: 'pause', sec: 'SYSTEM', label: 'Pause', fixed: { glyphs: ['xbox_start'], test: ['menu'] }, desc: 'Pause the fight and open the menu. Start always pauses.' },
    { id: 'help', sec: 'SYSTEM', label: 'Show controls', def: ['B8'], when: () => !!ZA.ctlHold, desc: 'Hold to see these controls over the fight. It keeps running.' },
  ],
};
// refused at capture: the browser's own keys and the pad's Start / Guide (28 §4.2); Esc cancels a capture; F1 always shows the controls
const ZA_RESERVED = new Set(['F1', 'F5', 'F11', 'F12', 'ContextMenu', 'PrintScreen', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight', 'Fn']);
const ZA_PAD_G = ['xbox_a', 'xbox_b', 'xbox_x', 'xbox_y', 'xbox_lb', 'xbox_rb', 'xbox_lt', 'xbox_rt', 'xbox_back', 'xbox_start', 'xbox_l3', 'xbox_r3', 'xbox_dup', 'xbox_ddown', 'xbox_dleft', 'xbox_dright', 'xbox_guide'];
const ZA_PAD_T = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'l3', 'r3', 'dup', 'ddown', 'dleft', 'dright', 'guide'];
const ZA_PAD_N = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Guide'];
for (const [k, v] of Object.entries({ xbox_l3: ['stick', 'L3'], xbox_r3: ['stick', 'R3'], xbox_dup: ['ico', null, 'arrow-up'], xbox_ddown: ['ico', null, 'arrow-down'], xbox_dleft: ['ico', null, 'arrow-left'],
  xbox_dright: ['ico', null, 'arrow-right'], xbox_guide: ['ico', null, 'game-controller'], mouse_b4: ['key', 'MB4', null, 1.7], mouse_b5: ['key', 'MB5', null, 1.7], key_h: ['key', 'H'] })) if (!ZK[k]) ZK[k] = v;
// key caps for any code: the kit's own names where they exist (so their pressed states hold), a letter or digit cap, else a labelled cap
const ZA_KC = { Space: 'key_space', ShiftLeft: 'key_shift', Enter: 'key_enter', Delete: 'key_delete', Tab: 'key_tab', Escape: 'key_esc', F2: 'key_f2', ArrowUp: 'key_up', ArrowDown: 'key_down', ArrowLeft: 'key_left', ArrowRight: 'key_right', ControlLeft: 'key_ctrl' };
const ZA_KLAB = { ShiftRight: 'R-SHIFT', Backspace: 'BKSP', CapsLock: 'CAPS', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', IntlBackslash: '\\', Semicolon: ';', Quote: '\'', Comma: ',', Period: '.', Slash: '/',
  Insert: 'INS', Home: 'HOME', End: 'END', PageUp: 'PGUP', PageDown: 'PGDN', NumpadAdd: 'NUM+', NumpadSubtract: 'NUM-', NumpadMultiply: 'NUM*', NumpadDivide: 'NUM/', NumpadDecimal: 'NUM.', NumpadEnter: 'NUM\u21B5' };
const ZA_KNAME = { Space: 'Space', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', Enter: 'Enter', Tab: 'Tab', Escape: 'Esc', Delete: 'Delete', Backspace: 'Backspace', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
const ZB = { kb: {}, pad: {}, n: 0, mv: false, cap: null, swap: null, layout: null, mb: [false, false, false, false, false] };
function zaKeyGlyph(code) {
  if (ZA_KC[code]) return ZA_KC[code];
  const m = /^Key([A-Z])$/.exec(code) || /^Digit(\d)$/.exec(code);
  if (m) { const n = 'key_' + m[1].toLowerCase(); if (!ZK[n]) ZK[n] = ['key', m[1]]; return n; }
  const n = 'kc_' + code;
  if (!ZK[n]) { const np = /^Numpad(\d)$/.exec(code), lab = np ? 'NUM' + np[1] : /^F\d{1,2}$/.test(code) ? code : ZA_KLAB[code] || code.replace(/(Left|Right)$/, '').toUpperCase().slice(0, 5); ZK[n] = ['key', lab, null, lab.length <= 1 ? 1 : Math.min(2.6, 0.9 + lab.length * 0.3)]; }
  return n;
}
const zaInGlyphs = (inp, dev) => !inp ? [] : dev === 'pad' ? inp.split('+').map(b => ZA_PAD_G[+b.slice(1)] || '').filter(Boolean)
  : /^Mouse\d$/.test(inp) ? [['mouse_left', 'mouse_mid', 'mouse_right', 'mouse_b4', 'mouse_b5'][+inp[5]]].filter(Boolean) : [zaKeyGlyph(inp)];
const zaInTests = (inp, dev) => !inp ? [] : dev === 'pad' ? inp.split('+').map(b => ZA_PAD_T[+b.slice(1)]).filter(Boolean) : /^Mouse\d$/.test(inp) ? [['lmb', 'mmb', 'rmb', 'mb3', 'mb4'][+inp[5]]] : [inp];
function zaInName(inp, dev) {
  if (!inp) return '';
  if (dev === 'pad') return inp.split('+').map(b => ZA_PAD_N[+b.slice(1)] || b).join(' + ');
  if (/^Mouse\d$/.test(inp)) return ['Left click', 'Middle click', 'Right click', 'Mouse back', 'Mouse forward'][+inp[5]] || inp;
  if (ZA_KNAME[inp]) return ZA_KNAME[inp];
  const g = ZK[zaKeyGlyph(inp)], l = g && g[1]; return l ? (l.length > 2 && !/^(F\d+|NUM.*)$/.test(l) ? l[0] + l.slice(1).toLowerCase() : l) : inp;
}
const zaActIns = (id, dev) => (ZB[dev] && ZB[dev][id]) || [];
const zaActDef = (id, dev) => ZA_ACTS[dev].find(a => a.id === id);
// the glyph names of an action's inputs (chords spelled out), the HUD's and the hints' one source
function zaActGlyphs(id, dev) { const a = zaActDef(id, dev); if (a && a.fixed) return a.fixed.glyphs; const o = []; for (const i of zaActIns(id, dev)) o.push(...zaInGlyphs(i, dev)); return o; }
const zaActName = (id, dev) => zaInName(zaActIns(id, dev).find(i => !(id === 'pause' && i === 'Escape')) || zaActIns(id, dev)[0], dev);
const zaActNames = (id, dev) => zaActIns(id, dev).map(i => zaInName(i, dev)).join(' \u00B7 ');
// a short keyboard label (the party tiles' corner digits, the swap ring's word): a cap's own text, else nothing
function zaActLabel(id) { const i = zaActIns(id, 'kb')[0]; if (!i || /^Mouse/.test(i)) return ''; const g = ZK[zaKeyGlyph(i)], l = g && g[1]; return l && l.length <= 4 ? l : ''; }
// the swap ring's word: "1-6" while the six keys run in order on one row of digits (or the numpad), else the first one's key and an
// ellipsis (each party tile shows its own key in its corner)
function zaSwapWord() {
  const L = [1, 2, 3, 4, 5, 6].map(n => zaActIns('s' + n, 'kb')[0] || ''), run = L.every((c, i) => c === 'Digit' + (i + 1)) || L.every((c, i) => c === 'Numpad' + (i + 1));
  const a = zaActLabel('s1'), b = zaActLabel('s6'); return run && a && b ? a + '-' + b : a ? a + '\u2026' : '';
}
const zaSameIns = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);
function zaBindChanged() { let n = 0; for (const dev of ['kb', 'pad']) for (const a of ZA_ACTS[dev]) if (a.def && !zaSameIns(zaActIns(a.id, dev), a.def)) n++; return n; }
// load: a saved list that isn't strings, holds an input twice on its device or drops Pause's Esc is refused (that device's defaults)
function zaBindLoad() {
  const s = STORE.get('binds', null);
  for (const dev of ['kb', 'pad']) {
    const o = {}, seen = new Set(); let ok = true;
    for (const a of ZA_ACTS[dev]) {
      if (!a.def) continue;
      const v = s && typeof s === 'object' && s[dev] && s[dev][a.id];
      const L = Array.isArray(v) && v.length <= 2 && v.every(x => typeof x === 'string' && x.length > 0 && x.length < 24) ? v.slice() : a.def.slice();
      if (a.lock0 && L[0] !== a.def[0]) ok = false;
      for (const x of L) { if (seen.has(x)) ok = false; seen.add(x); }
      o[a.id] = L;
    }
    ZB[dev] = ok ? o : Object.fromEntries(ZA_ACTS[dev].filter(a => a.def).map(a => [a.id, a.def.slice()]));
  }
  zaBindApply();
}
function zaBindSave() {
  const o = { v: 1, kb: {}, pad: {} };
  for (const dev of ['kb', 'pad']) for (const a of ZA_ACTS[dev]) if (a.def && !zaSameIns(zaActIns(a.id, dev), a.def)) o[dev][a.id] = zaActIns(a.id, dev).slice();
  STORE.set('binds', o); zaBindApply();
}
// after any change: the HUD's move caps (and render.js's, which the editor reads) and the pad rhombi's places, the caps' pressed
// states, and whether the fight's post-pass has anything to rewrite
const ZA_PRESS0 = Object.assign({}, ZA_PRESS);
function zaBindApply() {
  ZB.n = zaBindChanged();
  ZB.mv = ['up', 'left', 'down', 'right'].some(id => !zaSameIns(zaActIns(id, 'kb'), zaActDef(id, 'kb').def));
  for (let i = 0; i < 4; i++) {
    const kg = zaActGlyphs('m' + (i + 1), 'kb')[0] || '', pg = zaActGlyphs('m' + (i + 1), 'pad')[0] || '';
    _zaPcI[i] = kg; _zaPadI[i] = pg;
    if (typeof PC_ICONS !== 'undefined') PC_ICONS[i] = kg; if (typeof PAD_ICONS !== 'undefined') PAD_ICONS[i] = pg;
  }
  // a move on a face button sits where that button is (A bottom, B right, X left, Y top); the rest keep their own place, or the next free
  const DEF = [[0, 1], [1, 0], [-1, 0], [0, -1]], FACE = { B0: [0, 1], B1: [1, 0], B2: [-1, 0], B3: [0, -1] }, used = new Set(), pos = [];
  for (let i = 0; i < 4; i++) { const f = FACE[zaActIns('m' + (i + 1), 'pad')[0]]; if (f && !used.has(String(f))) { pos[i] = f; used.add(String(f)); } }
  for (let i = 0; i < 4; i++) if (!pos[i]) { pos[i] = !used.has(String(DEF[i])) ? DEF[i] : DEF.find(q => !used.has(String(q))); used.add(String(pos[i])); }
  for (let i = 0; i < 4; i++) _zaPosPad[i] = pos[i];
  for (const k in ZA_PRESS) delete ZA_PRESS[k]; Object.assign(ZA_PRESS, ZA_PRESS0);
  const drive = { m1: 'M1', m2: 'M2', m3: 'M3', m4: 'M4', dodge: 'DODGE', mega: 'MEGA', s1: 'S1', s2: 'S2', s3: 'S3', s4: 'S4', s5: 'S5', s6: 'S6' };
  for (const id in drive) for (const g of zaActGlyphs(id, 'kb')) if (/^(key_|kc_)/.test(g)) ZA_PRESS[g] = drive[id];
}
// the keyboard's own labels (an AZERTY player sees A Z on the Q W positions), where the browser offers the layout map
try { navigator.keyboard && navigator.keyboard.getLayoutMap && navigator.keyboard.getLayoutMap().then(m => {
  ZB.layout = m; let n = 0;
  m.forEach((ch, code) => { if (!/^(Key[A-Z]|Digit\d)$/.test(code) || !ch || ch.length !== 1) return; const g = ZK[zaKeyGlyph(code)], L = ch.toUpperCase(); if (g && g[0] === 'key' && g[1] && g[1].length === 1 && g[1] !== L) { g[1] = L; n++; } });
  if (n) _zaIconC.clear();
}).catch(() => {}); } catch { }

// ---- raw input. The mouse's five buttons from the window's capture phase (core counts every button but the right one as the left, and
// input.ts swallows the middle one); a bound side button keeps the browser from going back or forward in a fight
const zaInFight = () => typeof SCENE !== 'undefined' && !!SCENE && !!SCENE.battle;
const zaBoundKb = inp => ZA_ACTS.kb.some(a => a.def && zaActIns(a.id, 'kb').includes(inp));
addEventListener('mousedown', e => {
  const b = e.button; if (b >= 0 && b < 5) ZB.mb[b] = true;
  const C = ZB.cap;
  if (C) { e.preventDefault(); e.stopImmediatePropagation(); if (C.dev === 'kb' && C.armM && b >= 0 && b < 5) zaCapGot('Mouse' + b); return; }
  if ((b === 3 || b === 4) && zaInFight() && zaBoundKb('Mouse' + b)) e.preventDefault();
}, true);
addEventListener('mouseup', e => {
  const b = e.button; if (b >= 0 && b < 5) ZB.mb[b] = false;
  if (ZB.cap && !e.buttons) ZB.cap.armM = true;
  if ((b === 3 || b === 4) && (ZB.cap || (zaInFight() && zaBoundKb('Mouse' + b)))) e.preventDefault();
}, true);
addEventListener('blur', () => { ZB.mb.fill(false); });
// a bound key that starts a browser action (/, ', Backspace, F-keys) does nothing else in a fight
addEventListener('keydown', e => {
  const C = ZB.cap;
  if (C) {   // capturing: the key is the binding (or Esc, the cancel); it never reaches the game
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat || !e.code) return;
    if (e.code === 'Escape') { zaCapEnd(false); return; }
    if (C.dev !== 'kb') return;   // the controller tab binds the pad's buttons (Esc still cancels)
    if (ZA_RESERVED.has(e.code)) { zaToast(e.code === 'F1' ? 'F1 always shows the controls.' : 'The browser uses this key.'); zaSfx('deny'); return; }
    zaCapGot(e.code); return;
  }
  if (zaInFight() && e.code && e.code !== 'Escape' && !ZA_RESERVED.has(e.code) && zaBoundKb(e.code)) e.preventDefault();
}, true);
function zaInKb(inp) {
  if (inp.charCodeAt(0) === 77 && /^Mouse\d$/.test(inp)) { const b = +inp[5]; return b === 0 ? !!MOUSE.down && ZB.mb[0] : b === 2 ? !!MOUSE.downR : !!ZB.mb[b]; }
  return !!KEYS[inp];
}
function zaPadsStd() { const all = (INPUT.pads || []).filter(Boolean), std = all.filter(p => p.mapping === 'standard'); return std.length ? std : all; }
const zaPadBtn = (i, P) => P.some(p => p.buttons && p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5));
const zaInPad = (inp, P) => P.length > 0 && inp.split('+').every(b => zaPadBtn(+b.slice(1), P));
function zaActHeld(id) {
  for (const i of zaActIns(id, 'kb')) if (zaInKb(i)) return true;
  const P = zaPadsStd(); for (const i of zaActIns(id, 'pad')) if (zaInPad(i, P)) return true;
  return false;
}
// any fight input still down, as bound (the results' gate, flow R1)
const ZA_FIGHT_ACTS = ['m1', 'm2', 'm3', 'm4', 'dodge', 'mega', 's1', 's2', 's3', 's4', 's5', 's6'];
function zaFightBoundHeld() { if (!ZB.n) return false; for (const id of ZA_FIGHT_ACTS) if (zaActHeld(id)) return true; return false; }

// ---- the fight's post-pass (hook 0 of K2's poll chain): in a fight, with any binding changed, the bits the sim reads are rebuilt from
// the bindings (28 §4.2: M1-M4, DODGE, MEGA, S1-S6, START, RB for the pad's swap wheel, and mx / my when the move keys moved), plus
// LOCK / ZIN / ZOUT for input.ts (window.ZA_BIND). Touch keeps its own buttons (touch.js names them as the pad's). Untouched: nothing
// is written. Menus (the pause, the results) read OK, BACKK and INPUT.menu, which stay core's
function zaBindPass(I) {
  if (!ZB.n || !zaInFight()) return;
  const c = I.cur, P = zaPadsStd(), T = window.TOUCH && TOUCH.on ? TOUCH.h : null;
  const k = id => { for (const x of zaActIns(id, 'kb')) if (zaInKb(x)) return true; return false; };
  const p = id => { if (P.length) for (const x of zaActIns(id, 'pad')) if (zaInPad(x, P)) return true; return false; };
  const t = n => !!(T && T[n]);
  c.M1 = k('m1') || p('m1') || t('A'); c.M2 = k('m2') || p('m2') || t('B'); c.M3 = k('m3') || p('m3') || t('X'); c.M4 = k('m4') || p('m4') || t('Y');
  c.DODGE = k('dodge') || p('dodge') || t('LB');
  c.MEGA = k('mega') || p('mega') || t('MEGA');
  for (let i = 1; i <= 6; i++) c['S' + i] = k('s' + i) || (!!T && !!KEYS['Digit' + i]);   // touch's party taps press the digit
  c.START = !!KEYS.Escape || k('pause') || zaPadBtn(9, P) || t('START');
  c.RB = p('wheel') || t('RB');
  c.LOCK = k('lock') || p('lock'); c.ZIN = p('zin'); c.ZOUT = p('zout');
  if (ZB.mv) {
    const dz = v => Math.abs(v) < 0.22 ? 0 : v, ax = i => { let v = 0; for (const q of P) { const a = (q.axes && q.axes[i]) || 0; if (Math.abs(a) > Math.abs(v)) v = a; } return v; };
    let mx = dz(ax(0)) + (k('right') ? 1 : 0) - (k('left') ? 1 : 0), my = dz(ax(1)) + (k('down') ? 1 : 0) - (k('up') ? 1 : 0);
    if (T) { mx += TOUCH.sx || 0; my += TOUCH.sy || 0; }
    const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
    I.mx = mx; I.my = my;
  }
}
// src/game/input.ts reads this once a frame (pollLook): lock-on held / pressed and the pad's zoom, while the bindings drive the fight
window.ZA_BIND = () => {
  const c = INPUT.cur; if (!c || c.LOCK === undefined) return null;
  return { lock: !!c.LOCK, lockHit: !!c.LOCK && !(INPUT.prev && INPUT.prev.LOCK), zoom: (c.ZOUT ? 1 : 0) - (c.ZIN ? 1 : 0) };
};
{ const p0 = INPUT.poll;
  INPUT.poll = function (dt) { const r = p0.call(this, dt); zaTextTick(); zaBindPass(this); zaCapTick(); return r; };
}

// ---- ZA_CTL's rows from the bindings (zaControlRows calls this): a row of several actions shows each one's first input (W A S D, 1-6);
// a row of one action shows all of its inputs
const ZA_CTL_ACT = {
  Move: { kb: ['up', 'left', 'down', 'right'] }, 'Lock-on': { kb: ['lock'], pad: ['lock'] }, Zoom: { pad: ['zin', 'zout'] }, 'Dodge jump': { kb: ['dodge'], pad: ['dodge'] },
  'Move 1': { kb: ['m1'], pad: ['m1'] }, 'Move 2': { kb: ['m2'], pad: ['m2'] }, 'Move 3': { kb: ['m3'], pad: ['m3'] }, 'Move 4': { kb: ['m4'], pad: ['m4'] },
  Swap: { kb: ['s1', 's2', 's3', 's4', 's5', 's6'], pad: ['wheel'] }, 'Mega Evolve': { kb: ['mega'], pad: ['mega'] }, Pause: { kb: ['pause'] }, 'Show controls': { kb: ['help'], pad: ['help'] },
};
function zaCtlBound(label, dev) {
  const m = ZA_CTL_ACT[label], ids = m && m[dev]; if (!ids) return null;
  const many = ids.length > 1, glyphs = [], test = [];
  for (const id of ids) for (const inp of many ? zaActIns(id, dev).slice(0, 1) : zaActIns(id, dev)) { glyphs.push(...zaInGlyphs(inp, dev)); test.push(...zaInTests(inp, dev)); }
  if (label === 'Swap' && dev === 'pad') { glyphs.push('xbox_rs'); test.push('rs'); }
  return { glyphs, test };
}
// the Controls screen's list: one row per action (the move keys and swap slots apart), then the device's Reset
function zaBindRows(dev) {
  const rows = ZA_ACTS[dev].filter(a => !a.when || a.when()).map(a => {
    if (a.fixed) return { sec: a.sec, label: a.label, id: a.id, fixed: true, parts: a.fixed.glyphs.map(g => [g]), glyphs: a.fixed.glyphs, test: a.fixed.test, desc: a.desc };
    const L = zaActIns(a.id, dev);
    return { sec: a.sec, label: a.label, id: a.id, a, parts: L.map(x => zaInGlyphs(x, dev)), glyphs: L.flatMap(x => zaInGlyphs(x, dev)), test: L.flatMap(x => zaInTests(x, dev)), desc: a.desc, changed: !zaSameIns(L, a.def) };
  });
  rows.push({ sec: 'DEFAULTS', label: dev === 'pad' ? 'Reset the controller' : 'Reset keyboard & mouse', reset: true, parts: [], glyphs: [], test: [],
    desc: dev === 'pad' ? 'Put every controller button back as the game ships it.' : 'Put every key and mouse button back as the game ships it.' });
  return rows;
}

// ---- capture (28 §4.2): Change turns the row white with a mint PRESS A KEY (or BUTTON) pennant and a 5 s cue ring. The next key or
// mouse button (keyboard tab), or pad button (controller tab), binds; Esc cancels, and on a pad a 1 s hold of B does (a short press
// binds B). The first press waits until everything held when Change was pressed has been let go. An input another action holds arms
// the row: "Also Move 3. Swap them?" (Enter / A swaps, anything else keeps both as they were)
function zaCapStart(dev, id) {
  ZB.swap = null;
  ZB.cap = { dev, id, t0: performance.now(), armM: !(MOUSE.down || MOUSE.downR || ZB.mb.some(Boolean)), armP: false, pb: [], bT: null };
  zaSfx('cycle');
}
function zaCapEnd(ok) { if (!ZB.cap) return; ZB.cap = null; ZB.eat = true; if (!ok) zaSfx('back'); }
function zaCapGot(inp) {
  const C = ZB.cap; if (!C) return;
  const dev = C.dev, a = zaActDef(C.id, dev), L = zaActIns(C.id, dev), slot = a.lock0 ? 1 : 0;
  ZB.cap = null; ZB.eat = true; ZB.flash = { dev, id: C.id, t: zaUiNow() };
  if (L[slot] === inp) { zaSfx('confirm'); return; }
  const j = L.indexOf(inp);
  if (j >= 0) { if (a.lock0 && j === 0) { zaSfx('deny'); return; } L.splice(j, 1); L.splice(slot, 0, inp); zaBindSave(); zaSfx('confirm'); return; }   // its own other input: moved up
  const o = ZA_ACTS[dev].find(b => b.def && b.id !== C.id && zaActIns(b.id, dev).includes(inp));
  if (o) { ZB.swap = { dev, id: C.id, other: o.id, inp, t: zaUiNow() }; zaSfx('delete'); return; }
  L[slot] = inp; zaBindSave(); zaSfx('confirm');
}
// the swap: this action takes the input; the other takes this one's old input in its place (or just loses it, if there was none)
function zaSwapDo() {
  const S = ZB.swap; if (!S) return; ZB.swap = null;
  const a = zaActDef(S.id, S.dev), A = zaActIns(S.id, S.dev), O = zaActIns(S.other, S.dev), slot = a.lock0 ? 1 : 0, old = A[slot], oi = O.indexOf(S.inp);
  if (oi >= 0) { if (old && !O.includes(old)) O[oi] = old; else O.splice(oi, 1); }
  A[slot] = S.inp; zaBindSave(); zaSfx('confirm'); ZB.flash = { dev: S.dev, id: S.id, t: zaUiNow() };
}
// one row back to its defaults; an action that had taken one of them gives it back (and gets its own defaults if it is left with none)
function zaBindResetRow(dev, id) {
  const a = zaActDef(id, dev); if (!a || !a.def) return;
  ZB[dev][id] = a.def.slice();
  for (const b of ZA_ACTS[dev]) {
    if (!b.def || b.id === id) continue;
    const L = ZB[dev][b.id].filter(x => !a.def.includes(x));
    ZB[dev][b.id] = L.length ? L : b.def.filter(x => !Object.keys(ZB[dev]).some(k => k !== b.id && ZB[dev][k].includes(x)));
  }
  zaBindSave(); zaSfx('cycle'); ZB.flash = { dev, id, t: zaUiNow() };
}
function zaBindResetAll(dev) { for (const a of ZA_ACTS[dev]) if (a.def) ZB[dev][a.id] = a.def.slice(); zaBindSave(); zaSfx('confirm'); zaToast(dev === 'pad' ? 'Controller buttons reset.' : 'Keys and mouse buttons reset.'); }
// once a frame (the poll hook): a pad capture's buttons, and the 5 s timeout
function zaCapTick() {
  if ((ZB.cap || ZB.swap) && typeof SCENE !== 'undefined' && SCENE !== ControlsScene) ZB.cap = ZB.swap = null;   // left the screen mid-change
  const C = ZB.cap; if (!C) return;
  const now = performance.now();
  if (now - C.t0 > 5000 && C.bT == null) { zaCapEnd(false); return; }
  if (C.dev !== 'pad') return;
  const P = zaPadsStd(), down = []; for (let i = 0; i < 17; i++) down[i] = zaPadBtn(i, P);
  if (!C.armP) { if (!down.some(Boolean)) C.armP = true; C.pb = down; return; }
  if (C.bT != null) { if (!down[1]) { C.bT = null; ZB.cap = C; zaCapGot('B1'); return; } if (now - C.bT > 1000) { zaCapEnd(false); return; } }
  for (let i = 0; i < 17; i++) if (down[i] && !C.pb[i]) {
    if (i === 1) { C.bT = now; continue; }
    if (i === 9 || i === 16) { zaToast(i === 9 ? 'Start always pauses.' : 'The system uses this button.'); zaSfx('deny'); continue; }
    C.pb = down; zaCapGot('B' + i); return;
  }
  C.pb = down;
}
zaBindLoad();

// ==== SEAMS (VISUAL-PLAN K2) ====
// Kit: seams, sound, data (docs/improve/PLAN.md UI-4; VISUAL-PLAN §1.8, §1.10, §3.2 K2; docs/ui/premium-game-ui.md A1-A4, B1, B3;
// ui-code-audit #2, #8; bug-audit B01, B13; audio-audit F1, F2, F7). It wraps the final definitions of globals other sections and
// files define, so it stays LAST in this file (NET's section, when it lands, goes right before it). In order:
//   options    window.OPTS (the defaults + STORE 'opts'), zaOpt / zaSetOpt
//   controls   ZA_CTL and zaControlRows(device): the one controls table
//   sound      zaSfx(kind, n, { at, rate, vol }) on Web Audio, through AUDIO.ac and the UI bus ZS.bus (src/audio adopts both); the
//              uiBlip override: UI calls by band, the sim's 9 battle cues passed on untouched; a synthesized contour per action
//              class on top (premium B2: zaSfxLayer, zaTone, zaNoise); opt-in menu rumble (B5: zaHaptic)
//   pointer    the resolveHot override: hover ticks, the arrow over clickables (never the web's hand), no cursor while a pad drives,
//              Back's sound; back to the mouse after 8 px of travel in 150 ms
//   input      the navigator.getGamepads filter (phantom pads), then one INPUT.poll hook chain: the ?uihitch dev stall, ZA.tick, NAV,
//              ZA.lastIn, the fight gate, Back's sound, the confirm's stamp (ZA.okT); ?uinav logs the steps
//   battle     #view3d's za-hold / za-out (zaV3, zaHold, zaV3Reset), the HUD's one fade (ZA_HUDK, ZA.hudT0, ZA.hudOverT), the
//              drawBattleOverlay guard, the fight gate
//   loop       the frame() guard: a throw is logged and toasted and the loop lives on (B01); the toast on every screen, once a frame
//              (zaToastDraw), with the description line stepping aside for it (zaDesc: K1's, until hint() does it itself)

// The UI clock, in ms: K1's ZA.now() once it lands (premium A1), until then this frame's time stamp (core.js lastT), which a frame
// stepped by hand advances exactly as a real one does
const zaClk = () => (typeof ZA.now === 'function' ? ZA.now() : lastT);

// ---- options (flow-audit §5, R7; PLAN §1.4). window.OPTS holds the defaults, then what the player set: STORE 'opts' keeps only the
// keys set, so a later change of default reaches everyone who never touched it, and a saved value that fails its check is dropped
// (bug-audit B09). Lane 3D reads window.OPTS?.x ?? its own default (src/game/input.ts opts(); the keys: src/game/globals.d.ts) and
// writes through zaSetOpt (camera.ts saves the wheel's zoom as camZoom). stickSens has no default on purpose: unset, the pad's look
// speed follows the saved mouse sensitivity (input.ts)
const zaOptNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const ZA_OPT = {   // key: [default, check]
  fov: [62, v => zaOptNum(v, 50, 80)], camZoom: [1, v => zaOptNum(v, 0.7, 1.6)], stickSens: [undefined, v => zaOptNum(v, 0.2, 3)],
  lockMode: ['toggle', v => v === 'toggle' || v === 'hold'], shake: [1, v => zaOptNum(v, 0, 10)],
  flash: [ZA.calm ? 'reduced' : 'full', v => v === 'full' || v === 'reduced' || v === 'off'], rumble: [true, v => typeof v === 'boolean'],
  hudScale: [1, v => zaOptNum(v, 0.5, 2)], intro: ['full', v => v === 'full' || v === 'off'], lights: [4, v => Number.isInteger(v) && v >= 0 && v <= 8],
  gfx: ['auto', v => typeof v === 'string' && v.length > 0 && v.length < 16], fps: [false, v => typeof v === 'boolean'], muteBg: [true, v => typeof v === 'boolean'],
  uiSfx: ['layered', v => v === 'layered' || v === 'plain'], uiRumble: [false, v => typeof v === 'boolean'],   // premium B2, B5
  cvd: ['off', v => v === 'off' || v === 'rg'], textSize: ['std', v => v === 'std' || v === 'large' || v === 'largest'],   // PLAYER OPTIONS (28 §6-§7)
};
// a key no package has declared yet (a later Settings row) keeps any plain value
const zaOptOk = (k, v) => ZA_OPT[k] ? ZA_OPT[k][1](v) : (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)));
function zaOptSaved() { const s = STORE.get('opts', {}), o = {}; if (s && typeof s === 'object' && !Array.isArray(s)) for (const k in s) if (zaOptOk(k, s[k])) o[k] = s[k]; return o; }
{ const o = {}; for (const k in ZA_OPT) if (ZA_OPT[k][0] !== undefined) o[k] = ZA_OPT[k][0];
  window.OPTS = Object.assign(o, zaOptSaved(), window.OPTS || {}); }   // merged: anything already there stays
function zaOpt(k) { const v = window.OPTS[k]; return v !== undefined ? v : ZA_OPT[k] ? ZA_OPT[k][0] : undefined; }
// one option: checked (false: refused, nothing changes), saved, and announced as a window 'za-opt' event, detail { k, v }
function zaSetOpt(k, v) {
  if (!zaOptOk(k, v)) return false;
  window.OPTS[k] = v; STORE.set('opts', Object.assign(zaOptSaved(), { [k]: v }));
  try { dispatchEvent(new CustomEvent('za-opt', { detail: { k, v } })); } catch { }
  return true;
}

// ---- controls (visual-menus §7c; flow-audit R4): one table for the Controls screen, Loading's how-to-fight card, the pause's controls
// card and the hold-H overlay, which read it through zaControlRows (each keeps its own rows until it moves onto this: PLAN §1.4).
// Row: [section, label, keyboard and mouse glyphs, pad glyphs, live test { k: keyboard targets, p: pad parts }, description,
// shown when (optional: a row whose feature hasn't landed stays out of every list)]
// Until K1.1's caps (its 'mouse' kind draws the middle button): the middle click as an MMB cap, so Lock-on and Zoom never share a glyph,
// and the right stick's click as R3, apart from the stick itself (Camera + aim)
for (const [k, v] of Object.entries({ key_h: ['key', 'H'], key_p: ['key', 'P'], mouse_mid: ['key', 'MMB', null, 1.6], xbox_r3: ['stick', 'R3'] })) if (!ZK[k]) ZK[k] = v;
const ZA_CTL_HOLD = 'Hold to fire the moment the cooldown ends. Pressing a little early is buffered.';
const ZA_CTL = [
  ['MOVEMENT', 'Move', ['key_w', 'key_a', 'key_s', 'key_d'], ['xbox_ls'], { k: ['KeyW', 'KeyA', 'KeyS', 'KeyD'], p: ['ls'] }, 'Walk and run around the arena.'],
  ['MOVEMENT', 'Camera + aim', ['mouse'], ['xbox_rs'], { k: ['move'], p: ['rs'] }, 'Turn the camera. Your moves fire where it points. Click the arena to capture the mouse.'],
  ['MOVEMENT', 'Lock-on', ['key_tab', 'mouse_mid'], ['xbox_r3'], { k: ['Tab', 'wheel'], p: ['r3'] }, 'Keep the camera on your opponent. On a pad, press the right stick in.'],
  ['MOVEMENT', 'Zoom', ['mouse_scroll'], ['xbox_dpad'], { k: ['scroll'], p: ['dup', 'ddown'] }, 'Bring the camera closer or move it back. On a pad, D-pad up and down.'],
  ['MOVEMENT', 'Dodge jump', ['key_space', 'key_shift'], ['xbox_lb'], { k: ['Space', 'ShiftLeft'], p: ['lb'] }, 'A quick hop out of harm\u2019s way.'],
  ['BATTLE', 'Move 1', ['mouse_left'], ['xbox_a'], { k: ['lmb'], p: ['a'] }, ZA_CTL_HOLD],
  ['BATTLE', 'Move 2', ['mouse_right'], ['xbox_b'], { k: ['rmb'], p: ['b'] }, ZA_CTL_HOLD],
  ['BATTLE', 'Move 3', ['key_q'], ['xbox_x'], { k: ['KeyQ'], p: ['x'] }, ZA_CTL_HOLD],
  ['BATTLE', 'Move 4', ['key_e'], ['xbox_y'], { k: ['KeyE'], p: ['y'] }, ZA_CTL_HOLD],
  ['BATTLE', 'Swap', ['key_1', 'key_2', 'key_3', 'key_4', 'key_5', 'key_6'], ['xbox_rb', 'xbox_rs'], { k: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'], p: ['rb', 'rs'] }, 'Switch Pok\u00E9mon. On a pad, hold RB and point the right stick.'],
  ['BATTLE', 'Mega Evolve', ['key_f'], ['xbox_lt', 'xbox_rt'], { k: ['KeyF'], p: ['lt', 'rt'] }, 'Mega Evolve when your Pok\u00E9mon holds its Mega Stone.'],
  ['SYSTEM', 'Pause', ['key_esc', 'key_p'], ['xbox_start'], { k: ['Escape', 'KeyP'], p: ['menu'] }, 'Pause the fight and open the menu.'],
  ['SYSTEM', 'Show controls', ['key_h'], ['xbox_back'], { k: ['KeyH'], p: ['view'] }, 'Hold to see these controls over the fight. It keeps running.', () => !!ZA.ctlHold],   // H.P2-P3 sets ZA.ctlHold with its overlay
];
const ZA_CTL_TOUCH = [['Move', 'Left thumb stick'], ['Moves 1-4', 'A, B, X, Y buttons, bottom right'], ['Dodge jump', 'DODGE button'], ['Mega Evolve', 'MEGA button, when it appears'], ['Swap', 'Tap a party icon, bottom left'], ['Pause', 'MENU button, top right']];
// device 'kb' (keyboard and mouse), 'pad' or 'touch'; none: the one in hand. Rows { sec, label, glyphs, test, desc }; touch rows name
// their on-screen control in text (glyphs empty)
function zaControlRows(device) {
  const d = device || (zaTouch() ? 'touch' : INPUT.usingPad ? 'pad' : 'kb');
  if (d === 'touch') return ZA_CTL_TOUCH.map(([label, text]) => ({ sec: '', label, glyphs: [], text, test: null, desc: '' }));
  const pad = d === 'pad';
  // the glyphs and live-test targets follow the player's bindings (PLAYER OPTIONS: zaCtlBound), the table's own where none apply
  return ZA_CTL.filter(r => !r[6] || r[6]()).map(([sec, label, kb, pd, test, desc]) => {
    const b = typeof zaCtlBound === 'function' ? zaCtlBound(label, pad ? 'pad' : 'kb') : null;
    return { sec, label, glyphs: b ? b.glyphs : pad ? pd : kb, test: b ? b.test : pad ? test.p : test.k, desc };
  });
}

// ---- UI sound (VISUAL-PLAN §1.8; premium B1, B3; audio-audit F1, F2). One sample, MOVE_SFX.generic.uiBlip, decoded once: its channels
// summed to mono (the file is left-only, so every UI sound played in the left ear) and started at its first sample above -48 dBFS.
// Each play: buffer source -> gain -> ZS.bus (the UI bus) -> out, on the shared AUDIO.ac, scheduled on ac.currentTime, so pairs, ladders
// and { at } delays land to the sample. src/audio (AU1) adopts both: it routes ZS.bus into its own UI bus, under the SFX slider and the
// limiter. Until the sample has decoded, while the context is locked (no click or key yet) and on file://, AUDIO.play stands in.
// Kinds: one [rate, vol, delay ms, tail cut ms] per voice (§1.8; the volumes are starting values, tuned by ear). Hover is premium B2's
// layer-free row: move's blip at -6 dB with its tail 20 ms shorter, so a sweep of the mouse reads lighter than a step of the pad
// (§4.1 step 8). The other kinds get premium B2's synthesized layers on top (ZA_SFX_LAYER below)
const ZA_SFX = {
  hover: [[1, 0.15, 0, 20]], move: [[1, 0.3]], cycle: [[1.15, 0.35]], tab: [[1.15, 0.35]],
  confirm: [[1.35, 0.5], [1.6, 0.4, 60]], primary: [[1.35, 0.6], [1.6, 0.48, 60]], back: [[0.75, 0.4]],
  deny: [[0.55, 0.45], [0.55, 0.45, 70]], delete: [[0.5, 0.5]], countdown: [[1, 0.5]], go: [[1.35, 0.6], [1.8, 0.6, 60]],
};
// ?uiaudio (or ZS.logOn = true) logs every play: { kind, n, t: UI clock ms, at: context time, web: on the Web Audio path }
const ZS = window.ZS = { buf: null, head: 0, pk: 1, noise: null, bus: null, live: {}, last: {}, jit: {}, bk: false, log: [], logOn: /[?&]uiaudio\b/.test(location.search) };
function zaSfxInit() {
  if (ZS.bus || !/^https?:$/.test(location.protocol) || typeof AudioContext === 'undefined') return;
  try {
    const ac = AUDIO.ac || (AUDIO.ac = new AudioContext({ latencyHint: 'interactive' }));
    ZS.bus = ac.createGain(); ZS.bus.connect(ac.destination);
    const src = window.MOVE_SFX && MOVE_SFX.generic && MOVE_SFX.generic.uiBlip; if (!src) return;
    fetch(src).then(r => { if (!r.ok) throw new Error(r.status + ' ' + src); return r.arrayBuffer(); }).then(a => ac.decodeAudioData(a)).then(b => {
      const n = b.length, m = ac.createBuffer(1, n, b.sampleRate), d = m.getChannelData(0);
      for (let c = 0; c < b.numberOfChannels; c++) { const x = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] += x[i]; }
      let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i]));
      if (pk > 1) for (let i = 0; i < n; i++) d[i] /= pk;   // a true stereo file would sum past full scale
      let i = 0; while (i < n && Math.abs(d[i]) < 0.004) i++;   // the encoder's lead-in: start at the first sample above -48 dBFS
      ZS.head = i < n ? i / b.sampleRate : 0; ZS.pk = Math.min(1, pk) || 1; ZS.buf = m;
    }).catch(e => console.warn('[zaSfx] the UI blip did not decode; AUDIO.play stands in', e));
  } catch (e) { console.warn('[zaSfx]', e); }
}
// a voice's level: the call volume times the SFX slider. With src/audio installed (AUDIO.fx) the slider is on its UI bus instead, and the
// sample takes the engine's measured pre-gain (audio-meta.json brings the 0.5 (L + R) downmix to the reference; this sum is twice that)
function zaSfxGain(vol) {
  if (typeof AUDIO.fx === 'function') { const m = AUDIO.bank && typeof AUDIO.bank.meta === 'function' ? AUDIO.bank.meta(MOVE_SFX.generic.uiBlip) : null; return vol * 0.5 * Math.pow(10, ((m && m[0]) || 0) / 20); }
  const s = Number(AUDIO.vol && AUDIO.vol.sfx); return vol * (Number.isFinite(s) ? clamp(s, 0, 1) : 0.7);
}
// one voice, at context time `when`; cut (ms) ends it that much early, over a 6 ms fade. At most 4 live per kind: a 5th takes the
// oldest's place with a 10 ms fade. false: the Web Audio path isn't ready (no sample, no context, locked)
function zaVoice(kind, rate, vol, when, cut) {
  const ac = AUDIO.ac; if (!ZS.buf || !ZS.bus || !ac || ac.state !== 'running') return false;
  const L = ZS.live[kind] || (ZS.live[kind] = []), now = ac.currentTime;
  for (let i = L.length - 1; i >= 0; i--) if (L[i].end <= now) L.splice(i, 1);
  if (L.length >= 4) {
    const o = L.shift(), t = Math.max(now, o.t0);
    try { o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(0, t + 0.01); o.s.stop(t + 0.01); } catch { }
  }
  const s = ac.createBufferSource(), g = ac.createGain(), t0 = Math.max(now, when), gain = zaSfxGain(vol);
  const full = (ZS.buf.duration - ZS.head) / rate, len = cut > 0 ? Math.max(0.02, full - cut / 1000) : full;
  s.buffer = ZS.buf; s.playbackRate.value = rate; g.gain.value = gain;
  s.connect(g); g.connect(ZS.bus); s.start(t0, ZS.head);
  if (len < full) { g.gain.setValueAtTime(gain, t0 + len - 0.006); g.gain.linearRampToValueAtTime(0, t0 + len); s.stop(t0 + len); }
  const v = { s, g, t0: when, end: t0 + len };
  L.push(v); s.onended = () => { const k = L.indexOf(v); if (k >= 0) L.splice(k, 1); try { g.disconnect(); } catch { } };
  return true;
}
// zaSfx(kind, n, { at, rate, vol }): n is the count's number (3, 2, 1: rate 1.0, 1.1, 1.2); at delays the sound in ms, so it lands on
// its impact frame (premium B3); rate and vol replace the kind's first voice's (a ladder's semitone steps, the end-of-list bump), the
// rest keep their ratio. Hover and move vary their rate by up to 3%, never the same twice running. One sound per kind per 16 ms
function zaSfx(kind, n, o) {
  const P = ZA_SFX[kind]; if (!P) return;
  o = o || {};
  const at = Math.max(0, Number(o.at) || 0), t = zaClk() + at;
  if (Math.abs(t - (ZS.last[kind] ?? -1e9)) < 16) return;
  ZS.last[kind] = t;
  let k = o.rate > 0 ? o.rate / P[0][0] : 1;
  if (kind === 'countdown') k *= 1 + 0.1 * (3 - clamp(Math.round(n) || 3, 1, 3));
  if ((kind === 'hover' || kind === 'move') && !(o.rate > 0)) { let j; do j = (Math.random() * 2 - 1) * 0.03; while (Math.abs(j - (ZS.jit[kind] ?? 1)) < 0.004); ZS.jit[kind] = j; k *= 1 + j; }
  const kv = o.vol >= 0 ? o.vol / P[0][1] : 1, ac = AUDIO.ac;
  if (kind === 'back') ZA.backT = t;   // Back's lime bar answers in the frame of its sound (premium D2)
  if (kind === 'primary' && !at) zaHaptic('primary');
  zaSfxLayer(kind, P[0][1] * kv, at);
  if (ZS.logOn) { ZS.log.push({ kind, n, t, at: ac ? ac.currentTime + at / 1000 : null, web: !!(ZS.buf && ac && ac.state === 'running') }); if (ZS.log.length > 200) ZS.log.shift(); }
  for (const [r, v, d = 0, c = 0] of P) {
    const rate = r * k, vol = v * kv, ms = at + d;
    if (zaVoice(kind, rate, vol, (ac ? ac.currentTime : 0) + ms / 1000, c)) continue;
    const src = window.MOVE_SFX && MOVE_SFX.generic.uiBlip, go = () => AUDIO.play(src, vol, rate);
    if (src) { if (ms > 0) setTimeout(go, ms); else go(); }
  }
}
// ---- one contour per action class (premium B2, rubric A1). At speed the pitched blip alone blurs the classes into one sound, so each
// gets a short synthesized layer on top: confirm and primary go up (a 1.97 kHz sine ting with the second blip: 2 ms attack, 120 ms
// exponential decay, -14 dB), back goes down (a triangle glide 900 -> 600 Hz over 70 ms, -16 dB), deny is a flat double (two 45 ms 220 Hz
// square pulses through a 1.2 kHz low-pass, 70 ms apart, -18 dB), cycle and tab swish (50 ms of band-passed noise, 1.5 -> 4 kHz, -20 dB),
// delete thumps (a 60 Hz sine, 80 ms, -14 dB). Hover and move stay the bare tick. Levels are against the blip's own peak at that call's
// volume; every layer is under 150 ms and above 150 Hz but the thump; all of it through ZS.bus, so the SFX slider and the limiter hold.
// 0 bytes, nothing downloaded, no music. OPTS.uiSfx 'plain' (Settings > Menu sounds: Classic) keeps the §1.8 blip alone, for the A/B.
// Rows: ['tone', f0, f1, dur s, wave, dB, delay ms, env 'exp' | 'flat', low-pass Hz] or ['noise', fc0, fc1, dur s, dB, delay ms]
const ZA_SFX_LAYER = {
  confirm: [['tone', 1970, 1970, 0.12, 'sine', -14, 60, 'exp']], primary: [['tone', 1970, 1970, 0.12, 'sine', -14, 60, 'exp']],
  back: [['tone', 900, 600, 0.07, 'triangle', -16, 0, 'exp']],
  deny: [['tone', 220, 220, 0.045, 'square', -18, 0, 'flat', 1200], ['tone', 220, 220, 0.045, 'square', -18, 70, 'flat', 1200]],
  cycle: [['noise', 1500, 4000, 0.05, -20, 0]], tab: [['noise', 1500, 4000, 0.05, -20, 0]],
  delete: [['tone', 60, 60, 0.08, 'sine', -14, 0, 'exp']],
};
const zaDb = d => Math.pow(10, d / 20);
function zaSfxLayer(kind, vol, at) {
  const L = ZA_SFX_LAYER[kind], ac = AUDIO.ac;
  if (!L || zaOpt('uiSfx') === 'plain' || !ZS.bus || !ac || ac.state !== 'running') return;
  const ref = zaSfxGain(vol) * ZS.pk, t0 = ac.currentTime + at / 1000;
  try {
    for (const r of L) {
      if (r[0] === 'tone') zaTone(r[1], r[2], r[3], r[4], ref * zaDb(r[5]), t0 + r[6] / 1000, r[7], r[8]);
      else zaNoise(r[1], r[2], r[3], ref * zaDb(r[4]), t0 + r[5] / 1000);
    }
  } catch (e) { if (!ZS.layerErr) { ZS.layerErr = true; console.warn('[zaSfx] layer', e); } }
}
// a tone from f0 to f1 (exponential) over dur s, peak gain, starting at context time `when`: 'exp' decays from a 2 ms attack, 'flat' holds
// and lets go over its last 6 ms. lp: a low-pass in Hz
function zaTone(f0, f1, dur, wave, peak, when, env, lp) {
  const ac = AUDIO.ac, o = ac.createOscillator(), g = ac.createGain(); o.type = wave;
  o.frequency.setValueAtTime(f0, when); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, when + dur);
  g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(peak, when + 0.002);
  if (env === 'flat') { g.gain.setValueAtTime(peak, when + dur - 0.006); g.gain.linearRampToValueAtTime(0, when + dur); }
  else g.gain.exponentialRampToValueAtTime(Math.max(1e-5, peak * 1e-3), when + dur);
  let n = o; if (lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.7; o.connect(f); n = f; }
  n.connect(g); g.connect(ZS.bus); o.start(when); o.stop(when + dur + 0.01);
  o.onended = () => { try { g.disconnect(); if (n !== o) n.disconnect(); o.disconnect(); } catch { } };
}
// band-passed white noise, its centre fc0 -> fc1 over dur s (one 0.2 s noise buffer, made once)
function zaNoise(fc0, fc1, dur, peak, when) {
  const ac = AUDIO.ac;
  if (!ZS.noise) { const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * 0.2), ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; ZS.noise = b; }
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = ZS.noise;
  f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(fc0, when); f.frequency.exponentialRampToValueAtTime(fc1, when + dur);
  const pk = peak * 2.5;   // a band of white noise sits ~8 dB under its full-scale peak
  g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(pk, when + 0.004); g.gain.exponentialRampToValueAtTime(Math.max(1e-5, pk * 1e-3), when + dur);
  s.connect(f); f.connect(g); g.connect(ZS.bus); s.start(when, Math.random() * 0.1); s.stop(when + dur + 0.01);
  s.onended = () => { try { g.disconnect(); f.disconnect(); s.disconnect(); } catch { } };
}
// ---- pad haptics in the menus (premium B5, §6 Q3: off by default). OPTS.uiRumble (Settings > Menu rumble, shown with a pad) and
// Controller rumble both on, and a pad driving: a primary confirm (FIGHT!, Rematch, a team's Battle) weak 0.12 for 25 ms; arming a
// destructive row (Quit, Restart, a team's or a Pokémon's delete) strong 0.25 for 40 ms. Nothing on moves or hover. Through the first pad
// with a vibration actuator (the getGamepads view passes it through)
const ZA_HAPTIC = { primary: [0.12, 0, 25], arm: [0, 0.25, 40] };
function zaHaptic(kind) {
  const f = ZA_HAPTIC[kind]; if (!f || !INPUT.usingPad || !zaOpt('uiRumble') || zaOpt('rumble') === false) return;
  try {
    const p = Array.from((navigator.getGamepads && navigator.getGamepads()) || []).find(q => q && q.connected && q.vibrationActuator);
    if (p) { const r = p.vibrationActuator.playEffect('dual-rumble', { startDelay: 0, duration: f[2], weakMagnitude: f[0], strongMagnitude: f[1] }); if (r && r.catch) r.catch(() => { }); }
    if (ZS.logOn) ZS.log.push({ kind: 'haptic:' + kind, t: zaClk(), pad: !!p });
  } catch { }
}
// The sim's uiBlip(freq, len, type, vol) (battle.js), overridden. Its 9 battle cues pass on untouched (audio-audit F7: src/audio's
// hooks.ts turns them into battle sounds); every other call is a UI sound, mapped by band (§1.8): freq >= 850 confirm (go when len >=
// 0.2), 650-849 cycle, 500-649 move, 250-499 deny, under 250 delete. The count's 3-2-1 blip (P's zaCountdown) is the countdown kind
const zaBattleBlip = (f, l, t, v) =>
  (f === 520 && l === 0.04 && t === 'triangle') || (f === 990 && l === 0.08 && t === 'square') ||   // dodge; a held shot at full charge (updateSide)
  (l === 0.05 && t === 'square' && v === 0.05) ||                                                    // beam clash ticks (clashFx)
  (f === 90 && l === 0.12 && t === 'sawtooth') || (f === 140 && l === 0.08 && t === 'square') ||    // a rock destroyed (hitRock); Stealth Rock (updateHazards)
  (l === 0.06 && t === 'square' && f >= 300 && f < 400) ||                                           // a move with no sound of its own (fireMove)
  (f === 330 && l === 0.35) || (f === 880 && l === 0.25) || (f === 160 && l === undefined);          // Mega start (tryMega) and reveal (megaFlash); a refused swap (doSwap)
{ const blip0 = uiBlip;
  uiBlip = function (freq = 440, len, type, vol) {
    if (zaBattleBlip(freq, len, type, vol)) return blip0.apply(this, arguments);
    if (freq === 700 && len === 0.04 && typeof B !== 'undefined' && B && B.countdown > 0) return zaSfx('countdown', Math.ceil(B.countdown));
    zaSfx(freq >= 850 ? (len >= 0.2 ? 'go' : 'confirm') : freq >= 650 ? 'cycle' : freq >= 500 ? 'move' : freq >= 250 ? 'deny' : 'delete');
  };
}
{ const wake = () => { const ac = AUDIO.ac; if (ac && ac.state === 'suspended') ac.resume().catch(() => { }); };   // the first click or key unlocks it
  addEventListener('pointerdown', wake, true); addEventListener('keydown', wake, true); }

// ---- the pointer (VISUAL-PLAN §1.8, §2.4; premium A4): core.js's resolveHot with four changes.
//   - A hover tick when the mouse enters a new clickable, at least 50 ms apart. One whose centre sits inside the last one, or holds the
//     last one's, is the same target, and the larger of the two stays the reference: a row and the carets inside it are one target. A
//     screen-wide catcher (the title's "click anywhere") is none.
//   - The arrow over clickables, never the web's hand: the hover slab is the affordance.
//   - No OS cursor at all while a pad drives (and hover never moves focus then, as before).
//   - A click on Back (the kit's backButton leaves its left edge in ZA.backL) plays 'back'; so do Esc, B and right-click while a Back is
//     on screen (zaBackSfx, in the poll chain). Backspace stays silent: it also deletes typed text
const ZHV = { r: null, n: -1, t: -1e9 };
const zaPointer = c => { if (cv.style.cursor !== c) cv.style.cursor = c; };
resolveHot = function () {
  const hs = HOT; HOT = [];
  if (INPUT.usingPad) { zaPointer('none'); ZHV.r = null; return; }
  const moved = lastMouse !== MOUSE.x + ',' + MOUSE.y; lastMouse = MOUSE.x + ',' + MOUSE.y;
  for (let i = hs.length - 1; i >= 0; i--) {
    const h = hs[i];
    if (MOUSE.x < h.x || MOUSE.x > h.x + h.w || MOUSE.y < h.y || MOUSE.y > h.y + h.h) continue;
    if (moved) zaHoverTick(h);
    if (moved && h.hover) h.hover();
    if (MOUSE.hit && h.click) { MOUSE.hit = false; if (ZA.backL != null && h.x === ZA.backL) zaSfx('back'); else if (!h.dis) ZA.okT = zaClk(); h.click((MOUSE.x - h.x) / h.w); }
    if (MOUSE.wheel && h.wheel) { h.wheel(MOUSE.wheel); MOUSE.wheel = 0; }
    zaPointer('default');
    return;
  }
  if (moved) ZHV.r = null;
  zaPointer(SCENE && SCENE.battle ? 'crosshair' : 'default');
};
function zaHoverTick(h) {
  if (!h.click || h.dis || (h.w >= VW * 0.9 && h.h >= VH * 0.9)) { ZHV.r = null; return; }
  const p = ZHV.r, inside = (a, b) => a.x + a.w / 2 >= b.x && a.x + a.w / 2 <= b.x + b.w && a.y + a.h / 2 >= b.y && a.y + a.h / 2 <= b.y + b.h;
  const same = !!p && ZHV.n === ZA.sceneN && (inside(h, p) || inside(p, h)), t = zaClk();
  ZHV.r = same && p.w * p.h >= h.w * h.h ? p : { x: h.x, y: h.y, w: h.w, h: h.h }; ZHV.n = ZA.sceneN;
  if (same || t - ZHV.t < 49) return;   // 50 ms apart (49: a 60 Hz frame's rounding)
  ZHV.t = t; zaSfx('hover');
}
// a fight you are playing: not the pause, the results or choose-next (overlays, which free the cursor as battle3d.ts does)
function zaLiveFight() { return typeof SCENE !== 'undefined' && !!SCENE && !!SCENE.battle && typeof B !== 'undefined' && !!B && !B.paused && !B.over && !B.choose; }
// Back to the mouse (premium A4, ui-code #8): 8 CSS px of travel within 150 ms hands the menus back to it in that frame (its glyphs, its
// hover, the arrow); not under pointer lock and not in a live fight (mouse look). A 2-3 px knock of the desk changes nothing
{ const q = [];
  addEventListener('mousemove', e => {
    if (!INPUT.usingPad || document.pointerLockElement || zaLiveFight()) { q.length = 0; return; }
    const t = e.timeStamp; q.push([t, Math.hypot(e.movementX || 0, e.movementY || 0)]);
    while (q.length && t - q[0][0] > 150) q.shift();
    let d = 0; for (const x of q) d += x[1];
    if (d >= 8) { INPUT.usingPad = false; q.length = 0; }
  });
}

// ---- phantom pads (bug-audit B13, the UI half). Some devices rest at ±1 on an axis (HOTAS, wheels, driver and virtual pads, receivers
// with no pad on), and core.js took any axis past 0.5 for a pad in use, every frame: the menus stopped taking the mouse, the cursor was
// never captured, the camera spun. navigator.getGamepads now hands out a view of each pad: an axis counts once it has moved more than
// 0.3 from where it rested when the pad was first seen (a non-standard device's axis that rests far off centre, a trigger or a
// throttle, reads from that rest), and a non-standard device counts only once one of its buttons has been pressed. Everything else
// passes through (vibrationActuator: G1's rumble). Unplugging the last pad hands the menus back to the mouse
const ZPAD = { fn: null, seen: new Map() };
function zaPadView(p) {
  if (!p) return null;
  const key = p.index + '|' + p.id, ax = p.axes || [], bt = p.buttons || [], std = p.mapping === 'standard';
  let s = ZPAD.seen.get(key);
  if (!s) ZPAD.seen.set(key, s = { base: Array.from(ax, v => v || 0), live: [], hit: false });
  if (!s.hit && Array.prototype.some.call(bt, b => b && (b.pressed || b.value > 0.5))) s.hit = true;
  if (!std && !s.hit) return null;
  const axes = Array.from(ax, (v, i) => {
    v = v || 0; const b = s.base[i] || 0;
    if (!s.live[i] && Math.abs(v - b) > 0.3) s.live[i] = true;
    return !s.live[i] ? 0 : !std && Math.abs(b) >= 0.5 ? clamp(v - b, -1, 1) : v;
  });
  return new Proxy(p, { get(t, k) { if (k === 'axes') return axes; const v = Reflect.get(t, k); return typeof v === 'function' ? v.bind(t) : v; } });
}
// installed now and re-applied at the top of every poll, so a getGamepads swapped in later (B13's phantom stub) is filtered too
function zaPadsWrap() {
  const g = navigator.getGamepads;
  if (typeof g !== 'function' || g === ZPAD.fn) return;
  ZPAD.fn = function () { return Array.from(g.call(navigator) || [], p => zaPadView(p)); };
  try { navigator.getGamepads = ZPAD.fn; } catch { }
}
// A device that doesn't count yet doesn't switch the menus to a pad by connecting either. core.js's gamepadconnected handler sets
// INPUT.usingPad, and on window the listeners run in the order they were added, so INPUT.usingPad keeps the value it had before its
// last write, and this listener (added after core's) restores it
{ let v = !!INPUT.usingPad, prev = v;
  Object.defineProperty(INPUT, 'usingPad', { configurable: true, enumerable: true, get() { return v; }, set(x) { prev = v; v = !!x; } });
  addEventListener('gamepadconnected', e => { if (!zaPadView(e.gamepad)) v = prev; });
  addEventListener('gamepaddisconnected', e => {
    const g = e.gamepad; if (g) ZPAD.seen.delete(g.index + '|' + g.id);
    const left = navigator.getGamepads ? Array.from(navigator.getGamepads() || []).filter(p => p && p.connected) : [];
    if (!left.length) INPUT.usingPad = false;
  });
}

// ---- menu navigation (premium A3). Replaces core.js's INPUT.menu (a flat 80 ms repeat after 350 ms; the stick engaged at 0.6 with no
// hysteresis). Keys, the D-pad and the stick share one curve: a step on the press, the first repeat 300 ms later, then 90 ms apart up
// to the 4th, 65 ms up to the 10th, then 50 ms (11 a second, rising to 20 after a second). The stick: a 0.25 radial dead zone; a
// direction engages past 0.55 when its axis is at least 1.3x the other (a 45° diagonal picks nothing) and holds until it falls under
// 0.35, so it can't flicker to another on the way. INPUT.menuFresh marks the step of a press, INPUT.menuRep a repeat
const NAV = { dir: '', t: 0, n: 0 };
INPUT.menuFresh = INPUT.menuRep = false;
function zaNav(I, dt) {
  const b = I.cur; let sx = I.usingPad ? I.mx : 0, sy = I.usingPad ? I.my : 0;
  if (Math.hypot(sx, sy) < 0.25) sx = sy = 0;
  let want = b.UP ? 'up' : b.DOWN ? 'down' : b.LEFT ? 'left' : b.RIGHT ? 'right' : '';   // the D-pad, the arrows, WASD
  if (!want) {
    const ax = Math.abs(sx), ay = Math.abs(sy), vert = NAV.dir === 'up' || NAV.dir === 'down';
    const keep = !!NAV.dir && (vert ? ay > 0.35 && (sy < 0) === (NAV.dir === 'up') : ax > 0.35 && (sx < 0) === (NAV.dir === 'left'));
    want = keep ? NAV.dir : ay > 0.55 && ay >= 1.3 * ax ? (sy < 0 ? 'up' : 'down') : ax > 0.55 && ax >= 1.3 * ay ? (sx < 0 ? 'left' : 'right') : '';
  }
  I.menu = ''; I.menuFresh = I.menuRep = false;
  if (want !== NAV.dir) { NAV.dir = want; NAV.n = 0; NAV.t = 0.3; if (want) { I.menu = want; I.menuFresh = true; } }
  else if (want && (NAV.t -= dt) <= 1e-6) { NAV.n++; NAV.t = Math.max(0, NAV.t + (NAV.n < 4 ? 0.09 : NAV.n < 10 ? 0.065 : 0.05)); I.menu = want; I.menuRep = true; }
}
// the last real input (premium A2): a nav step, a confirm, back, a tab or delete press, a click, the wheel (hover is none). K1.1's
// zaVisit finishes an entrance within 80 ms of it
ZA.lastIn = -1e9;
// the confirm's moment (premium D2): a confirm key or button going down, or a click on a target (resolveHot). The lime chevron thrusts
// from it (zaCursor), the primary bar's glyph presses
ZA.okT = -1e9;
function zaPressStamp(I) { if (I.hit('OK') || I.hit('A')) ZA.okT = zaClk(); }
function zaStampIn(I) { if (I.menu || I.hit('OK') || I.hit('A') || I.hit('BACKK') || I.hit('TABL') || I.hit('TABR') || I.hit('DEL')) ZA.lastIn = zaClk(); }
cv.addEventListener('mousedown', () => { ZA.lastIn = zaClk(); }); cv.addEventListener('wheel', () => { ZA.lastIn = zaClk(); }, { passive: true });
// Back's sound from the keys and the pad: Esc, B or a right-click going down while a Back shows (ZA.backL), outside a live fight
function zaBackSfx(I) {
  const bk = !!(I.cur.B || KEYS.Escape || MOUSE.downR);
  if (bk && !ZS.bk && ZA.backL != null && !zaLiveFight()) zaSfx('back');
  ZS.bk = bk;
}
// The fight gate (ui-code #2): once a menu hands control back to the fight, M1-M4, DODGE and MEGA stay up, this frame and after, until
// every fight button has been let go. The click or A that pressed Resume (or picked the next Pokémon) no longer fires move 1, nor B or a
// right-click move 2. zaGateWatch (the wrapper's update, before and after it) holds it shut for the whole of your pause and of your
// choose-next, so whatever ends them finds no fight button down: Resume, Esc, B, Start, a pick, the auto-pick, and online, where the
// host's resume runs the sim in the same update (onlineBattleUpdate: netResume, then updateBattle) and a guest's arrives with a snapshot
// between frames. Those menus read OK, BACKK, START and INPUT.menu, which the gate never touches. zaGateItems also closes it in the act
// of a pause row that resumed, so it holds when that act runs outside a frame too. ZA.fightGate is true while it holds
ZA.fightGate = false;
const ZA_FIGHT_KEYS = ['M1', 'M2', 'M3', 'M4', 'DODGE', 'MEGA'];
function zaGateFight() { ZA.fightGate = true; for (const k of ZA_FIGHT_KEYS) INPUT.cur[k] = false; }
function zaGateTick(I) {
  if (!ZA.fightGate) return;
  const c = I.cur;
  if (!(c.M1 || c.M2 || c.M3 || c.M4 || c.DODGE || c.MEGA || c.RB)) { ZA.fightGate = false; return; }
  for (const k of ZA_FIGHT_KEYS) c[k] = false;
}
const ZGW = { p: false, c: false };
function zaGateWatch() {
  const b = typeof B !== 'undefined' ? B : null, me = b && b.sides ? meIdx() : 0;
  const p = !!(b && b.paused && (!NET.role || b.pausedBy === me)), c = !!(b && b.choose && b.choose.side === me);   // yours: someone else's resume leaves your held move alone
  if (p || c || (ZGW.p && !(b && b.paused)) || (ZGW.c && !(b && b.choose))) zaGateFight();
  ZGW.p = p; ZGW.c = c;
}
function zaGateItems(items) {
  return items.map(it => !it || typeof it.act !== 'function' ? it : Object.assign({}, it, { act() { const r = it.act.apply(this, arguments); if (typeof B !== 'undefined' && B && !B.paused) zaGateFight(); return r; } }));
}
// One INPUT.poll hook chain (PLAN K2 item 11), in this order: the getGamepads filter, ZA.tick (K1's UI clock, once it lands: it ticks
// once a frame, before anything reads input or draws), core's poll, then NAV (it replaces INPUT.menu), the ZA.lastIn stamp, the fight
// gate and Back's sound. NAV runs on the poll's dt (core's frame dt, clamped to 50 ms as the sim's is)
// Dev hooks (premium §5, gated on the query string, so a normal visit never runs them): ?uihitch=MS busy-waits MS every 90th frame (a
// shader stall on demand: the UI clock must pause through it, A1-A2); ?uinav logs each nav step { t: UI ms, d, rep, fresh } to ZA.navLog (A3)
const ZA_DEV = { hitch: +new URLSearchParams(location.search).get('uihitch') || 0, n: 0, nav: /[?&]uinav\b/.test(location.search) };
if (ZA_DEV.nav) ZA.navLog = [];
function zaDevHitch() { if (ZA_DEV.hitch > 0 && ++ZA_DEV.n % 90 === 0) { const t = performance.now(); while (performance.now() - t < ZA_DEV.hitch) { /* the stall */ } } }
{ const p0 = INPUT.poll;
  INPUT.poll = function (dt) {
    zaPadsWrap();
    zaDevHitch();
    if (typeof ZA.tick === 'function') ZA.tick();
    const r = p0.call(this, dt);
    zaNav(this, dt); zaStampIn(this); zaGateTick(this); zaBackSfx(this); zaPressStamp(this);
    if (ZA_DEV.nav && this.menu) { ZA.navLog.push({ t: Math.round(zaClk()), d: this.menu, rep: this.menuRep, fresh: this.menuFresh }); if (ZA.navLog.length > 400) ZA.navLog.shift(); }
    return r;
  };
}

// ---- the battle's seams. #view3d's classes (za-theme.css): za-hold blurs the frozen fight on the compositor while E's pause shows
// (zaHold, from the BattleScene wrapper; the GPU holds the frame once the HUD is gone, battle3d.ts), za-out fades the fight to the page
// ground as E's exit leaves it (zaLeave). The setScene wrapper (KIT) clears both
function zaV3() { return zaV3.el || (zaV3.el = document.getElementById('view3d')); }
function zaHold(on) { const v = zaV3(); if (v && v.classList.contains('za-hold') !== on) v.classList.toggle('za-hold', on); }
// a scene change: both classes off with no transition (the CSS one would play 200 ms of blur and scale, and 160 ms of fade, on the next
// screen's head-cams). Resume's own way back, za-hold off inside the fight, keeps its 200 ms
function zaV3Reset() {
  const v = zaV3(); if (!v || !(v.classList.contains('za-hold') || v.classList.contains('za-out'))) return;
  v.style.transition = 'none'; v.classList.remove('za-hold', 'za-out'); void v.offsetWidth; v.style.transition = '';
}
// The fight's end: the KO beat keeps the HUD and its floats (the last number, the foe's bar emptying, the "fainted" line); they leave
// once B.endT passes ZA.hudOverT, 0.5 s, so the HUD's 0.25 s fade is done by 0.75, before today's results scrim at 0.8. E.P1 sets
// ZA.hudOverT = 0 when its results start at B.over (endcaps §2.2.4)
ZA.hudOverT = 0.5;
const zaOverOut = b => !!b.over && (b.endT || 0) > ZA.hudOverT;
// The HUD's one fade (VISUAL-PLAN §3.2 K2, §5 O6: the Mega fade, prebattle §5d.4's hold under the count and endcaps §2.2.4's pause and
// results, merged). Out under the Mega cutscene, the pause, the results (zaOverOut), G2's cinematics (ZA_CINE over 0.5) and the count's
// 3 (cd > 2: a fight never opens on a HUD that then leaves). Every new fight (a start, a restart, a rematch) opens on k = 0, and a
// guest's counts as out until its first snapshot lands (NETSYNC.sa, reset per match): it has no count of its own before that, so the
// HUD would show and then leave as the host's 3 arrived. Out over 0.25 s (0.15 s into a pause), back over 0.4 s, sinking 10u as it goes
// (not under reduced motion). It multiplies into H's alpha (drawHUD's A0), so the HUD's 2D layer goes together. The live head-cam can't:
// portrait.ts draws it on the 3D canvas at full strength, so it is off for the whole of any fade (ZA_PORTRAIT_RECT null while k < 1)
// and the card shows its static portrait, fading with the rest; the head-cam takes over again at a full HUD (lane 3D's follow-up:
// portrait.ts scales it by ZA_HUDK, then this keeps the rect while k > 0). zaHudFade advances it once a frame, on the UI clock (a frame
// stepped by hand fades it as a real one does); the BattleScene wrapper calls it before the 3D draws, so the head-cam is already gone
// on a fade's first frame, and drawHUD reads the same k. Publishes window.ZA_HUDK (battle3d.ts holds the paused frame at 0) and
// ZA.hudT0, the UI-clock time the HUD last came back (H's entrance clock)
const ZHF = { k: 1, at: NaN, was: true, b: null };
function zaHudFade() {
  const now = zaClk(); if (now === ZHF.at) return ZHF.k;
  const dt = Number.isNaN(ZHF.at) ? 0 : Math.min(0.1, Math.max(0, (now - ZHF.at) / 1000)); ZHF.at = now;
  const b = typeof B !== 'undefined' && B && !B.demo ? B : null, cd = b ? b.countdown || 0 : 0;
  let k = ZHF.k;
  if (b !== ZHF.b) { ZHF.b = b; k = 0; ZHF.was = false; }
  const pre = !!b && !!b.guest && !(typeof NETSYNC !== 'undefined' && NETSYNC.sa > 0);
  const out = !!b && ((b.mega && !b.mega.done) || b.paused || zaOverOut(b) || (window.ZA_CINE || 0) > 0.5 || cd > 2 || pre);
  if (cd > 2.9) k = 0;
  k = out ? Math.max(0, k - dt / (b.paused ? 0.15 : 0.25)) : Math.min(1, k + dt / 0.4);
  if (k > 0 && !ZHF.was) ZA.hudT0 = now;
  ZHF.was = k > 0; ZHF.k = window.ZA_HUDK = k;
  if (k < 1) window.ZA_PORTRAIT_RECT = null;
  return k;
}
{ const hud1 = drawHUD;
  drawHUD = function () {
    const k = zaHudFade();
    if (k <= 0.001) return;
    ctx.save(); ctx.globalAlpha *= k; if (!ZA.calm && k < 1) ctx.translate(0, (1 - ZA.ease(k)) * 10 * zaFrame().u);
    try { hud1.apply(this, arguments); } finally { ctx.restore(); }
    if (k < 1) window.ZA_PORTRAIT_RECT = null;
  };
}
// Floats belong to the live fight (visual-endcaps §2.2.3; VISUAL-PLAN §1.10 layer 7): under the pause, and at the fight's end from
// ZA.hudOverT, the overlay draws with no B.floats, so no frozen number or word sits beside a menu. R3D.overlay() and the HUD (fading
// out above) still run
{ const o0 = drawBattleOverlay;
  drawBattleOverlay = function () {
    if (typeof B === 'undefined' || !B || !(B.paused || zaOverOut(B))) return o0.apply(this, arguments);
    const f = B.floats; B.floats = [];
    try { return o0.apply(this, arguments); } finally { B.floats = f; }
  };
}

// ---- the frame() guard (bug-audit B01). One throw used to end the requestAnimationFrame chain for good: a frozen frame, no input, a
// reload the only way out. Now it is logged (the first 3 of a run, then once a second), toasted, the 2D context is reset (a save()
// whose restore() never ran kept its clip and alpha), the frame's clicks are dropped and the loop goes on; 20 in a row in a fight leave
// it (online netLeave, offline the main menu). After the scene, NET's system overlays (window.zaSysDraw) and the toast draw on every
// screen; zaToastDraw draws once a frame, as the team screens call it too. ?strict rethrows, for development
{ const td0 = zaToastDraw; let at = NaN; zaToastDraw = function () { if (at === lastT) return; at = lastT; return td0.apply(this, arguments); }; }
// While a toast shows it holds the description's slot (y 754) on every screen, as zaToast intends ("it replaces that frame's
// description", §2.3). The team screens draw theirs before hint() (zaToastDraw clears ZA.descNow), but this guard draws it after the
// scene, so the description line itself steps aside: zaDesc (only hint() calls it) draws nothing for the toast's 2.2 s, then fades back
// in over 200 ms as the toast ends, rather than popping back at full strength. K1 follow-up: hint() does this itself and the wrapper goes
{ const d0 = zaDesc;
  zaDesc = function (s, cx, y, x0, x1, u, a = 1, grow = 1) {
    const age = zaUiNow() - ZT.t, k = !ZT.s ? 1 : age < 2200 ? 0 : Math.min(1, (age - 2200) / 200);
    return d0.call(this, s, cx, y, x0, x1, u, a * k, grow);
  };
}
{ const frame0 = frame, strict = /[?&]strict\b/.test(location.search); let bad = 0;
  frame = function (t) {
    try { frame0(t); bad = 0; }
    catch (e) {
      if (strict) throw e;
      if (bad < 3 || bad % 60 === 0) console.error('[frame] recovered from:', e);
      try { if (ctx !== screenCtx && ctx.reset) ctx.reset(); } catch { }
      ctx = screenCtx; try { if (ctx.reset) ctx.reset(); else ctx.restore(); } catch { }
      MOUSE.hit = MOUSE.hitR = false; MOUSE.wheel = 0;
      zaToast('Something went wrong - recovered (see console)');
      if (++bad >= 20 && typeof SCENE !== 'undefined' && SCENE && SCENE.battle) {
        bad = 0;
        try { if (typeof NET !== 'undefined' && NET.role) netLeave('The match hit an error.'); else setScene(MenuScene); } catch (e2) { console.error('[frame] could not leave the fight:', e2); }
      }
      requestAnimationFrame(frame);
    }
    try {
      ctx = screenCtx; ctx.save(); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none';
      if (typeof window.zaSysDraw === 'function') window.zaSysDraw();
      zaToastDraw();
      ctx.restore();
    } catch (e) { console.error('[frame] overlay:', e); try { if (ctx.reset) ctx.reset(); else ctx.restore(); } catch { } }
  };
  addEventListener('unhandledrejection', e => console.warn('[async] unhandled rejection:', e.reason));
}
zaSfxInit(); zaPadsWrap();

// ---- Profile's 3D trainer, ready before Profile opens (bug hunt P5: its card stood empty ~1-3 s on the first visit, the studio's
// first pipelines compiling one by one in the GPU process, then the body). While the main menu is up, its opaque screen hides the
// 3D canvas: the trainer Profile will show (zaProfile3D, or your own look) is loaded on the studio's turntable, and its frame is
// drawn once inside R3D.warm so every pipeline compiles side by side meanwhile. Again after a fight (the studio lets its models go)
// or once the trainer worn changes. Before the menu's own draw, which paints over the studio's hole in the overlay
const ZA_AHEAD = { key: '', busy: false, t: 0, n: -1 };
function zaProfileAhead() {
  const R = window.R3D, now = performance.now();
  if (!R || !R.warm || !R.trainer || !R.avatar || ZA_AHEAD.busy || zaC()) return;
  // (not while the menu makes its entrance: from 0.7 s into each visit, then at most every 0.25 s while the body loads)
  if (ZA_AHEAD.n !== ZA.sceneN) { ZA_AHEAD.n = ZA.sceneN; ZA_AHEAD.t = now + 700; return; }
  if (now < ZA_AHEAD.t) return;
  const id = zaProfile3D(ProfileScene);
  let look = null;
  if (id === 'custom') { const ix = R.avatar.index(); if (!ix) return; look = R.avatar.resolve(STORE.get('avatar3d', null) || ix.defaultLook); }
  // what the studio holds for it: a fight's load() lets it go, and then it is fetched again
  const keyOf = () => id + '|' + (look ? R.avatar.key(look) : '') + '|' + !!(R.stage && (look ? R.stage.ashow : R.stage.tshow));
  const k = keyOf();
  if (k === ZA_AHEAD.key) return;
  if (k !== ZA_AHEAD.want) { ZA_AHEAD.want = k; ZA_AHEAD.tries = 0; }
  if (++ZA_AHEAD.tries > 40) return;   // (a body that never loads: Profile shows its own fallback)
  ZA_AHEAD.t = now + 250;
  let ok = false;
  try { ZA_AHEAD.busy = true; R.warm(() => { ok = look ? !!R.avatar.show(look, 0, 0, 440, 600, '', 0) : !!R.trainer(id, 0, 0, 440, 600, ''); }).then(() => { if (ok) ZA_AHEAD.key = keyOf(); }, () => {}).finally(() => { ZA_AHEAD.busy = false; }); }
  catch (e) { ZA_AHEAD.busy = false; ZA_AHEAD.key = keyOf(); console.warn('[UI] profile ahead', e); }
}
{
  const draw0 = MenuScene.draw;
  MenuScene.draw = function () { if (!this.st.leave) zaProfileAhead(); return draw0.apply(this, arguments); };
}