// Camera presets: compact, versioned configs with stable ids. Importing
// this file pulls in all modes; games that need one mode import it directly.
import { chase, firstPerson, free, orbit, thirdPerson } from './modes.ts';
import { CameraRig, type RigOptions } from './rig.ts';
import type { CameraMode } from './types.ts';

export interface CameraPreset {
  /** Stable id, never reused for a different meaning. */
  id: string;
  version: number;
  label: string;
  mode: 'third' | 'first' | 'chase' | 'orbit' | 'free';
  /** Mode options (see the mode factory's options). */
  params?: Record<string, number | boolean | number[]>;
  fov?: { boost: number; speed: number; rate?: number };
  shake?: { amplitude?: number; roll?: number; frequency?: number; decay?: number };
  /** Transition time into this preset (s). */
  transition?: number;
}

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  { id: 'third-person', version: 1, label: 'Third Person', mode: 'third', transition: 0.6 },
  { id: 'third-person.shoulder', version: 1, label: 'Über die Schulter', mode: 'third', params: { distance: 3, shoulder: 0.6, height: 1.65, pitch: -0.15 }, transition: 0.6 },
  { id: 'first-person', version: 1, label: 'First Person', mode: 'first', params: { fov: 75 }, transition: 0.35 },
  { id: 'vehicle.chase', version: 1, label: 'Verfolger', mode: 'chase', fov: { boost: 14, speed: 45 }, transition: 0.6 },
  { id: 'vehicle.chase-far', version: 1, label: 'Verfolger weit', mode: 'chase', params: { distance: 13, height: 5, yawFollow: 3 }, fov: { boost: 10, speed: 45 }, transition: 0.6 },
  { id: 'vehicle.hood', version: 1, label: 'Motorhaube', mode: 'first', params: { eyeHeight: 1.2, lockYaw: true, fov: 70 }, fov: { boost: 12, speed: 45 }, transition: 0.3 },
  { id: 'orbit', version: 1, label: 'Orbit', mode: 'orbit', transition: 0.6 },
  { id: 'top', version: 1, label: 'Draufsicht', mode: 'orbit', params: { distance: 40, pitch: -1.5, minPitch: -1.55, maxPitch: -1.5 }, transition: 0.6 },
  { id: 'free', version: 1, label: 'Frei', mode: 'free', transition: 0 },
];

export type CameraPresetId = string;

export function findPreset(id: CameraPresetId): CameraPreset | undefined {
  return CAMERA_PRESETS.find((p) => p.id === id);
}

/** Problems with a preset (unknown mode, bad numbers); empty = valid. */
export function validatePreset(p: CameraPreset): string[] {
  const errors: string[] = [];
  if (!/^[a-z0-9][a-z0-9.-]*$/.test(p.id)) errors.push('CAMERA_ID_INVALID');
  if (!Number.isInteger(p.version) || p.version < 1) errors.push('CAMERA_VERSION_INVALID');
  if (!['third', 'first', 'chase', 'orbit', 'free'].includes(p.mode)) errors.push('CAMERA_MODE_UNKNOWN');
  const nums = [...Object.values(p.params ?? {}).flat(), ...Object.values(p.fov ?? {}), ...Object.values(p.shake ?? {}), p.transition ?? 0];
  if (nums.some((v) => typeof v === 'number' && !Number.isFinite(v))) errors.push('CAMERA_VALUE_INVALID');
  if ((p.transition ?? 0) < 0 || (p.fov?.speed ?? 1) <= 0) errors.push('CAMERA_VALUE_INVALID');
  return errors;
}

export function createMode(p: CameraPreset): CameraMode {
  const o = (p.params ?? {}) as never;
  switch (p.mode) {
    case 'third': return thirdPerson(o);
    case 'first': return firstPerson(o);
    case 'chase': return chase(o);
    case 'orbit': return orbit(o);
    case 'free': return free(o);
  }
}

/** Applies a preset to a rig (mode, fov, shake) with its transition. */
export function applyPreset(rig: CameraRig, p: CameraPreset, subject: Parameters<CameraRig['setMode']>[2] = null): void {
  Object.assign(rig.fov, { boost: 0, speed: 40, rate: 3 }, p.fov);
  Object.assign(rig.shakeOpts, p.shake);
  rig.setMode(createMode(p), p.transition ?? 0.5, subject);
}

export function rigFromPreset(id: CameraPresetId, opts: RigOptions = {}): CameraRig {
  const p = findPreset(id);
  if (!p) throw new Error(`CAMERA_PRESET_UNKNOWN: ${id}`);
  const rig = new CameraRig(createMode(p), { ...opts, fov: { ...p.fov, ...opts.fov }, shake: { ...p.shake, ...opts.shake } });
  return rig;
}
