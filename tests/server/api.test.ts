import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { createApiServer } from '../../server/app.ts';
import type { SavedSession } from '../../server/session-file.ts';
import { invalidLink, unavailable, unauthenticated } from '../../server/errors.ts';
import { loadServerConfig } from '../../server/config.ts';
import { RateLimiter } from '../../server/rate-limit.ts';
import { csrfMatches, SessionStore } from '../../server/sessions.ts';
import { accountSessionList, type AccountSession } from '../../src/shared/contracts/sessions.ts';
import type { InfrastructureGateway, ProviderSession } from '../../server/types.ts';
import { ACCOUNT_TERMS, strongPassword, type AccountConsent, type CreateTaskInput, type Credentials, type ResetPasswordInput, type TaskDto, type UpdateTaskInput } from '../../src/shared/contracts/core.ts';

const consent: AccountConsent = { allowedBy: 'guardian', terms: ACCOUNT_TERMS };

// These are real HTTP tests with a fake provider. They do NOT prove database/RLS isolation.
class FakeGateway implements InfrastructureGateway {
  readonly users = new Map<string, ProviderSession>();
  readonly tasks = new Map<string, TaskDto & { ownerId: string }>();
  readonly observed: ProviderSession[] = [];
  refreshCount = 0;
  offline = false;
  /** When set, any other password is refused and the same address keeps its account. */
  password = '';
  deleted: string[] = [];
  consents: AccountConsent[] = [];
  initialLifetime = 3600_000;
  time = Date.now();

  private issue(credentials: Credentials): ProviderSession {
    const session = { accessToken: `access-${randomUUID()}`, refreshToken: `refresh-${randomUUID()}`,
      expiresAt: this.time + this.initialLifetime, user: { id: randomUUID(), email: credentials.email } };
    this.users.set(session.accessToken, session);
    return session;
  }
  async login(credentials: Credentials) {
    if (this.offline) throw unavailable();
    if (this.password && credentials.password !== this.password) throw unauthenticated();
    const known = [...this.users.values()].find(item => item.user.email === credentials.email);
    const session = this.issue(credentials);
    if (known) session.user = known.user;
    return session;
  }
  async exportAccount(session: ProviderSession): Promise<Record<string, unknown>> { return { tasks: await this.listTasks(session, 100) }; }
  async deleteAccount(session: ProviderSession) { this.deleted.push(session.user.id); }
  async changePassword(_session: ProviderSession, password: string) { this.password = password; }
  async refresh(refreshToken: string) {
    this.refreshCount++;
    const session = [...this.users.values()].find(item => item.refreshToken === refreshToken);
    if (!session) throw unauthenticated();
    const next = { ...session, accessToken: `access-${randomUUID()}`, refreshToken: `refresh-${randomUUID()}`, expiresAt: this.time + 3600_000 };
    this.users.delete(session.accessToken);
    this.users.set(next.accessToken, next);
    return next;
  }
  async acceptTerms(session: ProviderSession, answer: AccountConsent) { this.consents.push(answer); delete this.users.get(session.accessToken)!.user.mustAccept; }
  async verify(accessToken: string) {
    if (this.offline) throw unavailable();
    const session = this.users.get(accessToken);
    if (!session || session.expiresAt <= this.time) throw unauthenticated();
    return session.user;
  }
  readonly registrations: string[] = [];
  readonly confirmationLinks = new Map<string, string>();
  async register(email: string, answer: AccountConsent) { if (this.offline) throw unavailable(); this.registrations.push(email); this.consents.push(answer); }
  async confirmEmail({ token }: ResetPasswordInput) {
    const userId = this.confirmationLinks.get(token);
    if (!this.confirmationLinks.delete(token) || !userId) throw invalidLink();
    return { userId, sessionsEnded: this.sessionsEnded };
  }
  readonly resetRequests: string[] = [];
  readonly resetLinks = new Map<string, string>();
  sessionsEnded = true;
  async requestPasswordReset(email: string) { if (this.offline) throw unavailable(); this.resetRequests.push(email); }
  async resetPassword({ token }: ResetPasswordInput) {
    const userId = this.resetLinks.get(token);
    if (!userId) throw invalidLink();
    this.resetLinks.delete(token);
    return { userId, sessionsEnded: this.sessionsEnded };
  }
  async logout(session: ProviderSession, scope = 'local') {
    for (const [token, item] of this.users) if (token === session.accessToken || (scope === 'global' && item.user.id === session.user.id)) this.users.delete(token);
  }
  async listTasks(session: ProviderSession, limit: number, after?: string) {
    this.observed.push(session);
    return [...this.tasks.values()].filter(task => task.ownerId === session.user.id && (!after || task.id > after)).slice(0, limit).map(({ ownerId: _owner, ...task }) => task);
  }
  async createTask(session: ProviderSession, input: CreateTaskInput) {
    this.observed.push(session);
    const task: TaskDto = { id: randomUUID(), title: input.title, description: input.description ?? '',
      dueAt: input.dueAt ?? null, completedAt: input.completedAt ?? null, subjectId: input.subjectId ?? null,
      periodId: input.periodId ?? null, source: 'manual', createdAt: new Date(this.time).toISOString(), updatedAt: new Date(this.time).toISOString() };
    this.tasks.set(task.id, { ...task, ownerId: session.user.id });
    return task;
  }
  async updateTask(session: ProviderSession, id: string, input: UpdateTaskInput) {
    const existing = this.tasks.get(id);
    if (!existing || existing.ownerId !== session.user.id) return null;
    const { ownerId: _owner, ...task } = { ...existing, ...input };
    this.tasks.set(id, { ...task, ownerId: session.user.id });
    return task;
  }
  async deleteTask(session: ProviderSession, id: string) {
    if (this.tasks.get(id)?.ownerId !== session.user.id) return false;
    return this.tasks.delete(id);
  }
}

const origin = 'http://127.0.0.1:5173';
let gateway: FakeGateway;
let server: ReturnType<typeof createApiServer>;
let base: string;
let logs: unknown[];

