import { expect, it, vi } from 'vitest';
import type { GradePlace } from './GradeCenter';
import { startGrade } from './gradePlace';

const next = { subjectId: 'chemistry', periodId: '2027', draft: { label: 'Prova de Química', date: '2027-03-15' } };
const at = (subjectId: string, draft: GradePlace['draft']): GradePlace => ({ subjectId, periodId: '2027', draft });

it('lets what is typed for another subject wait there, without asking', () => {
  const place = at('math', { label: 'Prova 1', grade: '7' });
  const discard = vi.fn();
  expect(startGrade(place, next, discard)).toBe(true);
  expect(discard).not.toHaveBeenCalled();
  expect(place).toMatchObject({ ...next, show: true, parked: { 'math/2027': { label: 'Prova 1', grade: '7' } } });
});

it('asks before it replaces what is typed for the same subject, also when that one waits', () => {
  for (const place of [at('chemistry', { label: 'Trabalho', grade: '9' }), { ...at('math', undefined), parked: { 'chemistry/2027': { label: 'Trabalho' } } }]) {
    const before = structuredClone(place);
    expect(startGrade(place, next, () => false)).toBe(false);
    expect(place).toEqual(before);
    expect(startGrade(place, next, () => true)).toBe(true);
    expect(place.draft).toEqual(next.draft);
  }
});

it('asks before it drops a change to another grade, and then shows the new one', () => {
  const place = { ...at('chemistry', undefined), editing: 'old', edit: { label: 'Prova antiga', grade: '5' } };
  expect(startGrade(place, next, () => false)).toBe(false);
  expect(startGrade(place, next, () => true)).toBe(true);
  expect(place.editing).toBeUndefined();
});

it('keeps the grade already typed for the same exam', () => {
  const discard = vi.fn();
  const place = at('chemistry', { ...next.draft, grade: '8' });
  expect(startGrade(place, next, discard)).toBe(true);
  expect(discard).not.toHaveBeenCalled();
  expect(place.draft).toEqual({ ...next.draft, grade: '8' });
});

it('does not count an empty form as something typed', () => {
  const discard = vi.fn();
  expect(startGrade(at('chemistry', { label: '', min: '0', max: '10' }), next, discard)).toBe(true);
  expect(discard).not.toHaveBeenCalled();
});
