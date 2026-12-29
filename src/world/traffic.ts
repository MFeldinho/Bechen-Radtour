import * as THREE from "three";
import type { RideState } from "../game/physics";
import type { RoadFeature } from "../game/worldData";
import { CAR_COLORS, carSpec, createCarKit, createPlateMesh, createWheelMeshes } from "./cars";
import { hashString } from "./geom";
import { ROUNDABOUT_ISLAND, ROUNDABOUT_LANE_R, ROUNDABOUT_OUTER_R } from "./landmarks";
import { createCrowd } from "./people";
import { BENCH_BODY_CLEAR_M, nearBenchSpot, sidewalkWalkLane } from "./bench";
import {
  blockedSpot,
  collectRoadSamples,
  indexRoadSamples,
  onCarriageway,
  onCarriagewayIndexed,
  roadHalfWidth,
} from "./roadside";
import { WHEEL_CLEARANCE_M } from "./surface";

export interface TrafficRig {
  group: THREE.Group;
  update: (time: number, dt: number, playerX: number, playerZ: number) => void;
  bumpPlayer: (ride: RideState) => RideState;
  nearestPedestrian: (x: number, z: number, clearM?: number) => { x: number; y: number; z: number; yaw: number } | null;
  listPedestrians: () => { x: number; y: number; z: number; yaw: number }[];
  listCars: () => { x: number; y: number; groundY: number; z: number; yaw: number; kind: number }[];
  counts: { cars: number; parked: number; cyclists: number; pedestrians: number };
}

interface PathPoint {
  x: number;
  z: number;
  yaw: number;
  half: number;
}

const dummy = new THREE.Object3D();
const brakeHot = new THREE.Color(0xff2a22);
const brakeDim = new THREE.Color(0x7a1414);

function yawOf(dx: number, dz: number): number {
  const len = Math.hypot(dx, dz) || 1;
  return Math.atan2(-dx / len, -dz / len);
}

function rightOf(yaw: number): { x: number; z: number } {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) };
}

function densifyRoad(pts: [number, number][], half: number, step = 3.5): PathPoint[] {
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
      out.push({ x: a[0] + dx * t, z: a[1] + dz * t, yaw, half });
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
    .map((road) => densifyRoad(road.pts, roadHalfWidth(road.type)))
    .filter((path) => path.length > 8);
}

function carSize(kind: number): { length: number; width: number; height: number } {
  const spec = carSpec(kind);
  return { length: spec.length, width: spec.width, height: spec.height };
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
  roll = 0,
): void {
  dummy.position.set(x, y, z);
  dummy.rotation.set(pitch, yaw, roll);
  dummy.scale.setScalar(scale);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
}

