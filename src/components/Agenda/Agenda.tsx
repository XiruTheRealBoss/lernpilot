import { useEffect, useId, useState, type ComponentType, type MouseEvent, type ReactNode } from 'react';
import type { NormalizedTask } from '../../types';
import { applyFilters, holdPlaces, justMoved, useListedIds, useTasksStore } from '../../hooks/useTasks';
import { afterMotion } from '../../design/motion';
import { looksLikeTest } from '../../hooks/useStudy';
import { groupTasks, refreshTaskTimes } from '../../modules/school-hub/tasks';
import { formatDueDate, formatShortDate, formatTime, formatWeekdayDate, getWeekdayName } from '../../utils/dateUtils';
import { CheckCircle, Chevron } from '../../design/DesignUi';
import { locale, t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';

interface AgendaProps {
  tasks: NormalizedTask[];
  loading: boolean;
}

interface Bucket {
  key: string;
  label: string;
  tasks: NormalizedTask[];
  openByDefault: boolean;
  urgent?: boolean;
}

/** The presentation refines the shared, exhaustive groups; it does not invent deadline rules. */
function agendaBuckets(tasks: NormalizedTask[], completedIds: string[], now: Date): Bucket[] {
  const groups = groupTasks(tasks, completedIds, now);
  return [
    { key: 'atrasadas', label: t('Atrasadas'), tasks: groups.urgent.filter((task) => task.urgency === 'overdue'), openByDefault: true, urgent: true },
    { key: 'hoje', label: t('Hoje'), tasks: groups.urgent.filter((task) => task.urgency === 'today'), openByDefault: true },
    { key: 'amanha', label: t('Amanhã'), tasks: groups.week.filter((task) => task.daysRemaining === 1), openByDefault: true },
    { key: 'semana', label: t('Esta semana'), tasks: groups.week.filter((task) => task.daysRemaining !== 1), openByDefault: true },
    { key: 'depois', label: t('Mais tarde'), tasks: groups.later.filter((task) => task.dueDate), openByDefault: false },
    { key: 'semdata', label: t('Sem data'), tasks: groups.later.filter((task) => !task.dueDate), openByDefault: false },
    { key: 'feitas', label: t('Feitas'), tasks: groups.done, openByDefault: false },
  ].filter((bucket) => bucket.tasks.length > 0);
}

/** Editorial agenda from main, backed by the isolated Phase-1 stores and timing rules. */
export function useTaskClock(tasks: NormalizedTask[]): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const refresh = () => setNow(new Date());
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    const nextDeadline = tasks.reduce((next, task) => {
      const deadline = task.dueDate?.getTime();
      return deadline !== undefined && deadline >= now.getTime() ? Math.min(next, deadline + 1) : next;
    }, midnight.getTime());
    const timer = window.setTimeout(refresh, Math.max(1, Math.min(60_000, nextDeadline - Date.now())));
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [tasks, now]);

  return now;
}

export function Agenda({ tasks, loading }: AgendaProps) {
  const filters = useTasksStore((state) => state.filters);
  const viewMode = useTasksStore((state) => state.viewMode);
  const completedIds = useListedIds();
  const now = useTaskClock(tasks);

  // Recalculate before filtering: a deadline can expire while the overdue filter is selected.
  const visible = applyFilters(refreshTaskTimes(tasks, now), filters);
  const buckets = agendaBuckets(visible, completedIds, now);
  const overdueCount = buckets.find((bucket) => bucket.key === 'atrasadas')?.tasks.length ?? 0;
  const todayCount = buckets.find((bucket) => bucket.key === 'hoje')?.tasks.length ?? 0;

  if (loading) return <p role="status" className="py-10 text-texto-suave">{t('Carregando a agenda…')}</p>;

  return (
    <section aria-label={t('Agenda de demonstração')} className="mx-auto w-full max-w-4xl rounded-card border border-borda bg-card px-3 py-4 sm:px-5">
      <h1 className="font-display text-3xl font-semibold text-texto">{t('Agenda')}</h1>
      <p className="mb-5 mt-2 text-sm text-texto-suave">
        {overdueCount === 1 ? t('{n} atrasada', { n: overdueCount }) : t('{n} atrasadas', { n: overdueCount })} · {t('{n} para hoje', { n: todayCount })}
        <span className="block mt-1">{t('Somente lições fictícias. Abra uma lição para escrever sua anotação.')}</span>
      </p>
      {viewMode === 'calendario' && <WeekCalendar tasks={visible} now={now} />}
      {buckets.length === 0 ? <p className="py-8 text-texto-suave">{t('Nenhuma lição encontrada.')}</p> : (
        <div className="divide-y divide-borda border-y border-borda">
          {buckets.map((bucket) => (
            <Section key={bucket.key} label={bucket.label} count={bucket.tasks.length} urgent={bucket.urgent} defaultOpen={bucket.openByDefault}>
              {bucket.tasks.map((task) => <TaskRow key={task.id} task={task} done={bucket.key === 'feitas'} />)}
            </Section>
          ))}
        </div>
      )}
    </section>
  );
}

