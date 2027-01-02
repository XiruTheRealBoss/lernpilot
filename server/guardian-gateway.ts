import { createHash, randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { z } from 'zod';
import { guardianLink, guardianView, ownGuardian, type GuardianLink, type GuardianView, type OwnGuardian } from '../src/shared/contracts/guardian.ts';
import { ApiError, invalidLink, limitReached, LIMIT_CODE, refusalStays, unauthenticated, unavailable } from './errors.ts';
import type { ProviderSession } from './types.ts';

export interface GuardianGateway {
  own(session: ProviderSession): Promise<OwnGuardian>;
  /** The database keeps only a fingerprint, so the link can be shown once. */
  createLink(session: ProviderSession): Promise<GuardianLink>;
  view(token: string): Promise<GuardianView>;
  answer(token: string, allowed: boolean, terms: string): Promise<GuardianView>;
}

export function createGuardianGateway(client: (session?: ProviderSession) => SupabaseClient): GuardianGateway {
  async function call<T>(schema: z.ZodType<T>, session: ProviderSession | undefined, name: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await client(session).rpc(name, args);
    if (error?.code === 'LPG02') throw invalidLink();
    if (error?.code === 'LPG03') throw refusalStays();
    if (error?.code === LIMIT_CODE) throw limitReached();
    if (error?.code === '23514') throw new ApiError(400, 'INVALID_INPUT', 'Confira os dados preenchidos.');
    if (session && ['42501', 'PGRST301', 'PGRST303'].includes(error?.code ?? '')) throw unauthenticated();
    const result = schema.safeParse(data);
    if (error || !result.success) throw unavailable();
    return result.data;
  }
  return {
    own: session => call(ownGuardian, session, 'own_guardian'),
    async createLink(session) {
      const token = randomBytes(32).toString('base64url');
      const until = await call(guardianLink.shape.until, session, 'create_guardian_link', { p_token_hash: createHash('sha256').update(token).digest('hex') });
      return { token, until };
    },
    view: token => call(guardianView, undefined, 'view_guardian_link', { p_token: token }),
    answer: (token, allowed, terms) => call(guardianView, undefined, 'answer_guardian_link', { p_token: token, p_allowed: allowed, p_terms_version: terms }),
  };
}
