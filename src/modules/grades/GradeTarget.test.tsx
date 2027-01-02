import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, gradingClient } from '../account/client';
import type { GradeRecord, GradingResult, GradingRules } from '../../shared/contracts/grading';
import { calculateGrading } from './engine';
import { GradeCenter } from './GradeCenter';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const user = { id: uuid(1), email: 'example@example.test' };
const scope = { subjectId: uuid(2), periodId: uuid(3) };
const rules: GradingRules = { mode: 'direct', categories: [], scale: { min: 0, max: 10 },
  rounding: { places: 2, method: 'half-away-from-zero' }, allowProvisional: true, missingWeight: 'equal' };

function result(values: (number | null)[]): GradingResult {
  const entries = values.map((value, index): GradeRecord => ({ id: uuid(10 + index), subject_id: scope.subjectId, period_id: scope.periodId,
    label: `Prova ${index + 1}`, value, scale_min: 0, scale_max: 10, weight: 1, recorded_on: '2026-09-01', source: 'manual',
    grading_profile_id: uuid(4), category_id: null, grade_kind: 'assessment', fixture_external_id: null, fixture_version: null,
    personal_value: null, personal_weight: null, personal_category_id: null, personal_basis_version: null }));
  return { profiles: [{ id: uuid(4), subject_id: scope.subjectId, period_id: scope.periodId, based_on: null, origin: 'manual',
    external_version: null, rules, created_at: '2026-08-01T00:00:00Z' }], entries, portalOriginalCalculation: null, conflictedGradeIds: [],
  profileConflict: false, calculation: { profileId: uuid(4), origin: 'personal', ...calculateGrading(rules, entries.map(row => ({
    id: row.id, categoryId: null, value: row.value, weight: 1, scale: { min: 0, max: 10 } }))) } };
}

async function open(values: (number | null)[], saved: number | null, archived = false) {
  vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [{ id: scope.subjectId, name: 'Matemática', archived }],
    periods: [{ id: scope.periodId, name: '2º semestre', archived: false, starts_on: '2026-08-01', ends_on: '2026-12-01' }] });
  const load = vi.spyOn(gradingClient, 'scope').mockResolvedValue(result(values));
  const read = vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: saved });
  const save = vi.spyOn(gradingClient, 'saveTarget').mockImplementation((_owner, input) => Promise.resolve({ target: input.target }));
  const onError = vi.fn();
  render(<GradeCenter user={user} onError={onError} />);
  const field = await screen.findByRole('textbox', { name: 'Meta' }, { timeout: 5000 });
  const region = within(screen.getByRole('region', { name: 'Resultado da média' }));
  return { field, region, load, read, save, onError };
}
afterEach(() => { vi.restoreAllMocks(); });

it('shows the needed grade next to the average and follows every keystroke before saving', async () => {
  const { field, region, save } = await open([8, null], null);
  expect(region.getByText('Média provisória: 8')).toBeInTheDocument();
  expect(region.getByText('Escolha sua meta')).toBeInTheDocument();
  fireEvent.change(field, { target: { value: '7' } });
  expect(region.getByText('Precisa de 6 em “Prova 2”')).toBeInTheDocument();
  fireEvent.change(field, { target: { value: '7,25' } });
  expect(region.getByText('Precisa de 6,5 em “Prova 2”')).toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();
  fireEvent.blur(field);
  fireEvent.blur(field);
  await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith(user.id, { ...scope, target: 7.25 }));
  fireEvent.change(field, { target: { value: '' } });
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(region.getByText('Escolha sua meta')).toBeInTheDocument();
  await waitFor(() => expect(save).toHaveBeenLastCalledWith(user.id, { ...scope, target: null }));
});

it('recalculates from the saved target when the grades change', async () => {
  const { region, load } = await open([8, null], 7);
  expect(region.getByText('Precisa de 6 em “Prova 2”')).toBeInTheDocument();
  load.mockResolvedValue(result([4, null]));
  fireEvent.click(screen.getByRole('button', { name: 'Atualizar dados' }));
  expect(await screen.findByText('Precisa de 10 em “Prova 2”')).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Meta' })).toHaveValue('7');
});

it.each([
  [[8, null, null], 7, 'Precisa de 6,5 em cada'],
  [[10, null], 5, 'Meta já garantida'],
  [[2, null], 7, 'Máximo possível: 6'],
  [[8, 9], 7, 'Meta já atingida'],
  [[8, 9], 7, 'Conta só as provas cadastradas.'],
  [[5, 6], 7, 'Adicione a próxima prova'],
  [[8, null], 12, 'Escolha sua meta'],
])('%j with target %s: %s', async (values, target, text) => {
  const { region } = await open(values, target);
  expect(region.getByText(text)).toBeInTheDocument();
});

it('keeps an invalid target out of the account and explains the limits', async () => {
  const { field, region, save } = await open([8, null], 7);
  for (const value of ['11', '-1', 'abc', '7,00001']) {
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
    expect(region.getByRole('alert')).toHaveTextContent('Digite um número de 0 a 10.');
    expect(region.queryByText(/Precisa de/)).not.toBeInTheDocument();
  }
  expect(save).not.toHaveBeenCalled();
});

