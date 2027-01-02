# Barrierefreiheit

Ziel: WCAG 2.1, Stufe AA. Dieser Stand beruht auf automatischen Prüfungen und auf gezielten Versuchen in Chromium. Ein echter Screenreader
(NVDA, TalkBack, VoiceOver) und Menschen, die ihn täglich benutzen, haben die App **noch nicht** geprüft. Das ist keine Konformitätserklärung.

## Was bei jedem PR geprüft wird

`e2e/accessibility.spec.ts` besucht jede Seite der Startseite, der Demo und des Kontos am Computer und am Handy, und einige Zustände nach einem Klick:

- Jedes Bedienelement hat einen Namen für Screenreader, und Verweise wie `aria-labelledby` führen zu etwas.
- Die Seite nennt ihre Sprache, der Titel des Tabs nennt die Seite, es gibt genau ein `main` und eine `h1`, und keine Überschrift überspringt eine Stufe.
- Text hat genug Kontrast (4,5 oder 3 bei großem Text), hell und dunkel, auch in den Diagrammen.
- Jedes Bedienelement ist mit Tab erreichbar, zeigt den Fokus und hält ihn nicht fest.
- Nichts ist kleiner als 24 × 24 Pixel, und bei 320 Pixel Breite muss niemand seitlich scrollen.
- Mit „reduzierte Bewegung“ läuft keine Animation.
- Der letzte Test baut eine fehlerhafte Seite und stellt sicher, dass die Prüfungen die Fehler auch finden.

Mit `npm run test:e2e -- accessibility` läuft nur diese Datei.

## Regeln beim Bauen

- **Der Fokus darf nicht verschwinden.** `src/design/keepFocus.ts` gilt für alle Seiten: Verschwindet das Element mit dem Tastaturfokus, geht er
  zurück zum Knopf, der den Bereich geöffnet hat, sonst zur nächsten Überschrift. Nach Klick oder Tippen bewegt sich nichts. Wer den Fokus
  selbst setzt, hat Vorrang.
- **Was passiert ist, wird gesagt.** Eine Meldung steht in einem `role="status"`, das schon vorher auf der Seite ist, Fehler in `role="alert"`.
- **Farbe allein sagt nichts.** Dazu gehört immer ein Wort oder ein Zeichen.
- **Bewegung** steht nur in `@media (prefers-reduced-motion: no-preference)`.
- **Diagramme** haben eine Beschreibung und lassen sich als Tabelle zeigen.

## Was nur Menschen prüfen können

Vor einem Start mit echten Nutzern, einmal pro Gerät:

1. Mit TalkBack oder VoiceOver anmelden, eine Aufgabe anlegen, abhaken und löschen, eine Prüfung eintragen und eine Note lesen.
2. Dasselbe am Computer nur mit der Tastatur und mit NVDA.
3. Die Schrift des Handys auf die größte Stufe stellen.
4. Windows mit hohem Kontrast.

Text über Bildern, Verläufen und Glasflächen lässt die automatische Prüfung aus. Bei diesem Stand wurde er einmal an Bildschirmfotos nachgemessen
und war in Ordnung.
