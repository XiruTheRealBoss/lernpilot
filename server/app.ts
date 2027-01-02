import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { ZodError } from 'zod';
import { accountDeleteSchema, accountExportSchema, accountPasswordSchema, accountConsent, confirmEmailSchema, createTaskSchema, credentialsSchema, forgotPasswordSchema, registerSchema, resetPasswordSchema, strongPassword, taskListQuerySchema, updateTaskSchema, uuidSchema } from '../src/shared/contracts/core.ts';
import { ApiError, unauthenticated, unavailable } from './errors.ts';
import { describeFault, type Fault } from './error-log.ts';
import { requireLocalUrl } from './config.ts';
import { RateLimiter } from './rate-limit.ts';
import { deviceOf } from './device.ts';
import { csrfMatches, SessionStore, sessionCookie, type LocalSession } from './sessions.ts';
import type { SessionVault } from './session-file.ts';
import type { InfrastructureGateway, ProviderSession } from './types.ts';
import type { AnalyticsGateway } from './analytics/evidence.ts';
import { createEvidenceSchema, evidenceListQuerySchema } from '../src/shared/contracts/analytics.ts';
import { editGrade, gradeScope, gradingRead, newGrade, periodEdit, periodInput,
  saveGradeTarget, saveGradingProfile, subjectEdit, subjectInput } from '../src/shared/contracts/grading.ts';
import type { GradingGateway } from './grading/gateway.ts';
import type { ExamsGateway } from './exams/gateway.ts';
import { feedbackInput, MAX_FEEDBACK_BODY, type FeedbackInput } from '../src/shared/contracts/feedback.ts';
import { answerGuardianLink, viewGuardianLink } from '../src/shared/contracts/guardian.ts';
import type { GuardianGateway } from './guardian-gateway.ts';
import { dropReminder, saveReminder } from '../src/shared/contracts/reminders.ts';
import type { PushKey, ReminderGateway } from './reminders.ts';
import type { PortalGateway } from './grading/portal-gateway.ts';
import type { LyceumConnection } from './grading/lyceum-connection.ts';
import { confirmPortalImport, startPortalConnection } from '../src/shared/contracts/portal-import.ts';
import { saveStudyPlan, tickStudySession, unpackPlan } from '../src/shared/contracts/study-plan.ts';
import { crashReport } from '../src/shared/contracts/crash.ts';
import { createExamSchema, examListQuerySchema, updateExamSchema } from '../src/shared/contracts/exams.ts';

const crashesPath = '/api/v1/crashes';
const MAX_BODY = 20 * 1024;
const writes = new Set(['POST', 'PATCH', 'DELETE', 'PUT']);
const evidencePath = '/api/v1/analytics/evidence';
const gradingPath = '/api/v1/grades';
const examsPath = '/api/v1/exams';
const portalPath = '/api/v1/portal-import';
const connectionPath = `${portalPath}/connection`;
const accountPath = '/api/v1/account';
const feedbackPath = '/api/v1/feedback';
const ownGuardianPath = `${accountPath}/guardian`;
const remindersPath = `${accountPath}/reminders`;
const guardianPath = '/api/v1/guardian';
const sessionsPath = `${accountPath}/sessions`;

export interface ApiOptions {
  gateway: InfrastructureGateway;
  analytics?: AnalyticsGateway;
  grading?: GradingGateway;
  exams?: ExamsGateway;
  portal?: PortalGateway;
  guardian?: GuardianGateway;
  /** Left out unless the server has a key for the push services. */
  reminders?: { gateway: ReminderGateway; key: PushKey };
  /** Local portal connection. Left out unless it was switched on for this computer. */
  lyceum?: LyceumConnection;
  /** Where messages to the team go. */
  feedback?: (message: FeedbackInput) => void;
  frontendOrigin: string;
  port?: number;
  now?: () => number;
  /** Where sign-ins outlive a restart. Without it they live in memory only. */
  sessions?: SessionVault;
  logger?: (entry: { requestId: string; route: string; status: number; durationMs: number }) => void;
  /** Faults that somebody has to look at. They hold no data of a person. */
  onFault?: (fault: Fault) => void;
}

