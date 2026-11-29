# Tutor-Vertrag V1

Icaros Tutor kann nach gemeinsamer Freigabe pro Aufgabe und Versuch ein Ereignis übergeben. Die V1-Nutzlast enthält `schemaVersion: 1`, `subject: mathematics`, `source` (`ai_tutor` oder `diagnostic_test`), `eventId`, `topicCode`, `itemId`, `attemptId`, `attemptNumber`, `earnedPoints`, `maxPoints`, `occurredAt`, `assessmentMethod` und optional `hintsUsed`. Die Aufgabe referenziert ihre Schwierigkeit im Katalog. Ein diagnostischer Kurztest kann mehrere einzeln zuordenbare Aufgabenergebnisse senden.

| Bewertungsmethode | Herkunft und Speicherung |
| --- | --- |
| `deterministic` | Vertrauenswürdiger Server prüft die Lösung und übergibt zusätzlich eine separate serverseitige Bestätigung an `acceptTutorEvidence`. Ergebnis `server_verified` |
| `ai_assessed` | Modellbewertung mit Teilpunkten. Ergebnis `unverified` |
| `self_reported` | Als Selbstangabe eingeordnet. Ergebnis `unverified` |

Der interne Aufruf erhält eine zuvor verifizierte Core-Sitzung und eine vom Server eingerichtete Schreibfunktion. Er akzeptiert keine Nutzer-ID oder Verifikation in der Ereignisnutzlast. Die Bewertungsentscheidung muss aus überprüfter Serverlogik stammen. Ein HTTP-Handler darf hierfür keinen Client-Wert durchreichen. Wiederholung derselben Übermittlung verwendet identische Ereignis- und Versuchsschlüssel. Eine neu bearbeitete Aufgabe erhält einen neuen Versuchsschlüssel und gegebenenfalls eine höhere Versuchsnummer. Freitext, Chatverläufe, Prompts und Schüleridentifikatoren bleiben außerhalb des Analytics-Vertrags.

Der Testadapter in `tests/database/api-flow.test.ts` verwendet fiktive Ereignisse und eine klar begrenzte lokale Fixture-Verbindung. Die Lese- und Zugriffstests erfolgen mit normalem Nutzer-JWT. Der laufende App-Server hat keinen externen Tutor-Schreibendpunkt und keinen privilegierten Analytics-Schlüssel.

Der zukünftige Lesevertrag nimmt `schemaVersion: 1`, `subject: mathematics` und 1–20 eindeutige Themenkürzel an. Ein interner Reader erhält die geprüfte Sitzung separat und soll nur den individuellen Lernstand dieser Person liefern. Die Antwort enthält je Thema einen normalisierten Wert von 0 bis 1 oder `null` bei fehlender belastbarer Aussage. Es gibt in LA1 noch keinen Reader oder Kompetenzwert in der Anwendung. Vor LA2 müssen Team und Tutor die Bedeutung, Mindestbelege und Datenfreigabe bestätigen.
