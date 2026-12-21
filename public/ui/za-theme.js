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
ZI.preload(['house', 'clock', 'user', 'users-three', 'gear', 'gift', 'medal', 'globe', 'game-controller', 'mouse-simple', 'mouse-left-click', 'mouse-right-click', 'mouse-scroll', 'list', 'caret-left', 'caret-right', 'arrow-fat-up', 'arrow-fat-down', 'sword', 'horse', 'chat-circle-dots', 'arrow-elbow-down-left', 'arrow-fat-line-up', 'arrow-line-right', 'backspace', 'arrows-out-cardinal', 'squares-four', 'trophy', 'list-bullets', 'eye', 'crosshair'].map(n => 'ph-' + n)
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
  const s = S(), x = Math.max(26, VW * 0.04), y = Math.max(34, 50 * s), fs = Math.max(20, 28 * s), d = 36 * s + 6, ic = (ZA_HEAD.find(([re]) => re.test(title)) || [0, 'list-bullets'])[1];
  zaRing(x + d / 2, y, d / 2); ctx.fillStyle = 'rgba(4,28,72,0.55)'; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke();
  ZI.draw(ctx, 'ph-' + ic, x + d / 2, y, d * 0.58);
  ZA.track = 3; text(title.toUpperCase(), x + d + 14 * s, y + 1, fs, '#fff', 'left', '#000'); ZA.track = 0;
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
  if (ZA.descNow) { text(ZA.descNow, VW / 2, yy, fs, '#fff', 'center', '#000'); ZA.descNow = ''; return; }
  const parts = s.split(/(\bleft\/right\b|\b(?:A|B|X|Y|LB|RB|Delete|F2|Enter|Esc)\b)/).filter(Boolean).map(p => HINT_ICONS[p] || p);
  const w = iconRow(parts, 0, -999, Math.max(24, 28 * sc), Math.max(11, 14 * sc), '#fff', 'left', true);
  zaRR(VW / 2 - w / 2 - 18, yy - 17, w + 36, 34, 17); ctx.fillStyle = 'rgba(4,28,72,0.6)'; ctx.fill();
  iconRow(parts, VW / 2, yy, Math.max(24, 28 * sc), Math.max(11, 14 * sc), '#fff', 'center');
};
backButton = function (fn) {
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
  ctx.save(); zaRR(x + 1.5, y + 1.5, size - 3, size - 3, r); ctx.clip(); drawAvatar(id, x + 1.5, y + 1.5, size - 3); ctx.restore();
  zaRR(x, y, size, size, r); ctx.lineWidth = ring && ring !== '#fff' ? 3 : 1.6; ctx.strokeStyle = zaMap(ring || '#ffffffaa', ZA_STROKE); ctx.stroke();
};
portraitTile = function (id, x, y, sz, ring) {
  const im = portrait(id), r = Math.max(4, sz * 0.16);
  zaRR(x, y, sz, sz, r); ctx.fillStyle = 'rgba(4,34,84,0.6)'; ctx.fill();
  if (ring) { ctx.lineWidth = 1.6; ctx.strokeStyle = zaMap(ring, ZA_STROKE); ctx.stroke(); }
  if (im) ctx.drawImage(im, x + 2, y + 2, sz - 4, sz - 4);
};

