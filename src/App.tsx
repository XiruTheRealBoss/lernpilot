import { useEffect, useLayoutEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { useTasksStore } from './hooks/useTasks';
import { mockAnnouncements, mockTasks } from './data/mockTasks';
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
import { DesignShell } from './design/DesignShell';
import { DesignCard } from './design/DesignUi';
import { Statistics } from './design/Statistics';
import { demoPaths, demoTab } from './design/demoRoutes';
import './design/core-pages.css';

const TABS: { id: AppTab; label: string }[] = [
  { id: 'central', label: 'Minha central' },
  { id: 'licoes', label: 'Lições' }, { id: 'provas', label: 'Provas' },
  { id: 'professores', label: 'Professores' }, { id: 'notas', label: 'Notas' },
  { id: 'estatisticas', label: 'Estatísticas' },
];
const mockCourses = [...new Map(mockTasks.map((t) => [t.courseId, { id: t.courseId, name: t.courseName }])).values()];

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
  return (
    <MotionConfig reducedMotion="user">
      <DesignShell mode="demo" active={tab} items={TABS.map(({ id, label }) => ({
        id, label, href: demoPaths[id] + window.location.search, onSelect: () => setTab(id),
      }))} controls={<button type="button" onClick={toggleDarkMode}>{darkMode ? 'Modo claro' : 'Modo escuro'}</button>}>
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
          {tab === 'central' && <>
            <section className="lp-central-banner">
              <p>{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date())}</p>
              <h1>Olá, Aluno.</h1>
              <p>Organize as lições, acompanhe as provas e veja as notas da demonstração.</p>
            </section>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumo da demonstração">
              <DesignCard title="Lições"><p className="text-3xl font-semibold">{displayedTasks.length}</p>
                <button className="mt-2 text-primaria" onClick={() => setTab('licoes')}>Ver agenda de lições</button></DesignCard>
              <DesignCard title="Provas"><button className="mt-2 text-primaria" onClick={() => setTab('provas')}>Abrir planejamento</button></DesignCard>
              <DesignCard title="Boletim"><button className="mt-2 text-primaria" onClick={() => setTab('notas')}>Ver notas fictícias</button></DesignCard>
              <DesignCard title="Avisos"><p className="text-3xl font-semibold">{mockAnnouncements.length}</p>
                <a className="mt-2 inline-block text-primaria" href="#demo-avisos">Ler avisos</a></DesignCard>
            </div>
          </>}
          {(tab === 'central' || tab === 'licoes') && <><FilterBar courses={mockCourses} /><Home tasks={displayedTasks} loading={false} /><div id="demo-avisos"><AnnouncementsList announcements={mockAnnouncements} /></div></>}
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
    </MotionConfig>
  );
}
