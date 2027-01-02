import type { PlannedSession } from '../../shared/contracts/study-plan';
import { addDays, daysBetween } from './examDates';

/** Days after the first study of a topic on which it comes back. */
export const REVIEW_AFTER = [2, 7, 21] as const;
/** A plan starts at most this many days before the exam: what is studied earlier is forgotten again. */
export const PLAN_DAYS = 35;

/**
 * Spreads topics over the days from today (at most five weeks ahead) to the day before the exam.
 * - The last day is only review, of every topic.
 * - Before it every topic is studied once, in the given order and as evenly as the days allow. With time to spare the last
 *   third stays free of new topics.
 * - Studied topics come back after 2, 7 and 21 days.
 * - Topics that were already studied (`learned`) are only reviewed.
 * Empty when no day is left. With a single day left that day is the last one: review only.
 */
export function planSessions({ today, examDate, topics, learned = [] }: { today: string; examDate: string; topics: readonly string[]; learned?: readonly string[] }): PlannedSession[] {
  const days = Math.min(PLAN_DAYS, daysBetween(today, examDate)); // the day of the exam itself is not for studying
  if (days < 1 || !topics.length) return [];
  const last = days - 1;
  const start = addDays(examDate, -days);
  const byDay: PlannedSession[][] = Array.from({ length: days }, () => []);
  const put = (index: number, kind: PlannedSession['kind'], topic: string) => byDay[index].push({ day: addDays(start, index), kind, topic });

  if (last > 0) {
    const fresh = topics.filter(topic => !learned.includes(topic));
    const studied = topics.filter(topic => learned.includes(topic));
    const window = Math.min(last, Math.max(fresh.length, Math.ceil(last * 2 / 3)));
    const starts = fresh.map((topic, index) => ({ topic, on: Math.floor(index * window / fresh.length) }));
    for (const { topic, on } of starts) put(on, 'learn', topic);
    for (const { topic, on } of starts) for (const gap of REVIEW_AFTER) if (on + gap < last) put(on + gap, 'review', topic);
    studied.forEach((topic, index) => put(Math.floor(index * last / studied.length), 'review', topic));
  }
  for (const topic of topics) put(last, 'review', topic);
  return byDay.flat();
}

/** One topic per line, without empty lines and repetitions. */
export const readTopics = (text: string): string[] => text.split('\n').map(line => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
  .filter((line, index, all) => line && all.findIndex(other => other.toLowerCase() === line.toLowerCase()) === index);
