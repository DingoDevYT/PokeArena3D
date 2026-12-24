// In-game QA: CPU-vs-CPU battles over the roster, 12 species per battle, run inside the dev game page (localhost:5190).
// Inject with: const s = document.createElement('script'); s.src = '/tools/qa-harness.js'; document.head.append(s);
// then QA.run(fromBatch, toBatch, { snapEvery }) and poll QA.state. Every species: model loads, has Idle + Walk/Run + an
// attack clip, fights; any page error during its battle is recorded.
(() => {
  const errs = [];
  // hidden tabs throttle setTimeout to once a minute; a MessageChannel hop still yields to the loaders without waiting
  const tick = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  addEventListener('error', (e) => errs.push('err ' + String(e.message).slice(0, 160) + ' @ ' + String(e.error && e.error.stack || '').split('\n').slice(1, 4).join(' | ').slice(0, 300)));
  addEventListener('unhandledrejection', (e) => errs.push('rej ' + String(e.reason && (e.reason.stack || e.reason)).slice(0, 300)));
  const ce = console.error; console.error = (...a) => { errs.push('ce ' + a.map(String).join(' ').slice(0, 200)); ce(...a); };
  const draw = () => { const g = document.getElementById('game'); g.getContext('2d').clearRect(0, 0, g.width, g.height); SCENE.draw(); };
  const step = (n, every) => { for (let i = 0; i < n; i++) { PRE_UPDATE(1 / 30); SCENE.update(1 / 30); if (every && i % every === 0) draw(); } };
  const snap = async (name) => {
    draw();
    const a = document.getElementById('view3d'), g = document.getElementById('game'), o = document.createElement('canvas');
    o.width = 960; o.height = Math.round(960 * a.height / a.width);
    const x = o.getContext('2d'); x.drawImage(a, 0, 0, o.width, o.height); x.drawImage(g, 0, 0, o.width, o.height);
    const b = await new Promise((r) => o.toBlob(r, 'image/png'));
    return (await fetch('/__bake?path=qa/' + name + '.png', { method: 'POST', body: b })).text();
  };
  async function battle(ids, tag, doSnap) {
    const e0 = errs.length, half = Math.ceil(ids.length / 2);
    const team = (l) => l.map((id) => blankSet(id));
    const cfg = { arena: ARENAS[0], weather: '', player: { name: 'A', cpu: true, tier: 'hard', team: team(ids.slice(0, half)) }, cpu: { name: 'B', cpu: true, tier: 'hard', team: team(ids.slice(half).length ? ids.slice(half) : ['pikachu']) } };
    const t0 = performance.now();
    try { await R3D.load(cfg); startBattleA(cfg); setScene(BattleScene(cfg)); } catch (e) { return { tag, ids, fatal: String(e.stack || e).slice(0, 400), errs: errs.slice(e0) }; }
    for (let i = 0; i < 4000 && R3D.battle.mons.some((mv, k) => mv.models.size < B.sides[k].team.length); i++) { step(2, 1); await tick(); }
    const models = [];
    for (const mv of R3D.battle.mons) for (const [, m] of mv.models) {
      const n = m.anim.names;
      models.push({ id: m.sp.id, src: m.sp.sv ? 'sv' : m.sp.p3d ? 'p3d' : 'old', clips: n.length, idle: n.includes('Idle'), move: n.includes('Run_Loop') || n.includes('Walk_Loop'), atk: n.some((c) => /^Attack/.test(c)), h: +m.height.toFixed(2), r: +m.radius.toFixed(2) });
    }
    const seen = new Set(); let frames = 0;
    while (!B.over && frames < 12000) {
      step(30, 10); frames += 30;
      for (const s of B.sides) { const m = activeMon(s); if (m && m.hp > 0) seen.add(m.sp.id); }
      if (doSnap && frames === 450) await snap(tag);
      if (frames % 600 === 0) await tick();
    }
    const missing = ids.filter((id) => !models.some((m) => m.id === id));
    const left = B.over ? undefined : B.sides.map((sd) => sd.team.filter((t) => !t.fainted).map((t) => t.sp.id + ':' + Math.round((100 * t.hp) / t.maxHp) + '%:' + t.moves.map((m) => m.id || m).join('/')).join(' '));
    return { tag, left, over: B.over, gameT: Math.round(B.time), wallS: Math.round((performance.now() - t0) / 1000), seen: seen.size, of: ids.length, missing, noClips: models.filter((m) => !m.clips).map((m) => m.id), partial: models.filter((m) => m.clips && !(m.idle && m.move && m.atk)).map((m) => m.id + ':' + m.clips), errs: errs.slice(e0).slice(0, 6) };
  }
  const QA = window.QA = { state: { running: false, done: 0, results: [] }, battle, snap, step, errs };
  QA.ids = async (filter) => (await (await fetch('/src/data/roster.json', { cache: 'no-store' })).json()).filter(filter ?? (() => true)).map((r) => r.id);
  QA.run = async (ids, from, to, snapEvery = 0) => {
    QA.state = { running: true, done: 0, results: [], from, to };
    for (let k = from; k < to && k * 12 < ids.length; k++) {
      const r = await battle(ids.slice(k * 12, k * 12 + 12), 'q' + k, snapEvery && k % snapEvery === 0);
      QA.state.results.push(r); QA.state.done++;
    }
    QA.state.running = false;
  };
  /** The HUD contrast probe (premium E1; PLAN X). Needs ?hudqa, so za-theme.js fills window.ZA_HUD_RECTS with every HUD text box
   *  (CSS px) each frame. Call it in the same task as a rendered 3D frame (WebGPU drops the picture after the task). For each box it
   *  reads two pictures:
   *  - the 3D alone (#view3d): meanL, p90L and white's contrast on them, the arena's raw brightness under the words;
   *  - what the words actually sit on: the 3D under a "bare" HUD pass, the HUD drawn again with every text strip (canvases za-theme
   *    marks zaText) and fillText / strokeText left out, so its seats, label scrims and slabs count but not the glyphs or their outline
   *    (which gets no credit, as E1 asks). Its p90 is underP90L / whiteOnUnder. Pixels where the bare HUD is opaque (alpha 0.9 or more:
   *    the Lv pill, a pennant, the HP bar the numbers straddle) are left out: those are token pairs, the same on every arena. A box
   *    mostly on such a plate is "plate", not judged.
   *  A box fails when white on its brightest tenth (whiteOnUnder) is under 3:1, the HUD's large-text floor. Rows go to
   *  reports/hudqa/<tag>.txt as CSV (the dev /__save); returns { rows, fails }. The per-arena dial is S2's hudSeat (src/battle/arenas). */
  QA.hudContrast = async (tag = 'hud') => {
    if (!/[?&]hudqa\b/.test(location.search)) throw new Error('load the page with ?hudqa');
    draw();
    const v = document.getElementById('view3d'), g = document.getElementById('game'), W = innerWidth, H = innerHeight;
    const pic = () => { const o = document.createElement('canvas'); o.width = W; o.height = H; return o.getContext('2d', { willReadFrequently: true }); };
    const x = pic(); x.drawImage(v, 0, 0, W, H);
    const rects = (window.ZA_HUD_RECTS || []).map((r) => ({ ...r }));
    // the bare pass: the HUD with its words left out
    const c = g.getContext('2d'), di = c.drawImage;
    c.fillText = c.strokeText = () => {}; c.drawImage = function (im, ...a) { return im && im.zaText ? undefined : di.call(this, im, ...a); };
    const hb = pic();
    try { c.clearRect(0, 0, g.width, g.height); SCENE.draw(); hb.drawImage(g, 0, 0, W, H); } finally { delete c.fillText; delete c.strokeText; delete c.drawImage; }
    const xb = pic(); xb.drawImage(v, 0, 0, W, H); xb.drawImage(hb.canvas, 0, 0);
    draw();   // the real frame back
    const lin = (k) => { k /= 255; return k <= 0.04045 ? k / 12.92 : Math.pow((k + 0.055) / 1.055, 2.4); };
    const lum = (d, i) => 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
    const cr = (L) => 1.05 / (L + 0.05);   // white (L 1) on L
    const p90 = (Ls) => (Ls.sort((a, b) => a - b), Ls[Math.floor(Ls.length * 0.9)]);
    const rows = [], arena = (B && B.arena && (B.arena.id || B.arena.name)) || '';
    for (const r of rects) {
      const rx = Math.max(0, Math.floor(r.x)), ry = Math.max(0, Math.floor(r.y)), rw = Math.min(W - rx, Math.ceil(r.w)), rh = Math.min(H - ry, Math.ceil(r.h));
      if (rw < 1 || rh < 1) continue;
      const d = x.getImageData(rx, ry, rw, rh).data, db = xb.getImageData(rx, ry, rw, rh).data, da = hb.getImageData(rx, ry, rw, rh).data, Ls = [], Lb = [];
      let n = 0, opaque = 0;
      for (let i = 0; i < d.length; i += 4 * 3) { n++; Ls.push(lum(d, i)); if (da[i + 3] >= 230) opaque++; else Lb.push(lum(db, i)); }
      const mean = Ls.reduce((a, b) => a + b, 0) / Ls.length, P = p90(Ls), plate = opaque / n > 0.5, U = Lb.length ? p90(Lb) : P;
      rows.push({ tag, arena, s: String(r.s || '').replace(/[,\n]/g, ' ').slice(0, 40), x: rx, y: ry, w: rw, h: rh, mean: +mean.toFixed(3), p90: +P.toFixed(3), crMean: +cr(mean).toFixed(2), crP90: +cr(P).toFixed(2),
        under: +U.toFixed(3), crUnder: +cr(U).toFixed(2), plate: +(opaque / n).toFixed(2), pass: plate ? 'plate' : cr(U) >= 3 });
    }
    const head = 'tag,arena,box,x,y,w,h,meanL,p90L,whiteOnMean,whiteOnP90,underP90L,whiteOnUnder,plateFrac,pass';
    const csv = [head, ...rows.map((r) => [r.tag, r.arena, r.s, r.x, r.y, r.w, r.h, r.mean, r.p90, r.crMean, r.crP90, r.under, r.crUnder, r.plate, r.pass === 'plate' ? 'plate' : r.pass ? 'yes' : 'NO'].join(','))].join('\n');
    await fetch('/__save?name=hudqa/' + tag + '.txt', { method: 'POST', body: csv });
    return { rows, fails: rows.filter((r) => r.pass === false) };
  };
  /** problems only, compact */
  QA.report = () => QA.state.results.filter((r) => r.fatal || r.errs?.length || r.missing?.length || r.noClips?.length || r.partial?.length || !r.over)
    .map((r) => ({ t: r.tag, fatal: r.fatal, over: r.over, missing: r.missing, noClips: r.noClips, partial: r.partial, errs: r.errs }));
})();
