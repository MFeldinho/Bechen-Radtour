import * as THREE from "three";
import type { RideState } from "../game/physics";
import type { RoadFeature } from "../game/worldData";
import { hashString } from "./geom";
import { ROUNDABOUT_ISLAND, ROUNDABOUT_LANE_R, ROUNDABOUT_OUTER_R } from "./landmarks";
import { blockedSpot, collectRoadSamples, onCarriageway } from "./roadside";

export interface TrafficRig {
  group: THREE.Group;
  update: (time: number, dt: number, playerX: number, playerZ: number) => void;
  bumpPlayer: (ride: RideState) => RideState;
  counts: { cars: number; parked: number; cyclists: number; pedestrians: number };
}

interface PathPoint {
  x: number;
  z: number;
  yaw: number;
}

const CAR_COLORS = [0xc43c32, 0x1f4f8a, 0xe8e2d4, 0x1c1e22, 0xd4a017, 0x2f6b45, 0x6b3a78, 0xc46a28];
const PED_LOOKS = [
  { jacket: 0x1f4f8a, pants: 0x243044, hair: 0x2a2118, skin: 0xd7a07c, accent: 0x16365e },
  { jacket: 0x3f6a32, pants: 0x2f3428, hair: 0x4a3420, skin: 0xc48a68, accent: 0x2a4424 },
  { jacket: 0xa33a42, pants: 0x2c3038, hair: 0x1a1410, skin: 0xe0b090, accent: 0x6a242c },
  { jacket: 0xd4b06a, pants: 0x3d4a62, hair: 0x6a4a28, skin: 0xd7a07c, accent: 0x8a6a32 },
  { jacket: 0x2a2e34, pants: 0x1e2228, hair: 0x111111, skin: 0xb87a58, accent: 0x3a4048 },
  { jacket: 0xc46a28, pants: 0x3a3428, hair: 0x3a2818, skin: 0xd7a07c, accent: 0x7a3e18 },
  { jacket: 0x3d6aaa, pants: 0x2a4068, hair: 0x2c2018, skin: 0xc99574, accent: 0x244878 },
  { jacket: 0xe8d8b8, pants: 0x3a4550, hair: 0x8a6a40, skin: 0xe8c0a0, accent: 0xb8a888 },
];
const dummy = new THREE.Object3D();

function yawOf(dx: number, dz: number): number {
  const len = Math.hypot(dx, dz) || 1;
  return Math.atan2(-dx / len, -dz / len);
}

function rightOf(yaw: number): { x: number; z: number } {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) };
}

function densifyRoad(pts: [number, number][], step = 3.5): PathPoint[] {
  const out: PathPoint[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.3) continue;
    const yaw = yawOf(dx, dz);
    const n = Math.max(1, Math.ceil(len / step));
    for (let s = 0; s < n; s++) {
      const t = s / n;
      out.push({ x: a[0] + dx * t, z: a[1] + dz * t, yaw });
    }
  }
  return out;
}

function roadTurnDeg(pts: [number, number][]): number {
  let turn = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const c = pts[i + 1]!;
    const h1 = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const h2 = Math.atan2(c[0] - b[0], c[1] - b[1]);
    let delta = h2 - h1;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    turn += Math.abs(delta);
  }
  return (turn * 180) / Math.PI;
}

function roadLength(pts: [number, number][]): number {
  let length = 0;
  for (let i = 1; i < pts.length; i++) {
    length += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  }
  return length;
}

function isRoundaboutArc(road: RoadFeature): boolean {
  if (!["primary", "primary_link", "secondary", "tertiary", "unclassified"].includes(road.type)) return false;
  const length = roadLength(road.pts);
  if (length < 4 || length > 34) return false;
  return roadTurnDeg(road.pts) > 25;
}

function villagePaths(roads: RoadFeature[]): PathPoint[][] {
  return roads
    .filter((road) => ["primary", "primary_link", "secondary", "tertiary", "residential"].includes(road.type))
    .filter((road) => !isRoundaboutArc(road))
    .filter((road) => road.pts.some((p) => Math.hypot(p[0], p[1]) < 380))
    .map((road) => densifyRoad(road.pts))
    .filter((path) => path.length > 8);
}

