import { useEffect, useLayoutEffect } from 'react';
import { MotionConfig } from 'motion/react';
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

// Five sections, no more (design-site b4c9739/#9). Pages without their own menu entry are tabs inside their section.
const SECTIONS: { id: string; label: string; pages: [{ id: AppTab; label: string }, ...{ id: AppTab; label: string }[]] }[] = [
  { id: 'central', label: 'Início', pages: [{ id: 'central', label: 'Início' }] },
  { id: 'licoes', label: 'Lições', pages: [{ id: 'licoes', label: 'Lições' }] },
  { id: 'provas', label: 'Provas', pages: [{ id: 'provas', label: 'Próximas' }, { id: 'professores', label: 'Professores' }] },
  { id: 'notas', label: 'Notas', pages: [{ id: 'notas', label: 'Boletim' }, { id: 'estatisticas', label: 'Estatísticas' }] },
  { id: 'avisos', label: 'Avisos', pages: [{ id: 'avisos', label: 'Avisos' }] },
];
const mockCourses = [...new Map(mockTasks.map((t) => [t.courseId, { id: t.courseId, name: t.courseName }])).values()];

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
    <MotionConfig reducedMotion="user">
      <DesignShell mode="demo" active={tab} sections={sections} account={link('privacidade', 'Minha conta')} controls={
        <button type="button" onClick={toggleDarkMode} className="lp-design-icon-link" aria-label="Modo escuro" aria-pressed={darkMode}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z" /></svg>
        </button>}>
        <div className="lp-core-pages space-y-6">
          {(tab === 'central' || tab === 'licoes') && (
            <Home key={tab} tasks={displayedTasks} loading={false} summary={tab === 'central'}
              filterBar={<FilterBar courses={mockCourses} />} noticeCount={allNotices.length - (alexOn ? organized.promo.length : 0)} />
          )}
          {tab === 'avisos' && (
            <article>
              <DesignPageHead title="O que a escola mandou" />
              {allNotices.length
                ? <AlexNotices organized={organized} all={allNotices} />
                : <DesignCard title="Nenhum aviso"><p className="text-sm">As conexões com o Lyceum e o Google estão desativadas nesta versão.</p></DesignCard>}
            </article>
          )}
          {tab === 'provas' && <TestPrep tasks={displayedTasks} teachers={profiles.map((p) => p.name)} />}
          {tab === 'professores' && <TeacherProfiles profiles={profiles} />}
          {tab === 'notas' && <GradeDemo key={profile} />}
          {tab === 'estatisticas' && <Statistics />}
          {tab === 'privacidade' && <PrivacyPolicy />}
          <label className="flex flex-wrap items-center gap-2 text-sm text-texto-suave">
            Perfil de exemplo
            <select value={profile} onChange={(event) => {
              const url = new URL(window.location.href);
              url.searchParams.set('demo', '');
              url.searchParams.set('profile', event.target.value);
              window.location.assign(url.href);
            }} className="min-h-11 rounded-lg border border-borda bg-card p-2">
              <option value="demo-a">Demo A</option><option value="demo-b">Demo B</option>
            </select>
          </label>
        </div>
        <footer className="max-w-7xl w-full mx-auto px-4 py-6 flex flex-wrap gap-4 text-xs text-texto-suave">
          <button onClick={() => setTab('privacidade')} className="min-h-11 dark:text-[#b0c0dc]">Privacidade</button>
          <button onClick={deleteAllData} className="min-h-11 text-urgente dark:text-[#ffc0c3]">Apagar dados deste perfil</button>
        </footer>
      </DesignShell>
      <DemoIntro />
    </MotionConfig>
  );
}
