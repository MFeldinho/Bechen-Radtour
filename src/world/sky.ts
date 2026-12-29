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
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = p * 2.07 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }
      void main() {
        vec3 dir = normalize(vDir);
        float u = atan(dir.z, dir.x) * 0.15915494309 + 0.5;
        float v = asin(clamp(dir.y, -1.0, 1.0)) * 0.31830988618 + 0.5;
        vec3 hdri = texture2D(skyMap, vec2(u, v)).rgb;
        float seam = min(u, 1.0 - u);
        vec3 seamCol = mix(texture2D(skyMap, vec2(0.001, v)).rgb, texture2D(skyMap, vec2(0.999, v)).rgb, 0.5);
        hdri = mix(seamCol, hdri, smoothstep(0.0, 0.035, seam));
        float luma = dot(hdri, vec3(0.2126, 0.7152, 0.0722));
        float height = clamp(dir.y, 0.0, 1.0);
        vec3 zenith = vec3(0.18, 0.32, 0.54);
        vec3 mid = vec3(0.78, 0.46, 0.28);
        vec3 horizon = vec3(1.18, 0.46, 0.16);
        vec3 sky = mix(horizon, mid, smoothstep(0.0, 0.28, height));
        sky = mix(sky, zenith, smoothstep(0.22, 0.82, height));
        float n = fbm(vec2(dir.x * 2.4 + dir.y * 0.7, dir.z * 2.4 - dir.y * 0.4));
        float n2 = fbm(vec2(dir.z * 4.6 + 1.8, dir.x * 4.6 + dir.y * 1.3));
        float cloudMask = smoothstep(0.40, 0.62, n * 0.72 + n2 * 0.28);
        float blob = 0.0;
        blob += smoothstep(0.22, 0.0, length((vec2(u, v) - vec2(0.16, 0.58)) * vec2(1.7, 3.4)));
        blob += smoothstep(0.26, 0.0, length((vec2(u, v) - vec2(0.38, 0.62)) * vec2(1.5, 3.1)));
        blob += smoothstep(0.20, 0.0, length((vec2(u, v) - vec2(0.61, 0.57)) * vec2(1.8, 3.6)));
        blob += smoothstep(0.18, 0.0, length((vec2(u, v) - vec2(0.84, 0.63)) * vec2(1.9, 3.3)));
        blob += smoothstep(0.16, 0.0, length((vec2(u, v) - vec2(0.05, 0.66)) * vec2(2.1, 3.8)));
        cloudMask = max(cloudMask, clamp(blob, 0.0, 1.0));
        cloudMask *= smoothstep(0.01, 0.08, height) * (1.0 - smoothstep(0.72, 0.96, height));
        float hdriCloud = smoothstep(0.34, 0.62, luma) * smoothstep(0.02, 0.12, height);
        cloudMask = max(cloudMask, hdriCloud * 0.85);
        vec3 cloudLit = vec3(1.55, 1.22, 0.88);
        vec3 cloudShade = vec3(0.98, 0.62, 0.40);
        vec3 cloudCol = mix(cloudShade, cloudLit, smoothstep(0.28, 0.70, n + blob * 0.35));
        sky = mix(sky, cloudCol, clamp(cloudMask, 0.0, 1.0) * 0.94);
        float haze = pow(1.0 - height, 1.05);
        sky = mix(sky, vec3(1.16, 0.50, 0.18), haze * 0.28);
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
  scene.fog = new THREE.FogExp2(0xc49262, 0.00052);
  const skyDome = createAfternoonSky(textures.hdri);
  scene.add(skyDome);
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xffe8c4, 0x3d9a38, 1.02);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd7a8, 2.35);
  sun.position.set(260, 52, 68);
  sun.castShadow = true;
  const mobileShadow = window.matchMedia("(pointer: coarse)").matches || Math.min(window.innerWidth, window.innerHeight) < 768;
  const shadowSize = mobileShadow ? 512 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.near = 8;
  sun.shadow.camera.far = 180;
  sun.shadow.camera.left = -65;
  sun.shadow.camera.right = 65;
  sun.shadow.camera.top = 65;
  sun.shadow.camera.bottom = -65;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 1.4;
  sun.shadow.intensity = 1;
  scene.add(sun);
  scene.add(sun.target);

  return {
    group: new THREE.Group(),
    sun,
    update(x: number, y: number, z: number) {
      skyDome.position.set(x, y, z);
      const texel = 130 / shadowSize;
      const sx = Math.round(x / texel) * texel;
      const sz = Math.round(z / texel) * texel;
      sun.position.set(sx + 132, y + 34, sz + 48);
      sun.target.position.set(sx, y, sz);
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
    },
  };
}
