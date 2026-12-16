// three.js adapter for the engine's animation graph: loads the GLB,
// applies the graph's clip times/weights to an AnimationMixer and offers
// a two-bone IK helper on top of the engine's solver.
import { blendGait } from '../../../packages/engine-runtime/src/animation/blend.ts';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { AnimationGraph, checkRig, solveTwoBone, type ClipInfo, type GraphDef, type RigCheck, type RigRequirement } from '../../../packages/engine-runtime/src/animation/index.ts';

export interface AnimatedModel {
  root: THREE.Group;
  skinned: THREE.SkinnedMesh;
  clips: THREE.AnimationClip[];
  clipInfo: ClipInfo[];
  rig: RigCheck;
  bone(name: string): THREE.Bone;
}

const cache = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[]; extras: Record<string, unknown> }>>();

export async function loadAnimatedModel(url: string, rig: RigRequirement): Promise<AnimatedModel> {
  let p = cache.get(url);
  if (!p) {
    p = new GLTFLoader().loadAsync(url).then((g) => ({ scene: g.scene, animations: g.animations, extras: (g.parser.json.asset?.extras ?? {}) as Record<string, unknown> }));
    cache.set(url, p);
  }
  const g = await p;
  // Each instance gets its own skeleton.
  const root = clone(g.scene) as THREE.Group;
  let skinned: THREE.SkinnedMesh | null = null;
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
      skinned = o as THREE.SkinnedMesh;
      skinned.castShadow = true;
      skinned.frustumCulled = false;
      const mat = skinned.material as THREE.MeshStandardMaterial;
      mat.vertexColors = true;
      mat.needsUpdate = true;
    }
  });
  if (!skinned) throw new Error('ANIM_NO_SKIN');
  const s = skinned as THREE.SkinnedMesh;
  const bones = s.skeleton.bones;
  return {
    root,
    skinned: s,
    clips: g.animations,
    clipInfo: g.animations.map((c) => ({ name: c.name, duration: c.duration })),
    rig: checkRig(rig, bones.map((b) => b.name), g.extras as { rig?: string; rigVersion?: number }),
    bone(name) {
      const b = bones.find((x) => x.name === name);
      if (!b) throw new Error(`ANIM_BONE_MISSING: ${name}`);
      return b;
    },
  };
}

/**
 * Drives a mixer from an AnimationGraph: the graph owns times and weights,
 * the mixer only samples. Actions are created once per clip.
 */
export class GraphPlayer {
  readonly graph: AnimationGraph;
  readonly mixer: THREE.AnimationMixer;
  private readonly durations = new Map<string, number>();
  private readonly actions = new Map<string, THREE.AnimationAction>();

  constructor(model: AnimatedModel, def: GraphDef) {
    this.graph = new AnimationGraph(def, model.clipInfo);
    this.mixer = new THREE.AnimationMixer(model.root);
    for (const clip of model.clips) {
      const a = this.mixer.clipAction(clip);
      a.play();
      a.setEffectiveWeight(0);
      this.durations.set(clip.name, clip.duration);
      this.actions.set(clip.name, a);
    }
  }

  /** Applies the graph's current layers (call after `graph.update`). */
  apply(speed?: number): void {
    const layers = this.graph.layers();
    for (const a of this.actions.values()) a.setEffectiveWeight(0);
    for (const l of speed === undefined ? layers : blendGait(layers, speed, this.durations)) {
      const a = this.actions.get(l.clip)!;
      a.time = l.time;
      a.setEffectiveWeight(a.getEffectiveWeight() + l.weight);
    }
    this.mixer.update(0);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}

const q = new THREE.Quaternion();

/**
 * Two-bone IK on a three skeleton (after animation was applied): rotates
 * `upper` and `lower` so `end` reaches `target` (world), bending to `pole`.
 */
export function applyTwoBoneIK(upper: THREE.Bone, lower: THREE.Bone, end: THREE.Bone, target: THREE.Vector3, pole: THREE.Vector3): boolean {
  upper.updateWorldMatrix(true, true);
  const a0 = upper.getWorldPosition(new THREE.Vector3());
  const b0 = lower.getWorldPosition(new THREE.Vector3());
  const c0 = end.getWorldPosition(new THREE.Vector3());
  const r = solveTwoBone(a0.toArray(), a0.distanceTo(b0), b0.distanceTo(c0), target.toArray(), pole.toArray());
  const rotateTowards = (bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3, pivot: THREE.Vector3) => {
    const d0 = from.clone().sub(pivot).normalize();
    const d1 = to.clone().sub(pivot).normalize();
    const delta = q.setFromUnitVectors(d0, d1);
    const parentWorld = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
    const world = bone.getWorldQuaternion(new THREE.Quaternion());
    const next = delta.clone().multiply(world);
    bone.quaternion.copy(parentWorld.invert().multiply(next));
    bone.updateWorldMatrix(false, true);
  };
  rotateTowards(upper, b0, new THREE.Vector3().fromArray(r.mid), a0);
  const b1 = lower.getWorldPosition(new THREE.Vector3());
  rotateTowards(lower, end.getWorldPosition(new THREE.Vector3()), new THREE.Vector3().fromArray(r.end), b1);
  return r.reached;
}
