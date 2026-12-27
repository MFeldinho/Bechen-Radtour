import * as THREE from "three";
import { WORLD_EAST, WORLD_NORTH, WORLD_SOUTH, WORLD_WEST } from "../game/constants";
import { lonLatToLocal } from "../game/coords";
import { sampleGroundHeight } from "../game/elevation";
import type { ElevationGrid } from "../game/worldData";
import { pbr, type WorldTextures } from "./textures";

export interface TerrainMesh {
  mesh: THREE.Mesh;
  sample: (x: number, z: number) => number;
}

export function createTerrain(grid: ElevationGrid, textures: WorldTextures): TerrainMesh {
  const sw = lonLatToLocal(WORLD_WEST, WORLD_SOUTH);
  const ne = lonLatToLocal(WORLD_EAST, WORLD_NORTH);
  const minX = Math.min(sw.x, ne.x);
  const maxX = Math.max(sw.x, ne.x);
  const minZ = Math.min(sw.z, ne.z);
  const maxZ = Math.max(sw.z, ne.z);
  const segments = 160;
  const geometry = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  if (!pos) {
    throw new Error("Terrain-Positionen fehlen.");
  }
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (minX + maxX) * 0.5;
    const z = pos.getZ(i) + (minZ + maxZ) * 0.5;
    const y = sampleGroundHeight(grid, x, z);
    pos.setXYZ(i, x, y, z);
    const t = THREE.MathUtils.clamp((y - 170) / 110, 0, 1);
    colors[i * 3] = 0.28 + t * 0.08;
    colors[i * 3 + 1] = 0.46 + t * 0.08;
    colors[i * 3 + 2] = 0.22;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const material = pbr(textures.grass, { roughness: 0.92 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return {
    mesh,
    sample: (x, z) => sampleGroundHeight(grid, x, z),
  };
}
