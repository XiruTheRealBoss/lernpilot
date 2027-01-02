import { z } from 'zod';
import { ACCOUNT_TERMS } from './core.ts';

const state = z.enum(['none', 'allowed', 'outdated', 'refused']);
/** After a refusal the account waits this long for another answer, then private.forget_expired() deletes it. */
export const REFUSED_DAYS = 30;
const moment = z.iso.datetime({ offset: true }).nullable();
/** Both pages show this: which answer counts now, and since when. */
export type GuardianState = z.infer<typeof state>;

export const guardianToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
/** For the student. `needed` is false for somebody who answered to be 18 or older. */
export const ownGuardian = z.strictObject({ state, needed: z.boolean(), answeredAt: moment, linkUntil: moment });
export type OwnGuardian = z.infer<typeof ownGuardian>;
export const guardianLink = z.strictObject({ token: guardianToken, until: z.iso.datetime({ offset: true }) });
export type GuardianLink = z.infer<typeof guardianLink>;

/** For the guardian, who has only the link. */
export const guardianView = z.strictObject({ account: z.string().max(260), state, answeredAt: moment });
export type GuardianView = z.infer<typeof guardianView>;
export const viewGuardianLink = z.strictObject({ token: guardianToken });
export const answerGuardianLink = z.strictObject({ token: guardianToken, allowed: z.boolean(), terms: z.literal(ACCOUNT_TERMS) });
