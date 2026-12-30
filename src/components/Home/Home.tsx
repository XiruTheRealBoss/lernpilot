import { useEffect, useId, useState, type ComponentType, type ReactNode } from 'react';
import type { NormalizedTask, ViewMode } from '../../types';
import { applyFilters, useTasksStore } from '../../hooks/useTasks';
import { looksLikeTest, useStudyStore, type TestEvent } from '../../hooks/useStudy';
import { groupTasks, refreshTaskTimes } from '../../modules/school-hub/tasks';
import { formatShortDate, formatWeekdayDate, getDaysRemaining, getWeekdayName } from '../../utils/dateUtils';
import { Section, TaskRow, useTaskClock, WeekCalendar } from '../Agenda/Agenda';
import { subjectColor } from './subjectColor';
import { Toast } from '../Layout/Toast';
import { Chevron, DaysTile, DesignPageHead } from '../../design/DesignUi';
import { locale, t } from '../../i18n';

interface HomeProps {
  tasks: NormalizedTask[];
  loading: boolean;
  view?: ComponentType<HomeViewProps>;
  /** Start page: only what is late or due today, the next test and links. Saved filters do not apply there. */
  summary?: boolean;
  filterBar?: ReactNode;
  noticeCount?: number;
}

export interface HomeViewProps {
  now: Date;
  loading: boolean;
  offset: number;
  summary: boolean;
  filterBar?: ReactNode;
  activeFilters: number;
  noticeCount: number;
  week: { date: Date; offset: number; count: number }[];
  viewMode: ViewMode;
  visible: NormalizedTask[];
  tasksByDay: {
    overdue: NormalizedTask[];
    selected: NormalizedTask[];
    otherDays: NormalizedTask[];
    later: NormalizedTask[];
    noDate: NormalizedTask[];
    done: NormalizedTask[];
  };
  selectedLabel: string;
  nextTest: ReturnType<typeof pickNextTest>;
  onSelectDay: (offset: number) => void;
  onComplete: (taskId: string) => void;
  onStudy: () => void;
  onOpen: (tab: 'licoes' | 'avisos') => void;
  renderRows: (tasks: NormalizedTask[], done?: boolean) => ReactNode;
}

function calendarDay(now: Date, offset = 0): Date {
  const result = new Date(now);
  result.setHours(0, 0, 0, 0);
  result.setDate(result.getDate() + offset);
  return result;
}

/** Reject normalized impossible dates instead of silently moving an exam to another month. */
function examDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const result = new Date(0);
  result.setFullYear(year, month - 1, day);
  result.setHours(12, 0, 0, 0);
  return result.getFullYear() === year && result.getMonth() === month - 1 && result.getDate() === day ? result : null;
}

/** Tests the student added and tests found in the lessons, nearest first. */
export function upcomingTests(tests: TestEvent[], pending: NormalizedTask[], now: Date) {
  const candidates: Array<{ key: string; subject: string; date: Date }> = [];
  const representedTasks = new Set<string>();
  for (const test of tests) {
    const date = examDate(test.date);
    if (date && (getDaysRemaining(date, now) ?? -1) >= 0) {
      candidates.push({ key: test.id, subject: test.subject, date });
      if (test.sourceTaskId) representedTasks.add(test.sourceTaskId);
    }
  }
  for (const task of pending) {
    if (!representedTasks.has(task.id) && looksLikeTest(task) && task.dueDate && (getDaysRemaining(task.dueDate, now) ?? -1) >= 0) {
      candidates.push({ key: task.id, subject: task.courseName, date: task.dueDate });
    }
  }
  return candidates.sort((a, b) => a.date.getTime() - b.date.getTime()).map((test) => ({ ...test, days: getDaysRemaining(test.date, now)! }));
}

export const pickNextTest = (tests: TestEvent[], pending: NormalizedTask[], now: Date) => upcomingTests(tests, pending, now)[0] ?? null;

