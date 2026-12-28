import * as THREE from "three";
import type { RideState } from "../game/physics";

export interface BikeRig {
  root: THREE.Group;
  update: (state: RideState, time: number) => void;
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

function createWheel(rubber: THREE.Material, metal: THREE.Material, chrome: THREE.Material): THREE.Group {
  const wheel = new THREE.Group();
  const spinner = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(0.348, 0.046, 14, 32), rubber);
  tire.castShadow = true;
  spinner.add(tire);
  for (let i = 0; i < 32; i++) {
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.026), rubber);
    const ang = (i / 32) * Math.PI * 2;
    knob.position.set(Math.cos(ang) * 0.392, Math.sin(ang) * 0.392, (i % 2 === 0 ? 1 : -1) * 0.014);
    knob.rotation.z = ang;
    spinner.add(knob);
  }
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.312, 0.013, 8, 32), metal);
  spinner.add(rim);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.005, 22), chrome);
  disc.rotation.x = Math.PI / 2;
  spinner.add(disc);
  for (let i = 0; i < 32; i++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 0.6, 4), chrome);
    spoke.rotation.z = (i / 32) * Math.PI;
    spinner.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.1, 12), metal);
  hub.rotation.x = Math.PI / 2;
  spinner.add(hub);
  wheel.add(spinner);
  wheel.rotation.y = Math.PI / 2;
  wheel.userData.spinner = spinner;
  return wheel;
}

function createWing(material: THREE.Material, side: number): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.18, 0.55, 0.12, 1.42);
  shape.quadraticCurveTo(0.62, 1.18, 0.48, 0.72);
  shape.lineTo(0.2, 0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 1,
  });
  const wing = new THREE.Mesh(geo, material);
  wing.rotation.z = side * 0.12;
  wing.position.set(side * 0.16, 0.78, 0.02);
  wing.scale.set(side, 1, 1);
  wing.castShadow = true;
  return wing;
}

function solveTwoBone(
  hip: THREE.Vector3,
  target: THREE.Vector3,
  lenA: number,
  lenB: number,
  pole: THREE.Vector3,
): { knee: THREE.Vector3; ankle: THREE.Vector3 } {
  const toTarget = new THREE.Vector3().subVectors(target, hip);
  let dist = toTarget.length();
  const maxd = lenA + lenB - 0.001;
  const mind = Math.abs(lenA - lenB) + 0.001;
  dist = THREE.MathUtils.clamp(dist, mind, maxd);
  const dir = toTarget.normalize();
  const ankle = hip.clone().add(dir.clone().multiplyScalar(dist));
  const cosA = THREE.MathUtils.clamp((lenA * lenA + dist * dist - lenB * lenB) / (2 * lenA * dist), -1, 1);
  const proj = lenA * cosA;
  const height = Math.sqrt(Math.max(0, lenA * lenA - proj * proj));
  const poleDir = pole.clone().sub(hip);
  const axis = new THREE.Vector3().crossVectors(dir, poleDir).normalize();
  if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
  const bend = new THREE.Vector3().crossVectors(axis, dir).normalize();
  const knee = hip.clone().add(dir.clone().multiplyScalar(proj)).add(bend.multiplyScalar(height));
  return { knee, ankle };
}

function placeLimb(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length() || 0.001;
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.scale.set(1, len / (mesh.userData.baseLen as number), 1);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
}

function limbMesh(radius: number, length: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.02, length - radius * 2), 8, 12), material);
  mesh.castShadow = true;
  mesh.userData.baseLen = length;
  return mesh;
}

