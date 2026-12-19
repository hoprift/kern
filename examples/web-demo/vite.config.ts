import { Server } from 'node:http';
import {exportMission} from '../../tools/forma-mission.ts';
// Keep the room implementation in Vite's config graph so edits restart the server.
import { attachRooms } from './rooms.ts';
import { cpSync, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const wasmPkg = fileURLToPath(
  new URL('../../crates/engine-wasm/pkg/engine_wasm.js', import.meta.url),
);

// Cross-origin isolation unlocks high-resolution performance.now()
// (5 µs instead of 100 µs) for the in-browser measurements.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

// Forma world packages are fetched at runtime (manifest, glb, json, js) and
// checked against manifest.hashes, so they must be served byte-for-byte.
// Vite transforms .js under its root, therefore the raw files get their
// own prefix: /forma-packs/<pack>/… in dev (middleware) and in the build
// (copied). Their forma-world.js is additionally bundled as a module via
// import.meta.glob so it shares the app's three.js instance.
const PACKS_PREFIX = '/forma-packs/';
const worldsDir = fileURLToPath(new URL('./worlds', import.meta.url));

async function setupRooms(http: unknown) {
  if (!(http instanceof Server)) return;
  await attachRooms(http);
}

function formaPacks(): Plugin {
  let outDir = 'dist';
  return {
    name: 'forma-packs',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use(PACKS_PREFIX, (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? '/').split('?')[0]).replace(/^\/+/, '');
        const file = normalize(join(worldsDir, rel));
        if (!file.startsWith(worldsDir) || !existsSync(file) || !statSync(file).isFile()) return next();
        const types: Record<string, string> = { '.json': 'application/json', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream' };
        res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        res.end(readFileSync(file));
      });
    },
    closeBundle() {
      if (existsSync(worldsDir)) cpSync(worldsDir, fileURLToPath(new URL(`./${outDir}${PACKS_PREFIX}`, import.meta.url)), { recursive: true });
    },
  };
}

export default defineConfig({
  plugins: [formaPacks(), {
    name: 'kern-local-rooms',
    configResolved(config) {
      config.server.fs.deny.push('**/*.sqlite', '**/*.sqlite-*')
    },
    configureServer(s) {
      let busy=false
      s.middlewares.use('/kern-forma',async(req,res)=>{
        const local=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress??'')
        if(!local||req.method!=='POST'||!/^((127\.0\.0\.1|localhost)(:\d+)?)$/.test(req.headers.host??'')||
            req.headers.origin!=='http://'+req.headers.host||req.headers['content-type']!=='application/json'){
          res.writeHead(403).end();return
        }
        if(busy){res.writeHead(429).end();return}
        busy=true
        res.setHeader('Content-Type','application/json')
        try{
          let body=''
          req.setEncoding('utf8')
          for await(const part of req){body+=part;if(body.length>4096)throw Error('Eingabe zu lang')}
          const {prompt,seconds,from}=JSON.parse(body)
          res.end(JSON.stringify(await exportMission(repoRoot,prompt,seconds,from)))
        }catch(e){res.writeHead(400).end(JSON.stringify({error:(e as Error).message}))}
        finally{busy=false}
      })
      return setupRooms(s.httpServer)
    },
    configurePreviewServer(s) { return setupRooms(s.httpServer) },
  }],
  resolve: {
    dedupe: ['three'],
    alias: {
      '@engine-wasm': wasmPkg,
      '@kern/renderer-three': fileURLToPath(new URL('../../packages/renderer-three/src/index.ts', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    // The wasm package lives outside this folder (crates/engine-wasm/pkg).
    fs: { allow: [repoRoot] },
    headers: isolation,
  },
  preview: { headers: isolation },
  build: {
    target: 'es2022',
    rolldownOptions: { input: ['index.html','sprint.html','parcours.html'] },
    // three.js alone is ~540 kB minified; fine for a tech demo.
    chunkSizeWarningLimit: 800,
  },
});
