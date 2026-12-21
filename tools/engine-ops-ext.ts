import {capabilities,inspectBlueprint,blueprintFromPrompt} from '../packages/engine-runtime/src/blueprint.ts'
// Phase-2 engine operations (M14): module graph, previews, replay
// comparison and the content tools for controllers, cameras and
// animations. Same conventions as engine-ops.ts: compact JSON, stable ids,
// `{items, more}` lists, `detail` for more. Writes go only to the content
// directory inside the engine project, need the current `revision` and
// support `dryRun`. Error results carry a stable `code`.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { AnimationGraph, ANIMATION_PRESETS, checkRig, validateGraph, type GraphDef, type Params } from '../packages/engine-runtime/src/animation/index.ts';
import { CAMERA_PRESETS, CameraRig, createMode, findPreset, validatePreset, type CameraPreset, CHASE_DEFAULTS, THIRD_PERSON_DEFAULTS } from '../packages/engine-runtime/src/camera/index.ts';
import { addCourse, buildCourse, CHARACTER_ACTION, CHARACTER_PARAMS, DEFAULT_CHARACTER, characterArray, readCharacter, type CharacterConfig } from '../packages/engine-runtime/src/character.ts';
import { STATIC_KIND, STATIC_STRIDE } from '../packages/engine-runtime/src/collision.ts';
import { EngineBridge } from '../packages/engine-runtime/src/engine-bridge.ts';
import {buildGame} from '../packages/engine-runtime/src/game.ts';
import {playtest,prepareGame} from '../packages/engine-runtime/src/game-playtest.ts';
import {compileRules,generateScenario,ruleGraph,optimizeScenario,type RuleNode} from '../packages/engine-runtime/src/authoring.ts'
import {simulateRegion,worldParts,type RegionTrial} from '../packages/engine-runtime/src/regions.ts'
import {gameplay} from '../packages/engine-runtime/src/gameplay.ts'
import {KERN_VERSION} from '../packages/engine-runtime/src/sdk.ts'
import type {GamePlan} from '../packages/engine-runtime/src/game-plan.ts';
import {parseGame,type GameDefinition} from '../packages/engine-runtime/src/game-definition.ts';
import {examples} from '../packages/engine-runtime/src/game-examples.ts';
import { DRIVE_SCRIPTS } from '../packages/engine-runtime/src/drive-tests.ts';
import { buildSandbox, SANDBOX_SCENARIOS, type SandboxScenario } from '../packages/engine-runtime/src/physics.ts';
import { compareReplays } from '../packages/engine-runtime/src/replay-compare.ts';
import { buildReplayScene, decodeMeta, recordDriveScript, type ReplayMeta } from '../packages/engine-runtime/src/replay.ts';
import { setupRacing } from '../packages/engine-runtime/src/track.ts';
import { bounded, engineRuntime, formaTrackFor, formaWorlds, moduleFiles, timed, type CommonOptions, type OpResult } from './engine-ops.ts';
import { floats, readGlb } from './glb.ts';
import { ROOT } from './node-runtime.ts';
import {exportMission,missionWorld,storeMission} from './forma-mission.ts'
import {prepareMission} from '../packages/engine-runtime/src/forma-mission.ts'
import {planMission} from '../packages/engine-runtime/src/mission-plan.ts'
import {reviseBundle,compareMissions} from '../packages/engine-runtime/src/mission-edits.ts'
import { Raster } from './png.ts';

const fail = (code: string, error: string, extra: Record<string, unknown> = {}) => ({ ok: false as const, code, error, ...extra });

/** Resolves `p` inside the engine project or returns null. */
export function insideRoot(p: string): string | null {
  const root = resolve(ROOT);
  const full = resolve(root, p);
  return full === root || full.startsWith(root + sep) ? full : null;
}

// --- Content store ------------------------------------------------------------

export const ID_RE = /^[a-z0-9][a-z0-9.-]{0,63}$/;
type Kind = 'controllers' | 'cameras' | 'animations' | 'games';

interface Doc<T> {
  kind: Kind;
  id: string;
  schema: 1;
  revision: number;
  data: T;
}

function contentDir(): string {
  const dir = insideRoot(process.env.ENGINE_CONTENT_DIR ?? 'content');
  if (!dir) throw new Error('CONTENT_DIR_OUTSIDE_PROJECT');
  return dir;
}

const docPath = (kind: Kind, id: string) => join(contentDir(), kind, `${id}.json`);

function readDoc<T>(kind: Kind, id: string): Doc<T> | null {
  const p = docPath(kind, id);
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as Doc<T>) : null;
}

function listDocs<T>(kind: Kind): Doc<T>[] {
  const dir = join(contentDir(), kind);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Doc<T>);
}

/** Leaf-level differences between two JSON values: `[{path, from, to}]`. */
export function diff(a: unknown, b: unknown, path = ''): { path: string; from: unknown; to: unknown }[] {
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    return keys.flatMap((k) => diff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], path ? `${path}.${k}` : k));
  }
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [{ path: path || '.', from: a ?? null, to: b ?? null }];
}

interface WriteOpts {
  expectedRevision?: number;
  dryRun?: boolean;
  max?: number;
}

/**
 * Creates (`expectedRevision` omitted or 0) or updates a document. Fails
 * with REVISION_CONFLICT if the stored revision differs.
 */
function writeDoc<T>(kind: Kind, id: string, data: T, o: WriteOpts) {
  if (!ID_RE.test(id)) return fail('ID_INVALID', `id muss ${ID_RE} entsprechen`);
  const current = readDoc<T>(kind, id);
  const expected = o.expectedRevision ?? 0;
  const actual = current?.revision ?? 0;
  if (expected !== actual) {
    return fail(current ? 'REVISION_CONFLICT' : 'NOT_FOUND', current ? `Revision ist ${actual}, erwartet ${expected}` : `${kind}/${id} existiert nicht`, { revision: actual });
  }
  const changes = diff(current?.data ?? null, data);
  const next: Doc<T> = { kind, id, schema: 1, revision: actual + 1, data };
  const res = { ok: true as const, id, kind, dryRun: !!o.dryRun, created: !current, revision: o.dryRun ? actual : next.revision, changes: bounded(changes, o.max ?? 30) };
  if (o.dryRun || changes.length === 0) return { ...res, revision: actual, written: false };
  const p = docPath(kind, id);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(`${p}.tmp`, `${JSON.stringify(next, null, 2)}\n`);
  renameSync(`${p}.tmp`, p);
  return { ...res, written: true, file: `${kind}/${id}.json` };
}

// --- engine_modules / engine_dependencies --------------------------------------

/** Module id of a source file: Rust top-level module, TS first path segment. */
function unitOf(file: string): { area: string; unit: string } | null {
  let m = /^crates\/(engine-core|engine-wasm)\/src\/([^/.]+)/.exec(file);
  if (m) return { area: m[1], unit: m[2] === 'lib' ? m[1] : m[2] };
  m = /^packages\/(engine-runtime|renderer-three)\/src\/([^/.]+)/.exec(file);
  if (m) return { area: m[1], unit: m[2] };
  return null;
}

