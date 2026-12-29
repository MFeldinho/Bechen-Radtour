import * as THREE from "three";
import { mergeMeshesByMaterial } from "./merge";
import { createLitterBin, createParkBench, registerBenchSpot } from "./bench";

/** OSM-Mittelinsel des Kreisverkehrs an der Kölner Straße. */
export const ROUNDABOUT_ISLAND = { x: 19.68, z: -13.03, radius: 6.6 };
export const ROUNDABOUT_INNER_R = 6.95;
export const ROUNDABOUT_OUTER_R = 13.4;
export const ROUNDABOUT_LANE_R = 10.15;

/** Odenthaler Straße vor St. Antonius, OSM-Mittellinie. */
export const CHURCH_STREET: [number, number][] = [
  [-157.514, 9.116],
  [-132.33, 3.732],
  [-101.186, 0.492],
  [-78.054, -2.943],
  [-70.994, -4.77],
  [-64.937, -6.622],
];
export const CHURCH_WALL_OFFSET_M = 5.85;

const CHURCH_TOWER = { x: -136.14, z: -16.08, half: 4.05, height: 42.75 };

function brickMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Ziegel-Canvas fehlt.");
  }
  ctx.fillStyle = "#8d4a38";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#a35a44";
  const brickW = 62;
  const brickH = 26;
  for (let row = 0; row < 10; row++) {
    const offset = row % 2 === 0 ? 0 : brickW * 0.5;
    for (let col = -1; col < 6; col++) {
      ctx.fillRect(col * brickW + offset + 2, row * brickH + 2, brickW - 4, brickH - 4);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.2, 1.4);
  return new THREE.MeshStandardMaterial({ map, roughness: 0.82, metalness: 0.02 });
}

