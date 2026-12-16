// Forma world package (forma.world.pack) – types, validation and collider
// conversion. Renderer-free; runs in the browser and in Node.
//
// Only fields that Forma actually exports are modelled (see
// docs/forma-integration.md). Nothing here writes to a package: exports are
// never modified by hand.

export type Vec3 = [number, number, number];

export interface FormaAssetDependency {
  id: string;
  /** Pinned asset revision (pack version 2). */
  revision?: number;
  /** `id@revision` (pack version 2). */
  key?: string;
  name?: string;
  approved?: number;
}

export interface FormaManifest {
  kern?: {version:number};
  units?:string; up?:string; export?:{reproducible:boolean}; terrain?:{manifest:string;patch?:unknown};
  format: string;
  version: number;
  world: { id: string; name?: string; revision: number };
  files?: string[];
  /** SHA-256 per file (pack version 2). */
  hashes?: Record<string, string>;
  dependencies?: { runtime?: string[]; assets?: FormaAssetDependency[] };
  /** Pack version 2: collider file and count. */
  colliders?: { file: string; count: number; total?:number; manual?:number; auto?:number };
  source?: { world: string; revision: number; worldHash?: string };
  target?: { project: string; map: string };
  bounds?: { min: Vec3; max: Vec3 };
}

/**
 * One entry of `colliders.json` (`c` = centre, `s` = full size for box and
 * cylinder, radius for sphere, `yaw` around +Y, `tilt` around local X before
 * yaw, optional quaternion `q` [x,y,z,w] overriding both; convex `points` in
 * world space; heightfield: `file`, `nx`, `nz`, `cell`, `origin`).
 */
export interface FormaCollider {
  id: string;
  shape: 'box' | 'cylinder' | 'sphere' | 'convex' | 'heightfield' | 'trimesh' | string;
  c?: Vec3;
  s?: Vec3;
  yaw?: number;
  tilt?: number;
  q?: [number, number, number, number];
  trigger?: boolean;
  level?: number;
  src?: string;
  points?: Vec3[];
  holes?:string;
  file?: string;
  nx?: number;
  nz?: number;
  cell?: number;
  origin?: [number, number];
}

export interface FormaMarker {
  id: string;
  room?:string;
  kind: string;
  name?: string;
  position: Vec3;
  yaw?: number;
  size?: Vec3;
  tags?: string[];
  data?: Record<string, unknown>;
}

export interface WorldPackageData {
  manifest: FormaManifest;
  colliders: FormaCollider[];
  markers: FormaMarker[];
}

/** What the game has pinned (e.g. from forma.config.json `maps[].world`). */
export interface WorldExpectation {
  manifestHash?:string;
  sourceHash?:string;
  worldId?: string;
  revision?: number;
  /** Expected asset pins `{id, revision}`; others are reported as warnings. */
  assets?: { id: string; revision: number }[];
  /** Marker kinds the game needs, e.g. `["spawn"]`. */
  requiredMarkers?: string[];
}

export interface Issue {
  code: string;
  message: string;
  ref?: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: Issue[];
  warnings: Issue[];
  summary: {
    world: string;
    revision: number;
    packVersion: number;
    assets: number;
    assetsPinned: number;
    colliders: number;
    markers: Record<string, number>;
  };
}

export const SUPPORTED_PACK_VERSIONS = [1, 2];

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isVec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(isNum);

