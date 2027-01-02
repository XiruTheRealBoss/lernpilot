import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError, LIMIT_CODE, limitReached, unavailable } from '../errors.ts';
import type { ProviderSession } from '../types.ts';
import { toClientEvidence, type AnalyticsGateway, type EvidenceDto, type EvidenceRecord, type EvidenceRow } from './evidence.ts';

const table = 'learning_evidence';
const current = 'current_learning_evidence';
const columns = 'id,owner_id,schema_version,event_id,subject_code,source,topic_code,item_id,attempt_id,attempt_number,grade_id,earned_points,max_points,occurred_at,difficulty,assessment_method,verification,hints_used,created_at';

function publicEvidence(row: EvidenceRecord): EvidenceDto {
  return {
    id: row.id, schema_version: row.schema_version, event_id: row.event_id,
    subject_code: row.subject_code, source: row.source, topic_code: row.topic_code,
    item_id: row.item_id, attempt_id: row.attempt_id, attempt_number: row.attempt_number,
    grade_id: row.grade_id, earned_points: row.earned_points, max_points: row.max_points,
    occurred_at: row.occurred_at, difficulty: row.difficulty, assessment_method: row.assessment_method,
    verification: row.verification, hints_used: row.hints_used, created_at: row.created_at,
  };
}

function sameEvent(row: EvidenceRecord, input: EvidenceRow): boolean {
  return (Object.keys(input) as Array<keyof EvidenceRow>).every(key =>
    key === 'occurred_at' && row.occurred_at && input.occurred_at
      ? Date.parse(row.occurred_at) === Date.parse(input.occurred_at)
      : row[key] === input[key]);
}

type InsertEvidence = (row: EvidenceRow) => PromiseLike<{ error: { code?: string } | null }>;

/** Read through the session client after insert, including on a concurrent retry. */
export async function persistEvidence(client: SupabaseClient, row: EvidenceRow,
  insert: InsertEvidence = input => client.from(table).insert(input)) {
  const { error } = await insert(row);
  if (error && error.code !== '23505') {
    if (error.code === '23503' || error.code === '23514') {
      throw new ApiError(400, 'INVALID_REFERENCE', 'O registro de estudo ou o vínculo dele não é válido.');
    }
    if (error.code === LIMIT_CODE) throw limitReached();
    if (error.code === '42501') throw new ApiError(403, 'ACCESS_DENIED', 'Você não tem acesso a isso.');
    throw unavailable();
  }
  const existing = await client.from(current).select(columns).eq('owner_id', row.owner_id)
    .eq('source', row.source).eq('event_id', row.event_id).maybeSingle<EvidenceRecord>();
  if (existing.error) throw unavailable();
  if (existing.data && sameEvent(existing.data, row)) {
    return { evidence: publicEvidence(existing.data), created: !error };
  }
  if (error) throw new ApiError(409, 'EVIDENCE_CONFLICT', 'Já existe um registro de estudo diferente deste.');
  throw unavailable();
}

export function createAnalyticsGateway(client: (session: ProviderSession) => SupabaseClient): AnalyticsGateway {
  return {
    create: (session, input) => persistEvidence(client(session), toClientEvidence(session, input)),
    async list(session, limit, after) {
      let query = client(session).from(current).select(columns).eq('owner_id', session.user.id).order('id').limit(limit);
      if (after) query = query.gt('id', after);
      const { data, error } = await query.returns<EvidenceRecord[]>();
      if (error) throw unavailable();
      return data.map(publicEvidence);
    },
    async delete(session, id) {
      const { data, error } = await client(session).from(table).delete().eq('owner_id', session.user.id)
        .eq('id', id).select('id');
      if (error) throw unavailable();
      return data.length === 1;
    },
  };
}
