import * as THREE from 'three';
import {terrainStream} from './terrain-stream.ts';
import { AssetCache, FormaLoadError, loadFormaWorld, type FormaWorld, type LoadWorldFn } from '../../../../packages/engine-runtime/src/forma/loader.ts';
import { formaTrackLayout } from '../../../../packages/engine-runtime/src/forma/track.ts';
import { pins,worldKey } from '../../../../packages/engine-runtime/src/forma/profile.ts';
import {WHEEL_SETUP, type TrackLayout} from '../../../../packages/engine-runtime/src/track.ts'
import config from '../../forma.config.json';
import { markerGizmo, TerrainDebug } from '../debug-draw.ts';
import type { Snapshot } from '../../../../packages/engine-runtime/src/engine-bridge.ts';
import { checkbox,row, section } from '../ui.ts';
import { RacingScene,obstacleMesh } from './racing.ts';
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
    if (ctx.playback?.world) {
      const saved = maps.find(m => worldKey(m) === ctx.playback?.world);
      if (!saved) throw Error('Weltrevision der Aufnahme fehlt');
      mapId = saved.id;
    }
    const {map, loaded} = await loadMap(ctx, mapId);
    if (ctx.signal.aborted) { loaded.world.dispose(); ctx.signal.throwIfAborted(); }
    try{return new FormaScene(ctx,map,loaded)}catch(e){loaded.world.dispose();throw e}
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
    const streamTerrain=map.id==='kern-valley';
    const errors=new Set<string>();
    const loaded = await loadFormaWorld(ctx.viewport.root, base, {
      loadWorld,
      cache,
      signal:ctx.signal,
      progress:ctx.progress,
      expect: { ...pins(map), requiredMarkers: ['spawn'] },
      verify: true,
      // The playground keeps its own lighting/background; authored lights stay.
      streamTerrain,
      tileStatus:(file,failed)=>{if(failed) errors.add(file);else errors.delete(file);},
      worldOptions: { environment: false,streamDistance:192,onError:(e:Error)=>console.warn(e.message) },
    });
    if (ctx.signal.aborted) {
      // Forma's dispose detaches its root from the viewport again.
      loaded.world.dispose();
      ctx.signal.throwIfAborted();
    }
    if (loaded.world.root instanceof THREE.Object3D) ctx.viewport.surfaces.bind(loaded.world.root, true);
    if(streamTerrain){
      try {terrainStream(ctx,loaded,errors);} catch(error){loaded.world.dispose();throw error;}
    }
    return {map,loaded};
}

class FormaScene extends RacingScene {
  readonly source: {layout:TrackLayout,revision:string}
  readonly loadMs:number
  private readonly world: FormaWorld;
  private readonly terrainDebug: TerrainDebug | null = null;
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly normal = new THREE.Vector3();
  private readonly tilt = new THREE.Quaternion();

