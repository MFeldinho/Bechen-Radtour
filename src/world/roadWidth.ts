/** Halbe Fahrbahnbreite in Metern, gemeinsam für Zeichnung, Rand und Verkehr. */
export function roadHalfWidth(type: string): number {
  switch (type) {
    case "primary":
    case "primary_link":
      return 3.6;
    case "secondary":
      return 3.2;
    case "tertiary":
      return 2.8;
    case "residential":
    case "unclassified":
    case "living_street":
      return 2.55;
    case "service":
      return 1.7;
    case "cycleway":
      return 1.2;
    case "track":
      return 1.3;
    default:
      return 2.0;
  }
}