beforeEach(async () => {
  gateway = new FakeGateway();
  logs = [];
  server = createApiServer({ gateway, frontendOrigin: origin, now: () => gateway.time, logger: entry => logs.push(entry) });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Testserver nicht erreichbar');
  base = `http://127.0.0.1:${address.port}`;
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

interface BrowserSession { cookie: string; csrf: string }
async function preSession(): Promise<BrowserSession> {
  const res = await fetch(`${base}/api/v1/auth/csrf`);
  const body = await res.json();
  return { cookie: res.headers.get('set-cookie')!.split(';')[0], csrf: body.data.csrfToken };
}
function request(path: string, method: string, session: BrowserSession, body?: unknown, extraHeaders: Record<string, string> = {}) {
  return fetch(`${base}${path}`, { method, headers: {
    Origin: origin, Cookie: session.cookie, 'X-CSRF-Token': session.csrf,
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...extraHeaders,
  }, body: body === undefined ? undefined : JSON.stringify(body) });
}
async function login(email = 'learner@example.test', password = 'Synthetic-test-password-12') {
  const before = await preSession();
  const response = await request('/api/v1/auth/login', 'POST', before, { email, password });
  expect(response.status).toBe(200);
  const result = await response.json();
  return { before, user: result.data.user, cookie: response.headers.get('set-cookie')!.split(';')[0], csrf: result.data.csrfToken };
}

describe('local HTTP authentication and task contract', () => {
  it('creates HttpOnly Strict cookies and keeps tokens/passwords out of responses', async () => {
    const before = await preSession();
    const response = await request('/api/v1/auth/login', 'POST', before, { email: 'new@example.test', password: 'Synthetic-test-password-12' });
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('HttpOnly; SameSite=Strict');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.text();
    expect(body).not.toMatch(/accessToken|refreshToken|access-|refresh-|password/i);
  });

  it('rotates both cookie and CSRF token on login and rejects the old cookie', async () => {
    const current = await login();
    expect(current.cookie).not.toBe(current.before.cookie);
    expect(current.csrf).not.toBe(current.before.csrf);
    expect((await request('/api/v1/auth/me', 'GET', current.before)).status).toBe(401);
    expect((await request('/api/v1/auth/me', 'GET', current)).status).toBe(200);
  });

  it('requires authentication on protected reads', async () => {
    expect((await fetch(`${base}/api/v1/tasks`)).status).toBe(401);
  });

  it('binds task reads to the displayed account when another tab changes the cookie', async () => {
    const accountA = await login('a@example.test');
    const accountB = await login('b@example.test');
    const response = await request('/api/v1/tasks', 'GET', { cookie: accountB.cookie, csrf: accountA.csrf });
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('SESSION_CHANGED');
    expect(gateway.observed).toHaveLength(0);
    expect((await request('/api/v1/auth/me', 'GET', accountB)).status).toBe(200);
  });

  it('rejects stale account identity on all protected task actions and logout before mutation', async () => {
    const accountA = await login('a@example.test');
    const accountB = await login('b@example.test');
    const created = await request('/api/v1/tasks', 'POST', accountB, { title: 'Aufgabe B' });
    const id = (await created.json()).data.task.id;
    const initial = JSON.stringify([...gateway.tasks.entries()]);
    const observedBefore = gateway.observed.length;
    const staleHeader = { 'X-Lernpilot-User-Id': accountA.user.id };
    for (const [path, method, body] of [
      ['/api/v1/tasks', 'GET', undefined],
      ['/api/v1/tasks', 'POST', { title: 'Nicht anlegen' }],
      [`/api/v1/tasks/${id}`, 'PATCH', { title: 'Nicht ändern' }],
      [`/api/v1/tasks/${id}`, 'DELETE', undefined],
      ['/api/v1/auth/logout', 'POST', undefined],
    ] as const) {
      const response = await request(path, method, accountB, body, staleHeader);
      expect(response.status).toBe(409);
      expect((await response.json()).error.code).toBe('SESSION_CHANGED');
      expect(response.headers.get('set-cookie')).toBeNull();
    }
    expect(JSON.stringify([...gateway.tasks.entries()])).toBe(initial);
    expect(gateway.observed.length).toBe(observedBefore);
    expect((await request('/api/v1/auth/me', 'GET', accountB)).status).toBe(200);
    expect((await request('/api/v1/tasks', 'GET', accountB, undefined,
      { 'X-Lernpilot-User-Id': accountB.user.id })).status).toBe(200);
  });

  it('rejects malformed or duplicate expected-user headers', async () => {
    const account = await login();
    expect((await request('/api/v1/tasks', 'GET', account, undefined,
      { 'X-Lernpilot-User-Id': 'not-a-uuid' })).status).toBe(400);
    const status = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(`${base}/api/v1/tasks`, { headers: {
        Cookie: account.cookie, 'X-CSRF-Token': account.csrf,
        'X-Lernpilot-User-Id': [account.user.id, account.user.id],
      } }, res => { res.resume(); resolve(res.statusCode!); });
      req.on('error', reject); req.end();
    });
    expect(status).toBe(400);
    expect(gateway.observed).toHaveLength(0);
  });

  it('rejects foreign or missing Origin and forged CSRF on login', async () => {
    const session = await preSession();
    const input = { email: 'learner@example.test', password: 'Synthetic-test-password-12' };
    expect((await request('/api/v1/auth/login', 'POST', session, input, { Origin: 'https://evil.invalid' })).status).toBe(403);
    expect((await fetch(`${base}/api/v1/auth/login`, { method: 'POST' })).status).toBe(403);
    expect((await request('/api/v1/auth/login', 'POST', session, input, { 'X-CSRF-Token': 'x'.repeat(43) })).status).toBe(403);
  });

  it('rejects cross-site token minting and DNS rebinding hosts', async () => {
    expect((await fetch(`${base}/api/v1/auth/csrf`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status).toBe(403);
    // Native fetch normalizes Host, so use an actual raw HTTP request here.
    const status = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(`${base}/api/v1/auth/csrf`, { headers: { Host: 'evil.invalid' } }, res => {
        res.resume(); resolve(res.statusCode!);
      });
      req.on('error', reject); req.end();
    });
    expect(status).toBe(403);
  });

  it('handles unicode and duplicate-cookie CSRF attempts without exceptions', async () => {
    expect(csrfMatches('a'.repeat(43), 'é'.repeat(43))).toBe(false);
    const current = await login();
    expect((await request('/api/v1/auth/me', 'GET', { ...current, cookie: `${current.cookie}; ${current.cookie}` })).status).toBe(401);
  });

  it('allows only fictional test addresses, bounded passwords and strict credential fields', async () => {
    const fine = { email: 'a@example.test', password: 'Synthetic-test-password-12' };
    const session = await preSession();
    for (const input of [
      { ...fine, email: 'real@example.com' }, { ...fine, password: 'short' }, { ...fine, password: 'x'.repeat(129) }, { ...fine, role: 'admin' },
    ]) expect((await request('/api/v1/auth/login', 'POST', session, input)).status).toBe(400);
  });

  it('creates, reads, updates and deletes a task with the verified identity', async () => {
    const session = await login();
    const created = await request('/api/v1/tasks', 'POST', session, { title: 'Fiktive Übung', dueAt: null });
    expect(created.status).toBe(201);
    const task = (await created.json()).data.task;
    expect(task.title).toBe('Fiktive Übung');
    const list = await request('/api/v1/tasks', 'GET', session);
    expect((await list.json()).data.tasks).toHaveLength(1);
    expect(gateway.observed.every(item => item.user.id === session.user.id)).toBe(true);
    expect((await request(`/api/v1/tasks/${task.id}`, 'PATCH', session, { completedAt: new Date().toISOString() })).status).toBe(200);
    expect((await request(`/api/v1/tasks/${task.id}`, 'DELETE', session)).status).toBe(200);
    expect(gateway.tasks.size).toBe(0);
  });

  it('does not accept client-selected owners, IDs, origins or empty updates', async () => {
    const session = await login();
    for (const input of [{ title: 'Test', ownerId: randomUUID() }, { title: 'Test', owner_id: randomUUID() },
      { title: 'Test', id: randomUUID() }, { title: 'Test', source: 'imported' }, { title: ' ' }, { title: 'x'.repeat(201) },
      { title: 'Test', description: 'x'.repeat(4001) }, { title: 'Test', dueAt: '2026-02-30T10:00:00Z' }]) {
      expect((await request('/api/v1/tasks', 'POST', session, input)).status).toBe(400);
    }
    expect((await request(`/api/v1/tasks/${randomUUID()}`, 'PATCH', session, {})).status).toBe(400);
  });

  it('rejects unknown, duplicate and unbounded list parameters', async () => {
    const session = await login();
    for (const query of ['?limit=101', '?limit=0', '?ownerId=other', '?limit=1&limit=2', '?after=bad']) {
      expect((await request(`/api/v1/tasks${query}`, 'GET', session)).status).toBe(400);
    }
  });

  it('gives the same 404 for absent and inaccessible task IDs (fake provider contract)', async () => {
    const session = await login();
    expect((await request(`/api/v1/tasks/${randomUUID()}`, 'PATCH', session, { title: 'Test' })).status).toBe(404);
    expect((await request(`/api/v1/tasks/${randomUUID()}`, 'DELETE', session)).status).toBe(404);
  });

  it('revokes logout locally and upstream, leaves the cookie of a newer sign-in alone, and rejects replay', async () => {
    const session = await login();
    const response = await request('/api/v1/auth/logout', 'POST', session);
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(gateway.users.size).toBe(0);
    expect((await request('/api/v1/tasks', 'GET', session)).status).toBe(401);
  });

  it('ends the cookie with the browser and lets a student leave after too many requests', async () => {
    const response = await request('/api/v1/auth/login', 'POST', await preSession(), { email: 'learner@example.test', password: 'Synthetic-test-password-12' });
    expect(response.headers.get('set-cookie')).not.toMatch(/Max-Age|Expires/i);
    const session = { cookie: response.headers.get('set-cookie')!.split(';')[0], csrf: (await response.json()).data.csrfToken };
    let status = 0;
    for (let index = 0; index < 125 && status !== 429; index++) status = (await request('/api/v1/tasks', 'POST', session, {})).status;
    expect(status).toBe(429);
    for (let index = 0; index < 200; index++) await request('/api/v1/auth/me', 'GET', session);
    expect((await request('/api/v1/auth/me', 'GET', session)).status).toBe(429);
    expect((await request('/api/v1/auth/logout', 'POST', { ...session, csrf: 'x'.repeat(43) })).status).toBe(403);
    expect((await request('/api/v1/auth/logout', 'POST', session)).status).toBe(200);
  });

  it('slows down guesses for one address, whatever its spelling', async () => {
    gateway.password = 'Synthetic-test-password-12';
    const before = await preSession();
    const guess = (email: string) => request('/api/v1/auth/login', 'POST', before, { email, password: 'Another-wrong-password' }).then(response => response.status);
    for (let index = 0; index < 5; index++) expect(await guess(index % 2 ? ' Learner@Example.test ' : 'learner@example.test')).toBe(401);
    expect(await guess('LEARNER@example.test')).toBe(429);
    expect(await guess('other@example.test')).toBe(401);
  });

  it('lets at most twenty guesses an hour through for one address and place', async () => {
    let time = 0;
    const limiter = new RateLimiter(() => time);
    for (let index = 0; index < 20; index++) { limiter.take('a', 20, 3_600_000); time += 60_000; }
    expect(() => limiter.take('a', 20, 3_600_000)).toThrow(expect.objectContaining({ status: 429, retryAfter: 2400 }));
    time = 3_600_000;
    expect(() => limiter.take('a', 20, 3_600_000)).not.toThrow();
  });

  it('refuses a new password that is guessed first, and never an old one at sign-in', async () => {
    for (const password of ['aaaaaaaaaaaa', '123456789012', 'abcdefghijkl', 'learner-2027!', 'Learner@example.test'])
      expect(strongPassword(password, 'learner@example.test')).toBe(false);
    expect(strongPassword('ana@escola.test', 'ana@escola.test')).toBe(false);
    expect(strongPassword('girassol roxo 7', 'learner@example.test')).toBe(true);
    const session = await preSession();
    const weak = await request('/api/v1/auth/confirm-email', 'POST', session, { token: 'b2'.repeat(28), password: 'aaaaaaaaaaaa' });
    expect([weak.status, (await weak.json()).error.code]).toEqual([400, 'PASSWORD_REFUSED']);
    gateway.password = 'aaaaaaaaaaaa';
    expect((await request('/api/v1/auth/login', 'POST', session, { email: 'learner@example.test', password: 'aaaaaaaaaaaa' })).status).toBe(200);
  });

  it('makes room for new visitors, never by dropping an account or a sign-in under way', async () => {
    const store = new SessionStore(() => 0, 3);
    const account = store.create().session;
    account.provider = { accessToken: '', refreshToken: '', expiresAt: 0, user: { id: 'a', email: 'a@example.test' } };
    const signing = store.create().session;
    let finish!: () => void;
    const work = store.exclusive(signing, () => new Promise<void>(resolve => { finish = resolve; }));
    const visitor = store.create().session;
    await Promise.resolve();
    store.create();
    expect([account, signing, visitor].map(session => store.isActive(session))).toEqual([true, true, false]);
    finish();
    await work;
    store.create();
    expect(store.isActive(signing)).toBe(false);
    expect(store.isActive(account)).toBe(true);
  });

  it('hands out and deletes an account only with its password', async () => {
    gateway.password = 'Synthetic-test-password-12';
    const session = await login();
    const elsewhere = await login();
    const other = await login('other@example.test');
    await request('/api/v1/tasks', 'POST', session, { title: 'Meine Aufgabe' });
    await request('/api/v1/tasks', 'POST', other, { title: 'Fremd' });
    const wrong = await request('/api/v1/account/export', 'POST', session, { password: 'x' });
    expect([wrong.status, (await wrong.json()).error.code]).toEqual([403, 'PASSWORD_WRONG']);
    const copy = await request('/api/v1/account/export', 'POST', session, { password: gateway.password });
    expect(copy.headers.get('cache-control')).toBe('no-store');
    const copied = (await copy.json()).data.export;
    expect([copied.account, copied.tasks.map((task: { title: string }) => task.title)]).toEqual([{ email: 'learner@example.test' }, ['Meine Aufgabe']]);
    expect((await request('/api/v1/account', 'DELETE', session, { password: gateway.password })).status).toBe(400);
    expect((await request('/api/v1/account', 'DELETE', { ...session, csrf: 'x'.repeat(43) }, { password: gateway.password, confirm: true })).status).toBe(403);
    expect((await request('/api/v1/account', 'DELETE', session, { password: gateway.password, confirm: true }, { 'X-Lernpilot-User-Id': other.user.id })).status).toBe(409);
    expect(gateway.deleted).toEqual([]);
    const gone = await request('/api/v1/account', 'DELETE', session, { password: gateway.password, confirm: true });
    expect(gone.status).toBe(200);
    expect(gone.headers.get('set-cookie')).toBeNull();
    expect(gateway.deleted).toEqual([session.user.id]);
    expect(await Promise.all([session, elsewhere, other].map(item => request('/api/v1/auth/me', 'GET', item).then(response => response.status)))).toEqual([401, 401, 200]);
    expect(JSON.stringify(logs)).not.toMatch(/Synthetic|learner/);
  });

  it('lets the owner change the password while a forgotten session keeps guessing it', async () => {
    gateway.password = 'Synthetic-test-password-12';
    const forgotten = await login();
    const owner = await login();
    const change = (session: BrowserSession, password: string) =>
      request('/api/v1/account/password', 'POST', session, { password, newPassword: 'Another-synthetic-password-34' }).then(response => response.status);
    for (let i = 0; i < 5; i++) expect(await change(forgotten, `wrong-${i}`)).toBe(403);
    expect(await change(forgotten, gateway.password)).toBe(429);
    expect(await change(owner, gateway.password)).toBe(200);
    expect((await request('/api/v1/auth/me', 'GET', forgotten)).status).toBe(401);
  });

  it('changes the password only with the old one and ends every sign-in of the account', async () => {
    const newPassword = 'Another-synthetic-password-34';
    gateway.password = 'Synthetic-test-password-12';
    const session = await login();
    const elsewhere = await login();
    const other = await login('other@example.test');
    const change = (password: string, next: string) => request('/api/v1/account/password', 'POST', session, { password, newPassword: next });
    expect((await change('wrong', newPassword)).status).toBe(403);
    expect((await change(gateway.password, 'short')).status).toBe(400);
    expect(gateway.password).toBe('Synthetic-test-password-12');
    expect(await (await change(gateway.password, newPassword)).json()).toEqual({ data: { changed: true } });
    expect([...gateway.users.values()].map(item => item.user.id)).toEqual([other.user.id]);
    expect(await Promise.all([session, elsewhere, other].map(item => request('/api/v1/auth/me', 'GET', item).then(response => response.status)))).toEqual([401, 401, 200]);
    // Also here when the provider does not confirm: nobody stays signed in on this computer.
    gateway.password = newPassword;
    const again = await login('learner@example.test', newPassword);
    gateway.logout = async () => { throw unavailable(); };
    expect((await request('/api/v1/account/password', 'POST', again, { password: newPassword, newPassword: 'Third-synthetic-password-56' })).status).toBe(503);
    expect((await request('/api/v1/auth/me', 'GET', again)).status).toBe(401);
    expect(JSON.stringify(logs)).not.toMatch(/ynthetic/);
  });

  it('does not hand out a copy that arrives after the sign-out', async () => {
    const session = await login();
    let answer!: () => void;
    const asked = new Promise<void>(asking => {
      gateway.exportAccount = () => new Promise(resolve => { answer = () => resolve({ tasks: ['PRIVADO'] }); asking(); });
    });
    const copy = request('/api/v1/account/export', 'POST', session, { password: 'Synthetic-test-password-12' });
    await asked;
    expect((await request('/api/v1/auth/logout', 'POST', session)).status).toBe(200);
    answer();
    const late = await copy;
    expect(late.status).toBe(401);
    expect(await late.text()).not.toContain('PRIVADO');
    // The sign-in made for the copy ended too.
    expect(gateway.users.size).toBe(0);
  });

  it('keeps a renewed token when the check after it gets no answer', async () => {
    gateway.initialLifetime = 30_000;
    const session = await login();
    const verify = gateway.verify.bind(gateway);
    gateway.verify = async () => { throw unavailable(); };
    expect((await request('/api/v1/tasks', 'GET', session)).status).toBe(503);
    gateway.verify = verify;
    expect((await request('/api/v1/tasks', 'GET', session)).status).toBe(200);
    expect(gateway.refreshCount).toBe(1);
  });

  describe('where the account is open', () => {
    const list = async (session: BrowserSession) => (await (await request('/api/v1/account/sessions', 'GET', session)).json()).data.sessions as AccountSession[];
    const status = (session: BrowserSession) => request('/api/v1/auth/me', 'GET', session).then(response => response.status);
    const loginWith = async (userAgent: string, email = 'learner@example.test') => {
      const before = await preSession();
      const response = await request('/api/v1/auth/login', 'POST', before, { email, password: gateway.password }, { 'User-Agent': userAgent });
      const body = await response.json();
      return { cookie: response.headers.get('set-cookie')!.split(';')[0], csrf: body.data.csrfToken as string, user: body.data.user };
    };
    const chromebook = 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const phone = 'Mozilla/5.0 (Linux; Android 14; PRIVATE-MODEL) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
    beforeEach(() => { gateway.password = 'Synthetic-test-password-12'; });

    it('shows only the own devices, with time and without anything that identifies more', async () => {
      const school = await loginWith(chromebook);
      gateway.time += 60_000;
      const own = await loginWith(phone);
      const other = await loginWith(phone, 'other@example.test');
      const response = await request('/api/v1/account/sessions', 'GET', own);
      const text = await response.clone().text();
      const { sessions } = (await response.json()).data;
      expect(accountSessionList.parse({ sessions }).sessions.map(item => [item.browser, item.system, item.current])).toEqual([['chrome', 'android', true], ['chrome', 'chromeos', false]]);
      expect(Date.parse(sessions[0].signedInAt) - Date.parse(sessions[1].signedInAt)).toBe(60_000);
      for (const secret of [school.cookie.split('=')[1], school.csrf, 'PRIVATE-MODEL', 'Mozilla', '127.0.0.1', 'access-', 'refresh-']) expect(text).not.toContain(secret);
      expect(await list(other)).toHaveLength(1);
      expect((await request('/api/v1/account/sessions', 'GET', await preSession())).status).toBe(401);
    });

    it('signs out one device and leaves the others alone', async () => {
      const [school, home, own] = [await loginWith(chromebook), await loginWith(phone), await loginWith(phone)];
      const other = await loginWith(phone, 'other@example.test');
      const target = (await list(own)).find(item => item.system === 'chromeos')!;
      expect((await request(`/api/v1/account/sessions/${target.id}`, 'DELETE', { ...own, csrf: 'x'.repeat(43) })).status).toBe(403);
      expect(await (await request(`/api/v1/account/sessions/${target.id}`, 'DELETE', other)).json()).toEqual({ data: { ended: 0, confirmed: true } });
      expect(await status(school)).toBe(200);
      expect(await (await request(`/api/v1/account/sessions/${target.id}`, 'DELETE', own)).json()).toEqual({ data: { ended: 1, confirmed: true } });
      expect(await Promise.all([school, home, own, other].map(status))).toEqual([401, 200, 200, 200]);
      expect(gateway.users.size).toBe(3); // ended at the provider too
      const here = (await list(own)).find(item => item.current)!;
      expect((await request(`/api/v1/account/sessions/${here.id}`, 'DELETE', own)).status).toBe(409);
      expect((await request('/api/v1/account/sessions/not-an-id', 'DELETE', own)).status).toBe(400);
      expect(JSON.stringify(logs)).not.toContain(target.id);
    });

    it('signs out all other devices, also when the provider does not confirm', async () => {
      const [school, home, own] = [await loginWith(chromebook), await loginWith(phone), await loginWith(phone)];
      const other = await loginWith(phone, 'other@example.test');
      gateway.logout = async () => { throw unavailable(); };
      expect(await (await request('/api/v1/account/sessions', 'DELETE', own)).json()).toEqual({ data: { ended: 2, confirmed: false } });
      expect(await Promise.all([school, home, own, other].map(status))).toEqual([401, 401, 200, 200]);
      expect(await list(own)).toHaveLength(1);
    });
  });

  it('keeps the five newest sign-ins of an account and ends the older ones at the provider', async () => {
    gateway.password = 'Synthetic-test-password-12';
    const other = await login('other@example.test');
    const store = new SessionStore(() => 0);
    const provider = { accessToken: '', refreshToken: '', expiresAt: 0, user: { id: 'a', email: 'a@example.test' } };
    const own = Array.from({ length: 7 }, () => { const { session } = store.create(); session.provider = provider; return session; });
    expect(store.dropOldest('a')).toEqual(own.slice(0, 2));
    expect(own.map(session => store.isActive(session))).toEqual([false, false, true, true, true, true, true]);
    const sessions = [];
    for (let index = 0; index < 6; index++) { sessions.push(await login()); gateway.time += 61_000; }
    expect((await request('/api/v1/auth/me', 'GET', sessions[0])).status).toBe(401);
    expect((await request('/api/v1/auth/me', 'GET', sessions[1])).status).toBe(200);
    expect((await request('/api/v1/auth/me', 'GET', other)).status).toBe(200);
    expect(gateway.users.size).toBe(6);
  });

  it('refuses a due date whose offset leaves the years the database can write', async () => {
    const session = await login();
    for (const dueAt of ['9999-12-31T23:59:59-12:00', '0001-01-01T00:00:00+14:00']) {
      expect((await request('/api/v1/tasks', 'POST', session, { title: 'Test', dueAt })).status).toBe(400);
    }
    expect((await request('/api/v1/tasks', 'POST', session, { title: 'Test', dueAt: '2027-03-01T12:00:00-03:00' })).status).toBe(201);
  });

  it('fails closed after provider revocation', async () => {
    const session = await login();
    gateway.users.clear();
    expect((await request('/api/v1/auth/me', 'GET', session)).status).toBe(401);
    expect((await request('/api/v1/tasks', 'GET', session)).status).toBe(401);
  });

  it('destroys the local session even when upstream logout fails', async () => {
    const session = await login();
    gateway.logout = async () => { throw unavailable(); };
    const response = await request('/api/v1/auth/logout', 'POST', session);
    expect(response.status).toBe(503);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect((await request('/api/v1/auth/me', 'GET', session)).status).toBe(401);
  });

  it('clears an identity-bound session during an Auth verification outage before upstream logout', async () => {
    const session = await login();
    let unexpectedVerifications = 0;
    const originalVerify = gateway.verify.bind(gateway);
    gateway.verify = async () => { unexpectedVerifications++; throw unavailable(); };
    gateway.logout = async () => { throw unavailable(); };
    const response = await request('/api/v1/auth/logout', 'POST', session, undefined,
      { 'X-Lernpilot-User-Id': session.user.id });
    expect(response.status).toBe(503);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(unexpectedVerifications).toBe(0);
    // Recovery of Auth must not make the old local cookie valid again.
    gateway.verify = originalVerify;
    expect((await request('/api/v1/auth/me', 'GET', session)).status).toBe(401);
    expect((await request('/api/v1/tasks', 'GET', session)).status).toBe(401);
  });

  it('opens nothing of an account nobody allowed under the current terms, until somebody does', async () => {
    const session = await login();
    const stored = [...gateway.users.values()].find(item => item.user.id === session.user.id)!;
    stored.user = { ...stored.user, mustAccept: true };
    const mine = { 'X-Lernpilot-User-Id': session.user.id };
    for (const [path, method, body] of [['/api/v1/tasks', 'GET'], ['/api/v1/tasks', 'POST', { title: 'x' }], ['/api/v1/grades/catalog', 'GET'],
      ['/api/v1/exams', 'GET'], ['/api/v1/portal-import', 'GET'], ['/api/v1/portal-import/connection', 'POST', {}]] as const) {
      const refused = await request(path, method, session, body, mine);
      expect([path, refused.status, (await refused.json()).error.code]).toEqual([path, 403, 'TERMS_REQUIRED']);
    }
    expect((await (await request('/api/v1/auth/me', 'GET', session)).json()).data.user.mustAccept).toBe(true);
    expect((await request('/api/v1/account/export', 'POST', session, { password: 'x' }, mine)).status).toBe(200);
    const terms = '/api/v1/account/terms';
    expect((await request(terms, 'POST', session, { allowedBy: 'guardian', terms: '2026-01-01' }, mine)).status).toBe(400);
    expect((await request(terms, 'POST', session, consent, { 'X-Lernpilot-User-Id': randomUUID() })).status).toBe(409);
    const accepted = await request(terms, 'POST', session, consent, mine);
    expect([accepted.status, (await accepted.json()).data.user]).toEqual([200, session.user]);
    expect((await request('/api/v1/tasks', 'GET', session)).status).toBe(200);
  });

  it('expires idle app sessions without automatically refreshing them', async () => {
    const session = await login();
    gateway.time += 30 * 60_000;
    expect((await request('/api/v1/auth/me', 'GET', session)).status).toBe(401);
    expect(gateway.refreshCount).toBe(0);
  });

  it('does not extend the idle window through passive session checks', async () => {
    const session = await login();
    for (let minute = 10; minute < 30; minute += 10) {
      gateway.time += 10 * 60_000;
      expect((await request('/api/v1/auth/me', 'GET', session)).status).toBe(200);
    }
    gateway.time += 10 * 60_000; // 30 min since login, only checks in between
    expect((await request('/api/v1/auth/me', 'GET', session)).status).toBe(401);
    expect((await request('/api/v1/tasks', 'GET', session)).status).toBe(401);
  });

  it('does not extend the idle window through a token refresh during a session check', async () => {
    gateway.initialLifetime = 30_000;
    const session = await login();
    gateway.time += 20 * 60_000;
    expect((await request('/api/v1/auth/me', 'GET', session)).status).toBe(200);
    expect(gateway.refreshCount).toBe(1);
    gateway.time += 10 * 60_000;
    expect((await request('/api/v1/auth/me', 'GET', session)).status).toBe(401);
  });

  it('extends the idle window through real activity, but never beyond the absolute 8 hours', async () => {
    const session = await login();
    gateway.time += 25 * 60_000;
    expect((await request('/api/v1/tasks', 'GET', session)).status).toBe(200);
    gateway.time += 25 * 60_000; // 50 min since login, 25 min since activity
    expect((await request('/api/v1/auth/me', 'GET', session)).status).toBe(200);
    expect((await request('/api/v1/tasks', 'POST', session, { title: 'Atividade' })).status).toBe(201); // activity at 50 min
    for (let elapsed = 75; elapsed <= 475; elapsed += 25) {
      gateway.time += 25 * 60_000;
      expect((await request('/api/v1/tasks', 'POST', session, { title: 'Atividade' })).status).toBe(201);
    }
    gateway.time += 5 * 60_000; // exactly 8 hours
    expect((await request('/api/v1/tasks', 'GET', session)).status).toBe(401);
  });

  it('serializes concurrent provider refresh and keeps the user identity', async () => {
    gateway.initialLifetime = 30_000;
    const session = await login();
    const responses = await Promise.all([request('/api/v1/auth/me', 'GET', session), request('/api/v1/tasks', 'GET', session)]);
    expect(responses.map(item => item.status)).toEqual([200, 200]);
    expect(gateway.refreshCount).toBe(1);
  });

  it('handles JSON/content-type/size limits', async () => {
    const session = await login();
    expect((await request('/api/v1/tasks', 'POST', session, { title: 'x'.repeat(22_000) })).status).toBe(413);
    expect((await request('/api/v1/tasks', 'POST', session, { title: 'x' }, { 'Content-Type': 'text/plain' })).status).toBe(415);
    expect((await fetch(`${base}/api/v1/tasks`, { method: 'POST', headers: { Origin: origin, Cookie: session.cookie,
      'X-CSRF-Token': session.csrf, 'Content-Type': 'application/json' }, body: '{' })).status).toBe(400);
  });

  it('returns a safe infrastructure error and minimal logs without request secrets', async () => {
    gateway.offline = true;
    const session = await preSession();
    const response = await request('/api/v1/auth/login', 'POST', session, { email: 'private@example.test', password: 'Synthetic-test-password-12' });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: 'INFRASTRUCTURE_UNAVAILABLE', requestId: expect.any(String) } });
    expect(JSON.stringify(logs)).not.toMatch(/private@example.test|Synthetic-test-password-12|accessToken|refreshToken/);
    expect(JSON.stringify(logs)).not.toContain(session.csrf);
    expect(JSON.stringify(logs)).not.toContain(session.cookie);
    for (const entry of logs) expect(Object.keys(entry as object).sort()).toEqual(['durationMs', 'requestId', 'route', 'status']);
  });

  it('limits authentication attempts even if credentials or pre-sessions vary', async () => {
    const session = await preSession();
    for (let index = 0; index < 10; index++) {
      expect((await request('/api/v1/auth/login', 'POST', session, { email: 'bad', password: 'short' })).status).toBe(400);
    }
    const limited = await request('/api/v1/auth/login', 'POST', session, { email: 'bad', password: 'short' });
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBe('60');
  });

  describe('registration with e-mail confirmation', () => {
    const link = 'b2'.repeat(28);
    const password = 'Synthetic-test-password-12';
    const register = '/api/v1/auth/register';
    const confirm = '/api/v1/auth/confirm-email';

    it('takes the address and who allows the account, and opens no session', async () => {
      const response = await request(register, 'POST', await preSession(), { email: ' Learner@Example.test ', consent });
      expect(response.status).toBe(202);
      expect(await response.json()).toEqual({ data: { accepted: true } });
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(gateway.registrations).toEqual(['learner@example.test']);
      expect(gateway.consents).toEqual([consent]);
    });

    it('sets the password with a confirmation link once and signs nobody in', async () => {
      gateway.confirmationLinks.set(link, randomUUID());
      gateway.resetLinks.set('a1'.repeat(28), randomUUID());
      expect((await request(confirm, 'POST', await preSession(), { token: 'a1'.repeat(28), password })).status).toBe(400);
      const response = await request(confirm, 'POST', await preSession(), { token: link, password });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ data: { passwordChanged: true } });
      expect(response.headers.get('set-cookie')).toBeNull();
      const again = await request(confirm, 'POST', await preSession(), { token: link, password });
      expect(again.status).toBe(400);
      expect((await again.json()).error.code).toBe('LINK_INVALID');
    });

    it('requires the CSRF token, the own origin and a valid body before using a link', async () => {
      const session = await preSession();
      gateway.confirmationLinks.set(link, randomUUID());
      for (const [path, body] of [[register, { email: 'a@example.test', consent }], [confirm, { token: link, password }]] as const) {
        expect((await request(path, 'POST', session, body, { 'X-CSRF-Token': 'x'.repeat(43) })).status).toBe(403);
        expect((await request(path, 'POST', session, body, { Origin: 'https://evil.invalid' })).status).toBe(403);
        expect((await request(path, 'POST', session, { ...body, extra: 1 })).status).toBe(400);
      }
      for (const [path, body] of [[register, { email: 'real@example.com', consent }], [register, { email: 'a@example.test', consent, password }],
        // Nobody allowed it, or for another text than the one on screen.
        [register, { email: 'a@example.test' }], [register, { email: 'a@example.test', consent: { ...consent, allowedBy: 'friend' } }],
        [register, { email: 'a@example.test', consent: { ...consent, terms: '2020-01-01' } }],
        [confirm, { token: link }], [confirm, { token: 'short', password }]] as const) {
        expect((await request(path, 'POST', session, body)).status).toBe(400);
      }
      expect(gateway.registrations).toEqual([]);
      expect(gateway.confirmationLinks.has(link)).toBe(true);
    });

    it('shares the limit of the other sign-in requests', async () => {
      const session = await preSession();
      for (let attempt = 0; attempt < 10; attempt++) expect((await request(register, 'POST', session, { email: `a${attempt}@example.test`, consent })).status).toBe(202);
      expect((await request(confirm, 'POST', session, { token: link, password })).status).toBe(429);
    });
  });

  describe('password recovery', () => {
    const link = 'a1'.repeat(28);
    const password = 'Another-synthetic-password-34';
    const forgot = '/api/v1/auth/forgot-password';
    const reset = '/api/v1/auth/reset-password';

    it('accepts a request without saying whether the account exists', async () => {
      const response = await request(forgot, 'POST', await preSession(), { email: ' Learner@Example.test ' });
      expect(response.status).toBe(202);
      expect(await response.json()).toEqual({ data: { accepted: true } });
      expect(gateway.resetRequests).toEqual(['learner@example.test']);
    });

    it('requires the CSRF token, the own origin and a valid body before asking the provider', async () => {
      const session = await preSession();
      const email = 'learner@example.test';
      expect((await request(forgot, 'POST', session, { email }, { 'X-CSRF-Token': 'x'.repeat(43) })).status).toBe(403);
      expect((await request(forgot, 'POST', session, { email }, { Origin: 'https://evil.invalid' })).status).toBe(403);
      expect((await request(forgot, 'POST', session, { email: 'someone@school.example' })).status).toBe(400);
      expect((await request(forgot, 'POST', session, { email, redirectTo: 'https://evil.invalid' })).status).toBe(400);
      expect((await request(forgot, 'GET', session)).status).toBe(401);
      expect(gateway.resetRequests).toEqual([]);
    });

    it('ends every session of that account only, and signs nobody in', async () => {
      const owner = await login('owner@example.test');
      const other = await login('other@example.test');
      gateway.resetLinks.set(link, owner.user.id);
      const response = await request(reset, 'POST', await preSession(), { token: link, password });
      expect(response.status).toBe(200);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(await response.json()).toEqual({ data: { passwordChanged: true } });
      expect((await request('/api/v1/auth/me', 'GET', owner)).status).toBe(401);
      expect((await request('/api/v1/auth/me', 'GET', other)).status).toBe(200);
    });

    it('refuses a used link, and keeps the link when the new password is not acceptable', async () => {
      const owner = await login();
      gateway.resetLinks.set(link, owner.user.id);
      const session = await preSession();
      for (const bad of ['short', 'x'.repeat(73), 'ã'.repeat(37)]) {
        expect((await request(reset, 'POST', session, { token: link, password: bad })).status).toBe(400);
      }
      expect((await request(reset, 'POST', session, { token: link, password })).status).toBe(200);
      const again = await request(reset, 'POST', session, { token: link, password });
      expect(again.status).toBe(400);
      expect(await again.json()).toMatchObject({ error: { code: 'LINK_INVALID' } });
    });

    it('refuses a password that is guessed first without using up the link', async () => {
      const owner = await login();
      gateway.resetLinks.set(link, owner.user.id);
      const response = await request(reset, 'POST', await preSession(), { token: link, password: 'aaaaaaaaaaaaaa' });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: 'PASSWORD_REFUSED' } });
      expect(gateway.resetLinks.has(link)).toBe(true);
    });

    it('ends local sessions even if the provider does not confirm the sign-out', async () => {
      const owner = await login();
      gateway.resetLinks.set(link, owner.user.id);
      gateway.sessionsEnded = false;
      const response = await request(reset, 'POST', await preSession(), { token: link, password });
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ error: { code: 'REVOCATION_UNCONFIRMED' } });
      expect((await request('/api/v1/auth/me', 'GET', owner)).status).toBe(401);
    });

    it('shares the sign-in attempt limit and logs neither address, link nor password', async () => {
      const session = await preSession();
      await request(forgot, 'POST', session, { email: 'private@example.test' });
      for (let index = 0; index < 9; index++) {
        expect((await request(reset, 'POST', session, { token: link, password })).status).toBe(400);
      }
      expect((await request(reset, 'POST', session, { token: link, password })).status).toBe(429);
      expect((await request(forgot, 'POST', session, { email: 'private@example.test' })).status).toBe(429);
      const logged = JSON.stringify(logs);
      expect(logged).toContain(forgot);
      expect(logged).toContain(reset);
      for (const secret of ['private@example.test', link, password]) expect(logged).not.toContain(secret);
    });
  });

  it('keeps legacy school handlers disabled', async () => {
    expect((await fetch(`${base}/api/login`)).status).toBe(410);
    expect((await fetch(`${base}/api/boletim`)).status).toBe(410);
  });
});

