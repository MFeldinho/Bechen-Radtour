import * as THREE from "three";
import type { RideState } from "../game/physics";

export interface BikeRig {
  root: THREE.Group;
  update: (state: RideState, time: number) => void;
}

function tube(length: number, radius: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 8), material);
  mesh.castShadow = true;
  return mesh;
}

function createWheel(rubber: THREE.Material, metal: THREE.Material): THREE.Group {
  const wheel = new THREE.Group();
  const spinner = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.062, 10, 22), rubber);
  for (let i = 0; i < 16; i++) {
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.035), rubber);
    const ang = (i / 16) * Math.PI * 2;
    knob.position.set(Math.cos(ang) * 0.39, Math.sin(ang) * 0.39, 0);
    knob.rotation.z = ang;
    spinner.add(knob);
  }
  tire.castShadow = true;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.016, 8, 22), metal);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 16), metal);
  disc.rotation.x = Math.PI / 2;
  spinner.add(tire, rim, disc);
  for (let i = 0; i < 12; i++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.56, 5), metal);
    spoke.rotation.z = (i / 12) * Math.PI;
    spinner.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 10), metal);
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
  shape.lineTo(0.15, 1.35);
  shape.lineTo(0.55, 1.15);
  shape.lineTo(0.22, 0);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false });
  const wing = new THREE.Mesh(geo, material);
  wing.rotation.z = side * 0.15;
  wing.position.set(side * 0.18, 0.72, 0.05);
  wing.scale.set(side, 1, 1);
  return wing;
}

