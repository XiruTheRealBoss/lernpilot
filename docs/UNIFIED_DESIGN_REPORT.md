# Gemeinsame LernPilot-Anwendung

Stand 28. November 2026. Lokaler Feature-Branch `feat/unified-design-integration`, Basis `77424b09f4bcad934b14ddc2f34f227f28fc6004` aus `main` nach PR #1. Designreferenz ist `f762ec1bf50a2d1aa42956bb6b3a429f96cc14d6` aus [PR #2](https://github.com/XiruTheRealBoss/lernpilot/pull/2). Die technische Konfliktanalyse, ihre Entscheidungen und der Portierungsumfang stehen unten. [Startanleitung](START_HERE.md)

## Was die App zeigt

- Die Landingpage übernimmt Kitadays Branding, dunkle Blaupalette, orange Orbit-Linien, schwebende Bücher, Geräte-Vorschau, Karten und Aufbau. Die Bücher und die Geräte-Vorschau bestehen aus neutralen CSS-Illustrationen. Die originalen Cover, Fremdtexturen, externen Schriftdateien und der Login-Screenshot warten auf Rechteklärung und eine Prüfung auf personenbezogene Inhalte.
- Der App-Shell übernimmt Navigation, Sidebar, mobile Menüführung und responsive Layouts. Die Demo-Zentrale verbindet Kitadays Begrüßungsbanner und Übersichtskarten mit dem vorhandenen Home-Dashboard. Aufgaben, Kalender, abgeschlossene Aufgaben, Status- und Kursfilter, Notizen, Prüfungsverwaltung und Lehrkraftprofile bleiben nutzbar.
- Boletim/Noten verwenden die vorhandene Noten-Engine und Darstellung innerhalb des neuen Layouts. Quellenkennzeichnung, Simulation und Berechnung kommen weiterhin aus Core. Gleiches gilt für das Anlegen und Bearbeiten von Prüfungen in der Offline-Demo.
- Die Statistikseite übernimmt fünf Diagrammtypen und die Tabellenansicht. Sie zeigt klar gekennzeichnete fiktive Beispiele. Persönliche Kennzahlen benötigen später abgestimmte Definitionen und eine geschützte API.
- Kitadays Login-Layout verwendet den vorhandenen Account-Client. `/login` und `/account` öffnen denselben Einstieg. `/register` öffnet die Registrierung desselben Clients. Nach der Anmeldung zeigt der gemeinsame Shell die geschützte manuelle Aufgabenverwaltung.

## Konflikte und Architektur

| Konflikt | Lösung |
| --- | --- |
| Eigenständige App und inkompatible Toolchain in `site/` | UI-Bausteine unter `src/design/` portiert und lokale Styles angepasst. Ein React-18-, Tailwind-3-, TypeScript- und Motion-Stack, unveränderte gewählte Paketversionen. Direkte Pfade nutzen den vorhandenen App-Einstieg und Browser-Historie. |
| App-Profil aus Browserdaten gegen verifizierte Sitzung | Demo-Profile bleiben getrennt. Kontoidentität und Aktionen kommen aus dem vorhandenen Account-Client und Server. Die Oberfläche liest weder `sb:v2` noch Provider-Tokens. |
| Zwei Engines für Aufgaben und Noten | Design umhüllt bestehende Features. Keine zweite Regel-Engine, keine automatische Migration alter Browserdaten. |
| Zusätzliche API und Lyceum-Relay | Portiert wurden UI und passende fiktive Darstellungen. Supabase Auth, PostgreSQL, die acht RLS-Tabellen, Node-API, Zod-Verträge, CSRF, CSP und lokaler Windows-Starter bleiben auf dem Stand von PR #1. Google, Apple und Lyceum bleiben deaktiviert. Gmail bleibt ausgeschlossen. |
| Fremdassets und Bewegung | Illustration, Schrift-Fallback und CSS lokal. Bücher bewegen sich kurz, bei reduzierter Bewegung statisch. Das mobile Menü lässt sich per Escape schließen und stellt den Fokus wieder her. |

Die Browser-Einstiege trennen Landingpage, Offline-Demo und getestetes Account-Frontend durch getrennt geladene Module. Direkte Demo-Unterseiten öffnen dieselbe Offline-Demo. Nur der getrennte Account-Einstieg ruft die geschützte API auf. Der API-Betrieb ist auf die lokale Entwicklungsumgebung ausgerichtet.