interface Unit {
  id: string;
  area: string;
  files: number;
  lines: number;
  exports: number;
}

function units(): Map<string, Unit & { paths: string[] }> {
  const out = new Map<string, Unit & { paths: string[] }>();
  for (const { file } of moduleFiles()) {
    const u = unitOf(file);
    if (!u || !/\.(rs|ts)$/.test(file)) continue;
    const id = `${u.area}:${u.unit}`;
    const text = readFileSync(join(ROOT, file), 'utf8');
    const e = out.get(id) ?? { id, area: u.area, files: 0, lines: 0, exports: 0, paths: [] };
    e.files++;
    e.lines += text.split('\n').length;
    e.exports += (text.match(/^\s*pub(?:\([^)]*\))?\s+(?:fn|struct|enum|trait|const|type)\s|^export\s/gm) ?? []).length;
    e.paths.push(file);
    out.set(id, e);
  }
  return out;
}

export function engine_modules(opts: CommonOptions = {}): Promise<OpResult> {
  return timed('engine_modules', async () => {
    const list = [...units().values()].map(({ paths, ...u }) => (opts.detail ? { ...u, paths } : u));
    const areas: Record<string, { units: number; lines: number }> = {};
    for (const u of list) {
      const a = (areas[u.area] ??= { units: 0, lines: 0 });
      a.units++;
      a.lines += u.lines;
    }
    return { ok: true, areas, modules: bounded(list, opts.max ?? 40) };
  });
}

/** Strongly connected components with more than one node (= cycles). */
function cycles(nodes: string[], edges: Map<string, Set<string>>): string[][] {
  let index = 0;
  const idx = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const on = new Set<string>();
  const out: string[][] = [];
  const visit = (v: string) => {
    idx.set(v, index);
    low.set(v, index++);
    stack.push(v);
    on.add(v);
    for (const w of edges.get(v) ?? []) {
      if (!idx.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (on.has(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!));
    }
    if (low.get(v) === idx.get(v)) {
      const comp: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        on.delete(w);
        comp.push(w);
      } while (w !== v);
      if (comp.length > 1) out.push(comp.sort());
    }
  };
  for (const n of nodes) if (!idx.has(n)) visit(n);
  return out;
}

export function engine_dependencies(opts: CommonOptions & { module?: string } = {}): Promise<OpResult> {
  return timed('engine_dependencies', async () => {
    const us = units();
    const edges = new Map<string, Set<string>>();
    const external = new Map<string, Set<string>>();
    for (const u of us.values()) {
      const out = new Set<string>();
      const ext = new Set<string>();
      for (const file of u.paths) {
        const full = readFileSync(join(ROOT, file), 'utf8');
        // Test modules may use anything; they are not part of the build graph.
        const text = file.endsWith('.rs') ? full.split('#[cfg(test)]')[0] : full;
        if (file.endsWith('.rs')) {
          for (const m of text.matchAll(/crate::([a-z_][a-z0-9_]*)/g)) out.add(`${u.area}:${m[1]}`);
          for (const m of text.matchAll(/^use\s+(?:crate::\{([^}]*)\}|([a-z_][a-z0-9_]*))/gm)) {
            if (m[1]) for (const part of m[1].split(',')) out.add(`${u.area}:${part.trim().split('::')[0]}`);
            if (m[2] && m[2] !== 'crate' && m[2] !== 'std' && m[2] !== 'super' && m[2] !== 'self') ext.add(m[2].replace(/_/g, '-'));
          }
        } else {
          // Type-only declarations disappear before runtime and cannot form import cycles.
          const runtime = text.replace(/^\s*(?:import|export)\s+type\s+(?:\{[^}]*\}|\w+)\s+from\s+['"][^'"]+['"]/gm, '');
          for (const m of runtime.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)) {
            const spec = m[1];
            if (!spec.startsWith('.')) {
              ext.add(spec.startsWith('node:') ? 'node' : spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/'));
              continue;
            }
            const target = unitOf(relative(ROOT, resolve(ROOT, dirname(file), spec)).split(sep).join('/'));
            if (target) out.add(`${target.area}:${target.unit}`);
          }
        }
      }
      out.delete(u.id);
      edges.set(u.id, new Set([...out].filter((t) => us.has(t))));
      external.set(u.id, ext);
    }
    const nodes = [...us.keys()];
    const cyc = cycles(nodes, edges);
    // Transitive closure per unit: what a game pulls in by importing it.
    const closure = (id: string) => {
      const seen = new Set<string>([id]);
      const todo = [id];
      while (todo.length) for (const t of edges.get(todo.pop()!) ?? []) if (!seen.has(t)) (seen.add(t), todo.push(t));
      return seen;
    };
    const pick = opts.module ? nodes.filter((n) => n === opts.module || n.endsWith(`:${opts.module}`)) : nodes;
    if (opts.module && !pick.length) return fail('MODULE_UNKNOWN', `Modul ${opts.module} unbekannt`, { modules: bounded(nodes, opts.max ?? 40) });
    const items = pick.map((id) => {
      const c = closure(id);
      const ext = [...(external.get(id) ?? [])].sort();
      return {
        id,
        uses: [...(edges.get(id) ?? [])].sort(),
        external: ext,
        closure: opts.detail ? [...c].sort() : c.size,
        closureLines: [...c].reduce((a, k) => a + (us.get(k)?.lines ?? 0), 0),
      };
    });
    return {
      ok: cyc.length === 0,
      ...(cyc.length ? { code: 'DEPENDENCY_CYCLE' } : {}),
      cycles: cyc,
      edges: [...edges.values()].reduce((a, s) => a + s.size, 0),
      modules: bounded(items, opts.max ?? 40),
    };
  });
}

// --- game_preview -----------------------------------------------------------------

type Rgb = [number, number, number];

interface PreviewScene {
  engine: EngineBridge;
  input?: (tick: number) => [number, number, number];
}

