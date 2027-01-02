import { useEffect, useRef, useState, type FormEvent } from 'react';
import { field, primary } from '../grades/GradeCenterForms';
import { t } from '../../i18n';
import { dataTable } from './dataTable';
import { accountClient, ApiError, portalClient } from './client';

const danger = 'min-h-11 rounded-xl border border-current px-4 py-2 text-urgente disabled:opacity-50';
const summary = 'cursor-pointer py-2 font-semibold';

/** Change the password, take a copy of everything, take back the Lyceum grades, or delete the account. All ask for the password again. */
export function AccountData({ owner, onEnded, onError }: {
  owner: string; /** The account is signed out everywhere: deleted, or with a new password. */ onEnded: (message: string) => void; onError: (failure: unknown) => void;
}) {
  const here = useRef(false);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const [busy, setBusy] = useState(false);
  /** The download: everything for another program, or a table to read. */
  const [complete, setComplete] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean; of: string }>();

  async function send(event: FormEvent<HTMLFormElement>, of: string, work: (password: string, fields: FormData) => Promise<void>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    // Nothing typed is thrown away before it can be used.
    if (fields.has('repeat-password') && fields.get('new-password') !== fields.get('repeat-password')) {
      setMessage({ of, error: true, text: t('As duas senhas novas não são iguais.') }); return;
    }
    const password = String(fields.get('password') ?? '');
    form.reset();
    if (busy) return;
    setBusy(true); setMessage(undefined);
    try { await work(password, fields); } catch (failure) {
      setMessage({ of, error: true, text: failure instanceof ApiError ? failure.message : t('Não deu certo agora. Tente de novo daqui a pouco.') });
      if (failure instanceof ApiError && (failure.status === 401 || failure.code === 'SESSION_CHANGED')) onError(failure);
    } finally { setBusy(false); }
  }
  const download = (event: FormEvent<HTMLFormElement>) => void send(event, 'download', async password => {
    const data = await accountClient.exportData(password, owner);
    // Signed out meanwhile: the file would stay with whoever sits here now.
    if (!here.current) return;
    const content = complete ? new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }) : new Blob([dataTable(data)], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(content);
    link.download = complete ? 'lernpilot-meus-dados.json' : 'lernpilot-notas-e-licoes.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setMessage({ of: 'download', error: false, text: t('Arquivo baixado. Ele tem as suas notas: não deixe em um computador da escola.') });
  });
  const remove = (event: FormEvent<HTMLFormElement>) => void send(event, 'delete', async password => {
    await accountClient.deleteAccount(password, owner);
    onEnded(t('A conta e os dados dela foram apagados.'));
  });
  const forgetPortal = (event: FormEvent<HTMLFormElement>) => void send(event, 'portal', async password => {
    await portalClient.erase(password, owner);
    setMessage({ of: 'portal', error: false, text: t('As notas do Lyceum foram apagadas desta conta. As suas matérias e as notas que você digitou continuam.') });
  });
  const change = (event: FormEvent<HTMLFormElement>) => void send(event, 'password', async (password, fields) => {
    const next = String(fields.get('new-password') ?? '');
    const everywhere = await accountClient.changePassword(password, next, owner);
    onEnded(everywhere ? t('Senha trocada. Todos os aparelhos saíram da conta. Entre de novo.')
      : t('Senha trocada. Entre de novo. O servidor ainda não confirmou a saída nos outros aparelhos.'));
  });

  const answer = (of: string) => message?.of === of && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'lp-account-error' : undefined}>{message.text}</p>;

  return <section aria-label={t('Seus dados')} className="lp-protected-card space-y-2">
    <h2 className="font-semibold">{t('Seus dados')}</h2>
    <p className="text-sm text-texto-suave">{t('Esta conta guarda o seu e-mail e o que você salva nela: matérias, notas, provas e lições. Outros alunos não veem. Quem cuida deste computador pode ver.')}</p>
    <details name="account-data">
      <summary className={summary}>{t('Baixar meus dados')}</summary>
      <form className="space-y-3 pb-3" onSubmit={download}>
        <fieldset className="lp-account-consent" disabled={busy}>
          <legend>{t('O que vai no arquivo?')}</legend>
          <label><input type="radio" name="format" checked={!complete} onChange={() => setComplete(false)} /><span>{t('Notas, provas e lições em uma tabela, para Excel ou Google Planilhas')}</span></label>
          <label><input type="radio" name="format" checked={complete} onChange={() => setComplete(true)} /><span>{t('Tudo o que a conta guarda, também e-mail e autorizações, para outro programa (JSON)')}</span></label>
        </fieldset>
        <label className="block space-y-1"><span>{t('Senha da conta')}</span>
          <input className={field} name="password" type="password" autoComplete="current-password" required maxLength={128} disabled={busy} /></label>
        {answer('download')}
        <button className={primary} disabled={busy}>{t('Baixar')}</button>
      </form>
    </details>
    <details name="account-data">
      <summary className={summary}>{t('Trocar a senha')}</summary>
      <form className="space-y-3 pb-3" onSubmit={change}>
        <p className="text-sm text-texto-suave">{t('Todos os aparelhos saem da conta. Use se alguém souber a sua senha ou se você esqueceu de sair em outro computador.')}</p>
        <label className="block space-y-1"><span>{t('Senha atual')}</span>
          <input className={field} name="password" type="password" autoComplete="current-password" required maxLength={128} disabled={busy} /></label>
        <label className="block space-y-1"><span>{t('Senha nova (mínimo 12 caracteres)')}</span>
          <input className={field} name="new-password" type="password" autoComplete="new-password" required minLength={12} maxLength={128} disabled={busy} /></label>
        <label className="block space-y-1"><span>{t('Repita a senha nova')}</span>
          <input className={field} name="repeat-password" type="password" autoComplete="new-password" required maxLength={128} disabled={busy} /></label>
        {answer('password')}
        <button className={primary} disabled={busy}>{t('Trocar a senha')}</button>
      </form>
    </details>
    <details name="account-data">
      <summary className={summary}>{t('Apagar as notas do Lyceum')}</summary>
      <form className="space-y-3 pb-3" onSubmit={forgetPortal}>
        <p className="text-sm text-texto-suave">{t('Apaga tudo o que veio do Lyceum e os ajustes que você fez nessas notas, e desconecta. Não muda nada no Lyceum. As suas matérias e as notas que você digitou continuam. Fica só o registro de quem autorizou, com a data do fim.')}</p>
        <label className="flex items-center gap-2"><input type="checkbox" required disabled={busy} /><span>{t('Quero apagar as notas do Lyceum')}</span></label>
        <label className="block space-y-1"><span>{t('Senha da conta')}</span>
          <input className={field} name="password" type="password" autoComplete="current-password" required maxLength={128} disabled={busy} /></label>
        {answer('portal')}
        <button className={danger} disabled={busy}>{t('Apagar as notas do Lyceum')}</button>
      </form>
    </details>
    <details name="account-data">
      <summary className={summary}>{t('Excluir a conta')}</summary>
      <form className="space-y-3 pb-3" onSubmit={remove}>
        <p className="text-sm text-texto-suave">{t('A conta e tudo o que ela guarda são apagados. Não dá para desfazer.')}</p>
        <label className="flex items-center gap-2"><input type="checkbox" required disabled={busy} /><span>{t('Quero apagar tudo')}</span></label>
        <label className="block space-y-1"><span>{t('Senha da conta')}</span>
          <input className={field} name="password" type="password" autoComplete="current-password" required maxLength={128} disabled={busy} /></label>
        {answer('delete')}
        <button className={danger} disabled={busy}>{t('Excluir a conta')}</button>
      </form>
    </details>
  </section>;
}