export function validateWorldPackage(pkg: WorldPackageData, expect: WorldExpectation = {}): ValidationResult {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const { manifest: m, colliders, markers } = pkg;

  if (m?.format !== 'forma.world.pack') errors.push({ code: 'PACK_FORMAT', message: `format ist "${m?.format}", erwartet "forma.world.pack"` });
  if (!SUPPORTED_PACK_VERSIONS.includes(m?.version)) errors.push({ code: 'PACK_VERSION', message: `Paketversion ${m?.version} wird nicht unterstützt` });
  if (!m?.world?.id || !isNum(m.world.revision)) errors.push({ code: 'WORLD_INVALID', message: 'manifest.world.id/revision fehlt' });

  // World revision against the game's pin.
  if (expect.worldId && m?.world?.id !== expect.worldId) {
    errors.push({ code: 'WORLD_ID_MISMATCH', message: `Welt "${m?.world?.id}", erwartet "${expect.worldId}"` });
  }
  if (expect.revision !== undefined && m?.world?.revision !== expect.revision) {
    errors.push({ code: 'WORLD_REVISION_MISMATCH', message: `Weltrevision ${m?.world?.revision}, gepinnt ${expect.revision}` });
  }
  if (m?.source && m.world && m.source.revision !== m.world.revision) {
    errors.push({ code: 'SOURCE_REVISION_MISMATCH', message: `source.revision ${m.source.revision} ≠ world.revision ${m.world.revision}` });
  }

  // Asset revisions.
  const assets = m?.dependencies?.assets ?? [];
  let pinned = 0;
  for (const a of assets) {
    if (isNum(a.revision)) {
      pinned++;
      if (a.key !== undefined && a.key !== `${a.id}@${a.revision}`) {
        errors.push({ code: 'ASSET_KEY_INCONSISTENT', message: `key ${a.key} passt nicht zu ${a.id}@${a.revision}`, ref: a.id });
      }
    }
  }
  if (assets.length > pinned) {
    warnings.push({
      code: 'ASSET_REVISION_UNPINNED',
      message: `${assets.length - pinned} von ${assets.length} Assets ohne Revision (Paketversion ${m?.version}); keine Revisionsprüfung möglich`,
    });
  }
  for (const want of expect.assets ?? []) {
    const have = assets.find((a) => a.id === want.id);
    if (!have) errors.push({ code: 'ASSET_MISSING', message: `Asset ${want.id} fehlt im Paket`, ref: want.id });
    else if (have.revision !== want.revision) {
      errors.push({ code: 'ASSET_REVISION_MISMATCH', message: `Asset ${want.id}: Revision ${have.revision}, erwartet ${want.revision}`, ref: want.id });
    }
  }

  // Files the engine needs.
  for (const file of ['colliders.json', 'markers.json']) {
    if (m?.files && !m.files.includes(file)) warnings.push({ code: 'FILE_NOT_EXPORTED', message: `${file} nicht im Paket`, ref: file });
  }

  // Colliders.
  if(m?.kern!==undefined && (m?.kern?.version!==1||m.version!==2))errors.push({code:'PROFILE_VERSION',message:'Unbekanntes Kern-Profil'});
  if(m?.kern && m.colliders?.total!==colliders.length)errors.push({code:'COLLIDER_TOTAL',message:'Falsche Gesamtzahl'});
  if (m?.colliders && m.colliders.count !== (m.version===2&&!m.kern?colliders.length:colliders.filter((c) => c.shape !== 'heightfield').length)) {
    errors.push({ code: 'COLLIDER_COUNT_MISMATCH', message: `manifest.colliders.count ${m.colliders.count} ≠ ${colliders.length} Einträge` });
  }
  const ids = new Set<string>();
  for (const c of colliders) {
    if (ids.has(c.id)) errors.push({ code: 'COLLIDER_DUPLICATE_ID', message: `Collider-ID ${c.id} doppelt`, ref: c.id });
    ids.add(c.id);
    if ((c.shape === 'box' || c.shape === 'cylinder') && !(isVec3(c.c) && isVec3(c.s) && c.s.every((v) => v >= 0))) {
      errors.push({ code: 'COLLIDER_INVALID', message: `Collider ${c.id}: c/s ungültig`, ref: c.id });
    }
  }

  // Markers.
  const kinds: Record<string, number> = {};
  for (const mk of markers) {
    kinds[mk.kind] = (kinds[mk.kind] ?? 0) + 1;
    if (!isVec3(mk.position)) errors.push({ code: 'MARKER_INVALID', message: `Marker ${mk.id}: position ungültig`, ref: mk.id });
  }
  for (const kind of expect.requiredMarkers ?? []) {
    if (!kinds[kind]) errors.push({ code: 'MARKER_MISSING', message: `Kein Marker vom Typ "${kind}"`, ref: kind });
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    summary: {
      world: m?.world?.id ?? '?',
      revision: m?.world?.revision ?? -1,
      packVersion: m?.version ?? -1,
      assets: assets.length,
      assetsPinned: pinned,
      colliders: colliders.length,
      markers: kinds,
    },
  };
}

