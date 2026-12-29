import * as THREE from "three";
import type { RoadFeature } from "../game/worldData";
import { hashString } from "./geom";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mergeMeshesByMaterial } from "./merge";
import { CHURCH_STREET, ROUNDABOUT_ISLAND, ROUNDABOUT_OUTER_R } from "./landmarks";
import {
  blockedSpot,
  collectClearanceSamples,
  collectRoadSamples,
  hedgeCrossesCorridor,
  onCarriageway,
  placeOnSidewalk,
  roadsidePoint,
} from "./roadside";
import { ASPHALT_MAIN_LIFT } from "./roads";
import { ZEBRA_BAR_LENGTH_M, ZEBRA_BAR_WIDTH_M, ZEBRA_CROSSING, zebraBars } from "./zebra";
import {
  benchOffsetFromRoad,
  benchYawAlongRoad,
  binSidewalkOffset,
  SIDEWALK_INNER_M,
  SIDEWALK_WIDTH_M,
  createLitterBin,
  instanceLitterBins,
  litterBinGeometry,
  createParkBench,
  nearBenchSpot,
  registerBenchSpot,
  roadHasParkingFurniture,
} from "./bench";
import { STREET_SIGN_BOTTOM_M, streetSignPoleHeight } from "./signs";

export const MAILBOX_POST_H = 1.02;
export const MAILBOX_BOX_Y = 1.18;
export const MAILBOX_BOX_H = 0.4;

interface Lod2Building {
  center: [number, number];
  topElevationM: number;
}

const dummy = new THREE.Object3D();

function gardenCanopyGeometry(radius: number, height: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const clusters: Array<[number, number, number, number]> = [
    [0, height * 1.02, 0, radius * 0.7],
    [radius * 0.4, height * 0.92, radius * 0.26, radius * 0.46],
    [-radius * 0.38, height * 0.94, -radius * 0.24, radius * 0.44],
    [radius * 0.16, height * 1.2, -radius * 0.3, radius * 0.38],
    [-radius * 0.14, height * 0.86, radius * 0.32, radius * 0.36],
  ];
  const stemH = height * 0.94;
  const stem = new THREE.CylinderGeometry(Math.max(0.055, radius * 0.16), Math.max(0.075, radius * 0.2), stemH, 7);
  stem.translate(0, stemH * 0.5, 0);
  parts.push(stem);
  for (const yaw of [0.4, 2.2, 4.1]) {
    const branch = new THREE.CylinderGeometry(0.03, 0.05, radius * 0.72, 5);
    branch.translate(0, radius * 0.36, 0);
    branch.rotateZ(0.72);
    branch.rotateY(yaw);
    branch.translate(0, height * 0.62, 0);
    parts.push(branch);
  }
  for (const [x, y, z, r] of clusters) {
    const blob = new THREE.IcosahedronGeometry(r, 1);
    const pos = blob.attributes.position;
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const wobble = 1 + 0.12 * Math.sin(px * 3.1 + pz * 2.4) + 0.06 * Math.cos(py * 2.7);
        pos.setXYZ(i, px * wobble, py * wobble * 0.9, pz * wobble);
      }
      pos.needsUpdate = true;
    }
    blob.translate(x, y, z);
    parts.push(blob);
  }
  const ready = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(ready, false);
  for (const part of parts) part.dispose();
  for (const part of ready) {
    if (!parts.includes(part)) part.dispose();
  }
  if (!merged) throw new Error("Gartenkrone fehlt.");
  merged.computeVertexNormals();
  return merged;
}

function place(mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, yaw = 0, scale = 1): void {
  dummy.position.set(x, y, z);
  dummy.rotation.set(0, yaw, 0);
  dummy.scale.setScalar(scale);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
}

function finish(mesh: THREE.InstancedMesh, root: THREE.Group, cast = false): void {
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

const signPoleMat = new THREE.MeshStandardMaterial({ color: 0x8b9198, metalness: 0.45, roughness: 0.38 });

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
  bottomM = poleH - height,
): void {
  const group = new THREE.Group();
  group.position.set(x, sample(x, z), z);
  group.rotation.y = yaw;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.048, poleH, 8), signPoleMat);
  pole.position.y = poleH * 0.5;
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map, roughness: 0.42, side: THREE.DoubleSide }),
  );
  board.position.y = bottomM + height * 0.5;
  board.position.z = 0.055;
  board.name = "sign-board";
  group.add(pole, board);
  group.name = "street-sign";
  root.add(group);
}

function faceRoadYaw(samples: ReturnType<typeof collectRoadSamples>, x: number, z: number): number {
  const near = samples.reduce(
    (best, item) => (Math.hypot(item.x - x, item.z - z) < Math.hypot(best.x - x, best.z - z) ? item : best),
    samples[0]!,
  );
  return Math.atan2(near.x - x, near.z - z);
}

