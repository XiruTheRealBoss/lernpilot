import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accountClient, ApiError, examClient, gradingClient, MAX_TASKS, type AccountExam, type AccountTask } from '../account/client';
import LocalAccountApp from '../account/LocalAccountApp';
import { addChange, closeCopy, keepsCopy, keepTasks, KEPT_DAYS, readCopy, refreshCopy, sendChanges, startCopy } from './offlineCopy';

const a = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.test' };
const b = { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.test' };
const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
const task: AccountTask = { id: '33333333-3333-4333-8333-333333333333', title: 'Redação', description: 'texto longo', dueAt: null, completedAt: null,
  subjectId: null, periodId: null, source: 'manual', createdAt: '2026-11-27T12:00:00Z', updatedAt: '2026-11-27T12:00:00Z' };
const exam: AccountExam = { id: '44444444-4444-4444-8444-444444444444', title: 'Prova de História', scheduledOn: day, subjectId: '55555555-5555-4555-8555-555555555555', periodId: null,
  createdAt: '2026-11-27T12:00:00Z', updatedAt: '2026-11-27T12:00:00Z' };
const noAnswer = new ApiError(0, 'UNAVAILABLE', 'Sem resposta.');
const stored = () => localStorage.getItem('lernpilot:sem-internet') ?? '';

beforeEach(() => {
  localStorage.clear(); window.history.replaceState(null, '', '/account');
  vi.spyOn(accountClient, 'me').mockResolvedValue(a);
  vi.spyOn(accountClient, 'tasks').mockResolvedValue([task]);
  vi.spyOn(accountClient, 'create').mockResolvedValue(task);
  vi.spyOn(accountClient, 'complete').mockResolvedValue({ ...task, completedAt: '2027-01-02T10:00:00Z' });
  vi.spyOn(accountClient, 'logout').mockResolvedValue();
  vi.spyOn(accountClient, 'sessions').mockResolvedValue([]);
  vi.spyOn(examClient, 'list').mockResolvedValue({ exams: [exam], complete: true });
  vi.spyOn(examClient, 'create').mockResolvedValue(exam);
  vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [{ id: exam.subjectId!, name: 'História', archived: false }], periods: [], profiles: [] } as never);
});
afterEach(() => { vi.useRealTimers(); window.history.replaceState(null, '', '/'); });

describe('copy on the device', () => {
  it('keeps nothing until it is turned on, and then only what is needed to read', async () => {
    await refreshCopy(a.id); keepTasks(a.id, [task]);
    expect(stored()).toBe('');
    startCopy(a.id); await refreshCopy(a.id);
    expect(readCopy()).toMatchObject({ owner: a.id, tasks: [{ title: 'Redação' }], exams: [{ title: 'Prova de História', subject: 'História' }] });
    for (const secret of ['texto longo', a.email, 'csrf', 'token']) expect(stored()).not.toContain(secret);
  });

  it('survives one lesson more than the list holds, with what was not sent yet', () => {
    startCopy(a.id);
    addChange(a.id, { kind: 'lesson', title: 'Ainda não enviada', dueAt: null });
    keepTasks(a.id, Array.from({ length: MAX_TASKS + 1 }, () => task));
    expect(readCopy()?.changes).toMatchObject([{ title: 'Ainda não enviada' }]);
    expect(readCopy()?.tasks).toHaveLength(MAX_TASKS);
  });

  it('never gives a copy to another account', async () => {
    startCopy(a.id); await refreshCopy(a.id);
    addChange(a.id, { kind: 'lesson', title: 'Só de A', dueAt: null });
    expect(addChange(b.id, { kind: 'lesson', title: 'De B', dueAt: null })).toBe(false);
    keepTasks(b.id, [{ ...task, title: 'De B' }]);
    expect(stored()).not.toContain('De B');
    await sendChanges(b.id);
    expect(stored()).toBe('');
    expect(accountClient.create).not.toHaveBeenCalled();
  });

  it('is gone after too long without the server, or when it was tampered with', async () => {
    startCopy(a.id); await refreshCopy(a.id);
    vi.useFakeTimers(); vi.setSystemTime(Date.now() + KEPT_DAYS * 86_400_000 + 1000);
    expect(readCopy()).toBeNull(); expect(stored()).toBe('');
    localStorage.setItem('lernpilot:sem-internet', '{"owner":1}');
    expect(readCopy()).toBeNull(); expect(stored()).toBe('');
  });

  it('sends what was changed, in order, and only the last tick of a lesson', async () => {
    startCopy(a.id);
    addChange(a.id, { kind: 'done', task: task.id, title: 'Redação', completedAt: null });
    addChange(a.id, { kind: 'lesson', title: 'Ler', dueAt: null });
    addChange(a.id, { kind: 'exam', title: 'Química', scheduledOn: day });
    addChange(a.id, { kind: 'done', task: task.id, title: 'Redação', completedAt: '2027-01-02T10:00:00.000Z' });
    expect(await sendChanges(a.id)).toEqual({ sent: 3, refused: [] });
    expect(accountClient.create).toHaveBeenCalledExactlyOnceWith('Ler', null, a.id);
    expect(examClient.create).toHaveBeenCalledExactlyOnceWith(a.id, { title: 'Química', scheduledOn: day });
    expect(accountClient.complete).toHaveBeenCalledExactlyOnceWith(task.id, '2027-01-02T10:00:00.000Z', a.id);
    expect(readCopy()!.changes).toEqual([]);
  });

  it('does not create a lesson twice when only the answer got lost', async () => {
    startCopy(a.id); addChange(a.id, { kind: 'lesson', title: 'Ler', dueAt: null });
    vi.mocked(accountClient.create).mockRejectedValueOnce(noAnswer);
    expect(await sendChanges(a.id)).toEqual({ sent: 0, refused: [] });
    expect(readCopy()!.changes).toHaveLength(1);
    vi.mocked(accountClient.tasks).mockResolvedValue([{ ...task, title: 'Ler', createdAt: new Date().toISOString() }]);
    expect(await sendChanges(a.id)).toEqual({ sent: 1, refused: [] });
    expect(accountClient.create).toHaveBeenCalledTimes(1);
  });

  it('names what the server refuses and sends the rest', async () => {
    startCopy(a.id);
    addChange(a.id, { kind: 'done', task: task.id, title: 'Apagada', completedAt: null }); addChange(a.id, { kind: 'lesson', title: 'Ler', dueAt: null });
    vi.mocked(accountClient.complete).mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'x'));
    expect(await sendChanges(a.id)).toEqual({ sent: 1, refused: ['Apagada'] });
  });

  it('shows nothing any more after the session ended, but keeps unsent changes for the same account', async () => {
    startCopy(a.id); await refreshCopy(a.id); addChange(a.id, { kind: 'lesson', title: 'Ler', dueAt: null });
    closeCopy();
    expect(readCopy()).toMatchObject({ tasks: null, exams: null, changes: [{ title: 'Ler' }] });
    expect(keepsCopy(a.id)).toBe(true);
  });
});

