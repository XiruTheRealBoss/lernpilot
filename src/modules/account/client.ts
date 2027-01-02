import { z } from 'zod';
import { userSchema as user, taskSchema as task, sessionResponseSchema } from '../../shared/contracts/api';
import { gradeCatalog, gradeRecord, gradeTarget, gradingProfileRecord, gradingResult, periodRecord, subjectRecord,
  type EditGrade, type GradeScope, type NewGrade, type PeriodEdit, type PeriodInput, type SaveGradeTarget, type SaveGradingProfile,
  type SubjectEdit, type SubjectInput } from '../../shared/contracts/grading';
import { portalConnection, portalImportResult, portalPreview, type ConfirmPortalImport, type PortalSignIn } from '../../shared/contracts/portal-import';
import { examSchema as exam, type CreateExamInput, type UpdateExamInput } from '../../shared/contracts/exams';
import { ACCOUNT_TERMS, type AccountConsent } from '../../shared/contracts/core';
import { packPlan, studyPlan, type PlannedSession } from '../../shared/contracts/study-plan';
import { accountSessionList, endedSessions } from '../../shared/contracts/sessions';
import { reminderKey } from '../../shared/contracts/reminders';
import { t } from '../../i18n';
import { feedbackReceived, type FeedbackInput } from '../../shared/contracts/feedback';
import { guardianLink, guardianView, ownGuardian } from '../../shared/contracts/guardian';

const session = sessionResponseSchema.shape.data;
export type AccountUser = z.infer<typeof user>;
export type AccountTask = z.infer<typeof task>;
export type AccountExam = z.infer<typeof exam>;
export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) { super(message); }
}

export const failureText = (failure: unknown) => failure instanceof ApiError ? failure.message : t('Não deu certo agora. Tente de novo daqui a pouco.');

/** The server makes up to four requests to Auth here, each with a limit of 8 seconds. Giving up earlier would hide that the link is used. */
const slowPaths = ['/auth/reset-password', '/auth/confirm-email'];

let csrfToken: string | undefined;
async function request<T>(path: string, schema: z.ZodType<T>, method = 'GET', body?: unknown, expectedUserId?: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(slowPaths.includes(path) ? 35_000 : 12_000),
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(!csrfToken || path === '/auth/me' || path === '/auth/csrf' ? {} : { 'X-CSRF-Token': csrfToken }),
        ...(expectedUserId ? { 'X-Lernpilot-User-Id': expectedUserId } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'UNAVAILABLE', t('Servidor local indisponível. Verifique a infraestrutura de teste.'));
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = z.object({ error: z.object({ code: z.string() }) }).safeParse(payload);
    throw new ApiError(response.status, code.success ? code.data.error.code : 'REQUEST_FAILED',
      code.success && code.data.error.code === 'LOGIN_FAILED' ? t('E-mail ou senha errados.') :
      response.status === 401 || code.success && code.data.error.code === 'SESSION_CHANGED' ? t('Sessão alterada ou encerrada. Entre novamente.') :
        response.status === 429 ? t('Muitas tentativas. Aguarde antes de tentar novamente.') :
          code.success && code.data.error.code === 'LIMIT_REACHED' ? t('Você chegou ao limite desta lista. Apague algo antes de criar mais.') :
          code.success && code.data.error.code === 'PASSWORD_WRONG' ? t('A senha não está certa.') :
          code.success && code.data.error.code === 'PASSWORD_REFUSED' ? t('Escolha outra senha. Esta é fraca ou igual à atual.') :
          code.success && code.data.error.code === 'FEEDBACK_FULL' ? t('A caixa de mensagens está cheia. Tente outro dia.') :
          code.success && code.data.error.code === 'GUARDIAN_REFUSED' ? t('O seu responsável não autoriza esta conta. Recarregue a página.') :
          code.success && code.data.error.code === 'GUARDIAN_REQUIRED' ? t('Falta a confirmação do seu responsável. Crie o link em “Minha conta”.') :
          response.status === 400 ? t('Confira os campos informados.') : t('Não deu certo agora. Tente de novo daqui a pouco.'));
  }
  const parsed = z.object({ data: schema }).safeParse(payload);
  if (!parsed.success) throw new ApiError(502, 'INVALID_RESPONSE', t('Resposta inesperada do servidor local.'));
  return parsed.data.data;
}

/** As many lessons as the database keeps for one account (limit_rows). */
export const MAX_TASKS = 2000;
const TASK_PAGE = 100;

