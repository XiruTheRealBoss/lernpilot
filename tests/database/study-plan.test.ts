import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { ACCOUNT_TERMS } from '../../src/shared/contracts/core.ts';
import { startPostgres } from './postgres.ts';

const ana = '6f1c1f0e-5d0e-4f43-9f0e-0a1b2c3d4e5f';
const ben = '7a2d2f1f-6e1f-4a54-8a1f-1b2c3d4e5f60';
const exam = '8b3e3a20-7f20-4b65-9b20-2c3d4e5f6071';
let db: ReturnType<typeof startPostgres>;
before(() => { db = startPostgres(); });
after(() => db.stop());
beforeEach(() => {
  db.sql('delete from auth.users;');
  for (const [id, name] of [[ana, 'ana'], [ben, 'ben']]) db.addAccount(id, `${name}@example.test`, 'guardian', ACCOUNT_TERMS);
  db.sql(`insert into public.exams (id, owner_id, title, scheduled_on) values ('${exam}', '${ana}', 'Prova', '2027-04-01');`);
});
const row = (day: number, kind: string, topic: string) => ({ day: `2027-03-${String(day).padStart(2, '0')}`, kind, topic });
const first = [row(29, 'learn', 'A'), row(30, 'learn', 'B'), row(31, 'review', 'A'), row(31, 'review', 'B')];
const save = (sessions: unknown, account = ana) => db.as(account, `select public.replace_study_plan('${exam}', '${JSON.stringify(sessions)}')`);
const list = (account = ana) => db.as(account, `select string_agg(concat_ws(' ', to_char(day, 'DD'), kind, topic, case when done_at is null then null else 'ok' end), ', ' order by day, position, topic) from public.study_sessions`);
const tick = (topic: string, account = ana) => db.as(account, `update public.study_sessions set done_at = now() where topic = '${topic}' and kind = 'learn'`);

test('a new plan replaces what is open, keeps what is done, and drops topics that left', () => {
  assert.equal(save(first), 't');
  assert.equal(list(), '29 learn A, 30 learn B, 31 review A, 31 review B');
  tick('A'); tick('B');
  assert.equal(save([row(29, 'review', 'A'), row(30, 'learn', 'C'), row(31, 'review', 'A'), row(31, 'review', 'C')]), 't');
  assert.equal(list(), '29 learn A ok, 30 learn C, 31 review A, 31 review C'); // A is not asked twice on the 29th
});

test('another account sees, changes and plans nothing here', () => {
  save(first);
  assert.equal(list(ben), ''); tick('A', ben);
  assert.equal(save([], ben), 'f');
  assert.equal(db.as(null, `select public.replace_study_plan('${exam}', '[]')`), 'ERROR 42501');
  assert.match(db.as(ben, `insert into public.study_sessions (owner_id, exam_id, day, position, kind, topic) values ('${ben}', '${exam}', '2027-03-01', 0, 'learn', 'x')`), /^ERROR 23503/);
  assert.match(db.as(ben, `insert into public.study_sessions (owner_id, exam_id, day, position, kind, topic) values ('${ana}', '${exam}', '2027-03-01', 0, 'learn', 'x')`), /^ERROR 42501/);
  assert.match(db.as(ana, `update public.study_sessions set topic = 'x'`), /^ERROR 42501/); // only ticking off
  assert.equal(list(), '29 learn A, 30 learn B, 31 review A, 31 review B');
});

test('refuses nonsense as a whole, and closes with the account', () => {
  save(first);
  for (const bad of [[row(1, 'learn', ' ')], [row(1, 'sleep', 'A')], [{ kind: 'learn', topic: 'A' }], Array(201).fill(row(1, 'learn', 'A'))]) assert.match(save(bad), /^ERROR 23/);
  assert.equal(list(), '29 learn A, 30 learn B, 31 review A, 31 review B');
  db.sql(`update public.account_consents set terms_version = '2027-01-03';`);
  assert.equal(list(), ''); assert.equal(save([]), 'f');
});

test('goes with the exam, and is in the own export', () => {
  save(first);
  assert.match(db.as(ana, "select public.export_own_data()->>'study_sessions'"), /"topic": "A"/);
  db.as(ana, `delete from public.exams where id = '${exam}'`);
  assert.equal(db.sql('select count(*) from public.study_sessions;'), '0');
});
