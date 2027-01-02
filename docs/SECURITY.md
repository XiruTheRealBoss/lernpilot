# Sicherheitsgrenzen der lokalen Phase 2

Stand: 27. November 2026. Nur fiktive lokale Entwicklung. Lokale Auth-/RLS-/API-Abnahme einschließlich echter Tokenablaufprüfung erfolgreich; keine Produktions- oder Rechtskonformitätsbehauptung.

## Erhaltene Grenzen

Google, Lyceum und Apple bleiben abgeschaltet. Alte Lyceum-APIs liefern 410 ohne Passwortverarbeitung. Offline-Demo ohne neue Auth-/Provideranfragen, externe Fonts/Frames oder aktive Materiallinks. Getrennte validierte Demo-Speicher, gezielte Löschung und Noten-/Formelvalidierung bleiben erhalten. Demo-Profile sind keine Zugriffskontrolle.

## Infrastruktur und Netz

WSL, Neustart, Docker und Supabase-Container wurden nach getrennten ausdrücklichen Freigaben eingerichtet. Docker-Installer: offizielle Prüfsumme und gültige Docker-Inc-Signatur bestätigt. Ein echter Linux-Container lief erfolgreich.

Fünf Supabase-Dienste veröffentlichen ausschließlich Loopback-Ports 54321/54322/54324. Ein projektgebundener Windows-/CLI-Proxy erzwingt explizite Hostbindungen; tatsächliche Docker-Bindungen werden kontrolliert. Keine Daemon-, BIOS- oder dauerhafte Windows-Speicherkonfiguration geändert. Keine neuen Schulverbindungen oder produktiven Cloudressourcen. Weitere Installationen/Systemänderungen/Neustarts bleiben freigabepflichtig.

Studio, Storage, Realtime, Edge Runtime und Analytics sind aus. 353,68 MiB Container-RAM in der abschließenden Stichprobe schließen WSL-/Docker-/Windows-Overhead aus und sind kein garantierter Maximalverbrauch.

## Identität, Sitzungen und API

