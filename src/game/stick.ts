const FULL_AT = 0.7;

function axis(value: number): number {
  const scaled = value / FULL_AT;
  if (scaled > 1) return 1;
  if (scaled < -1) return -1;
  return scaled;
}

/** Stick axes in unit radius. Full throttle and steer from about 70% deflection. */
export function mapStick(dx: number, dy: number): { steer: number; throttle: number } {
  const mag = Math.hypot(dx, dy);
  if (mag < 1e-6) return { steer: 0, throttle: 0 };
  if (mag > 1) {
    dx /= mag;
    dy /= mag;
  }
  return { steer: axis(dx), throttle: axis(-dy) };
}

export function stickKnobOffset(dx: number, dy: number, travelPx: number): { x: number; y: number } {
  const mag = Math.hypot(dx, dy);
  if (mag < 1e-6) return { x: 0, y: 0 };
  const scale = (Math.min(1, mag) * travelPx) / mag;
  return { x: dx * scale, y: dy * scale };
}
