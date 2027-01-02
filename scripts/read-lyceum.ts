import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { translateLyceumReport } from '../server/grading/lyceum-format.ts';
import { connectionName, LyceumFailure, localReadingOptions, maskedStudent, onlyPortal, openLyceum, schoolYear } from '../server/grading/lyceum-reader.ts';
import { readerCommand, type ReaderCommand, type ReaderMessage } from '../server/grading/lyceum-connection.ts';
import { requireLocalUrl } from '../server/config.ts';
import { uuidSchema } from '../src/shared/contracts/core.ts';
import { fixtureAdmin, localDatabaseConfig } from '../tests/database/local-fixtures.ts';
import { prepareLocalEnvironment } from './local-supabase.ts';

// Started by the local API for the signed-in student. Signs in to the school portal once, keeps that portal
// session open in a private browser window and stores the report card in the local database on this computer.
// The password arrives only over the private channel to the API: never as an argument, in a file or in a log.
// The API itself never holds the key that can deliver portal data. Requires the school's permission.
const [ownerText, readingText] = process.argv.slice(2);
const tell = (message: ReaderMessage) => new Promise<void>(done => { if (process.send) process.send(message, () => done()); else done(); });
const fail = async (reason: Extract<ReaderMessage, { state: 'failed' }>['reason']): Promise<never> => {
  await tell({ state: 'failed', reason });
  process.exit(1);
};
if (!process.send) throw new Error('Este programa é aberto pelo botão "Conectar ao Lyceum".');
const owner = uuidSchema.parse(ownerText);
/** The database takes the report card only while this number is the current one. */
const reading = uuidSchema.parse(readingText);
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

const commands: ReaderCommand[] = [];
let wake: () => void = () => undefined;
let stopping = false;
let shut: () => Promise<void> = async () => undefined;
const stop = () => { stopping = true; void shut().finally(() => process.exit(0)); };
process.on('message', message => {
  const parsed = readerCommand.safeParse(message);
  if (!parsed.success) return;
  if (parsed.data.type === 'stop') stop();
  else { commands.push(parsed.data); wake(); }
});
// Without LernPilot nobody may keep the portal session.
process.on('disconnect', stop);

const browser = await chromium.launch({ headless: true, channel: 'msedge', args: onlyPortal(portal) }).catch(() => fail('browser'));
shut = () => browser.close();
if (stopping) stop();
const lyceum = await openLyceum(browser, { portal });
let delivered = '';

async function deliver(dates: boolean) {
  await tell({ state: 'reading' });
  const capture = await lyceum.read(dates);
  if (dates && !capture.evaluatedSubjects) describe();
  // A report card that does not say whose it is, is never stored.
  const student = capture.student();
  if (!student) throw new LyceumFailure('no_report', 'student');
  const now = new Date();
  const { batch, notices } = translateLyceumReport(capture.report()!, localReadingOptions(connectionName(owner, student), capture.year ?? schoolYear(now), now));
  if (!batch.grades.length) await fail('no_grades');
  // An unchanged report card is not delivered again: an open preview stays valid.
  const content = createHash('sha256').update(JSON.stringify([{ ...batch, revision: 0 }, notices])).digest('hex');
  const changed = content !== delivered;
  if (changed) {
    const admin = await database.catch(() => fail('database'));
    const { data, error } = await admin.rpc('deliver_portal_batch', { p_owner: owner, p_batch: batch, p_notices: notices, p_run: reading });
    // The database keeps to the student whose grades were imported first.
    if (error?.code === '55006') await fail('other_student');
    // Cancelled, or connected again somewhere else.
    if (error?.code === '55000') await fail('stopped');
    if (error || !data) await fail('database');
    delivered = content;
  }
  await tell({ state: 'read', grades: batch.grades.length, undated: notices.find(({ code }) => code === 'no_date')?.count ?? 0,
    seconds: capture.seconds, changed, student: maskedStudent(student) });
}

/** Field names, control names and masked addresses only. Never values or identifiers. */
function describe() {
  const capture = lyceum.capture();
  console.info(JSON.stringify({ lyceum: 'format', ...capture.structure(), paths: [...capture.paths], controls: capture.controls }));
}

while (!stopping) {
  const command = commands.shift();
  if (!command) { await new Promise<void>(resolve => { wake = resolve; }); continue; }
  try {
    if (command.type === 'sign-in') {
      await tell({ state: 'signing_in' });
      await lyceum.signIn(command);
      command.password = '';
      await deliver(false);
    } else if (command.type === 'read') await deliver(command.dates);
  } catch (error) {
    if (stopping) break;
    // Only the reason. Browser errors can quote what was typed.
    const reason = error instanceof LyceumFailure ? error.reason : 'portal';
    console.info(JSON.stringify({ lyceum: reason, step: error instanceof LyceumFailure ? error.step : 'unexpected' }));
    if (reason === 'no_report' || reason === 'not_signed_in') describe();
    await browser.close().catch(() => undefined);
    await fail(reason);
  }
}
