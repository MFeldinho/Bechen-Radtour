/** Current stick mapping, kept so the R2 test can fail against today's behavior. */
export function mapStick(dx: number, dy: number): { steer: number; throttle: number } {
  const mag = Math.hypot(dx, dy);
  if (mag > 1) {
    dx /= mag;
    dy /= mag;
  }
  return { steer: dx, throttle: -dy };
}
