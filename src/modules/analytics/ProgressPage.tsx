import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { examClient, gradingClient, type AccountExam, type AccountTask, type AccountUser } from '../account/client';
import type { GradeCatalog, GradingResult } from '../../shared/contracts/grading';
import { DesignPageHead } from '../../design/DesignUi';
import { C, ChartCard, Columns, LineChart, RankedBars, SegmentedBar } from '../../design/charts';
import { examsPerWeek, localToday, shortDate } from '../exams/examDates';
import { display } from '../grades/gradeText';
import { neededText } from '../grades/GradeTarget';
import { t, tx } from '../../i18n';
import { field, secondary } from '../grades/GradeCenterForms';
import { fitsCharts, monthLabel, monthlyAverages, overallAverage, shortMonth, subjectProgress, taskProgress, type SubjectProgress } from './progress';

/** Requests at a time; each subject needs two (grades and target), the local API allows 300 a minute. */
const PARALLEL = 3;
const states: Record<SubjectProgress['state'], string> = {
  complete: t('Completa'), provisional: t('Provisória'), unavailable: t('Indisponível'), no_profile: t('Sem perfil de cálculo'),
};
/** Same note as the Boletim when a category has no assessment yet. */
const partial = (row: SubjectProgress) => row.needed !== null && 'partial' in row.needed && row.needed.partial;
const round2 = (value: number) => Math.round(value * 100) / 100;

/** The shared bar chart keys rows by label; subject names are not unique. */
function uniqueLabels<T extends { name: string }>(rows: T[]) {
  const seen = new Map<string, number>();
  return rows.map(row => {
    const count = (seen.get(row.name) ?? 0) + 1;
    seen.set(row.name, count);
    return { row, label: count === 1 ? row.name : `${row.name} (${count})` };
  });
}

interface Loaded { results: GradingResult[]; subjects: SubjectProgress[] }

/** Stops sending requests once cancelled (period switch, unmount) or once one request failed. */
async function loadPeriod(owner: string, catalog: GradeCatalog, periodId: string, cancelled: () => boolean): Promise<Loaded> {
  const subjects = catalog.subjects.filter(subject => !subject.archived);
  const loaded: { result: GradingResult; row: SubjectProgress }[] = new Array(subjects.length);
  let index = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && !cancelled() && index < subjects.length) {
      const position = index++;
      const subject = subjects[position];
      const scope = { subjectId: subject.id, periodId };
      try {
        const [result, { target }] = await Promise.all([gradingClient.scope(owner, scope), gradingClient.target(owner, scope)]);
        loaded[position] = { result, row: subjectProgress(subject, result, target) };
      } catch (failure) { failed = true; throw failure; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, subjects.length) }, worker));
  if (cancelled()) throw new Error('cancelled');
  return { results: loaded.map(item => item.result), subjects: loaded.map(item => item.row) };
}

