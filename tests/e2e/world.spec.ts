import { expect } from "@playwright/test";
import { test, waitForQa, waitUntilReady } from "./helpers";

test("schließt die Kreiselzufahrten ohne Grasfuge", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await waitForQa(page);
  const gaps = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    if (!world) throw new Error("Welt fehlt");
    const roads = world.scene.getObjectByName("roads");
    const ring = world.scene.getObjectByName("roundabout-ring");
    if (!roads || !ring) throw new Error("Kreisel fehlt");
    const island = { x: 19.68, z: -13.03 };
    const mouths: { x: number; z: number; y: number }[] = [];
    const inside = (x: number, z: number, ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => {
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
      return u >= -0.02 && v >= -0.02 && u + v <= 1.02;
    };
    const triangles: { ax: number; ay: number; az: number; bx: number; by: number; bz: number; cx: number; cy: number; cz: number }[] = [];
    roads.traverse((node: any) => {
      if (!node.isMesh || (node.renderOrder !== 3 && node.renderOrder !== 4) || !node.geometry) return;
      const pos = node.geometry.attributes.position;
      const index = node.geometry.index;
      const count = index ? index.count : pos.count;
      for (let i = 0; i < count; i += 3) {
        const ia = index ? index.getX(i) : i;
        const ib = index ? index.getX(i + 1) : i + 1;
        const ic = index ? index.getX(i + 2) : i + 2;
        triangles.push({
          ax: pos.getX(ia), ay: pos.getY(ia), az: pos.getZ(ia),
          bx: pos.getX(ib), by: pos.getY(ib), bz: pos.getZ(ib),
          cx: pos.getX(ic), cy: pos.getY(ic), cz: pos.getZ(ic),
        });
      }
    });
    for (const road of world.data.roads as { pts: [number, number][]; type: string; name?: string }[]) {
      if (!["primary", "primary_link", "secondary"].includes(road.type)) continue;
      let length = 0;
      let turn = 0;
      for (let i = 1; i < road.pts.length; i++) {
        length += Math.hypot(road.pts[i]![0] - road.pts[i - 1]![0], road.pts[i]![1] - road.pts[i - 1]![1]);
      }
      for (let i = 1; i < road.pts.length - 1; i++) {
        const a = road.pts[i - 1]!;
        const b = road.pts[i]!;
        const c = road.pts[i + 1]!;
        let delta = Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]);
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        turn += Math.abs(delta);
      }
      if (length < 34 && (turn * 180) / Math.PI > 25) continue;
      for (let i = 1; i < road.pts.length; i++) {
        const a = road.pts[i - 1]!;
        const b = road.pts[i]!;
        const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.4));
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const x = a[0] + (b[0] - a[0]) * t;
          const z = a[1] + (b[1] - a[1]) * t;
          const radius = Math.hypot(x - island.x, z - island.z);
          if (radius < 13.45 || radius > 15.2) continue;
          const hit = triangles.find((tri) => inside(x, z, tri.ax, tri.az, tri.bx, tri.bz, tri.cx, tri.cz));
          mouths.push({ x, z, y: hit ? (hit.ay + hit.by + hit.cy) / 3 : Number.NaN });
        }
      }
    }
    return mouths.map((mouth) => {
      let ringY = 0;
      let ringBest = Infinity;
      const pos = ring.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const dist = Math.hypot(pos.getX(i) - mouth.x, pos.getZ(i) - mouth.z);
        if (dist < ringBest) {
          ringBest = dist;
          ringY = pos.getY(i);
        }
      }
      const radius = Math.hypot(mouth.x - island.x, mouth.z - island.z);
      return {
        covered: Number.isFinite(mouth.y),
        step: radius < 13.7 && Number.isFinite(mouth.y) ? Math.abs(mouth.y - ringY) : 0,
      };
    });
  });
  expect(gaps.length).toBeGreaterThan(2);
  for (const gap of gaps) {
    expect(gap.covered).toBe(true);
    expect(gap.step).toBeLessThan(0.08);
  }
});

