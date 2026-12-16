// Animation presets with stable ids and versions, and the mapping from
// the character controller's state to graph parameters.
import type { GraphDef, Params } from './graph.ts';
import type { RigRequirement } from './rig.ts';

export const MANNEQUIN_RIG: RigRequirement = {
  id: 'engine.mannequin',
  version: 1,
  bones: [
    'hips', 'spine', 'chest', 'neck', 'head',
    'upperArm_L', 'lowerArm_L', 'hand_L', 'upperLeg_L', 'lowerLeg_L', 'foot_L',
    'upperArm_R', 'lowerArm_R', 'hand_R', 'upperLeg_R', 'lowerLeg_R', 'foot_R',
  ],
};

export interface AnimationPreset {
  id: string;
  version: number;
  label: string;
  rig: RigRequirement;
  graph: GraphDef;
}

const grounded = { param: 'grounded', op: '==', value: 1 } as const;
const airborne = { param: 'grounded', op: '==', value: 0 } as const;

/**
 * Locomotion for the character controller. Params (see `characterParams`):
 * speed (m/s horizontal), grounded, crouching, jumped (1 for the tick of
 * a jump), airTime (s), vy (m/s).
 */
export const LOCOMOTION: AnimationPreset = {
  id: 'character.locomotion',
  version: 1,
  label: 'Character-Fortbewegung',
  rig: MANNEQUIN_RIG,
  graph: {
    initial: 'idle',
    states: [
      { id: 'idle', clip: 'Idle', loop: true },
      { id: 'walk', clip: 'Walk', loop: true, speed: { param: 'speed', ref: 1.65, min: 0.5, max: 2.6 }, events: [{ time: 0.25, name: 'footstep' }, { time: 0.75, name: 'footstep' }] },
      { id: 'run', clip: 'Run', loop: true, speed: { param: 'speed', ref: 4, min: 0.8, max: 2.2 }, events: [{ time: 0.165, name: 'footstep' }, { time: 0.495, name: 'footstep' }] },
      { id: 'jump', clip: 'Jump', loop: false, events: [{ time: 0, name: 'takeoff' }] },
      { id: 'fall', clip: 'Fall', loop: true },
      { id: 'land', clip: 'Land', loop: false, events: [{ time: 0, name: 'land' }] },
      { id: 'crouch', clip: 'Crouch', loop: true },
    ],
    transitions: [
      { from: '*', to: 'jump', when: [{ param: 'jumped', op: '==', value: 1 }], duration: 0.08 },
      { from: 'jump', to: 'land', when: [grounded, { param: 'vy', op: '<=', value: 0 }], duration: 0.06 },
      { from: 'jump', to: 'fall', finished: true, duration: 0.25 },
      { from: 'fall', to: 'land', when: [grounded], duration: 0.06 },
      // Short drops (stairs down, coyote time) do not switch to falling.
      { from: 'idle', to: 'fall', when: [airborne, { param: 'airTime', op: '>', value: 0.15 }], duration: 0.25 },
      { from: 'walk', to: 'fall', when: [airborne, { param: 'airTime', op: '>', value: 0.15 }], duration: 0.25 },
      { from: 'run', to: 'fall', when: [airborne, { param: 'airTime', op: '>', value: 0.15 }], duration: 0.25 },
      { from: 'crouch', to: 'fall', when: [airborne, { param: 'airTime', op: '>', value: 0.15 }], duration: 0.25 },
      { from: 'land', to: 'idle', finished: true, duration: 0.15 },
      { from: 'idle', to: 'crouch', when: [{ param: 'crouching', op: '==', value: 1 }, grounded], duration: 0.2 },
      { from: 'walk', to: 'crouch', when: [{ param: 'crouching', op: '==', value: 1 }, grounded], duration: 0.2 },
      { from: 'run', to: 'crouch', when: [{ param: 'crouching', op: '==', value: 1 }, grounded], duration: 0.2 },
      { from: 'crouch', to: 'idle', when: [{ param: 'crouching', op: '==', value: 0 }], duration: 0.25 },
      { from: 'idle', to: 'run', when: [{ param: 'speed', op: '>', value: 5 }], duration: 0.25 },
      { from: 'idle', to: 'walk', when: [{ param: 'speed', op: '>', value: 0.3 }], duration: 0.2 },
      { from: 'walk', to: 'idle', when: [{ param: 'speed', op: '<', value: 0.2 }], duration: 0.25 },
      { from: 'walk', to: 'run', when: [{ param: 'speed', op: '>', value: 5 }], duration: 0.25 },
      { from: 'run', to: 'walk', when: [{ param: 'speed', op: '<', value: 4.6 }], duration: 0.3 },
    ],
  },
};

export const ANIMATION_PRESETS: readonly AnimationPreset[] = [LOCOMOTION];

/** Character controller state (`readCharacter`) → graph params. */
export function characterParams(s: { speed: number; grounded: boolean; crouching: boolean; jumped: boolean; airTime: number; velocity: [number, number, number] }): Params {
  return {
    speed: s.speed,
    grounded: s.grounded ? 1 : 0,
    crouching: s.crouching ? 1 : 0,
    jumped: s.jumped ? 1 : 0,
    airTime: s.airTime,
    vy: s.velocity[1],
  };
}