export function createVillageLife(
  roads: RoadFeature[],
  sample: (x: number, z: number) => number,
  lod2: Lod2Building[] = [],
  surface: (x: number, z: number) => number = sample,
): THREE.Group {
  const root = new THREE.Group();
  const samples = collectRoadSamples(roads, 280);
  const corridors = collectClearanceSamples(roads, 280);
  const hedgeFits = (x: number, z: number, yaw: number, width: number, length: number) =>
    !hedgeCrossesCorridor(corridors, x, z, yaw, width, length);
  const benchFeet: { x: number; y: number; z: number }[] = [];
  const streetSigns: { x: number; y: number; z: number }[] = [];
  const lamps: { x: number; y: number; z: number; yaw: number }[] = [];
  const hedges: { x: number; y: number; z: number; yaw: number }[] = [];
  const fences: { x: number; y: number; z: number; yaw: number }[] = [];

  const tryPlace = (x: number, z: number): boolean => !blockedSpot(x, z) && !onCarriageway(samples, x, z, 1.15);
  const posts: { x: number; z: number }[] = [];
  const farFromPosts = (x: number, z: number, gap = 5.2) => posts.every((post) => Math.hypot(post.x - x, post.z - z) >= gap);
  const rememberPost = (x: number, z: number) => {
    posts.push({ x, z });
  };
  const nearChurch = (x: number, z: number) =>
    CHURCH_STREET.some(([px, pz]) => Math.hypot(x - px, z - pz) < 14) || Math.hypot(x + 110, z + 2) < 64;
  const nearRoundabout = (x: number, z: number) => Math.hypot(x - ROUNDABOUT_ISLAND.x, z - ROUNDABOUT_ISLAND.z) < ROUNDABOUT_OUTER_R + 3.2;

  for (let i = 0; i < samples.length; i += 5) {
    const road = samples[i]!;
    const main = road.name.includes("Kölner") || road.type === "primary" || road.type === "secondary";
    if (!main && hashString(`${road.x}:${road.z}:lamp`) < 0.55) continue;
    const side = lamps.length % 2 === 0 ? 1 : -1;
    const spot = roadsidePoint(samples, road.x, road.z, road.yaw, side, road.half + 1.58);
    if (!tryPlace(spot.x, spot.z) || !farFromPosts(spot.x, spot.z, 8)) continue;
    if (nearChurch(spot.x, spot.z)) continue;
    if (lamps.some((lamp) => Math.hypot(lamp.x - spot.x, lamp.z - spot.z) < 22)) continue;
    lamps.push({ x: spot.x, y: sample(spot.x, spot.z), z: spot.z, yaw: road.yaw });
    rememberPost(spot.x, spot.z);
    const hedgeSpot = roadsidePoint(samples, road.x, road.z, road.yaw, side, road.half + 6.55);
    if (tryPlace(hedgeSpot.x, hedgeSpot.z) && hashString(`${spot.x}:hedge`) > 0.4 && hedgeFits(hedgeSpot.x, hedgeSpot.z, road.yaw, 0.46, 2.4)) {
      hedges.push({ x: hedgeSpot.x, y: sample(hedgeSpot.x, hedgeSpot.z), z: hedgeSpot.z, yaw: road.yaw });
    }
    const fenceSpot = roadsidePoint(samples, road.x, road.z, road.yaw, -side, road.half + 6.45);
    if (tryPlace(fenceSpot.x, fenceSpot.z) && hashString(`${spot.x}:fence`) > 0.62 && hedgeFits(fenceSpot.x, fenceSpot.z, road.yaw, 0.08, 2.2)) {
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
  finish(poles, root, false);
  finish(heads, root, false);

  const placeOffRoad = (x: number, z: number, _yaw: number, _extra: number) => {
    const near = samples.reduce((best, item) => (Math.hypot(item.x - x, item.z - z) < Math.hypot(best.x - x, best.z - z) ? item : best), samples[0]!);
    const edge = 1.58;
    const spot = roadsidePoint(samples, near.x, near.z, near.yaw, 1, near.half + edge);
    if (tryPlace(spot.x, spot.z)) return spot;
    for (const side of [-1, 1]) {
      for (const bump of [edge + 0.12, edge + 0.28, 4.78]) {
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
    g.position.set(spot.x, surface(spot.x, spot.z), spot.z);
    const nearStop = samples.reduce(
      (best, item) => (Math.hypot(item.x - spot.x, item.z - spot.z) < Math.hypot(best.x - spot.x, best.z - spot.z) ? item : best),
      samples[0]!,
    );
    g.rotation.y = nearStop.yaw;
    const glass = new THREE.MeshStandardMaterial({ color: 0xb9d4e4, transparent: true, opacity: 0.38, roughness: 0.12 });
    const frame = new THREE.MeshStandardMaterial({ color: 0x4e5962, metalness: 0.4, roughness: 0.4 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.1, 0.06), glass);
    back.position.set(0, 1.15, -0.5);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 1.2), frame);
    roof.position.set(0, 2.25, 0);
    const bench = createParkBench();
    bench.position.set(0, 0, -0.12);
    bench.rotation.y = Math.PI / 2;
    g.add(back, roof, bench);
    mergeMeshesByMaterial(g);
    root.add(g);
    benchFeet.push({ x: spot.x, y: g.position.y, z: spot.z });
    registerBenchSpot(spot.x, spot.z);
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
    if (tryPlace(spot.x + 1.7, spot.z)) addSignBoard(root, surface, spot.x + 1.7, spot.z, 0.2, hSign, 0.52, 0.52, 2.45);
    const nameMap = canvasSign((ctx, w) => {
      ctx.fillStyle = "#f4f1e8";
      ctx.fillRect(0, 0, w, 120);
      ctx.fillStyle = "#1a1a1a";
      ctx.font = "bold 28px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(name, w / 2, 72);
    }, 320, 120);
    if (tryPlace(spot.x - 1.6, spot.z)) {
      addSignBoard(
        root,
        surface,
        spot.x - 1.6,
        spot.z,
        faceRoadYaw(samples, spot.x - 1.6, spot.z),
        nameMap,
        1.15,
        0.4,
        streetSignPoleHeight(0.4),
        STREET_SIGN_BOTTOM_M,
      );
    }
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
    g.position.set(churchStopSpot.x, surface(churchStopSpot.x, churchStopSpot.z), churchStopSpot.z);
    g.rotation.y = churchStopRoad.yaw;
    const glass = new THREE.MeshStandardMaterial({ color: 0xb9d4e4, transparent: true, opacity: 0.38, roughness: 0.12 });
    const frame = new THREE.MeshStandardMaterial({ color: 0x4e5962, metalness: 0.4, roughness: 0.4 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.1, 0.06), glass);
    back.position.set(0, 1.15, -0.5);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 1.2), frame);
    roof.position.set(0, 2.25, 0);
    const bench = createParkBench();
    bench.position.set(0, 0, -0.12);
    bench.rotation.y = Math.PI / 2;
    g.add(back, roof, bench);
    mergeMeshesByMaterial(g);
    root.add(g);
    benchFeet.push({ x: churchStopSpot.x, y: g.position.y, z: churchStopSpot.z });
    registerBenchSpot(churchStopSpot.x, churchStopSpot.z);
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
    addSignBoard(root, surface, churchStopSpot.x + 1.7, churchStopSpot.z, 0.2, hSign, 0.52, 0.52, 2.45);
    const nameMap = canvasSign((ctx, w) => {
      ctx.fillStyle = "#f4f1e8";
      ctx.fillRect(0, 0, w, 120);
      ctx.fillStyle = "#1a1a1a";
      ctx.font = "bold 28px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Bechen Kirche", w / 2, 72);
    }, 320, 120);
    addSignBoard(
      root,
      surface,
      churchStopSpot.x - 1.6,
      churchStopSpot.z,
      faceRoadYaw(samples, churchStopSpot.x - 1.6, churchStopSpot.z),
      nameMap,
      1.15,
      0.4,
      streetSignPoleHeight(0.4),
      STREET_SIGN_BOTTOM_M,
    );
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
  if (rb) addSignBoard(root, surface, rb.x, rb.z, 0.3, roundaboutSign, 0.68, 0.68, 2.35);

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
  if (ys) addSignBoard(root, surface, ys.x, ys.z, 2.3, yieldSign, 0.7, 0.62, 2.25);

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
  if (t50) addSignBoard(root, surface, t50.x, t50.z, 0.1, tempo("50"), 0.6, 0.6, 2.25);
  const t30 = placeOffRoad(-68, -2, 1.4, 2.2);
  if (t30) addSignBoard(root, surface, t30.x, t30.z, 1.4, tempo("30"), 0.6, 0.6, 2.25);

  const streetName = (label: string) =>
    canvasSign((ctx, w, h) => {
      ctx.fillStyle = "#f7f7f4";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#222";
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = "#1a1a1a";
      ctx.font = "bold 56px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label, w / 2, h / 2 + 18);
    }, 512, 128);

  const zebraRoad = samples
    .filter((item) => item.name.includes("Kölner") || item.type === "primary")
    .reduce((best, item) => {
      const dist = Math.hypot(item.x - ZEBRA_CROSSING.x, item.z - ZEBRA_CROSSING.z);
      return dist < best.dist ? { item, dist } : best;
    }, { item: samples[0]!, dist: Number.POSITIVE_INFINITY }).item;
  const zebraYaw = zebraRoad.yaw;
  const zebraRight = { x: Math.cos(zebraYaw), z: -Math.sin(zebraYaw) };
  const zebraMat = new THREE.MeshStandardMaterial({
    color: 0xf7f4ec,
    roughness: 0.62,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -8,
    polygonOffsetUnits: -8,
  });
  const bars = zebraBars(zebraRoad.x, zebraRoad.z, zebraYaw, zebraRoad.half);
  const zebraGeos: THREE.BufferGeometry[] = [];
  for (const bar of bars) {
    const geo = new THREE.PlaneGeometry(ZEBRA_BAR_WIDTH_M, ZEBRA_BAR_LENGTH_M, 1, 8);
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(bar.yaw);
    geo.translate(bar.x, 0, bar.z);
    const pos = geo.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, sample(pos.getX(i), pos.getZ(i)) + ASPHALT_MAIN_LIFT + 0.018);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    zebraGeos.push(geo);
  }
  const zebraMerged = mergeGeometries(zebraGeos, false);
  for (const geo of zebraGeos) geo.dispose();
  if (!zebraMerged) throw new Error("Zebrastreifen-Geometrie fehlt.");
  const zebraMesh = new THREE.Mesh(zebraMerged, zebraMat);
  zebraMesh.name = "zebra";
  zebraMesh.userData.keepBatch = true;
  zebraMesh.renderOrder = 2;
  zebraMesh.receiveShadow = true;
  root.add(zebraMesh);
  root.userData.zebra = { x: zebraRoad.x, z: zebraRoad.z, yaw: zebraYaw };
  const zebraSign = canvasSign((ctx) => {
    ctx.fillStyle = "#1d4f91";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#f4f1e8";
    ctx.fillRect(48, 36, 160, 184);
    ctx.fillStyle = "#1a1a1a";
    for (let i = 0; i < 5; i++) ctx.fillRect(78, 58 + i * 30, 100, 14);
  });
  const zebraLeft = {
    x: zebraRoad.x + zebraRight.x * (zebraRoad.half + 1.58),
    z: zebraRoad.z + zebraRight.z * (zebraRoad.half + 1.58),
  };
  const zebraRightSpot = {
    x: zebraRoad.x - zebraRight.x * (zebraRoad.half + 1.58),
    z: zebraRoad.z - zebraRight.z * (zebraRoad.half + 1.58),
  };
  if (farFromPosts(zebraLeft.x, zebraLeft.z, 4.5)) {
    addSignBoard(root, surface, zebraLeft.x, zebraLeft.z, zebraYaw, zebraSign, 0.62, 0.62, 2.4);
    rememberPost(zebraLeft.x, zebraLeft.z);
  }
  if (farFromPosts(zebraRightSpot.x, zebraRightSpot.z, 4.5)) {
    addSignBoard(root, surface, zebraRightSpot.x, zebraRightSpot.z, zebraYaw + Math.PI, zebraSign, 0.62, 0.62, 2.4);
    rememberPost(zebraRightSpot.x, zebraRightSpot.z);
  }

  const extras: { x: number; z: number; kind: "post" | "bin" | "box" }[] = [
    { x: 11, z: 22, kind: "post" },
    { x: 18, z: 11, kind: "bin" },
    { x: 26, z: 6, kind: "box" },
  ];
  for (const item of extras) {
    if (item.kind === "bin") {
      const near = samples.reduce(
        (best, road) => (Math.hypot(road.x - item.x, road.z - item.z) < Math.hypot(best.x - item.x, best.z - item.z) ? road : best),
        samples[0]!,
      );
      const walk = placeOnSidewalk(
        samples,
        near.x,
        near.z,
        near.yaw,
        1,
        0,
        binSidewalkOffset(near.half),
        SIDEWALK_INNER_M + 0.12,
        SIDEWALK_INNER_M + SIDEWALK_WIDTH_M - 0.08,
      );
      if (!walk) continue;
      const bin = createLitterBin();
      bin.position.set(walk.x, surface(walk.x, walk.z), walk.z);
      bin.rotation.y = near.yaw + Math.PI * 0.5;
      root.add(bin);
      rememberPost(walk.x, walk.z);
      continue;
    }
    const spot = placeOffRoad(item.x, item.z, 0, 2.3);
    if (!spot) continue;
    const y = sample(spot.x, spot.z);
    if (item.kind === "box") {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.86, 0.3), new THREE.MeshStandardMaterial({ color: 0x8d9398, metalness: 0.25, roughness: 0.5 }));
      cab.position.set(spot.x, y + 0.48, spot.z);
      root.add(cab);
    }
  }

  const shops = [
    { x: 3.6, z: 27.2, title: "Kiosk & Lotto", color: 0xc46a28, wall: 0xd5c4a6, w: 3.9, h: 2.95, side: 1 },
    { x: 2.2, z: 11.4, title: "Bäckerei", color: 0x8b2e2e, wall: 0xe8d3b0, w: 4.7, h: 3.35, side: 1 },
    { x: 12.4, z: 22.0, title: "Café", color: 0x2f5a3a, wall: 0xdcc8a4, w: 4.3, h: 3.15, side: -1 },
    { x: 15.0, z: 9.0, title: "Apotheke", color: 0x1f4f8a, wall: 0xe6e0d4, w: 4.5, h: 3.25, side: -1 },
    { x: 18.6, z: 6.2, title: "Gasthaus", color: 0x6a3030, wall: 0xcbb79a, w: 5.1, h: 3.55, side: 1 },
    { x: -10.4, z: 4.8, title: "Bäckerei", color: 0x3e5c45, wall: 0xe4d2b4, w: 4.4, h: 3.15, side: -1 },
    { x: 28.2, z: -3.4, title: "Gasthaus", color: 0x2c4a6a, wall: 0xd8c4aa, w: 4.8, h: 3.4, side: -1 },
  ];
  const shopRoofMat = new THREE.MeshStandardMaterial({ color: 0x6a3a30, roughness: 0.7 });
  const shopDoorMat = new THREE.MeshStandardMaterial({ color: 0x4a3424, roughness: 0.6 });
  const shopWindowMat = new THREE.MeshStandardMaterial({
    color: 0x1c2830,
    roughness: 0.18,
    metalness: 0.22,
    emissive: 0x243038,
    emissiveIntensity: 0.18,
  });
  const shopTableMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.7 });
  const shopChairMat = new THREE.MeshStandardMaterial({ color: 0x3d342c, roughness: 0.68 });
  const shopPotMat = new THREE.MeshStandardMaterial({ color: 0x8a4a32, roughness: 0.7 });
  const shopBloomMat = new THREE.MeshStandardMaterial({ color: 0xd45b6a, roughness: 0.55 });
  const placedShops: { x: number; z: number; title: string }[] = [];
  const shopBodies: { x: number; y: number; z: number; yaw: number; w: number; h: number; color: number }[] = [];
  const shopAwnings: { x: number; y: number; z: number; yaw: number; w: number; color: number }[] = [];
  for (const shop of shops) {
    const near = samples.reduce((best, item) => (Math.hypot(item.x - shop.x, item.z - shop.z) < Math.hypot(best.x - shop.x, best.z - shop.z) ? item : best), samples[0]!);
    let spot: { x: number; z: number } | null = null;
    for (const side of [shop.side, -shop.side]) {
      const candidate = roadsidePoint(samples, near.x, near.z, near.yaw, side, near.half + 7.45);
      if (
        !onCarriageway(samples, candidate.x, candidate.z, 1.7) &&
        !blockedSpot(candidate.x, candidate.z) &&
        placedShops.every((other) => Math.hypot(other.x - candidate.x, other.z - candidate.z) > 13) &&
        placedShops.every((other) => other.title !== shop.title || Math.hypot(other.x - candidate.x, other.z - candidate.z) > 36)
      ) {
        spot = candidate;
        break;
      }
    }
    if (!spot) continue;
    placedShops.push({ x: spot.x, z: spot.z, title: shop.title });
    const g = new THREE.Group();
    g.position.set(spot.x, sample(spot.x, spot.z), spot.z);
    g.rotation.y = Math.atan2(near.x - spot.x, near.z - spot.z);
    const yaw = g.rotation.y;
    const bodyLocal = new THREE.Vector3(0, shop.h * 0.5, -1.55).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    shopBodies.push({
      x: spot.x + bodyLocal.x,
      y: sample(spot.x, spot.z) + bodyLocal.y,
      z: spot.z + bodyLocal.z,
      yaw,
      w: shop.w,
      h: shop.h,
      color: shop.wall,
    });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(shop.w + 0.3, 0.18, 3.6), shopRoofMat);
    roof.castShadow = false;
    roof.position.set(0, shop.h + 0.08, -1.55);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.92, 2.05, 0.08), shopDoorMat);
    door.position.set(-1.15, 1.05, 0.12);
    const window = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.35, 0.06), shopWindowMat);
    window.position.set(0.85, 1.42, 0.12);
    const awningLocal = new THREE.Vector3(0, Math.min(2.35, shop.h - 0.7), 0.55).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    shopAwnings.push({
      x: spot.x + awningLocal.x,
      y: sample(spot.x, spot.z) + awningLocal.y,
      z: spot.z + awningLocal.z,
      yaw,
      w: shop.w * 0.82,
      color: shop.color,
    });
    const sign = canvasSign((ctx, w) => {
      ctx.fillStyle = "#f4efe4";
      ctx.fillRect(0, 0, w, 100);
      ctx.fillStyle = "#2a2118";
      ctx.font = "bold 46px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(shop.title, w / 2, 68);
    }, 420, 110);
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(3.15, 0.72),
      new THREE.MeshStandardMaterial({ map: sign, roughness: 0.45, side: THREE.DoubleSide }),
    );
    board.position.set(0, Math.min(2.82, shop.h - 0.22), 0.18);
    const table = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 10), shopTableMat);
    table.position.set(1.55, 0.72, 0.85);
    const tableLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.7, 8), shopTableMat);
    tableLeg.position.set(1.55, 0.35, 0.85);
    const makeChair = (x: number) => {
      const chair = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.36), shopChairMat);
      seat.position.set(0, 0.42, 0);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.05), shopChairMat);
      back.position.set(0, 0.62, -0.16);
      for (const [lx, lz] of [
        [-0.14, -0.14],
        [0.14, -0.14],
        [-0.14, 0.14],
        [0.14, 0.14],
      ] as const) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.4, 0.04), shopChairMat);
        leg.position.set(lx, 0.2, lz);
        chair.add(leg);
      }
      chair.add(seat, back);
      chair.position.set(x, 0, 0.42);
      return chair;
    };
    const chair = makeChair(1.95);
    const chair2 = makeChair(1.15);
    table.position.set(1.55, 0.72, 0.42);
    tableLeg.position.set(1.55, 0.35, 0.42);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.3, 8), shopPotMat);
    pot.position.set(-1.85, 0.16, 0.7);
    const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), shopBloomMat);
    bloom.position.set(-1.85, 0.4, 0.7);
    g.add(roof, door, window, board, table, tableLeg, chair, chair2, pot, bloom);
    mergeMeshesByMaterial(g);
    root.add(g);
  }
  if (shopBodies.length > 0) {
    const bodyMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 3.3),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
      shopBodies.length,
    );
    const awningMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.1, 1.05),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.52 }),
      shopAwnings.length,
    );
    const tint = new THREE.Color();
    shopBodies.forEach((item, i) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.yaw, 0);
      dummy.scale.set(item.w, item.h, 1);
      dummy.updateMatrix();
      bodyMesh.setMatrixAt(i, dummy.matrix);
      bodyMesh.setColorAt(i, tint.setHex(item.color));
    });
    shopAwnings.forEach((item, i) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.yaw, 0);
      dummy.scale.set(item.w, 1, 1);
      dummy.updateMatrix();
      awningMesh.setMatrixAt(i, dummy.matrix);
      awningMesh.setColorAt(i, tint.setHex(item.color));
    });
    bodyMesh.count = shopBodies.length;
    awningMesh.count = shopAwnings.length;
    finish(bodyMesh, root, true);
    finish(awningMesh, root, false);
    if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
    if (awningMesh.instanceColor) awningMesh.instanceColor.needsUpdate = true;
  }

  const clearOfShops = (x: number, z: number) => placedShops.every((shop) => Math.hypot(shop.x - x, shop.z - z) > 9.4);
  const placeStreetName = (label: string, x: number, z: number, width: number, preferSide?: number) => {
    const near = samples.reduce(
      (best, item) => (Math.hypot(item.x - x, item.z - z) < Math.hypot(best.x - x, best.z - z) ? item : best),
      samples[0]!,
    );
    const forwardX = -Math.sin(near.yaw);
    const forwardZ = -Math.cos(near.yaw);
    const sides = preferSide ? [preferSide, -preferSide] : [1, -1];
    for (const along of [0, 3.4, -3.4, 6.8, -6.8, 10.2, -10.2, 13.6, -13.6, 17, -17]) {
      for (const side of sides) {
        const ax = near.x + forwardX * along;
        const az = near.z + forwardZ * along;
        const spot = roadsidePoint(samples, ax, az, near.yaw, side, near.half + 1.22);
        if (!tryPlace(spot.x, spot.z) || !clearOfShops(spot.x, spot.z) || !farFromPosts(spot.x, spot.z, 3.2)) continue;
        if (Math.hypot(spot.x - 5, spot.z - 24) < 3.2) continue;
        addSignBoard(
          root,
          surface,
          spot.x,
          spot.z,
          faceRoadYaw(samples, spot.x, spot.z),
          streetName(label),
          width,
          0.42,
          streetSignPoleHeight(0.42),
          STREET_SIGN_BOTTOM_M,
        );
        rememberPost(spot.x, spot.z);
        return spot;
      }
    }
    return null;
  };
  placeStreetName("Kirchenstraße", -72, -6, 1.62);
  for (let i = hedges.length - 1; i >= 0; i--) {
    if (!clearOfShops(hedges[i]!.x, hedges[i]!.z)) hedges.splice(i, 1);
  }
  for (let i = fences.length - 1; i >= 0; i--) {
    if (!clearOfShops(fences[i]!.x, fences[i]!.z)) fences.splice(i, 1);
  }
  const hedgeMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.46, 0.85, 2.4),
    new THREE.MeshStandardMaterial({ color: 0x4a623c, roughness: 0.92 }),
    Math.max(1, hedges.length),
  );
  hedges.forEach((item, i) => place(hedgeMesh, i, item.x, item.y + 0.4, item.z, item.yaw));
  hedgeMesh.count = hedges.length;
  finish(hedgeMesh, root);

  const fenceMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.08, 0.85, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.78 }),
    Math.max(1, fences.length),
  );
  fences.forEach((item, i) => place(fenceMesh, i, item.x, item.y + 0.48, item.z, item.yaw));
  fenceMesh.count = fences.length;
  finish(fenceMesh, root);

  const benches = [
    { x: 12.8, z: 22.4 },
    { x: 1.6, z: 18.8 },
    { x: 24.2, z: 2.4 },
  ];
  for (const benchSpot of benches) {
    const near = samples.reduce((best, item) => (Math.hypot(item.x - benchSpot.x, item.z - benchSpot.z) < Math.hypot(best.x - benchSpot.x, best.z - benchSpot.z) ? item : best), samples[0]!);
    const spot = roadsidePoint(
      samples,
      near.x,
      near.z,
      near.yaw,
      1,
      benchOffsetFromRoad(near.half, roadHasParkingFurniture(near.type, near.name)),
    );
    if (Math.hypot(spot.x - 5, spot.z - 24) < 8) continue;
    if (onCarriageway(samples, spot.x, spot.z, 0.3) || !farFromPosts(spot.x, spot.z, 4.2)) continue;
    rememberPost(spot.x, spot.z);
    const bench = createParkBench();
    bench.position.set(spot.x, surface(spot.x, spot.z), spot.z);
    bench.rotation.y = benchYawAlongRoad(near.yaw);
    root.add(bench);
    benchFeet.push({ x: spot.x, y: bench.position.y, z: spot.z });
    registerBenchSpot(spot.x, spot.z);
    const walkBin = placeOnSidewalk(
      samples,
      near.x,
      near.z,
      near.yaw,
      1,
      1.35,
      binSidewalkOffset(near.half),
      SIDEWALK_INNER_M + 0.12,
      SIDEWALK_INNER_M + SIDEWALK_WIDTH_M - 0.08,
    );
    if (!walkBin) continue;
    const bin = createLitterBin();
    const binX = walkBin.x;
    const binZ = walkBin.z;
    bin.position.set(binX, surface(binX, binZ), binZ);
    bin.rotation.y = near.yaw + Math.PI * 0.5;
    root.add(bin);
    rememberPost(binX, binZ);
  }
  const heading = (18 * Math.PI) / 180;
  const forwardX = Math.sin(heading);
  const forwardZ = -Math.cos(heading);
  const leftX = -Math.cos(heading);
  const leftZ = -Math.sin(heading);
  const startRoad = samples
    .filter((item) => item.name.includes("Kölner") || item.type === "primary")
    .map((item) => {
      const along = (item.x - 5) * forwardX + (item.z - 24) * forwardZ;
      return { item, along, dist: Math.hypot(item.x - 5, item.z - 24) };
    })
    .filter((entry) => entry.along > 4.5 && entry.along < 14)
    .sort((a, b) => a.dist - b.dist)[0]?.item
    ?? samples.reduce(
      (best, item) => (Math.hypot(item.x - 5, item.z - 24) < Math.hypot(best.x - 5, best.z - 24) ? item : best),
      samples[0]!,
    );
  const startHasParking = roadHasParkingFurniture(startRoad.type, startRoad.name);
  const sideMinus = roadsidePoint(
    samples,
    startRoad.x,
    startRoad.z,
    startRoad.yaw,
    -1,
    benchOffsetFromRoad(startRoad.half, startHasParking),
  );
  const sidePlus = roadsidePoint(
    samples,
    startRoad.x,
    startRoad.z,
    startRoad.yaw,
    1,
    benchOffsetFromRoad(startRoad.half, startHasParking),
  );
  const minusScore = (sideMinus.x - 5) * leftX + (sideMinus.z - 24) * leftZ;
  const plusScore = (sidePlus.x - 5) * leftX + (sidePlus.z - 24) * leftZ;
  const startSide = plusScore > minusScore ? 1 : -1;
  const startSpot = startSide === 1 ? sidePlus : sideMinus;
  if (!onCarriageway(samples, startSpot.x, startSpot.z, 0.3)) {
    const bench = createParkBench();
    bench.position.set(startSpot.x, surface(startSpot.x, startSpot.z), startSpot.z);
    bench.rotation.y = benchYawAlongRoad(startRoad.yaw);
    root.add(bench);
    benchFeet.push({ x: startSpot.x, y: bench.position.y, z: startSpot.z });
    registerBenchSpot(startSpot.x, startSpot.z);
    rememberPost(startSpot.x, startSpot.z);
    const startWalk = placeOnSidewalk(
      samples,
      startRoad.x,
      startRoad.z,
      startRoad.yaw,
      startSide,
      1.35,
      binSidewalkOffset(startRoad.half),
      SIDEWALK_INNER_M + 0.12,
      SIDEWALK_INNER_M + SIDEWALK_WIDTH_M - 0.08,
    );
    if (!startWalk) {
      root.userData.bench = {
        x: startSpot.x,
        z: startSpot.z,
        yaw: startRoad.yaw,
        side: startSide,
        roadX: startRoad.x,
        roadZ: startRoad.z,
      };
    } else {
      const bin = createLitterBin();
      const startBinX = startWalk.x;
      const startBinZ = startWalk.z;
      bin.position.set(startBinX, surface(startBinX, startBinZ), startBinZ);
      bin.rotation.y = startRoad.yaw + Math.PI * 0.5;
      root.add(bin);
      rememberPost(startBinX, startBinZ);
      root.userData.bench = {
        x: startSpot.x,
        z: startSpot.z,
        yaw: startRoad.yaw,
        side: startSide,
        roadX: startRoad.x,
        roadZ: startRoad.z,
      };
    }
  }
  const signSpot = roadsidePoint(samples, startRoad.x, startRoad.z, startRoad.yaw, startSide, startRoad.half + 1.22);
  const signAlong = roadsidePoint(
    samples,
    startRoad.x + -Math.sin(startRoad.yaw) * 3.6,
    startRoad.z + -Math.cos(startRoad.yaw) * 3.6,
    startRoad.yaw,
    startSide,
    startRoad.half + 1.22,
  );
  const sn1 = tryPlace(signAlong.x, signAlong.z) ? signAlong : tryPlace(signSpot.x, signSpot.z) ? signSpot : null;
  if (sn1) {
    addSignBoard(
      root,
      surface,
      sn1.x,
      sn1.z,
      faceRoadYaw(samples, sn1.x, sn1.z),
      streetName("Kölner Straße"),
      1.7,
      0.42,
      streetSignPoleHeight(0.42),
      STREET_SIGN_BOTTOM_M,
    );
    rememberPost(sn1.x, sn1.z);
  }
  if (sn1) root.userData.streetSign = { x: sn1.x, z: sn1.z };
  const extraStreets = [
    { name: "Odenthaler Straße", x: -40, z: 8, width: 1.85 },
    { name: "Altenberger Straße", x: -90, z: -18, width: 1.95 },
    { name: "Dorfstraße", x: 48, z: -36, width: 1.45 },
    { name: "Alte Schulstraße", x: -20, z: 42, width: 1.8 },
  ];
  for (const street of extraStreets) {
    placeStreetName(street.name, street.x, street.z, street.width);
  }

  const facadeHosts = lod2.filter((building) => Math.hypot(building.center[0] - 8, building.center[1] + 4) < 48);
  const windows: { x: number; y: number; z: number; yaw: number }[] = [];
  const frames: { x: number; y: number; z: number; yaw: number }[] = [];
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
        const side = col * 1.25;
        const x = fx + Math.cos(faceYaw) * side;
        const y = baseY + 1.7 + row * 1.85;
        const z = fz - Math.sin(faceYaw) * side;
        windows.push({ x, y, z, yaw: faceYaw });
        frames.push({
          x: x - Math.sin(faceYaw) * 0.03,
          y,
          z: z - Math.cos(faceYaw) * 0.03,
          yaw: faceYaw,
        });
      }
    }
  }
  if (windows.length > 0) {
    const winMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.86, 1.05, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x24343e, roughness: 0.16, metalness: 0.28, emissive: 0x1a2830, emissiveIntensity: 0.12 }),
      windows.length,
    );
    windows.forEach((item, i) => place(winMesh, i, item.x, item.y, item.z, item.yaw));
    winMesh.count = windows.length;
    finish(winMesh, root);
    const frameMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.98, 1.18, 0.05),
      new THREE.MeshStandardMaterial({ color: 0xe4dccf, roughness: 0.62 }),
      frames.length,
    );
    frames.forEach((item, i) => place(frameMesh, i, item.x, item.y, item.z, item.yaw));
    frameMesh.count = frames.length;
    finish(frameMesh, root);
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

  densifyOrtskern(root, samples, corridors, sample, tryPlace, nearChurch, nearRoundabout, placedShops, posts, surface);
  root.userData.hedgeCorridors = corridors.length;
  addManholes(root, samples, sample);
  dressFacades(root, lod2, samples, sample);
  atlasSignBoards(root);
  combineBoxInstances(root);
  const litterBins: { x: number; y: number; z: number; yaw: number }[] = [];
  root.traverse((node) => {
    if (node.name === "litter-bin") {
      litterBins.push({ x: node.position.x, y: node.position.y, z: node.position.z, yaw: node.rotation.y });
    }
    if (node.name === "litter-bins" && node instanceof THREE.InstancedMesh) {
      const matrix = new THREE.Matrix4();
      const position = new THREE.Vector3();
      const quaternion = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      for (let i = 0; i < node.count; i++) {
        node.getMatrixAt(i, matrix);
        matrix.decompose(position, quaternion, scale);
        const euler = new THREE.Euler().setFromQuaternion(quaternion);
        litterBins.push({ x: position.x, y: position.y, z: position.z, yaw: euler.y });
      }
    }
  });
  root.traverse((node) => {
    if (node.name === "street-sign") {
      streetSigns.push({ x: node.position.x, y: node.position.y, z: node.position.z });
    }
  });
  mergeMeshesByMaterial(root);
  instanceLitterBins(root);
  root.userData.posts = posts;
  root.userData.litterBins = litterBins;
  root.userData.benches = benchFeet;
  root.userData.streetSigns = streetSigns;
  root.userData.hedges = hedges.map((item) => ({
    x: item.x,
    z: item.z,
    yaw: item.yaw,
    width: 0.46,
    length: 2.4,
  }));

  return root;
}