/** Home design from 39e690f; all task state, details and deadlines use the existing foundation. */
export function Home({ tasks, loading, view: View = HomeView, summary = false, filterBar, noticeCount = 0 }: HomeProps) {
  const filters = useTasksStore((state) => state.filters);
  const completedIds = useTasksStore((state) => state.completedIds);
  const toggleCompleted = useTasksStore((state) => state.toggleCompleted);
  const viewMode = useTasksStore((state) => state.viewMode);
  const tests = useStudyStore((state) => state.tests);
  const setTab = useStudyStore((state) => state.setTab);
  const [offset, setOffset] = useState(0);
  const [undoId, setUndoId] = useState<string | null>(null);
  useEffect(() => {
    if (!undoId) return;
    const timer = window.setTimeout(() => setUndoId(null), 5000);
    return () => window.clearTimeout(timer);
  }, [undoId]);
  // A ticked lesson leaves its group at once, so offer the way back.
  const toggle = (taskId: string) => { setUndoId(completedIds.includes(taskId) ? null : taskId); toggleCompleted(taskId); };
  const now = useTaskClock(tasks);
  const fresh = refreshTaskTimes(tasks, now);
  const visible = summary ? fresh : applyFilters(fresh, filters);
  const activeFilters = [filters.courseId !== 'todas', filters.status !== 'todos', filters.search.trim() !== ''].filter(Boolean).length;
  const groups = groupTasks(visible, completedIds, now);
  const pending = [...groups.urgent, ...groups.week, ...groups.later];
  const week = Array.from({ length: 7 }, (_, dayOffset) => ({ date: calendarDay(now, dayOffset), offset: dayOffset,
    count: pending.filter((task) => task.daysRemaining === dayOffset).length }));
  const overdue = pending.filter((task) => task.urgency === 'overdue');
  const selected = pending.filter((task) => task.daysRemaining === offset && task.urgency !== 'overdue');
  // Every unselected week day stays reachable together; selecting a day never hides a task permanently.
  const otherDays = pending.filter((task) => task.urgency !== 'overdue' && task.daysRemaining !== null
    && task.daysRemaining >= 0 && task.daysRemaining <= 6 && task.daysRemaining !== offset);
  const later = pending.filter((task) => task.daysRemaining !== null && task.daysRemaining > 6);
  const noDate = pending.filter((task) => !task.dueDate);
  const nextTest = pickNextTest(tests, pending, now);
  const selectedLabel = offset === 0 ? t('Hoje') : offset === 1 ? t('Amanhã') : formatWeekdayDate(week[offset].date);
  const rows = (items: NormalizedTask[], done = false) => items.map((task) => <TaskRow key={task.id} task={task} done={done} accent={subjectColor(task.courseName)} onToggle={toggle} />);

  return (
    <>
      <View
        now={now} loading={loading} offset={offset} week={week}
        summary={summary} filterBar={filterBar} activeFilters={activeFilters} noticeCount={noticeCount}
        viewMode={viewMode} visible={visible} selectedLabel={selectedLabel}
        tasksByDay={{ overdue, selected, otherDays, later, noDate, done: groups.done }}
        nextTest={nextTest}
        onSelectDay={setOffset} onComplete={toggle} onStudy={() => setTab('provas')} onOpen={setTab} renderRows={rows}
      />
      {!loading && <Toast message={undoId && t('Marcada como feita')} actionLabel={t('Desfazer')} onAction={() => { if (undoId) toggle(undoId); }} />}
    </>
  );
}

const card = 'rounded-card border border-borda bg-card px-3 sm:px-5';

