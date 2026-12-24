// Dev lab: preview roster models + clips with the game's toon look, or any GLB (?glb=/ext/converted/btl_N_grass.glb).
import { AmbientLight, Box3, Color, DirectionalLight, GridHelper, HemisphereLight, PerspectiveCamera, Scene, Vector3, type Object3D } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { createRenderer } from './engine/renderer';
import { SPECIES, spawnModel, p3dClips, type Model } from './engine/models';
import { toonifyProp } from './engine/toon';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const scene = new Scene();
scene.background = new Color(0x2a3140);
const camera = new PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 4000);
camera.position.set(3, 2.2, 5);
const R = await createRenderer(canvas);
const view = R.view(scene, camera);
const frame = { renderer: R.renderer, backend: R.backend, pipeline: view.pipeline };
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 1, 0);
scene.add(new HemisphereLight(0xdfefff, 0x6a5a48, 0.7), new AmbientLight(0xffffff, 0.1));
const sun = new DirectionalLight(0xfff1dc, 2.8);
sun.position.set(6, 10, 4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
scene.add(sun);
const info = document.getElementById('info')!;
let model: Model | undefined;
let lastT = performance.now();
let labTick: ((dt: number) => void) | undefined;   // ?avatar

if (q.get('glb')) {
  const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/')).setMeshoptDecoder(MeshoptDecoder);
  const g = await loader.loadAsync(q.get('glb')!);
  const obj: Object3D = g.scene;
  const s = +(q.get('scale') || 1); obj.scale.setScalar(s);
  if (q.get('toon') !== '0') toonifyProp(obj, { outline: q.get('outline') !== '0' });
  // ?clip=Run_Loop plays one of the GLB's own animations (the SV conversions carry the game's clips)
  if (g.animations.length) {
    const { AnimationMixer } = await import('three/webgpu');
    const mixer = new AnimationMixer(obj), clip = g.animations.find((a) => a.name === (q.get('clip') || 'Idle')) ?? g.animations[0];
    mixer.clipAction(clip).play();
    const t0 = +(q.get('t') ?? -1);
    if (t0 >= 0) mixer.setTime(t0);
    (window as unknown as { labMixer: unknown }).labMixer = mixer;
    let lt = performance.now();
    const tickMix = () => { const n = performance.now(); if (t0 < 0) mixer.update((n - lt) / 1000); lt = n; requestAnimationFrame(tickMix); };
    tickMix();
  }
  scene.add(obj);
  const box = new Box3().setFromObject(obj), size = box.getSize(new Vector3()), c = box.getCenter(new Vector3());
  controls.target.copy(c); camera.position.copy(c).add(new Vector3(size.length() * 0.6, size.length() * 0.4, size.length() * 0.6));
  camera.far = size.length() * 20; camera.updateProjectionMatrix();
  const mats = new Set<string>(); obj.traverse((o) => { const m = (o as { material?: { name: string } }).material; if (m) mats.add(m.name); });
  info.textContent = `${q.get('glb')}\nsize ${size.toArray().map((v) => v.toFixed(2)).join(' x ')}\ncentre ${c.toArray().map((v) => v.toFixed(2)).join(', ')}\nmeshes/materials: ${[...mats].slice(0, 30).join(', ')}`;
} else if (q.get('sv') !== null) {
  // QA contact sheet of converted SV models: ?sv=<page>&n=40&clip=Idle&t=0.5&turn=0.5
  scene.background = new Color(0xc9d3dc);
  const { AnimationMixer } = await import('three/webgpu');
  const src = q.get('src') || 'sv';
  const idx = await (await fetch(`/models/${src}/index.json`, { cache: 'no-store' })).json() as { files: Record<string, unknown> };
  const n = +(q.get('n') ?? 40), cols = +(q.get('cols') ?? 8), page = +(q.get('sv') || 0);
  const stems = Object.keys(idx.files).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).slice(page * n, page * n + n);
  const want = q.get('clip') || 'Idle', t = +(q.get('t') ?? 0.5), turn = +(q.get('turn') ?? 0.5);
  const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/')).setMeshoptDecoder(MeshoptDecoder);
  const cells = await Promise.all(stems.map(async (stem, i) => {
    const g = await loader.loadAsync(`/models/${src}/${stem}.glb`);
    if (src === 'p3d') g.animations = p3dClips(g);
    const obj = g.scene;
    if (q.get('toon') !== '0') toonifyProp(obj, { outline: q.get('outline') !== '0' });
    const clip = g.animations.find((a) => a.name === want) ?? g.animations.find((a) => a.name.startsWith(want)) ?? g.animations.find((a) => a.name === 'Idle') ?? g.animations[0];
    if (clip) { const mx = new AnimationMixer(obj); mx.clipAction(clip).play(); mx.setTime(Math.min(t, clip.duration * 0.99)); }
    obj.rotation.y = turn;
    obj.updateMatrixWorld(true);
    const box = new Box3().setFromObject(obj), size = box.getSize(new Vector3()), c = box.getCenter(new Vector3());
    const s = 1.7 / Math.max(size.x, size.y, size.z, 1e-3);
    const pivot = new (await import('three/webgpu')).Group();
    obj.position.set(-c.x, -box.min.y, -c.z);
    pivot.add(obj); pivot.scale.setScalar(s);
    const cx = (i % cols) * 2.2, cy = -Math.floor(i / cols) * 2.4;
    pivot.position.set(cx, cy, 0);
    scene.add(pivot);
    return { stem, clip: clip?.name ?? 'NONE', ok: clip?.name === want || !!clip?.name.startsWith(want), x: cx, y: cy };
  }));
  const rows = Math.ceil(cells.length / cols), w = cols * 2.2, h = rows * 2.4;
  const centre = new Vector3((cols - 1) * 1.1, -(rows - 1) * 1.2 + 0.9, 0);
  camera.fov = 8; camera.aspect = innerWidth / innerHeight;
  const dist = Math.max(h / (2 * Math.tan((camera.fov * Math.PI) / 360)), w / camera.aspect / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 1.08;
  camera.position.set(centre.x, centre.y + dist * 0.12, dist); camera.far = dist * 4; camera.updateProjectionMatrix();
  controls.target.copy(centre); controls.update();
  sun.shadow.camera.left = -w; sun.shadow.camera.right = w; sun.shadow.camera.top = h; sun.shadow.camera.bottom = -h * 2; sun.shadow.camera.far = 200; sun.position.set(centre.x + 6, centre.y + 10, 20); sun.target.position.copy(centre); scene.add(sun.target);
  document.getElementById('ui')!.style.display = 'none';
  camera.updateMatrixWorld();
  const labels = cells.map((c) => {
    const p = new Vector3(c.x, c.y - 0.05, 0).project(camera);
    return { text: `${c.stem}${c.ok ? '' : ' [' + c.clip + ']'}`, ok: c.ok, px: ((p.x + 1) / 2) * innerWidth, py: ((1 - p.y) / 2) * innerHeight };
  });
  // works with the pane hidden: render, copy the canvas in the same task, add labels, save via the dev /__bake endpoint
  (window as unknown as { svSnap: (name: string, scale?: number) => Promise<string> }).svSnap = async (name, scale = 1) => {
    frame.pipeline.render();
    const o = document.createElement('canvas'); o.width = Math.round(canvas.width * scale); o.height = Math.round(canvas.height * scale);
    const x = o.getContext('2d')!; x.drawImage(canvas, 0, 0, o.width, o.height);
    const k = o.width / innerWidth; x.font = `600 ${Math.round(12 * k)}px ui-monospace,monospace`; x.textAlign = 'center'; x.textBaseline = 'top';
    for (const L of labels) { x.fillStyle = L.ok ? '#123' : '#c00'; x.fillText(L.text, L.px * k, L.py * k); }
    const b = await new Promise<Blob>((r) => o.toBlob((bl) => r(bl!), 'image/png'));
    return (await fetch(`/__bake?path=qa/${name}.png`, { method: 'POST', body: b })).text();
  };
  (window as unknown as { svLabels: unknown }).svLabels = labels;
  (window as unknown as { svDone: boolean }).svDone = true;
} else if (q.get('compare') !== null) {
  // Texture audit: every species rendered at about the HOME render angle beside its official HOME render
  // (public/assets/hd/pokemon/<dex>.webp). A hue/saturation histogram distance flags wrong or missing textures.
  //   window.comparePage(page, n) -> saves qa/compare/<page>.png (pairs: official | ours) and returns the scores
  //   ?compare&auto=0&end=33: every page in batches, each page's scores saved as qa/compare/<page>.json
  scene.background = new Color(0xff00ff);
  document.getElementById('ui')!.style.display = 'none';
  const { loadSvIndex } = await import('./engine/models');
  await loadSvIndex();
  const S = 256, C = 6, PER = 30;
  R.renderer.setPixelRatio(1); R.renderer.setSize(S, S, false);
  camera.fov = 30; camera.aspect = 1; camera.updateProjectionMatrix();
  // 12 hues x 2 saturations for colours, 4 grey levels for the rest; key colour (magenta) and transparency left out
  const hist = (d: Uint8ClampedArray, key: boolean) => {
    const h = new Float32Array(28); let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
      if (key && r > 0.8 && b > 0.8 && g < 0.25) continue;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
      if (mx < 0.12) continue; // outlines / deep shadow
      if (c < 0.12 || c / mx < 0.18) { h[24 + Math.min(3, Math.floor(mx * 4))]++; n++; continue; }
      let hue = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4; if (hue < 0) hue += 6;
      h[Math.floor(hue * 2) % 12 + (c / mx > 0.55 ? 12 : 0)]++; n++;
    }
    if (n) for (let i = 0; i < 28; i++) h[i] /= n;
    return h;
  };
  const dist = (a: Float32Array, b: Float32Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / 2; };
  const comparePage = async (p: number | string, n = PER, tweak?: (m: Model) => void, ids?: string[]) => {
    const list = ids ? ids.map((id) => SPECIES.find((s) => s.id === id)!).filter(Boolean) : SPECIES.slice(+p * n, +p * n + n), rows = Math.ceil(list.length / C);
    const sheet = document.createElement('canvas'); sheet.width = C * 2 * 160; sheet.height = rows * 180;
    const sx = sheet.getContext('2d')!; sx.fillStyle = '#e8ecf0'; sx.fillRect(0, 0, sheet.width, sheet.height);
    const tmp = document.createElement('canvas'); tmp.width = S; tmp.height = S; const tx = tmp.getContext('2d', { willReadFrequently: true })!;
    const out: { id: string; dex: string; src: string; d: number; err?: string }[] = [];
    for (let i = 0; i < list.length; i++) {
      const s = list[i], cx = (i % C) * 320, cy = Math.floor(i / C) * 180;
      let d = -1, err: string | undefined;
      try {
        const img = new Image(); img.src = `assets/hd/pokemon/${s.dex}.webp`; await img.decode();
        tx.clearRect(0, 0, S, S); tx.drawImage(img, 0, 0, S, S);
        const ho = hist(tx.getImageData(0, 0, S, S).data, false);
        sx.drawImage(img, cx + 4, cy + 20, 150, 150);
        const m = await spawnModel(s.id);
        tweak?.(m);
        m.root.rotation.y = -0.45; scene.add(m.root);
        m.anim.update(0.4); m.root.updateMatrixWorld(true);
        const bb = new Box3().setFromObject(m.root, true), c = bb.getCenter(new Vector3()), sz = bb.getSize(new Vector3());
        const fit = Math.max(sz.x, sz.y, sz.z) * 1.3, dd = fit / (2 * Math.tan((camera.fov * Math.PI) / 360));
        camera.position.set(c.x, c.y + dd * 0.18, c.z + dd); camera.lookAt(c); camera.updateMatrixWorld();
        // WebGPU builds new pipelines asynchronously, and the canvas only shows a frame once presented: compile, render,
        // wait a frame, render, then read back
        await R.renderer.compileAsync(scene, camera);
        frame.pipeline.render();
        await new Promise((r) => requestAnimationFrame(() => r(0)));
        frame.pipeline.render();
        tx.clearRect(0, 0, S, S); tx.drawImage(canvas, 0, 0, S, S);
        const ours = hist(tx.getImageData(0, 0, S, S).data, true);
        d = dist(ho, ours);
        sx.drawImage(tmp, cx + 158, cy + 20, 150, 150);
        m.root.removeFromParent(); m.anim.dispose();
      } catch (e) { err = String((e as Error).message ?? e); }
      sx.font = '600 13px ui-sans-serif,system-ui'; sx.fillStyle = d > 0.35 || err ? '#c00' : '#123';
      sx.fillText(`#${+s.dex} ${s.id}  ${err ? 'ERROR' : d.toFixed(2)}  ${s.sv ? 'sv' : s.home ? 'home' : s.p3d ? 'p3d' : 'orig'}`, cx + 6, cy + 14);
      out.push({ id: s.id, dex: s.dex, src: s.sv ? 'sv' : s.home ? 'home' : s.p3d ? 'p3d' : 'orig', d: +d.toFixed(3), err });
    }
    const b = await new Promise<Blob>((r) => sheet.toBlob((bl) => r(bl!), 'image/png'));
    await fetch(`/__bake?path=qa/compare/${typeof p === 'number' ? String(p).padStart(3, '0') : p}.png`, { method: 'POST', body: b });
    return out;
  };
  (window as unknown as { comparePage: typeof comparePage }).comparePage = comparePage;
  if (q.get('auto') !== null) {
    const total = Math.ceil(SPECIES.length / PER), a = +q.get('auto')!, e = Math.min(total, +(q.get('end') ?? a + 4));
    for (let p = a; p < e; p++) {
      let res: unknown;
      try { res = await comparePage(p); } catch (err) { res = { error: String(err) }; }
      await fetch(`/__save?name=compare/${String(p).padStart(3, '0')}.json`, { method: 'POST', body: JSON.stringify(res) });
    }
    if (e < total) location.href = `?compare&auto=${e}&end=${e + (e - a)}`;
    else (window as unknown as { compareDone: boolean }).compareDone = true;
  }
} else if (q.get('strip') !== null) {
  // Animation review strips: per species, 7 clips (rows) x 5 moments (columns), game look and hover, a floor slab under
  // every cell. window.stripPage(p, n) builds page p (n species), saves qa/strip/<p>.png and returns what it found.
  scene.background = new Color(0xd5dce3);
  document.getElementById('ui')!.style.display = 'none';
  const { Group, Mesh, BoxGeometry, MeshBasicMaterial } = await import('three/webgpu');
  const { loadSpecies, loadSvIndex } = await import('./engine/models');
  await loadSvIndex();   // which species use the SV / Pokemon-3D-api models
  const ROWS = ['Idle', 'Walk_Loop', 'Run_Loop', 'Attack_Physical', 'Attack_Special', 'Hurt', 'Faint'];
  const LOOP_T = [0, 0.2, 0.4, 0.6, 0.8], SHOT_T = [0.1, 0.3, 0.5, 0.7, 1];
  const CW = 2.2, BW = 5 * CW + 3.2;
  const slab = new BoxGeometry(1.9, 0.03, 0.9), slabMat = new MeshBasicMaterial({ color: 0x7d8a96 });
  let page: InstanceType<typeof Group> | null = null, models: Model[] = [];
  let labels: { text: string; x: number; y: number; size: number; color: string; align: CanvasTextAlign }[] = [];
  const RW = 1700, RH = 1180;
  R.renderer.setPixelRatio(1); R.renderer.setSize(RW, RH, false);
  const stripPage = async (p: number | string, n = 2, ids?: string[]) => {
    if (page) { scene.remove(page); for (const m of models) m.anim.dispose(); }
    page = new Group(); models = []; labels = [];
    scene.add(page);
    const list = ids ? ids.map((id) => SPECIES.find((s) => s.id === id)!).filter(Boolean) : SPECIES.slice(+p * n, +p * n + n), found: unknown[] = [];
    n = list.length;
    const L: { wx: number; wy: number; text: string; size: number; color: string; align: CanvasTextAlign }[] = [];
    for (let si = 0; si < list.length; si++) {
      const s = list[si], bx = si * BW;
      try {
        const asset = await loadSpecies(s.id);
        const rep = asset.gltf.scene.userData.autoRig as Record<string, unknown> | undefined;
        const gen = asset.clips.some((c) => c.userData?.procedural);
        const probe = await spawnModel(s.id);
        probe.root.updateMatrixWorld(true);
        const bb = new Box3().setFromObject(probe.root, true), sz = bb.getSize(new Vector3());
        const k = 1.7 / Math.max(bb.max.y, sz.x, sz.z, 1e-3);
        probe.anim.dispose();
        const src = s.sv ? 'Scarlet/Violet rip, real clips' : s.home && !s.homeRig ? 'Pokemon HOME rip, its own HOME clips' : s.p3d ? (gen ? 'generated clips' : 'real clips') : 'original model, real clips';
        const rig = rep ? ` | fitted rig: ${rep.legs} legs${rep.steppingFeet ? ' (no separate legs: stepping feet)' : ''}${rep.arms ? ', arms' : ''}${rep.wings ? ', wings' : ''}${rep.tail ? ', tail' : ''}${rep.tentacles ? `, ${rep.tentacles} tentacles` : ''}${rep.horizontal ? ', body lies horizontal' : ''}` : '';
        L.push({ wx: bx - 1.6, wy: 2.45, text: `#${+s.dex} ${s.id.toUpperCase()}  [${s.arch ?? '?'}${s.float ? ', floats' : ''}${s.heavy ? ', heavy' : ''}]`, size: 17, color: '#102030', align: 'left' });
        L.push({ wx: bx - 1.6, wy: 2.12, text: `${src}${rig}`, size: 12, color: '#3a4a5a', align: 'left' });
        const missing: string[] = [];
        for (let ri = 0; ri < ROWS.length; ri++) {
          const name = ROWS[ri], y = -ri * CW;
          const has = asset.clips.some((c) => c.name.split('|').pop() === name);
          if (!has) missing.push(name);
          L.push({ wx: bx - 1.25, wy: y + 0.85, text: has ? name.replace('_Loop', '').replace('Attack_', '') : name + ' MISSING', size: 12, color: has ? '#203040' : '#c00', align: 'right' });
          for (let ci = 0; ci < 5; ci++) {
            const x = bx + ci * CW;
            const fl = new Mesh(slab, slabMat); fl.position.set(x, y - 0.015, 0); page.add(fl);
            if (!has) continue;
            const m = await spawnModel(s.id);
            m.anim.stopAll(); m.anim.play(name, 0);
            const a = m.anim.actions.get(name)!, d = a.getClip().duration, loop = !/Attack|Hurt|Faint/.test(name);
            a.time = Math.min(d * 0.999, d * (loop ? LOOP_T : SHOT_T)[ci]);
            m.anim.mixer.update(0);
            m.body.position.y = m.anim.lift() * m.height;
            m.root.scale.setScalar(k); m.root.rotation.y = 1.0; m.root.position.set(x, y, 0);
            page.add(m.root); models.push(m);
          }
        }
        for (let ci = 0; ci < 5; ci++) L.push({ wx: bx + ci * CW, wy: 1.15 - (ROWS.length - 1) * CW - 2.35, text: `${LOOP_T[ci]} | ${SHOT_T[ci]}`, size: 10, color: '#56687a', align: 'center' });
        found.push({ id: s.id, dex: s.dex, arch: s.arch, float: !!s.float, flying: probe.flying, minY: +bb.min.y.toFixed(3), H: probe.height, cx: +(((bb.min.x + bb.max.x) / 2) / probe.height).toFixed(3), cz: +(((bb.min.z + bb.max.z) / 2) / probe.height).toFixed(3), src: s.sv ? 'sv' : s.p3d ? (gen ? 'gen' : 'p3d') : 'orig', rig: rep ?? null, missing });
      } catch (e) {
        L.push({ wx: bx, wy: 0, text: `${s.id}: ${(e as Error).message}`, size: 14, color: '#c00', align: 'left' });
        found.push({ id: s.id, error: String((e as Error).stack ?? e) });
      }
    }
    // frame the page
    const w = n * BW, h = ROWS.length * CW + 1.2, centre = new Vector3(w / 2 - 2.6, -(ROWS.length - 1) * CW / 2 + 0.35, 0);
    camera.fov = 8; camera.aspect = RW / RH;
    const tanH = Math.tan((camera.fov * Math.PI) / 360), dist = Math.max(h / (2 * tanH), w / camera.aspect / (2 * tanH)) * 1.02;
    camera.position.set(centre.x, centre.y + dist * 0.09, dist); camera.far = dist * 4; camera.updateProjectionMatrix();
    controls.target.copy(centre); controls.update(); camera.updateMatrixWorld();
    sun.position.set(centre.x + 8, centre.y + 14, 24); sun.target.position.copy(centre); scene.add(sun.target);
    sun.shadow.camera.left = -w; sun.shadow.camera.right = w; sun.shadow.camera.top = h; sun.shadow.camera.bottom = -h; sun.shadow.camera.far = 200; sun.shadow.camera.updateProjectionMatrix();
    labels = L.map((l) => { const pp = new Vector3(l.wx, l.wy, 0).project(camera); return { text: l.text, x: ((pp.x + 1) / 2) * RW, y: ((1 - pp.y) / 2) * RH, size: l.size, color: l.color, align: l.align }; });
    // let a couple of frames present (a copy straight after the page change can catch the previous page)
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(() => r(0)));
    R.renderer.setPixelRatio(1); R.renderer.setSize(RW, RH, false); camera.aspect = RW / RH; camera.updateProjectionMatrix();   // the window may have resized it
    frame.pipeline.render();
    const o = document.createElement('canvas'); o.width = canvas.width; o.height = canvas.height;
    const x = o.getContext('2d')!; x.drawImage(canvas, 0, 0);
    const kk = o.width / RW; x.textBaseline = 'middle';
    for (const l of labels) { x.font = `600 ${Math.round(l.size * kk)}px ui-sans-serif,system-ui,sans-serif`; x.textAlign = l.align; x.fillStyle = l.color; x.fillText(l.text, l.x * kk, l.y * kk); }
    const b = await new Promise<Blob>((r) => o.toBlob((bl) => r(bl!), 'image/png'));
    await fetch(`/__bake?path=qa/strip/${typeof p === 'number' ? String(p).padStart(3, '0') : p}.png`, { method: 'POST', body: b });
    return found;
  };
  (window as unknown as { stripPage: typeof stripPage }).stripPage = stripPage;
  (window as unknown as { svDone: boolean }).svDone = true;
  // ?strip=0&auto=<first page>&end=<last>: render a batch, save each page's findings as JSON, then reload for the next
  // batch (a reload frees the models)
  if (q.get('auto') !== null) {
    const total = Math.ceil(SPECIES.length / 2), a = +q.get('auto')!, e = Math.min(total, +(q.get('end') ?? a + 20));
    for (let p = a; p < e; p++) {
      let res: unknown;
      try { res = await stripPage(p); } catch (err) { res = { error: String(err) }; }
      await fetch(`/__bake?path=qa/strip/${String(p).padStart(3, '0')}.json`, { method: 'POST', body: JSON.stringify(res) });
    }
    if (e < total && !q.get('once')) location.href = `?strip=0&auto=${e}&end=${e + (e - a)}`;
    else (window as unknown as { stripAllDone: boolean }).stripAllDone = true;
  }
} else if (q.get('avatar') !== null) {
  // the trainer customiser's preview (src/avatar/lab.ts): Let's Go parts on one skeleton, slot pickers, Randomise
  const { avatarLab } = await import('./avatar/lab');
  labTick = await avatarLab({ scene, camera, R, view, controls, canvas, ui: document.getElementById('ui')!, info });
} else if (q.get('megas') === null) {
  { const { loadSvIndex } = await import('./engine/models'); await loadSvIndex(); } // each species' file, as the game picks it at boot
  scene.add(new GridHelper(10, 20, 0x667788, 0x3a4250));
  const spDiv = document.getElementById('sp')!, clipDiv = document.getElementById('clips')!;
  const show = async (id: string) => {
    if (model) model.root.removeFromParent();
    model = await spawnModel(id);
    scene.add(model.root);
    controls.target.set(0, model.height * 0.5, 0);
    camera.position.set(model.height * 1.6, model.height * 0.9, model.height * 2.6);
    clipDiv.innerHTML = '';
    for (const n of model.anim.names) {
      const b = document.createElement('button'); b.textContent = n;
      b.onclick = () => model!.anim.play(n);
      clipDiv.appendChild(b);
    }
    info.textContent = `${id}  h ${model.height}  r ${model.radius.toFixed(2)}  flying ${model.flying}  eyes ${model.eyes.found}  backend ${frame.backend}`;
    history.replaceState(null, '', '?sp=' + id);
  };
  if (q.get('all')) {
    // QA sheet: the whole roster in a row, idle; ?all=back turns them round
    scene.background = new Color(0xc9d3dc);
    const set = +(q.get('set') ?? 0), list = SPECIES.slice(set * 6, set * 6 + 6);
    const models = await Promise.all(list.map((s) => spawnModel(s.id)));
    const turn = { front: 0, back: Math.PI, side: Math.PI / 2, three: 0.7 }[q.get('all')!] ?? 0;
    models.forEach((m, i) => { m.root.position.set(i * 4.4 - 11, 0, 0); m.root.rotation.y = turn; scene.add(m.root); });
    camera.fov = 30; camera.position.set(0, 3.4, 44); camera.updateProjectionMatrix(); controls.target.set(0, 1.4, 0);
    for (const m of models) m.anim.update(0.4);
    (window as unknown as { all: Model[] }).all = models;
    info.textContent = SPECIES.map((s) => s.id).join('  ');
  } else if (q.get('test')) { const { Mesh, SphereGeometry, MeshToonNodeMaterial } = await import('three/webgpu'); const s = new Mesh(new SphereGeometry(0.5, 32, 16), new MeshToonNodeMaterial({ color: 0x44aaff })); s.position.set(-1.5, 0.5, 0); scene.add(s); }
  for (const s of SPECIES) { const b = document.createElement('button'); b.textContent = s.id; b.onclick = () => show(s.id); spDiv.appendChild(b); }
  if (!q.get('all')) await show(q.get('sp') || 'charizard');
}

