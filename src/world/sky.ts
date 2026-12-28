import * as THREE from "three";
import type { WorldTextures } from "./textures";

export interface SkyRig {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  update: (x: number, z: number) => void;
}

export function createSky(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  textures: WorldTextures,
): SkyRig {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(textures.hdri).texture;
  scene.environment = env;
  scene.background = textures.hdri;
  scene.fog = new THREE.FogExp2(0xc5d4e0, 0.00028);
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xe7f2ff, 0x5d6a42, 0.34);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b0, 2.35);
  sun.position.set(180, 260, 90);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 8;
  sun.shadow.camera.far = 280;
  sun.shadow.camera.left = -52;
  sun.shadow.camera.right = 52;
  sun.shadow.camera.top = 52;
  sun.shadow.camera.bottom = -52;
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);

  return {
    group: new THREE.Group(),
    sun,
    update(x: number, z: number) {
      sun.position.set(x + 70, 120, z + 38);
      sun.target.position.set(x, 0, z);
      sun.target.updateMatrixWorld();
    },
  };
}
