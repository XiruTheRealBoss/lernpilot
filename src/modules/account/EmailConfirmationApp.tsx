import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AccountFrame, EmailField, FormError } from './AccountFrame';
import { accountClient, failureText } from './client';
import { SetPassword } from './SetPassword';

/** Registers again, which sends a new link. Worded the same for every address, so it does not reveal who has an account. */
function NewConfirmationLink({ email: known, onRequest }: { email?: string; onRequest?: () => void }) {
  const [email, setEmail] = useState(known ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (sent) note.current?.focus(); }, [sent]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(''); setSent(false); onRequest?.();
    try { await accountClient.register(email); setSent(true); }
    catch (failure) { setError(failureText(failure)); }
    finally { setBusy(false); }
  }
  return <>
    {error && <FormError key={error}>{error}</FormError>}
    {sent && <p ref={note} role="status" tabIndex={-1}>Se este e-mail ainda não tem uma conta ativa, enviamos um novo link. Use sempre o mais recente.</p>}
    <form onSubmit={(event) => void submit(event)}>
      {known === undefined && <EmailField value={email} onChange={setEmail} disabled={busy} />}
      <button type="submit" disabled={busy} className={known === undefined ? 'lp-account-cta' : 'lp-account-link'}>{busy ? 'Aguarde…' : 'Enviar novo link'}</button>
    </form>
  </>;
}

/** Shown after a registration. */
export function ConfirmationPending({ email, onSignIn }: { email: string; onSignIn: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return (
    <AccountFrame>
      <section className="lp-account-login" aria-label="Confirmação de e-mail">
        <h2 ref={heading} tabIndex={-1}>Confirme seu e-mail</h2>
        <p>Falta um passo: abra o link que enviamos para <strong className="lp-account-address">{email}</strong> e crie sua senha. Ele vale por 1 hora e só funciona uma vez.</p>
        {/* Auth sends nothing to an address that already has an account, and the page must not say which case it is. */}
        <p>Não chegou? Confira a pasta de spam. Se este e-mail já tem uma conta, não enviamos outro link: entre ou <a href="/forgot-password">crie uma nova senha</a>.</p>
        <NewConfirmationLink email={email} />
        <button type="button" className="lp-account-link" onClick={onSignIn}>Voltar para entrar</button>
      </section>
    </AccountFrame>
  );
}

/** /confirm-email, where the link of the registration e-mail leads: the owner of the mailbox sets the password. */
export default function EmailConfirmationApp() {
  const [signedInAs, setSignedInAs] = useState('');
  async function save(token: string, password: string) {
    await accountClient.confirmEmail(token, password);
    // The link may belong to another account than the one that is open in this browser.
    setSignedInAs(await accountClient.me().then(user => user.email, () => ''));
  }
  return (
    <AccountFrame>
      <SetPassword region="Confirmação de e-mail" title="Crie sua senha" doneTitle="Conta ativada"
        intro="Falta só a senha da sua conta de teste. Use de 12 a 72 caracteres."
        label="Senha de teste" repeatLabel="Repita a senha" submitLabel="Ativar conta" save={save}
        done={<>
          <p role="status">A conta está ativa. Entre com o e-mail e a senha que você criou.</p>
          {signedInAs ? <p>Neste navegador, a conta <strong className="lp-account-address">{signedInAs}</strong> está aberta. <a href="/account">Abra essa conta</a> e saia dela antes de entrar com outra.</p>
            : <p><a href="/login">Entrar</a></p>}
        </>}
        withoutLink={(problem, clearError) => problem === 'PASSWORD_NOT_SAVED'
          ? <p>Seu e-mail já foi confirmado. Falta só a senha: <a href="/forgot-password">peça um link para criar a senha</a>.</p>
          : <>
            <p>{problem ? 'Peça um novo link para continuar.' : 'Abra o link do e-mail de novo ou peça um novo link.'} Se já ativou a conta, é só <a href="/login">entrar</a>.</p>
            <NewConfirmationLink onRequest={clearError} />
          </>} />
    </AccountFrame>
  );
}
