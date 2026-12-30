import { SpatialIndex } from "../world/spatial";

export interface CameraTree {
  x: number;
  z: number;
  scale: number;
  kind?: "leaf" | "pine" | "bush";
}

export interface CameraHedge {
  x: number;
  z: number;
  yaw: number;
  width: number;
  length: number;
}

export interface CameraDonkey {
  x: number;
  z: number;
  yaw: number;
  halfLength: number;
  halfWidth: number;
  height: number;
}

export interface CameraObstacleSource {
  insideBuilding: (x: number, z: number) => boolean;
  buildingTop: (x: number, z: number) => number;
  ground: (x: number, z: number) => number;
  trees: CameraTree[];
  hedges: CameraHedge[];
  donkey: CameraDonkey | null;
}

function toLocal(yaw: number, dx: number, dz: number): { lx: number; lz: number } {
  // Inverse of Three.js rotateY(yaw): lx = dx·cos − dz·sin, lz = dx·sin + dz·cos.
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return { lx: dx * c - dz * s, lz: dx * s + dz * c };
}

function inHedge(hedge: CameraHedge, x: number, z: number, pad = 0.18): boolean {
  const { lx, lz } = toLocal(hedge.yaw, x - hedge.x, z - hedge.z);
  return Math.abs(lx) <= hedge.width * 0.5 + pad && Math.abs(lz) <= hedge.length * 0.5 + pad;
}

function trunkRadius(tree: CameraTree): number {
  if (tree.kind === "bush") return 0.28 * tree.scale;
  if (tree.kind === "pine") return 0.2 * tree.scale;
  return 0.22 * tree.scale;
}

function inDonkey(donkey: CameraDonkey, x: number, z: number): boolean {
  const { lx, lz } = toLocal(donkey.yaw, x - donkey.x, z - donkey.z);
  // Die Statue liegt mit der Länge auf der lokalen x-Achse.
  return Math.abs(lx) <= donkey.halfLength && Math.abs(lz) <= donkey.halfWidth;
}

export function createCameraBlocked(source: CameraObstacleSource): (x: number, y: number, z: number) => boolean {
  const treeIndex = new SpatialIndex(16);
  source.trees.forEach((tree, id) => treeIndex.insert(tree.x, tree.z, id));
  const hedgeIndex = new SpatialIndex(16);
  source.hedges.forEach((hedge, id) => hedgeIndex.insert(hedge.x, hedge.z, id));

  return (x, y, z) => {
    const ground = source.ground(x, z);
    if (y < ground + 0.35) return true;
    if (source.insideBuilding(x, z) && y < source.buildingTop(x, z) + 0.2) return true;
    for (const id of treeIndex.query(x, z, 8)) {
      const tree = source.trees[id];
      if (!tree) continue;
      const bush = tree.kind === "bush";
      const radius = (bush ? 0.72 : 1.15) * tree.scale;
      const height = (bush ? 1.35 : 5.4) * tree.scale;
      if (Math.hypot(tree.x - x, tree.z - z) < radius && y < source.ground(tree.x, tree.z) + height) return true;
    }
    for (const id of hedgeIndex.query(x, z, 6)) {
      const hedge = source.hedges[id];
      if (!hedge) continue;
      if (inHedge(hedge, x, z) && y < source.ground(hedge.x, hedge.z) + 1.25) return true;
    }
    const donkey = source.donkey;
    if (donkey && inDonkey(donkey, x, z) && y < source.ground(donkey.x, donkey.z) + donkey.height) return true;
    return false;
  };
}

/** Bike collision uses the same obstacle data, but trunks instead of crowns and tighter hedges. */
export function createBikeBlocked(source: CameraObstacleSource): (x: number, y: number, z: number) => boolean {
  const treeIndex = new SpatialIndex(16);
  source.trees.forEach((tree, id) => treeIndex.insert(tree.x, tree.z, id));
  const hedgeIndex = new SpatialIndex(16);
  source.hedges.forEach((hedge, id) => hedgeIndex.insert(hedge.x, hedge.z, id));

  return (x, y, z) => {
    if (source.insideBuilding(x, z) && y < source.buildingTop(x, z) + 0.2) return true;
    for (const id of treeIndex.query(x, z, 4)) {
      const tree = source.trees[id];
      if (!tree) continue;
      const height = (tree.kind === "bush" ? 1.35 : 5.4) * tree.scale;
      if (Math.hypot(tree.x - x, tree.z - z) < trunkRadius(tree) && y < source.ground(tree.x, tree.z) + height) return true;
    }
    for (const id of hedgeIndex.query(x, z, 6)) {
      const hedge = source.hedges[id];
      if (!hedge) continue;
      if (inHedge(hedge, x, z, 0.04) && y < source.ground(hedge.x, hedge.z) + 1.25) return true;
    }
    const donkey = source.donkey;
    if (donkey && inDonkey(donkey, x, z) && y < source.ground(donkey.x, donkey.z) + donkey.height) return true;
    return false;
  };
}

export function segmentBlocked(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  blocked: (x: number, y: number, z: number) => boolean,
): boolean {
  const dist = Math.hypot(bx - ax, by - ay, bz - az);
  const steps = Math.max(2, Math.ceil(dist / 0.28));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (blocked(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t)) return true;
  }
  return false;
}
