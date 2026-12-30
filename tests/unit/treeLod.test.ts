import { describe, expect, it } from "vitest";
import { lodLevel, packTreeInstances, TREE_LOD, treeRebuildNeeded } from "../../src/world/treeLod";

describe("Baumstufen", () => {
  it("wechselt mit Hysterese und behält die Stufe dazwischen", () => {
    expect(TREE_LOD.nearM).toBeGreaterThanOrEqual(80);
    expect(TREE_LOD.farM).toBeLessThanOrEqual(100);
    expect(TREE_LOD.farM).toBeGreaterThan(TREE_LOD.nearM);
    expect(lodLevel(TREE_LOD.nearM - 1, "fern")).toBe("nah");
    expect(lodLevel(TREE_LOD.farM + 1, "nah")).toBe("fern");
    expect(lodLevel((TREE_LOD.nearM + TREE_LOD.farM) / 2, "nah")).toBe("nah");
    expect(lodLevel((TREE_LOD.nearM + TREE_LOD.farM) / 2, "fern")).toBe("fern");
  });

  it("baut ohne Kamerabewegung nicht neu auf", () => {
    expect(treeRebuildNeeded(10, 4, 10, 4)).toBe(false);
    expect(treeRebuildNeeded(10, 4, 12.9, 4)).toBe(false);
    expect(treeRebuildNeeded(10, 4, 13.1, 4)).toBe(true);
  });

  it("nimmt die Instanzfarbe in der echten Sortierung mit", () => {
    const packed = packTreeInstances(
      [
        { id: "a", color: [0.2, 0.4, 0.1], lod: "nah" },
        { id: "b", color: [0.1, 0.3, 0.2], lod: "fern" },
        { id: "c", color: [0.3, 0.5, 0.15], lod: "nah" },
      ],
      "nah",
    );
    expect(packed.map((item) => item.id)).toEqual(["a", "c"]);
    expect(packed[0]?.color).toEqual([0.2, 0.4, 0.1]);
    expect(packed[1]?.color).toEqual([0.3, 0.5, 0.15]);
  });
});
