import { expect, it } from 'vitest';
import { coveredIn, extractTasksFromAnnouncementText, isCalledOff, normalize } from './announcementParser';

it('recognises a cancelled test and stays quick with a huge notice', () => {
  expect(isCalledOff(normalize('A prova de História foi cancelada'))).toBe(true);
  expect(isCalledOff(normalize('Prova sobre soluções e suspensões'))).toBe(false);
  const started = performance.now();
  for (const words of ['prova ate ', 'prova e a aula ', 'e a aula ', 'prova da sexta e ']) {
    isCalledOff(words.repeat(20_000));
    extractTasksFromAnnouncementText(words.repeat(20_000));
  }
  expect(performance.now() - started).toBeLessThan(500);
});

it('keeps a test that was called off and given another day, on the new day', () => {
  const tuesday = new Date(2026, 11, 29, 8);
  const days = (text: string) => extractTasksFromAnnouncementText(text, tuesday).map((task) => task.dueDate?.getDate());
  expect(days('A prova de amanhã foi cancelada e passou para sexta.')).toEqual([1]);
  expect(days('Não haverá prova amanhã, ela será na sexta.')).toEqual([1]);
  expect(days('A prova de Biologia foi suspensa e será aplicada em 21/01.')).toEqual([21]);
  expect(days('A prova de sexta foi cancelada.')).toEqual([]);
});

it('names a lesson without the day of the notice, and a test with what it covers', () => {
  const [lesson] = extractTasksFromAnnouncementText('Lição de casa para amanhã: exercícios da página 30.');
  expect(lesson.title).toBe('Lição de casa: exercícios da página 30.');
  const [test] = extractTasksFromAnnouncementText('A prova de Matemática será na sexta. Revisem o conteúdo dos capítulos 3 e 4.');
  expect(coveredIn(test.description)).toEqual(['capítulos 3 e 4']);
  expect(coveredIn('Prova na sexta, sem consulta.')).toEqual([]);
});

it('reads the weekday of next week, days some months lack, and no date in a fraction', () => {
  const due = (text: string, on: Date) => {
    const date = extractTasksFromAnnouncementText(text, on)[0]?.dueDate;
    return date && `${date.getDate()}/${date.getMonth() + 1}`;
  };
  const monday = new Date(2027, 0, 4, 8);
  expect(due('Na próxima semana, quarta-feira, teremos prova de Física.', monday)).toBe('13/1');
  expect(due('Prova de Física na sexta da semana que vem.', monday)).toBe('15/1');
  expect(due('Entregar o trabalho para a sexta-feira da semana que vem.', monday)).toBe('15/1');
  expect(due('Prova de Física na segunda da próxima semana.', new Date(2027, 0, 10, 8))).toBe('11/1'); // posted on a Sunday
  expect(due('Teremos prova de Física na próxima semana.', monday)).toBe('11/1');
  expect(due('Prova de Física na sexta.', monday)).toBe('8/1');
  expect(due('Entregar o trabalho no dia 31.', new Date(2026, 10, 10, 8))).toBe('31/12');
  expect(due('Entregar o trabalho no dia 30.', new Date(2027, 0, 31, 8))).toBe('30/3');
  expect(due('O trabalho vale 1/3 da nota, entregar na sexta.', monday)).toBe('8/1');
  expect(due('Entregar na sexta, 1/12 da nota final.', monday)).toBe('8/1');
  expect(due('Entregar o trabalho até 15/3.', monday)).toBe('15/3');
});

