# Erinnerungen am Vorabend

Stand: 2. Januar 2027. **Ausgeschaltet, bis das Team es freigibt.** Ohne `LERNPILOT_PUSH_KEY` gibt es weder den Schalter in der App noch ausgehende Verbindungen.

## Was die Person sieht

Unter „Minha conta“ steht der Schalter „Lembretes“. Erst beim Einschalten fragt der Browser nach der Erlaubnis. Steht für den nächsten Tag eine offene Lição oder eine Prova an, erscheint zwischen 18 und 21 Uhr Ortszeit höchstens eine Nachricht pro Gerät: „Você tem algo marcado para amanhã.“ Nie Noten, Titel oder Fächer, denn die Nachricht steht auf dem Sperrbildschirm.

Die Erinnerungen enden beim Ausschalten, beim Abmelden, beim Löschen des Kontos, wenn die Eltern das Konto sperren, und wenn sich in diesem Browser jemand anders anmeldet.

## Was das Gerät verlässt

- Der API-Server schickt ein **leeres** Signal an den Push-Dienst des Browser-Herstellers (Google, Mozilla, Apple oder Microsoft). Der Text liegt schon im Browser.
- Der Hersteller erfährt trotzdem, dass dieser Browser Nachrichten von LernPilot bekommt, und wann. Das muss vor echten Konten im Datenschutztext stehen und freigegeben sein. Der Text ab Version 2027-01-04 nennt es.
- Andere Adressen als die der vier Hersteller nimmt der Server nicht an (`src/shared/contracts/reminders.ts`).

## Einschalten (nur nach Freigabe)

```bash
node scripts/push-key.ts >> .env.local
```

Danach den API-Server neu starten. Der Schlüssel ist geheim und gehört nie ins Repository. Wird er getauscht, müssen alle Geräte die Erinnerungen neu einschalten. Der Schalter braucht den Service Worker und deshalb den gebauten Stand (`npm run build`, `npm run preview`). Auf dem iPhone geht es nur mit der installierten App.

## Technik

- `push_subscriptions` speichert die Adresse des Browsers, das Konto, die Zeitzone und den Tag der letzten Nachricht. Niemand kann die Tabelle direkt lesen.
- Der Server hat keinen Vollzugriff auf die Datenbank. Jede Zeile trägt deshalb die Prüfsumme eines Geheimnisses, das nur dieser Server kennt. `take_due_reminders` gibt nur passende Adressen heraus, ohne Konto und ohne Grund.
- Der Server fragt alle fünf Minuten. Läuft er zwischen 18 und 21 Uhr nicht, fällt die Nachricht an diesem Tag aus.
- Meldet der Hersteller, dass es den Browser nicht mehr gibt (404 oder 410), löscht der Server die Adresse.
