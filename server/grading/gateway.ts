import type { SupabaseClient } from '@supabase/supabase-js';
import { calculateGrading, type GradingInput } from '../../src/modules/grades/engine.ts';
import { gradeRecord, gradingProfileRecord, gradingSnapshot,
  type EditGrade, type GradeRecord, type GradeScope, type NewGrade, type SaveGradingProfile } from '../../src/shared/contracts/grading.ts';
import type { ProviderSession } from '../types.ts';
import { ApiError, unavailable } from '../errors.ts';

const profileColumns = 'id,subject_id,period_id,based_on,origin,external_version,rules,created_at';
const gradeColumns = 'id,subject_id,period_id,label,value,scale_min,scale_max,weight,recorded_on,source,grading_profile_id,category_id,grade_kind,fixture_external_id,fixture_version,personal_value,personal_weight,personal_basis_version';

function dbError(error: { code?: string }): never {
  if (error.code === '23505') throw new ApiError(409, 'GRADE_CONFLICT', 'Das Bewertungsprofil wurde bereits geändert.');
  if (['23503', '23514', '22007', '22008', '22P02', '22003'].includes(error.code ?? '')) {
    throw new ApiError(400, 'INVALID_GRADING_REFERENCE', 'Notenwerte oder Zuordnungen sind ungültig.');
  }
  if (error.code === '42501') throw new ApiError(403, 'ACCESS_DENIED', 'Dieser Zugriff ist nicht erlaubt.');
  throw unavailable();
}

function assessment(row: GradeRecord, personal: boolean): GradingInput {
  return { id: row.id, categoryId: row.category_id, scale: { min: row.scale_min, max: row.scale_max },
    value: personal ? row.personal_value ?? row.value : row.value,
    weight: personal ? row.personal_weight ?? row.weight : row.weight };
}

export function createGradingGateway(client: (session: ProviderSession) => SupabaseClient) {
  return {
    async read(session: ProviderSession, scope: GradeScope & { profileId?: string }) {
      const response = await client(session).rpc('read_grading_scope', {
        target_subject: scope.subjectId, target_period: scope.periodId, wanted_profile: scope.profileId ?? null,
      });
      if (response.error) dbError(response.error);
      if (response.data === null) return null;
      const data = gradingSnapshot.parse(response.data);
      if (scope.profileId && !data.profiles.length) return null;
      if (data.entries.length > 1000) throw new ApiError(422, 'GRADING_SCOPE_TOO_LARGE', 'Dieser Zeitraum enthält zu viele Noten für eine vollständige Berechnung.');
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
          row.personal_value !== null || row.personal_weight !== null) ? 'personal' as const : 'calculated' as const,
        ...calculateGrading(profile.rules, assessments.map(row => assessment(row, true))),
      } : null, portalOriginalCalculation: importedProfile?.rules ? {
        profileId: importedProfile.id,
        origin: 'calculated' as const,
        ...calculateGrading(importedProfile.rules,
          assessments.filter(row => row.fixture_external_id !== null).map(row => assessment(row, false))),
      } : null };
    },
    async saveProfile(session: ProviderSession, input: SaveGradingProfile) {
      const { data, error } = await client(session).from('grading_profiles').insert({
        owner_id: session.user.id, subject_id: input.subjectId, period_id: input.periodId, rules: input.rules, based_on: input.basedOn,
      }).select(profileColumns).single();
      if (error) dbError(error);
      return gradingProfileRecord.parse(data);
    },
    async saveGrade(session: ProviderSession, input: NewGrade) {
      const { data, error } = await client(session).from('grade_entries').insert({
        owner_id: session.user.id, subject_id: input.subjectId, period_id: input.periodId, label: input.label,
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
      let query = client(session).from('grade_entries')
        .update(override ? { personal_value: input.value, personal_weight: input.weight } : { value: input.value, weight: input.weight, ...placement })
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
