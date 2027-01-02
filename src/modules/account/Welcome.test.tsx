import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ApiError, examClient, gradingClient, type AccountExam } from './client';
import { Welcome, type WelcomePlace } from './Welcome';

const owner = '11111111-1111-4111-8111-111111111111';
const id = (number: number) => `33333333-3333-4333-8333-${String(number).padStart(12, '0')}`;
const now = () => new Date(2027, 2, 10, 15);
const onError = vi.fn();
let created = 0;

beforeEach(() => {
  localStorage.clear(); onError.mockReset(); created = 0;
  vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [], periods: [] });
  vi.spyOn(gradingClient, 'subject').mockImplementation(async (_owner, { name }) => ({ id: id(++created), name, archived: false }));
  vi.spyOn(gradingClient, 'period').mockImplementation(async (_owner, input) => ({ id: id(50), name: input.name, archived: false, starts_on: input.startsOn, ends_on: input.endsOn }));
  vi.spyOn(gradingClient, 'saveTarget').mockResolvedValue({ target: 8 });
  vi.spyOn(examClient, 'list').mockResolvedValue({ exams: [], complete: true });
  vi.spyOn(examClient, 'create').mockResolvedValue({} as AccountExam);
});
const show = (place: WelcomePlace = {}) => render(<Welcome owner={owner} onError={onError} place={place} now={now} />);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

it('leads from the subjects to the exam and the target, with the progress in sight', async () => {
  show();
  expect(await screen.findByText('Primeiros passos: 1 de 3')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Matemática')); fireEvent.click(screen.getByLabelText('História'));
  fireEvent.change(screen.getByLabelText('Outras, separadas por vírgula'), { target: { value: 'Robótica, matemática, ' } });
  press('Continuar');
  expect(await screen.findByText('Primeiros passos: 2 de 3')).toBeInTheDocument();
  expect(vi.mocked(gradingClient.subject).mock.calls.map(call => call[1].name)).toEqual(['Matemática', 'História', 'Robótica']);
  expect(screen.getByRole('heading', { name: 'Qual é a sua próxima prova?' })).toHaveFocus();
  fireEvent.change(screen.getByLabelText('Matéria'), { target: { value: id(1) } });
  fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-03-15' } });
  press('Continuar');
  expect(await screen.findByText('Primeiros passos: 3 de 3')).toBeInTheDocument();
  expect(examClient.create).toHaveBeenCalledExactlyOnceWith(owner, { title: 'Prova de Matemática', scheduledOn: '2027-03-15', subjectId: id(1) });
  fireEvent.change(screen.getByLabelText('Meta de 0 a 10'), { target: { value: '8,5' } });
  press('Concluir');
  expect(await screen.findByRole('heading', { name: 'Pronto, é só isso!' })).toBeInTheDocument();
  expect(gradingClient.period).toHaveBeenCalledExactlyOnceWith(owner, { name: 'Ano letivo 2027', startsOn: '2027-01-01', endsOn: '2027-12-31' });
  expect(vi.mocked(gradingClient.saveTarget).mock.calls.map(call => call[1])).toEqual([1, 2, 3].map(number => ({ subjectId: id(number), periodId: id(50), target: 8.5 })));
});

it('skips one step or all of them, and does not come back', async () => {
  const { unmount, container } = show();
  await screen.findByText('Primeiros passos: 1 de 3');
  press('Pular este passo');
  expect(screen.getByText('Primeiros passos: 2 de 3')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Prova final' } }); // no subject to choose from
  press('Pular tudo');
  expect(container).toBeEmptyDOMElement();
  unmount(); vi.mocked(gradingClient.catalog).mockClear();
  expect(show().container).toBeEmptyDOMElement();
  expect(gradingClient.catalog).not.toHaveBeenCalled();
  expect(gradingClient.subject).not.toHaveBeenCalled(); expect(examClient.create).not.toHaveBeenCalled();
});

it('goes on at the same step after a reload, and keeps what was typed while the page was away', async () => {
  const place: WelcomePlace = {};
  const first = show(place);
  await screen.findByText('Primeiros passos: 1 de 3');
  press('Pular este passo');
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Prova final' } });
  first.unmount();
  const back = show(place);
  expect(await screen.findByLabelText('Título')).toHaveValue('Prova final');
  back.unmount(); show();
  expect(await screen.findByText('Primeiros passos: 2 de 3')).toBeInTheDocument();
});

it('leaves alone an account that is already in use', async () => {
  vi.mocked(examClient.list).mockResolvedValue({ exams: [{} as AccountExam], complete: true });
  const { container } = show();
  await waitFor(() => expect(localStorage.getItem('lernpilot:primeiros-passos')).toBe(`${owner} end`));
  expect(container).toBeEmptyDOMElement();
});

it('creates nothing twice when the server fails in between', async () => {
  show(); await screen.findByText('Primeiros passos: 1 de 3');
  fireEvent.click(screen.getByLabelText('Física')); fireEvent.click(screen.getByLabelText('Artes'));
  const create = vi.mocked(gradingClient.subject);
  create.mockResolvedValueOnce({ id: id(1), name: 'Física', archived: false }).mockRejectedValueOnce(new ApiError(503, 'UNAVAILABLE', 'Fora do ar.'));
  press('Continuar');
  expect(await screen.findByRole('alert')).toHaveTextContent('Fora do ar.');
  expect(onError).not.toHaveBeenCalled();
  press('Continuar');
  await screen.findByText('Primeiros passos: 2 de 3');
  expect(create.mock.calls.map(call => call[1].name)).toEqual(['Física', 'Artes', 'Artes']);
});

it('uses the period the student already has, and says when the session is over', async () => {
  vi.mocked(gradingClient.catalog).mockResolvedValue({ subjects: [{ id: id(1), name: 'Artes', archived: false }], periods: [{ id: id(9), name: '1º semestre', archived: false, starts_on: '2027-02-01', ends_on: '2027-06-30' }] });
  localStorage.setItem('lernpilot:primeiros-passos', `${owner} target`);
  show();
  fireEvent.change(await screen.findByLabelText('Meta de 0 a 10'), { target: { value: '7' } });
  vi.mocked(gradingClient.saveTarget).mockRejectedValueOnce(new ApiError(401, 'UNAUTHENTICATED', 'Sessão encerrada.'));
  press('Concluir');
  await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
  expect(gradingClient.period).not.toHaveBeenCalled();
  expect(gradingClient.saveTarget).toHaveBeenCalledWith(owner, { subjectId: id(1), periodId: id(9), target: 7 });
});

it('goes on with the next step when the exam was saved while the tab was hidden', async () => {
  let answer = (_saved: AccountExam) => {};
  vi.mocked(examClient.create).mockReturnValue(new Promise(resolve => { answer = resolve; }));
  const place: WelcomePlace = {};
  const { unmount } = show(place);
  fireEvent.click(await screen.findByLabelText('Matemática')); press('Continuar');
  fireEvent.change(await screen.findByLabelText('Matéria'), { target: { value: id(1) } });
  fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2027-03-15' } });
  press('Continuar');
  unmount();
  await act(async () => answer({} as AccountExam));
  vi.mocked(gradingClient.catalog).mockResolvedValue({ subjects: [{ id: id(1), name: 'Matemática', archived: false }], periods: [] });
  show(place);
  expect(await screen.findByText('Primeiros passos: 3 de 3')).toBeInTheDocument();
});
