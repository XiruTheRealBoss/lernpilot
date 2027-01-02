import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentType, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { AccountAuthView, AccountTerms, type AccountAuthViewProps } from './AccountAuthView';
import { AccountData } from './AccountData';
import { ConfirmationPending } from './EmailConfirmationApp';
import { AccountSessions } from './AccountSessions';
import type { WelcomePlace } from './Welcome';
import { forgetWelcome } from './welcomeMark';
import { Feedback } from './Feedback';
import { OfflineCard } from '../offline/OfflineCard';
import { ReminderCard } from '../offline/ReminderCard';
import { remindOnly, stopReminders } from '../offline/reminders';
import { OfflinePage } from '../offline/OfflinePage';
import { closeCopy, forgetCopy, keepTasks, readCopy, refreshCopy, sendChanges, unreachable } from '../offline/offlineCopy';
import { GuardianCard } from './GuardianCard';
import { DesignShell, type DesignSection } from '../../design/DesignShell';
import { lightweight } from '../../design/scenes';
import { CheckCircle, DesignPageHead } from '../../design/DesignUi';
import { field, primary, quiet, secondary } from '../grades/GradeCenterForms';
import { accountClient, ApiError, type AccountTask, type AccountUser } from './client';
import type { GradePlace } from '../grades/GradeCenter';
import { startGrade } from '../grades/gradePlace';
import type { ExamPlace } from '../exams/ExamsPage';
import { localToday, shortDate } from '../exams/examDates';
import type { ImportPlace } from '../grades/PortalImportPage';
import { ACCOUNT_TERMS, type AccountConsent } from '../../shared/contracts/core';
import { t, tx } from '../../i18n';
import { openSessionSignal, type SessionSignal, type SessionSignalKind } from './sessionSignal';

/** Loaded when opened, or quietly once the first page stands: the sign-in form needs none of them. */
const load = {
  grades: () => import('../grades/GradeCenter'), progress: () => import('../analytics/ProgressPage'),
  exams: () => import('../exams/ExamsPage'), portal: () => import('../grades/PortalImportPage'),
};
const GradeCenter = lazy(() => load.grades().then((module) => ({ default: module.GradeCenter })));
const ProgressPage = lazy(() => load.progress().then((module) => ({ default: module.ProgressPage })));
const ExamsPage = lazy(() => load.exams().then((module) => ({ default: module.ExamsPage })));
const PortalImportPage = lazy(() => load.portal().then((module) => ({ default: module.PortalImportPage })));
/** The lessons work without it, so nothing is said when it does not load. */
const Welcome = lazy(() => import('./Welcome').then((module) => ({ default: module.Welcome }), () => ({ default: () => null })));
const waiting = <p role="status" className="lp-session-check lp-loading">{t('Carregando…')}</p>;

const accountNavigation: readonly DesignSection[] = [
  { id: 'tasks', label: t('Lições'), pages: [{ id: 'tasks', label: t('Lições'), href: '/account' }] },
  { id: 'provas', label: t('Provas'), pages: [{ id: 'provas', label: t('Provas'), href: '/account/exams' }] },
  { id: 'notas', label: t('Notas'), pages: [
    { id: 'notas', label: t('Boletim'), href: '/account/grades' },
    { id: 'progresso', label: t('Meu progresso'), href: '/account/progress' },
    { id: 'importar', label: t('Importar'), href: '/account/import' },
  ] },
];
const accountPage = { id: 'account', label: t('Minha conta'), href: '/account/data' };
const leaveAccountArea = { label: t('Página inicial'), href: '/' };
const accountPages: Record<string, string> = Object.fromEntries(
  [...accountNavigation.flatMap((section) => section.pages), accountPage].map((page) => [page.href, page.id]));
