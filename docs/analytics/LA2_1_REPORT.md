# LA2.1 Abschlussbericht

Stand 29. November 2026. Der lokale Branch `feat/shared-grading-foundation` basiert auf `f066774b42c53ecc0634571cc2b22ca5a2cda4e8`. Beim Abgleich war [LA1-PR #4](https://github.com/XiruTheRealBoss/lernpilot/pull/4) offen und `origin/main` stand auf `a033b4b`. `design-site` stand auf `51ea088` mit neuen Fortschrittsansichten im separaten Ordner `site/`. Die Änderungen überschneiden sich nicht auf Dateiebene. Die Verbindung einer späteren Oberfläche mit den gemeinsamen Verträgen ist Teamarbeit. Ein gestapelter PR würde vor der Aufnahme von LA1 auf `feat/learning-analytics-foundation` zielen. Nach Aufnahme von LA1 wird die Basis gegen `main` geprüft. Die Änderungen liegen uncommittet auf dem neuen lokalen Branch.

Die gemeinsame Engine berechnet fach- und periodenspezifische Profile im Kategorien- und Direktmodus. Sie unterscheidet 0 von ausstehenden Ergebnissen, validiert Notenskalen und Gewichte und gibt die Vollständigkeit an. Der geschützte Fach-/Periodenabruf ist der künftige gemeinsame Leseweg für Noten-Center und Learning Analytics. Er verwendet die bestehende Core-Sitzung, Nutzer-JWT, RLS, Fächer, Schulperioden und `grade_entries.weight`. LA1 bleibt mit stabilen Noten-IDs kompatibel. Die bisherige Noten-Demo verwendet weiterhin ihre Legacy-Funktionen.

| Dateien | Änderung |
| --- | --- |
| `src/modules/grades/engine.ts`, `configured-grading.test.ts` | Gemeinsame deterministische Profilberechnung und Fachtests |
| `src/shared/contracts/grading.ts`, `school-portal.ts` | Typisierte Zod-Verträge für Noten, Profile und Import V1 |
| `server/grading/gateway.ts`, `portal-import.ts` | Berechtigter Datenzugriff sowie fiktive Normalisierung und Zuordnung |
| `server/app.ts`, `server/index.ts`, `server/supabase-gateway.ts` | Routen an bestehender Auth- und Supabase-Grenze |
| `tests/server/grading-import.test.ts`, `tests/database/api-flow.test.ts` | Importkonflikte, echte RLS und LA1-Kompatibilität |
| `supabase/migrations/20261129211545_shared_grading_foundation.sql` | Profilversionen, Notenfelder, Besitzgrenzen und gemeinsame Leseanfrage |
| `supabase/migrations/20261129212604_grading_override_provenance.sql` | Konfliktbasis persönlicher Werte und expliziter Typ im SQL-Validator |

Beide neuen Migrationen sind auf der lokalen Testdatenbank angewendet. Das unabhängige KI-Review führte zu einer manuellen Korrekturfunktion, die LA1-Referenzen erhält, sowie zur Angleichung der Kategorie-UUIDs zwischen Zod und PostgreSQL. Historische Abfragen sind als Berechnung mit aktuellen Noten unter älteren Regeln beschrieben. Die fiktive Importprüfung ist mit der lokalen Datenbank verbunden und verifiziert ausgewählte Korrekturen mit stabiler ID.

| Prüfung | Ergebnis |
| --- | --- |
| LA1-Basis vor Änderungen | 55 gezielte Tests für Legacy-Engine und LA1-Verträge bestanden |
| Fachlogik | 70 Tests bestanden, einschließlich bestehender Noten-Demo, neuer Profilberechnungen und LA1-Verträge |
| Server und Import | 30 Tests bestanden |
| Echte lokale HTTP-/Datenbankprüfung | 13 gezählte Fälle bestanden. Darunter Fremd- und Gastzugriffe, Zuordnung, Originalschutz, Seed aus normalisiertem Fixture, Wiederholung, Korrektur, Konflikt, Rücksetzung, Löschung, LA1 und Core |
| Browser gegen lokale Produktionsvorschau | Vier gezielte Desktop- und Mobilfälle für Offline-Einstiege, Noten-Demo und Account-Einstieg bestanden |
| Qualität | Lint, Typecheck, Produktionsbuild und `git diff --check` bestanden. SQL-Lint und Security Advisors ohne Befund bei geprüfter Schwelle |

Die importierten Datensätze stammen ausschließlich aus fiktiven Paketen. Das Projekt enthält keinen Laufzeitimportdienst. Der Test der Datenbankpersistenz beschränkt sich auf den lokalen Fixture-Ablauf. Es gibt weder eine fachlich bestätigte Schulregel noch bestätigte Lyceum-Felder. Die Entscheidung über einen dauerhaft transaktionalen Import inklusive Mapping, Löschsignalen und Skalensprüngen bleibt Teil der späteren Portal-Anbindung. Die Noten-API eignet sich für lokale Entwicklung mit Testkonten. Verantwortliche müssen Aufbewahrung, Profilverlaufs-Löschung und Backups vor Echtdaten klären.

Für LA2.2 stehen das menschliche Review der gemeinsamen Verträge durch Projektinitiator und Icaro, die Abstimmung des Noten-Centers mit Kitaday und die Entscheidung über zulässige Belege aus. Die vorläufige Mathematik-Taxonomie und die echte Tutor-Anbindung bleiben offene Punkte aus LA1. Performance Analytics verwendet künftig den gemeinsamen Leseweg und die Ergebnisse der Noten-Engine. Eine Zusammenführung der Quellen erfordert fachlich bestätigte Kriterien.

## Lokal öffnen

1. PowerShell öffnen und in den Ordner `C:\Users\crist\OneDrive\Documents\ChatGPT\Lernpilot projekt\lernpilot-integration` wechseln.
2. `npm run dev` ausführen und die [Noten-Demo](http://127.0.0.1:5174/notas) öffnen. Im Terminal beendet Strg+C die Demo.
3. Für die neue API den Konto-Start mit vorhandenen lokalen Diensten verwenden. Die [Core-Startanleitung](../START_HERE.md#lokale-anwendung-mit-benutzerkonten) erläutert Datenbank, API und Webserver. Die neue Engine ist über den geschützten Noten-Endpunkt und die Tests prüfbar. Die sichtbare Noten-Demo zeigt weiterhin das fiktive Legacy-Beispiel.

Fachdetails stehen in [Architektur und API](../grades/GRADING_ARCHITECTURE.md), [Profilmodell](../grades/GRADING_PROFILE_MODEL.md), [Berechnung](../grades/GRADING_CALCULATIONS.md), [Importvertrag](../grades/SCHOOL_PORTAL_IMPORT_CONTRACT.md) und [Regeln für persönliche Änderungen](../grades/MANUAL_OVERRIDE_POLICY.md).