  constructor(ctx: SceneContext, map: MapEntry, loaded: Awaited<ReturnType<typeof loadFormaWorld>>) {
    const terrain = loaded.profile?.terrain ?? loaded.world.terrain ?? null;
    const track = formaTrackLayout(loaded.conversion, loaded.world.markers, 'spawn', terrain,undefined,loaded.profile);
    super(ctx, track, { scene: 'forma', obstacleMeshes: false, ground: false, settings: false });
    this.source={layout:track,revision:worldKey(map)}
    this.loadMs=loaded.loadMs
    this.world = loaded.world;
    if (terrain) {
      this.terrainDebug = new TerrainDebug(this.engine);
      ctx.viewport.debug.add(this.terrainDebug.lines);
    }
    this.replayExtra = { world: worldKey(map) };
    const markers=new THREE.Group()
    for (const m of loaded.world.markers) markers.add(markerGizmo(m.kind, m.position, m.yaw ?? 0));
    ctx.viewport.debug.add(markers)
    if(loaded.profile)debugProfile(ctx,track,markers)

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
    // Legacy recordings only store yaw. New cars already follow their support.
    const car = this.cameraTarget();
    const raw = this.engine.raw;
    if (this.carBox || this.setup === WHEEL_SETUP || !raw.has_terrain) return;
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

function debugProfile(ctx:SceneContext,track:TrackLayout,markers:THREE.Group){
 const p=track.profile!
 const nav=new THREE.Group(),zones=new THREE.Group(),materials=new THREE.Group()
 for(const zone of track.zones??[]){
    const mesh=obstacleMesh(zone)
    const material=mesh.material as THREE.MeshStandardMaterial
    material.wireframe=true
    material.color.set(0xff4598)
    zones.add(mesh)
 }
 const lines:number[]=[]
 for(const road of p.roads)for(let i=1;i<road.points.length;i++){
    for(const [x,y,z] of [road.points[i-1],road.points[i]])lines.push(x,y+0.2,z)
 }
 for(const edge of p.nav.edges)for(const id of [edge.a,edge.b]){
    const room=p.nav.rooms.find(r=>r.id===id)
    const [x,y,z]=edge.at
    if(room)lines.push(x,y+0.4,z,room.min[0]+room.size[0]/2,room.y+0.4,room.min[1]+room.size[1]/2)
 }
 const geometry=new THREE.BufferGeometry()
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(lines,3))
 nav.add(new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0x00fff0,depthTest:false})))
 const pos:number[]=[],colors:number[]=[]
 const bindings=new Map(p.surfaces.colliders.map(a=>[a.id,a.surface]))
 const color=new THREE.Color()
 function dot(x:number,y:number,z:number,id:string){
    pos.push(x,y+0.15,z)
    color.setHSL((p.surfaces.materials.findIndex(m=>m.id===id)*0.618)%1,0.95,0.6)
    colors.push(color.r,color.g,color.b)
 }
 for(const c of p.colliders)if(c.c&&c.s&&!c.trigger)dot(c.c[0],c.c[1]+c.s[1]/2,c.c[2],bindings.get(c.id)!)
 const t=p.terrain
 if(t)for(let j=0;j<t.nz;j+=4)for(let i=0;i<t.nx;i+=4){
    const n=t.nx*t.nz,k=j*t.nx+i
    if(t.holes?.[j*(t.nx-1)+i])continue
    dot(t.origin[0]+i*t.cell,t.heights[k],t.origin[1]+j*t.cell,p.surfaces.terrain!.palette[t.materials[k+(t.materials[k+2*n]>127?n:0)]])
 }
 const points=new THREE.BufferGeometry()
 points.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
 points.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
 materials.add(new THREE.Points(points,new THREE.PointsMaterial({vertexColors:true,size:6,sizeAttenuation:false})))
 ctx.viewport.debug.add(nav,zones,materials)
 const layer=(name:string,group:THREE.Group)=>{
    group.name=name
    const input=checkbox(true,v=>group.visible=v)
    input.dataset.layer=name
    return row(name,input)
 }
 ctx.settings.append(section('Kern-Profil v1 · Collider-Ansicht',layer('Marker',markers),layer('Trigger',zones),layer('Navigation',nav),layer('Oberflächen',materials),
 row('Wege',text(p.nav.edges.length+' Portale · '+p.roads.length+' Straßen')),
 row('Freigaben',text(p.nav.walkable.length+' zu Fuß · '+p.nav.drivable.length+' fahrbar')),
 row('Materialien',text(p.surfaces.materials.length+' Slots · Farbe pro Slot')),
 row('Fehlende Rollen',text(['spawn','checkpoint','goal','trigger'].filter(k=>!p.markers.some(m=>m.kind===k)).join(', ')||'–'))))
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
  select.id='forma-map';
  for (const m of maps) select.append(new Option(`${m.id} (${m.world.id} r${m.world.revision})`, m.id));
  select.value = mapId;
  select.addEventListener('change', () => {
    mapId = select.value;
    ctx.rebuild();
  });
  return row('Karte', select);
}
