import { z } from 'zod';
import { uuidSchema } from './core.ts';

const label = z.string().trim().min(1).max(120);
const id = uuidSchema.transform(value => value.toLowerCase());
const storedId = z.guid().transform(value => value.toLowerCase());
const calendarDate = z.iso.date().refine(value => !value.startsWith('0000'));
export const subjectInput = z.strictObject({ name: label });
export const subjectEdit = subjectInput.extend({ archived: z.boolean() });
export const periodInput = z.strictObject({ name: label, startsOn: calendarDate, endsOn: calendarDate })
  .refine(value => value.startsOn <= value.endsOn);
export const periodEdit = periodInput.extend({ archived: z.boolean() });
export const subjectRecord = z.strictObject({ id: storedId, name: label, archived: z.boolean() });
export const periodRecord = subjectRecord.extend({ starts_on: calendarDate, ends_on: calendarDate });
export const gradeCatalog = z.strictObject({ subjects: z.array(subjectRecord), periods: z.array(periodRecord) });
export type GradeCatalog = z.infer<typeof gradeCatalog>;
export type SubjectInput = z.infer<typeof subjectInput>;
export type SubjectEdit = z.infer<typeof subjectEdit>;
export type PeriodInput = z.infer<typeof periodInput>;
export type PeriodEdit = z.infer<typeof periodEdit>;
export const decimal = z.number().min(-1_000_000).max(1_000_000)
  .refine(value => Number(value.toFixed(4)) === value);
export const gradeWeight = decimal.gt(0);
export const gradeScale = z.strictObject({ min: decimal, max: decimal }).refine(s => s.min < s.max);
export const gradeScope = z.strictObject({ subjectId: id, periodId: id });
/** The student's own target average for one subject and period; null removes it. */
export const gradeTarget = z.strictObject({ target: decimal.nullable() });
export const saveGradeTarget = gradeScope.extend({ target: decimal.nullable() });
export const gradingRead = gradeScope.extend({ profileId: id.optional() });
const category = z.strictObject({
  id: storedId, name: label, percent: z.number().min(0).max(100).nullable(),
}).refine(c => c.percent === null || Number(c.percent.toFixed(2)) === c.percent);
export const gradingOptions = z.strictObject({
  mode: z.enum(['categories', 'direct']).nullable(),
  scale: gradeScale.nullable(),
  rounding: z.strictObject({ places: z.number().int().min(0).max(4), method: z.literal('half-away-from-zero') }).nullable(),
  allowProvisional: z.boolean(),
  missingWeight: z.enum(['equal', 'unknown']),
});
export const gradingRules = gradingOptions.extend({ categories: z.array(category).max(32) }).superRefine((r, ctx) => {
  const ids = r.categories.map(c => c.id.toLowerCase());
  if (new Set(ids).size !== ids.length || (r.mode === 'direct' && ids.length)) {
    ctx.addIssue({ code: 'custom', path: ['categories'], message: 'Invalid category configuration.' });
  }
});
export type GradingRules = z.infer<typeof gradingRules>;
export const saveGradingProfile = gradeScope.extend({ rules: gradingRules.nullable(), basedOn: id.nullable().default(null) });
export const newGrade = gradeScope.extend({
  label: z.string().trim().max(200).default(''),
  value: decimal.nullable(),
  scale: gradeScale,
  weight: gradeWeight.nullable().default(null),
  recordedOn: calendarDate,
  categoryId: storedId.nullable().default(null),
  profileId: id.nullable().default(null),
}).refine(g => g.categoryId === null || g.profileId !== null)
  .refine(g => g.value === null || (g.value >= g.scale.min && g.value <= g.scale.max));
export const gradeOverride = z.strictObject({ value: decimal.nullable(), weight: gradeWeight.nullable() });
export const editGrade = z.discriminatedUnion('kind', [
  /** Leaving out categoryId keeps the student's current category. */
  gradeOverride.extend({ kind: z.literal('override'), categoryId: storedId.nullable().optional() }),
  gradeOverride.extend({ kind: z.literal('manual'), label: z.string().trim().max(200).optional(),
    recordedOn: calendarDate.optional(), scale: gradeScale.optional(), placement: z.strictObject({
    profileId: storedId.nullable(), categoryId: storedId.nullable(),
  }).refine(value => value.categoryId === null || value.profileId !== null).optional() }),
]);
export const gradingProfileRecord = z.strictObject({
  id: storedId, subject_id: storedId, period_id: storedId, based_on: storedId.nullable(), origin: z.enum(['manual', 'portal_fixture']),
  external_version: z.number().int().nullable(), rules: gradingRules.nullable(), created_at: z.iso.datetime({ offset: true }),
});
export const gradeRecord = z.strictObject({
  id: storedId, subject_id: storedId, period_id: storedId, label: z.string(), value: z.number().nullable(),
  scale_min: z.number(), scale_max: z.number(), weight: z.number().nullable(), recorded_on: z.string(),
  source: z.enum(['manual', 'imported', 'calculated', 'simulated']), grading_profile_id: storedId.nullable(),
  category_id: storedId.nullable(), grade_kind: z.enum(['assessment', 'official_total']),
  fixture_external_id: z.string().nullable(), fixture_version: z.number().int().nullable(),
  personal_value: z.number().nullable(), personal_weight: z.number().nullable(),
  personal_category_id: storedId.nullable(), personal_basis_version: z.number().int().nullable(),
});
export const gradingSnapshot = z.strictObject({
  profiles: z.array(gradingProfileRecord), entries: z.array(gradeRecord),
});
const gradeCalculation = z.strictObject({
  profileId: storedId, origin: z.enum(['personal', 'calculated']),
  state: z.enum(['complete', 'provisional', 'unavailable']), average: z.number().nullable(),
  includedWeightPercent: z.number(), problems: z.array(z.string()),
  parts: z.array(z.strictObject({
    id: storedId.nullable(), name: z.string().nullable(), percent: z.number().nullable(),
    mean: z.number().nullable(), contribution: z.number().nullable(),
    graded: z.number().int(), pending: z.number().int(), entries: z.number().int(),
  })),
});
export const gradingResult = gradingSnapshot.extend({
  calculation: gradeCalculation.nullable(), portalOriginalCalculation: gradeCalculation.nullable(),
  conflictedGradeIds: z.array(storedId), profileConflict: z.boolean(),
});
export type GradingResult = z.infer<typeof gradingResult>;
export type GradeRecord = z.infer<typeof gradeRecord>;
export type GradeScope = z.infer<typeof gradeScope>;
export type SaveGradingProfile = z.infer<typeof saveGradingProfile>;
export type SaveGradeTarget = z.infer<typeof saveGradeTarget>;
export type NewGrade = z.infer<typeof newGrade>;
export type GradeOverride = z.infer<typeof gradeOverride>;
export type EditGrade = z.infer<typeof editGrade>;
