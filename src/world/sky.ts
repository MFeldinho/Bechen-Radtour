import * as THREE from "three";
import type { WorldTextures } from "./textures";

export interface SkyRig {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  update: (x: number, y: number, z: number) => void;
}

export function createSky(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  textures: WorldTextures,
): SkyRig {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(textures.hdri).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.42;
  scene.background = textures.hdri;
  scene.fog = new THREE.FogExp2(0xd5e3ee, 0.00024);
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xe7f2ff, 0x5d6848, 0.22);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b0, 2.85);
  sun.position.set(180, 260, 90);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 320;
  sun.shadow.camera.left = -75;
  sun.shadow.camera.right = 75;
  sun.shadow.camera.top = 75;
  sun.shadow.camera.bottom = -75;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2.4;
  sun.shadow.intensity = 1;
  scene.add(sun);
  scene.add(sun.target);

  return {
    group: new THREE.Group(),
    sun,
    update(x: number, y: number, z: number) {
      sun.position.set(x + 70, y + 110, z + 38);
      sun.target.position.set(x, y, z);
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      sun.shadow.camera.updateProjectionMatrix();
    },
  };
}
