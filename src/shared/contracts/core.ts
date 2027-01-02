import { z } from 'zod';

/** Local test accounts only. No school addresses or real student data. */
const emailSchema = z.string().trim().toLowerCase().email().max(254)
  .refine(value => value.endsWith('.test'), 'Use a fictional .test address.');
const passwordSchema = z.string().min(12).max(128);
export const credentialsSchema = z.object({ email: emailSchema, password: passwordSchema }).strict();
export const forgotPasswordSchema = z.object({ email: emailSchema }).strict();
/** `token` is the single-use value from an e-mail link, never an access token. */
export const resetPasswordSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{20,256}$/),
  // Supabase Auth refuses more than 72 bytes, but only after the link has been used up.
  password: passwordSchema.refine(value => new TextEncoder().encode(value).length <= 72, 'Use at most 72 bytes.'),
}).strict();
/** The confirmation link sets the first password, so only the owner of the mailbox ever knows it. */
export const confirmEmailSchema = resetPasswordSchema;

/** Refuses what is guessed first: few different characters, a plain sequence, the e-mail. Before real accounts, add a list of leaked passwords. */
export function strongPassword(password: string, email: string): boolean {
  const typed = password.normalize('NFKC').trim().toLowerCase();
  const name = email.trim().toLowerCase().split('@')[0];
  return new Set(typed).size >= 5 && typed !== email.trim().toLowerCase() && !(name.length >= 4 && typed.includes(name))
    && !['0123456789', '9876543210', 'abcdefghijklmnopqrstuvwxyz', 'zyxwvutsrqponmlkjihgfedcba'].some(row => row.repeat(14).includes(typed));
}

/** Version and first day of the terms of use, the privacy page and what the sign-up form says. Changes together with those texts. */
export const ACCOUNT_TERMS = '2027-01-03';
export const accountConsent = z.strictObject({ allowedBy: z.enum(['guardian', 'adult']), terms: z.literal(ACCOUNT_TERMS) });
/** The password follows behind the link in the e-mail. */
export const registerSchema = forgotPasswordSchema.extend({ consent: accountConsent });
export type AccountConsent = z.infer<typeof accountConsent>;

/** Taking the data away or deleting the account needs the password again. */
export const accountExportSchema = z.object({ password: z.string().min(1).max(128) }).strict();
export const accountPasswordSchema = accountExportSchema.extend({ newPassword: credentialsSchema.shape.password }).strict();
export const accountDeleteSchema = accountExportSchema.extend({ confirm: z.literal(true) }).strict();

export const uuidSchema = z.string().uuid();
const instantSchema = z.string().datetime({ offset: true })
  // The offset can push the year out of what the database can write.
  .refine(value => { const year = new Date(value).getUTCFullYear(); return year >= 1 && year <= 9999; }, 'Invalid timestamp.');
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
export interface AuthUser { id: string; email: string; /** Nobody allowed this account under the current terms yet. */ mustAccept?: true; /** A guardian took the permission back. */ paused?: true }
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
