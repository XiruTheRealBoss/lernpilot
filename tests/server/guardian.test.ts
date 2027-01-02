import { afterEach, beforeEach, expect, it } from 'vitest';
import { createApiServer } from '../../server/app.ts';
import { invalidLink, refusalStays, unauthenticated } from '../../server/errors.ts';
import type { GuardianGateway } from '../../server/guardian-gateway.ts';
import type { LyceumConnection } from '../../server/grading/lyceum-connection.ts';
import type { InfrastructureGateway } from '../../server/types.ts';
import { ACCOUNT_TERMS, type AuthUser } from '../../src/shared/contracts/core.ts';
import { guardianLink, guardianView, ownGuardian, type GuardianState } from '../../src/shared/contracts/guardian.ts';

// Real HTTP with a fake database; tests/database/guardian.test.ts checks the rules of the real one.
const origin = 'http://127.0.0.1:5173';
const token = 'g'.repeat(43);
let server: ReturnType<typeof createApiServer>;
let base: string;
let user: AuthUser;
let state: GuardianState;
let cancelled: string[];
let logs: unknown[];

beforeEach(async () => {
  user = { id: '00000000-0000-4000-8000-000000000001', email: 'learner@example.test' }; state = 'none'; cancelled = []; logs = [];
  const session = () => ({ user, accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 3600_000 });
  const gateway = { login: async () => session(), refresh: async () => session(), verify: async () => user, listTasks: async () => [], exportAccount: async () => ({ tasks: [] }), logout: async () => undefined } as unknown as InfrastructureGateway;
  const view = () => ({ account: 'l•••@example.test', state, answeredAt: state === 'none' ? null : '2027-01-02T08:00:00+00:00' });
  const guardian: GuardianGateway = {
    own: async () => ({ state, needed: true, answeredAt: null, linkUntil: null }),
    createLink: async ({ user: owner }) => { if (owner.id !== user.id) throw unauthenticated(); if (state === 'refused') throw refusalStays(); return { token, until: '2027-01-09T08:00:00+00:00' }; },
    view: async given => { if (given !== token) throw invalidLink(); return view(); },
    answer: async (given, allowed) => {
      if (given !== token) throw invalidLink();
      state = allowed ? 'allowed' : 'refused'; user = { id: user.id, email: user.email, ...(allowed ? {} : { paused: true }) };
      return view();
    },
  };
  const lyceum = { cancel: (owner: string) => cancelled.push(owner), prune: () => undefined, status: () => ({ state: 'idle' }) } as unknown as LyceumConnection;
  server = createApiServer({ gateway, guardian, lyceum, frontendOrigin: origin, logger: entry => logs.push(entry) });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
});
afterEach(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });

interface Browser { cookie: string; csrf: string }
const call = (path: string, method: string, browser: Browser, body?: unknown) => fetch(`${base}${path}`, { method,
  headers: { Origin: origin, Cookie: browser.cookie, 'X-CSRF-Token': browser.csrf, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
async function stranger(): Promise<Browser> { const res = await fetch(`${base}/auth/csrf`); return { cookie: res.headers.get('set-cookie')!.split(';')[0], csrf: (await res.json()).data.csrfToken }; }
async function student(): Promise<Browser> {
  const res = await call('/auth/login', 'POST', await stranger(), { email: user.email, password: 'Synthetic-test-password-12' });
  return { cookie: res.headers.get('set-cookie')!.split(';')[0], csrf: (await res.json()).data.csrfToken };
}

it('lets the student make a link and a guardian without an account answer it', async () => {
  const ana = await student();
  expect(ownGuardian.parse((await (await call('/account/guardian', 'GET', ana)).json()).data).state).toBe('none');
  const made = await call('/account/guardian', 'POST', ana);
  expect(made.status).toBe(201);
  const link = guardianLink.parse((await made.json()).data);
  const mother = await stranger();
  const seen = await call('/guardian/view', 'POST', mother, { token: link.token });
  expect(guardianView.parse((await seen.json()).data)).toEqual({ account: 'l•••@example.test', state: 'none', answeredAt: null });
  const answered = await call('/guardian/answer', 'POST', mother, { token: link.token, allowed: true, terms: ACCOUNT_TERMS });
  expect(guardianView.parse((await answered.json()).data).state).toBe('allowed');
  expect(answered.headers.get('set-cookie')).toBeNull();
  expect(JSON.stringify(logs)).not.toContain(link.token);
  expect(JSON.stringify(logs)).toContain('/api/v1/guardian/answer');
});

it('stops the account at once after a refusal, but not taking the data away or leaving', async () => {
  const ana = await student();
  expect((await call('/tasks', 'GET', ana)).status).toBe(200);
  await call('/guardian/answer', 'POST', await stranger(), { token, allowed: false, terms: ACCOUNT_TERMS });
  const refused = await call('/tasks', 'GET', ana);
  expect([refused.status, (await refused.json()).error.code]).toEqual([403, 'GUARDIAN_REFUSED']);
  expect(cancelled).toEqual([user.id]);
  expect((await (await call('/auth/me', 'GET', ana)).json()).data.user.paused).toBe(true);
  const another = await call('/account/guardian', 'POST', ana);
  expect([another.status, (await another.json()).error.code]).toEqual([409, 'GUARDIAN_DECIDED']);
  expect((await call('/account/export', 'POST', ana, { password: 'Synthetic-test-password-12' })).status).toBe(200);
  expect((await call('/auth/logout', 'POST', ana, {})).status).toBe(200);
});

it('refuses strangers without a link, other terms, other sites and guessing', async () => {
  const mother = await stranger();
  expect((await call('/account/guardian', 'GET', mother)).status).toBe(401);
  expect((await call('/account/guardian', 'POST', mother)).status).toBe(401);
  for (const [path, body] of [['/guardian/view', { token: 'short' }], ['/guardian/view', { token: 'x'.repeat(43) }],
    ['/guardian/answer', { token, allowed: true, terms: '2020-01-01' }], ['/guardian/answer', { token, allowed: 'yes', terms: ACCOUNT_TERMS }]] as const)
    expect((await call(path, 'POST', mother, body)).status).toBe(400);
  expect((await call('/guardian/answer', 'POST', { ...mother, csrf: 'x'.repeat(43) }, { token, allowed: true, terms: ACCOUNT_TERMS })).status).toBe(403);
  expect(state).toBe('none');
  const many = await Promise.all(Array.from({ length: 20 }, () => call('/guardian/view', 'POST', mother, { token })));
  expect(many.some(answer => answer.status === 429)).toBe(true);
});
