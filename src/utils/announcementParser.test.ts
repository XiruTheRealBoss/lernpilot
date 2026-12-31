import { expect, it } from 'vitest';
import { isCalledOff, normalize } from './announcementParser';

it('recognises a cancelled test and stays quick with a huge notice', () => {
  expect(isCalledOff(normalize('A prova de História foi cancelada'))).toBe(true);
  expect(isCalledOff(normalize('Prova sobre soluções e suspensões'))).toBe(false);
  const started = performance.now();
  isCalledOff('prova ate '.repeat(20_000));
  expect(performance.now() - started).toBeLessThan(500);
});
