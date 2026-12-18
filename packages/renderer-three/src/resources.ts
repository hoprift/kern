import * as T from 'three';

export function createRenderer(canvas?: HTMLCanvasElement) {
  return new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
}

export function resizeRenderer(renderer: T.WebGLRenderer, camera: T.PerspectiveCamera,
  width: number, height: number, ratio: number) {
  const w = Math.max(1, width), h = Math.max(1, height);
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

/** Dispose a complete owned subtree. Shared texture caches remain the loader's responsibility. */
export function disposeObject(object: T.Object3D) {
  const resources = new Set<{dispose(): void}>();
  object.traverse(child => {
    const mesh = child as T.Mesh;
    if (mesh.geometry) resources.add(mesh.geometry);
    if (Array.isArray(mesh.material)) mesh.material.forEach(m => resources.add(m));
    else if (mesh.material) resources.add(mesh.material);
    if (child instanceof T.InstancedMesh) resources.add(child);
    if (child instanceof T.SkinnedMesh && child.skeleton) resources.add(child.skeleton);
  });
  for (const resource of resources) resource.dispose();
}
