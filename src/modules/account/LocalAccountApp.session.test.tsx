import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LocalAccountApp from './LocalAccountApp';
import { accountClient, ApiError, examClient, gradingClient, type AccountTask, type AccountUser } from './client';
import { USUAL_RULES } from '../grades/GradeCenterForms';
import { SESSION_CHANNEL, SESSION_STORAGE_KEYS } from './sessionSignal';

// Q3 repair: cross-tab invalidation and lifecycle locking. Another tab is simulated with a real BroadcastChannel.
const a = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.test' };
const b = { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.test' };
const task = (title: string): AccountTask => ({
  id: crypto.randomUUID(), title, description: '', dueAt: null, completedAt: null, subjectId: null, periodId: null,
  source: 'manual', createdAt: '2026-11-27T12:00:00Z', updatedAt: '2026-11-27T12:00:00Z',
});
const privateA = task('Tarefa privada A');
const unauthenticated = () => new ApiError(401, 'UNAUTHENTICATED', 'Sessão alterada ou encerrada. Entre novamente.');
function deferred<T>() {
  let resolve!: (value: T) => void; let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
let otherTab: BroadcastChannel;
let heard: unknown[];
let visibility: DocumentVisibilityState = 'visible';
const send = (kind: 'signed-out' | 'changed') => otherTab.postMessage({ type: 'lp-session-invalidated', kind });
const protectedArea = () => screen.queryByRole('region', { name: 'Área protegida' });
function pageTransition(type: 'pagehide' | 'pageshow', persisted: boolean) {
  const event = new Event(type);
  Object.defineProperty(event, 'persisted', { value: persisted });
  act(() => { window.dispatchEvent(event); });
}
function setVisibility(next: DocumentVisibilityState) {
  visibility = next;
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
}
async function showA() {
  render(<LocalAccountApp />);
  expect(await screen.findByText(privateA.title)).toBeInTheDocument();
}

describe('Q3: cross-tab session invalidation', () => {
  beforeEach(() => {
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    vi.spyOn(accountClient, 'me').mockResolvedValue(a);
    vi.spyOn(accountClient, 'tasks').mockResolvedValue([privateA]);
    vi.spyOn(accountClient, 'logout').mockResolvedValue();
    heard = [];
    otherTab = new BroadcastChannel(SESSION_CHANNEL);
    otherTab.onmessage = event => { heard.push(event.data); };
  });
  afterEach(() => { cleanup(); otherTab.close(); localStorage.clear(); window.history.replaceState(null, '', '/'); vi.unstubAllGlobals(); });

  it('locks immediately when another tab logs out, without focus and without waiting for the server', async () => {
    await showA();
    const meCalls = vi.mocked(accountClient.me).mock.calls.length;
    send('signed-out');
    await waitFor(() => expect(protectedArea()).not.toBeInTheDocument());
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
    expect(screen.queryByText(a.email)).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('encerrada em outra aba');
    expect(accountClient.me).toHaveBeenCalledTimes(meCalls);
  });

  it('gives back the test being written after the tab was hidden, and only to the same account', async () => {
    vi.spyOn(examClient, 'list').mockResolvedValue({ exams: [], complete: true });
    vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [], periods: [] });
    await showA();
    fireEvent.click(screen.getByRole('link', { name: 'Provas' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Marcar prova' }));
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Prova de Biologia' } });
    setVisibility('hidden');
    expect(screen.queryByLabelText('Título')).not.toBeInTheDocument();
    setVisibility('visible');
    expect(await screen.findByLabelText('Título')).toHaveValue('Prova de Biologia');
    vi.mocked(accountClient.me).mockResolvedValue(b);
    setVisibility('hidden');
    setVisibility('visible');
    await screen.findByRole('region', { name: 'Autenticação de teste' });
    expect(screen.queryByDisplayValue('Prova de Biologia')).not.toBeInTheDocument();
  });

  it('changes the title and the day of a lesson', async () => {
    const edit = vi.spyOn(accountClient, 'edit').mockImplementation((id, title, dueAt) => Promise.resolve({ ...privateA, id, title, dueAt }));
    await showA();
    fireEvent.click(screen.getByRole('button', { name: `Editar ${privateA.title}` }));
    const form = within(screen.getByRole('form', { name: `Editar ${privateA.title}` }));
    fireEvent.change(form.getByLabelText('Lição'), { target: { value: 'Lista 4 ' } });
    fireEvent.change(form.getByLabelText('Entrega (opcional)'), { target: { value: '2027-02-10' } });
    // a look at another app does not undo what was typed
    setVisibility('hidden');
    setVisibility('visible');
    expect(await screen.findByLabelText('Lição')).toHaveValue('Lista 4 ');
    fireEvent.click(screen.getByRole('link', { name: 'Provas' }));
    fireEvent.click(screen.getByRole('link', { name: 'Lições' }));
    expect(await screen.findByLabelText('Lição')).toHaveValue('Lista 4 ');
    fireEvent.submit(screen.getByRole('form', { name: `Editar ${privateA.title}` }));
    expect(await screen.findByText(/Lista 4/)).toBeInTheDocument();
    expect(edit).toHaveBeenCalledExactlyOnceWith(privateA.id, 'Lista 4', new Date('2027-02-10T23:59:00').toISOString(), a.id);
    expect(screen.queryByRole('form', { name: /^Editar/ })).not.toBeInTheDocument();
  });

  it('takes a test to the report card with its name, day, subject and period filled in', async () => {
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    vi.spyOn(examClient, 'list').mockResolvedValue({ complete: true, exams: [{ id: id(1), title: 'Prova de Física', scheduledOn: '2099-03-10', subjectId: id(3), periodId: null, createdAt: '2026-11-27T12:00:00Z', updatedAt: '2026-11-27T12:00:00Z' }] });
    vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [{ id: id(2), name: 'Matemática', archived: false }, { id: id(3), name: 'Física', archived: false }],
      periods: [{ id: id(4), name: '2º', archived: false, starts_on: '2098-08-01', ends_on: '2098-12-01' }, { id: id(5), name: '1º', archived: false, starts_on: '2099-02-01', ends_on: '2099-07-01' }] });
    const scope = vi.spyOn(gradingClient, 'scope').mockResolvedValue({ profiles: [], entries: [], portalOriginalCalculation: null, conflictedGradeIds: [], profileConflict: false, calculation: null });
    vi.spyOn(gradingClient, 'target').mockResolvedValue({ target: null });
    const rules = vi.spyOn(gradingClient, 'profile').mockResolvedValue(undefined as never);
    await showA();
    fireEvent.click(screen.getByRole('link', { name: 'Provas' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Pôr Prova de Física no Boletim' }));
    expect(await screen.findByLabelText('Nome da avaliação (opcional)')).toHaveValue('Prova de Física');
    expect(screen.getByLabelText('Data da avaliação')).toHaveValue('2099-03-10');
    expect(scope).toHaveBeenLastCalledWith(a.id, { subjectId: id(3), periodId: id(5) });
    // the usual rules are there at once, and are asked for only once
    await waitFor(() => expect(rules).toHaveBeenCalledExactlyOnceWith(a.id, { subjectId: id(3), periodId: id(5), rules: USUAL_RULES, basedOn: null }));
    await screen.findByLabelText('Máximo da escala');
    // the half-filled setup is there again after a look at another app
    fireEvent.change(screen.getByLabelText('Máximo da escala'), { target: { value: '15' } });
    fireEvent.change(screen.getByLabelText('Nova matéria', { selector: 'input' }), { target: { value: 'Química' } });
    setVisibility('hidden');
    setVisibility('visible');
    expect(await screen.findByLabelText('Máximo da escala')).toHaveValue(15);
    expect(screen.getByLabelText('Nova matéria', { selector: 'input' })).toHaveValue('Química');
  });

  it('shows another tab login only after the server confirms the identity', async () => {
    vi.mocked(accountClient.me).mockRejectedValueOnce(unauthenticated());
    render(<LocalAccountApp />);
    await screen.findByRole('region', { name: 'Autenticação de teste' });
    const check = deferred<AccountUser>();
    vi.mocked(accountClient.me).mockReturnValueOnce(check.promise);
    vi.mocked(accountClient.tasks).mockResolvedValueOnce([]);
    send('changed');
    await waitFor(() => expect(accountClient.me).toHaveBeenCalledTimes(2));
    expect(protectedArea()).not.toBeInTheDocument();
    await act(async () => { check.resolve(b); });
    expect(await screen.findByRole('region', { name: 'Área protegida' })).toHaveTextContent(b.email);
    expect(accountClient.tasks).toHaveBeenLastCalledWith(b.id);
    expect(heard).toEqual([]);
  });

  it('clears A at once on an account switch and keeps the area locked when B is confirmed', async () => {
    await showA();
    const check = deferred<AccountUser>();
    vi.mocked(accountClient.me).mockReturnValueOnce(check.promise);
    send('changed');
    await waitFor(() => expect(screen.queryByText(privateA.title)).not.toBeInTheDocument());
    expect(protectedArea()).not.toBeInTheDocument();
    await act(async () => { check.resolve(b); });
    expect(await screen.findByRole('alert')).toHaveTextContent('conta mudou');
    expect(protectedArea()).not.toBeInTheDocument();
    expect(accountClient.tasks).not.toHaveBeenCalledWith(b.id);
  });

  it('restores the same account only with freshly loaded data', async () => {
    await showA();
    const fresh = task('Tarefa recarregada A');
    vi.mocked(accountClient.tasks).mockResolvedValueOnce([fresh]);
    send('changed');
    expect(await screen.findByText(fresh.title)).toBeInTheDocument();
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
  });

  it('does not echo received invalidations', async () => {
    await showA();
    vi.mocked(accountClient.me).mockRejectedValue(unauthenticated());
    send('changed');
    await waitFor(() => expect(protectedArea()).not.toBeInTheDocument());
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(heard).toEqual([]);
  });

  it('discards a late A response that arrives after an invalidation', async () => {
    const late = deferred<AccountTask[]>();
    vi.mocked(accountClient.tasks).mockReturnValueOnce(late.promise);
    render(<LocalAccountApp />);
    await waitFor(() => expect(accountClient.tasks).toHaveBeenCalledOnce());
    send('signed-out');
    await new Promise(resolve => setTimeout(resolve, 20));
    await act(async () => { late.resolve([privateA]); });
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
    expect(protectedArea()).not.toBeInTheDocument();
  });

  it('applies only the latest of concurrent session changes and never adopts another account', async () => {
    await showA();
    const first = deferred<AccountUser>(); const second = deferred<AccountUser>();
    vi.mocked(accountClient.me).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    send('changed'); send('changed');
    await waitFor(() => expect(accountClient.me).toHaveBeenCalledTimes(3));
    await act(async () => { second.resolve(b); });
    await act(async () => { first.resolve(a); });
    expect(await screen.findByRole('alert')).toHaveTextContent('conta mudou');
    expect(protectedArea()).not.toBeInTheDocument();
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
  });

  it('shows the sign-in view (not an endless check) when the re-check finds the session ended', async () => {
    await showA();
    vi.mocked(accountClient.me).mockRejectedValueOnce(unauthenticated());
    send('changed');
    expect(await screen.findByRole('region', { name: 'Autenticação de teste' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Verificando sessão…')).not.toBeInTheDocument());
    expect(protectedArea()).not.toBeInTheDocument();
  });

  it('ends a pending check when another tab signs out meanwhile', async () => {
    await showA();
    const check = deferred<AccountUser>();
    vi.mocked(accountClient.me).mockReturnValueOnce(check.promise);
    send('changed');
    await waitFor(() => expect(screen.getByText('Verificando sessão…')).toBeInTheDocument());
    send('signed-out');
    await waitFor(() => expect(screen.queryByText('Verificando sessão…')).not.toBeInTheDocument());
    await act(async () => { check.resolve(a); });
    expect(protectedArea()).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('encerrada em outra aba');
  });

  it('stays locked when the re-check fails on the network', async () => {
    await showA();
    vi.mocked(accountClient.me).mockRejectedValueOnce(new ApiError(0, 'UNAVAILABLE', 'Servidor local indisponível.'));
    send('changed');
    expect(await screen.findByRole('alert')).toHaveTextContent('indisponível');
    expect(protectedArea()).not.toBeInTheDocument();
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
  });

  it('says in another tab that the sign-out is still under way, and when it is over', async () => {
    await showA();
    localStorage.setItem('lernpilot:saindo', '1');
    send('signed-out');
    expect(await screen.findByRole('alert')).toHaveTextContent('Saindo em outra aba');
    localStorage.removeItem('lernpilot:saindo');
    send('signed-out');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('encerrada em outra aba'));
  });

  it('shows nothing again on a late message while the sign-out is under way', async () => {
    await showA();
    vi.mocked(accountClient.me).mockClear();
    localStorage.setItem('lernpilot:saindo', '1');
    send('changed');
    expect(await screen.findByRole('alert')).toHaveTextContent('Saindo em outra aba');
    expect(accountClient.me).not.toHaveBeenCalled();
    expect(protectedArea()).not.toBeInTheDocument();
    localStorage.removeItem('lernpilot:saindo');
  });

  it('shows nothing when the sign-out starts while the tasks are still loading', async () => {
    await showA();
    vi.mocked(accountClient.tasks).mockImplementationOnce(async () => { localStorage.setItem('lernpilot:saindo', '1'); return [privateA]; });
    send('changed');
    expect(await screen.findByRole('alert')).toHaveTextContent('Saindo em outra aba');
    expect(protectedArea()).not.toBeInTheDocument();
    localStorage.removeItem('lernpilot:saindo');
  });

  it('hides everything when the server has not confirmed the session for half an hour', async () => {
    await showA();
    vi.mocked(accountClient.me).mockRejectedValue(new ApiError(0, 'UNAVAILABLE', 'x'));
    act(() => { window.dispatchEvent(new Event('focus')); });
    await screen.findByRole('alert');
    expect(screen.getByText(privateA.title)).toBeInTheDocument();
    const later = Date.now() + 31 * 60_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    act(() => { window.dispatchEvent(new Event('focus')); });
    await waitFor(() => expect(screen.queryByText(privateA.title)).not.toBeInTheDocument());
    expect(screen.getByRole('region', { name: 'Verificação de sessão' })).toBeInTheDocument();
  });

  it('publishes signed-out and clears all account fields even when logout fails', async () => {
    vi.mocked(accountClient.logout).mockRejectedValue(new ApiError(503, 'LOGOUT_REVOCATION_UNCONFIRMED', 'Servidor indisponível.'));
    await showA();
    fireEvent.change(screen.getByLabelText('Nova lição'), { target: { value: 'Rascunho privado' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    expect(protectedArea()).not.toBeInTheDocument();
    // Once when the student asks for it and once when it is over.
    await waitFor(() => expect(heard).toEqual(Array(2).fill({ type: 'lp-session-invalidated', kind: 'signed-out' })));
    expect(await screen.findByRole('alert')).toHaveTextContent('Você saiu neste aparelho');
    expect(screen.queryByDisplayValue('Rascunho privado')).not.toBeInTheDocument();
    expect(screen.queryByText(a.email)).not.toBeInTheDocument();
    for (const input of screen.getAllByRole('textbox')) expect(input).toHaveValue('');
  });

  it('publishes a change after a successful login only', async () => {
    vi.mocked(accountClient.me).mockRejectedValueOnce(unauthenticated());
    const authenticate = vi.spyOn(accountClient, 'authenticate').mockRejectedValueOnce(new ApiError(401, 'INVALID_CREDENTIALS', 'Credenciais inválidas.'));
    render(<LocalAccountApp />);
    const form = await screen.findByRole('region', { name: 'Autenticação de teste' });
    fireEvent.change(within(form).getByLabelText(/E-mail/), { target: { value: a.email } });
    fireEvent.change(within(form).getByLabelText(/Senha/), { target: { value: 'fictional-fixture-only' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(authenticate).toHaveBeenCalledOnce());
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(heard).toEqual([]);
    authenticate.mockResolvedValueOnce(a);
    fireEvent.change(within(form).getByLabelText(/E-mail/), { target: { value: a.email } });
    fireEvent.change(within(form).getByLabelText(/Senha/), { target: { value: 'fictional-fixture-only' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText(privateA.title)).toBeInTheDocument();
    await waitFor(() => expect(heard).toEqual([{ type: 'lp-session-invalidated', kind: 'changed' }]));
  });

  it('invalidates several open tabs together', async () => {
    const first = render(<LocalAccountApp />);
    const second = render(<LocalAccountApp />);
    await waitFor(() => expect(screen.getAllByText(privateA.title)).toHaveLength(2));
    fireEvent.click(within(first.container).getByRole('button', { name: 'Sair da conta' }));
    await waitFor(() => expect(within(second.container).queryByText(privateA.title)).not.toBeInTheDocument());
    expect(within(second.container).queryByRole('region', { name: 'Área protegida' })).not.toBeInTheDocument();
  });

  it('uses the storage event when BroadcastChannel is unavailable', async () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    await showA();
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    expect(localStorage.getItem(SESSION_STORAGE_KEYS['signed-out'])).toMatch(/\S/);
    await screen.findByRole('region', { name: 'Autenticação de teste' });
    cleanup();
    await showA();
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: SESSION_STORAGE_KEYS['signed-out'], newValue: 'x', storageArea: localStorage })); });
    expect(protectedArea()).not.toBeInTheDocument();
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
  });
});

describe('Q3: lifecycle locking', () => {
  beforeEach(() => {
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    vi.spyOn(accountClient, 'me').mockResolvedValue(a);
    vi.spyOn(accountClient, 'tasks').mockResolvedValue([privateA]);
    heard = [];
    otherTab = new BroadcastChannel(SESSION_CHANNEL);
    otherTab.onmessage = event => { heard.push(event.data); };
  });
  afterEach(() => { cleanup(); otherTab.close(); });

  it('removes private content synchronously on pagehide and re-checks on a persisted pageshow', async () => {
    await showA();
    const check = deferred<AccountUser>();
    vi.mocked(accountClient.me).mockReturnValueOnce(check.promise);
    pageTransition('pagehide', true);
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Verificação de sessão' })).toBeInTheDocument();
    pageTransition('pageshow', true);
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
    await act(async () => { check.resolve(a); });
    expect(await screen.findByText(privateA.title)).toBeInTheDocument();
  });

  it('leaves no typed password in a page that Back can bring again', async () => {
    vi.mocked(accountClient.me).mockRejectedValue(new ApiError(401, 'AUTH_REQUIRED', ''));
    render(<LocalAccountApp />);
    const field = await screen.findByLabelText(/^Senha de teste/);
    fireEvent.change(field, { target: { value: 'inventada-123456' } });
    setVisibility('hidden'); setVisibility('visible');
    expect(field).toHaveValue('inventada-123456');
    pageTransition('pagehide', true);
    expect(field).toHaveValue('');
  });

  it('does not re-check on a non-persisted pageshow', async () => {
    await showA();
    const calls = vi.mocked(accountClient.me).mock.calls.length;
    pageTransition('pageshow', false);
    expect(accountClient.me).toHaveBeenCalledTimes(calls);
  });

  it('clears and broadcasts when a restored page belongs to a different account', async () => {
    await showA();
    pageTransition('pagehide', true);
    vi.mocked(accountClient.me).mockResolvedValueOnce(b);
    pageTransition('pageshow', true);
    expect(await screen.findByRole('alert')).toHaveTextContent('conta mudou');
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
    await waitFor(() => expect(heard).toEqual([{ type: 'lp-session-invalidated', kind: 'changed' }]));
  });

  it('locks a hidden tab and keeps it locked when the re-check fails on the network', async () => {
    await showA();
    setVisibility('hidden');
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
    vi.mocked(accountClient.me).mockRejectedValueOnce(new ApiError(0, 'UNAVAILABLE', 'Servidor local indisponível.'));
    setVisibility('visible');
    expect(await screen.findByRole('alert')).toHaveTextContent('indisponível');
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText(privateA.title)).toBeInTheDocument();
  });

  it('locks on freeze and shows content after resume only once the server confirms the account', async () => {
    await showA();
    const check = deferred<AccountUser>();
    vi.mocked(accountClient.me).mockReturnValueOnce(check.promise);
    act(() => { document.dispatchEvent(new Event('freeze')); });
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
    act(() => { document.dispatchEvent(new Event('resume')); });
    expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
    await act(async () => { check.resolve(a); });
    expect(await screen.findByText(privateA.title)).toBeInTheDocument();
  });

  it('does not show content to a hidden tab even if the interval fires', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await showA();
      setVisibility('hidden');
      const calls = vi.mocked(accountClient.me).mock.calls.length;
      await act(async () => { vi.advanceTimersByTime(61_000); });
      expect(accountClient.me).toHaveBeenCalledTimes(calls);
      expect(screen.queryByText(privateA.title)).not.toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });
});