- Supabase übernimmt Passwortprüfung, keine eigene Passwortkryptografie. Account-Oberfläche erlaubt nur fiktive .test-Adressen.
- Lesbare Tokens gibt es nur im begrenzten Server-Arbeitsspeicher. Browser erhält eine undurchsichtige HttpOnly-/SameSiteStrict-Kennung, keine JWTs im Browserstorage.
- Rotation bei Login, maximal acht Stunden, 30 Minuten Inaktivität, serialisierter Refresh.
- Ein Serverneustart meldet niemanden ab. Angemeldete Sitzungen stehen dafür in `~/.lernpilot/sessions-PORT.json` (Ort änderbar mit `LERNPILOT_SESSION_FILE`), außerhalb des Projekts, weil der Entwicklungsserver Projektdateien ausliefert. Tokens, E-Mail und CSRF-Code sind mit AES-256-GCM verschlüsselt. Der Schlüssel entsteht aus dem Cookie, das nur der Browser hat: Mit der Datei allein kann niemand Tokens lesen oder sich anmelden. Offen stehen nur Hashes von Cookie und Konto, Browserart, System und Zeiten.
- Beide Zeitgrenzen gelten über den Neustart hinweg. Die letzte Nutzung wird höchstens jede Minute gespeichert, eine Sitzung endet nach einem Absturz also bis zu eine Minute früher, nie später. Abgelaufene Einträge löscht der laufende Server jede Minute, sonst der nächste Start. Ist die Datei beschädigt oder nicht schreibbar, müssen sich alle neu anmelden; eine veraltete Datei wird gelöscht, damit keine beendete Sitzung zurückkommt.
- Wird ein Gerät abgemeldet, das sich seit dem Neustart nicht gemeldet hat, kann der Server Supabase nicht benachrichtigen. Die Tokens dieser Sitzung sind dann mit dem Eintrag vernichtet, nur ihr Datensatz bleibt bei Supabase bis zu dessen Ablauf.
- „Minha conta“ zeigt, wo das Konto offen ist, und meldet andere Geräte einzeln oder alle ab. Gespeichert werden nur Browserart, System und Zeiten, und nur solange die Sitzung lebt: keine vollständige Browserkennung, keine IP, kein Ort. Die Kennung in der Liste ist nicht das Cookie. Ohne erneute Passwortabfrage, weil Abmelden das Konto schützt.
- Origin/Host/CSRF und erwartete Nutzer-ID binden Aktionen an geprüfte Identität. Ein Nutzer-ID-Header allein gewährt keine Rechte.
- Normale DB-Zugriffe verwenden öffentlichen Schlüssel und geprüften Nutzer-JWT. Kein Service-Schlüssel im Server-Referenzablauf oder Frontend.
- „Falar com a equipe“ auf den Konto-Seiten legt Nachrichten ohne Namen, E-Mail oder Konto-ID als Dateien in `.lernpilot/feedback-PORT` im Benutzerordner ab (Ort änderbar mit `LERNPILOT_FEEDBACK_DIR`), höchstens 200 Stück und 90 Tage. Das Repository ist öffentlich, deshalb entsteht daraus kein GitHub-Issue. Ein Bild zeichnet der Browser vor dem Senden neu, dabei gehen Aufnahmeort und Kameradaten verloren. Erlaubt sind fünf Nachrichten pro Stunde und Konto, mit Bild bis etwa 1,4 MB statt der sonst geltenden 20 KiB. Weil keine Nachricht einem Konto gehört, entfernt eine Kontolöschung sie nicht: Enthält eine doch etwas Persönliches, löscht das Team sie mit `npm run feedback -- delete ID`.
- Strikte Zod-Eingaben, Owner vom Server, Bodylimit 20 KiB, maximal 100 Aufgaben je Liste, Feld-/Zeitlimits und lokaler Rate-Limiter.
- Logs enthalten Request-ID, grobes Routenmuster, Status/Dauer; keine Bodies, E-Mails, Noten, IPs, Cookies oder Tokens.
- Serverfehler (5xx) und abgestürzte Konto-Seiten stehen zusätzlich in `.lernpilot/errors-PORT.jsonl` im Benutzerordner (Ort änderbar mit `LERNPILOT_ERROR_LOG`), 14 Tage und höchstens 1 MB. Erfasst werden nur Zeit, Bereich, Fehlerart und Stelle im Code. Die Fehlermeldung selbst fehlt absichtlich, weil dort Eingaben, Noten oder Adressen stehen können. Seiten melden ohne Cookie und ohne Kontobezug an `POST /api/v1/crashes`; der Server nimmt nur diese festen Felder an, höchstens zehn Meldungen pro Minute. Die Offline-Demo meldet nichts.

Reale Registrierung, Login, Refresh, Aufgaben-CRUD, A/B-Isolation, anonyme Verweigerung und Logout wurden im ersten API-Lauf mit acht Untertests geprüft. Der vollständige reale Lauf mit 26 gezählten Tests ist erfolgreich beendet.

## E-Mail-Bestätigung bei der Registrierung

