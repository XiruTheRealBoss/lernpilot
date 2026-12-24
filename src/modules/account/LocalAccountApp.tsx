import { useCallback, useEffect, useRef, useState, type ComponentType, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { AccountAuthView, type AccountAuthViewProps } from './AccountAuthView';
import { DesignShell, type DesignSection } from '../../design/DesignShell';
import { accountClient, ApiError, type AccountTask, type AccountUser } from './client';
import { GradeCenter } from '../grades/GradeCenter';
import { ProgressPage } from '../analytics/ProgressPage';
import { ExamsPage } from '../exams/ExamsPage';
import { PortalImportPage } from '../grades/PortalImportPage';
import { openSessionSignal, type SessionSignal, type SessionSignalKind } from './sessionSignal';

const accountNavigation: readonly DesignSection[] = [
  { id: 'tasks', label: 'Tarefas', pages: [{ id: 'tasks', label: 'Tarefas', href: '/account' }] },
  { id: 'notas', label: 'Notas', pages: [
    { id: 'notas', label: 'Boletim', href: '/account/grades' },
    { id: 'progresso', label: 'Meu progresso', href: '/account/progress' },
    { id: 'importar', label: 'Importar', href: '/account/import' },
  ] },
  { id: 'provas', label: 'Provas', pages: [{ id: 'provas', label: 'Provas', href: '/account/exams' }] },
];
const leaveAccountArea = { label: 'Página inicial', href: '/' };
const gradesPage = () => window.location.pathname.replace(/\/$/, '') === '/account/grades';
const progressPage = () => window.location.pathname.replace(/\/$/, '') === '/account/progress';
const examsPage = () => window.location.pathname.replace(/\/$/, '') === '/account/exams';
const importPage = () => window.location.pathname.replace(/\/$/, '') === '/account/import';
const activePage = () => importPage() ? 'importar' : gradesPage() ? 'notas' : progressPage() ? 'progresso' : examsPage() ? 'provas' : 'tasks';
const accountChanged = 'A conta mudou em outra aba. Entre novamente para continuar.';
const signedOutElsewhere = 'A sessão foi encerrada em outra aba. Entre novamente para continuar.';
const sessionInvalid = (failure: unknown) => failure instanceof ApiError && (failure.status === 401 || failure.code === 'SESSION_CHANGED');

export default function LocalAccountApp({
  authView: AuthView = AccountAuthView,
}: { authView?: ComponentType<AccountAuthViewProps> } = {}) {
  const [user, setUser] = useState<AccountUser | null>(null);
  const [tasks, setTasks] = useState<AccountTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'login' | 'register'>(() => window.location.pathname.replace(/\/$/, '') === '/register' ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [title, setTitle] = useState('');
  const generation = useRef(0);
  const identity = useRef<AccountUser | null>(null);
  // Protected content stays hidden while locked; it is unlocked only after the server confirms the same identity.
  const [locked, setLocked] = useState(false);
  const lockedRef = useRef(false);
  const signal = useRef<SessionSignal | null>(null);
  const mounted = useRef(true);
  // Identity that was shown before a pending signal check; survives repeated signals so a burst cannot adopt another account.
  const signalPrevious = useRef<AccountUser | null>(null);
  const clearAccount = useCallback(() => {
    generation.current += 1; identity.current = null; lockedRef.current = false;
    setUser(null); setTasks([]); setPassword(''); setTitle(''); setEmail(''); setLocked(false); setLoading(false);
  }, []);
  // broadcast=false for checks triggered by another tab's signal, so invalidations are never echoed between tabs.
  const handleError = useCallback((failure: unknown, broadcast = true) => {
    if (sessionInvalid(failure)) {
      const signedIn = identity.current !== null;
      clearAccount();
      if (broadcast && signedIn) signal.current?.publish('changed');
    }
    setError(failure instanceof ApiError ? failure.message : 'Não foi possível concluir a solicitação.');
  }, [clearAccount]);
  const lock = useCallback(() => {
    if (!identity.current || lockedRef.current) return;
    lockedRef.current = true;
    // Commit synchronously so a page frozen or stored in the back/forward cache keeps no private content in its DOM.
    if (mounted.current) flushSync(() => setLocked(true));
  }, []);
  const confirmSession = useCallback(() => {
    const previous = identity.current;
    if (!previous || document.visibilityState === 'hidden') return;
    const expectedGeneration = generation.current;
    void accountClient.me().then((current) => {
      if (expectedGeneration !== generation.current || identity.current !== previous) return;
      if (current.id !== previous.id) {
        clearAccount(); setError(accountChanged); signal.current?.publish('changed'); return;
      }
      if (lockedRef.current) { lockedRef.current = false; setLocked(false); setError(''); }
    }).catch((failure: unknown) => { if (expectedGeneration === generation.current) handleError(failure); });
  }, [clearAccount, handleError]);
  const receiveSignal = useCallback((kind: SessionSignalKind) => {
    const previous = identity.current ?? signalPrevious.current;
    clearAccount();
    signalPrevious.current = kind === 'signed-out' ? null : previous;
    if (kind === 'signed-out') { if (previous) setError(signedOutElsewhere); return; }
    // The message is not proof of anything: show protected data only after the server confirms an identity.
    const expectedGeneration = generation.current;
    setLoading(true);
    void (async () => {
      try {
        const current = await accountClient.me();
        if (expectedGeneration !== generation.current) return;
        if (previous && current.id !== previous.id) { setError(accountChanged); return; }
        const owned = gradesPage() ? [] : await accountClient.tasks(current.id);
        if (expectedGeneration !== generation.current) return;
        identity.current = current; setTasks(owned); setUser(current); setError('');
      } catch (failure) {
        if (expectedGeneration !== generation.current) return;
        if (!previous && failure instanceof ApiError && failure.status === 401) return;
        handleError(failure, false);
      } finally { if (expectedGeneration === generation.current) { setLoading(false); signalPrevious.current = null; } }
    })();
  }, [clearAccount, handleError]);
  useEffect(() => {
    mounted.current = true;
    const channel = openSessionSignal(receiveSignal);
    signal.current = channel;
    return () => { mounted.current = false; channel.close(); if (signal.current === channel) signal.current = null; };
  }, [receiveSignal]);
  useEffect(() => {
    let active = true;
    const expectedGeneration = generation.current;
    const initialize = async () => {
      try {
        const current = await accountClient.me();
        const owned = gradesPage() ? [] : await accountClient.tasks(current.id);
        if (active && expectedGeneration === generation.current) { identity.current = current; setUser(current); setTasks(owned); }
      } catch (failure) {
        if (active && expectedGeneration === generation.current && !(failure instanceof ApiError && failure.status === 401)) handleError(failure);
      } finally { if (active && expectedGeneration === generation.current) setLoading(false); }
    };
    void initialize();
    return () => { active = false; };
  }, [handleError]);
  useEffect(() => {
    const visibility = () => { if (document.visibilityState === 'hidden') lock(); else confirmSession(); };
    const pageshow = (event: PageTransitionEvent) => { if (event.persisted) confirmSession(); };
    const timer = window.setInterval(confirmSession, 60_000);
    window.addEventListener('focus', confirmSession);
    window.addEventListener('pagehide', lock);
    window.addEventListener('pageshow', pageshow);
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('freeze', lock);
    document.addEventListener('resume', confirmSession);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', confirmSession);
      window.removeEventListener('pagehide', lock);
      window.removeEventListener('pageshow', pageshow);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('freeze', lock);
      document.removeEventListener('resume', confirmSession);
    };
  }, [lock, confirmSession]);
  async function action(work: (active: () => boolean, expectedUserId?: string) => Promise<void>, verifyIdentity = true) {
    const expectedGeneration = generation.current;
    const active = () => expectedGeneration === generation.current;
    setBusy(true); setError('');
    try {
      const expected = identity.current;
      if (verifyIdentity && expected) {
        const current = await accountClient.me();
        if (!active()) return;
        if (current.id !== expected.id) {
          clearAccount(); setError(accountChanged); signal.current?.publish('changed'); return;
        }
      }
      if (active()) await work(active, expected?.id);
    } catch (failure) { if (active()) handleError(failure); } finally { setBusy(false); }
  }
  function authenticate(event: FormEvent) {
    event.preventDefault();
    void action(async (active) => {
      const current = await accountClient.authenticate(mode, email, password);
      signal.current?.publish('changed');
      if (!active()) return;
      signalPrevious.current = null;
      identity.current = current; setPassword(''); setUser(current);
      const owned = gradesPage() ? [] : await accountClient.tasks(current.id);
      if (active()) setTasks(owned);
    });
  }
  function createTask(event: FormEvent) {
    event.preventDefault();
    void action(async (active, expectedUserId) => {
      if (!expectedUserId) return;
      const created = await accountClient.create(title, expectedUserId);
      if (active()) { setTasks((existing) => [created, ...existing]); setTitle(''); }
    });
  }
  const field = 'w-full rounded-lg border border-borda bg-white text-texto px-3 py-2';
  const button = 'rounded-lg bg-primaria text-white px-4 py-2 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';
  function logout() {
    const expectedUserId = identity.current?.id;
    clearAccount(); signalPrevious.current = null;
    signal.current?.publish('signed-out');
    if (expectedUserId) void action(async () => { await accountClient.logout(expectedUserId); }, false);
  }
  if (user && !loading && locked) return (
    <DesignShell active={activePage()} sections={accountNavigation} exit={leaveAccountArea} mode="account">
      <section aria-label="Verificação de sessão" className="lp-protected-card space-y-4">
        <p role="status">Confirmando a sessão antes de mostrar dados protegidos…</p>
        {error && <p role="alert" className="lp-account-error">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button className={button} onClick={confirmSession}>Tentar novamente</button>
          <button className={button} onClick={logout}>Sair</button>
        </div>
      </section>
    </DesignShell>
  );
  if (user && !loading) {
    if (gradesPage()) return (
      <DesignShell active="notas" sections={accountNavigation} exit={leaveAccountArea} mode="account">
        <GradeCenter key={user.id} user={user} onError={handleError} onLogout={logout} />
      </DesignShell>
    );
    if (examsPage()) return (
      <DesignShell active="provas" sections={accountNavigation} exit={leaveAccountArea} mode="account">
        <ExamsPage key={user.id} user={user} onError={handleError} onLogout={logout} />
      </DesignShell>
    );
    if (importPage()) return (
      <DesignShell active="importar" sections={accountNavigation} exit={leaveAccountArea} mode="account">
        <PortalImportPage key={user.id} user={user} onError={handleError} onLogout={logout} />
      </DesignShell>
    );
    if (progressPage()) return (
      <DesignShell active="progresso" sections={accountNavigation} exit={leaveAccountArea} mode="account">
        <ProgressPage key={user.id} user={user} tasks={tasks} onError={handleError} onLogout={logout} />
      </DesignShell>
    );
    return (
      <DesignShell active="tasks" sections={accountNavigation} exit={leaveAccountArea} mode="account">
        <div className="lp-protected-account space-y-4">
          <h1>Minhas tarefas de teste</h1>
          {error && <p role="alert" className="lp-account-error">{error}</p>}
          <section aria-label="Área protegida" className="lp-protected-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="min-w-0 break-all">Conta fictícia: <strong>{user.email}</strong></p>
              <button disabled={busy} className={button} onClick={logout}>Sair</button>
            </div>
            <form onSubmit={createTask} className="space-y-2">
              <label htmlFor="task-title">Título fictício</label>
              <input id="task-title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} className={field} disabled={busy} />
              <button disabled={busy || !title.trim()} className={button}>Criar tarefa</button>
            </form>
            {tasks.length === 0 && <p>Nenhuma tarefa. Crie uma tarefa fictícia para verificar o fluxo.</p>}
            <ul className="space-y-2">
              {tasks.map((task) => <li key={task.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-borda p-3">
                <label className="flex min-w-0 flex-1 items-center gap-2">
                  <input type="checkbox" checked={task.completedAt !== null} disabled={busy} onChange={() => void action(async (active, expectedUserId) => {
                    if (!expectedUserId) return;
                    const updated = await accountClient.complete(task.id, task.completedAt ? null : new Date().toISOString(), expectedUserId);
                    if (active()) setTasks((existing) => existing.map((item) => item.id === updated.id ? updated : item));
                  })} />
                  <span className={`break-words ${task.completedAt ? 'line-through' : ''}`}>{task.title}</span>
                </label>
                <button disabled={busy} className="text-urgente underline" aria-label={`Excluir ${task.title}`} onClick={() => void action(async (active, expectedUserId) => {
                  if (!expectedUserId) return;
                  await accountClient.remove(task.id, expectedUserId); if (active()) setTasks((existing) => existing.filter((item) => item.id !== task.id));
                })}>Excluir</button>
              </li>)}
            </ul>
          </section>
          <p className="text-sm">Somente dados fictícios.</p>
          <a href="/?demo">Abrir demonstração offline separada</a>
        </div>
      </DesignShell>
    );
  }
  return (
    <AuthView
      mode={mode} email={email} password={password} loading={loading} busy={busy} error={error}
      onEmailChange={setEmail} onPasswordChange={setPassword} onSubmit={authenticate}
      onToggleMode={() => { setMode(mode === 'login' ? 'register' : 'login'); setPassword(''); setError(''); }}
    />
  );
}