function carSize(kind: number): { length: number; width: number; height: number } {
  return {
    length: kind === 3 ? 5.15 : kind === 1 ? 4.62 : kind === 2 ? 4.7 : 4.05,
    width: kind === 3 ? 1.92 : kind === 2 ? 1.88 : 1.74,
    height: kind === 3 ? 1.92 : kind === 2 ? 1.64 : kind === 1 ? 1.46 : 1.4,
  };
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  for (const part of parts) {
    const prepared = part.index ? part.toNonIndexed() : part;
    const p = prepared.getAttribute("position");
    const n = prepared.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    if (prepared !== part) prepared.dispose();
    part.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

function makeCarGeometry(kind: number): THREE.BufferGeometry {
  const { length, width, height } = carSize(kind);
  const body = new THREE.BoxGeometry(width, height * 0.34, length * 0.9);
  body.translate(0, 0.46, 0);
  const hood = new THREE.BoxGeometry(width * 0.92, height * 0.12, length * 0.26);
  hood.translate(0, 0.62, length * 0.3);
  const nose = new THREE.BoxGeometry(width * 0.86, height * 0.16, length * 0.1);
  nose.translate(0, 0.48, length * 0.46);
  const cabinLen = kind === 3 ? 0.7 : kind === 1 ? 0.5 : kind === 2 ? 0.44 : 0.36;
  const cabinZ = kind === 1 ? -0.18 : kind === 3 ? -0.02 : 0.0;
  const cabin = new THREE.BoxGeometry(width * 0.84, height * 0.32, length * cabinLen);
  cabin.translate(0, 0.58 + height * 0.22, cabinZ);
  const roof = new THREE.BoxGeometry(width * 0.78, 0.07, length * (cabinLen + 0.02));
  roof.translate(0, 0.62 + height * 0.38, cabinZ);
  const rear = new THREE.BoxGeometry(width * 0.86, height * 0.18, length * 0.12);
  rear.translate(0, 0.56, -length * 0.42);
  const bumperF = new THREE.BoxGeometry(width * 0.98, 0.14, 0.14);
  bumperF.translate(0, 0.28, length * 0.5);
  const bumperR = new THREE.BoxGeometry(width * 0.98, 0.14, 0.14);
  bumperR.translate(0, 0.28, -length * 0.5);
  const wellL = new THREE.BoxGeometry(0.12, 0.28, 0.62);
  wellL.translate(-width * 0.5, 0.32, length * 0.28);
  const wellL2 = wellL.clone();
  wellL2.translate(0, 0, -length * 0.56);
  const wellR = wellL.clone();
  wellR.translate(width, 0, 0);
  const wellR2 = wellL2.clone();
  wellR2.translate(width, 0, 0);
  const mirrorL = new THREE.BoxGeometry(0.14, 0.08, 0.1);
  mirrorL.translate(-width * 0.54, 0.74, length * 0.1);
  const mirrorR = mirrorL.clone();
  mirrorR.translate(width * 1.08, 0, 0);
  return mergeParts([body, hood, nose, cabin, roof, rear, bumperF, bumperR, wellL, wellL2, wellR, wellR2, mirrorL, mirrorR]);
}

function makeGlassGeometry(kind: number): THREE.BufferGeometry {
  const { length, width, height } = carSize(kind);
  const cabinLen = kind === 3 ? 0.6 : kind === 1 ? 0.42 : 0.32;
  const cabinZ = kind === 1 ? -0.22 : kind === 3 ? -0.02 : 0.02;
  const glass = new THREE.BoxGeometry(width * 0.74, height * 0.22, length * cabinLen);
  glass.translate(0, 0.58 + height * 0.3, cabinZ);
  const windshield = new THREE.BoxGeometry(width * 0.7, height * 0.22, 0.05);
  windshield.translate(0, 0.72 + height * 0.16, length * (kind === 3 ? 0.3 : 0.2));
  windshield.rotateX(-0.48);
  const rearGlass = new THREE.BoxGeometry(width * 0.68, height * 0.18, 0.05);
  rearGlass.translate(0, 0.7 + height * 0.14, -length * (kind === 1 ? 0.42 : 0.28));
  rearGlass.rotateX(0.42);
  return mergeParts([glass, windshield, rearGlass]);
}

function plateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Kennzeichen-Canvas fehlt.");
  ctx.fillStyle = "#f7f7f2";
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = "#222";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = "#1d4f91";
  ctx.fillRect(4, 4, 28, 56);
  ctx.fillStyle = "#f4f4f0";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText("D", 11, 40);
  ctx.fillStyle = "#111";
  ctx.font = "bold 32px sans-serif";
  ctx.fillText("GL BE 515", 42, 44);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function setMatrix(
  mesh: THREE.InstancedMesh,
  index: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch = 0,
  scale = 1,
): void {
  dummy.position.set(x, y, z);
  dummy.rotation.set(pitch, yaw, 0);
  dummy.scale.setScalar(scale);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
}

function makePedestrian(index: number): THREE.Group {
  const look = PED_LOOKS[index % PED_LOOKS.length]!;
  const outfit = index % 5;
  const group = new THREE.Group();
  const jacket = new THREE.MeshStandardMaterial({ color: look.jacket, roughness: outfit === 2 ? 0.42 : 0.68 });
  const pants = new THREE.MeshStandardMaterial({ color: outfit === 3 ? 0x3a3f46 : look.pants, roughness: 0.74 });
  const skin = new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.62 });
  const hair = new THREE.MeshStandardMaterial({ color: look.hair, roughness: 0.78 });
  const shoe = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.55 });
  const accent = new THREE.MeshStandardMaterial({ color: look.accent, roughness: 0.68 });
  const lens = new THREE.MeshStandardMaterial({ color: 0x14181c, metalness: 0.4, roughness: 0.18 });

  const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.18, 8), pants);
  hips.position.y = 0.9;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.44, 8), jacket);
  torso.position.y = 1.18;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.02, 6, 10), accent);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.38;
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.045, 8), accent);
  belt.position.y = 0.98;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.09, 8), skin);
  neck.position.y = 1.42;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), skin);
  head.position.y = 1.56;
  const hairMesh =
    index % 3 === 0
      ? new THREE.Mesh(new THREE.SphereGeometry(0.116, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair)
      : new THREE.Mesh(new THREE.CylinderGeometry(0.114, 0.122, 0.07, 10), accent);
  hairMesh.position.y = index % 3 === 0 ? 1.6 : 1.66;
  const glasses = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.03), lens);
  glasses.position.set(0, 1.57, -0.09);
  group.add(hips, torso, collar, belt, neck, head, hairMesh, glasses);
  if (outfit === 0) {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), jacket);
    hood.position.set(0, 1.52, 0.04);
    group.add(hood);
  }

  const limb = (r: number, h: number, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, h, 4, 8), mat);
    mesh.castShadow = true;
    return mesh;
  };
  const joint = (r: number, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), mat);
    mesh.castShadow = true;
    return mesh;
  };
  const hipL = new THREE.Group();
  hipL.position.set(-0.08, 0.84, 0);
  const hipR = new THREE.Group();
  hipR.position.set(0.08, 0.84, 0);
  const thighL = limb(0.055, 0.24, pants);
  thighL.position.y = -0.13;
  const thighR = thighL.clone();
  const kneeL = new THREE.Group();
  kneeL.position.y = -0.3;
  const kneeR = new THREE.Group();
  kneeR.position.y = -0.3;
  const shinL = limb(0.046, 0.24, pants);
  shinL.position.y = -0.14;
  const shinR = shinL.clone();
  const shoeL = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.11, 3, 6), shoe);
  shoeL.rotation.x = Math.PI / 2;
  shoeL.position.set(0, -0.3, 0.04);
  const shoeR = shoeL.clone();
  hipL.add(joint(0.086, pants), thighL, kneeL);
  hipR.add(joint(0.086, pants), thighR, kneeR);
  kneeL.add(joint(0.07, pants), shinL, shoeL);
  kneeR.add(joint(0.07, pants), shinR, shoeR);

  const shoulderL = new THREE.Group();
  shoulderL.position.set(-0.2, 1.32, 0);
  const shoulderR = new THREE.Group();
  shoulderR.position.set(0.2, 1.32, 0);
  const armL = limb(0.048, 0.22, jacket);
  armL.position.y = -0.12;
  const armR = armL.clone();
  const elbowL = new THREE.Group();
  elbowL.position.y = -0.28;
  const elbowR = new THREE.Group();
  elbowR.position.y = -0.28;
  const foreMat = outfit === 1 ? jacket : skin;
  const foreL = limb(0.042, 0.2, foreMat);
  foreL.position.y = -0.11;
  const foreR = foreL.clone();
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), skin);
  handL.position.y = -0.26;
  const handR = handL.clone();
  shoulderL.add(joint(0.08, jacket), armL, elbowL);
  shoulderR.add(joint(0.08, jacket), armR, elbowR);
  elbowL.add(joint(0.062, foreMat), foreL, handL);
  elbowR.add(joint(0.062, foreMat), foreR, handR);
  group.add(hipL, hipR, shoulderL, shoulderR);

  if (index % 4 === 0) {
    const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.16, 4, 8), accent);
    pack.position.set(0, 1.16, 0.16);
    group.add(pack);
  } else if (index % 4 === 1) {
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.16), accent);
    bag.position.set(0.24, 0.9, 0.02);
    group.add(bag);
  }

  group.traverse((node) => {
    if (node instanceof THREE.Mesh) node.castShadow = true;
  });
  group.scale.setScalar(1.08);
  group.userData = { hipL, hipR, kneeL, kneeR, shoulderL, shoulderR, elbowL, elbowR };
  return group;
}

