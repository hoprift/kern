import type { Layer } from './graph.ts';

/** One-dimensional blend tree. Keep the graph's total locomotion weight
 * while synchronising left/right foot phases across clips. */
export function blendGait(layers: Layer[], speed: number, durations: Map<string, number>): Layer[] {
  const gait = layers.filter(l => ['Idle','Walk','Run'].includes(l.clip));
  if (!gait.length || !['Idle','Walk','Run'].every(c => durations.has(c))) return layers;
  const weight = gait.reduce((sum,l) => sum+l.weight, 0);
  const source = gait.find(l => l.clip !== 'Idle') ?? gait[0];
  const phase = source.time / durations.get(source.clip)!;
  const fast = speed > 3.5;
  const t = Math.min(1, Math.max(0, fast ? (speed-3.5)/2.5 : speed/1.65));
  const result = layers.filter(l => !gait.includes(l));
  for (const [i,clip] of (fast ? ['Walk','Run'] : ['Idle','Walk']).entries()) {
    result.push({...source, clip, weight: weight*(i ? t : 1-t), time: phase*durations.get(clip)!});
  }
  return result;
}
