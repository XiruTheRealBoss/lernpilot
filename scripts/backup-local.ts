import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { backupFolder, BackupError, containerTools, listBackups, makeBackup, restoreBackup } from './database-backup.ts';
import { prepareLocalEnvironment } from './local-supabase.ts';

const say = (text: string) => process.stdout.write(`${text}\n`);

function main([command = 'make', ...rest]: string[]): void {
  const folder = backupFolder();
  if (command === 'list') {
    const all = listBackups(folder);
    say(all.length ? all.map(item => item.path).join('\n') : 'Noch keine Sicherung vorhanden.');
    return;
  }
  const save = (prune = true) => {
    const made = makeBackup(containerTools(prepareLocalEnvironment().LERNPILOT_DOCKER_EXECUTABLE!), folder, undefined, prune);
    say(`Gesichert und Wiederherstellung geprüft: ${made.path}\n${made.tables} Tabellen, ${made.rows} Zeilen, ${Math.ceil(made.bytes / 1024)} KB`);
  };
  if (command === 'make' && !rest.length) { save(); return; }
  if (command === 'restore' && rest[0]) {
    const path = resolve(rest[0]);
    if (!existsSync(path)) throw new BackupError('Diese Datei gibt es nicht');
    if (rest[1] !== '--alles-ersetzen' || rest.length > 2) throw new BackupError('Das ersetzt alle Daten. Zum Bestätigen --alles-ersetzen anhängen');
    save(false); // the state before, in case this was the wrong file. Deletes nothing: the file may be an old one
    restoreBackup(containerTools(prepareLocalEnvironment().LERNPILOT_DOCKER_EXECUTABLE!), path);
    say('Wiederhergestellt. Alle müssen sich neu anmelden.');
    return;
  }
  throw new BackupError('Möglich sind: make, list, restore DATEI --alles-ersetzen');
}

try { main(process.argv.slice(2)); } catch (error) {
  process.stderr.write(`${error instanceof BackupError ? `Fehlgeschlagen: ${error.message}.` : 'Sicherung fehlgeschlagen. Läuft das lokale Supabase?'}\n`);
  process.exitCode = 1;
}
