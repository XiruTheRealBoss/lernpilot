# LA1 Architektur

`src/shared/contracts/analytics.ts` enthält strikt validierte V1-Nutzlasten. `server/analytics/evidence.ts` bildet sie auf ein gemeinsames Datenformat ab und erhält die Identität aus der bereits verifizierten Core-Sitzung. `server/analytics/supabase-evidence.ts` nutzt die vorhandene Supabase-Anbindung mit öffentlichem Schlüssel plus Nutzer-JWT. PostgreSQL erzwingt Beziehungen, Owner-Grenzen und aktive Sitzungen. Supabase erläutert das Zusammenspiel von Tabellenrechten und Policies in der [RLS-Dokumentation](https://supabase.com/docs/guides/database/postgres/row-level-security).

| Lokale API | Vertrag |
| --- | --- |
| `GET /api/v1/analytics/evidence` | Eigene Nachweise, sortiert nach ID. Optional `limit` von 1 bis 100 und `after` als UUID |
| `POST /api/v1/analytics/evidence` | `manual` oder `school_grade`. 201 bei Anlage, 200 bei identischer gültiger Wiederholung, 409 bei Widerspruch, inzwischen ungültigem Verweis oder Duplikat mit anderer Ereignis-ID |
| `DELETE /api/v1/analytics/evidence/{id}` | Eigener Nachweis, 200 nach Löschung, 404 bei fehlendem oder fremdem Nachweis |

Host, Origin, Session-Prüfung, Token-Refresh, Ratenbegrenzung, Fehlerformat und Log-Datensparsamkeit stammen aus der Core API. Schreibzugriffe brauchen den Core-CSRF-Token. Für spätere Browseranbindung sollen Aufrufe zusätzlich die erwartete Konto-ID mitsenden, damit ein alter Tab einen Kontowechsel erkennt. Die API behandelt diesen Header als Abgleich. Die Antwort enthält keine Owner-ID. Die Datenbank prüft auch direkte Endnutzerzugriffe auf eigene Zeilen und erlaubte Quellen.

Die aktuelle Leseansicht prüft Schulnotenverweise anhand der zum Lesezeitpunkt sichtbaren Originalnote und ihres Fachs. Wird die Note parallel zwischen Anlage und Rücklesen ungültig, kann ein bereits gespeicherter Vorgang 503 liefern. Die Wiederholung mit derselben ID bleibt gegen doppelte Speicherung abgesichert.

Der vertrauenswürdige Pfad für Diagnose und Tutor ist ein interner Vertrag, der einen geprüften Schreibadapter benötigt. Der laufende LA1-Server richtet diesen Adapter nicht ein. Die Integrationstests übergeben einen Adapter für lokale synthetische Fixtures. Die Tutor-Anwendung kann den Vertrag später verwenden, sobald die Herkunft und Schreibberechtigung ihrer Ergebnisse geprüft sind.

Die Offline-Demo und die Statistikseite bleiben beim fiktiven lokalen Zustand und greifen nicht auf die Analytics-API zu. Noten-Engine und Prüfungskomponenten behalten ihre bisherigen Aufgaben. Gemeinsame Prüfstellen vor einem späteren Teamreview sind API-Routen, Katalogtaxonomie, Fachzuordnung, Migrationen und der Tutor-Schnittstellenvertrag.
