import type { FormEvent } from 'react';
import { AccountFrame, EmailField, FormError, PasswordField } from './AccountFrame';

export interface AccountAuthViewProps {
  mode: 'login' | 'register';
  email: string;
  password: string;
  loading: boolean;
  busy: boolean;
  error: string;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onToggleMode: () => void;
}

export function AccountAuthView({
  mode, email, password, loading, busy, error, onEmailChange, onPasswordChange, onSubmit, onToggleMode,
}: AccountAuthViewProps) {
  return (
    <AccountFrame>
      {error && <FormError key={error}>{error}</FormError>}
      {loading ? <p role="status">Verificando sessão…</p> : (
        <section className="lp-account-login" aria-label="Autenticação de teste">
          <h2>{mode === 'login' ? 'Entrar' : 'Criar conta de teste'}</h2>
          <p>{mode === 'login' ? 'Use só um e-mail e uma senha de teste.' : 'Use só um e-mail de teste. Enviamos um link, e nele você cria a senha.'}</p>
          <form onSubmit={onSubmit}>
            <EmailField value={email} onChange={onEmailChange} disabled={busy} />
            {mode === 'login' && <PasswordField id="account-password" label="Senha de teste (mínimo 12 caracteres)" maxLength={128}
              autoComplete="current-password" value={password} onChange={onPasswordChange} disabled={busy} />}
            <button type="submit" disabled={busy} className="lp-account-cta">{busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Criar conta de teste'}</button>
          </form>
          {mode === 'login' && <p><a href="/forgot-password">Esqueci minha senha</a></p>}
          <button type="button" disabled={busy} className="lp-account-link" onClick={onToggleMode}>
            {mode === 'login' ? 'Criar uma conta de teste' : 'Já tenho uma conta de teste'}
          </button>
          <p><a href="/account">Já entrei: recarregar</a></p>
        </section>
      )}
    </AccountFrame>
  );
}
