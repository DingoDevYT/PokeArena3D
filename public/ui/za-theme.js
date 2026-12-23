// PokeArena 3D: "Legends Z-A" look for the whole canvas UI. Hand-written, NOT generated: tools/import-ui.mjs never touches this file.
// Loaded from index.html after every script in public/ui/ (and before the 3D module). It redefines drawing helpers and scene draw
// functions that the imported originals call by global name, so re-running the importer keeps the theme working.
//
// STYLE SPEC (modelled on the Z-A Link Play menu, the Rewards list and the real-time battle HUD)
//   menus    deep teal-blue gradient, faint diagonal lines, huge faint line-art icons. Rounded rects: dark translucent buttons with a light
//            border; the selected one scales up and gets a bright cyan glowing border. Wide-tracked caps header with a small icon (top left),
//            "(B) Back" bottom right, a one-line description of the selected item bottom centre. Big art cards for Battle / Online.
//   lists    white rounded rows on teal with dark text, teal tags (za_tm style) - done by the colour remap in rrect/text.
//   hud      you: bottom left (type-tinted portrait tile, Lv tag, name, green HP, party row with cyan arrows). Moves: bottom right, a diamond
//            of four rhombus buttons filled with the move's type colour (Switch layout: X top, Y left, A right, B bottom). Foe: Lv tag, name and a
//            thin HP bar floating over its head in 3D. Move callouts: pink (foe) / cyan (you) banners over whoever used it, with a thin timer bar.
//            Timer top right with a clock. Dodge / swap / mega are ring gauges beside the diamond.
//   type     M PLUS Rounded 1c for everything (registered as "Bungee" 800 / "Silkscreen" 700 in za-theme.css so the originals' ctx.font and
//            measureText follow); Barlow Condensed ExtraBold Italic ("ZASplash") for splash / VS / result titles.
//   palette  cyan #7ff6ff accent, foe pink #ff4f78, HP green #3fdc6a, gold #ffd447 for levels, navy #06204a glass.
'use strict';

const ZA = {
  cyan: '#7ff6ff', cyanD: '#27d4e8', pink: '#ff4f78', green: '#3fdc6a', gold: '#ffd447', mute: '#a9c6e6', navy: '#06204a',
  glass: 'rgba(6,32,80,0.55)', line: 'rgba(255,255,255,0.28)', track: 0, desc: '', descNow: '', backFn: null,
  ease: x => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3),
};
if (document.fonts) for (const f of ['800 20px Bungee', '700 20px Silkscreen', '20px ZASplash']) document.fonts.load(f).catch(() => {});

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
    i = new Image(); i.onload = () => { if (typeof _zaBg !== 'undefined') _zaBg.w = 0; }; i.src = base + n + '.svg'; imgs.set(n, i); return i;   // the cached menu background re-bakes once its icons are in
  };
  const tinted = (n, col, px) => {
    const k = n + '|' + col + '|' + px, hit = cache.get(k); if (hit) return hit;
    const i = load(n); if (!i.complete || !i.naturalWidth) return null;
    if (cache.size > 600) cache.clear();
    const cv = document.createElement('canvas'); cv.width = cv.height = px; const g = cv.getContext('2d');
    g.drawImage(i, 0, 0, px, px);
    if (col !== '#fff') { g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, px, px); }
    cache.set(k, cv); return cv;
  };
  // draw glyph `n` centred on (x, y), `size` CSS px square, tinted `col`, onto context g (default: the HUD canvas)
  function draw(g, n, x, y, size, col = '#fff', alpha = 1) {
    const dpr = (typeof DPR === 'number' && DPR) || window.devicePixelRatio || 1, px = Math.max(8, Math.ceil(size * dpr / 4) * 4), t = tinted(n, col, px);
    if (!t) return false;
    if (alpha !== 1) { const a = g.globalAlpha; g.globalAlpha = a * alpha; g.drawImage(t, x - size / 2, y - size / 2, size, size); g.globalAlpha = a; }
    else g.drawImage(t, x - size / 2, y - size / 2, size, size);
    return true;
  }
  return { load, draw, preload: names => names.forEach(load) };
})();
window.ZA_ICONS = ZI;   // ZA_ICONS.draw(ctx, 'ph-eye', x, y, size, '#fff', alpha) for any other canvas code (e.g. the 3D overlay)
ZI.preload(['house', 'clock', 'user', 'users-three', 'gear', 'gift', 'medal', 'globe', 'game-controller', 'mouse-simple', 'mouse-left-click', 'mouse-right-click', 'mouse-scroll', 'list', 'caret-left', 'caret-right', 'arrow-fat-up', 'arrow-fat-down', 'sword', 'horse', 'chat-circle-dots', 'arrow-elbow-down-left', 'arrow-fat-line-up', 'arrow-line-right', 'backspace', 'arrows-out-cardinal', 'squares-four', 'trophy', 'list-bullets', 'eye', 'crosshair', 'pencil-simple', 'trash', 'x', 'caret-up', 'caret-down', 'plus', 'check', 'star', 'copy', 'clipboard-text', 'arrow-left', 'link', 'crown-simple', 'magnifying-glass', 'funnel', 'sort-ascending', 'sort-descending'].map(n => 'ph-' + n)
  .concat(['dodging', 'cycle', 'dna1', 'flame', 'snowflake-1', 'lightning-frequency', 'poison-bottle', 'poison-cloud', 'night-sleep', 'spiral-bloom', 'eye-target'].map(n => 'gi-' + n))
  .concat(['bug', 'dark', 'dragon', 'electric', 'fairy', 'fighting', 'fire', 'flying', 'ghost', 'grass', 'ground', 'ice', 'normal', 'poison', 'psychic', 'rock', 'steel', 'water'].map(n => 'type-' + n)));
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
  key_1: ['key', '1'], key_2: ['key', '2'], key_3: ['key', '3'], key_4: ['key', '4'], key_5: ['key', '5'], key_6: ['key', '6'],
  key_space: ['key', 'SPACE', null, 2.5], key_shift: ['key', null, 'arrow-fat-line-up', 1.7], key_enter: ['key', null, 'arrow-elbow-down-left', 1.7], key_delete: ['key', null, 'backspace', 1.7],
  key_tab: ['key', null, 'arrow-line-right', 1.7], key_esc: ['key', 'ESC', null, 1.6], key_f2: ['key', 'F2', null, 1.4],
  mouse: ['ico', null, 'mouse-simple'], mouse_left: ['ico', null, 'mouse-left-click'], mouse_right: ['ico', null, 'mouse-right-click'], mouse_scroll: ['ico', null, 'mouse-scroll'],
};
const zaKeyRatio = n => { const k = ZK[n]; return !k ? 1 : k[0] === 'bump' ? 1.55 : k[3] || 1; };
iconW = function (name, h) { return ZK[name] ? Math.round(h * zaKeyRatio(name)) : 0; };
function zaKeyFace(kind, label, ico, cx, cy, w, h, col) {   // one glyph, centred on cx, cy, inside a w x h cell
  const fs = h * (label && label.length > 2 ? 0.4 : 0.5);
  ctx.font = `${fs}px Bungee, sans-serif`; ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (kind === 'pad') {
    ctx.beginPath(); ctx.arc(cx, cy, h / 2, 0, 6.283); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = Math.max(1.2, h * 0.07); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillText(label, cx, cy + h * 0.04);
  } else if (kind === 'stick') {
    ctx.beginPath(); ctx.arc(cx, cy, h / 2, 0, 6.283); ctx.fillStyle = '#0b2c62'; ctx.fill(); ctx.lineWidth = Math.max(1.2, h * 0.07); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, h * 0.3, 0, 6.283); ctx.lineWidth = Math.max(1, h * 0.05); ctx.strokeStyle = 'rgba(127,246,255,0.7)'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillText(label, cx, cy + h * 0.04);
  } else if (kind === 'bump') {
    zaRR(cx - w / 2, cy - h * 0.34, w, h * 0.68, h * 0.3); ctx.fillStyle = '#0b2c62'; ctx.fill(); ctx.lineWidth = Math.max(1.2, h * 0.07); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    if (label) { ctx.fillStyle = '#fff'; ctx.font = `${h * 0.4}px Bungee, sans-serif`; ctx.fillText(label, cx, cy + h * 0.03); } else ZI.draw(ctx, 'ph-' + ico, cx, cy, h * 0.5);
  } else if (kind === 'key') {
    const kh = h * 0.84, ky = cy - h * 0.04;
    zaRR(cx - w / 2, ky - kh / 2 + h * 0.08, w, kh, h * 0.2); ctx.fillStyle = '#2a6fb4'; ctx.fill();   // the cap's lower lip
    zaRR(cx - w / 2, ky - kh / 2, w, kh, h * 0.2); ctx.fillStyle = '#f0f8ff'; ctx.fill(); ctx.lineWidth = Math.max(1, h * 0.05); ctx.strokeStyle = '#8fc4ee'; ctx.stroke();
    if (label) { ctx.fillStyle = '#06204a'; ctx.fillText(label, cx, ky + h * 0.03); } else ZI.draw(ctx, 'ph-' + ico, cx, ky, kh * 0.6, '#06204a');
  } else {   // ico: a navy chip with a white Phosphor glyph (mouse, d-pad)
    ctx.beginPath(); ctx.arc(cx, cy, h / 2, 0, 6.283); ctx.fillStyle = '#0b2c62'; ctx.fill(); ctx.lineWidth = Math.max(1.2, h * 0.07); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    ZI.draw(ctx, 'ph-' + ico, cx, cy, h * 0.66);
  }
}
icon = function (name, x, y, h = 32, align = 'center') {
  const k = ZK[name]; if (!k) return 0;
  const gh = h * 0.86, w = h * zaKeyRatio(name), cx = align === 'left' ? x + w / 2 : align === 'right' ? x - w / 2 : x;
  const pad = k[0] === 'pad';
  ctx.save(); zaKeyFace(k[0], k[1], pad ? null : k[2], cx, y, k[0] === 'key' || k[0] === 'bump' ? w - h * 0.14 : gh, gh, pad ? k[2] : null); ctx.restore();
  return w;
};

// ---------- colour remap: the originals hard-code a yellow/pastel palette; translate it once, at the draw call ----------
const _zaMapCache = new Map();
const ZA_TEXT = { '#ffde3b': '#a8fbff', '#ffe36b': ZA.gold, '#7be07b': '#7cf0a4', '#7fd0e8': '#86d4ff', '#ffe7a8': '#d8fbff', '#9ab': ZA.mute, '#aab4c8': '#b9d2ee', '#ccd': '#d4e6fa', '#9aa6c0': ZA.mute, '#ff9a9a': '#ff9db4', '#bfe8ff': '#c8f4ff', '#cde': '#d8eaff', '#9cf': '#a8fbff', '#ffd0d0': '#ffd6de', '#bcd': '#c0d6f0', '#9f9': '#7cf0a4', '#fc9': ZA.gold };
const ZA_FILL = { '#ffde3b': '#ffffff', '#f08a8a': ZA.pink, '#7fd0e8': '#37b8f0', '#b9d3f0': '#12407a', '#22252b': '#06204a', '#5ad25a': '#2fcf86', '#5ad26b': '#2fcf86', '#3a7bd5': '#2f78f0', '#c0392b': '#e2415a', '#1c1f26': '#07254f', '#13151a': '#051a3a', '#111': '#06204a', '#2b3340': '#0e3466', '#8e2a24': '#c0304e', '#b0372e': '#d63a58', '#e03a2e': '#ff4f78' };
const ZA_STROKE = { '#ffde3b': ZA.cyan, '#ffcf3f': ZA.cyan, '#cfe3ff': '#cfe9ff', '#7be07b': '#7cf0a4', '#7fd0e8': '#86d4ff', '#555': '#35557f', '#2a2010': '#06204a', '#ff9a9a': '#ff9db4' };
function zaMap(c, tbl) {
  if (typeof c !== 'string' || c[0] !== '#') return c;
  const k = c + (tbl === ZA_FILL ? 'f' : tbl === ZA_STROKE ? 's' : 't'); let r = _zaMapCache.get(k); if (r !== undefined) return r;
  const lc = c.toLowerCase(), n = lc.length, base = n === 9 ? lc.slice(0, 7) : n === 5 ? lc.slice(0, 4) : lc, suf = n === 9 ? lc.slice(7) : n === 5 ? lc.slice(4) : '';
  r = tbl[lc] || ((tbl[base] || (base === '#ffffff' && suf ? '#d6f0ff' : base)) + suf);
  _zaMapCache.set(k, r); return r;
}

// ---------- shapes ----------
function zaRR(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, h / 2, w / 2))); }
rrect = function (x, y, w, h, r, fill, stroke, lw = 2) {
  fill = zaMap(fill, ZA_FILL); stroke = zaMap(stroke, ZA_STROKE);
  zaRR(x, y, w, h, h < 10 ? Math.min(r, 3) : Math.max(r, 6));
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.lineWidth = Math.min(lw, 3) * 0.85; ctx.strokeStyle = stroke; ctx.stroke(); }
};
// glass slab: dark translucent rounded rect, light border; o.glow = bright selected border
function zaGlass(x, y, w, h, o = {}) {
  zaRR(x, y, w, h, o.r ?? Math.min(16, h * 0.28));
  ctx.fillStyle = o.fill || ZA.glass; ctx.fill();
  if (o.glow) { ctx.save(); ctx.shadowColor = o.glow; ctx.shadowBlur = 16; ctx.lineWidth = 3; ctx.strokeStyle = o.glow; ctx.stroke(); ctx.restore(); }
  else { ctx.lineWidth = 1.5; ctx.strokeStyle = o.line || ZA.line; ctx.stroke(); }
}
function zaDiamond(x, y, hd) { ctx.beginPath(); ctx.moveTo(x, y - hd); ctx.lineTo(x + hd, y); ctx.lineTo(x, y + hd); ctx.lineTo(x - hd, y); ctx.closePath(); }

