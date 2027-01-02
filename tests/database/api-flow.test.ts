import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { createApiServer } from '../../server/app.ts';
import { loadServerConfig } from '../../server/config.ts';
import { SupabaseGateway } from '../../server/supabase-gateway.ts';
import { acceptTutorEvidence, toClientEvidence, type EvidenceDto } from '../../server/analytics/evidence.ts';
import { persistEvidence } from '../../server/analytics/supabase-evidence.ts';
import { emptyPortalState, fixtureProfile as portalProfile, localFixtureAdapter, portalScopeKey, reconcilePortal } from '../../server/grading/portal-import.ts';
import { translateLyceumReport } from '../../server/grading/lyceum-format.ts';
import { fictionalOptions, fictionalReport } from '../fixtures/lyceum-report.ts';
import { PORTAL_TERMS } from '../../src/shared/contracts/portal-import.ts';
import type { PortalBatchV1 } from '../../src/shared/contracts/school-portal.ts';
import { ACCOUNT_TERMS, type AuthUser, type TaskDto } from '../../src/shared/contracts/core.ts';
import {
  createTestAccount, databaseClient, deleteTestAccount, fixtureAdmin, localDatabaseConfig,
  verifyFixtureRemoval, type LocalDatabaseConfig, type TestAccount,
} from './local-fixtures.ts';

const frontendOrigin = 'http://127.0.0.1:5174';
interface BrowserSession { cookie: string; csrf: string; user?: AuthUser }

// Cleanup is the only place that may use an administrative key. Registration
// can create an Auth row even when a later HTTP response/verification fails, so
// find precisely this run's unique synthetic address if its ID was not returned.
async function cleanupRegistration(config: LocalDatabaseConfig, email: string): Promise<void> {
  const admin = fixtureAdmin(config);
  for (let page = 1; page <= 100; page++) {
    const result = await admin.auth.admin.listUsers({ page, perPage: 100 });
    if (result.error) throw new Error('Synthetic API registration cleanup lookup failed.');
    const user = result.data.users.find((candidate) => candidate.email === email);
    if (user) {
      if ((await admin.auth.admin.deleteUser(user.id)).error) throw new Error('Synthetic API registration cleanup failed.');
      await verifyFixtureRemoval(config, user.id);
      return;
    }
    if (result.data.users.length < 100) return;
  }
  throw new Error('Synthetic API registration cleanup lookup exceeded its local fixture limit.');
}

