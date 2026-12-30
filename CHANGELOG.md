# Changelog

## v14

GTA: Bechen v14 – Preview, Kreisel, Esel, bergische Fassaden.

- PR-Preview unter `/preview/pr-5/`
- Kreisel, Gleitschirm und Props sitzen auf dem Boden
- Bechener Esel steht auf dem Sockel
- Hecken bleiben frei von Straßen und Wegen
- Start-Zebrastreifen liegt über dem Asphalt, auch auf dem 513-Gelände

## R1b

CI unter 15 Minuten.

- E2E läuft in drei fest zugeordneten Shards
- Die Shard-Zuordnung wird vor dem Lauf geprüft
- Das Test-Gate verlangt jeden Job

## R2

Steuerung und Kamera.

- Joystick gibt ab etwa 70 % Ausschlag volles Gas, auch in der Diagonale
- Die Kamera bleibt außerhalb von Häusern, Hecken, Bäumen, Gelände und der Eselstatue, auch im Flug
- Die Verfolgerkamera schwenkt in engen Kurven nach, ohne den Fahrer zu verlieren
- Das Touch-HUD im Querformat bleibt kompakt, und die Hinweise nennen Turbo
- Die Fahrerbeine erreichen die Pedale, auch im Wiegetritt und beim Sprung

## R3

Physik und Fahrgefühl.

- Das Rad zieht kräftig an und wird nach oben zäher, die Lenkung wird mit dem Tempo langsamer
- Steigungen kommen aus dem Gelände über etwa 8 m, nicht von Bordstein- und Straßenkanten
- Das Rad kollidiert mit Häusern, Hecken, Baumstämmen und der Eselstatue, auch auf der gefahrenen Strecke
- Im Stand reicht ein Hüpfer von mindestens 20 cm, per Leertaste und Touch
- Zurücksetzen bringt das Rad ohne Streckenprüfung an den Start, und die Landung setzt vor der Kollision auf einen freien Punkt
- Ohne Eingabe bleibt das Rad stehen, mit Gas rollt es bergauf nicht rückwärts und hält auf steilen Wegen mindestens 8 km/h
- An Wänden und Stämmen gleitet das Rad entlang der Wandnormalen weiter
- Rad und Kamera prüfen dieselben LoD2-Dachdreiecke; Carports, Überdachungen und Brücken bleiben frei
- Ein Stopp an der Wand behält den Turbo, kurze Tasten bleiben bis zum Rechenschritt gemerkt, und das Rad blockiert an Gebäuden unabhängig von der Dachhöhe

## R4b

Fahrerbeine.

- Die Beine sind etwa 90 cm lang, der Sattel bleibt auf der bisherigen Höhe
- Im Sitzen öffnet das Knie am unteren Totpunkt auf 140 bis 150 Grad
- Turbo und Sprung heben die Hüfte zusammen nur so weit, wie die kürzeren Beine die Pedale noch erreichen

## R4

Vegetation.

- Laubbäume, Nadelbäume und Büsche nutzen Quaternius Stylized Nature MegaKit auf einem gemeinsamen Atlas
- Gartenbäume stehen in der Vegetation, die Standorte und coreTrees bleiben
- Nah und fern sind zwei Stufen, nur die nahe wirft Schatten, die Wechselentfernungen stehen an der Vegetationsgruppe
- Die Messprüfung nutzt feste Dreiecksgrenzen bei t=10 und t=25
- Stamm und Krone teilen ein Modell, die Stämme werfen wieder Schatten, und die Bäume werden erst nach etwa 3 m Kamerabewegung neu einsortiert
- Gartenbäume bleiben in der Höhe nahe am Stand auf main und werden gleichmäßig skaliert
- Die ferne Stufe ist eine vorab erzeugte gekreuzte Fläche, der Wechsel liegt zwischen 80 und 100 m
- Auf dem Handy blendet nur noch die Vegetation Bäume jenseits von 800 m aus, damit die Detailstufen erhalten bleiben
- Baumdateien laden unter dem Pages-Unterpfad, Büsche sind grün, und die Waldbaumhöhe folgt dem Stand auf main

## R7

Handy-Performance.

- Mit `?perf=1` fährt das Spiel 30 Sekunden etwa 300 m auf der Kölner Straße und zeigt fps, Draw-Calls, Dreiecke, Ladezeit, Auflösung und Profil
- `?perf=1&t=10` hält die Messfahrt an dieser Sekunde an
- Auf Touch-Geräten zeichnet das Handy-Profil nur Bäume im Umkreis von 800 m, die Kollision bleibt vollständig
- Die LoD2-Kollision nutzt dieselbe GLB wie die Gebäude

## R5

Fahrverhalten im Verkehr.

- Straßennetz und Fahrlogik liegen ohne Three.js in einem eigenen Modul, das Spiel und Test gemeinsam nutzen
- Acht Autos fahren sechs feste Strecken über die Hauptstraßen und durch den Kreisel gegen den Uhrzeigersinn, auch über die nordöstliche Kölner Straße
- Ein Straßenstück gilt nur dann als Kreiselring, wenn alle Punkte höchstens 15 m von der Mitte liegen; Zeichnung und Verkehr nutzen dieselbe Prüfung
- Einfahrt und Ausfahrt folgen Bögen von mindestens 6 m; vor dem Kreisel gilt etwa 25 km/h, auf der Hauptstraße etwa 45 km/h
- Eine gemeinsame Freigabe lässt jeweils ein Auto in den Kreisel; die Haltelinie liegt direkt vor dem Ring, die Freigabe endet an der Ausfahrt
- Parkbuchten kommen nur im Ortskern vor, nicht an den Kreiselzufahrten, und lassen Zebrastreifen, Einmündungen und Haltestellen frei
- Autos halten den Abstand auf der eigenen Strecke und reservieren zusammenlaufende Strecken
- Der Start liegt in der Fahrspur der Kölner Straße; Autos halten vor dem Spieler und schieben ihn nicht weg
- Die Kirchenhaltestelle steht wieder auf der Position von main

## R5b

Automodelle.

- Die Kastenautos sind durch NormalCar1, NormalCar2 und SUV aus dem Quaternius Realistic Car Pack ersetzt
- Lackfarben bleiben ruhig, Scheiben sind dunkel blaugrau, und die Felgen heben sich vom Reifen ab
- Bremslichter sitzen auf den Rückleuchten und leuchten beim Bremsen und Warten
- GL-Kennzeichen sitzen vorn und hinten in echter Größe an der Stoßstange
- `?perf=1&verkehr=1` zeigt die Messfahrt mit sichtbarem Verkehr

## Offene Releases

- R3
- R7
- R4
- R5
- R8
- R6
