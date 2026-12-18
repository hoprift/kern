// Gameplay tuning, not measured physical constants. Rolling resistance is dimensionless.
function profile(label: string, friction: number, rollingResistance: number, restitution: number,
  pitch: number, dust: number, sparks: number, wet = false) {
  return { label, friction, rollingResistance, restitution, pitch, dust, sparks, wet };
}

export const MATERIALS = {
  asphalt: profile('Asphalt', 1, 0.015, 0.18, 1, 0.15, 1),
  wet_asphalt: profile('Nasser Asphalt', 0.62, 0.018, 0.16, 0.9, 0, 0.5, true),
  ice: profile('Eis', 0.10, 0.004, 0.12, 1.35, 0.1, 0),
  sand: profile('Sand', 0.55, 0.16, 0.03, 0.55, 2, 0),
  grass: profile('Gras', 0.65, 0.07, 0.07, 0.72, 0.6, 0),
  metal: profile('Metall', 0.78, 0.012, 0.55, 1.65, 0, 1.5),
  wood: profile('Holz', 0.85, 0.03, 0.28, 0.82, 0.3, 0),
} as const;
export type MaterialId = keyof typeof MATERIALS;
export function isMaterial(id: unknown): id is MaterialId {
  return typeof id === 'string' && Object.hasOwn(MATERIALS, id);
}

// Exact slots from the pinned Forma packages. Unknown slots keep engine defaults.
const slots = new Map<string, MaterialId>([
  ['steel_dark', 'metal'], ['parquet', 'wood'], ['dry_grass', 'grass'],
]);
export function materialFor(id: string) {
  const key = isMaterial(id) ? id : slots.get(id);
  return key ? MATERIALS[key] : undefined;
}

export function coefficients(m?: { id: string; friction?: number; rollingResistance?: number }, presets = false) {
  const defaults = m && presets ? materialFor(m.id) : undefined;
  return [m?.friction ?? defaults?.friction ?? -1, m?.rollingResistance ?? defaults?.rollingResistance ?? -1];
}
