# Prozess

## Definition of Done

Eine Runde ist fertig, wenn:

- der Auftrag vollständig umgesetzt ist und keine Zusätze enthält
- Test-, Fix- und Snapshot-Commits getrennt sind
- die CI grün ist
- die Grenze von 140 Draw-Calls unverändert bleibt
- Tech und QA geprüft haben
- Marcel gemergt hat

Spielcode wird nur geändert, wenn der Auftrag das verlangt.

## Ablauf einer Runde

1. Auftrag
2. Test-Commit
3. Fix-Commit
4. CI
5. Prüfung durch Tech und QA
6. Merge durch Marcel

Zuerst kommt der Test. Er muss auf dem alten Stand rot sein und nach dem Fix grün. Der rote Test wird lokal belegt. Der Fix kommt erst danach. Pro Runde gibt es einen Push, nicht nach jedem Commit. Absichtlich rote CI-Läufe gibt es nicht.

Hängt ein Punkt 30 Minuten ohne Ergebnis, stoppt der Build und meldet Stand und Ursache. Kleine Entscheidungen wie ein zusätzlicher kostenloser Shard trifft Codi selbst. Grüne CI und QA-Abnahme bleiben Pflicht.

## Referenzbilder

Erwartete neue Referenzbilder kommen direkt in den PR, in einem eigenen Commit `update snapshots`, zusammen mit dem alten Bild und dem Differenzbild. QA prüft sie in der normalen Abnahme. Unerwartete Abweichungen werden gemeldet und nicht ersetzt.

## Commit-Trennung

- Test-Commit: nur Tests
- Fix-Commit: nur die zugehörige Codeänderung
- Snapshot-Commit: nur Referenzbilder, mit altem Bild und Differenzbild zur QA-Abnahme

Diese drei Arten bleiben in getrennten Commits.

## Module

Neue Features kommen nicht in `village.ts`, `roads.ts` oder `main.ts`, sondern in eigene Module.

## Test-Schnittstelle `__bechenWorld`

Nach dem Weltaufbau liegt die laufende Welt unter `window.__bechenWorld`. E2E-Tests lesen darüber Szene, Kamera und benannte Objekte, ohne den QA-Kameramodus zu brauchen.

Wichtige Felder:

- `scene`: die Three.js-Szene, zum Beispiel `scene.getObjectByName("landmarks")`
- `camera`, `renderer`
- `sample`, `terrainSample`
- `traffic`, `vegetation`, `checkpoints`, `data`

`window.__bechenQA` gibt es nur mit `?qa=1`. `__bechenWorld` ist die Schnittstelle für Tests im normalen Spielstart.

## Roadmap

R2 → R3 → R7 → R4 → R5 → R8 → R6
