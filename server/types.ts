import type { AccountConsent, AuthUser, Credentials, CreateTaskInput, ResetPasswordInput, UpdateTaskInput, TaskDto } from '../src/shared/contracts/core.ts';

export interface ProviderSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AuthUser;
}
export interface InfrastructureGateway {
  /** Sends the confirmation link. Resolves the same way if the address already has an account. The answer about who allowed the account is stored with it. */
  register(email: string, consent: AccountConsent): Promise<void>;
  /** Consumes the confirmation token and sets the first password. Returns the same as `resetPassword`. */
  confirmEmail(input: ResetPasswordInput): Promise<{ userId: string; sessionsEnded: boolean }>;
  /** The same answer, for an account older than the question or the text. */
  acceptTerms(session: ProviderSession, consent: AccountConsent): Promise<void>;
  login(credentials: Credentials): Promise<ProviderSession>;
  refresh(refreshToken: string): Promise<ProviderSession>;
  verify(accessToken: string): Promise<AuthUser>;
  /** Resolves the same way whether or not the address has an account. */
  requestPasswordReset(email: string): Promise<void>;
  /** Consumes the e-mail token and sets the password. `sessionsEnded` is false if Auth did not confirm the sign-out everywhere. */
  resetPassword(input: ResetPasswordInput): Promise<{ userId: string; sessionsEnded: boolean }>;
  /** local: only this sign-in. global: every one of the account. */
  logout(session: ProviderSession, scope?: 'local' | 'global'): Promise<void>;
  changePassword(session: ProviderSession, password: string): Promise<void>;
  /** Everything stored about this account. */
  exportAccount(session: ProviderSession): Promise<Record<string, unknown>>;
  /** The account and every row with it. Only with a sign-in from the last minutes. */
  deleteAccount(session: ProviderSession): Promise<void>;
  listTasks(session: ProviderSession, limit: number, after?: string): Promise<TaskDto[]>;
  createTask(session: ProviderSession, input: CreateTaskInput): Promise<TaskDto>;
  updateTask(session: ProviderSession, id: string, input: UpdateTaskInput): Promise<TaskDto | null>;
  deleteTask(session: ProviderSession, id: string): Promise<boolean>;
}
