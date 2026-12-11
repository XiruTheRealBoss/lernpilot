import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { gradingClient } from '../account/client';
import { GradeCenter } from './GradeCenter';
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

  render(<GradeCenter user={user} onError={vi.fn()} onLogout={vi.fn()} view={AlternativeGrades} />);
  const create = screen.getByRole('button', { name: 'Criar na vista alternativa' });
  await waitFor(() => expect(create).toBeEnabled());
  expect(scope).toHaveBeenCalledWith(user.id, { subjectId: first.id, periodId: period.id });
  fireEvent.click(create);
  expect(await screen.findByText(saved.name)).toBeInTheDocument();
  expect(save).toHaveBeenCalledExactlyOnceWith(user.id, { name: saved.name }, undefined);
  expect(scope).toHaveBeenLastCalledWith(user.id, { subjectId: saved.id, periodId: period.id });
});
