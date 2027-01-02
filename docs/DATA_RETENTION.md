# Aufbewahrung und Löschung

Stand: 2. Januar 2027. Die Fristen stehen auch im Text, dem jedes Konto zustimmt (`ACCOUNT_TERMS`). Ändert sich dort eine Frist, braucht der Text eine neue Version.

## Was wann gelöscht wird

| Daten | Frist | Wo geregelt |
| --- | --- | --- |
| Konto mit Lições, Provas, Lernplänen, Notas, Zielen | bis zur Löschung durch die Person | `delete_own_account()` |
| Konto ohne Zustimmung der Eltern (abgelehnt oder widerrufen) | 30 Tage nach der letzten Antwort | `private.forget_expired()` |
| Konto, das niemand aktiviert hat | 7 Tage nach der letzten E-Mail | `private.forget_expired()` |
| Link für die Eltern, unbenutzt | 7 Tage | `private.forget_expired()` |
| Gelesene, nicht übernommene Lyceum-Daten | 7 Tage | `private.forget_old_readings()` |
| Anmeldeprotokoll von Supabase Auth | 90 Tage, bei Kontolöschung sofort | `private.forget_expired()` |
| Anmeldung im Server (nur im Arbeitsspeicher) | 10 oder 30 Minuten ohne Nutzung | `server/sessions.ts` |
| Kopie für offline auf dem eigenen Gerät | bis zum Abmelden, höchstens 14 Tage ohne Server | `src/modules/offline/offlineCopy.ts` |
| Adresse eines Browsers für Erinnerungen | bis zum Ausschalten, Abmelden oder Löschen des Kontos | `push_subscriptions` |
| Demo ohne Konto | bleibt im Browser, bis die Person sie löscht | `src/infrastructure/profileStorage.ts` |

Eine fehlende Antwort der Eltern löscht nichts: Das Konto darf dann nur erfundene Daten enthalten.

## Wann das läuft

- Hat die Datenbank `pg_cron`, läuft das Löschen jede Nacht um 03:23 Uhr (UTC).
- Zusätzlich stößt der API-Server es beim Start und alle 24 Stunden an. Läuft beides, schadet das nicht.
- Läuft weder Datenbank noch Server, wird auch nichts gelöscht. Das geschieht dann beim nächsten Start.

Der Aufruf `forget_expired_data()` braucht keine Anmeldung. Er nimmt nichts entgegen, gibt nichts zurück und löscht nur, was ohnehin fällig ist.

## Nachweis

```bash
npm run test:rules
```

`tests/database/retention.test.ts` spielt alle Migrationen auf einem leeren PostgreSQL ein. Der Test legt in **jeder** Tabelle mit `owner_id` eine Zeile an, löscht das Konto und sucht danach in allen Tabellen nach der Konto-ID und der E-Mail-Adresse. Neue Tabellen prüft er automatisch mit.

## Offen

- Sicherungen der Datenbank enthalten gelöschte Konten noch, bis die Sicherung selbst gelöscht wird. Nach einer Wiederherstellung laufen die Fristen beim nächsten Start erneut; selbst gelöschte Konten muss man noch einmal löschen.
- Eine Frist für lange unbenutzte, erlaubte Konten fehlt bewusst. Das muss das Team entscheiden, zum Beispiel am Ende des Schuljahres.
- Protokolle von Supabase außerhalb der Datenbank (Docker-Logs) löscht LernPilot nicht.
