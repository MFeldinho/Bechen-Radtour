import "./style.css";
import * as THREE from "three";
import { createBike } from "./bike/model";
import { ChaseCamera } from "./camera/chase";
import { GameAudio } from "./game/audio";
import { CHECKPOINTS, collectNearby, headingToCheckpoint, nextOpenCheckpoint } from "./game/checkpoints";
import { headingBetween, localToLonLat, lonLatToLocal } from "./game/coords";
import { districtName } from "./game/districts";
import { InputController } from "./game/input";
import { createRideState, type RideState } from "./game/physics";
import { loadLod2Footprint } from "./game/lod2Footprint";
import { activeProfileName, readPhoneProfile } from "./game/phoneProfile";
import { frameStats, perfHoldSecond, perfOverlayWanted, perfRideBlocksSave, rideAlongRoute, showPerfPanel } from "./game/perfRide";
import { createInstanceCull } from "./world/instanceCull";
import { settleRideLanding } from "./game/rideCollision";
import { advanceRide } from "./game/rideStep";
import { terrainSlope } from "./game/terrainSlope";
import { scenicRoadPoint } from "./game/teleport";
import { type Poi } from "./game/pois";
import { applyAirBonus, applyCollect, createScoreState, decayCombo } from "./game/score";
import {
  loadCollected,
  loadMuted,
  loadScore,
  resetCollected,
  resetScore,
  saveCollected,
  saveMuted,
  saveScore,
} from "./game/storage";
import { createHud } from "./ui/hud";
import { Minimap } from "./ui/minimap";
import { createOrientationGate } from "./ui/orientation";
import { createStartScreen } from "./ui/startScreen";
import { markCheckpointCollected, pulseCheckpoints, resetCheckpointMarkers } from "./world/props";
import { collectRoadSamples, nearestRoad } from "./world/roadside";
import { ASPHALT_MAIN_LIFT } from "./world/roads";
import { buildWorld } from "./world/scene";
import { createBikeBlocked, createCameraBlocked } from "./camera/obstacles";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("App-Wurzel fehlt.");
}

app.innerHTML = `<div id="scene" data-testid="scene"></div><div id="hudRoot"></div>`;

const qaMode = new URLSearchParams(window.location.search).get("qa") === "1";
if (qaMode) {
  let seed = 1;
  Math.random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}
const audio = new GameAudio();
audio.setMuted(loadMuted());
const startScreen = createStartScreen(app, () => audio.unlock());
if (qaMode) startScreen.hideImmediate();
const orientationGate = qaMode ? null : createOrientationGate(app);

const hud = createHud(document.querySelector("#hudRoot") as HTMLElement);
const input = new InputController();
const cameraRig = new ChaseCamera();

let ride: RideState = createRideState();
let collected = loadCollected();
let score = loadScore();
let lastTime = performance.now();
let lastTurbo = false;
let lastMode = ride.mode;
let lastAirborne = false;
let collectArmed = false;
let lastCamX = ride.x;
let lastCamZ = ride.z;

