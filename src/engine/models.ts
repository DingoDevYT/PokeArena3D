import { AnimationMixer, BackSide, Box3, CapsuleGeometry, ConeGeometry, DoubleSide, FrontSide, Group, Mesh, MeshStandardMaterial, MirroredRepeatWrapping, RepeatWrapping, SRGBColorSpace, SphereGeometry, Texture, TextureLoader, TorusGeometry, Vector3, type AnimationClip, type BufferGeometry, type Material, type Object3D, type SkinnedMesh } from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { procClips } from './anim/procRig';
import { autoRig, hasSkeleton, hideEffectMeshes, type Arch } from './anim/autoRig';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { bindGameFreakClips, fetchGameFreakClips } from './anim/gameFreakClips';
import { INDEX_CACHE, quiet, withTimeout } from './timeout';
import { ANISO } from './tex';
import { borrowClips } from './anim/borrow';
import { fxFor } from './fxmat';
import { AnimationController } from './anim/AnimationController';
import { EyeController } from './anim/EyeController';
import { disposeShared, materials, releaseDraws, toonifyCharacter, type ToonFx } from './toon';
import roster from '../data/roster.json';
import megas from '../data/megas.json';
import megaFit from '../data/mega-fit.json';
import megaAnim from '../data/mega-anim.json';

/* Species manifest for the 12-mon roster. Models are the official HOME rigs (below) except Pikachu, which is Ultimate
   Pokemon's. Clips: `_gf.json` = HOME Idle/Roar/Attack_Physical/Attack_Special, `_custom` = Walk_Loop/Run_Loop (+ Sleep
   etc. for some) authored in Blender on Ultimate Pokemon's models. */
export interface Species { id: string; dex: string; height: number; textures?: Record<string, string>; hide?: string[]; homeRig?: boolean; home?: boolean; sv?: string; p3d?: string; arch?: Arch; float?: boolean; heavy?: boolean }
/* The official HOME model (tools/fetch-home.mjs): the HOME rig GLB, textured through the Unity .mat bindings, playing
   the HOME clips with no retarget, plus Ultimate Pokemon's Blender walk / run / sleep retargeted onto it
   (tools/retarget-custom.mjs -> NNN_home_custom.json). Every species but Pikachu: Ultimate Pokemon's retargeted HOME
   clips crumpled Charizard's wings and body (its Sketchfab mesh doesn't skin like the HOME one) and left Alakazam's
   spoons floating; Pikachu's Pokemon-3D-api mesh plays its retargeted clips cleanly. */
const HOME = new Set(['003', '006', '009', '018', '059', '065', '103', '112', '130', '131', '143']);
/* HOME species with Blender clips (NNN_home_custom.json). Charizard and Pidgeot idle in flight, so their ground walk
   (a belly-down glide / a squat hop) swapped the body in and out of the air at every step: they fly on their idle
   instead (MonView's gaitless layer), as does Exeggutor, which never had one. */
const HOME_CUSTOM = new Set(['003', '009', '059', '065', '112', '130', '131', '143']);

const tex = (dex: string, map: Record<string, string>) => Object.fromEntries(Object.entries(map).map(([m, f]) => [m, `textures/${dex}/${f}.png`]));
const TEXTURES: Record<string, Record<string, string>> = {
  '003': tex('003', { 'Material #62': 'BodyA_col', 'Material #63': 'BodyB_col', 'Material #60': 'BodyC_col', 'Material #61': 'Eye' }),
  '009': tex('009', { 'Material #85': 'BodyA_col', 'Material #86': 'BodyB_col', 'Material #87': 'Eye' }),
  '018': tex('018', { BodyA00: 'BodyA_col', BodyB01: 'BodyB_col', Eye: 'Eye' }),
  '059': tex('059', { 'Material #35': 'BodyA_col', 'Material #37': 'BodyB_col', 'Material #36': 'Eye' }),
  '112': tex('112', { 'Material #63': 'BodyA_col', 'Material #64': 'BodyB_col', 'Material #65': 'Eye' }),
  '130': tex('130', { 'Material #142': 'BodyA_col', 'Material #140': 'BodyB_col', 'Material #141': 'Eye' }),
  // Exeggutor (HOME rig, ships untextured): HOME material -> HOME sheet
  '103': tex('103', { 'pm0103_00_00-BodyA': 'BodyA_col', 'pm0103_00_00-BodyB': 'BodyB_col', 'pm0103_00_00-BodyB01': 'BodyB_col',
    'pm0103_00_00-BodyAKurumiru_Leaf': 'BodyA_col', 'pm0103_00_00-BodyAKurumiru_LeafVco': 'BodyA_col',
    'pm0103_00_00-EyeA': 'EyeA_col', 'pm0103_00_00-EyeB': 'EyeB_col', 'pm0103_00_00-EyeC': 'EyeC_col', 'pm0103_00_00-Mouth': 'Mouth_col' }),
};
const HIDE: Record<string, string[]> = { '009': ['Material #88'], '059': ['Material #38'], '130': ['Material #143'] };

export const SPECIES: Species[] = (roster as { id: string; dex: string; height: number; arch?: Arch }[]).map((r) =>
  HOME.has(r.dex) ? { ...r, home: true } : { ...r, textures: TEXTURES[r.dex], hide: HIDE[r.dex] });
// PokeArena's joke fighter: Flowery (DELTARUNE), a Garry's Mod playermodel (tools/flowery-convert.py, textures by
// tools/vtf2png.mjs) with hand-keyed clips from tools/flowery-anims.py
SPECIES.push({ id: 'flowery', dex: 'flowery', height: 1.8, arch: 'biped' });
// Mega Evolutions with a Pokemon HOME model (tools/mega-map.mjs, baked by tools/fetch-home.mjs <dex>:<form>): their own files
// public/models/006-51_home.*, drawn at the base's height x the official Mega / base height ratio, or at the height
// tools/build-roster.mjs's length rule gives a long or wide one (mega-fit.json: Primal Kyogre, Mega Salamence)
const MEGA_BASE: Record<string, string> = {};
for (const [id, [dex, ratio]] of Object.entries(megas as unknown as Record<string, [string, number]>)) {
  const base = SPECIES.find((s) => s.dex === dex.slice(0, 3));
  if (base) { SPECIES.push({ ...base, id, dex, height: +((megaFit as Record<string, number>)[id] ?? base.height * ratio).toFixed(2), home: true, textures: undefined, hide: undefined }); MEGA_BASE[id] = base.id; }
}
export const speciesById = (id: string) => SPECIES.find((s) => s.id === id);

