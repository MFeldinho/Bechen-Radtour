import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { doorTexture, plateTexture, rimTexture, tireTexture } from "./look";

export type CarKind = 0 | 1 | 2 | 3;

export interface CarSpec {
  length: number;
  width: number;
  height: number;
  wheelRadius: number;
  wheelWidth: number;
  axle: number;
  halfTrack: number;
}

const SPECS: CarSpec[] = [
  { length: 4.12, width: 1.74, height: 1.42, wheelRadius: 0.31, wheelWidth: 0.22, axle: 1.22, halfTrack: 0.82 },
  { length: 4.68, width: 1.82, height: 1.48, wheelRadius: 0.32, wheelWidth: 0.22, axle: 1.38, halfTrack: 0.86 },
  { length: 4.78, width: 1.9, height: 1.68, wheelRadius: 0.35, wheelWidth: 0.24, axle: 1.42, halfTrack: 0.9 },
  { length: 5.22, width: 1.96, height: 1.96, wheelRadius: 0.34, wheelWidth: 0.24, axle: 1.58, halfTrack: 0.92 },
];

export function carSpec(kind: number): CarSpec {
  return SPECS[kind % 4]!;
}

function profile(kind: number): THREE.Shape {
  const s = new THREE.Shape();
  if (kind === 3) {
    s.moveTo(-2.5, 0.34);
    s.lineTo(-2.52, 1.72);
    s.lineTo(-2.2, 1.9);
    s.lineTo(0.55, 1.92);
    s.lineTo(1.15, 1.55);
    s.lineTo(1.85, 1.18);
    s.lineTo(2.42, 0.92);
    s.lineTo(2.55, 0.42);
    s.lineTo(2.48, 0.36);
    s.lineTo(-2.42, 0.36);
  } else if (kind === 2) {
    s.moveTo(-2.28, 0.42);
    s.lineTo(-2.32, 0.78);
    s.lineTo(-1.85, 1.18);
    s.lineTo(-1.15, 1.58);
    s.lineTo(0.55, 1.62);
    s.lineTo(1.15, 1.18);
    s.lineTo(1.85, 0.82);
    s.lineTo(2.28, 0.62);
    s.lineTo(2.34, 0.4);
    s.lineTo(2.22, 0.34);
    s.lineTo(-2.18, 0.34);
  } else if (kind === 1) {
    s.moveTo(-2.28, 0.4);
    s.lineTo(-2.32, 0.7);
    s.lineTo(-2.05, 0.78);
    s.lineTo(-1.55, 1.28);
    s.lineTo(0.35, 1.38);
    s.lineTo(0.95, 0.92);
    s.lineTo(1.85, 0.68);
    s.lineTo(2.28, 0.5);
    s.lineTo(2.32, 0.38);
    s.lineTo(2.18, 0.32);
    s.lineTo(-2.16, 0.32);
  } else {
    s.moveTo(-1.98, 0.38);
    s.lineTo(-2.02, 0.62);
    s.lineTo(-1.55, 0.78);
    s.lineTo(-0.85, 1.28);
    s.lineTo(0.35, 1.34);
    s.lineTo(0.85, 0.88);
    s.lineTo(1.62, 0.64);
    s.lineTo(1.98, 0.48);
    s.lineTo(2.04, 0.36);
    s.lineTo(1.92, 0.3);
    s.lineTo(-1.88, 0.3);
  }
  s.closePath();
  return s;
}

