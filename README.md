# Bechen Radtour

Actionreiches 3D-Fahrradspiel durch **Bechen (51515 Kürten, Bergisches Land)**. Die App läuft komplett im Browser, ohne laufende Serverkosten und ohne API-Key. Hosting ist für GitHub Pages unter [https://mfeldinho.github.io/Bechen-Radtour/](https://mfeldinho.github.io/Bechen-Radtour/) gedacht.

Das echte **Geobasis-NRW-3D-Mesh** wird nativ mit `@arcgis/core` geladen (`IntegratedMeshLayer`, I3S 1.7, EPSG:25832).

## Spielanleitung

Du startest am **Bechener Esel / Kölner Straße**. Fahre auf Straßenniveau durch Bechen, sammle leuchtende Checkpoint-Ringe und wechsle optional in den Flugmodus. Boden- und Luft-Checkpoints liegen exakt an den verifizierten Ortskoordinaten.

Punkte und Kombo steigen, wenn du Ringe zügig hintereinander einsammelst. Ein Richtungspfeil zeigt zum nächsten offenen Checkpoint.

## Steuerung

### Desktop

| Taste | Aktion |
| --- | --- |
| `W` / `↑` | Beschleunigen (normal bis ca. 30 km/h) |
| `S` / `↓` | Bremsen, im Stand rückwärts |
| `A` / `←` | Nach links drehen (auch im Stand) |
| `D` / `→` | Nach rechts drehen (auch im Stand) |
| `Shift` | Turbo bis ca. 60 km/h, mit aufladbarer Turbo-Leiste |
| `Leertaste` oder `F` | Flugmodus ein/aus (Start immer am Boden) |
| `E` / `Q` | Im Flug steigen / sinken |
| `R` | Zurück zum Startpunkt Bechener Esel |

### Handy

Links liegt der virtuelle Joystick (Lenken und Gas). Rechts: Turbo, Fliegen, im Flugmodus Hoch/Runter, Start. Unter 768 px ist das Menü standardmäßig eingeklappt. Die Seite nutzt `touch-action: none`, damit der Browser beim Steuern nicht scrollt.

## Checkpoints

Jeder Ort hat einen Boden-Ring und einen Luft-Ring senkrecht darüber:

- Bechener Esel / Kölner Straße: `51.040517, 7.209935`
- St. Antonius Einsiedler: `51.040732, 7.208228`
- Dorfmitte Bechen: `51.039761, 7.210527`
- Kath. Grundschule Bechen: `51.041409, 7.212217`
- Freiwillige Feuerwehr Löschzug Bechen: `51.041733, 7.211968`
- Kölner Straße Süd: `51.028751, 7.206772`

Die WGS84-Koordinaten stammen aus OpenStreetMap / Nominatim und werden nach EPSG:25832 (UTM 32N) umgerechnet.

## Datenquellen und Lizenzen

- **3D-Mesh:** Geobasis NRW, I3S SceneServer `https://www.gis.nrw.de/geobasis/3D_mesh/SceneServer` (IntegratedMesh, EPSG:25832, `vcsWkid` 7837). Lizenz: [Datenlizenz Deutschland – Zero – Version 2.0](https://www.govdata.de/dl-de/zero-2-0).
- **Luftbilder:** optionaler WMS-Fallback `https://www.wms.nrw.de/geobasis/wms_nw_dop`, Layer `nw_dop_rgb`.
- **Ortsmarken:** Koordinaten aus OpenStreetMap / Nominatim, Stand Dezember 2026.
- **@arcgis/core:** Esri ArcGIS Maps SDK for JavaScript. Es wird **kein** API-Key und keine Esri-Basemap verwendet.

Wenn die NRW-Server nicht erreichbar sind, bleibt die Szene mit Fallback-Boden, Fahrrad, Checkpoints und Steuerung spielbar. Der Mesh-Status steht im Menü.

## Lokale Entwicklung

```bash
npm install
npm run dev
```

Weitere Befehle:

```bash
npm run typecheck
npm test
npm run build
npm run preview
npx playwright install chromium
npm run test:e2e
```

## Deployment

Bei Push auf `main` baut `.github/workflows/pages.yml` die statische Seite und veröffentlicht sie auf GitHub Pages. In den Repository-Einstellungen muss Pages auf **GitHub Actions** stehen. Der Vite-Build nutzt `base: './'`, damit Assets unter dem Unterpfad `/Bechen-Radtour/` laden.

CI (Typecheck, Unit-Tests, Build, Playwright) läuft über `.github/workflows/ci.yml`.