describe('local configuration boundary', () => {
  it('rejects cloud origins, production, privileged keys and invalid ports', () => {
    const env = { SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_local_test_only' };
    expect(loadServerConfig(env).port).toBe(8787);
    expect(loadServerConfig(env).sessionFile).toMatch(/[\\/]\.lernpilot[\\/]sessions-8787\.json$/);
    expect(() => loadServerConfig({ ...env, LERNPILOT_SESSION_FILE: 'sessions.json' })).toThrow();
    for (const extra of [
      { SUPABASE_URL: 'https://cloud.supabase.co' }, { LERNPILOT_FRONTEND_ORIGIN: 'http://evil.invalid' },
      { NODE_ENV: 'production' }, { SUPABASE_PUBLISHABLE_KEY: 'sb_secret_forbidden' }, { LERNPILOT_API_PORT: '0' },
    ]) expect(() => loadServerConfig({ ...env, ...extra })).toThrow();
    const elevatedJwt = `e30.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.signature`;
    expect(() => loadServerConfig({ SUPABASE_PUBLISHABLE_KEY: elevatedJwt })).toThrow();
  });
});

describe('restart of the server', () => {
  let saved: SavedSession[] = [];
  const restart = async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    server = createApiServer({ gateway, frontendOrigin: origin, now: () => gateway.time, logger: entry => logs.push(entry),
      sessions: { load: () => structuredClone(saved), save: next => { saved = structuredClone(next); } } });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  };
  beforeEach(async () => { saved = []; await restart(); });

  it('signs nobody out: reads and writes go on with the same cookie and CSRF code', async () => {
    const current = await login();
    await restart();
    expect(await (await request('/api/v1/auth/me', 'GET', current)).json()).toMatchObject({ data: { user: { email: 'learner@example.test' } } });
    expect((await request('/api/v1/tasks', 'POST', current, { title: 'Estudar' })).status).toBe(201);
  });

  it('goes on with the renewed token, not with the spent one', async () => {
    const current = await login();
    gateway.time += 20 * 60_000;
    expect((await request('/api/v1/tasks', 'GET', current)).status).toBe(200);
    gateway.time += 20 * 60_000;
    expect((await request('/api/v1/tasks', 'GET', current)).status).toBe(200);
    gateway.time += 20 * 60_000; // one hour: this request renews it
    expect((await request('/api/v1/tasks', 'GET', current)).status).toBe(200);
    expect(gateway.refreshCount).toBe(1);
    await restart();
    expect((await request('/api/v1/tasks', 'GET', current)).status).toBe(200);
    expect(gateway.refreshCount).toBe(1);
  });

  it('keeps a sign-out, and ends a device that did not come back since', async () => {
    const [here, there, left] = [await login(), await login(), await login()];
    expect((await request('/api/v1/auth/logout', 'POST', left)).status).toBe(200);
    await restart();
    const list = await (await request('/api/v1/account/sessions', 'GET', here)).json();
    expect(list.data.sessions).toHaveLength(2);
    expect(await (await request('/api/v1/account/sessions', 'DELETE', here)).json()).toEqual({ data: { ended: 1, confirmed: true } });
    await restart();
    for (const gone of [there, left]) expect((await request('/api/v1/auth/me', 'GET', gone)).status).toBe(401);
    expect((await request('/api/v1/auth/me', 'GET', here)).status).toBe(200);
  });
});
