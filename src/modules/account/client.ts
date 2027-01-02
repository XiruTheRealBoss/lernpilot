import { z } from 'zod';
import { userSchema as user, taskSchema as task, sessionResponseSchema } from '../../shared/contracts/api';
import { gradeCatalog, gradeRecord, gradeTarget, gradingProfileRecord, gradingResult, periodRecord, subjectRecord,
  type EditGrade, type GradeScope, type NewGrade, type PeriodEdit, type PeriodInput, type SaveGradeTarget, type SaveGradingProfile,
  type SubjectEdit, type SubjectInput } from '../../shared/contracts/grading';
import { portalConnection, portalImportResult, portalPreview, type ConfirmPortalImport, type PortalSignIn } from '../../shared/contracts/portal-import';
import { examSchema as exam, type CreateExamInput, type UpdateExamInput } from '../../shared/contracts/exams';

const session = sessionResponseSchema.shape.data;
export type AccountUser = z.infer<typeof user>;
export type AccountTask = z.infer<typeof task>;
export type AccountExam = z.infer<typeof exam>;
export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) { super(message); }
}

/** Supabase Auth counts bytes, so accented letters count twice. */
export const passwordTooLong = (password: string) => new TextEncoder().encode(password).length > 72;
export const passwordTooLongText = 'A senha é longa demais. Letras com acento contam em dobro.';

export const failureText = (failure: unknown) => failure instanceof ApiError ? failure.message : 'Não foi possível concluir a solicitação.';

let csrfToken: string | undefined;
async function request<T>(path: string, schema: z.ZodType<T>, method = 'GET', body?: unknown, expectedUserId?: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(12_000),
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(!csrfToken || path === '/auth/me' || path === '/auth/csrf' ? {} : { 'X-CSRF-Token': csrfToken }),
        ...(expectedUserId ? { 'X-Lernpilot-User-Id': expectedUserId } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'UNAVAILABLE', 'Servidor local indisponível. Verifique a infraestrutura de teste.');
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = z.object({ error: z.object({ code: z.string() }) }).safeParse(payload);
    throw new ApiError(response.status, code.success ? code.data.error.code : 'REQUEST_FAILED',
      code.success && code.data.error.code === 'LOGIN_FAILED' ? 'E-mail ou senha incorretos.' :
      code.success && code.data.error.code === 'EMAIL_NOT_CONFIRMED' ? 'Confirme seu e-mail antes de entrar.' :
      response.status === 401 || code.success && code.data.error.code === 'SESSION_CHANGED' ? 'Sessão alterada ou encerrada. Entre novamente.' :
        response.status === 429 ? 'Muitas tentativas. Aguarde antes de tentar novamente.' :
          response.status === 400 ? 'Confira os campos informados.' : 'Não foi possível concluir a solicitação.');
  }
  const parsed = z.object({ data: schema }).safeParse(payload);
  if (!parsed.success) throw new ApiError(502, 'INVALID_RESPONSE', 'Resposta inesperada do servidor local.');
  return parsed.data.data;
}

export const accountClient = {
  async csrf() { const result = await request('/auth/csrf', z.object({ csrfToken: z.string() })); csrfToken = result.csrfToken; },
  async me() { const result = await request('/auth/me', session); csrfToken = result.csrfToken; return result.user; },
  async authenticate(mode: 'login' | 'register', email: string, password: string) {
    await this.csrf();
    const result = await request(`/auth/${mode}`, z.union([
      session,
      z.object({ user: z.null(), requiresConfirmation: z.literal(true) }).strict(),
    ]), 'POST', { email, password });
    if ('requiresConfirmation' in result) throw new ApiError(409, 'CONFIRMATION_REQUIRED', 'Confirme seu e-mail para ativar a conta.');
    csrfToken = result.csrfToken;
    return result.user;
  },
  async resendConfirmation(email: string) {
    await this.csrf();
    await request('/auth/resend-confirmation', z.object({ accepted: z.literal(true) }), 'POST', { email });
  },
  async confirmEmail(token: string) {
    await this.csrf();
    await request('/auth/confirm-email', z.object({ emailConfirmed: z.literal(true) }), 'POST', { token });
  },
  async forgotPassword(email: string) {
    await this.csrf();
    await request('/auth/forgot-password', z.object({ accepted: z.literal(true) }), 'POST', { email });
  },
  async resetPassword(token: string, password: string) {
    await this.csrf();
    await request('/auth/reset-password', z.object({ passwordChanged: z.literal(true) }), 'POST', { token, password });
  },
  async logout(expectedUserId: string) { await request('/auth/logout', z.object({ loggedOut: z.literal(true) }), 'POST', {}, expectedUserId); csrfToken = undefined; },
  async tasks(expectedUserId: string) { return (await request('/tasks', z.object({ tasks: z.array(task).max(100) }), 'GET', undefined, expectedUserId)).tasks; },
  async create(title: string, expectedUserId: string) { return (await request('/tasks', z.object({ task }), 'POST', { title }, expectedUserId)).task; },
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
  remove: async (owner: string, id: string) => { await request(`/exams/${id}`, z.object({ deleted: z.literal(true) }), 'DELETE', undefined, owner); },
};
