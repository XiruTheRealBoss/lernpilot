import { act, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { GradeCatalog, GradingResult } from '../../shared/contracts/grading';
import { gradingClient } from '../account/client';
import { GradeCenter, type GradePlace } from './GradeCenter';
import type { GradeCenterViewProps } from './GradeCenterView';
import { USUAL_RULES } from './GradeCenterForms';

const id = (n: number) => `33333333-3333-4333-8333-${String(n).padStart(12, '0')}`;
const user = { id: id(1), email: 'ficticio@example.test' };

it('leaves a half typed grade in its own subject when a new subject is created', async () => {
  const catalog: GradeCatalog = { subjects: [{ id: id(2), name: 'Matemática', archived: false }], periods: [{ id: id(3), name: '2027', archived: false, starts_on: '2027-01-01', ends_on: '2027-12-31' }] };
  vi.spyOn(gradingClient, 'catalog').mockImplementation(async () => structuredClone(catalog));
  vi.spyOn(gradingClient, 'scope').mockResolvedValue({ calculation: null, conflictedGradeIds: [], entries: [], profiles: [{ id: id(9), origin: 'manual', rules: USUAL_RULES }] } as unknown as GradingResult);
  vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
  vi.spyOn(gradingClient, 'subject').mockImplementation(async () => { const made = { id: id(4), name: 'Química', archived: false }; catalog.subjects.push(made); return made; });
  const place: GradePlace = {};
  let view!: GradeCenterViewProps;
  const View = (props: GradeCenterViewProps) => { view = props; return <p>{props.subject?.name}</p>; };
  render(<GradeCenter user={user} onError={vi.fn()} place={place} view={View} />);
  await screen.findByText('Matemática');
  view.actions.keepDraft?.({ label: 'Prova 1', grade: '7' });
  await act(async () => view.actions.saveSubject({ name: 'Química' }));
  await screen.findByText('Química');
  expect(view.draft).toBeUndefined();
  act(() => view.actions.selectSubject(id(2)));
  expect(view.draft).toEqual({ label: 'Prova 1', grade: '7' });
});
