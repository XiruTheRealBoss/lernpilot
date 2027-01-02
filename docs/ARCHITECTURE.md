# LernPilot Architektur

Stand: 11. Dezember 2026. React/Vite bleibt; keine Next.js-Migration.

## Entscheidung und Nachweis

Der Projektinitiator bestätigt menschliches Phase-1-Review, Supabase/PostgreSQL und Agenda-Zusammenführung. Dies sind seine Angaben; Namen oder zusätzliche Reviewnachweise werden nicht erfunden. Die neue kombinierte Änderung benötigt ihr eigenes Teamreview.

Gemeinsamer Stand ist seit dem 11. Dezember 2026 `main` (PR #11 „Konsolidierung“: Learning Analytics LA1/LA2.1, Notenverwaltung NC1, einheitliches Design, Sitzungsreparatur Q3). Der frühere Branch `feat/integration-core-infrastructure` ist darin enthalten.

React 18, Vite, TypeScript, Tailwind, Motion und Zustand bleiben. Neu: kleiner nativer Node-HTTP-Server, Supabase SDK und gemeinsame Zod-Verträge. Native HTTP vermeidet für diesen Referenzablauf ein weiteres Framework. Gemeinsames Repository mit Modulgrenzen, keine Microservices. Lokaler Supabase-/Auth-/RLS-Betrieb ist durch echte Datenbank-, API- und Browserprüfungen bestätigt. Dies ist keine Produktionsfreigabe. Aktuelle Ergebnisse: PHASE2_REPORT.md und VALIDATION.md.

## Getrennte Einstiege und Datenfluss

`/` lädt die Landingpage, `/demo` zeigt eine kurze Einführung und lädt danach die Offline-Demo mit unterer Navigationsleiste (fünf Bereiche); die bekannten Demo-Unterseiten bleiben erreichbar, und `/login`, `/register` sowie `/account` laden denselben Account-Client. `/forgot-password` und `/reset-password` laden die getrennte Passwort-Wiederherstellung, `/confirm-email` die E-Mail-Bestätigung, beide ohne Kontodaten. Die gemeinsame Darstellung in `src/design/` besitzt weder Sitzungen noch Provider-Integrationen. Datenzugriff und fachliche Zuständigkeiten bleiben bei den jeweiligen Core-Modulen. [Integrationsentscheidungen](UNIFIED_DESIGN_REPORT.md)

- /?demo → App → Home/Kalender/Prüfungen/Lehrkräfte/Notendemo → isolierter lokaler Speicher demo-a oder demo-b.
- /account → separat geladenes Account-Frontend → same-origin /api/v1 → Node-Server → Supabase Auth/Data API mit Nutzer-JWT → PostgreSQL/RLS.

Der Demo-Einstieg lädt kein Account-Modul und ruft keine neue API auf. Demo-Profile sind keine Benutzerkonten. Die Account-Ansicht importiert keine Demo-Stores. Supabase-SDK gehört ausschließlich auf den Server. Der Browser erhält eine undurchsichtige HttpOnly-Sitzungskennung; Provider-Tokens bleiben im Server-Arbeitsspeicher.

Der API-Proxy ist standardmäßig aus; nur LERNPILOT_LOCAL_API=1 aktiviert /api/v1 zum festen Loopback-Ziel. Alte Lyceum-APIs bleiben 410. Google/Lyceum/Apple bleiben gesperrt. Kein Cloud- oder Produktionsbetrieb.

## Modulgrenzen

| Bereich | Aufgabe |
| --- | --- |
| src/components/Home | Neue Home-Darstellung auf vorhandenen Aufgaben-/Datumsregeln |
| src/components/Agenda | Wiederverwendete TaskRow, Kalender und Fristuhr; bestehende Regressionen |
| src/modules/school-hub | Fachregeln für Icaros Aufgaben und Kalender |
| src/modules/grades | Notenengine, Notenverwaltung (NC1) und fiktive Demo des Projektinitiators |
| src/modules/analytics | Learning Analytics (Themen, Abhängigkeiten, Lernnachweise) |
| src/modules/account | Separater lokaler Anmelde-/Aufgaben-Referenzablauf |
| src/shared/contracts | Zod-Eingaben, DTOs, Antwortverträge |
| server | HTTP, Identität, Sitzungen und Datenzugriff mit Nutzer-JWT |
| supabase | Versionierte Migration, Constraints, RLS, Konfiguration |
| tests/database | Echte lokale A/B/anon-Tests, getrennt von Mocktests |
| scripts/seed-local.ts | Explizite synthetische Konten/Beispieldaten |

Alte Dashboard-Komponenten bleiben für bestehende Regressionen erhalten. Hauptansicht ist Home; Ankündigungen verwenden die bisherige sichere Komponente. Prüfungen, Lehrkraftprofile und Notendemo bleiben vorhanden.

## Datenmodell

Vierzehn private Tabellen. Kern: profiles, subjects, school_periods, grade_entries, tasks, calendar_events, exams, user_settings. Learning Analytics: learning_topics, topic_dependencies, learning_evidence. Notenverwaltung: grading_profiles, grade_targets, assessment_items. Migrationen in `supabase/migrations/`. Keine Schul-/Mandantenverwaltung ohne aktuellen Bedarf. Eigentümerpaar-Fremdschlüssel verhindern Verweise auf fremde Fächer/Zeiträume. Profile benötigen keine Klasse oder Schuladresse.

Reine Schul-/Noten-/Prüfungstage verwenden date, Aufgabenfristen/Kalenderzeitpunkte timestamptz, Zeitzonen sind explizit. Notenherkunft unterscheidet manuell/importiert/berechnet/simuliert. Das Schema bestätigt keine Schulformel. [Details](DATABASE_SCHEMA.md).

## Sitzungen und Referenz-API

Supabase übernimmt Registrierung/Passwortprüfung. Nur fiktive .test-Adressen. Keine eigene Passwortkryptografie. Serverseitige Sitzungen: Rotation bei Login, 8 Stunden absolut, 30 Minuten inaktiv, serialisierte Token-Erneuerung, begrenzter Store im Arbeitsspeicher mit verschlüsselter lokaler Datei für Neustarts. Mehrinstanzbetrieb ist noch ungeeignet.

Mutationen verlangen erlaubte Origin und CSRF. Task-Lesen mit übermitteltem CSRF-Token bindet die Ansicht an die aktuelle Sitzung. Kontowechsel oder Abmeldung in anderen Tabs verwirft alte UI-Daten sofort; Sitzungsprüfungen verlängern die Inaktivitätsfrist nicht. Gewöhnliche Datenzugriffe erhalten Nutzer-JWT und öffentlichen Schlüssel bis zur Datenbank. Zusätzliche RLS-Sitzungsprüfung weist widerrufene JWTs zurück; durch echte Logout- und direkte Data-API-Tests bestätigt.

Referenz: eigene Aufgabe erstellen, lesen, erledigen, löschen. Dazu kommen die Fach-APIs für Learning Analytics und Notenverwaltung. Größen-/Mengenlimits, Timeouts, lokaler Rate-Limiter, datensparsame Logs sind implementiert; kein verteilter Produktionsbetrieb.

## Team und Abschlussgrenze

Projektinitiator: Noten/Lyceum/PDF/Prüfungsgenerator. Icaro: School Hub/Google/Apple/Tutor. Beide: Analytics. Kitaday: Designsystem/UI. Gemeinsame Verträge, DB, Identität und Sicherheit: alle. Gmail ausgeschlossen.

Phase 2 ist erst nach echtem Containerbetrieb, Migration, Auth, A/B-/anon-RLS und API-Datenfluss abgeschlossen. Vor Echtdaten fehlen zusätzlich Datenschutzfreigaben, Aufbewahrung/Löschung, Backup/Restore, produktive Sitzungen, HTTPS, Betrieb und Vorfallprozess. [Prüfstatus](VALIDATION.md), [Startanleitung](START_HERE.md).
