import { StrictMode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PasswordRecoveryApp from './PasswordRecoveryApp';
import { accountClient, ApiError } from './client';

const token = 'a1'.repeat(28);
const password = 'fictional-fixture-only';
const open = (path: string) => { window.history.pushState({}, '', path); render(<StrictMode><PasswordRecoveryApp /></StrictMode>); };
function fillPasswords(first = password, second = first) {
  fireEvent.change(screen.getByLabelText('Nova senha de teste'), { target: { value: first } });
  fireEvent.change(screen.getByLabelText('Repita a nova senha'), { target: { value: second } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
}

describe('password recovery', () => {
  let forgot: ReturnType<typeof vi.spyOn>;
  let reset: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    forgot = vi.spyOn(accountClient, 'forgotPassword').mockResolvedValue();
    reset = vi.spyOn(accountClient, 'resetPassword').mockResolvedValue();
    vi.spyOn(accountClient, 'me').mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'x'));
  });
  afterEach(() => { window.history.pushState({}, '', '/'); });

  it('sends the link without saying whether the account exists', async () => {
    open('/forgot-password');
    fireEvent.change(screen.getByLabelText('E-mail de teste terminado em .test'), { target: { value: 'a@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Se existir uma conta');
    expect(forgot).toHaveBeenCalledExactlyOnceWith('a@example.test');
    expect(screen.getByRole('heading', { name: 'Esqueci minha senha' })).toHaveFocus();
  });

  it('keeps the form and the address after a failed request', async () => {
    forgot.mockRejectedValue(new ApiError(429, 'RATE_LIMITED', 'Muitas tentativas.'));
    open('/forgot-password');
    fireEvent.change(screen.getByLabelText('E-mail de teste terminado em .test'), { target: { value: 'a@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Muitas tentativas');
    expect(screen.getByLabelText('E-mail de teste terminado em .test')).toHaveValue('a@example.test');
  });

  it('takes the token out of the address bar and changes the password with it', async () => {
    open(`/reset-password#token=${token}`);
    expect(window.location.href).not.toContain(token);
    fillPasswords();
    expect(await screen.findByRole('heading', { name: 'Senha trocada' })).toHaveFocus();
    expect(reset).toHaveBeenCalledExactlyOnceWith(token, password);
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login');
  });

  it('names the account that is already open instead of offering to sign in', async () => {
    vi.mocked(accountClient.me).mockResolvedValue({ id: '22222222-2222-4222-8222-222222222222', email: 'b@example.test' });
    open(`/reset-password#token=${token}`);
    fillPasswords();
    expect(await screen.findByText('b@example.test')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Entrar' })).not.toBeInTheDocument();
  });

  it('does not use up the link when the two passwords differ', async () => {
    open(`/reset-password#token=${token}`);
    fillPasswords(password, `${password}-x`);
    expect(await screen.findByRole('alert')).toHaveTextContent('não são iguais');
    expect(reset).not.toHaveBeenCalled();
  });

  it('reads the token even if a full stop was copied with the link', async () => {
    open(`/reset-password#token=${token}.`);
    fillPasswords();
    await screen.findByRole('heading', { name: 'Senha trocada' });
    expect(reset).toHaveBeenCalledExactlyOnceWith(token, password);
  });

  it('never shortens a pasted password silently', () => {
    open(`/reset-password#token=${token}`);
    expect(screen.getByLabelText('Nova senha de teste')).not.toHaveAttribute('maxlength');
  });

  it('keeps the link after a temporary limit', async () => {
    reset.mockRejectedValueOnce(new ApiError(429, 'RATE_LIMITED', 'Muitas tentativas.'));
    open(`/reset-password#token=${token}`);
    fillPasswords();
    expect(await screen.findByRole('alert')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByRole('heading', { name: 'Senha trocada' })).toBeInTheDocument();
  });

  it('explains a password over 72 bytes without using up the link', async () => {
    open(`/reset-password#token=${token}`);
    fillPasswords('ã'.repeat(37));
    expect(await screen.findByRole('alert')).toHaveTextContent('longa demais');
    expect(reset).not.toHaveBeenCalled();
  });

  it('asks for a new link when the server used the old one without confirming the password', async () => {
    reset.mockRejectedValue(new ApiError(503, 'RESET_NOT_SAVED', 'x'));
    open(`/reset-password#token=${token}`);
    fillPasswords();
    expect(await screen.findByRole('alert')).toHaveTextContent('não confirmou a nova senha');
    expect(screen.queryByLabelText('Nova senha de teste')).not.toBeInTheDocument();
    expect(screen.getByText('Peça um novo link para continuar.')).toBeInTheDocument();
  });

  it('offers a new link when the old one is used or missing', async () => {
    reset.mockRejectedValue(new ApiError(400, 'RESET_LINK_INVALID', 'Confira os campos informados.'));
    open(`/reset-password#token=${token}`);
    fillPasswords();
    expect(await screen.findByRole('alert')).toHaveTextContent('já foi usado ou venceu');
    expect(screen.queryByLabelText('Nova senha de teste')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pedir novo link' })).toHaveAttribute('href', '/forgot-password');
  });

  it('says that the password changed even if other sessions are not confirmed as ended', async () => {
    reset.mockRejectedValue(new ApiError(503, 'RESET_REVOCATION_UNCONFIRMED', 'x'));
    open(`/reset-password#token=${token}`);
    fillPasswords();
    expect(await screen.findByRole('heading', { name: 'Senha trocada' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('outros aparelhos');
  });
});
