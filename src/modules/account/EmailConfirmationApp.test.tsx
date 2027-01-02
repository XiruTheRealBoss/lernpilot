import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import EmailConfirmationApp from './EmailConfirmationApp';
import LocalAccountApp from './LocalAccountApp';
import { accountClient, ApiError } from './client';
import { ACCOUNT_TERMS } from '../../shared/contracts/core';
import { openSessionSignal } from './sessionSignal';

const token = 'b2'.repeat(28);
const email = 'a@example.test';
const consent = { allowedBy: 'guardian', terms: ACCOUNT_TERMS };
const password = 'fictional-fixture-only';
const open = (path: string) => { window.history.replaceState(null, '', path); };
const typeEmail = () => fireEvent.change(screen.getByLabelText('E-mail de teste'), { target: { value: email } });
function createPassword() {
  fireEvent.change(screen.getByLabelText('Senha de teste'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Repita a senha'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Ativar conta' }));
}

// The password form itself is covered by PasswordRecoveryApp.test.tsx.
describe('e-mail confirmation', () => {
  let confirm: MockInstance<typeof accountClient.confirmEmail>;
  let register: MockInstance<typeof accountClient.register>;
  beforeEach(() => {
    confirm = vi.spyOn(accountClient, 'confirmEmail').mockResolvedValue();
    register = vi.spyOn(accountClient, 'register').mockResolvedValue();
    vi.spyOn(accountClient, 'me').mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'x'));
  });
  afterEach(() => { cleanup(); open('/'); });

  it('activates the account with the password chosen behind the link', async () => {
    open(`/confirm-email#token=${token}`);
    render(<EmailConfirmationApp />);
    expect(window.location.href).not.toContain(token);
    expect(confirm).not.toHaveBeenCalled();
    createPassword();
    expect(await screen.findByRole('heading', { name: 'Conta ativada' })).toHaveFocus();
    expect(confirm).toHaveBeenCalledExactlyOnceWith(token, password);
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login');
  });

  it('offers a new link when the old one is no longer valid', async () => {
    confirm.mockRejectedValue(new ApiError(400, 'LINK_INVALID', 'x'));
    open(`/confirm-email#token=${token}`);
    render(<EmailConfirmationApp />);
    createPassword();
    expect(await screen.findByRole('alert')).toHaveTextContent('já foi usado ou venceu');
    expect(screen.getByRole('link', { name: 'Pedir novo link' })).toHaveAttribute('href', '/register');
  });

  it('leads to the password recovery when the address is confirmed but the password was not saved', async () => {
    confirm.mockRejectedValue(new ApiError(503, 'PASSWORD_NOT_SAVED', 'x'));
    open(`/confirm-email#token=${token}`);
    render(<EmailConfirmationApp />);
    createPassword();
    expect(await screen.findByRole('link', { name: 'peça um link para criar a senha' })).toHaveAttribute('href', '/forgot-password');
    expect(screen.queryByRole('link', { name: 'Pedir novo link' })).not.toBeInTheDocument();
  });

  it('points back to the e-mail after a reload, because the link still works', () => {
    open('/confirm-email');
    render(<EmailConfirmationApp />);
    expect(screen.getByText(/Abra o link do e-mail de novo/)).toBeInTheDocument();
  });

  it('names the account that is already open instead of offering to sign in', async () => {
    vi.mocked(accountClient.me).mockResolvedValue({ id: '22222222-2222-4222-8222-222222222222', email: 'b@example.test' });
    open(`/confirm-email#token=${token}`);
    render(<EmailConfirmationApp />);
    createPassword();
    expect(await screen.findByText('b@example.test')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Entrar' })).not.toBeInTheDocument();
  });

  async function registerAddress() {
    open('/register');
    render(<LocalAccountApp />);
    await screen.findByRole('button', { name: 'Criar conta de teste' });
    expect(screen.queryByLabelText(/Senha/)).not.toBeInTheDocument();
    typeEmail();
    expect(screen.getByLabelText('Eu mesmo. Tenho 18 anos ou mais.')).toBeRequired();
    fireEvent.click(screen.getByLabelText('Meu responsável já autorizou. Tenho menos de 18 anos.'));
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta de teste' }));
  }

  it('registers without a password and then waits for the e-mail', async () => {
    await registerAddress();
    expect(await screen.findByRole('heading', { name: 'Confirme seu e-mail' })).toHaveFocus();
    expect(screen.getByText(email)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Área protegida' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Enviar novo link' }));
    expect(await screen.findByRole('status')).toHaveFocus();
    expect(register.mock.calls).toEqual([[email, consent], [email, consent]]);
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para entrar' }));
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByLabelText('E-mail de teste')).toHaveFocus();
  });

  it('keeps the form after a refused registration', async () => {
    register.mockRejectedValue(new ApiError(429, 'RATE_LIMITED', 'Muitas tentativas.'));
    await registerAddress();
    expect(await screen.findByRole('alert')).toHaveFocus();
    expect(screen.getByLabelText('E-mail de teste')).toHaveValue(email);
  });

  it('leads to the sign-in form once the account was activated in another tab', async () => {
    await registerAddress();
    await screen.findByRole('heading', { name: 'Confirme seu e-mail' });
    const otherTab = openSessionSignal(() => undefined);
    otherTab.publish('changed');
    otherTab.close();
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.queryByText(email)).not.toBeInTheDocument();
  });
});
