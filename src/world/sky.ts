import * as THREE from "three";
import type { WorldTextures } from "./textures";

export interface SkyRig {
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  update: (x: number, y: number, z: number) => void;
}

function createAfternoonSky(hdri: THREE.Texture): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: true,
    uniforms: {
      skyMap: { value: hdri },
      sunDir: { value: new THREE.Vector3(0.62, 0.32, 0.18).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform sampler2D skyMap;
      uniform vec3 sunDir;
      void main() {
        vec3 dir = normalize(vDir);
        float u = atan(dir.z, dir.x) * 0.15915494309 + 0.5;
        float v = asin(clamp(dir.y, -1.0, 1.0)) * 0.31830988618 + 0.5;
        vec3 sky = texture2D(skyMap, vec2(u, v)).rgb;
        float luma = dot(sky, vec3(0.2126, 0.7152, 0.0722));
        vec3 warm = sky * vec3(1.08, 0.90, 0.70);
        sky = mix(vec3(luma), warm, 0.74);
        float haze = pow(1.0 - clamp(dir.y, 0.0, 1.0), 1.55);
        sky = mix(sky, vec3(0.78, 0.64, 0.46) * max(luma, 0.42), haze * 0.42);
        float sun = pow(max(dot(dir, normalize(sunDir)), 0.0), 64.0);
        sky += vec3(1.15, 0.78, 0.42) * sun * 0.28;
        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(3200, 32, 20), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

export function createSky(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  textures: WorldTextures,
): SkyRig {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(textures.hdri).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.26;
  scene.background = new THREE.Color(0xcbb79a);
  scene.fog = new THREE.FogExp2(0xcbb79a, 0.00038);
  const skyDome = createAfternoonSky(textures.hdri);
  scene.add(skyDome);
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xf0d3b0, 0x4a453c, 0.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffc090, 2.45);
  sun.position.set(210, 150, 70);
  sun.castShadow = true;
  const mobileShadow = window.matchMedia("(pointer: coarse)").matches || Math.min(window.innerWidth, window.innerHeight) < 768;
  sun.shadow.mapSize.set(mobileShadow ? 1024 : 2048, mobileShadow ? 1024 : 2048);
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
      skyDome.position.set(x, y, z);
      sun.position.set(x + 92, y + 74, z + 28);
      sun.target.position.set(x, y, z);
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      sun.shadow.camera.updateProjectionMatrix();
    },
  };
}