- Die Registrierung fragt die Adresse ab und wer das Konto erlaubt, aber kein Passwort. Das legt man erst auf der Seite hinter dem Link fest. So bestimmt es die Person mit Zugriff auf das Postfach; wer eine fremde Adresse zuerst registriert, kommt nicht in das Konto. Bis dahin steht bei Supabase Auth ein zufälliges Passwort, das niemand erfährt.
- Bekannte Restlücke: Wer Supabase Auth direkt erreicht, kann eine fremde Adresse mit einem eigenen Passwort registrieren. Der Link überschreibt es. Bricht die Verbindung zu Auth aber genau beim Einlösen des Links ab oder scheitert das Speichern auch beim zweiten Versuch, ist die Adresse bestätigt und das fremde Passwort gilt, bis die Inhaberin oder der Inhaber ein neues setzt. Nach gescheitertem Speichern fordert die Seite dazu auf, nach einem Abbruch beim Einlösen erst beim nächsten Versuch. Lokal ist Auth nur auf diesem Rechner erreichbar. Vor echten Konten muss die direkte Registrierung bei Auth gesperrt sein.
- Mit der Adresse wird gefragt, wer das Konto erlaubt. Supabase Auth behält die Antwort der ersten Registrierung, auch wenn jemand anders die Adresse eingegeben hat. Vor echten Konten muss die Person mit dem Postfach selbst antworten.
- Wer unter 18 ist, schickt unter „Minha conta“ einen Link an die Erziehungsberechtigten. Sie antworten auf `/guardian` ohne eigenes Konto. Jede Antwort bleibt mit Zeit und Textversion in `guardian_answers`, die letzte zählt. Der Link ist 256 Bit zufällig, steht nur hinter `#` und liegt in der Datenbank nur als SHA-256. Unbenutzt gilt er sieben Tage, nach einer Antwort bleibt er für den Widerruf gültig. Name oder Adresse der Erziehungsberechtigten werden nicht gespeichert.
- Ohne diese Zustimmung nimmt die Datenbank keine Lesung aus dem Lyceum an (`private.real_data_allowed`). Ein Widerruf sperrt über `private.has_current_terms` sofort alle Schuldaten des Kontos, beendet eine laufende Lesung und verwirft nicht übernommene Noten. Ansehen, wer angemeldet ist, Daten herunterladen und Konto löschen bleiben möglich. Solange der Widerruf gilt, kann nur derselbe Link die Zustimmung wieder geben; einen neuen Link kann die Schülerin oder der Schüler dann nicht erstellen. Ist dieser Link verloren, bleibt das Konto gesperrt.
- Was nach welcher Frist gelöscht wird, steht in [DATA_RETENTION.md](DATA_RETENTION.md).
- Nutzungsbedingungen (`/termos`) und Datenschutz (`/protecao-de-dados`) tragen die Version `ACCOUNT_TERMS`. Wer einen Text ändert, setzt dort und in `private.account_terms()` (neue Migration) eine neue Version; sonst schlägt `src/design/Legal.test.tsx` fehl. Danach muss jedes Konto neu zustimmen, bevor es an seine Daten kommt.
- **Grenze:** Der Link beweist nicht, dass ein Elternteil geantwortet hat, denn die Schülerin oder der Schüler bekommt ihn zuerst. Auch das Alter ist selbst angegeben. Vor echten Daten muss das Team mit Fachleuten festlegen, wie die Identität geprüft wird.
- Link, Token und Speichern folgen denselben Regeln und demselben Code wie die Passwort-Wiederherstellung: eine Stunde, einmal, Token hinter `#`, niemand wird angemeldet, alle Sitzungen enden. Ein Link gilt nur für seinen eigenen Zweck.
- Die Registrierung verrät nicht, ob es zu einer Adresse schon ein Konto gibt. Ausnahme: Bei einem Mail-Limit (429) oder Ausfall des Mailversands kommt eine Fehlermeldung nur für Adressen ohne bestätigtes Konto, weil nur dort eine E-Mail fällig ist. Sonst stünde dort, eine E-Mail sei unterwegs, obwohl keine kommt. Ein neuer Link ist einfach eine erneute Registrierung.
- Der Ablauf mit echtem lokalem Supabase (`npm run test:database`) ist auch hierfür noch nicht ausgeführt.

## Passwort-Wiederherstellung

