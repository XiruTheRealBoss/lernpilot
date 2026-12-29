import { describe, expect, it } from 'vitest';
import type { NormalizedAnnouncement } from '../../types';
import { belowTarget, organizeNotices } from './alexNotices';

const now = new Date(2026, 11, 1, 10); // Tuesday
const nobody = { exams: [], belowTarget: [] };
let id = 0;
const notice = (text: string, courseName = 'Escola', creationTime: Date | null = now): NormalizedAnnouncement => ({
  id: `n${id++}`, type: 'anuncio', text, courseId: 'c', courseName, teacherName: 'Coordenação', creationTime,
  alternateLink: '#', materials: [], highlighted: false,
});
const one = (text: string, options: Partial<Parameters<typeof organizeNotices>[1]> = {}, created?: Date | null) => {
  const item = notice(text, 'Escola', created);
  const groups = organizeNotices([item], { profile: nobody, now, ...options });
  const [group, [found]] = Object.entries(groups).find(([, items]) => items.length)!;
  return { group, reason: found.reason, due: found.dueDate && `${found.dueDate.getDate()}/${found.dueDate.getMonth() + 1}` };
};

describe('rules without AI', () => {
  it('separates what needs action from news and marketing', () => {
    expect(one('Façam o trabalho em parceria com um colega e entreguem na sexta.')).toEqual({ group: 'todo', reason: 'homework', due: '4/12' });
    expect(one('A prova foi remarcada para 10/12.')).toEqual({ group: 'todo', reason: 'exam', due: '10/12' });
    expect(one('Bom feriado a todos!')).toEqual({ group: 'info', reason: 'schedule', due: null });
    expect(one('Colônia de férias: inscrições abertas, com desconto.')).toEqual({ group: 'promo', reason: 'promo', due: null });
  });
  it('takes the deadline from the sentence that asks for something', () => {
    expect(one('Saída de estudo ao museu na próxima terça. Tragam a autorização assinada até sexta.')).toEqual({ group: 'todo', reason: 'document', due: '4/12' });
    expect(one('A reunião será na quinta. Entreguem o relatório de ciências.').due).toBeNull();
  });
  it('asks for nothing when it was called off, but keeps other work in the same notice', () => {
    expect(one('A prova de sexta foi cancelada.').group).toBe('info');
    expect(one('A aula de amanhã foi cancelada. Entreguem o trabalho na sexta.')).toMatchObject({ group: 'todo', due: '4/12' });
  });
  it('keeps a notice open until its last date has passed and reads short sentences', () => {
    const created = new Date(2026, 10, 20);
    expect(one('Entreguem a tarefa até 28/11. A prova será em 10/12.', {}, created)).toEqual({ group: 'todo', reason: 'exam', due: '10/12' });
    expect(one('Prova em 10/12.')).toEqual({ group: 'todo', reason: 'exam', due: '10/12' });
    expect(one('Entreguem até 10 de dezembro de 2027.').group).toBe('todo');
  });
  it('folds passed deadlines, but never guesses one from before the notice', () => {
    expect(one('Entreguem a tarefa até 28/11.', {}, new Date(2026, 10, 20)).group).toBe('past');
    expect(one('Entreguem a tarefa até 10/02.')).toMatchObject({ group: 'todo', due: null });
    expect(one('Entreguem a tarefa hoje.')).toMatchObject({ group: 'todo', due: '1/12' });
  });
});

describe('server suggestions', () => {
  const suggest = (text: string, suggestion: NonNullable<Parameters<typeof organizeNotices>[1]['suggestions']>[string]) => {
    const item = notice(text);
    return organizeNotices([item], { profile: nobody, now, suggestions: { [item.id]: suggestion } });
  };
  it('uses a validated suggestion', () => {
    expect(suggest('Levem o casaco na quinta.', { label: 'todo', reason: 'other', dueOn: '2026-12-03' }).todo[0].dueDate?.getDate()).toBe(3);
  });
  it('never lets the model fold away something that could matter', () => {
    const groups = suggest('Entreguem o trabalho sexta.', { label: 'promo', reason: 'promo', dueOn: null });
    expect(groups.promo).toEqual([]);
    expect(groups.todo[0].dueDate?.getDate()).toBe(4);
    expect(suggest('Assinem a ficha até 10/12.', { label: 'promo', reason: 'promo', dueOn: null }).promo).toEqual([]);
  });
  it('does not let one passed date from the model hide a later one', () => {
    expect(suggest('Tarefa para hoje. Prova em 10/12.', { label: 'todo', reason: 'homework', dueOn: '2026-11-30' }).past).toEqual([]);
  });
});

describe('the student', () => {
  it('has the last word, even over the past group', () => {
    const item = notice('Entreguem a tarefa até 28/11.', 'Escola', new Date(2026, 10, 20));
    expect(organizeNotices([item], { profile: nobody, now, corrections: { [item.id]: 'todo' } }).todo[0].corrected).toBe(true);
    expect(organizeNotices([item], { profile: nobody, now, corrections: { [item.id]: 'promo' } }).promo).toHaveLength(1);
  });
  it('sees the subjects that matter now first, after the deadline', () => {
    const rows = [notice('Entreguem a lição sexta.', 'Inglês'), notice('Entreguem a lição sexta.', 'Matemática'),
      notice('Entreguem a lição amanhã.', 'Química'), notice('Entreguem a lição sexta.', 'História')];
    const { todo } = organizeNotices(rows, { now, profile: {
      exams: [{ subject: 'matematica', date: '2026-12-08' }, { subject: 'Inglês', date: '2026-11-01' }], belowTarget: ['História'] } });
    expect(todo.map(({ notice: { courseName } }) => courseName)).toEqual(['Química', 'Matemática', 'História', 'Inglês']);
    expect(todo.map(({ forYou }) => forYou)).toEqual([null, { kind: 'exam', days: 7 }, { kind: 'below_target' }, null]);
  });
  it('never loses a notice', () => {
    const rows = ['Prova sexta.', 'Bom dia!', 'Venha conhecer a escola', 'Entregar até 01/11.', ''].map(text => notice(text, 'X', new Date(2026, 9, 1)));
    expect(Object.values(organizeNotices(rows, { profile: nobody, now })).flat()).toHaveLength(rows.length);
  });
  it('takes average and target from Meu progresso unchanged', () => {
    const base = { id: 'x', state: 'complete', scale: { min: 0, max: 10 }, needed: null, graded: 1, pending: 0 } as const;
    expect(belowTarget([{ ...base, name: 'A', average: 5, target: 6 }, { ...base, name: 'B', average: 6, target: 6 },
      { ...base, name: 'C', average: null, target: 6 }, { ...base, name: 'D', average: 2, target: null }])).toEqual(['A']);
  });
});
