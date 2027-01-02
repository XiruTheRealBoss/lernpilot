import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApiServer } from '../../server/app.ts';
import type { GradingGateway } from '../../server/grading/gateway.ts';
import type { InfrastructureGateway, ProviderSession } from '../../server/types.ts';

// Real HTTP with a fake provider. Database and RLS isolation is covered in tests/database.
const origin = 'http://127.0.0.1:5173';
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'learner@example.test' };
const scope = { subjectId: '22222222-2222-4222-8222-222222222222', periodId: '33333333-3333-4333-8333-333333333333' };
const path = '/api/v1/grades/target';
const provider: ProviderSession = { accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh', expiresAt: Date.now() + 3_600_000, user };
const target = vi.fn<GradingGateway['target']>();
const saveTarget = vi.fn<GradingGateway['saveTarget']>();
const routes: string[] = [];
let server: ReturnType<typeof createApiServer>;
let base: string;
let headers: Record<string, string>;

beforeEach(async () => {
  target.mockReset().mockResolvedValue({ target: 7 });
  saveTarget.mockReset().mockImplementation((_session, input) => Promise.resolve({ target: input.target }));
  routes.length = 0;
  server = createApiServer({ frontendOrigin: origin, logger: entry => routes.push(entry.route),
    gateway: { login: async () => provider, verify: async () => user } as unknown as InfrastructureGateway,
    grading: { target, saveTarget } as unknown as GradingGateway });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Testserver nicht erreichbar');
  base = `http://127.0.0.1:${address.port}`;
  const session = async (response: Response) => ({ Origin: origin, 'Content-Type': 'application/json',
    Cookie: response.headers.get('set-cookie')!.split(';')[0], 'X-CSRF-Token': (await response.json()).data.csrfToken });
  headers = await session(await fetch(`${base}/api/v1/auth/csrf`));
  headers = await session(await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers,
    body: JSON.stringify({ email: user.email, password: 'Synthetic-test-password-12' }) }));
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
});
const save = (body: unknown, extra: Record<string, string> = {}) =>
  fetch(base + path, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body) });

it('reads, saves and removes a target for exactly one scope', async () => {
  const read = await fetch(`${base}${path}?${new URLSearchParams(scope)}`, { headers });
  expect(await read.json()).toEqual({ data: { target: 7 } });
  expect(target.mock.calls[0][1]).toEqual(scope);
  for (const value of [0, 7.25, null]) {
    const response = await save({ ...scope, target: value });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { target: value } });
  }
  expect(new Set(routes.slice(2))).toEqual(new Set([path]));
});

it('rejects invalid input before the gateway is called', async () => {
  for (const body of [{ ...scope }, { ...scope, target: '7' }, { ...scope, target: 7.00001 }, { ...scope, target: 1e9 },
    { ...scope, target: 7, ownerId: user.id }, { ...scope, periodId: 'x', target: 7 }]) {
    expect((await save(body)).status).toBe(400);
  }
  const query = new URLSearchParams(scope).toString();
  expect((await fetch(`${base}${path}?${query}&subjectId=${scope.subjectId}`, { headers })).status).toBe(400);
  expect((await fetch(`${base}${path}?${query}&ownerId=${user.id}`, { headers })).status).toBe(400);
  expect((await fetch(`${base}${path}`, { method: 'DELETE', headers })).status).toBe(404);
  expect(target).not.toHaveBeenCalled();
  expect(saveTarget).not.toHaveBeenCalled();
});

it('keeps the session, CSRF, origin and account checks', async () => {
  const input = { ...scope, target: 7 };
  expect((await fetch(`${base}${path}?${new URLSearchParams(scope)}`)).status).toBe(401);
  expect((await save(input, { 'X-CSRF-Token': 'wrong' })).status).toBe(403);
  expect((await save(input, { Origin: 'http://attacker.example' })).status).toBe(403);
  expect((await save(input, { 'X-Lernpilot-User-Id': scope.subjectId })).status).toBe(409);
  expect(saveTarget).not.toHaveBeenCalled();
});
