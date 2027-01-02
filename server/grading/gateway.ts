import type { SupabaseClient } from '@supabase/supabase-js';
import { calculateGrading, personalInput, type GradingInput } from '../../src/modules/grades/engine.ts';
import { gradeCatalog, gradeRecord, gradeTarget, gradingProfileRecord, gradingSnapshot, periodRecord, subjectRecord,
  type EditGrade, type GradeRecord, type GradeScope, type NewGrade, type PeriodEdit, type PeriodInput,
  type SaveGradeTarget, type SaveGradingProfile, type SubjectEdit, type SubjectInput } from '../../src/shared/contracts/grading.ts';
import type { ProviderSession } from '../types.ts';
import { ApiError, LIMIT_CODE, limitReached, unavailable } from '../errors.ts';

const profileColumns = 'id,subject_id,period_id,based_on,origin,external_version,rules,created_at';
const gradeColumns = 'id,subject_id,period_id,label,value,scale_min,scale_max,weight,recorded_on,source,grading_profile_id,category_id,grade_kind,fixture_external_id,fixture_version,personal_value,personal_weight,personal_category_id,personal_basis_version';
const subjectColumns = 'id,name,archived';
const periodColumns = 'id,name,archived,starts_on,ends_on';

function dbError(error: { code?: string }): never {
  if (error.code === '23505') throw new ApiError(409, 'GRADE_CONFLICT', 'O perfil de notas já foi alterado. Recarregue a página.');
  if (['23503', '23514', '22007', '22008', '22P02', '22003'].includes(error.code ?? '')) {
    throw new ApiError(400, 'INVALID_GRADING_REFERENCE', 'As notas ou os vínculos delas não são válidos.');
  }
  if (error.code === LIMIT_CODE) throw limitReached();
  if (error.code === '42501') throw new ApiError(403, 'ACCESS_DENIED', 'Você não tem acesso a isso.');
  throw unavailable();
}

function originalInput(row: GradeRecord): GradingInput {
  return { id: row.id, categoryId: row.category_id, scale: { min: row.scale_min, max: row.scale_max }, value: row.value, weight: row.weight };
}

async function catalogRows(db: SupabaseClient, table: 'subjects' | 'school_periods', owner: string, columns: string) {
  const rows: unknown[] = [];
  const size = 100; // Must fit the local PostgREST maximum.
  while (rows.length < 1000) {
    const query = db.from(table).select(columns, { count: 'exact' }).eq('owner_id', owner);
    query.order(table === 'subjects' ? 'name' : 'starts_on', { ascending: table === 'subjects' }).order('id');
    const { data, error, count } = await query.range(rows.length, rows.length + size - 1);
    if (error) dbError(error);
    if (count === null || count > 1000) throw new ApiError(422, 'GRADE_CATALOG_LIMIT', 'Há matérias ou períodos demais para a lista.');
    rows.push(...data);
    if (rows.length >= count) return rows;
    if (!data.length) break;
  }
  throw unavailable();
}

async function readTarget(db: SupabaseClient, owner: string, scope: GradeScope) {
  const { data, error } = await db.from('grade_targets').select('target')
    .eq('owner_id', owner).eq('subject_id', scope.subjectId).eq('period_id', scope.periodId).maybeSingle();
  if (error) dbError(error);
  return gradeTarget.parse(data ?? { target: null });
}