function extrudeBody(kind: number): THREE.BufferGeometry {
  const spec = carSpec(kind);
  const geo = new THREE.ExtrudeGeometry(profile(kind), {
    depth: spec.width * 0.92,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.translate(0, 0, -spec.width * 0.46);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function cabinGlass(kind: number): THREE.BufferGeometry {
  const spec = carSpec(kind);
  const shape = new THREE.Shape();
  if (kind === 3) {
    shape.moveTo(-2.05, 1.12);
    shape.lineTo(-2.0, 1.78);
    shape.lineTo(0.45, 1.8);
    shape.lineTo(1.05, 1.42);
    shape.lineTo(1.15, 1.12);
  } else if (kind === 2) {
    shape.moveTo(-1.55, 1.05);
    shape.lineTo(-1.05, 1.48);
    shape.lineTo(0.45, 1.52);
    shape.lineTo(1.05, 1.08);
    shape.lineTo(0.85, 0.98);
    shape.lineTo(-1.35, 0.98);
  } else if (kind === 1) {
    shape.moveTo(-1.85, 0.92);
    shape.lineTo(-1.4, 1.2);
    shape.lineTo(0.25, 1.28);
    shape.lineTo(0.85, 0.9);
    shape.lineTo(0.55, 0.84);
    shape.lineTo(-1.55, 0.84);
  } else {
    shape.moveTo(-1.25, 0.9);
    shape.lineTo(-0.75, 1.2);
    shape.lineTo(0.28, 1.24);
    shape.lineTo(0.78, 0.86);
    shape.lineTo(0.55, 0.8);
    shape.lineTo(-1.05, 0.8);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: spec.width * 1.04,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.015,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -spec.width * 0.52);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function paintPart(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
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

function extras(kind: number): THREE.BufferGeometry {
  const spec = carSpec(kind);
  const parts: THREE.BufferGeometry[] = [];
  const bumperF = new THREE.BoxGeometry(spec.width * 0.98, 0.16, 0.16);
  bumperF.translate(0, 0.36, spec.length * 0.48);
  const bumperR = new THREE.BoxGeometry(spec.width * 0.98, 0.16, 0.16);
  bumperR.translate(0, 0.36, -spec.length * 0.48);
  const grill = new THREE.BoxGeometry(spec.width * 0.55, 0.16, 0.06);
  grill.translate(0, 0.5, spec.length * 0.5);
  const archFL = new THREE.BoxGeometry(0.12, 0.28, 0.72);
  archFL.translate(-spec.width * 0.5, 0.42, spec.axle);
  const archFR = archFL.clone();
  archFR.translate(spec.width, 0, 0);
  const archRL = new THREE.BoxGeometry(0.12, 0.28, 0.72);
  archRL.translate(-spec.width * 0.5, 0.42, -spec.axle);
  const archRR = archRL.clone();
  archRR.translate(spec.width, 0, 0);
  parts.push(archFL, archFR, archRL, archRR);
  const mirrorL = new THREE.BoxGeometry(0.16, 0.08, 0.1);
  mirrorL.translate(-spec.width * 0.54, spec.height * 0.62, spec.axle * 0.35);
  const mirrorR = mirrorL.clone();
  mirrorR.translate(spec.width * 1.08, 0, 0);
  parts.push(bumperF, bumperR, grill, mirrorL, mirrorR);
  const roof = new THREE.BoxGeometry(spec.width * 0.78, 0.06, spec.length * 0.34);
  roof.translate(0, spec.height * 0.92, -spec.length * 0.04);
  parts.push(roof);
  const lampL = new THREE.BoxGeometry(0.28, 0.14, 0.08);
  lampL.translate(-spec.width * 0.32, 0.52, spec.length * 0.5);
  const lampR = lampL.clone();
  lampR.translate(spec.width * 0.64, 0, 0);
  const tailL = new THREE.BoxGeometry(0.28, 0.14, 0.07);
  tailL.translate(-spec.width * 0.32, 0.54, -spec.length * 0.5);
  const tailR = tailL.clone();
  tailR.translate(spec.width * 0.64, 0, 0);
  const dark = 0x1c1e22;
  const painted = [
    ...parts.map((part) => paintPart(part, dark)),
    paintPart(lampL, 0xfff4c8),
    paintPart(lampR, 0xfff4c8),
    paintPart(tailL, 0xe02828),
    paintPart(tailR, 0xe02828),
  ];
  const ready = painted.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(ready, false);
  for (const part of painted) part.dispose();
  for (const part of ready) {
    if (!painted.includes(part)) part.dispose();
  }
  if (!merged) throw new Error("Auto-Details fehlen.");
  return merged;
}

export interface CarKit {
  body: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  extras: THREE.BufferGeometry;
  paint: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  extraMat: THREE.MeshStandardMaterial;
}

export function createCarKit(kind: number): CarKit {
  return {
    body: extrudeBody(kind),
    glass: cabinGlass(kind),
    extras: extras(kind),
    paint: new THREE.MeshStandardMaterial({
      map: doorTexture("#d8d4cc"),
      color: 0xffffff,
      metalness: 0.35,
      roughness: 0.25,
      envMapIntensity: 1.05,
    }),
    glassMat: new THREE.MeshStandardMaterial({
      color: 0x1a3348,
      roughness: 0.08,
      metalness: 0.55,
      envMapIntensity: 1.2,
    }),
    extraMat: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      metalness: 0.28,
      roughness: 0.36,
    }),
  };
}

export function createWheelMeshes(count: number): {
  tires: THREE.InstancedMesh;
  rims: THREE.InstancedMesh;
} {
  const tireMap = tireTexture();
  tireMap.wrapS = THREE.RepeatWrapping;
  tireMap.wrapT = THREE.RepeatWrapping;
  const tireGeo = new THREE.CylinderGeometry(1, 1, 1, 16);
  tireGeo.rotateZ(Math.PI / 2);
  const tires = new THREE.InstancedMesh(
    tireGeo,
    new THREE.MeshStandardMaterial({ map: tireMap, color: 0x1a1a1a, roughness: 0.88 }),
    count,
  );
  const rimMap = rimTexture();
  const rimGeo = new THREE.CylinderGeometry(0.62, 0.62, 1.04, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const rims = new THREE.InstancedMesh(
    rimGeo,
    new THREE.MeshStandardMaterial({ map: rimMap, metalness: 0.72, roughness: 0.28 }),
    count,
  );
  tires.castShadow = true;
  rims.castShadow = false;
  return { tires, rims };
}

export function createPlateMesh(count: number): THREE.InstancedMesh {
  return new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.92, 0.26, 0.03),
    new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.38 }),
    count,
  );
}

export const CAR_COLORS = [0xc43c32, 0x1f4f8a, 0xe8e2d4, 0x1c1e22, 0xd4a017, 0x2f6b45, 0x6b3a78, 0xc46a28];