async function previewScene(scene: string): Promise<PreviewScene | ReturnType<typeof fail>> {
  const rt = await engineRuntime();
  const [kind, arg = ''] = scene.split(':');
  if (kind === 'sandbox') {
    if (!(arg in SANDBOX_SCENARIOS)) return fail('SCENE_UNKNOWN', `Sandbox-Szenario ${arg} unbekannt`, { scenarios: Object.keys(SANDBOX_SCENARIOS) });
    const engine = new EngineBridge(rt, 0, 60);
    buildSandbox(engine.raw, arg as SandboxScenario);
    return { engine, input: () => [0, 1, 0] };
  }
  if (kind === 'course') {
    const engine = new EngineBridge(rt, 0, 60);
    addCourse(engine.raw, buildCourse());
    engine.raw.spawn_character(0, 0.05, 4, Math.PI, characterArray());
    return { engine, input: (t) => (t < 120 ? [0, 1, CHARACTER_ACTION.run] : [1, 0, t % 40 === 0 ? CHARACTER_ACTION.jump : 0]) };
  }
  const script = DRIVE_SCRIPTS.find((d) => d.id === (kind === 'drive' ? arg : 'slalom'));
  if (kind === 'drive') {
    if (!script) return fail('SCENE_UNKNOWN', `Fahrskript ${arg} unbekannt`, { scripts: DRIVE_SCRIPTS.map((d) => d.id) });
    const meta: ReplayMeta = { format: 'engine-replay', version: 1, scene: 'racing', tickRate: 60 };
    const { engine } = buildReplayScene(rt, { ...meta, setup: 2 });
    return { engine, input: (t) => script.input(t) as [number, number, number] };
  }
  if (kind === 'forma') {
    const world = arg ? formaWorlds().find((w) => w === arg || w.startsWith(`${arg}@`) || w.includes(arg)) : undefined;
    const track = world ? await formaTrackFor(world) : undefined;
    if (!track) return fail('SCENE_UNKNOWN', `Forma-Welt ${arg} unbekannt`, { worlds: formaWorlds() });
    const engine = new EngineBridge(rt, track.halfExtent, 60);
    setupRacing(engine, track);
    return { engine, input: (t) => script!.input(t) as [number, number, number] };
  }
  return fail('SCENE_UNKNOWN', `Szene ${scene} unbekannt`, { scenes: ['sandbox:<szenario>', 'course', 'drive:<skript>', 'forma:<welt>'] });
}

/**
 * Renders a compact top-down contact sheet (PNG file, no image data in the
 * response): `frames` tiles over `ticks` simulation ticks.
 */
export function game_preview(opts: CommonOptions & { scene?: string; frames?: number; ticks?: number; size?: number } = {}): Promise<OpResult> {
  return timed('game_preview', async () => {
    const scene = opts.scene ?? 'sandbox:pit-100';
    const frames = Math.min(8, Math.max(1, Math.floor(opts.frames ?? 4)));
    const size = Math.min(256, Math.max(64, Math.floor(opts.size ?? 160)));
    const ticks = Math.min(3600, Math.max(frames, Math.floor(opts.ticks ?? 240)));
    const ps = await previewScene(scene);
    if ('ok' in ps) return ps;
    const { engine } = ps;
    try {
      const rt = await engineRuntime();
      const raw = engine.raw;
      // Statics as XZ rectangles (world AABB of each shape), highest last.
      const n = raw.sync_statics();
      const s = new Float32Array(rt.memory.buffer, raw.statics_ptr(), n * STATIC_STRIDE).slice();
      const rects: { x0: number; z0: number; x1: number; z1: number; top: number }[] = [];
      for (let i = 0; i < n; i++) {
        const o = i * STATIC_STRIDE;
        const kind = s[o + 1];
        const [cx, cy, cz, a, b, c, qx, qy, qz, qw] = s.subarray(o + 2, o + 12);
        let hx: number, hy: number, hz: number;
        if (kind === STATIC_KIND.sphere) [hx, hy, hz] = [a, a, a];
        else if (kind === STATIC_KIND.cylinder) [hx, hy, hz] = [a, b, a];
        else [hx, hy, hz] = [a, b, c];
        // |R| · h for the rotated extents.
        const m = [
          1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw),
          2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw),
          2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy),
        ];
        const ex = Math.abs(m[0]) * hx + Math.abs(m[1]) * hy + Math.abs(m[2]) * hz;
        const ey = Math.abs(m[3]) * hx + Math.abs(m[4]) * hy + Math.abs(m[5]) * hz;
        const ez = Math.abs(m[6]) * hx + Math.abs(m[7]) * hy + Math.abs(m[8]) * hz;
        rects.push({ x0: cx - ex, z0: cz - ez, x1: cx + ex, z1: cz + ez, top: cy + ey });
      }
      rects.sort((p, q) => p.top - q.top);
      const shots: { tick: number; pts: { x: number; z: number; flags: number }[] }[] = [];
      for (let f = 0; f < frames; f++) {
        const until = Math.round(((f + 1) / frames) * ticks);
        while (raw.tick < until) {
          const [x, y, a] = ps.input?.(raw.tick) ?? [0, 0, 0];
          raw.set_input(x, y, a);
          raw.step();
        }
        const snap = engine.syncTransforms();
        const pts = [];
        for (let i = 0; i < snap.count; i++) {
          const info = raw.entity_info(snap.ids[i]);
          pts.push({ x: snap.data[i * snap.stride], z: snap.data[i * snap.stride + 2], flags: info[18] });
        }
        shots.push({ tick: raw.tick, pts });
      }
      // View: entities over all frames, padded; statics only where they overlap.
      const all = shots.flatMap((sh) => sh.pts);
      let [x0, x1, z0, z1] = all.length ? [Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x)), Math.min(...all.map((p) => p.z)), Math.max(...all.map((p) => p.z))] : [-20, 20, -20, 20];
      const pad = Math.max(10, 0.15 * Math.max(x1 - x0, z1 - z0));
      [x0, x1, z0, z1] = [x0 - pad, x1 + pad, z0 - pad, z1 + pad];
      const span = Math.max(x1 - x0, z1 - z0);
      const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
      const cols = Math.min(frames, 4);
      const rows = Math.ceil(frames / cols);
      const img = new Raster(cols * size + (cols - 1) * 2, rows * size + (rows - 1) * 2, [8, 9, 12]);
      const tops = rects.map((r) => r.top);
      const [tMin, tMax] = [Math.min(0, ...tops), Math.max(1, ...tops)];
      shots.forEach((sh, f) => {
        const ox = (f % cols) * (size + 2);
        const oy = Math.floor(f / cols) * (size + 2);
        img.rect(ox, oy, ox + size - 1, oy + size - 1, [24, 27, 34]);
        // +X right, +Z up in the image.
        const px = (x: number) => ox + ((x - mx) / span + 0.5) * (size - 1);
        const py = (z: number) => oy + (0.5 - (z - mz) / span) * (size - 1);
        const clipX = (v: number) => Math.min(ox + size - 1, Math.max(ox, v));
        const clipY = (v: number) => Math.min(oy + size - 1, Math.max(oy, v));
        for (const r of rects) {
          if (r.x1 - r.x0 > span * 3 && r.z1 - r.z0 > span * 3) continue; // ground slabs
          const g = 60 + Math.round(((r.top - tMin) / (tMax - tMin)) * 120);
          const a = [clipX(px(r.x0)), clipY(py(r.z1)), clipX(px(r.x1)), clipY(py(r.z0))];
          if (a[0] < a[2] || a[1] < a[3]) img.rect(a[0], a[1], a[2], a[3], [g, g, g + 10]);
        }
        for (const p of sh.pts) {
          const c: Rgb = p.flags & 1 ? [230, 72, 62] : p.flags & 32 ? [80, 210, 120] : p.flags & 8 ? [90, 169, 255] : [240, 200, 80];
          const [x, y] = [px(p.x), py(p.z)];
          if (x >= ox && x < ox + size && y >= oy && y < oy + size) img.rect(x - 1, y - 1, x + 1, y + 1, c);
        }
      });
      const dir = insideRoot('.engine/previews')!;
      mkdirSync(dir, { recursive: true });
      const name = `${scene.replace(/[^a-z0-9.-]+/gi, '_')}.png`;
      const png = img.png();
      writeFileSync(join(dir, name), png);
      return {
        ok: true,
        file: `.engine/previews/${name}`,
        width: img.width,
        height: img.height,
        bytes: png.length,
        view: { centerX: +mx.toFixed(2), centerZ: +mz.toFixed(2), span: +span.toFixed(2) },
        legend: { vehicle: 'rot', character: 'grün', dynamic: 'blau', other: 'gelb', statics: 'grau (heller = höher)' },
        frames: bounded(shots.map((sh) => ({ tick: sh.tick, entities: sh.pts.length })), opts.max ?? 8),
        statics: n,
      };
    } finally {
      engine.dispose();
    }
  });
}

