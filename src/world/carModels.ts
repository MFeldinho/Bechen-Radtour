import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface CarModelGeometries {
  paint: THREE.BufferGeometry;
  rest: THREE.BufferGeometry;
  brake: THREE.BufferGeometry;
}

function assetUrl(file: string): string {
  return `${import.meta.env.BASE_URL}assets/cars/${file}`;
}

function geometryNamed(root: THREE.Object3D, name: string): THREE.BufferGeometry {
  let found: THREE.BufferGeometry | null = null;
  root.traverse((node) => {
    if (found || !(node instanceof THREE.Mesh) || node.name !== name) return;
    found = node.geometry;
  });
  if (!found) throw new Error(`Automodell ohne ${name}`);
  return found;
}

export async function loadCarModels(): Promise<{ bodies: CarModelGeometries[]; wheel: THREE.BufferGeometry }> {
  const loader = new GLTFLoader();
  const files = ["normal-car-2.glb", "normal-car-1.glb", "suv.glb"];
  const bodies: CarModelGeometries[] = [];
  for (const file of files) {
    const gltf = await loader.loadAsync(assetUrl(file));
    gltf.scene.traverse((node) => {
      if (node instanceof THREE.Mesh) node.geometry.computeBoundingBox();
    });
    bodies.push({
      paint: geometryNamed(gltf.scene, "paint"),
      rest: geometryNamed(gltf.scene, "rest"),
      brake: geometryNamed(gltf.scene, "brake"),
    });
  }
  const wheelGltf = await loader.loadAsync(assetUrl("wheel.glb"));
  return { bodies, wheel: geometryNamed(wheelGltf.scene, "wheel") };
}
