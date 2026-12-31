import { useState, type FormEvent } from 'react';
import { accountClient, ApiError } from './client';

const button = 'rounded-lg bg-primaria text-white px-4 py-2 disabled:opacity-50';
const field = 'w-full rounded-lg border border-borda bg-white text-texto px-3 py-2';
const summary = 'cursor-pointer py-2 font-semibold';

/** Take a copy of everything, or delete the account. Both ask for the password again. */
export function AccountData({ owner, onDeleted, onError }: { owner: string; onDeleted: () => void; onError: (failure: unknown) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();

  async function send(event: FormEvent<HTMLFormElement>, work: (password: string) => Promise<void>) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = String(new FormData(form).get('password') ?? '');
    form.reset();
    if (busy) return;
    setBusy(true); setMessage(undefined);
    try { await work(password); } catch (failure) {
      setMessage({ error: true, text: failure instanceof ApiError ? failure.message : 'Não foi possível concluir a solicitação.' });
      if (failure instanceof ApiError && (failure.status === 401 || failure.code === 'SESSION_CHANGED')) onError(failure);
    } finally { setBusy(false); }
  }
  const download = (event: FormEvent<HTMLFormElement>) => void send(event, async password => {
    const data = await accountClient.exportData(password, owner);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    link.download = 'lernpilot-meus-dados.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setMessage({ error: false, text: 'Arquivo baixado. Ele tem as suas notas: não deixe em um computador da escola.' });
  });
  const remove = (event: FormEvent<HTMLFormElement>) => void send(event, async password => {
    await accountClient.deleteAccount(password, owner);
    onDeleted();
  });

  return <section aria-label="Seus dados" className="lp-protected-card space-y-2">
    <h2 className="font-semibold">Seus dados</h2>
    {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'lp-account-error' : undefined}>{message.text}</p>}
    <details>
      <summary className={summary}>Baixar meus dados</summary>
      <form className="space-y-3 pb-3" onSubmit={download}>
        <p className="text-sm text-texto-suave">Um arquivo com tudo o que esta conta guarda: notas, provas, tarefas e matérias.</p>
        <label className="block space-y-1"><span>Senha da conta</span>
          <input className={field} name="password" type="password" autoComplete="current-password" required maxLength={128} disabled={busy} /></label>
        <button className={button} disabled={busy}>Baixar</button>
      </form>
    </details>
    <details>
      <summary className={summary}>Excluir a conta</summary>
      <form className="space-y-3 pb-3" onSubmit={remove}>
        <p className="text-sm text-texto-suave">A conta e tudo o que ela guarda são apagados. Não dá para desfazer.</p>
        <label className="flex items-center gap-2"><input type="checkbox" required disabled={busy} /><span>Quero apagar tudo</span></label>
        <label className="block space-y-1"><span>Senha da conta</span>
          <input className={field} name="password" type="password" autoComplete="current-password" required maxLength={128} disabled={busy} /></label>
        <button className="rounded-lg border border-current px-4 py-2 text-urgente disabled:opacity-50" disabled={busy}>Excluir a conta</button>
      </form>
    </details>
  </section>;
}
