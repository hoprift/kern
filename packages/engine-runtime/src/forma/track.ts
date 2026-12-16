// Turns a loaded/inspected Forma package into the engine's racing layout:
// converted static colliders as obstacles, the spawn marker as start pose.
// Renderer-free, so the playground and Node tools build identical worlds.

import { shapeExtentXZ, type TerrainHeights } from '../collision.ts';
import type { TrackLayout } from '../track.ts';
import { convertColliders, markerPose, type ColliderConversion, type FormaMarker } from './package.ts';

/** Height of the vehicle origin above the marker (planar simulation). */
export const VEHICLE_RIDE_HEIGHT = 0.5;

/**
 * With terrain the arena is the terrain rectangle (the vehicle rides on
 * it); without, a border a bit outside the outermost collider.
 */
export function formaTrackLayout(
  conversion: ColliderConversion,
  markers: FormaMarker[],
  spawnKind = 'spawn',
  terrain: TerrainHeights | null = null,
  spawnId?:string,
  profile?:import("./profile.ts").Profile,
): TrackLayout {
  if(conversion.skipped.length)throw Error(conversion.skipped[0].code+' '+conversion.skipped[0].id);
  let extent = 20;
  for (const s of conversion.statics) {
    const e = shapeExtentXZ(s);
    extent = Math.max(extent, Math.abs(e.x) + e.r, Math.abs(e.z) + e.r);
  }
  if (terrain) {
    const { nx, nz, cell, origin } = terrain;
    const t = Math.min(-origin[0], -origin[1], origin[0] + (nx - 1) * cell, origin[1] + (nz - 1) * cell);
    if (t > 0) extent = Math.max(extent, t - 10);
  }
  const candidates=spawnId===undefined?markers:markers.filter(m=>m.id===spawnId&&m.kind===spawnKind)
  if(spawnId!==undefined&&!candidates.length)throw Error('SPAWN_UNKNOWN '+spawnId)
  const zones=convertColliders((conversion.volumes??[]).map(c=>({...c,trigger:false})))
  if(zones.skipped.length)throw Error('TRIGGER_INVALID '+zones.skipped[0].id)
  const pose = markerPose(candidates, spawnKind) ?? { x: 0, y: 0, z: 0, yaw: 0 };
  return {
    // Arena border a bit outside the outermost collider.
    halfExtent: Math.ceil(extent + 10),
    profile,markers,zones:zones.statics,
    spawn: { ...pose, y: pose.y + VEHICLE_RIDE_HEIGHT },
    obstacles: conversion.statics,
    terrain,
    centerLine: [],
  };
}

// The Valley marker faces a wall. Park facing the open street instead.
export function explorationLayout(track: TrackLayout): TrackLayout {
  return {...track, spawn:{...track.spawn, z:track.spawn.z+10, yaw:track.spawn.yaw-Math.PI}};
}
