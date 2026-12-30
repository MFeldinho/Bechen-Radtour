export const BRAKE_HOT = { r: 1, g: 0x2a / 255, b: 0x1a / 255 };
export const BRAKE_DIM = { r: 0.18, g: 0.02, b: 0.02 };

export function brakeLightsOn(car: { parked: boolean; braking: boolean; speed: number }): boolean {
  if (car.parked) return false;
  return car.braking || car.speed < 0.15;
}