function combineBoxInstances(root: THREE.Group): void {
  const boxes: THREE.InstancedMesh[] = [];
  root.traverse((node) => {
    if (node instanceof THREE.InstancedMesh && node.geometry.type === "BoxGeometry" && !Array.isArray(node.material)) {
      boxes.push(node);
    }
  });
  if (boxes.length < 2) return;
  const buckets = new Map<string, THREE.InstancedMesh[]>();
  for (const mesh of boxes) {
    const material = mesh.material as THREE.MeshStandardMaterial;
    const key = `${material.color.getHex()}:${material.roughness}:${material.metalness}:${material.map?.uuid ?? ""}:${material.emissive?.getHex() ?? 0}`;
    const list = buckets.get(key) ?? [];
    list.push(mesh);
    buckets.set(key, list);
  }
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const size = new THREE.Vector3();
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    let total = 0;
    for (const mesh of list) total += mesh.count;
    const material = list[0]!.material as THREE.Material;
    const combined = new THREE.InstancedMesh(unit, material, total);
    const tint = new THREE.Color();
    let slot = 0;
    for (const mesh of list) {
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox;
      size.set(
        (box?.max.x ?? 0.5) - (box?.min.x ?? -0.5),
        (box?.max.y ?? 0.5) - (box?.min.y ?? -0.5),
        (box?.max.z ?? 0.5) - (box?.min.z ?? -0.5),
      );
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        matrix.decompose(position, quaternion, scale);
        dummy.position.copy(position);
        dummy.quaternion.copy(quaternion);
        dummy.scale.set(scale.x * size.x, scale.y * size.y, scale.z * size.z);
        dummy.updateMatrix();
        combined.setMatrixAt(slot, dummy.matrix);
        if (mesh.instanceColor) {
          mesh.getColorAt(i, tint);
          combined.setColorAt(slot, tint);
        }
        slot += 1;
      }
      mesh.parent?.remove(mesh);
    }
    combined.count = slot;
    combined.instanceMatrix.needsUpdate = true;
    if (combined.instanceColor) combined.instanceColor.needsUpdate = true;
    combined.castShadow = false;
    combined.receiveShadow = true;
    combined.computeBoundingSphere();
    root.add(combined);
  }
}

