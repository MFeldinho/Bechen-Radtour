import * as THREE from "three";
import type { RideState } from "../game/physics";
import type { RoadFeature } from "../game/worldData";
import { hashString } from "./geom";
import { ROUNDABOUT_ISLAND } from "./landmarks";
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

const CAR_COLORS = [0xb4b1ab, 0x2a2d31, 0x2c3c4e, 0xd5d0c6, 0x5a3234, 0x314038];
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

function villagePaths(roads: RoadFeature[]): PathPoint[][] {
  return roads
    .filter((road) => ["primary", "primary_link", "secondary", "tertiary", "residential"].includes(road.type))
    .filter((road) => road.pts.some((p) => Math.hypot(p[0], p[1]) < 380))
    .map((road) => densifyRoad(road.pts))
    .filter((path) => path.length > 8);
}

function carSize(kind: number): { length: number; width: number; height: number } {
  return {
    length: kind === 3 ? 5.05 : kind === 1 ? 4.55 : kind === 2 ? 4.62 : 4.08,
    width: kind >= 2 ? 1.84 : 1.74,
    height: kind === 3 ? 1.82 : kind === 2 ? 1.56 : 1.42,
  };
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  for (const part of parts) {
    const p = part.getAttribute("position");
    const n = part.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    part.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

function makeCarGeometry(kind: number): THREE.BufferGeometry {
  const { length, width, height } = carSize(kind);
  const body = new THREE.BoxGeometry(width, height * 0.38, length * 0.96);
  body.translate(0, 0.42, 0);
  const hood = new THREE.BoxGeometry(width * 0.94, height * 0.16, length * 0.32);
  hood.translate(0, 0.58, length * 0.3);
  const cabin = new THREE.BoxGeometry(width * 0.86, height * 0.34, length * (kind === 3 ? 0.62 : 0.4));
  cabin.translate(0, 0.46 + height * 0.34, kind === 1 ? -0.12 : 0.02);
  const roof = new THREE.BoxGeometry(width * 0.78, 0.06, length * (kind === 3 ? 0.56 : 0.34));
  roof.translate(0, 0.5 + height * 0.5, kind === 1 ? -0.12 : 0.02);
  const bumperF = new THREE.BoxGeometry(width * 0.98, 0.16, 0.16);
  bumperF.translate(0, 0.28, length * 0.48);
  const bumperR = new THREE.BoxGeometry(width * 0.98, 0.16, 0.16);
  bumperR.translate(0, 0.28, -length * 0.48);
  return mergeParts([body, hood, cabin, roof, bumperF, bumperR]);
}

function makeGlassGeometry(kind: number): THREE.BufferGeometry {
  const { length, width, height } = carSize(kind);
  const glass = new THREE.BoxGeometry(width * 0.78, height * 0.22, length * (kind === 3 ? 0.5 : 0.32));
  glass.translate(0, 0.52 + height * 0.34, kind === 1 ? -0.12 : 0.02);
  return glass;
}

function plateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Kennzeichen-Canvas fehlt.");
  ctx.fillStyle = "#f4f4f0";
  ctx.fillRect(0, 0, 128, 32);
  ctx.fillStyle = "#1d4f91";
  ctx.fillRect(0, 0, 16, 32);
  ctx.fillStyle = "#111";
  ctx.font = "bold 16px sans-serif";
  ctx.fillText("GL BE 515", 22, 22);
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

export function createTraffic(
  roads: RoadFeature[],
  sample: (x: number, z: number) => number,
): TrafficRig {
  const group = new THREE.Group();
  const paths = villagePaths(roads);
  const roadSamples = collectRoadSamples(roads, 420);

  const ring: PathPoint[] = [];
  for (let i = 0; i < 56; i++) {
    const ang = -(i / 56) * Math.PI * 2;
    const x = ROUNDABOUT_ISLAND.x + Math.cos(ang) * 10.4;
    const z = ROUNDABOUT_ISLAND.z + Math.sin(ang) * 10.4;
    const next = ang - 0.12;
    const nx = ROUNDABOUT_ISLAND.x + Math.cos(next) * 10.4;
    const nz = ROUNDABOUT_ISLAND.z + Math.sin(next) * 10.4;
    ring.push({ x, z, yaw: yawOf(nx - x, nz - z) });
  }

  const carCount = 16;
  const parkedCount = 18;
  const cyclistCount = 8;
  const pedCount = 30;

  const carMeshes = [0, 1, 2, 3].map((kind) => {
    const mesh = new THREE.InstancedMesh(
      makeCarGeometry(kind),
      new THREE.MeshStandardMaterial({ roughness: 0.36, metalness: 0.38 }),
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
      new THREE.MeshStandardMaterial({ color: 0x1a242c, roughness: 0.18, metalness: 0.42 }),
      carCount + parkedCount,
    );
    group.add(mesh);
    return mesh;
  });
  const wheelGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.2, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheels = new THREE.InstancedMesh(
    wheelGeo,
    new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.82 }),
    (carCount + parkedCount) * 4,
  );
  group.add(wheels);
  const plate = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.46, 0.12),
    new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.4 }),
    carCount + parkedCount,
  );
  group.add(plate);
  const lampMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.22, 0.1, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xf4f0d8, emissive: 0xfff2c4, emissiveIntensity: 0.25 }),
    (carCount + parkedCount) * 2,
  );
  const tailMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.2, 0.08, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x8a1515, emissive: 0x5a0808, emissiveIntensity: 0.35 }),
    (carCount + parkedCount) * 2,
  );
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
  }
  const cars: Car[] = [];
  for (let i = 0; i < carCount; i++) {
    const path = i % 4 === 0 ? ring : (paths[i % Math.max(1, paths.length)] ?? ring);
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
    });
  }

  const parkSpots: PathPoint[] = [];
  for (const sampleRoad of roadSamples) {
    if (parkSpots.length >= parkedCount) break;
    if (hashString(`${sampleRoad.x}:${sampleRoad.z}:park`) < 0.86) continue;
    const right = rightOf(sampleRoad.yaw);
    const x = sampleRoad.x + right.x * (sampleRoad.half + 2.35);
    const z = sampleRoad.z + right.z * (sampleRoad.half + 2.35);
    if (blockedSpot(x, z) || onCarriageway(roadSamples, x, z, 0.8)) continue;
    if (parkSpots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 7)) continue;
    parkSpots.push({ x, z, yaw: sampleRoad.yaw });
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
    });
  }

  const cyclists = Array.from({ length: cyclistCount }, (_, i) => ({
    path: paths[(i + 1) % Math.max(1, paths.length)] ?? ring,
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

  const walkPaths = paths.slice(0, 10);
  const pedestrians = Array.from({ length: pedCount }, (_, i) => ({
    path: walkPaths[i % Math.max(1, walkPaths.length)] ?? ring,
    dist: i * 4.2,
    speed: 1.05 + (i % 4) * 0.07,
    stand: i % 8 === 0,
    side: i % 2 === 0 ? 1 : -1,
    lane: 4.55,
    shirt: new THREE.Color().setHSL(hashString(`p${i}`), 0.22, 0.36),
  }));
  const bodyMesh = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.16, 0.56, 5, 8),
    new THREE.MeshStandardMaterial({ roughness: 0.68 }),
    pedCount,
  );
  bodyMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(pedCount * 3), 3);
  const headMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.105, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xd7a07c, roughness: 0.62 }),
    pedCount,
  );
  const legMesh = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.05, 0.36, 3, 6),
    new THREE.MeshStandardMaterial({ color: 0x2a3854, roughness: 0.7 }),
    pedCount * 2,
  );
  const armMesh = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.04, 0.28, 3, 6),
    new THREE.MeshStandardMaterial({ color: 0xd7a07c, roughness: 0.62 }),
    pedCount * 2,
  );
  group.add(bodyMesh, headMesh, legMesh, armMesh);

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
    if (path === ring) return p;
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
        const pace = blocked || playerNear ? car.speed * 0.18 : car.speed;
        car.dist += pace * step * 0.55;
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
      setMatrix(mesh, slot, car.x, y, car.z, car.yaw, car.pitch, scale);
      mesh.setColorAt(slot, car.color);
      setMatrix(glassMeshes[car.kind]!, slot, car.x, y, car.z, car.yaw, car.pitch, scale);
      const right = rightOf(car.yaw);
      const forward = { x: -Math.sin(car.yaw), z: -Math.cos(car.yaw) };
      for (let w = 0; w < 4; w++) {
        const side = w < 2 ? -0.78 : 0.78;
        const along = w % 2 === 0 ? 1.25 : -1.25;
        setMatrix(
          wheels,
          index * 4 + w,
          car.x + right.x * side + forward.x * along,
          y + 0.31,
          car.z + right.z * side + forward.z * along,
          car.yaw,
          car.pitch,
          scale,
        );
      }
      setMatrix(plate, index, car.x - forward.x * 2.05, y + 0.42, car.z - forward.z * 2.05, car.yaw + Math.PI, 0, scale);
      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? -0.55 : 0.55;
        setMatrix(lampMesh, index * 2 + s, car.x + right.x * side + forward.x * 2.0, y + 0.55, car.z + right.z * side + forward.z * 2.0, car.yaw, 0, scale);
        setMatrix(tailMesh, index * 2 + s, car.x + right.x * side - forward.x * 2.0, y + 0.55, car.z + right.z * side - forward.z * 2.0, car.yaw, 0, scale);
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
    plate.instanceMatrix.needsUpdate = true;
    lampMesh.instanceMatrix.needsUpdate = true;
    tailMesh.instanceMatrix.needsUpdate = true;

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
      const gait = swing * 0.62;
      setMatrix(bodyMesh, i, x, y + 0.98, z, base.yaw);
      bodyMesh.setColorAt(i, ped.shirt);
      setMatrix(headMesh, i, x, y + 1.62, z, base.yaw);
      setMatrix(legMesh, i * 2, x - 0.08, y + 0.4, z, base.yaw, gait);
      setMatrix(legMesh, i * 2 + 1, x + 0.08, y + 0.4, z, base.yaw, -gait);
      setMatrix(armMesh, i * 2, x - 0.23, y + 1.16, z, base.yaw, -gait * 0.85);
      setMatrix(armMesh, i * 2 + 1, x + 0.23, y + 1.16, z, base.yaw, gait * 0.85);
    });
    bodyMesh.instanceMatrix.needsUpdate = true;
    if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    legMesh.instanceMatrix.needsUpdate = true;
    armMesh.instanceMatrix.needsUpdate = true;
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
      const push = Math.min(0.09, (limit - dist) * 0.28);
      next = {
        ...next,
        x: next.x + (dx / dist) * push,
        z: next.z + (dz / dist) * push,
        speedMps: next.speedMps * 0.62,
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