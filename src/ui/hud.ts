import { CHECKPOINTS } from "../game/checkpoints";
import { mapStick, stickKnobOffset } from "../game/stick";
import { POIS, type Poi } from "../game/pois";
import { relativeToNhn } from "../game/coords";
import type { RideState } from "../game/physics";
import { speedKmh } from "../game/physics";
import type { ScoreState } from "../game/score";

export interface HudHandles {
  setStatus: (text: string) => void;
  setCollectFlash: (text: string) => void;
  setDistrict: (name: string) => void;
  setPlaceLabel: (text: string, x: number, y: number, visible: boolean) => void;
  update: (state: RideState, collected: number, score: ScoreState, arrowDeg: number | null) => void;
  bind: (handlers: HudHandlers) => void;
  minimapCanvas: HTMLCanvasElement;
}

export interface HudHandlers {
  onTeleport: (poi: Poi) => void;
  onResetCheckpoints: () => void;
  onToggleMute: () => void;
  onTurbo: (active: boolean) => void;
  onFly: () => void;
  onHop: () => void;
  onClimb: (value: number) => void;
  onResetRide: () => void;
  onStick: (steer: number, throttle: number) => void;
}

export function createHud(root: HTMLElement): HudHandles {
  root.innerHTML = `
    <div class="hud" data-testid="hud">
      <header class="topbar">
        <div>
          <h1>GTA: Bechen</h1>
          <p class="subtitle">51515 Kürten · 4 km um den Bechener Esel</p>
        </div>
        <div class="stats">
          <div data-testid="speed">0 km/h</div>
          <div data-testid="altitude">Höhe 0 m</div>
          <div data-testid="mode">Boden</div>
          <div data-testid="checkpoints">0 / ${CHECKPOINTS.length}</div>
          <div data-testid="score">0 Pkt</div>
          <div data-testid="combo">Kombo x1</div>
        </div>
      </header>
      <div class="compass" data-testid="compass">N</div>
      <div class="arrow-hud" data-testid="dir-arrow" aria-hidden="true">▲</div>
      <div class="wanted" data-testid="wanted" aria-hidden="true">☆☆☆☆☆☆</div>
      <div class="turbo-wrap">
        <span>Ausdauer</span>
        <div class="turbo-bar" data-testid="turbo-bar"><div class="turbo-fill"></div></div>
      </div>
      <canvas class="minimap" data-testid="minimap" width="256" height="256"></canvas>
      <div class="district" data-testid="district"></div>
      <div class="place-label" data-testid="place-label"></div>
      <button type="button" class="menu-toggle" data-testid="menu-toggle" aria-expanded="false">Menü</button>
      <aside class="panel" data-testid="menu-panel">
        <button type="button" data-testid="checkpoint-reset">Checkpoints zurücksetzen</button>
        <button type="button" data-testid="btn-reset">Start / Reset</button>
        <button type="button" data-testid="mute-toggle">Ton aus</button>
        <label>
          Schnellziel
          <select data-testid="poi-select">
            <option value="">Ort wählen …</option>
            ${POIS.map((poi) => `<option value="${poi.id}">${poi.name}</option>`).join("")}
          </select>
        </label>
        <p class="status" data-testid="status">Welt wird geladen …</p>
        <p class="flash" data-testid="flash"></p>
        <details>
          <summary>Steuerung</summary>
          <p>W/S fahren, A/D lenken (auch im Stand), Shift Turbo, Leertaste Bunny-Hop, F fliegen, E/Q steigen/sinken, R Start.</p>
        </details>
      </aside>
      <div class="touch" data-testid="touch-controls">
        <div class="stick" data-testid="joystick"><div class="knob"></div></div>
        <div class="touch-buttons">
          <button type="button" data-testid="btn-turbo">Turbo</button>
          <button type="button" data-testid="btn-hop">Sprung</button>
          <button type="button" data-testid="btn-fly">Fliegen</button>
          <button type="button" data-testid="btn-up" class="fly-only">Hoch</button>
          <button type="button" data-testid="btn-down" class="fly-only">Runter</button>
        </div>
      </div>
      <footer class="credits">Geobasis NRW LoD2/DGM1 · OSM · Poly Haven · Three.js</footer>
    </div>
  `;

  const speedEl = root.querySelector("[data-testid=speed]") as HTMLElement;
  const altEl = root.querySelector("[data-testid=altitude]") as HTMLElement;
  const modeEl = root.querySelector("[data-testid=mode]") as HTMLElement;
  const cpEl = root.querySelector("[data-testid=checkpoints]") as HTMLElement;
  const scoreEl = root.querySelector("[data-testid=score]") as HTMLElement;
  const comboEl = root.querySelector("[data-testid=combo]") as HTMLElement;
  const compassEl = root.querySelector("[data-testid=compass]") as HTMLElement;
  const arrowEl = root.querySelector("[data-testid=dir-arrow]") as HTMLElement;
  const turboFill = root.querySelector(".turbo-fill") as HTMLElement;
  const statusEl = root.querySelector("[data-testid=status]") as HTMLElement;
  const flashEl = root.querySelector("[data-testid=flash]") as HTMLElement;
  const muteToggle = root.querySelector("[data-testid=mute-toggle]") as HTMLButtonElement;
  const flyOnly = [...root.querySelectorAll(".fly-only")] as HTMLElement[];
  const menuToggle = root.querySelector("[data-testid=menu-toggle]") as HTMLButtonElement;
  const panel = root.querySelector("[data-testid=menu-panel]") as HTMLElement;
  const minimapCanvas = root.querySelector("[data-testid=minimap]") as HTMLCanvasElement;
  const districtEl = root.querySelector("[data-testid=district]") as HTMLElement;
  const placeEl = root.querySelector("[data-testid=place-label]") as HTMLElement;
  let districtName = "";
  let districtUntil = 0;
  const mobileQuery = window.matchMedia("(max-width: 767px)");
  const syncMenu = () => {
    menuToggle.hidden = false;
    panel.classList.remove("open");
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.textContent = "Menü";
  };
  menuToggle.addEventListener("click", () => {
    const open = panel.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded", open ? "true" : "false");
    menuToggle.textContent = open ? "Schließen" : "Menü";
    menuToggle.blur();
  });
  mobileQuery.addEventListener("change", syncMenu);
  syncMenu();

  for (const button of root.querySelectorAll("button")) {
    button.addEventListener("click", () => button.blur());
  }

  return {
    minimapCanvas,
    setStatus(text: string) {
      statusEl.textContent = text;
    },
    setCollectFlash(text: string) {
      flashEl.textContent = text;
    },
    setDistrict(name: string) {
      if (!name || name === districtName) return;
      districtName = name;
      if (name === "Bechener Esel") {
        districtEl.classList.remove("show");
        districtEl.style.opacity = "";
        return;
      }
      districtEl.textContent = name;
      districtEl.classList.add("show");
      districtEl.style.opacity = "1";
      districtUntil = performance.now() + 5200;
    },
    setPlaceLabel(text: string, x: number, y: number, visible: boolean) {
      placeEl.textContent = text;
      placeEl.style.left = `${x}px`;
      placeEl.style.top = `${y}px`;
      placeEl.style.opacity = visible ? "1" : "0";
    },
    update(state, collected, score, arrowDeg) {
      speedEl.textContent = `${speedKmh(state).toFixed(0)} km/h`;
      altEl.textContent = `Höhe ${relativeToNhn(state.height).toFixed(0)} m`;
      modeEl.textContent = state.mode === "fly" ? "Flug" : state.airborne ? "Sprung" : "Boden";
      cpEl.textContent = `${collected} / ${CHECKPOINTS.length}`;
      scoreEl.textContent = `${score.points} Pkt`;
      comboEl.textContent = `Kombo x${Math.max(1, score.combo)}`;
      compassEl.textContent = headingLabel(state.headingDeg);
      turboFill.style.width = `${Math.round(state.turboCharge * 100)}%`;
      muteToggle.textContent = muteToggle.dataset.muted === "1" ? "Ton an" : "Ton aus";
      if (districtUntil && performance.now() > districtUntil) {
        districtEl.classList.remove("show");
        districtEl.style.opacity = "";
      }
      if (arrowDeg === null) {
        arrowEl.style.opacity = "0.25";
      } else {
        arrowEl.style.opacity = "1";
        arrowEl.style.transform = `rotate(${arrowDeg - state.headingDeg}deg)`;
      }
      for (const el of flyOnly) {
        el.style.display = state.mode === "fly" ? "inline-flex" : "none";
      }
    },
    bind(handlers) {
      (root.querySelector("[data-testid=checkpoint-reset]") as HTMLButtonElement).addEventListener(
        "click",
        handlers.onResetCheckpoints,
      );
      muteToggle.addEventListener("click", () => {
        handlers.onToggleMute();
        muteToggle.dataset.muted = muteToggle.dataset.muted === "1" ? "0" : "1";
        muteToggle.textContent = muteToggle.dataset.muted === "1" ? "Ton an" : "Ton aus";
      });
      (root.querySelector("[data-testid=poi-select]") as HTMLSelectElement).addEventListener("change", (event) => {
        const id = (event.target as HTMLSelectElement).value;
        const poi = POIS.find((item) => item.id === id);
        if (poi) handlers.onTeleport(poi);
      });
      bindHold(root.querySelector("[data-testid=btn-turbo]") as HTMLButtonElement, handlers.onTurbo);
      const fly = root.querySelector("[data-testid=btn-fly]") as HTMLButtonElement;
      fly.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        handlers.onFly();
      });
      fly.addEventListener("click", (event) => {
        if (event.detail === 0) handlers.onFly();
      });
      const hop = root.querySelector("[data-testid=btn-hop]") as HTMLButtonElement;
      hop.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        handlers.onHop();
      });
      hop.addEventListener("click", (event) => {
        if (event.detail === 0) handlers.onHop();
      });
      bindClimb(root.querySelector("[data-testid=btn-up]") as HTMLButtonElement, 1, handlers.onClimb);
      bindClimb(root.querySelector("[data-testid=btn-down]") as HTMLButtonElement, -1, handlers.onClimb);
      (root.querySelector("[data-testid=btn-reset]") as HTMLButtonElement).addEventListener("click", handlers.onResetRide);
      bindStick(root.querySelector("[data-testid=joystick]") as HTMLElement, handlers.onStick);
    },
  };
}

