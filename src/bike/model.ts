import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { RideState } from "../game/physics";
import { mergeMeshesByMaterial } from "../world/merge";
import { createRiderMaterials, faceHeadGeometry } from "../world/people";
import { WHEEL_CLEARANCE_M } from "../world/surface";
import {
  RIDER_GRIP_L,
  RIDER_GRIP_R,
  RIDER_LOWER_ARM_M,
  RIDER_SHOULDER_LOCAL_L,
  RIDER_SHOULDER_LOCAL_R,
  RIDER_UPPER_ARM_M,
  torsoPoint,
} from "./riderPose";

export const BIKE_WHEEL_RADIUS = 0.394;
export const BIKE_REAR_Z = 0.54;
export const BIKE_FRONT_Z = -0.62;
export const BIKE_WHEELBASE = BIKE_REAR_Z - BIKE_FRONT_Z;

export interface BikeRig {
  root: THREE.Group;
  update: (state: RideState, time: number, sample?: (x: number, z: number) => number) => void;
}

const scratchE = new THREE.Vector3();
const upAxis = new THREE.Vector3(0, 1, 0);

function gliderLocalFromLean(x: number, y: number, z: number): THREE.Vector3 {
  const px = x;
  const py = y - 2.22;
  const pz = z - 0.04;
  const c = Math.cos(-0.28);
  const s = Math.sin(-0.28);
  return new THREE.Vector3(px, py * c - pz * s, py * s + pz * c);
}

function tubeBetween(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material, radial = 12): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length() || 0.001;
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, radial), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

function createWheelRig(): THREE.Group {
  const wheel = new THREE.Group();
  const spinner = new THREE.Group();
  wheel.add(spinner);
  wheel.rotation.y = Math.PI / 2;
  wheel.userData.spinner = spinner;
  return wheel;
}

function wheelGeometry(material: THREE.Material, build: (spinner: THREE.Group) => void): THREE.BufferGeometry {
  const spinner = new THREE.Group();
  build(spinner);
  mergeMeshesByMaterial(spinner);
  let geometry: THREE.BufferGeometry | null = null;
  spinner.traverse((node) => {
    if (node instanceof THREE.Mesh && node.material === material) geometry = node.geometry;
  });
  if (!geometry) throw new Error("Radgeometrie fehlt.");
  return geometry;
}

function createWheelGeometry(rubber: THREE.Material, metal: THREE.Material, chrome: THREE.Material): {
  rubber: THREE.BufferGeometry;
  metal: THREE.BufferGeometry;
  chrome: THREE.BufferGeometry;
} {
  return {
    rubber: wheelGeometry(rubber, (spinner) => {
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.348, 0.046, 10, 24), rubber);
      spinner.add(tire);
      const knobs: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 24; i++) {
        const knob = new THREE.BoxGeometry(0.03, 0.02, 0.026);
        const ang = (i / 24) * Math.PI * 2;
        knob.rotateZ(ang);
        knob.translate(Math.cos(ang) * 0.392, Math.sin(ang) * 0.392, (i % 2 === 0 ? 1 : -1) * 0.014);
        knobs.push(knob);
      }
      spinner.add(new THREE.Mesh(mergeGeometries(knobs, false) ?? knobs[0]!, rubber));
      for (const geo of knobs) geo.dispose();
    }),
    metal: wheelGeometry(metal, (spinner) => {
      spinner.add(new THREE.Mesh(new THREE.TorusGeometry(0.312, 0.013, 8, 24), metal));
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.1, 10), metal);
      hub.rotation.x = Math.PI / 2;
      spinner.add(hub);
    }),
    chrome: wheelGeometry(chrome, (spinner) => {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.005, 16), chrome);
      disc.rotation.x = Math.PI / 2;
      spinner.add(disc);
      const spokes: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 16; i++) {
        const spoke = new THREE.CylinderGeometry(0.0016, 0.0016, 0.6, 4);
        spoke.rotateZ((i / 16) * Math.PI);
        spokes.push(spoke);
      }
      spinner.add(new THREE.Mesh(mergeGeometries(spokes, false) ?? spokes[0]!, chrome));
      for (const geo of spokes) geo.dispose();
    }),
  };
}

