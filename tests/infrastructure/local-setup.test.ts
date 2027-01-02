import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ACCOUNT_TERMS } from '../../src/shared/contracts/core.ts';
import { PORTAL_TERMS } from '../../src/shared/contracts/portal-import.ts';
import { publicLocalEnvironment } from '../../scripts/configure-local-api.ts';
import { backupWanted } from '../../scripts/local-supabase.ts';

const url = 'http://127.0.0.1:54321';
const anon = `synthetic.${Buffer.from(JSON.stringify({ role: 'anon' })).toString('base64url')}.synthetic`;

test('the database asks for the same terms as the app', () => {
  const folder = new URL('../../supabase/migrations/', import.meta.url);
  const sql = readdirSync(folder).sort().map((file) => readFileSync(new URL(file, folder), 'utf8')).join('\n');
  for (const [name, date] of [['account_terms', ACCOUNT_TERMS], ['portal_terms', PORTAL_TERMS]]) {
    const dates = [...sql.matchAll(new RegExp(`function private\\.${name}\\(\\)[^']*'' as \\$\\$ select '([^']+)'`, 'g'))].map((match) => match[1]);
    assert.equal(dates.at(-1), date, name);
  }
});

test('local setup serializes only the public configuration and discards privileged fields', () => {
  const text = publicLocalEnvironment({ API_URL: url, ANON_KEY: anon, SERVICE_ROLE_KEY: 'private-fixture', JWT_SECRET: 'private-fixture' });
  assert.equal(text, `SUPABASE_URL=${url}\nSUPABASE_PUBLISHABLE_KEY=${anon}\nLERNPILOT_FRONTEND_ORIGIN=http://127.0.0.1:5174\n`);
  assert.ok(!text.includes('private-fixture'));
});

test('local setup rejects hosted and unexpected loopback projects', () => {
  for (const API_URL of ['https://example.test', 'http://127.0.0.1:54329', `${url}/other`]) {
    assert.throws(() => publicLocalEnvironment({ API_URL, ANON_KEY: anon }));
  }
});

test('local setup rejects privileged keys and environment-line injection', () => {
  const privileged = `synthetic.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.synthetic`;
  for (const ANON_KEY of [privileged, 'sb_secret_synthetic', `${anon}\nINJECTED=true`, undefined]) {
    assert.throws(() => publicLocalEnvironment({ API_URL: url, ANON_KEY }));
  }
});

test('saves the database once a day, and always before tables change or data goes', () => {
  const wanted = (command: string, due: boolean) => backupWanted(command.split(' '), () => due);
  assert.equal(wanted('start', true), 'after');
  assert.equal(wanted('stop', true), 'before');
  for (const command of ['start', 'stop', 'status', 'db query', 'migration list']) assert.equal(wanted(command, false), undefined);
  for (const command of ['migration up', 'stop --no-backup']) assert.equal(wanted(command, false), 'before');
});
