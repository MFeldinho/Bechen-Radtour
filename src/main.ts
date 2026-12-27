import "./style.css";
import "@arcgis/core/assets/esri/themes/light/main.css";
import { configureArcGisAssets } from "./arcgis/assets";
import { createBicycle, updateBicycle } from "./arcgis/bicycle";
import { ChaseCamera } from "./arcgis/chaseCamera";
import {
  createMarkers,
  markCheckpointCollected,
  resetCheckpointMarkers,
  updateCheckpointHeights,
  updateDirectionArrow,
} from "./arcgis/markers";
import { createWorld, loadBechenMesh, loadOptionalDop, sampleGroundHeight } from "./arcgis/world";
import { GameAudio } from "./game/audio";
import { CHECKPOINTS, collectNearby, headingToCheckpoint, nextOpenCheckpoint } from "./game/checkpoints";
import { FALLBACK_GROUND_M } from "./game/constants";
import { createHeightSmoother, smoothHeight } from "./game/heightSmooth";
import { InputController } from "./game/input";
import { createRideState, stepRide, type RideState } from "./game/physics";
import { type Poi } from "./game/pois";
import { applyCollect, createScoreState, decayCombo } from "./game/score";
import { loadCollected, loadMuted, resetCollected, saveCollected, saveMuted } from "./game/storage";
import { lonLatToUtm32 } from "./geo/utm32";
import { createHud } from "./ui/hud";

configureArcGisAssets();

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("App-Wurzel fehlt.");
}

app.innerHTML = `<div id="viewDiv" data-testid="scene"></div><div id="hudRoot"></div>`;

const hud = createHud(document.querySelector("#hudRoot") as HTMLElement);
const input = new InputController();
const smoother = createHeightSmoother();
const camera = new ChaseCamera();
const audio = new GameAudio();
audio.setMuted(loadMuted());

let ride: RideState = createRideState(FALLBACK_GROUND_M);
let collected = loadCollected();
let score = createScoreState();
let lastTime = performance.now();
let groundHeight = FALLBACK_GROUND_M;
let lastTurbo = false;
let lastMode = ride.mode;

async function boot(): Promise<void> {
  const world = createWorld(document.querySelector("#viewDiv") as HTMLDivElement);
  const bike = createBicycle(world.graphicsLayer);
  const markers = createMarkers(world.graphicsLayer, groundHeight);
  for (const id of collected) {
    markCheckpointCollected(markers, id);
  }

  hud.bind({
    onTeleport: (poi: Poi) => {
      const utm = lonLatToUtm32(poi.lon, poi.lat);
      ride.lon = poi.lon;
      ride.lat = poi.lat;
      ride.easting = utm.easting;
      ride.northing = utm.northing;
      ride.speedMps = 0;
    },
    onResetCheckpoints: () => {
      collected = new Set();
      resetCollected();
      resetCheckpointMarkers(markers);
      score = createScoreState();
      collectUnlockAt = performance.now() + 5000;
      collectArmed = false;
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

  window.addEventListener("pointerdown", () => audio.unlock(), { once: true });

  await world.view.when();
  document.body.dataset.bikeReady = "1";
  document.body.dataset.checkpointsReady = "1";
  camera.update(world.view, ride, 0.016);

  hud.setMeshStatus("NRW-3D-Mesh: wird geladen …");
  hud.setStatus("Fahrrad, Checkpoints und Steuerung sind aktiv.");
  void loadOptionalDop(world.map);

  let meshReady = false;
  let collectUnlockAt = performance.now() + 3500;
  let collectArmed = false;
  void loadBechenMesh(world).then((mesh) => {
    meshReady = mesh.meshReady;
    hud.setMeshStatus(mesh.meshReady ? "NRW-3D-Mesh: geladen" : "NRW-3D-Mesh: offline / Fallback");
    hud.setStatus(mesh.meshReady ? "3D-Mesh von Bechen geladen. Gute Fahrt!" : mesh.meshError ?? "Mesh nicht verfügbar.");
  });

  const frame = () => {
    const now = performance.now();
    let remaining = Math.min(0.25, (now - lastTime) / 1000);
    lastTime = now;
    const controls = input.sample();
    while (remaining > 0) {
      const step = Math.min(0.05, remaining);
      ride = stepRide(ride, controls, step, groundHeight);
      remaining -= step;
      controls.toggleFly = false;
      controls.reset = false;
    }
    updateBicycle(bike, ride);
    camera.update(world.view, ride, 0.016);

    const next = nextOpenCheckpoint(collected, ride.lon, ride.lat);
    const arrowDeg = next ? headingToCheckpoint(ride.lon, ride.lat, next) : null;
    updateDirectionArrow(markers, ride.easting, ride.northing, ride.height, ride.headingDeg, next);
    score = decayCombo(score, now);
    hud.update(ride, collected.size, score, arrowDeg);

    if (ride.turbo && !lastTurbo) {
      audio.playBoost();
    }
    if (ride.mode === "fly" && lastMode !== "fly") {
      audio.playTakeoff();
    }
    lastTurbo = ride.turbo;
    lastMode = ride.mode;

    if (!collectArmed) {
      const start = lonLatToUtm32(7.209935, 51.040517);
      const moved = Math.hypot(ride.easting - start.easting, ride.northing - start.northing);
      if (moved > 4) {
        collectArmed = true;
      }
    }
    const gained =
      collectArmed && now >= collectUnlockAt
        ? collectNearby(collected, ride.lon, ride.lat, ride.height, groundHeight)
        : [];
    if (gained.length > 0) {
      saveCollected(collected);
      for (const id of gained) {
        markCheckpointCollected(markers, id);
        const checkpoint = CHECKPOINTS.find((item) => item.id === id);
        const result = applyCollect(score, checkpoint?.points ?? 250, now);
        score = result.state;
        hud.setCollectFlash(`+${result.gained} · ${checkpoint?.name ?? "Checkpoint"}!`);
        audio.playCollect();
      }
    }

    window.requestAnimationFrame(frame);
  };
  window.requestAnimationFrame(frame);

  const tickHeight = async () => {
    const sample = await sampleGroundHeight(world, ride.easting, ride.northing, meshReady);
    const smoothed = smoothHeight(smoother, sample ?? (meshReady ? undefined : FALLBACK_GROUND_M), 0.2, 6);
    if (smoothed !== null) {
      groundHeight = smoothed;
      updateCheckpointHeights(markers, groundHeight);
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

