import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { CheckCircle, DaysTile, DesignPageHead } from '../../design/DesignUi';
import '../../design/supporting-pages.css';
import { validDateInput } from '../../infrastructure/storageValidation';
import type { NormalizedTask } from '../../types';
import { formatWeekdayDate, getDaysRemaining } from '../../utils/dateUtils';
import { isPlanned, looksLikeTest, useStudyStore, type TestEvent } from '../../hooks/useStudy';
import { useTasksStore } from '../../hooks/useTasks';
import { groupTasks } from '../../modules/school-hub/tasks';
import { useTaskClock } from '../Agenda/Agenda';
import { movedText, upcomingTests } from '../Home/route';
import { styleSummary } from '../Teachers/TeacherProfiles';
import { locale, t } from '../../i18n';

const input = 'min-h-12 w-full rounded-xl border border-borda bg-card px-3 py-2 text-sm text-texto placeholder:text-texto-suave';
const toDateInput = (d: Date | null) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');
const parseDate = (s: string) => (s ? new Date(`${s}T23:59`) : null);

/** Provas marcadas: data, contagem regressiva, lista de conteúdos e o estilo do professor. */
export interface TestPrepViewProps {
  suggestions: readonly NormalizedTask[];
  editing: TestEvent | null;
  teachers: string[];
  tests: readonly TestEvent[];
  onCreate: () => void;
  onPlan: (task: NormalizedTask) => void;
  onDone: (test: TestEvent | null) => void;
  renderCard: (test: TestEvent) => ReactNode;
}

/** The plan a found test starts from. */
const fromTask = (task: NormalizedTask): TestEvent => ({
  id: crypto.randomUUID(),
  subject: task.courseName,
  teacher: task.teacherName,
  date: toDateInput(task.dueDate),
  topics: [],
  sourceTaskId: task.id,
});

export function TestPrep({ tasks, teachers, view: View = TestPrepView }: {
  tasks: NormalizedTask[];
  teachers: string[];
  view?: ComponentType<TestPrepViewProps>;
}) {
  const tests = useStudyStore((s) => s.tests);
  const saveTest = useStudyStore((s) => s.saveTest);
  const completedIds = useTasksStore((s) => s.completedIds);
  const now = useTaskClock(tasks); // Also redraws the days left when the page stays open past midnight.
  const { urgent, week, later } = groupTasks(tasks, completedIds, now);
  const suggestions = [...urgent, ...week, ...later].filter((task) => looksLikeTest(task) && !isPlanned(task, tests, now) && (task.daysRemaining ?? 0) >= 0);
  const upcoming = upcomingTests(tests, [...urgent, ...week, ...later], now);
  const note = (test: TestEvent) => upcoming.filter((item) => item.key === test.id).map(movedText)[0] || undefined;
  // "Planejar", on Início, comes here with the form of that test already open.
  const [editing, setEditing] = useState<TestEvent | null>(() => {
    const wanted = suggestions.find((task) => task.id === useStudyStore.getState().planId);
    return wanted ? fromTask(wanted) : null;
  });
  const sorted = [...tests].sort((a, b) => a.date.localeCompare(b.date));

  return <View
    suggestions={suggestions} editing={editing} teachers={teachers} tests={sorted}
    onCreate={() => setEditing((open) => open && !open.subject ? open : { id: crypto.randomUUID(), subject: '', teacher: '', date: '', topics: [] })} // a second tap keeps what was typed
    onPlan={(task) => setEditing(fromTask(task))}
    onDone={(test) => { if (test) saveTest(test); setEditing(null); }}
    renderCard={(test) => <TestCard key={test.id} test={test} note={note(test)} onEdit={() => setEditing(test)} />}
  />;
}

