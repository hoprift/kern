// Compact local engine operations for agents and humans. Every op returns
// structured JSON with stable ids and bounded lists ({items, more}). They
// are plain async functions so a later MCP server can expose them 1:1.
//
//   engine_outline  modules and their public items
//   engine_status   build/package/config state, quick wasm smoke run
//   engine_diff     file and public-item changes against a saved baseline
//   game_validate   drive tests, replay determinism, Forma packages, (cargo test)
//   benchmark_run   stress / vehicles / collision micro-benchmarks
//   replay_run      verify a .rply file or a recorded drive script

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { cpus, platform, release, totalmem } from 'node:os';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import {checkRound,checkMultiplayer} from '../packages/engine-runtime/src/session-check.ts';
import { courseCheck, padCheck, catalog } from './shared-check.ts';
import { benchCharacters, benchCollision, benchPhysics, benchStress, benchVehicles } from '../packages/engine-runtime/src/bench.ts';
import { DRIVE_SCRIPTS, runAllDriveTests } from '../packages/engine-runtime/src/drive-tests.ts';
import type { EngineRuntime } from '../packages/engine-runtime/src/engine-bridge.ts';
import { EngineBridge } from '../packages/engine-runtime/src/engine-bridge.ts';
import { pins,worldKey } from '../packages/engine-runtime/src/forma/profile.ts';
import {cachedMission} from './forma-mission.ts';
import { AssetCache, inspectFormaPackage, loadTerrainHeights } from '../packages/engine-runtime/src/forma/loader.ts';
import { formaTrackLayout } from '../packages/engine-runtime/src/forma/track.ts';
import { decodeMeta, encodeMeta, recordDriveScript, runReplay, type ReplayMeta } from '../packages/engine-runtime/src/replay.ts';
import type { TrackLayout } from '../packages/engine-runtime/src/track.ts';
import { RACING_SETUP, setupRacing } from '../packages/engine-runtime/src/track.ts';
import { fsFetch } from '../packages/engine-runtime/test/fs-fetch.ts';
import { loadNodeRuntime, ROOT } from './node-runtime.ts';
import { checkFixture, fixtureNames, NETWORK } from './regression-fixtures.ts';

export const OPS_VERSION = 1;

export interface Bounded<T> {
  items: T[];
  /** Items left out because of `max`. */
  more: number;
}

export interface CommonOptions {
  /** Upper bound for every list in the result (default 20). */
  max?: number;
  /** Include per-item details (default false: counts and summaries only). */
  detail?: boolean;
}

export interface OpResult {
  op: string;
  version: number;
  ok: boolean;
  ms: number;
  [key: string]: unknown;
}

function bounded<T>(list: T[], max = 20): Bounded<T> {
  const n = Number.isFinite(Number(max)) ? Math.max(0, Math.floor(Number(max))) : 20;
  return { items: list.slice(0, n), more: Math.max(0, list.length - n) };
}

async function timed(op: string, body: () => Promise<Record<string, unknown> & { ok: boolean }>): Promise<OpResult> {
  const t0 = performance.now();
  try {
    const r = await body();
    return { op, version: OPS_VERSION, ms: Math.round(performance.now() - t0), ...r };
  } catch (e) {
    return { op, version: OPS_VERSION, ok: false, ms: Math.round(performance.now() - t0), error: (e as Error).message };
  }
}

let runtimePromise: Promise<EngineRuntime> | null = null;
const runtime = () => (runtimePromise ??= loadNodeRuntime());

// --- Source model -------------------------------------------------------------

