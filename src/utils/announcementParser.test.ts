import { expect, it } from 'vitest';
import { coveredIn, extractTasksFromAnnouncementText, isCalledOff, normalize } from './announcementParser';

it('recognises a cancelled test and stays quick with a huge notice', () => {
  expect(isCalledOff(normalize('A prova de História foi cancelada'))).toBe(true);
  expect(isCalledOff(normalize('Prova sobre soluções e suspensões'))).toBe(false);
  const started = performance.now();
  isCalledOff('prova ate '.repeat(20_000));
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
