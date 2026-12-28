import * as THREE from "three";
import type { AreaFeature } from "../game/worldData";
import { MeshAccum } from "./geom";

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

export function createAreas(areas: AreaFeature[], sample: (x: number, z: number) => number): THREE.Group {
  const water = new MeshAccum();
  for (const area of areas) {
    if (area.kind !== "water" || area.pts.length < 3) continue;
    const ring = cleanRing(area.pts);
    const rawIdx = triangulate(ring);
    if (rawIdx.length < 3) continue;
    const base = water.positions.length / 3;
    for (const [x, z] of ring) {
      water.addVertex(x, sample(x, z) + 0.04, z, 0, 1, 0, x / 18, z / 18);
    }
    for (let i = 0; i < rawIdx.length; i += 3) {
      water.addTriangle(base + rawIdx[i]!, base + rawIdx[i + 1]!, base + rawIdx[i + 2]!);
    }
  }
  const root = new THREE.Group();
  if (!water.isEmpty()) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(water.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(water.normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(water.uvs, 2));
    geometry.setIndex(water.indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: 0x2a5d78,
        roughness: 0.12,
        metalness: 0.35,
        transparent: true,
        opacity: 0.82,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  return root;
}
