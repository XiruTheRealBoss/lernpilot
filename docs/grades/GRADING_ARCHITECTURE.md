# Gemeinsames Notenfundament

Das Noten-Center verwaltet Noten, Fächer, Schulperioden und Bewertungsprofile. Der Node-Server bietet den berechtigten Fach-/Periodenabruf für das Noten-Center und Learning Analytics. Beide verwenden `calculateGrading` aus demselben Modul. Legacy-Funktionen wie `num`, `evalFormula`, `statusSemestre` und `mediaAnual` bedienen weiterhin die bisherige Offline-Demo. Die fest codierten Legacy-Annahmen gelten nur in dieser Demo.

Die HTTP-Routen verwenden die vorhandene verifizierte Core-Sitzung, Origin-Prüfung, CSRF-Schutz bei Änderungen, Kontowechselprüfung und Ratenbegrenzung. Der Gateway führt reguläre Datenbankzugriffe mit Nutzer-JWT aus. `read_grading_scope` liest Noten und Profilköpfe in einer SQL-Anweisung mit den Rechten des aufrufenden Nutzers. Eigentümer werden bei Anlage aus der Sitzung abgeleitet. Die Datenbank prüft die Zuordnungen zusätzlich. [Supabase-Dokumentation zu RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

| Route | Verhalten |
| --- | --- |
| `GET /api/v1/grades?subjectId=…&periodId=…` | Eigener Umfang mit aktuellsten Profilen, Noten, Original- und persönlichen Werten, Konfliktkennzeichen und Berechnung |
| `GET …&profileId=…` | Eine eigene historische Regelrevision, angewendet auf die aktuell verfügbaren Noten. Das Ergebnis ist keine historische Notenaufnahme |
| `POST /api/v1/grades/profiles` | Neue manuelle Version mit `basedOn` als aktuellem Vorgänger. Veralteter oder konkurrierender Vorgänger ergibt 409. `rules: null` setzt das persönliche Profil zurück |
| `POST /api/v1/grades` | Eigene manuelle Leistung, optional offen und mit Einzelgewicht. Körper enthält Fach, Zeitraum, Beschriftung, Datum, Skala, Wert und optional Profil/Kategorie |
| `PATCH /api/v1/grades/{id}` | `kind: manual` korrigiert eigene manuelle Note und Gewicht, optional `placement` für eine Neuzuordnung. `kind: override` ändert ausschließlich persönliche Werte einer fiktiven Portalnote. `null` erbt in diesem Fall den Originalwert |
| `DELETE /api/v1/grades/{id}` | Löscht eine eigene Note. Ein LA1-Verweis wird durch den vorhandenen Fremdschlüssel mitgelöscht |

Abfragegröße und Resultat sind auf 1.000 Noten pro Fach/Zeitraum begrenzt. Darüber meldet die API einen Fehler, damit keine unvollständige Gesamtnote entsteht. Eigene Fächer und Perioden kommen aus den Core-Tabellen. Ein neuer Frontend-Editor ist späterer Teamumfang. Die gemeinsamen Zod-Verträge enthalten Eingaben und Formate für gespeicherte Profile und Noten.

LA1 bleibt bei `grade_id` als Referenz. Die Schulnotenberechnung beginnt bei `grade_entries` und verarbeitet jede passende Noten-ID einmal. Nachweise aus `learning_evidence` werden für diese Rechnung nicht zusätzlich geladen. Die bestehende LA1-Leseansicht prüft weiterhin Fach und Quelle, und die neue Prüfung schließt offene Noten aus. Diagnostik, Tutor und selbstberichtete Lernleistung behalten eigene Datenflüsse.
