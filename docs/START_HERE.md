# LernPilot Schritt für Schritt öffnen

Stand: 11. Dezember 2026, Stand `main`. Die gemeinsame Anwendung enthält die Landingpage, die Offline-Demo mit Einführung und den lokalen Account-Bereich. Der Pfad `$env:USERPROFILE\Documents\lernpilot` steht für den eigenen Clone-Ordner, siehe [Ersteinrichtung](TEAM_DEVELOPMENT.md). Ausschließlich erfundene Daten verwenden. Die [Integrationsprüfung](UNIFIED_DESIGN_REPORT.md) beschreibt die verfügbaren Funktionen.

## Home-Demo ohne Konto

1. Windows-Taste drücken, PowerShell suchen und normal öffnen.
2. Ausführen:

```powershell
cd "$env:USERPROFILE\Documents\lernpilot"
npm run dev
```

3. Terminal offen lassen und http://127.0.0.1:5174/ im Browser öffnen. Die Landingpage bietet den Einstieg in die Offline-Demo. Der direkte Demo-Einstieg ist http://127.0.0.1:5174/demo. Der bisherige Einstieg http://127.0.0.1:5174/?demo funktioniert weiterhin.
4. Demo A/B sind getrennte lokale Profile, keine Benutzerkonten. Docker/Supabase sind hierfür nicht nötig.
5. Beenden: Strg+C im Terminal drücken, Browser-Tab schließen.

## Lokale Anwendung mit Benutzerkonten

Voraussetzung ist die einmalige [Ersteinrichtung](TEAM_DEVELOPMENT.md) (Node 24/npm 11, Projektpakete, WSL 2, Docker, Supabase-Images, `.env.local`). Was schon eingerichtet ist, nicht erneut installieren oder herunterladen. `.env.local` nicht überschreiben und keine Schlüssel in den Chat kopieren.

1. Docker Desktop über das Windows-Startmenü öffnen. Warten, bis die Engine läuft. Keine Cloud-Anmeldung oder kostenpflichtigen Funktionen aktivieren.
2. PowerShell öffnen und ausführen:

```powershell
cd "$env:USERPROFILE\Documents\lernpilot"
$env:LERNPILOT_DOCKER_EXECUTABLE = "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin\docker.exe"
npm run supabase:start
npm run supabase:status
```

3. Der lokale Starter prüft die Portbindungen. Bei Fehlern nicht auf direkten CLI-Start ausweichen; siehe [Infrastruktur](LOCAL_INFRASTRUCTURE_SETUP.md). Ausstehende Migrationen nur wie in der Ersteinrichtung beschrieben anwenden. Kein db reset ausführen.
4. Im selben Terminal den API-Server starten und offen lassen:

```powershell
npm run dev:api
```

Ist etwas abgestürzt, zeigt `npm run errors` die Fehler der letzten 14 Tage mit der Stelle im Code.

5. Zweites PowerShell-Terminal öffnen:

```powershell
cd "$env:USERPROFILE\Documents\lernpilot"
$env:LERNPILOT_LOCAL_API = '1'
npm run dev
```

   Nachrichten aus „Falar com a equipe“ zeigt `npm run feedback`. Eine davon löschen: `npm run feedback -- delete ID`.

6. http://127.0.0.1:5174/login öffnen. `/account` bleibt ein gleichwertiger Einstieg. Für die direkte Registrierung http://127.0.0.1:5174/register öffnen. Dort eine erfundene Adresse wie mein-test@example.test eingeben und wählen, wer das Konto erlaubt, danach den Link in der E-Mail im lokalen Postfach http://127.0.0.1:54324 öffnen, ein neues Passwort mit mindestens zwölf Zeichen festlegen und **Ativar conta** wählen. Erst dann ist die Anmeldung möglich. Keine Schuladresse oder andernorts verwendeten Passwörter verwenden. Beschriftungen sind derzeit portugiesisch.
7. Anmelden, Aufgaben erstellen, erledigen und löschen. Über die Oberfläche abmelden. Automatische Testkonten werden nach den Prüfungen gelöscht und sind keine nutzbaren Demo-Zugänge.
8. Passwort vergessen testen: auf der Login-Seite **Esqueci minha senha** wählen und die `.test`-Adresse eines vorhandenen Kontos eingeben. Die E-Mail erscheint im lokalen Postfach http://127.0.0.1:54324. Nach einer Änderung an `supabase/config.jsonc` oder `supabase/templates/` den Stack vorher mit `npm run supabase:stop` und `npm run supabase:start` neu starten.
9. Beenden: in beiden Server-Terminals Strg+C drücken. Im Clone-Ordner anschließend:

```powershell
npm run supabase:stop
```

10. Das stoppt den Stack ohne Datenreset. Optional Docker Desktop über dessen Menü beenden. Kein wsl --shutdown nötig.

Bei belegten Ports nur selbst gestartete alte LernPilot-Server mit Strg+C beenden. Keine fremden Prozesse schließen. Fehlende Pakete oder Images erfordern vor neuen Installationen/Downloads erneut ausdrückliche Zustimmung. Ein API-Neustart beendet die im Arbeitsspeicher gehaltenen Anwendungssitzungen; danach erneut anmelden.

Wenn Port 5174 bereits belegt ist, kann die gemeinsame App auf 5176 starten. Im API-Terminal vor `npm run dev:api` zusätzlich `$env:LERNPILOT_FRONTEND_ORIGIN = 'http://127.0.0.1:5176'` setzen. Im Frontend-Terminal statt `npm run dev` den Befehl `npm run dev -- --port 5176` ausführen. Die Browser-Adressen verwenden dann ebenfalls Port 5176.

## Produktionsvorschau der Demo

1. PowerShell öffnen und in den Clone-Ordner wechseln.
2. npm run build ausführen, anschließend npm run preview.
3. http://127.0.0.1:4174/?demo öffnen.
4. Beenden mit Strg+C. Dies veröffentlicht nichts und ist kein eingerichteter Account-Produktionsbetrieb.

## Prüfungen wiederholen

Im Clone-Ordner: npm run check, npm run test:server, npm run test:infrastructure und npm run test:e2e. Mit laufender Supabase-Umgebung zusätzlich npm run test:database; echter Tokenablauf benötigt rund fünfeinhalb Minuten. Mit laufender API und Frontend zusätzlich npm run test:browser:local. Teststarter lesen lokale Schlüssel nur in den Prozessspeicher. Keine privilegierten Schlüssel manuell eintragen.

Auf einem anderen Computer sind Installationen und .env.local nicht automatisch vorhanden. Erst Voraussetzungen und Freigaben prüfen. Keine geheimen Dateien oder Docker-Datenverzeichnisse ins Repository kopieren.

## Erster Start auf einem anderen Rechner

Pakete und `.env.local` sind auf jedem Rechner einzeln einzurichten: siehe [Ersteinrichtung und Modulabstimmung](TEAM_DEVELOPMENT.md). Keine vorhandene .env.local überschreiben oder zwischen Rechnern teilen.

## Ohne Internet ausprobieren

Der Service Worker gehört nur zum gebauten Stand, nicht zu `npm run dev`. Zum Ausprobieren `npm run build` und danach `npm run preview` starten, die angezeigte Adresse mit `/demo` öffnen, den Server mit Strg+C beenden und die Seite neu laden. Für ein Konto zusätzlich `LERNPILOT_LOCAL_API=1` setzen und unter „Minha conta“ die Kopie einschalten.
