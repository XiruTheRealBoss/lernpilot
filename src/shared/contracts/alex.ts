import { z } from 'zod';
import { examDate } from './exams.ts';

/**
 * Alex sorts notices; he never writes to the student. Label and reason are fixed codes that the app
 * turns into its own translated text, so no sentence made by a model is ever shown.
 */
export const noticeLabel = z.enum(['todo', 'info', 'promo']);
export const noticeReason = z.enum(['exam', 'homework', 'document', 'payment', 'meeting', 'schedule', 'promo', 'other']);

/** Strict on purpose: there is no field for a name, teacher, e-mail address, grade or Classroom id. */
const noticeInput = z.strictObject({
  /** Position chosen by the client for this one request. */
  ref: z.number().int().min(0).max(4),
  text: z.string().trim().min(1).max(1500),
  subject: z.string().trim().min(1).max(100).nullable(),
  publishedOn: examDate,
});
export const organizeNoticesSchema = z.strictObject({
  schemaVersion: z.literal(1),
  /** Five full notices with accents fit into the API's 20 KiB body limit. */
  notices: z.array(noticeInput).min(1).max(5)
    .refine(rows => new Set(rows.map(row => row.ref)).size === rows.length, 'Duplicate ref.'),
});

export const noticeSuggestion = z.strictObject({
  ref: z.number().int().min(0).max(4),
  label: noticeLabel,
  reason: noticeReason,
  dueOn: z.iso.date().nullable(),
});
/** Notices without a trustworthy answer are missing here; the app then applies its own rules. */
export const organizeNoticesResponseSchema = z.strictObject({
  data: z.strictObject({ schemaVersion: z.literal(1), results: z.array(noticeSuggestion).max(5) }),
});

export type NoticeLabel = z.infer<typeof noticeLabel>;
export type NoticeReason = z.infer<typeof noticeReason>;
export type NoticeInput = z.infer<typeof noticeInput>;
export type NoticeSuggestion = z.infer<typeof noticeSuggestion>;
