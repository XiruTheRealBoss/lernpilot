import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { periodRecord, subjectRecord } from '../../src/shared/contracts/grading.ts';
import { portalImportResult, portalNotice, portalPreview, type ConfirmPortalImport, type PortalConsent, type PortalImportResult,
  type PortalPreview, type PortalPreviewGrade } from '../../src/shared/contracts/portal-import.ts';
import { portalBatchV1 } from '../../src/shared/contracts/school-portal.ts';
import { uuidSchema } from '../../src/shared/contracts/core.ts';
import { ApiError, LIMIT_CODE, limitReached, unauthenticated, unavailable } from '../errors.ts';
import type { ProviderSession } from '../types.ts';
import { comparable } from './lyceum-format.ts';

const snapshotSchema = z.strictObject({
  received_at: z.iso.datetime({ offset: true }), batch: portalBatchV1, notices: z.array(portalNotice),
  links: z.array(z.strictObject({ kind: z.enum(['subject', 'period']), external_id: z.string(), id: z.guid() })),
  subjects: z.array(subjectRecord), periods: z.array(periodRecord),
  entries: z.array(z.strictObject({
    external_id: z.string(), subject_id: z.guid(), period_id: z.guid(), kind: z.enum(['assessment', 'official_total']),
    label: z.string(), value: z.number().nullable(), scale_min: z.number(), scale_max: z.number(),
    weight: z.number().nullable(), recorded_on: z.string(), personal_value: z.number().nullable(), personal_weight: z.number().nullable(),
  })),
});
export type PortalSnapshot = z.input<typeof snapshotSchema>;

export interface PortalGateway {
  preview(session: ProviderSession): Promise<PortalPreview | null>;
  confirm(session: ProviderSession, input: ConfirmPortalImport): Promise<PortalImportResult>;
  /** Records who allowed it and gives the number the reading has to deliver with. */
  begin(session: ProviderSession, consent: PortalConsent): Promise<string>;
  /** Ends that number and forgets what was never confirmed. */
  discard(session: ProviderSession): Promise<void>;
  /** Deletes everything that came from the portal. The rest of the account stays. */
  erase(session: ProviderSession): Promise<void>;
}

/** Pure comparison of the stored reading with the account. The database applies the same exclusions on confirmation. */
export function previewPortalImport(input: unknown): PortalPreview {
  const data = snapshotSchema.parse(input);
  const { batch } = data;
  const linked = (kind: 'subject' | 'period') => new Map(data.links.filter(link => link.kind === kind).map(link => [link.external_id, link.id]));
  const subjectLinks = linked('subject');
  const periodLinks = linked('period');
  // Each own entry is suggested at most once and never when it is archived or already connected.
  function suggest<T extends { id: string; archived: boolean }>(rows: readonly T[], links: Map<string, string>) {
    const taken = new Set(links.values());
    return (matches: (row: T) => boolean) => {
      const found = rows.find(row => !row.archived && !taken.has(row.id) && matches(row));
      if (found) taken.add(found.id);
      return found?.id ?? null;
    };
  }
  const suggestSubject = suggest(data.subjects, subjectLinks);
  const suggestPeriod = suggest(data.periods, periodLinks);
  const sameName = (a: string, b: string) => comparable(a) === comparable(b);
  const archived = new Set([...data.subjects, ...data.periods].filter(row => row.archived).map(row => row.id));
  const entries = new Map(data.entries.map(entry => [entry.external_id, entry]));

  const grades = batch.grades.map((grade): PortalPreviewGrade => {
    const { category: _category, ...row } = grade;
    const entry = entries.get(grade.externalId);
    const subjectId = subjectLinks.get(grade.subject);
    const periodId = periodLinks.get(grade.period);
    const previous = entry ? { label: entry.label, value: entry.value, scale: { min: entry.scale_min, max: entry.scale_max },
      weight: entry.weight, recordedOn: entry.recorded_on } : null;
    const same = previous !== null && previous.label === grade.label && previous.value === grade.value && previous.weight === grade.weight
      && previous.recordedOn === grade.recordedOn && previous.scale.min === grade.scale?.min && previous.scale.max === grade.scale?.max;
    const personal = entry?.personal_value ?? null;
    const reason = entry && (entry.subject_id !== subjectId || entry.period_id !== periodId || entry.kind !== grade.kind) ? 'moved'
      : same ? null
        : !grade.scale ? 'no_scale'
          : (subjectId && archived.has(subjectId)) || (periodId && archived.has(periodId)) ? 'archived'
            : personal !== null && (personal < grade.scale.min || personal > grade.scale.max) ? 'personal_out_of_scale' : null;
    const adjusted = entry !== undefined && (entry.personal_value !== null || entry.personal_weight !== null);
    return { ...row, reason, previous, personalValue: personal, personalWeight: entry?.personal_weight ?? null,
      status: reason ? 'blocked' : same ? 'unchanged' : !entry ? 'new' : adjusted ? 'conflict' : 'changed' };
  });
  const delivered = new Set(batch.grades.map(grade => grade.externalId));
  return portalPreview.parse({
    fictional: batch.connection.startsWith('fixture-'), revision: batch.revision, receivedAt: data.received_at,
    subjects: batch.subjects.map(row => {
      const linkedId = subjectLinks.get(row.externalId) ?? null;
      return { ...row, linkedId, suggestedId: linkedId ? null : suggestSubject(own => sameName(own.name, row.name)) };
    }),
    periods: batch.periods.map(row => {
      const linkedId = periodLinks.get(row.externalId) ?? null;
      return { ...row, linkedId, suggestedId: linkedId ? null : suggestPeriod(own => sameName(own.name, row.name)
        || (own.starts_on === row.startsOn && own.ends_on === row.endsOn)) };
    }),
    grades, missing: data.entries.filter(entry => !delivered.has(entry.external_id)).length,
    notices: data.notices, catalog: { subjects: data.subjects, periods: data.periods },
  });
}