export function createBike(): BikeRig {
  const root = new THREE.Group();
  const lean = new THREE.Group();
  lean.scale.setScalar(1.42);
  root.add(lean);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0xb4232c, metalness: 0.55, roughness: 0.32 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2e33, metalness: 0.45, roughness: 0.38 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.86 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xc5c9ce, metalness: 0.8, roughness: 0.25 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x1f6feb, roughness: 0.62 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xe0b089, roughness: 0.7 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.35, metalness: 0.1 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x2f3b2a, roughness: 0.7 });
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0xdfe7ef,
    metalness: 0.25,
    roughness: 0.35,
    side: THREE.DoubleSide,
  });

  const rear = createWheel(rubber, metal);
  rear.position.set(0, 0.34, 0.52);
  const front = createWheel(rubber, metal);
  front.position.set(0, 0.34, -0.58);
  lean.add(rear, front);

  const down = tube(0.72, 0.028, frameMat);
  down.position.set(0, 0.62, -0.08);
  down.rotation.x = 1.05;
  const top = tube(0.52, 0.024, frameMat);
  top.position.set(0, 0.86, -0.02);
  top.rotation.x = Math.PI / 2;
  const seatTube = tube(0.48, 0.026, frameMat);
  seatTube.position.set(0, 0.68, 0.18);
  seatTube.rotation.x = 0.18;
  const chainStay = tube(0.5, 0.018, darkMat);
  chainStay.position.set(0, 0.4, 0.28);
  chainStay.rotation.x = 1.35;
  const forkL = tube(0.52, 0.018, darkMat);
  forkL.position.set(-0.05, 0.58, -0.5);
  forkL.rotation.x = 0.22;
  const forkR = forkL.clone();
  forkR.position.x = 0.05;
  const crown = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.06), darkMat);
  crown.position.set(0, 0.82, -0.46);
  lean.add(down, top, seatTube, chainStay, forkL, forkR, crown);

  const bars = tube(0.52, 0.016, darkMat);
  bars.rotation.z = Math.PI / 2;
  bars.position.set(0, 0.98, -0.48);
  const gripL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 8), rubber);
  gripL.rotation.z = Math.PI / 2;
  gripL.position.set(-0.28, 0.98, -0.48);
  const gripR = gripL.clone();
  gripR.position.x = 0.28;
  lean.add(bars, gripL, gripR);

  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.26), darkMat);
  saddle.position.set(0, 0.96, 0.2);
  lean.add(saddle);

  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.18, 8), new THREE.MeshStandardMaterial({ color: 0x4fc3f7 }));
  bottle.position.set(0.08, 0.7, 0.02);
  lean.add(bottle);

  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xaa0000 }));
  tail.position.set(0, 0.78, 0.42);
  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff1b0, emissiveIntensity: 0.8 }),
  );
  lamp.position.set(0, 0.9, -0.62);
  lean.add(tail, lamp);

  const crank = new THREE.Group();
  crank.position.set(0, 0.4, 0.02);
  const crankArmL = tube(0.16, 0.012, metal);
  crankArmL.position.set(-0.07, -0.08, 0);
  const crankArmR = tube(0.16, 0.012, metal);
  crankArmR.position.set(0.07, 0.08, 0);
  const pedalL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.05), darkMat);
  pedalL.position.set(-0.1, -0.16, 0);
  const pedalR = pedalL.clone();
  pedalR.position.set(0.1, 0.16, 0);
  crank.add(crankArmL, crankArmR, pedalL, pedalR);
  lean.add(crank);

  const rider = new THREE.Group();
  rider.position.set(0, 0.98, 0.08);
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.16), cloth);
  hips.position.set(0, 0.08, 0.06);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.28, 4, 8), cloth);
  torso.position.set(0, 0.34, -0.04);
  torso.rotation.x = 0.45;
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.1), packMat);
  pack.position.set(0, 0.36, 0.12);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), skin);
  head.position.set(0, 0.62, -0.16);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), helmetMat);
  helmet.position.set(0, 0.66, -0.16);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.08), darkMat);
  visor.position.set(0, 0.64, -0.27);
  rider.add(hips, torso, pack, head, helmet, visor);

  const glove = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.55 });
  const makeArm = (side: number) => {
    const arm = new THREE.Group();
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), cloth);
    shoulder.position.set(side * 0.18, 0.48, -0.06);
    const upper = tube(0.28, 0.042, cloth);
    upper.position.set(side * 0.26, 0.36, -0.18);
    upper.rotation.x = 0.95;
    upper.rotation.z = side * 0.55;
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), cloth);
    elbow.position.set(side * 0.32, 0.22, -0.32);
    const lower = tube(0.26, 0.036, cloth);
    lower.position.set(side * 0.3, 0.12, -0.44);
    lower.rotation.x = 1.2;
    lower.rotation.z = side * 0.12;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), glove);
    hand.position.set(side * 0.28, 0.01, -0.56);
    arm.add(shoulder, upper, elbow, lower, hand);
    return arm;
  };
  rider.add(makeArm(-1), makeArm(1));

  const thighL = new THREE.Group();
  const thighR = new THREE.Group();
  thighL.position.set(-0.08, 0.04, 0.04);
  thighR.position.set(0.08, 0.04, 0.04);
  const thighMeshL = tube(0.32, 0.045, cloth);
  thighMeshL.position.set(0, -0.16, 0);
  const shinL = new THREE.Group();
  shinL.position.set(0, -0.32, 0);
  const shinMeshL = tube(0.3, 0.038, cloth);
  shinMeshL.position.set(0, -0.15, 0);
  shinL.add(shinMeshL);
  thighL.add(thighMeshL, shinL);
  const thighMeshR = thighMeshL.clone();
  const shinR = shinL.clone();
  thighR.add(thighMeshR, shinR);
  rider.add(thighL, thighR);
  lean.add(rider);

  const wingL = createWing(wingMat, -1);
  const wingR = createWing(wingMat, 1);
  lean.add(wingL, wingR);

  const particleCount = 80;
  const particleGeo = new THREE.BufferGeometry();
  const particlePos = new Float32Array(particleCount * 3);
  particleGeo.setAttribute("position", new THREE.BufferAttribute(particlePos, 3));
  const particles = new THREE.Points(
    particleGeo,
    new THREE.PointsMaterial({ color: 0xd7f3ff, size: 0.08, transparent: true, opacity: 0.0, depthWrite: false }),
  );
  lean.add(particles);

  return {
    root,
    update(state: RideState, time: number) {
      root.position.set(state.x, state.height - 1.05 + state.suspension * -0.08, state.z);
      root.rotation.y = (-state.headingDeg * Math.PI) / 180;
      lean.rotation.z = (state.leanDeg * Math.PI) / 180;
      lean.rotation.x = (state.pitchDeg * Math.PI) / 180;
      (rear.userData.spinner as THREE.Group).rotation.z = state.wheelAngle;
      (front.userData.spinner as THREE.Group).rotation.z = state.wheelAngle;
      crank.rotation.x = state.crankAngle;
      const pedal = state.crankAngle;
      thighL.rotation.x = Math.sin(pedal) * 0.55;
      shinL.rotation.x = Math.max(0.1, Math.cos(pedal) * 0.7);
      thighR.rotation.x = Math.sin(pedal + Math.PI) * 0.55;
      shinR.rotation.x = Math.max(0.1, Math.cos(pedal + Math.PI) * 0.7);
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
