import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { gradingClient } from '../account/client';
import type { GradeRecord, GradingResult, GradingRules } from '../../shared/contracts/grading';
import { calculateGrading, personalInput } from './engine';
import { GradeCenter } from './GradeCenter';
import { neededBase } from './neededGrade';
import { simulationBase } from './simulation';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const user = { id: uuid(1), email: 'example@example.test' };
const exams = uuid(20);
const work = uuid(21);
const categories: GradingRules = { mode: 'categories', scale: { min: 0, max: 10 }, allowProvisional: false, missingWeight: 'equal',
  rounding: { places: 2, method: 'half-away-from-zero' },
  categories: [{ id: exams, name: 'Provas', percent: 60 }, { id: work, name: 'Trabalhos', percent: 40 }] };
const direct: GradingRules = { ...categories, mode: 'direct', categories: [] };

const grade = (n: number, patch: Partial<GradeRecord> = {}): GradeRecord => ({ id: uuid(n), subject_id: uuid(2), period_id: uuid(3),
  label: `Nota ${n}`, value: 6, scale_min: 0, scale_max: 10, weight: null, recorded_on: '2026-09-01', source: 'imported',
  grading_profile_id: null, category_id: null, grade_kind: 'assessment', fixture_external_id: `lyceum-local:${n}`, fixture_version: 1,
  personal_value: null, personal_weight: null, personal_category_id: null, personal_basis_version: null, ...patch });

function result(rules: GradingRules, entries: GradeRecord[]): GradingResult {
  return { profiles: [{ id: uuid(4), subject_id: uuid(2), period_id: uuid(3), based_on: null, origin: 'manual', external_version: null,
    rules, created_at: '2026-08-01T00:00:00Z' }], entries, portalOriginalCalculation: null, conflictedGradeIds: [], profileConflict: false,
  calculation: { profileId: uuid(4), origin: 'personal',
    ...calculateGrading(rules, entries.filter(row => row.grade_kind === 'assessment').map(row => personalInput(row, rules.mode))) } };
}

async function open(rules: GradingRules, entries: GradeRecord[], archived = false) {
  vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [{ id: uuid(2), name: 'Matemática', archived }],
    periods: [{ id: uuid(3), name: '2º semestre', archived: false, starts_on: '2026-08-01', ends_on: '2026-12-01' }] });
  vi.spyOn(gradingClient, 'scope').mockResolvedValue(result(rules, entries));
  vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
  const edit = vi.spyOn(gradingClient, 'edit').mockResolvedValue(entries[0]);
  render(<GradeCenter user={user} onError={vi.fn()} onLogout={vi.fn()} />);
  await screen.findByRole('heading', { name: 'Avaliações' });
  return edit;
}

afterEach(() => { vi.restoreAllMocks(); });

it('counts an imported grade in the own category everywhere and ignores it in a direct profile', () => {
  const entries = [grade(10, { value: 8, personal_category_id: exams }), grade(11, { value: 5, personal_category_id: work })];
  const sorted = result(categories, entries);
  expect(sorted.calculation).toMatchObject({ state: 'complete', average: 6.8, problems: [] });
  expect(neededBase(sorted)?.entries).toEqual(simulationBase(sorted)?.entries);
  expect(neededBase(sorted)?.entries.map(row => row.categoryId)).toEqual([exams, work]);
  expect(result(direct, entries).calculation).toMatchObject({ average: 6.5, problems: [] });
});

it('sorts all imported grades without a category in one step and keeps earlier adjustments', async () => {
  const edit = await open(categories, [grade(10, { personal_value: 9 }), grade(11), grade(12, { personal_category_id: work }),
    grade(13, { grade_kind: 'official_total' })]);
  const form = within(screen.getByRole('form', { name: 'Notas importadas sem categoria' }));
  expect(form.getAllByRole('combobox')).toHaveLength(2);
  fireEvent.click(form.getByRole('button', { name: 'Salvar categorias' }));
  expect(form.getByRole('alert')).toHaveTextContent('Escolha a categoria');
  fireEvent.change(form.getByLabelText(/Nota 10/), { target: { value: exams } });
  fireEvent.change(form.getByLabelText(/Nota 11/), { target: { value: work } });
  fireEvent.click(form.getByRole('button', { name: 'Salvar categorias' }));
  await waitFor(() => expect(edit.mock.calls).toEqual([
    [user.id, uuid(10), { kind: 'override', value: 9, weight: null, categoryId: exams }],
    [user.id, uuid(11), { kind: 'override', value: null, weight: null, categoryId: work }],
  ]));
});

it('adjusts an imported grade, refuses values outside the scale and never edits the original', async () => {
  const edit = await open(categories, [grade(10, { personal_category_id: exams })]);
  expect(screen.queryByRole('button', { name: 'Excluir Nota 10' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Ajustar Nota 10' }));
  const form = within(screen.getByRole('form', { name: 'Ajustar nota importada' }));
  const value = form.getByLabelText(/Minha nota/);
  fireEvent.change(value, { target: { value: '11' } });
  fireEvent.submit(screen.getByRole('form', { name: 'Ajustar nota importada' }));
  expect(form.getByRole('alert')).toHaveTextContent('dentro da escala');
  expect(edit).not.toHaveBeenCalled();
  fireEvent.change(value, { target: { value: '7.5' } });
  fireEvent.click(form.getByRole('button', { name: 'Salvar ajuste' }));
  await waitFor(() => expect(edit).toHaveBeenCalledExactlyOnceWith(user.id, uuid(10),
    { kind: 'override', value: 7.5, weight: null, categoryId: exams }));
});

it('treats the original number as no adjustment and can go back to the original', async () => {
  const edit = await open(direct, [grade(10, { personal_value: 9, personal_category_id: exams })]);
  expect(screen.queryByRole('form', { name: 'Notas importadas sem categoria' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Ajustar Nota 10' }));
  fireEvent.change(screen.getByLabelText(/Minha nota/), { target: { value: '6' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar ajuste' }));
  await waitFor(() => expect(edit).toHaveBeenCalledTimes(1));
  await screen.findByRole('form', { name: 'Nova avaliação' });
  fireEvent.click(await screen.findByRole('button', { name: 'Ajustar Nota 10' }));
  fireEvent.click(screen.getByRole('button', { name: 'Voltar à nota original' }));
  await waitFor(() => expect(edit).toHaveBeenCalledTimes(2));
  // Without a category field the saved category is not sent and therefore kept.
  for (const call of edit.mock.calls) expect(call[2]).toEqual({ kind: 'override', value: null, weight: null });
});

it('offers no adjustment in an archived selection', async () => {
  await open(categories, [grade(10)], true);
  expect(screen.queryByRole('button', { name: 'Ajustar Nota 10' })).not.toBeInTheDocument();
  expect(screen.queryByRole('form', { name: 'Notas importadas sem categoria' })).not.toBeInTheDocument();
});