async function readJson(req: IncomingMessage, maximum = MAX_BODY): Promise<unknown> {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? '')) {
    throw new ApiError(415, 'JSON_REQUIRED', 'O pedido precisa estar em JSON.');
  }
  if (Number(req.headers['content-length'] ?? 0) > maximum) {
    throw new ApiError(413, 'BODY_TOO_LARGE', 'O pedido é grande demais.');
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let length = 0;
    let rejected = false;
    req.on('data', (chunk: Buffer) => {
      if (rejected) return;
      length += chunk.length;
      if (length > maximum) {
        rejected = true;
        chunks.length = 0;
        req.pause();
        reject(new ApiError(413, 'BODY_TOO_LARGE', 'O pedido é grande demais.'));
      } else chunks.push(chunk);
    });
    req.on('end', () => {
      if (rejected) return;
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new ApiError(400, 'INVALID_JSON', 'O pedido não é um JSON válido.')); }
    });
    req.on('error', () => reject(new ApiError(400, 'INVALID_REQUEST', 'O pedido foi interrompido.')));
    req.on('aborted', () => reject(new ApiError(400, 'INVALID_REQUEST', 'O pedido foi interrompido.')));
  });
}

function send(res: ServerResponse, status: number, data: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

/** Only for a new password: who already has an account must still get in. */
function requireStrong(password: string, email: string): void {
  if (!strongPassword(password, email)) throw new ApiError(400, 'PASSWORD_REFUSED', 'Escolha outra senha. Esta é fraca ou igual à atual.');
}

function routePattern(path: string): string {
  if (path === feedbackPath) return path;
  if ([remindersPath, ownGuardianPath, `${guardianPath}/view`, `${guardianPath}/answer`].includes(path)) return path;
  if (/^\/api\/v1\/tasks\/[a-f0-9-]+$/i.test(path)) return '/api/v1/tasks/:id';
  if (path.startsWith(`${evidencePath}/`)) return `${evidencePath}/:id`;
  if (path.startsWith(`${examsPath}/`)) return `${examsPath}/:id${/\/plan(\/|$)/.test(path) ? '/plan' : ''}`;
  if (path === `${gradingPath}/profiles` || path === `${gradingPath}/target`) return path;
  if (path.startsWith(`${gradingPath}/`)) return `${gradingPath}/:id`;
  if (path.startsWith(`${sessionsPath}/`)) return `${sessionsPath}/:id`;
  return ['/api/v1/auth/csrf', '/api/v1/auth/login', '/api/v1/auth/register', '/api/v1/auth/logout',
    '/api/v1/auth/confirm-email', '/api/v1/auth/forgot-password', '/api/v1/auth/reset-password', '/api/v1/auth/me', '/api/v1/tasks', evidencePath, gradingPath, examsPath, portalPath, connectionPath, accountPath, `${accountPath}/export`, `${accountPath}/password`, `${accountPath}/terms`, sessionsPath, crashesPath, '/api/login', '/api/boletim'].includes(path) ? path : 'unknown';
}

export function createApiServer(options: ApiOptions) {
  const frontend = requireLocalUrl(options.frontendOrigin, 'Frontend-Origin');
  const now = options.now ?? Date.now;
  const store = new SessionStore(now, undefined, options.sessions);
  const limiter = new RateLimiter(now);
  // Apart, because its counters live for an hour: full of invented addresses, it stops sign-ins only.
  const hourly = new RateLimiter(now);
  // Known only to this process, so that the counters never hold an address.
  const secret = randomBytes(32);
  // Guesses for one address: few from one place, more in total. A stranger's wrong guesses alone must not lock the owner out.
  const limitSignIn = (email: string, remote: string) => {
    const account = createHmac('sha256', secret).update(email.trim().toLowerCase()).digest('hex');
    limiter.take(`account:${account}:${remote}`, 5);
    hourly.take(`${account}:${remote}`, 20, 3_600_000);
    limiter.take(`account:${account}`, 30);
  };

  // Only real activity extends the 30-minute idle window. Passive session checks (GET /api/v1/auth/me),
  // including any token refresh they trigger, must not keep an unattended session alive.
  async function requireProvider(session: LocalSession | undefined, activity: boolean): Promise<ProviderSession> {
    if (!session?.provider) throw unauthenticated();
    return store.exclusive(session, async () => {
      const previous = session.provider;
      if (!previous) throw unauthenticated();
      try {
        let provider = previous;
        if (previous.expiresAt - now() < 60_000) {
          provider = await options.gateway.refresh(previous.refreshToken);
          if (provider.user.id !== previous.user.id) throw unauthenticated();
          // The old token is spent. Kept before the check below, which may get no answer.
          store.keep(session, provider);
        }
        const user = await options.gateway.verify(provider.accessToken);
        // The account may have been deleted, or its password changed, while the provider was answering.
        if (user.id !== previous.user.id || !store.isActive(session)) throw unauthenticated();
        // Saved when the account itself changed; otherwise with the next use.
        const changed = session.provider?.user.mustAccept !== user.mustAccept || session.provider?.user.paused !== user.paused || session.provider?.user.email !== user.email;
        session.provider = { ...provider, user };
        if (changed) store.save();
        if (activity) store.touch(session);
        return session.provider;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) store.remove(session);
        throw error;
      }
    });
  }

  // Not reopened since a restart: its only tokens were sealed in the saved entry and went with it. Nobody can use them.
  const endAtProvider = async (ended: LocalSession) => { if (ended.provider) await options.gateway.logout(ended.provider); };

  const server = createServer((req, res) => {
    const requestId = randomUUID();
    const started = now();
    let path = '';
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.on('finish', () => {
      options.logger?.({ requestId, route: routePattern(path), status: res.statusCode, durationMs: Math.max(0, now() - started) });
      if (!req.complete) req.destroy();
    });

    void (async () => {
      if (!req.url || req.url.length > 2048 || !req.url.startsWith('/') || req.url.startsWith('//')) {
        throw new ApiError(400, 'INVALID_REQUEST', 'O pedido não é válido.');
      }
      const url = new URL(req.url, frontend.origin);
      path = url.pathname;
      const method = req.method ?? 'GET';
      const actualPort = server.address();
      const apiHost = typeof actualPort === 'object' && actualPort ? `127.0.0.1:${actualPort.port}` : `127.0.0.1:${options.port ?? 8787}`;
      if (req.headers.host !== frontend.host && req.headers.host !== apiHost) {
        throw new ApiError(403, 'HOST_DENIED', 'Este endereço local não está liberado.');
      }
      if (req.headers['sec-fetch-site'] === 'cross-site'
        || (req.headers.origin !== undefined && req.headers.origin !== frontend.origin)) {
        throw new ApiError(403, 'ORIGIN_DENIED', 'Este pedido não está liberado.');
      }
      if (writes.has(method) && req.headers.origin !== frontend.origin) {
        throw new ApiError(403, 'ORIGIN_DENIED', 'Falta a origem do pedido.');
      }
      const remote = req.socket.remoteAddress ?? 'unknown';
      // Leaving must always work, also after too many requests.
      if (path !== '/api/v1/auth/logout') limiter.take(`${remote}:all`, 300);
      if (path === '/api/login' || path === '/api/boletim') {
        send(res, 410, { error: { code: 'INTEGRATION_DISABLED', message: 'As conexões com a escola estão desativadas.', requestId } });
        return;
      }
      if (!path.startsWith('/api/v1/')) throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
      if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) {
        throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Este método não é permitido.');
      }
      // Without a session or CSRF code, which a broken page may not have. All it can do is add a line to the fault log.
      if (path === crashesPath && method === 'POST' && !url.search) {
        limiter.take(`${remote}:crash`, 10);
        options.onFault?.(crashReport.parse(await readJson(req)));
        send(res, 202, { data: { received: true } });
        return;
      }
      let session = store.read(req.headers.cookie);
      let expectedUserId: string | undefined;
      const analyticsRequest = path === evidencePath || path.startsWith(`${evidencePath}/`);
      const gradingRequest = path === gradingPath || path.startsWith(`${gradingPath}/`);
      const examsRequest = path === examsPath || path.startsWith(`${examsPath}/`);
      const portalRequest = path === portalPath || path === connectionPath;
      const sessionsRequest = path === sessionsPath || path.startsWith(`${sessionsPath}/`);
      const accountRequest = sessionsRequest || path === ownGuardianPath || path === remindersPath || [accountPath, `${accountPath}/export`, `${accountPath}/password`, `${accountPath}/terms`].includes(path);
      if (analyticsRequest || gradingRequest || examsRequest || portalRequest || accountRequest || path === feedbackPath || path === '/api/v1/auth/logout' || path === '/api/v1/tasks' || path.startsWith('/api/v1/tasks/')) {
        const header = req.headers['x-lernpilot-user-id'];
        if (header !== undefined) {
          let occurrences = 0;
          for (let index = 0; index < req.rawHeaders.length; index += 2) {
            if (req.rawHeaders[index].toLowerCase() === 'x-lernpilot-user-id') occurrences++;
          }
          const parsed = uuidSchema.safeParse(header);
          if (occurrences !== 1 || !parsed.success) {
            throw new ApiError(400, 'INVALID_INPUT', 'A identificação da conta de teste não é válida.');
          }
          expectedUserId = parsed.data;
        }
      }
      const assertExpectedUser = (provider: ProviderSession) => {
        if (expectedUserId !== undefined && expectedUserId !== provider.user.id) {
          throw new ApiError(409, 'SESSION_CHANGED', 'A conta de teste foi trocada em outra aba. Recarregue a página.');
        }
      };
      if (path === '/api/v1/auth/csrf' && method === 'GET') {
        if (url.search) throw new ApiError(400, 'INVALID_QUERY', 'Os dados do pedido não são válidos.');
        if (!session) {
          const created = store.create();
          session = created.session;
          res.setHeader('Set-Cookie', sessionCookie(created.cookieValue));
        }
        send(res, 200, { data: { csrfToken: session.csrfToken } });
        return;
      }
      if (writes.has(method)) {
        if (path !== '/api/v1/auth/logout') limiter.take(`${remote}:write`, 120);
        if (!session || !csrfMatches(session.csrfToken, req.headers['x-csrf-token'])) {
          throw new ApiError(403, 'CSRF_DENIED', 'Sua sessão expirou. Recarregue a página.');
        }
      }
      // Optional identity binding on reads: an old tab must not display a different
      // account's tasks after another tab replaces the shared HttpOnly cookie.
      if ((analyticsRequest || gradingRequest || examsRequest || portalRequest || sessionsRequest || path === '/api/v1/tasks') && method === 'GET' && session && req.headers['x-csrf-token'] !== undefined
        && !csrfMatches(session.csrfToken, req.headers['x-csrf-token'])) {
        throw new ApiError(409, 'SESSION_CHANGED', 'A conta de teste foi trocada em outra aba. Recarregue a página.');
      }
      if (path === '/api/v1/auth/register' && method === 'POST') {
        limiter.take(`${remote}:auth`, 10);
        if (url.search) throw new ApiError(400, 'INVALID_QUERY', 'Os dados do pedido não são válidos.');
        const { email, consent } = registerSchema.parse(await readJson(req));
        limitSignIn(email, remote);
        await options.gateway.register(email, consent);
        send(res, 202, { data: { accepted: true } });
        return;
      }
      if (path === '/api/v1/auth/forgot-password' && method === 'POST') {
        limiter.take(`${remote}:auth`, 10);
        if (url.search) throw new ApiError(400, 'INVALID_QUERY', 'Os dados do pedido não são válidos.');
        await options.gateway.requestPasswordReset(forgotPasswordSchema.parse(await readJson(req)).email);
        send(res, 202, { data: { accepted: true } });
        return;
      }
      if ((path === '/api/v1/auth/reset-password' || path === '/api/v1/auth/confirm-email') && method === 'POST') {
        limiter.take(`${remote}:auth`, 10);
        if (url.search) throw new ApiError(400, 'INVALID_QUERY', 'Os dados do pedido não são válidos.');
        const confirming = path.endsWith('/confirm-email');
        const input = (confirming ? confirmEmailSchema : resetPasswordSchema).parse(await readJson(req));
        // Before the link is used. Whose link it is shows only afterwards, so the rule about the own e-mail is not checked here.
        requireStrong(input.password, '');
        // Never signs anyone in: the person enters the new password on the sign-in page.
        const { userId, sessionsEnded } = await (confirming ? options.gateway.confirmEmail(input) : options.gateway.resetPassword(input));
        store.removeAccount(userId);
        options.lyceum?.prune();
        if (!sessionsEnded) {
          throw new ApiError(503, 'REVOCATION_UNCONFIRMED', 'A senha foi salva, mas o servidor ainda não confirmou o fim das outras sessões.');
        }
        send(res, 200, { data: { passwordChanged: true } });
        return;
      }
      // Whoever holds the link answers, without an account and without touching the one that may be open in this browser.
      if (options.guardian && (path === `${guardianPath}/view` || path === `${guardianPath}/answer`) && method === 'POST') {
        limiter.take(`${remote}:guardian`, 20);
        if (url.search) throw new ApiError(400, 'INVALID_QUERY', 'Os dados do pedido não são válidos.');
        const body = await readJson(req);
        if (path.endsWith('/view')) send(res, 200, { data: await options.guardian.view(viewGuardianLink.parse(body).token) });
        else {
          const { token, allowed, terms } = answerGuardianLink.parse(body);
          send(res, 200, { data: await options.guardian.answer(token, allowed, terms) });
        }
        return;
      }
      if (path === '/api/v1/auth/login' && method === 'POST') {
        limiter.take(`${remote}:auth`, 10);
        if (url.search) throw new ApiError(400, 'INVALID_QUERY', 'Os dados do pedido não são válidos.');
        const credentials = credentialsSchema.parse(await readJson(req));
        limitSignIn(credentials.email, remote);
        const previous = session!;
        await store.exclusive(previous, async () => {
          if (previous.provider) throw new ApiError(409, 'ALREADY_SIGNED_IN', 'Saia da conta atual primeiro.');
          const provider = await options.gateway.login(credentials);
          const user = await options.gateway.verify(provider.accessToken);
          if (user.id !== provider.user.id) throw unauthenticated();
          // Remove the old pre-login session before minting the authenticated one.
          store.remove(previous);
          const created = store.create(deviceOf(req.headers['user-agent']));
          store.keep(created.session, { ...provider, user });
          for (const old of store.dropOldest(user.id)) {
            // Its last request may still be renewing the token.
            void old.pending.then(() => endAtProvider(old)).catch(() => undefined);
          }
          options.lyceum?.prune();
          res.setHeader('Set-Cookie', sessionCookie(created.cookieValue));
          send(res, 200, { data: { user, csrfToken: created.session.csrfToken } });
        });
        return;
      }
      if (path === '/api/v1/auth/logout' && method === 'POST') {
        const previous = session!;
        await store.exclusive(previous, async () => {
          // The store identity was verified on login/refresh. Check that trusted
          // identity without a network call so an Auth outage cannot block local logout.
          if (expectedUserId !== undefined) {
            if (!previous.provider) throw unauthenticated();
            assertExpectedUser(previous.provider);
          }
          store.remove(previous);
          options.lyceum?.prune();
          if (previous.provider) await options.gateway.logout(previous.provider);
          send(res, 200, { data: { loggedOut: true } });
        });
        return;
      }
      const passiveCheck = (path === '/api/v1/auth/me' || path === connectionPath) && method === 'GET';
      const provider = await requireProvider(session, !passiveCheck);
      assertExpectedUser(provider);
      if (path === `${accountPath}/terms` && method === 'POST' && !url.search) {
        await options.gateway.acceptTerms(provider, accountConsent.parse(await readJson(req)));
        const { user } = await requireProvider(session, true);
        send(res, 200, { data: { user, csrfToken: session!.csrfToken } });
        return;
      }
      // Until then the student can only see who is signed in, take the data away, or throw it away.
      if (provider.user.mustAccept && path !== '/api/v1/auth/me' && !accountRequest && !(portalRequest && method === 'DELETE')) {
        throw new ApiError(403, 'TERMS_REQUIRED', 'Falta autorizar esta conta.');
      }
      // The same while a guardian does not allow the account. The database refuses it as well.
      if (provider.user.paused && path !== '/api/v1/auth/me' && !accountRequest && !(portalRequest && method === 'DELETE')) {
        options.lyceum?.cancel(provider.user.id);
        throw new ApiError(403, 'GUARDIAN_REFUSED', 'O seu responsável não autoriza esta conta.');
      }
      if (path === remindersPath && !url.search) {
        if (method === 'GET') { send(res, 200, { data: { publicKey: options.reminders?.key.publicKey ?? null } }); return; }
        if (options.reminders && method === 'DELETE') {
          await options.reminders.gateway.drop(provider, dropReminder.parse(await readJson(req)).endpoint);
          send(res, 200, { data: { deleted: true } });
          return;
        }
        if (options.reminders && method === 'POST') {
          if (provider.user.mustAccept) throw new ApiError(403, 'TERMS_REQUIRED', 'Falta autorizar esta conta.');
          if (provider.user.paused) throw new ApiError(403, 'GUARDIAN_REFUSED', 'O seu responsável não autoriza esta conta.');
          const { endpoint, timezone } = saveReminder.parse(await readJson(req));
          await options.reminders.gateway.save(provider, endpoint, timezone, options.reminders.key.readerHash);
          send(res, 201, { data: { saved: true } });
          return;
        }
      }
      if (path === ownGuardianPath && options.guardian && !url.search) {
        if (method === 'GET') { send(res, 200, { data: await options.guardian.own(provider) }); return; }
        if (method === 'POST') {
          limiter.take(`guardian:${provider.user.id}`, 10);
          send(res, 201, { data: await options.guardian.createLink(provider) });
          return;
        }
      }
      if (path === feedbackPath && method === 'POST' && options.feedback && !url.search) {
        limiter.take(`feedback:${provider.user.id}`, 5, 3_600_000);
        limiter.take('feedback', 50, 3_600_000);
        // Who sent it goes no further than these counters.
        options.feedback(feedbackInput.parse(await readJson(req, MAX_FEEDBACK_BODY)));
        send(res, 201, { data: { received: true } });
        return;
      }
      if (path === sessionsPath && method === 'GET' && !url.search) {
        send(res, 200, { data: { sessions: store.listAccount(provider.user.id, session!) } });
        return;
      }
      // No password: signing other devices out protects the account, and whoever sits here can already sign this one out.
      if (sessionsRequest && method === 'DELETE' && !url.search) {
        const id = path === sessionsPath ? undefined : uuidSchema.parse(path.slice(sessionsPath.length + 1)).toLowerCase();
        if (id === session!.id) throw new ApiError(409, 'CURRENT_SESSION', 'Para sair deste aparelho, use “Sair”.');
        const ended = store.endOthers(provider.user.id, session!, id);
        options.lyceum?.prune();
        // Its last request may still be renewing the token.
        const answers = await Promise.allSettled(ended.map(old => old.pending.then(() => endAtProvider(old))));
        send(res, 200, { data: { ended: ended.length, confirmed: answers.every(answer => answer.status === 'fulfilled') } });
        return;
      }
      const removal = path === accountPath && method === 'DELETE';
      const change = path === `${accountPath}/password` && method === 'POST';
      const forget = path === portalPath && method === 'DELETE' && !!options.portal;
      if (!url.search && (removal || change || forget || (path === `${accountPath}/export` && method === 'POST'))) {
        const body = await readJson(req);
        const { password } = (removal || forget ? accountDeleteSchema : change ? accountPasswordSchema : accountExportSchema).parse(body);
        const next = change ? accountPasswordSchema.parse(body).newPassword : '';
        if (change) requireStrong(next, provider.user.email);
        // Counted apart from the sign-in: only who already holds a session gets here.
        // Few for each session, more in total: one left open elsewhere must not keep the owner from changing the password.
        limiter.take(`password:${provider.user.id}:${session!.key}`, 5);
        limiter.take(`password:${provider.user.id}`, 30);
        // An open session on a shared computer is not enough: the password is asked again.
        const fresh = await options.gateway.login({ email: provider.user.email, password }).catch((error: unknown) => {
          throw error instanceof ApiError && error.status === 401 ? new ApiError(403, 'PASSWORD_WRONG', 'A senha não está certa.') : error;
        });
        const sameAccount = () => { if (fresh.user.id !== provider.user.id || !store.isActive(session!)) throw unauthenticated(); };
        // Every session of the account ends on this computer, with its portal connection, before the provider is asked for the same.
        const endAccount = () => { store.removeAccount(provider.user.id); options.lyceum?.prune(); };
        let open = true;
        try {
          sameAccount();
          if (removal) {
            await options.gateway.deleteAccount(fresh);
            open = false;
            endAccount();
            send(res, 200, { data: { deleted: true } });
          } else if (forget) {
            const owner = provider.user.id;
            options.lyceum?.cancel(owner);
            await store.inOrder(owner, () => store.exclusive(session!, async () => {
              options.lyceum?.cancel(owner);
              await options.portal!.erase(provider);
            }));
            send(res, 200, { data: { deleted: true } });
          } else if (change) {
            await options.gateway.changePassword(fresh, next);
            endAccount();
            await options.gateway.logout(fresh, 'global');
            open = false;
            send(res, 200, { data: { changed: true } });
          } else {
            const data = await options.gateway.exportAccount(fresh);
            // Signed out meanwhile: the answer would reach whoever sits there now.
            sameAccount();
            send(res, 200, { data: { export: { account: { email: provider.user.email }, ...data } } });
          }
        } finally { if (open) await options.gateway.logout(fresh).catch(() => undefined); }
        return;
      }
      if (gradingRequest && options.grading) {
        const grading = options.grading;
        if (!url.search && path === `${gradingPath}/catalog` && method === 'GET') {
          send(res, 200, { data: await grading.catalog(provider) });
          return;
        }
        const catalogRoute = path.match(/^\/api\/v1\/grades\/(subjects|periods)(?:\/([^/]+))?$/);
        if (!url.search && catalogRoute &&
          ((method === 'POST' && !catalogRoute[2]) || (method === 'PATCH' && catalogRoute[2]))) {
          const id = catalogRoute[2] ? uuidSchema.parse(catalogRoute[2]) : undefined;
          const body = await readJson(req);
          const data = catalogRoute[1] === 'subjects'
            ? await grading.saveSubject(provider, (id ? subjectEdit : subjectInput).parse(body), id)
            : await grading.savePeriod(provider, (id ? periodEdit : periodInput).parse(body), id);
          if (!data) throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
          send(res, id ? 200 : 201, { data });
          return;
        }
        if (path === gradingPath && method === 'GET') {
          const keys = [...url.searchParams.keys()];
          if (new Set(keys).size !== keys.length) throw new ApiError(400, 'INVALID_QUERY', 'O pedido repete um dado.');
          const data = await grading.read(provider, gradingRead.parse(Object.fromEntries(url.searchParams)));
          if (!data) throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
          send(res, 200, { data });
          return;
        }
        if (path === `${gradingPath}/target`) {
          if (method === 'GET') {
            const keys = [...url.searchParams.keys()];
            if (new Set(keys).size !== keys.length) throw new ApiError(400, 'INVALID_QUERY', 'O pedido repete um dado.');
            send(res, 200, { data: await grading.target(provider, gradeScope.parse(Object.fromEntries(url.searchParams))) });
            return;
          }
          if (method === 'POST' && !url.search) {
            send(res, 200, { data: await grading.saveTarget(provider, saveGradeTarget.parse(await readJson(req))) });
            return;
          }
          throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
        }
        if (!url.search && method === 'POST' && path === `${gradingPath}/profiles`) {
          send(res, 201, { data: await grading.saveProfile(provider, saveGradingProfile.parse(await readJson(req))) });
          return;
        }
        if (!url.search && method === 'POST' && path === gradingPath) {
          send(res, 201, { data: await grading.saveGrade(provider, newGrade.parse(await readJson(req))) });
          return;
        }
        const gradeId = path.slice(gradingPath.length + 1);
        if (!url.search && gradeId && ['PATCH', 'DELETE'].includes(method)) {
          const id = uuidSchema.parse(gradeId);
          const data = method === 'PATCH'
            ? await grading.editGrade(provider, id, editGrade.parse(await readJson(req)))
            : await grading.deleteGrade(provider, id);
          if (!data) throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
          send(res, 200, { data: method === 'DELETE' ? { deleted: true } : data });
          return;
        }
        throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
      }
      if (examsRequest && options.exams) {
        const exams = options.exams;
        if (path === examsPath && method === 'GET') {
          const parameters = [...url.searchParams.keys()];
          if (new Set(parameters).size !== parameters.length) throw new ApiError(400, 'INVALID_QUERY', 'O pedido repete um dado.');
          const query = examListQuerySchema.parse(Object.fromEntries(url.searchParams));
          send(res, 200, { data: { exams: await exams.list(provider, query.limit, query.after) } });
          return;
        }
        if (path === examsPath && method === 'POST' && !url.search) {
          send(res, 201, { data: { exam: await exams.create(provider, createExamSchema.parse(await readJson(req))) } });
          return;
        }
        const planRoute = path.slice(examsPath.length + 1).match(/^([^/]+)\/plan(?:\/([^/]+))?$/);
        if (planRoute && !url.search) {
          const exam = uuidSchema.parse(planRoute[1]);
          if (planRoute[2] && method === 'PATCH') {
            if (!(await exams.tick(provider, exam, uuidSchema.parse(planRoute[2]), tickStudySession.parse(await readJson(req)).done))) throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
            send(res, 200, { data: { saved: true } });
            return;
          }
          if (!planRoute[2] && (method === 'GET' || method === 'POST')) {
            const sessions = method === 'GET' ? await exams.plan(provider, exam) : await exams.savePlan(provider, exam, unpackPlan(saveStudyPlan.parse(await readJson(req))));
            if (!sessions) throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
            send(res, 200, { data: { sessions } });
            return;
          }
        }
        const examId = path.slice(examsPath.length + 1);
        if (examId && !examId.includes('/') && !url.search && (method === 'PATCH' || method === 'DELETE')) {
          const id = uuidSchema.parse(examId);
          if (method === 'PATCH') {
            const exam = await exams.update(provider, id, updateExamSchema.parse(await readJson(req)));
            if (!exam) throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
            send(res, 200, { data: { exam } });
          } else {
            if (!(await exams.delete(provider, id))) throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
            send(res, 200, { data: { deleted: true } });
          }
          return;
        }
        throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
      }
      if (path === connectionPath && !url.search) {
        const owner = provider.user.id;
        if (method === 'GET') {
          send(res, 200, { data: options.lyceum?.status(owner) ?? { state: 'unavailable' } });
          return;
        }
        const { lyceum, portal } = options;
        if (method === 'POST' && lyceum && portal) {
          const input = startPortalConnection.parse(await readJson(req));
          // The portal session ends with this LernPilot session, however that ends.
          const own = session!;
          // The account may have left while the request was still arriving.
          if (!store.isActive(own)) throw unauthenticated();
          if ('dates' in input) { send(res, 202, { data: lyceum.refresh(owner, input.dates) }); return; }
          const { username, password, consent } = input;
          // One after the other: a "disconnect" still under way must not end the reading that starts now.
          const data = await store.inOrder(owner, () => store.exclusive(own, () => lyceum.signIn(owner, { username, password }, () => store.isActive(own), () => portal.begin(provider, consent))));
          send(res, 202, { data });
          return;
        }
        if (method === 'DELETE' && portal) {
          // The program stops at once; the number it delivers with ends in the database, so nothing arrives late.
          lyceum?.cancel(owner);
          // In line with the other devices of the account: what was asked first ends first, and a later sign-in stays.
          const data = await store.inOrder(owner, () => store.exclusive(session!, async () => {
            const state = lyceum?.cancel(owner) ?? { state: 'unavailable' };
            await portal.discard(provider);
            return state;
          }));
          send(res, 200, { data });
          return;
        }
        throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
      }
      if (path === portalPath && options.portal && !url.search) {
        if (method === 'GET') {
          send(res, 200, { data: { preview: await options.portal.preview(provider) } });
          return;
        }
        if (method === 'POST') {
          send(res, 200, { data: await options.portal.confirm(provider, confirmPortalImport.parse(await readJson(req))) });
          return;
        }
      }
      if (analyticsRequest && options.analytics) {
        if (path === evidencePath && method === 'GET') {
          const parameters = [...url.searchParams.keys()];
          if (new Set(parameters).size !== parameters.length) throw new ApiError(400, 'INVALID_QUERY', 'O pedido repete um dado.');
          const query = evidenceListQuerySchema.parse(Object.fromEntries(url.searchParams));
          send(res, 200, { data: { evidence: await options.analytics.list(provider, query.limit, query.after) } });
          return;
        }
        if (path === evidencePath && method === 'POST' && !url.search) {
          const input = createEvidenceSchema.parse(await readJson(req));
          const result = await options.analytics.create(provider, input);
          send(res, result.created ? 201 : 200, { data: { evidence: result.evidence } });
          return;
        }
        const id = path.slice(evidencePath.length + 1);
        if (id && method === 'DELETE' && !url.search) {
          if (!await options.analytics.delete(provider, uuidSchema.parse(id))) {
            throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
          }
          send(res, 200, { data: { deleted: true } });
          return;
        }
        throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
      }
      if (path === '/api/v1/auth/me' && method === 'GET' && !url.search) {
        send(res, 200, { data: { user: provider.user, csrfToken: session!.csrfToken } });
        return;
      }
      if (path === '/api/v1/tasks' && method === 'GET') {
        const parameters = [...url.searchParams.keys()];
        if (new Set(parameters).size !== parameters.length) throw new ApiError(400, 'INVALID_QUERY', 'O pedido repete um dado.');
        const query = taskListQuerySchema.parse(Object.fromEntries(url.searchParams));
        send(res, 200, { data: { tasks: await options.gateway.listTasks(provider, query.limit, query.after) } });
        return;
      }
      if (path === '/api/v1/tasks' && method === 'POST' && !url.search) {
        const input = createTaskSchema.parse(await readJson(req));
        send(res, 201, { data: { task: await options.gateway.createTask(provider, input) } });
        return;
      }
      const match = path.match(/^\/api\/v1\/tasks\/([^/]+)$/);
      if (match && !url.search && (method === 'PATCH' || method === 'DELETE')) {
        const id = uuidSchema.parse(match[1]);
        if (method === 'PATCH') {
          const input = updateTaskSchema.parse(await readJson(req));
          const task = await options.gateway.updateTask(provider, id, input);
          if (!task) throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
          send(res, 200, { data: { task } });
        } else {
          if (!(await options.gateway.deleteTask(provider, id))) throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
          send(res, 200, { data: { deleted: true } });
        }
        return;
      }
      throw new ApiError(404, 'NOT_FOUND', 'Não encontrado.');
    })().catch((error: unknown) => {
      const safe = error instanceof ApiError ? error : error instanceof ZodError
        ? new ApiError(400, 'INVALID_INPUT', 'Confira os dados preenchidos.') : unavailable();
      if (safe.status >= 500) options.onFault?.(describeFault('request', routePattern(path), error));
      if (safe.status === 429) res.setHeader('Retry-After', String((error as ApiError).retryAfter));
      if (!req.complete) res.setHeader('Connection', 'close');
      if (!res.headersSent) send(res, safe.status, { error: { code: safe.code, message: safe.message, requestId } });
      else res.end();
    });
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 50;
  // Written only once the port is ours: a second server by mistake must not touch the file of the first.
  let pruning: NodeJS.Timeout | undefined;
  server.on('listening', () => { store.prune(); pruning = setInterval(() => store.prune(), 60_000).unref(); });
  server.on('close', () => { clearInterval(pruning); store.save(); });
  return server;
}
