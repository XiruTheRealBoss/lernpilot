import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { removeLegacyCredentials } from './infrastructure/profileStorage';
import { demoPaths } from './design/demoRoutes';
import { loadLanguage, t } from './i18n';
import './index.css';

// The offline demo does not import the authenticated client or initiate API requests.
const path = window.location.pathname.replace(/\/$/, '') || '/';
const accountMode = path === '/account' || path === '/account/grades' || path === '/account/progress' || path === '/account/exams' || path === '/account/import' || path === '/login' || path === '/register';
const demoMode = path === '/demo' || Object.values(demoPaths).includes(path)
  || new URLSearchParams(window.location.search).has('demo');
const Entry = accountMode
  ? lazy(() => import('./modules/account/LocalAccountApp'))
  : demoMode ? lazy(() => import('./App'))
    : lazy(() => import('./design/Landing').then(({ Landing }) => ({ default: Landing })));
if (!accountMode) removeLegacyCredentials();
await loadLanguage();
createRoot(document.getElementById('root')!).render(
  <StrictMode><Suspense fallback={<p role="status">{t('Carregando…')}</p>}><Entry /></Suspense></StrictMode>,
);