// --- replay_compare ----------------------------------------------------------------

async function replayBytes(src: { file?: string; script?: string }): Promise<Uint8Array | ReturnType<typeof fail>> {
  const rt = await engineRuntime();
  if (src.file) {
    const p = insideRoot(src.file);
    if (!p) return fail('PATH_OUTSIDE_PROJECT', 'Replay-Dateien nur innerhalb des Engine-Projekts');
    if (!existsSync(p)) return fail('FILE_NOT_FOUND', `Datei nicht gefunden: ${src.file}`);
    return new Uint8Array(readFileSync(p));
  }
  if (src.script) {
    if (!DRIVE_SCRIPTS.some((d) => d.id === src.script)) return fail('SCRIPT_UNKNOWN', `unbekanntes Skript ${src.script}`, { scripts: DRIVE_SCRIPTS.map((d) => d.id) });
    return recordDriveScript(rt, src.script);
  }
  return fail('INPUT_INVALID', 'file oder script angeben');
}

/** Plays two replays in lockstep and reports the first tick whose state hashes differ. */
export function replay_compare(opts: CommonOptions & { a?: { file?: string; script?: string }; b?: { file?: string; script?: string } } = {}): Promise<OpResult> {
  return timed('replay_compare', async () => {
    const rt = await engineRuntime();
    const ba = await replayBytes(opts.a ?? {});
    if (!(ba instanceof Uint8Array)) return ba;
    const bb = await replayBytes(opts.b ?? {});
    if (!(bb instanceof Uint8Array)) return bb;
    const sa = JSON.parse(rt.wasm.replay_summary(ba));
    const sb = JSON.parse(rt.wasm.replay_summary(bb));
    if (!sa.ok || !sb.ok) return fail('REPLAY_INVALID', 'Replay ungültig', { a: sa, b: sb });
    const ma = decodeMeta(rt, ba);
    const mb = decodeMeta(rt, bb);
    const metaDiff = diff(ma, mb).map((d) => d.path);
    return {
      ok:true,
      ...await compareReplays(rt,ba,bb,{track:formaTrackFor,max:opts.max}),
      metaDiff: bounded(metaDiff,opts.max ?? 20),
      ...(opts.detail ? {meta:{a:ma,b:mb}} : {}),
    };
  });
}

// --- Controllers ---------------------------------------------------------------------

interface ControllerData {
  label?: string;
  config: CharacterConfig;
}

async function controllerSmoke(cfg: CharacterConfig) {
  const rt = await engineRuntime();
  const engine = new EngineBridge(rt, 0, 60);
  try {
    const raw = engine.raw;
    // Flat floor: the numbers describe the controller, not a level.
    raw.add_static_box(0, -0.5, 0, 200, 0.5, 200, 0);
    const id = raw.spawn_character(0, 0.05, 0, 0, characterArray(cfg));
    if (!id) return { valid: false as const, error: raw.last_error };
    const run = (x: number, y: number, a: number, n: number) => {
      raw.set_input(x, y, a);
      let apex = -Infinity;
      for (let i = 0; i < n; i++) {
        raw.step();
        apex = Math.max(apex, raw.entity_info(id)[1]);
      }
      return apex;
    };
    run(0, 0, 0, 30);
    run(1, 0, 0, 60);
    const walk = readCharacter(raw, id)!.speed;
    run(1, 0, CHARACTER_ACTION.run, 60);
    const runSpeed = readCharacter(raw, id)!.speed;
    const y0 = raw.entity_info(id)[1];
    const apex = run(0, 0, CHARACTER_ACTION.jump, 90) - y0;
    const st = readCharacter(raw, id)!;
    const r = (v: number) => +v.toFixed(3);
    return { valid: true as const, walkSpeed: r(walk), runSpeed: r(runSpeed), jumpHeight: r(apex), groundedAfter: st.grounded };
  } finally {
    engine.dispose();
  }
}

function checkConfig(partial: Record<string, unknown>) {
  const unknown = Object.keys(partial).filter((k) => !(CHARACTER_PARAMS as readonly string[]).includes(k));
  if (unknown.length) return fail('CONTROLLER_PARAM_UNKNOWN', `unbekannte Parameter: ${unknown.join(', ')}`, { params: CHARACTER_PARAMS });
  const bad = Object.entries(partial).filter(([, v]) => typeof v !== 'number' || !Number.isFinite(v)).map(([k]) => k);
  if (bad.length) return fail('CONTROLLER_VALUE_INVALID', `keine endlichen Zahlen: ${bad.join(', ')}`);
  return null;
}

export function controller_outline(opts: CommonOptions & { id?: string } = {}): Promise<OpResult> {
  return timed('controller_outline', async () => {
    if (opts.id) {
      const doc = readDoc<ControllerData>('controllers', opts.id);
      if (!doc) return fail('NOT_FOUND', `controllers/${opts.id} existiert nicht`);
      return { ok: true, id: doc.id, revision: doc.revision, label: doc.data.label, config: opts.detail ? doc.data.config : diffFromDefault(doc.data.config), ...(opts.detail ? { smoke: await controllerSmoke(doc.data.config) } : {}) };
    }
    const docs = listDocs<ControllerData>('controllers');
    return {
      ok: true,
      kind: 'character',
      params: opts.detail ? DEFAULT_CHARACTER : CHARACTER_PARAMS,
      actions: CHARACTER_ACTION,
      controllers: bounded(docs.map((d) => ({ id: d.id, revision: d.revision, label: d.data.label, changed: Object.keys(diffFromDefault(d.data.config)).length })), opts.max ?? 20),
    };
  });
}

function diffFromDefault(cfg: CharacterConfig): Partial<CharacterConfig> {
  return Object.fromEntries(Object.entries(cfg).filter(([k, v]) => DEFAULT_CHARACTER[k as keyof CharacterConfig] !== v));
}

