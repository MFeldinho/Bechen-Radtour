import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clothTexture, faceTexture, shoeTexture, skinTexture } from "./look";

export interface PedLook {
  jacket: number;
  pants: number;
  hair: number;
  skin: number;
  accent: number;
  outfit: "jeans" | "hoodie" | "leather" | "sport" | "jacket";
}

export const PED_LOOKS: PedLook[] = [
  { jacket: 0x2a62b0, pants: 0x2a3a58, hair: 0x2a2118, skin: 0xd7a07c, accent: 0x1a3e78, outfit: "hoodie" },
  { jacket: 0x3f7a38, pants: 0x3a4030, hair: 0x4a3420, skin: 0xc48a68, accent: 0x2a5428, outfit: "jacket" },
  { jacket: 0xc44850, pants: 0x2c3038, hair: 0x1a1410, skin: 0xe0b090, accent: 0x7a2830, outfit: "leather" },
  { jacket: 0xe0bc62, pants: 0x3d4a62, hair: 0x6a4a28, skin: 0xd7a07c, accent: 0x8a6a32, outfit: "sport" },
  { jacket: 0x4a5568, pants: 0x2a3038, hair: 0x1a1410, skin: 0xb87a58, accent: 0x6a7380, outfit: "leather" },
  { jacket: 0xd47830, pants: 0x3a3428, hair: 0x3a2818, skin: 0xd7a07c, accent: 0x8a4a1c, outfit: "jacket" },
  { jacket: 0x4a78c0, pants: 0x2a4068, hair: 0x2c2018, skin: 0xc99574, accent: 0x2a5088, outfit: "hoodie" },
  { jacket: 0xf0e2c4, pants: 0x3a4550, hair: 0x8a6a40, skin: 0xe8c0a0, accent: 0xc4b090, outfit: "sport" },
];

const dummy = new THREE.Object3D();
const parent = new THREE.Object3D();
const limb = new THREE.Object3D();
const boneDir = new THREE.Vector3();
const boneUp = new THREE.Vector3(0, 1, 0);

export const PED_COAT_RADIUS = 0.198;
export const PED_ARM_X = 0.208;
export const PED_THIGH_RADIUS = 0.078;
export const PED_SHIN_RADIUS = 0.068;
export const PED_HIP_X = 0.07;
export const PED_COAT_HEM_Y = 0.66;

function latheCoat(kind: 0 | 1 | 2 | 3): THREE.BufferGeometry {
  const hem = kind === 0 ? 0.0 : kind === 1 ? 0.08 : kind === 2 ? 0.16 : 0.22;
  const shoulder = kind === 2 ? 0.2 : 0.214;
  const waist = kind === 3 ? 0.15 : 0.162;
  const profile = [
    new THREE.Vector2(0.0, hem),
    new THREE.Vector2(kind === 0 ? 0.2 : 0.176, hem),
    new THREE.Vector2(kind === 0 ? 0.206 : 0.182, hem + 0.04),
    new THREE.Vector2(waist, 0.28),
    new THREE.Vector2(0.17, 0.42),
    new THREE.Vector2(shoulder, 0.56),
    new THREE.Vector2(0.15, 0.64),
    new THREE.Vector2(0.078, 0.7),
    new THREE.Vector2(0.0, 0.716),
  ];
  const geo = new THREE.LatheGeometry(profile, 28);
  geo.scale(1.0, 1, 0.9);
  geo.translate(0, PED_COAT_HEM_Y, 0);
  geo.computeVertexNormals();
  return geo;
}

function handGeometry(): THREE.BufferGeometry {
  const palm = new THREE.BoxGeometry(0.078, 0.07, 0.032);
  palm.translate(0, -0.01, 0);
  const thumb = new THREE.CapsuleGeometry(0.014, 0.04, 4, 7);
  thumb.rotateZ(0.85);
  thumb.translate(0.048, -0.006, 0.014);
  const fingers = [-0.028, -0.009, 0.009, 0.028].map((offset, index) => {
    const finger = new THREE.CapsuleGeometry(0.013, 0.054 - index * 0.003, 4, 7);
    finger.translate(offset, -0.068, 0.007);
    return finger;
  });
  const raw: THREE.BufferGeometry[] = [palm, thumb, ...fingers];
  const ready = raw.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(ready, false);
  for (const part of raw) part.dispose();
  for (const part of ready) {
    if (!raw.includes(part)) part.dispose();
  }
  if (!merged) throw new Error("Hand-Geometrie fehlt.");
  merged.computeVertexNormals();
  return merged;
}

export const PED_SHOE_LIFT_M = 0.012;