/** Logical modules: id → directory (relative to the repo root). */
export const MODULES: Record<string, string> = {
  'engine-core': 'crates/engine-core/src',
  'engine-wasm': 'crates/engine-wasm/src',
  'engine-runtime': 'packages/engine-runtime/src',
  'renderer-three': 'packages/renderer-three/src',
  'runtime-tests': 'packages/engine-runtime/test',
  playground: 'examples/web-demo/src',
  tools: 'tools',
  docs: 'docs',
};
const ROOT_DOCS = ['README.md', 'AGENTS.md', 'ENGINE-PLAN.md', 'TASKS.md', 'CHANGELOG.md', 'HANDOFF.md'];
const SOURCE_EXT = /\.(rs|ts|md|css|html)$/;

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else if (SOURCE_EXT.test(entry.name)) out.push(p);
  }
  return out.sort();
}

const rel = (p: string) => relative(ROOT, p).split(sep).join('/');

function moduleFiles(): { module: string; file: string }[] {
  const files = Object.entries(MODULES).flatMap(([module, dir]) => walk(join(ROOT, dir)).map((f) => ({ module, file: rel(f) })));
  for (const d of ROOT_DOCS) if (existsSync(join(ROOT, d))) files.push({ module: 'docs', file: d });
  return files;
}

export interface OutlineItem {
  /** Stable id: `<module>:<file stem>::<name>`. */
  id: string;
  kind: string;
  name: string;
  file: string;
  line: number;
}

const RS_ITEM = /^\s*pub(?:\([^)]*\))?\s+(?:const\s+)?(fn|struct|enum|trait|mod|const|type)\s+([A-Za-z_][A-Za-z0-9_]*)/;
const TS_ITEM = /^export\s+(?:async\s+)?(?:default\s+)?(function|class|interface|type|const|let|enum)\s+([A-Za-z_$][\w$]*)/;

