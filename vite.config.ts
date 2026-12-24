import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

// Dev-only helpers:
//  /ext/<path>  serves the user's PokeSolo LGPE assets read-only, so lab.html can browse them before any are copied in.
//  /__save?name=<file>.png  POST an image and it lands in reports/<file> (screenshots for review).
const EXT = process.env.POKESOLO_ASSETS ?? path.resolve(import.meta.dirname, '../PokeSolo/assets');   // dev-only art source, beside this project
function devTools(): Plugin {
  return {
    name: 'dev-tools',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/ext', (req, res) => {
        const rel = decodeURIComponent(new URL(req.url ?? '', 'http://x').pathname);
        const file = path.resolve(EXT, '.' + rel);
        if (!file.startsWith(path.resolve(EXT)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; res.end(); return; }
        res.setHeader('Content-Type', file.endsWith('.glb') ? 'model/gltf-binary' : file.endsWith('.json') ? 'application/json' : file.endsWith('.png') ? 'image/png' : 'application/octet-stream');
        fs.createReadStream(file).pipe(res);
      });
      server.middlewares.use('/__save', (req, res) => {
        const name = new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? '';
        const dest = path.resolve(root, 'reports', name);
        if (req.method !== 'POST' || !/\.(png|jpg|webp|json|txt)$/i.test(name) || !dest.startsWith(path.resolve(root, 'reports') + path.sep)) { res.statusCode = 400; res.end('bad'); return; }
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, Buffer.concat(chunks)); res.end('saved ' + name); });
      });
      // bake.html: rendered HD art lands in public/assets/hd/<path>.png
      server.middlewares.use('/__bake', (req, res) => {
        const rel = new URL(req.url ?? '', 'http://x').searchParams.get('path') ?? '';
        const base = path.resolve(root, 'public/assets/hd'), dest = path.resolve(base, rel);
        if (req.method !== 'POST' || !/^[\w/-]+\.png$/.test(rel) || !dest.startsWith(base + path.sep)) { res.statusCode = 400; res.end('bad'); return; }
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, Buffer.concat(chunks)); res.end('baked ' + rel); });
      });
    },
  };
}

/* Site weight (perf-audit P19): what the game never loads stays out of dist, so out of the 1 GB Pages site.
   - three's default Draco decoders: DRACOLoader names them with new URL('../libs/draco/...', import.meta.url), which copies
     ~1.3 MB into dist/assets, yet every loader here sets its own decoder path (public/draco/). The defaults become ''.
   - public files only the tools read: sim/core.js and sim/sprites.js (tools/sim-check.mjs, balance-check.mjs and
     terrain-check.mjs load both; import-ui.mjs reads sim/sprites.js) and the Let's Go props in arena/*.glb (nothing loads
     them; lab.html opens a GLB only from ?glb=). They stay in the repo. */
const NOT_DEPLOYED = ['sim/core.js', 'sim/sprites.js'];
function siteWeight(): Plugin {
  let outDir = '';
  return {
    name: 'site-weight',
    apply: 'build',
    enforce: 'pre',
    configResolved(c) { outDir = path.resolve(c.root, c.build.outDir); },
    transform(code, id) {
      if (!/[\\/]DRACOLoader\.js$/.test(id)) return null;
      const out = code.replace(/new URL\(\s*'\.\.\/libs\/draco\/[^']+',\s*import\.meta\.url\s*\)\.toString\(\)/g, "''");
      return out === code ? null : { code: out, map: null };
    },
    closeBundle() {
      for (const f of NOT_DEPLOYED) fs.rmSync(path.join(outDir, f), { force: true });
      const arena = path.join(outDir, 'arena');
      if (fs.existsSync(arena)) for (const f of fs.readdirSync(arena)) if (f.endsWith('.glb')) fs.rmSync(path.join(arena, f), { force: true });
    },
  };
}

const pages = ['index', 'lab', 'bake'].filter((p) => fs.existsSync(path.join(root, `${p}.html`)))
  .reduce<Record<string, string>>((all, p) => ({ ...all, [p]: path.join(root, `${p}.html`) }), {});

export default defineConfig({
  plugins: [devTools(), siteWeight()],
  build: { rollupOptions: { input: pages }, chunkSizeWarningLimit: 4000 },
  server: { port: 5190 },
});
