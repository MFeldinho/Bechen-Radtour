import { requestLandscapePlay } from "./orientation";

export interface StartScreen {
  setReady: (ready: boolean) => void;
  hideImmediate: () => void;
  waitUntilStarted: () => Promise<void>;
  visible: () => boolean;
}

export function createStartScreen(root: HTMLElement, onStart?: () => void): StartScreen {
  const overlay = document.createElement("div");
  overlay.className = "start-screen";
  overlay.dataset.testid = "start-screen";
  overlay.innerHTML = `
    <img class="start-cover-blur" src="./gta-bechen-cover.webp" alt="" aria-hidden="true" />
    <img class="start-cover" src="./gta-bechen-cover.webp" alt="GTA Bechen" />
    <div class="start-vignette"></div>
    <div class="start-actions">
      <button type="button" class="start-go" data-testid="start-go" disabled>Lädt Bechen …</button>
      <p class="start-hint start-hint-desktop">W/S fahren · A/D lenken · Shift Turbo · Leertaste springt · F fliegt</p>
      <p class="start-hint start-hint-touch">Tippe Losfahren · Joystick fahren · Turbo · Sprung / Fliegen</p>
    </div>
  `;
  root.appendChild(overlay);

  const button = overlay.querySelector("[data-testid=start-go]") as HTMLButtonElement;
  let started = false;
  let ready = false;
  let resolveStart: (() => void) | null = null;
  const startedPromise = new Promise<void>((resolve) => {
    resolveStart = resolve;
  });

  const begin = () => {
    if (!ready || started) return;
    started = true;
    onStart?.();
    void requestLandscapePlay();
    overlay.classList.add("is-leaving");
    overlay.hidden = true;
    overlay.classList.add("is-gone");
    resolveStart?.();
  };

  const onPointerStart = (event: Event) => {
    event.preventDefault();
    begin();
  };
  button.addEventListener("pointerdown", onPointerStart);
  button.addEventListener("click", begin);
  const onKey = (event: KeyboardEvent) => {
    if (!ready || started) return;
    if (event.key === "Enter" || event.code === "Space" || event.key === " ") {
      event.preventDefault();
      event.stopPropagation();
      begin();
    }
  };
  window.addEventListener("keydown", onKey, { capture: true });

  return {
    setReady(next: boolean) {
      ready = next;
      button.disabled = !next;
      button.textContent = next ? "Losfahren" : "Lädt Bechen …";
    },
    hideImmediate() {
      started = true;
      overlay.hidden = true;
      overlay.classList.add("is-gone");
      resolveStart?.();
    },
    waitUntilStarted() {
      return startedPromise;
    },
    visible() {
      return !overlay.hidden && !overlay.classList.contains("is-gone");
    },
  };
}
