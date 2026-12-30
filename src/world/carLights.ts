export function brakeLightsOn(car: { parked: boolean; braking: boolean; speed: number }): boolean {
  if (car.parked) return false;
  return car.braking || car.speed < 0.15;
}
