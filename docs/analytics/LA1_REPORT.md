# LA1 Abschlussbericht

Stand 29. November 2026. Lokaler Branch `feat/learning-analytics-foundation` auf `a033b4bcbf5695e6c39f08711098b36184be5425`. GitHub-`main` enthält PR #3. PR #2 war beim Abruf als offene Designreferenz sichtbar und berührt LA1 nicht.

## Umsetzung und Review

Die LA1-API kann eigene manuelle Nachweise und Schulnotenverweise anlegen, paginiert lesen und löschen. Die vier neuen Tabellen trennen gemeinsam lesbare Mathematik-Themen, Abhängigkeiten und Aufgaben von privaten Ergebnissen. Die zwei lokalen Migrationen sind `20261129131511_learning_analytics_foundation.sql` und `20261129131825_reject_non_evidence_grades.sql`. Die zweite Migration schärft die Herkunftsprüfung, ohne eine bereits angewendete Migration umzuschreiben.

Diagnose und KI-Tutor verwenden denselben Nachweisdatensatz und einen separaten V1-Serververtrag. Die Integrationstests prüfen beide Quellen mit einem lokalen Testadapter. Die Statistikseite zeigt weiterhin Demo-Daten und die UI enthält keine Analytics-Erfassung. Ein unabhängiges KI-Review führte zu einer separaten serverseitigen Scoring-Bestätigung, einem Ausschluss künstlicher Notenquellen, expliziten API-Antwortfeldern sowie einer Grenzprüfung bei der UTC-Normalisierung. Menschliches Review steht aus.

## Prüfungen

| Prüfung | Nachweis |
| --- | --- |
| Baseline auf aktuellem `main` | 113 Fach- und Frontend-Tests, Lint, Typecheck und beide Builds bestanden |
| LA1-Stand | 130 Fach- und Frontend-Tests, davon 17 neue Vertragstests. Lint, Typecheck, Entwicklungs- und Produktionsbuild bestanden |
| Backend und Starter | 26 HTTP-Tests und 14 Infrastrukturtests bestanden |
| Browser an lokaler Produktionsvorschau | 12 Desktop- und Mobilprüfungen bestanden, einschließlich Offline-Isolation und gesperrter Altpfade |
| Lokale Migration und SQL | Beide LA1-Versionen in der lokalen Migrationstabelle. Zwölf Tabellen mit RLS, sieben Themen, zwei Abhängigkeiten und zwei Aufgaben. SQL-Lint und Security Advisors ohne Befund bei der geprüften Schwelle |
| Echte lokale Datenbank | 29 von 29 gezählten Fällen bestanden, inklusive drei LA1-Untertests, echter Registrierung und Anmeldung, Kontotrennung, paralleler Ereigniswiederholung, Löschung und echtem Tokenablauf nach rund 332 Sekunden |

Die LA1-Tests verwendeten normale Nutzer-JWTs für Zugriffskontrollen und bestätigten nach der Kontoentfernung auch die physische Löschung der erzeugten Leistungsnachweise.

## Final Quality Gate

`origin/main` blieb bei `a033b4b`. Das unabhängige Abschlussreview bestätigte, dass eine erst nach Erfassung als simuliert oder fachfremd eingestufte Note weiterhin über die API erschien. Der Regressionstest wies den Fehler vor der Korrektur nach. Die additive Migration `20261129133136_validate_current_learning_evidence.sql` filtert aktuelle API-Nachweise unter den Berechtigungen des Aufrufers und gleicht die UTC-Jahresgrenze der Datenbank an den HTTP-Vertrag an. Ein ungültiger eigener Verweis bleibt löschbar.

Die Live-Account-Browsersuite bestand alle drei Fälle mit der LA1-Arbeitskopie: Desktop, Mobil und Registrierung über die echte lokale Auth-API. Nach der Korrektur bestanden alle zwölf gezählten Fälle des betroffenen echten HTTP-/Datenbanklaufs. Sie decken auch anonyme und fremde Zugriffe auf die Leseansicht, Quellenänderungen, Wiederholungen und Löschung ab. SQL-Lint und Security Advisors meldeten erneut keine Befunde bei der geprüften Schwelle. Der unveränderte Tokenablauftest und die übrigen Regressionen stützen sich auf die oben belegten Läufe.

