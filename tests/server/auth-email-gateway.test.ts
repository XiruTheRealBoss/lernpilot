import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SupabaseGateway } from '../../server/supabase-gateway.ts';

// The real Supabase SDK against a scripted Auth server. This does NOT prove the behaviour of Supabase Auth itself.
interface Call { route: string; query: string; body: Record<string, unknown>; authorization?: string }
type Reply = { status: number; body?: unknown };
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.test', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-11-27T12:00:00Z' };
const jwt = [{ alg: 'HS256', typ: 'JWT' }, { sub: user.id, exp: 4102444800 }].map(part => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.') + '.c2lnbmF0dXJl';
const session: Reply = { status: 200, body: { access_token: jwt, refresh_token: 'refresh', token_type: 'bearer', expires_in: 300, expires_at: 4102444800, user } };
const input = { token: 'a1'.repeat(28), password: 'Another-synthetic-password-34' };

let calls: Call[];
let replies: Record<string, Reply>;
let auth: Server;
let gateway: SupabaseGateway;

beforeEach(async () => {
  calls = [];
  replies = { 'POST /recover': { status: 200, body: {} }, 'POST /verify': session, 'PUT /user': { status: 200, body: user }, 'POST /logout': { status: 204 } };
  auth = createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      const url = new URL(req.url!, 'http://127.0.0.1');
      const route = `${req.method} ${url.pathname.replace('/auth/v1', '')}`;
      calls.push({ route, query: url.search, body: raw ? JSON.parse(raw) : {}, authorization: req.headers.authorization });
      const reply = replies[route] ?? { status: 404, body: {} };
      // Auth names this version in its answers; the SDK reads error codes accordingly.
      res.writeHead(reply.status, { 'Content-Type': 'application/json', 'X-Supabase-Api-Version': '2024-01-01' });
      res.end(reply.body === undefined ? undefined : JSON.stringify(reply.body));
    });
  });
  await new Promise<void>(resolve => auth.listen(0, '127.0.0.1', resolve));
  gateway = new SupabaseGateway({ port: 8787, frontendOrigin: 'http://127.0.0.1:5174',
    supabaseUrl: `http://127.0.0.1:${(auth.address() as AddressInfo).port}`, supabasePublicKey: 'sb_publishable_local_test_only' });
});
afterEach(async () => {
  auth.closeAllConnections();
  await new Promise(resolve => auth.close(resolve));
});

describe('password recovery through the Supabase SDK', () => {
  it('asks Auth for an e-mail that leads to the reset page', async () => {
    await gateway.requestPasswordReset(user.email);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ route: 'POST /recover', body: { email: user.email } });
    expect(new URLSearchParams(calls[0].query).get('redirect_to')).toBe('http://127.0.0.1:5174/reset-password');
  });

  it('hides refusals that only existing accounts can cause, but reports an outage', async () => {
    replies['POST /recover'] = { status: 429, body: { code: 'over_email_send_rate_limit', msg: 'wait' } };
    await expect(gateway.requestPasswordReset(user.email)).resolves.toBeUndefined();
    replies['POST /recover'] = { status: 500, body: { code: 'unexpected_failure', msg: 'mail' } };
    await expect(gateway.requestPasswordReset(user.email)).rejects.toMatchObject({ status: 503 });
  });

  it('uses the link, sets the password as that account and signs out everywhere', async () => {
    await expect(gateway.resetPassword(input)).resolves.toEqual({ userId: user.id, sessionsEnded: true });
    expect(calls.map(call => call.route)).toEqual(['POST /verify', 'PUT /user', 'POST /logout']);
    expect(calls[0].body).toMatchObject({ token_hash: input.token, type: 'recovery' });
    expect(calls[1]).toMatchObject({ body: { password: input.password }, authorization: `Bearer ${jwt}` });
    expect(calls[2]).toMatchObject({ query: '?scope=global', authorization: `Bearer ${jwt}` });
  });

  it('never touches the password with an expired link', async () => {
    replies['POST /verify'] = { status: 403, body: { code: 'otp_expired', msg: 'expired' } };
    await expect(gateway.resetPassword(input)).rejects.toMatchObject({ status: 400, code: 'RESET_LINK_INVALID' });
    expect(calls.map(call => call.route)).toEqual(['POST /verify']);
  });

  it('reports the limit that applies to everyone instead of promising an e-mail', async () => {
    replies['POST /recover'] = { status: 429, body: { code: 'over_request_rate_limit', msg: 'wait' } };
    await expect(gateway.requestPasswordReset(user.email)).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });

  it('keeps a link apart from a temporary limit of Auth', async () => {
    replies['POST /verify'] = { status: 429, body: { code: 'over_request_rate_limit', msg: 'wait' } };
    await expect(gateway.resetPassword(input)).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });

  it('treats the current password as done and still signs out everywhere', async () => {
    replies['PUT /user'] = { status: 422, body: { code: 'same_password', msg: 'same' } };
    await expect(gateway.resetPassword(input)).resolves.toEqual({ userId: user.id, sessionsEnded: true });
  });

  it('does not claim success when the update or the sign-out fails', async () => {
    replies['POST /logout'] = { status: 500, body: { code: 'unexpected_failure', msg: 'down' } };
    await expect(gateway.resetPassword(input)).resolves.toMatchObject({ sessionsEnded: false });
    replies['PUT /user'] = { status: 500, body: { code: 'unexpected_failure', msg: 'down' } };
    calls.length = 0;
    await expect(gateway.resetPassword(input)).rejects.toMatchObject({ status: 503, code: 'RESET_NOT_SAVED' });
    expect(calls[calls.length - 1]).toMatchObject({ route: 'POST /logout', query: '?scope=local' });
  });
});

