import type { SupabaseClient } from '@supabase/supabase-js';
import { examSchema, type CreateExamInput, type ExamDto, type UpdateExamInput } from '../../src/shared/contracts/exams.ts';
import { studyPlan, type PlannedSession, type StudySession } from '../../src/shared/contracts/study-plan.ts';
import { ApiError, LIMIT_CODE, limitReached, unauthenticated, unavailable } from '../errors.ts';
import type { ProviderSession } from '../types.ts';

const columns = 'id,title,scheduled_on,subject_id,period_id,created_at,updated_at';

export interface ExamsGateway {
  list(session: ProviderSession, limit: number, after?: string): Promise<ExamDto[]>;
  create(session: ProviderSession, input: CreateExamInput): Promise<ExamDto>;
  update(session: ProviderSession, id: string, input: UpdateExamInput): Promise<ExamDto | null>;
  delete(session: ProviderSession, id: string): Promise<boolean>;
  plan(session: ProviderSession, examId: string): Promise<StudySession[]>;
  /** Sessions already ticked off stay as long as their topic does. Null: no such exam. */
  savePlan(session: ProviderSession, examId: string, sessions: PlannedSession[]): Promise<StudySession[] | null>;
  tick(session: ProviderSession, examId: string, id: string, done: boolean): Promise<boolean>;
}

function dbError(error: { code?: string }): never {
  // A foreign subject/period fails the composite (owner_id, id) foreign key: 23503.
  if (['23503', '23514', '22007', '22008', '22P02'].includes(error.code ?? '')) {
    throw new ApiError(400, 'INVALID_REFERENCE', 'Os dados ou os registros ligados a eles não são válidos.');
  }
  if (error.code === LIMIT_CODE) throw limitReached();
  if (error.code === '42501') throw new ApiError(403, 'ACCESS_DENIED', 'Você não tem acesso a isso.');
  if (error.code === 'PGRST301' || error.code === 'PGRST303') throw unauthenticated();
  throw unavailable();
}

function examDto(row: Record<string, unknown>): ExamDto {
  const result = examSchema.safeParse({ id: row.id, title: row.title, scheduledOn: row.scheduled_on,
    subjectId: row.subject_id, periodId: row.period_id, createdAt: row.created_at, updatedAt: row.updated_at });
  if (!result.success) throw unavailable();
  return result.data;
}

function examColumns(input: CreateExamInput | UpdateExamInput): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  if (input.title !== undefined) output.title = input.title;
  if (input.scheduledOn !== undefined) output.scheduled_on = input.scheduledOn;
  if (input.subjectId !== undefined) output.subject_id = input.subjectId;
  if (input.periodId !== undefined) output.period_id = input.periodId;
  return output;
}

/** Every call runs with the signed-in user's JWT, so RLS limits it to the user's own exams. */
export function createExamsGateway(client: (session: ProviderSession) => SupabaseClient): ExamsGateway {
  async function plan(session: ProviderSession, examId: string): Promise<StudySession[]> {
    const { data, error } = await client(session).from('study_sessions').select('id,day,kind,topic,done_at')
      .eq('owner_id', session.user.id).eq('exam_id', examId).order('day').order('position').order('id').limit(1000);
    if (error) dbError(error);
    const result = studyPlan.shape.sessions.safeParse((data ?? []).map(({ done_at: doneAt, ...row }) => ({ ...row, done: doneAt !== null })));
    if (!result.success) throw unavailable();
    return result.data;
  }
  return {
    plan,
    async savePlan(session, examId, sessions) {
      const { data, error } = await client(session).rpc('replace_study_plan', { p_exam: examId, p_sessions: sessions });
      if (error) dbError(error);
      return data === true ? plan(session, examId) : null;
    },
    async tick(session, examId, id, done) {
      const { data, error } = await client(session).from('study_sessions').update({ done_at: done ? new Date().toISOString() : null })
        .eq('id', id).eq('exam_id', examId).eq('owner_id', session.user.id).select('id');
      if (error) dbError(error);
      return data?.length === 1;
    },
    async list(session, limit, after) {
      let query = client(session).from('exams').select(columns)
        .eq('owner_id', session.user.id).order('id', { ascending: true }).limit(limit);
      if (after) query = query.gt('id', after);
      const { data, error } = await query;
      if (error) dbError(error);
      return (data ?? []).map(row => examDto(row));
    },
    async create(session, input) {
      const { data, error } = await client(session).from('exams')
        .insert({ ...examColumns(input), owner_id: session.user.id }).select(columns).single();
      if (error) dbError(error);
      if (!data) throw unavailable();
      return examDto(data);
    },
    async update(session, id, input) {
      const { data, error } = await client(session).from('exams').update(examColumns(input))
        .eq('id', id).eq('owner_id', session.user.id).select(columns).maybeSingle();
      if (error) dbError(error);
      return data ? examDto(data) : null;
    },
    async delete(session, id) {
      const { data, error } = await client(session).from('exams').delete()
        .eq('id', id).eq('owner_id', session.user.id).select('id');
      if (error) dbError(error);
      return data?.length === 1;
    },
  };
}
