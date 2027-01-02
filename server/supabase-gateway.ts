import { createClient, type Session, type User } from '@supabase/supabase-js';
import type { AuthUser, Credentials, CreateTaskInput, ResetPasswordInput, UpdateTaskInput, TaskDto } from '../src/shared/contracts/core.ts';
import { taskSchema } from '../src/shared/contracts/api.ts';
import { ApiError, emailNotConfirmed, invalidConfirmationLink, invalidResetLink, rateLimited, resetNotSaved, unavailable, unauthenticated } from './errors.ts';
import type { ServerConfig } from './config.ts';
import type { InfrastructureGateway, ProviderSession } from './types.ts';
import { createAnalyticsGateway } from './analytics/supabase-evidence.ts';
import { createGradingGateway } from './grading/gateway.ts';
import { createExamsGateway } from './exams/gateway.ts';
import { createPortalGateway } from './grading/portal-gateway.ts';

function userDto(user: User): AuthUser {
  if (!user.email || user.is_anonymous || !user.email.endsWith('.test')) throw unauthenticated();
  return { id: user.id, email: user.email };
}

function providerDto(session: Session | null): ProviderSession {
  if (!session?.expires_at || !session.access_token || !session.refresh_token) throw unauthenticated();
  return { accessToken: session.access_token, refreshToken: session.refresh_token,
    expiresAt: session.expires_at * 1000, user: userDto(session.user) };
}

function databaseError(error: { code?: string } | null): never {
  switch (error?.code) {
    case '23503': case '23514': case '22007': case '22P02':
      throw new ApiError(400, 'INVALID_REFERENCE', 'Os dados ou os registros ligados a eles não são válidos.');
    case '23505': throw new ApiError(409, 'CONFLICT', 'Este registro já existe.');
    case '42501': throw new ApiError(403, 'ACCESS_DENIED', 'Você não tem acesso a isso.');
    case 'PGRST301': case 'PGRST303': throw unauthenticated();
    default: throw unavailable();
  }
}

function taskDto(row: Record<string, unknown>): TaskDto {
  const result = taskSchema.safeParse({ id: row.id, title: row.title, description: row.description,
    dueAt: row.due_at, completedAt: row.completed_at, subjectId: row.subject_id, periodId: row.period_id,
    source: row.source, createdAt: row.created_at, updatedAt: row.updated_at });
  if (!result.success) throw unavailable();
  return result.data;
}

function taskColumns(input: CreateTaskInput | UpdateTaskInput): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  if (input.title !== undefined) output.title = input.title;
  if (input.description !== undefined) output.description = input.description;
  if (input.dueAt !== undefined) output.due_at = input.dueAt;
  if (input.completedAt !== undefined) output.completed_at = input.completedAt;
  if (input.subjectId !== undefined) output.subject_id = input.subjectId;
  if (input.periodId !== undefined) output.period_id = input.periodId;
  return output;
}

const columns = 'id,title,description,due_at,completed_at,subject_id,period_id,source,created_at,updated_at';

/** Fresh public-key clients; all ordinary DB calls carry the verified user's JWT. */
export class SupabaseGateway implements InfrastructureGateway {
  private readonly config: ServerConfig;
  readonly analytics = createAnalyticsGateway(session => this.client(session.accessToken));
  readonly grading = createGradingGateway(session => this.client(session.accessToken));
  readonly exams = createExamsGateway(session => this.client(session.accessToken));
  readonly portal = createPortalGateway(session => this.client(session.accessToken));

  constructor(config: ServerConfig) { this.config = config; }