test("hält jede Baumkrone über einem Stamm und nah am Gelände", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await waitForQa(page);
  const report = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    if (!world) throw new Error("Welt fehlt");
    const read = (rootName: string) => {
      const root = world.scene.getObjectByName(rootName);
      const meshes: { count: number; minY: number; xz: { x: number; y: number; z: number; scale: number }[] }[] = [];
      root?.traverse((node: any) => {
        if (!node.isInstancedMesh || !node.instanceMatrix || !node.geometry || !node.count) return;
        node.geometry.computeBoundingBox();
        const array = node.instanceMatrix.array;
        const xz = [];
        for (let i = 0; i < node.count; i++) {
          const o = i * 16;
          xz.push({
            x: array[o + 12] ?? 0,
            y: array[o + 13] ?? 0,
            z: array[o + 14] ?? 0,
            scale: Math.hypot(array[o] ?? 1, array[o + 1] ?? 0, array[o + 2] ?? 0),
          });
        }
        meshes.push({ count: node.count, minY: node.geometry.boundingBox?.min.y ?? 0, xz });
      });
      return meshes;
    };
    const veg = read("vegetation");
    const crowns = veg.filter((mesh) => mesh.minY > 1.5);
    const trunks = veg.filter((mesh) => mesh.minY < 0.2 && mesh.minY > -0.2);
    let missing = 0;
    let checked = 0;
    let worstGap = 0;
    for (const crown of crowns) {
      for (const item of crown.xz) {
        checked += 1;
        const trunk = trunks.some((mesh) => mesh.xz.some((other) => Math.hypot(other.x - item.x, other.z - item.z) < 0.35));
        if (!trunk) missing += 1;
        const ground = world.terrainSample(item.x, item.z);
        const bottom = item.y + crown.minY * item.scale;
        worstGap = Math.max(worstGap, bottom - ground);
        if (item.y - ground < -0.6 || item.y - ground > 1.2) missing += 1;
      }
    }
    const village = world.scene.getObjectByName("village");
    const coreTrees = (village?.userData.coreTrees ?? []) as { x: number; y: number; z: number; s: number }[];
    const batch = village?.getObjectByName("batch-matte") as
      | { geometry?: { attributes?: { position?: { count: number; getX: (i: number) => number; getY: (i: number) => number; getZ: (i: number) => number }; color?: { getX: (i: number) => number; getY: (i: number) => number; getZ: (i: number) => number } } } }
      | undefined;
    const pos = batch?.geometry?.attributes?.position;
    const col = batch?.geometry?.attributes?.color;
    if (!pos || !col) throw new Error("Dorf-Batch fehlt");
    for (const tree of coreTrees) {
      checked += 1;
      const ground = world.terrainSample(tree.x, tree.z);
      if (Math.abs(tree.y - ground) > 0.35) missing += 1;
      let trunkTop = -Infinity;
      let crownBottom = Infinity;
      let trunkVerts = 0;
      let crownVerts = 0;
      const reach = 1.7 * tree.s;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        if (Math.hypot(x - tree.x, z - tree.z) > reach) continue;
        const r = col.getX(i);
        const g = col.getY(i);
        const b = col.getZ(i);
        if (y < tree.y - 0.15 || y > tree.y + 3.4 * tree.s) continue;
        if (r > g * 1.12 && r > b && y <= tree.y + 1.95 * tree.s) {
          trunkVerts += 1;
          trunkTop = Math.max(trunkTop, y);
        } else if (g > r && g > b && y >= tree.y + 0.95 * tree.s) {
          crownVerts += 1;
          crownBottom = Math.min(crownBottom, y);
        }
      }
      if (trunkVerts < 8 || crownVerts < 12) missing += 1;
      const gap = crownBottom - trunkTop;
      worstGap = Math.max(worstGap, gap);
      if (gap > 0.28) missing += 1;
    }
    return { checked, missing, worstGap, coreTrees: coreTrees.length };
  });
  expect(report.checked).toBeGreaterThan(20);
  expect(report.coreTrees).toBeGreaterThan(4);
  expect(report.missing).toBe(0);
  expect(report.worstGap).toBeGreaterThan(0.4);
  expect(report.worstGap).toBeLessThan(8);
});

