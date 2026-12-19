import { calculateGrading, type GradingInput } from './engine.ts';
import { decimal, gradeWeight, type GradingResult, type GradingRules } from '../../shared/contracts/grading.ts';

/**
 * Non-binding "what if" simulation on top of the unchanged configured grading engine.
 * Pure functions only: no network, no storage, no mutation of the inputs. Results are
 * hypothetical and based on school rules that are not officially confirmed.
 * Mathematical background: docs/grades/GRADING_CALCULATIONS.md, section "Simulation".
 */

const UNITS = 10_000; // API grades carry at most four decimal places.

export type Calculation = ReturnType<typeof calculateGrading>;

export interface SimulationBase {
  profileId: string;
  rules: GradingRules;
  /** Real assessments, mapped exactly as the server maps them for the personal calculation. */
  entries: readonly GradingInput[];
}

export interface HypotheticalGrade {
  id: string;
  categoryId: string | null;
  /** null only counts when the profile sets missingWeight: equal. */
  weight: number | null;
  /** null keeps the hypothetical assessment open. */
  value: number | null;
}

export interface Scenario {
  /** Hypothetical values for real assessments that are still open (value null), by grade id. */
  pending: Readonly<Record<string, number | null>>;
  /** Assessments that do not exist yet. */
  extra: readonly HypotheticalGrade[];
}

export type ScenarioProblem = 'no_scale' | 'unknown_pending' | 'duplicate_id' | 'invalid_value' | 'invalid_weight' | 'unknown_category';

export const emptyScenario: Scenario = Object.freeze({ pending: Object.freeze({}), extra: Object.freeze([]) as readonly HypotheticalGrade[] });

/**
 * Rebuilds the engine input from an API result the same way server/grading/gateway.ts does:
 * the manual profile with rules wins over the portal profile, only assessments from manual or
 * imported sources count, and personal corrections replace the original value and weight.
 */
export function simulationBase(result: GradingResult): SimulationBase | null {
  const imported = result.profiles.find(profile => profile.origin === 'portal_fixture');
  const manual = result.profiles.find(profile => profile.origin === 'manual' && profile.rules !== null);
  const profile = manual ?? imported;
  if (!profile?.rules || !result.calculation || result.calculation.profileId !== profile.id) return null;
  const entries = result.entries
    .filter(row => row.grade_kind === 'assessment' && (row.source === 'manual' || row.source === 'imported'))
    .map((row): GradingInput => ({
      id: row.id, categoryId: row.category_id, scale: { min: row.scale_min, max: row.scale_max },
      value: row.personal_value ?? row.value, weight: row.personal_weight ?? row.weight,
    }));
  return { profileId: profile.id, rules: profile.rules, entries };
}

const isGrade = (value: number, scale: { min: number; max: number }) =>
  decimal.safeParse(value).success && value >= scale.min && value <= scale.max;

function scenarioInputs(base: SimulationBase, scenario: Scenario): { inputs: GradingInput[]; problems: ScenarioProblem[] } {
  const problems = new Set<ScenarioProblem>();
  const { rules } = base;
  const inputs = base.entries.map(entry => {
    if (!Object.prototype.hasOwnProperty.call(scenario.pending, entry.id)) return { ...entry, scale: { ...entry.scale } };
    const value = scenario.pending[entry.id];
    if (value !== null && !isGrade(value, entry.scale)) problems.add('invalid_value');
    return { ...entry, scale: { ...entry.scale }, value };
  });
  const pendingIds = new Set(base.entries.filter(entry => entry.value === null).map(entry => entry.id));
  if (Object.keys(scenario.pending).some(id => !pendingIds.has(id))) problems.add('unknown_pending');
  const ids = new Set(base.entries.map(entry => entry.id));
  for (const grade of scenario.extra) {
    if (ids.has(grade.id)) problems.add('duplicate_id');
    ids.add(grade.id);
    if (!rules.scale) { problems.add('no_scale'); continue; }
    if (grade.value !== null && !isGrade(grade.value, rules.scale)) problems.add('invalid_value');
    if (grade.weight !== null && !gradeWeight.safeParse(grade.weight).success) problems.add('invalid_weight');
    const known = rules.mode === 'categories' ? rules.categories.some(c => c.id === grade.categoryId) : grade.categoryId === null;
    if (!known) problems.add('unknown_category');
    inputs.push({ id: grade.id, categoryId: grade.categoryId, value: grade.value, weight: grade.weight, scale: { ...rules.scale } });
  }
  return { inputs, problems: [...problems] };
}

const calculate = (base: SimulationBase, inputs: readonly GradingInput[]) => calculateGrading(base.rules, inputs);
const toUnits = (value: number) => Math.round(value * UNITS);

export interface SimulationResult {
  origin: 'simulated';
  /** Real data only. */
  current: Calculation;
  /** Real data plus every hypothetical grade of the scenario. Null when the scenario is invalid. */
  simulated: Calculation | null;
  /** simulated.average − current.average, when both exist. */
  delta: number | null;
  problems: ScenarioProblem[];
}

