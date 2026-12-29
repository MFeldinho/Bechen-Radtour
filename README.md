# GTA: Bechen

Filmisches 3D-Open-World-Spiel durch **Bechen (51515 Kürten, Bergisches Land)**. Untertitel: **51515 Kürten · 4 km um den Bechener Esel**. Die Welt umfasst den echten **4-km-Durchmesser rund um den Bechener Esel** (`51.040517, 7.209935`). Die App läuft komplett im Browser, ohne laufende Serverkosten und ohne externe Karten- oder GIS-Server. Hosting ist für GitHub Pages unter [https://mfeldinho.github.io/Bechen-Radtour/](https://mfeldinho.github.io/Bechen-Radtour/) gedacht.

Die 3D-Welt wird mit **Three.js** aus lokalen Geobasis-NRW-Daten (LoD2, DGM1), UTM-projizierten OpenStreetMap-Daten und CC0-PBR-Texturen aufgebaut.

## Spielanleitung

Du startest am **Bechener Esel / Kölner Straße**. Fahre auf Straßenniveau durch Bechen, springe über Holz-/Erd-Rampen, sammle leuchtende Checkpoint-Ringe und wechsle optional in den Flugmodus. Boden- und Luft-Checkpoints liegen an den verifizierten Ortskoordinaten.

Punkte und Kombo steigen, wenn du Ringe zügig hintereinander einsammelst. Sprünge geben Airtime-Bonus. Ein Richtungspfeil und die Minimap zeigen zum nächsten offenen Checkpoint.

## Steuerung

### Desktop

| Taste | Aktion |
| --- | --- |
| `W` / `↑` | Beschleunigen (normal bis ca. 35 km/h) |
| `S` / `↓` | Bremsen, im Stand rückwärts |
| `A` / `←` | Nach links drehen (auch im Stand) |
| `D` / `→` | Nach rechts drehen (auch im Stand) |
| `Shift` | Wiegetritt-Sprint bis ca. 65 km/h, mit aufladbarer Turbo-Leiste |
| `Leertaste` | Bunny-Hop über Bordsteine und Rampen |
| `F` | Flugmodus ein/aus |
| `E` / `Q` | Im Flug steigen / sinken |
| `R` | Zurück zum Startpunkt Bechener Esel |

### Handy

Auf dem Handy läuft GTA: Bechen im Querformat. Links liegt der virtuelle Joystick (Lenken und Gas). Rechts: Turbo, Sprung, Fliegen, im Flugmodus Hoch/Runter. Das Menü bleibt über den kompakten Button eingeklappt. Im Hochformat erscheint der Hinweis, das Gerät zu drehen. Die Seite nutzt `touch-action: none`, damit der Browser beim Steuern nicht scrollt.

## Checkpoints

Jeder Ort hat einen Boden-Ring und einen Luft-Ring senkrecht darüber:

- Bechener Esel / Kölner Straße: `51.040517, 7.209935`
- St. Antonius Einsiedler: `51.040732, 7.208228`
- Dorfmitte Bechen: `51.039761, 7.210527`
- Kath. Grundschule Bechen: `51.041409, 7.212217`
- Freiwillige Feuerwehr Löschzug Bechen: `51.041733, 7.211968`
- Kölner Straße Süd: `51.028751, 7.206772`

## Datenquellen und Lizenzen

- **Gebäude:** 3.299 amtliche LoD2-Modelle, © Geobasis NRW, Datenlizenz Deutschland – Zero – 2.0
- **Gelände:** DGM1 257×257, © Geobasis NRW, Datenlizenz Deutschland – Zero – 2.0
- **Straßen, Flächen und Filter-Gebäude:** © [OpenStreetMap](https://www.openstreetmap.org/copyright)-Mitwirkende, lokal nach EPSG:25832 um den Bechener Esel projiziert
- **PBR-Texturen und HDRI:** Poly Haven, CC0 1.0
- **Three.js:** MIT-Lizenz. Es werden keine externen Kartenkacheln, kein CesiumJS und kein ArcGIS zur Laufzeit geladen.

Die Weltdaten liegen unter `public/assets/bechen/` und werden über `import.meta.env.BASE_URL + 'assets/bechen/…'` geladen.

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

## Prozess und Stand

Der aktuelle Stand ist **v14**. Ablauf, Definition of Done, Commit-Trennung und die Roadmap stehen in [PROCESS.md](PROCESS.md). Die Releases stehen in [CHANGELOG.md](CHANGELOG.md).
