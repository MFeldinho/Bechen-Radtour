import * as THREE from "three";
import { lonLatToLocal } from "../game/coords";
import { POIS } from "../game/pois";
import { pbrMaterial, type WorldTextures } from "./textures";

function poi(id: string) {
  const item = POIS.find((entry) => entry.id === id);
  if (!item) {
    throw new Error(`POI fehlt: ${id}`);
  }
  return lonLatToLocal(item.lon, item.lat);
}

function addDonkey(root: THREE.Group, x: number, y: number, z: number, textures: WorldTextures): void {
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 7.4, 0.12, 36), pbrMaterial(textures.cobble, { roughness: 0.84 }));
  plaza.position.set(x, y + 0.08, z);
  plaza.receiveShadow = true;
  plaza.material.polygonOffset = true;
  plaza.material.polygonOffsetFactor = -2;
  root.add(plaza);

  const donkey = new THREE.Group();
  donkey.position.set(x + 1.6, y, z - 0.15);
  donkey.rotation.y = -Math.PI / 2;
  donkey.scale.setScalar(1.72);
  const stone = pbrMaterial(textures.cobble, { color: 0x9a9288, roughness: 0.78 });
  const bronze = new THREE.MeshStandardMaterial({
    color: 0x8a6234,
    metalness: 0.9,
    roughness: 0.28,
    envMapIntensity: 1.15,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, metalness: 0.7, roughness: 0.4 });

  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.05, 1.22), stone);
  pedestal.position.set(0, 0.58, 0);
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  donkey.add(pedestal);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.1, 1.34), stone);
  cap.position.set(0, 1.12, 0);
  donkey.add(cap);
  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 0.28, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xc9b48a, metalness: 0.55, roughness: 0.35 }),
  );
  plaque.position.set(0, 0.62, 0.63);
  donkey.add(plaque);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.92, 10, 16), bronze);
  body.rotation.z = Math.PI / 2;
  body.position.set(-0.04, 1.52, 0);
  body.castShadow = true;
  donkey.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), bronze);
  belly.scale.set(1.35, 0.85, 0.95);
  belly.position.set(-0.02, 1.42, 0);
  donkey.add(belly);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.7, 12), bronze);
  neck.position.set(0.58, 1.84, 0);
  neck.rotation.z = -0.88;
  neck.castShadow = true;
  donkey.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 14), bronze);
  head.scale.set(1.45, 0.82, 0.78);
  head.position.set(1.02, 2.08, 0);
  donkey.add(head);
  const muzzle = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.22, 6, 10), bronze);
  muzzle.rotation.z = Math.PI / 2;
  muzzle.position.set(1.32, 1.94, 0);
  donkey.add(muzzle);
  const mane = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.42, 4, 8), bronze);
  mane.position.set(0.62, 2.12, 0);
  mane.rotation.z = -0.7;
  donkey.add(mane);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.78, 8), bronze);
    ear.position.set(0.9, 2.58, side * 0.11);
    ear.rotation.z = side * 0.12;
    ear.rotation.x = side * 0.08;
    donkey.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), dark);
    eye.position.set(1.14, 2.1, side * 0.12);
    donkey.add(eye);
  }

  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.012, 0.62, 8), bronze);
  tail.position.set(-0.74, 1.32, 0);
  tail.rotation.z = 0.95;
  donkey.add(tail);

  for (const [lx, lz] of [
    [-0.34, -0.15],
    [-0.34, 0.15],
    [0.34, -0.15],
    [0.34, 0.15],
  ] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.062, 0.68, 10), bronze);
    leg.position.set(lx, 1.12, lz);
    leg.castShadow = true;
    donkey.add(leg);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.06, 8), dark);
    hoof.position.set(lx, 0.8, lz);
    donkey.add(hoof);
  }
  root.add(donkey);
}

function makeTownSign(): THREE.Group {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 2.4, 8),
    new THREE.MeshStandardMaterial({ color: 0x6b7076, metalness: 0.4, roughness: 0.4 }),
  );
  pole.position.y = 1.2;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#f4d000";
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 16;
    ctx.strokeRect(10, 10, 492, 236);
    ctx.fillStyle = "#111";
    ctx.font = "bold 92px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Bechen", 256, 150);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.72, 0.06),
    new THREE.MeshStandardMaterial({ map, roughness: 0.45 }),
  );
  board.position.y = 2.15;
  group.add(pole, board);
  group.traverse((node) => {
    if (node instanceof THREE.Mesh) node.castShadow = true;
  });
  return group;
}

export function createLandmarks(sample: (x: number, z: number) => number, textures: WorldTextures): THREE.Group {
  const root = new THREE.Group();
  const esel = poi("esel");
  addDonkey(root, esel.x, sample(esel.x, esel.z), esel.z, textures);

  const signA = makeTownSign();
  signA.position.set(esel.x + 18, sample(esel.x + 18, esel.z + 42), esel.z + 42);
  signA.rotation.y = 0.2;
  root.add(signA);
  const signB = makeTownSign();
  signB.position.set(esel.x - 16, sample(esel.x - 16, esel.z - 38), esel.z - 38);
  signB.rotation.y = Math.PI + 0.15;
  root.add(signB);
  return root;
}
