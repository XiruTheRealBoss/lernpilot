import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, portalClient } from '../account/client';
import type { PortalConnection } from '../../shared/contracts/portal-import';
import { card, field, primary, secondary } from './GradeCenterForms';

const failedText: Record<Extract<PortalConnection, { state: 'failed' }>['reason'], string> = {
  browser: 'Não foi possível iniciar o Microsoft Edge neste computador.',
  portal: 'O Lyceum não respondeu. Tente de novo em alguns minutos.',
  rejected: 'O Lyceum não aceitou o usuário ou a senha. Confira e tente de novo.',
  blocked: 'O Lyceum bloqueou a entrada automática. Entre no site do Lyceum e tente de novo mais tarde.',
  not_signed_in: 'O Lyceum não confirmou a entrada. Confira o usuário e a senha.',
  expired: 'O Lyceum encerrou a sua sessão. Entre de novo para continuar atualizando.',
  no_report: 'O Boletim não foi encontrado no Lyceum. Nada foi alterado.',
  no_grades: 'O Boletim do Lyceum ainda não tem notas para importar.',
  other_student: 'Este boletim é de outro aluno. Esta conta já guarda as notas de quem importou primeiro. Nada foi alterado.',
  database: 'As notas foram lidas, mas não puderam ser guardadas neste computador.',
  stopped: 'A leitura foi interrompida. Nada foi alterado.',
};
const progressText = { signing_in: 'Entrando no Lyceum…', reading: 'Lendo as suas notas…' };
const isRunning = (state: PortalConnection['state']): state is keyof typeof progressText => state in progressText;
const time = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Signs in to the portal inside LernPilot. The password is sent once and not kept, neither here nor on the server. */
export function LyceumConnect({ owner, offerDates, onDone, onError }: {
  owner: string; offerDates: boolean; onDone: () => void; onError: (failure: unknown) => void;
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
        setConnection(next);
        if (next.state === 'connected' && next.changedAt !== seen.current) { seen.current = next.changedAt; onDone(); }
      }).catch((failure: unknown) => { if (active) { setConnection({ state: 'idle' }); setProblem('Não foi possível falar com o servidor local.'); onError(failure); } });
    }, state === 'connected' ? 20_000 : 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, [watching, state, owner, onDone, onError]);

  async function act(action: () => Promise<PortalConnection>) {
    if (asking) return;
    setAsking(true); setProblem(undefined);
    try {
      setConnection(await action());
    } catch (failure) {
      setProblem(failure instanceof ApiError && failure.code === 'PORTAL_PAUSED'
        ? 'Muitas tentativas de entrar. Espere 15 minutos para o Lyceum não bloquear a sua conta.' : 'Não foi possível falar com o servidor local.');
      onError(failure);
    } finally { setAsking(false); }
  }
  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const input = { username: String(data.get('lyceum-user') ?? '').trim(), password: String(data.get('lyceum-pass') ?? '') };
    // Empties the fields at once. A new attempt needs the password again.
    form.reset();
    void act(() => portalClient.connect(owner, input));
  }

  if (state === 'unavailable') return null;
  const alerts = problem && <p role="alert">{problem}</p>;
  if (isRunning(state)) return <section aria-label="Lyceum" className={`${card} lp-appear`}>
    <h2 className="font-semibold">Lyceum</h2>
    <p role="status">{progressText[state]}</p>
    <button type="button" className={secondary} disabled={asking} onClick={() => void act(() => portalClient.disconnect(owner))}>Cancelar</button>
  </section>;
  if (connection.state === 'connected') return <section aria-label="Lyceum" className={`${card} lp-appear`}>
    <h2 className="font-semibold">Lyceum conectado</h2>
    <p role="status">{connection.grades} nota(s) lida(s){connection.seconds === null ? '' : ` em ${connection.seconds.toLocaleString('pt-BR')} segundos`}{connection.undated > 0 && `, ${connection.undated} sem data no portal`}. Última leitura às {time(connection.checkedAt)}.</p>
    <p>Boletim do aluno com código terminado em <strong>{connection.student}</strong>. Se não for o seu, desconecte e não salve.</p>
    {alerts}
    <p className="text-sm text-texto-suave">Atualiza sozinho a cada 15 minutos. Ao sair do LernPilot, a conexão termina.</p>
    <div className="flex flex-wrap gap-3">
      <button type="button" className={primary} disabled={asking} onClick={() => void act(() => portalClient.refresh(owner, false))}>Atualizar agora</button>
      {offerDates && <button type="button" className={secondary} disabled={asking} onClick={() => void act(() => portalClient.refresh(owner, true))}>Buscar datas das provas</button>}
      <button type="button" className={secondary} disabled={asking} onClick={() => void act(() => portalClient.disconnect(owner))}>Desconectar</button>
    </div>
  </section>;
  return <section aria-label="Lyceum" className={`${card} lp-appear`}>
    <h2 className="font-semibold">Conectar ao Lyceum</h2>
    {connection.state === 'failed' && <p role="alert">{failedText[connection.reason]}</p>}
    {alerts}
    <form className="space-y-3" autoComplete="off" onSubmit={signIn}>
      <label className="block space-y-1"><span>E-mail ou matrícula do Lyceum</span>
        <input className={field} name="lyceum-user" type="text" required maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>
      <label className="block space-y-1"><span>Senha do Lyceum</span>
        <input className={field} name="lyceum-pass" type="password" required maxLength={200} autoComplete="off" /></label>
      <div className="space-y-2 text-sm text-texto-suave">
        <p>O LernPilot abre o Lyceum neste computador e lê só o seu boletim: matérias, notas e datas das provas. Isso fica guardado no banco deste computador, na sua conta. Faltas, avisos, professores e o seu nome não são guardados.</p>
        <p>Você pode baixar ou apagar tudo na página Tarefas, em "Seus dados".</p>
      </div>
      <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" required /><span>A escola autorizou este teste e, se tenho menos de 18 anos, um responsável também.</span></label>
      <p className="text-sm text-texto-suave">A senha é usada uma vez para entrar no Lyceum e não é salva. Depois de sair do LernPilot, você entra de novo.</p>
      <button type="submit" className={primary} disabled={asking}>Conectar</button>
    </form>
  </section>;
}
