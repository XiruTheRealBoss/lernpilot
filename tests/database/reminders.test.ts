import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { ACCOUNT_TERMS } from '../../src/shared/contracts/core.ts';
import { startPostgres } from './postgres.ts';

const ana = '6f1c1f0e-5d0e-4f43-9f0e-0a1b2c3d4e5f';
const ben = '7a2d2f1f-6e1f-4a54-8a1f-1b2c3d4e5f60';
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const phone = 'https://fcm.googleapis.com/fcm/send/phone-of-ana';
/** A zone in which it is this hour now, so that the test does not depend on when it runs. "Etc/GMT+3" is three hours behind. */
function zoneAt(hour: number): string {
  const behind = (new Date().getUTCHours() - hour + 36) % 24 - 12; // -12 … 11
  return behind === 0 ? 'Etc/GMT' : `Etc/GMT${behind > 0 ? '+' : '-'}${Math.abs(behind)}`;
}
const evening = zoneAt(19);
let db: ReturnType<typeof startPostgres>;
before(() => { db = startPostgres(); });
after(() => db.stop());
beforeEach(() => {
  db.sql('delete from auth.users;');
  for (const [id, name] of [[ana, 'ana'], [ben, 'ben']]) db.addAccount(id, `${name}@example.test`, 'guardian', ACCOUNT_TERMS);
});
const save = (account = ana, endpoint = phone, zone = evening, secret = 'server') => db.as(account, `select public.save_push_subscription('${endpoint}', '${zone}', '${hash(secret)}')`);
const take = (secret = 'server') => db.as(null, `select public.take_due_reminders('${secret}')`);
const exam = (days: number, zone = evening, owner = ana) => db.sql(`insert into public.exams (owner_id, title, scheduled_on) values ('${owner}', 'Segredo', (now() at time zone '${zone}')::date + ${days});`);
const lesson = (at: string, done = 'null') => db.sql(`insert into public.tasks (owner_id, title, due_at, completed_at) values ('${ana}', 'Segredo', ((now() at time zone '${evening}')::date + 1 + time '${at}') at time zone '${evening}', ${done});`);

test('reminds once on the evening before an exam or an open lesson, and says only which browser', () => {
  save();
  assert.equal(take(), ''); // nothing tomorrow
  exam(0); exam(2); lesson('23:59', 'now()');
  assert.equal(take(), ''); // today, later, or done
  lesson('23:59');
  assert.equal(take('somebody else'), '');
  assert.equal(take(), phone);
  assert.equal(take(), ''); // once a day
  db.sql("update public.push_subscriptions set last_sent_on = last_sent_on - 1; delete from public.tasks;");
  exam(1);
  assert.equal(take(), phone);
});

test('not in the afternoon and not late at night', () => {
  for (const hour of [17, 21]) { const zone = zoneAt(hour); exam(1, zone); save(ana, `${phone}-${hour}`, zone); }
  assert.equal(take(), '');
});

test('nobody is reminded after a refusal or before agreeing to the new text', () => {
  save(); exam(1);
  db.as(ana, `select public.create_guardian_link('${hash('link')}')`);
  db.as(null, `select public.answer_guardian_link('link', false, '${ACCOUNT_TERMS}')`);
  assert.equal(take(), '');
  assert.equal(save(), 'ERROR 42501');
  db.as(null, `select public.answer_guardian_link('link', true, '${ACCOUNT_TERMS}')`);
  db.sql(`update public.account_consents set terms_version = '2027-01-03';`);
  assert.equal(take(), '');
  db.sql(`update public.account_consents set terms_version = '${ACCOUNT_TERMS}';`);
  assert.equal(take(), phone);
});

test('one browser reminds one account, and only the owner or the server can end it', () => {
  save(); exam(1);
  save(ben);
  assert.equal(take(), ''); // Ben has nothing tomorrow, and Ana's exam is no longer his browser's business
  save();
  db.as(ben, `select public.drop_push_subscription('${phone}')`);
  db.as(null, `select public.forget_push_subscription('guess', '${phone}')`);
  assert.equal(db.sql('select owner_id from public.push_subscriptions;'), ana);
  db.as(ana, `select public.drop_push_subscription('${phone}')`);
  assert.equal(db.sql('select count(*) from public.push_subscriptions;'), '0');
  save(); db.as(null, `select public.forget_push_subscription('server', '${phone}')`);
  assert.equal(db.sql('select count(*) from public.push_subscriptions;'), '0');
});

test('no stranger reads an address, wrong input is refused, and the own one is in the own export', () => {
  save();
  for (const who of [null, ben]) assert.match(db.as(who, 'select endpoint from public.push_subscriptions'), /^ERROR 42501/);
  assert.equal(db.as(null, `select public.save_push_subscription('${phone}', 'UTC', '${hash('x')}')`), 'ERROR 42501');
  assert.equal(save(ana, phone, 'Mars/Base'), 'ERROR 23514');
  assert.equal(save(ana, 'http://example.test/not-encrypted'), 'ERROR 23514');
  for (let number = 0; number < 9; number++) assert.ok(!save(ana, `${phone}-${number}`).startsWith('ERROR'));
  assert.equal(save(ana, `${phone}-more`), 'ERROR 54000');
  assert.match(db.as(ana, "select public.export_own_data()->>'push_subscriptions'"), /phone-of-ana/);
  assert.match(db.as(ana, "select public.export_own_data()->>'guardian_answers'"), /^\[/);
});