export function Section({ label, count, urgent, defaultOpen, children }: {
  label: string; count: number; urgent?: boolean; defaultOpen: boolean; children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();
  return (
    <section>
      <h2>
        <button type="button" aria-label={`${label} ${count}`} aria-expanded={open} aria-controls={contentId} onClick={() => setOpen((value) => !value)}
          className="flex min-h-12 w-full items-center gap-1 pr-2 text-left">
          {/* over the circles of the rows below, and the title over their text */}
          <span className="grid w-[max(44px,2rem)] shrink-0 place-items-center"><Chevron open={open} /></span>
          <span className={`font-display text-[1.0625rem] font-semibold ${urgent ? 'text-urgente' : 'text-texto'}`}>{label}</span>
          <span className="ml-auto text-sm text-texto-suave tabular-nums">{count}</span>
        </button>
      </h2>
      <ul id={contentId} hidden={!open} className="pb-2">{children}</ul>
    </section>
  );
}

function whenLabel(task: NormalizedTask): string {
  if (task.status === 'entregue') return t('Entregue');
  if (!task.dueDate) return t('Sem data');
  const time = formatTime(task.dueDate);
  if (task.urgency === 'overdue') return task.daysRemaining === 0 ? t('Prazo encerrado hoje') : `${formatShortDate(task.dueDate)}, ${time}`;
  const wholeDay = task.fromAnnouncement && looksLikeTest(task); // the notice says the day of the test, not its time
  if (task.daysRemaining === 0) return wholeDay ? t('Hoje') : t('Hoje, {time}', { time });
  if (task.daysRemaining === 1) return wholeDay ? t('Amanhã') : t('Amanhã, {time}', { time });
  return new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'numeric' }).format(task.dueDate);
}

/** The second tap of a double tap would untick the lesson. The keyboard has no such taps (detail 0). */
let lastTap = { timeStamp: 0, clientX: 0, clientY: 0 };
const dropSecondTap = (e: MouseEvent) => {
  if (!e.detail) return;
  if (justMoved(e.timeStamp)) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  holdPlaces();
  const { timeStamp, clientX, clientY } = e;
  const gap = timeStamp - lastTap.timeStamp;
  const sameSpot = Math.hypot(clientX - lastTap.clientX, clientY - lastTap.clientY) < 22;
  lastTap = { timeStamp, clientX, clientY };
  if (!sameSpot || gap < 20 || gap > 500) return; // under 20 ms it is the same tap, passed on from the label to its box
  e.preventDefault();
  e.stopPropagation();
};

export function TaskRow({ task, done, accent, when, mark, action, onToggle }: Pick<TaskRowViewProps, 'task' | 'done' | 'accent' | 'when' | 'mark' | 'action'> & { onToggle?: (taskId: string) => void }) {
  const isCompleted = useTasksStore((state) => state.isCompleted(task.id));
  const toggleCompleted = useTasksStore((state) => state.toggleCompleted);
  const note = useTasksStore((state) => state.notes[task.id] ?? '');
  const setNote = useTasksStore((state) => state.setNote);
  return (
    <TaskRowView task={task} done={done} accent={accent} when={when} mark={mark} action={action} isCompleted={isCompleted} note={note}
      onToggle={() => (onToggle ?? toggleCompleted)(task.id)} onNoteChange={(value) => setNote(task.id, value)} />
  );
}

export interface TaskRowViewProps {
  task: NormalizedTask;
  done: boolean;
  accent?: string;
  /** In place of the day and time, where a heading already says the day. Empty shows nothing. */
  when?: string;
  /** Stands in the place of the checkbox. */
  mark?: ReactNode;
  /** A second button before the chevron. The rest of the row still opens the details. */
  action?: ReactNode;
  isCompleted: boolean;
  note: string;
  onToggle: () => void;
  onNoteChange: (value: string) => void;
}

