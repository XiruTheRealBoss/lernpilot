# Übergabe Noten-Center an Kitaday

Das Account-Noten-Center ist eine funktionale Zwischenlösung. Kitadays visuelle Abnahme steht aus und wurde noch nicht bestanden. Die Oberfläche verwendet React, TypeScript und das bestehende Designsystem.

## Aufbau und Gestaltung

- `src/modules/grades/GradeCenter.tsx` verbindet Auswahl, Berechnung und Notenliste.
- `src/modules/grades/GradeCenterForms.tsx` enthält Fächer, Perioden, Profile und Notenformulare.
- `src/modules/account/LocalAccountApp.tsx` und `client.ts` verbinden Navigation, Sitzung und API.
- `src/modules/grades/GradeDemo.tsx` ist die eigenständige Offline-Demo mit fiktiven Daten.

Kitaday kann Fächerübersicht, Fachdetails, Noteneingabe, Kategorien, Gewichtungen, Navigation, responsive Darstellung, Animationen sowie Lade-, Fehler- und Leerzustände gestalten. Tastaturbedienung und reduzierte Bewegung berücksichtigen. Zukünftige Bereiche für Simulator, Zielnoten, Schulportal und PDF können im Design vorgesehen werden. Ihre Funktionen sind gesonderte Arbeitspakete.

## Gemeinsame Verträge

`src/shared/contracts/grading.ts` definiert TypeScript-Typen und Zod-Prüfungen. Die bestehende Account-Sitzung schützt die API. `server/grading/gateway.ts` nutzt die Identität aus der Sitzung und die Datenbank-RLS. Die gemeinsame Engine `src/modules/grades/engine.ts` berechnet über `calculateGrading` Profile, Kategorie- und Einzelgewichte, Vollständigkeit und vorläufige Ergebnisse. Unbekannte und ausstehende Werte bleiben von Nullnoten unterscheidbar.

| API | Zweck |
| --- | --- |
| `GET /api/v1/grades/catalog` | Eigene Fächer und Perioden |
| `POST /api/v1/grades/subjects`, `PATCH /api/v1/grades/subjects/{id}` | Fach anlegen, ändern, archivieren oder wiederherstellen |
| `POST /api/v1/grades/periods`, `PATCH /api/v1/grades/periods/{id}` | Zeitraum verwalten |
| `GET /api/v1/grades?subjectId=…&periodId=…` | Eigene Noten, Profile und Berechnung |
| `POST /api/v1/grades/profiles` | Neue Profilrevision |
| `GET /api/v1/grades/target?subjectId=…&periodId=…`, `POST /api/v1/grades/target` | Eigenes Ziel lesen, speichern oder mit `target: null` entfernen |
| `POST /api/v1/grades`, `PATCH /api/v1/grades/{id}`, `DELETE /api/v1/grades/{id}` | Eigene Noten verwalten |

Fach- und Zeitraumdaten liegen in `subjects` und `school_periods`, Noten in `grade_entries`, Profilrevisionen in `grading_profiles`. Kategorien und Regeln sind Bestandteil der Profile. LA1 verweist über stabile Noten-IDs auf Schulnoten. API-Verträge, Berechnungslogik, Authentifizierung, RLS und Migrationen vor Änderungen gemeinsam mit Projektinitiator und Icaro abstimmen. Details stehen in `GRADING_ARCHITECTURE.md` und `NC1_REPORT.md`.

## Lokal starten und prüfen

Die vollständige Windows-Anleitung für Docker, lokale Supabase, API und Frontend steht in `NC1_REPORT.md` unter „Lokale Vorschau öffnen“. Anschließend `http://127.0.0.1:5174/account/grades` öffnen und ein fiktives Testkonto verwenden. `/notas` öffnet die getrennte Offline-Demo. Keine echten Schülerdaten verwenden.

Die vorhandenen Prüfungen umfassen `npm test`, `npm run test:server`, `npm run test:database` und `npm run test:browser:local`, dazu Lint, Typecheck und Build. Tatsächliche Ergebnisse und Voraussetzungen stehen im NC1-Bericht.

## Parallele Arbeit

Nach menschlichem Review und Integration von LA1, LA2.1 und NC1 können beide Personen vom dann aktuellen `main` starten. Vorgesehen sind `feat/grade-center-redesign` für Kitaday und `feat/grade-simulator` für den Projektinitiator. Kitaday verantwortet Gestaltung und Bedienung, der Projektinitiator Simulator und Zielnotenberechnung. Gemeinsame Komponenten, Schnittstellen und Engine-Änderungen vorher gemeinsam abstimmen und kleine Pull Requests gegen denselben aktualisierten Stand erstellen. Die echten Portal-, PDF- und Simulatorfunktionen stehen noch aus.
