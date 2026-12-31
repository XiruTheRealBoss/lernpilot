import type { ReactNode } from 'react';
import { DesignPageHead } from './DesignUi';
import { C, ChartCard, Columns, MeterList, RankedBars, SegmentedBar, fmt1 } from './charts';
import { upcomingTests } from '../components/Home/route';
import { useTaskClock } from '../components/Agenda/Agenda';
import { useStudyStore } from '../hooks/useStudy';
import { useTasksStore } from '../hooks/useTasks';
import { demoSubjects } from '../modules/grades/demoSubjects';
import { statusSemestre } from '../modules/grades/engine';
import { groupTasks } from '../modules/school-hub/tasks';
import type { NormalizedTask } from '../types';
import { formatShortDate, formatWeekdayDate } from '../utils/dateUtils';
import { t } from '../i18n';
import { subjectName } from '../i18n/subjects';

// Lessons, tests and averages come from the same demo data as the other screens. Only absences exist nowhere else.
const subjects = demoSubjects.map((subject) => ({ label: subjectName(subject.nomeDisciplina ?? ''), value: statusSemestre(subject, '2', 0).media ?? 0 }));
const average = subjects.reduce((sum, subject) => sum + subject.value, 0) / subjects.length;
const attendance = [['Matemática', 2, 18], ['Português', 0, 20], ['História', 1, 16], ['Inglês', 3, 14]].map(([label, value, total]) => (
  { label: subjectName(String(label)), value: Number(value), max: Number(total), figure: t('{n} de {total}', { n: value, total }) }));

function Tile({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return (
    <div className="lp-stat-card lp-stat-rise flex min-w-0 flex-col gap-2 p-4">
      <span className="lp-stat-muted text-sm font-medium">{label}</span>
      <strong className="lp-stat-ink text-3xl leading-none tracking-tight tabular-nums">{value}</strong>
      <span className="lp-stat-muted text-xs">{note}</span>
    </div>
  );
}

export function Statistics({ tasks }: { tasks: NormalizedTask[] }) {
  const completedIds = useTasksStore((state) => state.completedIds);
  const savedTests = useStudyStore((state) => state.tests);
  const now = useTaskClock(tasks);
  const { urgent, week, later, done } = groupTasks(tasks, completedIds, now);
  const pending = [...urgent, ...week, ...later];
  const overdue = pending.filter((task) => task.urgency === 'overdue').length;
  const tests = upcomingTests(savedTests, pending, now);
  const weeks = Array.from({ length: 8 }, (_, index) => {
    const start = new Date(now);
    start.setDate(start.getDate() + index * 7);
    const date = formatShortDate(start);
    return { x: date, value: tests.filter((test) => Math.floor(test.days / 7) === index).length, detail: t('7 dias a partir de {date}', { date }) };
  });
  const parts = [{ label: t('Concluídas'), value: done.length, color: C.good }, { label: t('No prazo'), value: pending.length - overdue, color: C.series }, { label: t('Atrasadas'), value: overdue, color: C.bad }];

  return (
    <section className="lp-statistics space-y-4" aria-label={t('Estatísticas da demonstração')}>
      <DesignPageHead title={t('Seu semestre em números')}>
        {t('As contas usam as lições, provas e notas inventadas desta demonstração.')}
      </DesignPageHead>

      <section aria-label={t('Resumo fictício')} className="grid grid-cols-[repeat(auto-fit,minmax(max(8rem,34%),1fr))] gap-3 sm:gap-4 md:grid-cols-4">
        <Tile label={t('Média geral')} value={fmt1(average)} note={t('{n} matérias no 2º semestre', { n: subjects.length })} />
        <Tile label={t('Lições pendentes')} value={pending.length} note={overdue === 1 ? t('{n} atrasada', { n: overdue }) : t('{n} atrasadas', { n: overdue })} />
        <Tile label={t('Próximas provas')} value={tests.length} note={tests.length ? formatWeekdayDate(tests[0].date) : t('Nenhuma prova marcada ainda.')} />
        <Tile label={t('Lições feitas')} value={done.length} note={t('de {total} no total', { total: done.length + pending.length })} />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <ChartCard title={t('Média por matéria')} note={t('{n}º semestre', { n: 2 })} table={{ head: [t('Matéria'), t('Média')], rows: subjects.map(row => [row.label, fmt1(row.value)]) }}>
          <RankedBars rows={subjects} />
        </ChartCard>
        <ChartCard title={t('Faltas por matéria')} note={t('Quantas das aulas dadas você perdeu')} table={{ head: [t('Matéria'), t('Faltas'), t('Aulas dadas')], rows: attendance.map(row => [row.label, row.value, row.max]) }}>
          <MeterList rows={attendance} />
        </ChartCard>
        <ChartCard title={t('Provas por semana')} note={t('Próximas oito semanas')} table={{ head: [t('Semana'), t('Provas')], rows: weeks.map(week => [week.detail, week.value]) }}>
          <Columns cols={weeks} label={t('Provas por semana')} />
        </ChartCard>
        <ChartCard title={t('Situação das lições')} table={{ head: [t('Situação'), t('Quantidade')], rows: parts.map(part => [part.label, part.value]) }}>
          <SegmentedBar parts={parts} />
        </ChartCard>
      </div>
    </section>
  );
}
