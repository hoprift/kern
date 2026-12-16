import * as THREE from 'three';
import { AssetCache, FormaLoadError, loadFormaWorld, type FormaWorld, type LoadWorldFn } from '../../../../packages/engine-runtime/src/forma/loader.ts';
import { formaTrackLayout } from '../../../../packages/engine-runtime/src/forma/track.ts';
import { pins } from '../../../../packages/engine-runtime/src/forma/profile.ts';
import config from '../../forma.config.json';
import { markerGizmo, TerrainDebug } from '../debug-draw.ts';
import type { Snapshot } from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import { row, section } from '../ui.ts';
import { RacingScene } from './racing.ts';
import type { SceneContext, SceneDefinition } from './types.ts';

// Forma's own runtime (forma-world.js) ships inside every world package.
// Vite bundles it per package so it shares our `three` instance.
const runtimes = import.meta.glob<{ loadWorld: LoadWorldFn }>('../../worlds/*/forma-world.js');

/** One cache for the whole session: switching scenes does not refetch. */
const cache = new AssetCache();
THREE.Cache.enabled = true;

interface MapEntry {
  id: string;
  world: { id: string; revision: number };
  pack: string;
}

const maps = (config as { maps: MapEntry[] }).maps;
let mapId = maps[0]?.id ?? '';

export const formaScene: SceneDefinition = {
  id: 'forma',
  label: 'Forma-Welt',
  preferredCamera: 'vehicle.chase',
  async create(ctx) {
    const {map, loaded} = await loadMap(ctx, mapId);
    if (ctx.signal.aborted) { loaded.world.dispose(); ctx.signal.throwIfAborted(); }
    return new FormaScene(ctx, map, loaded);
  },
};

export async function loadMap(ctx: SceneContext, id: string) {
    const map = maps.find((m) => m.id === id);
    if (!map) throw new Error('forma.config.json enthält keine Karte');
    // Raw package files (byte-identical, see vite.config.ts `forma-packs`).
    const base = `${import.meta.env.BASE_URL}forma-packs/${map.pack.replace(/^worlds\//, '')}/`;
    const importer = runtimes[`../../${map.pack}/forma-world.js`];
    if (!importer) throw new FormaLoadError('FILE_MISSING', `forma-world.js fehlt in ${map.pack}`);
    const { loadWorld } = await importer();
    ctx.signal.throwIfAborted();
    const loaded = await loadFormaWorld(ctx.viewport.root, base, {
      loadWorld,
      cache,
      signal:ctx.signal,
      progress:ctx.progress,
      expect: { ...pins(map), requiredMarkers: ['spawn'] },
      verify: true,
      // The playground keeps its own lighting/background; authored lights stay.
      worldOptions: { environment: false },
    });
    if (ctx.signal.aborted) {
      // Forma's dispose detaches its root from the viewport again.
      loaded.world.dispose();
      ctx.signal.throwIfAborted();
    }
    return {map,loaded};
}

class FormaScene extends RacingScene {
  private readonly world: FormaWorld;
  private readonly terrainDebug: TerrainDebug | null = null;
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly normal = new THREE.Vector3();
  private readonly tilt = new THREE.Quaternion();

  constructor(ctx: SceneContext, map: MapEntry, loaded: Awaited<ReturnType<typeof loadFormaWorld>>) {
    // Forma's TerrainData is the terrain source (no copy of the heights).
    const terrain = loaded.world.terrain ?? null;
    const track = formaTrackLayout(loaded.conversion, loaded.world.markers, 'spawn', terrain);
    super(ctx, track, { scene: 'forma', obstacleMeshes: false, ground: false, settings: false });
    this.world = loaded.world;
    if (terrain) {
      this.terrainDebug = new TerrainDebug(this.engine);
      ctx.viewport.debug.add(this.terrainDebug.lines);
    }
    this.replayExtra = { world: `${map.world.id}@${map.world.revision}` };
    for (const m of loaded.world.markers) ctx.viewport.debug.add(markerGizmo(m.kind, m.position, m.yaw ?? 0));

    const { conversion, validation } = loaded;
    const stats = cache.stats;
    ctx.settings.append(
      section(
        'Forma-Welt',
        selectMap(ctx),
        row('Welt', text(`${map.world.id} r${map.world.revision}`)),
        row('Paket', text(`v${validation.summary.packVersion} · ${validation.summary.assets} Assets (${validation.summary.assetsPinned} mit Revision)`)),
        row('Collider', text(`${conversion.statics.length} statisch · ${conversion.triggers.length} Trigger · ${conversion.skipped.length} übersprungen`),
          conversion.skipped.slice(0, 8).map((s) => `${s.id}: ${s.code} – ${s.reason}`).join('\n')),
        row('Formen', text(shapeCounts(conversion.statics))),
        row('Terrain', text(terrain ? `${terrain.nx}×${terrain.nz} · ${terrain.cell} m · Ursprung ${terrain.origin.join(', ')}` : '–')),
        row('Angenähert', text(String(conversion.approximated.length)), conversion.approximated.slice(0, 8).map((a) => `${a.id}: ${a.reason}`).join('\n')),
        row('Marker', text(loaded.world.markers.map((m) => m.kind).join(', ') || '–')),
        row('Engine-Statics', text(`${this.engine.raw.static_count} / ${conversion.statics.length}${this.engine.raw.static_count < conversion.statics.length ? ` · abgelehnt, letzter Fehler ${this.engine.raw.last_error}` : ''}`)),
        row('Laden', text(`${loaded.loadMs.toFixed(0)} ms · Cache ${stats.misses} geladen, ${stats.hits} Treffer, ${(stats.bytes / 1024).toFixed(0)} KB`)),
        ...validation.warnings.slice(0, 5).map((w) => row('Hinweis', text(w.message))),
      ),
    );
    this.buildSettings();
  }

  override apply(s: Snapshot): void {
    super.apply(s);
    // Visual only: the simulated vehicle is planar (yaw); on terrain the
    // body is tilted to the surface normal under it.
    const car = this.cameraTarget();
    const raw = this.engine.raw;
    if (!raw.has_terrain) return;
    const n = raw.normal_at(car.position.x, car.position.z);
    if (n.length !== 3) return;
    this.tilt.setFromUnitVectors(this.up, this.normal.set(n[0], n[1], n[2]));
    car.quaternion.premultiply(this.tilt);
  }

  override frame(dt: number): void {
    super.frame(dt);
    this.world.update?.(this.ctx.viewport.camera);
    const p = this.cameraTarget().position;
    this.terrainDebug?.update(p.x, p.z);
  }

  override dispose(): void {
    this.terrainDebug?.dispose();
    this.world.dispose();
    super.dispose();
  }
}

function shapeCounts(statics: { kind: string }[]): string {
  const counts = new Map<string, number>();
  for (const s of statics) counts.set(s.kind, (counts.get(s.kind) ?? 0) + 1);
  return [...counts].map(([k, n]) => `${n} ${k}`).join(' · ') || '–';
}

function text(value: string): HTMLElement {
  const span = document.createElement('span');
  span.textContent = value;
  return span;
}

function selectMap(ctx: SceneContext): HTMLElement {
  const select = document.createElement('select');
  for (const m of maps) select.append(new Option(`${m.id} (${m.world.id} r${m.world.revision})`, m.id));
  select.value = mapId;
  select.addEventListener('change', () => {
    mapId = select.value;
    ctx.rebuild();
  });
  return row('Karte', select);
}
