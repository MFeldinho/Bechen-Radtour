import * as THREE from "three";
import type { AreaFeature } from "../game/worldData";
import { MeshAccum } from "./geom";
import { pbr, type WorldTextures } from "./textures";

function kindTexture(kind: string, textures: WorldTextures): THREE.Texture | null {
  if (kind === "forest" || kind === "wood" || kind === "scrub") return textures.forest;
  if (kind === "meadow" || kind === "grass" || kind === "grassland" || kind === "orchard") return textures.meadow;
  if (kind === "farmland") return textures.farmland;
  if (kind === "water") return textures.water;
  if (kind === "residential") return textures.grass;
  return null;
}

function triangulate(pts: [number, number][]): number[] {
  const cleaned = pts.slice();
  if (cleaned.length >= 2) {
    const first = cleaned[0]!;
    const last = cleaned[cleaned.length - 1]!;
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.05) {
      cleaned.pop();
    }
  }
  const contour = cleaned.map(([x, z]) => new THREE.Vector2(x, z));
  if (contour.length < 3) {
    return [];
  }
  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  const indices: number[] = [];
  for (const face of faces) {
    indices.push(face[0]!, face[1]!, face[2]!);
  }
  return indices;
}

export function createAreas(
  areas: AreaFeature[],
  sample: (x: number, z: number) => number,
  textures: WorldTextures,
): THREE.Group {
  const groups = new Map<string, MeshAccum>();
  for (const area of areas) {
    const texture = kindTexture(area.kind, textures);
    if (!texture || area.pts.length < 3) {
      continue;
    }
    const accum = groups.get(area.kind) ?? new MeshAccum();
    groups.set(area.kind, accum);
    const ring = area.pts.slice();
    if (ring.length >= 2) {
      const first = ring[0]!;
      const last = ring[ring.length - 1]!;
      if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.05) {
        ring.pop();
      }
    }
    const indices = triangulate(ring);
    const lift = area.kind === "water" ? 0.06 : 0.045;
    const base = accum.positions.length / 3;
    for (const [x, z] of ring) {
      const y = sample(x, z) + lift;
      accum.addVertex(x, y, z, 0, 1, 0, x / 18, z / 18);
    }
    for (let i = 0; i < indices.length; i += 3) {
      accum.addTriangle(base + indices[i]!, base + indices[i + 1]!, base + indices[i + 2]!);
    }
  }

  const root = new THREE.Group();
  for (const [kind, accum] of groups) {
    if (accum.isEmpty()) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(accum.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(accum.normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(accum.uvs, 2));
    geometry.setIndex(accum.indices);
    geometry.computeVertexNormals();
    const map = kindTexture(kind, textures) ?? textures.grass;
    const material = pbr(map, {
      roughness: kind === "water" ? 0.18 : 0.9,
      metalness: kind === "water" ? 0.12 : 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  return root;
}
