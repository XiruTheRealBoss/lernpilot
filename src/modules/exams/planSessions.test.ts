import { describe, expect, it } from 'vitest';
import { MAX_TOPICS, MAX_TOPIC_LENGTH, packPlan, saveStudyPlan, unpackPlan } from '../../shared/contracts/study-plan';
import { addDays } from './examDates';
import { PLAN_DAYS, planSessions, readTopics } from './planSessions';

const today = '2027-03-01';
const topics = (count: number) => Array.from({ length: count }, (_, index) => `Tema ${index + 1}`);
const plan = (days: number, count: number, learned: string[] = []) => planSessions({ today, examDate: addDays(today, days), topics: topics(count), learned });

describe('study plan', () => {
  it('spreads the topics, repeats them and keeps the last day for review', () => {
    expect(plan(7, 3).map(({ day, kind, topic }) => `${day.slice(8)} ${kind} ${topic.slice(5)}`)).toEqual([
      '01 learn 1', '02 learn 2', '03 learn 3', '03 review 1', '04 review 2', '05 review 3', '07 review 1', '07 review 2', '07 review 3']);
  });

  it('holds for every combination of days and topics', () => {
    for (let days = 1; days <= 70; days++) for (let count = 1; count <= MAX_TOPICS; count++) {
      const sessions = plan(days, count);
      const last = addDays(today, days - 1);
      const label = `${days} days, ${count} topics`;
      expect(saveStudyPlan.safeParse(packPlan(sessions)).success, label).toBe(true);
      expect(sessions.every(item => item.day >= today && item.day <= last), label).toBe(true);
      expect(sessions.map(item => item.day), label).toEqual(sessions.map(item => item.day).sort());
      expect(sessions.filter(item => item.day === last).map(item => `${item.kind} ${item.topic}`), label).toEqual(topics(count).map(topic => `review ${topic}`));
      const learn = sessions.filter(item => item.kind === 'learn');
      expect(learn.map(item => item.topic), label).toEqual(days > 1 ? topics(count) : []);
      // evenly: no day has more than one new topic above another day that has any
      const load = [...new Set(learn.map(item => item.day))].map(day => learn.filter(item => item.day === day).length);
      if (load.length) expect(Math.max(...load) - Math.min(...load), label).toBeLessThanOrEqual(1);
      // no topic twice on one day
      expect(new Set(sessions.map(item => item.day + item.topic)).size, label).toBe(sessions.length);
    }
  });

  it('fits into one request at its longest, and comes out as it went in', () => {
    const long = topics(MAX_TOPICS).map(topic => topic.padEnd(MAX_TOPIC_LENGTH, 'ã'));
    const sessions = planSessions({ today, examDate: addDays(today, 70), topics: long });
    expect(new TextEncoder().encode(JSON.stringify(packPlan(sessions))).length).toBeLessThan(20 * 1024);
    expect(unpackPlan(packPlan(sessions))).toEqual(sessions);
  });

  it('has nothing to offer on the day of the exam or without topics', () => {
    expect(plan(0, 3)).toEqual([]); expect(plan(-2, 3)).toEqual([]); expect(plan(5, 0)).toEqual([]);
  });

  it('waits with an exam that is far away', () => {
    const sessions = plan(200, 2);
    expect(sessions[0].day).toBe(addDays(today, 200 - PLAN_DAYS));
    expect(sessions[sessions.length - 1].day).toBe(addDays(today, 199));
  });

  it('only reviews what was already studied', () => {
    const sessions = plan(6, 3, ['Tema 1']);
    expect(sessions.filter(item => item.kind === 'learn').map(item => item.topic)).toEqual(['Tema 2', 'Tema 3']);
    expect(sessions.filter(item => item.topic === 'Tema 1').map(item => item.day)).toEqual(['2027-03-01', '2027-03-06']);
  });

  it('counts the days across a change of the clocks and the end of a year', () => {
    const sessions = planSessions({ today: '2027-12-30', examDate: '2028-01-02', topics: ['A'] });
    expect(sessions.map(item => item.day)).toEqual(['2027-12-30', '2028-01-01']);
  });

  it('reads one topic per line, also from a pasted list', () => {
    expect(readTopics('- Frações\n\n 2) Funções \nfrações\n3 leis de Newton\n')).toEqual(['Frações', 'Funções', '3 leis de Newton']);
  });
});