export function controller_create(opts: CommonOptions & { id?: string; label?: string; config?: Record<string, unknown>; dryRun?: boolean } = {}): Promise<OpResult> {
  return timed('controller_create', async () => {
    if (!opts.id || !ID_RE.test(opts.id)) return fail('ID_INVALID', `id muss ${ID_RE} entsprechen`);
    if (readDoc('controllers', opts.id)) return fail('ALREADY_EXISTS', `controllers/${opts.id} existiert bereits (controller_update verwenden)`);
    const bad = checkConfig(opts.config ?? {});
    if (bad) return bad;
    const config = { ...DEFAULT_CHARACTER, ...(opts.config as Partial<CharacterConfig>) };
    const smoke = await controllerSmoke(config);
    if (!smoke.valid) return fail('CONTROLLER_INVALID', 'Konfiguration von der Engine abgelehnt', { engineError: smoke.error });
    return { ...writeDoc<ControllerData>('controllers', opts.id, { label: opts.label, config }, { dryRun: opts.dryRun, max: opts.max }), smoke };
  });
}

export function controller_update(opts: CommonOptions & { id?: string; expectedRevision?: number; label?: string; changes?: Record<string, unknown>; dryRun?: boolean } = {}): Promise<OpResult> {
  return timed('controller_update', async () => {
    const doc = opts.id ? readDoc<ControllerData>('controllers', opts.id) : null;
    if (!opts.id || !doc) return fail('NOT_FOUND', `controllers/${opts.id ?? '?'} existiert nicht`);
    if (opts.expectedRevision === undefined) return fail('REVISION_REQUIRED', 'expectedRevision angeben (aus controller_outline)', { revision: doc.revision });
    const bad = checkConfig(opts.changes ?? {});
    if (bad) return bad;
    const config = { ...doc.data.config, ...(opts.changes as Partial<CharacterConfig>) };
    const smoke = await controllerSmoke(config);
    if (!smoke.valid) return fail('CONTROLLER_INVALID', 'Konfiguration von der Engine abgelehnt', { engineError: smoke.error });
    return { ...writeDoc<ControllerData>('controllers', opts.id, { label: opts.label ?? doc.data.label, config }, { expectedRevision: opts.expectedRevision, dryRun: opts.dryRun, max: opts.max }), smoke };
  });
}

// --- Cameras --------------------------------------------------------------------------

export const CAMERA_MODE_PARAMS: Record<CameraPreset['mode'], string[]> = {
  third: Object.keys(THIRD_PERSON_DEFAULTS),
  chase: Object.keys(CHASE_DEFAULTS),
  first: ['eyeHeight', 'minPitch', 'maxPitch', 'fov', 'lockYaw'],
  orbit: ['distance', 'minDistance', 'maxDistance', 'yaw', 'pitch', 'minPitch', 'maxPitch', 'autoRotate', 'center', 'fov', 'zoomStep'],
  free: ['speed', 'fastFactor', 'fov'],
};

function cameraSmoke(p: CameraPreset) {
  const rig = new CameraRig(createMode(p), { fov: p.fov, shake: p.shake });
  let ok = true;
  for (let i = 0; i < 120; i++) {
    const pose = rig.update(1 / 60, { position: [0, 0, i * 0.2], yaw: i * 0.01, height: 1.6 }, { lookX: 0.01, lookY: 0, zoom: i === 60 ? 1 : 0 });
    ok &&= [...pose.position, ...pose.look, pose.fov, pose.roll].every(Number.isFinite);
  }
  const r = (v: number) => +v.toFixed(3);
  return { finite: ok, fov: r(rig.pose.fov), distance: r(Math.hypot(rig.pose.position[0], rig.pose.position[1] - 1.6, rig.pose.position[2] - 119 * 0.2)) };
}

export function camera_outline(opts: CommonOptions & { id?: string } = {}): Promise<OpResult> {
  return timed('camera_outline', async () => {
    const stored = listDocs<CameraPreset>('cameras');
    if (opts.id) {
      const doc = readDoc<CameraPreset>('cameras', opts.id);
      const p = doc?.data ?? findPreset(opts.id);
      if (!p) return fail('NOT_FOUND', `Kamera ${opts.id} unbekannt`);
      return { ok: true, builtIn: !doc, revision: doc?.revision ?? 0, preset: p, modeParams: CAMERA_MODE_PARAMS[p.mode], smoke: cameraSmoke(p) };
    }
    const brief = (p: CameraPreset) => (opts.detail ? p : { id: p.id, version: p.version, mode: p.mode, label: p.label });
    return {
      ok: true,
      modes: opts.detail ? CAMERA_MODE_PARAMS : Object.keys(CAMERA_MODE_PARAMS),
      builtIn: bounded(CAMERA_PRESETS.map(brief), opts.max ?? 20),
      stored: bounded(stored.map((d) => ({ ...brief(d.data), revision: d.revision })), opts.max ?? 20),
    };
  });
}

export function camera_apply(opts: CommonOptions & { id?: string; base?: string; label?: string; params?: Record<string, unknown>; fov?: CameraPreset['fov']; shake?: CameraPreset['shake']; transition?: number; expectedRevision?: number; dryRun?: boolean } = {}): Promise<OpResult> {
  return timed('camera_apply', async () => {
    if (!opts.id || !ID_RE.test(opts.id)) return fail('ID_INVALID', `id muss ${ID_RE} entsprechen`);
    if (CAMERA_PRESETS.some((p) => p.id === opts.id)) return fail('CAMERA_ID_RESERVED', `${opts.id} ist ein eingebautes Preset; eigene id wählen und base setzen`);
    const doc = readDoc<CameraPreset>('cameras', opts.id);
    if (doc && opts.expectedRevision === undefined) return fail('REVISION_REQUIRED', 'expectedRevision angeben (aus camera_outline)', { revision: doc.revision });
    const base = doc?.data ?? (opts.base ? findPreset(opts.base) : undefined);
    if (!base) return fail('CAMERA_BASE_UNKNOWN', `base ${opts.base ?? '?'} unbekannt`, { presets: CAMERA_PRESETS.map((p) => p.id) });
    const unknown = Object.keys(opts.params ?? {}).filter((k) => !CAMERA_MODE_PARAMS[base.mode].includes(k));
    if (unknown.length) return fail('CAMERA_PARAM_UNKNOWN', `unbekannt für Modus ${base.mode}: ${unknown.join(', ')}`, { params: CAMERA_MODE_PARAMS[base.mode] });
    const preset: CameraPreset = {
      ...base,
      id: opts.id,
      version: doc ? base.version : 1,
      label: opts.label ?? (doc ? base.label : `${base.label} (angepasst)`),
      params: { ...base.params, ...(opts.params as CameraPreset['params']) },
      ...(opts.fov ? { fov: { ...base.fov, ...opts.fov } as CameraPreset['fov'] } : {}),
      ...(opts.shake ? { shake: { ...base.shake, ...opts.shake } } : {}),
      ...(opts.transition !== undefined ? { transition: opts.transition } : {}),
    };
    const errors = validatePreset(preset);
    if (errors.length) return fail(errors[0], 'Preset ungültig', { errors });
    const smoke = cameraSmoke(preset);
    if (!smoke.finite) return fail('CAMERA_VALUE_INVALID', 'Kamera liefert keine endliche Pose');
    return { ...writeDoc<CameraPreset>('cameras', opts.id, preset, { expectedRevision: doc ? opts.expectedRevision : 0, dryRun: opts.dryRun, max: opts.max }), smoke };
  });
}

