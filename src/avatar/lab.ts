import { AmbientLight, CircleGeometry, Color, DirectionalLight, HemisphereLight, Mesh, ShadowNodeMaterial, Vector3, type AnimationClip, type Light, type PerspectiveCamera, type Scene } from 'three/webgpu';
import { color, mix, screenUV } from 'three/tsl';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Renderer, View } from '../engine/renderer';
import { AvatarBody } from './assemble';
import { avatarGPU, loadAvatarClips, loadAvatarIndex, partById, thumbURL } from './index';
import { NATURAL_HAIR, lookKey, lookParts, playerKit, randomLook, resolveLook, tryPick } from './look';
import { POSE_NAMES, TEST_POSES, type TestPose } from './pose';
import { check } from './qa';
import type { DyeKey, Look, PartDef, Slot } from './types';

/* lab.html?avatar: the customiser's preview, laid out as the creator screen will be (architecture.md §13.1, design
   frame 1536x864): the trainer on a pastel stage at the left, and on the Z-A list ground at the right the slot chips, a
   strip naming the focused item, the item grid (thumbnails and names), the three dye rows and the actions. It is drawn
   on a 2D canvas over the 3D view, as the game draws its UI, so captures carry it.
   Mouse (hover focuses, click wears, wheel scrolls the grid), keyboard (arrows move, Enter wears, Q / E or Z / C slot,
   R randomise, Ctrl+Z undo, P pose, T turntable, 1 2 3 front / side / back) and pad (d-pad, A wear, LB / RB slot,
   Y randomise, X undo) reach everything. Works with the pane hidden: captures render by hand and save through the dev
   server's /__save (window.avatarLab). */

export interface LabCtx { scene: Scene; camera: PerspectiveCamera; R: Renderer; view: View; controls: OrbitControls; canvas: HTMLCanvasElement; ui: HTMLElement; info: HTMLElement }

const PAST_T = '#c4ecfd', PAST_B = '#f4c4dc';
// Z-A tokens (docs/ui/VISUAL-PLAN.md §1.2): ground, ink, chips, the lime cursor, mint for "worn"
const Z = { ink: '#062039', inkL: '#2e2d32', inkT: '#0b6f86', chip: '#1c2a44', lime: '#b5d647', mint: '#7fe3c6', row: 'rgba(255,255,255,0.10)', rowHov: 'rgba(255,255,255,0.18)', dis: 'rgba(255,255,255,0.05)', val: '#bfefff' };
type Frame = 'full' | 'head' | 'eyes' | 'upper' | 'lower' | 'feet' | 'bag' | 'torso' | 'legs';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TURN = { front: 0, side: 90, back: 180 } as const;
const SLOT_GLYPH: Record<Slot, string> = { body: '◉', face: '☺', hair: '✂', hat: '⌒', top: '▲', bottom: '▼', shoes: '◣', bag: '▣' };
const DYES: { key: DyeKey; label: string; pal: 'skin' | 'hair' | 'iris' }[] = [{ key: 'skin', label: 'Skin', pal: 'skin' }, { key: 'hairColour', label: 'Hair', pal: 'hair' }, { key: 'iris', label: 'Eyes', pal: 'iris' }];

