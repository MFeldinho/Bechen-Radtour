import * as THREE from "three";
import { WORLD_EAST, WORLD_NORTH, WORLD_SOUTH, WORLD_WEST } from "../game/constants";
import { lonLatToLocal } from "../game/coords";
import { sampleGroundHeight } from "../game/elevation";
import type { AreaFeature, ElevationGrid } from "../game/worldData";
import { pointInPolygon } from "./geom";
import { SpatialIndex } from "./spatial";
import { pbr, type WorldTextures } from "./textures";

export interface TerrainMesh {
  mesh: THREE.Mesh;
  sample: (x: number, z: number) => number;
}

function landColor(kind: string | null, y: number): [number, number, number] {
  const t = THREE.MathUtils.clamp((y - 170) / 110, 0, 1);
  if (kind === "forest" || kind === "wood" || kind === "scrub") return [0.18, 0.34 + t * 0.05, 0.14];
  if (kind === "farmland") return [0.46, 0.4, 0.2];
  if (kind === "residential") return [0.42, 0.46, 0.32];
  if (kind === "meadow" || kind === "grass" || kind === "grassland" || kind === "orchard") return [0.34, 0.52, 0.22];
  if (kind === "water") return [0.18, 0.34, 0.42];
  return [0.28 + t * 0.08, 0.46 + t * 0.08, 0.22];
}

function buildAreaLookup(areas: AreaFeature[]): (x: number, z: number) => string | null {
  const index = new SpatialIndex(48);
  areas.forEach((area, id) => {
    let x = 0;
    let z = 0;
    for (const p of area.pts) {
      x += p[0];
      z += p[1];
    }
    const n = Math.max(1, area.pts.length);
    index.insert(x / n, z / n, id);
  });
  return (x, z) => {
    for (const id of index.query(x, z, 80)) {
      const area = areas[id];
      if (area && pointInPolygon(x, z, area.pts)) {
        return area.kind;
      }
    }
    return null;
  };
}

export function createTerrain(grid: ElevationGrid, textures: WorldTextures, areas: AreaFeature[] = []): TerrainMesh {
  const sw = lonLatToLocal(WORLD_WEST, WORLD_SOUTH);
  const ne = lonLatToLocal(WORLD_EAST, WORLD_NORTH);
  const minX = Math.min(sw.x, ne.x);
  const maxX = Math.max(sw.x, ne.x);
  const minZ = Math.min(sw.z, ne.z);
  const maxZ = Math.max(sw.z, ne.z);
  const segments = 192;
  const geometry = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  if (!pos) {
    throw new Error("Terrain-Positionen fehlen.");
  }
  const lookup = buildAreaLookup(areas);
  const colors = new Float32Array(pos.count * 3);
  const width = segments + 1;
  const heights = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (minX + maxX) * 0.5;
    const z = pos.getZ(i) + (minZ + maxZ) * 0.5;
    const y = sampleGroundHeight(grid, x, z);
    pos.setXYZ(i, x, y, z);
    heights[i] = y;
    const [r, g, b] = landColor(lookup(x, z), y);
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const material = pbr(textures.grass, { vertexColors: true, roughness: 0.92 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = false;

  const zAtRow0 = pos.getZ(0);
  const zAtLastRow = pos.getZ(segments * width);
  const zIncreasesWithRow = zAtLastRow >= zAtRow0;
  const sampleMesh = (x: number, z: number) => {
    const u = THREE.MathUtils.clamp((x - minX) / (maxX - minX), 0, 1);
    const vRaw = THREE.MathUtils.clamp((z - minZ) / (maxZ - minZ), 0, 1);
    const v = zIncreasesWithRow ? vRaw : 1 - vRaw;
    const fx = u * segments;
    const fz = v * segments;
    const x0 = Math.min(segments - 1, Math.floor(fx));
    const z0 = Math.min(segments - 1, Math.floor(fz));
    const tx = fx - x0;
    const tz = fz - z0;
    const i00 = z0 * width + x0;
    const i10 = z0 * width + x0 + 1;
    const i01 = (z0 + 1) * width + x0;
    const i11 = (z0 + 1) * width + x0 + 1;
    const h00 = heights[i00] ?? 0;
    const h10 = heights[i10] ?? h00;
    const h01 = heights[i01] ?? h00;
    const h11 = heights[i11] ?? h00;
    if (tx + tz <= 1) {
      return h00 + (h10 - h00) * tx + (h01 - h00) * tz;
    }
    return h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
  };

  return {
    mesh,
    sample: sampleMesh,
  };
}
