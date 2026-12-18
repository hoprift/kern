// Loads a Forma world package through Forma's own `loadWorld` (shipped in
// every package as forma-world.js) and adds what the engine needs:
// pre-flight file checks, revision validation, structured errors, caching
// and collider conversion. `loadWorld` and the scene are injected, so this
// module has no dependency on three.js and can be tested in Node.
import {
  convertColliders,
  validateWorldPackage,
  type ColliderConversion,
  type FormaCollider,
  type FormaManifest,
  type FormaMarker,
  type Issue,
  type TerrainRef,
  type ValidationResult,
  type WorldExpectation,
} from './package.ts';
import type { TerrainHeights } from '../collision.ts';

/** Minimal shape of Forma's loadWorld result that the engine relies on. */
export interface FormaWorld {
  manifest: FormaManifest;
  colliders: FormaCollider[];
  markers: FormaMarker[];
  root: unknown;
  /** Forma's `TerrainData` (packages with terrain only). */
  terrain?: TerrainHeights | null;
  spawn(kind?: string): { position: [number, number, number]; yaw: number } | null;
  /** Per frame: terrain LOD, culling, streaming, water animation. */
  update?(camera: unknown, time?: number): unknown;
  dispose(): void;
}

export type LoadWorldFn = (
  scene: unknown,
  base: string,
  options: Record<string, unknown>
) => Promise<FormaWorld>;

export type FormaErrorCode =
  | 'MANIFEST_MISSING'
  | 'FILE_MISSING'
  | 'VALIDATION_FAILED'
  | 'HASH_MISMATCH'
  | 'LOAD_FAILED'
  | 'TERRAIN_INVALID';

export class FormaLoadError extends Error {
  readonly code: FormaErrorCode;
  readonly details: unknown;

  constructor(code: FormaErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'FormaLoadError';
    this.code = code;
    this.details = details;
  }
}

/**
 * Concurrent callers share downloads. Completed entries are evicted in LRU order.
 */
export class AssetCache {
  private readonly entries = new Map<string, Promise<{ status: number; body: ArrayBuffer; type: string }>>();
  readonly stats = { hits: 0, misses: 0, bytes: 0 };
  private readonly baseFetch: typeof fetch;
  private readonly sizes = new Map<string, number>();
  private readonly budget: number;
  private retained = 0;
  get retainedBytes() {
    return this.retained;
  }
  invalidate(url:string){
    this.retained-=this.sizes.get(url)??0;
    this.sizes.delete(url);
    this.entries.delete(url);
  }
  private touch(url: string, size: number) {
    this.retained -= this.sizes.get(url) ?? 0;
    this.sizes.delete(url);
    this.sizes.set(url, size);
    this.retained += size;
    while (this.retained > this.budget && this.sizes.size) {
      const oldest = this.sizes.keys().next().value!;
      this.retained -= this.sizes.get(oldest)!;
      this.sizes.delete(oldest);
      this.entries.delete(oldest);
    }
  }

  constructor(baseFetch: typeof fetch = globalThis.fetch.bind(globalThis), budget = 96 * 1024 * 1024) {
    if (!Number.isSafeInteger(budget) || budget < 0) throw Error('Invalid cache budget');
    this.budget = budget;
    this.baseFetch = baseFetch.bind(globalThis);
  }