export function createTraffic(
  roads: RoadFeature[],
  sample: (x: number, z: number) => number,
): TrafficRig {
  const group = new THREE.Group();
  const paths = villagePaths(roads);
  const roadSamples = collectRoadSamples(roads, 420);

  const ring: PathPoint[] = [];
  for (let i = 0; i < 64; i++) {
    const ang = -(i / 64) * Math.PI * 2;
    const x = ROUNDABOUT_ISLAND.x + Math.cos(ang) * ROUNDABOUT_LANE_R;
    const z = ROUNDABOUT_ISLAND.z + Math.sin(ang) * ROUNDABOUT_LANE_R;
    const next = ang - 0.1;
    const nx = ROUNDABOUT_ISLAND.x + Math.cos(next) * ROUNDABOUT_LANE_R;
    const nz = ROUNDABOUT_ISLAND.z + Math.sin(next) * ROUNDABOUT_LANE_R;
    ring.push({ x, z, yaw: yawOf(nx - x, nz - z) });
  }

  const stitchPath = (path: PathPoint[]): PathPoint[] => {
    const out: PathPoint[] = [];
    let i = 0;
    while (i < path.length) {
      const p = path[i]!;
      const dist = Math.hypot(p.x - ROUNDABOUT_ISLAND.x, p.z - ROUNDABOUT_ISLAND.z);
      if (dist >= ROUNDABOUT_OUTER_R + 0.4) {
        out.push(p);
        i += 1;
        continue;
      }
      const entry = out[out.length - 1] ?? p;
      let j = i;
      while (j < path.length && Math.hypot(path[j]!.x - ROUNDABOUT_ISLAND.x, path[j]!.z - ROUNDABOUT_ISLAND.z) < ROUNDABOUT_OUTER_R + 0.4) {
        j += 1;
      }
      const exit = path[Math.min(path.length - 1, j)] ?? p;
      const a0 = Math.atan2(entry.z - ROUNDABOUT_ISLAND.z, entry.x - ROUNDABOUT_ISLAND.x);
      const a1 = Math.atan2(exit.z - ROUNDABOUT_ISLAND.z, exit.x - ROUNDABOUT_ISLAND.x);
      let delta = a1 - a0;
      while (delta > 0) delta -= Math.PI * 2;
      while (delta < -Math.PI * 2) delta += Math.PI * 2;
      const steps = Math.max(4, Math.ceil(Math.abs(delta) * 8));
      for (let s = 1; s <= steps; s++) {
        const ang = a0 + delta * (s / steps);
        const x = ROUNDABOUT_ISLAND.x + Math.cos(ang) * ROUNDABOUT_LANE_R;
        const z = ROUNDABOUT_ISLAND.z + Math.sin(ang) * ROUNDABOUT_LANE_R;
        const nang = ang - 0.08;
        const nx = ROUNDABOUT_ISLAND.x + Math.cos(nang) * ROUNDABOUT_LANE_R;
        const nz = ROUNDABOUT_ISLAND.z + Math.sin(nang) * ROUNDABOUT_LANE_R;
        out.push({ x, z, yaw: yawOf(nx - x, nz - z) });
      }
      i = j;
    }
    return out.length > 6 ? out : path;
  };

  const stitched = paths.map(stitchPath);
  const carCount = 16;
  const parkedCount = 28;
  const cyclistCount = 8;
  const pedCount = 30;

  const carMeshes = [0, 1, 2, 3].map((kind) => {
    const mesh = new THREE.InstancedMesh(
      makeCarGeometry(kind),
      new THREE.MeshStandardMaterial({ roughness: 0.34, metalness: 0.4 }),
      carCount + parkedCount,
    );
    mesh.castShadow = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array((carCount + parkedCount) * 3), 3);
    group.add(mesh);
    return mesh;
  });
  const glassMeshes = [0, 1, 2, 3].map((kind) => {
    const mesh = new THREE.InstancedMesh(
      makeGlassGeometry(kind),
      new THREE.MeshStandardMaterial({ color: 0x152028, roughness: 0.12, metalness: 0.5 }),
      carCount + parkedCount,
    );
    group.add(mesh);
    return mesh;
  });
  const wheelGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.22, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheels = new THREE.InstancedMesh(
    wheelGeo,
    new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.82 }),
    (carCount + parkedCount) * 4,
  );
  const rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.23, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const rims = new THREE.InstancedMesh(
    rimGeo,
    new THREE.MeshStandardMaterial({ color: 0xc5ccd2, metalness: 0.7, roughness: 0.28 }),
    (carCount + parkedCount) * 4,
  );
  group.add(wheels, rims);
  const plateMap = plateTexture();
  const plate = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.5, 0.14),
    new THREE.MeshStandardMaterial({ map: plateMap, roughness: 0.38, side: THREE.DoubleSide }),
    (carCount + parkedCount) * 2,
  );
  group.add(plate);
  const lampMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.24, 0.1, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xf4f0d8, emissive: 0xfff2c4, emissiveIntensity: 0.35 }),
    (carCount + parkedCount) * 2,
  );
  const tailMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.22, 0.09, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x8a1515, emissive: 0x6a0808, emissiveIntensity: 0.55 }),
    (carCount + parkedCount) * 2,
  );
  tailMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array((carCount + parkedCount) * 6), 3);
  group.add(lampMesh, tailMesh);

  interface Car {
    path: PathPoint[];
    dist: number;
    speed: number;
    kind: number;
    color: THREE.Color;
    parked: boolean;
    x: number;
    z: number;
    yaw: number;
    pitch: number;
    brake: number;
    spin: number;
  }
  const cars: Car[] = [];
  for (let i = 0; i < carCount; i++) {
    const path = i % 4 === 0 ? ring : (stitched[i % Math.max(1, stitched.length)] ?? ring);
    cars.push({
      path,
      dist: (i + 0.5) * (path.length / carCount) * 1.7,
      speed: 7.2 + (i % 4) * 0.7,
      kind: i % 4,
      color: new THREE.Color(CAR_COLORS[i % CAR_COLORS.length]!),
      parked: false,
      x: 0,
      z: 0,
      yaw: 0,
      pitch: 0,
      brake: 0,
      spin: 0,
    });
  }

  const parkSpots: PathPoint[] = [];
  const parkBenches = [
    { x: 12.8, z: 22.4 },
    { x: 1.6, z: 18.8 },
    { x: 24.2, z: 2.4 },
  ];
  const tryPark = (sampleRoad: (typeof roadSamples)[number], side: number) => {
    if (parkSpots.length >= parkedCount) return;
    if (Math.hypot(sampleRoad.x - ROUNDABOUT_ISLAND.x, sampleRoad.z - ROUNDABOUT_ISLAND.z) < ROUNDABOUT_OUTER_R + 4) return;
    const right = rightOf(sampleRoad.yaw);
    const size = carSize(parkSpots.length % 4);
    const parkOff = sampleRoad.half + 2.92;
    const x = sampleRoad.x + right.x * side * parkOff;
    const z = sampleRoad.z + right.z * side * parkOff;
    if (blockedSpot(x, z)) return;
    if (Math.hypot(x + 110, z + 2) < 52) return;
    if (parkBenches.some((bench) => Math.hypot(bench.x - x, bench.z - z) < 4.4)) return;
    if (onCarriageway(roadSamples, x, z, 2.05)) return;
    const hedgeOff = sampleRoad.half + 6.55;
    const bayInner = sampleRoad.half + 1.78;
    const bayOuter = bayInner + 2.28;
    if (parkOff - size.width * 0.5 < bayInner + 0.08) return;
    if (parkOff + size.width * 0.5 > bayOuter - 0.06) return;
    if (parkOff + size.width * 0.5 > hedgeOff - 1.35) return;
    const forward = { x: -Math.sin(sampleRoad.yaw), z: -Math.cos(sampleRoad.yaw) };
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = x + right.x * sx * size.width * 0.5 + forward.x * sz * size.length * 0.48;
        const cz = z + right.z * sx * size.width * 0.5 + forward.z * sz * size.length * 0.48;
        if (onCarriageway(roadSamples, cx, cz, 1.58)) return;
      }
    }
    if (parkSpots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 7.2)) return;
    parkSpots.push({ x, z, yaw: sampleRoad.yaw });
  };
  for (const sampleRoad of roadSamples) {
    if (parkSpots.length >= 6) break;
    if (!(sampleRoad.name.includes("Kölner") || sampleRoad.type === "primary")) continue;
    if (Math.hypot(sampleRoad.x - 6, sampleRoad.z - 18) > 36) continue;
    tryPark(sampleRoad, parkSpots.length % 2 === 0 ? -1 : 1);
  }
  for (const sampleRoad of roadSamples) {
    if (parkSpots.length >= parkedCount) break;
    if (hashString(`${sampleRoad.x}:${sampleRoad.z}:park`) < 0.58) continue;
    tryPark(sampleRoad, parkSpots.length % 2 === 0 ? 1 : -1);
  }
  for (let i = 0; i < parkedCount; i++) {
    const spot = parkSpots[i];
    if (!spot) continue;
    cars.push({
      path: [spot],
      dist: 0,
      speed: 0,
      kind: i % 4,
      color: new THREE.Color(CAR_COLORS[(i + 3) % CAR_COLORS.length]!),
      parked: true,
      x: spot.x,
      z: spot.z,
      yaw: spot.yaw,
      pitch: 0,
      brake: 0,
      spin: 0,
    });
  }

  const cyclists = Array.from({ length: cyclistCount }, (_, i) => ({
    path: stitched[(i + 1) % Math.max(1, stitched.length)] ?? ring,
    dist: 6 + i * 11,
    speed: 4.1 + (i % 3) * 0.35,
  }));
  const bikeMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.12, 0.55, 1.45),
    new THREE.MeshStandardMaterial({ color: 0x2c4036, roughness: 0.5 }),
    cyclistCount,
  );
  const riderMesh = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.15, 0.5, 4, 8),
    new THREE.MeshStandardMaterial({ color: 0x3a4654, roughness: 0.58 }),
    cyclistCount,
  );
  group.add(bikeMesh, riderMesh);

  const walkPaths = stitched.slice(0, 10);
  const pedestrians = Array.from({ length: pedCount }, (_, i) => {
    const mesh = makePedestrian(i);
    group.add(mesh);
    return {
      mesh,
      path: walkPaths[i % Math.max(1, walkPaths.length)] ?? ring,
      dist: i * 4.2,
      speed: 1.05 + (i % 4) * 0.07,
      stand: i % 8 === 0,
      side: i % 2 === 0 ? 1 : -1,
      lane: 4.55,
    };
  });

  const samplePath = (path: PathPoint[], dist: number): PathPoint => {
    const i = ((Math.floor(dist) % path.length) + path.length) % path.length;
    const n = (i + 1) % path.length;
    const t = dist - Math.floor(dist);
    const a = path[i]!;
    const b = path[n]!;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: a.yaw };
  };

  const lanePoint = (path: PathPoint[], dist: number, lane: number): PathPoint => {
    const p = samplePath(path, dist);
    const onRing = Math.hypot(p.x - ROUNDABOUT_ISLAND.x, p.z - ROUNDABOUT_ISLAND.z) < ROUNDABOUT_OUTER_R + 0.2;
    if (path === ring || onRing) return p;
    const right = rightOf(p.yaw);
    return { x: p.x + right.x * lane, z: p.z + right.z * lane, yaw: p.yaw };
  };

  const update = (time: number, dt: number, playerX: number, playerZ: number) => {
    const step = Math.min(0.05, Math.max(0.008, dt));
    const kindCounts = [0, 0, 0, 0];
    cars.forEach((car, index) => {
      if (!car.parked) {
        const look = lanePoint(car.path, car.dist + 3.2, car.path === ring ? 0 : 1.55);
        const blocked = cars.some(
          (other) => other !== car && Math.hypot(other.x - look.x, other.z - look.z) < 6.5,
        );
        const playerNear = Math.hypot(playerX - look.x, playerZ - look.z) < 6.2;
        if (blocked || playerNear) car.brake = Math.min(1, car.brake + step * 3.2);
        else car.brake = Math.max(0, car.brake - step * 1.6);
        const pace = car.speed * (1 - car.brake * 0.82);
        car.dist += pace * step * 0.55;
        car.spin += pace * step * 1.8;
        const p = lanePoint(car.path, car.dist, car.path === ring ? 0 : 1.55);
        car.x = p.x;
        car.z = p.z;
        car.yaw = p.yaw;
        const ahead = sample(car.x - Math.sin(car.yaw) * 1.6, car.z - Math.cos(car.yaw) * 1.6);
        const behind = sample(car.x + Math.sin(car.yaw) * 1.6, car.z + Math.cos(car.yaw) * 1.6);
        car.pitch = Math.atan2(ahead - behind, 3.2);
      } else {
        const ahead = sample(car.x - Math.sin(car.yaw) * 1.6, car.z - Math.cos(car.yaw) * 1.6);
        const behind = sample(car.x + Math.sin(car.yaw) * 1.6, car.z + Math.cos(car.yaw) * 1.6);
        car.pitch = Math.atan2(ahead - behind, 3.2);
      }
      const far = Math.hypot(car.x - playerX, car.z - playerZ) > 230;
      const mesh = carMeshes[car.kind]!;
      const slot = kindCounts[car.kind]!;
      kindCounts[car.kind] = slot + 1;
      const y = sample(car.x, car.z) + 0.02;
      const scale = far ? 0.001 : 1;
      const size = carSize(car.kind);
      setMatrix(mesh, slot, car.x, y, car.z, car.yaw, car.pitch, scale);
      mesh.setColorAt(slot, car.color);
      setMatrix(glassMeshes[car.kind]!, slot, car.x, y, car.z, car.yaw, car.pitch, scale);
      const right = rightOf(car.yaw);
      const forward = { x: -Math.sin(car.yaw), z: -Math.cos(car.yaw) };
      const halfW = size.width * 0.48;
      const axle = size.length * 0.3;
      for (let w = 0; w < 4; w++) {
        const side = w < 2 ? -halfW : halfW;
        const along = w % 2 === 0 ? axle : -axle;
        dummy.position.set(
          car.x + right.x * side + forward.x * along,
          y + 0.31,
          car.z + right.z * side + forward.z * along,
        );
        dummy.rotation.set(car.pitch + car.spin, car.yaw, 0);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        wheels.setMatrixAt(index * 4 + w, dummy.matrix);
        rims.setMatrixAt(index * 4 + w, dummy.matrix);
      }
      setMatrix(plate, index * 2, car.x + forward.x * (size.length * 0.51), y + 0.4, car.z + forward.z * (size.length * 0.51), car.yaw, 0, scale);
      setMatrix(
        plate,
        index * 2 + 1,
        car.x - forward.x * (size.length * 0.51),
        y + 0.4,
        car.z - forward.z * (size.length * 0.51),
        car.yaw + Math.PI,
        0,
        scale,
      );
      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? -0.55 : 0.55;
        setMatrix(lampMesh, index * 2 + s, car.x + right.x * side + forward.x * (size.length * 0.48), y + 0.55, car.z + right.z * side + forward.z * (size.length * 0.48), car.yaw, 0, scale);
        setMatrix(tailMesh, index * 2 + s, car.x + right.x * side - forward.x * (size.length * 0.48), y + 0.55, car.z + right.z * side - forward.z * (size.length * 0.48), car.yaw, 0, scale);
        tailMesh.setColorAt(index * 2 + s, new THREE.Color(car.brake > 0.2 ? 0xff2a22 : 0x7a1414));
      }
    });
    carMeshes.forEach((mesh, kind) => {
      mesh.count = kindCounts[kind]!;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      const glass = glassMeshes[kind]!;
      glass.count = kindCounts[kind]!;
      glass.instanceMatrix.needsUpdate = true;
    });
    wheels.instanceMatrix.needsUpdate = true;
    rims.instanceMatrix.needsUpdate = true;
    plate.instanceMatrix.needsUpdate = true;
    lampMesh.instanceMatrix.needsUpdate = true;
    tailMesh.instanceMatrix.needsUpdate = true;
    if (tailMesh.instanceColor) tailMesh.instanceColor.needsUpdate = true;

    cyclists.forEach((bike, i) => {
      bike.dist += bike.speed * step * 0.55;
      const p = lanePoint(bike.path, bike.dist, bike.path === ring ? 0.4 : 2.15);
      const y = sample(p.x, p.z) + 0.2;
      const bob = Math.sin(time * 8 + i) * 0.025;
      setMatrix(bikeMesh, i, p.x, y + 0.4, p.z, p.yaw);
      setMatrix(riderMesh, i, p.x, y + 1.05 + bob, p.z, p.yaw);
    });
    bikeMesh.instanceMatrix.needsUpdate = true;
    riderMesh.instanceMatrix.needsUpdate = true;

    pedestrians.forEach((ped, i) => {
      if (!ped.stand) ped.dist += ped.speed * step * 0.7;
      const base = samplePath(ped.path, ped.dist);
      const right = rightOf(base.yaw);
      let walk = ped.lane;
      let x = base.x + right.x * walk * ped.side;
      let z = base.z + right.z * walk * ped.side;
      for (let n = 0; n < 4 && onCarriageway(roadSamples, x, z, 0.35); n++) {
        walk += 0.55;
        x = base.x + right.x * walk * ped.side;
        z = base.z + right.z * walk * ped.side;
      }
      const y = sample(x, z);
      const swing = ped.stand ? 0 : Math.sin(time * 6.4 + i);
      const gait = swing * 0.55;
      const bob = ped.stand ? 0 : Math.abs(Math.sin(time * 6.4 + i)) * 0.035;
      ped.mesh.position.set(x, y + bob, z);
      ped.mesh.rotation.y = base.yaw;
      const parts = ped.mesh.userData as Record<string, THREE.Group>;
      parts.hipL!.rotation.x = gait;
      parts.hipR!.rotation.x = -gait;
      parts.kneeL!.rotation.x = Math.max(0.08, -gait) * 0.85;
      parts.kneeR!.rotation.x = Math.max(0.08, gait) * 0.85;
      parts.shoulderL!.rotation.x = -gait * 0.85;
      parts.shoulderR!.rotation.x = gait * 0.85;
      parts.elbowL!.rotation.x = -0.28 - Math.max(0, gait) * 0.25;
      parts.elbowR!.rotation.x = -0.28 - Math.max(0, -gait) * 0.25;
    });
  };

  const bumpPlayer = (ride: RideState): RideState => {
    if (ride.mode === "fly") return ride;
    let next = ride;
    for (const car of cars) {
      const dx = next.x - car.x;
      const dz = next.z - car.z;
      const dist = Math.hypot(dx, dz);
      const limit = car.parked ? 2.3 : 2.6;
      if (dist >= limit || dist < 0.001) continue;
      const push = Math.min(0.12, (limit - dist) * 0.34);
      car.brake = 1;
      next = {
        ...next,
        x: next.x + (dx / dist) * push,
        z: next.z + (dz / dist) * push,
        speedMps: next.speedMps * 0.7,
      };
    }
    return next;
  };

  update(0, 0.016, 5, 24);
  return {
    group,
    update,
    bumpPlayer,
    counts: { cars: carCount, parked: parkedCount, cyclists: cyclistCount, pedestrians: pedCount },
  };
}

export function trafficSpacingOk(positions: { x: number; z: number }[], minDist: number): boolean {
  for (let i = 0; i < positions.length; i++) {
    for (let j = i + 1; j < positions.length; j++) {
      if (Math.hypot(positions[i]!.x - positions[j]!.x, positions[i]!.z - positions[j]!.z) < minDist) return false;
    }
  }
  return true;
}

export function rightHandOffset(yaw: number, lane: number): { x: number; z: number } {
  const right = rightOf(yaw);
  return { x: right.x * lane, z: right.z * lane };
}

export function carStaysOnRoad(
  samples: { x: number; z: number; half: number }[],
  x: number,
  z: number,
  extra = 2.4,
): boolean {
  return samples.some((sample) => Math.hypot(x - sample.x, z - sample.z) < sample.half + extra);
}
