import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AccountFrame, EmailField, FormError, PasswordField } from './AccountFrame';
import { accountClient, ApiError } from './client';
import { useLinkToken } from './linkToken';
import { openSessionSignal } from './sessionSignal';
import { t, tx } from '../../i18n';

const failureText = (failure: unknown) => failure instanceof ApiError ? failure.message : t('Não deu certo agora. Tente de novo daqui a pouco.');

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
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [spent, setSpent] = useState(false);
  const [signedInAs, setSignedInAs] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const [token, setToken] = useLinkToken(() => { setError(''); setDone(false); setSpent(false); });
  // The form disappears on success; move the focus so it is not lost. Errors take it themselves.
  useEffect(() => { if (done) heading.current?.focus(); }, [done]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password !== repeated) { setError(t('As duas senhas não são iguais.')); return; }
    // Supabase Auth counts bytes, so accented letters count twice.
    if (new TextEncoder().encode(password).length > 72) { setError(t('A senha é longa demais. Letras com acento contam em dobro.')); return; }
    setBusy(true); setError('');
    const finish = async () => {
      // The link may belong to another account than the one that is open in this browser.
      const open = await accountClient.me().then(user => user.email, () => '');
      setSignedInAs(open);
      setPassword(''); setRepeated(''); setDone(true);
      // Other tabs ask the server again and leave the account if its session has ended. An open one is not affected.
      if (open) return;
      const signal = openSessionSignal(() => undefined);
      signal.publish('changed');
      signal.close();
    };
    try { await accountClient.resetPassword(token, password); await finish(); }
    catch (failure) {
      const code = failure instanceof ApiError ? failure.code : '';
      if (code === 'RESET_REVOCATION_UNCONFIRMED') {
        await finish();
        setError(t('O servidor ainda não confirmou o fim das sessões em outros aparelhos.'));
      } else if (code === 'RESET_LINK_INVALID' || code === 'RESET_NOT_SAVED') {
        setToken(''); setPassword(''); setRepeated(''); setSpent(true);
        setError(code === 'RESET_LINK_INVALID' ? t('O link não é válido, já foi usado ou venceu.')
          : t('O servidor não confirmou a nova senha, e este link não vale mais.'));
      } else setError(failureText(failure));
    } finally { setBusy(false); }
  }
  return (
    <section className="lp-account-login" aria-label={t('Recuperação de senha')}>
      <h2 ref={heading} tabIndex={-1}>{done ? t('Senha trocada') : t('Criar nova senha')}</h2>
      {error && <FormError key={error}>{error}</FormError>}
      {done ? <>
        <p role="status">{t('Sua nova senha já vale. Entre com ela para continuar.')}</p>
        {signedInAs ? <p>{tx('Neste navegador, a conta {email} está aberta. {open} e saia dela antes de entrar com outra.', { email: <strong className="lp-account-address">{signedInAs}</strong>, open: <a href="/account">{t('Abra essa conta')}</a> })}</p>
          : <p><a href="/login">{t('Entrar')}</a></p>}
      </> : !token ? <>
        <p>{spent ? t('Peça um novo link para continuar.') : t('Abra o link do e-mail de novo ou peça um novo link.')}</p>
        <p><a href="/forgot-password">{t('Pedir novo link')}</a></p>
      </> : <>
        <p>{t('Use de 12 a 72 caracteres. Depois da troca, você sai da conta em todos os aparelhos.')}</p>
        <form onSubmit={(event) => void submit(event)}>
          <PasswordField id="new-password" label={t('Nova senha de teste')} autoComplete="new-password"
            value={password} onChange={setPassword} disabled={busy} />
          <PasswordField id="repeat-password" label={t('Repita a nova senha')} autoComplete="new-password"
            value={repeated} onChange={setRepeated} disabled={busy} />
          <button type="submit" disabled={busy} className="lp-account-cta">{busy ? t('Aguarde…') : t('Salvar nova senha')}</button>
        </form>
      </>}
    </section>
  );
}

/** /forgot-password asks for the e-mail; /reset-password is where its link leads. Neither shows account data. */
export default function PasswordRecoveryApp() {
  const reset = window.location.pathname.replace(/\/$/, '') === '/reset-password';
  return <AccountFrame>{reset ? <ResetPassword /> : <ForgotPassword />}</AccountFrame>;
}