/* Scarlet/Violet models (tools/sv-convert.py, from the user's rip packs; tools/sv-watch.mjs keeps models/sv/index.json
   current). Where one exists it replaces the HOME / Ultimate Pokemon model: SV ships the full field set (walk, run, idle,
   attacks, special start/loop/end, hurt, faint, sleep), already named for the game. Call once before any model loads. */
const SV_USE_HOME = new Set([
  'paras', 'parasect', 'venonat', 'golduck', 'primeape', 'poliwag', 'machoke', 'machamp', 'tentacool', 'tentacruel',
  'magnemite', 'magneton', 'grimer', 'muk', 'shellder', 'cloyster', 'krabby', 'kingler', 'voltorb', 'electrode',
  'lickitung', 'rhyhorn', 'rhydon', 'tangela', 'horsea', 'seadra', 'scyther', 'jynx', 'magmar', 'magikarp', 'vaporeon',
  'articuno', 'aerodactyl', 'dragonair', 'mew', 'golisopod', 'nihilego', 'ditto',
]);
// Pokemon-3D-api files with a full clip set but wrong colours (Metagross / Kyogre near black, Spiritomb and Elgyem green):
// the HOME rip wins anyway (lab.html?compare)
const P3D_USE_HOME = new Set(['metagross', 'kyogre', 'elgyem']);
// HOME rigs whose look is all shader (Spiritomb's vortex covers it) or whose colour lives in HOME shader parameters the rip
// lost (Magnezone: its body texture is empty, so it came out solid black - tools/home-empty-scan.mjs): keep the Pokemon-3D-api model
const HOME_SKIP = new Set(['spiritomb', 'magnezone']);
/** a small JSON file, which a stall can't hold (bug-audit B06) */
const fetchJson = <T>(url: string, init?: RequestInit) => withTimeout((async () => {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return (await r.json()) as T;
})(), 30000, url);

export async function loadSvIndex() {
  // the three indexes download together (perf-audit P5: they gate the boot), revalidated by ETag in production rather than
  // fetched whole every boot; each is applied in order below, a missing one just leaves its models out
  const get = <T>(path: string) => quiet(fetchJson<T>(`${BASE}models/${path}`, { cache: INDEX_CACHE }));
  const svP = get<{ base: Record<string, string> }>('sv/index.json'), p3dP = get<{ files: Record<string, { clips?: number }> }>('p3d/index.json'), homeP = get<string[]>('home/index.json');
  try {
    const j = await svP;
    // SV conversions whose baked colours came out wrong (lost Trinity layer tints: Krabby tan, Voltorb orange, Grimer grey...)
    // use the HOME rip instead, checked side by side against the official renders (lab.html?compare, 2026-12-21)
    for (const s of SPECIES) { const f = j.base[String(+s.dex)]; if (f && !/[?&]nosv/.test(location.search) && !SV_USE_HOME.has(s.id)) s.sv = f; }
  } catch { /* no SV models yet */ }
  // fallback for species the SV packs don't cover: Pokemon-3D-api models that ship a full Trinity clip set (models/p3d)
  let p3d: Record<string, { clips?: number }> = {};
  try {
    p3d = (await p3dP).files;
    for (const s of SPECIES) { const k = String(+s.dex); if (!s.sv && p3d[k]) s.p3d = k; }
  } catch { /* none */ }
  // the official HOME rip (tools/fetch-home.mjs: HOME rig, textures, and the species' OWN HOME clips - Idle, Roar,
  // Attack_Physical, Attack_Special) for every species without its own full clip set. `?nohome`: off.
  try {
    const h = await homeP;
    // the sim only offers Mega Evolution to Megas whose model is baked (import-sim patch 'mega models')
    (window as unknown as { MEGA_MODELS: Set<string> }).MEGA_MODELS = new Set(Object.entries(megas as unknown as Record<string, [string, number]>).filter(([, [d]]) => h.includes(d)).map(([id]) => id));
    if (!/[?&]nohome/.test(location.search)) for (const s of SPECIES) {
      if (!s.sv && !HOME_SKIP.has(s.id) && h.includes(s.dex) && (P3D_USE_HOME.has(s.id) || !((p3d[String(+s.dex)]?.clips ?? 0) >= 5))) { s.home = true; s.p3d = undefined; s.textures = undefined; s.hide = undefined; }
    }
  } catch { /* none */ }
}

/* Trinity clip names (pm0149_00_00_20001_battlewait01_loop) -> the game's. The Pokemon-3D-api files hold two sets, field
   (0xxxx) and battle (2xxxx): battle wins. */
const GAME_CLIPS: [RegExp, string][] = [
  [/_battlewait01_loop$/, 'Idle'], [/_defaultwait01_loop$/, 'Wait'], [/_walk01_loop$/, 'Walk_Loop'], [/_run01_loop$/, 'Run_Loop'],
  [/_attack01$/, 'Attack_Physical'], [/_attack02$/, 'Attack_Physical2'], [/_rangeattack01$/, 'Attack_Special'],
  [/_rangeattack02_start$/, 'Special_Start'], [/_rangeattack02_loop$/, 'Special_Loop'], [/_rangeattack02_end$/, 'Special_End'],
  [/_roar01$/, 'Roar'], [/_damage01$/, 'Hurt'], [/_stun01_loop$/, 'Stun'], [/_down01_start$/, 'Faint'], [/_down01_loop$/, 'Down_Loop'],
  [/_sleep01_loop$/, 'Sleep'], [/_glad01$/, 'Happy'], [/_eye01$/, 'Blink'],
];
/** Pokemon-3D-api clips: their own Trinity set where they ship one; otherwise (most of the set) clips generated from the rig */
export function p3dClips(g: GLTF, sp?: Pick<Species, 'arch' | 'float' | 'heavy'>): AnimationClip[] {
  if (g.userData.clips) return g.userData.clips as AnimationClip[];
  // move props parked on the body (Skeledirge's song stream, Chikorita's vines) would also inflate the height fit
  hideEffectMeshes(g.scene);
  let clips = gameClips(g.animations);
  const need = ['Idle', 'Walk_Loop', 'Run_Loop', 'Attack_Physical', 'Attack_Special', 'Hurt', 'Faint'];
  if (need.some((n) => !clips.some((c) => c.name === n))) {
    const info = { arch: sp?.arch, float: sp?.float, heavy: sp?.heavy };
    if (!hasSkeleton(g.scene)) autoRig(g.scene, sp?.arch);   // plain meshes: a skeleton fitted to the body plan
    let proc = procClips(g.scene, info);
    if (!proc.length && autoRig(g.scene, sp?.arch, true)) proc = procClips(g.scene, info);   // a rig too small to read: re-skin it
    clips = [...clips, ...proc.filter((p) => !clips.some((c) => c.name === p.name))];
  }
  return (g.userData.clips = clips);
}

