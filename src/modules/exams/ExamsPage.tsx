import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { examClient, gradingClient, type AccountExam, type AccountUser } from '../account/client';
import type { GradeCatalog } from '../../shared/contracts/grading';
import { DesignPageHead } from '../../design/DesignUi';
import { card, field, primary, quiet, secondary } from '../grades/GradeCenterForms';
import { t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';
import { keepExams } from '../offline/offlineCopy';
import { StudyPlan, type PlanPlace } from './StudyPlan';
import { countdown, localToday, shortDate, splitExams } from './examDates';

/** Same school-date range the API accepts. */
const MIN_DATE = '2000-01-01';
const MAX_DATE = '2100-12-31';
interface Draft { id: string | null; title: string; scheduledOn: string; subjectId: string }
const emptyDraft: Draft = { id: null, title: '', scheduledOn: '', subjectId: '' };

/** What was being written, kept while the page is away because the tab was hidden. */
export interface ExamPlace { draft?: Draft; adding?: boolean; plan?: PlanPlace }

/** "Provas": the account's own exam dates. Only title, date and an optional subject; nothing is sent elsewhere. */
export function ExamsPage({ user, onError, place: given = {}, onGrade, now = () => new Date() }: {
  user: AccountUser; onError: (failure: unknown) => void; place?: ExamPlace; onGrade?: (exam: { subjectId: string; periodId: string; draft: { label: string; date: string } }) => boolean; now?: () => Date;
}) {
  const owner = user.id;
  const [place] = useState(given);
  const [exams, setExams] = useState<AccountExam[] | null>(null);
  const [complete, setComplete] = useState(true);
  const [catalog, setCatalog] = useState<GradeCatalog | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<Draft>(place.draft ?? emptyDraft);
  const [adding, setAdding] = useState(place.adding ?? false);
  /** The exam whose study plan is open. */
  const [planning, setPlanning] = useState(place.plan?.examId);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    setFailed(false);
    void Promise.all([examClient.list(owner), gradingClient.catalog(owner)]).then(([list, subjects]) => {
      if (!active) return;
      setExams(list.exams); setComplete(list.complete); setCatalog(subjects);
    }).catch(failure => { if (active) { setFailed(true); onError(failure); } });
    return () => { active = false; };
  }, [owner, onError, attempt]);

  useEffect(() => { if (exams && catalog) keepExams(owner, exams, catalog.subjects); }, [owner, exams, catalog]);
  useEffect(() => { place.draft = draft; place.adding = adding; }, [place, draft, adding]);

  const today = localToday(now());
  const { upcoming, past } = useMemo(() => splitExams(exams ?? [], today), [exams, today]);
  const subjectOf = (id: string | null) => id ? subjectName(catalog?.subjects.find(subject => subject.id === id)?.name ?? t('Matéria removida')) : null;
  const activeSubject = (item: AccountExam) => catalog?.subjects.some(row => row.id === item.subjectId && !row.archived);
  const periodOf = (item: AccountExam) => catalog && activeSubject(item)
    ? catalog.periods.find(row => !row.archived && row.starts_on <= item.scheduledOn && item.scheduledOn <= row.ends_on)?.id : undefined;
  const subjects = catalog?.subjects.filter(subject => !subject.archived || subject.id === draft.subjectId) ?? [];

  const original = exams?.find(item => item.id === draft.id);
  const written = original ? draft.title !== original.title || draft.scheduledOn !== original.scheduledOn || draft.subjectId !== (original.subjectId ?? '')
    : Boolean(draft.title || draft.scheduledOn || draft.subjectId);
  const openPlan = (id?: string) => {
    if (place.plan?.topics && !window.confirm(t('Descartar o que você escreveu?'))) return;
    place.plan = id ? { examId: id } : undefined; setPlanning(id);
  };
  const close = () => { setDraft(emptyDraft); setAdding(false); };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage('');
    Object.assign(place, { draft: undefined, adding: false }); // the page may be away when the answer comes: nothing is saved twice
    const input = { title: draft.title.trim(), scheduledOn: draft.scheduledOn, subjectId: draft.subjectId || null };
    try {
      const saved = draft.id ? await examClient.update(owner, draft.id, input) : await examClient.create(owner, input);
      setExams(current => [...(current ?? []).filter(item => item.id !== saved.id), saved]);
      close();
      setMessage(draft.id ? t('Prova atualizada.') : t('Prova salva.'));
    } catch (failure) { Object.assign(place, { draft, adding }); setMessage(t('Não foi possível salvar a prova.')); onError(failure); } finally { setBusy(false); }
  }

  async function remove(item: AccountExam) {
    if (busy || !window.confirm(t('Excluir “{title}”?', { title: item.title }))) return;
    setBusy(true); setMessage('');
    try {
      await examClient.remove(owner, item.id);
      setExams(current => (current ?? []).filter(row => row.id !== item.id));
      if (draft.id === item.id) close();
      setMessage(t('Prova "{title}" excluída.', { title: item.title }));
    } catch (failure) { setMessage(t('Não foi possível excluir a prova.')); onError(failure); } finally { setBusy(false); }
  }

  const head = (
    <DesignPageHead title={t('Provas')} action={exams && !adding && !draft.id && <button type="button" className={primary} onClick={() => { setMessage(''); setAdding(true); }}>{t('Marcar prova')}</button>}>
      {t('Marque as datas das suas provas. Elas aparecem também em Meu progresso.')}
    </DesignPageHead>
  );
  const shell = 'w-full space-y-6';
  if (failed && !exams) return <section className={shell} aria-label={t('Provas')}>{head}
    <p role="alert">{t('Não foi possível carregar as provas.')}</p>
    <button type="button" className={secondary} onClick={() => setAttempt(value => value + 1)}>{t('Tentar novamente')}</button></section>;
  if (!exams) return <section className={shell} aria-label={t('Provas')}>{head}<p role="status" className="lp-loading">{t('Carregando…')}</p></section>;

  const row = (item: AccountExam, upcomingRow: boolean) => (
    <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-borda p-3">
      <div className="min-w-44 flex-1">
        <p className="break-words font-semibold">{item.title}</p>
        <p className="text-sm text-texto-suave">
          {shortDate(item.scheduledOn, today)}{subjectOf(item.subjectId) ? ` · ${subjectOf(item.subjectId)}` : ''}
        </p>
        {onGrade && upcomingRow && !item.subjectId && <p className="text-sm text-texto-suave">{t('Edite e escolha a matéria para pôr no Boletim.')}</p>}
        {onGrade && activeSubject(item) && !periodOf(item) && <p className="text-sm text-texto-suave">{t('Para pôr no Boletim, crie lá um período que tenha este dia.')}</p>}
      </div>
      <span className={`text-sm font-semibold tabular-nums ${upcomingRow && item.scheduledOn <= today ? 'text-urgente' : ''}`}>
        {countdown(item.scheduledOn, today)}
      </span>
      <div className="flex flex-wrap gap-3">
      {upcomingRow && item.scheduledOn > today && <button type="button" className={secondary} aria-expanded={planning === item.id} aria-label={t('Plano de estudo de {title}', { title: item.title })}
        onClick={() => openPlan(planning === item.id ? undefined : item.id)}>{t('Plano de estudo')}</button>}
      <button type="button" className={secondary} disabled={busy} aria-label={t('Editar {title}', { title: item.title })}
        onClick={() => { if (draft.id === item.id || written && !window.confirm(t('Descartar o que você escreveu?'))) return; setMessage(''); setAdding(false); setDraft({ id: item.id, title: item.title, scheduledOn: item.scheduledOn, subjectId: item.subjectId ?? '' }); }}>
        {t('Editar')}
      </button>
      {onGrade && item.subjectId && periodOf(item) && <a className={`${quiet} inline-flex items-center`} href="/account/grades" aria-label={t('Pôr {title} no Boletim', { title: item.title })}
        onClick={event => { if (!onGrade({ subjectId: item.subjectId ?? '', periodId: periodOf(item) ?? '', draft: { label: item.title, date: item.scheduledOn } })) event.preventDefault(); }}>{t('Pôr no Boletim')}</a>}
      <button type="button" className={quiet} disabled={busy} aria-label={t('Excluir {title}', { title: item.title })} onClick={() => void remove(item)}>{t('Excluir')}</button>
      </div>
      {upcomingRow && planning === item.id && item.scheduledOn > today && <StudyPlan owner={owner} exam={item} today={today} place={place.plan ??= { examId: item.id }} onError={onError} />}
    </li>
  );

  return (
    <section className={shell} aria-label={t('Provas')}>
      {head}
      <div className="lp-appear space-y-6">
      {(adding || draft.id) && <form key={draft.id ?? 'new'} onSubmit={save} className={card} aria-label={draft.id ? t('Editar prova') : t('Nova prova')}>
        <h2 className="text-lg font-semibold">{draft.id ? t('Editar prova') : t('Nova prova')}</h2>
        <label className="block space-y-1"><span>{t('Título')}</span>
          <input autoFocus className={field} value={draft.title} maxLength={200} required disabled={busy}
            onChange={event => setDraft(current => ({ ...current, title: event.target.value }))} placeholder={t('Ex.: Prova de Matemática')} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1"><span>{t('Data')}</span>
            <input type="date" className={field} value={draft.scheduledOn} min={MIN_DATE} max={MAX_DATE} required disabled={busy}
              onChange={event => setDraft(current => ({ ...current, scheduledOn: event.target.value }))} />
          </label>
          <label className="block space-y-1"><span>{t('Matéria (opcional)')}</span>
            <select className={field} value={draft.subjectId} disabled={busy}
              onChange={event => setDraft(current => ({ ...current, subjectId: event.target.value }))}>
              <option value="">{t('Sem matéria')}</option>
              {subjects.map(subject => <option key={subject.id} value={subject.id}>{subjectName(subject.name)}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-3">
          <button className={primary} disabled={busy || !draft.title.trim() || !draft.scheduledOn}>{draft.id ? t('Salvar alterações') : t('Adicionar prova')}</button>
          <button type="button" className={secondary} disabled={busy} onClick={close}>{t('Cancelar')}</button>
        </div>
      </form>}
      <p role="status" className={message ? '' : 'sr-only'}>{message}</p>
      {!complete && <p role="note">{t('Mostrando as primeiras 500 provas.')}</p>}

      <section aria-label={t('Próximas provas')} className="space-y-3">
        <h2 className="text-lg font-semibold">{t('Próximas provas')}</h2>
        {upcoming.length ? <ul className="space-y-2">{upcoming.map(item => row(item, true))}</ul>
          : <p>{t('Nenhuma prova marcada. Use “Marcar prova” para guardar a próxima.')}</p>}
      </section>
      {past.length > 0 && <details className="space-y-2">
        <summary className="cursor-pointer font-semibold">{t('Provas passadas ({n})', { n: past.length })}</summary>
        <ul className="mt-2 space-y-2">{past.map(item => row(item, false))}</ul>
      </details>}
      </div>
    </section>
  );
}