- `/forgot-password` antwortet für jede gültige Adresse gleich und verrät nicht, ob ein Konto existiert. Ausnahmen: Ein Ausfall des Mailversands wird gemeldet, und Antwortzeiten sind nicht angeglichen.
- Supabase Auth erzeugt den Link. Er gilt eine Stunde und einmal. Das Token steht hinter `#`, erreicht also keinen Webserver und kein Log; die Seite entfernt es sofort aus der Adresszeile. Erst das Absenden des neuen Passworts verbraucht den Link, nicht das Öffnen durch einen Mail-Scanner.
- Das Zurücksetzen meldet niemanden an und beendet alle Sitzungen des Kontos. Bestätigt Supabase das Ende nicht, meldet die API 503 REVOCATION_UNCONFIRMED; das Passwort ist dann trotzdem geändert.
- Für das neue Passwort gelten hier und bei der Registrierung dieselben Regeln wie beim Ändern in „Minha conta“, geprüft vor dem Verbrauch des Links. Ausnahme: Ob es die eigene E-Mail-Adresse enthält, prüft die API nicht, denn das Konto steht erst nach dem Einlösen fest.
- CSRF- und Origin-Prüfung gelten wie bei der Anmeldung, ebenso das gemeinsame Limit von zehn Versuchen pro Minute.
- E-Mails landen ausschließlich im lokalen Mailpit. Für echten Versand fehlen SMTP-Anbieter, Absenderdomain und Produktionsfreigabe. Der Ablauf mit echtem lokalem Supabase (`npm run test:database`) ist für diese Funktion noch nicht ausgeführt.

## Ohne Internet

- Ein Service Worker (`/sw.js`, nur im gebauten Stand) hält das Programm selbst auf dem Gerät. Antworten der API speichert er nie. Deshalb steht in der CSP jetzt `worker-src 'self'`.
- Lições und Provas liegen nur dann auf dem Gerät, wenn die Person das unter „Minha conta“ für diesen Browser einschaltet. Gespeichert werden Titel, Datum, erledigt oder nicht und der Fachname, in `localStorage` unter `lernpilot:sem-internet`. Nie Noten, Beschreibungen, E-Mail oder Tokens.
- Die Kopie ist nicht verschlüsselt. Wer den Browser ohne Internet öffnet, kann sie lesen; das steht am Schalter.
- „Sair“ löscht die Kopie sofort, auch ohne Verbindung. Ebenso das Löschen des Kontos, die Anmeldung eines anderen Kontos und 14 Tage ohne Server. Endet die Sitzung, ist sofort nichts mehr lesbar; nur noch nicht gesendete Änderungen warten auf dasselbe Konto.
- Ein aus der Ferne abgemeldetes Gerät behält die Kopie, bis es den Server wieder erreicht, höchstens 14 Tage.

## RLS, Constraints und Ablaufzeit

Migration angewendet; acht Tabellen mit RLS und Eigentümerpaar-FKs. UPDATE mit USING/WITH CHECK. Keine Autorisierung aus veränderbaren user_metadata. Privater Session-Lookup prüft eigene Auth-Sitzung, exp und not_after. SECURITY DEFINER nur für diesen Lookup und Profiltrigger, fixer leerer search_path und eingeschränkte Grants.