export async function avatarLab(c: LabCtx): Promise<(dt: number) => void> {
  const { scene, camera, R, view, controls, canvas } = c;
  // fonts: the game's stopgap faces (VISUAL-PLAN §1.3): display (800), labels (700), sentences (500)
  const st = document.createElement('style');
  const F = `${import.meta.env.BASE_URL}assets/ui/fonts/`;
  st.textContent = `@font-face{font-family:LabDisp;src:url(${F}mplus-800.woff2) format('woff2')}@font-face{font-family:LabBody;src:url(${F}mplus-700.woff2) format('woff2')}@font-face{font-family:LabBodyR;src:url(${F}mplus-500.woff2) format('woff2')}`;
  document.head.append(st);
  await Promise.all(['LabDisp', 'LabBody', 'LabBodyR'].map((f) => document.fonts.load(`20px ${f}`).catch(() => null)));
  // the stage: Z-A portrait pastel behind, a shadow on the floor, studio light from the front left
  for (const o of scene.children.slice()) if ((o as Light).isLight) scene.remove(o);
  scene.background = null;
  scene.backgroundNode = mix(color(PAST_T), color(PAST_B), screenUV.y);
  const hemi = new HemisphereLight(0xa3b9f5, 0xdcb898, 1.7);
  const sun = new DirectionalLight(0xfff0d8, 2.4);
  sun.position.set(-2.2, 4.6, 3.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -1, near: 0.5, far: 14 });
  sun.shadow.bias = -0.0004;
  scene.add(hemi, sun, sun.target);
  const floor = new Mesh(new CircleGeometry(6, 64), new ShadowNodeMaterial({ color: new Color(0x5a4a78), opacity: 0.32 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor);
  camera.fov = 30; camera.near = 0.05; camera.far = 60; camera.updateProjectionMatrix();
  controls.enabled = false;

  // textures go to the GPU as soon as they load, not on the frame that first draws them
  avatarGPU.upload = (t) => R.renderer.initTexture(t);
  const ix = await loadAvatarIndex().catch((e) => { c.info.textContent = `No parts yet (${(e as Error).message}): run node tools/build-avatar.mjs`; throw e; });
  const av = await AvatarBody.create();
  scene.add(av.root);
  let extra: AvatarBody[] = [];   // the copies of a side-by-side capture
  let turning = false, yaw = 0, message = '', progress = '';

  // ---- the overlay (2D, design frame 1536x864 letterboxed: u = min(W / 1536, H / 864))
  c.ui.style.display = 'none';
  const ov = document.createElement('canvas');
  ov.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:auto';
  document.body.append(ov);
  const g = ov.getContext('2d')!;
  let showUI = true;
  const frame = () => { const W = innerWidth, H = innerHeight, u = Math.min(W / 1536, H / 864); return { W, H, u, x0: (W - 1536 * u) / 2, y0: (H - 864 * u) / 2 }; };

  // ---- framing: the trainer centred on the stage (x 96-856, y 120-720 of the frame), or full frame for captures
  const H0 = av.height;
  const FRAMES: Record<Frame, { y: number; span: number; up: number }> = {
    full: { y: H0 * 0.5, span: H0 * 1.16, up: 0.05 }, head: { y: 1.13, span: 0.5, up: 0.02 }, eyes: { y: 1.11, span: 0.2, up: 0.0 },
    upper: { y: 0.84, span: 0.66, up: 0.04 }, lower: { y: 0.36, span: 0.66, up: 0.06 }, torso: { y: 0.77, span: 0.5, up: 0.04 }, legs: { y: 0.41, span: 0.5, up: 0.05 }, feet: { y: 0.08, span: 0.3, up: 0.12 }, bag: { y: 0.8, span: 0.62, up: 0.04 },
  };
  let framing: { mode: Frame; x: number; wide: number; lift: number; stage: boolean } = { mode: 'full', x: 0, wide: 1, lift: 0, stage: true };
  /** frame a slot's focus; on the stage the picture shifts so the trainer stands in the stage's middle */
  const place = (mode: Frame = framing.mode, x = framing.x, wide = framing.wide, lift = framing.lift, stage = framing.stage) => {
    framing = { mode, x, wide, lift, stage };
    const f = FRAMES[mode], { W, H, u, x0, y0 } = frame();
    // on the stage the subject fills 560u of the stage's 600 (clear of the pose control); full frame, the window
    const fill = stage ? (560 * u) / H : 1, span = (f.span * wide) / fill, d = span / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const y = f.y - span * lift;
    camera.position.set(x, y + f.up * d, d);
    controls.target.set(x, y, 0);
    camera.lookAt(controls.target);
    if (stage) {
      // move the picture: the camera looks at (476, 388) of the frame, the stage's middle above the pose control
      const cx = x0 + 476 * u, cy = y0 + 388 * u;
      camera.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H);
    } else camera.clearViewOffset();
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  };
  place('full');
  addEventListener('resize', () => place());

  // ---- state: the slot shown, the focused tile, the grid's scroll, the colour rows, undo
  const by = (slot: Slot) => ix.parts.filter((p) => p.slot === slot);
  const SLOTS = ix.slots.map((s) => s.id);
  let slotI = SLOTS.indexOf('top'), focus = 0, scroll = 0, zone: 'grid' | 'dye' | 'act' = 'grid', dyeRow = 0, dyeCol = 0, actI = 0;
  const undo: Look[] = [];
  const COLS = 7, ROWS = 3;
  const tilesOf = (slot: Slot): (PartDef | null)[] => {
    const list: (PartDef | null)[] = by(slot);
    const s = ix.slots.find((x) => x.id === slot)!;
    if (!s.required || (slot === 'bottom' && partById(av.look.top)?.dress)) list.unshift(null);
    return list;
  };
  const wornId = (slot: Slot) => (slot === 'body' ? `body.${av.look.body}` : av.look[slot as Exclude<Slot, 'body'>]);
  const thumbs = new Map<string, HTMLImageElement | null>(), thumbWait = new Set<Promise<void>>();
  const thumb = (id: string) => {
    if (!thumbs.has(id)) {
      const im = new Image(); thumbs.set(id, null);
      const p = new Promise<void>((done) => { im.onload = () => { thumbs.set(id, im); done(); }; im.onerror = () => { thumbs.set(id, null); done(); }; });
      thumbWait.add(p); void p.then(() => thumbWait.delete(p));
      im.src = `${thumbURL(id)}?v=${thumbStamp}`;
    }
    return thumbs.get(id) ?? null;
  };
  let thumbStamp = Date.now();

  const name = (id: string | null) => (id ? partById(id)?.name ?? id : 'None');
  const focusedPart = () => { const t = tilesOf(SLOTS[slotI]); return t[Math.min(focus, t.length - 1)] ?? null; };
  const SOURCE = (p: PartDef | null) => (p ? p.src.replace("Let's Go: ", "LET'S GO · ").toUpperCase() : '');
  const descOf = (p: PartDef | null, slot: Slot) => {
    if (!p) return slot === 'bottom' ? 'Nothing under the dress.' : `No ${slot === 'hat' ? 'hat' : 'bag'}.`;
    if (p.slot === 'body') return `${p.name}. The full base body: ${p.body === 'm' ? "Chase's" : "Elaine's"} arms and legs on the Swimmer's frame.`;
    const who = p.src.replace("Let's Go: ", '');
    return `${p.name}. From ${who}'s wardrobe in Let's Go.`;
  };

  // ---- actions
  const remember = () => { undo.push({ ...av.look }); if (undo.length > 20) undo.shift(); };
  const apply = async (L: Look, prefer?: Slot, keepMsg = false) => {
    if (!keepMsg) message = '';
    await av.setLook(L, prefer); for (const e of extra) await e.setLook(av.look);
    return av.look;
  };
  const wear = async (slot: Slot, id: string | null) => {
    const r = tryPick(av.look, ix, slot, id);
    const label = slot === 'body' ? name(id) : name(id);
    if (!r.ok) { message = `Can't wear ${label}: ${r.why}.`; return av.look; }
    if (lookKey(r.look) === lookKey(av.look)) return av.look;
    remember();
    const also = r.changed.map((s) => `${ix.slots.find((x) => x.id === s)?.name ?? s}: ${name(r.look[s as Exclude<Slot, 'body'>])}`);
    message = [also.length ? `Also changed: ${also.join(' · ')}` : '', ...r.notes].filter(Boolean).join('  ');
    return apply(r.look, slot, true);
  };
  const setDye = async (key: DyeKey, hex: string) => { if (av.look[key] === hex) return; remember(); await apply({ ...av.look, [key]: hex }); };
  const randomise = async (seed?: number) => { remember(); await apply(randomLook(ix, seed)); message = 'Randomised.'; };
  const doUndo = async () => { const L = undo.pop(); if (!L) { message = 'Nothing to undo.'; return; } await apply(L); message = 'Undone.'; };
  let poseI = 0;
  const POSES: TestPose[] = ['relaxed', ...TEST_POSES];
  const setPose = (p: TestPose) => { poseI = Math.max(0, POSES.indexOf(p)); for (const a of all()) a.setPose(p); };
  const ACTIONS = [
    { label: 'Randomise', key: 'R', run: () => randomise() },
    { label: 'Undo', key: 'Ctrl Z', run: () => doUndo() },
    { label: 'Default', key: '', run: async () => { remember(); await apply(ix.defaultLook); } },
  ];
  const colourInput = document.createElement('input');
  colourInput.type = 'color'; colourInput.style.cssText = 'position:fixed;left:-100px;top:0;opacity:0';
  document.body.append(colourInput);
  let pickingDye: DyeKey = 'skin';
  colourInput.oninput = () => void setDye(pickingDye, colourInput.value);

  // ---- drawing
  type Hit = { x: number; y: number; w: number; h: number; hover?: () => void; click?: () => void };
  let hits: Hit[] = [];
  const rrPath = (x: number, y: number, w: number, h: number, r: number) => { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const rr = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); rrPath(x, y, w, h, r); };
  const draw = () => {
    const dpr = Math.min(2, devicePixelRatio), { W, H, u, x0, y0 } = frame();
    if (ov.width !== Math.round(W * dpr) || ov.height !== Math.round(H * dpr)) { ov.width = Math.round(W * dpr); ov.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    hits = [];
    if (!showUI) return;
    const X = (v: number) => x0 + v * u, Y = (v: number) => y0 + v * u, S = (v: number) => v * u;
    const font = (f: 'LabDisp' | 'LabBody' | 'LabBodyR', px: number) => `${S(px)}px ${f}, 'Segoe UI', sans-serif`;
    // the Z-A list ground everywhere but the stage (a pastel hole the 3D shows through)
    g.save();
    g.beginPath(); g.rect(0, 0, W, H); rrPath(X(96), Y(120), S(760), S(600), S(14)); g.clip('evenodd');
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#1b78a8'); bg.addColorStop(0.55, '#1590ad'); bg.addColorStop(1, '#1aa7b0');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(W * 0.62, H * 0.4, 0, W * 0.62, H * 0.4, W * 0.55); glow.addColorStop(0, 'rgba(170,235,245,0.28)'); glow.addColorStop(1, 'rgba(170,235,245,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    g.restore();
    // header
    g.fillStyle = '#fff'; g.textBaseline = 'middle';
    g.font = font('LabDisp', 30); g.letterSpacing = `${S(3.6)}px`; g.fillText('TRAINER CREATOR', X(96), Y(64)); g.letterSpacing = '0px';
    g.font = font('LabBodyR', 17); g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillText("Let's Go parts · free mixing", X(96), Y(96));
    // stage: name block and the pose control
    g.font = font('LabBody', 40); g.fillStyle = Z.ink; g.fillText('Player', X(124), Y(170));
    g.font = font('LabBodyR', 18); g.fillStyle = 'rgba(6,32,57,0.6)'; g.fillText('Custom trainer', X(126), Y(206));
    {
      const label = POSE_NAMES[POSES[poseI]], w = 300, x = 476 - w / 2;
      g.fillStyle = 'rgba(255,255,255,0.55)'; rr(X(x), Y(659), S(w), S(50), S(8)); g.fill();
      g.fillStyle = Z.ink; g.font = font('LabBody', 20); g.textAlign = 'center'; g.fillText(label, X(476), Y(684));
      g.font = font('LabDisp', 22); g.fillText('‹', X(x + 24), Y(683)); g.fillText('›', X(x + w - 24), Y(683)); g.textAlign = 'left';
      hits.push({ x: X(x), y: Y(659), w: S(60), h: S(50), click: () => setPose(POSES[(poseI + POSES.length - 1) % POSES.length]) });
      hits.push({ x: X(x + w - 60), y: Y(659), w: S(60), h: S(50), click: () => setPose(POSES[(poseI + 1) % POSES.length]) });
    }
    // slot chips (y 120-156)
    {
      g.font = font('LabBody', 16);
      let x = 888;
      SLOTS.forEach((s, i) => {
        const label = ix.slots[i].name, w = g.measureText(label).width / u + 28, on = i === slotI;
        g.fillStyle = on ? Z.mint : Z.row; rr(X(x), Y(124), S(w), S(28), S(14)); g.fill();
        g.fillStyle = on ? Z.ink : '#fff'; g.fillText(label, X(x + 14), Y(138.5));
        hits.push({ x: X(x), y: Y(124), w: S(w), h: S(28), click: () => { slotI = i; focus = Math.max(0, tilesOf(s).findIndex((p) => (p?.id ?? null) === wornId(s))); scroll = 0; zone = 'grid'; } });
        x += w + 6;
      });
    }
    // detail strip (168-224): the focused item's name and where it's from
    const slot = SLOTS[slotI], tiles = tilesOf(slot), fp = focusedPart();
    {
      g.fillStyle = '#fefefe'; rr(X(888), Y(168), S(552), S(56), S(10)); g.fill();
      g.fillStyle = Z.inkL; g.font = font('LabBody', 24); g.fillText(SLOT_GLYPH[slot], X(906), Y(197));
      g.font = font('LabBody', 26); g.fillText(fp ? fp.name : name(null), X(940), Y(197), S(330));
      const src = SOURCE(fp);
      if (src) { g.font = font('LabDisp', 12); g.letterSpacing = `${S(1)}px`; const w = g.measureText(src).width / u + 20; g.fillStyle = Z.chip; rr(X(1424 - w), Y(184), S(w), S(24), S(5)); g.fill(); g.fillStyle = '#fff'; g.fillText(src, X(1424 - w + 10), Y(196.5)); g.letterSpacing = '0px'; }
    }
    // item grid (236-530): 7 tiles a row, 72u tiles at pitch 80, a name under each
    {
      const rowsTotal = Math.ceil(tiles.length / COLS);
      scroll = Math.max(0, Math.min(scroll, rowsTotal - ROWS));
      const pitchY = 98;
      for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) {
        const i = (scroll + r) * COLS + k; if (i >= tiles.length) continue;
        const p = tiles[i], x = 888 + k * 80, y = 236 + r * pitchY, worn = (p?.id ?? null) === wornId(slot), foc = zone === 'grid' && i === focus;
        const ok = !p || worn ? true : tryPick(av.look, ix, slot, p.id).ok;
        g.fillStyle = worn ? '#fefefe' : foc ? Z.rowHov : ok ? Z.row : Z.dis; rr(X(x), Y(y), S(72), S(72), S(8)); g.fill();
        const im = p ? thumb(p.id) : null;
        if (im) { g.save(); rr(X(x + 4), Y(y + 4), S(64), S(64), S(6)); g.clip(); g.globalAlpha = ok ? 1 : 0.35; g.drawImage(im, X(x + 4), Y(y + 4), S(64), S(64)); g.restore(); }
        else { g.fillStyle = worn ? Z.inkL : 'rgba(255,255,255,0.7)'; g.font = font('LabBody', p ? 26 : 30); g.textAlign = 'center'; g.fillText(p ? SLOT_GLYPH[slot] : '⦸', X(x + 36), Y(y + 37)); g.textAlign = 'left'; }
        if (worn) { g.fillStyle = Z.mint; g.beginPath(); g.arc(X(x + 62), Y(y + 10), S(9), 0, Math.PI * 2); g.fill(); g.fillStyle = Z.ink; g.font = font('LabBody', 12); g.textAlign = 'center'; g.fillText('✓', X(x + 62), Y(y + 10.5)); g.textAlign = 'left'; }
        if (foc) { g.strokeStyle = Z.lime; g.lineWidth = S(3); rr(X(x - 2), Y(y - 2), S(76), S(76), S(10)); g.stroke(); g.fillStyle = Z.lime; g.beginPath(); g.moveTo(X(x + 28), Y(y - 12)); g.lineTo(X(x + 44), Y(y - 12)); g.lineTo(X(x + 36), Y(y - 4)); g.fill(); }
        // the name under the tile, two short lines at most
        g.fillStyle = ok ? '#fff' : 'rgba(255,255,255,0.4)'; g.font = font('LabBodyR', 11); g.textAlign = 'center';
        const words = (p ? p.name : 'None').split(' '), lines: string[] = [];
        for (const wd of words) { const l = lines.length ? `${lines[lines.length - 1]} ${wd}` : wd; if (lines.length && g.measureText(l).width / u <= 76) lines[lines.length - 1] = l; else lines.push(wd); }
        if (lines.length > 2) { lines.length = 2; lines[1] = `${lines[1].replace(/\s*\S*$/, '')}…`; }
        lines.forEach((l, j) => g.fillText(l, X(x + 36), Y(y + 82 + j * 12), S(80)));
        g.textAlign = 'left';
        hits.push({ x: X(x), y: Y(y), w: S(72), h: S(94), hover: () => { zone = 'grid'; focus = i; }, click: () => { focus = i; void wear(slot, p?.id ?? null); } });
      }
      // scroll cues
      if (rowsTotal > ROWS) {
        g.fillStyle = 'rgba(255,255,255,0.18)'; rr(X(1446), Y(236), S(4), S(ROWS * pitchY - 26), S(2)); g.fill();
        const h = ((ROWS * pitchY - 26) * ROWS) / rowsTotal, y = 236 + ((ROWS * pitchY - 26 - h) * scroll) / Math.max(1, rowsTotal - ROWS);
        g.fillStyle = Z.val; rr(X(1446), Y(y), S(4), S(h), S(2)); g.fill();
      }
      hits.push({ x: X(888), y: Y(236), w: S(560), h: S(ROWS * pitchY), click: undefined });
    }
    // colour rows (536-636): the look's three dye colours
    DYES.forEach((dy, r) => {
      const y = 540 + r * 34, pal = ix.palettes[dy.pal], cur = av.look[dy.key];
      g.fillStyle = zone === 'dye' && dyeRow === r ? Z.rowHov : Z.row; rr(X(888), Y(y), S(552), S(30), S(8)); g.fill();
      g.fillStyle = '#fff'; g.font = font('LabBody', 15); g.fillText(dy.label, X(902), Y(y + 15.5));
      // every swatch of the palette in the row (20 hair colours: the pitch narrows to fit), then the custom colour
      const n = pal.length, x1 = 958, pitch = Math.min(25, (1434 - x1) / (n + 1)), rad = Math.min(10, pitch * 0.42);
      for (let k = 0; k <= n; k++) {
        const cx = X(x1 + k * pitch + 11), cy = Y(y + 15), on = k < n && pal[k].toLowerCase() === cur.toLowerCase(), foc = zone === 'dye' && dyeRow === r && dyeCol === k;
        g.beginPath(); g.arc(cx, cy, S(rad), 0, Math.PI * 2);
        if (k < n) { g.fillStyle = pal[k]; g.fill(); } else { g.fillStyle = !pal.some((p) => p.toLowerCase() === cur.toLowerCase()) ? cur : 'rgba(255,255,255,0.2)'; g.fill(); g.fillStyle = '#fff'; g.font = font('LabBody', 14); g.textAlign = 'center'; g.fillText('+', cx, cy + S(1)); g.textAlign = 'left'; }
        if (on) { g.strokeStyle = '#fff'; g.lineWidth = S(2.5); g.beginPath(); g.arc(cx, cy, S(12), 0, Math.PI * 2); g.stroke(); }
        if (foc) { g.strokeStyle = Z.lime; g.lineWidth = S(3); g.beginPath(); g.arc(cx, cy, S(14), 0, Math.PI * 2); g.stroke(); }
        hits.push({ x: cx - S(12), y: cy - S(12), w: S(24), h: S(24), hover: () => { zone = 'dye'; dyeRow = r; dyeCol = k; }, click: () => { if (k < n) void setDye(dy.key, pal[k]); else { pickingDye = dy.key; colourInput.value = cur; colourInput.click(); } } });
      }
    });
    // actions (652-720): one primary-style bar per action
    ACTIONS.forEach((a, i) => {
      const w = 176, x = 888 + i * 188, foc = zone === 'act' && actI === i;
      g.fillStyle = i === 0 ? '#1fd9ff' : '#fefefe'; rr(X(x), Y(652), S(w), S(56), S(10)); g.fill();
      if (foc) { g.strokeStyle = Z.lime; g.lineWidth = S(3); rr(X(x - 3), Y(649), S(w + 6), S(62), S(12)); g.stroke(); }
      g.fillStyle = Z.ink; g.font = font('LabDisp', 17); g.letterSpacing = `${S(1.2)}px`; g.textAlign = 'center'; g.fillText(a.label.toUpperCase(), X(x + w / 2), Y(674)); g.letterSpacing = '0px';
      g.font = font('LabBodyR', 12); g.fillStyle = 'rgba(6,32,57,0.6)'; g.fillText(a.key ? `[${a.key}]` : ' ', X(x + w / 2), Y(694)); g.textAlign = 'left';
      hits.push({ x: X(x), y: Y(652), w: S(w), h: S(56), hover: () => { zone = 'act'; actI = i; }, click: () => void a.run() });
    });
    // description (y 754) with hairlines, prompts (y 830)
    {
      const text = message || descOf(fp, slot);
      g.font = font('LabBodyR', 22); g.textAlign = 'center'; const w = g.measureText(text).width / u;
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = S(1);
      g.beginPath(); g.moveTo(X(96), Y(754)); g.lineTo(X(Math.max(96, 768 - w / 2 - 17)), Y(754)); g.moveTo(X(Math.min(1440, 768 + w / 2 + 17)), Y(754)); g.lineTo(X(1440), Y(754)); g.stroke();
      g.fillStyle = '#fff'; g.fillText(text, X(768), Y(755), S(1300)); g.textAlign = 'left';
      const pr = [['Enter', 'Wear'], ['Q', 'E', 'Slot'], ['R', 'Randomise'], ['Ctrl', 'Z', 'Undo'], ['P', 'Pose']];
      let x = 1440; g.font = font('LabBody', 18);
      for (const p of [...pr].reverse()) {
        const verb = p[p.length - 1], keys = p.slice(0, -1);
        const vw = g.measureText(verb).width / u; x -= vw; g.fillStyle = '#fff'; g.fillText(verb, X(x), Y(830)); x -= 8;
        for (const k of [...keys].reverse()) { g.font = font('LabBody', 13); const kw = Math.max(26, g.measureText(k).width / u + 12); x -= kw; g.fillStyle = 'rgba(255,255,255,0.9)'; rr(X(x), Y(818), S(kw), S(24), S(5)); g.fill(); g.fillStyle = Z.ink; g.textAlign = 'center'; g.fillText(k, X(x + kw / 2), Y(830.5)); g.textAlign = 'left'; x -= 4; g.font = font('LabBody', 18); }
        x -= 22;
      }
      g.font = font('LabBodyR', 13); g.fillStyle = 'rgba(255,255,255,0.55)';
      g.fillText(`${av.tris} tris · ${av.prims} draws · ${av.materials} materials${progress ? ` · ${progress}` : ''}`, X(96), Y(830));
    }
  };

  // ---- input
  const tilesNow = () => tilesOf(SLOTS[slotI]);
  const moveFocus = (dx: number, dy: number) => {
    if (zone === 'grid') {
      const n = tilesNow().length, col = focus % COLS;
      if (dy > 0 && focus + COLS >= n) { zone = 'dye'; dyeRow = 0; dyeCol = Math.min(col * 2, ix.palettes[DYES[0].pal].length); return; }
      if (dx) focus = Math.max(0, Math.min(n - 1, focus + dx));
      if (dy) focus = Math.max(0, Math.min(n - 1, focus + dy * COLS));
      const row = Math.floor(focus / COLS); if (row < scroll) scroll = row; if (row >= scroll + ROWS) scroll = row - ROWS + 1;
    } else if (zone === 'dye') {
      if (dy < 0 && dyeRow === 0) { zone = 'grid'; return; }
      if (dy > 0 && dyeRow === DYES.length - 1) { zone = 'act'; actI = 0; return; }
      dyeRow = Math.max(0, Math.min(DYES.length - 1, dyeRow + dy));
      dyeCol = Math.max(0, Math.min(ix.palettes[DYES[dyeRow].pal].length, dyeCol + dx));
    } else {
      if (dy < 0) { zone = 'dye'; dyeRow = DYES.length - 1; return; }
      actI = Math.max(0, Math.min(ACTIONS.length - 1, actI + dx));
    }
  };
  const activate = () => {
    if (zone === 'grid') { const p = tilesNow()[focus]; void wear(SLOTS[slotI], p?.id ?? null); }
    else if (zone === 'dye') { const dy = DYES[dyeRow], pal = ix.palettes[dy.pal]; if (dyeCol < pal.length) void setDye(dy.key, pal[dyeCol]); else { pickingDye = dy.key; colourInput.value = av.look[dy.key]; colourInput.click(); } }
    else void ACTIONS[actI].run();
  };
  const slotStep = (k: number) => { slotI = (slotI + k + SLOTS.length) % SLOTS.length; const s = SLOTS[slotI]; focus = Math.max(0, tilesOf(s).findIndex((p) => (p?.id ?? null) === wornId(s))); scroll = Math.max(0, Math.floor(focus / COLS) - 1); zone = 'grid'; };
  addEventListener('keydown', (e) => {
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) { e.preventDefault(); void doUndo(); return; }
    const map: Record<string, () => void> = {
      ArrowLeft: () => moveFocus(-1, 0), ArrowRight: () => moveFocus(1, 0), ArrowUp: () => moveFocus(0, -1), ArrowDown: () => moveFocus(0, 1),
      Enter: activate, ' ': activate, q: () => slotStep(-1), e: () => slotStep(1), z: () => slotStep(-1), c: () => slotStep(1),
      r: () => void randomise(), p: () => setPose(POSES[(poseI + 1) % POSES.length]), t: () => { turning = !turning; }, '1': () => turnTo(TURN.front), '2': () => turnTo(TURN.side), '3': () => turnTo(TURN.back),
    };
    const f = map[k.length === 1 ? k.toLowerCase() : k];
    if (f) { e.preventDefault(); f(); }
  });
  const at = (e: MouseEvent) => hits.slice().reverse().find((h) => e.clientX >= h.x && e.clientX <= h.x + h.w && e.clientY >= h.y && e.clientY <= h.y + h.h);
  ov.addEventListener('mousemove', (e) => at(e)?.hover?.());
  ov.addEventListener('click', (e) => at(e)?.click?.());
  ov.addEventListener('wheel', (e) => { const { u, x0 } = frame(); if (e.clientX > x0 + 888 * u) { scroll += Math.sign(e.deltaY); e.preventDefault(); } }, { passive: false });
  // drag on the stage turns the trainer
  let drag: number | null = null;
  ov.addEventListener('pointerdown', (e) => { const { u, x0, y0 } = frame(); if (e.clientX < x0 + 856 * u && e.clientY > y0 + 120 * u && e.clientY < y0 + 650 * u) drag = e.clientX; });
  addEventListener('pointermove', (e) => { if (drag === null) return; yaw += (e.clientX - drag) * 0.01; drag = e.clientX; av.root.rotation.y = yaw; turning = false; });
  addEventListener('pointerup', () => { drag = null; });
  const padWas: boolean[] = [];
  const PAD: [number, () => void][] = [[12, () => moveFocus(0, -1)], [13, () => moveFocus(0, 1)], [14, () => moveFocus(-1, 0)], [15, () => moveFocus(1, 0)], [0, activate], [4, () => slotStep(-1)], [5, () => slotStep(1)], [3, () => void randomise()], [2, () => void doUndo()], [9, () => setPose(POSES[(poseI + 1) % POSES.length])]];
  const pollPad = () => {
    const p = [...(navigator.getGamepads?.() ?? [])].find((x) => x?.connected);
    if (!p) return;
    for (const [b, f] of PAD) { const on = !!p.buttons[b]?.pressed; if (on && !padWas[b]) f(); padWas[b] = on; }
  };
  const turnTo = (deg: number) => { turning = false; yaw = (deg * Math.PI) / 180; av.root.rotation.y = yaw; };

  // ---- frames by hand (the pane may be hidden: no requestAnimationFrame)
  const nodeFrame = (R.renderer as unknown as { _nodes: { nodeFrame: { update(): void } } })._nodes.nodeFrame;
  const all = () => [av, ...extra];
  const tick = (dt: number) => {
    pollPad();
    if (turning) { yaw = (yaw + dt * 0.6) % (Math.PI * 2); av.root.rotation.y = yaw; }
    for (const a of all()) a.update(dt);
    draw();
  };
  const render = () => { nodeFrame.update(); view.render(); };

  // ---- captures: 1536 x 864; labels drawn in 2D on top (Z-A ink on a white strip)
  let dir = 'cu1';
  const saveCanvas = async (out: HTMLCanvasElement, nm: string, type = 'image/png', q?: number) => {
    const b = await new Promise<Blob>((r) => out.toBlob((bl) => r(bl!), type, q));
    return (await fetch(`/__save?name=${dir}/${nm}.${type === 'image/webp' ? 'webp' : 'png'}`, { method: 'POST', body: b })).text();
  };
  const strip = (x: CanvasRenderingContext2D, lines: string[], W: number, Hh: number) => {
    if (!lines.length) return;
    x.font = "600 22px LabBody, 'Segoe UI', sans-serif";
    const lh = 30, h = 24 + lines.length * lh;
    x.fillStyle = 'rgba(255,255,255,0.82)'; roundRect(x, 32, Hh - h - 28, W - 64, h, 14); x.fill();
    x.fillStyle = Z.ink; x.textBaseline = 'top';
    lines.forEach((l, i) => { x.font = i ? "19px LabBodyR, 'Segoe UI', sans-serif" : "23px LabBody, 'Segoe UI', sans-serif"; x.fillText(l, 56, Hh - h - 28 + 14 + i * lh, W - 112); });
  };
  /** the 3D view and (unless hidden) the panel, at 1536 x 864 */
  const snap = async (nm: string, lines: string[] = [], ui = false) => {
    showUI = ui;
    if (ui) { tick(0); render(); while (thumbWait.size) await Promise.all([...thumbWait]); }   // the grid's tiles drawn, not their stand-ins
    await R.renderer.compileAsync(scene, camera);
    for (let i = 0; i < 3; i++) { tick(0); render(); await sleep(40); }
    tick(0); render();
    const out = document.createElement('canvas'); out.width = 1536; out.height = 864;
    const x = out.getContext('2d')!; x.drawImage(canvas, 0, 0, out.width, out.height);
    if (ui) x.drawImage(ov, 0, 0, out.width, out.height); else strip(x, lines, out.width, out.height);
    showUI = true;
    return saveCanvas(out, nm);
  };
  const colourWords = (L: Look) => `skin ${L.skin}, hair ${L.hairColour}, eyes ${L.iris}`;
  const describe = (L: Look) => {
    const n = (id: string | null) => (id ? partById(id)?.name ?? id : null);
    return [
      [n(L.face), n(L.hair), n(L.hat)].filter(Boolean).join('  ·  '),
      [n(L.top), n(L.bottom) ?? 'no bottom (dress)', n(L.shoes), n(L.bag)].filter(Boolean).join('  ·  ') + `  ·  ${L.body === 'f' ? 'Body 2' : 'Body 1'}  ·  ${colourWords(L)}`,
    ];
  };
  /** trainers side by side, full frame: the lab's own first, then copies; [] puts it back alone on the stage */
  const row = async (looks: Look[], gap = 0.78, turns: number[] = []) => {
    for (const e of extra) e.dispose();
    extra = [];
    if (looks.length) { turning = false; await av.setLook(looks[0]); }
    for (const L of looks.slice(1)) { const e = await AvatarBody.create(L); e.face.hold = av.face.hold; e.setPose(av.posed); e.face.update(0); scene.add(e.root); extra.push(e); }
    all().forEach((a, i) => { a.root.position.set((i - (all().length - 1) / 2) * gap, 0, 0); a.root.rotation.y = ((turns[i] ?? 0) * Math.PI) / 180; });
    if (!looks.length) { av.root.rotation.y = yaw; place('full', 0, 1, 0, true); }
  };
  /** three views of one look: front, side, back */
  const threeUp = async (L: Look) => { await row([L, L, L], 0.78, [0, 90, 180]); place('full', 0, 1.9, 0.04, false); };
  /** a contact sheet of looks: rows of cells, each framed on a slot */
  /** items: a look in a test pose, or `t` seconds into a clip (clip); mark: the body points qa.ts finds through a garment
   *  are ringed in red and counted in the label */
  const sheetLooks = async (nm: string, rowsIn: { title: string; items: { look: Look; label: string; prefer?: Slot; pose?: TestPose; turn?: number; clip?: string; t?: number }[]; frame: Frame; turn?: number; wide?: number; mark?: boolean }[], cols = 8, cw = 180, ch = 230) => {
    const pad = 16, titleH = 34, Wd = pad * 2 + cols * cw;
    const Hh = pad + rowsIn.reduce((s, r) => s + titleH + Math.ceil(r.items.length / cols) * ch + 8, 0) + pad;
    const out = document.createElement('canvas'); out.width = Wd; out.height = Hh;
    const x = out.getContext('2d')!;
    const gr = x.createLinearGradient(0, 0, 0, Hh); gr.addColorStop(0, '#e9f6fc'); gr.addColorStop(1, '#fbeaf2'); x.fillStyle = gr; x.fillRect(0, 0, Wd, Hh);
    turning = false; showUI = false;
    let y = pad;
    for (const r of rowsIn) {
      x.fillStyle = Z.ink; x.font = "20px LabBody, 'Segoe UI', sans-serif"; x.textBaseline = 'middle';
      x.fillText(`${r.title}  (${r.items.length})`, pad + 4, y + titleH / 2);
      y += titleH;
      for (let i = 0; i < r.items.length; i++) {
        const it = r.items[i];
        await av.setLook(it.look, it.prefer);
        const clip = it.clip ? (await clipsOf()).find((c) => c.name === it.clip) : undefined;
        av.root.position.set(0, 0, 0); av.root.rotation.y = (((it.turn ?? r.turn ?? 0) as number) * Math.PI) / 180;
        if (clip) av.sampleClip(clip, it.t ?? 0); else av.setPose(it.pose ?? 'relaxed');
        place(r.frame, 0, r.wide ?? 1, 0, false);
        await R.renderer.compileAsync(scene, camera);
        tick(0); render(); await sleep(16); tick(0); render();
        const cx = pad + (i % cols) * cw, cy = y + Math.floor(i / cols) * ch;
        const sh = canvas.height, sw = sh * (cw / (ch - 30)), sx0 = (canvas.width - sw) / 2;
        x.save(); roundRect(x, cx + 3, cy + 3, cw - 6, ch - 6, 10); x.clip();
        x.drawImage(canvas, sx0, 0, sw, sh, cx + 3, cy + 3, cw - 6, ch - 36);
        let label = it.label;
        if (r.mark) {
          const pts = check(av).pts, v = new Vector3();
          x.strokeStyle = '#ff2050'; x.lineWidth = 1.5;
          for (const p of pts) {
            v.set(p[0], p[1], p[2]).project(camera);
            const px = ((v.x + 1) / 2) * canvas.width, py = ((1 - v.y) / 2) * canvas.height;
            x.beginPath(); x.arc(cx + 3 + ((px - sx0) * (cw - 6)) / sw, cy + 3 + (py * (ch - 36)) / sh, 3, 0, Math.PI * 2); x.stroke();
          }
          label = `${pts.length ? `${pts.length} pts` : 'clean'} · ${label}`;
        }
        x.fillStyle = 'rgba(255,255,255,0.88)'; x.fillRect(cx + 3, cy + ch - 33, cw - 6, 30);
        x.restore();
        x.fillStyle = Z.ink; x.font = "13px LabBody, 'Segoe UI', sans-serif"; x.textAlign = 'center';
        x.fillText(label, cx + cw / 2, cy + ch - 18, cw - 12); x.textAlign = 'left';
        progress = `${nm}: ${r.title} ${i + 1}/${r.items.length}`;
      }
      y += Math.ceil(r.items.length / cols) * ch + 8;
    }
    showUI = true; progress = ''; setPose('relaxed'); place('full', 0, 1, 0, true);
    return saveCanvas(out, nm);
  };
  /** the look an item is shown on: its donor's own preset (NPC pieces) or the default / Elaine's look */
  const lookFor = (p: PartDef): Look => {
    const pre = ix.presets.find((x) => x.id === p.donor)?.look ?? (p.donor === 'elaine' ? ix.presets.find((x) => x.id === 'elaine')!.look : ix.defaultLook);
    const L: Look = { ...pre };
    if (p.slot === 'body') L.body = p.body!;
    else (L as unknown as Record<string, string | null>)[p.slot] = p.id;
    return resolveLook(L, ix, p.slot);
  };

  /** Equip a list of changes in a row and time the frame right after each (Phase 0 / 1 "no frame over 33 ms while
   *  equipping 20 items"): ms is that frame's CPU time (the swap and the render), pipelines the renderer's count. */
  const equipTimes = async (patches: Partial<Look>[]) => {
    const out: { patch: string; frame: number; render: number; swapSync: number; load: number; pipelines: number }[] = [];
    for (const p of patches) {
      const s0 = performance.now();
      await av.setLook({ ...av.look, ...p }, Object.keys(p)[0] as Slot);
      const swap = performance.now() - s0;
      const t0 = performance.now(); tick(1 / 60); render(); const ms = performance.now() - t0;
      // the frame the swap lands in: the swap's own main-thread work (av.swapMs) and the render that follows it
      out.push({ patch: JSON.stringify(p), frame: +(av.swapMs + ms).toFixed(1), render: +ms.toFixed(1), swapSync: +av.swapMs.toFixed(1), load: +swap.toFixed(1), pipelines: pipelines() });
      for (let i = 0; i < 2; i++) { tick(1 / 60); render(); }
      await sleep(30);
    }
    return out;
  };
  const pipelines = () => (R.renderer as unknown as { _pipelines?: { caches?: Map<unknown, unknown> } })._pipelines?.caches?.size ?? -1;

  /** the clip set (the battle's and the adventure's), for the sweep's motion frames */
  let clipSet: AnimationClip[] | null = null;
  const clipsOf = async () => (clipSet ??= await loadAvatarClips(ix));
  /** Phase 1 sweep: n random looks, each at rest and in the six test poses (opts.poses), and in motion: `phases` frames
   *  spread over each named clip (opts.clips, e.g. walk and run), checked on the CPU (qa.ts). A clip frame's row is
   *  'walk@0.25' (its phase). */
  const sweep = async (n = 200, seed0 = 1, save = true, opts: { poses?: TestPose[]; clips?: string[]; phases?: number; name?: string } = {}) => {
    const rows: { seed: number; pose: string; bodyOut: number; bodyOutMm: number; holes: number; holesOpen: number; layerOut: number; layerOutMm: number; where: string[] }[] = [];
    const poses: TestPose[] = opts.poses ?? ['relaxed', ...TEST_POSES];
    const all2 = await clipsOf(), frames: { name: string; clip: AnimationClip; t: number }[] = [];
    for (const c of opts.clips ?? []) { const clip = all2.find((x) => x.name === c); if (!clip) continue; const k = opts.phases ?? 6; for (let i = 0; i < k; i++) frames.push({ name: `${c}@${(i / k).toFixed(2)}`, clip, t: (clip.duration * i) / k }); }
    const push = (s: number, pose: string) => {
      const r = check(av);
      rows.push({ seed: s, pose, bodyOut: r.bodyOut, bodyOutMm: +(r.bodyOutMax * 1000).toFixed(1), holes: r.holes, holesOpen: r.holesOpen, layerOut: r.layerOut, layerOutMm: +(r.layerOutMax * 1000).toFixed(1), where: r.where });
    };
    for (let s = seed0; s < seed0 + n; s++) {
      await av.setLook(randomLook(ix, s));
      for (const p of poses) { av.setPose(p); push(s, p); }
      for (const f of frames) { av.sampleClip(f.clip, f.t); push(s, f.name); }
      progress = `sweep ${s - seed0 + 1}/${n}`;
      if ((s - seed0) % 5 === 4) await sleep(0);
    }
    av.setPose('relaxed');
    const agg = (f: (r: typeof rows[number]) => boolean) => rows.filter(f).length;
    const looksWith = (f: (r: typeof rows[number]) => boolean) => new Set(rows.filter(f).map((r) => r.seed)).size;
    const names = [...poses, ...frames.map((f) => f.name)];
    const summary = {
      looks: n, checks: rows.length,
      rest: { bodyOut: agg((r) => r.pose === 'relaxed' && r.bodyOut > 0), holes: agg((r) => r.pose === 'relaxed' && r.holes > 0), holesOpen: agg((r) => r.pose === 'relaxed' && r.holesOpen > 0), layerOut: agg((r) => r.pose === 'relaxed' && r.layerOut > 0) },
      // looks with a finding in any frame of a clip
      motion: Object.fromEntries((opts.clips ?? []).map((c) => [c, { bodyOut: looksWith((r) => r.pose.startsWith(`${c}@`) && r.bodyOut > 0), holes: looksWith((r) => r.pose.startsWith(`${c}@`) && r.holes > 0), holesOpen: looksWith((r) => r.pose.startsWith(`${c}@`) && r.holesOpen > 0), layerOut: looksWith((r) => r.pose.startsWith(`${c}@`) && r.layerOut > 0), points: rows.filter((r) => r.pose.startsWith(`${c}@`)).reduce((a, r) => a + r.bodyOut, 0) }])),
      poses: Object.fromEntries(names.map((p) => [p, { bodyOut: agg((r) => r.pose === p && r.bodyOut > 0), holes: agg((r) => r.pose === p && r.holes > 0), layerOut: agg((r) => r.pose === p && r.layerOut > 0), worstBodyMm: Math.max(0, ...rows.filter((r) => r.pose === p).map((r) => r.bodyOutMm)), worstLayerMm: Math.max(0, ...rows.filter((r) => r.pose === p).map((r) => r.layerOutMm)) }])),
    };
    if (save) await fetch(`/__save?name=${dir}/${opts.name ?? 'sweep'}.json`, { method: 'POST', body: JSON.stringify({ summary, rows }, null, 1) });
    progress = '';
    return summary;
  };

  /** Skin delta-E between the face and the forearm (Phase 1: under 3), at every swatch of the skin palette. The trainer
   *  is lit by a plain white ambient light for the measure (the toon ramp then shows the dyed albedo itself), facing
   *  the camera; the cheek and the outer forearm are sampled (7 x 7 px medians) and compared in CIE Lab (delta-E 76). */
  const skinDelta = async (tones = ix.palettes.skin) => {
    const lights = scene.children.filter((o) => (o as Light).isLight);
    for (const l of lights) scene.remove(l);
    const amb = new AmbientLight(0xffffff, 1); scene.add(amb);
    const res: { skin: string; face: string; forearm: string; dE: number }[] = [];
    turnTo(0); place('upper', 0, 1.3, 0, false);
    for (const s of tones) {
      await av.setLook({ ...av.look, skin: s, hat: av.look.hat });
      await R.renderer.compileAsync(scene, camera);
      for (let i = 0; i < 3; i++) { tick(0); render(); await sleep(20); }
      const px = await samplePoints();
      res.push({ skin: s, face: px.face.hex, forearm: px.arm.hex, dE: +dE76(px.face.lab, px.arm.lab).toFixed(2) });
    }
    scene.remove(amb); for (const l of lights) scene.add(l);
    place('full', 0, 1, 0, true);
    return res;
  };
  /** median colour round the projected cheek and outer-forearm points of the current trainer */
  const samplePoints = async () => {
    av.root.updateMatrixWorld(true); av.skeleton.update();
    const face = av.meshesOf('face')[0], body = av.meshesOf('body')[0];
    const pick = (sm: Mesh, want: (p: Vector3) => number) => {
      const pa = sm.geometry.getAttribute('position'), v = new Vector3(); let best = -Infinity, bp = new Vector3();
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); (sm as unknown as { applyBoneTransform(i: number, v: Vector3): void }).applyBoneTransform(i, v); v.applyMatrix4(sm.matrixWorld); const s = want(v); if (s > best) { best = s; bp = v.clone(); } }
      return bp;
    };
    const head = av.locator('CamTgtHead')!.getWorldPosition(new Vector3());
    const cheek = pick(face as unknown as Mesh, (p) => p.z * 4 - Math.abs(p.x - 0.035) * 6 - Math.abs(p.y - (head.y - 0.045)) * 6);
    const fa = av.locator('LForeArm')!.getWorldPosition(new Vector3()), hand = av.locator('LHand')!.getWorldPosition(new Vector3());
    const mid = fa.clone().lerp(hand, 0.45);
    const arm = pick(body as unknown as Mesh, (p) => p.z * 3 - p.distanceTo(mid) * 8);
    const out = document.createElement('canvas'); out.width = canvas.width; out.height = canvas.height;
    const x = out.getContext('2d', { willReadFrequently: true })!; x.drawImage(canvas, 0, 0);
    const at = (p: Vector3) => {
      const s = p.clone().project(camera), cx = Math.round(((s.x + 1) / 2) * out.width), cy = Math.round(((1 - s.y) / 2) * out.height);
      const d = x.getImageData(cx - 3, cy - 3, 7, 7).data, px: number[][] = [];
      for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
      px.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
      const m = px[px.length >> 1];
      return { hex: '#' + m.map((v) => v.toString(16).padStart(2, '0')).join(''), lab: lab(m), at: [cx, cy] };
    };
    return { face: at(cheek), arm: at(arm) };
  };

  /** Bake the grid tiles: every part on its own look, framed on its slot, 128 x 128 WebP into reports/avatar-thumbs
   *  (node tools/avatar/thumbs.mjs moves them into public/avatar/thumb) */
  const bakeThumbs = async (ids?: string[]) => {
    const parts = ids ? ix.parts.filter((p) => ids.includes(p.id)) : ix.parts;
    const FRAME_OF: Record<Slot, { f: Frame; wide: number; turn: number }> = {
      body: { f: 'full', wide: 1, turn: 18 }, face: { f: 'eyes', wide: 1.45, turn: 0 }, hair: { f: 'head', wide: 0.95, turn: 28 }, hat: { f: 'head', wide: 0.95, turn: 24 },
      top: { f: 'torso', wide: 1, turn: 16 }, bottom: { f: 'legs', wide: 1, turn: 16 }, shoes: { f: 'feet', wide: 1.1, turn: 32 }, bag: { f: 'bag', wide: 1, turn: 150 },
    };
    const was = dir; dir = 'avatar-thumbs'; showUI = false; turning = false;
    const out = document.createElement('canvas'); out.width = 128; out.height = 128;
    const x = out.getContext('2d')!;
    let k = 0;
    for (const p of parts) {
      const fr = FRAME_OF[p.slot];
      await av.setLook(lookFor(p), p.slot);
      av.setPose('relaxed');
      av.root.position.set(0, 0, 0); av.root.rotation.y = (fr.turn * Math.PI) / 180;
      place(fr.f, 0, fr.wide, 0, false);
      await R.renderer.compileAsync(scene, camera);
      tick(0); render(); await sleep(12); tick(0); render();
      const s = Math.min(canvas.width, canvas.height);
      x.clearRect(0, 0, 128, 128);
      x.drawImage(canvas, (canvas.width - s) / 2, (canvas.height - s) / 2, s, s, 0, 0, 128, 128);
      await saveCanvas(out, p.id, 'image/webp', 0.86);
      progress = `thumbs ${++k}/${parts.length}`;
    }
    dir = was; showUI = true; progress = ''; thumbStamp = Date.now(); thumbs.clear();
    await av.setLook(ix.defaultLook); av.root.rotation.y = yaw = 0; place('full', 0, 1, 0, true);
    return k;
  };

  const api = {
    av, ix, renderer: R.renderer, pipelines, equipTimes, sweep, skinDelta, bakeThumbs, check: () => check(av),
    get look() { return av.look; },
    set: (patch: Partial<Look>, prefer?: Slot) => apply({ ...av.look, ...patch }, prefer),
    pick: (slot: Slot, id: string | null) => wear(slot, id),
    get message() { return message; },
    random: (seed?: number) => randomise(seed),
    undo: () => doUndo(),
    preset: (id: string) => apply(ix.presets.find((p) => p.id === id)!.look),
    view: (f: Frame, wide = 1, x = 0, lift = 0, stage = false) => place(f, x, wide, lift, stage),
    stage: () => place('full', 0, 1, 0, true),
    turn: (deg: number) => turnTo(deg),
    spin: (on: boolean) => { turning = on; },
    pose: (p: TestPose) => setPose(p),
    slot: (s: Slot) => { slotI = SLOTS.indexOf(s); focus = Math.max(0, tilesOf(s).findIndex((p) => (p?.id ?? null) === wornId(s))); scroll = Math.max(0, Math.floor(focus / COLS) - 1); zone = 'grid'; },
    focus: (i: number) => { zone = 'grid'; focus = i; scroll = Math.max(0, Math.floor(i / COLS) - 1); },
    ui: (on: boolean) => { showUI = on; },
    dir: (d: string) => { dir = d; },
    blink: (rowN: number) => { for (const a of all()) { a.face.hold = rowN; a.face.update(0); } },
    step: (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) { tick(dt); render(); } },
    threeUp, row, snap, sheetLooks, describe, lookFor, lookKey, lookParts,
    tryPick: (slot: Slot, id: string | null) => tryPick(av.look, ix, slot, id),
    get progress() { return progress; },
    resolve: (L: Look, prefer?: Slot) => resolveLook(L, ix, prefer),
    stats: () => ({ tris: av.tris, prims: av.prims, materials: av.materials, bones: av.skeleton.bones.length, parts: [...av.parts.values()].map((p) => p.id), fit: av.fitStats }),
    NATURAL_HAIR, playerKit,
  };
  (window as unknown as { avatarLab: typeof api }).avatarLab = api;
  draw();
  return tick;
}

function roundRect(x: CanvasRenderingContext2D, X: number, Y: number, W: number, H: number, r: number) {
  x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath();
}
// sRGB -> CIE Lab (D65), for the skin delta-E
function lab([r, g, b]: number[]) {
  const l = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const R = l(r), G = l(g), B = l(b), f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, y = 0.2126 * R + 0.7152 * G + 0.0722 * B, z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const dE76 = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
