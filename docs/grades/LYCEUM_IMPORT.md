# Lyceum-Import

LernPilot hat kein Passwortfeld für das Portal. `api/login.js` und `api/boletim.js` antworten weiterhin mit 410.

## Eigenes Boletim lesen (nur lokal)

Mit `LERNPILOT_LYCEUM=1` beim Start der lokalen API erscheint auf `/account/import` der Knopf „Conectar ao Lyceum“. Ohne diese Variable gibt es die Verbindung nicht. Der Schüler meldet sich in einem eigenen Edge-Fenster selbst beim echten Portal an, jedes Mal neu.

- Die API startet dafür `scripts/read-lyceum.ts` als eigenes Programm. Nur dieses holt sich den Schlüssel zum Liefern; die API kennt nur den Fortschritt.
- Das Programm tippt nichts und sieht das Passwort nicht. Es öffnet „Boletim“, liest es mit und schließt das Fenster. Mit „Buscar datas das provas“ öffnet es zusätzlich „Avaliações“. Knöpfe zum Antworten, Senden oder Ändern sind ausgeschlossen.
- Findet es das Boletim nicht, bittet es den Schüler, es selbst zu öffnen.
- Gelesen werden nur Boletim und Prüfungsliste (`isReadable` in `server/grading/lyceum-reader.ts`), nicht Anmeldung, Mitteilungen oder Fehlzeiten.
- Die Rohdaten bleiben im Arbeitsspeicher. Gespeichert wird das übersetzte Paket in der lokalen Datenbank.
- Wird das Format nicht erkannt oder fehlen Prüfungsdaten, erscheinen nur Feldnamen und Adressen ohne Werte und Kennungen.
- Voraussetzung ist die Erlaubnis der Schule. Vor einer Veröffentlichung sollte sie schriftlich vorliegen.
- Das Portal führt eigene Durchschnitte („Média …“) in der Prüfungsliste. Sie werden als offizielle Durchschnitte übernommen, gleiche Werte nur einmal.
- Angenommen und nicht bestätigt sind: Skala 0 bis 10 und die Kalenderhalbjahre als Zeiträume.

## Ablauf

1. **Übersetzen:** `server/grading/lyceum-format.ts` macht aus einem Boletim im Lyceum-Format ein Paket nach `SCHOOL_PORTAL_IMPORT_CONTRACT.md`.
2. **Liefern:** `deliver_portal_batch` speichert das Paket als Lesung. Nur die Rolle `service_role` darf das. Die API hat diesen Schlüssel nicht.
3. **Vorschau:** `GET /api/v1/portal-import` vergleicht die Lesung mit dem Konto. Die Seite dazu ist `/account/import`.
4. **Bestätigen:** `POST /api/v1/portal-import` nimmt nur die Version der Lesung und die Zuordnung der Fächer und Zeiträume an, keine Noten. `confirm_portal_import` speichert dann aus der Lesung.

Schüler können dadurch weiterhin keine Portalnoten erfinden oder ändern. Eine Tabellenbedingung lässt nur `fixture-…` und `lyceum-local` als Verbindung zu.

## Regeln

- Neue Fächer und Zeiträume werden erst bei der Bestätigung angelegt oder mit eigenen verbunden. Einzelne können ausgelassen werden.
- Persönliche Anpassungen bleiben. Ändert das Portal eine angepasste Note, gilt das als Konflikt: Das neue Original wird gespeichert, die Anpassung gilt weiter.
- Fehlt eine Note in einer neuen Lesung, bleibt sie gespeichert.
- Nicht gespeichert werden Noten ohne Skala, in archivierten Fächern oder Zeiträumen, mit gewechseltem Fach oder Zeitraum und solche, deren neue Skala nicht zur Anpassung passt. Die übrigen werden trotzdem gespeichert.
- Hat sich die Lesung seit der Vorschau geändert, antwortet die API mit 409 und speichert nichts.

## Grenzen der Übersetzung

- Die Feldnamen stammen aus dem Teamcode im Branch der Website. Die Schule hat sie nicht bestätigt.
- Namen und Daten der Semester sowie die Skala gibt der Aufrufer vor. Das Boletim enthält sie nicht.
- Leere Prüfungsfelder werden ausgelassen, weil das Boletim auch nie genutzte Felder zeigt.
- Fehlt das Prüfungsdatum, gilt der letzte Tag des Zeitraums. Die Vorschau weist darauf hin.
- Werte wie `10/20` oder `Dispensado` werden gemeldet und nicht geraten.
- Formeln und Kategorien werden nicht übernommen. Importierte Noten haben keine Kategorie und zählen deshalb nur bei Profilen mit direkten Gewichten. Bei Profilen mit Kategorien meldet das Notencenter nicht zugeordnete Bewertungen.
- Lehrkräfte und Fehlzeiten werden nicht übernommen.

## Lokal ausprobieren

Mit laufendem lokalem Supabase und den Umgebungswerten wie bei `seed:local`:

```
npm run portal:fixture -- <testkonto>@example.test 1
npm run portal:fixture -- <testkonto>@example.test 2
```

Die zweite Lesung enthält eine korrigierte und eine neue Note. Tests: `tests/server/portal-import.test.ts`, `src/modules/grades/PortalImportPage.test.tsx` und der Abschnitt „portal import“ in `tests/database/api-flow.test.ts`.
