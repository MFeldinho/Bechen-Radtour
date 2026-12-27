import * as THREE from "three";
import type { AreaFeature } from "../game/worldData";
import { MeshAccum } from "./geom";
import { pbr, type WorldTextures } from "./textures";

function kindTexture(kind: string, textures: WorldTextures): THREE.Texture | null {
  if (kind === "forest" || kind === "wood" || kind === "scrub") return textures.forest;
  if (kind === "meadow" || kind === "grass" || kind === "grassland" || kind === "orchard") return textures.meadow;
  if (kind === "farmland") return textures.farmland;
  if (kind === "water") return textures.water;
  if (kind === "residential") return textures.plaza;
  return null;
}

function cleanRing(pts: [number, number][]): [number, number][] {
  const ring = pts.slice();
  if (ring.length >= 2) {
    const first = ring[0]!;
    const last = ring[ring.length - 1]!;
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.05) {
      ring.pop();
    }
  }
  return ring;
}

function triangulate(pts: [number, number][]): number[] {
  const contour = pts.map(([x, z]) => new THREE.Vector2(x, z));
  if (contour.length < 3) return [];
  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  const indices: number[] = [];
  for (const face of faces) {
    indices.push(face[0]!, face[1]!, face[2]!);
  }
  return indices;
}

function subdivide(
  verts: { x: number; z: number }[],
  indices: number[],
  maxEdge = 14,
): { verts: { x: number; z: number }[]; indices: number[] } {
  let currentVerts = verts;
  let currentIdx = indices;
  for (let pass = 0; pass < 3; pass++) {
    const nextIdx: number[] = [];
    const midCache = new Map<string, number>();
    const midpoint = (i: number, j: number) => {
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      const cached = midCache.get(key);
      if (cached !== undefined) return cached;
      const a = currentVerts[i]!;
      const b = currentVerts[j]!;
      const id = currentVerts.length;
      currentVerts.push({ x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 });
      midCache.set(key, id);
      return id;
    };
    let split = false;
    for (let i = 0; i < currentIdx.length; i += 3) {
      const a = currentIdx[i]!;
      const b = currentIdx[i + 1]!;
      const c = currentIdx[i + 2]!;
      const va = currentVerts[a]!;
      const vb = currentVerts[b]!;
      const vc = currentVerts[c]!;
      const ab = Math.hypot(va.x - vb.x, va.z - vb.z);
      const bc = Math.hypot(vb.x - vc.x, vb.z - vc.z);
      const ca = Math.hypot(vc.x - va.x, vc.z - va.z);
      if (Math.max(ab, bc, ca) <= maxEdge) {
        nextIdx.push(a, b, c);
        continue;
      }
      split = true;
      const abm = midpoint(a, b);
      const bcm = midpoint(b, c);
      const cam = midpoint(c, a);
      nextIdx.push(a, abm, cam, abm, b, bcm, cam, bcm, c, abm, bcm, cam);
    }
    currentIdx = nextIdx;
    if (!split) break;
  }
  return { verts: currentVerts, indices: currentIdx };
}

export function createAreas(
  areas: AreaFeature[],
  sample: (x: number, z: number) => number,
  textures: WorldTextures,
): THREE.Group {
  const groups = new Map<string, MeshAccum>();
  for (const area of areas) {
    const texture = kindTexture(area.kind, textures);
    if (!texture || area.pts.length < 3) continue;
    const accum = groups.get(area.kind) ?? new MeshAccum();
    groups.set(area.kind, accum);
    const ring = cleanRing(area.pts);
    const rawIdx = triangulate(ring);
    if (rawIdx.length < 3) continue;
    const subdivided = subdivide(
      ring.map(([x, z]) => ({ x, z })),
      rawIdx,
      28,
    );
    const lift = area.kind === "water" ? 0.05 : 0.035;
    const base = accum.positions.length / 3;
    for (const v of subdivided.verts) {
      accum.addVertex(v.x, sample(v.x, v.z) + lift, v.z, 0, 1, 0, v.x / 18, v.z / 18);
    }
    for (let i = 0; i < subdivided.indices.length; i += 3) {
      accum.addTriangle(base + subdivided.indices[i]!, base + subdivided.indices[i + 1]!, base + subdivided.indices[i + 2]!);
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
    const tint =
      kind === "forest" || kind === "wood"
        ? 0x6f8f55
        : kind === "farmland"
          ? 0xd2c08a
          : kind === "residential"
            ? 0xcfc6b4
            : kind === "meadow" || kind === "grass" || kind === "grassland"
              ? 0xd5e3a8
              : 0xffffff;
    const material = pbr(map, {
      color: tint,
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
