import { z } from 'zod';
import { uuidSchema } from './core.ts';

/** Exam days are plain school dates (no time, no time zone), limited to a plausible school range. */
export const examDate = z.iso.date().refine(value => value >= '2000-01-01' && value <= '2100-12-31', 'Datum außerhalb des Schuljahresbereichs.');
const instant = z.string().datetime({ offset: true });
const examFields = {
  title: z.string().trim().min(1).max(200),
  scheduledOn: examDate,
  subjectId: uuidSchema.nullable(),
  periodId: uuidSchema.nullable(),
};

export const createExamSchema = z.object(examFields).strict().partial({ subjectId: true, periodId: true });
export const updateExamSchema = z.object(examFields).strict().partial()
  .refine(value => Object.keys(value).length > 0, 'At least one field is required.');
/** Stable keyset pages by id, like tasks. The client sorts by date for display. */
export const examListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(100),
  after: uuidSchema.optional(),
}).strict();

export const examSchema = z.object({
  id: uuidSchema,
  title: z.string().min(1).max(200),
  scheduledOn: z.iso.date(),
  subjectId: uuidSchema.nullable(),
  periodId: uuidSchema.nullable(),
  createdAt: instant,
  updatedAt: instant,
}).strict();
export const examListResponseSchema = z.object({ data: z.object({ exams: z.array(examSchema).max(100) }).strict() }).strict();
export const examResponseSchema = z.object({ data: z.object({ exam: examSchema }).strict() }).strict();

export type CreateExamInput = z.infer<typeof createExamSchema>;
export type UpdateExamInput = z.infer<typeof updateExamSchema>;
export type ExamDto = z.infer<typeof examSchema>;
