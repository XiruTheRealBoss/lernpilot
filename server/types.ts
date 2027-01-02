import type { AuthUser, Credentials, CreateTaskInput, ResetPasswordInput, UpdateTaskInput, TaskDto } from '../src/shared/contracts/core.ts';

export interface ProviderSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AuthUser;
}
export interface InfrastructureGateway {
  /** Sends the confirmation link. Resolves the same way if the address already has an account. */
  register(email: string): Promise<void>;
  /** Consumes the confirmation token and sets the first password. Returns the same as `resetPassword`. */
  confirmEmail(input: ResetPasswordInput): Promise<{ userId: string; sessionsEnded: boolean }>;
  login(credentials: Credentials): Promise<ProviderSession>;
  refresh(refreshToken: string): Promise<ProviderSession>;
  verify(accessToken: string): Promise<AuthUser>;
  logout(session: ProviderSession): Promise<void>;
  /** Resolves the same way whether or not the address has an account. */
  requestPasswordReset(email: string): Promise<void>;
  /** Consumes the e-mail token and sets the password. `sessionsEnded` is false if Auth did not confirm the sign-out everywhere. */
  resetPassword(input: ResetPasswordInput): Promise<{ userId: string; sessionsEnded: boolean }>;
  listTasks(session: ProviderSession, limit: number, after?: string): Promise<TaskDto[]>;
  createTask(session: ProviderSession, input: CreateTaskInput): Promise<TaskDto>;
  updateTask(session: ProviderSession, id: string, input: UpdateTaskInput): Promise<TaskDto | null>;
  deleteTask(session: ProviderSession, id: string): Promise<boolean>;
}
