import { useEffect, useLayoutEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { useTasksStore } from './hooks/useTasks';
import { mockAnnouncements, mockBelowTarget, mockSchoolNotices, mockTasks } from './data/mockTasks';
import { organizeNotices } from './modules/school-hub/alexNotices';
import { useAlexStore } from './modules/school-hub/useAlex';
import { extractAllTasksFromAnnouncements } from './utils/announcementParser';
import { FilterBar } from './components/Filters/FilterBar';
import { Home } from './components/Home/Home';
import { DashboardOverview } from './components/Home/DashboardOverview';
import { AnnouncementsList } from './components/Announcements/AnnouncementsList';
import { AlexNotices } from './components/Announcements/AlexNotices';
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
  const promoIds = new Set(organized.promo.map(({ notice }) => notice.id));
  const lateCount = displayedTasks.filter((task) => task.status !== 'entregue' && task.urgency === 'overdue').length;
  const link = (id: AppTab, label: string) => ({ id, label, href: demoPaths[id] + window.location.search, onSelect: () => setTab(id) });
  const sections: DesignSection[] = SECTIONS.map(({ id, label, pages: [first, ...rest] }) => ({
    id, label, pages: [link(first.id, first.label), ...rest.map((page) => link(page.id, page.label))],
  }));
  return (
    <MotionConfig reducedMotion="user">
      <DesignShell mode="demo" active={tab} sections={sections} account={link('privacidade', 'Minha conta')} controls={<button type="button" onClick={toggleDarkMode}>{darkMode ? 'Modo claro' : 'Modo escuro'}</button>}>
        <div className="lp-core-pages space-y-6">
          <aside className="rounded-card border border-borda bg-card p-4 space-y-2" aria-label="Modo de desenvolvimento">
            <p className="font-bold">Demonstração isolada — somente dados fictícios</p>
            <p className="text-sm">Google e Lyceum desativados. Não insira dados reais. Perfis de teste não são contas protegidas.</p>
            <label className="text-sm flex flex-wrap gap-2 items-center">
              Perfil fictício
              <select value={profile} onChange={(event) => {
                const url = new URL(window.location.href);
                url.searchParams.set('demo', '');
                url.searchParams.set('profile', event.target.value);
                window.location.assign(url.href);
              }} className="rounded-lg border border-borda bg-card p-2">
                <option value="demo-a">Demo A</option><option value="demo-b">Demo B</option>
              </select>
            </label>
          </aside>
          {tab === 'central' && <DashboardOverview
            dateLabel={new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}
            lateCount={lateCount} onOpen={setTab} />}
          {(tab === 'central' || tab === 'licoes') && (
            <div className={tab === 'central' ? 'grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]' : 'grid grid-cols-1 gap-6'}>
              <div className="min-w-0 space-y-4">
                <FilterBar courses={mockCourses} />
                <Home tasks={displayedTasks} loading={false} />
              </div>
              {tab === 'central' && <div className="min-w-0"><AnnouncementsList announcements={alexOn ? allNotices.filter(({ id }) => !promoIds.has(id)) : allNotices} /></div>}
            </div>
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
        </div>
        <footer className="max-w-7xl w-full mx-auto px-4 py-6 flex flex-wrap gap-4 text-xs text-texto-suave">
          <button onClick={() => setTab('privacidade')}>Privacidade</button>
          <button onClick={deleteAllData} className="text-urgente">Apagar dados deste perfil</button>
        </footer>
      </DesignShell>
      <DemoIntro />
    </MotionConfig>
  );
}
