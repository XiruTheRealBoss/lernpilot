import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDueDate, getDaysRemaining, getUrgencyLevel } from '../../utils/dateUtils';
import { buildTasksFromAnnouncement, extractTasksFromAnnouncementText, parseDateFromText } from '../../utils/announcementParser';
import { normalizeCourseWork, resolveSubmissionStatus } from '../../utils/taskUtils';
import type { NormalizedAnnouncement } from '../../types';

afterEach(() => vi.useRealTimers());

describe('Classroom UTC deadlines', () => {
  it('uses UTC rather than browser local time', () => {
    expect(buildDueDate({ year: 2026, month: 11, day: 25 }, { hours: 15, minutes: 30 })?.toISOString())
      .toBe('2026-11-25T15:30:00.000Z');
  });

  it('uses 23:59 UTC only when dueTime is entirely absent', () => {
    expect(buildDueDate({ year: 2026, month: 11, day: 25 })?.toISOString())
      .toBe('2026-11-25T23:59:00.000Z');
    expect(buildDueDate({ year: 2026, month: 11, day: 25 }, {})?.toISOString())
      .toBe('2026-11-25T00:00:00.000Z');
    expect(buildDueDate({ year: 2026, month: 11, day: 25 }, { minutes: 15 })?.toISOString())
      .toBe('2026-11-25T00:15:00.000Z');
  });

  it.each([
    { year: 2026, month: 2, day: 31 },
    { year: 2026, month: 2, day: 29 },
    { year: 2026, month: 13, day: 1 },
    { year: 2026, month: 1, day: 0 },
    { year: Number.NaN, month: 1, day: 1 },
  ])('rejects invalid calendar components %j', (date) => {
    expect(() => buildDueDate(date)).toThrow(RangeError);
  });

  it('accepts leap day and rejects an invalid clock', () => {
    expect(buildDueDate({ year: 2028, month: 2, day: 29 })?.getUTCDate()).toBe(29);
    expect(() => buildDueDate({ year: 2026, month: 1, day: 1 }, { hours: 24 })).toThrow(RangeError);
    expect(() => buildDueDate({ year: 2026, month: 1, day: 1 }, { minutes: -1 })).toThrow(RangeError);
    expect(buildDueDate()).toBeNull();
  });
});

describe('deadline state', () => {
  it('distinguishes a later deadline today from an elapsed deadline today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 25, 12));
    expect(getUrgencyLevel(new Date(2026, 10, 25, 23, 59))).toBe('today');
    expect(getUrgencyLevel(new Date(2026, 10, 25, 11))).toBe('overdue');
    expect(getUrgencyLevel(new Date(2026, 10, 26, 0))).toBe('soon');
    expect(getDaysRemaining(new Date(2026, 10, 26, 0))).toBe(1);
  });

  it('retains submitted state without a deadline', () => {
    expect(resolveSubmissionStatus({ state: 'TURNED_IN' }, null)).toBe('entregue');
    expect(resolveSubmissionStatus({ state: 'RETURNED' }, null)).toBe('entregue');
    expect(resolveSubmissionStatus(undefined, null)).toBe('sem_data');
  });

  it('includes the course in external identifiers', () => {
    const raw = { id: 'same-task', title: 'Synthetic task' };
    expect(normalizeCourseWork(raw, { id: 'course-a', name: 'A' }, 'Demo').id)
      .not.toBe(normalizeCourseWork(raw, { id: 'course-b', name: 'B' }, 'Demo').id);
  });
});

describe('announcement dates', () => {
  it.each(['31/02/2026', '29/02/2026', '32/01/2026', '10/13/2026', '31 de fevereiro', 'dia 0'])( 'does not silently roll invalid date %s into another month', (text) => {
      expect(parseDateFromText(text, new Date(2026, 0, 1))).toBeNull();
    });

  it('accepts a valid leap day', () => {
    const date = parseDateFromText('entregar 29/02/2028', new Date(2026, 0, 1));
    expect(date?.getFullYear()).toBe(2028);
    expect(date?.getMonth()).toBe(1);
    expect(date?.getDate()).toBe(29);
  });

  it('resolves tomorrow from publication time, not refresh time', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 25, 12));
    const announcement: NormalizedAnnouncement = {
      id: 'synthetic', type: 'anuncio', text: 'Resolver os exercícios para amanhã.',
      courseId: 'a', courseName: 'Demo', teacherName: 'Demo',
      creationTime: new Date(2026, 10, 20, 12), alternateLink: '#', materials: [], highlighted: false,
    };
    const tasks = buildTasksFromAnnouncement(announcement, { id: 'a', name: 'Demo' });
    expect(tasks).toHaveLength(1);
    expect(tasks[0].dueDate?.getDate()).toBe(21);
    expect(tasks[0].status).toBe('atrasado');
  });

  it('does not guess relative dates when publication time is unknown', () => {
    const announcement: NormalizedAnnouncement = {
      id: 'synthetic', type: 'anuncio', text: 'Resolver os exercícios para amanhã.',
      courseId: 'a', courseName: 'Demo', teacherName: 'Demo',
      creationTime: null, alternateLink: '#', materials: [], highlighted: false,
    };
    expect(buildTasksFromAnnouncement(announcement, { id: 'a', name: 'Demo' })[0].dueDate).toBeNull();
  });
});