// ---------- generic vertical menu: dark rounded buttons; the selected one scales up and glows ----------
drawMenu = function (items, state, x, y, w, rowH = 54) {
  const s = S(), sel = state.sel, now = performance.now(), rh = (rowH - 8) * s, x0 = x - w / 2;
  if (!state._seen || now - state._seen > 400) state._born = now;
  state._seen = now; state._sc = state._sc || {};
  items.forEach((it, i) => {
    const yy = y + i * rowH * s, on = i === sel, a = ZA.ease((now - state._born - i * 45) / 240), dx = (1 - a) * -46 * s;
    hot(x0, yy, w, rh, { hover: () => state.sel = i, click: fx => { state.sel = i; uiBlip(880, 0.05); if (it.act) it.act(); else if (it.cycle) it.cycle(fx < 0.75 ? -1 : 1); }, wheel: d => it.cycle && it.cycle(d) });
    const sc = state._sc[i] = lerp(state._sc[i] ?? 1, on ? 1.035 : 1, 0.3);
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x0 + w / 2 + dx, yy + rh / 2); ctx.scale(sc, sc); ctx.translate(-w / 2, -rh / 2);
    zaGlass(0, 0, w, rh, { r: rh * 0.3, fill: on ? 'rgba(30,110,190,0.85)' : 'rgba(5,30,80,0.5)', glow: on ? ZA.cyan : null, line: 'rgba(255,255,255,0.24)' });
    const fs = Math.max(12, 19 * s), cy = rh / 2 + 1, lx = 24 * s, rx = w - 24 * s;
    text(it.label, lx, cy, it.value === undefined ? fs * 1.08 : fs, '#fff', 'left', null);
    if (it.value !== undefined) text(`${it.cycle ? '\u2039 ' : ''}${it.value}${it.cycle ? ' \u203A' : ''}`, rx, cy, fs, on ? '#fff' : '#a8fbff', 'right', null);
    ctx.restore();
    if (on) ZA.descNow = it.desc || ZA_DESC[it.label] || '';
  });
};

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
  if (!st._seen || now - st._seen > 400) st._born = now; st._seen = now;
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
SettingsScene.draw = function () {
  bgFill(); const s = S(); zaHeader('SETTINGS');
  const w = Math.min(680 * s + 80, VW * 0.8);
  drawMenu(this.items(), this.st, VW / 2, Math.max(110, 130 * s), w, 64);
  zaCredits(); hint(''); backButton(() => setScene(this.back || MenuScene));
};

function zaCredits() {
  const s = S(), x = Math.max(26, VW * 0.04), sz = Math.max(10, 12 * s), y = VH - Math.max(26, 34 * s);
  text('Icons: game-icons.net (CC BY 3.0), Phosphor Icons (MIT), type icons by duiker101', x, y, sz, ZA.mute, 'left', null, 'Silkscreen');
  // CC-BY arena models (full list with links in CREDITS.txt)
  text('Models: "Fountain" by Poly by Google, "Parasol" by Zsky, "Red/White Beach Umbrella" and "Orange Chaise Lounge Chair" by S. Paul Michael (CC BY); CC0 assets by Quaternius, Kay Lousberg, iPoly3D, Voxel_dev', x, y - sz * 1.5, sz, ZA.mute, 'left', null, 'Silkscreen');
}
const _ControlsDraw = ControlsScene.draw; ControlsScene.draw = function () { _ControlsDraw.call(this); zaCredits(); };