export function createGradingGateway(client: (session: ProviderSession) => SupabaseClient) {
  return {
    async catalog(session: ProviderSession) {
      const db = client(session);
      const [subjects, periods] = await Promise.all([
        catalogRows(db, 'subjects', session.user.id, subjectColumns),
        catalogRows(db, 'school_periods', session.user.id, periodColumns),
      ]);
      return gradeCatalog.parse({ subjects, periods });
    },
    async saveSubject(session: ProviderSession, input: SubjectInput | SubjectEdit, id?: string) {
      const table = client(session).from('subjects');
      const query = id ? table.update(input).eq('owner_id', session.user.id).eq('id', id)
        : table.insert({ name: input.name, owner_id: session.user.id });
      const { data, error } = await query.select(subjectColumns).maybeSingle();
      if (error) dbError(error);
      return data === null ? null : subjectRecord.parse(data);
    },
    async savePeriod(session: ProviderSession, input: PeriodInput | PeriodEdit, id?: string) {
      const table = client(session).from('school_periods');
      const columns = { name: input.name, starts_on: input.startsOn, ends_on: input.endsOn };
      const query = id && 'archived' in input
        ? table.update({ ...columns, archived: input.archived }).eq('owner_id', session.user.id).eq('id', id)
        : table.insert({ ...columns, owner_id: session.user.id });
      const { data, error } = await query.select(periodColumns).maybeSingle();
      if (error) dbError(error);
      return data === null ? null : periodRecord.parse(data);
    },
    async read(session: ProviderSession, scope: GradeScope & { profileId?: string }) {
      const response = await client(session).rpc('read_grading_scope', {
        target_subject: scope.subjectId, target_period: scope.periodId, wanted_profile: scope.profileId ?? null,
      });
      if (response.error) dbError(response.error);
      if (response.data === null) return null;
      const data = gradingSnapshot.parse(response.data);
      if (scope.profileId && !data.profiles.length) return null;
      if (data.entries.length > 1000) throw new ApiError(422, 'GRADING_SCOPE_TOO_LARGE', 'Este período tem notas demais para o cálculo completo.');
      const importedProfile = data.profiles.find(profile => profile.origin === 'portal_fixture');
      const manualProfile = data.profiles.find(profile => profile.origin === 'manual' && profile.rules !== null);
      const profile = manualProfile ?? importedProfile;
      const assessments = data.entries.filter(row => row.grade_kind === 'assessment' && ['manual', 'imported'].includes(row.source));
      return { ...data, conflictedGradeIds: data.entries.filter(row =>
        row.personal_basis_version !== null && row.personal_basis_version !== row.fixture_version).map(row => row.id),
      profileConflict: Boolean(importedProfile && manualProfile && Date.parse(importedProfile.created_at) > Date.parse(manualProfile.created_at)),
      calculation: profile?.rules ? {
        profileId: profile.id,
        origin: manualProfile || assessments.some(row => row.fixture_external_id === null ||
          row.personal_value !== null || row.personal_weight !== null || row.personal_category_id !== null) ? 'personal' as const : 'calculated' as const,
        ...calculateGrading(profile.rules, assessments.map(row => personalInput(row, profile.rules!.mode))),
      } : null, portalOriginalCalculation: importedProfile?.rules ? {
        profileId: importedProfile.id,
        origin: 'calculated' as const,
        ...calculateGrading(importedProfile.rules,
          assessments.filter(row => row.fixture_external_id !== null).map(originalInput)),
      } : null };
    },
    async saveProfile(session: ProviderSession, input: SaveGradingProfile) {
      const { data, error } = await client(session).from('grading_profiles').insert({
        owner_id: session.user.id, subject_id: input.subjectId, period_id: input.periodId, rules: input.rules, based_on: input.basedOn,
      }).select(profileColumns).single();
      if (error) dbError(error);
      return gradingProfileRecord.parse(data);
    },
    async target(session: ProviderSession, scope: GradeScope) {
      return readTarget(client(session), session.user.id, scope);
    },
    async saveTarget(session: ProviderSession, { target, ...scope }: SaveGradeTarget) {
      const db = client(session);
      const owner = session.user.id;
      if (target === null) {
        const { error } = await db.from('grade_targets').delete()
          .eq('owner_id', owner).eq('subject_id', scope.subjectId).eq('period_id', scope.periodId);
        if (error) dbError(error);
        const remaining = await readTarget(db, owner, scope);
        // RLS silently keeps the target of an archived scope.
        if (remaining.target !== null) throw new ApiError(400, 'INVALID_GRADING_REFERENCE', 'Metas arquivadas são só para leitura.');
        return remaining;
      }
      // Scope columns are not updatable, so this is an update followed by an insert instead of an upsert.
      const update = () => db.from('grade_targets').update({ target })
        .eq('owner_id', owner).eq('subject_id', scope.subjectId).eq('period_id', scope.periodId)
        .select('target').maybeSingle();
      let saved = await update();
      if (!saved.error && !saved.data) {
        saved = await db.from('grade_targets').insert({ owner_id: owner, subject_id: scope.subjectId, period_id: scope.periodId, target })
          .select('target').maybeSingle();
        if (saved.error?.code === '23505') saved = await update(); // Another tab created it in between.
      }
      if (saved.error) dbError(saved.error);
      return gradeTarget.parse(saved.data);
    },
    async saveGrade(session: ProviderSession, input: NewGrade) {
      const { data, error } = await client(session).from('grade_entries').insert({
        owner_id: session.user.id, subject_id: input.subjectId, period_id: input.periodId, label: input.label || 'Avaliação',
        value: input.value, scale_min: input.scale.min, scale_max: input.scale.max, weight: input.weight,
        recorded_on: input.recordedOn, grading_profile_id: input.profileId, category_id: input.categoryId, source: 'manual',
      }).select(gradeColumns).single();
      if (error) dbError(error);
      return gradeRecord.parse(data);
    },
    async editGrade(session: ProviderSession, id: string, input: EditGrade) {
      const override = input.kind === 'override';
      const placement = input.kind === 'manual' && input.placement
        ? { grading_profile_id: input.placement.profileId, category_id: input.placement.categoryId } : {};
      const details = input.kind === 'manual' ? {
        ...(input.label === undefined ? {} : { label: input.label || 'Avaliação' }),
        ...(input.recordedOn === undefined ? {} : { recorded_on: input.recordedOn }),
        ...(input.scale === undefined ? {} : { scale_min: input.scale.min, scale_max: input.scale.max }),
      } : {};
      let query = client(session).from('grade_entries')
        .update(input.kind === 'override' ? { personal_value: input.value, personal_weight: input.weight,
          ...(input.categoryId === undefined ? {} : { personal_category_id: input.categoryId }) }
          : { value: input.value, weight: input.weight, ...placement, ...details })
        .eq('id', id).eq('owner_id', session.user.id);
      query = override ? query.not('fixture_external_id', 'is', null) : query.is('fixture_external_id', null).eq('source', 'manual');
      const { data, error } = await query.select(gradeColumns).maybeSingle();
      if (error) dbError(error);
      return data === null ? null : gradeRecord.parse(data);
    },
    async deleteGrade(session: ProviderSession, id: string) {
      const { data, error } = await client(session).from('grade_entries').delete().eq('id', id)
        .eq('owner_id', session.user.id).select('id');
      if (error) dbError(error);
      return data.length === 1;
    },
  };
}

export type GradingGateway = ReturnType<typeof createGradingGateway>;
