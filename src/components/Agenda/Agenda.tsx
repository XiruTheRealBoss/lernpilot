import { useEffect, useId, useState, type ComponentType, type ReactNode } from 'react';
import type { NormalizedTask } from '../../types';
import { applyFilters, useTasksStore } from '../../hooks/useTasks';
import { looksLikeTest } from '../../hooks/useStudy';
import { groupTasks, refreshTaskTimes } from '../../modules/school-hub/tasks';
import { formatDueDate, formatShortDate, getWeekdayName } from '../../utils/dateUtils';
import { locale, t } from '../../i18n';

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
  const completedIds = useTasksStore((state) => state.completedIds);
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
          className="flex min-h-12 w-full items-center gap-3 px-2 text-left">
          <span aria-hidden="true" className={`text-texto-suave transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
          <span className={`font-display text-[17px] font-semibold ${urgent ? 'text-urgente' : 'text-texto'}`}>{label}</span>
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
  const time = `${task.dueDate.getHours()}h${String(task.dueDate.getMinutes()).padStart(2, '0')}`;
  if (task.urgency === 'overdue') return task.daysRemaining === 0 ? t('Prazo encerrado hoje') : `${formatShortDate(task.dueDate)}, ${time}`;
  if (task.daysRemaining === 0) return t('Hoje, {time}', { time });
  if (task.daysRemaining === 1) return t('Amanhã, {time}', { time });
  return new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'numeric' }).format(task.dueDate);
}

export function TaskRow({ task, done, accent }: { task: NormalizedTask; done: boolean; accent?: string }) {
  const isCompleted = useTasksStore((state) => state.isCompleted(task.id));
  const toggleCompleted = useTasksStore((state) => state.toggleCompleted);
  const note = useTasksStore((state) => state.notes[task.id] ?? '');
  const setNote = useTasksStore((state) => state.setNote);
  return (
    <TaskRowView task={task} done={done} accent={accent} isCompleted={isCompleted} note={note}
      onToggle={() => toggleCompleted(task.id)} onNoteChange={(value) => setNote(task.id, value)} />
  );
}

export interface TaskRowViewProps {
  task: NormalizedTask;
  done: boolean;
  accent?: string;
  isCompleted: boolean;
  note: string;
  onToggle: () => void;
  onNoteChange: (value: string) => void;
}

export function TaskRowView({ task, done, accent, isCompleted, note, onToggle, onNoteChange }: TaskRowViewProps) {
  const [open, setOpen] = useState(Boolean(note));
  const detailsId = useId();
  // A notice about a test is not homework to tick off. Once it is late the box returns, so it can be cleared.
  const examNotice = task.fromAnnouncement && !done && !isCompleted && task.urgency !== 'overdue'
    && looksLikeTest(task) && !/exerc|lista|li[çc][ãa]o|atividade|trabalho|entreg|estud|revis|resum|resolv|traz/i.test(task.title);
  return (
    <li className="pl-2 sm:pl-7">
      <div className="flex items-start gap-1">
        {examNotice ? <span className="grid min-h-11 w-11 shrink-0 place-items-center text-xs font-bold text-primaria">{t('Prova')}</span>
          : <label className="grid min-h-11 w-11 shrink-0 cursor-pointer place-items-center">
          <input type="checkbox" checked={isCompleted || task.status === 'entregue'} disabled={task.status === 'entregue'}
            onChange={onToggle} aria-label={t('Marcar "{title}" como feita', { title: task.title })}
            className="h-5 w-5 cursor-pointer accent-primaria disabled:cursor-default disabled:opacity-60" />
        </label>}
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls={detailsId}
          aria-label={t('Detalhes de "{title}"', { title: task.title })} className="min-h-11 min-w-0 flex-1 py-2.5 text-left">
          <span className={`block break-words leading-snug ${done ? 'line-through text-texto-suave' : 'text-texto'}`}>{task.title}</span>
          <span className="mt-0.5 block break-words text-sm text-texto-suave">
            {accent && <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: accent }} />}
            {task.courseName} · <span className={done ? 'text-ok' : task.urgency === 'overdue' || task.urgency === 'today' ? 'text-urgente' : ''}>{whenLabel(task)}</span>
          </span>
        </button>
        <span aria-hidden="true" className={`self-center px-2 text-texto-suave transition-transform ${open ? 'rotate-90' : ''}`}>›</span>
      </div>
      <div id={detailsId} hidden={!open} className="space-y-3 pb-4 pl-12 pr-2 text-sm">
        {task.dueDate && <p className="text-texto-suave">{t('Entrega: {date}', { date: formatDueDate(task.dueDate) })}</p>}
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
              <li key={task.id} className="break-words text-xs text-texto">{task.title}<span className="block text-texto-suave">{task.courseName}</span></li>
            ))}</ul>}
          </div>
        ))}
      </div>
    </section>
  );
}
