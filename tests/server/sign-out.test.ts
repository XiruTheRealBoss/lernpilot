import { afterEach, describe, expect, it, vi } from 'vitest';
import { SupabaseGateway } from '../../server/supabase-gateway.ts';
import { SessionStore } from '../../server/sessions.ts';
import type { ServerConfig } from '../../server/config.ts';

const id = '00000000-0000-4000-8000-000000000001';
const user = { id, aud: 'authenticated', email: 'ana@example.test', created_at: '2027-01-01T00:00:00Z', app_metadata: {}, user_metadata: {} };
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const accessToken = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: id, exp: Math.floor(Date.now() / 1000) + 600 })}.${Buffer.from('invented').toString('base64url')}`;
const session = { accessToken, refreshToken: 'synthetic', expiresAt: Date.now() + 600_000, user: { id, email: user.email } };
const gateway = new SupabaseGateway({ supabaseUrl: 'http://127.0.0.1:1', supabasePublicKey: 'synthetic' } as ServerConfig);
const answer = (status: number, code = 'session_not_found') => vi.stubGlobal('fetch', vi.fn(async (address: string | URL | Request) => String(address).includes('/logout')
  ? new Response(status === 204 ? null : JSON.stringify({ error_code: code, message: 'x' }), { status })
  : Response.json(user)));
afterEach(() => vi.unstubAllGlobals());

describe('sign-out at the provider', () => {
  it('does not claim that every device was signed out when the provider refuses', async () => {
    for (const status of [401, 403, 404, 500]) {
      answer(status);
      await expect(gateway.logout(session, 'global')).rejects.toMatchObject({ code: 'LOGOUT_REVOCATION_UNCONFIRMED' });
    }
    answer(204);
    await expect(gateway.logout(session, 'global')).resolves.toBeUndefined();
  });
  it('takes a session that no longer exists as signed out', async () => {
    answer(403);
    await expect(gateway.logout(session)).resolves.toBeUndefined();
    answer(401, 'bad_jwt');
    await expect(gateway.logout(session)).rejects.toMatchObject({ code: 'LOGOUT_REVOCATION_UNCONFIRMED' });
    answer(500);
    await expect(gateway.logout(session)).rejects.toMatchObject({ code: 'LOGOUT_REVOCATION_UNCONFIRMED' });
  });
});

it('runs what one account asks for in order, also after a failure, and other accounts at once', async () => {
  const store = new SessionStore();
  const steps: string[] = [];
  let release!: () => void;
  const first = store.inOrder('a', async () => { await new Promise<void>(resolve => { release = resolve; }); steps.push('a1'); throw new Error('x'); });
  const second = store.inOrder('a', async () => { steps.push('a2'); });
  await store.inOrder('b', async () => { steps.push('b1'); });
  release();
  await expect(first).rejects.toThrow('x');
  await second;
  expect(steps).toEqual(['b1', 'a1', 'a2']);
});
