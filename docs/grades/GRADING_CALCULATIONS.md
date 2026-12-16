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
