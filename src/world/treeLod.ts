export const TREE_LOD = {
  nearM: 48,
  farM: 64,
};

export type LodLevel = "nah" | "fern";

export function lodLevel(distanceM: number, previous: LodLevel): LodLevel {
  if (previous === "nah") return distanceM > TREE_LOD.farM ? "fern" : "nah";
  return distanceM < TREE_LOD.nearM ? "nah" : "fern";
}

export function reorderInstances<T extends { id: string; color: number[] }>(items: T[], order: string[]): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return order.map((id) => {
    const item = byId.get(id);
    if (!item) throw new Error(`Instanz fehlt: ${id}`);
    return item;
  });
}
