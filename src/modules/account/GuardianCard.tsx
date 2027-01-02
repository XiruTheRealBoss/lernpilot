import { useEffect, useRef, useState } from 'react';
import type { GuardianLink, OwnGuardian } from '../../shared/contracts/guardian';
import { locale, t } from '../../i18n';
import { field, quiet, secondary } from '../grades/GradeCenterForms';
import { accountClient, failureText } from './client';
import { answerTime, deletionDay } from './answerTime';

const onlyHere = ['127.0.0.1', 'localhost'];

/** What the guardian answered, and the link for them. Not shown to somebody who is 18 or older, unless a guardian did answer. */
export function GuardianCard({ owner, onError }: { owner: string; onError: (failure: unknown) => void }) {
  const [guardian, setGuardian] = useState<OwnGuardian>();
  const [link, setLink] = useState<GuardianLink>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState('');
  const address = useRef<HTMLInputElement>(null);
  const here = useRef(false);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  useEffect(() => {
    let active = true;
    accountClient.guardian(owner).then(next => { if (active) { setGuardian(next); setFailed(false); } })
      .catch((failure: unknown) => { if (active) { setFailed(true); onError(failure); } });
    return () => { active = false; };
  }, [owner, onError, attempt]);

  async function create() {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      const next = await accountClient.createGuardianLink(owner);
      if (here.current) setLink(next);
    } catch (failure) { if (here.current) { setMessage(failureText(failure)); onError(failure); } }
    finally { if (here.current) setBusy(false); }
  }
  useEffect(() => { if (link) address.current?.focus(); }, [link]);
  async function copy() {
    address.current?.select();
    try { await navigator.clipboard.writeText(address.current!.value); setMessage(t('Link copiado.')); }
    catch { setMessage(t('Copie o link marcado.')); }
  }

  if (guardian && !guardian.needed && guardian.state === 'none') return null;
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale(), { dateStyle: 'long' });
  const answered = guardian?.answeredAt ? answerTime(guardian.answeredAt) : '';
  return <section aria-labelledby="account-guardian" className="lp-protected-card space-y-3">
    <h2 id="account-guardian" className="font-semibold">{t('Autorização do responsável')}</h2>
    {failed ? <div className="flex flex-wrap items-center gap-3"><p>{t('Não foi possível carregar a autorização.')}</p>
      <button type="button" className={quiet} onClick={() => { setFailed(false); setAttempt(count => count + 1); }}>{t('Tentar novamente')}</button></div>
      : !guardian ? <p role="status">{t('Carregando…')}</p> : <>
        <p>{guardian.state === 'allowed' ? t('O seu responsável autorizou em {date}.', { date: answered })
          : guardian.state === 'refused' ? t('O seu responsável não autoriza esta conta desde {date}. Se nada mudar, ela e tudo o que guarda são apagados em {end}.', { date: answered, end: guardian.answeredAt ? deletionDay(guardian.answeredAt) : '' })
            : guardian.state === 'outdated' ? t('O texto mudou. O seu responsável precisa autorizar de novo.')
              : t('O seu responsável ainda não confirmou. Até lá, use só dados inventados: o Lyceum fica fechado.')}</p>
        {link ? <div className="space-y-2">
          <label className="block space-y-1"><span>{t('Mande este link para o seu responsável')}</span>
            <input ref={address} readOnly className={field} value={`${window.location.origin}/guardian#token=${link.token}`} onFocus={event => event.target.select()} /></label>
          <p className="text-sm text-texto-suave">{t('Vale até {date} e só aparece agora. Quem abrir responde pelo aluno: não mande para mais ninguém.', { date: day(link.until) })}
            {onlyHere.includes(window.location.hostname) && ` ${t('Nesta versão de teste, ele só abre neste computador.')}`}</p>
          <button type="button" className={secondary} onClick={() => void copy()}>{t('Copiar o link')}</button>
        </div> : guardian.state === 'refused' ? <p>{t('Só quem retirou a autorização pode dar de novo, com o mesmo link.')}</p> : <>
          {guardian.linkUntil && <p className="text-sm text-texto-suave">{t('Já existe um link, que vale até {date}. Um link novo substitui esse.', { date: day(guardian.linkUntil) })}</p>}
          <button type="button" className={secondary} disabled={busy} onClick={() => void create()}>{busy ? t('Aguarde…') : guardian.state === 'none' ? t('Criar link para o responsável') : t('Criar outro link')}</button>
        </>}
      </>}
    <p role="status" className="text-sm empty:!mt-0">{message}</p>
  </section>;
}
