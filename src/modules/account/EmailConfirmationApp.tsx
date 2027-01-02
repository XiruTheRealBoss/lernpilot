import { useEffect, useRef, useState } from 'react';
import { AccountFrame, FormError } from './AccountFrame';
import { accountClient, failureText } from './client';
import { SetPassword } from './SetPassword';
import type { AccountConsent } from '../../shared/contracts/core';
import { t, tx } from '../../i18n';

/** Shown after a registration. Registering again with the same answer sends a new link. */
export function ConfirmationPending({ email, consent, onSignIn }: { email: string; consent: AccountConsent; onSignIn: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => { if (sent) note.current?.focus(); }, [sent]);
  async function sendAgain() {
    setBusy(true); setError(''); setSent(false);
    try { await accountClient.register(email, consent); setSent(true); }
    catch (failure) { setError(failureText(failure)); }
    finally { setBusy(false); }
  }
  return (
    <AccountFrame title={t('Confirme seu e-mail')}>
      <section className="lp-account-login" aria-label={t('Confirmação de e-mail')}>
        <h2 ref={heading} tabIndex={-1}>{t('Confirme seu e-mail')}</h2>
        <p>{tx('Falta um passo: abra o link que enviamos para {email} e crie sua senha. Ele vale por 1 hora e só funciona uma vez.', { email: <strong className="lp-account-address">{email}</strong> })}</p>
        {/* Auth sends nothing to an address that already has an account, and the page must not say which case it is. */}
        <p>{tx('Não chegou? Confira a pasta de spam. Se este e-mail já tem uma conta, não enviamos outro link: entre ou {recover}.', { recover: <a href="/forgot-password">{t('crie uma nova senha')}</a> })}</p>
        {error && <FormError key={error}>{error}</FormError>}
        {sent && <p ref={note} role="status" tabIndex={-1}>{t('Se este e-mail ainda não tem uma conta ativa, enviamos um novo link. Use sempre o mais recente.')}</p>}
        <button type="button" disabled={busy} className="lp-account-link" onClick={() => void sendAgain()}>{busy ? t('Aguarde…') : t('Enviar novo link')}</button>
        <button type="button" className="lp-account-link" onClick={onSignIn}>{t('Voltar para entrar')}</button>
      </section>
    </AccountFrame>
  );
}

/** /confirm-email, where the link of the registration e-mail leads: the owner of the mailbox sets the password. */
export default function EmailConfirmationApp() {
  return (
    <AccountFrame title={t('Crie sua senha')}>
      <SetPassword region={t('Confirmação de e-mail')} title={t('Crie sua senha')} doneTitle={t('Conta ativada')}
        intro={t('Falta só a senha da sua conta de teste. Use de 12 a 72 caracteres.')}
        label={t('Senha de teste')} repeatLabel={t('Repita a senha')} submitLabel={t('Ativar conta')}
        save={(token, password) => accountClient.confirmEmail(token, password)}
        doneText={t('A conta está ativa. Entre com o e-mail e a senha que você criou.')}
        withoutLink={problem => problem === 'PASSWORD_NOT_SAVED'
          ? <p>{tx('Seu e-mail já foi confirmado. Falta só a senha: {recover}.', { recover: <a href="/forgot-password">{t('peça um link para criar a senha')}</a> })}</p>
          : <>
            <p>{problem ? t('Para receber um novo link, preencha o cadastro de novo com o mesmo e-mail.') : t('Abra o link do e-mail de novo. Se ele venceu, preencha o cadastro de novo com o mesmo e-mail.')}</p>
            <p><a href="/register" className="inline-flex min-h-11 items-center">{t('Pedir novo link')}</a></p>
            <p>{tx('Se já ativou a conta, {signIn} ou {recover}.', { signIn: <a href="/login">{t('entre')}</a>, recover: <a href="/forgot-password">{t('crie uma nova senha')}</a> })}</p>
          </>} />
    </AccountFrame>
  );
}
