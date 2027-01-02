import { createPublicKey, verify } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiServer } from '../../server/app.ts';
import { newPushKey, pushAuthorization, readPushKey, sendDueReminders, type ReminderGateway } from '../../server/reminders.ts';
import type { InfrastructureGateway } from '../../server/types.ts';
import { pushEndpoint } from '../../src/shared/contracts/reminders.ts';

const key = readPushKey(newPushKey());
const phone = 'https://fcm.googleapis.com/fcm/send/abcdef0123456789';
const fake = () => ({ save: vi.fn(async () => undefined), drop: vi.fn(async () => undefined), take: vi.fn(async () => [phone, `${phone}-2`]), forget: vi.fn(async () => undefined) }) satisfies ReminderGateway;

describe('sending', () => {
  it('signs for this push service only, so that the public key confirms it', () => {
    const [, token, publicKey] = pushAuthorization(key, phone, 1_800_000_000_000).match(/^vapid t=([^,]+), k=(.+)$/)!;
    expect(publicKey).toBe(key.publicKey);
    const [head, body, signature] = token.split('.');
    expect(JSON.parse(Buffer.from(body, 'base64url').toString())).toMatchObject({ aud: 'https://fcm.googleapis.com', exp: 1_800_003_600 });
    const point = Buffer.from(publicKey, 'base64url');
    const jwk = { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') };
    expect(verify('sha256', Buffer.from(`${head}.${body}`), { key: createPublicKey({ format: 'jwk', key: jwk }), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true);
  });

  it('sends nothing but an empty signal, and forgets a browser that is gone', async () => {
    const gateway = fake();
    const send = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(null, { status: 201 })).mockResolvedValueOnce(new Response(null, { status: 410 }));
    expect(await sendDueReminders(gateway, key, send as unknown as typeof fetch)).toEqual({ sent: 1, failed: 1 });
    for (const [, init] of send.mock.calls) { expect(init!.body).toBeUndefined(); expect(init!.redirect).toBe('error'); }
    expect(gateway.forget).toHaveBeenCalledExactlyOnceWith(key.secret, phone);
  });

  it('goes on when one push service does not answer', async () => {
    const send = vi.fn(async () => new Response(null, { status: 201 })).mockRejectedValueOnce(new Error('network'));
    expect(await sendDueReminders(fake(), key, send as unknown as typeof fetch)).toEqual({ sent: 1, failed: 1 });
  });

  it('calls no address but those of the browsers\' push services', () => {
    for (const good of [phone, 'https://updates.push.services.mozilla.com/wpush/v2/abc', 'https://web.push.apple.com/abcdef', 'https://db5p.notify.windows.com/w/?token=abc']) expect(pushEndpoint.safeParse(good).success).toBe(true);
    for (const bad of ['http://fcm.googleapis.com/abcdef', 'https://127.0.0.1:54321/rest/v1/tasks', 'https://fcm.googleapis.com.example.test/a', 'https://fcm.googleapis.com@example.test/a', 'https://fcm.googleapis.com:8443/abc', 'https://a.b.notify.windows.com/abc']) expect(pushEndpoint.safeParse(bad).success).toBe(false);
  });

  it('refuses a broken key instead of starting without reminders', () => { expect(() => readPushKey('short')).toThrow('push:key'); });
});

describe('route', () => {
  let server: ReturnType<typeof createApiServer>, base: string, gateway: ReturnType<typeof fake>, paused: boolean;
  const origin = 'http://127.0.0.1:5173';
  async function start(on: boolean) {
    gateway = fake(); paused = false;
    const user = () => ({ id: '00000000-0000-4000-8000-000000000001', email: 'learner@example.test', ...(paused ? { paused: true as const } : {}) });
    const session = () => ({ user: user(), accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 3600_000 });
    server = createApiServer({ gateway: { login: async () => session(), refresh: async () => session(), verify: async () => user() } as unknown as InfrastructureGateway,
      reminders: on ? { gateway, key } : undefined, frontendOrigin: origin });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;
    let cookie = '', csrf = '';
    const call = async (path: string, method = 'GET', body?: unknown) => {
      const res = await fetch(`${base}${path}`, { method, headers: { Origin: origin, Cookie: cookie, 'X-CSRF-Token': csrf, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const data = await res.json(); cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie; csrf = data.data?.csrfToken ?? csrf;
      return { status: res.status, data: data.data };
    };
    await call('/auth/csrf');
    return { call, signIn: () => call('/auth/login', 'POST', { email: 'learner@example.test', password: 'Synthetic-test-password-12' }) };
  }
  afterEach(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });

  it('says that there are none unless the server has a key', async () => {
    const { call, signIn } = await start(false); await signIn();
    expect(await call('/account/reminders')).toEqual({ status: 200, data: { publicKey: null } });
    expect((await call('/account/reminders', 'POST', { endpoint: phone, timezone: 'America/Sao_Paulo' })).status).toBe(404);
  });

  it('takes a browser from the signed-in account only, and lets it go again', async () => {
    const { call, signIn } = await start(true);
    expect((await call('/account/reminders', 'POST', { endpoint: phone, timezone: 'UTC' })).status).toBe(401);
    await signIn();
    expect((await call('/account/reminders')).data).toEqual({ publicKey: key.publicKey });
    expect((await call('/account/reminders', 'POST', { endpoint: 'https://127.0.0.1/internal-page', timezone: 'UTC' })).status).toBe(400);
    expect((await call('/account/reminders', 'POST', { endpoint: phone, timezone: 'America/Sao_Paulo' })).status).toBe(201);
    expect(gateway.save).toHaveBeenCalledExactlyOnceWith(expect.anything(), phone, 'America/Sao_Paulo', key.readerHash);
    paused = true;
    expect((await call('/account/reminders', 'POST', { endpoint: phone, timezone: 'UTC' })).status).toBe(403);
    expect((await call('/account/reminders', 'DELETE', { endpoint: phone })).status).toBe(200);
    expect(gateway.drop).toHaveBeenCalledTimes(1);
  });
});
