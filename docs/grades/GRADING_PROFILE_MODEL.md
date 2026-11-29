# Bewertungsprofile und Speicher

Die einzige neue Tabelle `grading_profiles` enthält unveränderliche Versionen je Konto, Fach und Periode. Der Vorgänger ist über `based_on` referenziert, und jeder Versionsstand hat pro Herkunft höchstens einen Nachfolger. Persönliche und fiktiv importierte Versionen bleiben getrennt. Ein persönlicher Rücksetzstand verwendet `rules: null` und erhält frühere Versionen.

Die Kategorien sind im begrenzten Regelobjekt der Revision gespeichert. Ihre stabilen IDs verbinden entsprechende Kategorien über Revisionen hinweg. Eine separate Kategorientabelle würde für jede unveränderliche Version zusätzliche Zeilen benötigen. Datenbank und Zod validieren Struktur und Kategorie-IDs. Die Engine prüft die fachliche Berechenbarkeit der Regeln zusätzlich. Ein unvollständiger oder widersprüchlicher Entwurf kann gespeichert werden und liefert keinen scheinbaren Durchschnitt.

| Ergänzung | Zweck |
| --- | --- |
| `grading_profiles.rules` | Modus, bis zu 32 Kategorien, Prozentgewichte, Skala, Rundung, explizite Regeln für vorläufige Ergebnisse und fehlende Einzelgewichte |
| `grade_entries.grading_profile_id`, `category_id` | Zuordnung zur bekannten Version und Kategorie. Fremdschlüssel und Trigger prüfen dasselbe Konto, Fach, dieselbe Periode und Kategorie |
| `grade_entries.value` nullable | Ausstehende Bewertung. Eine echte Null bleibt numerisch null |
| `grade_entries.weight` | Wiederverwendetes Originalgewicht oder manuelles Einzelgewicht |
| `grade_kind` | Trennt Einzelbewertung von abgelegter Gesamtnote |
| `fixture_external_id`, `fixture_version` | Eindeutige lokale Test-Importkennung und Versionsstand des Originalwerts |
| `personal_value`, `personal_weight`, `personal_basis_version` | Eigene Werte getrennt vom Original und die Version, auf deren Basis sie gesetzt wurden |

Normale Konten erstellen ausschließlich manuelle Profile und können historische Revisionen nicht ändern. RLS prüft das eigene Konto und eine aktive Sitzung. Profilverlauf und Leistungsdaten kaskadieren bei Kontolöschung über das Core-Profil. Die Anwendung bietet gezieltes Löschen von Noten an. Ein separater Profilverlaufs-Löschdialog und Vorgaben für Backup-Aufbewahrung sind vor einem Einsatz mit echten Daten zu klären.
