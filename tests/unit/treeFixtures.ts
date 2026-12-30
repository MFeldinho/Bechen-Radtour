import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { installTreeGeometry, type LodName, type TreeKind } from "../../src/world/treeModels";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../public/assets/trees");

export async function loadTreeFixtures(): Promise<void> {
  const loader = new GLTFLoader();
  const kinds: TreeKind[] = ["leaf", "pine", "bush"];
  const lods: LodName[] = ["nah", "fern"];
  for (const kind of kinds) {
    for (const lod of lods) {
      const bytes = readFileSync(join(root, `${kind}-${lod}.glb`));
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const gltf = await loader.parseAsync(buffer, "");
      let geometry: THREE.BufferGeometry | null = null;
      gltf.scene.traverse((node) => {
        if (node instanceof THREE.Mesh && !geometry) geometry = node.geometry;
      });
      if (!geometry) throw new Error(`Baummodell ${kind}-${lod} fehlt`);
      const loaded: THREE.BufferGeometry = geometry;
      if (lod === "fern") {
        const normal = loaded.getAttribute("normal");
        if (normal) {
          for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
          normal.needsUpdate = true;
        }
      }
      installTreeGeometry(kind, lod, loaded);
    }
  }
}
