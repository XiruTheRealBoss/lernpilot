# Landingpage in 3D

Referenz für Animationen und Teamassets ist `505b162449d49f76ff2c310afcffabccb3c40091` auf `design-site`. Projektfreigabe für die Integration vom 4. Dezember 2026. Drittmaterial ist separat zu beurteilen.

| Teil | Herkunft und Verarbeitung |
|---|---|
| Flugzeug | `site/public/models/aviao-preview.glb`, Team-Commit `8a233c0`. Form und Knoten unverändert, mit `node scripts/shrink-model.mjs` verkleinert (ungenutzte Texturkoordinaten entfernt, Normalen und Positionen gerundet). Flugbahn, Cel-Shading, Kontur, Spur und Abflug aus `site/src/components/intro.tsx`. |
| Chromebook | Teammodell aus `8a233c0`, im Quelltext als eigenes Modell gekennzeichnet. Geometrie, Materialien und Knoten bleiben erhalten. Bildtexturen liegen separat unter `/design-models/`, damit sie über dieselbe Origin geladen werden können. Ungeklärte Acer- und Intel-Logotexturen das markierte Deckelfoto samt abgeleiteten Texturen sowie das Modellbild im Display sind durch neutrale Texturen ersetzt. |
| Display | Eigenständig erstellte SVG-Ansicht mit fiktiver `.test`-Adresse. Das gepinnte WebP bleibt in der Referenz. |
| Standard-Bücherszene | Sieben Bücher aus dem Projektzweig `livros` mit den gepinnten Geometrien, Größen, Positionen, Beleuchtungen und Bewegungen. Die sieben Cover sind lokal gezeichnet, ohne Vorlagen von Verlagen. |
| Atmosphäre | Lokal erzeugte Sterne, Partikel und Lichtverläufe. Optionale Varianten der Referenz mit Ascend-, Wolken-, Mond- oder Decoderdateien werden nicht geladen. Rechte für deren Verteilung sind offen. |
| Laufzeit | Three.js 0.187.0 mit MIT-Lizenz. Die Bibliothek und die passenden TypeScript-Typen sind exakt gepinnt. Die Lizenz liegt unter `public/design-models/THREE-LICENSE.txt`. |

Die 3D-Szenen sind Präsentation. Sie lesen Scrollposition und Eingabe und verwenden statische lokale Dateien. Sie haben keinen Zugriff auf Kontodaten, API-Client, Notenlogik oder Datenbank. Das Chromebook-Modell startet erst, wenn sein Abschnitt den Viewport erreicht. Die Landingpage hat statische beziehungsweise 2D-Ersatzdarstellungen für reduzierte Bewegung, fehlendes WebGL sowie Lade- und Kontextfehler.

## Ladezeit

Gemessen mit Chromium als Handy (Viewport eines Galaxy S9+, vierfach gebremste CPU, 1,6 Mbit/s, 150 ms Verzögerung, komprimierte Dateien). Ein echtes
Gerät wurde nicht gemessen. „Vorher“ stammt aus einem Lauf, „jetzt“ aus zwei. Die Werte schwanken um etwa 0,2 Sekunden.

| Seite | Vorher | Jetzt | JavaScript vorher | JavaScript jetzt |
|---|---|---|---|---|
| Startseite, erster Besuch: frei nach der Intro | 12,3 s | 10,5 s, das Flugzeug startet nach 4,2 s | 261 KB | 263 KB, davon 160 KB für 3D |
| Demo, erster Besuch: frei nach der Intro | 12,7 s | 10,1 s, das Flugzeug startet nach 4,1 s | 322 KB | 248 KB, davon 160 KB für 3D |
| Demo, andere Seiten | 1,9 s | 1,6 s | 166 KB | 92 KB |
| Anmelden | 2,0 s | 2,0 s | 168 KB | 125 KB |

- **Das Flugzeug fliegt immer**, auch bei langsamer Verbindung und im Datensparmodus (Entscheidung vom 2. Januar 2027). Ausnahmen wie bisher: „reduzierte Bewegung“, ein
  zweiter Besuch im selben Tab und ein Link mitten in die Startseite. „Pular introdução“ überspringt es jederzeit. Kann der Browser die 3D-Szene nicht zeigen oder braucht sie länger als
  6,5 Sekunden, fliegt auf der Startseite das gezeichnete Flugzeug.
- `lightweight()` in `src/design/scenes.ts` entscheidet über Bücher und Chromebook auf der Startseite. Bei Datensparmodus, langsamer Verbindung oder höchstens 2 GB Speicher
  erscheinen ihre gezeichneten Fassungen. Safari und Firefox melden weder Verbindung noch Speicher, dort laden die 3D-Szenen immer.
- Notenseiten, Diagramme und Animationsbibliothek laden erst mit ihrer Seite, im Konto nach der Anmeldung still im Hintergrund.
- `e2e/page-weight.spec.ts` begrenzt das JavaScript von fünf Seiten und verbietet three.js außerhalb der 3D-Szenen.
