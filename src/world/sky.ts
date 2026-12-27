import * as THREE from "three";

export interface SkyRig {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  update: (x: number, z: number) => void;
}

export function createSky(scene: THREE.Scene, sample: (x: number, z: number) => number): SkyRig {
  scene.background = new THREE.Color(0x7eb6e8);
  scene.fog = new THREE.Fog(0xb9d4ea, 280, 1900);

  const hemi = new THREE.HemisphereLight(0xd7ecff, 0x6b7a4a, 0.72);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d0, 1.55);
  sun.position.set(180, 260, 90);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 520;
  sun.shadow.camera.left = -90;
  sun.shadow.camera.right = 90;
  sun.shadow.camera.top = 90;
  sun.shadow.camera.bottom = -90;
  sun.shadow.bias = -0.00025;
  scene.add(sun);
  scene.add(sun.target);

  const group = new THREE.Group();
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(18, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff4c8 }),
  );
  sunDisc.position.set(420, 520, 180);
  group.add(sunDisc);

  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf7fbff,
    roughness: 1,
    transparent: true,
    opacity: 0.82,
  });
  for (let i = 0; i < 11; i++) {
    const cloud = new THREE.Group();
    for (let k = 0; k < 5; k++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(18 + (k % 3) * 6, 10, 10), cloudMat);
      puff.position.set(k * 16 - 24, (k % 2) * 5, (k - 2) * 9);
      cloud.add(puff);
    }
    const cx = -900 + i * 190;
    const cz = -700 + (i % 5) * 280;
    const ground = sample(cx, cz);
    const lift = 340 + (i % 4) * 35;
    cloud.position.set(cx, ground + lift, cz);
    group.add(cloud);
  }
  scene.add(group);

  return {
    group,
    sun,
    update(x: number, z: number) {
      sun.position.set(x + 160, 240, z + 80);
      sun.target.position.set(x, 0, z);
      sun.target.updateMatrixWorld();
    },
  };
}
