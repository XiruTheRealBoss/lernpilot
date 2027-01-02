import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, portalClient } from '../account/client';
import { PORTAL_TERMS, type PortalConnection, type PortalConsent, type PortalSignIn } from '../../shared/contracts/portal-import';
import { locale, t, tx } from '../../i18n';
import { card, field, primary, secondary } from './GradeCenterForms';

const failedText: Record<Extract<PortalConnection, { state: 'failed' }>['reason'], string> = {
  browser: t('Não foi possível iniciar o Microsoft Edge neste computador.'),
  portal: t('O Lyceum não respondeu. Tente de novo em alguns minutos.'),
  rejected: t('O Lyceum não aceitou o usuário ou a senha. Confira e tente de novo.'),
  blocked: t('O Lyceum bloqueou a entrada automática. Entre no site do Lyceum e tente de novo mais tarde.'),
  not_signed_in: t('O Lyceum não confirmou a entrada. Confira o usuário e a senha.'),
  expired: t('O Lyceum encerrou a sua sessão. Entre de novo para continuar atualizando.'),
  no_report: t('O Boletim não foi encontrado no Lyceum. Nada foi alterado.'),
  no_grades: t('O Boletim do Lyceum ainda não tem notas para importar.'),
  other_student: t('Este boletim é de outro aluno. Esta conta já guarda as notas de quem importou primeiro. Nada foi alterado.'),
  database: t('As notas foram lidas, mas não puderam ser guardadas neste computador.'),
  stopped: t('A leitura foi interrompida. Nada foi alterado.'),
};
const progressText = { signing_in: t('Entrando no Lyceum…'), reading: t('Lendo as suas notas…') };
const isRunning = (state: PortalConnection['state']): state is keyof typeof progressText => state in progressText;
const time = (iso: string) => new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