describe('notices published on Tuesday, 29/12/2026', () => {
  const published = new Date(2026, 11, 29, 10);
  const day = (date: Date | null | undefined) => date ? [date.getDate(), date.getMonth() + 1, date.getFullYear()].join('/') : null;

  it.each([
    ['Entregar o trabalho até 10/01', '10/1/2027'],
    ['Entregar a lista dia 5 de janeiro', '5/1/2027'],
    ['Prova dia 11 de janeiro de 2027', '11/1/2027'],
    ['Inscrição até 29 de fevereiro de 2028', '29/2/2028'],
    ['A prova foi em 20/12', '20/12/2026'],
    ['A prova foi em 10/01/2026', '10/1/2026'],
  ])('reads the year around New Year: %s', (text, expected) => {
    expect(day(parseDateFromText(text, published))).toBe(expected);
  });

  it.each([
    ['Prova na sexta, dia 8', '8/1/2027'],
    ['Prova sexta-feira (dia 15)', '15/1/2027'],
    ['Estudar a segunda parte do capítulo para sexta', '1/1/2027'],
    ['Entrega segunda', '4/1/2027'],
    ['Entregar até a próxima quinta', '31/12/2026'],
  ])('prefers the day number, then the weekday of the deadline: %s', (text, expected) => {
    expect(day(parseDateFromText(text, published))).toBe(expected);
  });

  it.each([
    'Lições de casa: páginas 30 e 31 do livro para amanhã.',
    'As provas começam no dia 11/01/2027 às 8h.',
    'Os trabalhos de História ficam para sexta-feira.',
    'As redações ficam para sexta-feira.',
    'Tragam o caderno de desenho na sexta-feira.',
    'Entreguem a folha assinada na sexta.',
    'Estudem o capítulo 3 para sexta.',
    'Façam as páginas 30 e 31 para amanhã.',
    'Leiam o texto do livro para sexta.',
  ])('finds plural and imperative homework: %s', (text) => {
    expect(extractTasksFromAnnouncementText(text, published)).toHaveLength(1);
  });

  it.each([
    ['Exercícios 3/4 da página 20 para sexta', '1/1/2027'],
    ['Fazer a atividade na segunda parte do caderno para sexta', '1/1/2027'],
    ['Lista da aula do dia 3 para amanhã', '30/12/2026'],
    ['Tragam amanhã a lista do dia 3', '30/12/2026'],
    ['Conforme falamos hoje, a prova é dia 15', '15/1/2027'],
    ['Hoje vimos frações, prova na sexta', '1/1/2027'],
    ['A prova que seria hoje passou para 15/01', '15/1/2027'],
    ['Entregar para sexta-feira, 08/01', '8/1/2027'],
    ['Prova hoje', '29/12/2026'],
    ['Entregar a quinta lista de exercícios', null],
  ])('reads the deadline, not another number or day: %s', (text, expected) => {
    expect(day(parseDateFromText(text, published))).toBe(expected);
  });

  it('gives no deadline to a day that is over', () => {
    const january = new Date(2027, 0, 5, 10);
    expect(day(parseDateFromText('Vista da prova de 15/12', january))).toBe('15/12/2026');
    expect(extractTasksFromAnnouncementText('Vista da prova de 15/12', january)[0].dueDate).toBeNull();
  });

  it('asks for nothing when a test is called off, but keeps the homework beside it', () => {
    expect(extractTasksFromAnnouncementText('A prova de sexta foi cancelada.', published)).toEqual([]);
    expect(extractTasksFromAnnouncementText('A prova de sexta não foi cancelada.', published)).toHaveLength(1);
    expect(extractTasksFromAnnouncementText('A prova de sexta foi cancelada e a lista de exercícios fica para segunda.', published)
      .map(({ dueDate }) => day(dueDate))).toEqual(['4/1/2027']);
  });

  it('finds a third lesson only when it has its own day', () => {
    const three = 'Lista 1 de exercícios para segunda.\nRedação sobre férias para quarta.\n';
    expect(extractTasksFromAnnouncementText(`${three}Trabalho de História para sexta.`, published)).toHaveLength(3);
    expect(extractTasksFromAnnouncementText(`${three}O trabalho deve ter capa.`, published)).toHaveLength(2);
  });

  it('keeps two lessons that start alike, but not an exact repetition', () => {
    const first = 'Resolver os exercícios da página 10 para segunda.';
    expect(extractTasksFromAnnouncementText(`${first}\nResolver os exercícios da página 22 para quarta.`, published)
      .map(({ dueDate }) => day(dueDate))).toEqual(['4/1/2027', '30/12/2026']);
    expect(extractTasksFromAnnouncementText(`${first}\n${first}`, published)).toHaveLength(1);
  });
});