/* Parts Game Freak parks in a row under the body in the bind pose and shows only through a visibility track: Minior's eight
   shell fragments (bones FeelerA..H), which break off in its Shields Down change. The Pokemon-3D-api file ships no clips, so
   the generated ones left them lying in a line on the floor beside it. Removed (not hidden: the height fit counts hidden
   meshes): a skinned mesh goes when every bone it leans on matches. Keyed by p3d file. */
const P3D_PARKED: Record<string, RegExp> = { '774': /^Feeler[A-H]_\d+$/ };
function dropParked(scene: Object3D, file: string) {
  const re = P3D_PARKED[file];
  if (!re) return;
  const drop: Object3D[] = [];
  scene.traverse((o) => {
    const sm = o as SkinnedMesh;
    if (!sm.isSkinnedMesh) return;
    const si = sm.geometry.attributes.skinIndex, sw = sm.geometry.attributes.skinWeight;
    if (!si || !sw) return;
    let all = true;
    for (let i = 0; i < si.count && all; i++) for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0.01 && !re.test(sm.skeleton.bones[si.getComponent(i, k)]?.name ?? '')) { all = false; break; }
    if (all) drop.push(sm);
  });
  for (const o of drop) o.removeFromParent();
}

export function gameClips(clips: AnimationClip[]): AnimationClip[] {
  const sorted = [...clips].sort((a, b) => +/_2\d{4}_/.test(b.name) - +/_2\d{4}_/.test(a.name));
  const out: AnimationClip[] = [];
  for (const [re, name] of GAME_CLIPS) {
    const c = sorted.find((k) => re.test(k.name));
    if (c && !out.some((o) => o.name === name)) { const k = c.clone(); k.name = name; out.push(k); }
  }
  const wait = out.find((c) => c.name === 'Wait');
  if (!out.some((c) => c.name === 'Idle') && wait) { const k = wait.clone(); k.name = 'Idle'; out.push(k); }
  return out;
}

const BASE = import.meta.env.BASE_URL;
const draco = new DRACOLoader().setDecoderPath(`${BASE}draco/`);
const loader = new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);   // tools/compress-models.mjs
const texLoader = new TextureLoader();
const gltfCache = new Map<string, Promise<GLTF>>();

function loadGltfFile(url: string) {
  let p = gltfCache.get(url);
  // a stall rejects (each chunk that arrives restarts the clock), so a fight gets its doll stand-in instead of waiting forever
  if (!p) { p = withTimeout((kick) => loader.loadAsync(url, kick), 30000, url); p.catch(() => gltfCache.delete(url)); gltfCache.set(url, p); }
  return p;
}
const loadTex = (url: string) => withTimeout((kick) => texLoader.loadAsync(url, kick), 30000, url);

export interface SpeciesAsset { sp: Species; gltf: GLTF; clips: AnimationClip[] }
const speciesCache = new Map<string, Promise<SpeciesAsset>>();

/* The caches are capped (perf-audit P11): past CAP species, the least recently used one with no copy out (a fight's bodies,
   Battle3D's warm-up copies, which stay out all session, the setup screen's head-cams, the team builder's preview...) and
   none being made leaves them, and its GPU data is freed. Browsing the team builder grew them by every species looked at. */
const CAP = 40;
const held = new Map<string, number>();                 // copies out, or being made, per species
const settled = new Map<string, SpeciesAsset>();        // loaded species (an entry still loading is never dropped)
const urlsOf = new Map<string, Set<string>>();          // the glTF files each species loaded
function hold(id: string, d: number) {
  const n = (held.get(id) ?? 0) + d;
  if (n > 0) held.set(id, n); else held.delete(id);
  if (n <= 0) trimCaches();
}
function trimCaches() {
  for (const id of [...speciesCache.keys()]) {
    if (speciesCache.size <= CAP) return;
    if (!held.has(id) && settled.has(id)) dropSpecies(id);
  }
}
function dropSpecies(id: string) {
  const a = settled.get(id)!, urls = urlsOf.get(id) ?? new Set<string>();
  speciesCache.delete(id); settled.delete(id); urlsOf.delete(id);
  // a file another cached species loaded too (two forms on one model) stays, and so does its GPU data
  const inUse = new Set<string>(); for (const u of urlsOf.values()) for (const x of u) inUse.add(x);
  let shared = false;
  for (const u of urls) { if (inUse.has(u)) { shared = true; continue; } gltfCache.delete(u); }
  if (shared || [...settled.values()].some((b) => b.gltf === a.gltf)) return;
  const geos = new Set<BufferGeometry>(), mats = new Set<Material>(), texs = new Set<Texture>();
  a.gltf.scene.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; geos.add(m.geometry); for (const x of materials(m)) mats.add(x); });
  for (const m of mats) {
    for (const v of Object.values(m)) if ((v as Texture | null)?.isTexture) texs.add(v as Texture);
    const L = m.userData.layer1 as { map?: Texture } | undefined; if (L?.map) texs.add(L.map);
    disposeShared(m); m.dispose();
  }
  for (const t of texs) t.dispose();
  for (const g of geos) g.dispose();
}

