# Bechen Radtour – Datenpaket v2

Alle Pfade, Größen, Koordinaten und Prüfwerte stehen in `manifest.json`.

## Einbindung in Three.js

1. `bechen-lod2.glb` mit `GLTFLoader` laden. Die sechs Meshes liegen bereits im lokalen Spielkoordinatensystem.
2. `bechen-lod2-foundations.glb` zusätzlich laden, um Lücken zwischen Gebäuden und dem gröberen Gelände zu schließen.
3. Für Straßen, Flächen und bisherige OSM-Gebäude **ausschließlich** `bechen-osm-utm.json` verwenden. Die alten OSM-Daten haben dieselben Achsenrichtungen (x = Ost, z = Süd), sind aber nicht in UTM projiziert.
4. Gelände aus `bechen-dgm1-grid.bin` gemäß `bechen-dgm1-grid.json` lesen. Alternativ das genauere 513×513-Raster verwenden.
5. Texturen aus `textures/` zuweisen. UV-Koordinaten sind in Metern; Texturwiederholung auf `1 / recommendedTileSizeM` setzen.

Höhe: `y = Höhe über NHN - 240.0`. Beide GLB-Dateien und das Gelände verwenden dieselbe Referenz.

## Texturen

Diffuse-Maps: 1024×1024 WebP. Normal- und Roughness-Maps: 512×512 WebP.
Die ursprüngliche Grastextur ist eher trocken; `textures/grass_summer_diffuse.webp` ist eine daraus abgeleitete grünere Sommerwiese.
Der Putz ist im Original mittelgrau. Für helle Fassaden kann die Diffuse-Map im Shader aufgehellt oder die Wandfarbe entsprechend gemischt werden.
Schieferdächer lassen sich mit einem dunkleren Materialton (z. B. 0.55–0.7) stärker an typische Bergische Schieferdächer annähern.

## Komprimierte Dateien

`compressed/` enthält gzip-Kopien der Hauptdateien. Entweder die Originaldateien oder die gzip-Kopien ausliefern, nicht beide.
`_raw/` und `_scripts/` nicht mit ausliefern.

## Selbst erzeugte Texturen

`src/world/treeAtlas.ts` zeichnet den Baumatlas zur Laufzeit: Rinde und ruhige Blattgruppen, ohne fremde Bilddatei.

## Lizenzen

- Geobasis NRW: Datenlizenz Deutschland – Zero – Version 2.0
- OpenStreetMap: © OpenStreetMap contributors, ODbL 1.0
- Poly Haven: CC0 1.0
