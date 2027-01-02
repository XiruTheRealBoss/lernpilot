import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LocalAccountApp from './LocalAccountApp';
import type { AccountAuthViewProps } from './AccountAuthView';
import { accountClient, ApiError, examClient, gradingClient, portalClient, type AccountTask } from './client';

const a = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.test' };
const b = { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.test' };
const owned: AccountTask = {
  id: '33333333-3333-4333-8333-333333333333', title: 'Tarefa privada A', description: '',
  dueAt: null, completedAt: null, subjectId: null, periodId: null, source: 'manual',
  createdAt: '2026-11-27T12:00:00Z', updatedAt: '2026-11-27T12:00:00Z',
};

describe('separate local account surface', () => {
  beforeEach(() => {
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
    fireEvent.change(await screen.findByLabelText('E-mail de teste terminado em .test'), { target: { value: a.email } });
    fireEvent.change(screen.getByLabelText('Senha de teste (mínimo 12 caracteres)'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('region', { name: 'Área protegida' })).toBeInTheDocument();
    expect(signIn).toHaveBeenCalledExactlyOnceWith(a.email, password);
    expect(accountClient.tasks).toHaveBeenCalledWith(a.id);
    expect(screen.queryByLabelText('Senha de teste (mínimo 12 caracteres)')).not.toBeInTheDocument();
  });

  it('keeps the typed address after a wrong password', async () => {
    vi.mocked(accountClient.me).mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Sessão encerrada.'));
    vi.spyOn(accountClient, 'signIn').mockRejectedValue(new ApiError(401, 'LOGIN_FAILED', 'E-mail ou senha incorretos.'));
    render(<LocalAccountApp />);
    fireEvent.change(await screen.findByLabelText('E-mail de teste terminado em .test'), { target: { value: a.email } });
    fireEvent.change(screen.getByLabelText('Senha de teste (mínimo 12 caracteres)'), { target: { value: 'fictional-fixture-only' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    expect(screen.getByLabelText('E-mail de teste terminado em .test')).toHaveValue(a.email);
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

  it('discards A data before acting with a different browser account', async () => {
    vi.mocked(accountClient.me).mockResolvedValueOnce(a).mockResolvedValue(b);
    render(<LocalAccountApp />);
    expect(await screen.findByText(owned.title)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Título fictício'), { target: { value: 'Outra tarefa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar tarefa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('conta mudou');
    expect(screen.queryByText(owned.title)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Área protegida' })).not.toBeInTheDocument();
    expect(accountClient.create).not.toHaveBeenCalled();
  });

  it('clears the protected UI even if upstream logout fails', async () => {
    vi.mocked(accountClient.logout).mockRejectedValue(new ApiError(503, 'UNAVAILABLE', 'Servidor indisponível.'));
    render(<LocalAccountApp />);
    expect(await screen.findByText(owned.title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    expect(screen.queryByRole('region', { name: 'Área protegida' })).not.toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Servidor indisponível');
    expect(screen.queryByText(a.email)).not.toBeInTheDocument();
  });

  it('ignores a late mutation result after another tab changes the account', async () => {
    let finish!: (task: AccountTask) => void;
    vi.mocked(accountClient.create).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    vi.mocked(accountClient.me).mockResolvedValueOnce(a).mockResolvedValueOnce(a).mockResolvedValue(b);
    render(<LocalAccountApp />);
    expect(await screen.findByText(owned.title)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Título fictício'), { target: { value: 'Resposta atrasada A' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar tarefa' }));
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
      fireEvent.click(sections().getByRole('link', { name: 'Tarefas' }));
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
      fireEvent.click(sections().getByRole('link', { name: 'Tarefas' }));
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
