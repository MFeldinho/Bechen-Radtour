import { afterEach, describe, expect, it, vi } from "vitest";
import { loadLod2Glb, resetLod2GlbCache } from "../../src/game/lod2Cache";

describe("LoD2-Cache", () => {
  afterEach(() => {
    resetLod2GlbCache();
    vi.unstubAllGlobals();
  });

  it("holt die GLB nur einmal", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(8),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const first = await loadLod2Glb();
    const second = await loadLod2Glb();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
  });
});
