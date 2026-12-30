import * as THREE from "three";
import { atlasUv, TREE_ATLAS } from "./treeAtlas";

export type TreeKind = "leaf" | "pine" | "bush";
export type LodName = "nah" | "fern";

interface CardSink {
  positions: number[];
  uvs: number[];
  normals: number[];
  colors: number[];
}

function pushCard(
  sink: CardSink,
  cx: number,
  cy: number,
  cz: number,
  size: number,
  yaw: number,
  pitch: number,
  uv: { u0: number; v0: number; u1: number; v1: number },
  outward: THREE.Vector3,
  shade: number,
): void {
  const cyaw = Math.cos(yaw);
  const syaw = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const corners: Array<[number, number, number, number]> = [
    [-0.5, -0.5, uv.u0, uv.v0],
    [0.5, -0.5, uv.u1, uv.v0],
    [0.5, 0.5, uv.u1, uv.v1],
    [-0.5, 0.5, uv.u0, uv.v1],
  ];
  const point = (lx: number, ly: number) => {
    const px = lx * size;
    const py = ly * size;
    const y1 = py * cp;
    const z1 = py * sp;
    return new THREE.Vector3(cx + px * cyaw + z1 * syaw, cy + y1, cz - px * syaw + z1 * cyaw);
  };
  const a = point(-0.5, -0.5);
  const b = point(0.5, -0.5);
  const c = point(-0.5, 0.5);
  const normal = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
  const order = normal.dot(outward) < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
  if (normal.dot(outward) < 0) normal.negate();
  for (const index of order) {
    const [lx, ly, u, v] = corners[index]!;
    const p = point(lx, ly);
    sink.positions.push(p.x, p.y, p.z);
    sink.uvs.push(u, v);
    sink.normals.push(normal.x, normal.y, normal.z);
    sink.colors.push(shade, shade, shade);
  }
}

export function trunkHeight(kind: TreeKind): number {
  if (kind === "pine") return 1.55;
  if (kind === "bush") return 0.55;
  return 3.55;
}

function crownCenter(kind: TreeKind): THREE.Vector3 {
  if (kind === "pine") return new THREE.Vector3(0, 3.6, 0);
  if (kind === "bush") return new THREE.Vector3(0, 0.85, 0);
  return new THREE.Vector3(0, 4.35, 0);
}

export function treeCrownGeometry(kind: TreeKind, lod: LodName): THREE.BufferGeometry {
  const sink: CardSink = { positions: [], uvs: [], normals: [], colors: [] };
  const near = true;
  void lod;
  const center = crownCenter(kind);
  const uv = atlasUv(kind === "pine" ? TREE_ATLAS.needle : TREE_ATLAS.leaf);

  if (kind === "pine") {
    const layers = 6;
    for (let layer = 0; layer < layers; layer++) {
      const t = layer / (layers - 1);
      const radius = 2.05 * (1 - t * 0.84);
      const y = 1.85 + t * 4.35;
      const count = 10;
      const size = 1.35 + radius * 0.72;
      for (let i = 0; i < count; i++) {
        const yaw = (i / count) * Math.PI * 2 + layer * 0.37;
        const ring = radius * 0.28;
        const cx = Math.cos(yaw) * ring;
        const cz = Math.sin(yaw) * ring;
        const outward = new THREE.Vector3(cx, 0.15, cz).normalize();
        pushCard(sink, cx, y, cz, size, yaw + Math.PI * 0.5, -0.55, uv, outward, 0.92);
      }
    }
    pushCard(sink, 0, 6.15, 0, near ? 0.7 : 0.82, 0.4, -0.2, uv, new THREE.Vector3(0, 1, 0), 0.9);
  } else {
    const radius = kind === "bush" ? 0.72 : 1.85;
    const card = kind === "bush" ? 1.15 : 2.85;
    const rings: Array<[number, number, number]> = [
      [0.15, 8, 0.95],
      [0.85, 7, 1],
      [1.45, 6, 0.82],
    ];
    for (const [elev, count, reach] of rings) {
      for (let i = 0; i < count; i++) {
        const yaw = (i / count) * Math.PI * 2 + elev;
        const cy = center.y + Math.sin(elev - 0.7) * radius * 0.72;
        const ring = Math.cos(elev - 0.7) * radius * reach;
        const cx = Math.cos(yaw) * ring;
        const cz = Math.sin(yaw) * ring;
        const outward = new THREE.Vector3(cx, cy - center.y, cz).normalize();
        const inner = ring < radius * 0.35;
        pushCard(sink, cx, cy, cz, card, yaw, elev - 0.85, uv, outward, inner ? 0.72 : 0.96);
      }
    }
    pushCard(sink, 0, center.y + radius * 0.72, 0, card * 0.92, 0.3, 1.35, uv, new THREE.Vector3(0, 1, 0), 1);
    pushCard(sink, 0, center.y - radius * 0.62, 0, card * 0.88, 0.8, -1.25, uv, new THREE.Vector3(0, -1, 0), 0.78);
    for (let i = 0; i < 6; i++) {
      const yaw = (i / 6) * Math.PI * 2;
      pushCard(sink, Math.cos(yaw) * radius * 0.35, center.y - radius * 0.15, Math.sin(yaw) * radius * 0.35, card * 0.95, yaw, 0.15, uv, new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw)), 0.9);
      pushCard(sink, Math.cos(yaw) * radius * 0.2, center.y + radius * 0.25, Math.sin(yaw) * radius * 0.2, card * 0.8, yaw + 0.4, 1.1, uv, new THREE.Vector3(0, 1, 0), 0.94);
    }
    const core = near ? 4 : 3;
    for (let i = 0; i < core; i++) {
      const yaw = (i / core) * Math.PI * 2 + 0.4;
      const outward = new THREE.Vector3(Math.cos(yaw), 0.1, Math.sin(yaw)).normalize();
      pushCard(sink, Math.cos(yaw) * radius * 0.18, center.y, Math.sin(yaw) * radius * 0.18, card * 0.7, yaw, 0.2, uv, outward, 0.68);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(sink.positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(sink.uvs, 2));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(sink.normals, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(sink.colors, 3));
  geo.computeBoundingBox();
  return geo;
}
