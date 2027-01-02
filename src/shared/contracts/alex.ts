import { z } from 'zod';

/** Fixed codes for Alex's groups and reasons; the app turns them into its own translated text. */
export const noticeLabel = z.enum(['todo', 'info', 'promo']);

export type NoticeLabel = z.infer<typeof noticeLabel>;
export type NoticeReason = 'exam' | 'homework' | 'document' | 'payment' | 'meeting' | 'schedule' | 'promo' | 'other';
