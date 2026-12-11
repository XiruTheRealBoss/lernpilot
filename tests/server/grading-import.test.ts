import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { emptyPortalState, fixtureGrade, fixtureProfile, localFixtureAdapter, portalScopeKey,
  reconcilePortal, setFixtureGradeOverride, setFixtureProfileOverride } from '../../server/grading/portal-import.ts';
import { calculateGrading } from '../../src/modules/grades/engine.ts';
import type { PortalBatchV1 } from '../../src/shared/contracts/school-portal.ts';

const scope = portalScopeKey('math', 'term');
const first: PortalBatchV1 = {
  schemaVersion: 1, connection: 'local-fixture', revision: 1,
  subjects: [{ externalId: 'math', name: 'Mathematik' }],
  periods: [{ externalId: 'term', name: 'Fiktiver Zeitraum', startsOn: '2026-01-01', endsOn: '2026-06-30' }],
  profiles: [{ subject: 'math', period: 'term', mode: 'categories', categories: [{ externalId: 'exam', name: 'Prüfung', percent: 100 }],
    scale: { min: 0, max: 10 }, rounding: { places: 2, method: 'half-away-from-zero' }, allowProvisional: false, missingWeight: 'unknown' }],
  grades: [{ externalId: 'g1', subject: 'math', period: 'term', category: 'exam', label: 'Fiktive Note',
    kind: 'assessment', value: 6, scale: { min: 0, max: 10 }, weight: 1, recordedOn: '2026-01-15' }],
};
const initial = () => reconcilePortal(emptyPortalState(first.connection), first, randomUUID);

describe('fictitious portal reconciliation', () => {
  it('maps complete imports by external identity and repeats idempotently', async () => {
    const input = await localFixtureAdapter(first).read();
    const data = reconcilePortal(emptyPortalState(first.connection), input, randomUUID);
    const profile = fixtureProfile(data.profiles.get(scope)!);
    expect(data.subjects.size).toBe(1);
    expect(data.periods.size).toBe(1);
    expect(data.grades.size).toBe(1);
    const grade = data.grades.get('g1')!;
    expect(calculateGrading(profile.original, [{ id: grade.id, categoryId: profile.original.categories[0].id,
      scale: grade.original.value.scale!, value: grade.original.value.value, weight: grade.original.value.weight }]).average).toBe(6);
    expect(reconcilePortal(data, first, randomUUID)).toBe(data);
  });
  it('preserves unknown rules, scales and weights without guessing', () => {
    const data = reconcilePortal(emptyPortalState(first.connection), { ...first, profiles: [{
      ...first.profiles[0], scale: null, rounding: null, categories: [{ ...first.profiles[0].categories[0], percent: null }],
    }], grades: [{ ...first.grades[0], scale: null, weight: null }] }, randomUUID);
    const profile = fixtureProfile(data.profiles.get(scope)!).original;
    expect(calculateGrading(profile, []).average).toBeNull();
    expect(fixtureGrade(data.grades.get('g1')!)).toMatchObject({ value: 6, weight: null });
  });
  it('corrects originals, retains omissions and personal changes, records conflicts and restores originals', () => {
    let data = initial();
    const gradeId = data.grades.get('g1')!.id;
    const rules = fixtureProfile(data.profiles.get(scope)!).original;
    data = setFixtureGradeOverride(data, 'g1', { value: 7, weight: 2 });
    data = setFixtureProfileOverride(data, scope, { ...rules, categories: [{ ...rules.categories[0], percent: 100 }] });
    const next = reconcilePortal(data, { ...first, revision: 2, periods: [], subjects: [],
      profiles: [{ ...first.profiles[0], categories: [
        { ...first.profiles[0].categories[0], percent: 70 }, { externalId: 'project', name: 'Projekt', percent: 30 }] }],
      grades: [{ ...first.grades[0], value: 8, weight: 3 }, { ...first.grades[0], externalId: 'g2', category: 'project' }],
    }, randomUUID);
    expect(next.grades.get('g1')!.id).toBe(gradeId);
    expect(fixtureGrade(next.grades.get('g1')!)).toMatchObject({ value: 7, weight: 2, conflict: true, original: { value: 8, weight: 3 } });
    const profile = next.profiles.get(scope)!;
    expect(profile.history.map(version => version.value.categories[0].percent)).toEqual([100, 70]);
    expect(fixtureProfile(profile)).toMatchObject({ conflict: true });
    expect(fixtureProfile(profile).effective.categories).toHaveLength(2);
    const delta = reconcilePortal(next, { ...first, revision: 3, grades: [], profiles: [{ ...first.profiles[0], categories: [] }] }, randomUUID);
    expect(delta.grades.size).toBe(2);
    expect(fixtureProfile(delta.profiles.get(scope)!).original.categories).toHaveLength(2);
    expect(fixtureGrade(setFixtureGradeOverride(next, 'g1', null).grades.get('g1')!)).toMatchObject({ value: 8, weight: 3, conflict: false });
    expect(fixtureProfile(setFixtureProfileOverride(next, scope, null).profiles.get(scope)!).effective.categories[0].percent).toBe(70);
  });
  it('rejects conflicting identities, references and invalid values atomically', () => {
    const data = initial();
    for (const grades of [[first.grades[0], first.grades[0]], [{ ...first.grades[0], category: 'missing' }],
      [{ ...first.grades[0], value: 11 }], [{ ...first.grades[0], kind: 'official_total', category: null, weight: null }]]) {
      expect(() => reconcilePortal(data, { ...first, revision: 2, grades }, randomUUID)).toThrow();
      expect(data.grades.size).toBe(1);
      expect(data.revision).toBe(1);
    }
    expect(() => reconcilePortal(data, { ...first, grades: [] }, randomUUID)).toThrow(/same revision/);
  });
});