function atlasSignBoards(root: THREE.Group): void {
  const boards: THREE.Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh) return;
    if (Array.isArray(node.material) || !node.material.map) return;
    const signLike = node.geometry.type === "PlaneGeometry" || node.name === "sign-board";
    if (!signLike) return;
    boards.push(node);
  });
  if (boards.length < 2) return;
  const cols = Math.ceil(Math.sqrt(boards.length));
  const rows = Math.ceil(boards.length / cols);
  const cellW = 512;
  const cellH = 256;
  const canvas = document.createElement("canvas");
  canvas.width = cols * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const geos: THREE.BufferGeometry[] = [];
  boards.forEach((board, i) => {
    const material = board.material as THREE.MeshStandardMaterial;
    const image = material.map?.image as (CanvasImageSource & { width?: number; height?: number }) | undefined;
    const col = i % cols;
    const row = Math.floor(i / cols);
    if (image) {
      const srcW = image.width || cellW;
      const srcH = image.height || cellH;
      const scale = Math.min(cellW / srcW, cellH / srcH);
      const dw = srcW * scale;
      const dh = srcH * scale;
      const dx = col * cellW + (cellW - dw) * 0.5;
      const dy = row * cellH + (cellH - dh) * 0.5;
      ctx.drawImage(image, dx, dy, dw, dh);
    }
    const geo = board.geometry.clone();
    const uv = geo.getAttribute("uv");
    if (uv) {
      const srcW = image?.width || cellW;
      const srcH = image?.height || cellH;
      const scale = Math.min(cellW / srcW, cellH / srcH);
      const dw = srcW * scale;
      const dh = srcH * scale;
      const u0 = (col * cellW + (cellW - dw) * 0.5) / canvas.width;
      const v0 = 1 - (row * cellH + (cellH - dh) * 0.5 + dh) / canvas.height;
      const u1 = dw / canvas.width;
      const v1 = dh / canvas.height;
      for (let v = 0; v < uv.count; v++) {
        uv.setXY(v, u0 + uv.getX(v) * u1, v0 + uv.getY(v) * v1);
      }
    }
    geo.applyMatrix4(board.matrixWorld);
    geos.push(geo);
    board.parent?.remove(board);
  });
  const merged = mergeGeometries(geos, false);
  for (const geo of geos) geo.dispose();
  if (!merged) return;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    merged,
    new THREE.MeshStandardMaterial({ map, roughness: 0.45, side: THREE.DoubleSide }),
  );
  root.add(mesh);
}

