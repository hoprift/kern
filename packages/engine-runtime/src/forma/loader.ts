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

export type LoadWorldFn = (scene: unknown, base: string, options: Record<string, unknown>) => Promise<FormaWorld>;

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
 * Caching fetch: every URL is fetched at most once (concurrent requests
 * share the promise). Reloading a world or switching back to it costs no
 * network. Failed requests are not cached.
 */
export class AssetCache {
  private readonly entries = new Map<string, Promise<{ status: number; body: ArrayBuffer; type: string }>>();
  readonly stats = { hits: 0, misses: 0, bytes: 0 };
  private readonly baseFetch: typeof fetch;

  constructor(baseFetch: typeof fetch = globalThis.fetch.bind(globalThis)) {
    this.baseFetch = baseFetch;
  }

  readonly fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    let entry = this.entries.get(url);
    if (entry) this.stats.hits++;
    else {
      this.stats.misses++;
      entry = this.baseFetch(url).then(async (res) => {
        const body = await res.arrayBuffer();
        if (!res.ok) this.entries.delete(url);
        else this.stats.bytes += body.byteLength;
        return { status: res.status, body, type: res.headers.get('content-type') ?? '' };
      });
      entry.catch(() => this.entries.delete(url));
      this.entries.set(url, entry);
    }
    const { status, body, type } = await entry;
    return new Response(body.slice(0), { status, headers: { 'content-type': type } });
  };

  async json<T>(url: string): Promise<T | null> {
    const res = await this.fetch(url);
    return res.ok ? ((await res.json()) as T) : null;
  }

  clear(): void {
    this.entries.clear();
  }
}

/**
 * Reads the heights named by Forma's `heightfield` collider entry (Float32
 * little-endian, `nx * nz` values) plus `holes.bin` if the terrain manifest
 * lists one – the same files Forma's `loadTerrain` reads. For Node tools
 * and replays; in the browser use `world.terrain` from `loadWorld`.
 */
export async function loadTerrainHeights(base: string, ref: TerrainRef, cache: AssetCache): Promise<TerrainHeights> {
  const res = await cache.fetch(join(base, ref.file));
  if (!res.ok) throw new FormaLoadError('FILE_MISSING', `Terrain-Datei fehlt: ${ref.file}`, [ref.file]);
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength !== ref.nx * ref.nz * 4) {
    throw new FormaLoadError('TERRAIN_INVALID', `${ref.file}: ${bytes.byteLength} Bytes, erwartet ${ref.nx * ref.nz * 4}`);
  }
  // Float32Array uses platform endianness; every supported platform is little-endian like the file.
  const heights = new Float32Array(bytes);
  let holes: Uint8Array | null = null;
  const dir = ref.file.includes('/') ? ref.file.slice(0, ref.file.lastIndexOf('/') + 1) : '';
  const tm = await cache.json<{ files?: { holes?: string } }>(join(base, dir + 'manifest.json')).catch(() => null);
  if (tm?.files?.holes) {
    const h = await cache.fetch(join(base, dir + tm.files.holes));
    if (!h.ok) throw new FormaLoadError('FILE_MISSING', `Terrain-Löcher fehlen: ${tm.files.holes}`, [tm.files.holes]);
    holes = new Uint8Array(await h.arrayBuffer());
  }
  return { nx: ref.nx, nz: ref.nz, cell: ref.cell, origin: ref.origin, heights, holes };
}

export interface LoadedFormaWorld {
  world: FormaWorld;
  validation: ValidationResult;
  conversion: ColliderConversion;
  loadMs: number;
}

export interface LoadFormaOptions {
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
): Promise<{ validation: ValidationResult; conversion: ColliderConversion; missing: string[]; manifest: FormaManifest; markers: FormaMarker[] }> {
  const manifest = await cache.json<FormaManifest>(join(base, 'manifest.json')).catch(() => null);
  if (!manifest) throw new FormaLoadError('MANIFEST_MISSING', `manifest.json fehlt unter ${base}`);
  const files = (manifest.files ?? []).filter((f) => f !== 'manifest.json');
  const missing: string[] = [];
  await Promise.all(
    files.map(async (f) => {
      const res = await cache.fetch(join(base, f)).catch(() => null);
      if (!res?.ok) missing.push(f);
    }),
  );
  missing.sort();
  const colliders = (await cache.json<{ colliders: FormaCollider[] }>(join(base, 'colliders.json')).catch(() => null))?.colliders ?? [];
  const markers = (await cache.json<{ markers: FormaMarker[] }>(join(base, 'markers.json')).catch(() => null))?.markers ?? [];
  const validation = validateWorldPackage({ manifest, colliders, markers }, expect);
  for (const f of missing) {
    validation.errors.push({ code: 'FILE_MISSING', message: `Datei fehlt: ${f}`, ref: f });
  }
  validation.ok = validation.errors.length === 0;
  return { validation, conversion: convertColliders(colliders), missing, manifest, markers };
}

/**
 * Validates, then loads via Forma's `loadWorld`. Throws `FormaLoadError`
 * with a code instead of half-loading a broken package.
 */
export async function loadFormaWorld(scene: unknown, base: string, opts: LoadFormaOptions): Promise<LoadedFormaWorld> {
  const cache = opts.cache ?? new AssetCache();
  const t0 = performance.now();
  const pre = await inspectFormaPackage(base, cache, opts.expect);
  if (pre.missing.length > 0) {
    throw new FormaLoadError('FILE_MISSING', `${pre.missing.length} Datei(en) fehlen: ${pre.missing.join(', ')}`, pre.missing);
  }
  if (!pre.validation.ok) {
    throw new FormaLoadError('VALIDATION_FAILED', pre.validation.errors.map((e: Issue) => e.message).join('; '), pre.validation);
  }
  let world: FormaWorld;
  try {
    world = await opts.loadWorld(scene, base, { verify: opts.verify ?? true, fetch: cache.fetch, ...opts.worldOptions });
  } catch (e) {
    const message = (e as Error).message ?? String(e);
    const code: FormaErrorCode = /manifest\.hashes/.test(message) ? 'HASH_MISMATCH' : 'LOAD_FAILED';
    throw new FormaLoadError(code, message);
  }
  // Use exactly what Forma returned (no parallel collider lists).
  return {
    world,
    validation: pre.validation,
    conversion: convertColliders(world.colliders),
    loadMs: performance.now() - t0,
  };
}