it('reports a failed save and sends the same target again on the next attempt', async () => {
  const { field, region, save, onError } = await open([8, null], null);
  save.mockRejectedValueOnce(new ApiError(0, 'UNAVAILABLE', 'offline'));
  fireEvent.change(field, { target: { value: '7' } });
  fireEvent.blur(field);
  expect(await region.findByText('Sua meta não foi salva. Tente de novo.')).toBeInTheDocument();
  expect(onError).toHaveBeenCalledOnce();
  expect(region.getByText('Precisa de 6 em “Prova 2”')).toBeInTheDocument();
  fireEvent.blur(field);
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(region.queryByText('Sua meta não foi salva. Tente de novo.')).not.toBeInTheDocument();
});

it('sends a target again after two failed saves in a row', async () => {
  const { field, save, onError } = await open([8, null], null);
  save.mockRejectedValueOnce(new ApiError(0, 'UNAVAILABLE', 'offline')).mockRejectedValueOnce(new ApiError(0, 'UNAVAILABLE', 'offline'));
  for (const value of ['7', '8']) {
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
  }
  await waitFor(() => expect(onError).toHaveBeenCalledTimes(2));
  fireEvent.change(field, { target: { value: '7' } });
  fireEvent.blur(field);
  await waitFor(() => expect(save).toHaveBeenCalledTimes(3));
  expect(save).toHaveBeenLastCalledWith(user.id, { ...scope, target: 7 });
});

it('shows the saved target, not the old one, after leaving the subject and coming back', async () => {
  const { field, read } = await open([8, null], null);
  const select = screen.getByRole('combobox', { name: 'Matéria' });
  read.mockRejectedValueOnce(new ApiError(0, 'UNAVAILABLE', 'offline'));
  fireEvent.change(field, { target: { value: '7' } });
  fireEvent.blur(field);
  fireEvent.change(select, { target: { value: '' } });
  fireEvent.change(select, { target: { value: scope.subjectId } });
  expect(await screen.findByText('Não foi possível carregar sua meta.')).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Meta' })).not.toBeInTheDocument();
  read.mockResolvedValue({ target: 7 });
  fireEvent.change(select, { target: { value: '' } });
  fireEvent.change(select, { target: { value: scope.subjectId } });
  expect(await screen.findByRole('textbox', { name: 'Meta' })).toHaveValue('7');
  expect(screen.getByText('Precisa de 6 em “Prova 2”')).toBeInTheDocument();
  expect(screen.queryByText('Não foi possível carregar sua meta.')).not.toBeInTheDocument();
});

it('removes the save error once a newer target was saved', async () => {
  const { field, region, save, onError } = await open([8, null], null);
  save.mockRejectedValueOnce(new ApiError(0, 'UNAVAILABLE', 'offline'));
  for (const value of ['7', '8']) {
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
  }
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(onError).toHaveBeenCalledOnce();
  await waitFor(() => expect(region.queryByText('Sua meta não foi salva. Tente de novo.')).not.toBeInTheDocument());
});

it('loads the target only after a pending save has reached the server', async () => {
  const { field, read, save } = await open([8, null], null);
  let finish = () => {};
  save.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ target: 7 }); }));
  fireEvent.change(field, { target: { value: '7' } });
  fireEvent.blur(field);
  fireEvent.click(screen.getByRole('button', { name: 'Atualizar dados' }));
  await waitFor(() => expect(gradingClient.scope).toHaveBeenCalledTimes(2));
  expect(read).toHaveBeenCalledOnce();
  read.mockResolvedValue({ target: 7 });
  finish();
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Meta' })).toHaveValue('7'));
  expect(read).toHaveBeenCalledTimes(2);
});

it('is read-only for an archived subject', async () => {
  const { field, region } = await open([8, null], 7, true);
  expect(field).toBeDisabled();
  expect(region.getByText('Precisa de 6 em “Prova 2”')).toBeInTheDocument();
});

it('comes back to the same subject, with the grade being typed, when the page was taken away', async () => {
  const second = { ...scope, subjectId: uuid(5) };
  const place = {};
  const mount = async () => {
    vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [{ id: scope.subjectId, name: 'Matemática', archived: false }, { id: second.subjectId, name: 'História', archived: false }],
      periods: [{ id: scope.periodId, name: '2º semestre', archived: false, starts_on: '2026-08-01', ends_on: '2026-12-01' }] });
    vi.spyOn(gradingClient, 'scope').mockResolvedValue(result([8, null]));
    vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
    const view = render(<GradeCenter user={user} onError={vi.fn()} place={place} />);
    return { view, subject: await screen.findByLabelText('Matéria') };
  };
  const first = await mount();
  fireEvent.change(first.subject, { target: { value: second.subjectId } });
  fireEvent.change(await screen.findByLabelText('Nome da avaliação (opcional)'), { target: { value: 'Prova P2' } });
  first.view.unmount();
  const back = await mount();
  expect(back.subject).toHaveValue(second.subjectId);
  expect(await screen.findByLabelText('Nome da avaliação (opcional)')).toHaveValue('Prova P2');
  // another subject starts with an empty form, and the first one still has what was typed
  fireEvent.change(back.subject, { target: { value: scope.subjectId } });
  expect(await screen.findByLabelText('Nome da avaliação (opcional)')).toHaveValue('');
  fireEvent.change(back.subject, { target: { value: second.subjectId } });
  await waitFor(() => expect(screen.getByLabelText('Nome da avaliação (opcional)')).toHaveValue('Prova P2'));
});
