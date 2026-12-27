import "./style.css";
import * as Cesium from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";
import { createBicycle, bicycleEntities, updateBicycle } from "./cesium/bicycle";
import { ChaseCamera } from "./cesium/chaseCamera";
import {
  addCheckpointEntities,
  addPoiEntities,
  createViewer,
  enableDopImagery,
  loadBechenMesh,
  markCheckpointCollected,
  sampleGroundHeight,
  setPoiVisibility,
} from "./cesium/world";
import { collectNearby, CHECKPOINTS } from "./game/checkpoints";
import { START_HEADING_DEG, START_LAT, START_LON } from "./game/constants";
import { createHeightSmoother, smoothHeight } from "./game/heightSmooth";
import { InputController } from "./game/input";
import { createRideState, stepRide, type RideState } from "./game/physics";
import type { Poi } from "./game/pois";
import { loadCollected, resetCollected, saveCollected } from "./game/storage";
import { createHud } from "./ui/hud";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("App-Wurzel fehlt.");
}

app.innerHTML = `<div id="cesiumContainer" data-testid="cesium"></div><div id="hudRoot"></div>`;

const hud = createHud(document.querySelector("#hudRoot") as HTMLElement);
const input = new InputController();
const smoother = createHeightSmoother();
const camera = new ChaseCamera();

let ride: RideState = createRideState(226.7);
let collected = loadCollected();
let poisVisible = true;
let lastTime = performance.now();
let groundHeight = 226.7;

async function boot(): Promise<void> {
  const viewer = createViewer(document.querySelector("#cesiumContainer") as HTMLElement);
  void enableDopImagery(viewer);
  const bike = createBicycle(viewer);
  const poiEntities = addPoiEntities(viewer);
  const checkpointEntities = addCheckpointEntities(viewer);
  for (const id of collected) {
    markCheckpointCollected(checkpointEntities, id);
  }

  hud.bind({
    onTogglePois: () => {
      poisVisible = !poisVisible;
      setPoiVisibility(poiEntities, poisVisible);
    },
    onTeleport: (poi: Poi) => {
      ride.lon = poi.lon;
      ride.lat = poi.lat;
      ride.speedMps = 0;
    },
    onResetCheckpoints: () => {
      collected = new Set();
      resetCollected();
      for (const entity of checkpointEntities) {
        entity.show = true;
      }
      hud.setCollectFlash("Checkpoints zurückgesetzt.");
    },
    onTurbo: (active) => {
      input.touchTurbo = active;
    },
    onFly: () => {
      input.touchFly = true;
      window.setTimeout(() => {
        input.touchFly = false;
      }, 80);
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

  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(START_LON, START_LAT, 260),
    orientation: {
      heading: Cesium.Math.toRadians(START_HEADING_DEG),
      pitch: Cesium.Math.toRadians(-18),
      roll: 0,
    },
  });

  const exclude = bicycleEntities(bike);
  let meshReady = false;
  hud.setStatus("3D-Mesh wird geladen … Steuerung ist schon aktiv.");
  void loadBechenMesh(viewer).then((mesh) => {
    meshReady = mesh.meshReady;
    hud.setStatus(
      mesh.meshReady
        ? "3D-Mesh von Bechen geladen. Gute Fahrt!"
        : mesh.meshError ?? "Mesh nicht verfügbar.",
    );
  });

  viewer.clock.onTick.addEventListener(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const controls = input.sample();
    ride = stepRide(ride, controls, dt, groundHeight);
    updateBicycle(bike, ride);
    camera.update(viewer, ride, dt);
    hud.update(ride, collected.size, poisVisible);

    const gained = collectNearby(collected, ride.lon, ride.lat, ride.height, groundHeight);
    if (gained.length > 0) {
      saveCollected(collected);
      for (const id of gained) {
        markCheckpointCollected(checkpointEntities, id);
        const checkpoint = CHECKPOINTS.find((item) => item.id === id);
        hud.setCollectFlash(`${checkpoint?.name ?? "Checkpoint"} eingesammelt!`);
      }
    }
  });

  const tickHeight = async () => {
    const sample = meshReady
      ? await sampleGroundHeight(viewer, ride.lon, ride.lat, exclude)
      : undefined;
    const smoothed = smoothHeight(smoother, sample, 0.2, 6);
    if (smoothed !== null) {
      groundHeight = smoothed;
    }
    window.setTimeout(() => {
      void tickHeight();
    }, 180);
  };
  void tickHeight();
}

boot().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  hud.setStatus(`Start fehlgeschlagen: ${message}`);
});
