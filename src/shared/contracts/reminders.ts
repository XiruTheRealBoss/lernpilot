import { z } from 'zod';

/** The push services of the browsers. The server calls this address later, so no other host may be given. */
const PUSH_HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
export const pushEndpoint = z.string().min(20).max(1000).refine(value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && PUSH_HOSTS.test(url.hostname);
  } catch { return false; }
}, 'Unknown push service.');
export const saveReminder = z.strictObject({ endpoint: pushEndpoint, timezone: z.string().min(1).max(100) });
export const dropReminder = z.strictObject({ endpoint: pushEndpoint });
/** null: reminders are not switched on for this server. */
export const reminderKey = z.strictObject({ publicKey: z.string().regex(/^[A-Za-z0-9_-]{87}$/).nullable() });
