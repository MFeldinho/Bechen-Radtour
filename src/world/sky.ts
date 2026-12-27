import * as THREE from "three";

export interface SkyRig {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  update: (x: number, z: number) => void;
}

export function createSky(scene: THREE.Scene): SkyRig {
  scene.background = new THREE.Color(0x7eb6e8);
  scene.fog = new THREE.Fog(0xb9d4ea, 220, 1750);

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
  sunDisc.position.set(420, 380, 180);
  group.add(sunDisc);

  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf7fbff,
    roughness: 1,
    transparent: true,
    opacity: 0.78,
  });
  for (let i = 0; i < 9; i++) {
    const cloud = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(16 + (k % 3) * 5, 10, 10), cloudMat);
      puff.position.set(k * 14 - 18, (k % 2) * 4, (k - 1.5) * 8);
      cloud.add(puff);
    }
    cloud.position.set(-700 + i * 180, 210 + (i % 3) * 18, -500 + (i % 4) * 220);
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