Menschliche Reviews, echte Tutor-Anbindung und fachliche Validierung der Mathematik-Taxonomie stehen aus. Alle Migrationen wurden ausschließlich lokal angewendet.

## Voraussetzungen für LA2

- Projektinitiator und Icaro bestätigen Ereignis- und Fachzuordnung sowie eine vorläufige Mathematik-Taxonomie. Vor Katalogerweiterung Zyklusprüfung und Fachreview ergänzen.
- Icaro und Projektinitiator vereinbaren, welche Tutor-Ergebnisse aus überprüfter Serverlogik stammen, wie die Schreibberechtigung eng begrenzt wird und wie der Tutor den eigenen Lernstand lesen darf. Der aktuelle Adapter ist auf lokale Tests beschränkt.
- Team entscheidet, welche Belege bei der ersten deterministischen Auswertung gelten. Korrigierte Noten müssen am Original geprüft werden. Testdaten sind keine pädagogische Validierung.
- Vor personenbezogenem Einsatz Zugriff, freiwillige Teilnahme, Zweckbindung, Retention, Lösch- und Wiederherstellungsabläufe und Datenflüsse prüfen. Kitaday stimmt eine spätere verständliche und zugängliche Anzeige ab.

## Lokale Vorschau öffnen

Der Ordner auf diesem PC ist `C:\Users\crist\OneDrive\Documents\ChatGPT\Lernpilot projekt\lernpilot-integration`. Der Browser zeigt die bekannte LernPilot-Oberfläche. LA1 ist über die lokale API und die automatisierten Prüfungen nachvollziehbar.

1. Windows PowerShell öffnen und `cd "C:\Users\crist\OneDrive\Documents\ChatGPT\Lernpilot projekt\lernpilot-integration"` ausführen.
2. Nur für die Offline-Demo `npm run dev` ausführen. Danach im Browser [Landingpage](http://127.0.0.1:5174/), [Dashboard](http://127.0.0.1:5174/demo), [Noten](http://127.0.0.1:5174/notas) oder [Statistik](http://127.0.0.1:5174/estatisticas) öffnen. Zum Beenden im Terminal Strg+C drücken.
3. Für Testkonten die Offline-Demo im selbst gestarteten Terminal mit Strg+C beenden. In Windows Docker Desktop öffnen und auf die laufende Engine warten. Vorhandene lokale Konfiguration und Images weiterverwenden. Details stehen in der [Core-Startanleitung](../START_HERE.md#lokale-anwendung-mit-benutzerkonten).
4. In der ersten PowerShell im Integrationsordner die folgenden Befehle ausführen. Bei einem bereits laufenden eigenen API-Prozess zuerst in dessen Terminal Strg+C drücken.

   ```powershell
   $env:LERNPILOT_DOCKER_EXECUTABLE = "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin\docker.exe"
   npm run supabase:start
   node scripts/local-supabase.ts migration up
   npm run dev:api
   ```

5. In der zweiten PowerShell den Frontend-Server starten und beide Terminals geöffnet lassen.

   ```powershell
   cd "C:\Users\crist\OneDrive\Documents\ChatGPT\Lernpilot projekt\lernpilot-integration"
   $env:LERNPILOT_LOCAL_API = '1'
   npm run dev
   ```

6. Im Browser [Registrierung](http://127.0.0.1:5174/register) oder [Login](http://127.0.0.1:5174/login) öffnen. Für die Registrierung eine fiktive Adresse wie `mein-test@example.test` und ein nur dafür verwendetes Passwort mit mindestens zwölf Zeichen wählen.
7. Für die echten Analytics- und Core-Zugriffstests im gleichen Ordner bei laufendem lokalem Stack `npm run test:database` ausführen. Zur Beendigung beide selbst gestarteten App-Terminals mit Strg+C beenden. `npm run supabase:stop` stoppt den lokalen Stack, falls er danach nicht mehr gebraucht wird.
