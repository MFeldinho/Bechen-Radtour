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
      sunDir: { value: new THREE.Vector3(0.82, 0.12, 0.28).normalize() },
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
        vec3 hdri = texture2D(skyMap, vec2(u, v)).rgb;
        float luma = dot(hdri, vec3(0.2126, 0.7152, 0.0722));
        float height = clamp(dir.y, 0.0, 1.0);
        vec3 zenith = vec3(0.16, 0.30, 0.52);
        vec3 mid = vec3(0.78, 0.46, 0.28);
        vec3 horizon = vec3(1.18, 0.46, 0.16);
        vec3 sky = mix(horizon, mid, smoothstep(0.0, 0.28, height));
        sky = mix(sky, zenith, smoothstep(0.22, 0.82, height));
        sky = mix(sky, sky * (0.78 + luma * 0.45), 0.18);
        float haze = pow(1.0 - height, 1.05);
        sky = mix(sky, vec3(1.16, 0.50, 0.18), haze * 0.5);
        float sun = pow(max(dot(dir, normalize(sunDir)), 0.0), 28.0);
        sky += vec3(1.4, 0.72, 0.28) * sun * 0.7;
        sky += vec3(0.62, 0.26, 0.08) * pow(max(dot(dir, normalize(sunDir)), 0.0), 5.0) * 0.22;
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
  scene.environmentIntensity = 0.22;
  scene.background = new THREE.Color(0xc46a2e);
  scene.fog = new THREE.FogExp2(0xd08a4e, 0.00078);
  const skyDome = createAfternoonSky(textures.hdri);
  scene.add(skyDome);
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xffb56a, 0x2c2016, 0.26);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xff9438, 3.85);
  sun.position.set(260, 52, 68);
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
      sun.position.set(x + 132, y + 34, z + 48);
      sun.target.position.set(x, y, z);
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
      sun.shadow.camera.updateProjectionMatrix();
    },
  };
}
