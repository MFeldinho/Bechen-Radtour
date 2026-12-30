import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export type TreeKind = "leaf" | "pine" | "bush";
export type LodName = "nah" | "fern";

const cache = new Map<string, THREE.BufferGeometry>();

function key(kind: TreeKind, lod: LodName): string {
  return `${kind}-${lod}`;
}

function geometryFrom(scene: THREE.Object3D): THREE.BufferGeometry {
  let found: THREE.BufferGeometry | null = null;
  scene.traverse((node) => {
    if (node instanceof THREE.Mesh && !found) found = node.geometry;
  });
  if (!found) throw new Error("Baummodell fehlt");
  return found;
}

async function parseGlb(buffer: ArrayBuffer): Promise<THREE.BufferGeometry> {
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(buffer, "");
  return geometryFrom(gltf.scene);
}

export function installTreeGeometry(kind: TreeKind, lod: LodName, geometry: THREE.BufferGeometry): void {
  cache.set(key(kind, lod), geometry);
}

export function treeGeometryReady(): boolean {
  return cache.size === 6;
}

export function sourceTreeGeometry(kind: TreeKind, lod: LodName): THREE.BufferGeometry {
  const geometry = cache.get(key(kind, lod));
  if (!geometry) throw new Error(`Baummodell ${kind} ${lod} fehlt`);
  return geometry;
}

function treeAsset(path: string): string {
  return `${import.meta.env.BASE_URL}assets/trees/${path}`;
}

export async function loadTreeModels(): Promise<void> {
  if (treeGeometryReady()) return;
  const kinds: TreeKind[] = ["leaf", "pine", "bush"];
  const lods: LodName[] = ["nah", "fern"];
  await Promise.all(
    kinds.flatMap((kind) =>
      lods.map(async (lod) => {
        const response = await fetch(treeAsset(`${kind}-${lod}.glb`));
        if (!response.ok) throw new Error(`Baummodell ${kind}-${lod} fehlt`);
        const geometry = await parseGlb(await response.arrayBuffer());
        if (lod === "fern") {
          const normal = geometry.getAttribute("normal");
          if (normal) {
            for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
            normal.needsUpdate = true;
          }
        }
        installTreeGeometry(kind, lod, geometry);
      }),
    ),
  );
}

export async function loadTreeAtlas(): Promise<THREE.Texture> {
  const texture = await new THREE.TextureLoader().loadAsync(treeAsset("atlas.png"));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}
