import { z } from 'zod';
import { gradeCatalog, gradeScale } from './grading.ts';

const externalId = z.string().regex(/^[a-zA-Z0-9._:-]{1,120}$/);
const id = z.guid().transform(value => value.toLowerCase());
const revision = z.number().int().min(1).max(2_147_483_647);

/** What the translation left out or had to assume, grouped by reason. */
export const portalNotice = z.strictObject({
  code: z.enum(['invalid_grade', 'unknown_period', 'invalid_code', 'duplicate', 'out_of_scale', 'no_date']),
  count: z.number().int().min(1),
  examples: z.array(z.string().max(200)).max(3),
});
export type PortalNotice = z.infer<typeof portalNotice>;

const scope = z.strictObject({
  externalId, name: z.string(),
  /** Own entry this one is already connected to. */
  linkedId: id.nullable(),
  /** Own entry with the same name, offered as the default. */
  suggestedId: id.nullable(),
});
const gradeValues = z.strictObject({
  label: z.string(), value: z.number().nullable(), scale: gradeScale.nullable(), weight: z.number().nullable(), recordedOn: z.string(),
});
export const portalPreviewGrade = gradeValues.extend({
  externalId, subject: externalId, period: externalId, kind: z.enum(['assessment', 'official_total']),
  /** conflict: the portal changed a grade the student adjusted. The adjustment is kept. */
  status: z.enum(['new', 'changed', 'conflict', 'unchanged', 'blocked']),
  reason: z.enum(['no_scale', 'archived', 'moved', 'personal_out_of_scale']).nullable(),
  previous: gradeValues.nullable(),
  personalValue: z.number().nullable(), personalWeight: z.number().nullable(),
});
export type PortalPreviewGrade = z.infer<typeof portalPreviewGrade>;
export const portalPreview = z.strictObject({
  /** False for a reading from the student's own portal window. */
  fictional: z.boolean(),
  revision, receivedAt: z.iso.datetime({ offset: true }),
  subjects: z.array(scope), periods: z.array(scope.extend({ startsOn: z.string(), endsOn: z.string() })),
  grades: z.array(portalPreviewGrade),
  /** Saved earlier, not in this delivery. They stay. */
  missing: z.number().int().min(0),
  notices: z.array(portalNotice), catalog: gradeCatalog,
});
export type PortalPreview = z.infer<typeof portalPreview>;

const choices = z.array(z.strictObject({ externalId, id: id.nullable() })).max(100).refine(rows => {
  const own = rows.flatMap(row => row.id ?? []);
  return new Set(rows.map(row => row.externalId)).size === rows.length && new Set(own).size === own.length;
});
/** id: connect to this own entry; null: create a new one; left out: do not import it now. */
export const confirmPortalImport = z.strictObject({ revision, subjects: choices, periods: choices });
export type ConfirmPortalImport = z.infer<typeof confirmPortalImport>;
export const portalImportResult = z.strictObject({ created: z.number().int().min(0), updated: z.number().int().min(0) });
export type PortalImportResult = z.infer<typeof portalImportResult>;

/** Progress of the portal connection. It never carries a grade, a name or a password. */
export const portalConnection = z.discriminatedUnion('state', [
  z.strictObject({ state: z.enum(['unavailable', 'idle', 'signing_in', 'reading']) }),
  /** Signed in to the portal until the student leaves LernPilot. changedAt moves only when the report card changed. */
  z.strictObject({ state: z.literal('connected'), grades: z.number().int().min(0), undated: z.number().int().min(0),
    seconds: z.number().min(0).nullable(), /** Last characters of the student's code. */ student: z.string().max(8), checkedAt: z.iso.datetime(), changedAt: z.iso.datetime() }),
  z.strictObject({ state: z.literal('failed'),
    reason: z.enum(['browser', 'portal', 'rejected', 'blocked', 'not_signed_in', 'expired', 'no_report', 'no_grades', 'other_student', 'database', 'stopped']) }),
]);
export type PortalConnection = z.infer<typeof portalConnection>;
/** Version of the text the student or guardian agrees to before a reading. Change it with the text. */
export const PORTAL_TERMS = '2026-12-31';
/** Who allows the reading. Stored with the date, unlike the sign-in. */
export const portalConsent = z.strictObject({ allowedBy: z.enum(['guardian', 'adult']), terms: z.literal(PORTAL_TERMS), school: z.literal(true) });
export type PortalConsent = z.infer<typeof portalConsent>;
/** Used once to sign in to the portal. Never stored, logged or sent back. */
export const portalSignIn = z.strictObject({ username: z.string().trim().min(1).max(200), password: z.string().min(1).max(200), consent: portalConsent });
export type PortalSignIn = z.infer<typeof portalSignIn>;
/** Either sign in, or read again with the portal session that is already open. */
export const startPortalConnection = z.union([portalSignIn, z.strictObject({ dates: z.boolean() })]);
