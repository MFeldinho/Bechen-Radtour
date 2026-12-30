import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { mergeMeshesByMaterial } from "./merge";
import { createLitterBin, createParkBench, instanceLitterBins, registerBenchSpot } from "./bench";

/** OSM-Mittelinsel des Kreisverkehrs an der Kölner Straße. */
export const ROUNDABOUT_ISLAND = { x: 19.68, z: -13.03, radius: 6.6 };
export const ROUNDABOUT_INNER_R = 6.95;
export const ROUNDABOUT_OUTER_R = 13.4;
export const ROUNDABOUT_LANE_R = 10.15;
export const ROUNDABOUT_ISLAND_LIFT_M = 0.04;
export const DONKEY_SCALE = 2.05;
export const DONKEY_CAP_LENGTH_M = 4.72;
export const DONKEY_CAP_WIDTH_M = 2.32;
/** Bis R6 ausgeblendet: die Ortstafel steht schief. Ein Schalter blendet Tafel, Pfosten und Liste aus. */
export const SHOW_TOWN_SIGNS = false;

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

function leafBlade(length: number, width: number, yaw: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const leaf = new THREE.SphereGeometry(1, 5, 3);
  leaf.scale(length, 0.012, width);
  leaf.rotateY(yaw);
  leaf.rotateZ(0.18);
  leaf.translate(x, y, z);
  return leaf;
}

function groundCoverGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const soil = new THREE.CylinderGeometry(0.42, 0.48, 0.035, 10);
  soil.translate(0, 0.018, 0);
  parts.push(paintGeometry(soil, 0x3a4a28));
  for (let i = 0; i < 22; i++) {
    const ang = (i / 22) * Math.PI * 2 + (i % 3) * 0.17;
    const radius = 0.06 + (i % 5) * 0.07;
    parts.push(
      paintGeometry(
        leafBlade(0.22 + (i % 4) * 0.035, 0.055, ang, Math.cos(ang) * radius, 0.04 + (i % 3) * 0.012, Math.sin(ang) * radius),
        i % 3 === 0 ? 0x3d8a34 : i % 3 === 1 ? 0x2f6e2c : 0x245c24,
      ),
    );
  }
  const ready = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(ready, false);
  for (const part of parts) part.dispose();
  for (const part of ready) {
    if (!parts.includes(part)) part.dispose();
  }
  if (!merged) throw new Error("Bodendecker-Geometrie fehlt.");
  merged.computeVertexNormals();
  return merged;
}

