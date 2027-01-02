import { z } from 'zod';

/** Local test accounts only. No school addresses or real student data. */
export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254)
    .refine(value => value.endsWith('.test'), 'Use a fictional .test address.'),
  password: z.string().min(12).max(128),
}).strict();

/** Refuses what is guessed first: few different characters, a plain sequence, the e-mail. Before real accounts, add a list of leaked passwords. */
export function strongPassword(password: string, email: string): boolean {
  const typed = password.normalize('NFKC').trim().toLowerCase();
  const name = email.trim().toLowerCase().split('@')[0];
  return new Set(typed).size >= 5 && typed !== email.trim().toLowerCase() && !(name.length >= 4 && typed.includes(name))
    && !['0123456789', '9876543210', 'abcdefghijklmnopqrstuvwxyz', 'zyxwvutsrqponmlkjihgfedcba'].some(row => row.repeat(14).includes(typed));
}

/** Version of what the sign-up form says about the data. Changes together with that text. */
export const ACCOUNT_TERMS = '2027-01-01';
export const accountConsent = z.strictObject({ allowedBy: z.enum(['guardian', 'adult']), terms: z.literal(ACCOUNT_TERMS) });
export const registerSchema = credentialsSchema.extend({ consent: accountConsent });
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
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export interface AuthUser { id: string; email: string; /** Nobody allowed this account under the current terms yet. */ mustAccept?: true }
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
