import { useEffect, useRef, useState } from 'react';
import { ACCOUNT_TERMS } from '../../shared/contracts/core';
import type { GuardianView } from '../../shared/contracts/guardian';
import { t, tx } from '../../i18n';
import { answerTime, deletionDay } from './answerTime';
import { LegalNote, TermsText } from './AccountAuthView';
import { AccountFrame, FormError } from './AccountFrame';
import { accountClient, ApiError, failureText } from './client';
import { useLinkToken } from './linkToken';

/** /guardian, where the student's link leads: a guardian allows the account or takes that back, without an account of their own. */
export default function GuardianApp() {
  const [view, setView] = useState<GuardianView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const [token, setToken] = useLinkToken(() => { setView(undefined); setError(''); setInvalid(false); });

  function failed(failure: unknown) {
    if (failure instanceof ApiError && failure.code === 'LINK_INVALID') { setToken(''); setInvalid(true); } else setError(failureText(failure));
  }
  const report = useRef(failed);
  useEffect(() => { report.current = failed; });
  useEffect(() => {
    if (!token) return;
    let active = true;
    accountClient.viewGuardianLink(token).then(next => { if (active) setView(next); }, (failure: unknown) => { if (active) report.current(failure); });
    return () => { active = false; };
  }, [token, attempt]);

  async function answer(allowed: boolean) {
    if (busy) return;
    setBusy(true); setError('');
    try { setView(await accountClient.answerGuardianLink(token, allowed)); heading.current?.focus(); }
    catch (failure) { failed(failure); }
    finally { setBusy(false); }
  }
  const allow = (label: string) => <form onSubmit={event => { event.preventDefault(); void answer(true); }}>
    <TermsText open />
    <LegalNote />
    <fieldset className="lp-account-consent" disabled={busy}>
      <legend className="sr-only">{t('Confirmação')}</legend>
      <label><input type="checkbox" required /><span>{t('Sou mãe, pai ou responsável legal por este aluno e li os textos acima.')}</span></label>
    </fieldset>
    <button type="submit" disabled={busy} className="lp-account-cta">{busy ? t('Aguarde…') : label}</button>
  </form>;
  const refuse = (label: string) => <button type="button" disabled={busy} className="lp-account-link" onClick={() => void answer(false)}>{label}</button>;

  return <AccountFrame title={t('Autorização do responsável')}>
    <section className="lp-account-login" aria-label={t('Autorização do responsável')}>
      <h2 ref={heading} tabIndex={-1}>{view?.state === 'allowed' ? t('Conta autorizada') : view?.state === 'refused' ? t('Conta parada') : t('Autorização do responsável')}</h2>
      {error && <FormError key={error}>{error}</FormError>}
      {!token ? <p role={invalid ? 'alert' : undefined}>{invalid ? t('O link não é válido ou venceu. Peça um novo ao aluno.') : t('Abra de novo o link que o aluno mandou.')}</p>
        : !view ? error ? <button type="button" className="lp-account-link" onClick={() => { setError(''); setAttempt(count => count + 1); }}>{t('Tentar novamente')}</button> : <p role="status">{t('Carregando…')}</p>
          : <>
            <p>{tx('É sobre a conta {account} no Lernpilot, um app em teste para organizar notas, provas e lições.', { account: <strong className="lp-account-address">{view.account}</strong> })}</p>
            {view.state === 'allowed' && view.answeredAt ? <>
              <p role="status">{t('Você autorizou em {date}. Versão do texto: {version}.', { date: answerTime(view.answeredAt), version: ACCOUNT_TERMS })}</p>
              <p>{t('Guarde a mensagem com este link. Com ele você pode retirar a autorização quando quiser.')}</p>
              {refuse(t('Retirar a autorização'))}
            </> : view.state === 'refused' && view.answeredAt ? <>
              <p role="status">{t('Sem autorização desde {date}. O aluno não pode mais ver nem mudar o que salvou, e a leitura do portal da escola terminou.', { date: answerTime(view.answeredAt) })}</p>
              <p>{t('Sem uma nova autorização, a conta e tudo o que ela guarda são apagados em {date}. Para apagar antes, o aluno exclui a conta em “Minha conta”.', { date: deletionDay(view.answeredAt) })}</p>
              <p>{t('Guarde este link: só com ele dá para autorizar de novo.')}</p>
              {allow(t('Autorizar de novo'))}
            </> : <>
              <p>{view.state === 'outdated' ? t('O texto sobre os dados mudou. Leia e responda de novo.') : t('Sem a sua autorização, a conta não recebe dados reais da escola.')}</p>
              {allow(t('Autorizar'))}
              {refuse(t('Não autorizar e parar a conta'))}
            </>}
          </>}
    </section>
  </AccountFrame>;
}