// --- Animations ------------------------------------------------------------------------

const MANNEQUIN = 'examples/web-demo/public/assets/mannequin.glb';

interface ClipFeature {
  name: string;
  duration: number;
  loop: boolean;
  /** Per bone: mean and amplitude of the rotation angle (rad), hips height range. */
  vector: number[];
}

function clipFeatures(): { clips: ClipFeature[]; bones: string[]; extras: Record<string, unknown>; copyright?: string } {
  const g = readGlb(insideRoot(MANNEQUIN)!);
  const joints = g.json.skins?.[0].joints ?? [];
  const bones = joints.map((j) => g.json.nodes[j].name ?? `node${j}`);
  const clips = (g.json.animations ?? []).map((a) => {
    const times = floats(g, a.samplers[0].input);
    const vector: number[] = [];
    for (const j of joints) {
      const ch = a.channels.find((c) => c.target.node === j && c.target.path === 'rotation');
      const q = ch ? floats(g, a.samplers[ch.sampler].output) : new Float32Array(0);
      const ang: number[] = [];
      for (let i = 0; i + 3 < q.length; i += 4) ang.push(2 * Math.acos(Math.min(1, Math.abs(q[i + 3]))));
      const mean = ang.length ? ang.reduce((s, v) => s + v, 0) / ang.length : 0;
      const amp = ang.length ? Math.max(...ang) - Math.min(...ang) : 0;
      vector.push(mean, amp);
    }
    const tr = a.channels.find((c) => c.target.path === 'translation');
    const t = tr ? floats(g, a.samplers[tr.sampler].output) : new Float32Array(0);
    const ys = Array.from({ length: t.length / 3 }, (_, i) => t[i * 3 + 1]);
    vector.push(ys.length ? Math.min(...ys) : 0, ys.length ? Math.max(...ys) - Math.min(...ys) : 0);
    return { name: a.name, duration: times[times.length - 1] ?? 0, loop: !!a.extras?.loop, vector };
  });
  return { clips, bones, extras: g.json.asset.extras ?? {}, copyright: g.json.asset.copyright };
}

interface AnimationOverlay {
  base: string;
  states?: Record<string, { clip?: string; speedRef?: number; speedMin?: number; speedMax?: number }>;
  transitions?: { from: string; to: string; duration: number }[];
}

function applyOverlay(base: GraphDef, o: AnimationOverlay): GraphDef | ReturnType<typeof fail> {
  const g: GraphDef = structuredClone(base);
  for (const [id, ch] of Object.entries(o.states ?? {})) {
    const s = g.states.find((x) => x.id === id);
    if (!s) return fail('ANIM_STATE_UNKNOWN', `Zustand ${id} unbekannt`, { states: g.states.map((x) => x.id) });
    if (ch.clip) s.clip = ch.clip;
    if (ch.speedRef !== undefined || ch.speedMin !== undefined || ch.speedMax !== undefined) {
      if (!s.speed) return fail('ANIM_SPEED_UNSUPPORTED', `Zustand ${id} hat keine Tempo-Kopplung`);
      s.speed = { ...s.speed, ...(ch.speedRef !== undefined ? { ref: ch.speedRef } : {}), ...(ch.speedMin !== undefined ? { min: ch.speedMin } : {}), ...(ch.speedMax !== undefined ? { max: ch.speedMax } : {}) };
    }
  }
  for (const t of o.transitions ?? []) {
    const hits = g.transitions.filter((x) => x.from === t.from && x.to === t.to);
    if (!hits.length) return fail('ANIM_TRANSITION_UNKNOWN', `Übergang ${t.from}->${t.to} unbekannt`);
    for (const h of hits) h.duration = t.duration;
  }
  return g;
}

function graphSmoke(def: GraphDef, clips: { name: string; duration: number }[]) {
  const g = new AnimationGraph(def, clips);
  const seen = new Set<string>([g.current]);
  let maxErr = 0;
  let events = 0;
  for (let i = 0; i < 900; i++) {
    const phase = Math.floor(i / 90) % 6;
    const p: Params = [{ speed: 0, grounded: 1 }, { speed: 2, grounded: 1 }, { speed: 7, grounded: 1 }, { speed: 7, grounded: 1, jumped: i % 90 === 0 ? 1 : 0 }, { speed: 0, grounded: 0, airTime: 1, vy: -3 }, { speed: 0, grounded: 1, crouching: 1 }][phase];
    events += g.update(1 / 60, p).length;
    seen.add(g.current);
    maxErr = Math.max(maxErr, Math.abs(g.layers().reduce((a, l) => a + l.weight, 0) - 1));
  }
  return { statesVisited: [...seen].sort(), events, weightError: +maxErr.toExponential(1) };
}

export function animation_outline(opts: CommonOptions & { preset?: string } = {}): Promise<OpResult> {
  return timed('animation_outline', async () => {
    const f = clipFeatures();
    const stored = listDocs<AnimationOverlay>('animations');
    if (opts.preset) {
      const p = ANIMATION_PRESETS.find((x) => x.id === opts.preset);
      const doc = p ? null : readDoc<AnimationOverlay>('animations', opts.preset);
      const base = p ?? ANIMATION_PRESETS.find((x) => x.id === doc?.data.base);
      if (!base) return fail('NOT_FOUND', `Preset ${opts.preset} unbekannt`);
      const graph = doc ? applyOverlay(base.graph, doc.data) : base.graph;
      if ('ok' in graph) return graph;
      const states = graph.states.map((s) => (opts.detail ? s : { id: s.id, clip: s.clip, loop: s.loop, speed: s.speed?.ref }));
      const transitions = graph.transitions.map((t) => `${t.from}->${t.to} ${t.duration}s${t.finished ? ' (Ende)' : ''}${t.when ? ` [${t.when.map((c) => `${c.param}${c.op}${c.value}`).join(' & ')}]` : ''}`);
      return { ok: true, id: opts.preset, revision: doc?.revision ?? 0, base: base.id, version: base.version, rig: base.rig.id, states: bounded(states, opts.max ?? 20), transitions: bounded(transitions, opts.max ?? 20) };
    }
    const rig = checkRig(ANIMATION_PRESETS[0].rig, f.bones, f.extras as { rig?: string; rigVersion?: number });
    return {
      ok: true,
      asset: { file: MANNEQUIN, license: f.copyright, rig: f.extras, bones: f.bones.length },
      rigCheck: rig,
      clips: bounded(f.clips.map((c) => ({ name: c.name, duration: +c.duration.toFixed(3), loop: c.loop })), opts.max ?? 20),
      presets: bounded(ANIMATION_PRESETS.map((p) => ({ id: p.id, version: p.version, states: p.graph.states.length, transitions: p.graph.transitions.length })), opts.max ?? 20),
      stored: bounded(stored.map((d) => ({ id: d.id, revision: d.revision, base: d.data.base })), opts.max ?? 20),
    };
  });
}