// ---------- text ----------
text = function (s, x, y, size = 16, color = '#fff', align = 'left', stroke = '#000', font = 'Bungee') {
  if (size < TEXT_MIN) size = TEXT_MIN;
  if (color === '#ffde3b' && align === 'center' && size >= 40 * S() && y < VH * 0.22 && typeof s === 'string') return zaHeader(s);
  ctx.font = `${size}px ${font === 'Silkscreen' ? 'Silkscreen' : 'Bungee'}, "ZA Body", sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.letterSpacing = ZA.track ? ZA.track + 'px' : '0px';
  if (stroke) { ctx.lineWidth = Math.max(2, size / 6); ctx.strokeStyle = 'rgba(2,18,48,0.85)'; ctx.lineJoin = 'round'; ctx.strokeText(s, x, y); }
  ctx.fillStyle = zaMap(color, ZA_TEXT); ctx.fillText(s, x, y);
  if (ZA.track) ctx.letterSpacing = '0px';
};
function zaSplash(s, x, y, size, o = {}) {   // bold condensed italic caps with an outline and glow: the "RANKED BATTLE" look
  ctx.save(); ctx.font = `${size}px ${o.med ? 'ZASplashMed' : 'ZASplash'}, "Arial Narrow", sans-serif`; ctx.textAlign = o.align || 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.letterSpacing = (o.track ?? size * 0.03) + 'px';
  if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = size * 0.35; ctx.lineWidth = size * 0.1; ctx.strokeStyle = o.glow; ctx.strokeText(s, x, y); ctx.shadowBlur = 0; }
  ctx.lineWidth = Math.max(3, size * 0.12); ctx.strokeStyle = o.outline || 'rgba(2,18,48,0.9)'; ctx.strokeText(s, x, y);
  ctx.fillStyle = o.color || '#fff'; ctx.fillText(s, x, y); ctx.restore();
}
const ZA_HEAD = [[/setting/i, 'gear'], [/setup|battle|fight/i, 'sword'], [/profile|trainer|name/i, 'user'], [/team|party|box/i, 'users-three'], [/online|lobby|host|join|room/i, 'globe'], [/control/i, 'game-controller'], [/result|rank|win/i, 'trophy'], [/menu/i, 'house']];
function zaHeader(title) {
  const C = zaC(), s = S(), x = C ? 14 : Math.max(26, VW * 0.04), y = C ? 26 : Math.max(34, 50 * s), fs = C ? 20 : Math.max(20, 28 * s), d = C ? 32 : 36 * s + 6, ic = (ZA_HEAD.find(([re]) => re.test(title)) || [0, 'list-bullets'])[1];
  zaRing(x + d / 2, y, d / 2); ctx.fillStyle = 'rgba(4,28,72,0.55)'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke();
  ZI.draw(ctx, 'ph-' + ic, x + d / 2, y, d * 0.58);
  ZA.track = C ? 2 : 3; text(title.toUpperCase(), x + d + (C ? 10 : 14 * s), y + 1, fs, '#fff', 'left', '#000'); ZA.track = 0;
}
function zaRing(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }

// ---------- background: teal-blue gradient, diagonal hatch, big faint line-art ----------
const _zaBg = { cv: null, w: 0, h: 0 };
const ZA_LINE = { ball: 'ph-sword', gift: 'ph-gift', medal: 'ph-medal', trophy: 'ph-trophy', person: 'ph-user', gear: 'ph-gear', team: 'ph-users-three' };
function zaLineIcon(g, kind, x, y, r, alpha = 0.07) { ZI.draw(g, ZA_LINE[kind], x, y, r * 2, '#fff', alpha); }
function zaBuildBg() {
  const c = _zaBg.cv || (_zaBg.cv = document.createElement('canvas')); c.width = _zaBg.w = Math.ceil(VW); c.height = _zaBg.h = Math.ceil(VH);
  const g = c.getContext('2d'), w = c.width, h = c.height;
  const lg = g.createLinearGradient(0, 0, 0, h); lg.addColorStop(0, '#0b79c4'); lg.addColorStop(0.55, '#0a58a8'); lg.addColorStop(1, '#083278');
  g.fillStyle = lg; g.fillRect(0, 0, w, h);
  let rg = g.createRadialGradient(w * 0.55, h * 0.45, 0, w * 0.55, h * 0.45, Math.max(w, h) * 0.7); rg.addColorStop(0, 'rgba(70,200,255,0.32)'); rg.addColorStop(1, 'rgba(70,200,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h);
  g.save(); g.translate(w / 2, h / 2); g.rotate(-0.62); g.fillStyle = 'rgba(255,255,255,0.045)';
  const L = Math.hypot(w, h); for (let i = -L; i < L; i += 46) g.fillRect(i, -L, 2, L * 2); g.restore();
  zaLineIcon(g, 'ball', w * 0.86, h * 0.2, h * 0.2); zaLineIcon(g, 'gift', w * 0.78, h * 0.72, h * 0.17); zaLineIcon(g, 'medal', w * 0.12, h * 0.78, h * 0.14); zaLineIcon(g, 'trophy', w * 0.42, h * 0.9, h * 0.11);
  const vg = g.createRadialGradient(w / 2, h / 2, h * 0.5, w / 2, h / 2, Math.hypot(w, h) * 0.62); vg.addColorStop(0, 'rgba(0,10,40,0)'); vg.addColorStop(1, 'rgba(0,10,40,0.45)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
}
bgFill = function () {
  window.ZA_PORTRAIT_RECT = null;
  if (!_zaBg.cv || _zaBg.w !== Math.ceil(VW) || _zaBg.h !== Math.ceil(VH)) zaBuildBg();
  ctx.drawImage(_zaBg.cv, 0, 0, VW, VH);
};

// ---------- small widgets used everywhere ----------
const ZA_DESC = {
  Battle: 'Fight a CPU trainer in a real-time arena battle.', Online: 'Battle other players with a public lobby or a private code.', Profile: 'Choose your trainer name and portrait.',
  'Team Builder': 'Build and edit your teams of six.', Settings: 'Camera, audio and controls.', 'Your team': 'Pick which of your saved teams to bring.', 'Lead Pokemon': 'The Pokemon that goes out first.',
  Opponent: 'Choose which trainer you will face.', Difficulty: 'How smart and aggressive the CPU plays.', Arena: 'Where the battle takes place.', 'Starting weather': 'Weather that is active when the battle starts.',
  'FIGHT!': 'Start the battle!', Controls: 'See every button and key.', 'Mouse sensitivity': 'How fast the camera turns with the mouse.', 'Invert camera Y': 'Flip the vertical camera direction.',
  'Music Volume': 'How loud the music is.', 'SFX Volume': 'How loud the sound effects are.', Resume: 'Back to the battle.', Restart: 'Start this battle again.', 'Quit to setup': 'Give up and return to battle setup.',
};
hint = function (s, y) {
  const sc = S(), fs = Math.max(12, 17 * sc), yy = y ?? VH - Math.max(26, 34 * sc);
  if (zaC()) { ZA.descNow = ''; return; }   // phones: no key hints, no descriptions (they only ever collided with the controls)
  if (ZA.descNow) { text(ZA.descNow, VW / 2, yy, fs, '#fff', 'center', '#000'); ZA.descNow = ''; return; }
  if (!s || !s.trim()) return;   // nothing to say: no empty pill (a stray dark dot under Controls and Credits)
  const parts = s.split(/(\bleft\/right\b|\b(?:A|B|X|Y|LB|RB|Delete|F2|Enter|Esc)\b)/).filter(Boolean).map(p => HINT_ICONS[p] || p);
  const w = iconRow(parts, 0, -999, Math.max(24, 28 * sc), Math.max(11, 14 * sc), '#fff', 'left', true);
  zaRR(VW / 2 - w / 2 - 18, yy - 17, w + 36, 34, 17); ctx.fillStyle = 'rgba(4,28,72,0.6)'; ctx.fill();
  iconRow(parts, VW / 2, yy, Math.max(24, 28 * sc), Math.max(11, 14 * sc), '#fff', 'center');
};
backButton = function (fn, opt) {
  if (zaC()) {   // a finger-sized "< Back" pill, bottom right (opt.top: top right, for dense screens)
    const bw = 92, bh = 40, x = VW - bw - 10, y = opt && opt.top ? 6 : VH - bh - 6, hov = overRect(x, y, bw, bh);
    zaGlass(x, y, bw, bh, { r: bh / 2, fill: hov ? 'rgba(30,110,190,0.9)' : 'rgba(4,28,72,0.78)', line: 'rgba(255,255,255,0.55)' });
    ZI.draw(ctx, 'ph-caret-left', x + 22, y + bh / 2, 16, '#fff'); text('Back', x + 38, y + bh / 2 + 1, 15, '#fff', 'left', null);
    hot(x, y, bw, bh, { click: fn }); return;
  }
  const sc = S(), bw = 120 * sc + 20, bh = Math.max(34, 40 * sc), x = VW - bw - Math.max(16, 26 * sc), y = VH - bh - Math.max(10, 18 * sc), hov = overRect(x, y, bw, bh);
  if (hov) { zaRR(x, y, bw, bh, bh / 2); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill(); }
  icon(INPUT.usingPad ? 'xbox_b' : 'key_esc', x + 24 * sc + 4, y + bh / 2, Math.max(24, 28 * sc), 'center');
  text('Back', x + 52 * sc + 8, y + bh / 2 + 1, Math.max(13, 18 * sc), '#fff', 'left', '#000');
  hot(x, y, bw, bh, { click: fn });
};
dangerButton = function (x, y, w, h, label, fn, armed, hover) {
  const s = S(), hov = overRect(x, y, w, h);
  zaGlass(x, y, w, h, { r: 10, fill: armed ? '#ff4f78' : hov ? '#d63a58' : 'rgba(170,30,64,0.85)', line: 'rgba(255,255,255,0.6)' });
  text(label, x + w / 2, y + h / 2 + 1, Math.max(11, 13 * s), '#fff', 'center', null);
  hot(x, y, w, h, { click: fn, hover });
};
hudChip = function (x, y, label, color, h = 22) {   // small rounded tag; type / status / stat-stage tags get a real icon
  ctx.font = `${Math.max(8, h * 0.58)}px Bungee, sans-serif`; ctx.letterSpacing = '0px';
  const ty = zaTypeKey(label), st = !ty && ZA_STATUS_ICON[label], sm = !ty && !st && /^(ATK|DEF|SPA|SPD|SPE|ACC|EVA)([+-]\d+)$/.exec(label);
  const txt = sm ? sm[1] : label, tail = sm ? sm[2].slice(1) : '', up = sm && sm[2][0] === '+', id = h * 0.8, gap = h * 0.2;
  let w = ctx.measureText(txt).width + h * 0.9 + (ty || st ? id + gap - h * 0.1 : 0);
  if (sm) w += id * 0.8 + ctx.measureText(tail).width + gap * 1.5 - h * 0.2;
  zaRR(x, y, w, h, h * 0.36); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.stroke();
  let tx = x + h * 0.45;
  if (ty) { zaTypeBadge(ty, x + h * 0.1 + id / 2 + 1, y + h / 2, id, false); ctx.fillStyle = 'rgba(0,0,0,0.0)'; tx = x + h * 0.1 + id + gap + 1; }
  else if (st) { ZI.draw(ctx, st, x + h * 0.1 + id / 2 + 1, y + h / 2, id * 0.9); tx = x + h * 0.1 + id + gap + 1; }
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, tx, y + h / 2 + 1);
  if (sm) { const ax = tx + ctx.measureText(txt).width + gap + id * 0.35; ZI.draw(ctx, up ? 'ph-arrow-fat-up' : 'ph-arrow-fat-down', ax, y + h / 2, id * 0.8, '#fff'); ctx.fillStyle = '#fff'; ctx.fillText(tail, ax + id * 0.4 + gap * 0.5, y + h / 2 + 1); }
  return w + 5;
};
panel = function (x, y, w, h, title, right) {
  const s = S(); zaGlass(x, y, w, h, { r: 18 * s });
  if (title) { ZA.track = 2; text(title, x + 22 * s, y + 26 * s, Math.max(12, 16 * s), '#fff', 'left', null); ZA.track = 0; ctx.fillStyle = ZA.cyan; zaRR(x + 22 * s, y + 40 * s, 36 * s, 3, 1.5); ctx.fill(); }
  if (right) text(right, x + w - 20 * s, y + 26 * s, Math.max(10, 12 * s), ZA.mute, 'right', null, 'Silkscreen');
};
avatarTile = function (id, x, y, size, ring) {
  const r = Math.max(5, size * 0.16);
  zaRR(x, y, size, size, r); ctx.fillStyle = '#12407a'; ctx.fill();
  ctx.save(); zaRR(x + 1.5, y + 1.5, size - 3, size - 3, r); ctx.clip();
  if (!drawAvatar(id, x + 1.5, y + 1.5, size - 3)) {   // still loading: a faint head-and-shoulders outline, not an empty frame
    const cx = x + size / 2; ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = Math.max(1.5, size * 0.04);
    ctx.beginPath(); ctx.arc(cx, y + size * 0.4, size * 0.15, 0, 6.283); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, y + size * 0.95, size * 0.3, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  }
  ctx.restore();
  zaRR(x, y, size, size, r); ctx.lineWidth = ring && ring !== '#fff' ? 3 : 1.6; ctx.strokeStyle = zaMap(ring || '#ffffffaa', ZA_STROKE); ctx.stroke();
};
portraitTile = function (id, x, y, sz, ring) {
  const im = portrait(id), r = Math.max(4, sz * 0.16);
  zaRR(x, y, sz, sz, r); ctx.fillStyle = 'rgba(4,34,84,0.6)'; ctx.fill();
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
  if (cur) { ctx.lineWidth = Math.max(1.5, r * 0.25); ctx.strokeStyle = ZA.cyan; ctx.beginPath(); ctx.arc(x, y, r + 2.5, 0, 6.283); ctx.stroke(); }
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
{ const set0 = setScene; setScene = function (s) { ZA.sceneN++; zaBusy(null); return set0(s); }; }
// A spinning ring as a DOM element, CSS-animated: it keeps turning on the compositor while the page's thread is blocked
// (the GPU compiling the arena's shaders behind the loading screen held every canvas frame for seconds). Shown by the
// loading screen at its bar, hidden on any scene change.
function zaBusy(at) {
  let el = document.getElementById('za-busy');
  if (!at) { if (el) el.style.display = 'none'; return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'za-busy';
    el.style.cssText = 'position:fixed;z-index:5;pointer-events:none;border-radius:50%;box-sizing:border-box;border:3px solid rgba(143,248,255,0.18);border-top-color:#8ff8ff;animation:za-spin 0.8s linear infinite;will-change:transform';
    const st = document.createElement('style'); st.textContent = '@keyframes za-spin{to{transform:rotate(360deg)}}'; document.head.appendChild(st);
    document.body.appendChild(el);
  }
  const sz = Math.round(at.size);
  Object.assign(el.style, { display: 'block', left: Math.round(at.x - sz / 2) + 'px', top: Math.round(at.y - sz / 2) + 'px', width: sz + 'px', height: sz + 'px' });
}
const zaTouch = () => !!(window.TOUCH && TOUCH.on);
drawMenu = function (items, state, x, y, w, rowH = 54) {
  const C = zaC(), s = S(), sel = state.sel, now = performance.now(), x0 = x - w / 2;
  let rh = (rowH - 8) * s, pitch = rowH * s, vis = items.length, off = 0;
  if (C) {   // fixed finger-sized rows; scroll when they don't fit
    const room = VH - y - (state.bottom ?? 54); pitch = Math.max(38, Math.min(46, room / items.length)); rh = pitch - 4;
    vis = Math.max(1, Math.min(items.length, Math.floor(room / pitch + 0.15)));
    state.off = clamp(state.off | 0, 0, items.length - vis);
    if (sel < state.off) state.off = sel; if (sel >= state.off + vis) state.off = sel - vis + 1; off = state.off;
  }
  // the rows slide in once per visit to a screen (setScene bumps ZA.sceneN); a slow frame must never restart it, or a
  // stuttering page (shaders compiling, a weak GPU) keeps every row at alpha 0 and the menu vanishes
  if (state._n !== ZA.sceneN) { state._n = ZA.sceneN; state._born = now; }
  state._sc = state._sc || {};
  state.geo = { x0, w, y0: y, pitch, rh, off, vis };
  const wheelAll = d => { if (C && items.length > vis) state.off = clamp((state.off | 0) + d, 0, items.length - vis); };
  items.forEach((it, i) => {
    if (i < off || i >= off + vis) return;
    const yy = y + (i - off) * pitch, on = i === sel, a = ZA.ease((now - state._born - (i - off) * 45) / 240), dx = (1 - a) * -46 * s;
    hot(x0, yy, w, rh, { hover: () => state.sel = i, click: fx => { state.sel = i; uiBlip(880, 0.05); if (it.act) it.act(); else if (it.cycle) it.cycle(fx < 0.75 ? -1 : 1); }, wheel: d => it.cycle && !C ? it.cycle(d) : wheelAll(d) });
    const sc = state._sc[i] = lerp(state._sc[i] ?? 1, on ? 1.035 : 1, 0.3);
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x0 + w / 2 + dx, yy + rh / 2); ctx.scale(sc, sc); ctx.translate(-w / 2, -rh / 2);
    zaGlass(0, 0, w, rh, { r: rh * 0.3, fill: on ? 'rgba(30,110,190,0.85)' : 'rgba(5,30,80,0.5)', glow: on ? ZA.cyan : null, line: 'rgba(255,255,255,0.24)' });
    const fs = C ? 14 : Math.max(12, 19 * s), cy = rh / 2 + 1, lx = (C ? 14 : 24 * s), rx = w - lx;
    text(it.label, lx, cy, it.value === undefined ? fs * 1.08 : fs, '#fff', 'left', null);
    if (it.value !== undefined) {
      const val = String(it.value);
      if (C && it.cycle) { ZI.draw(ctx, 'ph-caret-left', rx - ctxW(val, fs) - 16, cy, 14, on ? '#fff' : ZA.cyan); ZI.draw(ctx, 'ph-caret-right', rx - 2, cy, 14, on ? '#fff' : ZA.cyan); text(val, rx - 12, cy, fs, on ? '#fff' : '#a8fbff', 'right', null); }
      else text(`${it.cycle ? '\u2039 ' : ''}${val}${it.cycle ? ' \u203A' : ''}`, rx, cy, fs, on ? '#fff' : '#a8fbff', 'right', null);
    }
    ctx.restore();
    if (on) ZA.descNow = it.desc || ZA_DESC[it.label] || '';
  });
  if (C && items.length > vis) {   // slim scroll rail
    const th = vis * pitch - 4, kh = Math.max(16, th * vis / items.length);
    zaRR(x0 + w + 4, y, 3, th, 1.5); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
    zaRR(x0 + w + 4, y + (th - kh) * off / (items.length - vis), 3, kh, 1.5); ctx.fillStyle = ZA.cyan; ctx.fill();
  }
};
function ctxW(s, fs) { ctx.font = `${fs}px Bungee, sans-serif`; ctx.letterSpacing = '0px'; return ctx.measureText(s).width; }

// ---------- VS cards / gauges ----------
vsCards = function (cx, cy, size, a, b) {
  const gap = size * 1.5;
  [[a, cx - gap / 2 - size, '#7cf0a4'], [b, cx + gap / 2, '#86d4ff']].forEach(([p, x, col]) => {
    if (p) avatarTile(p.avatar || AVATAR_DEFAULT, x, cy, size, col);
    else { zaRR(x, cy, size, size, size * 0.16); ctx.fillStyle = 'rgba(0,20,60,0.4)'; ctx.fill(); ctx.strokeStyle = ZA.line; ctx.stroke(); text('?', x + size / 2, cy + size / 2 + 2, size * 0.5, '#ffffff77', 'center', null); }
    const nm = p ? String(p.name).toUpperCase() : 'WAITING'; text(nm.length > 12 ? nm.slice(0, 11) + '.' : nm, x + size / 2, cy + size + size * 0.22, Math.max(11, size * 0.16), p ? '#fff' : ZA.mute, 'center', null);
  });
  zaSplash('VS', cx, cy + size / 2, size * 0.55, { color: ZA.gold, glow: 'rgba(255,212,71,0.7)' });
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
TitleScene.draw = function () {
  const s = S();
  if (this.mode === 'card') this.drawCard();
  else if (B && B.demo && this.mode !== 'load') drawBattle(1 / 60); else bgFill();
  let g = ctx.createLinearGradient(0, 0, 0, VH * 0.4); g.addColorStop(0, 'rgba(2,14,40,0.75)'); g.addColorStop(1, 'rgba(2,14,40,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH * 0.4);
  g = ctx.createLinearGradient(0, VH * 0.62, 0, VH); g.addColorStop(0, 'rgba(2,14,40,0)'); g.addColorStop(1, 'rgba(2,14,40,0.85)'); ctx.fillStyle = g; ctx.fillRect(0, VH * 0.62, VW, VH * 0.38);
  const ls = Math.min(1, VW / 1100, VH / 620), ah = ZA.ease(this.t / 0.7), lx = Math.max(26, VW * 0.045), ly = VH * 0.13;
  ctx.save(); ctx.globalAlpha = ah; ctx.translate((1 - ah) * -80, 0);
  zaSplash('POKEARENA', lx, ly, 104 * ls, { align: 'left', glow: 'rgba(127,246,255,0.65)' });
  ctx.font = `${104 * ls}px ZASplash`; const tw = ctx.measureText('POKEARENA').width;
  zaRR(lx + tw + 22 * ls, ly - 34 * ls, 88 * ls, 68 * ls, 16 * ls); ctx.fillStyle = ZA.cyan; ctx.fill();
  zaSplash('3D', lx + tw + 66 * ls, ly + 2, 58 * ls, { color: '#04304a', outline: 'rgba(255,255,255,0)', track: 0 });
  ZA.track = 4; text('REAL-TIME POK\u00C9MON BATTLES', lx + 6, ly + 66 * ls, Math.max(12, 18 * ls), '#a8fbff', 'left', '#000'); ZA.track = 0;
  ctx.restore();
  const pulse = 0.6 + 0.4 * Math.sin(this.t * 3.2), pw = 340 * s + 20, ph = Math.max(36, 46 * s), px = VW / 2 - pw / 2, py = VH * 0.9 - ph / 2;
  ctx.globalAlpha = pulse; zaGlass(px, py, pw, ph, { r: ph / 2, fill: 'rgba(5,40,100,0.7)', glow: ZA.cyan }); ctx.globalAlpha = 1;
  const touch = window.TOUCH && TOUCH.on; ZA.track = 2;
  text(touch ? 'TAP TO START' : INPUT.usingPad ? 'PRESS  A' : 'PRESS  ENTER', VW / 2, py + ph / 2 + 1, Math.max(14, 20 * s), '#fff', 'center', null); ZA.track = 0;
  if (this.fade > 0) { ctx.globalAlpha = clamp(this.fade, 0, 1); ctx.fillStyle = this.fadeCol; ctx.fillRect(0, 0, VW, VH); ctx.globalAlpha = 1; }
};

// ---- main menu: two big art cards (Battle, Online) and a short list (Profile, Team Builder, Settings) ----
function zaCard(x, y, w, h, on, hue, title, sub, avatarId, monId, monId2) {
  const sc = 1 + (on ? 0.035 : 0);
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.scale(sc, sc); ctx.translate(-w / 2, -h / 2);
  const r = Math.min(26, w * 0.07); zaRR(0, 0, w, h, r);
  const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, hue[0]); g.addColorStop(1, hue[1]); ctx.fillStyle = g; ctx.fill();
  ctx.save(); zaRR(0, 0, w, h, r); ctx.clip();
  // soft shapes behind the art
  ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.beginPath(); ctx.arc(w * 0.72, h * 0.3, w * 0.5, 0, 6.283); ctx.fill();
  const m2 = monId2 && portrait(monId2); if (m2) ctx.drawImage(m2, w * 0.38, h * 0.02, w * 0.62, w * 0.62);
  const m1 = monId && portrait(monId); if (m1) ctx.drawImage(m1, w * 0.02, h * 0.3, w * 0.6, w * 0.6);
  const a = avatarId && avatarSprite && avatarById(avatarId), im = a && img(a.file);
  if (im) { const sz = w * 0.74; ctx.drawImage(im, 0, 0, im.naturalWidth, im.naturalHeight, w * 0.2, h * 0.7 - sz * 0.7, sz, sz); }
  const sh = ctx.createLinearGradient(0, h * 0.55, 0, h); sh.addColorStop(0, 'rgba(0,10,40,0)'); sh.addColorStop(1, 'rgba(0,10,40,0.75)'); ctx.fillStyle = sh; ctx.fillRect(0, h * 0.45, w, h * 0.55);
  ctx.restore();
  zaRR(0, 0, w, h, r); if (on) { ctx.save(); ctx.shadowColor = ZA.cyan; ctx.shadowBlur = 22; ctx.lineWidth = 4; ctx.strokeStyle = ZA.cyan; ctx.stroke(); ctx.restore(); } else { ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.stroke(); }
  zaSplash(title, w / 2, h * 0.84, Math.min(h * 0.12, w * 0.2), { glow: on ? 'rgba(127,246,255,0.6)' : null });
  ZA.track = 3; text(sub, w / 2, h * 0.93, Math.max(10, w * 0.04), '#a8fbff', 'center', '#000'); ZA.track = 0;
  ctx.restore();
}
MenuScene.layout = function () {
  const s = S(), mx = Math.max(26, VW * 0.04), top = Math.max(70, VH * 0.13), bot = VH - Math.max(70, VH * 0.15), W = VW - mx * 2, ch = bot - top, cw = W * 0.285, gap = W * 0.02, lw = W - cw * 2 - gap * 2;
  return { mx, top, ch, cw, gap, lx: mx + cw * 2 + gap * 2, lw, s };
};
MenuScene.update = function () {
  const st = this.st, d = INPUT.menu, items = this.items();
  if (d === 'left') st.sel = st.sel >= 2 ? 1 : 0;
  else if (d === 'right') st.sel = st.sel === 0 ? 1 : st.sel === 1 ? 2 : st.sel;
  else if (d === 'up') st.sel = st.sel >= 2 ? (st.sel === 2 ? 1 : st.sel - 1) : st.sel;
  else if (d === 'down') st.sel = st.sel < 2 ? 2 : Math.min(4, st.sel + 1);
  if (d) uiBlip(600, 0.03);
  if (okHit() && items[st.sel].act) { uiBlip(880, 0.05); items[st.sel].act(); }
  if (backHit()) setScene(TitleScene);
};
MenuScene.draw = function () {
  bgFill(); zaHeader('MAIN MENU'); const L = this.layout(), items = this.items(), st = this.st, s = L.s, now = performance.now();
  if (st._n !== ZA.sceneN) { st._n = ZA.sceneN; st._born = now; }
  const cards = [['BATTLE', 'VS A CPU TRAINER', ['#6a4be0', '#2a2c9a'], profileAvatar(), 'charizard', 'pikachu'], ['ONLINE', 'PLAY OTHER PLAYERS', ['#17a6c8', '#0d4f9c'], 'blue', 'lapras', 'gyarados']];
  cards.forEach((c, i) => {
    const x = L.mx + i * (L.cw + L.gap), a = ZA.ease((now - st._born - i * 80) / 300);
    hot(x, L.top, L.cw, L.ch, { hover: () => st.sel = i, click: () => { st.sel = i; uiBlip(880, 0.05); items[i].act(); } });
    ctx.save(); ctx.globalAlpha = a; ctx.translate(0, (1 - a) * 30); zaCard(x, L.top, L.cw, L.ch, st.sel === i, c[2], c[0], c[1], cleanAvatar(c[3]) || AVATAR_DEFAULT, c[4], c[5]); ctx.restore();
  });
  const bh = (L.ch - 2 * 14 * s) / 3, icons = { 2: 'person', 3: 'team', 4: 'gear' };
  [2, 3, 4].forEach((i, k) => {
    const y = L.top + k * (bh + 14 * s), on = st.sel === i, a = ZA.ease((now - st._born - 160 - k * 70) / 300), it = items[i];
    hot(L.lx, y, L.lw, bh, { hover: () => st.sel = i, click: () => { st.sel = i; uiBlip(880, 0.05); it.act(); } });
    ctx.save(); ctx.globalAlpha = a; ctx.translate((1 - a) * 50, 0); ctx.translate(L.lx + L.lw / 2, y + bh / 2); const sc = 1 + (on ? 0.03 : 0); ctx.scale(sc, sc); ctx.translate(-L.lw / 2, -bh / 2);
    zaGlass(0, 0, L.lw, bh, { r: 20 * s, fill: on ? 'rgba(30,110,190,0.8)' : 'rgba(5,30,80,0.5)', glow: on ? ZA.cyan : null });
    ctx.save(); zaRR(0, 0, L.lw, bh, 20 * s); ctx.clip(); zaLineIcon(ctx, icons[i], L.lw - bh * 0.5, bh / 2, bh * 0.3, 0.16); ctx.restore();
    text(it.label, 26 * s, bh / 2 - (it.value ? 10 * s : 0), Math.max(14, 23 * s), '#fff', 'left', null);
    if (it.value) text(it.value, 26 * s, bh / 2 + 18 * s, Math.max(11, 15 * s), '#a8fbff', 'left', null);
    ctx.restore();
  });
  ZA.descNow = ZA_DESC[items[st.sel].label] || '';
  hint(''); backButton(() => setScene(TitleScene));
};
// Settings: the four option rows plus a Credits row that opens the attribution page (the credits used to be printed over the bottom controls)
SettingsScene.items = function () {
  // a PC game in a browser tab: fullscreen from the menu (Esc or F11 leaves it; the mouse-aim lock still works in it)
  const fs = !!document.fullscreenElement, toggleFs = () => { if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {}); };
  return [{ label: 'Controls', act: () => { ControlsScene.back = SettingsScene; setScene(ControlsScene); } }, ...settingsItems(),
    ...(document.fullscreenEnabled && !zaTouch() ? [{ label: 'Fullscreen', value: fs ? 'On' : 'Off', cycle: toggleFs, act: toggleFs }] : []),
    { label: 'Credits', act: () => { CreditsScene.back = this; setScene(CreditsScene); } }];
};
SettingsScene.draw = function () {
  bgFill(); const C = zaC(), s = S(); zaHeader('SETTINGS');
  const w = C ? Math.min(460, VW - 40) : Math.min(680 * s + 80, VW * 0.8), y0 = C ? 56 : Math.max(110, 130 * s);
  this.st.bottom = C ? 10 : 54;
  drawMenu(this.items(), this.st, VW / 2, y0, w, 64);
  hint(''); backButton(() => setScene(this.back || MenuScene), { top: C });
};
ZA_DESC.Credits = 'Who made the icons and models.'; ZA_DESC['Controls'] = 'See every button and key.'; ZA_DESC.Fullscreen = 'Fill the whole screen. Esc or F11 leaves it.';
const ZA_CREDITS = [
  ['ICONS', 'game-icons.net (CC BY 3.0) \u00B7 Phosphor Icons (MIT) \u00B7 Pok\u00E9mon type icons by duiker101'],
  ['MODELS (CC BY)', '"Fountain" by Poly by Google \u00B7 "Parasol" by Zsky \u00B7 "Red/White Beach Umbrella" and "Orange Chaise Lounge Chair" by S. Paul Michael'],
  ['MODELS (CC0)', 'Quaternius \u00B7 Kay Lousberg (KayKit) \u00B7 iPoly3D \u00B7 Voxel_dev'],
  ['MORE', 'Full list with links: assets/ui/icons/CREDITS.txt and the CREDITS files beside the models.'],
];
const CreditsScene = {
  back: null, st: { off: 0 },
  update() { if (backHit() || okHit()) setScene(this.back || SettingsScene); },
  draw() {
    bgFill(); const C = zaC(), s = S(); zaHeader('CREDITS');
    const x = C ? 20 : Math.max(26, VW * 0.04), w = VW - x * 2 - (C ? 0 : 20), fs = C ? 12 : Math.max(13, 16 * s), top = C ? 62 : Math.max(110, 120 * s);
    let y = top;
    for (const [h, body] of ZA_CREDITS) {
      ZA.track = 2; text(h, x, y, fs, ZA.cyan, 'left', null); ZA.track = 0; y += fs * 1.5;
      ctx.font = `${fs}px Bungee, sans-serif`; let line = '';
      for (const word of body.split(' ')) { const t = line ? line + ' ' + word : word; if (ctx.measureText(t).width > w && line) { text(line, x, y, fs, '#fff', 'left', null); line = word; y += fs * 1.4; ctx.font = `${fs}px Bungee, sans-serif`; } else line = t; }
      text(line, x, y, fs, '#fff', 'left', null); y += fs * 2.1;
    }
    hint(''); backButton(() => setScene(this.back || SettingsScene), { top: C });
  },
};

// the player's name beside the YOU tag, unless it is the default "You" (it read "YOU YOU")
// a Mega / Primal as the games name it: "Mega Charizard X", not the data's "Charizard-Mega-X"
const zaName = (sp) => { const n = String(sp?.name || ''), m = n.match(/^(.+?)-(Mega|Primal)(?:-([XY]))?$/); return m ? m[2] + ' ' + m[1] + (m[3] ? ' ' + m[3] : '') : n; };
const zaYouName = () => { const n = String(profileName() || '').trim(); return /^you$/i.test(n) ? '' : n.toUpperCase(); };

const _LoadingScene = LoadingScene;
LoadingScene = function (cfg) {
  const sc = _LoadingScene(cfg); let f = 0;
  sc.draw = function () {
    bgFill(); const s = S(); f = lerp(f, sc.frac, 0.25);
    if (cfg.player.avatar && cfg.cpu.avatar) vsCards(VW / 2, VH / 2 - 190 * s, 90 * s, cfg.player, cfg.cpu);
    const bw = Math.min(480 * s, VW - 40), bx = VW / 2 - bw / 2, by = VH / 2 + 4 * s;
    if (cfg.arena && cfg.arena.name) text(cfg.arena.name.toUpperCase(), VW / 2, VH / 2 - 78 * s, Math.max(12, 18 * s), '#a8fbff', 'center', '#000');
    // once everything is loaded the fighters are still being drawn once behind this screen (shader warm-up): say so
    // rather than sit on a frozen "100%"
    const prep = sc.started, pulse = 0.6 + 0.4 * Math.sin(performance.now() / 260);
    ZA.track = 4; text(prep ? 'GET READY' : 'LOADING', VW / 2, VH / 2 - 34 * s, Math.max(16, 26 * s), '#fff', 'center', '#000'); ZA.track = 0;
    zaBar(bx, by, bw, 16 * s + 2, Math.max(0.03, f), ['#8ff8ff', '#1fb8d8'], 0);
    ctx.save(); if (prep) ctx.globalAlpha *= pulse;
    text(prep ? 'Preparing the fighters' : Math.round(f * 100) + '%', VW / 2, by + 44 * s, Math.max(12, 16 * s), '#a8fbff', 'center', null);
    ctx.restore();
    zaBusy({ x: VW / 2, y: by + (NET.role ? 112 : 84) * s, size: Math.max(18, 24 * s) });
    if (NET.role) text(`Opponent: ${Math.round(NET.peerLoad * 100)}%`, VW / 2, by + 74 * s, Math.max(11, 15 * s), ZA.mute, 'center', null);
  };
  return sc;
};

// arena card: a screenshot if the arena data has one (preview / thumb / image), else its floor plan drawn from the data
function zaArenaPreview(ar, x, y, w, h) {
  zaRR(x, y, w, h, 20); ctx.save(); ctx.clip();
  const pv = ar && (ar.preview || ar.thumb || ar.image), im = pv && img(pv);
  if (!ar && window.ARENAS && ARENAS.length) {   // Random: every arena side by side
    const n = ARENAS.length, tw = w / n; ctx.fillStyle = '#0a3a86'; ctx.fillRect(x, y, w, h);
    ARENAS.forEach((a2, i) => { const t = img(a2.preview || a2.thumb || a2.image); if (t) { const k = Math.max(tw / t.naturalWidth, h / t.naturalHeight); ctx.save(); ctx.beginPath(); ctx.rect(x + i * tw, y, tw, h); ctx.clip(); ctx.drawImage(t, x + i * tw + (tw - t.naturalWidth * k) / 2, y + (h - t.naturalHeight * k) / 2, t.naturalWidth * k, t.naturalHeight * k); ctx.restore(); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(x + i * tw, y, 2, h); } });
  } else if (im) { const k = Math.max(w / im.naturalWidth, h / im.naturalHeight); ctx.drawImage(im, x + (w - im.naturalWidth * k) / 2, y + (h - im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k); }
  else {
    const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, '#1a8fc8'); g.addColorStop(1, '#0a3a86'); ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    if (ar && ar.w && ar.h) {
      const k = Math.min((w - 30) / ar.w, (h - 30) / ar.h), ox = x + (w - ar.w * k) / 2, oy = y + (h - ar.h * k) / 2;
      ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(ox, oy, ar.w * k, ar.h * k); ctx.strokeStyle = 'rgba(200,250,255,0.7)'; ctx.lineWidth = 2; ctx.strokeRect(ox, oy, ar.w * k, ar.h * k);
      for (const o of ar.obstacles || []) { ctx.beginPath(); ctx.arc(ox + o.x * k, oy + o.y * k, Math.max(2, (o.r || 30) * k), 0, 6.283); ctx.fillStyle = 'rgba(120,255,170,0.6)'; ctx.fill(); }
      (ar.spawns || []).forEach((p, i) => { ctx.beginPath(); ctx.arc(ox + p[0] * k, oy + p[1] * k, 6, 0, 6.283); ctx.fillStyle = i ? ZA.pink : '#fff'; ctx.fill(); });
    } else text('?', x + w / 2, y + h / 2, h * 0.4, '#ffffff55', 'center', null);
  }
  const gg = ctx.createLinearGradient(0, y + h * 0.5, 0, y + h); gg.addColorStop(0, 'rgba(0,10,40,0)'); gg.addColorStop(1, 'rgba(0,10,40,0.8)'); ctx.fillStyle = gg; ctx.fillRect(x, y, w, h);
  ctx.restore(); zaRR(x, y, w, h, 20); ctx.lineWidth = 1.8; ctx.strokeStyle = ZA.line; ctx.stroke();
}
// battle setup's teams, fighting-game style: you on the left (your trainer, then your six from the lead outward), the opponent
// mirrored on the right. Each tile is a live head-cam of the Pokemon (R3D.headcam, portrait.ts's HUD shot: idling, blinking, on
// its type's pastel) with its name, level and types under it; the 2D HOME art stands in while the model loads.
function zaLineup(x0, y0, pw, yEnd, s, mine, lead, tr) {
  const gap = Math.max(5, 10 * s), head = Math.max(22, 30 * s), info = Math.max(24, 44 * s), half = (yEnd - y0) / 2;
  const ps = Math.max(34, Math.min(half - head - info - 6 * s, (pw - gap * 8) / 7, 144 * s)), big = ps >= 72;
  const rowH = Math.min(half, head + ps + info + 40 * s);   // the two rows sit together, not split by a gulf on tall screens
  const live = window.R3D && typeof R3D.headcam === 'function';
  const tile = (m, x, y, on, i, flip) => {
    const id = toId(m.species), sp = DEX.species[id], types = sp?.types || [], r = Math.max(5, ps * 0.16);
    if (live && R3D.headcam(id, types[0] || 'Normal', x, y, ps, ps, r, flip)) {
      ctx.save(); zaRR(x, y, ps, ps, r); ctx.clip(); ctx.clearRect(x - 1, y - 1, ps + 2, ps + 2); ctx.restore();   // the 3D tile shows through
      zaRR(x, y, ps, ps, r); ctx.lineWidth = on ? 3 : 1.6; ctx.strokeStyle = on ? ZA.cyan : 'rgba(255,255,255,0.55)'; ctx.stroke();
    } else portraitTile(id, x, y, ps, on ? ZA.cyan : 'rgba(255,255,255,0.3)');
    if (on) { const bw = 38 * s + 10; zaRR(x + 4, y + ps - 18 * s, bw, 15 * s, 7 * s); ctx.fillStyle = ZA.cyan; ctx.fill(); text('LEAD', x + 4 + bw / 2, y + ps - 10.5 * s + 1, Math.max(8, 9 * s), '#04304a', 'center', null, 'Silkscreen'); }
    const it = DEX.items[toId(m.item || '')];
    if (it && it.megaStone && typeof ITEM_WORKS === 'function' && ITEM_WORKS(toId(m.item))) {   // holds its Mega Stone: a rainbow-rimmed badge in the corner
      const bx = x + ps - 13 * s, by = y + 13 * s, br = Math.max(7, 11 * s), g = ctx.createConicGradient(0, bx, by);
      ['#ff5a5a', '#ffe36b', '#6bff8a', '#6bd8ff', '#b98bff', '#ff5a5a'].forEach((c, k) => g.addColorStop(k / 5, c));
      ctx.beginPath(); ctx.arc(bx, by, br, 0, 6.283); ctx.fillStyle = 'rgba(4,28,72,0.85)'; ctx.fill(); ctx.lineWidth = Math.max(2, 2.6 * s); ctx.strokeStyle = g; ctx.stroke();
      if (typeof itemIcon === 'function') itemIcon(m.item, bx, by, br * 1.5);
    }
    const nm = sp?.name || m.species, fs = Math.max(9, 14 * s);
    text(nm.length > 11 ? nm.slice(0, 10) + '.' : nm, x + ps / 2, y + ps + fs * 0.95, fs, on ? '#a8fbff' : '#fff', 'center', '#000', 'Silkscreen');
    if (big) {   // level and type badges
      const by = y + ps + fs * 1.1 + 14 * s, d = Math.max(14, 21 * s), lv = `Lv.${m.level || 50}`;
      ctx.font = `${Math.max(9, 13 * s)}px Bungee, sans-serif`; const lw = ctx.measureText(lv).width + 4;
      const tot = lw + types.length * (d + 3); let bx = x + ps / 2 - tot / 2;
      text(lv, bx, by, Math.max(9, 13 * s), '#cfe6ff', 'left', null); bx += lw + 2;
      for (const ty of types) { zaTypeBadge(ty, bx + d / 2, by, d); bx += d + 3; }
    }
  };
  const trainer = (x, y, sz, src, avatarId, col) => {
    if (avatarId) { avatarTile(avatarId, x, y, sz, col); return; }
    const r = Math.max(5, sz * 0.16), im = img(src);
    zaRR(x, y, sz, sz, r); const g = ctx.createLinearGradient(0, y, 0, y + sz); g.addColorStop(0, '#2a6cc0'); g.addColorStop(1, '#12407a'); ctx.fillStyle = g; ctx.fill();
    if (im) { ctx.save(); zaRR(x + 1.5, y + 1.5, sz - 3, sz - 3, r); ctx.clip(); const k = Math.max(sz / im.naturalWidth, sz / im.naturalHeight) * 1.02; ctx.drawImage(im, x + (sz - im.naturalWidth * k) / 2, y + sz - im.naturalHeight * k, im.naturalWidth * k, im.naturalHeight * k); ctx.restore(); }
    else { const cx = x + sz / 2; ctx.save(); zaRR(x + 1.5, y + 1.5, sz - 3, sz - 3, r); ctx.clip(); ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = Math.max(1.5, sz * 0.04); ctx.beginPath(); ctx.arc(cx, y + sz * 0.4, sz * 0.15, 0, 6.283); ctx.stroke(); ctx.beginPath(); ctx.arc(cx, y + sz * 0.95, sz * 0.3, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); ctx.restore(); }   // still loading
    zaRR(x, y, sz, sz, r); ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.stroke();
  };
  const row = (y, mons, leadI, right, label, sub, col, avatarId, src) => {
    const fsL = Math.max(12, 17 * s), ty = y + head * 0.45;
    ctx.fillStyle = col;
    if (!right) { zaRR(x0, ty - 10 * s, 6, Math.max(16, 20 * s), 3); ctx.fill(); text(label, x0 + 16 * s, ty, fsL, '#fff', 'left', '#000'); ctx.font = `${fsL}px Bungee, sans-serif`; text(sub, x0 + 16 * s + ctx.measureText(label).width + 12 * s, ty + 1, Math.max(10, 13 * s), ZA.mute, 'left', null, 'Silkscreen'); }
    else { zaRR(x0 + pw - 6, ty - 10 * s, 6, Math.max(16, 20 * s), 3); ctx.fill(); text(label, x0 + pw - 16 * s, ty, fsL, '#fff', 'right', '#000'); ctx.font = `${fsL}px Bungee, sans-serif`; text(sub, x0 + pw - 16 * s - ctx.measureText(label).width - 12 * s, ty + 1, Math.max(10, 13 * s), ZA.mute, 'right', null, 'Silkscreen'); }
    const yy = y + head, step = ps + gap;
    // the trainer on the outside edge, then the team from the lead outward toward the middle
    trainer(right ? x0 + pw - ps : x0, yy, ps, src, avatarId, col);
    mons.slice(0, 6).forEach((m, i) => tile(m, right ? x0 + pw - ps - gap * 2 - step * (i + 1) + gap : x0 + ps + gap * 2 + step * i, yy, i === leadI, i, right));   // the opponent's face the other way
  };
  row(y0, mine, lead, false, 'YOU', zaYouName(), '#7cf0a4', profileAvatar(), null);
  row(y0 + rowH, tr.team, -1, true, tr.name.toUpperCase(), tr.title.toUpperCase(), ZA.pink, null, tr.sprite);
}
SetupScene.draw = function () {
  bgFill(); const s = S(); zaHeader('BATTLE SETUP');
  profileChip(VW - 220 * s - 26, Math.max(14, 18 * s), 204 * s, Math.max(36, 42 * s), SetupScene);
  const lw = Math.min(560 * s, VW * 0.44), lx = Math.max(26, VW * 0.04) + lw / 2;
  drawMenu(this.items(), this.st, lx, Math.max(100, 120 * s), lw, 62);
  const x0 = lx + lw / 2 + 36 * s, pw = VW - x0 - Math.max(26, VW * 0.04), tr = TRAINERS[this.st.opp], mine = savedTeams()[this.st.team], lead = clamp(this.st.lead | 0, 0, mine.mons.length - 1);
  const ar = this.st.arena < 0 ? null : ARENAS[this.st.arena], top = Math.max(100, 120 * s), availH = VH - top - 90 * s, ah = Math.min(pw * 0.3, availH * 0.27);
  zaArenaPreview(ar, x0, top, pw, ah);
  text((ar ? ar.name : 'RANDOM ARENA').toUpperCase(), x0 + 22 * s, top + ah - 22 * s - (ar && ar.desc ? 20 * s : 0), Math.max(13, 24 * s), '#fff', 'left', '#000');
  if (ar && ar.desc) text(ar.desc, x0 + 22 * s, top + ah - 22 * s, Math.max(10, 14 * s), '#d8f4ff', 'left', '#000');
  ZA.track = 2; text('ARENA', x0 + 22 * s, top + 22 * s, Math.max(10, 13 * s), '#a8fbff', 'left', '#000'); ZA.track = 0;
  zaLineup(x0, top + ah + 16 * s, pw, VH - 70 * s, s, mine.mons, lead, tr);
  hint(INPUT.usingPad ? 'left/right change   A fight   B back' : 'Click a row to change it (left side -, right side +)   scroll also changes'); backButton(() => setScene(MenuScene));
};
profileChip = function (x, y, w, h, from) {
  const s = S(), on = overRect(x, y, w, h);
  zaGlass(x, y, w, h, { r: h / 2, fill: on ? 'rgba(30,110,190,0.85)' : 'rgba(5,30,80,0.55)', glow: on ? ZA.cyan : null });
  avatarTile(profileAvatar(), x + 5, y + 4, h - 8, null);
  text(profileName(), x + h + 10, y + h / 2 + 1, Math.max(11, 15 * s), '#fff', 'left', null);
  hot(x, y, w, h, { click: () => { ProfileScene.back = from; uiBlip(880, 0.05); setScene(ProfileScene); } });
};

// ================================================================ battle HUD ================================================================
const ZA_STATUS = { brn: '#ee6a22', par: '#d4af00', psn: '#a33fc0', tox: '#8a2aac', slp: '#7d8aa8', frz: '#3bb8e0' };
const _zaPadI = ['xbox_a', 'xbox_b', 'xbox_x', 'xbox_y'], _zaPcI = ['mouse_left', 'mouse_right', 'key_q', 'key_e'], _zaHeld = ['M1', 'M2', 'M3', 'M4'];
const _zaPos = [[1, 0], [0, 1], [0, -1], [-1, 0]];   // slot -> diamond position: A/LMB right, B/RMB bottom, X/Q top, Y/E left
const zaHudS = () => Math.max(0.5, Math.min(1.35, VW / 1500, VH / 760));
function zaRing2(x, y, r, frac, col, label, ic, ok, glyph, keyName) {   // cooldown ring gauge: game-icons glyph inside, key cap + name below
  ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fillStyle = 'rgba(4,28,72,0.72)'; ctx.fill();
  ctx.lineWidth = Math.max(3, r * 0.16); ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(frac, 0, 1)); ctx.strokeStyle = ok ? col : '#8fb4dc'; ctx.stroke();
  if (glyph) ZI.draw(ctx, glyph, x, y, r * 1.15, ok ? '#fff' : '#a9c6e6');
  const ly = y + r + Math.max(12, r * 0.8), fs = Math.max(9, r * 0.5), kh = Math.max(16, r * 0.85);
  ctx.font = `${fs}px Bungee, sans-serif`; const tw = 0;
  const kw = ic ? iconW(ic, kh) : keyName ? Math.max(kh * 1.2, ctx.measureText(keyName).width + 10) : 0, tot = tw + kw + (tw && kw ? 5 : 0), x0 = Math.min(x - tot / 2, VW - 10 - tot - kh * 0.1);
  if (ic) icon(ic, x0, ly, kh, 'left'); else if (keyName) { ctx.save(); zaKeyFace('key', keyName, null, x0 + kw / 2, ly, kw + kh * 0.14, kh, null); ctx.restore(); }
  if (label && !kw) text(label, x, ly + 1, fs, ok ? '#fff' : '#a9c6e6', 'center', '#000');   // the key cap names the action; text only when there is no key (touch)
}
function zaClock(x, y, r) { ZI.draw(ctx, 'ph-clock', x, y, r * 2.4, ZA.cyan); }
function zaClampScreen(p, mx, my) { const out = p.x < mx || p.x > VW - mx || p.y < my || p.y > VH - my * 2; return { x: clamp(p.x, mx, VW - mx), y: clamp(p.y, my, VH - my * 2), out }; }
drawHUD = function () {
  const S = zaHudS(), mi0 = B.sides[meIdx()] ? meIdx() : 0, me = B.sides[mi0], foe = B.sides[1 - mi0]; if (!me || !foe) return;
  const m = activeMon(me); if (!m || !m.sp) return;
  const pad = INPUT.usingPad, touch = !!(window.TOUCH && TOUCH.on), mg = Math.max(12, 20 * S);
  // ---- timer, top right ----
  const t = Math.floor(B.time), clock = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, cw = 118 * S, chh = Math.max(28, 38 * S), tOff = touch ? 64 : 0;
  zaGlass(VW - cw - mg - tOff, mg, cw, chh, { r: chh / 2, fill: 'rgba(4,28,72,0.72)' }); zaClock(VW - cw - mg - tOff + 22 * S, mg + chh / 2, Math.max(7, 9 * S));
  text(clock, VW - mg - tOff - 16 * S, mg + chh / 2 + 1, Math.max(14, 21 * S), '#fff', 'right', null);
  // the opponent's party, left of the clock: a ball per Pokemon, dim once fainted, ringed while out (nothing showed how
  // many the other side had left)
  { const n = foe.team.length, rb = Math.max(5, 8.5 * S), gap = rb * 2 + 5 * S, by = mg + chh / 2, pw = n * gap + 12 * S, px0 = VW - cw - mg - tOff - 8 * S - pw;
    zaGlass(px0, mg, pw, chh, { r: chh / 2, fill: 'rgba(4,28,72,0.72)' });
    let bx = px0 + pw - 6 * S - gap / 2;
    for (let i = n - 1; i >= 0; i--) { const tm = foe.team[i]; zaMiniBall(bx, by, rb, tm.fainted, i === foe.cur && !tm.fainted); bx -= gap; } }
  let fy = mg + chh + 12 * S;
  const fieldPill = (lbl, col) => { const h = Math.max(16, 21 * S); ctx.font = `${h * 0.58}px Bungee, sans-serif`; const w = ctx.measureText(lbl).width + h * 0.9; hudChip(VW - mg - tOff - w, fy, lbl, col, h); fy += h + 6 * S; };
  if (B.field.weather) { const lbl = { sun: 'HARSH SUN', rain: 'RAIN', sand: 'SANDSTORM', snow: 'SNOW' }[B.field.weather]; fieldPill(B.field.weatherT > 1e6 ? lbl : `${lbl} ${Math.ceil(B.field.weatherT)}s`, { sun: '#d4701f', rain: '#2f64b8', sand: '#a68634', snow: '#4a9cb8' }[B.field.weather] || '#555'); }
  if (B.field.terrain) fieldPill(`${B.field.terrain.toUpperCase()} TERRAIN ${Math.ceil(B.field.terrainT)}s`, { electric: '#a8870a', grassy: '#378a37', psychic: '#a63a93', misty: '#b85f9c' }[B.field.terrain] || '#555');
  B.callouts.filter(c => c.side === -1).forEach((c, i) => { ctx.globalAlpha = clamp((1.6 - c.t) * 3, 0, 1); text(c.s, VW / 2, mg + 20 * S + i * 24 * S, Math.max(13, 18 * S), '#fff', 'center'); ctx.globalAlpha = 1; });

  // ---- bottom left: portrait, tags, name, HP, party row ----
  const kT = clamp(VH / 360, 1, 1.5);   // phone (touch) HUD: pixel sizes tuned for 360px tall landscape, grows on tablets
  const P = touch ? Math.round(62 * kT) : Math.max(66, 92 * S), q = touch ? Math.round(30 * kT) : Math.round(30 * S), step = touch ? q + 5 : Math.round(36 * S);
  const py = touch ? VH - mg - P : VH - mg - q - 14 * S - P, rowY = touch ? py - 6 - q : VH - mg - q, px = mg;
  const tc = TYPE_COLOR[typesOf(m)[0]] || '#778';
  window.ZA_PORTRAIT_RECT = { x: px, y: py, w: P, h: P };   // CSS px; the live 3D head-cam renders under this tile when ZA_PORTRAIT_LIVE
  const live = !!window.ZA_PORTRAIT_LIVE;
  if (!live) { zaRR(px, py, P, P, 18 * S); const pg = ctx.createLinearGradient(px, py, px + P, py + P); pg.addColorStop(0, tc); pg.addColorStop(1, '#0a2f6e'); ctx.fillStyle = pg; ctx.fill(); }
  const pe = portraitEmotion(me, m), pkey = spriteKey(m), pim = img(window.PORTRAITS?.[pkey]?.[pe.emo]) || img(spriteOf(pkey)?.portrait);
  if (pim && !live) { ctx.save(); zaRR(px, py, P, P, 18 * S); ctx.clip(); ctx.drawImage(pim, Math.round(px + 3 + pe.bump * (P - 6) / pim.naturalWidth), py + 3, P - 6, P - 6); ctx.restore(); }
  zaRR(px, py, P, P, 18 * S); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
  const ix = px + P + (touch ? 8 : 12 * S), th = touch ? Math.round(18 * kT) : Math.max(16, 21 * S);
  let tx = ix; tx += hudChip(tx, py + (touch ? 0 : 2 * S), `Lv.${m.level}`, 'rgba(4,28,72,0.85)', th);
  for (const ty of typesOf(m)) { if (touch) { zaTypeBadge(ty, tx + th / 2, py + th / 2, th); tx += th + 4; } else tx += hudChip(tx, py + 2 * S, ty.toUpperCase(), TYPE_COLOR[ty], th); }
  const name = (zaName(m.sp) + (m.vol.as ? ` (${m.vol.as})` : '')).toUpperCase();
  const fr = clamp(m.hp / m.maxHp, 0, 1); me.hpShow = me.hpShow === undefined ? fr : lerp(me.hpShow, fr, 0.08);
  if (touch) {
    text(name, ix, py + th + Math.round(11 * kT), Math.round(15 * kT), '#fff', 'left', '#000');
    const bw = Math.round(128 * kT), bh = Math.round(10 * kT), by = py + P - bh - Math.round(15 * kT);
    zaBar(ix, by, bw, bh, fr, zaHp(fr), me.hpShow);
    text(`${Math.ceil(m.hp)}/${Math.ceil(m.maxHp)}`, ix + 2, by + bh + Math.round(8 * kT), Math.round(11 * kT), '#fff', 'left', '#000');
  } else {
    text(name, ix, py + 2 * S + th + 14 * S, Math.max(15, 27 * S), '#fff', 'left', '#000');
    const bw = Math.max(120, 230 * S), bh = Math.max(10, 15 * S), by = py + P - bh - 19 * S;
    zaBar(ix, by, bw, bh, fr, zaHp(fr), me.hpShow);
    text(`${Math.ceil(m.hp)}/${Math.ceil(m.maxHp)}`, ix + 4 * S, by + bh + 12 * S, Math.max(11, 16 * S), '#fff', 'left', '#000');
  }
  // statuses and stat stages above the portrait
  const chips = [];
  for (const k of ['atk', 'def', 'spa', 'spd', 'spe', 'accuracy', 'evasion']) if (m.stages[k]) chips.push([`${STAT_NAMES[k]}${m.stages[k] > 0 ? '+' : ''}${m.stages[k]}`, m.stages[k] > 0 ? '#2f78f0' : '#d03a55']);
  if (m.status) chips.push([STATUS_LABEL[m.status], ZA_STATUS[m.status]]);
  if (m.vol.confused > 0) chips.push(['CNF', '#b08a2a']);
  let cx0 = px; const cyy = touch ? rowY - th - 4 : py - th - 6 * S; for (const [l, c] of chips) cx0 += hudChip(cx0, cyy, l, c, th);
  Object.entries(me.screens).filter(([, v]) => v > 0).forEach(([k, v], i) => text(`${DEX.moves[k]?.name || k} ${Math.ceil(v)}`, px, cyy - (chips.length ? th : 0) - 8 * S - i * 15 * S, Math.max(9, 12 * S), '#c8f4ff', 'left'));
  // party row with cyan arrows
  const ax = (right) => right ? px + 16 * S + me.team.length * step : px + 6 * S, p0 = touch ? px : px + 16 * S;
  if (!touch) for (const r of [0, 1]) ZI.draw(ctx, r ? 'ph-caret-right' : 'ph-caret-left', ax(r), rowY + q / 2, 16 * S + 4, ZA.cyan);
  me.team.forEach((tm, i) => {
    const x = Math.round(p0 + i * step), cur = i === me.cur && !tm.fainted, qy = rowY - (cur ? (touch ? 3 : 5 * S) : 0);
    zaRR(x, qy, q, q, 8 * S); ctx.fillStyle = cur ? 'rgba(255,255,255,0.28)' : 'rgba(4,28,72,0.72)'; ctx.fill();
    const tim = img(spriteOf(tm.sp?.sprite)?.portrait);
    if (tim) { ctx.save(); zaRR(x, qy, q, q, 8 * S); ctx.clip(); if (tm.fainted) { ctx.globalAlpha = 0.5; ctx.filter = 'grayscale(1)'; } ctx.drawImage(tim, x + 1, qy + 1, q - 2, q - 2); ctx.restore(); }
    // a hurt bench Pokemon shows how hurt: a thin HP sliver along the tile's foot (full ones stay clean)
    const hk = tm.maxHp ? clamp(tm.hp / tm.maxHp, 0, 1) : 1;
    if (!tm.fainted && hk < 0.999) { const bw = q - 6, bh = Math.max(2, 3 * S); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x + 3, qy + q - bh - 3, bw, bh); ctx.fillStyle = hk > 0.5 ? '#4be37a' : hk > 0.2 ? '#ffd23f' : '#ff4f6d'; ctx.fillRect(x + 3, qy + q - bh - 3, Math.max(1, bw * hk), bh); }
    zaRR(x, qy, q, q, 8 * S); ctx.lineWidth = cur ? 3 : 1.5; ctx.strokeStyle = cur ? ZA.cyan : tm.fainted ? 'rgba(255,79,120,0.7)' : 'rgba(255,255,255,0.55)'; ctx.stroke();
    if (!pad && !touch) text(String(i + 1), x + q / 2, qy + q + 8 * S, Math.max(8, 10 * S), '#fff', 'center');
    // touch (touch.js): tap a party tile to swap to it, as the 1-6 keys do (a finger-sized target round the small tile)
    if (window.TOUCH?.on && !tm.fainted && i !== me.cur) {
      const hh = Math.max(q + 6, 44);   // one slot wide (neighbours mustn't overlap), finger tall
      hot(x + q / 2 - step / 2, qy + q / 2 - hh / 2, step, hh, { click: () => { const k = 'Digit' + (i + 1); KEYS[k] = true; setTimeout(() => { KEYS[k] = false; }, 150); } });
    }
  });

  // ---- bottom right: the move diamond ----
  const hd = Math.max(22, 36 * S), R = hd * 1.78, dcx = VW - Math.max(190, 270 * S), dcy = VH - R - hd - Math.max(40, 52 * S);
  // touch: the move buttons are DOM (touch.js: the A/B/X/Y pills, so a finger can hold them); the HUD only tells them what each slot holds
  window.ZA_MOVES = touch ? { t: performance.now(), me: mi0, list: m.moves.map((mv, i) => ({ name: mv.name, type: zaTypeKey(mv.type) || 'normal', col: TYPE_COLOR[mv.type] || '#888', cd: m.cds[i], max: cooldownFor(mv, m), ready: canUse(me, i), locked: me.choice >= 0 && me.choice !== i })) } : null;
  if (!touch) m.moves.forEach((mv, i) => {
    const [ox, oy] = _zaPos[i] || [0, 0], x = dcx + ox * R, y = dcy + oy * R, ready = canUse(me, i), cd = m.cds[i], tcol = TYPE_COLOR[mv.type] || '#888', held = INPUT.held(_zaHeld[i]);
    const rdy = me.hudRdy || (me.hudRdy = []); if (cd > 0) rdy[i] = 0; else if (rdy[i] === 0) rdy[i] = B.time;
    ctx.save(); if (ready) { ctx.shadowColor = tcol; ctx.shadowBlur = 14 * S; }
    zaDiamond(x, y, hd); const g = ctx.createLinearGradient(x, y - hd, x, y + hd); g.addColorStop(0, ready ? '#ffffffaa' : '#ffffff22'); g.addColorStop(0.35, tcol); g.addColorStop(1, tcol); ctx.fillStyle = ready ? tcol : '#31456a'; ctx.fill(); ctx.restore();
    ctx.save(); zaDiamond(x, y, hd); ctx.clip();
    if (ready) { ctx.fillStyle = g; ctx.fill(); }
    else { const max = cooldownFor(mv, m), rem = clamp(cd / max, 0, 1); ctx.fillStyle = tcol; ctx.globalAlpha = 0.85; ctx.fillRect(x - hd, y + hd - 2 * hd * (1 - rem), 2 * hd, 2 * hd * (1 - rem)); ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(2,12,36,0.45)'; ctx.fillRect(x - hd, y - hd, 2 * hd, 2 * hd * rem); }
    if (rdy[i] > 0 && B.time - rdy[i] < 0.3) { ctx.globalAlpha = 0.7 * (1 - (B.time - rdy[i]) / 0.3); ctx.fillStyle = '#fff'; ctx.fillRect(x - hd, y - hd, 2 * hd, 2 * hd); ctx.globalAlpha = 1; }
    ctx.restore();
    zaDiamond(x, y, hd); ctx.lineWidth = held ? 4 : 2.5; ctx.lineJoin = 'round'; ctx.strokeStyle = held ? ZA.cyan : '#fff'; ctx.stroke();
    if (cd > 0) text(cd.toFixed(1), x, y - hd * 0.08, Math.max(12, 19 * S), cd < 1 ? ZA.gold : '#fff', 'center');
    else ZI.draw(ctx, 'type-' + (zaTypeKey(mv.type) || 'normal'), x, y - hd * 0.14, hd * 0.8, '#fff', ready ? 1 : 0.6);
    icon((pad ? _zaPadI : _zaPcI)[i], x, y + hd * 0.52, Math.max(16, hd * 0.7));
    // name outside the diamond, dark outline
    const fs = Math.max(11, 16 * S), gap = 10 * S, nx = ox === 0 ? x : x + ox * (hd + gap), ny = oy === 0 ? y : y + oy * (hd + gap + fs * 0.45), al = ox === 0 ? 'center' : ox > 0 ? 'left' : 'right';
    ctx.globalAlpha = ready ? 1 : 0.65; text(mv.name, nx, ny, fs, '#fff', al, '#000');
    if (ready && held) ZI.draw(ctx, 'ph-caret-right', ox > 0 ? nx - 12 * S : ox < 0 ? nx + 12 * S : nx - 6 * S, ny, 14 * S + 2, ZA.cyan);
    ctx.globalAlpha = 1;
    if (me.choice >= 0 && me.choice !== i) text('LOCKED', x, y + hd + 12 * S, Math.max(8, 10 * S), '#ff9db4', 'center');
  });
  if (!touch) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(dcx, dcy, 3.5 * S, 0, 6.283); ctx.fill(); }
  // ---- ring gauges: dodge, swap, mega ----
  const rr = Math.max(18, 26 * S), rx = VW - mg - rr - 4, ry = VH - mg - rr - 18 * S, mx = (me._zaMax ||= { dodge: 1.5, swap: 3 });
  mx.dodge = Math.max(mx.dodge, me.dodgeCd); mx.swap = Math.max(mx.swap, me.swapCd);
  if (!touch) zaRing2(rx, ry, rr, 1 - clamp(me.dodgeCd / mx.dodge, 0, 1), ZA.cyan, 'DODGE', pad ? 'xbox_lb' : 'key_space', me.dodgeCd <= 0, 'gi-dodging');
  const swOk = me.swapCd <= 0 || me.freeSwap > 0;
  if (!touch) zaRing2(rx - rr * 2.6, ry, rr * 0.85, me.freeSwap > 0 ? 1 : 1 - clamp(me.swapCd / mx.swap, 0, 1), ZA.cyan, 'SWAP', pad ? 'xbox_rb' : null, swOk, 'gi-cycle', '1-6');
  if (!touch && megaTarget(m) && !me.megaUsed) zaRing2(rx, ry - rr * 2.8, rr * 0.9, 1, `hsl(${B.time * 120 % 360},90%,60%)`, 'MEGA', pad ? 'xbox_lt' : 'key_f', true, 'gi-dna1');
  if (me.freeSwap > 0) text(pad ? 'Hold RB to switch out!' : touch ? 'Tap your party to switch out!' : 'Press 1-6 to switch out!', VW / 2, VH - Math.max(60, 80 * S), Math.max(12, 16 * S), '#a8fbff', 'center');
  if (m.vol.recharge > 0) text('Recharging...', VW / 2, VH - Math.max(60, 80 * S), Math.max(12, 16 * S), '#ff9db4', 'center');

  // ---- over the fighters: foe info, move callouts ----
  const fe = foe.ent, fm = activeMon(foe), fp = fe ? worldToScreen(fe.x, fe.y) : { x: -999, y: -999, k: 1 }, cl = zaClampScreen(fp, Math.max(70 * S, 62 * clamp(fp.k || 1, 0.8, 1.5) * S * 1.3 + 8), 60 * S);
  if (fm && fm.sp && fe && fp.x > -900) {
    const k = clamp(fp.k || 1, 0.8, 1.5) * S * 1.3, w = Math.max(110, 120 * k), x = cl.x, y = cl.y - 26 * k - (cl.out ? 0 : 0);
    ctx.save(); ctx.globalAlpha = fe.hidden ? 0.4 : 1;
    const lvw = hudChip(x - w / 2, y - 32 * k, `Lv.${fm.level}`, 'rgba(4,28,72,0.85)', Math.max(14, 17 * k));
    text(zaName(fm.sp).toUpperCase(), x - w / 2 + lvw + 2, y - 32 * k + Math.max(7, 8.5 * k), Math.max(12, 15 * k), '#fff', 'left', '#000');
    const ffr = clamp(fm.hp / fm.maxHp, 0, 1); foe.hpShow = foe.hpShow === undefined ? ffr : lerp(foe.hpShow, ffr, 0.08);
    zaBar(x - w / 2, y - 12 * k, w, Math.max(6, 8 * k), ffr, ffr > 0.5 ? ['#ff8aa6', '#e8456b'] : ['#ff8aa6', '#d92b4b'], foe.hpShow);
    if (cl.out) { const a = Math.atan2(fp.y - cl.y, fp.x - cl.x); ctx.translate(x, y + 20 * k); ctx.rotate(a); ZI.draw(ctx, 'ph-caret-right', 0, 0, 26 * k, ZA.pink); }
    ctx.restore();
  }
  const slot = [0, 0];
  B.callouts.filter(c => c.side >= 0).forEach(c => {
    const sd = B.sides[c.side], mine = c.side === mi0, e = sd && sd.ent; if (!e) return; const p = worldToScreen(e.x, e.y); if (p.x < -900) return;
    // the foe's banners stack above its name tag (at 74 they sat right on it, hiding its level and name)
    const k = clamp(p.k || 1, 0.8, 1.5) * S, a = clamp(Math.min(c.t * 8, (1.6 - c.t) * 4), 0, 1), up = (mine ? 52 : 108) * k + slot[c.side] * 36 * k; slot[c.side]++;
    const fs = Math.max(12, 16 * k); ctx.font = `${fs}px Bungee, sans-serif`; ctx.letterSpacing = '0px'; const w = ctx.measureText(c.s).width + 28 * k, h = fs + 12 * k, x = clamp(p.x, w / 2 + 6, VW - w / 2 - 6), y = Math.max(h / 2 + 6, p.y - up);
    ctx.save(); ctx.globalAlpha = a; ctx.translate(0, (1 - ZA.ease(c.t * 7)) * 14);
    zaRR(x - w / 2, y - h / 2, w, h, 6 * k); ctx.fillStyle = mine ? '#27b6da' : '#e8456b'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    text(c.s, x, y + 1, fs, '#fff', 'center', null);
    zaRR(x - w / 2 + 3, y + h / 2 + 3, w - 6, Math.max(3, 4 * k), 2); ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fill();
    zaRR(x - w / 2 + 3, y + h / 2 + 3, (w - 6) * clamp(1 - c.t / 1.6, 0, 1), Math.max(3, 4 * k), 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.restore();
  });
};
drawSideHUD = function () { };   // the original side panels are gone; drawHUD above does everything

// ================================================================ battle overlays: choose-next, pause, result ================================================================
function zaBanner(t0, label, col, y, h, sub) {   // a wide dark band with a big condensed italic word and a glow
  const a = ZA.ease((performance.now() - t0) / 380);
  ctx.save(); ctx.globalAlpha = a;
  const g = ctx.createLinearGradient(0, 0, VW, 0); g.addColorStop(0, 'rgba(2,14,40,0)'); g.addColorStop(0.12, 'rgba(2,14,40,0.82)'); g.addColorStop(0.88, 'rgba(2,14,40,0.82)'); g.addColorStop(1, 'rgba(2,14,40,0)');
  ctx.fillStyle = g; ctx.fillRect(0, y - h / 2, VW, h); ctx.restore();
  ctx.save(); ctx.globalAlpha = a; zaSplash(label, VW / 2 + (1 - a) * 160, y - (sub ? h * 0.06 : 0), Math.min(h * 0.82, VW / (label.length * 0.42)), { glow: col, color: '#fff' }); ctx.restore();
  if (sub) { ctx.globalAlpha = a; ZA.track = 2; text(sub, VW / 2, y + h * 0.36, Math.max(13, h * 0.19), '#fff', 'center', '#000'); ZA.track = 0; ctx.globalAlpha = 1; }
}
const _BattleScene = BattleScene;
BattleScene = function (cfg) {
  const sc = _BattleScene(cfg);
  sc.draw = function () {
    window.ZA_MOVES = null;
    drawBattle(B.paused ? 0 : 1 / 60);
    if (NET.role === 'host' && !NET.guestReady) { onlineOverlay(); return; }
    const s = S();
    if (B.choose && NET.role && B.choose.side !== meIdx()) text('OPPONENT IS CHOOSING...', VW / 2, VH * 0.3, Math.max(14, 26 * s), '#fff', 'center');
    else if (B.choose) {
      const c = B.choose, side = B.sides[c.side];
      ctx.fillStyle = 'rgba(2,20,56,0.72)'; ctx.fillRect(0, 0, VW, VH);
      if (!c._t0) c._t0 = performance.now();
      zaBanner(c._t0, 'CHOOSE YOUR NEXT POK\u00C9MON', ZA.cyan, VH * 0.22, Math.max(54, 90 * s));
      const C = zaC(), n = side.team.length, cw = C ? Math.min(112, (VW - 30) / n - 8) : Math.min(124 * s, (VW - 40) / n - 8), chh = cw * (C ? 1.1 : 1.22), gap = C ? 8 : 10 * s, tot = n * cw + (n - 1) * gap, cy0 = C ? VH * 0.36 : VH * 0.4;
      side.team.forEach((m, i) => {
        const x = VW / 2 - tot / 2 + i * (cw + gap), on = i === c.sel, y = cy0 - (on ? 10 : 0), a = ZA.ease((performance.now() - c._t0 - i * 50 - 150) / 260);
        if (!m.fainted) hot(x, y, cw, chh, { hover: () => c.sel = i, click: () => { c.sel = i; confirmChoose(); } });
        ctx.save(); ctx.globalAlpha = a; ctx.translate(0, (1 - a) * 30);
        zaGlass(x, y, cw, chh, { r: 16 * s, fill: on ? 'rgba(255,255,255,0.95)' : 'rgba(5,30,80,0.65)', glow: on ? ZA.cyan : null });
        // a fainted one reads as out at a glance: greyed art and a FAINTED tag across it (dimmed colour art looked pickable)
        const im = img(spriteOf(m.sp?.sprite)?.portrait); if (im) { ctx.globalAlpha = a * (m.fainted ? 0.4 : 1); if (m.fainted) ctx.filter = 'grayscale(1)'; ctx.drawImage(im, x + cw * 0.1, y + 8 * s, cw * 0.8, cw * 0.8); ctx.filter = 'none'; ctx.globalAlpha = a; }
        if (m.fainted) { ZA.track = 2; text('FAINTED', x + cw / 2, y + cw * 0.5, Math.max(9, 13 * s) * Math.min(1, cw / 100), '#ff8f8f', 'center', '#000'); ZA.track = 0; }
        text(zaName(m.sp).toUpperCase(), x + cw / 2, y + cw * 0.9 + (C ? 6 : 8 * s), (C ? 11 : Math.max(9, 12 * s)) * Math.min(1, cw / 100), on ? '#06204a' : m.fainted ? '#8a96b0' : '#fff', 'center', null);
        zaBar(x + cw * 0.1, y + chh - 16 * s, cw * 0.8, Math.max(6, 8 * s), clamp(m.hp / m.maxHp, 0, 1), m.fainted ? ['#556', '#445'] : zaHp(m.hp / m.maxHp), 0);
        ctx.restore();
      });
      text(`AUTO-PICK IN ${Math.ceil(c.t)}`, VW / 2, cy0 + chh + (C ? 22 : 36 * s), Math.max(11, 16 * s), '#c8f4ff', 'center');
    }
    if (B.paused) {
      ctx.fillStyle = 'rgba(2,20,56,0.78)'; ctx.fillRect(0, 0, VW, VH);
      if (!this._pt) this._pt = performance.now();
      zaBanner(this._pt, 'PAUSED', ZA.cyan, VH * 0.2, Math.max(54, 96 * s));
      if (NET.role && B.pausedBy !== meIdx()) text(`${B.sides[B.pausedBy]?.name || 'Your opponent'} paused the game`, VW / 2, VH * 0.2 + 70 * s, Math.max(12, 18 * s), '#fff', 'center');
      drawMenu(this.pauseItems(), this.pause, VW / 2, VH * 0.32, Math.min(420 * s, VW * 0.8), 60);
      hint(''); 
    } else this._pt = 0;
    if (B.over && B.endT > 0.8) {
      const mi = B.sides[meIdx()] ? meIdx() : 0, win = B.winner === mi, me = B.sides[mi], foe = B.sides[1 - mi] || { name: 'Opponent' };
      ctx.fillStyle = `rgba(2,20,56,${clamp((B.endT - 0.8) * 1.5, 0, 0.74)})`; ctx.fillRect(0, 0, VW, VH);
      if (!this._rt) this._rt = performance.now();
      zaBanner(this._rt, win ? 'VICTORY' : 'DEFEAT', win ? ZA.cyan : ZA.pink, VH * 0.26, Math.max(70, 130 * s), win ? `${foe.name} was defeated!` : `${foe.name} wins.`);
      const C = zaC(), t = Math.floor(B.time), cw = Math.min(160 * s + (C ? 20 : 0), VW / 4 - 14), ch = Math.max(C ? 54 : 46, 66 * s), cg = 10 * s, cx0 = VW / 2 - (cw * 4 + cg * 3) / 2, cy = VH * 0.42;
      [['TIME', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`], ['HITS', me.hits], ['DAMAGE', me.dealt], ['MONS LEFT', `${remaining(me)} / ${me.team.length}`]].forEach(([l, v], i) => {
        const bx = cx0 + i * (cw + cg), a = ZA.ease((performance.now() - this._rt - 300 - i * 70) / 260), yy = cy + (1 - a) * 20;
        ctx.globalAlpha = a; zaGlass(bx, yy, cw, ch, { r: 14 * s });
        text(String(v), bx + cw / 2, yy + ch * 0.4, Math.max(C ? 19 : 14, 25 * s), '#fff', 'center', null);
        text(l, bx + cw / 2, yy + ch * 0.78, Math.max(C ? 11 : 9, 12 * s), '#a8fbff', 'center', null); ctx.globalAlpha = 1;
      });
      if (B.endT > 1.5) {
        const bw = Math.min(Math.max(150, 236 * s), VW / 2 - 24), bh = Math.max(C ? 46 : 38, 52 * s), by = VH * (C ? 0.62 : 0.63);
        (NET.role ? [NET.role === 'host' ? ['REMATCH', onlineRematch] : ['WAITING FOR HOST', () => {}], ['LEAVE', () => netLeave('')]] : [['REMATCH', () => { startBattleA(cfg); AUDIO.playMusic(cfg.music); }], ['BACK TO SETUP', () => setScene(SetupScene)]]).forEach(([l, fn], i) => {
          const bx = VW / 2 + (i ? 14 * s : -bw - 14 * s), hov = overRect(bx, by, bw, bh), prim = !i;
          zaGlass(bx, by, bw, bh, { r: bh * 0.3, fill: prim ? 'rgba(30,130,210,0.9)' : 'rgba(5,30,80,0.6)', glow: prim || hov ? ZA.cyan : null });
          text(l, bx + bw / 2, by + bh / 2 + 1, C ? 14 : Math.max(12, 18 * s) * Math.min(1, bw / 215), '#fff', 'center', null);
          hot(bx, by, bw, bh, { click: fn });
        });
        hint(INPUT.usingPad ? 'A rematch    B back to setup' : 'Enter rematch    Esc back to setup', VH * 0.63 + bh + Math.max(30, 36 * s));
      }
    } else this._rt = 0;
  };
  return sc;
};