## Ausgeführte Prüfungen

| Prüfung | Ergebnis |
| --- | --- |
| Lint, Typecheck, Entwicklungs- und Produktionsbuild | Bestanden |
| Frontend und Fachlogik | 113/113 Tests in 13 Dateien. Neue Fälle für Einstieg, Menüfokus und Registrierung |
| HTTP und lokaler Windows-Starter | 26/26 HTTP und 14/14 Infrastruktur |
| Echte lokale Datenbank und API | 26/26 gezählte Tests einschließlich Auth-Refresh, Logout, Tokenablauf, RLS mit zwei Konten und ohne Sitzung |
| Echter Browser mit lokaler Auth/API | 3/3. Desktop und Mobil mit Anmeldung, Aufgaben und Kontowechsel. Zusätzlich Registrierung über `/register` |
| Browser am Produktionsbuild | 12/12 Desktop-/Mobil-Fälle. Direkte Pfade, Browser-Zurück, Tastatur, reduzierte Bewegung, Demo ohne externe oder API-Anfragen und weiterhin deaktivierte Altpfade |
| Datenbank-Endzustand | Migration `20261127125248`, acht RLS-Tabellen, null Testkonten nach Bereinigung |
| Paket-Audit, SQL-Lint und Security Advisors | Keine Befunde an den verwendeten Prüfschwellen |

Im ersten Browserlauf wartete ein mobiler Regressionstest nach einem Profilwechsel zu früh auf das Menü. Die Navigation wird jetzt abgewartet. Die vollständige Wiederholung an der Produktionsvorschau ist grün. Prüfprotokolle und Screenshots liegen im lokalen ignorierten Ordner `artifacts/unified-design/`. Drei spezialisierte KI-Unteragenten unterstützten Portierung und unabhängiges Review.

## Grenzen und nächste Teamaufgaben

- **Kitaday** prüft gestalterische Treue, responsive Details, Kontrast und Animationen und klärt die Asset-Rechte. Technische Browser- und Screenshotprüfung ersetzt diese menschliche Abnahme nicht.
- **Projektinitiator** verantwortet Noten-Center, Lyceum, Berechnung, PDF und Prüfungsgenerator. Die Demo-Notenoberfläche nutzt weiterhin die bestehende Berechnung. Ein produktiver Noten-Import oder ein PDF-Export gehört nicht zu dieser Portierung.
- **Icaro** verantwortet School Hub, externe Integrationen und KI-Tutor. Materialien, Provider-Verbindung, Assistent und Prüfungsfotos aus dem Designprototyp wurden nicht angebunden. Fotos, Provider-Verknüpfungen und KI benötigen eigene Sicherheits- und Produktentscheidungen.
- **Projektinitiator und Icaro** stimmen die Definitionen für Learning Analytics ab. **Alle** prüfen gemeinsam API-Verträge, Datenmodelle und Sicherheit. Persistente Noten, Prüfungen, Kalender und Notizen brauchen einen vollständigen, geprüften Ablauf mit Account-API. Aktuell ist der geschützte Aufgabenablauf verfügbar.
- Die lokale Abnahme verwendet fiktive Konten. HTTPS, dauerhafte Sitzungen, Last-/Mehrinstanzprüfung und Datenschutzfreigaben bleiben Teil einer späteren Produktionsabnahme.

## Sicherung und GitHub

Lokale Sicherungen `artifacts/unified-design/core-before.zip` und `design-before.zip` enthalten den versionierten Core-Stand bzw. den Design-Quellstand unter `site/`. Lokale Zugangsdaten, Datenbankinhalte, Abhängigkeiten und Builds sind nicht enthalten. SHA-256 und Inhaltsabgleich sind lokal dokumentiert. PR #2 und `design-site` wurden als Referenz belassen.

Vorgeschlagene Nachricht `feat: unify Kitaday design with LernPilot core`. Ziel für den späteren PR ist `main`. Commit und Push brauchen jeweils ausdrückliche Freigabe. Für diesen Arbeitsstand wurde kein Commit, Push, Merge oder Deployment ausgeführt.
