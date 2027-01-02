# Berechnung und Vollständigkeit

Im Kategorienmodus berechnet die gemeinsame Engine pro Kategorie den gewichteten Mittelwert `Σ(Note × Einzelgewicht) / Σ(Einzelgewicht)`. Der Beitrag zur Gesamtnote ist dieser Mittelwert mal Kategorienanteil. Bei 50 %, 20 %, 30 % und Kategoriemitteln von 7, 9 und 8,5 ergibt die Summe 7,85. Häufigere Benotung einer Kategorie erhöht ihren Anteil nicht. Im direkten Modus berechnet dieselbe Engine einen gewichteten Mittelwert ohne Kategorien.

Einheitliche Einzelgewichte gelten bei fehlenden Angaben nur, wenn das Profil ausdrücklich `missingWeight: equal` setzt. Bekannte Kategoriegewichte müssen zusammen 100 % ergeben. Bei unbekannten Gewichten oder inkonsistenter Konfiguration gibt es keinen Durchschnitt. Eine vorhandene Kategorie ohne Einträge wird im Ergebnis separat ausgewiesen. Nicht zugeordnete Noten und inkompatible Skalen erzeugen explizite Fehlerzustände. Eine Kategorie mit 0 % trägt nichts zur Gesamtnote bei. Zugeordnete Daten werden weiterhin auf Integrität geprüft.

Eine offene Leistung hat `value: null`. Die tatsächliche Note 0 fließt bei passender Skala regulär ein. Sind Kategorien leer oder Bewertungen offen, benötigt eine Teilrechnung `allowProvisional: true`. In diesem Fall weist das Ergebnis `provisional` und die abgedeckten Prozent aus. Nur die vorläufige Anzeige normiert über den tatsächlich abgedeckten Anteil. Die gespeicherten Gewichte und Originalbeiträge bleiben erhalten.

Unterstützt sind ausdrücklich angegebene numerische Intervalle mit passenden Skalen pro Noteneintrag. Es gibt derzeit keine Umrechnung zwischen Skalen. Intern rechnet die Engine mit ganzzahligen Dezimaleinheiten und Quotienten. Die konfigurierten 0 bis 4 Nachkommastellen und die Halbwert-Rundung weg von null greifen erst am Ergebnis. Notenanzahl, bewertete und ausstehende Einträge sowie abgedecktes Gewicht zeigen die Datenvollständigkeit.

## Nötige Note

Neben dem Durchschnitt steht, welche Note der Schüler für sein selbst gewähltes Ziel braucht (`neededGrade.ts`). Es gibt kein voreingestelltes Ziel und keine Aussage über Bestehen.

- Die Funktion setzt in **alle** offenen Leistungen dieselbe Note ein und ruft dafür die unveränderte Engine auf. Höhere Noten senken den Durchschnitt nie, deshalb findet eine Halbierungssuche die kleinste ausreichende Note.
- Verglichen wird mit dem gerundeten Durchschnitt, also mit dem Wert, den die App auch anzeigt.
- Gesucht wird in Schritten von 0,1 (`GRADE_STEP`), aufgerundet. Die erlaubten Notenschritte der Schule sind nicht bestätigt.
- Reicht die kleinste Note der Skala, gilt das Ziel als gesichert. Reicht die größte nicht, erscheint der höchste noch mögliche Durchschnitt.
- Hat eine Kategorie noch keine Prüfung, gilt die Aussage nur für die eingetragenen Prüfungen und ist so gekennzeichnet. Ohne offene Prüfung oder bei fehlenden Angaben erscheint keine Zahl.
- Erreicht der aktuelle Durchschnitt das Ziel schon und ist keine Prüfung offen, erscheint „Meta já atingida“ mit dem Hinweis, dass nur die eingetragenen Prüfungen zählen.

Das Ziel liegt je Konto, Fach und Zeitraum in `grade_targets`, mit denselben Zugriffsregeln wie die Noten. Bei archiviertem Fach oder Zeitraum ist es nur lesbar. Die nötige Note wird nie gespeichert. Die Demo nutzt weiterhin die alte Zielsuche und speichert nichts.
## Simulation („E se…?“ und „Quanto preciso?“)