// ================================================================ controls ================================================================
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
  ZA.track = 2;
  text('ACTION', cA, top - (C ? 12 : RH * 0.7), fs * 0.9, ZA.mute, 'left', null); if (!touch) { text('CONTROLLER', cP, top - (C ? 12 : RH * 0.7), fs * 0.9, ZA.cyan, 'left', null); text('KEYBOARD + MOUSE', cK, top - (C ? 12 : RH * 0.7), fs * 0.9, '#7cf0a4', 'left', null); } else text('TOUCH', cP, top - (C ? 12 : RH * 0.7), fs * 0.9, ZA.cyan, 'left', null);
  ZA.track = 0;
  rows.forEach(([a, p, k], i) => {
    const y = top + i * RH + RH / 2;
    if (i % 2 === 0) { zaRR(x0 - 8, y - RH / 2 + 1, tw + 16, RH - 2, 8); ctx.fillStyle = 'rgba(4,28,72,0.35)'; ctx.fill(); }
    text(a, cA, y, fs, '#fff', 'left', null);
    if (touch) text(p[0], cP, y, fs, '#a8fbff', 'left', null);
    else { iconRow(p, cP, y, ih, fs * 0.9, '#d8f4ff'); if (k) iconRow(k, cK, y, ih, fs * 0.9, '#d8f4ff'); }
  });
  let y = top + rows.length * RH + (C ? 12 : 18 * s);
  if (!C) {
    text('Hold a move button to fire it the moment its cooldown ends. Pressing a little early is buffered.', VW / 2, y, fs, '#ffe36b', 'center', null); y += 36 * s;
    const pads = INPUT.pads || [];
    if (!pads.length && !touch) text('No controller detected. Press any button on it while this window is focused.', VW / 2, y, fs, '#ff9db4', 'center', null);
    pads.forEach((p, i) => { text(`Pad ${i + 1}: ${p.id.slice(0, 50)} [${p.mapping || 'non-standard'}]`, VW / 2, y + i * 28 * s, fs, p.mapping === 'standard' ? '#7cf0a4' : ZA.gold, 'center', null); });
  }
  hint(''); backButton(() => setScene(this.back || MenuScene), { top: C });
};