describe('e-mail confirmation through the Supabase SDK', () => {
  const credentials = { email: user.email, password: 'Synthetic-test-password-12' };
  const page = 'http://127.0.0.1:5174/confirm-email';

  it('registers with a link to the confirmation page and opens no session', async () => {
    replies['POST /signup'] = { status: 200, body: { ...user, confirmation_sent_at: '2027-01-02T12:00:00Z' } };
    await expect(gateway.register(credentials)).resolves.toBeNull();
    expect(calls[0]).toMatchObject({ route: 'POST /signup', body: credentials });
    expect(new URLSearchParams(calls[0].query).get('redirect_to')).toBe(page);
  });

  it('does not claim that an e-mail was sent if Auth refused the registration for now', async () => {
    replies['POST /signup'] = { status: 429, body: { code: 'over_email_send_rate_limit', msg: 'wait' } };
    await expect(gateway.register(credentials)).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });

  it('tells an unconfirmed address apart from a wrong password', async () => {
    replies['POST /token'] = { status: 400, body: { code: 'email_not_confirmed', msg: 'Email not confirmed' } };
    await expect(gateway.login(credentials)).rejects.toMatchObject({ status: 403, code: 'EMAIL_NOT_CONFIRMED' });
    replies['POST /token'] = { status: 400, body: { code: 'invalid_credentials', msg: 'Invalid login credentials' } };
    await expect(gateway.login(credentials)).rejects.toMatchObject({ status: 401, code: 'LOGIN_FAILED' });
    replies['POST /token'] = { status: 429, body: { code: 'over_request_rate_limit', msg: 'wait' } };
    await expect(gateway.login(credentials)).rejects.toMatchObject({ status: 429, code: 'RATE_LIMITED' });
  });

  it('sends a new link, hides refusals and reports an outage', async () => {
    replies['POST /resend'] = { status: 200, body: {} };
    await gateway.resendConfirmation(user.email);
    expect(calls[0]).toMatchObject({ route: 'POST /resend', body: { type: 'signup', email: user.email } });
    expect(new URLSearchParams(calls[0].query).get('redirect_to')).toBe(page);
    replies['POST /resend'] = { status: 429, body: { code: 'over_email_send_rate_limit', msg: 'wait' } };
    await expect(gateway.resendConfirmation(user.email)).resolves.toBeUndefined();
    replies['POST /resend'] = { status: 429, body: { code: 'over_request_rate_limit', msg: 'wait' } };
    await expect(gateway.resendConfirmation(user.email)).rejects.toMatchObject({ status: 429 });
    replies['POST /resend'] = { status: 500, body: {} };
    await expect(gateway.resendConfirmation(user.email)).rejects.toMatchObject({ status: 503 });
  });

  it('confirms with a registration link only and ends the session that Auth opens', async () => {
    await gateway.confirmEmail(input.token);
    expect(calls.map(call => call.route)).toEqual(['POST /verify', 'POST /logout']);
    expect(calls[0].body).toMatchObject({ token_hash: input.token, type: 'signup' });
    expect(calls[1]).toMatchObject({ query: '?scope=local', authorization: `Bearer ${jwt}` });
  });

  it('tells a used link, a temporary limit and an outage apart', async () => {
    for (const [status, code] of [[403, 'CONFIRMATION_LINK_INVALID'], [429, 'RATE_LIMITED'], [500, 'INFRASTRUCTURE_UNAVAILABLE']] as const) {
      replies['POST /verify'] = { status, body: { code: status === 403 ? 'otp_expired' : 'x', msg: 'x' } };
      await expect(gateway.confirmEmail(input.token)).rejects.toMatchObject({ code });
    }
  });
});
