import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { ACCOUNT_TERMS } from '../../src/shared/contracts/core.ts';
import { REFUSED_DAYS } from '../../src/shared/contracts/guardian.ts';
import { startPostgres } from './postgres.ts';

const ana = '6f1c1f0e-5d0e-4f43-9f0e-0a1b2c3d4e5f';
const ben = '7a2d2f1f-6e1f-4a54-8a1f-1b2c3d4e5f60';
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
let db: ReturnType<typeof startPostgres>;
before(() => { db = startPostgres(); });
after(() => db.stop());
beforeEach(() => {
  db.sql('delete from auth.users; delete from auth.audit_log_entries;');
  for (const [id, name] of [[ana, 'ana'], [ben, 'ben']]) db.addAccount(id, `${name}@example.test`, 'guardian', ACCOUNT_TERMS);
});
/** As the server does it: with the public key only. */
const clean = () => assert.ok(!db.as(null, 'select public.forget_expired_data()').startsWith('ERROR'));
const accounts = () => db.sql("select string_agg(split_part(email, '@', 1), ',' order by email) from auth.users;");

/** Every table of the app and of the login service in which this text stands anywhere. */
function tablesWith(text: string): string[] {
  const names = db.sql("select string_agg(quote_ident(table_schema) || '.' || quote_ident(table_name), ',') from information_schema.tables where table_schema in ('public', 'private', 'auth') and table_type = 'BASE TABLE';").split(',');
  return names.filter(name => db.sql(`select count(*) from ${name} t where t::text like '%${text}%';`) !== '0').sort();
}
/** One row in every table that belongs to an account, without the rules that only real use fulfils. */
function fill(owner: string) {
  const tables = db.sql("select string_agg(c.table_name, ',') from information_schema.columns c join information_schema.tables t using (table_schema, table_name) where c.table_schema = 'public' and c.column_name = 'owner_id' and t.table_type = 'BASE TABLE';").split(',');
  for (const table of tables) {
    if (db.sql(`select count(*) from public.${table} where owner_id = '${owner}';`) !== '0') continue;
    const needed = JSON.parse(db.sql(`select coalesce(json_agg(json_build_array(column_name, udt_name)), '[]') from information_schema.columns where table_schema = 'public' and table_name = '${table}' and is_nullable = 'NO' and column_default is null and is_identity = 'NO' and column_name <> 'owner_id';`)) as [string, string][];
    const values: Record<string, string> = { uuid: 'gen_random_uuid()', jsonb: "'{}'", bool: 'true', timestamptz: 'now()', date: 'current_date' };
    const checks = db.sql(`select coalesce(string_agg(format('alter table public.%I drop constraint %I;', '${table}', conname), ''), '') from pg_constraint where conrelid = 'public.${table}'::regclass and contype = 'c';`);
    // In a transaction that puts the checks back would refuse the rows; this database is thrown away afterwards.
    db.sql(`${checks} set session_replication_role = replica; insert into public.${table} (owner_id${needed.map(([name]) => `, ${name}`).join('')}) values ('${owner}'${needed.map(([, type]) => `, ${values[type] ?? "'1'"}`).join('')});`);
  }
  return tables;
}

test('accounts that nobody activated go after seven days without an e-mail', () => {
  const pending = (id: string, name: string, created: string, mailed: string) => {
    db.addAccount(id, `${name}@example.test`, 'guardian', ACCOUNT_TERMS);
    db.sql(`update auth.users set email_confirmed_at = null, created_at = now() - interval '${created}', confirmation_sent_at = now() - interval '${mailed}' where id = '${id}';`);
  };
  pending('00000000-0000-4000-8000-000000000001', 'old', '8 days', '8 days');
  pending('00000000-0000-4000-8000-000000000002', 'mailed-again', '8 days', '1 hour');
  pending('00000000-0000-4000-8000-000000000003', 'new', '6 days', '6 days');
  db.sql(`update auth.users set created_at = now() - interval '3 years' where id = '${ana}';`); // activated long ago: stays
  clean();
  assert.equal(accounts(), 'ana,ben,mailed-again,new');
});

test('a refused account goes after the promised days, with its traces in the sign-in log, and no other', () => {
  for (const [id, token] of [[ana, 'a'], [ben, 'b']]) {
    db.as(id, `select public.create_guardian_link('${hash(token)}')`);
    db.as(null, `select public.answer_guardian_link('${token}', false, '${ACCOUNT_TERMS}')`);
  }
  db.sql(`insert into auth.audit_log_entries (payload) values ('{"actor_id":"${ana}"}'), ('{"actor_id":"${ben}"}');
    update public.guardian_answers set answered_at = now() - interval '${REFUSED_DAYS} days' + interval '1 hour';`);
  clean();
  assert.equal(accounts(), 'ana,ben');
  db.sql(`update public.guardian_answers set answered_at = answered_at - interval '2 hours';`);
  db.as(null, `select public.answer_guardian_link('b', true, '${ACCOUNT_TERMS}')`); // changed their mind in time
  clean();
  assert.equal(accounts(), 'ben');
  assert.deepEqual(tablesWith(ana), []);
  // an old permission is no refusal
  db.sql(`update public.guardian_answers set answered_at = now() - interval '2 years';`);
  clean();
  assert.equal(accounts(), 'ben');
});

test('links, readings and sign-in logs go at their own time', () => {
  db.as(ana, `select public.create_guardian_link('${hash('a')}')`); db.as(ben, `select public.create_guardian_link('${hash('b')}')`);
  db.sql(`update public.guardian_links set expires_at = now() where owner_id = '${ana}';
    insert into auth.audit_log_entries (payload, created_at) values ('{}', now() - interval '91 days'), ('{}', now() - interval '89 days');
    insert into public.portal_deliveries (owner_id, connection, revision, batch, notices, received_at) select id, 'lyceum-local', 1, '{"grades":[1]}', '[]', now() - case when id = '${ana}' then interval '8 days' else interval '6 days' end from auth.users;`);
  clean();
  assert.equal(db.sql('select owner_id from public.guardian_links;'), ben);
  assert.equal(db.sql('select owner_id from public.portal_deliveries;'), ben);
  assert.equal(db.sql('select count(*) from auth.audit_log_entries;'), '1');
});

test('deleting the account removes it from every table', () => {
  const tables = fill(ana);
  assert.ok(tables.length >= 17, tables.join());
  db.sql(`insert into auth.audit_log_entries (payload) values ('{"actor_id":"${ana}"}');`);
  assert.deepEqual(tablesWith(ana), [...tables.map(name => `public.${name}`), 'auth.audit_log_entries', 'auth.sessions', 'auth.users', 'public.profiles'].sort());
  const now = Math.floor(Date.now() / 1000);
  const claims = JSON.stringify({ sub: ana, session_id: ana, exp: now + 600, amr: [{ method: 'password', timestamp: now }] });
  db.sql(`begin; set local role authenticated; set local "request.jwt.claims" = '${claims}'; select public.delete_own_account(); commit;`);
  assert.deepEqual(tablesWith(ana), []);
  assert.deepEqual(tablesWith('ana@example.test'), []);
  assert.equal(accounts(), 'ben');
});
