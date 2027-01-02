import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, examClient, gradingClient, type AccountExam } from '../account/client';
import { ExamsPage } from './ExamsPage';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const user = { id: uuid(1), email: 'example@example.test' };
const math = { id: uuid(2), name: 'Matemática', archived: false };
const old = { id: uuid(3), name: 'Arquivada', archived: true };
const now = () => new Date(2027, 2, 17, 10, 0); // Mittwoch, 17.03.2027
const exam = (n: number, title: string, scheduledOn: string, subjectId: string | null = null): AccountExam => ({
  id: uuid(100 + n), title, scheduledOn, subjectId, periodId: null, createdAt: '2027-03-01T00:00:00.000Z', updatedAt: '2027-03-01T00:00:00.000Z' });

afterEach(() => { vi.restoreAllMocks(); });

function setup(exams: AccountExam[], complete = true) {
  vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [math, old], periods: [] });
  vi.spyOn(examClient, 'list').mockResolvedValue({ exams, complete });
  const onError = vi.fn();
  render(<ExamsPage user={user} onError={onError} now={now} />);
  return onError;
}

it('zeigt kommende Prüfungen nach Datum mit Countdown und Fach, vergangene eingeklappt', async () => {
  setup([exam(1, 'Prova de História', '2027-03-25'), exam(2, 'Prova de Matemática', '2027-03-17', math.id),
    exam(3, 'Prova antiga', '2027-03-10'), exam(4, 'Prova do arquivo', '2027-04-01', old.id)]);
  const upcoming = within(await screen.findByRole('region', { name: 'Próximas provas' }));
  const items = upcoming.getAllByRole('listitem').map(item => item.textContent);
  expect(items[0]).toContain('Prova de Matemática');
  expect(items[0]).toContain('17/03 · Matemática');
  expect(items[0]).toContain('Hoje');
  expect(items[1]).toContain('Faltam 8 dias');
  expect(items[2]).toContain('Arquivada');
  expect(screen.getByText('Provas passadas (1)')).toBeInTheDocument();
  expect(screen.getByText('Há 7 dias')).toBeInTheDocument();
  expect(examClient.list).toHaveBeenCalledWith(user.id);
  fireEvent.click(screen.getByRole('button', { name: 'Marcar prova' }));
  // Archived subjects are not offered for new exams.
  expect(within(screen.getByLabelText('Matéria (opcional)')).queryByRole('option', { name: 'Arquivada' })).not.toBeInTheDocument();
});

it('legt eine Prüfung an, ändert sie und löscht sie', async () => {
  setup([]);
  expect(await screen.findByText('Nenhuma prova marcada. Use “Marcar prova” para guardar a próxima.')).toBeInTheDocument();
  const created = exam(5, 'Prova de Matemática', '2027-03-30', math.id);
  const create = vi.spyOn(examClient, 'create').mockResolvedValue(created);
  fireEvent.click(screen.getByRole('button', { name: 'Marcar prova' }));
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: '  Prova de Matemática ' } });
  fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-03-30' } });
  fireEvent.change(screen.getByLabelText('Matéria (opcional)'), { target: { value: math.id } });
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar prova' }));
  expect(await screen.findByText('Prova salva.')).toBeInTheDocument();
  expect(create).toHaveBeenCalledWith(user.id, { title: 'Prova de Matemática', scheduledOn: '2027-03-30', subjectId: math.id });
  expect(screen.getByText('Faltam 13 dias')).toBeInTheDocument();

  const update = vi.spyOn(examClient, 'update').mockResolvedValue({ ...created, scheduledOn: '2027-03-31', subjectId: null });
  fireEvent.click(screen.getByRole('button', { name: 'Editar Prova de Matemática' }));
  expect(screen.getByLabelText('Título')).toHaveValue('Prova de Matemática');
  fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-03-31' } });
  fireEvent.change(screen.getByLabelText('Matéria (opcional)'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
  expect(await screen.findByText('Prova atualizada.')).toBeInTheDocument();
  expect(update).toHaveBeenCalledWith(user.id, created.id, { title: 'Prova de Matemática', scheduledOn: '2027-03-31', subjectId: null });
  expect(screen.getByText('Faltam 14 dias')).toBeInTheDocument();

  const remove = vi.spyOn(examClient, 'remove').mockResolvedValue(undefined);
  const asked = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Excluir Prova de Matemática' }));
  expect(asked).toHaveBeenCalledWith('Excluir “Prova de Matemática”?');
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Excluir Prova de Matemática' }));
  expect(await screen.findByText('Prova "Prova de Matemática" excluída.')).toBeInTheDocument();
  expect(remove).toHaveBeenCalledWith(user.id, created.id);
  expect(screen.getByText('Nenhuma prova marcada. Use “Marcar prova” para guardar a próxima.')).toBeInTheDocument();
});

