# Provas na conta (Learning Analytics, Schritt B)

Plan: Schritt B mit drei Teilen. B1 ist die API (`feat/exams-api`, PR #28). Dieser Stand ergänzt B2 und B3.

| Teil | Was | Dateien |
| --- | --- | --- |
| B1 | API `GET/POST /api/v1/exams`, `PATCH/DELETE /api/v1/exams/:id` auf der vorhandenen Tabelle `exams` | `server/exams/gateway.ts`, `src/shared/contracts/exams.ts` |
| B2 | Seite `/account/exams` als eigener Bereich „Provas“: anlegen, ändern, löschen; kommende Prüfungen nach Datum mit „Hoje“, „Amanhã“, „Faltam X dias“; vergangene eingeklappt | `src/modules/exams/ExamsPage.tsx` |
| B3 | Karte „Provas por semana“ in „Meu progresso“ | `src/modules/analytics/ProgressPage.tsx` |

## Regeln

- Eine Prüfung hat Titel (1 bis 200 Zeichen), Datum (2000 bis 2100) und optional ein Fach. Keine Uhrzeit, keine Stoffliste. Für die Stoffliste der Demo bräuchte es eine Migration.
- Daten sind reine Schultage. Gerechnet wird mit UTC-Mitternacht, deshalb verschiebt die Sommerzeit keinen Tag. „Heute“ kommt aus dem Kalender des Browsers (`localToday`).
- Wochen gehen von Montag bis Sonntag. Die Karte zeigt die laufende Woche und die sieben folgenden. Schon vergangene Tage der laufenden Woche zählen nicht.
- Archivierte Fächer stehen nicht zur Auswahl. Bestehende Prüfungen zeigen ihren Namen weiter.
- Die Seite lädt höchstens fünf Seiten zu je 100 Prüfungen und sagt es, wenn die Liste abgeschnitten ist.

## Offen

- Prüfung und offene Note im Boletim sind getrennt. Ein Schüler trägt dieselbe Prüfung bisher zweimal ein. Eine Verknüpfung ist mit Ícaro zu besprechen.
- Die Seite liegt im Bereich von Ícaro (Hub und Kalender). Kitaday soll das Design abnehmen.

Logik: `src/modules/exams/examDates.ts` mit Tests in `examDates.test.ts`.