const _LoadingScene = LoadingScene;
LoadingScene = function (cfg) {
  const sc = _LoadingScene(cfg); let f = 0;
  sc.draw = function () {
    bgFill(); const s = S(); f = lerp(f, sc.frac, 0.25);
    if (cfg.player.avatar && cfg.cpu.avatar) vsCards(VW / 2, VH / 2 - 190 * s, 90 * s, cfg.player, cfg.cpu);
    const bw = Math.min(480 * s, VW - 40), bx = VW / 2 - bw / 2, by = VH / 2 + 4 * s;
    if (cfg.arena && cfg.arena.name) text(cfg.arena.name.toUpperCase(), VW / 2, VH / 2 - 78 * s, Math.max(12, 18 * s), '#a8fbff', 'center', '#000');
    ZA.track = 4; text('LOADING', VW / 2, VH / 2 - 34 * s, Math.max(16, 26 * s), '#fff', 'center', '#000'); ZA.track = 0;
    zaBar(bx, by, bw, 16 * s + 2, Math.max(0.03, f), ['#8ff8ff', '#1fb8d8'], 0);
    text(Math.round(f * 100) + '%', VW / 2, by + 44 * s, Math.max(12, 16 * s), '#a8fbff', 'center', null);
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
SetupScene.draw = function () {
  bgFill(); const s = S(); zaHeader('BATTLE SETUP');
  profileChip(VW - 220 * s - 26, Math.max(14, 18 * s), 204 * s, Math.max(36, 42 * s), SetupScene);
  const lw = Math.min(560 * s, VW * 0.44), lx = Math.max(26, VW * 0.04) + lw / 2;
  drawMenu(this.items(), this.st, lx, Math.max(100, 120 * s), lw, 62);
  const x0 = lx + lw / 2 + 36 * s, pw = VW - x0 - Math.max(26, VW * 0.04), tr = TRAINERS[this.st.opp], mine = savedTeams()[this.st.team], lead = clamp(this.st.lead | 0, 0, mine.mons.length - 1);
  const ar = this.st.arena < 0 ? null : ARENAS[this.st.arena], top = Math.max(100, 120 * s), availH = VH - top - 90 * s, ah = Math.min(pw * 0.32, availH * 0.3);
  zaArenaPreview(ar, x0, top, pw, ah);
  text((ar ? ar.name : 'RANDOM ARENA').toUpperCase(), x0 + 22 * s, top + ah - 22 * s - (ar && ar.desc ? 20 * s : 0), Math.max(13, 24 * s), '#fff', 'left', '#000');
  if (ar && ar.desc) text(ar.desc, x0 + 22 * s, top + ah - 22 * s, Math.max(10, 14 * s), '#d8f4ff', 'left', '#000');
  ZA.track = 2; text('ARENA', x0 + 22 * s, top + 22 * s, Math.max(10, 13 * s), '#a8fbff', 'left', '#000'); ZA.track = 0;
  const rowY0 = top + ah + 14 * s, rowH = (VH - rowY0 - 80 * s) / 2, ps = Math.max(28, Math.min(rowH - 40 * s, (pw - 20) / 6 - 8 * s, 96 * s));
  const row = (label, name, col, mons, y, leadI) => {
    ctx.fillStyle = col; zaRR(x0, y + 2, 6, Math.max(16, 20 * s), 3); ctx.fill();
    text(label, x0 + 18 * s, y + Math.max(10, 12 * s), Math.max(12, 17 * s), '#fff', 'left', '#000');
    text(name, x0 + pw, y + Math.max(10, 12 * s), Math.max(10, 13 * s), ZA.mute, 'right', null, 'Silkscreen');
    const step = Math.min(ps + 8 * s, pw / 6);
    mons.forEach((m, i) => {
      const x = x0 + i * step, yy = y + Math.max(22, 28 * s), on = i === leadI;
      portraitTile(toId(m.species), x, yy, ps, on ? ZA.cyan : 'rgba(255,255,255,0.3)');
      if (on) { const bw = 38 * s + 10; zaRR(x + 3, yy + ps - 16 * s, bw, 14 * s, 7 * s); ctx.fillStyle = ZA.cyan; ctx.fill(); text('LEAD', x + 3 + bw / 2, yy + ps - 9 * s + 1, Math.max(8, 9 * s), '#04304a', 'center', null, 'Silkscreen'); }
      const nm = DEX.species[toId(m.species)]?.name || m.species; text(nm.length > 10 ? nm.slice(0, 9) + '.' : nm, x + ps / 2, yy + ps + 11 * s, Math.max(9, 10 * s), on ? '#a8fbff' : '#e8f4ff', 'center', null, 'Silkscreen');
    });
  };
  row('YOU', profileName().toUpperCase(), '#7cf0a4', mine.mons, rowY0, lead);
  row(tr.name.toUpperCase(), tr.title.toUpperCase(), ZA.pink, tr.team, rowY0 + rowH, -1);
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
  let fy = mg + chh + 12 * S;
  const fieldPill = (lbl, col) => { const h = Math.max(16, 21 * S); ctx.font = `${h * 0.58}px Bungee, sans-serif`; const w = ctx.measureText(lbl).width + h * 0.9; hudChip(VW - mg - tOff - w, fy, lbl, col, h); fy += h + 6 * S; };
  if (B.field.weather) { const lbl = { sun: 'HARSH SUN', rain: 'RAIN', sand: 'SANDSTORM', snow: 'SNOW' }[B.field.weather]; fieldPill(B.field.weatherT > 1e6 ? lbl : `${lbl} ${Math.ceil(B.field.weatherT)}s`, { sun: '#d4701f', rain: '#2f64b8', sand: '#a68634', snow: '#4a9cb8' }[B.field.weather] || '#555'); }
  if (B.field.terrain) fieldPill(`${B.field.terrain.toUpperCase()} TERRAIN ${Math.ceil(B.field.terrainT)}s`, { electric: '#a8870a', grassy: '#378a37', psychic: '#a63a93', misty: '#b85f9c' }[B.field.terrain] || '#555');
  B.callouts.filter(c => c.side === -1).forEach((c, i) => { ctx.globalAlpha = clamp((1.6 - c.t) * 3, 0, 1); text(c.s, VW / 2, mg + 20 * S + i * 24 * S, Math.max(13, 18 * S), '#fff', 'center'); ctx.globalAlpha = 1; });

  // ---- bottom left: portrait, tags, name, HP, party row ----
  const P = Math.max(66, 92 * S), q = Math.round(30 * S), step = Math.round(36 * S), rowY = VH - mg - q, px = mg + (touch ? 150 : 0), py = rowY - 14 * S - P;
  const tc = TYPE_COLOR[typesOf(m)[0]] || '#778';
  window.ZA_PORTRAIT_RECT = { x: px, y: py, w: P, h: P };   // CSS px; the live 3D head-cam renders under this tile when ZA_PORTRAIT_LIVE
  const live = !!window.ZA_PORTRAIT_LIVE;
  if (!live) { zaRR(px, py, P, P, 18 * S); const pg = ctx.createLinearGradient(px, py, px + P, py + P); pg.addColorStop(0, tc); pg.addColorStop(1, '#0a2f6e'); ctx.fillStyle = pg; ctx.fill(); }
  const pe = portraitEmotion(me, m), pkey = spriteKey(m), pim = img(window.PORTRAITS?.[pkey]?.[pe.emo]) || img(spriteOf(pkey)?.portrait);
  if (pim && !live) { ctx.save(); zaRR(px, py, P, P, 18 * S); ctx.clip(); ctx.drawImage(pim, Math.round(px + 3 + pe.bump * (P - 6) / pim.naturalWidth), py + 3, P - 6, P - 6); ctx.restore(); }
  zaRR(px, py, P, P, 18 * S); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
  const ix = px + P + 12 * S, th = Math.max(16, 21 * S);
  let tx = ix; tx += hudChip(tx, py + 2 * S, `Lv.${m.level}`, 'rgba(4,28,72,0.85)', th);
  for (const ty of typesOf(m)) tx += hudChip(tx, py + 2 * S, ty.toUpperCase(), TYPE_COLOR[ty], th);
  const name = (m.sp.name + (m.vol.as ? ` (${m.vol.as})` : '')).toUpperCase();
  text(name, ix, py + 2 * S + th + 14 * S, Math.max(15, 27 * S), '#fff', 'left', '#000');
  const fr = clamp(m.hp / m.maxHp, 0, 1); me.hpShow = me.hpShow === undefined ? fr : lerp(me.hpShow, fr, 0.08);
  const bw = Math.max(120, 230 * S), bh = Math.max(10, 15 * S), by = py + P - bh - 19 * S;
  zaBar(ix, by, bw, bh, fr, zaHp(fr), me.hpShow);
  text(`${Math.ceil(m.hp)}/${Math.ceil(m.maxHp)}`, ix + 4 * S, by + bh + 12 * S, Math.max(11, 16 * S), '#fff', 'left', '#000');
  // statuses and stat stages above the portrait
  const chips = [];
  for (const k of ['atk', 'def', 'spa', 'spd', 'spe', 'accuracy', 'evasion']) if (m.stages[k]) chips.push([`${STAT_NAMES[k]}${m.stages[k] > 0 ? '+' : ''}${m.stages[k]}`, m.stages[k] > 0 ? '#2f78f0' : '#d03a55']);
  if (m.status) chips.push([STATUS_LABEL[m.status], ZA_STATUS[m.status]]);
  if (m.vol.confused > 0) chips.push(['CNF', '#b08a2a']);
  let cx0 = px; const cyy = py - th - 6 * S; for (const [l, c] of chips) cx0 += hudChip(cx0, cyy, l, c, th);
  Object.entries(me.screens).filter(([, v]) => v > 0).forEach(([k, v], i) => text(`${DEX.moves[k]?.name || k} ${Math.ceil(v)}`, px, cyy - (chips.length ? th : 0) - 8 * S - i * 15 * S, Math.max(9, 12 * S), '#c8f4ff', 'left'));
  // party row with cyan arrows
  const ax = (right) => right ? px + 16 * S + me.team.length * step : px + 6 * S;
  for (const r of [0, 1]) ZI.draw(ctx, r ? 'ph-caret-right' : 'ph-caret-left', ax(r), rowY + q / 2, 16 * S + 4, ZA.cyan);
  me.team.forEach((tm, i) => {
    const x = Math.round(px + 16 * S + i * step), cur = i === me.cur && !tm.fainted, qy = rowY - (cur ? 5 * S : 0);
    zaRR(x, qy, q, q, 8 * S); ctx.fillStyle = cur ? 'rgba(255,255,255,0.28)' : 'rgba(4,28,72,0.72)'; ctx.fill();
    const tim = img(spriteOf(tm.sp?.sprite)?.portrait);
    if (tim) { ctx.save(); zaRR(x, qy, q, q, 8 * S); ctx.clip(); if (tm.fainted) { ctx.globalAlpha = 0.5; ctx.filter = 'grayscale(1)'; } ctx.drawImage(tim, x + 1, qy + 1, q - 2, q - 2); ctx.restore(); }
    zaRR(x, qy, q, q, 8 * S); ctx.lineWidth = cur ? 3 : 1.5; ctx.strokeStyle = cur ? ZA.cyan : tm.fainted ? 'rgba(255,79,120,0.7)' : 'rgba(255,255,255,0.55)'; ctx.stroke();
    if (!pad && !touch) text(String(i + 1), x + q / 2, qy + q + 8 * S, Math.max(8, 10 * S), '#fff', 'center');
    // touch (touch.js): tap a party tile to swap to it, as the 1-6 keys do (a finger-sized target round the small tile)
    if (window.TOUCH?.on && !tm.fainted && i !== me.cur) {
      const hh = Math.max(q + 6, 44);   // one slot wide (neighbours mustn't overlap), finger tall
      hot(x + q / 2 - step / 2, qy + q / 2 - hh / 2, step, hh, { click: () => { const k = 'Digit' + (i + 1); KEYS[k] = true; setTimeout(() => { KEYS[k] = false; }, 150); } });
    }
  });

  // ---- bottom right: the move diamond ----
  const hd = Math.max(22, 36 * S), R = hd * 1.78, dcx = touch ? VW - Math.max(330, 380 * S) : VW - Math.max(190, 270 * S), dcy = VH - R - hd - Math.max(40, 52 * S);
  m.moves.forEach((mv, i) => {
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
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(dcx, dcy, 3.5 * S, 0, 6.283); ctx.fill();
  // ---- ring gauges: dodge, swap, mega ----
  const rr = Math.max(18, 26 * S), rx = VW - mg - rr - 4, ry = VH - mg - rr - 18 * S, mx = (me._zaMax ||= { dodge: 1.5, swap: 3 });
  mx.dodge = Math.max(mx.dodge, me.dodgeCd); mx.swap = Math.max(mx.swap, me.swapCd);
  if (!touch) zaRing2(rx, ry, rr, 1 - clamp(me.dodgeCd / mx.dodge, 0, 1), ZA.cyan, 'DODGE', pad ? 'xbox_lb' : 'key_space', me.dodgeCd <= 0, 'gi-dodging');
  const swOk = me.swapCd <= 0 || me.freeSwap > 0;
  if (!touch) zaRing2(rx - rr * 2.6, ry, rr * 0.85, me.freeSwap > 0 ? 1 : 1 - clamp(me.swapCd / mx.swap, 0, 1), ZA.cyan, 'SWAP', pad ? 'xbox_rb' : null, swOk, 'gi-cycle', '1-6');
  if (megaTarget(m) && !me.megaUsed) zaRing2(rx, ry - rr * 2.8, rr * 0.9, 1, `hsl(${B.time * 120 % 360},90%,60%)`, 'MEGA', pad ? 'xbox_lt' : 'key_f', true, 'gi-dna1');
  if (me.freeSwap > 0) text(pad ? 'Hold RB to switch out!' : touch ? 'Tap your party to switch out!' : 'Press 1-6 to switch out!', VW / 2, VH - Math.max(60, 80 * S), Math.max(12, 16 * S), '#a8fbff', 'center');
  if (m.vol.recharge > 0) text('Recharging...', VW / 2, VH - Math.max(60, 80 * S), Math.max(12, 16 * S), '#ff9db4', 'center');

  // ---- over the fighters: foe info, move callouts ----
  const fe = foe.ent, fm = activeMon(foe), fp = fe ? worldToScreen(fe.x, fe.y) : { x: -999, y: -999, k: 1 }, cl = zaClampScreen(fp, 70 * S, 60 * S);
  if (fm && fm.sp && fe && fp.x > -900) {
    const k = clamp(fp.k || 1, 0.8, 1.5) * S * 1.3, w = Math.max(110, 120 * k), x = cl.x, y = cl.y - 26 * k - (cl.out ? 0 : 0);
    ctx.save(); ctx.globalAlpha = fe.hidden ? 0.4 : 1;
    const lvw = hudChip(x - w / 2, y - 32 * k, `Lv.${fm.level}`, 'rgba(4,28,72,0.85)', Math.max(14, 17 * k));
    text(fm.sp.name.toUpperCase(), x - w / 2 + lvw + 2, y - 32 * k + Math.max(7, 8.5 * k), Math.max(12, 15 * k), '#fff', 'left', '#000');
    const ffr = clamp(fm.hp / fm.maxHp, 0, 1); foe.hpShow = foe.hpShow === undefined ? ffr : lerp(foe.hpShow, ffr, 0.08);
    zaBar(x - w / 2, y - 12 * k, w, Math.max(6, 8 * k), ffr, ffr > 0.5 ? ['#ff8aa6', '#e8456b'] : ['#ff8aa6', '#d92b4b'], foe.hpShow);
    if (cl.out) { const a = Math.atan2(fp.y - cl.y, fp.x - cl.x); ctx.translate(x, y + 20 * k); ctx.rotate(a); ZI.draw(ctx, 'ph-caret-right', 0, 0, 26 * k, ZA.pink); }
    ctx.restore();
  }
  const slot = [0, 0];
  B.callouts.filter(c => c.side >= 0).forEach(c => {
    const sd = B.sides[c.side], mine = c.side === mi0, e = sd && sd.ent; if (!e) return; const p = worldToScreen(e.x, e.y); if (p.x < -900) return;
    const k = clamp(p.k || 1, 0.8, 1.5) * S, a = clamp(Math.min(c.t * 8, (1.6 - c.t) * 4), 0, 1), up = (mine ? 52 : 74) * k + slot[c.side] * 36 * k; slot[c.side]++;
    const fs = Math.max(12, 16 * k); ctx.font = `${fs}px Bungee, sans-serif`; ctx.letterSpacing = '0px'; const w = ctx.measureText(c.s).width + 28 * k, h = fs + 12 * k, x = clamp(p.x, w / 2 + 6, VW - w / 2 - 6), y = p.y - up;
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
    drawBattle(B.paused ? 0 : 1 / 60);
    if (NET.role === 'host' && !NET.guestReady) { onlineOverlay(); return; }
    const s = S();
    if (B.choose && NET.role && B.choose.side !== meIdx()) text('OPPONENT IS CHOOSING...', VW / 2, VH * 0.3, Math.max(14, 26 * s), '#fff', 'center');
    else if (B.choose) {
      const c = B.choose, side = B.sides[c.side];
      ctx.fillStyle = 'rgba(2,20,56,0.72)'; ctx.fillRect(0, 0, VW, VH);
      if (!c._t0) c._t0 = performance.now();
      zaBanner(c._t0, 'CHOOSE YOUR NEXT POK\u00C9MON', ZA.cyan, VH * 0.22, Math.max(54, 90 * s));
      const n = side.team.length, cw = Math.min(124 * s, (VW - 40) / n - 8), chh = cw * 1.22, gap = 10 * s, tot = n * cw + (n - 1) * gap;
      side.team.forEach((m, i) => {
        const x = VW / 2 - tot / 2 + i * (cw + gap), on = i === c.sel, y = VH * 0.4 - (on ? 14 * s : 0), a = ZA.ease((performance.now() - c._t0 - i * 50 - 150) / 260);
        if (!m.fainted) hot(x, y, cw, chh, { hover: () => c.sel = i, click: () => { c.sel = i; confirmChoose(); } });
        ctx.save(); ctx.globalAlpha = a; ctx.translate(0, (1 - a) * 30);
        zaGlass(x, y, cw, chh, { r: 16 * s, fill: on ? 'rgba(255,255,255,0.95)' : 'rgba(5,30,80,0.65)', glow: on ? ZA.cyan : null });
        const im = img(spriteOf(m.sp?.sprite)?.portrait); if (im) { ctx.globalAlpha = a * (m.fainted ? 0.25 : 1); ctx.drawImage(im, x + cw * 0.1, y + 8 * s, cw * 0.8, cw * 0.8); ctx.globalAlpha = a; }
        text(String(m.sp?.name || '').toUpperCase(), x + cw / 2, y + cw * 0.9 + 8 * s, Math.max(9, 12 * s) * Math.min(1, cw / 110), on ? '#06204a' : '#fff', 'center', null);
        zaBar(x + cw * 0.1, y + chh - 16 * s, cw * 0.8, Math.max(6, 8 * s), clamp(m.hp / m.maxHp, 0, 1), m.fainted ? ['#556', '#445'] : zaHp(m.hp / m.maxHp), 0);
        ctx.restore();
      });
      text(`AUTO-PICK IN ${Math.ceil(c.t)}`, VW / 2, VH * 0.4 + cw * 1.22 + 36 * s, Math.max(11, 16 * s), '#c8f4ff', 'center');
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
      const t = Math.floor(B.time), cw = Math.min(160 * s, VW / 4 - 14), ch = Math.max(46, 66 * s), cg = 10 * s, cx0 = VW / 2 - (cw * 4 + cg * 3) / 2, cy = VH * 0.42;
      [['TIME', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`], ['HITS', me.hits], ['DAMAGE', me.dealt], ['MONS LEFT', `${remaining(me)} / ${me.team.length}`]].forEach(([l, v], i) => {
        const bx = cx0 + i * (cw + cg), a = ZA.ease((performance.now() - this._rt - 300 - i * 70) / 260), yy = cy + (1 - a) * 20;
        ctx.globalAlpha = a; zaGlass(bx, yy, cw, ch, { r: 14 * s });
        text(String(v), bx + cw / 2, yy + ch * 0.4, Math.max(14, 25 * s), '#fff', 'center', null);
        text(l, bx + cw / 2, yy + ch * 0.78, Math.max(9, 12 * s), '#a8fbff', 'center', null); ctx.globalAlpha = 1;
      });
      if (B.endT > 1.5) {
        const bw = Math.min(Math.max(150, 236 * s), VW / 2 - 24), bh = Math.max(38, 52 * s), by = VH * 0.63;
        (NET.role ? [NET.role === 'host' ? ['REMATCH', onlineRematch] : ['WAITING FOR HOST', () => {}], ['LEAVE', () => netLeave('')]] : [['REMATCH', () => { startBattleA(cfg); AUDIO.playMusic(cfg.music); }], ['BACK TO SETUP', () => setScene(SetupScene)]]).forEach(([l, fn], i) => {
          const bx = VW / 2 + (i ? 14 * s : -bw - 14 * s), hov = overRect(bx, by, bw, bh), prim = !i;
          zaGlass(bx, by, bw, bh, { r: bh * 0.3, fill: prim ? 'rgba(30,130,210,0.9)' : 'rgba(5,30,80,0.6)', glow: prim || hov ? ZA.cyan : null });
          text(l, bx + bw / 2, by + bh / 2 + 1, Math.max(12, 18 * s) * Math.min(1, bw / 215), '#fff', 'center', null);
          hot(bx, by, bw, bh, { click: fn });
        });
        hint(INPUT.usingPad ? 'A rematch    B back to setup' : 'Enter rematch    Esc back to setup', VH * 0.63 + bh + Math.max(30, 36 * s));
      }
    } else this._rt = 0;
  };
  return sc;
};
