import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { StudySession } from '../../shared/contracts/study-plan';
import { ApiError, examClient, type AccountExam } from '../account/client';
import { StudyPlan, type PlanPlace } from './StudyPlan';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const exam = { id: uuid(9), title: 'Prova de Matemática', scheduledOn: '2027-03-20' } as AccountExam;
const row = (n: number, day: string, kind: StudySession['kind'], topic: string, done = false): StudySession => ({ id: uuid(n), day, kind, topic, done });
const saved = [row(1, '2027-03-17', 'learn', 'Frações'), row(2, '2027-03-18', 'learn', 'Funções'), row(3, '2027-03-19', 'review', 'Frações'), row(4, '2027-03-19', 'review', 'Funções')];
const onError = vi.fn();

beforeEach(() => {
  onError.mockReset();
  vi.spyOn(examClient, 'plan').mockResolvedValue([]);
  vi.spyOn(examClient, 'savePlan').mockResolvedValue(saved);
  vi.spyOn(examClient, 'tick').mockResolvedValue();
});
const show = (place: PlanPlace = { examId: exam.id }, today = '2027-03-17', of = exam) => render(<StudyPlan owner={uuid(1)} exam={of} today={today} place={place} onError={onError} />);
const field = () => screen.findByLabelText('O que cai na prova? Escreva um tema por linha.');

it('makes a plan from the topics and ticks it off', async () => {
  show();
  fireEvent.change(await field(), { target: { value: 'Frações\nFunções\n' } });
  fireEvent.click(screen.getByRole('button', { name: 'Criar plano' }));
  expect(await screen.findByText('0 de 4 feitas')).toBeInTheDocument();
  expect(vi.mocked(examClient.savePlan).mock.calls[0][2].map(({ day, kind, topic }) => `${day} ${kind} ${topic}`)).toEqual(
    ['2027-03-17 learn Frações', '2027-03-18 learn Funções', '2027-03-19 review Frações', '2027-03-19 review Funções']);
  expect(screen.getByText('17/03 · Hoje')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Estudar: Frações'));
  expect(screen.getByText('1 de 4 feitas')).toBeInTheDocument();
  await waitFor(() => expect(examClient.tick).toHaveBeenCalledExactlyOnceWith(uuid(1), exam.id, uuid(1), true));
});

it('takes the tick back when the server refuses it', async () => {
  vi.mocked(examClient.plan).mockResolvedValue(saved);
  vi.mocked(examClient.tick).mockRejectedValue(new ApiError(503, 'UNAVAILABLE', 'Fora do ar.'));
  show();
  fireEvent.click(await screen.findByLabelText('Estudar: Frações'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Fora do ar.');
  expect(screen.getByLabelText('Estudar: Frações')).not.toBeChecked();
  expect(onError).not.toHaveBeenCalled();
});

it('offers a new plan for what was left behind, without the topics already studied', async () => {
  vi.mocked(examClient.plan).mockResolvedValue([{ ...saved[0], done: true }, ...saved.slice(1)]);
  show(undefined, '2027-03-18', exam);
  expect(await screen.findByText('1 de 4 feitas')).toBeInTheDocument();
  expect(screen.queryByRole('note')).not.toBeInTheDocument();
  vi.mocked(examClient.plan).mockResolvedValue([{ ...saved[0], done: true }, ...saved.slice(1)]);
  show({ examId: exam.id }, '2027-03-19', { ...exam, scheduledOn: '2027-03-25' });
  expect(await screen.findByText('A data da prova mudou. Refaça o plano para acertar os dias.')).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole('button', { name: 'Refazer o plano' })[1]);
  expect(await field()).toHaveValue('Frações\nFunções');
  fireEvent.click(screen.getByRole('button', { name: 'Criar plano' }));
  await waitFor(() => expect(examClient.savePlan).toHaveBeenCalled());
  const sessions = vi.mocked(examClient.savePlan).mock.calls[0][2];
  expect(sessions.filter(item => item.kind === 'learn').map(item => item.topic)).toEqual(['Funções']);
  expect(sessions[sessions.length - 1].day).toBe('2027-03-24');
});

it('says what fell behind, refuses too many topics, and keeps what was typed', async () => {
  vi.mocked(examClient.plan).mockResolvedValue(saved);
  const place: PlanPlace = { examId: exam.id };
  const first = show(place, '2027-03-19');
  expect(await screen.findByText(/Ficou algo para trás/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Refazer o plano' }));
  fireEvent.change(await field(), { target: { value: Array.from({ length: 31 }, (_, n) => `Tema ${n}`).join('\n') } });
  expect(screen.getByRole('alert')).toHaveTextContent('São no máximo 30 temas. Junte alguns.');
  expect(screen.getByRole('button', { name: 'Criar plano' })).toBeDisabled();
  fireEvent.change(await field(), { target: { value: 'Só isto' } });
  first.unmount(); show(place, '2027-03-19');
  expect(await field()).toHaveValue('Só isto');
});
