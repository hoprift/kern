import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Primitive = T.BoxGeometry | T.SphereGeometry | T.CylinderGeometry;
type StaticMesh = T.Mesh<Primitive, T.Material>;

/**
 * Batch fresh, unmodified built-in primitives before their first render.
 * Only pass owned scenery without per-object picking or animation.
 * Group by material identity and spatial cell to retain frustum rejection.
 */
export function batchStatics(root: T.Group, dynamic?: T.Object3D, cellSize = 64) {
  const buckets = new Map<string, StaticMesh[]>();
  for (const child of root.children) {
    if (child === dynamic || !(child instanceof T.Mesh) || child instanceof T.InstancedMesh ||
        child instanceof T.SkinnedMesh || child.children.length || Array.isArray(child.material) ||
        child.material.transparent || !child.visible || child.renderOrder || child.layers.mask !== 1 ||
        child.scale.x <= 0 || child.scale.y <= 0 || child.scale.z <= 0) continue;
    const g = child.geometry;
    if (!(g instanceof T.BoxGeometry || g instanceof T.SphereGeometry || g instanceof T.CylinderGeometry)) continue;
    const cell = child.position.toArray().map(n => Math.round(n / cellSize));
    const key = [child.material.id, child.castShadow, child.receiveShadow, ...cell].join('/');
    const group = buckets.get(key) ?? [];
    group.push(child as StaticMesh);
    buckets.set(key, group);
    child.updateMatrix();
  }
  for (const group of buckets.values()) {
    if (group.length < 2) continue;
    const kinds = new Map<string, StaticMesh[]>();
    for (const mesh of group) {
      const key = mesh.geometry.type + JSON.stringify(mesh.geometry.parameters);
      const same = kinds.get(key) ?? [];
      same.push(mesh);
      kinds.set(key, same);
    }
    const singles: StaticMesh[] = [];
    function replace(items: StaticMesh[], batch: T.Mesh) {
      batch.castShadow = items[0].castShadow;
      batch.receiveShadow = items[0].receiveShadow;
      batch.matrixAutoUpdate = false;
      root.remove(...items);
      root.add(batch);
    }
    for (const items of kinds.values()) {
      if (items.length < 3) { singles.push(...items); continue; }
      const first = items[0];
      const batch = new T.InstancedMesh(first.geometry, first.material, items.length);
      items.forEach((mesh, i) => batch.setMatrixAt(i, mesh.matrix));
      batch.computeBoundingSphere();
      replace(items, batch);
    }
    if (singles.length < 2) continue;
    const parts = singles.map(m => m.geometry.clone().applyMatrix4(m.matrix));
    const merged = mergeGeometries(parts);
    parts.forEach(g => g.dispose());
    if (merged) {
      merged.computeBoundingSphere();
      replace(singles, new T.Mesh(merged, singles[0].material));
    }
  }
  return root;
}