// ================================================================ battle setup, phone layout ================================================================
const _SetupDraw = SetupScene.draw;
SetupScene.draw = function () {
  if (!zaC()) return _SetupDraw.call(this);
  bgFill(); zaHeader('BATTLE SETUP');
  const chipW = 132; profileChip(VW - chipW - 10, 5, chipW, 40, SetupScene);
  const mx = 10, lw = Math.min(330, VW * 0.46), top = 52;
  this.st.bottom = 6;
  drawMenu(this.items(), this.st, mx + lw / 2, top, lw, 56);
  const x0 = mx + lw + 14, pw = VW - x0 - 10, tr = TRAINERS[this.st.opp], mine = savedTeams()[this.st.team], lead = clamp(this.st.lead | 0, 0, mine.mons.length - 1);
  const ar = this.st.arena < 0 ? null : ARENAS[this.st.arena], ah = 80;
  zaArenaPreview(ar, x0, top, pw, ah);
  text((ar ? ar.name : 'RANDOM ARENA').toUpperCase(), x0 + 10, top + ah - 14, 14, '#fff', 'left', '#000');
  ZA.track = 2; text('ARENA', x0 + 10, top + 12, 11, '#a8fbff', 'left', '#000'); ZA.track = 0;
  const rowH = 86, step = Math.min(pw / 6, 60), ps = Math.min(step - 6, 46);
  const row = (label, name, col, mons, y, leadI) => {
    ctx.fillStyle = col; zaRR(x0, y + 2, 5, 14, 2.5); ctx.fill();
    text(label, x0 + 12, y + 9, 13, '#fff', 'left', '#000'); text(name, x0 + pw, y + 9, 10, ZA.mute, 'right', null, 'Silkscreen');
    mons.forEach((m, i) => {
      const x = x0 + i * step, yy = y + 20, on = i === leadI;
      portraitTile(toId(m.species), x, yy, ps, on ? ZA.cyan : 'rgba(255,255,255,0.3)');
      if (on) { zaRR(x + 2, yy + ps - 12, 30, 11, 5.5); ctx.fillStyle = ZA.cyan; ctx.fill(); text('LEAD', x + 17, yy + ps - 6, 8, '#04304a', 'center', null, 'Silkscreen'); }
      const nm = DEX.species[toId(m.species)]?.name || m.species; text(nm.length > 8 ? nm.slice(0, 7) + '.' : nm, x + ps / 2, yy + ps + 9, 10, on ? '#a8fbff' : '#e8f4ff', 'center', null, 'Silkscreen');
    });
  };
  row('YOU', zaYouName(), '#7cf0a4', mine.mons, top + ah + 8, lead);
  row(tr.name.toUpperCase(), tr.title.toUpperCase(), ZA.pink, tr.team, top + ah + 8 + rowH, -1);
  backButton(() => setScene(MenuScene));
};