export function shoeGeometry(): THREE.BufferGeometry {
  const sole = new THREE.BoxGeometry(0.13, 0.032, 0.28);
  sole.translate(0, 0.016, 0.035);
  const upper = new THREE.BoxGeometry(0.118, 0.068, 0.22);
  upper.translate(0, 0.058, 0.012);
  const toe = new THREE.SphereGeometry(0.056, 8, 6);
  toe.scale(1.08, 0.58, 1.18);
  toe.translate(0, 0.048, 0.13);
  const raw: THREE.BufferGeometry[] = [sole, upper, toe];
  const ready = raw.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(ready, false);
  for (const part of raw) part.dispose();
  for (const part of ready) {
    if (!raw.includes(part)) part.dispose();
  }
  if (!merged) throw new Error("Schuh-Geometrie fehlt.");
  merged.computeVertexNormals();
  return merged;
}

function faceHeadGeometry(radius: number, widthSeg = 12, heightSeg = 10): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, widthSeg, heightSeg);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (!pos || !uv) return geo;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const u = 0.5 + Math.atan2(x, z) / (Math.PI * 0.92);
    const v = 0.5 + (y / radius) * 0.46;
    uv.setXY(i, Math.max(0.02, Math.min(0.98, u)), Math.max(0.02, Math.min(0.98, v)));
  }
  uv.needsUpdate = true;
  return geo;
}

function lathePants(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.128, 0.0),
    new THREE.Vector2(0.136, 0.05),
    new THREE.Vector2(0.13, 0.14),
    new THREE.Vector2(0.0, 0.18),
  ];
  const geo = new THREE.LatheGeometry(profile, 24);
  geo.scale(0.94, 1, 0.86);
  geo.translate(0, 0.78, 0);
  geo.computeVertexNormals();
  return geo;
}

export interface CrowdRig {
  group: THREE.Group;
  place: (
    index: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    gait: number,
    bob: number,
    visible: boolean,
  ) => void;
  finish: () => void;
}