function addDonkey(root: THREE.Group, x: number, y: number, z: number, sample: (x: number, z: number) => number): void {
  const island = new THREE.Group();
  let top = y;
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    top = Math.max(top, sample(x + Math.cos(ang) * (ROUNDABOUT_ISLAND.radius - 0.2), z + Math.sin(ang) * (ROUNDABOUT_ISLAND.radius - 0.2)));
  }
  island.position.set(x, top + 0.05, z);

  const lawn = new THREE.Mesh(
    new THREE.CylinderGeometry(ROUNDABOUT_ISLAND.radius - 0.15, ROUNDABOUT_ISLAND.radius - 0.15, 0.1, 40),
    new THREE.MeshStandardMaterial({ color: 0x465338, roughness: 0.94 }),
  );
  lawn.position.y = 0.08;
  lawn.receiveShadow = true;
  island.add(lawn);

  const curb = new THREE.Mesh(
    new THREE.TorusGeometry(ROUNDABOUT_ISLAND.radius - 0.22, 0.16, 8, 40),
    new THREE.MeshStandardMaterial({ color: 0xcfc8bc, roughness: 0.7 }),
  );
  curb.rotation.x = Math.PI / 2;
  curb.position.y = 0.16;
  curb.castShadow = true;
  curb.receiveShadow = true;
  island.add(curb);

  const bed = new THREE.Mesh(
    new THREE.CylinderGeometry(2.35, 2.45, 0.16, 28),
    new THREE.MeshStandardMaterial({ color: 0x4c5c38, roughness: 0.9 }),
  );
  bed.position.y = 0.16;
  bed.receiveShadow = true;
  island.add(bed);

  const bloomColors = [0xd94b5a, 0xf0c43a, 0xf4f0e4, 0xc45ad0, 0xe87838, 0x6aa0e0];
  const bloomMats = bloomColors.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.52 }));
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f6a34, roughness: 0.86 });
  const bloomMeshes = bloomMats.map(
    (mat) => new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6), mat, 3),
  );
  const leaves = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 6, 5), leafMat, 18);
  const bloomDummy = new THREE.Object3D();
  const bloomCounts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + 0.2;
    const radius = 2.55 + (i % 3) * 0.38;
    const slot = i % bloomMats.length;
    bloomDummy.position.set(Math.cos(ang) * radius, 0.3, Math.sin(ang) * radius);
    bloomDummy.scale.setScalar(1);
    bloomDummy.updateMatrix();
    bloomMeshes[slot]!.setMatrixAt(bloomCounts[slot]!, bloomDummy.matrix);
    bloomCounts[slot] = bloomCounts[slot]! + 1;
    bloomDummy.position.y = 0.2;
    bloomDummy.scale.set(1.3, 0.45, 1.1);
    bloomDummy.updateMatrix();
    leaves.setMatrixAt(i, bloomDummy.matrix);
  }
  bloomMeshes.forEach((mesh, i) => {
    mesh.count = bloomCounts[i]!;
    mesh.instanceMatrix.needsUpdate = true;
    island.add(mesh);
  });
  leaves.instanceMatrix.needsUpdate = true;
  island.add(leaves);

  const donkey = new THREE.Group();
  const approachX = 5 - x;
  const approachZ = 24 - z;
  donkey.rotation.y = Math.atan2(-approachZ, approachX);
  donkey.scale.setScalar(2.35);

  const brick = brickMaterial();
  const bronze = new THREE.MeshStandardMaterial({
    color: 0xc4924c,
    metalness: 0.82,
    roughness: 0.28,
    envMapIntensity: 1.25,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, metalness: 0.65, roughness: 0.42 });

  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.92, 1.12), brick);
  pedestal.position.set(0, 0.62, 0);
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  donkey.add(pedestal);
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(1.86, 0.08, 1.24),
    new THREE.MeshStandardMaterial({ color: 0xb7aa98, roughness: 0.7 }),
  );
  cap.position.set(0, 1.1, 0);
  donkey.add(cap);
  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.26, 0.035),
    new THREE.MeshStandardMaterial({ color: 0xc9b48a, metalness: 0.55, roughness: 0.35 }),
  );
  plaque.position.set(0, 0.64, 0.58);
  donkey.add(plaque);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.86, 8, 14), bronze);
  body.rotation.z = Math.PI / 2;
  body.position.set(-0.02, 1.62, 0);
  body.castShadow = true;
  donkey.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), bronze);
  belly.scale.set(1.15, 0.7, 0.82);
  belly.position.set(-0.02, 1.5, 0);
  donkey.add(belly);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.62, 12), bronze);
  neck.position.set(0.52, 1.92, 0);
  neck.rotation.z = -0.82;
  neck.castShadow = true;
  donkey.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), bronze);
  head.scale.set(1.35, 0.86, 0.8);
  head.position.set(0.92, 2.16, 0);
  head.castShadow = true;
  donkey.add(head);
  const muzzle = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.24, 6, 10), bronze);
  muzzle.rotation.z = Math.PI / 2;
  muzzle.position.set(1.22, 2.02, 0);
  donkey.add(muzzle);
  const nostrilL = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), dark);
  nostrilL.position.set(1.36, 2.04, 0.035);
  const nostrilR = nostrilL.clone();
  nostrilR.position.z = -0.035;
  donkey.add(nostrilL, nostrilR);
  const mane = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.38, 4, 8), bronze);
  mane.position.set(0.56, 2.18, 0);
  mane.rotation.z = -0.62;
  donkey.add(mane);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.58, 8), bronze);
    ear.position.set(0.8, 2.52, side * 0.13);
    ear.rotation.z = -0.28;
    ear.rotation.x = side * 0.42;
    ear.castShadow = true;
    donkey.add(ear);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.32, 6), dark);
    inner.position.set(0.82, 2.44, side * 0.12);
    inner.rotation.z = -0.28;
    inner.rotation.x = side * 0.42;
    donkey.add(inner);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), dark);
    eye.position.set(1.04, 2.18, side * 0.11);
    donkey.add(eye);
  }

  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.014, 0.55, 8), bronze);
  tail.position.set(-0.7, 1.42, 0);
  tail.rotation.z = 0.85;
  donkey.add(tail);
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), bronze);
  tuft.scale.set(0.7, 1.15, 0.7);
  tuft.position.set(-0.9, 1.18, 0);
  donkey.add(tuft);

  for (const [lx, lz] of [
    [-0.32, -0.14],
    [-0.32, 0.14],
    [0.3, -0.14],
    [0.3, 0.14],
  ] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.52, 10), bronze);
    leg.position.set(lx, 1.4, lz);
    leg.castShadow = true;
    donkey.add(leg);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.055, 8), dark);
    hoof.position.set(lx, 1.15, lz);
    donkey.add(hoof);
  }

  mergeMeshesByMaterial(donkey);
  island.add(donkey);
  root.add(island);
}

function makeClockTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Uhr-Canvas fehlt.");
  }
  ctx.fillStyle = "#f4efe4";
  ctx.beginPath();
  ctx.arc(128, 128, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#2a2c30";
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.strokeStyle = "#3a3d42";
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(ang) * 92, 128 + Math.sin(ang) * 92);
    ctx.lineTo(128 + Math.cos(ang) * 108, 128 + Math.sin(ang) * 108);
    ctx.stroke();
  }
  ctx.strokeStyle = "#1c1e22";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(128, 62);
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 128);
  ctx.lineTo(176, 148);
  ctx.stroke();
  ctx.fillStyle = "#1c1e22";
  ctx.beginPath();
  ctx.arc(128, 128, 7, 0, Math.PI * 2);
  ctx.fill();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function pointedArch(width: number, height: number, depth: number, material: THREE.Material): THREE.Mesh {
  const shape = new THREE.Shape();
  const half = width * 0.5;
  shape.moveTo(-half, 0);
  shape.lineTo(-half, height * 0.58);
  shape.quadraticCurveTo(-half, height * 0.92, 0, height);
  shape.quadraticCurveTo(half, height * 0.92, half, height * 0.58);
  shape.lineTo(half, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  return mesh;
}

function addChurch(root: THREE.Group, sample: (x: number, z: number) => number): void {
  const ground = sample(CHURCH_TOWER.x, CHURCH_TOWER.z);
  const stone = new THREE.MeshStandardMaterial({ color: 0xcfc3b0, roughness: 0.82, metalness: 0.02 });
  const recess = new THREE.MeshStandardMaterial({ color: 0x2a3036, roughness: 0.45, metalness: 0.08 });
  const slate = new THREE.MeshStandardMaterial({ color: 0x4a5560, roughness: 0.52, metalness: 0.08 });
  const gold = new THREE.MeshStandardMaterial({
    color: 0xe0bc55,
    metalness: 0.88,
    roughness: 0.24,
    emissive: 0x6a5010,
    emissiveIntensity: 0.28,
    envMapIntensity: 1.15,
  });
  const clockMap = makeClockTexture();
  const clockMat = new THREE.MeshStandardMaterial({ map: clockMap, roughness: 0.4, metalness: 0.05 });

  const church = new THREE.Group();
  church.position.set(CHURCH_TOWER.x, ground, CHURCH_TOWER.z);

  const clockY = CHURCH_TOWER.height * 0.52;
  const faceDirs: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [0.78, 0.62],
  ];
  for (const [nx, nz] of faceDirs) {
    const len = Math.hypot(nx, nz) || 1;
    const yaw = Math.atan2(nx / len, nz / len);
    const clock = new THREE.Mesh(new THREE.CircleGeometry(1.35, 28), clockMat);
    clock.position.set((nx / len) * (CHURCH_TOWER.half + 0.06), clockY, (nz / len) * (CHURCH_TOWER.half + 0.06));
    clock.rotation.y = yaw;
    church.add(clock);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.07, 8, 28), stone);
    ring.position.copy(clock.position);
    ring.rotation.y = yaw;
    church.add(ring);
  }

  const portal = pointedArch(1.35, 2.55, 0.16, recess);
  portal.position.set(CHURCH_TOWER.half + 0.02, 0.15, -0.68);
  portal.rotation.y = Math.PI / 2;
  church.add(portal);
  const portalFrame = pointedArch(1.62, 2.82, 0.08, stone);
  portalFrame.position.set(CHURCH_TOWER.half - 0.02, 0.08, -0.81);
  portalFrame.rotation.y = Math.PI / 2;
  church.add(portalFrame);

  for (const side of [-1.15, 1.15]) {
    const lancet = pointedArch(0.42, 1.35, 0.08, recess);
    lancet.position.set(CHURCH_TOWER.half + 0.03, 4.4, side - 0.21);
    lancet.rotation.y = Math.PI / 2;
    church.add(lancet);
  }

  const spireCap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.55, 8), slate);
  spireCap.position.set(0, CHURCH_TOWER.height + 0.15, 0);
  church.add(spireCap);

  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.35, 0.16), gold);
  crossV.position.set(0, CHURCH_TOWER.height + 1.45, 0);
  crossV.castShadow = true;
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.16, 0.16), gold);
  crossH.position.set(0, CHURCH_TOWER.height + 1.85, 0);
  crossH.castShadow = true;
  church.add(crossV, crossH);

  const wallA = { x: -108.93, z: -10.69 };
  const wallB = { x: -104.61, z: -23.58 };
  const wallDx = wallB.x - wallA.x;
  const wallDz = wallB.z - wallA.z;
  const wallLen = Math.hypot(wallDx, wallDz) || 1;
  const outX = -wallDz / wallLen;
  const outZ = wallDx / wallLen;
  const wallYaw = Math.atan2(outX, outZ);
  const naveGround = sample(-106.8, -17.1);
  const placeOnWall = (t: number, y: number, mesh: THREE.Mesh) => {
    mesh.position.set(wallA.x + wallDx * t + outX * 0.12, naveGround + y, wallA.z + wallDz * t + outZ * 0.12);
    mesh.rotation.y = wallYaw;
    root.add(mesh);
  };
  placeOnWall(0.5, 0.12, pointedArch(1.55, 2.9, 0.16, recess));
  placeOnWall(0.22, 3.15, pointedArch(0.72, 2.15, 0.1, recess));
  placeOnWall(0.78, 3.15, pointedArch(0.72, 2.15, 0.1, recess));

  mergeMeshesByMaterial(church);
  root.add(church);
}

