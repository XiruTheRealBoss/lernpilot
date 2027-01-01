import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AccountFrame, EmailField, PasswordField } from './AccountFrame';
import { accountClient, ApiError } from './client';
import { openSessionSignal } from './sessionSignal';

const failureText = (failure: unknown) => failure instanceof ApiError ? failure.message : 'Não foi possível concluir a solicitação.';
const tokenFromLink = () => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';

function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (sent) heading.current?.focus(); }, [sent]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError('');
    try { await accountClient.forgotPassword(email); setSent(true); }
    catch (failure) { setError(failureText(failure)); }
    finally { setBusy(false); }
  }
  return (
    <section className="lp-account-login" aria-label="Recuperação de senha">
      <h2 ref={heading} tabIndex={-1}>Esqueci minha senha</h2>
      {error && <p role="alert" className="lp-account-error">{error}</p>}
      {sent ? <>
        {/* Worded the same for every address, so the page does not reveal who has an account. */}
        <p role="status">Se existir uma conta com este e-mail, enviamos um link para criar uma nova senha. Ele vale por 1 hora e só funciona uma vez.</p>
        <p>Não chegou? Confira a pasta de spam. Se precisar, espere alguns minutos e peça outro link.</p>
        <button type="button" className="lp-account-link" onClick={() => setSent(false)}>Pedir outro link</button>
      </> : <>
        <p>Digite o e-mail da sua conta. Vamos enviar um link para você criar uma nova senha.</p>
        <form onSubmit={(event) => void submit(event)}>
          <EmailField value={email} onChange={setEmail} disabled={busy} />
          <button type="submit" disabled={busy} className="lp-account-cta">{busy ? 'Aguarde…' : 'Enviar link'}</button>
        </form>
      </>}
      <p><a href="/login">Voltar para entrar</a></p>
    </section>
  );
}

function ResetPassword() {
  const [token, setToken] = useState(tokenFromLink);
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [spent, setSpent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Keeps the single-use token out of the address bar and the browser history.
    const takeToken = () => {
      const next = tokenFromLink();
      if (!next) return;
      setToken(next); setError(''); setDone(false); setSpent(false);
      window.history.replaceState(null, '', window.location.pathname);
    };
    takeToken();
    // A second link opened in this tab changes only the fragment, without loading the page again.
    window.addEventListener('hashchange', takeToken);
    return () => window.removeEventListener('hashchange', takeToken);
  }, []);
  // The form disappears on success or with a used link; move the focus so it is not lost.
  useEffect(() => { if (done || (!token && error)) heading.current?.focus(); }, [done, token, error]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password !== repeated) { setError('As duas senhas não são iguais.'); return; }
    // Supabase Auth counts bytes, so accented letters count twice.
    if (new TextEncoder().encode(password).length > 72) { setError('A senha é longa demais. Letras com acento contam em dobro.'); return; }
    setBusy(true); setError('');
    const finish = () => {
      setPassword(''); setRepeated(''); setDone(true);
      // Other tabs ask the server again and leave the account if its session has ended.
      const signal = openSessionSignal(() => undefined);
      signal.publish('changed');
      signal.close();
    };
    try { await accountClient.resetPassword(token, password); finish(); }
    catch (failure) {
      const code = failure instanceof ApiError ? failure.code : '';
      if (code === 'RESET_REVOCATION_UNCONFIRMED') {
        finish();
        setError('O servidor ainda não confirmou o fim das sessões em outros aparelhos.');
      } else if (code === 'RESET_LINK_INVALID' || code === 'RESET_NOT_SAVED') {
        setToken(''); setPassword(''); setRepeated(''); setSpent(true);
        setError(code === 'RESET_LINK_INVALID' ? 'O link não é válido, já foi usado ou venceu.'
          : 'O servidor não confirmou a nova senha, e este link não vale mais.');
      } else setError(failureText(failure));
    } finally { setBusy(false); }
  }
  return (
    <section className="lp-account-login" aria-label="Recuperação de senha">
      <h2 ref={heading} tabIndex={-1}>{done ? 'Senha trocada' : 'Criar nova senha'}</h2>
      {error && <p role="alert" className="lp-account-error">{error}</p>}
      {done ? <>
        <p role="status">Sua nova senha já vale. Entre com ela para continuar.</p>
        <p><a href="/login">Entrar</a></p>
      </> : !token ? <>
        <p>{spent ? 'Peça um novo link para continuar.' : 'Abra o link do e-mail de novo ou peça um novo link.'}</p>
        <p><a href="/forgot-password">Pedir novo link</a></p>
      </> : <>
        <p>Use de 12 a 72 caracteres. Depois da troca, você sai da conta em todos os aparelhos.</p>
        <form onSubmit={(event) => void submit(event)}>
          <PasswordField id="new-password" label="Nova senha de teste" maxLength={72} autoComplete="new-password"
            value={password} onChange={setPassword} disabled={busy} />
          <PasswordField id="repeat-password" label="Repita a nova senha" maxLength={72} autoComplete="new-password"
            value={repeated} onChange={setRepeated} disabled={busy} />
          <button type="submit" disabled={busy} className="lp-account-cta">{busy ? 'Aguarde…' : 'Salvar nova senha'}</button>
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