export function TestPrepView({ suggestions, editing, teachers, tests, onCreate, onPlan, onDone, renderCard }: TestPrepViewProps) {
  const create = useRef<HTMLButtonElement>(null);
  // Tests found in the lessons count as tests: one list, nearest first, undated ones at the end.
  const today = toDateInput(new Date());
  const rows = [
    ...tests.map((test) => ({ date: test.date < today ? `99${test.date}` : test.date, card: renderCard(test) })), // past ones go last
    ...suggestions.map((task) => ({ date: toDateInput(task.dueDate) || '9999', card: <FoundTest key={task.id} task={task} onPlan={() => onPlan(task)} /> })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <DesignPageHead eyebrow={t('Provas')} title={t('Próximas provas')} action={
        <button ref={create} id="new-test" type="button" onClick={onCreate}
          className="lp-supporting-button">
          {t('Marcar prova')}
        </button>
      }>
        {t('Liste o que cai, marque o que já estudou e veja as dicas que você anotou sobre cada professor.')}
      </DesignPageHead>

      {editing && <TestForm key={editing.id} test={editing} teachers={teachers}
        onDone={(test) => { onDone(test); create.current?.focus(); }} />}

      {rows.length === 0 && !editing ? (
        <p className="text-center text-texto-suave py-8">{t('Nenhuma prova marcada ainda.')}</p>
      ) : (
        rows.map((row) => row.card)
      )}
    </div>
  );
}

/** A test found in a lesson or notice, not planned yet. */
function FoundTest({ task, onPlan }: { task: NormalizedTask; onPlan: () => void }) {
  const days = getDaysRemaining(task.dueDate);
  return (
    <article className="flex flex-wrap items-center gap-3 rounded-card border border-borda bg-card p-3 sm:px-5">
      {days !== null && <DaysTile days={days} />}
      <div className="min-w-0 flex-1 basis-40">
        <h2 className="break-words font-semibold text-texto">{t('Prova de {subject}', { subject: task.courseName })}</h2>
        <p className="text-sm text-texto-suave">{task.dueDate ? formatWeekdayDate(task.dueDate) : t('Sem data')}</p>
        <p className="break-words text-sm text-texto-suave">{task.fromAnnouncement ? t('Encontrada num aviso do professor.') : task.title}</p>
      </div>
      <button type="button" onClick={onPlan} aria-label={t('Planejar') + ': ' + task.courseName} className="ml-auto min-h-11 shrink-0 px-2 text-sm font-bold text-primaria hover:underline">
        {t('Planejar')}
      </button>
    </article>
  );
}

function TestForm({ test, teachers, onDone }: { test: TestEvent; teachers: string[]; onDone: (t: TestEvent | null) => void }) {
  const [draft, setDraft] = useState(test);
  const [error, setError] = useState('');
  const today = toDateInput(new Date());
  const lastDay = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`.replace('-02-29', '-02-28'); // a year ahead: anything later is a slip of the finger
  const [topics, setTopics] = useState(test.topics.map((topic) => topic.text).join('\n'));
  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // The form opens above the list: bring it into view whole, with "Salvar", and let the keyboard go on from its title.
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    form.current?.scrollIntoView({ block: 'start' });
  }, []);

  return (
    <form
      ref={form}
      className="lp-design-card space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.subject.trim() || !validDateInput(draft.date)) { setError(t('Informe matéria e data válidas.')); return; }
        // The card below stays usable while the form is open, so the ticks come from the saved test.
        const saved = useStudyStore.getState().tests.find((item) => item.id === test.id) ?? test;
        const done = new Map(saved.topics.map((topic) => [topic.text, topic.done]));
        const list = topics.split('\n').map((s) => s.trim()).filter(Boolean);
        onDone({ ...draft, subject: draft.subject.trim(), topics: list.map((text) => ({ text, done: done.get(text) ?? false })) });
      }}
    >
      <h2 ref={title} tabIndex={-1} className="break-words text-lg font-semibold text-texto outline-none">{test.subject ? t('O que cai na prova de {subject}', { subject: test.subject }) : t('Marcar prova')}</h2>
      <>{error && <p role="alert">{error}</p>}</>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="min-w-0 text-xs text-texto-suave space-y-1 block">
          <span>{t('Matéria')}</span>
          <input required maxLength={200} value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} className={input} />
        </label>
        <label className="min-w-0 text-xs text-texto-suave space-y-1 block">
          <span>{t('Professor')}</span>
          <input list="teachers" maxLength={200} value={draft.teacher} onChange={(e) => setDraft({ ...draft, teacher: e.target.value })} className={input} />
          <datalist id="teachers">{teachers.map((name) => <option key={name} value={name} />)}</datalist>
        </label>
        <label className="min-w-0 text-xs text-texto-suave space-y-1 block">
          <span>{t('Data')}</span>
          <input required type="date" min={test.date && test.date < today ? undefined : today} max={test.date > lastDay ? undefined : lastDay} value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className={input} />
        </label>
      </div>
      <label className="min-w-0 text-xs text-texto-suave space-y-1 block">
        <span>{t('Conteúdos (um por linha)')}</span>
        <textarea maxLength={10_000} value={topics} onChange={(e) => setTopics(e.target.value)} rows={5} placeholder={t('Equação do 2º grau\nBhaskara\nGráfico da parábola')} className={`${input} resize-y`} />
      </label>
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={() => onDone(null)} className="min-h-11 text-sm text-texto-suave px-4 py-2">{t('Cancelar')}</button>
        <button className="lp-supporting-button">{t('Salvar')}</button>
      </div>
    </form>
  );
}

/** A prova como cartão de embarque: dados à esquerda, canhoto picotado com os dias que faltam à direita. */
function TestCard({ test, note, onEdit }: { test: TestEvent; note?: string; onEdit: () => void }) {
  const saveTest = useStudyStore((s) => s.saveTest);
  const removeTest = useStudyStore((s) => s.removeTest);
  const style = useStudyStore((s) => s.teacherStyles[test.teacher]);
  return <TestCardView test={test} note={note} tips={styleSummary(style)} onEdit={onEdit}
    onToggleTopic={(index) => saveTest({ ...test, topics: test.topics.map((topic, i) => i === index ? { ...topic, done: !topic.done } : topic) })}
    onRemove={() => {
      if (!window.confirm(t('Apagar esta prova?'))) return;
      removeTest(test.id);
      document.getElementById('new-test')?.focus(); // the button that had the focus is gone
    }} />;
}

function TestCardView({ test, note, tips, onEdit, onToggleTopic, onRemove }: {
  test: TestEvent;
  note?: string;
  tips: string[];
  onEdit: () => void;
  onToggleTopic: (index: number) => void;
  onRemove: () => void;
}) {
  const days = getDaysRemaining(parseDate(test.date));
  const past = days !== null && days < 0;
  const close = days !== null && days >= 0 && days <= 3;
  const done = test.topics.filter((topic) => topic.done).length;
  const pct = test.topics.length ? Math.round((done / test.topics.length) * 100) : 0;
  const when = test.date ? new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: test.date.startsWith(String(new Date().getFullYear())) ? undefined : 'numeric' }).format(parseDate(test.date)!) : '';

  return (
    <article className={`flex flex-col overflow-hidden rounded-card border border-borda bg-card shadow-card sm:flex-row ${past ? 'opacity-60' : ''}`}>
      <div className="flex-1 p-5 space-y-4 min-w-0">
        <div>
          <h2 className="break-words text-xl font-semibold text-texto">{test.subject}</h2>
          <p className="break-words text-[.84375rem] text-texto-suave first-letter:uppercase">
            {test.teacher ? t('{when}, com {teacher}', { when, teacher: test.teacher }) : when}
          </p>
          {note && <p className="text-sm font-semibold text-texto">{note}</p>}
        </div>

        {test.topics.length > 0 && (
          <div className="space-y-2.5">
            <ul className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              {test.topics.map((topic, i) => (
                <li key={i}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-texto">
                    <CheckCircle checked={topic.done} onChange={() => onToggleTopic(i)} />
                    <span className={`min-w-0 break-words ${topic.done ? 'line-through text-texto-suave' : ''}`}>{topic.text}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-blue-100 dark:bg-blue-950" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('Conteúdos estudados')}>
                <div className="h-full rounded-full bg-primaria motion-safe:transition-[width] motion-safe:duration-500 dark:bg-blue-400" style={{ width: `${pct}%` }} />
              </div>
              <span className="text-[.78125rem] text-texto-suave tabular-nums">{t('{done} de {total} estudados', { done, total: test.topics.length })}</span>
            </div>
          </div>
        )}

        {tips.length > 0 && (
          <div className="space-y-0.5 border-l-2 border-[#f26b1d] pl-3 text-[.84375rem] text-texto-suave">
            {tips.map((tip) => <p key={tip}>{tip}</p>)}
          </div>
        )}

        <div className="flex gap-4 text-[.84375rem]">
          <button onClick={onEdit} className="min-h-11 font-semibold text-primaria hover:underline">{t('Editar')}</button>
          <button onClick={onRemove} className="min-h-11 text-texto-suave hover:text-urgente">{t('Apagar')}</button>
        </div>
      </div>

      <div className={`flex items-center justify-center gap-2 border-t border-dashed border-borda px-5 py-4 sm:w-32 sm:flex-col sm:gap-0 sm:border-l sm:border-t-0 ${close ? 'bg-[#ffe6d5]/60 dark:bg-[#452c3e]' : 'bg-fundo'}`}>
        {past ? (
          <p className="text-[.8125rem] text-texto-suave">{t('Já foi')}</p>
        ) : days === 0 ? (
          <p className="font-display text-2xl font-bold text-urgente dark:text-[#ffc0c3]">{t('Hoje')}</p>
        ) : (
          <>
            <span className={`text-[2.75rem] font-semibold leading-none tabular-nums ${close ? 'text-urgente dark:text-[#ffc0c3]' : 'text-texto'}`}>{days}</span>
            <span className="text-[.8125rem] text-texto-suave">{days === 1 ? t('dia') : t('dias')}</span>
          </>
        )}
      </div>
    </article>
  );
}