/** Public items of one file (Rust `pub …`, TypeScript `export …`). */
export function fileItems(module: string, file: string, text = readFileSync(join(ROOT, file), 'utf8')): OutlineItem[] {
  const re = file.endsWith('.rs') ? RS_ITEM : file.endsWith('.ts') ? TS_ITEM : null;
  if (!re) return [];
  // Rust: module path below src/ (collision/mod.rs → collision, collision/convex.rs → collision::convex).
  const stem = file.endsWith('.rs')
    ? file.replace(/^.*?\/src\//, '').replace(/\.rs$/, '').replace(/(^|\/)mod$/, '').replace(/\//g, '::') || 'lib'
    : file.replace(/^.*\//, '').replace(/\.[a-z]+$/, '');
  const items: OutlineItem[] = [];
  const seen = new Map<string, number>();
  let inTests = false;
  let impl: string | null = null; // Rust: type of the enclosing impl block
  text.split(/\r?\n/).forEach((line, i) => {
    if (/^#\[cfg\(test\)\]/.test(line)) inTests = true; // Rust test modules are not API
    if (inTests) return;
    const implMatch = /^impl(?:<[^>]*>)?\s+(?:[\w:<>, ]+\s+for\s+)?([A-Za-z_]\w*)/.exec(line);
    if (implMatch) impl = implMatch[1];
    else if (/^}/.test(line)) impl = null;
    const m = re.exec(line);
    if (!m) return;
    const owner = impl && /^\s+/.test(line) ? `${impl}::` : '';
    let id = `${module}:${stem}::${owner}${m[2]}`;
    const n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    if (n > 1) id += `#${n}`; // still unique if a name repeats (e.g. cfg variants)
    items.push({ id, kind: m[1], name: m[2], file, line: i + 1 });
  });
  return items;
}

// --- engine_outline -----------------------------------------------------------

export function engine_outline(opts: CommonOptions & { module?: string } = {}): Promise<OpResult> {
  return timed('engine_outline', async () => {
    const files = moduleFiles().filter((f) => !opts.module || f.module === opts.module);
    if (opts.module && files.length === 0) return { ok: false, error: `unbekanntes Modul "${opts.module}"`, modules: Object.keys(MODULES) };
    const byModule = new Map<string, { files: number; lines: number; items: OutlineItem[] }>();
    for (const { module, file } of files) {
      const text = readFileSync(join(ROOT, file), 'utf8');
      const m = byModule.get(module) ?? { files: 0, lines: 0, items: [] };
      m.files++;
      m.lines += text.split('\n').length;
      m.items.push(...fileItems(module, file, text));
      byModule.set(module, m);
    }
    const modules = [...byModule].map(([id, m]) => ({
      id,
      dir: MODULES[id] ?? '.',
      files: m.files,
      lines: m.lines,
      publicItems: m.items.length,
      ...(opts.detail ? { items: bounded(m.items, opts.max) } : {}),
    }));
    return { ok: true, modules: bounded(modules, opts.max) };
  });
}

// --- engine_status ------------------------------------------------------------

function newestMtime(dir: string): number {
  return walk(join(ROOT, dir)).reduce((t, f) => Math.max(t, statSync(f).mtimeMs), 0);
}

export function engine_status(opts: CommonOptions = {}): Promise<OpResult> {
  return timed('engine_status', async () => {
    const pkg = join(ROOT, 'crates/engine-wasm/pkg/engine_wasm_bg.wasm');
    const wasmBuilt = existsSync(pkg) ? statSync(pkg).mtimeMs : 0;
    const srcNewest = Math.max(newestMtime('crates/engine-core/src'), newestMtime('crates/engine-wasm/src'));
    const wasm = {
      built: wasmBuilt > 0,
      bytes: wasmBuilt ? statSync(pkg).size : 0,
      stale: wasmBuilt > 0 && srcNewest > wasmBuilt,
      builtAt: wasmBuilt ? new Date(wasmBuilt).toISOString() : null,
    };
    let smoke: Record<string, unknown> = { ok: false, error: 'wasm nicht gebaut' };
    if (wasm.built) {
      const rt = await runtime();
      const engine = new EngineBridge(rt, 20, 60);
      try {
        engine.raw.spawn_swarm(100, 1, 20);
        for (let i = 0; i < 60; i++) engine.raw.step();
        smoke = { ok: engine.raw.tick === 60 && engine.raw.entity_count === 100, ticks: engine.raw.tick, entities: engine.raw.entity_count, hash: engine.raw.state_hash() };
      } finally {
        engine.dispose();
      }
    }
    const config = readConfig();
    const docs = ROOT_DOCS.concat(['docs/architecture.md', 'docs/benchmarks.md', 'docs/forma-integration.md']).map((d) => ({ id: d, present: existsSync(join(ROOT, d)) }));
    const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) as Baseline : null;
    const cargo = readFileSync(join(ROOT, 'Cargo.toml'), 'utf8');
    return {
      ok: Boolean(smoke.ok) && !wasm.stale,
      engineVersion: /version\s*=\s*"([^"]+)"/.exec(cargo)?.[1] ?? '?',
      wasm,
      smoke,
      forma: bounded(config.maps.map((m) => ({ id: m.id, world: `${m.world.id}@${m.world.revision}`, pack: m.pack, present: existsSync(join(WEB, m.pack, 'manifest.json')) })), opts.max),
      docs: { missing: docs.filter((d) => !d.present).map((d) => d.id), total: docs.length },
      baseline: baseline ? { savedAt: baseline.savedAt, files: Object.keys(baseline.files).length } : null,
      hints: [
        ...(wasm.stale ? ['wasm ist älter als der Rust-Code: `npm run build:wasm` in examples/web-demo'] : []),
        ...(!wasm.built ? ['wasm fehlt: `npm run build:wasm` in examples/web-demo'] : []),
      ],
    };
  });
}

// --- engine_diff --------------------------------------------------------------

const BASELINE = join(ROOT, '.engine', 'baseline.json');

interface Baseline {
  savedAt: string;
  files: Record<string, { module: string; sha256: string; items: string[] }>;
}

function snapshot(): Baseline {
  const files: Baseline['files'] = {};
  for (const { module, file } of moduleFiles()) {
    const text = readFileSync(join(ROOT, file), 'utf8');
    files[file] = { module, sha256: createHash('sha256').update(text).digest('hex'), items: fileItems(module, file, text).map((i) => i.id) };
  }
  return { savedAt: new Date().toISOString(), files };
}

