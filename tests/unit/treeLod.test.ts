import { describe, expect, it } from "vitest";
import { lodLevel, reorderInstances, TREE_LOD } from "../../src/world/treeLod";

describe("Baumstufen", () => {
  it("wechselt mit Hysterese und behält die Stufe dazwischen", () => {
    expect(TREE_LOD.nearM).toBeGreaterThan(20);
    expect(TREE_LOD.farM).toBeGreaterThan(TREE_LOD.nearM);
    expect(lodLevel(TREE_LOD.nearM - 1, "fern")).toBe("nah");
    expect(lodLevel(TREE_LOD.farM + 1, "nah")).toBe("fern");
    expect(lodLevel((TREE_LOD.nearM + TREE_LOD.farM) / 2, "nah")).toBe("nah");
    expect(lodLevel((TREE_LOD.nearM + TREE_LOD.farM) / 2, "fern")).toBe("fern");
  });

  it("nimmt die Instanzfarbe beim Umsortieren mit", () => {
    const moved = reorderInstances(
      [
        { id: "a", color: [0.2, 0.4, 0.1] },
        { id: "b", color: [0.1, 0.3, 0.2] },
        { id: "c", color: [0.3, 0.5, 0.15] },
      ],
      ["c", "a"],
    );
    expect(moved.map((item) => item.id)).toEqual(["c", "a"]);
    expect(moved[0]?.color).toEqual([0.3, 0.5, 0.15]);
    expect(moved[1]?.color).toEqual([0.2, 0.4, 0.1]);
  });
});
