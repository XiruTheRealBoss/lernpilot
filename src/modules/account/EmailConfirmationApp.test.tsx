import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import EmailConfirmationApp from './EmailConfirmationApp';
import LocalAccountApp from './LocalAccountApp';
import { accountClient, ApiError } from './client';

const token = 'b2'.repeat(28);
const email = 'a@example.test';
const password = 'fictional-fixture-only';
const open = (path: string) => { window.history.replaceState(null, '', path); };
const confirmButton = () => screen.getByRole('button', { name: 'Confirmar e-mail' });

describe('e-mail confirmation', () => {
  let confirm: MockInstance<typeof accountClient.confirmEmail>;
  let resend: MockInstance<typeof accountClient.resendConfirmation>;
  let authenticate: MockInstance<typeof accountClient.authenticate>;
  beforeEach(() => {
    confirm = vi.spyOn(accountClient, 'confirmEmail');
    resend = vi.spyOn(accountClient, 'resendConfirmation').mockResolvedValue();
    authenticate = vi.spyOn(accountClient, 'authenticate');
    vi.spyOn(accountClient, 'me').mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'x'));
  });
  afterEach(() => { cleanup(); open('/'); });

  it('uses the link only after a click and then leads to the sign-in page', async () => {
    confirm.mockResolvedValue();
    open(`/confirm-email#token=${token}`);
    render(<EmailConfirmationApp />);
    expect(window.location.href).not.toContain(token);
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.click(confirmButton());
    expect(await screen.findByRole('heading', { name: 'E-mail confirmado' })).toHaveFocus();
    expect(confirm).toHaveBeenCalledExactlyOnceWith(token);
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login');
  });

  it('offers a new link when the old one is no longer valid', async () => {
    confirm.mockRejectedValue(new ApiError(400, 'CONFIRMATION_LINK_INVALID', 'x'));
    open(`/confirm-email#token=${token}`);
    render(<EmailConfirmationApp />);
    fireEvent.click(confirmButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('já foi usado ou venceu');
    fireEvent.change(screen.getByLabelText('E-mail de teste terminado em .test'), { target: { value: email } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar novo link' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Se este e-mail ainda espera a confirmação');
    expect(resend).toHaveBeenCalledExactlyOnceWith(email);
  });

  it('keeps the link after an outage', async () => {
    confirm.mockRejectedValueOnce(new ApiError(503, 'INFRASTRUCTURE_UNAVAILABLE', 'Fora do ar.')).mockResolvedValueOnce();
    open(`/confirm-email#token=${token}`);
    render(<EmailConfirmationApp />);
    fireEvent.click(confirmButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Fora do ar.');
    fireEvent.click(confirmButton());
    expect(await screen.findByRole('heading', { name: 'E-mail confirmado' })).toBeInTheDocument();
  });

  async function submitAccountForm(path: '/login' | '/register', button: string, value = password) {
    open(path);
    render(<LocalAccountApp />);
    fireEvent.change(await screen.findByLabelText('E-mail de teste terminado em .test'), { target: { value: email } });
    fireEvent.change(screen.getByLabelText('Senha de teste (mínimo 12 caracteres)'), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: button }));
  }

  it('asks for the confirmation after a registration, without opening the account', async () => {
    authenticate.mockRejectedValue(new ApiError(409, 'CONFIRMATION_REQUIRED', 'x'));
    await submitAccountForm('/register', 'Criar conta de teste');
    expect(await screen.findByRole('heading', { name: 'Confirme seu e-mail' })).toHaveFocus();
    expect(screen.getByText(email)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Área protegida' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar novo link' }));
    expect(await screen.findByRole('status')).toHaveFocus();
    expect(resend).toHaveBeenCalledExactlyOnceWith(email);
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para entrar' }));
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByLabelText('Senha de teste (mínimo 12 caracteres)')).toHaveValue('');
  });

  it('explains a sign-in with an unconfirmed address', async () => {
    authenticate.mockRejectedValue(new ApiError(403, 'EMAIL_NOT_CONFIRMED', 'x'));
    await submitAccountForm('/login', 'Entrar');
    expect(await screen.findByText(/Antes de entrar, abra o link/)).toBeInTheDocument();
  });

  it('refuses a password that Auth would not accept before sending it', async () => {
    await submitAccountForm('/register', 'Criar conta de teste', 'ã'.repeat(37));
    expect(await screen.findByRole('alert')).toHaveTextContent('longa demais');
    expect(authenticate).not.toHaveBeenCalled();
  });
});
