import { calculateGrading, type GradingInput } from './engine.ts';
import { decimal, type GradingResult, type GradingRules } from '../../shared/contracts/grading.ts';

/**
 * "Precisa de": the smallest grade that, scored in every open assessment, reaches the student's own target.
 * Pure functions on top of the unchanged grading engine; nothing is stored or sent.
 * Background: docs/grades/GRADING_CALCULATIONS.md, section "Nötige Note".
 */

const UNITS = 10_000; // API grades carry at most four decimal places.
const toUnits = (value: number) => Math.round(value * UNITS);

/** Which steps a school allows is not confirmed. Rounding up to 0.1 keeps the shown grade sufficient. */
export const GRADE_STEP = 0.1;

export interface NeededBase {
  rules: GradingRules;
  entries: readonly GradingInput[];
}

/** Rebuilds the engine input the same way server/grading/gateway.ts does for the personal calculation. */
export function neededBase(result: GradingResult): NeededBase | null {
  const profile = result.profiles.find(row => row.id === result.calculation?.profileId);
  if (!profile?.rules) return null;
  return {
    rules: profile.rules,
    entries: result.entries
      .filter(row => row.grade_kind === 'assessment' && (row.source === 'manual' || row.source === 'imported'))
      .map(row => ({
        id: row.id, categoryId: row.category_id, scale: { min: row.scale_min, max: row.scale_max },
        value: row.personal_value ?? row.value, weight: row.personal_weight ?? row.weight,
      })),
  };
}

export const isTarget = (value: number, scale: GradingRules['scale']): boolean =>
  scale !== null && decimal.safeParse(value).success && value >= scale.min && value <= scale.max;

export type NeededGrade =
  /** No open assessment and the target not reached, or a category still has none and the profile forbids provisional averages. */
  | { status: 'missing_assessment' }
  /** The profile or an assessment is incomplete; the engine names the reasons. */
  | { status: 'incomplete'; problems: string[] }
  /** No open assessment, but the current average already reaches the target. Later assessments can still change it. */
  | { status: 'reached'; partial: true }
  /** partial: a category without any assessment is left out, so later assessments can still change the answer. */
  | { status: 'guaranteed'; open: number; partial: boolean }
  | { status: 'needed'; grade: number; open: number; partial: boolean }
  | { status: 'impossible'; bestAverage: number; open: number; partial: boolean };

export function neededGrade({ rules, entries }: NeededBase, target: number, step = GRADE_STEP): NeededGrade {
  const { scale } = rules;
  if (!scale || !isTarget(target, scale)) return { status: 'incomplete', problems: ['incomplete_profile'] };
  const open = entries.filter(entry => entry.value === null).length;
  if (!open) {
    const { average } = calculateGrading(rules, entries);
    return average !== null && average >= target ? { status: 'reached', partial: true } : { status: 'missing_assessment' };
  }

  const evaluate = (value: number) =>
    calculateGrading(rules, entries.map(entry => entry.value === null ? { ...entry, value } : entry));
  const min = toUnits(scale.min);
  const max = toUnits(scale.max);
  const stepUnits = toUnits(step);
  const first = Math.floor(min / stepUnits);
  const last = Math.ceil(max / stepUnits) - first;
  // Multiples of the step; the limits of the scale always count, even off that grid.
  const gradeAt = (index: number) => Math.max(min, Math.min((first + index) * stepUnits, max)) / UNITS;

  const top = evaluate(scale.max);
  if (top.average === null) {
    return top.problems.length ? { status: 'incomplete', problems: top.problems } : { status: 'missing_assessment' };
  }
  const partial = top.state === 'provisional';
  const reaches = (index: number) => (evaluate(gradeAt(index)).average as number) >= target;
  if (reaches(0)) return { status: 'guaranteed', open, partial };
  if (top.average < target) return { status: 'impossible', bestAverage: top.average, open, partial };
  // Raising the common grade never lowers the average, so the first sufficient grade can be bisected.
  let low = 0;
  let high = last;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (reaches(middle)) high = middle; else low = middle;
  }
  return { status: 'needed', grade: gradeAt(high), open, partial };
}