function paintGeometry(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const color = new THREE.Color(hex);
  const count = geo.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

function flowerClusterGeometry(): THREE.BufferGeometry {
  const petal = new THREE.SphereGeometry(0.045, 7, 5);
  petal.scale(1.15, 0.42, 0.85);
  const parts: THREE.BufferGeometry[] = [];
  const leafTones = [0x2f6a2c, 0x3a7a32, 0x275828, 0x458a38];
  const bloomTones = [0xd43348, 0xf0c43a, 0xe06832, 0xc44a8a, 0xf07888, 0xf2efe4];
  const soil = new THREE.CylinderGeometry(0.42, 0.48, 0.05, 12);
  soil.translate(0, 0.025, 0);
  parts.push(paintGeometry(soil, 0x3a4a28));
  for (let i = 0; i < 34; i++) {
    const ang = (i / 34) * Math.PI * 2 + 0.18;
    const radius = 0.07 + (i % 6) * 0.058;
    parts.push(
      paintGeometry(
        leafBlade(0.22 + (i % 4) * 0.032, 0.062, ang, Math.cos(ang) * radius, 0.048 + (i % 3) * 0.012, Math.sin(ang) * radius),
        leafTones[i % leafTones.length]!,
      ),
    );
  }
  for (let bloom = 0; bloom < 16; bloom++) {
    const ox = Math.cos(bloom * 2.05) * (0.08 + (bloom % 4) * 0.07);
    const oz = Math.sin(bloom * 2.05) * (0.07 + (bloom % 3) * 0.062);
    const height = 0.16 + (bloom % 3) * 0.03;
    const stem = new THREE.CylinderGeometry(0.008, 0.012, height, 5);
    stem.translate(ox, height * 0.5 + 0.03, oz);
    parts.push(paintGeometry(stem, 0x2f6a2c));
    for (let i = 0; i < 6; i++) {
      const copy = petal.clone();
      const ang = (i / 6) * Math.PI * 2 + bloom * 0.28;
      copy.rotateY(ang);
      copy.rotateZ(-0.35);
      copy.translate(ox + Math.cos(ang) * 0.028, height + 0.04, oz + Math.sin(ang) * 0.028);
      parts.push(paintGeometry(copy, bloomTones[bloom % bloomTones.length]!));
    }
    const heart = new THREE.SphereGeometry(0.016, 6, 5);
    heart.translate(ox, height + 0.046, oz);
    parts.push(paintGeometry(heart, 0xf0d060));
  }
  petal.dispose();
  const ready = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(ready, false);
  for (const part of parts) part.dispose();
  for (const part of ready) {
    if (!parts.includes(part)) part.dispose();
  }
  if (!merged) throw new Error("Blüten-Geometrie fehlt.");
  merged.computeVertexNormals();
  return merged;
}

function addBone(
  group: THREE.Group,
  material: THREE.Material,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  radiusA: number,
  radiusB: number,
): void {
  const dir = new THREE.Vector3(bx - ax, by - ay, bz - az);
  const len = Math.max(0.02, dir.length());
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusB, radiusA, len, 8), material);
  mesh.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  group.add(mesh);
}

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
  island.position.set(x, top + ROUNDABOUT_ISLAND_LIFT_M, z);

  const lawn = new THREE.Mesh(
    new THREE.CylinderGeometry(ROUNDABOUT_ISLAND.radius - 0.15, ROUNDABOUT_ISLAND.radius - 0.15, 0.1, 40),
    new THREE.MeshStandardMaterial({ color: 0x3d7a34, roughness: 0.94 }),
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
    new THREE.CylinderGeometry(3.15, 3.28, 0.16, 28),
    new THREE.MeshStandardMaterial({ color: 0x3a5a2c, roughness: 0.9 }),
  );
  bed.position.y = 0.16;
  bed.receiveShadow = true;
  island.add(bed);

  const coverMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, vertexColors: true });
  const cover = new THREE.InstancedMesh(groundCoverGeometry(), coverMat, 22);
  const flowerGeo = flowerClusterGeometry();
  const blooms = new THREE.InstancedMesh(
    flowerGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, vertexColors: true }),
    22,
  );
  cover.userData.keepBatch = true;
  blooms.userData.keepBatch = true;
  const bloomDummy = new THREE.Object3D();
  for (let i = 0; i < 22; i++) {
    const ang = (i / 22) * Math.PI * 2 + (i % 2) * 0.12;
    const radius = 2.85 + (i % 4) * 0.28;
    bloomDummy.position.set(Math.cos(ang) * radius, 0.18, Math.sin(ang) * radius);
    bloomDummy.scale.set(1.55 + (i % 3) * 0.1, 1.05, 1.42 + ((i + 1) % 2) * 0.08);
    bloomDummy.rotation.set(0.02, ang * 0.7, 0.01);
    bloomDummy.updateMatrix();
    cover.setMatrixAt(i, bloomDummy.matrix);
    bloomDummy.position.set(Math.cos(ang) * radius, 0.2, Math.sin(ang) * radius);
    bloomDummy.scale.set(1.12 + (i % 3) * 0.06, 1.05, 1.08);
    bloomDummy.rotation.set(0, ang, 0);
    bloomDummy.updateMatrix();
    blooms.setMatrixAt(i, bloomDummy.matrix);
  }
  cover.count = 22;
  cover.instanceMatrix.needsUpdate = true;
  blooms.instanceMatrix.needsUpdate = true;
  island.add(cover, blooms);

  const brick = brickMaterial();
  const bronze = new THREE.MeshStandardMaterial({
    color: 0x8a6840,
    metalness: 0.46,
    roughness: 0.48,
    envMapIntensity: 0.7,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2118, metalness: 0.28, roughness: 0.55 });

  const statue = new THREE.Group();
  const approachX = 5 - x;
  const approachZ = 24 - z;
  // Sockel und Esel teilen dieselbe Drehung, damit die Hufe auf der Platte bleiben.
  statue.rotation.y = Math.atan2(-approachZ, approachX) + Math.PI * 0.5;
  island.add(statue);

  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.72, 2.15), brick);
  pedestal.position.set(0, 0.44, 0);
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  statue.add(pedestal);
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(DONKEY_CAP_LENGTH_M, 0.08, DONKEY_CAP_WIDTH_M),
    new THREE.MeshStandardMaterial({ color: 0x8d8478, roughness: 0.72 }),
  );
  cap.position.set(0, 0.84, 0);
  statue.add(cap);
  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(0.86, 0.26, 0.035),
    new THREE.MeshStandardMaterial({ color: 0xc9b48a, metalness: 0.55, roughness: 0.35 }),
  );
  plaque.position.set(0, 0.46, 1.1);
  statue.add(plaque);

  const donkey = new THREE.Group();
  donkey.position.y = 0.88;
  donkey.scale.setScalar(DONKEY_SCALE);

  const volume = (rx: number, ry: number, rz: number, px: number, py: number, pz: number, material: THREE.Material = bronze) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), material);
    mesh.scale.set(rx, ry, rz);
    mesh.position.set(px, py, pz);
    mesh.castShadow = true;
    return mesh;
  };
  const muzzle = new THREE.MeshStandardMaterial({
    color: 0xc4a882,
    metalness: 0.22,
    roughness: 0.52,
  });

  // Breiterer Rumpf und schmalerer Hals, damit die Draufsicht Kopf, Hals und Tonne trennt.
  donkey.add(
    volume(0.74, 0.32, 0.34, -0.02, 1.18, 0),
    volume(0.24, 0.28, 0.3, 0.56, 1.22, 0),
    volume(0.28, 0.32, 0.32, -0.6, 1.2, 0),
    volume(0.34, 0.14, 0.26, -0.02, 0.92, 0),
    volume(0.18, 0.18, 0.16, 0.78, 1.36, 0),
    volume(0.16, 0.18, 0.15, 0.96, 1.52, 0),
  );

  addBone(donkey, bronze, 0.68, 1.34, 0, 1.1, 1.7, 0, 0.16, 0.13);
  donkey.add(
    volume(0.24, 0.18, 0.16, 1.22, 1.78, 0),
    volume(0.16, 0.12, 0.13, 1.42, 1.68, 0, muzzle),
    volume(0.1, 0.09, 0.1, 1.58, 1.64, 0, muzzle),
  );

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.03, 0.05), dark);
  stripe.position.set(-0.04, 1.42, 0);
  donkey.add(stripe);
  const mane = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.36, 0.08), dark);
  mane.position.set(0.92, 1.58, 0);
  mane.rotation.z = -0.55;
  donkey.add(mane);

  const nostrilL = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), dark);
  nostrilL.position.set(1.64, 1.62, 0.05);
  const nostrilR = nostrilL.clone();
  nostrilR.position.z = -0.05;
  donkey.add(nostrilL, nostrilR);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.26, 4, 8), bronze);
    ear.scale.set(1.02, 1, 0.46);
    ear.position.set(1.2, 2.0, side * 0.12);
    ear.rotation.z = -0.08;
    ear.rotation.x = side * 0.16;
    ear.castShadow = true;
    donkey.add(ear);
    const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.16, 4, 8), dark);
    inner.scale.set(1.0, 1, 0.28);
    inner.position.set(1.21, 1.99, side * 0.12);
    inner.rotation.z = -0.08;
    inner.rotation.x = side * 0.16;
    donkey.add(inner);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), dark);
    eye.position.set(1.3, 1.8, side * 0.14);
    donkey.add(eye);
  }

  addBone(donkey, bronze, -0.92, 1.28, 0, -1.78, 0.82, 0.04, 0.055, 0.032);
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), dark);
  tuft.scale.set(0.7, 1.45, 0.5);
  tuft.position.set(-1.88, 0.68, 0.04);
  donkey.add(tuft);

  for (const side of [-1, 1] as const) {
    const frontHip: [number, number, number] = [0.46, 0.92, side * 0.22];
    const frontKnee: [number, number, number] = [0.56, 0.5, side * 0.3];
    const frontHoof: [number, number, number] = [0.6, 0.05, side * 0.34];
    const rearHip: [number, number, number] = [-0.52, 0.92, side * 0.22];
    const rearKnee: [number, number, number] = [-0.64, 0.5, side * 0.32];
    const rearHoof: [number, number, number] = [-0.7, 0.05, side * 0.36];
    for (const [hip, knee, hoof] of [
      [frontHip, frontKnee, frontHoof],
      [rearHip, rearKnee, rearHoof],
    ] as const) {
      addBone(donkey, bronze, hip[0], hip[1], hip[2], knee[0], knee[1], knee[2], 0.15, 0.11);
      addBone(donkey, bronze, knee[0], knee[1], knee[2], hoof[0], hoof[1] + 0.08, hoof[2], 0.11, 0.08);
      const hoofMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.16), dark);
      hoofMesh.position.set(hoof[0], hoof[1], hoof[2]);
      donkey.add(hoofMesh);
    }
  }

  const hoofLocals = [
    [0.6, 0.05, 0.34],
    [0.6, 0.05, -0.34],
    [-0.7, 0.05, 0.36],
    [-0.7, 0.05, -0.36],
  ] as const;
  statue.add(donkey);
  island.updateMatrixWorld(true);
  const hoofWorld = hoofLocals.map(([hx, hy, hz]) => {
    const point = new THREE.Vector3(hx, hy, hz);
    donkey.localToWorld(point);
    return { x: point.x, y: point.y, z: point.z };
  });
  mergeMeshesByMaterial(donkey);
  statue.updateMatrixWorld(true);
  const statueYaw = statue.rotation.y;
  const statueCos = Math.cos(statueYaw);
  const statueSin = Math.sin(statueYaw);
  let halfLength = 0;
  let halfWidth = 0;
  let statueTop = -Infinity;
  statue.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.geometry?.attributes?.position) return;
    const pos = node.geometry.attributes.position;
    node.updateWorldMatrix(true, false);
    const e = node.matrixWorld.elements;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const wx = e[0] * px + e[4] * py + e[8] * pz + e[12];
      const wy = e[1] * px + e[5] * py + e[9] * pz + e[13];
      const wz = e[2] * px + e[6] * py + e[10] * pz + e[14];
      const dx = wx - island.position.x;
      const dz = wz - island.position.z;
      const lx = dx * statueCos - dz * statueSin;
      const lz = dx * statueSin + dz * statueCos;
      halfLength = Math.max(halfLength, Math.abs(lx));
      halfWidth = Math.max(halfWidth, Math.abs(lz));
      statueTop = Math.max(statueTop, wy);
    }
  });
  root.add(island);
  root.userData.donkey = {
    scale: DONKEY_SCALE,
    capLength: DONKEY_CAP_LENGTH_M,
    capWidth: DONKEY_CAP_WIDTH_M,
    capTop: island.position.y + 0.88,
    yaw: statue.rotation.y,
    origin: { x: island.position.x, z: island.position.z },
    hooves: hoofWorld,
    halfLength,
    halfWidth,
    height: statueTop - y,
    maxLength: 8.2,
    maxWidth: 2.1,
    maxHeight: 5.4,
    maxSnout: 3.9,
  };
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
  const stone = new THREE.MeshStandardMaterial({ color: 0xb7aa96, roughness: 0.84, metalness: 0.02 });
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
  canvas.width = 776;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#f5d000";
    ctx.fillRect(0, 0, 776, 384);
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
  const boardGeo = new THREE.BoxGeometry(1.85, 0.92, 0.06);
  const boardUv = boardGeo.getAttribute("uv");
  const artU = 768 / 776;
  if (boardUv) {
    for (let face = 0; face < 6; face++) {
      for (let i = 0; i < 4; i++) {
        const index = face * 4 + i;
        if (face < 4) boardUv.setXY(index, 772 / 776, 0.5);
        else boardUv.setX(index, boardUv.getX(index) * artU);
      }
    }
    boardUv.needsUpdate = true;
  }
  boardGeo.clearGroups();
  const board = new THREE.Mesh(boardGeo, new THREE.MeshStandardMaterial({ map, roughness: 0.42 }));
  board.position.set(0.78, 2.28, 0);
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

