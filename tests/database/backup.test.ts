import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chownSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { ACCOUNT_TERMS } from '../../src/shared/contracts/core.ts';
import { backupDue, BackupError, listBackups, makeBackup, restoreBackup, type Tools } from '../../scripts/database-backup.ts';

// A real PostgreSQL of its own, in a temporary folder and without a network port, with every migration of the project.
// Supabase Auth is replaced by the few tables below; all data is invented.
const installed = '/usr/lib/postgresql';
const bin = process.env.LERNPILOT_TEST_POSTGRES
  ?? join(installed, readdirSync(installed).sort((a, b) => Number(b) - Number(a))[0], 'bin');
const home = mkdtempSync(join(tmpdir(), 'lp-backup-'));
const data = join(home, 'data');
const folder = mkdtempSync(join(tmpdir(), 'lp-backup-files-'));
const tools: Tools = { program: 'env', before: [`PATH=${bin}`], connection: ['-h', home, '-U', 'supabase_admin'], database: 'postgres' };
const allowed = JSON.stringify({ allowed_by: 'guardian', terms_version: ACCOUNT_TERMS });
const ana = '6f1c1f0e-5d0e-4f43-9f0e-0a1b2c3d4e5f';
const ben = '7a2d2f1f-6e1f-4a54-8a1f-1b2c3d4e5f60';

