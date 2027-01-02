import type { FormEvent } from 'react';
import { AccountFrame, EmailField, FormError, PasswordField } from './AccountFrame';
import { t, tx } from '../../i18n';
import { PrivacyLink, TermsLink } from '../../design/LegalLinks';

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

/** What the account stores. A change needs a new ACCOUNT_TERMS. */
export function TermsText({ open }: { open?: boolean }) {
  return <details open={open} className="lp-account-terms">
    <summary>{t('Privacidade desta conta')}</summary>
    <ul>
      <li>{t('O que fica guardado: e-mail, senha embaralhada, datas de entrada, matérias, notas, metas, provas e lições. E também quem autorizou a conta, quando, e a versão deste texto.')}</li>
      <li>{t('Onde: no banco de dados deste computador. Ninguém usa esses dados para anúncios nem para inteligência artificial.')}</li>
      <li>{t('Por quanto tempo: até você excluir a conta. Se o seu responsável não autorizar, ela é apagada depois de 30 dias. Se ninguém a ativar, depois de 7 dias.')}</li>
      <li>{t('Notas do Lyceum só entram se você conectar o Lyceum. Essa leitura pede outra autorização.')}</li>
      <li>{t('Seus direitos: em “Minha conta”, você ou o seu responsável pode ver, baixar e apagar tudo. Excluir a conta também retira a autorização. É preciso a senha da conta; se você esqueceu, peça um link novo na página de entrada.')}</li>
      <li>{t('Ainda falta definir um adulto responsável pelos dados e um e-mail de contato. Por isso, use só dados de teste.')}</li>
    </ul>
  </details>;
}

/** Whoever allows the account agrees to both pages. */
export const LegalNote = () => <p className="lp-account-legal">{tx('Com a sua resposta, você aceita estes textos: {terms} e {privacy}.', { terms: <TermsLink />, privacy: <PrivacyLink /> })}</p>;

/** What the account keeps, in full, and who allows it. A change of meaning also changes ACCOUNT_TERMS and private.account_terms(). */
export function AccountTerms({ disabled }: { disabled: boolean }) {
  return <>
    <p>{t('Esta conta guarda neste computador o seu e-mail, o que você escrever nela e quem autorizou, com a data. Outros alunos não veem. Quem cuida deste computador pode ver.')}</p>
    <TermsText />
    <LegalNote />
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
    <AccountFrame title={mode === 'login' ? t('Entrar') : t('Criar conta de teste')}>
      {error && <FormError key={error}>{error}</FormError>}
      {loading ? <p role="status">{t('Verificando sessão…')}</p> : (
        <section className="lp-account-login" aria-label={t('Autenticação de teste')}>
          <h2>{mode === 'login' ? t('Entrar') : t('Criar conta de teste')}</h2>
          <p>{mode === 'login' ? t('Use só um e-mail e uma senha de teste.') : t('Use só um e-mail de teste. Enviamos um link, e nele você cria a senha.')}</p>
          <form onSubmit={onSubmit}>
            <EmailField value={email} onChange={onEmailChange} disabled={busy} />
            {mode === 'login' ? <PasswordField id="account-password" label={t('Senha de teste (mínimo 12 caracteres)')} maxLength={128}
              autoComplete="current-password" value={password} onChange={onPasswordChange} disabled={busy} /> : <AccountTerms disabled={busy} />}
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
