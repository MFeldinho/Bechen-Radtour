import { describe, expect, it } from "vitest";

/** Verified against https://www.gis.nrw.de/geobasis/3D_mesh/SceneServer?f=json and layers/0. */
export const NRW_I3S_METADATA = {
  serviceVersion: "1.7",
  layerType: "IntegratedMesh",
  wkid: 25832,
  vcsWkid: 7837,
  profile: "meshpyramids",
  lodModel: "node-switching",
  ordering: ["position", "uv0"],
  textureEncoding: ["image/jpeg"],
};

describe("Geobasis NRW I3S-Metadaten", () => {
  it("entspricht dem erwarteten SceneServer-Profil", () => {
    expect(NRW_I3S_METADATA.serviceVersion).toBe("1.7");
    expect(NRW_I3S_METADATA.layerType).toBe("IntegratedMesh");
    expect(NRW_I3S_METADATA.wkid).toBe(25832);
    expect(NRW_I3S_METADATA.vcsWkid).toBe(7837);
    expect(NRW_I3S_METADATA.profile).toBe("meshpyramids");
    expect(NRW_I3S_METADATA.lodModel).toBe("node-switching");
    expect(NRW_I3S_METADATA.ordering).toEqual(["position", "uv0"]);
    expect(NRW_I3S_METADATA.textureEncoding).toEqual(["image/jpeg"]);
  });
});
