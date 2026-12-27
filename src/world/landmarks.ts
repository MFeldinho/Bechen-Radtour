import * as THREE from "three";
import { lonLatToLocal } from "../game/coords";
import { POIS } from "../game/pois";
import { pbr, type WorldTextures } from "./textures";

function poi(id: string) {
  const item = POIS.find((entry) => entry.id === id);
  if (!item) {
    throw new Error(`POI fehlt: ${id}`);
  }
  return lonLatToLocal(item.lon, item.lat);
}

function addDonkey(root: THREE.Group, x: number, y: number, z: number, textures: WorldTextures): void {
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 0.18, 24), pbr(textures.plaza, { roughness: 0.8 }));
  plaza.position.set(x, y + 0.1, z);
  plaza.receiveShadow = true;
  root.add(plaza);

  const donkey = new THREE.Group();
  donkey.position.set(x + 1.8, y, z - 0.2);
  donkey.rotation.y = -Math.PI / 2;
  donkey.scale.setScalar(1.9);
  const stone = new THREE.MeshStandardMaterial({ color: 0x8d8680, roughness: 0.7 });
  const hide = new THREE.MeshStandardMaterial({ color: 0x7a6a5c, roughness: 0.78 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3f3832, roughness: 0.7 });

  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.9, 1.15), stone);
  pedestal.position.set(0, 0.55, 0);
  pedestal.castShadow = true;
  donkey.add(pedestal);

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.52, 0.42), hide);
  body.position.set(0, 1.34, 0);
  body.castShadow = true;
  donkey.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), hide);
  belly.scale.set(1.5, 0.85, 0.8);
  belly.position.set(-0.05, 1.28, 0);
  donkey.add(belly);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.55, 8), hide);
  neck.position.set(0.62, 1.62, 0);
  neck.rotation.z = -0.85;
  donkey.add(neck);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.24), hide);
  head.position.set(0.98, 1.86, 0);
  donkey.add(head);
  const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.18), hide);
  muzzle.position.set(1.28, 1.76, 0);
  donkey.add(muzzle);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.85, 6), hide);
    ear.position.set(0.86, 2.42, side * 0.13);
    ear.rotation.z = side * 0.12;
    donkey.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), dark);
    eye.position.set(1.16, 1.9, side * 0.1);
    donkey.add(eye);
  }

  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.02, 0.42, 6), hide);
  tail.position.set(-0.62, 1.28, 0);
  tail.rotation.z = 0.8;
  donkey.add(tail);

  for (const [lx, lz] of [
    [-0.3, -0.16],
    [-0.3, 0.16],
    [0.3, -0.16],
    [0.3, 0.16],
  ] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.58, 6), hide);
    leg.position.set(lx, 0.98, lz);
    donkey.add(leg);
  }
  root.add(donkey);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3b24, roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3d7a34, roughness: 0.86 });
  for (const [tx, tz, scale] of [
    [0, 18, 1.15],
    [-14, -4, 1.05],
    [16, 22, 1.2],
    [20, -12, 1.1],
    [-16, -4, 0.95],
    [4, 18, 1.0],
  ] as const) {
    const tree = new THREE.Group();
    const gy = y;
    tree.position.set(x + tx, gy, z + tz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.4, 6), trunkMat);
    trunk.position.y = 1.2;
    trunk.castShadow = true;
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 1), leafMat);
    crown.position.y = 3.2;
    crown.castShadow = true;
    tree.add(trunk, crown);
    tree.scale.setScalar(scale);
    root.add(tree);
  }
}

function addChurch(root: THREE.Group, x: number, y: number, z: number): void {
  const plaster = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.74 });
  const slate = new THREE.MeshStandardMaterial({ color: 0x3d434c, roughness: 0.62 });
  const nave = new THREE.Mesh(new THREE.BoxGeometry(16, 8.4, 9.2), plaster);
  nave.position.set(x, y + 4.2, z);
  nave.castShadow = true;
  nave.receiveShadow = true;
  root.add(nave);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(9.4, 3.6, 4), slate);
  roof.position.set(x, y + 10.1, z);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  root.add(roof);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(4.6, 22.5, 4.6), plaster);
  tower.position.set(x + 7.4, y + 11.25, z);
  tower.castShadow = true;
  root.add(tower);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(3.4, 10.2, 4), slate);
  spire.position.set(x + 7.4, y + 27.4, z);
  spire.rotation.y = Math.PI / 4;
  spire.castShadow = true;
  root.add(spire);
}

function addSchool(root: THREE.Group, x: number, y: number, z: number): void {
  const wall = new THREE.MeshStandardMaterial({ color: 0xf0e2b8, roughness: 0.76 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x8a3b2c, roughness: 0.68 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(18, 7.2, 11), wall);
  body.position.set(x, y + 3.6, z);
  body.castShadow = true;
  root.add(body);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(12.4, 3.2, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.set(x, y + 8.7, z);
  roof.castShadow = true;
  root.add(roof);
}

function addFireStation(root: THREE.Group, x: number, y: number, z: number): void {
  const wall = new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.74 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.6 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.45, metalness: 0.15 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(14, 6.2, 10), wall);
  body.position.set(x, y + 3.1, z);
  body.castShadow = true;
  root.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(14.6, 0.45, 10.6), roofMat);
  roof.position.set(x, y + 6.4, z);
  root.add(roof);
  for (const ox of [-3.4, 0, 3.4]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.6, 0.12), doorMat);
    door.position.set(x + ox, y + 1.9, z + 5.05);
    root.add(door);
  }
}

export function createLandmarks(sample: (x: number, z: number) => number, textures: WorldTextures): THREE.Group {
  const root = new THREE.Group();
  const esel = poi("esel");
  addDonkey(root, esel.x, sample(esel.x, esel.z), esel.z, textures);
  const church = poi("antonius");
  addChurch(root, church.x, sample(church.x, church.z), church.z);
  const school = poi("grundschule");
  addSchool(root, school.x, sample(school.x, school.z), school.z);
  const fire = poi("feuerwehr");
  addFireStation(root, fire.x, sample(fire.x, fire.z), fire.z);
  return root;
}
