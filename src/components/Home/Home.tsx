import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import type { NormalizedTask, ViewMode } from '../../types';
import { applyFilters, useListedIds, useTasksStore } from '../../hooks/useTasks';
import { isPlanned, looksLikeTest, useStudyStore } from '../../hooks/useStudy';
import { groupTasks, refreshTaskTimes } from '../../modules/school-hub/tasks';
import { formatShortDate, formatTime, formatWeekdayDate, getWeekdayName } from '../../utils/dateUtils';
import { Section, TaskRow, useTaskClock, WeekCalendar } from '../Agenda/Agenda';
import { subjectColor } from './subjectColor';
import { Pin, WeekRoute } from './WeekRoute';
import { dayTitle, headline, movedInto, movedText, testName, upcomingTests, weekdayName, weekOf, type RouteDay, type UpcomingTest } from './route';
import alexHappy from './alex-feliz.svg';
import { Toast } from '../Layout/Toast';
import { Chevron, DaysTile, DesignPageHead } from '../../design/DesignUi';
import { locale, t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';

interface HomeProps {
  tasks: NormalizedTask[];
  loading: boolean;
  view?: ComponentType<HomeViewProps>;
  /** Start page: the week's route, what is late or due in the next 7 days, the next test and links. Saved filters do not apply there. */
  summary?: boolean;
  filterBar?: ReactNode;
  noticeCount?: number;
}

export interface HomeViewProps {
  now: Date;
  loading: boolean;
  offset: number;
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
  /** The week on the start page. A lesson that is a test is in `tests` and nowhere else. */
  route: RouteDay[];
  late: NormalizedTask[];
  undated: { lessons: number; tests: number };
  upcoming: UpcomingTest[];
  onSelectDay: (offset: number) => void;
  onComplete: (taskId: string) => void;
  /** Opens Provas; with a lesson or notice, its test is ready to be planned there. */
  onStudy: (planId?: string) => void;
  onOpen: (tab: 'licoes' | 'avisos') => void;
  /** How many of them are still to do. */
  left: (tasks: NormalizedTask[]) => number;
  renderRows: (tasks: NormalizedTask[], done?: boolean) => ReactNode;
}

function calendarDay(now: Date, offset = 0): Date {
  const result = new Date(now);
  result.setHours(0, 0, 0, 0);
  result.setDate(result.getDate() + offset);
  return result;
}

/** Where the keyboard goes on after a tick: the next checkbox of the list, else its heading, else what comes next on the page. After "Desfazer", the lesson that came back. */
function focusAfter(taskId: string) {
  const used = document.activeElement;
  const keyboard = used?.matches(':focus-visible');
  const row = used?.closest('li');
  if (row && !keyboard) return null; // after a tap or a click, moving the focus would let the next Space tick another lesson
  const boxes = [...document.querySelectorAll<HTMLElement>('li input[type="checkbox"]:enabled')].filter((box) => !box.closest('[hidden]'));
  const after = row ? boxes.slice(boxes.indexOf(used as HTMLElement) + 1) : [];
  const heading = row?.closest('section')?.querySelector<HTMLElement>('h2 button, h2[tabindex]');
  const next = after.find((box) => box.closest('ul') === row?.closest('ul'));
  return () => {
    const back = [...document.querySelectorAll<HTMLElement>('[data-task]')].find((item) => item.dataset.task === taskId)?.querySelector<HTMLElement>('input');
    if (keyboard) [...(row ? [next, heading, ...after] : [back]), document.querySelector<HTMLElement>('main')].find((target) => target?.isConnected)?.focus({ preventScroll: true });
    if (row) return;
    const item = back?.closest('li');
    item?.scrollIntoView({ block: 'nearest' }); // it may come back far from the "Desfazer" button
    if (matchMedia('(prefers-reduced-motion: no-preference)').matches) item?.animate?.([{ backgroundColor: '#f26b1d40' }, { backgroundColor: '#f26b1d00' }], 1200); // and shows which one it is
  };
}

/** Home design from 39e690f; all task state, details and deadlines use the existing foundation. */
export function Home({ tasks, loading, summary = false, view: View = summary ? StartView : HomeView, filterBar, noticeCount = 0 }: HomeProps) {
  const filters = useTasksStore((state) => state.filters);
  const completedIds = useTasksStore((state) => state.completedIds);
  const listedIds = useListedIds();
  const toggleCompleted = useTasksStore((state) => state.toggleCompleted);
  const viewMode = useTasksStore((state) => state.viewMode);
  const tests = useStudyStore((state) => state.tests);
  const setTab = useStudyStore((state) => state.setTab);
  const [offset, setOffset] = useState(0);
  const [undoId, setUndoId] = useState<string | null>(null);
  useEffect(() => {
    if (!undoId) return;
    const timer = window.setTimeout(() => setUndoId(null), 8000);
    return () => window.clearTimeout(timer);
  }, [undoId]);
  const moveFocus = useRef<(() => void) | null>(null);
  // A ticked lesson leaves its group at once, so offer the way back.
  const toggle = (taskId: string) => {
    moveFocus.current = focusAfter(taskId);
    setUndoId(completedIds.includes(taskId) ? null : taskId);
    toggleCompleted(taskId);
  };
  // The checkbox or button just used leaves the page with the change.
  useLayoutEffect(() => {
    moveFocus.current?.();
    moveFocus.current = null;
  });
  const now = useTaskClock(tasks);
  const fresh = refreshTaskTimes(tasks, now);
  const visible = summary ? fresh : applyFilters(fresh, filters);
  const activeFilters = [filters.courseId !== 'todas', filters.status !== 'todos', filters.search.trim() !== ''].filter(Boolean).length;
  const groups = groupTasks(visible, listedIds, now);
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
  const upcoming = upcomingTests(tests, pending, now);
  // A test is never a lesson here: before its day it is in `upcoming`, and after it only Lições still lists it, to be cleared there.
  const lessons = pending.filter((task) => !isPlanned(task, tests, now) && !looksLikeTest(task));
  const selectedLabel = offset === 0 ? t('Hoje') : offset === 1 ? t('Amanhã') : formatWeekdayDate(week[offset].date);
  // A ticked lesson keeps its place for now, but it no longer counts.
  const left = (items: NormalizedTask[]) => items.filter((task) => !completedIds.includes(task.id)).length;
  const rows = (items: NormalizedTask[], done = false) => items.map((task) => <TaskRow key={task.id} task={task} done={done} accent={subjectColor(task.courseName)}
    when={summary && task.dueDate && task.urgency !== 'overdue' ? formatTime(task.dueDate) : undefined} onToggle={toggle} />);

  return (
    <>
      <View
        now={now} loading={loading} offset={offset} week={week}
        filterBar={filterBar} activeFilters={activeFilters} noticeCount={noticeCount}
        viewMode={viewMode} visible={visible} selectedLabel={selectedLabel}
        tasksByDay={{ overdue, selected, otherDays, later, noDate, done: groups.done }}
        route={weekOf(lessons, upcoming, now)} late={lessons.filter((task) => task.urgency === 'overdue')} undated={{ lessons: lessons.filter((task) => !task.dueDate).length, tests: noDate.filter((task) => looksLikeTest(task) && !isPlanned(task, tests, now)).length }} upcoming={upcoming}
        onSelectDay={setOffset} onComplete={toggle} onStudy={(planId) => setTab('provas', planId)} onOpen={setTab} left={left} renderRows={rows}
      />
      {!loading && <Toast message={undoId && t('Marcada como feita')} detail={tasks.find((task) => task.id === undoId)?.title} actionLabel={t('Desfazer')} onAction={() => { if (undoId) toggle(undoId); }} />}
    </>
  );
}

const card = 'rounded-card border border-borda bg-card px-[min(.75rem,2vw)] sm:px-5';

export function HomeView({
  now, loading, offset, filterBar, activeFilters, week, viewMode, visible, tasksByDay, selectedLabel, onSelectDay, left, renderRows,
}: HomeViewProps) {
  const { overdue, selected, otherDays, later, noDate, done } = tasksByDay;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [from, setFrom] = useState(0); // the list comes from the side of the day picked
  const filtersId = useId();
  if (loading) return <p role="status" className="py-10 text-texto-suave">{t('Carregando o painel…')}</p>;

  return (
    <section aria-label={t('Painel de estudos de demonstração')} className="mx-auto w-full max-w-3xl space-y-4 text-texto">
      <DesignPageHead title={t('Lições')} action={
        filterBar && <button type="button" aria-expanded={filtersOpen} aria-controls={filtersId} onClick={() => setFiltersOpen((value) => !value)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-borda bg-card px-4 text-sm font-semibold">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5" /></svg>
          {activeFilters ? t('Filtrar · {n}', { n: activeFilters }) : t('Filtrar')}
        </button>} />
      {filterBar && <div id={filtersId} hidden={!filtersOpen}>{filterBar}</div>}
      {viewMode === 'calendario' && <WeekCalendar tasks={visible} now={now} />}
      {visible.length === 0 && <p className="text-texto-suave">{t('Nenhuma lição encontrada.')}</p>}
      <div>
      <nav aria-label={t('Dias de estudo')} className="grid grid-cols-7 gap-1 rounded-t-card bg-[#04102b] px-1.5 pt-1.5 text-[#b9c8ea] sm:px-3 sm:pt-3">
        {week.map((day) => <button key={day.offset} type="button" onClick={() => { setFrom(Math.sign(day.offset - offset) * 20); onSelectDay(day.offset); }} aria-pressed={day.offset === offset}
          aria-label={t('{day}, {date}: {n} pendentes', { day: getWeekdayName(day.date), date: formatShortDate(day.date), n: day.count })}
          className={`flex min-h-12 min-w-0 flex-col items-center gap-1 rounded-t-[14px] pb-2.5 pt-2 text-sm ${day.offset === offset ? 'bg-card text-texto dark:shadow-[inset_0_3px_0_#f26b1d]' : 'bg-[#182445] hover:bg-[#22315a] dark:bg-transparent'}`}>
          <span className="text-[min(.75rem,4.2vw)]">{new Intl.DateTimeFormat(locale(), { weekday: 'short' }).format(day.date).replace('.', '')}</span>
          <span className={`font-display text-[1.1875rem] font-semibold leading-tight ${day.offset === offset ? '' : 'text-white'}`}>{day.date.getDate()}</span>
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${day.count ? 'bg-[#f26b1d]' : ''}`} />
        </button>)}
      </nav>
        {/* the picked day opens into the list, as on Início */}
        <div className={`${card} !mt-0 divide-y divide-borda rounded-t-none border-t-0 pt-1.5`}>
          {overdue.length > 0 && <Section label={t('Atrasadas')} count={left(overdue)} urgent defaultOpen>{renderRows(overdue)}</Section>}
          <section key={offset} aria-label={t('Lições de {day}', { day: selectedLabel })} className={from ? 'from-side' : undefined} style={{ '--from': `${from}px` } as CSSProperties}>
            <Section label={selectedLabel} count={left(selected)} defaultOpen>
              {selected.length ? renderRows(selected) : <li className="pb-3 pl-12 text-texto-suave">{t('Nenhuma lição pendente para este dia.')}</li>}
            </Section>
          </section>
          {otherDays.length > 0 && <Section label={offset === 0 ? t('Resto da semana') : t('Outros dias desta semana')} count={left(otherDays)} defaultOpen={false}>{renderRows(otherDays)}</Section>}
          {later.length > 0 && <Section label={t('Mais tarde')} count={left(later)} defaultOpen={false}>{renderRows(later)}</Section>}
          {noDate.length > 0 && <Section label={t('Sem data')} count={left(noDate)} defaultOpen={false}>{renderRows(noDate)}</Section>}
          {done.length > 0 && <Section label={t('Feitas')} count={done.length} defaultOpen={false}>{renderRows(done, true)}</Section>}
        </div>
      </div>
    </section>
  );
}

/** A title over a hairline and its rows, with no card around them. The rows' checkboxes and chevrons line up with the title's edges. */
const Group = ({ title, late, side, children }: { title: string; late?: boolean; side?: ReactNode; children: ReactNode }) => (
  <section>
    <div className="flex min-h-9 flex-wrap items-center justify-between gap-3 border-b border-borda pb-1.5">
      <h2 tabIndex={-1} className={`text-[.9375rem] font-bold ${late ? 'text-urgente' : 'text-texto'}`}>{title}</h2>
      {typeof side === 'number' ? side > 1 && <span className="text-sm tabular-nums text-texto-suave">{side}</span> : side}
    </div>
    <ul className="divide-y divide-borda [&>li>div]:-mx-2">{children}</ul>
  </section>
);

/** Start page: the week's route, the lists under it and, beside them on a wide screen, the next test and the links. */
export function StartView({ loading, route, late, undated, upcoming, noticeCount, onComplete, onStudy, onOpen, left, renderRows }: HomeViewProps) {
  // In the history, so that "back" goes to the whole week and not out of the page.
  const [picked, setPicked] = useState<number | null>(() => window.history.state?.dia ?? null);
  useEffect(() => {
    const follow = () => setPicked(window.history.state?.dia ?? null);
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, []);
  const pick = (dia: number) => {
    if (window.history.state?.dia) window.history.replaceState({ dia }, '');
    else window.history.pushState({ dia }, '');
    setPicked(dia);
  };
  const wholeWeek = () => { setPicked(null); window.history.back(); };
  if (loading) return <p role="status" className="py-10 text-texto-suave">{t('Carregando o painel…')}</p>;

  const day = route.find((item) => item.date.getTime() === picked); // A day picked before midnight may have left the week.
  const moved = movedInto(upcoming);
  const free = late.length + moved.length === 0 && route.every((item) => !item.work);
  const movedLine = (test: UpcomingTest) => movedText(test) && <span className="mt-0.5 block text-sm font-normal text-texto-suave">{movedText(test)}</span>;
  const later = upcoming.filter((test) => test.days > 0); // today's test is already the title and the first row
  const nextTests = later.filter((test) => test.days === later[0].days);
  const pin = <svg aria-hidden="true" viewBox="-14 -37 28 38" className="h-7 w-7"><Pin /></svg>;
  const testRow = (test: UpcomingTest) => {
    const { task } = test;
    const saved = task?.id !== test.key; // it is already in Provas, with its plan
    const label = saved || test.days === 0 ? t('Ver prova') : t('Planejar');
    const action = <button type="button" onClick={() => onStudy(saved || test.days === 0 ? undefined : test.key)} aria-label={`${label}: ${subjectName(test.subject)}`} className="min-h-11 pr-2 text-[.9375rem] font-semibold text-primaria hover:underline">{label}</button>;
    if (task && task.daysRemaining === test.days) {
      // The checkbox stays where Lições has one too, but not on a test planned in Provas: ticking the lesson would not remove that test.
      const tickable = !saved && (!task.fromAnnouncement || task.urgency === 'overdue');
      return <TaskRow key={test.key} task={task} done={false} accent={subjectColor(task.courseName)} when="" mark={tickable ? undefined : pin} action={action} onToggle={onComplete} />;
    }
    return (
      <li key={test.key}>
        <div className="flex items-center gap-1">
          <span className="grid min-h-11 w-11 shrink-0 place-items-center">{pin}</span>
          <span className="flex min-w-0 flex-1 flex-wrap items-center">
            <span className="min-w-0 flex-1 basis-[min-content] py-2.5 pr-2">
              <span className="block min-w-[160px] break-words leading-snug text-texto">{testName(test)}</span>
              {test.days > 1 && <span className="mt-0.5 block text-sm text-texto-suave">{t('Faltam {n} dias', { n: test.days })}</span>}
              {movedLine(test)}
            </span>
            {action}
          </span>
        </div>
      </li>
    );
  };
  const toCheck = moved.filter((test) => test.days > 6); // the others have a row in their day
  const rows = (item: RouteDay) => <>{item.tests.map(testRow)}{renderRows(item.tasks)}</>;
  const lateGroup = late.length > 0 && <Group late title={late.length === 1 ? t('Atrasada') : t('Atrasadas')} side={left(late)}>{renderRows(late)}</Group>;

  return (
    <section aria-label={t('Painel de estudos de demonstração')} className="space-y-5 text-texto">
      <WeekRoute week={route} {...headline(route, late.length, upcoming)} picked={day} onPick={(item) => item === day ? wholeWeek() : pick(item.date.getTime())} />
      <div className="grid grid-cols-1 gap-x-14 gap-y-7 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {day ? <>
            <Group title={dayTitle(day.date)} side={
              <button type="button" className="group -my-1.5 grid min-h-11 place-items-center text-sm font-semibold text-primaria" onClick={() => {
                document.getElementById(`dia-${day.date.getDate()}`)?.focus({ preventScroll: true }); // This button leaves the page.
                wholeWeek();
              }}>
                <span className="flex min-h-8 items-center gap-1.5 rounded-full border border-current px-3 text-left group-hover:underline">
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  {t('Ver a semana toda')}
                </span>
              </button>}>
              {day.work ? rows(day) : <li className="py-3">{t('Nada para entregar neste dia.')}</li>}
            </Group>
            {lateGroup}
          </> : <>
            {lateGroup}
            {toCheck.length > 0 && <Group title={t('Para conferir')} side={toCheck.length}>{toCheck.map(testRow)}</Group>}
            {free && <div className="flex items-center gap-5">
              {/* Alex, the mascot: a still picture. He is no tutor and no chat, so he is never a button and no text invites the student to talk to him. */}
              <img src={alexHappy} alt="" draggable={false} className="h-[120px] w-auto shrink-0" />
              <div>
                <p className="font-display text-xl font-semibold">{t('Tudo em dia!')}</p>
                <p className="mt-1 text-[.9375rem] text-texto-suave">{t('Você não tem nada para entregar nesta semana.')}</p>
                {undated.lessons > 0 && <p className="mt-1 text-[.9375rem] text-texto-suave">{undated.lessons === 1 ? t('Você ainda tem uma lição sem data.') : t('Você ainda tem {n} lições sem data.', { n: undated.lessons })}</p>}
                {undated.tests > 0 && <p className="mt-1 text-[.9375rem] text-texto-suave">{undated.tests === 1 ? t('Você ainda tem uma prova sem data.') : t('Você ainda tem {n} provas sem data.', { n: undated.tests })}</p>}
              </div>
            </div>}
            {route.map((item, offset) => {
              const name = weekdayName(item.date);
              return item.work > 0 && <Group key={item.date.getTime()} side={left(item.tasks) + item.tests.length}
                title={offset === 0 ? t('Hoje, {day}', { day: name }) : offset === 1 ? t('Amanhã, {day}', { day: name }) : dayTitle(item.date)}>{rows(item)}</Group>;
            })}
          </>}
        </div>
        <div className="space-y-4">
          {nextTests.length > 0 && <button type="button" onClick={() => onStudy()} aria-label={[t('Estudar para {subject}', { subject: nextTests.map((test) => subjectName(test.subject)).join(', ') }), ...nextTests.map(movedText)].filter(Boolean).join('. ')}
            className={`${card} flex w-full flex-wrap items-center gap-3 py-3 text-left hover:bg-borda/30`}>
            <DaysTile days={nextTests[0].days} />
            <span className="min-w-0 flex-[1_1_7rem]">{nextTests.map((test) => <span key={test.key} className="block break-words font-semibold">{testName(test)}{movedLine(test)}</span>)}<span className="block text-sm text-texto-suave">{formatWeekdayDate(nextTests[0].date)}</span></span>
            <Chevron />
          </button>}
          <div className={`${card} divide-y divide-borda max-sm:px-4`}>
            <button type="button" onClick={() => onOpen('licoes')} className="flex min-h-12 w-full items-center justify-between gap-3 text-left font-semibold">
              <span className="py-2">{t('Ver todas as lições')}{' '}
                {/* a free week says it beside Alex */}
                {undated.lessons + undated.tests > 0 && (!free || day) && <span className="block text-sm font-normal text-texto-suave">{[
                  undated.lessons > 0 && (undated.lessons === 1 ? t('{n} lição sem data', { n: 1 }) : t('{n} lições sem data', { n: undated.lessons })),
                  undated.tests > 0 && (undated.tests === 1 ? t('{n} prova sem data', { n: 1 }) : t('{n} provas sem data', { n: undated.tests })),
                ].filter(Boolean).join(', ')}</span>}
              </span><Chevron />
            </button>
            {noticeCount > 0 && <button type="button" onClick={() => onOpen('avisos')} className="flex min-h-12 w-full items-center justify-between gap-3 text-left font-semibold">
              {noticeCount === 1 ? t('{n} aviso', { n: noticeCount }) : t('{n} avisos', { n: noticeCount })}<Chevron />
            </button>}
          </div>
        </div>
      </div>
    </section>
  );
}