test("hält Schotterwege von Gehwegen und Fahrbahnen fern", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await waitForQa(page);
  const hits = await page.evaluate(async () => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const gravel = world?.scene.getObjectByName("roads")?.children?.[0];
    const pos = gravel?.geometry?.attributes?.position;
    if (!world || !pos) throw new Error("Schotter fehlt");
    const data = await fetch("/assets/bechen/bechen-osm-utm.json").then((response) => response.json());
    const walks: { x: number; z: number; half: number }[] = [];
    for (const road of data.roads as { type: string; name?: string; pts: [number, number][]; surface?: string }[]) {
      const asphalt = ["primary", "primary_link", "secondary", "tertiary", "residential", "unclassified", "living_street"].includes(road.type);
      if (!asphalt) continue;
      const namedMain = (road.name ?? "").includes("Kölner") || (road.name ?? "").includes("Kreis");
      const villageWalk =
        road.pts.some((p) => Math.abs(p[0]) < 240 && Math.abs(p[1]) < 240) &&
        (namedMain || road.type === "primary" || road.type === "secondary" || road.type === "tertiary");
      const half = road.type === "primary" || road.type === "primary_link" ? 3.6 : road.type === "secondary" ? 3.2 : road.type === "tertiary" ? 2.8 : 2.55;
      const limit = villageWalk ? half + 1.45 : half + 0.15;
      for (let i = 1; i < road.pts.length; i++) {
        const a = road.pts[i - 1]!;
        const b = road.pts[i]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(len / 2.2));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          walks.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, half: limit });
        }
      }
    }
    const cobbles: { x: number; z: number; half: number }[] = [];
    for (const road of data.roads as { type: string; pts: [number, number][]; surface?: string }[]) {
      const cobble =
        ["paving_stones", "cobblestone"].includes(road.surface ?? "") ||
        (["service", "pedestrian", "platform"].includes(road.type) && road.surface !== "asphalt");
      if (!cobble) continue;
      const half = road.type === "service" ? 1.7 : 0.95;
      for (let i = 1; i < road.pts.length; i++) {
        const a = road.pts[i - 1]!;
        const b = road.pts[i]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(len / 2.2));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          cobbles.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, half });
        }
      }
    }
    let hits = 0;
    const stride = Math.max(1, Math.floor(pos.count / 4000));
    for (let i = 0; i < pos.count; i += stride) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      if (Math.hypot(x - 19.68, z + 13.03) > 90) continue;
      if (Math.hypot(x - 19.68, z + 13.03) < 16.2) hits += 1;
      if (walks.some((sample) => Math.hypot(x - sample.x, z - sample.z) < sample.half)) hits += 1;
      if (cobbles.some((sample) => Math.hypot(x - sample.x, z - sample.z) < sample.half)) hits += 1;
    }
    return hits;
  });
  expect(hits).toBe(0);
});