function Tile({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return (
    <div className="lp-stat-card flex min-w-0 flex-col gap-2 p-5">
      <span className="lp-stat-muted text-sm font-medium">{label}</span>
      <strong className="lp-stat-ink text-3xl leading-none tracking-tight tabular-nums">{value}</strong>
      <span className="lp-stat-muted text-xs">{note}</span>
    </div>
  );
}

/** null while loading, 'failed' when the exam list could not be read. */
type ExamState = AccountExam[] | null | 'failed';

export function ProgressPage({ user, tasks, onError, now = () => new Date() }: {
  user: AccountUser; tasks: AccountTask[]; onError: (failure: unknown) => void; now?: () => Date;
}) {
  const owner = user.id;
  const [catalog, setCatalog] = useState<GradeCatalog | null>(null);
  const [periodId, setPeriodId] = useState('');
  const [data, setData] = useState<{ periodId: string; loaded: Loaded } | null>(null);
  const [catalogFailed, setCatalogFailed] = useState(false);
  // The period whose last load failed; switching period or retrying clears it.
  const [failedPeriod, setFailedPeriod] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [exams, setExams] = useState<ExamState>(null);

  // Exams do not depend on the period: the chart always shows the coming weeks.
  useEffect(() => {
    let active = true;
    void examClient.list(owner).then(list => { if (active) setExams(list.exams); })
      .catch(failure => { if (active) { setExams('failed'); onError(failure); } });
    return () => { active = false; };
  }, [owner, onError]);

  useEffect(() => {
    let active = true;
    void gradingClient.catalog(owner).then(value => {
      if (!active) return;
      setCatalog(value);
      setPeriodId(current => current || value.periods.find(p => !p.archived)?.id || value.periods[0]?.id || '');
    }).catch(failure => { if (active) { setCatalogFailed(true); onError(failure); } });
    return () => { active = false; };
  }, [owner, onError]);

  useEffect(() => {
    if (!catalog || !periodId) return;
    let active = true;
    setFailedPeriod(null);
    void loadPeriod(owner, catalog, periodId, () => !active)
      .then(loaded => { if (active) setData({ periodId, loaded }); })
      .catch(failure => { if (active) { setFailedPeriod(periodId); onError(failure); } });
    return () => { active = false; };
  }, [owner, onError, catalog, periodId, attempt]);

  // Never show numbers of another period while the chosen one loads.
  const loaded = data?.periodId === periodId ? data.loaded : null;
  const today = localToday(now());
  const work = useMemo(() => taskProgress(tasks, new Date()), [tasks]);

  const head = (
    <DesignPageHead title={t('Meu progresso')}>
      {t('Calculado só com as notas, metas e lições desta conta. As regras não foram confirmadas por uma escola.')}
    </DesignPageHead>
  );
  if (catalogFailed) return <section className="lp-statistics w-full space-y-6" aria-label={t('Meu progresso')}>{head}
    <p role="alert">{t('Não foi possível carregar as matérias e os períodos. Recarregue a página para tentar de novo.')}</p></section>;
  if (!catalog) return <section className="lp-statistics w-full space-y-6" aria-label={t('Meu progresso')}>{head}
    <p role="status" className="lp-loading">{t('Carregando…')}</p></section>;
  if (!catalog.periods.length || !catalog.subjects.some(subject => !subject.archived)) return (
    <section className="lp-statistics w-full space-y-6" aria-label={t('Meu progresso')}>{head}
      <p>{tx('Cadastre pelo menos uma matéria e um período no {link} para ver seu progresso.', { link: <a href="/account/grades">{t('Boletim')}</a> })}</p>
    </section>
  );

  const period = catalog.periods.find(row => row.id === periodId);
  return (
    <section className="lp-statistics w-full space-y-6" aria-label={t('Meu progresso')}>
      {head}
      <label className="lp-appear flex flex-wrap items-center gap-2">
        <span>{t('Período')}</span>
        <select value={periodId} onChange={event => setPeriodId(event.target.value)} className={`${field} sm:w-auto`}>
          {catalog.periods.map(row => <option key={row.id} value={row.id}>{row.archived ? t('{name} (arquivado)', { name: row.name }) : row.name}</option>)}
        </select>
      </label>
      {loaded ? <div className="lp-appear space-y-6"><Content loaded={loaded} work={work} dated={tasks.some(task => task.dueAt !== null)} taskCount={tasks.length} exams={exams} today={today} /></div>
        : failedPeriod === periodId ? <div className="space-y-3">
          <p role="alert">{t('Não foi possível carregar o progresso de {period}.', { period: period?.name ?? '' })}</p>
          <button type="button" className={secondary} onClick={() => setAttempt(value => value + 1)}>{t('Tentar novamente')}</button>
        </div>
          : <p role="status" className="lp-loading">{t('Carregando {period}…', { period: period?.name ?? '' })}</p>}
    </section>
  );
}

function ExamWeeks({ exams, today }: { exams: ExamState; today: string }) {
  const weeks = Array.isArray(exams) ? examsPerWeek(exams, today) : [];
  const total = weeks.reduce((sum, week) => sum + week.count, 0);
  const detail = (week: { start: string; end: string }) => t('Semana de {start} a {end}', { start: shortDate(week.start, today), end: shortDate(week.end, today) });
  return (
    <ChartCard title={t('Provas por semana')} note={t('Esta semana e as próximas sete, de segunda a domingo')}
      table={{ head: [t('Semana'), t('Provas')], rows: weeks.map(week => [detail(week), week.count]) }}>
      {exams === null ? <p role="status" className="lp-loading lp-stat-muted text-sm">{t('Carregando provas…')}</p>
        : exams === 'failed' ? <p className="lp-stat-muted text-sm">{t('Não foi possível carregar as provas.')}</p>
          : total ? <Columns cols={weeks.map((week, index) => ({ x: shortDate(week.start), value: week.count, detail: detail(week), accent: index === 0 && week.count > 0 }))} label={t('Provas por semana')} />
            : <p className="lp-stat-muted text-sm">{tx('Nenhuma prova nas próximas oito semanas. Marque suas provas em {link}.', { link: <a href="/account/exams">{t('Provas')}</a> })}</p>}
    </ChartCard>
  );
}

function Content({ loaded, work, dated, taskCount, exams, today }: {
  loaded: Loaded; work: ReturnType<typeof taskProgress>; /** Some lesson has a deadline; without one "0 late" says nothing. */ dated: boolean; taskCount: number; exams: ExamState; today: string;
}) {
  const { subjects, results } = loaded;
  const overall = overallAverage(subjects);
  const monthly = monthlyAverages(results);
  const averaged = subjects.filter((row): row is SubjectProgress & { average: number } => row.average !== null);
  const barsFit = averaged.length > 0 && averaged.every(row => row.scale !== null && fitsCharts(row.scale));
  const withTarget = subjects.filter(row => row.target !== null);
  const overallValue = overall.status === 'ok' ? display(round2(overall.value)) : '—';
  const overallNote = overall.status === 'ok' ? overall.count === 1 ? t('Média simples de 1 matéria') : t('Média simples de {n} matérias', { n: overall.count })
    : overall.status === 'mixed_scales' ? t('As matérias usam escalas diferentes') : t('Ainda não há médias calculadas');

  return (
    <>
      <section aria-label={t('Resumo')} className="grid grid-cols-2 gap-3 [&>:last-child:nth-child(odd)]:max-lg:col-span-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none lg:gap-4">
        <Tile label={t('Média geral')} value={overallValue} note={overallNote} />
        <Tile label={t('Matérias com meta')} value={t('{n} de {total}', { n: withTarget.length, total: subjects.length })} note={t('Meta definida no Boletim')} />
        <Tile label={t('Lições concluídas')} value={work.done} note={work.total === 1 ? t('de 1 lição') : t('de {n} lições', { n: work.total })} />
        {dated && <Tile label={t('Lições atrasadas')} value={work.overdue} note={t('Prazo passou sem conclusão')} />}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard title={t('Média por matéria')} note={`${t('Média do perfil de cálculo de cada matéria')}. ${t('“!” é abaixo da meta.')}`}
          table={{ head: [t('Matéria'), t('Média'), t('Situação'), t('Notas lançadas')], rows: subjects.map(row =>
            [row.name, display(row.average), states[row.state], t('{n} de {total}', { n: row.graded, total: row.graded + row.pending })]) }}>
          {barsFit
            ? <RankedBars rows={uniqueLabels(averaged).map(({ row, label }) => ({ label, value: row.average, low: row.target !== null && row.average < row.target }))} />
            : <p className="lp-stat-muted text-sm">{averaged.length ? t('O gráfico mostra só a escala de 0 a 10. Abra a tabela para ver os valores.') : t('Ainda não há médias calculadas.')}</p>}
        </ChartCard>

        <ChartCard title={t('Evolução das notas')} note={t('Média simples das notas lançadas em cada mês, sem pesos')}
          table={{ head: [t('Mês'), t('Média'), t('Notas')], rows: monthly.status === 'ok'
            ? monthly.months.map(month => [monthLabel(month.month), display(round2(month.average)), month.count]) : [] }}>
          {monthly.status === 'ok' && monthly.months.length >= 2 && fitsCharts(monthly.scale)
            ? <LineChart points={monthly.months.map(month => ({ x: shortMonth(month.month), y: month.average, detail: monthLabel(month.month) }))} label={t('Média mensal das notas')} />
            : <p className="lp-stat-muted text-sm">{monthly.status === 'mixed_scales' ? t('As notas usam escalas diferentes, por isso não há linha.')
              : monthly.status === 'none' ? t('Ainda não há notas lançadas neste período.')
                : monthly.months.length < 2 ? t('A linha aparece a partir de notas em dois meses diferentes.')
                  : t('O gráfico mostra só a escala de 0 a 10. Abra a tabela para ver os valores.')}</p>}
        </ChartCard>

        <ChartCard title={t('Metas')} note={t('Calculado como no Boletim')}
          table={{ head: [t('Matéria'), t('Média'), t('Meta'), t('Resultado')], rows: withTarget.map(row =>
            [row.name, display(row.average), display(row.target), (row.needed ? neededText(row.needed) : '—') + (partial(row) ? `. ${t('Conta só as provas cadastradas.')}` : '')]) }}>
          {withTarget.length
            ? <ul className="space-y-2">{withTarget.map(row => <li key={row.id} className="flex flex-wrap justify-between gap-2">
              <span className="font-medium">{row.name}</span>
              <span className="tabular-nums">{t('Meta {grade}', { grade: display(row.target) })} · {row.needed ? neededText(row.needed) : '—'}{partial(row) ? ` · ${t('Conta só as provas cadastradas.')}` : ''}</span>
            </li>)}</ul>
            : <p className="lp-stat-muted text-sm">{tx('Nenhuma meta definida. Defina metas no {link}.', { link: <a href="/account/grades">{t('Boletim')}</a> })}</p>}
        </ChartCard>

        <ChartCard title={t('Situação das lições')} note={taskCount >= 100 ? t('Considera no máximo 100 lições') : t('Lições desta conta')}
          table={{ head: [t('Situação'), t('Quantidade')], rows: [[t('Concluídas'), work.done], [t('Pendentes'), work.open], [t('Atrasadas'), work.overdue]] }}>
          {work.total
            ? <SegmentedBar parts={[{ label: t('Concluídas'), value: work.done, color: C.good }, { label: t('Pendentes'), value: work.open, color: C.series }, { label: t('Atrasadas'), value: work.overdue, color: C.bad }]} />
            : <p className="lp-stat-muted text-sm">{t('Ainda não há lições.')}</p>}
        </ChartCard>

        <ExamWeeks exams={exams} today={today} />
      </div>
    </>
  );
}
