export interface OrientationGate {
  allowPortrait: () => boolean;
  refresh: () => void;
}

function isTouchDevice(): boolean {
  return window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
}

function isPortrait(): boolean {
  return window.innerHeight > window.innerWidth;
}

export function createOrientationGate(root: HTMLElement): OrientationGate {
  const overlay = document.createElement("div");
  overlay.className = "rotate-gate";
  overlay.dataset.testid = "rotate-gate";
  overlay.innerHTML = `
    <div class="rotate-card">
      <div class="rotate-phone" aria-hidden="true">
        <svg viewBox="0 0 96 96" width="96" height="96" role="img" aria-label="Handy drehen">
          <rect x="33" y="8" width="30" height="52" rx="6" fill="none" stroke="#e0c98a" stroke-width="3.4"/>
          <rect x="39" y="15" width="18" height="32" rx="2" fill="#e0c98a" opacity="0.2"/>
          <circle cx="48" cy="53" r="2.3" fill="#e0c98a"/>
          <path d="M20 68c6 18 50 18 56 0" fill="none" stroke="#e0c98a" stroke-width="3.6" stroke-linecap="round"/>
          <path d="M70 58l14 10-16 7" fill="#e0c98a"/>
        </svg>
      </div>
      <h2>Handy quer drehen für GTA: Bechen</h2>
      <p>Im Querformat siehst du mehr von Bechen und die Steuerung liegt frei.</p>
      <button type="button" class="rotate-skip" data-testid="rotate-skip">Trotzdem hochkant spielen</button>
    </div>
  `;
  root.appendChild(overlay);
  let skipped = false;

  const sync = () => {
    const show = isTouchDevice() && isPortrait() && !skipped;
    overlay.hidden = !show;
    overlay.classList.toggle("is-open", show);
    document.body.dataset.portraitGate = show ? "1" : "0";
  };

  overlay.querySelector("[data-testid=rotate-skip]")?.addEventListener("click", () => {
    skipped = true;
    sync();
  });
  window.addEventListener("resize", sync);
  window.addEventListener("orientationchange", sync);
  sync();

  return {
    allowPortrait: () => skipped,
    refresh: sync,
  };
}

export async function requestLandscapePlay(): Promise<void> {
  if (!isTouchDevice()) return;
  try {
    const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
    await orientation.lock?.("landscape");
  } catch {
    // iOS Safari ignoriert die Sperre oft.
  }
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
    }
  } catch {
    // Vollbild ist optional.
  }
}
