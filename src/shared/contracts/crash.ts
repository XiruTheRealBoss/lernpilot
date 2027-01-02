import { z } from 'zod';

/** Pages whose crashes are reported. The demo sends nothing. */
export const crashAreas = ['/account', '/account/grades', '/account/progress', '/account/exams', '/account/import', '/account/data',
  '/login', '/register', '/forgot-password', '/reset-password', '/confirm-email', '/guardian'] as const;

/** Only what finds the fault in the code. An error's message may quote what somebody typed, so there is no field for it. */
export const crashReport = z.strictObject({
  kind: z.enum(['render', 'script', 'promise']),
  area: z.enum(crashAreas),
  name: z.string().regex(/^[A-Za-z]{1,40}$/),
  /** File of the app, line and column */
  places: z.array(z.string().regex(/^[\w.-]{1,80}\.(?:js|ts|tsx):\d{1,7}:\d{1,7}$/)).max(5),
});
export type CrashReport = z.infer<typeof crashReport>;