  private client(accessToken?: string) {
    return createClient(this.config.supabaseUrl, this.config.supabasePublicKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        fetch: (input, init) => fetch(input, { ...init,
          redirect: 'error',
          signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(8_000)]) : AbortSignal.timeout(8_000),
        }),
      },
    });
  }

  async register(credentials: Credentials): Promise<ProviderSession | null> {
    const { data, error } = await this.client().auth.signUp({ ...credentials,
      options: { emailRedirectTo: `${this.config.frontendOrigin}/confirm-email` } });
    if (error) {
      if (!error.status || error.status >= 500) throw unavailable();
      if (error.status === 429) throw rateLimited(); // No account and no e-mail: saying "check your inbox" would be wrong.
      throw new ApiError(400, 'REGISTRATION_FAILED', 'Não foi possível criar a conta de teste.');
    }
    return data.session ? providerDto(data.session) : null;
  }

  async login(credentials: Credentials): Promise<ProviderSession> {
    const { data, error } = await this.client().auth.signInWithPassword(credentials);
    if (error) {
      if (!error.status || error.status >= 500) throw unavailable();
      if (error.status === 429) throw rateLimited(); // The password was not checked.
      // Auth checks the password first, so this answer reveals nothing to strangers.
      if (error.code === 'email_not_confirmed') throw emailNotConfirmed();
      throw new ApiError(401, 'LOGIN_FAILED', 'Não foi possível entrar. Confira o e-mail e a senha de teste.');
    }
    return providerDto(data.session);
  }

  async refresh(refreshToken: string): Promise<ProviderSession> {
    const { data, error } = await this.client().auth.refreshSession({ refresh_token: refreshToken });
    if (error) {
      if (!error.status || error.status >= 500) throw unavailable();
      throw unauthenticated();
    }
    return providerDto(data.session);
  }

  async verify(accessToken: string): Promise<AuthUser> {
    const client = this.client(accessToken);
    const { data, error } = await client.auth.getUser(accessToken);
    if (error) {
      if (!error.status || error.status >= 500) throw unavailable();
      throw unauthenticated();
    }
    const user = userDto(data.user);
    // getUser validates JWT/user state; the profile's RLS also checks auth.sessions.
    // This rejects signed-out JWTs that are still cryptographically unexpired.
    const profile = await client.from('profiles').select('id').eq('id', user.id).maybeSingle();
    if (profile.error) databaseError(profile.error);
    if (!profile.data) throw unauthenticated();
    return user;
  }

  async logout(session: ProviderSession): Promise<void> {
    const client = this.client();
    const result = await client.auth.setSession({ access_token: session.accessToken, refresh_token: session.refreshToken });
    if (result.error) {
      throw new ApiError(503, 'LOGOUT_REVOCATION_UNCONFIRMED', 'Você saiu neste aparelho, mas o servidor ainda não confirmou o fim da sessão.');
    }
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) throw new ApiError(503, 'LOGOUT_REVOCATION_UNCONFIRMED', 'Você saiu neste aparelho, mas o servidor ainda não confirmou o fim da sessão.');
  }

  async resendConfirmation(email: string): Promise<void> {
    const { error } = await this.client().auth.resend({ type: 'signup', email,
      options: { emailRedirectTo: `${this.config.frontendOrigin}/confirm-email` } });
    if (error?.code === 'over_request_rate_limit') throw rateLimited(); // Applies to everyone; no e-mail was sent.
    // As with the password reset, other refusals would reveal which addresses are registered.
    if (error && (!error.status || error.status >= 500)) throw unavailable();
  }

  async confirmEmail(token: string): Promise<void> {
    const auth = this.client().auth;
    // 'signup' accepts confirmation links only; 'email' would also take a password link.
    const { error } = await auth.verifyOtp({ token_hash: token, type: 'signup' });
    if (error) {
      if (!error.status || error.status >= 500) throw unavailable();
      if (error.status === 429) throw rateLimited(); // The link was not looked at and stays valid.
      throw invalidConfirmationLink();
    }
    // Auth opens a session with the link. Nobody is signed in by a link here, so it ends at once.
    await auth.signOut({ scope: 'local' });
  }

  async requestPasswordReset(email: string): Promise<void> {
    const { error } = await this.client().auth.resetPasswordForEmail(email, {
      redirectTo: `${this.config.frontendOrigin}/reset-password`,
    });
    // The limit on all requests says nothing about an account, and no e-mail was sent.
    if (error?.code === 'over_request_rate_limit') throw rateLimited();
    // Other refusals (such as the per-address mail limit) happen only for existing accounts,
    // so reporting them would reveal who is registered.
    if (error && (!error.status || error.status >= 500)) throw unavailable();
  }

  async resetPassword({ token, password }: ResetPasswordInput): Promise<{ userId: string; sessionsEnded: boolean }> {
    const auth = this.client().auth;
    const { data, error } = await auth.verifyOtp({ token_hash: token, type: 'recovery' });
    if (error) {
      if (!error.status || error.status >= 500) throw unavailable();
      if (error.status === 429) throw rateLimited(); // The link was not looked at and stays valid.
      throw invalidResetLink();
    }
    const { user } = providerDto(data.session);
    const update = await auth.updateUser({ password });
    // The link is already used up here. Choosing the current password again still leaves the
    // account with exactly the password that was typed, so it counts as done.
    if (update.error && update.error.code !== 'same_password') {
      await auth.signOut({ scope: 'local' }); // Leaves no unused recovery session behind, if Auth still answers.
      throw resetNotSaved();
    }
    const signOut = await auth.signOut({ scope: 'global' });
    return { userId: user.id, sessionsEnded: !signOut.error };
  }

  async listTasks(session: ProviderSession, limit: number, after?: string): Promise<TaskDto[]> {
    let query = this.client(session.accessToken).from('tasks').select(columns)
      .eq('owner_id', session.user.id).order('id', { ascending: true }).limit(limit);
    if (after) query = query.gt('id', after);
    const { data, error } = await query;
    if (error) databaseError(error);
    return (data ?? []).map(row => taskDto(row));
  }

  async createTask(session: ProviderSession, input: CreateTaskInput): Promise<TaskDto> {
    const { data, error } = await this.client(session.accessToken).from('tasks').insert({
      ...taskColumns(input), owner_id: session.user.id, source: 'manual',
    }).select(columns).single();
    if (error) databaseError(error);
    if (!data) throw unavailable();
    return taskDto(data);
  }

  async updateTask(session: ProviderSession, id: string, input: UpdateTaskInput): Promise<TaskDto | null> {
    const { data, error } = await this.client(session.accessToken).from('tasks').update(taskColumns(input))
      .eq('id', id).eq('owner_id', session.user.id).select(columns).maybeSingle();
    if (error) databaseError(error);
    return data ? taskDto(data) : null;
  }

  async deleteTask(session: ProviderSession, id: string): Promise<boolean> {
    const { data, error } = await this.client(session.accessToken).from('tasks').delete()
      .eq('id', id).eq('owner_id', session.user.id).select('id');
    if (error) databaseError(error);
    return data?.length === 1;
  }
}