test("setzt den Esel auf den Sockel und hält seine Maße", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await waitForQa(page);
  const report = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const landmarks = world?.scene.getObjectByName("landmarks");
    const donkey = landmarks?.userData.donkey;
    if (!world || !landmarks || !donkey) throw new Error("Esel fehlt");
    const yaw = donkey.yaw as number;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const hooves = (donkey.hooves as { x: number; y: number; z: number }[]).map((hoof) => {
      const dx = hoof.x - donkey.origin.x;
      const dz = hoof.z - donkey.origin.z;
      const localX = dx * cos - dz * sin;
      const localZ = dx * sin + dz * cos;
      return {
        localX,
        localZ,
        onCap: Math.abs(localX) <= donkey.capLength * 0.5 - 0.08 && Math.abs(localZ) <= donkey.capWidth * 0.5 - 0.08,
        gap: Math.abs(hoof.y - 0.05 * donkey.scale - donkey.capTop),
      };
    });
    const yawCos = Math.cos(yaw);
    const yawSin = Math.sin(yaw);
    let minLX = Infinity;
    let maxLX = -Infinity;
    let minLZ = Infinity;
    let maxLZ = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let verts = 0;
    const hoofHits = [0, 0, 0, 0];
    const hoofOnCap = [true, true, true, true];
    landmarks.traverse((node: any) => {
      if (!node?.isMesh || !node.geometry?.attributes?.position) return;
      const pos = node.geometry.attributes.position;
      node.updateWorldMatrix(true, false);
      const e = node.matrixWorld.elements;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
        const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
        const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (Math.hypot(wx - donkey.origin.x, wz - donkey.origin.z) > 5.4) continue;
        if (wy < donkey.capTop - 0.02) continue;
        const dx = wx - donkey.origin.x;
        const dz = wz - donkey.origin.z;
        const lx = dx * yawCos - dz * yawSin;
        const lz = dx * yawSin + dz * yawCos;
        if (wy >= donkey.capTop + 0.08) {
          verts += 1;
          minLX = Math.min(minLX, lx);
          maxLX = Math.max(maxLX, lx);
          minLZ = Math.min(minLZ, lz);
          maxLZ = Math.max(maxLZ, lz);
          minY = Math.min(minY, wy);
          maxY = Math.max(maxY, wy);
        }
        if (wy >= donkey.capTop - 0.02 && wy <= donkey.capTop + 0.28) {
          hooves.forEach((hoof, index) => {
            if (Math.hypot(lx - hoof.localX, lz - hoof.localZ) >= 0.28) return;
            hoofHits[index] += 1;
            if (Math.abs(lx) > donkey.capLength * 0.5 - 0.04 || Math.abs(lz) > donkey.capWidth * 0.5 - 0.04) {
              hoofOnCap[index] = false;
            }
          });
        }
      }
    });
    return {
      hoofCount: hooves.length,
      hoovesOnCap: hooves.every((hoof) => hoof.onCap && hoof.gap < 0.08),
      hoofMeshHits: hoofHits,
      hoofMeshesOnCap: hoofOnCap.every(Boolean),
      verts,
      length: maxLX - minLX,
      width: maxLZ - minLZ,
      height: maxY - minY,
      snout: maxLX,
      maxLength: donkey.maxLength,
      maxWidth: donkey.maxWidth,
      maxHeight: donkey.maxHeight,
      maxSnout: donkey.maxSnout,
    };
  });
  expect(report.hoofCount).toBe(4);
  expect(report.hoovesOnCap).toBe(true);
  expect(report.hoofMeshHits.every((count) => count > 0)).toBe(true);
  expect(report.hoofMeshesOnCap).toBe(true);
  expect(report.verts).toBeGreaterThan(200);
  expect(report.length).toBeLessThan(report.maxLength);
  expect(report.width).toBeLessThan(report.maxWidth);
  expect(report.snout).toBeLessThan(report.maxSnout);
  expect(report.height).toBeGreaterThan(3.2);
  expect(report.height).toBeLessThan(report.maxHeight);
});