async function boot(): Promise<void> {
  const loadStarted = performance.now();
  const perfMode = perfOverlayWanted(window.location.search);
  const blockSave = perfRideBlocksSave(window.location.search);
  hud.setStatus("Echte Bechen-Daten werden geladen …");
  const container = document.querySelector("#scene") as HTMLElement;
  hud.setStatus("3D-Welt wird aufgebaut …");
  const world = await buildWorld(container);
  const data = world.data;
  const bike = createBike();
  bike.root.name = "bike";
  world.scene.add(bike.root);
  for (const id of collected) {
    markCheckpointCollected(world.checkpoints, id);
  }
  const minimap = new Minimap(hud.minimapCanvas, data.roads, data.buildings);
  minimap.setCollected(collected);
  const roadSamples = collectRoadSamples(data.roads, 480);
  const buildingTops = await loadLod2Footprint(world.liftAt, world.sample);
  const village = world.scene.getObjectByName("village");
  const hedges = [
    ...(((village?.userData.hedges as { x: number; z: number; yaw: number; width: number; length: number }[] | undefined) ?? [])),
    ...(((village?.userData.coreHedges as { x: number; z: number; yaw: number; width: number; length: number }[] | undefined) ?? [])),
  ];
  const donkeyData = world.scene.getObjectByName("landmarks")?.userData.donkey as
    | { origin: { x: number; z: number }; yaw: number; halfLength: number; halfWidth: number; height: number }
    | undefined;
  const obstacleSource = {
    insideBuilding: buildingTops.inside,
    buildingTop: buildingTops.top,
    ground: world.sample,
    trees: (world.vegetation.group.userData.trees as { x: number; z: number; scale: number; kind?: "leaf" | "pine" | "bush" }[] | undefined) ?? [],
    hedges,
    donkey: donkeyData
      ? {
          x: donkeyData.origin.x,
          z: donkeyData.origin.z,
          yaw: donkeyData.yaw,
          halfLength: donkeyData.halfLength,
          halfWidth: donkeyData.halfWidth,
          height: donkeyData.height,
        }
      : null,
  };
  cameraRig.blocked = createCameraBlocked(obstacleSource);
  const bikeBlocked = createBikeBlocked(obstacleSource);
  const phoneProfile = readPhoneProfile();
  const instanceCull = phoneProfile ? createInstanceCull(world.scene) : null;
  if (perfMode) {
    startScreen.hideImmediate();
    world.traffic.group.visible = false;
  }

  const groundNow = () => world.sample(ride.x, ride.z);
  ride = createRideState(groundNow());

  hud.bind({
    onTeleport: (poi: Poi) => {
      const local = lonLatToLocal(poi.lon, poi.lat);
      if (poi.id === "antonius") {
        ride.x = -80;
        ride.z = -0.4;
        ride.headingDeg = headingBetween(ride.x, ride.z, -126, -14);
        cameraRig.lookLift = 2.6;
      } else {
        cameraRig.lookLift = 0;
        const snapped = scenicRoadPoint(data.roads, data.buildings, local.x, local.z, poi.id);
        ride.x = snapped.x;
        ride.z = snapped.z;
        ride.headingDeg = headingBetween(ride.x, ride.z, local.x, local.z);
      }
      const geo = localToLonLat(ride.x, ride.z);
      ride.lon = geo.lon;
      ride.lat = geo.lat;
      ride.speedMps = 0;
      const free = settleRideLanding(ride, ride, bikeBlocked, world.sample);
      ride.x = free.x;
      ride.z = free.z;
      const geoFree = localToLonLat(ride.x, ride.z);
      ride.lon = geoFree.lon;
      ride.lat = geoFree.lat;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      cameraRig.snap();
    },
    onResetCheckpoints: () => {
      collected = new Set();
      resetCollected();
      resetScore();
      score = createScoreState();
      resetCheckpointMarkers(world.checkpoints);
      minimap.setCollected(collected);
      hud.setCollectFlash("Checkpoints zurückgesetzt.");
    },
    onToggleMute: () => {
      audio.setMuted(!audio.muted);
      saveMuted(audio.muted);
    },
    onTurbo: (active) => {
      input.touchTurbo = active;
    },
    onFly: () => {
      input.touchFly = true;
      input.touchFly = false;
    },
    onHop: () => {
      input.touchHop = true;
      input.touchHop = false;
    },
    onClimb: (value) => {
      input.touchClimb = value;
    },
    onResetRide: () => {
      input.touchReset = true;
    },
    onStick: (steer, throttle) => {
      input.touchSteer = steer;
      input.touchThrottle = throttle;
    },
  });

  document.body.dataset.bikeReady = "1";
  document.body.dataset.checkpointsReady = "1";
  hud.setStatus("Gute Fahrt durch Bechen!");

  startScreen.setReady(true);

  const releaseWorld = () => {
    world.renderer.dispose();
    world.renderer.forceContextLoss();
    world.renderer.domElement.remove();
  };
  window.addEventListener("pagehide", releaseWorld);
  window.addEventListener("beforeunload", releaseWorld);

  const renderScene = (now: number) => {
    bike.root.visible = !cameraRig.inspect;
    bike.update(ride, now / 1000, world.sample);
    world.traffic.update(qaMode ? 0 : now / 1000, 0.016, ride.x, ride.z);
    cameraRig.update(world.camera, ride, 0.016, world.sample);
    world.sky.update(ride.x, ride.height, ride.z);
    world.vegetation.update(qaMode ? 0 : now / 1000, {
      x: world.camera.position.x,
      z: world.camera.position.z,
      phone: phoneProfile,
    });
    instanceCull?.update(
      world.camera.position.x,
      world.camera.position.z,
      ride.mode === "fly",
      world.camera.position.y - world.sample(ride.x, ride.z),
    );
    pulseCheckpoints(world.checkpoints, now / 1000);
    hud.update(ride, collected.size, score, null);
    const near = nearestRoad(roadSamples, ride.x, ride.z);
    hud.setDistrict(districtName(ride.x, ride.z, near?.sample.name ?? ""));
    const donkeyDist = Math.hypot(ride.x - 19.68, ride.z + 13.03);
    const donkey = new THREE.Vector3(19.68, world.sample(19.68, -13.03) + 2.55, -13.03);
    donkey.project(world.camera);
    const labelVisible =
      donkey.z < 1 &&
      donkeyDist < 22 &&
      Math.abs(donkey.x) < 0.92 &&
      Math.abs(donkey.y) < 0.92;
    hud.setPlaceLabel(
      "Bechener Esel",
      (donkey.x * 0.5 + 0.5) * container.clientWidth,
      (-donkey.y * 0.5 + 0.5) * container.clientHeight - 18,
      labelVisible,
    );
    minimap.draw(ride);
    world.renderer.render(world.scene, world.camera);
  };

  const applyQaMode = (mode: string) => {
    cameraRig.close = mode === "nah" || mode === "raeder";
    cameraRig.wheels = mode === "raeder";
    cameraRig.inspect = null;
    if (mode === "kirche" || mode === "antonius") {
      ride.x = -80;
      ride.z = -0.4;
      ride.headingDeg = headingBetween(ride.x, ride.z, -126, -14);
      cameraRig.lookLift = 2.6;
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
    } else if (mode === "fassade") {
      ride.x = -80;
      ride.z = -0.4;
      ride.headingDeg = headingBetween(ride.x, ride.z, -92, 6);
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      const ground = world.sample(-88, 5.5);
      cameraRig.inspect = {
        x: -80.5,
        y: ground + 2.6,
        z: 1.2,
        lookX: -90.5,
        lookY: ground + 3.4,
        lookZ: 6.8,
      };
    } else if (mode === "flug" || mode === "fly") {
      cameraRig.lookLift = 0;
      ride.x = 5;
      ride.z = 24;
      ride.headingDeg = 18;
      ride.mode = "fly";
      ride.flyBlend = 1;
      ride.speedMps = 12;
      ride.height = world.sample(ride.x, ride.z) + 32;
    } else if (mode === "nah" || mode === "raeder") {
      cameraRig.lookLift = mode === "raeder" ? -0.15 : 0.15;
      ride.x = 9.2;
      ride.z = 20.8;
      ride.headingDeg = headingBetween(ride.x, ride.z, 6.5, 16.5);
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
    } else if (mode === "zebrastreifen-start") {
      const zebra = world.scene.getObjectByName("village")?.userData.zebra as { x: number; z: number; yaw: number } | undefined;
      const zx = zebra?.x ?? 8.2;
      const zz = zebra?.z ?? 16.4;
      const yaw = zebra?.yaw ?? 0.3;
      const ground = world.sample(zx, zz);
      const forwardX = -Math.sin(yaw);
      const forwardZ = -Math.cos(yaw);
      ride.x = zx - forwardX * 7.4;
      ride.z = zz - forwardZ * 7.4;
      ride.headingDeg = headingBetween(ride.x, ride.z, zx, zz);
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      cameraRig.inspect = {
        x: zx - forwardX * 8.2 + forwardZ * 1.6,
        y: ground + 1.72,
        z: zz - forwardZ * 8.2 - forwardX * 1.6,
        lookX: zx + forwardX * 1.4,
        lookY: ground + 0.15,
        lookZ: zz + forwardZ * 1.4,
      };
    } else if (mode === "kreisel-zufahrt") {
      const islandX = 19.68;
      const islandZ = -13.03;
      const fromX = 5;
      const fromZ = 24;
      const dx = islandX - fromX;
      const dz = islandZ - fromZ;
      const len = Math.hypot(dx, dz) || 1;
      const mouthX = islandX - (dx / len) * 16.2;
      const mouthZ = islandZ - (dz / len) * 16.2;
      const ground = world.sample(mouthX, mouthZ);
      ride.x = mouthX - (dx / len) * 4.5;
      ride.z = mouthZ - (dz / len) * 4.5;
      ride.headingDeg = headingBetween(ride.x, ride.z, islandX, islandZ);
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      cameraRig.inspect = {
        x: mouthX - (dx / len) * 5.2,
        y: ground + 1.62,
        z: mouthZ - (dz / len) * 5.2,
        lookX: mouthX + (dx / len) * 3.4,
        lookY: ground + 0.35,
        lookZ: mouthZ + (dz / len) * 3.4,
      };
    } else if (mode === "zebra") {
      const zebra = world.scene.getObjectByName("village")?.userData.zebra as { x: number; z: number; yaw: number } | undefined;
      const zx = zebra?.x ?? 8.2;
      const zz = zebra?.z ?? 16.4;
      const yaw = zebra?.yaw ?? 0.3;
      const ground = world.sample(zx, zz);
      const forwardX = -Math.sin(yaw);
      const forwardZ = -Math.cos(yaw);
      ride.x = 5;
      ride.z = 24;
      ride.headingDeg = 18;
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      cameraRig.inspect = {
        x: zx - forwardX * 6.2 + Math.cos(yaw) * 2.4,
        y: ground + 5.2,
        z: zz - forwardZ * 6.2 - Math.sin(yaw) * 2.4,
        lookX: zx,
        lookY: ground + 0.15,
        lookZ: zz,
      };
    } else if (mode === "bank" || mode === "schild") {
      const village = world.scene.getObjectByName("village");
      const bench = village?.userData.bench as
        | { x: number; z: number; yaw: number; roadX?: number; roadZ?: number }
        | undefined;
      const sign = village?.userData.streetSign as { x: number; z: number } | undefined;
      const bx = bench?.x ?? 1.2;
      const bz = bench?.z ?? 20.4;
      const sx = sign?.x ?? bx;
      const sz = sign?.z ?? bz;
      const lookX = bx * 0.55 + sx * 0.45;
      const lookZ = bz * 0.55 + sz * 0.45;
      const ground = world.sample(lookX, lookZ);
      const roadX = bench?.roadX ?? bx;
      const roadZ = bench?.roadZ ?? bz;
      const toRoadX = roadX - bx;
      const toRoadZ = roadZ - bz;
      const toRoadLen = Math.hypot(toRoadX, toRoadZ) || 1;
      ride.x = 5;
      ride.z = 24;
      ride.headingDeg = 18;
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      cameraRig.inspect = {
        x: lookX + (toRoadX / toRoadLen) * 6.4,
        y: ground + 2.35,
        z: lookZ + (toRoadZ / toRoadLen) * 6.4,
        lookX,
        lookY: ground + 1.55,
        lookZ,
      };
    } else if (mode === "esel-oben") {
      ride.x = 19.68;
      ride.z = -13.03;
      ride.headingDeg = 18;
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      const ground = world.sample(19.68, -13.03);
      cameraRig.inspect = {
        x: 19.68,
        y: ground + 12.4,
        z: -12.15,
        lookX: 19.68,
        lookY: ground + 2.55,
        lookZ: -13.03,
      };
    } else if (mode === "ortstafel") {
      const signs = (world.scene.getObjectByName("landmarks")?.userData.townSigns ?? []) as { x: number; z: number; yaw: number }[];
      const sign = signs[0] ?? { x: 11.4, z: 16.5, yaw: 0.18 };
      const ground = world.sample(sign.x, sign.z);
      ride.x = sign.x;
      ride.z = sign.z;
      ride.headingDeg = 18;
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = ground + 1.05;
      cameraRig.inspect = {
        x: sign.x + Math.sin(sign.yaw) * 6.2,
        y: ground + 2.4,
        z: sign.z - Math.cos(sign.yaw) * 6.2,
        lookX: sign.x,
        lookY: ground + 1.7,
        lookZ: sign.z,
      };
    } else if (mode === "esel-fahrer") {
      ride.x = 14.4;
      ride.z = -1.6;
      ride.headingDeg = headingBetween(14.4, -1.6, 19.68, -13.03);
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      cameraRig.inspect = null;
      cameraRig.close = false;
    } else if (mode === "kreisel") {
      ride.x = 5;
      ride.z = 24;
      ride.headingDeg = 18;
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      const ground = world.sample(19.68, -13.03);
      cameraRig.inspect = {
        x: 19.68,
        y: ground + 42,
        z: -13.03,
        lookX: 19.68,
        lookY: ground + 0.2,
        lookZ: -13.02,
      };
    } else if (mode === "dorfkern") {
      cameraRig.lookLift = 0;
      ride = createRideState(world.sample(5, 24));
    } else if (mode === "kreisel-fahrt") {
      ride.x = 8.2;
      ride.z = 6.4;
      ride.headingDeg = headingBetween(8.2, 6.4, 19.68, -13.03);
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      const ground = world.sample(16.4, -6.2);
      cameraRig.inspect = {
        x: 11.2,
        y: ground + 2.15,
        z: 1.8,
        lookX: 18.4,
        lookY: ground + 0.25,
        lookZ: -9.6,
      };
    } else if (mode === "kreisel-flug") {
      ride.x = 19.68;
      ride.z = -13.03;
      ride.headingDeg = 18;
      ride.mode = "fly";
      ride.flyBlend = 1;
      ride.height = world.sample(ride.x, ride.z) + 28;
      const ground = world.sample(19.68, -13.03);
      cameraRig.inspect = {
        x: 8,
        y: ground + 26,
        z: 8,
        lookX: 19.68,
        lookY: ground + 0.4,
        lookZ: -13.03,
      };
    } else if (mode === "gleitschirm") {
      ride.x = 5;
      ride.z = 24;
      ride.headingDeg = 18;
      ride.mode = "fly";
      ride.flyBlend = 1;
      ride.height = world.sample(ride.x, ride.z) + 18;
      bike.update(ride, 0, world.sample);
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      cameraRig.inspect = null;
      cameraRig.close = false;
      cameraRig.lookLift = 0;
    } else if (mode === "tonne") {
      ride.x = 5;
      ride.z = 24;
      ride.headingDeg = 18;
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      const village = world.scene.getObjectByName("village");
      const bench = village?.userData.bench as { x: number; z: number } | undefined;
      const storedBins = (village?.userData.litterBins ?? []) as { x: number; y: number; z: number; yaw: number }[];
      const anchorX = bench?.x ?? 2.4;
      const anchorZ = bench?.z ?? 19.6;
      const bin = { x: anchorX, y: world.sample(anchorX, anchorZ), z: anchorZ, yaw: 0, found: false };
      let best = Infinity;
      for (const item of storedBins) {
        const dist = Math.hypot(item.x - anchorX, item.z - anchorZ);
        if (dist < best) {
          best = dist;
          bin.x = item.x;
          bin.y = item.y;
          bin.z = item.z;
          bin.yaw = item.yaw;
          bin.found = true;
        }
      }
      world.scene.traverse((node) => {
        if (node.name !== "litter-bin") return;
        const dist = Math.hypot(node.position.x - anchorX, node.position.z - anchorZ);
        if (dist < best) {
          best = dist;
          bin.x = node.position.x;
          bin.y = node.position.y;
          bin.z = node.position.z;
          bin.yaw = node.rotation.y;
          bin.found = true;
        }
      });
      const bx = bin.x;
      const bz = bin.z;
      const by = bin.y;
      const sideX = Math.cos(bin.yaw);
      const sideZ = -Math.sin(bin.yaw);
      const alongX = Math.sin(bin.yaw);
      const alongZ = Math.cos(bin.yaw);
      cameraRig.inspect = {
        x: bx + alongX * 1.55 + sideX * 1.35,
        y: by + 1.05,
        z: bz + alongZ * 1.55 + sideZ * 1.35,
        lookX: bx + sideX * 0.16,
        lookY: by + 0.48,
        lookZ: bz + sideZ * 0.16,
      };
    } else if (mode === "passanten") {
      ride.x = 5;
      ride.z = 24;
      ride.headingDeg = 18;
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      world.traffic.update(0, 0.016, ride.x, ride.z);
      const raycaster = new THREE.Raycaster();
      const camPos = new THREE.Vector3();
      const lookPos = new THREE.Vector3();
      const faceDir = (yaw: number) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
      const viewClear = (px: number, py: number, pz: number, yaw: number) => {
        const face = faceDir(yaw);
        camPos.set(px + face.x * 4.05, py + 1.48, pz + face.z * 4.05);
        lookPos.set(px, py + 0.92, pz);
        const delta = lookPos.clone().sub(camPos);
        const dist = delta.length();
        raycaster.set(camPos, delta.normalize());
        raycaster.far = Math.max(0.2, dist - 0.18);
        return raycaster.intersectObjects(world.scene.children, true).length === 0;
      };
      const ranked = world.traffic
        .listPedestrians()
        .map((pose, index) => ({ pose, index, dist: Math.hypot(pose.x - ride.x, pose.z - ride.z) }))
        .filter((entry) => entry.dist < 22)
        .sort((a, b) => a.dist - b.dist);
      const ped =
        ranked.find((entry) => entry.index % 4 !== 0 && viewClear(entry.pose.x, entry.pose.y, entry.pose.z, entry.pose.yaw))
          ?.pose ??
        ranked.find((entry) => viewClear(entry.pose.x, entry.pose.y, entry.pose.z, entry.pose.yaw))?.pose ??
        world.traffic.nearestPedestrian(ride.x, ride.z, 2.4) ??
        world.traffic.nearestPedestrian(ride.x, ride.z);
      const px = ped?.x ?? 2.2;
      const pz = ped?.z ?? 18.5;
      const py = ped?.y ?? world.sample(px, pz);
      const face = faceDir(ped?.yaw ?? 0);
      cameraRig.inspect = {
        x: px + face.x * 2.15,
        y: py + 1.52,
        z: pz + face.z * 2.15,
        lookX: px,
        lookY: py + 1.42,
        lookZ: pz,
      };
    } else if (mode === "auto") {
      ride.x = 5;
      ride.z = 24;
      ride.headingDeg = 18;
      ride.mode = "ground";
      ride.flyBlend = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
      world.traffic.update(0, 0.016, ride.x, ride.z);
      const rankedCars = world.traffic
        .listCars()
        .map((item) => ({ item, dist: Math.hypot(item.x - ride.x, item.z - ride.z) }))
        .sort((a, b) => a.dist - b.dist);
      const car = rankedCars.find((entry) => entry.item.kind !== 3)?.item ?? rankedCars[0]?.item;
      const cx = car?.x ?? 12;
      const cz = car?.z ?? 8;
      const cy = car?.y ?? world.sample(cx, cz);
      const yaw = car?.yaw ?? 0;
      const forwardX = -Math.sin(yaw);
      const forwardZ = -Math.cos(yaw);
      const sideX = Math.cos(yaw);
      const sideZ = -Math.sin(yaw);
      cameraRig.inspect = {
        x: cx - forwardX * 5.6 + sideX * 2.8,
        y: cy + 1.42,
        z: cz - forwardZ * 5.6 + sideZ * 2.8,
        lookX: cx,
        lookY: cy + 0.58,
        lookZ: cz,
      };
    } else {
      cameraRig.lookLift = 0;
      ride = createRideState(world.sample(5, 24));
    }
    const geo = localToLonLat(ride.x, ride.z);
    ride.lon = geo.lon;
    ride.lat = geo.lat;
    ride.speedMps = mode === "flug" || mode === "fly" ? 12 : 0;
    cameraRig.snap();
  };

  (window as Window & { __bechenWorld?: typeof world }).__bechenWorld = world;

  if (qaMode) {
    world.renderer.setPixelRatio(1);
    world.renderer.setSize(container.clientWidth, Math.max(1, container.clientHeight));
    const qaNowMs = 4000;
    let painting = false;
    const paintQa = () => {
      if (painting) return;
      painting = true;
      renderScene(qaNowMs);
      document.body.dataset.qaFrame = String(Number(document.body.dataset.qaFrame ?? "0") + 1);
      painting = false;
    };
    const qaApi = {
      setMode(mode: string) {
        applyQaMode(mode);
        document.body.dataset.qaFrame = "0";
        window.requestAnimationFrame(paintQa);
      },
      handGripGap() {
        return Number(bike.root.userData.handGripGap ?? 1);
      },
      gliderVisible() {
        return Boolean(bike.root.userData.gliderVisible);
      },
      setFlight(on: boolean) {
        ride.mode = on ? "fly" : "ground";
        ride.flyBlend = on ? 1 : 0;
        ride.height = world.sample(ride.x, ride.z) + (on ? 18 : 1.05);
        bike.update(ride, 0, world.sample);
        return Boolean(bike.root.userData.gliderVisible);
      },
      landWithResidualWing() {
        ride.mode = "ground";
        ride.airborne = false;
        ride.flyBlend = 0.42;
        ride.height = world.sample(ride.x, ride.z) + 1.05;
        bike.update(ride, 0, world.sample);
        renderScene(qaNowMs);
        return {
          mode: ride.mode,
          flyBlend: ride.flyBlend,
          gliderVisible: Boolean(bike.root.userData.gliderVisible),
        };
      },
      propFeet() {
        const village = world.scene.getObjectByName("village");
        const landmarks = world.scene.getObjectByName("landmarks");
        const trees = (world.vegetation.group.userData.trees ?? []) as { x: number; y: number; z: number }[];
        const bins = ((village?.userData.litterBins ?? []) as { x: number; y: number; z: number }[]);
        const benches = [
          ...((village?.userData.benches ?? []) as { x: number; y: number; z: number }[]),
        ];
        const churchBenches = (landmarks?.userData.churchBenches ?? []) as { x: number; y: number; z: number }[];
        const signs = [
          ...((village?.userData.streetSigns ?? []) as { x: number; y: number; z: number }[]),
          ...((landmarks?.userData.townSigns ?? []) as { x: number; y: number; z: number }[]),
        ];
        const pedestrians = world.traffic.listPedestrians();
        const cars = world.traffic.listCars();
        const islandY = world.sample(19.68, -13.03);
        const gapToSurface = (item: { x: number; y: number; z: number }) =>
          Math.abs(item.y - world.sample(item.x, item.z));
        return {
          trees: trees.map((tree) => ({
            kind: "tree",
            gap: Math.abs(tree.y - world.terrainSample(tree.x, tree.z)),
          })),
          bins: bins.map((bin) => ({
            kind: "bin",
            gap: gapToSurface(bin),
          })),
          benches: [
            ...benches.map((bench) => ({
              kind: "bench",
              gap: gapToSurface(bench),
            })),
            ...churchBenches.map((bench) => ({
              kind: "church-bench",
              gap: Math.abs(bench.y - (world.terrainSample(bench.x, bench.z) + 0.05)),
            })),
          ],
          signs: signs.map((sign) => ({
            kind: "sign",
            gap: gapToSurface(sign),
          })),
          pedestrians: pedestrians.map((ped) => ({
            kind: "pedestrian",
            gap: Math.abs(ped.y - world.sample(ped.x, ped.z)),
          })),
          cars: cars.map((car) => ({
            kind: "car",
            gap: Math.abs(car.y - car.groundY - 0.01),
          })),
          islandGap: Math.abs(islandY - world.terrainSample(19.68, -13.03)),
        };
      },
      roundaboutLift() {
        const ring = world.scene.getObjectByName("roundabout-ring");
        const pos = ring instanceof THREE.Mesh ? ring.geometry.getAttribute("position") : null;
        if (!pos) return Number.POSITIVE_INFINITY;
        let maxGap = 0;
        for (let i = 0; i < pos.count; i += 8) {
          const x = pos.getX(i);
          const y = pos.getY(i);
          const z = pos.getZ(i);
          maxGap = Math.max(maxGap, y - world.terrainSample(x, z) - ASPHALT_MAIN_LIFT);
        }
        return maxGap;
      },
      drawCalls() {
        return world.renderer.info.render.calls;
      },
      measureRide(frames = 90) {
        const samples: number[] = [];
        let calls = 0;
        applyQaMode("esel");
        ride.speedMps = 8;
        for (let i = 0; i < 16; i++) {
          ride.z -= 0.18;
          ride.height = world.sample(ride.x, ride.z) + 1.05;
          renderScene(performance.now());
        }
        for (let i = 0; i < frames; i++) {
          const t0 = performance.now();
          ride.z -= 0.18;
          ride.height = world.sample(ride.x, ride.z) + 1.05;
          renderScene(performance.now());
          samples.push(performance.now() - t0);
          calls = world.renderer.info.render.calls;
        }
        samples.sort((a, b) => a - b);
        world.renderer.getContext().finish();
        const avg = samples.reduce((sum, value) => sum + value, 0) / samples.length;
        const groups: Record<string, number> = {};
        let meshes = 0;
        let casters = 0;
        world.scene.traverse((node) => {
          if (!(node instanceof THREE.Mesh) && !(node instanceof THREE.InstancedMesh)) return;
          meshes += 1;
          if (node.castShadow) casters += 1;
          let root: THREE.Object3D = node;
          while (root.parent && root.parent !== world.scene) root = root.parent;
          const mat = Array.isArray(node.material) ? "multi" : node.material.type;
          const key = `${root.name || root.type}:${mat}:${node.geometry.type}`;
          groups[key] = (groups[key] ?? 0) + 1;
        });
        return {
          calls,
          meshes,
          casters,
          groups,
          avgMs: avg,
          p95Ms: samples[Math.floor(samples.length * 0.95)] ?? avg,
          fps: avg > 0 ? 1000 / avg : 0,
        };
      },
    };
    (window as Window & { __bechenQA?: typeof qaApi; __bechenWorld?: typeof world }).__bechenQA = qaApi;
    (window as Window & { __bechenWorld?: typeof world }).__bechenWorld = world;
    applyQaMode("esel");
    document.body.dataset.qaFrame = "0";
    window.requestAnimationFrame(paintQa);
    return;
  }

  if (!perfMode) await startScreen.waitUntilStarted();
  if (perfMode) ride = rideAlongRoute(0, world.sample);

  const FIXED_DT = 1 / 60;
  let accumulator = 0;
  const perfFrames: { t: number; dt: number }[] = [];
  let perfElapsed = 0;
  let perfDone = false;
  let triangleSum = 0;
  let triangleFrames = 0;
  let maxCalls = 0;
  const holdSecond = perfHoldSecond(window.location.search);
  const loadMs = performance.now() - loadStarted;
  lastTime = performance.now();
  const frame = (now: number) => {
    const rawDt = Math.max(0, (now - lastTime) / 1000);
    lastTime = now;
    const frameDt = Math.min(rawDt, 0.05);
    accumulator += frameDt;
    if (perfMode) {
      if (!perfDone && holdSecond === null) {
        perfElapsed += rawDt;
        if (rawDt > 0) perfFrames.push({ t: perfElapsed, dt: rawDt });
      }
      const rideTime = holdSecond ?? (perfDone ? 30 : perfElapsed);
      ride = rideAlongRoute(rideTime, world.sample);
      accumulator = 0;
    }
    while (accumulator >= FIXED_DT) {
      const controls = input.sample();
      const groundHeight = groundNow();
      const slope = terrainSlope(world.terrainSample, ride.x, ride.z, ride.headingDeg);
      ride = advanceRide(ride, controls, FIXED_DT, { groundHeight, slope, ramps: undefined }, bikeBlocked, world.sample);
      if (!perfMode) ride = world.traffic.bumpPlayer(ride);
      accumulator -= FIXED_DT;
    }
    bike.root.visible = !cameraRig.inspect;
    bike.update(ride, now / 1000, world.sample);
    if (!perfMode) world.traffic.update(now / 1000, frameDt || FIXED_DT, ride.x, ride.z);
    if (Math.hypot(ride.x - lastCamX, ride.z - lastCamZ) > 18) {
      cameraRig.snap();
    }
    lastCamX = ride.x;
    lastCamZ = ride.z;
    cameraRig.update(world.camera, ride, frameDt || FIXED_DT, world.sample);
    world.sky.update(ride.x, ride.height, ride.z);
    world.vegetation.update(now / 1000, {
      x: world.camera.position.x,
      z: world.camera.position.z,
      phone: phoneProfile,
    });
    instanceCull?.update(
      world.camera.position.x,
      world.camera.position.z,
      ride.mode === "fly",
      world.camera.position.y - world.sample(ride.x, ride.z),
    );
    pulseCheckpoints(world.checkpoints, now / 1000);

    const next = nextOpenCheckpoint(collected, ride.lon, ride.lat);
    const arrowDeg = next ? headingToCheckpoint(ride.lon, ride.lat, next) : null;
    score = decayCombo(score, now);
    hud.update(ride, collected.size, score, arrowDeg);
    const nearRoad = nearestRoad(roadSamples, ride.x, ride.z);
    hud.setDistrict(districtName(ride.x, ride.z, nearRoad?.sample.name ?? ""));
    const donkeyDist = Math.hypot(ride.x - 19.68, ride.z + 13.03);
    const donkey = new THREE.Vector3(19.68, world.sample(19.68, -13.03) + 2.55, -13.03);
    donkey.project(world.camera);
    const labelVisible =
      donkey.z < 1 &&
      donkeyDist < 22 &&
      Math.abs(donkey.x) < 0.92 &&
      Math.abs(donkey.y) < 0.92;
    hud.setPlaceLabel(
      "Bechener Esel",
      (donkey.x * 0.5 + 0.5) * container.clientWidth,
      (-donkey.y * 0.5 + 0.5) * container.clientHeight - 18,
      labelVisible,
    );
    minimap.draw(ride);

    if (ride.turbo && !lastTurbo) audio.playBoost();
    if (ride.mode === "fly" && lastMode !== "fly") audio.playTakeoff();
    if (ride.airborne && !lastAirborne) audio.playJump();
    if (!ride.airborne && lastAirborne) {
      audio.playLand();
      const bonus = applyAirBonus(score, ride.airTime > 0 ? ride.airTime : 0.4, now);
      if (bonus.gained > 0) {
        score = bonus.state;
        saveScore(score);
        hud.setCollectFlash(`Airtime +${bonus.gained}`);
      }
    }
    lastTurbo = ride.turbo;
    lastMode = ride.mode;
    lastAirborne = ride.airborne;

    if (!collectArmed && Math.hypot(ride.x - 5, ride.z - 24) > 4) {
      collectArmed = true;
    }
    const gained = !blockSave && collectArmed ? collectNearby(collected, ride.lon, ride.lat, ride.height, groundNow()) : [];
    if (gained.length > 0) {
      saveCollected(collected);
      minimap.setCollected(collected);
      for (const id of gained) {
        markCheckpointCollected(world.checkpoints, id);
        const checkpoint = CHECKPOINTS.find((item) => item.id === id);
        const result = applyCollect(score, checkpoint?.points ?? 250, now);
        score = result.state;
        saveScore(score);
        hud.setCollectFlash(`+${result.gained} · ${checkpoint?.name ?? "Checkpoint"}!`);
        audio.playCollect();
      }
    }

    world.renderer.render(world.scene, world.camera);
    if (perfMode) {
      const info = world.renderer.info.render;
      if (holdSecond === null && !perfDone) {
        triangleSum += info.triangles;
        triangleFrames += 1;
        maxCalls = Math.max(maxCalls, info.calls);
      }
      (window as Window & { __bechenPerf?: { triangles: number; calls: number; profile: string } }).__bechenPerf = {
        triangles: holdSecond === null && triangleFrames > 0 ? Math.round(triangleSum / triangleFrames) : info.triangles,
        calls: holdSecond === null && triangleFrames > 0 ? maxCalls : info.calls,
        profile: activeProfileName(),
      };
      if (!perfDone && holdSecond === null && perfElapsed >= 30) {
        perfDone = true;
        const stats = frameStats(perfFrames);
        const canvas = world.renderer.domElement;
        showPerfPanel([
          `fps ${stats.avgFps.toFixed(1)}`,
          `fps langsamste 5% ${stats.slowFps.toFixed(1)}`,
          `Draw-Calls ${maxCalls}`,
          `Dreiecke ${triangleFrames > 0 ? Math.round(triangleSum / triangleFrames) : info.triangles}`,
          `Ladezeit ${Math.round(loadMs)} ms`,
          `Auflösung ${canvas.width}x${canvas.height} Pixelratio ${world.renderer.getPixelRatio().toFixed(2)}`,
          `Profil ${activeProfileName()}`,
        ]);
      }
    }
    orientationGate?.refresh();
    window.requestAnimationFrame(frame);
  };
  window.requestAnimationFrame(frame);
}

boot().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  hud.setStatus(`Start fehlgeschlagen: ${message}`);
});

