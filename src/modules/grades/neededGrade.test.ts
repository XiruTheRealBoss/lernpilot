import { describe, expect, it } from 'vitest';
import { calculateGrading, type GradingInput } from './engine';
import { neededGrade, type NeededBase } from './neededGrade';
import type { GradingRules } from '../../shared/contracts/grading';

const exams = '11111111-1111-4111-8111-111111111111';
const work = '22222222-2222-4222-8222-222222222222';
const scale = { min: 0, max: 10 };
const direct: GradingRules = { mode: 'direct', categories: [], scale, rounding: { places: 2, method: 'half-away-from-zero' },
  allowProvisional: true, missingWeight: 'equal' };
const categories: GradingRules = { ...direct, mode: 'categories',
  categories: [{ id: exams, name: 'Provas', percent: 60 }, { id: work, name: 'Trabalhos', percent: 40 }] };
const grade = (id: string, value: number | null, weight: number | null = 1, categoryId: string | null = null): GradingInput =>
  ({ id, value, weight, categoryId, scale });
const base = (rules: GradingRules, ...entries: GradingInput[]): NeededBase => ({ rules, entries });
const averageWith = ({ rules, entries }: NeededBase, value: number) =>
  calculateGrading(rules, entries.map(entry => entry.value === null ? { ...entry, value } : entry)).average!;

describe('nötige Note', () => {
  it('rechnet für eine offene Prüfung', () => {
    expect(neededGrade(base(direct, grade('a', 8), grade('b', null)), 7))
      .toEqual({ status: 'needed', grade: 6, open: 1, partial: false });
    // Doppeltes Gewicht: (8 + 2x) / 3 = 7
    expect(neededGrade(base(direct, grade('a', 8), grade('b', null, 2)), 7))
      .toEqual({ status: 'needed', grade: 6.5, open: 1, partial: false });
  });

  it('nimmt in allen offenen Prüfungen dieselbe Note an', () => {
    const input = base(categories, grade('a', 6, 1, exams), grade('b', null, 1, exams), grade('c', null, 1, work));
    // 0,6·(6 + x)/2 + 0,4·x = 7  →  x = 7,428…, aufgerundet 7,5
    expect(neededGrade(input, 7)).toEqual({ status: 'needed', grade: 7.5, open: 2, partial: false });
  });

  it('rundet auf, sodass die Note reicht und ein Schritt weniger nicht', () => {
    for (let value = 0; value <= 10; value += 0.7) {
      for (let target = 0; target <= 10; target += 0.3) {
        const goal = Number(target.toFixed(1));
        const input = base(direct, grade('a', Number(value.toFixed(1)), 3), grade('b', null, 2), grade('c', null, 1));
        const result = neededGrade(input, goal);
        if (result.status === 'needed') {
          expect(averageWith(input, result.grade)).toBeGreaterThanOrEqual(goal);
          expect(averageWith(input, Number((result.grade - 0.1).toFixed(1)))).toBeLessThan(goal);
        } else if (result.status === 'guaranteed') expect(averageWith(input, 0)).toBeGreaterThanOrEqual(goal);
        else expect(averageWith(input, 10)).toBeLessThan(goal);
      }
    }
  });

  it('erkennt ein sicheres und ein unerreichbares Ziel', () => {
    expect(neededGrade(base(direct, grade('a', 10), grade('b', null)), 5)).toEqual({ status: 'guaranteed', open: 1, partial: false });
    expect(neededGrade(base(direct, grade('a', 2), grade('b', null)), 7))
      .toEqual({ status: 'impossible', bestAverage: 6, open: 1, partial: false });
  });

  it('akzeptiert die Grenzen der Skala, auch neben dem Raster', () => {
    expect(neededGrade(base(direct, grade('a', null)), 10)).toMatchObject({ status: 'needed', grade: 10 });
    expect(neededGrade(base(direct, grade('a', null)), 0)).toMatchObject({ status: 'guaranteed' });
    const odd = { min: 0, max: 4.25 };
    const rules = { ...direct, scale: odd };
    expect(neededGrade(base(rules, { ...grade('a', null), scale: odd }), 4.25)).toMatchObject({ status: 'needed', grade: 4.25 });
    const low = { min: 0.25, max: 10 };
    expect(neededGrade(base({ ...direct, scale: low }, { ...grade('a', null), scale: low }), 7.02)).toMatchObject({ status: 'needed', grade: 7.1 });
    expect(neededGrade(base(rules, { ...grade('a', null), scale: odd }), 5)).toMatchObject({ status: 'incomplete' });
  });

  it('verlangt eine eingetragene offene Prüfung', () => {
    expect(neededGrade(base(direct), 7)).toEqual({ status: 'missing_assessment' });
    expect(neededGrade(base(direct, grade('a', 6)), 7)).toEqual({ status: 'missing_assessment' });
    // Kategorie ohne Prüfung und kein vorläufiger Durchschnitt erlaubt
    expect(neededGrade(base({ ...categories, allowProvisional: false }, grade('a', null, 1, exams)), 7))
      .toEqual({ status: 'missing_assessment' });
  });

  it('meldet ein erreichtes Ziel auch ohne offene Prüfung', () => {
    expect(neededGrade(base(direct, grade('a', 8)), 7)).toEqual({ status: 'reached', partial: true });
    expect(neededGrade(base(direct, grade('a', 7)), 7)).toEqual({ status: 'reached', partial: true });
    expect(neededGrade(base(categories, grade('a', 8, 1, exams)), 7)).toEqual({ status: 'reached', partial: true });
    // Ohne vorläufigen Durchschnitt gibt es keinen Wert zum Vergleichen
    expect(neededGrade(base({ ...categories, allowProvisional: false }, grade('a', 8, 1, exams)), 7))
      .toEqual({ status: 'missing_assessment' });
  });

  it('kennzeichnet eine Kategorie ohne Prüfung als Teilaussage', () => {
    expect(neededGrade(base(categories, grade('a', null, 1, exams)), 7)).toMatchObject({ status: 'needed', grade: 7, partial: true });
  });

  it('nennt fehlende Angaben statt einer Zahl', () => {
    expect(neededGrade(base({ ...direct, missingWeight: 'unknown' }, grade('a', 8), grade('b', null, null)), 7))
      .toEqual({ status: 'incomplete', problems: ['unknown_item_weight'] });
    expect(neededGrade(base(categories, grade('a', null)), 7)).toEqual({ status: 'incomplete', problems: ['unassigned_grade'] });
    expect(neededGrade(base({ ...direct, scale: null }, grade('a', null)), 7)).toMatchObject({ status: 'incomplete' });
    expect(neededGrade(base(direct, grade('a', null)), Number.NaN)).toMatchObject({ status: 'incomplete' });
  });

  it('verändert die echten Einträge nicht', () => {
    const input = base(direct, grade('a', 8), grade('b', null));
    const before = structuredClone(input);
    neededGrade(input, 7);
    expect(input).toEqual(before);
  });
});
