import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { reloadForLostPart } from './infrastructure/lostPart';
import { removeLegacyCredentials } from './infrastructure/profileStorage';
import { demoPaths } from './design/demoRoutes';
import { keepFocus } from './design/keepFocus';
import { PRIVACY_PATH, TERMS_PATH } from './design/LegalLinks';
import { unfoldOnTap } from './design/motion';
import { SceneBoundary } from './design/SceneBoundary';
import { loadLanguage, t } from './i18n';
import './index.css';

// The offline demo does not import the authenticated client or initiate API requests.
const path = window.location.pathname.replace(/\/$/, '') || '/';
const accountMode = path === '/account' || path === '/account/grades' || path === '/account/progress' || path === '/account/exams' || path === '/account/import' || path === '/account/data' || path === '/login' || path === '/register';
const recoveryMode = path === '/forgot-password' || path === '/reset-password';
const confirmationMode = path === '/confirm-email';
const guardianMode = path === '/guardian';
const legalPage = path === TERMS_PATH ? 'terms' : path === PRIVACY_PATH ? 'privacy' : undefined;
const demoMode = path === '/demo' || Object.values(demoPaths).includes(path)
  || new URLSearchParams(window.location.search).has('demo');
// The demo reports nothing: it makes no requests at all.
const crashes = accountMode || recoveryMode || confirmationMode || guardianMode
  ? import('./infrastructure/crashReport').then(reports => { reports.watchCrashes(); return reports; }, () => undefined) : undefined;
const Entry = accountMode
  ? lazy(() => import('./modules/account/LocalAccountApp'))
  : recoveryMode ? lazy(() => import('./modules/account/PasswordRecoveryApp'))
  : confirmationMode ? lazy(() => import('./modules/account/EmailConfirmationApp'))
  : guardianMode ? lazy(() => import('./modules/account/GuardianApp'))
  : legalPage ? lazy(() => import('./design/Legal').then(({ Legal }) => ({ default: () => <Legal kind={legalPage} /> })))
  : demoMode ? lazy(() => import('./App'))
    : lazy(() => import('./design/Landing').then(({ Landing }) => ({ default: Landing })));
removeLegacyCredentials();
// Read by zod when it loads. Otherwise it tries `new Function`, the page's policy refuses, and a real warning would be lost among those.
Object.assign(globalThis, { __zod_globalConfig: { jitless: true } });
unfoldOnTap();
keepFocus();
await loadLanguage();
/** One broken screen must not leave a white page with no way out. */
const broken = <main className="grid min-h-dvh place-items-center bg-fundo px-6 text-center text-texto">
  <div role="alert" className="max-w-md space-y-4">
    <h1 className="text-2xl font-bold">{t('Esta tela não abriu')}</h1>
    <p>{t('Nada foi apagado. Recarregue a página. Se não resolver, volte à página inicial.')}</p>
    <p className="flex flex-wrap justify-center gap-3">
      <button type="button" className="min-h-12 rounded-lg bg-primaria px-5 font-semibold text-white" onClick={() => window.location.reload()}>{t('Recarregar')}</button>
      <a className="inline-flex min-h-12 items-center rounded-lg border border-borda px-5 font-semibold" href="/">{t('Página inicial')}</a>
    </p>
  </div>
</main>;
createRoot(document.getElementById('root')!).render(
  <StrictMode><SceneBoundary fallback={broken} onError={error => { if (!reloadForLostPart(error)) void crashes?.then(reports => reports?.reportCrash('render', error)); }}><Suspense fallback={<p role="status">{t('Carregando…')}</p>}><Entry /></Suspense></SceneBoundary></StrictMode>,
);
// Opens the account and the demo without internet. Not on the start page: nobody should load all of it just for looking.
if (import.meta.env.PROD && (accountMode || demoMode) && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => undefined); // then it works with internet only
}
