import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { FormError, PasswordField } from './AccountFrame';
import { accountClient, ApiError, failureText } from './client';
import { useLinkToken } from './linkToken';
import { openSessionSignal } from './sessionSignal';
import { t, tx } from '../../i18n';

/** Why the link cannot be used any more; undefined if the page was only opened or loaded again without it. */
export type LinkProblem = 'LINK_INVALID' | 'PASSWORD_NOT_SAVED';

/** The page behind an e-mail link: sets a password with the single-use token. Shows no account data, signs nobody in. */
export function SetPassword({ region, title, doneTitle, intro, label, repeatLabel, submitLabel, save, doneText, withoutLink }: {
  region: string; title: string; doneTitle: string; intro: string; label: string; repeatLabel: string; submitLabel: string;
  save: (token: string, password: string) => Promise<void>;
  doneText: string;
  withoutLink: (problem: LinkProblem | undefined) => ReactNode;
}) {
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState<LinkProblem>();
  const [signedInAs, setSignedInAs] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const [token, setToken] = useLinkToken(() => { setError(''); setDone(false); setProblem(undefined); });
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
    try { await save(token, password); await finish(); }
    catch (failure) {
      const code = failure instanceof ApiError ? failure.code : '';
      if (code === 'REVOCATION_UNCONFIRMED') {
        await finish();
        setError(t('O servidor ainda não confirmou o fim das sessões em outros aparelhos.'));
      } else if (code === 'LINK_INVALID' || code === 'PASSWORD_NOT_SAVED') {
        setToken(''); setPassword(''); setRepeated(''); setProblem(code);
        setError(code === 'LINK_INVALID' ? t('O link não é válido, já foi usado ou venceu.')
          : t('O servidor não confirmou a nova senha, e este link não vale mais.'));
      } else setError(failureText(failure));
    } finally { setBusy(false); }
  }
  return (
    <section className="lp-account-login" aria-label={region}>
      <h2 ref={heading} tabIndex={-1}>{done ? doneTitle : title}</h2>
      {error && <FormError key={error}>{error}</FormError>}
      {done ? <>
        <p role="status">{doneText}</p>
        {signedInAs ? <p>{tx('Neste navegador, a conta {email} está aberta. {open} e saia dela antes de entrar com outra.', { email: <strong className="lp-account-address">{signedInAs}</strong>, open: <a href="/account">{t('Abra essa conta')}</a> })}</p>
          : <p><a href="/login">{t('Entrar')}</a></p>}
      </> : !token ? withoutLink(problem) : <>
        <p id="password-rules">{intro}</p>
        <form onSubmit={(event) => void submit(event)}>
          <PasswordField id="new-password" describedBy="password-rules" label={label} autoComplete="new-password"
            value={password} onChange={setPassword} disabled={busy} />
          <PasswordField id="repeat-password" label={repeatLabel} autoComplete="new-password"
            value={repeated} onChange={setRepeated} disabled={busy} />
          <button type="submit" disabled={busy} className="lp-account-cta">{busy ? t('Aguarde…') : submitLabel}</button>
        </form>
      </>}
    </section>
  );
}
