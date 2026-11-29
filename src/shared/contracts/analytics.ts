import { z } from 'zod';
import { taskListQuerySchema, uuidSchema } from './core.ts';

const version = z.literal(1);
const subject = z.literal('mathematics');
const identifier = uuidSchema.transform(value => value.toLowerCase());
const topic = z.string().regex(/^[a-z][a-z0-9-]{1,63}$/);
const difficulty = z.enum(['introductory', 'intermediate', 'advanced']);
const instant = z.iso.datetime({ offset: true }).refine(value => {
  const year = new Date(value).getUTCFullYear();
  return year >= 1 && year <= 9999;
}, 'Use a representable UTC year.').transform(value => new Date(value).toISOString());
const points = z.number().min(0).max(1_000_000).refine(value => Number(value.toFixed(4)) === value);
const score = { earnedPoints: points, maxPoints: points.gt(0), occurredAt: instant };
const validScore = (value: { earnedPoints: number; maxPoints: number }) => value.earnedPoints <= value.maxPoints;
const common = { schemaVersion: version, subject };

const manualInput = z.strictObject({
  ...common, source: z.literal('manual'), eventId: identifier, ...score,
  topicCode: topic.optional(), difficulty: difficulty.optional(),
}).refine(validScore, { path: ['earnedPoints'], message: 'Points exceed the maximum.' });
const gradeInput = z.strictObject({
  ...common, source: z.literal('school_grade'), gradeId: identifier,
});
export const createEvidenceSchema = z.discriminatedUnion('source', [manualInput, gradeInput]);
export const evidenceListQuerySchema = taskListQuerySchema;
export type CreateEvidence = z.infer<typeof createEvidenceSchema>;

export const tutorEvidenceEventV1 = z.strictObject({
  ...common, source: z.enum(['ai_tutor', 'diagnostic_test']), eventId: identifier, ...score,
  topicCode: topic, itemId: identifier, attemptId: identifier,
  attemptNumber: z.number().int().min(1).max(10_000),
  assessmentMethod: z.enum(['deterministic', 'ai_assessed', 'self_reported']),
  hintsUsed: z.number().int().min(0).max(1000).optional(),
}).refine(validScore, { path: ['earnedPoints'], message: 'Points exceed the maximum.' });
export type TutorEvidenceEventV1 = z.infer<typeof tutorEvidenceEventV1>;

export const tutorProgressRequestV1 = z.strictObject({ ...common, topicCodes: z.array(topic).min(1).max(20) })
  .refine(value => new Set(value.topicCodes).size === value.topicCodes.length);
export const tutorProgressResultV1 = z.strictObject({
  ...common, topics: z.array(z.strictObject({
    topicCode: topic, mastery: z.number().min(0).max(1).nullable(),
  })).max(20),
});
export type TutorProgressRequestV1 = z.infer<typeof tutorProgressRequestV1>;
export type TutorProgressResultV1 = z.infer<typeof tutorProgressResultV1>;