export function simulateGrading(base: SimulationBase, scenario: Scenario): SimulationResult {
  const current = calculate(base, base.entries);
  const { inputs, problems } = scenarioInputs(base, scenario);
  const simulated = problems.length ? null : calculate(base, inputs);
  const delta = simulated?.average != null && current.average != null
    ? (toUnits(simulated.average) - toUnits(current.average)) / UNITS : null;
  return { origin: 'simulated', current, simulated, delta, problems };
}

export type Slot = { kind: 'pending'; id: string } | { kind: 'extra'; id: string };

export type RequirementProblem = ScenarioProblem | 'unknown_slot' | 'invalid_target' | 'invalid_step';
/** other_pending: without allowProvisional, other open or empty parts block the average until they are filled hypothetically. */

export type Requirement =
  | { status: 'invalid'; problems: RequirementProblem[] }
  | { status: 'unavailable'; problems: (string | 'other_pending')[]; currentAverage: number | null; scenarioAverage: number | null }
  | { status: 'reached'; grade: number; average: number; provisional: boolean; currentAverage: number | null; scenarioAverage: number | null }
  | { status: 'required'; grade: number; average: number; belowGrade: number; belowAverage: number; provisional: boolean; currentAverage: number | null; scenarioAverage: number | null }
  | { status: 'impossible'; bestGrade: number; bestAverage: number; provisional: boolean; currentAverage: number | null; scenarioAverage: number | null };

/**
 * Smallest grade on the grid min, min+step, … for one slot so that the rounded average
 * reaches the target, with every other hypothetical grade of the scenario held fixed.
 * The engine is evaluated for each candidate; correctness only needs monotonicity.
 */
export function requiredGrade(base: SimulationBase, scenario: Scenario, slot: Slot, target: number, step = 1 / UNITS): Requirement {
  const problems: RequirementProblem[] = [];
  const pendingEntry = slot.kind === 'pending' ? base.entries.find(entry => entry.id === slot.id && entry.value === null) : undefined;
  const extra = slot.kind === 'extra' ? scenario.extra.find(grade => grade.id === slot.id) : undefined;
  const scale = pendingEntry?.scale ?? (extra ? base.rules.scale : null);
  // The average is on the profile scale; the slot scale only bounds the candidate grades.
  const targetScale = base.rules.scale ?? scale;
  if (!pendingEntry && !extra) problems.push('unknown_slot');
  if (slot.kind === 'extra' && extra && !base.rules.scale) problems.push('no_scale');
  if (!(decimal.safeParse(target).success && (!targetScale || (target >= targetScale.min && target <= targetScale.max)))) problems.push('invalid_target');
  const stepUnits = Math.round(step * UNITS);
  if (!(Number.isFinite(step) && step > 0 && stepUnits >= 1 && Math.abs(step * UNITS - stepUnits) < 1e-9)) problems.push('invalid_step');
  if (problems.length || !scale) return { status: 'invalid', problems: problems.length ? problems : ['unknown_slot'] };

  const withSlot = (value: number | null): Scenario => slot.kind === 'pending'
    ? { pending: { ...scenario.pending, [slot.id]: value }, extra: scenario.extra }
    : { pending: scenario.pending, extra: scenario.extra.map(grade => grade.id === slot.id ? { ...grade, value } : grade) };

  const current = calculate(base, base.entries).average;
  const open = scenarioInputs(base, withSlot(null));
  if (open.problems.length) return { status: 'invalid', problems: open.problems };
  const scenarioAverage = calculate(base, open.inputs).average;

  const minUnits = toUnits(scale.min);
  const count = Math.floor((toUnits(scale.max) - minUnits) / stepUnits);
  const gradeAt = (k: number) => (minUnits + k * stepUnits) / UNITS;
  const evaluate = (k: number) => calculate(base, scenarioInputs(base, withSlot(gradeAt(k))).inputs);

  const top = evaluate(count);
  if (top.average === null) return { status: 'unavailable', problems: top.problems.length ? top.problems : ['other_pending'], currentAverage: current, scenarioAverage };
  const provisional = top.state === 'provisional';
  const bottom = evaluate(0);
  if (bottom.average !== null && bottom.average >= target) {
    return { status: 'reached', grade: gradeAt(0), average: bottom.average, provisional, currentAverage: current, scenarioAverage };
  }
  if (top.average < target) {
    return { status: 'impossible', bestGrade: gradeAt(count), bestAverage: top.average, provisional, currentAverage: current, scenarioAverage };
  }
  let low = 0; // fails
  let high = count; // reaches
  while (high - low > 1) {
    const mid = low + Math.floor((high - low) / 2);
    const average = evaluate(mid).average;
    if (average !== null && average >= target) high = mid; else low = mid;
  }
  const reached = evaluate(high).average as number;
  const below = evaluate(high - 1).average as number;
  return { status: 'required', grade: gradeAt(high), average: reached, belowGrade: gradeAt(high - 1), belowAverage: below,
    provisional, currentAverage: current, scenarioAverage };
}
