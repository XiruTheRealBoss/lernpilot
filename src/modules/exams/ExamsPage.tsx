import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { examClient, gradingClient, type AccountExam, type AccountUser } from '../account/client';
import type { GradeCatalog } from '../../shared/contracts/grading';
import { DesignPageHead } from '../../design/DesignUi';
import { card, field, primary, secondary } from '../grades/GradeCenterForms';
import { countdown, localToday, shortDate, splitExams } from './examDates';

/** Same school-date range the API accepts. */
const MIN_DATE = '2000-01-01';
const MAX_DATE = '2100-12-31';
interface Draft { id: string | null; title: string; scheduledOn: string; subjectId: string }
const emptyDraft: Draft = { id: null, title: '', scheduledOn: '', subjectId: '' };

/** "Provas": the account's own exam dates. Only title, date and an optional subject; nothing is sent elsewhere. */
export function ExamsPage({ user, onError, onLogout, now = () => new Date() }: {
  user: AccountUser; onError: (failure: unknown) => void; onLogout: () => void; now?: () => Date;
}) {
  const owner = user.id;
  const [exams, setExams] = useState<AccountExam[] | null>(null);
  const [complete, setComplete] = useState(true);
  const [catalog, setCatalog] = useState<GradeCatalog | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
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

  const today = localToday(now());
  const { upcoming, past } = useMemo(() => splitExams(exams ?? [], today), [exams, today]);
  const subjectName = (id: string | null) => id ? catalog?.subjects.find(subject => subject.id === id)?.name ?? 'Matéria removida' : null;
  const subjects = catalog?.subjects.filter(subject => !subject.archived || subject.id === draft.subjectId) ?? [];

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage('');
    const input = { title: draft.title.trim(), scheduledOn: draft.scheduledOn, subjectId: draft.subjectId || null };
    try {
      const saved = draft.id ? await examClient.update(owner, draft.id, input) : await examClient.create(owner, input);
      setExams(current => [...(current ?? []).filter(item => item.id !== saved.id), saved]);
      setDraft(emptyDraft);
      setMessage(draft.id ? 'Prova atualizada.' : 'Prova salva.');
    } catch (failure) { setMessage('Não foi possível salvar a prova.'); onError(failure); } finally { setBusy(false); }
  }

  async function remove(item: AccountExam) {
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      await examClient.remove(owner, item.id);
      setExams(current => (current ?? []).filter(row => row.id !== item.id));
      if (draft.id === item.id) setDraft(emptyDraft);
      setMessage(`Prova "${item.title}" excluída.`);
    } catch (failure) { setMessage('Não foi possível excluir a prova.'); onError(failure); } finally { setBusy(false); }
  }

  const head = (
    <DesignPageHead title="Provas" action={<button type="button" className={secondary} onClick={onLogout}>Sair</button>}>
      Marque as datas das suas provas. Elas aparecem também em Meu progresso.
    </DesignPageHead>
  );
  const shell = 'mx-auto w-full max-w-3xl space-y-6';
  if (failed && !exams) return <section className={shell} aria-label="Provas">{head}
    <p role="alert">Não foi possível carregar as provas.</p>
    <button type="button" className={secondary} onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button></section>;
  if (!exams) return <section className={shell} aria-label="Provas">{head}<p role="status" className="lp-loading">Carregando…</p></section>;

  const row = (item: AccountExam, upcomingRow: boolean) => (
    <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-borda p-3">
      <div className="min-w-0 flex-1">
        <p className="break-words font-semibold">{item.title}</p>
        <p className="text-sm text-texto-suave">
          {shortDate(item.scheduledOn, today)}{subjectName(item.subjectId) ? ` · ${subjectName(item.subjectId)}` : ''}
        </p>
      </div>
      <span className={`text-sm font-semibold tabular-nums ${upcomingRow && item.scheduledOn <= today ? 'text-urgente' : ''}`}>
        {countdown(item.scheduledOn, today)}
      </span>
      <button type="button" className={secondary} disabled={busy} aria-label={`Editar ${item.title}`}
        onClick={() => { setMessage(''); setDraft({ id: item.id, title: item.title, scheduledOn: item.scheduledOn, subjectId: item.subjectId ?? '' }); }}>
        Editar
      </button>
      <button type="button" className={secondary} disabled={busy} aria-label={`Excluir ${item.title}`} onClick={() => void remove(item)}>Excluir</button>
    </li>
  );

  return (
    <section className={shell} aria-label="Provas">
      {head}
      <div className="lp-appear space-y-6">
      <form onSubmit={save} className={card} aria-label={draft.id ? 'Editar prova' : 'Nova prova'}>
        <h2 className="text-lg font-semibold">{draft.id ? 'Editar prova' : 'Nova prova'}</h2>
        <label className="block space-y-1"><span>Título</span>
          <input className={field} value={draft.title} maxLength={200} required disabled={busy}
            onChange={event => setDraft(current => ({ ...current, title: event.target.value }))} placeholder="Ex.: Prova de Matemática" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1"><span>Data</span>
            <input type="date" className={field} value={draft.scheduledOn} min={MIN_DATE} max={MAX_DATE} required disabled={busy}
              onChange={event => setDraft(current => ({ ...current, scheduledOn: event.target.value }))} />
          </label>
          <label className="block space-y-1"><span>Matéria (opcional)</span>
            <select className={field} value={draft.subjectId} disabled={busy}
              onChange={event => setDraft(current => ({ ...current, subjectId: event.target.value }))}>
              <option value="">Sem matéria</option>
              {subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-3">
          <button className={primary} disabled={busy || !draft.title.trim() || !draft.scheduledOn}>{draft.id ? 'Salvar alterações' : 'Adicionar prova'}</button>
          {draft.id && <button type="button" className={secondary} disabled={busy} onClick={() => setDraft(emptyDraft)}>Cancelar</button>}
        </div>
      </form>
      {message && <p role="status">{message}</p>}
      {!complete && <p role="note">Mostrando as primeiras 500 provas.</p>}

      <section aria-label="Próximas provas" className="space-y-3">
        <h2 className="text-lg font-semibold">Próximas provas</h2>
        {upcoming.length ? <ul className="space-y-2">{upcoming.map(item => row(item, true))}</ul>
          : <p>Nenhuma prova marcada. Adicione a próxima acima.</p>}
      </section>
      {past.length > 0 && <details className="space-y-2">
        <summary className="cursor-pointer font-semibold">Provas passadas ({past.length})</summary>
        <ul className="mt-2 space-y-2">{past.map(item => row(item, false))}</ul>
      </details>}
      </div>
    </section>
  );
}
