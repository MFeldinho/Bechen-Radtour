import * as THREE from "three";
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
  { jacket: 0x1f4f8a, pants: 0x243044, hair: 0x2a2118, skin: 0xd7a07c, accent: 0x16365e, outfit: "hoodie" },
  { jacket: 0x3f6a32, pants: 0x2f3428, hair: 0x4a3420, skin: 0xc48a68, accent: 0x2a4424, outfit: "jacket" },
  { jacket: 0xa33a42, pants: 0x2c3038, hair: 0x1a1410, skin: 0xe0b090, accent: 0x6a242c, outfit: "leather" },
  { jacket: 0xd4b06a, pants: 0x3d4a62, hair: 0x6a4a28, skin: 0xd7a07c, accent: 0x8a6a32, outfit: "sport" },
  { jacket: 0x2a2e34, pants: 0x1e2228, hair: 0x111111, skin: 0xb87a58, accent: 0x3a4048, outfit: "leather" },
  { jacket: 0xc46a28, pants: 0x3a3428, hair: 0x3a2818, skin: 0xd7a07c, accent: 0x7a3e18, outfit: "jacket" },
  { jacket: 0x3d6aaa, pants: 0x2a4068, hair: 0x2c2018, skin: 0xc99574, accent: 0x244878, outfit: "hoodie" },
  { jacket: 0xe8d8b8, pants: 0x3a4550, hair: 0x8a6a40, skin: 0xe8c0a0, accent: 0xb8a888, outfit: "sport" },
];

const dummy = new THREE.Object3D();
const parent = new THREE.Object3D();
const limb = new THREE.Object3D();
const boneDir = new THREE.Vector3();
const boneUp = new THREE.Vector3(0, 1, 0);

const THIGH_LEN = 0.35;
const SHIN_LEN = 0.332;
const ARM_LEN = 0.312;
const FORE_LEN = 0.28;

function latheBody(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.15, 0.0),
    new THREE.Vector2(0.17, 0.08),
    new THREE.Vector2(0.155, 0.22),
    new THREE.Vector2(0.178, 0.36),
    new THREE.Vector2(0.205, 0.48),
    new THREE.Vector2(0.188, 0.56),
    new THREE.Vector2(0.12, 0.62),
    new THREE.Vector2(0.07, 0.66),
    new THREE.Vector2(0.0, 0.66),
  ];
  const geo = new THREE.LatheGeometry(profile, 12);
  geo.translate(0, 0.8, 0);
  return geo;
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
    const u = 0.5 + Math.atan2(x, z) / (Math.PI * 1.35);
    const v = 0.52 + (y / radius) * 0.42;
    uv.setXY(i, Math.max(0.02, Math.min(0.98, u)), Math.max(0.02, Math.min(0.98, v)));
  }
  uv.needsUpdate = true;
  return geo;
}

