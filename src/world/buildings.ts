import * as THREE from "three";
import type { BuildingFeature } from "../game/worldData";
import { hashString, MeshAccum, polygonCentroid } from "./geom";
import { pbr, type WorldTextures } from "./textures";

const WALL_COLORS = [0xf3eee4, 0xe7d7bf, 0xd9dde0, 0xcfc6b8];

function wallHeight(type: string, seed: number): number {
  if (["garage", "garages", "shed", "hut", "carport", "roof"].includes(type)) return 2.8 + seed * 0.5;
  if (type === "apartments") return 8.4 + seed * 1.2;
  if (type === "church" || type === "chapel") return 9.2;
  if (type === "school") return 8.1;
  if (type === "fire_station") return 6.4;
  if (type === "industrial" || type === "warehouse") return 7.4;
  return 5.8 + seed * 1.3;
}

function longestEdgeAngle(pts: [number, number][]): number {
  let best = 0;
  let angle = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > best) {
      best = len;
      angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
  }
  return angle;
}

function addBuilding(
  walls: MeshAccum,
  roofs: MeshAccum,
  building: BuildingFeature,
  sample: (x: number, z: number) => number,
): void {
  const pts = building.pts;
  if (pts.length < 3) return;
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  const ring = first[0] === last[0] && first[1] === last[1] ? pts.slice(0, -1) : pts;
  if (ring.length < 3) return;
  const c = polygonCentroid(ring);
  const ground = sample(c.x, c.z);
  const seed = hashString(`${c.x.toFixed(1)}:${c.z.toFixed(1)}:${building.type}`);
  const height = wallHeight(building.type, seed);
  const roofH = building.type === "garage" || building.type === "shed" ? 0.85 : 2.55;

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const y0 = sample(a[0], a[1]);
    const y1 = sample(b[0], b[1]);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    walls.addQuad(a[0], y0, a[1], b[0], y1, b[1], b[0], y1 + height, b[1], a[0], y0 + height, a[1], Math.max(0.7, len / 3.6), Math.max(1, height / 2.9));
  }

  const angle = longestEdgeAngle(ring);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let minL = Infinity;
  let maxL = -Infinity;
  let minW = Infinity;
  let maxW = -Infinity;
  for (const [x, z] of ring) {
    const dx = x - c.x;
    const dz = z - c.z;
    const l = dx * cos + dz * sin;
    const w = -dx * sin + dz * cos;
    minL = Math.min(minL, l);
    maxL = Math.max(maxL, l);
    minW = Math.min(minW, w);
    maxW = Math.max(maxW, w);
  }
  const eave = 0.28;
  minL -= eave;
  maxL += eave;
  minW -= eave;
  maxW += eave;
  const toWorld = (l: number, w: number): [number, number] => [c.x + l * cos - w * sin, c.z + l * sin + w * cos];
  const [x0, z0] = toWorld(minL, minW);
  const [x1, z1] = toWorld(maxL, minW);
  const [x2, z2] = toWorld(maxL, maxW);
  const [x3, z3] = toWorld(minL, maxW);
  const [rx0, rz0] = toWorld(minL, 0);
  const [rx1, rz1] = toWorld(maxL, 0);
  const yEave = ground + height;
  const yRidge = yEave + roofH;
  roofs.addQuad(x0, yEave, z0, rx0, yRidge, rz0, rx1, yRidge, rz1, x1, yEave, z1, 2.2, 1.3);
  roofs.addQuad(x2, yEave, z2, rx1, yRidge, rz1, rx0, yRidge, rz0, x3, yEave, z3, 2.2, 1.3);
  roofs.addQuad(x3, yEave, z3, rx0, yRidge, rz0, rx0, yRidge, rz0, x0, yEave, z0, 1, 1);
  roofs.addQuad(x1, yEave, z1, x2, yEave, z2, rx1, yRidge, rz1, rx1, yRidge, rz1, 1, 1);
}

function geometryFrom(accum: MeshAccum): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(accum.positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(accum.normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(accum.uvs, 2));
  geometry.setIndex(accum.indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createBuildings(
  buildings: BuildingFeature[],
  sample: (x: number, z: number) => number,
  textures: WorldTextures,
): THREE.Group {
  const wallBuckets = WALL_COLORS.map(() => new MeshAccum());
  const tileRoofs = new MeshAccum();
  const slateRoofs = new MeshAccum();

  for (const building of buildings) {
    const c = polygonCentroid(building.pts);
    const seed = hashString(`${c.x.toFixed(1)}:${building.type}`);
    const walls = wallBuckets[Math.floor(seed * wallBuckets.length)] ?? wallBuckets[0]!;
    const roofs = seed > 0.48 ? slateRoofs : tileRoofs;
    addBuilding(walls, roofs, building, sample);
  }

  const root = new THREE.Group();
  wallBuckets.forEach((accum, index) => {
    if (accum.isEmpty()) return;
    const material = pbr(textures.facade, {
      color: WALL_COLORS[index],
      roughness: 0.78,
    });
    const mesh = new THREE.Mesh(geometryFrom(accum), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  });

  const addRoof = (accum: MeshAccum, map: THREE.Texture) => {
    if (accum.isEmpty()) return;
    const mesh = new THREE.Mesh(geometryFrom(accum), pbr(map, { roughness: 0.7 }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  };
  addRoof(tileRoofs, textures.roofTile);
  addRoof(slateRoofs, textures.roofSlate);
  return root;
}
