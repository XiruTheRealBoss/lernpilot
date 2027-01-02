import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createApiServer } from '../../server/app.ts';
import type { ExamsGateway } from '../../server/exams/gateway.ts';
import type { InfrastructureGateway, ProviderSession } from '../../server/types.ts';
import type { PlannedSession, StudySession } from '../../src/shared/contracts/study-plan.ts';
import type { ExamDto } from '../../src/shared/contracts/exams.ts';
import { examListResponseSchema, examResponseSchema } from '../../src/shared/contracts/exams.ts';

// Real HTTP with a fake provider and an in-memory exam store. RLS for `exams` is covered in tests/database.
const origin = 'http://127.0.0.1:5173';
const userA = { id: '11111111-1111-4111-8111-111111111111', email: 'aluno-a@example.test' };
const userB = { id: '22222222-2222-4222-8222-222222222222', email: 'aluno-b@example.test' };
const subject = '33333333-3333-4333-8333-333333333333';
const path = '/api/v1/exams';

class FakeExams implements ExamsGateway {
  readonly plans = new Map<string, StudySession[]>();
  readonly rows = new Map<string, ExamDto & { ownerId: string }>();
  readonly calls: string[] = [];
  private stamp() { return new Date().toISOString(); }
  async list(session: ProviderSession, limit: number, after?: string) {
    this.calls.push('list');
    return [...this.rows.values()].filter(row => row.ownerId === session.user.id && (!after || row.id > after))
      .sort((a, b) => a.id.localeCompare(b.id)).slice(0, limit).map(({ ownerId: _owner, ...exam }) => exam);
  }
  async create(session: ProviderSession, input: Parameters<ExamsGateway['create']>[1]) {
    this.calls.push('create');
    const exam: ExamDto = { id: randomUUID(), title: input.title, scheduledOn: input.scheduledOn,
      subjectId: input.subjectId ?? null, periodId: input.periodId ?? null, createdAt: this.stamp(), updatedAt: this.stamp() };
    this.rows.set(exam.id, { ...exam, ownerId: session.user.id });
    return exam;
  }
  async update(session: ProviderSession, id: string, input: Parameters<ExamsGateway['update']>[2]) {
    this.calls.push('update');
    const row = this.rows.get(id);
    if (!row || row.ownerId !== session.user.id) return null;
    const next = { ...row, ...input, updatedAt: this.stamp() };
    this.rows.set(id, next);
    const { ownerId: _owner, ...exam } = next;
    return exam;
  }
  private own(session: ProviderSession, exam: string) { return this.rows.get(exam)?.ownerId === session.user.id; }
  async plan(session: ProviderSession, exam: string) { return this.own(session, exam) ? this.plans.get(exam) ?? [] : []; }
  async savePlan(session: ProviderSession, exam: string, sessions: PlannedSession[]) {
    if (!this.own(session, exam)) return null;
    this.plans.set(exam, sessions.map(item => ({ ...item, id: randomUUID(), done: false })));
    return this.plans.get(exam)!;
  }
  async tick(session: ProviderSession, exam: string, id: string, done: boolean) {
    const found = this.own(session, exam) && this.plans.get(exam)?.find(item => item.id === id);
    if (found) found.done = done;
    return !!found;
  }
  async delete(session: ProviderSession, id: string) {
    this.calls.push('delete');
    if (this.rows.get(id)?.ownerId !== session.user.id) return false;
    return this.rows.delete(id);
  }
}

let exams: FakeExams;
let server: ReturnType<typeof createApiServer>;
let base: string;
const routes: string[] = [];
type Headers = Record<string, string>;

async function signIn(user: typeof userA): Promise<Headers> {
  const session = async (response: Response) => ({ Origin: origin, 'Content-Type': 'application/json',
    Cookie: response.headers.get('set-cookie')!.split(';')[0], 'X-CSRF-Token': (await response.json()).data.csrfToken });
  const anonymous = await session(await fetch(`${base}/api/v1/auth/csrf`));
  return session(await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: anonymous,
    body: JSON.stringify({ email: user.email, password: 'Synthetic-test-password-12' }) }));
}

