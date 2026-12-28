import * as THREE from "three";
import type { RoadFeature } from "../game/worldData";
import { hashString } from "./geom";
import { ROUNDABOUT_ISLAND } from "./landmarks";
import { blockedSpot, collectRoadSamples, onCarriageway, roadsidePoint } from "./roadside";

interface Lod2Building {
  center: [number, number];
  topElevationM: number;
}

const dummy = new THREE.Object3D();

function place(mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, yaw = 0, scale = 1): void {
  dummy.position.set(x, y, z);
  dummy.rotation.set(0, yaw, 0);
  dummy.scale.setScalar(scale);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
}

function finish(mesh: THREE.InstancedMesh, root: THREE.Group, cast = true): void {
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  root.add(mesh);
}

function canvasSign(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w = 256, h = 256): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Schild-Canvas fehlt.");
  draw(ctx, w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function addSignBoard(
  root: THREE.Group,
  sample: (x: number, z: number) => number,
  x: number,
  z: number,
  yaw: number,
  map: THREE.Texture,
  width: number,
  height: number,
  poleH = 2.3,
): void {
  const group = new THREE.Group();
  group.position.set(x, sample(x, z), z);
  group.rotation.y = yaw;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.04, poleH, 8),
    new THREE.MeshStandardMaterial({ color: 0x8b9198, metalness: 0.45, roughness: 0.38 }),
  );
  pole.position.y = poleH * 0.5;
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map, roughness: 0.42, side: THREE.DoubleSide }),
  );
  board.position.y = poleH - 0.15;
  group.add(pole, board);
  root.add(group);
}