/** Clips ranked by similarity of their motion features (1 = identical). */
export function animations_similar(opts: CommonOptions & { clip?: string } = {}): Promise<OpResult> {
  return timed('animations_similar', async () => {
    const { clips } = clipFeatures();
    const ref = clips.find((c) => c.name.toLowerCase() === (opts.clip ?? '').toLowerCase());
    if (!ref) return fail('ANIM_CLIP_UNKNOWN', `Clip ${opts.clip ?? '?'} unbekannt`, { clips: clips.map((c) => c.name) });
    // Vector layout: per bone [mean, amplitude], then hips [minY, rangeY].
    const part = (v: number[], k: 0 | 1) => v.filter((_, i) => i % 2 === k);
    const cos = (a: number[], b: number[]) => {
      const d = a.reduce((s, x, i) => s + x * b[i], 0);
      const n = Math.hypot(...a) * Math.hypot(...b);
      return n > 1e-9 ? d / n : a.every((x) => x === 0) && b.every((x) => x === 0) ? 1 : 0;
    };
    // Motion profile (which bones move, relative amplitudes) weighs most;
    // the mean pose separates e.g. crouching from standing cycles.
    const score = (c: ClipFeature) => 0.7 * cos(part(c.vector, 1), part(ref.vector, 1)) + 0.3 * cos(part(c.vector, 0), part(ref.vector, 0));
    const ranked = clips
      .filter((c) => c !== ref)
      .map((c) => ({ clip: c.name, similarity: +score(c).toFixed(3), loop: c.loop, duration: +c.duration.toFixed(3) }))
      .sort((a, b) => b.similarity - a.similarity);
    return { ok: true, clip: ref.name, method: 'Kosinus: 0,7 × Bewegungsprofil (Amplitude je Knochen) + 0,3 × mittlere Pose', similar: bounded(ranked, opts.max ?? 5) };
  });
}

export function animation_apply(opts: CommonOptions & AnimationOverlayInput = {}): Promise<OpResult> {
  return timed('animation_apply', async () => {
    if (!opts.id || !ID_RE.test(opts.id)) return fail('ID_INVALID', `id muss ${ID_RE} entsprechen`);
    if (ANIMATION_PRESETS.some((p) => p.id === opts.id)) return fail('ANIM_ID_RESERVED', `${opts.id} ist ein eingebautes Preset`);
    const doc = readDoc<AnimationOverlay>('animations', opts.id);
    if (doc && opts.expectedRevision === undefined) return fail('REVISION_REQUIRED', 'expectedRevision angeben (aus animation_outline)', { revision: doc.revision });
    const baseId = opts.base ?? doc?.data.base ?? 'character.locomotion';
    const base = ANIMATION_PRESETS.find((p) => p.id === baseId);
    if (!base) return fail('ANIM_BASE_UNKNOWN', `base ${baseId} unbekannt`);
    const overlay: AnimationOverlay = {
      base: baseId,
      states: { ...doc?.data.states, ...opts.states },
      transitions: [...(doc?.data.transitions ?? []).filter((t) => !(opts.transitions ?? []).some((n) => n.from === t.from && n.to === t.to)), ...(opts.transitions ?? [])],
    };
    const graph = applyOverlay(base.graph, overlay);
    if ('ok' in graph) return graph;
    const { clips } = clipFeatures();
    const problems = validateGraph(graph, clips);
    if (problems.length) return fail(problems[0].split(':')[0], 'Graph ungültig', { problems });
    const smoke = graphSmoke(graph, clips);
    return { ...writeDoc<AnimationOverlay>('animations', opts.id, overlay, { expectedRevision: doc ? opts.expectedRevision : 0, dryRun: opts.dryRun, max: opts.max }), smoke };
  });
}

interface AnimationOverlayInput {
  id?: string;
  base?: string;
  states?: AnimationOverlay['states'];
  transitions?: AnimationOverlay['transitions'];
  expectedRevision?: number;
  dryRun?: boolean;
}

interface GameArgs extends WriteOpts { id?:string; example?:string; file?:string; definition?:unknown }
export function game_definition(opts:GameArgs={}) {
  return timed('game_definition',async()=>{
    const {id,example,file}=opts;
    if(id!==undefined&&!ID_RE.test(id))return fail('ID_INVALID','Ungültige Spiel-ID');
    let data=opts.definition;
    if([example,file,data].filter(v=>v!==undefined).length>1)return fail('INPUT_INVALID','Eine Quelle angeben');
    if(file!==undefined) {
      const path=typeof file==='string'&&insideRoot(file);
      if(!path||!path.endsWith('.json')||!existsSync(path))return fail('INPUT_INVALID','JSON-Datei im Projekt erwartet');
      const parsed=JSON.parse(readFileSync(path,'utf8'));
      data=parsed?.kind==='games'?parsed.data:parsed;
    }
    if(example!==undefined) {
      if(!Object.hasOwn(examples,example))return fail('NOT_FOUND','Unbekanntes Beispiel');
      data=examples[example];
    }
    if(data===undefined&&!id)return {ok:true,examples:Object.keys(examples),games:listDocs<GameDefinition>('games').map(({id,revision})=>({id,revision}))};
    const stored=id?readDoc<GameDefinition>('games',id):null;
    if(data===undefined&&!stored)return fail('NOT_FOUND','Spiel nicht gefunden');
    try {
      const game=parseGame(data===undefined?stored!.data:data);
      const track=game.world==='arena'?undefined:await formaTrackFor(game.world);
      const {engine}=buildGame(await engineRuntime(),game,60,track);
      let initialHash;
      try { initialHash=engine.raw.state_hash();engine.raw.step(); } finally {engine.dispose()}
      if(id&&data!==undefined) return {...writeDoc('games',id,game,opts),initialHash};
      return {ok:true,revision:stored?.revision,definition:game,initialHash};
    }catch(error){return fail('GAME_INVALID',(error as Error).message)}
  });
}