function makeTownSign(): THREE.Group {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.05, 2.55, 8),
    new THREE.MeshStandardMaterial({ color: 0x6b7076, metalness: 0.4, roughness: 0.4 }),
  );
  pole.position.y = 1.28;
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#f5d000";
    ctx.fillRect(0, 0, 768, 384);
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 18;
    ctx.strokeRect(12, 12, 744, 360);
    ctx.fillStyle = "#111";
    ctx.textAlign = "center";
    ctx.font = "bold 128px sans-serif";
    ctx.fillText("Bechen", 384, 168);
    ctx.font = "bold 64px sans-serif";
    ctx.fillText("Gemeinde Kürten", 384, 272);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.85, 0.92, 0.06),
    [
      new THREE.MeshStandardMaterial({ color: 0xf5d000, roughness: 0.45 }),
      new THREE.MeshStandardMaterial({ color: 0xf5d000, roughness: 0.45 }),
      new THREE.MeshStandardMaterial({ color: 0xf5d000, roughness: 0.45 }),
      new THREE.MeshStandardMaterial({ color: 0xf5d000, roughness: 0.45 }),
      new THREE.MeshStandardMaterial({ map, roughness: 0.42 }),
      new THREE.MeshStandardMaterial({ map, roughness: 0.42 }),
    ],
  );
  board.position.y = 2.28;
  group.add(pole, board);
  group.traverse((node) => {
    if (node instanceof THREE.Mesh) node.castShadow = true;
  });
  return group;
}

function stoneTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Naturstein-Canvas fehlt.");
  ctx.fillStyle = "#6f675c";
  ctx.fillRect(0, 0, 256, 256);
  const tones = ["#8a8074", "#7a7166", "#95897a", "#655e54", "#a39888"];
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    const shift = row % 2 === 0 ? 0 : 18;
    for (let col = -1; col < 7; col++) {
      ctx.fillStyle = tones[(row * 3 + col + 8) % tones.length]!;
      ctx.fillRect(col * 42 + shift + 2, y + 2, 38, 28);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.4, 1.2);
  return map;
}

function addStairFlight(
  root: THREE.Group,
  sample: (x: number, z: number) => number,
  bottom: { x: number; z: number },
  top: { x: number; z: number },
  tread: THREE.Material,
  riser: THREE.Material,
  rail: THREE.Material,
): void {
  const steps = 16;
  const dx = top.x - bottom.x;
  const dz = top.z - bottom.z;
  const yaw = Math.atan2(dx, dz);
  const width = 3.1;
  const dummy = new THREE.Object3D();
  const treads = new THREE.InstancedMesh(new THREE.BoxGeometry(width, 0.16, 0.72), tread, steps);
  const rises = new THREE.InstancedMesh(new THREE.BoxGeometry(width, 1, 0.12), riser, steps);
  let prevY = sample(bottom.x, bottom.z);
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const sx = bottom.x + dx * t;
    const sz = bottom.z + dz * t;
    const ground = sample(sx, sz);
    const treadY = Math.max(ground + 0.05, prevY + 0.11);
    dummy.position.set(sx, treadY, sz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    treads.setMatrixAt(i, dummy.matrix);
    const rise = Math.max(0.12, treadY - prevY);
    dummy.position.set(sx - (dx / steps) * 0.42, treadY - rise * 0.5, sz - (dz / steps) * 0.42);
    dummy.scale.set(1, rise, 1);
    dummy.updateMatrix();
    rises.setMatrixAt(i, dummy.matrix);
    prevY = treadY;
  }
  treads.castShadow = true;
  treads.receiveShadow = true;
  treads.instanceMatrix.needsUpdate = true;
  rises.castShadow = false;
  rises.receiveShadow = true;
  rises.instanceMatrix.needsUpdate = true;
  root.add(treads, rises);
  const posts: { x: number; y: number; z: number }[] = [];
  for (const side of [-1.62, 1.62]) {
    const cheekLen = Math.hypot(dx, dz);
    const mx = (bottom.x + top.x) * 0.5 + Math.cos(yaw) * side;
    const mz = (bottom.z + top.z) * 0.5 - Math.sin(yaw) * side;
    const low = sample(bottom.x, bottom.z);
    const high = sample(top.x, top.z);
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.28, Math.max(0.7, high - low + 0.45), cheekLen), riser);
    cheek.position.set(mx, (low + high) * 0.5 + 0.1, mz);
    cheek.rotation.y = yaw;
    cheek.castShadow = true;
    cheek.receiveShadow = true;
    root.add(cheek);
    for (let i = 0; i <= steps; i += 2) {
      const t = i / steps;
      const sx = bottom.x + dx * t + Math.cos(yaw) * side;
      const sz = bottom.z + dz * t - Math.sin(yaw) * side;
      posts.push({ x: sx, y: sample(sx, sz) + 0.62, z: sz });
    }
  }
  const postMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 6), rail, Math.max(1, posts.length));
  posts.forEach((item, i) => {
    dummy.position.set(item.x, item.y, item.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postMesh.setMatrixAt(i, dummy.matrix);
  });
  postMesh.count = posts.length;
  postMesh.instanceMatrix.needsUpdate = true;
  root.add(postMesh);
}

