import { describe, expect, it } from 'vitest';
import type { GradeRecord, GradingResult, GradingRules } from '../../shared/contracts/grading';
import { fitsCharts, monthLabel, monthlyAverages, overallAverage, subjectProgress, taskProgress, type SubjectProgress } from './progress';

const subjectId = '11111111-1111-4111-8111-111111111111';
const periodId = '22222222-2222-4222-8222-222222222222';
const profileId = '33333333-3333-4333-8333-333333333333';
const rules = (scale = { min: 0, max: 10 }): GradingRules => ({ mode: 'direct', categories: [], scale,
  rounding: { places: 2, method: 'half-away-from-zero' }, allowProvisional: true, missingWeight: 'equal' });

let next = 0;
const grade = (value: number | null, recordedOn: string, extra: Partial<GradeRecord> = {}): GradeRecord => ({
  id: `44444444-4444-4444-8444-${String(next++).padStart(12, '0')}`, subject_id: subjectId, period_id: periodId,
  label: 'Prova', value, scale_min: 0, scale_max: 10, weight: 1, recorded_on: recordedOn, source: 'manual',
  grading_profile_id: profileId, category_id: null, grade_kind: 'assessment', fixture_external_id: null, fixture_version: null,
  personal_value: null, personal_weight: null, personal_category_id: null, personal_basis_version: null, ...extra,
});
const result = (entries: GradeRecord[], average: number | null, scale = { min: 0, max: 10 }, state: 'complete' | 'provisional' | 'unavailable' = 'complete'): GradingResult => ({
  profiles: [{ id: profileId, subject_id: subjectId, period_id: periodId, based_on: null, origin: 'manual', external_version: null,
    rules: rules(scale), created_at: '2026-12-01T10:00:00.000Z' }],
  entries,
  calculation: { profileId, origin: 'personal', state, average, includedWeightPercent: 100, problems: [], parts: [] },
  portalOriginalCalculation: null, conflictedGradeIds: [], profileConflict: false,
});
const noProfile: GradingResult = { profiles: [], entries: [], calculation: null, portalOriginalCalculation: null, conflictedGradeIds: [], profileConflict: false };
const math = { id: subjectId, name: 'Matemática' };

describe('Fortschritt pro Fach', () => {
  it('übernimmt Durchschnitt und Zustand der Engine unverändert', () => {
    const row = subjectProgress(math, result([grade(8, '2026-03-02'), grade(null, '2026-04-01')], 8, undefined, 'provisional'), null);
    expect(row).toMatchObject({ average: 8, state: 'provisional', scale: { min: 0, max: 10 }, graded: 1, pending: 1, target: null, needed: null });
  });

  it('rechnet die nötige Note wie das Noten-Center', () => {
    const row = subjectProgress(math, result([grade(8, '2026-03-02'), grade(null, '2026-04-01')], 8), 7);
    expect(row.needed).toEqual({ status: 'needed', grade: 6, open: 1, partial: false });
  });

  it('nutzt persönliche Werte und lässt berechnete, simulierte und Gesamtnoten weg', () => {
    const row = subjectProgress(math, result([
      grade(null, '2026-03-02', { personal_value: 5 }),
      grade(9, '2026-03-03', { source: 'simulated' }),
      grade(9, '2026-03-04', { source: 'calculated' }),
      grade(9, '2026-03-05', { grade_kind: 'official_total' }),
    ], 5), null);
    expect(row).toMatchObject({ graded: 1, pending: 0 });
  });

  it('ignoriert ein Ziel außerhalb der Skala und hat ohne Profil keine Skala', () => {
    expect(subjectProgress(math, result([grade(null, '2026-03-02')], null), 11)).toMatchObject({ target: null, needed: null });
    expect(subjectProgress(math, noProfile, 7)).toMatchObject({ state: 'no_profile', average: null, scale: null, target: null, needed: null });
  });
});

const row = (average: number | null, scale: SubjectProgress['scale'] = { min: 0, max: 10 }): SubjectProgress =>
  ({ id: 'x', name: 'x', average, state: 'complete', scale, target: null, needed: null, graded: 1, pending: 0 });

describe('Gesamtdurchschnitt', () => {
  it('ist der einfache Durchschnitt der Fächer mit Durchschnitt, 0 zählt mit', () => {
    expect(overallAverage([row(8), row(0), row(null), row(7)])).toEqual({ status: 'ok', value: 5, count: 3, scale: { min: 0, max: 10 } });
  });
  it('fehlt ohne Durchschnitt und bei verschiedenen Skalen', () => {
    expect(overallAverage([])).toEqual({ status: 'none' });
    expect(overallAverage([row(null)])).toEqual({ status: 'none' });
    expect(overallAverage([row(8), row(80, { min: 0, max: 100 })])).toEqual({ status: 'mixed_scales' });
  });
});

describe('Verlauf pro Monat', () => {
  it('bildet je Kalendermonat den einfachen Durchschnitt, sortiert', () => {
    const monthly = monthlyAverages([
      result([grade(6, '2026-04-30'), grade(8, '2026-03-01'), grade(null, '2026-03-15')], 7),
      result([grade(10, '2026-03-31'), grade(0, '2026-04-01')], 5),
    ]);
    expect(monthly).toEqual({ status: 'ok', scale: { min: 0, max: 10 }, months: [
      { month: '2026-03', average: 9, count: 2 }, { month: '2026-04', average: 3, count: 2 }] });
  });
  it('fehlt ohne Noten und bei verschiedenen Skalen', () => {
    expect(monthlyAverages([])).toEqual({ status: 'none' });
    expect(monthlyAverages([result([grade(null, '2026-03-01')], null)])).toEqual({ status: 'none' });
    expect(monthlyAverages([result([grade(8, '2026-03-01'), grade(80, '2026-03-02', { scale_max: 100 })], null)])).toEqual({ status: 'mixed_scales' });
  });
});

describe('Aufgaben', () => {
  const now = new Date('2026-12-13T12:00:00.000Z');
  it('zählt erledigt, offen und überfällig', () => {
    expect(taskProgress([
      { dueAt: '2026-12-01T10:00:00.000Z', completedAt: '2026-12-02T10:00:00.000Z' },
      { dueAt: '2026-12-13T11:59:59.000Z', completedAt: null },
      { dueAt: '2026-12-13T12:00:00.000Z', completedAt: null },
      { dueAt: null, completedAt: null },
    ], now)).toEqual({ done: 1, overdue: 1, open: 2, total: 4 });
    expect(taskProgress([], now)).toEqual({ done: 0, overdue: 0, open: 0, total: 0 });
  });
});

describe('Hilfen', () => {
  it('zeichnet nur Skalen von 0 bis 10 und schreibt Monate ohne Zeitzonenverschiebung', () => {
    expect(fitsCharts({ min: 0, max: 10 })).toBe(true);
    expect(fitsCharts({ min: 1, max: 6 })).toBe(false);
    expect(monthLabel('2026-01')).toMatch(/jan/i);
    expect(monthLabel('2026-12')).toMatch(/dez/i);
  });
});
