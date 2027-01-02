import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** How to reach the PostgreSQL tools: the program and the arguments before the name of the tool. */
export interface Tools { program: string; before: string[]; connection: string[]; database: string }
type Tool = 'psql' | 'pg_dump' | 'pg_restore';

/** The tools inside the database container, so that nothing has to be installed and the versions match. */
export const containerTools = (docker: string): Tools => ({
  program: docker, before: ['exec', '-i', 'supabase_db_lernpilot-integration'],
  connection: ['-h', '127.0.0.1', '-U', 'supabase_admin'], database: 'postgres',
});
/** Outside the project, because the development server hands out files from in there. */
export const backupFolder = (env: NodeJS.ProcessEnv = process.env) => env.LERNPILOT_BACKUP_DIR || join(homedir(), '.lernpilot', 'backups');

const SCHEMAS = ['public', 'private', 'auth', 'supabase_migrations'];
/** Sign-ins, open links, addresses of computers and logs: nobody needs them back, and nobody should find them in a file. */
const LEFT_OUT = ['sessions', 'refresh_tokens', 'mfa_amr_claims', 'mfa_challenges', 'one_time_tokens', 'flow_state', 'audit_log_entries',
  'saml_relay_states', 'oauth_authorizations', 'oauth_client_states', 'webauthn_challenges', 'schema_migrations'];
const TEST_DATABASE = 'lernpilot_restore_test';
const KEPT_DAYS = 7;
const DAY = 86_400_000;
const NAME = /^lernpilot-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)\.dump$/;

/** Says which step failed. What the tool wrote may contain rows, so it is never passed on. */
export class BackupError extends Error {}

function run(tools: Tools, tool: Tool, args: string[], { database = tools.database, input, from, to, step }: { database?: string; input?: string; from?: string; to?: string; step: string }): string {
  const files: number[] = [];
  const open = (path: string, flags: string) => { const file = openSync(path, flags, 0o600); files.push(file); return file; };
  try {
    const result = spawnSync(tools.program, [...tools.before, tool,
      // pg_restore refuses a database when it only reads the file
      ...(tool === 'pg_restore' && args.includes('-f') ? [] : [...tools.connection, '-d', database]), ...args], {
      input, encoding: 'utf8', windowsHide: true, timeout: 10 * 60_000, maxBuffer: 512 * 1024 * 1024,
      stdio: [from ? open(from, 'r') : 'pipe', to ? open(to, 'wx') : 'pipe', 'pipe'],
    });
    if (result.error || result.status !== 0) throw new BackupError(step);
    return result.stdout ?? '';
  } finally { files.forEach(closeSync); }
}
const query = (tools: Tools, sql: string, step: string, database?: string) =>
  run(tools, 'psql', ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { input: sql, step, database }).trim();

/** Rows of every table that is saved, and the number of access rules. */
function contents(tools: Tools, database?: string): Map<string, number> {
  const text = query(tools, `
    select format('%I.%I', schemaname, tablename) || ' ' ||
      (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I', schemaname, tablename), false, true, '')))[1]::text
    from pg_tables where schemaname in (${SCHEMAS.map(name => `'${name}'`)}) and not (schemaname = 'auth' and tablename in (${LEFT_OUT.map(name => `'${name}'`)}))
    union all select 'rls ' || count(*) from pg_class where relrowsecurity and relnamespace::regnamespace::text in ('public', 'private')
    union all select 'policies ' || count(*) from pg_policies where schemaname in ('public', 'private')
    union all select 'constraints ' || count(*) from pg_constraint where connamespace::regnamespace::text in ('public', 'private');`, 'Inhalt der Datenbank zählen', database);
  return new Map(text.split(/\r?\n/).filter(Boolean).map(line => { const cut = line.lastIndexOf(' '); return [line.slice(0, cut), Number(line.slice(cut + 1))]; }));
}

const fileName = (now: Date) => `lernpilot-${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}.dump`;
/** pg_restore takes a file that was cut off for a whole one and reports no error. */
const checksum = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const sumOf = (path: string) => `${path}.sha256`;
/** The newest first. */
export function listBackups(folder: string): { path: string; madeAt: number }[] {
  let names: string[];
  try { names = readdirSync(folder); } catch { return []; }
  return names.flatMap(name => {
    const match = NAME.exec(name);
    return match ? [{ path: join(folder, name), madeAt: Date.UTC(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], +match[6]) }] : [];
  }).sort((a, b) => b.madeAt - a.madeAt);
}
/** Deleted accounts must leave the backups too. Only the newest one stays when nothing newer exists. */
export function pruneBackups(folder: string, now: Date): number {
  const old = listBackups(folder).slice(1).filter(item => now.getTime() - item.madeAt > KEPT_DAYS * DAY);
  for (const { path } of old) { rmSync(path); rmSync(sumOf(path), { force: true }); }
  return old.length;
}
export const backupDue = (folder: string, now: Date) => now.getTime() - (listBackups(folder)[0]?.madeAt ?? 0) > 20 * 3_600_000;

