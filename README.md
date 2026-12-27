# Bechen Radtour

Virtuelle 3D-Fahrradtour durch **Bechen (51515 Kürten, Bergisches Land)**. Die App läuft komplett im Browser, ohne laufende Serverkosten, und ist für GitHub Pages unter [https://mfeldinho.github.io/Bechen-Radtour/](https://mfeldinho.github.io/Bechen-Radtour/) gedacht.

## Spielanleitung

Du startest an der **Kölner Straße / Bechen Mitte**, direkt am Ortskern. Fahre durch Straßen und Wege, sammle leuchtende Checkpoints und wechsle jederzeit in den Flugmodus, um Bechen aus der Luft zu sehen.

Ortsmarken echter Bechener Orte lassen sich im HUD ein- und ausblenden. Über die Schnellziel-Liste springst du zu Kirche, Esel, Schule, Sportplatz und weiteren Punkten.

## Steuerung

### Desktop

| Taste | Aktion |
| --- | --- |
| `W` / `↑` | Fahren / beschleunigen |
| `S` / `↓` | Bremsen / rückwärts |
| `A` `D` / `←` `→` | Lenken |
| `Shift` | Turbo |
| `Leertaste` oder `F` | Flugmodus ein/aus |
| `E` / `Q` | Im Flug steigen / sinken |
| `R` | Zurück zum Start |

### Handy

Links liegt der virtuelle Joystick (Lenken und Gas). Rechts: Turbo, Fliegen, im Flugmodus Hoch/Runter, Start. Die Seite nutzt `touch-action: none`, damit der Browser beim Steuern nicht scrollt.

## Datenquellen und Lizenzen

- **3D-Mesh:** Geobasis NRW, I3S SceneServer `https://www.gis.nrw.de/geobasis/3D_mesh/SceneServer` (Layer `0`, EPSG:25832, Höhe DHHN2016). Lizenz: [Datenlizenz Deutschland – Zero – Version 2.0](https://www.govdata.de/dl-de/zero-2-0). Die App transformiert die UTM-Kacheln clientseitig nach WGS84, weil CesiumJS I3S sonst nur EPSG:4326 akzeptiert.
- **Luftbilder:** Geobasis NRW Digitale Orthophotos über WMS `https://www.wms.nrw.de/geobasis/wms_nw_dop`, Layer `nw_dop_rgb` (10 cm). Bei Ladefehlern fällt die App auf OpenStreetMap zurück.
- **Untergrundkarte:** © [OpenStreetMap](https://www.openstreetmap.org/copyright)-Mitwirkende.
- **Ortsmarken:** Koordinaten aus OpenStreetMap / Nominatim, Stand der Recherche Dezember 2026.
- **CesiumJS:** Apache License 2.0. Es wird **kein** Cesium-Ion-Token verwendet.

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