function dbError(error: { code?: string }): never {
  if (error.code === '55000') throw new ApiError(409, 'PORTAL_CHANGED', 'Os dados do portal mudaram. Recarregue a prévia.');
  if (error.code === '23505') throw new ApiError(409, 'PORTAL_CHANGED', 'Esta ligação já foi alterada. Recarregue a prévia.');
  if (['23503', '23514'].includes(error.code ?? '')) throw new ApiError(400, 'INVALID_REFERENCE', 'Esta ligação não é válida.');
  if (error.code === 'LPG01') throw new ApiError(403, 'GUARDIAN_REQUIRED', 'Falta a confirmação do seu responsável.');
  if (error.code === LIMIT_CODE) throw limitReached();
  if (error.code === '42501') throw new ApiError(403, 'ACCESS_DENIED', 'Você não tem acesso a isso.');
  if (error.code === 'PGRST301' || error.code === 'PGRST303') throw unauthenticated();
  throw unavailable();
}

/** Every call runs with the signed-in user's JWT. The API can neither deliver nor change portal data. */
export function createPortalGateway(client: (session: ProviderSession) => SupabaseClient): PortalGateway {
  return {
    async preview(session) {
      const { data, error } = await client(session).rpc('read_portal_import');
      if (error) dbError(error);
      if (data === null) return null;
      // Stored data that breaks the contract is a server problem, not an invalid request.
      try { return previewPortalImport(data); } catch { throw unavailable(); }
    },
    async confirm(session, input) {
      const { data, error } = await client(session).rpc('confirm_portal_import', {
        p_revision: input.revision, p_subjects: input.subjects, p_periods: input.periods,
      });
      if (error) dbError(error);
      const result = portalImportResult.safeParse(data);
      if (!result.success) throw unavailable();
      return result.data;
    },
    async begin(session, consent) {
      const { data, error } = await client(session).rpc('begin_portal_reading', {
        p_allowed_by: consent.allowedBy, p_terms_version: consent.terms, p_school: consent.school });
      if (error) dbError(error);
      return uuidSchema.parse(data);
    },
    async discard(session) {
      const { error } = await client(session).rpc('discard_portal_import');
      if (error) dbError(error);
    },
    async erase(session) {
      const { error } = await client(session).rpc('erase_portal_data');
      if (error) dbError(error);
    },
  };
}
