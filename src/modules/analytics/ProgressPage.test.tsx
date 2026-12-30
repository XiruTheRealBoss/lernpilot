import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { examClient, gradingClient, type AccountExam, type AccountTask } from '../account/client';
import type { GradeRecord, GradingResult, GradingRules } from '../../shared/contracts/grading';
import { calculateGrading } from '../grades/engine';
import { ProgressPage } from './ProgressPage';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const user = { id: uuid(1), email: 'example@example.test' };
const math = { id: uuid(2), name: 'Matemática', archived: false };
const history = { id: uuid(3), name: 'História', archived: false };
const old = { id: uuid(4), name: 'Arquivada', archived: true };
const first = { id: uuid(5), name: '1º semestre', archived: false, starts_on: '2026-02-01', ends_on: '2026-07-01' };
const second = { id: uuid(6), name: '2º semestre', archived: false, starts_on: '2026-08-01', ends_on: '2026-12-01' };
const baseRules: GradingRules = { mode: 'direct', categories: [], scale: { min: 0, max: 10 },
  rounding: { places: 2, method: 'half-away-from-zero' }, allowProvisional: true, missingWeight: 'equal' };

function result(subjectId: string, periodId: string, grades: [number | null, string][], scale = { min: 0, max: 10 }): GradingResult {
  const rules: GradingRules = { ...baseRules, scale };
  const entries = grades.map(([value, recordedOn], index): GradeRecord => ({ id: uuid(100 + index), subject_id: subjectId, period_id: periodId,
    label: `Prova ${index + 1}`, value, scale_min: scale.min, scale_max: scale.max, weight: 1, recorded_on: recordedOn, source: 'manual',
    grading_profile_id: uuid(9), category_id: null, grade_kind: 'assessment', fixture_external_id: null, fixture_version: null,
    personal_value: null, personal_weight: null, personal_category_id: null, personal_basis_version: null }));
  return { profiles: [{ id: uuid(9), subject_id: subjectId, period_id: periodId, based_on: null, origin: 'manual',
    external_version: null, rules, created_at: '2026-08-01T00:00:00Z' }], entries, portalOriginalCalculation: null, conflictedGradeIds: [],
  profileConflict: false, calculation: { profileId: uuid(9), origin: 'personal', ...calculateGrading(rules, entries.map(row => ({
    id: row.id, categoryId: null, value: row.value, weight: 1, scale }))) } };
}
const task = (n: number, dueAt: string | null, completedAt: string | null): AccountTask => ({ id: uuid(200 + n), title: `Tarefa ${n}`,
  description: '', dueAt, completedAt, subjectId: null, periodId: null, source: 'manual',
  createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' });
const tasks = [task(1, null, '2026-12-02T00:00:00.000Z'), task(2, '2026-12-01T00:00:00.000Z', null), task(3, null, null)];

beforeEach(() => { vi.spyOn(examClient, 'list').mockResolvedValue({ exams: [], complete: true }); });
afterEach(() => { vi.restoreAllMocks(); });

function mockCatalog(subjects = [math, history, old], periods = [second, first]) {
  vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects, periods });
}

it('summarises every active subject of the period with the engine average, target and tasks', async () => {
  mockCatalog();
  const scope = vi.spyOn(gradingClient, 'scope').mockImplementation((_owner, { subjectId, periodId }) => Promise.resolve(
    subjectId === math.id ? result(subjectId, periodId, [[8, '2026-09-10'], [null, '2026-11-20']]) : result(subjectId, periodId, [[6, '2026-10-05']])));
  vi.spyOn(gradingClient, 'target').mockImplementation((_owner, { subjectId }) => Promise.resolve({ target: subjectId === math.id ? 7 : null }));
  render(<ProgressPage user={user} tasks={tasks} onError={vi.fn()} onLogout={vi.fn()} />);

  const summary = within(await screen.findByRole('region', { name: 'Resumo' }, { timeout: 5000 }));
  // (8 + 6) / 2, both on 0 to 10
  expect(summary.getByText('7')).toBeTruthy();
  expect(summary.getByText('Média simples de 2 matérias')).toBeTruthy();
  expect(summary.getByText('1 de 2')).toBeTruthy();
  expect(summary.getByText('de 3 tarefas')).toBeTruthy();
  expect(screen.getByText(/Meta 7 · Precisa de 6/)).toBeTruthy();
  // The archived subject is never requested; every request uses the first active period.
  expect(scope).toHaveBeenCalledTimes(2);
  expect(scope.mock.calls.every(([owner, value]) => owner === user.id && value.periodId === second.id && value.subjectId !== old.id)).toBe(true);
});

