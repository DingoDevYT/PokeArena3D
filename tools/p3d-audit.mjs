// Audit the Pokemon-3D-api regular models (Draco GLBs) without loading meshes: clips, skin, size, textures.
//   node tools/p3d-audit.mjs [dir]   -> tools/src/p3d-audit.json + a summary
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const DIR = process.argv[2] ?? path.join(os.homedir(), 'Downloads', 'Pokemon3D-assets', 'models', 'opt', 'regular');
const OUT = path.join(import.meta.dirname, 'src', 'p3d-audit.json');

function glbJson(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('not glb');
  const len = b.readUInt32LE(12);
  return { j: JSON.parse(b.subarray(20, 20 + len).toString('utf8')), bytes: b.length };
}

const rows = {};
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.glb'))) {
  const key = f.slice(0, -4);
  try {
    const { j, bytes } = glbJson(path.join(DIR, f));
    let tris = 0, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const m of j.meshes ?? []) for (const p of m.primitives) {
      const idx = p.indices != null ? j.accessors[p.indices].count : j.accessors[p.attributes.POSITION].count;
      tris += idx / 3;
      const a = j.accessors[p.attributes.POSITION];
      if (a.min) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], a.min[i]); hi[i] = Math.max(hi[i], a.max[i]); }
    }
    const clips = (j.animations ?? []).map((a) => {
      let dur = 0;
      for (const s of a.samplers) { const inp = j.accessors[s.input]; if (inp.max) dur = Math.max(dur, inp.max[0]); }
      return [a.name ?? '', +dur.toFixed(2)];
    });
    rows[key] = {
      bytes, tris: Math.round(tris), clips, skins: (j.skins ?? []).length, bones: (j.skins ?? []).reduce((n, s) => n + s.joints.length, 0),
      textures: (j.images ?? []).length, meshSize: hi[0] > lo[0] ? hi.map((v, i) => +(v - lo[i]).toFixed(3)) : null,
      ext: j.extensionsUsed ?? [], gen: j.asset?.generator ?? '',
    };
  } catch (e) { rows[key] = { error: e.message }; }
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(rows));

const all = Object.entries(rows), ok = all.filter(([, r]) => !r.error);
const withClips = ok.filter(([, r]) => r.clips.length), skinned = ok.filter(([, r]) => r.skins);
const names = {};
for (const [, r] of withClips) for (const [n] of r.clips) { const k = n.toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(' ').slice(-2).join(' '); names[k] = (names[k] ?? 0) + 1; }
const tris = ok.map(([, r]) => r.tris).sort((a, b) => a - b), q = (p) => tris[Math.floor(p * (tris.length - 1))];
console.log(`files ${all.length}, unreadable ${all.length - ok.length}, skinned ${skinned.length}, with clips ${withClips.length}`);
console.log(`triangles p10 ${q(0.1)} p50 ${q(0.5)} p90 ${q(0.9)}`);
console.log('clip count histogram', Object.entries(withClips.reduce((h, [, r]) => (h[r.clips.length] = (h[r.clips.length] ?? 0) + 1, h), {})).slice(0, 25));
console.log('common clip names', Object.entries(names).sort((a, b) => b[1] - a[1]).slice(0, 40));
console.log('generators', Object.entries(ok.reduce((h, [, r]) => (h[r.gen] = (h[r.gen] ?? 0) + 1, h), {})).slice(0, 10));