// ================================================================ shared small widgets ================================================================
// glass button with an optional Phosphor glyph: o.icon, o.on (selected), o.danger, o.dis, o.size (font), o.iconOnly
function zaBtn(x, y, w, h, label, fn, o = {}) {
  const hov = !o.dis && overRect(x, y, w, h), r = o.r ?? Math.min(14, h * 0.32);
  const fill = o.dis ? 'rgba(4,28,72,0.35)' : o.on ? 'rgba(30,130,210,0.92)' : o.danger ? (o.armed ? '#ff4f78' : hov ? '#d63a58' : 'rgba(170,30,64,0.85)') : hov ? 'rgba(40,120,200,0.85)' : 'rgba(4,28,72,0.72)';
  zaGlass(x, y, w, h, { r, fill, glow: o.on ? ZA.cyan : null, line: o.dis ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.5)' });
  const col = o.dis ? 'rgba(255,255,255,0.35)' : '#fff', fs = o.size || Math.max(11, Math.min(16, h * 0.38)), isz = o.isize || Math.min(h * 0.55, 24);
  if (o.icon && (o.iconOnly || !label)) ZI.draw(ctx, o.icon, x + w / 2, y + h / 2, isz, col);
  else if (o.icon) { const tw = ctxW(label, fs), gap = 6, tot = isz + gap + tw, sx = x + w / 2 - tot / 2; ZI.draw(ctx, o.icon, sx + isz / 2, y + h / 2, isz, col); text(label, sx + isz + gap, y + h / 2 + 1, fs, col, 'left', null); }
  else if (label) text(label, x + w / 2, y + h / 2 + 1, fs, col, 'center', null);
  if (!o.dis || o.hotDis) hot(x, y, w, h, { click: fn, wheel: o.wheel, hover: o.hover });
}
// small floating message (a rejected action)
const ZT = { s: '', t: 0 };
function zaToast(s) { ZT.s = s; ZT.t = performance.now(); }
function zaToastDraw() {
  const a = 1 - (performance.now() - ZT.t) / 2200; if (a <= 0 || !ZT.s) return;
  ctx.font = '14px Bungee, sans-serif'; const w = ctx.measureText(ZT.s).width + 36, h = 32, x = VW / 2 - w / 2, y = VH - (zaC() ? 52 : 90);
  ctx.save(); ctx.globalAlpha = Math.min(1, a * 3); zaGlass(x, y, w, h, { r: 16, fill: 'rgba(170,30,64,0.92)', line: 'rgba(255,255,255,0.6)' }); text(ZT.s, VW / 2, y + h / 2 + 1, 14, '#fff', 'center', null); ctx.restore();
}

// ================================================================ teams list (a delete button on every row) ================================================================
TeamsScene.items = function () {
  const teams = savedTeams();
  return [
    ...teams.map((t, i) => ({ label: t.name.length > 17 ? t.name.slice(0, 16) + '.' : t.name, value: '', act: () => setScene(EditScene(i)) })),
    { label: '+ New team', act: () => { const t = savedTeams(); t.push({ name: `Team ${t.length + 1}`, mons: [blankSet()] }); saveTeams(t); setScene(EditScene(t.length - 1)); } },
    { label: '+ Copy a trainer team', act: () => setScene(CopyScene) },
  ];
};
TeamsScene.update = function (dt) {
  const items = this.items(); if (this.st.del !== this.st.sel) this.st.del = -1; runMenu(this.st, items, dt);
  const teams = savedTeams();
  if ((INPUT.hit('X') || INPUT.hit('DEL')) && this.st.sel < teams.length) this.del(this.st.sel);
  if (backHit()) setScene(MenuScene);
};
TeamsScene.del = function (i) {
  const teams = savedTeams();
  if (teams.length < 2) { zaToast('You need at least one team'); this.st.del = -1; return; }
  if (this.st.del !== i) { this.st.del = i; return; }
  teams.splice(i, 1); saveTeams(teams); this.st.del = -1; this.st.sel = Math.max(0, i - 1); uiBlip(200, 0.1);
};
TeamsScene.draw = function () {
  bgFill(); const C = zaC(), s = S(); zaHeader('TEAMS');
  const items = this.items(), teams = savedTeams(), w = C ? Math.min(VW - 40, 620) : Math.min(640 * s + 140, VW * 0.8), y0 = C ? 56 : Math.max(110, 130 * s);
  this.st.bottom = C ? 8 : 70;
  drawMenu(items, this.st, VW / 2, y0, w, 62);
  const g = this.st.geo, armed = i => this.st.del === i;
  teams.forEach((t, i) => {
    if (i < g.off || i >= g.off + g.vis) return;
    const yy = g.y0 + (i - g.off) * g.pitch, bh = Math.min(g.rh - 8, C ? 34 : 38 * Math.max(0.8, s)), bw = C ? (armed(i) ? 78 : 44) : armed(i) ? 110 : 100, by = yy + (g.rh - bh) / 2;
    let rx = g.x0 + g.w - 10;
    zaBtn(rx - bw, by, bw, bh, armed(i) ? 'SURE?' : C ? '' : 'DELETE', () => { this.st.sel = i; this.del(i); }, { icon: 'ph-trash', danger: true, armed: armed(i), dis: teams.length < 2, hotDis: true, size: C ? 12 : 13, hover: () => this.st.sel = i, iconOnly: C && !armed(i) });
    rx -= bw + 10;
    const ps = Math.min(g.rh - 8, C ? 28 : 40 * Math.max(0.8, s));
    t.mons.forEach((m, k) => { const im = portrait(toId(m.species)); if (im) ctx.drawImage(im, rx - (t.mons.length - k) * (ps + 2), yy + (g.rh - ps) / 2, ps, ps); });
  });
  zaToastDraw();
  hint(INPUT.usingPad ? 'A edit   X delete team (press twice)   B back' : 'Click a team to edit it   trash button or Delete key removes it (press twice)'); backButton(() => setScene(MenuScene), { top: C });
};
const _CopyUpd = CopyScene.update;
CopyScene.draw = function () {
  bgFill(); const C = zaC(), s = S(); zaHeader('COPY A TRAINER TEAM');
  const rh = C ? 44 : Math.max(46, 58 * s), top = C ? 56 : Math.max(110, 120 * s), per = Math.max(1, Math.floor((VH - top - (C ? 8 : 70)) / rh)), off = clamp(this.st.sel - Math.floor(per / 2), 0, Math.max(0, TRAINERS.length - per));
  const w = C ? Math.min(VW - 40, 640) : Math.min(800 * s + 100, VW * 0.8), x = VW / 2 - w / 2;
  const wheelAll = d => this.st.sel = clamp(this.st.sel + d, 0, TRAINERS.length - 1);
  TRAINERS.slice(off, off + per).forEach((tr, j) => {
    const i = j + off, y = top + j * rh, on = i === this.st.sel;
    hot(x, y, w, rh - 4, { hover: () => this.st.sel = i, click: () => { const t = savedTeams(); t.push({ name: tr.name + ' (copy)', mons: JSON.parse(JSON.stringify(tr.team)) }); saveTeams(t); setScene(TeamsScene); }, wheel: wheelAll });
    zaGlass(x, y, w, rh - 4, { r: 12, fill: on ? 'rgba(30,110,190,0.85)' : 'rgba(5,30,80,0.5)', glow: on ? ZA.cyan : null });
    text(`${tr.title} ${tr.name}`, x + 14, y + (rh - 4) / 2 + 1, C ? 14 : Math.max(14, 18 * s), '#fff', 'left', null);
    const ps = rh - 12; tr.team.forEach((m, k) => { const im = portrait(toId(m.species)); if (im) ctx.drawImage(im, x + w - 10 - (tr.team.length - k) * (ps + 2), y + 4, ps, ps); });
  });
  // more teams than fit: say so (the eleventh sat off the bottom with nothing hinting the list scrolls)
  const more = TRAINERS.length - (off + per), cs = C ? 16 : 18 * s + 4;
  if (off > 0) ZI.draw(ctx, 'ph-caret-up', VW / 2, top - (C ? 8 : 14 * s), cs, ZA.cyan);
  if (more > 0) { const yb = top + per * rh + (C ? 4 : 8 * s); ZI.draw(ctx, 'ph-caret-down', VW / 2 - (C ? 34 : 44 * s), yb, cs, ZA.cyan); text(`${more} more`, VW / 2 + 6, yb + 1, C ? 12 : Math.max(11, 14 * s), '#a8fbff', 'center', null); }
  hint('A / click copy   B / right-click back'); backButton(() => setScene(TeamsScene), { top: C });
};

// ================================================================ team editor ================================================================
// One layout for every window size: party | preview + stats | fields. Phone sizes use real pixels (40px rows, 12px+ text) and scroll the
// field list; big windows scale up. Replaces teambuilder.js's EditScene (that file is regenerated; this one is not).
const ZA_FIELDS = ['species', 'level', 'ability', 'item', 'nature', 'move0', 'move1', 'move2', 'move3'];
EditScene = function (ti) {
  const teams = savedTeams(), team = teams[ti];
  const save = () => { teams[ti] = team; saveTeams(teams); };
  const st = { slot: 0, f: 0, col: 0, off: 0, follow: false };
  const scene = {
    setSpecies(slot, id) { const old = team.mons[slot]; team.mons[slot] = { ...blankSet(id), level: old?.level || 50, nature: old?.nature || 'Hardy', item: old?.item || '' }; save(); },
    save,
    set() { return team.mons[st.slot]; },
    rename() { const name = window.prompt('Team name', team.name); if (name) { team.name = name.slice(0, 24); save(); } },
    addMon() { team.mons.push(blankSet()); save(); st.slot = team.mons.length - 1; setScene(SpeciesPicker(scene, st.slot)); },
    partySwap(i, d) { const j = i + d, mv = team.mons; if (j < 0 || j >= mv.length || !mv[i]) return; [mv[i], mv[j]] = [mv[j], mv[i]]; st.slot = j; save(); },
    removeMon(i) { if (team.mons.length > 1) { team.mons.splice(i, 1); st.slot = Math.min(st.slot, team.mons.length - 1); save(); } else zaToast('A team needs at least one Pokemon'); },
    level(d) { const set = scene.set(); set.level = clamp((set.level || 50) + d, 1, 100); save(); },
    cycleAbility(d) { const set = scene.set(), ab = Object.values(DEX.species[toId(set.species)].abilities), i = ab.indexOf(set.ability); set.ability = ab[(i + d + ab.length) % ab.length]; save(); },
    cycleNature(d) { const set = scene.set(), ns = Object.values(DEX.natures).map(n => n.name), i = ns.indexOf(set.nature); set.nature = ns[(i + d + ns.length) % ns.length]; save(); },
    moveSwap(k, d) { const mv = scene.set().moves, j = k + d; if (j < 0 || j >= mv.length || !mv[k]) return; [mv[k], mv[j]] = [mv[j], mv[k]]; st.f = ZA_FIELDS.indexOf('move' + j); save(); },
    open(f) {
      const set = scene.set();
      if (f === 'species') setScene(SpeciesPicker(scene, st.slot));
      if (f === 'item') setScene(ItemPicker(set, v => { set.item = v; save(); }, scene));
      if (f.startsWith('move')) setScene(MovePicker(set, Math.min(+f[4], set.moves.length), v => {
        const k = Math.min(+f[4], set.moves.length);
        set.moves[k] = v; set.moves = set.moves.filter(Boolean); save();
      }, scene));
    },
    update() {
      const set = scene.set();
      if (st.col === 0) {
        const n = team.mons.length + (team.mons.length < 6 ? 1 : 0);
        if (INPUT.menu === 'up') st.slot = (st.slot - 1 + n) % n;
        if (INPUT.menu === 'down') st.slot = (st.slot + 1) % n;
        if (INPUT.menu === 'right' && set) { st.col = 1; st.follow = true; }
        if (okHit()) { if (!set) scene.addMon(); else { st.col = 1; st.follow = true; } }
        if (INPUT.hit('TABL') && set) scene.partySwap(st.slot, -1);
        if (INPUT.hit('TABR') && set) scene.partySwap(st.slot, 1);
        if ((INPUT.hit('X') || INPUT.hit('DEL')) && set) scene.removeMon(st.slot);
        if (INPUT.hit('Y') || INPUT.hit('REN')) scene.rename();
        if (backHit()) { save(); setScene(TeamsScene); }
        return;
      }
      if (!set) { st.col = 0; return; }
      if (INPUT.menu === 'up') { st.f = (st.f + ZA_FIELDS.length - 1) % ZA_FIELDS.length; st.follow = true; }
      if (INPUT.menu === 'down') { st.f = (st.f + 1) % ZA_FIELDS.length; st.follow = true; }
      const f = ZA_FIELDS[st.f], lr = INPUT.menu === 'left' ? -1 : INPUT.menu === 'right' ? 1 : 0;
      if (f === 'level' && lr) scene.level(lr);
      if (f === 'level' && (INPUT.hit('TABL') || INPUT.hit('TABR'))) scene.level(INPUT.hit('TABL') ? -10 : 10);
      if (f === 'ability' && lr) scene.cycleAbility(lr);
      if (f === 'nature' && lr) scene.cycleNature(lr);
      if (f.startsWith('move') && INPUT.hit('TABL')) scene.moveSwap(+f[4], -1);
      if (f.startsWith('move') && INPUT.hit('TABR')) scene.moveSwap(+f[4], 1);
      if (okHit()) scene.open(f);
      if (backHit() || (lr < 0 && !['level', 'ability', 'nature'].includes(f))) st.col = 0;
    },
    draw() { zaEditDraw(scene, st, team); },
  };
  return scene;
};
function zaEditDraw(scene, st, team) {
  bgFill(); const C = zaC(), pad = INPUT.usingPad, touch = zaTouch(), u = clamp(Math.min(VW / 1280, VH / 720), 0.5, 1.25);
  const m = C ? 8 : Math.round(24 * u), hh = C ? 44 : Math.round(66 * u), bodyY = hh + (C ? 2 : 6), bodyB = C ? VH - 6 : VH - Math.max(62, 74 * u), bodyH = bodyB - bodyY;
  const gap = C ? 8 : Math.round(16 * u), pw = C ? 150 : Math.round(290 * u), mw = C ? 176 : Math.round(330 * u), fx = m + pw + gap + mw + gap, fw = Math.min(VW - fx - m, C ? 9999 : 820 * u);
  const set = scene.set(), sp = set && DEX.species[toId(set.species)], f = ZA_FIELDS[st.f];
  // ---- header: team name + rename ----
  const nfs = C ? 17 : Math.round(28 * u), name = team.name.toUpperCase();
  ZA.track = 2; ctx.font = `${nfs}px Bungee, sans-serif`; ctx.letterSpacing = '2px'; const nw = Math.min(ctx.measureText(name).width, C ? 200 : 600); ctx.letterSpacing = '0px';
  const nx = m + 4, hy = hh / 2;
  zaRR(nx - 4, hy - nfs, 4, nfs * 2, 2); ctx.fillStyle = ZA.cyan; ctx.fill();
  text(name, nx + 8, hy + 1, nfs, '#fff', 'left', '#000'); ZA.track = 0;
  const rbh = C ? 36 : Math.round(40 * u), rbw = C ? 100 : Math.round(130 * u);
  zaBtn(nx + 8 + nw + 14, hy - rbh / 2, rbw, rbh, 'RENAME', scene.rename, { icon: 'ph-pencil-simple', size: C ? 12 : 14 });
  // ---- party column ----
  const nSlots = team.mons.length + (team.mons.length < 6 ? 1 : 0), sh = C ? 40 : Math.min(Math.round(76 * u), (bodyH - 6 * 8) / nSlots), sp2 = sh + (C ? 3 : 8);
  for (let i = 0; i < nSlots; i++) {
    const mn = team.mons[i], y = bodyY + i * sp2, on = i === st.slot, hov = overRect(m, y, pw, sh);
    hot(m, y, pw, sh, { click: () => { st.slot = i; st.col = 0; if (!mn) scene.addMon(); } });
    zaGlass(m, y, pw, sh, { r: C ? 10 : 14, fill: on ? (st.col === 0 ? 'rgba(30,130,210,0.92)' : 'rgba(30,110,190,0.7)') : hov ? 'rgba(40,100,180,0.6)' : 'rgba(5,30,80,0.55)', glow: on && st.col === 0 ? ZA.cyan : null });
    if (!mn) { ZI.draw(ctx, 'ph-plus', m + pw / 2 - (C ? 34 : 56), y + sh / 2, C ? 14 : 20, '#a8fbff'); text('ADD POKEMON', m + pw / 2 + (C ? 8 : 12), y + sh / 2 + 1, C ? 12 : Math.round(16 * u), '#fff', 'center', null); continue; }
    const s2 = DEX.species[toId(mn.species)], im = portrait(s2.id), ps = sh - (C ? 4 : 14);
    if (im) ctx.drawImage(im, m + (C ? 3 : 8), y + (sh - ps) / 2, ps, ps);
    const tx = m + ps + (C ? 8 : 18);
    text(s2.name, tx, y + sh * (C ? 0.34 : 0.3), C ? 12 : Math.round(17 * u), '#fff', 'left', null);
    text('Lv ' + mn.level, tx, y + sh * (C ? 0.72 : 0.56), C ? 10 : Math.round(13 * u), '#a8fbff', 'left', null);
    if (!C) {
      (mn.moves || []).forEach((id, k) => { const mv = DEX.moves[id]; if (mv) { ctx.fillStyle = TYPE_COLOR[mv.type]; zaRR(tx + k * 34 * u, y + sh * 0.76, 30 * u, 6 * u, 3); ctx.fill(); } });
      if (mn.item) itemIcon(mn.item, m + pw - 34 * u - (on || hov ? 40 : 0), y + sh * 0.4, 24 * u);
    }
    if (i === 0 && team.mons.length > 1) { const lx = tx + (C ? 46 : 62 * u), lw = C ? 30 : 46 * u, lh = C ? 12 : 16 * u, ly = y + sh * (C ? 0.72 : 0.56) - lh / 2; zaRR(lx, ly, lw, lh, 6); ctx.fillStyle = ZA.gold; ctx.fill(); text('LEAD', lx + lw / 2, ly + lh / 2 + 0.5, C ? 8 : 10 * u, '#04304a', 'center', null, 'Silkscreen'); }
    if (!C && (on || hov)) {   // remove / move up / move down, real icons
      const bs = Math.round(28 * u), bx = m + pw - bs - 8, by0 = y + 8 * u;
      zaBtn(bx, by0, bs, bs, '', () => scene.removeMon(i), { icon: 'ph-trash', danger: true, iconOnly: true, r: 8, isize: bs * 0.55 });
      if (i > 0) zaBtn(bx - bs - 4, by0, bs, bs, '', () => scene.partySwap(i, -1), { icon: 'ph-caret-up', iconOnly: true, r: 8, isize: bs * 0.55 });
      if (i < team.mons.length - 1) zaBtn(bx - bs - 4, by0 + bs + 4, bs, bs, '', () => scene.partySwap(i, 1), { icon: 'ph-caret-down', iconOnly: true, r: 8, isize: bs * 0.55 });
    }
  }
  if (!set) { zaToastDraw(); backButton(() => { scene.save(); setScene(TeamsScene); }, { top: C }); return; }
  // ---- middle: preview + types + stats ----
  const mx = m + pw + gap, pvh = C ? 118 : Math.round(mw * 0.58), focusMove = st.col === 1 && f.startsWith('move') && set.moves[+f[4]];
  if (focusMove) drawMovePreview(set, focusMove, mx + 2, bodyY + 2, mw - 4, pvh - 4);
  else if (window.R3D) {
    ctx.clearRect(mx + 2, bodyY + 2, mw - 4, pvh - 4);
    if (R3D.showcase(sp.id, mx + 2, bodyY + 2, mw - 4, pvh - 4) === false) {   // the 3D model is still streaming in: show the portrait over a sky tile instead of an empty box
      ctx.save(); zaRR(mx + 2, bodyY + 2, mw - 4, pvh - 4, 12); ctx.clip();
      const g = ctx.createLinearGradient(0, bodyY, 0, bodyY + pvh); g.addColorStop(0, '#5fb8f0'); g.addColorStop(1, '#2a74c0'); ctx.fillStyle = g; ctx.fillRect(mx, bodyY, mw, pvh);
      const im = portrait(sp.id), sz = Math.min(mw, pvh) * 0.8; if (im) ctx.drawImage(im, mx + (mw - sz) / 2, bodyY + (pvh - sz) / 2, sz, sz);
      ctx.restore();
    }
  }
  zaRR(mx, bodyY, mw, pvh, 14); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke();
  let cx = mx, ty = bodyY + pvh + (C ? 6 : 10 * u); const th = C ? 22 : Math.round(26 * u);
  for (const t of sp.types) cx += hudChip(cx, ty, t.toUpperCase(), TYPE_COLOR[t], th);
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
  if (C) {   // phone: party actions for the selected Pokemon under the stats
    const ay = bodyB - 38, bw = (mw - 8) / 3, i = st.slot;
    zaBtn(mx, ay, bw, 38, '', () => scene.partySwap(i, -1), { icon: 'ph-caret-up', iconOnly: true, dis: i === 0, hotDis: false });
    zaBtn(mx + bw + 4, ay, bw, 38, '', () => scene.partySwap(i, 1), { icon: 'ph-caret-down', iconOnly: true, dis: i >= team.mons.length - 1 });
    zaBtn(mx + (bw + 4) * 2, ay, bw, 38, '', () => scene.removeMon(i), { icon: 'ph-trash', danger: true, iconOnly: true });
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
    if (i === 5) { ZA.track = 2; text('MOVES', fx + 4, y - secH * 0.45, C ? 11 : Math.round(14 * u), ZA.gold, 'left', null); ZA.track = 0; if (!C) text(pad ? 'LB/RB reorder' : 'use the arrows to reorder', fx + fw, y - secH * 0.45, Math.round(12 * u), ZA.mute, 'right', null); }
    if (!vis(rowsY[i], rh)) return;
    const lrRow = ['level', 'ability', 'nature'].includes(fn), act = lr => (fn === 'level' ? scene.level : fn === 'ability' ? scene.cycleAbility : scene.cycleNature)(lr);
    hot(fx, Math.max(y, bodyY), fw, Math.min(rh, bodyB - Math.max(y, bodyY), y + rh - bodyY), { hover: () => { if (!touch) focus(i); }, click: px => { focus(i); if (lrRow) act(px < 0.5 ? -1 : 1); else scene.open(fn); }, wheel: d => lrRow && !touch && !C ? (focus(i), act(-d)) : wheel(d) });
    zaGlass(fx, y, fw, rh, { r: C ? 10 : 14, fill: on ? 'rgba(30,130,210,0.92)' : hov ? 'rgba(40,100,180,0.6)' : 'rgba(5,30,80,0.55)', glow: on ? ZA.cyan : null });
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
        text(archWord(mv).toUpperCase(), x, mid + 12 * u, Math.round(11 * u), on ? '#e0f2ff' : ZA.mute, 'left', null);
        zaRR(px0, mid - 11 * u, 74 * u, 22 * u, 11 * u); ctx.fillStyle = cc; ctx.fill(); text(cl, px0 + 37 * u, mid + 1, Math.round(10 * u), '#fff', 'center', null);
        text(mv.basePower ? 'POW ' + mv.basePower : 'POW -', px0 + 150 * u, mid, Math.round(14 * u), '#fff', 'right', null); text(`CD ${moveCd(mv).toFixed(1)}s`, px0 + 232 * u, mid, Math.round(14 * u), '#fff', 'right', null);
      } else text(`${cl}  ${mv.basePower ? 'POW ' + mv.basePower : 'POW -'}  CD ${moveCd(mv).toFixed(1)}s`, x, mid + (C ? 10 : 12 * u), C ? 10 : Math.round(11 * u), on ? '#e0f2ff' : ZA.mute, 'left', null);
      const bh = C ? 32 : Math.round(34 * u), by = mid - bh / 2;
      zaBtn(rgt - bw * 2 - 4, by, bw, bh, '', () => scene.moveSwap(k, -1), { icon: 'ph-caret-up', iconOnly: true, r: 8, dis: k === 0 });
      zaBtn(rgt - bw, by, bw, bh, '', () => scene.moveSwap(k, 1), { icon: 'ph-caret-down', iconOnly: true, r: 8, dis: k >= set.moves.length - 1 });
      return;
    }
    const label = { species: 'SPECIES', level: 'LEVEL', ability: 'ABILITY', item: 'ITEM', nature: 'NATURE' }[fn], lx = fx + (C ? 12 : 18 * u), vx = fx + (C ? 90 : 130 * u);
    ZA.track = 1; text(label, lx, mid, lsz, on ? '#d8f4ff' : ZA.mute, 'left', null); ZA.track = 0;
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
    if (lrRow) { ZI.draw(ctx, 'ph-caret-left', vx - (C ? 12 : 16 * u), mid, C ? 14 : 18 * u, on ? '#fff' : ZA.cyan); ZI.draw(ctx, 'ph-caret-right', rgt - 4, mid, C ? 14 : 18 * u, on ? '#fff' : ZA.cyan); }
    else ZI.draw(ctx, 'ph-caret-right', rgt - 4, mid, C ? 14 : 18 * u, on ? '#fff' : ZA.cyan);
  });
  ctx.restore();
  if (maxOff > 0) { const th = bodyH, kh = Math.max(18, th * bodyH / total); zaRR(fx + fw + 3, bodyY, 3, th, 1.5); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill(); zaRR(fx + fw + 3, bodyY + (th - kh) * st.off / maxOff, 3, kh, 1.5); ctx.fillStyle = ZA.cyan; ctx.fill(); }
  zaToastDraw();
  hint(pad ? (st.col === 0 ? 'A edit   X remove   Y rename   B back (saves)' : 'A choose   left/right change   LB/RB level -10/+10 or reorder moves   B back') : 'Click a field to edit   click either half or scroll to change a value   right-click back');
  backButton(() => { scene.save(); setScene(TeamsScene); }, { top: C });
}
function zaWrap(s, x, y, w, size, color, maxLines = 99) {
  ctx.font = `${size}px Bungee, sans-serif`; let line = '', yy = y, n = 0;
  for (const word of String(s).split(' ')) { const t = line ? line + ' ' + word : word; if (ctx.measureText(t).width > w && line) { if (++n > maxLines) return; text(line, x, yy, size, color, 'left', null); line = word; yy += size * 1.45; ctx.font = `${size}px Bungee, sans-serif`; } else line = t; }
  if (line && n < maxLines) text(line, x, yy, size, color, 'left', null);
}

