import { locale } from '../../i18n';
import { subjectName } from '../../i18n/subjects';
import type { GradingResult, GradeRecord } from '../../shared/contracts/grading.ts';
import { isTarget, neededBase, neededGrade, type NeededGrade } from '../grades/neededGrade.ts';

/**
 * "Meu progresso": pure summaries of data the account already has. No network, no storage, no AI.
 * Every average comes from the unchanged grading engine or is a plainly named simple mean.
 * Background: docs/analytics/PROGRESS.md.
 */

export interface Scale { min: number; max: number }

export interface SubjectProgress {
  id: string;
  name: string;
  /** The engine's personal average, taken over unchanged. */
  average: number | null;
  state: 'complete' | 'provisional' | 'unavailable' | 'no_profile';
  /** Scale of the calculation profile; null without a usable profile. */
  scale: Scale | null;
  /** The saved target, or null when none is saved or it no longer fits the scale. */
  target: number | null;
  needed: NeededGrade | null;
  graded: number;
  pending: number;
}

export type Overall =
  | { status: 'ok'; value: number; count: number; scale: Scale }
  | { status: 'none' }
  | { status: 'mixed_scales' };

export type Monthly =
  | { status: 'ok'; scale: Scale; months: { month: string; average: number; count: number }[] }
  | { status: 'none' }
  | { status: 'mixed_scales' };

export interface TaskProgress { done: number; open: number; overdue: number; total: number }

/** Same selection as the needed-grade calculation: own or imported assessments, personal values first. */
const realAssessments = (entries: readonly GradeRecord[]) => entries
  .filter(row => row.grade_kind === 'assessment' && (row.source === 'manual' || row.source === 'imported'))
  .map(row => ({ row, value: row.personal_value ?? row.value }));

const sameScale = (a: Scale, b: Scale) => a.min === b.min && a.max === b.max;

export function subjectProgress(subject: { id: string; name: string }, result: GradingResult, savedTarget: number | null): SubjectProgress {
  const calculation = result.calculation;
  const base = neededBase(result);
  const scale = base?.rules.scale ?? null;
  const target = savedTarget !== null && scale && isTarget(savedTarget, scale) ? savedTarget : null;
  const assessments = realAssessments(result.entries);
  return {
    id: subject.id,
    name: subjectName(subject.name),
    average: calculation?.average ?? null,
    state: calculation?.state ?? 'no_profile',
    scale: scale ? { min: scale.min, max: scale.max } : null,
    target,
    needed: base && target !== null ? neededGrade(base, target) : null,
    graded: assessments.filter(({ value }) => value !== null).length,
    pending: assessments.filter(({ value }) => value === null).length,
  };
}

/** Simple mean of the subject averages. Only shown when every averaged subject uses the same scale. */
export function overallAverage(subjects: readonly SubjectProgress[]): Overall {
  const averaged = subjects.filter((row): row is SubjectProgress & { average: number; scale: Scale } =>
    row.average !== null && row.scale !== null);
  if (!averaged.length) return { status: 'none' };
  const scale = averaged[0].scale;
  if (averaged.some(row => !sameScale(row.scale, scale))) return { status: 'mixed_scales' };
  return { status: 'ok', value: averaged.reduce((sum, row) => sum + row.average, 0) / averaged.length, count: averaged.length, scale };
}

/**
 * Simple mean of the grades recorded in each calendar month, across all subjects of the period.
 * Weights and categories are deliberately ignored; the page says so.
 */
export function monthlyAverages(results: readonly GradingResult[]): Monthly {
  const grades = results.flatMap(result => realAssessments(result.entries))
    .filter((grade): grade is { row: GradeRecord; value: number } => grade.value !== null);
  if (!grades.length) return { status: 'none' };
  const scale = { min: grades[0].row.scale_min, max: grades[0].row.scale_max };
  if (grades.some(({ row }) => !sameScale({ min: row.scale_min, max: row.scale_max }, scale))) return { status: 'mixed_scales' };
  const buckets = new Map<string, number[]>();
  for (const { row, value } of grades) {
    const month = row.recorded_on.slice(0, 7);
    buckets.set(month, [...(buckets.get(month) ?? []), value]);
  }
  const months = [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([month, values]) => ({ month, average: values.reduce((sum, value) => sum + value, 0) / values.length, count: values.length }));
  return { status: 'ok', scale, months };
}

/** Overdue: a due time in the past and not completed. Tasks without a due time are never overdue. */
export function taskProgress(tasks: readonly { dueAt: string | null; completedAt: string | null }[], now: Date): TaskProgress {
  let done = 0, overdue = 0;
  for (const task of tasks) {
    if (task.completedAt !== null) done += 1;
    else if (task.dueAt !== null && Date.parse(task.dueAt) < now.getTime()) overdue += 1;
  }
  return { done, overdue, open: tasks.length - done - overdue, total: tasks.length };
}

/** The shared charts draw a fixed 0 to 10 axis; any other scale is shown as a table only. */
export const fitsCharts = (scale: Scale) => scale.min === 0 && scale.max === 10;

const monthFormat = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { ...options, timeZone: 'UTC' });
/** "2026-03" as "mar. de 2026"; UTC keeps the calendar month from shifting. */
export const monthLabel = (month: string) => {
  const [year, index] = month.split('-').map(Number);
  return monthFormat({ month: 'short', year: 'numeric' }).format(new Date(Date.UTC(year, index - 1, 1)));
};
/** "mar. 26", for under a chart. */
export const shortMonth = (month: string) => {
  const [year, index] = month.split('-').map(Number);
  return `${monthFormat({ month: 'short' }).format(new Date(Date.UTC(year, index - 1, 1)))} ${String(year).slice(2)}`;
};