export const accountClient = {
  async csrf() { const result = await request('/auth/csrf', z.object({ csrfToken: z.string() })); csrfToken = result.csrfToken; },
  async me() { const result = await request('/auth/me', session); csrfToken = result.csrfToken; return result.user; },
  async signIn(email: string, password: string) {
    await this.csrf();
    const result = await request('/auth/login', session, 'POST', { email, password });
    csrfToken = result.csrfToken;
    return result.user;
  },
  /** Also sends a new link, as long as the address is not confirmed. */
  async register(email: string, consent: AccountConsent) {
    await this.csrf();
    await request('/auth/register', z.object({ accepted: z.literal(true) }), 'POST', { email, consent });
  },
  async confirmEmail(token: string, password: string) {
    await this.csrf();
    await request('/auth/confirm-email', z.object({ passwordChanged: z.literal(true) }), 'POST', { token, password });
  },
  async forgotPassword(email: string) {
    await this.csrf();
    await request('/auth/forgot-password', z.object({ accepted: z.literal(true) }), 'POST', { email });
  },
  async resetPassword(token: string, password: string) {
    await this.csrf();
    await request('/auth/reset-password', z.object({ passwordChanged: z.literal(true) }), 'POST', { token, password });
  },
  /** Who allows an account older than the question or the text. */
  async acceptTerms(consent: AccountConsent, expectedUserId: string) { return (await request('/account/terms', session, 'POST', consent, expectedUserId)).user; },
  async logout(expectedUserId: string) { await request('/auth/logout', z.object({ loggedOut: z.literal(true) }), 'POST', {}, expectedUserId); csrfToken = undefined; },
  async exportData(password: string, expectedUserId: string) { return (await request('/account/export', z.object({ export: z.record(z.string(), z.unknown()) }), 'POST', { password }, expectedUserId)).export; },
  async deleteAccount(password: string, expectedUserId: string) { await request('/account', z.object({ deleted: z.literal(true) }), 'DELETE', { password, confirm: true }, expectedUserId); csrfToken = undefined; },
  /** False when the password changed but the login service did not confirm the end of the sign-ins on other devices. */
  async changePassword(password: string, newPassword: string, expectedUserId: string) {
    try { await request('/account/password', z.object({ changed: z.literal(true) }), 'POST', { password, newPassword }, expectedUserId); } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'LOGOUT_REVOCATION_UNCONFIRMED') return false;
      throw failure;
    }
    return true;
  },
  guardian(expectedUserId: string) { return request('/account/guardian', ownGuardian, 'GET', undefined, expectedUserId); },
  createGuardianLink(expectedUserId: string) { return request('/account/guardian', guardianLink, 'POST', undefined, expectedUserId); },
  /** The next two are for a guardian, who has a link and no account. */
  async viewGuardianLink(token: string) { await this.csrf(); return request('/guardian/view', guardianView, 'POST', { token }); },
  async answerGuardianLink(token: string, allowed: boolean) { await this.csrf(); return request('/guardian/answer', guardianView, 'POST', { token, allowed, terms: ACCOUNT_TERMS }); },
  async sessions(expectedUserId: string) { return (await request('/account/sessions', accountSessionList, 'GET', undefined, expectedUserId)).sessions; },
  /** Signs out one other device, or all of them. */
  endSessions(expectedUserId: string, id?: string) { return request(`/account/sessions${id ? `/${id}` : ''}`, endedSessions, 'DELETE', undefined, expectedUserId); },
  async feedback(input: FeedbackInput, expectedUserId: string) { await request('/feedback', feedbackReceived, 'POST', input, expectedUserId); },
  /** null where the server cannot remind anybody. */
  async reminderKey(expectedUserId: string) { return (await request('/account/reminders', reminderKey, 'GET', undefined, expectedUserId)).publicKey; },
  async saveReminder(endpoint: string, timezone: string, expectedUserId: string) { await request('/account/reminders', z.object({ saved: z.literal(true) }), 'POST', { endpoint, timezone }, expectedUserId); },
  async dropReminder(endpoint: string, expectedUserId: string) { await request('/account/reminders', z.object({ deleted: z.literal(true) }), 'DELETE', { endpoint }, expectedUserId); },
  /** All of them: the server gives pages of 100 by id, and an id says nothing about what is new or due. */
  async tasks(expectedUserId: string): Promise<AccountTask[]> {
    const tasks: AccountTask[] = [];
    while (tasks.length < MAX_TASKS) {
      const after = tasks[tasks.length - 1]?.id;
      const query = after ? `?${new URLSearchParams({ after })}` : '';
      const batch = (await request(`/tasks${query}`, z.object({ tasks: z.array(task).max(TASK_PAGE) }), 'GET', undefined, expectedUserId)).tasks;
      tasks.push(...batch);
      if (batch.length < TASK_PAGE) break;
    }
    return tasks;
  },
  async create(title: string, dueAt: string | null, expectedUserId: string) { return (await request('/tasks', z.object({ task }), 'POST', { title, dueAt }, expectedUserId)).task; },
  async edit(id: string, title: string, dueAt: string | null, expectedUserId: string) { return (await request(`/tasks/${id}`, z.object({ task }), 'PATCH', { title, dueAt }, expectedUserId)).task; },
  async complete(id: string, completedAt: string | null, expectedUserId: string) { return (await request(`/tasks/${id}`, z.object({ task }), 'PATCH', { completedAt }, expectedUserId)).task; },
  async remove(id: string, expectedUserId: string) { await request(`/tasks/${id}`, z.object({ deleted: z.literal(true) }), 'DELETE', undefined, expectedUserId); },
};

