import * as THREE from "three";
import { carSpec } from "./carSize";
import { plateTexture } from "./look";

export type { CarKind, CarSpec } from "./carSize";
export { carSpec };

export function createPlateMesh(count: number): THREE.InstancedMesh {
  return new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.52, 0.11, 0.02),
    new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.38 }),
    count,
  );
}

export const CAR_COLORS = [0xf2f0ea, 0xc5c3be, 0x8d9094, 0x1c1e22, 0xe7e4dc, 0x5c6d82, 0x8a403c, 0x4e5256];
