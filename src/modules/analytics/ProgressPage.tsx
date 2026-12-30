import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { examClient, gradingClient, type AccountExam, type AccountTask, type AccountUser } from '../account/client';
import type { GradeCatalog, GradingResult } from '../../shared/contracts/grading';
import { DesignPageHead } from '../../design/DesignUi';
import { C, ChartCard, Columns, LineChart, RankedBars, SegmentedBar } from '../../design/charts';
import { examsPerWeek, localToday, shortDate } from '../exams/examDates';
import { display } from '../grades/gradeText';
import { neededText } from '../grades/GradeTarget';
import { secondary } from '../grades/GradeCenterForms';
import { fitsCharts, monthLabel, monthlyAverages, overallAverage, subjectProgress, taskProgress, type SubjectProgress } from './progress';

/** Requests at a time; each subject needs two (grades and target), the local API allows 300 a minute. */
const PARALLEL = 3;
const states: Record<SubjectProgress['state'], string> = {
  complete: 'Completa', provisional: 'Provisória', unavailable: 'Indisponível', no_profile: 'Sem perfil de cálculo',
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

export function ProgressPage({ user, tasks, onError, onLogout, now = () => new Date() }: {
  user: AccountUser; tasks: AccountTask[]; onError: (failure: unknown) => void; onLogout: () => void; now?: () => Date;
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
    <DesignPageHead title="Meu progresso" action={<button type="button" className={secondary} onClick={onLogout}>Sair</button>}>
      Calculado só com as notas, metas e tarefas desta conta. As regras não foram confirmadas por uma escola.
    </DesignPageHead>
  );
  if (catalogFailed) return <section className="lp-statistics mx-auto w-full max-w-6xl space-y-6" aria-label="Meu progresso">{head}
    <p role="alert">Não foi possível carregar as matérias e os períodos. Recarregue a página para tentar de novo.</p></section>;
  if (!catalog) return <section className="lp-statistics mx-auto w-full max-w-6xl space-y-6" aria-label="Meu progresso">{head}
    <p role="status" className="lp-loading">Carregando…</p></section>;
  if (!catalog.periods.length || !catalog.subjects.some(subject => !subject.archived)) return (
    <section className="lp-statistics mx-auto w-full max-w-6xl space-y-6" aria-label="Meu progresso">{head}
      <p>Cadastre pelo menos uma matéria e um período no <a href="/account/grades">Boletim</a> para ver seu progresso.</p>
    </section>
  );

  const period = catalog.periods.find(row => row.id === periodId);
  return (
    <section className="lp-statistics mx-auto w-full max-w-6xl space-y-6" aria-label="Meu progresso">
      {head}
      <label className="lp-appear flex flex-wrap items-center gap-2">
        <span>Período</span>
        <select value={periodId} onChange={event => setPeriodId(event.target.value)} className="rounded-lg border border-borda bg-white px-3 py-2 text-texto">
          {catalog.periods.map(row => <option key={row.id} value={row.id}>{row.name}{row.archived ? ' (arquivado)' : ''}</option>)}
        </select>
      </label>
      {loaded ? <div className="lp-appear space-y-6"><Content loaded={loaded} work={work} taskCount={tasks.length} exams={exams} today={today} /></div>
        : failedPeriod === periodId ? <div className="space-y-3">
          <p role="alert">Não foi possível carregar o progresso de {period?.name ?? 'este período'}.</p>
          <button type="button" className={secondary} onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button>
        </div>
          : <p role="status" className="lp-loading">Carregando {period?.name ?? 'período'}…</p>}
    </section>
  );
}

function ExamWeeks({ exams, today }: { exams: ExamState; today: string }) {
  const weeks = Array.isArray(exams) ? examsPerWeek(exams, today) : [];
  const total = weeks.reduce((sum, week) => sum + week.count, 0);
  const detail = (week: { start: string; end: string }) => `Semana de ${shortDate(week.start, today)} a ${shortDate(week.end, today)}`;
  return (
    <ChartCard title="Provas por semana" note="Esta semana e as próximas sete, de segunda a domingo"
      table={{ head: ['Semana', 'Provas'], rows: weeks.map(week => [detail(week), week.count]) }}>
      {exams === null ? <p role="status" className="lp-loading lp-stat-muted text-sm">Carregando provas…</p>
        : exams === 'failed' ? <p className="lp-stat-muted text-sm">Não foi possível carregar as provas.</p>
          : total ? <Columns cols={weeks.map((week, index) => ({ x: shortDate(week.start, today), value: week.count, detail: detail(week), accent: index === 0 && week.count > 0 }))} label="Provas por semana" />
            : <p className="lp-stat-muted text-sm">Nenhuma prova nas próximas oito semanas. Marque suas provas em <a href="/account/exams">Provas</a>.</p>}
    </ChartCard>
  );
}

function Content({ loaded, work, taskCount, exams, today }: {
  loaded: Loaded; work: ReturnType<typeof taskProgress>; taskCount: number; exams: ExamState; today: string;
}) {
  const { subjects, results } = loaded;
  const overall = overallAverage(subjects);
  const monthly = monthlyAverages(results);
  const averaged = subjects.filter((row): row is SubjectProgress & { average: number } => row.average !== null);
  const barsFit = averaged.length > 0 && averaged.every(row => row.scale !== null && fitsCharts(row.scale));
  const withTarget = subjects.filter(row => row.target !== null);
  const overallValue = overall.status === 'ok' ? display(round2(overall.value)) : '—';
  const overallNote = overall.status === 'ok' ? `Média simples de ${overall.count} ${overall.count === 1 ? 'matéria' : 'matérias'}`
    : overall.status === 'mixed_scales' ? 'As matérias usam escalas diferentes' : 'Ainda não há médias calculadas';

  return (
    <>
      <section aria-label="Resumo" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Média geral" value={overallValue} note={overallNote} />
        <Tile label="Matérias com meta" value={`${withTarget.length} de ${subjects.length}`} note="Meta definida no Boletim" />
        <Tile label="Tarefas concluídas" value={work.done} note={`de ${work.total} tarefas`} />
        <Tile label="Tarefas atrasadas" value={work.overdue} note="Prazo passou sem conclusão" />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard title="Média por matéria" note="Média do perfil de cálculo de cada matéria"
          table={{ head: ['Matéria', 'Média', 'Situação', 'Notas lançadas'], rows: subjects.map(row =>
            [row.name, display(row.average), states[row.state], `${row.graded} de ${row.graded + row.pending}`]) }}>
          {barsFit
            ? <RankedBars rows={uniqueLabels(averaged).map(({ row, label }) => ({ label, value: row.average, low: row.target !== null && row.average < row.target }))} />
            : <p className="lp-stat-muted text-sm">{averaged.length ? 'O gráfico mostra só a escala de 0 a 10. Abra a tabela para ver os valores.' : 'Ainda não há médias calculadas.'}</p>}
        </ChartCard>

        <ChartCard title="Evolução das notas" note="Média simples das notas lançadas em cada mês, sem pesos"
          table={{ head: ['Mês', 'Média', 'Notas'], rows: monthly.status === 'ok'
            ? monthly.months.map(month => [monthLabel(month.month), display(round2(month.average)), month.count]) : [] }}>
          {monthly.status === 'ok' && monthly.months.length >= 2 && fitsCharts(monthly.scale)
            ? <LineChart points={monthly.months.map(month => ({ x: monthLabel(month.month), y: month.average, detail: monthLabel(month.month) }))} label="Média mensal das notas" />
            : <p className="lp-stat-muted text-sm">{monthly.status === 'mixed_scales' ? 'As notas usam escalas diferentes, por isso não há linha.'
              : monthly.status === 'none' ? 'Ainda não há notas lançadas neste período.'
                : monthly.months.length < 2 ? 'A linha aparece a partir de notas em dois meses diferentes.'
                  : 'O gráfico mostra só a escala de 0 a 10. Abra a tabela para ver os valores.'}</p>}
        </ChartCard>

        <ChartCard title="Metas" note="Calculado como no Boletim"
          table={{ head: ['Matéria', 'Média', 'Meta', 'Resultado'], rows: withTarget.map(row =>
            [row.name, display(row.average), display(row.target), (row.needed ? neededText(row.needed) : '—') + (partial(row) ? '. Conta só as provas cadastradas.' : '')]) }}>
          {withTarget.length
            ? <ul className="space-y-2">{withTarget.map(row => <li key={row.id} className="flex flex-wrap justify-between gap-2">
              <span className="font-medium">{row.name}</span>
              <span className="tabular-nums">Meta {display(row.target)} · {row.needed ? neededText(row.needed) : '—'}{partial(row) ? ' · Conta só as provas cadastradas' : ''}</span>
            </li>)}</ul>
            : <p className="lp-stat-muted text-sm">Nenhuma meta definida. Defina metas no <a href="/account/grades">Boletim</a>.</p>}
        </ChartCard>

        <ChartCard title="Situação das tarefas" note={taskCount >= 100 ? 'Considera no máximo 100 tarefas' : 'Tarefas desta conta'}
          table={{ head: ['Situação', 'Quantidade'], rows: [['Concluídas', work.done], ['Pendentes', work.open], ['Atrasadas', work.overdue]] }}>
          {work.total
            ? <SegmentedBar parts={[{ label: 'Concluídas', value: work.done, color: C.good }, { label: 'Pendentes', value: work.open, color: C.series }, { label: 'Atrasadas', value: work.overdue, color: C.bad }]} />
            : <p className="lp-stat-muted text-sm">Ainda não há tarefas.</p>}
        </ChartCard>

        <ExamWeeks exams={exams} today={today} />
      </div>
    </>
  );
}