export function createCrowd(count: number): CrowdRig {
  const group = new THREE.Group();
  const looks = Array.from({ length: count }, (_, i) => PED_LOOKS[i % PED_LOOKS.length]!);
  const torsoMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: clothTexture("jacket", "#f2f0ea", "#d8d2c4"),
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.04,
    emissive: 0x1a1612,
    emissiveIntensity: 0.08,
    side: THREE.FrontSide,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.04,
    emissive: 0x141210,
    emissiveIntensity: 0.08,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    map: faceTexture({ skin: "#d7a07c", hair: "#2a2118" }),
    roughness: 0.62,
    metalness: 0,
    envMapIntensity: 0.02,
  });
  const neckMat = new THREE.MeshStandardMaterial({
    map: skinTexture("#d7a07c"),
    roughness: 0.62,
    metalness: 0,
    envMapIntensity: 0.02,
  });
  const torsoMeshes = ([0, 1, 2, 3] as const).map((kind) => {
    const mesh = new THREE.InstancedMesh(latheCoat(kind), torsoMat, count);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    return mesh;
  });
  const hips = new THREE.InstancedMesh(lathePants(), pantsMat, count);
  const heads = new THREE.InstancedMesh(faceHeadGeometry(0.128, 20, 16), skinMat, count);
  const necks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.058, 0.16, 12), neckMat, count);
  const thighs = new THREE.InstancedMesh(new THREE.CylinderGeometry(PED_THIGH_RADIUS, 0.07, 1, 14), pantsMat, count * 2);
  const shins = new THREE.InstancedMesh(new THREE.CylinderGeometry(PED_SHIN_RADIUS, 0.06, 1, 14), pantsMat, count * 2);
  const knees = new THREE.InstancedMesh(new THREE.SphereGeometry(0.072, 12, 10), pantsMat, count * 2);
  const shoulders = new THREE.InstancedMesh(new THREE.SphereGeometry(0.086, 12, 10), torsoMat, count * 2);
  const arms = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.058, 0.052, 1, 12), torsoMat, count * 2);
  const fores = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.044, 1, 12), torsoMat, count * 2);
  const hairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0 });
  const shoeMat = new THREE.MeshStandardMaterial({ map: shoeTexture(), roughness: 0.55 });
  const hairs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.126, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
    hairMat,
    count,
  );
  const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.118, 0.124, 0.048, 16), capMat, count);
  const shoes = new THREE.InstancedMesh(shoeGeometry(), shoeMat, count * 2);
  const handMat = new THREE.MeshStandardMaterial({
    map: skinTexture("#d7a07c"),
    roughness: 0.62,
    metalness: 0,
    envMapIntensity: 0.02,
  });
  const hands = new THREE.InstancedMesh(handGeometry(), handMat, count * 2);

  hips.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  hairs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  caps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  thighs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 6), 3);
  shins.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 6), 3);
  knees.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 6), 3);
  arms.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 6), 3);
  fores.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 6), 3);
  shoulders.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 6), 3);

  for (const mesh of [...torsoMeshes, hips, heads, necks, thighs, shins, knees, shoulders, arms, fores, hairs, caps, shoes, hands]) {
    mesh.castShadow = mesh === heads;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  const color = new THREE.Color();
  looks.forEach((look, i) => {
    for (const mesh of torsoMeshes) mesh.setColorAt(i, color.setHex(look.jacket));
    hips.setColorAt(i, color.setHex(look.pants));
    hairs.setColorAt(i, color.setHex(look.hair));
    caps.setColorAt(i, color.setHex(look.accent));
    thighs.setColorAt(i * 2, color.setHex(look.pants));
    thighs.setColorAt(i * 2 + 1, color.setHex(look.pants));
    shins.setColorAt(i * 2, color.setHex(look.pants));
    shins.setColorAt(i * 2 + 1, color.setHex(look.pants));
    knees.setColorAt(i * 2, color.setHex(look.pants));
    knees.setColorAt(i * 2 + 1, color.setHex(look.pants));
    arms.setColorAt(i * 2, color.setHex(look.jacket));
    arms.setColorAt(i * 2 + 1, color.setHex(look.jacket));
    fores.setColorAt(i * 2, color.setHex(look.jacket));
    fores.setColorAt(i * 2 + 1, color.setHex(look.jacket));
    shoulders.setColorAt(i * 2, color.setHex(look.jacket));
    shoulders.setColorAt(i * 2 + 1, color.setHex(look.jacket));
  });

  const setLimb = (
    mesh: THREE.InstancedMesh,
    index: number,
    px: number,
    py: number,
    pz: number,
    rx: number,
    scale: number,
  ) => {
    limb.position.set(px, py, pz);
    limb.rotation.set(rx, 0, 0);
    limb.scale.set(scale, scale, scale);
    limb.updateMatrix();
    dummy.matrix.multiplyMatrices(parent.matrix, limb.matrix);
    mesh.setMatrixAt(index, dummy.matrix);
  };

  const setBone = (
    mesh: THREE.InstancedMesh,
    index: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    baseLen: number,
  ) => {
    boneDir.set(bx - ax, by - ay, bz - az);
    const len = boneDir.length() || 0.001;
    limb.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
    limb.quaternion.setFromUnitVectors(boneUp, boneDir.multiplyScalar(1 / len));
    limb.scale.set(1, len / baseLen, 1);
    limb.updateMatrix();
    dummy.matrix.multiplyMatrices(parent.matrix, limb.matrix);
    mesh.setMatrixAt(index, dummy.matrix);
  };

  return {
    group,
    place(index, x, y, z, yaw, gait, bob, visible) {
      const scale = visible ? 1.06 : 0.001;
      parent.position.set(x, y + bob, z);
      parent.rotation.set(0, yaw + Math.PI, 0);
      parent.scale.setScalar(scale);
      parent.updateMatrix();

      dummy.matrix.copy(parent.matrix);
      const outfit = index % 4;
      torsoMeshes.forEach((mesh, kind) => {
        if (kind === outfit) {
          mesh.setMatrixAt(index, dummy.matrix);
          return;
        }
        limb.position.set(0, 0, 0);
        limb.rotation.set(0, 0, 0);
        limb.scale.setScalar(0.001);
        limb.updateMatrix();
        dummy.matrix.multiplyMatrices(parent.matrix, limb.matrix);
        mesh.setMatrixAt(index, dummy.matrix);
        dummy.matrix.copy(parent.matrix);
      });
      hips.setMatrixAt(index, dummy.matrix);
      limb.position.set(0, 1.49, 0.012);
      limb.rotation.set(0, 0, 0);
      limb.scale.setScalar(1);
      limb.updateMatrix();
      dummy.matrix.multiplyMatrices(parent.matrix, limb.matrix);
      necks.setMatrixAt(index, dummy.matrix);
      limb.position.set(0, 1.61, 0.014);
      limb.rotation.set(0.04, 0, 0);
      limb.updateMatrix();
      dummy.matrix.multiplyMatrices(parent.matrix, limb.matrix);
      heads.setMatrixAt(index, dummy.matrix);
      const wearsCap = index % 3 === 0;
      limb.position.set(0, 1.69, -0.028);
      limb.rotation.set(-0.38, 0, 0);
      limb.scale.setScalar(wearsCap ? 0.001 : 1);
      limb.updateMatrix();
      dummy.matrix.multiplyMatrices(parent.matrix, limb.matrix);
      hairs.setMatrixAt(index, dummy.matrix);
      limb.position.set(0, 1.725, 0.01);
      limb.rotation.set(0.08, 0, 0);
      limb.scale.setScalar(wearsCap ? 1 : 0.001);
      limb.updateMatrix();
      dummy.matrix.multiplyMatrices(parent.matrix, limb.matrix);
      caps.setMatrixAt(index, dummy.matrix);

      const swing = gait;
      const placeLeg = (slot: number, side: number, phase: number) => {
        const hipX = side * PED_HIP_X;
        const hipY = 0.78;
        const kneeY = 0.44;
        const ankleY = 0.055;
        const kneeZ = Math.sin(phase) * 0.14;
        const ankleZ = Math.sin(phase) * 0.09;
        const lift = Math.max(0, Math.sin(phase)) * 0.03;
        const kneeJointY = kneeY + lift * 0.4;
        setBone(thighs, slot, hipX, hipY, 0, hipX * 0.98, kneeJointY - 0.05, kneeZ, 1);
        setBone(shins, slot, hipX * 0.98, kneeJointY + 0.05, kneeZ, hipX * 0.96, ankleY + lift, ankleZ, 1);
        setLimb(knees, slot, hipX * 0.98, kneeJointY, kneeZ, 0, 1);
        setLimb(shoes, slot, hipX * 0.96, PED_SHOE_LIFT_M + lift, ankleZ + 0.02, 0, 1.08);
      };
      placeLeg(index * 2, -1, swing);
      placeLeg(index * 2 + 1, 1, -swing);

      const placeArm = (slot: number, side: number, phase: number) => {
        const shoulderX = side * PED_ARM_X;
        const shoulderY = 1.28;
        const elbowX = side * (PED_ARM_X + 0.004);
        const elbowY = 1.04;
        const elbowZ = 0.028 + Math.sin(phase) * 0.025;
        const wristX = side * (PED_ARM_X - 0.006);
        const wristY = 0.8;
        const wristZ = 0.042 + Math.sin(phase) * 0.025;
        limb.position.set(shoulderX - side * 0.02, shoulderY, 0.008);
        limb.rotation.set(0, 0, 0);
        limb.scale.set(1.18, 0.82, 1.05);
        limb.updateMatrix();
        dummy.matrix.multiplyMatrices(parent.matrix, limb.matrix);
        shoulders.setMatrixAt(slot, dummy.matrix);
        setBone(arms, slot, shoulderX, shoulderY - 0.02, 0.008, elbowX, elbowY, elbowZ, 1);
        setBone(fores, slot, elbowX, elbowY, elbowZ, wristX, wristY, wristZ, 1);
        limb.position.set(wristX, wristY - 0.028, wristZ + 0.012);
        limb.rotation.set(0.08, side * 0.55, side * 0.12);
        limb.scale.set(1.38, 1.38, 1.38);
        limb.updateMatrix();
        dummy.matrix.multiplyMatrices(parent.matrix, limb.matrix);
        hands.setMatrixAt(slot, dummy.matrix);
      };
      placeArm(index * 2, -1, -swing);
      placeArm(index * 2 + 1, 1, swing);
    },
    finish() {
      for (const mesh of [...torsoMeshes, hips, heads, necks, thighs, shins, knees, shoulders, arms, fores, hairs, caps, shoes, hands]) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
  };
}

export function createRiderMaterials(): {
  jersey: THREE.MeshStandardMaterial;
  shorts: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  helmet: THREE.MeshStandardMaterial;
  face: THREE.MeshStandardMaterial;
} {
  return {
    jersey: new THREE.MeshStandardMaterial({
      map: clothTexture("sport", "#1d63c4", "#f0d36a"),
      roughness: 0.5,
    }),
    shorts: new THREE.MeshStandardMaterial({
      map: clothTexture("jeans", "#1a1d22", "#2a2e34"),
      roughness: 0.62,
    }),
    skin: new THREE.MeshStandardMaterial({
      map: skinTexture("#d7a07c"),
      roughness: 0.58,
    }),
    face: new THREE.MeshStandardMaterial({
      map: faceTexture({ skin: "#d7a07c", hair: "#2a2118", glasses: true }),
      roughness: 0.55,
    }),
    helmet: new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.32, metalness: 0.18 }),
  };
}

export { faceHeadGeometry };