const pageAt = (pathname: string) => accountPages[pathname.replace(/\/$/, '')];
const currentPage = () => pageAt(window.location.pathname) ?? 'tasks';
const showsTasks = (page: string) => page === 'tasks' || page === 'progresso';
/** The account page a plain click on a link opens; new tabs, downloads and anchors stay with the browser. */
function linkedPage(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return undefined;
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (!link?.href || link.target || link.hasAttribute('download')) return undefined;
  const url = new URL(link.href);
  return url.origin === window.location.origin && !url.hash && pageAt(url.pathname) ? url.pathname : undefined;
}
const accountChanged = t('A conta mudou em outra aba. Entre novamente para continuar.');
const signedOutElsewhere = t('A sessão foi encerrada em outra aba. Entre novamente para continuar.');
const leavingElsewhere = t('Saindo em outra aba… Espere terminar antes de deixar este computador.');
const notSignedOut = t('Você ainda não saiu: o servidor não respondeu. Não deixe este computador assim. Tente sair de novo.');
/** A sign-out the server has not confirmed. Outlives a reload or a closed window, without saying whose it is. */
const LEAVING = 'lernpilot:saindo';
const consentOf = (form: HTMLFormElement): AccountConsent => ({ allowedBy: new FormData(form).get('allowed-by') as AccountConsent['allowedBy'], terms: ACCOUNT_TERMS });
const leavingMark = () => { try { return localStorage.getItem(LEAVING) !== null; } catch { return false; } };
const markLeaving = (pending: boolean) => { try { if (pending) localStorage.setItem(LEAVING, '1'); else localStorage.removeItem(LEAVING); } catch { /* only this window knows, then */ } };
/** Somebody signed in with this browser and the server has not said since that nobody is here. It does not say who. */
const OPEN = 'lernpilot:conta-aberta';
const mayBeOpen = () => { try { return localStorage.getItem(OPEN) !== null; } catch { return true; } };
const markOpen = (open: boolean) => { try { if (open) localStorage.setItem(OPEN, '1'); else localStorage.removeItem(OPEN); } catch { /* then it may be open */ } };
/** The server ends an unused session after this time. A page without an answer for so long shows nothing private any more. */
const UNCONFIRMED = 30 * 60_000;
const sessionInvalid = (failure: unknown) => failure instanceof ApiError && failure.code !== 'LOGIN_FAILED' && (failure.status === 401 || failure.code === 'SESSION_CHANGED');

