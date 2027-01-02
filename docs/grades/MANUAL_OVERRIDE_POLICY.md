# Originale und persönliche Änderungen

Der fiktive Adapter hält Originale und persönliche Änderungen getrennt. Fiktive Portalwerte sind im Noten-Center-API-Modell als Fixture erkennbar. Normale Datenbankkonten können dort keine Portalherkunft setzen oder einen geschützten Originalwert ändern. Ein bereits vorhandenes Core-Label `imported` ohne Fixture-Kennung ist kein Nachweis einer bestätigten Portalquelle.

Persönliche Notenkorrekturen und Einzelgewichte gehen in die persönliche Rechnung ein. Die Rechnung aus fiktiven Originaldaten verwendet Originalprofil und Originalnoten. Eine abgelegte fiktive Portal-Gesamtnote erscheint separat und fließt in keine Durchschnittsberechnung ein. Vorläufigkeit ist ein eigener Ergebnisstatus. Berechnete und simulierte Zeilen fließen nicht als tatsächliche Einzelbewertungen ein.

Der fachliche Abgleich markiert Konflikte anhand der von einer persönlichen Änderung betroffenen Originalwerte. Auf der Datenbankseite dient die gespeicherte Basisversion als konservatives Konfliktsignal, sobald sich die Originalversion geändert hat. Ein neues Importprofil neben einem älteren manuellen Profil führt ebenfalls zu einem Konflikthinweis. Konflikte bleiben sichtbar, während persönliche Anpassungen erhalten bleiben. Das Zurücksetzen entfernt die persönlichen Werte oder veröffentlicht einen Rücksetzstand des manuellen Profils. Damit wird das aktuelle Original wieder wirksam. Historische Regelversionen können mit heutigen Noten neu berechnet werden. Ein historischer Schnappschuss der Noten, eine automatische Umrechnung bei Skalensprüngen und der produktive Umgang mit Konflikten benötigen weitere fachliche Entscheidungen.

## Importierte Noten im Notencenter

- „Ajustar“ speichert eine eigene Note, ein eigenes Gewicht und bei Kategorienprofilen eine eigene Kategorie. Das Original bleibt sichtbar und unverändert. Eine Eingabe, die dem Original entspricht, gilt nicht als Anpassung.
- „Voltar à nota original“ entfernt eigene Note und eigenes Gewicht. Die Kategorie bleibt.
- „Notas importadas sem categoria“ ordnet mehrere Noten auf einmal ein. Jede Note wird einzeln gespeichert; nach einem Fehler kann dieselbe Auswahl erneut gespeichert werden.
- Die eigene Kategorie steht in `grade_entries.personal_category_id`. Sie muss zu einem eigenen Profil desselben Fachs und Zeitraums gehören, übersteht neue Importe und zählt nicht als Konflikt. Die Rechnung aus Originaldaten und Profile mit direkten Gewichten ignorieren sie.
- Portal-Gesamtnoten und archivierte Auswahlen lassen sich nicht anpassen.
- Grenze: Hat die Schule das Original nach einer Anpassung geändert, bleibt der Hinweis stehen, bis die Anpassung geändert oder entfernt wird.
