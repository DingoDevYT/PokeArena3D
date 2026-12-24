import { RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const BASE = import.meta.env.BASE_URL;
/** anisotropic filtering for every map: 8 on PC, 4 where the main pointer is a finger (phones and tablets: perf-audit P18) */
export const ANISO = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 4 : 8;
const tl = new TextureLoader();
const cache = new Map<string, Texture>();
/** Cached repeating sRGB texture from public/. */
export function tex(path: string, opts: { srgb?: boolean; repeat?: boolean } = {}): Texture {
  const key = path + (opts.srgb === false ? ':lin' : '');
  let t = cache.get(key);
  if (!t) {
    t = tl.load(BASE + path);
    if (opts.srgb !== false) t.colorSpace = SRGBColorSpace;
    if (opts.repeat !== false) t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = ANISO;
    cache.set(key, t);
  }
  return t;
}

const gl = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(`${BASE}draco/`));
const gcache = new Map<string, Promise<GLTF>>();
export function glb(path: string): Promise<GLTF> {
  let p = gcache.get(path);
  if (!p) { p = gl.loadAsync(BASE + path); p.catch(() => gcache.delete(path)); gcache.set(path, p); }
  return p;
}