it('never shows numbers of the previous period while another one loads', async () => {
  mockCatalog([math]);
  let release: (value: GradingResult) => void = () => {};
  vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
  vi.spyOn(gradingClient, 'scope').mockImplementation((_owner, { subjectId, periodId }) => periodId === second.id
    ? Promise.resolve(result(subjectId, periodId, [[9, '2026-09-10']]))
    : new Promise(resolve => { release = resolve; }));
  render(<ProgressPage user={user} tasks={[]} onError={vi.fn()} onLogout={vi.fn()} />);
  await screen.findByText('Média simples de 1 matéria', undefined, { timeout: 5000 });

  fireEvent.change(screen.getByRole('combobox', { name: 'Período' }), { target: { value: first.id } });
  expect(await screen.findByRole('status')).toBeTruthy();
  expect(screen.queryByText('Média simples de 1 matéria')).toBeNull();
  release(result(math.id, first.id, [[3, '2026-03-10']]));
  const summary = within(await screen.findByRole('region', { name: 'Resumo' }));
  expect(summary.getByText('3')).toBeTruthy();
});

it('reports a failed load instead of showing partial numbers', async () => {
  mockCatalog([math]);
  const failure = new Error('offline');
  vi.spyOn(gradingClient, 'scope').mockRejectedValue(failure);
  vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
  const onError = vi.fn();
  render(<ProgressPage user={user} tasks={[]} onError={onError} onLogout={vi.fn()} />);
  expect(await screen.findByRole('alert', undefined, { timeout: 5000 })).toBeTruthy();
  expect(onError).toHaveBeenCalledWith(failure);
  expect(screen.queryByRole('region', { name: 'Resumo' })).toBeNull();
});

it('explains what to do without subjects or periods', async () => {
  mockCatalog([old], []);
  const scope = vi.spyOn(gradingClient, 'scope');
  render(<ProgressPage user={user} tasks={[]} onError={vi.fn()} onLogout={vi.fn()} />);
  expect(await screen.findByText(/Cadastre pelo menos uma matéria/, undefined, { timeout: 5000 })).toBeTruthy();
  await waitFor(() => expect(scope).not.toHaveBeenCalled());
});

it('keeps the period choice after a failed load and loads again on request', async () => {
  mockCatalog([math]);
  vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
  let failFirst = true;
  const scope = vi.spyOn(gradingClient, 'scope').mockImplementation((_owner, { subjectId, periodId }) => {
    if (periodId === first.id && failFirst) { failFirst = false; return Promise.reject(new Error('limit')); }
    return Promise.resolve(result(subjectId, periodId, [[periodId === first.id ? 4 : 9, '2026-09-10']]));
  });
  const onError = vi.fn();
  render(<ProgressPage user={user} tasks={[]} onError={onError} onLogout={vi.fn()} />);
  await screen.findByText('Média simples de 1 matéria', undefined, { timeout: 5000 });

  fireEvent.change(screen.getByRole('combobox', { name: 'Período' }), { target: { value: first.id } });
  expect(await screen.findByRole('alert')).toHaveTextContent('1º semestre');
  expect(onError).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(within(await screen.findByRole('region', { name: 'Resumo' })).getByText('4')).toBeTruthy();
  expect(scope).toHaveBeenCalledTimes(3);

  fireEvent.change(screen.getByRole('combobox', { name: 'Período' }), { target: { value: second.id } });
  expect(within(await screen.findByRole('region', { name: 'Resumo' })).getByText('9')).toBeTruthy();
});

it('stops requesting further subjects after leaving the page', async () => {
  const many = Array.from({ length: 6 }, (_, n) => ({ id: uuid(300 + n), name: `Matéria ${n}`, archived: false }));
  mockCatalog(many);
  vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
  const pending: (() => void)[] = [];
  const scope = vi.spyOn(gradingClient, 'scope').mockImplementation((_owner, { subjectId, periodId }) =>
    new Promise(resolve => { pending.push(() => resolve(result(subjectId, periodId, []))); }));
  const { unmount } = render(<ProgressPage user={user} tasks={[]} onError={vi.fn()} onLogout={vi.fn()} />);
  await waitFor(() => expect(scope).toHaveBeenCalledTimes(3), { timeout: 5000 });
  unmount();
  pending.forEach(release => release());
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(scope).toHaveBeenCalledTimes(3);
});