  readonly fetch = (input: RequestInfo | URL) => this.read(input);
  async read(input: RequestInfo | URL, progress?: (bytes: number) => void): Promise<Response> {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    let entry = this.entries.get(url);
    if (entry) {
      this.stats.hits++;
      if (this.sizes.has(url)) this.touch(url, this.sizes.get(url)!);
    } else {
      this.stats.misses++;
      entry = this.baseFetch(url).then(async (res) => {
        let body: ArrayBuffer;
        if (progress && res.body && res.ok) {
          const reader = res.body.getReader();
          const parts: Uint8Array[] = [];
          let length = 0;
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              parts.push(value);
              length += value.byteLength;
              progress(value.byteLength);
            }
          } finally {
            reader.releaseLock();
          }
          body = new ArrayBuffer(length);
          const out = new Uint8Array(body);
          let offset = 0;
          for (const part of parts) {
            out.set(part, offset);
            offset += part.length;
          }
        } else body = await res.arrayBuffer();
        if (this.entries.get(url) === entry) {
          if (!res.ok) this.entries.delete(url);
          else {
            this.stats.bytes += body.byteLength;
            this.touch(url, body.byteLength);
          }
        }
        return { status: res.status, body, type: res.headers.get('content-type') ?? '' };
      });
      entry.catch(() => {
        if (this.entries.get(url) === entry) this.entries.delete(url);
      });
      this.entries.set(url, entry);
    }
    const { status, body, type } = await entry;
    return new Response(body.slice(0), {
      status,
      headers: { 'content-type': type, 'content-length': String(body.byteLength) },
    });
  }

  async json<T>(url: string): Promise<T | null> {
    const res = await this.fetch(url);
    return res.ok ? ((await res.json()) as T) : null;
  }

  clear(): void {
    this.entries.clear();
    this.sizes.clear();
    this.retained = 0;
  }
}

/**
 * Reads the heights named by Forma's `heightfield` collider entry (Float32
 * little-endian, `nx * nz` values) plus `holes.bin` if the terrain manifest
 * lists one – the same files Forma's `loadTerrain` reads. For Node tools
 * and replays; in the browser use `world.terrain` from `loadWorld`.
 */
export async function loadTerrainHeights(
  base: string,
  ref: TerrainRef,
  cache: AssetCache
): Promise<TerrainHeights> {
  const res = await cache.fetch(join(base, ref.file));
  if (!res.ok) throw new FormaLoadError('FILE_MISSING', `Terrain-Datei fehlt: ${ref.file}`, [ref.file]);
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength !== ref.nx * ref.nz * 4) {
    throw new FormaLoadError(
      'TERRAIN_INVALID',
      `${ref.file}: ${bytes.byteLength} Bytes, erwartet ${ref.nx * ref.nz * 4}`
    );
  }
  // Float32Array uses platform endianness; every supported platform is little-endian like the file.
  const heights = new Float32Array(bytes);
  let holes: Uint8Array | null = null;
  const dir = ref.file.includes('/') ? ref.file.slice(0, ref.file.lastIndexOf('/') + 1) : '';
  const tm = await cache
    .json<{ files?: { holes?: string } }>(join(base, dir + 'manifest.json'))
    .catch(() => null);
  if (tm?.files?.holes) {
    check(/^[\w-]+\.bin$/.test(tm.files.holes),'PACK_PATH','terrain/manifest.json')
    const h = await cache.fetch(join(base, dir + tm.files.holes));
    if (!h.ok)
      throw new FormaLoadError('FILE_MISSING', `Terrain-Löcher fehlen: ${tm.files.holes}`, [tm.files.holes]);
    holes = new Uint8Array(await h.arrayBuffer());
  }
  return { nx: ref.nx, nz: ref.nz, cell: ref.cell, origin: ref.origin, heights, holes };
}

export interface LoadedFormaWorld {
  profile?:Profile;
  world: FormaWorld;
  validation: ValidationResult;
  conversion: ColliderConversion;
  loadMs: number;
}

