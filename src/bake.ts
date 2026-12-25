// Dev tool (bake.html): renders the HD trainer avatars from the LGPE trainer models with the game's toon look and saves
// them into public/assets/hd/trainer/<id>.png through the dev server. ?id=red bakes one; ?save=0 previews only.
// Afterwards: node tools/import-ui.mjs (points the UI's avatar table at them). bake.html?looks: the same busts of creator
// looks (bakeLook below).
import { Bone, Box3, Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Quaternion, RenderPipeline, Scene, Vector3, type Mesh, type Object3D, type SkinnedMesh } from 'three/webgpu';
import { toonOutlinePass, vec4, vibrance } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { createRenderer } from './engine/renderer';
import { toonifyProp, materials } from './engine/toon';
import trainers from './data/hd-trainers.json';
import { AvatarBody } from './avatar/assemble';
import type { Look } from './avatar/types';

const SIZE = 512;
const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const R = await createRenderer(canvas);
const renderer = R.renderer;
renderer.setPixelRatio(1); renderer.setSize(SIZE, SIZE, false);
renderer.setClearColor(0x000000, 0);
const scene = new Scene();
scene.add(new HemisphereLight(0xa3b9f5, 0xdcb898, 1.7));
const sun = new DirectionalLight(0xfff0d8, 2.2); sun.position.set(-3, 5, 4); scene.add(sun);
const rim = new DirectionalLight(0xcfe0ff, 1.1); rim.position.set(3, 2, -4); scene.add(rim);
const cam = new PerspectiveCamera(20, 1, 0.05, 100);
// the game's ink outlines + toon colour, but keeping the pass's alpha so the background stays transparent
const pass = toonOutlinePass(scene, cam, new Color(0.07, 0.05, 0.1), 0.0045, 1);
const col = pass.getTextureNode('output');
const pipeline = new RenderPipeline(renderer);
pipeline.outputNode = vec4(vibrance(col.rgb, 0.15), col.a);
const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/'));
const log = document.getElementById('log')!, sheet = document.getElementById('sheet')!;

/** Rotate a bone about a world-space axis (keeps the rest of the chain attached). */
function turnWorld(b: Object3D, axis: Vector3, ang: number) {
  const pw = new Quaternion(), bw = new Quaternion();
  b.parent!.getWorldQuaternion(pw); b.getWorldQuaternion(bw);
  const next = new Quaternion().setFromAxisAngle(axis, ang).multiply(bw);
  b.quaternion.copy(pw.invert().multiply(next));
  b.updateMatrixWorld(true);
}

async function bake(t: { id: string; name: string; glb: string }) {
  const g = await loader.loadAsync(`/ext/converted/${t.glb}.glb`);
  const root = g.scene;
  // LGPE vertex colours are shading data, not colour
  root.traverse((o) => { const m = o as Mesh; if (m.isMesh) for (const mat of materials(m)) (mat as { vertexColors: boolean }).vertexColors = false; });
  toonifyProp(root, { outline: true });
  scene.add(root);
  root.updateMatrixWorld(true);
  const bones: Record<string, Bone> = {};
  root.traverse((o) => { if ((o as Bone).isBone) bones[o.name] = o as Bone; });
  // T-pose arms down to the sides
  const X = new Vector3(0, 0, 1);
  if (bones.LArm) turnWorld(bones.LArm, X, -1.15);
  if (bones.RArm) turnWorld(bones.RArm, X, 1.15);
  root.traverse((o) => { const s = o as SkinnedMesh; if (s.isSkinnedMesh) s.skeleton.update(); });
  const box = new Box3().setFromObject(root, true), H = box.max.y - box.min.y;
  const head = new Vector3();
  (bones.Head ?? bones.Neck)?.getWorldPosition(head);
  if (!bones.Head) head.set((box.min.x + box.max.x) / 2, box.max.y - H * 0.1, (box.min.z + box.max.z) / 2);
  // head and shoulders, a little from the right and above
  const frame = H * 0.42, centre = head.clone().add(new Vector3(0, H * 0.035, 0));
  const dist = frame / (2 * Math.tan((cam.fov * Math.PI) / 360));
  const dir = new Vector3(Math.sin(-0.38), 0.12, Math.cos(-0.38)).normalize();
  cam.position.copy(centre).addScaledVector(dir, dist); cam.lookAt(centre);
  cam.near = dist * 0.2; cam.far = dist * 4; cam.updateProjectionMatrix();
  for (let i = 0; i < 4; i++) { await new Promise((r) => requestAnimationFrame(r)); pipeline.render(); }
  pipeline.render();
  const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
  scene.remove(root);
  if (q.get('save') !== '0') await fetch(`/__bake?path=trainer/${t.id}.png`, { method: 'POST', body: blob });
  const f = document.createElement('figure'); const im = document.createElement('img'); im.src = URL.createObjectURL(blob);
  f.append(im, t.name); sheet.append(f);
  log.textContent = `baked ${t.id} (bones: ${Object.keys(bones).length}, H ${H.toFixed(2)})`;
}

/** The same bust of a creator look (src/avatar): people with no Let's Go model of their own, who wear a look at the
 *  arena's edge (the adventure's cast, the fighters who stand in as a Let's Go character). Relaxed pose, framed and lit as
 *  above; the PNG goes back to the caller (bake.html?looks: window.bakeLook(look), which also shows it on the sheet). */
async function bakeLook(look: Look, name = '') {
  const av = await AvatarBody.create(look);
  scene.add(av.root);
  av.setPose('relaxed'); av.face.hold = 0; av.update(0);
  av.root.updateMatrixWorld(true);
  const H = av.height, head = av.locator('Head')!.getWorldPosition(new Vector3());
  const frame = H * 0.42, centre = head.clone().add(new Vector3(0, H * 0.035, 0));
  const dist = frame / (2 * Math.tan((cam.fov * Math.PI) / 360));
  const dir = new Vector3(Math.sin(-0.38), 0.12, Math.cos(-0.38)).normalize();
  cam.position.copy(centre).addScaledVector(dir, dist); cam.lookAt(centre);
  cam.near = dist * 0.2; cam.far = dist * 4; cam.updateProjectionMatrix();
  await renderer.compileAsync(scene, cam);
  // timers, not animation frames: the page may be hidden
  for (let i = 0; i < 4; i++) { av.update(0); pipeline.render(); await new Promise((r) => setTimeout(r, 30)); }
  pipeline.render();
  const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
  av.dispose();
  const f = document.createElement('figure'); const im = document.createElement('img'); im.src = URL.createObjectURL(blob);
  f.append(im, name); sheet.append(f);
  return blob;
}

if (q.has('looks')) {
  (window as unknown as { bakeLook: typeof bakeLook }).bakeLook = bakeLook;
  log.textContent = 'ready: window.bakeLook(look, name)';
} else {
  const list = q.get('id') ? trainers.filter((t) => t.id === q.get('id')) : trainers;
  for (const t of list) { try { await bake(t); } catch (e) { console.error(t.id, e); log.textContent = `${t.id} failed: ${e}`; } }
  log.textContent = `done: ${list.length}`;
  (window as unknown as { bakeDone: boolean }).bakeDone = true;
}
