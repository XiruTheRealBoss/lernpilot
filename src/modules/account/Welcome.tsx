import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { GradeCatalog } from '../../shared/contracts/grading';
import { t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';
import { localToday } from '../exams/examDates';
import { field, primary, quiet, secondary } from '../grades/GradeCenterForms';
import { TargetField } from '../grades/GradeTarget';
import { ApiError, examClient, failureText, gradingClient } from './client';

type Step = 'subjects' | 'exam' | 'target' | 'end';
const STEPS: readonly Step[] = ['subjects', 'exam', 'target'];
const USUAL = ['Matemática', 'Português', 'Redação', 'Literatura', 'História', 'Geografia', 'Ciências', 'Biologia', 'Química', 'Física',
  'Inglês', 'Alemão', 'Espanhol', 'Filosofia', 'Sociologia', 'Artes', 'Música', 'Educação Física'];
const SCALE = { min: 0, max: 10 };

/** How far this browser got with one account. Without it the server is asked: an account with a subject or an exam needs no introduction. */
const MARK = 'lernpilot:primeiros-passos';
const readMark = (owner: string) => { try { const [who, step] = (localStorage.getItem(MARK) ?? '').split(' '); return who === owner ? step : undefined; } catch { return undefined; } };
const mark = (owner: string, step: Step) => { try { localStorage.setItem(MARK, `${owner} ${step}`); } catch { /* then it is asked again */ } };
export const forgetWelcome = () => { try { localStorage.removeItem(MARK); } catch { /* nothing was kept */ } };

/** What was chosen so far, kept while the page is away because the tab was hidden. */
export interface WelcomePlace { step?: Step; chosen?: string[]; own?: string; exam?: { title: string; subjectId: string; date: string }; target?: number | null }

/** First steps of a new account: subjects, the next exam, the grade to reach. Each can be skipped, and so can all of them. */
export function Welcome({ owner, onError, place, now = () => new Date() }: { owner: string; onError: (failure: unknown) => void; place: WelcomePlace; now?: () => Date }) {
  const [catalog, setCatalog] = useState<GradeCatalog | null>(null);
  const [step, setStep] = useState<Step>(place.step ?? 'subjects');
  const [chosen, setChosen] = useState(place.chosen ?? []);
  const [own, setOwn] = useState(place.own ?? '');
  const [exam, setExam] = useState(place.exam ?? { title: '', subjectId: '', date: '' });
  const [target, setTarget] = useState(place.target ?? null);
  const [closed, setClosed] = useState(() => readMark(owner) === 'end' && place.step !== 'end');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  useEffect(() => { if (catalog) Object.assign(place, { step, chosen, own, exam, target }); }, [place, catalog, step, chosen, own, exam, target]);
  useEffect(() => { if (moved.current) heading.current?.focus(); }, [step]);
  useEffect(() => {
    if (closed) return;
    let active = true;
    const begun = readMark(owner);
    void Promise.all([gradingClient.catalog(owner), begun ? undefined : examClient.list(owner)]).then(([found, list]) => {
      if (!active) return;
      if (!begun && !place.step && (found.subjects.length || list?.exams.length)) { mark(owner, 'end'); setClosed(true); return; }
      if (begun && !place.step) setStep(begun as Step);
      setCatalog(found);
    }).catch((failure: unknown) => { if (active && lostSession(failure)) onError(failure); }); // otherwise the page works without it
    return () => { active = false; };
  }, [owner, onError, place, closed]);

  if (closed || !catalog) return null;
  const subjects = catalog.subjects.filter(subject => !subject.archived);
  const go = (next: Step) => {
    const to = next === 'target' && !subjects.length ? 'end' : next; // a grade to reach needs a subject
    moved.current = true; mark(owner, to); setError(''); setStep(to);
  };
  const close = () => { mark(owner, 'end'); place.step = undefined; setClosed(true); };
  const next = () => go(STEPS[STEPS.indexOf(step) + 1] ?? 'end');

  async function save(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError('');
    try { await work(); } catch (failure) { setError(failureText(failure)); if (lostSession(failure)) onError(failure); } finally { setBusy(false); }
  }
  const known = (name: string) => subjects.some(subject => subject.name.toLowerCase() === name.toLowerCase());
  const names = [...chosen, ...own.split(',').map(name => name.trim()).filter(Boolean)]
    .filter((name, index, all) => !known(name) && all.findIndex(other => other.toLowerCase() === name.toLowerCase()) === index);

  function saveSubjects(event: FormEvent) {
    event.preventDefault();
    void save(async () => {
      for (const name of names) {
        const created = await gradingClient.subject(owner, { name });
        setCatalog(old => old && { ...old, subjects: [...old.subjects, created] }); // a second try goes on from here
        subjects.push(created);
      }
      next();
    });
  }
  function saveExam(event: FormEvent) {
    event.preventDefault();
    const subject = subjects.find(item => item.id === exam.subjectId);
    void save(async () => {
      await examClient.create(owner, { title: subject ? t('Prova de {subject}', { subject: subjectName(subject.name) }) : exam.title.trim(), scheduledOn: exam.date, subjectId: subject?.id ?? null });
      next();
    });
  }
  function saveTarget(event: FormEvent) {
    event.preventDefault();
    void save(async () => {
      const today = localToday(now()), year = today.slice(0, 4);
      let period = catalog!.periods.find(item => !item.archived && item.starts_on <= today && today <= item.ends_on);
      if (!period) {
        const created = await gradingClient.period(owner, { name: t('Ano letivo {year}', { year }), startsOn: `${year}-01-01`, endsOn: `${year}-12-31` });
        period = created;
        setCatalog(old => old && { ...old, periods: [...old.periods, created] });
      }
      for (const subject of subjects) await gradingClient.saveTarget(owner, { subjectId: subject.id, periodId: period.id, target });
      next();
    });
  }

  const title = { subjects: t('Quais matérias você tem?'), exam: t('Qual é a sua próxima prova?'), target: t('Que média você quer alcançar?'), end: t('Pronto, é só isso!') }[step];
  const number = STEPS.indexOf(step) + 1;
  const buttons = (label: string, ready: boolean): ReactNode => <div className="flex flex-wrap items-center gap-3">
    <button className={primary} disabled={busy || !ready}>{busy ? t('Aguarde…') : label}</button>
    <button type="button" className={secondary} disabled={busy} onClick={next}>{t('Pular este passo')}</button>
    <button type="button" className={`${quiet} ml-auto`} disabled={busy} onClick={close}>{t('Pular tudo')}</button>
  </div>;

  return <section aria-labelledby="welcome-title" className="lp-protected-card space-y-4">
    {number > 0 && <div className="space-y-2">
      <p className="text-sm text-texto-suave">{t('Primeiros passos: {n} de {total}', { n: number, total: STEPS.length })}</p>
      <div aria-hidden="true" className="flex gap-1.5">{STEPS.map((item, index) => <span key={item} className={`h-1.5 flex-1 rounded-full ${index < number ? 'bg-primaria' : 'bg-borda'}`} />)}</div>
    </div>}
    <h2 id="welcome-title" ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">{title}</h2>
    {error && <p role="alert" className="lp-account-error">{error}</p>}
    {step === 'subjects' && <form className="space-y-4" onSubmit={saveSubjects}>
      <fieldset disabled={busy} className="flex flex-wrap gap-2">
        <legend className="sr-only">{title}</legend>
        {USUAL.map(name => <label key={name} className="relative inline-flex min-h-11 cursor-pointer items-center rounded-full border border-borda px-4 text-sm font-semibold has-[:checked]:border-primaria has-[:checked]:bg-primaria has-[:checked]:text-white has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primaria">
          <input type="checkbox" className="absolute inset-0 cursor-pointer opacity-0" checked={chosen.includes(name) || known(name)} disabled={known(name)}
            onChange={event => setChosen(event.target.checked ? [...chosen, name] : chosen.filter(item => item !== name))} />{subjectName(name)}</label>)}
      </fieldset>
      <label className="block space-y-1"><span>{t('Outras, separadas por vírgula')}</span>
        <input className={field} value={own} maxLength={200} disabled={busy} onChange={event => setOwn(event.target.value)} /></label>
      {buttons(t('Continuar'), names.length > 0 || subjects.length > 0)}
    </form>}
    {step === 'exam' && <form className="space-y-4" onSubmit={saveExam}>
      <div className="grid gap-3 sm:grid-cols-2">
        {subjects.length > 0 ? <label className="block space-y-1"><span>{t('Matéria')}</span>
          <select className={field} required value={exam.subjectId} disabled={busy} onChange={event => setExam({ ...exam, subjectId: event.target.value })}>
            <option value="">{t('Escolha')}</option>
            {subjects.map(subject => <option key={subject.id} value={subject.id}>{subjectName(subject.name)}</option>)}
          </select></label>
          : <label className="block space-y-1"><span>{t('Título')}</span>
            <input className={field} required maxLength={200} value={exam.title} disabled={busy} placeholder={t('Ex.: Prova de Matemática')} onChange={event => setExam({ ...exam, title: event.target.value })} /></label>}
        <label className="block space-y-1"><span>{t('Data')}</span>
          <input type="date" className={field} required min={localToday(now())} max="2100-12-31" value={exam.date} disabled={busy} onChange={event => setExam({ ...exam, date: event.target.value })} /></label>
      </div>
      {buttons(t('Continuar'), Boolean(exam.date && (subjects.length ? exam.subjectId : exam.title.trim())))}
    </form>}
    {step === 'target' && <form className="space-y-4" onSubmit={saveTarget}>
      <TargetField label={t('Meta de 0 a 10')} initial={target} scale={SCALE} disabled={busy} onChange={setTarget} />
      <p className="text-sm text-texto-suave">{t('Vale para todas as suas matérias neste ano. Você pode mudar cada uma no Boletim, a partir da primeira nota.')}</p>
      {buttons(t('Concluir'), target !== null)}
    </form>}
    {step === 'end' && <>
      <p>{t('Agora anote sua primeira lição aqui embaixo. Provas e notas ficam no menu.')}</p>
      <button type="button" className={primary} onClick={close}>{t('Fechar')}</button>
    </>}
  </section>;
}

const lostSession = (failure: unknown) => failure instanceof ApiError && (failure.status === 401 || failure.code === 'SESSION_CHANGED');