export function createBike(): BikeRig {
  const root = new THREE.Group();
  const lean = new THREE.Group();
  root.add(lean);

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xb4232c,
    metalness: 0.58,
    roughness: 0.26,
    envMapIntensity: 1.1,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, metalness: 0.35, roughness: 0.42 });
  const alu = new THREE.MeshStandardMaterial({ color: 0xc5ccd3, metalness: 0.86, roughness: 0.24, envMapIntensity: 1.2 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe8edf1, metalness: 0.96, roughness: 0.14, envMapIntensity: 1.3 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.92, metalness: 0.02 });
  const jersey = new THREE.MeshStandardMaterial({ color: 0x1d63c4, roughness: 0.52 });
  const jerseyDark = new THREE.MeshStandardMaterial({ color: 0x154a96, roughness: 0.55 });
  const shorts = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.62 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd7a07c, roughness: 0.62 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.32, metalness: 0.18, envMapIntensity: 0.95 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x2a3326, roughness: 0.7 });
  const glove = new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: 0.55 });
  const shoe = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.48 });
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0xcfd8e3,
    metalness: 0.45,
    roughness: 0.28,
    side: THREE.DoubleSide,
  });

  const rear = createWheel(rubber, alu, chrome);
  rear.position.set(0, 0.368, 0.54);
  const front = createWheel(rubber, alu, chrome);
  front.position.set(0, 0.368, -0.62);
  lean.add(rear, front);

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

  const stem = tubeBetween(new THREE.Vector3(0, 0.93, -0.46), new THREE.Vector3(0, 0.99, -0.55), 0.013, darkMat);
  const bars = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.7, 12), darkMat);
  bars.rotation.z = Math.PI / 2;
  bars.position.set(0, 1.0, -0.56);
  const gripL = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.13, 10), rubber);
  gripL.rotation.z = Math.PI / 2;
  gripL.position.set(-0.31, 1.0, -0.56);
  const gripR = gripL.clone();
  gripR.position.x = 0.31;
  const leverL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.01, 0.09), alu);
  leverL.position.set(-0.23, 0.982, -0.59);
  const leverR = leverL.clone();
  leverR.position.x = 0.23;
  lean.add(stem, bars, gripL, gripR, leverL, leverR);

  const post = tubeBetween(seatCluster, new THREE.Vector3(0, 0.97, 0.18), 0.012, alu);
  const saddle = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.2, 6, 10), darkMat);
  saddle.rotation.x = Math.PI / 2;
  saddle.scale.set(1.2, 1, 0.52);
  saddle.position.set(0, 1.0, 0.2);
  lean.add(post, saddle);

  const chainring = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.008, 8, 22), chrome);
  chainring.rotation.y = Math.PI / 2;
  chainring.position.copy(bb);
  const cassette = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.038, 0.04, 12), chrome);
  cassette.rotation.z = Math.PI / 2;
  cassette.position.set(0.06, 0.368, 0.54);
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
  lean.add(crank);

  const rider = new THREE.Group();
  lean.add(rider);

  const hips = new THREE.Mesh(new THREE.SphereGeometry(0.118, 18, 14), shorts);
  hips.scale.set(1.28, 0.7, 0.92);
  const torsoProfile = [
    new THREE.Vector2(0.09, 0),
    new THREE.Vector2(0.125, 0.05),
    new THREE.Vector2(0.138, 0.16),
    new THREE.Vector2(0.148, 0.3),
    new THREE.Vector2(0.12, 0.4),
    new THREE.Vector2(0.055, 0.45),
  ];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 18), jersey);
  torso.scale.set(1.08, 1, 0.78);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 12), jersey);
  chest.scale.set(1.22, 0.62, 0.68);
  const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.3, 6, 12), jersey);
  shoulders.rotation.z = Math.PI / 2;
  const pack = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.24, 8, 12), packMat);
  pack.scale.set(1.25, 1, 0.7);
  const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.22, 0.018), packMat);
  const strapR = strapL.clone();
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.1, 12), skin);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.088, 20, 16), skin);
  head.scale.set(0.86, 1.08, 0.94);
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), skin);
  jaw.scale.set(0.92, 0.62, 1.05);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.116, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.7), helmetMat);
  helmet.scale.set(1.02, 0.82, 1.32);
  const helmetTail = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), helmetMat);
  helmetTail.scale.set(1.15, 0.55, 1.35);
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.17, 0.014, 0.11),
    new THREE.MeshStandardMaterial({ color: 0x8a9098, metalness: 0.35, roughness: 0.28 }),
  );
  visor.rotation.x = 0.22;
  const vent = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.01, 0.08), jerseyDark);
  const ventB = vent.clone();
  rider.add(hips, torso, chest, shoulders, pack, strapL, strapR, neck, head, jaw, helmet, helmetTail, visor, vent, ventB);
  rider.traverse((node) => {
    if (node instanceof THREE.Mesh) node.castShadow = true;
  });

  const thighLen = 0.4;
  const shinLen = 0.4;
  const upperArmLen = 0.28;
  const lowerArmLen = 0.26;
  const thighL = limbMesh(0.058, thighLen, shorts);
  const thighR = limbMesh(0.058, thighLen, shorts);
  const shinL = limbMesh(0.04, shinLen, skin);
  const shinR = limbMesh(0.04, shinLen, skin);
  const shoeL = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.12, 4, 8), shoe);
  shoeL.rotation.x = Math.PI / 2;
  const shoeR = shoeL.clone();
  const upperL = limbMesh(0.042, upperArmLen, jersey);
  const upperR = limbMesh(0.042, upperArmLen, jersey);
  const lowerL = limbMesh(0.034, lowerArmLen, skin);
  const lowerR = limbMesh(0.034, lowerArmLen, skin);
  const handL = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.05, 4, 8), glove);
  handL.rotation.z = Math.PI / 2;
  const handR = handL.clone();
  rider.add(thighL, thighR, shinL, shinR, shoeL, shoeR, upperL, upperR, lowerL, lowerR, handL, handR);

  const wingL = createWing(wingMat, -1);
  const wingR = createWing(wingMat, 1);
  lean.add(wingL, wingR);

  const particleCount = 80;
  const particleGeo = new THREE.BufferGeometry();
  const particlePos = new Float32Array(particleCount * 3);
  particleGeo.setAttribute("position", new THREE.BufferAttribute(particlePos, 3));
  const particles = new THREE.Points(
    particleGeo,
    new THREE.PointsMaterial({ color: 0xd7f3ff, size: 0.07, transparent: true, opacity: 0.0, depthWrite: false }),
  );
  lean.add(particles);

  const hipL = new THREE.Vector3();
  const hipR = new THREE.Vector3();
  const pedalPosL = new THREE.Vector3();
  const pedalPosR = new THREE.Vector3();
  const shoulderL = new THREE.Vector3();
  const shoulderR = new THREE.Vector3();
  const gripPosL = new THREE.Vector3(-0.31, 1.0, -0.56);
  const gripPosR = new THREE.Vector3(0.31, 1.0, -0.56);

  return {
    root,
    update(state: RideState, time: number) {
      const compress = state.suspension * 0.07;
      root.position.set(state.x, state.height - 1.05 - compress, state.z);
      root.rotation.y = (-state.headingDeg * Math.PI) / 180;
      lean.rotation.z = (state.leanDeg * Math.PI) / 180;
      lean.rotation.x = (state.pitchDeg * Math.PI) / 180;
      (rear.userData.spinner as THREE.Group).rotation.z = state.wheelAngle;
      (front.userData.spinner as THREE.Group).rotation.z = state.wheelAngle;
      crank.rotation.x = state.crankAngle;

      const hipY = 1.03;
      const hipZ = 0.16;
      hips.position.set(0, hipY, hipZ);
      torso.position.set(0, hipY + 0.04, hipZ - 0.02);
      torso.rotation.x = 0.78;
      chest.position.set(0, hipY + 0.3, hipZ - 0.2);
      chest.rotation.x = 0.78;
      shoulders.position.set(0, hipY + 0.34, hipZ - 0.2);
      shoulders.rotation.x = 0.2;
      pack.position.set(0, hipY + 0.28, hipZ + 0.1);
      pack.rotation.x = 0.78;
      strapL.position.set(-0.07, hipY + 0.3, hipZ - 0.02);
      strapL.rotation.x = 0.7;
      strapR.position.set(0.07, hipY + 0.3, hipZ - 0.02);
      strapR.rotation.x = 0.7;
      neck.position.set(0, hipY + 0.42, hipZ - 0.3);
      neck.rotation.x = 0.32;
      head.position.set(0, hipY + 0.52, hipZ - 0.36);
      jaw.position.set(0, hipY + 0.46, hipZ - 0.4);
      helmet.position.set(0, hipY + 0.56, hipZ - 0.35);
      helmetTail.position.set(0, hipY + 0.54, hipZ - 0.24);
      visor.position.set(0, hipY + 0.5, hipZ - 0.48);
      vent.position.set(-0.03, hipY + 0.61, hipZ - 0.32);
      ventB.position.set(0.03, hipY + 0.61, hipZ - 0.32);

      pedalL.getWorldPosition(pedalPosL);
      pedalR.getWorldPosition(pedalPosR);
      lean.worldToLocal(pedalPosL);
      lean.worldToLocal(pedalPosR);
      hipL.set(-0.09, hipY - 0.02, hipZ);
      hipR.set(0.09, hipY - 0.02, hipZ);
      const leftLeg = solveTwoBone(hipL, pedalPosL, thighLen, shinLen, new THREE.Vector3(-0.12, hipY - 0.2, hipZ - 0.25));
      const rightLeg = solveTwoBone(hipR, pedalPosR, thighLen, shinLen, new THREE.Vector3(0.12, hipY - 0.2, hipZ - 0.25));
      placeLimb(thighL, hipL, leftLeg.knee);
      placeLimb(shinL, leftLeg.knee, leftLeg.ankle);
      placeLimb(thighR, hipR, rightLeg.knee);
      placeLimb(shinR, rightLeg.knee, rightLeg.ankle);
      shoeL.position.copy(leftLeg.ankle);
      shoeR.position.copy(rightLeg.ankle);

      shoulderL.set(-0.17, hipY + 0.34, hipZ - 0.21);
      shoulderR.set(0.17, hipY + 0.34, hipZ - 0.21);
      const leftArm = solveTwoBone(shoulderL, gripPosL, upperArmLen, lowerArmLen, new THREE.Vector3(-0.3, hipY + 0.1, hipZ - 0.2));
      const rightArm = solveTwoBone(shoulderR, gripPosR, upperArmLen, lowerArmLen, new THREE.Vector3(0.3, hipY + 0.1, hipZ - 0.2));
      placeLimb(upperL, shoulderL, leftArm.knee);
      placeLimb(lowerL, leftArm.knee, gripPosL);
      placeLimb(upperR, shoulderR, rightArm.knee);
      placeLimb(lowerR, rightArm.knee, gripPosR);
      handL.position.copy(gripPosL);
      handR.position.copy(gripPosR);

      const fly = state.flyBlend;
      wingL.scale.set(-Math.max(0.05, fly), Math.max(0.05, fly), 1);
      wingR.scale.set(Math.max(0.05, fly), Math.max(0.05, fly), 1);
      wingL.visible = fly > 0.05;
      wingR.visible = fly > 0.05;
      const mat = particles.material as THREE.PointsMaterial;
      mat.opacity = fly * 0.7 + (state.turbo ? 0.35 : 0);
      const attr = particleGeo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < particleCount; i++) {
        const drift = (time * 8 + i) % 6;
        attr.setXYZ(i, Math.sin(i * 1.7) * 0.4, 0.4 + (i % 5) * 0.08, 0.4 + drift);
      }
      attr.needsUpdate = true;
    },
  };
}
