# Meu progresso (LA-UI 1)

`/account/progress` ist ein Tab im Bereich „Notas“ des Kontos, neben dem Boletim. Die Seite fasst nur Daten zusammen, die das Konto schon hat. Sie hat keinen eigenen Endpunkt, keine Tabelle und keine KI. Die Offline-Demo und ihre Statistikseite bleiben unverändert.

## Datenquellen

| Karte | Quelle | Rechnung |
| --- | --- | --- |
| Média geral | Durchschnitt jedes aktiven Fachs im gewählten Zeitraum | Einfacher Durchschnitt der Fachdurchschnitte. Wird nicht angezeigt, wenn die Fächer verschiedene Skalen haben |
| Média por matéria | `GET /api/v1/grades` je Fach | Durchschnitt der Noten-Engine, unverändert übernommen |
| Evolução das notas | Noten mit `recorded_on` | Einfacher Durchschnitt der eingetragenen Noten je Kalendermonat, ohne Gewichte und Kategorien. Eine Linie erscheint erst ab zwei Monaten |
| Metas | `GET /api/v1/grades/target` je Fach | Dieselbe „Precisa de“-Rechnung wie im Boletim (`neededGrade.ts`) |
| Situação das tarefas | `GET /api/v1/tasks` | Erledigt, offen, überfällig. Überfällig heißt: Frist vorbei und nicht erledigt. Der Endpunkt liefert höchstens 100 Aufgaben |
| Provas por semana | `GET /api/v1/exams` | Prüfungen dieser Woche und der sieben folgenden, Montag bis Sonntag. Schon vergangene Tage der laufenden Woche zählen nicht. Unabhängig vom gewählten Zeitraum. Siehe [Provas](EXAMS.md) |

Gezählt werden nur eigene oder importierte Einzelnoten (`manual`, `imported`, `assessment`), persönliche Werte zuerst. Berechnete, simulierte und Gesamtnoten zählen nicht. Archivierte Fächer werden nicht abgefragt.

## Grenzen

- Die Noten-API liefert immer ein Fach und einen Zeitraum. Die Seite fragt deshalb je aktivem Fach zwei Endpunkte ab, höchstens drei Fächer gleichzeitig. Bei vielen Fächern zählt das gegen das lokale Limit von 300 Anfragen pro Minute. Nach einem Periodenwechsel, beim Verlassen der Seite oder nach dem ersten Fehler sendet die Seite keine weiteren Anfragen. Nach einem Tabwechsel prüft das Konto die Sitzung und lädt die Seite danach neu, wie das Boletim.
- Schlägt das Laden fehl, bleibt die Periodenauswahl sichtbar, und „Tentar novamente“ lädt den Zeitraum erneut.
- Die gemeinsamen Diagramme in `src/design/charts.tsx` zeichnen eine feste Achse von 0 bis 10. Bei anderen Skalen zeigt die Seite die Werte nur als Tabelle.
- Fehlzeiten fehlen, weil es dafür im Konto noch keine Daten gibt. Kommen sie später über Lyceum, braucht es die Erlaubnis der Schule.
- Schlägt nur das Laden der Prüfungen fehl, zeigt die Karte einen Hinweis. Die übrigen Karten bleiben sichtbar.

Logik: `src/modules/analytics/progress.ts`. Seite: `src/modules/analytics/ProgressPage.tsx`.
