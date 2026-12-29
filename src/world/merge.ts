import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

function prepareGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geometry = source.type === "PlaneGeometry" ? source.clone() : source.index ? source.toNonIndexed() : source.clone();
  if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
  if (!geometry.getAttribute("uv")) {
    const count = geometry.getAttribute("position").count;
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const name of Object.keys(geometry.attributes)) {
    if (name !== "position" && name !== "normal" && name !== "uv") {
      geometry.deleteAttribute(name);
    }
  }
  return geometry;
}

export function mergeMeshesByMaterial(root: THREE.Object3D, exclude: THREE.Object3D[] = []): void {
  const skip = new Set(exclude);
  const meshes: THREE.Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh || Array.isArray(node.material)) return;
    if (node.userData.keepBatch) return;
    let current: THREE.Object3D | null = node;
    while (current) {
      if (skip.has(current)) return;
      current = current.parent;
    }
    meshes.push(node);
  });
  if (meshes.length < 2) return;

  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<THREE.Material, { meshes: THREE.Mesh[]; geometries: THREE.BufferGeometry[]; shadow: boolean }>();
  for (const mesh of meshes) {
    const material = mesh.material as THREE.Material;
    const geometry = prepareGeometry(mesh.geometry);
    const local = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
    geometry.applyMatrix4(local);
    const bucket = buckets.get(material) ?? { meshes: [], geometries: [], shadow: false };
    bucket.meshes.push(mesh);
    bucket.geometries.push(geometry);
    bucket.shadow = bucket.shadow || mesh.castShadow;
    buckets.set(material, bucket);
  }

  for (const [material, bucket] of buckets) {
    const merged = bucket.geometries.length === 1 ? bucket.geometries[0]! : mergeGeometries(bucket.geometries, false);
    if (!merged) {
      for (const geometry of bucket.geometries) geometry.dispose();
      continue;
    }
    for (const mesh of bucket.meshes) mesh.parent?.remove(mesh);
    for (const geometry of bucket.geometries) {
      if (geometry !== merged) geometry.dispose();
    }
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = bucket.shadow;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}
