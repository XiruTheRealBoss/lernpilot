import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AccountFrame, EmailField, FormError } from './AccountFrame';
import { accountClient, ApiError, failureText } from './client';
import { useLinkToken } from './linkToken';

/** Asks for a new link. Worded the same for every address, so it does not reveal who has an account. */
function ResendConfirmation({ email: known, onRequest }: { email?: string; onRequest?: () => void }) {
  const [email, setEmail] = useState(known ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (sent) note.current?.focus(); }, [sent]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setSent(false); onRequest?.();
    try { await accountClient.resendConfirmation(email); setSent(true); }
    catch (failure) { setError(failureText(failure)); }
    finally { setBusy(false); }
  }
  return <>
    {error && <FormError key={error}>{error}</FormError>}
    {sent && <p ref={note} role="status" tabIndex={-1}>Se este e-mail ainda espera a confirmação, enviamos um novo link. Use sempre o mais recente. Não chegou? Espere alguns minutos e peça outro.</p>}
    <form onSubmit={(event) => void submit(event)}>
      {known === undefined && <EmailField value={email} onChange={setEmail} disabled={busy} />}
      <button type="submit" disabled={busy} className={known === undefined ? 'lp-account-cta' : 'lp-account-link'}>{busy ? 'Aguarde…' : 'Enviar novo link'}</button>
    </form>
  </>;
}

/** Shown after a registration, and after a sign-in with an address that is not confirmed yet. */
export function ConfirmationPending({ email, registered, onSignIn }: { email: string; registered: boolean; onSignIn: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return (
    <AccountFrame>
      <section className="lp-account-login" aria-label="Confirmação de e-mail">
        <h2 ref={heading} tabIndex={-1}>Confirme seu e-mail</h2>
        <p>{registered ? 'Falta um passo: abra o link que enviamos para' : 'Antes de entrar, abra o link que enviamos para'} <strong className="lp-account-address">{email}</strong>. Ele vale por 1 hora e só funciona uma vez.</p>
        {/* Auth sends nothing to an address that already has an account, and the page must not say which case it is. */}
        <p>Não chegou? Confira a pasta de spam.{registered && <> Se este e-mail já tem uma conta, não enviamos outro link: entre ou <a href="/forgot-password">crie uma nova senha</a>.</>}</p>
        <ResendConfirmation email={email} />
        <button type="button" className="lp-account-link" onClick={onSignIn}>Voltar para entrar</button>
      </section>
    </AccountFrame>
  );
}

/** /confirm-email, where the link of the registration e-mail leads. Shows no account data and signs nobody in. */
export default function EmailConfirmationApp() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [spent, setSpent] = useState(false);
  const [signedInAs, setSignedInAs] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const [token, setToken] = useLinkToken(() => { setError(''); setDone(false); setSpent(false); });
  useEffect(() => { if (done) heading.current?.focus(); }, [done]);
  async function confirm() {
    setBusy(true); setError('');
    try {
      await accountClient.confirmEmail(token);
      // The link may belong to another account than the one that is open in this browser.
      setSignedInAs(await accountClient.me().then(user => user.email, () => ''));
      setDone(true);
    }
    catch (failure) {
      if (failure instanceof ApiError && failure.code === 'CONFIRMATION_LINK_INVALID') {
        setToken(''); setSpent(true);
        setError('O link não é válido, já foi usado ou venceu.');
      } else setError(failureText(failure));
    } finally { setBusy(false); }
  }
  return (
    <AccountFrame>
      <section className="lp-account-login" aria-label="Confirmação de e-mail">
        <h2 ref={heading} tabIndex={-1}>{done ? 'E-mail confirmado' : 'Confirme seu e-mail'}</h2>
        {error && <FormError key={error}>{error}</FormError>}
        {done ? <>
          <p role="status">A conta está ativa. Entre com o e-mail e a senha dela.</p>
          {signedInAs ? <p>Neste navegador, a conta <strong className="lp-account-address">{signedInAs}</strong> está aberta. <a href="/account">Abra essa conta</a> e saia dela antes de entrar com outra.</p>
            : <p><a href="/login">Entrar</a></p>}
          <p>Não lembra a senha? <a href="/forgot-password">Crie uma nova</a>.</p>
        </> : token ? <>
          {/* A click, not the page load, uses up the link: mail scanners also open pages. */}
          <p>Falta um clique para ativar sua conta de teste.</p>
          <button type="button" disabled={busy} className="lp-account-cta" onClick={() => void confirm()}>{busy ? 'Aguarde…' : 'Ativar conta'}</button>
        </> : <>
          <p>{spent ? 'Peça um novo link para continuar.' : 'Abra o link do e-mail de novo ou peça um novo link.'} Se já ativou a conta, é só <a href="/login">entrar</a>.</p>
          <ResendConfirmation onRequest={() => setError('')} />
        </>}
      </section>
    </AccountFrame>
  );
}