interface Places { grades: GradePlace; exams: ExamPlace; portal: ImportPlace; welcome: WelcomePlace; lesson?: { title: string; due: string } }
/** Open lessons by deadline, then the ones without a day, then the finished ones. */
const byDue = (a: AccountTask, b: AccountTask) => Number(a.completedAt !== null) - Number(b.completedAt !== null)
  || (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9');

export default function LocalAccountApp({
  authView: AuthView = AccountAuthView,
}: { authView?: ComponentType<AccountAuthViewProps> } = {}) {
  const [user, setUser] = useState<AccountUser | null>(null);
  const [tasks, setTasks] = useState<AccountTask[] | null>(null);
  const [page, setPage] = useState(currentPage);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  /** Waiting for the link in the e-mail. */
  const [registered, setRegistered] = useState<{ email: string; consent: AccountConsent }>();
  const [mode, setMode] = useState<'login' | 'register'>(() => window.location.pathname.replace(/\/$/, '') === '/register' ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  /** The lesson being changed. */
  const [editing, setEditing] = useState('');
  /** Account whose sign-out the server has not confirmed yet. */
  const [leaving, setLeaving] = useState<string>();
  /** Account whose copy on this device is shown, because the server does not answer. */
  const [offline, setOffline] = useState<string>();
  const offlineRef = useRef<string | undefined>(undefined);
  /** What became of the changes made without internet. */
  const [notice, setNotice] = useState('');
  const generation = useRef(0);
  // Counts task changes so that a slower reading never replaces a newer state.
  const taskVersion = useRef(0);
  // Set when the session check has just delivered the tasks for the page on screen.
  const tasksFresh = useRef(false);
  const identity = useRef<AccountUser | null>(null);
  const confirmedAt = useRef(0);
  // Protected content stays hidden while locked; it is unlocked only after the server confirms the same identity.
  const [locked, setLocked] = useState(false);
  const lockedRef = useRef(false);
  const signal = useRef<SessionSignal | null>(null);
  const mounted = useRef(true);
  // Identity that was shown before a pending signal check; survives repeated signals so a burst cannot adopt another account.
  const signalPrevious = useRef<AccountUser | null>(null);
  /** Where the student was and what was being written: hiding the tab takes the page away. */
  const places = useRef<Places>({ grades: {}, exams: {}, portal: {}, welcome: {} });
  const clearAccount = useCallback(() => {
    scrolled.current = 0;
    places.current = { grades: {}, exams: {}, portal: {}, welcome: {} };
    generation.current += 1; tasksFresh.current = false; identity.current = null; lockedRef.current = false;
    setUser(null); setTasks(null); setNote(''); setPassword(''); setTitle(''); setDue(''); setEditing(''); setEmail(''); setLocked(false);
    // Another tab may just have activated the account, so the sign-in form is the next step.
    setRegistered(undefined); setMode('login'); setLoading(false);
  }, []);
  const showOffline = useCallback((owner?: string) => { offlineRef.current = owner; setOffline(owner); }, []);
  /** Shows the copy of this device, if there is one and nobody else was here. */
  const openOffline = useCallback((failure: unknown, previous?: string) => {
    const copy = unreachable(failure) && !leavingMark() ? readCopy() : null;
    if (!copy?.tasks || previous && copy.owner !== previous) return false;
    const written = places.current;
    clearAccount(); signalPrevious.current = null; setError(''); setNotice(''); showOffline(copy.owner);
    if (previous) places.current = written;
    return true;
  }, [clearAccount, showOffline]);
  /** First of all when the server says who is here: send what was changed without internet. */
  const arrive = useCallback(async (current: AccountUser) => {
    void remindOnly(current.id).catch(() => undefined);
    if (current.mustAccept || current.paused) { closeCopy(); return; }
    const { sent, refused } = await sendChanges(current.id);
    setNotice([sent === 1 ? t('1 mudança feita sem internet foi enviada.') : sent > 1 ? t('{n} mudanças feitas sem internet foram enviadas.', { n: sent }) : '',
      refused.length ? t('O servidor não aceitou: {titles}.', { titles: refused.join(', ') }) : ''].filter(Boolean).join(' '));
  }, []);
  // broadcast=false for checks triggered by another tab's signal, so invalidations are never echoed between tabs.
  const handleError = useCallback((failure: unknown, broadcast = true) => {
    if (failure instanceof ApiError && failure.status === 401 && failure.code !== 'LOGIN_FAILED') { markOpen(false); closeCopy(); }
    if (sessionInvalid(failure)) {
      const signedIn = identity.current !== null;
      clearAccount();
      if (broadcast && signedIn) signal.current?.publish('changed');
    }
    setError(failure instanceof ApiError ? failure.message : t('Não deu certo agora. Tente de novo daqui a pouco.'));
  }, [clearAccount]);
  const lock = useCallback(() => {
    if (!identity.current || lockedRef.current) return;
    lockedRef.current = true;
    // Commit synchronously so a page frozen or stored in the back/forward cache keeps no private content in its DOM.
    scrolled.current = window.scrollY;
    if (mounted.current) flushSync(() => setLocked(true));
  }, []);
  /** Back at the same place once the page has loaded again to that height. */
  const scrolled = useRef(0);
  useEffect(() => {
    if (locked || !scrolled.current) return;
    const until = Date.now() + 3000;
    let frame = 0;
    const back = () => {
      if (!scrolled.current || window.scrollY > 0 || Date.now() > until) { scrolled.current = 0; return; }
      if (document.documentElement.scrollHeight < scrolled.current + window.innerHeight) { frame = requestAnimationFrame(back); return; }
      window.scrollTo(0, scrolled.current); scrolled.current = 0;
    };
    back();
    return () => cancelAnimationFrame(frame);
  }, [locked]);
  /** The message on screen says that the server did not answer: it goes when it does. */
  const unanswered = useRef(false);
  const confirmSession = useCallback((moved?: unknown) => {
    const previous = identity.current;
    if (!previous || document.visibilityState === 'hidden') return;
    const expectedGeneration = generation.current;
    void accountClient.me().then((current) => {
      if (expectedGeneration !== generation.current || identity.current !== previous) return;
      if (current.id !== previous.id) {
        clearAccount(); setError(accountChanged); signal.current?.publish('changed'); return;
      }
      confirmedAt.current = Date.now();
      if (lockedRef.current) { lockedRef.current = false; setLocked(false); setError(''); }
      else if (unanswered.current) setError('');
      unanswered.current = false;
    }).catch((failure: unknown) => {
      if (expectedGeneration !== generation.current 
        // A form in front of the student stays: it can be saved when the server is back.
        || (lockedRef.current || moved === true) && openOffline(failure, previous.id)) return;
      handleError(failure);
      unanswered.current = true;
      if (Date.now() - confirmedAt.current > UNCONFIRMED) lock();
    });
  }, [clearAccount, handleError, lock, openOffline]);
  // A page that is gone may still get an answer: it says nothing about who is here now.
  const pageError = useCallback((failure: unknown) => { if (identity.current === user) handleError(failure); }, [user, handleError]);
  useEffect(() => {
    if (!user) return;
    confirmedAt.current = Date.now(); markOpen(true);
    if (!user.mustAccept && !user.paused) void refreshCopy(user.id).catch(() => undefined); // the older copy stays
  }, [user]);
  useEffect(() => { if (user && tasks) keepTasks(user.id, tasks); }, [user, tasks]);
  const signedIn = Boolean(user);
  useEffect(() => {
    if (!signedIn || lightweight()) return;
    const timer = window.setTimeout(() => Object.values(load).forEach((page) => { page().catch(() => undefined); }), 1500);
    return () => window.clearTimeout(timer);
  }, [signedIn]);
  const receiveSignal = useCallback((kind: SessionSignalKind) => {
    const previous = identity.current ?? signalPrevious.current;
    const written = { owner: offlineRef.current, places: places.current };
    clearAccount();
    signalPrevious.current = kind === 'signed-out' ? null : previous;
    showOffline();
    if (kind === 'signed-out') {
      forgetCopy();
      setError(old => previous || old === leavingElsewhere ? leavingMark() ? leavingElsewhere : signedOutElsewhere : old);
      return;
    }
    if (leavingMark()) { setError(leavingElsewhere); return; }
    // The message is not proof of anything: show protected data only after the server confirms an identity.
    const expectedGeneration = generation.current;
    setLoading(true); setLeaving(undefined);
    void (async () => {
      try {
        const current = await accountClient.me();
        if (expectedGeneration !== generation.current) return;
        if (previous && current.id !== previous.id) { forgetCopy(); setError(accountChanged); return; }
        await arrive(current);
        const owned = showsTasks(currentPage()) && !current.mustAccept && !current.paused ? await accountClient.tasks(current.id) : null;
        if (expectedGeneration !== generation.current) return;
        if (leavingMark()) { setError(leavingElsewhere); return; }
        if (written.owner === current.id) places.current = written.places;
        identity.current = current; tasksFresh.current = owned !== null; setTasks(owned); setUser(current); setError('');
      } catch (failure) {
        if (expectedGeneration !== generation.current) return;
        if (!previous && failure instanceof ApiError && failure.status === 401) { markOpen(false); closeCopy(); return; }
        if (openOffline(failure, previous?.id)) return;
        handleError(failure, false);
        if (!sessionInvalid(failure) && mayBeOpen()) setLeaving('');
      } finally { if (expectedGeneration === generation.current) { setLoading(false); signalPrevious.current = null; } }
    })();
  }, [clearAccount, handleError, arrive, openOffline, showOffline]);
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
        const pending = leavingMark();
        if (pending) setLeaving('');
        const current = await accountClient.me();
        // Whoever asked to leave before the page was closed leaves now, before anything is shown.
        if (pending) { if (active) logoutRef.current(current.id); return; }
        await arrive(current);
        const owned = showsTasks(currentPage()) && !current.mustAccept && !current.paused ? await accountClient.tasks(current.id) : null;
        if (leavingMark()) { if (active) setError(leavingElsewhere); return; }
        if (active && expectedGeneration === generation.current) { identity.current = current; tasksFresh.current = owned !== null; setUser(current); setTasks(owned); }
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 401) { markLeaving(false); markOpen(false); closeCopy(); if (active) setLeaving(undefined); return; }
        // No answer is not "nobody is signed in": the sign-in form would hide an account that is still open.
        if (active && expectedGeneration === generation.current && !openOffline(failure)) { handleError(failure); if (!sessionInvalid(failure) && mayBeOpen()) setLeaving(''); }
      } finally { if (active && expectedGeneration === generation.current) setLoading(false); }
    };
    void initialize();
    return () => { active = false; };
  }, [handleError, arrive, openOffline]);
  /** The server may be back. The copy stays on screen until it has answered. */
  const reconnect = useCallback(() => {
    setBusy(true);
    void accountClient.me().then(() => true, (failure: unknown) => !unreachable(failure)).then(answered => {
      setBusy(false);
      if (answered && offlineRef.current && mounted.current) receiveSignal('changed');
    });
  }, [receiveSignal]);
  useEffect(() => {
    if (!offline) return;
    const again = () => { if (document.visibilityState === 'visible') reconnect(); };
    const timer = window.setInterval(again, 30_000);
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => { window.clearInterval(timer); window.removeEventListener('online', again); document.removeEventListener('visibilitychange', again); };
  }, [offline, reconnect]);
  useEffect(() => {
    // "Back" can bring the page as it was left, and the next person may be another one: no typed password stays in it.
    const leave = () => { flushSync(() => setPassword('')); lock(); };
    const visibility = () => { if (document.visibilityState === 'hidden') lock(); else confirmSession(); };
    const pageshow = (event: PageTransitionEvent) => { if (event.persisted) confirmSession(); };
    const timer = window.setInterval(confirmSession, 60_000);
    window.addEventListener('focus', confirmSession);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', pageshow);
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('freeze', lock);
    document.addEventListener('resume', confirmSession);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', confirmSession);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', pageshow);
      document.removeEventListener('visibilitychange', visibility);
      document.removeEventListener('freeze', lock);
      document.removeEventListener('resume', confirmSession);
    };
  }, [lock, confirmSession]);
  // Pages change without loading the document again, so the signed-in area never gives way to the sign-in view.
  useEffect(() => {
    let shown = currentPage();
    const show = () => {
      const next = currentPage();
      if (next === shown) return;
      shown = next;
      setPage(next); setError(''); setNote(''); setNotice('');
    };
    const click = (event: MouseEvent) => {
      const target = identity.current && !lockedRef.current || offlineRef.current ? linkedPage(event) : undefined;
      if (!target) return;
      event.preventDefault();
      if (pageAt(target) !== currentPage()) {
        window.history.pushState(null, '', target);
        document.documentElement.scrollTop = 0;
        show();
      }
      // As with a full load, every change of page asks the server who is signed in.
      confirmSession(true);
    };
    const back = () => { show(); confirmSession(true); };
    document.addEventListener('click', click);
    window.addEventListener('popstate', back);
    return () => { document.removeEventListener('click', click); window.removeEventListener('popstate', back); };
  }, [confirmSession]);
  // Tasks already on screen stay visible while the current ones are read.
  useEffect(() => {
    if (!user || user.mustAccept || user.paused || !showsTasks(page)) return;
    if (tasksFresh.current) { tasksFresh.current = false; return; }
    const expectedGeneration = generation.current;
    const version = ++taskVersion.current;
    accountClient.tasks(user.id).then((owned) => {
      if (expectedGeneration === generation.current && version === taskVersion.current) setTasks(owned);
    }).catch((failure: unknown) => { if (expectedGeneration === generation.current && version === taskVersion.current) handleError(failure); });
  }, [user, page, handleError]);
  async function action(work: (active: () => boolean, expectedUserId?: string) => Promise<void>, verifyIdentity = true) {
    const expectedGeneration = generation.current;
    const active = () => expectedGeneration === generation.current;
    setBusy(true); setError(''); setNote('');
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
  function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const consent = mode === 'register' ? consentOf(event.currentTarget) : undefined;
    void action(async (active) => {
      if (consent) {
        await accountClient.register(email, consent);
        if (active()) setRegistered({ email: email.trim(), consent });
        return;
      }
      const current = await accountClient.signIn(email, password);
      markLeaving(false);
      await arrive(current);
      signal.current?.publish('changed');
      // Something in another tab came in between. The account is open all the same, so show whose it is.
      if (!active()) { receiveSignal('changed'); return; }
      signalPrevious.current = null;
      identity.current = current; setPassword(''); setUser(current);
    });
  }
  function acceptTerms(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const consent = consentOf(event.currentTarget);
    void action(async (active, expectedUserId) => {
      if (!expectedUserId) return;
      const current = await accountClient.acceptTerms(consent, expectedUserId);
      signal.current?.publish('changed');
      if (active()) { identity.current = current; setUser(current); }
    });
  }
  function edit(id: string) { places.current.lesson = undefined; setEditing(id); }
  const endOf = (day: string) => day ? new Date(`${day}T23:59:00`).toISOString() : null;
  function editTask(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void action(async (active, expectedUserId) => {
      if (!expectedUserId) return;
      const updated = await accountClient.edit(id, String(fields.get('title')).trim(), endOf(String(fields.get('due'))), expectedUserId);
      if (active()) { taskVersion.current += 1; setTasks((existing) => existing && existing.map((item) => item.id === id ? updated : item)); edit(''); setNote(t('Lição atualizada.')); }
    });
  }
  function createTask(event: FormEvent) {
    event.preventDefault();
    void action(async (active, expectedUserId) => {
      if (!expectedUserId) return;
      const created = await accountClient.create(title, endOf(due), expectedUserId);
      if (active()) { taskVersion.current += 1; setTasks((existing) => [created, ...existing ?? []]); setTitle(''); setDue(''); setNote(t('Lição criada.')); }
    });
  }
  function logout(known?: string) {
    const expectedUserId = known ?? identity.current?.id ?? offlineRef.current ?? leaving;
    forgetCopy(); showOffline(); setNotice('');
    const quiet = stopReminders(expectedUserId).catch(() => undefined);
    clearAccount(); signalPrevious.current = null;
    if (expectedUserId === undefined) return;
    markLeaving(true);
    signal.current?.publish('signed-out');
    const left = () => {
      // Whoever signed in meanwhile has cleared the mark: "signed out" would take their screen and leave their session open.
      const nobodyElse = leavingMark();
      markLeaving(false); setLeaving(undefined);
      if (nobodyElse) { markOpen(false); signal.current?.publish('signed-out'); }
    };
    void action(async () => {
      try {
        await quiet; // it needs the session that ends now
        // After a reload only the server knows whose session is left.
        await accountClient.logout(expectedUserId || (await accountClient.me()).id);
      } catch (failure) {
        const code = failure instanceof ApiError ? failure.code : '';
        // The server has already ended this session; only the login service did not answer.
        if (code === 'LOGOUT_REVOCATION_UNCONFIRMED') { left(); setError(t('Você saiu neste aparelho, mas o servidor ainda não confirmou o fim da sessão.')); return; }
        // Refused as expired or changed: ask who is signed in, which also renews the protection code.
        const current = sessionInvalid(failure) || code === 'CSRF_DENIED'
          ? await accountClient.me().catch((next: unknown) => sessionInvalid(next) ? null : undefined) : undefined;
        if (current === undefined || current?.id === expectedUserId) { setLeaving(expectedUserId); setError(notSignedOut); return; }
      }
      left();
    }, false);
  }
  const logoutRef = useRef(logout);
  logoutRef.current = logout;
  if (offline && !loading) return (
    <DesignShell active={page} sections={accountNavigation} exit={leaveAccountArea} mode="account" controls={<button type="button" className="min-h-11 px-2 text-sm font-semibold text-white underline underline-offset-4" aria-label={t('Sair da conta')}
      onClick={() => { if (!readCopy()?.changes.length || window.confirm(t('Ainda há mudanças que não foram enviadas. Apagar mesmo assim?'))) logout(); }}>{t('Sair')}</button>}>
      <OfflinePage key={page} owner={offline} page={page} busy={busy} onRetry={reconnect} />
    </DesignShell>
  );
  // Its own messages stand in the dialog. Only the end of the session concerns the page. It stays while the page is locked and shows nothing then.
  const help = user && <Feedback key={user.id} owner={user.id} page={page} hidden={locked} onError={(failure) => { if (sessionInvalid(failure)) pageError(failure); }} />;
  if (user && !loading && locked) return (
    <DesignShell active={page} sections={accountNavigation} exit={leaveAccountArea} mode="account" help={help}>
      <section aria-label={t('Verificação de sessão')} className="lp-protected-card space-y-4">
        <p role="status">{t('Confirmando a sessão antes de mostrar dados protegidos…')}</p>
        {error && <p role="alert" className="lp-account-error">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button className={primary} onClick={confirmSession}>{t('Tentar novamente')}</button>
          <button className={secondary} onClick={() => logout()}>{t('Sair da conta')}</button>
        </div>
      </section>
    </DesignShell>
  );
  const ownData = (shown: AccountUser) => <AccountData owner={shown.id} onError={pageError} onEnded={(message) => {
    if (identity.current !== shown) return;
    markOpen(false); forgetCopy(); forgetWelcome(); void stopReminders().catch(() => undefined);
    clearAccount(); signalPrevious.current = null; signal.current?.publish('signed-out');
    setError(message);
  }} />;
  if (user?.mustAccept && !loading) return (
    <DesignShell active="" sections={[]} exit={leaveAccountArea} mode="account"><div className="mx-auto max-w-xl space-y-4">
      <section aria-label={t('Autorização da conta')} className="lp-protected-card space-y-4">
        <h1 className="text-xl font-semibold">{t('Falta autorizar esta conta')}</h1>
        <p className="break-words">{t('O texto sobre os seus dados é novo, ou esta conta é mais antiga que ele. Nada foi apagado. Para continuar, leia e responda.')}</p>
        {error && <p role="alert" className="lp-account-error">{error}</p>}
        <form className="space-y-4" onSubmit={acceptTerms}>
          <AccountTerms disabled={busy} />
          <div className="flex flex-wrap gap-3">
            <button className={primary} disabled={busy}>{busy ? t('Aguarde…') : t('Continuar')}</button>
            <button type="button" className={secondary} disabled={busy} onClick={() => logout()}>{t('Sair da conta')}</button>
          </div>
        </form>
      </section>
      {ownData(user)}
    </div></DesignShell>
  );
  if (user?.paused && !loading) return (
    <DesignShell active="" sections={[]} exit={leaveAccountArea} mode="account"><div className="mx-auto max-w-xl space-y-4">
      <section aria-label={t('Conta parada')} className="lp-protected-card space-y-4">
        <h1 className="text-xl font-semibold">{t('Conta parada')}</h1>
        <p>{t('O seu responsável não autoriza esta conta. Fale com ele: se ele autorizar de novo nos próximos dias, tudo volta.')}</p>
        {error && <p role="alert" className="lp-account-error">{error}</p>}
        <div className="flex flex-wrap gap-3">
          <button className={primary} disabled={busy} onClick={() => receiveSignal('changed')}>{t('Tentar novamente')}</button>
          <button type="button" className={secondary} disabled={busy} onClick={() => logout()}>{t('Sair da conta')}</button>
        </div>
      </section>
      <GuardianCard owner={user.id} onError={pageError} />
      {ownData(user)}
    </div></DesignShell>
  );
  const signOutButton = <button type="button" disabled={busy} className="min-h-11 px-2 text-sm font-semibold text-white underline underline-offset-4" aria-label={t('Sair da conta')} onClick={() => logout()}>{t('Sair')}</button>;
  if (user && !loading) {
    if (page === 'notas') return (
      <DesignShell active="notas" sections={accountNavigation} account={accountPage} exit={leaveAccountArea} mode="account" controls={signOutButton} help={help}>
        <Suspense fallback={waiting}><GradeCenter key={user.id} user={user} onError={pageError} place={places.current.grades} /></Suspense>
      </DesignShell>
    );
    if (page === 'account') return (
      <DesignShell active="account" sections={accountNavigation} account={accountPage} exit={leaveAccountArea} mode="account" controls={signOutButton} help={help}>
        <div className="space-y-4">
          <DesignPageHead title={t('Minha conta')}><span className="break-all">{user.email}</span></DesignPageHead>
          {error && <p role="alert" className="lp-account-error">{error}</p>}
          <GuardianCard key={`guardian-${user.id}`} owner={user.id} onError={pageError} />
          <AccountSessions key={user.id} owner={user.id} onError={pageError} />
          <OfflineCard key={`offline-${user.id}`} owner={user.id} onError={pageError} />
          <ReminderCard key={`reminders-${user.id}`} owner={user.id} onError={pageError} />
          {ownData(user)}
        </div>
      </DesignShell>
    );
    if (page === 'provas') return (
      <DesignShell active="provas" sections={accountNavigation} account={accountPage} exit={leaveAccountArea} mode="account" controls={signOutButton} help={help}>
        <Suspense fallback={waiting}><ExamsPage key={user.id} user={user} onError={pageError} place={places.current.exams}
          onGrade={(exam) => startGrade(places.current.grades, exam, () => window.confirm(t('Descartar o que você escreveu?')))} /></Suspense>
      </DesignShell>
    );
    if (page === 'importar') return (
      <DesignShell active="importar" sections={accountNavigation} account={accountPage} exit={leaveAccountArea} mode="account" controls={signOutButton} help={help}>
        <Suspense fallback={waiting}><PortalImportPage key={user.id} user={user} onError={pageError} place={places.current.portal} /></Suspense>
      </DesignShell>
    );
    if (page === 'progresso') return (
      <DesignShell active="progresso" sections={accountNavigation} account={accountPage} exit={leaveAccountArea} mode="account" controls={signOutButton} help={help}>
        {tasks ? <Suspense fallback={waiting}><ProgressPage key={user.id} user={user} tasks={tasks} onError={pageError} /></Suspense>
          : error ? <p role="alert" className="lp-account-error">{error}</p> : waiting}
      </DesignShell>
    );
    return (
      <DesignShell active="tasks" sections={accountNavigation} account={accountPage} exit={leaveAccountArea} mode="account" controls={signOutButton} help={help}>
        <section aria-label={t('Área protegida')} className="lp-protected-account space-y-4">
          <DesignPageHead title={t('Lições')}>
            <span className="break-all">{tx('Conta de teste: {email}', { email: <strong>{user.email}</strong> })}</span>{' '}{t('Somente dados fictícios.')}
          </DesignPageHead>
          {error && <p role="alert" className="lp-account-error">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          <Suspense fallback={null}><Welcome key={user.id} owner={user.id} onError={pageError} place={places.current.welcome} /></Suspense>
          <div className="lp-protected-card space-y-4">
            <form onSubmit={createTask} className="space-y-2">
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 flex-1 basis-44">{t('Nova lição')}<input id="task-title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} className={`${field} w-full`} disabled={busy} /></label>
                <label>{t('Entrega (opcional)')}<input type="date" min="2000-01-01" max="2100-12-31" value={due} onChange={(e) => setDue(e.target.value)} className={`${field} block`} disabled={busy} /></label>
                <button disabled={busy || !tasks || !title.trim()} className={primary}>{t('Criar lição')}</button>
              </div>
            </form>
            <p role="status" className={note ? '' : 'sr-only'}>{note}</p>
            {!tasks && !error && waiting}
            {tasks?.length === 0 && <p>{t('Nenhuma lição ainda. Escreva a primeira acima.')}</p>}
            <ul className="space-y-2">
              {[...tasks ?? []].sort(byDue).map((task) => editing === task.id ? <li key={task.id} className="rounded-xl border border-borda p-3">
                <form aria-label={t('Editar {title}', { title: task.title })} onSubmit={(event) => editTask(event, task.id)}
                  onChange={(event) => { const fields = new FormData(event.currentTarget); places.current.lesson = { title: String(fields.get('title')), due: String(fields.get('due')) }; }} className="flex flex-wrap items-end gap-2">
                  <label className="min-w-0 flex-1 basis-44">{t('Lição')}<input autoFocus name="title" defaultValue={places.current.lesson?.title ?? task.title} required pattern=".*\S.*" maxLength={200} className={`${field} w-full`} disabled={busy} /></label>
                  <label>{t('Entrega (opcional)')}<input name="due" type="date" min="2000-01-01" max="2100-12-31" defaultValue={places.current.lesson?.due ?? (task.dueAt ? localToday(new Date(task.dueAt)) : '')} className={`${field} block`} disabled={busy} /></label>
                  <button className={primary} disabled={busy}>{t('Salvar')}</button>
                  <button type="button" className={secondary} onClick={() => edit('')}>{t('Cancelar')}</button>
                </form>
              </li> : <li key={task.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-borda p-3">
                <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
                  <CheckCircle checked={task.completedAt !== null} disabled={busy} onChange={() => void action(async (active, expectedUserId) => {
                    if (!expectedUserId) return;
                    const updated = await accountClient.complete(task.id, task.completedAt ? null : new Date().toISOString(), expectedUserId);
                    if (active()) { taskVersion.current += 1; setTasks((existing) => existing && existing.map((item) => item.id === updated.id ? updated : item)); }
                  })} />
                  <span className={`min-w-0 [overflow-wrap:anywhere] ${task.completedAt ? 'line-through' : ''}`}>{task.title}{task.dueAt && <span className={`block text-sm ${!task.completedAt && Date.parse(task.dueAt) < Date.now() ? 'text-urgente' : 'text-texto-suave'}`}>{shortDate(localToday(new Date(task.dueAt)), localToday(new Date()))}</span>}</span>
                </label>
                <button type="button" disabled={busy} className={quiet} aria-label={t('Editar {title}', { title: task.title })} onClick={() => edit(task.id)}>{t('Editar')}</button>
                <button disabled={busy} className={quiet} aria-label={t('Excluir {title}', { title: task.title })} onClick={() => window.confirm(t('Excluir “{title}”?', { title: task.title })) && void action(async (active, expectedUserId) => {
                  if (!expectedUserId) return;
                  await accountClient.remove(task.id, expectedUserId); if (active()) { taskVersion.current += 1; setTasks((existing) => existing && existing.filter((item) => item.id !== task.id)); setNote(t('Lição "{title}" excluída.', { title: task.title })); }
                })}>{t('Excluir')}</button>
              </li>)}
            </ul>
          </div>
        </section>
      </DesignShell>
    );
  }
  // The server did not say who is here, and nobody asked to leave.
  const unsure = leaving === '' && !leavingMark();
  if (leaving !== undefined && !loading) return (
    <DesignShell active="" sections={[]} exit={leaveAccountArea} mode="account"><div className="mx-auto max-w-xl">
      <section aria-label={t('Saída não confirmada')} className="lp-protected-card space-y-4">
        <h1 className="text-xl font-semibold">{unsure ? t('Não deu para saber se há uma conta aberta') : t('Você ainda não saiu')}</h1>
        {error && <p role="alert" className="lp-account-error">{error}</p>}
        <div className="flex flex-wrap gap-3">
          {unsure && <button className={primary} disabled={busy} onClick={() => receiveSignal('changed')}>{t('Tentar novamente')}</button>}
          <button className={unsure ? secondary : primary} disabled={busy} onClick={() => logout()}>{busy ? t('Aguarde…') : unsure ? t('Sair da conta') : t('Sair de novo')}</button>
        </div>
      </section>
    </div></DesignShell>
  );
  // Neither area is shown before the server has answered.
  if (loading) return <p role="status" className="lp-session-check lp-loading">{t('Verificando sessão…')}</p>;
  if (registered) return <ConfirmationPending {...registered} onSignIn={() => {
    flushSync(() => { setRegistered(undefined); setMode('login'); });
    document.getElementById('account-email')?.focus();
  }} />;
  return (
    <AuthView
      mode={mode} email={email} password={password} loading={loading} busy={busy} error={error}
      onEmailChange={setEmail} onPasswordChange={setPassword} onSubmit={authenticate}
      onToggleMode={() => { setMode(mode === 'login' ? 'register' : 'login'); setPassword(''); setError(''); }}
    />
  );
}
