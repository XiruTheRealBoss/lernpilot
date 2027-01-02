import { createFeedbackStore, feedbackFolder } from './feedback-store.ts';
import { createApiServer } from './app.ts';
import { loadServerConfig } from './config.ts';
import { createLyceumConnection } from './grading/lyceum-connection.ts';
import { SupabaseGateway } from './supabase-gateway.ts';

const config = loadServerConfig();
const feedback = createFeedbackStore(feedbackFolder(config.port)).add;
const gateway = new SupabaseGateway(config);
// Off by default. The portal password is used once and never stored; see docs/grades/LYCEUM_IMPORT.md.
const lyceum = process.env.LERNPILOT_LYCEUM === '1' ? createLyceumConnection() : undefined;
const server = createApiServer({
  gateway, analytics: gateway.analytics, grading: gateway.grading, exams: gateway.exams, portal: gateway.portal, lyceum, feedback, frontendOrigin: config.frontendOrigin, port: config.port,
  logger: entry => process.stdout.write(`${JSON.stringify(entry)}\n`),
});
server.listen(config.port, '127.0.0.1', () => {
  process.stdout.write(`Lokale LernPilot-Test-API: http://127.0.0.1:${config.port}\n`);
});

function close() {
  lyceum?.close();
  server.close(() => process.exit(0));
  setTimeout(() => { server.closeAllConnections(); process.exit(0); }, 5_000).unref();
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