`src/modules/grades/simulation.ts` ist eine unverbindliche Was-wäre-wenn-Rechnung. Sie baut auf der unveränderten Funktion `calculateGrading` auf. Sie rechnet nur im Speicher: Es gibt keinen Netzwerkzugriff, keine Speicherung und keine Änderung der Eingaben. Die Schulregeln, auf denen die Ergebnisse beruhen, sind noch nicht offiziell bestätigt.

- `simulationBase(result)` baut die Eingabe so auf wie `server/grading/gateway.ts`. Das manuelle Profil mit Regeln hat Vorrang vor dem Portalprofil. Es zählen nur Bewertungen aus `manual` oder `imported`. Persönliche Korrekturen ersetzen Wert und Gewicht.
- `simulateGrading(base, scenario)` liefert getrennt:
  - den **aktuellen** Durchschnitt (nur echte Daten),
  - den **simulierten** Durchschnitt (echte Daten plus alle hypothetischen Noten),
  - die Differenz der beiden.

  Hypothetisch sind Werte für offene Leistungen und zusätzliche, ausgedachte Bewertungen. Ungültige Szenarien werden abgelehnt und nicht berechnet.
- `requiredGrade(base, scenario, slot, target, step)` sucht die kleinste Note auf dem Raster `min, min+step, …` (Standard 0,0001) für **eine** gewählte Bewertung. Dabei muss der angezeigte, also **gerundete** Durchschnitt das Ziel erreichen. Alle anderen hypothetischen Noten des Szenarios bleiben fest. Mögliche Ergebnisse:
  - `reached`: schon mit der Mindestnote erreicht,
  - `required`: nötige Note, zusammen mit der nächstkleineren Note, die nicht reicht,
  - `impossible`: nicht erreichbar, mit dem besten erreichbaren Wert,
  - `unavailable`: kein Durchschnitt möglich,
  - `invalid`: ungültige Eingabe.

  Aktueller Durchschnitt und Szenario-Durchschnitt (gesuchte Bewertung noch offen) werden mitgeliefert.

**Warum die Suche korrekt ist.** Hält man alle anderen Einträge fest und gibt der gesuchten Bewertung eine Note *x* (Gewicht > 0), dann bleibt Folgendes konstant:
- das Gewicht ihrer Gruppe,
- der einbezogene Anteil,
- der Zustand.

Der ungerundete Durchschnitt ist dann affin in *x* mit der Steigung `p·w / (V·I)` ≥ 0. Die Rundung „half away from zero“ ist monoton. Also ist der angezeigte Durchschnitt eine monoton nicht fallende Treppenfunktion. Deshalb findet eine binäre Suche, die für jeden Kandidaten die Engine aufruft, die kleinste ausreichende Note.

Der Übergang von einer offenen zu einer bewerteten Leistung gehört nicht zu dieser Geraden. Bei einer leeren Kategorie springt dabei der einbezogene Anteil, und aus `provisional` kann `complete` werden. Deshalb wird der Szenario-Durchschnitt getrennt ausgewiesen.

Grenzfälle:
- Eine Kategorie mit 0 % ergibt nur „erreicht“ oder „unmöglich“.
- Ohne `allowProvisional` müssen erst die anderen offenen Leistungen hypothetisch gefüllt werden.

Ausführlicher Nachweis: `docs/grades/SIMULATION_MATH.md`. Übergabe für die Oberfläche: `docs/grades/SIMULATION_HANDOVER.md`.

**Abgrenzung zu „Nötige Note“.** `neededGrade` (Boletim, „Precisa de“) setzt dieselbe Note in **alle** offenen Prüfungen ein. `requiredGrade` fragt nach **einer** gewählten Prüfung, die anderen bleiben im Szenario fest. Bei genau einer offenen Prüfung und gleichem Schritt liefern beide dieselbe Antwort. Das prüft `needed-vs-simulation.test.ts`. Bei mehreren offenen Prüfungen sind verschiedene Zahlen richtig, weil die Fragen verschieden sind. Die Oberfläche muss dann sagen, welche Frage sie beantwortet. Die Simulation ist noch an keine Oberfläche angeschlossen.

`simulation.test.ts` vergleicht die Suche mit einer vollständigen Brute-Force-Suche über generierte Profile. Für jede gefundene Note prüft es: Sie reicht, und die nächstkleinere reicht nicht.