/**
 * Compares the working tree with the saved baseline (`.engine/baseline.json`).
 * `save: true` stores the current state as the new baseline afterwards.
 */
export function engine_diff(opts: CommonOptions & { save?: boolean } = {}): Promise<OpResult> {
  return timed('engine_diff', async () => {
    const now = snapshot();
    const base = existsSync(BASELINE) ? (JSON.parse(readFileSync(BASELINE, 'utf8')) as Baseline) : null;
    const save = () => {
      mkdirSync(join(ROOT, '.engine'), { recursive: true });
      writeFileSync(BASELINE, JSON.stringify(now, null, 1));
    };
    if (!base) {
      if (opts.save) save();
      return { ok: true, baseline: null, saved: Boolean(opts.save), note: opts.save ? 'Baseline angelegt' : 'keine Baseline – mit save=true anlegen' };
    }
    const changes: { file: string; module: string; change: 'added' | 'removed' | 'modified'; itemsAdded?: string[]; itemsRemoved?: string[] }[] = [];
    for (const [file, cur] of Object.entries(now.files)) {
      const old = base.files[file];
      if (!old) changes.push({ file, module: cur.module, change: 'added', itemsAdded: cur.items });
      else if (old.sha256 !== cur.sha256) {
        changes.push({
          file,
          module: cur.module,
          change: 'modified',
          itemsAdded: cur.items.filter((i) => !old.items.includes(i)),
          itemsRemoved: old.items.filter((i) => !cur.items.includes(i)),
        });
      }
    }
    for (const [file, old] of Object.entries(base.files)) if (!now.files[file]) changes.push({ file, module: old.module, change: 'removed', itemsRemoved: old.items });
    const perModule: Record<string, number> = {};
    for (const c of changes) perModule[c.module] = (perModule[c.module] ?? 0) + 1;
    const apiAdded = changes.flatMap((c) => c.itemsAdded ?? []);
    const apiRemoved = changes.flatMap((c) => c.itemsRemoved ?? []);
    if (opts.save) save();
    return {
      ok: true,
      baseline: base.savedAt,
      saved: Boolean(opts.save),
      summary: { files: changes.length, perModule, apiAdded: apiAdded.length, apiRemoved: apiRemoved.length },
      files: bounded(opts.detail ? changes : changes.map(({ file, module, change }) => ({ file, module, change })), opts.max),
      api: { added: bounded(apiAdded, opts.max), removed: bounded(apiRemoved, opts.max) },
    };
  });
}

// --- Forma config ---------------------------------------------------------------

const WEB = join(ROOT, 'examples/web-demo');

interface FormaConfig {
  maps: { id: string; world: { id: string; revision: number }; pack: string;manifestHash?:string }[];
}

function readConfig(): FormaConfig {
  const p = join(WEB, 'forma.config.json');
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as FormaConfig) : { maps: [] };
}

/** Track layout of a Forma world (`id@revision`) incl. terrain, as recorded. */
export async function formaTrackFor(world: string | undefined): Promise<TrackLayout | undefined> {
  const [key, spawnId, extra] = (world ?? '').split(':spawn=');
  if (extra !== undefined) return undefined;
  const map = readConfig().maps.find((m) => worldKey(m) === key);
  if (!map) return spawnId===undefined?cachedMission(ROOT,key):undefined;
  const cache = new AssetCache(fsFetch(WEB));
  const base = `${map.pack}/`;
  const r = await inspectFormaPackage(base, cache,pins(map));
  if(!r.validation.ok)throw Error(r.validation.errors[0].message);
  const terrain = r.profile?.terrain ?? (r.conversion.terrain ? await loadTerrainHeights(base, r.conversion.terrain, cache) : null);
  return formaTrackLayout(r.conversion, r.markers, 'spawn', terrain, spawnId, r.profile);
}