// PostgreSQL refuses to run as root, as in a container.
const user = process.getuid?.() === 0 ? Number(spawnSync('id', ['-u', 'postgres'], { encoding: 'utf8' }).stdout) : undefined;
function server(tool: string, args: string[]) {
  const result = spawnSync(join(bin, tool), args, { encoding: 'utf8', uid: user, gid: user, cwd: home, stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(result.status, 0, result.stderr);
}
function sql(text: string, database = 'postgres'): string {
  const result = spawnSync(join(bin, 'psql'), ['-X', '-q', '-A', '-t', '-h', home, '-U', 'supabase_admin', '-d', database, '-v', 'ON_ERROR_STOP=1', '-f', '-'], { input: text, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

before(() => {
  if (user !== undefined) chownSync(home, user, user);
  server('initdb', ['-D', data, '-U', 'supabase_admin', '-A', 'trust', '--no-sync']);
  server('pg_ctl', ['-D', data, '-w', '-l', join(home, 'log'), '-o', `-c listen_addresses='' -c unix_socket_directories='${home}' -c fsync=off`, 'start']);
  sql(`
    create role anon; create role authenticated; create role service_role bypassrls; create role postgres; create role supabase_auth_admin;
    create schema auth; create schema supabase_migrations; grant usage on schema auth to anon, authenticated, service_role;
    create table auth.users (id uuid primary key, email text, encrypted_password text, raw_user_meta_data jsonb, last_sign_in_at timestamptz, created_at timestamptz default now());
    create table auth.sessions (id uuid primary key, user_id uuid references auth.users on delete cascade, not_after timestamptz, created_at timestamptz default now(), ip inet);
    create table auth.refresh_tokens (id bigserial primary key, token text, session_id uuid references auth.sessions on delete cascade);
    create table auth.audit_log_entries (id uuid primary key, payload json);
    create table auth.schema_migrations (version text primary key);
    insert into auth.schema_migrations values ('20250101000000');
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    create table supabase_migrations.schema_migrations (version text primary key, name text);`);
  const migrations = new URL('../../supabase/migrations/', import.meta.url);
  for (const file of readdirSync(migrations).sort()) {
    sql(`begin;\n${readFileSync(new URL(file, migrations), 'utf8')}\n;insert into supabase_migrations.schema_migrations values ('${file.slice(0, 14)}', 'x'); commit;`);
  }
  sql(`
    insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ('${ana}', 'ana@example.test', 'hash-of-ana', '${allowed}'), ('${ben}', 'ben@example.test', 'hash-of-ben', '${allowed}');
    insert into auth.sessions (id, user_id, ip) values ('${ana}', '${ana}', '192.0.2.7');
    insert into auth.refresh_tokens (token, session_id) values ('refresh-of-ana', '${ana}');
    insert into auth.audit_log_entries values ('${ana}', '{"who":"ana"}');
    insert into public.tasks (owner_id, title) values ('${ana}', 'Redação sobre ação e coração 📚'), ('${ana}', E'zwei\\nZeilen\\tund \\\\ Zeichen'), ('${ben}', 'Matemática');`);
});
after(() => {
  spawnSync(join(bin, 'pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { uid: user, gid: user, cwd: home });
  rmSync(home, { recursive: true, force: true });
  rmSync(folder, { recursive: true, force: true });
});

/** Everything that must come back, row for row. */
const state = () => sql(`select (select json_agg(t order by id) from public.tasks t)::text || (select json_agg(p order by id) from public.profiles p)::text || (select json_agg(u order by id) from auth.users u)::text
  || (select json_agg(l order by l::text) from public.learning_topics l)::text;`);
const day = (text: string) => new Date(`${text}T08:00:00Z`);

test('a backup is tested, private, and holds no sign-in and no address of a computer', () => {
  const made = makeBackup(tools, folder, day('2027-01-02'));
  assert.ok(made.tables > 14 && made.rows > 5);
  assert.equal(statSync(made.path).mode & 0o777, 0o600);
  assert.deepEqual(readdirSync(folder), ['lernpilot-20270102-080000.dump', 'lernpilot-20270102-080000.dump.sha256']);
  const text = spawnSync(join(bin, 'pg_restore'), ['-f', '-', made.path], { encoding: 'utf8' }).stdout;
  assert.match(text, /ana@example\.test/);
  assert.doesNotMatch(text, /refresh-of-ana|192\.0\.2\.7|"who"/);
  assert.equal(sql(`select count(*) from pg_database where datname = 'lernpilot_restore_test';`), '0');
});

test('brings back deleted and changed data exactly, and signs everybody out', () => {
  const was = state();
  const { path } = makeBackup(tools, folder, day('2027-01-03'));
  sql(`delete from auth.users where id = '${ben}'; update public.tasks set title = 'kaputt'; insert into public.tasks (owner_id, title) values ('${ana}', 'neu');`);
  assert.notEqual(state(), was);
  restoreBackup(tools, path);
  assert.equal(state(), was);
  assert.equal(sql('select count(*) from auth.sessions;'), '0');
  // The rules still hold: another account sees nothing.
  assert.equal(sql(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${ben}"}', true); select count(*) from public.tasks where owner_id = '${ana}'; rollback;`).split('\n').at(-1), '0');
  // and a new account still gets its profile from the trigger
  sql(`insert into auth.users (id, email, raw_user_meta_data) values ('8b3e3a2a-7f2a-4b65-9b2a-2c3d4e5f6071', 'neu@example.test', '${allowed}');`);
  assert.equal(sql('select count(*) from public.profiles;'), '3');
});

test('changes nothing when the file is broken or belongs to other migrations', () => {
  const was = state();
  const { path } = makeBackup(tools, folder, day('2027-01-04'));
  const broken = join(folder, 'broken.dump');
  const bytes = readFileSync(path);
  writeFileSync(broken, bytes);
  assert.throws(() => restoreBackup(tools, broken), /Prüfsumme/); // its checksum is missing
  writeFileSync(`${broken}.sha256`, readFileSync(`${path}.sha256`));
  writeFileSync(broken, bytes.subarray(0, bytes.length - 600)); // pg_restore alone would not notice
  assert.throws(() => restoreBackup(tools, broken), /unvollständig/);
  assert.equal(state(), was);
  sql(`insert into supabase_migrations.schema_migrations values ('20990101000000', 'x');`);
  try { assert.throws(() => restoreBackup(tools, path), /verschiedene Migrationen/); } finally { sql(`delete from supabase_migrations.schema_migrations where version = '20990101000000';`); }
  assert.equal(state(), was);
});

test('keeps no file that could not be tested, and says nothing of its content', () => {
  const elsewhere = { ...tools, database: 'gibt-es-nicht' };
  const count = readdirSync(folder).length;
  assert.throws(() => makeBackup(elsewhere, folder, day('2027-01-05')), (error: Error) => error instanceof BackupError && !/gibt-es-nicht|ana@/.test(error.message));
  assert.equal(readdirSync(folder).length, count);
});

test('deletes what is older than seven days, but never the newest and nothing else', () => {
  assert.equal(backupDue(folder, day('2027-01-04')), false);
  assert.equal(backupDue(folder, day('2027-01-05')), true);
  makeBackup(tools, folder, day('2027-01-10'));
  assert.deepEqual(listBackups(folder).map(item => new Date(item.madeAt).getUTCDate()), [10, 4, 3]);
  assert.ok(existsSync(join(folder, 'broken.dump')));
  makeBackup(tools, folder, day('2027-03-01'));
  assert.equal(listBackups(folder).length, 1);
  assert.deepEqual(readdirSync(folder).filter(name => name.startsWith('lernpilot-')), ['lernpilot-20270301-080000.dump', 'lernpilot-20270301-080000.dump.sha256']);
});