/** The species' model (welded, HOME-textured, iris overlays dropped) and every clip it can play. Cached. */
export function loadSpecies(id: string): Promise<SpeciesAsset> {
  let p = speciesCache.get(id);
  if (p) { speciesCache.delete(id); speciesCache.set(id, p); return p; }   // most recently used last
  const urls = new Set<string>(), loadGltf = (url: string) => { urls.add(url); return loadGltfFile(url); };
  urlsOf.set(id, urls);
  p = (async () => {
    const sp = speciesById(id);
    if (!sp) throw new Error('no 3D model for ' + id);
    if (sp.sv) {
      const g = await loadGltf(`${BASE}models/sv/${sp.sv}.glb`);
      // the SV conversions flag many body materials BLEND at 50% opacity (Krabby, Cubone, Lickitung read as ghosts):
      // bodies are opaque; real alpha (wing membranes, fur tips) becomes a cutout instead
      if (!g.userData.opaque) {
        g.userData.opaque = true;
        g.scene.traverse((o) => { if ((o as Mesh).isMesh) for (const m of materials(o as Mesh) as MeshStandardMaterial[]) if ((m.transparent || m.opacity < 1) && !/smoke|gas|mist|aura|fire|flame|glass|bubble|water|light|eff/i.test(m.name)) { m.transparent = false; m.opacity = 1; m.alphaTest = Math.max(m.alphaTest, 0.5); m.needsUpdate = true; } });
      }
      pinLoops(g.animations); liftLoops(g.scene, g.animations);
      return { sp, gltf: g, clips: g.animations };
    }
    if (sp.id === 'flowery') {
      const g = await loadGltf(`${BASE}models/flowery/flowery.glb`);
      if (!g.userData.prepared) {
        g.userData.prepared = true;
        const jobs: Promise<void>[] = [];
        g.scene.traverse((o) => {
          if (!(o as Mesh).isMesh) return;
          for (const m of materials(o as Mesh) as MeshStandardMaterial[]) {
            if (!/^M_Flowery_/.test(m.name)) continue;
            jobs.push(loadTex(`${BASE}models/flowery/${m.name}.png`).then((t) => {
              t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = ANISO;
              m.map = t; m.color.set(0xffffff); m.transparent = m.name === 'M_Flowery_Hair'; m.alphaTest = 0.4; m.needsUpdate = true;
            }));
          }
        });
        await Promise.all(jobs);
      }
      return { sp, gltf: g, clips: g.animations };
    }
    if (sp.p3d) {
      const g = await loadGltf(`${BASE}models/p3d/${sp.p3d}.glb`);
      if (!g.userData.parked) { g.userData.parked = true; dropParked(g.scene, sp.p3d); }
      const clips = p3dClips(g, sp);
      pinLoops(clips); liftLoops(g.scene, clips);
      return { sp, gltf: g, clips };
    }
    // two network phases, not five (perf-audit P5): the model, its HOME binding and its clip files download together (the clips
    // need the parsed scene only to bind), then the HOME textures the binding names
    const glbUrl = `${BASE}models/${sp.dex}${sp.home ? '_home' : ''}.glb`, gltfP = loadGltf(glbUrl);
    const bindP = sp.home ? quiet(fetchJson<Parameters<typeof applyHomeBinding>[1]>(`${BASE}models/${sp.dex}_home.json`)) : null;
    // the walk / run / sleep clips: Game Freak data retargeted onto a HOME rig, a glTF of their own for the rest
    const customP = sp.home && HOME_CUSTOM.has(sp.dex) ? fetchGameFreakClips(`${BASE}models/${sp.dex}_home_custom.json`).catch(() => null) : Promise.resolve(null);
    const customGlbP = sp.home ? Promise.resolve([] as AnimationClip[]) : loadGltf(`${BASE}models/${sp.dex}_custom.glb`).then((g) => g.animations, () => [] as AnimationClip[]);
    // HOME clips ship packed (tools/pack-clips.mjs, 8x smaller than the JSON)
    const gfP = fetchGameFreakClips(`${BASE}models/${sp.dex}${sp.home ? '_home_gf.bin' : '_gf.json'}`).catch(() => null);
    const gltf = await gltfP;
    if (!gltf.userData.prepared) {
      gltf.userData.prepared = true;
      // a preparation that fails halfway must not stay cached as prepared: the next try parses the file afresh
      try { await prepare(sp); } catch (e) { gltfCache.delete(glbUrl); throw e; }
    }
    async function prepare(sp: Species) {
      weldSeams(gltf.scene);
      if (sp.hide?.length) {
        const drop: Object3D[] = [];
        gltf.scene.traverse((o) => { if ((o as Mesh).isMesh && materials(o as Mesh).some((m) => sp.hide!.includes(m.name))) drop.push(o); });
        for (const o of drop) o.removeFromParent();
      }
      if (sp.home) {
        await applyHomeBinding(gltf.scene, await bindP!, glowFor(sp));
        // CusAnimVis_ meshes are alternates Game Freak's clips switch on and off (no visibility tracks come through): left
        // all visible, aura shells, offset shells, closed eyes and second faces cover the body (Spiritomb, Magcargo,
        // Cofagrigus read as dark blobs). Keep the default variant.
        // A closed variant (wings, eyes, mouth) hides only when its open / plain twin exists in the same model.
        const part = (n: string) => n.replace(/^(CusAnimVis_)?pm\d+_\d+_\d+_/, '').replace(/Skin(_\d+)?$/, '').toLowerCase();
        const parts = new Set<string>(); gltf.scene.traverse((o) => { if ((o as Mesh).isMesh) parts.add(part(o.name)); });
        gltf.scene.traverse((o) => {
          if (!(o as Mesh).isMesh) return;
          const p = part(o.name);
          // attack props the clips switch on mid-move (Mega Diancie's six AttackStones) stay hidden whatever their name
          if (/attackstone/.test(p)) { o.visible = false; return; }
          if (!/^CusAnimVis_/.test(o.name)) return;
          // effect meshes (Mega Gallade's slash arc: EffSkin) only show during an attack
          if (/offset|aura|^faceb$|^eff/.test(p)) o.visible = false;
          else if (/close/.test(p) && [p.replace(/closed?/, 'open'), p.replace(/closed?/, ''), p.replace(/closed?/, 'normal')].some((t) => t !== p && parts.has(t))) o.visible = false;
          // numbered alternates: the 2nd, 3rd... of a part hide when its 1st exists (Mega Gallade's RArm2 / RMantle2)
          else { const mm = /^(.*?)([2-9])$/.exec(p); if (mm && parts.has(mm[1] + '1')) o.visible = false; }
        });
      }
      else if (sp.textures) await applyHomeMaps(gltf.scene, sp.textures, false);
    }
    const [customData, customGlb, gfData] = await Promise.all([customP, customGlbP, gfP]);
    const custom = sp.home ? bindGameFreakClips(customData, gltf.scene) : customGlb;
    const gf = bindGameFreakClips(gfData, gltf.scene);
    const far = farBones(gltf.scene);
    const extra = custom.map((c) => {
      const k = c.clone();
      k.tracks = k.tracks.filter((t) => !far.has(t.name.slice(0, t.name.lastIndexOf('.'))) && !/model_skeleton/.test(t.name) && !t.name.endsWith('.scale'));
      return k;
    });
    const clips = [...gltf.animations, ...gf, ...extra];
    pinLoops(clips); liftLoops(gltf.scene, clips);
    return { sp, gltf, clips };
  })();
  const mine = p;
  p.then((a) => { if (speciesCache.get(id) === mine) { settled.set(id, a); trimCaches(); } }, () => { speciesCache.delete(id); if (urlsOf.get(id) === urls) urlsOf.delete(id); });
  speciesCache.set(id, p);
  return p;
}

export interface Model {
  sp: Species;
  root: Group;          // feet at y = 0, faces +Z; scale = species height
  body: Object3D;       // pivot at the feet: lean, squash, lift
  spin: Object3D;       // pivot at mid-height: flips and rolls
  anim: AnimationController;
  eyes: EyeController;
  fx: ToonFx;
  height: number;
  radius: number;       // footprint radius in metres (idle pose)
  flying: boolean;      // the idle hovers (Charizard, Pidgeot, Gyarados)
}