describe('account without internet', () => {
  const offline = () => screen.findByRole('region', { name: 'Sem internet' });

  it('is turned on under "Minha conta" and off again', async () => {
    window.history.replaceState(null, '', '/account/data');
    render(<LocalAccountApp />);
    const box = await screen.findByRole('checkbox', { name: 'Guardar lições e provas neste aparelho' });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(await screen.findByText('Pronto. As lições e provas ficam neste aparelho.')).toBeInTheDocument();
    expect(readCopy()!.exams).toHaveLength(1);
    fireEvent.click(box);
    await waitFor(() => expect(stored()).toBe(''));
  });

  it('opens without the server, takes changes and sends them when it is back', async () => {
    startCopy(a.id); await refreshCopy(a.id);
    vi.mocked(accountClient.me).mockRejectedValue(noAnswer);
    render(<LocalAccountApp />);
    await offline();
    fireEvent.click(screen.getByRole('checkbox', { name: /Redação/ }));
    const form = screen.getByRole('form', { name: 'Nova lição' });
    fireEvent.change(within(form).getByLabelText('Nova lição'), { target: { value: ' Ler ' } }); fireEvent.submit(form);
    expect(screen.getByRole('status')).toHaveTextContent('2 mudanças esperam para ser enviadas.');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Seções' })).getByRole('link', { name: 'Provas' }));
    expect(await screen.findByText('Prova de História')).toBeInTheDocument();
    expect(accountClient.create).not.toHaveBeenCalled();
    window.history.pushState(null, '', '/account'); act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    vi.mocked(accountClient.me).mockResolvedValue(a);
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(await screen.findByText('2 mudanças feitas sem internet foram enviadas.')).toBeInTheDocument();
    expect(accountClient.create).toHaveBeenCalledExactlyOnceWith('Ler', null, a.id);
    expect(screen.queryByRole('region', { name: 'Sem internet' })).not.toBeInTheDocument();
  });

  it('deletes the copy on signing out, also without internet', async () => {
    startCopy(a.id); await refreshCopy(a.id);
    vi.mocked(accountClient.me).mockRejectedValue(noAnswer); vi.mocked(accountClient.logout).mockRejectedValue(noAnswer);
    render(<LocalAccountApp />);
    await offline();
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    expect(stored()).toBe('');
    expect(await screen.findByRole('region', { name: 'Saída não confirmada' })).toBeInTheDocument();
    expect(screen.queryByText('Redação')).not.toBeInTheDocument();
  });

  it('shows the sign-in form and no copy once the server says that the session ended', async () => {
    startCopy(a.id); await refreshCopy(a.id);
    vi.mocked(accountClient.me).mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'x'));
    const first = render(<LocalAccountApp />);
    expect(await screen.findByRole('region', { name: 'Autenticação de teste' })).toBeInTheDocument();
    first.unmount();
    vi.mocked(accountClient.me).mockRejectedValue(noAnswer);
    render(<LocalAccountApp />);
    await waitFor(() => expect(screen.queryByText('Verificando sessão…')).not.toBeInTheDocument());
    expect(screen.queryByText('Redação')).not.toBeInTheDocument();
  });

  it('deletes the copy of whoever was here before', async () => {
    startCopy(a.id); await refreshCopy(a.id);
    vi.mocked(accountClient.me).mockResolvedValue(b); vi.mocked(accountClient.tasks).mockResolvedValue([]);
    render(<LocalAccountApp />);
    expect(await screen.findByRole('region', { name: 'Área protegida' })).toBeInTheDocument();
    expect(stored()).toBe('');
  });

  it('keeps a page that is being used when one check gets no answer', async () => {
    startCopy(a.id);
    render(<LocalAccountApp />);
    await screen.findByText('Redação');
    vi.mocked(accountClient.me).mockRejectedValue(noAnswer);
    act(() => { window.dispatchEvent(new Event('focus')); });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Área protegida' })).toBeInTheDocument();
  });
});
