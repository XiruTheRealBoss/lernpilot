# NC1 · Manuelle Notenverwaltung

Der lokale Branch `feat/manual-grade-management` basiert auf dem freigegebenen lokalen LA2.1-Sicherungscommit `6beebe7` auf `feat/shared-grading-foundation`. Dessen Basis ist `f066774` aus dem offenen [LA1-PR #4](https://github.com/XiruTheRealBoss/lernpilot/pull/4). Beim Abgleich stand `origin/main` auf `a033b4b`. Auf `design-site` war `51ea088` der jüngste Stand. NC1 hängt von LA2.1 und LA1 ab. Für eine spätere Veröffentlichung erst die abhängigen Stände und PR-Ziele abstimmen.

## Umfang

- Das geschützte Noten-Center bietet Fächer und Zeiträume mit Anlage, Bearbeitung, Archivierung und Wiederherstellung. Ein archivierter Umfang bleibt lesbar. Neue Noten, Änderungen und Profilversionen setzen einen aktiven Umfang voraus.
- Pro Fach und Zeitraum sind eigene Kategorien und Gewichte, direkter Modus, Notenskala, Rundung und ausdrücklich erlaubte vorläufige Ergebnisse einstellbar. Jede gespeicherte Profiländerung erhält eine eigene Revision. Ein unvollständiges Profil zeigt die fehlenden Einstellungen.
- Manuelle Einzelbewertungen lassen sich anlegen, nachträglich benoten, korrigieren, umkategorisieren und nach Bestätigung löschen. Optional leere Namen ergeben „Avaliação“. Bereits gespeicherte Einzelbewertungen behalten bei Korrekturen ihre IDs. Ein Datum bleibt getrennt vom gewählten Zeitraum, etwa für verspätete Korrekturen. Eine offene Bewertung wird als ausstehend und die Zahl 0 als echte Note angezeigt.
- Der Server berechnet Mittelwerte und Vollständigkeit über die gemeinsame LA2.1-Engine. Nach jeder Änderung lädt die Oberfläche den Fach-/Periodenstand neu. Die Oberfläche kennzeichnet berechnete und vorläufige Mittelwerte. Bei fiktiven Portalnoten zeigt sie das Original und gegebenenfalls den persönlichen Wert getrennt. Das manuelle NC1-Formular zeigt diese Noten nur zur Ansicht.
- Lernnachweise referenzieren dieselbe Note über ihre ID. Löscht das eigene Konto eine Note, entfernt die vorhandene Kaskade ihren LA1-Verweis. Offene, simulierte, diagnostische und Tutor-Werte werden nicht als zusätzliche Schulnoten gezählt. Die Offline-Noten-Demo verwendet weiterhin getrennte Beispieldaten.

## Technischer Stand

`server/app.ts` und `server/grading/gateway.ts` erweitern die vorhandene Noten-API. Der bestehende Account-Client verwendet dieselbe Sitzung für die neuen Routen. Die Oberfläche liegt in `GradeCenter.tsx` und `GradeCenterForms.tsx`. Alle drei NC1-Migrationen sind lokal angewendet und verwenden die vorhandenen Tabellen und RLS. [RLS-Grundlagen](https://supabase.com/docs/guides/database/postgres/row-level-security)

| Migration | Wirkung |
| --- | --- |
| `20261129215051_manual_grade_management.sql` | Archivstatus für Fächer und Perioden mit durch die Datenbank erzwungener Schreibsperre. |
| `20261129215942_enforce_archived_grade_readonly.sql` | Prüft auch den bisherigen Umfang einer Note beim Verschieben oder Ändern ihrer Herkunft. |
| `20261129220853_preserve_grading_foreign_key_errors.sql` | Sperrt vorhandene archivierte Umfänge und erhält die bisherigen Fremdschlüsselprüfungen für fremde oder fehlende Referenzen. |

Beim Archivieren bleiben Noten und ihre stabilen Verweise erhalten. Die Oberfläche verlangt vor der Bearbeitung die Wiederherstellung. Der Kontoinhaber kann eigene Noten über die API weiterhin gezielt löschen. `vite.config.ts` leitet den direkten Demo-Einstieg `/notas` an die React-Anwendung. Die ausdrückliche Adresse `/notas.html` zeigt weiterhin die statische Lyceum-Abschaltseite.

Das LA2.1-Gate bestätigte die beiden vorhandenen Migrationen, erneut alle 13 realen API-/DB-Fälle sowie die vorher nachgewiesenen Fach-, Server- und Browserprüfungen. Der geprüfte Stand wurde separat lokal gesichert. NC1 bleibt ein eigener lokaler Arbeitsstand.

## Verifikation

| Prüfung | Ergebnis |
| --- | --- |
| `npm test` | 142/142 Frontend- und Fachtests bestanden. |
| `npm run test:server` | 30/30 HTTP-Tests bestanden. |
| Lokale Node-API mit Supabase Auth und PostgreSQL | 14/14 bestanden. Beinhaltet Archivierung, 102 Katalogeinträge, Schreibzugriffe zweier Konten, LA1-Verweise, Importschutz, Registrierung und Sitzung. |
| Gesamte lokale Datenbanksuite | 31/31 bestanden, einschließlich der oben genannten 14 API-/DB-Fälle. Enthält direkte RLS-Prüfungen mit normalen Konten, fremde Zuordnungen, Kontolöschung sowie den tatsächlichen Tokenablauf einschließlich PostgREST-Zeittoleranz. |
| Edge auf Desktop und im mobilen Profil | 2/2 NC1-Abläufe nach der letzten Migration bestanden. Beinhaltet Anmeldung, Wiederanmeldung, Kontowechsel, Wechsel zwischen Direkt- und Kategorienmodus, Profilvalidierung, Berechnung mit Nullnote, Archivierung, Wiederherstellung, Löschen und getrennte Offline-Demo. Drei vorhandene Account-Browserfälle wurden im NC1-Entwicklungsstand ebenfalls erfolgreich ausgeführt. |
| Browserregressionen auf dem Produktionsbuild | 12/12 bestanden. Geprüft wurden Demo, Design-Routen, Agenda, deaktivierte Altpfade und das Verhalten bei nicht gestarteter Account-API. |
| Lint, Typecheck, Produktionsbuild | Erfolgreich. |
| SQL-Lint für `public` und `private`, Supabase-Sicherheitsadvisor | Keine Befunde. |

Ein unabhängiges technisches Review führte zu einer Korrektur der Katalog-Paginierung und der Anzeige persönlicher Anpassungen. Beim direkten RLS-Test bestätigte sich zusätzlich eine Abweichung im Fremdschlüssel-Fehlercode. Die letzte Migration hat den bisherigen Vertrag wiederhergestellt.

## Git-Status

Die NC1-Dateien liegen uncommittet auf `feat/manual-grade-management`. Der Branchkopf ist der lokale LA2.1-Sicherungscommit `6beebe7`. Die Abhängigkeit von PR #4 bleibt bestehen. LA2.2 wurde nicht begonnen.

## Lokale Vorschau öffnen

Die vorbereitete Vorschau verwendet [Noten-Center](http://127.0.0.1:5186/account/grades), [Registrierung](http://127.0.0.1:5186/register) und [Offline-Demo](http://127.0.0.1:5186/notas). Ausschließlich erfundene `.test`-Konten und fiktive Noten verwenden.

Zum Stoppen der vorbereiteten Vorschau in PowerShell prüfen, welche Prozesse auf den beiden Vorschauports lauschen. Für diese Sitzung sind das PID 15012 (Frontend, Port 5186) und PID 11276 (API, Port 8797). Sind die vier Werte unverändert, kann `Stop-Process -Id 15012,11276` diese Vorschau beenden.

```powershell
Get-NetTCPConnection -LocalPort 5186,8797 -State Listen | Select-Object LocalPort,OwningProcess
```

Für einen Neustart mit der Standardkonfiguration folgende Schritte ausführen. Sind die Standardports noch durch eigene alte LernPilot-Terminals belegt, diese zuerst dort mit Strg+C beenden.

1. Docker Desktop starten. PowerShell öffnen und im Projektordner den lokalen Stack und die API starten.

   ```powershell
   cd "C:\Users\crist\OneDrive\Documents\ChatGPT\Lernpilot projekt\lernpilot-integration"
   $env:LERNPILOT_DOCKER_EXECUTABLE = "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin\docker.exe"
   npm run supabase:start
   node scripts/local-supabase.ts migration up
   npm run dev:api
   ```

2. Zweite PowerShell öffnen und das Frontend starten.

   ```powershell
   cd "C:\Users\crist\OneDrive\Documents\ChatGPT\Lernpilot projekt\lernpilot-integration"
   $env:LERNPILOT_LOCAL_API = '1'
   npm run dev
   ```

3. [Noten-Center öffnen](http://127.0.0.1:5174/account/grades). Mit einem fiktiven Konto anmelden oder über [Registrierung](http://127.0.0.1:5174/register) eines anlegen. Danach im Menü **Notas** wählen. Unter **Disciplinas e períodos** ein Fach und einen Zeitraum anlegen. Dann ein Bewertungsprofil und Bewertungen speichern.
4. Zum Beenden in beiden selbst gestarteten PowerShell-Fenstern Strg+C drücken. `npm run supabase:stop` stoppt optional die lokale Datenbank.

## Grenzen

Die Oberfläche verwendet das vorhandene Designsystem. Kitadays visuelle Abnahme und das menschliche Review der gemeinsamen Verträge stehen aus. Bei über 1.000 Einträgen für einen Katalog oder über 1.000 Noten im gewählten Umfang meldet die API eine Grenze. NC1 verwendet lokale Testdaten. Vor einem späteren Einsatz mit echten Schuldaten bleiben die im LA2.1-Bericht beschriebenen Freigaben und Fragen zur Aufbewahrung offen.