beforeEach(async () => {
  exams = new FakeExams();
  routes.length = 0;
  const provider = (email: string): ProviderSession => {
    const user = email === userB.email ? userB : userA;
    return { accessToken: `synthetic-${user.id}`, refreshToken: 'synthetic-refresh', expiresAt: Date.now() + 3_600_000, user };
  };
  server = createApiServer({ frontendOrigin: origin, logger: entry => routes.push(entry.route), exams,
    gateway: {
      login: async (credentials: { email: string }) => provider(credentials.email),
      verify: async (token: string) => (token.endsWith(userB.id) ? userB : userA),
    } as unknown as InfrastructureGateway });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Testserver nicht erreichbar');
  base = `http://127.0.0.1:${address.port}`;
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
});

const call = (headers: Headers, method: string, url = path, body?: unknown) =>
  fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });

it('legt eine Prüfung an, listet, ändert und löscht sie', async () => {
  const headers = await signIn(userA);
  const created = await call(headers, 'POST', path, { title: '  Prova de Matemática ', scheduledOn: '2027-03-15', subjectId: subject });
  expect(created.status).toBe(201);
  const { exam } = examResponseSchema.parse(await created.json()).data;
  expect(exam).toMatchObject({ title: 'Prova de Matemática', scheduledOn: '2027-03-15', subjectId: subject, periodId: null });

  const list = examListResponseSchema.parse(await (await call(headers, 'GET')).json()).data.exams;
  expect(list.map(item => item.id)).toEqual([exam.id]);

  const changed = await call(headers, 'PATCH', `${path}/${exam.id}`, { scheduledOn: '2027-03-22', subjectId: null });
  expect(changed.status).toBe(200);
  expect(examResponseSchema.parse(await changed.json()).data.exam).toMatchObject({ scheduledOn: '2027-03-22', subjectId: null });

  const removed = await call(headers, 'DELETE', `${path}/${exam.id}`);
  expect(await removed.json()).toEqual({ data: { deleted: true } });
  expect(exams.rows.size).toBe(0);
  expect(new Set(routes.slice(2))).toEqual(new Set([path, `${path}/:id`]));
});

it('zeigt und ändert keine Prüfung eines anderen Kontos', async () => {
  const a = await signIn(userA);
  const { exam } = examResponseSchema.parse(await (await call(a, 'POST', path, { title: 'Prova A', scheduledOn: '2027-04-01' })).json()).data;
  const b = await signIn(userB);
  expect(examListResponseSchema.parse(await (await call(b, 'GET')).json()).data.exams).toEqual([]);
  expect((await call(b, 'PATCH', `${path}/${exam.id}`, { title: 'Fremd' })).status).toBe(404);
  expect((await call(b, 'DELETE', `${path}/${exam.id}`)).status).toBe(404);
  expect(exams.rows.get(exam.id)?.title).toBe('Prova A');
});

it('lehnt ungültige Eingaben ab, bevor die Datenbank gefragt wird', async () => {
  const headers = await signIn(userA);
  const valid = { title: 'Prova', scheduledOn: '2027-05-10' };
  for (const body of [
    {}, { title: 'Prova' }, { scheduledOn: '2027-05-10' }, { ...valid, title: '   ' }, { ...valid, title: 'x'.repeat(201) },
    { ...valid, scheduledOn: '2027-02-30' }, { ...valid, scheduledOn: '10/05/2027' }, { ...valid, scheduledOn: '2027-05-10T10:00:00Z' },
    { ...valid, scheduledOn: '1999-12-31' }, { ...valid, scheduledOn: '2101-01-01' }, { ...valid, scheduledOn: 'infinity' },
    { ...valid, subjectId: 'kein-uuid' }, { ...valid, ownerId: userB.id }, { ...valid, id: randomUUID() },
  ]) {
    expect((await call(headers, 'POST', path, body)).status, JSON.stringify(body)).toBe(400);
  }
  expect((await call(headers, 'PATCH', `${path}/${randomUUID()}`, {})).status).toBe(400);
  expect((await call(headers, 'PATCH', `${path}/kein-uuid`, { title: 'x' })).status).toBe(400);
  for (const query of ['?limit=0', '?limit=101', '?after=x', '?limit=1&limit=2', '?from=2027-01-01']) {
    expect((await call(headers, 'GET', `${path}${query}`)).status, query).toBe(400);
  }
  expect((await call(headers, 'POST', `${path}?x=1`, valid)).status).toBe(404);
  expect((await call(headers, 'PUT', `${path}/${randomUUID()}`, valid)).status).toBe(405);
  expect((await call(headers, 'GET', `${path}/${randomUUID()}/extra`)).status).toBe(404);
  expect(exams.calls).toEqual([]);
});