export function game_generate(opts:WriteOpts & {prompt?:string;plan?:GamePlan;id?:string}={}){
  return timed('game_generate',async()=>{
    if((opts.prompt===undefined)===(opts.plan===undefined)||opts.prompt!==undefined&&typeof opts.prompt!=='string')
      return fail('INPUT_INVALID','Genau eine Spielidee oder einen Plan angeben')
    if(opts.id!==undefined&&(typeof opts.id!=='string'||!ID_RE.test(opts.id)||!Number.isInteger(opts.expectedRevision)))
      return fail('INPUT_INVALID','Zum Speichern ID und erwartete Revision angeben')
    try{
      const report=prepareGame(await engineRuntime(),opts.prompt??opts.plan!)
      if(!report.ok)return {...report,code:'PLAYTEST_FAILED',written:false,error:'Kein bestätigter Sieg bei allen Tickraten'}
      if(!opts.id)return {...report,written:false}
      return {...report,...writeDoc('games',opts.id,report.definition,opts)}
    }catch(error){return fail('GENERATION_INVALID',(error as Error).message)}
  })
}

export function forma_mission(opts:{prompt:string;base?:string;seconds?:number;mode?:'run'|'infiltration'|'prompt';barrier?:string;guards?:{spawn:string;patrol?:string}[];save?:boolean}){
  return timed('forma_mission',async()=>{
    try{
      if(opts.base!==undefined){
        if(typeof opts.base!=='string'||!/^(?:[0-9a-f]{64}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.json$/.test(opts.base))
          throw Error('Dateiname eines lokal gespeicherten Forma-Pakets erwartet')
        if(opts.mode||opts.seconds!==undefined||opts.guards||opts.barrier)throw Error('Mit base nur Folgeprompt und save angeben')
        const base=JSON.parse(readFileSync(join(ROOT,'.engine','forma-games',opts.base),'utf8'))
        const rt=await engineRuntime()
        const previous=await missionWorld(base)
        const before=prepareMission(rt,previous,base.options)
        const next=await reviseBundle(base,opts.prompt,(prompt,from)=>exportMission(ROOT,prompt,90,from))
        const world=next.worldChange?await missionWorld(next.bundle):previous
        const result=prepareMission(rt,world,next.bundle.options)
        const comparison=compareMissions(before,result)
        const file=opts.save===true?storeMission(ROOT,next.bundle):undefined
        return {ok:true,definition:result.definition,report:result.report,changes:next.changes,comparison,file}
      }
      const plan=opts.mode==='prompt'?planMission(opts.prompt):undefined
      if(plan&&opts.seconds!==undefined)throw Error('Zeitlimit direkt in der Spielidee angeben')
      const data=await exportMission(ROOT,plan?.worldPrompt??opts.prompt,plan?.seconds??opts.seconds)
      data.options={...data.options,mode:opts.mode,idea:plan?opts.prompt:undefined,barrier:opts.barrier,guards:opts.guards}
      const world=await missionWorld(data)
      const {definition,report}=prepareMission(await engineRuntime(),world,data.options)
      const file=opts.save===true?storeMission(ROOT,data):undefined
      return {ok:true,definition,report,file}
    }catch(error){return fail('FORMA_MISSION_FAILED',(error as Error).message)}
  })
}

export function game_assemble(opts:{prompt?:string;plan?:GamePlan;definition?:GameDefinition;ordered?:boolean;rules?:RuleNode[];target?:number}={}){
  return timed('game_assemble',async()=>{
    try{
      if([opts.prompt,opts.plan,opts.definition].filter(x=>x!==undefined).length!==1||
        opts.definition!==undefined&&opts.ordered!==undefined||opts.ordered!==undefined&&typeof opts.ordered!=='boolean')
        return fail('INPUT_INVALID','Genau eine Quelle wählen. ordered gilt nur für die Generierung.')
      const base=opts.definition===undefined?generateScenario(opts.prompt??opts.plan!,opts.ordered):parseGame(opts.definition)
      const draft=opts.rules===undefined?base:compileRules(base,opts.rules)
      const rt=await engineRuntime()
      const tuning=opts.target===undefined?undefined:optimizeScenario({gameplay:d=>gameplay(rt,KERN_VERSION,d)},draft,opts.target)
      const definition=tuning?.definition??draft
      const runs=[30,60,120].map(hz=>playtest(rt,definition,hz))
      const ok=runs.every(r=>r.outcome==='won'&&r.replay)
      return {ok,...(!ok?fail('PLAYTEST_FAILED','Kein bestätigter Sieg bei allen Tickraten'):{}),
        definition,rules:ruleGraph(definition),runs,written:false,
        optimization:tuning&&{accepted:tuning.accepted,change:tuning.change,before:tuning.before.winRate,after:tuning.after.winRate}}
    }catch(e){return fail('ASSEMBLY_INVALID',(e as Error).message)}
  })
}
export function region_simulate(opts:RegionTrial){
  return timed('region_simulate',async()=>{
    try{return {ok:true,...simulateRegion(opts)}}
    catch(e){return fail('REGION_INVALID',(e as Error).message)}
  })
}
export function game_capabilities(){
  return timed('game_capabilities',async()=>({ok:true,...capabilities,sdk:KERN_VERSION,
    assembly:{arena:'game_assemble',regions:'region_simulate',documentation:'docs/agent-systems.md',
      components:worldParts,
      modules:['createSociety','resolveLoads','hullForces','vehicleImpact','matchMotion','strideTargets','plantFoot','transitionRagdoll','createRegionStore']}}))
}
export function game_blueprint(opts:{plan?:unknown;prompt?:string;file?:string;check?:boolean;save?:boolean}={}){
  return timed('game_blueprint',async()=>{
    try{
      if([opts.plan,opts.prompt,opts.file].filter(v=>v!==undefined).length!==1||opts.check&&opts.save)throw Error('Eine Quelle und eine Betriebsart angeben')
      let value=opts.plan
      if(opts.file!==undefined){
        const path=typeof opts.file==='string'&&insideRoot(opts.file)
        if(!path||!path.endsWith('.json'))throw Error('JSON-Datei im Projekt erwartet')
        value=JSON.parse(readFileSync(path,'utf8'))
      }
      const spec=inspectBlueprint(opts.prompt===undefined?value:blueprintFromPrompt(opts.prompt))
      if(opts.check===true)return {ok:true,...spec}
      const data=await exportMission(ROOT,spec.worldPrompt,spec.blueprint.seconds)
      data.options={blueprint:spec.blueprint}
      const {definition,report}=prepareMission(await engineRuntime(),await missionWorld(data),data.options)
      return {ok:true,...spec,definition,report,file:opts.save===true?storeMission(ROOT,data):undefined}
    }catch(error){return fail('BLUEPRINT_FAILED',(error as Error).message)}
  })
}

export const EXT_OPS = {
  game_assemble,
  region_simulate,
  game_capabilities,
  game_blueprint,
  forma_mission,
  game_generate,
  game_definition,
  engine_modules,
  engine_dependencies,
  game_preview,
  replay_compare,
  controller_outline,
  controller_create,
  controller_update,
  camera_outline,
  camera_apply,
  animations_similar,
  animation_outline,
  animation_apply,
} as const;
