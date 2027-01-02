# Lyceum-Import

Der Schüler meldet sich auf `/account/import` direkt in LernPilot beim Portal an. Das ist nur lokal möglich und standardmäßig aus. `api/login.js` und `api/boletim.js` antworten weiterhin mit 410.

## Anmeldung und Aktualisierung (nur lokal)

`LERNPILOT_LYCEUM=1` beim Start der lokalen API schaltet das Formular ein. Ohne diese Variable gibt es weder Formular noch Verbindung.

1. Benutzername und Passwort gehen einmal an die lokale API und von dort an ein eigenes Programm (`scripts/read-lyceum.ts`).
2. Das Programm öffnet das echte Portal unsichtbar in Edge, füllt dessen Anmeldeformular aus und liest das Boletim.
3. Die Portalsitzung bleibt im Arbeitsspeicher offen. Alle 15 Minuten liest das Programm neu, ohne Passwort. Nur ein verändertes Boletim ergibt eine neue Vorschau.
4. Die Verbindung endet beim Abmelden, nach Ablauf der LernPilot-Sitzung (30 Minuten ohne Aktivität, höchstens 8 Stunden), beim Beenden der API oder wenn das Portal die Sitzung beendet. Danach ist eine neue Anmeldung nötig.

### Schutz des Passworts

- Es steht in keiner Datenbank, Datei, Protokollzeile, Adresse, Antwort und keinem Programmargument. Das Formular wird beim Absenden geleert.
- Es wird nur in die Seite des Portals eingegeben, nie nach einer Weiterleitung auf eine andere Adresse. Leitet das Portal das abgeschickte Formular an eine andere Adresse oder einen anderen Port weiter, oder verlangt es, das Passwort noch einmal zu senden (307, 308), wird die Anfrage abgebrochen. Protokolle von Node und Playwright, die Eingaben mitschreiben, sind im Leseprogramm aus. Der Browser erreicht nur den Host des Portals; Anfragen, WebSockets und Service Worker anderer Adressen sind gesperrt. Braucht das echte Portal fremde Dateien, muss diese Liste bewusst erweitert werden.
- Browserfehler können Eingaben zitieren. Weitergegeben wird deshalb nur ein fester Grund.
- Nach drei Anmeldeversuchen ohne Erfolg gilt eine Pause von 15 Minuten, je LernPilot-Konto und je Lyceum-Benutzername, und nach zehn für den ganzen Computer: Eine Person hat im Portal mehrere Namen. Ein Abbruch zählt mit. Von selbst wird eine Anmeldung nie wiederholt.
- Nach der Anmeldung sperrt der Browser jede Anfrage, die etwas senden oder ändern könnte, und direkte Verbindungen (WebRTC).
- Captchas und Sperren werden nicht umgangen. Die Verbindung endet dann mit einer Meldung.

### Verbleibende Risiken

- LernPilot verarbeitet das Passwort kurz im Arbeitsspeicher. JavaScript kann diesen Speicher nicht gezielt löschen. Schadsoftware auf dem Computer oder ein manipuliertes LernPilot könnte es mitlesen.
- Der Browser kann anbieten, das Passwort zu speichern. Das lässt sich nicht sicher verhindern.
- Der Weg zwischen Browser und API ist nur auf diesem Computer (`127.0.0.1`) unverschlüsselt. Für einen Betrieb im Internet reicht dieser Aufbau nicht: Er braucht mindestens HTTPS, eine Sicherheitsprüfung und Regeln für den Umgang mit Daten Minderjähriger.
- Die Roadmap sieht Lyceum bisher „ohne Passwortsammlung“ vor. Dieser Weg weicht auf Entscheidung des Projektinitiators davon ab. Das Team muss dem vor einer Übernahme zustimmen.

### Erlaubnis und Ende einer Lesung

- Vor jeder Anmeldung wird angegeben, wer die Lesung erlaubt (Erziehungsberechtigte oder ab 18 die Person selbst) und dass die Schule zugestimmt hat. `portal_consents` speichert jede Erlaubnis mit Person, Textfassung (`PORTAL_TERMS`) und Zeitpunkt. Eine neue Angabe ersetzt keine frühere.
- `begin_portal_reading` vergibt dabei eine Nummer (`portal_access`). `deliver_portal_batch` nimmt eine echte Lesung nur mit der aktuellen Nummer an. Trennen, Verwerfen oder eine neue Anmeldung beenden sie. Sie gilt nur, solange die Anmeldung besteht, mit der sie begann: Nach Abmelden oder Passwortwechsel wird nichts mehr gespeichert. Ein Programm, das noch läuft, kann danach nichts mehr speichern.
- „Descartar esta leitura“ und „Desconectar“ leeren die Lesung ganz. Bestätigte Noten bleiben, ebenso die Zuordnung des Kontos zu diesem Schüler. Nach sieben Tagen geschieht das von selbst, sobald irgendein Konto die Vorschau öffnet, eine Lesung beginnt oder erhält. Bleibt LernPilot so lange geschlossen, geschieht es beim nächsten Öffnen.
- „Apagar as notas do Lyceum“ unter „Seus dados“ (`erase_portal_data`) löscht alle importierten Noten mit ihren Anpassungen, Zuordnungen und die Lesung und beendet die Erlaubnis. Fächer, Zeiträume und selbst eingetragene Noten bleiben. Alle Schreibwege eines Kontos laufen in der Datenbank nacheinander (`private.lock_portal`). Danach kann das Konto das Boletim eines anderen Schülers übernehmen, zum Beispiel nach einem falschen Import.

### Wem das Boletim gehört

- Der Schülercode steht in der Adresse des Boletims. Gespeichert wird nur ein gesalzener Fingerabdruck davon, angezeigt werden die letzten drei Zeichen.
- Mit der ersten bestätigten Übernahme gehört das Konto zu diesem Schüler. Das Boletim eines anderen Schülers wird danach abgelehnt, auch wenn Fächer gelöscht wurden.
- Fehlt der Code in der Adresse oder kommen Boletins von zwei Schülern an, wird nichts gespeichert. Das Format ist am echten Portal noch zu bestätigen.

### Lesen

- Gelesen werden nur Boletim und Prüfungsliste (`isReadable` in `server/grading/lyceum-reader.ts`), nicht Anmeldung, Mitteilungen oder Fehlzeiten.
- „Buscar datas das provas“ öffnet zusätzlich „Avaliações“. Knöpfe zum Antworten, Senden oder Ändern sind ausgeschlossen.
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

Schüler können dadurch weiterhin keine Portalnoten erfinden oder ändern. Eine Tabellenbedingung lässt nur `fixture-…`, den Fingerabdruck eines Schülers (`lyceum-` und 24 Zeichen) und das alte `lyceum-local` als Verbindung zu.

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
- Formeln und Kategorien werden nicht übernommen. Importierte Noten kommen ohne Kategorie an. Bei Profilen mit Kategorien ordnet der Schüler sie im Notencenter selbst ein, siehe [Originale und persönliche Änderungen](MANUAL_OVERRIDE_POLICY.md).
- Lehrkräfte und Fehlzeiten werden nicht übernommen.

## Lokal ausprobieren

Mit laufendem lokalem Supabase und den Umgebungswerten wie bei `seed:local`:

```
npm run portal:fixture -- <testkonto>@example.test 1
npm run portal:fixture -- <testkonto>@example.test 2
```

Die zweite Lesung enthält eine korrigierte und eine neue Note. Tests: `tests/server/portal-import.test.ts`, `src/modules/grades/PortalImportPage.test.tsx` und der Abschnitt „portal import“ in `tests/database/api-flow.test.ts`.
