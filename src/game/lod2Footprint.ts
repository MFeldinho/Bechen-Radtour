import { fetchJson } from "./assets";
import { loadLod2Glb } from "./lod2Cache";

const FREE_LABELS = new Set(["Carport", "Überdachung", "Brücke"]);
const ROOF_GROUPS = ["roofs_red", "roofs_slate", "roofs_flat"] as const;
const CELL_M = 8;

export interface Lod2BuildingMeta {
  id: string;
  functionLabel?: string;
  center: [number, number];
  ranges?: Record<string, [number, number]>;
}

export interface Lod2Meta {
  buildings: Lod2BuildingMeta[];
}

export interface Lod2Footprint {
  inside: (x: number, z: number) => boolean;
  top: (x: number, z: number) => number;
}

interface RoofTriangle {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  cx: number;
  cy: number;
  cz: number;
}

interface GltfJson {
  meshes: { name?: string; primitives: { attributes: { POSITION: number }; indices: number }[] }[];
  accessors: {
    bufferView: number;
    byteOffset?: number;
    componentType: number;
    count: number;
  }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
}

function parseGlb(buffer: ArrayBuffer): { json: GltfJson; bytes: ArrayBuffer; binStart: number } {
  const view = new DataView(buffer);
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength))) as GltfJson;
  return { json, bytes: buffer, binStart: 20 + jsonLength + 8 };
}

function readIndex(view: DataView, offset: number, componentType: number): number {
  if (componentType === 5123) return view.getUint16(offset, true);
  if (componentType === 5125) return view.getUint32(offset, true);
  if (componentType === 5121) return view.getUint8(offset);
  throw new Error(`LoD2-Indexformat ${componentType} wird nicht gelesen`);
}

function indexSize(componentType: number): number {
  if (componentType === 5123) return 2;
  if (componentType === 5125) return 4;
  if (componentType === 5121) return 1;
  throw new Error(`LoD2-Indexformat ${componentType} wird nicht gelesen`);
}

function roofMesh(json: GltfJson, group: string): { positions: number; indices: number } {
  const mesh = json.meshes.find((item) => item.name === group);
  const primitive = mesh?.primitives[0];
  if (!primitive) throw new Error(`LoD2-Dachgruppe fehlt: ${group}`);
  return { positions: primitive.attributes.POSITION, indices: primitive.indices };
}

function vertex(
  json: GltfJson,
  bytes: ArrayBuffer,
  binStart: number,
  accessorIndex: number,
  vertexIndex: number,
): { x: number; y: number; z: number } {
  const accessor = json.accessors[accessorIndex]!;
  const bufferView = json.bufferViews[accessor.bufferView]!;
  const stride = bufferView.byteStride ?? 12;
  const offset = binStart + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0) + vertexIndex * stride;
  const view = new DataView(bytes);
  return { x: view.getFloat32(offset, true), y: view.getFloat32(offset + 4, true), z: view.getFloat32(offset + 8, true) };
}

function contains(tri: RoofTriangle, x: number, z: number): boolean {
  const v0x = tri.cx - tri.ax;
  const v0z = tri.cz - tri.az;
  const v1x = tri.bx - tri.ax;
  const v1z = tri.bz - tri.az;
  const v2x = x - tri.ax;
  const v2z = z - tri.az;
  const dot00 = v0x * v0x + v0z * v0z;
  const dot01 = v0x * v1x + v0z * v1z;
  const dot02 = v0x * v2x + v0z * v2z;
  const dot11 = v1x * v1x + v1z * v1z;
  const dot12 = v1x * v2x + v1z * v2z;
  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-12) return false;
  const u = (dot11 * dot02 - dot01 * dot12) / denom;
  const v = (dot00 * dot12 - dot01 * dot02) / denom;
  return u >= -1e-5 && v >= -1e-5 && u + v <= 1 + 1e-5;
}

