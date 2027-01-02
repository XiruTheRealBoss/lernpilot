import { createApiServer } from './app.ts';
import { loadServerConfig } from './config.ts';
import { createLyceumConnection } from './grading/lyceum-connection.ts';
import { readPushKey, sendDueReminders } from './reminders.ts';
import { SupabaseGateway } from './supabase-gateway.ts';

const config = loadServerConfig();
const gateway = new SupabaseGateway(config);
// Off by default. The portal password is used once and never stored; see docs/grades/LYCEUM_IMPORT.md.
const lyceum = process.env.LERNPILOT_LYCEUM === '1' ? createLyceumConnection() : undefined;
// Off by default: it sends an empty signal to the push services of Google, Mozilla, Apple or Microsoft. See docs/REMINDERS.md.
const pushKey = process.env.LERNPILOT_PUSH_KEY ? readPushKey(process.env.LERNPILOT_PUSH_KEY) : undefined;
const server = createApiServer({
  gateway, analytics: gateway.analytics, grading: gateway.grading, exams: gateway.exams, portal: gateway.portal, guardian: gateway.guardian, reminders: pushKey && { gateway: gateway.reminders, key: pushKey }, lyceum, frontendOrigin: config.frontendOrigin, port: config.port,
  logger: entry => process.stdout.write(`${JSON.stringify(entry)}\n`),
});
// The database does this by itself where it can (pg_cron). Here it also happens at the start and once a day.
const forgetExpired = () => void gateway.forgetExpired().catch(() => process.stderr.write('Abgelaufene Daten konnten nicht gelöscht werden. Nächster Versuch in 24 Stunden.\n'));
setInterval(forgetExpired, 86_400_000).unref();
if (pushKey) setInterval(() => void sendDueReminders(gateway.reminders, pushKey).then(({ sent, failed }) => {
  if (sent || failed) process.stdout.write(`Lembretes: ${sent} enviados, ${failed} falharam\n`);
}, () => process.stderr.write('Lembretes: o banco não respondeu\n')), 5 * 60_000).unref();
server.listen(config.port, '127.0.0.1', () => {
  forgetExpired();
  process.stdout.write(`Lokale LernPilot-Test-API: http://127.0.0.1:${config.port}\n`);
});

function close() {
  lyceum?.close();
  server.close(() => process.exit(0));
  setTimeout(() => { server.closeAllConnections(); process.exit(0); }, 5_000).unref();
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