function headingLabel(heading: number): string {
  const dirs = ["N", "NO", "O", "SO", "S", "SW", "W", "NW"];
  return dirs[Math.round(heading / 45) % 8];
}

function bindHold(button: HTMLButtonElement, onTurbo: (active: boolean) => void): void {
  const start = (event: Event) => {
    event.preventDefault();
    onTurbo(true);
  };
  const end = () => onTurbo(false);
  button.addEventListener("pointerdown", start);
  button.addEventListener("pointerup", end);
  button.addEventListener("pointerleave", end);
}

function bindClimb(button: HTMLButtonElement, value: number, onClimb: (value: number) => void): void {
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    onClimb(value);
  });
  button.addEventListener("pointerup", () => onClimb(0));
  button.addEventListener("pointerleave", () => onClimb(0));
}

function bindStick(stick: HTMLElement, onStick: (steer: number, throttle: number) => void): void {
  const knob = stick.querySelector(".knob") as HTMLElement;
  const update = (event: PointerEvent) => {
    const rect = stick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = (event.clientX - cx) / (rect.width / 2);
    const dy = (event.clientY - cy) / (rect.height / 2);
    const travel = Math.max(0, rect.width / 2 - knob.offsetWidth / 2);
    const offset = stickKnobOffset(dx, dy, travel);
    knob.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
    const mapped = mapStick(dx, dy);
    onStick(mapped.steer, mapped.throttle);
  };
  const end = () => {
    knob.style.transform = "translate(0, 0)";
    onStick(0, 0);
  };
  stick.addEventListener("pointerdown", (event) => {
    stick.setPointerCapture(event.pointerId);
    update(event);
  });
  stick.addEventListener("pointermove", (event) => {
    if (stick.hasPointerCapture(event.pointerId)) update(event);
  });
  stick.addEventListener("pointerup", end);
  stick.addEventListener("pointercancel", end);
  stick.addEventListener("lostpointercapture", end);
}
