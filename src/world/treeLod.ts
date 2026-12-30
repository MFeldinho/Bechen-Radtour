export const TREE_LOD = {
  nearM: 80,
  farM: 95,
};

export const TREE_REBUILD_M = 3;

export type LodLevel = "nah" | "fern";

export function lodLevel(distanceM: number, previous: LodLevel): LodLevel {
  if (previous === "nah") return distanceM > TREE_LOD.farM ? "fern" : "nah";
  return distanceM < TREE_LOD.nearM ? "nah" : "fern";
}

export function treeRebuildNeeded(lastX: number, lastZ: number, x: number, z: number): boolean {
  return Math.hypot(x - lastX, z - lastZ) >= TREE_REBUILD_M;
}

export function packTreeInstances<T extends { id: string; color: number[]; lod: LodLevel }>(items: T[], lod: LodLevel): T[] {
  return items.filter((item) => item.lod === lod);
}