function createGlider(sail: THREE.Material, frame: THREE.Material, panel: THREE.Material): THREE.Group {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.78);
  shape.quadraticCurveTo(0.85, 0.62, 1.55, 0.12);
  shape.quadraticCurveTo(1.78, -0.22, 1.38, -0.72);
  shape.quadraticCurveTo(0.72, -0.98, 0, -0.62);
  shape.quadraticCurveTo(-0.72, -0.98, -1.38, -0.72);
  shape.quadraticCurveTo(-1.78, -0.22, -1.55, 0.12);
  shape.quadraticCurveTo(-0.85, 0.62, 0, 0.78);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2);
  const sailPos = geo.getAttribute("position");
  for (let i = 0; i < sailPos.count; i++) {
    const x = sailPos.getX(i);
    const z = sailPos.getZ(i);
    const camber = 0.11 * (1 - Math.min(1, (x * x) / 2.6)) - 0.045 * Math.max(0, -z);
    sailPos.setY(i, sailPos.getY(i) + camber);
  }
  sailPos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.translate(0, 0.04, 0);
  const cloth = new THREE.Mesh(geo, sail);
  cloth.castShadow = true;
  cloth.receiveShadow = true;

  const panelShape = new THREE.Shape();
  panelShape.moveTo(0, 0.42);
  panelShape.lineTo(0.72, 0.08);
  panelShape.lineTo(0.58, -0.38);
  panelShape.lineTo(0, -0.22);
  panelShape.closePath();
  const panelGeo = new THREE.ExtrudeGeometry(panelShape, { depth: 0.012, bevelEnabled: false });
  panelGeo.rotateX(-Math.PI / 2);
  const panelL = new THREE.Mesh(panelGeo, panel);
  const panelR = panelL.clone();
  panelL.position.set(-0.18, 0.055, 0.02);
  panelR.position.set(0.18, 0.055, 0.02);
  panelR.scale.x = -1;

  const group = new THREE.Group();
  const sparL = tubeBetween(new THREE.Vector3(0, 0.06, -0.72), new THREE.Vector3(-1.48, 0.1, -0.02), 0.02, frame, 8);
  const sparR = tubeBetween(new THREE.Vector3(0, 0.06, -0.72), new THREE.Vector3(1.48, 0.1, -0.02), 0.02, frame, 8);
  const keel = tubeBetween(new THREE.Vector3(0, 0.05, -0.74), new THREE.Vector3(0, 0.04, 0.66), 0.016, frame, 8);
  const hanger = tubeBetween(new THREE.Vector3(0, 0.0, -0.04), new THREE.Vector3(0, -0.78, 0.1), 0.012, frame, 8);
  const lineMat = new THREE.MeshLambertMaterial({ color: 0xe7dcc4, emissive: 0x2a2418 });
  const anchors = [
    new THREE.Vector3(-1.28, -0.08, -0.18),
    new THREE.Vector3(1.28, -0.08, -0.18),
    new THREE.Vector3(-0.7, -0.1, 0.42),
    new THREE.Vector3(0.7, -0.1, 0.42),
    new THREE.Vector3(-0.32, -0.08, -0.7),
    new THREE.Vector3(0.32, -0.08, -0.7),
    new THREE.Vector3(-1.05, -0.09, 0.12),
    new THREE.Vector3(1.05, -0.09, 0.12),
    new THREE.Vector3(-0.55, -0.09, -0.28),
    new THREE.Vector3(0.55, -0.09, -0.28),
  ];
  const grips = [gliderLocalFromLean(RIDER_GRIP_L.x, RIDER_GRIP_L.y, RIDER_GRIP_L.z), gliderLocalFromLean(RIDER_GRIP_R.x, RIDER_GRIP_R.y, RIDER_GRIP_R.z)];
  for (const anchor of anchors) {
    const target = anchor.x < 0 ? grips[0]! : grips[1]!;
    const line = tubeBetween(anchor, target, 0.012, lineMat, 5);
    line.castShadow = false;
    group.add(line);
  }
  group.add(cloth, panelL, panelR, sparL, sparR, keel, hanger);
  group.position.set(0, 2.22, 0.04);
  group.rotation.x = 0.28;
  mergeMeshesByMaterial(group);
  return group;
}

function makeAirflowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Partikel-Canvas fehlt.");
  }
  const gradient = ctx.createRadialGradient(32, 16, 1.5, 32, 16, 28);
  gradient.addColorStop(0, "rgba(236, 248, 255, 0.9)");
  gradient.addColorStop(0.42, "rgba(186, 224, 242, 0.32)");
  gradient.addColorStop(1, "rgba(170, 214, 236, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

const ikKnee = new THREE.Vector3();
const ikAnkle = new THREE.Vector3();
const ikDir = new THREE.Vector3();
const ikPole = new THREE.Vector3();
const ikAxis = new THREE.Vector3();
const ikBend = new THREE.Vector3();

function solveTwoBone(
  hip: THREE.Vector3,
  target: THREE.Vector3,
  lenA: number,
  lenB: number,
  pole: THREE.Vector3,
): { knee: THREE.Vector3; ankle: THREE.Vector3 } {
  ikDir.subVectors(target, hip);
  let dist = ikDir.length();
  const maxd = lenA + lenB - 0.001;
  const mind = Math.abs(lenA - lenB) + 0.001;
  dist = THREE.MathUtils.clamp(dist, mind, maxd);
  ikDir.normalize();
  ikAnkle.copy(hip).addScaledVector(ikDir, dist);
  const cosA = THREE.MathUtils.clamp((lenA * lenA + dist * dist - lenB * lenB) / (2 * lenA * dist), -1, 1);
  const proj = lenA * cosA;
  const height = Math.sqrt(Math.max(0, lenA * lenA - proj * proj));
  ikPole.subVectors(pole, hip);
  ikAxis.crossVectors(ikDir, ikPole).normalize();
  if (ikAxis.lengthSq() < 1e-6) ikAxis.set(1, 0, 0);
  ikBend.crossVectors(ikAxis, ikDir).normalize();
  ikKnee.copy(hip).addScaledVector(ikDir, proj).addScaledVector(ikBend, height);
  return { knee: ikKnee, ankle: ikAnkle };
}

function placeLimb(obj: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3): void {
  scratchE.subVectors(b, a);
  const len = scratchE.length() || 0.001;
  obj.position.copy(a).add(b).multiplyScalar(0.5);
  obj.scale.set(1, len / (obj.userData.baseLen as number), 1);
  obj.quaternion.setFromUnitVectors(upAxis, scratchE.normalize());
  obj.updateMatrix();
}

function writePair(mesh: THREE.InstancedMesh, left: THREE.Object3D, right: THREE.Object3D): void {
  mesh.setMatrixAt(0, left.matrix);
  mesh.setMatrixAt(1, right.matrix);
  mesh.instanceMatrix.needsUpdate = true;
}

function pairMesh(geometry: THREE.BufferGeometry, material: THREE.Material, baseLen?: number): {
  mesh: THREE.InstancedMesh;
  left: THREE.Object3D;
  right: THREE.Object3D;
} {
  const mesh = new THREE.InstancedMesh(geometry, material, 2);
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  const left = new THREE.Object3D();
  const right = new THREE.Object3D();
  if (baseLen) {
    left.userData.baseLen = baseLen;
    right.userData.baseLen = baseLen;
  }
  return { mesh, left, right };
}

export function createBike(): BikeRig {
  const root = new THREE.Group();
  const lean = new THREE.Group();
  root.add(lean);

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x8e2a30,
    metalness: 0.58,
    roughness: 0.26,
    envMapIntensity: 1.1,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, metalness: 0.35, roughness: 0.42 });
  const alu = new THREE.MeshStandardMaterial({ color: 0xc5ccd3, metalness: 0.86, roughness: 0.24, envMapIntensity: 1.2 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe8edf1, metalness: 0.96, roughness: 0.14, envMapIntensity: 1.3 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.92, metalness: 0.02 });
  const riderMats = createRiderMaterials();
  const jersey = riderMats.jersey;
  const shorts = riderMats.shorts;
  const skin = riderMats.skin;
  const helmetMat = riderMats.helmet;
  const packMat = darkMat;
  const collarMat = jersey;
  const glove = darkMat;
  const shoe = darkMat;
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0xf0b15a,
    metalness: 0.04,
    roughness: 0.48,
    side: THREE.DoubleSide,
  });
  const wingFrame = new THREE.MeshStandardMaterial({
    color: 0xb8432f,
    metalness: 0.18,
    roughness: 0.4,
  });
  const wingPanel = new THREE.MeshStandardMaterial({
    color: 0xf6e2b8,
    metalness: 0.02,
    roughness: 0.5,
    side: THREE.DoubleSide,
  });

  const rear = createWheelRig();
  rear.position.set(0, BIKE_WHEEL_RADIUS, BIKE_REAR_Z);
  const front = createWheelRig();
  front.position.set(0, BIKE_WHEEL_RADIUS, BIKE_FRONT_Z);
  lean.add(rear, front);
  // Beide Räder teilen sich dieselben Meshes. Sonst kostet jedes Rad drei Draw Calls plus Reifenschatten.
  const wheelGeo = createWheelGeometry(rubber, alu, chrome);
  const wheelRubber = new THREE.InstancedMesh(wheelGeo.rubber, rubber, 2);
  const wheelMetal = new THREE.InstancedMesh(wheelGeo.metal, alu, 2);
  const wheelChrome = new THREE.InstancedMesh(wheelGeo.chrome, chrome, 2);
  wheelRubber.castShadow = true;
  wheelMetal.castShadow = false;
  wheelChrome.castShadow = false;
  for (const mesh of [wheelRubber, wheelMetal, wheelChrome]) {
    mesh.frustumCulled = false;
    lean.add(mesh);
  }
  const wheelMatrix = new THREE.Matrix4();
  const leanInverse = new THREE.Matrix4();
  const syncWheels = () => {
    lean.updateMatrixWorld(true);
    leanInverse.copy(lean.matrixWorld).invert();
    const rigs = [rear, front];
    for (let i = 0; i < rigs.length; i++) {
      const spinner = rigs[i]!.userData.spinner as THREE.Group;
      spinner.updateMatrixWorld(true);
      wheelMatrix.multiplyMatrices(leanInverse, spinner.matrixWorld);
      wheelRubber.setMatrixAt(i, wheelMatrix);
      wheelMetal.setMatrixAt(i, wheelMatrix);
      wheelChrome.setMatrixAt(i, wheelMatrix);
    }
    wheelRubber.instanceMatrix.needsUpdate = true;
    wheelMetal.instanceMatrix.needsUpdate = true;
    wheelChrome.instanceMatrix.needsUpdate = true;
  };
  syncWheels();

  const bb = new THREE.Vector3(0, 0.33, 0.02);
  const seatCluster = new THREE.Vector3(0, 0.78, 0.16);
  const headTop = new THREE.Vector3(0, 0.92, -0.46);
  const headBot = new THREE.Vector3(0, 0.78, -0.5);
  lean.add(
    tubeBetween(bb, new THREE.Vector3(0, 0.86, -0.42), 0.028, frameMat),
    tubeBetween(new THREE.Vector3(0, 0.86, -0.42), seatCluster, 0.024, frameMat),
    tubeBetween(bb, seatCluster, 0.026, frameMat),
    tubeBetween(seatCluster, new THREE.Vector3(0.0, 0.4, 0.5), 0.013, darkMat),
    tubeBetween(bb, new THREE.Vector3(0, 0.38, 0.5), 0.014, darkMat),
    tubeBetween(new THREE.Vector3(-0.06, 0.4, 0.5), new THREE.Vector3(0.06, 0.4, 0.5), 0.012, darkMat),
    tubeBetween(headTop, headBot, 0.02, frameMat),
  );

  const shock = tubeBetween(new THREE.Vector3(0, 0.7, 0.02), new THREE.Vector3(0, 0.5, 0.22), 0.017, alu);
  const shockBody = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 10), darkMat);
  shockBody.position.set(0, 0.6, 0.12);
  shockBody.rotation.x = 0.7;
  lean.add(shock, shockBody);

  const forkL = tubeBetween(new THREE.Vector3(-0.048, 0.8, -0.5), new THREE.Vector3(-0.048, 0.4, -0.6), 0.013, chrome);
  const forkR = tubeBetween(new THREE.Vector3(0.048, 0.8, -0.5), new THREE.Vector3(0.048, 0.4, -0.6), 0.013, chrome);
  const stanchionL = tubeBetween(new THREE.Vector3(-0.048, 0.8, -0.5), new THREE.Vector3(-0.048, 0.58, -0.55), 0.018, alu);
  const stanchionR = tubeBetween(new THREE.Vector3(0.048, 0.8, -0.5), new THREE.Vector3(0.048, 0.58, -0.55), 0.018, alu);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.055), darkMat);
  crown.position.set(0, 0.8, -0.5);
  const lowerCrown = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.022, 0.04), darkMat);
  lowerCrown.position.set(0, 0.68, -0.53);
  lean.add(forkL, forkR, stanchionL, stanchionR, crown, lowerCrown);

  const stem = tubeBetween(new THREE.Vector3(0, 0.93, -0.46), new THREE.Vector3(0, 1.03, -0.55), 0.014, chrome);
  const bars = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.94, 12), chrome);
  bars.rotation.z = Math.PI / 2;
  bars.position.set(0, RIDER_GRIP_L.y, RIDER_GRIP_L.z);
  const gripL = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.15, 10), rubber);
  gripL.rotation.z = Math.PI / 2;
  gripL.position.set(RIDER_GRIP_L.x, RIDER_GRIP_L.y, RIDER_GRIP_L.z);
  const gripR = gripL.clone();
  gripR.position.x = RIDER_GRIP_R.x;
  const barEndL = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), chrome);
  barEndL.position.set(-0.47, RIDER_GRIP_L.y, RIDER_GRIP_L.z);
  const barEndR = barEndL.clone();
  barEndR.position.x = 0.47;
  const leverL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.01, 0.09), alu);
  leverL.position.set(-0.3, RIDER_GRIP_L.y - 0.02, RIDER_GRIP_L.z - 0.03);
  const leverR = leverL.clone();
  leverR.position.x = 0.3;
  lean.add(stem, bars, gripL, gripR, barEndL, barEndR, leverL, leverR);

  const post = tubeBetween(seatCluster, new THREE.Vector3(0, 0.97, 0.18), 0.012, alu);
  const saddle = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.2, 6, 10), darkMat);
  saddle.rotation.x = Math.PI / 2;
  saddle.scale.set(1.2, 1, 0.52);
  saddle.position.set(0, 1.0, 0.2);
  const tailLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.03, 0.025),
    new THREE.MeshStandardMaterial({ color: 0xb11616, emissive: 0x6a0808, emissiveIntensity: 0.55, roughness: 0.35 }),
  );
  tailLight.position.set(0, 0.93, 0.34);
  lean.add(post, saddle, tailLight);

  const chainring = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.008, 8, 22), chrome);
  chainring.rotation.y = Math.PI / 2;
  chainring.position.copy(bb);
  const cassette = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.038, 0.04, 12), chrome);
  cassette.rotation.z = Math.PI / 2;
  cassette.position.set(0.06, BIKE_WHEEL_RADIUS, BIKE_REAR_Z);
  lean.add(chainring, cassette);

  const crank = new THREE.Group();
  crank.position.copy(bb);
  const crankArmL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.17, 0.012), alu);
  crankArmL.position.set(-0.07, -0.085, 0);
  const crankArmR = crankArmL.clone();
  crankArmR.position.set(0.07, 0.085, 0);
  const pedalL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.016, 0.07), darkMat);
  pedalL.position.set(-0.11, -0.17, 0);
  const pedalR = pedalL.clone();
  pedalR.position.set(0.11, 0.17, 0);
  crank.add(crankArmL, crankArmR, pedalL, pedalR);
  mergeMeshesByMaterial(crank);
  lean.add(crank);

  const rider = new THREE.Group();
  lean.add(rider);

  const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.12, 8, 12), shorts);
  hips.rotation.z = Math.PI / 2;
  hips.scale.set(1, 1.05, 0.92);
  const torsoProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.086, 0),
    new THREE.Vector2(0.112, 0.07),
    new THREE.Vector2(0.132, 0.18),
    new THREE.Vector2(0.148, 0.3),
    new THREE.Vector2(0.136, 0.4),
    new THREE.Vector2(0.07, 0.46),
    new THREE.Vector2(0, 0.46),
  ];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 22), jersey);
  torso.scale.set(1.16, 1, 0.86);
  const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.3, 8, 14), jersey);
  shoulders.rotation.z = Math.PI / 2;
  const shoulderCapL = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), jersey);
  const shoulderCapR = shoulderCapL.clone();
  const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.14, 8, 12), packMat);
  pack.scale.set(1.0, 1, 0.42);
  const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, 0.012), packMat);
  const strapR = strapL.clone();
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.12, 12), skin);
  const head = new THREE.Mesh(faceHeadGeometry(0.086, 20, 16), riderMats.face);
  head.scale.set(0.88, 1.06, 0.94);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.112, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.72), helmetMat);
  helmet.scale.set(1.04, 0.84, 1.28);
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.012, 0.1),
    darkMat,
  );
  visor.rotation.x = 0.28;
  visor.scale.set(1.15, 1, 1.2);
  const glasses = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.04, 0.045),
    darkMat,
  );
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 8, 14), collarMat);
  collar.rotation.x = Math.PI / 2;
  const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.3, 0.014), darkMat);
  const ventL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.07), darkMat);
  const ventR = ventL.clone();
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.012), packMat);
  const torsoRig = new THREE.Group();
  const headRig = new THREE.Group();
  torso.position.set(0, 0, 0);
  shoulders.position.set(0, 0.32, -0.21);
  shoulderCapL.position.set(-0.17, 0.32, -0.21);
  shoulderCapR.position.set(0.17, 0.32, -0.21);
  pack.position.set(0, 0.28, 0.11);
  strapL.position.set(-0.055, 0.24, 0.08);
  strapR.position.set(0.055, 0.24, 0.08);
  collar.position.set(0, 0.38, -0.11);
  zipper.position.set(0, 0.2, 0.03);
  chest.position.set(0, 0.26, 0.13);
  torsoRig.add(torso, shoulders, shoulderCapL, shoulderCapR, pack, strapL, strapR, collar, zipper, chest);
  head.position.set(0, 0, 0);
  helmet.position.set(0, 0.04, 0.01);
  visor.position.set(0, -0.02, -0.12);
  glasses.position.set(0, 0.01, -0.08);
  neck.position.set(0, -0.1, 0.06);
  ventL.position.set(-0.045, 0.1, 0.04);
  ventR.position.set(0.045, 0.1, 0.04);
  headRig.add(neck, head, helmet, visor, glasses, ventL, ventR);
  mergeMeshesByMaterial(torsoRig);
  mergeMeshesByMaterial(headRig);
  rider.add(hips, torsoRig, headRig);
  rider.traverse((node) => {
    if (node instanceof THREE.Mesh) node.castShadow = node === hips;
  });
  torsoRig.traverse((node) => {
    if (node instanceof THREE.Mesh) node.castShadow = true;
  });
  headRig.traverse((node) => {
    if (node instanceof THREE.Mesh) node.castShadow = true;
  });

  const thighLen = 0.38;
  const shinLen = 0.36;
  const upperArmLen = RIDER_UPPER_ARM_M;
  const lowerArmLen = RIDER_LOWER_ARM_M;
  const thighs = pairMesh(
    new THREE.CapsuleGeometry(0.058, Math.max(0.02, thighLen - 0.116), 8, 12),
    shorts,
    thighLen,
  );
  const shins = pairMesh(new THREE.CapsuleGeometry(0.038, Math.max(0.02, shinLen - 0.076), 8, 12), skin, shinLen);
  const knees = pairMesh(new THREE.SphereGeometry(0.05, 10, 8), shorts);
  const elbows = pairMesh(new THREE.SphereGeometry(0.042, 10, 8), jersey);
  const cuffs = pairMesh(new THREE.CylinderGeometry(0.048, 0.044, 0.12, 10), shorts);
  const shoeGeo = new THREE.CapsuleGeometry(0.032, 0.14, 4, 8);
  shoeGeo.rotateX(Math.PI / 2);
  const shoes = pairMesh(shoeGeo, shoe);
  const uppers = pairMesh(
    new THREE.CapsuleGeometry(0.052, Math.max(0.02, upperArmLen - 0.104), 8, 12),
    jersey,
    upperArmLen,
  );
  const lowers = pairMesh(
    new THREE.CapsuleGeometry(0.04, Math.max(0.02, lowerArmLen - 0.08), 8, 12),
    skin,
    lowerArmLen,
  );
  const handGeo = new THREE.CapsuleGeometry(0.03, 0.055, 4, 8);
  handGeo.rotateZ(Math.PI / 2);
  const hands = pairMesh(handGeo, glove);
  rider.add(thighs.mesh, shins.mesh, knees.mesh, cuffs.mesh, shoes.mesh, uppers.mesh, lowers.mesh, elbows.mesh, hands.mesh);

  const glider = createGlider(wingMat, wingFrame, wingPanel);
  glider.name = "glider";
  glider.userData.keepBatch = true;
  glider.visible = false;
  lean.add(glider);

  const particleCount = 80;
  const particleGeo = new THREE.BufferGeometry();
  const particlePos = new Float32Array(particleCount * 3);
  particleGeo.setAttribute("position", new THREE.BufferAttribute(particlePos, 3));
  const particles = new THREE.Points(
    particleGeo,
    new THREE.PointsMaterial({
      map: makeAirflowTexture(),
      color: 0xe7f6ff,
      size: 0.42,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  lean.add(particles);
  mergeMeshesByMaterial(lean, [rear, front, crank, rider, glider, particles]);
  // Kleinteile wie Speichen, Naben und dunkle Beschläge werfen keinen eigenen Schatten.
  // Reifen, Rahmen und Fahrer bleiben Schattenwerfer, damit die Silhouette erhalten bleibt.
  const shadowMaterials = new Set<THREE.Material>([rubber, frameMat, shorts, jersey, skin, helmetMat, riderMats.face]);
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.castShadow) return;
    const material = node.material;
    const keep = node === wheelRubber || (!Array.isArray(material) && shadowMaterials.has(material));
    if (!keep) node.castShadow = false;
  });

  const hipL = new THREE.Vector3();
  const hipR = new THREE.Vector3();
  const pedalPosL = new THREE.Vector3();
  const pedalPosR = new THREE.Vector3();
  const shoulderL = new THREE.Vector3();
  const shoulderR = new THREE.Vector3();
  const gripPosL = new THREE.Vector3(RIDER_GRIP_L.x, RIDER_GRIP_L.y, RIDER_GRIP_L.z);
  const gripPosR = new THREE.Vector3(RIDER_GRIP_R.x, RIDER_GRIP_R.y, RIDER_GRIP_R.z);
  const leftKnee = new THREE.Vector3();
  const leftAnkle = new THREE.Vector3();
  const leftElbow = new THREE.Vector3();
  const leftHand = new THREE.Vector3();
  const rightKnee = new THREE.Vector3();
  const rightAnkle = new THREE.Vector3();
  const rightElbow = new THREE.Vector3();
  const rightHand = new THREE.Vector3();
  const poleL = new THREE.Vector3();
  const poleR = new THREE.Vector3();

  return {
    root,
    update(state: RideState, time: number, sample?: (x: number, z: number) => number) {
      const compress = state.suspension * 0.07;
      const heading = (state.headingDeg * Math.PI) / 180;
      const fx = Math.sin(heading);
      const fz = -Math.cos(heading);
      let rootY = state.height - 1.05 - compress;
      let pitch = state.pitchDeg;
      if (sample && state.mode === "ground" && !state.airborne) {
        const rearY = sample(state.x - fx * BIKE_REAR_Z, state.z - fz * BIKE_REAR_Z);
        const frontY = sample(state.x - fx * BIKE_FRONT_Z, state.z - fz * BIKE_FRONT_Z);
        rootY = (rearY + frontY) * 0.5 + WHEEL_CLEARANCE_M - compress;
        pitch = (-Math.atan2(frontY - rearY, BIKE_WHEELBASE) * 180) / Math.PI;
      }
      root.position.set(state.x, rootY, state.z);
      root.rotation.y = (-state.headingDeg * Math.PI) / 180;
      lean.rotation.z = (state.leanDeg * Math.PI) / 180;
      lean.rotation.x = (pitch * Math.PI) / 180;
      (rear.userData.spinner as THREE.Group).rotation.z = state.wheelAngle;
      (front.userData.spinner as THREE.Group).rotation.z = state.wheelAngle;
      syncWheels();
      crank.rotation.x = state.crankAngle;

      const sprint = state.sprintBlend;
      const hop = state.hopBlend;
      const sway = sprint * Math.sin(state.crankAngle * 2) * 0.045;
      const hipY = 1.03 + sprint * 0.14 + hop * 0.12;
      const hipZ = 0.16 - sprint * 0.07 - hop * 0.03;
      const torsoPitch = -Math.atan2(0.21, 0.32) - sprint * 0.2 - hop * 0.12 + state.leanDeg * 0.004;
      hips.position.set(sway, hipY, hipZ);
      torsoRig.position.set(sway * 0.6, hipY + 0.02, hipZ - 0.01);
      torsoRig.rotation.x = torsoPitch;
      headRig.position.set(0, hipY + 0.52, hipZ - 0.36);

      pedalL.getWorldPosition(pedalPosL);
      pedalR.getWorldPosition(pedalPosR);
      lean.worldToLocal(pedalPosL);
      lean.worldToLocal(pedalPosR);
      hipL.set(-0.09 + sway, hipY - 0.02, hipZ);
      hipR.set(0.09 + sway, hipY - 0.02, hipZ);
      poleL.set(-0.12, hipY - 0.2, hipZ - 0.25);
      const leftLeg = solveTwoBone(hipL, pedalPosL, thighLen, shinLen, poleL);
      leftKnee.copy(leftLeg.knee);
      leftAnkle.copy(leftLeg.ankle);
      poleR.set(0.12, hipY - 0.2, hipZ - 0.25);
      const rightLeg = solveTwoBone(hipR, pedalPosR, thighLen, shinLen, poleR);
      rightKnee.copy(rightLeg.knee);
      rightAnkle.copy(rightLeg.ankle);
      placeLimb(thighs.left, hipL, leftKnee);
      placeLimb(shins.left, leftKnee, leftAnkle);
      knees.left.position.copy(leftKnee);
      knees.left.updateMatrix();
      cuffs.left.position.copy(leftKnee).lerp(leftAnkle, 0.28);
      cuffs.left.updateMatrix();
      placeLimb(thighs.right, hipR, rightKnee);
      placeLimb(shins.right, rightKnee, rightAnkle);
      knees.right.position.copy(rightKnee);
      knees.right.updateMatrix();
      cuffs.right.position.copy(rightKnee).lerp(rightAnkle, 0.28);
      cuffs.right.updateMatrix();
      shoes.left.position.copy(leftAnkle);
      shoes.left.updateMatrix();
      shoes.right.position.copy(rightAnkle);
      shoes.right.updateMatrix();
      writePair(thighs.mesh, thighs.left, thighs.right);
      writePair(shins.mesh, shins.left, shins.right);
      writePair(knees.mesh, knees.left, knees.right);
      writePair(cuffs.mesh, cuffs.left, cuffs.right);
      writePair(shoes.mesh, shoes.left, shoes.right);

      const leftShoulder = torsoPoint(RIDER_SHOULDER_LOCAL_L, sway, hipY, hipZ, torsoPitch);
      const rightShoulder = torsoPoint(RIDER_SHOULDER_LOCAL_R, sway, hipY, hipZ, torsoPitch);
      shoulderL.set(leftShoulder.x, leftShoulder.y, leftShoulder.z);
      shoulderR.set(rightShoulder.x, rightShoulder.y, rightShoulder.z);
      poleL.set(shoulderL.x - 0.04, shoulderL.y - 0.38, shoulderL.z + 0.12);
      const leftArm = solveTwoBone(shoulderL, gripPosL, upperArmLen, lowerArmLen, poleL);
      leftElbow.copy(leftArm.knee);
      leftHand.copy(leftArm.ankle);
      poleR.set(shoulderR.x + 0.04, shoulderR.y - 0.38, shoulderR.z + 0.12);
      const rightArm = solveTwoBone(shoulderR, gripPosR, upperArmLen, lowerArmLen, poleR);
      rightElbow.copy(rightArm.knee);
      rightHand.copy(rightArm.ankle);
      placeLimb(uppers.left, shoulderL, leftElbow);
      placeLimb(lowers.left, leftElbow, leftHand);
      placeLimb(uppers.right, shoulderR, rightElbow);
      placeLimb(lowers.right, rightElbow, rightHand);
      elbows.left.position.copy(leftElbow);
      elbows.left.updateMatrix();
      elbows.right.position.copy(rightElbow);
      elbows.right.updateMatrix();
      hands.left.position.copy(leftHand);
      hands.left.updateMatrix();
      hands.right.position.copy(rightHand);
      hands.right.updateMatrix();
      root.userData.handGripGap = Math.max(leftHand.distanceTo(gripPosL), rightHand.distanceTo(gripPosR));
      writePair(uppers.mesh, uppers.left, uppers.right);
      writePair(lowers.mesh, lowers.left, lowers.right);
      writePair(elbows.mesh, elbows.left, elbows.right);
      writePair(hands.mesh, hands.left, hands.right);

      const fly = state.flyBlend;
      const wingScale = Math.max(0.05, fly);
      glider.scale.setScalar(wingScale);
      glider.visible = state.mode === "fly" && fly > 0.05;
      root.userData.gliderVisible = glider.visible;
      const mat = particles.material as THREE.PointsMaterial;
      const showTrail = state.mode === "ground" && state.turbo && fly < 0.05;
      mat.opacity = showTrail ? 0.07 : 0;
      particles.visible = showTrail;
      const attr = particleGeo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < particleCount; i++) {
        const drift = (time * 8 + i) % 6;
        attr.setXYZ(i, Math.sin(i * 1.7) * 0.18, 0.12 + (i % 5) * 0.03, 0.55 + drift * 0.35);
      }
      attr.needsUpdate = true;
    },
  };
}
