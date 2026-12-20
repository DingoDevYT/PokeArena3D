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
  /** problems only, compact */
  QA.report = () => QA.state.results.filter((r) => r.fatal || r.errs?.length || r.missing?.length || r.noClips?.length || r.partial?.length || !r.over)
    .map((r) => ({ t: r.tag, fatal: r.fatal, over: r.over, missing: r.missing, noClips: r.noClips, partial: r.partial, errs: r.errs }));
})();