// No fake gateway or mock DB: real local HTTP -> SDK Auth -> PostgREST -> RLS.
// Configuration is checked before starting even the HTTP server or creating users.
/** The single-use token from the newest e-mail to this address in the local Mailpit. */
async function mailedToken(email: string, page: 'confirm-email' | 'reset-password'): Promise<string> {
  const mailpit = 'http://127.0.0.1:54324/api/v1';
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = await fetch(`${mailpit}/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    const found = await search.json() as { messages: { ID: string }[] };
    if (found.messages.length) {
      const { HTML } = await (await fetch(`${mailpit}/message/${found.messages[0].ID}`)).json() as { HTML: string };
      const token = new RegExp(`href="http://127\\.0\\.0\\.1:5174/${page}#token=([A-Za-z0-9_-]+)"`).exec(HTML)?.[1];
      assert.ok(token, 'The e-mail must link to its page with the single-use token.');
      return token;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('No e-mail arrived in the local Mailpit.');
}

test('real local API -> Supabase -> database reference flow', { timeout: 180_000 }, async (t) => {
  const database = localDatabaseConfig();
  const gatewayConfig = loadServerConfig({
    SUPABASE_URL: database.url,
    SUPABASE_PUBLISHABLE_KEY: database.publicKey,
    LERNPILOT_FRONTEND_ORIGIN: frontendOrigin,
    LERNPILOT_API_PORT: '8787',
  });
  const gateway = new SupabaseGateway(gatewayConfig);
  let serverClockOffset = 0;
  let completedRealRefreshes = 0;
  const refreshWithSupabase = gateway.refresh.bind(gateway);
  // Observe completed real Auth refreshes without retaining or exposing tokens.
  // This delegates unchanged to the SDK-backed gateway; it is not an Auth mock.
  gateway.refresh = async (refreshToken) => {
    const refreshed = await refreshWithSupabase(refreshToken);
    completedRealRefreshes++;
    return refreshed;
  };
  const server = createApiServer({ gateway, analytics: gateway.analytics, grading: gateway.grading, exams: gateway.exams, portal: gateway.portal,
    frontendOrigin, now: () => Date.now() + serverClockOffset });
  const accounts: TestAccount[] = [];
  const registrationEmail = `lernpilot-api-register-${randomUUID()}@example.test`;
  let registrationAttempted = false;
  try {
    const a = await createTestAccount(database, 'api-a'); accounts.push(a);
    const b = await createTestAccount(database, 'api-b'); accounts.push(b);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); });
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}`;

    const request = (path: string, method = 'GET', session?: BrowserSession, body?: unknown,
      extraHeaders: Record<string, string> = {}) => fetch(`${base}${path}`, {
      method, redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: {
        Origin: frontendOrigin,
        ...(session ? { Cookie: session.cookie, 'X-CSRF-Token': session.csrf } : {}),
        ...(session?.user ? { 'X-Lernpilot-User-Id': session.user.id } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    async function preSession(): Promise<BrowserSession> {
      const response = await request('/api/v1/auth/csrf');
      assert.equal(response.status, 200);
      const cookie = response.headers.get('set-cookie');
      assert.ok(cookie);
      assert.ok(cookie.includes('HttpOnly; SameSite=Strict'));
      const result = await response.json() as { data: { csrfToken: string } };
      assert.ok(result.data.csrfToken);
      return { cookie: cookie.split(';')[0], csrf: result.data.csrfToken };
    }
    async function login(account: TestAccount): Promise<BrowserSession> {
      const before = await preSession();
      const response = await request('/api/v1/auth/login', 'POST', before,
        { email: account.email, password: account.password });
      assert.equal(response.status, 200);
      const result = await response.json() as { data: { user: AuthUser; csrfToken: string } };
      assert.equal(result.data.user.id, account.id);
      const cookie = response.headers.get('set-cookie');
      assert.ok(cookie);
      assert.ok(cookie.includes('HttpOnly; SameSite=Strict'));
      assert.ok(cookie.split(';')[0] !== before.cookie, 'Login must rotate its opaque cookie.');
      assert.ok(result.data.csrfToken !== before.csrf, 'Login must rotate its CSRF value.');
      assert.equal((await request('/api/v1/auth/me', 'GET', before)).status, 401);
      return { cookie: cookie.split(';')[0], csrf: result.data.csrfToken, user: result.data.user };
    }
    async function tasks(session: BrowserSession): Promise<TaskDto[]> {
      const response = await request('/api/v1/tasks', 'GET', session);
      assert.equal(response.status, 200);
      return (await response.json() as { data: { tasks: TaskDto[] } }).data.tasks;
    }

    await t.test('anonymous protected reads require authentication', async () => {
      assert.equal((await request('/api/v1/tasks')).status, 401);
      assert.equal((await request('/api/v1/auth/me')).status, 401);
    });
    const sessionA = await login(a);
    const sessionB = await login(b);
    await t.test('NC1 catalogs and archival retain grades with owner isolation', async () => {
      const grades = '/api/v1/grades';
      const subjects = grades + '/subjects';
      const periods = grades + '/periods';
      const periodInput = { name: 'NC1 fiktive Periode', startsOn: '2026-01-01', endsOn: '2026-06-30' };
      async function result(response: Response, status: number) {
        assert.equal(response.status, status);
        return (await response.json()).data;
      }
      assert.equal((await request(grades + '/catalog')).status, 401);
      assert.equal((await request(subjects, 'POST', sessionA, { name: ' ', ownerId: b.id })).status, 400);
      assert.equal((await request(periods, 'POST', sessionA, { ...periodInput, endsOn: '2025-01-01' })).status, 400);
      const subject = await result(await request(subjects, 'POST', sessionA, { name: 'NC1 fiktives Fach' }), 201);
      const period = await result(await request(periods, 'POST', sessionA, periodInput), 201);
      const subjectUrl = subjects + '/' + subject.id;
      const periodUrl = periods + '/' + period.id;
      const own = { name: 'NC1 korrigiertes Fach', archived: false };
      const modifiedPeriod = { ...periodInput, endsOn: '2026-07-15', archived: false };
      const catalogB = await result(await request(grades + '/catalog', 'GET', sessionB), 200);
      assert.deepEqual(catalogB, { subjects: [], periods: [] });
      assert.equal((await request(subjectUrl, 'PATCH', sessionB, own)).status, 404);
      assert.equal((await request(periodUrl, 'PATCH', sessionB, modifiedPeriod)).status, 404);
      assert.deepEqual((await b.client.from('subjects').update({ name: 'fiktiv' }).eq('id', subject.id).select('id')).data, []);
      assert.equal((await result(await request(subjectUrl, 'PATCH', sessionA, own), 200)).name, own.name);
      assert.equal((await result(await request(periodUrl, 'PATCH', sessionA, modifiedPeriod), 200)).ends_on, modifiedPeriod.endsOn);
      const gradeInput = { subjectId: subject.id, periodId: period.id, value: null, scale: { min: 0, max: 10 }, recordedOn: '2026-02-01' };
      const draft = await result(await request(grades, 'POST', sessionA, gradeInput), 201);
      assert.equal(draft.label, 'Avaliação');
      assert.equal(draft.value, null);
      const edit = { kind: 'manual', value: 0, weight: 2, label: 'NC1 Fiktive Prüfung', recordedOn: '2026-02-02' };
      await result(await request(subjectUrl, 'PATCH', sessionA, { ...own, archived: true }), 200);
      assert.equal((await request(grades, 'POST', sessionA, gradeInput)).status, 400);
      assert.equal((await request(grades + '/' + draft.id, 'PATCH', sessionA, edit)).status, 400);
      assert.equal((await a.client.from('grade_entries').update({ value: 3 }).eq('id', draft.id)).error?.code, '23514');
      assert.equal((await a.client.from('grade_entries').update({ source: 'simulated', value: 3 }).eq('id', draft.id)).error?.code, '23514');
      const alternate = await result(await request(subjects, 'POST', sessionA, { name: 'NC1 anderes Fach' }), 201);
      assert.equal((await a.client.from('grade_entries').update({ subject_id: alternate.id }).eq('id', draft.id)).error?.code, '23514');
      assert.equal((await a.client.from('subjects').delete().eq('id', subject.id)).error?.code, '23503');
      const archived = await result(await request(grades + `?subjectId=${subject.id}&periodId=${period.id}`, 'GET', sessionA), 200);
      assert.equal(archived.entries[0].id, draft.id);
      await result(await request(subjectUrl, 'PATCH', sessionA, own), 200);
      await result(await request(periodUrl, 'PATCH', sessionA, { ...modifiedPeriod, archived: true }), 200);
      assert.equal((await request(grades, 'POST', sessionA, gradeInput)).status, 400);
      await result(await request(periodUrl, 'PATCH', sessionA, modifiedPeriod), 200);
      const graded = await result(await request(grades + '/' + draft.id, 'PATCH', sessionA, edit), 200);
      assert.deepEqual([graded.id, graded.value, graded.label, graded.recorded_on, graded.source],
        [draft.id, 0, edit.label, edit.recordedOn, 'manual']);
      assert.equal((await a.client.from('subjects').insert(Array.from({ length: 100 }, (_, i) =>
        ({ owner_id: a.id, name: `Fiktives Katalogfach ${i}` })))).error, null);
      const catalogA = await result(await request(grades + '/catalog', 'GET', sessionA), 200);
      assert.equal(catalogA.subjects.length, 102);
    });
    await t.test('grade targets: per scope, own account only, read-only when archived', async () => {
      const path = '/api/v1/grades/target';
      const subject = (await a.client.from('subjects').insert({ owner_id: a.id, name: 'Zielfach' }).select('id').single()).data!.id as string;
      const [first, second] = (await a.client.from('school_periods').insert(['Ziel 1', 'Ziel 2'].map(name =>
        ({ owner_id: a.id, name, starts_on: '2026-01-01', ends_on: '2026-06-30' }))).select('id')).data!.map(row => row.id as string);
      const foreignSubject = (await b.client.from('subjects').insert({ owner_id: b.id, name: 'Fremdes Zielfach' }).select('id').single()).data!.id as string;
      const read = async (session: BrowserSession, periodId = first) => {
        const response = await request(path + '?' + new URLSearchParams({ subjectId: subject, periodId }), 'GET', session);
        assert.equal(response.status, 200);
        return (await response.json()).data.target;
      };
      const save = async (session: BrowserSession, target: number | null, subjectId = subject) =>
        (await request(path, 'POST', session, { subjectId, periodId: first, target })).status;
      assert.equal((await request(path + '?' + new URLSearchParams({ subjectId: subject, periodId: first }))).status, 401);
      assert.equal(await read(sessionA), null);
      assert.equal(await save(sessionA, 7), 200);
      assert.equal(await save(sessionA, 7.25), 200);
      assert.equal(await read(sessionA), 7.25);
      assert.equal(await read(sessionA, second), null);
      // Simultaneous first saves from two tabs must not fail.
      assert.equal(await save(sessionA, null), 200);
      assert.deepEqual(await Promise.all([save(sessionA, 6), save(sessionA, 6)]), [200, 200]);

      assert.equal(await read(sessionB), null);
      assert.equal(await save(sessionB, 1), 400);
      assert.equal(await save(sessionB, null), 200);
      assert.equal(await save(sessionA, 1, foreignSubject), 400);
      const table = () => b.client.from('grade_targets');
      assert.deepEqual((await table().select('target').eq('owner_id', a.id)).data, []);
      assert.deepEqual((await table().update({ target: 1 }).eq('owner_id', a.id).select('target')).data, []);
      assert.deepEqual((await table().delete().eq('owner_id', a.id).select('target')).data, []);
      assert.equal((await table().insert({ owner_id: a.id, subject_id: subject, period_id: second, target: 1 })).error?.code, '42501');
      const anonymous = databaseClient(database).from('grade_targets');
      assert.equal((await anonymous.select('target')).error?.code, '42501');
      assert.equal((await fixtureAdmin(database).from('grade_targets').select('target')).error?.code, '42501');
      const own = () => a.client.from('grade_targets');
      assert.equal((await own().update({ owner_id: b.id }).eq('subject_id', subject)).error?.code, '42501');
      for (const target of ['NaN', 'Infinity', 1.00001, 1e7]) {
        assert.equal((await own().update({ target }).eq('subject_id', subject)).error?.code, '23514');
      }
      assert.equal(await read(sessionA), 6);

      for (const [name, id] of [['subjects', subject], ['school_periods', first]]) {
        assert.equal((await a.client.from(name).update({ archived: true }).eq('id', id)).error, null);
        assert.equal(await save(sessionA, 5), 400);
        assert.equal(await save(sessionA, null), 400);
        assert.equal(await read(sessionA), 6);
        assert.equal((await a.client.from(name).update({ archived: false }).eq('id', id)).error, null);
      }
      assert.equal(await save(sessionA, null), 200);
      assert.equal(await read(sessionA), null);
      assert.equal(await save(sessionA, 6), 200); // Left for the account deletion at the end of this suite.
    });
    await t.test('LA2.1 shared grades: revision history, scope, originals, overrides and LA1 links', async () => {
      const basePath = '/api/v1/grades';
      const evidence = '/api/v1/analytics/evidence';
      const date = '2026-01-15';
      const subjectId = randomUUID();
      const periodId = randomUUID();
      const otherPeriod = randomUUID();
      const categoryId = randomUUID();
      const subject = { id: subjectId, owner_id: a.id, name: 'Matemática' };
      const period = { id: periodId, owner_id: a.id, name: 'Fiktive Periode', starts_on: '2026-01-01', ends_on: '2026-06-30' };
      assert.equal((await a.client.from('subjects').insert(subject)).error, null);
      assert.equal((await a.client.from('school_periods').insert([period, { ...period, id: otherPeriod }])).error, null);
      const scope = { subjectId, periodId };
      const url = `${basePath}?subjectId=${subjectId}&periodId=${periodId}`;
      const scale = { min: 0, max: 10 };
      const rules = { mode: 'categories', scale, rounding: { method: 'half-away-from-zero', places: 2 },
        allowProvisional: true, missingWeight: 'equal', categories: [{ id: categoryId, name: 'Fiktive Kategorie', percent: 100 }] };
      const profileRoute = basePath + '/profiles';
      assert.equal((await request(url)).status, 401);
      assert.equal((await request(url, 'GET', sessionB)).status, 404);
      assert.equal((await request(profileRoute, 'POST', sessionA, { ...scope, rules }, { 'X-CSRF-Token': 'bad' })).status, 403);
      assert.equal((await request(profileRoute, 'POST', sessionA, { ...scope, rules },
        { 'X-Lernpilot-User-Id': b.id })).status, 409);
      assert.equal((await request(profileRoute, 'POST', sessionA, { ...scope, rules, ownerId: b.id })).status, 400);
      assert.equal((await request(profileRoute, 'POST', sessionB, { ...scope, rules })).status, 400);

      async function readResult(response: Response, status: number) {
        assert.equal(response.status, status);
        return (await response.json()).data;
      }
      const first = await readResult(await request(profileRoute, 'POST', sessionA, { ...scope, rules }), 201);
      const firstId: string = first.id;
      const second = await readResult(await request(profileRoute, 'POST', sessionA, { ...scope, rules, basedOn: firstId }), 201);
      assert.equal((await request(profileRoute, 'POST', sessionA, { ...scope, rules, basedOn: firstId })).status, 409);
      assert.equal((await request(profileRoute, 'POST', sessionA, { ...scope, periodId: otherPeriod, rules, basedOn: second.id })).status, 400);
      const storedProfile = { owner_id: a.id, subject_id: subjectId, period_id: periodId, rules };
      assert.ok((await a.client.from('grading_profiles').update({ rules }).eq('id', firstId)).error);
      assert.ok((await b.client.from('grading_profiles').insert({ ...storedProfile })).error);
      assert.deepEqual((await b.client.from('grading_profiles').select('id').eq('id', firstId)).data, []);
      assert.ok((await databaseClient(database).rpc('read_grading_scope', { target_subject: subjectId, target_period: periodId })).error);
      assert.equal((await b.client.rpc('read_grading_scope', { target_subject: subjectId, target_period: periodId })).data, null);

      const grade = { ...scope, label: 'Fiktive Leistung', recordedOn: date, value: 0, scale, categoryId, profileId: firstId, weight: 2 };
      assert.equal((await request(basePath, 'POST', sessionA, { ...grade, categoryId: randomUUID() })).status, 400);
      assert.equal((await request(basePath, 'POST', sessionA, { ...grade, periodId: otherPeriod })).status, 400);
      assert.equal((await request(basePath, 'POST', sessionA, { ...grade, source: 'imported' })).status, 400);
      const zero = await readResult(await request(basePath, 'POST', sessionA, grade), 201);
      const pending = await readResult(await request(basePath, 'POST', sessionA, { ...grade, value: null }), 201);
      assert.equal((await request(evidence, 'POST', sessionA, { schemaVersion: 1, subject: 'mathematics',
        source: 'school_grade', gradeId: pending.id })).status, 400);
      const la1 = await readResult(await request(evidence, 'POST', sessionA, { schemaVersion: 1, subject: 'mathematics',
        source: 'school_grade', gradeId: zero.id }), 201);
      let snapshot = await readResult(await request(url, 'GET', sessionA), 200);
      assert.equal(snapshot.entries.length, 2);
      assert.equal(snapshot.calculation.average, 0);
      assert.equal(snapshot.calculation.state, 'provisional');
      assert.equal(snapshot.calculation.profileId, second.id);
      const historical = await readResult(await request(url + '&profileId=' + firstId, 'GET', sessionA), 200);
      assert.equal(historical.calculation.profileId, firstId);
      await readResult(await request(basePath + '/' + pending.id, 'PATCH', sessionA, { kind: 'manual', value: 4, weight: 1 }), 200);
      const newlyGraded = await readResult(await request(evidence, 'POST', sessionA, { schemaVersion: 1, subject: 'mathematics',
        source: 'school_grade', gradeId: pending.id }), 201);
      assert.equal(newlyGraded.evidence.grade_id, pending.id);
      await readResult(await request(basePath + '/' + pending.id, 'PATCH', sessionA, { kind: 'manual', value: null, weight: 1 }), 200);
      assert.equal((await request(basePath + '/' + zero.id, 'DELETE', sessionB)).status, 404);
      assert.equal((await request(basePath + '/' + zero.id, 'DELETE', sessionA)).status, 200);
      assert.deepEqual((await a.client.from('learning_evidence').select('id').eq('id', la1.evidence.id)).data, []);

      const batch: PortalBatchV1 = {
        schemaVersion: 1, connection: 'local-fixture', revision: 1,
        subjects: [{ externalId: 'math', name: 'Matemática' }],
        periods: [{ externalId: 'term', name: period.name, startsOn: period.starts_on, endsOn: period.ends_on }],
        profiles: [{ ...rules, mode: 'categories', missingWeight: 'equal',
          rounding: { method: 'half-away-from-zero', places: 2 }, subject: 'math', period: 'term',
          categories: [{ externalId: 'cat', name: 'Fiktive Kategorie', percent: 100 }] }],
        grades: [{ externalId: 'example-grade', subject: 'math', period: 'term', category: 'cat',
          label: 'Fiktiver Import', kind: 'assessment', value: 6, scale, weight: 1, recordedOn: date }],
      };
      const mappings = [subjectId, periodId, categoryId];
      const state = reconcilePortal(emptyPortalState(batch.connection), await localFixtureAdapter(batch).read(), () => mappings.shift() ?? randomUUID());
      const fixtureId = state.grades.get('example-grade')!.id;
      const fixtureProfile = randomUUID();
      // This narrowed transport exists only in the local test runner, outside the client/API.
      const json = (value: unknown) => `convert_from(decode('${Buffer.from(JSON.stringify(value)).toString('hex')}', 'hex'), 'UTF8')::jsonb`;
      function applyFixture(data: typeof state, revisionId: string, basedOn: string | null) {
        const normalized = portalProfile(data.profiles.get(portalScopeKey('math', 'term'))!).original;
        const source = data.grades.get('example-grade')!.original;
        const payload = { id: fixtureId, owner_id: a.id, subject_id: data.subjects.get('math')!.id,
          period_id: data.periods.get('term')!.id, label: source.value.label, value: source.value.value,
          scale_min: source.value.scale!.min, scale_max: source.value.scale!.max, weight: source.value.weight,
          recorded_on: source.value.recordedOn, source: 'imported', fixture_external_id: 'fixture:example-grade',
          fixture_version: source.revision, grading_profile_id: revisionId, category_id: normalized.categories[0].id };
        const sql = `with fixture as (
          insert into public.grading_profiles (id, owner_id, subject_id, period_id, origin, external_version, rules, based_on)
          values ('${revisionId}', '${a.id}', '${subjectId}', '${periodId}', 'portal_fixture', ${data.revision},
            ${json(normalized)}, ${basedOn ? `'${basedOn}'` : 'null'}) on conflict (id) do nothing returning id)
          insert into public.grade_entries (id, owner_id, subject_id, period_id, label, value, scale_min, scale_max, weight, recorded_on,
          source, fixture_external_id, fixture_version, grading_profile_id, category_id)
          select g.id, g.owner_id, g.subject_id, g.period_id, g.label, g.value, g.scale_min, g.scale_max, g.weight, g.recorded_on,
            g.source, g.fixture_external_id, g.fixture_version, g.grading_profile_id, g.category_id
          from jsonb_populate_record(null::public.grade_entries, ${json(payload)}) g cross join fixture
          on conflict (owner_id, fixture_external_id) where fixture_external_id is not null do update
            set value = excluded.value, weight = excluded.weight, fixture_version = excluded.fixture_version,
                grading_profile_id = excluded.grading_profile_id
          where grade_entries.fixture_version < excluded.fixture_version;`;
        const setup = spawnSync(process.execPath, ['scripts/local-supabase.ts', 'db', 'query', sql], { timeout: 15_000, stdio: 'ignore' });
        assert.equal(setup.status, 0, 'Local normalized fixture persistence');
      }
      applyFixture(state, fixtureProfile, null);
      applyFixture(state, fixtureProfile, null);
      assert.ok((await a.client.from('grade_entries').update({ value: 10 }).eq('id', fixtureId)).error);
      assert.ok((await a.client.from('grade_entries').update({ fixture_version: 2 }).eq('id', fixtureId)).error);
      assert.ok((await a.client.from('grade_entries').insert({ owner_id: a.id, subject_id: subjectId, period_id: periodId,
        label: 'fiktiv', value: 8, scale_min: 0, scale_max: 10, recorded_on: date, source: 'imported',
        fixture_external_id: 'fixture:forged', fixture_version: 1 })).error);
      assert.equal((await request(basePath + '/' + fixtureId, 'PATCH', sessionB, { kind: 'override', value: 7, weight: 2 })).status, 404);
      const edited = await readResult(await request(basePath + '/' + fixtureId, 'PATCH', sessionA, { kind: 'override', value: 7, weight: 2 }), 200);
      assert.equal(edited.value, 6);
      assert.equal(edited.personal_value, 7);
      snapshot = await readResult(await request(url, 'GET', sessionA), 200);
      assert.equal(snapshot.calculation.average, 7);
      assert.equal(snapshot.portalOriginalCalculation.average, 6);
      const corrected = reconcilePortal(state, { ...batch, revision: 2,
        grades: [{ ...batch.grades[0], value: 8, weight: 3 }] }, randomUUID);
      const currentFixtureProfile = randomUUID();
      applyFixture(corrected, currentFixtureProfile, fixtureProfile);
      snapshot = await readResult(await request(url, 'GET', sessionA), 200);
      assert.deepEqual(snapshot.conflictedGradeIds, [fixtureId]);
      assert.equal(snapshot.calculation.average, 7);
      assert.equal(snapshot.portalOriginalCalculation.average, 8);
      assert.equal(snapshot.entries.filter((entry: { id: string }) => entry.id === fixtureId).length, 1);
      await readResult(await request(basePath + '/' + fixtureId, 'PATCH', sessionA, { kind: 'override', value: null, weight: null }), 200);
      await readResult(await request(profileRoute, 'POST', sessionA, { ...scope, rules: null, basedOn: second.id }), 201);
      snapshot = await readResult(await request(url, 'GET', sessionA), 200);
      assert.equal(snapshot.calculation.profileId, currentFixtureProfile);
      assert.equal(snapshot.calculation.average, 8);
      assert.deepEqual(snapshot.conflictedGradeIds, []);
    });
    const evidencePath = '/api/v1/analytics/evidence';
    const manual = { schemaVersion: 1, subject: 'mathematics', eventId: randomUUID(),
      source: 'manual', topicCode: 'fractions', occurredAt: '2026-11-29T10:24:01.800-03:00', earnedPoints: 2, maxPoints: 5 };

    await t.test('LA1 manual API validates actor, points, topics, race-safe retries and order scopes', async () => {
      assert.equal((await request(evidencePath)).status, 401);
      assert.equal((await request(evidencePath, 'POST', sessionA, manual, { 'X-CSRF-Token': 'invalid' })).status, 403);
      assert.equal((await request(evidencePath, 'POST', sessionA, manual, { 'X-Lernpilot-User-Id': b.id })).status, 409);
      for (const invalid of [{ ownerId: b.id }, { verification: 'server_verified' }, { maxPoints: 0 },
        { earnedPoints: 6 }, { topicCode: 'unknown-topic' }]) {
        assert.equal((await request(evidencePath, 'POST', sessionA, { ...manual, ...invalid })).status, 400);
      }
      const responses = await Promise.all(Array.from({ length: 2 }, () => request(evidencePath, 'POST', sessionA, manual)));
      assert.deepEqual(responses.map(response => response.status).sort(), [200, 201]);
      const records = await Promise.all(responses.map(response => response.json() as Promise<{ data: { evidence: EvidenceDto } }>));
      const record = records[0].data.evidence;
      assert.equal(record.id, records[1].data.evidence.id);
      assert.equal(record.verification, 'unverified');
      assert.equal('owner_id' in record, false);
      assert.equal((await request(evidencePath, 'POST', sessionA, { ...manual, earnedPoints: 3 })).status, 409);
      assert.equal((await request(evidencePath, 'POST', sessionA, { ...manual, eventId: randomUUID() })).status, 409);
      assert.equal((await request(evidencePath, 'POST', sessionA, {
        ...manual, topicCode: undefined, eventId: randomUUID(),
      })).status, 201);
      const page = await request(evidencePath + '?limit=1', 'GET', sessionA);
      const firstPage = (await page.json() as { data: { evidence: EvidenceDto[] } }).data.evidence;
      assert.equal(firstPage.length, 1);
      const next = await request(evidencePath + '?limit=1&after=' + firstPage[0].id, 'GET', sessionA);
      assert.equal((await next.json() as { data: { evidence: EvidenceDto[] } }).data.evidence.length, 1);
      const other = await request(evidencePath, 'GET', sessionB);
      assert.deepEqual((await other.json() as { data: { evidence: EvidenceDto[] } }).data.evidence, []);
      assert.equal((await request(evidencePath + '/' + record.id, 'DELETE', sessionB)).status, 404);
      assert.equal((await request(evidencePath + '/' + record.id, 'DELETE', sessionA)).status, 200);
    });

    await t.test('LA1 grade references bind to own mathematics grades and cascade on removal', async () => {
      const grade = async (account: TestAccount, name: string, source: string) => {
        const subject = randomUUID();
        const id = randomUUID();
        assert.equal((await account.client.from('subjects').insert({ id: subject, owner_id: account.id, name })).error, null);
        assert.equal((await account.client.from('grade_entries').insert({ id, owner_id: account.id,
          subject_id: subject, label: 'Fiktiver Test', recorded_on: '2026-11-29', value: 4,
          scale_min: 1, scale_max: 6, source })).error, null);
        return id;
      };
      const own = await grade(a, 'Mathematik', 'manual');
      const body = (gradeId: string) => ({ schemaVersion: 1, subject: 'mathematics', source: 'school_grade', gradeId });
      const created = await request(evidencePath, 'POST', sessionA, body(own));
      assert.equal(created.status, 201);
      const record = (await created.json() as { data: { evidence: EvidenceDto } }).data.evidence;
      assert.equal(record.topic_code, null);
      assert.equal(record.earned_points, null);
      assert.equal((await request(evidencePath, 'POST', sessionA, body(own))).status, 200);
      assert.equal((await request(evidencePath, 'POST', sessionB, body(own))).status, 400);
      assert.deepEqual((await b.client.from('current_learning_evidence').select('id').eq('id', record.id)).data, []);
      assert.equal((await request(evidencePath, 'POST', sessionA, { ...body(own), topicCode: 'fractions' })).status, 400);
      for (const [name, source] of [['Geschichte', 'manual'], ['Matemática', 'simulated'], ['Mathematik', 'calculated']]) {
        assert.equal((await request(evidencePath, 'POST', sessionA, body(await grade(a, name, source)))).status, 400);
      }
      const listed = async () => {
        const response = await request(evidencePath, 'GET', sessionA);
        assert.equal(response.status, 200);
        return (await response.json() as { data: { evidence: EvidenceDto[] } }).data.evidence;
      };
      assert.ok((await listed()).some(entry => entry.id === record.id));
      assert.equal((await a.client.from('grade_entries').update({ source: 'simulated' }).eq('id', own)).error, null);
      assert.ok(!(await listed()).some(entry => entry.id === record.id), 'An obsolete simulated grade cannot count as current evidence.');
      assert.equal((await request(evidencePath, 'POST', sessionA, body(own))).status, 409);
      assert.equal((await a.client.from('grade_entries').update({ source: 'manual' }).eq('id', own)).error, null);
      assert.ok((await listed()).some(entry => entry.id === record.id));
      const original = await a.client.from('grade_entries').select('subject_id').eq('id', own).single();
      assert.ok(original.data?.subject_id);
      assert.equal((await a.client.from('subjects').update({ name: 'Geschichte' }).eq('id', original.data.subject_id)).error, null);
      assert.ok(!(await listed()).some(entry => entry.id === record.id), 'A changed subject cannot count as mathematics evidence.');
      assert.equal((await request(evidencePath + '/' + record.id, 'DELETE', sessionA)).status, 200);
      assert.equal((await a.client.from('subjects').update({ name: 'Mathematik' }).eq('id', original.data.subject_id)).error, null);
      const recreated = await request(evidencePath, 'POST', sessionA, body(own));
      assert.equal(recreated.status, 201);
      const recreatedId = (await recreated.json() as { data: { evidence: EvidenceDto } }).data.evidence.id;
      assert.equal((await a.client.from('grade_entries').delete().eq('id', own)).error, null);
      assert.deepEqual((await a.client.from('learning_evidence').select('id').eq('id', recreatedId)).data, []);
    });

    await t.test('LA1 tutor fixture, catalog and Data API enforce trust and account boundaries', async () => {
      const anonymous = databaseClient(database);
      for (const table of ['learning_topics', 'topic_dependencies', 'assessment_items']) {
        const catalog = await a.client.from(table).select('*');
        assert.ok(catalog.data?.length);
        assert.ok((await anonymous.from(table).select('*')).error);
        assert.ok((await a.client.from(table).delete()).error);
      }
      assert.ok((await anonymous.from('learning_evidence').select('id')).error);
      assert.ok((await anonymous.from('current_learning_evidence').select('id')).error);
      const provider = { accessToken: a.accessToken, refreshToken: '', expiresAt: a.expiresAt * 1000, user: { id: a.id, email: a.email } };
      const row = toClientEvidence(provider, manual);
      for (const forbidden of [{ owner_id: b.id }, { verification: 'server_verified' },
        { earned_points: 6 }, { max_points: 0 }, { topic_code: 'unknown-topic' },
        { occurred_at: '10000-01-01 00:00:00+00' }]) {
        assert.ok((await a.client.from('learning_evidence').insert({ ...row, ...forbidden })).error);
      }
      const itemId = '84e3179b-13f0-4c89-a7ab-b71c3531960a';
      const event = { ...manual, source: 'ai_tutor', eventId: randomUUID(), attemptId: randomUUID(),
        itemId, attemptNumber: 1, earnedPoints: 2.5, hintsUsed: 1, assessmentMethod: 'ai_assessed' };
      // Fixture capability stays here; data reads and authorization checks use ordinary users.
      const fixture = fixtureAdmin(database);
      const write = (evidence: ReturnType<typeof toClientEvidence>) =>
        persistEvidence(a.client, evidence, input => fixture.from('learning_evidence').insert(input));
      const ingest = (input: unknown) => acceptTutorEvidence(provider, input, 'unverified', write);
      const result = await ingest(event);
      assert.equal(result.evidence.verification, 'unverified');
      assert.equal((await ingest(event)).created, false);
      await assert.rejects(ingest({ ...event, eventId: randomUUID() }), { status: 409 });
      await assert.rejects(ingest({ ...event, topicCode: 'roots', eventId: randomUUID(), attemptId: randomUUID() }), { status: 400 });
      await assert.rejects(ingest({ ...event, maxPoints: 6, eventId: randomUUID(), attemptId: randomUUID() }), { status: 400 });
      assert.throws(() => ingest({ ...event, assessmentMethod: 'deterministic' }));
      assert.throws(() => ingest({ ...event, topicCode: undefined }));
      assert.throws(() => ingest({ ...event, ownerId: b.id }));
      const diagnostic = { ...event, source: 'diagnostic_test', eventId: randomUUID(),
        attemptId: randomUUID(), attemptNumber: 2, assessmentMethod: 'deterministic' };
      assert.equal((await request(evidencePath, 'POST', sessionA, diagnostic)).status, 400);
      const verified = await acceptTutorEvidence(provider, diagnostic, 'deterministic-scoring-confirmed', async (entry) => {
        assert.equal((await a.client.from('learning_evidence').insert(entry)).error?.code, '42501');
        return write(entry);
      });
      assert.equal(verified.evidence.verification, 'server_verified');
      assert.deepEqual((await b.client.from('learning_evidence').select('id')).data, []);
      assert.deepEqual((await b.client.from('learning_evidence').delete().eq('id', verified.evidence.id).select('id')).data, []);
      assert.ok((await a.client.from('learning_evidence').update({ earned_points: 0 }).eq('id', verified.evidence.id)).error);
      assert.equal((await a.client.from('learning_evidence').select('id').eq('id', verified.evidence.id)).data?.length, 1);
    });
    let aTaskId = '';
    let bTaskId = '';

    await t.test('exams: own CRUD through the API, foreign subjects and accounts rejected', async () => {
      const path = '/api/v1/exams';
      const subject = (await a.client.from('subjects').insert({ owner_id: a.id, name: 'Prüfungsfach' }).select('id').single()).data!.id as string;
      const foreignSubject = (await b.client.from('subjects').insert({ owner_id: b.id, name: 'Fremdes Prüfungsfach' }).select('id').single()).data!.id as string;
      assert.equal((await request(path)).status, 401);
      const created = await request(path, 'POST', sessionA, { title: 'Fiktive Prova', scheduledOn: '2027-03-15', subjectId: subject });
      assert.equal(created.status, 201);
      const exam = (await created.json()).data.exam;
      assert.deepEqual([exam.title, exam.scheduledOn, exam.subjectId, exam.periodId], ['Fiktive Prova', '2027-03-15', subject, null]);
      const row = await a.client.from('exams').select('owner_id,scheduled_on').eq('id', exam.id).single();
      assert.deepEqual(row.data, { owner_id: a.id, scheduled_on: '2027-03-15' });
      assert.equal((await request(path, 'POST', sessionA, { title: 'Fremdes Fach', scheduledOn: '2027-03-16', subjectId: foreignSubject })).status, 400);
      assert.deepEqual((await (await request(path, 'GET', sessionB)).json()).data.exams, []);
      assert.equal((await request(`${path}/${exam.id}`, 'PATCH', sessionB, { title: 'Fremd' })).status, 404);
      assert.equal((await request(`${path}/${exam.id}`, 'DELETE', sessionB)).status, 404);
      const changed = await request(`${path}/${exam.id}`, 'PATCH', sessionA, { scheduledOn: '2027-03-22', subjectId: null });
      assert.equal(changed.status, 200);
      assert.deepEqual([(await changed.json()).data.exam.scheduledOn, (await a.client.from('exams').select('subject_id').eq('id', exam.id).single()).data?.subject_id],
        ['2027-03-22', null]);
      assert.equal((await request(`${path}/${exam.id}`, 'PATCH', sessionA, { subjectId: foreignSubject })).status, 400);
      assert.deepEqual((await (await request(path, 'GET', sessionA)).json()).data.exams.map((item: { id: string }) => item.id), [exam.id]);
      assert.equal((await request(`${path}/${exam.id}`, 'DELETE', sessionA)).status, 200);
      assert.deepEqual((await a.client.from('exams').select('id').eq('id', exam.id)).data, []);
    });
    await t.test('portal import: trusted delivery, confirmation, kept adjustments and account isolation', async () => {
      const path = '/api/v1/portal-import';
      const admin = fixtureAdmin(database);
      const deliver = (corrected: boolean, owner = a.id, change: Record<string, unknown> = {}) => {
        const { batch, notices } = translateLyceumReport(fictionalReport(corrected), fictionalOptions(corrected ? 2 : 1));
        return { p_owner: owner, p_batch: { ...batch, ...change }, p_notices: notices };
      };
      const preview = async (session: BrowserSession) => {
        const response = await request(path, 'GET', session);
        assert.equal(response.status, 200);
        return (await response.json()).data.preview;
      };
      const confirm = (session: BrowserSession, revision: number, subjects: unknown[] = [], periods: unknown[] = []) =>
        request(path, 'POST', session, { revision, subjects, periods });
      const imported = async () => (await a.client.from('grade_entries').select('id,label,value,personal_value,fixture_version,subject_id,period_id')
        .like('fixture_external_id', 'fixture-lyceum:%').order('fixture_external_id')).data!;
      const newPeriod = [{ externalId: '1', id: null }];

      assert.equal((await request(path)).status, 401);
      assert.equal(await preview(sessionA), null);
      assert.equal((await confirm(sessionA, 1)).status, 409);
      // Students can neither deliver a reading nor write the import tables.
      assert.equal((await a.client.rpc('deliver_portal_batch', deliver(false))).error?.code, '42501');
      assert.equal((await a.client.from('portal_deliveries').insert({ owner_id: a.id, connection: 'fixture-x', revision: 1, batch: {} })).error?.code, '42501');
      assert.equal((await a.client.from('portal_links').delete().eq('owner_id', a.id)).error?.code, '42501');
      for (const name of ['read_portal_import', 'confirm_portal_import']) {
        const parameters = name === 'read_portal_import' ? {} : { p_revision: 1, p_subjects: [], p_periods: [] };
        assert.equal((await databaseClient(database).rpc(name, parameters)).error?.code, '42501');
      }
      // Anything but a fictional connection, and rules we do not import yet, are refused.
      assert.equal((await admin.rpc('deliver_portal_batch', deliver(false, a.id, { connection: 'lyceum' }))).error?.code, '55000');
      const reading = await a.client.rpc('begin_portal_reading', { p_allowed_by: 'adult', p_terms_version: PORTAL_TERMS, p_school: true });
      assert.equal((await a.client.rpc('begin_portal_reading', { p_allowed_by: 'adult', p_terms_version: '2026-12-31', p_school: true })).error?.code, '23514');
      assert.equal((await admin.rpc('deliver_portal_batch', { ...deliver(false, a.id, { connection: 'lyceum' }), p_run: reading.data })).error?.code, '23514');
      assert.equal((await admin.rpc('deliver_portal_batch', deliver(false, a.id, { profiles: [{}] }))).error?.code, '22023');

      assert.equal((await admin.rpc('deliver_portal_batch', deliver(false))).data, true);
      assert.equal((await admin.rpc('deliver_portal_batch', deliver(false))).data, false);
      const own = (await a.client.from('subjects').insert({ owner_id: a.id, name: 'Importfach' }).select('id').single()).data!.id as string;
      const foreign = (await b.client.from('subjects').insert({ owner_id: b.id, name: 'Fremdes Importfach' }).select('id').single()).data!.id as string;
      assert.equal((await preview(sessionA)).grades.length, 4);
      assert.equal(await preview(sessionB), null);
      assert.equal((await confirm(sessionB, 1)).status, 409);
      assert.equal((await confirm(sessionA, 2)).status, 409);
      assert.equal((await confirm(sessionA, 1, [{ externalId: 'MAT-01', id: foreign }], newPeriod)).status, 400);
      assert.deepEqual(await imported(), []);
      assert.deepEqual((await a.client.from('portal_links').select('kind')).data, []); // The failed attempt left nothing behind.

      // Portuguese is left out for now; mathematics goes to an existing subject.
      const first = await confirm(sessionA, 1, [{ externalId: 'MAT-01', id: own }], newPeriod);
      assert.deepEqual(await first.json(), { data: { created: 3, updated: 0 } });
      let rows = await imported();
      assert.ok(rows.every(row => row.subject_id === own && row.fixture_version === 1));
      assert.deepEqual(await (await confirm(sessionA, 1)).json(), { data: { created: 0, updated: 0 } });
      const test1 = rows.find(row => row.label === 'Prova 1')!;
      assert.ok((await a.client.from('grade_entries').update({ value: 10 }).eq('id', test1.id)).error);
      assert.equal((await request(`/api/v1/grades/${test1.id}`, 'PATCH', sessionA, { kind: 'override', value: 9, weight: null })).status, 200);

      assert.equal((await admin.rpc('deliver_portal_batch', deliver(true))).data, true);
      assert.equal((await admin.rpc('deliver_portal_batch', deliver(false))).data, false);
      const status = (await preview(sessionA)).grades.map((row: { label: string; status: string }) => [row.label, row.status]);
      assert.deepEqual(status, [['Prova 1', 'conflict'], ['Prova 2', 'new'], ['Trabalho', 'unchanged'], ['Média oficial', 'changed'], ['Redação', 'new']]);
      assert.equal((await confirm(sessionA, 1)).status, 409);
      // An archived subject blocks its grades without failing the rest.
      assert.equal((await a.client.from('subjects').update({ archived: true }).eq('id', own)).error, null);
      assert.deepEqual(await (await confirm(sessionA, 2, [{ externalId: 'POR-01', id: null }])).json(), { data: { created: 1, updated: 0 } });
      assert.equal((await a.client.from('subjects').update({ archived: false }).eq('id', own)).error, null);
      assert.deepEqual(await (await confirm(sessionA, 2)).json(), { data: { created: 1, updated: 2 } });
      rows = await imported();
      const corrected = rows.find(row => row.id === test1.id)!;
      assert.deepEqual([corrected.value, corrected.personal_value, corrected.fixture_version], [7.5, 9, 2]);
      const scope = new URLSearchParams({ subjectId: own, periodId: corrected.period_id });
      const snapshot = (await (await request(`/api/v1/grades?${scope}`, 'GET', sessionA)).json()).data;
      assert.deepEqual(snapshot.conflictedGradeIds, [test1.id]);
      assert.ok((await preview(sessionA)).grades.every((row: { status: string }) => row.status === 'unchanged'));

      // The student sorts imported grades into own categories; the original stays untouched.
      const readResult = async (response: Response, status: number) => {
        assert.equal(response.status, status);
        return (await response.json()).data;
      };
      const category = randomUUID();
      const saveRules = async (percent: number, basedOn: string | null, mode = 'categories') => (await readResult(await request('/api/v1/grades/profiles', 'POST', sessionA, {
        subjectId: own, periodId: corrected.period_id, basedOn, rules: { mode, scale: { min: 0, max: 10 }, rounding: { places: 2, method: 'half-away-from-zero' },
          allowProvisional: true, missingWeight: 'equal', categories: mode === 'direct' ? [] : [{ id: category, name: 'Provas', percent }] },
      }), 201)).id as string;
      const read = async () => readResult(await request(`/api/v1/grades?${scope}`, 'GET', sessionA), 200);
      const patch = (id: string, body: unknown, session = sessionA) => request(`/api/v1/grades/${id}`, 'PATCH', session, body);
      const profile = await saveRules(100, null);
      assert.ok((await read()).calculation.problems.includes('unassigned_grade'));
      const assessments = (await read()).entries.filter((entry: { grade_kind: string }) => entry.grade_kind === 'assessment');
      const total = (await read()).entries.find((entry: { grade_kind: string }) => entry.grade_kind === 'official_total');
      const assign = { kind: 'override', value: null, weight: null, categoryId: category };
      assert.equal((await patch(test1.id, { ...assign, categoryId: randomUUID() })).status, 400);
      assert.equal((await patch(test1.id, assign, sessionB)).status, 404);
      assert.equal((await patch(total.id, assign)).status, 400);
      assert.ok((await a.client.from('grade_entries').update({ category_id: category, grading_profile_id: profile }).eq('id', test1.id)).error);
      for (const entry of assessments) await readResult(await patch(entry.id, { ...assign, value: entry.personal_value }), 200);
      const sorted = await read();
      assert.deepEqual(sorted.calculation.problems.filter((problem: string) => problem === 'unassigned_grade'), []);
      assert.notEqual(sorted.calculation.average, null);
      // Leaving the category out keeps it, and a new profile revision or a direct profile still works.
      await readResult(await patch(test1.id, { kind: 'override', value: 8, weight: null }), 200);
      const direct = await saveRules(100, await saveRules(100, profile), 'direct');
      const last = await read();
      assert.equal(last.calculation.profileId, direct);
      assert.deepEqual(last.calculation.problems, []);
      const kept = last.entries.find((entry: { id: string }) => entry.id === test1.id);
      assert.deepEqual([kept.value, kept.personal_value, kept.category_id, kept.personal_category_id], [7.5, 8, null, category]);
      // A later correction by the portal keeps the student's category.
      const { p_batch: batch } = deliver(true);
      const grades = batch.grades.map(grade => grade.label === 'Prova 1' ? { ...grade, value: 6 } : grade);
      assert.equal((await admin.rpc('deliver_portal_batch', deliver(true, a.id, { revision: 3, grades }))).data, true);
      assert.deepEqual(await (await confirm(sessionA, 3)).json(), { data: { created: 0, updated: 1 } });
      const updated = (await read()).entries.find((entry: { id: string }) => entry.id === test1.id);
      assert.deepEqual([updated.value, updated.personal_value, updated.personal_category_id], [6, 8, category]);
      assert.ok((await preview(sessionA)).grades.every((row: { status: string }) => row.status === 'unchanged'));
      assert.deepEqual((await b.client.from('portal_deliveries').select('owner_id')).data, []);
      assert.deepEqual((await b.client.from('portal_links').select('owner_id')).data, []);
    });
    await t.test('authenticated task creation reaches the database with the ordinary owner identity', async () => {
      for (const [session, owner, title] of [
        [sessionA, a, 'Synthetic HTTP task A'], [sessionB, b, 'Synthetic HTTP task B'],
      ] as const) {
        const response = await request('/api/v1/tasks', 'POST', session,
          { title, description: 'Fictional local reference flow', dueAt: '2026-12-01T15:00:00Z' });
        assert.equal(response.status, 201);
        const result = await response.json() as { data: { task: TaskDto } };
        const task = result.data.task;
        assert.equal(task.title, title); assert.equal(task.source, 'manual');
        const row = await owner.client.from('tasks').select('id,owner_id,title').eq('id', task.id).single();
        assert.equal(row.error, null); assert.equal(row.data?.owner_id, owner.id);
        assert.equal(row.data?.title, title);
        if (owner.id === a.id) aTaskId = task.id; else bTaskId = task.id;
      }
      assert.ok(aTaskId && bTaskId);
    });

    await t.test('A/B lists and foreign update/delete attempts preserve account isolation', async () => {
      assert.ok(aTaskId && bTaskId, 'Creation must succeed before the cross-account checks.');
      assert.deepEqual((await tasks(sessionA)).map((task) => task.id), [aTaskId]);
      assert.deepEqual((await tasks(sessionB)).map((task) => task.id), [bTaskId]);
      assert.equal((await request(`/api/v1/tasks/${aTaskId}`, 'PATCH', sessionB, { title: 'Forbidden B change' })).status, 404);
      assert.equal((await request(`/api/v1/tasks/${aTaskId}`, 'DELETE', sessionB)).status, 404);
      const unchanged = await a.client.from('tasks').select('title').eq('id', aTaskId).single();
      assert.equal(unchanged.error, null); assert.equal(unchanged.data?.title, 'Synthetic HTTP task A');
    });

    await t.test('stale tab identity gets 409 on reads, writes and logout without changing either account', async () => {
      const stale = { 'X-Lernpilot-User-Id': a.id };
      for (const [path, method, body] of [
        ['/api/v1/tasks', 'GET', undefined],
        ['/api/v1/tasks', 'POST', { title: 'Stale must not create' }],
        [`/api/v1/tasks/${bTaskId}`, 'PATCH', { title: 'Stale must not update' }],
        [`/api/v1/tasks/${bTaskId}`, 'DELETE', undefined],
        ['/api/v1/auth/logout', 'POST', undefined],
      ] as const) {
        const response = await request(path, method, sessionB, body, stale);
        assert.equal(response.status, 409);
        assert.equal((await response.json() as { error: { code: string } }).error.code, 'SESSION_CHANGED');
        assert.equal(response.headers.get('set-cookie'), null);
      }
      const wrongCsrf = await request('/api/v1/tasks', 'GET', { ...sessionB, csrf: sessionA.csrf });
      assert.equal(wrongCsrf.status, 409);
      assert.deepEqual((await tasks(sessionA)).map((task) => task.title), ['Synthetic HTTP task A']);
      assert.deepEqual((await tasks(sessionB)).map((task) => task.title), ['Synthetic HTTP task B']);
    });

    await t.test('real Auth refresh preserves the protected API and database identity', async () => {
      const before = completedRealRefreshes;
      try {
        // The dedicated local Auth configuration issues five-minute JWTs. Moving
        // only the API clock forward triggers its refresh branch immediately;
        // Auth and Postgres still validate real, correctly signed local tokens.
        // Five minutes remain below the local session's 30-minute idle limit.
        serverClockOffset = 300_000;
        const renewed = await request('/api/v1/auth/me', 'GET', sessionA);
        assert.equal(renewed.status, 200);
        const result = await renewed.json() as { data: { user: AuthUser } };
        assert.equal(result.data.user.id, a.id);
        assert.equal(completedRealRefreshes, before + 1, 'A real Supabase refresh must complete.');
      } finally {
        serverClockOffset = 0;
      }
      assert.deepEqual((await tasks(sessionA)).map((task) => task.id), [aTaskId]);
      assert.deepEqual((await tasks(sessionB)).map((task) => task.id), [bTaskId]);
    });

    await t.test('own update and delete are reflected in API and ordinary Data API reads', async () => {
      const changed = await request(`/api/v1/tasks/${aTaskId}`, 'PATCH', sessionA, { title: 'Updated synthetic A' });
      assert.equal(changed.status, 200);
      assert.equal((await changed.json() as { data: { task: TaskDto } }).data.task.title, 'Updated synthetic A');
      assert.equal((await a.client.from('tasks').select('title').eq('id', aTaskId).single()).data?.title, 'Updated synthetic A');
      assert.equal((await request(`/api/v1/tasks/${aTaskId}`, 'DELETE', sessionA)).status, 200);
      assert.deepEqual(await tasks(sessionA), []);
      const removed = await a.client.from('tasks').select('id').eq('id', aTaskId);
      assert.equal(removed.error, null); assert.deepEqual(removed.data, []);
      assert.equal((await tasks(sessionB)).length, 1);
    });

    await t.test('real Supabase logout rejects the old HttpOnly cookie while B remains signed in', async () => {
      assert.equal((await request('/api/v1/auth/logout', 'POST', sessionA)).status, 200);
      assert.equal((await request('/api/v1/auth/me', 'GET', sessionA)).status, 401);
      assert.equal((await request('/api/v1/tasks', 'GET', sessionA)).status, 401);
      assert.equal((await request('/api/v1/auth/me', 'GET', sessionB)).status, 200);
    });

    await t.test('fictional registration through the real API creates a protected usable local account', async () => {
      const before = await preSession();
      registrationAttempted = true;
      const response = await request('/api/v1/auth/register', 'POST', before,
        { email: registrationEmail, consent: { allowedBy: 'adult', terms: ACCOUNT_TERMS } });
      assert.equal(response.status, 202, 'The local configuration must require the e-mail confirmation.');
      assert.deepEqual(await response.json(), { data: { accepted: true } });
      const credentials = { email: registrationEmail, password: randomBytes(32).toString('base64url') };
      const signIn = async () => request('/api/v1/auth/login', 'POST', await preSession(), credentials);
      assert.equal((await signIn()).status, 401);
      // Real mail: Auth renders supabase/templates/confirmation.html and the local Mailpit catches it.
      const token = await mailedToken(registrationEmail, 'confirm-email');
      const confirm = async () => request('/api/v1/auth/confirm-email', 'POST', await preSession(), { token, password: credentials.password });
      assert.equal((await confirm()).status, 200);
      assert.equal((await confirm()).status, 400, 'A link must work only once.');
      const signedIn = await signIn();
      assert.equal(signedIn.status, 200);
      const result = await signedIn.json() as { data: { user: AuthUser; csrfToken: string } };
      assert.equal(result.data.user.email, registrationEmail);
      const cookie = signedIn.headers.get('set-cookie'); assert.ok(cookie);
      const registered = { user: result.data.user, csrf: result.data.csrfToken, cookie: cookie.split(';')[0] };
      assert.deepEqual(await tasks(registered), []);
      assert.equal((await request('/api/v1/auth/logout', 'POST', registered)).status, 200);
    });

    // Real mail: Auth renders supabase/templates/recovery.html and the local Mailpit catches it.
    await t.test('a recovery e-mail from the local stack changes the password once and ends the open session', async () => {
      const forgot = await request('/api/v1/auth/forgot-password', 'POST', await preSession(), { email: b.email });
      assert.equal(forgot.status, 202);
      const token = await mailedToken(b.email, 'reset-password');
      const password = randomBytes(32).toString('base64url');
      const reset = async () => request('/api/v1/auth/reset-password', 'POST', await preSession(), { token, password });
      assert.equal((await reset()).status, 200);
      assert.equal((await reset()).status, 400, 'A link must work only once.');
      assert.equal((await request('/api/v1/auth/me', 'GET', sessionB)).status, 401);
      assert.equal((await request('/api/v1/auth/login', 'POST', await preSession(), { email: b.email, password: b.password })).status, 401);
      const renewed = await login({ ...b, password });
      assert.equal((await request('/api/v1/auth/logout', 'POST', renewed)).status, 200);
    });
  } finally {
    let closeServer = Promise.resolve();
    if (server.listening) {
      server.closeAllConnections();
      closeServer = new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
    const cleanup = await Promise.allSettled([
      closeServer,
      ...accounts.map(async (account) => {
        await deleteTestAccount(database, account);
        await verifyFixtureRemoval(database, account.id);
      }),
      ...(registrationAttempted ? [cleanupRegistration(database, registrationEmail)] : []),
    ]);
    assert.ok(cleanup.every((result) => result.status === 'fulfilled'), 'A synthetic local API fixture requires cleanup.');
  }
});
