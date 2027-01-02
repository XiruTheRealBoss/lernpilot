import { useState } from 'react';
import { t } from '../../i18n';
import { failureText } from '../account/client';
import { forgetCopy, keepsCopy, KEPT_DAYS, readCopy, refreshCopy, startCopy } from './offlineCopy';

/** Off until the student turns it on, because whoever uses this browser can read the copy. */
export function OfflineCard({ owner, onError }: { owner: string; onError: (failure: unknown) => void }) {
  const [on, setOn] = useState(() => keepsCopy(owner));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function change() {
    setMessage('');
    if (on) {
      if (readCopy()?.changes.length && !window.confirm(t('Ainda há mudanças que não foram enviadas. Apagar mesmo assim?'))) return;
      forgetCopy(); setOn(false); setMessage(t('A cópia deste aparelho foi apagada.'));
      return;
    }
    if (!startCopy(owner)) { setMessage(t('Este navegador não deixa guardar a cópia.')); return; }
    setOn(true); setBusy(true);
    try {
      await refreshCopy(owner);
      setMessage(readCopy()?.tasks ? t('Pronto. As lições e provas ficam neste aparelho.') : t('Este navegador não deixa guardar a cópia.'));
    } catch (failure) { forgetCopy(); setOn(false); setMessage(failureText(failure)); onError(failure); }
    finally { setBusy(false); }
  }

  return <section aria-labelledby="account-offline" className="lp-protected-card space-y-3">
    <h2 id="account-offline" className="font-semibold">{t('Ler sem internet')}</h2>
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" className="h-5 w-5 shrink-0" checked={on} disabled={busy} aria-describedby="account-offline-note" onChange={() => void change()} />
      <span>{t('Guardar lições e provas neste aparelho')}</span>
    </label>
    <p id="account-offline-note" className="text-sm text-texto-suave">{t('Ligue só no seu próprio aparelho: sem internet, quem abrir este navegador lê a cópia sem senha. Notas não ficam nela. Ela some quando você sai da conta ou depois de {n} dias sem conexão.', { n: KEPT_DAYS })}</p>
    <p role="status" className="text-sm empty:!mt-0">{message}</p>
  </section>;
}
