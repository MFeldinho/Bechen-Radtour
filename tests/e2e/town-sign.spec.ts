import { expect } from "@playwright/test";
import { test, waitUntilReady } from "./helpers";

test("blendet die Ortstafel samt Pfosten und Schatten aus", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await page.goto("/");
  await waitUntilReady(page);
  await page.waitForFunction(() => Boolean((window as Window & { __bechenWorld?: unknown }).__bechenWorld), null, {
    timeout: 60_000,
  });

  const report = await page.evaluate(() => {
    const world = (window as Window & {
      __bechenWorld?: {
        scene: {
          getObjectByName: (name: string) => {
            traverse: (fn: (node: any) => void) => void;
            userData: { townSigns?: { x: number; z: number }[] };
          } | undefined;
          traverse: (fn: (node: any) => void) => void;
        };
        camera: unknown;
        renderer: {
          info: { render: { calls: number }; autoReset: boolean };
          render: (scene: unknown, camera: unknown) => void;
        };
        sample: (x: number, z: number) => number;
      };
    }).__bechenWorld;
    if (!world) throw new Error("Welt fehlt");

    const spots = [
      { x: 11.4, z: 16.5 },
      { x: 34.5, z: -28.5 },
    ];
    const landmarks = world.scene.getObjectByName("landmarks");
    const listed = landmarks?.userData.townSigns ?? [];

    const isVisible = (node: any) => {
      let current = node;
      while (current) {
        if (current.visible === false) return false;
        current = current.parent;
      }
      return true;
    };

    const worldPoint = (node: any, x: number, y: number, z: number) => {
      node.updateWorldMatrix?.(true, false);
      const e = node.matrixWorld.elements;
      return {
        x: e[0] * x + e[4] * y + e[8] * z + e[12],
        y: e[1] * x + e[5] * y + e[9] * z + e[13],
        z: e[2] * x + e[6] * y + e[10] * z + e[14],
      };
    };

    const boardMeshes: any[] = [];
    landmarks?.traverse((node: any) => {
      if (!node.isMesh || !node.geometry) return;
      const material = Array.isArray(node.material) ? node.material[0] : node.material;
      if (!material?.map) return;
      node.geometry.computeBoundingBox?.();
      const box = node.geometry.boundingBox;
      if (!box) return;
      const sx = box.max.x - box.min.x;
      const sy = box.max.y - box.min.y;
      const sz = box.max.z - box.min.z;
      const looksLikeBoard = sy > 0.85 && sy < 1.0 && Math.max(sx, sz) > 1.6 && Math.max(sx, sz) < 2.1;
      if (!looksLikeBoard) return;
      const center = worldPoint(
        node,
        (box.min.x + box.max.x) * 0.5,
        (box.min.y + box.max.y) * 0.5,
        (box.min.z + box.max.z) * 0.5,
      );
      if (spots.some((spot) => Math.hypot(center.x - spot.x, center.z - spot.z) < 2.4)) {
        boardMeshes.push(node);
      }
    });

    const poleVertices = spots.map((spot) => {
      const ground = world.sample(spot.x, spot.z);
      let count = 0;
      world.scene.traverse((node: any) => {
        if (!node.isMesh || !node.geometry || !isVisible(node)) return;
        const pos = node.geometry.attributes?.position;
        if (!pos) return;
        for (let i = 0; i < pos.count; i += 1) {
          const point = worldPoint(node, pos.getX(i), pos.getY(i), pos.getZ(i));
          const radial = Math.hypot(point.x - spot.x, point.z - spot.z);
          if (radial < 0.12 && point.y > ground + 0.15 && point.y < ground + 2.6) count += 1;
        }
      });
      return count;
    });

    const visibleBoards = boardMeshes.filter((mesh) => isVisible(mesh));
    const labeledBoards = visibleBoards.filter((mesh) => {
      const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      return Boolean(material?.map);
    });
    const shadowCasters = [...visibleBoards].filter((mesh) => mesh.castShadow);
    world.scene.traverse((node: any) => {
      if (!node.isMesh || !node.castShadow || !isVisible(node) || !node.geometry) return;
      const pos = node.geometry.attributes?.position;
      if (!pos) return;
      for (const spot of spots) {
        const ground = world.sample(spot.x, spot.z);
        for (let i = 0; i < pos.count; i += 1) {
          const point = worldPoint(node, pos.getX(i), pos.getY(i), pos.getZ(i));
          if (
            Math.hypot(point.x - spot.x, point.z - spot.z) < 1.3 &&
            point.y > ground + 0.15 &&
            point.y < ground + 2.9
          ) {
            shadowCasters.push(node);
            return;
          }
        }
      }
    });

    const renderer = world.renderer;
    const previousAuto = renderer.info.autoReset;
    renderer.info.autoReset = false;
    renderer.info.render.calls = 0;
    renderer.render(world.scene, world.camera);
    const callsWith = renderer.info.render.calls;
    const previousVisible = boardMeshes.map((mesh) => mesh.visible);
    for (const mesh of boardMeshes) mesh.visible = false;
    renderer.info.render.calls = 0;
    renderer.render(world.scene, world.camera);
    const callsWithout = renderer.info.render.calls;
    boardMeshes.forEach((mesh, index) => {
      mesh.visible = previousVisible[index]!;
    });
    renderer.info.autoReset = previousAuto;

    const coverY = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, px: number, pz: number) => {
      const v0x = cx - ax;
      const v0z = cz - az;
      const v1x = bx - ax;
      const v1z = bz - az;
      const v2x = px - ax;
      const v2z = pz - az;
      const dot00 = v0x * v0x + v0z * v0z;
      const dot01 = v0x * v1x + v0z * v1z;
      const dot02 = v0x * v2x + v0z * v2z;
      const dot11 = v1x * v1x + v1z * v1z;
      const dot12 = v1x * v2x + v1z * v2z;
      const denom = dot00 * dot11 - dot01 * dot01;
      if (Math.abs(denom) < 1e-10) return null;
      const u = (dot11 * dot02 - dot01 * dot12) / denom;
      const v = (dot00 * dot12 - dot01 * dot02) / denom;
      if (u < -0.001 || v < -0.001 || u + v > 1.001) return null;
      return { u, v };
    };

    const sidewalk = spots.map((spot) => {
      const ground = world.sample(spot.x, spot.z);
      let hitY = Number.NEGATIVE_INFINITY;
      world.scene.traverse((node: any) => {
        if (!node.isMesh || !node.geometry || !isVisible(node)) return;
        if (boardMeshes.includes(node)) return;
        const pos = node.geometry.attributes?.position;
        if (!pos) return;
        const index = node.geometry.index;
        const triCount = index ? index.count / 3 : pos.count / 3;
        for (let t = 0; t < triCount; t += 1) {
          const ia = index ? index.getX(t * 3) : t * 3;
          const ib = index ? index.getX(t * 3 + 1) : t * 3 + 1;
          const ic = index ? index.getX(t * 3 + 2) : t * 3 + 2;
          const a = worldPoint(node, pos.getX(ia), pos.getY(ia), pos.getZ(ia));
          const b = worldPoint(node, pos.getX(ib), pos.getY(ib), pos.getZ(ib));
          const c = worldPoint(node, pos.getX(ic), pos.getY(ic), pos.getZ(ic));
          const cover = coverY(a.x, a.z, b.x, b.z, c.x, c.z, spot.x, spot.z);
          if (!cover) continue;
          const y = a.y + cover.v * (b.y - a.y) + cover.u * (c.y - a.y);
          if (y < ground + 0.45) hitY = Math.max(hitY, y);
        }
      });
      return { ground, hitY };
    });

    return {
      listed: listed.length,
      visibleBoards: visibleBoards.length,
      labeledBoards: labeledBoards.length,
      poleVertices,
      shadowCasters: shadowCasters.length,
      drawCallsOnSigns: callsWith - callsWithout,
      sidewalk,
    };
  });

  expect(report.visibleBoards, `sichtbare Ortstafel-Tafeln: ${report.visibleBoards}`).toBe(0);
  expect(report.labeledBoards, `sichtbare Ortstafel-Beschriftung: ${report.labeledBoards}`).toBe(0);
  expect(report.poleVertices, `Pfosten-Vertices an der Ortstafel: ${report.poleVertices.join(",")}`).toEqual([0, 0]);
  expect(report.shadowCasters, `Schattenwerfer der Ortstafel: ${report.shadowCasters}`).toBe(0);
  expect(report.drawCallsOnSigns, `Draw Calls auf die Ortstafel: ${report.drawCallsOnSigns}`).toBe(0);
  expect(report.listed, "Minimap- und QA-Liste der Ortstafel").toBe(0);
  for (const sample of report.sidewalk) {
    expect(sample.hitY, "Gehweg an der Ortstafel fehlt").toBeGreaterThan(sample.ground - 0.05);
  }
});
