import { useEffect, useState } from 'react';
import { t } from '../../i18n';
import { accountClient, failureText } from '../account/client';
import { canRemind, remindsHere, startReminders, stopReminders } from './reminders';

/** Not shown where the server or the browser cannot remind anybody. */
export function ReminderCard({ owner, onError }: { owner: string; onError: (failure: unknown) => void }) {
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!canRemind()) return;
    let active = true;
    Promise.all([accountClient.reminderKey(owner), remindsHere(owner)]).then(([key, reminding]) => { if (active) { setOn(reminding); setPublicKey(key); } })
      .catch(() => undefined); // then there is no switch this time
    return () => { active = false; };
  }, [owner]);
  if (!publicKey) return null;
  const key = publicKey;

  async function change() {
    setBusy(true); setMessage('');
    try {
      if (on) { await stopReminders(owner); setOn(false); setMessage(t('Este aparelho não lembra mais.')); return; }
      const result = await startReminders(owner, key);
      setOn(result === 'on');
      setMessage(result === 'on' ? t('Pronto. Este aparelho lembra você na véspera.')
        : result === 'denied' ? t('O navegador não permite avisos. Mude isso nas configurações do navegador e tente de novo.')
          : t('Recarregue a página e tente de novo.'));
    } catch (failure) { setOn(await remindsHere(owner).catch(() => false)); setMessage(failureText(failure)); onError(failure); }
    finally { setBusy(false); }
  }

  return <section aria-labelledby="account-reminders" className="lp-protected-card space-y-3">
    <h2 id="account-reminders" className="font-semibold">{t('Lembretes')}</h2>
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" className="h-5 w-5 shrink-0" checked={on} disabled={busy} aria-describedby="account-reminders-note" onChange={() => void change()} />
      <span>{t('Lembrar neste aparelho, na véspera às 18h')}</span>
    </label>
    <p id="account-reminders-note" className="text-sm text-texto-suave">{t('O aviso diz só que há algo marcado para amanhã: nunca notas, títulos nem matérias. Ele passa pelo serviço do fabricante do navegador, por exemplo Google ou Apple, que recebe só um sinal vazio. Ao sair da conta, os avisos param.')}</p>
    <p role="status" className="text-sm empty:!mt-0">{message}</p>
  </section>;
}