import {check,header,profile,PackError,sha,type Profile} from './profile.ts'
export interface StreamOptions {
  /** Pinned v2 terrain only. Tooling defaults to exhaustive package verification. */
  streamTerrain?:boolean;
  tileStatus?:(file:string,failed:boolean)=>void;
  signal?: AbortSignal;
  progress?: (loaded: number, total: number, bytes: number) => void;
  concurrency?: number;
}
export async function streamPackage(files: string[], cache: AssetCache, opts: StreamOptions = {}, accept?:(url:string,res:Response)=>Promise<void>) {
  const limit = opts.concurrency ?? 4;
  if (!Number.isInteger(limit) || limit < 1 || limit > 16) throw Error('Invalid concurrency');
  const missing: string[] = [];
  const queue = [...new Set(files)].sort((a, b) => Number(b.endsWith('.json')) - Number(a.endsWith('.json')));
  let next = 0,
    loaded = 0,
    bytes = 0;
  async function worker() {
    while (next < queue.length) {
      opts.signal?.throwIfAborted();
      const url = queue[next++];
      let streamed = 0;
      const res = await cache
        .read(url, (delta) => {
          streamed += delta;
          bytes += delta;
          if (!opts.signal?.aborted) opts.progress?.(loaded, queue.length, bytes);
        })
        .catch(() => null);
      opts.signal?.throwIfAborted();
      if (!res?.ok) missing.push(url);
      else {bytes += Number(res.headers.get('content-length')) - streamed;await accept?.(url,res)}
      opts.signal?.throwIfAborted();
      opts.progress?.(++loaded, queue.length, bytes);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, worker));
  return missing.sort();
}
export interface LoadFormaOptions extends StreamOptions {
  loadWorld: LoadWorldFn;
  cache?: AssetCache;
  expect?: WorldExpectation;
  /** Verify SHA-256 of every file via Forma (`verify: true`), default true. */
  verify?: boolean;
  /** Extra options passed to loadWorld (shadows, environment, …). */
  worldOptions?: Record<string, unknown>;
}

const join = (base: string, file: string) => (base.endsWith('/') ? base : `${base}/`) + file;

/** Reads and validates a package without loading any geometry. */
export async function inspectFormaPackage(
  base: string,
  cache: AssetCache,
  expect: WorldExpectation = {},
  options: StreamOptions = {}
): Promise<{
  validation: ValidationResult;
  conversion: ColliderConversion;
  profile?:Profile;
  deferred?:Map<string,number>;
  missing: string[];
  manifest: FormaManifest;
  markers: FormaMarker[];
}> {
  const response=await cache.fetch(join(base,'manifest.json')).catch(()=>null)
  const data=response?.ok?await response.arrayBuffer():null
  if(expect.manifestHash&&data)check(await sha(data)===expect.manifestHash,'MANIFEST_HASH')
  let manifest:FormaManifest
  try {manifest=data?JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data)):null}catch{throw new PackError('JSON_INVALID','manifest.json')}
  if (!manifest) throw new FormaLoadError('MANIFEST_MISSING', `manifest.json fehlt unter ${base}`);
  header(manifest,expect)
  const verified=new Map<string,ArrayBuffer>()
  const deferred = options.streamTerrain && manifest.version===2 && expect.manifestHash && manifest.kern && manifest.terrain
    ? new Map<string,number>() : undefined;
  const isTile=(f:string)=>/^terrain\/chunks\/\d+_\d+\.bin$/.test(f);
  const files = (manifest.files ?? []).filter(f=>f!=='manifest.json' && !(deferred && isTile(f)));
  const prefix = join(base, '');
  const missing = (
    await streamPackage(
      files.map((f) => join(base, f)),
      cache,
      options,async(url,res)=>{
        if(manifest.version===2){
          const f=url.slice(prefix.length),b=await res.arrayBuffer()
          check(await sha(b)===manifest.hashes?.[f],'HASH_MISMATCH',f)
          if(manifest.kern)verified.set(f,b)
        }
      }
    )
  ).map((url) => url.slice(prefix.length));
  options.signal?.throwIfAborted();
  let details:Profile|undefined
  if(manifest.kern&&!missing.length){
    try{details=profile(manifest,verified,deferred)}catch(e){if(e instanceof PackError)throw e;throw new PackError('PROFILE_INVALID','manifest.json')}
  }
  if(deferred && details) check(manifest.files!.filter(isTile).length===deferred.size,'CHUNK_GRID');
  const colliders =details?.colliders??
    (await cache.json<{ colliders: FormaCollider[] }>(join(base, 'colliders.json')).catch(() => null))
      ?.colliders ?? [];
  const markers =details?.markers??
    (await cache.json<{ markers: FormaMarker[] }>(join(base, 'markers.json')).catch(() => null))?.markers ??
    [];
  const validation = validateWorldPackage({ manifest, colliders, markers }, expect);
  if(details){
    for(const kind of ['spawn','checkpoint','goal','trigger'])if(!markers.some(x=>x.kind===kind))validation.warnings.push({code:'ROLE_ABSENT',ref:kind,message:'Keine Marker der Rolle '+kind})
    if(!details.terrain&&!details.nav.walkable.length&&!details.nav.drivable.length)validation.warnings.push({code:'NAV_NO_GROUND',message:'Keine begehbaren oder befahrbaren Flächen ausgewiesen'})
  }
  for (const f of missing) {
    validation.errors.push({ code: 'FILE_MISSING', message: `Datei fehlt: ${f}`, ref: f });
  }
  validation.ok = validation.errors.length === 0;
  check(colliders.every(c=>!c.file||manifest.files?.includes(c.file)),'COLLIDER_FILE','colliders.json')
  return { deferred,profile:details,validation, conversion: convertColliders(colliders), missing, manifest, markers };
}