function densifyOrtskern(
  root: THREE.Group,
  samples: ReturnType<typeof collectRoadSamples>,
  corridors: ReturnType<typeof collectRoadSamples>,
  sample: (x: number, z: number) => number,
  tryPlace: (x: number, z: number) => boolean,
  nearChurch: (x: number, z: number) => boolean,
  nearRoundabout: (x: number, z: number) => boolean,
  shops: { x: number; z: number }[],
  posts: { x: number; z: number }[],
  surface: (x: number, z: number) => number,
): void {
  const hedges: { x: number; y: number; z: number; yaw: number; s: number }[] = [];
  const walls: { x: number; y: number; z: number; yaw: number }[] = [];
  const fences: { x: number; y: number; z: number; yaw: number }[] = [];
  const shrubs: { x: number; y: number; z: number; s: number }[] = [];
  const trees: { x: number; y: number; z: number; s: number }[] = [];
  const drives: { x: number; y: number; z: number; yaw: number }[] = [];
  const gardens: { x: number; y: number; z: number; yaw: number }[] = [];
  const bins: { x: number; y: number; z: number; yaw: number }[] = [];
  const boxes: { x: number; y: number; z: number; yaw: number }[] = [];
  const racks: { x: number; y: number; z: number; yaw: number }[] = [];

  const coreRoad = (road: (typeof samples)[number]) => {
    if (Math.hypot(road.x - 4, road.z - 8) > 95 && Math.hypot(road.x + 110, road.z + 4) > 42) return false;
    return (
      road.name.includes("Kölner") ||
      road.name.includes("Odenthaler") ||
      road.name.includes("Altenberger") ||
      road.name.includes("Schul") ||
      road.name.includes("Antonius") ||
      road.type === "primary" ||
      road.type === "secondary" ||
      road.type === "residential"
    );
  };

  const gardenOk = (x: number, z: number) =>
    tryPlace(x, z) &&
    !onCarriageway(samples, x, z, 1.72) &&
    !nearRoundabout(x, z) &&
    shops.every((shop) => Math.hypot(shop.x - x, shop.z - z) > 5.2);

  for (let i = 0; i < samples.length; i += 1) {
    const road = samples[i]!;
    if (!coreRoad(road)) continue;
    for (const side of [1, -1]) {
      const garden = roadsidePoint(samples, road.x, road.z, road.yaw, side, road.half + 6.9);
      if (gardenOk(garden.x, garden.z) && !hedgeCrossesCorridor(corridors, garden.x, garden.z, road.yaw, 3.6, 4.8)) {
        gardens.push({ x: garden.x, y: sample(garden.x, garden.z), z: garden.z, yaw: road.yaw });
      }
      const hedge = roadsidePoint(samples, road.x, road.z, road.yaw, side, road.half + 6.55);
      const hedgeScale = 0.95 + hashString(`${hedge.x}:h`) * 0.18;
      if (gardenOk(hedge.x, hedge.z) && !hedgeCrossesCorridor(corridors, hedge.x, hedge.z, road.yaw, 0.55 * hedgeScale, 2.7 * hedgeScale)) {
        hedges.push({ x: hedge.x, y: sample(hedge.x, hedge.z), z: hedge.z, yaw: road.yaw, s: hedgeScale });
      }
      const wall = roadsidePoint(samples, road.x, road.z, road.yaw, side, road.half + 6.35);
      if (hashString(`${road.x}:${side}:wall`) > 0.38 && gardenOk(wall.x, wall.z) && !hedgeCrossesCorridor(corridors, wall.x, wall.z, road.yaw, 0.28, 4.4)) {
        walls.push({ x: wall.x, y: sample(wall.x, wall.z), z: wall.z, yaw: road.yaw });
      } else if (hashString(`${road.x}:${side}:fence`) > 0.42 && gardenOk(wall.x, wall.z) && !hedgeCrossesCorridor(corridors, wall.x, wall.z, road.yaw, 0.08, 4.2)) {
        fences.push({ x: wall.x, y: sample(wall.x, wall.z), z: wall.z, yaw: road.yaw });
      }
      const shrub = roadsidePoint(samples, road.x, road.z, road.yaw, side, road.half + 6.35);
      const shrubScale = 0.78 + hashString(`${shrub.z}:s`) * 0.55;
      if (gardenOk(shrub.x, shrub.z) && hashString(`${shrub.x}:bush`) > 0.18 && !hedgeCrossesCorridor(corridors, shrub.x, shrub.z, road.yaw, 1.15 * shrubScale, 1.15 * shrubScale)) {
        shrubs.push({ x: shrub.x, y: sample(shrub.x, shrub.z), z: shrub.z, s: shrubScale });
      }
      const backShrub = roadsidePoint(samples, road.x, road.z, road.yaw, side, road.half + 7.6);
      const backScale = 0.9 + hashString(`${backShrub.z}:b`) * 0.5;
      if (gardenOk(backShrub.x, backShrub.z) && hashString(`${backShrub.x}:back`) > 0.34 && !hedgeCrossesCorridor(corridors, backShrub.x, backShrub.z, road.yaw, 1.15 * backScale, 1.15 * backScale)) {
        shrubs.push({ x: backShrub.x, y: sample(backShrub.x, backShrub.z), z: backShrub.z, s: backScale });
      }
      const tree = roadsidePoint(samples, road.x, road.z, road.yaw, side, road.half + 6.95);
      if (gardenOk(tree.x, tree.z) && hashString(`${tree.x}:tree`) > 0.58 && !hedgeCrossesCorridor(corridors, tree.x, tree.z, road.yaw, 1.6, 1.6)) {
        trees.push({ x: tree.x, y: sample(tree.x, tree.z), z: tree.z, s: 0.9 + hashString(`${tree.z}:t`) * 0.45 });
      }
      const farTree = roadsidePoint(samples, road.x, road.z, road.yaw, side, road.half + 8.1);
      if (gardenOk(farTree.x, farTree.z) && hashString(`${farTree.x}:far`) > 0.7 && !hedgeCrossesCorridor(corridors, farTree.x, farTree.z, road.yaw, 1.8, 1.8)) {
        trees.push({ x: farTree.x, y: sample(farTree.x, farTree.z), z: farTree.z, s: 1.05 + hashString(`${farTree.z}:f`) * 0.4 });
      }
      if (hashString(`${road.x}:${road.z}:${side}:drive`) > 0.7) {
        const drive = roadsidePoint(samples, road.x, road.z, road.yaw, side, road.half + 4.95);
        if (gardenOk(drive.x, drive.z) && !nearBenchSpot(drive.x, drive.z, 3.2) && !hedgeCrossesCorridor(corridors, drive.x, drive.z, road.yaw, 3.2, 2.6)) {
          drives.push({ x: drive.x, y: sample(drive.x, drive.z), z: drive.z, yaw: road.yaw });
        }
      }
      const prop = roadsidePoint(samples, road.x, road.z, road.yaw, side, binSidewalkOffset(road.half));
      if (nearChurch(prop.x, prop.z) || nearChurch(road.x, road.z)) continue;
      if (gardenOk(prop.x, prop.z) && hashString(`${prop.x}:bin`) > 0.9 && !nearBenchSpot(prop.x, prop.z, 2.4)) {
        bins.push({ x: prop.x, y: surface(prop.x, prop.z), z: prop.z, yaw: road.yaw });
        posts.push({ x: prop.x, z: prop.z });
      }
      if (gardenOk(prop.x, prop.z) && hashString(`${prop.z}:box`) > 0.94 && !nearBenchSpot(prop.x, prop.z, 2.4)) {
        boxes.push({ x: prop.x, y: sample(prop.x, prop.z), z: prop.z, yaw: road.yaw });
      }
      if (gardenOk(prop.x + 0.6, prop.z) && hashString(`${prop.x}:rack`) > 0.95) {
        racks.push({ x: prop.x, y: sample(prop.x, prop.z), z: prop.z, yaw: road.yaw });
      }
    }
  }

  const gardenMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(3.6, 0.06, 4.8),
    new THREE.MeshStandardMaterial({ color: 0x4a5a32, roughness: 0.96 }),
    Math.max(1, gardens.length),
  );
  gardens.forEach((item, i) => place(gardenMesh, i, item.x, item.y + 0.03, item.z, item.yaw));
  gardenMesh.count = gardens.length;
  finish(gardenMesh, root, false);

  const hedgeMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.55, 1.15, 2.7),
    new THREE.MeshStandardMaterial({ color: 0x3d6230, roughness: 0.92 }),
    Math.max(1, hedges.length),
  );
  hedges.forEach((item, i) => place(hedgeMesh, i, item.x, item.y + 0.48, item.z, item.yaw, item.s));
  hedgeMesh.count = hedges.length;
  finish(hedgeMesh, root);
  root.userData.coreHedges = hedges.map((item) => ({
    x: item.x,
    z: item.z,
    yaw: item.yaw,
    width: 0.55 * item.s,
    length: 2.7 * item.s,
  }));
  root.userData.gardens = gardens.map((item) => ({
    x: item.x,
    z: item.z,
    yaw: item.yaw,
    width: 3.6,
    length: 4.8,
  }));
  root.userData.drives = drives.map((item) => ({
    x: item.x,
    z: item.z,
    yaw: item.yaw,
    width: 3.2,
    length: 2.6,
  }));

  const wallMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.28, 0.42, 4.4),
    new THREE.MeshStandardMaterial({ color: 0x8a8174, roughness: 0.86 }),
    Math.max(1, walls.length),
  );
  walls.forEach((item, i) => place(wallMesh, i, item.x, item.y + 0.22, item.z, item.yaw));
  wallMesh.count = walls.length;
  finish(wallMesh, root);

  const fenceMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.08, 0.9, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x7a5430, roughness: 0.78 }),
    Math.max(1, fences.length),
  );
  fences.forEach((item, i) => place(fenceMesh, i, item.x, item.y + 0.5, item.z, item.yaw));
  fenceMesh.count = fences.length;
  finish(fenceMesh, root);

  const shrubMesh = new THREE.InstancedMesh(
    gardenCanopyGeometry(0.42, 0.55),
    new THREE.MeshStandardMaterial({ color: 0x3f7a34, roughness: 0.9 }),
    Math.max(1, shrubs.length),
  );
  shrubs.forEach((item, i) => place(shrubMesh, i, item.x, item.y, item.z, hashString(`${item.x}:yaw`) * Math.PI, item.s));
  shrubMesh.count = shrubs.length;
  finish(shrubMesh, root);

  const trunkMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.16, 0.22, 1.7, 8),
    new THREE.MeshStandardMaterial({ color: 0x5a3c28, roughness: 0.86 }),
    Math.max(1, trees.length),
  );
  const crownMesh = new THREE.InstancedMesh(
    gardenCanopyGeometry(0.78, 1.55),
    new THREE.MeshStandardMaterial({ color: 0x3a7a32, roughness: 0.86 }),
    Math.max(1, trees.length),
  );
  const crownTints = [0x3a7a32, 0x2f6a2c, 0x4a8a38, 0x356830];
  const crownColor = new THREE.Color();
  crownMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, trees.length) * 3), 3);
  trees.forEach((item, i) => {
    place(trunkMesh, i, item.x, item.y + 0.85, item.z, 0, item.s);
    place(crownMesh, i, item.x, item.y, item.z, hashString(`${item.z}:crown`) * Math.PI * 2, item.s);
    crownMesh.setColorAt(i, crownColor.setHex(crownTints[Math.floor(hashString(`${item.x}:tint`) * 4)]!));
  });
  trunkMesh.count = trees.length;
  crownMesh.count = trees.length;
  if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
  finish(trunkMesh, root);
  finish(crownMesh, root);
  root.userData.coreTrees = trees.map((item) => ({ x: item.x, y: item.y, z: item.z, s: item.s }));

  const driveMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(3.2, 0.05, 2.6),
    new THREE.MeshStandardMaterial({ color: 0x8d8680, roughness: 0.9 }),
    Math.max(1, drives.length),
  );
  drives.forEach((item, i) => place(driveMesh, i, item.x, item.y + 0.04, item.z, item.yaw));
  driveMesh.count = drives.length;
  finish(driveMesh, root, false);

  const binMesh = new THREE.InstancedMesh(
    litterBinGeometry(),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.18, vertexColors: true }),
    Math.max(1, bins.length),
  );
  bins.forEach((item, i) => place(binMesh, i, item.x, item.y, item.z, item.yaw + Math.PI * 0.5));
  binMesh.count = bins.length;
  binMesh.userData.keepBatch = true;
  binMesh.name = "litter-bins";
  finish(binMesh, root);

  const boxPostMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.028, 0.034, MAILBOX_POST_H, 8),
    new THREE.MeshStandardMaterial({ color: 0x4d555c, metalness: 0.35, roughness: 0.42 }),
    Math.max(1, boxes.length),
  );
  const boxMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.32, MAILBOX_BOX_H, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xc4a03a, roughness: 0.5 }),
    Math.max(1, boxes.length),
  );
  boxes.forEach((item, i) => {
    place(boxPostMesh, i, item.x, item.y + MAILBOX_POST_H * 0.5, item.z, item.yaw);
    place(boxMesh, i, item.x, item.y + MAILBOX_BOX_Y, item.z, item.yaw);
  });
  boxPostMesh.count = boxes.length;
  boxMesh.count = boxes.length;
  finish(boxPostMesh, root);
  finish(boxMesh, root);

  const rackMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.1, 0.55, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x8b9198, metalness: 0.45, roughness: 0.38 }),
    Math.max(1, racks.length),
  );
  racks.forEach((item, i) => place(rackMesh, i, item.x, item.y + 0.3, item.z, item.yaw));
  rackMesh.count = racks.length;
  finish(rackMesh, root);
}

