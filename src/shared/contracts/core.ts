import { z } from 'zod';

/** Local test accounts only. No school addresses or real student data. */
const emailSchema = z.string().trim().toLowerCase().email().max(254)
  .refine(value => value.endsWith('.test'), 'Use a fictional .test address.');
const passwordSchema = z.string().min(12).max(128);
export const credentialsSchema = z.object({ email: emailSchema, password: passwordSchema }).strict();
export const forgotPasswordSchema = z.object({ email: emailSchema }).strict();
export const registerSchema = forgotPasswordSchema;
/** `token` is the single-use value from an e-mail link, never an access token. */
export const resetPasswordSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{20,256}$/),
  // Supabase Auth refuses more than 72 bytes, but only after the link has been used up.
  password: passwordSchema.refine(value => new TextEncoder().encode(value).length <= 72, 'Use at most 72 bytes.'),
}).strict();
/** The confirmation link sets the first password, so only the owner of the mailbox ever knows it. */
export const confirmEmailSchema = resetPasswordSchema;

export const uuidSchema = z.string().uuid();
const instantSchema = z.string().datetime({ offset: true })
  .refine(value => Number.isFinite(Date.parse(value)), 'Invalid timestamp.');
const taskFields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000),
  dueAt: instantSchema.nullable(),
  completedAt: instantSchema.nullable(),
  subjectId: uuidSchema.nullable(),
  periodId: uuidSchema.nullable(),
};
export const createTaskSchema = z.object(taskFields).strict().partial({
  description: true, dueAt: true, completedAt: true, subjectId: true, periodId: true,
});
export const updateTaskSchema = z.object(taskFields).strict().partial()
  .refine(value => Object.keys(value).length > 0, 'At least one field is required.');
export const taskListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(100),
  after: uuidSchema.optional(),
}).strict();

export type Credentials = z.infer<typeof credentialsSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export interface AuthUser { id: string; email: string }
export interface TaskDto {
  id: string;
  title: string;
  description: string;
  dueAt: string | null;
  completedAt: string | null;
  subjectId: string | null;
  periodId: string | null;
  source: 'manual';
  createdAt: string;
  updatedAt: string;
}
export interface ApiErrorBody { error: { code: string; message: string; requestId: string } }
export interface ApiSuccess<T> { data: T }
