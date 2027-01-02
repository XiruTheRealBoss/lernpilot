import { useState, type FormEvent } from 'react';
import { CheckCircle, DesignPageHead } from '../../design/DesignUi';
import { t } from '../../i18n';
import { subjectName } from '../../i18n/subjects';
import { formatShortDate, formatTime } from '../../utils/dateUtils';
import { countdown, localToday, shortDate, splitExams } from '../exams/examDates';
import { card, field, primary, quiet, secondary } from '../grades/GradeCenterForms';
import { addChange, dropChange, readCopy, type OfflineChange } from './offlineCopy';

const listed = 'flex flex-wrap items-center gap-3 rounded-xl border border-borda p-3';

/** Lessons and exams from this device while the server does not answer. Changes wait here and are sent later. */
export function OfflinePage({ owner, page, busy, onRetry }: { owner: string; page: string; busy: boolean; onRetry: () => void }) {
  const [copy, setCopy] = useState(readCopy);
  const [message, setMessage] = useState('');
  const today = localToday(new Date());
  const waiting = copy?.changes ?? [];
  const reload = () => { setCopy(readCopy()); };
  function add(change: Parameters<typeof addChange>[1]) {
    const kept = addChange(owner, change);
    setMessage(kept ? '' : t('Não deu para guardar isso neste aparelho.'));
    reload();
    return kept;
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const title = String(fields.get('title')).trim();
    const day = String(fields.get('day'));
    if (title && add(page === 'provas' ? { kind: 'exam', title, scheduledOn: day } : { kind: 'lesson', title, dueAt: day ? new Date(`${day}T23:59:00`).toISOString() : null })) form.reset();
  }
  const newOnes = <Kind extends 'lesson' | 'exam'>(kind: Kind) => waiting.filter((item): item is Extract<OfflineChange, { kind: Kind }> => item.kind === kind);
  const unsent = (item: OfflineChange, day: string) => <li key={item.id} className={listed}>
    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{item.title}<span className="block text-sm text-texto-suave">{day && `${day} · `}{t('Ainda não enviada')}</span></span>
    <button type="button" className={quiet} aria-label={t('Excluir {title}', { title: item.title })} onClick={() => { dropChange(owner, item.id); reload(); }}>{t('Excluir')}</button>
  </li>;
  const dueDay = (dueAt: string | null) => dueAt ? shortDate(localToday(new Date(dueAt)), today) : '';
  const tasks = (copy?.tasks ?? []).map(task => {
    const change = waiting.find(item => item.kind === 'done' && item.task === task.id);
    return change?.kind === 'done' ? { ...task, completedAt: change.completedAt, waiting: true } : { ...task, waiting: false };
  }).sort((a, b) => Number(a.completedAt !== null) - Number(b.completedAt !== null) || (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9'));
  const exams = splitExams((copy?.exams ?? []).map(exam => ({ ...exam, subjectId: null })), today).upcoming;
  const since = copy && new Date(copy.confirmedAt);

  return <div className="space-y-4">
    <DesignPageHead title={page === 'provas' ? t('Provas') : page === 'tasks' ? t('Lições') : t('Sem internet')}>
      {since && t('Cópia de {date}.', { date: `${formatShortDate(since)}, ${formatTime(since)}` })}
    </DesignPageHead>
    <section aria-label={t('Sem internet')} className="lp-protected-card flex flex-wrap items-center gap-3">
      <p role="status" className="min-w-0 flex-1 basis-60">{t('Sem conexão com o servidor.')}{' '}
        {waiting.length === 0 ? t('O que você mudar aqui é enviado quando a conexão voltar.') : waiting.length === 1 ? t('1 mudança espera para ser enviada.') : t('{n} mudanças esperam para ser enviadas.', { n: waiting.length })}</p>
      <button type="button" className={secondary} disabled={busy} onClick={onRetry}>{busy ? t('Aguarde…') : t('Tentar novamente')}</button>
    </section>
    {message && <p role="alert" className="lp-account-error">{message}</p>}
    {page !== 'tasks' && page !== 'provas' ? <p>{t('Esta página precisa de conexão. Lições e provas abrem sem internet.')}</p> : <>
      <form key={page} onSubmit={submit} className={`${card} flex flex-wrap items-end gap-2`} aria-label={page === 'provas' ? t('Nova prova') : t('Nova lição')}>
        <label className="min-w-0 flex-1 basis-44">{page === 'provas' ? t('Nova prova') : t('Nova lição')}<input name="title" required pattern=".*\S.*" maxLength={200} className={`${field} w-full`} /></label>
        <label>{page === 'provas' ? t('Data') : t('Entrega (opcional)')}<input name="day" type="date" min="2000-01-01" max="2100-12-31" required={page === 'provas'} className={`${field} block`} /></label>
        <button className={primary}>{page === 'provas' ? t('Adicionar prova') : t('Criar lição')}</button>
      </form>
      <ul className="space-y-2">
        {page === 'tasks' ? <>
          {newOnes('lesson').map(item => unsent(item, dueDay(item.dueAt)))}
          {tasks.map(task => <li key={task.id} className={listed}>
            <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
              <CheckCircle checked={task.completedAt !== null} onChange={() => add({ kind: 'done', task: task.id, title: task.title, completedAt: task.completedAt ? null : new Date().toISOString() })} />
              <span className={`min-w-0 [overflow-wrap:anywhere] ${task.completedAt ? 'line-through' : ''}`}>{task.title}
                <span className="block text-sm text-texto-suave">{[dueDay(task.dueAt), task.waiting && t('Ainda não enviada')].filter(Boolean).join(' · ')}</span></span>
            </label>
          </li>)}
        </> : <>
          {newOnes('exam').map(item => unsent(item, shortDate(item.scheduledOn, today)))}
          {exams.map(exam => <li key={exam.id} className={listed}>
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><span className="font-semibold">{exam.title}</span>
              <span className="block text-sm text-texto-suave">{shortDate(exam.scheduledOn, today)}{exam.subject && ` · ${subjectName(exam.subject)}`}</span></span>
            <span className="text-sm font-semibold tabular-nums">{countdown(exam.scheduledOn, today)}</span>
          </li>)}
        </>}
      </ul>
      {(page === 'tasks' ? tasks.length + newOnes('lesson').length : exams.length + newOnes('exam').length) === 0
        && <p>{page === 'provas' ? t('Nenhuma prova marcada na cópia.') : t('Nenhuma lição na cópia.')}</p>}
    </>}
  </div>;
}