function addChurchHill(
  root: THREE.Group,
  sample: (x: number, z: number) => number,
  surface: (x: number, z: number) => number = sample,
): void {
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
    bench.position.set(bx, sample(bx, bz) + 0.05, bz);
    bench.rotation.y = yaw;
    root.add(bench);
    registerBenchSpot(bx, bz);
    const bin = createLitterBin();
    const binX = bx + Math.cos(yaw) * 1.35;
    const binZ = bz - Math.sin(yaw) * 1.35;
    bin.position.set(binX, surface(binX, binZ), binZ);
    bin.rotation.y = yaw + Math.PI * 0.5;
    root.add(bin);
  }
}

export function createLandmarks(
  sample: (x: number, z: number) => number,
  surface: (x: number, z: number) => number = sample,
): THREE.Group {
  const root = new THREE.Group();
  addDonkey(root, ROUNDABOUT_ISLAND.x, sample(ROUNDABOUT_ISLAND.x, ROUNDABOUT_ISLAND.z), ROUNDABOUT_ISLAND.z, sample);
  addChurch(root, sample);
  addChurchHill(root, sample, surface);
  const churchBenches: { x: number; y: number; z: number }[] = [];
  for (const [bx, bz] of [
    [-112, -20],
    [-128, -28],
    [-108, -30],
  ] as const) {
    churchBenches.push({ x: bx, y: sample(bx, bz) + 0.05, z: bz });
  }
  root.userData.churchBenches = churchBenches;

  const townSigns: { x: number; y: number; z: number; yaw: number }[] = SHOW_TOWN_SIGNS
    ? [
        { x: 11.4, y: surface(11.4, 16.5), z: 16.5, yaw: 0.18 },
        { x: 34.5, y: surface(34.5, -28.5), z: -28.5, yaw: Math.PI + 0.35 },
      ]
    : [];
  for (const spot of townSigns) {
    const sign = makeTownSign();
    sign.position.set(spot.x, spot.y, spot.z);
    sign.rotation.y = spot.yaw;
    root.add(sign);
  }
  mergeMeshesByMaterial(root);
  instanceLitterBins(root);
  root.userData.townSigns = townSigns;
  return root;
}

export function eselCheckpointRing(): { x: number; z: number } {
  return { x: 8.4, z: 14.2 };
}