/** Forma worlds known to forma.config.json (`id@revision`). */
export function formaWorlds(): string[] {
  return readConfig().maps.map(worldKey);
}

// --- game_validate ----------------------------------------------------------------

interface Check {
  id: string;
  ok: boolean;
  summary: string;
  detail?: unknown;
}

/**
 * Runs the game-level checks. `rust: true` additionally runs
 * `cargo test --workspace` (slower, needs the Rust toolchain).
 */
export function game_validate(opts: CommonOptions & { rust?: boolean } = {}): Promise<OpResult> {
  return timed('game_validate', async () => {
    const rt = await runtime();
    const checks: Check[] = [];

    for (const scene of ['character','racing'] as const) {
      const multi=checkMultiplayer(rt,scene);
      checks.push({id:'multiplayer.'+scene,ok:multi.ok,summary:'4 Teilnehmer, 30/60/144 FPS, '+multi.runs[0].tick+' Ticks',...(opts.detail?{detail:multi}:{})});
      const result=checkRound(rt,scene);
      checks.push({id:'round.'+scene,ok:result.ok,summary:result.second.score+' Punkte, '+result.checkpoints+' Replay-Prüfpunkte',...(opts.detail?{detail:result}:{})});
    }
    const course=courseCheck(rt);
    checks.push({id:'navigation.oval',ok:course.ok,summary:course.ticks+' Ticks, '+course.contacts+' Kontakte, '+course.checkpoints+' Replay-Prüfpunkte'});
    checks.push({id:'input.parity',ok:padCheck(),summary:'Tastatur und Standard-Gamepad'});
    // Drive tests: physics expectations + Rust ↔ JS reference agreement.
    for (const r of runAllDriveTests(rt)) {
      const failed = r.checks.filter((c) => !c.pass);
      checks.push({
        id: `drive.${r.id}`,
        ok: r.pass,
        summary: r.pass ? `${r.checks.length} Prüfungen ok` : failed.map((c) => `${c.id}=${c.value}`).join(', '),
        ...(opts.detail ? { detail: { checks: r.checks, deviation: r.deviation } } : {}),
      });
    }

    // Replay determinism for every drive script.
    for (const { id } of DRIVE_SCRIPTS) {
      const res = runReplay(rt, recordDriveScript(rt, id));
      checks.push({ id: `replay.${id}`, ok: res.ok, summary: res.ok ? `${res.ticks} Ticks, ${res.checkpointsChecked} Checkpoints identisch` : res.error ?? `Divergenz bei Tick ${res.divergence?.tick}` });
    }

    // Recorded fixtures against stored references (see docs/regression.md).
    // One entry, so callers with a bounded list still see the Forma checks.
    const fixtures = [...fixtureNames(), NETWORK];
    const differences = fixtures.flatMap((name) => checkFixture(rt, name) ?? []);
    checks.push({ id: 'regression.fixtures', ok: !differences.length, summary: differences.join('\n') || `${fixtures.length} Aufnahmen bitgleich mit der Referenz` });

    // Forma packages: validation, Forma's own SHA-256 check, collision replay.
    for (const map of readConfig().maps) {
      try{
      const base = `${map.pack}/`;
      const cache = new AssetCache(fsFetch(WEB));
      const pre = await inspectFormaPackage(base, cache, { ...pins(map), requiredMarkers: ['spawn'] });
      const p=pre.profile;
      checks.push({
        id: `forma.${map.id}.package`,
        ok: pre.validation.ok&&!pre.conversion.skipped.length,
        summary: pre.validation.ok
          ? `${pre.conversion.statics.length} Collider${pre.conversion.terrain ? ` + Terrain ${pre.conversion.terrain.nx}×${pre.conversion.terrain.nz}` : ''}, ${pre.conversion.skipped.length} abgelehnt, ${pre.markers.length} Marker, Paket v${pre.validation.summary.packVersion}`
          : pre.validation.errors.map((e) => `${e.code}: ${e.message}`).join('; '),
        ...(opts.detail ? { detail: { ...(p?{profile:1,triggers:pre.conversion.triggers.length,rooms:p.nav.rooms.length,roads:p.roads.length,materials:p.surfaces.materials.length}:{}),warnings: bounded(pre.validation.warnings, opts.max), approximated: bounded(pre.conversion.approximated, opts.max), skipped: bounded(pre.conversion.skipped, opts.max) } } : {}),
      });
      checks.push(await formaHashCheck(map.id, base));
      if (pre.validation.ok) {
        const terrain = pre.profile?.terrain ?? (pre.conversion.terrain ? await loadTerrainHeights(base, pre.conversion.terrain, cache) : null);
        const track=formaTrackLayout(pre.conversion,pre.markers,'spawn',terrain,undefined,pre.profile)
        checks.push(formaReplayCheck(rt,map,track))
        if(pre.profile)checks.push(formaReplayCheck(rt,map,track,120))
      }
      }catch(error){
        checks.push({id:'forma.'+map.id+'.package',ok:false,summary:String(error)})
      }
    }

    if (opts.rust) checks.push(cargoTest());

    const failed = checks.filter((c) => !c.ok);
    return {
      ok: failed.length === 0,
      summary: { checks: checks.length, passed: checks.length - failed.length, failed: failed.length },
      failed: bounded(failed, opts.max),
      checks: opts.detail ? bounded(checks, opts.max) : bounded(checks.map((c) => ({ id: c.id, ok: c.ok })), opts.max),
    };
  });
}