/** May this species hover off the floor? Mirrors battle.js grounded(): Flying type or Levitate; plus the roster's true
 *  floaters (no legs to stand on: Gastly, Koffing, Magnemite...) and Flowery. */
function canHover(sp: Species) {
  if (sp.id === 'flowery') return true;
  const d = (globalThis as { DEX?: { species: Record<string, { types?: string[]; abilities?: Record<string, string> | string[] }> } }).DEX?.species?.[sp.id];
  if (d && (d.types?.includes('Flying') || Object.values(d.abilities ?? {}).includes('Levitate'))) return true;
  return sp.arch === 'floater' || sp.arch === 'buzz' || sp.arch === 'flyer';
}

/* A Mega's HOME rip has Idle and the two attacks only: it borrows every other clip its base form's model has (roar, walk,
   run, hurt, faint, sleep, specials...), retargeted onto its own skeleton (anim/borrow.ts), with per-Mega fixes from
   src/data/mega-anim.json. Once per Mega, shared by every copy. */
type MegaFix = { skip?: string[]; replace?: string[]; drop?: string[]; map?: Record<string, string>; rot?: Record<string, [number, number, number]> };
// src/data/mega-anim.json plus any src/data/mega-anim/*.json (one per checking pass: no two writers share a file)
const fixFiles = import.meta.glob('../data/mega-anim/*.json', { eager: true, import: 'default' }) as Record<string, Record<string, MegaFix>>;
export const MEGA_FIX: Record<string, MegaFix> = Object.assign({}, megaAnim as unknown as Record<string, MegaFix>, ...Object.values(fixFiles));
const borrowed = new Map<string, Promise<AnimationClip[]>>();
const clipName = (c: AnimationClip) => c.name.split('|').pop()!;
function megaClips(id: string, own: AnimationClip[]): Promise<AnimationClip[]> {
  const base = MEGA_BASE[id], name = clipName, fix = MEGA_FIX[id] ?? {};
  const have = new Set(own.map(name).filter((n) => !(fix.replace ?? []).includes(n)));
  if (!base) return Promise.resolve([]);
  let p = borrowed.get(id);
  if (!p) {
    p = Promise.all([loadSpecies(id), loadSpecies(base)])
      .then(([m, b]) => borrowClips(b.gltf.scene, b.clips.filter((c) => { const n = name(c); return !have.has(n) && n !== 'Blink' && (/[?&]noskip/.test(location.search) || !(fix.skip ?? []).includes(n)); })   /* ?noskip (dev): borrow skipped clips anyway, to re-check them */, m.gltf.scene, fix, { base: b.clips.find((c) => name(c) === 'Idle'), mega: m.clips.find((c) => name(c) === 'Idle') }))
      .catch((e) => { console.warn('mega clips', id, e); return [] as AnimationClip[]; });
    borrowed.set(id, p);
  }
  return p;
}

/** for the lab's Mega check (lab.html?megas): a Mega's base form id */
export const megaBaseOf = (id: string) => MEGA_BASE[id];

/** An independent, toon-shaded copy at game height with its own skeleton, mixer, face and battle values. */
export async function spawnModel(id: string, height?: number): Promise<Model> {
  if (!speciesById(id)) return dollModel(id, height ?? 1.1);
  hold(id, 1);   // its species stays cached while this copy is made and out (disposeModel lets go)
  try {
    const m = await spawnCopy(id, height);
    m.root.userData.held = id;
    return m;
  } catch (e) { hold(id, -1); throw e; }
}
async function spawnCopy(id: string, height?: number): Promise<Model> {
  const { sp, gltf, clips } = await loadSpecies(id);
  const model = cloneSkinned(gltf.scene);
  // a copy owns only the materials whose maps its face moves (the eye and mouth atlases EyeController scrolls): every other
  // material, and its textures, is the species' own, shared by all its copies (perf-audit P3 / P11: per-copy materials built
  // their shaders and uploaded their textures again for every copy). Flash, tint, rim and fade are per copy through
  // mesh.userData.toon (toon.ts, charfx.ts).
  let face = faceMats.get(gltf.scene);
  if (!face) faceMats.set(gltf.scene, (face = EyeController.faceMaterials(gltf.scene)));
  const copies = new Map<Material, Material>();
  const own = (m: Material) => (!face.has(m) ? m : copies.get(m) ?? copies.set(m, cloneMat(m)).get(m)!);
  model.traverse((o) => { const mesh = o as Mesh; if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material); });
  const fx = toonifyCharacter(model, (name) => fxFor(sp.dex, name));
  // the eyes and mouth lie on the head, whose own shadow covers theirs: they cast none, so the shadow map has no shader of
  // this copy's own to build (three makes one per material there) and a fight start builds nothing for them
  model.traverse((o) => { const mesh = o as Mesh; if (mesh.isMesh && materials(mesh).some((m) => m.userData.ownCopy)) mesh.castShadow = false; });
  const extra = await megaClips(id, clips), lent = new Set(extra.map(clipName));
  const anim = new AnimationController(model, extra.length ? [...clips.filter((c) => !lent.has(clipName(c))), ...extra] : clips);
  if (anim.idleName) { anim.play(anim.idleName); anim.mixer.update(0); }
  model.updateMatrixWorld(true);
  const H = height ?? sp.height;
  const box = new Box3().setFromObject(model, true), size = box.getSize(new Vector3());
  model.scale.setScalar(H / size.y);
  model.updateMatrixWorld(true);
  const b2 = new Box3().setFromObject(model, true);
  // HOME rigs stand on Game Freak's Origin (y = 0): a flyer's idle keeps its feet above it (Charizard +0.18 of its
  // height, Pidgeot +0.29, Gyarados +0.35). Keep that hover, capped so the body stays near the sim's footprint.
  // Pokemon-3D-api models stand on their lowest point: floaters (tools/build-roster.mjs) hover by their archetype instead
  // (SV flyers / floaters whose idle keeps their feet on Game Freak's origin get the same lift)
  const lift = { flyer: 0.35, buzz: 0.32, floater: 0.25, fish: 0.24 } as Record<string, number>;
  // Flowery floats through his whole fight: his clips carry their own hover, like the HOME / SV flyers
  // Only what the sim lets fly may hover (battle.js grounded(): Flying type or Levitate), plus true floaters (Gastly,
  // Koffing...) and Flowery. HOME swimmers idle in a water bob (Lapras, Magikarp) and stand on the floor on land.
  const air = canHover(sp);
  let hover = !air ? 0 : sp.home || sp.sv || sp.id === 'flowery' ? Math.min(Math.max(0, b2.min.y), 0.2 * H) : sp.p3d && sp.float ? (lift[sp.arch ?? ''] ?? 0.16) * H : anim.current?.getClip().userData.flying ? 0.12 * H : 0;
  if (air && sp.sv && sp.float && hover < 0.05 * H && lift[sp.arch ?? '']) hover = lift[sp.arch!] * 0.8 * H;
  const flying = hover > 0.05 * H;
  model.position.y = -b2.min.y + hover;
  // some Pokemon-3D-api files put the mesh far from their origin (Tinkatink 4 body heights to the side, Hattrem nearly 10):
  // stand those over the sim position
  const cx = (b2.min.x + b2.max.x) / 2, cz = (b2.min.z + b2.max.z) / 2;
  if (sp.p3d && Math.hypot(cx, cz) > 0.3 * H) { model.position.x -= cx; model.position.z -= cz; }
  const s2 = b2.getSize(new Vector3());
  // root (sim position + yaw) > body (pivot at the feet: lean, squash, lift) > spin (pivot at the middle: flips, rolls)
  const inner = new Group(); inner.position.y = -H * 0.5; inner.add(model);
  const spin = new Group(); spin.name = 'spin'; spin.position.y = H * 0.5; spin.add(inner);
  const body = new Group(); body.name = 'body'; body.add(spin);
  const root = new Group(); root.name = sp.id; root.add(body);
  return { sp, root, body, spin, anim, eyes: new EyeController(model), fx, height: H, radius: Math.max(s2.x, s2.z) * 0.5, flying };
}

