import * as THREE from 'three';
import { applyTwoBoneIK, type AnimatedModel } from './anim-three.ts';
import type { SceneContext } from './scenes/types.ts';
import type { WasmEngine } from '../../../packages/engine-runtime/src/engine-bridge.ts';

const up = new THREE.Vector3(0, 1, 0);

// Restore the clip pose before each mixer evaluation. Some clips leave bones unkeyed.
export function footPlacement(model: AnimatedModel, ctx: SceneContext, raw: WasmEngine) {
  const hips = model.bone('hips');
  const legs = ['L', 'R'].map(side => {
    const upper = model.bone('upperLeg_' + side);
    const lower = model.bone('lowerLeg_' + side);
    const foot = model.bone('foot_' + side);
    const marker = new THREE.Mesh(new THREE.SphereGeometry(.045, 10, 8),
      new THREE.MeshBasicMaterial({ color: side === 'L' ? 0x5ad19a : 0xffb547, depthTest: false }));
    marker.visible = false;
    marker.renderOrder = 10;
    ctx.viewport.debug.add(marker);
    return { upper, lower, foot, marker, ankle: new THREE.Vector3(), normal: new THREE.Vector3() };
  });
  const pose = legs.flatMap(l => [l.upper, l.lower, l.foot]).map(bone => ({ bone, q: bone.quaternion.clone() }));
  const pelvis = hips.position.clone();
  const pole = new THREE.Vector3();
  const facing = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  let view: Float32Array | undefined;
  function restore() {
    hips.position.copy(pelvis);
    for (const {bone,q} of pose) bone.quaternion.copy(q);
  }
  function apply(grounded: boolean) {
    pelvis.copy(hips.position);
    for (const entry of pose) entry.q.copy(entry.bone.quaternion);
    for (const leg of legs) leg.marker.visible = false;
    if (!grounded) return 0;
    for (const leg of legs) leg.foot.getWorldPosition(leg.ankle);
    const [left,right] = legs;
    // The avatar may be parented to a moving roll pivot. Sample support in world space.
    const base = model.root.getWorldPosition(pole).y;
    const ptr = raw.sync_feet(left.ankle.x,left.ankle.z,right.ankle.x,right.ankle.z,base);
    if (!view?.byteLength) view = new Float32Array(ctx.runtime.memory.buffer, ptr, 8);
    let count = 0, drop = 0;
    for (let i=0; i<2; i++) {
      const leg = legs[i], y = view[4*i];
      if (!Number.isFinite(y)) continue;
      leg.normal.fromArray(view, 4*i+1);
      leg.marker.visible = true;
      leg.marker.position.set(leg.ankle.x,y,leg.ankle.z);
      // Preserve lift during swing and adjust planted feet to the sampled plane.
      leg.ankle.y = y + .07 + Math.max(0, leg.ankle.y - base - .07);
      drop = Math.max(drop, base-y);
      count++;
    }
    hips.position.y -= Math.min(.25,drop);
    facing.set(0,0,1).applyQuaternion(model.root.getWorldQuaternion(rotation));
    for (const leg of legs) {
      if (!leg.marker.visible) continue;
      leg.upper.getWorldPosition(pole).add(facing);
      const authored = leg.foot.getWorldQuaternion(new THREE.Quaternion());
      applyTwoBoneIK(leg.upper,leg.lower,leg.foot,leg.ankle,pole);
      const aligned = rotation.setFromUnitVectors(up,leg.normal).multiply(authored);
      leg.foot.quaternion.copy(leg.lower.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(aligned));
    }
    return count;
  }
  return { apply, restore };
}