/**
 * Validates, then loads via Forma's `loadWorld`. Throws `FormaLoadError`
 * with a code instead of half-loading a broken package.
 */
export async function loadFormaWorld(
  scene: unknown,
  base: string,
  opts: LoadFormaOptions
): Promise<LoadedFormaWorld> {
  const cache = opts.cache ?? new AssetCache();
  const t0 = performance.now();
  const pre = await inspectFormaPackage(base, cache, opts.expect, opts);
  opts.signal?.throwIfAborted();
  if (pre.missing.length > 0) {
    throw new FormaLoadError(
      'FILE_MISSING',
      `${pre.missing.length} Datei(en) fehlen: ${pre.missing.join(', ')}`,
      pre.missing
    );
  }
  if (!pre.validation.ok) {
    throw new FormaLoadError(
      'VALIDATION_FAILED',
      pre.validation.errors.map((e: Issue) => e.message).join('; '),
      pre.validation
    );
  }
  // Forma's eager verifyPack would fetch the entire grid. Preflight already
  // checked every other file. Authenticate each tile before Forma decodes it.
  const deferred=pre.deferred;
  const prefix=join(base,'');
  const retry=new Map<string,number>();
  const fetchTile=async (url:string)=>{
    const file=url.slice(prefix.length);
    if(!file.startsWith('terrain/chunks/')) return cache.fetch(url);
    const size=deferred?.get(file);
    check(url.startsWith(prefix) && size!==undefined,'CHUNK_MISSING',file);
    opts.signal?.throwIfAborted();
    // Forma requeues failed requests on the next frame. Bound retry frequency.
    const delay=(retry.get(file)??0)-performance.now();
    if(delay>0) await new Promise(resolve=>setTimeout(resolve,delay));
    opts.signal?.throwIfAborted();
    try {
      const res=await cache.fetch(url);
      check(res.ok,'FILE_MISSING',file);
      const bytes=await res.arrayBuffer();
      check(bytes.byteLength===size,'SIZE_MISMATCH',file);
      check(await sha(bytes)===pre.manifest.hashes?.[file],'HASH_MISMATCH',file);
      opts.signal?.throwIfAborted();
      retry.delete(file);
      opts.tileStatus?.(file,false);
      return new Response(bytes);
    } catch(error) {
      if(!opts.signal?.aborted){
        cache.invalidate(url);
        retry.set(file,performance.now()+2000);
        opts.tileStatus?.(file,true);
      }
      throw error;
    }
  };
  let world: FormaWorld;
  try {
    world = await opts.loadWorld(scene, base, {
      verify: opts.verify ?? true,
      fetch: cache.fetch,
      ...opts.worldOptions,
      ...(deferred?{streaming:true,verify:false,fetch:fetchTile}:{}),
    });
  } catch (e) {
    const message = (e as Error).message ?? String(e);
    const code: FormaErrorCode = /manifest\.hashes/.test(message) ? 'HASH_MISMATCH' : 'LOAD_FAILED';
    throw new FormaLoadError(code, message);
  }
  if(opts.signal?.aborted){world.dispose();opts.signal.throwIfAborted()}
  // Use exactly what Forma returned (no parallel collider lists).
  return {
    world,
    profile:pre.profile,
    validation: pre.validation,
    conversion: convertColliders(world.colliders),
    loadMs: performance.now() - t0,
  };
}