export function HomeView({
  now, loading, offset, summary, filterBar, activeFilters, noticeCount, week, viewMode, visible, tasksByDay, selectedLabel,
  nextTest, onSelectDay, onStudy, onOpen, renderRows,
}: HomeViewProps) {
  const { overdue, selected, otherDays, later, noDate, done } = tasksByDay;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  if (loading) return <p role="status" className="py-10 text-texto-suave">{t('Carregando o painel…')}</p>;

  return (
    <section aria-label={t('Painel de estudos de demonstração')} className="mx-auto w-full max-w-3xl space-y-4 text-texto">
      <DesignPageHead title={summary ? t('Início') : t('Lições')} action={
        !summary && filterBar && <button type="button" aria-expanded={filtersOpen} aria-controls={filtersId} onClick={() => setFiltersOpen((value) => !value)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-borda bg-card px-4 text-sm font-semibold">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5" /></svg>
          {activeFilters ? t('Filtrar · {n}', { n: activeFilters }) : t('Filtrar')}
        </button>} />
      {!summary && filterBar && <div id={filtersId} hidden={!filtersOpen}>{filterBar}</div>}
      {!summary && <nav aria-label={t('Dias de estudo')} className="grid grid-cols-7 gap-1 rounded-card border border-borda bg-card p-1.5">
        {week.map((day) => <button key={day.offset} type="button" onClick={() => onSelectDay(day.offset)} aria-pressed={day.offset === offset}
          aria-label={t('{day}, {date}: {n} pendentes', { day: getWeekdayName(day.date), date: formatShortDate(day.date), n: day.count })}
          className={`flex min-h-12 min-w-0 flex-col items-center gap-1 rounded-xl py-2 text-sm ${day.offset === offset ? 'bg-[#04102b] text-white dark:bg-[#f4f7fc] dark:text-[#04102b]' : 'hover:bg-borda/50'}`}>
          <span className="text-xs">{new Intl.DateTimeFormat(locale(), { weekday: 'short' }).format(day.date).replace('.', '')}</span>
          <span className="font-bold">{day.date.getDate()}</span>
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${day.count ? 'bg-[#f26b1d]' : ''}`} />
        </button>)}
      </nav>}
      {!summary && viewMode === 'calendario' && <WeekCalendar tasks={visible} now={now} />}
      {!summary && visible.length === 0 && <p className="text-texto-suave">{t('Nenhuma lição encontrada.')}</p>}
      {overdue.length > 0 && <div className={card}><Section label={t('Atrasadas')} count={overdue.length} urgent defaultOpen>{renderRows(overdue)}</Section></div>}
      <section aria-label={t('Lições de {day}', { day: selectedLabel })} className={card}>
        <Section key={offset} label={selectedLabel} count={selected.length} defaultOpen>
          {selected.length ? renderRows(selected) : <li className="px-2 pb-2 text-texto-suave">{t('Nenhuma lição pendente para este dia.')}</li>}
        </Section>
      </section>
      {!summary && otherDays.length + later.length + noDate.length + done.length > 0 && <div className={`${card} divide-y divide-borda`}>
        {otherDays.length > 0 && <Section label={offset === 0 ? t('Resto da semana') : t('Outros dias desta semana')} count={otherDays.length} defaultOpen={false}>{renderRows(otherDays)}</Section>}
        {later.length > 0 && <Section label={t('Mais tarde')} count={later.length} defaultOpen={false}>{renderRows(later)}</Section>}
        {noDate.length > 0 && <Section label={t('Sem data')} count={noDate.length} defaultOpen={false}>{renderRows(noDate)}</Section>}
        {done.length > 0 && <Section label={t('Feitas')} count={done.length} defaultOpen={false}>{renderRows(done, true)}</Section>}
      </div>}
      {summary && <>
        {nextTest && <button type="button" onClick={onStudy} aria-label={t('Estudar para {subject}', { subject: nextTest.subject })}
          className={`${card} flex w-full items-center gap-3 py-3 text-left hover:bg-borda/30`}>
          <DaysTile days={nextTest.days} />
          <span className="min-w-0 flex-1"><span className="block break-words font-semibold">{t('Prova de {subject}', { subject: nextTest.subject })}</span><span className="block text-sm text-texto-suave">{formatWeekdayDate(nextTest.date)}</span></span>
          <Chevron className="mr-2" />
        </button>}
        <div className={`${card} divide-y divide-borda`}>
          <button type="button" onClick={() => onOpen('licoes')} className="flex min-h-12 w-full items-center justify-between gap-3 px-2 text-left font-semibold">
            {t('Ver todas as lições')}<Chevron />
          </button>
          {noticeCount > 0 && <button type="button" onClick={() => onOpen('avisos')} className="flex min-h-12 w-full items-center justify-between gap-3 px-2 text-left font-semibold">
            {noticeCount === 1 ? t('{n} aviso', { n: noticeCount }) : t('{n} avisos', { n: noticeCount })}<Chevron />
          </button>}
        </div>
      </>}
    </section>
  );
}
