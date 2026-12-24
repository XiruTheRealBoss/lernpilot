import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { translateLyceumReport } from '../server/grading/lyceum-format.ts';
import { localReadingOptions, watchLyceum } from '../server/grading/lyceum-reader.ts';
import { fixtureAdmin, localDatabaseConfig } from '../tests/database/local-fixtures.ts';
import { prepareLocalEnvironment } from './local-supabase.ts';

// Reads the student's own report card from a portal window the student controls and stores it
// in the local database on this computer. Requires the school's permission.
// Usage: npm run lyceum:ler -- <local account>@example.test [year]
const [email, yearText = String(new Date().getFullYear())] = process.argv.slice(2);
const year = Number(yearText);
if (!email?.endsWith('@example.test') || !Number.isInteger(year) || year < 2000 || year > 2100) {
  throw new Error('Informe uma conta local @example.test e, se quiser, o ano.');
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const status = spawnSync(process.execPath, [join(root, 'node_modules/supabase/dist/supabase.js'), 'status', '--output', 'json'],
  { cwd: root, env: prepareLocalEnvironment(), encoding: 'utf8', timeout: 30_000 });
if (status.status !== 0) throw new Error('O Supabase local não está ligado.');
// Keys stay in this process and are never printed.
const values = JSON.parse(status.stdout) as Record<string, string>;
Object.assign(process.env, { LERNPILOT_DATABASE_TESTS: 'local-fixtures-only', SUPABASE_URL: values.API_URL,
  SUPABASE_PUBLISHABLE_KEY: values.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY });
const admin = fixtureAdmin(localDatabaseConfig());
let owner: string | undefined;
for (let page = 1; page <= 100 && !owner; page++) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 });
  if (error) throw new Error('Não foi possível procurar a conta local.');
  owner = data.users.find(user => user.email === email)?.id;
  if (data.users.length < 100) break;
}
if (!owner) throw new Error('Esta conta local não existe.');

console.info('Entre você mesmo na janela do Lyceum. O LernPilot abre o Boletim e as avaliações e fecha a janela sozinho.');
const browser = await chromium.launch({ headless: false, channel: 'msedge' });
let capture;
try { capture = await watchLyceum(browser, undefined, () => undefined, 15 * 60_000, true); }
finally { await browser.close(); }
const report = capture.report();
if (!report) {
  console.info('Nenhum boletim reconhecido. Nada foi salvo. Só os nomes dos campos, sem valores:');
  console.info(JSON.stringify(capture.structure(), null, 1));
  process.exit(1);
}
const { batch, notices } = translateLyceumReport(report, localReadingOptions(year, new Date()));
if (!batch.grades.length) {
  console.info('O boletim não trouxe notas que possam ser importadas. Nada foi salvo.', notices.map(({ code, count }) => ({ code, count })));
  process.exit(1);
}
const { data, error } = await admin.rpc('deliver_portal_batch', { p_owner: owner, p_batch: batch, p_notices: notices });
if (error || !data) throw new Error('A leitura não pôde ser guardada. Use uma conta local sem dados fictícios do portal.');
const undated = notices.find(({ code }) => code === 'no_date')?.count ?? 0;
console.info(`${undated} notas sem data; ${capture.opened} lista(s) aberta(s), avaliações lidas em ${capture.evaluatedSubjects} matéria(s).`);
if (undated) console.info('Só nomes de campos e endereços, sem valores:', JSON.stringify({ ...capture.structure(), paths: [...capture.paths], controls: capture.controls }));
console.info(`${batch.grades.length} notas prontas para conferir em /account/import. Nada foi salvo no Boletim ainda.`);