// ================================================================ pickers: species grid, searchable lists (moves, items) ================================================================
function zaSearchBox(x, y, w, h, q, placeholder) {
  zaGlass(x, y, w, h, { r: h / 2, fill: 'rgba(2,16,44,0.7)', glow: q ? ZA.cyan : null, line: 'rgba(255,255,255,0.4)' });
  ZI.draw(ctx, 'ph-magnifying-glass', x + h * 0.55, y + h / 2, h * 0.45, q ? ZA.cyan : ZA.mute);
  const caret = Math.floor(performance.now() / 500) % 2 ? '_' : ' ', fs = Math.max(12, Math.min(16, h * 0.4));
  ctxW(q || placeholder, fs); text(q ? q + caret : placeholder, x + h * 0.95, y + h / 2 + 1, fs, q ? '#fff' : '#8fb4dc', 'left', null);
  hot(x, y, w, h, { field: true });   // touch.js: a tap opens the phone keyboard
}
function zaPickKeys(st, refilter, extra) {
  return e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (extra && extra(e)) return;
    if (e.key === 'Backspace' && st.q) { st.q = st.q.slice(0, -1); refilter(); st.ate = true; }
    else if (e.key === 'Escape' && st.q) { st.q = ''; refilter(); st.ate = true; }
    else if (e.key.length === 1 && /[a-z0-9.' :-]/i.test(e.key) && (e.key !== ' ' || st.q) && st.q.length < 20) { st.q += e.key; refilter(); st.ate = true; }
  };
}
function zaScrollRail(x, y, h, off, vis, total, onJump) {
  if (total <= vis) return;
  const kh = Math.max(18, h * vis / total), ky = y + (h - kh) * off / (total - vis);
  zaRR(x, y, 4, h, 2); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill(); zaRR(x, ky, 4, kh, 2); ctx.fillStyle = ZA.cyan; ctx.fill();
  hot(x - 14, y, 32, h, { click: () => onJump(clamp(Math.round((MOUSE.y - y - kh / 2) / (h - kh) * (total - vis)), 0, total - vis)) });
}
SpeciesPicker = function (edit, slot) {
  const base = {}; for (const id in DEX.species) { const n = DEX.species[id].num; if (n > 0 && id !== 'flowery' && (!base[n] || id.length < base[n].length)) base[n] = id; }
  const all = [...Object.values(base), ...PICKER_FORMS].filter(id => SPRITES[DEX.species[id]?.sprite]).sort((a, b) => DEX.species[a].num - DEX.species[b].num);
  const st = { sel: 0, tab: 0, q: '', ate: false, list: all, off: 0 };
  const refilter = () => {
    const q = toId(st.q), hits = all.filter(id => (!st.tab || GEN_OF(DEX.species[id].num) === st.tab) && toId(DEX.species[id].name).includes(q));
    if (q === 'jarona' && DEX.species.flowery) { st.list = ['flowery']; st.sel = 0; return; }
    st.list = q ? [...hits.filter(id => toId(DEX.species[id].name).startsWith(q)), ...hits.filter(id => !toId(DEX.species[id].name).startsWith(q))] : hits;
    st.sel = 0;
  };
  const setTab = t => { st.tab = (t + 10) % 10; refilter(); uiBlip(700, 0.03); };
  const choose = id => { if (id) { edit.setSpecies(slot, id); setScene(edit); } };
  const onKey = zaPickKeys(st, refilter, e => { if (e.key === 'Tab') { setTab(st.tab + (e.shiftKey ? -1 : 1)); st.ate = true; return true; } });
  const geo = () => {
    const C = zaC(), u = clamp(Math.min(VW / 1280, VH / 720), 0.5, 1.25), m = C ? 8 : Math.round(26 * u), cell = C ? 54 : Math.round(84 * u), top = C ? 84 : Math.round(146 * u), bot = C ? 44 : Math.round(134 * u);
    const cols = Math.max(3, Math.floor((VW - m * 2 - 14) / cell)), rows = Math.max(1, Math.floor((VH - top - bot) / (cell + (C ? 2 : 0)))), gw = cols * cell, x0 = Math.round((VW - gw - 14) / 2);
    return { C, u, m, cell, top, bot, cols, rows, gw, x0, ch: cell + (C ? 2 : 0) };
  };
  return {
    st, enter() { window.addEventListener('keydown', onKey); }, exit() { window.removeEventListener('keydown', onKey); },
    update() {
      const n = st.list.length, g = geo(), c = g.cols, last = Math.max(0, n - 1);
      const dir = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some(k => KEYS[k]) ? '' : INPUT.menu;
      if (dir === 'left') st.sel = Math.max(0, st.sel - 1);
      if (dir === 'right') st.sel = Math.min(last, st.sel + 1);
      if (dir === 'up') st.sel = Math.max(0, st.sel - c);
      if (dir === 'down') st.sel = Math.min(last, st.sel + c);
      if (INPUT.hit('TABL') && !KEYS.KeyQ) st.sel = Math.max(0, st.sel - c * g.rows);
      if (INPUT.hit('TABR') && !KEYS.KeyE) st.sel = Math.min(last, st.sel + c * g.rows);
      if (INPUT.hit('LT')) setTab(st.tab - 1);
      if (INPUT.hit('RT')) setTab(st.tab + 1);
      st.sel = clamp(st.sel, 0, last);
      if (dir || INPUT.hit('TABL') || INPUT.hit('TABR')) st.follow = true;
      if (okHit() && !st.ate) choose(st.list[st.sel]); else if (backHit() && !st.ate) setScene(edit);
      st.ate = false;
    },
    draw() {
      bgFill(); const g = geo(), { C, u, m, cell, cols, rows, x0, top, ch } = g, ids = st.list, pad = INPUT.usingPad;
      const tr = Math.ceil(ids.length / cols), mo = Math.max(0, tr - rows);
      if (st.follow) { const row = Math.floor(st.sel / cols); st.off = row < st.off ? row : row >= st.off + rows ? row - rows + 1 : st.off; st.follow = false; }
      st.off = clamp(st.off | 0, 0, mo); const off = st.off;
      // header: search + back, then the generation tabs
      if (C) { zaSearchBox(m, 4, VW - m - 110, 38, st.q, pad ? 'LT/RT: generation' : 'Search a name'); text(`${ids.length}`, VW - 118 - 14, 24, 11, ZA.mute, 'right', null, 'Silkscreen'); }
      else { zaHeader('CHOOSE A POKEMON'); zaSearchBox(VW / 2 - 40, Math.round(20 * u), Math.round(300 * u) + 80, Math.round(40 * u), st.q, pad ? 'LT/RT change generation' : 'Type a name to search'); text(`${ids.length} shown`, VW - m - 120 * u, Math.round(40 * u), 13, ZA.mute, 'right', null, 'Silkscreen'); }
      const tabY = C ? 46 : Math.round(80 * u), tabH = C ? 34 : Math.round(40 * u), tabW = (VW - m * 2) / 10;
      for (let t = 0; t < 10; t++) { const x = m + t * tabW, on = t === st.tab; zaBtn(x + 1, tabY, tabW - 2, tabH, t ? (C ? 'G' + t : 'GEN ' + t) : 'ALL', () => setTab(t), { on, size: C ? 12 : Math.round(14 * u), r: 10 }); }
      const wheel = d => { st.off = clamp(st.off + d, 0, mo); const rw = clamp(Math.floor(st.sel / cols), st.off, st.off + rows - 1); st.sel = clamp(rw * cols + st.sel % cols, 0, Math.max(0, ids.length - 1)); };
      for (let i = off * cols; i < Math.min(ids.length, (off + rows) * cols); i++) {
        const x = x0 + (i % cols) * cell, y = top + (Math.floor(i / cols) - off) * ch, on = i === st.sel, sp = DEX.species[ids[i]], w = cell - 4, h = ch - 4;
        hot(x, y, w, h, { hover: () => { if (!zaTouch()) st.sel = i; }, click: () => { st.sel = i; choose(ids[i]); }, wheel });
        zaGlass(x, y, w, h, { r: C ? 10 : 14, fill: on ? 'rgba(30,130,210,0.92)' : 'rgba(5,30,80,0.5)', glow: on ? ZA.cyan : null, line: 'rgba(255,255,255,0.2)' });
        const im = portrait(ids[i]), ps = w - (C ? 8 : 14 * u) - (C ? 8 : 16 * u); if (im) ctx.drawImage(im, x + (w - ps) / 2, y + (C ? 3 : 6 * u), ps, ps);
        else zaBallMark(x + w / 2, y + (C ? 3 : 6 * u) + ps / 2, ps);   // still streaming in
        const nm = sp.name.length > (C ? 8 : 11) ? sp.name.slice(0, C ? 7 : 10) + '.' : sp.name; text(nm, x + w / 2, y + h - (C ? 8 : 12 * u), C ? 9 : Math.round(11 * u), on ? '#fff' : '#dff0ff', 'center', null, 'Silkscreen');
      }
      if (!ids.length) text('No Pokemon match', VW / 2, top + 60, 18, '#fff', 'center', null);
      zaScrollRail(x0 + g.gw + 4, top, rows * ch - 4, off, rows, tr, o => { wheel(o - st.off); });
      const sp = DEX.species[ids[st.sel]];
      if (sp) {   // name, types, base stats
        const by = VH - g.bot + (C ? 0 : 10 * u), nm = `#${sp.num} ${sp.name.toUpperCase()}`, ns = C ? 14 : Math.round(22 * u), cy = by + (C ? 10 : 18 * u), cth = C ? 20 : Math.round(26 * u);
        ctxW(nm, ns); const nw = ctx.measureText(nm).width; let cx = m + 6; text(nm, cx, cy, ns, '#fff', 'left', '#000'); cx += nw + 12;
        for (const t of sp.types) cx += hudChip(cx, cy - cth / 2, t.toUpperCase(), TYPE_COLOR[t], cth);
        const bs = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'], top2 = Math.max(...bs.map(k => sp.baseStats[k])), fs = C ? 11 : Math.round(15 * u);
        const parts = [...bs.map(k => [`${k.toUpperCase()} ${sp.baseStats[k]}`, sp.baseStats[k] === top2 ? ZA.gold : '#e0f2ff']), ['BST ' + bs.reduce((a, k) => a + sp.baseStats[k], 0), ZA.mute]];
        let sx = m + 6; const sy = cy + (C ? 18 : 30 * u); ctxW('x', fs); parts.forEach(p => { ctx.font = `${fs}px Bungee, sans-serif`; text(p[0], sx, sy, fs, p[1], 'left', null); sx += ctx.measureText(p[0]).width + (C ? 14 : 24 * u); });
      }
      hint(pad ? 'A pick   B back   LB/RB page   LT/RT generation' : 'Type to search   Tab generation   arrows or scroll browse   Enter pick   right-click back');
      backButton(() => setScene(edit), { top: C });
    },
  };
};

// ---- searchable list: search + filter + sort, rows, a side panel. o as in teambuilder.js, but drawRow / drawSide take (…, h) and know about compact ----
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
  const setSort = i => { if (i === st.sort) st.rev = !st.rev; else { st.sort = i; st.rev = false; } refilter(); };
  const setFilt = d => { const n = o.filters[2].length; st.filt = (st.filt + d + n) % n; st.sel = 0; refilter(); };
  const onKey = zaPickKeys(st, () => { st.sel = 0; refilter(); });
  const pickIt = it => { if (it) { o.onPick(it); setScene(o.back); } };
  let per = 8;
  return {
    st, enter() { window.addEventListener('keydown', onKey); }, exit() { window.removeEventListener('keydown', onKey); },
    update() {
      const n = st.list.length, dir = navDir(), before = st.sel;
      if (dir === 'up') st.sel = Math.max(0, st.sel - 1);
      if (dir === 'down') st.sel = Math.min(n - 1, st.sel + 1);
      if (INPUT.hit('TABL') && !KEYS.KeyQ) st.sel = Math.max(0, st.sel - per);
      if (INPUT.hit('TABR') && !KEYS.KeyE) st.sel = Math.min(n - 1, st.sel + per);
      if (o.sorts && INPUT.hit('X')) setSort((st.sort + 1) % o.sorts.length);
      if (o.sorts && INPUT.hit('Y')) setSort(st.sort);
      if (o.filters && INPUT.hit('LT')) setFilt(-1);
      if (o.filters && INPUT.hit('RT')) setFilt(1);
      if (st.sel !== before) st.follow = true;
      if (okHit() && !st.ate) pickIt(st.list[st.sel]); else if (backHit() && !st.ate) setScene(o.back);
      st.ate = false;
    },
    draw() {
      bgFill(); const C = zaC(), u = clamp(Math.min(VW / 1280, VH / 720), 0.5, 1.25), pad = INPUT.usingPad, m = C ? 8 : Math.round(24 * u);
      const LW = C ? Math.round(VW * 0.53) : Math.round((VW - m * 2) * 0.58), SX = m + LW + (C ? 8 : 18 * u), SW = VW - SX - m;
      if (!C) zaHeader(o.title);
      const by = C ? 4 : Math.round(80 * u), bh = C ? 38 : Math.round(42 * u);
      const sw = C ? Math.round(LW * 0.6) : Math.round(LW * 0.5); zaSearchBox(m, by, sw, bh, st.q, pad ? 'Search needs a keyboard' : C ? 'Search' : 'Type to search');
      let bx = m + sw + 6;
      if (o.filters) { const w = C ? SX - 6 - bx : Math.round(LW * 0.5) - 6; zaBtn(bx, by, w, bh, `${o.filters[0]}: ${o.filters[2][st.filt] || 'ALL'}`, () => setFilt(1), { icon: 'ph-funnel', size: C ? 12 : 14, wheel: d => setFilt(d) }); bx += w + 6; }
      let y0 = by + bh + (C ? 4 : 10 * u);
      if (o.sorts && !C) {
        const hh = Math.round(32 * u);
        o.sorts.forEach(([label, , x], i) => { const hx = m + x * LW, w = ((o.sorts[i + 1]?.[2] ?? 1) - x) * LW - 4; zaBtn(hx, y0, w, hh, label, () => setSort(i), { on: i === st.sort, size: Math.round(12 * u), r: 10, icon: i === st.sort ? (st.rev ? 'ph-caret-up' : 'ph-caret-down') : null, isize: 12 }); });
        y0 += hh + 6 * u;
      }
      const rh = C ? 40 : Math.round((o.rowH || 40) * u * 1.05), listB = C ? VH - 6 : VH - Math.max(60, 70 * u);
      per = Math.max(3, Math.floor((listB - y0) / rh));
      const mo = Math.max(0, st.list.length - per);
      if (st.follow) { if (st.sel < st.off) st.off = st.sel; if (st.sel >= st.off + per) st.off = st.sel - per + 1; st.follow = false; }
      st.off = clamp(st.off | 0, 0, mo);
      const scroll = d => { st.off = clamp(st.off + d * 2, 0, mo); };
      for (let j = 0; j < per && st.off + j < st.list.length; j++) {
        const i = st.off + j, it = st.list[i], y = y0 + j * rh, on = i === st.sel, w = LW - 12;
        hot(m, y, w, rh - 4, { hover: () => { if (!zaTouch()) st.sel = i; }, click: () => { st.sel = i; pickIt(it); }, wheel: scroll });
        zaGlass(m, y, w, rh - 4, { r: C ? 10 : 12, fill: on ? 'rgba(30,130,210,0.92)' : overRect(m, y, w, rh - 4) ? 'rgba(40,100,180,0.6)' : 'rgba(5,30,80,0.5)', glow: on ? ZA.cyan : null, line: 'rgba(255,255,255,0.18)' });
        o.drawRow(it, m, y, w, rh - 4, on);
      }
      if (!st.list.length) text('Nothing matches', m + LW / 2, y0 + 40, 16, '#fff', 'center', null);
      zaScrollRail(m + LW - 6, y0, per * rh - 4, st.off, per, st.list.length, v => st.off = v);
      // side: sort (phones) / count, then the selected thing
      const it = st.list[st.sel];
      if (C && o.sorts) { zaBtn(SX, by, SW - 100, bh, `${o.sorts[st.sort][0]}`, () => { const nx = (st.sort + 1) % o.sorts.length; if (!nx) st.rev = !st.rev; st.sort = nx; refilter(); }, { icon: st.rev ? 'ph-sort-descending' : 'ph-sort-ascending', size: 12 }); text(`${st.list.length}`, SX + SW - 100 + 20, by + bh / 2, 11, ZA.mute, 'left', null, 'Silkscreen'); }
      if (it) o.drawSide(it, SX, C ? y0 : by, SW, C ? listB - y0 : listB - by);
      hint(pad ? `A pick   B back   LB/RB page${o.sorts ? '   X sort   Y reverse' : ''}${o.filters ? '   LT/RT type' : ''}` : 'Type to search   click to pick   scroll to browse   right-click back');
      backButton(() => setScene(o.back), { top: C });
    },
  };
};
MovePicker = function (set, k, onPick, back) {
  const sp = DEX.species[toId(set.species)], taken = new Set(set.moves.filter((_, i) => i !== k));
  const all = legalMoves(sp).filter(id => !taken.has(id)).map(id => DEX.moves[id]);
  const CLEAR = { id: '', name: '- Remove this move -' };
  const byName = (a, b) => a.name.localeCompare(b.name);
  const types = ['', ...Object.keys(TYPE_COLOR)];
  const gl = () => (INPUT.usingPad || zaTouch()) ? [PAD_ICONS[k]] : [PAD_ICONS[k], PC_ICONS[k]];
  return SearchList({
    title: `MOVE ${k + 1} FOR ${sp.name.toUpperCase()}`, all, cur: DEX.moves[set.moves[k]] || all[0], rowH: 40,
    pinned: set.moves[k] && set.moves.length > 1 ? [CLEAR] : null,
    match: (m, q) => toId(m.name).includes(q) || toId(m.type).startsWith(q) || toId(archWord(m)).includes(q) || toId(m.category).startsWith(q),
    filters: ['TYPE', (m, v) => m.type === v, types],
    sorts: [['TYPE', (a, b) => a.type.localeCompare(b.type) || byName(a, b), 0], ['NAME', byName, 0.2], ['CATEGORY', (a, b) => a.category.localeCompare(b.category) || byName(a, b), 0.5], ['POWER', (a, b) => (b.basePower || 0) - (a.basePower || 0) || byName(a, b), 0.68], ['COOLDOWN', (a, b) => moveCd(a) - moveCd(b) || byName(a, b), 0.8]],
    drawRow(m, x, y, w, h, on) {
      const C = zaC(), u = clamp(Math.min(VW / 1280, VH / 720), 0.5, 1.25), mid = y + h / 2;
      if (!m.id) { text(m.name, x + w / 2, mid, C ? 13 : 15 * u, on ? '#fff' : '#ff9db4', 'center', null); return; }
      const bd = C ? 28 : Math.round(30 * u); zaTypeBadge(m.type, x + 10 + bd / 2, mid, bd);
      const tx = x + 20 + bd, [cl, cc] = CAT[m.category];
      if (C) { text(m.name, tx, mid - 7, 13, '#fff', 'left', null); text(`${cl}  ${m.basePower ? 'POW ' + m.basePower : 'POW -'}  CD ${moveCd(m).toFixed(1)}s`, tx, mid + 9, 10, on ? '#e0f2ff' : ZA.mute, 'left', null); return; }
      text(m.name, tx, mid, Math.round(15 * u), '#fff', 'left', null);
      const c1 = x + w * 0.5; zaRR(c1, mid - 10 * u, w * 0.14, 20 * u, 10 * u); ctx.fillStyle = cc; ctx.fill(); text(cl, c1 + w * 0.07, mid + 1, Math.round(10 * u), '#fff', 'center', null);
      text(m.basePower ? String(m.basePower) : '-', x + w * 0.72, mid, Math.round(14 * u), '#fff', 'center', null); text(moveCd(m).toFixed(1) + 's', x + w * 0.82, mid, Math.round(14 * u), '#fff', 'center', null); text(archWord(m), x + w * 0.88, mid, Math.round(12 * u), ZA.mute, 'left', null);
    },
    drawSide(m, x, y, w, hAvail) {
      const C = zaC(), u = clamp(Math.min(VW / 1280, VH / 720), 0.5, 1.25);
      if (!m.id) { text('Leaves this slot empty', x, y + 30, 15, '#fff', 'left', null); return; }
      const ph = Math.min(w * PV_H / PV_W, C ? hAvail * 0.58 : 9999), pw = ph * PV_W / PV_H;
      drawMovePreview(set, m.id, x + 3, y + 3, pw - 6, ph - 6);
      zaRR(x, y, pw, ph, 12); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke();
      let yy = y + ph + (C ? 14 : 28 * u);
      text(m.name, x + 2, yy, C ? 16 : Math.round(22 * u), '#fff', 'left'); yy += C ? 22 : 30 * u;
      let cx = x + hudChip(x, yy - 10, m.type.toUpperCase(), TYPE_COLOR[m.type], C ? 20 : 22 * u);
      cx += hudChip(cx, yy - 10, CAT[m.category][0], CAT[m.category][1], C ? 20 : 22 * u);
      text(`${m.basePower ? 'POW ' + m.basePower + '  ' : ''}CD ${moveCd(m).toFixed(1)}s`, cx + 4, yy, C ? 11 : 12 * u, '#e0f2ff', 'left', null); yy += C ? 20 : 28 * u;
      const [aw, ad] = ARCH_INFO[archetype(m)] || [archetype(m), ''];
      text(aw.toUpperCase(), x + 2, yy, C ? 12 : 14 * u, ZA.gold, 'left', null); yy += C ? 16 : 20 * u;
      zaWrap(ad + (m.shortDesc ? ' ' + m.shortDesc : ''), x + 2, yy, w - 4, C ? 11 : Math.round(13 * u), '#d8eaff', C ? Math.max(1, Math.floor((y + hAvail - yy) / 16)) : 6);
    },
    onPick: m => onPick(m.id), back,
  });
};
ItemPicker = function (set, onPick, back) {
  const sp = DEX.species[toId(set.species)], NONE = { id: '', name: '(none)', shortDesc: 'No held item.' };
  const mine = it => it.megaStone && DEX.species[it.megaStone]?.baseSpecies === sp.id;
  const all = Object.entries(DEX.items).map(([id, it]) => ({ id, ...it })).sort((a, b) => (mine(b) - mine(a)) || (!!a.megaStone - !!b.megaStone) || a.name.localeCompare(b.name));
  return SearchList({
    title: 'HELD ITEM', all, pinned: [NONE], cur: all.find(it => it.name === set.item) || NONE, rowH: 40,
    match: (it, q) => toId(it.name).includes(q) || (it.megaStone && 'megastone'.startsWith(q)),
    drawRow(it, x, y, w, h, on) {
      const C = zaC(), u = clamp(Math.min(VW / 1280, VH / 720), 0.5, 1.25), mid = y + h / 2;
      itemIcon(it.name, x + 24, mid, C ? 24 : 26 * u);
      const tag = it.id && !ITEM_WORKS(it.id) ? 'does nothing yet' : mine(it) ? 'MEGA STONE' : '';
      ctxW(it.name, C ? 13 : 15 * u); text(it.name, x + 46, mid + (C && tag ? -6 : 0), C ? 13 : Math.round(15 * u), '#fff', 'left', null);
      if (tag) { if (C) text(tag, x + 46, mid + 9, 10, mine(it) ? ZA.gold : (on ? '#e0f2ff' : '#8fb4dc'), 'left', null, 'Silkscreen'); else text(tag, x + w - 14, mid, Math.round(11 * u), mine(it) ? ZA.gold : '#8fb4dc', 'right', null); }
    },
    drawSide(it, x, y, w, hAvail) {
      const C = zaC(), u = clamp(Math.min(VW / 1280, VH / 720), 0.5, 1.25), bs = C ? 80 : Math.round(96 * u);
      zaGlass(x, y, bs, bs, { r: 14, fill: 'rgba(2,16,44,0.6)' }); itemIcon(it.name, x + bs / 2, y + bs / 2, bs * 0.75);
      text(it.name, x + bs + 12, y + bs * 0.34, C ? 16 : Math.round(22 * u), '#fff', 'left');
      if (it.id) text(ITEM_WORKS(it.id) ? 'Works in PokeArena' : 'Does nothing yet', x + bs + 12, y + bs * 0.72, C ? 11 : Math.round(13 * u), ITEM_WORKS(it.id) ? '#7cf0a4' : '#ff9db4', 'left', null);
      zaWrap(it.shortDesc || '', x + 2, y + bs + (C ? 18 : 28 * u), w - 4, C ? 12 : Math.round(14 * u), '#e0f2ff', 8);
    },
    onPick: it => onPick(it.id ? it.name : ''), back,
  });
};