export function TaskRowView({ task, done, accent, when = whenLabel(task), mark, action, isCompleted, note, onToggle, onNoteChange }: TaskRowViewProps) {
  const [open, setOpen] = useState(Boolean(note));
  const detailsId = useId();
  const test = looksLikeTest(task);
  // The teacher's sentence is long and may say "sexta" or "amanhã" from another day: it stays in the details.
  const name = test && task.fromAnnouncement ? t('Prova de {subject}', { subject: subjectName(task.courseName) }) : task.title;
  const toggleOpen = (e: MouseEvent<HTMLElement>) => {
    const row = e.currentTarget.closest('li');
    setOpen(!open);
    if (!open) afterMotion(row, () => row?.scrollIntoView?.({ block: 'nearest' })); // The menu at the bottom would hide what opened.
  };
  // A notice about a test is not homework to tick off. Once it is late the box returns, so it can be cleared.
  const examNotice = task.fromAnnouncement && !done && !isCompleted && task.urgency !== 'overdue' && test;
  return (
    <li data-task={task.id} className="scroll-my-20">
      <div className="relative flex items-center gap-1">
        {mark || examNotice ? <span className="grid min-h-11 w-[max(44px,2rem)] shrink-0 place-items-center text-xs font-bold text-primaria">{mark ?? <><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="#f26b1d" fillRule="evenodd"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 4.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z" /></svg><span className="sr-only">{t('Prova')}</span></>}</span>
          : <label onClickCapture={dropSecondTap} className="grid min-h-11 w-[max(44px,2rem)] shrink-0 cursor-pointer place-items-center">
          <CheckCircle checked={isCompleted || task.status === 'entregue'} disabled={task.status === 'entregue'}
            onChange={onToggle} aria-label={t('Marcar "{title}" como feita', { title: task.title })} />
        </label>}
        {/* the action goes under the text when that would get less than 160px or a broken word */}
        <div className="flex min-w-0 flex-1 flex-wrap items-center">
          <button type="button" onClick={toggleOpen} aria-expanded={open} aria-controls={detailsId}
            aria-label={t('Detalhes de "{title}"', { title: name })} className={`flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2.5 pr-[min(.5rem,2vw)] text-left ${action ? 'basis-[min-content] after:absolute after:inset-y-0 after:left-12 after:right-0' : 'flex-wrap'}`}>
            <span className={`${action ? 'min-w-[160px]' : 'min-w-0 basis-32'} flex-1`}>
              <span className={`block break-words leading-snug ${done || isCompleted ? 'line-through text-texto-suave' : 'text-texto'}`}>{name}</span>
              <span className="mt-0.5 block break-words text-sm text-texto-suave">
                {accent && <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full dark:brightness-[1.8]" style={{ background: accent }} />}
                {subjectName(task.courseName)}{when && <> · <span className={done ? 'text-ok' : isCompleted ? '' : task.urgency === 'overdue' ? 'text-urgente' : ''}>{when}</span></>}
              </span>
            </span>
            {!action && <Chevron open={open} className="ml-auto" />}
          </button>
          {action && <span className="relative z-[1]">{action}</span>}
        </div>
        {action && <Chevron open={open} className="mr-2" />}
      </div>
      <div id={detailsId} hidden={!open} className="space-y-3 pb-4 pl-12 pr-2 text-sm">
        {task.dueDate && <p className="text-texto-suave">{test ? formatWeekdayDate(task.dueDate) : t('Entrega: {date}', { date: formatDueDate(task.dueDate) })}</p>}
        {task.teacherName && <p className="text-texto-suave">{task.teacherName}</p>}
        {task.fromAnnouncement && <p className="text-texto-suave">{t('Encontrada num aviso do professor.')}</p>}
        {task.description && <p className="whitespace-pre-wrap break-words leading-relaxed text-texto">{task.description}</p>}
        {task.materials.length > 0 && <ul className="space-y-1">{task.materials.map((material, index) => (
          <li key={`${material.url}-${index}`} className="break-words text-primaria">{material.title}</li>
        ))}</ul>}
        <label className="block text-texto-suave">{t('Anotação')}
          <textarea value={note} onChange={(event) => onNoteChange(event.target.value)} rows={2}
            aria-label={t('Anotação de "{title}"', { title: task.title })} maxLength={10_000}
            className="mt-1 w-full resize-y rounded-lg border border-borda bg-card p-2 text-texto" />
        </label>
        <p className="text-xs text-texto-suave">{t('Acesso ao Classroom desativado na demonstração.')}</p>
      </div>
    </li>
  );
}

export interface WeekCalendarViewProps {
  days: { id: string; weekday: string; dateLabel: string; tasks: NormalizedTask[] }[];
}

export function WeekCalendar({ tasks, now, view: View = WeekCalendarView }: {
  tasks: NormalizedTask[];
  now: Date;
  view?: ComponentType<WeekCalendarViewProps>;
}) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + index);
    return {
      id: date.toISOString(),
      weekday: getWeekdayName(date),
      dateLabel: formatShortDate(date),
      tasks: tasks.filter(task => task.dueDate?.toDateString() === date.toDateString()),
    };
  });
  return <View days={days} />;
}

export function WeekCalendarView({ days }: WeekCalendarViewProps) {
  return (
    <section aria-label={t('Calendário semanal')} className="mb-6">
      <h2 className="mb-2 font-display text-xl text-texto">{t('Calendário semanal')}</h2>
      <p className="mb-3 text-sm text-texto-suave">{t('O calendário mostra sete dias. A lista completa abaixo inclui todas as lições.')}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {days.map(({ id, weekday, dateLabel, tasks }) => (
          <div key={id} className="min-w-0 rounded-card border border-borda bg-card p-3">
            <h3 className="font-display text-sm font-semibold text-texto">{weekday}</h3>
            <p className="mb-2 text-xs text-texto-suave">{dateLabel}</p>
            {tasks.length === 0 ? <p className="text-xs text-texto-suave">{t('Sem lições')}</p> : <ul className="space-y-2">{tasks.map((task) => (
              <li key={task.id} className="break-words text-xs text-texto">{task.title}<span className="block text-texto-suave">{subjectName(task.courseName)}</span></li>
            ))}</ul>}
          </div>
        ))}
      </div>
    </section>
  );
}