test("legt Hecken entlang der Grenzen und frei von Straßen und Wegen", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await waitForQa(page);
  const report = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const village = world?.scene.getObjectByName("village");
    const hedges = [
      ...(village?.userData.hedges ?? []),
      ...(village?.userData.coreHedges ?? []),
      ...(village?.userData.gardens ?? []),
      ...(village?.userData.drives ?? []),
    ] as {
      x: number;
      z: number;
      yaw: number;
      width: number;
      length: number;
    }[];
    return { count: hedges.length, hedges };
  });
  expect(report.count).toBeGreaterThan(8);
  const crossings = await page.evaluate(async (hedges) => {
    const data = await fetch("/assets/bechen/bechen-osm-utm.json").then((response) => response.json());
    const corridors: { x: number; z: number; half: number }[] = [];
    const add = (road: { type: string; pts: [number, number][] }, half: number) => {
      for (let i = 1; i < road.pts.length; i++) {
        const a = road.pts[i - 1]!;
        const b = road.pts[i]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.ceil(len / 2.4));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          corridors.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, half });
        }
      }
    };
    for (const road of data.roads as { type: string; pts: [number, number][] }[]) {
      if (["primary", "primary_link", "secondary", "tertiary", "residential", "unclassified", "living_street"].includes(road.type)) {
        const half = road.type === "primary" || road.type === "primary_link" ? 3.6 : road.type === "secondary" ? 3.2 : road.type === "tertiary" ? 2.8 : 2.55;
        add(road, half);
        add(road, half + 1.63);
      } else if (["footway", "path", "cycleway", "track", "steps", "bridleway", "pedestrian", "service"].includes(road.type)) {
        add(road, road.type === "cycleway" ? 1.2 : road.type === "track" || road.type === "service" ? 1.4 : 0.95);
      }
    }
    for (let i = 0; i < 72; i++) {
      const ang = (i / 72) * Math.PI * 2;
      corridors.push({ x: 19.68 + Math.cos(ang) * 10.15, z: -13.03 + Math.sin(ang) * 10.15, half: 3.6 });
    }
    let hits = 0;
    for (const hedge of hedges) {
      const cos = Math.cos(hedge.yaw);
      const sin = Math.sin(hedge.yaw);
      const halfW = hedge.width * 0.5;
      const halfL = hedge.length * 0.5;
      let crossed = false;
      for (const lx of [-halfW, 0, halfW]) {
        for (const lz of [-halfL, 0, halfL]) {
          const px = hedge.x + lx * cos + lz * sin;
          const pz = hedge.z - lx * sin + lz * cos;
          if (corridors.some((sample) => Math.hypot(px - sample.x, pz - sample.z) < sample.half + 0.2)) crossed = true;
        }
      }
      if (crossed) hits += 1;
    }
    return hits;
  }, report.hedges);
  expect(crossings).toBe(0);
});

test("legt Zebrastreifen und Leitlinien gerade vor den Start", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await waitForQa(page);
  const report = await page.evaluate(() => {
    const world = (window as Window & { __bechenWorld?: any }).__bechenWorld;
    const village = world?.scene.getObjectByName("village");
    const zebra = village?.userData.zebra;
    if (!village || !zebra) throw new Error("Zebrastreifen fehlt");
    const points: { x: number; z: number }[] = [];
    village.traverse((node: any) => {
      if (node.name !== "zebra" || !node.geometry) return;
      const pos = node.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) points.push({ x: pos.getX(i), z: pos.getZ(i) });
    });
    const forward = { x: -Math.sin(zebra.yaw), z: -Math.cos(zebra.yaw) };
    const right = { x: Math.cos(zebra.yaw), z: -Math.sin(zebra.yaw) };
    const locals = points.map((point) => ({
      along: (point.x - zebra.x) * forward.x + (point.z - zebra.z) * forward.z,
      across: (point.x - zebra.x) * right.x + (point.z - zebra.z) * right.z,
    }));
    const alongMin = Math.min(...locals.map((item) => item.along));
    const alongMax = Math.max(...locals.map((item) => item.along));
    const across = locals.map((item) => item.across).sort((a, b) => a - b);
    return { count: points.length, length: alongMax - alongMin, span: across[across.length - 1]! - across[0]! };
  });
  expect(report.count).toBeGreaterThan(40);
  expect(report.length).toBeGreaterThan(3.4);
  expect(report.length).toBeLessThan(3.8);
  expect(report.span).toBeGreaterThan(4.5);
});

test("lädt das Favicon und startet Audio erst nach Losfahren", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "nur Desktop");
  await page.addInitScript(() => {
    const created: string[] = [];
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor() {
        super();
        created.push("created");
      }
    };
    (window as Window & { __audioCreated?: string[] }).__audioCreated = created;
  });
  const icon = await page.request.get("/favicon.ico");
  expect(icon.status()).toBe(200);
  await page.goto("/");
  await expect(page.locator("body")).toHaveAttribute("data-bike-ready", "1", { timeout: 180_000 });
  const before = await page.evaluate(() => (window as Window & { __audioCreated?: string[] }).__audioCreated?.length ?? 0);
  expect(before).toBe(0);
  await page.getByTestId("start-go").click({ noWaitAfter: true });
  await expect(page.getByTestId("start-screen")).toBeHidden({ timeout: 30_000 });
  const after = await page.evaluate(() => (window as Window & { __audioCreated?: string[] }).__audioCreated?.length ?? 0);
  expect(after).toBeGreaterThan(0);
});
