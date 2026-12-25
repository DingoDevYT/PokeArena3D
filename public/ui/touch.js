// Touch controls for phones and tablets. Appears on the first touchstart; core.js reads TOUCH.h (pad-style buttons) and TOUCH.sx/sy (left stick) inside INPUT.poll.
// A floating stick under the left thumb (world and battle only), round A B X Y / dodge / menu buttons on the right (same names the pad uses), taps become mouse clicks
// (run straight from the touch handler so file pickers and the keyboard may open), swipes scroll lists, and a hidden <input> brings up the phone keyboard for text fields.
'use strict';
const TOUCH = window.TOUCH = (() => {
  const T = { on: false, h: {}, sx: 0, sy: 0 }, SENT = String.fromCharCode(0x200b), tps = new Map(), down = {};
  let R = 52;   // the stick's reach, px (52 at 100% HUD size)
  // A B X Y are the four move buttons (the same names the pad uses: A = move 1, B = 2, X = 3, Y = 4). They are drawn as type-coloured pills (type icon,
  // move name, cooldown sweep) from window.ZA_MOVES, which the HUD (za-theme.js drawHUD) refreshes every frame. The rest stay round.
  const BTN = [   // key (INPUT name), label, size, when shown, colour
    ['A', 'A', 0, 'moves', '#5ad26b'], ['B', 'B', 0, 'moves', '#e8554e'], ['X', 'X', 0, 'moves', '#4aa3ff'], ['Y', 'Y', 0, 'moves', '#ffde3b'],
    ['LB', 'DODGE', 56, 'fight', '#c58bff'], ['MEGA', 'MEGA', 54, 'mega', '#ff7bd6'], ['START', 'MENU', 46, 'play', '#ffffff'], ['CHAT', 'CHAT', 46, 'chat', '#ffffff'], ['BACK', 'RIDE', 46, 'ride', '#ffffff'],
  ];
  const MV = ['A', 'B', 'X', 'Y'];
  // the long labels are icons (game-icons.net / Phosphor SVGs, white glyph used as a CSS mask)
  const ICO = { LB: 'gi-dodging', MEGA: 'gi-dna1', START: 'ph-list', CHAT: 'ph-chat-circle-dots', BACK: 'ph-horse' };
  const css = document.createElement('style');
  css.textContent = 'html,body{touch-action:none;overscroll-behavior:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}\n' +
'#touch{position:fixed;inset:0;z-index:5;pointer-events:none;display:none}\n' +
'#touch .tb{position:absolute;box-sizing:border-box;border-radius:50%;background:rgba(6,32,80,.62);border:3px solid;color:#fff;font:700 18px Bungee,"Arial Black",sans-serif;display:flex;align-items:center;justify-content:center;pointer-events:auto;box-shadow:inset 0 -5px 0 rgba(0,0,0,.3),0 2px 0 rgba(0,0,0,.45);text-shadow:0 1px 2px #000;opacity:.92;touch-action:none}\n' +
'#touch .tb .ic{display:block;width:58%;height:58%;background:currentColor;-webkit-mask:center/contain no-repeat;mask:center/contain no-repeat;pointer-events:none}\n' +
'#touch .tb.dn{background:rgba(127,246,255,.55);color:#04304a;text-shadow:none}\n' +
'#touch .tb.mv{border-radius:16px;justify-content:flex-start;gap:6px;padding:0 8px;overflow:hidden;font-size:12px;line-height:1.1;border-color:rgba(255,255,255,.92);background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(0,0,20,.34)),var(--c,#556);opacity:1;text-shadow:0 0 3px #000,0 1px 2px #000}\n' +
'#touch .tb.mv.dn{color:#fff;text-shadow:0 1px 2px #000;filter:brightness(1.3);box-shadow:0 0 0 3px #7ff6ff,0 0 14px #7ff6ff}\n' +
'#touch .tb.mv .ti{flex:none;width:calc(28px*var(--hk,1));height:calc(28px*var(--hk,1));background:#fff;-webkit-mask:center/contain no-repeat;mask:center/contain no-repeat;filter:drop-shadow(0 0 1px #000) drop-shadow(0 1px 2px rgba(0,0,0,.7));pointer-events:none}\n' +
'#touch .tb.mv .nm{flex:1;min-width:0;text-align:left;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word;pointer-events:none}\n' +
'#touch .tb.mv .lt{position:absolute;right:3px;bottom:2px;width:calc(17px*var(--hk,1));height:calc(17px*var(--hk,1));border-radius:50%;background:rgba(2,14,40,.75);border:2px solid var(--k);font-size:calc(10px*var(--hk,1));line-height:calc(13px*var(--hk,1));text-align:center;text-shadow:none;pointer-events:none}\n' +
'#touch .tb.mv .cd{position:absolute;left:0;right:0;top:0;height:0;background:rgba(2,12,36,.62);pointer-events:none}\n' +
'#touch .tb.mv .cn{position:absolute;left:0;right:0;top:50%;margin-top:calc(-10px*var(--hk,1));text-align:center;font-size:calc(17px*var(--hk,1));line-height:calc(20px*var(--hk,1));pointer-events:none}\n' +
'#touch .tb.mv.off{filter:saturate(.5) brightness(.78)}\n' +
'#touch .st{position:absolute;border-radius:50%;box-sizing:border-box;pointer-events:none;border:3px solid rgba(255,255,255,.55);background:rgba(18,26,56,.3);opacity:.2}\n' +
'#touch .st.on{opacity:.8}\n' +
'#touch .kn{position:absolute;left:50%;top:50%;width:calc(46px*var(--hk,1));height:calc(46px*var(--hk,1));margin:calc(-23px*var(--hk,1)) 0 0 calc(-23px*var(--hk,1));border-radius:50%;background:rgba(255,255,255,.7);border:3px solid #fff;box-sizing:border-box}\n' +
'#tkbd{position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0;border:0;padding:0;font-size:16px;z-index:-1}';
  document.head.appendChild(css);
  const root = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'touch' }));
  const base = root.appendChild(Object.assign(document.createElement('div'), { className: 'st' })), knob = base.appendChild(Object.assign(document.createElement('div'), { className: 'kn' }));
  base.style.display = 'none';
  const els = {}, PADC = { A: '#5ad26b', B: '#e8554e', X: '#4aa3ff', Y: '#ffde3b' };
  for (const [k, label, sz, when, col] of BTN) {
    const mv = MV.includes(k), e = els[k] = root.appendChild(Object.assign(document.createElement('div'), { className: 'tb' + (mv ? ' mv' : '') }));
    if (mv) {
      e.innerHTML = '<i class="ti"></i><span class="nm"></span><span class="lt"></span><div class="cd"></div><span class="cn"></span>';
      e.querySelector('.lt').textContent = label; e.style.setProperty('--k', col); e.setAttribute('aria-label', 'Move ' + label);
    } else if (ICO[k]) { const i = e.appendChild(document.createElement('i')); i.className = 'ic'; i.style.webkitMaskImage = i.style.maskImage = 'url(assets/ui/icons/' + ICO[k] + '.svg)'; e.setAttribute('aria-label', label); e.style.borderColor = col; }
    else e.textContent = label;
    e.dataset.k = k; e.dataset.when = when; e.dataset.sz = sz;
  }
  // geometry: a 2x2 block of move pills bottom right, dodge + mega to its left, menu top right. Everything grows a little on tablets.
  // Settings' HUD size (OPTS.hudScale 80-130%, za-theme.js zaHudScale) scales every block about its own corner, as the HUD scales about
  // the screen's centre: the sizes, gaps and edge margins all times s, with no touch target under 44 px (the move pills, the round
  // buttons); the stick's reach and knob follow it too
  const MVPOS = { X: [1, 1], Y: [0, 1], A: [1, 0], B: [0, 0] };   // [column from the right, row from the bottom]
  const MIN = 44, hudK = () => { try { return typeof zaHudScale === 'function' ? zaHudScale() : 1; } catch { return 1; } };
  let laidK = 1;
  function layout() {
    const s = laidK = hudK(), k = Math.max(1, Math.min(1.4, innerHeight / 360)) * s, pw = Math.max(MIN * 2, Math.round(114 * k)), ph = Math.max(MIN, Math.round(54 * k)), g = Math.round(6 * s), m = Math.round(10 * s), sa = 'env(safe-area-inset-right,0px)', sb = 'env(safe-area-inset-bottom,0px)';
    root.style.setProperty('--hk', s); R = Math.max(MIN, Math.round(52 * s)); base.style.width = base.style.height = R * 2 + 'px';
    for (const key of MV) { const [c, r] = MVPOS[key], e = els[key]; e.style.width = pw + 'px'; e.style.height = ph + 'px'; e.style.right = 'calc(' + sa + ' + ' + (m + c * (pw + g)) + 'px)'; e.style.bottom = 'calc(' + sb + ' + ' + (m + r * (ph + g)) + 'px)'; e.style.fontSize = Math.round(12 * k) + 'px'; }
    const blockW = m + 2 * pw + g + Math.round(10 * s), ds = Math.max(MIN, Math.round(56 * k)), ms = Math.max(MIN, Math.round(54 * k));
    const put = (e, sz, right, bottom) => { e.style.width = e.style.height = sz + 'px'; e.style.right = 'calc(' + sa + ' + ' + right + 'px)'; e.style.bottom = 'calc(' + sb + ' + ' + bottom + 'px)'; };
    put(els.LB, ds, blockW, m); put(els.MEGA, ms, blockW, m + ds + Math.round(8 * s));
    const sz = Math.max(MIN, Math.round(46 * s)), step = sz + Math.round(8 * s);
    for (const [j, key] of ['START', 'CHAT', 'BACK'].entries()) { const e = els[key]; e.style.width = e.style.height = sz + 'px'; e.style.right = 'calc(' + sa + ' + ' + (m + j * step) + 'px)'; e.style.top = 'calc(env(safe-area-inset-top,0px) + ' + Math.round(8 * s) + 'px)'; }
  }
  layout(); window.addEventListener('resize', layout);
  // paint the pills from the HUD's move list every frame (cooldown sweep, seconds left, locked-out look)
  const mvSeen = [];
  function paintMoves() {
    const Z = window.ZA_MOVES, live = !!(Z && performance.now() - Z.t < 250 && typeof B !== 'undefined' && B && !B.over && !B.paused && !B.choose) && !adv3();
    MV.forEach((key, i) => {
      const e = els[key], d = live && Z.list[i];
      if (!d) { e.style.display = 'none'; return; }
      e.style.display = 'flex';
      const sig = d.name + d.type; if (mvSeen[i] !== sig) { mvSeen[i] = sig; e.querySelector('.nm').textContent = d.name; e.style.setProperty('--c', d.col); const ti = e.querySelector('.ti'); ti.style.webkitMaskImage = ti.style.maskImage = 'url(assets/ui/icons/type-' + d.type + '.svg)'; }
      const rem = d.cd > 0 ? Math.max(0, Math.min(1, d.cd / (d.max || 1))) : 0;
      e.querySelector('.cd').style.height = rem * 100 + '%';
      const cn = e.querySelector('.cn'), txt = d.cd > 0 ? d.cd.toFixed(1) : ''; if (cn.textContent !== txt) cn.textContent = txt;
      e.classList.toggle('off', !d.ready || d.locked);
    });
    requestAnimationFrame(paintMoves);
  }
  // ---------- phone keyboard: a hidden input whose edits are replayed as keydown events, so every existing text field just works ----------
  const inp = document.body.appendChild(Object.assign(document.createElement('input'), { id: 'tkbd', type: 'text', value: SENT }));
  for (const [a, v] of [['autocomplete', 'off'], ['autocapitalize', 'off'], ['autocorrect', 'off'], ['spellcheck', 'false'], ['enterkeyhint', 'done'], ['aria-hidden', 'true']]) inp.setAttribute(a, v);
  const send = k => { const o = { key: k, code: k === 'Enter' || k === 'Backspace' ? k : '', bubbles: true, cancelable: true }; window.dispatchEvent(new KeyboardEvent('keydown', o)); window.dispatchEvent(new KeyboardEvent('keyup', o)); };
  let shown = '', comp = false, enter = false;
  const sync = () => {   // replay what changed since last time: a diff, so predictive-text composing works too
    const v = inp.value, ok = v.startsWith(SENT), t = ok ? v.slice(1) : v;
    if (!ok && !t && !shown) send('Backspace');
    else { let i = 0; while (i < shown.length && i < t.length && shown[i] === t[i]) i++; for (let j = shown.length; j > i; j--) send('Backspace'); for (const c of t.slice(i)) send(c); }
    if (comp) shown = t; else { shown = ''; inp.value = SENT; }
  };
  inp.addEventListener('input', sync);
  inp.addEventListener('compositionstart', () => comp = true);
  inp.addEventListener('compositionend', () => { comp = false; sync(); });
  inp.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); enter = true; send('Enter'); inp.blur(); enter = false; }
    else if (e.key === 'Backspace' && !comp) { e.preventDefault(); send('Backspace'); }
  });
  inp.addEventListener('blur', () => { if (!enter && typeof AdventureScene !== 'undefined' && AdventureScene.typing) send('Enter'); });   // a closed keyboard sends the chat line
  T.kbd = () => { shown = ''; comp = false; inp.value = SENT; inp.blur(); inp.focus(); };
  // ---------- where the thumbs may steer ----------
  const adv = () => typeof AdventureScene !== 'undefined' && SCENE === AdventureScene;
  // the 3D adventure (public/ui/adventure.js) says itself when the walk is on: the stick and the menu button, nothing else
  const adv3 = () => adv() && !!SCENE.three;
  const play = () => adv3() ? !!SCENE.touchPlay() : adv() ? !!(SCENE.save && SCENE.ready && !SCENE.uis.length) : !!(SCENE && SCENE.battle);
  const fight = () => adv3() ? false : adv() ? SCENE.mode === 'battle' || SCENE.mode === 'pvp' : !!(SCENE && SCENE.battle);
  const stickOK = () => adv3() ? !!SCENE.touchStick() : play() && !(typeof B !== 'undefined' && B && (B.paused || B.over || B.choose)) && (!adv() || (!SCENE.wh && (SCENE.mode === 'walk' || SCENE.mode === 'battle' || SCENE.mode === 'pvp')));
  setInterval(() => {
    if (hudK() !== laidK) layout();   // the HUD size changed in Settings
    if (!T.on) return;
    const p = play(), f = fight(), c = adv() && !adv3() && SCENE.mode === 'walk' && !SCENE.uis.length && !SCENE.typing && SCENE.chatOn && SCENE.chatOn();
    const r = adv() && !adv3() && SCENE.mode === 'walk' && !SCENE.uis.length && !SCENE.typing && !!SCENE.save && (!!SCENE.mount || !!ADVP.mountKind(SCENE.save, SCENE.save.party[SCENE.leadIdx()]));   // the mount button: anything to get on, or off
    const idle = typeof B !== 'undefined' && !!B && (B.over || B.paused || B.choose), mg = p && f && !idle && typeof B !== 'undefined' && !!B && !B.over && meIdx() >= 0 && !B.sides[meIdx()].megaUsed && !!megaTarget(activeMon(B.sides[meIdx()]));   // a Mega Evolution is on offer
    for (const k in els) { const w = els[k].dataset.when; if (w === 'moves') continue; els[k].style.display = w === 'all' || (w === 'play' && p) || (w === 'fight' && p && f && !idle) || (w === 'mega' && mg) || (w === 'chat' && c) || (w === 'ride' && r) ? 'flex' : 'none'; }
    base.classList.toggle('on', sid !== null); if (sid === null) { const ok = stickOK(); base.style.display = ok ? 'block' : 'none'; base.style.left = '30px'; base.style.top = Math.max(60, innerHeight * 0.5 - R * 2) + 'px'; }
  }, 120);
  // ---------- touches ----------
  let sid = null, ox = 0, oy = 0;
  const setStick = (x, y) => {
    let dx = x - ox, dy = y - oy; const l = Math.hypot(dx, dy), m = Math.min(1, l / R);
    if (l < 8) T.sx = T.sy = 0; else { T.sx = dx / l * m; T.sy = dy / l * m; }
    if (l > R) { dx = dx / l * R; dy = dy / l * R; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
  };
  function tap(x, y) {
    MOUSE.x = x; MOUSE.y = y; MOUSE.moved = performance.now();
    let onField = false;
    for (let i = HOT.length - 1; i >= 0; i--) {
      const h = HOT[i]; if (x < h.x || x > h.x + h.w || y < h.y || y > h.y + h.h) continue;
      if (h.hover) h.hover();
      if (h.field) { onField = true; T.kbd(); }
      if (h.click) { h.click((x - h.x) / h.w); MOUSE.hit = false; if (!onField && document.activeElement === inp) inp.blur(); return; }
      break;
    }
    if (!onField && document.activeElement === inp) inp.blur();
    MOUSE.hit = true;
  }
  const hold = (k, d) => { down[k] = (down[k] | 0) + d; T.h[k] = down[k] > 0; els[k] && els[k].classList.toggle('dn', down[k] > 0); };
  const opt = { passive: false, capture: true };
  document.addEventListener('touchstart', e => {
    if (!T.on) { T.on = true; root.style.display = 'block'; requestAnimationFrame(paintMoves); }
    e.preventDefault(); unlockAudio(); INPUT.usingPad = false;
    for (const t of e.changedTouches) {
      const b = t.target.closest && t.target.closest('[data-k]'), o = { x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, t0: performance.now(), acc: 0, swipe: false };
      MOUSE.x = t.clientX; MOUSE.y = t.clientY; MOUSE.moved = performance.now();
      if (b) { o.k = b.dataset.k; if (o.k !== 'CHAT') hold(o.k, 1); }
      else if (sid === null && stickOK() && t.clientX < innerWidth * 0.55) { sid = t.identifier; o.stick = true; ox = t.clientX; oy = t.clientY; base.style.display = 'block'; base.style.left = ox - R + 'px'; base.style.top = oy - R + 'px'; setStick(ox, oy); }
      tps.set(t.identifier, o);
    }
  }, opt);
  document.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const o = tps.get(t.identifier); if (!o) continue;
      if (o.stick) setStick(t.clientX, t.clientY);
      else if (!o.k) {   // a swipe scrolls whatever list is under the finger
        MOUSE.x = t.clientX; MOUSE.y = t.clientY; o.acc += o.y - t.clientY;
        while (Math.abs(o.acc) >= 38) { const s = Math.sign(o.acc); MOUSE.wheel += s; o.acc -= s * 38; o.swipe = true; }
      }
      o.x = t.clientX; o.y = t.clientY;
    }
  }, opt);
  const end = (e, cancel) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const o = tps.get(t.identifier); if (!o) continue; tps.delete(t.identifier);
      if (o.k) { if (o.k === 'CHAT') { if (!cancel) { KEYS.Enter = true; setTimeout(() => KEYS.Enter = false, 140); T.kbd(); } } else hold(o.k, -1); continue; }
      if (o.stick) { sid = null; T.sx = T.sy = 0; knob.style.transform = ''; }
      if (!cancel && !o.swipe && performance.now() - o.t0 < 380 && Math.hypot(t.clientX - o.x0, t.clientY - o.y0) < 16) tap(t.clientX, t.clientY);
    }
  };
  document.addEventListener('touchend', end, opt);
  document.addEventListener('touchcancel', e => end(e, true), opt);
  return T;
})();