export const gradingClient = {
  catalog: (owner: string) => request('/grades/catalog', gradeCatalog, 'GET', undefined, owner),
  scope: (owner: string, scope: GradeScope) => request('/grades?' + new URLSearchParams(scope), gradingResult, 'GET', undefined, owner),
  subject: (owner: string, input: SubjectInput | SubjectEdit, id?: string) =>
    request(id ? `/grades/subjects/${id}` : '/grades/subjects', subjectRecord, id ? 'PATCH' : 'POST', input, owner),
  period: (owner: string, input: PeriodInput | PeriodEdit, id?: string) =>
    request(id ? `/grades/periods/${id}` : '/grades/periods', periodRecord, id ? 'PATCH' : 'POST', input, owner),
  profile: (owner: string, input: SaveGradingProfile) => request('/grades/profiles', gradingProfileRecord, 'POST', input, owner),
  target: (owner: string, scope: GradeScope) => request('/grades/target?' + new URLSearchParams(scope), gradeTarget, 'GET', undefined, owner),
  saveTarget: (owner: string, input: SaveGradeTarget) => request('/grades/target', gradeTarget, 'POST', input, owner),
  create: (owner: string, input: NewGrade) => request('/grades', gradeRecord, 'POST', input, owner),
  edit: (owner: string, id: string, input: EditGrade) => request(`/grades/${id}`, gradeRecord, 'PATCH', input, owner),
  remove: (owner: string, id: string) => request(`/grades/${id}`, z.object({ deleted: z.literal(true) }), 'DELETE', undefined, owner),
};

export const portalClient = {
  preview: async (owner: string) => (await request('/portal-import', z.object({ preview: portalPreview.nullable() }), 'GET', undefined, owner)).preview,
  confirm: (owner: string, input: ConfirmPortalImport) => request('/portal-import', portalImportResult, 'POST', input, owner),
  connection: (owner: string) => request('/portal-import/connection', portalConnection, 'GET', undefined, owner),
  connect: (owner: string, input: PortalSignIn) => request('/portal-import/connection', portalConnection, 'POST', input, owner),
  refresh: (owner: string, dates: boolean) => request('/portal-import/connection', portalConnection, 'POST', { dates }, owner),
  /** Everything that came from the portal goes; the rest of the account stays. */
  erase: async (password: string, owner: string) => { await request('/portal-import', z.object({ deleted: z.literal(true) }), 'DELETE', { password, confirm: true }, owner); },
  disconnect: (owner: string) => request('/portal-import/connection', portalConnection, 'DELETE', undefined, owner),
};

/** Pages of 100 by id, like the API. 500 exams are far beyond a school year; more are not loaded. */
const EXAM_PAGES = 5;
export const examClient = {
  async list(owner: string): Promise<{ exams: AccountExam[]; complete: boolean }> {
    const exams: AccountExam[] = [];
    for (let page = 0; page < EXAM_PAGES; page++) {
      const after = exams[exams.length - 1]?.id;
      const query = new URLSearchParams({ limit: '100', ...(after ? { after } : {}) });
      const batch = (await request(`/exams?${query}`, z.object({ exams: z.array(exam).max(100) }), 'GET', undefined, owner)).exams;
      exams.push(...batch);
      if (batch.length < 100) return { exams, complete: true };
    }
    return { exams, complete: false };
  },
  create: async (owner: string, input: CreateExamInput) => (await request('/exams', z.object({ exam }), 'POST', input, owner)).exam,
  update: async (owner: string, id: string, input: UpdateExamInput) => (await request(`/exams/${id}`, z.object({ exam }), 'PATCH', input, owner)).exam,
  plan: async (owner: string, exam: string) => (await request(`/exams/${exam}/plan`, studyPlan, 'GET', undefined, owner)).sessions,
  savePlan: async (owner: string, exam: string, sessions: PlannedSession[]) => (await request(`/exams/${exam}/plan`, studyPlan, 'POST', packPlan(sessions), owner)).sessions,
  tick: async (owner: string, exam: string, id: string, done: boolean) => { await request(`/exams/${exam}/plan/${id}`, z.object({ saved: z.literal(true) }), 'PATCH', { done }, owner); },
  remove: async (owner: string, id: string) => { await request(`/exams/${id}`, z.object({ deleted: z.literal(true) }), 'DELETE', undefined, owner); },
};
