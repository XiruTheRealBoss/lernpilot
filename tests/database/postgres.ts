import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chownSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const installed = '/usr/lib/postgresql';
const bin = () => process.env.LERNPILOT_TEST_POSTGRES ?? join(installed, readdirSync(installed).sort((a, b) => Number(b) - Number(a))[0], 'bin');
export const hasPostgres = !!process.env.LERNPILOT_TEST_POSTGRES || existsSync(installed);

/** A real PostgreSQL of its own, in a temporary folder and without a network port, with every migration of the project.
 * Supabase Auth is replaced by the few tables below. */
export function startPostgres() {
  const home = mkdtempSync(join(tmpdir(), 'lp-postgres-'));
  const data = join(home, 'data');
  // PostgreSQL refuses to run as root, as in a container.
  const user = process.getuid?.() === 0 ? Number(spawnSync('id', ['-u', 'postgres'], { encoding: 'utf8' }).stdout) : undefined;
  const run = (tool: string, args: string[]) => spawnSync(join(bin(), tool), args, { encoding: 'utf8', uid: user, gid: user, cwd: home, stdio: ['ignore', 'pipe', 'pipe'] });
  const server = (tool: string, args: string[]) => { const result = run(tool, args); assert.equal(result.status, 0, result.stderr); };
  /** Output of the last statement, or the error as `ERROR CODE`. */
  function attempt(text: string): string {
    const result = spawnSync(join(bin(), 'psql'), ['-X', '-q', '-A', '-t', '-h', home, '-U', 'supabase_admin', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-f', '-'], { input: text, encoding: 'utf8' });
    if (result.status !== 0) return `ERROR ${/ERROR:\s+(\w{5}):/.exec(result.stderr)?.[1] ?? result.stderr}`;
    return result.stdout.trim();
  }
  function sql(text: string): string { const result = attempt(text); assert.ok(!result.startsWith('ERROR'), result); return result; }
  /** As the API does it: in a transaction of the role, with the token of the account. */
  function as(account: string | null, text: string): string {
    const claims = JSON.stringify(account ? { sub: account, session_id: account, exp: Math.floor(Date.now() / 1000) + 3600 } : {});
    return attempt(`begin; set local role ${account ? 'authenticated' : 'anon'}; set local "request.jwt.claims" = '${claims}'; ${text}; commit;`);
  }
  if (user !== undefined) chownSync(home, user, user);
  server('initdb', ['-D', data, '-U', 'supabase_admin', '-A', 'trust', '--no-sync']);
  server('pg_ctl', ['-D', data, '-w', '-l', join(home, 'log'), '-o', `-c listen_addresses='' -c unix_socket_directories='${home}' -c fsync=off`, 'start']);
  sql(`
    create role anon; create role authenticated; create role service_role bypassrls; create role postgres; create role supabase_auth_admin;
    create schema auth; grant usage on schema auth to anon, authenticated, service_role;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz default now(),
      email_confirmed_at timestamptz, confirmation_sent_at timestamptz, last_sign_in_at timestamptz);
    create table auth.sessions (id uuid primary key, user_id uuid references auth.users on delete cascade, not_after timestamptz, created_at timestamptz default now());
    create table auth.audit_log_entries (id uuid primary key default gen_random_uuid(), payload json, created_at timestamptz default now());
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;`);
  const migrations = new URL('../../supabase/migrations/', import.meta.url);
  sql(readdirSync(migrations).sort().map(file => readFileSync(new URL(file, migrations), 'utf8')).join('\n;\n'));
  return {
    sql, as, attempt,
    /** A confirmed account with an open sign-in; the session has the id of the account. */
    addAccount(id: string, email: string, allowedBy: 'guardian' | 'adult', terms: string) {
      sql(`insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values ('${id}', '${email}', '${JSON.stringify({ allowed_by: allowedBy, terms_version: terms })}', now());
        insert into auth.sessions (id, user_id) values ('${id}', '${id}');`);
    },
    stop() { run('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']); rmSync(home, { recursive: true, force: true }); },
  };
}