export function createVillageLife(
  roads: RoadFeature[],
  sample: (x: number, z: number) => number,
  lod2: Lod2Building[] = [],
): THREE.Group {
  const root = new THREE.Group();
  const samples = collectRoadSamples(roads, 280);
  const lamps: { x: number; y: number; z: number; yaw: number }[] = [];
  const hedges: { x: number; y: number; z: number; yaw: number }[] = [];
  const fences: { x: number; y: number; z: number; yaw: number }[] = [];

  const tryPlace = (x: number, z: number): boolean => !blockedSpot(x, z) && !onCarriageway(samples, x, z, 1.15);

  for (let i = 0; i < samples.length; i += 5) {
    const road = samples[i]!;
    const main = road.name.includes("Kölner") || road.type === "primary" || road.type === "secondary";
    if (!main && hashString(`${road.x}:${road.z}:lamp`) < 0.55) continue;
    const side = lamps.length % 2 === 0 ? 1 : -1;
    const spot = roadsidePoint(samples, road.x, road.z, road.yaw, side, road.half + 2.15);
    if (!tryPlace(spot.x, spot.z)) continue;
    if (lamps.some((lamp) => Math.hypot(lamp.x - spot.x, lamp.z - spot.z) < 22)) continue;
    lamps.push({ x: spot.x, y: sample(spot.x, spot.z), z: spot.z, yaw: road.yaw });
    const hedgeSpot = roadsidePoint(samples, road.x, road.z, road.yaw, side, road.half + 4.3);
    if (tryPlace(hedgeSpot.x, hedgeSpot.z) && hashString(`${spot.x}:hedge`) > 0.4) {
      hedges.push({ x: hedgeSpot.x, y: sample(hedgeSpot.x, hedgeSpot.z), z: hedgeSpot.z, yaw: road.yaw });
    }
    const fenceSpot = roadsidePoint(samples, road.x, road.z, road.yaw, -side, road.half + 4.1);
    if (tryPlace(fenceSpot.x, fenceSpot.z) && hashString(`${spot.x}:fence`) > 0.62) {
      fences.push({ x: fenceSpot.x, y: sample(fenceSpot.x, fenceSpot.z), z: fenceSpot.z, yaw: road.yaw });
    }
  }

  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.3;
    const lx = ROUNDABOUT_ISLAND.x + Math.cos(ang) * 14.4;
    const lz = ROUNDABOUT_ISLAND.z + Math.sin(ang) * 14.4;
    if (tryPlace(lx, lz)) lamps.push({ x: lx, y: sample(lx, lz), z: lz, yaw: ang });
  }

  const poleGeo = new THREE.CylinderGeometry(0.045, 0.06, 5.1, 8);
  poleGeo.translate(0, 2.55, 0);
  const metal = new THREE.MeshStandardMaterial({ color: 0xb7c0c6, metalness: 0.72, roughness: 0.28 });
  const poles = new THREE.InstancedMesh(poleGeo, metal, Math.max(1, lamps.length));
  const headGeo = new THREE.BoxGeometry(0.46, 0.1, 0.18);
  headGeo.translate(0.3, 5.05, 0);
  const heads = new THREE.InstancedMesh(
    headGeo,
    new THREE.MeshStandardMaterial({ color: 0xe8eef2, emissive: 0xdde7ee, emissiveIntensity: 0.32, roughness: 0.3 }),
    Math.max(1, lamps.length),
  );
  lamps.forEach((lamp, i) => {
    place(poles, i, lamp.x, lamp.y, lamp.z, lamp.yaw);
    place(heads, i, lamp.x, lamp.y, lamp.z, lamp.yaw);
  });
  poles.count = lamps.length;
  heads.count = lamps.length;
  finish(poles, root);
  finish(heads, root, false);

  const hedgeMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.3, 0.8, 0.42),
    new THREE.MeshStandardMaterial({ color: 0x4a623c, roughness: 0.92 }),
    Math.max(1, hedges.length),
  );
  hedges.forEach((item, i) => place(hedgeMesh, i, item.x, item.y + 0.4, item.z, item.yaw));
  hedgeMesh.count = hedges.length;
  finish(hedgeMesh, root);

  const fenceMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.1, 0.85, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.78 }),
    Math.max(1, fences.length),
  );
  fences.forEach((item, i) => place(fenceMesh, i, item.x, item.y + 0.48, item.z, item.yaw));
  fenceMesh.count = fences.length;
  finish(fenceMesh, root);

  const flowers = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.15, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xd45b6a, roughness: 0.58 }),
    14,
  );
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2;
    const x = ROUNDABOUT_ISLAND.x + Math.cos(ang) * 3.6;
    const z = ROUNDABOUT_ISLAND.z + Math.sin(ang) * 3.6;
    place(flowers, i, x, sample(x, z) + 0.28, z);
  }
  flowers.count = 14;
  finish(flowers, root, false);

  const placeOffRoad = (x: number, z: number, _yaw: number, extra: number) => {
    const near = samples.reduce((best, item) => (Math.hypot(item.x - x, item.z - z) < Math.hypot(best.x - x, best.z - z) ? item : best), samples[0]!);
    const spot = roadsidePoint(samples, near.x, near.z, near.yaw, 1, near.half + extra);
    if (tryPlace(spot.x, spot.z)) return spot;
    for (const side of [-1, 1]) {
      for (const bump of [extra + 0.8, extra + 1.6, extra + 2.4]) {
        const alt = roadsidePoint(samples, near.x, near.z, near.yaw, side, near.half + bump);
        if (tryPlace(alt.x, alt.z)) return alt;
      }
    }
    return tryPlace(spot.x, spot.z) ? spot : null;
  };

  const addStop = (name: string, x: number, z: number) => {
    const spot = placeOffRoad(x, z, 0, 2.4);
    if (!spot) return;
    const g = new THREE.Group();
    g.position.set(spot.x, sample(spot.x, spot.z), spot.z);
    const glass = new THREE.MeshStandardMaterial({ color: 0xb9d4e4, transparent: true, opacity: 0.38, roughness: 0.12 });
    const frame = new THREE.MeshStandardMaterial({ color: 0x4e5962, metalness: 0.4, roughness: 0.4 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.1, 0.06), glass);
    back.position.set(0, 1.15, -0.5);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 1.2), frame);
    roof.position.set(0, 2.25, 0);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.36), new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.7 }));
    bench.position.set(0, 0.46, -0.12);
    g.add(back, roof, bench);
    root.add(g);
    const hSign = canvasSign((ctx) => {
      ctx.fillStyle = "#f5d000";
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = "#1f8a3a";
      ctx.fillRect(18, 18, 220, 220);
      ctx.fillStyle = "#f5d000";
      ctx.font = "bold 150px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("H", 128, 178);
    });
    if (tryPlace(spot.x + 1.7, spot.z)) addSignBoard(root, sample, spot.x + 1.7, spot.z, 0.2, hSign, 0.52, 0.52, 2.45);
    const nameMap = canvasSign((ctx, w) => {
      ctx.fillStyle = "#f4f1e8";
      ctx.fillRect(0, 0, w, 120);
      ctx.fillStyle = "#1a1a1a";
      ctx.font = "bold 28px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(name, w / 2, 72);
    }, 320, 120);
    if (tryPlace(spot.x - 1.6, spot.z)) addSignBoard(root, sample, spot.x - 1.6, spot.z, 0.2, nameMap, 1.15, 0.4, 2.15);
  };
  addStop("Bechen Mitte", 16, 12);
  const churchStopRoad = samples.reduce((best, item) => {
    const dist = Math.hypot(item.x + 86, item.z + 1.7);
    return dist < best.dist ? { item, dist } : best;
  }, { item: samples[0]!, dist: Number.POSITIVE_INFINITY }).item;
  const churchWalk = roadsidePoint(
    samples,
    churchStopRoad.x,
    churchStopRoad.z,
    churchStopRoad.yaw,
    churchStopRoad.z > -1.7 ? 1 : -1,
    churchStopRoad.half + 1.15,
  );
  const churchNorth = { x: churchStopRoad.x, z: churchStopRoad.z + churchStopRoad.half + 1.2 };
  const churchStopSpot = churchNorth.z > churchStopRoad.z ? churchNorth : churchWalk;
  {
    const g = new THREE.Group();
    g.position.set(churchStopSpot.x, sample(churchStopSpot.x, churchStopSpot.z), churchStopSpot.z);
    const glass = new THREE.MeshStandardMaterial({ color: 0xb9d4e4, transparent: true, opacity: 0.38, roughness: 0.12 });
    const frame = new THREE.MeshStandardMaterial({ color: 0x4e5962, metalness: 0.4, roughness: 0.4 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.1, 0.06), glass);
    back.position.set(0, 1.15, -0.5);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 1.2), frame);
    roof.position.set(0, 2.25, 0);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.36), new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.7 }));
    bench.position.set(0, 0.46, -0.12);
    g.add(back, roof, bench);
    root.add(g);
    const hSign = canvasSign((ctx) => {
      ctx.fillStyle = "#f5d000";
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = "#1f8a3a";
      ctx.fillRect(18, 18, 220, 220);
      ctx.fillStyle = "#f5d000";
      ctx.font = "bold 150px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("H", 128, 178);
    });
    addSignBoard(root, sample, churchStopSpot.x + 1.7, churchStopSpot.z, 0.2, hSign, 0.52, 0.52, 2.45);
    const nameMap = canvasSign((ctx, w) => {
      ctx.fillStyle = "#f4f1e8";
      ctx.fillRect(0, 0, w, 120);
      ctx.fillStyle = "#1a1a1a";
      ctx.font = "bold 28px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Bechen Kirche", w / 2, 72);
    }, 320, 120);
    addSignBoard(root, sample, churchStopSpot.x - 1.6, churchStopSpot.z, 0.2, nameMap, 1.15, 0.4, 2.15);
  }

  const roundaboutSign = canvasSign((ctx) => {
    ctx.fillStyle = "#1d4f91";
    ctx.beginPath();
    ctx.arc(128, 128, 118, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f4f1e8";
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(128, 128, 62, 0.4, Math.PI * 1.7);
    ctx.stroke();
  });
  const rb = placeOffRoad(10, 8, 0.2, 2.2);
  if (rb) addSignBoard(root, sample, rb.x, rb.z, 0.3, roundaboutSign, 0.68, 0.68, 2.35);

  const yieldSign = canvasSign((ctx) => {
    ctx.fillStyle = "#f4f1e8";
    ctx.beginPath();
    ctx.moveTo(128, 230);
    ctx.lineTo(18, 28);
    ctx.lineTo(238, 28);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#c0392b";
    ctx.lineWidth = 18;
    ctx.stroke();
  });
  const ys = placeOffRoad(30, -4, 2.2, 2.2);
  if (ys) addSignBoard(root, sample, ys.x, ys.z, 2.3, yieldSign, 0.7, 0.62, 2.25);

  const tempo = (label: string) =>
    canvasSign((ctx) => {
      ctx.fillStyle = "#f4f1e8";
      ctx.beginPath();
      ctx.arc(128, 128, 118, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#c0392b";
      ctx.lineWidth = 18;
      ctx.stroke();
      ctx.fillStyle = "#1a1a1a";
      ctx.font = "bold 92px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label, 128, 158);
    });
  const t50 = placeOffRoad(8, 34, 0.1, 2.2);
  if (t50) addSignBoard(root, sample, t50.x, t50.z, 0.1, tempo("50"), 0.6, 0.6, 2.25);
  const t30 = placeOffRoad(-68, -2, 1.4, 2.2);
  if (t30) addSignBoard(root, sample, t30.x, t30.z, 1.4, tempo("30"), 0.6, 0.6, 2.25);

  const streetName = (label: string) =>
    canvasSign((ctx, w, h) => {
      ctx.fillStyle = "#f7f7f4";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#222";
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = "#1a1a1a";
      ctx.font = "bold 34px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label, w / 2, h / 2 + 12);
    }, 420, 110);
  const sn1 = placeOffRoad(14, 20, 0.2, 2.3);
  if (sn1) addSignBoard(root, sample, sn1.x, sn1.z, 0.2, streetName("Kölner Straße"), 1.45, 0.36, 2.35);
  const sn2 = placeOffRoad(-72, -6, 1.2, 2.3);
  if (sn2) addSignBoard(root, sample, sn2.x, sn2.z, 1.2, streetName("Kirchenstraße"), 1.4, 0.36, 2.35);

  const zebraRoad = samples
    .filter((item) => item.name.includes("Kölner") || item.type === "primary")
    .reduce((best, item) => {
      const dist = Math.hypot(item.x - 8.2, item.z - 16.4);
      return dist < best.dist ? { item, dist } : best;
    }, { item: samples[0]!, dist: Number.POSITIVE_INFINITY }).item;
  const zebraYaw = zebraRoad.yaw;
  const zebraFwd = { x: -Math.sin(zebraYaw), z: -Math.cos(zebraYaw) };
  for (let i = 0; i < 8; i++) {
    const holder = new THREE.Group();
    const along = (i - 3.5) * 0.5;
    const zx = zebraRoad.x + zebraFwd.x * along;
    const zz = zebraRoad.z + zebraFwd.z * along;
    holder.position.set(zx, sample(zx, zz) + 0.232, zz);
    holder.rotation.y = zebraYaw;
    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(zebraRoad.half * 1.78, 0.34),
      new THREE.MeshStandardMaterial({
        color: 0xf7f4ec,
        roughness: 0.5,
        polygonOffset: true,
        polygonOffsetFactor: -8,
        polygonOffsetUnits: -8,
      }),
    );
    stripe.rotation.x = -Math.PI / 2;
    stripe.receiveShadow = true;
    holder.add(stripe);
    root.add(holder);
  }

  const extras: { x: number; z: number; kind: "post" | "bin" | "box" }[] = [
    { x: 11, z: 22, kind: "post" },
    { x: 18, z: 11, kind: "bin" },
    { x: -80, z: 1, kind: "bin" },
    { x: 26, z: 6, kind: "box" },
  ];
  for (const item of extras) {
    const spot = placeOffRoad(item.x, item.z, 0, 2.3);
    if (!spot) continue;
    const y = sample(spot.x, spot.z);
    if (item.kind === "post") {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.66, 0.3), new THREE.MeshStandardMaterial({ color: 0xc4a03a, roughness: 0.52 }));
      box.position.set(spot.x, y + 0.82, spot.z);
      root.add(box);
    } else if (item.kind === "bin") {
      const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.66, 10), new THREE.MeshStandardMaterial({ color: 0x3d4a42, roughness: 0.6 }));
      bin.position.set(spot.x, y + 0.38, spot.z);
      root.add(bin);
    } else {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.86, 0.3), new THREE.MeshStandardMaterial({ color: 0x8d9398, metalness: 0.25, roughness: 0.5 }));
      cab.position.set(spot.x, y + 0.48, spot.z);
      root.add(cab);
    }
  }

  const shops = [
    { x: 12.6, z: 19.4, title: "Bäckerei", color: 0xc45c3e, yaw: 1.15 },
    { x: -14.8, z: -2.4, title: "Imbiss", color: 0xb4532a, yaw: 0.35 },
    { x: 28.6, z: 6.8, title: "Gasthof", color: 0x3e5c45, yaw: -0.8 },
    { x: 8.6, z: 34.2, title: "Dorfladen", color: 0x3d5f8a, yaw: 1.2 },
  ];
  for (const shop of shops) {
    const near = samples.reduce((best, item) => (Math.hypot(item.x - shop.x, item.z - shop.z) < Math.hypot(best.x - shop.x, best.z - shop.z) ? item : best), samples[0]!);
    let spot: { x: number; z: number } | null = null;
    for (const side of [1, -1]) {
      const candidate = roadsidePoint(samples, near.x, near.z, near.yaw, side, near.half + 2.55);
      if (!onCarriageway(samples, candidate.x, candidate.z, 0.4) && !blockedSpot(candidate.x, candidate.z)) {
        spot = candidate;
        break;
      }
    }
    if (!spot) continue;
    const g = new THREE.Group();
    g.position.set(spot.x, sample(spot.x, spot.z), spot.z);
    g.rotation.y = Math.atan2(near.x - spot.x, near.z - spot.z);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.0, 0.08), new THREE.MeshStandardMaterial({ color: 0x4a3424, roughness: 0.6 }));
    door.position.set(-0.65, 1.02, 0);
    const window = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.2, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x1c2830, roughness: 0.2, metalness: 0.18 }),
    );
    window.position.set(0.65, 1.3, 0);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 0.85), new THREE.MeshStandardMaterial({ color: shop.color, roughness: 0.55 }));
    awning.position.set(0, 2.2, 0.35);
    const sign = canvasSign((ctx, w) => {
      ctx.fillStyle = "#f4efe4";
      ctx.fillRect(0, 0, w, 100);
      ctx.fillStyle = "#2a2118";
      ctx.font = "bold 40px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(shop.title, w / 2, 64);
    }, 320, 100);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.4), new THREE.MeshStandardMaterial({ map: sign, roughness: 0.45 }));
    board.position.set(0, 2.5, 0.05);
    g.add(door, window, awning, board);
    root.add(g);
  }

  const benches = [
    { x: 12.8, z: 22.4 },
    { x: 1.6, z: 18.8 },
    { x: 24.2, z: 2.4 },
  ];
  for (const benchSpot of benches) {
    const near = samples.reduce((best, item) => (Math.hypot(item.x - benchSpot.x, item.z - benchSpot.z) < Math.hypot(best.x - benchSpot.x, best.z - benchSpot.z) ? item : best), samples[0]!);
    const spot = roadsidePoint(samples, near.x, near.z, near.yaw, 1, near.half + 2.35);
    if (onCarriageway(samples, spot.x, spot.z, 0.3)) continue;
    const bench = new THREE.Group();
    bench.position.set(spot.x, sample(spot.x, spot.z), spot.z);
    bench.rotation.y = near.yaw;
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.76 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 0.4), wood);
    seat.position.y = 0.44;
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.36, 0.06), wood);
    back.position.set(0, 0.68, -0.18);
    bench.add(seat, back);
    root.add(bench);
  }

  const facadeHosts = lod2.filter((building) => Math.hypot(building.center[0] - 8, building.center[1] + 4) < 48);
  for (const building of facadeHosts) {
    const [bx, bz] = building.center;
    const near = samples.reduce((best, item) => (Math.hypot(item.x - bx, item.z - bz) < Math.hypot(best.x - bx, best.z - bz) ? item : best), samples[0]!);
    const walk = roadsidePoint(samples, near.x, near.z, near.yaw, Math.sign((bx - near.x) * Math.cos(near.yaw) + (bz - near.z) * -Math.sin(near.yaw)) || 1, near.half + 1.85);
    const towardX = bx - walk.x;
    const towardZ = bz - walk.z;
    const towardLen = Math.hypot(towardX, towardZ) || 1;
    const fx = walk.x + (towardX / towardLen) * 1.15;
    const fz = walk.z + (towardZ / towardLen) * 1.15;
    if (onCarriageway(samples, fx, fz, 0.15)) continue;
    const faceYaw = Math.atan2(near.x - fx, near.z - fz);
    const baseY = sample(fx, fz);
    for (let row = 0; row < 2; row++) {
      for (let col = -1; col <= 1; col++) {
        const win = new THREE.Mesh(
          new THREE.BoxGeometry(0.86, 1.05, 0.08),
          new THREE.MeshStandardMaterial({ color: 0x24343e, roughness: 0.16, metalness: 0.28, emissive: 0x1a2830, emissiveIntensity: 0.12 }),
        );
        const side = col * 1.25;
        win.position.set(fx + Math.cos(faceYaw) * side, baseY + 1.7 + row * 1.85, fz - Math.sin(faceYaw) * side);
        win.rotation.y = faceYaw;
        root.add(win);
        const frame = new THREE.Mesh(
          new THREE.BoxGeometry(0.98, 1.18, 0.05),
          new THREE.MeshStandardMaterial({ color: 0xe4dccf, roughness: 0.62 }),
        );
        frame.position.copy(win.position);
        frame.position.x -= Math.sin(faceYaw) * 0.03;
        frame.position.z -= Math.cos(faceYaw) * 0.03;
        frame.rotation.y = faceYaw;
        root.add(frame);
      }
    }
  }

  const chimneys: { x: number; y: number; z: number }[] = [];
  for (const building of lod2) {
    const [x, z] = building.center;
    if (Math.hypot(x, z) > 300) continue;
    if (hashString(`${x}:${z}:chim`) < 0.64) continue;
    chimneys.push({ x: x + 1.0, y: building.topElevationM - 240 - 0.15, z: z - 0.5 });
  }
  if (chimneys.length > 0) {
    const chimneyMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.4, 1.1, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x8a4a3a, roughness: 0.8 }),
      chimneys.length,
    );
    chimneys.forEach((item, i) => place(chimneyMesh, i, item.x, item.y, item.z));
    chimneyMesh.count = chimneys.length;
    finish(chimneyMesh, root);
  }

  return root;
}