function lathePants(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.155, 0.0),
    new THREE.Vector2(0.168, 0.1),
    new THREE.Vector2(0.15, 0.28),
    new THREE.Vector2(0.0, 0.3),
  ];
  const geo = new THREE.LatheGeometry(profile, 10);
  geo.translate(0, 0.6, 0);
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
    map: clothTexture("hoodie", "#d8d2c8", "#8a8478"),
    roughness: 0.62,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    map: clothTexture("jeans", "#c8c4bc", "#3a3f46"),
    roughness: 0.74,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    map: faceTexture({ skin: "#d7a07c", hair: "#2a2118", glasses: true }),
    roughness: 0.58,
  });
  const torsos = new THREE.InstancedMesh(latheBody(), torsoMat, count);
  const hips = new THREE.InstancedMesh(lathePants(), pantsMat, count);
  const heads = new THREE.InstancedMesh(faceHeadGeometry(0.115, 12, 10), skinMat, count);
  const thighs = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.055, 0.24, 3, 6), pantsMat, count * 2);
  const shins = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.046, 0.24, 3, 6), pantsMat, count * 2);
  const knees = new THREE.InstancedMesh(new THREE.SphereGeometry(0.052, 8, 6), pantsMat, count * 2);
  const arms = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.046, 0.22, 3, 6), torsoMat, count * 2);
  const fores = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.04, 0.2, 3, 6), skinMat, count * 2);
  const hairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
  const shoeMat = new THREE.MeshStandardMaterial({ map: shoeTexture(), roughness: 0.55 });
  const hairs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.118, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat, count);
  const shoes = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.038, 0.12, 3, 6), shoeMat, count * 2);
  const hands = new THREE.InstancedMesh(new THREE.SphereGeometry(0.038, 8, 6), skinMat, count * 2);

  torsos.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  hips.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  heads.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  hairs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  thighs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 6), 3);
  shins.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 6), 3);
  knees.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 6), 3);
  arms.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 6), 3);

  for (const mesh of [torsos, hips, heads, thighs, shins, knees, arms, fores, hairs, shoes, hands]) {
    mesh.castShadow = mesh === torsos || mesh === heads;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  const color = new THREE.Color();
  looks.forEach((look, i) => {
    torsos.setColorAt(i, color.setHex(look.jacket));
    hips.setColorAt(i, color.setHex(look.pants));
    heads.setColorAt(i, color.setHex(look.skin));
    hairs.setColorAt(i, color.setHex(look.hair));
    thighs.setColorAt(i * 2, color.setHex(look.pants));
    thighs.setColorAt(i * 2 + 1, color.setHex(look.pants));
    shins.setColorAt(i * 2, color.setHex(look.pants));
    shins.setColorAt(i * 2 + 1, color.setHex(look.pants));
    knees.setColorAt(i * 2, color.setHex(look.pants));
    knees.setColorAt(i * 2 + 1, color.setHex(look.pants));
    arms.setColorAt(i * 2, color.setHex(look.jacket));
    arms.setColorAt(i * 2 + 1, color.setHex(look.jacket));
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
      parent.rotation.set(0, yaw, 0);
      parent.scale.setScalar(scale);
      parent.updateMatrix();

      dummy.matrix.copy(parent.matrix);
      torsos.setMatrixAt(index, dummy.matrix);
      hips.setMatrixAt(index, dummy.matrix);
      limb.position.set(0, 1.56, 0);
      limb.rotation.set(0, 0, 0);
      limb.scale.setScalar(1);
      limb.updateMatrix();
      dummy.matrix.multiplyMatrices(parent.matrix, limb.matrix);
      heads.setMatrixAt(index, dummy.matrix);
      limb.position.set(0, 1.64, 0.01);
      limb.rotation.set(-0.18, 0, 0);
      limb.updateMatrix();
      dummy.matrix.multiplyMatrices(parent.matrix, limb.matrix);
      hairs.setMatrixAt(index, dummy.matrix);

      const swing = gait;
      const placeLeg = (slot: number, side: number, phase: number) => {
        const hipX = side * 0.075;
        const hipY = 0.86;
        const kneeY = 0.47;
        const ankleY = 0.058;
        const kneeZ = Math.sin(phase) * 0.16;
        const ankleZ = Math.sin(phase) * 0.1;
        const lift = Math.max(0, Math.sin(phase)) * 0.03;
        const kneeJointY = kneeY + lift * 0.4;
        setBone(thighs, slot, hipX, hipY, 0, hipX * 0.96, kneeJointY - 0.02, kneeZ, THIGH_LEN);
        setBone(shins, slot, hipX * 0.96, kneeJointY + 0.02, kneeZ, hipX * 0.92, ankleY + lift, ankleZ, SHIN_LEN);
        setLimb(knees, slot, hipX * 0.96, kneeJointY, kneeZ, 0, 1);
        setLimb(shoes, slot, hipX * 0.92, 0.046 + lift, ankleZ + 0.035, Math.PI / 2, 1);
      };
      placeLeg(index * 2, -1, swing);
      placeLeg(index * 2 + 1, 1, -swing);

      const placeArm = (slot: number, side: number, phase: number) => {
        const shoulderX = side * 0.2;
        const shoulderY = 1.4;
        const elbowX = side * 0.22;
        const elbowY = 1.12;
        const elbowZ = Math.sin(phase) * 0.08;
        const wristX = side * 0.21;
        const wristY = 0.9;
        const wristZ = 0.04 + Math.sin(phase) * 0.1;
        setBone(arms, slot, shoulderX, shoulderY, -0.02, elbowX, elbowY, elbowZ, ARM_LEN);
        setBone(fores, slot, elbowX, elbowY, elbowZ, wristX, wristY, wristZ, FORE_LEN);
        setLimb(hands, slot, wristX, wristY - 0.02, wristZ, 0, 1);
      };
      placeArm(index * 2, -1, -swing);
      placeArm(index * 2 + 1, 1, swing);
    },
    finish() {
      for (const mesh of [torsos, hips, heads, thighs, shins, knees, arms, fores, hairs, shoes, hands]) {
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
