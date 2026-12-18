import type { MaterialId } from './materials.ts';

// Visual tuning only. Never feed these values back into contact materials.
function finish(color: number, roughness: number, metalness: number, wetRoughness: number,
  darkening: number, grain: number, alwaysWet = false) {
  return { color, roughness, metalness, wetRoughness, darkening, grain, alwaysWet };
}

export const finishes = {
  asphalt: finish(0x454950, .87, 0, .24, .45, .19),
  wet_asphalt: finish(0x454950, .87, 0, .24, .45, .19, true),
  earth: finish(0x957151, .96, 0, .63, .42, .24),
  sand: finish(0xd6b87d, .98, 0, .71, .35, .16),
  grass: finish(0x537543, .94, 0, .68, .21, .22),
  wood: finish(0xab7951, .76, 0, .43, .29, .08),
  metal: finish(0x8997a6, .39, .78, .19, .08, .025),
  ice: finish(0xb7dcea, .16, 0, .12, .04, .015),
} satisfies Record<MaterialId | 'earth', ReturnType<typeof finish>>;
export type Finish = keyof typeof finishes;

// Exact GLB slots from the pinned worlds. Leave unclassified terrain and water alone.
const slots = new Map<string, Finish>([
  ['terrain_roads', 'asphalt'], ['steel_dark', 'metal'], ['metal', 'metal'],
  ['grass', 'grass'], ['parquet', 'wood'], ['wood', 'wood'], ['wood_dark', 'wood'],
]);
export function formaFinish(name: string) { return slots.get(name); }

export function dampness(current: number, raining: boolean, dt: number) {
  const target = raining ? 1 : 0;
  const next = target + (current - target) * Math.exp(-Math.max(0, dt) * (raining ? 1.8 : .8));
  return Math.abs(next - target) < .001 ? target : next;
}
