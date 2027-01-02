# Datenbank sichern und wiederherstellen

Gilt für die lokale Testdatenbank. Dort stehen nur erfundene Daten.

## Was automatisch passiert

- Beim Starten und Stoppen des lokalen Supabase (`npm run supabase:start`, `npm run supabase:stop`) entsteht eine Sicherung, wenn die letzte älter als 20 Stunden ist.
- Vor `migration up` und vor `stop --no-backup` entsteht immer eine. Klappt sie nicht, wird der Befehl nicht ausgeführt.
- Jede Sicherung wird sofort geprüft: Sie wird in eine eigene Datenbank `lernpilot_restore_test` eingespielt und mit dem Original verglichen (Zeilen je Tabelle, Zugriffsregeln, Constraints). Danach wird diese Datenbank gelöscht. Eine Sicherung, die nicht besteht, wird nicht behalten.
- Sicherungen älter als sieben Tage werden beim nächsten Sichern gelöscht. Die neueste bleibt immer.

Die Dateien liegen in `.lernpilot/backups` im Benutzerordner, außerhalb des Projekts. Mit `LERNPILOT_BACKUP_DIR` lässt sich der Ort ändern. Zu jeder Datei gehört eine Prüfsumme (`.sha256`). Beide nur zusammen verschieben.

## Von Hand sichern

```powershell
npm run backup
```

```powershell
npm run backup -- list
```

## Wiederherstellen

Das lokale Supabase muss laufen. Der Befehl ersetzt **alle** Daten und Konten.

```powershell
npm run backup -- restore "C:\Users\NAME\.lernpilot\backups\lernpilot-20270102-080000.dump" --alles-ersetzen
```

1. Zuerst wird der jetzige Stand gesichert, falls es die falsche Datei war.
2. Prüfsumme und Migrationen werden verglichen. Passt etwas nicht, ändert sich nichts.
3. Die Daten werden in einem Schritt ersetzt: entweder ganz oder gar nicht.
4. Danach müssen sich alle neu anmelden.

Ist die Datenbank ganz verloren: `npm run supabase:start` legt sie mit allen Migrationen neu an, dann wie oben wiederherstellen. Stammt die Sicherung von einem älteren Stand des Projekts, zuerst diesen Stand auschecken, dort starten und wiederherstellen, dann zum neuen Stand wechseln und `node scripts/local-supabase.ts migration up` ausführen.

Kontrolle danach: anmelden, Fächer, Noten, Prüfungen und Aufgaben ansehen, dann `npm run test:database`.

## Was nicht in der Sicherung steht

Anmeldungen, Erneuerungs-Tokens, offene Einmal-Links, IP-Adressen und das Auth-Protokoll. Niemand braucht sie zurück. Passwörter stehen nur als Hash darin, so wie in der Datenbank.

## Restore-Test ohne Supabase

```bash
npm run test:backup
```

Startet ein eigenes, leeres PostgreSQL in einem temporären Ordner, spielt alle Migrationen ein, sichert, löscht und verändert Daten, stellt sie wieder her und vergleicht Zeile für Zeile. Braucht ein installiertes PostgreSQL unter Linux. Die CI führt ihn bei jedem PR aus.

## Grenzen

- Die Dateien sind nicht verschlüsselt und liegen auf demselben Rechner wie die Datenbank. Gegen einen Festplattenschaden helfen sie nicht. Vor echten Daten braucht es einen zweiten, verschlüsselten Ort.
- Wer sein Konto löscht, steht noch bis zu sieben Tage in alten Sicherungen, und länger, wenn in dieser Zeit niemand sichert. Nach einer Wiederherstellung sind solche Konten wieder da und müssen erneut gelöscht werden.