// ================================================================ profile + online on phones ================================================================
const _ProfileDraw = ProfileScene.draw;
ProfileScene.draw = function () {
  if (!zaC()) return _ProfileDraw.call(this);
  bgFill(); zaHeader('PROFILE');
  const A = window.TRAINER_AVATARS || [], st = this.st, n = A.length, lw = 214, top = 52, gx = lw + 18, cell = 58, gw = VW - gx - 18;
  const c = this.cols = Math.max(3, Math.floor(gw / cell)), r = this.rows = Math.max(1, Math.floor((VH - top - 8) / cell));
  // left: the chosen trainer + name
  zaGlass(8, top, lw, VH - top - 8, { r: 16 });
  const as = 92; avatarTile(this.cur, 8 + (lw - as) / 2, top + 10, as, ZA.cyan);
  text((avatarById(this.cur)?.name || '').toUpperCase(), 8 + lw / 2, top + as + 22, 11, ZA.mute, 'center', null);
  const ny = top + as + 40; ZA.track = 2; text('NAME', 20, ny, 10, ZA.cyan, 'left', null); ZA.track = 0;
  zaSearchBox(16, ny + 10, lw - 16, 38, this.name, 'You');
  text(`${this.name.length} / 12`, 8 + lw - 12, ny, 10, ZA.mute, 'right', null, 'Silkscreen');
  zaBtn(16, ny + 54, lw - 16, 38, 'EDIT NAME', () => this.rename(), { icon: 'ph-pencil-simple', size: 12 });
  // right: portraits
  const trows = Math.ceil(n / c), mo = Math.max(0, trows - r);
  if (this.follow) { const row = Math.floor(st.sel / c); st.off = row < st.off ? row : row >= st.off + r ? row - r + 1 : st.off; this.follow = false; }
  st.off = clamp(st.off, 0, mo);
  zaGlass(gx - 6, top, gw + 12, VH - top - 8, { r: 16 });
  ZA.track = 2; text('CHOOSE A PORTRAIT', gx + 4, top + 12, 11, ZA.cyan, 'left', null); ZA.track = 0;
  const gy = top + 22, rr = Math.max(1, Math.floor((VH - gy - 8) / cell)); this.rows = rr;
  const wheel = d => { st.off = clamp(st.off + d, 0, Math.max(0, trows - rr)); };
  for (let i = st.off * c; i < Math.min(n, (st.off + rr) * c); i++) {
    const x = gx + (i % c) * cell, y = gy + (Math.floor(i / c) - st.off) * cell, sz = cell - 4, cur = A[i].id === this.cur, on = i === st.sel;
    hot(x, y, sz, sz, { hover: () => { if (!zaTouch()) st.sel = i; }, click: () => { st.sel = i; this.choose(i); }, wheel });
    zaGlass(x, y, sz, sz, { r: 10, fill: cur ? 'rgba(30,130,210,0.85)' : 'rgba(5,30,80,0.5)', glow: cur ? ZA.cyan : on ? '#fff' : null, line: 'rgba(255,255,255,0.2)' });
    drawAvatar(A[i].id, x + 4, y + 4, sz - 8);
  }
  zaScrollRail(gx + gw + 2, gy, rr * cell - 4, st.off, rr, trows, v => st.off = v);
  backButton(() => setScene(this.back || MenuScene), { top: true });
};

