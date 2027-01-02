import { createApiServer } from './app.ts';
import { loadServerConfig } from './config.ts';
import { createErrorLog, describeFault, errorLogFile } from './error-log.ts';
import { createLyceumConnection } from './grading/lyceum-connection.ts';
import { sessionFile } from './session-file.ts';
import { SupabaseGateway } from './supabase-gateway.ts';

const config = loadServerConfig();
const gateway = new SupabaseGateway(config);
// Off by default. The portal password is used once and never stored; see docs/grades/LYCEUM_IMPORT.md.
const lyceum = process.env.LERNPILOT_LYCEUM === '1' ? createLyceumConnection() : undefined;
const errorLog = createErrorLog(errorLogFile(config.port));
const server = createApiServer({
  gateway, analytics: gateway.analytics, grading: gateway.grading, exams: gateway.exams, portal: gateway.portal, guardian: gateway.guardian, lyceum, frontendOrigin: config.frontendOrigin, port: config.port,
  sessions: sessionFile(config.sessionFile, text => process.stderr.write(`${text}\n`)),
  logger: entry => process.stdout.write(`${JSON.stringify(entry)}\n`),
  onFault: errorLog.add,
});
server.listen(config.port, '127.0.0.1', () => {
  errorLog.prune();
  process.stdout.write(`Lokale LernPilot-Test-API: http://127.0.0.1:${config.port}\n`);
});

// Only noted: Node prints the error and ends the program as before.
process.on('uncaughtExceptionMonitor', error => errorLog.add(describeFault('process', 'server', error)));

function close() {
  lyceum?.close();
  server.close(() => process.exit(0));
  setTimeout(() => { server.closeAllConnections(); process.exit(0); }, 5_000).unref();
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