it('shows other scales as a table only and reports a failing target request', async () => {
  mockCatalog([math]);
  vi.spyOn(gradingClient, 'scope').mockImplementation((_owner, { subjectId, periodId }) =>
    Promise.resolve(result(subjectId, periodId, [[80, '2026-09-10'], [60, '2026-10-10']], { min: 0, max: 100 })));
  vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
  render(<ProgressPage user={user} tasks={[]} onError={vi.fn()} onLogout={vi.fn()} />);
  expect(within(await screen.findByRole('region', { name: 'Resumo' }, { timeout: 5000 })).getByText('70')).toBeTruthy();
  expect(screen.getAllByText('O gráfico mostra só a escala de 0 a 10. Abra a tabela para ver os valores.')).toHaveLength(2);
  cleanup();

  mockCatalog([math]);
  vi.mocked(gradingClient.target).mockRejectedValue(new Error('offline'));
  const onError = vi.fn();
  render(<ProgressPage user={user} tasks={[]} onError={onError} onLogout={vi.fn()} />);
  expect(await screen.findByRole('alert', undefined, { timeout: 5000 })).toBeTruthy();
  expect(onError).toHaveBeenCalledTimes(1);
});

const examOn = (n: number, scheduledOn: string): AccountExam => ({ id: uuid(300 + n), title: `Prova ${n}`, scheduledOn, subjectId: null,
  periodId: null, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' });

it('zeigt „Provas por semana“ aus den Prüfungen des Kontos', async () => {
  mockCatalog();
  vi.spyOn(gradingClient, 'scope').mockImplementation((_owner, { subjectId, periodId }) => Promise.resolve(result(subjectId, periodId, [])));
  vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
  vi.mocked(examClient.list).mockResolvedValue({ complete: true, exams: [
    examOn(1, '2026-12-14'), examOn(2, '2026-12-16'), examOn(3, '2026-12-20'), examOn(4, '2026-12-22'), examOn(5, '2027-03-01')] });
  // Mittwoch, 16.12.2026
  render(<ProgressPage user={user} tasks={[]} onError={vi.fn()} onLogout={vi.fn()} now={() => new Date(2026, 11, 16, 9)} />);
  const card = within(await screen.findByRole('region', { name: 'Provas por semana' }));
  await waitFor(() => expect(card.queryByRole('status')).not.toBeInTheDocument());
  expect(examClient.list).toHaveBeenCalledWith(user.id);
  fireEvent.click(card.getByRole('button', { name: 'Ver tabela' }));
  const rows = within(card.getByRole('table', { name: 'Provas por semana' })).getAllByRole('row').slice(1).map(row => row.textContent);
  // 14.12. ist schon vorbei und zählt nicht; die Jahreswoche zeigt das Jahr nur beim neuen Jahr.
  expect(rows.slice(0, 3)).toEqual(['Semana de 14/12 a 20/12' + '2', 'Semana de 21/12 a 27/12' + '1', 'Semana de 28/12 a 03/01/2027' + '0']);
  expect(rows).toHaveLength(8);
});

it('zeigt einen Hinweis ohne Prüfungen und bei einem Ladefehler', async () => {
  mockCatalog();
  vi.spyOn(gradingClient, 'scope').mockImplementation((_owner, { subjectId, periodId }) => Promise.resolve(result(subjectId, periodId, [])));
  vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
  const view = render(<ProgressPage user={user} tasks={[]} onError={vi.fn()} onLogout={vi.fn()} />);
  expect(await screen.findByText(/Nenhuma prova nas próximas oito semanas/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Provas' })).toHaveAttribute('href', '/account/exams');
  view.unmount();
  const failure = new Error('offline');
  vi.mocked(examClient.list).mockRejectedValue(failure);
  const onError = vi.fn();
  render(<ProgressPage user={user} tasks={[]} onError={onError} onLogout={vi.fn()} />);
  expect(await screen.findByText('Não foi possível carregar as provas.')).toBeInTheDocument();
  expect(onError).toHaveBeenCalledWith(failure);
  expect(screen.getByRole('heading', { name: 'Média por matéria' })).toBeInTheDocument();
});
