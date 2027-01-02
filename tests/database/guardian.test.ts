import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { ACCOUNT_TERMS } from '../../src/shared/contracts/core.ts';
import { PORTAL_TERMS } from '../../src/shared/contracts/portal-import.ts';
import { startPostgres } from './postgres.ts';

const ana = '6f1c1f0e-5d0e-4f43-9f0e-0a1b2c3d4e5f'; // under 18
const ben = '7a2d2f1f-6e1f-4a54-8a1f-1b2c3d4e5f60'; // says: adult
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
let db: ReturnType<typeof startPostgres>;
before(() => { db = startPostgres(); });
after(() => db.stop());
beforeEach(() => {
  db.sql('delete from auth.users;');
  db.addAccount(ana, 'ana@example.test', 'guardian', ACCOUNT_TERMS);
  db.addAccount(ben, 'ben@example.test', 'adult', ACCOUNT_TERMS);
  db.sql(`insert into public.tasks (owner_id, title) values ('${ana}', 'Redação');`);
});
const link = (token: string, account = ana) => assert.match(db.as(account, `select public.create_guardian_link('${hash(token)}')`), /^20/);
const answer = (token: string, allowed: boolean, terms = ACCOUNT_TERMS) => db.as(null, `select public.answer_guardian_link('${token}', ${allowed}, '${terms}')->>'state'`);
const connect = (account = ana) => db.as(account, `select public.begin_portal_reading('guardian', '${PORTAL_TERMS}', true)`);
const tasks = () => db.as(ana, 'select count(*) from public.tasks');
const uuid = /^[0-9a-f-]{36}$/;

test('real data needs the answer of the guardian, with time and version', () => {
  assert.equal(connect(), 'ERROR LPG01');
  assert.match(connect(ben), uuid); // an adult answers alone
  link('token-of-ana');
  assert.equal(connect(), 'ERROR LPG01'); // a link is no answer
  assert.deepEqual(JSON.parse(db.as(null, "select public.view_guardian_link('token-of-ana')")), { account: 'a•••@example.test', state: 'none', answeredAt: null });
  assert.equal(answer('token-of-ana', true), 'allowed');
  assert.match(connect(), uuid);
  const [row] = JSON.parse(db.as(ana, 'select json_agg(t) from (select terms_version, allowed, answered_at from public.guardian_answers) t'));
  assert.equal(row.terms_version, ACCOUNT_TERMS);
  assert.ok(Math.abs(Date.now() - Date.parse(row.answered_at)) < 60_000);
});

test('taking the permission back closes the account at once, also for a reading under way', () => {
  link('token-of-ana'); answer('token-of-ana', true);
  const run = connect();
  const batch = (revision: number) => JSON.stringify({ schemaVersion: '1', connection: 'lyceum-local', revision, subjects: [], periods: [], profiles: [],
    grades: [{ externalId: 'g1', category: null }] });
  const deliver = (revision: number) => db.attempt(`set role service_role; select public.deliver_portal_batch('${ana}', '${batch(revision)}', '[]', '${run}');`);
  assert.equal(deliver(1), 't');
  assert.equal(tasks(), '1');

  assert.equal(answer('token-of-ana', false), 'refused');
  assert.equal(tasks(), '0');
  assert.match(db.as(ana, `insert into public.tasks (owner_id, title) values ('${ana}', 'neu')`), /^ERROR/);
  assert.equal(deliver(2), 'ERROR 55000');
  assert.equal(connect(), 'ERROR 42501');
  assert.equal(db.sql(`select count(*) from public.portal_deliveries where owner_id = '${ana}';`), '0');
  assert.equal(db.sql(`select count(*) from public.portal_consents where owner_id = '${ana}' and ended_at is null;`), '0');
  // the student cannot answer the question again to get around it
  db.as(ana, `select public.accept_account_terms('adult', '${ACCOUNT_TERMS}')`);
  assert.equal(tasks(), '0');
  // but may still take the data away
  assert.equal(db.as(ana, "select jsonb_array_length(public.export_own_data()->'tasks')"), '1');

  assert.equal(answer('token-of-ana', true), 'allowed'); // the same link opens it again, nothing is lost
  assert.equal(tasks(), '1');
  assert.equal(db.sql(`select string_agg(allowed::text, ',' order by id) from public.guardian_answers where owner_id = '${ana}';`), 'true,false,true');
});

test('a real reading from before cannot be saved without the guardian, an invented one can', () => {
  const batch = (connection: string) => JSON.stringify({ schemaVersion: '1', connection, revision: 1, subjects: [], periods: [], profiles: [], grades: [{ externalId: 'g1' }] });
  const save = () => db.as(ana, "select public.confirm_portal_import(1, '[]', '[]')");
  db.sql(`insert into public.portal_deliveries (owner_id, connection, revision, batch, notices) values ('${ana}', 'lyceum-local', 1, '${batch('lyceum-local')}', '[]');`);
  assert.equal(save(), 'ERROR LPG01');
  db.sql(`update public.portal_deliveries set connection = 'fixture-a', batch = '${batch('fixture-a')}';`);
  assert.notEqual(save(), 'ERROR LPG01');
  db.sql(`update public.portal_deliveries set connection = 'lyceum-local', batch = '${batch('lyceum-local')}';`);
  link('token-of-ana'); answer('token-of-ana', true);
  assert.notEqual(save(), 'ERROR LPG01');
});