export interface Backup { path: string; bytes: number; tables: number; rows: number }

/** Brings a backup into an empty database of its own, compares it and throws that database away. The real one is only read. */
function restoreTest(tools: Tools, path: string, atLeast: Map<string, number>, atMost: Map<string, number>): Map<string, number> {
  const drop = `drop database if exists ${TEST_DATABASE} with (force);`;
  query(tools, drop, 'Alte Testdatenbank löschen');
  try {
    query(tools, `create database ${TEST_DATABASE} template template0;`, 'Testdatenbank anlegen');
    query(tools, 'drop schema public;', 'Testdatenbank leeren', TEST_DATABASE);
    run(tools, 'pg_restore', ['--exit-on-error', '--single-transaction'], { database: TEST_DATABASE, from: path, step: 'Sicherung in die Testdatenbank einspielen' });
    const restored = contents(tools, TEST_DATABASE);
    for (const name of new Set([...atLeast.keys(), ...atMost.keys(), ...restored.keys()])) {
      // Somebody may have saved something while the copy was made.
      const limits = [atLeast.get(name) ?? 0, atMost.get(name) ?? 0];
      const count = restored.get(name) ?? -1;
      if (count < Math.min(...limits) || count > Math.max(...limits)) throw new BackupError(`Wiederherstellung stimmt nicht: ${name}`);
    }
    return restored;
  } finally { query(tools, drop, 'Testdatenbank löschen'); }
}

/** Saves the database, proves that the file can be restored and deletes old files. A file that fails the test is not kept. */
export function makeBackup(tools: Tools, folder: string, now = new Date(), prune = true): Backup {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const path = join(folder, fileName(now));
  const part = `${path}.part`;
  rmSync(part, { force: true });
  try {
    const before = contents(tools);
    run(tools, 'pg_dump', ['--format=custom', ...SCHEMAS.map(name => `--schema=${name}`), ...LEFT_OUT.map(name => `--exclude-table-data=auth.${name}`)], { to: part, step: 'Datenbank sichern' });
    const restored = restoreTest(tools, part, before, contents(tools));
    writeFileSync(sumOf(path), `${checksum(part)}\n`, { mode: 0o600 });
    renameSync(part, path);
    if (prune) pruneBackups(folder, now);
    const tables = [...restored].filter(([name]) => name.includes('.'));
    return { path, bytes: statSync(path).size, tables: tables.length, rows: tables.reduce((sum, [, count]) => sum + count, 0) };
  } finally { rmSync(part, { force: true }); }
}

const versions = (tools: Tools, database?: string) => query(tools, 'select version from supabase_migrations.schema_migrations order by 1;', 'Migrationen lesen', database);

/**
 * Replaces all data with that of the backup, in one step: it succeeds whole or changes nothing.
 * Tables and rules come from the migrations, so both sides must have the same ones.
 */
export function restoreBackup(tools: Tools, path: string): void {
  let expected = '';
  try { expected = readFileSync(sumOf(path), 'utf8').trim(); } catch { /* refused below */ }
  if (checksum(path) !== expected) throw new BackupError('Die Sicherung ist unvollständig, verändert oder ohne ihre Prüfsumme (.sha256)');
  const saved = run(tools, 'pg_restore', ['--data-only', '--schema=supabase_migrations', '--table=schema_migrations', '-f', '-'], { from: path, step: 'Migrationen der Sicherung lesen' });
  const inFile = [...saved.matchAll(/^(\d{14})\b/gm)].map(match => match[1]).sort().join('\n');
  if (inFile !== versions(tools).replace(/\r/g, '')) throw new BackupError('Sicherung und Datenbank haben verschiedene Migrationen');
  const data = run(tools, 'pg_restore', ['--data-only', '--disable-triggers', '--schema=auth', '--schema=public', '--schema=private', '-f', '-'], { from: path, step: 'Daten der Sicherung lesen' });
  const truncate = `do $$ declare names text; begin
    select string_agg(format('%I.%I', schemaname, tablename), ', ') into names from pg_tables
      where schemaname in ('public', 'private') or (schemaname = 'auth' and tablename <> 'schema_migrations');
    execute 'truncate ' || names || ' cascade';
  end $$;`;
  run(tools, 'psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-f', '-'],
    { input: `${truncate}\n${data}`, step: 'Daten einspielen' });
}
