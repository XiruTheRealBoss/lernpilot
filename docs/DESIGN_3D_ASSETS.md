# Landingpage in 3D

Referenz für Animationen und Teamassets ist `505b162449d49f76ff2c310afcffabccb3c40091` auf `design-site`. Projektfreigabe für die Integration vom 4. Dezember 2026. Drittmaterial ist separat zu beurteilen.

| Teil | Herkunft und Verarbeitung |
|---|---|
| Flugzeug | `site/public/models/aviao-preview.glb`, Team-Commit `8a233c0`, unveränderter Inhalt. Flugbahn, Cel-Shading, Kontur, Spur und Abflug aus `site/src/components/intro.tsx`. |
| Chromebook | Teammodell aus `8a233c0`, im Quelltext als eigenes Modell gekennzeichnet. Geometrie, Materialien und Knoten bleiben erhalten. Bildtexturen liegen separat unter `/design-models/`, damit sie über dieselbe Origin geladen werden können. Ungeklärte Acer- und Intel-Logotexturen das markierte Deckelfoto samt abgeleiteten Texturen sowie das Modellbild im Display sind durch neutrale Texturen ersetzt. |
| Display | Eigenständig erstellte SVG-Ansicht mit fiktiver `.test`-Adresse. Das gepinnte WebP bleibt in der Referenz. |
| Standard-Bücherszene | Sieben Bücher aus dem Projektzweig `livros` mit den gepinnten Geometrien, Größen, Positionen, Beleuchtungen und Bewegungen. Die sieben Cover sind lokal gezeichnet, ohne Vorlagen von Verlagen. |
| Atmosphäre | Lokal erzeugte Sterne, Partikel und Lichtverläufe. Optionale Varianten der Referenz mit Ascend-, Wolken-, Mond- oder Decoderdateien werden nicht geladen. Rechte für deren Verteilung sind offen. |
| Laufzeit | Three.js 0.187.0 mit MIT-Lizenz. Die Bibliothek und die passenden TypeScript-Typen sind exakt gepinnt. Die Lizenz liegt unter `public/design-models/THREE-LICENSE.txt`. |

Die 3D-Szenen sind Präsentation. Sie lesen Scrollposition und Eingabe und verwenden statische lokale Dateien. Sie haben keinen Zugriff auf Kontodaten, API-Client, Notenlogik oder Datenbank. Das Chromebook-Modell startet erst, wenn sein Abschnitt den Viewport erreicht. Die Landingpage hat statische beziehungsweise 2D-Ersatzdarstellungen für reduzierte Bewegung, fehlendes WebGL sowie Lade- und Kontextfehler.