/** Uses Forma's exported `verifyPack` (the same check `loadWorld({verify:true})` runs). */
async function formaHashCheck(mapId: string, base: string): Promise<Check> {
  const id = `forma.${mapId}.hashes`;
  const runtimeFile = join(WEB, base, 'forma-world.js');
  if (!existsSync(runtimeFile)) return { id, ok: false, summary: 'forma-world.js fehlt im Paket' };
  try {
    const mod = (await import(pathToFileURL(runtimeFile).href)) as { verifyPack?: (b: string, m: unknown, f: typeof fetch) => Promise<void> };
    if (!mod.verifyPack) return { id, ok: true, summary: 'Paket ohne verifyPack (Version 1) – übersprungen' };
    const manifest = JSON.parse(readFileSync(join(WEB, base, 'manifest.json'), 'utf8')) as { hashes?: Record<string, string> };
    await mod.verifyPack(base, manifest, fsFetch(WEB));
    return { id, ok: true, summary: `${Object.keys(manifest.hashes ?? {}).length} Dateien SHA-256-geprüft (Forma verifyPack)` };
  } catch (e) {
    return { id, ok: false, summary: (e as Error).message };
  }
}

function formaReplayCheck(rt: EngineRuntime, map: FormaConfig['maps'][number], track: TrackLayout,hz=60): Check {
  const engine = new EngineBridge(rt, track.halfExtent, hz);
  let bytes: Uint8Array;
  let contacts = 0;
  try {
    setupRacing(engine, track);
    const meta: ReplayMeta = { format: 'engine-replay', version: 1, scene: 'forma', setup:track.profile?4:RACING_SETUP,tickRate:hz,world:worldKey(map) };
    engine.raw.start_recording(encodeMeta(meta), 30);
    // Scripted lap: accelerate, steer both ways, handbrake – hits walls.
    for (let t = 0; t < 600; t++) {
      const steer = t < 200 ? 0.3 : t < 400 ? -0.7 : 0.9;
      engine.raw.set_input(steer, t % 180 < 150 ? 1 : -1, t > 450 && t < 500 ? 1 : 0);
      engine.raw.step();
      contacts += engine.raw.contacts;
    }
    bytes = engine.raw.stop_recording();
  } finally {
    engine.dispose();
  }
  const res = runReplay(rt, bytes, track);
  return {
    id: `forma.${map.id}.replay`+(hz===60?"":".120"),
    ok: res.ok && contacts > 0,
    summary: res.ok ? `600 Ticks, ${contacts} Kontakte, ${res.checkpointsChecked} Checkpoints identisch` : res.error ?? `Divergenz bei Tick ${res.divergence?.tick}`,
  };
}

