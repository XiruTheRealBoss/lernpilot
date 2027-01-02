import { z } from 'zod';

/** About 1 MB of picture, in base64 */
const MAX_IMAGE = 1_400_000;
export const MAX_FEEDBACK_BODY = MAX_IMAGE + 20_000;
export const feedbackPages = ['tasks', 'notas', 'provas', 'importar', 'progresso', 'account'] as const;
/** Strict: there is no field for who wrote it. */
export const feedbackInput = z.strictObject({
  kind: z.enum(['problem', 'idea']),
  page: z.enum(feedbackPages),
  text: z.string().trim().min(5).max(1000),
  /** A JPEG the browser drew anew, so the place and the camera of a photo are not in it. Starts with the signature of a JPEG. */
  image: z.string().max(MAX_IMAGE).regex(/^\/9j\/[A-Za-z0-9+/]+={0,2}$/).optional(),
});
export type FeedbackInput = z.infer<typeof feedbackInput>;
export const feedbackReceived = z.strictObject({ received: z.literal(true) });
