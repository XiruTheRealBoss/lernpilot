import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createApiServer } from '../../server/app.ts';
import { loadServerConfig } from '../../server/config.ts';
import { SupabaseGateway } from '../../server/supabase-gateway.ts';
import { acceptTutorEvidence, toClientEvidence, type EvidenceDto } from '../../server/analytics/evidence.ts';
import { persistEvidence } from '../../server/analytics/supabase-evidence.ts';
import type { AuthUser, TaskDto } from '../../src/shared/contracts/core.ts';
import {
  createTestAccount, databaseClient, deleteTestAccount, fixtureAdmin, localDatabaseConfig,
  verifyAnalyticsFixtureRemoval, verifyFixtureRemoval, type LocalDatabaseConfig, type TestAccount,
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
  const server = createApiServer({ gateway, analytics: gateway.analytics, frontendOrigin, now: () => Date.now() + serverClockOffset });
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
        { email: registrationEmail, password: randomBytes(32).toString('base64url') });
      assert.equal(response.status, 201, 'The local synthetic configuration must disable email confirmations.');
      const result = await response.json() as { data: { user: AuthUser; csrfToken: string } };
      assert.equal(result.data.user.email, registrationEmail);
      const cookie = response.headers.get('set-cookie'); assert.ok(cookie);
      const registered = { user: result.data.user, csrf: result.data.csrfToken, cookie: cookie.split(';')[0] };
      assert.equal((await request('/api/v1/auth/me', 'GET', registered)).status, 200);
      assert.deepEqual(await tasks(registered), []);
      assert.equal((await request('/api/v1/auth/logout', 'POST', registered)).status, 200);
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
        await verifyAnalyticsFixtureRemoval(database, account.id);
      }),
      ...(registrationAttempted ? [cleanupRegistration(database, registrationEmail)] : []),
    ]);
    assert.ok(cleanup.every((result) => result.status === 'fulfilled'), 'A synthetic local API fixture requires cleanup.');
  }
});