/** The team builder's practice target (the sim's Substitute doll): a plush stand-in built from primitives. */
function dollModel(id: string, H: number): Model {
  const fabric = new MeshStandardMaterial({ color: 0xe8d6a8 }), seam = new MeshStandardMaterial({ color: 0x6b5236 }), dark = new MeshStandardMaterial({ color: 0x1c1410 });
  for (const m of [fabric, seam, dark]) m.userData.ownCopy = true;   // made for this doll: freed with it (disposeModel)
  const model = new Group();
  const add = (g: BufferGeometry, m: Material, x: number, y: number, z: number, rx = 0, rz = 0) => { const o = new Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; model.add(o); return o; };
  add(new CapsuleGeometry(0.3, 0.32, 6, 16), fabric, 0, 0.47, 0);                       // body
  add(new SphereGeometry(0.3, 20, 14), fabric, 0, 1.02, 0.02);                           // head
  for (const s of [-1, 1]) {
    add(new ConeGeometry(0.09, 0.34, 10), fabric, s * 0.17, 1.35, 0, 0, -s * 0.45);      // ears
    add(new SphereGeometry(0.035, 8, 6), dark, s * 0.1, 1.06, 0.29);                     // button eyes
    add(new CapsuleGeometry(0.08, 0.16, 4, 8), fabric, s * 0.34, 0.55, 0.04, 0, s * 0.7); // arms
    add(new CapsuleGeometry(0.09, 0.08, 4, 8), fabric, s * 0.15, 0.12, 0.08, Math.PI / 2); // feet
  }
  add(new TorusGeometry(0.29, 0.012, 6, 28), seam, 0, 0.6, 0, Math.PI / 2);            // stitched waist
  const box = new Box3().setFromObject(model);
  model.scale.setScalar(H / (box.max.y - box.min.y));
  const fx = toonifyCharacter(model);
  const inner = new Group(); inner.position.y = -H * 0.5; inner.add(model);
  const spin = new Group(); spin.name = 'spin'; spin.position.y = H * 0.5; spin.add(inner);
  const body = new Group(); body.name = 'body'; body.add(spin);
  const root = new Group(); root.name = id; root.add(body);
  return { sp: { id, dex: '000', height: H }, root, body, spin, anim: new AnimationController(model, []), eyes: new EyeController(model), fx, height: H, radius: 0.32, flying: false };
}

/** per species (its glTF scene): the materials each copy owns (EyeController.faceMaterials) */
const faceMats = new WeakMap<Object3D, Set<Material>>();

function cloneMat(m: Material): Material {
  const c = m.clone() as MeshStandardMaterial;
  const src = m as MeshStandardMaterial;
  if (src.map) { c.map = src.map.clone(); c.map.userData = { ...src.map.userData, ownCopy: true }; c.map.needsUpdate = true; } // EyeController scrolls offsets per copy
  c.userData = { ...src.userData, ownCopy: true };
  return c;
}

/* HOME sheets onto the shipped materials. Most HOME sheets are half-width and the game samples them at U scale 2 with
   mirrored repeat: decided per texture from the shipped map's aspect. The HOME rig (Exeggutor) has no shipped maps and
   carries HOME's own UVs, so its sheets map 1:1 unless they are half-width (then mirrored x2). */
async function applyHomeMaps(root: Object3D, maps: Record<string, string>, homeRig: boolean) {
  const jobs: Promise<void>[] = [];
  root.traverse((o) => {
    if (!(o as Mesh).isMesh) return;
    for (const m of materials(o as Mesh) as MeshStandardMaterial[]) {
      const src = maps[m.name];
      if (!src || m.userData.home || (!m.map && !homeRig)) continue;
      m.userData.home = src;
      const old = m.map;
      jobs.push(texLoader.loadAsync(`${BASE}${src}`).then((t) => {
        t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = ANISO;
        const img = t.image as HTMLImageElement;
        let doubled: boolean;
        if (old) { t.channel = old.channel; const a = (i: { width: number; height: number }) => i.width / i.height; doubled = Math.abs(a(old.image as HTMLImageElement) - 2 * a(img)) < 0.01; old.dispose(); }
        else doubled = /Body/.test(src) && img.width * 2 === img.height; // HOME half-width body sheets
        t.wrapS = doubled ? MirroredRepeatWrapping : RepeatWrapping; t.wrapT = RepeatWrapping;
        t.repeat.set(doubled ? 2 : 1, 1);
        m.map = t;
        if (homeRig) { m.color.set(1, 1, 1); m.metalness = 0; }
        m.needsUpdate = true;
      }));
    }
  });
  await Promise.all(jobs);
}

interface HomeBind {
  tex: string | null; uvIndex: number; scale: [number, number]; offset: [number, number]; colorBaseU: number | null;
  cull: number | null; blend: number; cutoff: number | null;
  color?: [number, number, number]; // no sheet shipped (Charizard's fire masks): flat colour, > 1 so the bloom catches it
  layer1: null | { tex: string; uvIndex: number | null; scale: [number, number]; offset: [number, number]; base: [number, number]; priority: number | null; overLerp: number | null };
}
/* HOME rig materials from their Unity .mat (PokeSolo's binder): which sheet, UV scale [2,1] with MIRRORED U (one half
   of the sheet serves both sides of the body), the eye atlas column offset, cull mode, opaque vs cutout (opaque
   ignores alpha: Game Freak keeps other masks there), and the iris layer composited over the sclera. */
