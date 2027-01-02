import { z } from 'zod';
import { uuidSchema } from './core.ts';
import { examDate } from './exams.ts';

export const MAX_TOPICS = 30;
export const MAX_TOPIC_LENGTH = 120;
const kind = z.enum(['learn', 'review']);
const topic = z.string().trim().min(1).max(MAX_TOPIC_LENGTH);
/** Every topic is sent once and named by its place in the list, so the longest plan fits the 20 KB a request may have.
 * A topic has at most one learning day, three reviews and the last day. */
export const saveStudyPlan = z.strictObject({
  topics: z.array(topic).max(MAX_TOPICS),
  sessions: z.array(z.strictObject({ day: examDate, kind, topic: z.number().int().min(0).max(MAX_TOPICS - 1) })).max(MAX_TOPICS * 5),
}).refine(plan => plan.sessions.every(item => item.topic < plan.topics.length), 'Unknown topic.');
export const tickStudySession = z.strictObject({ done: z.boolean() });
export const studySession = z.strictObject({ id: uuidSchema, day: examDate, kind, topic, done: z.boolean() });
export const studyPlan = z.strictObject({ sessions: z.array(studySession).max(1000) });

export type StudySession = z.infer<typeof studySession>;
export type PlannedSession = Pick<StudySession, 'day' | 'kind' | 'topic'>;
export type SaveStudyPlan = z.infer<typeof saveStudyPlan>;
export const packPlan = (sessions: readonly PlannedSession[]): SaveStudyPlan => {
  const topics = [...new Set(sessions.map(item => item.topic))];
  return { topics, sessions: sessions.map(item => ({ day: item.day, kind: item.kind, topic: topics.indexOf(item.topic) })) };
};
export const unpackPlan = ({ topics, sessions }: SaveStudyPlan): PlannedSession[] => sessions.map(item => ({ ...item, topic: topics[item.topic] }));