it.each([
  ['Prova na sexta (19/03), conteúdo dado até 10/03.', '2027-03-11', '2027-03-19'],
  ['Prova de Física dia 19/03, cai tudo o que vimos até hoje.', '2027-03-11', '2027-03-19'],
  ['Prova de história na sexta, matéria até segunda.', '2027-03-10', '2027-03-12'],
  ['Trazer a prova de 05/03 assinada até sexta.', '2027-03-10', '2027-03-12'],
  ['Estudar para a prova de sexta e entregar a lista até quinta.', '2027-03-10', '2027-03-11'],
  ['Lição para quem faltou hoje: entregar na segunda.', '2027-03-10', '2027-03-15'],
  ['A prova do dia 12/03 foi remarcada: 19/03.', '2027-03-10', '2027-03-19'],
  ['A prova do dia 12/03 foi adiada. Nova data: 19/03.', '2027-03-10', '2027-03-19'],
  ['A prova do dia 12/03 foi adiada e será no dia 19/03.', '2027-03-10', '2027-03-19'],
  ['A prova foi transferida do dia 12/03 para o dia 19/03.', '2027-03-10', '2027-03-19'],
  ['A prova do dia 12/03 foi adiada.', '2027-03-10', null],
  ['A prova do dia 12/03 não foi adiada.', '2027-03-10', '2027-03-12'],
  ['A prova de 12/03 foi transferida para a sala 15.', '2027-03-10', '2027-03-12'],
  ['No dia 19/03 faremos a prova adiada da turma.', '2027-03-10', '2027-03-19'],
  ['Entregar o trabalho até 29/02.', '2027-12-10', '2028-02-29'],
] as [string, string, string | null][])('reads the day of %s', (text, posted, day) => {
  const date = extractTasksFromAnnouncementText(text, new Date(`${posted}T08:00:00`))[0].dueDate;
  expect(date && date.toLocaleDateString('sv')).toBe(day);
});

it('leaves no comma behind when the day leaves the title', () => {
  const title = (text: string) => extractTasksFromAnnouncementText(text, new Date(2027, 2, 10))[0].title;
  expect(title('Para amanhã, façam os exercícios da página 10.')).toBe('Façam os exercícios da página 10.');
  expect(title('Amanhã: trazer o livro de exercícios.')).toBe('Trazer o livro de exercícios.');
});

// In March 2027 the 10th is a Wednesday, the 12th a Friday and the 15th a Monday
it.each([
  ['Teremos prova sexta e a aula de segunda foi cancelada.', '2027-03-12'],
  ['Prova na quinta e passeio suspenso.', '2027-03-11'],
  ['Teremos prova sexta, a aula de segunda foi cancelada.', '2027-03-12'],
  ['A aula de segunda foi cancelada e a prova será na sexta.', '2027-03-12'],
  ['Teremos prova sexta e as aulas de segunda foram canceladas.', '2027-03-12'],
  ['Teremos prova de Física sexta, mas a aula de segunda foi cancelada.', '2027-03-12'],
  ['Teremos prova sexta porque a aula de hoje foi cancelada.', '2027-03-12'],
  ['No dia 19/03 teremos a prova que foi adiada.', '2027-03-19'],
  ['No dia 19/03 teremos a prova que foi adiada do dia 12/03.', '2027-03-19'],
  ['A prova de sexta que foi adiada será no dia 19/03.', '2027-03-19'],
  ['A prova de sexta que foi adiada ainda não tem data.', null],
  ['A prova que era para segunda passou para sexta.', '2027-03-12'],
  ['A prova de sexta passou para segunda, matéria até quinta.', '2027-03-15'],
  ['A prova de sexta passou para a sala 12.', '2027-03-12'],
  ['Prova na sexta, e a entrega do trabalho foi adiada para segunda.', '2027-03-12'],
  ['A prova de sexta e a entrega do trabalho foram adiadas para segunda.', '2027-03-15'],
  ['Estudem para a prova de quarta da semana que vem.', '2027-03-17'],
] as [string, string | null][])('keeps the test and its day when something else changes: %s', (text, day) => {
  const tasks = extractTasksFromAnnouncementText(text, new Date('2027-03-10T08:00:00'));
  expect(tasks).toHaveLength(1);
  expect(tasks[0].dueDate && tasks[0].dueDate.toLocaleDateString('sv')).toBe(day);
});

it.each([
  'A prova e a aula de sexta foram canceladas.', 'A prova de História e a de Geografia foi cancelada.', 'A prova de Física e Química foi cancelada.',
  'A aula e a prova de sexta foram canceladas.', 'Tinha prova sexta mas foi cancelada.', 'A prova de sexta e o passeio foram cancelados.',
])('still drops a test that is off: %s', (text) => {
  expect(extractTasksFromAnnouncementText(text, new Date('2027-03-10T08:00:00'))).toEqual([]);
});