// --- Collider conversion -----------------------------------------------------

export type Quat = [number, number, number, number];

/**
 * Static collider in engine terms (half extents). `box` is yaw-only (the
 * phase-1 shape, hash-compatible with older replays); rotated boxes use `obb`.
 */
export type EngineStaticCollider =
  | { kind: 'box'; center: Vec3; half: Vec3; yaw: number; source: string }
  | { kind: 'obb'; center: Vec3; half: Vec3; rotation: Quat; source: string }
  | { kind: 'sphere'; center: Vec3; radius: number; source: string }
  | { kind: 'capsule'; center: Vec3; radius: number; segment:number; rotation:Quat; source:string }
  | { kind: 'cylinder'; center: Vec3; radius: number; halfHeight: number; rotation: Quat; source: string }
  | { kind: 'convex'; points: Vec3[]; source: string };

/** Terrain heightfield as described by Forma's `heightfield` collider entry. */
export interface TerrainRef {
  id: string;
  file: string;
  nx: number;
  nz: number;
  cell: number;
  origin: [number, number];
}

export interface ColliderConversion {
  statics: EngineStaticCollider[];
  /** The terrain entry, if the package has one (heights live in `file`). */
  terrain: TerrainRef | null;
  /** Trigger volumes: not solid, reported for gameplay code. */
  triggers: string[];
  volumes?:FormaCollider[];
  /** Shapes we approximate, with the reason. */
  approximated: { id: string; reason: string }[];
  /** Rejected entries with a stable code (invalid data or unsupported shape). */
  skipped: { id: string; code: string; reason: string }[];
}

/** Forma rotation: Euler(tilt, yaw, 0, "YXZ") = Ry(yaw)·Rx(tilt), as [x,y,z,w]. */
export function formaQuat(yaw: number, tilt: number): Quat {
  const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2);
  const sx = Math.sin(tilt / 2), cx = Math.cos(tilt / 2);
  return [cy * sx, sy * cx, -sy * sx, cy * cx];
}

const isQuat = (v: unknown): v is Quat => Array.isArray(v) && v.length === 4 && v.every(isNum);

/**
 * Converts Forma colliders into engine static colliders – all exact:
 * `box` (yaw → `box`; tilt or `q` → `obb`), `cylinder`, `sphere`, `convex`
 * (hull of the points) and the `heightfield` terrain reference.
 * Approximation: a cylinder with different x/z diameters uses the larger.
 * `trimesh` is reported as unsupported (Forma's exports contain none so far).
 */