function cargoTest(): Check {
  // Fixed command string (no user input): Windows needs the shell to find cargo.
  const r = process.platform === 'win32'
    ? spawnSync('cargo test --workspace --quiet', { cwd: ROOT, encoding: 'utf8', shell: true })
    : spawnSync('cargo', ['test', '--workspace', '--quiet'], { cwd: ROOT, encoding: 'utf8' });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  let passed = 0;
  let failed = 0;
  for (const m of out.matchAll(/test result: \w+\. (\d+) passed; (\d+) failed/g)) {
    passed += Number(m[1]);
    failed += Number(m[2]);
  }
  const ok = r.status === 0 && failed === 0;
  return { id: 'rust.cargo_test', ok, summary: r.error ? `cargo nicht ausführbar: ${r.error.message}` : `${passed} bestanden, ${failed} fehlgeschlagen`, ...(ok ? {} : { detail: out.split('\n').filter((l) => /FAILED|panicked|error/.test(l)).slice(0, 20) }) };
}

// --- benchmark_run ------------------------------------------------------------------

export type BenchSuite = 'stress' | 'vehicles' | 'collision' | 'physics' | 'characters';

/**
 * Runs micro-benchmarks in Node (same code as the browser tools).
 * `quick` uses fewer ticks for a fast sanity run; numbers are then noisier.
 */
export function benchmark_run(opts: CommonOptions & { suite?: BenchSuite | 'all'; quick?: boolean } = {}): Promise<OpResult> {
  return timed('benchmark_run', async () => {
    const rt = await runtime();
    const suites: BenchSuite[] = !opts.suite || opts.suite === 'all' ? ['stress', 'vehicles', 'collision', 'physics', 'characters'] : [opts.suite];
    const ticks = opts.quick ? 120 : undefined;
    const results: Record<string, unknown[]> = {};
    for (const suite of suites) {
      if (suite === 'stress') {
        results.stress = [100, 1000, 10000].map((count) => {
          const r = benchStress(rt, { count, ticks, warmup: opts.quick ? 30 : undefined });
          return { count, simMs: pick(r.simMs, opts.detail), transferMs: pick(r.transferMs, opts.detail), bytesPerFrame: r.bytesPerFrame, stateHash: r.stateHash };
        });
      } else if (suite === 'vehicles') {
        results.vehicles = [1, 10, 100, 1000].map((count) => {
          const r = benchVehicles(rt, { count, ...(opts.quick ? { ticks: 120, warmup: 30 } : {}) });
          return { count, rustMs: pick(r.rustSimMs, opts.detail), rustTransferMs: pick(r.rustSimTransferMs, opts.detail), jsMs: pick(r.jsMs, opts.detail), speedup: r.speedup };
        });
      } else if (suite === 'collision') {
        results.collision = [[135, 1], [1000, 100], [1000, 1000], [5000, 1000]].map(([statics, dynamics]) => {
          const r = benchCollision(rt, { statics, dynamics, ticks, warmup: opts.quick ? 30 : undefined });
          return { statics, dynamics, withMs: pick(r.withMs, opts.detail), withoutMs: pick(r.withoutMs, opts.detail), contactsPerTick: r.contactsPerTick };
        });
      } else if (suite === 'physics') {
        results.physics = (['pit-10', 'pit-100', 'pit-1000', 'pileup', 'resting'] as const).map((scenario) => {
          const r = benchPhysics(rt, { scenario, ...(opts.quick ? { ticks: 120, warmup: 30 } : {}) });
          return { scenario, bodies: r.bodies, ms: pick(r.ms, opts.detail), contactsPerTick: r.contactsPerTick, pairCandidatesPerTick: r.pairCandidatesPerTick, stateHash: r.stateHash };
        });
      } else if (suite === 'characters') {
        results.characters = [1, 10, 100].map((count) => {
          const r = benchCharacters(rt, { count, ...(opts.quick ? { ticks: 120, warmup: 30 } : {}) });
          return { count, ms: pick(r.ms, opts.detail), stateHash: r.stateHash };
        });
      } else {
        return { ok: false, error: `unbekannte Suite "${suite}"`, suites: ['stress', 'vehicles', 'collision', 'physics', 'characters', 'all'] };
      }
    }
    return {
      ok: true,
      environment: { node: process.version, os: `${platform()} ${release()}`, cpu: cpus()[0]?.model?.trim(), cores: cpus().length, memGB: Math.round(totalmem() / 2 ** 30) },
      note: 'Median/P95/P99 in ms pro Tick; Werte schwanken je nach Last. quick=true nur als Plausibilitätslauf.',
      results,
    };
  });
}

