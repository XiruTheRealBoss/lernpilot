import { useEffect, useRef, useState } from 'react';
import { quiet, secondary } from '../grades/GradeCenterForms';
import { t } from '../../i18n';
import { formatShortDate, formatTime } from '../../utils/dateUtils';
import type { AccountSession } from '../../shared/contracts/sessions';
import { accountClient } from './client';

const BROWSERS: Record<AccountSession['browser'], string | undefined> = {
  chrome: 'Chrome', edge: 'Edge', firefox: 'Firefox', safari: 'Safari', opera: 'Opera', samsung: 'Samsung Internet', other: undefined,
};
const SYSTEMS: Record<AccountSession['system'], string | undefined> = {
  chromeos: 'Chromebook', windows: 'Windows', macos: 'Mac', android: 'Android', ios: 'iPhone/iPad', linux: 'Linux', other: undefined,
};

function deviceName({ browser, system }: AccountSession): string {
  const [program, device] = [BROWSERS[browser], SYSTEMS[system]];
  return program && device ? t('{device}, com {browser}', { device, browser: program }) : device ?? program ?? t('Aparelho desconhecido');
}
const moment = (value: string) => { const date = new Date(value); return `${formatShortDate(date)}, ${formatTime(date)}`; };

/** Where the account is open. On shared school computers it is easy to forget to sign out. */
export function AccountSessions({ owner, onError }: { owner: string; onError: (failure: unknown) => void }) {
  const [sessions, setSessions] = useState<AccountSession[]>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState<string>();
  const here = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  useEffect(() => {
    let active = true;
    accountClient.sessions(owner).then(list => { if (active) { setSessions(list); setFailed(false); } })
      .catch((failure: unknown) => { if (active) { setFailed(true); onError(failure); } });
    return () => { active = false; };
  }, [owner, onError, attempt]);

  async function end(id?: string) {
    if (busy) return;
    setBusy(true); setMessage(undefined);
    try {
      const { confirmed } = await accountClient.endSessions(owner, id);
      if (!here.current) return;
      setSessions(list => list?.filter(item => item.current || (id !== undefined && item.id !== id)));
      setMessage(!confirmed ? t('O Lernpilot fechou a conta lá, mas o serviço de login ainda não confirmou.')
        : id ? t('Aparelho desconectado.') : t('Os outros aparelhos foram desconectados.'));
      heading.current?.focus(); // the button that was pressed is gone
    } catch (failure) {
      if (!here.current) return;
      setMessage(t('Não deu certo agora. Tente de novo daqui a pouco.'));
      onError(failure);
    } finally { if (here.current) setBusy(false); }
  }

  const others = sessions?.filter(item => !item.current).length ?? 0;
  return <section aria-labelledby="account-sessions" className="lp-protected-card space-y-3">
    <h2 id="account-sessions" ref={heading} tabIndex={-1} className="font-semibold">{t('Onde a conta está aberta')}</h2>
    <p className="text-sm text-texto-suave">{t('Usou um computador da escola e esqueceu de sair? Desconecte aqui. Se não reconhecer um aparelho, troque também a senha.')}</p>
    {!sessions && !failed && <p role="status">{t('Carregando…')}</p>}
    {failed && <div className="flex flex-wrap items-center gap-3"><p>{t('Não foi possível carregar os aparelhos.')}</p>
      <button type="button" className={quiet} onClick={() => { setFailed(false); setAttempt(count => count + 1); }}>{t('Tentar novamente')}</button></div>}
    {sessions && !failed && <ul className="divide-y divide-borda">
      {sessions.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
        <div className="min-w-0">
          <p className="font-semibold">{deviceName(item)}</p>
          <p className="text-sm text-texto-suave">{item.current ? t('Este aparelho. Entrou em {start}.', { start: moment(item.signedInAt) })
            : t('Entrou em {start}. Último uso em {last}.', { start: moment(item.signedInAt), last: moment(item.lastActiveAt) })}</p>
        </div>
        {!item.current && <button type="button" className={secondary} disabled={busy} onClick={() => void end(item.id)}
          aria-label={t('Desconectar {device}, que entrou em {start}', { device: deviceName(item), start: moment(item.signedInAt) })}>{t('Desconectar aparelho')}</button>}
      </li>)}
    </ul>}
    <p role="status" className="text-sm empty:!mt-0">{message}</p>
    {others > 0 && !failed ? <button type="button" className={secondary} disabled={busy} onClick={() => void end()}>{t('Desconectar todos os outros')}</button>
      : sessions && !failed && <p className="text-sm text-texto-suave">{t('A conta só está aberta aqui.')}</p>}
  </section>;
}