// ================================================================ 3D trainer picker ================================================================
// The trainer who stands at your side of the arena (src/battle/trainer.ts): pick one on a turntable and try its poses.
const TRAINER_POSES = [['', 'Idle'], ['throw', 'Throw'], ['command', 'Command'], ['cheer', 'Cheer'], ['yes', 'Thumbs up'], ['flinch', 'Flinch'], ['sad', 'Defeat'], ['idle_fold', 'Arms folded']];
const TrainerScene = {
  back: null, sel: 0, pose: 0,
  list() { return (window.R3D && R3D.trainers) || []; },
  enter() {
    AUDIO.playMusic(MUSIC.menu);
    const L = this.list(), cur = STORE.get('trainer3d', '');
    this.sel = Math.max(0, L.findIndex(t => t.id === cur)); this.pose = 0;
  },
  pick() { const t = this.list()[this.sel]; if (t) { STORE.set('trainer3d', t.id); uiBlip(880, 0.05); } },
  step(d) { const n = this.list().length; if (!n) return; this.sel = (this.sel + d + n) % n; this.pose = 0; uiBlip(600, 0.03); },
  update() {
    const dir = INPUT.menu, n = TRAINER_POSES.length;
    if (dir === 'left') this.step(-1);
    else if (dir === 'right') this.step(1);
    else if (dir === 'up') { this.pose = (this.pose + n - 1) % n; uiBlip(600, 0.03); }
    else if (dir === 'down') { this.pose = (this.pose + 1) % n; uiBlip(600, 0.03); }
    if (okHit()) this.pick();
    if (backHit()) setScene(this.back || ProfileScene);
  },
  draw() {
    bgFill(); zaHeader('YOUR TRAINER');
    const C = zaC(), s = S(), L = this.list(), t = L[this.sel], mine = STORE.get('trainer3d', '');
    const pad = C ? 8 : Math.max(26, VW * 0.04), top = C ? 52 : Math.max(92, 104 * s), bot = VH - (C ? 10 : Math.max(56, 64 * s));
    const pw = C ? 190 : Math.min(400, Math.max(280, VW * 0.25)), px = VW - pad - pw, sx = pad, sw = px - sx - (C ? 8 : 20), sh = bot - top;
    // the turntable: the 3D canvas shows through this rect
    const ok = !!t && !!(window.R3D && R3D.trainer(t.id, sx, top, sw, sh, TRAINER_POSES[this.pose][0]));
    if (!ok) { ZA.track = 3; text('LOADING', sx + sw / 2, top + sh / 2, C ? 14 : 18 * s, '#fff', 'center', '#000'); ZA.track = 0; }
    zaRR(sx, top, sw, sh, 18); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.stroke();
    const ab = C ? 40 : 54 * s;
    zaBtn(sx + 12, top + sh / 2 - ab / 2, ab, ab, '', () => this.step(-1), { icon: 'ph-caret-left', iconOnly: true, r: ab / 2 });
    zaBtn(sx + sw - 12 - ab, top + sh / 2 - ab / 2, ab, ab, '', () => this.step(1), { icon: 'ph-caret-right', iconOnly: true, r: ab / 2 });
    if (t) {
      // name top-left of the stage, clear of the trainer
      const nx = sx + (C ? 14 : 24 * s), ny = top + (C ? 24 : 40 * s), nf = C ? 26 : Math.max(30, 44 * s);
      zaSplash(t.name.toUpperCase(), nx, ny, nf, { glow: ZA.cyan, align: 'left' });
      text(`${this.sel + 1} / ${L.length}`, nx + 2, ny + nf * 0.72, C ? 10 : Math.max(11, 13 * s), '#fff', 'left', '#000', 'Silkscreen');
      if (t.id === mine) { const bw = C ? 86 : 120 * s, bh = C ? 22 : 30 * s, bx = sx + sw - bw - (C ? 12 : 20 * s), by = top + (C ? 12 : 22 * s); zaGlass(bx, by, bw, bh, { r: bh / 2, fill: 'rgba(30,130,210,0.92)', glow: ZA.cyan }); text('YOURS', bx + bw / 2, by + bh / 2 + 1, C ? 11 : Math.max(12, 14 * s), '#fff', 'center', null); }
    }
    // poses + choose
    zaGlass(px, top, pw, sh, { r: 16 });
    const ix = px + 14, iw = pw - 28;
    ZA.track = 2; text('POSES', ix, top + (C ? 16 : 24 * s), C ? 10 : 12 * s, ZA.cyan, 'left', null); ZA.track = 0;
    const bh = C ? 30 : Math.min(46 * s, (sh - 170 * s) / TRAINER_POSES.length - 8), gap = C ? 5 : 8;
    TRAINER_POSES.forEach(([, label], i) => zaBtn(ix, top + (C ? 28 : 42 * s) + i * (bh + gap), iw, bh, label.toUpperCase(), () => { this.pose = i; uiBlip(600, 0.03); }, { on: i === this.pose, size: C ? 11 : Math.max(12, 15 * s) }));
    const cbh = C ? 38 : 54 * s, chosen = t && t.id === mine;
    zaBtn(ix, bot - cbh - 14, iw, cbh, chosen ? 'YOUR TRAINER' : 'CHOOSE', () => this.pick(), { on: chosen, icon: chosen ? 'ph-check' : 'ph-user', size: C ? 13 : Math.max(14, 18 * s) });
    hint(INPUT.usingPad ? '\u2190 \u2192 trainer   \u2191 \u2193 pose   A choose   B back' : 'Arrows: trainer and pose   Enter: choose   Esc: back');
    backButton(() => setScene(this.back || ProfileScene), { top: C });
  },
};
// the Profile opens it: a button under the name, or Y on a pad
{
  const _pd = ProfileScene.draw, _pu = ProfileScene.update;
  ProfileScene.update = function () { if (INPUT.hit('Y')) { TrainerScene.back = this; uiBlip(880, 0.05); setScene(TrainerScene); return; } _pu.call(this); };
  ProfileScene.draw = function () {
    _pd.call(this);
    const L = (window.R3D && R3D.trainers) || [], cur = L.find(t => t.id === STORE.get('trainer3d', ''));
    const label = '3D TRAINER' + (cur ? ': ' + cur.name.toUpperCase() : '');
    const open = () => { TrainerScene.back = this; uiBlip(880, 0.05); setScene(TrainerScene); };
    if (zaC()) { const lw = 214, ny = 52 + 92 + 40; zaBtn(16, ny + 100, lw - 16, 38, label, open, { icon: 'ph-user', size: 11 }); return; }
    const { X, Y, L: LL } = layout();
    zaBtn(X(30), Y(652), LL(380), LL(52), label, open, { icon: 'ph-user', size: Math.max(12, LL(17)) });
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
  ZA.track = 2; text('YOUR TEAM', 20, top + 14, 11, ZA.cyan, 'left', null); ZA.track = 0;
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
  ZA.track = 1; text('GOES OUT FIRST', 20, ey + 48, 10, ZA.cyan, 'left', null); ZA.track = 0;
  team.mons.slice(0, 6).forEach((mn, k) => { const id = toId(mn.species), tw = 34; uiBtn(this, 'lead' + k, 14 + k * (tw + 1), ey + 58, tw, 38, { selected: k === st.lead, r: 8, draw: (x, y2, w, h) => { const im = portrait(id); if (im) ctx.drawImage(im, x + 2, y2 + 4, w - 4, w - 4); } }, () => { st.lead = k; this.save(); }); });
  // ----- right: host, join, lobbies -----
  uiBtn(this, 'hostpub', rx, top, (rw - 6) / 2, 52, { label: 'PUBLIC LOBBY', sub: 'listed for anyone', size: 14 }, () => hostGame(true));
  uiBtn(this, 'hostpriv', rx + (rw - 6) / 2 + 6, top, (rw - 6) / 2, 52, { label: 'PRIVATE MATCH', sub: 'friends with a code', size: 14 }, () => hostGame(false));
  const jy = top + 60, bw = 36, codeW = 5 * (bw + 4) + 8;
  uiBtn(this, 'code', rx, jy, codeW, 46, { r: 10, fill: this.typing ? '#ffffff22' : undefined, draw: (x, y2) => {
    for (let i = 0; i < 5; i++) { const bx = x + 6 + i * (bw + 4), cur = this.typing && i === this.code.length && Math.floor(performance.now() / 450) % 2; rrect(bx, y2 + 5, bw, 36, 8, '#00000055', i < this.code.length ? '#ffde3b' : '#ffffff33', 2); if (this.code[i]) text(this.code[i], bx + bw / 2, y2 + 24, 20, '#fff', 'center', null); else if (cur) rrect(bx + 9, y2 + 33, 18, 3, 1, '#ffde3b'); }
  } }, () => this.editCode());
  const jw = (rw - codeW - 12) / 2;
  uiBtn(this, 'join', rx + codeW + 6, jy, jw, 46, { label: 'JOIN', size: 14, disabled: this.code.length !== 5, color: '#5ad25a', selected: this.code.length === 5 }, () => joinGame(this.code));
  uiBtn(this, 'paste', rx + codeW + 12 + jw, jy, jw, 46, { label: 'PASTE', size: 12 }, async () => {
    try { const t = (await navigator.clipboard.readText()).toUpperCase().replace(/.*JOIN=/, '').replace(/[^A-Z0-9]/g, '').slice(0, 5); if (t) { this.code = t; this.typing = true; } } catch { this.typing = true; }
  });
  const ly = jy + 54, open = [...this.lobbies.values()].filter(l => Date.now() - l.t < 120000).sort((a, b) => b.t - a.t);
  zaGlass(rx, ly, rw, VH - ly - 8, { r: 14 });
  ZA.track = 2; text('OPEN LOBBIES', rx + 12, ly + 13, 11, ZA.cyan, 'left', null); ZA.track = 0; if (!this.lstatus) text(`${open.length} OPEN`, rx + rw - 12, ly + 13, 10, ZA.mute, 'right', null, 'Silkscreen');
  const rows = 3, rh = 46; this.lOff = clamp(this.lOff, 0, Math.max(0, open.length - rows));
  const lwheel = d => { this.lOff = clamp(this.lOff + d, 0, Math.max(0, open.length - rows)); };
  if (!open.length) { if (this.lstatus.startsWith('Connecting')) spinner(rx + rw / 2, ly + 60, 10); text(this.lstatus || 'No open lobbies. Host one!', rx + rw / 2, ly + (this.lstatus.startsWith('Connecting') ? 90 : 70), 12, ZA.mute, 'center', null); }
  open.slice(this.lOff, this.lOff + rows).forEach((l, k) => {
    const y = ly + 26 + k * rh;
    hot(rx + 6, y, rw - 12, rh - 4, { wheel: lwheel });
    avatarTile(l.av, rx + 10, y + 2, rh - 8, '#ffffff66'); text(l.name, rx + rh + 6, y + 14, 13, '#fff', 'left', null);
    text(`${l.lead ? l.lead + ' / ' : ''}${l.n} mons  ${l.code}`, rx + rh + 6, y + 31, 10, ZA.mute, 'left', null, 'Silkscreen');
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
    ZA.track = 2; text(isPublic ? 'PUBLIC: ALSO IN THE LOBBY LIST' : 'PRIVATE: SHARE THIS CODE', cx, 62, 11, ZA.cyan, 'center', null); ZA.track = 0;
    code.split('').forEach((ch, i) => { const bx = cx - 2.5 * (bw + 6) + i * (bw + 6); zaGlass(bx, 74, bw, bh, { r: 10 }); text(ch, bx + bw / 2, 74 + bh / 2 + 1, 30, '#fff', 'center', null); });
    const recent = performance.now() - sc.copied < 1500, copy = (t, what) => { try { navigator.clipboard.writeText(t); sc.copied = performance.now(); sc.what = what; } catch {} };
    uiBtn(sc, 'copy', cx - 190, 144, 184, 42, { label: recent && sc.what === 'code' ? 'COPIED!' : 'COPY CODE', size: 13 }, () => copy(code, 'code'));
    uiBtn(sc, 'link', cx + 6, 144, 184, 42, { label: recent && sc.what === 'link' ? 'COPIED!' : 'COPY INVITE LINK', size: 12 }, () => copy(joinLink(code), 'link'));
    spinner(cx - 120, 218, 9); text('Waiting for an opponent' + '.'.repeat(Math.floor(performance.now() / 400) % 4), cx - 100, 218, 14, '#fff', 'left', null);
    ZA.track = 1; text('YOUR TEAM', cx - 108, 248, 10, ZA.cyan, 'left', null); ZA.track = 0;
    m.team.forEach((t, i) => portraitTile(toId(t.species), cx - 108 + i * 38, 258, 34, i === 0 ? ZA.cyan : 'rgba(255,255,255,0.3)'));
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
    if (sub) text(sub, cx, 192, 13, ZA.mute, 'center', null);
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
  text('Loading the arena...', cx, 182, 12, ZA.mute, 'center', null);
  zaBar(cx - 160, 200, 320, 14, Math.max(0.03, NET.peerLoad), ['#8ff8ff', '#1fb8d8'], 0); text(Math.round(NET.peerLoad * 100) + '%', cx, 232, 13, '#fff', 'center', null);
  backButton(() => netLeave(''), { top: true });
};

// ================================================================ 3, 2, 1, GO! ================================================================
// B.countdown (seconds left, the sim holds still) then B.goT (GO! while the fight is already on): tools/sim-countdown.mjs.
// Each number pops in big and settles, with a blip; GO! is gold with a rising chime.
let _zaCdLast = -1;
function zaCountdown() {
  if (!B || B.demo) return;
  const cd = B.countdown || 0, go = B.goT || 0;
  if (cd <= 0 && go <= 0) { _zaCdLast = -1; return; }
  const s = zaHudS(), n = cd > 0 ? Math.ceil(cd) : 0, age = cd > 0 ? 1 - (cd - (n - 1)) : 1 - go / 0.9;   // 0 -> 1 through this number
  if (n !== _zaCdLast) { _zaCdLast = n; uiBlip(n ? 700 : 880, n ? 0.04 : 0.3); }
  const label = n ? String(n) : 'GO!', pop = age < 0.14 ? 1.45 - (age / 0.14) * 0.45 : 1;
  const alpha = n ? (age > 0.82 ? 1 - (age - 0.82) / 0.18 : 1) : Math.min(1, (1 - age) * 3);
  const size = (n ? 210 : 240) * s * pop * (n ? 1 : 1 + age * 0.15), x = VW / 2, y = VH * 0.42;
  ctx.save();
  ctx.globalAlpha = alpha * 0.55;   // a soft dark disc behind, so it reads over any arena
  const g = ctx.createRadialGradient(x, y, 0, x, y, size * 1.1); g.addColorStop(0, 'rgba(2,14,40,0.8)'); g.addColorStop(1, 'rgba(2,14,40,0)');
  ctx.fillStyle = g; ctx.fillRect(x - size * 1.2, y - size * 1.2, size * 2.4, size * 2.4);
  ctx.globalAlpha = alpha;
  ctx.font = `${size}px Bungee, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
  ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.1; ctx.strokeStyle = '#06224a'; ctx.strokeText(label, x, y);
  ctx.shadowColor = n ? ZA.cyan : '#ffb000'; ctx.shadowBlur = 34 * s;
  const fg = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2);
  if (n) { fg.addColorStop(0, '#ffffff'); fg.addColorStop(1, '#a8fbff'); } else { fg.addColorStop(0, '#fff6b0'); fg.addColorStop(1, '#ffb000'); }
  ctx.fillStyle = fg; ctx.fillText(label, x, y);
  ctx.restore();
}
{ const hud0 = drawHUD; drawHUD = function () { hud0.apply(this, arguments); zaCountdown(); }; }
// Setup: the difficulty reads like the other values ("Champion (default)", not "champion (default)")
{ const items0 = SetupScene.items; SetupScene.items = function () { const it = items0.apply(this, arguments); for (const x of it) if (x.label === 'Difficulty' && typeof x.value === 'string') x.value = x.value.replace(/^./, (c) => c.toUpperCase()); return it; }; }
// Alt-tab, a click on another window or monitor, a hidden tab: an offline fight pauses itself on the pause menu instead of
// carrying on unattended (online matches keep running: the other player is still there)
function zaAutoPause() {
  if (typeof B === 'undefined' || !B || B.demo || B.over || B.paused || (typeof NET !== 'undefined' && NET.role)) return;
  const sc = typeof SCENE !== 'undefined' ? SCENE : null; if (!sc || !sc.battle || !sc.pause) return;
  B.paused = true; sc.pause.sel = 0; sc.pause.arm = -1;
}
addEventListener('blur', zaAutoPause);
document.addEventListener('visibilitychange', () => { if (document.hidden) zaAutoPause(); });
// The Mega cutscene plays clean, like the games: the HUD (and its head-cam tile) fades out while the sim holds still for
// the evolution, and back in as the fight resumes
{
  const hud1 = drawHUD; let k = 1, last = performance.now();
  drawHUD = function () {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    const cine = !!(typeof B !== 'undefined' && B && B.mega && !B.mega.done && !B.demo);
    k = cine ? Math.max(0, k - dt / 0.25) : Math.min(1, k + dt / 0.45);
    if (k < 0.6) window.ZA_PORTRAIT_RECT = null;
    if (k <= 0.001) return;
    ctx.save(); ctx.globalAlpha *= k;
    try { hud1.apply(this, arguments); } finally { ctx.restore(); }
    if (k < 0.6) window.ZA_PORTRAIT_RECT = null;
  };
}