test('a refusal also closes an account that calls itself adult', () => {
  link('token-of-ben', ben);
  assert.equal(answer('token-of-ben', false), 'refused');
  assert.match(connect(ben), /^ERROR/);
});

test('the student cannot undo a refusal with another link', () => {
  link('of-the-student'); answer('of-the-student', true); // answered before, so it stays valid
  link('of-the-mother'); answer('of-the-mother', true);
  link('unused');
  assert.equal(answer('of-the-mother', false), 'refused');
  assert.equal(db.as(ana, `select public.create_guardian_link('${hash('new')}')`), 'ERROR LPG03');
  for (const other of ['of-the-student', 'unused']) {
    assert.equal(answer(other, true), 'ERROR LPG03');
    assert.equal(answer(other, false), 'refused'); // refusing once more does not hand the decision over
    assert.equal(answer(other, true), 'ERROR LPG03');
  }
  assert.equal(tasks(), '0');
  assert.equal(answer('of-the-mother', true), 'allowed');
  assert.equal(tasks(), '1');
  link('new');
});

test('a link works for seven days, a new one replaces it, and the one that answered stays', () => {
  link('first'); link('second');
  assert.equal(answer('first', true), 'ERROR LPG02');
  db.sql("update public.guardian_links set expires_at = now();");
  assert.equal(answer('second', true), 'ERROR LPG02');
  link('third'); answer('third', true); link('fourth');
  assert.equal(answer('third', false), 'refused');
  assert.equal(db.as(null, "select public.view_guardian_link('unknown')"), 'ERROR LPG02');
});

test('a new text needs a new answer for real data', () => {
  link('token-of-ana');
  assert.equal(answer('token-of-ana', true, '2020-01-01'), 'ERROR 23514');
  answer('token-of-ana', true);
  db.sql(`update public.guardian_answers set terms_version = '2020-01-01';`);
  assert.equal(db.as(ana, "select public.own_guardian()->>'state'"), 'outdated');
  assert.equal(connect(), 'ERROR LPG01');
  answer('token-of-ana', true);
  assert.match(connect(), uuid);
});

test('a new text closes the account until the student agrees again', () => {
  const tasks = () => db.as(ana, 'select count(*) from public.tasks');
  assert.equal(tasks(), '1');
  db.sql(`update public.account_consents set terms_version = '2027-01-02' where owner_id = '${ana}';`);
  assert.equal(tasks(), '0');
  assert.match(db.as(ana, "select public.accept_account_terms('guardian', '2027-01-02')"), /^ERROR/); // the old text no longer counts
  db.as(ana, `select public.accept_account_terms('guardian', '${ACCOUNT_TERMS}')`);
  assert.equal(tasks(), '1');
});

test('the same answer twice is stored once, and a refusal is possible after any number of answers', () => {
  link('token-of-ana'); answer('token-of-ana', true); answer('token-of-ana', true);
  assert.equal(db.sql('select count(*) from public.guardian_answers;'), '1');
  db.sql(`insert into public.guardian_answers (owner_id, token_hash, terms_version, allowed) select '${ana}', '${hash('token-of-ana')}', '${ACCOUNT_TERMS}', true from generate_series(1, 99);`);
  assert.equal(answer('token-of-ana', false), 'refused');
  assert.equal(answer('token-of-ana', true), 'ERROR 54000');
});

test('nobody reads links or answers of somebody else, and no fingerprint leaves the database', () => {
  link('token-of-ana'); answer('token-of-ana', true); link('next');
  assert.equal(db.as(ben, 'select count(id) from public.guardian_answers'), '0');
  for (const question of ['select token_hash from public.guardian_answers', 'select * from public.guardian_links',
    `select private.guardian_state('${ana}')`, `update public.guardian_answers set allowed = true`]) assert.equal(db.as(ana, question), 'ERROR 42501');
  assert.equal(db.as(null, 'select * from public.guardian_answers'), 'ERROR 42501');
  assert.equal(db.as(null, `select public.create_guardian_link('${hash('x')}')`), 'ERROR 42501');
  const copy = db.as(ana, 'select public.export_own_data()');
  assert.equal(JSON.parse(copy).guardian_answers.length, 1);
  assert.ok(!copy.includes(hash('token-of-ana')) && !copy.includes('token_hash'));
  db.sql(`delete from auth.users where id = '${ana}';`);
  assert.equal(db.sql('select (select count(*) from public.guardian_answers) + (select count(*) from public.guardian_links);'), '0');
});
