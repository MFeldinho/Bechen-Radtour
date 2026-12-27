export interface Poi {
  id: string;
  name: string;
  kind: string;
  lon: number;
  lat: number;
  source: string;
}

/** Verified via OpenStreetMap Nominatim / Overpass, December 2026. */
export const POIS: Poi[] = [
  {
    id: "esel",
    name: "Bechener Esel",
    kind: "Wahrzeichen",
    lon: 7.2099349,
    lat: 51.0405175,
    source: "OSM node 1701710098",
  },
  {
    id: "antonius",
    name: "St. Antonius Einsiedler",
    kind: "Kirche",
    lon: 7.2082283,
    lat: 51.0407322,
    source: "OSM relation 3282903",
  },
  {
    id: "grundschule",
    name: "Kath. Grundschule Bechen",
    kind: "Schule",
    lon: 7.2122169,
    lat: 51.0414088,
    source: "OSM way 374347423",
  },
  {
    id: "versoehnung",
    name: "Versöhnungskirche",
    kind: "Kirche",
    lon: 7.2124208,
    lat: 51.0404025,
    source: "OSM way 209026227",
  },
  {
    id: "feuerwehr",
    name: "Feuerwehr Bechen",
    kind: "Feuerwehr",
    lon: 7.2119684,
    lat: 51.0417327,
    source: "OSM way 374347455",
  },
  {
    id: "bauer",
    name: "Landbäckerei / Café Bauer",
    kind: "Bäckerei",
    lon: 7.2097613,
    lat: 51.0399762,
    source: "OSM node 2068560654",
  },
  {
    id: "lob",
    name: "Bäckerei Lob",
    kind: "Bäckerei",
    lon: 7.2102901,
    lat: 51.0351065,
    source: "OSM node 1697809499",
  },
  {
    id: "linde",
    name: "Zur Linde",
    kind: "Gasthof",
    lon: 7.2117043,
    lat: 51.0419957,
    source: "OSM node 1299921034",
  },
  {
    id: "ahle-prinz",
    name: "Ahle Prinz",
    kind: "Gasthof",
    lon: 7.2089186,
    lat: 51.0402309,
    source: "OSM node 2626518564",
  },
  {
    id: "erholung",
    name: "Zur Erholung",
    kind: "Gasthof",
    lon: 7.2070267,
    lat: 51.0402929,
    source: "OSM node 2626520971",
  },
  {
    id: "buecherei",
    name: "Bücherei Bechen",
    kind: "Bücherei",
    lon: 7.207859,
    lat: 51.0408567,
    source: "OSM node 3796843244",
  },
  {
    id: "dhunnbalkon",
    name: "Dhünnbalkon",
    kind: "Aussicht",
    lon: 7.2083144,
    lat: 51.0410134,
    source: "OSM way 374347437",
  },
  {
    id: "maternus",
    name: "Maternuskapelle",
    kind: "Kapelle",
    lon: 7.2114112,
    lat: 51.034653,
    source: "OSM way 258028840",
  },
  {
    id: "sportplatz",
    name: "Sportplatz SV Bechen",
    kind: "Sport",
    lon: 7.2279995,
    lat: 51.0446295,
    source: "OSM way 35016286",
  },
  {
    id: "fahrrad",
    name: "Skulptur Fahrrad",
    kind: "Kunst",
    lon: 7.2089877,
    lat: 51.041776,
    source: "OSM node 2710025079",
  },
  {
    id: "wegkreuz",
    name: "Wegkreuz von 1873",
    kind: "Denkmal",
    lon: 7.2166055,
    lat: 51.0380416,
    source: "OSM node 1875010315",
  },
];
