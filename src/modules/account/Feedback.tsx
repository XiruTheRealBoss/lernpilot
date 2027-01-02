import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { field, primary, secondary } from '../grades/GradeCenterForms';
import { t } from '../../i18n';
import { feedbackPages, type FeedbackInput } from '../../shared/contracts/feedback';
import { accountClient, failureText } from './client';
import { shrinkImage } from './shrinkImage';

/**
 * A button for every page of the account. The message goes to the team without a name; what was typed stays until it is sent.
 * `hidden`: nothing of it is in the page, but it comes back as it was. Choosing a picture hides the page on many phones.
 */
export function Feedback({ owner, page, hidden = false, onError }: { owner: string; page: string; hidden?: boolean; onError: (failure: unknown) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement | null>(null);
  const writing = useRef<HTMLTextAreaElement>(null);
  /** The field whose picture is being chosen. It may be out of the page by the time the answer comes. */
  const picking = useRef<HTMLInputElement | null>(null);
  const here = useRef(false);
  const id = useId();
  const [kind, setKind] = useState<FeedbackInput['kind']>('problem');
  const [text, setText] = useState('');
  const [image, setImage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [opened, setOpened] = useState(false);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  useEffect(() => { if (!hidden && opened && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [hidden, opened]);

  const choose = useCallback(async (chosen: File | undefined) => {
    setMessage(''); setImage(undefined);
    if (!chosen) return;
    setBusy(true);
    try { const small = await shrinkImage(chosen); if (here.current) setImage(small); }
    catch { if (here.current) { setMessage(t('Não deu para usar esta imagem. Escolha outra.')); if (file.current) file.current.value = ''; } }
    finally { if (here.current) setBusy(false); }
  }, []);
  // React only hears of a change inside the page, so the field itself is asked.
  const pictureField = useCallback((input: HTMLInputElement | null) => {
    file.current = input;
    input?.addEventListener('click', () => { picking.current = input; });
    input?.addEventListener('change', () => void choose(input.files?.[0]));
  }, [choose]);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      await accountClient.feedback({ kind, page: feedbackPages.find(known => known === page) ?? 'tasks', text: text.trim(), ...(image ? { image } : {}) }, owner);
      if (!here.current) return;
      setText(''); setImage(undefined); setKind('problem'); setSent(true);
    } catch (failure) {
      if (here.current) { setMessage(failureText(failure)); onError(failure); }
    } finally { if (here.current) setBusy(false); }
  }
  function open() {
    flushSync(() => { setSent(false); setMessage(''); });
    dialog.current?.showModal(); setOpened(true);
    writing.current?.focus(); // React's autoFocus works only when an element appears, and this one waited in the closed dialog
  }
  const close = () => dialog.current?.close();

  if (hidden) return null;
  return <>
    <button type="button" className="min-h-11 underline underline-offset-4" onClick={open}>{t('Falar com a equipe')}</button>
    <dialog ref={dialog} onClose={() => setOpened(false)} aria-labelledby={`${id}-title`} className="m-auto max-h-[90dvh] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-card border border-borda bg-card p-5 text-base text-texto backdrop:bg-black/50">
      {sent ? <div className="space-y-4">
        <h2 id={`${id}-title`} className="text-lg font-semibold">{t('Mensagem enviada')}</h2>
        <p role="status">{t('Obrigado! A equipe vai ler.')}</p>
        <button type="button" autoFocus className={primary} onClick={close}>{t('Fechar')}</button>
      </div> : <form className="space-y-4" onSubmit={event => void send(event)}>
        <h2 id={`${id}-title`} className="text-lg font-semibold">{t('Falar com a equipe')}</h2>
        <fieldset disabled={busy} className="flex flex-wrap gap-x-5">
          <legend className="sr-only">{t('Sobre o que é')}</legend>
          {([['problem', t('Algo não funciona')], ['idea', t('Tenho uma ideia')]] as const).map(([value, label]) =>
            <label key={value} className="flex min-h-11 items-center gap-2"><input type="radio" name={`${id}-kind`} checked={kind === value} onChange={() => setKind(value)} />{label}</label>)}
        </fieldset>
        <label className="block">{t('Conte em poucas palavras')}
          <textarea ref={writing} required minLength={5} maxLength={1000} rows={3} value={text} disabled={busy} onChange={event => setText(event.target.value)} aria-describedby={`${id}-hint`} className={`${field}`} /></label>
        <p id={`${id}-hint`} className="text-sm text-texto-suave">{t('Não escreva nomes, notas nem senhas. A mensagem vai sem o seu nome e sem o seu e-mail, por isso a equipe não consegue responder.')}</p>
        <label className="block">{t('Imagem da tela (opcional)')}
          <input ref={pictureField} type="file" accept="image/*" disabled={busy} aria-describedby={`${id}-image`} className="mt-1 block min-h-11 w-full text-sm" /></label>
        <p id={`${id}-image`} className="text-sm text-texto-suave">{t('Confira antes: a imagem não pode mostrar nomes nem notas.')}</p>
        {image && <div className="flex flex-wrap items-end gap-3">
          <img src={`data:image/jpeg;base64,${image}`} alt={t('Imagem escolhida')} className="max-h-24 max-w-full rounded-lg border border-borda" />
          <button type="button" disabled={busy} className={secondary} onClick={() => { setImage(undefined); if (file.current) { file.current.value = ''; file.current.focus(); } }}>{t('Tirar a imagem')}</button>
        </div>}
        {message && <p role="alert" className="lp-account-error">{message}</p>}
        <div className="flex flex-wrap gap-3">
          <button className={primary} disabled={busy || text.trim().length < 5}>{busy ? t('Aguarde…') : t('Enviar')}</button>
          <button type="button" className={secondary} onClick={close}>{t('Cancelar')}</button>
        </div>
      </form>}
    </dialog>
  </>;
}
