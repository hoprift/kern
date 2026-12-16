import * as T from 'three';
import type { Snapshot } from '../../../packages/engine-runtime/src/engine-bridge.ts';
import { Visibility } from '../../../packages/engine-runtime/src/visibility.ts';

export class InstanceBatches {
  private visibility: Visibility;
  private projection = new T.Matrix4();
  private frustum = new T.Frustum();
  private ids: Uint32Array[];
  private colors: Float32Array;
  readonly meshes: T.InstancedMesh[];

  constructor(count: number, near: T.BufferGeometry, far: T.BufferGeometry, material: T.Material) {
    this.visibility = new Visibility(count);
    this.ids = [new Uint32Array(count), new Uint32Array(count)];
    this.colors = new Float32Array(count * 3);
    const color = new T.Color();
    for (let i = 0; i < count; i++) color.setHSL((i * 0.618034) % 1, 0.55, 0.58).toArray(this.colors, i * 3);
    this.meshes = [near, far].map((geometry) => {
      const mesh = new T.InstancedMesh(geometry, material, count);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = count <= 1000;
      mesh.receiveShadow = true;
      mesh.count = 0;
      return mesh;
    });
  }

  update(s: Snapshot, camera: T.Camera, lod: number, cull: boolean, radius: number) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const v = this.visibility;
    v.classify(s, camera.position, cull ? this.frustum.planes : [], lod, radius);
    for (let b = 0; b < 2; b++) {
      const indices = b ? v.far : v.near,
        mesh = this.meshes[b];
      const count = (mesh.count = b ? v.farCount : v.nearCount);
      const matrix = mesh.instanceMatrix,
        color = mesh.instanceColor!;
      for (let j = 0; j < count; j++) {
        const i = indices[j],
          id = (this.ids[b][j] = s.ids[i]);
        for (let k = 0; k < 16; k++) matrix.array[16 * j + k] = s.data[16 * i + k];
        const from = (id % v.near.length) * 3;
        for (let k = 0; k < 3; k++) color.array[3 * j + k] = this.colors[from + k];
      }
      mesh.boundingSphere = null;
      for (const attr of [matrix, color]) {
        attr.clearUpdateRanges();
        if (count) {
          attr.addUpdateRange(0, count * attr.itemSize);
          attr.needsUpdate = true;
        }
      }
    }
    return v;
  }
  pick(hit?: T.Intersection) {
    if (!hit || hit.instanceId === undefined) return 0;
    const b = this.meshes.indexOf(hit.object as T.InstancedMesh);
    return this.ids[b]?.[hit.instanceId] ?? 0;
  }
}
