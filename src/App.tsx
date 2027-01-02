import { lazy, Suspense, useEffect, useLayoutEffect } from 'react';
import { useTasksStore } from './hooks/useTasks';
import { mockAnnouncements, mockBelowTarget, mockSchoolNotices, mockTasks } from './data/mockTasks';
import { organizeNotices } from './modules/alex/organize';
import { useAlexStore } from './modules/alex/useAlex';
import { extractAllTasksFromAnnouncements } from './utils/announcementParser';
import { FilterBar } from './components/Filters/FilterBar';
import { Home } from './components/Home/Home';
import { AlexNotices } from './modules/alex/AlexNotices';
import { TeacherProfiles } from './components/Teachers/TeacherProfiles';
import { TestPrep } from './components/Tests/TestPrep';
import { PrivacyPolicy } from './components/Privacy/Privacy';
import { buildTeacherProfiles, useStudyStore, type AppTab } from './hooks/useStudy';
import { getDemoProfileId } from './infrastructure/runtime';
import { DesignShell, type DesignSection } from './design/DesignShell';
import { DesignCard, DesignPageHead } from './design/DesignUi';
import { DemoIntro } from './design/DemoIntro';
import { demoPaths, demoTab } from './design/demoRoutes';
import './design/core-pages.css';
import { t } from './i18n';

// The charts and the sliding tabs are as heavy as all the other pages together, so they come when they are opened.
const GradeDemo = lazy(() => import('./modules/grades/GradeDemo').then(({ GradeDemo }) => ({ default: GradeDemo })));
const Statistics = lazy(() => import('./design/Statistics').then(({ Statistics }) => ({ default: Statistics })));

// Five sections, no more (design-site b4c9739/#9). Pages without their own menu entry are tabs inside their section.
const SECTIONS: { id: string; label: string; pages: [{ id: AppTab; label: string }, ...{ id: AppTab; label: string }[]] }[] = [
  { id: 'central', label: t('Início'), pages: [{ id: 'central', label: t('Início') }] },
  { id: 'licoes', label: t('Lições'), pages: [{ id: 'licoes', label: t('Lições') }] },
  { id: 'provas', label: t('Provas'), pages: [{ id: 'provas', label: t('Próximas') }, { id: 'professores', label: t('Professores') }] },
  { id: 'notas', label: t('Notas'), pages: [{ id: 'notas', label: t('Boletim') }, { id: 'estatisticas', label: t('Estatísticas') }] },
  { id: 'avisos', label: t('Avisos'), pages: [{ id: 'avisos', label: t('Avisos') }] },
];
const mockCourses = [...new Map(mockTasks.map((task) => [task.courseId, { id: task.courseId, name: task.courseName }])).values()];

/** Phase 1 always runs offline with synthetic data, including without ?demo. */
export default function App() {
  const darkMode = useTasksStore((state) => state.darkMode);
  const toggleDarkMode = useTasksStore((state) => state.toggleDarkMode);
  const tab = useStudyStore((state) => state.tab);
  const setTab = useStudyStore((state) => state.setTab);
  const extraTeachers = useStudyStore((state) => state.extraTeachers);
  const tests = useStudyStore((state) => state.tests);
  const alexOn = useAlexStore((state) => state.enabled);
  const corrections = useAlexStore((state) => state.corrections);
  const profile = getDemoProfileId();
  useEffect(() => { document.documentElement.classList.toggle('dark', darkMode); }, [darkMode]);
  useLayoutEffect(() => {
    const syncFromLocation = () => setTab(demoTab(window.location.pathname));
    syncFromLocation();
    const unsubscribe = useStudyStore.subscribe((state, previous) => {
      if (state.tab === previous.tab || demoTab(window.location.pathname) === state.tab) return;
      window.history.pushState(null, '', demoPaths[state.tab] + window.location.search);
      document.documentElement.scrollTop = 0; // a new page starts at its title
    });
    window.addEventListener('popstate', syncFromLocation);
    return () => {
      unsubscribe();
      window.removeEventListener('popstate', syncFromLocation);
    };
  }, [setTab]);
  const displayedTasks = [...mockTasks, ...extractAllTasksFromAnnouncements(mockAnnouncements, mockCourses)];
  const profiles = buildTeacherProfiles(displayedTasks, mockAnnouncements, extraTeachers);
  const allNotices = [...mockAnnouncements, ...mockSchoolNotices];
  const organized = organizeNotices(allNotices, { profile: { exams: tests, belowTarget: mockBelowTarget }, corrections });
  const link = (id: AppTab, label: string) => ({ id, label, href: demoPaths[id] + window.location.search, onSelect: () => setTab(id) });
  const sections: DesignSection[] = SECTIONS.map(({ id, label, pages: [first, ...rest] }) => ({
    id, label, pages: [link(first.id, first.label), ...rest.map((page) => link(page.id, page.label))],
  }));
  return (
    <>
      <DesignShell mode="demo" wide={tab === 'central'} active={tab} sections={sections} account={link('privacidade', t('Minha conta'))} controls={
        <button type="button" onClick={toggleDarkMode} className="lp-design-icon-link" aria-label={t('Modo escuro')} aria-pressed={darkMode}>
          <svg key={String(darkMode)} className="turn" aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d={darkMode ? 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4' : 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z'} /></svg>
        </button>}>
        <div className="lp-core-pages space-y-6">
          {(tab === 'central' || tab === 'licoes') && (
            <Home key={tab} tasks={displayedTasks} loading={false} summary={tab === 'central'}
              filterBar={<FilterBar courses={mockCourses} />} noticeCount={allNotices.length - (alexOn ? organized.promo.length : 0)} />
          )}
          {tab === 'avisos' && (
            <article>
              <DesignPageHead title={t('O que a escola mandou')} />
              {allNotices.length
                ? <AlexNotices organized={organized} all={allNotices} />
                : <DesignCard title={t('Nenhum aviso')}><p className="text-sm">{t('As conexões com o Lyceum e o Google estão desativadas nesta versão.')}</p></DesignCard>}
            </article>
          )}
          {tab === 'provas' && <TestPrep tasks={displayedTasks} teachers={profiles.map((p) => p.name)} />}
          {tab === 'professores' && <TeacherProfiles profiles={profiles} />}
          <Suspense fallback={<p role="status" className="lp-loading">{t('Carregando…')}</p>}>
            {tab === 'notas' && <GradeDemo key={profile} />}
            {tab === 'estatisticas' && <Statistics tasks={displayedTasks} />}
          </Suspense>
          {tab === 'privacidade' && <PrivacyPolicy />}
        </div>
      </DesignShell>
      <DemoIntro />
    </>
  );
}