it('blättert stabil mit limit und after', async () => {
  const headers = await signIn(userA);
  for (const day of ['10', '11', '12']) await call(headers, 'POST', path, { title: `Prova ${day}`, scheduledOn: `2027-06-${day}` });
  const first = examListResponseSchema.parse(await (await call(headers, 'GET', `${path}?limit=2`)).json()).data.exams;
  expect(first).toHaveLength(2);
  const rest = examListResponseSchema.parse(await (await call(headers, 'GET', `${path}?limit=2&after=${first[1].id}`)).json()).data.exams;
  expect(rest).toHaveLength(1);
  expect(new Set([...first, ...rest].map(exam => exam.id)).size).toBe(3);
});

it('verlangt Anmeldung, CSRF-Token und eigene Herkunft', async () => {
  expect((await fetch(base + path)).status).toBe(401);
  const headers = await signIn(userA);
  const body = { title: 'Prova', scheduledOn: '2027-05-10' };
  expect((await call({ ...headers, 'X-CSRF-Token': 'x'.repeat(43) }, 'POST', path, body)).status).toBe(403);
  expect((await call({ ...headers, Origin: 'http://evil.example' }, 'POST', path, body)).status).toBe(403);
  expect((await call({ ...headers, 'X-CSRF-Token': 'x'.repeat(43) }, 'GET')).status).toBe(409);
  expect((await call({ ...headers, 'X-LernPilot-User-Id': userB.id }, 'GET')).status).toBe(409);
  expect(exams.calls).toEqual([]);
});

it('speichert einen Lernplan, hakt ihn ab und zeigt ihn keinem anderen Konto', async () => {
  const a = await signIn(userA), b = await signIn(userB);
  const { exam } = examResponseSchema.parse(await (await call(a, 'POST', path, { title: 'Prova A', scheduledOn: '2027-04-01' })).json()).data;
  const plan = `${path}/${exam.id}/plan`;
  const body = { topics: ['Frações'], sessions: [{ day: '2027-03-30', kind: 'learn', topic: 0 }, { day: '2027-03-31', kind: 'review', topic: 0 }] };
  const saved = (await (await call(a, 'POST', plan, body)).json()).data.sessions;
  expect(saved).toMatchObject([{ day: '2027-03-30', kind: 'learn', topic: 'Frações', done: false }, { kind: 'review' }]);
  expect((await call(a, 'PATCH', `${plan}/${saved[0].id}`, { done: true })).status).toBe(200);
  expect((await (await call(a, 'GET', plan)).json()).data.sessions.map((item: StudySession) => item.done)).toEqual([true, false]);
  expect((await call(b, 'POST', plan, body)).status).toBe(404);
  expect((await call(b, 'PATCH', `${plan}/${saved[0].id}`, { done: false })).status).toBe(404);
  expect((await (await call(b, 'GET', plan)).json()).data.sessions).toEqual([]);
  for (const wrong of [{}, { ...body, topics: [] }, { ...body, sessions: [{ day: '2027-13-01', kind: 'learn', topic: 0 }] }, { ...body, topics: Array(31).fill('x') }, { topics: [' '], sessions: [] }]) {
    expect((await call(a, 'POST', plan, wrong)).status, JSON.stringify(wrong)).toBe(400);
  }
  expect((await call(a, 'POST', plan, { topics: ['x'.repeat(21_000)], sessions: [] })).status).toBe(413);
  expect((await call(a, 'DELETE', plan)).status).toBe(404);
  // the log names neither the exam nor the session
  expect(routes.filter(route => route.includes('plan')).every(route => route === `${path}/:id/plan`)).toBe(true);
});
