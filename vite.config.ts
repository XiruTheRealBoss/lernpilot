import { defineConfig, type Plugin, type Connect } from 'vite';
import react from '@vitejs/plugin-react';
import { sendDisabled } from './api/_lyceum.js';

/** The page as it is published. Only the development server loosens it, for its own inline script and reload socket. */
const policy = "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; frame-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; worker-src 'none'";
const developmentPolicy = policy.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'").replace("connect-src 'self'", "connect-src 'self' ws://127.0.0.1:*");
const securityHeaders = (csp: string) => ({
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': `${csp}; frame-ancestors 'none'`,
});

function disabledIntegrations(): Plugin {
  const install = (middlewares: Connect.Server) => {
    middlewares.use((req, _res, next) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      // Vite otherwise serves the legacy shutdown page notas.html for this SPA route.
      if ((req.method === 'GET' || req.method === 'HEAD') && /^\/notas\/?$/.test(url.pathname)) {
        req.url = '/index.html' + url.search;
      }
      next();
    });
    middlewares.use('/api', (req, res, next) => {
      const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
      if (pathname === '/v1' || pathname.startsWith('/v1/')) {
        if (process.env.LERNPILOT_LOCAL_API === '1') return next();
        res.statusCode = 503;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ error: { code: 'LOCAL_INFRASTRUCTURE_DISABLED', message: 'Ambiente local não iniciado.', requestId: 'local-disabled' } }));
        return;
      }
      sendDisabled(res);
    });
  };
  return {
    name: 'disabled-integrations',
    transformIndexHtml: { order: 'pre', handler: (html, { server }) => server ? html.replace(policy, developmentPolicy) : html },
    configureServer(server) { install(server.middlewares); },
    configurePreviewServer(server) { install(server.middlewares); },
  };
}
const localApiProxy = process.env.LERNPILOT_LOCAL_API === '1'
  ? { '/api/v1': { target: 'http://127.0.0.1:8787', changeOrigin: false } } : undefined;

export default defineConfig({
  plugins: [react(), disabledIntegrations()],
  server: { host: '127.0.0.1', strictPort: true, headers: securityHeaders(developmentPolicy), proxy: localApiProxy },
  preview: { host: '127.0.0.1', strictPort: true, headers: securityHeaders(policy), proxy: localApiProxy },
});
