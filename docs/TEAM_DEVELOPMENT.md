# Gemeinsame Entwicklungsgrundlage

Stand: 11. Dezember 2026. Gemeinsame Basis ist `main` auf GitHub (seit PR #11 „Konsolidierung“). Keine Produktionsfreigabe. Ausschließlich fiktive Daten.

## Modulverantwortung

| Person | Unabhängig bearbeitbarer Bereich | Gemeinsame Abstimmung nötig |
| --- | --- | --- |
| Projektinitiator | src/modules/grades, exam-generator; später erlaubter Lyceum-Adapter und PDF | Schulregeln, Fach-/Zeitraumverträge, Schema/RLS |
| Icaro | src/modules/school-hub, ai-tutor; später erlaubte externe Adapter | Aufgaben-/Kalenderverträge, Identität, Datenweitergabe |
| Kitaday | src/components/Home, gemeinsame UI, Styling/Designsystem | App-Einstiege, gemeinsam verwendete Komponenten, Barrierefreiheit |
| Projektinitiator + Icaro | src/modules/analytics | Ereignismodell, Einwilligung, Datensparsamkeit |
| Alle | src/shared/contracts, server, supabase, scripts und AGENTS.md | Gegenseitiges Review erforderlich |

Fachregeln nicht in Home oder API-Handler duplizieren. Browser und Server verwenden dieselben Zod-Verträge aus src/shared/contracts. Demo-Stores niemals als Authentifizierung nutzen; reguläre DB-Aufrufe behalten den Nutzer-JWT und RLS. Keine zweite Anmeldung pro Modul. src/App.tsx, src/types/index.ts und hooks/useStudy.ts sind weitere gemeinsame Konfliktschwerpunkte.

Modulgrenzen sind derzeit Konvention, nicht durch vollständige Importregeln erzwungen. Die bestehende Struktur ermöglicht getrennte Arbeit mit koordinierten gemeinsamen Schnittstellen; sie garantiert keine konfliktfreien parallelen Änderungen. Keine große Umstrukturierung nötig. Einige Modulordner sind ausdrücklich nur vorbereitete Grenzen, keine fertigen PDF-/KI-/Integrationsfunktionen. Gmail bleibt ausgeschlossen.

## Frische Windows-Arbeitskopie: einmalige Einrichtung

Diese Schritte sind eine Anleitung für Icaro/Kitaday, keine bereits ausgeführte Installation auf ihren Rechnern. Vor jeder Installation, Image-Download, Systemänderung oder Neustart erst ausdrücklich zustimmen. Auf dem bereits eingerichteten PC nichts erneut installieren.

1. Node 24/npm 11, Git, WSL 2 und Docker Desktop mit Linux-Containern sowie den vorhandenen Windows-.NET-C#-Compiler prüfen. Fehlende Voraussetzungen anhand [LOCAL_INFRASTRUCTURE_SETUP](LOCAL_INFRASTRUCTURE_SETUP.md) getrennt genehmigen und einrichten. macOS/Linux sind mit dem Windowsstarter nicht abgenommen.
2. Eine normale PowerShell öffnen. Einen eigenen Entwicklungsordner wählen, beispielsweise:

```powershell
cd "$env:USERPROFILE\Documents"
git clone https://github.com/XiruTheRealBoss/lernpilot.git lernpilot
cd lernpilot
node --version
npm --version
```

   Zeilenenden regelt `.gitattributes`: Textdateien kommen auf jedem System mit LF an, unabhängig von `core.autocrlf`. **Bestehender Klon von vor dem 11. Dezember 2026:** Er behält alte CRLF-Dateien, bis sie neu ausgecheckt werden. Einmalig, nachdem eigene Änderungen committet sind, im Clone-Ordner ausführen: `git rm -r --cached -q .` und danach `git reset --hard`. Alternativ neu klonen.

3. Nur nach eigener Installationsfreigabe `npm ci --ignore-scripts` ausführen. Dadurch werden die festgelegten Projektpakete installiert. Keine Abhängigkeiten spontan aktualisieren.
4. Docker Desktop öffnen und Engine-Bereitschaft abwarten. Installationspfad auswählen:

```powershell
$env:LERNPILOT_DOCKER_EXECUTABLE = "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin\docker.exe"
# Bei systemweiter Installation stattdessen:
# $env:LERNPILOT_DOCKER_EXECUTABLE = 'C:\Program Files\Docker\Docker\resources\bin\docker.exe'
```

5. Für eine wirklich neue Docker-Umgebung einmalig das projektspezifische Netzwerk erstellen, falls es noch nicht existiert:

```powershell
& $env:LERNPILOT_DOCKER_EXECUTABLE network inspect lernpilot-local
# Nur wenn es ausdrücklich als nicht vorhanden gemeldet wird:
& $env:LERNPILOT_DOCKER_EXECUTABLE network create -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 lernpilot-local
```

6. Vor dem ersten Image-Download Zustimmung erteilen. Dann npm run supabase:start ausführen. Der sichere Projektstarter erzwingt und prüft Loopback-Portbindungen. Nicht durch direkten CLI-Start umgehen. Keine fremden Docker-Netzwerke oder Container verändern.
7. Migrationsstand prüfen und ausschließlich ausstehende lokale Migrationen anwenden:

```powershell
node scripts/local-supabase.ts migration list
node scripts/local-supabase.ts migration up
```

Danach einmal die erfundenen Testdaten freischalten. Nur in der lokalen Testdatenbank ausführen:

```powershell
node scripts/local-supabase.ts db query --file tests/database/enable-fixtures.sql
```

8. Lokale API-Konfiguration erzeugen:

```powershell
node scripts/configure-local-api.ts
```

Der Helfer liest den lokalen Status ausschließlich in den Prozessspeicher und schreibt nur URL, öffentlichen Anon-Schlüssel und Frontend-Origin nach .env.local. Privilegierte Schlüssel werden verworfen und nichts ausgegeben. Vorhandene .env.local wird nicht überschrieben. Keine Schlüssel zwischen Teammitgliedern teilen und keine VITE_-Schlüsselvariablen verwenden. .env.local ist nicht in Git.

9. API und Frontend in zwei Terminals starten wie in [START_HERE](START_HERE.md). Auf dem eigenen Rechner jeweils im eigenen Clone-Ordner arbeiten. Account: http://127.0.0.1:5174/account; Demo: http://127.0.0.1:5174/?demo.
10. Nur fiktive .test-Konten erstellen. Tests: npm run check, npm run test:server, npm run test:infrastructure, npm run test:e2e; mit lokalem Stack npm run test:database und mit beiden App-Servern npm run test:browser:local.
11. Stoppen: Strg+C in den beiden App-Terminals; danach npm run supabase:stop. Kein db reset für normalen Start/Stop.

Die Ersteinrichtung auf fremden Rechnern ist noch nicht praktisch abgenommen. Quellcodearchiv-Restore und dieser bestehende Windows-PC ersetzen diesen Nachweis nicht.

## Parallel arbeiten

Seit dem 11. Dezember 2026 gibt es nur noch eine gemeinsame Version: `main`. Der Prototyp `site/` auf `design-site` wird nicht weiterentwickelt.

1. Vor jeder Aufgabe den aktuellen Stand holen: `git switch main` und `git pull`.
2. Pro Aufgabe einen eigenen kurzen Branch von `main` anlegen, z. B. `feat/notensimulation` oder `fix/kalender-zeitzone`.
3. Ein Thema pro Branch; lieber mehrere kleine PRs als einen großen. Nicht gleichzeitig dieselben Hotspot-Dateien bearbeiten (siehe oben).
4. Vor dem PR lokal prüfen: `npm run check`, `npm run test:server`, `npm run test:infrastructure`; bei Oberflächenänderungen zusätzlich `npm run test:e2e`.
5. PR gegen `main` öffnen: was sich ändert, wie man testet, was offen ist. Abhängigkeiten zu anderen PRs nennen.
6. Mindestens ein anderes Teammitglied reviewt. Design und UI: Kitaday. Sicherheit, Konten und Integrationen: Icaro. Noten: Projektinitiator.
7. Nach dem Review mit „Create a merge commit“ mergen (kein Squash), danach den Branch löschen.

KI-Agenten (Claude Code, Codex) arbeiten nach denselben Regeln auf eigenen Branches; Push und Merge nur mit Freigabe eines Menschen. Lokale Statusnotizen der Agenten gehören nicht ins Repository.

Neue Migrationen ausschließlich über node scripts/local-supabase.ts migration new NAME erzeugen. Keine bereits angewendete Migration umschreiben. Tabellenerweiterungen, DTO-Änderungen und RLS gemeinsam prüfen. Vor Merge mindestens ein anderes Teammitglied reviewen lassen; keine automatische Zusammenführung. Zugangsdaten, DB-Inhalte, node_modules, Builds und lokale Archive niemals committen.
