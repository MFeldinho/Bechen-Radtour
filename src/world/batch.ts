import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type BucketName = "matte" | "metal" | "glass" | "emit";

const inverse = new THREE.Matrix4();
const local = new THREE.Matrix4();
const instance = new THREE.Matrix4();
const world = new THREE.Matrix4();
const tint = new THREE.Color();
const instanceTint = new THREE.Color();

function bucketOf(material: THREE.Material): BucketName | null {
  if (!(material instanceof THREE.MeshStandardMaterial) && !(material instanceof THREE.MeshLambertMaterial)) {
    return null;
  }
  if (material.map) return null;
  if (material.transparent && material.opacity < 0.96) return "glass";
  if ("emissive" in material && material.emissive.getHex() !== 0 && material.emissiveIntensity > 0.04) return "emit";
  if ("metalness" in material && material.metalness >= 0.28) return "metal";
  return "matte";
}

function materialFor(bucket: BucketName): THREE.MeshStandardMaterial {
  if (bucket === "glass") {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.4,
      roughness: 0.14,
      metalness: 0.08,
    });
  }
  if (bucket === "emit") {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: 0xdde7ee,
      emissiveIntensity: 0.28,
      roughness: 0.34,
    });
  }
  if (bucket === "metal") {
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      metalness: 0.52,
      roughness: 0.34,
    });
  }
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    metalness: 0.04,
    roughness: 0.78,
  });
}

function prepareColored(source: THREE.BufferGeometry, matrix: THREE.Matrix4, color: THREE.Color): THREE.BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  geometry.applyMatrix4(matrix);
  if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
  const count = geometry.getAttribute("position").count;
  if (!geometry.getAttribute("uv")) {
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  const existing = geometry.getAttribute("color");
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const vr = existing ? existing.getX(i) : 1;
    const vg = existing ? existing.getY(i) : 1;
    const vb = existing ? existing.getZ(i) : 1;
    colors[i * 3] = color.r * vr;
    colors[i * 3 + 1] = color.g * vg;
    colors[i * 3 + 2] = color.b * vb;
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  for (const name of Object.keys(geometry.attributes)) {
    if (name !== "position" && name !== "normal" && name !== "uv" && name !== "color") {
      geometry.deleteAttribute(name);
    }
  }
  return geometry;
}

function meshColor(mesh: THREE.Mesh, target: THREE.Color): THREE.Color {
  const material = mesh.material as THREE.MeshStandardMaterial;
  target.copy(material.color ?? new THREE.Color(0xffffff));
  return target;
}

export function batchStaticRoot(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  inverse.copy(root.matrixWorld).invert();
  const buckets: Record<BucketName, THREE.BufferGeometry[]> = {
    matte: [],
    metal: [],
    glass: [],
    emit: [],
  };
  const remove: THREE.Object3D[] = [];

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || Array.isArray(node.material)) return;
    let keep: THREE.Object3D | null = node;
    while (keep) {
      if (keep.userData.keepBatch) return;
      keep = keep.parent;
    }
    const bucket = bucketOf(node.material);
    if (!bucket) return;
    meshColor(node, tint);
    if (node instanceof THREE.InstancedMesh) {
      for (let i = 0; i < node.count; i++) {
        node.getMatrixAt(i, instance);
        world.multiplyMatrices(node.matrixWorld, instance);
        local.multiplyMatrices(inverse, world);
        instanceTint.copy(tint);
        if (node.instanceColor) {
          node.getColorAt(i, instanceTint);
          instanceTint.multiply(tint);
        }
        buckets[bucket].push(prepareColored(node.geometry, local, instanceTint));
      }
    } else {
      local.multiplyMatrices(inverse, node.matrixWorld);
      buckets[bucket].push(prepareColored(node.geometry, local, tint));
    }
    remove.push(node);
  });

  if (remove.length < 2) {
    for (const list of Object.values(buckets)) {
      for (const geometry of list) geometry.dispose();
    }
    return;
  }

  for (const node of remove) node.parent?.remove(node);

  (Object.keys(buckets) as BucketName[]).forEach((bucket) => {
    const list = buckets[bucket];
    if (list.length === 0) return;
    const merged = list.length === 1 ? list[0]! : mergeGeometries(list, false);
    if (!merged) {
      for (const geometry of list) geometry.dispose();
      return;
    }
    for (const geometry of list) {
      if (geometry !== merged) geometry.dispose();
    }
    const mesh = new THREE.Mesh(merged, materialFor(bucket));
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.name = `batch-${bucket}`;
    root.add(mesh);
  });
}
