import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { translateLyceumReport } from '../server/grading/lyceum-format.ts';
import { localReadingOptions, watchLyceum } from '../server/grading/lyceum-reader.ts';
import type { ReaderMessage } from '../server/grading/lyceum-connection.ts';
import { requireLocalUrl } from '../server/config.ts';
import { uuidSchema } from '../src/shared/contracts/core.ts';
import { fixtureAdmin, localDatabaseConfig } from '../tests/database/local-fixtures.ts';
import { prepareLocalEnvironment } from './local-supabase.ts';

// Started by the local API for the signed-in student. Opens the school portal in its own window, where the
// student signs in, and stores the report card in the local database on this computer.
// The API itself never holds the key that can deliver portal data. Requires the school's permission.
const [ownerText, mode] = process.argv.slice(2);
const tell = (message: ReaderMessage) => new Promise<void>(done => { if (process.send) process.send(message, () => done()); else done(); });
const fail = async (reason: Extract<ReaderMessage, { state: 'failed' }>['reason']): Promise<never> => {
  await tell({ state: 'failed', reason });
  process.exit(1);
};
if (!process.send) throw new Error('Este programa é aberto pelo botão "Conectar ao Lyceum".');
const owner = uuidSchema.parse(ownerText);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Keys stay in this process and are never printed. */
async function connectDatabase() {
  const child = spawn(process.execPath, [join(root, 'node_modules/supabase/dist/supabase.js'), 'status', '--output', 'json'],
    { cwd: root, env: prepareLocalEnvironment(), stdio: ['ignore', 'pipe', 'ignore'], timeout: 30_000, windowsHide: true });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString('utf8'); });
  const code = await new Promise(done => { child.on('close', done); child.on('error', () => done(1)); });
  if (code !== 0) throw new Error('Local database unavailable.');
  const values = JSON.parse(output) as Record<string, string>;
  Object.assign(process.env, { LERNPILOT_DATABASE_TESTS: 'local-fixtures-only', SUPABASE_URL: values.API_URL,
    SUPABASE_PUBLISHABLE_KEY: values.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY });
  return fixtureAdmin(localDatabaseConfig());
}
const database = connectDatabase();
database.catch(() => undefined);
// Only an invented portal on this computer can replace the real one, for tests.
const invented = process.env.LERNPILOT_LYCEUM_TEST_PORTAL;
const portal = invented ? `${requireLocalUrl(invented, 'Test-Portal').origin}/aluno/` : undefined;

const browser = await chromium.launch({ headless: Boolean(invented), channel: 'msedge' }).catch(() => fail('browser'));
const stop = () => { void browser.close().finally(() => process.exit(1)); };
process.on('message', stop);
process.on('disconnect', stop);
const capture = await watchLyceum(browser, { portal, dates: mode === 'dates', onState: state => { void tell({ state }); } })
  .catch(() => fail('portal'));
await browser.close();
const report = capture.report();
if (!report || (mode === 'dates' && !capture.evaluatedSubjects)) {
  // Field names, control names and masked addresses only. Never values or identifiers.
  console.info(JSON.stringify({ lyceum: 'format', ...capture.structure(), paths: [...capture.paths], controls: capture.controls }));
}
if (!report) await fail(capture.signedInAt === null ? 'not_signed_in' : 'no_report');
const now = new Date();
const { batch, notices } = translateLyceumReport(report!, localReadingOptions(now.getFullYear(), now));
if (!batch.grades.length) await fail('no_grades');
const admin = await database.catch(() => fail('database'));
const { data, error } = await admin.rpc('deliver_portal_batch', { p_owner: owner, p_batch: batch, p_notices: notices });
if (error || !data) await fail('database');
const undated = notices.find(({ code }) => code === 'no_date')?.count ?? 0;
await tell({ state: 'done', grades: batch.grades.length, undated, seconds: capture.seconds });
process.exit(0);