export function convertColliders(colliders: FormaCollider[]): ColliderConversion {
  const out: ColliderConversion = { statics: [], terrain: null, triggers: [], approximated: [], skipped: [] };
  const skip = (id: string, code: string, reason: string) => out.skipped.push({ id, code, reason });
  for (const c of colliders) {
    if (c.trigger) {
      out.triggers.push(c.id);
      (out.volumes??=[]).push(c);
      continue;
    }
    const rotated = c.q !== undefined || (c.tilt ?? 0) !== 0;
    if(c.shape==='capsule'&&c.s&&c.c){
      const segment=c.s[1]/2-c.s[0],rotation=c.q??formaQuat(c.yaw??0,c.tilt??0)
      if(!isVec3(c.c)||!isVec3(c.s)||segment<0||c.s[0]<=0||c.s[0]!==c.s[2]||!rotation.every(isNum)||Math.abs(Math.hypot(...rotation)-1)>0.001)skip(c.id,'COLLIDER_INVALID_SIZE','Ungültige Kapsel')
      else out.statics.push({kind:'capsule',source:c.id,center:c.c,radius:c.s[0],segment,rotation})
      continue
    }
    if (c.shape === 'box' || c.shape === 'cylinder' || c.shape === 'sphere') {
      if (!isVec3(c.c) || !isVec3(c.s) || (c.yaw !== undefined && !isNum(c.yaw)) || (c.tilt !== undefined && !isNum(c.tilt))) {
        skip(c.id, 'COLLIDER_NON_FINITE', 'ungültige Zahlen');
        continue;
      }
      if (c.q !== undefined && !isQuat(c.q)) {
        skip(c.id, 'COLLIDER_NON_FINITE', 'ungültiges Quaternion q');
        continue;
      }
      if (c.s.some((v) => v < 0) || (c.shape !== 'box' && c.s.some((v) => v <= 0))) {
        skip(c.id, 'COLLIDER_INVALID_SIZE', `ungültige Größe [${c.s.join(', ')}]`);
        continue;
      }
      const rotation: Quat = c.q ?? formaQuat(c.yaw ?? 0, c.tilt ?? 0);
      const center: Vec3 = [...c.c];
      if (c.shape === 'sphere') {
        out.statics.push({ kind: 'sphere', center, radius: c.s[0], source: c.id });
      } else if (c.shape === 'cylinder') {
        if (c.s[0] !== c.s[2]) out.approximated.push({ id: c.id, reason: 'elliptischer Zylinder → größerer Radius' });
        out.statics.push({ kind: 'cylinder', center, radius: Math.max(c.s[0], c.s[2]) / 2, halfHeight: c.s[1] / 2, rotation, source: c.id });
      } else {
        const half: Vec3 = [c.s[0] / 2, c.s[1] / 2, c.s[2] / 2];
        if (rotated) out.statics.push({ kind: 'obb', center, half, rotation, source: c.id });
        else out.statics.push({ kind: 'box', center, half, yaw: c.yaw ?? 0, source: c.id });
      }
    } else if (c.shape === 'convex') {
      if (!Array.isArray(c.points) || !c.points.every(isVec3)) {
        skip(c.id, 'COLLIDER_NON_FINITE', 'ungültige Punkte');
      } else if (c.points.length < 4) {
        skip(c.id, 'COLLIDER_DEGENERATE', `nur ${c.points.length} Punkte`);
      } else if (c.points.length > 64) {
        skip(c.id, 'COLLIDER_TOO_MANY_POINTS', `${c.points.length} Punkte (max. 64)`);
      } else {
        out.statics.push({ kind: 'convex', points: c.points.map((p) => [...p] as Vec3), source: c.id });
      }
    } else if (c.shape === 'heightfield') {
      const ok =
        typeof c.file === 'string' && Number.isInteger(c.nx) && Number.isInteger(c.nz) && c.nx! >= 2 && c.nz! >= 2 &&
        isNum(c.cell) && c.cell > 0 && Array.isArray(c.origin) && c.origin.length === 2 && c.origin.every(isNum);
      if (!ok) skip(c.id, 'COLLIDER_INVALID_SIZE', 'Heightfield ohne gültige Maße');
      else if ('stride' in c) skip(c.id,'CHUNK_UNSUPPORTED','Chunk-Heightfield benötigt globales Kern-Profil');
      else if (out.terrain) skip(c.id, 'TERRAIN_DUPLICATE', 'nur ein Heightfield pro Welt');
      else out.terrain = { id: c.id, file: c.file!, nx: c.nx!, nz: c.nz!, cell: c.cell!, origin: [c.origin![0], c.origin![1]] };
    } else {
      skip(c.id, 'COLLIDER_UNSUPPORTED', `Form "${c.shape}" nicht unterstützt`);
    }
  }
  return out;
}

/** First marker of a kind as engine spawn pose (Forma: `world.spawn(kind)`). */
export function markerPose(markers: FormaMarker[], kind = 'spawn'): { x: number; y: number; z: number; yaw: number } | null {
  const m = markers.find((x) => x.kind === kind);
  return m ? { x: m.position[0], y: m.position[1], z: m.position[2], yaw: m.yaw ?? 0 } : null;
}