// ---- Mega animation check: ?megas=charizardmegax,mewtwomegax&clip=Walk_Loop&t=0.4
// Each Mega beside its base form (base left, Mega right), both playing the same clip at the same moment: a Mega's borrowed
// clips are its base's, retargeted (engine/anim/borrow.ts), so the two should move alike. window.qa:
//   qa.set(clip, t?)  play `clip` on every model (t: freeze there, seconds; omitted: animate)
//   qa.view('front' | 'side' | 'back' | 'three' | 'top', pair?)  frame every pair, or one
//   qa.clips()        per pair: base clips, Mega clips, which of the Mega's are borrowed
const megaRows: { id: string; base: Model; mega: Model }[] = [];
let megaFrozen = false;
if (q.get('megas') !== null) {
  scene.background = new Color(0xc9d3dc);
  scene.add(new GridHelper(80, 80, 0x8899aa, 0xaab4c0));
  const { megaBaseOf, loadSvIndex } = await import('./engine/models');
  await loadSvIndex(); // which file each species loads (SV / HOME / Pokemon-3D-api), as the game decides at boot
  let x = 0;
  for (const id of (q.get('megas') || '').split(',').filter(Boolean)) {
    const b = megaBaseOf(id);
    if (!b) { console.warn('not a Mega', id); continue; }
    const [base, mega] = await Promise.all([spawnModel(b), spawnModel(id)]);
    base.root.position.set(x + base.radius, 0, 0);
    mega.root.position.set(x + base.radius * 2 + 0.6 + mega.radius, 0, 0);
    x += base.radius * 2 + mega.radius * 2 + 2.2;
    scene.add(base.root, mega.root);
    megaRows.push({ id, base, mega });
  }
  const all = () => megaRows.flatMap((r) => [r.base, r.mega]);
  const qa = {
    rows: megaRows,
    set(clip: string, t?: number) {
      const miss: string[] = [];
      for (const m of all()) {
        const a = m.anim.actions.get(clip);
        if (!a) { miss.push(m.sp.id); continue; }
        m.anim.mixer.stopAllAction(); a.reset().play(); a.setEffectiveWeight(1); a.time = t ?? 0; m.anim.mixer.update(0);
      }
      megaFrozen = t !== undefined;
      return miss.length ? `no ${clip}: ${miss.join(', ')}` : 'ok';
    },
    view(kind = 'three', pair?: number) {
      const list = pair === undefined ? all() : [megaRows[pair].base, megaRows[pair].mega];
      // visible meshes only, skinned bounds (hidden alternates and effect meshes sit far off)
      const box = new Box3(), mb = new Box3();
      for (const m of list) m.root.traverse((o) => { if ((o as { isMesh?: boolean }).isMesh && o.visible) { let v = true; for (let p = o.parent; p; p = p.parent) v &&= p.visible; if (v) box.union(mb.setFromObject(o, true)); } });
      const c = box.getCenter(new Vector3()), s = box.getSize(new Vector3()), d = Math.max(s.x * 0.95, s.y * 1.6) / (2 * Math.tan((camera.fov * Math.PI) / 360)) + s.z;
      const dir = { front: [0, 0.15, 1], back: [0, 0.15, -1], side: [1, 0.1, 0], three: [0.55, 0.25, 0.8], top: [0, 1, 0.25] }[kind] ?? [0, 0.15, 1];
      controls.target.copy(c);
      camera.position.copy(c).add(new Vector3(dir[0], dir[1], dir[2]).normalize().multiplyScalar(d));
      camera.updateProjectionMatrix();
      return 'ok';
    },
    clips: () => megaRows.map((r) => ({ id: r.id, base: r.base.anim.names, mega: r.mega.anim.names, borrowed: r.mega.anim.names.filter((n) => r.mega.anim.actions.get(n)?.getClip().userData.borrowed) })),
  };
  (window as unknown as { qa: typeof qa }).qa = qa;
  qa.set(q.get('clip') || 'Idle', q.get('t') !== null ? +q.get('t')! : undefined);
  qa.view(q.get('view') || 'front');
  info.textContent = megaRows.map((r) => `${r.base.sp.id} | ${r.id}`).join('   ');
}

frame.renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (model) { model.anim.update(dt); model.eyes.update(dt); }
  labTick?.(dt);
  if (!megaFrozen) for (const r of megaRows) for (const m of [r.base, r.mega]) { m.anim.mixer.update(dt); m.eyes.update(dt); }
  controls.update();
  frame.pipeline.render();
});
(window as unknown as { lab: unknown }).lab = { scene, camera, get model() { return model; } };
