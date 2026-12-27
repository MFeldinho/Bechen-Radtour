import { CHECKPOINTS } from "../game/checkpoints";
import { POIS, type Poi } from "../game/pois";
import type { RideState } from "../game/physics";
import { speedKmh } from "../game/physics";

export interface HudHandles {
  setStatus: (text: string) => void;
  setCollectFlash: (text: string) => void;
  update: (state: RideState, collected: number, poisVisible: boolean) => void;
  bind: (handlers: HudHandlers) => void;
}

export interface HudHandlers {
  onTogglePois: () => void;
  onTeleport: (poi: Poi) => void;
  onResetCheckpoints: () => void;
  onTurbo: (active: boolean) => void;
  onFly: () => void;
  onClimb: (value: number) => void;
  onResetRide: () => void;
  onStick: (steer: number, throttle: number) => void;
}

export function createHud(root: HTMLElement): HudHandles {
  root.innerHTML = `
    <div class="hud" data-testid="hud">
      <header class="topbar">
        <div>
          <h1>Bechen Radtour</h1>
          <p class="subtitle">51515 Kürten · Bergisches Land</p>
        </div>
        <div class="stats">
          <div data-testid="speed">0 km/h</div>
          <div data-testid="altitude">Höhe 0 m</div>
          <div data-testid="mode">Boden</div>
          <div data-testid="checkpoints">0 / ${CHECKPOINTS.length}</div>
        </div>
      </header>
      <div class="compass" data-testid="compass">N</div>
      <button type="button" class="menu-toggle" data-testid="menu-toggle" aria-expanded="false">Menü</button>
      <aside class="panel" data-testid="menu-panel">
        <button type="button" data-testid="poi-toggle">Orte ausblenden</button>
        <button type="button" data-testid="checkpoint-reset">Checkpoints zurücksetzen</button>
        <label>
          Schnellziel
          <select data-testid="poi-select">
            <option value="">Ort wählen …</option>
            ${POIS.map((poi) => `<option value="${poi.id}">${poi.name}</option>`).join("")}
          </select>
        </label>
        <p class="status" data-testid="status">Lade 3D-Mesh von Geobasis NRW …</p>
        <p class="flash" data-testid="flash"></p>
        <details>
          <summary>Steuerung</summary>
          <p>W/S fahren, A/D lenken, Shift Turbo, Leertaste/F fliegen, E/Q steigen/sinken, R Start.</p>
        </details>
      </aside>
      <div class="touch" data-testid="touch-controls">
        <div class="stick" data-testid="joystick"><div class="knob"></div></div>
        <div class="touch-buttons">
          <button type="button" data-testid="btn-turbo">Turbo</button>
          <button type="button" data-testid="btn-fly">Fliegen</button>
          <button type="button" data-testid="btn-up" class="fly-only">Hoch</button>
          <button type="button" data-testid="btn-down" class="fly-only">Runter</button>
          <button type="button" data-testid="btn-reset">Start</button>
        </div>
      </div>
      <footer class="credits">Geobasis NRW DOP & 3D-Mesh · OSM · dl-de/zero-2-0</footer>
    </div>
  `;

  const speedEl = root.querySelector("[data-testid=speed]") as HTMLElement;
  const altEl = root.querySelector("[data-testid=altitude]") as HTMLElement;
  const modeEl = root.querySelector("[data-testid=mode]") as HTMLElement;
  const cpEl = root.querySelector("[data-testid=checkpoints]") as HTMLElement;
  const compassEl = root.querySelector("[data-testid=compass]") as HTMLElement;
  const statusEl = root.querySelector("[data-testid=status]") as HTMLElement;
  const flashEl = root.querySelector("[data-testid=flash]") as HTMLElement;
  const poiToggle = root.querySelector("[data-testid=poi-toggle]") as HTMLButtonElement;
  const flyOnly = [...root.querySelectorAll(".fly-only")] as HTMLElement[];
  const menuToggle = root.querySelector("[data-testid=menu-toggle]") as HTMLButtonElement;
  const panel = root.querySelector("[data-testid=menu-panel]") as HTMLElement;
  const mobileQuery = window.matchMedia("(max-width: 767px)");
  const syncMenu = () => {
    const mobile = mobileQuery.matches;
    menuToggle.hidden = !mobile;
    if (!mobile) {
      panel.classList.add("open");
      menuToggle.setAttribute("aria-expanded", "true");
    } else if (!panel.classList.contains("open")) {
      menuToggle.setAttribute("aria-expanded", "false");
    }
  };
  menuToggle.addEventListener("click", () => {
    const open = panel.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded", open ? "true" : "false");
    menuToggle.textContent = open ? "Schließen" : "Menü";
  });
  mobileQuery.addEventListener("change", syncMenu);
  syncMenu();

  return {
    setStatus(text: string) {
      statusEl.textContent = text;
    },
    setCollectFlash(text: string) {
      flashEl.textContent = text;
    },
    update(state, collected, poisVisible) {
      speedEl.textContent = `${speedKmh(state).toFixed(0)} km/h`;
      altEl.textContent = `Höhe ${state.height.toFixed(0)} m`;
      modeEl.textContent = state.mode === "fly" ? "Flug" : "Boden";
      cpEl.textContent = `${collected} / ${CHECKPOINTS.length}`;
      compassEl.textContent = headingLabel(state.headingDeg);
      poiToggle.textContent = poisVisible ? "Orte ausblenden" : "Orte einblenden";
      for (const el of flyOnly) {
        el.style.display = state.mode === "fly" ? "inline-flex" : "none";
      }
    },
    bind(handlers) {
      poiToggle.addEventListener("click", handlers.onTogglePois);
      (root.querySelector("[data-testid=checkpoint-reset]") as HTMLButtonElement).addEventListener(
        "click",
        handlers.onResetCheckpoints,
      );
      (root.querySelector("[data-testid=poi-select]") as HTMLSelectElement).addEventListener("change", (event) => {
        const id = (event.target as HTMLSelectElement).value;
        const poi = POIS.find((item) => item.id === id);
        if (poi) handlers.onTeleport(poi);
      });
      bindHold(root.querySelector("[data-testid=btn-turbo]") as HTMLButtonElement, handlers.onTurbo);
      (root.querySelector("[data-testid=btn-fly]") as HTMLButtonElement).addEventListener("click", handlers.onFly);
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
    let dx = (event.clientX - cx) / (rect.width / 2);
    let dy = (event.clientY - cy) / (rect.height / 2);
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    knob.style.transform = `translate(${dx * 28}px, ${dy * 28}px)`;
    onStick(dx, -dy);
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
}
