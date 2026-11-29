import { z } from 'zod';
import { decimal, gradeScale, gradeWeight, gradingOptions } from './grading.ts';

const key = z.string().regex(/^[a-zA-Z0-9._:-]{1,120}$/);
const name = z.string().trim().min(1).max(120);
const date = z.iso.date().refine(value => !value.startsWith('0000'));
const subject = z.strictObject({ externalId: key, name });
const period = subject.extend({ startsOn: date, endsOn: date }).refine(p => p.startsOn <= p.endsOn);
const externalCategory = z.strictObject({
  externalId: key, name, percent: z.number().min(0).max(100).nullable(),
}).refine(c => c.percent === null || Number(c.percent.toFixed(2)) === c.percent);
const profile = gradingOptions.extend({
  subject: key, period: key, categories: z.array(externalCategory).max(32),
});
const grade = z.strictObject({
  externalId: key, subject: key, period: key, category: key.nullable(), label: z.string().trim().min(1).max(200),
  kind: z.enum(['assessment', 'official_total']),
  value: decimal.nullable(), scale: gradeScale.nullable(), weight: gradeWeight.nullable(), recordedOn: date,
}).refine(g => (g.value === null || !g.scale || (g.value >= g.scale.min && g.value <= g.scale.max))
  && (g.kind === 'assessment' || (g.category === null && g.weight === null && g.value !== null)));

export const portalBatchV1 = z.strictObject({
  schemaVersion: z.literal(1),
  connection: key,
  revision: z.number().int().min(1).max(2_147_483_647),
  changedAt: z.iso.datetime({ offset: true }).optional(),
  subjects: z.array(subject).max(100),
  periods: z.array(period).max(100),
  profiles: z.array(profile).max(100),
  grades: z.array(grade).max(1000),
});
export type PortalBatchV1 = z.infer<typeof portalBatchV1>;
export interface SchoolPortalAdapter {
  read(): Promise<PortalBatchV1>;
}