function pick(s: { median: number; p95: number; p99?: number; mean?: number; min?: number; max?: number; n?: number }, detail?: boolean) {
  return detail ? s : { median: s.median, p95: s.p95, p99: s.p99 };
}

// --- replay_run ------------------------------------------------------------------------

/**
 * Verifies a replay: either a `.rply` file (`file`) or a freshly recorded
 * drive script (`script`). Forma replays load their world package from
 * forma.config.json by `meta.world`.
 */
export function replay_run(opts: CommonOptions & { file?: string; script?: string; save?: string } = {}): Promise<OpResult> {
  return timed('replay_run', async () => {
    const rt = await runtime();
    let bytes: Uint8Array;
    if (opts.file) {
      const p = join(process.cwd(), opts.file);
      const path = existsSync(opts.file) ? opts.file : p;
      if (!existsSync(path)) return { ok: false, error: `Datei nicht gefunden: ${opts.file}` };
      bytes = new Uint8Array(readFileSync(path));
    } else {
      const script = opts.script ?? 'slalom';
      if (!DRIVE_SCRIPTS.some((d) => d.id === script)) return { ok: false, error: `unbekanntes Skript "${script}"`, scripts: DRIVE_SCRIPTS.map((d) => d.id) };
      bytes = recordDriveScript(rt, script);
      if (opts.save) writeFileSync(opts.save, bytes);
    }
    const summary = JSON.parse(rt.wasm.replay_summary(bytes)) as Record<string, unknown> & { ok: boolean };
    if (!summary.ok) return { ok: false, summary };
    const meta = decodeMeta(rt, bytes);
    const needsWorld = meta.scene === 'forma' || meta.scene === 'explore'||(meta.scene==='game'&&!!meta.world);
    const track = needsWorld ? await formaTrackFor(meta.world) : undefined;
    if (needsWorld && !track) return { ok: false, error: `Forma-Welt ${meta.world ?? '?'} nicht in forma.config.json`, meta };
    const res = runReplay(rt, bytes, track);
    return {
      ok: res.ok,
      meta: opts.detail ? meta : { scene: meta.scene, tickRate: meta.tickRate, world: meta.world },
      replay: { bytes: bytes.length, ticks: summary.ticks, checkpoints: summary.checkpoints },
      result: res,
      ...(opts.save && !opts.file ? { saved: opts.save } : {}),
    };
  });
}

export { runtime as engineRuntime, bounded, timed, moduleFiles, rel };

export function shared_check(){
  return timed('shared_check',async()=>{
    const course=courseCheck(await runtime());
    const inputs=padCheck();
    return {ok:course.ok&&inputs,course,inputs};
  });
}
export function shared_presets(){return timed('shared_presets',async()=>catalog());}

export const OPS = { shared_check,shared_presets,engine_outline, engine_status, engine_diff, game_validate, benchmark_run, replay_run } as const;
export type OpName = keyof typeof OPS;