const blackCache = new WeakMap<object, boolean>();
/** Is a texture image (nearly) all black? Sampled once per image at 8x8. */
function isBlack(img: CanvasImageSource) {
  const hit = blackCache.get(img as object); if (hit !== undefined) return hit;
  const c = document.createElement('canvas'); c.width = c.height = 8;
  const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, 8, 8);
  const d = x.getImageData(0, 0, 8, 8).data; let s = 0;
  for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
  const black = s / (64 * 3) < 10;
  blackCache.set(img as object, black);
  return black;
}
const glassCache = new WeakMap<object, boolean>();
/** Is a sheet's alpha a see-through level rather than a cutout mask? (nearly every texel between 0.15 and 0.85, sampled once
 *  per image at 32x32). HOME flags some gel and wing sheets alpha-tested (blend 1) whose alpha is a flat 0.35 / 0.66: cut at
 *  0.5 the whole of Reuniclus' gel went (only its grey core drew), and Beedrill's, Yanma's and Ribombee's wings with it. */
function seeThrough(img: CanvasImageSource) {
  const hit = glassCache.get(img as object); if (hit !== undefined) return hit;
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, 32, 32);
  const d = x.getImageData(0, 0, 32, 32).data; let mid = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 38 && d[i] < 217) mid++;
  const glass = mid / 1024 >= 0.9;
  glassCache.set(img as object, glass);
  return glass;
}

// glow colour for HOME light parts by the species' type (Magcargo's lava orange, Chinchou's lures yellow, ghosts violet)
// in priority order (Chinchou is Water / Electric: its lures glow electric); kept near 1 so the bloom tints instead of whitening
const GLOW: [string, [number, number, number]][] = [['Fire', [1.25, 0.32, 0.06]], ['Electric', [1.2, 1.0, 0.2]], ['Ghost', [0.7, 0.35, 1.2]], ['Psychic', [1.2, 0.45, 1.0]], ['Fairy', [1.25, 0.6, 1.0]], ['Dragon', [0.6, 0.5, 1.25]], ['Poison', [0.85, 0.35, 1.15]], ['Grass', [0.6, 1.25, 0.3]], ['Ice', [0.55, 1.0, 1.3]], ['Water', [0.35, 0.9, 1.3]]];
function glowFor(sp: Species): [number, number, number] {
  const types = (globalThis as { DEX?: { species: Record<string, { types?: string[] }> } }).DEX?.species?.[sp.id]?.types ?? [];
  for (const [t, c] of GLOW) if (types.includes(t)) return c;
  return [1.5, 1.35, 0.7];
}

async function applyHomeBinding(root: Object3D, bind: Record<string, HomeBind>, glow: [number, number, number] = [1.5, 1.35, 0.7]) {
  const imgs = new Map<string, Promise<Texture>>();
  const load = (p: string) => imgs.get(p) ?? imgs.set(p, texLoader.loadAsync(`${BASE}${p}`)).get(p)!;
  const prep = (t: Texture, ch: number) => { t.colorSpace = SRGBColorSpace; t.flipY = false; t.wrapS = MirroredRepeatWrapping; t.wrapT = RepeatWrapping; t.channel = ch; t.anisotropy = ANISO; t.needsUpdate = true; return t; };
  // one prepared texture per sheet and placement, shared by every material that samples it so (perf-audit P11): three gives
  // each Texture object its own GPU copy, upload and mips, and Venusaur's 8 materials on 4 sheets made 8. Nothing moves these
  // per material: the face maps a copy scrolls are its own clones (cloneMat), the iris layer's transform is the material's
  const ready = new Map<string, Texture>();
  const shared = (key: string, make: () => Texture) => ready.get(key) ?? ready.set(key, make()).get(key)!;
  const jobs: Promise<void>[] = [];
  root.traverse((o) => {
    if (!(o as Mesh).isMesh) return;
    for (const m of materials(o as Mesh) as MeshStandardMaterial[]) {
      const b = bind[m.name];
      if (b?.color && !m.userData.home) { m.userData.home = true; m.map = null; m.color.setRGB(...b.color); m.metalness = 0; m.roughness = 1; continue; }
      if (!b?.tex || m.userData.home) continue;
      m.userData.home = true;
      jobs.push((async () => {
        const src = await load(b.tex!);
        // HOME lights (Chinchou / Lanturn lures, glow orbs) are blended parts with an all-black colour map: their colour
        // comes from shader emission the bake doesn't carry. Draw them as a warm glow the bloom picks up, not black.
        if (b.blend >= 2 && isBlack(src.image as CanvasImageSource)) { m.map = null; m.color.setRGB(...glow); m.metalness = 0; m.roughness = 1; m.transparent = false; m.needsUpdate = true; return; }
        const eye = /Eye/i.test(m.name) && /Eye[A-C]?_col/.test(b.tex!);
        const t = shared(`${b.tex}|${b.uvIndex | 0}|${b.scale}|${b.offset}|${eye}`, () => {
          const t = prep(src.clone(), b.uvIndex | 0);
          t.repeat.set(b.scale[0], b.scale[1]); t.offset.set(b.offset[0], b.offset[1]);
          t.userData.baseOffset = [b.offset[0], b.offset[1]];
          t.userData.eye = eye;
          return t;
        });
        m.map = t; m.color.set(1, 1, 1); m.metalness = 0; m.roughness = 0.85;
        m.side = b.cull === 0 ? DoubleSide : b.cull === 1 ? BackSide : FrontSide;
        if (b.blend === 1 && seeThrough(src.image as CanvasImageSource)) { m.transparent = true; m.alphaTest = 0; }
        else if (b.blend === 1) { m.alphaTest = b.cutoff ?? 0.5; m.transparent = false; }
        else if (b.blend >= 2) { m.transparent = true; m.alphaTest = 0; }
        else { m.transparent = false; m.alphaTest = 0; }
        if (b.layer1) {
          const L = b.layer1, lch = (L.uvIndex ?? 0) || (b.uvIndex | 0), lsrc = await load(L.tex);
          const l = shared(`${L.tex}|${lch}|layer`, () => prep(lsrc.clone(), lch));
          m.userData.layer1 = { map: l, xf: [L.scale[0], L.scale[1], L.base[0] + L.scale[0] * L.offset[0], L.base[1] + L.scale[1] * L.offset[1]], amount: L.overLerp ?? 1, under: L.priority === 1 };
        }
        m.needsUpdate = true;
      })());
    }
  });
  await Promise.all(jobs);
}

/* Game Freak meshes are one primitive per material, stitched by position only; Draco quantises each primitive apart,
   so border vertices drift (hairline cracks) and normals split. Snap smaller siblings' border vertices onto the largest. */
