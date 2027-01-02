import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_TOPICS, MAX_TOPIC_LENGTH, type StudySession } from '../../shared/contracts/study-plan';
import { CheckCircle } from '../../design/DesignUi';
import { t } from '../../i18n';
import { ApiError, examClient, failureText, type AccountExam } from '../account/client';
import { field, primary, quiet, secondary } from '../grades/GradeCenterForms';
import { addDays, countdown, shortDate } from './examDates';
import { planSessions, readTopics } from './planSessions';

/** Which plan is open and what was typed for it, kept while the page is away because the tab was hidden. */
export interface PlanPlace { examId: string; topics?: string }

const lostSession = (failure: unknown) => failure instanceof ApiError && (failure.status === 401 || failure.code === 'SESSION_CHANGED');

/** What to study on which day before one exam. The days are worked out here (planSessions.ts) and kept on the server. */
export function StudyPlan({ owner, exam, today, place, onError }: { owner: string; exam: AccountExam; today: string; place: PlanPlace; onError: (failure: unknown) => void }) {
  const [sessions, setSessions] = useState<StudySession[] | null>(null);
  const [topics, setTopics] = useState(place.topics);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const waiting = useRef(Promise.resolve());

  useEffect(() => {
    let active = true;
    examClient.plan(owner, exam.id).then(found => { if (active) setSessions(found); })
      .catch((failure: unknown) => { if (active) { setError(failureText(failure)); if (lostSession(failure)) onError(failure); } });
    return () => { active = false; };
  }, [owner, exam.id, onError]);
  const write = (text: string | undefined) => { place.topics = text || undefined; setTopics(text); };

  const learned = [...new Set(sessions?.filter(item => item.done && item.kind === 'learn').map(item => item.topic))];
  const current = [...new Set(sessions?.map(item => item.topic))];
  const wanted = readTopics(topics ?? '');
  const tooMany = wanted.length > MAX_TOPICS;
  const tooLong = wanted.find(topic => topic.length > MAX_TOPIC_LENGTH);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      await waiting.current; // a tick still on its way counts for the new plan
      const saved = await examClient.savePlan(owner, exam.id, planSessions({ today, examDate: exam.scheduledOn, topics: wanted, learned }));
      setSessions(saved); write(undefined);
      heading.current?.focus();
    } catch (failure) { setError(failureText(failure)); if (lostSession(failure)) onError(failure); } finally { setBusy(false); }
  }
  /** At once on the screen; taken back if the server refuses. */
  function tick(item: StudySession) {
    const show = (done: boolean) => setSessions(old => old && old.map(row => row.id === item.id ? { ...row, done } : row));
    show(!item.done); setError('');
    waiting.current = waiting.current.then(() => examClient.tick(owner, exam.id, item.id, !item.done))
      .catch((failure: unknown) => { show(item.done); setError(failureText(failure)); if (lostSession(failure)) onError(failure); });
  }

  const alert = error && <p role="alert" className="lp-account-error">{error}</p>;
  if (!sessions) return <div className="w-full border-t border-borda pt-3">{alert || <p role="status" className="lp-loading">{t('Carregando…')}</p>}</div>;

  const writing = topics !== undefined || !sessions.length;
  const done = sessions.filter(item => item.done).length;
  const behind = sessions.filter(item => !item.done && item.day < today).length;
  const moved = !sessions.some(item => item.day === addDays(exam.scheduledOn, -1)) || sessions.some(item => !item.done && item.day >= exam.scheduledOn);
  const days = [...new Set(sessions.map(item => item.day))];
  return <section aria-labelledby={`plan-${exam.id}`} className="w-full space-y-3 border-t border-borda pt-3">
    <h3 id={`plan-${exam.id}`} ref={heading} tabIndex={-1} className="font-semibold outline-none">{t('Plano de estudo')}</h3>
    {alert}
    {writing ? <form className="space-y-3" onSubmit={create}>
      <label className="block space-y-1"><span>{t('O que cai na prova? Escreva um tema por linha.')}</span>
        <textarea className={field} rows={5} value={topics ?? ''} disabled={busy} maxLength={5000} placeholder={t('Ex.: Frações')} onChange={event => write(event.target.value)} /></label>
      {(tooMany || tooLong) && <p role="alert" className="text-sm text-urgente">{tooMany ? t('São no máximo {n} temas. Junte alguns.', { n: MAX_TOPICS }) : t('Encurte este tema: “{topic}…”', { topic: (tooLong ?? '').slice(0, 30) })}</p>}
      <p className="text-sm text-texto-suave">{t('O Lernpilot divide os temas pelos dias, repete cada um e deixa o último dia só para revisar.')}</p>
      <div className="flex flex-wrap gap-3">
        <button className={primary} disabled={busy || !wanted.length || tooMany || Boolean(tooLong)}>{busy ? t('Aguarde…') : t('Criar plano')}</button>
        {sessions.length > 0 && <button type="button" className={secondary} disabled={busy} onClick={() => write(undefined)}>{t('Cancelar')}</button>}
      </div>
    </form> : <>
      <div className="space-y-1">
        <p className="text-sm">{t('{done} de {total} feitas', { done, total: sessions.length })}</p>
        <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-borda"><div className="h-full rounded-full bg-primaria" style={{ width: `${100 * done / sessions.length}%` }} /></div>
      </div>
      {(moved || behind > 0) && <p role="note" className="text-sm">{moved ? t('A data da prova mudou. Refaça o plano para acertar os dias.') : t('Ficou algo para trás. Refaça o plano para dividir de novo o que falta.')}</p>}
      <ol className="space-y-3">{days.map(day => <li key={day}>
        <p className={`text-sm font-semibold ${day === today ? 'text-primaria' : 'text-texto-suave'}`}>{shortDate(day, today)} · {countdown(day, today)}</p>
        <ul>{sessions.filter(item => item.day === day).map(item => <li key={item.id}>
          <label className="flex min-h-11 items-center gap-3"><CheckCircle checked={item.done} disabled={busy} onChange={() => tick(item)} />
            <span className={`min-w-0 [overflow-wrap:anywhere] ${item.done ? 'line-through' : ''}`}>{item.kind === 'learn' ? t('Estudar: {topic}', { topic: item.topic }) : t('Revisar: {topic}', { topic: item.topic })}</span></label>
        </li>)}</ul>
      </li>)}</ol>
      <button type="button" className={quiet} disabled={busy} onClick={() => write(current.join('\n'))}>{t('Refazer o plano')}</button>
    </>}
  </section>;
}