function addManholes(
  root: THREE.Group,
  samples: ReturnType<typeof collectRoadSamples>,
  sample: (x: number, z: number) => number,
): void {
  const spots: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < samples.length; i += 7) {
    const road = samples[i]!;
    if (Math.hypot(road.x, road.z) > 140) continue;
    if (Math.hypot(road.x - ROUNDABOUT_ISLAND.x, road.z - ROUNDABOUT_ISLAND.z) < ROUNDABOUT_OUTER_R + 1.5) continue;
    const right = { x: Math.cos(road.yaw), z: -Math.sin(road.yaw) };
    const side = i % 2 === 0 ? 1 : -1;
    const x = road.x + right.x * side * (road.half - 0.55);
    const z = road.z + right.z * side * (road.half - 0.55);
    spots.push({ x, y: sample(x, z) + 0.225, z });
  }
  const mesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.32, 0.32, 0.03, 12),
    new THREE.MeshStandardMaterial({ color: 0x3a3a3c, roughness: 0.55, metalness: 0.35 }),
    Math.max(1, spots.length),
  );
  spots.forEach((item, i) => place(mesh, i, item.x, item.y, item.z));
  mesh.count = spots.length;
  finish(mesh, root, false);
}

function dressFacades(
  root: THREE.Group,
  lod2: Lod2Building[],
  samples: ReturnType<typeof collectRoadSamples>,
  sample: (x: number, z: number) => number,
): void {
  const doors: { x: number; y: number; z: number; yaw: number }[] = [];
  const shutters: { x: number; y: number; z: number; yaw: number }[] = [];
  const beams: { x: number; y: number; z: number; yaw: number }[] = [];
  const dormers: { x: number; y: number; z: number; yaw: number }[] = [];
  for (const building of lod2) {
    const [bx, bz] = building.center;
    if (Math.hypot(bx - 6, bz - 4) > 92 && Math.hypot(bx + 120, bz + 6) > 48) continue;
    const near = samples.reduce((best, item) => (Math.hypot(item.x - bx, item.z - bz) < Math.hypot(best.x - bx, best.z - bz) ? item : best), samples[0]!);
    const side = Math.sign((bx - near.x) * Math.cos(near.yaw) + (bz - near.z) * -Math.sin(near.yaw)) || 1;
    const walk = roadsidePoint(samples, near.x, near.z, near.yaw, side, near.half + 2.05);
    const towardX = bx - walk.x;
    const towardZ = bz - walk.z;
    const len = Math.hypot(towardX, towardZ) || 1;
    const fx = walk.x + (towardX / len) * 0.85;
    const fz = walk.z + (towardZ / len) * 0.85;
    if (onCarriageway(samples, fx, fz, 0.2)) continue;
    const yaw = Math.atan2(near.x - fx, near.z - fz);
    const y = sample(fx, fz);
    doors.push({ x: fx, y, z: fz, yaw });
    shutters.push({ x: fx + Math.cos(yaw) * 1.15, y: y + 1.85, z: fz - Math.sin(yaw) * 1.15, yaw });
    if (hashString(`${bx}:fach`) > 0.45) beams.push({ x: fx, y: y + 2.6, z: fz, yaw });
    if (hashString(`${bz}:dorm`) > 0.55) dormers.push({ x: bx, y: building.topElevationM - 241.4, z: bz, yaw });
  }

  const doorMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.9, 2.05, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.62 }),
    Math.max(1, doors.length),
  );
  doors.forEach((item, i) => place(doorMesh, i, item.x, item.y + 1.05, item.z, item.yaw));
  doorMesh.count = doors.length;
  finish(doorMesh, root);

  const shutterMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.28, 1.15, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x3d5a3a, roughness: 0.7 }),
    Math.max(1, shutters.length),
  );
  shutters.forEach((item, i) => place(shutterMesh, i, item.x, item.y, item.z, item.yaw));
  shutterMesh.count = shutters.length;
  finish(shutterMesh, root);

  const beamMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.4, 0.1, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.74 }),
    Math.max(1, beams.length),
  );
  beams.forEach((item, i) => place(beamMesh, i, item.x, item.y, item.z, item.yaw));
  beamMesh.count = beams.length;
  finish(beamMesh, root);

  const dormerMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.1, 0.9, 0.8),
    new THREE.MeshStandardMaterial({ color: 0x6a5344, roughness: 0.7 }),
    Math.max(1, dormers.length),
  );
  dormers.forEach((item, i) => place(dormerMesh, i, item.x, item.y, item.z, item.yaw));
  dormerMesh.count = dormers.length;
  finish(dormerMesh, root);
}
