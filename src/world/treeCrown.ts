import * as THREE from "three";

export type TreeKind = "leaf" | "pine" | "bush";
export type LodName = "nah" | "fern";

function hash01(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function pushCard(
  positions: number[],
  uvs: number[],
  cx: number,
  cy: number,
  cz: number,
  width: number,
  height: number,
  yaw: number,
  pitch: number,
  u0: number,
  u1: number,
): void {
  const cyaw = Math.cos(yaw);
  const syaw = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const corners: Array<[number, number]> = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ];
  const order = [0, 1, 2, 0, 2, 3];
  const cardUv: Array<[number, number]> = [
    [u0, 0.06],
    [u1, 0.06],
    [u1, 0.94],
    [u0, 0.94],
  ];
  for (const index of order) {
    const [lx, ly] = corners[index]!;
    const px = lx * width;
    const py = ly * height;
    const y1 = py * cp;
    const z1 = py * sp;
    const x2 = px * cyaw + z1 * syaw;
    const z2 = -px * syaw + z1 * cyaw;
    positions.push(cx + x2, cy + y1, cz + z2);
    uvs.push(cardUv[index]![0]!, cardUv[index]![1]!);
  }
}

export function trunkHeight(kind: TreeKind): number {
  if (kind === "pine") return 1.35;
  if (kind === "bush") return 0.42;
  return 2.55;
}

function crownShape(kind: TreeKind): { bottom: number; height: number; radius: number } {
  if (kind === "pine") return { bottom: 0.95, height: 4.7, radius: 1.55 };
  if (kind === "bush") return { bottom: 0.28, height: 1.15, radius: 0.92 };
  return { bottom: 1.72, height: 3.55, radius: 2.05 };
}

export function treeCrownGeometry(kind: TreeKind, lod: LodName): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const near = lod === "nah";
  const shape = crownShape(kind);
  const u0 = kind === "pine" ? 0.76 : 0.51;
  const u1 = kind === "pine" ? 0.99 : 0.74;
  const cards = near ? (kind === "bush" ? 86 : kind === "pine" ? 168 : 210) : kind === "bush" ? 36 : kind === "pine" ? 72 : 88;
  const cardW = (near ? 1.02 : 1.28) * (kind === "bush" ? 0.68 : kind === "pine" ? 0.7 : 1);
  const cardH = (near ? 0.86 : 1.08) * (kind === "bush" ? 0.6 : kind === "pine" ? 0.95 : 0.88);

  for (let i = 0; i < cards; i++) {
    const along = (i + 0.5) / cards;
    const profile =
      kind === "pine" ? 0.16 + (1 - along) * 0.84 : 0.48 + 0.52 * Math.sin(Math.min(1, along * 1.05) * Math.PI);
    const yaw = i * 2.399963 + hash01(i + 4) * 0.7;
    const shell = 0.28 + hash01(i + 9) * 0.72;
    const ring = shape.radius * profile * shell;
    const cy = shape.bottom + along * shape.height + (hash01(i + 2) - 0.5) * cardH * 0.25;
    const cx = Math.cos(yaw) * ring;
    const cz = Math.sin(yaw) * ring;
    const upright = i % 3 !== 0;
    const pitch = upright
      ? kind === "pine"
        ? -0.42 + along * 0.25
        : (hash01(i + 6) - 0.5) * 0.7
      : 0.85 + hash01(i + 8) * 0.45;
    pushCard(
      positions,
      uvs,
      cx,
      cy,
      cz,
      upright ? cardW : cardW * 1.05,
      upright ? cardH : cardW * 0.82,
      yaw + (upright ? Math.PI * 0.5 : hash01(i + 1) * 0.8),
      pitch,
      u0,
      u1,
    );
  }

  const caps = near ? (kind === "bush" ? 14 : 22) : 12;
  for (let i = 0; i < caps; i++) {
    const yaw = (i / caps) * Math.PI * 2 + hash01(i + 12) * 0.4;
    const ring = shape.radius * (0.08 + hash01(i + 15) * 0.55);
    const upper = i % 2 === 0;
    pushCard(
      positions,
      uvs,
      Math.cos(yaw) * ring,
      shape.bottom + shape.height * (upper ? 0.82 : 0.38),
      Math.sin(yaw) * ring,
      cardW * 1.15,
      cardW * 0.9,
      yaw + hash01(i) * 0.6,
      upper ? 1.25 : 1.05,
      u0,
      u1,
    );
  }

  const join = near ? 10 : 6;
  for (let i = 0; i < join; i++) {
    const yaw = (i / join) * Math.PI * 2 + 0.2;
    pushCard(
      positions,
      uvs,
      Math.cos(yaw) * shape.radius * 0.18,
      shape.bottom + cardH * 0.35,
      Math.sin(yaw) * shape.radius * 0.18,
      cardW * 0.85,
      cardH,
      yaw + Math.PI * 0.5,
      (hash01(i + 20) - 0.5) * 0.4,
      u0,
      u1,
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  return geo;
}
