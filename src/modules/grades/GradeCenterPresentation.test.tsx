import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { gradingClient } from '../account/client';
import type { GradeRecord, GradingResult } from '../../shared/contracts/grading';
import { GradeCenter } from './GradeCenter';
import { USUAL_RULES } from './GradeCenterForms';
import type { GradeCenterViewProps } from './GradeCenterView';

it('lets an alternative grade layout load a scope and save through the existing client', async () => {
  const user = { id: '11111111-1111-4111-8111-111111111111', email: 'example@example.test' };
  const first = { id: '22222222-2222-4222-8222-222222222222', name: 'Matemática', archived: false };
  const saved = { id: '33333333-3333-4333-8333-333333333333', name: 'Geometria', archived: false };
  const period = {
    id: '44444444-4444-4444-8444-444444444444', name: 'Primeiro período', archived: false,
    starts_on: '2026-08-01', ends_on: '2026-12-01',
  };
  vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [first, saved], periods: [period] });
  const scope = vi.spyOn(gradingClient, 'scope').mockResolvedValue({
    profiles: [], entries: [], calculation: null, portalOriginalCalculation: null,
    conflictedGradeIds: [], profileConflict: false,
  });
  const save = vi.spyOn(gradingClient, 'subject').mockResolvedValue(saved);
  function AlternativeGrades({ data, actions, subject }: GradeCenterViewProps) {
    return (
      <>
        <p>{subject?.name}</p>
        <button type="button" disabled={!data} onClick={() => actions.saveSubject({ name: saved.name })}>
          Criar na vista alternativa
        </button>
      </>
    );
  }

  render(<GradeCenter user={user} onError={vi.fn()} view={AlternativeGrades} />);
  const create = screen.getByRole('button', { name: 'Criar na vista alternativa' });
  await waitFor(() => expect(create).toBeEnabled());
  expect(scope).toHaveBeenCalledWith(user.id, { subjectId: first.id, periodId: period.id });
  fireEvent.click(create);
  expect(await screen.findByText(saved.name)).toBeInTheDocument();
  expect(save).toHaveBeenCalledExactlyOnceWith(user.id, { name: saved.name }, undefined);
  expect(scope).toHaveBeenLastCalledWith(user.id, { subjectId: saved.id, periodId: period.id });
});

it('keeps a half-made change and the page in place, and says which value is wrong', async () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const user = { id: id(1), email: 'example@example.test' };
  const grade = {
    id: id(4), subject_id: id(2), period_id: id(3), label: 'Prova 1', value: 7, scale_min: 0, scale_max: 10, weight: 1, recorded_on: '2026-09-10',
    source: 'manual', grade_kind: 'assessment', fixture_external_id: null, personal_value: null, personal_weight: null, personal_category_id: null, category_id: null,
  } as unknown as GradeRecord;
  const result = {
    profiles: [{ id: id(5), origin: 'manual', rules: USUAL_RULES }], entries: [grade], calculation: null, portalOriginalCalculation: null,
    conflictedGradeIds: [], profileConflict: false,
  } as unknown as GradingResult;
  vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [{ id: id(2), name: 'Matemática', archived: false }],
    periods: [{ id: id(3), name: '2º', archived: false, starts_on: '2026-08-01', ends_on: '2026-12-01' }] });
  const scope = vi.spyOn(gradingClient, 'scope').mockResolvedValue(result);
  vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
  const edit = vi.spyOn(gradingClient, 'edit').mockResolvedValue(grade);
  const place = {};
  const page = render(<GradeCenter user={user} onError={vi.fn()} place={place} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar Prova 1' }));
  fireEvent.change(screen.getByLabelText(/^Nota \(em branco/), { target: { value: '65' } });
  page.unmount();

  render(<GradeCenter user={user} onError={vi.fn()} place={place} />);
  const form = await screen.findByRole('form', { name: 'Editar avaliação' });
  expect(screen.getByLabelText(/^Nota \(em branco/)).toHaveValue(65);
  fireEvent.submit(form);
  expect(screen.getByRole('alert')).toHaveTextContent('Digite um número de 0 a 10.');
  expect(screen.getByLabelText(/^Nota \(em branco/)).toHaveFocus();
  expect(edit).not.toHaveBeenCalled();

  // while the saved grades load again, the ones on screen stay
  scope.mockReturnValue(new Promise(() => {}));
  fireEvent.change(screen.getByLabelText(/^Nota \(em branco/), { target: { value: '6.5' } });
  fireEvent.submit(form);
  await waitFor(() => expect(scope).toHaveBeenCalledTimes(3));
  expect(screen.getByText('Prova 1')).toBeInTheDocument();
  expect(place).toMatchObject({ edit: undefined, editing: undefined });
});

it('says that a grade was saved and stays open for the next one', async () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [{ id: id(2), name: 'Matemática', archived: false }, { id: id(6), name: 'Física', archived: false }],
    periods: [{ id: id(3), name: '2º', archived: false, starts_on: '2026-08-01', ends_on: '2026-12-01' }] });
  vi.spyOn(gradingClient, 'scope').mockResolvedValue({ profiles: [{ id: id(5), origin: 'manual', rules: USUAL_RULES }], entries: [], calculation: null,
    portalOriginalCalculation: null, conflictedGradeIds: [], profileConflict: false } as unknown as GradingResult);
  vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
  const create = vi.spyOn(gradingClient, 'create').mockResolvedValue({} as GradeRecord);
  render(<GradeCenter user={{ id: id(1), email: 'example@example.test' }} onError={vi.fn()} place={{}} />);
  const form = await screen.findByRole('form', { name: 'Nova avaliação' });
  expect(form.querySelector('details')).not.toHaveAttribute('open');
  const grade = () => screen.getByLabelText(/^Nota \(em branco/);
  fireEvent.change(screen.getByLabelText('Data da avaliação'), { target: { value: '2026-09-10' } });
  fireEvent.change(grade(), { target: { value: '7' } });
  fireEvent.change(screen.getByLabelText('Mínimo da escala da avaliação'), { target: { value: '0' } });
  fireEvent.change(screen.getByLabelText('Máximo da escala da avaliação'), { target: { value: '10' } });
  fireEvent.submit(form);
  expect(await screen.findByText('Nota salva.')).toBeInTheDocument();
  expect(create).toHaveBeenCalledOnce();
  await waitFor(() => expect(grade()).toHaveValue(null));
  expect(screen.getByRole('form', { name: 'Nova avaliação' }).querySelector('details')).toHaveAttribute('open');
});
