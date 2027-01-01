import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { CheckCircle, DaysTile, DesignPageHead } from '../../design/DesignUi';
import '../../design/supporting-pages.css';
import { validDateInput } from '../../infrastructure/storageValidation';
import type { NormalizedTask } from '../../types';
import { coveredIn } from '../../utils/announcementParser';
import { formatWeekdayDate, getDaysRemaining } from '../../utils/dateUtils';
import { isPlanned, looksLikeTest, useStudyStore, type TestEvent } from '../../hooks/useStudy';
import { useTasksStore } from '../../hooks/useTasks';
import { groupTasks } from '../../modules/school-hub/tasks';
import { useTaskClock } from '../Agenda/Agenda';
import { movedText, upcomingTests } from '../Home/route';
import { styleSummary } from '../Teachers/TeacherProfiles';
import { locale, t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';

const input = 'min-h-12 w-full rounded-xl border border-borda bg-card px-3 py-2 text-sm text-texto placeholder:text-texto-suave/80';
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
  topics: coveredIn(task.description).map((text) => ({ text, done: false })),
  sourceTaskId: task.id,
});

/** The form half filled in, for whoever goes to another page and comes back. */
let kept: { test: TestEvent; topics: string } | null = null;
/** True when nothing typed would be lost, or the student agreed to lose it. */
const discard = () => {
  if (kept && !window.confirm(t('Descartar o que você escreveu?'))) return false;
  kept = null;
  return true;
};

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
    return kept?.test ?? (wanted ? fromTask(wanted) : null);
  });
  const edit = (test: TestEvent) => { if (discard()) setEditing(test); };
  // a plan half written for another test is not thrown away without asking
  useEffect(() => {
    const wanted = suggestions.find((task) => task.id === useStudyStore.getState().planId);
    if (wanted && kept && kept.test.sourceTaskId !== wanted.id) edit(fromTask(wanted));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on arrival
  }, []);
  const [savedId, setSavedId] = useState<string | null>(null);
  // A test far ahead goes to the end of the list: show where it went.
  useEffect(() => {
    const card = savedId && document.getElementById(savedId);
    if (!card) return;
    card.scrollIntoView?.({ block: 'center' });
    card.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [savedId]);
  const sorted = [...tests].sort((a, b) => a.date.localeCompare(b.date));

  return <View
    suggestions={suggestions} editing={editing} teachers={teachers} tests={sorted}
    onCreate={() => {
      const blank = editing && !editing.sourceTaskId && !tests.some((test) => test.id === editing.id);
      if (!blank) edit({ id: crypto.randomUUID(), subject: '', teacher: '', date: '', topics: [] }); // a second tap keeps what was typed
    }}
    onPlan={(task) => edit(fromTask(task))}
    onDone={(test) => {
      if (test) saveTest(test);
      else if (!discard()) return;
      kept = null;
      setEditing(null);
      setSavedId(test?.id ?? null);
      document.getElementById('new-test')?.focus(); // the form had the focus and is gone
    }}
    renderCard={(test) => <TestCard key={test.id} test={test} note={note(test)} saved={test.id === savedId} onEdit={() => edit(test)} />}
  />;
}

