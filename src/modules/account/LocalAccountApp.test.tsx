import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LocalAccountApp from './LocalAccountApp';
import { openSessionSignal } from './sessionSignal';
import type { AccountAuthViewProps } from './AccountAuthView';
import { ACCOUNT_TERMS } from '../../shared/contracts/core';
import { accountClient, ApiError, examClient, gradingClient, portalClient, type AccountTask } from './client';

const a = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.test' };
const b = { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.test' };
const owned: AccountTask = {
  id: '33333333-3333-4333-8333-333333333333', title: 'Tarefa privada A', description: '',
  dueAt: null, completedAt: null, subjectId: null, periodId: null, source: 'manual',
  createdAt: '2026-11-27T12:00:00Z', updatedAt: '2026-11-27T12:00:00Z',
};

describe('separate local account surface', () => {
  afterEach(() => { window.history.pushState({}, '', '/'); });
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(accountClient, 'me').mockResolvedValue(a);
    vi.spyOn(accountClient, 'tasks').mockResolvedValue([owned]);
    vi.spyOn(accountClient, 'create').mockResolvedValue(owned);
    vi.spyOn(accountClient, 'logout').mockResolvedValue();
  });

  it('keeps protected contents unavailable before authentication', async () => {
    vi.mocked(accountClient.me).mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Sessão encerrada.'));
    render(<LocalAccountApp />);
    expect(await screen.findByRole('region', { name: 'Autenticação de teste' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Área protegida' })).not.toBeInTheDocument();
    expect(accountClient.tasks).not.toHaveBeenCalled();
  });

  it('submits the sign-in form through the existing local account client', async () => {
    vi.mocked(accountClient.me).mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Sessão encerrada.'));
    const signIn = vi.spyOn(accountClient, 'signIn').mockResolvedValue(a);
    render(<LocalAccountApp />);
    const password = 'fictional-fixture-only';
    fireEvent.change(await screen.findByLabelText('E-mail de teste'), { target: { value: a.email } });
    fireEvent.change(screen.getByLabelText('Senha de teste (mínimo 12 caracteres)'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('region', { name: 'Área protegida' })).toBeInTheDocument();
    expect(signIn).toHaveBeenCalledExactlyOnceWith(a.email, password);
    expect(accountClient.tasks).toHaveBeenCalledWith(a.id);
    expect(screen.queryByLabelText('Senha de teste (mínimo 12 caracteres)')).not.toBeInTheDocument();
  });

  it('keeps the typed address after a wrong password', async () => {
    vi.mocked(accountClient.me).mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Sessão encerrada.'));
    vi.spyOn(accountClient, 'signIn').mockRejectedValue(new ApiError(401, 'LOGIN_FAILED', 'E-mail ou senha errados.'));
    render(<LocalAccountApp />);
    fireEvent.change(await screen.findByLabelText('E-mail de teste'), { target: { value: a.email } });
    fireEvent.change(screen.getByLabelText('Senha de teste (mínimo 12 caracteres)'), { target: { value: 'fictional-fixture-only' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha errados.');
    expect(screen.getByLabelText('E-mail de teste')).toHaveValue(a.email);
  });

  it('reuses the same account actions with a different authentication layout', async () => {
    vi.mocked(accountClient.me).mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Sessão encerrada.'));
    const signIn = vi.spyOn(accountClient, 'signIn').mockResolvedValue(a);
    const password = 'fictional-fixture-only';
    function AlternativeView({ onEmailChange, onPasswordChange, onSubmit, busy }: AccountAuthViewProps) {
      return (
        <form aria-label="Acesso alternativo" onSubmit={onSubmit}>
          <input aria-label="E-mail alternativo" onChange={(event) => onEmailChange(event.target.value)} />
          <input aria-label="Senha alternativa" type="password" onChange={(event) => onPasswordChange(event.target.value)} />
          <button type="submit" disabled={busy}>Continuar</button>
        </form>
      );
    }
    render(<LocalAccountApp authView={AlternativeView} />);
    await screen.findByRole('form', { name: 'Acesso alternativo' });
    fireEvent.change(screen.getByLabelText('E-mail alternativo'), { target: { value: a.email } });
    fireEvent.change(screen.getByLabelText('Senha alternativa'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('region', { name: 'Área protegida' })).toBeInTheDocument();
    expect(signIn).toHaveBeenCalledExactlyOnceWith(a.email, password);
    expect(accountClient.tasks).toHaveBeenCalledWith(a.id);
  });

  it('asks who allows an account without the current terms, and opens nothing else before', async () => {
    vi.mocked(accountClient.me).mockResolvedValue({ ...a, mustAccept: true });
    const accept = vi.spyOn(accountClient, 'acceptTerms').mockResolvedValue(a);
    render(<LocalAccountApp />);
    expect(await screen.findByRole('heading', { name: 'Falta autorizar esta conta' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Área protegida' })).not.toBeInTheDocument();
    expect(accountClient.tasks).not.toHaveBeenCalled();
    // taking the data away and leaving stay possible
    expect(screen.getByRole('region', { name: 'Seus dados' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair da conta' })).toBeEnabled();
    fireEvent.click(screen.getByLabelText('Meu responsável já autorizou. Tenho menos de 18 anos.'));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('region', { name: 'Área protegida' })).toBeInTheDocument();
    expect(accept).toHaveBeenCalledExactlyOnceWith({ allowedBy: 'guardian', terms: ACCOUNT_TERMS }, a.id);
    expect(await screen.findByText(owned.title)).toBeInTheDocument();
  });

  it('offers to sign out, not the sign-in form, when the server does not say who is here', async () => {
    localStorage.setItem('lernpilot:conta-aberta', '1'); // left by the sign-in
    vi.mocked(accountClient.me).mockRejectedValueOnce(new ApiError(503, 'UNAVAILABLE', 'Fora do ar.'));
    render(<LocalAccountApp />);
    expect(await screen.findByRole('heading', { name: 'Não deu para saber se há uma conta aberta' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Autenticação de teste' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText(owned.title)).toBeInTheDocument();
  });

  it('keeps the sign-in form for who never signed in here, also when the server is silent', async () => {
    vi.mocked(accountClient.me).mockRejectedValueOnce(new ApiError(503, 'UNAVAILABLE', 'Fora do ar.'));
    render(<LocalAccountApp />);
    expect(await screen.findByRole('region', { name: 'Autenticação de teste' })).toBeInTheDocument();
    // once somebody signed in, the browser remembers it until the server says nobody is here
    expect(localStorage.getItem('lernpilot:conta-aberta')).toBeNull();
  });

  it('remembers an open account only until it signs out', async () => {
    render(<LocalAccountApp />);
    await screen.findByText(owned.title);
    expect(localStorage.getItem('lernpilot:conta-aberta')).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    await waitFor(() => expect(localStorage.getItem('lernpilot:conta-aberta')).toBeNull());
  });

  it('signs out from there when the server answers again', async () => {
    localStorage.setItem('lernpilot:conta-aberta', '1'); // left by the sign-in
    vi.mocked(accountClient.me).mockRejectedValueOnce(new ApiError(503, 'UNAVAILABLE', 'Fora do ar.'));
    render(<LocalAccountApp />);
    fireEvent.click(await screen.findByRole('button', { name: 'Sair da conta' }));
    expect(await screen.findByRole('region', { name: 'Autenticação de teste' })).toBeInTheDocument();
    expect(accountClient.logout).toHaveBeenCalledExactlyOnceWith(a.id);
  });

  it('shows the account just opened when another tab finished signing out meanwhile', async () => {
    vi.mocked(accountClient.me).mockRejectedValueOnce(new ApiError(401, 'UNAUTHENTICATED', 'Sessão encerrada.')).mockResolvedValue(b);
    let open!: (user: typeof b) => void;
    vi.spyOn(accountClient, 'signIn').mockReturnValue(new Promise((resolve) => { open = resolve; }));
    render(<LocalAccountApp />);
    fireEvent.change(await screen.findByLabelText('E-mail de teste'), { target: { value: b.email } });
    fireEvent.change(screen.getByLabelText('Senha de teste (mínimo 12 caracteres)'), { target: { value: 'fictional-fixture-only' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    const other = openSessionSignal(() => undefined);
    await act(async () => { other.publish('signed-out'); await new Promise((resolve) => setTimeout(resolve, 20)); });
    await act(async () => { open(b); });
    other.close();
    expect(await screen.findByText(b.email)).toBeInTheDocument();
  });

  it('discards A data before acting with a different browser account', async () => {
    vi.mocked(accountClient.me).mockResolvedValueOnce(a).mockResolvedValue(b);
    render(<LocalAccountApp />);
    expect(await screen.findByText(owned.title)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nova lição'), { target: { value: 'Outra tarefa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar lição' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('conta mudou');
    expect(screen.queryByText(owned.title)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Área protegida' })).not.toBeInTheDocument();
    expect(accountClient.create).not.toHaveBeenCalled();
  });

  it('clears the protected UI even if upstream logout fails', async () => {
    vi.mocked(accountClient.logout).mockRejectedValue(new ApiError(503, 'UNAVAILABLE', 'Servidor indisponível.'));
    render(<LocalAccountApp />);
    expect(await screen.findByText(owned.title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    expect(screen.queryByRole('region', { name: 'Área protegida' })).not.toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Você ainda não saiu');
    expect(screen.queryByText(a.email)).not.toBeInTheDocument();
    vi.mocked(accountClient.logout).mockResolvedValue();
    fireEvent.click(screen.getByRole('button', { name: 'Sair de novo' }));
    expect(await screen.findByRole('region', { name: 'Autenticação de teste' })).toBeInTheDocument();
    expect(accountClient.logout).toHaveBeenLastCalledWith(a.id);
  });

  it('treats a refused sign-out as done only when the server knows nobody any more', async () => {
    vi.mocked(accountClient.logout).mockRejectedValue(new ApiError(403, 'CSRF_DENIED', 'x'));
    render(<LocalAccountApp />);
    await screen.findByText(owned.title);
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    expect(await screen.findByRole('button', { name: 'Sair de novo' })).toBeEnabled();
    vi.mocked(accountClient.me).mockRejectedValue(new ApiError(401, 'SESSION_EXPIRED', 'x'));
    fireEvent.click(screen.getByRole('button', { name: 'Sair de novo' }));
    expect(await screen.findByRole('region', { name: 'Autenticação de teste' })).toBeInTheDocument();
  });

  it('deletes the account only with the box ticked and the password, then shows nothing of it', async () => {
    const remove = vi.spyOn(accountClient, 'deleteAccount').mockRejectedValueOnce(new ApiError(403, 'PASSWORD_WRONG', 'A senha não está certa.')).mockResolvedValue();
    render(<LocalAccountApp />);
    await screen.findByText(owned.title);
    fireEvent.click(screen.getByRole('link', { name: 'Minha conta' }));
    await screen.findByRole('region', { name: 'Seus dados' });
    const data = screen.getByRole('region', { name: 'Seus dados' });
    const form = within(data).getByRole('checkbox', { name: 'Quero apagar tudo', hidden: true }).closest('form')!;
    const password = form.querySelector<HTMLInputElement>('input[type=password]')!;
    expect(within(form).getByRole('checkbox', { hidden: true })).toBeRequired();
    fireEvent.change(password, { target: { value: 'errada' } });
    fireEvent.submit(form);
    expect(await within(data).findByRole('alert')).toHaveTextContent('A senha não está certa.');
    expect(password).toHaveValue('');
    fireEvent.change(password, { target: { value: 'certa' } });
    fireEvent.submit(form);
    expect(await screen.findByText('A conta e os dados dela foram apagados.')).toBeInTheDocument();
    expect(remove).toHaveBeenLastCalledWith('certa', a.id);
    expect(screen.queryByText(owned.title)).not.toBeInTheDocument();
  });

  it('takes back only the Lyceum grades and keeps the account open', async () => {
    const erase = vi.spyOn(portalClient, 'erase').mockResolvedValue();
    render(<LocalAccountApp />);
    await screen.findByText(owned.title);
    fireEvent.click(screen.getByRole('link', { name: 'Minha conta' }));
    await screen.findByRole('region', { name: 'Seus dados' });
    const data = screen.getByRole('region', { name: 'Seus dados' });
    const box = within(data).getByRole('checkbox', { name: 'Quero apagar as notas do Lyceum', hidden: true });
    expect(box).toBeRequired();
    const form = box.closest('form')!;
    const password = form.querySelector<HTMLInputElement>('input[type=password]')!;
    expect(password).toBeRequired();
    fireEvent.change(password, { target: { value: 'certa' } });
    fireEvent.submit(form);
    expect(await within(data).findByRole('status')).toHaveTextContent('As notas do Lyceum foram apagadas desta conta.');
    expect(erase).toHaveBeenCalledExactlyOnceWith('certa', a.id);
    expect(screen.getByRole('region', { name: 'Seus dados' })).toBeInTheDocument();
  });

  it('changes the password with the old one and asks to sign in again', async () => {
    const change = vi.spyOn(accountClient, 'changePassword').mockResolvedValue(true);
    render(<LocalAccountApp />);
    await screen.findByText(owned.title);
    fireEvent.click(screen.getByRole('link', { name: 'Minha conta' }));
    await screen.findByRole('region', { name: 'Seus dados' });
    const data = screen.getByRole('region', { name: 'Seus dados' });
    const fill = (repeated: string) => {
      for (const [label, value] of [['Senha atual', 'antiga-e-longa'], ['Senha nova (mínimo 12 caracteres)', 'nova-e-bem-longa'], ['Repita a senha nova', repeated]]) {
        fireEvent.change(within(data).getByLabelText(label), { target: { value } });
      }
      fireEvent.submit(within(data).getByLabelText('Senha atual').closest('form')!);
    };
    fill('outra-coisa-longa');
    expect(await within(data).findByRole('alert')).toHaveTextContent('não são iguais');
    expect(change).not.toHaveBeenCalled();
    expect(within(data).getByLabelText('Senha nova (mínimo 12 caracteres)')).toHaveValue('nova-e-bem-longa'); // nothing typed is lost
    fill('nova-e-bem-longa');
    expect(await screen.findByText(/Senha trocada/)).toBeInTheDocument();
    expect(change).toHaveBeenCalledExactlyOnceWith('antiga-e-longa', 'nova-e-bem-longa', a.id);
    expect(screen.queryByText(owned.title)).not.toBeInTheDocument();
  });

  it('gives the table or the complete file, only after the password', async () => {
    const data = { account: { email: a.email }, subjects: [], grade_entries: [], exams: [{ subject_id: null, title: 'Prova final', scheduled_on: '2027-06-01' }], tasks: [] };
    const exportData = vi.spyOn(accountClient, 'exportData').mockResolvedValue(data);
    const files: { name: string; content: Blob }[] = [];
    let blob!: Blob;
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (content: Blob) => { blob = content; return 'blob:x'; }, revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { files.push({ name: this.download, content: blob }); });
    window.history.pushState({}, '', '/account/data');
    render(<LocalAccountApp />);
    const form = (await screen.findAllByLabelText('Senha da conta'))[0].closest('form')!;
    const ask = async (count: number) => {
      fireEvent.change(form.querySelector('[name=password]')!, { target: { value: 'fictional-fixture-only' } });
      fireEvent.submit(form);
      await waitFor(() => expect(files).toHaveLength(count));
      await waitFor(() => expect(form.querySelector('button')).toBeEnabled());
    };
    await ask(1);
    fireEvent.click(screen.getByLabelText(/^Tudo o que a conta guarda/));
    await ask(2);
    expect(exportData).toHaveBeenCalledWith('fictional-fixture-only', a.id);
    expect(files.map(file => file.name)).toEqual(['lernpilot-notas-e-licoes.csv', 'lernpilot-meus-dados.json']);
    expect(await files[0].content.text()).toContain('Prova;;Prova final;2027-06-01');
    expect(JSON.parse(await files[1].content.text())).toEqual(data);
    vi.unstubAllGlobals();
  });

  it('downloads nothing when the student left before the copy arrived', async () => {
    let arrive!: (data: Record<string, unknown>) => void;
    vi.spyOn(accountClient, 'exportData').mockReturnValue(new Promise(resolve => { arrive = resolve; }));
    const url = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: url, revokeObjectURL: vi.fn() }));
    render(<LocalAccountApp />);
    await screen.findByText(owned.title);
    fireEvent.click(screen.getByRole('link', { name: 'Minha conta' }));
    await screen.findByRole('region', { name: 'Seus dados' });
    fireEvent.submit(screen.getAllByLabelText('Senha da conta')[0].closest('form')!);
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    await screen.findByRole('region', { name: 'Autenticação de teste' });
    await act(async () => { arrive({ tasks: ['privado'] }); });
    expect(url).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('does not let a late answer for the last student take the next one off the screen', async () => {
    let refuse!: (failure: unknown) => void;
    let changed!: (everywhere: boolean) => void;
    vi.spyOn(accountClient, 'exportData').mockReturnValue(new Promise((_, reject) => { refuse = reject; }));
    vi.spyOn(accountClient, 'changePassword').mockReturnValue(new Promise(resolve => { changed = resolve; }));
    vi.spyOn(accountClient, 'signIn').mockResolvedValueOnce(b).mockResolvedValueOnce(a);
    const swap = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
      const area = await screen.findByRole('region', { name: 'Autenticação de teste' });
      fireEvent.change(screen.getByLabelText('E-mail de teste'), { target: { value: b.email } });
      const password = area.querySelector<HTMLInputElement>('input[type=password]')!;
      fireEvent.change(password, { target: { value: 'fictional-fixture-only' } });
      fireEvent.submit(password.closest('form')!);
      await screen.findByRole('region', { name: 'Seus dados' });
    };
    render(<LocalAccountApp />);
    await screen.findByText(owned.title);
    fireEvent.click(screen.getByRole('link', { name: 'Minha conta' }));
    await screen.findByRole('region', { name: 'Seus dados' });
    fireEvent.submit(screen.getAllByLabelText('Senha da conta')[0].closest('form')!);
    await swap();
    await act(async () => { refuse(new ApiError(401, 'UNAUTHENTICATED', 'Sessão alterada ou encerrada.')); });
    expect(screen.getByRole('region', { name: 'Seus dados' })).toBeInTheDocument();
    const form = screen.getByLabelText('Senha atual').closest('form')!;
    for (const name of ['new-password', 'repeat-password']) fireEvent.change(form.querySelector(`[name=${name}]`)!, { target: { value: 'nova-e-bem-longa' } });
    fireEvent.submit(form);
    await swap();
    await act(async () => { changed(true); });
    expect(screen.getByRole('region', { name: 'Seus dados' })).toBeInTheDocument();
    expect(screen.queryByText(/Senha trocada/)).not.toBeInTheDocument();
  });

  it('finishes a sign-out that was still pending when the page was closed, and shows nothing meanwhile', async () => {
    vi.mocked(accountClient.logout).mockRejectedValue(new ApiError(0, 'UNAVAILABLE', 'x'));
    const first = render(<LocalAccountApp />);
    await screen.findByText(owned.title);
    fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }));
    await screen.findByRole('button', { name: 'Sair de novo' });
    first.unmount();
    vi.mocked(accountClient.logout).mockClear();
    vi.mocked(accountClient.tasks).mockClear();
    // Still no answer: the page says so instead of a sign-in form.
    vi.mocked(accountClient.me).mockRejectedValueOnce(new ApiError(0, 'UNAVAILABLE', 'x'));
    render(<LocalAccountApp />);
    const again = await screen.findByRole('button', { name: 'Sair de novo' });
    vi.mocked(accountClient.logout).mockResolvedValue();
    fireEvent.click(again);
    expect(await screen.findByRole('region', { name: 'Autenticação de teste' })).toBeInTheDocument();
    expect(accountClient.logout).toHaveBeenLastCalledWith(a.id);
    expect(accountClient.tasks).not.toHaveBeenCalled();
    expect(localStorage.getItem('lernpilot:saindo')).toBeNull();
  });

  it('signs out by itself after a reload when the server answers again', async () => {
    localStorage.setItem('lernpilot:saindo', '1');
    render(<LocalAccountApp />);
    expect(await screen.findByRole('region', { name: 'Autenticação de teste' })).toBeInTheDocument();
    expect(accountClient.logout).toHaveBeenCalledExactlyOnceWith(a.id);
    expect(accountClient.tasks).not.toHaveBeenCalled();
    expect(localStorage.getItem('lernpilot:saindo')).toBeNull();
  });

  it('ignores a late mutation result after another tab changes the account', async () => {
    let finish!: (task: AccountTask) => void;
    vi.mocked(accountClient.create).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    vi.mocked(accountClient.me).mockResolvedValueOnce(a).mockResolvedValueOnce(a).mockResolvedValue(b);
    render(<LocalAccountApp />);
    expect(await screen.findByText(owned.title)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nova lição'), { target: { value: 'Resposta atrasada A' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar lição' }));
    await waitFor(() => expect(accountClient.create).toHaveBeenCalled());
    fireEvent.focus(window);
    expect(await screen.findByRole('alert')).toHaveTextContent('conta mudou');
    await act(async () => { finish({ ...owned, title: 'Resposta atrasada A' }); });
    expect(screen.queryByText('Resposta atrasada A')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Área protegida' })).not.toBeInTheDocument();
  });
  it('opens Meu progresso inside Notas with the account tasks', async () => {
    window.history.pushState({}, '', '/account/progress');
    try {
      vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [], periods: [] });
      render(<LocalAccountApp />);
      expect(await screen.findByRole('heading', { name: 'Meu progresso' })).toBeInTheDocument();
      expect(accountClient.tasks).toHaveBeenCalledWith(a.id);
      const tabs = within(screen.getByRole('navigation', { name: 'Notas' }));
      expect(tabs.getByRole('link', { name: 'Meu progresso' })).toHaveAttribute('aria-current', 'page');
      expect(tabs.getByRole('link', { name: 'Boletim' })).toHaveAttribute('href', '/account/grades');
      expect(screen.queryByRole('region', { name: 'Área protegida' })).not.toBeInTheDocument();
    } finally { window.history.pushState({}, '', '/'); }
  });
  it('opens Importar inside Notas and signs out on an ended session', async () => {
    window.history.pushState({}, '', '/account/import');
    try {
      const load = vi.spyOn(portalClient, 'preview').mockResolvedValue(null);
      const view = render(<LocalAccountApp />);
      expect(await screen.findByRole('heading', { name: 'Importar notas', level: 1 })).toBeInTheDocument();
      expect(load).toHaveBeenCalledWith(a.id);
      expect(within(screen.getByRole('navigation', { name: 'Notas' })).getByRole('link', { name: 'Importar' })).toHaveAttribute('aria-current', 'page');
      view.unmount();
      load.mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Sessão encerrada.'));
      render(<LocalAccountApp />);
      expect(await screen.findByRole('region', { name: 'Autenticação de teste' })).toBeInTheDocument();
    } finally { window.history.pushState({}, '', '/'); }
  });
  it('signs out when the progress page meets an ended session', async () => {
    window.history.pushState({}, '', '/account/progress');
    try {
      vi.spyOn(gradingClient, 'catalog').mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Sessão encerrada.'));
      render(<LocalAccountApp />);
      expect(await screen.findByRole('region', { name: 'Autenticação de teste' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Meu progresso' })).not.toBeInTheDocument();
    } finally { window.history.pushState({}, '', '/'); }
  });
  it('opens Provas as its own section and signs out on an ended session', async () => {
    window.history.pushState({}, '', '/account/exams');
    try {
      vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [], periods: [] });
      vi.spyOn(examClient, 'list').mockResolvedValue({ exams: [], complete: true });
      const view = render(<LocalAccountApp />);
      expect(await screen.findByRole('heading', { name: 'Provas', level: 1 })).toBeInTheDocument();
      expect(examClient.list).toHaveBeenCalledWith(a.id);
      expect(within(screen.getByRole('navigation', { name: 'Seções' })).getByRole('link', { name: 'Provas' })).toHaveAttribute('aria-current', 'page');
      expect(screen.queryByRole('region', { name: 'Área protegida' })).not.toBeInTheDocument();
      view.unmount();
      vi.mocked(examClient.list).mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Sessão encerrada.'));
      render(<LocalAccountApp />);
      expect(await screen.findByRole('region', { name: 'Autenticação de teste' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Provas', level: 1 })).not.toBeInTheDocument();
    } finally { window.history.pushState({}, '', '/'); }
  });

  describe('changing pages', () => {
    const sections = () => within(screen.getByRole('navigation', { name: 'Seções' }));
    beforeEach(() => {
      window.history.pushState({}, '', '/account');
      vi.spyOn(gradingClient, 'catalog').mockResolvedValue({ subjects: [], periods: [] });
      vi.spyOn(examClient, 'list').mockResolvedValue({ exams: [], complete: true });
    });
    afterEach(() => { window.history.pushState({}, '', '/'); });

    it('shows no sign-in or session view between pages while the server is still answering', async () => {
      render(<LocalAccountApp />);
      expect(await screen.findByText(owned.title)).toBeInTheDocument();
      const menu = screen.getByRole('navigation', { name: 'Seções' });
      vi.mocked(accountClient.me).mockReturnValue(new Promise(() => {}));
      fireEvent.click(sections().getByRole('link', { name: 'Provas' }));
      expect(screen.getByRole('heading', { name: 'Provas', level: 1 })).toBeInTheDocument();
      expect(window.location.pathname).toBe('/account/exams');
      expect(screen.getByRole('navigation', { name: 'Seções' })).toBe(menu);
      expect(screen.queryByRole('region', { name: 'Autenticação de teste' })).not.toBeInTheDocument();
      expect(screen.queryByText('Verificando sessão…')).not.toBeInTheDocument();
      fireEvent.click(sections().getByRole('link', { name: 'Lições' }));
      expect(screen.getByText(owned.title)).toBeInTheDocument();
      await waitFor(() => expect(accountClient.tasks).toHaveBeenCalledTimes(2));
      window.history.pushState({}, '', '/account/exams');
      fireEvent.popState(window);
      expect(await screen.findByRole('heading', { name: 'Provas', level: 1 })).toBeInTheDocument();
    });

    it('asks the server on every change and removes everything when the account is another one', async () => {
      render(<LocalAccountApp />);
      expect(await screen.findByText(owned.title)).toBeInTheDocument();
      vi.mocked(accountClient.me).mockResolvedValue(b);
      fireEvent.click(sections().getByRole('link', { name: 'Provas' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('conta mudou');
      expect(screen.queryByRole('heading', { name: 'Provas', level: 1 })).not.toBeInTheDocument();
    });

    it('loads the tasks when the first page did not need them and never claims there are none before', async () => {
      window.history.pushState({}, '', '/account/exams');
      render(<LocalAccountApp />);
      expect(await screen.findByRole('heading', { name: 'Provas', level: 1 })).toBeInTheDocument();
      expect(accountClient.tasks).not.toHaveBeenCalled();
      fireEvent.click(sections().getByRole('link', { name: 'Lições' }));
      expect(screen.queryByText(/Nenhuma tarefa/)).not.toBeInTheDocument();
      expect(await screen.findByText(owned.title)).toBeInTheDocument();
    });

    it('leaves clicks for a new tab to the browser', async () => {
      render(<LocalAccountApp />);
      expect(await screen.findByText(owned.title)).toBeInTheDocument();
      let handled = true;
      window.addEventListener('click', (event) => { handled = event.defaultPrevented; event.preventDefault(); }, { once: true });
      fireEvent.click(sections().getByRole('link', { name: 'Provas' }), { ctrlKey: true });
      expect(handled).toBe(false);
      expect(window.location.pathname).toBe('/account');
      expect(screen.getByText(owned.title)).toBeInTheDocument();
    });
  });
});