export function createTraffic(
  roads: RoadFeature[],
  sample: (x: number, z: number) => number,
  posts: readonly { x: number; z: number }[] = [],
): TrafficRig {
  const group = new THREE.Group();
  const paths = villagePaths(roads);
  const roadSamples = collectRoadSamples(roads, 420);
  const roadIndex = indexRoadSamples(roadSamples);

  const ring: PathPoint[] = [];
  for (let i = 0; i < 64; i++) {
    const ang = -(i / 64) * Math.PI * 2;
    const x = ROUNDABOUT_ISLAND.x + Math.cos(ang) * ROUNDABOUT_LANE_R;
    const z = ROUNDABOUT_ISLAND.z + Math.sin(ang) * ROUNDABOUT_LANE_R;
    const next = ang - 0.1;
    const nx = ROUNDABOUT_ISLAND.x + Math.cos(next) * ROUNDABOUT_LANE_R;
    const nz = ROUNDABOUT_ISLAND.z + Math.sin(next) * ROUNDABOUT_LANE_R;
    ring.push({ x, z, yaw: yawOf(nx - x, nz - z), half: 3.6 });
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
        out.push({ x, z, yaw: yawOf(nx - x, nz - z), half: 3.6 });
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

  const kits = [0, 1, 2, 3].map((kind) => createCarKit(kind));
  const carMeshes = kits.map((kit) => {
    const mesh = new THREE.InstancedMesh(kit.body, kit.paint, carCount + parkedCount);
    mesh.castShadow = true;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array((carCount + parkedCount) * 3), 3);
    group.add(mesh);
    return mesh;
  });
  const glassMeshes = kits.map((kit) => {
    const mesh = new THREE.InstancedMesh(kit.glass, kit.glassMat, carCount + parkedCount);
    group.add(mesh);
    return mesh;
  });
  const extraMeshes = kits.map((kit) => {
    const mesh = new THREE.InstancedMesh(kit.extras, kit.extraMat, carCount + parkedCount);
    group.add(mesh);
    return mesh;
  });
  const { tires: wheels, rims } = createWheelMeshes((carCount + parkedCount) * 4);
  group.add(wheels, rims);
  const plate = createPlateMesh((carCount + parkedCount) * 2);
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
    y: number;
    groundY: number;
    z: number;
    yaw: number;
    pitch: number;
    roll: number;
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
      y: 0,
      groundY: 0,
      z: 0,
      yaw: 0,
      pitch: 0,
      roll: 0,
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
    parkSpots.push({ x, z, yaw: sampleRoad.yaw, half: sampleRoad.half });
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
      y: 0,
      groundY: 0,
      z: spot.z,
      yaw: spot.yaw,
      pitch: 0,
      roll: 0,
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
  const crowd = createCrowd(pedCount);
  group.add(crowd.group);
  const pedestrianPose: { x: number; y: number; z: number; yaw: number }[] = [];
  const pedestrians = Array.from({ length: pedCount }, (_, i) => ({
    path: walkPaths[i % Math.max(1, walkPaths.length)] ?? ring,
    dist: i * 4.2,
    speed: 1.05 + (i % 4) * 0.07,
    stand: i % 8 === 0,
    side: i % 2 === 0 ? 1 : -1,
    lane: 0,
  }));

  const samplePath = (path: PathPoint[], dist: number): PathPoint => {
    const i = ((Math.floor(dist) % path.length) + path.length) % path.length;
    const n = (i + 1) % path.length;
    const t = dist - Math.floor(dist);
    const a = path[i]!;
    const b = path[n]!;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: a.yaw, half: a.half };
  };

  const lanePoint = (path: PathPoint[], dist: number, lane: number): PathPoint => {
    const p = samplePath(path, dist);
    const onRing = Math.hypot(p.x - ROUNDABOUT_ISLAND.x, p.z - ROUNDABOUT_ISLAND.z) < ROUNDABOUT_OUTER_R + 0.2;
    if (path === ring || onRing) return p;
    const right = rightOf(p.yaw);
    return { x: p.x + right.x * lane, z: p.z + right.z * lane, yaw: p.yaw, half: p.half };
  };

  const update = (time: number, dt: number, playerX: number, playerZ: number) => {
    const step = Math.min(0.05, Math.max(0.008, dt));
    const kindCounts = [0, 0, 0, 0];
    cars.forEach((car, index) => {
      if (!car.parked) {
        const look = lanePoint(car.path, car.dist + 3.2, car.path === ring ? 0 : 1.55);
        let blocked = false;
        for (const other of cars) {
          if (other !== car && Math.hypot(other.x - look.x, other.z - look.z) < 6.5) {
            blocked = true;
            break;
          }
        }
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
      }
      const spec = carSpec(car.kind);
      const right = rightOf(car.yaw);
      const forward = { x: -Math.sin(car.yaw), z: -Math.cos(car.yaw) };
      const halfW = spec.halfTrack;
      const axle = spec.axle;
      const contact = [0, 0, 0, 0];
      for (let w = 0; w < 4; w++) {
        const side = w < 2 ? -halfW : halfW;
        const along = w % 2 === 0 ? axle : -axle;
        contact[w] = sample(car.x + right.x * side + forward.x * along, car.z + right.z * side + forward.z * along) + WHEEL_CLEARANCE_M;
      }
      const frontY = (contact[0]! + contact[2]!) * 0.5;
      const rearY = (contact[1]! + contact[3]!) * 0.5;
      const leftY = (contact[0]! + contact[1]!) * 0.5;
      const rightY = (contact[2]! + contact[3]!) * 0.5;
      car.pitch = -Math.atan2(frontY - rearY, spec.axle * 2);
      car.roll = Math.atan2(rightY - leftY, spec.halfTrack * 2);
      const far = Math.hypot(car.x - playerX, car.z - playerZ) > 230;
      const mesh = carMeshes[car.kind]!;
      const slot = kindCounts[car.kind]!;
      kindCounts[car.kind] = slot + 1;
      const y = (contact[0]! + contact[1]! + contact[2]! + contact[3]!) * 0.25;
      car.groundY = y - WHEEL_CLEARANCE_M;
      const scale = far ? 0.001 : 1;
      const size = carSize(car.kind);
      setMatrix(mesh, slot, car.x, y, car.z, car.yaw, car.pitch, scale, car.roll);
      mesh.getMatrixAt(slot, dummy.matrix);
      car.y = dummy.matrix.elements[13] ?? y;
      mesh.setColorAt(slot, car.color);
      setMatrix(glassMeshes[car.kind]!, slot, car.x, y, car.z, car.yaw, car.pitch, scale, car.roll);
      setMatrix(extraMeshes[car.kind]!, slot, car.x, y, car.z, car.yaw, car.pitch, scale, car.roll);
      for (let w = 0; w < 4; w++) {
        const side = w < 2 ? -halfW : halfW;
        const along = w % 2 === 0 ? axle : -axle;
        dummy.position.set(
          car.x + right.x * side + forward.x * along,
          contact[w]! + spec.wheelRadius,
          car.z + right.z * side + forward.z * along,
        );
        dummy.rotation.set(car.pitch + car.spin, car.yaw, car.roll);
        dummy.scale.set(spec.wheelWidth * scale, spec.wheelRadius * scale, spec.wheelRadius * scale);
        dummy.updateMatrix();
        wheels.setMatrixAt(index * 4 + w, dummy.matrix);
        rims.setMatrixAt(index * 4 + w, dummy.matrix);
      }
      setMatrix(plate, index * 2, car.x + forward.x * (size.length * 0.512), y + 0.4, car.z + forward.z * (size.length * 0.512), car.yaw, 0, scale);
      setMatrix(
        plate,
        index * 2 + 1,
        car.x - forward.x * (size.length * 0.512),
        y + 0.4,
        car.z - forward.z * (size.length * 0.512),
        car.yaw + Math.PI,
        0,
        scale,
      );
      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? -0.55 : 0.55;
        setMatrix(lampMesh, index * 2 + s, car.x + right.x * side + forward.x * (size.length * 0.48), y + 0.58, car.z + right.z * side + forward.z * (size.length * 0.48), car.yaw, 0, scale);
        setMatrix(tailMesh, index * 2 + s, car.x + right.x * side - forward.x * (size.length * 0.48), y + 0.58, car.z + right.z * side - forward.z * (size.length * 0.48), car.yaw, 0, scale);
        tailMesh.setColorAt(index * 2 + s, car.brake > 0.2 ? brakeHot : brakeDim);
      }
    });
    carMeshes.forEach((mesh, kind) => {
      mesh.count = kindCounts[kind]!;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      const glass = glassMeshes[kind]!;
      glass.count = kindCounts[kind]!;
      glass.instanceMatrix.needsUpdate = true;
      const extra = extraMeshes[kind]!;
      extra.count = kindCounts[kind]!;
      extra.instanceMatrix.needsUpdate = true;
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
      const y = sample(p.x, p.z) + WHEEL_CLEARANCE_M;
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
      let walk = sidewalkWalkLane(base.half);
      let x = base.x + right.x * walk * ped.side;
      let z = base.z + right.z * walk * ped.side;
      for (let n = 0; n < 4 && onCarriagewayIndexed(roadIndex, x, z, 0.55); n++) {
        walk += 0.35;
        x = base.x + right.x * walk * ped.side;
        z = base.z + right.z * walk * ped.side;
      }
      const nearPost = (px: number, pz: number) => posts.some((post) => Math.hypot(post.x - px, post.z - pz) < 1.35);
      for (let n = 0; n < 8 && (nearBenchSpot(x, z, BENCH_BODY_CLEAR_M) || nearPost(x, z)); n++) {
        walk += 0.28;
        x = base.x + right.x * walk * ped.side;
        z = base.z + right.z * walk * ped.side;
      }
      if (onCarriagewayIndexed(roadIndex, x, z, 0.45) || nearBenchSpot(x, z, BENCH_BODY_CLEAR_M) || nearPost(x, z)) {
        x = base.x + right.x * (walk + 0.55) * ped.side;
        z = base.z + right.z * (walk + 0.55) * ped.side;
      }
      const forward = { x: -Math.sin(base.yaw), z: -Math.cos(base.yaw) };
      for (let n = 0; n < 8; n++) {
        let pushed = false;
        for (let j = 0; j < i; j++) {
          const other = pedestrianPose[j];
          if (!other) continue;
          const dx = x - other.x;
          const dz = z - other.z;
          const dist = Math.hypot(dx, dz);
          if (dist >= 2.4) continue;
          if (dist < 0.05) {
            x += forward.x * 2.4;
            z += forward.z * 2.4;
          } else {
            x += (dx / dist) * (2.4 - dist);
            z += (dz / dist) * (2.4 - dist);
          }
          pushed = true;
        }
        if (onCarriagewayIndexed(roadIndex, x, z, 0.35) || nearBenchSpot(x, z, BENCH_BODY_CLEAR_M) || nearPost(x, z)) {
          x += forward.x * 0.7;
          z += forward.z * 0.7;
          pushed = true;
        }
        if (!pushed) break;
      }
      const y = sample(x, z);
      pedestrianPose[i] = { x, y, z, yaw: base.yaw };
    });
    const snapToWalk = (index: number) => {
      const pose = pedestrianPose[index];
      const ped = pedestrians[index];
      if (!pose || !ped) return;
      if (!onCarriagewayIndexed(roadIndex, pose.x, pose.z, 0.08)) return;
      const base = samplePath(ped.path, ped.dist);
      const right = rightOf(base.yaw);
      for (const sign of [ped.side, -ped.side]) {
        for (let walk = sidewalkWalkLane(base.half); walk <= base.half + 3.4; walk += 0.22) {
          const nx = base.x + right.x * walk * sign;
          const nz = base.z + right.z * walk * sign;
          if (onCarriagewayIndexed(roadIndex, nx, nz, 0.08)) continue;
          if (nearBenchSpot(nx, nz, BENCH_BODY_CLEAR_M)) continue;
          if (posts.some((post) => Math.hypot(post.x - nx, post.z - nz) < 1.35)) continue;
          pose.x = nx;
          pose.z = nz;
          pose.y = sample(nx, nz);
          return;
        }
      }
    };
    for (let i = 0; i < pedestrianPose.length; i++) snapToWalk(i);
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < pedestrianPose.length; i++) {
        const pose = pedestrianPose[i];
        if (!pose) continue;
        for (let j = 0; j < pedestrianPose.length; j++) {
          if (i === j) continue;
          const other = pedestrianPose[j];
          if (!other) continue;
          const dx = pose.x - other.x;
          const dz = pose.z - other.z;
          const dist = Math.hypot(dx, dz);
          if (dist >= 2.4 || dist < 0.001) continue;
          const push = (2.4 - dist) * 0.5;
          const nx = pose.x + (dx / dist) * push;
          const nz = pose.z + (dz / dist) * push;
          if (onCarriagewayIndexed(roadIndex, nx, nz, 0.35) || nearBenchSpot(nx, nz, BENCH_BODY_CLEAR_M)) continue;
          pose.x = nx;
          pose.z = nz;
          pose.y = sample(nx, nz);
        }
      }
    }
    for (let i = 0; i < pedestrianPose.length; i++) snapToWalk(i);
    pedestrianPose.forEach((pose, i) => {
      if (!pose) return;
      const ped = pedestrians[i]!;
      const swing = ped.stand ? 0 : Math.sin(time * 6.4 + i);
      const gait = swing * 0.55;
      const bob = ped.stand ? 0 : Math.abs(Math.sin(time * 6.4 + i)) * 0.035;
      const visible = Math.hypot(pose.x - playerX, pose.z - playerZ) < 180;
      crowd.place(i, pose.x, pose.y, pose.z, pose.yaw, gait, bob, visible);
    });
    crowd.finish();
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
      if (next === ride) next = { ...ride };
      next.x += (dx / dist) * push;
      next.z += (dz / dist) * push;
      next.speedMps *= 0.7;
    }
    return next;
  };

  update(0, 0.016, 5, 24);
  return {
    group,
    update,
    bumpPlayer,
    nearestPedestrian(x, z, clearM = 0) {
      let best: { x: number; y: number; z: number; yaw: number } | null = null;
      let bestDist = Number.POSITIVE_INFINITY;
      let fallback: { x: number; y: number; z: number; yaw: number } | null = null;
      let fallbackDist = Number.POSITIVE_INFINITY;
      pedestrianPose.forEach((pose, index) => {
        if (!pose) return;
        const dist = Math.hypot(pose.x - x, pose.z - z);
        if (dist > 22) return;
        let gap = Number.POSITIVE_INFINITY;
        pedestrianPose.forEach((other, otherIndex) => {
          if (!other || otherIndex === index) return;
          gap = Math.min(gap, Math.hypot(other.x - pose.x, other.z - pose.z));
        });
        if (dist < fallbackDist) {
          fallback = pose;
          fallbackDist = dist;
        }
        if (clearM > 0 && gap < clearM) return;
        if (dist < bestDist) {
          best = pose;
          bestDist = dist;
        }
      });
      return best ?? fallback;
    },
    listPedestrians() {
      return pedestrianPose.filter((pose): pose is { x: number; y: number; z: number; yaw: number } => Boolean(pose));
    },
    listCars() {
      return cars.map((car) => ({ x: car.x, y: car.y, groundY: car.groundY, z: car.z, yaw: car.yaw, kind: car.kind }));
    },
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
