import { describe, expect, it } from 'vitest';
import { calculateGrading, type GradingInput } from './engine';
import type { GradingRules } from '../../shared/contracts/grading';

const category = (n: number, percent: number | null) => ({
  id: `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`, name: `Fiktiv ${n}`, percent,
});
const rules = (weights: (number | null)[]): GradingRules => ({
  mode: 'categories', categories: weights.map((weight, index) => category(index, weight)),
  scale: { min: 0, max: 10 }, rounding: { places: 2, method: 'half-away-from-zero' },
  allowProvisional: false, missingWeight: 'equal',
});
const entries = (...values: (number | null)[][]): GradingInput[] =>
  values.flatMap((group, index) => group.map((value, i) => ({
    id: `${index}-${i}`, categoryId: category(index, null).id, value, weight: null, scale: { min: 0, max: 10 },
  })));

describe('shared grading calculations', () => {
  it('keeps category percentages independent of the numbers of grades', () => {
    const result = calculateGrading(rules([50, 20, 30]), entries([6, 8], [8, 9, 10], [7, 8, 9, 10]));
    expect(result).toMatchObject({ state: 'complete', average: 7.85, includedWeightPercent: 100 });
    expect(result.parts.map(part => part.mean)).toEqual([7, 9, 8.5]);
  });
  it.each([
    [[100], 1], [[60, 40], 1.4], [[20, 20, 20, 40], 2.8],
  ] as const)('supports category weights %j', (weights, average) => {
    expect(calculateGrading(rules([...weights]), entries(...weights.map((_, index) => [index + 1]))).average).toBe(average);
  });
  it('supports item weights for both profile modes', () => {
    const grades = entries([6, 8]);
    grades[1].weight = 3;
    expect(calculateGrading(rules([100]), grades).average).toBe(7.5);
    expect(calculateGrading({ ...rules([]), mode: 'direct' },
      grades.map(grade => ({ ...grade, categoryId: null }))).average).toBe(7.5);
  });
  it('distinguishes empty categories, pending results, zero and an unassigned grade', () => {
    const profile = rules([50, 30, 20]);
    const grades = entries([0], [null]);
    const blocked = calculateGrading(profile, grades);
    expect(blocked).toMatchObject({ state: 'unavailable', average: null, includedWeightPercent: 50 });
    expect(blocked.parts.map(part => [part.mean, part.pending, part.entries])).toEqual([[0, 0, 1], [null, 1, 1], [null, 0, 0]]);
    expect(calculateGrading({ ...profile, allowProvisional: true }, grades)).toMatchObject({ state: 'provisional', average: 0 });
    expect(calculateGrading(profile, [...grades, ...entries([], [], [], [8])]).problems).toContain('unassigned_grade');
  });
  it('rejects incompatible scales and distinguishes unknown and invalid weights', () => {
    const grades = entries([6], [8]);
    expect(calculateGrading(rules([50, 40]), grades).problems).toContain('invalid_category_weight_sum');
    expect(calculateGrading(rules([50, null]), grades).problems).toContain('unknown_category_weight');
    expect(calculateGrading({ ...rules([50, 50]), missingWeight: 'unknown' }, grades).problems).toContain('unknown_item_weight');
    expect(calculateGrading(rules([50, 50]), [{ ...grades[0], weight: -1 }, { ...grades[1], scale: { min: 0, max: 100 } }]).problems)
      .toEqual(expect.arrayContaining(['invalid_item_weight', 'incompatible_scale']));
  });
  it.each([[1.005, 1.01], [-1.005, -1.01], [1.0049, 1], [-1.0049, -1]])('rounds decimal %s at output', (value, average) => {
    const scale = { min: -20, max: 20 };
    expect(calculateGrading({ ...rules([100]), scale }, [{ ...entries([value])[0], scale }]).average).toBe(average);
  });
  it('rejects duplicate IDs, and distinguishes a provisional direct average', () => {
    const grade = { ...entries([7])[0], categoryId: null };
    const direct = { ...rules([]), mode: 'direct' as const, allowProvisional: true };
    expect(calculateGrading(direct, [grade, grade]).problems).toContain('duplicate_grade');
    expect(calculateGrading(direct, [grade, { ...grade, id: 'pending', value: null }])).toMatchObject({ state: 'provisional', average: 7 });
  });
});
