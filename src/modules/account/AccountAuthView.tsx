import type { FormEvent } from 'react';
import { AccountFrame, EmailField, PasswordField } from './AccountFrame';
import { t } from '../../i18n';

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

/** What the account keeps, in full, and who allows it. A change of meaning also changes ACCOUNT_TERMS and private.account_terms(). */
export function AccountTerms({ disabled }: { disabled: boolean }) {
  return <>
    <p>{t('Esta conta guarda neste computador o seu e-mail, o que você escrever nela e quem autorizou, com a data. Outros alunos não veem. Quem cuida deste computador pode ver.')}</p>
    <details className="lp-account-terms">
      <summary>{t('Privacidade desta conta')}</summary>
      <ul>
        <li>{t('O que fica guardado: e-mail, senha embaralhada, datas de entrada, matérias, notas, metas, provas e lições. E também quem autorizou a conta, quando, e a versão deste texto.')}</li>
        <li>{t('Onde: no banco de dados deste computador. Ninguém usa esses dados para anúncios nem para inteligência artificial.')}</li>
        <li>{t('Por quanto tempo: até você excluir a conta. Ela não é apagada sozinha.')}</li>
        <li>{t('Notas do Lyceum só entram se você conectar o Lyceum. Essa leitura pede outra autorização.')}</li>
        <li>{t('Seus direitos: em “Minha conta”, você ou o seu responsável pode ver, baixar e apagar tudo. Excluir a conta também retira a autorização. É preciso a senha da conta; se você esqueceu, peça a quem cuida deste computador.')}</li>
        <li>{t('Ainda falta definir um adulto responsável pelos dados e um e-mail de contato. Por isso, use só dados de teste.')}</li>
      </ul>
    </details>
    <fieldset className="lp-account-consent" disabled={disabled}>
      <legend>{t('Quem autoriza esta conta?')}</legend>
      <label><input type="radio" name="allowed-by" value="guardian" required /><span>{t('Meu responsável já autorizou. Tenho menos de 18 anos.')}</span></label>
      <label><input type="radio" name="allowed-by" value="adult" required /><span>{t('Eu mesmo. Tenho 18 anos ou mais.')}</span></label>
    </fieldset>
  </>;
}

export function AccountAuthView({
  mode, email, password, loading, busy, error, onEmailChange, onPasswordChange, onSubmit, onToggleMode,
}: AccountAuthViewProps) {
  return (
    <AccountFrame>
      {error && <p role="alert" className="lp-account-error">{error}</p>}
      {loading ? <p role="status">{t('Verificando sessão…')}</p> : (
        <section className="lp-account-login" aria-label={t('Autenticação de teste')}>
          <h2>{mode === 'login' ? t('Entrar') : t('Criar conta de teste')}</h2>
          <p>{t('Use só um e-mail e uma senha de teste.')}</p>
          <form onSubmit={onSubmit}>
            <EmailField value={email} onChange={onEmailChange} disabled={busy} />
            {/* The key hides a shown password again when switching between sign-in and registration. */}
            <PasswordField key={mode} id="account-password" label={t('Senha de teste (mínimo 12 caracteres)')} maxLength={128}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={onPasswordChange} disabled={busy} />
            {mode === 'register' && <AccountTerms disabled={busy} />}
            <button type="submit" disabled={busy} className="lp-account-cta">{busy ? t('Aguarde…') : mode === 'login' ? t('Entrar') : t('Criar conta de teste')}</button>
          </form>
          {mode === 'login' && <p><a href="/forgot-password" className="inline-flex min-h-11 items-center">{t('Esqueci minha senha')}</a></p>}
          <button type="button" disabled={busy} className="lp-account-link" onClick={onToggleMode}>
            {mode === 'login' ? t('Criar uma conta de teste') : t('Já tenho uma conta de teste')}
          </button>
          {mode === 'login' && <p><a href="/account" className="inline-flex min-h-11 items-center">{t('Já entrei em outra aba')}</a></p>}
        </section>
      )}
    </AccountFrame>
  );
}
