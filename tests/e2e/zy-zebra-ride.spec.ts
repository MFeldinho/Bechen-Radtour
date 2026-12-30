import { expect } from "@playwright/test";
import { serveHighResTerrainLikePages, test, waitForTwoFrames, waitUntilReady } from "./helpers";

test("hält den Start-Zebrastreifen nach dem normalen Losfahren vollständig", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile-portrait", "Querformat und Desktop");
  if (testInfo.project.name === "mobile") {
    await page.setViewportSize({ width: 844, height: 390 });
  }
  await serveHighResTerrainLikePages(page);
  await page.goto("/");
  expect(page.url()).not.toContain("qa=1");
  await waitUntilReady(page);
  await page.waitForTimeout(10_000);
  // Nur in diesem Test: Verkehr ausblenden, damit die Pixelprüfung nicht vom zufälligen Verkehr abhängt.
  await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: { scene: { getObjectByName: (name: string) => { visible: boolean } | undefined } } }).__bechenWorld;
    const traffic = world?.scene.getObjectByName("traffic");
    if (!traffic) throw new Error("Verkehr fehlt");
    traffic.visible = false;
  });
  await waitForTwoFrames(page);

  const loaded = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const terrain = world?.scene.getObjectByName("terrain");
    return terrain?.geometry?.attributes?.position?.count ?? 0;
  });
  expect(loaded, "hochaufgelöstes Gelände muss geladen sein").toBe(263169);

  const clearance = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const zebra = world.scene.getObjectByName("village").getObjectByName("zebra");
    const roads = world.scene.getObjectByName("roads");
    const pos = zebra.geometry.attributes.position;
    const tris: number[][] = [];
    roads.traverse((mesh: any) => {
      if (!mesh.isMesh || !mesh.geometry) return;
      const p = mesh.geometry.attributes.position;
      const idx = mesh.geometry.index;
      const count = idx ? idx.count : p.count;
      for (let i = 0; i < count; i += 3) {
        const ia = idx ? idx.getX(i) : i;
        const ib = idx ? idx.getX(i + 1) : i + 1;
        const ic = idx ? idx.getX(i + 2) : i + 2;
        tris.push([
          p.getX(ia), p.getY(ia), p.getZ(ia),
          p.getX(ib), p.getY(ib), p.getZ(ib),
          p.getX(ic), p.getY(ic), p.getZ(ic),
        ]);
      }
    });
    const heightOnTri = (x: number, z: number, t: number[]) => {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = t;
      const v0x = cx - ax;
      const v0z = cz - az;
      const v1x = bx - ax;
      const v1z = bz - az;
      const v2x = x - ax;
      const v2z = z - az;
      const dot00 = v0x * v0x + v0z * v0z;
      const dot01 = v0x * v1x + v0z * v1z;
      const dot02 = v0x * v2x + v0z * v2z;
      const dot11 = v1x * v1x + v1z * v1z;
      const dot12 = v1x * v2x + v1z * v2z;
      const inv = 1 / (dot00 * dot11 - dot01 * dot01 || 1);
      const u = (dot11 * dot02 - dot01 * dot12) * inv;
      const v = (dot00 * dot12 - dot01 * dot02) * inv;
      if (u < -0.001 || v < -0.001 || u + v > 1.001) return null;
      return ay + v * (by - ay) + u * (cy - ay);
    };
    let checked = 0;
    let below = 0;
    let minGap = Number.POSITIVE_INFINITY;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      let roadY: number | null = null;
      for (const t of tris) {
        if (x < Math.min(t[0]!, t[3]!, t[6]!) - 0.01 || x > Math.max(t[0]!, t[3]!, t[6]!) + 0.01) continue;
        if (z < Math.min(t[2]!, t[5]!, t[8]!) - 0.01 || z > Math.max(t[2]!, t[5]!, t[8]!) + 0.01) continue;
        const h = heightOnTri(x, z, t);
        if (h == null) continue;
        roadY = roadY == null ? h : Math.max(roadY, h);
      }
      if (roadY == null) continue;
      checked += 1;
      const gap = y - roadY;
      minGap = Math.min(minGap, gap);
      if (gap < 0.004) below += 1;
    }
    return { checked, below, minGap, verts: pos.count };
  });
  expect(clearance.checked).toBe(clearance.verts);
  expect(clearance.below, `Zebrastreifen unter dem Asphalt, minGap=${clearance.minGap}`).toBe(0);
  expect(clearance.minGap).toBeGreaterThan(0.004);

  const shot = await page.screenshot();
  const bars = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D-Kontext fehlt");
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const zebra = world.scene.getObjectByName("village").getObjectByName("zebra");
    const meta = world.scene.getObjectByName("village").userData.zebra as { x: number; z: number; yaw: number };
    const cam = world.camera;
    const pos = zebra.geometry.attributes.position;
    let ySum = 0;
    for (let i = 0; i < pos.count; i++) ySum += pos.getY(i);
    const cy = ySum / pos.count + 0.02;
    const right = { x: Math.cos(meta.yaw), z: -Math.sin(meta.yaw) };
    const forward = { x: -Math.sin(meta.yaw), z: -Math.cos(meta.yaw) };
    const lumaAt = (px: number, py: number) => {
      const x = Math.round(px);
      const y = Math.round(py);
      let best = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= canvas.width || yy >= canvas.height) continue;
          const i = (yy * canvas.width + xx) * 4;
          const luma = 0.2126 * pixels[i]! + 0.7152 * pixels[i + 1]! + 0.0722 * pixels[i + 2]!;
          if (luma > best) best = luma;
        }
      }
      return best;
    };
    return [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((across, index) => {
      let lit = 0;
      const samples: number[] = [];
      for (let s = 0; s <= 8; s++) {
        const along = -0.4 + (1.9 * s) / 8;
        const x = meta.x + right.x * across + forward.x * along;
        const z = meta.z + right.z * across + forward.z * along;
        const projected = cam.position.clone().set(x, cy, z).project(cam);
        const sx = (projected.x * 0.5 + 0.5) * canvas.width;
        const sy = (-projected.y * 0.5 + 0.5) * canvas.height;
        const luma = lumaAt(sx, sy);
        samples.push(Math.round(luma));
        if (luma >= 150) lit += 1;
      }
      return { bar: index + 1, lit, total: samples.length, samples };
    });
  }, shot.toString("base64"));
  expect(bars).toHaveLength(6);
  for (const bar of bars) {
    expect(bar.lit, `Streifen ${bar.bar} unvollständig: ${bar.samples.join(",")}`).toBeGreaterThanOrEqual(8);
  }
});