const WELD = ['position', 'normal', 'skinIndex', 'skinWeight'];
function weldSeams(root: Object3D) {
  const siblings = new Map<Object3D, Mesh[]>();
  root.traverse((o) => { const m = o as Mesh; if (m.isMesh && m.parent) (siblings.get(m.parent) ?? siblings.set(m.parent, []).get(m.parent)!).push(m); });
  for (const meshes of siblings.values()) {
    if (meshes.length < 2) continue;
    meshes.sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count);
    const ref = meshes[0].geometry, rp = ref.attributes.position;
    ref.computeBoundingBox();
    const eps = ref.boundingBox!.getSize(new Vector3()).length() * 0.002;
    const cell = (v: number) => Math.round(v / eps);
    const grid = new Map<string, number[]>();
    for (let i = 0; i < rp.count; i++) { const k = `${cell(rp.getX(i))},${cell(rp.getY(i))},${cell(rp.getZ(i))}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(i); }
    for (const mesh of meshes.slice(1)) {
      // skin indices only mean the same bones within one skeleton (Charizard's fire meshes each have their own)
      if ((mesh as SkinnedMesh).skeleton !== (meshes[0] as SkinnedMesh).skeleton) continue;
      const g = mesh.geometry, p = g.attributes.position;
      let welded = 0;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        let best = -1, bestD = eps * eps;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++)
          for (const j of grid.get(`${cell(x) + dx},${cell(y) + dy},${cell(z) + dz}`) ?? []) {
            const d = (rp.getX(j) - x) ** 2 + (rp.getY(j) - y) ** 2 + (rp.getZ(j) - z) ** 2;
            if (d < bestD) { bestD = d; best = j; }
          }
        if (best < 0) continue;
        for (const name of WELD) { const a = g.attributes[name], b = ref.attributes[name]; if (a && b) for (let c = 0; c < a.itemSize; c++) a.setComponent(i, c, b.getComponent(best, c)); }
        welded++;
      }
      if (welded) for (const name of WELD) if (g.attributes[name]) g.attributes[name].needsUpdate = true;
    }
  }
}

// Bones parked wildly far from the body (Game Freak hides parts ~300k units away): their custom-clip tracks are dropped.
function farBones(root: Object3D): Set<string> {
  root.updateMatrixWorld(true);
  const bones: Object3D[] = [];
  root.traverse((o) => { if ((o as Object3D & { isBone?: boolean }).isBone) bones.push(o); });
  const pos = bones.map((b) => b.getWorldPosition(new Vector3()));
  const mid = (k: 'x' | 'y' | 'z') => pos.map((p) => p[k]).sort((a, b) => a - b)[pos.length >> 1] ?? 0;
  const centre = new Vector3(mid('x'), mid('y'), mid('z'));
  const d = pos.map((p) => p.distanceTo(centre));
  const typical = [...d].sort((a, b) => a - b)[d.length >> 1] || 1;
  return new Set(bones.filter((_, i) => d[i] > 50 * typical).map((b) => b.name));
}

/* A Blender walk / run is floor-locked to Ultimate Pokemon's ground, but a HOME flyer's idle hovers above Game Freak's
   Origin (Gyarados +0.35 of its height), so walking dropped it into the floor and stopping popped it back up. Measure
   each loop's lowest point against the idle's (skinned bounds over the cycle) and keep the difference, as a fraction
   of the idle's height, in clip.userData.lift; the AnimationController blends it and MonView raises the body by it. */
/* Game Freak walk / run cycles carry root motion: the Origin bone travels forward through the cycle (Sandshrew's run
   1.2 m, about two body lengths) and snaps back when it loops - the sim already moves the body, so in battle it surged
   ahead and jumped back every stride. Pin the travel: any position track whose x or z runs one way through the whole
   cycle (end - start most of its range) is held at its start. Bobs and sways (which come back) are left alone. */
function pinLoops(clips: AnimationClip[]) {
  for (const c of clips) {
    if (c.userData.pinned || !/(Walk|Run)/i.test(c.name)) continue;
    c.userData.pinned = true;
    for (const t of c.tracks) {
      if (!t.name.endsWith('.position') || t.values.length < 6) continue;
      const v = t.values, n = v.length / 3;
      for (const k of [0, 2]) {
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < n; i++) { lo = Math.min(lo, v[i * 3 + k]); hi = Math.max(hi, v[i * 3 + k]); }
        if (hi - lo > 1e-4 && Math.abs(v[(n - 1) * 3 + k] - v[k]) > 0.6 * (hi - lo)) for (let i = 1; i < n; i++) v[i * 3 + k] = v[k];
      }
    }
  }
}

function liftLoops(scene: Object3D, clips: AnimationClip[]) {
  const idle = clips.find((c) => /idle/i.test(c.name)), loops = clips.filter((c) => /(^|\|)(Walk|Run)_Loop$/.test(c.name));
  if (!idle || !loops.length || idle.userData.liftDone) return;
  idle.userData.liftDone = true;
  const mixer = new AnimationMixer(scene), box = new Box3();
  const span = (clip: AnimationClip) => {
    const a = mixer.clipAction(clip).play();
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 8; k++) {
      a.time = (k / 8) * clip.duration; mixer.update(0); scene.updateMatrixWorld(true);
      box.setFromObject(scene, true); lo = Math.min(lo, box.min.y); hi = Math.max(hi, box.max.y);
    }
    a.stop();
    return [lo, hi];
  };
  const [lo, hi] = span(idle);
  for (const c of loops) c.userData.lift = (lo - span(c)[0]) / Math.max(1e-6, hi - lo);
  mixer.stopAllAction(); mixer.uncacheRoot(scene); scene.updateMatrixWorld(true);
}

/** Free a spawned copy: its draws, and its own materials (and their blended fade twins) with the textures cloned for them.
 *  The species' shared materials stay for its next copy. */
export function disposeModel(m: Model) {
  m.anim.dispose();
  releaseDraws(m.root);   // the ink and shadow passes' draws too (toon.ts)
  const seen = new Set<Material>();
  m.root.traverse((o) => {
    const mesh = o as Mesh; if (!mesh.isMesh) return;
    const all = [...materials(mesh), ...[mesh.userData.fadeMat, mesh.userData.solidMat].flat().filter(Boolean)] as Material[];
    for (const mt of all) {
      if (seen.has(mt) || !mt.userData.ownCopy) continue;
      seen.add(mt);
      const map = (mt as MeshStandardMaterial).map as Texture | null;
      if (map?.userData.ownCopy) map.dispose();
      mt.dispose();
    }
  });
  m.root.removeFromParent();
  const h = m.root.userData.held as string | undefined;
  if (h) { m.root.userData.held = undefined; hold(h, -1); }
}