/** Signs in to the portal inside LernPilot. The password is sent once and not kept, neither here nor on the server. */
export function LyceumConnect({ owner, waiting = false, offerDates, onDone, onError }: {
  owner: string; /** Grades already read wait to be saved: reading again is no longer the main step. */ waiting?: boolean; offerDates: boolean; onDone: () => void; onError: (failure: unknown) => void;
}) {
  const [connection, setConnection] = useState<PortalConnection>({ state: 'unavailable' });
  const [problem, setProblem] = useState<string>();
  const [asking, setAsking] = useState(false);
  /** The page already shows this reading. */
  const seen = useRef<string | undefined>(undefined);
  const { state } = connection;
  const watching = isRunning(state) || state === 'connected';

  useEffect(() => {
    let active = true;
    portalClient.connection(owner).then(next => {
      if (!active) return;
      if (next.state === 'connected') seen.current = next.changedAt;
      setConnection(next);
    }).catch((failure: unknown) => { if (active) onError(failure); });
    return () => { active = false; };
  }, [owner, onError]);

  useEffect(() => {
    if (!watching) return;
    let active = true;
    const timer = window.setInterval(() => {
      portalClient.connection(owner).then(next => {
        if (!active) return;
        setConnection(next); setProblem(undefined);
        if (next.state === 'connected' && next.changedAt !== seen.current) { seen.current = next.changedAt; onDone(); }
      }).catch((failure: unknown) => { if (active) { setProblem(t('Não foi possível falar com o servidor local.')); onError(failure); } });
    }, state === 'connected' ? 20_000 : 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, [watching, state, owner, onDone, onError]);

  async function act(action: () => Promise<PortalConnection>) {
    if (asking) return;
    setAsking(true); setProblem(undefined);
    try {
      setConnection(await action());
    } catch (failure) {
      setProblem(failure instanceof ApiError && failure.code === 'GUARDIAN_REQUIRED' ? failure.message : failure instanceof ApiError && failure.code === 'PORTAL_PAUSED'
        ? t('Muitas tentativas de entrar. Espere 15 minutos para o Lyceum não bloquear a sua conta.') : t('Não foi possível falar com o servidor local.'));
      onError(failure);
    } finally { setAsking(false); }
  }
  /** Also forgets what was read and not saved, so the page has to look again. */
  const leave = () => void act(async () => { const next = await portalClient.disconnect(owner); onDone(); return next; });
  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const input: PortalSignIn = { username: String(data.get('lyceum-user') ?? '').trim(), password: String(data.get('lyceum-pass') ?? ''),
      consent: { allowedBy: data.get('allowed-by') as PortalConsent['allowedBy'], terms: PORTAL_TERMS, school: data.has('school-allowed') as true } };
    // Empties the fields at once. A new attempt needs the password again.
    form.reset();
    void act(() => portalClient.connect(owner, input));
  }

  if (state === 'unavailable') return null;
  const alerts = problem && <p role="alert">{problem}</p>;
  if (isRunning(state)) return <section aria-label="Lyceum" className={`${card} lp-appear`}>
    <h2 className="font-semibold">Lyceum</h2>
    <p role="status">{progressText[state]}</p>
    <button type="button" className={secondary} disabled={asking} onClick={leave}>{t('Cancelar')}</button>
  </section>;
  if (connection.state === 'connected') return <section aria-label="Lyceum" className={`${card} lp-appear`}>
    <h2 className="font-semibold">{t('Lyceum conectado')}</h2>
    <p role="status">{t('Notas lidas: {n}.', { n: connection.grades })}{connection.seconds !== null && ` ${t('Tempo: {n} segundos.', { n: connection.seconds.toLocaleString(locale()) })}`}{connection.undated > 0 && ` ${t('Sem data no portal: {n}.', { n: connection.undated })}`} {t('Última leitura às {time}.', { time: time(connection.checkedAt) })}</p>
    <p>{tx('Boletim do aluno com código terminado em {code}. Se não for o seu, desconecte e não salve.', { code: <strong>{connection.student}</strong> })}</p>
    {alerts}
    <p className="text-sm text-texto-suave">{t('Atualiza sozinho a cada 15 minutos. Ao sair do Lernpilot, a conexão termina.')}</p>
    <div className="flex flex-wrap gap-3">
      <button type="button" className={waiting ? secondary : primary} disabled={asking} onClick={() => void act(() => portalClient.refresh(owner, false))}>{t('Atualizar agora')}</button>
      {offerDates && <button type="button" className={secondary} disabled={asking} onClick={() => void act(() => portalClient.refresh(owner, true))}>{t('Buscar datas das provas')}</button>}
      <button type="button" className={secondary} disabled={asking} onClick={leave}>{t('Desconectar')}</button>
    </div>
  </section>;
  return <section aria-label="Lyceum" className={`${card} lp-appear`}>
    <h2 className="font-semibold">{t('Conectar ao Lyceum')}</h2>
    {connection.state === 'failed' && <p role="alert">{failedText[connection.reason]}</p>}
    {alerts}
    <form className="space-y-3" autoComplete="off" onSubmit={signIn}>
      <label className="block space-y-1"><span>{t('E-mail ou matrícula do Lyceum')}</span>
        <input className={field} name="lyceum-user" type="text" required maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>
      <label className="block space-y-1"><span>{t('Senha do Lyceum')}</span>
        <input className={field} name="lyceum-pass" type="password" required maxLength={200} autoComplete="off" /></label>
      <p className="text-sm text-texto-suave">{t('A senha é usada uma vez para entrar no Lyceum e não é salva. Depois de sair do Lernpilot, você entra de novo.')}</p>
      <div className="space-y-2 text-sm text-texto-suave">
        <p>{t('O Lernpilot abre o Lyceum neste computador e lê só o seu boletim: matérias, notas e datas das provas. Isso fica guardado no banco deste computador, na sua conta. Faltas, avisos, professores e o seu nome não são guardados.')}</p>
        <details><summary className="min-h-11 cursor-pointer content-center font-semibold">{t('O que mais fica guardado, e por quanto tempo')}</summary><p>{t('Guardamos também quem autorizou e quando, e um código embaralhado do aluno, para não misturar boletins. O que você não salvar some ao desconectar. Se você não desconectar, some depois de 7 dias, na próxima vez que alguém usar a importação. Em “Minha conta”, você pode baixar tudo, apagar as notas do Lyceum ou excluir a conta.')}</p></details>
      </div>
      <fieldset className="space-y-2"><legend className="pb-1">{t('Quem autoriza esta leitura?')}</legend>
        <label className="flex min-h-11 items-center gap-3"><input className="h-5 w-5 shrink-0" type="radio" name="allowed-by" value="guardian" required /><span>{t('Meu responsável já autorizou. Tenho menos de 18 anos.')}</span></label>
        <label className="flex min-h-11 items-center gap-3"><input className="h-5 w-5 shrink-0" type="radio" name="allowed-by" value="adult" required /><span>{t('Eu mesmo. Tenho 18 anos ou mais.')}</span></label></fieldset>
      <label className="flex min-h-11 items-center gap-3"><input className="h-5 w-5 shrink-0" type="checkbox" name="school-allowed" required /><span>{t('A escola autorizou este teste.')}</span></label>
      <button type="submit" className={waiting ? secondary : primary} disabled={asking}>{t('Conectar')}</button>
    </form>
  </section>;
}
