import { useEffect, useLayoutEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { useTasksStore } from './hooks/useTasks';
import { mockAnnouncements, mockSchoolNotices, mockTasks } from './data/mockTasks';
import { splitPromos } from './modules/school-hub/notices';
import { extractAllTasksFromAnnouncements } from './utils/announcementParser';
import { FilterBar } from './components/Filters/FilterBar';
import { Home } from './components/Home/Home';
import { AnnouncementsList } from './components/Announcements/AnnouncementsList';
import { TeacherProfiles } from './components/Teachers/TeacherProfiles';
import { TestPrep } from './components/Tests/TestPrep';
import { PrivacyPolicy, deleteAllData } from './components/Privacy/Privacy';
import { buildTeacherProfiles, useStudyStore, type AppTab } from './hooks/useStudy';
import { GradeDemo } from './modules/grades/GradeDemo';
import { getDemoProfileId } from './infrastructure/runtime';
import { DesignShell, type DesignSection } from './design/DesignShell';
import { DesignCard, DesignPageHead } from './design/DesignUi';
import { DemoIntro } from './design/DemoIntro';
import { Statistics } from './design/Statistics';
import { demoPaths, demoTab } from './design/demoRoutes';
import './design/core-pages.css';
import { t } from './i18n';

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
  const profile = getDemoProfileId();
  useEffect(() => { document.documentElement.classList.toggle('dark', darkMode); }, [darkMode]);
  useLayoutEffect(() => {
    const syncFromLocation = () => setTab(demoTab(window.location.pathname));
    syncFromLocation();
    const unsubscribe = useStudyStore.subscribe((state, previous) => {
      if (state.tab === previous.tab || demoTab(window.location.pathname) === state.tab) return;
      window.history.pushState(null, '', demoPaths[state.tab] + window.location.search);
    });
    window.addEventListener('popstate', syncFromLocation);
    return () => {
      unsubscribe();
      window.removeEventListener('popstate', syncFromLocation);
    };
  }, [setTab]);
  const displayedTasks = [...mockTasks, ...extractAllTasksFromAnnouncements(mockAnnouncements, mockCourses)];
  const profiles = buildTeacherProfiles(displayedTasks, mockAnnouncements, extraTeachers);
  const notices = splitPromos([...mockAnnouncements, ...mockSchoolNotices]);
  const link = (id: AppTab, label: string) => ({ id, label, href: demoPaths[id] + window.location.search, onSelect: () => setTab(id) });
  const sections: DesignSection[] = SECTIONS.map(({ id, label, pages: [first, ...rest] }) => ({
    id, label, pages: [link(first.id, first.label), ...rest.map((page) => link(page.id, page.label))],
  }));
  return (
    <MotionConfig reducedMotion="user">
      <DesignShell mode="demo" active={tab} sections={sections} account={link('privacidade', t('Minha conta'))} controls={
        <button type="button" onClick={toggleDarkMode} className="lp-design-icon-link" aria-label={t('Modo escuro')} aria-pressed={darkMode}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z" /></svg>
        </button>}>
        <div className="lp-core-pages space-y-6">
          {(tab === 'central' || tab === 'licoes') && (
            <Home key={tab} tasks={displayedTasks} loading={false} summary={tab === 'central'}
              filterBar={<FilterBar courses={mockCourses} />} noticeCount={notices.important.length} />
          )}
          {tab === 'avisos' && (
            <article>
              <DesignPageHead title={t('O que a escola mandou')} />
              {notices.important.length + notices.promos.length
                ? <AnnouncementsList announcements={notices.important} promos={notices.promos} />
                : <DesignCard title={t('Nenhum aviso')}><p className="text-sm">{t('As conexões com o Lyceum e o Google estão desativadas nesta versão.')}</p></DesignCard>}
            </article>
          )}
          {tab === 'provas' && <TestPrep tasks={displayedTasks} teachers={profiles.map((p) => p.name)} />}
          {tab === 'professores' && <TeacherProfiles profiles={profiles} />}
          {tab === 'notas' && <GradeDemo key={profile} />}
          {tab === 'estatisticas' && <Statistics />}
          {tab === 'privacidade' && <PrivacyPolicy />}
          <label className="flex flex-wrap items-center gap-2 text-sm text-texto-suave">
            {t('Perfil de exemplo')}
            <select value={profile} onChange={(event) => {
              const url = new URL(window.location.href);
              url.searchParams.set('demo', '');
              url.searchParams.set('profile', event.target.value);
              window.location.assign(url.href);
            }} className="min-h-11 rounded-lg border border-borda bg-card p-2">
              <option value="demo-a">{t('Demo A')}</option><option value="demo-b">{t('Demo B')}</option>
            </select>
          </label>
        </div>
        <footer className="max-w-7xl w-full mx-auto px-4 py-6 flex flex-wrap gap-4 text-xs text-texto-suave">
          <button onClick={() => setTab('privacidade')} className="min-h-11 dark:text-[#b0c0dc]">{t('Privacidade')}</button>
          <button onClick={deleteAllData} className="min-h-11 text-urgente dark:text-[#ffc0c3]">{t('Apagar dados deste perfil')}</button>
        </footer>
      </DesignShell>
      <DemoIntro />
    </MotionConfig>
  );
}