it('meldet Fehler und gibt sie an die Konto-App weiter', async () => {
  const onError = setup([]);
  await screen.findByText('Nenhuma prova marcada. Use “Marcar prova” para guardar a próxima.');
  const failure = new ApiError(400, 'INVALID_REFERENCE', 'Confira os campos informados.');
  vi.spyOn(examClient, 'create').mockRejectedValue(failure);
  fireEvent.click(screen.getByRole('button', { name: 'Marcar prova' }));
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Prova' } });
  fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-03-30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar prova' }));
  expect(await screen.findByText('Não foi possível salvar a prova.')).toBeInTheDocument();
  expect(onError).toHaveBeenCalledWith(failure);
  expect(screen.getByLabelText('Título')).toHaveValue('Prova');
});

it('zeigt einen Ladefehler mit neuem Versuch', async () => {
  vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [], periods: [] });
  const list = vi.spyOn(examClient, 'list').mockRejectedValueOnce(new ApiError(503, 'UNAVAILABLE', 'x')).mockResolvedValue({ exams: [], complete: true });
  render(<ExamsPage user={user} onError={vi.fn()} now={now} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar as provas.');
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  expect(await screen.findByText('Nenhuma prova marcada. Use “Marcar prova” para guardar a próxima.')).toBeInTheDocument();
});

it('weist auf eine abgeschnittene Liste hin', async () => {
  setup([exam(1, 'Prova', '2027-03-20')], false);
  expect(await screen.findByRole('note')).toHaveTextContent('primeiras 500 provas');
});

it('does not offer an exam again that was saved while the tab was hidden', async () => {
  vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [math], periods: [] });
  vi.spyOn(examClient, 'list').mockResolvedValue({ exams: [], complete: true });
  let answer = (_saved: AccountExam) => {};
  vi.spyOn(examClient, 'create').mockReturnValue(new Promise(resolve => { answer = resolve; }));
  const place = {};
  const show = () => render(<ExamsPage user={user} onError={vi.fn()} place={place} now={now} />);
  const { unmount } = show();
  fireEvent.click(await screen.findByRole('button', { name: 'Marcar prova' }));
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Prova de Química' } });
  fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-03-30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar prova' }));
  unmount();
  await act(async () => answer(exam(7, 'Prova de Química', '2027-03-30')));
  show();
  await screen.findByRole('region', { name: 'Próximas provas' });
  expect(screen.queryByLabelText('Título')).not.toBeInTheDocument();
});

it('keeps an exam that could not be saved while the tab was hidden', async () => {
  vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [math], periods: [] });
  vi.spyOn(examClient, 'list').mockResolvedValue({ exams: [], complete: true });
  let refuse = (_failure: Error) => {};
  vi.spyOn(examClient, 'create').mockReturnValue(new Promise((_resolve, reject) => { refuse = reject; }));
  const place = {};
  const show = () => render(<ExamsPage user={user} onError={vi.fn()} place={place} now={now} />);
  const { unmount } = show();
  fireEvent.click(await screen.findByRole('button', { name: 'Marcar prova' }));
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Prova de Química' } });
  fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-03-30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar prova' }));
  unmount();
  await act(async () => refuse(new ApiError(0, 'UNAVAILABLE', '')));
  show();
  expect(await screen.findByLabelText('Título')).toHaveValue('Prova de Química');
});
