import "./style.css";
import { createBike } from "./bike/model";
import { ChaseCamera } from "./camera/chase";
import { GameAudio } from "./game/audio";
import { CHECKPOINTS, collectNearby, headingToCheckpoint, nextOpenCheckpoint } from "./game/checkpoints";
import { lonLatToLocal } from "./game/coords";
import { InputController } from "./game/input";
import { createRideState, stepRide, type RideState } from "./game/physics";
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
import { loadWorldData } from "./game/worldData";
import { createHud } from "./ui/hud";
import { Minimap } from "./ui/minimap";
import { markCheckpointCollected, pulseCheckpoints, resetCheckpointMarkers } from "./world/props";
import { buildWorld } from "./world/scene";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("App-Wurzel fehlt.");
}

app.innerHTML = `<div id="scene" data-testid="scene"></div><div id="hudRoot"></div>`;

const hud = createHud(document.querySelector("#hudRoot") as HTMLElement);
const input = new InputController();
const cameraRig = new ChaseCamera();
const audio = new GameAudio();
audio.setMuted(loadMuted());

let ride: RideState = createRideState();
let collected = loadCollected();
let score = loadScore();
let lastTime = performance.now();
let lastTurbo = false;
let lastMode = ride.mode;
let lastAirborne = false;
let collectArmed = false;

async function boot(): Promise<void> {
  hud.setStatus("Echte Bechen-Daten werden geladen …");
  const data = await loadWorldData();
  const container = document.querySelector("#scene") as HTMLElement;
  hud.setStatus("3D-Welt wird aufgebaut …");
  const world = buildWorld(container, data);
  const bike = createBike();
  world.scene.add(bike.root);
  for (const id of collected) {
    markCheckpointCollected(world.checkpoints, id);
  }
  const minimap = new Minimap(hud.minimapCanvas, data.roads);
  minimap.setCollected(collected);

  const groundNow = () => world.sample(ride.x, ride.z);
  ride = createRideState(groundNow());

  hud.bind({
    onTeleport: (poi: Poi) => {
      const local = lonLatToLocal(poi.lon, poi.lat);
      ride.x = local.x;
      ride.z = local.z;
      ride.lon = poi.lon;
      ride.lat = poi.lat;
      ride.speedMps = 0;
      ride.height = world.sample(ride.x, ride.z) + 1.05;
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
  document.body.dataset.bikeReady = "1";
  document.body.dataset.checkpointsReady = "1";
  hud.setStatus("Gute Fahrt durch Bechen!");

  const frame = (now: number) => {
    let remaining = Math.min(0.25, (now - lastTime) / 1000);
    lastTime = now;
    const controls = input.sample();
    const groundHeight = groundNow();
    while (remaining > 0) {
      const step = Math.min(0.05, remaining);
      ride = stepRide(ride, controls, step, { groundHeight, ramps: undefined });
      remaining -= step;
      controls.toggleFly = false;
      controls.reset = false;
    }

    bike.update(ride, now / 1000);
    cameraRig.update(world.camera, ride, 0.016);
    world.sky.update(ride.x, ride.z);
    pulseCheckpoints(world.checkpoints, now / 1000);

    const next = nextOpenCheckpoint(collected, ride.lon, ride.lat);
    const arrowDeg = next ? headingToCheckpoint(ride.lon, ride.lat, next) : null;
    score = decayCombo(score, now);
    hud.update(ride, collected.size, score, arrowDeg);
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
    const gained = collectArmed ? collectNearby(collected, ride.lon, ride.lat, ride.height, groundHeight) : [];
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
    window.requestAnimationFrame(frame);
  };
  window.requestAnimationFrame(frame);
}

boot().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  hud.setStatus(`Start fehlgeschlagen: ${message}`);
});
