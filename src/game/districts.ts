export function districtName(x: number, z: number, roadName = ""): string {
  if (Math.hypot(x - 5, z - 24) < 20) return "Bechener Esel";
  if (Math.hypot(x + 136.14, z + 16.08) < 74) return "St. Antonius · Kirchplatz";
  if (roadName.includes("Kölner") && z > 70) return "Herweg";
  if (roadName.includes("Odenthaler") || roadName.includes("Altenberger") || roadName.includes("Antonius")) {
    return "St. Antonius · Kirchplatz";
  }
  if (roadName.includes("Kölner")) return "Kölner Straße";
  if (roadName.includes("Berg")) return "Bergstraße";
  if (roadName.includes("Schul") && Math.hypot(x + 90, z) < 55) return "St. Antonius · Kirchplatz";
  if (roadName.includes("Schul")) return "Bergstraße";
  if (Math.hypot(x - 8, z + 2) < 70) return "Ortskern Bechen";
  if (roadName) return roadName;
  return "Ortskern Bechen";
}