PostgREST 16 erlaubt 30 Sekunden Uhrtoleranz. Zusätzliche RLS prüft exp strenger. Der korrigierte echte Test fordert daher bei exp + 2 Sekunden keinen Daten-/Schreibzugriff und nach exp + 32 Sekunden Data-API-401 und Auth-Ablehnung. Der vollständige Wiederholungslauf bestand, einschließlich der tatsächlichen exp-/Clock-Skew-Grenzen. [Primärquelle](https://docs.postgrest.org/en/v16/references/auth.html#jwt-claims-validation).

Fixture-Servicekey nur für Kontoanlage/Cleanup und getrennte tatsächliche Löschkontrolle. Reguläre A/B-/anon-Zugriffe umgehen RLS nicht. Der Launcher übernimmt Schlüssel nur im Arbeitsspeicher; keine manuelle Kopie privilegierter Schlüssel.

## Logout und Ausfälle

Server und UI entfernen lokale geschützte Sitzung/Daten vor dem Upstream-Widerruf. Scheitert dieser, meldet die API 503 LOGOUT_REVOCATION_UNCONFIRMED. Kein fälschlich erfolgreicher Widerruf; Hintergrund-Widerrufsqueue fehlt. Direkter Datenzugriff nach echtem Logout wurde im Erstlauf verweigert. [Supabase-Sitzungen](https://supabase.com/docs/guides/auth/sessions).

## Vor Produktion und echten Daten offen

Lokales HTTP-Cookie ohne Secure, kein Produktionsbetrieb. HTTPS, produktive Geheimnisverwaltung, mehrinstanzfähiger Sessionstore, verteilte Limits, verschlüsselte Sicherungen an einem zweiten Ort und Vorfallprozess separat entwerfen und prüfen. Die veröffentlichte Seite erlaubt keine Inline-Skripte und kein Einbetten in andere Seiten (`index.html`, `vercel.json`); nur der Entwicklungsserver lockert das (`vite.config.ts`). Inline-Styles bleiben für Motion erlaubt. Keine vollständige Last-, Accessibility-, Darkmode- oder Geräteprüfung.

Vor echten Schülerdaten: Verantwortliche/Kontakt, Zwecke/Datenflüsse, Anbieter/Regionen, Rechte, Aufbewahrung/Löschung einschließlich Backups und Betroffenenrechte festlegen und testen. LGPD-/Minderjährigenschutz mit geeigneten Erwachsenen und Datenschutzfachleuten klären. ANPD betont das im Einzelfall vorrangige Kindeswohl; keine pauschale Rechtskonformität. [ANPD](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-divulga-enunciado-sobre-o-tratamento-de-dados-pessoais-de-criancas-e-adolescentes).

Die neue Änderung benötigt menschliches Teamreview. Commit, Push, Veröffentlichung und kostenpflichtige Dienste bleiben gesondert freizugeben. [Nachweise](VALIDATION.md), [Start](START_HERE.md).

## Erhalt bei abschließender Home-Integration

Der Home-Umbau aus origin/main 39e690f50f56db00a263337f8904e93fdcdf1563 ist integriert. Bestehende Fristuhr, Aufgaben-/Datumsregeln, Kalender, Filter, Notizen, getrennte Demo-Profile und gesperrte Provider werden wiederverwendet. Keine Backend-/SQL-Änderung und kein Datenreset für den Designwechsel. Fachfarben ergänzen Text, Animationen berücksichtigen reduzierte Bewegung; keine neuen externen Materiallinks. Die erneuten realen Auth-/RLS-/API- und Browserläufe bestanden.

scripts/configure-local-api.ts serialisiert ausschließlich validierte lokale öffentliche Konfiguration. Service-Schlüssel werden ignoriert; bestehende .env.local bleibt unverändert, neue Datei wird exklusiv mit wx angelegt. Keine Schlüsselwerte in Konsole oder Berichten. Drei zusätzliche Regressionen sichern diesen Weg. Ein öffentlicher Schlüssel ersetzt weder Auth noch RLS.

Begrenzte Quellreviews meldeten keine offenen P1-/P2-Befunde. Menschliches Review und Produktionsfreigabe bleiben offen. Commit-Planung mit aktuellem origin/main ist keine ausgeführte Commit-/Push-Freigabe.

Die abschließende Suche nach den fünf tatsächlich verwendeten lokalen Schlüsselwerten fand keinen Treffer im ausgewählten Quellstand und in sieben Builddateien. Die Werte wurden nur aus dem lokalen CLI-Status im Arbeitsspeicher übernommen; das Protokoll artifacts/final-integration/secret-scan.json enthält keine Schlüsselwerte. Dies ist eine gezielte Prüfung des geprüften Endstands, kein allgemeiner Geheimnisfreiheitsnachweis.
