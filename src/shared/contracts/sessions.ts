import { z } from 'zod';

/** Only the kind of browser and system, enough to recognise a device. Never the full browser text, an address or a place. */
export const sessionBrowsers = ['chrome', 'edge', 'firefox', 'safari', 'opera', 'samsung', 'other'] as const;
export const sessionSystems = ['chromeos', 'windows', 'macos', 'android', 'ios', 'linux', 'other'] as const;
export const sessionDevice = z.strictObject({ browser: z.enum(sessionBrowsers), system: z.enum(sessionSystems) });
export type SessionDevice = z.infer<typeof sessionDevice>;

/** A place where the account is signed in. The id only names the row: it opens nothing. */
export const accountSession = sessionDevice.extend({
  id: z.string().uuid(),
  signedInAt: z.string().datetime(),
  lastActiveAt: z.string().datetime(),
  current: z.boolean(),
});
export type AccountSession = z.infer<typeof accountSession>;
export const accountSessionList = z.strictObject({ sessions: z.array(accountSession).max(100) });
/** `confirmed` is false when the devices are out here but the login service did not confirm the end of their sign-in. */
export const endedSessions = z.strictObject({ ended: z.number().int().min(0), confirmed: z.boolean() });
