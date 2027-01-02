import { Material, Mesh, Object3D, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const readModel = async (bytes: ArrayBuffer, base = '') => (await new GLTFLoader().parseAsync(bytes, base)).scene;

export async function loadLocalModel(path: string, signal: AbortSignal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error('Could not load the local 3D model');
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  const base = path.slice(0, path.lastIndexOf('/') + 1);
  const scene = await readModel(bytes, base);
  if (signal.aborted) {
    disposeObjects(scene);
    signal.throwIfAborted();
  }
  return scene;
}

export function disposeObjects(root: Object3D) {
  const geometries = new Set<Mesh['geometry']>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    for (const material of [mesh.material ?? []].flat()) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof Texture) textures.add(value);
      }
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  textures.forEach((texture) => {
    texture.dispose();
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close();
  });
  materials.forEach((material) => material.dispose());
}
