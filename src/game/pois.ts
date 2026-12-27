export interface Poi {
  id: string;
  name: string;
  kind: string;
  lon: number;
  lat: number;
  source: string;
}

/** Per OpenStreetMap / Nominatim verifiziert, Dezember 2026. */
export const POIS: Poi[] = [
  {
    id: "esel",
    name: "Bechener Esel / Kölner Straße",
    kind: "Start",
    lon: 7.209935,
    lat: 51.040517,
    source: "OSM node 1701710098",
  },
  {
    id: "antonius",
    name: "St. Antonius Einsiedler",
    kind: "Kirche",
    lon: 7.208228,
    lat: 51.040732,
    source: "OSM relation 3282903, Alte Schulstraße",
  },
  {
    id: "dorfmitte",
    name: "Dorfmitte Bechen",
    kind: "Ortsmitte",
    lon: 7.210527,
    lat: 51.039761,
    source: "OSM node 85458518, place=village",
  },
  {
    id: "grundschule",
    name: "Kath. Grundschule Bechen",
    kind: "Schule",
    lon: 7.212217,
    lat: 51.041409,
    source: "OSM way 374347423, St.-Antonius-Weg 5",
  },
  {
    id: "feuerwehr",
    name: "Freiwillige Feuerwehr Löschzug Bechen",
    kind: "Feuerwehr",
    lon: 7.211968,
    lat: 51.041733,
    source: "OSM way 374347455, Kölner Str. 357",
  },
  {
    id: "koeln-sued",
    name: "Kölner Straße Süd",
    kind: "Straße",
    lon: 7.206772,
    lat: 51.028751,
    source: "Nominatim reverse, Kölner Straße / Herweg Richtung Schanze",
  },
];