export function TestPrepView({ suggestions, editing, teachers, tests, onCreate, onPlan, onDone, renderCard }: TestPrepViewProps) {
  // Tests found in the lessons count as tests: one list, nearest first, undated ones at the end.
  const today = toDateInput(new Date());
  const rows = [
    ...tests.map((test) => ({ date: test.date < today ? `99${test.date}` : test.date, card: renderCard(test) })), // past ones go last
    ...suggestions.map((task) => ({ date: toDateInput(task.dueDate) || '9999', card: <FoundTest key={task.id} task={task} onPlan={() => onPlan(task)} /> })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <DesignPageHead eyebrow={t('Provas')} title={t('Próximas provas')} action={
        <button id="new-test" type="button" onClick={onCreate}
          className="lp-supporting-button">
          {t('Marcar prova')}
        </button>
      }>
        {t('Liste o que cai, marque o que já estudou e veja as dicas que você anotou sobre cada professor.')}
      </DesignPageHead>

      {editing && <TestForm key={editing.id} test={editing} teachers={teachers}
        onDone={onDone} />}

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
  const covered = coveredIn(task.description).join(', ');
  return (
    <article className="flex flex-wrap items-center gap-3 rounded-card border border-borda bg-card p-3 sm:px-5">
      {days !== null && <DaysTile days={days} />}
      <div className="min-w-0 flex-1 basis-40">
        <h2 className="break-words font-semibold text-texto">{t('Prova de {subject}', { subject: task.courseName })}</h2>
        {covered && <p className="break-words text-sm text-texto">{t('Cai: {topics}', { topics: covered })}</p>}
        <p className="text-sm text-texto-suave">{task.dueDate ? formatWeekdayDate(task.dueDate) : t('Sem data')}</p>
        <p className="break-words text-sm text-texto-suave">{task.fromAnnouncement ? t('Encontrada num aviso do professor.') : task.title}</p>
      </div>
      <button type="button" onClick={onPlan} aria-label={t('Planejar') + ': ' + subjectName(task.courseName)} className="ml-auto min-h-11 shrink-0 px-2 text-sm font-bold text-primaria hover:underline">
        {t('Planejar')}
      </button>
    </article>
  );
}

function TestForm({ test, teachers, onDone }: { test: TestEvent; teachers: string[]; onDone: (t: TestEvent | null) => void }) {
  const { tests } = useStudyStore.getState();
  const [draft, setDraft] = useState(test);
  const [error, setError] = useState('');
  const today = toDateInput(new Date());
  const lastDay = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`.replace('-02-29', '-02-28'); // a year ahead: anything later is a slip of the finger
  const listed = test.topics.map((topic) => topic.text).join('\n');
  const [topics, setTopics] = useState(kept?.test.id === test.id ? kept.topics : listed);
  const [restored] = useState(kept?.test.id === test.id); // what came back is still not saved
  const dirty = restored || draft !== test || topics !== listed;
  useEffect(() => {
    if (!dirty) return;
    kept = { test: draft, topics };
    const warn = (e: BeforeUnloadEvent) => e.preventDefault(); // a reload would lose it
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draft, topics, dirty]);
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
        const typed = draft.subject.trim();
        const subject = typed === subjectName(test.subject) ? test.subject : typed; // the school's name is kept, the translation is only shown
        if (!subject) { setError(t('Digite a matéria da prova.')); return; }
        if (!validDateInput(draft.date)) { setError(t('Escolha uma data válida para a prova.')); return; }
        const twin = tests.some((item) => item.id !== test.id && item.date === draft.date && subjectName(item.subject).toLowerCase() === subjectName(subject).toLowerCase());
        if (twin && !window.confirm(t('Você já marcou uma prova de {subject} neste dia. Salvar outra?', { subject }))) return;
        // The card below stays usable while the form is open, so the ticks come from the saved test.
        const saved = useStudyStore.getState().tests.find((item) => item.id === test.id) ?? test;
        const done = new Map(saved.topics.map((topic) => [topic.text, topic.done]));
        const list = topics.split('\n').map((s) => s.trim()).filter(Boolean);
        onDone({ ...draft, subject, topics: list.map((text) => ({ text, done: done.get(text) ?? false })) });
      }}
    >
      <h2 ref={title} tabIndex={-1} className="break-words text-lg font-semibold text-texto outline-none">{test.subject ? t('Anote o que cai na prova de {subject}', { subject: subjectName(test.subject) }) : t('Marcar prova')}</h2>
      {error && <p role="alert" className="text-sm font-semibold text-urgente">{error}</p>}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="min-w-0 text-xs text-texto-suave space-y-1 block">
          <span>{t('Matéria')}</span>
          <input required maxLength={200} value={draft.subject === test.subject ? subjectName(test.subject) : draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} className={input} />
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
        <textarea maxLength={10_000} value={topics} onChange={(e) => setTopics(e.target.value)} rows={5} placeholder={t('Ex.: Equação do 2º grau\nBhaskara\nGráfico da parábola')} className={`${input} resize-y`} />
      </label>
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={() => onDone(null)} className="min-h-11 text-sm text-texto-suave px-4 py-2">{t('Cancelar')}</button>
        <button className="lp-supporting-button">{t('Salvar')}</button>
      </div>
    </form>
  );
}

/** A planned test: the same top as one only found, then what to study. */
function TestCard({ test, note, saved, onEdit }: { test: TestEvent; note?: string; saved: boolean; onEdit: () => void }) {
  const saveTest = useStudyStore((s) => s.saveTest);
  const removeTest = useStudyStore((s) => s.removeTest);
  const style = useStudyStore((s) => s.teacherStyles[test.teacher]);
  return <TestCardView test={test} note={note} saved={saved} tips={styleSummary(style)} onEdit={onEdit}
    onToggleTopic={(index) => saveTest({ ...test, topics: test.topics.map((topic, i) => i === index ? { ...topic, done: !topic.done } : topic) })}
    onRemove={() => {
      if (!window.confirm(t('Apagar a prova de {subject}?', { subject: subjectName(test.subject) }))) return;
      removeTest(test.id);
      document.getElementById('new-test')?.focus(); // the button that had the focus is gone
    }} />;
}

function TestCardView({ test, note, saved, tips, onEdit, onToggleTopic, onRemove }: {
  test: TestEvent;
  note?: string;
  saved: boolean;
  tips: string[];
  onEdit: () => void;
  onToggleTopic: (index: number) => void;
  onRemove: () => void;
}) {
  const days = getDaysRemaining(parseDate(test.date));
  const past = days !== null && days < 0;
  const done = test.topics.filter((topic) => topic.done).length;
  const pct = test.topics.length ? Math.round((done / test.topics.length) * 100) : 0;
  const when = test.date ? new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: test.date.startsWith(String(new Date().getFullYear())) ? undefined : 'numeric' }).format(parseDate(test.date)!) : '';

  return (
    <article id={test.id} className={`scroll-my-24 rounded-card border border-borda bg-card ${past ? 'opacity-60' : ''}`}>
      <div className="space-y-4 p-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          {days !== null && <DaysTile days={days} />}
          <div className="min-w-0 flex-1 basis-40">
            <h2 tabIndex={-1} className="break-words font-semibold text-texto outline-none">{subjectName(test.subject)}</h2>
            <p className="break-words text-sm text-texto-suave first-letter:uppercase">
              {test.teacher ? t('{when}, com {teacher}', { when, teacher: test.teacher }) : when}
            </p>
            {note && <p className="text-sm font-semibold text-texto">{note}</p>}
            {saved && <p role="status" className="text-sm font-semibold text-ok">{t('Prova salva.')}</p>}
          </div>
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
    </article>
  );
}
