// Vehicle parameters in the order of `VEHICLE_PARAM_NAMES` (Rust).
// The defaults are duplicated here so the TypeScript reference simulation
// can run without wasm; `checkParamLayout` guards against drift.

export interface ParamMeta {
  name: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  default: number;
}

export const VEHICLE_PARAMS: readonly ParamMeta[] = [
  { name: 'max_speed', label: 'Höchstgeschw.', unit: 'm/s', min: 5, max: 90, step: 1, default: 42 },
  { name: 'engine_accel', label: 'Beschleunigung', unit: 'm/s²', min: 1, max: 40, step: 0.5, default: 16 },
  { name: 'brake_decel', label: 'Bremse', unit: 'm/s²', min: 2, max: 60, step: 1, default: 28 },
  { name: 'reverse_accel', label: 'Rückwärts-Beschl.', unit: 'm/s²', min: 1, max: 20, step: 0.5, default: 8 },
  { name: 'max_reverse_speed', label: 'Max. rückwärts', unit: 'm/s', min: 1, max: 20, step: 0.5, default: 8 },
  { name: 'rolling_resistance', label: 'Rollwiderstand', unit: 'm/s²', min: 0, max: 5, step: 0.05, default: 0.6 },
  { name: 'drag', label: 'Luftwiderstand', unit: '1/m', min: 0, max: 0.02, step: 0.0005, default: 0.0025 },
  { name: 'handbrake_decel', label: 'Handbremse', unit: 'm/s²', min: 0, max: 20, step: 0.5, default: 6 },
  { name: 'wheelbase', label: 'Radstand', unit: 'm', min: 1, max: 6, step: 0.1, default: 2.6 },
  { name: 'max_steer', label: 'Max. Lenkwinkel', unit: 'rad', min: 0.1, max: 1.2, step: 0.02, default: 0.6 },
  { name: 'steer_falloff_speed', label: 'Lenk-Abfall bei', unit: 'm/s', min: 2, max: 80, step: 1, default: 18 },
  { name: 'steer_rate', label: 'Lenkgeschw.', unit: 'rad/s', min: 0.5, max: 12, step: 0.25, default: 4 },
  { name: 'grip', label: 'Seitenhaftung', unit: '1/s', min: 0.5, max: 30, step: 0.5, default: 9 },
  { name: 'drift_grip', label: 'Haftung Handbr.', unit: '1/s', min: 0, max: 10, step: 0.1, default: 1.2 },
  { name: 'slip_threshold', label: 'Rutsch-Schwelle', unit: 'm/s', min: 0.5, max: 15, step: 0.5, default: 4 },
  { name: 'slide_grip_factor', label: 'Haftung rutschend', unit: '×', min: 0.05, max: 1, step: 0.05, default: 0.55 },
  { name: 'drift_yaw_boost', label: 'Drift-Gierboost', unit: '×', min: 0, max: 2, step: 0.05, default: 0.5 },
];

export type VehicleParamObject = Record<string, number>;

export function defaultParamArray(): Float32Array {
  return Float32Array.from(VEHICLE_PARAMS.map((p) => p.default));
}

export function paramsToObject(values: ArrayLike<number>): VehicleParamObject {
  return Object.fromEntries(VEHICLE_PARAMS.map((p, i) => [p.name, values[i]]));
}

export function paramsFromObject(obj: Partial<VehicleParamObject>): Float32Array {
  return Float32Array.from(VEHICLE_PARAMS.map((p) => obj[p.name] ?? p.default));
}

/** Throws if the Rust parameter layout differs from this table. */
export function checkParamLayout(rustNames: string, rustDefaults: ArrayLike<number>): void {
  const names = rustNames.split(',');
  const ok =
    names.length === VEHICLE_PARAMS.length &&
    VEHICLE_PARAMS.every((p, i) => p.name === names[i] && Math.abs(p.default - rustDefaults[i]) < 1e-6);
  if (!ok) throw new Error(`vehicle parameter layout mismatch: rust=${rustNames}`);
}

// Fit to M15 acceleration, braking and 40-second speed. No changes to legacy replays.
export function touringParams(): Float32Array {
  const values: Record<string, number> = { max_speed: 86, engine_accel: 9.9, brake_decel: 15.25, drag: 0.00065 };
  return Float32Array.from(VEHICLE_PARAMS.map(p => values[p.name] ?? p.default));
}