function heightOn(tri: RoofTriangle, x: number, z: number): number {
  const v0x = tri.bx - tri.ax;
  const v0z = tri.bz - tri.az;
  const v1x = tri.cx - tri.ax;
  const v1z = tri.cz - tri.az;
  const v2x = x - tri.ax;
  const v2z = z - tri.az;
  const denom = v0x * v1z - v1x * v0z;
  if (Math.abs(denom) < 1e-12) return Math.max(tri.ay, tri.by, tri.cy);
  const v = (v2x * v1z - v1x * v2z) / denom;
  const w = (v0x * v2z - v2x * v0z) / denom;
  const u = 1 - v - w;
  return tri.ay * u + tri.by * v + tri.cy * w;
}

function cellKey(ix: number, iz: number): string {
  return `${ix}:${iz}`;
}

export function createLod2Footprint(
  meta: Lod2Meta,
  glb: ArrayBuffer,
  liftAt: (x: number, z: number) => number = () => 0,
  ground: (x: number, z: number) => number = () => 0,
): Lod2Footprint {
  const { json, bytes, binStart } = parseGlb(glb);
  const view = new DataView(bytes);
  const triangles: RoofTriangle[] = [];
  const grid = new Map<string, number[]>();

  for (const building of meta.buildings) {
    if (FREE_LABELS.has(building.functionLabel ?? "")) continue;
    for (const group of ROOF_GROUPS) {
      const range = building.ranges?.[group];
      if (!range) continue;
      const mesh = roofMesh(json, group);
      const indexAccessor = json.accessors[mesh.indices]!;
      const indexView = json.bufferViews[indexAccessor.bufferView]!;
      const size = indexSize(indexAccessor.componentType);
      const indexBase = binStart + (indexView.byteOffset ?? 0) + (indexAccessor.byteOffset ?? 0);
      const [first, count] = range;
      for (let i = 0; i + 2 < count; i += 3) {
        const ia = readIndex(view, indexBase + (first + i) * size, indexAccessor.componentType);
        const ib = readIndex(view, indexBase + (first + i + 1) * size, indexAccessor.componentType);
        const ic = readIndex(view, indexBase + (first + i + 2) * size, indexAccessor.componentType);
        const a = vertex(json, bytes, binStart, mesh.positions, ia);
        const b = vertex(json, bytes, binStart, mesh.positions, ib);
        const c = vertex(json, bytes, binStart, mesh.positions, ic);
        const id = triangles.length;
        triangles.push({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, cx: c.x, cy: c.y, cz: c.z });
        const minX = Math.min(a.x, b.x, c.x);
        const maxX = Math.max(a.x, b.x, c.x);
        const minZ = Math.min(a.z, b.z, c.z);
        const maxZ = Math.max(a.z, b.z, c.z);
        for (let ix = Math.floor(minX / CELL_M); ix <= Math.floor(maxX / CELL_M); ix++) {
          for (let iz = Math.floor(minZ / CELL_M); iz <= Math.floor(maxZ / CELL_M); iz++) {
            const key = cellKey(ix, iz);
            const list = grid.get(key) ?? [];
            list.push(id);
            grid.set(key, list);
          }
        }
      }
    }
  }

  const hits = (x: number, z: number): RoofTriangle[] => {
    const list = grid.get(cellKey(Math.floor(x / CELL_M), Math.floor(z / CELL_M))) ?? [];
    const found: RoofTriangle[] = [];
    for (const id of list) {
      const tri = triangles[id];
      if (tri && contains(tri, x, z)) found.push(tri);
    }
    return found;
  };

  return {
    inside: (x, z) => hits(x, z).length > 0,
    top: (x, z) => {
      const found = hits(x, z);
      if (found.length === 0) return ground(x, z) + 6;
      let top = Number.NEGATIVE_INFINITY;
      for (const tri of found) top = Math.max(top, heightOn(tri, x, z));
      return top + liftAt(x, z);
    },
  };
}

export async function loadLod2Footprint(
  liftAt: (x: number, z: number) => number,
  ground: (x: number, z: number) => number,
): Promise<Lod2Footprint> {
  const [meta, glb] = await Promise.all([
    fetchJson<Lod2Meta>("bechen-lod2-meta.json"),
    loadLod2Glb(),
  ]);
  return createLod2Footprint(meta, glb, liftAt, ground);
}
