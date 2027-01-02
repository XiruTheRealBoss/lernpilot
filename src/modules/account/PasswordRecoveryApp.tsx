import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AccountFrame, EmailField, FormError } from './AccountFrame';
import { accountClient, failureText } from './client';
import { SetPassword } from './SetPassword';
import { t } from '../../i18n';

function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(sent);
  useEffect(() => { if (shown.current !== sent) heading.current?.focus(); shown.current = sent; }, [sent]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try { await accountClient.forgotPassword(email); setSent(true); }
    catch (failure) { setError(failureText(failure)); }
    finally { setBusy(false); }
  }
  return (
    <section className="lp-account-login" aria-label={t('Recuperação de senha')}>
      <h2 ref={heading} tabIndex={-1}>{t('Esqueci minha senha')}</h2>
      {error && <FormError key={error}>{error}</FormError>}
      {sent ? <>
        {/* Worded the same for every address, so the page does not reveal who has an account. */}
        <p role="status">{t('Se existir uma conta com este e-mail, enviamos um link para criar uma nova senha. Ele vale por 1 hora e só funciona uma vez.')}</p>
        <p>{t('Não chegou? Confira a pasta de spam. Se precisar, espere alguns minutos e peça outro link.')}</p>
        <button type="button" className="lp-account-link" onClick={() => setSent(false)}>{t('Pedir outro link')}</button>
      </> : <>
        <p>{t('Digite o e-mail da sua conta. Vamos enviar um link para você criar uma nova senha.')}</p>
        <form onSubmit={(event) => void submit(event)}>
          <EmailField value={email} onChange={setEmail} disabled={busy} />
          <button type="submit" disabled={busy} className="lp-account-cta">{busy ? t('Aguarde…') : t('Enviar link')}</button>
        </form>
      </>}
      <p><a href="/login">{t('Voltar para entrar')}</a></p>
    </section>
  );
}

function ResetPassword() {
  return (
    <SetPassword region={t('Recuperação de senha')} title={t('Criar nova senha')} doneTitle={t('Senha trocada')}
      intro={t('Use de 12 a 72 caracteres. Depois da troca, você sai da conta em todos os aparelhos.')}
      label={t('Nova senha de teste')} repeatLabel={t('Repita a nova senha')} submitLabel={t('Salvar nova senha')}
      save={(token, password) => accountClient.resetPassword(token, password)}
      doneText={t('Sua nova senha já vale. Entre com ela para continuar.')}
      withoutLink={problem => <>
        <p>{problem ? t('Peça um novo link para continuar.') : t('Abra o link do e-mail de novo ou peça um novo link.')}</p>
        <p><a href="/forgot-password">{t('Pedir novo link')}</a></p>
      </>} />
  );
}

/** /forgot-password asks for the e-mail; /reset-password is where its link leads. Neither shows account data. */
export default function PasswordRecoveryApp() {
  const reset = window.location.pathname.replace(/\/$/, '') === '/reset-password';
  return <AccountFrame title={reset ? t('Criar nova senha') : t('Esqueci minha senha')}>{reset ? <ResetPassword /> : <ForgotPassword />}</AccountFrame>;
}
