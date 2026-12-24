// PokeArena 3D: Adventure mode's 2D side (docs/adventure; the vertical slice). Hand-written, NOT generated. Loaded from index.html after
// za-theme.js. It defines AdventureScene (the classic-shaped scene core.js runs: the adventure's title, the walk, the pause) and ADVUI,
// the UI the story in src/adventure (R3D.adventure.game) calls: the dialogue box and its choices (docs/adventure/13 §2), the world HUD
// (16 §2: the place, the party, the talk prompt, emotes), fades, the name keyboard (the kit's zaKeyboardOpen) and the fight wrapper that
// runs a real battle (startBattleA, R3D.load, the BattleScene) and hands its result back. Everything draws with the Z-A kit (za-theme.js,
// docs/ui/VISUAL-PLAN.md): its tokens (ZA), zaRow, zaPrimaryBar, zaInfoCard, zaPennant, zaPrompts, zaDesc, zaShutter, drawMenu,
// backButton. The kit is edited in parallel, so every kit call is looked up by name and skipped if it is missing.
'use strict';

const ADV = (() => {
  const K = name => (typeof window[name] === 'function' ? window[name] : null);
  const call = (name, ...a) => { const f = K(name); return f ? f(...a) : undefined; };
  const sfx = k => { try { call('zaSfx', k); } catch {} };
  const game = () => window.R3D && R3D.adventure && R3D.adventure.game;
  const FR = () => (K('zaFrame') ? zaFrame() : (() => { const u = Math.min(VW / 1536, VH / 864), ox = (VW - 1536 * u) / 2, oy = (VH - 864 * u) / 2; return { u, X: v => ox + v * u, Y: v => oy + v * u }; })());
  const now = () => (window.ZA && ZA.now ? ZA.now() : performance.now());
  const ease = x => (window.ZA && ZA.ease ? ZA.ease(x) : 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3));
  const c01 = x => Math.max(0, Math.min(1, x));
  const calm = () => !!(window.ZA && ZA.calm);
  const pk = s => (K('zaPk') ? zaPk(s) : s);
  const fB = px => (ZA.fB ? ZA.fB(px) : `${px}px Silkscreen, sans-serif`), fD = px => (ZA.fD ? ZA.fD(px) : `${px}px Bungee, sans-serif`), fBR = px => (ZA.fBR ? ZA.fBR(px) : `${px}px "ZA Body", sans-serif`);
  const glyph = (n, x, y, s, col, a) => { if (window.ZA_ICONS) ZA_ICONS.draw(ctx, n, x, y, s, col || '#fff', a == null ? 1 : a); };
  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, h / 2, w / 2))); };
  const okHit = () => INPUT.hit('OK') || INPUT.hit('A') || (!INPUT.usingPad && INPUT.hit('M4'));
  const plateCol = p => (p === 'foeD' ? ZA.foeD : ZA.chip || '#1c2a44');
  const Input3D = () => !!document.pointerLockElement;   // the cursor is captured: the mouse looks

  // ---------------------------------------------------------------- text: <k>keywords</k>, wrapped to the box, two lines a box ----------------------------------------------------------------
  function runs(s) {
    const out = []; let k = false;
    for (const part of String(s).split(/(<\/?k>)/)) { if (part === '<k>') k = true; else if (part === '</k>') k = false; else if (part) out.push({ t: pk(part), k }); }
    return out;
  }
  // words with their keyword flag, greedily into lines of at most maxW in font
  function wrap(s, maxW, font) {
    ctx.save(); ctx.font = font; ctx.letterSpacing = '0px';
    const words = []; for (const r of runs(s)) r.t.split(/(\s+)/).forEach(w => { if (w) words.push({ t: w, k: r.k }); });
    const lines = []; let line = [], w = 0;
    for (const wd of words) {
      const ww = ctx.measureText(wd.t).width;
      if (/^\s+$/.test(wd.t)) { if (line.length) { line.push(wd); w += ww; } continue; }
      if (w + ww > maxW && line.length) { while (line.length && /^\s+$/.test(line[line.length - 1].t)) line.pop(); lines.push(line); line = []; w = 0; }
      line.push(wd); w += ww;
    }
    if (line.length) lines.push(line);
    ctx.restore();
    const pages = []; for (let i = 0; i < lines.length; i += 2) pages.push(lines.slice(i, i + 2));
    return pages.length ? pages : [[]];
  }
  const pageLen = pg => pg.reduce((n, l) => n + l.reduce((m, w) => m + w.t.length, 0), 0);

  // ---------------------------------------------------------------- the dialogue box (13 §2.1, on the 1536×864 frame) ----------------------------------------------------------------
  const D = { cur: null, fast: false };
  function openBox(o) {
    return new Promise(res => {
      const F = FR();
      D.cur = { who: o.who, text: o.text, choices: o.choices || null, card: o.card || null, cancel: o.cancel, sel: 0, res, t0: now(), page: 0, shown: 0, pages: null, fu: 0, dirAt: 0, prevWho: D.lastWho };
      D.lastWho = o.who ? o.who.short : '';
      if (D.cur.choices) D.cur.sel = 0;
      sfx('cycle');
    });
  }
  function boxPages(b) {
    const F = FR(), u = F.u;
    if (!b.pages || b.fu !== u) { b.pages = wrap(b.text, 976 * u, fBR(28 * u)); b.fu = u; }
    return b.pages;
  }
  function boxUpdate(dt) {
    const b = D.cur; if (!b) return;
    const pages = boxPages(b), pg = pages[b.page], len = pageLen(pg), age = (now() - b.t0) / 1000;
    D.fast = !!(KEYS.ShiftLeft || KEYS.ShiftRight || INPUT.held('B') || MOUSE.downR) && !b.choices;
    if (b.shown < len) b.shown = Math.min(len, b.shown + dt * 50 * (D.fast ? 4 : 1));
    const typed = b.shown >= len, last = b.page >= pages.length - 1;
    const ask = b.choices && typed && last;
    if (ask) {
      const n = b.choices.length;
      if (INPUT.menu === 'up') { b.sel = (b.sel + n - 1) % n; sfx('move'); }
      if (INPUT.menu === 'down') { b.sel = (b.sel + 1) % n; sfx('move'); }
      if (MOUSE.wheel) { b.sel = (b.sel + Math.sign(MOUSE.wheel) + n) % n; }
      for (let k = 0; k < Math.min(4, n); k++) if (KEYS_HIT_D('Digit' + (k + 1))) { b.sel = k; return pickChoice(k); }
      if (INPUT.hit('BACKK') && b.cancel != null && age > 0.15) { sfx('back'); return pickChoice(b.cancel); }
    }
    if (age < 0.15) return;
    if (okHit()) {
      if (!typed) { b.shown = len; return; }
      if (!last) { b.page++; b.shown = 0; sfx('cycle'); return; }
      if (b.choices) return pickChoice(b.sel);
      closeBox();
    }
  }
  // digit keys: core's KEYS_HIT is cleared inside INPUT.poll, so read held edges here
  const _dPrev = {};
  function KEYS_HIT_D(code) { const d = !!KEYS[code], h = d && !_dPrev[code]; _dPrev[code] = d; return h; }
  function pickChoice(k) { sfx(k === (D.cur && D.cur.cancel) ? 'back' : 'confirm'); const b = D.cur; D.cur = null; game() && game().swallowTalk(); b.res(k); }
  function closeBox() { const b = D.cur; D.cur = null; game() && game().swallowTalk(); b.res(); }

  function drawBox() {
    const b = D.cur; if (!b) return;
    const F = FR(), u = F.u, X = F.X, Y = F.Y, age = (now() - b.t0) / 1000, a = calm() ? c01(age / 0.12) : ease(age / 0.2);
    const pages = boxPages(b), pg = pages[b.page], typed = b.shown >= pageLen(pg), last = b.page >= pages.length - 1;
    // a click anywhere advances (the rows, drawn later, sit over it)
    hot(0, 0, VW, VH, { click: () => { if (age < 0.15) return; if (!typed) b.shown = 1e9; else if (!last) { b.page++; b.shown = 0; sfx('cycle'); } else if (!b.choices) closeBox(); } });
    ctx.save(); ctx.globalAlpha *= a; if (!calm()) ctx.translate(0, (1 - a) * 16 * u);
    const bx = X(232), by = Y(584), bw = 1072 * u, bh = 136 * u;
    rr(bx, by, bw, bh, 14 * u); ctx.fillStyle = ZA.card3D || 'rgba(1,22,51,0.78)'; ctx.fill();
    // the speaker's name pennant
    if (b.who) {
      const pa = calm() ? 1 : ease((age - 0.06) / 0.18), ph = 36 * u, lab = String(b.who.short || b.who.name).toUpperCase();
      ctx.save(); ctx.globalAlpha *= pa; if (!calm()) ctx.translate(-24 * u * (1 - pa), 0);
      if (K('zaPennant')) zaPennant(X(256), Y(560), null, ph, plateCol(b.who.plate), lab, { u, fs: 15 * u, track: 0.1, ink: '#fff' });
      else { rr(X(256), Y(560), 160 * u, ph, 4 * u); ctx.fillStyle = plateCol(b.who.plate); ctx.fill(); }
      ctx.restore();
    }
    // the text, typed: keywords in the value tone
    ctx.font = fBR(28 * u); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    let left = b.shown;
    pg.forEach((line, li) => {
      let x = X(280); const y = Y(li ? 674 : 632);
      for (const w of line) {
        if (left <= 0) break;
        const t = w.t.slice(0, Math.max(0, Math.floor(left))); left -= w.t.length;
        ctx.fillStyle = w.k ? (ZA.val || '#bfefff') : '#fff'; ctx.fillText(t, x, y + u); x += ctx.measureText(w.t).width;
      }
    });
    // the more caret, bobbing
    if (typed && (!last || !b.choices)) glyph('ph-caret-down', X(1268), Y(696) + (calm() ? 0 : Math.sin(now() / 1000 * 2 * Math.PI / 1.2) * 3 * u), 22 * u, ZA.cue || '#3fd6c6');
    ctx.restore();
    // the choices: kit rows over the box's right end, the last ending at y 568
    if (b.choices && typed && last) {
      const n = b.choices.length, y0 = 568 - (n - 1) * 64 - 56, ca = calm() ? 1 : ease((age - 0.05) / 0.24);
      if (b.card) drawCard(b.card, F, u, ca);
      b.choices.forEach((label, k) => {
        const ea = calm() ? 1 : ease(((now() - b.t0) / 1000 - k * 0.04) / 0.24), x = X(888) + 32 * u * (1 - ea), y = Y(y0 + k * 64), w = 416 * u, h = 56 * u, on = k === b.sel;
        ctx.save(); ctx.globalAlpha *= ea;
        if (K('zaRow')) zaRow(x, y, w, h, { label }, on, u);
        else { rr(x, y, w, h, 8 * u); ctx.fillStyle = on ? '#fefefe' : 'rgba(255,255,255,0.1)'; ctx.fill(); ctx.font = fB(24 * u); ctx.fillStyle = on ? '#2e2d32' : '#fff'; ctx.fillText(label, x + 28 * u, y + h / 2); }
        if (on && K('zaCursor')) zaCursor(x - 2 * u, y + h / 2, 'right', 40 * u);
        ctx.restore();
        hot(x, y, w, h, { hover: () => { if (b.sel !== k) { b.sel = k; sfx('move'); } }, click: () => pickChoice(k) });
      });
    }
  }
  // the Partner Pen's card (04 S04): name and level, types, the four moves, what its first evolution needs
  function drawCard(c, F, u, a) {
    const sp = DEX.species[c.species]; if (!sp) return;
    const x = F.X(232), y = F.Y(200), w = 624 * u, h = 368 * u;
    ctx.save(); ctx.globalAlpha *= a; if (!calm()) ctx.translate(-24 * u * (1 - a), 0);
    const body = (bx, by, bw, bh) => {
      ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
      let tx = bx + 28 * u; const ty = by + 34 * u;
      for (const t of sp.types) {
        if (K('zaTypeBadge')) zaTypeBadge(t, tx + 13 * u, ty, 26 * u);
        ctx.font = fB(20 * u); ctx.fillStyle = '#fff'; ctx.fillText(t, tx + 32 * u, ty + u); tx += 32 * u + ctx.measureText(t).width + 26 * u;
      }
      ctx.font = fB(17 * u); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillText('MOVES', bx + 28 * u, by + 76 * u);
      (c.moves || []).forEach((id, k) => {
        const mv = DEX.moves[id]; if (!mv) return;
        const mx = bx + 28 * u + (k % 2) * (bw / 2 - 14 * u), my = by + 112 * u + Math.floor(k / 2) * 44 * u;
        rr(mx, my - 18 * u, bw / 2 - 42 * u, 36 * u, 6 * u); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
        if (K('zaTypeBadge')) zaTypeBadge(mv.type, mx + 18 * u, my, 22 * u, false);
        ctx.font = fB(19 * u); ctx.fillStyle = '#fff'; ctx.fillText(K('zaFit') ? zaFit(mv.name, bw / 2 - 100 * u) : mv.name, mx + 38 * u, my + u);
        ctx.font = fB(14 * u); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.textAlign = 'right'; ctx.fillText(mv.category === 'Status' ? 'STATUS' : String(mv.basePower), mx + bw / 2 - 54 * u, my + u); ctx.textAlign = 'left';
      });
      ctx.restore();
    };
    const opt = { glyph: 'ph-star-four', title: sp.name, chip: 'Lv ' + c.level, over3d: true, cols: [['HP', c.hp], ['FIRST EVOLUTION', c.evolves || '\u2014']], body };
    if (K('zaInfoCard')) zaInfoCard(x, y, w, h, opt, u);
    else { rr(x, y, w, h, 14 * u); ctx.fillStyle = ZA.card3D; ctx.fill(); body(x, y + 56 * u, w, h - 160 * u); }
    ctx.restore();
  }

  // ---------------------------------------------------------------- banners, toasts, fades, emotes ----------------------------------------------------------------
  const BN = { s: '', sub: '', t0: -1e9 }, TS = { s: '', ok: false, t0: -1e9 }, FD = { a: 1, to: 1, sp: 1, res: null };
  function drawBanner() {
    const age = (now() - BN.t0) / 1000; if (!BN.s || age > 3.2) return;
    const F = FR(), u = F.u, inK = calm() ? c01(age / 0.12) : ease(age / 0.32), out = c01((age - 2.7) / 0.5), a = inK * (1 - out);
    ctx.save(); ctx.globalAlpha *= a; if (!calm()) ctx.translate(-30 * u * (1 - inK), 0);
    const T = BN.s.toUpperCase(), x = F.X(96), y = F.Y(118);
    ctx.font = fD(40 * u); ctx.letterSpacing = 3.2 * u + 'px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(1,22,51,0.6)'; ctx.shadowBlur = 14 * u; ctx.fillStyle = '#fff'; ctx.fillText(pk(T), x, y); ctx.shadowBlur = 0; ctx.letterSpacing = '0px';
    const tw = ctx.measureText(pk(T)).width;
    ctx.fillStyle = ZA.lime || '#b5d647'; ctx.fillRect(x, y + 30 * u, Math.min(tw, 120 * u) * inK, 4 * u);
    if (BN.sub) { ctx.font = fB(20 * u); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.shadowColor = 'rgba(1,22,51,0.6)'; ctx.shadowBlur = 8 * u; ctx.fillText(pk(BN.sub), x, y + 58 * u); }
    ctx.restore(); ctx.letterSpacing = '0px';
  }
  function drawToast() {
    const age = (now() - TS.t0) / 1000; if (!TS.s || age > 2.4) return;
    const F = FR(), u = F.u, a = c01(age / 0.15) * (1 - c01((age - 2) / 0.4)), s = pk(TS.s);
    ctx.save(); ctx.globalAlpha *= a; ctx.font = fB(22 * u); ctx.letterSpacing = '0px';
    const g = 20 * u, tw = ctx.measureText(s).width, h = 40 * u, w = 20 * u + g + 10 * u + tw + 20 * u, x = VW / 2 - w / 2, y = F.Y(150);
    rr(x, y - h / 2, w, h, 4 * u); ctx.fillStyle = TS.ok ? (ZA.mint || '#1ce1b6') : (ZA.hudSlab || 'rgba(1,14,34,0.62)'); ctx.fill();
    glyph('ph-check', x + 20 * u + g / 2, y, g, TS.ok ? ZA.ink : '#fff');
    ctx.fillStyle = TS.ok ? ZA.ink : '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(s, x + 20 * u + g + 10 * u, y + u);
    ctx.restore();
  }
  function fadeTick(dt) {
    if (FD.a !== FD.to) { const s = dt / Math.max(0.01, FD.sp); FD.a = FD.a < FD.to ? Math.min(FD.to, FD.a + s) : Math.max(FD.to, FD.a - s); }
    if (FD.a === FD.to && FD.res) { const r = FD.res; FD.res = null; r(); }
  }
  function drawFade() { if (FD.a > 0.001) { ctx.save(); ctx.globalAlpha = FD.a; ctx.fillStyle = '#010d22'; ctx.fillRect(0, 0, VW, VH); ctx.restore(); } }
  function drawEmotes(list) {
    const u = FR().u;
    for (const e of list) {
      if (e.x < -900) continue;
      const k = calm() ? 1 : (window.ZA && ZA.eBack ? ZA.eBack(e.age / 0.18) : ease(e.age / 0.18)), out = c01((e.age - (e.life - 0.14)) / 0.14), r = 20 * u * k;
      ctx.save(); ctx.globalAlpha *= 1 - out;
      ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, 6.283); ctx.fillStyle = e.foe ? (ZA.foe || '#dc5f6f') : (ZA.hudSlab || 'rgba(1,14,34,0.62)'); ctx.fill();
      ctx.font = fD(26 * u * k); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(e.glyph, e.x, e.y + 2 * u);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------- the world HUD (16 §2) ----------------------------------------------------------------
  function drawHud(h, a) {
    if (a <= 0.001) return;
    const F = FR(), u = F.u, X = F.X, Y = F.Y;
    ctx.save(); ctx.globalAlpha *= a;
    // the party, bottom left: portrait on its type's pastel, name, level pill, HP bar
    h.party.forEach((m, i) => {
      const x = X(40), y = Y(792 - (h.party.length - 1 - i) * 74), w = 340 * u, hh = 62 * u, fr = m.maxHp ? m.hp / m.maxHp : 0, out = m.hp <= 0;
      rr(x, y - hh / 2, w, hh, 10 * u); ctx.fillStyle = ZA.hudSlab || 'rgba(1,14,34,0.62)'; ctx.fill();
      const ps = 50 * u, px = x + 6 * u, py = y - ps / 2;
      if (K('zaPastel')) zaPastel(px, py, ps, ps, m.types[0] || 'Normal', 8 * u); else { rr(px, py, ps, ps, 8 * u); ctx.fillStyle = '#c4ecfd'; ctx.fill(); }
      const im = typeof portrait === 'function' ? portrait(m.species) : null;
      if (im) { ctx.save(); if (out) ctx.filter = 'grayscale(1) brightness(0.8)'; ctx.drawImage(im, px + 2 * u, py + 2 * u, ps - 4 * u, ps - 4 * u); ctx.restore(); }
      ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
      ctx.font = fB(21 * u); ctx.fillStyle = '#fff'; ctx.fillText(K('zaFit') ? zaFit(pk(m.name), 170 * u) : m.name, x + 66 * u, y - 12 * u);
      const lv = 'Lv ' + m.level; ctx.font = fB(15 * u); const lw = ctx.measureText(lv).width + 14 * u;
      rr(x + w - 12 * u - lw, y - 24 * u, lw, 22 * u, 11 * u); ctx.fillStyle = ZA.lvPill || '#5aa6be'; ctx.fill();
      ctx.fillStyle = ZA.lvText || '#eafcff'; ctx.textAlign = 'center'; ctx.fillText(lv, x + w - 12 * u - lw / 2, y - 12 * u + u);
      // the bar and the numbers
      const bx = x + 66 * u, bw = w - 66 * u - 14 * u, by = y + 12 * u;
      rr(bx, by - 4 * u, bw, 8 * u, 4 * u); ctx.fillStyle = ZA.hpTrack || 'rgba(1,14,34,0.55)'; ctx.fill();
      if (fr > 0) { rr(bx, by - 4 * u, Math.max(8 * u, bw * fr), 8 * u, 4 * u); ctx.fillStyle = K('zaHpCol') ? zaHpCol(fr) : fr > 0.5 ? '#41cd74' : fr > 0.2 ? '#e6c94b' : '#ef5350'; ctx.fill(); }
      ctx.font = fB(14 * u); ctx.textAlign = 'right'; ctx.fillStyle = out ? (ZA.foe || '#dc5f6f') : 'rgba(255,255,255,0.8)';
      ctx.fillText(out ? 'FAINTED' : `${Math.ceil(m.hp)} / ${m.maxHp}`, bx + bw, by + 17 * u);
      ctx.restore();
    });
    if (!h.party.length) {
      ctx.save(); ctx.font = fB(18 * u); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.shadowColor = 'rgba(1,22,51,0.7)'; ctx.shadowBlur = 6 * u; ctx.fillText('No partner yet \u00B7 Kingpost Bridge is north', X(44), Y(806)); ctx.restore();
    }
    // the place, top left (a small pennant once the banner has gone)
    if (h.place && (now() - BN.t0) / 1000 > 3.2 && K('zaPennant')) zaPennant(X(40), Y(36), null, 30 * u, ZA.mint || '#1ce1b6', h.place.toUpperCase(), { u, fs: 15 * u, track: 0.1, glyph: 'ph-map-pin', ink: ZA.ink });
    // the talk prompt, bottom centre: the active device's glyph, the verb and who or what
    if (h.prompt) {
      const gl = INPUT.usingPad ? 'xbox_a' : 'key_e', gh = 30 * u, s = h.prompt.verb + '  ' + pk(h.prompt.label);
      ctx.save(); ctx.font = fB(22 * u); ctx.letterSpacing = '0px'; const tw = ctx.measureText(s).width, gw = typeof iconW === 'function' ? iconW(gl, gh) : gh;
      const w = 16 * u + gw + 12 * u + tw + 20 * u, x = VW / 2 - w / 2, y = Y(700), hh = 46 * u;
      rr(x, y - hh / 2, w, hh, 6 * u); ctx.fillStyle = ZA.hudSlab || 'rgba(1,14,34,0.62)'; ctx.fill();
      if (typeof icon === 'function') icon(gl, x + 16 * u, y, gh, 'left');
      ctx.font = fB(22 * u); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(s, x + 16 * u + gw + 12 * u, y + u);
      ctx.restore();
    }
    // the controls in hand, bottom right
    if (K('zaPrompts')) {
      const pad = INPUT.usingPad;
      zaPrompts(pad ? [[['xbox_ls'], 'Move'], [['xbox_rs'], 'Look'], [['xbox_b'], 'Sprint'], [['xbox_start'], 'Menu']]
        : [[['key_w', 'key_a', 'key_s', 'key_d'], 'Move'], [['mouse'], Input3D() ? 'Look' : 'Click to look'], [['key_shift'], 'Sprint'], [['key_esc'], 'Menu']], X(1488), Y(830), u);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- the UI the story calls ----------------------------------------------------------------
  const UI = {
    get open() { return !!D.cur || PZ.on || (typeof ZKB !== 'undefined' && !!ZKB); },
    say(who, text) { return openBox({ who, text }); },
    ask(who, text, choices, o = {}) { return openBox({ who, text, choices, card: o.card, cancel: o.cancel }); },
    name(title, value) {
      return new Promise(res => {
        const ok = K('zaKeyboardOpen') && zaKeyboardOpen({ title, value, max: 12, allow: /[\w .'!?-]/, done: t => res(String(t || '').trim() || null), cancel: () => res(null) });
        if (!ok) { const t = window.prompt(title, value); res(t === null ? null : String(t).trim() || null); }
      });
    },
    banner(s, sub) { BN.s = s; BN.sub = sub || ''; BN.t0 = now(); sfx('tab'); },
    toast(s, ok) { TS.s = s; TS.ok = !!ok; TS.t0 = now(); },
    fade(to, secs) { return new Promise(res => { if (FD.res) FD.res(); FD.to = to; FD.sp = Math.max(0.01, secs); FD.res = res; if (FD.a === to) { FD.res = null; res(); } }); },
    fight(cfg, meta) { return new Promise(res => { setScene(EncounterScene(cfg, meta, res)); }); },
  };
  window.ADVUI = UI;

  // ---------------------------------------------------------------- the pause (16 §3, at slice size) ----------------------------------------------------------------
  const PZ = { on: false, t0: 0, st: { sel: 0 }, armQuit: false };
  function pauseItems() {
    const g = game(), F = FR();
    return [
      { label: 'Resume', desc: 'Back to the walk.', act: () => { PZ.on = false; } },
      { label: 'Save', desc: 'Save your journey here. Continue picks it up from this spot.', act: () => { if (g && g.save()) { UI.toast('Journey saved', true); sfx('confirm'); } PZ.on = false; } },
      { label: 'Settings', open: true, desc: 'Camera, sound and graphics.', act: () => { if (typeof SettingsScene !== 'undefined') { SettingsScene.back = AdventureScene; AdventureScene._back = true; setScene(SettingsScene); } } },
      { label: 'Controls', open: true, desc: 'Every button and key.', act: () => { if (typeof ControlsScene !== 'undefined') { ControlsScene.back = AdventureScene; AdventureScene._back = true; setScene(ControlsScene); } } },
      { label: 'Quit to title', ask: 'Leave for the title? Unsaved steps are lost.', kind: PZ.armQuit && PZ.st.sel === 4 ? 'armed' : undefined, armT: PZ.armT, desc: 'Back to the adventure\u2019s title. Your last save stays.',
        act: () => { if (!PZ.armQuit) { PZ.armQuit = true; PZ.armT = performance.now(); sfx('deny'); return; } PZ.on = false; PZ.armQuit = false; g && g.toTitle(); AdventureScene.toTitle(); } },
    ];
  }
  function pauseUpdate(dt) {
    const items = pauseItems();
    if (PZ.st.sel !== 4) PZ.armQuit = false;
    if (INPUT.hit('START') || INPUT.hit('BACKK')) { if (PZ.armQuit) PZ.armQuit = false; else { PZ.on = false; sfx('back'); } return; }
    if (typeof runMenu === 'function') runMenu(PZ.st, items, dt);
  }
  function drawPause() {
    const F = FR(), u = F.u, X = F.X, Y = F.Y, age = (now() - PZ.t0) / 1000, E = (d, dur) => (calm() ? c01((age - d) / 0.12) : ease((age - d) / dur));
    ctx.save(); ctx.globalAlpha *= E(0, 0.16); ctx.fillStyle = 'rgba(1,22,51,0.5)'; ctx.fillRect(0, 0, VW, VH);
    const g = ctx.createLinearGradient(0, 0, X(900), 0); g.addColorStop(0, 'rgba(1,22,51,0.45)'); g.addColorStop(1, 'rgba(1,22,51,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH); ctx.restore();
    hot(0, 0, VW, VH, {});
    ctx.save(); ctx.globalAlpha *= E(0, 0.22); if (K('zaHeader')) zaHeader('ADVENTURE', undefined, 'globe'); ctx.restore();
    const items = pauseItems();
    const ys = [120, 200, 264, 344, 424];
    PZ.st.place = i => ({ y: Y(ys[Math.min(i, ys.length - 1)]), h: 56 * u });
    if (typeof drawMenu === 'function') drawMenu(items, PZ.st, X(376), Y(120), 560 * u, 64);
    // the trainer card on the right: name, partner, place, steps
    const gm = game(), h = gm ? gm.hud() : null, ca = E(0.08, 0.28);
    if (gm && K('zaInfoCard')) {
      ctx.save(); ctx.globalAlpha *= ca; if (!calm()) ctx.translate(32 * u * (1 - ca), 0);
      const lead = h.party[0];
      zaInfoCard(X(760), Y(120), 600 * u, 408 * u, {
        glyph: 'ph-identification-card', title: gm.name, chip: h.place || 'Cirra', over3d: true,
        cols: [['PARTY', h.party.length + ' / 6'], ['STEPS', Math.round(gm.steps).toLocaleString('en-US')], ['RING WORDS', gm.flags.intro ? '2 of 9' : '\u2014']],
        body: (bx, by, bw, bh) => {
          ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
          if (lead) {
            const im = typeof portrait === 'function' ? portrait(lead.species) : null, ps = 132 * u;
            if (K('zaPastel')) zaPastel(bx + 28 * u, by + 28 * u, ps, ps, lead.types[0] || 'Normal', 12 * u);
            if (im) ctx.drawImage(im, bx + 32 * u, by + 32 * u, ps - 8 * u, ps - 8 * u);
            ctx.font = fB(28 * u); ctx.fillStyle = '#fff'; ctx.fillText(pk(lead.name), bx + 184 * u, by + 54 * u);
            ctx.font = fB(19 * u); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillText(`Lv ${lead.level} \u00B7 ${lead.hp > 0 ? Math.ceil(lead.hp) + ' / ' + lead.maxHp + ' HP' : 'Fainted'}`, bx + 184 * u, by + 92 * u);
            let tx = bx + 184 * u; for (const t of lead.types) { if (K('zaTypeBadge')) zaTypeBadge(t, tx + 13 * u, by + 130 * u, 26 * u); tx += 34 * u; }
            // the rest of the party: a tile each, greyed when fainted
            h.party.slice(1).forEach((m, k) => { const s2 = 52 * u, x2 = bx + 28 * u + k * (s2 + 10 * u), y2 = by + 178 * u, im2 = typeof portrait === 'function' ? portrait(m.species) : null; if (K('zaPastel')) zaPastel(x2, y2, s2, s2, m.types[0] || 'Normal', 8 * u); if (im2) { ctx.save(); if (m.hp <= 0) ctx.filter = 'grayscale(1) brightness(0.8)'; ctx.drawImage(im2, x2 + 2 * u, y2 + 2 * u, s2 - 4 * u, s2 - 4 * u); ctx.restore(); } });
          } else { ctx.font = fBR(22 * u); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillText('No partner yet. Warden Orrell waits at Kingpost Bridge.', bx + 28 * u, by + 60 * u); }
          ctx.restore();
        },
      }, u);
      ctx.restore();
    }
    const it = items[PZ.st.sel] || items[0];
    if (K('zaDesc')) zaDesc(PZ.armQuit && PZ.st.sel === 4 ? `Press ${INPUT.usingPad ? 'A' : 'Enter'} again to leave. ${INPUT.usingPad ? 'B' : 'Esc'} cancels.` : it.desc || '', VW / 2, Y(754), X(96), X(1440), u, E(0.16, 0.2), E(0.16, 0.3));
    ZA.descNow = '';
    if (K('zaPrompts')) zaPrompts([[[INPUT.usingPad ? 'xbox_a' : 'key_enter'], 'Select']], K('zaSlotR') ? zaSlotR(zaEdges()) : X(1318), Y(830), u);
    if (typeof backButton === 'function') backButton(() => { PZ.on = false; sfx('back'); }, { label: 'Resume' });
  }

  // ---------------------------------------------------------------- the adventure's title ----------------------------------------------------------------
  const TI = { st: { sel: 0 }, t0: 0, arm: false, err: '' };
  function titleItems() {
    const g = game(), info = g && g.saveInfo(), ready = !!(g && g.ready);
    const items = [];
    const newJ = { label: 'New Journey', desc: info ? 'Start again from Brambleford. Your save is replaced the next time you save.' : 'Begin your journey in Brambleford, on your Ringing Day.', act: () => startNew() };
    if (info) {
      items.push({ label: 'Continue', primary: true, desc: `${info.name} \u00B7 ${info.place} \u00B7 saved ${new Date(info.t).toLocaleString()}`, act: () => startContinue() });
      items.push(Object.assign(newJ, { kind: TI.arm && TI.st.sel === 1 ? 'armed' : undefined, ask: 'Start over? Press again.', armT: TI.armT, act: () => { if (!TI.arm) { TI.arm = true; TI.armT = performance.now(); sfx('deny'); return; } TI.arm = false; startNew(); } }));
    } else items.push(Object.assign(newJ, { primary: true }));
    items.push({ label: 'Main menu', desc: 'Back to PokeArena\u2019s main menu.', act: () => { AdventureScene.leave(); } });
    if (!ready) items.forEach(it => { if (it.label !== 'Main menu') it.kind = 'dis'; });
    return items;
  }
  function startNew() {
    const nm = typeof profileName === 'function' ? profileName() : 'You';
    const go = name => { const g = game(); if (!g) return; UI.fade(1, 0).then(() => {}); FD.a = 1; AdventureScene.mode = 'world'; g.newGame(name); };
    if (!nm || nm === 'You') UI.name('Your name', '').then(n => { if (n) { try { STORE.set('playerName', n.replace(/[^\w .'-]/g, '').slice(0, 12)); } catch {} go(n); } });
    else go(nm);
  }
  function startContinue() {
    const g = game(); if (!g) return;
    FD.a = 1; FD.to = 1;
    if (g.continue()) { AdventureScene.mode = 'world'; UI.fade(0, 0.7); }
  }
  function drawTitle() {
    const F = FR(), u = F.u, X = F.X, Y = F.Y, g = game(), ready = !!(g && g.ready), age = (now() - TI.t0) / 1000, E = (d, dur) => (calm() ? c01((age - d) / 0.12) : ease((age - d) / dur));
    if (!ready) { if (K('zaBg')) zaBg('link'); else { ctx.fillStyle = '#03183a'; ctx.fillRect(0, 0, VW, VH); } }
    // navy grades so the words read over the flyover
    const gr = ctx.createLinearGradient(0, 0, X(980), 0); gr.addColorStop(0, 'rgba(1,22,51,0.72)'); gr.addColorStop(1, 'rgba(1,22,51,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, VW, VH);
    const gb = ctx.createLinearGradient(0, Y(640), 0, VH); gb.addColorStop(0, 'rgba(1,22,51,0)'); gb.addColorStop(1, 'rgba(1,22,51,0.7)'); ctx.fillStyle = gb; ctx.fillRect(0, Y(640), VW, VH);
    // the lockup: CIRRA in the display caps, the ADVENTURE pennant after it
    ctx.save(); ctx.globalAlpha *= E(0, 0.3); if (!calm()) ctx.translate(-24 * u * (1 - E(0, 0.3)), 0);
    ctx.font = fD(92 * u); ctx.letterSpacing = 6 * u + 'px'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(1,22,51,0.6)'; ctx.shadowBlur = 20 * u; ctx.shadowOffsetY = 5 * u; ctx.fillStyle = '#fff'; ctx.fillText('CIRRA', X(96), Y(150)); ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    const tw = ctx.measureText('CIRRA').width; ctx.letterSpacing = '0px';
    if (K('zaPennant')) zaPennant(X(96) + tw + 20 * u, Y(150) - 22 * u, null, 44 * u, ZA.accent || '#1fd9ff', 'ADVENTURE', { u, fs: 22 * u, ink: ZA.ink });
    ctx.font = fBR(24 * u); ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.fillText('A walk from Brambleford to Kingpost Bridge. Vertical slice.', X(98), Y(216));
    ctx.restore();
    // the list: the one primary bar, then option rows
    const items = titleItems();
    TI.st.sel = Math.max(0, Math.min(items.length - 1, TI.st.sel));
    const st = TI.st; st.place = i => (i === 0 ? { y: Y(330), h: 64 * u } : { y: Y(330 + 88 + (i - 1) * 64), h: 56 * u });
    if (typeof drawMenu === 'function') drawMenu(items, st, X(376), Y(330), 560 * u, 64);
    // the save's card
    const info = g && g.saveInfo();
    if (info && K('zaInfoCard')) {
      ctx.save(); ctx.globalAlpha *= E(0.1, 0.3);
      zaInfoCard(X(760), Y(330), 520 * u, 290 * u, {
        glyph: 'ph-floppy-disk', title: info.name, chip: info.place, over3d: true,
        cols: [['PARTY', info.party.length ? info.party.map(p => 'Lv ' + p.level).join(' \u00B7 ') : 'None'], ['SAVED', new Date(info.t).toLocaleDateString()]],
        body: (bx, by, bw, bh) => { info.party.forEach((p, k) => { const im = typeof portrait === 'function' ? portrait(p.species) : null, s = 76 * u, x = bx + 28 * u + k * (s + 10 * u), y = by + (bh - s) / 2; const sp = DEX.species[p.species]; if (K('zaPastel')) zaPastel(x, y, s, s, (sp && sp.types[0]) || 'Normal', 10 * u); if (im) ctx.drawImage(im, x + 3 * u, y + 3 * u, s - 6 * u, s - 6 * u); }); },
      }, u);
      ctx.restore();
    }
    // loading the world
    if (!ready) {
      const f = g ? g.progress : 0, bw = 420 * u, bx = X(96), by = Y(700);
      ctx.save(); ctx.font = fB(18 * u); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(TI.err || (g ? 'Building Brambleford\u2026 ' + Math.round(f * 100) + '%' : 'Loading the adventure\u2026'), bx, by - 24 * u);
      rr(bx, by - 5 * u, bw, 10 * u, 5 * u); ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fill();
      rr(bx, by - 5 * u, Math.max(10 * u, bw * f), 10 * u, 5 * u); ctx.fillStyle = ZA.accent || '#1fd9ff'; ctx.fill();
      ctx.restore();
    }
    const it = items[TI.st.sel] || items[0];
    if (K('zaDesc')) zaDesc(it && it.kind === 'armed' ? `Press ${INPUT.usingPad ? 'A' : 'Enter'} again to start over.` : (it && it.desc) || '', VW / 2, Y(754), X(96), X(1440), u, E(0.2, 0.2), E(0.2, 0.3));
    ZA.descNow = '';
    if (K('zaPrompts')) zaPrompts([[[INPUT.usingPad ? 'xbox_a' : 'key_enter'], 'Select']], K('zaSlotR') ? zaSlotR(zaEdges()) : X(1318), Y(830), u);
    if (typeof backButton === 'function') backButton(() => AdventureScene.leave(), { label: 'Main menu' });
  }

  // ---------------------------------------------------------------- AdventureScene ----------------------------------------------------------------
  const AdventureScene = {
    zaFramed: true,
    mode: 'title',
    _back: false,
    enter() {
      // back from Settings / Controls (opened from the pause) or from a fight: the walk carries on where it was
      if (this._back) { this._back = false; PZ.on = true; PZ.t0 = now(); return; }
      if (this.mode === 'world' && game()) return;
      this.mode = 'title'; TI.t0 = now(); TI.arm = false; TI.err = ''; FD.a = 0; FD.to = 0;
      try { AUDIO.playMusic(''); } catch {}
      if (window.R3D && R3D.adventure) R3D.adventure.load().then(g => g.load()).catch(e => { TI.err = 'The adventure could not load: ' + (e && e.message || e); });
      else TI.err = 'The 3D view is not running.';
      const g = game(); if (g) g.toTitle();
    },
    toTitle() { this.mode = 'title'; TI.t0 = now(); TI.st.sel = 0; FD.a = 0; FD.to = 0; D.cur = null; },
    leave() { const g = game(); if (g) g.toTitle(); this.mode = 'title'; if (typeof MenuScene !== 'undefined') setScene(MenuScene); },
    update(dt) {
      const g = game();
      fadeTick(dt);
      if (this.mode === 'title') {
        if (typeof ZKB !== 'undefined' && ZKB) { g && g.update(dt); return; }
        if (TI.st.sel !== 1) TI.arm = false;
        if (INPUT.hit('BACKK') && !TI.arm) { this.leave(); return; }
        if (INPUT.hit('BACKK')) TI.arm = false;
        if (typeof runMenu === 'function') runMenu(TI.st, titleItems(), dt);
        g && g.update(dt);
        return;
      }
      if (!g) return;
      if (PZ.on) pauseUpdate(dt);
      else if (D.cur) boxUpdate(dt);
      else if (!(typeof ZKB !== 'undefined' && ZKB) && (INPUT.hit('START') || g.pauseAsked) && !g.busy) { g.pauseAsked = false; PZ.on = true; PZ.t0 = now(); PZ.st.sel = 0; sfx('tab'); }
      g.pauseAsked = false;
      g.update(dt);
    },
    draw() {
      const g = game();
      if (g) g.draw();
      if (this.mode === 'title' || !g) { drawTitle(); drawFade(); return; }
      const h = g.hud(), hudA = D.cur || PZ.on ? 0 : 1;
      this._hudA = (this._hudA ?? 1) + (hudA - (this._hudA ?? 1)) * 0.2;
      drawEmotes(h.emotes);
      drawHud(Object.assign({}, h, { prompt: D.cur || PZ.on || h.busy ? null : h.prompt }), this._hudA);
      drawBanner();
      drawBox();
      drawToast();
      if (PZ.on) drawPause();
      drawFade();
    },
  };

  // ---------------------------------------------------------------- the fight: encounter shutter -> load -> the real battle -> back ----------------------------------------------------------------
  // The battle runs exactly as Battle vs CPU runs it (startBattleA, R3D.load / attach, the kit's BattleScene with its HUD, pause and
  // choose-next); this wraps it so the adventure's own pause items show (Resume, Settings, Controls, Run away from a wild one), and so
  // its end goes back to the walk after the VICTORY / DEFEAT bands instead of to the result list and battle setup.
  function EncounterScene(cfg, meta, done) {
    let loaded = false, started = false, t = 0, t0 = -1, failed = '';
    const wild = meta.kind === 'wild';
    try { (window.AUDIO && AUDIO.playMusic) && AUDIO.playMusic(''); } catch {}
    Promise.all([typeof preload === 'function' && typeof assetSrcs === 'function' ? preload(assetSrcs(cfg)) : null, window.R3D && R3D.load(cfg)])
      .then(() => { loaded = true; }, e => { failed = String(e && e.message || e); loaded = true; });
    return {
      battle: false,
      update(dt) {
        t += dt;
        if (loaded && t > 0.7 && !started) {
          started = true; t0 = t;
          try { startBattleA(cfg); if (meta.onStart) meta.onStart(B); }
          catch (e) { console.error('[adventure] fight', e); setScene(AdventureScene); done('run'); return; }
        }
        if (started && (!window.R3D || R3D.ready || t - t0 > 12)) {
          if (B && !B.demo) B.countdown = 3;
          setScene(AdvBattle(cfg, meta, done));
        }
      },
      draw() {
        const F = FR(), u = F.u, k = c01(t / 0.35), e = calm() ? k : (window.ZA && ZA.eIn ? ZA.eIn(k) : k * k * k);
        // a white flash, then the shutter closes over the frozen walk
        if (t < 0.25) { ctx.save(); ctx.globalAlpha = 0.85 * (1 - t / 0.25); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, VW, VH); ctx.restore(); }
        const top = wild ? 'WILD POK\u00C9MON' : 'TRAINER BATTLE', bot = String(meta.foe || '').toUpperCase();
        if (K('zaShutter')) zaShutter(Math.max(1, (VH / 2 + 1) * e), top, bot, t, typeof ZA_GOLD3 !== 'undefined' ? ZA_GOLD3 : undefined, 70);
        else { ctx.fillStyle = '#0b0b0f'; ctx.fillRect(0, 0, VW, (VH / 2 + 1) * e); ctx.fillRect(0, VH - (VH / 2 + 1) * e, VW, (VH / 2 + 1) * e); }
        if (k >= 1) {
          const s = pk(wild ? `A wild ${String(meta.foe).replace(/^Wild /, '')} appeared!` : `${meta.foe} wants to battle!`);
          ctx.save(); ctx.font = fB(26 * u); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(failed ? 'Could not load the fight' : s, VW / 2, VH / 2 + u); ctx.restore();
          if (typeof spinner === 'function' && !started) spinner(VW / 2, VH / 2 + 50 * u, 12 * u);
        }
      },
    };
  }
  function AdvBattle(cfg, meta, done) {
    const sc = BattleScene(cfg), up0 = sc.update, dr0 = sc.draw, pi0 = sc.pauseItems;
    let overT = 0, finished = false;
    const wild = meta.kind === 'wild';
    const finish = r => {
      if (finished) return; finished = true;
      if (B) B.paused = false;
      AdventureScene.mode = 'world';
      setScene(AdventureScene);
      done(r);
    };
    sc.adv = true;
    sc.pauseItems = function () {
      const items = (pi0 ? pi0.call(this) : []).filter(it => /^(Resume|Settings|Controls)$/.test(it.label));
      if (wild) items.push({ label: 'Run away', desc: 'Leave the wild Pok\u00E9mon be and walk on. Your partner keeps the HP it has.', act: () => finish('run') });
      else items.push({ label: 'Run away', kind: 'dis', desc: 'There\u2019s no running from a trainer battle.' });
      return items;
    };
    // ---- a catch (docs/adventure/10, in miniature: a quick throw, the main series' odds, the fight held while the ball shakes).
    // R on the keyboard, LT on a pad, in a wild fight with room in the party
    const CT = { t: -1, p: 0, ok: false, shakes: 0, cool: 0, prev: false, msgT: -1e9, from: null, to: null };
    const foeView = () => window.R3D && R3D.battle && R3D.battle.mons && R3D.battle.mons[1];
    const ballSpot = () => { const s = B && B.sides[1]; return s && window.R3D ? R3D.battle.toScreen(s.ent.x, s.ent.y) : { x: VW / 2, y: VH * 0.4 }; };
    const throwDur = () => 0.45 + 0.25 + 0.6 * CT.shakes + 0.4;
    function catchTick(dt) {
      const down = !!KEYS.KeyR || (INPUT.held('LT') && !INPUT.held('RT'));
      const can = meta.canCatch && CT.t < 0 && CT.cool <= 0 && !B.paused && !B.choose && !(B.countdown > 0) && !B.over;
      if (can && down && !CT.prev) {
        CT.t = 0; CT.p = meta.catchChance ? meta.catchChance() : 0.3; CT.ok = Math.random() < CT.p; CT.shakes = CT.ok ? 3 : Math.floor(Math.random() * 3);
        CT.from = { x: VW * 0.5, y: VH * 0.92 }; CT.to = ballSpot(); sfx('confirm');
        try { if (typeof zaLogPush === 'function') zaLogPush('sys', `${typeof profileName === 'function' ? profileName() : 'You'} threw a Pok\u00E9 Ball!`, null, 'ph-circle'); } catch {}
      }
      CT.prev = down; CT.cool -= dt;
      if (CT.t < 0) return false;
      CT.t += dt;
      const fv = foeView(); if (fv && fv.root) fv.root.visible = CT.t < 0.45;   // into the ball as it lands
      if (CT.t >= throwDur()) {
        if (CT.ok) { finish('caught'); return true; }
        if (fv && fv.root) fv.root.visible = true;
        CT.t = -1; CT.cool = 3; CT.msgT = now(); sfx('deny');
      }
      if (typeof updateFxOnly === 'function') updateFxOnly(dt);   // the fight holds while the ball shakes
      return true;
    }
    function drawBall() {
      const u = FR().u, msgA = 1 - c01((now() - CT.msgT) / 1000 - 1.2);
      if (CT.t >= 0 && CT.from && CT.to) {
        const T = CT.t, k = c01(T / 0.45), x = CT.from.x + (CT.to.x - CT.from.x) * k, y = CT.from.y + (CT.to.y - CT.from.y) * k - Math.sin(k * Math.PI) * 160 * u;
        const sh = T > 0.7 ? Math.floor((T - 0.7) / 0.6) : -1, ph = T > 0.7 ? ((T - 0.7) % 0.6) / 0.6 : 0, wob = sh >= 0 && sh < CT.shakes && ph < 0.5 ? Math.sin(ph * Math.PI * 4) * 0.45 : 0;
        const r = 22 * u, gy = k >= 1 ? CT.to.y + 40 * u : y;
        ctx.save(); ctx.translate(x, gy); ctx.rotate(k < 1 ? T * 14 : wob);
        ctx.beginPath(); ctx.arc(0, 0, r, Math.PI, 0); ctx.fillStyle = '#e8463c'; ctx.fill();
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI); ctx.fillStyle = '#f4f4f4'; ctx.fill();
        ctx.lineWidth = 3.5 * u; ctx.strokeStyle = '#1b1b24'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.283); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, 6.283); ctx.fillStyle = '#f4f4f4'; ctx.fill(); ctx.stroke();
        ctx.restore();
        if (CT.ok && T > throwDur() - 0.4) {
          ctx.save(); ctx.font = fD(40 * u); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(1,22,51,0.7)'; ctx.shadowBlur = 12 * u;
          ctx.fillText('GOTCHA!', x, gy - 70 * u); ctx.restore();
        }
      } else if (msgA > 0 && CT.msgT > 0) {
        ctx.save(); ctx.globalAlpha *= c01(msgA); ctx.font = fB(24 * u); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(1,22,51,0.8)'; ctx.shadowBlur = 10 * u;
        ctx.fillText('Oh no! It broke free!', VW / 2, FR().Y(250)); ctx.restore();
      }
      // the throw's prompt, bottom centre, once the fight is on
      if (meta.canCatch && CT.t < 0 && !B.paused && !B.choose && !(B.countdown > 0) && !B.over) {
        const gl = INPUT.usingPad ? 'xbox_lt' : 'key_r', gh = 26 * u, s = CT.cool > 0 ? 'Ready in ' + Math.ceil(CT.cool) : 'Throw a Pok\u00E9 Ball';
        ctx.save(); ctx.font = fB(20 * u); ctx.letterSpacing = '0px'; const tw = ctx.measureText(s).width, gw = typeof iconW === 'function' ? iconW(gl, gh) : gh;
        const w = 14 * u + gw + 10 * u + tw + 16 * u, x0 = VW / 2 - w / 2, y0 = FR().Y(816), hh = 38 * u;
        ctx.globalAlpha *= CT.cool > 0 ? 0.55 : 1;
        rr(x0, y0 - hh / 2, w, hh, 6 * u); ctx.fillStyle = ZA.hudSlab || 'rgba(1,14,34,0.62)'; ctx.fill();
        if (typeof icon === 'function') icon(gl, x0 + 14 * u, y0, gh, 'left');
        ctx.font = fB(20 * u); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(s, x0 + 14 * u + gw + 10 * u, y0 + u);
        ctx.restore();
      }
    }
    sc.update = function (dt) {
      if (!B) return finish('run');
      if (B.over) {
        updateBattle(dt); overT += dt;
        if (overT > 2.1 || (overT > 0.8 && okHit())) finish(B.winner === meIdx() ? 'win' : 'lose');
        return;
      }
      if (wild && catchTick(dt)) return;
      return up0.call(this, dt);
    };
    sc.draw = function () {
      if (!B || !B.over) { dr0.call(this); if (wild && B && !B.paused) drawBall(); return; }
      // the end: the fight carries on behind the kit's VICTORY / DEFEAT bands, then back to the walk (no result list, no record)
      window.ZA_MOVES = null;
      if (K('zaHudFade')) { try { ZA.hudOverT = 0; zaHudFade(); } catch {} }
      drawBattle(1 / 60);
      const u = FR().u, T = overT, win = B.winner === meIdx(), word = win ? 'VICTORY' : 'DEFEAT', H = 104 * u;
      const band = T < 0.4 ? H * (ZA.eInOut ? ZA.eInOut(T / 0.4) : T / 0.4) : T < 1.6 ? H : H * (1 - c01((T - 1.6) / 0.3));
      if (band > 0.5 && K('zaShutter')) zaShutter(band, word, word, T, win ? (typeof ZA_GOLD3 !== 'undefined' ? ZA_GOLD3 : undefined) : (typeof ZA_COLD3 !== 'undefined' ? ZA_COLD3 : undefined), win ? 70 : 40);
      if (T > 1.6) { ctx.save(); ctx.globalAlpha = c01((T - 1.6) / 0.5); ctx.fillStyle = '#010d22'; ctx.fillRect(0, 0, VW, VH); ctx.restore(); }
    };
    return sc;
  }

  return { AdventureScene, UI };
})();
const AdventureScene = ADV.AdventureScene;
window.AdventureScene = AdventureScene;
