import { createHash, createHmac, createPrivateKey, createPublicKey, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { pushEndpoint } from '../src/shared/contracts/reminders.ts';
import { ApiError, limitReached, LIMIT_CODE, unauthenticated, unavailable } from './errors.ts';
import type { ProviderSession } from './types.ts';

/** The server's own key for the push services (VAPID, RFC 8292): the 32 secret bytes of a P-256 key, base64url. */
export const newPushKey = () => String(generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' }).d);

export interface PushKey { publicKey: string; privateKey: KeyObject; secret: string; readerHash: string }

export function readPushKey(raw: string): PushKey {
  const bytes = Buffer.from(raw, 'base64url');
  if (bytes.length !== 32 || bytes.toString('base64url') !== raw) throw new Error('LERNPILOT_PUSH_KEY não é válida. Crie uma com npm run push:key.');
  // Minimal SEC1 form of the key; Node works out the public half.
  const privateKey = createPrivateKey({ format: 'der', type: 'sec1', key: Buffer.concat([Buffer.from('30310201010420', 'hex'), bytes, Buffer.from('a00a06082a8648ce3d030107', 'hex')]) });
  const { x, y } = createPublicKey(privateKey).export({ format: 'jwk' });
  const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(x!, 'base64url'), Buffer.from(y!, 'base64url')]).toString('base64url');
  // Shows the database that the same server asks again. The key itself never leaves this process.
  const secret = createHmac('sha256', bytes).update('lernpilot-reminders').digest('base64url');
  return { publicKey, privateKey, secret, readerHash: createHash('sha256').update(secret).digest('hex') };
}

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
/** Who is sending, for this push service only and for one hour. */
export function pushAuthorization(key: PushKey, endpoint: string, now: number): string {
  const content = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 3600, sub: 'https://github.com/XiruTheRealBoss/lernpilot' })}`;
  return `vapid t=${content}.${sign('sha256', Buffer.from(content), { key: key.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}, k=${key.publicKey}`;
}

export interface ReminderGateway {
  save(session: ProviderSession, endpoint: string, timezone: string, readerHash: string): Promise<void>;
  drop(session: ProviderSession, endpoint: string): Promise<void>;
  /** Browsers to remind now. Each is given out once a day. */
  take(secret: string): Promise<string[]>;
  forget(secret: string, endpoint: string): Promise<void>;
}

export function createReminderGateway(client: (session?: ProviderSession) => SupabaseClient): ReminderGateway {
  async function call(session: ProviderSession | undefined, name: string, args: Record<string, unknown>): Promise<unknown> {
    const { data, error } = await client(session).rpc(name, args);
    if (!error) return data;
    if (error.code === LIMIT_CODE) throw limitReached();
    if (error.code === '23514') throw new ApiError(400, 'INVALID_INPUT', 'Confira os dados preenchidos.');
    if (session && ['42501', 'PGRST301', 'PGRST303'].includes(error.code)) throw unauthenticated();
    throw unavailable();
  }
  return {
    async save(session, endpoint, timezone, readerHash) { await call(session, 'save_push_subscription', { p_endpoint: endpoint, p_timezone: timezone, p_reader_hash: readerHash }); },
    async drop(session, endpoint) { await call(session, 'drop_push_subscription', { p_endpoint: endpoint }); },
    async take(secret) { const data = await call(undefined, 'take_due_reminders', { p_secret: secret }); return Array.isArray(data) ? data.filter((item): item is string => pushEndpoint.safeParse(item).success) : []; },
    async forget(secret, endpoint) { await call(undefined, 'forget_push_subscription', { p_secret: secret, p_endpoint: endpoint }); },
  };
}

/** Wakes the browsers that are due. The message is empty: the push service learns nothing, and the text stands in the browser. */
export async function sendDueReminders(gateway: ReminderGateway, key: PushKey, send: typeof fetch = fetch, now: () => number = Date.now): Promise<{ sent: number; failed: number }> {
  const result = { sent: 0, failed: 0 };
  for (const endpoint of await gateway.take(key.secret)) {
    try {
      const answer = await send(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
        headers: { Authorization: pushAuthorization(key, endpoint, now()), TTL: '14400', Urgency: 'normal', Topic: 'lernpilot-amanha', 'Content-Length': '0' } });
      if (answer.status === 404 || answer.status === 410) await gateway.forget(key.secret, endpoint);
      if (answer.ok) result.sent += 1; else result.failed += 1;
    } catch { result.failed += 1; }
  }
  return result;
}
