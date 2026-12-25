// PokeArena 3D: Adventure mode's 2D side (docs/adventure; the vertical slice). Hand-written, NOT generated. Loaded from index.html after
// za-theme.js. It defines AdventureScene (the classic-shaped scene core.js runs: the adventure's title, the walk, the pause) and ADVUI,
// the UI the story in src/adventure (R3D.adventure.game) calls: the dialogue box and its choices (docs/adventure/13 §2), the world HUD
// (16 §2: the place, the party, the talk prompt, emotes), fades, the name keyboard (the kit's zaKeyboardOpen), the Mart (15 §4.4), and the fight wrapper that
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
  const touch = () => !!(window.TOUCH && TOUCH.on);
  const compact = () => (K('zaC') ? zaC() : VH < 500 || VW < 720);
  const num = n => (K('zaNum') ? zaNum(n) : Math.round(n).toLocaleString('en-US'));
  // UD-05 (music) is still open: the overworld borrows the menu's town theme, the fights their battle tracks (src/adventure/index.ts)
  // (AUDIO and STORE are core.js's top-level consts: never on window)
  const menuMusic = () => { try { if (typeof AUDIO !== 'undefined' && AUDIO.playMusic && window.MUSIC && MUSIC.menu) AUDIO.playMusic(MUSIC.menu); } catch {} };
  // UD-09: aimed throws, with Assisted throws as a setting (STORE 'adv.assist'), always on with touch (docs/adventure/10 C1)
  const assist = () => touch() || !!(typeof STORE !== 'undefined' && STORE.get('adv.assist', false));
  const setAssist = on => { try { STORE.set('adv.assist', !!on); } catch {} };
  // a pad button's press edge, read straight off the pad (D-pad left: the keyboard's A also sets INPUT's LEFT)
  const _pb = {};
  const padHit = i => { const p = INPUT.pad, d = !!(p && p.buttons[i] && p.buttons[i].pressed), h = d && !_pb[i]; _pb[i] = d; return h; };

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
      if (K('zaPennant')) zaPennant(X(256), Y(560), null, Math.max(ph, 22), plateCol(b.who.plate), lab, { u, fs: Math.max(15 * u, 11), track: 0.1, ink: '#fff' });   // (a phone's 0.45 u drew 7 px names: 11 px at least, bug hunt P8)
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
      // the rows end at the box's right edge; a long answer (the Ring Words) widens them leftward rather than being cut short
      ctx.save(); ctx.font = fB(24 * u); const need = Math.max(...b.choices.map(s => ctx.measureText(pk(s)).width)) + 72 * u; ctx.restore();
      const cw = Math.min(Math.max(416 * u, need), 760 * u), cx = X(1304) - cw;
      b.choices.forEach((label, k) => {
        const ea = calm() ? 1 : ease(((now() - b.t0) / 1000 - k * 0.04) / 0.24), x = cx + 32 * u * (1 - ea), y = Y(y0 + k * 64), w = cw, h = 56 * u, on = k === b.sel;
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
    const g = 20 * u, tw = ctx.measureText(s).width, h = 40 * u, w = 20 * u + g + 10 * u + tw + 20 * u, x = VW / 2 - w / 2, y = compact() ? Math.max(F.Y(150), 84) : F.Y(150);   // (below a phone's pause header: P8)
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
    const F = FR(), C = compact(), T = touch();
    // phones (zaC): the party stacks top left at a finger-readable size, clear of the floating stick and the thumbs
    const u = C ? Math.max(F.u, 0.5) : F.u, X = F.X, Y = F.Y;
    ctx.save(); ctx.globalAlpha *= a;
    // the party, bottom left: portrait on its type's pastel, name, level pill, HP bar (on a phone, top left once the area banner has gone)
    if (!(C && (now() - BN.t0) / 1000 < 3.2)) h.party.forEach((m, i) => {
      const x = C ? 10 : X(40), y = C ? 56 + 18 * u + i * 66 * u : Y(792 - (h.party.length - 1 - i) * 74), w = 340 * u, hh = 62 * u, fr = m.maxHp ? m.hp / m.maxHp : 0, out = m.hp <= 0;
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
      ctx.shadowColor = 'rgba(1,22,51,0.7)'; ctx.shadowBlur = 6 * u; ctx.fillText(h.place === 'Kingpost Bridge' ? 'No partner yet \u00B7 Choose one in the Partner Pen' : 'No partner yet \u00B7 Kingpost Bridge is north', C ? 12 : X(44), C ? 70 : Y(806)); ctx.restore();
    }
    // the place, top left (a small pennant once the banner has gone)
    if (h.place && (now() - BN.t0) / 1000 > 3.2 && K('zaPennant')) zaPennant(C ? 10 : X(40), C ? 12 : Y(36), null, 30 * u, ZA.mint || '#1ce1b6', h.place.toUpperCase(), { u, fs: 15 * u, track: 0.1, glyph: 'ph-globe', ink: ZA.ink });
    // the talk prompt, bottom centre: the active device's glyph, the verb and who or what; on a phone a big slab to tap
    if (h.prompt) {
      const gl = T ? null : INPUT.usingPad ? 'xbox_a' : 'key_e', gh = 30 * u, s = h.prompt.verb + '  ' + pk(h.prompt.label), up = T ? Math.max(u, 0.7) : u;
      ctx.save(); ctx.font = fB(22 * up); ctx.letterSpacing = '0px'; const tw = ctx.measureText(s).width, gw = gl ? (typeof iconW === 'function' ? iconW(gl, gh) : gh) + 12 * u : 0;
      const w = 16 * up + gw + tw + 20 * up, x = VW / 2 - w / 2, y = T ? VH - 46 * up : Y(700), hh = (T ? 58 : 46) * up;
      rr(x, y - hh / 2, w, hh, 6 * up); ctx.fillStyle = T ? (ZA.accent || '#1fd9ff') : (ZA.hudSlab || 'rgba(1,14,34,0.62)'); ctx.fill();
      if (gl && typeof icon === 'function') icon(gl, x + 16 * u, y, gh, 'left');
      ctx.font = fB(22 * up); ctx.fillStyle = T ? (ZA.ink || '#062039') : '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(s, x + 16 * up + gw, y + u);
      ctx.restore();
      hot(x, y - hh / 2, w, hh, { click: () => { const g = game(); if (g) g.talkNow(); } });
    }
    // the controls in hand, bottom right (none on a phone: the stick and the buttons say it)
    if (K('zaPrompts') && !T) {
      const pad = INPUT.usingPad;
      zaPrompts(pad ? [[['xbox_ls'], 'Move'], [['xbox_rs'], 'Look'], [['xbox_b'], 'Sprint'], [['xbox_start'], 'Menu']]
        : [[['key_w', 'key_a', 'key_s', 'key_d'], 'Move'], [['mouse'], Input3D() ? 'Look' : 'Click to look'], [['key_shift'], 'Sprint'], [['key_esc'], 'Menu']], X(1488), Y(830), u);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- the badge award (05 §5) and the slice's end band (04 S14) ----------------------------------------------------------------
  // After the keeper's fight: the gold shutter bands with the mark's name in the marquee, then a zaInfoCard over them (the mark drawn
  // large, the keeper and type, the TM chip, the Lore line, the purse). A press closes it once it has settled (1.4 s).
  const AW = { on: false, o: null, t0: 0, res: null };
  function award(o) { return new Promise(res => { Object.assign(AW, { on: true, o, t0: now(), res }); sfx('confirm'); }); }
  function closeAward() { if (!AW.on) return; AW.on = false; const r = AW.res; AW.res = null; sfx('confirm'); const g = game(); if (g) g.swallowTalk(); if (r) r(); }
  function awardUpdate() { if ((now() - AW.t0) / 1000 > 1.4 && (okHit() || INPUT.hit('BACKK'))) closeAward(); }
  // the Flail Mark: a gold disc, a darker rim, two crossed flail staves and their swingle on a link (drawn, no file)
  function drawMark(cx, cy, r) {
    ctx.save();
    const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r); g.addColorStop(0, '#fff3c2'); g.addColorStop(0.55, '#e7b94a'); g.addColorStop(1, '#a8741c');
    ctx.beginPath(); for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = r * 0.08; ctx.strokeStyle = '#7a5214'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.66, 0, 6.283); ctx.lineWidth = r * 0.05; ctx.strokeStyle = 'rgba(122,82,20,0.55)'; ctx.stroke();
    ctx.lineCap = 'round'; ctx.strokeStyle = '#5a3a0e'; ctx.lineWidth = r * 0.13;
    ctx.beginPath(); ctx.moveTo(cx - r * 0.42, cy + r * 0.42); ctx.lineTo(cx + r * 0.12, cy - r * 0.12); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + r * 0.2, cy - r * 0.2, r * 0.08, 0, 6.283); ctx.fillStyle = '#5a3a0e'; ctx.fill();
    ctx.lineWidth = r * 0.17; ctx.beginPath(); ctx.moveTo(cx + r * 0.28, cy - r * 0.14); ctx.lineTo(cx + r * 0.46, cy + r * 0.34); ctx.stroke();
    ctx.restore();
  }
  function drawAward() {
    if (!AW.on) return;
    const F = FR(), u = F.u, X = F.X, Y = F.Y, age = (now() - AW.t0) / 1000, o = AW.o, E = (d, dur) => (calm() ? c01((age - d) / 0.12) : ease((age - d) / dur));
    ctx.save(); ctx.globalAlpha *= E(0, 0.3) * 0.62; ctx.fillStyle = '#010d22'; ctx.fillRect(0, 0, VW, VH); ctx.restore();
    hot(0, 0, VW, VH, { click: () => { if (age > 1.4) closeAward(); } });
    const H = 104 * u, band = age < 0.4 ? H * (ZA.eInOut ? ZA.eInOut(age / 0.4) : age / 0.4) : H;
    const word = String(o.badge).toUpperCase();
    if (K('zaShutter')) zaShutter(band, word, word, age, typeof ZA_GOLD3 !== 'undefined' ? ZA_GOLD3 : undefined, 60);
    const ca = E(0.6, 0.35);
    if (ca <= 0) return;
    ctx.save(); ctx.globalAlpha *= ca; if (!calm()) ctx.translate(0, (1 - ca) * 24 * u);
    const cw = 760 * u, chh = 380 * u, cx = VW / 2 - cw / 2, cy = Y(262);
    const body = (bx, by, bw, bh) => {
      const r = 96 * u, mx = bx + 40 * u + r, my = by + bh / 2 - 6 * u;
      ctx.save(); ctx.globalAlpha *= 0.35; ctx.beginPath(); ctx.arc(mx, my, r * 1.22, 0, 6.283); ctx.fillStyle = '#ffd86a'; ctx.filter = 'blur(' + Math.round(18 * u) + 'px)'; ctx.fill(); ctx.restore();
      drawMark(mx, my, r * (calm() ? 1 : 0.9 + 0.1 * ease((age - 0.6) / 0.4)));
      const tx = bx + 40 * u + r * 2 + 44 * u;
      ctx.save(); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.letterSpacing = '0px';
      ctx.font = fB(19 * u); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillText(pk(`KEEPER ${String(o.keeper).toUpperCase()}`), tx, by + 44 * u);
      if (K('zaTypeBadge')) zaTypeBadge(o.type, tx + 13 * u, by + 84 * u, 26 * u);
      ctx.font = fB(22 * u); ctx.fillStyle = '#fff'; ctx.fillText(pk(o.type + ' type'), tx + 34 * u, by + 85 * u);
      const rows = [['ph-target', o.tm], ['ph-star-four', o.lore]];
      rows.forEach(([gl, s], k) => { const y = by + 140 * u + k * 46 * u; glyph(gl, tx + 12 * u, y, 24 * u, ZA.mint || '#1ce1b6'); ctx.font = fBR(23 * u); ctx.fillStyle = '#fff'; ctx.fillText(pk(s), tx + 36 * u, y + u); });
      ctx.restore();
    };
    if (K('zaInfoCard')) zaInfoCard(cx, cy, cw, chh, { glyph: 'ph-medal', title: o.badge, chip: o.gym, over3d: true, cols: [['MARKS', `${o.count} / 8`], ['TM', o.tm.replace(/^TM\d+\s*/, '')], ['PURSE', '+' + num(o.purse)]], body }, u);
    else { rr(cx, cy, cw, chh, 14 * u); ctx.fillStyle = ZA.card3D || 'rgba(1,22,51,0.85)'; ctx.fill(); body(cx, cy + 50 * u, cw, chh - 120 * u); }
    ctx.restore();
    if (age > 1.4 && K('zaPrompts') && !touch()) zaPrompts([[[INPUT.usingPad ? 'xbox_a' : 'key_enter'], 'Continue']], K('zaSlotR') ? zaSlotR(zaEdges()) : X(1318), Y(830), u);
  }
  // S14: the slice's end, a gold band for 3.4 s
  const SPL = { s: '', sub: '', t0: -1e9 };
  function drawSplash() {
    const age = (now() - SPL.t0) / 1000; if (!SPL.s || age > 3.6) return;
    const u = FR().u, H = 104 * u, k = age < 0.4 ? age / 0.4 : age < 3.0 ? 1 : 1 - (age - 3.0) / 0.6, band = H * (ZA.eInOut ? ZA.eInOut(c01(k)) : c01(k));
    if (band > 0.5 && K('zaShutter')) zaShutter(band, SPL.s.toUpperCase(), SPL.sub.toUpperCase(), age, typeof ZA_GOLD3 !== 'undefined' ? ZA_GOLD3 : undefined, 60);
  }

  // ---------------------------------------------------------------- the UI the story calls ----------------------------------------------------------------
  const UI = {
    get open() { return !!D.cur || PZ.on || BG.on || SH.on || AW.on || (typeof ZKB !== 'undefined' && !!ZKB); },
    award(o) { return award(o); },
    splash(s, sub) { SPL.s = s; SPL.sub = sub || ''; SPL.t0 = now(); sfx('confirm'); },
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
    shop(o) { return openShop(o || {}); },
  };
  window.ADVUI = UI;

  // ---------------------------------------------------------------- the pause (16 §3, at slice size) ----------------------------------------------------------------
  const PZ = { on: false, t0: 0, st: { sel: 0 }, armQuit: false };
  function pauseItems() {
    const g = game(), quit = 6;
    return [
      { label: 'Resume', desc: 'Back to the walk.', act: () => { PZ.on = false; } },
      { label: 'Bag', open: true, value: g ? g.bagList().reduce((n, it) => n + it.count, 0) + ' items' : '', desc: 'Potions and Pok\u00E9 Balls. Use a Potion on your party here; throw balls in wild fights.', act: () => openBag(false) },
      { label: 'Save', desc: 'Save your journey here. Continue picks it up from this spot.', act: () => { if (g && g.save()) { UI.toast('Journey saved', true); sfx('confirm'); } PZ.on = false; } },
      { label: 'Assisted throws', value: assist() ? 'On' : 'Off', on: assist(), cycle: () => { if (!touch()) setAssist(!assist()); },
        desc: touch() ? 'Always on with touch: a ball flies at the wild Pok\u00E9mon, leading it as it moves.' : 'On: a ball flies at the wild Pok\u00E9mon, leading it as it moves. Off: it flies where the crosshair is (lock on to aim at the body).' },
      { label: 'Settings', open: true, desc: 'Camera, sound and graphics.', act: () => { if (typeof SettingsScene !== 'undefined') { SettingsScene.back = AdventureScene; AdventureScene._back = true; setScene(SettingsScene); } } },
      { label: 'Controls', open: true, desc: 'Every button and key.', act: () => { if (typeof ControlsScene !== 'undefined') { ControlsScene.back = AdventureScene; AdventureScene._back = true; setScene(ControlsScene); } } },
      { label: 'Quit to title', ask: 'Leave for the title? Unsaved steps are lost.', kind: PZ.armQuit && PZ.st.sel === quit ? 'armed' : undefined, armT: PZ.armT, desc: 'Back to the adventure\u2019s title. Your last save stays.',
        act: () => { if (!PZ.armQuit) { PZ.armQuit = true; PZ.armT = performance.now(); sfx('deny'); return; } PZ.on = false; PZ.armQuit = false; g && g.toTitle(); AdventureScene.toTitle(); } },
    ];
  }
  const QUIT = 6;
  function pauseUpdate(dt) {
    const items = pauseItems();
    if (PZ.st.sel !== QUIT) PZ.armQuit = false;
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
    // Resume | Bag, Save | Assisted throws | Settings, Controls | Quit
    const ys = [120, 200, 264, 344, 424, 488, 568];
    PZ.st.place = compact() ? null : i => ({ y: Y(ys[Math.min(i, ys.length - 1)]), h: 56 * u });
    if (typeof drawMenu === 'function') drawMenu(items, PZ.st, X(376), Y(120), 560 * u, 64);
    // the trainer card on the right: name, partner, place, money, steps
    const gm = game(), h = gm ? gm.hud() : null, ca = E(0.08, 0.28);
    if (gm && K('zaInfoCard') && !compact()) {
      ctx.save(); ctx.globalAlpha *= ca; if (!calm()) ctx.translate(32 * u * (1 - ca), 0);
      const lead = h.party[0];
      zaInfoCard(X(760), Y(120), 600 * u, 408 * u, {
        glyph: 'ph-identification-card', title: gm.name, chip: h.place || 'Cirra', over3d: true,
        cols: [['PARTY', h.party.length + ' / 6'], ['MONEY', num(h.money)], ['MARKS', (h.badges || 0) + ' / 8'], ['RING WORDS', gm.ringWords() ? gm.ringWords() + ' of 9' : '\u2014']],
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
    if (K('zaDesc')) zaDesc(PZ.armQuit && PZ.st.sel === QUIT ? `Press ${INPUT.usingPad ? 'A' : 'Enter'} again to leave. ${INPUT.usingPad ? 'B' : 'Esc'} cancels.` : it.desc || '', VW / 2, Y(754), X(96), X(1440), u, E(0.16, 0.2), E(0.16, 0.3));
    ZA.descNow = '';
    if (K('zaPrompts') && !touch()) zaPrompts([[[INPUT.usingPad ? 'xbox_a' : 'key_enter'], 'Select']], K('zaSlotR') ? zaSlotR(zaEdges()) : X(1318), Y(830), u);
    if (typeof backButton === 'function') backButton(() => { PZ.on = false; sfx('back'); }, { label: 'Resume' });
  }

  // ---------------------------------------------------------------- the Bag (15 §3, §2.6, at slice size) ----------------------------------------------------------------
  // The list on the left (kit rows: name, "x3"), the item's card on the right (what it does, how many, its price). A Potion opens the party
  // as a picker on the member it suits best (the lowest HP it would heal, 15 §2.6), with each row's real effect ("+200 HP", "Full HP",
  // "Fainted"); a Poke Ball says where it's thrown. Opened from the pause or with I while walking; Esc / B steps back.
  const BG = { on: false, t0: 0, st: { sel: 0 }, pick: null, msg: '', msgT: -1e9, fromPause: false };
  function openBag(direct) { BG.on = true; BG.t0 = now(); BG.st.sel = 0; BG.pick = null; BG.msg = ''; BG.fromPause = !direct; PZ.on = false; sfx('tab'); }
  // a Poke Ball in miniature (the game's red #e8342c over white, a black band and button): the Ball button's face
  function miniBall(x, y, r) {
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, Math.PI, 0); ctx.fillStyle = '#e8342c'; ctx.fill(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI); ctx.fillStyle = '#f4f4f4'; ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.16); ctx.strokeStyle = '#1b1b22'; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r * 0.32, 0, 6.283); ctx.fillStyle = '#f4f4f4'; ctx.fill(); ctx.stroke(); ctx.restore();
  }
  function bagMsg(s, ok) { BG.msg = s; BG.msgT = now(); BG.ok = !!ok; }
  function bagItems() {
    const g = game(), list = g ? g.bagList() : [];
    return list.map(it => ({ label: it.name, value: it.pocket === 'key' || it.pocket === 'tm' ? '' : '\u00D7' + it.count, open: it.pocket === 'medicine' || it.pocket === 'tm', desc: it.pocket === 'balls' ? 'Thrown in wild fights, from the trainer\u2019s hand.' : it.pocket === 'key' ? 'A key item. It stays in your bag.' : it.pocket === 'tm' ? 'Teach its move to a party member that can learn it. It isn\u2019t used up.' : 'Use it on a Pok\u00E9mon in your party.', item: it, act: () => useFromBag(it) }));
  }
  function useFromBag(it) {
    const g = game(); if (!g) return;
    if (it.pocket === 'key') { bagMsg('A key item: its story isn\u2019t finished yet.', true); sfx('cycle'); return; }
    if (it.pocket === 'balls') { bagMsg(`Throw it in a wild fight: ${touch() ? 'the Ball button' : INPUT.usingPad ? 'LT' : 'R'}.`); sfx('deny'); return; }
    if (it.pocket === 'tm') { if (!g.party.length) { bagMsg('You have no Pok\u00E9mon to teach.'); sfx('deny'); return; } let best = 0; g.party.forEach((m, k) => { if (!g.itemPreview(it.id, best).ok && g.itemPreview(it.id, k).ok) best = k; }); BG.pick = { item: it, st: { sel: best } }; sfx('confirm'); return; }
    if (!g.party.length) { bagMsg('You have no Pok\u00E9mon to use it on.'); sfx('deny'); return; }
    // the member it suits best: the conscious one with the lowest HP fraction it would heal
    let best = 0, bf = 2; const party = g.hud().party;
    party.forEach((m, k) => { const v = g.itemPreview(it.id, k); if (v.ok) { const fr = m.hp / Math.max(1, m.maxHp); if (fr < bf) { bf = fr; best = k; } } });
    BG.pick = { item: it, st: { sel: best } };
    sfx('confirm');
  }
  function pickItems() {
    const g = game(), it = BG.pick && BG.pick.item; if (!g || !it) return [];
    const h = g.hud();
    return h.party.map((m, k) => { const v = g.itemPreview(it.id, k); return { label: `${m.name}  Lv ${m.level}`, value: v.text, kind: v.ok ? undefined : 'dim', act: it.pocket === 'tm' ? () => { if (!v.ok) { bagMsg(v.text === 'Knows it' ? 'It already knows that move.' : 'It can\u2019t learn that move.'); sfx('deny'); return; } BG.on = false; BG.pick = null; g.teachTM(it.id, k); } : () => {
      const r = g.useItem(it.id, k);
      bagMsg(r.text, r.ok); sfx(r.ok ? 'confirm' : 'deny');
      if (r.ok && g.count(it.id) <= 0) BG.pick = null;
    } }; });
  }
  function bagUpdate(dt) {
    const back = INPUT.hit('BACKK') || (INPUT.hit('START') && !BG.pick);
    if (BG.pick) { if (back) { BG.pick = null; sfx('back'); return; } if (typeof runMenu === 'function') runMenu(BG.pick.st, pickItems(), dt); return; }
    if (back) { BG.on = false; sfx('back'); if (BG.fromPause) { PZ.on = true; PZ.t0 = now(); } return; }
    const items = bagItems();
    if (items.length && typeof runMenu === 'function') runMenu(BG.st, items, dt);
  }
  function drawBag() {
    const F = FR(), u = F.u, X = F.X, Y = F.Y, C = compact(), age = (now() - BG.t0) / 1000, E = (d, dur) => (calm() ? c01((age - d) / 0.12) : ease((age - d) / dur)), g = game();
    if (!g) return;
    ctx.save(); ctx.globalAlpha *= E(0, 0.16); ctx.fillStyle = 'rgba(1,22,51,0.62)'; ctx.fillRect(0, 0, VW, VH); ctx.restore();
    hot(0, 0, VW, VH, {});
    ctx.save(); ctx.globalAlpha *= E(0, 0.22); if (K('zaHeader')) zaHeader(BG.pick ? 'USE ' + BG.pick.item.name.toUpperCase() : 'BAG', undefined, 'squares-four'); ctx.restore();
    // the purse, top right: the coins glyph and the sum (15 §5.1)
    if (K('zaPennant')) zaPennant(C ? VW - 150 : X(1220), C ? 12 : Y(40), null, 34 * u, ZA.chip || '#1c2a44', 'MONEY ' + num(g.money), { u, fs: 17 * u, ink: '#fff' });
    const items = BG.pick ? pickItems() : bagItems(), st = BG.pick ? BG.pick.st : BG.st;
    st.sel = Math.max(0, Math.min(items.length - 1, st.sel | 0));
    if (!items.length) {
      ctx.save(); ctx.font = fBR(24 * u); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText('Your bag is empty. Warden Orrell gives walkers a few things on their Ringing Day.', C ? 16 : X(96), C ? 80 : Y(160)); ctx.restore();
    } else if (typeof drawMenu === 'function') drawMenu(items, st, C ? VW * 0.3 : X(376), C ? 64 : Y(120), C ? VW * 0.56 : 560 * u, 64);
    // the card: the item, or the member the Potion would go to
    const cur = items[st.sel];
    if (cur && K('zaInfoCard') && !C) {
      const ca = E(0.06, 0.24);
      ctx.save(); ctx.globalAlpha *= ca; if (!calm()) ctx.translate(32 * u * (1 - ca), 0);
      if (BG.pick) {
        const m = g.hud().party[st.sel], fr = m.maxHp ? m.hp / m.maxHp : 0;
        zaInfoCard(X(760), Y(120), 600 * u, 360 * u, { glyph: 'ph-fill-heart', title: m.name, chip: 'Lv ' + m.level, over3d: true, cols: [['HP', m.hp > 0 ? `${Math.ceil(m.hp)} / ${m.maxHp}` : 'Fainted'], [BG.pick.item.name.toUpperCase() + 'S', g.count(BG.pick.item.id)]],
          body: (bx, by, bw) => {
            const im = typeof portrait === 'function' ? portrait(m.species) : null, ps = 120 * u;
            if (K('zaPastel')) zaPastel(bx + 28 * u, by + 24 * u, ps, ps, m.types[0] || 'Normal', 12 * u);
            if (im) { ctx.save(); if (m.hp <= 0) ctx.filter = 'grayscale(1) brightness(0.8)'; ctx.drawImage(im, bx + 32 * u, by + 28 * u, ps - 8 * u, ps - 8 * u); ctx.restore(); }
            const hx = bx + 176 * u, hw = bw - 176 * u - 32 * u, hy = by + 84 * u;
            rr(hx, hy - 6 * u, hw, 12 * u, 6 * u); ctx.fillStyle = ZA.hpTrack || 'rgba(1,14,34,0.55)'; ctx.fill();
            if (fr > 0) { rr(hx, hy - 6 * u, Math.max(12 * u, hw * fr), 12 * u, 6 * u); ctx.fillStyle = K('zaHpCol') ? zaHpCol(fr) : '#41cd74'; ctx.fill(); }
            ctx.save(); ctx.font = fB(20 * u); ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(cur.value, hx, hy - 30 * u); ctx.restore();
          } }, u);
      } else {
        const it = cur.item;
        zaInfoCard(X(760), Y(120), 600 * u, 360 * u, { glyph: it.glyph, title: it.name, chip: it.pocket === 'balls' ? 'BALLS' : it.pocket === 'key' ? 'KEY ITEM' : it.pocket === 'tm' ? 'TM' : 'MEDICINE', over3d: true, cols: [['IN BAG', it.pocket === 'tm' ? 'Reusable' : it.count], ['PRICE', it.price ? num(it.price) : '\u2014']],
          body: (bx, by, bw) => {
            ctx.save(); ctx.font = fBR(22 * u); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
            const lines = wrap(it.desc, bw - 56 * u, fBR(22 * u)).flat();
            lines.forEach((ln, k) => ctx.fillText(ln.map(w => w.t).join(''), bx + 28 * u, by + 40 * u + k * 32 * u));
            ctx.restore();
          } }, u);
      }
      ctx.restore();
    }
    // the last thing that happened, a line under the list
    const ma = 1 - c01((now() - BG.msgT) / 1000 - 2.2);
    if (BG.msg && ma > 0) { ctx.save(); ctx.globalAlpha *= ma; ctx.font = fB(22 * u); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = BG.ok ? (ZA.mint || '#1ce1b6') : (ZA.foe || '#dc5f6f'); ctx.fillText(pk(BG.msg), VW / 2, C ? VH - 60 : Y(700)); ctx.restore(); }
    const it = items[st.sel];
    if (K('zaDesc') && !C) zaDesc(BG.pick ? 'Pick who gets it.' : (it && it.desc) || '', VW / 2, Y(754), X(96), X(1440), u, E(0.16, 0.2), E(0.16, 0.3));
    ZA.descNow = '';
    if (K('zaPrompts') && !touch()) zaPrompts([[[INPUT.usingPad ? 'xbox_a' : 'key_enter'], BG.pick ? 'Use' : 'Select']], K('zaSlotR') ? zaSlotR(zaEdges()) : X(1318), Y(830), u);
    if (typeof backButton === 'function') backButton(() => { if (BG.pick) BG.pick = null; else { BG.on = false; if (BG.fromPause) { PZ.on = true; PZ.t0 = now(); } } sfx('back'); }, { label: BG.pick ? 'Bag' : BG.fromPause ? 'Pause' : 'Walk' });
  }

  // ---------------------------------------------------------------- the Mart (15 §4.4, at slice size) ----------------------------------------------------------------
  // Buy and Sell tabs (Q / E, LB / RB), the stock as kit rows (name, price), the item's card on the right (what it does, the price, how
  // many are in the bag, the purse), the amount set with left / right (1-99, clamped by the purse and the 999 stack) and the one
  // primary bar, "BUY ×5 · 1,000". Errors on the coral message line. Closing it autosaves (index.ts). The shop's own track while open.
  const SH = { on: false, t0: 0, tab: 0, st: { sel: 0 }, qty: 1, msg: '', msgT: -1e9, ok: false, res: null, title: '', flashT: -1e9 };
  const SHOP_MUSIC = 'assets/music/pmdo-shop.ogg';
  function openShop(o) {
    return new Promise(res => {
      Object.assign(SH, { on: true, t0: now(), tab: 0, qty: 1, msg: '', msgT: -1e9, res, title: o.title || 'Mart' }); SH.st.sel = 0;
      try { if (typeof AUDIO !== 'undefined' && AUDIO.playMusic) AUDIO.playMusic(SHOP_MUSIC); } catch {}
      sfx('tab');
    });
  }
  function closeShop() { SH.on = false; menuMusic(); sfx('back'); const r = SH.res; SH.res = null; const g = game(); if (g) g.swallowTalk(); if (r) r(); }
  const shopRows = () => { const g = game(); return g ? g.shopList(SH.tab ? 'sell' : 'buy') : []; };
  const shopMax = it => { const g = game(); return !g || !it ? 0 : SH.tab ? Math.min(99, it.count) : g.canBuy(it.id); };
  const plural = (name, n) => (n > 1 ? name + 's' : name);
  function shopMsg(t, ok) { SH.msg = t; SH.msgT = now(); SH.ok = !!ok; }
  function shopTab(k) { if (SH.tab === k) return; SH.tab = k; SH.st.sel = 0; SH.qty = 1; SH.msg = ''; }
  function shopAct() {
    const g = game(), it = shopRows()[SH.st.sel]; if (!g || !it) return;
    const n = SH.qty, total = it.price * n;
    if (!SH.tab) {
      if (total > g.money) { shopMsg('Not enough money.'); sfx('deny'); return; }
      if (!g.buy(it.id, n)) { shopMsg(it.count + n > 999 ? 'Your bag can\u2019t hold any more.' : 'Not enough money.'); sfx('deny'); return; }
      const pb = g.lastBonus || 0;
      shopMsg(`Bought ${n} ${plural(it.name, n)} for ${num(total)}.${pb ? ` And ${pb > 1 ? pb + ' Premier Balls' : 'a Premier Ball'}, on the house!` : ''}`, true);
    } else {
      if (!g.sell(it.id, n)) { shopMsg('You don\u2019t have that many.'); sfx('deny'); return; }
      shopMsg(`Sold ${n} ${plural(it.name, n)} for ${num(total)}.`, true);
    }
    SH.flashT = now(); SH.qty = 1; sfx('confirm');
    try { AUDIO.gen('statUp', 0.3); } catch {}
    const rows = shopRows(); SH.st.sel = Math.max(0, Math.min(rows.length - 1, SH.st.sel));
  }
  function shopQty(d) { const it = shopRows()[SH.st.sel]; if (!it) return; const mx = Math.max(1, shopMax(it)), q = Math.max(1, Math.min(mx, SH.qty + d)); if (q !== SH.qty) { SH.qty = q; sfx('move'); } else sfx('deny'); }
  function shopUpdate(dt) {
    if (INPUT.hit('BACKK') || INPUT.hit('START')) { closeShop(); return; }
    if (INPUT.hit('TABL')) { shopTab(0); sfx('tab'); }
    if (INPUT.hit('TABR')) { shopTab(1); sfx('tab'); }
    const rows = shopRows(); if (!rows.length) return;
    SH.st.sel = Math.max(0, Math.min(rows.length - 1, SH.st.sel));
    if (INPUT.menu === 'left') shopQty(-1); else if (INPUT.menu === 'right') shopQty(1);
    const was = SH.st.sel;
    if (typeof runMenu === 'function') runMenu(SH.st, rows.map(it => ({ label: it.name, act: shopAct })), dt);
    if (SH.st.sel !== was) SH.qty = 1;
  }
  function drawShop() {
    const F = FR(), u = F.u, X = F.X, Y = F.Y, C = compact(), age = (now() - SH.t0) / 1000, E = (d, dur) => (calm() ? c01((age - d) / 0.12) : ease((age - d) / dur)), g = game();
    if (!g) return;
    ctx.save(); ctx.globalAlpha *= E(0, 0.16); ctx.fillStyle = 'rgba(1,22,51,0.66)'; ctx.fillRect(0, 0, VW, VH); ctx.restore();
    hot(0, 0, VW, VH, {});
    ctx.save(); ctx.globalAlpha *= E(0, 0.22); if (K('zaHeader')) zaHeader(SH.title.toUpperCase(), undefined, 'house'); ctx.restore();
    if (K('zaTabs') && !C) zaTabs(F, ['Buy', 'Sell'], SH.tab, ['ph-arrow-fat-down', 'ph-arrow-fat-up'], E(0.04, 0.22), k => shopTab(k));
    if (K('zaPennant')) zaPennant(C ? VW - 150 : X(1220), C ? 12 : Y(40), null, 34 * u, ZA.chip || '#1c2a44', 'MONEY ' + num(g.money), { u, fs: 17 * u, ink: '#fff' });
    const rows = shopRows(), st = SH.st;
    st.sel = Math.max(0, Math.min(rows.length - 1, st.sel | 0));
    if (!rows.length) {
      ctx.save(); ctx.font = fBR(24 * u); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText('Nothing in your bag sells here.', C ? 16 : X(96), C ? 90 : Y(170)); ctx.restore();
    } else if (typeof drawMenu === 'function') {
      const items = rows.map((it, k) => ({ label: it.name, value: num(it.price), kind: !SH.tab && it.price > g.money && k !== st.sel ? 'dim' : undefined, act: shopAct }));
      drawMenu(items, st, C ? VW * 0.3 : X(376), C ? 64 : Y(150), C ? VW * 0.56 : 560 * u, 64);
    }
    const it = rows[st.sel];
    if (it && !C) {
      const ca = E(0.06, 0.24), n = SH.qty, total = it.price * n, mx = shopMax(it), short = !SH.tab && total > g.money;
      ctx.save(); ctx.globalAlpha *= ca; if (!calm()) ctx.translate(32 * u * (1 - ca), 0);
      if (K('zaInfoCard')) zaInfoCard(X(760), Y(150), 600 * u, 330 * u, { glyph: it.glyph, title: it.name, chip: SH.tab ? 'SELL' : 'BUY', over3d: true,
        cols: [['PRICE', num(it.price)], ['IN BAG', num(it.count)], ['MONEY', num(g.money)]],
        body: (bx, by, bw) => {
          // the item large on the left: the ball, or the Potion's heart; what it does beside it
          const cx = bx + 76 * u, cy = by + 74 * u;
          ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, 50 * u, 0, 6.283); ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill(); ctx.restore();
          if (it.pocket === 'balls') miniBall(cx, cy, 32 * u); else glyph(it.glyph, cx, cy, 52 * u, ZA.mint || '#1ce1b6');
          ctx.save(); ctx.font = fBR(21 * u); ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
          const lines = wrap(it.desc, bw - 196 * u, fBR(21 * u)).flat();
          lines.slice(0, 4).forEach((ln, k) => ctx.fillText(ln.map(w => w.t).join(''), bx + 152 * u, by + 30 * u + k * 30 * u));
          ctx.restore();
        } }, u);
      ctx.restore();
      // the amount, then the primary bar
      const ax = X(760), aw = 600 * u, ay = Y(500), ah = 56 * u;
      ctx.save(); ctx.globalAlpha *= E(0.1, 0.24);
      let geo = null;
      if (K('zaRow')) geo = zaRow(ax, ay, aw, ah, { label: 'Amount', value: '\u00D7' + n + (mx > 1 ? '   of ' + mx : ''), cycle: () => {} }, false, u);
      if (geo && geo.l) { hot(geo.l[0], ay, geo.l[1], ah, { click: () => shopQty(-1) }); hot(geo.r[0], ay, geo.r[1], ah, { click: () => shopQty(1) }); }
      hot(ax, ay, aw * 0.5, ah, { wheel: d => shopQty(-d) });
      const fl = c01(1 - (now() - SH.flashT) / 160);
      ctx.save(); if (short || mx < 1) ctx.globalAlpha *= 0.45;
      if (K('zaPrimaryBar')) zaPrimaryBar(ax, Y(572), aw, 72 * u, `${SH.tab ? 'Sell' : 'Buy'} \u00D7${n} \u00B7 ${num(total)}`, { u, flash: fl });
      ctx.restore();
      hot(ax, Y(572), aw, 72 * u, { click: () => shopAct() });
      ctx.restore();
    }
    const ma = 1 - c01((now() - SH.msgT) / 1000 - 2.2);
    if (SH.msg && ma > 0 && K('zaMsgLine')) zaMsgLine(pk(SH.msg), VW / 2, C ? VH - 60 : Y(694), u, ma, SH.ok);
    if (K('zaDesc') && !C) zaDesc(SH.tab ? 'Anything sells for half what it cost new. Key items never sell.' : 'Left and right set how many. Buy ten balls at once and a Premier Ball comes free.', VW / 2, Y(754), X(96), X(1440), u, E(0.16, 0.2), E(0.16, 0.3));
    ZA.descNow = '';
    const pad = INPUT.usingPad;
    if (K('zaPrompts') && !touch()) zaPrompts([[[pad ? 'xbox_dpad' : 'key_a', ...(pad ? [] : ['key_d'])], 'Amount'], [[pad ? 'xbox_lb' : 'key_q', pad ? 'xbox_rb' : 'key_e'], 'Buy \u00B7 Sell'], [[pad ? 'xbox_a' : 'key_enter'], SH.tab ? 'Sell' : 'Buy']], K('zaSlotR') ? zaSlotR(zaEdges()) : X(1318), Y(830), u);
    if (typeof backButton === 'function') backButton(() => closeShop(), { label: 'Leave' });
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
    // a save in the Ringbarrow builds the cave first: the black holds until it resolves
    const p = g.continue();
    if (p) { AdventureScene.mode = 'world'; p.then(() => UI.fade(0, 0.7), e => { console.error('[adventure] continue', e); UI.fade(0, 0.7); }); }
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
    ctx.font = fBR(24 * u); ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.fillText('Brambleford, Wend Meadows, Shepherd\u2019s Spur, the Ringbarrow and the Threshing Barn; Wardens\u2019 Gap beyond.', X(98), Y(216));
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
        glyph: 'ph-fill-identification-card', title: info.name, chip: info.place, over3d: true,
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
      // back from a fight: the walk's music again (the menu track resumes where it was)
      if (this.mode === 'world' && game()) { menuMusic(); return; }
      this.mode = 'title'; TI.t0 = now(); TI.arm = false; TI.err = ''; FD.a = 0; FD.to = 0;
      menuMusic();
      if (window.R3D && R3D.adventure) R3D.adventure.load().then(g => g.load()).catch(e => { TI.err = 'The adventure could not load: ' + (e && e.message || e); });
      else TI.err = 'The 3D view is not running.';
      const g = game(); if (g) g.toTitle();
    },
    toTitle() { this.mode = 'title'; TI.t0 = now(); TI.st.sel = 0; FD.a = 0; FD.to = 0; D.cur = null; },
    leave() { const g = game(); if (g) { g.toTitle(); g.release(); } this.mode = 'title'; if (typeof MenuScene !== 'undefined') setScene(MenuScene); },
    update(dt) {
      const g = game();
      fadeTick(dt);
      // ?adventure boots straight here, before src/audio installs its music: ask for the walk's track once that has landed
      if (!this._mus && typeof AUDIO !== 'undefined' && AUDIO.debug && !AUDIO.musicSrc) { this._mus = true; menuMusic(); }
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
      if (AW.on) awardUpdate(dt);
      else if (SH.on) shopUpdate(dt);
      else if (BG.on) bagUpdate(dt);
      else if (PZ.on) pauseUpdate(dt);
      else if (D.cur) boxUpdate(dt);
      else if (!(typeof ZKB !== 'undefined' && ZKB) && (INPUT.hit('START') || g.pauseAsked) && !g.busy) { g.pauseAsked = false; PZ.on = true; PZ.t0 = now(); PZ.st.sel = 0; sfx('tab'); }
      else if (!(typeof ZKB !== 'undefined' && ZKB) && KEYS_HIT_D('KeyI') && !g.busy) openBag(true);   // 15 §2.6: I opens the Bag in the field
      g.pauseAsked = false;
      g.update(dt);
    },
    draw() {
      const g = game();
      if (g) g.draw();
      if (this.mode === 'title' || !g) { drawTitle(); drawFade(); return; }
      const h = g.hud(), hudA = D.cur || PZ.on || BG.on || SH.on || AW.on ? 0 : 1;
      this._hudA = (this._hudA ?? 1) + (hudA - (this._hudA ?? 1)) * 0.2;
      drawEmotes(h.emotes);
      drawHud(Object.assign({}, h, { prompt: D.cur || PZ.on || BG.on || SH.on || AW.on || h.busy ? null : h.prompt }), this._hudA);
      // (the zone's banner stays under the pause, the Bag, the shop and the award: their scrims don't cover it)
      if (!PZ.on && !BG.on && !SH.on && !AW.on) drawBanner();
      drawBox();
      drawSplash();
      drawAward();
      drawToast();
      if (PZ.on) drawPause();
      if (BG.on) drawBag();
      if (SH.on) drawShop();
      drawFade();
    },
    // touch.js: the 3D adventure says when the thumbs may steer (the stick) and when the menu button shows
    three: true,
    touchPlay() { const g = game(); return this.mode === 'world' && !!g && g.ready && !PZ.on && !BG.on && !SH.on && !AW.on && !D.cur; },
    touchStick() { const g = game(); return this.touchPlay() && !g.busy; },
  };

  // ---------------------------------------------------------------- the fight: encounter shutter -> load -> the real battle -> back ----------------------------------------------------------------
  // The battle runs exactly as Battle vs CPU runs it (startBattleA, R3D.load / attach, the kit's BattleScene with its HUD, pause and
  // choose-next); this wraps it so the adventure's own pause items show (Resume, Settings, Controls, Run away from a wild one), and so
  // its end goes back to the walk after the VICTORY / DEFEAT bands instead of to the result list and battle setup.
  // ---------------------------------------------------------------- S04's tutorial: the lunch thief's side script (04 S04 step 4) ----------------------------------------------------------------
  // The sim calls side.script in place of the CPU's brain (battle.js updateBattle). Meowth holds 7 m (280 sim px) and strafes at 30 %
  // speed; every 3.2 s it closes in for Scratch, whose wind-up is the telegraph, then backs off. It never closes in while your partner
  // is under 30 % HP. At 35 % HP it bolts (side.tutFlee, set by the fight wrapper, which then ends the fight as a win).
  const SIDE_SCRIPTS = {
    meowth(side, dt) {
      const I = side.intent, e = side.ent, m = side.team[side.cur], foe = B.sides[1 - side.idx], fe = foe.ent, fm = foe.team[foe.cur];
      I.use = -1; I.dodge = false; I.mega = false; I.hold = -1; I.mx = 0; I.my = 0;
      if (!m || m.fainted) return;
      const S = (side.tut ??= { t: 0, phase: 'hold', strafe: 1 });
      const dx = fe.x - e.x, dy = fe.y - e.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      e.aimX = ux; e.aimY = uy; e.aimIdle = 0;
      let mx = 0, my = 0;
      if (side.tutFlee) { mx = -ux; my = -uy; }
      else {
        S.t += dt;
        const weak = fm && fm.hp / Math.max(1, fm.maxHp) < 0.3, mv = m.moves[0];
        if (S.phase === 'hold') {
          const k = Math.max(-1, Math.min(1, (d - 280) / 60));
          mx = ux * k * 0.6 - uy * S.strafe * 0.3; my = uy * k * 0.6 + ux * S.strafe * 0.3;
          if (S.t > 3.2 && !weak) { S.phase = 'close'; S.t = 0; }
        } else if (S.phase === 'close') {
          mx = ux; my = uy;
          if (mv && d < effRange(mv) + 6 && canUse(side, 0)) { I.use = 0; S.phase = 'back'; S.t = 0; }
          else if (S.t > 2.6 || weak) { S.phase = 'hold'; S.t = 0; }
        } else {
          mx = -ux * 0.8; my = -uy * 0.8;
          if (S.t > 0.9) { S.phase = 'hold'; S.t = 0; S.strafe = -S.strafe; }
        }
      }
      const ar = B.arena, mgn = ar.wall + 40;
      if (e.x < mgn) mx += 1; if (e.x > ar.w - mgn) mx -= 1; if (e.y < mgn) my += 1; if (e.y > ar.h - mgn) my -= 1;
      const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
      if (typeof steerClear === 'function') [mx, my] = steerClear(side, mx, my);
      I.mx = mx; I.my = my;
    },
  };

  function EncounterScene(cfg, meta, done) {
    let loaded = false, started = false, t = 0, t0 = -1, failed = '';
    const wild = meta.kind === 'wild';
    Promise.all([typeof preload === 'function' && typeof assetSrcs === 'function' ? preload(assetSrcs(cfg)) : null, window.R3D && R3D.load(cfg)])
      .then(() => { loaded = true; }, e => { failed = String(e && e.message || e); loaded = true; });
    return {
      battle: false,
      // the audio director reads a scene with a load bar ('frac') as a fight's loading screen: the walk's music fades out over 0.6 s and
      // the fight's sounds stay loaded (src/audio/director.ts, install.ts); the BattleScene then starts the fight's own track
      frac: 0,
      update(dt) {
        t += dt;
        if (loaded && t > 0.7 && !started) {
          started = true; t0 = t;
          try { startBattleA(cfg); if (meta.onStart) meta.onStart(B); if (meta.tut && SIDE_SCRIPTS[meta.tut] && B) B.sides[1].script = SIDE_SCRIPTS[meta.tut]; }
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
          const s = pk(meta.tut ? 'The lunch thief turns to fight!' : wild ? `A wild ${String(meta.foe).replace(/^Wild /, '')} appeared!` : `${meta.foe} wants to battle!`);
          ctx.save(); ctx.font = fB(26 * u); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(failed ? 'Could not load the fight' : s, VW / 2, VH / 2 + u); ctx.restore();
          if (typeof spinner === 'function' && !started) spinner(VW / 2, VH / 2 + 50 * u, 12 * u);
        }
      },
    };
  }
  // a key or pad glyph from the game's icon sheet; a letter key it lacks (R, C, I) drawn as a keycap in the same place. Returns its width
  function keyGlyph(name, x, y, h, measure) {
    const w0 = typeof iconW === 'function' ? iconW(name, h) : 0;
    if (w0) { if (!measure) icon(name, x, y, h, 'left'); return w0; }
    const m = /^key_(\w)$/.exec(name), L = m ? m[1].toUpperCase() : '?', w = Math.round(h * 0.92);
    if (measure) return w;
    ctx.save(); rr(x, y - h / 2 + 1, w, h - 2, Math.max(2, h * 0.16)); ctx.fillStyle = '#f2f2f4'; ctx.fill(); ctx.lineWidth = Math.max(1, h * 0.07); ctx.strokeStyle = 'rgba(30,30,40,0.55)'; ctx.stroke();
    ctx.font = fB(Math.round(h * 0.56)); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#2e2d32'; ctx.fillText(L, x + w / 2, y + 1); ctx.restore();
    return w;
  }
  function AdvBattle(cfg, meta, done) {
    const sc = BattleScene(cfg), up0 = sc.update, dr0 = sc.draw, pi0 = sc.pauseItems;
    let overT = 0, finished = false;
    const wild = meta.kind === 'wild';
    const rig = () => { const g = game(); return g ? g.ballThrow : null; };
    // the bag in the fight (15 §2): a Potion on your active Pokemon (C, D-pad left, the Bag button on touch): the trainer throws it,
    // it lands 0.75 s later; one shared 6 s cooldown; 2 + the foe's team size uses a fight. Balls apart (10: R / LT / the Ball button)
    const BI = { cd: 0, uses: 0, pend: -1, cap: 2 + Math.min(6, meta.foeTeam || 1), msg: '', msgT: -1e9, ok: false, prevR: false, tapBall: false, tapBag: false, gotT: -1, picked: 0, kind: 'pokeball', holdT: 0, cycled: false };
    // the loaded ball (10 §2: the wheel while holding R, the D-pad left / right while holding LT): Poke Balls, or the Mart's free Premier Balls
    const KINDS = ['pokeball', 'premierball'], KIND_NAME = { pokeball: 'Pok\u00E9 Ball', premierball: 'Premier Ball' };
    const haveKinds = () => { const g = game(); return g ? KINDS.filter(k => g.count(k) > 0) : []; };
    const loaded = () => { const have = haveKinds(); if (!have.includes(BI.kind) && have.length) BI.kind = have[0]; return BI.kind; };
    const cycleBall = d => { const have = haveKinds(); if (have.length < 2) return; const i = have.indexOf(loaded()); BI.kind = have[(i + d + have.length) % have.length]; sfx('move'); say(KIND_NAME[BI.kind] + ' loaded', true); };
    const say = (s, ok) => { BI.msg = s; BI.msgT = now(); BI.ok = !!ok; };
    const log = (s, gl) => { try { if (typeof zaLogPush === 'function') zaLogPush('sys', s, null, gl || 'ph-target'); } catch {} };
    const finish = r => {
      if (finished) return; finished = true;
      const g = game(), R = rig();
      // misses on the field come back (10 §3.4), and a Potion still in the air is handed back
      if (R) { const n = R.end(B) || {}; if (g) for (const k of Object.keys(n)) if (n[k]) { g.give(k, n[k]); BI.picked += n[k]; } }
      if (BI.pend >= 0 && g) g.give('potion', 1);
      if (B) B.paused = false;
      AdventureScene.mode = 'world';
      setScene(AdventureScene);
      if (BI.picked) UI.toast(`Picked up ${BI.picked} Pok\u00E9 Ball${BI.picked > 1 ? 's' : ''}`, true);
      done(r);
    };
    sc.adv = true;
    sc.pauseItems = function () {
      const items = (pi0 ? pi0.call(this) : []).filter(it => /^(Resume|Settings|Controls)$/.test(it.label));
      if (wild) items.splice(1, 0, { label: 'Assisted throws', value: assist() ? 'On' : 'Off', on: assist(), cycle: () => { if (!touch()) setAssist(!assist()); }, desc: 'On: a thrown ball flies at the wild Pok\u00E9mon, leading it. Off: it flies at the crosshair.' });
      if (wild && meta.noFlee) items.push({ label: 'Run away', kind: 'dis', desc: meta.tut ? 'Not with Tamsin\u2019s lunch at stake.' : 'It has you cornered. There\u2019s no running from this one.' });
      else if (wild) items.push({ label: 'Run away', desc: 'Leave the wild Pok\u00E9mon be and walk on. Your partner keeps the HP it has.', act: () => finish('run') });
      else items.push({ label: 'Run away', kind: 'dis', desc: 'There\u2019s no running from a trainer battle.' });
      return items;
    };
    const live = () => B && !B.paused && !B.choose && !(B.countdown > 0) && !B.over;
    const mine = () => B && B.sides[typeof meIdx === 'function' ? meIdx() : 0];
    // ---- aimed throws (docs/adventure/10; UD-09)
    function throwTick(dt) {
      const g = game(), R = rig(); if (!g || !R) return;
      const down = !!KEYS.KeyR || (INPUT.held('LT') && !INPUT.held('RT'));
      // a tap throws on release (10 §2); while R or LT is held the wheel or the D-pad cycles the loaded ball instead
      if (down && !BI.prevR) { BI.holdT = 0; BI.cycled = false; }
      if (down) {
        BI.holdT += dt;
        if (KEYS.KeyR && MOUSE.wheel) { cycleBall(Math.sign(MOUSE.wheel)); MOUSE.wheel = 0; BI.cycled = true; }
        if (INPUT.held('LT')) { if (padHit(14)) { cycleBall(-1); BI.cycled = true; } if (padHit(15)) { cycleBall(1); BI.cycled = true; } }
      }
      const press = (!down && BI.prevR && !BI.cycled) || BI.tapBall;
      BI.prevR = down; BI.tapBall = false;
      BI.ballCd = Math.max(0, (BI.ballCd || 0) - (B.paused ? 0 : dt));
      if (press && meta.canCatch && live() && BI.gotT < 0 && BI.ballCd <= 0) {
        const me = mine(), m = me && me.team[me.cur];
        if (R.busy) {}
        else if (!haveKinds().length) { say('No balls left.'); sfx('deny'); }
        else if (!m || m.fainted) { say('Your Pok\u00E9mon is down.'); sfx('deny'); }
        else { const k = loaded(); if (R.begin(B, assist(), k)) { g.take(k); BI.ballCd = 1.2; sfx('confirm'); log(`${g.name} threw a ${KIND_NAME[k]}!`); } }
      }
      const ev = R.update(dt, B);
      if (ev === 'miss') { say('Missed! It\u2019ll be back in your bag after the fight.'); }
      else if (ev === 'hit') { log('The ball hit!'); }
      else if (ev === 'broke') { say('Oh no! It broke free!'); sfx('deny'); log('It broke free!', 'ph-warning-circle'); }
      else if (ev === 'caught') { BI.gotT = 0; sfx('confirm'); log('Gotcha!', 'ph-star'); }
      if (BI.gotT >= 0) { BI.gotT += dt; if (BI.gotT > 1.1) finish('caught'); }
    }
    // ---- a Potion from the bag
    function potionTick(dt) {
      const g = game(); if (!g || !B) return;
      if (!B.paused) BI.cd = Math.max(0, BI.cd - dt);
      const press = KEYS_HIT_D('KeyC') || padHit(14) || BI.tapBag; BI.tapBag = false;
      if (press && live()) usePotion(g);
      if (BI.pend >= 0 && !B.paused) {
        BI.pend -= dt;
        if (BI.pend <= 0) {
          BI.pend = -1;
          const s = mine(), m = s && s.team[s.cur];
          if (!m || m.fainted || B.over) { g.give('potion', 1); BI.uses--; BI.cd = 0; return; }   // 15 §2.4: refunded
          const gain = Math.min(200, m.maxHp - m.hp);   // the stated amount, no TUNE.HEAL_MULT (15 E3)
          m.hp += gain;
          try { floatText(s.ent.x, s.ent.y - 30, '+' + gain, '#7dff8a', 13); } catch {}
          try { AUDIO.gen('heal', 0.5); } catch {}
          log(`${m.name || m.sp.name} got back ${gain} HP.`, 'ph-fill-heart');
        }
      }
    }
    function usePotion(g) {
      const s = mine(), m = s && s.team[s.cur];
      if (g.count('potion') <= 0) { say('No Potions left.'); sfx('deny'); return; }
      if (!m || m.fainted) { say('It won\u2019t have any effect.'); sfx('deny'); return; }
      if (BI.pend >= 0) return;
      if (BI.cd > 0) { say(`Ready in ${BI.cd.toFixed(1)} s`); sfx('deny'); return; }
      if (BI.uses >= BI.cap) { say('No more items this fight.'); sfx('deny'); return; }
      if (m.hp >= m.maxHp) { say('It won\u2019t have any effect.'); sfx('deny'); return; }
      g.take('potion'); BI.uses++; BI.cd = 6; BI.pend = 0.75;
      s.ent.lock = Math.max(s.ent.lock || 0, 0.5);   // 15 §2.3: the partner slows to receive it; it may still dodge
      try { const v = window.R3D && R3D.battle, t = v && v.trainers[v.me] && v.trainers[v.me].model; if (t) t.play('throw', true, 0.12); } catch {}
      sfx('confirm'); log(`${g.name} used a Potion.`, 'ph-fill-heart');
    }
    // ---- what's in hand: the throw (wild fights) and the Potion, bottom centre over the moves; on touch, two round buttons to tap
    function drawItems() {
      const g = game(); if (!g || !B || B.paused || B.over || B.choose || B.countdown > 0) return;
      const u = FR().u, T = touch(), pad = INPUT.usingPad, R = rig();
      const chips = [];
      if (meta.canCatch) {
        const p = meta.catchChance ? meta.catchChance() : 0, k = loaded(), n = g.count(k), more = haveKinds().length > 1;
        chips.push({ gl: pad ? 'xbox_lt' : 'key_r', s: n ? `${KIND_NAME[k]} \u00D7${n} \u00B7 ${Math.round(p * 100)}%${more ? (pad ? '  \u00B7 LT+\u2190\u2192' : '  \u00B7 R+wheel') : ''}` : 'No balls', dim: !n || (R && R.busy) });
      }
      const np = g.count('potion');
      chips.push({ gl: pad ? 'xbox_dpad' : 'key_c', s: BI.cd > 0 ? `Potion \u00B7 ${BI.cd.toFixed(1)} s` : `Potion \u00D7${np}`, dim: !np || BI.cd > 0 || BI.uses >= BI.cap });
      if (T) {
        // the Ball and Bag rings, under the menu button at the top right
        const r = 27, cx = VW - 10 - r - 2;
        [['ball', meta.canCatch], ['bag', true]].filter(x => x[1]).forEach(([k], i) => {
          const cy = 66 + r + i * (2 * r + 14), c = k === 'ball' ? chips[0] : chips[chips.length - 1];
          ctx.save(); ctx.globalAlpha *= c.dim ? 0.55 : 0.92;
          ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.283); ctx.fillStyle = 'rgba(6,32,80,0.62)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = k === 'ball' ? '#e8463c' : '#7dff8a'; ctx.stroke();
          if (k === 'ball') miniBall(cx, cy - 4, 11); else glyph('ph-fill-heart', cx, cy - 4, 22, '#fff');
          ctx.font = fB(10); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(k === 'ball' ? '\u00D7' + g.count(loaded()) : '\u00D7' + np, cx, cy + 15);
          ctx.restore();
          hot(cx - r, cy - r, 2 * r, 2 * r, { click: () => { if (k === 'ball') BI.tapBall = true; else BI.tapBag = true; } });
        });
      } else {
        const gh = 24 * u, hh = 36 * u, y0 = FR().Y(792);
        ctx.save(); ctx.font = fB(18 * u); ctx.letterSpacing = '0px';
        const ws = chips.map(c => 12 * u + keyGlyph(c.gl, 0, 0, gh, true) + 8 * u + ctx.measureText(pk(c.s)).width + 14 * u);
        let x = VW / 2 - (ws.reduce((a, b) => a + b, 0) + 10 * u * (ws.length - 1)) / 2;
        chips.forEach((c, k) => {
          ctx.save(); ctx.globalAlpha *= c.dim ? 0.55 : 1;
          rr(x, y0 - hh / 2, ws[k], hh, 6 * u); ctx.fillStyle = ZA.hudSlab || 'rgba(1,14,34,0.62)'; ctx.fill();
          const gw = keyGlyph(c.gl, x + 12 * u, y0, gh);
          ctx.font = fB(18 * u); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(pk(c.s), x + 12 * u + gw + 8 * u, y0 + u);
          ctx.restore();
          x += ws[k] + 10 * u;
        });
        ctx.restore();
      }
      if (R && R.riled) { ctx.save(); if (K('zaPennant')) zaPennant(VW / 2 - 60 * u, FR().Y(150), null, 30 * u, ZA.foe || '#dc5f6f', 'RILED', { u, fs: 15 * u, ink: '#fff' }); ctx.restore(); }
    }
    function drawMsg() {
      const u = FR().u, a = 1 - c01((now() - BI.msgT) / 1000 - 1.4);
      if (BI.gotT >= 0) {
        const k = c01(BI.gotT / 0.25);
        ctx.save(); ctx.globalAlpha *= k; ctx.font = fD(52 * u); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(1,22,51,0.75)'; ctx.shadowBlur = 14 * u;
        ctx.fillText('GOTCHA!', VW / 2, FR().Y(300) - (1 - k) * 20 * u); ctx.restore();
      } else if (BI.msg && a > 0) {
        ctx.save(); ctx.globalAlpha *= c01(a); ctx.font = fB(24 * u); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(1,22,51,0.8)'; ctx.shadowBlur = 10 * u;
        ctx.fillText(pk(BI.msg), VW / 2, FR().Y(250)); ctx.restore();
      }
    }
    // ---- S04's four fight TIPs (04 §4.5, s04_tips): move until 3 m moved; aim and attack until a hit; dodge-jump from its first
    // wind-up until a dodge; lock-on after 20 s. Mint pennants, one at a time; and the lunch thief bolting at 35 % HP
    const TT = { moved: 0, hit: false, wind: 0, dodged: false, lock: false, t: 0, px: null, py: null, lastAct: null, fleeT: -1, tipK: '', tipT: 0 };
    function tutTick(dt) {
      if (!B || B.over || B.countdown > 0) return;
      const me = mine(), e = me && me.ent, foe = B.sides[1], fm = foe.team[foe.cur], fe = foe.ent;
      if (!e) return;
      if (!B.paused) TT.t += dt;
      if (TT.px != null) TT.moved += Math.hypot(e.x - TT.px, e.y - TT.py) / 40;
      TT.px = e.x; TT.py = e.y;
      if (fm.hp < fm.maxHp) TT.hit = true;
      if (fe.act && fe.act !== TT.lastAct) { TT.lastAct = fe.act; TT.wind++; }
      if (TT.wind > 0 && e.dodge) TT.dodged = true;
      try { if (window.R3D && R3D.battle && R3D.battle.camera.locked) TT.lock = true; } catch {}
      if (TT.fleeT < 0 && !fm.fainted && fm.hp / fm.maxHp <= 0.35) { TT.fleeT = 0; foe.tutFlee = true; try { callout({ idx: 1 }, 'Meowth is running away!'); } catch {} }
      // while it bolts nothing touches it (a parting shot would KO it instead), then the fight ends as a win
      if (TT.fleeT >= 0) fe.iframes = Math.max(fe.iframes || 0, 0.2);
      if (TT.fleeT >= 0 && !B.paused) { TT.fleeT += dt; if (TT.fleeT > 1.2) { B.over = true; B.winner = meIdx(); B.endT = 0; } }
    }
    function drawTip() {
      if (!B || B.paused || B.over || B.countdown > 0 || B.goT > 0 || TT.fleeT >= 0) return;
      const k = !(TT.moved >= 3) ? 'move' : !TT.hit ? 'aim' : TT.wind > 0 && !TT.dodged ? 'dodge' : TT.t > 20 && !TT.lock ? 'lock' : '';
      if (!k) return;
      if (TT.tipK !== k) { TT.tipK = k; TT.tipT = now(); }
      const F = FR(), u = F.u, T = touch(), pad = INPUT.usingPad, me = mine(), m = me && me.team[me.cur];
      const mv0 = m && m.moves[0], nm = m ? (m.name || (m.sp && m.sp.name) || 'your partner') : 'your partner';
      const mv = mv0 ? (mv0.name || (DEX.moves[mv0.id] || {}).name || 'a move') : 'a move';
      // the keys and buttons as bound (Controls' rebinding, za-theme.js zaActGlyphs: the battle HUD's own source), else the defaults
      const B1 = (id, dev, def) => { try { if (typeof zaActGlyphs === 'function') { const g = zaActGlyphs(id, dev); if (g && g.length) return g.slice(0, 1); } } catch {} return def; };
      const padM1 = (() => { try { return typeof zaActName === 'function' ? zaActName('m1', 'pad') || 'A' : 'A'; } catch { return 'A'; } })();
      const row = {
        move: [T ? [] : pad ? ['xbox_ls'] : [...B1('up', 'kb', ['key_w']), ...B1('left', 'kb', ['key_a']), ...B1('down', 'kb', ['key_s']), ...B1('right', 'kb', ['key_d'])], T ? `The left stick moves ${nm}` : `Move ${nm} round it`],
        aim: [T ? [] : pad ? ['xbox_rs', ...B1('m1', 'pad', ['xbox_a'])] : B1('m1', 'kb', ['mouse_left']), T ? `Tap a move button: ${mv}` : pad ? `Aim with the right stick, ${padM1} for ${mv}` : `Aim with the mouse, then use ${mv}`],
        dodge: [T ? [] : pad ? B1('dodge', 'pad', ['xbox_lb']) : B1('dodge', 'kb', ['key_space']), T ? 'Its wind-up is the warning: tap DODGE' : 'Its wind-up is the warning: dodge-jump'],
        lock: [T ? [] : pad ? B1('lock', 'pad', ['xbox_r3']) : B1('lock', 'kb', ['key_tab']), 'Lock on to keep it in view'],
      }[k];
      const a = calm() ? 1 : ease((now() - TT.tipT) / 1000 / 0.25), y = F.Y(212), gh = 28 * u, txt = pk(row[1]);
      ctx.save(); ctx.globalAlpha *= a; if (!calm()) ctx.translate(0, -10 * u * (1 - a));
      ctx.font = fB(21 * u); ctx.letterSpacing = '0px';
      const gws = row[0].map(g => keyGlyph(g, 0, 0, gh, true)), gw = gws.reduce((s2, w) => s2 + w, 0) + Math.max(0, gws.length - 1) * 4 * u;
      const pw = K('zaPennantW') ? zaPennantW(34 * u, 'TIP', { u, fs: 16 * u }) : 64 * u, tw = ctx.measureText(txt).width, w = pw + 14 * u + (gw ? gw + 12 * u : 0) + tw + 22 * u, x = VW / 2 - w / 2;
      rr(x, y - 22 * u, w, 44 * u, 6 * u); ctx.fillStyle = ZA.hudSlab || 'rgba(1,14,34,0.62)'; ctx.fill();
      if (K('zaPennant')) zaPennant(x + 5 * u, y - 17 * u, null, 34 * u, ZA.mint || '#1ce1b6', 'TIP', { u, fs: 16 * u, ink: ZA.ink });
      let gx = x + pw + 14 * u;
      row[0].forEach((g, i) => { keyGlyph(g, gx, y, gh); gx += gws[i] + 4 * u; });
      if (gw) gx += 8 * u;
      ctx.font = fB(21 * u); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, gx, y + u);
      ctx.restore();
    }
    sc.update = function (dt) {
      if (!B) return finish('run');
      if (B.over) {
        updateBattle(dt); overT += dt;
        if (wild) { const R = rig(); if (R) R.update(dt, B); }
        if (overT > 2.1 || (overT > 0.8 && okHit())) finish(B.winner === meIdx() ? 'win' : 'lose');
        return;
      }
      if (wild) throwTick(dt);
      if (meta.tut) tutTick(dt);
      potionTick(dt);
      if (finished) return;
      return up0.call(this, dt);
    };
    sc.draw = function () {
      if (!B || !B.over) { dr0.call(this); if (B && !B.paused) { drawItems(); drawMsg(); if (meta.tut) drawTip(); } return; }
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
