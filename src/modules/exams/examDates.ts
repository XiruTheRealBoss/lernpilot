/**
 * Plain school dates for the account's exams ("YYYY-MM-DD", no time, no time zone).
 * All arithmetic runs on UTC midnights so daylight saving never shifts a day.
 * Background: docs/analytics/EXAMS.md.
 */

import { locale, t } from '../../i18n';

export interface DatedExam { id: string; title: string; scheduledOn: string; subjectId: string | null }

const DAY = 86_400_000;
const toTime = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
const fromTime = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Today in the student's own (browser) calendar, not in UTC. */
export function localToday(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const daysBetween = (from: string, to: string) => Math.round((toTime(to) - toTime(from)) / DAY);
export const addDays = (date: string, days: number) => fromTime(toTime(date) + days * DAY);

/** "Hoje", "Amanhã", "Faltam 5 dias", "Ontem", "Há 3 dias". */
export function countdown(date: string, today: string): string {
  const days = daysBetween(today, date);
  if (days === 0) return t('Hoje');
  if (days === 1) return t('Amanhã');
  if (days === -1) return t('Ontem');
  return days > 0 ? t('Faltam {n} dias', { n: days }) : t('Há {n} dias', { n: -days });
}

/** "15/03" for lists and chart axes; the year is added only when it differs from today's. */
export function shortDate(date: string, today?: string): string {
  return new Date(toTime(date)).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', timeZone: 'UTC',
    ...(today && today.slice(0, 4) !== date.slice(0, 4) ? { year: 'numeric' as const } : {}) });
}

/** Upcoming (today included) soonest first; past ones most recent first. Ties keep a stable title order. */
export function splitExams<T extends DatedExam>(exams: readonly T[], today: string): { upcoming: T[]; past: T[] } {
  const byDate = (a: T, b: T) => a.scheduledOn.localeCompare(b.scheduledOn) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
  return {
    upcoming: exams.filter(exam => exam.scheduledOn >= today).sort(byDate),
    past: exams.filter(exam => exam.scheduledOn < today).sort((a, b) => byDate(b, a)),
  };
}

/** Monday of the week that contains the date (ISO weeks start on Monday). */
export function weekStart(date: string): string {
  const weekday = (new Date(toTime(date)).getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
  return addDays(date, -weekday);
}

export interface ExamWeek { start: string; end: string; count: number }

/**
 * "Provas por semana": exams in the current week and the following ones, Monday to Sunday.
 * Days already past in the current week do not count, so the first column never shows done exams.
 */
export function examsPerWeek(exams: readonly DatedExam[], today: string, weeks = 8): ExamWeek[] {
  const first = weekStart(today);
  return Array.from({ length: weeks }, (_, index) => {
    const start = addDays(first, index * 7);
    const end = addDays(start, 6);
    const from = index === 0 ? today : start;
    return { start, end, count: exams.filter(exam => exam.scheduledOn >= from && exam.scheduledOn <= end).length };
  });
}
