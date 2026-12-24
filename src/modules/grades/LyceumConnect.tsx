import { useEffect, useState } from 'react';
import { portalClient } from '../account/client';
import type { PortalConnection } from '../../shared/contracts/portal-import';
import { card, primary, secondary } from './GradeCenterForms';

const failedText: Record<Extract<PortalConnection, { state: 'failed' }>['reason'], string> = {
  browser: 'Não foi possível abrir o Microsoft Edge.',
  portal: 'O Lyceum não respondeu. Tente de novo em alguns minutos.',
  not_signed_in: 'A janela foi fechada ou o tempo acabou antes de você entrar no Lyceum.',
  no_report: 'O Boletim não foi encontrado no Lyceum. Nada foi alterado.',
  no_grades: 'O Boletim do Lyceum ainda não tem notas para importar.',
  database: 'As notas foram lidas, mas não puderam ser guardadas neste computador.',
  stopped: 'A leitura foi interrompida. Nada foi alterado.',
};
const progressText = {
  waiting: 'Entre no Lyceum na janela que abriu. O LernPilot não vê a sua senha.',
  reading: 'Lendo as suas notas… Não feche a janela do Lyceum.',
  help: 'Não achei o Boletim sozinho. Abra o Boletim na janela do Lyceum e eu continuo.',
};
const isRunning = (state: PortalConnection['state']) => state in progressText;

/** Opens the real portal in its own window. The student signs in there every time; nothing is remembered. */
export function LyceumConnect({ owner, offerDates, onDone, onError }: {
  owner: string; offerDates: boolean; onDone: () => void; onError: (failure: unknown) => void;
}) {
  const [connection, setConnection] = useState<PortalConnection>({ state: 'unavailable' });
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const running = isRunning(connection.state);

  useEffect(() => {
    let active = true;
    portalClient.connection(owner).then(next => {
      // An old result from before this page was opened is not news.
      if (active) setConnection(isRunning(next.state) || next.state === 'unavailable' ? next : { state: 'idle' });
    }).catch((failure: unknown) => { if (active) onError(failure); });
    return () => { active = false; };
  }, [owner, onError]);

  useEffect(() => {
    if (!running) return;
    let active = true;
    let timer: number | undefined;
    const check = () => {
      portalClient.connection(owner).then(next => {
        if (!active) return;
        setConnection(next);
        if (next.state === 'done') onDone();
        else if (isRunning(next.state)) timer = window.setTimeout(check, 1000);
      }).catch((failure: unknown) => { if (active) { setConnection({ state: 'idle' }); setFailed(true); onError(failure); } });
    };
    timer = window.setTimeout(check, 1000);
    return () => { active = false; window.clearTimeout(timer); };
  }, [running, owner, onDone, onError]);

  async function act(action: () => Promise<PortalConnection>) {
    if (asking) return;
    setAsking(true); setFailed(false);
    try {
      setConnection(await action());
    } catch (failure) { setFailed(true); onError(failure); } finally { setAsking(false); }
  }

  if (connection.state === 'unavailable') return null;
  return <section aria-label="Lyceum" className={card}>
    <h2 className="font-semibold">Lyceum</h2>
    {isRunning(connection.state) ? <>
      <p role="status">{progressText[connection.state as keyof typeof progressText]}</p>
      <button type="button" className={secondary} disabled={asking} onClick={() => void act(() => portalClient.disconnect(owner))}>Cancelar</button>
    </> : <>
      {connection.state === 'done' && <p role="status">{connection.grades} nota(s) lida(s){connection.seconds === null ? '' : ` em ${connection.seconds.toLocaleString('pt-BR')} segundos`}{connection.undated > 0 && `, ${connection.undated} sem data no portal`}. Confira abaixo antes de salvar.</p>}
      {connection.state === 'failed' && <p role="alert">{failedText[connection.reason]}</p>}
      {failed && <p role="alert">Não foi possível falar com o servidor local.</p>}
      <p className="text-sm text-texto-suave">Abre a página real do Lyceum. Você entra lá, e o LernPilot lê só o Boletim. Sua senha não é vista nem salva.</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={primary} disabled={asking} onClick={() => void act(() => portalClient.connect(owner, false))}>Conectar ao Lyceum</button>
        {offerDates && <button type="button" className={secondary} disabled={asking} onClick={() => void act(() => portalClient.connect(owner, true))}>Buscar datas das provas</button>}
      </div>
    </>}
  </section>;
}