export function churchStreetOffset(x: number, z: number, offset: number): { x: number; z: number } {
  let best = { x, z, dist: Number.POSITIVE_INFINITY, nx: 0, nz: -1 };
  for (let i = 1; i < CHURCH_STREET.length; i++) {
    const a = CHURCH_STREET[i - 1]!;
    const b = CHURCH_STREET[i]!;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / len2));
    const px = a[0] + dx * t;
    const pz = a[1] + dz * t;
    const dist = Math.hypot(x - px, z - pz);
    if (dist < best.dist) {
      const len = Math.hypot(dx, dz) || 1;
      let nx = dz / len;
      let nz = -dx / len;
      if (nz > 0) {
        nx = -nx;
        nz = -nz;
      }
      best = { x: px, z: pz, dist, nx, nz };
    }
  }
  return { x: best.x + best.nx * offset, z: best.z + best.nz * offset };
}

export function churchWallPolyline(): [number, number][] {
  return CHURCH_STREET.map(([x, z]) => {
    const p = churchStreetOffset(x, z, CHURCH_WALL_OFFSET_M);
    return [p.x, p.z];
  });
}

function addChurchHill(root: THREE.Group, sample: (x: number, z: number) => number): void {
  const stoneMap = stoneTexture();
  const stone = new THREE.MeshStandardMaterial({ map: stoneMap, color: 0xd2c6b4, roughness: 0.86 });
  const coping = new THREE.MeshStandardMaterial({ color: 0xcbbfae, roughness: 0.72 });
  const paving = new THREE.MeshStandardMaterial({ color: 0xcfc6b6, roughness: 0.82 });
  const rail = new THREE.MeshStandardMaterial({ color: 0x4d545c, metalness: 0.55, roughness: 0.35 });
  const plazaGeo = new THREE.CircleGeometry(16.2, 28);
  const plazaPos = plazaGeo.attributes.position;
  if (plazaPos) {
    for (let i = 0; i < plazaPos.count; i++) {
      const lx = plazaPos.getX(i);
      const lz = plazaPos.getY(i);
      plazaPos.setZ(i, sample(-120 + lx, -26 + lz) + 0.05 - sample(-120, -26));
    }
    plazaGeo.computeVertexNormals();
  }
  const plaza = new THREE.Mesh(plazaGeo, paving);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(-120, sample(-120, -26), -26);
  plaza.receiveShadow = true;
  root.add(plaza);

  const wallPts = churchWallPolyline();
  const stairGap = churchStreetOffset(-131.2, -1.24, CHURCH_WALL_OFFSET_M);
  const wallSegs: { x: number; y: number; z: number; yaw: number; h: number; d: number }[] = [];
  const capSegs: { x: number; y: number; z: number; yaw: number; d: number }[] = [];
  for (let i = 0; i < wallPts.length - 1; i++) {
    const a = wallPts[i]!;
    const b = wallPts[i + 1]!;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const steps = Math.max(1, Math.ceil(len / 3.4));
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const ax = a[0] + dx * t0;
      const az = a[1] + dz * t0;
      const bx = a[0] + dx * t1;
      const bz = a[1] + dz * t1;
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      if (Math.hypot(mx - stairGap.x, mz - stairGap.z) < 1.85) continue;
      const seg = Math.hypot(bx - ax, bz - az) || 1;
      const streetSide = churchStreetOffset(mx, mz, 3.4);
      const hillSide = churchStreetOffset(mx, mz, 8.2);
      const streetY = sample(streetSide.x, streetSide.z);
      const hillY = sample(hillSide.x, hillSide.z);
      const bottom = Math.min(streetY, hillY) - 0.7;
      const top = Math.max(hillY + 0.18, streetY + 1.55);
      const height = top - bottom;
      const yaw = Math.atan2(bx - ax, bz - az);
      wallSegs.push({ x: mx, y: bottom + height * 0.5, z: mz, yaw, h: height, d: seg + 0.55 });
      capSegs.push({ x: mx, y: top + 0.04, z: mz, yaw, d: seg + 0.62 });
    }
  }
  const wallDummy = new THREE.Object3D();
  if (wallSegs.length > 0) {
    const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(0.56, 1, 1), stone, wallSegs.length);
    wallSegs.forEach((item, i) => {
      wallDummy.position.set(item.x, item.y, item.z);
      wallDummy.rotation.set(0, item.yaw, 0);
      wallDummy.scale.set(1, item.h, item.d);
      wallDummy.updateMatrix();
      walls.setMatrixAt(i, wallDummy.matrix);
    });
    walls.castShadow = true;
    walls.receiveShadow = true;
    walls.instanceMatrix.needsUpdate = true;
    root.add(walls);
    const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.68, 0.12, 1), coping, capSegs.length);
    capSegs.forEach((item, i) => {
      wallDummy.position.set(item.x, item.y, item.z);
      wallDummy.rotation.set(0, item.yaw, 0);
      wallDummy.scale.set(1, 1, item.d);
      wallDummy.updateMatrix();
      caps.setMatrixAt(i, wallDummy.matrix);
    });
    caps.castShadow = false;
    caps.instanceMatrix.needsUpdate = true;
    root.add(caps);
  }

  const stairBottom = churchStreetOffset(-131.21, -1.24, 4.95);
  addStairFlight(root, sample, stairBottom, { x: -122.05, z: -7.01 }, coping, stone, rail);
  const eastBottom = churchStreetOffset(-96.4, -8.9, 4.95);
  addStairFlight(root, sample, eastBottom, { x: -108.2, z: -15.2 }, coping, stone, rail);

  const cross = new THREE.Group();
  const crossY = sample(-124.5, -18);
  cross.position.set(-124.5, crossY, -18);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 0.16), stone);
  post.position.y = 1.2;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.16), stone);
  arm.position.y = 1.85;
  cross.add(post, arm);
  root.add(cross);

  for (const [bx, bz, yaw] of [
    [-112, -20, 0.4],
    [-128, -28, -0.6],
    [-108, -30, 1.2],
  ] as const) {
    const bench = createParkBench();
    bench.position.set(bx, sample(bx, bz), bz);
    bench.rotation.y = yaw;
    root.add(bench);
    registerBenchSpot(bx, bz);
    const bin = createLitterBin();
    const binX = bx + Math.cos(yaw) * 1.35;
    const binZ = bz - Math.sin(yaw) * 1.35;
    bin.position.set(binX, sample(binX, binZ), binZ);
    root.add(bin);
  }
}

export function createLandmarks(sample: (x: number, z: number) => number): THREE.Group {
  const root = new THREE.Group();
  addDonkey(root, ROUNDABOUT_ISLAND.x, sample(ROUNDABOUT_ISLAND.x, ROUNDABOUT_ISLAND.z), ROUNDABOUT_ISLAND.z, sample);
  addChurch(root, sample);
  addChurchHill(root, sample);

  const signA = makeTownSign();
  const signAx = 11.4;
  const signAz = 16.5;
  signA.position.set(signAx, sample(signAx, signAz), signAz);
  signA.rotation.y = 0.18;
  root.add(signA);

  const signB = makeTownSign();
  const signBx = 34.5;
  const signBz = -28.5;
  signB.position.set(signBx, sample(signBx, signBz), signBz);
  signB.rotation.y = Math.PI + 0.35;
  root.add(signB);
  mergeMeshesByMaterial(root);
  return root;
}

export function eselCheckpointRing(): { x: number; z: number } {
  return { x: 8.4, z: 14.2 };
}
